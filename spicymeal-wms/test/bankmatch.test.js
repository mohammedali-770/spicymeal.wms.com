'use strict';
// The bank statement paying supplier payment requests and customer invoices, and the column layout kept per bank account.
// All test data is made up and marked TEST.
const test = require('node:test');
const assert = require('node:assert/strict');
const { openDb } = require('../src/db');
const S = require('../src/services');
const F = require('../src/finance');
const GL = require('../src/ledger');
const GR = require('../src/glreports');
const AR = require('../src/receivables');
const BK = require('../src/bank');

const D = S.today();
function setup() {
  const { db } = openDb(':memory:');
  const user = (email) => db.prepare('SELECT * FROM users WHERE email=?').get(email);
  const acct = (key) => GL.accountFor(db, key);
  const bal = (key) => { GL.sync(db); return db.prepare('SELECT COALESCE(SUM(amount_h),0) s FROM gl_lines WHERE account_id=?').get(acct(key)).s; };
  return { db, mgr: user('warehouse'), acc: user('accounts'), cfo: user('cfo'), admin: user('admin'), user, acct, bal };
}
const dmy = (d) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;
function importRows(db, u, accountId, rows, layout) {
  return BK.importStatement(db, u, { account_id: accountId, file_name: 'TEST statement.csv', options: { amount_mode: 'SEPARATE' }, rows, confirm: true, layout });
}
const lineByRef = (db, ref) => db.prepare('SELECT id FROM bank_lines WHERE reference=?').get(ref).id;

test('bank statement: a line pays an approved supplier payment request — accounts match it and it is marked paid', () => {
  const { db, mgr, acc, cfo, admin, acct, bal } = setup();
  const FF = db.prepare("SELECT id FROM items WHERE item_code='W0001'").get().id;
  F.setItemCosts(db, acc, { effective_from: D, lines: [{ item_id: FF, unit_cost: '40' }] });
  const r1 = S.supplierReceipt(db, mgr, { supplier_name: 'TEST Fresh Foods', invoice_no: 'TEST-INV-77', date: D, lines: [{ item_id: FF, quantity: 10, unit_price: '40' }] });
  const sup = db.prepare("SELECT id FROM suppliers WHERE supplier_name='TEST Fresh Foods'").get().id;
  F.setInvoiceMatched(db, acc, r1.id, { matched: true });
  const pr = F.createPaymentRequest(db, acc, { supplier_id: sup, receipt_ids: [r1.id], add_vat: true });
  assert.equal(pr.total_h, 46000);
  const bank = BK.saveAccount(db, cfo, null, { name: 'TEST Main', bank_name: 'TEST Bank', last4: '1234' });
  importRows(db, acc, bank.id, [
    { row_number: 2, date: dmy(D), description: `TRF TEST FRESH FOODS ${pr.number}`, debit: '460.00', reference: 'TEST-FT-9' },
    { row_number: 3, date: dmy(D), description: 'TEST something else', debit: '460.00', reference: 'TEST-FT-10' },
  ]);
  const lineId = lineByRef(db, 'TEST-FT-9');

  // not approved yet: suggested, but cannot be matched
  let l = BK.getLine(db, acc, lineId);
  assert.equal(l.suggestions.some((s) => s.kind === 'REQUEST'), false, 'a request waiting for the CFO is not offered');
  F.approveRequest(db, cfo, pr.id);
  l = BK.getLine(db, acc, lineId);
  const accSug = l.suggestions.find((s) => s.kind === 'REQUEST' && s.pr_id === pr.id);
  assert.deepEqual([accSug.matchable, accSug.why], [false, 'Only the CFO marks a request paid'], 'accounts see it but cannot mark it paid');
  l = BK.getLine(db, cfo, lineId);
  const sug = l.suggestions.find((s) => s.kind === 'REQUEST' && s.pr_id === pr.id);
  assert.ok(sug, 'the approved request is suggested');
  assert.equal(sug.matchable, true);
  assert.ok(sug.reasons.includes('Request number') && sug.reasons.includes('Same amount'));

  // the amount must be exact, and the administrator cannot match
  assert.throws(() => BK.matchRequest(db, admin, lineId, { pr_id: pr.id }), /Accounts access/);
  const other = lineByRef(db, 'TEST-FT-10');
  BK.setAside(db, acc, other, { reason: 'TEST not this one' });
  assert.throws(() => BK.matchRequest(db, acc, other, { pr_id: pr.id }), /set aside/);

  assert.throws(() => BK.matchRequest(db, acc, lineId, { pr_id: pr.id }), /Only the CFO marks/);
  assert.throws(() => F.markPaidFromBank(db, acc, pr.id, { paid_date: D, payment_ref: 'x', paid_from: 'x', line_code: 'x' }), /Only the CFO/);
  const m = BK.matchRequest(db, cfo, lineId, { pr_id: pr.id });
  assert.equal(m.marked_paid, true);
  const paid = F.getPaymentRequest(db, cfo, pr.id);
  assert.equal(paid.status, 'PAID');
  assert.equal(paid.paid_date, D);
  assert.equal(paid.payment_ref, 'TEST-FT-9');
  assert.equal(paid.paid_by, cfo.id);
  l = BK.getLine(db, acc, lineId);
  assert.equal(l.status, 'MATCHED');
  assert.equal(l.request.number, pr.number);
  assert.equal(BK.toMatchCount(db), 0, 'nothing left to match (the other line is set aside)');
  assert.throws(() => BK.matchRequest(db, acc, lineId, { pr_id: pr.id }), /already matched|Choose an approved/);
  // the supplier invoice shows as paid, the books pay from this bank account
  assert.equal(F.listSupplierInvoices(db, acc, {}).receipts.find((x) => x.id === r1.id).state, 'PAID');
  assert.equal(bal('AP'), 0);
  assert.equal(bal(`BANK:${bank.id}`), -46000);
  assert.equal(bal('CLEARING'), 0);
  // the line cannot be booked a second time in the books
  assert.throws(() => GL.bookLine(db, acc, lineId, { kind: 'IGNORE', note: 'x' }), /already booked/);

  // undo: only the link goes, the request stays paid
  assert.throws(() => BK.undoRequestMatch(db, acc, lineId, {}), /Reason/);
  BK.undoRequestMatch(db, acc, lineId, { reason: 'TEST wrong line' });
  assert.equal(F.getPaymentRequest(db, cfo, pr.id).status, 'PAID');
  l = BK.getLine(db, acc, lineId);
  assert.equal(l.status, 'UNMATCHED');
  const again = l.suggestions.find((s) => s.pr_id === pr.id);
  assert.equal(again.kind, 'REQUEST_PAID', 'a paid request that is not tied to a line is offered again');
  BK.matchRequest(db, acc, lineId, { pr_id: pr.id }); // accounts may tie a request already marked paid
  assert.equal(BK.getLine(db, acc, lineId).status, 'MATCHED');
  assert.equal(bal(`BANK:${bank.id}`), -46000);
});

test('supplier accounts: one page per supplier — owed, open invoices, requests, payments and a statement', () => {
  const SA = require('../src/supplieraccounts');
  const { db, mgr, acc, cfo, admin, user } = setup();
  const FF = db.prepare("SELECT id FROM items WHERE item_code='W0001'").get().id;
  F.setItemCosts(db, acc, { effective_from: D, lines: [{ item_id: FF, unit_cost: '40' }] });
  const r1 = S.supplierReceipt(db, mgr, { supplier_name: 'TEST Meat Co', invoice_no: 'TEST-M-1', date: D, lines: [{ item_id: FF, quantity: 10, unit_price: '40' }] });
  const r2 = S.supplierReceipt(db, mgr, { supplier_name: 'TEST Meat Co', invoice_no: 'TEST-M-2', date: D, lines: [{ item_id: FF, quantity: 5, unit_price: '40' }] });
  const sup = db.prepare("SELECT id FROM suppliers WHERE supplier_name='TEST Meat Co'").get().id;
  F.saveSupplier(db, acc, sup, { vat_number: '300012345600003' }); // a registered supplier: its deliveries carry VAT (PR 231 review, rule 4)
  let list = SA.listSupplierAccounts(db, acc, {});
  let row = list.rows.find((x) => x.id === sup);
  assert.equal(row.owed_h, 69000, 'owed at the invoice prices plus the VAT booked on the invoice date');
  assert.deepEqual([row.to_check_count, row.ready_count], [2, 0]);
  F.setInvoiceMatched(db, acc, r1.id, { matched: true });
  F.setInvoiceMatched(db, acc, r2.id, { matched: true });
  const pr = F.createPaymentRequest(db, acc, { supplier_id: sup, receipt_ids: [r1.id], add_vat: false });
  F.approveRequest(db, cfo, pr.id);
  const bank = BK.saveAccount(db, cfo, null, { name: 'TEST Main' });
  importRows(db, acc, bank.id, [{ row_number: 2, date: dmy(D), description: 'TEST MEAT CO', debit: '400.00', reference: 'TEST-FT-20' }]);
  BK.matchRequest(db, cfo, lineByRef(db, 'TEST-FT-20'), { pr_id: pr.id });

  const a = SA.getSupplierAccount(db, acc, sup, {});
  // the second delivery keeps its own VAT: the first request's "no VAT" covers only the invoices in it (audit MO-1)
  assert.equal(a.summary.owed_h, 23000, 'only the second delivery is still owed, with its VAT');
  assert.equal(a.summary.ready_h, 20000, 'checked and ready for a payment request (before VAT)');
  assert.equal(a.summary.paid_in_range_h, 40000);
  assert.equal(a.invoices.find((x) => x.id === r1.id).state, 'PAID');
  assert.equal(a.requests[0].bank_line_code, db.prepare("SELECT code FROM bank_lines WHERE reference='TEST-FT-20'").get().code);
  assert.equal(a.statement.closing_h, 23000);
  assert.deepEqual(a.statement.rows.map((x) => [x.charged_h, x.paid_h]), [[40000, 0], [3000, 0], [20000, 0], [0, 40000]]);
  list = SA.listSupplierAccounts(db, acc, { search: 'meat' });
  assert.deepEqual(list.rows.map((x) => x.id), [sup]);
  assert.equal(list.rows[0].last_paid, D);
  // accounts, the CFO and the administrator read it; nobody else
  assert.ok(SA.getSupplierAccount(db, admin, sup, {}));
  assert.throws(() => SA.listSupplierAccounts(db, mgr, {}), /Accounts access/);
  assert.throws(() => SA.getSupplierAccount(db, user('jish'), sup, {}), /Accounts access/);
});

test('bank statement: a request above the limit waits for the administrator before a line can pay it', () => {
  const { db, mgr, acc, cfo } = setup();
  const FF = db.prepare("SELECT id FROM items WHERE item_code='W0001'").get().id;
  F.setItemCosts(db, acc, { effective_from: D, lines: [{ item_id: FF, unit_cost: '40' }] });
  db.prepare("INSERT INTO app_meta (key, value) VALUES ('pay.owner_approval_above_h', '10000') ON CONFLICT(key) DO UPDATE SET value=excluded.value").run();
  const r1 = S.supplierReceipt(db, mgr, { supplier_name: 'TEST Big Supplier', invoice_no: 'TEST-INV-88', date: D, lines: [{ item_id: FF, quantity: 10, unit_price: '40' }] });
  const sup = db.prepare("SELECT id FROM suppliers WHERE supplier_name='TEST Big Supplier'").get().id;
  F.setInvoiceMatched(db, acc, r1.id, { matched: true });
  const pr = F.createPaymentRequest(db, acc, { supplier_id: sup, receipt_ids: [r1.id], add_vat: false });
  F.approveRequest(db, cfo, pr.id);
  const bank = BK.saveAccount(db, cfo, null, { name: 'TEST Main' });
  importRows(db, acc, bank.id, [{ row_number: 2, date: dmy(D), description: 'TEST BIG SUPPLIER', debit: '400.00', reference: 'TEST-FT-11' }]);
  const lineId = lineByRef(db, 'TEST-FT-11');
  const s = BK.getLine(db, cfo, lineId).suggestions.find((x) => x.pr_id === pr.id);
  assert.equal(s.matchable, false);
  assert.match(s.why, /administrator/);
  assert.throws(() => BK.matchRequest(db, cfo, lineId, { pr_id: pr.id }), /administrator/);
});

test('bank statement: money in pays customer invoices, a receipt typed in by hand is tied to its line, undo', () => {
  const { db, acc, cfo, acct, bal } = setup();
  const c = AR.saveCustomer(db, acc, null, { name: 'TEST Catering Client', credit_days: 30 });
  const i1 = AR.createInvoice(db, acc, { customer_id: c.id, date: D, lines: [{ description: 'TEST 50 meals', quantity: 50, unit_price: '20' }] }); // 1,150.00
  const i2 = AR.createInvoice(db, acc, { customer_id: c.id, date: D, lines: [{ description: 'TEST 10 meals', quantity: 10, unit_price: '10' }] }); //   115.00
  const bank = BK.saveAccount(db, cfo, null, { name: 'TEST Main' });
  importRows(db, acc, bank.id, [
    { row_number: 2, date: dmy(D), description: `TEST CATERING CLIENT ${i2.number}`, credit: '115.00', reference: 'TEST-IN-1' },
    { row_number: 3, date: dmy(D), description: 'TEST transfer in', credit: '1,150.00', reference: 'TEST-IN-2' },
    { row_number: 4, date: dmy(D), description: 'TEST cash deposit', credit: '300.00', reference: 'TEST-IN-3' },
  ]);
  const a = lineByRef(db, 'TEST-IN-1'), b = lineByRef(db, 'TEST-IN-2'), d = lineByRef(db, 'TEST-IN-3');

  // the invoice whose amount and number are on the line comes first
  let l = BK.getLine(db, acc, a);
  assert.equal(l.status, 'MONEY_IN');
  assert.equal(l.available_h, 11500);
  const top = l.suggestions[0];
  assert.deepEqual([top.kind, top.invoice_ids], ['INVOICE', [i2.id]]);
  BK.matchCustomer(db, acc, a, { customer_id: c.id, invoice_ids: top.invoice_ids });
  assert.equal(AR.getInvoice(db, acc, i2.id).open_h, 0, 'the chosen invoice is paid, not the oldest');
  assert.equal(AR.getInvoice(db, acc, i1.id).open_h, 115000);
  l = BK.getLine(db, acc, a);
  assert.equal(l.available_h, 0);
  assert.equal(l.receipts.length, 1);
  assert.equal(bal(`BANK:${bank.id}`), 11500, 'the money is in this bank account in the books');
  assert.throws(() => BK.matchCustomer(db, acc, a, { customer_id: c.id }), /fully matched/);
  assert.throws(() => GL.bookLine(db, acc, a, { kind: 'IGNORE', note: 'x' }), /customer/);
  assert.equal(GL.unbookedLines(db, acc, {}).lines.some((x) => x.id === a), false, 'not waiting to be booked');

  // a receipt typed in by hand: tied to its line, moves into the bank account
  const rv = AR.addReceipt(db, acc, { customer_id: c.id, date: D, amount: '1150', account_id: acct('CASH_HQ'), reference: 'TEST-IN-2' });
  assert.equal(bal('CASH_HQ'), 115000);
  const rs = BK.getLine(db, acc, b).suggestions.find((s) => s.kind === 'RECEIPT');
  assert.equal(rs.receipt_id, rv.id);
  BK.matchCustomer(db, acc, b, { receipt_id: rv.id });
  assert.equal(bal('CASH_HQ'), 0);
  assert.equal(bal(`BANK:${bank.id}`), 126500);
  // undo: the hand-typed receipt goes back to its account and stays recorded
  BK.undoCustomerMatch(db, acc, rv.id, { reason: 'TEST wrong line' });
  assert.equal(db.prepare('SELECT status FROM cust_receipts WHERE id=?').get(rv.id).status, 'POSTED');
  assert.equal(bal('CASH_HQ'), 115000);

  // part of a line: the rest can still be matched or booked
  BK.matchCustomer(db, cfo, d, { customer_id: c.id, amount: '100' });
  l = BK.getLine(db, acc, d);
  assert.equal(l.available_h, 20000);
  const made = l.receipts[0];
  assert.equal(made.bank_made, 1);
  // undo of a receipt made from the line cancels it
  BK.undoCustomerMatch(db, acc, made.id, { reason: 'TEST not this customer' });
  assert.equal(db.prepare('SELECT status FROM cust_receipts WHERE id=?').get(made.id).status, 'CANCELLED');
  assert.equal(BK.getLine(db, acc, d).available_h, 30000);
  assert.throws(() => BK.matchCustomer(db, acc, lineByRef(db, 'TEST-IN-3'), { customer_id: c.id, amount: '301' }), /Only SAR 300.00/);
  const tb = GR.trialBalance(db, cfo, { from: '2000-01-01', to: D });
  assert.equal(tb.balanced, true);
});

test('bank statement: a file as ANB exports it: negative debits, repeated rows, thousands of lines', () => {
  const { db, acc, cfo } = setup();
  const bank = BK.saveAccount(db, cfo, null, { name: 'TEST cards', bank_name: 'TEST Bank', last4: '0021' });
  const rows = [], day = D;
  for (let i = 1; i <= 3200; i++) rows.push({ row_number: i + 13, date: day, description: `POS MD_${i}_SPICY MEAL 3011_6433${i}_011226 Mada_1_8_TX_1`, credit: String(100 + i), reference: `SD${i}`, balance: String(1000 + (101 + i) * (i + 1) / 2) });
  rows.push({ row_number: 4000, date: day, description: 'POS MD_MR_FEE_1 3011_64331_011226 Mada_101_TX_1', debit: '-8', reference: 'SDF1', balance: '0' });
  rows.push({ row_number: 4001, date: day, description: 'POS MD_1_SPICY MEAL 3011_64331_011226 Mada_1_8_TX_1', credit: '101', reference: 'SD1', balance: '1101' });   // the export repeated this row
  const r = BK.importStatement(db, acc, { account_id: bank.id, file_name: 'TEST anb.xlsx', options: { amount_mode: 'SEPARATE' }, rows, confirm: true });
  assert.deepEqual([r.summary.imported, r.summary.duplicate, r.summary.rejected, r.summary.debit_h], [3201, 1, 0, 800]);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM bank_import_rows WHERE import_id=?').get(r.import_id).n, 3202);
  assert.equal(db.prepare("SELECT direction FROM bank_lines WHERE reference='SDF1'").get().direction, 'DEBIT', 'a minus in the debit column is still money out');
  assert.throws(() => BK.importStatement(db, acc, { account_id: bank.id, options: {}, rows: Array.from({ length: 8001 }, (_, i) => ({ date: day, description: 'x', credit: '1', reference: String(i) })) }), /at most 8000/);
});

test('bank statement: the column layout of the last import is kept per bank account', () => {
  const { db, acc, cfo } = setup();
  const bank = BK.saveAccount(db, cfo, null, { name: 'TEST Main' });
  assert.equal(BK.listAccounts(db, acc).accounts[0].layout, null);
  const layout = { sheet_name: 'Sheet1', header_row: 3, amount_mode: 'SEPARATE', date_order: 'DMY', headings: { date: 'Txn Date', description: 'Narrative', debit: 'Debit', credit: 'Credit', nonsense: 'x' } };
  importRows(db, acc, bank.id, [{ row_number: 5, date: dmy(D), description: 'TEST fee', debit: '5' }], layout);
  const saved = BK.listAccounts(db, acc).accounts[0].layout;
  assert.deepEqual(saved.headings, { date: 'Txn Date', description: 'Narrative', debit: 'Debit', credit: 'Credit' });
  assert.equal(saved.header_row, 3);
  assert.equal(saved.date_order, 'DMY');
  // a preview never changes it, and a layout without a date column is ignored
  BK.importStatement(db, acc, { account_id: bank.id, options: {}, rows: [{ row_number: 2, date: dmy(D), description: 'TEST', debit: '1' }], layout: { headings: { date: 'Other' } } });
  importRows(db, acc, bank.id, [{ row_number: 2, date: dmy(D), description: 'TEST 2', debit: '2' }], { headings: { description: 'x' } });
  assert.equal(BK.listAccounts(db, acc).accounts[0].layout.headings.date, 'Txn Date');
});
