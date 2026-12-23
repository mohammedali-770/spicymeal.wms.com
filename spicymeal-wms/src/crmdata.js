'use strict';
// Customer insights on top of the shared LazyWait store. LazyWait is read by the one sync (lwsync.js); this module only:
//   - keeps an encrypted copy of each valid customer mobile, through the sync's phone hook (the store itself keeps only the key);
//   - decides which days are complete enough for campaign lists and results;
//   - after the sync's night pass: checks any history days the sync has not checked yet, rebuilds the profiles, and reads
//     LazyWait's WhatsApp campaign records.

const C = require('./crmcore');

const nowIso = () => new Date().toISOString();

function getSetting(db, key, dflt = null) {
  const r = db.prepare('SELECT value FROM crm_settings WHERE key=?').get(key);
  return r ? JSON.parse(r.value) : dflt;
}
function setSetting(db, key, value) {
  db.prepare('INSERT INTO crm_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run(key, JSON.stringify(value));
}
/** Adds many rows with few statements: on Postgres each statement is a trip to the database, and these lists hold tens of thousands of people. */
function insertMany(db, table, cols, rows) {
  const size = Math.max(1, Math.floor(9000 / cols.length)), one = `(${cols.map(() => '?').join(',')})`;
  for (let i = 0; i < rows.length; i += size) {
    const part = rows.slice(i, i + size);
    db.prepare(`INSERT INTO ${table} (${cols.join(',')}) VALUES ${part.map(() => one).join(',')}`).run(...part.flat());
  }
}
const historyFrom = (db) => getSetting(db, 'history_from', '2026-01-01');   // owner's decision 2 (19 Dec 2026)

/** The phone hook for lwsync.onPhone: a valid Saudi mobile is kept encrypted under its customer key. Nothing else is kept. */
function phoneHook(keys) {
  const has = new WeakMap();
  return (db, _orderRef, raw) => {
    const n = C.normalizePhone(raw);
    if (n.kind !== 'mobile') return;
    const key = C.phoneHash(keys, n.e164);
    if (!key) return;
    let q = has.get(db);
    if (!q) { q = { get: db.prepare('SELECT 1 FROM crm_phones WHERE phone_hash=?'), put: db.prepare('INSERT OR IGNORE INTO crm_phones (phone_hash, phone_enc, first_seen) VALUES (?,?,?)') }; has.set(db, q); }
    if (!q.get.get(key)) q.put.run(key, C.encryptPhone(keys, n.e164), nowIso());
  };
}

const activeBranches = (db) => db.prepare('SELECT lw_id FROM lw_branches WHERE ignored = 0').all().map((r) => r.lw_id);

/**
 * Per calendar day from `from` to `to`: complete when every active branch matched LazyWait's own totals (lw_reconcile.ok) and every
 * paid or refunded order of the day has been read in detail (so its customer key and lines are in).
 */
function dayStates(db, from, to) {
  const ids = activeBranches(db);
  const out = new Map();
  if (!ids.length) return out;
  const ph = ids.map(() => '?').join(',');
  const ok = new Map(db.prepare(`SELECT cal_date d, sum(ok) n FROM lw_reconcile WHERE cal_date BETWEEN ? AND ? AND lw_branch IN (${ph}) GROUP BY cal_date`).all(from, to, ...ids).map((r) => [r.d, r.n]));
  const open = new Map(db.prepare(`SELECT cal_date d, count(*) n FROM lw_orders WHERE cal_date BETWEEN ? AND ? AND detail_at IS NULL AND status IN ('PAID','REFUND') GROUP BY cal_date`).all(from, to).map((r) => [r.d, r.n]));
  for (let d = from; d <= to; d = C.addDays(d, 1)) {
    const matched = ok.get(d) || 0;
    out.set(d, { matched, branches: ids.length, undetailed: open.get(d) || 0, complete: matched === ids.length && !open.get(d) });
  }
  return out;
}
const dayComplete = (db, day) => !!dayStates(db, day, day).get(day)?.complete;

/** The last day D such that every day from the history start to D is complete (or null). */
function completeThrough(db) {
  const from = historyFrom(db);
  const to = db.prepare('SELECT max(cal_date) d FROM lw_reconcile').get().d;
  if (!to || to < from) return null;
  let last = null;
  for (const [d, s] of dayStates(db, from, to)) { if (!s.complete) break; last = d; }
  return last;
}

/**
 * The sync checks only its last few days against LazyWait each night. Days of the history that were never checked are checked here,
 * 92 days at a time (one get_sales_summary call per branch), through the sync's own reconcile.
 */
async function checkHistory(db, lwSource, today, opts = {}) {
  const from = historyFrom(db), yesterday = C.addDays(today, -1);
  const ids = activeBranches(db);
  if (!ids.length) return null;
  const ph = ids.map(() => '?').join(',');
  const checked = new Set(db.prepare(`SELECT cal_date d FROM lw_reconcile WHERE cal_date BETWEEN ? AND ? AND lw_branch IN (${ph}) GROUP BY cal_date HAVING count(*) = ?`)
    .all(from, yesterday, ...ids, ids.length).map((r) => r.d));
  let start = null;
  for (let d = from; d <= yesterday; d = C.addDays(d, 1)) if (!checked.has(d)) { start = d; break; }
  if (!start) return null;
  const end = C.addDays(start, 91) < yesterday ? C.addDays(start, 91) : yesterday;
  return require('./lwsync').reconcile(db, lwSource, start, end, opts);
}

/** After the sync's night pass: history check, profiles, campaign send records. */
async function afterNight(db, { lwSource, crmSource, today, log = console } = {}) {
  const out = {};
  if (lwSource) { try { out.checked = await checkHistory(db, lwSource, today); } catch (e) { log.error('Customer insights: history check failed:', e.code || 'error'); } }
  const through = completeThrough(db);
  if (through) out.profiles = require('./crmprofiles').rebuild(db, through);
  if (crmSource) { try { out.sends = await require('./crmcampaigns').matchSends(db, crmSource, { today }); } catch (e) { log.error('Customer insights: reading LazyWait campaigns failed:', e.code || 'error'); } }
  setSetting(db, 'after_night', today);
  return out;
}

module.exports = { insertMany, getSetting, setSetting, historyFrom, phoneHook, dayStates, dayComplete, completeThrough, checkHistory, afterNight };
