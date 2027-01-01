'use strict';
// 28 Dec 2026 audit, supply chain: counts dated earlier, production below zero, the day-order dates, an order the
// branch took back, deliveries for a switched-off supplier. All data is made up and marked TEST.
const test = require('node:test');
const assert = require('node:assert/strict');
const { openDb } = require('../src/db');
const S = require('../src/services');
const P = require('../src/purchasing');
const DB = require('../src/dashboard');

function setup() {
  const { db } = openDb(':memory:');
  const user = (email) => db.prepare('SELECT * FROM users WHERE email=?').get(email);
  const item = (code) => db.prepare('SELECT id FROM items WHERE item_code=?').get(code).id;
  const branch = db.prepare("SELECT u.* FROM users u WHERE u.role='BRANCH' ORDER BY u.id").get();
  return { db, mgr: user('warehouse'), fmgr: user('factory'), cfo: user('cfo'), branch, item };
}
const T = S.today();
const daysAgo = (n) => S.addDays(T, -n);
const stamp = (date) => `${date}T08:00:00.000Z`; // 11:00 Riyadh on that day
// a ledger entry made on an earlier day (the ledger is append-only, so a test writes the dated row itself)
const ledger = (db, itemId, delta, type, at, user, refId = 9999) => db.prepare(`INSERT INTO inventory_transactions (item_id, transaction_type, quantity, direction, reference_type, reference_id, warehouse_id, created_by, created_at)
  VALUES (?,?,?,?,?,?,1,?,?)`).run(itemId, type, Math.abs(delta), delta > 0 ? 1 : -1, type === 'SUPPLIER_RECEIPT' ? 'SUPPLIER_RECEIPT' : 'ORDER', refId, user.id, at);

test('stock count dated earlier: compared with the stock at the end of that day, not with the stock today', () => {
  const { db, mgr, item } = setup();
  const FF = item('W0001');
  // 100 arrived four days ago, 50 arrived today; three days ago the shelf held 100
  ledger(db, FF, 100, 'SUPPLIER_RECEIPT', stamp(daysAgo(4)), mgr);
  S.supplierReceipt(db, mgr, { supplier_name: 'TEST Supplier', date: T, lines: [{ item_id: FF, quantity: 50, unit_price: '5' }] });
  assert.equal(S.stockOf(db, FF), 150);
  const r = S.confirmStockCount(db, mgr, { date: daysAgo(3), reason: 'TEST late count', lines: [{ item_id: FF, physical_quantity: 100 }] });
  assert.deepEqual([r.results[0].system_quantity, r.results[0].variance, r.adjusted], [100, 0, 0], 'the count matched the stock of its day: no difference');
  assert.equal(S.stockOf(db, FF), 150, 'the 50 that came later are still in stock');
  // the same count dated today is compared with the stock now
  const r2 = S.confirmStockCount(db, mgr, { date: T, reason: 'TEST count today', lines: [{ item_id: FF, physical_quantity: 140 }] });
  assert.deepEqual([r2.results[0].system_quantity, r2.results[0].variance], [150, -10]);
  assert.equal(S.stockOf(db, FF), 140);
});

test('stock count dated earlier: goods accepted for a branch and still on the shelf that day are expected there', () => {
  const { db, mgr, branch, item } = setup();
  const FF = item('W0001');
  ledger(db, FF, 100, 'SUPPLIER_RECEIPT', stamp(daysAgo(4)), mgr);
  // an order accepted three days ago (stock left the ledger then) and loaded only yesterday
  const oid = Number(db.prepare("INSERT INTO orders (branch_id, warehouse_id, order_date, status, created_by, created_at, submitted_at, accepted_by, accepted_at, dispatched_at) VALUES (?,?,?,'DISPATCHED',?,?,?,?,?,?)")
    .run(branch.branch_id, 1, daysAgo(3), branch.id, stamp(daysAgo(3)), stamp(daysAgo(3)), mgr.id, stamp(daysAgo(3)), stamp(daysAgo(1))).lastInsertRowid);
  db.prepare('INSERT INTO order_items (order_id, item_id, requested_quantity, accepted_quantity) VALUES (?,?,30,30)').run(oid, FF);
  ledger(db, FF, -30, 'BRANCH_ORDER_ACCEPTED', stamp(daysAgo(3)), mgr, oid);
  // two days ago the shelf still held all 100 (70 in the ledger + 30 waiting for the car)
  const r = S.confirmStockCount(db, mgr, { date: daysAgo(2), reason: 'TEST', lines: [{ item_id: FF, physical_quantity: 100 }] });
  assert.deepEqual([r.results[0].system_quantity, r.results[0].awaiting_dispatch, r.results[0].variance], [100, 30, 0]);
});

test('stock count dated earlier: a delivery dated that day but typed in later counts on its own date (review of PR 231)', () => {
  const { db, mgr, item } = setup();
  const FF = item('W0001');
  ledger(db, FF, 100, 'SUPPLIER_RECEIPT', stamp(daysAgo(4)), mgr);
  // 50 arrived yesterday, typed in today; yesterday's shelf held 150
  S.supplierReceipt(db, mgr, { supplier_name: 'TEST Supplier', date: daysAgo(1), lines: [{ item_id: FF, quantity: 50, unit_price: '5' }] });
  const r = S.confirmStockCount(db, mgr, { date: daysAgo(1), reason: 'TEST', lines: [{ item_id: FF, physical_quantity: 150 }] });
  assert.deepEqual([r.results[0].system_quantity, r.results[0].variance], [150, 0]);
  assert.equal(S.stockOf(db, FF), 150);
});

test('stock count dated earlier: a second count for the same day sees the first count\'s difference (review of PR 231)', () => {
  const { db, mgr, item } = setup();
  const FF = item('W0001');
  ledger(db, FF, 100, 'SUPPLIER_RECEIPT', stamp(daysAgo(4)), mgr);
  const r1 = S.confirmStockCount(db, mgr, { date: daysAgo(1), reason: 'TEST first', lines: [{ item_id: FF, physical_quantity: 90 }] });
  assert.equal(r1.results[0].variance, -10);
  // the corrected count for the same day: compared with 90, not with 100 again
  const r2 = S.confirmStockCount(db, mgr, { date: daysAgo(1), reason: 'TEST corrected', lines: [{ item_id: FF, physical_quantity: 95 }] });
  assert.deepEqual([r2.results[0].system_quantity, r2.results[0].variance], [90, 5]);
  assert.equal(S.stockOf(db, FF), 95);
});

test('production: raw material taken below zero is reported, like a branch order', () => {
  const { db, fmgr, item } = setup();
  const RAW = item('FR001'), NUG = item('F0002');
  const r = S.recordProduction(db, fmgr, { date: T, inputs: [{ item_id: RAW, quantity: 40 }], outputs: [{ item_id: NUG, quantity: 10 }] });
  assert.equal(r.negative_stock.length, 1);
  assert.deepEqual([r.negative_stock[0].item_code, r.negative_stock[0].stock], ['FR001', -40]);
  S.supplierReceipt(db, fmgr, { supplier_name: 'TEST Poultry', date: T, lines: [{ item_id: RAW, quantity: 100 }] });
  assert.deepEqual(S.recordProduction(db, fmgr, { date: T, inputs: [{ item_id: RAW, quantity: 5 }], outputs: [{ item_id: NUG, quantity: 2 }] }).negative_stock, []);
});

test('new order dates: while one source is still waiting, the branch is told the other source is the only one open', () => {
  const { db, branch, item } = setup();
  let d = S.dayOrderDates(db, branch);
  assert.equal(d.partial, false);
  assert.equal(d.open_sources.length, 2);
  // today's warehouse part sent and not yet decided
  S.saveDayOrder(db, branch, { date: T, submit: true, lines: [{ item_id: item('W0001'), quantity: 5 }] });
  d = S.dayOrderDates(db, branch);
  assert.equal(d.partial, true);
  assert.deepEqual(d.open_sources.map((s) => s.code), ['FAC']);
  assert.ok(d.free_dates.includes(S.addDays(T, 1)), 'tomorrow is still offered, for the factory part');
});

test('an undecided order the branch takes back is a branch cancellation, not a rejection by the department', () => {
  const { db, branch, mgr, cfo, item } = setup();
  const Y = daysAgo(1);
  const oid = Number(db.prepare("INSERT INTO orders (branch_id, warehouse_id, order_date, status, created_by, created_at, submitted_at) VALUES (?,?,?,'SUBMITTED',?,?,?)")
    .run(branch.branch_id, 1, Y, branch.id, stamp(Y), stamp(Y)).lastInsertRowid);
  db.prepare('INSERT INTO order_items (order_id, item_id, requested_quantity) VALUES (?,?,3)').run(oid, item('W0001'));
  const o = S.cancelLateOrder(db, branch, oid);
  assert.equal(o.status, 'REJECTED');
  assert.ok(o.branch_cancelled_at, 'marked as taken back by the branch');
  const score = DB.branchScorecard(db, cfo, { from: Y, to: T });
  assert.equal(score.branches.find((b) => b.branch_id === branch.branch_id).rejected, 0, 'not counted against the branch');
  assert.equal(score.departments.find((w) => w.id === 1).rejected, 0, 'not counted against the warehouse either');
  // a real rejection by the department still counts for the department
  const oid2 = Number(db.prepare("INSERT INTO orders (branch_id, warehouse_id, order_date, status, created_by, created_at, submitted_at) VALUES (?,?,?,'SUBMITTED',?,?,?)")
    .run(branch.branch_id, 1, T, branch.id, stamp(T), stamp(T)).lastInsertRowid);
  db.prepare('INSERT INTO order_items (order_id, item_id, requested_quantity) VALUES (?,?,3)').run(oid2, item('W0001'));
  S.rejectOrder(db, mgr, oid2, { reason: 'TEST out of stock' });
  assert.equal(DB.branchScorecard(db, cfo, { from: Y, to: T }).departments.find((w) => w.id === 1).rejected, 1);
});

test('a purchase order for a switched-off supplier takes no delivery', () => {
  const { db, mgr, item } = setup();
  const sid = Number(db.prepare("INSERT INTO suppliers (supplier_name) VALUES ('TEST Gone Supplier')").run().lastInsertRowid);
  const po = Number(db.prepare("INSERT INTO purchase_orders (number, supplier_id, warehouse_id, status, order_date, total_h, created_by, created_at) VALUES ('TEST-PO-OFF',?,1,'APPROVED',?,1000,?,?)").run(sid, T, mgr.id, S.now()).lastInsertRowid);
  db.prepare('INSERT INTO purchase_order_items (po_id, item_id, quantity, unit_price_h) VALUES (?,?,10,100)').run(po, item('W0001'));
  db.prepare('UPDATE suppliers SET active=0 WHERE id=?').run(sid);
  assert.throws(() => P.receivePO(db, mgr, po, { date: T, lines: [{ item_id: item('W0001'), quantity: 10 }] }), /switched off/);
  db.prepare('UPDATE suppliers SET active=1 WHERE id=?').run(sid);
  assert.equal(P.receivePO(db, mgr, po, { date: T, lines: [{ item_id: item('W0001'), quantity: 10 }] }).status, 'RECEIVED');
});
