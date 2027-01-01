'use strict';
// Payments made in our own app, on the till closings, the card machines, Money Received and the books. All data is made up and marked TEST.
const test = require('node:test');
const assert = require('node:assert/strict');
const { openDb } = require('../src/db');
const S = require('../src/services');
const GL = require('../src/ledger');
const SL = require('../src/sales');
const MOY = require('../src/moyasar');
const CM = require('../src/cardmachines');
const M = require('../src/moneyin');
const SM = require('../src/simetrics');

const D = S.addDays(S.today(), -2), N = S.addDays(D, 1);
// two shifts; 130 + 70 was paid in the app, 50 of it in the first shift. The cashiers could enter only Mada and Locate.
const shift = (id, from, to, other, entered, diff) => ({ branch_id: 'TEST-LW', business_date: D, closing_id: id, terminal_name: 'iPad', opened_at: from, closed_at: to, closed_by: 'TEST cashier', sales_total: 100 + other,
  cash: { system: 100, counted: 100 }, cards: { system: 0, counted: 0 }, other: { system: other, counted: entered.reduce((s, x) => s + x[1], 0) }, card_brands: [],
  other_by_type: entered.map(([name, amount]) => ({ name, amount })), total_difference: diff });
const file = (payments) => ({ format: 'spicymeal.lazywait.v1', currency: 'SAR', from: D, to: D, branches: [{ id: 'TEST-LW', name_en: 'Al Jesh' }],
  days: [{ branch_id: 'TEST-LW', date: D, net_sales: 1000, vat: 150, gross_sales: 1150, order_count: 20, payments: payments.map(([method, amount]) => ({ method, kind: method === 'CASH' ? 'cash' : 'other', amount, orders: 1 })) }],
  closings: [shift('TEST-A', `${D} 12:00`, `${D} 17:00`, 350, [['Mada', 300]], -50), shift('TEST-B', `${D} 17:01`, `${N} 01:00`, 600, [['Mada', 300], ['Locate', 150]], -150)] });
const PAY = [['CASH', 200], ['Mada', 600], ['Locate', 150], ['MADA', 130], ['APPLE PAY - VISA', 70]];
function setup(payments = PAY) {
  const { db } = openDb(':memory:');
  const user = (email) => db.prepare('SELECT * FROM users WHERE email=?').get(email), cfo = user('cfo');
  SL.importSales(db, cfo, { data: file(payments), confirm: true });
  SL.saveBranches(db, cfo, { rows: [{ lw_id: 'TEST-LW', branch_id: db.prepare("SELECT id FROM branches WHERE branch_name='Jish'").get().id }] });
  return { db, cfo };
}

test('paid in our app: told from the card machine by the way LazyWait writes it', () => {
  const g = SL.internal.defaultGroup;
  assert.deepEqual(['MADA', 'VISA', 'MASTERCARD', 'APPLE PAY - MADA'].map((n) => g('pay', n, 'other')), Array(4).fill('Online card'));
  assert.deepEqual([g('pay', 'Mada', 'other'), g('pay', 'DEBIT', 'other'), g('pay', 'جهاز جيديا', 'other')], ['Geidea', 'Card terminal', 'Geidea']);
  assert.deepEqual([MOY.internal.isAppPay('APPLE PAY - VISA'), MOY.internal.isAppPay('ONLINE CREDIT CARD'), MOY.internal.isAppPay('Mada')], [true, true, false]);
  assert.deepEqual([CM.internal.isMachine('OTHER', 'Mada'), CM.internal.isMachine('OTHER', 'MADA'), CM.internal.isMachine('OTHER', 'VISA')], [true, false, false]);
});

test('paid in our app: each closing says how much, and the difference without it', () => {
  const { db, cfo } = setup();
  const by = Object.fromEntries(SL.listClosings(db, cfo, { from: D, to: D }).rows.map((c) => [c.closing_id, c]));
  assert.deepEqual([by['TEST-A'].app_h, by['TEST-B'].app_h], [5000, 15000]);
  const cl = SM.payments(db, { from: D, to: D }, Date.now()).closings;
  assert.deepEqual(cl.map((c) => [c.app_h, c.left_h]).sort((a, b) => a[0] - b[0]), [[5000, 0], [15000, 0]]);
  // never more than the closings hold, and nothing when the cashiers enter the name themselves
  const all = (p) => [...SL.appPaid(setup(p).db, D, D).values()].flat().reduce((s, x) => s + x.amount_h, 0);
  assert.equal(all([['MADA', 5000]]), 95000);
  assert.equal(all([['Mada', 600], ['Locate', 150]]), 0);
});

test('paid in our app: Money Received counts it as Moyasar\'s and the books give it its own line', () => {
  const { db, cfo } = setup();
  const row = (c) => M.view(db, cfo, { month: D.slice(0, 7) }).rows.find((r) => r.channel === c);
  assert.deepEqual([row('MOYASAR').tills_h, row('ANB').tills_h, row('LOCATE').tills_h], [20000, 60000, 15000]);
  // the CFO puts the card machines, Locate and the app on three accounts
  const acc = (name) => Number(db.prepare("INSERT INTO gl_accounts (code, name_en, name_ar, type, grp, active, created_at) SELECT ?, ?, ?, type, grp, 1, created_at FROM gl_accounts WHERE sys_key='LW_OTHER'").run(`9${name.length}1`, name, name).lastInsertRowid);
  const mada = acc('TEST m'), loc = acc('TEST loc'), app = acc('TEST our app');
  const seen = SL.getSettings(db, cfo).tenders.map((t) => t.ref);
  assert.ok(seen.includes('OTHER:MADA') && seen.includes('OTHER:APPLE PAY - VISA'), 'its account can be chosen');
  SL.saveSettings(db, cfo, { book: true, book_from: D, tenders: [{ ref: 'OTHER:Mada', account_id: mada }, { ref: 'OTHER:Locate', account_id: loc }, { ref: 'OTHER:MADA', account_id: app }, { ref: 'OTHER:APPLE PAY - VISA', account_id: app }] });
  GL.sync(db);
  const bal = (id) => db.prepare('SELECT COALESCE(SUM(amount_h),0) s FROM gl_lines WHERE account_id=?').get(id).s;
  assert.deepEqual([bal(mada), bal(loc), bal(app)], [60000, 15000, 20000], 'nothing of the app on the card machines or Locate');
});
