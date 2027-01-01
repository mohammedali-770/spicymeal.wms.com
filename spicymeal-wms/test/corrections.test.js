'use strict';
// Putting mistakes right: deliveries, production batches, branch waste, orders nobody decided on, and the average cost
// after a late or corrected price. Each test failed before the change. All data is made up, marked TEST.
const test = require('node:test');
const assert = require('node:assert/strict');
const { openDb } = require('../src/db');
const S = require('../src/services');
const F = require('../src/finance');
const GL = require('../src/ledger');
const P = require('../src/purchasing');
const BS = require('../src/branchstock');
const C = require('../src/costing');
const FA = require('../src/factory');
const X = require('../src/corrections');

const T = S.today(), D = S.addDays(T, -1), D5 = S.addDays(T, -5);
function setup() {
  const { db } = openDb(':memory:');
  const user = (e) => db.prepare('SELECT * FROM users WHERE email=?').get(e);
  const mgr = (w) => db.prepare("SELECT * FROM users WHERE role='WAREHOUSE_MANAGER' AND warehouse_id=?").get(w);
  const acc = user('accounts'), wh = mgr(1), fac = mgr(2), br = db.prepare("SELECT * FROM users WHERE role='BRANCH' ORDER BY id").get();
  const items = db.prepare('SELECT id, item_code FROM items WHERE warehouse_id=1 AND active=1 AND orderable=1 ORDER BY id').all();
  const fitems = db.prepare('SELECT id, item_code FROM items WHERE warehouse_id=2 AND active=1 ORDER BY id').all();
  const bal = (key) => { GL.sync(db); return db.prepare('SELECT COALESCE(SUM(amount_h),0) s FROM gl_lines WHERE account_id=?').get(GL.accountFor(db, key)).s; };
  const cost = (item, unit, from = S.addDays(T, -20)) => F.setItemCosts(db, acc, { effective_from: from, lines: [{ item_id: item, unit_cost: unit }] });
  const deliver = (item, quantity, price, extra = {}) => S.supplierReceipt(db, wh, { supplier_name: 'TEST Supplier', date: D, lines: [{ item_id: item, quantity, unit_price: price, expiry_date: S.addDays(T, 30) }], ...extra }).id;
  return { db, acc, cfo: user('cfo'), wh, fac, br, items, fitems, bal, cost, deliver, stock: (i) => S.stockOf(db, i) };
}
const sid = (x) => x.db.prepare("SELECT id FROM suppliers WHERE supplier_name='TEST Supplier'").get().id;
const again = { override_reason: 'TEST second delivery' };

test('accounts correct the quantity of a delivery: stock, expiry lot, invoice and books follow', () => {
  const x = setup(), i = x.items[0].id;
  x.cost(i, '10');
  const r = x.deliver(i, 100, '10');
  assert.equal(x.bal('AP'), -100000);
  assert.throws(() => X.correctDelivery(x.db, x.acc, r, { lines: [{ item_id: i, quantity: 10 }] }), /why/);
  assert.throws(() => X.correctDelivery(x.db, x.wh, r, { reason: 'TEST', lines: [{ item_id: i, quantity: 10 }] }), /accounts/i);
  const v = X.correctDelivery(x.db, x.acc, r, { reason: 'TEST typed a zero too many', lines: [{ item_id: i, quantity: 10 }] });
  assert.deepEqual([v.lines[0].quantity, v.total_h, x.stock(i)], [10, 10000, 10]);
  assert.equal(S.lotsOnHand(x.db, 1).find((l) => l.source_id === r).quantity, 10);
  assert.deepEqual([x.bal('AP'), x.bal('INV:1')], [-10000, 10000]);
});

test('a delivery is cancelled: it leaves stock, the supplier account and the purchase order, and its invoice number is free again', () => {
  const x = setup(), i = x.items[0].id;
  x.cost(i, '10');
  const r = x.deliver(i, 100, '10', { invoice_no: 'TEST-1' });
  X.cancelDelivery(x.db, x.acc, r, { reason: 'TEST wrong supplier' });
  assert.deepEqual([x.stock(i), x.bal('AP'), x.bal('INV:1'), F.payableReceipts(x.db, x.acc, { supplier_id: sid(x) }).length, S.lotsOnHand(x.db, 1).length], [0, 0, 0, 0, 0]);
  assert.equal(F.listSupplierInvoices(x.db, x.acc, {}).receipts.length, 0);
  assert.equal(F.listSupplierInvoices(x.db, x.acc, { status: 'CANCELLED' }).receipts[0].state, 'CANCELLED');
  assert.throws(() => X.cancelDelivery(x.db, x.acc, r, { reason: 'TEST' }), /already cancelled/);
  assert.throws(() => F.setInvoiceMatched(x.db, x.acc, r, { matched: true }), /already cancelled/);
  assert.ok(x.deliver(i, 50, '10', { invoice_no: 'TEST-1' }));
});

test('a delivery on a purchase order: the order is open again after a cancel', () => {
  const x = setup(), i = x.items[0].id;
  const sid = Number(x.db.prepare("INSERT INTO suppliers (supplier_name) VALUES ('TEST Supplier')").run().lastInsertRowid);
  const po = Number(x.db.prepare("INSERT INTO purchase_orders (number, supplier_id, warehouse_id, status, order_date, total_h, created_by, created_at) VALUES ('TEST-PO',?,1,'APPROVED',?,1000,?,?)").run(sid, D, x.wh.id, S.now()).lastInsertRowid);
  x.db.prepare('INSERT INTO purchase_order_items (po_id, item_id, quantity, unit_price_h) VALUES (?,?,10,100)').run(po, i);
  const got = P.receivePO(x.db, x.wh, po, { date: D, lines: [{ item_id: i, quantity: 10 }] });
  assert.equal(got.status, 'RECEIVED');
  X.correctDelivery(x.db, x.acc, got.receipt_id, { reason: 'TEST', lines: [{ item_id: i, quantity: 4 }] });
  assert.equal(P.getPO(x.db, x.wh, po).status, 'PARTIALLY_RECEIVED');
  X.cancelDelivery(x.db, x.cfo, got.receipt_id, { reason: 'TEST' });
  const o = P.getPO(x.db, x.wh, po);
  assert.deepEqual([o.status, o.lines[0].received, o.receipts.length], ['APPROVED', 0, 0]);
});

test('goods counted after the mistake: the count is kept, and the shortage it booked is reversed', () => {
  const x = setup(), i = x.items[0].id;
  x.cost(i, '10');
  const r = x.deliver(i, 100, '10');
  S.confirmStockCount(x.db, x.wh, { date: T, reason: 'TEST count', lines: [{ item_id: i, physical_quantity: 10 }] });
  assert.equal(x.bal('COUNT_DIFF'), 90000);
  X.correctDelivery(x.db, x.acc, r, { reason: 'TEST', lines: [{ item_id: i, quantity: 10 }] });
  assert.deepEqual([x.stock(i), x.bal('COUNT_DIFF'), x.bal('INV:1'), x.bal('AP')], [10, 0, 10000, -10000]);
});

test('a delivery whose goods already left is not pushed below zero, and one in a payment request or a closed month is refused', () => {
  const x = setup(), i = x.items[0].id;
  const r = x.deliver(i, 100, '10', { invoice_no: 'TEST-1' });
  P.addAdjustment(x.db, x.wh, { kind: 'WRITE_OFF', date: T, reason: 'DAMAGED', lines: [{ item_id: i, quantity: 95 }] });
  assert.throws(() => X.cancelDelivery(x.db, x.acc, r, { reason: 'TEST' }), /only 5 is in stock/);
  assert.equal(F.getSupplierInvoice(x.db, x.acc, r).cancelled_at, null);
  F.setInvoiceMatched(x.db, x.acc, r, { matched: true });
  assert.throws(() => X.cancelDelivery(x.db, x.acc, r, { reason: 'TEST' }), /Un-check/);
  F.createPaymentRequest(x.db, x.acc, { supplier_id: sid(x), receipt_ids: [r] });
  assert.throws(() => X.cancelDelivery(x.db, x.acc, r, { reason: 'TEST' }), /payment request/);
  const old = S.supplierReceipt(x.db, x.wh, { supplier_name: 'TEST Supplier', date: S.addDays(T, -70), lines: [{ item_id: i, quantity: 5 }] }).id;
  x.db.prepare('INSERT INTO periods (month, locked, locked_by, locked_at) VALUES (?,1,?,?)').run(S.addDays(T, -70).slice(0, 7), x.cfo.id, S.now());
  assert.throws(() => X.cancelDelivery(x.db, x.acc, old, { reason: 'TEST' }), /closed/i);
});

test('the same goods sent twice without an invoice number are questioned', () => {
  const x = setup(), i = x.items[0].id;
  const r = x.deliver(i, 100, '10');
  assert.throws(() => x.deliver(i, 100, '10'), (e) => e.data?.duplicate === true && e.data.duplicates.length === 1);
  assert.ok(x.deliver(i, 101, '10'));
  assert.ok(x.deliver(i, 100, '11'), 'another price is another delivery');
  assert.ok(x.deliver(i, 100, '10', again));
  X.cancelDelivery(x.db, x.acc, r, { reason: 'TEST' });
});

test('a production batch is cancelled: what was used comes back, what was made goes out, and the yield check forgets it', () => {
  const x = setup(), [a, b] = x.fitems.map((f) => f.id);
  x.cost(a, '4'); x.cost(b, '9');
  S.supplierReceipt(x.db, x.fac, { supplier_name: 'TEST Supplier', date: D, lines: [{ item_id: a, quantity: 50, unit_price: '4' }] });
  const p = S.recordProduction(x.db, x.fac, { date: D, inputs: [{ item_id: a, quantity: 20 }], outputs: [{ item_id: b, quantity: 10 }] });
  assert.notEqual(x.bal('PROD_VAR'), 0);
  assert.throws(() => X.cancelProduction(x.db, x.wh, p.id, { reason: 'TEST' }), /not found/);
  X.cancelProduction(x.db, x.fac, p.id, { reason: 'TEST wrong item' });
  assert.deepEqual([x.stock(a), x.stock(b), x.bal('PROD_VAR')], [50, 0, 0]);
  assert.equal(FA.yieldCheck(x.db, x.fac, {}).batches.length, 0);
  assert.equal(F.factoryYield(x.db, x.acc, {}).batches.length, 0);
  assert.ok(S.listProduction(x.db, x.fac)[0].cancelled_at);
});

test('branch waste: cancelled by the branch, gone from the report and the books; an item never received needs a note', () => {
  const x = setup(), i = x.items[0].id;
  x.cost(i, '10');
  assert.throws(() => BS.addWaste(x.db, x.br, { date: T, item_id: i, quantity: 5, reason: 'EXPIRED' }), /no record of receiving/);
  const w = BS.addWaste(x.db, x.br, { date: T, item_id: i, quantity: 5, reason: 'EXPIRED', note: 'TEST opening stock' });
  assert.equal(x.bal('WASTE'), 5000);
  const other = x.db.prepare("SELECT * FROM users WHERE role='BRANCH' AND branch_id<>? ORDER BY id").get(x.br.branch_id);
  assert.throws(() => X.cancelWaste(x.db, other, w.id, { reason: 'TEST' }), /not found/);
  X.cancelWaste(x.db, x.br, w.id, { reason: 'TEST' });
  assert.deepEqual([x.bal('WASTE'), BS.wasteReport(x.db, x.acc, {}).total_h, BS.listWaste(x.db, x.br, {}).length], [0, 0, 0]);
  assert.throws(() => X.cancelWaste(x.db, x.acc, w.id, { reason: 'TEST' }), /already/);
});

test('an order nobody decided on can be taken back once its day has passed, and today’s order goes through', () => {
  const x = setup(), i = x.items[0].id;
  const o = S.saveBranchOrder(x.db, x.br, { date: T, source: 1, submit: true, lines: [{ item_id: i, quantity: 5 }] });
  assert.throws(() => S.cancelLateOrder(x.db, x.br, o.id), /not passed/);
  x.db.prepare('UPDATE orders SET order_date=? WHERE id=?').run(D, o.id);
  // today's order goes through even while yesterday's still waits (one order per day per source), and the old one can be taken back
  const send = () => S.saveBranchOrder(x.db, x.br, { date: T, source: 1, submit: true, lines: [{ item_id: i, quantity: 5 }] });
  assert.equal(send().status, 'SUBMITTED');
  assert.equal(S.cancelLateOrder(x.db, x.br, o.id).status, 'REJECTED');
});

test('an undecided order in a closed month can still be taken back or rejected, but not accepted', () => {
  const x = setup(), i = x.items[0].id;
  const old = S.addDays(`${T.slice(0, 7)}-01`, -1);
  const send = () => S.saveBranchOrder(x.db, x.br, { date: T, source: 1, submit: true, lines: [{ item_id: i, quantity: 5 }] });
  const late = () => { const o = send(); x.db.prepare('UPDATE orders SET order_date=? WHERE id=?').run(old, o.id); return o; };
  const a = late();
  F.lockPeriod(x.db, x.acc, { month: old.slice(0, 7) });
  assert.throws(() => S.acceptOrder(x.db, x.wh, a.id, { lines: [{ item_id: i, requested_quantity: 5, accepted_quantity: 5 }] }), /closed|locked/i);
  assert.equal(S.cancelLateOrder(x.db, x.br, a.id).status, 'REJECTED');
  const b = send();
  assert.equal(b.status, 'SUBMITTED');
  x.db.prepare('UPDATE orders SET order_date=? WHERE id=?').run(S.addDays(old, -1), b.id);
  assert.equal(S.rejectOrder(x.db, x.wh, b.id, { reason: 'TEST too late' }).status, 'REJECTED');
  assert.equal(send().status, 'SUBMITTED');
});

test('a branch that confirms far more than was sent has to write a note', () => {
  const x = setup(), i = x.items[0].id;
  x.deliver(i, 100, '10');
  const o = S.saveBranchOrder(x.db, x.br, { date: T, source: 1, submit: true, lines: [{ item_id: i, quantity: 5 }] });
  S.acceptOrder(x.db, x.wh, o.id, { lines: [{ item_id: i, requested_quantity: 5, accepted_quantity: 5 }] });
  x.db.prepare("UPDATE orders SET status='DISPATCHED' WHERE id=?").run(o.id);
  const got = (q, notes) => S.confirmReceiving(x.db, x.br, o.id, { lines: [{ item_id: i, received_quantity: q }], notes });
  assert.throws(() => got(50), /5 was sent, but you entered 50/);
  assert.equal(got(50, 'TEST really came').status, 'RECEIVED');
});

test('average cost: a price entered or corrected later, a late delivery, and a cancelled one', () => {
  const x = setup(), i = x.items[0].id, at = () => C.costAt(x.db, i, T);
  C.setSettings(x.db, x.acc, { auto_average: true });
  x.deliver(i, 100, '10');
  assert.equal(at(), 1000);
  const r = x.deliver(i, 100, undefined, again); // no price yet: comes in at 10
  assert.equal(at(), 1000);
  F.updateSupplierInvoice(x.db, x.acc, r, { lines: [{ item_id: i, unit_price: '20' }] });
  assert.equal(at(), 1500, '100 at 10 and 100 at 20');
  F.updateSupplierInvoice(x.db, x.acc, r, { lines: [{ item_id: i, unit_price: '12' }] });
  assert.equal(at(), 1100);
  x.deliver(i, 200, '14', { date: D5 }); // dated before the cost price in force
  assert.equal(at(), 1250, '200 at 11 and 200 at 14');
  X.cancelDelivery(x.db, x.acc, r, { reason: 'TEST' });
  assert.equal(at(), Math.round((400 * 1250 - 100 * 1200) / 300));
});
