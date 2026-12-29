'use strict';
// The History box of a record: who created it, who changed what, who cancelled it. All data is made up and marked TEST.
const test = require('node:test');
const assert = require('node:assert/strict');
const { openDb } = require('../src/db');
const S = require('../src/services');
const H = require('../src/history');

function setup() {
  const { db } = openDb(':memory:');
  const user = (email) => db.prepare('SELECT * FROM users WHERE email=?').get(email);
  const item = (code) => db.prepare('SELECT id FROM items WHERE item_code=?').get(code).id;
  const driver = (name) => db.prepare('SELECT id FROM drivers WHERE name=?').get(name).id;
  return { db, user, item, driver, mgr: user('warehouse'), acc: user('accounts'), admin: user('admin'), jish: user('jish'), awjam: user('awjam') };
}
const D = S.today();
const actions = (h) => h.lines.map((l) => l.action);

test('an order: created, sent, changed by the branch, accepted, loaded, delivered and received, each with the person who did it', () => {
  const { db, mgr, jish, driver, item } = setup();
  const W = item('W0001'), W2 = item('W0002');
  S.confirmStockCount(db, mgr, { date: D, reason: 'TEST', lines: [{ item_id: W, physical_quantity: 100 }, { item_id: W2, physical_quantity: 100 }] });
  const draft = S.saveBranchOrder(db, jish, { date: D, lines: [{ item_id: W, quantity: 5 }] });
  let h = H.recordHistory(db, jish, 'order', draft.id);
  assert.deepEqual(actions(h), ['CREATED'], 'a draft nobody sent shows only who started it');
  assert.equal(h.lines[0].by_name, jish.name);
  assert.ok(h.lines[0].implied, 'read from the order itself, not from the change log');

  S.saveBranchOrder(db, jish, { order_id: draft.id, submit: true, lines: [{ item_id: W, quantity: 5 }] });
  S.saveBranchOrder(db, jish, { order_id: draft.id, lines: [{ item_id: W, quantity: 7 }, { item_id: W2, quantity: 3 }] });
  h = H.recordHistory(db, jish, 'order', draft.id);
  assert.deepEqual(actions(h), ['CREATED', 'ORDER_SENT', 'ORDER_CHANGED']);
  const changed = h.lines[2];
  assert.match(changed.summary, /^Order #\d+ changed by the branch: W0001 5→7, W0002 0→3$/);
  assert.deepEqual(changed.details, [{ item: 'W0001', from: 5, to: 7 }, { item: 'W0002', from: 0, to: 3 }]);
  assert.equal(changed.by_role, 'BRANCH');

  const o = S.getOrder(db, mgr, draft.id);
  S.acceptOrder(db, mgr, o.id, { version: o.version, lines: [{ item_id: W, accepted_quantity: 7 }, { item_id: W2, accepted_quantity: 3 }] });
  S.assignOrder(db, mgr, o.id, { driver_id: driver('Driver 1'), sequence: 1 });
  S.dispatch(db, mgr, { order_ids: [o.id] });
  S.confirmReceiving(db, jish, o.id, { lines: [{ item_id: W, received_quantity: 7 }, { item_id: W2, received_quantity: 3 }] });
  h = H.recordHistory(db, mgr, 'order', o.id);
  assert.deepEqual(actions(h), ['CREATED', 'ORDER_SENT', 'ORDER_CHANGED', 'ORDER_ACCEPTED', 'ORDER_DISPATCHED', 'BRANCH_RECEIVED']);
  assert.equal(h.lines.filter((l) => l.implied).length, 1, 'steps the change log has are not repeated from the order columns');
  assert.equal(h.lines[4].by_name, mgr.name);
  // an order from before these steps were written in the change log: its own columns tell the story
  const old = S.saveBranchOrder(db, jish, { date: S.addDays(D, 1), lines: [{ item_id: W, quantity: 1 }] });
  db.prepare("UPDATE orders SET status='DISPATCHED', submitted_at=?, dispatched_at=?, dispatched_by=? WHERE id=?").run(new Date(Date.now() + 60e3).toISOString(), new Date(Date.now() + 120e3).toISOString(), mgr.id, old.id);
  h = H.recordHistory(db, mgr, 'order', old.id);
  assert.deepEqual(actions(h), ['CREATED', 'ORDER_SENT', 'ORDER_DISPATCHED']);
  assert.deepEqual([h.lines[1].summary, h.lines[1].by_name, h.lines[2].summary, h.lines[2].by_name], ['Order sent to the department', jish.name, 'Order loaded on the car', mgr.name]);
});

test('who may open the record may read its history, nobody else', () => {
  const { db, mgr, jish, awjam, acc, admin, item } = setup();
  const o = S.saveBranchOrder(db, jish, { date: D, submit: true, lines: [{ item_id: item('W0001'), quantity: 5 }] });
  assert.equal(H.recordHistory(db, jish, 'order', o.id).lines.length, 2);
  assert.throws(() => H.recordHistory(db, awjam, 'order', o.id), (e) => e.status === 404, 'another branch');
  assert.equal(H.recordHistory(db, acc, 'order', o.id).lines.length, 2, 'accounts read all orders');
  assert.equal(H.recordHistory(db, admin, 'order', o.id).lines.length, 2, 'the administrator reads everything');
  assert.throws(() => H.recordHistory(db, mgr, 'bank_line', 1), (e) => e.status === 403, 'a manager has no bank lines');
  assert.throws(() => H.recordHistory(db, acc, 'staff', 1), (e) => e.status === 403, 'staff files stay with the administrator');
  // the same rule as the Change Log: reviews and warnings for nobody here, staff records (all staff_* kinds) for the administrator only
  const gm = { ...admin, role: 'GENERAL_MANAGER' };
  for (const e of ['hr_reviews', 'hr_warnings']) for (const u of [admin, gm, acc]) assert.throws(() => H.recordHistory(db, u, e, 1), (x) => x.status === 403, `${e} for ${u.role}`);
  for (const e of ['staff', 'staff_item', 'staff_schedule', 'staff_import', 'staff_place', 'staff_rules', 'hr_person', 'user', 'settings']) {
    assert.throws(() => H.recordHistory(db, gm, e, 1), (x) => x.status === 403, `${e} for the General Manager`);
    assert.deepEqual(H.recordHistory(db, admin, e, 1).lines, [], `${e} for the administrator`);
  }
  assert.throws(() => H.recordHistory(db, acc, 'order', 'x'), (e) => e.status === 400);
  assert.throws(() => H.recordHistory(db, acc, 'order', 999999), (e) => e.status === 404);
  assert.throws(() => H.recordHistory(db, admin, 'no such thing!', 1), (e) => e.status === 400);
  assert.deepEqual(H.recordHistory(db, admin, 'nothing_yet', 1).lines, [], 'a kind with no lines is an empty history, not an error, for head office');
});

test('a supplier: its history is the change log lines of that supplier, with what changed', () => {
  const { db, acc } = setup();
  const F = require('../src/finance');
  const s = F.saveSupplier(db, acc, null, { supplier_name: 'TEST Supplier Co' });
  F.saveSupplier(db, acc, s.id, { supplier_name: 'TEST Supplier Co', phone: '0500000000', vat_number: '300000000000003' });
  const h = H.recordHistory(db, acc, 'supplier', s.id);
  assert.deepEqual(actions(h), ['SUPPLIER_ADDED', 'SUPPLIER_UPDATED']);
  assert.ok(Array.isArray(h.lines[1].details.changes) && h.lines[1].details.changes.length >= 2, 'the fields that changed are listed');
  assert.equal(h.lines[1].by_name, acc.name);
});
