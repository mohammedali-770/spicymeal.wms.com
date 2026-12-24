'use strict';
// Sales Intelligence: the metric layer. Every figure the screens show is computed here, once, from the shared LazyWait store
// (lw_orders and its summaries). Definitions (owner's REFERENCE §4, same as the archive's golden checks):
//   paid orders = count PAID;  gross = Σ total of PAID;  net = gross + refunds + void reversals (= LazyWait's "All transactions")
//   VAT = Σ tax of every row except CANCELLED;  net ex VAT = net − VAT;  AOV = gross / paid orders
//   discount incl. VAT = Σ discount before VAT (PAID) × 1.15;  discount rate = disc incl / (gross + disc incl)
//   cancellation rate = cancelled / (paid + cancelled);  cash share = Σ cash payment lines / Σ all payment lines (not cancelled)
// Field names say what they hold: *_h = halalas incl. VAT unless the name says ex_vat. Rates are fractions (0.034 = 3.4%).
// Defects of the old dashboard (DASHBOARD_SPEC §7) fixed here: the last complete day follows the data; partial edge buckets are
// marked; the hour grid covers all 24 hours on the business-day weekday; driver figures count PAID only; refunds are one sign
// (negative) everywhere; customer counts use the exact period; staff names only reach CFO and Admin (the module's only roles).

const S = require('./lwstore');
const { AppError } = require('./services');

const bad = (m) => new AppError(400, m);
const isDate = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`));
const addDays = S.addDays;
const daysBetween = (a, b) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 864e5) + 1;
const nowRiyadh = (ms) => new Date(ms + 3 * 3600e3);
// billionths / trillionths → halalas, rounded half away from zero, in SQL (exact integer arithmetic)
const NH = (x) => `((${x}) + CASE WHEN (${x}) >= 0 THEN 5000000 ELSE -5000000 END) / 10000000`;
const PH = (x) => `((${x}) + CASE WHEN (${x}) >= 0 THEN 5000000000 ELSE -5000000000 END) / 10000000000`;
const dummyKeys = S.DUMMY_CUSTOMER_KEYS.map((k) => `'${k}'`).join(',');

// ───────────────────────── branches, data range, periods ─────────────────────────
function branches(db) {
  const rows = db.prepare(`SELECT b.lw_id, b.name_en, b.name_ar, b.cutoff_hour, b.city, b.ignored,
      (SELECT min(biz_date) FROM si_daily d WHERE d.lw_branch = b.lw_id AND d.paid_n > 0) first_biz_date,
      (SELECT max(biz_date) FROM si_daily d WHERE d.lw_branch = b.lw_id AND d.paid_n > 0) last_biz_date,
      (SELECT coalesce(sum(paid_n),0) FROM si_daily d WHERE d.lw_branch = b.lw_id) paid_orders
    FROM lw_branches b ORDER BY paid_orders DESC`).all();
  const names = db.prepare('SELECT lw_id, name_en, name_ar, first_seen, last_seen FROM lw_branch_names ORDER BY last_seen DESC').all();
  for (const r of rows) {
    r.previous_names = names.filter((n) => n.lw_id === r.lw_id && (n.name_en !== (r.name_en || '') || n.name_ar !== (r.name_ar || '')) && (n.name_en || n.name_ar))
      .map((n) => ({ name_en: n.name_en, name_ar: n.name_ar, last_seen: n.last_seen }));
  }
  return rows.filter((r) => r.paid_orders > 0 || !r.ignored);
}

/** The data range and the last complete business day (the earlier of the clock and the data: DASHBOARD_SPEC §7.1 #1).
 *  When the sync stopped during a day (no list pass after that business day ended), the day before it is the last complete one. */
function dataRange(db, nowMs = Date.now()) {
  const r = db.prepare('SELECT min(biz_date) a, max(biz_date) b FROM si_daily WHERE paid_n > 0').get();
  const local = nowRiyadh(nowMs);
  const openDay = local.getUTCHours() < S.DEFAULT_CUTOFF ? addDays(local.toISOString().slice(0, 10), -1) : local.toISOString().slice(0, 10);
  const clockLast = addDays(openDay, -1);
  let last = r.b && r.b < clockLast ? r.b : clockLast;
  if (r.b === last && r.a < last) {
    const listed = db.prepare('SELECT max(last_listed_at) t FROM lw_orders WHERE biz_date = ?').get(last).t;   // empty for archive days: those are whole
    if (listed && Date.parse(listed) < Date.parse(`${addDays(last, 1)}T00:00:00Z`) + (S.DEFAULT_CUTOFF - 3) * 3600000) last = addDays(last, -1);
  }
  // regular trading: the first paid day of the first month with at least 100 paid orders
  const m = db.prepare("SELECT substr(biz_date,1,7) m FROM si_daily GROUP BY m HAVING sum(paid_n) >= 100 ORDER BY m LIMIT 1").get();
  const regular = m ? db.prepare('SELECT min(biz_date) d FROM si_daily WHERE substr(biz_date,1,7) = ? AND paid_n > 0').get(m.m).d : r.a;
  return { data_from: r.a, data_to: r.b, last_complete_biz_date: last, clock_last_complete: clockLast, open_biz_date: openDay,
    lagging: !!(r.b && last < clockLast), regular_trading_from: regular };
}

const PRESETS = ['p_last_day', 'p_7', 'p_30', 'p_mtd', 'p_last_month', 'p_90', 'p_ytd', 'p_12m', 'p_all', 'p_custom'];
/** Period, comparison period and the branch filter from the query string. */
function period(db, q, nowMs = Date.now()) {
  const R = dataRange(db, nowMs);
  const L = R.last_complete_biz_date;
  const first = R.data_from || L;
  const preset = PRESETS.includes(q.preset) ? q.preset : (q.from || q.to ? 'p_custom' : 'p_30');
  let from, to = L;
  switch (preset) {
    case 'p_last_day': from = L; break;
    case 'p_7': from = addDays(L, -6); break;
    case 'p_mtd': from = `${L.slice(0, 7)}-01`; break;
    case 'p_last_month': { const f = `${L.slice(0, 7)}-01`; to = addDays(f, -1); from = `${to.slice(0, 7)}-01`; break; }
    case 'p_90': from = addDays(L, -89); break;
    case 'p_ytd': from = `${L.slice(0, 4)}-01-01`; break;
    case 'p_12m': from = addDays(L, -364); break;
    case 'p_all': from = R.regular_trading_from || first; break;
    case 'p_custom':
      from = isDate(q.from) ? q.from : addDays(L, -29); to = isDate(q.to) ? q.to : L;
      break;
    default: from = addDays(L, -29);
  }
  if (from < first) from = first;
  if (from > to) throw bad('The first day must be on or before the last day');
  const n = daysBetween(from, to);
  const compare = ['c_prev', 'c_yoy', 'c_none'].includes(q.compare) ? q.compare : 'c_prev';
  const cmp = compare === 'c_none' ? null
    : compare === 'c_yoy' ? { from: addDays(from, -364), to: addDays(to, -364) } : { from: addDays(from, -n), to: addDays(from, -1) };
  const all = branches(db);
  const ids = String(q.branches || '').split(',').map((s) => s.trim()).filter(Boolean);
  const known = new Set(all.map((b) => b.lw_id));
  const sel = ids.filter((id) => known.has(id));
  const gran = ['day', 'week', 'month'].includes(q.gran) ? q.gran : (n > 120 ? 'week' : 'day');
  return { preset, from, to, days: n, compare, cmp, branches: sel.length ? sel : null, gran, range: R, all_branches: all };
}
const bWhere = (p, alias = '') => (p.branches ? ` AND ${alias}lw_branch IN (${p.branches.map(() => '?').join(',')})` : '');
const bArgs = (p) => (p.branches || []);

// ───────────────────────── KPIs from the daily summary ─────────────────────────
const SUM_COLS = `count(DISTINCT biz_date) days, coalesce(sum(rows_n),0) rows_n, coalesce(sum(paid_n),0) paid_n, coalesce(sum(gross_h),0) gross_h,
  coalesce(sum(refund_n),0) refund_n, coalesce(sum(refund_h),0) refund_h, coalesce(sum(voidrev_n),0) voidrev_n, coalesce(sum(voidrev_h),0) voidrev_h,
  coalesce(sum(cancel_n),0) cancel_n, coalesce(sum(cancel_h),0) cancel_h, ${NH('coalesce(sum(vat_n),0)')} vat_h, ${PH('coalesce(sum(disc_p),0)')} disc_ex_h,
  coalesce(sum(discounted_n),0) discounted_n, coalesce(sum(zero_n),0) zero_n, coalesce(sum(pickup_n),0) pickup_n, coalesce(sum(delivery_n),0) delivery_n,
  coalesce(sum(driver_n),0) driver_n, coalesce(sum(pos_h),0) pos_h, coalesce(sum(cc_h),0) cc_h, coalesce(sum(apps_h),0) apps_h, coalesce(sum(api_h),0) api_h,
  coalesce(sum(pay_cash_h),0) pay_cash_h, coalesce(sum(pay_card_h),0) pay_card_h, coalesce(sum(pay_online_h),0) pay_online_h, coalesce(sum(pay_coupon_h),0) pay_coupon_h`;
const div = (a, b) => (b ? a / b : null);
/** The derived KPIs of one summed group. */
function kpi(r) {
  const net = r.gross_h + r.refund_h + r.voidrev_h;
  const discIncl = Math.round(r.disc_ex_h * 1.15);
  const pay = r.pay_cash_h + r.pay_card_h + r.pay_online_h + r.pay_coupon_h;
  return { ...r, net_h: net, net_ex_vat_h: net - r.vat_h, refunds_h: r.refund_h + r.voidrev_h, refund_records: r.refund_n + r.voidrev_n,
    disc_incl_h: discIncl, aov_h: div(r.gross_h, r.paid_n), disc_rate: div(discIncl, r.gross_h + discIncl), cancel_rate: div(r.cancel_n, r.paid_n + r.cancel_n),
    cash_share: div(r.pay_cash_h, pay), apps_share: div(r.apps_h, r.gross_h), cc_share: div(r.cc_h, r.gross_h), pos_share: div(r.pos_h, r.gross_h), api_share: div(r.api_h, r.gross_h),
    delivery_share: div(r.driver_n + r.delivery_n, r.paid_n) };
}
function totals(db, p, from, to, lwBranch = null) {
  const extra = lwBranch ? ' AND lw_branch = ?' : bWhere(p);
  const args = lwBranch ? [lwBranch] : bArgs(p);
  return kpi(db.prepare(`SELECT ${SUM_COLS} FROM si_daily WHERE biz_date BETWEEN ? AND ?${extra}`).get(from, to, ...args));
}
const withCompare = (db, p, lwBranch = null) => ({ cur: totals(db, p, p.from, p.to, lwBranch), prev: p.cmp ? totals(db, p, p.cmp.from, p.cmp.to, lwBranch) : null });

// ───────────────────────── time buckets ─────────────────────────
const weekStart = (d) => addDays(d, -new Date(`${d}T00:00:00Z`).getUTCDay());   // weeks start on Sunday
const bucketOf = (d, gran) => (gran === 'month' ? d.slice(0, 7) : gran === 'week' ? weekStart(d) : d);
function bucketList(from, to, gran) {
  const out = [];
  for (let d = from; d <= to; d = addDays(d, 1)) {
    const k = bucketOf(d, gran);
    if (!out.length || out[out.length - 1].key !== k) out.push({ key: k, from: d, to: d, days: 1 }); else { out[out.length - 1].to = d; out[out.length - 1].days++; }
  }
  for (const b of out) {
    const full = b.key.length === 7 ? daysBetween(`${b.key}-01`, addDays(`${S.addDays(`${b.key}-01`, 32).slice(0, 7)}-01`, -1)) : b.key.length === 10 && gran === 'week' ? 7 : 1;
    b.partial = b.days < full;   // DASHBOARD_SPEC §7.1 #2: edge buckets are marked
  }
  return out;
}
/** KPI per bucket for [from, to]. */
function series(db, p, from, to, gran, lwBranch = null) {
  const extra = lwBranch ? ' AND lw_branch = ?' : bWhere(p);
  const args = lwBranch ? [lwBranch] : bArgs(p);
  const rows = db.prepare(`SELECT biz_date, ${SUM_COLS} FROM si_daily WHERE biz_date BETWEEN ? AND ?${extra} GROUP BY biz_date`).all(from, to, ...args);
  const byDay = new Map(rows.map((r) => [r.biz_date, r]));
  return bucketList(from, to, gran).map((b) => {
    const acc = {};
    for (let d = b.from; d <= b.to; d = addDays(d, 1)) {
      const r = byDay.get(d);
      if (!r) continue;
      for (const [k, v] of Object.entries(r)) if (typeof v === 'number') acc[k] = (acc[k] || 0) + v;
    }
    const zero = Object.fromEntries(Object.keys(rows[0] || { paid_n: 0 }).filter((k) => k !== 'biz_date').map((k) => [k, 0]));
    return { ...b, ...kpi({ ...zero, ...acc }) };
  });
}

// ───────────────────────── sections ─────────────────────────
function branchRanking(db, p) {
  const cur = db.prepare(`SELECT lw_branch, ${SUM_COLS} FROM si_daily WHERE biz_date BETWEEN ? AND ?${bWhere(p)} GROUP BY lw_branch`).all(p.from, p.to, ...bArgs(p));
  const prev = p.cmp ? new Map(db.prepare(`SELECT lw_branch, ${SUM_COLS} FROM si_daily WHERE biz_date BETWEEN ? AND ?${bWhere(p)} GROUP BY lw_branch`).all(p.cmp.from, p.cmp.to, ...bArgs(p)).map((r) => [r.lw_branch, kpi(r)])) : null;
  return cur.map((r) => ({ lw_branch: r.lw_branch, ...kpi(r), prev_net_h: prev ? (prev.get(r.lw_branch)?.net_h ?? null) : null }))
    .filter((r) => r.paid_n > 0 || r.net_h !== 0).sort((a, b) => b.net_h - a.net_h);
}
function channelMix(db, p, from, to, lwBranch = null) {
  const extra = lwBranch ? ' AND lw_branch = ?' : bWhere(p);
  return db.prepare(`SELECT channel_group, channel, count(*) n, sum(total_h) v FROM lw_orders WHERE status = 'PAID' AND biz_date BETWEEN ? AND ?${extra}
                     GROUP BY channel_group, channel ORDER BY v DESC`).all(from, to, ...(lwBranch ? [lwBranch] : bArgs(p)));
}
const GROUP_OF = (g) => (String(g).startsWith('Delivery apps') ? 'Delivery apps' : g);
function channelShare(db, p) {
  const shape = (rows) => {
    const tot = rows.reduce((s, r) => ({ n: s.n + r.n, v: s.v + r.v }), { n: 0, v: 0 });
    const groups = new Map();
    for (const r of rows) {
      const g = GROUP_OF(r.channel_group);
      const x = groups.get(g) || { channel: g, level: 'group', n: 0, v: 0, apps: [] };
      x.n += r.n; x.v += r.v;
      if (g === 'Delivery apps') x.apps.push({ channel: r.channel, level: 'app', n: r.n, v: r.v });
      groups.set(g, x);
    }
    return { total: tot, groups: [...groups.values()].map((g) => ({ ...g, share_v: div(g.v, tot.v), share_n: div(g.n, tot.n),
      apps: g.apps.sort((a, b) => b.v - a.v).map((a) => ({ ...a, share_v: div(a.v, tot.v), share_n: div(a.n, tot.n) })) })) };
  };
  return { cur: shape(channelMix(db, p, p.from, p.to)), prev: p.cmp ? shape(channelMix(db, p, p.cmp.from, p.cmp.to)) : null };
}

function overview(db, q, nowMs) {
  const p = period(db, q, nowMs);
  return { period: pub(p), kpis: withCompare(db, p), trend: series(db, p, p.from, p.to, p.days > 120 ? 'week' : 'day'),
    trend_prev: p.cmp ? series(db, p, p.cmp.from, p.cmp.to, p.days > 120 ? 'week' : 'day') : null,
    ranking: branchRanking(db, p), channels: channelMix(db, p, p.from, p.to) };
}

function sales(db, q, nowMs) {
  const p = period(db, q, nowMs);
  const rows = series(db, p, p.from, p.to, p.gran);
  rows.forEach((r, i) => { r.growth = i && rows[i - 1].net_h ? (r.net_h - rows[i - 1].net_h) / Math.abs(rows[i - 1].net_h) : null; r.growth_partial = r.partial || (i > 0 && rows[i - 1].partial); });
  // the last 14 complete months against the same month a year before (ignores the period, follows the branches)
  const L = p.range.last_complete_biz_date;
  const lastFull = addDays(L, 1).slice(0, 7) !== L.slice(0, 7) ? L.slice(0, 7) : addDays(`${L.slice(0, 7)}-01`, -1).slice(0, 7);
  const months = [];
  for (let m = lastFull, i = 0; i < 14; i++) { months.unshift(m); m = addDays(`${m}-01`, -1).slice(0, 7); }
  const mm = new Map(db.prepare(`SELECT substr(biz_date,1,7) m, ${SUM_COLS} FROM si_daily WHERE biz_date >= ?${bWhere(p)} GROUP BY m`).all(`${String(Number(months[0].slice(0, 4)) - 1)}${months[0].slice(4)}-01`, ...bArgs(p)).map((r) => [r.m, kpi(r)]));
  const growth = months.map((m) => { const ly = `${Number(m.slice(0, 4)) - 1}${m.slice(4)}`; return { month: m, net_h: mm.get(m)?.net_h ?? null, ly_net_h: mm.get(ly)?.net_h ?? null }; });
  return { period: pub(p), kpis: withCompare(db, p), trend: rows, trend_prev: p.cmp ? series(db, p, p.cmp.from, p.cmp.to, p.gran) : null,
    channel_share: channelShare(db, p), growth, reconciliation: reconSummary(db) };
}

function hourGrid(db, p, from, to, lwBranch = null) {
  // business-day weekday (DASHBOARD_SPEC §7.1 #4), all 24 hours (§7.1 #3); average paid orders per occurrence of that weekday
  const extra = lwBranch ? ' AND lw_branch = ?' : bWhere(p);
  const rows = db.prepare(`SELECT (CAST(strftime('%w', biz_date) AS INTEGER) + 6) % 7 wd, local_hour h, count(*) n, sum(total_h) v
                           FROM lw_orders WHERE status = 'PAID' AND biz_date BETWEEN ? AND ?${extra} GROUP BY wd, h`).all(from, to, ...(lwBranch ? [lwBranch] : bArgs(p)));
  const occ = Array(7).fill(0);
  for (let d = from; d <= to; d = addDays(d, 1)) occ[(new Date(`${d}T00:00:00Z`).getUTCDay() + 6) % 7]++;
  return { from, to, weekday_days: occ, cells: rows.map((r) => ({ weekday: r.wd, hour: r.h, n: r.n, v: r.v, avg_n: occ[r.wd] ? r.n / occ[r.wd] : null })) };
}

function branchesSection(db, q, nowMs) {
  const p = period(db, q, nowMs);
  const L = p.range.last_complete_biz_date;
  const w0 = weekStart(addDays(L, -7 * 7));
  const weeks = db.prepare(`SELECT lw_branch, biz_date, gross_h + refund_h + voidrev_h net_h FROM si_daily WHERE biz_date BETWEEN ? AND ?${bWhere(p)}`).all(w0, L, ...bArgs(p));
  const heat = {};
  for (const r of weeks) { const k = weekStart(r.biz_date); heat[r.lw_branch] ||= {}; heat[r.lw_branch][k] = (heat[r.lw_branch][k] || 0) + r.net_h; }
  const mix = db.prepare(`SELECT lw_branch, sum(pickup_n) pickup_n, sum(delivery_n) delivery_n, sum(driver_n) driver_n FROM si_daily WHERE biz_date BETWEEN ? AND ?${bWhere(p)} GROUP BY lw_branch`).all(p.from, p.to, ...bArgs(p));
  const out = { period: pub(p), ranking: branchRanking(db, p), weeks: { from: w0, to: L, last_week_partial: addDays(weekStart(L), 6) > L, net_h: heat }, mix };
  const focus = q.focus || (p.branches && p.branches.length === 1 ? p.branches[0] : null);
  if (focus) {
    if (!p.all_branches.some((b) => b.lw_id === focus)) throw bad('Unknown branch');
    out.focus = { lw_branch: focus, kpis: withCompare(db, p, focus), trend: series(db, p, p.from, p.to, p.days > 120 ? 'week' : 'day', focus),
      channels: channelMix(db, p, p.from, p.to, focus), products: topItems(db, p.from, p.to, [focus], 10).rows,
      drivers: db.prepare(`SELECT driver_name, count(*) n, sum(total_h) v FROM lw_orders WHERE lw_branch = ? AND status = 'PAID' AND order_type_class = 'Driver-named'
                           AND biz_date BETWEEN ? AND ? GROUP BY driver_name ORDER BY n DESC LIMIT 10`).all(focus, p.from, p.to),
      hours: hourGrid(db, p, addDays(L, -83), L, focus) };
  }
  return out;
}

// products: from the menu lines read by the night pass (get_order). Coverage is reported, never guessed.
function itemCoverage(db, from, to, ids) {
  const w = ids ? ` AND lw_branch IN (${ids.map(() => '?').join(',')})` : '';
  return db.prepare(`SELECT sum(status='PAID') paid, sum(status='PAID' AND detail_at IS NOT NULL) with_items, min(CASE WHEN detail_at IS NOT NULL THEN biz_date END) first_day
                     FROM lw_orders WHERE biz_date BETWEEN ? AND ?${w}`).get(from, to, ...(ids || []));
}
function topItems(db, from, to, ids, limit = 15, order = 'top') {
  const w = ids ? ` AND o.lw_branch IN (${ids.map(() => '?').join(',')})` : '';
  const rows = db.prepare(`SELECT coalesce(i.menu_item_id, i.name) item, max(i.name) name, max(m.name_ar) name_ar, max(m.category_en) category_en, max(m.category_ar) category_ar,
      sum(i.quantity_m) qty_m, ${NH('sum(i.total_n)')} sales_ex_vat_h, count(DISTINCT o.order_ref) orders, count(DISTINCT o.lw_branch) branches
    FROM lw_order_items i JOIN lw_orders o ON o.order_ref = i.order_ref LEFT JOIN lw_menu_items m ON m.menu_item_id = i.menu_item_id
    WHERE o.status = 'PAID' AND i.is_refunded = 0 AND o.biz_date BETWEEN ? AND ?${w} GROUP BY item`).all(from, to, ...(ids || []));
  const total = rows.reduce((s, r) => s + r.sales_ex_vat_h, 0);
  rows.forEach((r) => { r.share = div(r.sales_ex_vat_h, total); });
  const minBranches = Math.min(3, ids ? ids.length : 3);
  const sorted = order === 'bottom' ? rows.filter((r) => r.qty_m > 0 && r.branches >= minBranches).sort((a, b) => a.qty_m - b.qty_m) : rows.sort((a, b) => b.sales_ex_vat_h - a.sales_ex_vat_h);
  return { total_ex_vat_h: total, rows: sorted.slice(0, limit) };
}
function products(db, q, nowMs) {
  const p = period(db, q, nowMs);
  const ids = p.branches;
  const top = topItems(db, p.from, p.to, ids, 15);
  const w = ids ? ` AND o.lw_branch IN (${ids.map(() => '?').join(',')})` : '';
  const topIds = top.rows.slice(0, 12).map((r) => r.item);
  const byBranch = topIds.length ? db.prepare(`SELECT coalesce(i.menu_item_id, i.name) item, o.lw_branch, sum(i.quantity_m) qty_m FROM lw_order_items i JOIN lw_orders o ON o.order_ref = i.order_ref
      WHERE o.status='PAID' AND i.is_refunded=0 AND o.biz_date BETWEEN ? AND ?${w} AND coalesce(i.menu_item_id, i.name) IN (${topIds.map(() => '?').join(',')}) GROUP BY item, o.lw_branch`).all(p.from, p.to, ...(ids || []), ...topIds) : [];
  const cats = db.prepare(`SELECT substr(o.biz_date,1,7) m, coalesce(mi.category_en, 'Unknown') cat, ${NH('sum(i.total_n)')} v FROM lw_order_items i JOIN lw_orders o ON o.order_ref = i.order_ref
      LEFT JOIN lw_menu_items mi ON mi.menu_item_id = i.menu_item_id WHERE o.status='PAID' AND i.is_refunded=0 AND o.biz_date BETWEEN ? AND ?${w} GROUP BY m, cat`).all(p.from, p.to, ...(ids || []));
  const byType = topIds.length ? db.prepare(`SELECT coalesce(i.menu_item_id, i.name) item, o.order_type_class t, sum(i.quantity_m) qty_m FROM lw_order_items i JOIN lw_orders o ON o.order_ref = i.order_ref
      WHERE o.status='PAID' AND i.is_refunded=0 AND o.biz_date BETWEEN ? AND ?${w} AND coalesce(i.menu_item_id, i.name) IN (${topIds.slice(0, 10).map(() => '?').join(',')}) GROUP BY item, t`).all(p.from, p.to, ...(ids || []), ...topIds.slice(0, 10)) : [];
  const pick = q.item && top.rows.some((r) => r.item === q.item) ? q.item : top.rows[0]?.item;
  const daily = pick ? db.prepare(`SELECT o.biz_date d, sum(i.quantity_m) qty_m FROM lw_order_items i JOIN lw_orders o ON o.order_ref = i.order_ref
      WHERE o.status='PAID' AND i.is_refunded=0 AND coalesce(i.menu_item_id, i.name) = ? AND o.biz_date BETWEEN ? AND ?${w} GROUP BY d ORDER BY d`).all(pick, p.from, p.to, ...(ids || [])) : [];
  return { period: pub(p), coverage: itemCoverage(db, p.from, p.to, ids), top, lowest: topItems(db, p.from, p.to, ids, 15, 'bottom'), by_branch: byBranch, categories: cats, by_type: byType, item: pick, item_daily: daily };
}

function discounts(db, q, nowMs) {
  const p = period(db, q, nowMs);
  const per = (from, to) => db.prepare(`SELECT lw_branch, ${SUM_COLS} FROM si_daily WHERE biz_date BETWEEN ? AND ?${bWhere(p)} GROUP BY lw_branch`).all(from, to, ...bArgs(p)).map(kpi);
  const prev = p.cmp ? new Map(per(p.cmp.from, p.cmp.to).map((r) => [r.lw_branch, r])) : null;
  const byBranch = per(p.from, p.to).filter((r) => r.paid_n > 0).map((r) => ({ ...r, prev_disc_rate: prev ? (prev.get(r.lw_branch)?.disc_rate ?? null) : null })).sort((a, b) => b.disc_incl_h - a.disc_incl_h);
  const byChannel = db.prepare(`SELECT channel_group, channel, sum(discount_p > 0) discounted, count(*) paid, ${PH('sum(discount_p)')} disc_ex_h FROM lw_orders
                                WHERE status='PAID' AND biz_date BETWEEN ? AND ?${bWhere(p)} GROUP BY channel_group, channel ORDER BY disc_ex_h DESC`).all(p.from, p.to, ...bArgs(p))
    .map((r) => ({ ...r, disc_incl_h: Math.round(r.disc_ex_h * 1.15) }));
  // staff user names: this module is CFO and Admin only (decision 2, 19 Dec 2026). The figures are not evidence of misuse.
  const byUser = db.prepare(`SELECT cashier, lw_branch, count(*) paid, sum(discount_p > 0) discounted, ${PH('sum(discount_p)')} disc_ex_h FROM lw_orders
                             WHERE status='PAID' AND cashier IS NOT NULL AND biz_date BETWEEN ? AND ?${bWhere(p)} GROUP BY cashier, lw_branch HAVING discounted > 0 ORDER BY disc_ex_h DESC`).all(p.from, p.to, ...bArgs(p))
    .map((r) => ({ ...r, disc_incl_h: Math.round(r.disc_ex_h * 1.15), pct_discounted: div(r.discounted, r.paid) }));
  return { period: pub(p), kpis: withCompare(db, p), trend: series(db, p, p.from, p.to, p.gran), trend_prev: p.cmp ? series(db, p, p.cmp.from, p.cmp.to, p.gran) : null,
    by_branch: byBranch, by_channel: byChannel, by_user: byUser };
}

/** Losses: voided orders, refunds and free orders (paid with a total of zero), by branch and by the user who rang them up,
 *  with the reasons staff typed and what each discount cost (both as LazyWait adds them up, by calendar day).
 *  Staff names: this module is CFO and Admin only. A figure that stands out is a reason to look, never a finding about a person. */
const LOSS = "(status IN ('CANCELLED','REFUND','VOID_REVERSAL') OR (status='PAID' AND total_h = 0))";
/** Free orders of a period, newest first: paid, total zero. What was given away is the discount with VAT, rounded per order. */
function freeOrders(db, from, to, where = '', args = []) {
  return db.prepare(`SELECT order_ref, order_id, lw_branch, biz_date, local_ts, channel, order_type_raw, cashier, ${PH('discount_p')} disc_ex_h FROM lw_orders
      WHERE status='PAID' AND total_h = 0 AND biz_date BETWEEN ? AND ?${where} ORDER BY local_ts DESC`).all(from, to, ...args).map((r) => ({ ...r, disc_incl_h: Math.round(r.disc_ex_h * 1.15) }));
}
function losses(db, q, nowMs) {
  const p = period(db, q, nowMs);
  const group = (rows, key) => { const m = new Map(); for (const o of rows) { const k = key(o), t = m.get(k) || m.set(k, { n: 0, h: 0 }).get(k); t.n += 1; t.h += o.disc_incl_h; } return m; };
  const freeCur = freeOrders(db, p.from, p.to, bWhere(p), bArgs(p));
  const per = (from, to, free) => {
    const f = group(free, (o) => o.lw_branch);
    return db.prepare(`SELECT lw_branch, ${SUM_COLS} FROM si_daily WHERE biz_date BETWEEN ? AND ?${bWhere(p)} GROUP BY lw_branch`).all(from, to, ...bArgs(p)).map(kpi)
      .map((r) => ({ lw_branch: r.lw_branch, paid_n: r.paid_n, gross_h: r.gross_h, cancel_n: r.cancel_n, cancel_h: r.cancel_h, cancel_rate: r.cancel_rate,
        refund_n: r.refund_records, refund_h: -r.refunds_h, free_n: f.get(r.lw_branch)?.n || 0, free_h: f.get(r.lw_branch)?.h || 0 }))
      .map((r) => ({ ...r, loss_n: r.cancel_n + r.refund_n + r.free_n, loss_h: r.cancel_h + r.refund_h + r.free_h, loss_rate: div(r.cancel_n + r.refund_n + r.free_n, r.paid_n + r.cancel_n) }));
  };
  const sum = (rows) => rows.reduce((t, r) => { for (const k of ['paid_n', 'gross_h', 'cancel_n', 'cancel_h', 'refund_n', 'refund_h', 'free_n', 'free_h', 'loss_n', 'loss_h']) t[k] = (t[k] || 0) + r[k]; return t; },
    { paid_n: 0, gross_h: 0, cancel_n: 0, cancel_h: 0, refund_n: 0, refund_h: 0, free_n: 0, free_h: 0, loss_n: 0, loss_h: 0 });
  const tot = (rows) => { const t = sum(rows); return { ...t, cancel_rate: div(t.cancel_n, t.paid_n + t.cancel_n), loss_rate: div(t.loss_n, t.paid_n + t.cancel_n) }; };
  const cur = per(p.from, p.to, freeCur), prevRows = p.cmp ? per(p.cmp.from, p.cmp.to, freeOrders(db, p.cmp.from, p.cmp.to, bWhere(p), bArgs(p))) : null;
  const prevBy = prevRows ? new Map(prevRows.map((r) => [r.lw_branch, r])) : null;
  const byBranch = cur.filter((r) => r.paid_n + r.loss_n > 0).map((r) => ({ ...r, prev_loss_rate: prevBy ? (prevBy.get(r.lw_branch)?.loss_rate ?? null) : null })).sort((a, b) => b.loss_h - a.loss_h);
  // by the user on the order. A user stands out when their share of the branch's voided, refunded and free orders is at least
  // twice their share of the branch's orders (and a quarter of them, and five or more): shown with both shares, so the reader sees why.
  const users = db.prepare(`SELECT cashier, lw_branch, count(*) orders, sum(status='CANCELLED') cancel_n, coalesce(sum(CASE WHEN status='CANCELLED' THEN total_h END),0) cancel_h,
        sum(status IN ('REFUND','VOID_REVERSAL')) refund_n, coalesce(-sum(CASE WHEN status IN ('REFUND','VOID_REVERSAL') THEN total_h END),0) refund_h
      FROM lw_orders WHERE cashier IS NOT NULL AND status <> 'UNPAID' AND biz_date BETWEEN ? AND ?${bWhere(p)} GROUP BY cashier, lw_branch`).all(p.from, p.to, ...bArgs(p));
  const freeU = group(freeCur.filter((o) => o.cashier != null), (o) => `${o.cashier}\u0000${o.lw_branch}`);
  const bTot = new Map();
  for (const u of users) { const f = freeU.get(`${u.cashier}\u0000${u.lw_branch}`); u.free_n = f?.n || 0; u.free_h = f?.h || 0;
    u.loss_n = u.cancel_n + u.refund_n + u.free_n; u.loss_h = u.cancel_h + u.refund_h + u.free_h;
    const t = bTot.get(u.lw_branch) || bTot.set(u.lw_branch, { orders: 0, loss_n: 0 }).get(u.lw_branch); t.orders += u.orders; t.loss_n += u.loss_n; }
  for (const u of users) { const t = bTot.get(u.lw_branch); u.order_share = div(u.orders, t.orders); u.loss_share = div(u.loss_n, t.loss_n);
    u.stands_out = u.loss_n >= 5 && u.loss_share >= 0.25 && u.loss_share >= 2 * u.order_share; }
  const byUser = users.filter((u) => u.loss_n > 0).sort((a, b) => Number(b.stands_out) - Number(a.stands_out) || b.loss_h - a.loss_h);
  const noUser = db.prepare(`SELECT count(*) n FROM lw_orders WHERE cashier IS NULL AND ${LOSS} AND biz_date BETWEEN ? AND ?${bWhere(p)}`).get(p.from, p.to, ...bArgs(p)).n;
  const freeTotal = freeCur.length, freeOrdersShown = freeCur.slice(0, 500);
  // LazyWait's own daily figures, all branches together, by calendar day
  const days = db.prepare('SELECT count(*) n, coalesce(sum(void_before_n),0) void_before_n, coalesce(sum(void_before_h),0) void_before_h, coalesce(sum(void_after_n),0) void_after_n, coalesce(sum(void_after_h),0) void_after_h, coalesce(sum(refund_n),0) refund_n, coalesce(sum(refund_h),0) refund_h, coalesce(sum(reasons_more),0) reasons_more, max(read_at) read_at FROM lw_loss_days WHERE day BETWEEN ? AND ?').get(p.from, p.to);
  const reasons = db.prepare('SELECT kind, reason, sum(n) n, sum(amount_h) amount_h FROM lw_void_reasons WHERE day BETWEEN ? AND ? GROUP BY kind, reason ORDER BY sum(amount_h) DESC, sum(n) DESC LIMIT 300').all(p.from, p.to);
  const people = db.prepare('SELECT name, sum(n) n, sum(amount_h) amount_h FROM lw_void_people WHERE day BETWEEN ? AND ? GROUP BY name ORDER BY sum(n) DESC, sum(amount_h) DESC LIMIT 200').all(p.from, p.to);
  const codes = db.prepare('SELECT discount_key, max(name) name, sum(orders) orders, sum(applications) applications, sum(amount_h) amount_h, sum(orders_total_h) orders_total_h, count(*) days FROM lw_discount_days WHERE day BETWEEN ? AND ? GROUP BY discount_key ORDER BY sum(amount_h) DESC').all(p.from, p.to);
  if (p.cmp) {
    const prev = new Map(db.prepare('SELECT discount_key, sum(amount_h) amount_h FROM lw_discount_days WHERE day BETWEEN ? AND ? GROUP BY discount_key').all(p.cmp.from, p.cmp.to).map((r) => [r.discount_key, r.amount_h]));
    const prevDays = db.prepare('SELECT count(*) n FROM lw_loss_days WHERE day BETWEEN ? AND ?').get(p.cmp.from, p.cmp.to).n;
    for (const c of codes) c.prev_amount_h = prevDays ? (prev.get(c.discount_key) || 0) : null;
  }
  const lost = (rows) => rows.map((b) => ({ ...b, lost_h: b.cancel_h - b.refunds_h }));   // voided and refunded value per day (free orders are not in the daily store)
  return { period: pub(p), kpis: { cur: tot(cur), prev: prevRows ? tot(prevRows) : null }, trend: lost(series(db, p, p.from, p.to, p.gran)), trend_prev: p.cmp ? lost(series(db, p, p.cmp.from, p.cmp.to, p.gran)) : null,
    by_branch: byBranch, by_user: byUser, orders_without_user: noUser, free_orders: freeOrdersShown, free_total: freeTotal,
    lazywait: { days_read: days.n, days_total: daysBetween(p.from, p.to), read_at: days.read_at, all_branches_only: !!p.branches,
      kinds: [{ kind: 'void_before_payment', n: days.void_before_n, amount_h: days.void_before_h }, { kind: 'void_after_payment', n: days.void_after_n, amount_h: days.void_after_h }, { kind: 'refund', n: days.refund_n, amount_h: days.refund_h }],
      reasons, reasons_more: days.reasons_more, people, codes } };
}

function delivery(db, q, nowMs) {
  const p = period(db, q, nowMs);
  // drivers by exact name, never merged; PAID only (DASHBOARD_SPEC §7.1 #6); first/last seen over all history (§7.1 #7)
  const drivers = db.prepare(`SELECT o.driver_name, group_concat(DISTINCT o.lw_branch) branches, count(*) paid, sum(o.total_h) v,
        coalesce(sum((SELECT sum(x.amount_h) FROM lw_order_payments x WHERE x.order_ref = o.order_ref AND x.pay_class = 'Cash')),0) cash_h, count(DISTINCT o.biz_date) days
      FROM lw_orders o WHERE o.status='PAID' AND o.order_type_class='Driver-named' AND o.biz_date BETWEEN ? AND ?${bWhere(p, 'o.')} GROUP BY o.driver_name ORDER BY paid DESC`).all(p.from, p.to, ...bArgs(p));
  const seen = db.prepare("SELECT min(biz_date) a, max(biz_date) b FROM lw_orders WHERE driver_name = ? AND status = 'PAID'");
  for (const d of drivers) { const x = seen.get(d.driver_name); d.first_seen = x.a; d.last_seen = x.b; }
  const other = new Map(db.prepare(`SELECT driver_name, sum(status IN ('REFUND','VOID_REVERSAL')) refunds, sum(status='CANCELLED') cancelled FROM lw_orders
      WHERE order_type_class='Driver-named' AND biz_date BETWEEN ? AND ?${bWhere(p)} GROUP BY driver_name`).all(p.from, p.to, ...bArgs(p)).map((r) => [r.driver_name, r]));
  const o2p = db.prepare(`SELECT driver_name, biz_date, o2p_min FROM lw_orders WHERE status='PAID' AND order_type_class='Driver-named' AND o2p_min IS NOT NULL AND biz_date BETWEEN ? AND ?${bWhere(p)}`).all(p.from, p.to, ...bArgs(p));
  const med = (a) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
  const perDay = new Map();
  for (const r of o2p) { const k = `${r.driver_name}\u0000${r.biz_date}`; (perDay.get(k) || perDay.set(k, []).get(k)).push(r.o2p_min); }
  const dMed = new Map();
  for (const [k, a] of perDay) { const n = k.split('\u0000')[0]; (dMed.get(n) || dMed.set(n, []).get(n)).push(med(a)); }
  for (const d of drivers) { const x = other.get(d.driver_name) || {}; d.refunds = x.refunds || 0; d.cancelled = x.cancelled || 0; d.o2p_med = med(dMed.get(d.driver_name) || []); d.branches = String(d.branches || '').split(','); }
  // name groups that differ only by spaces (shown, never merged)
  const norm = new Map();
  for (const d of drivers) { const k = d.driver_name.replace(/\s+/g, ' ').trim(); norm.set(k, (norm.get(k) || 0) + 1); }
  const apps = db.prepare(`SELECT channel, count(*) paid, sum(total_h) v, count(DISTINCT lw_branch) branches FROM lw_orders WHERE status='PAID' AND channel_group LIKE 'Delivery apps%'
                           AND biz_date BETWEEN ? AND ?${bWhere(p)} GROUP BY channel ORDER BY paid DESC`).all(p.from, p.to, ...bArgs(p));
  const sources = db.prepare(`SELECT source, count(*) n FROM lw_orders WHERE status='PAID' AND biz_date BETWEEN ? AND ?${bWhere(p)} GROUP BY source ORDER BY n DESC`).all(p.from, p.to, ...bArgs(p));
  return { period: pub(p), kpis: withCompare(db, p), drivers, whitespace_variant_groups: [...norm.values()].filter((n) => n > 1).length, apps, sources };
}
function driverDays(db, q, nowMs) {
  const p = period(db, q, nowMs);
  const name = String(q.driver ?? '');
  if (!name) throw bad('Choose a driver');
  return { period: pub(p), driver: name, days: db.prepare(`SELECT o.biz_date, o.lw_branch, count(*) paid, sum(o.total_h) v,
      coalesce(sum((SELECT sum(x.amount_h) FROM lw_order_payments x WHERE x.order_ref = o.order_ref AND x.pay_class = 'Cash')),0) cash_h FROM lw_orders o
      WHERE o.status='PAID' AND o.driver_name = ? AND o.biz_date BETWEEN ? AND ?${bWhere(p, 'o.')} GROUP BY o.biz_date, o.lw_branch ORDER BY o.biz_date`).all(name, p.from, p.to, ...bArgs(p)) };
}

function customers(db, q, nowMs) {
  const p = period(db, q, nowMs);
  const W = `status='PAID' AND (customer_key IS NULL OR customer_key NOT IN (${dummyKeys}))`;
  const t = db.prepare(`SELECT count(*) paid, sum(customer_key IS NOT NULL) identified, count(DISTINCT customer_key) customers, sum(CASE WHEN customer_key IS NOT NULL THEN total_h END) spend_h
                        FROM lw_orders WHERE ${W} AND biz_date BETWEEN ? AND ?${bWhere(p)}`).get(p.from, p.to, ...bArgs(p));
  // new = the customer's first PAID order anywhere in the chain falls in the period (and they bought in the selected branches)
  const firsts = db.prepare(`SELECT count(*) n FROM si_customers c WHERE c.first_biz_date BETWEEN ? AND ?
      AND EXISTS (SELECT 1 FROM lw_orders o WHERE o.customer_key = c.customer_key AND o.status='PAID' AND o.biz_date BETWEEN ? AND ?${bWhere(p, 'o.')})
      AND c.customer_key NOT IN (${dummyKeys})`).get(p.from, p.to, p.from, p.to, ...bArgs(p));
  const repeat = db.prepare(`SELECT count(*) n FROM (SELECT customer_key FROM lw_orders WHERE ${W} AND customer_key IS NOT NULL AND biz_date BETWEEN ? AND ?${bWhere(p)} GROUP BY customer_key HAVING count(*) >= 2)`).get(p.from, p.to, ...bArgs(p));
  const tiles = { coverage: div(t.identified, t.paid), customers: t.customers, new_customers: firsts.n, repeat_rate: div(repeat.n, t.customers),
    avg_spend_h: div(t.spend_h, t.customers), orders_per_customer: div(t.identified, t.customers) };
  // last 18 months: new vs returning (a customer is new in the month of their first PAID order with a key, over all history)
  const L = p.range.last_complete_biz_date;
  const m0 = addDays(`${L.slice(0, 7)}-01`, -520).slice(0, 7);
  const monthly = db.prepare(`SELECT cm.month m, count(DISTINCT cm.customer_key) customers,
      count(DISTINCT CASE WHEN substr(c.first_biz_date,1,7) = cm.month THEN cm.customer_key END) new_customers
      FROM si_cust_month cm JOIN si_customers c ON c.customer_key = cm.customer_key
      WHERE cm.month >= ? AND cm.customer_key NOT IN (${dummyKeys})${bWhere(p, 'cm.')} GROUP BY cm.month ORDER BY cm.month`).all(m0, ...bArgs(p));
  // cohorts: last 12 first-order months × M0..M11, activity in the selected branches (§7.1 #9: the branch filter is followed)
  const c0 = addDays(`${L.slice(0, 7)}-01`, -340).slice(0, 7);
  const cohorts = db.prepare(`SELECT substr(c.first_biz_date,1,7) fm, cm.month m, count(DISTINCT cm.customer_key) n
      FROM si_customers c JOIN si_cust_month cm ON cm.customer_key = c.customer_key
      WHERE c.first_biz_date >= ? AND cm.month <= ? AND c.customer_key NOT IN (${dummyKeys})${bWhere(p, 'cm.')} GROUP BY fm, m`).all(`${c0}-01`, L.slice(0, 7), ...bArgs(p));
  const byBranch = db.prepare(`SELECT lw_branch, count(*) paid, sum(customer_key IS NOT NULL) identified, count(DISTINCT customer_key) customers, sum(CASE WHEN customer_key IS NOT NULL THEN total_h END) spend_h
      FROM lw_orders WHERE ${W} AND biz_date BETWEEN ? AND ?${bWhere(p)} GROUP BY lw_branch ORDER BY customers DESC`).all(p.from, p.to, ...bArgs(p))
    .map((r) => ({ ...r, coverage: div(r.identified, r.paid), avg_spend_h: div(r.spend_h, r.customers) }));
  return { period: pub(p), tiles, monthly, cohorts, by_branch: byBranch, partial_month: addDays(L, 1).slice(0, 7) === L.slice(0, 7) ? L.slice(0, 7) : null };
}

function orders(db, q, nowMs) {
  const p = period(db, q, nowMs);
  const o2p = db.prepare(`SELECT lw_branch, order_type_class t, channel_group g, o2p_min FROM lw_orders WHERE status='PAID' AND o2p_min IS NOT NULL AND biz_date BETWEEN ? AND ?${bWhere(p)}
                          AND (order_type_class = 'Driver-named' OR (channel_group = 'Call center' AND order_type_class = 'Pickup'))`).all(p.from, p.to, ...bArgs(p));
  const med = (a) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
  const meds = {};
  for (const r of o2p) { const k = r.t === 'Driver-named' ? 'drv' : 'ccp'; ((meds[r.lw_branch] ||= { drv: [], ccp: [] })[k]).push(r.o2p_min); }
  const byBranch = branchRanking(db, p).map((r) => ({ lw_branch: r.lw_branch, paid_n: r.paid_n, cancel_n: r.cancel_n, cancel_rate: r.cancel_rate, cancel_h: r.cancel_h,
    refund_records: r.refund_records, zero_n: r.zero_n, o2p_driver_med: med(meds[r.lw_branch]?.drv || []), o2p_ccpick_med: med(meds[r.lw_branch]?.ccp || []) }));
  return { period: pub(p), kpis: withCompare(db, p), trend: series(db, p, p.from, p.to, p.gran), hours: hourGrid(db, p, p.from, p.to), by_branch: byBranch };
}

function payments(db, q, nowMs) {
  const p = period(db, q, nowMs);
  const status = db.prepare(`SELECT status, count(*) n, sum(total_h) v FROM lw_orders WHERE status <> 'UNPAID' AND biz_date BETWEEN ? AND ?${bWhere(p)} GROUP BY status`).all(p.from, p.to, ...bArgs(p));
  const methods = db.prepare(`SELECT pm.method, pm.pay_class, count(*) lines, sum(pm.amount_h) v, count(DISTINCT o.lw_branch) branches FROM lw_order_payments pm JOIN lw_orders o ON o.order_ref = pm.order_ref
      WHERE o.status IN ('PAID','REFUND','VOID_REVERSAL') AND o.biz_date BETWEEN ? AND ?${bWhere(p, 'o.')} GROUP BY pm.method, pm.pay_class ORDER BY v DESC`).all(p.from, p.to, ...bArgs(p));
  // till closings (PR 5 table), by their business day; staff names as recorded
  const cl = db.prepare(`SELECT business_date, lw_branch, closed_at, closed_by, sales_h, cash_system_h, cash_counted_h, difference_h FROM lw_closings
      WHERE business_date BETWEEN ? AND ?${bWhere(p)} ORDER BY closed_at DESC LIMIT 500`).all(p.from, p.to, ...bArgs(p));
  return { period: pub(p), kpis: withCompare(db, p), trend: series(db, p, p.from, p.to, p.days > 120 ? 'week' : 'day'), status, methods, closings: cl };
}

/** One branch's orders on one business day (the orders drawer). filter: status, channel, driver (exact). Staff names included. */
function dayOrders(db, q) {
  const b = String(q.branch || ''), d = String(q.date || '');
  if (!b || !isDate(d)) throw bad('Choose a branch and a day');
  const where = ['lw_branch = ?', 'biz_date = ?'], args = [b, d];
  if (q.status) { where.push('status = ?'); args.push(String(q.status)); }
  if (q.channel) { where.push('channel = ?'); args.push(String(q.channel)); }
  if (q.driver !== undefined && q.driver !== '') { where.push('order_type_raw = ?'); args.push(String(q.driver)); }
  if (q.free) where.push("status = 'PAID' AND total_h = 0");
  const rows = db.prepare(`SELECT order_ref, order_id, order_number, local_ts, status, channel, order_type_raw, total_h, ${PH('discount_p')} disc_ex_h, cashier, o2p_min, origin
                           FROM lw_orders WHERE ${where.join(' AND ')} ORDER BY local_ts LIMIT 2000`).all(...args);
  const pays = db.prepare(`SELECT order_ref, method, amount_h, pay_class FROM lw_order_payments WHERE order_ref IN (SELECT order_ref FROM lw_orders WHERE ${where.join(' AND ')}) ORDER BY order_ref, seq`).all(...args);
  const pm = new Map();
  for (const x of pays) (pm.get(x.order_ref) || pm.set(x.order_ref, []).get(x.order_ref)).push({ method: x.method, amount_h: x.amount_h, pay_class: x.pay_class });
  for (const r of rows) r.payments = pm.get(r.order_ref) || [];
  return { lw_branch: b, biz_date: d, records: rows.length, paid: rows.filter((r) => r.status === 'PAID').length,
    gross_h: rows.filter((r) => r.status === 'PAID').reduce((s, r) => s + r.total_h, 0), orders: rows };
}

function reconSummary(db) {
  const r = db.prepare('SELECT count(*) n, sum(ok) ok, min(cal_date) a, max(cal_date) b FROM lw_reconcile').get();
  return { branch_days: r.n || 0, exact: r.ok || 0, from: r.a, to: r.b };
}

function pub(p) {
  return { preset: p.preset, from: p.from, to: p.to, days: p.days, compare: p.compare, cmp: p.cmp, branches: p.branches, gran: p.gran, range: p.range };
}

/** Data quality: record count, branch-days checked against LazyWait and the ones that differ, detail coverage per branch, sync runs. */
function quality(db, nowMs = Date.now(), { detailFrom = process.env.SI_DETAIL_FROM || process.env.SI_SYNC_FROM || '2026-10-01' } = {}) {
  const R = dataRange(db, nowMs);
  const orders = db.prepare('SELECT count(*) n FROM lw_orders').get().n;
  const since = R.last_complete_biz_date ? addDays(R.last_complete_biz_date, -120) : '0000-00-00';
  const mismatches = db.prepare('SELECT lw_branch, cal_date, lw_orders, lw_gross_h, lw_vat_h, our_orders, our_gross_h, our_vat_h, checked_at FROM lw_reconcile WHERE ok = 0 AND cal_date >= ? ORDER BY cal_date DESC, lw_branch LIMIT 500').all(since);
  const detail = Object.fromEntries(db.prepare(`SELECT lw_branch, sum(detail_at IS NOT NULL) * 1.0 / count(*) share FROM lw_orders WHERE status = 'PAID' AND biz_date >= ? GROUP BY lw_branch`).all(detailFrom).map((r) => [r.lw_branch, r.share]));
  const runs = db.prepare('SELECT kind, started_at, finished_at, status, date_from, date_to, orders, details, requests, note, failed_branches FROM lw_sync_runs ORDER BY id DESC LIMIT 50').all()
    .map((r) => ({ ...r, failed_branches: r.failed_branches ? JSON.parse(r.failed_branches) : [] }));
  const g = db.prepare("SELECT at, ok, diffs FROM si_checks WHERE kind = 'GOLDEN_0400' ORDER BY id DESC LIMIT 1").get();
  return { orders, reconcile: reconSummary(db), mismatches, detail_from: detailFrom, detail, runs, golden: g ? { at: g.at, ok: !!g.ok, diffs: g.diffs } : null };
}

/** Header data for every screen: branches, data range, sync state. */
function meta(db, nowMs = Date.now()) {
  const last = db.prepare("SELECT kind, started_at, finished_at, status, date_from, date_to, orders, details, note FROM lw_sync_runs ORDER BY id DESC LIMIT 1").get() || null;
  return { branches: branches(db), range: dataRange(db, nowMs), last_run: last, reconciliation: reconSummary(db) };
}

module.exports = { meta, period, dataRange, branches, kpi, totals, series, bucketList, weekStart, overview, sales, branchesSection, products, discounts, losses, freeOrders,
  delivery, driverDays, customers, orders, payments, dayOrders, reconSummary, hourGrid, NH, PH, SUM_COLS, quality, topItems };
