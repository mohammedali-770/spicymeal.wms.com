'use strict';
// Delivery drivers (LazyWait): the collector, the dispatch source and the direct client, against fakes. Synthetic data only.
const test = require('node:test');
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
    ord(A, '12:30', 'delivery', { source: 'LW_CC' }), ord(B, '12:40', 'جماهير'), ord(B, '12:50', 'delivery', { source: 'LWAPI' })];
  const { source, asked } = fakeLazyWait({ orders });
  const out = await DC.collect(db, source, { op_date: D, slot: '13:00', trigger: 'manual', sleep: nosleep, nowMs: () => R.slotAt(D, '13:00') + 120e3 });
  assert.equal(out.outcome, 'success');
  assert.equal(out.orders, 6);
  assert.equal(asked.filter((t) => t === 'get_order').length, 2);                     // only the two LWAPI generic deliveries
  const rows = db.prepare("SELECT class, staff_present FROM dt_orders WHERE source='LWAPI' ORDER BY created_at").all().map((x) => [x.class, x.staff_present]);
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
  assert.equal(d.slots[1].dispatched, 4);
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
  assert.equal(await tick(R.slotAt(D, '13:00') + 20e3), null);                  // too early
  assert.ok(await tick(R.slotAt(D, '13:00') + 90e3));
  const calls = asked.length;
  assert.equal(await tick(R.slotAt(D, '13:00') + 150e3), null);                 // already done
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
