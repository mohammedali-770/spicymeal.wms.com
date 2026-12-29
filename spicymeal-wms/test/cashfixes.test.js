'use strict';
// Petty cash, our own staff's maintenance costs and cash collection: faults from the 23 December logic check. All test data is made up and marked TEST.
const test = require('node:test');
const assert = require('node:assert/strict');
const { openDb } = require('../src/db');
const S = require('../src/services');
const GL = require('../src/ledger');
const GR = require('../src/glreports');
const PC = require('../src/pettycash');
const M = require('../src/maintenance');
const BK = require('../src/bank');
const SL = require('../src/sales');
const CC = require('../src/cashcollect');

const T = S.today(), D1 = S.addDays(T, -1), D2 = S.addDays(T, -2), D3 = S.addDays(T, -3);
function setup() {
  const { db } = openDb(':memory:');
  const user = (email) => db.prepare('SELECT * FROM users WHERE email=?').get(email);
  const acct = (key) => GL.accountFor(db, key);
  const bal = (key) => { GL.sync(db); return db.prepare('SELECT COALESCE(SUM(amount_h),0) s FROM gl_lines WHERE account_id=?').get(acct(key)).s; };
  const cat = db.prepare('SELECT id FROM expense_categories WHERE parent_id IS NULL AND active=1 ORDER BY id LIMIT 1').get().id;
  const acc = user('accounts'), cfo = user('cfo');
  const box = PC.saveBox(db, acc, null, { name: 'TEST box', float: '1000' }).id;
  const move = (kind, date, amount, more = {}) => PC.addMove(db, acc, { box_id: box, kind, date, amount, description: 'TEST', category_id: cat, account_id: ['TOPUP', 'RETURN'].includes(kind) ? acct('CASH_HQ') : undefined, ...more });
  const boxNow = () => PC.listBoxes(db, acc)[0].balance_h;
  return { db, acc, cfo, sup: user('maintenance'), tech: user('tech1'), acct, bal, box, move, boxNow };
}
const balanced = (db, cfo) => assert.equal(GR.trialBalance(db, cfo, { from: '2000-01-01', to: T }).balanced, true);

test('petty cash: a receipt entered after a count but dated before it explains the shortage', () => {
  const { db, acc, cfo, bal, box, move, boxNow } = setup();
  move('TOPUP', D3, '1000');
  const c = move('COUNT', D1, '900');
  assert.equal(bal('CASH_DIFF'), 10000);
  const r = move('EXPENSE', D2, '100');
  assert.deepEqual([r.recounted.code, r.recounted.diff_h], [c.code, 0]);
  assert.equal(boxNow(), 90000, 'the box still holds what was counted');
  assert.equal(bal(`PETTY:${box}`), 90000);
  assert.equal(bal('CASH_DIFF'), 0, 'no shortage left');
  PC.cancelMove(db, cfo, r.id, { reason: 'TEST wrong box' });
  assert.equal(bal('CASH_DIFF'), 10000, 'cancelled: the shortage comes back');
  assert.equal(boxNow(), 90000);
  // the same day: after the count, unless accounts say it was before
  move('EXPENSE', D1, '40');
  assert.equal(boxNow(), 86000);
  assert.equal(bal('CASH_DIFF'), 10000);
  const s = move('EXPENSE', D1, '60', { before_count: '1' });
  assert.equal(boxNow(), 86000);
  assert.equal(bal('CASH_DIFF'), 4000);
  PC.cancelMove(db, cfo, s.id, { reason: 'TEST' });
  assert.equal(PC.listMoves(db, acc).find((m) => m.id === c.id).book_h, 100000);
  balanced(db, cfo);
});

test('petty cash: spending more than the box held is refused', () => {
  const { move, boxNow } = setup();
  move('TOPUP', D2, '800');
  assert.throws(() => move('EXPENSE', D1, '5000'), /held only SAR 800\.00/);
  assert.throws(() => move('EXPENSE', D3, '50'), /held only SAR 0\.00/, 'before the money was put in');
  assert.throws(() => move('RETURN', D1, '900'), /held only/);
  move('EXPENSE', T, '500');
  assert.throws(() => move('EXPENSE', D1, '400'), /held only SAR 300\.00/, 'what was spent later counts too');
  move('EXPENSE', D1, '300');
  assert.equal(boxNow(), 0);
  // emptied by a count: a receipt from before it can still be entered
  move('TOPUP', T, '100');
  move('COUNT', T, '0');
  move('EXPENSE', T, '100', { before_count: '1' });
  assert.equal(boxNow(), 0);
});

test('maintenance: our own staff’s cost paid from petty cash is booked once', () => {
  const { db, acc, cfo, sup, tech, bal, box, move } = setup();
  const job = (title) => M.createJob(db, sup, { category: 'PLUMBING', title, location_type: 'WAREHOUSE', tech_id: tech.id });
  const j = job('TEST leak');
  M.startJob(db, sup, j.id);
  M.finishJob(db, sup, j.id, { work_note: 'TEST done' });
  M.setJobCost(db, sup, j.id, { cost: '300' });
  assert.equal(bal('ACCRUED'), -30000, 'owed until accounts say how it was paid');
  move('TOPUP', D2, '1000');
  const a = move('EXPENSE', T, '230', { vat: '30' }), b = move('EXPENSE', T, '100');
  assert.throws(() => M.setJobPaid(db, sup, j.id, { how: 'NONE' }), /Only accounts/);
  assert.throws(() => M.setJobPaid(db, acc, j.id, { how: 'PETTY', move_ids: [] }), /Choose the petty cash/);
  assert.equal(M.paidChoices(db, acc, j.id).length, 2);
  M.setJobPaid(db, acc, j.id, { how: 'PETTY', move_ids: [a.id] });
  assert.equal(bal('ACCRUED'), -10000, 'the rest is still owed');
  const v = M.setJobPaid(db, acc, j.id, { how: 'PETTY', move_ids: [a.id, b.id] });
  assert.deepEqual([v.paid_how, v.receipts.length, v.receipts_h], ['PETTY', 2, 30000]);
  assert.equal(bal('ACCRUED'), 0);
  assert.equal(bal('MAINTENANCE'), 30000, 'once, not twice');
  assert.equal(bal(`PETTY:${box}`), 67000);
  assert.equal(bal('VAT_INPUT'), 3000);
  assert.equal(M.getJob(db, tech, j.id).receipts, undefined, 'technicians do not see it');
  const k = job('TEST other');
  M.setJobCost(db, sup, k.id, { cost: '50' });
  assert.throws(() => M.setJobPaid(db, acc, k.id, { how: 'PETTY', move_ids: [a.id] }), /already pays for another job/);
  M.updateJob(db, sup, k.id, { contractor_name: 'TEST Contractor' });
  assert.throws(() => M.setJobPaid(db, acc, k.id, { how: 'NONE' }), /payment request/);
  // a cancelled receipt no longer pays; no money paid books nothing
  PC.cancelMove(db, cfo, b.id, { reason: 'TEST' });
  assert.equal(bal('ACCRUED'), -10000);
  M.setJobPaid(db, acc, j.id, { how: 'NONE' });
  assert.equal(bal('ACCRUED'), 0);
  assert.equal(bal('MAINTENANCE'), 0, 'the receipt went back to its own category');
  balanced(db, cfo);
});

const closing = (id, counted) => ({ branch_id: 'TEST-LW-JESH', closing_id: id, business_date: D2, closed_by: 'TEST cashier', sales_total: counted + 100,
  cash: { system: counted, counted }, cards: { system: 100, counted: 100 }, other: { system: 0 }, card_brands: [{ brand: 'Mada', amount: 100 }] });
const file = (...closings) => ({ format: 'spicymeal.lazywait.v1', currency: 'SAR', branches: [{ id: 'TEST-LW-JESH', name_en: 'Al Jesh' }],
  days: [{ branch_id: 'TEST-LW-JESH', date: D2, net_sales: 1000, vat: 150, gross_sales: 1150, order_count: 10 }], closings });

test('cash collection: a closing LazyWait changed after its cash was collected is shown, and accounts accept it', () => {
  const { db, acc, cfo, bal } = setup();
  SL.importSales(db, cfo, { data: file(closing('TEST-J1', 400), closing('TEST-J2', 100)), confirm: true });
  SL.saveSettings(db, cfo, { book: true, book_from: D3 });
  const till = `TILL:${db.prepare("SELECT branch_id FROM lw_branches WHERE lw_id='TEST-LW-JESH'").get().branch_id}`;
  const h = CC.receive(db, cfo, { closing_ids: ['TEST-J1', 'TEST-J2'], counted: 500, received_on: D1 });
  assert.equal(CC.view(db, acc).changed.length, 0);
  const before = bal(till);
  SL.importSales(db, cfo, { data: file(closing('TEST-J1', 415), closing('TEST-J2', 100)), confirm: true });
  const v = CC.view(db, acc);
  assert.deepEqual([v.changed.length, v.changed[0].was_h, v.changed[0].now_h, v.changed[0].diff_h, v.can.accept], [1, 40000, 41500, 1500, true]);
  assert.equal(bal(till) - before, 1500);
  CC.acceptChange(db, acc, 'TEST-J1');
  assert.equal(CC.view(db, acc).changed.length, 0);
  assert.equal(CC.view(db, acc).handovers.find((x) => x.id === h.id).diff_h, -1500, 'shows as short');
  assert.equal(bal(till), before);
  assert.equal(bal('CASH_DIFF'), 1500);
  assert.throws(() => CC.acceptChange(db, acc, 'TEST-J1'), /has not changed/);
  balanced(db, cfo);
});

test('cash collection: a deposit already on the bank statement cannot be taken back', () => {
  const { db, acc, cfo, acct, bal } = setup();
  SL.importSales(db, cfo, { data: file(closing('TEST-J1', 115), closing('TEST-J2', 200)), confirm: true });
  SL.saveSettings(db, cfo, { book: true, book_from: D3 });
  const bank = Number(db.prepare("INSERT INTO bank_accounts (name, bank_name, last4, created_by, created_at) VALUES ('TEST ANB', 'ANB', '0014', ?, ?)").run(cfo.id, S.now()).lastInsertRowid);
  const dep = (id, amount) => CC.deposit(db, cfo, { handover_ids: [CC.receive(db, cfo, { closing_ids: [id], counted: amount, received_on: D1 }).id], bank_account_id: bank, deposit_date: D1, slip_no: `TEST-${id}`, amount }).id;
  const a = dep('TEST-J1', 115), b = dep('TEST-J2', 200);
  BK.importStatement(db, acc, { account_id: bank, file_name: 'TEST statement.csv', options: { amount_mode: 'SEPARATE' }, confirm: true,
    rows: [{ row_number: 2, date: T.split('-').reverse().join('/'), description: 'TEST cash deposit', credit: '115' }] });
  const line = db.prepare('SELECT id FROM bank_lines').get().id;
  GL.bookLine(db, acc, line, { kind: 'ACCOUNT', account_id: acct('CASH_TRANSIT') });
  assert.throws(() => CC.undoDeposit(db, cfo, a), /already on the bank statement/);
  CC.undoDeposit(db, cfo, b);
  GL.unbookLine(db, acc, line);
  CC.undoDeposit(db, cfo, a);
  assert.equal(bal('CASH_COLLECTOR'), 31500);
});

test('petty cash: spending above the second-eye amount waits for another accountant or the CFO (audit MO-4)', () => {
  const { db, acc, cfo, bal, box, move } = setup();
  move('TOPUP', D3, '2000');
  assert.equal(PC.getSettings(db, acc).second_eye_h, 50000, 'default SAR 500');
  const small = move('EXPENSE', D2, '500');
  assert.equal(small.status, 'POSTED', 'up to the amount: posted at once');
  const big = move('EXPENSE', D2, '600');
  assert.equal(big.status, 'PENDING');
  assert.equal(bal(`PETTY:${box}`), 150000, 'a waiting record is not in the books');
  assert.equal(PC.listBoxes(db, acc)[0].pending, 1);
  assert.throws(() => PC.decideMove(db, acc, big.id, { approve: true }), /cannot post it/, 'not by the one who recorded it');
  const other = { ...acc, id: 9999, name: 'TEST other accountant' };
  db.prepare("INSERT INTO users (id, name, email, password_hash, role, active) VALUES (9999, 'TEST other accountant', 'acc2', 'x', 'ACCOUNTANT', 1)").run();
  assert.equal(PC.decideMove(db, other, big.id, { approve: true }).status, 'POSTED');
  assert.equal(bal(`PETTY:${box}`), 90000);
  const back = move('RETURN', D2, '700');
  assert.equal(back.status, 'PENDING', 'money taken back above the amount waits too');
  assert.equal(PC.decideMove(db, cfo, back.id, { approve: false, note: 'TEST not now' }).status, 'RETURNED');
  // the CFO changes the amount
  assert.throws(() => PC.setSettings(db, acc, { second_eye: '100' }), /Only the CFO/);
  PC.setSettings(db, cfo, { second_eye: '100' });
  assert.equal(move('EXPENSE', D2, '150').status, 'PENDING');
  balanced(db, cfo);
});
