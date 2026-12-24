'use strict';
// Till Sales fills itself from the LazyWait connection (Settings → Connect LazyWait), so nobody has to bring in a file.
//
// For each business day that has ended, every branch is read from LazyWait (read only, lwsource.js): sales, payments, order sources
// and types, top menu items and till closings. The day is then saved through sales.js in the same format, and with the same checks,
// as a file: a day read again replaces what was there, never counts it twice.
//
//   when      from 05:30 Riyadh for the day before. Each day is read a second time the next morning, for corrections made later.
//   history   from the first day of the month (or LW_DAYS_FROM, or the first day already here when that is earlier), newest day first.
//   pieces    a call stops at its deadline between two branches; what was read is kept in app_meta (lw.days_job) and the next call
//             goes on from there (a Vercel call has 60 seconds).
//   failures  when LazyWait cannot be reached at all, the next try is 15 minutes later. A branch that cannot be read is tried on three calls; the other branches are then saved without it, and the day is
//             read again an hour later. So is a day that failed as a whole; the days not read yet always go first. The Till Sales screen shows what is missing.

const S = require('./lwstore');
const LW = require('./lwsource');
const SALES = require('./sales');

const TRIES = 3;                 // calls on which a branch is tried before the day is saved without it
const AGAIN_MS = 3600e3;         // a day with a branch missing is read again after this long
const REST_MS = 15 * 60e3;        // after LazyWait could not be reached at all, or a day could not be saved
const KEEP_DAYS = 400;           // how long the list of days already read is kept
const TOP_ITEMS = 20;

const meta = (db, k) => db.prepare('SELECT value FROM app_meta WHERE key=?').get(k)?.value || null;
const setMeta = (db, k, v) => (v == null ? db.prepare('DELETE FROM app_meta WHERE key=?').run(k)
  : db.prepare('INSERT INTO app_meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run(k, v));
const readJson = (db, k) => { try { return JSON.parse(meta(db, k) || 'null'); } catch { return null; } };
const near = (a, b) => Math.abs(a - b) < 0.015;
const total = (list, k) => list.reduce((s, x) => s + Number(x[k] || 0), 0);

/** The last business day that is ready to be read: yesterday from 05:30 Riyadh, the day before that until then. */
function lastDay(nowMs) {
  const local = new Date(nowMs + 3 * 3600e3);
  const ready = local.getUTCHours() * 60 + local.getUTCMinutes() >= 5 * 60 + 30;
  return S.addDays(local.toISOString().slice(0, 10), ready ? -1 : -2);
}

/** The day to read now, or null. days: { 'YYYY-MM-DD': { at, last, failed, error } } — last = the last ended day when it was read. */
function nextDay(db, days, nowMs, env = process.env) {
  const err = readJson(db, 'lw.days_error');
  if (err && nowMs - Date.parse(err.at) < REST_MS) return null;
  const last = lastDay(nowMs);
  const first = db.prepare('SELECT MIN(business_date) d FROM lw_days').get().d;
  let from = /^\d{4}-\d{2}-\d{2}$/.test(env.LW_DAYS_FROM || '') ? env.LW_DAYS_FROM : `${last.slice(0, 7)}-01`;
  if (first && first < from) from = first;
  const oldest = S.addDays(last, -(KEEP_DAYS - 1));
  if (from < oldest) from = oldest;
  // days not read yet come first, so days that keep failing never hold back the others
  let again = null;
  for (let d = last; d >= from; d = S.addDays(d, -1)) {
    const r = days[d];
    if (!r) return d;
    if (r.failed?.length) { if (!again && nowMs - Date.parse(r.at) >= AGAIN_MS) again = d; continue; }
    if (r.last === d && d < last) return d;   // read on its first morning: once more on the next
  }
  return again;
}

/** One branch's business day, in the shape of the file (sales.js). day is null when LazyWait has no sales that day. */
async function readBranch(source, branchId, date, retry) {
  const sum = await retry(() => source.salesSummary(date, date, branchId));
  const d = (sum?.daily || []).find((x) => x.date === date);
  let day = null;
  if (d) {
    day = { branch_id: branchId, date, net_sales: d.net_sales, vat: d.vat, gross_sales: d.gross_sales, order_count: d.order_count,
      discounts: sum.discounts, tips: sum.tips, refunds: sum.refunds, voids: sum.voids };
    // the detail is kept only when it is complete and adds up to the day's gross sales; without it the totals still come in
    const pay = await retry(() => source.paymentMix(date, date, branchId));
    const payments = (pay?.by_method || []).filter((p) => p.amount);
    if (pay?.complete !== false && near(total(payments, 'amount'), d.gross_sales)) day.payments = payments.map((p) => ({ method: p.method, kind: p.kind, amount: p.amount, orders: p.orders }));
    const ch = await retry(() => source.channelSales(date, date, branchId));
    const rows = (list) => (list || []).filter((x) => x.orders || x.gross_sales);
    const sources = rows(ch?.by_source), types = rows(ch?.by_order_type);
    if (ch?.complete !== false && near(total(sources, 'gross_sales'), d.gross_sales)) day.sources = sources.map((x) => ({ source: x.source, orders: x.orders, gross_sales: x.gross_sales, net_sales: x.net_sales }));
    if (ch?.complete !== false && near(total(types, 'gross_sales'), d.gross_sales)) day.order_types = types.map((x) => ({ order_type: x.order_type, orders: x.orders, gross_sales: x.gross_sales, net_sales: x.net_sales }));
    const top = await retry(() => source.topItems(date, date, branchId, TOP_ITEMS));
    if (top?.items?.length) day.items = top.items.map((x) => ({ name: x.name, units: x.units, net_sales: x.net_sales, refunded_units: x.refunded_units }));
  }
  const rep = await retry(() => source.closingReport(date, branchId));
  if ((rep?.degraded_sections || []).some((s) => /closing/i.test(s))) throw Object.assign(new Error('The till closings could not be read'), { code: 'LW_DEGRADED' });
  const mine = (rep?.branches || []).filter((b) => b.branch_id === branchId).flatMap((b) => b.closings || []);
  // a till opened and closed without a sale (LazyWait gives zeros everywhere) says nothing and is left out
  const used = (c) => c.sales_total == null || [c.sales_total, c.cash?.system, c.cash?.counted, c.cards?.system, c.cards?.counted, c.other?.system, c.other?.counted,
    c.cash_added, c.cash_removed, c.total_difference].some((v) => Number(v));
  const closings = mine.filter(used).map((c) => ({ branch_id: branchId, business_date: rep.business_date || date, closing_id: c.closing_id, terminal_name: c.terminal_name,
    opened_at: c.opened_at, closed_at: c.closed_at, opened_by: c.opened_by, closed_by: c.closed_by, opening_cash: c.opening_cash, sales_total: c.sales_total,
    cash: c.cash, cards: c.cards, other: c.other, card_brands: (c.card_brands || []).filter((x) => x.amount), other_by_type: (c.other_by_type || []).filter((x) => x.amount),
    cash_added: c.cash_added, cash_removed: c.cash_removed, cash_end: c.cash_end, total_difference: c.total_difference, difference_reason: c.difference_reason }));
  return { day, closings };
}

/**
 * One piece of work, until the deadline (at least one branch). Returns null when nothing is due, else { date, saved }.
 * An error that is not about one branch (LazyWait not connected, not reachable) is thrown and kept for the screen.
 */
async function tick(db, source, { nowMs = Date.now(), deadline = Infinity, sleep, env = process.env } = {}) {
  if (!source) return null;
  const days = readJson(db, 'lw.days_read') || {};
  let job = readJson(db, 'lw.days_job');
  if (!job) {
    const date = nextDay(db, days, nowMs, env);
    if (!date) return null;
    job = { date, last: lastDay(nowMs), branches: null, done: [], tries: {}, days: [], closings: [] };
  }
  const retry = (fn) => LW.withRetry(fn, sleep ? { sleep } : {});
  const keep = () => setMeta(db, 'lw.days_job', JSON.stringify(job));
  try {
    if (!job.branches) {
      const ignored = new Set(db.prepare('SELECT lw_id FROM lw_branches WHERE ignored=1').all().map((r) => r.lw_id));
      const list = await retry(() => source.listBranches());
      job.branches = (list?.branches || []).filter((b) => b.branch_id && b.is_active !== false && !ignored.has(b.branch_id))
        .map((b) => ({ id: b.branch_id, name_en: b.name_en || b.name || null, name_ar: b.name_ar || null }));
      if (!job.branches.length) throw Object.assign(new Error('LazyWait gave no branches'), { code: 'LW_EMPTY' });
      keep();
    }
    let first = true;
    for (const b of job.branches) {
      if (job.done.includes(b.id) || (job.tries[b.id] || 0) >= TRIES) continue;
      if (!first && Date.now() >= deadline) return { date: job.date, saved: false };
      first = false;
      try {
        const r = await readBranch(source, b.id, job.date, retry);
        if (r.day) job.days.push(r.day);
        job.closings.push(...r.closings);
        job.done.push(b.id);
      } catch (e) {
        if (['LW_AUTH', 'LW_NOT_CONNECTED', 'LW_BUSY'].includes(e.code)) throw e;
        job.tries[b.id] = (job.tries[b.id] || 0) + 1;
      }
      keep();
    }
    const failed = job.branches.filter((b) => !job.done.includes(b.id));
    if (failed.some((b) => job.tries[b.id] < TRIES)) return { date: job.date, saved: false };   // tried again on the next call
    if (failed.length === job.branches.length) throw Object.assign(new Error('LazyWait could not be read for any branch'), { code: 'LW_HTTP', oneDay: true });
    try { db.tx(() => {
      if (job.days.length || job.closings.length) {
        SALES.saveAutomatic(db, { format: SALES.internal.FORMAT, currency: 'SAR', from: job.date, to: job.date, branches: job.branches, days: job.days, closings: job.closings });
      }
      days[job.date] = { at: new Date(nowMs).toISOString(), last: job.last, ...(failed.length ? { failed: failed.map((b) => b.name_en || b.id) } : {}) };
      const oldest = S.addDays(job.last, -KEEP_DAYS);
      for (const d of Object.keys(days)) if (d < oldest) delete days[d];
      setMeta(db, 'lw.days_read', JSON.stringify(days));
      setMeta(db, 'lw.days_job', null);
      setMeta(db, 'lw.days_error', null);
    }); } catch (e) { throw Object.assign(e, { oneDay: true }); }
    return { date: job.date, saved: true, days: job.days.length, closings: job.closings.length, failed: failed.map((b) => b.id) };
  } catch (e) {
    // start the day afresh next time; the message is ours or LazyWait's short one, never an answer's content
    const at = new Date(nowMs).toISOString(), message = String(e.message || 'error').slice(0, 200);
    if (e.oneDay) {   // this day failed as a whole: note it, so the days not read yet go on and this one is tried again later
      const read = readJson(db, 'lw.days_read') || {};
      read[job.date] = { at, last: job.last, failed: job.branches.map((b) => b.name_en || b.id), error: message };
      setMeta(db, 'lw.days_read', JSON.stringify(read));
    }
    setMeta(db, 'lw.days_job', null);
    setMeta(db, 'lw.days_error', JSON.stringify({ at, date: job.date, message }));
    throw e;
  }
}

/** For the server's minute job: whether there is a day to read now. */
const due = (db, nowMs = Date.now(), env = process.env) => !!(meta(db, 'lw.days_job') || nextDay(db, readJson(db, 'lw.days_read') || {}, nowMs, env));

/** For the Till Sales screen: how the automatic reading is going. */
function status(db) {
  const days = readJson(db, 'lw.days_read') || {}, keys = Object.keys(days).sort();
  const last = keys[keys.length - 1] || null;
  return { last_day: last, last_at: last ? days[last].at : null, reading: readJson(db, 'lw.days_job')?.date || null,
    missing: keys.filter((d) => days[d].failed?.length).slice(-5).map((d) => ({ date: d, branches: days[d].failed, ...(days[d].error ? { error: days[d].error } : {}) })), error: readJson(db, 'lw.days_error') };
}

module.exports = { tick, due, status, lastDay, nextDay, readBranch };
