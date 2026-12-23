'use strict';
// Problems found by trying the system as each kind of user. All test data is made up and marked TEST.
const test = require('node:test');
const assert = require('node:assert/strict');
const { openDb } = require('../src/db');
const S = require('../src/services');
const F = require('../src/finance');
const GL = require('../src/ledger');
const AR = require('../src/receivables');
const VT = require('../src/vat');

function setup() {
  const { db } = openDb(':memory:');
  const user = (email) => db.prepare('SELECT * FROM users WHERE email=?').get(email);
  const item = (code) => db.prepare('SELECT id FROM items WHERE item_code=?').get(code).id;
  return { db, mgr: user('warehouse'), fmgr: user('factory'), acc: user('accounts'), cfo: user('cfo'), user, item, acct: (key) => GL.accountFor(db, key) };
}
const D = S.today();
const TOMORROW = S.addDays(D, 1);

test('money received: the same invoice listed twice is refused with a clear message, not a server error', () => {
  const { db, acc, acct } = setup();
  const c = AR.saveCustomer(db, acc, null, { name: 'TEST Receipt client' });
  const i = AR.createInvoice(db, acc, { customer_id: c.id, date: D, lines: [{ description: 'TEST meals', quantity: 1, unit_price: '100' }] });
  const body = { customer_id: c.id, date: D, amount: '115', account_id: acct('CASH_HQ'), allocations: [{ invoice_id: i.id, amount: '57.50' }, { invoice_id: i.id, amount: '57.50' }] };
  assert.throws(() => AR.addReceipt(db, acc, body), (e) => e.status === 400 && /listed twice/.test(e.message));
  assert.equal(db.prepare('SELECT COUNT(*) n FROM cust_receipts').get().n, 0, 'nothing is saved');
  AR.addReceipt(db, acc, { ...body, allocations: [{ invoice_id: i.id, amount: '115' }] });
  assert.equal(AR.getInvoice(db, acc, i.id).open_h, 0);
});

test('VAT return: zero-rated lines on an invoice that also has standard-rated lines are reported as zero-rated sales', () => {
  const { db, acc } = setup();
  const c = AR.saveCustomer(db, acc, null, { name: 'TEST Mixed VAT client' });
  const before = VT.vatReturn(db, acc, { from: D, to: D }).figures;
  const i = AR.createInvoice(db, acc, { customer_id: c.id, date: D, lines: [
    { description: 'TEST catering', quantity: 1, unit_price: '1000' },
    { description: 'TEST zero-rated export', quantity: 1, unit_price: '500', vat_rate: '0' }] });
  assert.deepEqual([i.subtotal_h, i.vat_h, i.total_h], [150000, 15000, 165000]);
  let f = VT.vatReturn(db, acc, { from: D, to: D }).figures;
  assert.equal(f.sales_std_base_h - before.sales_std_base_h, 100000, 'only the 15% line is standard-rated');
  assert.equal(f.sales_std_vat_h - before.sales_std_vat_h, 15000);
  assert.equal(f.sales_zero_base_h - before.sales_zero_base_h, 50000, 'the 0% line is zero-rated');
  // a credit note giving back part of each line
  AR.createCredit(db, acc, i.id, { date: D, reason: 'TEST part returned', lines: [
    { description: 'TEST catering', quantity: 1, unit_price: '100' },
    { description: 'TEST zero-rated export', quantity: 1, unit_price: '50', vat_rate: '0' }] });
  f = VT.vatReturn(db, acc, { from: D, to: D }).figures;
  assert.equal(f.sales_std_base_h - before.sales_std_base_h, 90000);
  assert.equal(f.sales_zero_base_h - before.sales_zero_base_h, 45000);
  assert.equal(f.output_h - before.output_h, 13500);
  // an invoice that is wholly zero-rated is still zero-rated, and one wholly at 15% still standard-rated
  AR.createInvoice(db, acc, { customer_id: c.id, date: D, lines: [{ description: 'TEST zero only', quantity: 1, unit_price: '200', vat_rate: '0' }] });
  AR.createInvoice(db, acc, { customer_id: c.id, date: D, lines: [{ description: 'TEST standard only', quantity: 1, unit_price: '300' }] });
  f = VT.vatReturn(db, acc, { from: D, to: D }).figures;
  assert.equal(f.sales_std_base_h - before.sales_std_base_h, 120000);
  assert.equal(f.sales_zero_base_h - before.sales_zero_base_h, 65000);
  assert.equal(f.output_h - before.output_h, 18000);
});

test('things that have already happened cannot be dated in the future: deliveries, stock counts, production, payments', () => {
  const { db, mgr, fmgr, acc, cfo, item } = setup();
  const FF = item('W0001');
  const future = /cannot be in the future/;
  assert.throws(() => S.supplierReceipt(db, mgr, { supplier_name: 'TEST Supplier', date: TOMORROW, lines: [{ item_id: FF, quantity: 10 }] }), future);
  assert.throws(() => S.confirmStockCount(db, mgr, { date: TOMORROW, reason: 'TEST count', lines: [{ item_id: FF, physical_quantity: 5 }] }), future);
  assert.equal(S.stockOf(db, FF), 0, 'stock did not change');
  const RAW = item('FR001'), NUG = item('F0006');
  S.supplierReceipt(db, fmgr, { supplier_name: 'TEST Poultry', date: D, lines: [{ item_id: RAW, quantity: 10 }] });
  assert.throws(() => S.recordProduction(db, fmgr, { date: TOMORROW, inputs: [{ item_id: RAW, quantity: 1 }], outputs: [{ item_id: NUG, quantity: 2 }] }), future);
  S.recordProduction(db, fmgr, { date: D, inputs: [{ item_id: RAW, quantity: 1 }], outputs: [{ item_id: NUG, quantity: 2 }] });

  const r = S.supplierReceipt(db, mgr, { supplier_name: 'TEST Supplier', invoice_no: 'TEST-INV-9', date: D, lines: [{ item_id: FF, quantity: 10, unit_price: '5' }] });
  const sup = db.prepare("SELECT id FROM suppliers WHERE supplier_name='TEST Supplier'").get().id;
  F.setInvoiceMatched(db, acc, r.id, { matched: true });
  const pr = F.createPaymentRequest(db, acc, { supplier_id: sup, receipt_ids: [r.id] });
  F.approveRequest(db, cfo, pr.id);
  assert.throws(() => F.markPaid(db, cfo, pr.id, { paid_date: TOMORROW, payment_ref: 'TEST-TRF', paid_from: 'TEST Bank' }), future);
  assert.equal(F.markPaid(db, cfo, pr.id, { paid_date: D, payment_ref: 'TEST-TRF', paid_from: 'TEST Bank' }).status, 'PAID');
});

test('VAT return: the filing date must fall after the period and not in the future, with a message that says so', () => {
  const { db, cfo } = setup();
  const kind = VT.periodKind(db);
  const prev = VT.periodOf(S.addDays(VT.periodOf(D, kind).from, -1), kind);
  assert.throws(() => VT.fileReturn(db, cfo, { from: prev.from, to: prev.to, filed_date: S.addDays(prev.to, -1) }), /cannot be before the period ends/);
  assert.throws(() => VT.fileReturn(db, cfo, { from: prev.from, to: prev.to, filed_date: TOMORROW }), /cannot be in the future/);
});

test('books: a payment dated in a closed month does not change that month — it is booked on an open day', () => {
  const { db, mgr, acc, cfo, item } = setup();
  const prev = GL.internal.prevMonth(D.slice(0, 7));
  const inPrev = () => db.prepare('SELECT COUNT(*) n, COALESCE(SUM(ABS(amount_h)),0) s FROM gl_lines WHERE substr(d,1,7)=?').get(prev);
  F.lockPeriod(db, acc, { month: prev });
  const before = inPrev();
  const r = S.supplierReceipt(db, mgr, { supplier_name: 'TEST Supplier', invoice_no: 'TEST-INV-C1', date: D, lines: [{ item_id: item('W0001'), quantity: 4, unit_price: '25' }] });
  const sup = db.prepare("SELECT id FROM suppliers WHERE supplier_name='TEST Supplier'").get().id;
  F.setInvoiceMatched(db, acc, r.id, { matched: true });
  const pr = F.createPaymentRequest(db, acc, { supplier_id: sup, receipt_ids: [r.id] });
  F.approveRequest(db, cfo, pr.id);
  F.markPaid(db, cfo, pr.id, { paid_date: `${prev}-20`, payment_ref: 'TEST-LATE', paid_from: 'TEST Bank' });
  GL.sync(db, { force: true });
  assert.deepEqual(inPrev(), before, 'nothing new in the closed month');
  const e = db.prepare("SELECT entry_date, memo FROM gl_entries WHERE source=?").get(`PRP:${pr.id}`) || db.prepare('SELECT entry_date, memo FROM gl_entries WHERE ref=? AND memo LIKE ?').get(pr.number, 'Paid%');
  assert.ok(e, 'the payment is in the books');
  assert.equal(S.isLocked(db, e.entry_date), false, 'on an open day');
  assert.match(e.memo, /closed/);
});

test('books: an entry put on an open day (a correction or a late record) keeps that day when the books are rebuilt later', () => {
  const { db, mgr, acc, cfo, item, acct } = setup();
  const FX = require('../src/fixedassets');
  const prev = GL.internal.prevMonth(D.slice(0, 7)), m1 = GL.internal.prevMonth(prev);
  const a = FX.createAsset(db, acc, { name: 'TEST oven', category: 'KITCHEN', location: 'HEAD_OFFICE', acquired_date: `${m1}-01`, cost: '1200', life_months: 12, funding: 'PAID', paid_account_id: acct('CASH_HQ') });
  F.lockPeriod(db, acc, { month: m1 });
  F.lockPeriod(db, acc, { month: prev });
  FX.updateAsset(db, acc, a.id, { life_months: 6 }); // a correction for the closed months
  const r = S.supplierReceipt(db, mgr, { supplier_name: 'TEST Supplier', invoice_no: 'TEST-INV-D1', date: D, lines: [{ item_id: item('W0001'), quantity: 1, unit_price: '5' }] });
  F.setInvoiceMatched(db, acc, r.id, { matched: true });
  const pr = F.createPaymentRequest(db, acc, { supplier_id: db.prepare("SELECT id FROM suppliers WHERE supplier_name='TEST Supplier'").get().id, receipt_ids: [r.id] });
  F.approveRequest(db, cfo, pr.id);
  F.markPaid(db, cfo, pr.id, { paid_date: `${prev}-20`, payment_ref: 'TEST-LATE', paid_from: 'TEST Bank' }); // a late record
  GL.sync(db, { force: true });
  const moved = () => db.prepare("SELECT source, entry_date FROM gl_entries WHERE memo LIKE 'Correction%' OR memo LIKE '%already closed%' ORDER BY source").all();
  const first = moved();
  assert.ok(first.length >= 2);
  assert.ok(first.every((e) => e.entry_date === D));
  const RealDate = global.Date;
  global.Date = class extends RealDate { constructor(...x) { if (x.length) super(...x); else super(RealDate.now() + 3 * 864e5); } static now() { return RealDate.now() + 3 * 864e5; } };
  try {
    assert.notEqual(S.today(), D);
    GL.sync(db, { force: true });
  } finally { global.Date = RealDate; }
  assert.deepEqual(moved(), first, 'three days later the entries are still on the day they were booked');
});

test('production: an expiry date before the production date is refused with a message about production, not about receiving', () => {
  const { db, fmgr, item } = setup();
  const NUG = item('F0006');
  assert.throws(() => S.recordProduction(db, fmgr, { date: D, outputs: [{ item_id: NUG, quantity: 2, expiry_date: S.addDays(D, -1) }] }),
    (e) => e.status === 400 && e.message === 'The expiry date is before the production date');
  assert.throws(() => S.supplierReceipt(db, fmgr, { supplier_name: 'TEST Poultry', date: D, lines: [{ item_id: item('FR001'), quantity: 1, expiry_date: S.addDays(D, -1) }] }),
    (e) => e.status === 400 && e.message === 'The expiry date is before the date received');
});

test('reports: totals of losses, branch waste and supplier invoices count every entry, not only the newest 500', () => {
  const { db, mgr, acc, user, item } = setup();
  const P = require('../src/purchasing'), BS = require('../src/branchstock');
  const FF = item('W0001'), n = 510, jish = user('jish'), at = S.now();
  const sup = Number(db.prepare("INSERT INTO suppliers (supplier_name) VALUES ('TEST Supplier')").run().lastInsertRowid);
  db.tx(() => {
    const adj = db.prepare("INSERT INTO stock_adjustments (kind, warehouse_id, adj_date, item_id, quantity, reason, unit_cost_h, created_by, created_at) VALUES ('WRITE_OFF',?,?,?,1,'EXPIRED',1000,?,?)");
    const waste = db.prepare("INSERT INTO branch_waste (branch_id, waste_date, item_id, quantity, reason, unit_cost_h, created_by, created_at) VALUES (?,?,?,1,'SPILLED',1000,?,?)");
    const rec = db.prepare('INSERT INTO supplier_receipts (warehouse_id, supplier_id, received_date, received_by, created_at) VALUES (?,?,?,?,?)');
    const line = db.prepare('INSERT INTO supplier_receipt_items (receipt_id, item_id, quantity, unit_cost_h) VALUES (?,?,1,1000)');
    for (let i = 0; i < n; i++) {
      adj.run(mgr.warehouse_id, D, FF, mgr.id, at);
      waste.run(jish.branch_id, D, FF, jish.id, at);
      line.run(Number(rec.run(mgr.warehouse_id, sup, D, mgr.id, at).lastInsertRowid), FF);
    }
  });
  const l = P.lossesReport(db, acc, { from: D, to: D });
  assert.deepEqual([l.written_off.quantity, l.written_off.value_h, l.by_item[0].value_h, l.rows.length], [n, n * 1000, n * 1000, n]);
  const w = BS.wasteReport(db, acc, { from: D, to: D });
  assert.deepEqual([w.quantity, w.total_h, w.by_branch[0].entries, w.rows.length], [n, n * 1000, n, n]);
  const inv = F.listSupplierInvoices(db, acc, { from: D, to: D });
  assert.deepEqual([inv.by_supplier_month[0].receipts, inv.by_supplier_month[0].total_h, inv.receipts.length], [n, n * 1000, n]);
  // the plain lists still show the newest 500 only
  assert.equal(P.listAdjustments(db, acc, {}).length, 500);
  assert.equal(BS.listWaste(db, acc, {}).length, 500);
});
