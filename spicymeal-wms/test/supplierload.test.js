'use strict';
// Suppliers from an Excel file, and supplier opening balances paid through payment requests. All data is made up, marked TEST.
const test = require('node:test');
const assert = require('node:assert/strict');
const { openDb } = require('../src/db');
const S = require('../src/services');
const F = require('../src/finance');
const GL = require('../src/ledger');
const PY = require('../src/payables');
const SA = require('../src/supplieraccounts');
const SPL = require('../src/supplierload');

const T = S.today(), AS_AT = S.addDays(T, -10), OLD = S.addDays(T, -40), IBAN = 'SA0380000000608010167519';
function setup() {
  const { db } = openDb(':memory:');
  const user = (email) => db.prepare('SELECT * FROM users WHERE email=?').get(email);
  const bal = (key) => { GL.sync(db); return db.prepare('SELECT COALESCE(SUM(amount_h),0) s FROM gl_lines WHERE account_id=?').get(GL.accountFor(db, key)).s; };
  const x = { db, bal, acc: user('accounts'), cfo: user('cfo'), wh: user('warehouse') };
  x.sup = (name, more = {}) => F.saveSupplier(db, x.acc, null, { supplier_name: name, ...more }).id;
  x.load = (rows, commit = true, as_at = AS_AT) => SPL.importOpening(db, x.acc, { as_at, rows, commit });
  x.owed = (id) => { GL.sync(db); return -db.prepare("SELECT COALESCE(SUM(amount_h),0) s FROM gl_lines WHERE party=?").get(`S:${id}`).s; };
  x.pay = (id, d = T) => { F.approveRequest(db, x.cfo, id); return F.markPaid(db, x.cfo, id, { paid_date: d, payment_ref: 'TEST-1', paid_from: 'TEST Bank' }); };
  return x;
}
const inv = (supplier_name, invoice_no, amount, more = {}) => ({ supplier_name, invoice_no, amount, invoice_date: OLD, ...more });

test('suppliers file: checked first, then added; loading it again changes nothing', () => {
  const { db, acc, cfo } = setup();
  const rows = [
    { row: 2, supplier_name: 'TEST Falcon Packaging', vat_number: '300012345600003', phone: '501234567', iban: 'SA03 8000 0000 6080 1016 7519', bank_name: 'TEST Bank', payment_terms_days: '30 days' },
    { row: 3, supplier_name: 'مؤسسة تجربة للخضار', payment_terms_days: '٤٥' },
    { row: 4, supplier_name: 'test falcon packaging' }, { row: 5, supplier_name: '', phone: '0500000000' },
    { row: 6, supplier_name: 'TEST Bad Iban', iban: 'SA0380000000608010167518' }, { row: 7, supplier_name: 'TEST Cut Vat', vat_number: '3.00012E+14' }];
  const before = db.prepare('SELECT COUNT(*) n FROM suppliers').get().n;
  const look = SPL.importSuppliers(db, acc, { rows });
  assert.deepEqual(look.rows.map((r) => r.action), ['ADD', 'ADD', 'PROBLEM', 'PROBLEM', 'PROBLEM', 'PROBLEM']);
  assert.match(look.rows[2].error, /already on row 2/);
  assert.match(look.rows[4].error, /IBAN is not correct/);
  assert.match(look.rows[5].error, /Excel shortened/);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM suppliers').get().n, before, 'a check saves nothing');
  SPL.importSuppliers(db, acc, { rows, commit: true });
  const s = db.prepare("SELECT * FROM suppliers WHERE supplier_name='TEST Falcon Packaging'").get();
  assert.deepEqual([s.phone, s.iban, s.payment_terms_days], ['0501234567', IBAN, 30]);
  assert.equal(db.prepare("SELECT payment_terms_days d FROM suppliers WHERE supplier_name='مؤسسة تجربة للخضار'").get().d, 45);
  const again = SPL.importSuppliers(db, acc, { rows });
  assert.deepEqual([again.counts.ADD, again.counts.UPDATE, again.counts.SAME], [0, 0, 2]);
  assert.throws(() => SPL.importSuppliers(db, cfo, { rows }), /Only the accountant/);
});

test('suppliers file: one the warehouse already added is never added twice without asking', () => {
  const { db, acc, sup } = setup();
  const a = sup('TEST Al-Watania Poultry', { contact_name: 'TEST Person' }), b = sup('TEST Other', { vat_number: '300099999900003' });
  const rows = [{ row: 2, supplier_name: 'TEST Alwatania Poultry Co. Ltd', vat_number: '300011111100003', contact_name: '' }, { row: 3, supplier_name: 'Completely Different', vat_number: '300099999900003' }];
  const look = SPL.importSuppliers(db, acc, { rows });
  assert.deepEqual(look.rows.map((r) => [r.action, r.candidates[0].id, r.candidates[0].why]), [['CHOOSE', a, 'Similar name'], ['CHOOSE', b, 'Same VAT number']]);
  assert.throws(() => SPL.importSuppliers(db, acc, { rows, commit: true }), /Choose which supplier/);
  const n = db.prepare('SELECT COUNT(*) n FROM suppliers').get().n;
  SPL.importSuppliers(db, acc, { rows: [{ ...rows[0], use: a }, { ...rows[1], use: 'new' }], commit: true });
  const s = db.prepare('SELECT * FROM suppliers WHERE id=?').get(a);
  assert.deepEqual([s.supplier_name, s.vat_number, s.contact_name], ['TEST Alwatania Poultry Co. Ltd', '300011111100003', 'TEST Person'], 'renamed and completed; the empty cell erased nothing');
  assert.equal(db.prepare('SELECT COUNT(*) n FROM suppliers').get().n, n + 1);
  // Arabic: the company words and letter forms do not hide it; two different names are not mixed up
  const { alike, words } = SPL.internal;
  assert.ok(alike(words('شركة الوطنية للدواجن'), words('الوطنيه للدواجن المحدودة')));
  assert.ok(!alike(words('شركة النخيل التجارية'), words('شركة الفرسان التجارية')));
  assert.ok(!alike(words('TEST Gulf Trading Co'), words('Najd Trading Co')));
});

test('suppliers file: a wrong IBAN that was saved earlier does not stop the rest of the row', () => {
  const { db, acc, sup } = setup();
  const wrong = 'SA4480000123456789012345', a = sup('TEST A', { iban: wrong });
  const r = SPL.importSuppliers(db, acc, { rows: [{ supplier_name: 'TEST A', iban: wrong, cr_number: '1010101010' }], commit: true });
  assert.equal(r.rows[0].action, 'UPDATE');
  assert.match(r.rows[0].warning, /IBAN looks wrong/);
  assert.equal(db.prepare('SELECT cr_number FROM suppliers WHERE id=?').get(a).cr_number, '1010101010');
});

test('suppliers file: bank details stay as they are while a payment request is waiting', () => {
  const { db, acc, sup, load } = setup();
  const a = sup('TEST A', { iban: IBAN });
  load([inv('TEST A', 'X1', '100')]);
  F.createPaymentRequest(db, acc, { supplier_id: a, opening_ids: [SPL.openInvoices(db, a)[0].id] });
  const r = SPL.importSuppliers(db, acc, { rows: [{ supplier_name: 'TEST A', iban: 'SA4420000001234567891234' }] });
  assert.equal(r.rows[0].action, 'PROBLEM');
});

test('opening invoices: in the books once, on the day before the start, against opening balances and without VAT', () => {
  const { db, acc, sup, load, bal, owed } = setup();
  const a = sup('TEST A', { payment_terms_days: 30 }); sup('TEST B');
  const dmy = OLD.split('-').reverse().join('/');
  const rows = [inv('TEST A', 'INV-1', '1,150.00', { invoice_date: dmy }), inv('test a', 'INV-2', 'SAR 500', { due_date: T }), inv('TEST B', '0077', 230.5), inv('TEST A', 'inv 1', '5'), inv('Unknown Firm', 'N1', '9'),
    inv('TEST B', 'NEG', '-20'), inv('TEST B', 'LATE', '20', { invoice_date: T }), inv('TEST B', 'US', '20', { invoice_date: '12/31/2025' })];
  const look = load(rows, false);
  assert.deepEqual(look.rows.map((r) => r.action), ['ADD', 'ADD', 'ADD', 'PROBLEM', 'PROBLEM', 'PROBLEM', 'PROBLEM', 'PROBLEM']);
  assert.equal(bal('AP'), 0, 'a check saves nothing');
  load(rows);
  assert.deepEqual([bal('AP'), bal('OPENING'), bal('VAT_INPUT'), owed(a)], [-188050, 188050, 0, 165000]);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM gl_entries WHERE source LIKE 'SOI:%' AND entry_date=?").get(AS_AT).n, 3);
  const list = SPL.listOpening(db, acc);
  assert.equal(list.totals.total_h, 188050);
  assert.equal(list.rows.find((o) => o.invoice_no === 'INV-1').due_date, S.addDays(OLD, 30), 'due from the payment terms');
  // the same file again: nothing twice; a corrected amount changes the invoice
  assert.equal(load(rows, false).counts.SAME, 3);
  load([inv('TEST A', 'INV-1', '1000')]);
  assert.equal(owed(a), 150000);
  SPL.removeOpening(db, acc, SPL.openInvoices(db, a).find((o) => o.invoice_no === 'INV-2').id);
  assert.equal(owed(a), 100000);
});

test('opening invoices: requested, approved and paid like any other, with no VAT added a second time', () => {
  const { db, acc, sup, load, bal, owed, pay } = setup();
  const a = sup('TEST A', { iban: IBAN });
  load([inv('TEST A', 'INV-1', '1150'), inv('TEST A', 'INV-2', '230')]);
  const [one, two] = SPL.openInvoices(db, a);
  // together with a new delivery, which does get VAT
  const item = db.prepare('SELECT id FROM items WHERE warehouse_id=1 LIMIT 1').get().id;
  const rid = S.supplierReceipt(db, db.prepare("SELECT * FROM users WHERE role='WAREHOUSE_MANAGER'").get(), { supplier_id: a, date: T, invoice_no: 'NEW-1', lines: [{ item_id: item, quantity: 10 }] }).id;
  F.updateSupplierInvoice(db, acc, rid, { lines: [{ item_id: item, unit_price: '10' }] });
  F.setInvoiceMatched(db, acc, rid, { matched: true });
  assert.equal(SA.listSupplierAccounts(db, acc).rows.find((r) => r.id === a).ready_h, 138000 + 10000);
  assert.equal(PY.payables(db, acc).rows.filter((r) => r.kind === 'OPENING').length, 2);
  const pr = F.createPaymentRequest(db, acc, { supplier_id: a, receipt_ids: [rid], opening_ids: [one.id] });
  assert.deepEqual([pr.subtotal_h, pr.vat_h, pr.total_h, pr.opening.length], [125000, 1500, 126500, 1]);
  GL.sync(db);
  assert.equal(db.prepare("SELECT base_h FROM gl_lines WHERE vat_box='PURCHASES'").get().base_h, 10000, 'the VAT return counts only the new delivery');
  assert.throws(() => F.createPaymentRequest(db, acc, { supplier_id: a, opening_ids: [one.id] }), /no longer available/);
  assert.throws(() => SPL.removeOpening(db, acc, one.id), /already in payment request/);
  assert.throws(() => SPL.saveOpening(db, acc, one.id, inv('', 'INV-1', '1')), /already in payment request/);
  assert.equal(load([inv('TEST A', 'INV-1', '5')], false).rows[0].action, 'PROBLEM');
  assert.throws(() => pay(pr.id, AS_AT), /must be dated after/);
  F.markPaid(db, db.prepare("SELECT * FROM users WHERE role='CFO'").get(), pr.id, { paid_date: T, payment_ref: 'TEST-1', paid_from: 'TEST Bank' });
  assert.equal(owed(a), 23000, 'only the second old invoice is left');
  assert.equal(bal('VAT_INPUT'), 1500);
  const got = SA.getSupplierAccount(db, acc, a);
  assert.deepEqual(got.opening.map((o) => o.state), ['PAID', 'MATCHED']);
  assert.equal(got.summary.owed_h, 23000);
  assert.throws(() => SPL.setOpeningDate(db, acc, { as_at: S.addDays(AS_AT, -1) }), /already paid/);
  // a returned request frees the invoice
  const p2 = F.createPaymentRequest(db, acc, { supplier_id: a, opening_ids: [two.id] });
  assert.deepEqual([p2.vat_h, p2.total_h], [0, 23000]);
  F.cancelRequest(db, acc, p2.id);
  assert.equal(F.payableOpening(db, acc, { supplier_id: a }).length, 1);
});

test('opening invoices: the same debt cannot also come from an opening journal or a delivery', () => {
  const { db, acc, cfo, sup, load, owed } = setup();
  const a = sup('TEST A'), b = sup('TEST B');
  const ap = GL.accountFor(db, 'AP'), ob = GL.accountFor(db, 'OPENING');
  const journal = (party) => GL.createJournal(db, acc, { kind: 'OPENING', date: AS_AT, memo: 'TEST opening', lines: [{ account_id: ob, debit: '100' }, { account_id: ap, credit: '100', party }] });
  const j = journal(null);
  assert.match(load([inv('TEST A', 'I1', '100')], false).blocked, new RegExp(j.number));
  assert.throws(() => load([inv('TEST A', 'I1', '100')]), /counted twice/);
  GL.withdrawJournal(db, acc, j.id);
  const jb = journal(`S:${b}`); // another supplier's balance is no clash
  load([inv('TEST A', 'I1', '100')]);
  assert.throws(() => journal(null), /already loaded/);
  assert.throws(() => journal(`S:${a}`), /already loaded/);
  GL.decideJournal(db, cfo, jb.id, { approve: true });
  assert.deepEqual([owed(a), owed(b)], [10000, 10000]);
  // deliveries
  const wm = db.prepare("SELECT * FROM users WHERE role='WAREHOUSE_MANAGER'").get(), item = db.prepare('SELECT id FROM items WHERE warehouse_id=1 LIMIT 1').get().id;
  const rec = (invoice_no) => S.supplierReceipt(db, wm, { supplier_id: a, date: AS_AT, invoice_no, lines: [{ item_id: item, quantity: 1 }] }).id;
  assert.throws(() => rec('i-1'), /already recorded/);
  const r = rec(null);
  assert.equal(SPL.listOpening(db, acc).maybe_twice[0].deliveries, 1, 'a delivery without a number is pointed out');
  assert.throws(() => F.updateSupplierInvoice(db, acc, r, { invoice_no: 'I1' }), /Supplier Opening Balances/);
  F.updateSupplierInvoice(db, acc, r, { invoice_no: 'D5' });
  assert.match(load([inv('TEST A', 'D-5', '10')], false).rows[0].error, /already in the system/i);
  // a cancelled delivery counts nowhere: its number is free, and one without a number is not pointed out
  const X = require('../src/corrections'), cancelled = rec(null);
  assert.equal(SPL.listOpening(db, acc).maybe_twice[0]?.deliveries, 1);
  X.cancelDelivery(db, acc, cancelled, { reason: 'TEST' });
  X.cancelDelivery(db, acc, r, { reason: 'TEST' });
  assert.equal(SPL.listOpening(db, acc).maybe_twice.length, 0);
  assert.equal(load([inv('TEST A', 'D-5', '10')], false).rows[0].error ?? null, null);
});

test('opening invoices: nothing changes once the month is closed', () => {
  const { db, acc, sup, load } = setup();
  sup('TEST A');
  load([inv('TEST A', 'I1', '100')]);
  F.lockPeriod(db, acc, { month: AS_AT.slice(0, 7) });
  assert.throws(() => load([inv('TEST A', 'I2', '100')]), /closed/);
  assert.throws(() => SPL.removeOpening(db, acc, SPL.openInvoices(db)[0].id), /closed/);
  assert.equal(SPL.listOpening(db, acc).closed, true);
});

test('payment terms: a day of the next month, typed or from the file, gives the due dates', () => {
  const { db, acc, cfo, sup } = setup();
  assert.deepEqual(['2026-12-03', '2027-01-31', '2026-01-15'].map((d) => S.dueFrom(d, { payment_terms_day: 20 })), ['2027-01-20', '2027-02-20', '2026-02-20']);
  assert.equal(S.dueFrom('2027-01-31', { payment_terms_day: 31 }), '2027-02-28', 'a short month: its last day');
  assert.equal(S.dueFrom('2026-12-31', { payment_terms_day: 1 }), '2027-01-01');
  assert.equal(S.dueFrom('2026-12-03', { payment_terms_days: 0 }), '2026-12-03');
  assert.equal(S.dueFrom('2026-12-03', {}), null);
  const texts = { 'تاريخ 20من الشهر الجديد': 20, 'بداية الشهر الجديد': 1, '20 of next month': 20, 'Day 20 of the next month': 20, 'Start of the next month': 1, 'يوم ٢٠ من الشهر التالي': 20, 'the 5th of next month': 5 };
  const rows = Object.keys(texts).map((terms, i) => ({ supplier_name: `Firm${i} Name${i}${i}${i}`, payment_terms_days: terms }));
  const r = SPL.importSuppliers(db, acc, { rows: rows.map((x) => ({ ...x, use: 'new' })), commit: true });
  assert.deepEqual(r.rows.map((x) => [x.action, x.values.payment_terms_day, x.values.payment_terms_days]), Object.values(texts).map((d) => ['ADD', d, null]));
  assert.equal(SPL.importSuppliers(db, acc, { rows }).counts.SAME, rows.length);
  for (const t of ['احيانا تاريخ 20واحيانا وقت وصلوا الكشف', '45 of next month', 'when the statement comes']) assert.equal(SPL.importSuppliers(db, acc, { rows: [{ supplier_name: 'Other', payment_terms_days: t }] }).rows[0].action, 'PROBLEM', t);
  // one replaces the other; both at once is refused; an old phone app that knows only days does not wipe the day
  const a = sup('TEST A', { payment_terms_day: 20 }), get = () => { const s = db.prepare('SELECT payment_terms_days d, payment_terms_day m FROM suppliers WHERE id=?').get(a); return [s.d, s.m]; };
  F.saveSupplier(db, acc, a, { payment_terms_days: null });
  assert.deepEqual(get(), [null, 20]);
  F.saveSupplier(db, acc, a, { payment_terms_days: '30' });
  assert.deepEqual(get(), [30, null]);
  assert.throws(() => F.saveSupplier(db, acc, a, { payment_terms_days: '30', payment_terms_day: '20' }), /Choose one/);
  assert.throws(() => F.saveSupplier(db, acc, a, { payment_terms_day: '32' }), /1 to 31/);
  F.saveSupplier(db, acc, a, { payment_terms_day: '20' });
  assert.deepEqual(get(), [null, 20]);
  // the calendar, and the request: due by the oldest invoice, whatever the day the request is made
  const wm = db.prepare("SELECT * FROM users WHERE role='WAREHOUSE_MANAGER'").get(), item = db.prepare('SELECT id FROM items WHERE warehouse_id=1 LIMIT 1').get().id;
  const rec = (date, no) => { const id = S.supplierReceipt(db, wm, { supplier_id: a, date, invoice_no: no, lines: [{ item_id: item, quantity: 1 }] }).id; F.updateSupplierInvoice(db, acc, id, { lines: [{ item_id: item, unit_price: '10' }] }); F.setInvoiceMatched(db, acc, id, { matched: true }); return id; };
  const old = rec(OLD, 'P1'), fresh = rec(T, 'P2'), due = S.dueFrom(OLD, { payment_terms_day: 20 });
  assert.equal(PY.payables(db, acc).rows.find((x) => x.ref === 'P1').due_date, due);
  assert.equal(F.payableReceipts(db, acc, { supplier_id: a }).find((x) => x.id === old).due_date, due);
  const pr = F.createPaymentRequest(db, acc, { supplier_id: a, receipt_ids: [old, fresh] });
  assert.equal(pr.due_date, due);
  assert.equal(F.getPaymentRequest(db, cfo, pr.id).supplier.payment_terms_day, 20);
  assert.equal(SA.getSupplierAccount(db, acc, a).supplier.payment_terms_day, 20);
});
