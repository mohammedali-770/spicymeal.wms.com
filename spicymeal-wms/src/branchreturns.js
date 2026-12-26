'use strict';
// Goods a branch sends back to the warehouse or factory (Ahmed, 24 Dec 2026): the branch starts the return with the
// reason and photos; the manager of the source confirms what arrived, which puts it back into stock as a BRANCH_RETURN
// adjustment (purchasing.js), or refuses it. A return with items of both sources becomes one return per source.
const S = require('./services');
const N = require('./notify');
const P = require('./purchasing');

const { AppError, bad, notFound, conflict, id, qty, audit, whOf } = S;
const REASONS = P.REASONS.BRANCH_RETURN; // NOT_NEEDED, WRONG_ITEM, DAMAGED, OTHER
const SEE_ALL = ['WAREHOUSE_MANAGER', 'ACCOUNTANT', 'CFO', 'ADMIN'];
const text = (v, max) => (v === undefined || v === null ? null : String(v).trim().slice(0, max) || null);
const LINK_BRANCH = '#/stock?tab=returns', LINK_MGR = '#/returns';

function create(db, user, { reason, note, lines }) {
  if (user.role !== 'BRANCH') throw new AppError(403, 'Only a branch can start a return');
  if (!REASONS.includes(reason)) throw bad('Choose a reason');
  const why = text(note, 300);
  if (reason === 'OTHER' && !why) throw bad('Write a short note explaining the reason');
  const items = S.itemsById(db), bySrc = new Map();
  for (const l of S.arr(lines)) {
    const q = qty(l.quantity);
    if (q <= 0) continue;
    const it = items.get(id(l.item_id, 'item'));
    if (!it || !it.active || !it.orderable) throw bad('Unknown or inactive item');
    if (!bySrc.has(it.warehouse_id)) bySrc.set(it.warehouse_id, new Map());
    if (bySrc.get(it.warehouse_id).has(it.id)) throw bad('The same item is listed twice — combine it into one line');
    bySrc.get(it.warehouse_id).set(it.id, q);
  }
  if (!bySrc.size) throw bad('Add at least one item with a quantity');
  return db.tx(() => {
    const branch = db.prepare('SELECT branch_name FROM branches WHERE id=?').get(user.branch_id).branch_name;
    const ids = [];
    for (const [wh, clean] of bySrc) {
      const rid = Number(db.prepare("INSERT INTO branch_returns (branch_id, warehouse_id, status, reason, note, created_by, created_at) VALUES (?,?,'SENT',?,?,?,?)")
        .run(user.branch_id, wh, reason, why, user.id, S.now()).lastInsertRowid);
      const ins = db.prepare('INSERT INTO branch_return_items (return_id, item_id, quantity) VALUES (?,?,?)');
      for (const [itemId, q] of clean) ins.run(rid, itemId, q);
      audit(db, user, 'BRANCH_RETURN_SENT', 'branch_return', rid, `Return #${rid} from ${branch}: ${clean.size} item(s), ${reason.toLowerCase().replace(/_/g, ' ')}${why ? ' — ' + why : ''}`);
      N.notify(db, N.roleUsers(db, 'WAREHOUSE_MANAGER', { warehouse_id: wh }), { kind: 'REQUEST', link: LINK_MGR, title: `Return #${rid} from ${branch} is on its way`,
        body: `${clean.size} item(s), ${[...clean.values()].reduce((a, b) => a + b, 0)} units. Confirm what arrives.` }, user);
      ids.push(rid);
    }
    return { ids };
  });
}

// The manager confirms what arrived (received: [{ item_id, quantity }], missing items count as 0) or refuses the return.
function decide(db, user, returnId, { action, received, note }) {
  if (user.role !== 'WAREHOUSE_MANAGER') throw new AppError(403, 'Only the warehouse or factory manager confirms a return');
  const why = text(note, 300);
  return db.tx(() => {
    const r = db.prepare('SELECT * FROM branch_returns WHERE id=?').get(id(returnId, 'return'));
    if (!r || r.warehouse_id !== whOf(user)) throw notFound('Return not found');
    if (r.status !== 'SENT') throw conflict('This return is already closed');
    const lines = db.prepare('SELECT item_id, quantity FROM branch_return_items WHERE return_id=?').all(r.id);
    const branch = db.prepare('SELECT branch_name FROM branches WHERE id=?').get(r.branch_id).branch_name;
    if (action === 'refuse') {
      if (!why) throw bad('A reason is required');
      db.prepare("UPDATE branch_returns SET status='REFUSED', decided_by=?, decided_at=?, decide_note=? WHERE id=?").run(user.id, S.now(), why, r.id);
      audit(db, user, 'BRANCH_RETURN_REFUSED', 'branch_return', r.id, `Return #${r.id} from ${branch} refused: ${why}`);
      S.tellOrderBranch(db, user, r.branch_id, null, `Return #${r.id} was refused`, why);
      return { ok: true, status: 'REFUSED' };
    }
    if (action !== 'receive') throw bad('Unknown action');
    const got = new Map();
    for (const l of S.arr(received, 'received')) got.set(id(l.item_id, 'item'), qty(l.quantity, 'received quantity'));
    for (const k of got.keys()) if (!lines.some((l) => l.item_id === k)) throw bad('Unknown item');
    const up = db.prepare('UPDATE branch_return_items SET received_quantity=? WHERE return_id=? AND item_id=?');
    const back = [];
    for (const l of lines) { const q = got.get(l.item_id) ?? 0; up.run(q, r.id, l.item_id); if (q > 0) back.push({ item_id: l.item_id, quantity: q }); }
    const today = S.today();
    if (back.length) P.addAdjustment(db, user, { kind: 'BRANCH_RETURN', date: today, reason: r.reason, note: `Return #${r.id}${r.note ? ': ' + r.note : ''}`.slice(0, 300), branch_id: r.branch_id, lines: back });
    // Damaged goods come back, but not into usable stock: they are written off at once, so the loss shows in Losses.
    if (back.length && r.reason === 'DAMAGED') P.addAdjustment(db, user, { kind: 'WRITE_OFF', date: today, reason: 'DAMAGED', note: `Return #${r.id} from ${branch}: damaged`.slice(0, 300), lines: back });
    db.prepare("UPDATE branch_returns SET status='RECEIVED', decided_by=?, decided_at=?, decide_note=? WHERE id=?").run(user.id, S.now(), why, r.id);
    const units = back.reduce((a, b) => a + b.quantity, 0), asked = lines.reduce((a, b) => a + b.quantity, 0);
    audit(db, user, 'BRANCH_RETURN_RECEIVED', 'branch_return', r.id, `Return #${r.id} from ${branch} received: ${units} of ${asked} units back into stock${why ? ' — ' + why : ''}`);
    S.tellOrderBranch(db, user, r.branch_id, null, `Return #${r.id} was received`, units === asked ? 'Everything arrived.' : `${units} of ${asked} units arrived.${why ? ' ' + why : ''}`);
    return { ok: true, status: 'RECEIVED', units };
  });
}

function list(db, user, { branch_id, status } = {}) {
  const where = [], p = [];
  if (user.role === 'BRANCH') { where.push('r.branch_id=?'); p.push(user.branch_id); }
  else if (user.role === 'WAREHOUSE_MANAGER') { where.push('r.warehouse_id=?'); p.push(whOf(user)); }
  else if (!SEE_ALL.includes(user.role)) throw new AppError(403, 'You do not have access to this');
  if (branch_id && user.role !== 'BRANCH') { where.push('r.branch_id=?'); p.push(id(branch_id, 'branch')); }
  if (status) { const s = String(status).split(','); where.push(`r.status IN (${S.IN(s)})`); p.push(...s); }
  const rows = db.prepare(`SELECT r.*, b.branch_name, w.name AS source_name, w.code AS source_code, u.name AS created_by_name, d.name AS decided_by_name,
      (SELECT GROUP_CONCAT(a.id) FROM attachments a WHERE a.kind='RETURN' AND a.ref_id=r.id) AS photo_ids
    FROM branch_returns r JOIN branches b ON b.id=r.branch_id JOIN warehouses w ON w.id=r.warehouse_id JOIN users u ON u.id=r.created_by LEFT JOIN users d ON d.id=r.decided_by
    ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY (r.status='SENT') DESC, r.id DESC LIMIT 200`).all(...p);
  const lines = db.prepare(`SELECT ri.item_id, i.item_code, i.item_name, i.item_name_ar, i.unit, i.photo, ri.quantity, ri.received_quantity FROM branch_return_items ri JOIN items i ON i.id=ri.item_id WHERE ri.return_id=? ORDER BY i.sort_order`);
  for (const r of rows) { r.lines = lines.all(r.id); r.photo_ids = r.photo_ids ? String(r.photo_ids).split(',').map(Number) : []; }
  return rows;
}

const waitingCount = (db, wh) => db.prepare("SELECT COUNT(*) n FROM branch_returns WHERE warehouse_id=? AND status='SENT'").get(wh).n;

module.exports = { create, decide, list, waitingCount, REASONS };
