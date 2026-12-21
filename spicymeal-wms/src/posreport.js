'use strict';
// Branch POS, stage 6: the office's daily reports. Per business day (04:00 to 04:00 Riyadh time, LazyWait's cut-off) and
// branch: sales, VAT, discounts, refunds and voids, then the same period by payment type, order type, cashier and item, and
// each shift's cash (opening + cash sales - cash refunds, against the blind count). Refunds count on the day they were given.
// Training tills are kept apart (training=1 shows only them). The office page exports every table to Excel.
const S = require('./services');
const POS = require('./pos');

const { bad } = S;
const MAX_DAYS = 31;
const METHODS = ['CASH', 'CARD', 'OTHER'];
const { businessDay } = POS.internal;
const n = (v) => Number(v || 0);

function daily(db, user, q = {}) {
  if (!['ADMIN', 'CFO', 'ACCOUNTANT'].includes(user?.role)) throw new S.AppError(403, 'Only the administrator, the CFO and the accountants can see POS sales');
  const to = q.to ? S.reqDate(q.to, 'to') : businessDay(new Date().toISOString());
  const from = q.from ? S.reqDate(q.from, 'from') : to;
  if (from > to) throw bad('The period ends before it starts');
  if (S.addDays(from, MAX_DAYS - 1) < to) throw bad(`Choose at most ${MAX_DAYS} days`);
  const start = `${from}T01:00:00.000Z`, end = `${S.addDays(to, 1)}T01:00:00.000Z`; // 04:00 Riyadh = 01:00 UTC
  const training = q.training === '1' ? 1 : 0;
  const branchId = q.branch_id ? Number(q.branch_id) : null;
  const scope = (a) => `${a}.created_at >= ? AND ${a}.created_at < ? AND ${a}.training=?${branchId ? ` AND ${a}.branch_id=?` : ''}`;
  const args = [start, end, training, ...(branchId ? [branchId] : [])];

  const orders = db.prepare(`SELECT o.id, o.order_type, o.status, o.created_at, o.subtotal_h, o.discount_h, o.total_h, o.vat_h, o.cashier_id, o.status_cashier_id
      FROM pos_orders o WHERE ${scope('o')}`).all(...args);
  const pays = db.prepare(`SELECT p.method, SUM(p.amount_h) h FROM pos_payments p JOIN pos_orders o ON o.id=p.order_id WHERE ${scope('o')} AND o.status='PAID' GROUP BY p.method`).all(...args);
  const refunds = db.prepare(`SELECT f.id, f.created_at, f.amount_h, f.vat_h, f.cashier_id FROM pos_refunds f WHERE ${scope('f')}`).all(...args);
  const back = db.prepare(`SELECT p.method, SUM(p.amount_h) h FROM pos_refund_payments p JOIN pos_refunds f ON f.id=p.refund_id WHERE ${scope('f')} GROUP BY p.method`).all(...args);
  const sold = db.prepare(`SELECT l.menu_item_id, l.name_en, l.name_ar, l.size, SUM(l.qty) qty, SUM(l.total_h) h FROM pos_order_lines l JOIN pos_orders o ON o.id=l.order_id
      WHERE ${scope('o')} AND o.status='PAID' GROUP BY l.menu_item_id, l.name_en, l.name_ar, l.size`).all(...args);
  const given = db.prepare(`SELECT l.menu_item_id, l.name_en, l.size, SUM(rl.qty) qty FROM pos_refund_lines rl JOIN pos_refunds f ON f.id=rl.refund_id
      JOIN pos_order_lines l ON l.id=rl.order_line_id WHERE ${scope('f')} GROUP BY l.menu_item_id, l.name_en, l.size`).all(...args);

  const paid = orders.filter((o) => o.status === 'PAID');
  const voided = orders.filter((o) => o.status !== 'PAID');
  const sum = (rows, k) => rows.reduce((s, r) => s + n(r[k]), 0);
  const sales = sum(paid, 'total_h'), refundsH = sum(refunds, 'amount_h');
  const totals = {
    orders: paid.length, gross_h: sum(paid, 'subtotal_h'), discount_h: sum(paid, 'discount_h'), sales_h: sales, vat_h: sum(paid, 'vat_h'),
    refunds: refunds.length, refunds_h: refundsH, refund_vat_h: sum(refunds, 'vat_h'), net_h: sales - refundsH, net_vat_h: sum(paid, 'vat_h') - sum(refunds, 'vat_h'),
    voids: voided.length, voids_h: sum(voided, 'total_h'), average_h: paid.length ? Math.round(sales / paid.length) : 0,
  };
  const days = [];
  for (let d = from; d <= to; d = S.addDays(d, 1)) {
    const p = paid.filter((o) => businessDay(o.created_at) === d), f = refunds.filter((r) => businessDay(r.created_at) === d);
    days.push({ day: d, orders: p.length, gross_h: sum(p, 'subtotal_h'), discount_h: sum(p, 'discount_h'), sales_h: sum(p, 'total_h'), refunds: f.length, refunds_h: sum(f, 'amount_h'),
      net_h: sum(p, 'total_h') - sum(f, 'amount_h'), vat_h: sum(p, 'vat_h') - sum(f, 'vat_h'), voids: voided.filter((o) => businessDay(o.created_at) === d).length });
  }
  const byMethod = METHODS.map((m) => {
    const s = n(pays.find((x) => x.method === m)?.h), r = n(back.find((x) => x.method === m)?.h);
    return { method: m, sales_h: s, refunds_h: r, net_h: s - r };
  });
  const byType = POS.internal.ORDER_TYPES.map((t) => {
    const p = paid.filter((o) => o.order_type === t);
    return { order_type: t, orders: p.length, sales_h: sum(p, 'total_h') };
  }).filter((x) => x.orders);
  // by cashier id (names repeat across branches); a void counts for the cashier who voided, a refund for the one who gave it
  const voidBy = (o) => o.status_cashier_id || o.cashier_id;
  const ids = [...new Set([...paid.map((o) => o.cashier_id), ...voided.map(voidBy), ...refunds.map((r) => r.cashier_id)])].filter((x) => x != null);
  const who = new Map(ids.length ? db.prepare(`SELECT c.id, c.name, b.branch_name FROM pos_cashiers c LEFT JOIN branches b ON b.id=c.branch_id
      WHERE c.id IN (${ids.map(() => '?').join(',')})`).all(...ids).map((c) => [Number(c.id), c]) : []);
  const byCashier = ids.map((id) => {
    const p = paid.filter((o) => o.cashier_id === id), f = refunds.filter((r) => r.cashier_id === id);
    const c = who.get(Number(id));
    return { cashier_id: id, cashier: c?.name || '?', branch_name: c?.branch_name || null, orders: p.length, sales_h: sum(p, 'total_h'),
      refunds: f.length, refunds_h: sum(f, 'amount_h'), voids: voided.filter((o) => voidBy(o) === id).length };
  }).sort((a, b) => b.sales_h - a.sales_h);
  const key = (x) => `${x.menu_item_id || ''}|${x.name_en || ''}|${x.size || ''}`;
  const backBy = new Map(given.map((x) => [key(x), n(x.qty)]));
  const topItems = sold.map((x) => ({ name_en: x.name_en, name_ar: x.name_ar, size: x.size, qty: n(x.qty), sales_h: n(x.h), qty_back: backBy.get(key(x)) || 0 }))
    .sort((a, b) => b.sales_h - a.sales_h).slice(0, 30);
  // shifts opened in the period: reuse the shift screen's cash sums (they already take cash refunds off)
  // the shift screen works in calendar days: ask one more day on both sides, then keep the business days of the period
  // (a shift opened at 03:30 Riyadh on the day after `to` still belongs to `to`)
  const shifts = POS.shifts(db, user, { from: S.addDays(from, -1), to: S.addDays(to, 1), training: q.training })
    .shifts.filter((s) => businessDay(s.opened_at) >= from && businessDay(s.opened_at) <= to && (!branchId || s.branch_id === branchId));
  const branches = db.prepare('SELECT DISTINCT b.id, b.branch_name FROM pos_terminals t JOIN branches b ON b.id=t.branch_id ORDER BY b.branch_name').all();
  return { from, to, branch_id: branchId, training: !!training, branches, totals, days, by_method: byMethod, by_type: byType, by_cashier: byCashier, top_items: topItems, shifts };
}

module.exports = { daily };
