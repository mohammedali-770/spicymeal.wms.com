'use strict';
// Marketing results, from the shared LazyWait store (lwstore.js). Administrator and Marketing.
//   Offer check: sales per branch before, during and after an offer, against the branches without the offer.
//   Phone orders: call-centre orders by hour and by branch (LazyWait's call-centre module records no calls yet, so orders are what we have).
// Figures are paid orders and gross sales incl. VAT from si_daily / lw_orders; no customer or staff data is read.

const S = require('./services');
const DT = require('./daytags');
const LK = require('./links');
const { AppError, bad, notFound, now } = S;

const ADM = 'ADMIN', MKT = 'MARKETING';
const must = (u) => { if (!u || ![ADM, MKT].includes(u.role)) throw new AppError(403, 'Only the administrator or marketing can do this'); };
const isDate = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && new Date(s + 'T00:00:00Z').toISOString().slice(0, 10) === s;
const days = (a, b) => Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 864e5) + 1;
const pct = (a, b) => (b ? (a - b) / b : null);
function text(v, field, max, required = false) {
  if (v != null && typeof v !== 'string' && typeof v !== 'number') throw bad(`Invalid ${field}`);
  const s = String(v ?? '').trim();
  if (!s) { if (required) throw bad(`${field} is required`); return null; }
  if (s.length > max) throw bad(`${field} is too long (at most ${max} characters)`);
  return s;
}

function lwBranches(db) {
  return db.prepare('SELECT lw_id, name_en, name_ar FROM lw_branches WHERE ignored = 0 OR ignored IS NULL ORDER BY name_en').all();
}
const lastDay = (db) => db.prepare('SELECT max(biz_date) d FROM si_daily WHERE paid_n > 0').get().d || null;

/* ---------- Offers ---------- */

function parseIds(v) {
  if (v == null || v === '') return [];
  const a = Array.isArray(v) ? v : (() => { try { return JSON.parse(v); } catch { return String(v).split(','); } })();
  return [...new Set(a.map((x) => String(x).trim()).filter(Boolean))];
}

function offerFields(db, b, old = {}) {
  const v = (k) => (b[k] === undefined ? old[k] : b[k]);
  const start = v('start_day'), end = v('end_day');
  if (!isDate(start)) throw bad('Choose the first day of the offer');
  if (!isDate(end)) throw bad('Choose the last day of the offer');
  if (end < start) throw bad('The last day must be on or after the first day');
  if (days(start, end) > 92) throw bad('An offer can be at most 92 days long');
  const ids = parseIds(b.lw_branches === undefined ? old.lw_branches : b.lw_branches);
  const known = new Set(lwBranches(db).map((r) => r.lw_id));
  for (const id of ids) if (!known.has(id)) throw bad('Unknown branch');
  // what customers read (src/weboffers.js): only when it is ticked, and then with a title in both languages
  const web = { web_show: ![undefined, null, false, 0, '', '0'].includes(v('web_show')) ? 1 : 0, title_ar: text(v('title_ar'), 'Arabic title', 80), title_en: text(v('title_en'), 'English title', 80),
    text_ar: text(v('text_ar'), 'Arabic text', 600), text_en: text(v('text_en'), 'English text', 600) };
  if (web.web_show && !(web.title_ar && web.title_en)) throw bad('Write the title for customers in Arabic and in English');
  return { name: text(v('name'), 'Offer name', 120, true), start_day: start, end_day: end, lw_branches: ids.length ? JSON.stringify(ids) : null,
    code: text(v('code'), 'Code', 40), notes: text(v('notes'), 'Notes', 1000), ...web };
}

function listOffers(db, user) {
  must(user);
  return { offers: db.prepare('SELECT * FROM mkt_offers ORDER BY start_day DESC, id DESC LIMIT 200').all(), branches: lwBranches(db), last_day: lastDay(db) };
}

function saveOffer(db, user, oid, body = {}) {
  must(user);
  return db.tx(() => {
    const old = oid == null ? null : db.prepare('SELECT * FROM mkt_offers WHERE id=?').get(S.id(oid, 'offer'));
    if (oid != null && !old) throw notFound('Offer not found');
    const f = offerFields(db, body, old || {});
    const keys = Object.keys(f), vals = Object.values(f);
    let id;
    if (old) {
      db.prepare(`UPDATE mkt_offers SET ${keys.map((k) => `${k}=?`).join(', ')}, updated_at=? WHERE id=?`).run(...vals, now(), old.id);
      id = old.id;
    } else {
      id = Number(db.prepare(`INSERT INTO mkt_offers (${keys.join(', ')}, created_by, created_at) VALUES (${keys.map(() => '?').join(', ')}, ?, ?)`).run(...vals, user.id, now()).lastInsertRowid);
      S.audit(db, user, 'MKT_OFFER_ADD', 'mkt_offers', id, `Offer recorded: ${f.name} ${f.start_day} – ${f.end_day}`);
    }
    // what customers read is written to the log whenever it changes
    const was = old || { web_show: 0 };
    if (f.web_show !== Number(was.web_show)) S.audit(db, user, 'MKT_OFFER_WEB', 'mkt_offers', id, `Offer ${f.name}: ${f.web_show ? 'shown to customers' : 'no longer shown to customers'}`);
    else if (f.web_show && ['title_ar', 'title_en', 'text_ar', 'text_en', 'start_day', 'end_day', 'lw_branches'].some((k) => f[k] !== was[k])) S.audit(db, user, 'MKT_OFFER_WEB', 'mkt_offers', id, `Offer ${f.name}: what customers read was changed. Before: ${[was.title_ar, was.text_ar, was.title_en, was.text_en, `${was.start_day} – ${was.end_day}`].filter(Boolean).join(' | ')}`);
    return db.prepare('SELECT * FROM mkt_offers WHERE id=?').get(id);
  });
}

/** Sums per branch over [from, to] (business days). */
function sums(db, from, to) {
  const rows = db.prepare(`SELECT lw_branch, coalesce(sum(paid_n),0) paid_n, coalesce(sum(gross_h),0) gross_h, coalesce(sum(discounted_n),0) discounted_n,
      count(DISTINCT CASE WHEN paid_n > 0 THEN biz_date END) open_days
    FROM si_daily WHERE biz_date BETWEEN ? AND ? GROUP BY lw_branch`).all(from, to);
  return Object.fromEntries(rows.map((r) => [r.lw_branch, { paid_n: Number(r.paid_n), gross_h: Number(r.gross_h), discounted_n: Number(r.discounted_n), open_days: Number(r.open_days) }]));
}
const zero = { paid_n: 0, gross_h: 0, discounted_n: 0, open_days: 0 };
const add = (a, b) => ({ paid_n: a.paid_n + b.paid_n, gross_h: a.gross_h + b.gross_h, discounted_n: a.discounted_n + b.discounted_n, open_days: a.open_days + b.open_days });
function shape(x, n) {
  return { ...x, orders_per_day: x.paid_n / n, sales_per_day_h: Math.round(x.gross_h / n), avg_ticket_h: x.paid_n ? Math.round(x.gross_h / x.paid_n) : null,
    discounted_share: x.paid_n ? x.discounted_n / x.paid_n : null };
}
function compare(before, during, after, n) {
  const b = shape(before, n), d = shape(during, n), a = after ? shape(after, n) : null;
  return { before: b, during: d, after: a, orders_change: pct(d.paid_n, b.paid_n), sales_change: pct(d.gross_h, b.gross_h), after_sales_change: a ? pct(a.gross_h, b.gross_h) : null };
}

/**
 * While an offer is still running (or its last days are not in the store yet) only the days so far count, against as many days before it;
 * otherwise a few days of sales would be set against the whole period before and look like a fall.
 * Before = the same number of days just before the offer; after = the same number of days just after it (only once those days are in).
 * "Lift" = the offer branches' sales change minus the other branches' change over the same days, so a busy season is not counted as the offer.
 */
function offerCheck(db, user, oid) {
  must(user);
  const o = db.prepare('SELECT * FROM mkt_offers WHERE id=?').get(S.id(oid, 'offer'));
  if (!o) throw notFound('Offer not found');
  const planned = days(o.start_day, o.end_day);
  const last = lastDay(db);
  const started = !!last && last >= o.start_day;
  const until = started && last < o.end_day ? last : o.end_day;   // the last offer day with sales in the store
  const n = days(o.start_day, until);
  const before = { from: S.addDays(o.start_day, -n), to: S.addDays(o.start_day, -1) };
  const after = { from: S.addDays(o.end_day, 1), to: S.addDays(o.end_day, planned) };
  const afterReady = !!last && last >= after.to;
  const duringComplete = !!last && last >= o.end_day;
  const sb = sums(db, before.from, before.to), sd = started ? sums(db, o.start_day, until) : {}, sa = afterReady ? sums(db, after.from, after.to) : null;
  const all = lwBranches(db);
  const chosen = o.lw_branches ? JSON.parse(o.lw_branches) : null;
  const inOffer = (id) => !chosen || chosen.includes(id);
  let offerTot = { b: zero, d: zero, a: zero }, otherTot = { b: zero, d: zero, a: zero };
  const rows = [];
  for (const br of all) {
    const b = sb[br.lw_id] || zero, d = sd[br.lw_id] || zero, a = sa ? (sa[br.lw_id] || zero) : null;
    if (!b.paid_n && !d.paid_n) continue;    // a branch with no sales in either period (closed, or not open yet)
    const t = inOffer(br.lw_id) ? offerTot : otherTot;
    t.b = add(t.b, b); t.d = add(t.d, d); if (a) t.a = add(t.a, a);
    if (inOffer(br.lw_id)) rows.push({ lw_branch: br.lw_id, name_en: br.name_en, name_ar: br.name_ar, ...compare(b, d, a, n), new_branch: !b.paid_n });
  }
  rows.sort((x, y) => (y.sales_change ?? -9) - (x.sales_change ?? -9));
  if (!started) for (const r of rows) { r.orders_change = null; r.sales_change = null; }   // nothing sold yet is not a fall of 100%
  const offer = compare(offerTot.b, offerTot.d, sa ? offerTot.a : null, n);
  if (!started) { offer.orders_change = null; offer.sales_change = null; }
  const others = chosen ? compare(otherTot.b, otherTot.d, sa ? otherTot.a : null, n) : null;
  if (others && !started) { others.orders_change = null; others.sales_change = null; }
  const lift = others && offer.sales_change !== null && others.sales_change !== null ? offer.sales_change - others.sales_change : null;
  // sales day tags in the three periods (for the offer's branches), as runs of days: a salary day or a holiday inside one period explains part of a change
  const win = (d) => (d < o.start_day ? 'before' : d <= o.end_day ? 'during' : 'after');
  const runs = [];
  for (const t of DT.between(db, before.from, after.to)) {
    if (t.branch && !inOffer(t.branch)) continue;
    const r = runs.find((x) => x.kind === t.kind && x.name === t.name && x.branch === t.branch && S.addDays(x.to, 1) === t.day);
    if (r) { r.to = t.day; if (!r.periods.includes(win(t.day))) r.periods.push(win(t.day)); } else runs.push({ kind: t.kind, name: t.name, branch: t.branch, from: t.day, to: t.day, periods: [win(t.day)] });
  }
  const bName = new Map(all.map((b) => [b.lw_id, b]));
  const dayTags = runs.slice(0, 30).map((r) => ({ ...r, name_en: r.branch ? bName.get(r.branch)?.name_en || null : null, name_ar: r.branch ? bName.get(r.branch)?.name_ar || null : null }));
  return { offer: o, days: planned, days_in: started ? n : 0, last_day: last, before, during: { from: o.start_day, to: until }, after, after_ready: afterReady, during_complete: duringComplete,
    all_branches: !chosen, total: offer, others, lift, branches: rows, day_tags: dayTags, links: LK.ofOffer(db, o) };
}

/* ---------- Phone orders (call centre) ---------- */

/** Call-centre orders over the last 28 business days in the store: by weekday × hour, by branch (with the 28 days before), and share of sales. */
function phoneOrders(db, user) {
  must(user);
  const last = lastDay(db);
  if (!last) return { last_day: null, grid: [], branches: [], share: null };
  const from = S.addDays(last, -27), pFrom = S.addDays(last, -55), pTo = S.addDays(last, -28);
  const grid = db.prepare(`SELECT (CAST(strftime('%w', biz_date) AS INTEGER) + 6) % 7 wd, local_hour h, count(*) n
    FROM lw_orders WHERE status='PAID' AND channel_group='Call center' AND biz_date BETWEEN ? AND ? GROUP BY wd, h`).all(from, last)
    .map((r) => ({ weekday: Number(r.wd), hour: Number(r.h), avg_n: Number(r.n) / 4 }));
  const per = (a, b) => Object.fromEntries(db.prepare(`SELECT lw_branch, count(*) n, sum(total_h) v FROM lw_orders
    WHERE status='PAID' AND channel_group='Call center' AND biz_date BETWEEN ? AND ? GROUP BY lw_branch`).all(a, b).map((r) => [r.lw_branch, { n: Number(r.n), v: Number(r.v) }]));
  const cur = per(from, last), prev = per(pFrom, pTo);
  const allSales = Object.fromEntries(db.prepare('SELECT lw_branch, sum(gross_h) g, sum(cc_h) c FROM si_daily WHERE biz_date BETWEEN ? AND ? GROUP BY lw_branch')
    .all(from, last).map((r) => [r.lw_branch, { g: Number(r.g), c: Number(r.c) }]));
  const branches = lwBranches(db).map((b) => {
    const c = cur[b.lw_id] || { n: 0, v: 0 }, p = prev[b.lw_id] || { n: 0, v: 0 }, s = allSales[b.lw_id] || { g: 0, c: 0 };
    return { lw_branch: b.lw_id, name_en: b.name_en, name_ar: b.name_ar, orders: c.n, sales_h: c.v, prev_orders: p.n, change: pct(c.n, p.n), share_of_sales: s.g ? s.c / s.g : null };
  }).filter((r) => r.orders || r.prev_orders).sort((a, b) => b.orders - a.orders);
  const tot = Object.values(allSales).reduce((a, s) => ({ g: a.g + s.g, c: a.c + s.c }), { g: 0, c: 0 });
  const busiest = [...grid].sort((a, b) => b.avg_n - a.avg_n).slice(0, 5);
  return { last_day: last, from, prev: { from: pFrom, to: pTo }, grid, busiest, branches, share: tot.g ? tot.c / tot.g : null,
    orders: branches.reduce((a, r) => a + r.orders, 0) };
}

module.exports = { listOffers, saveOffer, offerCheck, phoneOrders };
