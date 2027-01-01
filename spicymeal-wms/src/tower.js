'use strict';
// Delivery Control Tower: every customer delivery order that is still open, across the branches, and how the days went.
//
// It reads nothing from LazyWait itself. The ERP already keeps every order in lw_orders, filled once an hour by the shared sync
// (src/lwsync.js: today's and yesterday's orders, each with its status and the time of the reading), and this page reads that.
// What an order there can tell:
//   • Locate's drivers: the order turns "delivered".
//   • Our own drivers: LazyWait has no delivered time for them. A call-centre or till delivery stays unpaid until the driver's money
//     is entered, so "finished" means settled (or LazyWait says delivered).
//   • Orders paid in the app before the delivery: payment says nothing and nothing else marks the end, so they are shown but never
//     called late.
// An order is as old as it was AT THE READING: "late" means it was still open then, past its limit. What happened after the last
// reading is not known, and because readings are an hour apart no delivery times are worked out from them.
const S = require('./services');
const R = require('./dtrules');

const { AppError, bad, now } = S;
const MIN = 60e3, HOUR = 3600e3;
const STALE_MS = 100 * MIN;       // the shared sync reads every hour, a few minutes past it
const FOLLOW_MS = 12 * HOUR;      // an order still open after this is not on the board any more: "never closed"
const APP_SHOW_MS = 90 * MIN;     // a prepaid order has no visible end: it leaves the board after this
const DEFAULTS = Object.freeze({ own_watch: 45, own_late: 75, locate_watch: 30, locate_late: 45, truck_watch: 90, truck_late: 150 });
const ACTIONS = ['BRANCH', 'DRIVER', 'CUSTOMER', 'LOCATE', 'OTHER'];

const iso = (ms) => new Date(ms).toISOString();
const bizDay = (ms) => R.opDate(ms - 4 * HOUR);
const seeOnly = (u) => { if (!u || !['CFO', 'ADMIN'].includes(u.role)) throw new AppError(403, 'Only the CFO and the administrator can see the delivery control tower'); };

const getMeta = (db, k) => { try { return JSON.parse(db.prepare('SELECT value FROM app_meta WHERE key=?').get(k)?.value || 'null'); } catch { return null; } };
const setMeta = (db, k, v) => db.prepare('INSERT INTO app_meta (key, value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run(k, JSON.stringify(v));
const settings = (db) => ({ ...DEFAULTS, ...(getMeta(db, 'ct.settings') || {}) });

// ───────────────────────── one stored order ─────────────────────────
const STAGE_OF = { ready: 'READY', out_for_delivery: 'ON_WAY', on_the_way: 'ON_WAY', picked_up: 'ON_WAY', arrived: 'ON_WAY', delivered: 'DONE', completed: 'DONE',
  cancelled: 'CANCELLED', canceled: 'CANCELLED', rejected: 'CANCELLED' };
// never the cashier, the customer key or whether a customer name was given
const COLS = 'order_ref, lw_branch, order_number, created_utc, cal_date, biz_date, local_hour, source, channel, order_type_raw, status, fulfillment_status, total_h, origin, last_listed_at';

/** A row of lw_orders → what the tower shows, or null when it is not a customer delivery. */
function mapOrder(o) {
  if (o.status === 'VOID_REVERSAL') return null;                          // the minus line of a cancelled order, not an order
  const byLocate = o.source === 'Locate' || o.channel === 'Locate';
  const c = R.classify({ order_type: o.order_type_raw, source: o.source, payments: byLocate ? [{ method: 'Online - Locate' }] : [] });
  const locate = byLocate && c.cls !== 'PCK';
  if (!locate && !['DRV', 'LWA', 'UNK'].includes(c.cls)) return null;      // pickups, and order types that are not a delivery
  const channel = locate ? 'LOCATE' : o.source === 'LW_CC' || /^CC/.test(String(o.order_number || '')) ? 'CALL' : R.fromApi(o.source) ? 'APP' : 'TILL';
  const said = STAGE_OF[String(o.fulfillment_status || '').toLowerCase()] || 'RECEIVED', paid = o.status === 'PAID' ? 1 : 0;
  // paid in the app: that shows no end, whether the money came before the delivery or after it
  const prepaid = !locate && paid && channel === 'APP' && said !== 'DONE' ? 1 : 0;
  const stage = o.status === 'CANCELLED' || o.status === 'REFUND' || said === 'CANCELLED' ? 'CANCELLED' : said === 'DONE' || (!locate && paid && !prepaid) ? 'DONE' : said;
  const read = o.last_listed_at ? Date.parse(o.last_listed_at) : null, created = Date.parse(o.created_utc);
  return { order_ref: o.order_ref, order_number: o.order_number, lw_branch: o.lw_branch, created_at: o.created_utc, biz_date: o.biz_date, hour: Number(o.local_hour), fleet: locate ? 'LOCATE' : 'OWN', channel,
    driver: locate ? null : c.driver, total_h: Number(o.total_h), paid, prepaid, stage, read_at: o.last_listed_at, minutes: read === null ? null : Math.max(0, Math.floor((read - created) / MIN)) };
}

/** The deliveries stored for these days. An order LazyWait stopped returning (older reading than its branch and day) is left out. */
function deliveries(db, where, args) {
  const last = new Map(db.prepare(`SELECT lw_branch, cal_date, max(last_listed_at) at FROM lw_orders WHERE ${where} GROUP BY lw_branch, cal_date`).all(...args).map((r) => [`${r.lw_branch}|${r.cal_date}`, r.at]));
  const rows = db.prepare(`SELECT ${COLS} FROM lw_orders WHERE ${where} AND order_type_class <> 'Pickup'`).all(...args);
  return { last, list: rows.filter((o) => !o.last_listed_at || o.last_listed_at >= last.get(`${o.lw_branch}|${o.cal_date}`)).map((o) => { const m = mapOrder(o); return m && { ...m, synced: o.origin === 'SYNC' }; }).filter(Boolean) };
}

// ───────────────────────── the board ─────────────────────────
const names = (db) => Object.fromEntries(db.prepare('SELECT lw_id, name_en, name_ar, ignored FROM lw_branches').all().map((b) => [b.lw_id, { name_en: b.name_en, name_ar: b.name_ar, ignored: b.ignored }]));
/** ok, watch or late for an open order; null when its end cannot be seen. */
function level(o, s) {
  if (o.prepaid) return null;
  const [w, l] = o.fleet === 'LOCATE' ? [s.locate_watch, s.locate_late] : [s.own_watch, s.own_late];
  return o.minutes >= l ? 'late' : o.minutes >= w ? 'watch' : 'ok';
}
const RANK = { late: 0, watch: 1, ok: 2 };
const isOpen = (o) => o.stage !== 'DONE' && o.stage !== 'CANCELLED';

function live(db, user, { nowMs = Date.now(), connected = false } = {}) {
  seeOnly(user);
  const s = settings(db), today = bizDay(nowMs), day = R.opDate(nowMs);
  const run = db.prepare("SELECT max(started_at) at FROM lw_sync_runs WHERE kind='HOURLY' AND status IN ('OK','PARTIAL')").get().at || null;
  const newest = db.prepare("SELECT status FROM lw_sync_runs WHERE kind='HOURLY' ORDER BY id DESC LIMIT 1").get();
  const { last, list } = deliveries(db, 'cal_date BETWEEN ? AND ?', [R.addDays(day, -1), day]);
  const readAt = new Map();                                                 // the last reading of each branch
  for (const [k, at] of last) { const id = k.split('|')[0]; if (at && !(readAt.get(id) >= at)) readAt.set(id, at); }
  const notes = new Map(db.prepare(`SELECT n.order_ref, n.action, n.note, n.created_at, u.name by_name FROM ct_notes n JOIN users u ON u.id=n.created_by
    WHERE n.created_at >= ? ORDER BY n.id`).all(iso(nowMs - 2 * FOLLOW_MS)).map((n) => [n.order_ref, n]));
  const orders = list.filter((o) => o.synced && isOpen(o) && o.minutes !== null && nowMs - Date.parse(o.created_at) < FOLLOW_MS && (!o.prepaid || nowMs - Date.parse(o.created_at) < APP_SHOW_MS))
    .map(({ synced, hour, biz_date, ...o }) => ({ ...o, level: level(o, s), handled: notes.get(o.order_ref) || null }))
    .sort((a, b) => (RANK[a.level] ?? 3) - (RANK[b.level] ?? 3) || !!a.handled - !!b.handled || b.minutes - a.minutes);
  const by = new Map();
  const row = (id) => { if (!by.has(id)) by.set(id, { lw_branch: id, open: 0, watch: 0, late: 0, own_open: 0, oldest: null, unsettled_h: 0, today: 0, done: 0, read_at: readAt.get(id) || null }); return by.get(id); };
  for (const o of list) if (o.biz_date === today && o.stage !== 'CANCELLED') { const b = row(o.lw_branch); b.today++; if (o.stage === 'DONE') b.done++; }
  for (const o of orders) {
    const b = row(o.lw_branch);
    b.open++;
    if (o.fleet === 'OWN') b.own_open++;
    if (o.level === 'late' || o.level === 'watch') b[o.level]++;
    if (o.level && (b.oldest === null || o.minutes > b.oldest)) b.oldest = o.minutes;
    if (o.fleet === 'OWN' && !o.paid) b.unsettled_h += o.total_h;
  }
  const branches = [...by.values()].map((b) => ({ ...b, behind: !!(run && b.read_at && b.read_at < run) })).sort((a, b) => b.late - a.late || b.watch - a.watch || b.open - a.open || b.today - a.today);
  const sum = (k) => branches.reduce((t, b) => t + b[k], 0);
  return { now: iso(nowMs), as_of: run, stale: !run || nowMs - Date.parse(run) > STALE_MS, failed: newest?.status === 'FAILED', connected,
    settings: s, names: names(db), total: { open: orders.length, watch: sum('watch'), late: sum('late'), unhandled: orders.filter((o) => o.level === 'late' && !o.handled).length,
      unsettled_h: sum('unsettled_h'), no_end: orders.filter((o) => o.prepaid).length, today: sum('today'), done: sum('done') },
    branches, orders };
}

// ───────────────────────── results: how the days went ─────────────────────────
function results(db, user, q = {}, { nowMs = Date.now() } = {}) {
  seeOnly(user);
  const to = q.to || bizDay(nowMs), from = q.from || R.addDays(to, -6);
  if (!R.isDate(from) || !R.isDate(to)) throw bad('Dates must be YYYY-MM-DD');
  if (from > to) throw bad('The first day is after the last day');
  if (R.addDays(from, 30) < to) throw bad('At most 31 days at a time');
  const branch = q.branch ? String(q.branch) : null;
  // business days run to 04:00, so the last one ends on the calendar day after it
  const { list } = deliveries(db, `cal_date BETWEEN ? AND ?${branch ? ' AND lw_branch=?' : ''}`, [from, R.addDays(to, 1), ...(branch ? [branch] : [])]);
  const make = () => ({ orders: 0, own: 0, locate: 0, app: 0, call: 0, cancelled: 0, never_closed: 0, unpaid_h: 0 });
  const all = make(), byBranch = new Map(), byHour = new Map();
  const at = (m, k) => { if (!m.has(k)) m.set(k, make()); return m.get(k); };
  for (const o of list) {
    if (o.biz_date < from || o.biz_date > to) continue;
    for (const g of [all, at(byBranch, o.lw_branch), at(byHour, o.hour)]) {
      if (o.stage === 'CANCELLED') { g.cancelled++; continue; }
      g.orders++;
      g[o.fleet === 'LOCATE' ? 'locate' : 'own']++;
      if (o.channel === 'APP') g.app++; else if (o.channel === 'CALL') g.call++;
      // still open when it was last read, 12 hours or more after the order
      if (o.synced && isOpen(o) && !o.prepaid && o.minutes !== null && o.minutes * MIN >= FOLLOW_MS) { g.never_closed++; if (o.fleet === 'OWN') g.unpaid_h += o.total_h; }
    }
  }
  return { from, to, names: names(db), total: all, branches: [...byBranch].map(([lw_branch, g]) => ({ lw_branch, ...g })).sort((a, b) => b.orders - a.orders),
    hours: [...byHour].sort((a, b) => (a[0] + 20) % 24 - (b[0] + 20) % 24).map(([hour, g]) => ({ hour, ...g })) };
}

// ───────────────────────── what people do ─────────────────────────
function addNote(db, user, ref, body = {}) {
  seeOnly(user);
  const o = db.prepare('SELECT order_ref FROM lw_orders WHERE order_ref=?').get(String(ref));
  if (!o) throw new AppError(404, 'Order not found');
  if (!ACTIONS.includes(body.action)) throw bad('Choose what was done');
  const note = String(body.note || '').trim().slice(0, 500) || null;
  if (body.action === 'OTHER' && !note) throw bad('Write what was done');
  db.prepare('INSERT INTO ct_notes (order_ref, action, note, created_by, created_at) VALUES (?,?,?,?,?)').run(o.order_ref, body.action, note, user.id, now());
  return { ok: true };
}
function saveSettings(db, user, body = {}) {
  seeOnly(user);
  const before = settings(db), s = {};
  for (const k of Object.keys(DEFAULTS)) {
    const v = Number(body[k] ?? before[k]);
    if (!Number.isInteger(v) || v < 5 || v > 480) throw bad('Minutes must be a whole number between 5 and 480');
    s[k] = v;
  }
  if (s.own_watch >= s.own_late || s.locate_watch >= s.locate_late || s.truck_watch >= s.truck_late) throw bad('“Watch” must be shorter than “late”');
  setMeta(db, 'ct.settings', s);
  S.audit(db, user, 'CT_SETTINGS', 'app_meta', null, 'Delivery control tower: time limits changed', { before, after: s });
  return s;
}

// ───────────────────────── trucks: the warehouse and factory deliveries to the branches ─────────────────────────
// Our own cars, from the orders module (order_sections): one stop per order, with its sections, car, loading and delivery times.
// A stop is "on the road" from the first section loaded until the branch receives the order or the driver marks every section
// delivered. Limits (truck_watch / truck_late) are minutes on the road; an open order from an earlier day is always late.
function trucks(db, user, { nowMs = Date.now() } = {}) {
  seeOnly(user);
  const s = settings(db), today = R.opDate(nowMs);   // the orders module works in calendar days, Riyadh
  const rows = db.prepare(`SELECT s.order_id, s.section, s.driver_id, d.name AS driver_name, s.sequence, s.loaded_at, s.delivered_at,
      o.status, o.order_date, o.dispatched_at, o.delivered_at AS received_at, w.code AS source_code, w.name AS source_name, b.branch_name,
      (SELECT COUNT(*) FROM order_items oi WHERE oi.order_id=o.id AND oi.accepted_quantity>0) AS items
    FROM order_sections s JOIN orders o ON o.id=s.order_id JOIN branches b ON b.id=o.branch_id JOIN warehouses w ON w.id=o.warehouse_id
    LEFT JOIN drivers d ON d.id=s.driver_id
    WHERE o.status IN ('ACCEPTED','ASSIGNED','DISPATCHED') OR (o.status='RECEIVED' AND o.order_date=?)
    ORDER BY o.id, s.section`).all(today);
  const stops = new Map();
  for (const r of rows) {
    if (!stops.has(r.order_id)) stops.set(r.order_id, { order_id: r.order_id, order_date: r.order_date, branch_name: r.branch_name, source_code: r.source_code, source_name: r.source_name, status: r.status, received_at: r.received_at, items: Number(r.items), parts: [] });
    stops.get(r.order_id).parts.push({ section: r.section, driver_id: r.driver_id, driver_name: r.driver_name, sequence: r.sequence, loaded_at: r.loaded_at, delivered_at: r.delivered_at });
  }
  const out = [...stops.values()].map((o) => {
    const loaded = o.parts.map((p) => p.loaded_at).filter(Boolean).sort(), delivered = o.parts.map((p) => p.delivered_at).filter(Boolean).sort();
    const stage = o.status === 'RECEIVED' ? 'RECEIVED' : o.parts.every((p) => p.delivered_at) ? 'DELIVERED' : loaded.length ? 'ON_THE_WAY' : o.parts.some((p) => p.driver_id) ? 'TO_LOAD' : 'NO_CAR';
    const end = stage === 'RECEIVED' ? (delivered.length === o.parts.length ? delivered[delivered.length - 1] : o.received_at) : stage === 'DELIVERED' ? delivered[delivered.length - 1] : null;
    const minutes = stage === 'ON_THE_WAY' ? Math.max(0, Math.floor((nowMs - Date.parse(loaded[0])) / MIN)) : end && loaded.length ? Math.max(0, Math.floor((Date.parse(end) - Date.parse(loaded[0])) / MIN)) : null;
    const level = o.order_date < today && !['RECEIVED', 'DELIVERED'].includes(stage) ? 'late' : stage !== 'ON_THE_WAY' ? null : minutes >= s.truck_late ? 'late' : minutes >= s.truck_watch ? 'watch' : 'ok';
    const cars = [...new Set(o.parts.map((p) => p.driver_name).filter(Boolean))].sort();
    return { ...o, stage, since: loaded[0] || null, minutes, level, cars, old: o.order_date < today };
  });
  const open = out.filter((o) => !['RECEIVED', 'DELIVERED'].includes(o.stage)).sort((a, b) => (RANK[a.level] ?? 3) - (RANK[b.level] ?? 3) || (b.minutes ?? -1) - (a.minutes ?? -1) || a.order_date.localeCompare(b.order_date));
  const done = out.filter((o) => ['RECEIVED', 'DELIVERED'].includes(o.stage)).sort((a, b) => String(b.since).localeCompare(String(a.since)));
  const byCar = new Map();
  for (const o of out) for (const name of o.cars.length ? o.cars : [null]) {
    if (!byCar.has(name)) byCar.set(name, { driver_name: name, to_load: 0, on_road: 0, late: 0, done: 0, oldest: null });
    const c = byCar.get(name);
    if (o.stage === 'ON_THE_WAY') { c.on_road++; if (o.level === 'late') c.late++; if (c.oldest === null || o.minutes > c.oldest) c.oldest = o.minutes; }
    else if (o.stage === 'TO_LOAD' || o.stage === 'NO_CAR') { c.to_load++; if (o.level === 'late') c.late++; }
    else c.done++;
  }
  const cars = [...byCar.values()].sort((a, b) => b.late - a.late || b.on_road - a.on_road || b.to_load - a.to_load || String(a.driver_name).localeCompare(String(b.driver_name)));
  return { now: iso(nowMs), today, settings: s, stops: open, done, cars,
    total: { open: open.length, on_road: open.filter((o) => o.stage === 'ON_THE_WAY').length, late: open.filter((o) => o.level === 'late').length, watch: open.filter((o) => o.level === 'watch').length,
      to_load: open.filter((o) => o.stage !== 'ON_THE_WAY').length, old: open.filter((o) => o.old).length, done: done.length } };
}

module.exports = { DEFAULTS, mapOrder, live, results, trucks, addNote, saveSettings, settings, bizDay };
