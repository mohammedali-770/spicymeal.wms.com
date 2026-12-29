'use strict';
/* Sales Intelligence alerts: run every night after the night sync, for the last complete business day.
   A port of spicymeal-intelligence scripts/anomalies.py (same rules, same thresholds), with its known defects fixed:
   - an alert's key is the rule + branch + subject (a driver's exact name), not the date, so a follow-up decision
     (investigating, resolved, dismissed) is kept from one night to the next (DASHBOARD_SPEC §5.1, §7.1 #16);
   - a resolved alert that fires again after a quiet night opens again, with the history kept; a dismissed one stays dismissed;
   - till closings are counted by their business day (not closed_at − 2 h), and driver counts are PAID orders only;
   - alerts state facts and clearly labelled possible explanations. They never name a cashier or blame anyone:
     staff names are left out of the facts; a driver is named only as the exact order-type text the rule is about.
   Missing data is never filled in: a branch without 5 trading days in its 8-week baseline is skipped. */
const crypto = require('node:crypto');
const { addDays } = require('./lwstore');
const { SUM_COLS, kpi, freeOrders } = require('./simetrics');
const { AppError } = require('./services');
const DT = require('./daytags');
const BST = require('./branchstock');

const SCHEMA = `
CREATE TABLE IF NOT EXISTS si_alerts (
  alert_key TEXT PRIMARY KEY,                 -- sha1(rule | branch | subject)[:16]: stable across days
  rule TEXT NOT NULL, lw_branch TEXT, subject TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL, severity TEXT NOT NULL CHECK (severity IN ('High','Medium','Low')),
  period_from TEXT, period_to TEXT, baseline TEXT,
  title_en TEXT NOT NULL, title_ar TEXT,
  observed TEXT, expected TEXT, variance TEXT, facts TEXT, hypotheses TEXT, recommended TEXT, evidence TEXT, extra TEXT,
  first_detected_at TEXT NOT NULL,            -- start of the current run of nights it fired on
  detected_at TEXT NOT NULL,                  -- the last night it fired
  first_target TEXT NOT NULL, last_target TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS ix_sia_last ON si_alerts(last_target);
CREATE TABLE IF NOT EXISTS si_alert_triage (
  alert_key TEXT PRIMARY KEY, status TEXT NOT NULL CHECK (status IN ('open','investigating','resolved','dismissed')),
  note TEXT, by_user TEXT, at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS si_alert_log (     -- every follow-up change, never overwritten
  id INTEGER PRIMARY KEY, alert_key TEXT NOT NULL, status TEXT NOT NULL, note TEXT, by_user TEXT, at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS ix_sial_key ON si_alert_log(alert_key, id);
CREATE TABLE IF NOT EXISTS si_checks (       -- control-figure checks of the store (scripts/si-import-archive.js --golden)
  id INTEGER PRIMARY KEY, kind TEXT NOT NULL, at TEXT NOT NULL, ok INTEGER NOT NULL, diffs INTEGER NOT NULL, note TEXT
);
CREATE TABLE IF NOT EXISTS si_alert_runs (
  target_biz_date TEXT PRIMARY KEY, generated_at TEXT NOT NULL, method TEXT, backtest TEXT, total INTEGER NOT NULL
);`;
const ensure = (db) => { if (!db.isPostgres) db.exec(SCHEMA); };   // on Postgres the tables come from pg/schema.sql
const METHOD = 'Robust z-score (median/MAD) against the same weekday of the previous 8 weeks; minimum impact thresholds per rule; weekly and product rules against the previous 4 weeks.';
const SEV_ORDER = { High: 0, Medium: 1, Low: 2 };

// ───────────────────────── statistics ─────────────────────────
const median = (a) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
function pctile(a, p) {   // numpy's default (linear)
  const s = [...a].sort((x, y) => x - y), i = (s.length - 1) * p / 100, lo = Math.floor(i), hi = Math.ceil(i);
  return s[lo] + (s[hi] - s[lo]) * (i - lo);
}
function robust(x, base) {
  const b = base.filter((v) => v != null && Number.isFinite(v));
  if (!b.length) return null;
  const med = median(b), mad = median(b.map((v) => Math.abs(v - med)));
  const scale = 1.4826 * Math.max(mad, 0.05 * Math.abs(med), 1e-9);
  return { median: med, p10: pctile(b, 10), p90: pctile(b, 90), z: (x - med) / scale, n: b.length };
}
function sev(z, impact, hi, med) {
  const az = Math.abs(z);
  if (az >= 4 && impact >= hi) return 'High';
  if (az >= 3 && impact >= med) return 'Medium';
  return 'Low';
}
const r2 = (v) => (v == null ? null : Math.round(v * 100) / 100);
const r1 = (v) => (v == null ? null : Math.round(v * 10) / 10);
const sar = (v, d = 2) => Number(v).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
const qn = (v) => Number(v).toLocaleString('en-US', { maximumFractionDigits: 2 });
const keyOf = (rule, b, subject = '') => crypto.createHash('sha1').update(`${rule}|${b || ''}|${subject}`).digest('hex').slice(0, 16);

// ───────────────────────── the data, per run ─────────────────────────
/** Daily figures per branch for [from, to], derived like the dashboard (SAR, rates). */
function loadDaily(db, from, to) {
  const rows = db.prepare(`SELECT lw_branch, biz_date, ${SUM_COLS} FROM si_daily WHERE biz_date BETWEEN ? AND ? GROUP BY lw_branch, biz_date`).all(from, to);
  const m = new Map();
  for (const r of rows) {
    const k = kpi(r);
    const pay = k.pay_cash_h + k.pay_card_h + k.pay_online_h + k.pay_coupon_h;
    m.set(`${r.lw_branch}|${r.biz_date}`, { paid: k.paid_n, net: k.net_h / 100, gross: k.gross_h / 100, disc_ex: k.disc_ex_h / 100, discounted: k.discounted_n,
      disc_rate: k.disc_rate, cancel_n: k.cancel_n, cancel_v: k.cancel_h / 100, cancel_rate: k.cancel_rate, aov: k.aov_h == null ? null : k.aov_h / 100,
      refund_n: k.refund_records, refund_v: k.refunds_h / 100, zero: k.zero_n, cash_share: pay ? k.pay_cash_h / pay : null, pay_cash: k.pay_cash_h / 100, pay_card: k.pay_card_h / 100, pay_online: k.pay_online_h / 100 });
  }
  return m;
}
const ZERO_OK = new Set(['net', 'gross', 'paid', 'cancel_n', 'refund_n', 'disc_ex', 'discounted', 'cancel_v', 'refund_v', 'zero']);

/** Run the rules for business day D. ctx caches what several days share (the backtest runs 15 days). */
function evaluate(db, D, ctx = {}) {
  const out = [];
  const from = addDays(D, -70);
  if (!ctx.daily || ctx.from > from || ctx.to < D) { ctx.daily = loadDaily(db, addDays(D, -84), D); ctx.from = addDays(D, -84); ctx.to = D; }
  const daily = ctx.daily;
  const val = (b, day, col) => { const r = daily.get(`${b}|${day}`); if (!r) return ZERO_OK.has(col) ? 0 : null; return r[col]; };
  const branches = ctx.branches || (ctx.branches = db.prepare('SELECT lw_id, name_en, name_ar, ignored FROM lw_branches').all());
  const bInfo = new Map(branches.map((b) => [b.lw_id, b]));
  const bn = (id) => { const b = bInfo.get(id) || {}; return [String(b.name_en || id).trim(), String(b.name_ar || b.name_en || id).trim()]; };
  const ids = [...new Set([...daily.keys()].filter((k) => k.split('|')[1] <= D).map((k) => k.split('|')[0]))].filter((id) => !bInfo.get(id)?.ignored);
  const base = Array.from({ length: 8 }, (_, i) => addDays(D, -7 * (i + 1)));
  const dayPeriod = { from: D, to: D, baseline: `Same weekday, previous 8 weeks (${base[7]} … ${base[0]})` };
  const add = (a) => out.push({ ...a, alert_key: keyOf(a.rule, a.lw_branch, a.subject || '') });
  const ev = (b, filter = {}) => ({ branch: b, date: D, ...filter });
  // driver order-to-payment medians per branch-day (the processing proxy)
  const o2p = new Map();
  for (const r of db.prepare(`SELECT lw_branch, biz_date, o2p_min FROM lw_orders WHERE status='PAID' AND order_type_class='Driver-named' AND o2p_min IS NOT NULL AND biz_date IN (${[D, ...base].map(() => '?').join(',')})`).all(D, ...base)) {
    const k = `${r.lw_branch}|${r.biz_date}`; (o2p.get(k) || o2p.set(k, []).get(k)).push(r.o2p_min);
  }
  const o2pMed = (b, d) => { const a = o2p.get(`${b}|${d}`); if (!a) return null; const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };

  for (const b of ids) {
    const [en, ar] = bn(b);
    const trading = base.filter((d) => val(b, d, 'paid') > 0);
    if (trading.length < 5) continue;   // a new or irregular branch: not enough history
    // 1. dormant branch, no sales, sales drop
    const prior10 = Array.from({ length: 10 }, (_, k) => val(b, addDays(D, -(k + 1)), 'paid'));
    const zeros = prior10.filter((v) => v === 0).length;
    if (zeros >= 7) {
      const nToday = val(b, D, 'paid');
      if (nToday > 0) {
        const lastRegular = db.prepare('SELECT max(biz_date) d FROM si_daily WHERE lw_branch = ? AND paid_n >= 20 AND biz_date < ?').get(b, D).d;
        const chans = db.prepare("SELECT DISTINCT channel FROM lw_orders WHERE lw_branch = ? AND biz_date = ? AND status = 'PAID' ORDER BY channel").all(b, D).map((r) => r.channel);
        add({ rule: 'dormant_branch_activity', category: 'Data quality', lw_branch: b, severity: 'Medium', period: { from: D, to: D, baseline: `Last regular trading day ${lastRegular}` },
          title_en: `${en}: ${nToday} orders recorded on a branch with no regular trading since ${lastRegular}`, title_ar: `${ar}: ${nToday} طلبات مسجلة على فرع متوقف عن التشغيل المنتظم منذ ${lastRegular}`,
          observed: { value: nToday, unit: 'paid orders' }, expected: { value: 0, range: [0, 0], n_obs: null }, variance: { abs: nToday, pct: null, z: null },
          facts: [`${nToday} paid orders worth SAR ${sar(val(b, D, 'net'))} on ${D}.`, `Channels: ${chans.join(', ') || '—'}.`, `No paid orders on ${zeros} of the previous 10 days; last day with 20 or more orders: ${lastRegular}.`],
          evidence: ev(b), hypotheses: ['The branch is reopening (check for a recent rename in LazyWait).', 'A device still assigned to this branch is used for training or testing.', 'Orders meant for another branch were recorded here.'],
          recommended: ['Check which device created these orders (open the day’s orders).', 'Confirm the branch status; reassign or retire the device in LazyWait if it is not in use.'] });
      } else {
        const lastDay = db.prepare('SELECT max(biz_date) d FROM si_daily WHERE lw_branch = ? AND paid_n > 0 AND biz_date < ?').get(b, D).d;
        add({ rule: 'dormant_branch', category: 'Data quality', lw_branch: b, severity: 'Low', period: { from: lastDay, to: D, baseline: '—' },
          title_en: `${en}: no orders since ${lastDay}`, title_ar: `${ar}: لا توجد طلبات منذ ${lastDay}`,
          observed: { value: 0, unit: 'orders' }, expected: { value: null, range: null, n_obs: null }, variance: { abs: null, pct: null, z: null },
          facts: [`Last paid order on business day ${lastDay}; none in the following days up to ${D}.`], evidence: { branch: b },
          hypotheses: ['Branch closed or merged into another branch.', 'Branch record kept only for history.'], recommended: ['Confirm the branch status and its real name with management.'] });
      }
      continue;
    }
    let x = val(b, D, 'net'), r = robust(x, base.map((d) => val(b, d, 'net')));
    if (x === 0 && val(b, D, 'paid') === 0) {
      const last = db.prepare("SELECT max(local_ts) t FROM lw_orders WHERE lw_branch = ? AND status = 'PAID' AND biz_date <= ?").get(b, D).t;
      add({ rule: 'no_sales', category: 'Sales', lw_branch: b, severity: 'High', period: dayPeriod,
        title_en: `${en}: no sales recorded on ${D}`, title_ar: `${ar}: لا توجد مبيعات مسجلة في ${D}`,
        observed: { value: 0, unit: 'SAR' }, expected: { value: r2(r.median), range: [r2(r.p10), r2(r.p90)], n_obs: r.n }, variance: { abs: r2(-r.median), pct: -100, z: null },
        facts: [`0 paid orders in LazyWait for business day ${D}.`, `The branch traded on ${trading.length} of the previous 8 same weekdays (median SAR ${sar(r.median, 0)}).`, `Last paid order in LazyWait: ${last || '—'} (Riyadh time).`],
        evidence: ev(b), hypotheses: ['Branch closed (holiday, maintenance, staffing).', 'Till offline or orders not yet synced to LazyWait.', 'Orders recorded under another branch.'],
        recommended: ['Confirm the branch was open.', 'Check the till’s sync status in LazyWait.', 'Compare with other branches’ totals for orders recorded in the wrong place.'] });
    } else if (r && x < r.median) {
      const pct = r.median ? (x - r.median) / r.median * 100 : 0, drop = r.median - x;
      if (pct <= -25 && r.z <= -3 && drop >= 750) {
        const cb = channelBreakdown(db, b, D, base), hp = hoursProfile(db, b, D, base);
        const facts = [`Net sales SAR ${sar(x)} against a same-weekday median of SAR ${sar(r.median)} (${pct > 0 ? '+' : ''}${pct.toFixed(1)}%, robust z ${r.z.toFixed(1)}).`,
          `Paid orders ${val(b, D, 'paid')} against a median of ${Math.round(median(base.map((d) => val(b, d, 'paid'))))}.`];
        for (const c of cb.filter((c0) => c0.delta < 0).slice(0, 2)) facts.push(`Channel "${c.channel}": SAR ${sar(c.observed, 0)} against a median of SAR ${sar(c.baseline_median, 0)} (${c.delta > 0 ? '+' : ''}${sar(c.delta, 0)}).`);
        if (hp) facts.push(`First and last order ${hp.first_order}–${hp.last_order} (usual ${hp.usual_first}–${hp.usual_last}).`);
        add({ rule: 'net_sales', category: 'Sales', lw_branch: b, severity: sev(r.z, drop, 3000, 1000), period: dayPeriod,
          title_en: `${en}: sales ${Math.abs(pct).toFixed(0)}% below normal on ${D}`, title_ar: `${ar}: المبيعات أقل من المعتاد بنسبة ${Math.abs(pct).toFixed(0)}% في ${D}`,
          observed: { value: r2(x), unit: 'SAR' }, expected: { value: r2(r.median), range: [r2(r.p10), r2(r.p90)], n_obs: r.n }, variance: { abs: r2(x - r.median), pct: r1(pct), z: r2(r.z) },
          facts, extra: { channel_breakdown: cb }, evidence: ev(b),
          hypotheses: ['Shorter trading hours or a stoppage (see the first and last order times).', 'A delivery app or call-center routing paused for this branch (see the channel figures).', 'A local change in demand (weather, an event, a competitor’s offer).'],
          recommended: ['Look first at the channel with the largest shortfall.', 'Confirm opening hours and any downtime with the branch manager.', 'Check whether orders were recorded under another branch.'] });
      }
    }
    // 2. discount spike
    x = val(b, D, 'disc_rate');
    r = x == null ? null : robust(x, base.map((d) => val(b, d, 'disc_rate')));
    const dv = val(b, D, 'disc_ex') * 1.15;
    if (r && x - r.median >= 0.03 && r.z >= 3 && dv >= 100) {
      add({ rule: 'discount_rate', category: 'Discounts', lw_branch: b, severity: sev(r.z, dv, 600, 200), period: dayPeriod,
        title_en: `${en}: discount rate ${(x * 100).toFixed(1)}% (usual ${(r.median * 100).toFixed(1)}%)`, title_ar: `${ar}: نسبة الخصم ${(x * 100).toFixed(1)}% (المعتاد ${(r.median * 100).toFixed(1)}%)`,
        observed: { value: r2(x * 100), unit: '% of gross' }, expected: { value: r2(r.median * 100), range: [r2(r.p10 * 100), r2(r.p90 * 100)], n_obs: r.n }, variance: { abs: r2((x - r.median) * 100), pct: null, z: r2(r.z) },
        facts: [`Discounts SAR ${sar(dv)} including VAT on ${val(b, D, 'discounted')} orders; gross sales SAR ${sar(val(b, D, 'gross'))}.`],
        evidence: ev(b), hypotheses: ['A promotion or compensation code used more than usual.', 'Offers funded by a delivery app on this day.', 'Manual discounts at the till.'],
        recommended: ['Open the day’s orders and look at the discounted ones by channel.', 'Confirm whether a campaign was planned.'] });
    }
    // 3. cancellations
    x = val(b, D, 'cancel_rate');
    const cn = val(b, D, 'cancel_n');
    r = x == null ? null : robust(x, base.map((d) => val(b, d, 'cancel_rate')));
    if (r && cn >= 5 && r.z >= 3 && x >= 2 * Math.max(r.median, 0.005)) {
      add({ rule: 'cancel_rate', category: 'Cancellations', lw_branch: b, severity: sev(r.z, val(b, D, 'cancel_v'), 800, 200), period: dayPeriod,
        title_en: `${en}: ${cn} cancelled orders (${(x * 100).toFixed(1)}%)`, title_ar: `${ar}: ${cn} طلبات ملغاة (${(x * 100).toFixed(1)}%)`,
        observed: { value: r2(x * 100), unit: '% of orders' }, expected: { value: r2(r.median * 100), range: [r2(r.p10 * 100), r2(r.p90 * 100)], n_obs: r.n }, variance: { abs: r2((x - r.median) * 100), pct: null, z: r2(r.z) },
        facts: [`${cn} voided orders worth SAR ${sar(val(b, D, 'cancel_v'))}; ${val(b, D, 'paid')} paid orders.`],
        evidence: ev(b, { status: 'CANCELLED' }), hypotheses: ['Orders entered twice and voided.', 'Customers cancelling because of waiting time.', 'Call-center orders not collected.'],
        recommended: ['Open the voided orders and group them by channel.', 'Check whether replacements were entered minutes later (duplicates).'] });
    }
    // 4. average order value
    x = val(b, D, 'aov');
    const po = val(b, D, 'paid');
    r = x == null ? null : robust(x, base.map((d) => val(b, d, 'aov')));
    if (r && po >= 30 && Math.abs(r.z) >= 3 && Math.abs(x - r.median) / r.median >= 0.15) {
      const pct = (x - r.median) / r.median * 100;
      add({ rule: 'aov', category: 'Average order value', lw_branch: b, severity: sev(r.z, Math.abs(x - r.median) * po, 1500, 500), period: dayPeriod,
        title_en: `${en}: average order value ${pct > 0 ? '+' : ''}${Math.round(pct)}% against normal`, title_ar: `${ar}: متوسط قيمة الطلب ${pct > 0 ? '+' : ''}${Math.round(pct)}% عن المعتاد`,
        observed: { value: r2(x), unit: 'SAR per order' }, expected: { value: r2(r.median), range: [r2(r.p10), r2(r.p90)], n_obs: r.n }, variance: { abs: r2(x - r.median), pct: r1(pct), z: r2(r.z) },
        facts: [`Gross sales SAR ${sar(val(b, D, 'gross'))} over ${po} paid orders.`], evidence: ev(b, { status: 'PAID' }),
        hypotheses: ['A change in what was ordered (family meals or single items).', 'Large group or catering orders.', 'A price change or the effect of discounts.'],
        recommended: ['Compare the day’s products (Products).', 'Look at the largest orders of the day.'] });
    }
    // 5. refunds
    const rn = val(b, D, 'refund_n'), rv = -val(b, D, 'refund_v');
    r = robust(rn, base.map((d) => val(b, d, 'refund_n')));
    if (r && rn >= 3 && rn - r.median >= 3 && r.z >= 3) {
      add({ rule: 'refund_n', category: 'Refunds', lw_branch: b, severity: sev(r.z, rv, 500, 150), period: dayPeriod,
        title_en: `${en}: ${rn} refunds (usual ${Math.round(r.median)})`, title_ar: `${ar}: ${rn} عمليات استرجاع (المعتاد ${Math.round(r.median)})`,
        observed: { value: rn, unit: 'refunds' }, expected: { value: r2(r.median), range: [r2(r.p10), r2(r.p90)], n_obs: r.n }, variance: { abs: r2(rn - r.median), pct: null, z: r2(r.z) },
        facts: [`Refunded value SAR ${sar(rv)}.`], evidence: ev(b, { status: 'REFUND' }),
        hypotheses: ['Quality complaints about one batch or product.', 'Order-entry corrections processed as refunds.'],
        recommended: ['Look for a common product among the refunded orders.'] });
    }
    // 6. cash share
    x = val(b, D, 'cash_share');
    r = x == null ? null : robust(x, base.map((d) => val(b, d, 'cash_share')));
    if (r && Math.abs(x - r.median) >= 0.15 && Math.abs(r.z) >= 3 && val(b, D, 'paid') >= 30) {
      add({ rule: 'cash_share', category: 'Payments', lw_branch: b, severity: Math.abs(r.z) >= 4 ? 'Medium' : 'Low', period: dayPeriod,
        title_en: `${en}: cash share ${Math.round(x * 100)}% (usual ${Math.round(r.median * 100)}%)`, title_ar: `${ar}: حصة النقد ${Math.round(x * 100)}% (المعتاد ${Math.round(r.median * 100)}%)`,
        observed: { value: r1(x * 100), unit: '% of payments' }, expected: { value: r1(r.median * 100), range: [r1(r.p10 * 100), r1(r.p90 * 100)], n_obs: r.n }, variance: { abs: r1((x - r.median) * 100), pct: null, z: r2(r.z) },
        facts: [`Cash SAR ${sar(val(b, D, 'pay_cash'))}; card or terminal SAR ${sar(val(b, D, 'pay_card'))}; online SAR ${sar(val(b, D, 'pay_online'))}.`],
        evidence: ev(b), hypotheses: ['Card terminal unavailable, so customers paid cash.', 'Fewer delivery-app orders (fewer online payments).', 'Payment method recorded wrongly at the till.'],
        recommended: ['Check the terminal and the day’s till closing.', 'Compare with the till closing totals (Payments).'] });
    }
    // 7. driver order-to-payment time (a proxy: LazyWait has no ready or delivered time)
    x = o2pMed(b, D);
    const dn = (o2p.get(`${b}|${D}`) || []).length;
    r = x == null ? null : robust(x, base.map((d) => o2pMed(b, d)));
    if (r && dn >= 10 && r.z >= 3 && x >= 1.3 * r.median) {
      add({ rule: 'o2p_driver', category: 'Order processing (proxy)', lw_branch: b, severity: r.z >= 4 ? 'Medium' : 'Low', period: dayPeriod,
        title_en: `${en}: driver orders took ${Math.round(x)} min from order to payment (usual ${Math.round(r.median)})`, title_ar: `${ar}: طلبات المندوبين استغرقت ${Math.round(x)} دقيقة من الطلب إلى الدفع (المعتاد ${Math.round(r.median)})`,
        observed: { value: r1(x), unit: 'minutes (median)' }, expected: { value: r1(r.median), range: [r1(r.p10), r1(r.p90)], n_obs: r.n }, variance: { abs: r1(x - r.median), pct: r1((x - r.median) / r.median * 100), z: r2(r.z) },
        facts: [`${dn} driver-named orders with a payment time; median minutes from order to payment.`, 'This is a stand-in: LazyWait records no kitchen-ready or delivered time.'],
        evidence: ev(b), hypotheses: ['Kitchen backlog at peak hours.', 'Fewer drivers on shift.', 'Payments settled later than delivery (a change in routine).'],
        recommended: ['Check the busy hours (Orders, weekday and hour).', 'Confirm the driver rota for the day.'] });
    }
  }

  // 8. drivers, by exact name: volume against their own recent days; names new to a branch this week
  const last28 = Array.from({ length: 28 }, (_, k) => addDays(D, -(k + 1)));
  const dd = db.prepare(`SELECT driver_name, lw_branch, biz_date, count(*) n FROM lw_orders WHERE status='PAID' AND order_type_class='Driver-named' AND biz_date BETWEEN ? AND ?
                         GROUP BY driver_name, lw_branch, biz_date`).all(last28[27], D);
  const byDrv = new Map();
  for (const r of dd) { const k = `${r.driver_name}\u0000${r.lw_branch}`; (byDrv.get(k) || byDrv.set(k, new Map()).get(k)).set(r.biz_date, r.n); }
  for (const [k, days] of byDrv) {
    const [name, b] = k.split('\u0000');
    if (bInfo.get(b)?.ignored) continue;
    const [en, ar] = bn(b);
    const today = days.get(D) || 0, hist = last28.map((d) => days.get(d) || 0).filter((v) => v > 0);
    if (today >= 15 && hist.length >= 8 && today >= 2.5 * median(hist)) {
      const m = median(hist);
      add({ rule: 'driver_orders', subject: name, category: 'Drivers', lw_branch: b, severity: 'Low', period: { from: D, to: D, baseline: 'Active days in the previous 28 days' },
        title_en: `Driver "${name}" at ${en}: ${today} orders (usual ${Math.round(m)})`, title_ar: `المندوب "${name}" في ${ar}: ${today} طلب (المعتاد ${Math.round(m)})`,
        observed: { value: today, unit: 'orders' }, expected: { value: m, range: [pctile(hist, 10), pctile(hist, 90)], n_obs: hist.length }, variance: { abs: r1(today - m), pct: r1((today / m - 1) * 100), z: null },
        facts: [`Exact order-type name "${name}" (not merged with similar names).`], extra: { driver_name: name }, evidence: ev(b, { driver: name }),
        hypotheses: ['Other drivers absent, so the load fell on one driver.', 'Orders given this name by default at the till.'],
        recommended: ['Confirm the driver rota.', 'Check that orders carry the right driver name.'] });
    }
  }
  const fresh = db.prepare(`SELECT driver_name, lw_branch, min(biz_date) fs, count(*) n FROM lw_orders WHERE status='PAID' AND order_type_class='Driver-named' AND biz_date <= ?
                            GROUP BY driver_name, lw_branch HAVING min(biz_date) >= ? AND count(*) >= 3`).all(D, addDays(D, -6));
  const newNames = new Map();
  for (const r of fresh) if (!bInfo.get(r.lw_branch)?.ignored) (newNames.get(r.lw_branch) || newNames.set(r.lw_branch, []).get(r.lw_branch)).push(r);
  for (const [b, items] of newNames) {
    const [en, ar] = bn(b);
    items.sort((x, y) => x.fs.localeCompare(y.fs));
    add({ rule: 'new_driver_names', category: 'Drivers', lw_branch: b, severity: 'Low', period: { from: items[0].fs, to: D, baseline: 'All history of this branch' },
      title_en: `${en}: ${items.length} new driver name(s) this week`, title_ar: `${ar}: ${items.length} اسم مندوب جديد هذا الأسبوع`,
      observed: { value: items.length, unit: 'new names' }, expected: { value: 0, range: [0, 0], n_obs: null }, variance: { abs: items.length, pct: null, z: null },
      facts: [...items.map((x) => `Order type "${x.driver_name}" first appears at this branch on ${x.fs} (${x.n} paid orders since).`), 'Names are compared as exact text; similar names are listed separately, never merged.'],
      extra: { driver_names: items.map((x) => x.driver_name) }, evidence: { branch: b },
      hypotheses: ['A new driver hired or moved from another branch.', 'An existing driver entered with a different spelling or spacing.'],
      recommended: ['Confirm with the branch who each name refers to.', 'If a name repeats an existing driver, use one spelling in LazyWait.'] });
  }

  // 9. weekly decline: the last 7 business days against the 4 weeks before
  const wFrom = addDays(D, -6);
  const prev = [1, 2, 3, 4].map((k) => [addDays(wFrom, -7 * k), addDays(D, -7 * k)]);
  const wk = (b, a, z) => { let s = 0; for (let d = a; d <= z; d = addDays(d, 1)) s += val(b, d, 'net'); return s; };
  for (const b of ids) {
    if ([0, 1, 2].reduce((s, k) => s + val(b, addDays(D, -k), 'paid'), 0) === 0) continue;   // dormant: reported above
    const cur = wk(b, wFrom, D), bs = prev.map(([a, z]) => wk(b, a, z));
    if (Math.min(...bs) <= 0) continue;
    const m = bs.reduce((s, v) => s + v, 0) / 4, pct = (cur - m) / m * 100;
    if (pct <= -20 && m - cur >= 5000 && cur < Math.min(...bs)) {
      const [en, ar] = bn(b);
      add({ rule: 'weekly_net_sales', category: 'Sales', lw_branch: b, severity: pct <= -35 ? 'High' : 'Medium', period: { from: wFrom, to: D, baseline: 'Previous 4 weeks (same 7-day windows)' },
        title_en: `${en}: last 7 days ${Math.abs(pct).toFixed(0)}% below the previous 4-week average`, title_ar: `${ar}: آخر 7 أيام أقل بنسبة ${Math.abs(pct).toFixed(0)}% من متوسط الأسابيع الأربعة السابقة`,
        observed: { value: r2(cur), unit: 'SAR' }, expected: { value: r2(m), range: [r2(Math.min(...bs)), r2(Math.max(...bs))], n_obs: 4 }, variance: { abs: r2(cur - m), pct: r1(pct), z: null },
        facts: [`Weekly net sales of the previous 4 weeks: ${bs.map((v) => `SAR ${sar(v, 0)}`).join(', ')}.`, 'This week is below every one of the previous 4 weeks.'],
        evidence: { branch: b, from: wFrom, to: D }, hypotheses: ['A lasting change in demand around the branch.', 'A lost channel (a delivery app’s ranking or availability).', 'An operational problem over several days.'],
        recommended: ['Open the branch’s detail for its channels and products.', 'Compare with nearby branches.'] });
    }
  }

  // 10. products (menu lines from the night pass): last 7 days against the 4 weeks before; one alert per branch
  const pr = db.prepare(`SELECT o.lw_branch, coalesce(i.menu_item_id, i.name) item, max(i.name) name, o.biz_date, sum(i.quantity_m) q FROM lw_order_items i JOIN lw_orders o ON o.order_ref = i.order_ref
      WHERE o.status='PAID' AND i.is_refunded = 0 AND o.biz_date BETWEEN ? AND ? GROUP BY o.lw_branch, item, o.biz_date`).all(prev[3][0], D);
  if (pr.length) {
    // only weeks fully covered by menu lines count (missing detail is not a drop)
    const covered = new Map(db.prepare(`SELECT lw_branch, biz_date, sum(detail_at IS NOT NULL) * 1.0 / count(*) c FROM lw_orders WHERE status='PAID' AND biz_date BETWEEN ? AND ? GROUP BY lw_branch, biz_date`).all(prev[3][0], D).map((r) => [`${r.lw_branch}|${r.biz_date}`, r.c]));
    const g = new Map();
    for (const r of pr) { const k = `${r.lw_branch}\u0000${r.item}`; const x = g.get(k) || g.set(k, { name: r.name, days: new Map() }).get(k); x.days.set(r.biz_date, r.q / 1000); }
    const byB = new Map();
    for (const [k, x] of g) {
      const [b] = k.split('\u0000');
      if (bInfo.get(b)?.ignored) continue;
      const full = (a, z) => { for (let d = a; d <= z; d = addDays(d, 1)) if ((covered.get(`${b}|${d}`) ?? 1) < 0.99) return false; return true; };
      if (!full(prev[3][0], D)) continue;
      const sum = (a, z) => { let s = 0; for (let d = a; d <= z; d = addDays(d, 1)) s += x.days.get(d) || 0; return s; };
      const cur = sum(wFrom, D), bs = prev.map(([a, z]) => sum(a, z)), m = bs.reduce((s, v) => s + v, 0) / 4;
      if (m >= 60 && Math.min(...bs) > 0 && cur <= 0.3 * m) (byB.get(b) || byB.set(b, []).get(b)).push(['drop', x.name, cur, m, bs]);
      else if (m >= 60 && cur >= 3 * m) (byB.get(b) || byB.set(b, []).get(b)).push(['rise', x.name, cur, m, bs]);
    }
    for (const [b, items] of byB) {
      const [en, ar] = bn(b);
      items.sort((x, y) => x[2] / x[3] - y[2] / y[3]);
      add({ rule: 'product_patterns', category: 'Products', lw_branch: b, severity: items.some((x) => x[0] === 'drop' && x[2] === 0) ? 'Medium' : 'Low', period: { from: wFrom, to: D, baseline: 'Previous 4 weeks (same 7-day windows)' },
        title_en: `${en}: unusual weekly sales for ${items.length} product(s)`, title_ar: `${ar}: مبيعات أسبوعية غير معتادة لعدد ${items.length} منتج`,
        observed: { value: items.length, unit: 'products' }, expected: { value: 0, range: [0, 0], n_obs: 4 }, variance: { abs: items.length, pct: null, z: null }, extra: { products: items.map((x) => x[1]) },
        facts: items.slice(0, 6).map(([kind, nm, cur, mm, bs]) => `"${nm}": ${Math.round(cur)} units in the last 7 days against an average of ${Math.round(mm)} (${kind}); weekly units before: ${bs.map((v) => Math.round(v)).join(', ')}.`),
        evidence: { branch: b, from: wFrom, to: D }, hypotheses: ['Item unavailable or out of stock (drops).', 'Item hidden or changed on delivery apps.', 'A promotion, or customers switching from another item (rises).'],
        recommended: ['Check the listed items at the branch and on delivery apps.', 'Compare with the same items at other branches.'] });
    }
  }

  // 11. till closing differences: last 7 business days against the branch's previous 8 weeks (no user names in the facts)
  const cl = db.prepare('SELECT lw_branch, business_date, closed_at, difference_h FROM lw_closings WHERE business_date BETWEEN ? AND ? AND difference_h IS NOT NULL').all(addDays(wFrom, -56), D);
  const clB = new Map();
  for (const r of cl) (clB.get(r.lw_branch) || clB.set(r.lw_branch, []).get(r.lw_branch)).push({ ...r, loss: r.difference_h / 100 });
  for (const [b, rows] of clB) {
    if (bInfo.get(b)?.ignored) continue;
    const cur = rows.filter((r) => r.business_date >= wFrom);
    if (!cur.length) continue;
    const curAbs = cur.reduce((s, r) => s + Math.abs(r.loss), 0);
    const weeks = [1, 2, 3, 4, 5, 6, 7, 8].map((k) => rows.filter((r) => r.business_date >= addDays(wFrom, -7 * k) && r.business_date <= addDays(D, -7 * k)).reduce((s, r) => s + Math.abs(r.loss), 0));
    const bm = median(weeks), big = cur.filter((r) => Math.abs(r.loss) >= 500);
    if (curAbs >= Math.max(300, 3 * bm) || big.length) {
      const [en, ar] = bn(b);
      const worst = cur.reduce((w, r) => (Math.abs(r.loss) > Math.abs(w.loss) ? r : w));
      const short = -cur.filter((r) => r.loss < 0).reduce((s, r) => s + r.loss, 0), over = cur.filter((r) => r.loss > 0).reduce((s, r) => s + r.loss, 0);
      add({ rule: 'closing_differences', category: 'Cash closing', lw_branch: b, severity: big.length || curAbs >= Math.max(600, 5 * bm) ? 'Medium' : 'Low', period: { from: wFrom, to: D, baseline: 'Same branch, previous 8 weeks' },
        title_en: `${en}: till closing differences SAR ${sar(curAbs, 0)} in 7 days (usual ${sar(bm, 0)})`, title_ar: `${ar}: فروقات إغلاق الكاشير ${sar(curAbs, 0)} ر.س خلال 7 أيام (المعتاد ${sar(bm, 0)})`,
        observed: { value: r2(curAbs), unit: 'SAR (sum of absolute differences)' }, expected: { value: r2(bm), range: [r2(Math.min(...weeks)), r2(Math.max(...weeks))], n_obs: 8 }, variance: { abs: r2(curAbs - bm), pct: null, z: null },
        facts: [`${cur.filter((r) => r.loss !== 0).length} of ${cur.length} closings had a difference: shortages SAR ${sar(short)}, overages SAR ${sar(over)}.`,
          `Largest: SAR ${sar(worst.loss)} on business day ${worst.business_date} (see Payments, till closings).`, `Weekly absolute differences in the previous 8 weeks (SAR): ${weeks.map((w) => sar(w, 0)).join(', ')}.`],
        evidence: { branch: b, closings_from: wFrom, to: D }, hypotheses: ['Counting or recording errors at closing.', 'Payments recorded under the wrong method.', 'Change given incorrectly.'],
        recommended: ['Reconcile the closings against their orders and payment methods (Payments).', 'Do not draw conclusions about any person from these figures alone.'] });
    }
  }
  // 12. free orders (paid with a total of zero): the day against the same weekday of the previous 8 weeks
  const freeVal = new Map();
  for (const o of freeOrders(db, D, D)) freeVal.set(o.lw_branch, (freeVal.get(o.lw_branch) || 0) + o.disc_incl_h / 100);
  for (const b of ids) {
    if (base.filter((d) => val(b, d, 'paid') > 0).length < 5) continue;
    const zn = val(b, D, 'zero'), zv = freeVal.get(b) || 0;
    const r = robust(zn, base.map((d) => val(b, d, 'zero')));
    if (r && zn >= 3 && zv >= 100 && zn - r.median >= 3 && r.z >= 3) {
      const [en, ar] = bn(b);
      add({ rule: 'free_orders', category: 'Losses', lw_branch: b, severity: sev(r.z, zv, 600, 200), period: dayPeriod,
        title_en: `${en}: ${zn} zero-total orders, menu value SAR ${sar(zv, 0)} (usual ${Math.round(r.median)})`, title_ar: `${ar}: ${zn} طلبات بقيمة صفر، قيمتها في القائمة ${sar(zv, 0)} ريال (المعتاد ${Math.round(r.median)})`,
        observed: { value: zn, unit: 'zero-total orders' }, expected: { value: r2(r.median), range: [r2(r.p10), r2(r.p90)], n_obs: r.n }, variance: { abs: r2(zn - r.median), pct: null, z: r2(r.z) },
        facts: [`${zn} paid orders had a total of zero after discounts; their menu value was SAR ${sar(zv)} with VAT.`, `${val(b, D, 'paid')} paid orders at the branch that day.`], evidence: ev(b, { free: 1 }),
        hypotheses: ['Staff meals or management orders rung up at 100% discount.', 'Customer compensation after complaints.', 'A promotion that makes an order free.'],
        recommended: ['Open Losses and read the list of zero-total orders for the day.', 'Ask the branch which discount each one used and who approved it.'] });
    }
  }

  // 13. one user stands out: most of a branch's voided, refunded and free orders of the day are on one user who rang up a much
  //     smaller share of its orders. The alert never names the user; Losses (CFO and administrator) shows the names.
  const lu = db.prepare(`SELECT lw_branch, cashier, count(*) n, sum(status='CANCELLED') c, sum(status IN ('REFUND','VOID_REVERSAL')) r, sum(status='PAID' AND total_h = 0) z
      FROM lw_orders WHERE cashier IS NOT NULL AND status <> 'UNPAID' AND biz_date = ? GROUP BY lw_branch, cashier`).all(D);
  const luB = new Map();
  for (const r of lu) (luB.get(r.lw_branch) || luB.set(r.lw_branch, []).get(r.lw_branch)).push({ ...r, loss: r.c + r.r + r.z });
  // the branch's totals count every order of the day, also the ones with no user name, so the shares are of the whole branch
  const luT = new Map(db.prepare(`SELECT lw_branch, count(*) n, sum(status IN ('CANCELLED','REFUND','VOID_REVERSAL') OR (status='PAID' AND total_h = 0)) loss
      FROM lw_orders WHERE status <> 'UNPAID' AND biz_date = ? GROUP BY lw_branch`).all(D).map((r) => [r.lw_branch, r]));
  for (const [b, users] of luB) {
    if (bInfo.get(b)?.ignored || users.length < 2) continue;
    const T = Number(luT.get(b)?.n || 0), L = Number(luT.get(b)?.loss || 0);
    const u = users.reduce((w, x) => (x.loss > w.loss ? x : w));
    const lossShare = L ? u.loss / L : 0, orderShare = T ? u.n / T : 0;
    if (u.loss >= 5 && lossShare >= 0.6 && lossShare >= 2 * orderShare) {
      const [en, ar] = bn(b);
      add({ rule: 'loss_user', category: 'Losses', lw_branch: b, severity: u.loss >= 10 && lossShare >= 0.75 ? 'Medium' : 'Low', period: { from: D, to: D, baseline: 'The same user’s share of the branch’s orders that day' },
        title_en: `${en}: ${u.loss} of ${L} cancelled, refunded and zero-total orders were on one user`, title_ar: `${ar}: ${u.loss} من ${L} طلبات ملغاة ومرتجعة وبقيمة صفر على مستخدم واحد`,
        observed: { value: r1(lossShare * 100), unit: '% of the branch’s cancelled, refunded and zero-total orders' }, expected: { value: r1(orderShare * 100) }, variance: { abs: r1((lossShare - orderShare) * 100), pct: null, z: null },
        facts: [`One user had ${u.loss} of the branch’s ${L} cancelled, refunded and zero-total orders (${u.c} cancelled, ${u.r} refunded, ${u.z} zero-total).`, `The same user rang up ${u.n} of the branch’s ${T} orders that day (${r1(orderShare * 100)}%).`, `${users.length} users had orders at the branch that day.`],
        evidence: ev(b), hypotheses: ['A shift leader or manager who processes every cancellation and refund for the branch.', 'One till that takes the delivery-app or call-center orders, which are cancelled more often.', 'Training or order-entry mistakes.'],
        recommended: ['Open Losses for the day: it shows the users and the orders.', 'Do not draw conclusions about any person from these figures alone.'] });
    }
  }


  // 14. a branch used clearly more stock than its sales explain (portions sold × menu recipes) between its last two counts.
  //     Our own counts, receipts and recipes; the till gives only what was sold. Judged only when nearly all portions sold have a recipe.
  const useOf = ctx.use || (ctx.use = new Map());
  const ours = ctx.ours || (ctx.ours = db.prepare('SELECT branch_id, MIN(lw_id) AS lw_id FROM lw_branches WHERE branch_id IS NOT NULL AND ignored=0 GROUP BY branch_id').all());
  for (const o of ours) {
    const pair = BST.useLatest(db, o.branch_id, D);
    if (!pair) continue;
    const k = `${pair.open.id}|${pair.close.id}`;
    if (!useOf.has(k)) useOf.set(k, BST.useBetween(db, o.branch_id, pair.open, pair.close));
    const u = useOf.get(k);
    if (!u.judged) continue;
    const over = u.lines.filter((l) => l.gap_value_h > 0).sort((x, y) => y.gap_value_h - x.gap_value_h);
    const pctOf = (l) => (l.expected ? (l.gap / l.expected) * 100 : 100);
    const big = over.filter((l) => l.gap_value_h >= 30000 && pctOf(l) >= 25);
    const whole = u.gap_pct >= 10 && u.gap_h >= 30000;
    if (!whole && !big.length) continue;
    const gapH = whole ? u.gap_h : big.reduce((a, l) => a + l.gap_value_h, 0);
    const expH = whole ? u.expected_h : big.reduce((a, l) => a + l.expected * l.unit_cost_h, 0);   // the figures are of the whole branch, or of those items only
    const [en, ar] = bn(o.lw_id);
    add({ rule: 'stock_use', category: 'Stock use', lw_branch: o.lw_id, severity: gapH >= 200000 ? 'High' : gapH >= 80000 ? 'Medium' : 'Low', period: { from: u.from, to: u.to, baseline: 'Portions sold × the menu recipes' },
      title_en: whole ? `${en}: stock used ${r1(u.gap_pct)}% above what the sales explain (SAR ${sar(gapH / 100, 0)})` : `${en}: ${big.length} item(s) used well above what the sales explain (SAR ${sar(gapH / 100, 0)})`,
      title_ar: whole ? `${ar}: استهلاك المخزون أعلى بنسبة ${r1(u.gap_pct)}% مما تفسره المبيعات (${sar(gapH / 100, 0)} ريال)` : `${ar}: أصناف استُهلكت بأكثر بكثير مما تفسره المبيعات: ${big.length} (${sar(gapH / 100, 0)} ريال)`,
      observed: { value: r2((expH + gapH) / 100), unit: 'SAR of stock used' }, expected: { value: r2(expH / 100) }, variance: { abs: r2(gapH / 100), pct: expH ? r1((gapH / expH) * 100) : null, z: null },
      facts: [`Between the counts of ${u.from} and ${u.to}, ${qn(u.portions)} portions were sold; ${u.cover_pct}% of them have a menu recipe.`,
        ...(whole ? over : big).slice(0, 5).map((l) => `${l.item_code} ${l.item_name}: used ${qn(l.used)}, expected ${qn(l.expected)}, SAR ${sar(l.gap_value_h / 100, 0)} above.`)],
      evidence: ev(o.lw_id, { from: u.from, to: u.to }), hypotheses: ['A wrong count, or a delivery or transfer that was not recorded.', 'Waste that was not recorded.', 'Portions larger than the recipe, or a recipe that is out of date.', 'Stock taken without a sale.'],
      recommended: ['Open Branch Stock, Branch usage for the branch and look at the items with the largest difference.', 'Count those items again before drawing conclusions.'] });
  }

  // Sales day tags (src/daytags.js): a day known to be different is said so in the facts, and a sales, average-order or (for an offer)
  // discount alert of that day is one level less severe. Comparison days that were tagged are named too. Nothing is hidden.
  if (!ctx.tags || ctx.tagsFrom > base[7] || ctx.tagsTo < D) { ctx.tags = DT.between(db, ctx.from, ctx.to); ctx.tagsFrom = ctx.from; ctx.tagsTo = ctx.to; }
  const tagsOf = (b, day) => ctx.tags.filter((t) => t.day === day && (!t.branch || t.branch === b));
  const DOWN = { High: 'Medium', Medium: 'Low' };
  for (const a of ctx.tags.length ? out : []) {
    if (!a.lw_branch || a.period.from !== D || a.period.to !== D) continue;
    const today = tagsOf(a.lw_branch, D), facts = [...(a.facts || [])];
    const eases = ['net_sales', 'aov'].includes(a.rule) ? today : a.rule === 'discount_rate' ? today.filter((t) => t.kind === 'OFFER') : [];
    if (today.length) { facts.push(`Tagged day: ${DT.say(today)}.`); a.extra = { ...(a.extra || {}), day_tags: today.map((t) => ({ kind: t.kind, name: t.name, branch: t.branch })) }; }
    if (eases.length && DOWN[a.severity]) { facts.push(`Severity lowered from ${a.severity} to ${DOWN[a.severity]} because the day is tagged.`); a.severity = DOWN[a.severity]; }
    if (['net_sales', 'aov', 'discount_rate', 'no_sales'].includes(a.rule)) {
      const tb = base.filter((d) => tagsOf(a.lw_branch, d).length);
      if (tb.length) facts.push(`${tb.length} of the 8 comparison days were tagged (${tb.join(', ')}), so the usual level may be off.`);
    }
    a.facts = facts;
  }
  const nm = (a) => bn(a.lw_branch)[0];
  return out.sort((a, b) => SEV_ORDER[a.severity] - SEV_ORDER[b.severity] || a.category.localeCompare(b.category) || nm(a).localeCompare(nm(b)));
}
function channelBreakdown(db, b, D, base) {
  const rows = db.prepare(`SELECT biz_date, channel, sum(total_h) v FROM lw_orders WHERE lw_branch = ? AND status='PAID' AND biz_date IN (${[D, ...base].map(() => '?').join(',')}) GROUP BY biz_date, channel`).all(b, D, ...base);
  const m = new Map(rows.map((r) => [`${r.biz_date}|${r.channel}`, r.v / 100]));
  return [...new Set(rows.map((r) => r.channel))].sort().map((c) => {
    const x = m.get(`${D}|${c}`) || 0, med = median(base.map((d) => m.get(`${d}|${c}`) || 0));
    return { channel: c, observed: r2(x), baseline_median: r2(med), delta: r2(x - med) };
  }).sort((a, z) => a.delta - z.delta);
}
function hoursProfile(db, b, D, base) {
  const cut = db.prepare('SELECT cutoff_hour FROM lw_branches WHERE lw_id = ?').get(b)?.cutoff_hour ?? 4;
  const rank = (hm) => ((Number(hm.slice(0, 2)) - cut + 24) % 24) * 60 + Number(hm.slice(3, 5));
  const fl = (d) => { const t = db.prepare("SELECT substr(local_ts,12,5) t FROM lw_orders WHERE lw_branch = ? AND biz_date = ? AND status='PAID'").all(b, d).map((r) => r.t).sort((x, y) => rank(x) - rank(y)); return t.length ? [t[0], t[t.length - 1]] : null; };
  const today = fl(D), per = base.map(fl).filter(Boolean);
  if (!today || !per.length) return null;
  const f = per.map((p) => p[0]).sort((x, y) => rank(x) - rank(y)), l = per.map((p) => p[1]).sort((x, y) => rank(x) - rank(y));
  return { first_order: today[0], last_order: today[1], usual_first: f[f.length >> 1], usual_last: l[l.length >> 1] };
}

/** The night job: run the rules for D, save them with their follow-up kept, and a 14-day backtest of how many a day raises. */
function run(db, D, { nowIso = new Date().toISOString(), backtest = true } = {}) {
  ensure(db);
  const ctx = {};
  const bt = [];
  if (backtest) {
    ctx.daily = loadDaily(db, addDays(D, -14 - 84), D); ctx.from = addDays(D, -14 - 84); ctx.to = D;
    for (let k = 14; k >= 1; k--) {
      const dk = addDays(D, -k), al = evaluate(db, dk, ctx);
      bt.push({ date: dk, total: al.length, High: al.filter((a) => a.severity === 'High').length, Medium: al.filter((a) => a.severity === 'Medium').length, Low: al.filter((a) => a.severity === 'Low').length });
    }
  }
  const alerts = evaluate(db, D, ctx);
  const prevTarget = db.prepare('SELECT max(target_biz_date) d FROM si_alert_runs WHERE target_biz_date < ?').get(D).d;
  const get = db.prepare('SELECT first_detected_at, first_target, last_target FROM si_alerts WHERE alert_key = ?');
  const up = db.prepare(`INSERT INTO si_alerts (alert_key, rule, lw_branch, subject, category, severity, period_from, period_to, baseline, title_en, title_ar, observed, expected, variance, facts, hypotheses, recommended, evidence, extra,
      first_detected_at, detected_at, first_target, last_target) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
    ON CONFLICT(alert_key) DO UPDATE SET severity=excluded.severity, period_from=excluded.period_from, period_to=excluded.period_to, baseline=excluded.baseline, title_en=excluded.title_en, title_ar=excluded.title_ar,
      observed=excluded.observed, expected=excluded.expected, variance=excluded.variance, facts=excluded.facts, hypotheses=excluded.hypotheses, recommended=excluded.recommended, evidence=excluded.evidence, extra=excluded.extra,
      first_detected_at=excluded.first_detected_at, detected_at=excluded.detected_at, first_target=excluded.first_target, last_target=excluded.last_target`);
  const tri = db.prepare('SELECT status FROM si_alert_triage WHERE alert_key = ?');
  const reopen = db.prepare("UPDATE si_alert_triage SET status = 'open', at = ?, by_user = NULL, note = NULL WHERE alert_key = ?");
  const log = db.prepare('INSERT INTO si_alert_log (alert_key, status, note, by_user, at) VALUES (?,?,?,?,?)');
  const J = (v) => (v == null ? null : JSON.stringify(v));
  db.exec('BEGIN');
  try {
    for (const a of alerts) {
      const old = get.get(a.alert_key);
      // the same run continues when it also fired on the previous night's target (or this target is re-run)
      const continues = old && (old.last_target === D || (prevTarget && old.last_target === prevTarget));
      if (old && !continues && tri.get(a.alert_key)?.status === 'resolved') {
        reopen.run(nowIso, a.alert_key);
        log.run(a.alert_key, 'open', 'Fired again after it was resolved', null, nowIso);
      }
      up.run(a.alert_key, a.rule, a.lw_branch || null, a.subject || '', a.category, a.severity, a.period.from, a.period.to, a.period.baseline, a.title_en, a.title_ar,
        J(a.observed), J(a.expected), J(a.variance), J(a.facts), J(a.hypotheses), J(a.recommended), J(a.evidence), J(a.extra),
        continues ? old.first_detected_at : nowIso, nowIso, continues ? old.first_target : D, D);
    }
    db.prepare('INSERT INTO si_alert_runs (target_biz_date, generated_at, method, backtest, total) VALUES (?,?,?,?,?) ON CONFLICT(target_biz_date) DO UPDATE SET generated_at=excluded.generated_at, backtest=excluded.backtest, total=excluded.total')
      .run(D, nowIso, METHOD, JSON.stringify(bt), alerts.length);
    db.exec('COMMIT');
  } catch (e) { db.exec('ROLLBACK'); throw e; }
  return { target_biz_date: D, alerts: alerts.length, backtest: bt };
}

const STATUSES = ['open', 'investigating', 'resolved', 'dismissed'];
/** The alerts of the latest run, with their follow-up. q: status (active|all|one status), severity, category, branches (comma list). */
function list(db, q = {}) {
  ensure(db);
  const runRow = db.prepare('SELECT * FROM si_alert_runs ORDER BY target_biz_date DESC LIMIT 1').get();
  if (!runRow) return { target_biz_date: null, generated_at: null, method: METHOD, backtest: [], alerts: [], categories: [], counts: { total: 0, active: 0, High: 0, Medium: 0, Low: 0 } };
  const P = (s) => (s == null ? null : JSON.parse(s));
  const rows = db.prepare(`SELECT a.*, t.status t_status, t.note t_note, t.by_user t_by, t.at t_at FROM si_alerts a LEFT JOIN si_alert_triage t ON t.alert_key = a.alert_key WHERE a.last_target = ?`).all(runRow.target_biz_date);
  const logs = db.prepare('SELECT status, note, by_user, at FROM si_alert_log WHERE alert_key = ? ORDER BY id');
  let all = rows.map((r) => ({ alert_key: r.alert_key, rule: r.rule, lw_branch: r.lw_branch, subject: r.subject, category: r.category, severity: r.severity,
    period_from: r.period_from, period_to: r.period_to, baseline: r.baseline, title_en: r.title_en, title_ar: r.title_ar,
    observed: P(r.observed), expected: P(r.expected), variance: P(r.variance), facts: P(r.facts), hypotheses: P(r.hypotheses), recommended: P(r.recommended), evidence: P(r.evidence), extra: P(r.extra),
    first_detected_at: r.first_detected_at, detected_at: r.detected_at, first_target: r.first_target,
    triage: { status: r.t_status || 'open', note: r.t_note, by: r.t_by, at: r.t_at } }));
  const ids = String(q.branches || '').split(',').filter(Boolean);
  if (ids.length) all = all.filter((a) => !a.lw_branch || ids.includes(a.lw_branch));
  const counts = { total: all.length, active: all.filter((a) => ['open', 'investigating'].includes(a.triage.status)).length };
  for (const s of ['High', 'Medium', 'Low']) counts[s] = all.filter((a) => a.severity === s && ['open', 'investigating'].includes(a.triage.status)).length;
  const categories = [...new Set(all.map((a) => a.category))].sort();
  const st = q.status || 'active';
  let shown = all.filter((a) => (st === 'all' ? true : st === 'active' ? ['open', 'investigating'].includes(a.triage.status) : a.triage.status === st));
  if (q.severity) shown = shown.filter((a) => a.severity === q.severity);
  if (q.category) shown = shown.filter((a) => a.category === q.category);
  shown.sort((a, b) => SEV_ORDER[a.severity] - SEV_ORDER[b.severity] || a.category.localeCompare(b.category) || String(a.lw_branch).localeCompare(String(b.lw_branch)));
  for (const a of shown) a.history = logs.all(a.alert_key);
  return { target_biz_date: runRow.target_biz_date, generated_at: runRow.generated_at, method: runRow.method, backtest: P(runRow.backtest) || [], alerts: shown, categories, counts };
}
function setTriage(db, key, { status, note }, userName, nowIso = new Date().toISOString()) {
  ensure(db);
  if (!STATUSES.includes(status)) throw new AppError(400, 'Choose a status');
  if (!db.prepare('SELECT 1 FROM si_alerts WHERE alert_key = ?').get(key)) throw new AppError(404, 'Alert not found');
  const n = note == null ? null : String(note).slice(0, 2000);
  db.prepare(`INSERT INTO si_alert_triage (alert_key, status, note, by_user, at) VALUES (?,?,?,?,?)
              ON CONFLICT(alert_key) DO UPDATE SET status=excluded.status, note=excluded.note, by_user=excluded.by_user, at=excluded.at`).run(key, status, n, userName, nowIso);
  db.prepare('INSERT INTO si_alert_log (alert_key, status, note, by_user, at) VALUES (?,?,?,?,?)').run(key, status, n, userName, nowIso);
  return { ok: true };
}

/**
 * The morning notice (Ahmed, 24 Dec 2026): the serious (High) alerts of the day that just ended go to the administrator and the CFO,
 * in the bell and, for those who switched it on, on WhatsApp with their morning summary. Called every minute; sent once per
 * business day, from the hour of the morning summary, or as soon as the night's alerts are ready when they are late.
 * Alerts already marked resolved or dismissed are left out, and a morning without a serious alert sends nothing.
 */
const TOLD = 'si.alerts_told';
function tellMorning(db, at = new Date()) {
  const N = require('./notify');
  const local = N.internal.riyadh(at), day = local.slice(0, 10);
  if (local.slice(11, 16) < require('./whatsapp').settings(db).digest_hour) return 0;
  const target = addDays(day, -1);
  // several servers may ask at the same minute: the notice and its mark are written together, by one of them
  if (db.prepare('SELECT 1 FROM app_meta WHERE key=? AND value>=?').get(TOLD, target)) return 0;
  if (!db.prepare('SELECT 1 FROM si_alert_runs WHERE target_biz_date=?').get(target)) return 0;   // not ready, or LazyWait is behind
  return db.tx(() => {
    if (!db.prepare('INSERT INTO app_meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value WHERE app_meta.value<excluded.value').run(TOLD, target).changes) return 0;
    const serious = list(db, { status: 'active', severity: 'High' }).alerts;
    if (!serious.length) return 0;
    const n = serious.length, more = n - 3;
    return N.notify(db, [...N.roleUsers(db, 'ADMIN'), ...N.roleUsers(db, 'CFO'), ...N.roleUsers(db, 'ACCOUNTANT')], { kind: 'DIGEST', title: `Serious sales alerts for ${target}: ${n}`,
      body: serious.slice(0, 3).map((a) => a.title_en).join(' · ') + (more > 0 ? ` · +${more}` : ''), link: '#/sales-intel?tab=alerts&severity=High' }).length;
  });
}

module.exports = { SCHEMA, ensure, evaluate, run, list, tellMorning, setTriage, robust, keyOf, METHOD };
