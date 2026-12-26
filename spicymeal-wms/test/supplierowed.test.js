'use strict';
// Paying suppliers: goods returned come off, equipment on credit goes through a request, one invoice number used twice is shown,
// and a bank line is tied only to a request of the same amount. Each test failed before the change. All data is made up, marked TEST.
const test = require('node:test');
const assert = require('node:assert/strict');
const { openDb } = require('../src/db');
const S = require('../src/services');
const F = require('../src/finance');
const GL = require('../src/ledger');
const P = require('../src/purchasing');
const SA = require('../src/supplieraccounts');
const PY = require('../src/payables');
const FX = require('../src/fixedassets');
const RC = require('../src/recurring');
const BK = require('../src/bank');
const VAT = require('../src/vat');
const OW = require('../src/supplierowed');

const T = S.today(), D = S.addDays(T, -1);
function setup() {
  const { db } = openDb(':memory:');
  const user = (e) => db.prepare('SELECT * FROM users WHERE email=?').get(e);
  const wh = db.prepare("SELECT * FROM users WHERE role='WAREHOUSE_MANAGER' AND warehouse_id=1").get();
  const bal = (key) => { GL.sync(db); return db.prepare('SELECT COALESCE(SUM(amount_h),0) s FROM gl_lines WHERE account_id=?').get(GL.accountFor(db, key)).s; };
  const acc = user('accounts'), item = db.prepare('SELECT id FROM items WHERE warehouse_id=1 AND active=1 ORDER BY id').get().id;
  // a checked delivery of 100 at SAR 10; the item's cost price is SAR 9
  F.setItemCosts(db, acc, { effective_from: S.addDays(T, -5), lines: [{ item_id: item, unit_cost: '9' }] });
  const deliver = (no, qty = 100, price = '10') => { const r = S.supplierReceipt(db, wh, { supplier_name: 'TEST Supplier', date: D, invoice_no: no, lines: [{ item_id: item, quantity: qty, unit_price: price }] }); F.setInvoiceMatched(db, acc, r.id, { matched: true }); return r.id; };
  const r1 = deliver('TEST-1');
  const sid = db.prepare("SELECT id FROM suppliers WHERE supplier_name='TEST Supplier'").get().id;
  const giveBack = (qty) => { P.addAdjustment(db, wh, { kind: 'SUPPLIER_RETURN', date: D, reason: 'QUALITY', supplier_id: sid, lines: [{ item_id: item, quantity: qty }] }); return db.prepare('SELECT MAX(id) id FROM stock_adjustments').get().id; };
  const pay = (pr) => { F.approveRequest(db, user('cfo'), pr.id); F.markPaid(db, user('cfo'), pr.id, { paid_date: T, payment_ref: 'TEST', paid_from: 'TEST Bank' }); };
  const owed = () => SA.getSupplierAccount(db, acc, sid).summary;
  return { db, user, wh, acc, cfo: user('cfo'), item, deliver, r1, sid, giveBack, pay, owed, bal };
}

test('goods returned to a supplier come off the payment request at the price the supplier charged, before VAT', () => {
  const x = setup();
  x.giveBack(40);
  assert.deepEqual([x.owed().ready_h, SA.listSupplierAccounts(x.db, x.acc).rows[0].ready_h], [60000, 60000]);
  assert.equal(PY.payables(x.db, x.acc).total_h, 69000, 'the payables calendar counts it too: 600 and its VAT');
  const pr = F.createPaymentRequest(x.db, x.acc, { supplier_id: x.sid, receipt_ids: [x.r1] }); // a caller that knows nothing of returns
  assert.deepEqual([pr.subtotal_h, pr.vat_h, pr.total_h, pr.returns[0].amount_h, pr.returns[0].quantity], [60000, 9000, 69000, 40000, 40]);
  assert.equal(x.bal('SUPPLIER_CLAIMS'), 0);
  assert.equal(x.bal('PPV'), 10000 - 4000, 'bought 100 at 1 over cost, 40 of them went back');
  assert.equal(x.owed().owed_h, 69000);
  x.pay(pr);
  assert.equal(x.owed().owed_h, 0);
  assert.equal(x.bal('AP'), 0);
  assert.equal(OW.openReturns(x.db, x.sid).length, 0);
});

test('a returned request gives the goods returned back; accounts may change the amount or leave a return for later', () => {
  const x = setup(), a = x.giveBack(10), b = x.giveBack(5);
  const pr = F.createPaymentRequest(x.db, x.acc, { supplier_id: x.sid, receipt_ids: [x.r1], returns: [{ id: a, amount: '80' }] });
  assert.equal(pr.subtotal_h, 92000);
  assert.deepEqual(OW.openReturns(x.db, x.sid).map((r) => r.id), [b]);
  F.rejectRequest(x.db, x.cfo, pr.id, { reason: 'TEST' });
  assert.deepEqual(OW.openReturns(x.db, x.sid).map((r) => r.id), [a, b]);
  assert.equal(x.bal('SUPPLIER_CLAIMS'), 15 * 900);
  assert.equal(F.createPaymentRequest(x.db, x.acc, { supplier_id: x.sid, receipt_ids: [x.r1], returns: [] }).subtotal_h, 100000);
});

test('returns worth more than the invoices are refused when chosen, and wait for a later request when not', () => {
  const x = setup(), small = x.deliver('TEST-2', 2), a = x.giveBack(40);
  assert.throws(() => F.createPaymentRequest(x.db, x.acc, { supplier_id: x.sid, receipt_ids: [small], returns: [{ id: a }] }), /worth more than the invoices/);
  assert.throws(() => F.createPaymentRequest(x.db, x.acc, { supplier_id: x.sid, receipt_ids: [small], returns: [{ id: a, amount: '20' }] }), /nothing to pay/);
  assert.equal(F.createPaymentRequest(x.db, x.acc, { supplier_id: x.sid, receipt_ids: [small] }).returns.length, 0);
  assert.equal(OW.openReturns(x.db, x.sid).length, 1);
});

const asset = (x, over = {}) => FX.createAsset(x.db, x.acc, { name: 'TEST Oven', category: 'KITCHEN', location: 'HEAD_OFFICE', acquired_date: D, cost: '10000', vat: '1500', life_months: 60, funding: 'SUPPLIER', supplier_id: x.sid, invoice_no: 'TEST-FA', ...over });
test('equipment bought on credit is paid through a payment request, and its VAT is not added twice', () => {
  const x = setup(), a = asset(x);
  assert.equal(a.owed, true);
  assert.ok(PY.payables(x.db, x.acc).rows.some((r) => r.kind === 'ASSET' && r.amount_h === 1150000));
  const before = x.bal('VAT_INPUT');
  assert.equal(before, 165000, 'VAT on the delivery (150) and on the asset (1,500) is booked on the invoice date');
  const pr = F.createPaymentRequest(x.db, x.acc, { supplier_id: x.sid, receipt_ids: [x.r1], asset_ids: [a.id] });
  assert.deepEqual([pr.subtotal_h, pr.vat_h, pr.total_h], [1250000, 15000, 1265000]);
  assert.equal(x.bal('VAT_INPUT'), before, 'the payment request adds no VAT a second time');
  assert.equal(VAT.vatReturn(x.db, x.acc, { from: D.slice(0, 8) + '01', to: T }).figures.purch_std_base_h, 1100000, 'the amount the VAT is on: 10,000 and 1,000');
  assert.throws(() => FX.updateAsset(x.db, x.acc, a.id, { cost: '9000' }), /payment request PR-/);
  assert.throws(() => FX.cancelAsset(x.db, x.cfo, a.id, { reason: 'TEST' }), /cannot be cancelled/);
  assert.throws(() => F.createPaymentRequest(x.db, x.acc, { supplier_id: x.sid, asset_ids: [a.id] }), /no longer waiting/);
  x.pay(pr);
  assert.equal(x.owed().owed_h, 0);
  assert.equal(FX.getAsset(x.db, x.acc, a.id).request.number, pr.number);
});

test('equipment needs an invoice number to be requested, and one already paid by hand is not offered again', () => {
  const x = setup(), a = asset(x, { invoice_no: '' });
  assert.throws(() => F.createPaymentRequest(x.db, x.acc, { supplier_id: x.sid, asset_ids: [a.id] }), /must have an invoice number/);
  assert.throws(() => OW.assetPaidElsewhere(x.db, x.acc, a.id, {}), /how and when/);
  assert.throws(() => OW.assetPaidElsewhere(x.db, x.cfo, a.id, { note: 'TEST' }), /Only accounts/);
  OW.assetPaidElsewhere(x.db, x.acc, a.id, { note: 'TEST transfer' });
  assert.deepEqual([OW.openAssets(x.db).length, FX.getAsset(x.db, x.acc, a.id).owed], [0, false]);
});

test('one invoice number recorded in two sections is shown to accounts and the CFO', () => {
  const x = setup();
  const cat = RC.listCategories(x.db, x.acc).categories[0].id;
  const rp = RC.createRecurring(x.db, x.cfo, { name: 'TEST bill', category_id: cat, payment_type: 'VARIABLE', frequency: 'MONTHLY', start_date: T, supplier_id: x.sid, payment_method: 'BANK_TRANSFER' });
  const occ = RC.getRecurring(x.db, x.acc, rp.id).occurrences[0];
  x.db.prepare('UPDATE payment_occurrences SET invoice_no=? WHERE id=?').run('test 1', occ.id);
  assert.deepEqual(F.getSupplierInvoice(x.db, x.acc, x.r1).same_number.map((u) => [u.kind, u.id]), [['RECURRING', occ.id]]);
  assert.deepEqual(RC.getOccurrence(x.db, x.acc, occ.id).same_number.map((u) => [u.kind, u.id]), [['INVOICE', x.r1]]);
  assert.equal(F.payableReceipts(x.db, x.acc, { supplier_id: x.sid })[0].same_number.length, 1);
  const pr = F.createPaymentRequest(x.db, x.acc, { supplier_id: x.sid, receipt_ids: [x.r1] });
  assert.equal(F.getPaymentRequest(x.db, x.cfo, pr.id).receipts[0].same_number.length, 1);
  // the delivery is cancelled (entered by mistake): its number is free again
  x.db.prepare("UPDATE supplier_receipts SET cancelled_at='2026-01-01T00:00:00Z' WHERE id=?").run(x.r1);
  assert.equal(RC.getOccurrence(x.db, x.acc, occ.id).same_number.length, 0);
});

test('a bank line is booked as a payment request only when the amounts are the same', () => {
  const x = setup(), pr = F.createPaymentRequest(x.db, x.acc, { supplier_id: x.sid, receipt_ids: [x.r1] });
  x.pay(pr);
  const bank = BK.saveAccount(x.db, x.cfo, null, { name: 'TEST Main', bank_name: 'TEST Bank', last4: '1234' }).id;
  const line = (amount) => BK.addLine(x.db, x.acc, { account_id: bank, txn_date: T, amount, description: 'TEST transfer', direction: 'DEBIT' }).id;
  assert.throws(() => GL.bookLine(x.db, x.acc, line('1510'), { kind: 'REQUEST', pr_id: pr.id }), /amounts must be the same/);
  GL.bookLine(x.db, x.acc, line('1150'), { kind: 'REQUEST', pr_id: pr.id });
  assert.equal(x.bal(`BANK:${bank}`), -115000);
});
