'use strict';
// Short deliveries: when a branch receives less than was sent, the warehouse or factory manager who sent it must say
// why. They are told at once, and again every morning until every short item has a reason (Ahmed, 24 Dec 2026).
// Nothing here moves stock: what was accepted has left the shelf, and the books already count what did not arrive.
const S = require('./services');
const N = require('./notify');

const { AppError, bad, notFound, id, audit, whOf } = S;
const REASONS = ['LOADING', 'DRIVER', 'DAMAGED', 'COUNTING'];
const { DEPT_REASONS } = require('./shortreasons'); // the warehouse or factory bears these; the branch bears the others
const REMIND_AT = '08:00'; // Riyadh time of the morning reminder
const HISTORY_DAYS = 90;
const LINK = '#/short-deliveries';
const mgrOnly = (u) => { if (u.role !== 'WAREHOUSE_MANAGER') throw new AppError(403, 'Only the warehouse or factory manager can do this'); };

// Called when a branch confirms receiving, inside the same transaction. lines: [{ item_id, sent, received }], short ones only.
function report(db, user, order, lines) {
  if (!lines.length) return;
  const t = S.now();
  const ins = db.prepare('INSERT INTO delivery_shortages (order_id, item_id, branch_id, warehouse_id, sent, received, reported_at) VALUES (?,?,?,?,?,?,?)');
  for (const l of lines) ins.run(order.id, l.item_id, order.branch_id, order.warehouse_id, l.sent, l.received, t);
  const branch = db.prepare('SELECT branch_name FROM branches WHERE id=?').get(order.branch_id).branch_name;
  N.notify(db, N.roleUsers(db, 'WAREHOUSE_MANAGER', { warehouse_id: order.warehouse_id }), { kind: 'REQUEST', link: LINK,
    title: `Short delivery: ${branch}, order #${order.id}`, body: `${lines.length} item(s) arrived short. Choose the reason for each.` }, user);
}

function rows(db, where, params) {
  return db.prepare(`SELECT s.id, s.order_id, o.order_date, s.item_id, i.item_code, i.item_name, i.item_name_ar, i.unit, i.photo, i.category, s.sent, s.received, s.reason, s.note,
      s.reported_at, s.decided_at, u.name AS decided_by_name, b.branch_name, r.notes AS receiving_notes,
      (SELECT d.name FROM order_sections x JOIN drivers d ON d.id=x.driver_id WHERE x.order_id=s.order_id AND x.section=i.category) AS driver_name
    FROM delivery_shortages s JOIN orders o ON o.id=s.order_id JOIN items i ON i.id=s.item_id JOIN branches b ON b.id=s.branch_id
    LEFT JOIN receivings r ON r.order_id=s.order_id LEFT JOIN users u ON u.id=s.decided_by
    WHERE ${where} ORDER BY s.reported_at DESC, s.order_id DESC, i.sort_order`).all(...params);
}

const paidBy = (reason) => (DEPT_REASONS.includes(reason) ? 'DEPARTMENT' : 'BRANCH');
const priced = (cost, x) => { const c = cost(x.item_id, x.order_date); return c === null ? null : c * (x.sent - x.received); };

// What short deliveries cost in a period (by the day of the order, as in the books), by reason and by branch, for the
// Losses page. A delivery received before reasons were asked for has none and stays with the branch.
function costs(db, user, { from, to }, cost = require('./ledger').internal.bookCost(db)) {
  const mine = user.role === 'WAREHOUSE_MANAGER';
  const lines = db.prepare(`SELECT o.id AS order_id, o.order_date, o.branch_id, b.branch_name, w.code AS source_code, w.name AS source_name, ri.item_id, i.item_code, i.item_name, i.item_name_ar,
      ri.accepted_quantity AS sent, ri.received_quantity AS received, s.reason, s.note
    FROM receiving_items ri JOIN receivings r ON r.id=ri.receiving_id JOIN orders o ON o.id=r.order_id JOIN items i ON i.id=ri.item_id
    JOIN branches b ON b.id=o.branch_id JOIN warehouses w ON w.id=o.warehouse_id LEFT JOIN delivery_shortages s ON s.order_id=o.id AND s.item_id=ri.item_id
    WHERE ri.received_quantity < ri.accepted_quantity AND o.order_date BETWEEN ? AND ?${mine ? ' AND o.warehouse_id=?' : ''} ORDER BY o.order_date DESC, o.id DESC, i.sort_order`).all(from, to, ...(mine ? [whOf(user)] : []));
  const zero = () => ({ quantity: 0, value_h: 0, unpriced: 0 });
  const add = (g, x) => { g.quantity += x.quantity; g.value_h += x.value_h || 0; if (x.value_h === null) g.unpriced++; };
  const total = zero(), department = zero(), branch = zero(), reasons = new Map(), branches = new Map();
  for (const x of lines) {
    x.quantity = x.sent - x.received; x.value_h = priced(cost, x); x.paid_by = paidBy(x.reason);
    const k = x.reason || 'NONE';
    if (!reasons.has(k)) reasons.set(k, { key: k, label: k, paid_by: x.paid_by, ...zero() });
    if (!branches.has(x.branch_id)) branches.set(x.branch_id, { key: x.branch_id, label: x.branch_name, ...zero() });
    for (const g of [total, x.paid_by === 'DEPARTMENT' ? department : branch, reasons.get(k), branches.get(x.branch_id)]) add(g, x);
  }
  const sorted = (m) => [...m.values()].sort((a, b) => b.value_h - a.value_h || b.quantity - a.quantity);
  return { ...total, department_h: department.value_h, branch_h: branch.value_h, by_reason: sorted(reasons), by_branch: sorted(branches), rows: lines };
}

// The manager's page: what still needs a reason, and the last 90 days with a total per reason.
function list(db, user) {
  mgrOnly(user);
  const wh = whOf(user), since = new Date(Date.now() - HISTORY_DAYS * 864e5).toISOString();
  const waiting = rows(db, 's.warehouse_id=? AND s.reason IS NULL', [wh]);
  const explained = rows(db, 's.warehouse_id=? AND s.reason IS NOT NULL AND s.reported_at>=?', [wh, since]);
  const cost = require('./ledger').internal.bookCost(db);
  for (const x of [...waiting, ...explained]) x.value_h = priced(cost, x);
  const by = new Map(REASONS.map((r) => [r, { reason: r, paid_by: paidBy(r), items: 0, units: 0, value_h: 0, unpriced: 0 }]));
  for (const x of explained) { const g = by.get(x.reason); g.items++; g.units += x.sent - x.received; g.value_h += x.value_h || 0; if (x.value_h === null) g.unpriced++; }
  return { waiting, explained, by_reason: [...by.values()], days: HISTORY_DAYS };
}

// reasons: [{ item_id, reason, note }] for one order. A reason can be corrected later; the change log keeps both.
function explain(db, user, orderId, { reasons } = {}) {
  mgrOnly(user);
  const oid = id(orderId, 'order');
  const want = new Map();
  for (const r of S.arr(reasons, 'reasons')) {
    if (!REASONS.includes(r.reason)) throw bad('Choose a reason');
    want.set(id(r.item_id, 'item'), { reason: r.reason, note: String(r.note ?? '').trim().slice(0, 300) || null });
  }
  if (!want.size) throw bad('Choose a reason');
  return db.tx(() => {
    const have = new Map(db.prepare(`SELECT s.item_id, s.reason, s.note, i.item_code FROM delivery_shortages s JOIN items i ON i.id=s.item_id
      WHERE s.order_id=? AND s.warehouse_id=?`).all(oid, whOf(user)).map((r) => [r.item_id, r]));
    if (!have.size || [...want.keys()].some((k) => !have.has(k))) throw notFound('Short delivery not found');
    const up = db.prepare('UPDATE delivery_shortages SET reason=?, note=?, decided_by=?, decided_at=? WHERE order_id=? AND item_id=?');
    const said = [];
    for (const [itemId, r] of want) {
      const was = have.get(itemId);
      if (was.reason === r.reason && was.note === r.note) continue;
      up.run(r.reason, r.note, user.id, S.now(), oid, itemId);
      said.push(`${was.item_code} ${was.reason ? `${was.reason}→` : ''}${r.reason}${r.note ? ` (${r.note})` : ''}`);
    }
    if (said.length) audit(db, user, 'SHORTAGE_EXPLAINED', 'order', oid, `Short delivery on order #${oid}: ${said.join(', ')}`);
    return { ok: true, saved: said.length, left: db.prepare('SELECT COUNT(*) n FROM delivery_shortages WHERE order_id=? AND reason IS NULL').get(oid).n };
  });
}

const waitingCount = (db, wh) => db.prepare('SELECT COUNT(*) n FROM delivery_shortages WHERE warehouse_id=? AND reason IS NULL').get(wh).n;
// The reasons of one order, for its page: Map item_id → { reason, note }.
const forOrder = (db, orderId) => new Map(db.prepare('SELECT item_id, reason, note FROM delivery_shortages WHERE order_id=?').all(orderId).map((r) => [r.item_id, r]));

// Every hour: from 08:00, once a day, remind each manager who still owes a reason for a delivery of an earlier day.
function remind(db, at = new Date()) {
  const local = N.internal.riyadh(at), day = local.slice(0, 10);
  if (local.slice(11, 16) < REMIND_AT) return 0;
  const midnight = new Date(Date.parse(`${day}T00:00:00+03:00`)).toISOString();
  let n = 0;
  for (const w of db.prepare(`SELECT warehouse_id AS id, COUNT(*) items, COUNT(DISTINCT order_id) orders FROM delivery_shortages
      WHERE reason IS NULL AND reported_at<? GROUP BY warehouse_id`).all(midnight)) {
    const key = `shortages.reminded.${w.id}`;
    if (db.prepare('SELECT value FROM app_meta WHERE key=?').get(key)?.value === day) continue;
    db.tx(() => {
      db.prepare('INSERT INTO app_meta (key, value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run(key, day);
      N.notify(db, N.roleUsers(db, 'WAREHOUSE_MANAGER', { warehouse_id: w.id }), { kind: 'REQUEST', link: LINK,
        title: `Short deliveries still without a reason: ${w.orders} order(s)`, body: `${w.items} item(s) arrived short. Choose the reason for each.` });
    });
    n++;
  }
  return n;
}

module.exports = { REASONS, DEPT_REASONS, report, list, costs, explain, waitingCount, forOrder, remind };
