'use strict';
// Administration: users, branches, items and settings managed from the app (role ADMIN).
// Order cut-off and order suggestions for branches also live here.
const S = require('./services');
const { hashPassword } = require('./crypto');
const { tempPassword } = require('./accounts');
const { slug } = require('./db');

const { bad, notFound, conflict, id, audit } = S;
// Roles the administrator can give from Users. Drivers come from the warehouse manager's Drivers screen and
// employee (self-service) logins from HR, because both must be tied to a driver or a staff file.
const ROLES = ['BRANCH', 'WAREHOUSE_MANAGER', 'ACCOUNTANT', 'CFO', 'MAINT_SUPERVISOR', 'TECHNICIAN', 'ADMIN', 'CASH_COLLECTOR', 'MARKETING', 'HR_MANAGER', 'GR_OFFICER', 'CALL_CENTER', 'GENERAL_MANAGER'];
const text = (v, max, field) => { const t = String(v ?? '').trim(); if (t.length > max) throw bad(`${field} is too long`); return t; };
const flag = (v) => (v === true || v === 1 || v === '1' || v === 'true' ? 1 : 0);
const meta = (db, key) => db.prepare('SELECT value FROM app_meta WHERE key=?').get(key)?.value ?? null;
const setMeta = (db, key, value) => db.prepare('INSERT INTO app_meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run(key, String(value));

// ───────────────────────── users ─────────────────────────
function listUsers(db) {
  return db.prepare(`SELECT u.id, u.name, u.email AS username, u.role, u.active, u.must_change_password, u.branch_id, b.branch_name,
      u.warehouse_id, w.name AS source_name, w.code AS source_code, u.driver_id, u.demo,
      CASE WHEN u.totp_enabled_at IS NULL THEN 0 ELSE 1 END AS has_authenticator
    FROM users u LEFT JOIN branches b ON b.id=u.branch_id LEFT JOIN warehouses w ON w.id=u.warehouse_id
    ORDER BY u.active DESC, u.role, u.name`).all();
}

function username(v) {
  const u = String(v ?? '').trim().toLowerCase();
  if (!/^[a-z0-9][a-z0-9._-]{1,29}$/.test(u)) throw bad('Username: 2–30 letters, numbers, dot, dash or underscore');
  return u;
}

function addUser(db, admin, body) {
  const name = text(body.name, 80, 'Name');
  if (!name) throw bad('Name is required');
  const uname = username(body.username);
  const role = String(body.role || '');
  if (role === 'DRIVER') throw bad('Add drivers from the warehouse manager’s Drivers screen');
  if (role === 'EMPLOYEE') throw bad('HR gives employee logins from the person’s file in Employees');
  if (!ROLES.includes(role)) throw bad('Choose a role');
  let branchId = null, whId = null;
  if (role === 'BRANCH') {
    if (body.branch_id == null || body.branch_id === '') throw bad('Choose the branch for a branch user');
    branchId = id(body.branch_id, 'branch');
    if (!db.prepare('SELECT 1 FROM branches WHERE id=? AND active=1').get(branchId)) throw bad('Choose the branch');
  }
  if (role === 'WAREHOUSE_MANAGER') {
    if (body.warehouse_id == null || body.warehouse_id === '') throw bad('Choose the warehouse or factory for a manager');
    whId = id(body.warehouse_id, 'source');
    if (!db.prepare('SELECT 1 FROM warehouses WHERE id=?').get(whId)) throw bad('Choose warehouse or factory');
  }
  return db.tx(() => {
    if (db.prepare('SELECT 1 FROM users WHERE email=?').get(uname)) throw conflict('That username is already used');
    const password = tempPassword();
    const uid = Number(db.prepare('INSERT INTO users (name, email, password_hash, role, branch_id, warehouse_id, must_change_password) VALUES (?,?,?,?,?,?,1)')
      .run(name, uname, hashPassword(password), role, branchId, whId).lastInsertRowid);
    audit(db, admin, 'USER_ADDED', 'user', uid, `User ${uname} added (${role})`);
    return { id: uid, username: uname, temp_password: password };
  });
}

function updateUser(db, admin, userId, body) {
  const u = db.prepare('SELECT * FROM users WHERE id=?').get(id(userId));
  if (!u) throw notFound('User not found');
  const name = body.name === undefined ? u.name : text(body.name, 80, 'Name');
  if (!name) throw bad('Name is required');
  const active = body.active === undefined ? u.active : flag(body.active);
  const demo = body.demo === undefined ? u.demo : flag(body.demo);
  if (demo !== u.demo) {
    // the other roles open the company's real figures, so only an employee's own login can be a demo
    if (demo && u.role !== 'EMPLOYEE') throw bad('Only an employee login can be a demo account');
    // nothing may already tie it to the side it leaves: shared messages, shared calendar entries, or a manager or team in HR
    const tied = (sql) => db.prepare(`${sql} LIMIT 1`).get(u.id, demo);
    if (tied('SELECT 1 FROM msg_members m JOIN msg_members o ON o.thread_id=m.thread_id AND o.user_id<>m.user_id JOIN users x ON x.id=o.user_id WHERE m.user_id=? AND x.demo<>?')
      || tied('SELECT 1 FROM cal_invites i JOIN cal_events e ON e.id=i.event_id JOIN users x ON x.id=e.owner_id WHERE i.user_id=? AND x.id<>i.user_id AND x.demo<>?')
      || tied('SELECT 1 FROM cal_events e JOIN cal_invites i ON i.event_id=e.id JOIN users x ON x.id=i.user_id WHERE e.owner_id=? AND x.id<>e.owner_id AND x.demo<>?')) {
      throw bad(demo ? 'This login already has messages or calendar entries with real staff. Make a new login for the demo.'
        : 'This login has messages or calendar entries with demo accounts. Make a new login for the real person.');
    }
    const HR = require('./hr').internal, sid = HR.staffOf(db, u);
    if (sid) HR.assertSameSide(db, sid, demo);
  }
  if (!active && u.id === admin.id) throw bad('You cannot switch off your own account');
  if (!active && u.role === 'ADMIN' && u.active && db.prepare("SELECT COUNT(*) n FROM users WHERE role='ADMIN' AND active=1").get().n <= 1) throw bad('At least one administrator must stay active');
  return db.tx(() => {
    db.prepare('UPDATE users SET name=?, active=?, demo=? WHERE id=?').run(name, active, demo, u.id);
    if (demo && !u.demo) db.prepare('DELETE FROM team_members WHERE user_id=?').run(u.id);
    if (!active) db.prepare('DELETE FROM sessions WHERE user_id=?').run(u.id);
    const what = [name !== u.name ? `name → ${name}` : '', active !== u.active ? (active ? 'switched on' : 'switched off') : '', demo !== u.demo ? (demo ? 'made a demo account' : 'no longer a demo account') : ''].filter(Boolean).join(', ');
    if (what) audit(db, admin, 'USER_CHANGED', 'user', u.id, `User ${u.email}: ${what}`);
    return { ok: true };
  });
}

function resetUserPassword(db, admin, userId) {
  const u = db.prepare('SELECT * FROM users WHERE id=?').get(id(userId));
  if (!u) throw notFound('User not found');
  if (!u.active) throw bad('Switch the user on first');
  const password = tempPassword();
  return db.tx(() => {
    // a reset also unlocks a username locked after too many wrong passwords
    db.prepare('UPDATE users SET password_hash=?, must_change_password=1, login_failures=0, login_failed_since=NULL, locked_until=NULL WHERE id=?').run(hashPassword(password), u.id);
    db.prepare('DELETE FROM sessions WHERE user_id=?').run(u.id);
    audit(db, admin, 'USER_PASSWORD_RESET', 'user', u.id, `Temporary password issued for ${u.email}`);
    return { username: u.email, temp_password: password };
  });
}

// ───────────────────────── branches ─────────────────────────
function listBranches(db) {
  return db.prepare(`SELECT b.id, b.branch_code, b.branch_name, b.active, d.name AS default_driver_name,
      (SELECT GROUP_CONCAT(u.email, ', ') FROM users u WHERE u.branch_id=b.id AND u.active=1) AS usernames,
      (SELECT COUNT(*) FROM orders o WHERE o.branch_id=b.id) AS orders
    FROM branches b LEFT JOIN drivers d ON d.id=b.default_driver_id ORDER BY b.active DESC, b.branch_name`).all();
}

function addBranch(db, admin, body) {
  const name = text(body.branch_name, 60, 'Branch name');
  if (!name) throw bad('Branch name is required');
  return db.tx(() => {
    if (db.prepare('SELECT 1 FROM branches WHERE branch_name=? COLLATE NOCASE').get(name)) throw conflict('A branch with that name already exists');
    const n = db.prepare("SELECT COALESCE(MAX(CAST(SUBSTR(branch_code, 2) AS INTEGER)), 0) n FROM branches WHERE branch_code GLOB 'B[0-9]*'").get().n + 1;
    const code = 'B' + String(n).padStart(2, '0');
    const bid = Number(db.prepare('INSERT INTO branches (branch_code, branch_name) VALUES (?, ?)').run(code, name).lastInsertRowid);
    // its login, like the branches created at installation
    let uname = slug(name) || `branch${n}`;
    for (let i = 2; db.prepare('SELECT 1 FROM users WHERE email=?').get(uname); i++) uname = `${slug(name) || 'branch' + n}${i}`;
    const password = tempPassword();
    db.prepare("INSERT INTO users (name, email, password_hash, role, branch_id, must_change_password) VALUES (?,?,?,'BRANCH',?,1)").run(`${name} Branch`, uname, hashPassword(password), bid);
    audit(db, admin, 'BRANCH_ADDED', 'branch', bid, `Branch ${name} (${code}) added with login ${uname}`);
    return { id: bid, branch_code: code, username: uname, temp_password: password };
  });
}

function updateBranch(db, admin, branchId, body) {
  const b = db.prepare('SELECT * FROM branches WHERE id=?').get(id(branchId));
  if (!b) throw notFound('Branch not found');
  const name = body.branch_name === undefined ? b.branch_name : text(body.branch_name, 60, 'Branch name');
  if (!name) throw bad('Branch name is required');
  const active = body.active === undefined ? b.active : flag(body.active);
  return db.tx(() => {
    if (name.toLowerCase() !== b.branch_name.toLowerCase() && db.prepare('SELECT 1 FROM branches WHERE branch_name=? COLLATE NOCASE AND id<>?').get(name, b.id)) throw conflict('A branch with that name already exists');
    if (!active && b.active) {
      const open = db.prepare("SELECT COUNT(*) n FROM orders WHERE branch_id=? AND status IN ('SUBMITTED','ACCEPTED','ASSIGNED','DISPATCHED')").get(b.id).n;
      if (open) throw conflict(`This branch still has ${open} order(s) in progress — finish or reject them first`);
      db.prepare("UPDATE users SET active=0 WHERE branch_id=? AND role='BRANCH'").run(b.id);
      db.prepare('DELETE FROM sessions WHERE user_id IN (SELECT id FROM users WHERE branch_id=?)').run(b.id);
    }
    db.prepare('UPDATE branches SET branch_name=?, active=? WHERE id=?').run(name, active, b.id);
    const what = [name !== b.branch_name ? `renamed to ${name}` : '', active !== b.active ? (active ? 'reopened' : 'closed (its logins were switched off)') : ''].filter(Boolean).join(', ');
    if (what) audit(db, admin, 'BRANCH_CHANGED', 'branch', b.id, `Branch ${b.branch_name}: ${what}`);
    return { ok: true };
  });
}

// ───────────────────────── items ─────────────────────────
function listItems(db) {
  return db.prepare(`SELECT i.id, i.item_code, i.item_name, i.item_name_ar, i.category, i.unit, i.active, i.orderable, i.barcode, i.photo, i.warehouse_id, w.name AS source_name, w.code AS source_code
    FROM items i JOIN warehouses w ON w.id=i.warehouse_id ORDER BY i.warehouse_id, i.active DESC, i.sort_order`).all();
}

function itemFields(db, body, cur) {
  const name = body.item_name === undefined ? cur?.item_name : text(body.item_name, 80, 'English name');
  if (!name) throw bad('English name is required');
  const ar = body.item_name_ar === undefined ? (cur?.item_name_ar ?? null) : (text(body.item_name_ar, 80, 'Arabic name') || null);
  const category = body.category === undefined ? cur?.category : text(body.category, 40, 'Category');
  if (!category) throw bad('Category is required');
  const unit = body.unit === undefined ? (cur?.unit ?? 'unit') : (text(body.unit, 20, 'Unit') || 'unit');
  const barcode = body.barcode === undefined ? (cur?.barcode ?? null) : (String(body.barcode ?? '').trim() || null);
  if (barcode && !/^[\x21-\x7E]{3,60}$/.test(barcode)) throw bad('Barcode: 3–60 letters or numbers, no spaces');
  if (barcode && db.prepare('SELECT 1 FROM items WHERE barcode=? AND id<>?').get(barcode, cur?.id ?? 0)) throw conflict('Another item already has that barcode');
  return { name, ar, category, unit, barcode,
    orderable: body.orderable === undefined ? (cur?.orderable ?? 1) : flag(body.orderable),
    active: body.active === undefined ? (cur?.active ?? 1) : flag(body.active) };
}

function addItem(db, admin, body) {
  const code = String(body.item_code ?? '').trim().toUpperCase();
  if (!/^[A-Z0-9][A-Z0-9-]{1,11}$/.test(code)) throw bad('Code: 2–12 letters, numbers or dashes (e.g. W0090)');
  const wh = id(body.warehouse_id, 'source');
  if (!db.prepare('SELECT 1 FROM warehouses WHERE id=?').get(wh)) throw bad('Choose warehouse or factory');
  const f = itemFields(db, body, null);
  return db.tx(() => {
    if (db.prepare('SELECT 1 FROM items WHERE item_code=?').get(code)) throw conflict('That item code already exists');
    const sort = db.prepare('SELECT COALESCE(MAX(sort_order), 0) n FROM items WHERE warehouse_id=? AND sort_order < 9000').get(wh).n + 1;
    const iid = Number(db.prepare('INSERT INTO items (item_code, item_name, item_name_ar, category, unit, sort_order, active, warehouse_id, orderable, barcode) VALUES (?,?,?,?,?,?,1,?,?,?)')
      .run(code, f.name, f.ar, f.category, f.unit, sort, wh, f.orderable, f.barcode).lastInsertRowid);
    setMeta(db, 'items.managed_in_app', '1');
    audit(db, admin, 'ITEM_ADDED', 'item', iid, `Item ${code} ${f.name} added`);
    return { id: iid, item_code: code };
  });
}

function updateItem(db, admin, itemId, body) {
  const it = db.prepare('SELECT * FROM items WHERE id=?').get(id(itemId));
  if (!it) throw notFound('Item not found');
  const f = itemFields(db, body, it);
  return db.tx(() => {
    db.prepare('UPDATE items SET item_name=?, item_name_ar=?, category=?, unit=?, orderable=?, active=?, barcode=? WHERE id=?').run(f.name, f.ar, f.category, f.unit, f.orderable, f.active, f.barcode, it.id);
    if (f.category !== it.category) S.moveItemSection(db, admin, it.id, it.category, f.category);
    setMeta(db, 'items.managed_in_app', '1');
    const ch = [];
    if (f.name !== it.item_name) ch.push(`name → ${f.name}`);
    if ((f.ar || '') !== (it.item_name_ar || '')) ch.push('Arabic name changed');
    if (f.category !== it.category) ch.push(`category → ${f.category}`);
    if (f.unit !== it.unit) ch.push(`unit → ${f.unit}`);
    if ((f.barcode || '') !== (it.barcode || '')) ch.push(f.barcode ? `barcode → ${f.barcode}` : 'barcode removed');
    if (f.orderable !== it.orderable) ch.push(f.orderable ? 'branches can order it' : 'branches cannot order it');
    if (f.active !== it.active) ch.push(f.active ? 'switched on' : 'switched off');
    if (ch.length) audit(db, admin, 'ITEM_CHANGED', 'item', it.id, `Item ${it.item_code}: ${ch.join(', ')}`);
    return { ok: true };
  });
}

// ───────────────────────── settings: order cut-off ─────────────────────────
// cutoff_time '' = no cut-off. Otherwise an order for date D can be sent or changed by the branch
// until cutoff_time (Riyadh) on day D − cutoff_days (0 = the delivery day itself, 1 = the day before).
const getSettings = (db) => S.cutoffSettings(db);

function setSettings(db, admin, body) {
  const t = String(body.cutoff_time ?? '').trim();
  if (t && !/^([01]\d|2[0-3]):[0-5]\d$/.test(t)) throw bad('Time must look like 22:00');
  const days = Number(body.cutoff_days ?? 1);
  if (![0, 1, 2].includes(days)) throw bad('Choose when ordering closes');
  const before = getSettings(db);
  setMeta(db, 'orders.cutoff_time', t);
  setMeta(db, 'orders.cutoff_days', days);
  if (before.cutoff_time !== t || before.cutoff_days !== days) {
    audit(db, admin, 'SETTINGS_CHANGED', 'settings', null, t ? `Order cut-off set to ${t}, ${days === 0 ? 'on the delivery day' : days === 1 ? 'the day before' : '2 days before'}` : 'Order cut-off switched off');
  }
  return getSettings(db);
}

// ───────────────────────── order suggestions for a branch ─────────────────────────
// last  = the branch's most recent order from this source.
// usual = average requested quantity per item on the same weekday over the last 8 weeks.
function orderSuggestions(db, user, { source, date }) {
  const wh = Number(source) || 1;
  S.reqDate(date);
  const live = 'i.active=1 AND i.orderable=1';
  const lastOrder = db.prepare(`SELECT id, order_date FROM orders WHERE branch_id=? AND warehouse_id=? AND status IN ('SUBMITTED','ACCEPTED','ASSIGNED','DISPATCHED','RECEIVED')
    AND order_date < ? ORDER BY order_date DESC LIMIT 1`).get(user.branch_id, wh, date);
  const last = lastOrder ? { order_date: lastOrder.order_date,
    lines: db.prepare(`SELECT oi.item_id, oi.requested_quantity AS quantity FROM order_items oi JOIN items i ON i.id=oi.item_id WHERE oi.order_id=? AND oi.requested_quantity>0 AND ${live}`).all(lastOrder.id).map((l) => ({ item_id: l.item_id, quantity: l.quantity })) } : null;
  const from = S.addDays(date, -56);
  const days = db.prepare(`SELECT id FROM orders WHERE branch_id=? AND warehouse_id=? AND status IN ('ACCEPTED','ASSIGNED','DISPATCHED','RECEIVED')
    AND order_date >= ? AND order_date < ? AND strftime('%w', order_date) = strftime('%w', ?)`).all(user.branch_id, wh, from, date, date);
  let usual = null;
  if (days.length >= 2) {
    const rows = db.prepare(`SELECT oi.item_id, SUM(oi.requested_quantity) total FROM order_items oi JOIN items i ON i.id=oi.item_id
      WHERE oi.order_id IN (${days.map(() => '?').join(',')}) AND ${live} GROUP BY oi.item_id`).all(...days.map((d) => d.id));
    const lines = rows.map((r) => ({ item_id: r.item_id, quantity: Math.round(r.total / days.length) })).filter((l) => l.quantity > 0);
    if (lines.length) usual = { orders: days.length, lines };
  }
  return { last, usual };
}

function adminHome(db) {
  const n = (q) => db.prepare(q).get().n;
  return {
    users: n('SELECT COUNT(*) n FROM users WHERE active=1'),
    waiting_password: n('SELECT COUNT(*) n FROM users WHERE active=1 AND must_change_password=1'),
    branches: n('SELECT COUNT(*) n FROM branches WHERE active=1'),
    items: n('SELECT COUNT(*) n FROM items WHERE active=1'),
    po_pending: n("SELECT COUNT(*) n FROM purchase_orders WHERE status='PENDING_APPROVAL'"),
    payments_waiting: n("SELECT COUNT(*) n FROM payment_requests WHERE status='APPROVED' AND needs_owner=1 AND owner_approved_at IS NULL"),
    transfers_waiting: n("SELECT COUNT(*) n FROM stock_requests WHERE status='WAITING'"),
    settings: getSettings(db),
  };
}

module.exports = { listUsers, addUser, updateUser, resetUserPassword, listBranches, addBranch, updateBranch, listItems, addItem, updateItem,
  getSettings, setSettings, orderSuggestions, adminHome, ROLES };
