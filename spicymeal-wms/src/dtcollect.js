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
const MAX_PAGES = 80;            // per branch and day (about 31 pages a day for all branches together)

async function retrieve(source, op_date, slot, trigger, { sleep, nowMs = () => Date.now() } = {}) {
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
  retrieval.retrieved_at = new Date(nowMs()).toISOString();
  retrieval.requests = requests;
  return retrieval;
}

function failedRun(op_date, slot, trigger, startedAt, code) {
  return { op_date, slot, trigger, started_at: startedAt, retrieved_at: new Date().toISOString(), expected_branches: [], branches: [], error_code: code };
}

/** One collection for a slot (schedule or manual). Returns what ingest wrote. */
async function collect(db, source, { op_date, slot, trigger = 'schedule', user = null, sleep, nowMs } = {}) {
  const started = new Date().toISOString();
  let r;
  try { r = await retrieve(source, op_date, slot, trigger, { sleep, nowMs }); } catch (e) {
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

module.exports = { retrieve, collect, rebuild, scheduler, MAX_DETAIL };
