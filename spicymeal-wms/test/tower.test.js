'use strict';
// Delivery Control Tower: open deliveries from the orders the ERP already stores (lw_orders), what counts as late, how the days went,
// and our trucks. Synthetic data only, written by the real hourly sync from a fake LazyWait.
const test = require('node:test');
const assert = require('node:assert/strict');
const { createServer } = require('../src/server');
const { openDb } = require('../src/db');
const CT = require('../src/tower');
const LW = require('../src/lwsource');
const LY = require('../src/lwsync');

const MIN = 60e3, T0 = Date.parse('2026-12-24T15:05:00Z');   // 18:05 Riyadh, when the hourly pass reads
const A = 'TEST-BR-A', B = 'TEST-BR-B', nosleep = async () => {};
let n = 0;
const ord = (minsAgo, extra = {}) => ({ order_ref: `CTREF${++n}`, order_number: `CC${n}`, date: new Date(T0 - minsAgo * MIN).toISOString(), branch_id: A, status: 'unpaid', fulfillment_status: 'confirmed',
  order_type: 'delivery', source: 'LW_CC', total: 40, vat: 5.22, discount: 0, customer_name: 'SYNTH CUSTOMER', ...extra });
const loc = (minsAgo, extra = {}) => ord(minsAgo, { source: 'Locate', status: 'paid', order_number: `#${n + 1}`, ...extra });
const app = (minsAgo, extra = {}) => ord(minsAgo, { source: 'Spicy Meal App', status: 'paid', order_number: `#${n + 1}`, ...extra });

/** A fake LazyWait for the shared sync; a branch in f.down does not answer. */
function fake(orders) {
  const f = { down: [] };
  const day = (o) => new Date(Date.parse(o.date) + 3 * 3600e3).toISOString().slice(0, 10);
  f.source = LW.readOnly({ async call(tool, args) {
    if (tool === 'list_branches') return { branches: [{ branch_id: A, name: 'TEST A', is_active: true }, { branch_id: B, name: 'TEST B', is_active: true }] };
    if (tool === 'list_orders') {
      if (f.down.includes(args.branch_id)) throw Object.assign(new Error('down'), { code: 'LW_HTTP' });
      return { orders: orders.filter((o) => o.branch_id === args.branch_id && day(o) >= args.from && day(o) <= args.to), next_cursor: null };
    }
    if (tool === 'get_order') return { ...orders.find((o) => o.order_ref === args.order_ref), customer_phone: '0551112233', cashier: 'SYNTH CASHIER', payments: [], items: [] };
    throw new Error(`unexpected ${tool}`);
  } });
  return f;
}
const setup = () => { const { db } = openDb(':memory:'); return { db, cfo: db.prepare("SELECT * FROM users WHERE role='CFO'").get() }; };
/** The hourly pass of the shared sync, `mins` after T0. */
const read = (db, f, mins = 0, days = ['2026-12-23', '2026-12-24']) => LY.listPass(db, f.source, ...days, { nowMs: T0 + mins * MIN, sleep: nosleep });

test('tower: open deliveries from the stored orders, late first; pickups left out; the cashier and customer are not in the answer', async () => {
  const { db, cfo } = setup();
  const late = ord(80), watch = ord(50), fine = ord(10, { fulfillment_status: 'ready' }), named = ord(20, { order_type: 'محمد علي', source: 'LAZYWAITPOS', order_number: 'A5' });
  const lLate = loc(46, { branch_id: B }), lDone = loc(40, { fulfillment_status: 'delivered' }), old = app(100), paid = app(30), settled = ord(70, { status: 'paid' });
  const f = fake([late, watch, fine, named, lLate, lDone, old, paid, settled, ord(5, { order_type: 'pickup' }), loc(5, { order_type: 'pickup' }), ord(60, { status: 'void' }), ord(60, { status: 'void', total: -40 })]);
  await read(db, f);
  const r = CT.live(db, cfo, { nowMs: T0 + 20 * MIN, connected: true });
  // 20 minutes after the reading the minutes are still those of the reading: nobody knows what happened since
  assert.deepEqual(r.orders.map((o) => [o.order_ref, o.level, o.minutes]), [[late.order_ref, 'late', 80], [lLate.order_ref, 'late', 46], [watch.order_ref, 'watch', 50], [named.order_ref, 'ok', 20], [fine.order_ref, 'ok', 10], [paid.order_ref, null, 30]]);
  assert.equal(r.orders.find((o) => o.order_ref === named.order_ref).driver, 'محمد علي');
  assert.equal(r.orders.find((o) => o.order_ref === fine.order_ref).stage, 'READY');
  assert.deepEqual([r.total.open, r.total.late, r.total.watch, r.total.unsettled_h, r.total.today, r.total.done, r.total.no_end], [6, 2, 1, 16000, 9, 2, 1]);
  const a = r.branches.find((b) => b.lw_branch === A);
  assert.deepEqual([a.late, a.oldest, a.own_open, a.behind], [1, 80, 5, false]);
  assert.deepEqual([r.as_of, r.stale, r.failed], [new Date(T0).toISOString(), false, false]);
  for (const s of ['SYNTH CUSTOMER', 'SYNTH CASHIER', '0551112233', 'customer_key']) assert.ok(!JSON.stringify(r).includes(s));
});

test('tower: the next hourly reading closes what was paid or delivered, and drops what LazyWait no longer returns', async () => {
  const { db, cfo } = setup();
  const own = ord(30), l = loc(20), cash = app(40, { status: 'unpaid' }), gone = ord(25), stays = ord(15), orders = [own, l, cash, gone, stays];
  const f = fake(orders);
  await read(db, f);
  assert.equal(CT.live(db, cfo, { nowMs: T0 }).total.open, 5);
  own.status = 'paid'; l.fulfillment_status = 'delivered'; cash.status = 'refunded'; orders.splice(3, 1);
  await read(db, f, 60);
  const r = CT.live(db, cfo, { nowMs: T0 + 60 * MIN });
  assert.deepEqual(r.orders.map((o) => [o.order_ref, o.level, o.minutes]), [[stays.order_ref, 'late', 75]]);
  assert.deepEqual([r.total.today, r.total.done], [3, 2]);
});

test('tower: old and missing readings are said, a branch that did not answer is marked', async () => {
  const { db, cfo } = setup();
  const empty = CT.live(db, cfo, { nowMs: T0 });
  assert.deepEqual([empty.as_of, empty.stale, empty.orders.length], [null, true, 0]);
  const a = ord(10), b = ord(10, { branch_id: B }), f = fake([a, b]);
  await read(db, f);
  f.down = [B];
  await read(db, f, 60);
  const r = CT.live(db, cfo, { nowMs: T0 + 61 * MIN });
  assert.deepEqual(r.branches.map((x) => [x.lw_branch, x.behind]).sort(), [[A, false], [B, true]]);
  assert.deepEqual(r.orders.map((o) => [o.lw_branch, o.minutes]), [[A, 70], [B, 10]]);   // B as it stood an hour before
  assert.equal(CT.live(db, cfo, { nowMs: T0 + 180 * MIN }).stale, true);
});

test('tower: results count deliveries by carrier and hour, cancelled ones, and those never closed with their money', async () => {
  const { db, cfo } = setup();
  const back = (h, extra) => ord(h * 60, extra);
  const f = fake([back(20), back(20, { status: 'paid' }), back(3), loc(20 * 60, { branch_id: B }), loc(60, { fulfillment_status: 'delivered' }), app(120), ord(60, { status: 'void' }), ord(60, { order_type: 'pickup' })]);
  await read(db, f);
  const r = CT.results(db, cfo, {}, { nowMs: T0 });
  assert.deepEqual([r.from, r.to], ['2026-12-18', '2026-12-24']);
  assert.deepEqual(r.total, { orders: 6, own: 4, locate: 2, app: 1, call: 3, cancelled: 1, never_closed: 2, unpaid_h: 4000 });
  assert.deepEqual(r.hours.map((h) => h.hour), [15, 16, 17, 22]);
  assert.equal(CT.results(db, cfo, { from: '2026-12-23', to: '2026-12-23' }, { nowMs: T0 }).total.orders, 3);
  assert.equal(CT.results(db, cfo, { branch: B }, { nowMs: T0 }).total.locate, 1);
  assert.equal(CT.live(db, cfo, { nowMs: T0 }).orders.some((o) => o.minutes > 720), false);   // after 12 hours it is only in the results
});

test('tower: trucks: stops on the road from the first loaded section, late by minutes or by an earlier day, per car', () => {
  const { db, cfo } = setup();
  const at = (m) => new Date(T0 - m * MIN).toISOString(), day = '2026-12-24', [b1, b2, b3, b4] = db.prepare('SELECT id FROM branches ORDER BY id LIMIT 4').all().map((b) => b.id);
  const [d1, d2] = db.prepare('SELECT id, name FROM drivers ORDER BY id LIMIT 2').all();
  const order = (branch, status, date = day, wh = 1) => db.prepare(`INSERT INTO orders (branch_id, warehouse_id, order_date, status, created_by, created_at) VALUES (?,?,?,?,?,?)`).run(branch, wh, date, status, cfo.id, at(300)).lastInsertRowid;
  const part = (o, section, driver, loaded, delivered) => db.prepare('INSERT INTO order_sections (order_id, section, driver_id, loaded_at, delivered_at) VALUES (?,?,?,?,?)').run(o, section, driver, loaded == null ? null : at(loaded), delivered == null ? null : at(delivered));
  const late = order(b1, 'DISPATCHED'); part(late, 'Frozen', d1.id, 160, null); part(late, 'Dry', d2.id, 100, null);   // on the road 160 min: late
  const fine = order(b2, 'DISPATCHED'); part(fine, 'Frozen', d1.id, 20, null);
  const toLoad = order(b3, 'ASSIGNED'); part(toLoad, 'Frozen', d1.id, null, null);
  const yesterday = order(b4, 'ACCEPTED', '2026-12-23'); part(yesterday, 'Dry', null, null, null);                      // from an earlier day, no car: late
  const done = order(b2, 'RECEIVED', day, 2); part(done, 'Frozen', d2.id, 90, 50);
  const dropped = order(b3, 'DISPATCHED', day, 2); part(dropped, 'Dry', d2.id, 70, 10);                                           // driver marked delivered, branch not yet
  order(b1, 'RECEIVED', '2026-12-23');                                                                                     // an earlier day's finished order: not shown
  const r = CT.trucks(db, cfo, { nowMs: T0 });
  assert.deepEqual(r.stops.map((o) => [o.order_id, o.stage, o.level, o.minutes]), [[late, 'ON_THE_WAY', 'late', 160], [yesterday, 'NO_CAR', 'late', null], [fine, 'ON_THE_WAY', 'ok', 20], [toLoad, 'TO_LOAD', null, null]]);
  assert.deepEqual(r.stops[0].cars, [d1.name, d2.name]);
  assert.deepEqual(r.done.map((o) => [o.order_id, o.stage, o.minutes]), [[dropped, 'DELIVERED', 60], [done, 'RECEIVED', 40]]);
  assert.deepEqual(r.total, { open: 4, on_road: 2, late: 2, watch: 0, to_load: 2, old: 1, done: 2 });
  const c1 = r.cars.find((c) => c.driver_name === d1.name), none = r.cars.find((c) => !c.driver_name);
  assert.deepEqual([c1.to_load, c1.on_road, c1.late, c1.oldest, c1.done, none.late], [1, 2, 1, 160, 0, 1]);
  assert.throws(() => CT.trucks(db, { role: 'BRANCH' }), /Only the CFO/);
});

test('tower: notes and time limits; only the CFO and the administrator', async () => {
  const { server: srv, db } = createServer({ dbFile: ':memory:', timers: false });
  const { hashPassword } = require('../src/crypto');
  db.prepare('UPDATE users SET password_hash=?, must_change_password=0').run(hashPassword('1234'));
  const o = ord(80);
  await read(db, fake([o]));
  await new Promise((r) => srv.listen(0, r));
  const base = `http://127.0.0.1:${srv.address().port}`;
  const login = async (role) => (await fetch(`${base}/api/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: db.prepare('SELECT email FROM users WHERE role=?').get(role).email, password: '1234' }) })).headers.get('set-cookie').split(';')[0];
  const call = async (cookie, method, path, body) => { const r = await fetch(base + path, { method, headers: { cookie, 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) }); return [r.status, await r.json()]; };
  try {
    const br = await login('BRANCH'), cfo = await login('CFO');
    for (const [m, p] of [['GET', '/api/tower'], ['GET', '/api/tower/results'], ['POST', '/api/tower/orders/x/notes'], ['PUT', '/api/tower/settings']]) assert.equal((await call(br, m, p, m === 'GET' ? undefined : {}))[0], 403);
    assert.equal((await call(cfo, 'GET', '/api/tower'))[1].connected, false);
    assert.equal((await call(cfo, 'POST', `/api/tower/orders/${o.order_ref}/notes`, { action: 'OTHER' }))[0], 400);
    assert.equal((await call(cfo, 'POST', '/api/tower/orders/none/notes', { action: 'BRANCH' }))[0], 404);
    assert.equal((await call(cfo, 'POST', `/api/tower/orders/${o.order_ref}/notes`, { action: 'BRANCH', note: 'TEST note' }))[0], 200);
    assert.equal((await call(cfo, 'PUT', '/api/tower/settings', { own_watch: 90, own_late: 60, locate_watch: 30, locate_late: 45 }))[0], 400);
    assert.equal((await call(cfo, 'PUT', '/api/tower/settings', { own_watch: 90, own_late: 100, locate_watch: 30, locate_late: 45 }))[0], 200);   // truck limits keep their values
    assert.equal((await call(cfo, 'PUT', '/api/tower/settings', { truck_watch: 200, truck_late: 150 }))[0], 400);
    assert.deepEqual((await call(cfo, 'GET', '/api/tower/trucks'))[1].settings, { own_watch: 90, own_late: 100, locate_watch: 30, locate_late: 45, truck_watch: 90, truck_late: 150 });
    assert.equal((await call(cfo, 'GET', '/api/tower/results?from=2026-01-01&to=2026-12-01'))[0], 400);
  } finally { srv.close(); }
  const user = db.prepare("SELECT * FROM users WHERE role='CFO'").get();
  const note = db.prepare('SELECT * FROM ct_notes').get();
  db.prepare('UPDATE ct_notes SET created_at=? WHERE id=?').run(new Date(T0).toISOString(), note.id);
  const r = CT.live(db, user, { nowMs: T0 });
  assert.deepEqual([r.orders[0].level, r.orders[0].handled.note, r.total.late], ['ok', 'TEST note', 0]);   // 80 minutes is fine with the new limits
});
