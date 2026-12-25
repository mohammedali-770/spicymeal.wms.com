'use strict';
// Menu profit: what each menu item (each of its sizes) leaves after its ingredients and the delivery app's commission,
// and where it stands on the map of popular against profitable items. Sales Intelligence, CFO and administrator only.
//
// - Sales: the paid menu lines the ERP already keeps, refunded lines left out, before VAT (the same as the Products tab).
// - Ingredients: the menu recipe (menurecipes.js) × what each stock item costs, both as they stood on the period's last day.
//   A recipe or a cost first entered after that day is used too, so recipes typed today explain last month as well.
// - Commission: only of orders that came through Locate, at the share its invoices took of its orders (LOCATE below).
// - Groups: an item is compared with the other items of its category; a category with fewer than MIN_SET items that can be
//   worked out is compared with the whole menu. Popular = at least POPULAR of the average number of portions.
//   Profitable = at least the average profit per portion, and never an item that loses money.
const SIM = require('./simetrics');
const MR = require('./menurecipes');
const LOC = require('./locate');
const S = require('./services');

const MIN_SET = 3, POPULAR = 0.7;
const LOCATE = 'Locate';
const GROUPS = ['BOTH', 'POPULAR', 'PROFITABLE', 'NEITHER'];
const div = (a, b) => (b ? a / b : null);

/** Locate's commission as a share of its orders before VAT, and where it was read: the saved invoices of the period's months;
 *  else those of the newest month before; else the agreed deal; else nothing is known. */
function locateRate(db, from, to) {
  const a = from.slice(0, 7), b = to.slice(0, 7);
  const last = () => db.prepare("SELECT max(period) m FROM loc_invoices WHERE status='SAVED' AND period < ?").get(a)?.m;
  const inv = LOC.commissionShare(db, a, b) || LOC.commissionShare(db, last() || '', last() || '');
  if (inv) return { rate: inv.share, from: 'INVOICES', month_from: inv.from, month_to: inv.to };
  const deal = LOC.dealRate(db, b);
  return deal != null ? { rate: deal, from: 'DEAL', month_from: null, month_to: null } : { rate: null, from: null, month_from: null, month_to: null };
}

/** Which of the four groups each row stands in; rows carry portions, profit_h and unit_profit_h. */
function place(rows) {
  if (rows.length < MIN_SET) { for (const r of rows) r.group = null; return; }
  const mark = (set, members) => {
    const portions = set.reduce((t, r) => t + r.portions, 0), profit = set.reduce((t, r) => t + r.profit_h, 0);
    const popular = (POPULAR * portions) / set.length, unit = profit / portions;
    for (const r of members) r.group = GROUPS[(r.portions >= popular ? 0 : 2) + (r.unit_profit_h > 0 && r.unit_profit_h >= unit ? 0 : 1)];
  };
  const cats = new Map();
  for (const r of rows) (cats.get(r.category_en || '') || cats.set(r.category_en || '', []).get(r.category_en || '')).push(r);
  for (const [cat, list] of cats) mark(cat && list.length >= MIN_SET ? list : rows, list);
}

function menuProfit(db, q, nowMs) {
  const p = SIM.period(db, q, nowMs);
  const w = p.branches ? ` AND o.lw_branch IN (${p.branches.map(() => '?').join(',')})` : '';
  const sold = db.prepare(`SELECT i.menu_item_id, i.name, i.unit_price_n, CASE WHEN o.channel = '${LOCATE}' THEN 1 ELSE 0 END app,
      sum(i.quantity_m) qty_m, ${SIM.NH('sum(i.total_n)')} sales_h
    FROM lw_order_items i JOIN lw_orders o ON o.order_ref = i.order_ref
    WHERE o.status = 'PAID' AND i.is_refunded = 0 AND i.quantity_m > 0 AND o.biz_date BETWEEN ? AND ?${w}
    GROUP BY i.menu_item_id, i.name, i.unit_price_n, app`).all(p.from, p.to, ...(p.branches || []));
  const menu = MR.internal.menuById(db), items = S.itemsById(db);
  const recipe = MR.internal.recipeOn(db, `${SIM.addDays(p.to, 1)}T01:00:00.000Z`);   // the business day ends at 04:00 Riyadh
  const costs = new Map();
  for (const c of db.prepare('SELECT item_id, unit_cost_h, effective_from FROM item_costs ORDER BY item_id, effective_from, id').all()) {
    if (!costs.has(c.item_id) || c.effective_from <= p.to) costs.set(c.item_id, c.unit_cost_h);
  }

  const rows = new Map();
  for (const s of sold) {
    const known = s.menu_item_id ? menu.get(s.menu_item_id) : null;
    const size = known ? MR.internal.sizeSold(known.sizes, s.unit_price_n) : null;
    const key = known ? MR.internal.keyOf(s.menu_item_id, size.size_key) : `?${s.name || ''}`;
    let r = rows.get(key);
    if (!r) {
      r = { menu_item_id: known ? s.menu_item_id : null, size_key: known ? size.size_key : null, name: known ? known.m.name_en || known.m.name_ar || s.name : s.name || null,
        name_ar: known ? known.m.name_ar : null, size: known ? size.size : null, category_en: known ? known.m.category_en : null, category_ar: known ? known.m.category_ar : null,
        portions: 0, sales_h: 0, app_sales_h: 0 };
      rows.set(key, r);
    }
    r.portions += s.qty_m / 1000;
    r.sales_h += Number(s.sales_h || 0);
    if (s.app) r.app_sales_h += Number(s.sales_h || 0);
  }

  const app = locateRate(db, p.from, p.to);
  const out = [], left = [];
  for (const [key, r] of rows) {
    r.portions = Math.round(r.portions * 1000) / 1000;
    r.sales_h = Math.round(r.sales_h);
    const { app_sales_h: appSales, ...base } = r;
    const lines = r.menu_item_id ? recipe(key) : null;
    const uncosted = (lines || []).filter((l) => !costs.has(l.item_id)).map((l) => ({ item_code: items.get(l.item_id)?.item_code, item_name: items.get(l.item_id)?.item_name, item_name_ar: items.get(l.item_id)?.item_name_ar }));
    if (!lines || !lines.length || uncosted.length) { left.push({ ...base, reason: !r.menu_item_id ? 'NOT_ON_MENU' : uncosted.length ? 'NO_COST' : 'NO_RECIPE', uncosted }); continue; }
    const unitCost = lines.reduce((t, l) => t + l.quantity * costs.get(l.item_id), 0);
    const cost = Math.round(unitCost * r.portions), commission = !appSales ? 0 : app.rate == null ? null : Math.round(appSales * app.rate), profit = r.sales_h - cost - (commission || 0);   // null: not known
    out.push({ ...base, cost_h: cost, commission_h: commission, profit_h: profit, unit_price_h: r.sales_h / r.portions, unit_cost_h: unitCost,
      unit_commission_h: commission == null ? null : commission / r.portions, unit_profit_h: profit / r.portions, cost_share: div(cost, r.sales_h), margin: div(profit, r.sales_h) });
  }
  place(out);
  out.sort((a, b) => b.profit_h - a.profit_h || String(a.name).localeCompare(String(b.name)));
  left.sort((a, b) => b.sales_h - a.sales_h || String(a.name).localeCompare(String(b.name)));
  const sum = (list, k) => list.reduce((t, r) => t + r[k], 0);
  const sales = sum(out, 'sales_h'), all = sales + sum(left, 'sales_h');
  const total = { items: out.length, portions: Math.round(sum(out, 'portions') * 1000) / 1000, sales_h: sales, cost_h: sum(out, 'cost_h'), commission_h: out.some((r) => r.commission_h == null) ? null : sum(out, 'commission_h'), profit_h: sum(out, 'profit_h') };
  total.cost_share = div(total.cost_h, sales); total.margin = div(total.profit_h, sales);
  return { period: SIM.pub(p), coverage: SIM.itemCoverage(db, p.from, p.to, p.branches), all_sales_h: all, sales_share: div(sales, all), total,
    groups: GROUPS.map((g) => { const list = out.filter((r) => r.group === g); return { group: g, items: list.length, profit_h: sum(list, 'profit_h') }; }),
    commission: app, rows: out, left };
}

module.exports = { menuProfit, internal: { locateRate, place, GROUPS, MIN_SET, POPULAR } };
