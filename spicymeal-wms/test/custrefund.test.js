'use strict';
// Credit notes on paid invoices, money paid back to a customer, and future dates. All test data is made up and marked TEST.
const test = require('node:test');
const assert = require('node:assert/strict');
const { openDb } = require('../src/db');
const S = require('../src/services');
const GL = require('../src/ledger');
const GR = require('../src/glreports');
const AR = require('../src/receivables');

const T = S.today();
function setup() {
  const { db } = openDb(':memory:');
  const user = (email) => db.prepare('SELECT * FROM users WHERE email=?').get(email);
  const acct = (key) => GL.accountFor(db, key);
  const bal = (key) => { GL.sync(db); return db.prepare('SELECT COALESCE(SUM(amount_h),0) s FROM gl_lines WHERE account_id=?').get(acct(key)).s; };
  const acc = user('accounts'), cfo = user('cfo');
  const c = AR.saveCustomer(db, acc, null, { name: 'TEST Client' }).id;
  const invoice = (price) => AR.createInvoice(db, acc, { customer_id: c, date: T, lines: [{ description: 'TEST meals', quantity: 1, unit_price: String(price) }] });
  const pay = (amount) => AR.addReceipt(db, acc, { customer_id: c, date: T, amount: String(amount), account_id: acct('CASH_HQ') });
  const credit = (id, price, more = {}) => AR.createCredit(db, acc, id, { date: T, reason: 'TEST returned', lines: [{ description: 'TEST', quantity: 1, unit_price: String(price) }], ...more });
  const refund = (amount, more = {}) => AR.addRefund(db, cfo, { customer_id: c, date: T, amount: String(amount), account_id: acct('CASH_HQ'), reason: 'TEST', ...more });
  const agree = () => {
    assert.equal(AR.listCustomers(db, acc)[0].owed_h, bal('AR'), 'the customer list and the books agree');
    assert.equal(AR.statement(db, acc, c, {}).closing_h, bal('AR'), 'the statement too');
    assert.equal(GR.trialBalance(db, cfo, { from: '2000-01-01', to: T }).balanced, true);
  };
  return { db, acc, cfo, c, acct, bal, invoice, pay, credit, refund, agree };
}

test('customers: a paid invoice can be credited, and the CFO pays the money back', () => {
  const { db, acc, cfo, c, acct, bal, invoice, pay, credit, refund, agree } = setup();
  const i = invoice(1000);
  const rv = pay(1150);
  assert.equal(AR.getInvoice(db, acc, i.id).open_h, 0);
  assert.throws(() => refund(100), /At most SAR 0\.00/, 'nothing to give back before the credit note');
  assert.equal(AR.getInvoice(db, acc, i.id).can.credit, true);
  assert.throws(() => credit(i.id, 1001), /more than what is left/);
  credit(i.id, 200);
  const v = AR.getInvoice(db, acc, i.id);
  assert.deepEqual([v.open_h, v.credited_h, v.received_h, v.creditable_h], [0, 23000, 92000, 92000]);
  assert.equal(AR.statement(db, acc, c, {}).unapplied_h, 23000);
  assert.equal(bal('AR'), -23000);
  agree();
  assert.throws(() => AR.addRefund(db, acc, { customer_id: c, amount: '1', account_id: acct('CASH_HQ'), reason: 'x' }), /Only the CFO/);
  assert.throws(() => refund(231), /At most SAR 230\.00/);
  assert.throws(() => refund(10, { date: S.addDays(T, 1) }), /future/);
  assert.throws(() => refund(10, { reason: '' }), /why/);
  const f = refund(230);
  assert.match(f.number, /^RF-\d{4}-0001$/);
  assert.equal(bal('AR'), 0);
  assert.equal(bal('CASH_HQ'), 115000 - 23000);
  assert.equal(AR.listReceipts(db, acc)[0].refunded_h, 23000);
  agree();
  assert.throws(() => refund(1), /At most SAR 0\.00/);
  assert.throws(() => AR.cancelReceipt(db, cfo, rv.id, { reason: 'x' }), /paid back/);
  assert.equal(invoice(10).open_h, 1150, 'money already paid back is not used for the next invoice');
  AR.cancelRefund(db, cfo, f.id, { reason: 'TEST' });
  assert.equal(bal('AR'), -23000 + 1150, 'back again, and used for the next invoice');
  assert.equal(AR.statement(db, acc, c, {}).unapplied_h, 23000 - 1150);
  agree();
});

test('customers: money freed by a credit note goes to the other open invoice first', () => {
  const { db, acc, invoice, pay, credit, agree } = setup();
  const a = invoice(100), b = invoice(100);
  pay(115); pay(15);
  credit(a.id, 100);
  assert.equal(AR.getInvoice(db, acc, a.id).open_h, 0);
  assert.equal(AR.getInvoice(db, acc, a.id).can.credit, false);
  assert.equal(AR.getInvoice(db, acc, b.id).open_h, 0, 'paid with 115 of the 130 received');
  assert.equal(AR.listCustomers(db, acc)[0].owed_h, -1500);
  agree();
});

test('customers: a credit note cannot be dated in the future', () => {
  const { invoice, credit } = setup();
  const i = invoice(100);
  assert.throws(() => credit(i.id, 10, { date: S.addDays(T, 365) }), /future/);
});
