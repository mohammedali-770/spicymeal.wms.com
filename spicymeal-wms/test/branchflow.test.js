'use strict';
// Branch orders and deliveries, Ahmed's choices of 24 Dec 2026: short deliveries need a reason, the manager hears of new
// orders, the branch hears of changes and of the car leaving, one urgent order a day, returns started by the branch, the
// monthly count. Every name and quantity here is made up.
const test = require('node:test');
const assert = require('node:assert/strict');
const { openDb } = require('../src/db');
const S = require('../src/services');
const SHO = require('../src/shortages');
const BRT = require('../src/branchreturns');
const OA = require('../src/orderalerts');
const BS = require('../src/branchstock');
const AD = require('../src/admin');

const D = S.today();
function setup() {
  const { db } = openDb(':memory:');
  db.uploadsDir = require('node:fs').mkdtempSync(require('node:path').join(require('node:os').tmpdir(), 'wms-test-'));
  const user = (email) => db.prepare('SELECT * FROM users WHERE email=?').get(email);
  const item = (code) => db.prepare('SELECT id FROM items WHERE item_code=?').get(code).id;
  const bell = (u, like = '%') => db.prepare('SELECT title, body, link FROM notifications WHERE user_id=? AND title LIKE ? ORDER BY id').all(u.id, like);
  return { db, user, item, bell, mgr: user('warehouse'), fmgr: user('factory'), jish: user('jish'), awjam: user('awjam'), admin: user('admin'), FF: item('W0001'), OIL: item('W0003'), WINGS: item('F0001') };
}
// an order sent, accepted and dispatched in Driver 1's car
function delivered(c, branch, lines, mgr = c.mgr) {
  const o = S.saveBranchOrder(c.db, branch, { date: D, source: 1, submit: true, lines: lines.map(([item_id, quantity]) => ({ item_id, quantity })) });
  S.acceptOrder(c.db, mgr, o.id, { version: o.version, lines: lines.map(([item_id, accepted_quantity]) => ({ item_id, accepted_quantity })) });
  S.assignOrder(c.db, c.mgr, o.id, { driver_id: c.db.prepare("SELECT id FROM drivers WHERE name='Driver 1'").get().id });
  S.dispatch(c.db, c.mgr, { order_ids: [o.id] });
  return o;
}

test('a short delivery asks the manager for a reason, once per item, and reminds them every morning until it has one', () => {
  const c = setup();
  S.confirmStockCount(c.db, c.mgr, { date: D, reason: 'TEST opening', lines: [{ item_id: c.FF, physical_quantity: 50 }, { item_id: c.OIL, physical_quantity: 50 }] });
  const o = delivered(c, c.jish, [[c.FF, 10], [c.OIL, 5]]);
  // the manager hears the order was sent, and the branch that the car left
  assert.deepEqual(c.bell(c.mgr, 'New order%').map((n) => [n.title, n.link]), [[`New order from Jish for ${D}`, `#/orders/${o.id}`]]);
  assert.deepEqual(c.bell(c.jish, '%on its way').map((n) => n.title), [`Your order #${o.id} for ${D} is on its way`]);
  S.confirmReceiving(c.db, c.jish, o.id, { lines: [{ item_id: c.FF, received_quantity: 8 }, { item_id: c.OIL, received_quantity: 5 }], notes: 'TEST one carton wet' });
  assert.equal(c.bell(c.mgr, 'Short delivery%').length, 1);
  assert.equal(c.bell(c.fmgr, 'Short delivery%').length, 0, 'the factory did not send it');
  let l = SHO.list(c.db, c.mgr);
  assert.deepEqual(l.waiting.map((x) => [x.order_id, x.item_id, x.sent, x.received, x.driver_name, x.receiving_notes]), [[o.id, c.FF, 10, 8, 'Driver 1', 'TEST one carton wet']]);
  assert.equal(S.managerHome(c.db, c.mgr).counts.short_unexplained, 1);
  assert.equal(S.getOrder(c.db, c.mgr, o.id).lines.find((x) => x.item_id === c.FF).short_asked, 1);
  // the morning reminder: not before 08:00, not for today's deliveries, once a day
  c.db.prepare("UPDATE delivery_shortages SET reported_at=?").run(new Date(Date.now() - 2 * 864e5).toISOString());
  const morning = new Date(Date.parse(`${D}T09:00:00+03:00`));
  assert.equal(SHO.remind(c.db, new Date(Date.parse(`${D}T07:00:00+03:00`))), 0);
  assert.equal(SHO.remind(c.db, morning), 1);
  assert.equal(SHO.remind(c.db, morning), 0);
  assert.equal(c.bell(c.mgr, 'Short deliveries still%').length, 1);
  // the reason
  assert.throws(() => SHO.explain(c.db, c.mgr, o.id, { reasons: [{ item_id: c.FF, reason: 'WEATHER' }] }), /Choose a reason/);
  assert.throws(() => SHO.explain(c.db, c.fmgr, o.id, { reasons: [{ item_id: c.FF, reason: 'DRIVER' }] }), /not found/);
  assert.throws(() => SHO.explain(c.db, c.jish, o.id, { reasons: [{ item_id: c.FF, reason: 'DRIVER' }] }), /manager/);
  const r = SHO.explain(c.db, c.mgr, o.id, { reasons: [{ item_id: c.FF, reason: 'DRIVER', note: 'TEST left in the car' }] });
  assert.deepEqual([r.saved, r.left], [1, 0]);
  l = SHO.list(c.db, c.mgr);
  assert.equal(l.waiting.length, 0);
  assert.deepEqual(l.by_reason.find((g) => g.reason === 'DRIVER'), { reason: 'DRIVER', items: 1, units: 2 });
  const line = S.getOrder(c.db, c.jish, o.id).lines.find((x) => x.item_id === c.FF);
  assert.deepEqual([line.short_asked, line.short_reason, line.short_note], [0, 'DRIVER', 'TEST left in the car']);
  assert.equal(SHO.remind(c.db, new Date(morning.getTime() + 864e5)), 0, 'nothing left to remind about');
  assert.equal(S.stockOf(c.db, c.FF), 40, 'stock is untouched');
});

test('the branch is told every time its accepted order changes, and the manager is reminded of an order left waiting', () => {
  const c = setup();
  const o = S.saveBranchOrder(c.db, c.awjam, { date: D, source: 1, submit: true, lines: [{ item_id: c.FF, quantity: 10 }, { item_id: c.OIL, quantity: 4 }] });
  // reminded once after 2 hours, never twice
  assert.equal(OA.run(c.db).waiting, 0);
  c.db.prepare('UPDATE orders SET submitted_at=? WHERE id=?').run(new Date(Date.now() - 3 * 3600e3).toISOString(), o.id);
  assert.equal(OA.run(c.db).waiting, 1);
  assert.equal(OA.run(c.db).waiting, 0);
  assert.deepEqual(c.bell(c.mgr, '%still waiting%').map((n) => n.title), [`Order from Awjam for ${D} is still waiting for your decision`]);
  S.acceptOrder(c.db, c.mgr, o.id, { version: o.version, lines: [{ item_id: c.FF, accepted_quantity: 10 }, { item_id: c.OIL, accepted_quantity: 4 }] });
  S.acceptOrder(c.db, c.mgr, o.id, { lines: [{ item_id: c.FF, accepted_quantity: 7 }] });
  S.acceptOrder(c.db, c.mgr, o.id, { lines: [{ item_id: c.FF, accepted_quantity: 7 }] }); // nothing changed: no message
  S.acceptOrder(c.db, c.mgr, o.id, { lines: [{ item_id: c.OIL, accepted_quantity: 0 }] });
  assert.deepEqual(c.bell(c.awjam, '%was changed').map((n) => n.body), ['W0001 10→7', 'W0003 4→0']);
});

test('the branch is reminded in the evening while a delivery is not confirmed', () => {
  const c = setup();
  const o = delivered(c, c.jish, [[c.FF, 3]]);
  // the car left at noon, whatever the clock says while the test runs
  c.db.prepare('UPDATE orders SET dispatched_at=? WHERE id=?').run(new Date(Date.parse(`${D}T12:00:00+03:00`)).toISOString(), o.id);
  const evening = new Date(Date.parse(`${D}T18:30:00+03:00`));
  assert.equal(OA.run(c.db, new Date(Date.parse(`${D}T17:00:00+03:00`))).evening, 0);
  assert.equal(OA.run(c.db, evening).evening, 1);
  assert.equal(OA.run(c.db, evening).evening, 0);
  assert.deepEqual(c.bell(c.jish, 'Delivery of order%').map((n) => n.link), [`#/orders/${o.id}`]);
  // a delivery confirmed before the evening is never reminded
  const o2 = delivered(c, c.awjam, [[c.FF, 3]]);
  S.confirmReceiving(c.db, c.awjam, o2.id, { lines: [{ item_id: c.FF, received_quantity: 3 }] });
  assert.equal(OA.run(c.db, new Date(evening.getTime() + 864e5)).evening, 0);
  // a delivery from long before the reminders existed is left alone, however long it stays unconfirmed
  c.db.prepare('UPDATE orders SET evening_reminded_at=NULL, dispatched_at=? WHERE id=?').run(new Date(evening.getTime() - 4 * 864e5).toISOString(), o.id);
  assert.equal(OA.run(c.db, evening).evening, 0);
});

test('one urgent order a day, with a reason, even after the ordering time; the manager accepts it like any order', () => {
  const c = setup();
  AD.setSettings(c.db, c.admin, { cutoff_time: '00:00', cutoff_days: 0 }); // ordering for today closed at midnight
  assert.throws(() => S.saveBranchOrder(c.db, c.jish, { date: D, source: 1, submit: true, lines: [{ item_id: c.FF, quantity: 5 }] }), /closed at/);
  assert.throws(() => S.saveUrgentOrder(c.db, c.jish, { date: D, reason: '', lines: [{ item_id: c.FF, quantity: 5 }] }), /why/);
  assert.throws(() => S.saveUrgentOrder(c.db, c.jish, { date: D, reason: 'TEST ran out', lines: [] }), /at least one/);
  const u = S.saveUrgentOrder(c.db, c.jish, { date: D, reason: 'TEST ran out of chicken and oil', lines: [{ item_id: c.FF, quantity: 5 }, { item_id: c.WINGS, quantity: 2 }] });
  assert.equal(u.ids.length, 2, 'one per source');
  assert.deepEqual(u.orders.map((o) => [o.status, o.urgent, o.urgent_reason]).sort(), [['SUBMITTED', 1, 'TEST ran out of chicken and oil'], ['SUBMITTED', 1, 'TEST ran out of chicken and oil']]);
  assert.deepEqual(c.bell(c.mgr, 'Urgent order%').map((n) => n.title), [`Urgent order from Jish for ${D}`]);
  assert.equal(c.bell(c.fmgr, 'Urgent order%').length, 1);
  assert.throws(() => S.saveUrgentOrder(c.db, c.jish, { date: D, reason: 'TEST again', lines: [{ item_id: c.FF, quantity: 1 }] }), /Only one urgent order a day/);
  // the normal order of the day is not disturbed
  AD.setSettings(c.db, c.admin, { cutoff_time: '', cutoff_days: 0 });
  const n = S.saveBranchOrder(c.db, c.jish, { date: D, source: 1, submit: true, lines: [{ item_id: c.FF, quantity: 20 }] });
  assert.equal(n.urgent, 0);
  assert.equal(S.branchDayOrder(c.db, c.jish, D).parts.find((p) => p.source.id === 1).order.id, n.id);
  assert.deepEqual(S.listOrders(c.db, c.mgr, { date: D }).map((o) => [o.id, o.urgent]), [[n.id, 0], [u.ids[0], 1]]);
  const w = u.orders.find((o) => o.warehouse_id === 1);
  S.acceptOrder(c.db, c.mgr, w.id, { version: w.version, lines: [{ item_id: c.FF, accepted_quantity: 5 }] });
  assert.equal(S.getOrder(c.db, c.mgr, w.id).status, 'ACCEPTED');
  // a rejected urgent order lets the branch send another
  const f = u.orders.find((o) => o.warehouse_id === 2);
  S.rejectOrder(c.db, c.fmgr, f.id, { reason: 'TEST no wings today' });
  assert.throws(() => S.saveUrgentOrder(c.db, c.jish, { date: D, reason: 'TEST', lines: [{ item_id: c.WINGS, quantity: 1 }] }), /Only one urgent/, 'the warehouse part is still accepted');
});

test('a return starts at the branch with a reason and photos; the manager confirms what arrived, which goes back into stock', () => {
  const c = setup();
  S.confirmStockCount(c.db, c.mgr, { date: D, reason: 'TEST opening', lines: [{ item_id: c.FF, physical_quantity: 50 }] });
  assert.throws(() => BRT.create(c.db, c.jish, { reason: 'OTHER', lines: [{ item_id: c.FF, quantity: 2 }] }), /short note/);
  assert.throws(() => BRT.create(c.db, c.mgr, { reason: 'DAMAGED', lines: [{ item_id: c.FF, quantity: 2 }] }), /Only a branch/);
  const r = BRT.create(c.db, c.jish, { reason: 'DAMAGED', note: 'TEST torn bags', lines: [{ item_id: c.FF, quantity: 4 }, { item_id: c.WINGS, quantity: 1 }] });
  assert.equal(r.ids.length, 2, 'one return per source');
  const wh = BRT.list(c.db, c.mgr, {});
  assert.deepEqual(wh.map((x) => [x.status, x.reason, x.lines.length]), [['SENT', 'DAMAGED', 1]]);
  assert.equal(c.bell(c.mgr, 'Return #%').length, 1);
  assert.equal(S.managerHome(c.db, c.mgr).counts.returns_waiting, 1);
  // a photo on it
  const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(16)]).toString('base64');
  const ph = BS.addPhoto(c.db, c.jish, { kind: 'RETURN', ref_id: wh[0].id, data: png });
  assert.deepEqual(BS.listPhotos(c.db, c.mgr, { kind: 'RETURN', ref_id: wh[0].id }), [{ id: ph.id }]);
  assert.deepEqual(BRT.list(c.db, c.jish, {}).find((x) => x.id === wh[0].id).photo_ids, [ph.id]);
  // the factory manager cannot touch the warehouse's return; only 3 of 4 arrived
  assert.throws(() => BRT.decide(c.db, c.fmgr, wh[0].id, { action: 'receive', received: [] }), /not found/);
  const d = BRT.decide(c.db, c.mgr, wh[0].id, { action: 'receive', received: [{ item_id: c.FF, quantity: 3 }], note: 'TEST one bag missing' });
  assert.deepEqual([d.status, d.units], ['RECEIVED', 3]);
  // damaged goods are recorded as returned and written off at once, so stock is unchanged and the loss shows in Losses
  assert.equal(S.stockOf(c.db, c.FF), 50);
  const adj = c.db.prepare("SELECT kind, reason, branch_id, quantity FROM stock_adjustments WHERE kind IN ('BRANCH_RETURN','WRITE_OFF') ORDER BY id").all();
  assert.deepEqual(adj.map((a) => ({ ...a })), [{ kind: 'BRANCH_RETURN', reason: 'DAMAGED', branch_id: c.jish.branch_id, quantity: 3 }, { kind: 'WRITE_OFF', reason: 'DAMAGED', branch_id: null, quantity: 3 }]);
  assert.deepEqual(c.bell(c.jish, 'Return #%').map((n) => n.body), ['3 of 4 units arrived. TEST one bag missing']);
  assert.throws(() => BRT.decide(c.db, c.mgr, wh[0].id, { action: 'receive', received: [] }), /already closed/);
  // the factory refuses its part, with a reason
  const fac = BRT.list(c.db, c.fmgr, {})[0];
  assert.throws(() => BRT.decide(c.db, c.fmgr, fac.id, { action: 'refuse' }), /reason/);
  BRT.decide(c.db, c.fmgr, fac.id, { action: 'refuse', note: 'TEST not ours' });
  assert.equal(BRT.list(c.db, c.jish, {}).find((x) => x.id === fac.id).status, 'REFUSED');
  assert.equal(BRT.list(c.db, c.user('accounts'), { branch_id: c.jish.branch_id }).length, 2, 'accounts see every branch');
});

test('monthly count: the branch is reminded at the end of the month, and the managers hear who did not count', () => {
  const c = setup();
  const lastDay = new Date(Date.UTC(2026, 3, 0)).toISOString().slice(0, 10); // 2026-03-31
  const branches = c.db.prepare('SELECT COUNT(*) n FROM branches WHERE active=1').get().n;
  c.db.prepare("INSERT INTO branch_counts (branch_id, count_date, created_by, created_at) VALUES (?,?,?,?)").run(c.jish.branch_id, '2026-03-20', c.jish.id, S.now());
  // 28 March: too early. 29 March 09:30: every branch but Jish is reminded, once that day
  assert.equal(OA.run(c.db, new Date('2026-03-28T06:30:00Z')).count_branches, 0);
  assert.equal(OA.run(c.db, new Date('2026-03-29T06:30:00Z')).count_branches, branches - 1);
  assert.equal(OA.run(c.db, new Date('2026-03-29T08:30:00Z')).count_branches, 0);
  assert.deepEqual(c.bell(c.awjam, 'Monthly stock count%').map((n) => n.title), ['Monthly stock count: 2 day(s) left in March 2026']);
  assert.equal(c.bell(c.jish, 'Monthly stock count%').length, 0);
  assert.equal(OA.run(c.db, new Date(`${lastDay}T06:30:00Z`)).count_branches, branches - 1);
  assert.match(c.bell(c.awjam, 'Monthly stock count%').at(-1).title, /last day of March 2026/);
  // 1 April: the warehouse manager and the administrator hear which branches did not count
  const r = OA.run(c.db, new Date('2026-04-01T06:30:00Z'));
  assert.equal(r.count_managers, 1);
  assert.equal(OA.run(c.db, new Date('2026-04-01T07:30:00Z')).count_managers, 0);
  const told = c.bell(c.mgr, '%did not count stock%');
  assert.equal(told[0].title, `${branches - 1} branch(es) did not count stock in March 2026`);
  assert.equal(c.bell(c.admin, '%did not count stock%').length, 1);
  assert.equal(c.bell(c.fmgr, '%did not count stock%').length, 0);
  const board = OA.countBoard(c.db, '2026-03');
  assert.deepEqual([board.counted, board.missing, board.branches[0].count_id === null], [1, branches - 1, true]);
  assert.equal(board.branches.at(-1).branch_name, 'Jish');
});
