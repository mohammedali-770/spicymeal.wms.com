'use strict';
// Delivery drivers (LazyWait): orders per branch and per exact driver name, hour by hour, with daily and date-range reports.
//
//   • "Driver" here is a restaurant delivery driver named in a LazyWait order (the order type typed by staff). It has nothing to do
//     with the warehouse truck drivers (the DRIVER login). Delivery drivers never log in.
//   • Data comes in as retrievals: one read of a day's LazyWait orders (list_orders for that day, every branch), made by the hourly
//     collector or a history rebuild. A retrieval is cleaned of personal data (dtrules.cleanOrder) before anything else sees it.
//   • Each retrieval updates the current state of every order (dt_orders), appends what changed (dt_order_events), writes one
//     immutable snapshot for its slot, and rebuilds as "recovered" every earlier slot of that day that has no snapshot.
//   • Numbers on screens and reports come from snapshots only. The daily figure is the day's latest canonical snapshot (never a sum
//     of snapshots); "new in this hour" is the difference between two consecutive canonical snapshots over the same branches.
//   • Missing hours and failed branches are shown as missing; nothing is ever zero-filled, interpolated or copied.
//   • Who sees it: the CFO and the administrator (decision D4 still open).
const S = require('./services');
const R = require('./dtrules');

const { AppError, bad, now } = S;
const CFO = 'CFO', ADM = 'ADMIN';
const FORMAT = 'spicymeal.lwdrivers.v1';
const TRIGGERS = ['schedule', 'manual', 'recovery', 'history'];
const DELIVERY = ['DRV', 'LWA', 'LOC', 'UNK', 'OTH'];

const canSee = (u) => u && (u.role === CFO || u.role === ADM);
const seeOnly = (u) => { if (!canSee(u)) throw new AppError(403, 'Only the CFO and the administrator can see the delivery driver reports'); };

const iso = (ms) => new Date(ms).toISOString();
const halalas = (v) => { if (v === undefined || v === null || v === '') return null; const n = Number(v); return Number.isFinite(n) ? Math.round(n * 100) : null; };
const txt = (v, max) => (v === undefined || v === null ? null : String(v).slice(0, max));
const slotKey = (slot) => slot.replace(':', '');
const parseList = (s) => { try { return JSON.parse(s || '[]'); } catch { return []; } };

// ───────────────────────── reading a retrieval ─────────────────────────
function readRetrieval(r) {
  if (!r || typeof r !== 'object') throw bad('A retrieval must be an object');
  if (!R.isDate(r.op_date)) throw bad('op_date must be YYYY-MM-DD');
  if (!R.SLOTS.includes(r.slot)) throw bad(`slot must be one of ${R.SLOTS.join(', ')}`);
  if (!TRIGGERS.includes(r.trigger)) throw bad(`trigger must be one of ${TRIGGERS.join(', ')}`);
  const retrievedMs = Date.parse(r.retrieved_at);
  const startedMs = Date.parse(r.started_at || r.retrieved_at);
  if (!Number.isFinite(retrievedMs) || !Number.isFinite(startedMs)) throw bad('retrieved_at and started_at must be ISO times');
  if (!Array.isArray(r.branches)) throw bad('branches must be a list');
  const expected = Array.isArray(r.expected_branches) && r.expected_branches.length ? r.expected_branches.map(String) : r.branches.map((b) => String(b.id));
  const branches = r.branches.map((b) => {
    const id = txt(b?.id, 64);
    if (!id) throw bad('Every branch needs an id');
    const ok = b.ok !== false && Array.isArray(b.orders);
    // Personal data is dropped here, first: nothing after this line sees a customer or a cashier.
    const orders = ok ? b.orders.map((o) => R.cleanOrder(o)) : [];
    return { id, name_en: txt(b.name_en, 120) || '', name_ar: txt(b.name_ar, 120) || '', ok, error: ok ? null : txt(b.error, 80) || 'failed', orders };
  });
  // LazyWait driver-module deliveries (decision D1): { <branch id>: get_delivery_kpis result for that day and branch }.
  // Only the driver id, the name LazyWait shows and the counts are kept.
  let dispatch = null;
  if (r.dispatch && typeof r.dispatch === 'object') {
    dispatch = {};
    for (const [b, k] of Object.entries(r.dispatch)) {
      if (!k || !Array.isArray(k.by_driver) || k.complete === false) continue;
      const cnt = (v) => (Number.isInteger(v) && v >= 0 ? v : 0);
      dispatch[String(b).slice(0, 64)] = k.by_driver.filter((x) => x && x.driver_id).map((x) => ({ driver_id: String(x.driver_id).slice(0, 128),
        driver_name: R.isPhoneLike(x.driver_name) ? R.maskDigits(x.driver_name) : txt(x.driver_name, 120), deliveries: cnt(x.deliveries), delivered: cnt(x.delivered), canceled: cnt(x.canceled) }));
    }
  }
  return { ...r, retrievedMs, startedMs, expected, branches, dispatch };
}

// ───────────────────────── counting ─────────────────────────
/** Class × status per branch and per (branch, exact driver) for the orders created in [dayStart, cutoff]. */
function count(orders, startMs, cutoffMs) {
  const byBranch = new Map(), byDriver = new Map();
  for (const o of orders) {
    if (o.createdMs < startMs || o.createdMs > cutoffMs) continue;
    const k = `${o.lw_branch}\u0001${o.class}\u0001${o.status}`;
    byBranch.set(k, (byBranch.get(k) || 0) + 1);
    if (o.class === 'DRV') {
      const dk = `${o.lw_branch}\u0001${o.driver}`;
      const d = byDriver.get(dk) || { lw_branch: o.lw_branch, driver: o.driver, P: 0, O: 0, V: 0, R: 0, U: 0, origin: {} };
      d[o.status] += 1;
      if (o.status === 'P' || o.status === 'O') d.origin[o.source || '?'] = (d.origin[o.source || '?'] || 0) + 1;
      byDriver.set(dk, d);
    }
  }
  return { byBranch, byDriver };
}

function writeSnapshot(db, { op_date, slot, runId, kind, status, retrievedAt, branchesOk, branchesFailed, orders, origin = 'connector', dispatch = null }) {
  const start = R.dayStart(op_date);
  const cut = R.cutoff(op_date, slot);
  const existing = db.prepare('SELECT snap_key FROM dt_snapshots WHERE op_date=? AND slot=?').all(op_date, slot).map((x) => x.snap_key);
  const base = `${op_date}/${slotKey(slot)}`;
  let key = base, n = 1;
  while (existing.includes(key)) key = `${base}_r${++n}`;
  const final = slot === '01:00' && status === 'success' && cut === R.dayEnd(op_date) ? 1 : 0;
  const after = orders.filter((o) => o.createdMs > cut && o.createdMs < R.dayEnd(op_date)).length;
  const id = Number(db.prepare(`INSERT INTO dt_snapshots (snap_key, op_date, slot, run_id, kind, status, origin, retrieved_at, cutoff, final, branches_ok, branches_failed, rules_version, after_cutoff, dispatch_branches)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(key, op_date, slot, runId, kind, status, origin, retrievedAt, iso(cut), final,
    JSON.stringify(branchesOk), JSON.stringify(branchesFailed), R.RULES_VERSION, after, dispatch ? JSON.stringify(Object.keys(dispatch)) : null).lastInsertRowid);
  const { byBranch, byDriver } = count(orders, start, cut);
  const insB = db.prepare('INSERT INTO dt_snap_branch (snapshot_id, lw_branch, class, status, n) VALUES (?,?,?,?,?)');
  for (const [k, n2] of byBranch) { const [b, c, s] = k.split('\u0001'); insB.run(id, b, c, s, n2); }
  const insD = db.prepare('INSERT INTO dt_snap_driver (snapshot_id, lw_branch, driver, p, o, v, r, origin) VALUES (?,?,?,?,?,?,?,?)');
  for (const d of byDriver.values()) insD.run(id, d.lw_branch, d.driver, d.P, d.O, d.V, d.R, JSON.stringify(d.origin));
  if (dispatch) {
    const insX = db.prepare('INSERT INTO dt_snap_dispatch (snapshot_id, lw_branch, driver_id, driver_name, deliveries, delivered, canceled) VALUES (?,?,?,?,?,?,?)');
    for (const [b, rows] of Object.entries(dispatch)) for (const x of rows) insX.run(id, b, x.driver_id, x.driver_name, x.deliveries, x.delivered, x.canceled);
  }
  return { id, key, kind, status, final };
}

// ───────────────────────── one retrieval ─────────────────────────
/**
 * Takes one retrieval of a day and stores it. Returns what was written.
 *   { op_date, slot, trigger, started_at, retrieved_at, requests, expected_branches: [ids],
 *     branches: [{ id, name_en, name_ar, ok, error, orders: [list_orders rows, with staff_present / payments for generic deliveries] }],
 *     channel_sales: { <branch id>: get_channel_sales result for op_date } (optional, for the reconciliation) }
 */
function ingest(db, user, raw) {
  const r = readRetrieval(raw);
  const at = now();
  const okIds = r.branches.filter((b) => b.ok).map((b) => b.id);
  const failed = r.expected.filter((id) => !okIds.includes(id));
  const outcome = !okIds.length ? 'failed' : failed.length ? 'partial' : 'success';
  return db.tx(() => {
    for (const b of r.branches) {
      if (b.name_en || b.name_ar) {
        db.prepare(`INSERT INTO dt_branch_names (lw_branch, name_en, name_ar, first_seen, last_seen) VALUES (?,?,?,?,?)
          ON CONFLICT (lw_branch, name_en, name_ar) DO UPDATE SET last_seen=excluded.last_seen`).run(b.id, b.name_en, b.name_ar, r.retrieved_at, r.retrieved_at);
      }
      db.prepare('INSERT OR IGNORE INTO lw_branches (lw_id, name_en, name_ar, seen_at) VALUES (?,?,?,?)').run(b.id, b.name_en || null, b.name_ar || null, at);
    }
    const runIns = (outcomeX, extra = {}) => Number(db.prepare(`INSERT INTO dt_runs (op_date, slot, trigger, started_at, finished_at, retrieved_at, outcome, error_code,
      branches_ok, branches_failed, requests, orders, remarks, created_by) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(r.op_date, r.slot, r.trigger,
      iso(r.startedMs), at, iso(r.retrievedMs), outcomeX, extra.error || null, JSON.stringify(okIds), JSON.stringify(failed),
      Number.isFinite(r.requests) ? r.requests : null, extra.orders ?? null, txt(r.notes, 500), user?.id ?? null).lastInsertRowid);
    if (outcome === 'failed') {
      const runId = runIns('failed', { error: txt(r.error_code, 40) || 'NO_BRANCH_ANSWERED', orders: 0 });
      return { run_id: runId, outcome, snapshots: [] };
    }
    // A slot cannot be built before its time has come: its cutoff would be in the future.
    if (R.slotAt(r.op_date, r.slot) > r.retrievedMs) throw bad(`Slot ${r.slot} of ${r.op_date} has not happened yet at ${iso(r.retrievedMs)}`);

    // Orders: classify, keep the ones with a usable ref and time.
    const orders = [];
    const problems = [];
    for (const b of r.branches.filter((x) => x.ok)) {
      for (const o of b.orders) {
        const ref = txt(o.order_ref, 128);
        const createdMs = Date.parse(o.date);
        if (!ref || !Number.isFinite(createdMs)) { problems.push('order without a ref or a date'); continue; }
        if (o.branch_id && String(o.branch_id) !== b.id) { problems.push(`order ${ref.slice(0, 20)} listed under another branch`); continue; }
        const c = R.classify(o);
        orders.push({ lw_branch: b.id, order_ref: ref, order_number: txt(o.order_number, 40), createdMs, created_at: iso(createdMs), op_date: R.opDate(createdMs),
          order_type: txt(c.type, 200), source: txt(o.source, 40), status: R.statusCode(o.status), fulfillment_status: txt(o.fulfillment_status, 40),
          total_h: halalas(o.total), subtotal_h: halalas(o.subtotal), vat_h: halalas(o.vat), discount_h: halalas(o.discount), tip_h: halalas(o.tip),
          class: c.cls, flag: c.flag, driver: c.driver, staff_present: o.staff_present === true ? 1 : o.staff_present === false ? 0 : null });
      }
    }
    const runId = runIns(outcome, { orders: orders.length });

    // Current state and events.
    const prevCut = db.prepare("SELECT MAX(cutoff) c FROM dt_snapshots WHERE op_date=? AND cutoff < ?").get(r.op_date, iso(R.cutoff(r.op_date, r.slot)))?.c;
    const prevCutMs = prevCut ? Date.parse(prevCut) : null;
    const get = db.prepare('SELECT status, class, driver, gone FROM dt_orders WHERE lw_branch=? AND order_ref=?');
    const ev = db.prepare('INSERT INTO dt_order_events (lw_branch, order_ref, op_date, run_id, kind, old_value, new_value, at) VALUES (?,?,?,?,?,?,?,?)');
    const up = db.prepare(`INSERT INTO dt_orders (lw_branch, order_ref, order_number, created_at, op_date, order_type, source, status, fulfillment_status,
        total_h, subtotal_h, vat_h, discount_h, tip_h, class, flag, driver, staff_present, gone, first_seen, last_seen, rules_version)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,0,?,?,?)
      ON CONFLICT (lw_branch, order_ref) DO UPDATE SET order_number=excluded.order_number, order_type=excluded.order_type, source=excluded.source,
        status=excluded.status, fulfillment_status=excluded.fulfillment_status, total_h=excluded.total_h, subtotal_h=excluded.subtotal_h, vat_h=excluded.vat_h,
        discount_h=excluded.discount_h, tip_h=excluded.tip_h, class=excluded.class, flag=excluded.flag, driver=excluded.driver,
        staff_present=COALESCE(excluded.staff_present, dt_orders.staff_present), gone=0, last_seen=excluded.last_seen, rules_version=excluded.rules_version`);
    const seen = new Set();
    let events = 0;
    for (const o of orders) {
      seen.add(`${o.lw_branch}\u0001${o.order_ref}`);
      const old = get.get(o.lw_branch, o.order_ref);
      const e = (kind, a, b) => { ev.run(o.lw_branch, o.order_ref, o.op_date, runId, kind, a, b, at); events++; };
      if (!old) e(prevCutMs !== null && o.op_date === r.op_date && o.createdMs <= prevCutMs ? 'late' : 'new', null, `${o.class}/${o.status}`);
      else {
        if (old.status !== o.status) e('status', old.status, o.status);
        if (old.class !== o.class) e('class', old.class, o.class);
        if ((old.driver || null) !== (o.driver || null)) e('reassigned', old.driver, o.driver);
      }
      up.run(o.lw_branch, o.order_ref, o.order_number, o.created_at, o.op_date, o.order_type, o.source, o.status, o.fulfillment_status,
        o.total_h, o.subtotal_h, o.vat_h, o.discount_h, o.tip_h, o.class, o.flag, o.driver, o.staff_present, at, at, R.RULES_VERSION);
    }
    // Orders of this day that LazyWait no longer returns, for the branches that answered.
    const gone = db.prepare('UPDATE dt_orders SET gone=1, last_seen=last_seen WHERE lw_branch=? AND order_ref=?');
    for (const b of okIds) {
      for (const o of db.prepare('SELECT order_ref, class, status FROM dt_orders WHERE op_date=? AND lw_branch=? AND gone=0 AND created_at<=?').all(r.op_date, b, iso(r.retrievedMs))) {
        if (seen.has(`${b}\u0001${o.order_ref}`)) continue;
        ev.run(b, o.order_ref, r.op_date, runId, 'gone', `${o.class}/${o.status}`, null, at); events++;
        gone.run(b, o.order_ref);
      }
    }

    // Snapshots: this slot, then every earlier slot of the day that has none (or only a partial one, when this retrieval is complete).
    const dayOrders = orders.filter((o) => o.op_date === r.op_date);
    const lateness = Math.round((r.retrievedMs - R.slotAt(r.op_date, r.slot)) / 1000);
    const kind = R.snapshotKind(lateness, r.trigger === 'history' ? 'recovery' : r.trigger);
    const status = failed.length ? 'partial' : 'success';
    const common = { op_date: r.op_date, runId, status, retrievedAt: iso(r.retrievedMs), branchesOk: okIds, branchesFailed: failed, orders: dayOrders };
    // Dispatch figures are as of the retrieval and cannot be rebuilt for earlier hours, so only this slot's snapshot carries them.
    const snaps = [writeSnapshot(db, { ...common, slot: r.slot, kind, dispatch: r.dispatch })];
    for (const slot of R.SLOTS.slice(0, R.SLOTS.indexOf(r.slot))) {
      const have = db.prepare('SELECT status FROM dt_snapshots WHERE op_date=? AND slot=?').all(r.op_date, slot).map((x) => x.status);
      if (have.includes('success')) continue;
      if (have.includes('partial') && status !== 'success') continue;
      snaps.push(writeSnapshot(db, { ...common, slot, kind: 'recovered' }));
    }
    const recon = raw.channel_sales ? reconcile(db, r.op_date, runId, orders.filter((o) => o.op_date === r.op_date), raw.channel_sales, okIds) : null;
    return { run_id: runId, outcome, orders: orders.length, events, problems: [...new Set(problems)], snapshots: snaps, reconciliation: recon };
  });
}

// ───────────────────────── reconciliation against LazyWait's channel sales ─────────────────────────
// get_channel_sales gives, per order type, settled orders (paid), voids and refunds. Our P / V / R per exact type must match.
// The exact identity is still being checked on real days, so a difference is recorded and shown, never a hard stop.
function reconcile(db, op_date, runId, orders, channelSales, okIds) {
  const out = [];
  for (const b of okIds) {
    const cs = channelSales[b];
    if (!cs || !Array.isArray(cs.by_order_type)) continue;
    const ours = new Map();
    for (const o of orders.filter((x) => x.lw_branch === b)) {
      const k = R.trim(o.order_type);
      const m = ours.get(k) || { P: 0, V: 0, R: 0 };
      if (o.status in m) m[o.status] += 1;
      ours.set(k, m);
    }
    const diffs = [];
    const types = new Set([...ours.keys(), ...cs.by_order_type.map((t) => R.trim(t.order_type))]);
    for (const t of types) {
      const theirs = cs.by_order_type.find((x) => R.trim(x.order_type) === t) || { orders: 0, voids: 0, refunds: 0 };
      const m = ours.get(t) || { P: 0, V: 0, R: 0 };
      if (m.P !== (theirs.orders || 0) || m.V !== (theirs.voids || 0) || m.R !== (theirs.refunds || 0)) {
        diffs.push({ order_type: R.isPhoneLike(t) ? R.maskDigits(t) : t, ours: m, lazywait: { P: theirs.orders || 0, V: theirs.voids || 0, R: theirs.refunds || 0 } });
      }
    }
    db.prepare('INSERT INTO dt_recon (op_date, lw_branch, against, ok, detail, checked_at, run_id) VALUES (?,?,?,?,?,?,?)')
      .run(op_date, b, 'channel_sales', diffs.length ? 0 : 1, JSON.stringify(diffs), now(), runId);
    out.push({ lw_branch: b, ok: !diffs.length, differences: diffs.length });
  }
  return out;
}

// ───────────────────────── the old tracker's hourly files (decision D3) ─────────────────────────
// One file per day (data/day/<op_date>.json of the stand-alone tracker, schema 1/2). Only its snapshots are taken: per branch
// class × status, and per (branch, exact driver) P / O / V / R. They are stored as snapshots of origin "legacy" with their own
// kind (live, late, recovered, manual), so the real live hour-by-hour figures beat a later rebuild from LazyWait. 17 and 18 Dec
// 2026 are refused: the old LazyWait API saw almost none of those days' orders. A day already brought in is skipped.
const LEGACY_LAST_DAY = '2026-12-16';
const LEGACY_CLASSES = ['DRV', 'LWA', 'LOC', 'UNK', 'PCK', 'OTH'];
function importLegacyDay(db, user, f) {
  if (!f || typeof f !== 'object' || !R.isDate(f.op_date) || !f.snapshots || typeof f.snapshots !== 'object') throw bad('This is not a day file of the old driver tracker');
  const op_date = f.op_date;
  if (op_date > LEGACY_LAST_DAY) throw bad(`${op_date}: the old tracker's figures after ${LEGACY_LAST_DAY} are not valid (its LazyWait connection saw almost no orders)`);
  if (db.prepare("SELECT 1 FROM dt_snapshots WHERE op_date=? AND origin='legacy'").get(op_date)) return { op_date, skipped: true, snapshots: 0 };
  const snaps = Object.values(f.snapshots).filter((x) => x && R.SLOTS.includes(x.slot) && (x.status === 'success' || x.status === 'partial'))
    .sort((a, b) => R.SLOTS.indexOf(a.slot) - R.SLOTS.indexOf(b.slot) || String(a.retrieved_at).localeCompare(String(b.retrieved_at)));
  if (!snaps.length) throw bad(`${op_date}: the file has no snapshots`);
  return db.tx(() => {
    const at = now();
    const runId = Number(db.prepare(`INSERT INTO dt_runs (op_date, slot, trigger, started_at, finished_at, retrieved_at, outcome, branches_ok, branches_failed, orders, remarks, created_by)
      VALUES (?, NULL, 'legacy', ?, ?, NULL, 'success', '[]', '[]', NULL, ?, ?)`).run(op_date, at, at, `Old tracker file: ${snaps.length} snapshot(s)`, user?.id ?? null).lastInsertRowid);
    const insS = db.prepare(`INSERT INTO dt_snapshots (snap_key, op_date, slot, run_id, kind, status, origin, retrieved_at, cutoff, final, branches_ok, branches_failed, rules_version, after_cutoff)
      VALUES (?,?,?,?,?,?,'legacy',?,?,?,?,?,?,0)`);
    const insB = db.prepare('INSERT INTO dt_snap_branch (snapshot_id, lw_branch, class, status, n) VALUES (?,?,?,?,?)');
    const insD = db.prepare('INSERT INTO dt_snap_driver (snapshot_id, lw_branch, driver, p, o, v, r, origin) VALUES (?,?,?,?,?,?,?,?)');
    const used = new Set();
    for (const x of snaps) {
      const retrievedMs = Date.parse(x.retrieved_at);
      if (!Number.isFinite(retrievedMs)) continue;
      const kind = ['live', 'late', 'recovered', 'manual'].includes(x.kind) ? x.kind : 'recovered';
      let key = `${op_date}/${slotKey(x.slot)}_legacy`, n2 = 1;
      while (used.has(key)) key = `${op_date}/${slotKey(x.slot)}_legacy${++n2}`;
      used.add(key);
      const branches = Array.isArray(x.branches) ? x.branches : Object.values(x.branches || {});
      const ok = (x.branches_ok || branches.map((b) => b.id)).map(String);
      const failed = (x.branches_missing || []).map((b) => String(b?.id || b));
      const id = Number(insS.run(key, op_date, x.slot, runId, kind, x.status, iso(retrievedMs), iso(R.cutoff(op_date, x.slot)),
        x.final && x.slot === '01:00' && x.status === 'success' ? 1 : 0, JSON.stringify(ok), JSON.stringify(failed), txt(x.rules_version, 60) || 'legacy').lastInsertRowid);
      for (const b of branches) {
        const bid = txt(b?.id, 64);
        if (!bid) continue;
        if (b.name || b.name_ar) {
          db.prepare(`INSERT INTO dt_branch_names (lw_branch, name_en, name_ar, first_seen, last_seen) VALUES (?,?,?,?,?)
            ON CONFLICT (lw_branch, name_en, name_ar) DO UPDATE SET first_seen=MIN(dt_branch_names.first_seen, excluded.first_seen), last_seen=MAX(dt_branch_names.last_seen, excluded.last_seen)`)
            .run(bid, txt(b.name, 120) || '', txt(b.name_ar, 120) || '', iso(retrievedMs), iso(retrievedMs));
        }
        db.prepare('INSERT OR IGNORE INTO lw_branches (lw_id, name_en, name_ar, seen_at) VALUES (?,?,?,?)').run(bid, txt(b.name, 120), txt(b.name_ar, 120), at);
        for (const c of LEGACY_CLASSES) for (const st of ['P', 'O', 'V', 'R', 'U']) {
          const v = Number(b.classes?.[c]?.[st] || 0);
          if (v > 0) insB.run(id, bid, c, st, Math.round(v));
        }
        const seen = new Set();
        for (const d of Array.isArray(b.drivers) ? b.drivers : []) {
          const name = R.trim(d?.name);
          if (!name || R.isPhoneLike(name) || seen.has(name)) continue;
          seen.add(name);
          insD.run(id, bid, name, d.p | 0, d.o | 0, d.v | 0, d.r | 0, JSON.stringify(d.origin || {}));
        }
      }
    }
    return { op_date, snapshots: used.size };
  });
}

// ───────────────────────── a file of retrievals (history rebuild, or the collector while the ERP is offline) ─────────────────────────
function importFile(db, user, data) {
  seeOnly(user);
  // the old tracker's day files: one file, or { format: 'spicymeal.lwdrivers.legacy.v1', days: [...] }
  if (data && (data.snapshots || data.format === 'spicymeal.lwdrivers.legacy.v1')) {
    const days = data.snapshots ? [data] : Array.isArray(data.days) ? data.days : [];
    if (!days.length || days.length > 60) throw bad('Between 1 and 60 days per file');
    const results = days.map((d) => { try { return importLegacyDay(db, user, d); } catch (e) { if (e instanceof AppError) return { op_date: d?.op_date, error: e.message }; throw e; } });
    S.audit(db, user, 'DT_IMPORT_LEGACY', 'dt_snapshots', null, `Delivery drivers: ${results.length} day(s) of the old tracker brought in`, { results });
    return { results: results.map((r) => ({ ...r, slot: '', outcome: r.skipped ? 'already here' : r.error ? undefined : 'legacy' })) };
  }
  if (!data || data.format !== FORMAT) throw bad(`This is not a delivery-driver file (expected format “${FORMAT}”)`);
  if (!Array.isArray(data.retrievals) || !data.retrievals.length) throw bad('The file has no retrievals');
  if (data.retrievals.length > 100) throw bad('At most 100 retrievals per file');
  const results = data.retrievals.map((r) => {
    try { const x = ingest(db, user, r); return { op_date: r.op_date, slot: r.slot, outcome: x.outcome, orders: x.orders, snapshots: x.snapshots.length }; } catch (e) {
      if (e instanceof AppError) return { op_date: r?.op_date, slot: r?.slot, error: e.message };
      throw e;
    }
  });
  S.audit(db, user, 'DT_IMPORT', 'dt_runs', null, `Delivery drivers: ${results.length} retrieval(s) brought in`, { results });
  return { results };
}

// ───────────────────────── reading snapshots ─────────────────────────
function snapsOf(db, op_date) {
  return db.prepare('SELECT * FROM dt_snapshots WHERE op_date=? ORDER BY id').all(op_date);
}
/** {slot: canonical snapshot or null} for one day. */
function canonicalBySlot(db, op_date) {
  const all = snapsOf(db, op_date);
  return Object.fromEntries(R.SLOTS.map((s) => [s, R.canonical(all.filter((x) => x.slot === s))]));
}
function snapData(db, snap) {
  const branches = {};
  for (const x of db.prepare('SELECT lw_branch, class, status, n FROM dt_snap_branch WHERE snapshot_id=?').all(snap.id)) {
    const b = (branches[x.lw_branch] ||= {});
    (b[x.class] ||= {})[x.status] = x.n;
  }
  const drivers = db.prepare('SELECT lw_branch, driver, p, o, v, r, origin FROM dt_snap_driver WHERE snapshot_id=?').all(snap.id)
    .map((d) => ({ lw_branch: d.lw_branch, driver: d.driver, assigned: d.p + d.o, P: d.p, O: d.o, V: d.v, R: d.r, origin: JSON.parse(d.origin || '{}') }));
  const dispatchRead = snap.dispatch_branches ? parseList(snap.dispatch_branches) : null;
  const dispatch = dispatchRead ? db.prepare('SELECT lw_branch, driver_id, driver_name, deliveries, delivered, canceled FROM dt_snap_dispatch WHERE snapshot_id=?').all(snap.id).map((x) => ({ ...x })) : null;
  return { branches, drivers, dispatch, dispatch_branches: dispatchRead, branches_ok: parseList(snap.branches_ok), branches_failed: parseList(snap.branches_failed) };
}
const n = (m, c, s) => m?.[c]?.[s] || 0;
/** The figures of one branch from its class × status counts. */
function metrics(m) {
  const po = (c) => n(m, c, 'P') + n(m, c, 'O');
  const drvUnk = po('DRV') + po('UNK');
  return {
    assigned: po('DRV'), paid: n(m, 'DRV', 'P'), open: n(m, 'DRV', 'O'), void: n(m, 'DRV', 'V'), refund: n(m, 'DRV', 'R'),
    delivery_total: DELIVERY.reduce((t, c) => t + po(c), 0),
    channels: Object.fromEntries(DELIVERY.map((c) => [c, po(c)])),
    pickups: po('PCK'),
    coverage: drvUnk ? po('DRV') / drvUnk : null,
    matrix: m || {},
  };
}
function addMetrics(a, b) {
  const out = { assigned: a.assigned + b.assigned, paid: a.paid + b.paid, open: a.open + b.open, void: a.void + b.void, refund: a.refund + b.refund,
    delivery_total: a.delivery_total + b.delivery_total, pickups: a.pickups + b.pickups, channels: {}, matrix: {} };
  for (const c of DELIVERY) out.channels[c] = (a.channels[c] || 0) + (b.channels[c] || 0);
  for (const src of [a.matrix, b.matrix]) for (const [c, st] of Object.entries(src)) for (const [s, v] of Object.entries(st)) ((out.matrix[c] ||= {})[s] = (out.matrix[c][s] || 0) + v);
  const du = out.channels.DRV + out.channels.UNK;
  out.coverage = du ? out.channels.DRV / du : null;
  return out;
}
const ZERO = () => metrics({});

/** Driver-module deliveries per branch from a snapshot's dispatch rows. */
function dispatchByBranch(rows) {
  const out = {};
  for (const x of rows || []) {
    const b = (out[x.lw_branch] ||= { deliveries: 0, delivered: 0, canceled: 0, drivers: 0 });
    b.deliveries += x.deliveries; b.delivered += x.delivered; b.canceled += x.canceled; b.drivers += 1;
  }
  return out;
}
/** Dispatch coverage (D5, LazyWait dispatch): deliveries not canceled ÷ own-fleet delivery orders (DRV + UNK, paid or open). */
const dispatchCoverage = (disp, m) => { const own = m.channels.DRV + m.channels.UNK; return disp && own ? (disp.deliveries - disp.canceled) / own : null; };

function branchNames(db) {
  const out = {};
  for (const b of db.prepare('SELECT lw_id, name_en, name_ar, ignored FROM lw_branches').all()) out[b.lw_id] = { name_en: b.name_en, name_ar: b.name_ar, ignored: !!b.ignored };
  return out;
}

// ───────────────────────── a day ─────────────────────────
/** One operational day: the 13 slots (missing / live / late / recovered), cumulative and new per hour, the day's figures. */
function day(db, user, query = {}) {
  seeOnly(user);
  const op_date = R.isDate(query.date) ? query.date : S.addDays(S.today(), -1);
  const branchF = query.branch ? String(query.branch) : null;
  const canon = canonicalBySlot(db, op_date);
  const slots = [];
  let prev = null, latest = null, latestDispatch = null;
  for (const slot of R.SLOTS) {
    const s = canon[slot];
    if (!s) { slots.push({ slot, state: 'missing' }); continue; }
    const d = snapData(db, s);
    const ids = branchF ? [branchF].filter((b) => d.branches_ok.includes(b)) : d.branches_ok;
    const tot = ids.reduce((t, b) => addMetrics(t, metrics(d.branches[b])), ZERO());
    let fresh = null;
    if (prev) {
      // new in this hour: compare the same branches only
      const same = ids.filter((b) => prev.d.branches_ok.includes(b));
      const now2 = same.reduce((t, b) => addMetrics(t, metrics(d.branches[b])), ZERO());
      const was = same.reduce((t, b) => addMetrics(t, metrics(prev.d.branches[b])), ZERO());
      fresh = { since: prev.slot, assigned: now2.assigned - was.assigned, paid: now2.paid - was.paid, delivery_total: now2.delivery_total - was.delivery_total, branches: same.length };
    }
    const db2 = d.dispatch ? Object.entries(dispatchByBranch(d.dispatch)).filter(([b]) => !branchF || b === branchF).reduce((t, [, v]) => t + v.deliveries - v.canceled, 0) : null;   // canceled ones left out, as in every dispatch total
    slots.push({ slot, state: s.kind, status: s.status, retrieved_at: s.retrieved_at, final: !!s.final, branches_failed: d.branches_failed, total: tot, new: fresh, dispatched: db2 });
    prev = { slot, d };
    latest = { s, d };
    if (d.dispatch) latestDispatch = { s, d };
  }
  if (!latest) return { op_date, rules_version: R.RULES_VERSION, slots, complete: false, branches: [], drivers: [], total: null, names: branchNames(db) };
  const { s, d } = latest;
  const ids = (branchF ? [branchF] : Object.keys(d.branches).concat(d.branches_ok)).filter((v, i, a) => a.indexOf(v) === i && d.branches_ok.includes(v));
  const dispByB = latestDispatch ? dispatchByBranch(latestDispatch.d.dispatch) : {};
  const branches = ids.map((b) => { const m = metrics(d.branches[b]); return { lw_branch: b, ...m, dispatch: dispByB[b] || null, dispatch_coverage: dispatchCoverage(dispByB[b], m) }; });
  const drivers = d.drivers.filter((x) => !branchF || x.lw_branch === branchF).sort((a, b) => b.assigned - a.assigned || a.driver.localeCompare(b.driver));
  // LazyWait dispatch (D1): as of its own retrieval; the slot it was read at is shown, since earlier hours cannot be rebuilt.
  const dispatch = latestDispatch ? { as_of: { slot: latestDispatch.s.slot, retrieved_at: latestDispatch.s.retrieved_at, final: !!latestDispatch.s.final },
    branches_read: latestDispatch.d.dispatch_branches,
    drivers: latestDispatch.d.dispatch.filter((x) => !branchF || x.lw_branch === branchF).sort((a, b) => b.deliveries - a.deliveries || String(a.driver_name).localeCompare(String(b.driver_name))) } : null;
  return {
    dispatch,
    op_date, rules_version: s.rules_version, as_of: { slot: s.slot, kind: s.kind, status: s.status, retrieved_at: s.retrieved_at, final: !!s.final },
    complete: !!s.final, branches_failed: d.branches_failed, slots, branches, drivers,
    total: branches.reduce((t, b) => addMetrics(t, b), ZERO()), names: branchNames(db),
  };
}

// ───────────────────────── a date range (monthly and any range) ─────────────────────────
/** Per branch, per (branch, exact driver), per day, and company totals. Each day is its latest canonical snapshot; incomplete days are labelled. */
function range(db, user, query = {}) {
  seeOnly(user);
  const to = R.isDate(query.to) ? query.to : S.addDays(S.today(), -1);
  const from = R.isDate(query.from) ? query.from : `${to.slice(0, 7)}-01`;
  if (from > to) throw bad('The start date is after the end date');
  if ((Date.parse(to) - Date.parse(from)) / 864e5 > 400) throw bad('At most 400 days at a time');
  const branchF = query.branch ? String(query.branch) : null;
  const driverF = query.driver !== undefined && query.driver !== '' ? String(query.driver) : null;   // exact name, never matched loosely
  const days = [];
  const perBranch = new Map(), perDriver = new Map(), perDispatch = new Map();
  for (let d = from; d <= to; d = R.addDays(d, 1)) {
    const all = snapsOf(db, d);
    let best = null;
    for (let i = R.SLOTS.length - 1; i >= 0 && !best; i--) best = R.canonical(all.filter((x) => x.slot === R.SLOTS[i]));
    if (!best) { days.push({ op_date: d, state: 'missing' }); continue; }
    const data = snapData(db, best);
    const ids = data.branches_ok.filter((b) => !branchF || b === branchF);
    const byB = ids.map((b) => ({ lw_branch: b, ...metrics(data.branches[b]) }));
    const tot = byB.reduce((t, b) => addMetrics(t, b), ZERO());
    const complete = !!best.final;
    days.push({ op_date: d, state: complete ? 'complete' : 'incomplete', as_of: best.slot, kind: best.kind, branches_failed: data.branches_failed, total: tot,
      branches: byB.map((b) => ({ lw_branch: b.lw_branch, assigned: b.assigned, paid: b.paid, delivery_total: b.delivery_total, coverage: b.coverage })) });
    for (const b of byB) {
      const e = perBranch.get(b.lw_branch) || { lw_branch: b.lw_branch, ...ZERO(), days: 0, complete_days: 0 };
      const sum = addMetrics(e, b);
      perBranch.set(b.lw_branch, { ...e, ...sum, days: e.days + 1, complete_days: e.complete_days + (complete ? 1 : 0) });
    }
    // dispatch: the day's latest snapshot that read it; complete only when that is the final snapshot
    let dsnap = null;
    for (let i = R.SLOTS.length - 1; i >= 0 && !dsnap; i--) dsnap = R.canonical(all.filter((x) => x.slot === R.SLOTS[i] && x.dispatch_branches));
    const dday = dsnap ? snapData(db, dsnap) : null;
    days[days.length - 1].dispatch = dday ? { as_of: dsnap.slot, final: !!dsnap.final, deliveries: dday.dispatch.filter((x) => !branchF || x.lw_branch === branchF).reduce((t, x) => t + x.deliveries - x.canceled, 0) } : null;
    for (const x of dday ? dday.dispatch : []) {
      if (branchF && x.lw_branch !== branchF) continue;
      const k = `${x.lw_branch}\u0001${x.driver_id}`;
      const e = perDispatch.get(k) || { lw_branch: x.lw_branch, driver_id: x.driver_id, driver_name: x.driver_name, deliveries: 0, delivered: 0, canceled: 0, days_active: 0, first_day: null, last_day: null };
      e.deliveries += x.deliveries; e.delivered += x.delivered; e.canceled += x.canceled; e.driver_name = x.driver_name || e.driver_name;
      if (x.deliveries) { e.days_active += 1; e.first_day ||= d; e.last_day = d; }
      perDispatch.set(k, e);
    }
    for (const x of data.drivers) {
      if (branchF && x.lw_branch !== branchF) continue;
      if (driverF !== null && x.driver !== driverF) continue;
      const k = `${x.lw_branch}\u0001${x.driver}`;
      const e = perDriver.get(k) || { lw_branch: x.lw_branch, driver: x.driver, assigned: 0, P: 0, O: 0, V: 0, R: 0, days_active: 0, first_day: d, last_day: d, by_day: {} };
      e.assigned += x.assigned; e.P += x.P; e.O += x.O; e.V += x.V; e.R += x.R;
      if (x.assigned) { e.days_active += 1; e.last_day = d; if (!e.first_active) e.first_active = d; }
      e.by_day[d] = { assigned: x.assigned, P: x.P };
      perDriver.set(k, e);
    }
  }
  const completeDays = days.filter((d) => d.state === 'complete');
  const total = completeDays.concat(days.filter((d) => d.state === 'incomplete')).reduce((t, d) => addMetrics(t, d.total), ZERO());
  const completeTotal = completeDays.reduce((t, d) => addMetrics(t, d.total), ZERO());
  return {
    from, to, rules_version: R.RULES_VERSION, days,
    complete_days: completeDays.length, incomplete_days: days.filter((d) => d.state === 'incomplete').length, missing_days: days.filter((d) => d.state === 'missing').length,
    total,
    // averages use complete days only, never filled-in days
    average_per_complete_day: completeDays.length ? { assigned: completeTotal.assigned / completeDays.length, delivery_total: completeTotal.delivery_total / completeDays.length } : null,
    branches: [...perBranch.values()].sort((a, b) => b.assigned - a.assigned),
    drivers: [...perDriver.values()].map((e) => ({ ...e, first_day: e.first_active || null, last_day: e.first_active ? e.last_day : null, first_active: undefined }))
      .sort((a, b) => b.assigned - a.assigned || a.driver.localeCompare(b.driver)),
    dispatch_drivers: [...perDispatch.values()].sort((a, b) => b.deliveries - a.deliveries),
    names: branchNames(db),
  };
}

// ───────────────────────── registry, data quality, collection monitoring ─────────────────────────
/** Per (branch, exact name), computed from the stored orders; never edited by hand. */
function registry(db, user) {
  seeOnly(user);
  return db.prepare(`SELECT lw_branch, driver, MIN(created_at) first_order, MAX(created_at) last_order, COUNT(DISTINCT op_date) days_active,
      SUM(status='P') p, SUM(status='O') o, SUM(status='V') v, SUM(status='R') r
    FROM dt_orders WHERE class='DRV' AND gone=0 GROUP BY lw_branch, driver ORDER BY lw_branch, driver`).all();
}
function quality(db, user, query = {}) {
  seeOnly(user);
  const to = R.isDate(query.to) ? query.to : S.addDays(S.today(), -1);
  const from = R.isDate(query.from) ? query.from : to;
  const flags = db.prepare(`SELECT op_date, lw_branch, flag, class, COUNT(*) n FROM dt_orders WHERE op_date BETWEEN ? AND ? AND flag IS NOT NULL AND gone=0
    GROUP BY op_date, lw_branch, flag, class ORDER BY op_date, lw_branch`).all(from, to);
  const names = db.prepare(`SELECT driver FROM dt_orders WHERE class='DRV' AND op_date BETWEEN ? AND ?
    UNION SELECT d.driver FROM dt_snap_driver d JOIN dt_snapshots s ON s.id=d.snapshot_id WHERE s.op_date BETWEEN ? AND ?`).all(from, to, from, to);
  const fulfillment = db.prepare('SELECT fulfillment_status v, COUNT(*) n FROM dt_orders WHERE op_date BETWEEN ? AND ? GROUP BY fulfillment_status').all(from, to);
  const recon = db.prepare(`SELECT * FROM dt_recon WHERE op_date BETWEEN ? AND ? AND id IN (SELECT MAX(id) FROM dt_recon GROUP BY op_date, lw_branch, against) ORDER BY op_date, lw_branch`)
    .all(from, to).map((x) => ({ ...x, detail: JSON.parse(x.detail) }));
  // the old tracker against the LazyWait rebuild, per day and branch (final snapshots of each origin)
  const legacy = [];
  for (let d = from; d <= to; d = R.addDays(d, 1)) {
    const fin = (origin) => db.prepare("SELECT * FROM dt_snapshots WHERE op_date=? AND origin=? AND slot='01:00' AND status='success' ORDER BY id DESC LIMIT 1").get(d, origin);
    const a = fin('legacy'), b = fin('connector');
    if (!a || !b) continue;
    const A = snapData(db, a), B = snapData(db, b);
    for (const br of [...new Set([...Object.keys(A.branches), ...Object.keys(B.branches)])]) {
      const x = metrics(A.branches[br]), y = metrics(B.branches[br]);
      const diff = ['paid', 'open', 'void', 'refund', 'pickups', 'delivery_total'].filter((k) => x[k] !== y[k]).map((k) => ({ what: k, legacy: x[k], lazywait: y[k] }));
      if (diff.length) legacy.push({ op_date: d, lw_branch: br, differences: diff });
    }
  }
  return { from, to, flags, legacy_vs_lazywait: legacy, similar_names: R.similarPairs(names.map((x) => x.driver)), fulfillment_statuses: fulfillment, reconciliation: recon };
}
function monitoring(db, user, query = {}) {
  seeOnly(user);
  const to = R.isDate(query.to) ? query.to : S.today();
  const from = R.isDate(query.from) ? query.from : R.addDays(to, -6);
  const runs = db.prepare('SELECT * FROM dt_runs WHERE op_date BETWEEN ? AND ? ORDER BY id DESC LIMIT 500').all(from, to)
    .map((x) => ({ ...x, branches_ok: parseList(x.branches_ok), branches_failed: parseList(x.branches_failed) }));
  const grid = [];
  for (let d = from; d <= to; d = R.addDays(d, 1)) {
    const c = canonicalBySlot(db, d);
    grid.push({ op_date: d, slots: R.SLOTS.map((s) => (c[s] ? { slot: s, kind: c[s].kind, status: c[s].status, late_s: Math.round((Date.parse(c[s].retrieved_at) - R.slotAt(d, s)) / 1000) } : { slot: s, kind: 'missing' })) });
  }
  return { from, to, runs, grid, names: branchNames(db) };
}

module.exports = { FORMAT, canSee, ingest, importFile, importLegacyDay, reconcile, day, range, registry, quality, monitoring, canonicalBySlot, metrics, internal: { count, snapData } };
