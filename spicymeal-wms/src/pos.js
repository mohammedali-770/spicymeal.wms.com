'use strict';
// Branch POS, stage 1: the server side of the iPad tills.
//
//   • Terminals: the administrator (or the CFO) adds a till for a branch with its till letter, and gets a one-time code.
//     On the iPad, a branch login (or the administrator) types the code once; the iPad gets its own secret key, which it
//     sends with every request in the "X-POS-Terminal" header. Only the key's hash is kept. A till can be switched off,
//     and a new code links a replacement iPad (the old key stops working).
//   • Selling offline: the iPad keeps its shifts and orders and sends them in batches (POST /api/pos/sync). Each carries the
//     uuid the iPad gave it, so a batch sent twice is stored once. Every order is checked line by line (VAT-inclusive
//     prices, VAT = 15/115 of the total, payments add up to the total) and refused on its own if wrong; the rest of the
//     batch is kept. An order already stored can only move from PAID to VOIDED or REFUNDED.
//   • Shifts belong to the cashier, not the iPad: a cashier may sell on several tills of the branch and the cash stays on
//     one shift, closed with a blind count (the iPad never shows the expected cash; the office screen works it out).
//   • Training tills: their sales are marked and kept out of the sales figures, so staff can practise.
//   • Menu: while LazyWait is still the branches' POS, the menu and prices are the ones read from LazyWait every night
//     (lw_menu_items, see lwsync.js), so both tills sell at the same prices.
//   • Who: the administrator and the CFO manage tills and see every sale; the accountants see the sales; a branch login
//     sells on its own branch's tills only.
const crypto = require('node:crypto');
const S = require('./services');
const { hashToken, newToken } = require('./crypto');

const { AppError, bad, conflict, notFound, audit, now } = S;
const ADM = 'ADMIN', CFO = 'CFO', ACC = 'ACCOUNTANT', BR = 'BRANCH';
const ORDER_TYPES = ['PICKUP', 'DINE_IN', 'DELIVERY', 'CALL_CENTER', 'APP', 'AGGREGATOR'];
const STATUSES = ['PAID', 'VOIDED', 'REFUNDED'];
const METHODS = ['CASH', 'CARD', 'OTHER'];
const PAIR_HOURS = 24;
const MAX_BATCH = 500;
const MAX_AMOUNT_H = 10_000_000; // 100,000 SAR

const canManage = (u) => [ADM, CFO].includes(u?.role);
const canSee = (u) => [ADM, CFO, ACC].includes(u?.role);
const manageOnly = (u) => { if (!canManage(u)) throw new AppError(403, 'Only the administrator and the CFO can manage POS tills'); };
const seeOnly = (u) => { if (!canSee(u)) throw new AppError(403, 'Only the administrator, the CFO and the accountants can see POS sales'); };

// ───────────────────────── small checks ─────────────────────────
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isoTime = (v, what) => {
  const s = String(v ?? '');
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})$/.test(s) || Number.isNaN(Date.parse(s))) throw bad(`Invalid ${what}`);
  return new Date(s).toISOString();
};
const int = (v, what, min, max) => {
  if (!Number.isInteger(v) || v < min || v > max) throw bad(`Invalid ${what}`);
  return v;
};
const text = (v, max) => (v == null || v === '' ? null : String(v).trim().slice(0, max) || null);
const vatOf = (totalH) => Math.round((totalH * 15) / 115);
// one-time code: 8 letters and digits without the ones that look alike (0/O, 1/I/L)
const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const newCode = () => Array.from(crypto.randomBytes(8), (b) => CODE_CHARS[b % CODE_CHARS.length]).join('');
const normCode = (c) => String(c ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');

// ───────────────────────── terminals ─────────────────────────
function terminalRow(t) {
  return { id: t.id, branch_id: t.branch_id, branch_name: t.branch_name, name: t.name, letter: t.letter, training: !!t.training, active: !!t.active,
    paired: !!t.key_hash, paired_at: t.paired_at, last_seen_at: t.last_seen_at, code_waiting: !!(t.pair_code_hash && t.pair_expires_at > now()) };
}

function listTerminals(db, user) {
  seeOnly(user);
  const rows = db.prepare(`SELECT t.*, b.branch_name FROM pos_terminals t JOIN branches b ON b.id=t.branch_id ORDER BY b.branch_name, t.letter`).all();
  const branches = db.prepare('SELECT id, branch_name FROM branches WHERE active=1 ORDER BY branch_name').all();
  return { terminals: rows.map(terminalRow), branches, can: { manage: canManage(user) } };
}

function issueCode(db, id) {
  const code = newCode();
  const expires = new Date(Date.now() + PAIR_HOURS * 3600e3).toISOString();
  db.prepare('UPDATE pos_terminals SET pair_code_hash=?, pair_expires_at=? WHERE id=?').run(hashToken(code), expires, id);
  return { code, expires_at: expires };
}

function createTerminal(db, user, body = {}) {
  manageOnly(user);
  const branchId = Number(body.branch_id);
  const branch = Number.isInteger(branchId) && db.prepare('SELECT id, branch_name FROM branches WHERE id=? AND active=1').get(branchId);
  if (!branch) throw bad('Choose the branch');
  const letter = String(body.letter ?? '').trim().toUpperCase();
  if (!/^[A-Z]$/.test(letter)) throw bad('The till letter is one letter, A to Z');
  const name = text(body.name, 60) || `Till ${letter}`;
  const training = body.training === true || body.training === '1' || body.training === 'on' ? 1 : 0;
  if (db.prepare('SELECT 1 FROM pos_terminals WHERE branch_id=? AND letter=?').get(branch.id, letter)) throw conflict(`This branch already has a till ${letter}`);
  return db.tx(() => {
    const id = Number(db.prepare('INSERT INTO pos_terminals (branch_id, name, letter, training, created_by, created_at) VALUES (?,?,?,?,?,?)')
      .run(branch.id, name, letter, training, user.id, now()).lastInsertRowid);
    const c = issueCode(db, id);
    audit(db, user, 'POS_TILL_ADD', 'pos_terminal', id, `Added POS ${training ? 'training ' : ''}till ${letter} (${name}) for ${branch.branch_name}`);
    return { id, ...c };
  });
}

/** A new one-time code for a till: links a new or replacement iPad. The iPad linked before stops working once the code is used. */
function newPairCode(db, user, id) {
  manageOnly(user);
  const t = db.prepare('SELECT * FROM pos_terminals WHERE id=?').get(Number(id));
  if (!t) throw notFound('Till not found');
  if (!t.active) throw conflict('Switch the till on first');
  return db.tx(() => {
    const c = issueCode(db, t.id);
    audit(db, user, 'POS_TILL_CODE', 'pos_terminal', t.id, `New linking code for POS till ${t.letter}`);
    return c;
  });
}

function setTerminalActive(db, user, id, body = {}) {
  manageOnly(user);
  const t = db.prepare('SELECT * FROM pos_terminals WHERE id=?').get(Number(id));
  if (!t) throw notFound('Till not found');
  const on = !!body.active;
  db.tx(() => {
    // switching a till off also unlinks its iPad and cancels any code, so a lost iPad cannot send anything
    if (on) db.prepare('UPDATE pos_terminals SET active=1 WHERE id=?').run(t.id);
    else db.prepare('UPDATE pos_terminals SET active=0, key_hash=NULL, pair_code_hash=NULL, pair_expires_at=NULL WHERE id=?').run(t.id);
    audit(db, user, on ? 'POS_TILL_ON' : 'POS_TILL_OFF', 'pos_terminal', t.id, `POS till ${t.letter} switched ${on ? 'on' : 'off'}`);
  });
  return { ok: true };
}

const mayUseBranch = (user, branchId) => user?.role === ADM || (user?.role === BR && user.branch_id === branchId);

/** On the iPad: the one-time code links it to its till. Returns the iPad's secret key (shown once, kept by the app). */
function pair(db, user, body = {}) {
  const code = normCode(body.code);
  if (code.length !== 8) throw bad('Type the 8-character code from the POS tills screen');
  const t = db.prepare(`SELECT t.*, b.branch_name FROM pos_terminals t JOIN branches b ON b.id=t.branch_id WHERE t.pair_code_hash=?`).get(hashToken(code));
  if (!t || !t.active || !(t.pair_expires_at > now())) throw bad('This code is wrong or has expired. Ask for a new one.');
  if (!mayUseBranch(user, t.branch_id)) throw new AppError(403, 'Sign in with the login of this till’s branch');
  const key = newToken();
  db.tx(() => {
    db.prepare('UPDATE pos_terminals SET key_hash=?, pair_code_hash=NULL, pair_expires_at=NULL, paired_at=?, paired_by=? WHERE id=?')
      .run(hashToken(key), now(), user.id, t.id);
    audit(db, user, 'POS_TILL_LINK', 'pos_terminal', t.id, `iPad linked to POS till ${t.letter} of ${t.branch_name}`);
  });
  return { key, terminal: { id: t.id, name: t.name, letter: t.letter, branch_id: t.branch_id, branch_name: t.branch_name } };
}

/** The till a request comes from (header X-POS-Terminal), checked against the signed-in person. */
function terminalOf(db, user, req) {
  const key = String(req?.headers?.['x-pos-terminal'] || '');
  if (!/^[0-9a-f]{64}$/i.test(key)) throw new AppError(401, 'This iPad is not linked to a till');
  const t = db.prepare(`SELECT t.*, b.branch_name FROM pos_terminals t JOIN branches b ON b.id=t.branch_id WHERE t.key_hash=?`).get(hashToken(key));
  if (!t || !t.active) throw new AppError(401, 'This iPad is not linked to a till');
  if (!mayUseBranch(user, t.branch_id)) throw new AppError(403, 'Sign in with the login of this till’s branch');
  db.prepare('UPDATE pos_terminals SET last_seen_at=? WHERE id=?').run(now(), t.id);
  return t;
}

// ───────────────────────── menu ─────────────────────────
/** The menu the tills sell from: LazyWait's menu as read every night, prices in halalas, VAT included. */
function menu(db) {
  const rows = db.prepare('SELECT * FROM lw_menu_items ORDER BY category_en, name_en').all();
  let version = '';
  const items = [];
  for (const r of rows) {
    if (r.seen_at > version) version = r.seen_at;
    let prices = [];
    try { prices = JSON.parse(r.prices || '[]'); } catch { prices = []; }
    const sizes = prices.filter((p) => p && p.price != null && Number.isFinite(Number(p.price)))
      .map((p) => ({ price_id: p.price_id == null ? null : String(p.price_id), size: p.size || null, price_h: Math.round(Number(p.price) * 100) }));
    if (!sizes.length) continue; // an item with no price cannot be sold
    items.push({ menu_item_id: r.menu_item_id, name_en: r.name_en, name_ar: r.name_ar, category_en: r.category_en, category_ar: r.category_ar, sizes });
  }
  return { version, items };
}

/** What the iPad needs when it starts: its till, the last receipt number the server holds, and the menu. */
function bootstrap(db, user, req) {
  const t = terminalOf(db, user, req);
  const last = db.prepare('SELECT MAX(seq) m FROM pos_orders WHERE terminal_id=?').get(t.id).m || 0;
  // the signed-in cashier's open shift in this branch, from whichever till it was opened on
  const open = db.prepare('SELECT uuid, opened_at, opening_cash_h FROM pos_shifts WHERE branch_id=? AND opened_by=? AND closed_at IS NULL ORDER BY opened_at DESC LIMIT 1').get(t.branch_id, user.id) || null;
  return { terminal: { id: t.id, name: t.name, letter: t.letter, training: !!t.training, branch_id: t.branch_id, branch_name: t.branch_name }, last_seq: last, open_shift: open,
    vat_rate_bp: 1500, menu: menu(db) };
}

// ───────────────────────── sync ─────────────────────────
function checkOrder(o) {
  if (!o || typeof o !== 'object') throw bad('Invalid order');
  const uuid = String(o.uuid || '');
  if (!UUID.test(uuid)) throw bad('Invalid order id');
  const seq = int(o.seq, 'receipt number', 1, 1e9);
  if (!ORDER_TYPES.includes(o.order_type)) throw bad('Invalid order type');
  if (!STATUSES.includes(o.status)) throw bad('Invalid order status');
  const createdAt = isoTime(o.created_at, 'order time');
  if (o.shift_uuid != null && !UUID.test(String(o.shift_uuid))) throw bad('Invalid shift id');
  if (!Array.isArray(o.lines) || !o.lines.length || o.lines.length > 200) throw bad('An order needs 1 to 200 lines');
  const lines = o.lines.map((l, i) => {
    const qty = int(l?.qty, `quantity on line ${i + 1}`, 1, 999);
    const unit = int(l?.unit_price_h, `price on line ${i + 1}`, 0, MAX_AMOUNT_H);
    const addons = Array.isArray(l.addons) ? l.addons : [];
    if (addons.length > 30) throw bad(`Too many add-ons on line ${i + 1}`);
    const adds = addons.map((a) => ({ name: text(a?.name, 80) || '', price_h: int(a?.price_h, `add-on price on line ${i + 1}`, 0, MAX_AMOUNT_H) }));
    const total = qty * (unit + adds.reduce((s, a) => s + a.price_h, 0));
    if (l.total_h !== total) throw bad(`Line ${i + 1} does not add up`);
    if (!text(l.name_en, 200) && !text(l.name_ar, 200)) throw bad(`Line ${i + 1} has no name`);
    return { seq: i + 1, menu_item_id: text(l.menu_item_id, 64), price_id: text(l.price_id, 64), name_en: text(l.name_en, 200), name_ar: text(l.name_ar, 200),
      size: text(l.size, 60), qty, unit_price_h: unit, addons: adds.length ? JSON.stringify(adds) : null, total_h: total };
  });
  const subtotal = lines.reduce((s, l) => s + l.total_h, 0);
  if (o.subtotal_h !== subtotal) throw bad('The order lines do not add up to the subtotal');
  const discount = int(o.discount_h ?? 0, 'discount', 0, subtotal);
  const total = subtotal - discount;
  if (o.total_h !== total) throw bad('The total is not the subtotal less the discount');
  if (o.vat_h !== vatOf(total)) throw bad('The VAT is not 15% of the total');
  if (!Array.isArray(o.payments) || o.payments.length > 10) throw bad('Invalid payments');
  const payments = o.payments.map((p, i) => {
    if (!METHODS.includes(p?.method)) throw bad(`Invalid payment method on payment ${i + 1}`);
    return { seq: i + 1, method: p.method, brand: text(p.brand, 40), amount_h: int(p.amount_h, `amount of payment ${i + 1}`, 1, MAX_AMOUNT_H), reference: text(p.reference, 80) };
  });
  if (payments.reduce((s, p) => s + p.amount_h, 0) !== total) throw bad('The payments do not add up to the total');
  return { uuid: uuid.toLowerCase(), seq, order_type: o.order_type, status: o.status, created_at: createdAt, shift_uuid: o.shift_uuid ? String(o.shift_uuid).toLowerCase() : null,
    customer_name: text(o.customer_name, 120), customer_phone: text(o.customer_phone, 30), note: text(o.note, 500),
    subtotal_h: subtotal, discount_h: discount, total_h: total, vat_h: vatOf(total), lines, payments,
    status_reason: text(o.status_reason, 300), status_at: o.status !== 'PAID' && o.status_at ? isoTime(o.status_at, 'void or refund time') : null };
}

function saveOrder(db, user, t, o) {
  const have = db.prepare('SELECT * FROM pos_orders WHERE uuid=?').get(o.uuid);
  if (have) {
    if (have.terminal_id !== t.id) throw conflict('This order belongs to another till');
    if (have.status === o.status) return 'duplicate';
    if (have.status !== 'PAID') throw conflict(`This order is already ${have.status.toLowerCase()}`);
    if (!o.status_reason) throw bad('Write why the order was voided or refunded');
    db.prepare('UPDATE pos_orders SET status=?, status_at=?, status_by=?, status_reason=? WHERE id=?').run(o.status, o.status_at || now(), user.id, o.status_reason, have.id);
    audit(db, user, o.status === 'VOIDED' ? 'POS_VOID' : 'POS_REFUND', 'pos_order', have.id, `${have.order_no} ${o.status.toLowerCase()}: ${o.status_reason}`);
    return 'updated';
  }
  if (db.prepare('SELECT 1 FROM pos_orders WHERE terminal_id=? AND seq=?').get(t.id, o.seq)) throw conflict(`Receipt number ${t.letter}${o.seq} is already used on this till`);
  if (o.status !== 'PAID' && !o.status_reason) throw bad('Write why the order was voided or refunded');
  const orderNo = `${t.letter}${o.seq}`;
  const id = Number(db.prepare(`INSERT INTO pos_orders (uuid, terminal_id, branch_id, shift_uuid, seq, order_no, order_type, status, training, created_at, created_by,
      customer_name, customer_phone, note, subtotal_h, discount_h, total_h, vat_h, status_at, status_by, status_reason, received_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
    .run(o.uuid, t.id, t.branch_id, o.shift_uuid, o.seq, orderNo, o.order_type, o.status, t.training ? 1 : 0, o.created_at, user.id,
      o.customer_name, o.customer_phone, o.note, o.subtotal_h, o.discount_h, o.total_h, o.vat_h,
      o.status === 'PAID' ? null : (o.status_at || o.created_at), o.status === 'PAID' ? null : user.id, o.status_reason, now()).lastInsertRowid);
  const insL = db.prepare(`INSERT INTO pos_order_lines (order_id, seq, menu_item_id, price_id, name_en, name_ar, size, qty, unit_price_h, addons, total_h) VALUES (?,?,?,?,?,?,?,?,?,?,?)`);
  for (const l of o.lines) insL.run(id, l.seq, l.menu_item_id, l.price_id, l.name_en, l.name_ar, l.size, l.qty, l.unit_price_h, l.addons, l.total_h);
  const insP = db.prepare('INSERT INTO pos_payments (order_id, seq, method, brand, amount_h, reference) VALUES (?,?,?,?,?,?)');
  for (const p of o.payments) insP.run(id, p.seq, p.method, p.brand, p.amount_h, p.reference);
  return 'added';
}

function checkShift(s) {
  if (!s || typeof s !== 'object') throw bad('Invalid shift');
  const uuid = String(s.uuid || '');
  if (!UUID.test(uuid)) throw bad('Invalid shift id');
  const openedAt = isoTime(s.opened_at, 'shift start');
  const closedAt = s.closed_at ? isoTime(s.closed_at, 'shift end') : null;
  if (closedAt && closedAt < openedAt) throw bad('The shift ends before it starts');
  return { uuid: uuid.toLowerCase(), opened_at: openedAt, opening_cash_h: int(s.opening_cash_h ?? 0, 'opening cash', 0, MAX_AMOUNT_H), closed_at: closedAt,
    cash_counted_h: closedAt ? int(s.cash_counted_h, 'cash counted', 0, MAX_AMOUNT_H) : null, note: text(s.note, 500) };
}

function saveShift(db, user, t, s) {
  const have = db.prepare('SELECT * FROM pos_shifts WHERE uuid=?').get(s.uuid);
  if (have) {
    if (have.branch_id !== t.branch_id) throw conflict('This shift belongs to another branch');
    if (have.closed_at || !s.closed_at) return 'duplicate';
    if (have.opened_by !== user.id && user.role !== 'ADMIN') throw new AppError(403, 'Only the cashier who opened this shift can close it');
    db.prepare('UPDATE pos_shifts SET closed_at=?, closed_by=?, cash_counted_h=?, note=? WHERE id=?').run(s.closed_at, user.id, s.cash_counted_h, s.note, have.id);
    return 'updated';
  }
  db.prepare(`INSERT INTO pos_shifts (uuid, terminal_id, branch_id, opened_by, opened_at, opening_cash_h, closed_by, closed_at, cash_counted_h, note, received_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?)`).run(s.uuid, t.id, t.branch_id, user.id, s.opened_at, s.opening_cash_h, s.closed_at ? user.id : null, s.closed_at, s.cash_counted_h, s.note, now());
  return 'added';
}

/** A batch from an iPad: shifts first, then orders. Each item is kept or refused on its own; the answer says which. */
function sync(db, user, req, body = {}) {
  const t = terminalOf(db, user, req);
  const shifts = Array.isArray(body.shifts) ? body.shifts : [];
  const orders = Array.isArray(body.orders) ? body.orders : [];
  if (shifts.length + orders.length > MAX_BATCH) throw bad(`Send at most ${MAX_BATCH} shifts and orders at a time`);
  const accepted = [], rejected = [];
  const one = (kind, raw, check, save) => {
    const id = raw && typeof raw === 'object' ? String(raw.uuid || '') : '';
    try {
      const v = check(raw);
      const result = db.tx(() => save(db, user, t, v));
      accepted.push({ kind, uuid: v.uuid, result });
    } catch (e) {
      if (!(e instanceof AppError)) throw e;
      rejected.push({ kind, uuid: id, error: e.message });
    }
  };
  for (const s of shifts) one('shift', s, checkShift, saveShift);
  for (const o of orders) one('order', o, checkOrder, saveOrder);
  const last = db.prepare('SELECT MAX(seq) m FROM pos_orders WHERE terminal_id=?').get(t.id).m || 0;
  return { accepted, rejected, last_seq: last };
}

// ───────────────────────── the screens on the website ─────────────────────────
function riyadhDay(iso) { return new Date(Date.parse(iso) + 3 * 3600e3).toISOString().slice(0, 10); }

/** Sales of a period (Riyadh days), by till: orders, totals by payment method, and the order list. */
function sales(db, user, q = {}) {
  seeOnly(user);
  const to = q.to ? S.reqDate(q.to, 'to') : S.today();
  const from = q.from ? S.reqDate(q.from, 'from') : to;
  if (from > to) throw bad('The period ends before it starts');
  // Riyadh day D runs from D 00:00 +03:00, i.e. the day before at 21:00 UTC
  const start = new Date(Date.parse(`${from}T00:00:00+03:00`)).toISOString();
  const end = new Date(Date.parse(`${S.addDays(to, 1)}T00:00:00+03:00`)).toISOString();
  const args = [start, end];
  let where = `o.created_at >= ? AND o.created_at < ? AND o.training=${q.training === '1' ? 1 : 0}`;
  if (q.branch_id) { where += ' AND o.branch_id=?'; args.push(Number(q.branch_id)); }
  const orders = db.prepare(`SELECT o.*, t.name AS till_name, b.branch_name, u.name AS cashier FROM pos_orders o JOIN pos_terminals t ON t.id=o.terminal_id
      JOIN branches b ON b.id=o.branch_id LEFT JOIN users u ON u.id=o.created_by WHERE ${where} ORDER BY o.created_at DESC LIMIT 1000`).all(...args);
  const pays = db.prepare(`SELECT p.method, SUM(p.amount_h) h FROM pos_payments p JOIN pos_orders o ON o.id=p.order_id WHERE ${where} AND o.status='PAID' GROUP BY p.method`).all(...args);
  const paid = orders.filter((o) => o.status === 'PAID');
  const totals = { orders: paid.length, total_h: paid.reduce((s, o) => s + o.total_h, 0), vat_h: paid.reduce((s, o) => s + o.vat_h, 0),
    discount_h: paid.reduce((s, o) => s + o.discount_h, 0), voided: orders.filter((o) => o.status !== 'PAID').length,
    by_method: Object.fromEntries(METHODS.map((m) => [m, pays.find((p) => p.method === m)?.h || 0])) };
  const branches = db.prepare('SELECT DISTINCT b.id, b.branch_name FROM pos_terminals t JOIN branches b ON b.id=t.branch_id ORDER BY b.branch_name').all();
  return { from, to, training: q.training === '1', totals, branches, orders: orders.map((o) => ({ id: o.id, order_no: o.order_no, branch_name: o.branch_name, till_name: o.till_name, order_type: o.order_type,
    status: o.status, created_at: o.created_at, day: riyadhDay(o.created_at), cashier: o.cashier, total_h: o.total_h, vat_h: o.vat_h, discount_h: o.discount_h })) };
}

function orderDetail(db, user, id) {
  seeOnly(user);
  const o = db.prepare(`SELECT o.*, t.name AS till_name, b.branch_name, u.name AS cashier, s.name AS status_by_name FROM pos_orders o JOIN pos_terminals t ON t.id=o.terminal_id
      JOIN branches b ON b.id=o.branch_id LEFT JOIN users u ON u.id=o.created_by LEFT JOIN users s ON s.id=o.status_by WHERE o.id=?`).get(Number(id));
  if (!o) throw notFound('Order not found');
  const lines = db.prepare('SELECT * FROM pos_order_lines WHERE order_id=? ORDER BY seq').all(o.id)
    .map((l) => ({ ...l, addons: l.addons ? JSON.parse(l.addons) : [] }));
  const payments = db.prepare('SELECT method, brand, amount_h, reference FROM pos_payments WHERE order_id=? ORDER BY seq').all(o.id);
  return { order: o, lines, payments };
}

/** Shifts of a period with the cash expected (opening cash + cash taken on paid orders) against what was counted. */
function shifts(db, user, q = {}) {
  seeOnly(user);
  const to = q.to ? S.reqDate(q.to, 'to') : S.today();
  const from = q.from ? S.reqDate(q.from, 'from') : S.addDays(to, -6);
  if (from > to) throw bad('The period ends before it starts');
  const start = new Date(Date.parse(`${from}T00:00:00+03:00`)).toISOString();
  const end = new Date(Date.parse(`${S.addDays(to, 1)}T00:00:00+03:00`)).toISOString();
  const rows = db.prepare(`SELECT s.*, t.name AS till_name, t.letter, b.branch_name, uo.name AS opened_name, uc.name AS closed_name,
      (SELECT COALESCE(SUM(p.amount_h),0) FROM pos_payments p JOIN pos_orders o ON o.id=p.order_id WHERE o.shift_uuid=s.uuid AND o.status='PAID' AND p.method='CASH') cash_h,
      (SELECT COUNT(*) FROM pos_orders o WHERE o.shift_uuid=s.uuid AND o.status='PAID') orders
    FROM pos_shifts s JOIN pos_terminals t ON t.id=s.terminal_id JOIN branches b ON b.id=s.branch_id
    LEFT JOIN users uo ON uo.id=s.opened_by LEFT JOIN users uc ON uc.id=s.closed_by
    WHERE s.opened_at >= ? AND s.opened_at < ? ORDER BY s.opened_at DESC`).all(start, end);
  return { from, to, shifts: rows.map((s) => {
    const expected = s.opening_cash_h + s.cash_h;
    return { id: s.id, branch_name: s.branch_name, till_name: s.till_name, letter: s.letter, opened_at: s.opened_at, closed_at: s.closed_at,
      opened_by: s.opened_name, closed_by: s.closed_name, orders: s.orders, opening_cash_h: s.opening_cash_h, cash_expected_h: expected,
      cash_counted_h: s.cash_counted_h, diff_h: s.closed_at && s.cash_counted_h != null ? s.cash_counted_h - expected : null, note: s.note };
  }) };
}

module.exports = { listTerminals, createTerminal, newPairCode, setTerminalActive, pair, bootstrap, menu, sync, sales, orderDetail, shifts,
  internal: { checkOrder, vatOf, newCode, ORDER_TYPES } };
