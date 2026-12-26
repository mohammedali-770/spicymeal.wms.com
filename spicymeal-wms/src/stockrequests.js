'use strict';
// Before stock moves between branches: a branch asks to send stock, or asks for stock without saying from where; the
// administrator or the CFO approves it and chooses who sends; the sending branch sends it, which makes the transfer
// (branchstock.js). Also the reminders of the whole way, and the most a branch can have of an item.
const S = require('./services');
const B = require('./branchstock').internal;

const { bad, notFound, conflict, id, qty, audit, AppError } = S;
const { branchOnly, text, nameOf, tellBranch, tellManagement } = B;
const isManagement = (u) => B.MANAGEMENT.includes(u.role);
const TELL_AFTER_DAYS = 2;

// ───────────────────────── asking ─────────────────────────
function create(db, user, { from, to, note, lines }) {
  const clean = B.pickLines(db, lines);
  return db.tx(() => {
    const rid = Number(db.prepare("INSERT INTO stock_requests (asked_by_branch, from_branch_id, to_branch_id, status, note, created_by, created_at) VALUES (?,?,?,'WAITING',?,?,?)")
      .run(user.branch_id, from, to, text(note, 300), user.id, S.now()).lastInsertRowid);
    const ins = db.prepare('INSERT INTO stock_request_items (request_id, item_id, quantity) VALUES (?,?,?)');
    for (const [itemId, q] of clean) ins.run(rid, itemId, q);
    const here = nameOf(db, user.branch_id);
    audit(db, user, 'BRANCH_TRANSFER', 'stock_request', rid, `Stock request #${rid}: ${from ? `${here} → ${nameOf(db, to)}` : `${here} asks for stock`}, ${clean.size} item(s)`);
    tellManagement(db, user, from ? `${here} asks to send stock to ${nameOf(db, to)}` : `${here} asks for stock from another branch`, 'Open it to approve or refuse it.');
    return { id: rid, status: 'WAITING' };
  });
}
function askToSend(db, user, { to_branch_id, note, lines }) {
  branchOnly(user);
  const to = id(to_branch_id, 'branch');
  if (to === user.branch_id) throw bad('Choose another branch');
  if (!db.prepare('SELECT 1 FROM branches WHERE id=? AND active=1').get(to)) throw bad('Choose the branch');
  return create(db, user, { from: user.branch_id, to, note, lines });
}
function askForStock(db, user, { note, lines }) {
  branchOnly(user);
  return create(db, user, { from: null, to: user.branch_id, note, lines });
}

// ───────────────────────── deciding and sending ─────────────────────────
function actOnRequest(db, user, requestId, { action, note, from_branch_id, lines }) {
  return db.tx(() => {
    const r = db.prepare('SELECT * FROM stock_requests WHERE id=?').get(id(requestId, 'request'));
    if (!r || (!isManagement(user) && !(user.role === 'BRANCH' && [r.asked_by_branch, r.from_branch_id].includes(user.branch_id)))) throw notFound('Request not found');
    const act = { approve, refuse, cancel, send, cannot }[Object.hasOwn(NEEDS, String(action)) ? action : ''];
    if (!act) throw bad('Unknown action');
    if ((NEEDS[action] === 'management') !== isManagement(user)) throw new AppError(403, 'You do not have access to this');
    if (!(action === 'cancel' ? ['WAITING', 'APPROVED'] : [['approve', 'refuse'].includes(action) ? 'WAITING' : 'APPROVED']).includes(r.status)) throw conflict('This request was already answered');
    const rows = db.prepare('SELECT id, item_id, quantity, approved_quantity FROM stock_request_items WHERE request_id=?').all(r.id);
    return act(db, user, r, rows, { why: text(note, 300), from_branch_id, lines });
  });
}
const NEEDS = { approve: 'management', refuse: 'management', cancel: 'branch', send: 'branch', cannot: 'branch' };
const setStatus = (db, user, r, status, why) => db.prepare('UPDATE stock_requests SET status=?, decided_by=?, decided_at=?, decide_note=?, reminded_on=NULL, told_on=NULL WHERE id=?').run(status, user.id, S.now(), why, r.id);
const log = (db, user, r, what, why) => audit(db, user, 'BRANCH_TRANSFER', 'stock_request', r.id, `Stock request #${r.id} ${what}${why ? ': ' + why : ''}`);
// quantities typed per item, never above `most` of that line; items not mentioned keep it
function lowered(rows, lines, most) {
  const out = new Map(rows.map((x) => [x.item_id, most(x)]));
  for (const l of S.arr(lines ?? [])) {
    const x = rows.find((y) => y.item_id === Number(l.item_id));
    if (!x) throw bad('This item is not on the request');
    const q = qty(l.quantity);
    if (q > most(x)) throw bad('The quantity is more than was asked for or approved');
    out.set(x.item_id, q);
  }
  if (![...out.values()].some((q) => q > 0)) throw bad('Add at least one item with a quantity');
  return out;
}

function approve(db, user, r, rows, { why, from_branch_id, lines }) {
  const asksForStock = r.asked_by_branch === r.to_branch_id;
  const from = asksForStock ? id(from_branch_id, 'branch') : r.from_branch_id;
  if (from === r.to_branch_id) throw bad('Choose another branch');
  if (!db.prepare('SELECT 1 FROM branches WHERE id=? AND active=1').get(from)) throw bad('Choose the branch');
  const ok = lowered(rows, lines, (x) => x.quantity);
  const set = db.prepare('UPDATE stock_request_items SET approved_quantity=? WHERE id=?');
  for (const x of rows) set.run(ok.get(x.item_id), x.id);
  db.prepare('UPDATE stock_requests SET from_branch_id=? WHERE id=?').run(from, r.id);
  setStatus(db, user, r, 'APPROVED', why);
  const f = nameOf(db, from), t = nameOf(db, r.to_branch_id);
  log(db, user, r, `approved: ${f} → ${t}`, why);
  tellBranch(db, user, from, `Send stock to ${t} (request #${r.id})`, 'Management approved it. Press Sent on the Transfers tab when it leaves.', 'REQUEST');
  if (asksForStock) tellBranch(db, user, r.to_branch_id, `Stock request #${r.id} was approved: ${f} will send it`, why);
  return { ok: true, status: 'APPROVED' };
}
function refuse(db, user, r, rows, { why }) {
  if (!why) throw bad('A reason is required');
  setStatus(db, user, r, 'REFUSED', why);
  log(db, user, r, 'refused', why);
  tellBranch(db, user, r.asked_by_branch, `Stock request #${r.id} was refused`, why);
  return { ok: true, status: 'REFUSED' };
}
function cancel(db, user, r, rows, { why }) {
  if (r.asked_by_branch !== user.branch_id) throw new AppError(403, 'Only the branch that asked can cancel');
  setStatus(db, user, r, 'CANCELLED', why);
  log(db, user, r, 'cancelled', why);
  if (r.status === 'APPROVED' && r.from_branch_id !== user.branch_id) tellBranch(db, user, r.from_branch_id, `Stock request #${r.id} was cancelled`, 'Do not send it.');
  return { ok: true, status: 'CANCELLED' };
}
const senderOnly = (user, r) => { if (r.from_branch_id !== user.branch_id) throw new AppError(403, 'Only the sending branch can do this'); };
function send(db, user, r, rows, { why, lines }) {
  senderOnly(user, r);
  const q = lowered(rows, lines, (x) => x.approved_quantity);
  for (const [k, v] of q) if (v <= 0) q.delete(k);
  const tid = B.sendTransfer(db, user, { from: r.from_branch_id, to: r.to_branch_id, note: why || r.note, lines: q });
  db.prepare("UPDATE stock_requests SET status='SENT', transfer_id=? WHERE id=?").run(tid, r.id);
  return { ok: true, status: 'SENT', transfer_id: tid };
}
// The chosen branch cannot send it: back to management, to choose another.
function cannot(db, user, r, rows, { why }) {
  senderOnly(user, r);
  if (r.asked_by_branch === user.branch_id) throw bad('This was your own request. Cancel it instead.');
  if (!why) throw bad('A reason is required');
  db.prepare('UPDATE stock_request_items SET approved_quantity=NULL WHERE request_id=?').run(r.id);
  const here = nameOf(db, user.branch_id), said = text(`${here}: ${why}`, 300);
  setStatus(db, user, r, 'WAITING', said);
  db.prepare('UPDATE stock_requests SET from_branch_id=NULL WHERE id=?').run(r.id);
  log(db, user, r, `cannot be sent by ${here}`, why);
  tellManagement(db, user, `${here} cannot send stock request #${r.id}. Choose another branch.`, why);
  return { ok: true, status: 'WAITING' };
}

function listRequests(db, user) {
  if (user.role !== 'BRANCH' && !B.SEE_ALL.includes(user.role)) throw new AppError(403, 'You do not have access to this');
  const b = user.role === 'BRANCH' ? user.branch_id : null;
  const rows = db.prepare(`SELECT r.id, r.status, r.note, r.created_at, r.decided_at, r.decide_note, r.asked_by_branch, r.from_branch_id, r.to_branch_id, r.transfer_id,
      f.branch_name AS from_name, t.branch_name AS to_name, u.name AS created_by_name
    FROM stock_requests r LEFT JOIN branches f ON f.id=r.from_branch_id JOIN branches t ON t.id=r.to_branch_id JOIN users u ON u.id=r.created_by
    ${b ? 'WHERE r.asked_by_branch=? OR r.from_branch_id=?' : ''} ORDER BY r.id DESC LIMIT 200`).all(...(b ? [b, b] : []));
  const lines = db.prepare('SELECT x.item_id, i.item_code, i.item_name, i.item_name_ar, x.quantity, x.approved_quantity FROM stock_request_items x JOIN items i ON i.id=x.item_id WHERE x.request_id=? ORDER BY i.sort_order');
  for (const r of rows) r.lines = lines.all(r.id);
  return rows;
}

// ───────────────────────── the most a branch can have ─────────────────────────
// Its last count of the item, plus what came in since, less what was sent, thrown away or returned. What the kitchen used
// since the count is not known, so the branch may have less than this, but not more.
function mostOnHand(db, branchId) {
  const m = new Map();
  const at = (k) => { if (!m.has(k)) m.set(k, { day: '', from: '', n: 0 }); return m.get(k); };
  for (const c of db.prepare('SELECT ci.item_id, ci.quantity, c.count_date, c.created_at FROM branch_count_items ci JOIN branch_counts c ON c.id=ci.count_id WHERE c.branch_id=? ORDER BY c.count_date').all(branchId)) {
    const end = `${c.count_date}T21:00:00.000Z`;   // the end of that day in Riyadh
    m.set(c.item_id, { day: c.count_date, from: c.created_at < end ? c.created_at : end, n: c.quantity });
  }
  const add = (rows, sign, key) => { for (const r of rows) { const x = at(r.item_id); if (r.at > x[key]) x.n += sign * r.q; } };
  add(db.prepare('SELECT ri.item_id, ri.received_quantity q, r.received_at at FROM receiving_items ri JOIN receivings r ON r.id=ri.receiving_id WHERE r.branch_id=?').all(branchId), 1, 'from');
  add(db.prepare("SELECT ti.item_id, COALESCE(ti.received_quantity, ti.quantity) q, t.decided_at at FROM branch_transfer_items ti JOIN branch_transfers t ON t.id=ti.transfer_id WHERE t.to_branch_id=? AND t.status='RECEIVED'").all(branchId), 1, 'from');
  add(db.prepare(`SELECT ti.item_id, ${B.GONE} q, t.created_at at FROM branch_transfer_items ti JOIN branch_transfers t ON t.id=ti.transfer_id WHERE t.from_branch_id=? AND t.status IN ('SENT','RECEIVED')`).all(branchId), -1, 'from');
  add(db.prepare('SELECT item_id, quantity q, waste_date at FROM branch_waste w WHERE branch_id=? AND NOT EXISTS (SELECT 1 FROM branch_waste_cancelled x WHERE x.waste_id=w.id)').all(branchId), -1, 'day');
  add(db.prepare("SELECT item_id, quantity q, adj_date at FROM stock_adjustments WHERE kind='BRANCH_RETURN' AND branch_id=?").all(branchId), -1, 'day');
  return new Map([...m].map(([k, x]) => [k, Math.max(0, x.n)]));
}
const mostHere = (db, user) => { branchOnly(user); return Object.fromEntries(mostOnHand(db, user.branch_id)); };
// For management: what each branch can have at most of the items asked for.
function requestOptions(db, user, requestId) {
  if (!isManagement(user)) throw new AppError(403, 'You do not have access to this');
  const r = db.prepare('SELECT id, to_branch_id, from_branch_id, asked_by_branch FROM stock_requests WHERE id=?').get(id(requestId, 'request'));
  if (!r) throw notFound('Request not found');
  const items = db.prepare('SELECT item_id FROM stock_request_items WHERE request_id=?').all(r.id).map((x) => x.item_id);
  const own = r.asked_by_branch === r.from_branch_id;   // the branch that asks to send is already known
  return db.prepare('SELECT id, branch_name FROM branches WHERE active=1 ORDER BY branch_name').all()
    .filter((b) => b.id !== r.to_branch_id && (!own || b.id === r.from_branch_id))
    .map((b) => { const most = mostOnHand(db, b.id); return { id: b.id, branch_name: b.branch_name, most: Object.fromEntries(items.map((i) => [i, most.get(i) ?? 0])) }; });
}

// ───────────────────────── reminders (every hour, from 08:00 in Riyadh) ─────────────────────────
// Whoever has to act is reminded each morning from the day after; management is told once when it has waited 2 days.
function reminders(db, at = new Date()) {
  const local = new Date(at.getTime() + 3 * 3600e3).toISOString(), day = local.slice(0, 10);
  const out = { reminded: 0, told: 0 };
  if (local.slice(11, 16) < '08:00') return out;
  const dayOf = (iso) => new Date(Date.parse(iso) + 3 * 3600e3).toISOString().slice(0, 10);
  const run = (table, r, since, remind, late) => {
    const from = dayOf(since);
    if (from >= day || r.reminded_on === day) return;
    db.tx(() => {
      const tell = late && !r.told_on && from <= S.addDays(day, -TELL_AFTER_DAYS);
      db.prepare(`UPDATE ${table} SET reminded_on=?${tell ? ', told_on=?' : ''} WHERE id=?`).run(...(tell ? [day, day, r.id] : [day, r.id]));
      remind(); out.reminded++;
      if (tell) { tellManagement(db, null, late, null); out.told++; }
    });
  };
  for (const t of db.prepare("SELECT * FROM branch_transfers WHERE status='SENT'").all()) {
    const f = nameOf(db, t.from_branch_id), to = nameOf(db, t.to_branch_id);
    run('branch_transfers', t, t.created_at, () => tellBranch(db, null, t.to_branch_id, `Transfer #${t.id} from ${f} is still not confirmed`, 'Say on the Transfers tab what arrived.', 'REQUEST'),
      `Transfer #${t.id} from ${f} to ${to} is still not confirmed`);
  }
  for (const t of db.prepare(`SELECT * FROM branch_transfers t WHERE status='RECEIVED' AND EXISTS (SELECT 1 FROM branch_transfer_items i WHERE i.transfer_id=t.id AND i.received_quantity<i.quantity AND i.lost_quantity IS NULL)`).all())
    run('branch_transfers', t, t.decided_at, () => tellBranch(db, null, t.from_branch_id, `Transfer #${t.id}: say what happened to the missing stock`, 'Say on the Transfers tab whether the rest came back or was lost.', 'REQUEST'),
      `Transfer #${t.id}: ${nameOf(db, t.from_branch_id)} has not said what happened to the missing stock`);
  for (const r of db.prepare("SELECT * FROM stock_requests WHERE status='APPROVED'").all()) {
    const f = nameOf(db, r.from_branch_id), to = nameOf(db, r.to_branch_id);
    run('stock_requests', r, r.decided_at, () => tellBranch(db, null, r.from_branch_id, `Stock request #${r.id} for ${to} is still not sent`, 'Press Sent on the Transfers tab when it leaves.', 'REQUEST'),
      `Stock request #${r.id}: ${f} has not sent it to ${to} yet`);
  }
  for (const r of db.prepare("SELECT * FROM stock_requests WHERE status='WAITING'").all())
    run('stock_requests', r, r.decided_at || r.created_at, () => tellManagement(db, null, `Stock request #${r.id} is waiting for your approval`, 'Open it to approve or refuse it.'), null);
  return out;
}

module.exports = { askToSend, askForStock, actOnRequest, listRequests, mostOnHand, mostHere, requestOptions, reminders };
