'use strict';
// Delivery drivers (LazyWait): the hourly collector and the history rebuild. Reads LazyWait through a read-only source
// (lwsource.readOnly) and hands each retrieval to drivertrack.ingest.
//
// One run: resolve the slot → page list_orders for the day, branch by branch → get_order for the generic deliveries whose class
// needs it (payments, staff yes/no) → LazyWait dispatch per branch (get_delivery_kpis) → channel sales per branch at the 01:00 slot
// (reconciliation) → ingest (drops personal data, classifies, updates orders and events, writes the snapshot, rebuilds missing
// slots). Then, if the previous day has missing slots, a second retrieval of the previous day rebuilds them.
// A branch that fails after retries makes the snapshot partial; a run where every branch fails writes a failed run record only.
// LazyWait's list_orders day is the Riyadh calendar day (checked 19 Dec 2026: an 18 Dec list ends at 23:58 Riyadh time).
const DT = require('./drivertrack');
const R = require('./dtrules');
const LW = require('./lwsource');

const MAX_DETAIL = 400;          // get_order calls per run, at most
const STORE_WAIT_MIN = 15;
const STORE_RUN_WAIT_MIN = 55;  // …and a pass that has started but not finished, this long (reading LazyWait directly would not fit one call on Vercel)       // a scheduled slot waits this long for the shared store's hourly pass, then reads LazyWait itself

// The driver brief allows only these LazyWait calls. lwsource.readOnly may allow more for other modules (Sales Intelligence);
// the driver collector sees only the methods below, so nothing else can be called from here.
const DRIVER_METHODS = Object.freeze(['listBranches', 'listOrdersPage', 'getOrder', 'channelSales', 'deliveryKpis']);
function driverOnly(source) {
  if (!source) return source;
  const out = {};
  for (const m of DRIVER_METHODS) if (typeof source[m] === 'function') out[m] = source[m].bind(source);
  return Object.freeze(out);
}

// The shared LazyWait orders store (lw_orders, filled by lwsync.js). Columns are named one by one: the store also keeps the
// cashier's name for other screens, and this module must never read it (driver brief: no staff names).
const STORE_COLS = `order_ref, order_number, created_utc, lw_branch, lw_status, fulfillment_status, order_type_raw, source,
  total_h, subtotal_h, tax_n, discount_p, tip_h, staff_present, detail_at, origin`;
const STORE_ORDERS_SQL = `SELECT ${STORE_COLS} FROM lw_orders WHERE cal_date = ? AND lw_branch = ?`;
const STORE_ORDERS_LISTED_SQL = `SELECT ${STORE_COLS}, last_listed_at FROM lw_orders WHERE cal_date = ? AND lw_branch = ?`;
const STORE_PAYMENTS_SQL = 'SELECT method FROM lw_order_payments WHERE order_ref = ? ORDER BY seq';

const hasColumn = (db, t, c) => (db.isPostgres
  ? !!db.prepare('SELECT 1 FROM information_schema.columns WHERE table_schema=current_schema() AND table_name=? AND column_name=?').get(t, c)
  : db.prepare(`PRAGMA table_info(${t})`).all().some((x) => x.name === c));
const hasTable = (db, t) => !!(db.isPostgres
  ? db.prepare("SELECT 1 FROM information_schema.tables WHERE table_schema=current_schema() AND table_name=?").get(t)
  : db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(t));
/** The shared store's latest hourly pass that covers this slot (started at or after the slot's time). */
function storeRun(db, op_date, slot) {
  if (!hasTable(db, 'lw_orders') || !hasTable(db, 'lw_sync_runs')) return null;
  const at = new Date(R.slotAt(op_date, slot)).toISOString();
  const fb = hasColumn(db, 'lw_sync_runs', 'failed_branches') ? 'failed_branches' : 'NULL AS failed_branches';
  return db.prepare(`SELECT id, started_at, finished_at, status, ${fb} FROM lw_sync_runs WHERE kind='HOURLY' AND started_at >= ?
    AND date_from <= ? AND date_to >= ? ORDER BY id DESC LIMIT 1`).get(at, op_date, op_date) || null;
}
/** Can this pass feed the slot? OK: yes. PARTIAL: only when it names the failed branch-days (those branches are then missing). */
function storeUsable(run, op_date) {
  if (!run || !run.finished_at) return null;
  if (run.status === 'OK') return { failed: new Set() };
  if (run.status !== 'PARTIAL' || !run.failed_branches) return null;
  let list;
  try { list = JSON.parse(run.failed_branches); } catch { return null; }
  if (!Array.isArray(list) || !list.every((x) => x && typeof x.lw_branch === 'string')) return null;
  return { failed: new Set(list.filter((x) => x.day === op_date).map((x) => x.lw_branch)) };
}
const fromUnits = (v, scale) => (v == null ? undefined : Number(v) / 10 ** scale);
/** A store row → the same cleaned order shape that list_orders + get_order give the collector (no personal data in either). */
function storeOrder(db, row) {
  const o = {
    order_ref: row.order_ref, order_number: row.order_number ?? undefined, date: row.created_utc, branch_id: row.lw_branch,
    status: row.lw_status ?? undefined, fulfillment_status: row.fulfillment_status ?? undefined, order_type: row.order_type_raw ?? undefined,
    source: row.source ?? undefined, total: fromUnits(row.total_h, 2), subtotal: fromUnits(row.subtotal_h, 2), vat: fromUnits(row.tax_n, 9),
    discount: fromUnits(row.discount_p, 12), tip: fromUnits(row.tip_h, 2),
  };
  if (row.detail_at) {
    if (row.staff_present === 0 || row.staff_present === 1) o.staff_present = row.staff_present === 1;
    o.payments = db.prepare(STORE_PAYMENTS_SQL).all(row.order_ref).map((p) => ({ method: p.method }));
  }
  for (const k of Object.keys(o)) if (o[k] === undefined) delete o[k];
  return R.cleanOrder(o);
}

const MAX_PAGES = 80;            // per branch and day (about 31 pages a day for all branches together)

async function retrieve(source, op_date, slot, trigger, { sleep, nowMs = () => Date.now(), store = null } = {}) {
  const startedAt = new Date(nowMs()).toISOString();
  let requests = 0;
  const retry = (fn) => LW.withRetry(async () => { requests++; return fn(); }, sleep ? { sleep } : {});
  const list = await retry(() => source.listBranches());
  const branchList = (list?.branches || list || []).filter((b) => b && (b.branch_id || b.id) && b.is_active !== false);
  const branches = [];
  let details = 0;
  for (const b of branchList) {
    const id = String(b.branch_id || b.id);
    const entry = { id, name_en: b.name || b.name_en || '', name_ar: b.name_ar || '' };
    try {
      const orders = [];
      if (store) {
        // the store's pass read this branch: its rows are this branch's list, details included. A branch-day the pass could not
        // read is missing here too. An order that pass did not return any more (older last_listed_at) is left out, so it is "gone".
        if (store.failed.has(id)) throw Object.assign(new Error('store branch failed'), { code: 'store_branch_failed' });
        for (const row of store.db.prepare(store.listed ? STORE_ORDERS_LISTED_SQL : STORE_ORDERS_SQL).all(op_date, id)) {
          if (store.listed && row.last_listed_at && row.last_listed_at < store.run.started_at) continue;
          orders.push(storeOrder(store.db, row));
        }
        entry.ok = true; entry.orders = orders;
        branches.push(entry);
        continue;
      }
      let cursor = null, pages = 0;
      do {
        const page = await retry(() => source.listOrdersPage(op_date, op_date, cursor, id));
        for (const o of page?.orders || []) orders.push(R.cleanOrder(o));     // personal data dropped as soon as it arrives
        cursor = page?.next_cursor || null;
        if (++pages > MAX_PAGES) throw new Error('too many pages');
      } while (cursor);
      for (const o of orders) {
        if (!R.needsDetail(o) || details >= MAX_DETAIL) continue;
        details++;
        try {
          const full = await retry(() => source.getOrder(o.order_ref));
          const c = R.cleanOrder({ ...full, order_ref: o.order_ref });
          if (c.staff_present !== undefined) o.staff_present = c.staff_present;
          if (c.payments) o.payments = c.payments;
        } catch { /* left without detail: classified as "detail could not be read", never guessed */ }
      }
      entry.ok = true; entry.orders = orders;
    } catch (e) {
      if (e instanceof LW.RefusedTool) throw e;
      entry.ok = false; entry.error = String(e.code || 'read_failed').slice(0, 40);
    }
    branches.push(entry);
  }
  const retrieval = { op_date, slot, trigger, started_at: startedAt, expected_branches: branchList.map((b) => String(b.branch_id || b.id)), branches };
  // LazyWait dispatch (D1) per branch: as of now. A branch whose dispatch cannot be read is simply left out.
  retrieval.dispatch = {};
  for (const b of branches.filter((x) => x.ok)) {
    try { retrieval.dispatch[b.id] = await retry(() => source.deliveryKpis(op_date, op_date, b.id)); } catch (e) { if (e instanceof LW.RefusedTool) throw e; }
  }
  if (slot === '01:00') {
    retrieval.channel_sales = {};
    for (const b of branches.filter((x) => x.ok)) {
      try { retrieval.channel_sales[b.id] = await retry(() => source.channelSales(op_date, op_date, b.id)); } catch (e) { if (e instanceof LW.RefusedTool) throw e; }
    }
  }
  // orders read from the store are as of the store's pass, not as of now
  retrieval.retrieved_at = store ? store.run.finished_at : new Date(nowMs()).toISOString();
  retrieval.requests = requests;
  if (store) retrieval.from_store = store.run.id;
  return retrieval;
}

function failedRun(op_date, slot, trigger, startedAt, code) {
  return { op_date, slot, trigger, started_at: startedAt, retrieved_at: new Date().toISOString(), expected_branches: [], branches: [], error_code: code };
}

/** One collection for a slot (schedule or manual). Returns what ingest wrote. */
async function collect(db, source, { op_date, slot, trigger = 'schedule', user = null, sleep, nowMs } = {}) {
  source = driverOnly(source);
  const started = new Date().toISOString();
  let r;
  // Scheduled and manual slots read the shared store when its hourly pass for this slot finished (OK, or PARTIAL with the failed
  // branch-days named: those branches are missing) and the day holds only synced rows. History, recovery, a partial pass or no store: LazyWait is read directly, as before.
  let store = null;
  if (trigger === 'schedule' || trigger === 'manual') {
    const run = storeRun(db, op_date, slot);
    const archive = run && db.prepare("SELECT 1 FROM lw_orders WHERE cal_date = ? AND origin <> 'SYNC' LIMIT 1").get(op_date);
    const use = !archive && storeUsable(run, op_date);
    if (use) store = { db, run, failed: use.failed, listed: hasColumn(db, 'lw_orders', 'last_listed_at') };
  }
  try { r = await retrieve(source, op_date, slot, trigger, { sleep, nowMs, store }); } catch (e) {
    if (e instanceof LW.RefusedTool) throw e;
    return DT.ingest(db, user, failedRun(op_date, slot, trigger, started, String(e.code || 'unreachable').slice(0, 40)));
  }
  const out = DT.ingest(db, user, r);
  // the previous day: rebuild its missing slots from one more retrieval of that whole day
  const prev = R.addDays(op_date, -1);
  if (trigger !== 'history' && hasGaps(db, prev) && hasAnyRun(db, prev)) {
    try { out.previous_day = DT.ingest(db, user, await retrieve(source, prev, '01:00', 'recovery', { sleep, nowMs })); } catch (e) { if (e instanceof LW.RefusedTool) throw e; }
  }
  return out;
}

const hasGaps = (db, d) => !db.prepare("SELECT 1 FROM dt_snapshots WHERE op_date=? AND slot='01:00' AND status='success'").get(d);
const hasAnyRun = (db, d) => !!db.prepare('SELECT 1 FROM dt_runs WHERE op_date=?').get(d);

/** History rebuild: every day from..to that has no final snapshot, as recovered snapshots built from creation times. */
async function rebuild(db, source, { from, to, user = null, sleep, onDay } = {}) {
  if (!R.isDate(from) || !R.isDate(to) || from > to) throw new Error('rebuild needs from <= to');
  const done = [];
  for (let d = from; d <= to; d = R.addDays(d, 1)) {
    if (!hasGaps(db, d)) { done.push({ op_date: d, skipped: true }); continue; }
    const out = await collect(db, source, { op_date: d, slot: '01:00', trigger: 'history', user, sleep });
    done.push({ op_date: d, outcome: out.outcome, orders: out.orders });
    if (onDay) onDay(done[done.length - 1]);
  }
  return done;
}

/** Called every minute by the server: runs the slot of this hour once, from minute 1. */
function scheduler(db, source, { log = console } = {}) {
  let running = false;
  return async function tick(nowMs = Date.now()) {
    if (running || !source) return null;
    const s = R.resolveSlot(nowMs);
    if (!s) return null;
    if (nowMs - R.slotAt(s.op_date, s.slot) < 60e3) return null;
    if (db.prepare("SELECT 1 FROM dt_runs WHERE op_date=? AND slot=? AND trigger='schedule'").get(s.op_date, s.slot)) return null;
    // when the shared store is installed, give its hourly pass (from minute 5) time to finish before reading LazyWait ourselves
    if (hasTable(db, 'lw_sync_runs')) {
      const run = storeRun(db, s.op_date, s.slot);
      const waited = nowMs - R.slotAt(s.op_date, s.slot);
      // wait for the store's hourly pass; it works in one-minute pieces, so a pass still RUNNING is waited for up to STORE_RUN_WAIT_MIN
      if (waited < STORE_WAIT_MIN * 60e3 && (!run || run.status === 'RUNNING')) return null;
      if (run && run.status === 'RUNNING' && waited < STORE_RUN_WAIT_MIN * 60e3) return null;
    }
    running = true;
    try {
      const out = await collect(db, source, { ...s, trigger: 'schedule' });
      return out;
    } catch (e) {
      log.error('Delivery drivers collection failed:', e.code || e.message);   // never the response itself
      return null;
    } finally { running = false; }
  };
}

module.exports = { retrieve, collect, rebuild, scheduler, driverOnly, storeRun, MAX_DETAIL, DRIVER_METHODS, STORE_ORDERS_SQL, STORE_ORDERS_LISTED_SQL, STORE_PAYMENTS_SQL, STORE_WAIT_MIN };
