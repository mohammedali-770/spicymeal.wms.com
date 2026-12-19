'use strict';
// Sales Intelligence: the archive's control numbers (golden_checks.json), recomputed from lw_orders with the same definitions as
// spicymeal-intelligence scripts/golden_checks.py. Used by the tests and by the Data quality screen.
// All sums are done in SQLite on whole integers and read back as text, then rounded half-up with BigInt: no floats anywhere.

const S = require('./lwstore');

// ───────────── exact decimal helpers (BigInt) ─────────────
const big = (v) => BigInt(v ?? 0);
/** value in units of 10^-scale → string with 2 decimals, half away from zero (Python Decimal ROUND_HALF_UP). */
function money(units, scale) {
  let u = big(units);
  const neg = u < 0n; if (neg) u = -u;
  let cents = u;
  if (scale > 2) { const d = 10n ** BigInt(scale - 2); cents = (u * 2n + d) / (2n * d); }
  const s = `${cents / 100n}.${String(cents % 100n).padStart(2, '0')}`;
  return neg ? `-${s}` : s;
}
/** a / b (both BigInt, same units) → string with 6 decimals half up, or null when b = 0. */
function ratio(a, b) {
  if (b === 0n) return null;
  const neg = (a < 0n) !== (b < 0n);
  const A = a < 0n ? -a : a, B = b < 0n ? -b : b;
  const q = (A * 1_000_000n * 2n + B) / (2n * B);
  const s = `${q / 1_000_000n}.${String(q % 1_000_000n).padStart(6, '0')}`;
  return neg && q !== 0n ? `-${s}` : s;
}

// The KPI columns of golden_checks.py's class K, as SQL aggregates over lw_orders (alias o). Money columns come back as text.
const K_SQL = `count(*) rows_n,
  sum(o.status='PAID') paid_orders,
  CAST(coalesce(sum(CASE WHEN o.status='PAID' THEN o.total_h END),0) AS TEXT) gross_h,
  sum(o.status='REFUND') refund_n, CAST(coalesce(sum(CASE WHEN o.status='REFUND' THEN o.total_h END),0) AS TEXT) refund_h,
  sum(o.status='VOID_REVERSAL') voidrev_n, CAST(coalesce(sum(CASE WHEN o.status='VOID_REVERSAL' THEN o.total_h END),0) AS TEXT) voidrev_h,
  CAST(coalesce(sum(CASE WHEN o.status<>'CANCELLED' THEN o.tax_n END),0) AS TEXT) vat_n,
  CAST(coalesce(sum(CASE WHEN o.status='PAID' THEN o.tax_n END),0) AS TEXT) paid_tax_n,
  CAST(coalesce(sum(CASE WHEN o.status='PAID' THEN o.discount_p END),0) AS TEXT) disc_p,
  sum(o.status='PAID' AND o.discount_p > 0) discounted_orders, sum(o.status='PAID' AND o.total_h = 0) zero_total_orders,
  sum(o.status='CANCELLED') cancel_n, CAST(coalesce(sum(CASE WHEN o.status='CANCELLED' THEN o.total_h END),0) AS TEXT) cancel_h`;

/** One group's figures in golden_checks.py's K.out() shape. */
function kOut(r) {
  const gross = big(r.gross_h), refund = big(r.refund_h), voidrev = big(r.voidrev_h);
  const net = gross + refund + voidrev;                       // halalas
  const vatN = big(r.vat_n), discP = big(r.disc_p);
  const N = 10_000_000n;                                       // billionths per halala
  const discIncl20 = discP * 23n;                              // discount incl. VAT in units of 1/20 trillionth (×1.15 = ×23/20)
  const paid = BigInt(r.paid_orders || 0), cancel = BigInt(r.cancel_n || 0);
  return {
    rows: Number(r.rows_n), paid_orders: Number(paid), gross: money(gross, 2), refund_n: Number(r.refund_n || 0), refund_value: money(refund, 2),
    voidrev_n: Number(r.voidrev_n || 0), voidrev_value: money(voidrev, 2), net: money(net, 2), vat: money(vatN, 9), paid_tax: money(r.paid_tax_n, 9),
    net_ex_vat: money(net * N - vatN, 9), discount_ex_vat: money(discP, 12), discount_incl_vat: money20(discIncl20),
    discounted_orders: Number(r.discounted_orders || 0), zero_total_orders: Number(r.zero_total_orders || 0), cancel_n: Number(cancel), cancel_value: money(r.cancel_h, 2),
    aov: ratio(gross, paid * 100n),
    disc_rate: ratio(discIncl20, gross * 10_000_000_000n * 20n + discIncl20),
    cancel_rate: ratio(cancel, paid + cancel),
  };
}
/** units of 1/20 trillionth → 2-decimal string. */
function money20(u) { const v = big(u); const d = 20n * 10_000_000_000n; const neg = v < 0n; const a = neg ? -v : v; const c = (a * 2n + d) / (2n * d); const s = `${c / 100n}.${String(c % 100n).padStart(2, '0')}`; return neg ? `-${s}` : s; }

const pick = (o, keys) => Object.fromEntries(keys.map((k) => [k, o[k]]));
const FOCUS = ['2026-10', '2026-11'];
const SHIFT_BRANCHES = { '0dDRHGE1hSBZjDvgg1bN': 'Nasserah', DXXGvXgc2E1OGw0JCTfR: 'Majedeyah' };
const SHIFT_MONTHS = ['2025-12', ...Array.from({ length: 11 }, (_, i) => `2026-${String(i + 1).padStart(2, '0')}`)];

/**
 * The control numbers from the database, in golden_checks.json's shape. `where` limits the rows (default: archive rows only).
 * Business months follow each branch's current cut-off (lw_branches.cutoff_hour).
 */
function compute(db, { where = "o.origin = 'ARCHIVE'", alt0400 = false } = {}) {
  const W = `WHERE ${where} AND o.status <> 'UNPAID'`;
  const out = {};
  const st = db.prepare(`SELECT status, count(*) n, CAST(sum(total_h) AS TEXT) t FROM lw_orders o ${W} GROUP BY status ORDER BY status`).all();
  const range = db.prepare(`SELECT count(*) n, min(biz_date) a, max(biz_date) b, CAST(sum(total_h) AS TEXT) t FROM lw_orders o ${W}`).get();
  out.archive = { rows: Number(range.n), first_business_day: range.a, last_business_day: range.b, total: money(range.t, 2),
    by_status: Object.fromEntries(st.map((r) => [r.status, { rows: Number(r.n), total: money(r.t, 2) }])) };
  const month = alt0400 ? "substr(CASE WHEN o.local_hour < 4 THEN date(o.cal_date,'-1 day') ELSE o.cal_date END,1,7)" : 'substr(o.biz_date,1,7)';
  out.business_month_all_branches = Object.fromEntries(db.prepare(`SELECT ${month} m, ${K_SQL} FROM lw_orders o ${W} GROUP BY m ORDER BY m`).all().map((r) => [r.m, kOut(r)]));
  if (alt0400) {
    const keys = ['rows', 'paid_orders', 'gross', 'refund_n', 'voidrev_n', 'net', 'vat', 'cancel_n'];
    return { alt_cutoff_0400: { business_month_all_branches: Object.fromEntries(Object.entries(out.business_month_all_branches).map(([m, v]) => [m, pick(v, keys)])) } };
  }
  out.business_month_by_branch = {};
  for (const m of FOCUS) {
    out.business_month_by_branch[m] = Object.fromEntries(db.prepare(`SELECT o.lw_branch b, ${K_SQL} FROM lw_orders o ${W} AND substr(o.biz_date,1,7) = ? GROUP BY b ORDER BY b`).all(m).map((r) => [r.b, kOut(r)]));
  }
  const calKeys = ['paid_orders', 'gross', 'refund_n', 'refund_value', 'voidrev_n', 'voidrev_value', 'vat', 'paid_tax', 'cancel_n', 'cancel_value'];
  out.calendar_day_by_branch_2026_11 = {};
  for (const r of db.prepare(`SELECT o.lw_branch b, o.cal_date d, ${K_SQL} FROM lw_orders o ${W} AND o.cal_date LIKE '2026-11-%' GROUP BY b, d ORDER BY b, d`).all()) {
    (out.calendar_day_by_branch_2026_11[r.b] ||= {})[r.d] = pick(kOut(r), calKeys);
  }
  const pairs = (sql, m, map) => db.prepare(sql).all(m).map((r) => ({ ...map(r), n: Number(r.n), amount: money(r.v, 2) }));
  out.paid_by_channel = {}; out.payment_lines_by_class = {}; out.paid_by_local_hour = {}; out.paid_by_weekday_monday0 = {}; out.paid_by_order_type_class = {};
  out.drivers_exact_names = {};
  for (const m of FOCUS) {
    const P = `FROM lw_orders o ${W} AND o.status = 'PAID' AND substr(o.biz_date,1,7) = ?`;
    out.paid_by_channel[m] = pairs(`SELECT o.channel_group g, o.channel c, count(*) n, CAST(sum(o.total_h) AS TEXT) v ${P} GROUP BY g, c ORDER BY g, c`, m, (r) => ({ channel_group: r.g, channel: r.c }));
    out.payment_lines_by_class[m] = pairs(`SELECT p.pay_class k, count(*) n, CAST(sum(p.amount_h) AS TEXT) v FROM lw_order_payments p JOIN lw_orders o ON o.order_ref = p.order_ref
      ${W} AND o.status <> 'CANCELLED' AND substr(o.biz_date,1,7) = ? GROUP BY k ORDER BY k`, m, (r) => ({ pay_class: r.k }));
    out.paid_by_local_hour[m] = pairs(`SELECT o.local_hour k, count(*) n, CAST(sum(o.total_h) AS TEXT) v ${P} GROUP BY k ORDER BY k`, m, (r) => ({ local_hour: r.k }));
    out.paid_by_weekday_monday0[m] = pairs(`SELECT o.weekday k, count(*) n, CAST(sum(o.total_h) AS TEXT) v ${P} GROUP BY k ORDER BY k`, m, (r) => ({ weekday: r.k }));
    out.paid_by_order_type_class[m] = pairs(`SELECT o.order_type_class k, count(*) n, CAST(sum(o.total_h) AS TEXT) v ${P} GROUP BY k ORDER BY k`, m, (r) => ({ order_type_class: r.k }));
    const d = db.prepare(`SELECT count(*) n, count(DISTINCT o.driver_name) k FROM lw_orders o ${W} AND o.status <> 'CANCELLED' AND o.order_type_class = 'Driver-named' AND substr(o.biz_date,1,7) = ?`).get(m);
    out.drivers_exact_names[m] = { driver_named_rows_excl_cancelled: Number(d.n), distinct_exact_names: Number(d.k) };
  }
  out.day_shift_1200_1700 = {};
  const shift = db.prepare(`SELECT o.lw_branch b, substr(o.biz_date,1,7) m, sum(o.status='PAID') paid, CAST(coalesce(sum(CASE WHEN o.status='PAID' THEN o.total_h END),0) AS TEXT) gross,
      CAST(coalesce(sum(CASE WHEN o.status IN ('REFUND','VOID_REVERSAL') THEN o.total_h END),0) AS TEXT) refunds, sum(o.status='CANCELLED') cancelled,
      count(DISTINCT CASE WHEN o.status='PAID' THEN o.biz_date END) days
    FROM lw_orders o ${W} AND o.lw_branch IN (${Object.keys(SHIFT_BRANCHES).map((b) => `'${b}'`).join(',')})
      AND substr(o.local_ts,12,5) >= '12:00' AND substr(o.local_ts,12,5) < '17:00' AND substr(o.biz_date,1,7) IN (${SHIFT_MONTHS.map((m) => `'${m}'`).join(',')})
    GROUP BY b, m`).all();
  for (const r of shift.sort((a, b) => `${SHIFT_BRANCHES[a.b]}|${a.m}`.localeCompare(`${SHIFT_BRANCHES[b.b]}|${b.m}`))) {
    out.day_shift_1200_1700[`${SHIFT_BRANCHES[r.b]}|${r.m}`] = { paid_orders: Number(r.paid), gross: money(r.gross, 2), refunds: money(r.refunds, 2), cancelled: Number(r.cancelled), days_with_paid_orders: Number(r.days) };
  }
  const firsts = db.prepare(`SELECT customer_key k, min(substr(o.biz_date,1,7)) m FROM lw_orders o ${W} AND o.status='PAID' AND o.customer_key IS NOT NULL GROUP BY k`).all();
  const newBy = {}; for (const f of firsts) newBy[f.m] = (newBy[f.m] || 0) + 1;
  out.customers = { distinct_customer_keys_with_paid_orders: firsts.length, by_business_month: {} };
  for (const m of FOCUS) {
    const c = db.prepare(`SELECT count(*) n, count(DISTINCT customer_key) k FROM lw_orders o ${W} AND o.status='PAID' AND o.customer_key IS NOT NULL AND substr(o.biz_date,1,7) = ?`).get(m);
    out.customers.by_business_month[m] = { identified_paid_orders: Number(c.n), customers: Number(c.k), new_customers: newBy[m] || 0 };
  }
  return out;
}

/** Compare computed numbers with golden_checks.json; returns a list of differences (empty = all equal). */
function diff(expected, actual, at = '') {
  const out = [];
  if (expected !== null && typeof expected === 'object') {
    if (actual === null || typeof actual !== 'object') return [`${at}: missing`];
    for (const k of Object.keys(expected)) out.push(...diff(expected[k], actual[k], `${at}/${k}`));
    if (!Array.isArray(expected)) for (const k of Object.keys(actual)) if (!(k in expected)) out.push(`${at}/${k}: not expected`);
    return out;
  }
  return expected === actual ? [] : [`${at}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`];
}

module.exports = { money, ratio, kOut, K_SQL, compute, diff, FOCUS };
void S;
