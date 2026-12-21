'use strict';
// Cash collection: branch till cash counted against the closings, then deposited in the bank. All test data is made up and marked TEST.
const test = require('node:test');
const assert = require('node:assert/strict');
const { openDb } = require('../src/db');
const S = require('../src/services');
const GL = require('../src/ledger');
const GR = require('../src/glreports');
const SL = require('../src/sales');
const CC = require('../src/cashcollect');
const { hashPassword } = require('../src/crypto');

const D = S.addDays(S.today(), -3), D2 = S.addDays(D, 1);
const close = (id, branch, day, counted, by = 'TEST cashier') => ({ branch_id: branch, closing_id: id, business_date: day, closed_by: by, sales_total: counted + 100,
  cash: { system: counted, counted }, cards: { system: 100, counted: 100 }, other: { system: 0 }, card_brands: [{ brand: 'Mada', amount: 100 }] });
const file = () => ({
  format: 'spicymeal.lazywait.v1', currency: 'SAR',
  branches: [{ id: 'TEST-LW-JESH', name_en: 'Al Jesh' }, { id: 'TEST-LW-NAS', name_en: 'Nasserah' }],
  days: [D, D2].flatMap((d) => [{ branch_id: 'TEST-LW-JESH', date: d, net_sales: 1000, vat: 150, gross_sales: 1150, order_count: 10 }, { branch_id: 'TEST-LW-NAS', date: d, net_sales: 500, vat: 75, gross_sales: 575, order_count: 5 }]),
  closings: [close('TEST-J1', 'TEST-LW-JESH', D, 400), close('TEST-J2', 'TEST-LW-JESH', D2, 300), close('TEST-N1', 'TEST-LW-NAS', D, 200)],
});
function setup() {
  const { db } = openDb(':memory:');
  const user = (email) => db.prepare('SELECT * FROM users WHERE email=?').get(email);
  db.prepare("INSERT INTO users (name, email, password_hash, role) VALUES ('TEST collector', 'test-collector', ?, 'CASH_COLLECTOR')").run(hashPassword('TEST-pass-1234'));
  const cfo = user('cfo');
  db.prepare("INSERT INTO bank_accounts (name, bank_name, last4, created_by, created_at) VALUES ('TEST ANB 14', 'ANB', '0014', ?, ?)").run(cfo.id, S.now());
  const bankId = db.prepare('SELECT id FROM bank_accounts').get().id;
  SL.importSales(db, cfo, { data: file(), confirm: true });
  const branch = (name) => db.prepare('SELECT id FROM branches WHERE branch_name=?').get(name).id;
  const bal = (key, b) => { GL.sync(db); return db.prepare(`SELECT COALESCE(SUM(amount_h),0) s FROM gl_lines WHERE account_id=? ${b ? 'AND branch_id=?' : ''}`).get(...[GL.accountFor(db, key), ...(b ? [b] : [])]).s; };
  return { db, cfo, col: user('test-collector'), acc: user('accounts'), admin: user('admin'), br: user('jish'), bankId, branch, bal };
}

test('cash collection: the collector receives a branch’s cash, any difference needs a note, then deposits it', () => {
  const { db, cfo, col, acc, br, bankId } = setup();
  let v = CC.view(db, col);
  assert.equal(v.totals.waiting_h, 90000, 'all three closings are waiting');
  const jesh = v.waiting.find((w) => w.lw_branch === 'TEST-LW-JESH');
  assert.deepEqual(jesh.closings.map((c) => c.closing_id), ['TEST-J1', 'TEST-J2']);
  assert.throws(() => CC.receive(db, col, { closing_ids: ['TEST-J1', 'TEST-N1'], counted: 600 }), /same branch/);
  assert.throws(() => CC.receive(db, col, { closing_ids: ['TEST-J1', 'TEST-J2'], counted: 690 }), /Write a note/);
  const h1 = CC.receive(db, col, { closing_ids: ['TEST-J1', 'TEST-J2'], counted: 690, note: 'TEST 10 short in the bag', received_on: D2 });
  assert.deepEqual([h1.expected_h, h1.counted_h], [70000, 69000]);
  assert.throws(() => CC.receive(db, col, { closing_ids: ['TEST-J1'], counted: 400 }), /already received/);
  const h2 = CC.receive(db, col, { closing_ids: ['TEST-N1'], counted: 200, received_on: D2 });
  v = CC.view(db, acc, { from: D, to: S.today() });
  assert.equal(v.totals.waiting_h, 0);
  assert.equal(v.totals.held_h, 89000);
  assert.equal(v.totals.short_h, -1000);
  assert.equal(v.can.record, false, 'accountants only look');
  assert.throws(() => CC.receive(db, acc, { closing_ids: ['TEST-N1'], counted: 1 }), /Only the cash collector/);
  assert.throws(() => CC.view(db, br), /Only the cash collector/);
  // the deposit must add up to the cash chosen
  assert.throws(() => CC.deposit(db, col, { handover_ids: [h1.id, h2.id], bank_account_id: bankId, deposit_date: S.today(), slip_no: 'TEST-SLIP-1', amount: 900 }), /adds up to/);
  assert.throws(() => CC.deposit(db, col, { handover_ids: [h1.id], bank_account_id: bankId, deposit_date: S.today(), amount: 690 }), /slip number/);
  const dep = CC.deposit(db, col, { handover_ids: [h1.id, h2.id], bank_account_id: bankId, deposit_date: S.today(), slip_no: 'TEST-SLIP-1', amount: '890.00' });
  assert.equal(dep.amount_h, 89000);
  assert.throws(() => CC.undoReceive(db, col, h1.id), /already in a bank deposit/);
  v = CC.view(db, col, { from: D, to: S.today() });
  assert.equal(v.totals.held_h, 0);
  assert.equal(v.totals.deposited_h, 89000);
  assert.equal(CC.handoverClosings(db, acc, h1.id).length, 2);
  // taken back in order: the deposit, then a handover
  CC.undoDeposit(db, cfo, dep.id);
  CC.undoReceive(db, col, h2.id);
  assert.equal(CC.view(db, col).totals.waiting_h, 20000);
});

test('cash collection: booked from till cash to the collector to the bank, with shortages and closings from before booking', () => {
  const { db, cfo, col, bankId, branch, bal } = setup();
  const h1 = CC.receive(db, col, { closing_ids: ['TEST-J1', 'TEST-J2'], counted: 690, note: 'TEST short', received_on: D2 });
  const h2 = CC.receive(db, col, { closing_ids: ['TEST-N1'], counted: 200, received_on: D2 });
  assert.equal(bal('CASH_COLLECTOR'), 0, 'nothing is booked until till sales are booked');
  SL.saveSettings(db, cfo, { book: true, book_from: D2 });   // the first day's closings are not in the books
  const J = branch('Jish'), N = branch('Nasserah');
  CC.deposit(db, col, { handover_ids: [h1.id, h2.id], bank_account_id: bankId, deposit_date: S.today(), slip_no: 'TEST-SLIP-2', amount: 890 });
  assert.equal(bal(`TILL:${J}`), 0, 'J2 was booked into the till (300) and taken out by the collector');
  assert.equal(bal(`TILL:${N}`), 0);
  assert.equal(bal('OPENING'), -60000, 'J1 (400) and N1 (200) are from before the first booked day');
  assert.equal(bal('CASH_DIFF', J), 1000, '10 short');
  assert.equal(bal('CASH_COLLECTOR'), 0, 'all deposited');
  assert.equal(bal('CASH_TRANSIT'), 89000, 'deposited, waiting for the bank statement');
  assert.equal(GR.trialBalance(db, cfo, { from: '2000-01-01', to: S.today() }).balanced, true);
});

test('cash collection: the collector login sees only cash collection', async () => {
  const { createServer } = require('../src/server');
  const { server, db } = createServer({ dbFile: ':memory:' });
  db.prepare("INSERT INTO users (name, email, password_hash, role) VALUES ('TEST collector', 'test-collector', ?, 'CASH_COLLECTOR')").run(hashPassword('TEST-pass-1234'));
  await new Promise((r) => server.listen(0, r));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const r = await fetch(base + '/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'test-collector', password: 'TEST-pass-1234' }) });
    assert.equal(r.status, 200);
    const cookie = r.headers.get('set-cookie').split(';')[0];
    const get = (p) => fetch(base + p, { headers: { cookie } }).then((x) => x.status);
    assert.equal(await get('/api/cash'), 200);
    for (const p of ['/api/lazywait', '/api/lazywait/closings', '/api/gl/trial-balance', '/api/payments/requests']) assert.notEqual(await get(p), 200, p);
  } finally { server.close(); }
});
