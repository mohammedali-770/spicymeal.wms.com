'use strict';
// VAT and month-end: a return is filed on closed months only, a refund can be received, government fees are not forgotten,
// and the reports value losses as the books do. Each test failed before the change. All data is made up, marked TEST.
const test = require('node:test');
const assert = require('node:assert/strict');
const { openDb } = require('../src/db');
const S = require('../src/services');
const F = require('../src/finance');
const GL = require('../src/ledger');
const GR = require('../src/glreports');
const P = require('../src/purchasing');
const BS = require('../src/branchstock');
const PC = require('../src/pettycash');
const VT = require('../src/vat');
const GOV = require('../src/gov');
const DB = require('../src/dashboard');

const T = S.today();
function setup() {
  const { db } = openDb(':memory:');
  const user = (e) => db.prepare('SELECT * FROM users WHERE email=?').get(e);
  const acct = (key) => GL.accountFor(db, key);
  const bal = (key) => { GL.sync(db); return db.prepare('SELECT COALESCE(SUM(amount_h),0) s FROM gl_lines WHERE account_id=?').get(acct(key)).s; };
  const kind = VT.periodKind(db), prev = VT.periodOf(S.addDays(VT.periodOf(T, kind).from, -1), kind), months = [];
  for (let m = prev.from.slice(0, 7); m <= prev.to.slice(0, 7); m = GL.internal.nextMonth(m)) months.push(m);
  return { db, user, acc: user('accounts'), cfo: user('cfo'), wh: user('warehouse'), acct, bal, prev, months,
    item: db.prepare("SELECT id FROM items WHERE item_code='W0001'").get().id };
}
// a purchase of 100 with 15 VAT and no sales: a return with 15 to reclaim
function buy(x, date = x.prev.to) {
  const box = PC.saveBox(x.db, x.acc, null, { name: 'TEST box' });
  PC.addMove(x.db, x.acc, { box_id: box.id, kind: 'TOPUP', date, amount: '500', account_id: x.acct('CASH_HQ') });
  const cat = x.db.prepare('SELECT id FROM expense_categories WHERE parent_id IS NULL AND active=1 ORDER BY id LIMIT 1').get().id;
  PC.addMove(x.db, x.acc, { box_id: box.id, kind: 'EXPENSE', date, amount: '115', vat: '15', description: 'TEST supplies', category_id: cat });
}

test('a VAT return is filed only when every month of the period is closed, and a filed month stays closed', () => {
  const x = setup();
  buy(x);
  const file = () => VT.fileReturn(x.db, x.cfo, { from: x.prev.from, to: x.prev.to });
  assert.deepEqual(VT.vatReturn(x.db, x.acc, {}).period.open_months, x.months);
  x.months.slice(0, -1).forEach((month) => F.lockPeriod(x.db, x.acc, { month }));
  assert.throws(file, new RegExp(`Close these months first: ${x.months.at(-1)}\\.`));
  F.lockPeriod(x.db, x.acc, { month: x.months.at(-1) });
  const r = file();
  assert.throws(() => F.askReopen(x.db, x.acc, { month: x.months[0], reason: 'TEST' }), /recorded as filed/);
  VT.cancelReturn(x.db, x.cfo, r.id, { reason: 'TEST' });
  assert.ok(F.decideReopen(x.db, x.cfo, F.askReopen(x.db, x.acc, { month: x.months[0], reason: 'TEST' }).id, { approve: true }).ok);
});

test('a return with VAT to reclaim: the refund is received into the bank and clears what ZATCA owes', () => {
  const x = setup();
  buy(x);
  x.months.forEach((month) => F.lockPeriod(x.db, x.acc, { month }));
  const r = VT.fileReturn(x.db, x.cfo, { from: x.prev.from, to: x.prev.to }), cash = x.bal('CASH_HQ');
  assert.equal(x.bal('VAT_DUE'), 1500);
  VT.payReturn(x.db, x.cfo, r.id, { date: T, account_id: x.acct('CASH_HQ'), reference: 'TEST' });
  assert.deepEqual([x.bal('VAT_DUE'), x.bal('CASH_HQ') - cash], [0, 1500]);
  assert.throws(() => VT.payReturn(x.db, x.cfo, r.id, { date: T, account_id: x.acct('CASH_HQ') }), /Already/);
});

test('government fees not posted yet show in the books check, and can still be posted after their month was closed', () => {
  const x = setup();
  const month = x.months.at(-1), day = `${month}-20`;
  const cid = x.db.prepare('SELECT id FROM expense_categories ORDER BY id LIMIT 1').get().id;
  const fid = Number(x.db.prepare("INSERT INTO gr_fees (code, category_id, amount_h, fee_date, description, status, created_by, created_at) VALUES ('TEST-1',?,65000,?,'TEST fee','RECORDED',?,?)").run(cid, day, x.wh.id, S.now()).lastInsertRowid); // raised by someone else: nobody posts their own
  const check = () => GR.health(x.db, x.acc, { month }).checks.find((c) => c.key === 'gov_fees');
  assert.deepEqual([check().ok, check().count, check().amount_h], [false, 1, 65000]);
  F.lockPeriod(x.db, x.acc, { month });
  const cash = x.bal('CASH_HQ');
  GOV.postFee(x.db, x.acc, fid, { account_id: x.acct('CASH_HQ') });
  assert.equal(x.bal('CASH_HQ') - cash, -65000);
  assert.equal(S.isLocked(x.db, x.db.prepare('SELECT entry_date d FROM gl_entries WHERE source=?').get(`GRF:${fid}`).d), false, 'booked on an open day');
  assert.equal(check().ok, true);
});

test('stock set aside for an accepted order of a later day does not turn the stock value check red', () => {
  const x = setup(), br = x.db.prepare("SELECT * FROM users WHERE role='BRANCH' ORDER BY id").get();
  F.setItemCosts(x.db, x.acc, { effective_from: S.addDays(T, -5), lines: [{ item_id: x.item, unit_cost: '10' }] });
  S.supplierReceipt(x.db, x.wh, { supplier_name: 'TEST Supplier', date: T, lines: [{ item_id: x.item, quantity: 100, unit_price: '10' }] });
  const o = S.saveBranchOrder(x.db, br, { date: S.addDays(T, 1), source: 1, submit: true, lines: [{ item_id: x.item, quantity: 30 }] });
  S.acceptOrder(x.db, x.wh, o.id, { lines: [{ item_id: x.item, requested_quantity: 30, accepted_quantity: 30 }] });
  const c = GR.health(x.db, x.acc, {}).checks.find((k) => k.key === 'stock_value');
  assert.deepEqual([c.ok, c.amount_h], [true, 0]);
});

test('write-offs and branch waste are valued as in the books when the cost price came later', () => {
  const x = setup(), br = x.db.prepare("SELECT * FROM users WHERE role='BRANCH' ORDER BY id").get();
  S.supplierReceipt(x.db, x.wh, { supplier_name: 'TEST Supplier', date: T, lines: [{ item_id: x.item, quantity: 100 }] });
  P.addAdjustment(x.db, x.wh, { kind: 'WRITE_OFF', date: T, reason: 'DAMAGED', lines: [{ item_id: x.item, quantity: 4 }] });
  BS.addWaste(x.db, br, { date: T, item_id: x.item, quantity: 3, reason: 'EXPIRED', note: 'TEST' });
  assert.equal(P.lossesReport(x.db, x.acc, {}).written_off.unpriced, 1, 'no cost price anywhere yet');
  F.setItemCosts(x.db, x.acc, { effective_from: T, lines: [{ item_id: x.item, unit_cost: '10' }] });
  const loss = P.lossesReport(x.db, x.acc, {}).written_off.value_h, waste = BS.wasteReport(x.db, x.acc, {});
  assert.deepEqual([loss, waste.total_h, waste.by_branch[0].value_h], [4000, 3000, 3000]);
  assert.equal(x.bal('WASTE'), loss + waste.total_h);
  assert.equal(DB.branchScorecard(x.db, x.cfo, {}).totals.waste_h, 3000);
});
