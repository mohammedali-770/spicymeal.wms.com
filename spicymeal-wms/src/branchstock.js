'use strict';
// Branch side of stock: counts, waste, transfers between branches, the usage report built from
// them, and photos attached to receiving problems and waste.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const S = require('./services');
const MRC = require('./menurecipes');
const { putFile, readFile } = require('./filestore');

const { bad, notFound, conflict, id, qty, audit, AppError } = S;
const BR = 'BRANCH';
const SEE_ALL = ['WAREHOUSE_MANAGER', 'ACCOUNTANT', 'CFO', 'ADMIN'];
const WASTE_REASONS = ['EXPIRED', 'DAMAGED', 'SPILLED', 'OVERCOOKED', 'RETURNED', 'OTHER'];
const text = (v, max) => (v === undefined || v === null ? null : String(v).trim().slice(0, max) || null);
const branchOnly = (u) => { if (u.role !== BR) throw new AppError(403, 'Only a branch can do this'); };
const riyadhDay = (iso) => new Date(Date.parse(iso) + 3 * 3600e3).toISOString().slice(0, 10);
const costAt = (db) => db.prepare('SELECT unit_cost_h FROM item_costs WHERE item_id=? AND effective_from<=? ORDER BY effective_from DESC, id DESC LIMIT 1');
// Whose data: a branch sees its own; managers, accounts, the CFO and the administrator see every branch.
function scope(user, branchId) {
  if (user.role === BR) return user.branch_id;
  if (!SEE_ALL.includes(user.role)) throw new AppError(403, 'You do not have access to this');
  return branchId ? id(branchId, 'branch') : null;
}
function recentDate(date, backDays = 7) {
  S.reqDate(date);
  const t = S.today();
  if (date > t) throw bad('The date cannot be in the future');
  if (date < S.addDays(t, -backDays)) throw bad(`The date cannot be more than ${backDays} days ago`);
  return date;
}
function branchItem(db, itemId) {
  const it = S.itemsById(db).get(id(itemId, 'item'));
  if (!it || !it.orderable) throw bad('Unknown or inactive item');
  return it;
}

// ───────────────────────── stock counts ─────────────────────────
// One count per branch per day; saving again for the same day replaces it.
function saveCount(db, user, { date, note, lines }) {
  branchOnly(user);
  recentDate(date);
  const clean = new Map();
  for (const l of S.arr(lines)) {
    if (l.quantity === '' || l.quantity === null || l.quantity === undefined) continue; // not counted
    clean.set(branchItem(db, l.item_id).id, qty(l.quantity));
  }
  if (!clean.size) throw bad('Enter at least one quantity');
  S.assertOpen(db, date); // a closed month takes no new or changed counts
  return db.tx(() => {
    let c = db.prepare('SELECT id FROM branch_counts WHERE branch_id=? AND count_date=?').get(user.branch_id, date);
    if (c) {
      db.prepare('UPDATE branch_counts SET note=?, created_by=?, created_at=? WHERE id=?').run(text(note, 300), user.id, S.now(), c.id);
      db.prepare('DELETE FROM branch_count_items WHERE count_id=?').run(c.id);
    } else {
      c = { id: Number(db.prepare('INSERT INTO branch_counts (branch_id, count_date, note, created_by, created_at) VALUES (?,?,?,?,?)').run(user.branch_id, date, text(note, 300), user.id, S.now()).lastInsertRowid) };
    }
    const ins = db.prepare('INSERT INTO branch_count_items (count_id, item_id, quantity) VALUES (?,?,?)');
    for (const [itemId, q] of clean) ins.run(c.id, itemId, q);
    audit(db, user, 'BRANCH_COUNT', 'branch_count', c.id, `Branch stock count for ${date}: ${clean.size} item(s)`);
    return { id: c.id, items: clean.size };
  });
}

function listCounts(db, user, { branch_id } = {}) {
  const b = scope(user, branch_id);
  return db.prepare(`SELECT c.id, c.count_date, c.note, c.created_at, b.branch_name, c.branch_id, u.name AS created_by_name,
      (SELECT COUNT(*) FROM branch_count_items WHERE count_id=c.id) AS items
    FROM branch_counts c JOIN branches b ON b.id=c.branch_id JOIN users u ON u.id=c.created_by
    ${b ? 'WHERE c.branch_id=?' : ''} ORDER BY c.count_date DESC, c.id DESC LIMIT 200`).all(...(b ? [b] : []));
}

function getCount(db, user, countId) {
  const c = db.prepare('SELECT c.*, b.branch_name FROM branch_counts c JOIN branches b ON b.id=c.branch_id WHERE c.id=?').get(id(countId, 'count'));
  if (!c || (user.role === BR && c.branch_id !== user.branch_id)) throw notFound('Count not found');
  scope(user, null);
  c.lines = db.prepare(`SELECT ci.item_id, i.item_code, i.item_name, i.item_name_ar, i.unit, ci.quantity
    FROM branch_count_items ci JOIN items i ON i.id=ci.item_id WHERE ci.count_id=? ORDER BY i.warehouse_id, i.sort_order`).all(c.id);
  return c;
}

// ───────────────────────── waste ─────────────────────────
// Has the branch received, counted or been passed this item at any time?
const everHad = (db, branchId, itemId) => !!db.prepare(`SELECT 1 FROM receiving_items ri JOIN receivings r ON r.id=ri.receiving_id WHERE r.branch_id=? AND ri.item_id=? AND ri.received_quantity>0
  UNION ALL SELECT 1 FROM branch_count_items ci JOIN branch_counts c ON c.id=ci.count_id WHERE c.branch_id=? AND ci.item_id=? AND ci.quantity>0
  UNION ALL SELECT 1 FROM branch_transfer_items ti JOIN branch_transfers t ON t.id=ti.transfer_id WHERE t.to_branch_id=? AND ti.item_id=? AND t.status='RECEIVED' AND COALESCE(ti.received_quantity, ti.quantity)>0 LIMIT 1`).get(branchId, itemId, branchId, itemId, branchId, itemId);
function addWaste(db, user, { date, item_id, quantity, reason, note }) {
  branchOnly(user);
  recentDate(date);
  const it = branchItem(db, item_id);
  const q = qty(quantity);
  if (q <= 0) throw bad('Enter the quantity wasted');
  if (!WASTE_REASONS.includes(reason)) throw bad('Choose a reason');
  const why = text(note, 300);
  if (reason === 'OTHER' && !why) throw bad('Write a short note explaining the reason');
  S.assertOpen(db, date); // a closed month takes no new waste
  if (!why && !everHad(db, user.branch_id, it.id)) throw bad('Your branch has no record of receiving this item. Check the item, or write a note saying where it came from.');
  const cost = costAt(db).get(it.id, date)?.unit_cost_h ?? null;
  const wid = Number(db.prepare('INSERT INTO branch_waste (branch_id, waste_date, item_id, quantity, reason, note, unit_cost_h, created_by, created_at) VALUES (?,?,?,?,?,?,?,?,?)')
    .run(user.branch_id, date, it.id, q, reason, why, cost, user.id, S.now()).lastInsertRowid);
  audit(db, user, 'BRANCH_WASTE', 'branch_waste', wid, `Branch waste: ${it.item_code} ${q} (${reason.toLowerCase()})${why ? ' — ' + why : ''}`);
  return { id: wid };
}

// The list shows the newest 500; `all` is for the waste report, whose totals must count every entry.
function listWaste(db, user, { from, to, branch_id } = {}, { all = false } = {}) {
  const b = scope(user, branch_id);
  const t = to ? S.reqDate(to, 'to') : S.today();
  const f = from ? S.reqDate(from, 'from') : S.addDays(t, -30);
  const rows = db.prepare(`SELECT w.id, w.waste_date, w.quantity, w.reason, w.note, w.unit_cost_h, w.branch_id, b.branch_name, i.item_code, i.item_name, i.item_name_ar, i.unit,
      u.name AS created_by_name, (SELECT GROUP_CONCAT(a.id) FROM attachments a WHERE a.kind='WASTE' AND a.ref_id=w.id) AS photo_ids
    FROM branch_waste w JOIN branches b ON b.id=w.branch_id JOIN items i ON i.id=w.item_id JOIN users u ON u.id=w.created_by
    WHERE NOT EXISTS (SELECT 1 FROM branch_waste_cancelled x WHERE x.waste_id=w.id) AND w.waste_date BETWEEN ? AND ? ${b ? 'AND w.branch_id=?' : ''} ORDER BY w.waste_date DESC, w.id DESC${all ? '' : ' LIMIT 500'}`).all(f, t, ...(b ? [b] : []));
  for (const r of rows) {
    r.photo_ids = r.photo_ids ? String(r.photo_ids).split(',').map(Number) : [];
    if (user.role === BR) delete r.unit_cost_h; // branches never see costs
  }
  return rows;
}

// Waste valued at cost by branch, reason and item (not for branches).
function wasteReport(db, user, { from, to } = {}) {
  if (!SEE_ALL.includes(user.role)) throw new AppError(403, 'You do not have access to this');
  const t = to ? S.reqDate(to, 'to') : S.today();
  const f = from ? S.reqDate(from, 'from') : t.slice(0, 8) + '01';
  if (f > t) throw bad('"From" date must be on or before "To" date');
  const rows = listWaste(db, user, { from: f, to: t }, { all: true });
  // at the cost the books use, so this report and the profit and loss agree when a cost price was entered or changed later
  const cost = require('./ledger').internal.bookCost(db), item = new Map(db.prepare('SELECT id, item_code FROM items').all().map((i) => [i.item_code, i.id]));
  for (const r of rows) r.unit_cost_h = cost(item.get(r.item_code), r.waste_date);
  const group = (key, label) => {
    const m = new Map();
    for (const r of rows) {
      const k = key(r), g = m.get(k) || { key: k, label: label(r), quantity: 0, value_h: 0, entries: 0 };
      g.quantity += r.quantity; g.value_h += r.quantity * (r.unit_cost_h || 0); g.entries++; m.set(k, g);
    }
    return [...m.values()].sort((a, b) => b.value_h - a.value_h || b.quantity - a.quantity);
  };
  return { from: f, to: t, total_h: rows.reduce((a, r) => a + r.quantity * (r.unit_cost_h || 0), 0), quantity: rows.reduce((a, r) => a + r.quantity, 0),
    by_branch: group((r) => r.branch_id, (r) => r.branch_name), by_reason: group((r) => r.reason, (r) => r.reason),
    by_item: group((r) => r.item_code, (r) => `${r.item_code} ${r.item_name}`), rows };
}

// ───────────────────────── transfers between branches ─────────────────────────
// Every transfer is approved first (src/stockrequests.js): a branch asks, the administrator or the CFO approves, the sending
// branch sends. From there the receiving branch says what arrived, and the sending branch what happened to the rest.
const MANAGEMENT = ['ADMIN', 'CFO'];
const TRANSFERS_TAB = '#/stock?tab=transfers', OFFICE_TAB = '#/branch-stock?tab=transfers';
const nameOf = (db, branchId) => db.prepare('SELECT branch_name FROM branches WHERE id=?').get(branchId).branch_name;
function pickLines(db, lines) {
  const clean = new Map();
  for (const l of S.arr(lines)) {
    const q = qty(l.quantity);
    if (q <= 0) continue;
    const it = branchItem(db, l.item_id);
    if (clean.has(it.id)) throw bad('The same item is listed twice — combine it into one line');
    clean.set(it.id, q);
  }
  if (!clean.size) throw bad('Add at least one item with a quantity');
  return clean;
}
// Puts an approved transfer on its way. Called inside a transaction.
function sendTransfer(db, user, { from, to, note, lines }) {
  const tid = Number(db.prepare("INSERT INTO branch_transfers (from_branch_id, to_branch_id, status, note, created_by, created_at) VALUES (?,?,'SENT',?,?,?)")
    .run(from, to, text(note, 300), user.id, S.now()).lastInsertRowid);
  const ins = db.prepare('INSERT INTO branch_transfer_items (transfer_id, item_id, quantity) VALUES (?,?,?)');
  for (const [itemId, q] of lines) ins.run(tid, itemId, q);
  const f = nameOf(db, from);
  audit(db, user, 'BRANCH_TRANSFER', 'branch_transfer', tid, `Transfer #${tid}: ${f} → ${nameOf(db, to)}, ${lines.size} item(s)`);
  tellBranch(db, user, to, `Transfer #${tid} from ${f} is on its way`, 'Confirm it on the Transfers tab when it arrives.');
  return tid;
}

// Tell the people of a branch about a transfer — they find it on the Transfers tab of Stock.
function tellBranch(db, user, branchId, title, body, kind = 'REQUEST_UPDATE') {
  const N = require('./notify');
  N.notify(db, N.roleUsers(db, 'BRANCH', { branch_id: branchId }), { kind, title, body, link: TRANSFERS_TAB }, user);
}
function tellManagement(db, user, title, body, kind = 'REQUEST') {
  const N = require('./notify');
  N.notify(db, MANAGEMENT.flatMap((r) => N.roleUsers(db, r)), { kind, title, body, link: OFFICE_TAB }, user);
}

// The receiving branch says what arrived, or refuses; the sending branch can cancel while it is on its way, and after a short
// receipt says how much of the rest came back (what did not come back is lost).
function decideTransfer(db, user, transferId, { action, note, lines }) {
  branchOnly(user);
  return db.tx(() => {
    const t = db.prepare('SELECT * FROM branch_transfers WHERE id=?').get(id(transferId, 'transfer'));
    if (!t || (t.from_branch_id !== user.branch_id && t.to_branch_id !== user.branch_id)) throw notFound('Transfer not found');
    const rows = db.prepare('SELECT id, item_id, quantity, received_quantity, lost_quantity FROM branch_transfer_items WHERE transfer_id=?').all(t.id);
    const mine = t.to_branch_id === user.branch_id, why = text(note, 300);
    if (action === 'settle') return settle(db, user, t, rows, mine, why, lines);
    if (t.status !== 'SENT') throw conflict('This transfer is already closed');
    const status = { receive: 'RECEIVED', refuse: 'REJECTED', cancel: 'CANCELLED' }[action];
    if (!status) throw bad('Unknown action');
    if ((action === 'cancel') === mine) throw new AppError(403, action === 'cancel' ? 'Only the sending branch can cancel' : 'Only the receiving branch can confirm or refuse');
    if (action === 'refuse' && !why) throw bad('A reason is required');
    let missing = 0;
    if (action === 'receive') {
      // no lines = everything arrived (also what an older phone app sends)
      const got = amounts(rows, lines, 'received_quantity', (r) => r.quantity, 'More arrived than was sent — check the quantity');
      if (!rows.some((r) => (got.get(r.item_id) ?? r.quantity) > 0)) throw bad('Nothing arrived? Press Refuse and write the reason');
      const set = db.prepare('UPDATE branch_transfer_items SET received_quantity=? WHERE id=?');
      for (const r of rows) { const q = got.get(r.item_id) ?? r.quantity; set.run(q, r.id); missing += r.quantity - q; }
    }
    db.prepare('UPDATE branch_transfers SET status=?, decided_by=?, decided_at=?, decide_note=?, reminded_on=NULL, told_on=NULL WHERE id=?').run(status, user.id, S.now(), why, t.id);
    audit(db, user, 'BRANCH_TRANSFER', 'branch_transfer', t.id, `Transfer #${t.id} ${status.toLowerCase()}${missing ? `, ${missing} missing` : ''}${why ? ': ' + why : ''}`);
    const other = mine ? t.from_branch_id : t.to_branch_id, here = nameOf(db, user.branch_id);
    if (missing) tellBranch(db, user, other, `Transfer #${t.id} reached ${here} with ${missing} missing`, 'Say on the Transfers tab whether the rest came back or was lost.', 'REQUEST');
    else tellBranch(db, user, other, `Transfer #${t.id} was ${{ RECEIVED: 'received', REJECTED: 'refused', CANCELLED: 'cancelled' }[status]} by ${here}`, why);
    return { ok: true, status, missing };
  });
}
// { item → quantity } from what was typed, each between 0 and what is possible for that line
function amounts(rows, lines, key, most, tooMuch) {
  const out = new Map(), left = new Set(rows.map((r) => r.item_id));
  for (const l of S.arr(lines ?? [])) {
    const r = rows.find((x) => x.item_id === Number(l.item_id));
    if (!r || !left.delete(r.item_id)) throw bad('This item is not on the transfer');
    const q = qty(l[key]);
    if (q > most(r)) throw bad(tooMuch);
    out.set(r.item_id, q);
  }
  return out;
}
const missingOf = (r) => (r.received_quantity == null ? 0 : r.quantity - r.received_quantity);
function settle(db, user, t, rows, mine, why, lines) {
  if (mine) throw new AppError(403, 'Only the sending branch can say what happened to the rest');
  const short = rows.filter((r) => missingOf(r) > 0);
  if (t.status !== 'RECEIVED' || !short.length) throw conflict('Nothing is missing from this transfer');
  if (short.every((r) => r.lost_quantity != null)) throw conflict('This was already answered');
  const back = amounts(short, lines, 'back_quantity', missingOf, 'More came back than was missing — check the quantity');
  if (short.some((r) => !back.has(r.item_id))) throw bad('Say for every item how much came back');
  let lost = 0;
  const set = db.prepare('UPDATE branch_transfer_items SET lost_quantity=? WHERE id=?');
  for (const r of short) { const q = missingOf(r) - back.get(r.item_id); set.run(q, r.id); lost += q; }
  if (lost && !why) throw bad('Write what happened to what was lost');
  db.prepare('UPDATE branch_transfers SET settled_by=?, settled_at=?, settle_note=? WHERE id=?').run(user.id, S.now(), why, t.id);
  audit(db, user, 'BRANCH_TRANSFER', 'branch_transfer', t.id, `Transfer #${t.id}: ${lost ? `${lost} lost` : 'the rest came back'}${why ? ': ' + why : ''}`);
  if (lost) tellManagement(db, user, `Transfer #${t.id}: ${lost} lost between ${nameOf(db, t.from_branch_id)} and ${nameOf(db, t.to_branch_id)}`, why, 'REQUEST_UPDATE');
  return { ok: true, lost };
}

function listTransfers(db, user, { branch_id } = {}) {
  const b = scope(user, branch_id);
  const rows = db.prepare(`SELECT t.id, t.status, t.note, t.created_at, t.decided_at, t.decide_note, t.settled_at, t.settle_note, t.from_branch_id, t.to_branch_id,
      f.branch_name AS from_name, tb.branch_name AS to_name, u.name AS created_by_name
    FROM branch_transfers t JOIN branches f ON f.id=t.from_branch_id JOIN branches tb ON tb.id=t.to_branch_id JOIN users u ON u.id=t.created_by
    ${b ? 'WHERE t.from_branch_id=? OR t.to_branch_id=?' : ''} ORDER BY t.id DESC LIMIT 200`).all(...(b ? [b, b] : []));
  const lines = db.prepare(`SELECT ti.item_id, i.item_code, i.item_name, i.item_name_ar, ti.quantity, ti.received_quantity, ti.lost_quantity FROM branch_transfer_items ti JOIN items i ON i.id=ti.item_id WHERE ti.transfer_id=? ORDER BY i.sort_order`);
  for (const r of rows) {
    r.lines = lines.all(r.id);
    r.missing = r.lines.reduce((a, l) => a + missingOf(l), 0);
    r.to_settle = r.missing > 0 && r.lines.some((l) => missingOf(l) > 0 && l.lost_quantity == null);
  }
  return rows;
}

// ───────────────────────── usage between two counts ─────────────────────────
// used = opening count + received + transfers in − transfers out − waste − returned to the warehouse/factory − closing count.
// Only items counted in both counts can be worked out.
// What a transfer took from the sending branch
const GONE = 'CASE WHEN ti.lost_quantity IS NULL THEN ti.quantity ELSE ti.received_quantity + ti.lost_quantity END';
function usage(db, user, { branch_id, count_id } = {}) {
  const b = scope(user, branch_id);
  if (!b) throw bad('Choose the branch');
  const counts = db.prepare('SELECT id, count_date, created_at FROM branch_counts WHERE branch_id=? ORDER BY count_date DESC').all(b);
  const branch = db.prepare('SELECT id, branch_name FROM branches WHERE id=?').get(b);
  if (counts.length < 2) return { branch, counts, ready: false };
  const ci = count_id ? counts.findIndex((c) => c.id === Number(count_id)) : 0;
  if (ci < 0 || ci === counts.length - 1) throw bad('Choose a count that has an earlier count before it');
  return { branch, counts, ...between(db, user, b, counts[ci + 1], counts[ci]) };
}
// When a count was taken: the minute it was saved, if that was on its own day or before 4 in the morning after it (a branch
// still sells after it counted). A count entered or corrected on a later day says nothing about the hour: the end of its day then.
const countDay = (c) => ({ start: `${S.addDays(c.count_date, -1)}T21:00:00.000Z`, over: `${S.addDays(c.count_date, 1)}T01:00:00.000Z` });   // Riyadh midnight before it, and 04:00 after it
const hourKnown = (c) => { const d = countDay(c); return c.created_at >= d.start && c.created_at < d.over; };
function countedAt(c) {
  return hourKnown(c) ? c.created_at : `${c.count_date}T21:00:00.000Z`;
}
// Waste and returns carry a day, not an hour. One written down in the same hours as the count goes by the minute it was
// written: what was thrown away after the count is not in the count. Every other one goes by its day.
function beforeCount(c, day, writtenAt) {
  const d = countDay(c);
  if (hourKnown(c) && day >= c.count_date && day <= S.addDays(c.count_date, 1) && writtenAt >= d.start && writtenAt < d.over) return writtenAt <= c.created_at;
  return day <= c.count_date;
}
// What a branch used between two of its counts (open before close), and what its sales should have taken in the same days.
function between(db, user, b, open, close) {
  const qmap = (cid) => new Map(db.prepare('SELECT item_id, quantity FROM branch_count_items WHERE count_id=?').all(cid).map((r) => [r.item_id, r.quantity]));
  const opening = qmap(open.id), closing = qmap(close.id);
  const sum = (rows) => new Map(rows.map((r) => [r.item_id, r.n]));
  const after = countedAt(open), upto = countedAt(close);   // sales, receipts and transfers all count between these two moments
  const dated = (rows) => { const m = new Map(); for (const r of rows) if (!beforeCount(open, r.day, r.created_at) && beforeCount(close, r.day, r.created_at)) m.set(r.item_id, (m.get(r.item_id) || 0) + r.quantity); return m; };
  const days = [open.count_date, S.addDays(close.count_date, 1)];
  const received = sum(db.prepare(`SELECT ri.item_id, SUM(ri.received_quantity) n FROM receiving_items ri JOIN receivings r ON r.id=ri.receiving_id
    WHERE r.branch_id=? AND r.received_at > ? AND r.received_at <= ? GROUP BY ri.item_id`).all(b, after, upto));
  const tin = sum(db.prepare(`SELECT ti.item_id, SUM(COALESCE(ti.received_quantity, ti.quantity)) n FROM branch_transfer_items ti JOIN branch_transfers t ON t.id=ti.transfer_id
    WHERE t.to_branch_id=? AND t.status='RECEIVED' AND t.decided_at > ? AND t.decided_at <= ? GROUP BY ti.item_id`).all(b, after, upto));
  // what came back never left; what is missing counts as gone until the sending branch answers
  const tout = sum(db.prepare(`SELECT ti.item_id, SUM(${GONE}) n FROM branch_transfer_items ti JOIN branch_transfers t ON t.id=ti.transfer_id
    WHERE t.from_branch_id=? AND t.status='RECEIVED' AND t.decided_at > ? AND t.decided_at <= ? GROUP BY ti.item_id`).all(b, after, upto));
  const waste = dated(db.prepare('SELECT item_id, quantity, waste_date AS day, created_at FROM branch_waste w WHERE NOT EXISTS (SELECT 1 FROM branch_waste_cancelled x WHERE x.waste_id=w.id) AND branch_id=? AND waste_date BETWEEN ? AND ?').all(b, ...days));
  const returned = dated(db.prepare("SELECT item_id, quantity, adj_date AS day, created_at FROM stock_adjustments WHERE kind='BRANCH_RETURN' AND branch_id=? AND adj_date BETWEEN ? AND ?").all(b, ...days));
  const items = S.itemsById(db), cost = costAt(db), showCost = user.role !== BR;
  // what the branch's sales should have taken (portions sold × the menu recipes), to set beside what was used
  const exp = MRC.expectedUse(db, b, after, upto);
  const r2 = (n) => Math.round(n * 100) / 100;
  const lines = [];
  for (const [itemId, closeQty] of closing) {
    if (!opening.has(itemId)) continue;
    const it = items.get(itemId);
    const l = { item_id: itemId, item_code: it.item_code, item_name: it.item_name, item_name_ar: it.item_name_ar, opening: opening.get(itemId), received: received.get(itemId) || 0,
      transfers_in: tin.get(itemId) || 0, transfers_out: tout.get(itemId) || 0, waste: waste.get(itemId) || 0, returned: returned.get(itemId) || 0, closing: closeQty };
    l.used = l.opening + l.received + l.transfers_in - l.transfers_out - l.waste - l.returned - l.closing;
    l.expected = exp.items.has(itemId) ? r2(exp.items.get(itemId)) : null;      // null: no menu recipe that was sold uses this item
    l.gap = l.expected === null ? null : r2(l.used - l.expected);               // above 0: more was used than the sales explain
    if (showCost) { const c = cost.get(itemId, close.count_date)?.unit_cost_h ?? null; l.unit_cost_h = c; l.used_value_h = c === null ? null : l.used * c; l.waste_value_h = c === null ? null : l.waste * c;
      l.gap_value_h = c === null || l.gap === null ? null : Math.round(l.gap * c); }
    lines.push(l);
  }
  lines.sort((x, y) => x.item_code.localeCompare(y.item_code));
  const out = { ready: true, from: open.count_date, to: close.count_date, count_id: close.id, lines,
    not_comparable: [...closing.keys()].filter((k) => !opening.has(k)).length, negative: lines.filter((l) => l.used < 0).length };
  out.sales = { linked: exp.linked, orders: exp.orders, orders_unread: exp.orders_unread, portions: exp.portions, without_recipe: exp.without_recipe, missing: exp.missing, compared: lines.filter((l) => l.expected !== null).length,
    enough: exp.linked && coverOf(exp) >= USE_MIN_COVER };  // enough of the sales are explained to judge the branch by
  if (showCost) { out.used_value_h = lines.reduce((a, l) => a + (l.used_value_h || 0), 0); out.waste_value_h = lines.reduce((a, l) => a + (l.waste_value_h || 0), 0);
    out.over_value_h = lines.reduce((a, l) => a + Math.max(0, l.gap_value_h || 0), 0); out.under_value_h = lines.reduce((a, l) => a - Math.min(0, l.gap_value_h || 0), 0); }
  return out;
}

// ───────────────────────── photos ─────────────────────────
const MAX_PHOTO_BYTES = 1_500_000, MAX_PHOTOS = 3;
function photoOwner(db, kind, refId) {
  if (kind === 'RECEIVING') { const o = db.prepare('SELECT branch_id, status FROM orders WHERE id=?').get(refId); return o && { branch_id: o.branch_id, ok: o.status === 'RECEIVED' }; }
  if (kind === 'WASTE') { const w = db.prepare('SELECT branch_id FROM branch_waste WHERE id=?').get(refId); return w && { branch_id: w.branch_id, ok: true }; }
  if (kind === 'RETURN') { const r = db.prepare('SELECT branch_id FROM branch_returns WHERE id=?').get(refId); return r && { branch_id: r.branch_id, ok: true }; }
  return null;
}

// data: a base64 JPEG or PNG (the browser shrinks photos before sending them).
function addPhoto(db, user, { kind, ref_id, data }) {
  branchOnly(user);
  const ref = id(ref_id, 'reference');
  const owner = photoOwner(db, String(kind), ref);
  if (!owner || owner.branch_id !== user.branch_id) throw notFound('Not found');
  if (!owner.ok) throw conflict('Photos can be added after receiving is confirmed');
  if (db.prepare('SELECT COUNT(*) n FROM attachments WHERE kind=? AND ref_id=?').get(kind, ref).n >= MAX_PHOTOS) throw conflict(`At most ${MAX_PHOTOS} photos`);
  const buf = Buffer.from(String(data || '').replace(/^data:[^,]*,/, ''), 'base64');
  const isJpeg = buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  const isPng = buf.length > 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  if (!isJpeg && !isPng) throw bad('That file is not a photo (JPEG or PNG)');
  if (buf.length > MAX_PHOTO_BYTES) throw new AppError(413, 'The photo is too large');
  const name = `${kind.toLowerCase()}-${ref}-${crypto.randomBytes(8).toString('hex')}.${isJpeg ? 'jpg' : 'png'}`;
  putFile(db, name, buf);
  const aid = Number(db.prepare('INSERT INTO attachments (kind, ref_id, file_name, mime, size, created_by, created_at) VALUES (?,?,?,?,?,?,?)')
    .run(kind, ref, name, isJpeg ? 'image/jpeg' : 'image/png', buf.length, user.id, S.now()).lastInsertRowid);
  return { id: aid };
}

function canSeePhoto(db, user, a) {
  if (SEE_ALL.includes(user.role)) return true;
  return user.role === BR && photoOwner(db, a.kind, a.ref_id)?.branch_id === user.branch_id;
}
function listPhotos(db, user, { kind, ref_id }) {
  const ref = id(ref_id, 'reference');
  const rows = db.prepare('SELECT id, kind, ref_id FROM attachments WHERE kind=? AND ref_id=? ORDER BY id').all(String(kind), ref);
  return rows.filter((a) => canSeePhoto(db, user, a)).map((a) => ({ id: a.id }));
}
function getPhoto(db, user, photoId) {
  const a = db.prepare('SELECT * FROM attachments WHERE id=?').get(id(photoId, 'photo'));
  if (!a || !canSeePhoto(db, user, a)) throw notFound('Not found');
  const f = readFile(db, a.file_name);
  if (!f) throw notFound('Not found');
  return { ...f, mime: a.mime };
}

// The share of what was sold that the expected figure explains: orders whose items were read × portions that have a recipe.
const coverOf = (s) => (s.portions > 0 && s.orders > 0 ? ((s.orders - s.orders_unread) / s.orders) * ((s.portions - s.without_recipe) / s.portions) : 0);
// Used against expected in one figure, for the Branch Scorecard and the alerts (both seen by the office only). It covers the
// items a sold menu recipe takes that have a cost. It judges only when nearly all portions sold have a recipe and nearly all
// orders have their items: with either missing the expected figure is too low and the branch would look worse than it is.
const USE_MIN_COVER = 0.9;     // the share of portions sold that must have a recipe
const USE_FREE_PCT = 10;       // up to this much above expected costs nothing: portions are never exact
const USE_POINTS = 15;         // the most a branch loses on the scorecard
function useSummary(u) {
  const lines = u.lines.filter((l) => l.expected != null && l.unit_cost_h != null);
  const expected_h = Math.round(lines.reduce((a, l) => a + l.expected * l.unit_cost_h, 0));
  const gap_h = lines.reduce((a, l) => a + l.gap_value_h, 0);
  const cover = u.sales.portions ? (u.sales.portions - u.sales.without_recipe) / u.sales.portions : 0;   // of the portions read
  const judged = u.sales.enough && lines.length > 0 && expected_h > 0;
  return { judged, from: u.from, to: u.to, portions: u.sales.portions, cover_pct: Math.floor(cover * 100), expected_h, gap_h, gap_pct: expected_h ? Math.round((gap_h / expected_h) * 1000) / 10 : null, lines };
}
const OFFICE_VIEW = { role: 'CFO' };
const lastCount = (db, b, op, day) => db.prepare(`SELECT id, count_date, created_at FROM branch_counts WHERE branch_id=? AND count_date ${op} ? ORDER BY count_date DESC LIMIT 1`).get(b, day);
/** For the Branch Scorecard: from the last count on or before the period's first day (or the first one in it) to the last count in it. */
function useScore(db, b, f, t) {
  const close = lastCount(db, b, '<=', t);
  if (!close || close.count_date < f) return null;
  const open = lastCount(db, b, '<=', f) || db.prepare('SELECT id, count_date, created_at FROM branch_counts WHERE branch_id=? AND count_date > ? ORDER BY count_date LIMIT 1').get(b, f);
  if (!open || open.count_date >= close.count_date) return null;
  const s = useSummary(between(db, OFFICE_VIEW, b, open, close));
  return { ...s, lost: s.judged ? Math.min(USE_POINTS, Math.round(Math.max(0, s.gap_pct - USE_FREE_PCT) / 2)) : 0 };
}
/** For the alerts: the branch's last two counts up to a day, when the later one is at most a week old. */
function useLatest(db, b, day) {
  const close = lastCount(db, b, '<=', day);
  if (!close || close.count_date < S.addDays(day, -7)) return null;
  const open = lastCount(db, b, '<', close.count_date);
  return open ? { open, close } : null;
}

// what checks first and then saves runs under the write lock from start to end (locked.js)
const { locked } = require('./locked');
module.exports = { useScore, useLatest, useSummary, useBetween: (db, b, open, close) => useSummary(between(db, OFFICE_VIEW, b, open, close)), USE_FREE_PCT, USE_POINTS, USE_MIN_COVER, saveCount, listCounts, getCount, addWaste: locked(addWaste), listWaste, wasteReport, decideTransfer, listTransfers, usage,
  addPhoto, listPhotos, getPhoto, WASTE_REASONS, riyadhDay, internal: { sendTransfer, pickLines, tellBranch, tellManagement, nameOf, branchOnly, text, MANAGEMENT, SEE_ALL, GONE } };
