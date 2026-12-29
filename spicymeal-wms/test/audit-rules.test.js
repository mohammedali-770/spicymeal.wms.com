'use strict';
// Rule decisions from the ERP audit of 28 Dec 2026 (second pull request). All data is made up and marked TEST.
const test = require('node:test');
const assert = require('node:assert/strict');
const { openDb } = require('../src/db');
const S = require('../src/services');
const GL = require('../src/ledger');
const RC = require('../src/recurring');
const BK = require('../src/bank');
const F = require('../src/finance');
const AR = require('../src/receivables');
const DS = require('../src/directsales');

const T = S.today();
const M0 = RC.addMonths(`${T.slice(0, 8)}01`, -2), M = M0.slice(0, 7), day = (n) => `${M}-${String(n).padStart(2, '0')}`;
function setup() {
  const { db } = openDb(':memory:');
  const user = (email) => db.prepare('SELECT * FROM users WHERE email=?').get(email);
  const bal = (key) => { GL.sync(db); return db.prepare('SELECT COALESCE(SUM(amount_h),0) s FROM gl_lines WHERE account_id=?').get(GL.accountFor(db, key)).s; };
  const news = (u) => db.prepare('SELECT title, link FROM notifications WHERE user_id=? ORDER BY id DESC').all(u.id);
  return { db, user, bal, news, acc: user('accounts'), cfo: user('cfo'), admin: user('admin') };
}
function rentSetup() {
  const x = setup();
  const cat = RC.listCategories(x.db, x.acc).categories.find((c) => c.name_en === 'Utilities').id;
  const rent = RC.createRecurring(x.db, x.cfo, { name: 'TEST rent', category_id: cat, payment_type: 'FIXED', frequency: 'MONTHLY', start_date: day(5), backfill: true, beneficiary: 'TEST Landlord', expected_amount: '1000', payment_method: 'BANK_TRANSFER' });
  x.occ = RC.getRecurring(x.db, x.acc, rent.id).occurrences.find((o) => o.due_date.startsWith(M));
  x.bank = BK.saveAccount(x.db, x.cfo, null, { name: 'TEST Main', bank_name: 'TEST Bank', last4: '1234' }).id;
  x.line = (amount, description, d = day(5)) => BK.addLine(x.db, x.acc, { account_id: x.bank, txn_date: d, amount, description, direction: 'DEBIT' }).id;
  const ap0 = x.bal('AP_BILLS');   // the backfilled bills are already owed
  x.paidOff = () => x.bal('AP_BILLS') - ap0;
  return x;
}

test('MO-3: a payment typed in by an accountant waits for the CFO; the books post it when the CFO confirms it', () => {
  const { db, acc, cfo, bal, news, occ, paidOff } = rentSetup();
  const p = RC.recordPayment(db, acc, occ.id, { amount: '400', paid_date: day(6), reference: 'TEST-A' });
  assert.equal(p.waiting, true);
  assert.equal(p.status, 'PARTIALLY_PAID', 'the period counts the money as paid');
  assert.equal(paidOff(), 0, 'nothing posted yet');
  assert.equal(bal('CLEARING'), 0);
  const o = RC.getOccurrence(db, cfo, occ.id);
  assert.equal(o.waiting_h, 40000);
  assert.equal(o.payments[0].confirm_state, 'WAITING');
  assert.equal(o.can_confirm, true);
  assert.equal(RC.getOccurrence(db, acc, occ.id).can_confirm, false);
  assert.match(news(cfo)[0].title, /payment to confirm/);
  assert.equal(news(cfo)[0].link, `#/due-payments/${occ.id}`);
  assert.throws(() => RC.confirmPayment(db, acc, p.id), /Only the CFO/);
  RC.confirmPayment(db, cfo, p.id);
  assert.throws(() => RC.confirmPayment(db, cfo, p.id), /already confirmed/);
  assert.equal(RC.getOccurrence(db, cfo, occ.id).waiting_h, 0);
  assert.equal(paidOff(), 40000, 'now in the books');
  assert.equal(bal('CLEARING'), -40000);
  assert.match(news(acc)[0].title, /confirmed your payment/);
});

test('MO-3: a payment the CFO records, or one from the bank statement, is in the books at once; matching confirms a waiting one', () => {
  const { db, acc, cfo, bal, bank, line, occ, paidOff } = rentSetup();
  const byCfo = RC.recordPayment(db, cfo, occ.id, { amount: '100', paid_date: day(6) });
  assert.equal(byCfo.waiting, false);
  assert.equal(paidOff(), 10000);
  const l1 = line('300', 'TEST LANDLORD RENT');
  BK.matchLine(db, acc, l1, { occurrence_id: occ.id, amount: '300' });
  assert.equal(paidOff(), 40000, 'a payment recorded from a bank line is proven by the statement');
  assert.equal(bal(`BANK:${bank}`), -30000);
  // typed in by the accountant, then matched to a bank line: the match confirms it
  const typed = RC.recordPayment(db, acc, occ.id, { amount: '600', paid_date: day(6), reference: 'TEST-B' });
  assert.equal(typed.waiting, true);
  assert.equal(paidOff(), 40000);
  const l2 = line('600', 'TEST LANDLORD RENT 2');
  BK.matchLine(db, acc, l2, { payment_id: typed.id });
  assert.equal(db.prepare('SELECT confirm_state FROM occurrence_payments WHERE id=?').get(typed.id).confirm_state, null);
  assert.equal(paidOff(), 100000);
  assert.equal(bal(`BANK:${bank}`), -90000);
  assert.equal(RC.getOccurrence(db, acc, occ.id).status, 'PAID');
});

test('MO-3: a waiting payment that is reversed never touches the books', () => {
  const { db, acc, cfo, occ, paidOff } = rentSetup();
  const p = RC.recordPayment(db, acc, occ.id, { amount: '1000', paid_date: day(6) });
  RC.reversePayment(db, cfo, p.id, { reason: 'TEST typed twice' });
  GL.sync(db);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM gl_entries WHERE source IN (?, ?)").get(`ROP:${p.id}`, `ROPX:${p.id}`).n, 0);
  assert.equal(paidOff(), 0);
  assert.equal(RC.getOccurrence(db, acc, occ.id).outstanding_h, 100000);
});

// ───────────── MO-6: over the credit limit, only the CFO issues the invoice ─────────────
function saleSetup() {
  const x = setup();
  const item = (code) => x.db.prepare('SELECT id FROM items WHERE item_code=?').get(code).id;
  x.mgr = x.user('warehouse'); x.A = item('W0001');
  F.setItemCosts(x.db, x.acc, { effective_from: T, lines: [{ item_id: x.A, unit_cost: '40' }] });
  S.supplierReceipt(x.db, x.mgr, { supplier_name: 'TEST Supplier', date: T, lines: [{ item_id: x.A, quantity: 50, unit_price: '40' }] });
  x.c = AR.saveCustomer(x.db, x.acc, null, { name: 'TEST Buyer', credit_days: 15, credit_limit: '500' }).id;
  DS.setPrices(x.db, x.cfo, { lines: [{ item_id: x.A, price: '60' }] });
  return x;
}
const lines = (n) => [{ description: 'TEST catering', quantity: n, unit_price: '100' }];

test('MO-6: an invoice typed in by accounts that takes the customer over the limit is refused; the CFO is told and can issue it', () => {
  const { db, acc, cfo, news, c } = saleSetup();
  const ok = AR.createInvoice(db, acc, { customer_id: c, date: T, lines: lines(2) });   // 230 with VAT, under 500
  assert.equal(ok.status, 'ISSUED');
  assert.throws(() => AR.createInvoice(db, acc, { customer_id: c, date: T, lines: lines(3) }), /over their credit limit of SAR 500\.00 \(they owe SAR 230\.00 now\)\. Only the CFO/);
  assert.equal(news(cfo)[0].link, `#/customers/${c}`);
  assert.match(news(cfo)[0].title, /over their credit limit/);
  assert.equal(AR.listInvoices(db, acc, {}).length, 1, 'nothing was issued');
  const byCfo = AR.createInvoice(db, cfo, { customer_id: c, date: T, lines: lines(3) });
  assert.equal(byCfo.status, 'ISSUED');
  // a customer without a limit is never checked
  const free = AR.saveCustomer(db, acc, null, { name: 'TEST Open account', credit_days: 30 }).id;
  assert.equal(AR.createInvoice(db, acc, { customer_id: free, date: T, lines: lines(90) }).status, 'ISSUED');
});

test('MO-6: a direct sale over the limit waits for the CFO to invoice it; accounts cannot', () => {
  const { db, mgr, acc, cfo, news, A, c } = saleSetup();
  const s = DS.createSale(db, mgr, { customer_id: c, lines: [{ item_id: A, quantity: 10 }] });   // 600 + VAT
  assert.equal(s.status, 'READY');
  assert.match(news(cfo)[0].title, /over the customer's credit limit: only you can issue/);
  assert.equal(news(acc).length, 0, 'accounts are not asked to invoice it');
  const seen = DS.getSale(db, acc, s.id);
  assert.equal(seen.over_limit, true);
  assert.equal(seen.can.invoice, false);
  assert.equal(DS.getSale(db, cfo, s.id).can.invoice, true);
  assert.throws(() => DS.invoiceSale(db, acc, s.id, { date: T }), /over their credit limit.*Only the CFO/);
  assert.equal(S.stockOf(db, A), 50, 'no stock moved');
  const done = DS.invoiceSale(db, cfo, s.id, { date: T });
  assert.equal(done.status, 'INVOICED');
  assert.equal(S.stockOf(db, A), 40);
  // under the limit, accounts invoice as before
  const c2 = AR.saveCustomer(db, acc, null, { name: 'TEST Small buyer', credit_days: 15, credit_limit: '5000' }).id;
  const s2 = DS.createSale(db, mgr, { customer_id: c2, lines: [{ item_id: A, quantity: 1 }] });
  assert.match(news(acc)[0].title, /ready for its invoice/);
  assert.equal(DS.getSale(db, acc, s2.id).can.invoice, true);
  assert.equal(DS.invoiceSale(db, acc, s2.id, { date: T }).status, 'INVOICED');
});
