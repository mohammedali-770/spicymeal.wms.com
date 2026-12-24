'use strict';
// Delivery Control Tower: every customer delivery order that is still open, now, across the branches, and how long deliveries took.
//
// Every 5 minutes one pass reads LazyWait (read only) and follows the delivery orders in ct_orders. What LazyWait can tell:
//   • Locate's drivers: the order turns "delivered".
//   • Our own drivers: LazyWait has no delivered time for them. A call-centre or till delivery stays unpaid until the driver's money
//     is entered, so "finished" means settled (or LazyWait says delivered).
//   • Orders paid in the app before the delivery: payment says nothing and nothing else marks the end, so they are shown but never
//     called late, and are left out of the times.
// A time is kept only when the reading before was recent (GAP_MS), so it is right to about 5 minutes; otherwise it stays empty.
// The pass writes only its own tables: the shared orders store (lw_orders) has rules about who writes it (lwsync.js).
const S = require('./services');
const R = require('./dtrules');
const LW = require('./lwsource');

const { AppError, bad, now } = S;
const MIN = 60e3, HOUR = 3600e3;
const EVERY_MS = 5 * MIN, QUIET_EVERY_MS = 30 * MIN;  // 05:00 to 10:00 Riyadh the branches are closed
const GAP_MS = 12 * MIN;          // readings further apart than this give no times
const WINDOW_MS = 2.5 * HOUR;     // orders this recent are re-read in every pass
const FOLLOW_MS = 12 * HOUR;      // an order still open after this is no longer followed: "never closed"
const APP_SHOW_MS = 90 * MIN;     // a prepaid order has no visible end: it leaves the board after this
const FLEET_EVERY_MS = 15 * MIN;
const LOCK_MS = 70e3;             // longer than one call may live on Vercel
const MAX_PAGES = 60, MAX_SINGLE = 15;
const DEFAULTS = Object.freeze({ own_watch: 45, own_late: 75, locate_watch: 30, locate_late: 45 });
const ACTIONS = ['BRANCH', 'DRIVER', 'CUSTOMER', 'LOCATE', 'OTHER'];

const iso = (ms) => new Date(ms).toISOString();
const bizDay = (ms) => R.opDate(ms - 4 * HOUR);
const bizStart = (d) => R.dayStart(d) + 4 * HOUR;
const seeOnly = (u) => { if (!u || !['CFO', 'ADMIN'].includes(u.role)) throw new AppError(403, 'Only the CFO and the administrator can see the delivery control tower'); };

// ───────────────────────── kept between passes (app_meta) ─────────────────────────
const getMeta = (db, k) => { try { return JSON.parse(db.prepare('SELECT value FROM app_meta WHERE key=?').get(k)?.value || 'null'); } catch { return null; } };
const setMeta = (db, k, v) => db.prepare('INSERT INTO app_meta (key, value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run(k, JSON.stringify(v));
/** Only one server at a time makes a pass. The lock runs out by itself if that server is cut off. */
function takeLock(db, nowMs) {
  db.prepare("INSERT OR IGNORE INTO app_meta (key, value) VALUES ('ct.lock', '')").run();
  return db.prepare("UPDATE app_meta SET value=? WHERE key='ct.lock' AND value < ?").run(iso(nowMs + LOCK_MS), iso(nowMs)).changes === 1;
}
const freeLock = (db) => db.prepare("UPDATE app_meta SET value='' WHERE key='ct.lock'").run();
const settings = (db) => ({ ...DEFAULTS, ...(getMeta(db, 'ct.settings') || {}) });

// ───────────────────────── one LazyWait order ─────────────────────────
const STAGE_OF = { ready: 'READY', out_for_delivery: 'ON_WAY', on_the_way: 'ON_WAY', picked_up: 'ON_WAY', arrived: 'ON_WAY', delivered: 'DONE', completed: 'DONE',
  cancelled: 'CANCELLED', canceled: 'CANCELLED', rejected: 'CANCELLED' };

/** A list_orders / get_order answer → what the tower keeps, or null when it is not a customer delivery. Personal data stops here. */
function mapOrder(raw) {
  if (!raw || !raw.order_ref || !raw.branch_id) return null;
  const o = R.cleanOrder(raw), createdMs = Date.parse(o.date);
  if (!Number.isFinite(createdMs)) return null;
  const c = R.classify(o);
  const locate = o.source === 'Locate' ? c.cls !== 'PCK' : c.cls === 'LOC';
  if (!locate && !['DRV', 'LWA', 'UNK'].includes(c.cls)) return null;   // pickups, and order types that are not a delivery
  const channel = locate ? 'LOCATE' : o.source === 'LW_CC' || /^CC/.test(String(o.order_number || '')) ? 'CALL' : o.source === 'LWAPI' ? 'APP' : 'TILL';
  const status = R.statusCode(o.status);
  const total = Number(o.total);
  return { order_ref: String(o.order_ref).slice(0, 128), lw_branch: String(o.branch_id).slice(0, 64), order_number: o.order_number == null ? null : String(o.order_number).slice(0, 40),
    createdMs, fleet: locate ? 'LOCATE' : 'OWN', channel, driver: c.driver, total_h: Number.isFinite(total) ? Math.round(total * 100) : 0, paid: status === 'P' ? 1 : 0,
    void: status === 'V' || status === 'R', said: STAGE_OF[String(o.fulfillment_status || '').toLowerCase()] || 'RECEIVED' };
}
/** Paid before the delivery, so the payment does not show its end. */
const isPrepaid = (m, ageMs) => (m.fleet === 'OWN' && m.paid && (m.channel === 'APP' || ageMs <= GAP_MS) ? 1 : 0);
function stageOf(m, prepaid) {
  if (m.void || m.said === 'CANCELLED') return 'CANCELLED';
  if (m.said === 'DONE') return 'DONE';
  return m.fleet === 'OWN' && m.paid && !prepaid ? 'DONE' : m.said;
}

/** Stores a page of orders; close = the reading before was recent enough for this one to give times. Returns how many rows changed. */
function store(db, raws, { nowMs, close }) {
  const list = raws.map(mapOrder).filter(Boolean);
  if (!list.length) return 0;
  const at = iso(nowMs), oldest = Math.min(...list.map((m) => m.createdMs)), newest = Math.max(...list.map((m) => m.createdMs));
  const have = new Map(db.prepare('SELECT * FROM ct_orders WHERE created_at BETWEEN ? AND ?').all(iso(oldest), iso(newest)).map((r) => [r.order_ref, r]));
  const ins = db.prepare(`INSERT INTO ct_orders (order_ref, lw_branch, order_number, biz_date, created_at, fleet, channel, driver, total_h, paid, prepaid, stage, ready_at, done_at, first_seen, updated_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(order_ref) DO NOTHING`);
  const up = db.prepare('UPDATE ct_orders SET fleet=?, channel=?, driver=?, total_h=?, paid=?, prepaid=?, stage=?, ready_at=?, done_at=?, updated_at=? WHERE order_ref=?');
  let changed = 0;
  db.tx(() => {
    for (const m of list) {
      const old = have.get(m.order_ref), age = nowMs - m.createdMs;
      if (!old) {
        const prepaid = isPrepaid(m, age), stage = stageOf(m, prepaid), fresh = age <= GAP_MS;
        ins.run(m.order_ref, m.lw_branch, m.order_number, bizDay(m.createdMs), iso(m.createdMs), m.fleet, m.channel, m.driver, m.total_h, m.paid, prepaid, stage,
          fresh && stage === 'READY' ? at : null, fresh && stage === 'DONE' ? at : null, at, at);
        changed++;
        continue;
      }
      // paid within minutes of the order (an app payment going through): that is a payment, not a delivery
      const prepaid = old.prepaid || (m.fleet === 'OWN' && m.paid && !old.paid && age <= GAP_MS) ? 1 : 0;
      const stage = stageOf(m, prepaid);
      if (old.stage === stage && old.paid === m.paid && old.total_h === m.total_h && old.driver === m.driver && old.fleet === m.fleet) continue;
      const open = old.stage !== 'DONE' && old.stage !== 'CANCELLED';
      up.run(m.fleet, m.channel, m.driver, m.total_h, m.paid, prepaid, stage, old.ready_at || (stage === 'READY' && close ? at : null),
        stage !== 'DONE' ? null : open && close ? at : old.done_at, at, m.order_ref);
      changed++;
    }
  });
  return changed;
}

// ───────────────────────── the pass ─────────────────────────
const isQuiet = (ms) => { const h = new Date(ms + 3 * HOUR).getUTCHours(); return h >= 5 && h < 10; };
function due(db, nowMs = Date.now()) {
  const st = getMeta(db, 'ct.state');
  if (!st || !st.started_at) return true;
  if (st.resume) return true;
  return nowMs - Date.parse(st.started_at) >= (isQuiet(nowMs) ? QUIET_EVERY_MS : EVERY_MS) - 20e3;   // the minute job is never exactly on time
}

/**
 * One pass. Reads the orders newest first back to `since`, then the orders still open that are older than that.
 * It stops at the deadline and goes on from the same page at the next call. Returns null when it had nothing to do.
 */
async function pass(db, source, { nowMs = Date.now(), deadline = Infinity, sleep, clock = Date.now } = {}) {
  if (!source || !due(db, nowMs) || !takeLock(db, nowMs)) return null;
  const st = getMeta(db, 'ct.state') || {};
  const okMs = st.ok_at ? Date.parse(st.ok_at) : null;
  const retry = (fn) => LW.withRetry(fn, { tries: 2, waitMs: 1000, ...(sleep ? { sleep } : {}) });
  let r = st.resume;
  if (r && nowMs - Date.parse(st.started_at) > 2 * EVERY_MS) r = null;   // too old to go on with
  if (!r) {
    const since = Math.min(nowMs - WINDOW_MS, Math.max(okMs ? okMs - GAP_MS : 0, bizStart(bizDay(nowMs))));
    r = { since: iso(since), from: R.opDate(since), to: R.opDate(nowMs), cursor: null, pages: 0, changed: 0 };
    st.started_at = iso(nowMs);
  }
  const close = okMs !== null && nowMs - okMs <= GAP_MS;
  try {
    for (let first = true, more = true; more; first = false) {
      if (!first && clock() >= deadline) { setMeta(db, 'ct.state', { ...st, resume: r }); return { stopped: true, changed: r.changed }; }
      const page = await retry(() => source.listOrdersPage(r.from, r.to, r.cursor));
      const orders = page?.orders || [];
      r.changed += store(db, orders, { nowMs, close });
      r.cursor = page?.next_cursor || null;
      const last = orders.length ? Date.parse(orders[orders.length - 1].date) : 0;
      more = !!r.cursor && last >= Date.parse(r.since) && ++r.pages < MAX_PAGES;
    }
    r.changed += await readOlder(db, source, retry, { nowMs, close, since: r.since, deadline, clock });
    await readFleet(db, source, nowMs);
    setMeta(db, 'ct.state', { started_at: st.started_at, ok_at: iso(nowMs) });
    return { changed: r.changed };
  } catch (e) {
    setMeta(db, 'ct.state', { started_at: st.started_at, ok_at: st.ok_at, failed_at: iso(nowMs), error: String(e.code || 'LW_ERROR').slice(0, 40) });   // never LazyWait's answer
    throw e;
  } finally { freeLock(db); }
}

/** Orders still open that are older than the pages read: LazyWait's unpaid list says which are still unpaid, the others are read one by one. */
async function readOlder(db, source, retry, { nowMs, close, since, deadline, clock }) {
  const open = db.prepare(`SELECT order_ref, fleet FROM ct_orders WHERE stage NOT IN ('DONE','CANCELLED') AND prepaid=0 AND created_at < ? AND created_at >= ?
    ORDER BY coalesce(checked_at, ''), created_at`).all(since, iso(nowMs - FOLLOW_MS));
  if (!open.length) return 0;
  const unpaid = new Set();
  if (open.some((o) => o.fleet === 'OWN')) {
    for (let cursor = null, n = 0; n < 5; n++) {
      const page = await retry(() => source.call('list_orders', { from: R.opDate(nowMs - FOLLOW_MS), to: R.opDate(nowMs), limit: 100, status: 'unpaid', ...(cursor ? { cursor } : {}) }));
      for (const o of page?.orders || []) unpaid.add(String(o.order_ref));
      cursor = page?.next_cursor || null;
      if (!cursor) break;
    }
  }
  const mark = db.prepare('UPDATE ct_orders SET checked_at=? WHERE order_ref=?');
  let changed = 0;
  for (const { order_ref } of open.filter((o) => !unpaid.has(o.order_ref)).slice(0, MAX_SINGLE)) {
    if (clock() >= deadline) break;
    let o = null;
    try { o = await source.getOrder(order_ref); } catch { /* tried again later, after the others */ }
    mark.run(iso(nowMs), order_ref);
    if (o) changed += store(db, [o], { nowMs, close });
  }
  return changed;
}

/** LazyWait's driver app: drivers registered per branch, and today's deliveries given to a driver. A failure keeps the figures before. */
async function readFleet(db, source, nowMs) {
  const had = getMeta(db, 'ct.fleet');
  if (had && nowMs - Date.parse(had.at) < FLEET_EVERY_MS) return;
  try {
    const day = bizDay(nowMs);
    const roster = await source.call('get_driver_roster_summary', {}), kpi = await source.deliveryKpis(day, day);
    const n = (v) => (Number.isInteger(v) && v >= 0 ? v : 0);
    setMeta(db, 'ct.fleet', { at: iso(nowMs), day, drivers: n(roster?.totals?.active_drivers), branches: Object.fromEntries((roster?.branches || []).map((b) => [String(b.branch_id), n(b.active_drivers)])),
      assigned: n(kpi?.counts?.total), delivered: n(kpi?.counts?.delivered) });
  } catch { /* shown with the time it was read */ }
}

// ───────────────────────── the live board ─────────────────────────
const names = (db) => Object.fromEntries(db.prepare('SELECT lw_id, name_en, name_ar, ignored FROM lw_branches').all().map((b) => [b.lw_id, { name_en: b.name_en, name_ar: b.name_ar, ignored: b.ignored }]));
/** ok, watch or late for an open order; null when its end cannot be seen. */
function level(o, minutes, s) {
  if (o.prepaid) return null;
  const [w, l] = o.fleet === 'LOCATE' ? [s.locate_watch, s.locate_late] : [s.own_watch, s.own_late];
  return minutes >= l ? 'late' : minutes >= w ? 'watch' : 'ok';
}
const RANK = { late: 0, watch: 1, ok: 2 };

function live(db, user, { nowMs = Date.now(), connected = false } = {}) {
  seeOnly(user);
  const s = settings(db), st = getMeta(db, 'ct.state') || {}, today = bizDay(nowMs);
  const rows = db.prepare(`SELECT order_ref, order_number, lw_branch, created_at, fleet, channel, driver, total_h, paid, prepaid, stage FROM ct_orders
    WHERE stage NOT IN ('DONE','CANCELLED') AND created_at >= ?`).all(iso(nowMs - FOLLOW_MS));
  const notes = new Map(db.prepare(`SELECT n.order_ref, n.action, n.note, n.created_at, u.name by_name FROM ct_notes n JOIN users u ON u.id=n.created_by
    WHERE n.created_at >= ? ORDER BY n.id`).all(iso(nowMs - FOLLOW_MS)).map((n) => [n.order_ref, n]));
  const orders = rows.map((o) => {
    const minutes = Math.max(0, Math.floor((nowMs - Date.parse(o.created_at)) / MIN));
    return { ...o, minutes, level: level(o, minutes, s), handled: notes.get(o.order_ref) || null };
  }).filter((o) => !o.prepaid || o.minutes * MIN < APP_SHOW_MS)
    .sort((a, b) => (RANK[a.level] ?? 3) - (RANK[b.level] ?? 3) || !!a.handled - !!b.handled || b.minutes - a.minutes);
  const day = db.prepare(`SELECT lw_branch, count(*) n, sum(CASE WHEN stage='DONE' THEN 1 ELSE 0 END) done FROM ct_orders WHERE biz_date=? AND stage<>'CANCELLED' GROUP BY lw_branch`).all(today);
  const fleet = getMeta(db, 'ct.fleet'), by = new Map();
  const row = (id) => { if (!by.has(id)) by.set(id, { lw_branch: id, open: 0, watch: 0, late: 0, own_open: 0, oldest: null, unsettled_h: 0, today: 0, done: 0, drivers: fleet?.branches?.[id] ?? null }); return by.get(id); };
  for (const d of day) Object.assign(row(d.lw_branch), { today: Number(d.n), done: Number(d.done) });
  for (const o of orders) {
    const b = row(o.lw_branch);
    b.open++;
    if (o.fleet === 'OWN') b.own_open++;
    if (o.level === 'late' || o.level === 'watch') b[o.level]++;
    if (o.level && (b.oldest === null || o.minutes > b.oldest)) b.oldest = o.minutes;
    if (o.fleet === 'OWN' && !o.paid) b.unsettled_h += o.total_h;
  }
  const branches = [...by.values()].sort((a, b) => b.late - a.late || b.watch - a.watch || b.open - a.open || b.today - a.today);
  const sum = (k) => branches.reduce((t, b) => t + b[k], 0);
  return { now: iso(nowMs), as_of: st.ok_at || null, stale: !st.ok_at || nowMs - Date.parse(st.ok_at) > (isQuiet(nowMs) ? 45 : 15) * MIN, reading: !!st.resume, error: st.error || null, connected,
    settings: s, names: names(db), total: { open: orders.length, watch: sum('watch'), late: sum('late'), unhandled: orders.filter((o) => o.level === 'late' && !o.handled).length,
      unsettled_h: sum('unsettled_h'), no_end: orders.filter((o) => o.prepaid).length, today: sum('today'), done: sum('done') },
    branches, orders, fleet: fleet && { at: fleet.at, drivers: fleet.drivers, assigned: fleet.day === today ? fleet.assigned : null } };
}

// ───────────────────────── results: how long deliveries took ─────────────────────────
const pick = (sorted, p) => (sorted.length ? sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * p) - 1)] : null);
function results(db, user, q = {}, { nowMs = Date.now() } = {}) {
  seeOnly(user);
  const to = q.to || bizDay(nowMs), from = q.from || R.addDays(to, -6);
  if (!R.isDate(from) || !R.isDate(to)) throw bad('Dates must be YYYY-MM-DD');
  if (from > to) throw bad('The first day is after the last day');
  if (R.addDays(from, 30) < to) throw bad('At most 31 days at a time');
  const s = settings(db), branch = q.branch ? String(q.branch) : null;
  const rows = db.prepare(`SELECT lw_branch, created_at, fleet, prepaid, stage, done_at FROM ct_orders WHERE biz_date BETWEEN ? AND ? ${branch ? 'AND lw_branch=?' : ''}`).all(...(branch ? [from, to, branch] : [from, to]));
  const make = () => ({ orders: 0, cancelled: 0, no_end: 0, never_closed: 0, times: { OWN: [], LOCATE: [] }, late: { OWN: 0, LOCATE: 0 } });
  const all = make(), byBranch = new Map(), byHour = new Map();
  const at = (m, k) => { if (!m.has(k)) m.set(k, make()); return m.get(k); };
  for (const o of rows) {
    const created = Date.parse(o.created_at), hour = new Date(created + 3 * HOUR).getUTCHours();
    for (const g of [all, at(byBranch, o.lw_branch), at(byHour, hour)]) {
      if (o.stage === 'CANCELLED') { g.cancelled++; continue; }
      g.orders++;
      if (o.stage !== 'DONE') { if (o.prepaid) g.no_end++; else if (nowMs - created >= FOLLOW_MS) g.never_closed++; continue; }
      if (!o.done_at) continue;
      const m = (Date.parse(o.done_at) - created) / MIN;
      g.times[o.fleet].push(m);
      if (m >= (o.fleet === 'LOCATE' ? s.locate_late : s.own_late)) g.late[o.fleet]++;
    }
  }
  const side = (g, f) => { const t = g.times[f].sort((a, b) => a - b); return { timed: t.length, late: g.late[f], on_time: t.length ? (t.length - g.late[f]) / t.length : null, median: pick(t, 0.5), slow: pick(t, 0.9) }; };
  const out = (g) => ({ orders: g.orders, cancelled: g.cancelled, no_end: g.no_end, never_closed: g.never_closed, own: side(g, 'OWN'), locate: side(g, 'LOCATE') });
  return { from, to, settings: s, names: names(db), total: out(all), branches: [...byBranch].map(([lw_branch, g]) => ({ lw_branch, ...out(g) })).sort((a, b) => b.orders - a.orders),
    hours: [...byHour].sort((a, b) => (a[0] + 20) % 24 - (b[0] + 20) % 24).map(([hour, g]) => ({ hour, ...out(g) })) };
}

// ───────────────────────── what people do ─────────────────────────
function addNote(db, user, ref, body = {}) {
  seeOnly(user);
  const o = db.prepare('SELECT order_ref, order_number FROM ct_orders WHERE order_ref=?').get(String(ref));
  if (!o) throw new AppError(404, 'Order not found');
  if (!ACTIONS.includes(body.action)) throw bad('Choose what was done');
  const note = String(body.note || '').trim().slice(0, 500) || null;
  if (body.action === 'OTHER' && !note) throw bad('Write what was done');
  db.prepare('INSERT INTO ct_notes (order_ref, action, note, created_by, created_at) VALUES (?,?,?,?,?)').run(o.order_ref, body.action, note, user.id, now());
  return { ok: true };
}
function saveSettings(db, user, body = {}) {
  seeOnly(user);
  const s = {};
  for (const k of Object.keys(DEFAULTS)) {
    const v = Number(body[k]);
    if (!Number.isInteger(v) || v < 5 || v > 240) throw bad('Minutes must be a whole number between 5 and 240');
    s[k] = v;
  }
  if (s.own_watch >= s.own_late || s.locate_watch >= s.locate_late) throw bad('“Watch” must be shorter than “late”');
  const before = settings(db);
  setMeta(db, 'ct.settings', s);
  S.audit(db, user, 'CT_SETTINGS', 'app_meta', null, 'Delivery control tower: time limits changed', { before, after: s });
  return s;
}

module.exports = { DEFAULTS, mapOrder, store, due, pass, live, results, addNote, saveSettings, settings, bizDay };
