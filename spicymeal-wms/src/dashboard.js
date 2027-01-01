'use strict';
// The owner's view: one page of key figures for the month, a score for every branch,
// and the barcode lookup used by the phone scanner. Everything here only reads.
const S = require('./services');
const F = require('./finance');

const { AppError, reqDate, bad, notFound, today, addDays, IN, COMMITTED } = S;
const ADM = 'ADMIN', CFO = 'CFO', ACC = 'ACCOUNTANT';
const RIYADH = (col) => `date(${col}, '+3 hours')`;
const COST_AT = (itemCol, dateCol) => `(SELECT c.unit_cost_h FROM item_costs c WHERE c.item_id=${itemCol} AND c.effective_from<=${dateCol} ORDER BY c.effective_from DESC, c.id DESC LIMIT 1)`;
const prevMonthSameDay = (d) => { // the same day number last month, clamped to that month's length
  const [y, m, day] = d.split('-').map(Number);
  const last = new Date(Date.UTC(y, m - 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m - 2, Math.min(day, last))).toISOString().slice(0, 10);
};

// ───────────────────────── owner dashboard ─────────────────────────
function ownerDashboard(db, user) {
  if (![ADM, CFO].includes(user.role)) throw new AppError(403, 'Only the administrator and the CFO can see this');
  const fin = { ...user, role: CFO }; // the finance reports below are read-only
  const PY = require('./payables'), P = require('./purchasing'), BS = require('./branchstock');
  const t = today(), from = `${t.slice(0, 7)}-01`;
  const pt = prevMonthSameDay(t), pfrom = `${pt.slice(0, 7)}-01`;
  const one = (sql, ...p) => db.prepare(sql).get(...p).n;
  const period = (f, to) => ({
    issued_h: F.branchesSummary(db, fin, { from: f, to }).totals.total_value_h,
    purchases_h: one(`SELECT COALESCE(SUM(ri.quantity * ri.unit_cost_h),0) n FROM supplier_receipt_items ri JOIN supplier_receipts r ON r.id=ri.receipt_id AND r.cancelled_at IS NULL WHERE r.received_date BETWEEN ? AND ?`, f, to),
    written_off_h: P.lossesReport(db, fin, { from: f, to }).written_off.value_h,
    branch_waste_h: BS.wasteReport(db, fin, { from: f, to }).total_h,
    maintenance_h: one(`SELECT COALESCE(SUM(cost_h),0) n FROM maint_jobs WHERE status IN ('DONE','CLOSED') AND cost_h IS NOT NULL AND ${RIYADH('done_at')} BETWEEN ? AND ?`, f, to),
    orders: one(`SELECT COUNT(*) n FROM orders WHERE order_date BETWEEN ? AND ? AND status IN (${IN(COMMITTED)})`, f, to, ...COMMITTED),
  });
  const now = period(from, t), before = period(pfrom, pt);
  const pay = PY.payables(db, fin);
  const summary = F.branchesSummary(db, fin, { from, to: t });
  const trendFrom = addDays(t, -13);
  const byDay = new Map(db.prepare(`SELECT o.order_date d, COALESCE(SUM(oi.accepted_quantity * ${COST_AT('oi.item_id', 'o.order_date')}),0) h, COUNT(DISTINCT o.id) n
    FROM orders o JOIN order_items oi ON oi.order_id=o.id AND oi.accepted_quantity>0
    WHERE o.order_date BETWEEN ? AND ? AND o.status IN (${IN(COMMITTED)}) GROUP BY o.order_date`).all(trendFrom, t, ...COMMITTED).map((r) => [r.d, r]));
  const trend = []; for (let i = 0; i < 14; i++) { const d = addDays(trendFrom, i); trend.push({ date: d, value_h: byDay.get(d)?.h || 0, orders: byDay.get(d)?.n || 0 }); }
  return {
    today: t, month: t.slice(0, 7), compared_to: pt, now, before,
    stock_value_h: F.stockValue(db, fin, {}).total_value_h,
    owed_h: pay.total_h, overdue_h: pay.buckets.OVERDUE.amount_h, due_week_h: pay.buckets.THIS_WEEK.amount_h,
    budgets: PY.budgetReport(db, fin, {}).areas.filter((a) => a.budget_h != null),
    waiting: {
      purchase_orders: one("SELECT COUNT(*) n FROM purchase_orders WHERE status='PENDING_APPROVAL'"),
      payments_owner: PY.waitingOwnerCount(db),
      payments_cfo: one("SELECT COUNT(*) n FROM payment_requests WHERE status='SUBMITTED'"),
      branch_orders: one("SELECT COUNT(*) n FROM orders WHERE status='SUBMITTED'"),
      maintenance_open: one("SELECT COUNT(*) n FROM maint_jobs WHERE status NOT IN ('DONE','CLOSED','REJECTED','CANCELLED')"),
    },
    trend, missing_costs: summary.missing_costs,
    top_branches: summary.branches.filter((b) => b.total_value_h).sort((a, b) => b.total_value_h - a.total_value_h).slice(0, 5)
      .map((b) => ({ branch_id: b.branch_id, branch_name: b.branch_name, total_value_h: b.total_value_h })),
  };
}

// ───────────────────────── branch scorecard ─────────────────────────
// Every branch starts at 100 and loses points for waste above 2% of what it received, deliveries
// it reported differences on, not counting its stock, and (once the office has written checklists) checklists it missed. A rejected order is the responsibility of the department that
// rejected it (Ahmed, 2026-12-22): it costs the branch nothing and is listed under the warehouse or factory instead.
const WASTE_FREE_PCT = 2;
const BST = require('./branchstock');
function branchScorecard(db, user, { from, to } = {}) {
  if (![ADM, CFO, ACC].includes(user.role)) throw new AppError(403, 'You do not have access to this');
  const t = to ? reqDate(to, 'to') : today();
  const f = from ? reqDate(from, 'from') : addDays(t, -29);
  if (f > t) throw bad('"From" date must be on or before "To" date');
  const days = Math.round((Date.parse(t) - Date.parse(f)) / 86400000) + 1;
  const fin = { ...user, role: CFO };
  const value = new Map(F.branchesSummary(db, fin, { from: f, to: t }).branches.map((b) => [b.branch_id, b]));
  const map = (sql, ...p) => new Map(db.prepare(sql).all(...p).map((r) => [r.branch_id, r]));
  const recv = map(`SELECT rc.branch_id, COUNT(*) AS deliveries,
      SUM(EXISTS (SELECT 1 FROM receiving_items ri WHERE ri.receiving_id=rc.id AND ri.received_quantity<>ri.accepted_quantity)) AS with_diff
    FROM receivings rc JOIN orders o ON o.id=rc.order_id WHERE o.order_date BETWEEN ? AND ? GROUP BY rc.branch_id`, f, t);
  const waste = map(`SELECT branch_id, SUM(quantity) AS qty, SUM(quantity * COALESCE(unit_cost_h,0)) AS h FROM branch_waste w WHERE NOT EXISTS (SELECT 1 FROM branch_waste_cancelled x WHERE x.waste_id=w.id) AND waste_date BETWEEN ? AND ? GROUP BY branch_id`, f, t);
  for (const g of require('./branchstock').wasteReport(db, { ...user, role: CFO }, { from: f, to: t }).by_branch) if (waste.has(g.key)) waste.get(g.key).h = g.value_h; // valued as in the waste report and the books
  const counts = map(`SELECT branch_id, COUNT(*) AS n, MAX(count_date) AS last FROM branch_counts WHERE count_date BETWEEN ? AND ? GROUP BY branch_id`, f, t);
  const rejected = map(`SELECT branch_id, COUNT(*) AS n FROM orders WHERE status='REJECTED' AND branch_cancelled_at IS NULL AND order_date BETWEEN ? AND ? GROUP BY branch_id`, f, t);
  const maint = map(`SELECT branch_id, COUNT(*) AS n FROM maint_jobs WHERE location_type='BRANCH' AND ${RIYADH('requested_at')} BETWEEN ? AND ? AND status NOT IN ('REJECTED','CANCELLED') GROUP BY branch_id`, f, t);
  const ratings = require('./ratings').scorePart(db, f, t); // what customers answered when asked about their order
  const complaints = require('./complaints').scorePart(db, f, t); // complaints of the period, and the ones the branch was at fault for
  const lists = require('./checklists').scorePart(db, f, t);   // checklists due and finished; nothing while the office has written none
  const rows = db.prepare('SELECT id, branch_code, branch_name FROM branches WHERE active=1 ORDER BY branch_name').all().map((b) => {
    const v = value.get(b.id) || {}, rc = recv.get(b.id) || {}, w = waste.get(b.id) || {}, c = counts.get(b.id) || {};
    const r = { branch_id: b.id, branch_code: b.branch_code, branch_name: b.branch_name,
      orders: (v.wh_orders || 0) + (v.fac_orders || 0), value_h: v.total_value_h || 0,
      deliveries: rc.deliveries || 0, deliveries_with_diff: rc.with_diff || 0,
      waste_qty: w.qty || 0, waste_h: w.h || 0, counts: c.n || 0, last_count: c.last || null,
      rejected: rejected.get(b.id)?.n || 0, maintenance: maint.get(b.id)?.n || 0,
      complaints: complaints.get(b.id)?.complaints || 0, complaints_fault: complaints.get(b.id)?.fault || 0,
      rating: ratings.get(b.id)?.average ?? null, rated: ratings.get(b.id)?.n || 0,
      checklists_due: lists.get(b.id)?.expected || 0, checklists_done: lists.get(b.id)?.done || 0 };
    r.waste_pct = r.value_h ? Math.round((r.waste_h / r.value_h) * 1000) / 10 : null;
    r.active = r.orders > 0 || r.deliveries > 0 || r.waste_qty > 0 || r.counts > 0;
    const use = BST.useScore(db, b.id, f, t);     // stock used against what the sales explain (null: no two counts to compare)
    r.use_pct = use && use.judged ? use.gap_pct : null;
    r.use_gap_h = use && use.judged ? use.gap_h : null;
    const lost = {
      waste: r.waste_pct == null ? 0 : Math.min(30, Math.round(Math.max(0, r.waste_pct - WASTE_FREE_PCT) * 5)),
      differences: r.deliveries ? Math.round((r.deliveries_with_diff / r.deliveries) * 30) : 0,
      no_count: r.counts >= Math.ceil(days / 30) ? 0 : 20,
      stock_use: use ? use.lost : 0,
      complaints: complaints.get(b.id)?.points || 0,
      checklists: lists.get(b.id)?.lost || 0,
    };
    r.lost = lost;
    r.score = r.active ? Math.max(0, 100 - lost.waste - lost.differences - lost.no_count - lost.stock_use - lost.complaints - lost.checklists) : null;
    return r;
  });
  rows.sort((a, b) => (b.score ?? -1) - (a.score ?? -1) || b.value_h - a.value_h);
  const scored = rows.filter((r) => r.score != null);
  const departments = db.prepare(`SELECT w.id, w.code, w.name, COUNT(o.id) AS orders, COALESCE(SUM(CASE WHEN o.status='REJECTED' AND o.branch_cancelled_at IS NULL THEN 1 ELSE 0 END),0) AS rejected
    FROM warehouses w LEFT JOIN orders o ON o.warehouse_id=w.id AND o.status <> 'DRAFT' AND o.order_date BETWEEN ? AND ? GROUP BY w.id, w.code, w.name ORDER BY w.id`).all(f, t);
  const by = db.prepare(`SELECT u.name, COUNT(*) AS n FROM orders o JOIN users u ON u.id=o.accepted_by WHERE o.status='REJECTED' AND o.branch_cancelled_at IS NULL AND o.warehouse_id=? AND o.order_date BETWEEN ? AND ?
    GROUP BY u.id, u.name ORDER BY n DESC, u.name`);
  for (const d of departments) d.rejected_by = by.all(d.id, f, t);
  return { from: f, to: t, days, waste_free_pct: WASTE_FREE_PCT, use_free_pct: BST.USE_FREE_PCT, checklist_points: lists.size ? require('./checklists').SCORE_POINTS : 0, use_points: rows.some((r) => r.use_pct != null) ? BST.USE_POINTS : 0, branches: rows, departments,
    average: scored.length ? Math.round(scored.reduce((a, r) => a + r.score, 0) / scored.length) : null,
    totals: { value_h: rows.reduce((a, r) => a + r.value_h, 0), waste_h: rows.reduce((a, r) => a + r.waste_h, 0) } };
}

// ───────────────────────── barcode lookup ─────────────────────────
// A scanned code is, in order: a supplier barcode saved on an item, an item code, or one of our own
// batch labels (ITEMCODE-BATCH).
function scanLookup(db, user, { code }) {
  const c = String(code ?? '').trim().slice(0, 80);
  if (!c) throw bad('Nothing was scanned');
  const sel = 'SELECT id, item_code, item_name, item_name_ar, unit, warehouse_id FROM items WHERE active=1 AND';
  let it = db.prepare(`${sel} barcode=?`).get(c) || db.prepare(`${sel} item_code=?`).get(c.toUpperCase());
  let batch = null;
  if (!it && c.includes('-')) {
    const cut = c.lastIndexOf('-');
    it = db.prepare(`${sel} item_code=?`).get(c.slice(0, cut).toUpperCase());
    if (it && /^\d+$/.test(c.slice(cut + 1))) batch = Number(c.slice(cut + 1));
  }
  if (!it) throw notFound(`No item has the barcode ${c}`);
  return { ...it, batch, scanned: c };
}

module.exports = { ownerDashboard, branchScorecard, scanLookup };
