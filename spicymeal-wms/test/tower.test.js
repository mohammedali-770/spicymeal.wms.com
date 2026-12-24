'use strict';
// Delivery Control Tower: following open deliveries from LazyWait, what counts as late, and the times. Synthetic data only.
const test = require('node:test');
const assert = require('node:assert/strict');
const { createServer } = require('../src/server');
const { openDb } = require('../src/db');
const CT = require('../src/tower');
const LW = require('../src/lwsource');

const MIN = 60e3, T0 = Date.parse('2026-12-24T15:00:00Z');   // 18:00 Riyadh
const A = 'TEST-BR-A', B = 'TEST-BR-B', nosleep = async () => {};
let n = 0;
const ord = (minsAgo, extra = {}) => ({ order_ref: `CTREF${++n}`, order_number: `CC${n}`, date: new Date(T0 - minsAgo * MIN).toISOString(), branch_id: A, status: 'unpaid', fulfillment_status: 'confirmed',
  order_type: 'delivery', source: 'LW_CC', total: 40, customer_name: 'SYNTH CUSTOMER', ...extra });
const loc = (minsAgo, extra = {}) => ord(minsAgo, { source: 'Locate', status: 'paid', order_number: `#${n + 1}`, ...extra });

/** A fake LazyWait: orders newest first, `size` a page; it records what it was asked. */
function fake(orders, { size = 100 } = {}) {
  const asked = [], f = { fail: false, asked };
  f.source = LW.readOnly({ async call(tool, args) {
    asked.push([tool, args]);
    if (f.fail) throw Object.assign(new Error('secret answer'), { code: 'LW_HTTP' });
    if (tool === 'list_orders') {
      const day = (o) => new Date(Date.parse(o.date) + 3 * 3600e3).toISOString().slice(0, 10);
      const all = orders.filter((o) => day(o) >= args.from && day(o) <= args.to && (!args.status || o.status === args.status)).sort((a, b) => (a.date < b.date ? 1 : -1));
      const i = Number(args.cursor || 0);
      return { orders: all.slice(i, i + size), next_cursor: i + size < all.length ? String(i + size) : null };
    }
    if (tool === 'get_order') return { ...orders.find((o) => o.order_ref === args.order_ref), customer_phone: '0551112233', cashier: 'SYNTH CASHIER', items: [] };
    if (tool === 'get_driver_roster_summary') return { totals: { active_drivers: 7 }, branches: [{ branch_id: A, active_drivers: 5 }] };
    if (tool === 'get_delivery_kpis') return { counts: { total: 2, delivered: 1 } };
    throw new Error(`unexpected ${tool}`);
  } });
  return f;
}
const setup = () => { const { db } = openDb(':memory:'); return { db, cfo: db.prepare("SELECT * FROM users WHERE role='CFO'").get() }; };
const run = (db, f, mins, opt = {}) => CT.pass(db, f.source, { nowMs: T0 + mins * MIN, sleep: nosleep, ...opt });
const row = (db, o) => db.prepare('SELECT * FROM ct_orders WHERE order_ref=?').get(o.order_ref);

test('tower: open deliveries, late first; pickups left out; no personal data kept', async () => {
  const { db, cfo } = setup();
  const late = ord(80), watch = ord(50), fine = ord(10, { fulfillment_status: 'ready' }), named = ord(20, { order_type: 'محمد علي', source: 'LAZYWAITPOS', order_number: 'A5' });
  const lLate = loc(46, { branch_id: B }), lDone = loc(40, { fulfillment_status: 'delivered' }), app = ord(100, { source: 'LWAPI', status: 'paid', order_number: '#9' }), app2 = ord(30, { source: 'LWAPI', status: 'paid', order_number: '#10' });
  const f = fake([late, watch, fine, named, lLate, lDone, app, app2, ord(5, { order_type: 'pickup' }), loc(5, { order_type: 'pickup' }), ord(60, { status: 'void' })]);
  await run(db, f, 0);
  const r = CT.live(db, cfo, { nowMs: T0, connected: true });
  assert.deepEqual(r.orders.map((o) => [o.order_ref, o.level]), [[late.order_ref, 'late'], [lLate.order_ref, 'late'], [watch.order_ref, 'watch'], [named.order_ref, 'ok'], [fine.order_ref, 'ok'], [app2.order_ref, null]]);
  assert.equal(r.orders.find((o) => o.order_ref === named.order_ref).driver, 'محمد علي');
  assert.equal(r.orders.find((o) => o.order_ref === fine.order_ref).stage, 'READY');
  assert.deepEqual([r.total.open, r.total.late, r.total.watch, r.total.unsettled_h, r.total.today, r.total.done, r.total.no_end], [6, 2, 1, 16000, 8, 1, 1]);
  const a = r.branches.find((b) => b.lw_branch === A);
  assert.deepEqual([a.late, a.oldest, a.drivers], [1, 80, 5]);
  assert.equal(r.fleet.assigned, 2);
  const dump = JSON.stringify([db.prepare('SELECT * FROM ct_orders').all(), db.prepare("SELECT * FROM app_meta WHERE key LIKE 'ct.%'").all()]);
  for (const s of ['SYNTH CUSTOMER', 'SYNTH CASHIER', '0551112233']) assert.ok(!dump.includes(s));
});

test('tower: an order finishes when it is paid (ours) or delivered (Locate), with a time only when readings are close together', async () => {
  const { db, cfo } = setup();
  const own = ord(30), l = loc(20), before = ord(120, { status: 'paid' });
  const f = fake([own, l, before]);
  await run(db, f, 0);
  assert.deepEqual([row(db, before).stage, row(db, before).done_at], ['DONE', null]);      // finished before we looked: no time is made up
  await run(db, f, 5);
  own.status = 'paid'; l.fulfillment_status = 'delivered';
  await run(db, f, 10);
  assert.equal(row(db, own).done_at, new Date(T0 + 10 * MIN).toISOString());
  assert.equal(row(db, l).done_at, new Date(T0 + 10 * MIN).toISOString());
  const gap = ord(-9);
  const g = fake([own, l, before, gap]);
  await run(db, g, 15);
  gap.status = 'paid';
  await run(db, g, 60);                                                                    // 45 minutes without a reading
  assert.deepEqual([row(db, gap).stage, row(db, gap).done_at], ['DONE', null]);
  const r = CT.results(db, cfo, {}, { nowMs: T0 + 60 * MIN });
  assert.deepEqual([r.total.orders, r.total.own.timed, r.total.own.median, r.total.own.on_time, r.total.locate.median], [4, 1, 40, 1, 30]);
  assert.deepEqual(r.hours.map((h) => h.hour), [16, 17, 18]);
});

test('tower: an app payment going through is not a delivery; a refund closes the order', async () => {
  const { db } = setup();
  const app = ord(2, { source: 'LWAPI', order_number: '#1' }), cash = ord(40, { source: 'LWAPI', order_number: '#2' }), back = ord(40);
  const f = fake([app, cash, back]);
  await run(db, f, 0);
  app.status = 'paid'; cash.status = 'paid'; back.status = 'refunded';
  await run(db, f, 5);
  assert.deepEqual([row(db, app).stage, row(db, app).prepaid], ['RECEIVED', 1]);
  assert.equal(row(db, cash).stage, 'DONE');                                               // cash on delivery, settled later
  assert.equal(row(db, back).stage, 'CANCELLED');
});

test('tower: reads every 5 minutes, one server at a time, and goes on where the deadline stopped it', async () => {
  const { db, cfo } = setup();
  const f = fake([ord(1), ord(2), ord(3), ord(4), ord(5)], { size: 2 });
  assert.deepEqual(await run(db, f, 0, { deadline: 0 }), { stopped: true, changed: 2 });   // at least one page a call
  assert.equal(CT.live(db, cfo, { nowMs: T0 }).as_of, null);
  await run(db, f, 1, { deadline: 0 });
  await run(db, f, 2, { deadline: 0 });
  assert.equal(db.prepare('SELECT count(*) n FROM ct_orders').get().n, 5);
  assert.equal(CT.live(db, cfo, { nowMs: T0 + 2 * MIN }).stale, false);
  assert.equal(await run(db, f, 3), null);                                                 // not due yet
  const two = await Promise.all([run(db, f, 6), run(db, f, 6)]);
  assert.equal(two.filter(Boolean).length, 1);
  assert.equal(CT.live(db, cfo, { nowMs: T0 + 40 * MIN }).stale, true);
});

test('tower: an old open order is still followed, and one that never closes is counted', async () => {
  const { db, cfo } = setup();
  const old = ord(200), stuck = ord(210), l = loc(190);
  const f = fake([old, stuck, l]);
  await run(db, f, 0);
  await run(db, f, 5);
  assert.deepEqual([row(db, old).stage, row(db, l).stage], ['RECEIVED', 'RECEIVED']);
  old.status = 'paid'; l.fulfillment_status = 'delivered'; f.asked.length = 0;
  await run(db, f, 10);
  assert.equal(row(db, old).done_at, new Date(T0 + 10 * MIN).toISOString());
  assert.equal(row(db, l).stage, 'DONE');
  assert.ok(!f.asked.some(([t, a]) => t === 'get_order' && a.order_ref === stuck.order_ref));   // still on the unpaid list: not read again
  const later = T0 + 13 * 60 * MIN;
  assert.equal(CT.live(db, cfo, { nowMs: later }).orders.length, 0);
  assert.equal(CT.results(db, cfo, { from: '2026-12-24', to: '2026-12-24' }, { nowMs: later }).total.never_closed, 1);
});

test('tower: when LazyWait fails, the failure is kept without its answer and the next pass recovers', async () => {
  const { db, cfo } = setup();
  const f = fake([ord(5)]); f.fail = true;
  await assert.rejects(run(db, f, 0));
  assert.equal(CT.live(db, cfo, { nowMs: T0 }).error, 'LW_HTTP');
  assert.ok(!JSON.stringify(db.prepare("SELECT value FROM app_meta WHERE key='ct.state'").get()).includes('secret'));
  f.fail = false;
  await run(db, f, 5);
  assert.equal(CT.live(db, cfo, { nowMs: T0 + 5 * MIN }).error, null);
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
  await run(db, fake([o]), 0);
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
