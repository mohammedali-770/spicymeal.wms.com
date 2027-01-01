'use strict';
// Delivery drivers (LazyWait): the collector, the dispatch source and the direct client, against fakes. Synthetic data only.
const test = require('node:test');
const { hasTable, columns } = require('./dbinfo');
const assert = require('node:assert/strict');
const { openDb } = require('../src/db');
const DT = require('../src/drivertrack');
const DC = require('../src/dtcollect');
const LW = require('../src/lwsource');
const LM = require('../src/lwmcp');
const R = require('../src/dtrules');

const D = '2026-12-18';
const A = 'TEST-BR-A', B = 'TEST-BR-B';
const at = (hm, day = D) => { const [h, m] = hm.split(':').map(Number); return new Date(R.dayStart(day) + (h * 60 + m) * 60e3).toISOString(); };
const nosleep = async () => {};

/** A fake LazyWait with a fixed set of orders; it records every tool asked for. */
function fakeLazyWait({ orders, failBranch = null, kpis = {} }) {
  const asked = [];
  const t = {
    async call(tool, args) {
      asked.push(tool);
      if (tool === 'list_branches') return { branches: [{ branch_id: A, name: 'Test A' }, { branch_id: B, name: 'Test B' }] };
      if (tool === 'list_orders') {
        if (args.branch_id === failBranch) throw new Error('LazyWait could not read this data right now');
        const all = orders.filter((o) => o.branch_id === args.branch_id && R.opDate(o.date) >= args.from && R.opDate(o.date) <= args.to);
        const start = args.cursor ? Number(args.cursor) : 0;
        const page = all.slice(start, start + 2);                         // small pages to test the cursor
        return { orders: page, ...(start + 2 < all.length ? { next_cursor: String(start + 2) } : {}) };
      }
      if (tool === 'get_order') {
        const o = orders.find((x) => x.order_ref === args.order_ref);
        return { ...o, customer_phone: '0551112233', cashier: o.app ? null : 'SYNTH CASHIER', payments: [{ method: 'CASH', amount: o.total, is_cash: true }] };
      }
      if (tool === 'get_delivery_kpis') return kpis[args.branch_id] || { complete: true, by_driver: [] };
      if (tool === 'get_channel_sales') return { by_order_type: [] };
      throw new Error(`unexpected ${tool}`);
    },
  };
  return { source: LW.readOnly(t), asked };
}
let n = 0;
const ord = (branch, hm, type, extra = {}) => ({ order_ref: `TESTREF${++n}`, order_number: `T${n}`, date: at(hm), branch_id: branch, status: 'paid',
  fulfillment_status: 'confirmed', order_type: type, source: 'LAZYWAITPOS', total: 40, customer_name: 'SYNTH CUSTOMER', ...extra });

test('Collector: pages every branch, reads order detail only where a rule needs it, drops personal data', async () => {
  const { db } = openDb(':memory:');
  const orders = [ord(A, '12:00', 'محمد علي'), ord(A, '12:10', 'pickup'), ord(A, '12:20', 'delivery', { source: 'LWAPI', app: true }),
    ord(A, '12:30', 'delivery', { source: 'LW_CC' }), ord(B, '12:40', 'جماهير'), ord(B, '12:50', 'delivery', { source: 'Spicy Meal App' })];
  const { source, asked } = fakeLazyWait({ orders });
  const out = await DC.collect(db, source, { op_date: D, slot: '13:00', trigger: 'manual', sleep: nosleep, nowMs: () => R.slotAt(D, '13:00') + 120e3 });
  assert.equal(out.outcome, 'success');
  assert.equal(out.orders, 6);
  assert.equal(asked.filter((t) => t === 'get_order').length, 2);                     // only the two generic deliveries that came through the API
  const rows = db.prepare("SELECT class, staff_present FROM dt_orders WHERE source IN ('LWAPI','Spicy Meal App') ORDER BY created_at").all().map((x) => [x.class, x.staff_present]);
  assert.deepEqual(rows, [['LWA', 0], ['UNK', 1]]);
  const dump = db.prepare('SELECT * FROM dt_orders').all().map((x) => JSON.stringify(x)).join();
  for (const s of ['SYNTH CUSTOMER', 'SYNTH CASHIER', '0551112233']) assert.ok(!dump.includes(s));
  for (const t of asked) assert.ok(LW.ALLOWED.includes(t));
});

test('Collector: a branch that keeps failing makes the run partial; LazyWait unreachable writes a failed run only', async () => {
  const { db } = openDb(':memory:');
  const { source } = fakeLazyWait({ orders: [ord(A, '12:00', 'محمد علي'), ord(B, '12:00', 'جماهير')], failBranch: B });
  const out = await DC.collect(db, source, { op_date: D, slot: '13:00', trigger: 'manual', sleep: nosleep, nowMs: () => R.slotAt(D, '13:00') + 60e3 });
  assert.equal(out.outcome, 'partial');
  assert.deepEqual(JSON.parse(db.prepare('SELECT branches_failed FROM dt_snapshots').get().branches_failed), [B]);
  const down = LW.readOnly({ call: async () => { throw Object.assign(new Error('down'), { code: 'LW_HTTP' }); } });
  const f = await DC.collect(db, down, { op_date: D, slot: '14:00', trigger: 'manual', sleep: nosleep });
  assert.equal(f.outcome, 'failed');
  assert.equal(db.prepare("SELECT error_code FROM dt_runs WHERE outcome='failed'").get().error_code, 'LW_HTTP');
});

test('LazyWait dispatch (D1): per branch and driver id, as of the retrieval, on that slot only', async () => {
  const { db } = openDb(':memory:');
  const cfo = db.prepare("SELECT * FROM users WHERE email='cfo'").get();
  const kpis = { [A]: { complete: true, by_driver: [{ driver_id: 'TEST-DRV-1', driver_name: 'Test Driver One', deliveries: 3, delivered: 2, canceled: 1 }] },
    [B]: { complete: true, by_driver: [{ driver_id: 'TEST-DRV-1', driver_name: 'Test Driver One', deliveries: 1, delivered: 1, canceled: 0 }] } };
  const orders = [ord(A, '12:00', 'delivery', { source: 'LW_CC' }), ord(A, '12:30', 'delivery', { source: 'LW_CC' }), ord(A, '13:30', 'delivery', { source: 'LW_CC' }), ord(B, '12:00', 'delivery', { source: 'LW_CC' })];
  const { source } = fakeLazyWait({ orders, kpis });
  await DC.collect(db, source, { op_date: D, slot: '14:00', trigger: 'manual', sleep: nosleep, nowMs: () => R.slotAt(D, '14:00') + 60e3 });
  const d = DT.day(db, cfo, { date: D });
  assert.equal(d.dispatch.as_of.slot, '14:00');
  assert.equal(d.dispatch.drivers.length, 2);                                    // the same driver id at two branches: two rows
  assert.equal(d.slots[0].dispatched, null);                                     // 13:00 was rebuilt: dispatch cannot be rebuilt
  assert.equal(d.slots[1].dispatched, 3);                                        // 4 given to drivers, 1 of them canceled
  const a = d.branches.find((b) => b.lw_branch === A);
  assert.deepEqual(a.dispatch, { deliveries: 3, delivered: 2, canceled: 1, drivers: 1 });
  assert.equal(a.dispatch_coverage, 2 / 3);                                      // 2 not canceled ÷ 3 own-fleet delivery orders
  const r = DT.range(db, cfo, { from: D, to: D });
  assert.equal(r.dispatch_drivers.find((x) => x.lw_branch === A).deliveries, 3);
});

test('Scheduler: runs a slot once, from its first minute, never between 02:00 and 13:00', async () => {
  const { db } = openDb(':memory:');
  const { source, asked } = fakeLazyWait({ orders: [ord(A, '12:00', 'محمد علي')] });
  const tick = DC.scheduler(db, source, { log: { error() {} } });
  // with the shared store installed, a slot waits up to 15 minutes for the store's hourly pass first
  const store = hasTable(db, 'lw_sync_runs');
  const first = store ? (DC.STORE_WAIT_MIN * 60 + 30) * 1e3 : 90e3;
  assert.equal(await tick(R.slotAt(D, '13:00') + 20e3), null);                  // too early
  if (store) assert.equal(await tick(R.slotAt(D, '13:00') + 90e3), null);       // waiting for the store
  assert.ok(await tick(R.slotAt(D, '13:00') + first));
  const calls = asked.length;
  assert.equal(await tick(R.slotAt(D, '13:00') + first + 60e3), null);          // already done
  assert.equal(asked.length, calls);
  assert.equal(await tick(R.dayStart(R.addDays(D, 1)) + 5 * 3600e3), null);     // 05:00
  assert.equal(DC.scheduler(db, null)(R.slotAt(D, '14:00') + 90e3) instanceof Promise, true);
});

test('Direct client: speaks MCP over HTTP with the key from settings, and stays read-only', async () => {
  const seen = [];
  const fetchImpl = async (url, opts) => {
    const msg = JSON.parse(opts.body);
    seen.push({ method: msg.method, auth: opts.headers.Authorization, session: opts.headers['Mcp-Session-Id'] });
    const headers = new Map([['content-type', msg.method === 'tools/call' ? 'text/event-stream' : 'application/json'], ['mcp-session-id', 'S1']]);
    const h = { get: (k) => headers.get(k.toLowerCase()) || null };
    if (!('id' in msg)) return { ok: false, status: 202, headers: h, text: async () => '' };
    const result = msg.method === 'initialize' ? { protocolVersion: '2025-06-18' } : { content: [{ type: 'text', text: JSON.stringify({ branches: [{ branch_id: A }] }) }] };
    const body = JSON.stringify({ jsonrpc: '2.0', id: msg.id, result });
    return { ok: true, status: 200, headers: h, text: async () => (msg.method === 'tools/call' ? `event: message\ndata: ${body}\n\n` : body) };
  };
  const src = LW.readOnly(LM.transport({ url: 'https://lazywait.invalid/mcp', token: 'TEST-TOKEN', fetchImpl }));
  assert.deepEqual(await src.listBranches(), { branches: [{ branch_id: A }] });
  assert.deepEqual(seen.map((x) => x.method), ['initialize', 'notifications/initialized', 'tools/call']);
  assert.ok(seen.every((x) => x.auth === 'Bearer TEST-TOKEN'));
  assert.equal(seen[2].session, 'S1');
  await assert.rejects(src.call('update_menu_item', {}), LW.RefusedTool);
  assert.equal(seen.length, 3);
  assert.equal(LM.configured({}), false);
  assert.equal(LM.fromEnv({}), null);
});

// The shared LazyWait orders store (lwstore.js on the Sales Intelligence branch). Where this branch does not have it yet,
// the test makes the few tables the collector reads, with the same column names.
function withStore(db) {
  if (!hasTable(db, 'lw_orders')) {
    db.exec(`CREATE TABLE lw_orders (order_ref TEXT PRIMARY KEY, lw_branch TEXT NOT NULL, order_id TEXT, order_number TEXT, created_utc TEXT NOT NULL,
      cal_date TEXT NOT NULL, source TEXT, order_type_raw TEXT, lw_status TEXT, fulfillment_status TEXT, status TEXT, total_h INTEGER NOT NULL,
      tax_n INTEGER NOT NULL DEFAULT 0, discount_p INTEGER NOT NULL DEFAULT 0, subtotal_h INTEGER, tip_h INTEGER, cashier TEXT,
      staff_present INTEGER, origin TEXT NOT NULL, detail_at TEXT, last_listed_at TEXT);
      CREATE TABLE lw_order_payments (order_ref TEXT NOT NULL, seq INTEGER NOT NULL, method TEXT, amount_h INTEGER NOT NULL, pay_class TEXT, PRIMARY KEY (order_ref, seq));
      CREATE TABLE lw_sync_runs (id INTEGER PRIMARY KEY, kind TEXT NOT NULL, started_at TEXT NOT NULL, finished_at TEXT, date_from TEXT, date_to TEXT,
        status TEXT NOT NULL, orders INTEGER NOT NULL DEFAULT 0, details INTEGER NOT NULL DEFAULT 0, requests INTEGER NOT NULL DEFAULT 0, note TEXT,
        failed_branches TEXT);`);
  }
  const cols = columns(db, 'lw_orders').map((c) => c.name);
  const put = (o) => {
    const row = { order_ref: o.order_ref, lw_branch: o.branch_id, order_id: null, order_number: o.order_number, created_utc: o.date, cal_date: R.opDate(o.date),
      local_ts: '', local_hour: 0, weekday: 0, biz_date: R.opDate(o.date), channel_group: 'x', channel: 'x', order_type_class: 'Unspecified',
      source: o.source, order_type_raw: o.order_type, lw_status: o.status, fulfillment_status: o.fulfillment_status, status: 'PAID', total_h: Math.round(o.total * 100),
      tax_n: 0, discount_p: 0, subtotal_h: null, tip_h: null, cashier: o.cashier ?? null, staff_present: o.staff_present ?? null, origin: 'SYNC',
      detail_at: o.detail ? '2026-12-18T10:05:00Z' : null, last_listed_at: o.listed ?? null, first_seen: '2026-12-18T10:05:00Z', updated_at: '2026-12-18T10:05:00Z' };
    const keys = Object.keys(row).filter((k) => cols.includes(k));
    db.prepare(`INSERT INTO lw_orders (${keys.join(',')}) VALUES (${keys.map(() => '?').join(',')})`).run(...keys.map((k) => row[k]));
    (o.payments || []).forEach((p, i) => db.prepare("INSERT INTO lw_order_payments (order_ref, seq, method, amount_h, pay_class) VALUES (?,?,?,?, 'Cash')").run(o.order_ref, i, p.method, 4000));
  };
  const run = (startMs, status, failed = null) => db.prepare("INSERT INTO lw_sync_runs (kind, started_at, finished_at, date_from, date_to, status, failed_branches) VALUES ('HOURLY', ?, ?, ?, ?, ?, ?)")
    .run(new Date(startMs).toISOString(), new Date(startMs + 4 * 60e3).toISOString(), R.addDays(D, -1), D, status, failed);
  return { put, run };
}

test('Shared store: a slot reads the store when its hourly pass read every branch; partial pass or none means LazyWait directly', async () => {
  const { db } = openDb(':memory:');
  const st = withStore(db);
  const stored = [
    ord(A, '12:00', 'محمد علي'),
    ord(A, '12:20', 'delivery', { source: 'LWAPI', detail: true, staff_present: 0, payments: [{ method: 'CASH' }] }),
    ord(B, '12:50', 'delivery', { source: 'LWAPI', detail: true, staff_present: 1, cashier: 'SYNTH CASHIER', payments: [{ method: 'CASH' }] }),
  ];
  for (const o of stored) st.put(o);
  st.run(R.slotAt(D, '13:00') + 5 * 60e3, 'OK');
  const { source, asked } = fakeLazyWait({ orders: [ord(A, '12:00', 'something else')] });   // LazyWait itself holds other data
  const out = await DC.collect(db, source, { op_date: D, slot: '13:00', trigger: 'schedule', sleep: nosleep, nowMs: () => R.slotAt(D, '13:00') + 10 * 60e3 });
  assert.equal(out.outcome, 'success');
  assert.equal(out.orders, 3);
  assert.ok(!asked.includes('list_orders') && !asked.includes('get_order'));       // orders came from the store
  assert.ok(asked.includes('get_delivery_kpis'));                                   // dispatch stays with this collector
  const rows = db.prepare('SELECT class, driver, staff_present FROM dt_orders ORDER BY created_at').all().map((x) => [x.class, x.driver, x.staff_present]);
  assert.deepEqual(rows, [['DRV', 'محمد علي', null], ['LWA', null, 0], ['UNK', null, 1]]);
  assert.equal(db.prepare('SELECT kind FROM dt_snapshots WHERE slot=?').get('13:00').kind, 'live');
  const dump = db.prepare('SELECT * FROM dt_orders').all().map((x) => JSON.stringify(x)).join();
  assert.ok(!dump.includes('SYNTH CASHIER'));

  // a partial store pass that does not name its failed branches: LazyWait is read directly
  st.run(R.slotAt(D, '14:00') + 5 * 60e3, 'PARTIAL');
  const lw = fakeLazyWait({ orders: [ord(A, '13:30', 'pickup')] });
  await DC.collect(db, lw.source, { op_date: D, slot: '14:00', trigger: 'schedule', sleep: nosleep, nowMs: () => R.slotAt(D, '14:00') + 10 * 60e3 });
  assert.ok(lw.asked.includes('list_orders'));
});

test('Shared store: a partial pass names its failed branches (those are missing); an order the pass no longer returned is gone', async () => {
  const { db } = openDb(':memory:');
  const st = withStore(db);
  const start = R.slotAt(D, '15:00') + 5 * 60e3;
  const old = new Date(start - 3600e3).toISOString(), now = new Date(start).toISOString();
  const kept = ord(A, '12:00', 'محمد علي', { listed: now });
  const vanished = ord(A, '12:10', 'محمد علي', { listed: old });
  // first hour: both orders listed
  st.put({ ...kept }); st.put({ ...vanished, listed: new Date(R.slotAt(D, '14:00') + 5 * 60e3).toISOString() });
  st.put(ord(B, '12:30', 'جماهير', { listed: now }));
  st.run(R.slotAt(D, '14:00') + 5 * 60e3, 'OK');
  const { source } = fakeLazyWait({ orders: [] });
  await DC.collect(db, source, { op_date: D, slot: '14:00', trigger: 'schedule', sleep: nosleep, nowMs: () => R.slotAt(D, '14:00') + 10 * 60e3 });
  assert.equal(db.prepare('SELECT count(*) n FROM dt_orders WHERE gone = 0').get().n, 3);
  // next hour: the pass started later, returned only `kept`, and could not read branch B
  db.prepare('UPDATE lw_orders SET last_listed_at = ? WHERE order_ref = ?').run(old, vanished.order_ref);
  st.run(start, 'PARTIAL', JSON.stringify([{ lw_branch: B, day: D }]));
  const lw = fakeLazyWait({ orders: [] });
  const out = await DC.collect(db, lw.source, { op_date: D, slot: '15:00', trigger: 'schedule', sleep: nosleep, nowMs: () => R.slotAt(D, '15:00') + 10 * 60e3 });
  assert.ok(!lw.asked.includes('list_orders'));
  assert.equal(out.outcome, 'partial');
  const snap = db.prepare("SELECT branches_failed FROM dt_snapshots WHERE slot='15:00'").get();
  assert.deepEqual(JSON.parse(snap.branches_failed), [B]);
  assert.equal(db.prepare('SELECT gone FROM dt_orders WHERE order_ref = ?').get(vanished.order_ref).gone, 1);
  assert.equal(db.prepare('SELECT gone FROM dt_orders WHERE order_ref = ?').get(kept.order_ref).gone, 0);
});

test('Driver collector: never reads the store\'s cashier column, and calls only the driver brief\'s LazyWait tools', () => {
  for (const sql of [DC.STORE_ORDERS_SQL, DC.STORE_ORDERS_LISTED_SQL, DC.STORE_PAYMENTS_SQL]) {
    assert.doesNotMatch(sql, /cashier|customer|\*/i);
  }
  const all = { listBranches() {}, listOrdersPage() {}, getOrder() {}, channelSales() {}, deliveryKpis() {}, salesSummary() {}, searchMenu() {} };
  assert.deepEqual(Object.keys(DC.driverOnly(all)).sort(), [...DC.DRIVER_METHODS].sort());
  const fs = require('node:fs');
  for (const f of ['dtcollect.js', 'drivertrack.js']) {
    const src = fs.readFileSync(require.resolve(`../src/${f}`), 'utf8');
    assert.doesNotMatch(src, /get_sales_summary|search_menu_items|salesSummary|searchMenu/);
  }
});

test('History rebuild: kept in the database, one day per call, a failing day is given up after three tries', async () => {
  const { db } = openDb(':memory:');
  const adm = db.prepare("SELECT * FROM users WHERE email='admin'").get();
  const D1 = R.addDays(D, -2), D2 = R.addDays(D, -1);
  const late = R.slotAt(D, '14:00');
  for (const [body, msg] of [[{}, /first and last day/], [{ from: D, to: D1 }, /first and last day/], [{ from: D1, to: D }, /ended/], [{ from: '2026-01-01', to: D1 }, /At most/]]) {
    assert.throws(() => DC.startRebuild(db, adm, body, late), msg);
  }
  DC.startRebuild(db, adm, { from: D1, to: D2 }, late);
  assert.throws(() => DC.startRebuild(db, adm, { from: D1, to: D2 }, late), /already running/);
  const orders = [ord(A, '12:00', 'محمد علي', { date: at('12:00', D1) }), ord(A, '13:30', 'جماهير', { date: at('13:30', D2) })];
  const ok = fakeLazyWait({ orders }).source;
  const down = LW.readOnly({ call: async () => { throw Object.assign(new Error('down'), { code: 'LW_HTTP' }); } });
  let r = await DC.rebuildTick(db, ok, { nowMs: late, sleep: nosleep });
  assert.equal(r.running, true);
  assert.deepEqual(r.days.map((d) => [d.op_date, d.outcome, d.orders]), [[D1, 'success', 1]]);
  for (let i = 0; i < 3; i += 1) r = await DC.rebuildTick(db, down, { nowMs: late + (i + 1) * 60e3, sleep: nosleep });
  assert.equal(r.running, true);
  r = await DC.rebuildTick(db, down, { nowMs: late + 5 * 60e3, sleep: nosleep });
  assert.equal(r.running, false);
  assert.deepEqual(DC.rebuildStatus(db).days.map((d) => d.outcome), ['success', 'failed']);
  assert.equal(await DC.rebuildTick(db, ok, { nowMs: late + 6 * 60e3, sleep: nosleep }), null);
  // asked again: only the day that is missing is read
  DC.startRebuild(db, adm, { from: D1, to: D2 }, late + 7 * 60e3);
  r = await DC.rebuildTick(db, ok, { nowMs: late + 8 * 60e3, sleep: nosleep });
  assert.equal(r.running, false);
  assert.deepEqual(r.days.map((d) => d.op_date), [D2]);
});

test('History rebuild: a call cut off half-way does not block it, and a second call at the same time does nothing', async () => {
  const { db } = openDb(':memory:');
  const adm = db.prepare("SELECT * FROM users WHERE email='admin'").get();
  const D1 = R.addDays(D, -1), late = R.slotAt(D, '14:00');
  DC.startRebuild(db, adm, { from: D1, to: D1 }, late);
  let release; const gate = new Promise((ok) => { release = ok; });
  const { source } = fakeLazyWait({ orders: [ord(A, '12:00', 'محمد علي', { date: at('12:00', D1) })] });
  const slow = LW.readOnly({ call: async () => { await gate; throw new Error('cut off'); } });
  const first = DC.rebuildTick(db, slow, { nowMs: late, sleep: nosleep });
  assert.equal(await DC.rebuildTick(db, source, { nowMs: late + 30e3, sleep: nosleep }), null);
  const r = await DC.rebuildTick(db, source, { nowMs: late + 120e3, sleep: nosleep });
  assert.equal(r.running, false);
  assert.equal(r.days[0].outcome, 'success');
  release(); await first;
  assert.equal(DC.rebuildStatus(db).running, false, 'the late answer of the first call changes nothing');
});

test('History rebuild: a finished day the shared store holds whole is read from it', async () => {
  const { db } = openDb(':memory:');
  const st = withStore(db);
  const api = ord(A, '12:20', 'delivery', { source: 'LWAPI', staff_present: 0 });
  st.put(ord(A, '12:00', 'محمد علي')); st.put(api);
  const { source, asked } = fakeLazyWait({ orders: [] });
  st.run(R.slotAt(D, '22:00'), 'OK');
  assert.equal(DC.storeDay(db, D), null, 'the day was not over when the store last read it');
  st.run(R.slotAt(D, '01:00') + 60e3, 'OK');
  assert.equal(DC.storeDay(db, D), null, 'an order detail is still missing');
  db.prepare("UPDATE lw_orders SET detail_at='2026-12-18T23:00:00Z' WHERE order_ref=?").run(api.order_ref);
  const out = await DC.collect(db, source, { op_date: D, slot: '01:00', trigger: 'history', sleep: nosleep });
  assert.equal(out.orders, 2);
  assert.ok(!asked.includes('list_orders'));
});

test('History rebuild: a day that takes too long stops at the deadline, keeps nothing and is tried again', async () => {
  const { db } = openDb(':memory:');
  const adm = db.prepare("SELECT * FROM users WHERE email='admin'").get();
  const D1 = R.addDays(D, -1), late = R.slotAt(D, '14:00');
  DC.startRebuild(db, adm, { from: D1, to: D1 }, late);
  const { source } = fakeLazyWait({ orders: [ord(A, '12:00', 'محمد علي', { date: at('12:00', D1) })] });
  const slow = { ...source, listOrdersPage: (from, to, cursor, id) => (id === B ? new Promise(() => {}) : source.listOrdersPage(from, to, cursor, id)) };
  const t0 = Date.now();
  let r = await DC.rebuildTick(db, slow, { nowMs: late, sleep: nosleep, deadline: t0 + 150 });
  assert.ok(Date.now() - t0 < 5000);
  assert.equal(r.running, true);
  assert.equal(r.days.length, 0);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM dt_snapshots').get().n, 0);
  assert.equal(db.prepare('SELECT error_code FROM dt_runs').get().error_code, 'time_up');
  r = await DC.rebuildTick(db, source, { nowMs: late + 120e3, sleep: nosleep, deadline: Date.now() + 30e3 });
  assert.equal(r.running, false);
  assert.equal(r.days[0].outcome, 'success');
});
