'use strict';
// Faults found in the review of the money sections (22 Dec 2026): each test failed before its fix. All data is made up, marked TEST.
const test = require('node:test');
const assert = require('node:assert/strict');
const { openDb } = require('../src/db');
const S = require('../src/services');
const GL = require('../src/ledger');
const RC = require('../src/recurring');
const BK = require('../src/bank');
const PR = require('../src/payreports');
const SL = require('../src/sales');
const CC = require('../src/cashcollect');
const SA = require('../src/supplieraccounts');
const LS = require('../src/lwstore');
const LY = require('../src/lwsync');
const LW = require('../src/lwsource');
const SIM = require('../src/simetrics');

const T = S.today(), D = S.addDays(T, -2);
function setup() {
  const { db } = openDb(':memory:');
  const user = (email) => db.prepare('SELECT * FROM users WHERE email=?').get(email);
  const bal = (key) => { GL.sync(db); return db.prepare('SELECT COALESCE(SUM(amount_h),0) s FROM gl_lines WHERE account_id=?').get(GL.accountFor(db, key)).s; };
  return { db, user, bal, acc: user('accounts'), cfo: user('cfo'), admin: user('admin') };
}
const M0 = RC.addMonths(`${T.slice(0, 8)}01`, -2), M = M0.slice(0, 7), day = (n) => `${M}-${String(n).padStart(2, '0')}`;   // a month that has ended
function bankSetup() {
  const x = setup();
  x.bank = BK.saveAccount(x.db, x.cfo, null, { name: 'TEST Main', bank_name: 'TEST Bank', last4: '1234' }).id;
  x.line = (amount, description, d = day(5), direction = 'DEBIT') => BK.addLine(x.db, x.acc, { account_id: x.bank, txn_date: d, amount, description, direction }).id;
  return x;
}

test('bank: a line already booked to an account cannot also be matched to a due payment (it left the bank once)', () => {
  const { db, acc, cfo, bal, bank, line } = bankSetup();
  const cat = RC.listCategories(db, acc).categories.find((c) => c.name_en === 'Utilities').id;
  const rent = RC.createRecurring(db, cfo, { name: 'TEST rent', category_id: cat, payment_type: 'FIXED', frequency: 'MONTHLY', start_date: day(5), backfill: true, beneficiary: 'TEST Landlord', expected_amount: '1000', payment_method: 'BANK_TRANSFER' });
  const occ = RC.getRecurring(db, acc, rent.id).occurrences.find((o) => o.due_date.startsWith(M));
  const l = line('1000', 'TEST LANDLORD RENT');
  db.prepare("UPDATE bank_lines SET source='IMPORT' WHERE id=?").run(l);   // from the statement: it proves the payment
  GL.bookLine(db, acc, l, { kind: 'ACCOUNT', account_id: GL.accountFor(db, 'MAINTENANCE') });
  assert.throws(() => BK.matchLine(db, acc, l, { occurrence_id: occ.id }), /already booked in the books/);
  assert.equal(bal(`BANK:${bank}`), -100000);
  assert.equal(BK.getLine(db, acc, l).suggestions.length, 0, 'nothing is offered for it');
  GL.unbookLine(db, acc, l);
  BK.matchLine(db, acc, l, { occurrence_id: occ.id });
  assert.equal(bal(`BANK:${bank}`), -100000);
});

test('bank: a month cannot close while a money-in line is in nobody\'s books (audit MO-2)', () => {
  const { db, acc, cfo, bank, line } = bankSetup();
  const inLine = line('999', 'TEST transfer in from a customer', day(6), 'CREDIT');
  let r = BK.reconciliation(db, cfo, { account_id: bank, month: M });
  assert.deepEqual([r.figures.open_count, r.figures.open_in_count, r.figures.open_in_h, r.can_close], [0, 1, 99900, false]);
  assert.equal(r.open_in[0].id, inLine);
  assert.throws(() => BK.closeMonth(db, cfo, { account_id: bank, month: M }), /1 money-in line\(s\) of this month are not in the books yet/);
  GL.bookLine(db, acc, inLine, { kind: 'ACCOUNT', account_id: GL.accountFor(db, 'CASH_TRANSIT') });
  r = BK.reconciliation(db, cfo, { account_id: bank, month: M });
  assert.deepEqual([r.figures.open_in_count, r.can_close], [0, true]);
  BK.closeMonth(db, cfo, { account_id: bank, month: M });
});

test('bank: a line booked in Bank Lines to Book is finished, so the month can be closed', () => {
  const { db, acc, cfo, bank, line } = bankSetup();
  const fee = line('25', 'TEST bank charges');
  assert.equal(BK.toMatchCount(db), 1);
  GL.saveRule(db, acc, null, { contains: 'bank charges', direction: 'DEBIT', account_id: GL.accountFor(db, 'MAINTENANCE') });
  const l = BK.getLine(db, acc, fee);
  assert.deepEqual([l.booked_kind, l.status, l.available_h, l.aside_h], ['ACCOUNT', 'ASIDE', 0, 2500]);
  assert.equal(BK.toMatchCount(db), 0);
  assert.equal(PR.dashboard(db, cfo, {}).overview.unmatched_bank.count, 0, 'the Payments Dashboard says the same');
  assert.equal(BK.listLines(db, acc, { account_id: bank }).totals.to_match, 0);
  assert.equal(BK.reconciliation(db, cfo, { account_id: bank, month: M }).can_close, true);
  BK.closeMonth(db, cfo, { account_id: bank, month: M });
  assert.throws(() => GL.unbookLine(db, acc, fee), /month of the bank statement is closed/, 'taking it back out would leave a closed month with an open line');
  BK.reopenMonth(db, cfo, { account_id: bank, month: M, reason: 'TEST' });
  GL.unbookLine(db, acc, fee);
  assert.equal(BK.getLine(db, acc, fee).status, 'UNMATCHED');
});

test('bank: the currency written with dots does not multiply the amount by 100', () => {
  for (const [v, h] of [['100.50 ر.س', 10050], ['100.50 ر.س.', 10050], ['ر.س 100.50', 10050], ['ر.س.100.50', 10050], ['ر.س.‏ 1,250.00', 125000], ['S.R. 100.50', 10050], ['S.R.50', 5000], ['SR.100.50', 10050], ['SR. 50', 5000], ['SAR 100.50', 10050], ['SAR .50', 50], ['1,250.75 ريال', 125075], ['(1,234.50) SR', 123450]])
    assert.equal(BK.parseAmount(v).h, h, v);
});

const file = (over = {}) => ({ format: 'spicymeal.lazywait.v1', currency: 'SAR', branches: [{ id: 'TEST-NAS', name_en: 'Nasserah' }],
  days: [{ branch_id: 'TEST-NAS', date: D, net_sales: 200, vat: 30, gross_sales: 230, order_count: 9 }], closings: [], ...over });
const close = (id, system, counted, over = {}) => ({ branch_id: 'TEST-NAS', closing_id: id, business_date: D, closed_by: 'TEST cashier', sales_total: system, cash: { system, counted }, cards: { system: 0 }, other: { system: 0 }, ...over });
const load = (db, u, f) => SL.importSales(db, u, { data: f, confirm: true });

test('till sales: a closing whose cash was not counted is not a shortage', () => {
  const { db, cfo } = setup();
  load(db, cfo, file({ closings: [close('TEST-1', 100, null), close('TEST-2', 50, 45)] }));
  assert.equal(SL.overview(db, cfo, { from: D, to: D }).totals.cash_diff_h, -500);
  assert.equal(SL.listClosings(db, cfo, { from: D, to: D }).totals.cash_diff_h, -500, 'the same figure on both tabs');
});

test('till sales: closings of a day whose sales are missing still count, and the missing day is said', () => {
  const { db, cfo } = setup();
  load(db, cfo, file({ closings: [close('TEST-1', 100, 90, { business_date: S.addDays(D, -1) })] }));
  const o = SL.overview(db, cfo, { from: S.addDays(D, -1), to: D });
  assert.deepEqual([o.totals.cash_diff_h, o.totals.closed_sales_h, o.totals.gross_h], [-1000, 10000, 23000]);
  assert.equal(o.branches[0].days, 1, 'not counted as a day of sales');
  assert.ok(o.warnings.some((w) => w.kind === 'NO_SALES'));
});

test('till sales: a payment name can be a report group of its own', () => {
  const { db, cfo } = setup();
  const f = file(); f.days[0].payments = [{ method: 'TEST Amex', kind: 'card', amount: 230, orders: 9 }];
  load(db, cfo, f);
  assert.equal(SL.getSettings(db, cfo).groups.pay[0].group, 'Card terminal');
  assert.equal(SL.saveGroups(db, cfo, { pay: { 'TEST Amex': 'TEST Amex' } }).pay[0].group, 'TEST Amex');
  const back = SL.saveGroups(db, cfo, { pay: { 'TEST Amex': 'Card terminal' } }).pay[0];
  assert.deepEqual([back.group, back.changed], ['Card terminal', false]);
});

test('till closings: a “fine” review falls away when LazyWait changes the money; one sent to HR stays', () => {
  const { db, acc, cfo } = setup();
  load(db, cfo, file({ closings: [close('TEST-1', 100, 100), close('TEST-2', 100, 80), close('TEST-3', 100, 100)] }));
  SL.reviewClosing(db, acc, { closing_id: 'TEST-1', status: 'OK' });
  SL.reviewClosing(db, acc, { closing_id: 'TEST-2', status: 'HR', note: 'TEST short' });
  SL.reviewClosing(db, acc, { closing_id: 'TEST-3', status: 'OK' });
  load(db, cfo, file({ closings: [close('TEST-1', 100, 40), close('TEST-2', 100, 70), close('TEST-3', 100, 100, { difference_reason: 'TEST words only' })] }));
  const rv = Object.fromEntries(SL.listClosings(db, acc, { from: D, to: D }).rows.map((r) => [r.closing_id, r.review]));
  assert.deepEqual(rv, { 'TEST-1': null, 'TEST-2': 'HR', 'TEST-3': 'OK' });
});

test('cash collection: amounts typed with Arabic digits are read', () => {
  const { db, cfo } = setup();
  load(db, cfo, file({ closings: [close('TEST-1', 100, 100.5)] }));
  assert.equal(CC.receive(db, cfo, { closing_ids: ['TEST-1'], counted: '١٠٠٫٥٠', received_on: T }).counted_h, 10050);
  assert.throws(() => CC.receive(db, cfo, { closing_ids: ['TEST-1'], counted: 'abc' }), /Enter the cash/);
});

test('cash collection: the float a cashier keeps is not taken off the sales cash to collect', () => {
  const { db, cfo } = setup();
  load(db, cfo, file({ closings: [close('TEST-1', 113, 110, { cash_end: 110 }), close('TEST-2', 951, 951, { cash_end: 5 })] }));
  const w = CC.view(db, cfo).waiting;
  assert.deepEqual(Object.fromEntries(w[0].closings.map((c) => [c.closing_id, c.cash_h])), { 'TEST-1': 11000, 'TEST-2': 95100 });
  assert.equal(CC.receive(db, cfo, { closing_ids: ['TEST-1', 'TEST-2'], counted: 1061, received_on: T }).expected_h, 106100);
});

test('supplier accounts: paid includes recurring bills paid to the supplier, less reversed ones', () => {
  const { db, acc, cfo } = setup();
  const sup = Number(db.prepare("INSERT INTO suppliers (supplier_name, active) VALUES ('TEST Landlord Co', 1)").run().lastInsertRowid);
  const cat = RC.listCategories(db, acc).categories.find((c) => c.name_en === 'Utilities').id;
  const r = RC.createRecurring(db, cfo, { name: 'TEST rent', category_id: cat, payment_type: 'FIXED', frequency: 'MONTHLY', start_date: T, backfill: true, supplier_id: sup, expected_amount: '1000', payment_method: 'BANK_TRANSFER' });
  const occ = RC.getRecurring(db, acc, r.id).occurrences.find((o) => o.due_date === T);
  const p = RC.recordPayment(db, acc, occ.id, { amount: '400', paid_date: T, reference: 'TEST-A' });
  RC.confirmPayment(db, cfo, p.id);   // typed in by the accountant: owed in the books until the CFO confirms it (audit MO-3)
  const row = SA.listSupplierAccounts(db, acc, {}).rows.find((x) => x.id === sup);
  assert.deepEqual([row.paid_year_h, row.last_paid, row.owed_h], [40000, T, 60000]);
  assert.equal(SA.getSupplierAccount(db, acc, sup, {}).summary.paid_in_range_h, 40000);
});

// a made-up LazyWait with one order whose status changes
function fake(order, detail) {
  return LW.readOnly({ async call(tool) {
    if (tool === 'list_branches') return { branches: [{ branch_id: 'TEST-B1', name: 'TEST One' }] };
    if (tool === 'list_orders') return { orders: [order], next_cursor: null };
    if (tool === 'get_order') return { ...order, ...detail };
    throw new Error(tool);
  } });
}
test('sync: an order read before it was paid is read again once it is paid, so its payment is not lost', async () => {
  const { db } = setup();
  const order = { order_ref: 'TEST-COD', order_number: 'CC1', date: '2026-12-10T15:00:00.000+00:00', branch_id: 'TEST-B1', status: 'unpaid', order_type: 'delivery', source: 'LWAPI', total: 43, vat: 5.61, discount: 0 };
  const detail = { payments: [], items: [] };
  const source = fake(order, detail), at = (t) => ({ kind: 'HOURLY', nowMs: Date.parse(t) });
  await LY.listPass(db, source, '2026-12-10', '2026-12-10', at('2026-12-10T15:05:00Z'));
  const row = () => db.prepare('SELECT status, detail_at FROM lw_orders').get();
  assert.ok(row().detail_at, 'read while still unpaid');
  order.status = 'paid'; detail.payments = [{ method: 'CASH', amount: 43, is_cash: true }];
  await LY.listPass(db, source, '2026-12-10', '2026-12-10', { ...at('2026-12-10T16:05:00Z'), urgent: false });
  assert.deepEqual({ ...row() }, { status: 'PAID', detail_at: null });
  await LY.detailPass(db, source, { nowMs: Date.parse('2026-12-11T03:00:00Z'), detailFrom: '2026-12-01' });
  assert.equal(db.prepare('SELECT pay_cash_h FROM si_daily').get().pay_cash_h, 4300);
  const read = row().detail_at;
  await LY.listPass(db, source, '2026-12-10', '2026-12-10', { ...at('2026-12-11T04:05:00Z'), urgent: false });
  assert.equal(row().detail_at, read, 'an unchanged order is not read again');
});

test('sales intelligence: a day the sync stopped in the middle of is not the last complete day', async () => {
  const { db } = setup();
  const order = { order_ref: 'TEST-1', order_number: 'C1', date: '2026-12-09T09:00:00.000+00:00', branch_id: 'TEST-B1', status: 'paid', order_type: 'pickup', source: 'LAZYWAITPOS', total: 20, vat: 2.61, discount: 0 };
  const list = (d, ref, t) => LY.listPass(db, fake({ ...order, order_ref: ref, date: `${d}T09:00:00.000+00:00` }), d, d, { kind: 'HOURLY', nowMs: Date.parse(t) });
  await list('2026-12-09', 'TEST-1', '2026-12-10T09:05:00Z');
  await list('2026-12-10', 'TEST-2', '2026-12-10T12:05:00Z');   // 15:05 in Riyadh, then the sync stops
  const later = Date.parse('2026-12-12T09:00:00Z');
  let r = SIM.dataRange(db, later);
  assert.deepEqual([r.last_complete_biz_date, r.lagging], ['2026-12-09', true]);
  assert.equal(SIM.dataRange(db, Date.parse('2026-12-11T09:00:00Z')).last_complete_biz_date, '2026-12-09', 'also the morning after');
  await list('2026-12-10', 'TEST-2', '2026-12-11T01:05:00Z');   // 04:05: the business day is over
  r = SIM.dataRange(db, later);
  assert.equal(r.last_complete_biz_date, '2026-12-10');
});
