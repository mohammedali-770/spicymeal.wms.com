'use strict';
// Supplier score: how each supplier delivered over the last 180 days, worked out from what is already
// recorded (purchase orders with their expected date, deliveries, quotations, goods returned). Nobody
// types anything for it. Like the Branch Scorecard, every supplier starts at 100 and loses points:
//   up to 40 for purchase orders whose first delivery came after the expected date, or has not come
//            once that date has passed (an order due today is not judged until the day is over),
//   up to 25 for order lines not delivered in full (on orders where a delivery came),
//   up to 20 for delivered lines charged above the agreed price (the quotation's price when the order
//            came from a quotation, otherwise the order's price),
//   up to 15 for goods returned to the supplier (all 15 at 5% of the units received).
// A part with nothing to judge loses nothing. A supplier gets a score once there are at least three
// things to judge (orders due plus deliveries); before that the screens say there is not enough yet.
// A warehouse or factory manager sees the score from their own department's orders only.
const S = require('./services');

const { notFound, id, whOf, AppError } = S;
const MGR = 'WAREHOUSE_MANAGER', ADM = 'ADMIN', ACC = 'ACCOUNTANT', CFO = 'CFO';
const DAYS = 180, MIN_BASE = 3;
const MAX = { late: 40, short: 25, price: 20, returned: 15 };
const RETURN_ALL_PCT = 5;
const DUE = "('APPROVED','PARTIALLY_RECEIVED','RECEIVED','CLOSED')";

const addDays = (d, n) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
const daysBetween = (a, b) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 864e5);
const canSee = (u) => { if (![MGR, ADM, ACC, CFO].includes(u.role)) throw new AppError(403, 'You do not have access to this'); };

// Everything the score is made of, for one supplier or all of them.
function facts(db, user, supplierId) {
  const to = S.today(), from = addDays(to, -(DAYS - 1));
  const wh = user.role === MGR ? whOf(user) : null;
  const and = (col, sup) => `${wh ? ` AND ${col}=${Number(wh)}` : ''}${supplierId ? ` AND ${sup}=${Number(supplierId)}` : ''}`;
  // purchase orders that were due in the period: approved, with an expected date that has come
  const orders = db.prepare(`SELECT po.id, po.number, po.supplier_id, po.status, po.order_date, po.expected_date,
      (SELECT MIN(r.received_date) FROM supplier_receipts r WHERE r.po_id=po.id AND r.cancelled_at IS NULL) AS first_delivery,
      (SELECT q.id FROM quote_requests q WHERE q.po_id=po.id ORDER BY q.id LIMIT 1) AS quote_id
    FROM purchase_orders po WHERE po.status IN ${DUE} AND po.expected_date IS NOT NULL AND po.expected_date BETWEEN ? AND ?${and('po.warehouse_id', 'po.supplier_id')}
    ORDER BY po.expected_date DESC, po.id DESC`).all(from, to);
  const lines = orders.length ? db.prepare(`SELECT pi.po_id, pi.item_id, i.item_code, i.item_name, i.item_name_ar, pi.quantity, pi.unit_price_h,
      COALESCE((SELECT SUM(ri.quantity) FROM supplier_receipt_items ri JOIN supplier_receipts r ON r.id=ri.receipt_id AND r.cancelled_at IS NULL
        WHERE r.po_id=pi.po_id AND ri.item_id=pi.item_id),0) AS received
    FROM purchase_order_items pi JOIN items i ON i.id=pi.item_id JOIN purchase_orders po ON po.id=pi.po_id
    WHERE po.status IN ${DUE} AND po.expected_date IS NOT NULL AND po.expected_date BETWEEN ? AND ?${and('po.warehouse_id', 'po.supplier_id')}`).all(from, to) : [];
  // delivered lines of a purchase order, with the price that was agreed: the quotation's when there is one
  const priced = db.prepare(`SELECT r.supplier_id, r.id AS receipt_id, r.received_date, po.id AS po_id, po.number, ri.item_id, i.item_code, i.item_name, i.item_name_ar, ri.quantity, ri.unit_cost_h AS charged_h,
      COALESCE((SELECT qi.unit_price_h FROM quote_requests q JOIN quote_request_items qi ON qi.quote_id=q.id AND qi.item_id=ri.item_id
        WHERE q.po_id=po.id AND qi.unit_price_h IS NOT NULL ORDER BY q.id LIMIT 1), pi.unit_price_h) AS agreed_h
    FROM supplier_receipt_items ri JOIN supplier_receipts r ON r.id=ri.receipt_id AND r.cancelled_at IS NULL JOIN purchase_orders po ON po.id=r.po_id
      JOIN purchase_order_items pi ON pi.po_id=po.id AND pi.item_id=ri.item_id JOIN items i ON i.id=ri.item_id
    WHERE ri.unit_cost_h IS NOT NULL AND r.received_date BETWEEN ? AND ?${and('r.warehouse_id', 'r.supplier_id')}
    ORDER BY r.received_date DESC, r.id DESC`).all(from, to);
  const received = db.prepare(`SELECT r.supplier_id, COUNT(DISTINCT r.id) AS deliveries, COALESCE(SUM(ri.quantity),0) AS units
    FROM supplier_receipts r LEFT JOIN supplier_receipt_items ri ON ri.receipt_id=r.id
    WHERE r.cancelled_at IS NULL AND r.received_date BETWEEN ? AND ?${and('r.warehouse_id', 'r.supplier_id')} GROUP BY r.supplier_id`).all(from, to);
  const returns = db.prepare(`SELECT a.supplier_id, a.adj_date, a.quantity, a.reason, a.note, i.item_code, i.item_name, i.item_name_ar
    FROM stock_adjustments a JOIN items i ON i.id=a.item_id
    WHERE a.kind='SUPPLIER_RETURN' AND a.supplier_id IS NOT NULL AND a.adj_date BETWEEN ? AND ?${and('a.warehouse_id', 'a.supplier_id')}
    ORDER BY a.adj_date DESC, a.id DESC`).all(from, to);
  // an order due today that has not come yet is not late yet: it is judged from tomorrow, or as soon as it is delivered
  const judged = orders.filter((o) => o.first_delivery || o.expected_date < to), ids = new Set(judged.map((o) => o.id));
  return { from, to, orders: judged, lines: lines.filter((l) => ids.has(l.po_id)), priced, received, returns };
}

function scoreOf(f) {
  const lost = {
    late: f.orders_due ? Math.round((f.orders_late / f.orders_due) * MAX.late) : 0,
    short: f.lines ? Math.round((f.lines_short / f.lines) * MAX.short) : 0,
    price: f.priced_lines ? Math.round((f.lines_over / f.priced_lines) * MAX.price) : 0,
    returned: f.units_received ? Math.min(MAX.returned, Math.round((f.units_returned / f.units_received) * 100 * (MAX.returned / RETURN_ALL_PCT))) : 0,
  };
  const enough = f.orders_due + f.deliveries >= MIN_BASE;
  return { lost, score: enough ? Math.max(0, 100 - lost.late - lost.short - lost.price - lost.returned) : null };
}

function build(f, today) {
  const by = new Map();
  const at = (sid) => { if (!by.has(sid)) by.set(sid, { orders_due: 0, orders_late: 0, lines: 0, lines_short: 0, priced_lines: 0, lines_over: 0, extra_h: 0, deliveries: 0, units_received: 0, units_returned: 0 }); return by.get(sid); };
  const sup = new Map(f.orders.map((o) => [o.id, o.supplier_id]));
  for (const o of f.orders) {
    const s = at(o.supplier_id);
    o.late = !o.first_delivery || o.first_delivery > o.expected_date;
    o.days_late = o.late ? daysBetween(o.expected_date, o.first_delivery || today) : 0;
    o.lines = 0; o.lines_short = 0;
    s.orders_due += 1; if (o.late) s.orders_late += 1;
  }
  const order = new Map(f.orders.map((o) => [o.id, o]));
  for (const l of f.lines) {
    const s = at(sup.get(l.po_id)), o = order.get(l.po_id);
    if (!o.first_delivery) continue;   // nothing came yet: that order is late, not short
    s.lines += 1; o.lines += 1;
    if (l.received < l.quantity) { s.lines_short += 1; o.lines_short += 1; }
  }
  for (const p of f.priced) {
    const s = at(p.supplier_id);
    s.priced_lines += 1;
    if (p.charged_h > p.agreed_h) { s.lines_over += 1; s.extra_h += (p.charged_h - p.agreed_h) * p.quantity; }
  }
  for (const r of f.received) { const s = at(r.supplier_id); s.deliveries = r.deliveries; s.units_received = r.units; }
  for (const r of f.returns) at(r.supplier_id).units_returned += r.quantity;
  for (const s of by.values()) {
    s.returned_pct = s.units_received ? Math.round((s.units_returned / s.units_received) * 1000) / 10 : null;
    Object.assign(s, scoreOf(s));
  }
  return by;
}

const RULES = { days: DAYS, min_base: MIN_BASE, max: MAX, return_all_pct: RETURN_ALL_PCT };

// Every active supplier with its score, best first; suppliers with nothing to judge come last.
function listScores(db, user) {
  canSee(user);
  const f = facts(db, user, null), by = build(f, f.to);
  const rows = db.prepare('SELECT id, supplier_name FROM suppliers WHERE active=1 ORDER BY supplier_name').all()
    .map((s) => ({ id: s.id, supplier_name: s.supplier_name, ...(by.get(s.id) || EMPTY()) }));
  rows.sort((a, b) => (b.score ?? -1) - (a.score ?? -1) || (b.orders_due + b.deliveries) - (a.orders_due + a.deliveries) || a.supplier_name.localeCompare(b.supplier_name));
  return { from: f.from, to: f.to, rules: RULES, own_department: user.role === MGR, suppliers: rows };
}
function EMPTY() {
  const s = { orders_due: 0, orders_late: 0, lines: 0, lines_short: 0, priced_lines: 0, lines_over: 0, extra_h: 0, deliveries: 0, units_received: 0, units_returned: 0, returned_pct: null };
  return Object.assign(s, scoreOf(s));
}

// Only the scores, by supplier id, for a mark beside a supplier's name on another screen.
function scoreMap(db, user) {
  if (![MGR, ADM, ACC, CFO].includes(user.role)) return {};
  const f = facts(db, user, null);
  return Object.fromEntries([...build(f, f.to)].filter(([, s]) => s.score != null).map(([sid, s]) => [sid, s.score]));
}

// One supplier: the score and what is behind it.
function getScore(db, user, supplierId) {
  canSee(user);
  const s = db.prepare('SELECT id, supplier_name FROM suppliers WHERE id=?').get(id(supplierId, 'supplier'));
  if (!s) throw notFound('Supplier not found');
  const f = facts(db, user, s.id), sum = build(f, f.to).get(s.id) || EMPTY();
  return { from: f.from, to: f.to, rules: RULES, own_department: user.role === MGR, supplier: { ...s, ...sum },
    orders: f.orders.slice(0, 100).map((o) => ({ id: o.id, number: o.number, status: o.status, expected_date: o.expected_date, first_delivery: o.first_delivery, late: o.late, days_late: o.days_late, lines: o.lines, lines_short: o.lines_short, from_quotation: !!o.quote_id })),
    price_differences: f.priced.filter((p) => p.charged_h > p.agreed_h).slice(0, 100).map((p) => ({ received_date: p.received_date, po_id: p.po_id, number: p.number, item_code: p.item_code, item_name: p.item_name, item_name_ar: p.item_name_ar, quantity: p.quantity, agreed_h: p.agreed_h, charged_h: p.charged_h, extra_h: (p.charged_h - p.agreed_h) * p.quantity })),
    returns: f.returns.slice(0, 100).map(({ supplier_id, ...r }) => r) };
}

module.exports = { listScores, getScore, scoreMap, RULES };
