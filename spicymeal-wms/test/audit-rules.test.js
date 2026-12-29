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

// a line that came with the bank's own file (typed-in lines prove nothing)
const importedLine = (x, amount, description) => { const l = x.line(amount, description); x.db.prepare("UPDATE bank_lines SET source='IMPORT' WHERE id=?").run(l); return l; };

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
  const x = rentSetup(), { db, acc, cfo, bal, bank, occ, paidOff } = x;
  const byCfo = RC.recordPayment(db, cfo, occ.id, { amount: '100', paid_date: day(6) });
  assert.equal(byCfo.waiting, false);
  assert.equal(paidOff(), 10000);
  const l1 = importedLine(x, '300', 'TEST LANDLORD RENT');
  BK.matchLine(db, acc, l1, { occurrence_id: occ.id, amount: '300' });
  assert.equal(paidOff(), 40000, 'a payment recorded from a bank line is proven by the statement');
  assert.equal(bal(`BANK:${bank}`), -30000);
  // typed in by the accountant, then matched to a line of the imported statement: the match confirms it
  const typed = RC.recordPayment(db, acc, occ.id, { amount: '600', paid_date: day(6), reference: 'TEST-B' });
  assert.equal(typed.waiting, true);
  assert.equal(paidOff(), 40000);
  const l2 = importedLine(x, '600', 'TEST LANDLORD RENT 2');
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

// ───────────── MO-11 and PA-5: where HR money is paid from ─────────────
const ST = require('../src/staff');
const H = require('../src/hr');
const P = require('../src/hrpay');
const HC = require('../src/hrcustody');
const PC = require('../src/pettycash');
const { hashPassword } = require('../src/crypto');
const lastMonth = () => { const [y, m] = T.split('-').map(Number); return new Date(Date.UTC(y, m - 2, 1)).toISOString().slice(0, 7); };
function hrSetup() {
  const x = setup();
  x.db.prepare("INSERT INTO users (name, email, password_hash, role) VALUES ('TEST HR','test.hr',?,'HR_MANAGER')").run(hashPassword('x'));
  x.hr = x.user('test.hr');
  const branch = x.db.prepare('SELECT id FROM branches ORDER BY id LIMIT 1').get().id;
  x.person = (no, basic) => { const sid = ST.createStaff(x.db, x.admin, { staff_no: no, name: `TEST ${no}`, job_title: 'Cashier', department: 'Restaurants', branch_id: branch }).id;
    H.saveProfile(x.db, x.hr, sid, { start_date: '2022-01-01', id_number: '2123456789', iban: 'SA0380000000608010167519', gosi_no: 'G' });
    if (basic) H.addSalary(x.db, x.hr, sid, { effective_from: '2022-01-01', basic, reason: 'TEST' });
    return sid; };
  // the lines of one entry as plain { sys_key, amount_h }, debits first
  x.entry = (source) => { GL.sync(x.db, { force: true }); const e = x.db.prepare('SELECT id FROM gl_entries WHERE source=?').get(source);
    return e ? x.db.prepare('SELECT a.sys_key, l.amount_h FROM gl_lines l JOIN gl_accounts a ON a.id=l.account_id WHERE l.entry_id=? ORDER BY l.amount_h DESC, l.id').all(e.id).map((l) => ({ sys_key: l.sys_key, amount_h: l.amount_h })) : null; };
  return x;
}
const withBank = (x) => { x.bankId = BK.saveAccount(x.db, x.cfo, null, { name: 'TEST Main', bank_name: 'TEST Bank', last4: '1234' }).id; return x.bankId; };
const withBox = (x, topup = '5000') => { x.box = PC.saveBox(x.db, x.acc, null, { name: 'TEST box', float: '1000' }).id; PC.addMove(x.db, x.acc, { box_id: x.box, kind: 'TOPUP', date: S.addDays(T, -40), amount: topup, account_id: GL.accountFor(x.db, 'CASH_HQ') }); return x.box; };
const advanceFor = (x, sid) => { x.db.prepare("INSERT INTO hr_advances (staff_id, amount_h, months, first_month, created_at) VALUES (?,?,?,?,?)").run(sid, 120000, 4, lastMonth(), S.now()); return x.db.prepare('SELECT id FROM hr_advances ORDER BY id DESC LIMIT 1').get().id; };

test('MO-11: a database with no bank account posts HR payments as before (clearing, head office cash)', () => {
  const x = hrSetup(), sid = x.person('T1', '3000');
  const a = advanceFor(x, sid);
  P.payAdvance(x.db, x.acc, a, { paid_date: T, method: 'CASH', first_month: lastMonth() });
  assert.deepEqual(x.entry(`HRA:${a}`), [{ sys_key: 'EMP_ADVANCES', amount_h: 120000 }, { sys_key: 'CASH_HQ', amount_h: -120000 }]);
  const b = advanceFor(x, sid);
  P.payAdvance(x.db, x.acc, b, { paid_date: T, first_month: lastMonth() });
  assert.deepEqual(x.entry(`HRA:${b}`), [{ sys_key: 'EMP_ADVANCES', amount_h: 120000 }, { sys_key: 'CLEARING', amount_h: -120000 }]);
});

test('MO-11: once the company has a bank account, HR payments by bank name it and the books post to it', () => {
  const x = hrSetup(), sid = x.person('T1', '3000'), bank = withBank(x);
  const a = advanceFor(x, sid);
  assert.throws(() => P.payAdvance(x.db, x.acc, a, { paid_date: T, first_month: lastMonth() }), /Choose the bank account/);
  assert.throws(() => P.payAdvance(x.db, x.acc, a, { paid_date: T, first_month: lastMonth(), bank_account_id: 999 }), /Choose the bank account/);
  P.payAdvance(x.db, x.acc, a, { paid_date: T, first_month: lastMonth(), bank_account_id: bank });
  assert.deepEqual(x.entry(`HRA:${a}`), [{ sys_key: 'EMP_ADVANCES', amount_h: 120000 }, { sys_key: `BANK:${bank}`, amount_h: -120000 }]);
  // the payroll: marked paid from the bank account
  const m = lastMonth(), run = P.createRun(x.db, x.hr, { month: m, close: true }).run.id;
  P.stepRun(x.db, x.hr, run, { action: 'check' }); P.stepRun(x.db, x.cfo, run, { action: 'approve' });
  assert.throws(() => P.stepRun(x.db, x.hr, run, { action: 'paid', paid_date: T }), /Choose the bank account/);
  P.stepRun(x.db, x.hr, run, { action: 'paid', paid_date: T, bank_account_id: bank });
  const paid = x.entry(`HRPP:${run}`);
  assert.equal(paid[0].sys_key, 'SALARIES_PAYABLE');
  assert.equal(paid[1].sys_key, `BANK:${bank}`);
  assert.equal(paid[0].amount_h + paid[1].amount_h, 0);
  // the final settlement by bank
  const xs = P.createSettlement(x.db, x.hr, sid, { last_day: T, reason: 'ENDED' });
  P.stepSettlement(x.db, x.cfo, xs.id, { action: 'approve' });
  assert.throws(() => P.stepSettlement(x.db, x.hr, xs.id, { action: 'paid', paid_date: T }), /Choose the bank account/);
  P.stepSettlement(x.db, x.hr, xs.id, { action: 'paid', paid_date: T, bank_account_id: bank });
  assert.equal(x.entry(`HRS:${xs.id}`).find((l) => l.sys_key === `BANK:${bank}`).amount_h, -xs.total_h);
  assert.deepEqual(Object.keys(require('../src/paysource').paySources(x.db)), ['banks', 'boxes']);
});

test('PA-5: cash advances and settlements come out of a petty cash box, which records them; the box and the books agree', () => {
  const x = hrSetup(), sid = x.person('T1', '3000'), box = withBox(x, '20000');
  const bal = (key) => { GL.sync(x.db); return x.db.prepare('SELECT COALESCE(SUM(amount_h),0) s FROM gl_lines WHERE account_id=?').get(GL.accountFor(x.db, key)).s; };
  const a = advanceFor(x, sid);
  assert.throws(() => P.payAdvance(x.db, x.acc, a, { paid_date: T, method: 'CASH', first_month: lastMonth() }), /Choose the petty cash box/);
  P.payAdvance(x.db, x.acc, a, { paid_date: T, method: 'CASH', first_month: lastMonth(), box_id: box });
  assert.equal(x.entry(`HRA:${a}`), null, 'the box record carries the entry instead');
  const mv = x.db.prepare("SELECT * FROM pc_moves WHERE hr_ref=?").get(`HRA:${a}`);
  assert.equal(mv.status, 'POSTED');
  assert.deepEqual(x.entry(`PC:${mv.id}`), [{ sys_key: 'EMP_ADVANCES', amount_h: 120000 }, { sys_key: `PETTY:${box}`, amount_h: -120000 }]);
  assert.equal(PC.balances(x.db).get(box), 1880000, 'the box shows the cash gone');
  assert.equal(bal(`PETTY:${box}`), 1880000, 'and so do the books');
  assert.equal(bal('CASH_HQ'), -2000000, 'head office cash only gave the top-up');
  // not more than the box holds
  const big = advanceFor(x, sid);
  x.db.prepare('UPDATE hr_advances SET amount_h=9000000 WHERE id=?').run(big);
  assert.throws(() => P.payAdvance(x.db, x.acc, big, { paid_date: T, method: 'CASH', first_month: lastMonth(), box_id: box }), /box held only/);
  // a settlement paid in cash
  const xs = P.createSettlement(x.db, x.hr, sid, { last_day: T, reason: 'ENDED' });
  P.stepSettlement(x.db, x.cfo, xs.id, { action: 'approve' });
  P.stepSettlement(x.db, x.hr, xs.id, { action: 'paid', paid_date: T, method: 'CASH', box_id: box });
  assert.equal(x.entry(`HRS:${xs.id}`).find((l) => l.sys_key === 'SALARIES_PAYABLE').amount_h, -xs.total_h, 'owed until the box pays it');
  const sm = x.db.prepare("SELECT * FROM pc_moves WHERE hr_ref=?").get(`HRS:${xs.id}`);
  assert.deepEqual(x.entry(`PC:${sm.id}`), [{ sys_key: 'SALARIES_PAYABLE', amount_h: xs.total_h }, { sys_key: `PETTY:${box}`, amount_h: -xs.total_h }]);
  assert.equal(PC.balances(x.db).get(box), 1880000 - xs.total_h);
  assert.equal(bal('SALARIES_PAYABLE') , 0, 'nothing left owed on the settlement');
});

test('PA-5: cashier custody is given from a box and returned into it; cancelling the record cancels the cash movement', () => {
  const x = hrSetup(), sid = x.person('T2'), box = withBox(x);
  const bal = (key) => { GL.sync(x.db); return x.db.prepare('SELECT COALESCE(SUM(amount_h),0) s FROM gl_lines WHERE account_id=?').get(GL.accountFor(x.db, key)).s; };
  assert.throws(() => HC.addCustody(x.db, x.hr, sid, { kind: 'GIVEN', amount: '500', day: S.addDays(T, -10) }), /Choose the petty cash box/);
  const g = HC.addCustody(x.db, x.hr, sid, { kind: 'GIVEN', amount: '500', day: S.addDays(T, -10), box_id: box });
  assert.equal(x.entry(`HC:${g.id}`), null);
  assert.equal(bal('CASH_STAFF'), 50000);
  assert.equal(bal(`PETTY:${box}`), 450000);
  assert.equal(PC.balances(x.db).get(box), 450000);
  const r = HC.addCustody(x.db, x.hr, sid, { kind: 'RETURNED', amount: '200', day: T, box_id: box });
  assert.equal(bal('CASH_STAFF'), 30000);
  assert.equal(PC.balances(x.db).get(box), 470000);
  assert.equal(bal(`PETTY:${box}`), 470000);
  HC.cancelCustody(x.db, x.hr, r.id, { reason: 'TEST wrong person' });
  assert.equal(x.db.prepare("SELECT status FROM pc_moves WHERE hr_ref=?").get(`HC:${r.id}`).status, 'CANCELLED');
  assert.equal(PC.balances(x.db).get(box), 450000);
  assert.equal(bal('CASH_STAFF'), 50000);
  // a database without a box: head office cash, as before
  const y = hrSetup(), sid2 = y.person('T3');
  const g2 = HC.addCustody(y.db, y.hr, sid2, { kind: 'GIVEN', amount: '100', day: T });
  assert.deepEqual(y.entry(`HC:${g2.id}`), [{ sys_key: 'CASH_STAFF', amount_h: 10000 }, { sys_key: 'CASH_HQ', amount_h: -10000 }]);
});

// ───────────── corrections after the review of these rules (29 Dec 2026) ─────────────
const stateOf = (db, payId) => db.prepare('SELECT confirm_state FROM occurrence_payments WHERE id=?').get(payId).confirm_state;

test('MO-6: the credit limit cannot be switched off from the request', () => {
  const { db, acc } = setup();
  const c = AR.saveCustomer(db, acc, null, { name: 'TEST Limited', credit_days: 15, credit_limit: '100' }).id;
  assert.throws(() => AR.createInvoice(db, acc, { customer_id: c, date: T, limit_checked: true, limitChecked: true, lines: lines(9) }), /over their credit limit/);
});

test('MO-3: a bank line an accountant typed in by hand proves nothing; the CFO still confirms', () => {
  const x = rentSetup(), { db, acc, cfo, occ, paidOff } = x;
  const p = RC.recordPayment(db, acc, occ.id, { amount: '400', paid_date: day(6), reference: 'TEST-A' });
  const m = BK.matchLine(db, acc, x.line('400', 'TEST typed'), { payment_id: p.id });
  assert.equal(m.waiting, true);
  assert.equal(stateOf(db, p.id), 'WAITING');
  // a payment recorded from a typed line waits too
  const m2 = BK.matchLine(db, acc, x.line('100', 'TEST typed 2'), { occurrence_id: occ.id, amount: '100' });
  assert.equal(stateOf(db, m2.payment_id), 'WAITING');
  assert.equal(paidOff(), 0, 'nothing in the books');
  RC.confirmPayment(db, cfo, p.id);
  assert.equal(paidOff(), 40000);
  // the CFO matching a typed line decides it
  const p3 = RC.recordPayment(db, acc, occ.id, { amount: '50', paid_date: day(7), reference: 'TEST-C' });
  assert.equal(BK.matchLine(db, cfo, x.line('50', 'TEST typed 3'), { payment_id: p3.id }).waiting, false);
  assert.equal(stateOf(db, p3.id), null);
});

test('MO-3: undoing the match that proved a payment takes it back to the CFO', () => {
  const x = rentSetup(), { db, acc, cfo, news, occ, paidOff } = x;
  const p = RC.recordPayment(db, acc, occ.id, { amount: '400', paid_date: day(6), reference: 'TEST-A' });
  const m = BK.matchLine(db, acc, importedLine(x, '400', 'TEST statement'), { payment_id: p.id });
  assert.equal(m.waiting, false);
  assert.equal(paidOff(), 40000);
  assert.equal(BK.undoMatch(db, acc, m.id, { reason: 'TEST wrong line' }).waiting, true);
  assert.equal(stateOf(db, p.id), 'WAITING');
  assert.equal(paidOff(), 0, 'out of the books again');
  assert.match(news(cfo)[0].title, /lost its bank line/);
  // a payment recorded from the statement line follows the same rule
  const m2 = BK.matchLine(db, acc, importedLine(x, '100', 'TEST statement 2'), { occurrence_id: occ.id, amount: '100' });
  BK.undoMatch(db, acc, m2.id, { reason: 'TEST wrong line' });
  assert.equal(stateOf(db, m2.payment_id), 'WAITING');
  // one the CFO confirmed stays confirmed, whoever undoes a later match
  RC.confirmPayment(db, cfo, p.id);
  const m3 = BK.matchLine(db, acc, importedLine(x, '400', 'TEST statement 3'), { payment_id: p.id });
  assert.equal(BK.undoMatch(db, acc, m3.id, { reason: 'TEST wrong line' }).waiting, false);
  assert.equal(stateOf(db, p.id), null);
  assert.equal(paidOff(), 40000);
});

test('PA-5: the cash of an HR record cannot be cancelled in Petty Cash; a settlement of nothing is marked paid', () => {
  const x = hrSetup(), sid = x.person('T1', '3000'), box = withBox(x, '20000'), a = advanceFor(x, sid);
  P.payAdvance(x.db, x.acc, a, { paid_date: T, method: 'CASH', first_month: lastMonth(), box_id: box });
  const mv = x.db.prepare('SELECT id FROM pc_moves WHERE hr_ref=?').get(`HRA:${a}`).id;
  assert.throws(() => PC.cancelMove(x.db, x.cfo, mv, { reason: 'TEST' }), /belongs to an HR record/);
  assert.equal(PC.balances(x.db).get(box), 1880000);
  const y = hrSetup(), sid2 = y.person('T2', '3000'), box2 = withBox(y);
  const s = P.createSettlement(y.db, y.hr, sid2, { last_day: T, reason: 'ENDED' });
  y.db.prepare('UPDATE hr_settlements SET total_h=0 WHERE id=?').run(s.id);
  P.stepSettlement(y.db, y.cfo, s.id, { action: 'approve' });
  P.stepSettlement(y.db, y.hr, s.id, { action: 'paid', paid_date: T, method: 'CASH', box_id: box2 });
  assert.equal(y.db.prepare('SELECT status FROM hr_settlements WHERE id=?').get(s.id).status, 'PAID');
  assert.equal(PC.balances(y.db).get(box2), 500000, 'nothing left the box');
});
