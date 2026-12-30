'use strict';
// Money and accounting gaps closed on 24 Dec 2026 (Ahmed's answers): goods without a purchase order, reopening a month in two
// steps, input VAT on the invoice date, one invoice under two suppliers with one VAT number, part payments on old invoices,
// cashiers' change money in the books, and the rest of a partly matched bank line. All data is made up and marked TEST.
const test = require('node:test');
const assert = require('node:assert/strict');
const { openDb } = require('../src/db');
const S = require('../src/services');
const F = require('../src/finance');
const GL = require('../src/ledger');
const P = require('../src/purchasing');
const VT = require('../src/vat');
const SPL = require('../src/supplierload');
const ST = require('../src/staff');
const HC = require('../src/hrcustody');
const RC = require('../src/recurring');
const BK = require('../src/bank');
const { hashPassword } = require('../src/crypto');

const T = S.today(), D = S.addDays(T, -1);
function setup() {
  const { db } = openDb(':memory:');
  const user = (e) => db.prepare('SELECT * FROM users WHERE email=?').get(e);
  const bal = (key) => { GL.sync(db); return db.prepare('SELECT COALESCE(SUM(amount_h),0) s FROM gl_lines WHERE account_id=?').get(GL.accountFor(db, key)).s; };
  const entries = (like) => { GL.sync(db); return db.prepare("SELECT source, entry_date, memo FROM gl_entries WHERE source LIKE ? ORDER BY id").all(like); };
  const notes = (u) => db.prepare('SELECT title, body, link FROM notifications WHERE user_id=? ORDER BY id').all(u.id);
  const item = db.prepare('SELECT id FROM items WHERE warehouse_id=1 AND active=1 ORDER BY id').get().id;
  const acc = user('accounts');
  F.setItemCosts(db, acc, { effective_from: S.addDays(T, -5), lines: [{ item_id: item, unit_cost: '10' }] });
  return { db, user, bal, entries, notes, item, acc, cfo: user('cfo'), wh: user('warehouse'), admin: user('admin') };
}
const lines = (item, quantity = 100, unit_price = '10') => [{ item_id: item, quantity, unit_price }];

test('goods without a purchase order: a reason is required, it is kept with the delivery, and the CFO is told', () => {
  const x = setup();
  const body = { supplier_name: 'TEST No-PO Supplier', date: D, invoice_no: 'TEST-NP-1', lines: lines(x.item) };
  assert.throws(() => P.receiveWithoutOrder(x.db, x.wh, body), /why there is no purchase order/);
  assert.throws(() => P.receiveWithoutOrder(x.db, x.acc, { ...body, no_po_reason: 'x' }), /warehouse or factory manager/);
  const r = P.receiveWithoutOrder(x.db, x.wh, { ...body, no_po_reason: 'TEST urgent, bought the same day' });
  assert.equal(S.listReceipts(x.db, x.wh)[0].no_po_reason, 'TEST urgent, bought the same day');
  assert.equal(F.getSupplierInvoice(x.db, x.acc, r.id).no_po_reason, 'TEST urgent, bought the same day');
  const n = x.notes(x.cfo);
  assert.deepEqual([n.length, n[0].link], [1, `#/invoices/${r.id}`]);
  assert.match(n[0].title, /without a purchase order/);
  assert.match(n[0].body, /TEST urgent/);
  assert.ok(x.db.prepare("SELECT 1 FROM audit_log WHERE action='RECEIVED_WITHOUT_PO' AND entity_id=?").get(r.id));
  // against a purchase order nothing is asked and nobody is told
  const po = P.savePO(x.db, x.wh, { supplier_name: 'TEST No-PO Supplier', lines: [{ item_id: x.item, quantity: 10, unit_price: '10' }], place: true });
  if (po.status === 'PENDING_APPROVAL') P.approvePO(x.db, x.admin, po.id);
  const r2 = P.receivePO(x.db, x.wh, po.id, { date: D, invoice_no: 'TEST-NP-2', lines: [{ item_id: x.item, quantity: 10 }] });
  assert.equal(F.getSupplierInvoice(x.db, x.acc, r2.receipt_id).no_po_reason, null);
  assert.equal(x.notes(x.cfo).length, 1);
});

test('reopening a closed month: the accountant asks with a reason, the CFO reopens or refuses, both are told', () => {
  const x = setup(), month = S.addDays(`${T.slice(0, 7)}-01`, -1).slice(0, 7);
  F.lockPeriod(x.db, x.acc, { month });
  assert.throws(() => F.askReopen(x.db, x.acc, { month }), /reason/);
  assert.throws(() => F.askReopen(x.db, x.cfo, { month, reason: 'TEST' }), /Only the accountant/);
  const q = F.askReopen(x.db, x.acc, { month, reason: 'TEST late supplier invoice' });
  assert.ok(S.isLocked(x.db, `${month}-01`), 'asking does not reopen');
  assert.throws(() => F.askReopen(x.db, x.acc, { month, reason: 'TEST again' }), /already asked/);
  assert.match(x.notes(x.cfo)[0].title, /asks you to reopen/);
  const p = F.listPeriods(x.db, x.cfo).find((m) => m.month === month);
  assert.deepEqual([p.reopen.status, p.reopen.reason, p.reopen.asked_by_name], ['PENDING', 'TEST late supplier invoice', x.acc.name]);
  assert.equal(F.financeHome(x.db, x.cfo).reopen_waiting, 1);
  assert.throws(() => F.decideReopen(x.db, x.acc, q.id, { approve: true }), /Only the CFO/);
  assert.throws(() => F.decideReopen(x.db, x.cfo, q.id, { approve: false }), /why it is refused/);
  F.decideReopen(x.db, x.cfo, q.id, { approve: false, note: 'TEST not now' });
  assert.ok(S.isLocked(x.db, `${month}-01`));
  assert.match(x.notes(x.acc).at(-1).title, /refused to reopen/);
  assert.equal(F.listPeriods(x.db, x.acc).find((m) => m.month === month).reopen.status, 'REFUSED');
  assert.throws(() => F.decideReopen(x.db, x.cfo, q.id, { approve: true }), /already decided/);
  // asked again, withdrawn, asked once more and approved
  const q2 = F.askReopen(x.db, x.acc, { month, reason: 'TEST second thought' });
  F.withdrawReopen(x.db, x.acc, q2.id);
  const q3 = F.askReopen(x.db, x.acc, { month, reason: 'TEST really late invoice' });
  F.decideReopen(x.db, x.cfo, q3.id, { approve: true });
  assert.ok(!S.isLocked(x.db, `${month}-01`));
  assert.match(x.notes(x.acc).at(-1).title, /reopened/);
  const pp = F.listPeriods(x.db, x.acc).find((m) => m.month === month);
  assert.deepEqual([pp.locked, pp.unlock_reason, pp.unlocked_by_name, pp.reopen], [false, 'TEST really late invoice', x.cfo.name, null]);
  assert.ok(x.db.prepare("SELECT 1 FROM audit_log WHERE action='PERIOD_UNLOCKED' AND summary LIKE '%TEST really late invoice%'").get());
});

test('input VAT is in the books on the day the goods came, once the invoice is entered; the payment request adds only what is left', () => {
  const x = setup();
  const r = S.supplierReceipt(x.db, x.wh, { supplier_name: 'TEST VAT Supplier', date: D, lines: lines(x.item) });
  assert.equal(x.bal('VAT_INPUT'), 0, 'no invoice number yet');
  F.updateSupplierInvoice(x.db, x.acc, r.id, { invoice_no: 'TEST-V-1' });
  assert.equal(x.bal('VAT_INPUT'), 15000);
  assert.deepEqual(x.entries('SRV:%').map((e) => e.entry_date), [D]);
  const sid = x.db.prepare("SELECT id FROM suppliers WHERE supplier_name='TEST VAT Supplier'").get().id;
  assert.equal(-x.db.prepare('SELECT SUM(amount_h) s FROM gl_lines WHERE party=?').get(`S:${sid}`).s, 115000, 'owed with VAT from the delivery day');
  assert.equal(VT.vatReturn(x.db, x.acc, { from: D, to: T }).figures.purch_std_vat_h, 15000);
  F.setInvoiceMatched(x.db, x.acc, r.id, { matched: true });
  const pr = F.createPaymentRequest(x.db, x.acc, { supplier_id: sid, receipt_ids: [r.id] });
  assert.equal(pr.vat_h, 15000);
  assert.equal(x.bal('VAT_INPUT'), 15000, 'not twice');
  assert.equal(x.entries('PRV:%').length, 0, 'nothing left for the request to add');
  // a supplier that charges no VAT: the request says so, and the VAT booked on its deliveries comes out again
  F.rejectRequest(x.db, x.cfo, pr.id, { reason: 'TEST' });
  F.createPaymentRequest(x.db, x.acc, { supplier_id: sid, receipt_ids: [r.id], add_vat: false });
  assert.equal(x.bal('VAT_INPUT'), 0);
  assert.equal(x.entries('SRV:%').length, 0);
  // a new delivery not yet in any request keeps its own VAT when the supplier is VAT-registered: one request never changes
  // another document's VAT (audit 28 Dec, MO-1). A supplier with no VAT number whose last request said "no VAT" claims none.
  const r2 = S.supplierReceipt(x.db, x.wh, { supplier_name: 'TEST VAT Supplier', date: D, invoice_no: 'TEST-V-2', lines: lines(x.item, 5) });
  assert.equal(x.entries('SRV:%').length, 0, `receipt #${r2.id}: no VAT number on file, last request without VAT`);
  F.saveSupplier(x.db, x.acc, sid, { supplier_name: 'TEST VAT Supplier', vat_number: '300012345600003' });
  assert.equal(x.entries('SRV:%').length, 1, `receipt #${r2.id} keeps its VAT`);
  assert.equal(x.bal('VAT_INPUT'), 750);
});

test('a request with "no VAT" takes the VAT off its own invoices only; the supplier\'s other invoices keep theirs (audit MO-1)', () => {
  const x = setup();
  const sid = F.saveSupplier(x.db, x.acc, null, { supplier_name: 'TEST VAT Supplier', vat_number: '300012345600003' }).id;
  const r1 = S.supplierReceipt(x.db, x.wh, { supplier_id: sid, date: D, invoice_no: 'TEST-A1', lines: lines(x.item, 10) });
  const r2 = S.supplierReceipt(x.db, x.wh, { supplier_id: sid, date: D, invoice_no: 'TEST-A2', lines: lines(x.item, 10) });
  F.setInvoiceMatched(x.db, x.acc, r1.id, { matched: true }); F.setInvoiceMatched(x.db, x.acc, r2.id, { matched: true });
  assert.equal(x.bal('VAT_INPUT'), 3000);
  F.createPaymentRequest(x.db, x.acc, { supplier_id: sid, receipt_ids: [r1.id], add_vat: false });
  assert.equal(x.entries(`SRV:${r1.id}`).length, 0, 'the requested invoice loses its VAT');
  assert.equal(x.entries(`SRV:${r2.id}`).length, 1, 'the other invoice keeps its VAT');
  assert.equal(x.bal('VAT_INPUT'), 1500);
});

test('a supplier with no VAT number whose latest request said "no VAT" claims no VAT on new deliveries either (review of PR 231)', () => {
  const x = setup();
  const r1 = S.supplierReceipt(x.db, x.wh, { supplier_name: 'TEST Farm No VAT', date: D, invoice_no: 'TEST-N1', lines: lines(x.item, 10) });
  const sid = x.db.prepare("SELECT id FROM suppliers WHERE supplier_name='TEST Farm No VAT'").get().id;
  F.setInvoiceMatched(x.db, x.acc, r1.id, { matched: true });
  F.createPaymentRequest(x.db, x.acc, { supplier_id: sid, receipt_ids: [r1.id], add_vat: false });
  const r2 = S.supplierReceipt(x.db, x.wh, { supplier_name: 'TEST Farm No VAT', date: D, invoice_no: 'TEST-N2', lines: lines(x.item, 10) });
  F.setInvoiceMatched(x.db, x.acc, r2.id, { matched: true });
  assert.equal(x.entries(`SRV:${r2.id}`).length, 0, 'no VAT number and no VAT on the last request: none claimed');
  // the same supplier with a VAT number on file: the new delivery keeps its VAT until its own request says otherwise
  F.saveSupplier(x.db, x.acc, sid, { supplier_name: 'TEST Farm No VAT', vat_number: '300011111100003' });
  assert.equal(x.entries(`SRV:${r2.id}`).length, 1);
});

test('one invoice under two suppliers with the same VAT number: a warning, and the manager may go on with a reason', () => {
  const x = setup();
  const a = F.saveSupplier(x.db, x.acc, null, { supplier_name: 'TEST Gulf Factory', vat_number: '300012345600003' }).id;
  const b = F.saveSupplier(x.db, x.acc, null, { supplier_name: 'TEST Gulf Printing', vat_number: '300012345600003' }).id;
  const ra = S.supplierReceipt(x.db, x.wh, { supplier_id: a, date: D, invoice_no: 'TEST-G-7', lines: lines(x.item, 10) });
  let err;
  try { S.supplierReceipt(x.db, x.wh, { supplier_id: b, date: D, invoice_no: 'TEST-G-7', lines: lines(x.item, 3) }); } catch (e) { err = e; }
  assert.match(err.message, /another supplier with the same VAT number/);
  assert.deepEqual(err.data.duplicates, [{ what: `Receipt #${ra.id} · TEST Gulf Factory`, detail: `TEST-G-7 · ${D}` }]);
  const rb = S.supplierReceipt(x.db, x.wh, { supplier_id: b, date: D, invoice_no: 'TEST-G-7', lines: lines(x.item, 3), override_reason: 'TEST it is a second invoice with the same number' });
  const same = F.getSupplierInvoice(x.db, x.acc, rb.id).same_number;
  assert.deepEqual(same.map((u) => [u.kind, u.id, u.supplier_name]), [['INVOICE', ra.id, 'TEST Gulf Factory']]);
  assert.equal(F.getSupplierInvoice(x.db, x.acc, ra.id).same_number[0].supplier_name, 'TEST Gulf Printing');
  assert.equal(F.payableReceipts(x.db, x.acc, { supplier_id: b })[0].same_number.length, 1);
  // a supplier with a different VAT number is not in it
  const c = F.saveSupplier(x.db, x.acc, null, { supplier_name: 'TEST Other Co', vat_number: '300099999900003' }).id;
  assert.ok(S.supplierReceipt(x.db, x.wh, { supplier_id: c, date: D, invoice_no: 'TEST-G-7', lines: lines(x.item, 1) }).id);
});

test('an old supplier invoice can be paid in parts; what is left stays on the list until it is paid', () => {
  const x = setup(), asAt = S.addDays(T, -10);
  const sid = F.saveSupplier(x.db, x.acc, null, { supplier_name: 'TEST Old Debts' }).id;
  SPL.saveOpening(x.db, x.acc, null, { as_at: asAt, supplier_id: sid, invoice_no: 'TEST-OLD-1', invoice_date: S.addDays(T, -40), amount: '1000' });
  const inv = () => SPL.openInvoices(x.db, sid)[0];
  assert.deepEqual([inv().state, inv().left_h], ['MATCHED', 100000]);
  assert.throws(() => F.createPaymentRequest(x.db, x.acc, { supplier_id: sid, opening: [{ id: inv().id, amount: '1000.01' }] }), /only SAR 1000.00 left/);
  assert.throws(() => F.createPaymentRequest(x.db, x.acc, { supplier_id: sid, opening: [{ id: inv().id, amount: '0' }] }), /Enter the amount/);
  const p1 = F.createPaymentRequest(x.db, x.acc, { supplier_id: sid, opening: [{ id: inv().id, amount: '400' }] });
  assert.deepEqual([p1.subtotal_h, p1.vat_h, p1.total_h, p1.opening[0].amount_h, p1.opening[0].invoice_h], [40000, 0, 40000, 40000, 100000]);
  assert.deepEqual([inv().state, inv().requested_h, inv().paid_h, inv().left_h], ['PARTLY', 40000, 0, 60000]);
  assert.equal(SPL.payableOpening(x.db, sid)[0].left_h, 60000, 'still offered, for what is left');
  assert.throws(() => SPL.removeOpening(x.db, x.acc, inv().id), /already in payment request/);
  F.approveRequest(x.db, x.cfo, p1.id); F.markPaid(x.db, x.cfo, p1.id, { paid_date: T, payment_ref: 'TEST', paid_from: 'TEST Bank' });
  assert.deepEqual([inv().state, inv().paid_h], ['PARTLY', 40000]);
  GL.sync(x.db);
  assert.equal(-x.db.prepare('SELECT SUM(amount_h) s FROM gl_lines WHERE party=?').get(`S:${sid}`).s, 60000, 'the books owe the rest');
  const p2 = F.createPaymentRequest(x.db, x.acc, { supplier_id: sid, opening_ids: [inv().id] }); // the whole of what is left
  assert.equal(p2.total_h, 60000);
  assert.deepEqual([inv().state, inv().left_h], ['IN_REQUEST', 0]);
  assert.equal(SPL.payableOpening(x.db, sid).length, 0);
  F.approveRequest(x.db, x.cfo, p2.id); F.markPaid(x.db, x.cfo, p2.id, { paid_date: T, payment_ref: 'TEST', paid_from: 'TEST Bank' });
  assert.equal(inv().state, 'PAID');
  assert.deepEqual([SPL.listOpening(x.db, x.acc).totals.paid_h, SPL.listOpening(x.db, x.acc).totals.left_h], [100000, 0]);
  assert.equal(x.bal('AP'), 0);
});

test("cashiers' change money is in the books as cash held by staff, and comes back when it is returned", () => {
  const x = setup();
  x.db.prepare("INSERT INTO users (name, email, password_hash, role) VALUES ('TEST HR','test.hr',?,'HR_MANAGER')").run(hashPassword('x'));
  const hr = x.user('test.hr');
  const sid = ST.createStaff(x.db, x.admin, { staff_no: 'TC1', name: 'TEST Cashier', job_title: 'Cashier', workplace: 'TEST place' }).id;
  HC.addCustody(x.db, hr, sid, { kind: 'GIVEN', amount: '500', day: S.addDays(T, -10) });
  assert.deepEqual([x.bal('CASH_STAFF'), x.bal('CASH_HQ')], [50000, -50000]);
  assert.deepEqual(x.entries('HC:%').map((e) => [e.entry_date, e.memo]), [[S.addDays(T, -10), 'Change money given to TEST Cashier']]);
  const back = HC.addCustody(x.db, hr, sid, { kind: 'RETURNED', amount: '200', day: D });
  assert.deepEqual([x.bal('CASH_STAFF'), x.bal('CASH_HQ')], [30000, -30000]);
  HC.cancelCustody(x.db, hr, back.id, { reason: 'TEST typed twice' });
  assert.equal(x.bal('CASH_STAFF'), 50000, 'a cancelled record books nothing');
  assert.equal(x.db.prepare("SELECT grp FROM gl_accounts WHERE sys_key='CASH_STAFF'").get().grp, 'CASH', 'on the balance sheet with the other cash');
});

test('bank: the rest of a line partly matched to a due payment can be set aside and booked (bank charges)', () => {
  const x = setup();
  const M0 = RC.addMonths(`${T.slice(0, 8)}01`, -2), M = M0.slice(0, 7), day = `${M}-05`;
  const bank = BK.saveAccount(x.db, x.cfo, null, { name: 'TEST Main', bank_name: 'TEST Bank', last4: '1234' }).id;
  const cat = RC.listCategories(x.db, x.acc).categories.find((c) => c.name_en === 'Utilities').id;
  const rent = RC.createRecurring(x.db, x.cfo, { name: 'TEST rent', category_id: cat, payment_type: 'FIXED', frequency: 'MONTHLY', start_date: day, backfill: true, beneficiary: 'TEST Landlord', expected_amount: '1000', payment_method: 'BANK_TRANSFER' });
  const occ = RC.getRecurring(x.db, x.acc, rent.id).occurrences.find((o) => o.due_date.startsWith(M));
  const l = BK.addLine(x.db, x.acc, { account_id: bank, txn_date: day, amount: '1025', description: 'TEST LANDLORD RENT AND FEE', direction: 'DEBIT' }).id;
  x.db.prepare("UPDATE bank_lines SET source='IMPORT' WHERE id=?").run(l);   // from the statement: it proves the payment
  BK.matchLine(x.db, x.acc, l, { occurrence_id: occ.id, amount: '1000' });
  BK.setAside(x.db, x.acc, l, { reason: 'TEST bank fee' });
  assert.deepEqual(GL.unbookedLines(x.db, x.acc, {}).lines.map((r) => [r.id, r.amount_h]), [[l, 2500]], 'the rest is offered for booking');
  GL.bookLine(x.db, x.acc, l, { kind: 'ACCOUNT', account_id: GL.accountFor(x.db, 'BANK_CHARGES') });
  assert.deepEqual([x.bal('BANK_CHARGES'), x.bal(`BANK:${bank}`)], [2500, -102500]);
  const line = BK.getLine(x.db, x.acc, l);
  assert.deepEqual([line.status, line.available_h, line.booked_kind], ['MATCHED', 0, 'ACCOUNT']);
  assert.equal(BK.reconciliation(x.db, x.cfo, { account_id: bank, month: M }).can_close, true);
});

test('supplier bank details: the CFO is told of every change, and requests made within 30 days say so (audit MO-5)', () => {
  const x = setup();
  const r = S.supplierReceipt(x.db, x.wh, { supplier_name: 'TEST Bank Change Co', date: D, invoice_no: 'TEST-B-1', lines: lines(x.item, 10) });
  const sid = x.db.prepare("SELECT id FROM suppliers WHERE supplier_name='TEST Bank Change Co'").get().id;
  F.setInvoiceMatched(x.db, x.acc, r.id, { matched: true });
  F.saveSupplier(x.db, x.acc, sid, { bank_name: 'TEST Other Bank', iban: 'SA0380000000608010167519' });
  const told = x.notes(x.cfo).filter((n) => n.title === 'Supplier bank details changed: TEST Bank Change Co');
  assert.equal(told.length, 1);
  assert.equal(told[0].link, `#/supplier-accounts/${sid}`);
  assert.match(told[0].body, /^Changed by Accountant\./);
  const pr = F.createPaymentRequest(x.db, x.acc, { supplier_id: sid, receipt_ids: [r.id] });
  assert.ok(pr.bank_changed, 'the request carries the change');
  assert.equal(pr.bank_changed.by_name, x.acc.name);
  // a name change alone tells nobody
  F.saveSupplier(x.db, x.acc, sid, { contact_name: 'TEST Someone' });
  assert.equal(x.notes(x.cfo).filter((n) => n.title.startsWith('Supplier bank details changed')).length, 1);
});

test('a payment request cannot be made for a supplier that is switched off (audit MO-16)', () => {
  const x = setup();
  const r = S.supplierReceipt(x.db, x.wh, { supplier_name: 'TEST Off Co', date: D, invoice_no: 'TEST-O-1', lines: lines(x.item, 10) });
  const sid = x.db.prepare("SELECT id FROM suppliers WHERE supplier_name='TEST Off Co'").get().id;
  F.setInvoiceMatched(x.db, x.acc, r.id, { matched: true });
  F.saveSupplier(x.db, x.acc, sid, { active: false });
  assert.throws(() => F.createPaymentRequest(x.db, x.acc, { supplier_id: sid, receipt_ids: [r.id] }), /This supplier is switched off/);
  F.saveSupplier(x.db, x.acc, sid, { active: true });
  assert.ok(F.createPaymentRequest(x.db, x.acc, { supplier_id: sid, receipt_ids: [r.id], due_date: S.addDays(T, 10) }).due_date === S.addDays(T, 10));
});

test('the second-approval limit counts requests to suppliers that share one VAT number together (audit MO-20)', () => {
  const x = setup();
  x.db.prepare("INSERT INTO app_meta (key, value) VALUES ('pay.owner_approval_above_h', '150000') ON CONFLICT(key) DO UPDATE SET value=excluded.value").run();
  const a = F.saveSupplier(x.db, x.acc, null, { supplier_name: 'TEST Twin A', vat_number: '300099999900003' }).id;
  const b = F.saveSupplier(x.db, x.acc, null, { supplier_name: 'TEST Twin B', vat_number: '300099999900003' }).id;
  const ra = S.supplierReceipt(x.db, x.wh, { supplier_id: a, date: D, invoice_no: 'TEST-T-A', lines: lines(x.item, 100) }); // 1,000 SAR + VAT
  const rb = S.supplierReceipt(x.db, x.wh, { supplier_id: b, date: D, invoice_no: 'TEST-T-B', lines: lines(x.item, 100) });
  F.setInvoiceMatched(x.db, x.acc, ra.id, { matched: true }); F.setInvoiceMatched(x.db, x.acc, rb.id, { matched: true });
  const pa = F.createPaymentRequest(x.db, x.acc, { supplier_id: a, receipt_ids: [ra.id] });
  assert.equal(F.approveRequest(x.db, x.cfo, pa.id).needs_owner, 0, 'the first is under the limit on its own');
  const pb = F.createPaymentRequest(x.db, x.acc, { supplier_id: b, receipt_ids: [rb.id] });
  assert.equal(F.approveRequest(x.db, x.cfo, pb.id).needs_owner, 1, 'together the twins are over the limit');
});
