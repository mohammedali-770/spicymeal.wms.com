'use strict';
// Money Received: from the sale to the bank. All data is made up and marked TEST.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { openDb } = require('../src/db');
const SL = require('../src/sales');
const CM = require('../src/cardmachines');
const MOY = require('../src/moyasar');
const CC = require('../src/cashcollect');
const B = require('../src/bank');
const M = require('../src/moneyin');
const { createServer } = require('../src/server');

function setup() {
  const { db } = openDb(':memory:');
  const user = (email) => db.prepare('SELECT * FROM users WHERE email=?').get(email);
  const cfo = user('cfo'), acc = user('accounts');
  const bank = B.saveAccount(db, cfo, null, { name: 'TEST ANB', bank_name: 'TEST bank', last4: '0038' });
  const account_id = bank.id ?? db.prepare('SELECT id FROM bank_accounts').get().id;
  let n = 0;
  const line = (txn_date, amount, description, direction = 'CREDIT') => B.addLine(db, acc, { account_id, txn_date, amount: String(amount), description, direction, reference: `TEST${++n}` });
  const see = (month = '2026-11', u = acc) => { const o = M.view(db, u, { month }); return { ...o, by: Object.fromEntries(o.rows.map((r) => [r.channel, r])) }; };
  const idOf = (text) => db.prepare('SELECT id FROM bank_lines WHERE description=?').get(text).id;
  return { db, cfo, acc, admin: user('admin'), jish: user('jish'), account_id, line, see, idOf };
}
const closing = (id, day, cash, other = [], counted = cash) => ({ branch_id: 'TEST-LW', closing_id: id, terminal_name: 'iPad', opened_at: `${day} 18:00`, closed_at: `${day} 23:50`, closed_by: 'TEST cashier', sales_total: cash + other.reduce((a, x) => a + x[1], 0),
  cash: { system: cash, counted }, cards: { system: 0, counted: 0 }, other: { system: 0, counted: 0 }, card_brands: [], other_by_type: other.map(([name, amount]) => ({ name, amount })) });
const tills = (db, cfo, closings) => SL.importSales(db, cfo, { confirm: true, data: { format: 'spicymeal.lazywait.v1', branches: [{ id: 'TEST-LW', name_en: 'TEST Branch' }], days: [], closings } });
const anb = (t, date, time, amount) => [t, date, time, '000123', 'SPAN/mada', '1', amount, '0', '0', amount, '1', amount, '0', '0', amount, 'TOTAL AGREED'].map(String);
const ANB_HEAD = ['Terminal', 'Reconciliation Date', 'Reconciliation Time', 'STAN', 'Card Name', 'Ter. Debit', 'Ter. Total Debit', 'Ter. Credit', 'Ter. Total Credit', 'Ter. Total Debit Credit', 'Host Debit', 'Host Total Debit', 'Host Credit', 'Host Total Credit', 'Host Total Debit Credit', 'Status'];
const HALA_HEAD = ['Seq', 'Trx Date', 'Trx Reference', 'Credit', 'Debit', 'Source', 'Balance', 'Trx Description'];

test('money received: card machines count the lines placed there, by hand or by words, less the fees the bank takes', () => {
  const { db, cfo, acc, line, see, idOf } = setup();
  tills(db, cfo, [closing('C1', '2026-11-10', 0, [['Mada', 1000]]), closing('C2', '2026-11-30', 0, [['جهاز جيديا', 510]])]);
  CM.importReport(db, acc, { confirm: true, rows: [ANB_HEAD, anb('T001', '11/11/2026', '00:30:00', 1000), anb('T001', '01/12/2026', '00:30:00', 500), anb('T001', '02/12/2026', '00:30:00', 70)] });
  line('2026-11-01', 90, 'TEST POS SETTLEMENT october');       // the night of 31 October
  line('2026-11-11', 1000, 'TEST POS SETTLEMENT a');
  line('2026-12-01', 500, 'TEST POS SETTLEMENT b');
  line('2026-11-20', 777, 'TEST owner transfer');
  line('2026-11-12', 8, 'TEST POS COMMISSION', 'DEBIT');
  let o = see();
  assert.deepEqual([o.by.ANB.tills_h, o.by.ANB.sold_h, o.by.ANB.expected_h, o.by.ANB.banked_h], [151000, 150000, 150000, null], 'a guess is not counted');
  assert.equal(o.open.rows.find((l) => l.description.endsWith(' a')).hint.channel, 'ANB');
  assert.throws(() => M.placeLine(db, acc, idOf('TEST POS SETTLEMENT a'), { channel: 'ANB', words: 'other words' }), /not in this bank line/);
  M.placeLine(db, acc, idOf('TEST POS SETTLEMENT a'), { channel: 'ANB', words: 'pos settlement' });
  M.placeLine(db, acc, idOf('TEST owner transfer'), { channel: 'NONE' });
  o = see();
  assert.deepEqual([o.by.ANB.banked_h, o.by.ANB.left_h, o.by.ANB.fees_h, o.open.n], [150000, 0, null, 0]);
  M.saveRule(db, acc, { words: 'POS commission', channel: 'ANB', direction: 'DEBIT' });
  M.saveFee(db, cfo, { percent: '0.8' });
  o = see();
  assert.deepEqual([o.by.ANB.fees_h, o.by.ANB.expected_h, o.by.ANB.taken_h, o.by.ANB.banked_h, o.by.ANB.left_h], [1200, 148800, 800, 149200, -400]);
  // by hand goes before the words, and can be taken back
  M.placeLine(db, acc, idOf('TEST POS SETTLEMENT b'), { channel: 'NONE' });
  assert.equal(see().by.ANB.banked_h, 99200);
  M.placeLine(db, acc, idOf('TEST POS SETTLEMENT b'), { channel: '' });
  assert.equal(see().by.ANB.banked_h, 149200);
  M.removeRule(db, acc, see().rules.find((r) => r.direction === 'CREDIT').id);
  assert.equal(see().by.ANB.banked_h, -800);
  assert.equal(see('2026-12').by.ANB.sold_h, 7000);
});

test('money received: a longer rule goes first, and the same words again replace the old rule', () => {
  const { db, acc, line, see } = setup();
  line('2026-11-11', 10, 'TEST TRANSFER FROM ABC'); line('2026-11-12', 20, 'TEST TRANSFER FROM ABC HALA');
  M.saveRule(db, acc, { words: 'from abc', channel: 'LOCATE' });
  M.saveRule(db, acc, { words: 'from abc hala', channel: 'HALA' });
  let o = see();
  assert.deepEqual(o.placed.rows.map((l) => l.channel), ['LOCATE', 'HALA']);
  assert.equal(o.by.LOCATE.loose_h, 1000, 'money that fits no transfer is shown, not counted');
  assert.equal(o.by.LOCATE.banked_h, null);
  M.saveRule(db, acc, { words: 'From  ABC', channel: 'NONE' });
  o = see();
  assert.deepEqual([o.rules.length, o.placed.rows.map((l) => l.channel)], [2, ['NONE', 'HALA']]);
  assert.throws(() => M.saveRule(db, acc, { words: 'a.', channel: 'HALA' }), /at least 3/);
  assert.throws(() => M.saveRule(db, acc, { words: 'charge', channel: 'HALA', direction: 'DEBIT' }), /only followed for the ANB/);
});

test('money received: Hala’s fee, its transfers on the statement and the balance it still holds', () => {
  const { db, acc, line, see } = setup();
  const pay = (ref, at, amount, left) => ['1', at, ref, amount, '', '', left, 'TEST using mada card 0000 Terminal H001'].map(String);
  const send = (ref, at, amount, left) => ['1', at, ref, '', amount, '', left, 'Transfer to local banks TEST'].map(String);
  const rows = [HALA_HEAD, pay('R1', '2026-11-05 13:00:00', 99.08, 99.08), pay('R2', '2026-11-05 14:00:00', 49.54, 148.62), send('R3', '2026-11-06 10:00:00', 100, 48.62), send('R4', '2026-11-20 10:00:00', 40, 8.62), pay('R5', '2026-11-21 14:00:00', 9.91, 18.53)];
  CM.importReport(db, acc, { rows, confirm: true });
  CM.importReport(db, acc, { rows, confirm: true });
  assert.equal(db.prepare('SELECT COUNT(*) n FROM card_payouts').get().n, 2, 'the same statement again adds nothing');
  let r = see().by.HALA;
  assert.deepEqual([r.sold_h, r.fees_h, r.expected_h, r.banked_h, r.unseen_h, r.held_h], [16000, 147, 15853, 0, 14000, 1853]);
  assert.equal(r.late, false, 'without a statement nothing is late');
  assert.ok(see().transfers.every((p) => p.state === 'NO_STATEMENT'));
  line('2026-11-07', 100, 'TEST incoming'); line('2026-11-28', 1, 'TEST later');
  const o = see(); r = o.by.HALA;
  assert.deepEqual([r.banked_h, r.unseen_h, r.left_h, r.late], [10000, 4000, 5853, true]);
  assert.deepEqual(o.transfers.map((p) => [p.day, p.state]), [['2026-11-20', 'NOT_SEEN'], ['2026-11-06', 'AT_BANK']]);
});

test('money received: a Moyasar payment counts in its month, also when it arrives in the next', () => {
  const { db, acc, line, see, idOf } = setup();
  const HEAD = ['payment_id', 'type', 'amount', 'net_amount', 'entity_fee', 'entity_tax', 'transaction_date', 'settlement_reference', 'currency', 'scheme', 'lw_basket_minor', 'lw_branch_id'];
  const pay = (pid, at, net) => [pid, 'pay', '101.15', net, '2', '0.3', at, '2026120200000001', 'SAR', 'mada', '10000', 'TEST-LW'];
  MOY.importFiles(db, acc, { rows: [HEAD, pay('P1', '2026-11-30 10:00 PM', '97.70'), pay('P2', '2026-12-01 01:00 PM', '97.70')], file_name: 'TEST.csv', confirm: true });
  line('2026-12-03', 195.4, 'TEST Moyasar');
  for (const m of ['2026-11', '2026-12']) {
    const r = see(m).by.MOYASAR;
    assert.deepEqual([r.sold_h, r.fees_h, r.expected_h, r.banked_h, r.left_h], [10000, 230, 9770, 9770, 0], m);
    assert.equal(see(m).transfers.length, 1);
  }
  M.placeLine(db, acc, idOf('TEST Moyasar'), { channel: 'NONE' });
  assert.equal(see().by.MOYASAR.banked_h, 0, 'a line someone placed elsewhere is not taken');
});

test('money received: Locate pays what customers paid in its app less its invoice', () => {
  const { db, acc, line, see } = setup();
  const branch = db.prepare('SELECT id FROM branches ORDER BY id LIMIT 1').get().id;
  const iid = Number(db.prepare(`INSERT INTO loc_invoices (locate_no, branch_id, period, orders_h, online_h, subtotal_h, vat_h, total_h, transactions, read_from, created_by, created_at)
    VALUES ('R9', ?, '2026-11', 120000, 100000, 20000, 3000, 23000, ?, 'PDF', ?, 'x')`).run(branch, JSON.stringify([{ type: 'transfer', amount_h: 50000, ref: '1' }, { type: 'charge', amount_h: 700, ref: '2' }, { type: 'transfer', amount_h: 20000, ref: '3' }]), acc.id).lastInsertRowid);
  line('2026-11-16', 500, 'TEST Locate'); line('2026-11-17', 200, 'TEST transfer Hala');
  const o = see(), r = o.by.LOCATE;
  assert.deepEqual([r.sold_h, r.fees_h, r.expected_h, r.banked_h, r.unseen_h, r.not_sent_h, r.left_h], [100000, 23000, 77000, 50000, 20000, 7000, 27000], 'a line that looks like Hala’s is not taken for Locate');
  assert.deepEqual(o.transfers.map((p) => [p.invoice_id, p.state]), [[iid, 'AT_BANK'], [iid, 'NO_STATEMENT']]);
});

test('money received: cash is followed from the branch to the bank, and one bank line is used once', () => {
  const { db, cfo, acc, account_id, line, see } = setup();
  tills(db, cfo, [closing('C1', '2026-11-10', 100, [], 90), closing('C2', '2026-11-11', 100), closing('C3', '2026-11-12', 50), closing('C4', '2026-11-13', 30)]);
  const take = (ids, counted, note) => CC.receive(db, cfo, { closing_ids: ids, counted, received_on: '2026-11-14', note }).id;
  const put = (h, amount, slip) => CC.deposit(db, cfo, { handover_ids: [h], bank_account_id: account_id, deposit_date: '2026-11-15', amount, slip_no: slip });
  put(take(['C1'], 85, 'TEST short'), 85, 'S1'); put(take(['C2'], 85, 'TEST short'), 85, 'S2'); take(['C3'], 50);
  line('2026-11-16', 85, 'TEST deposit'); line('2026-11-25', 1, 'TEST later');
  const r = see().by.CASH;
  assert.deepEqual([r.tills_h, r.sold_h, r.diff_h, r.expected_h], [28000, 27000, -2000, 25000]);
  assert.deepEqual([r.banked_h, r.unseen_h, r.collector_h, r.at_branch_h, r.left_h], [8500, 8500, 5000, 3000, 16500]);
});

// a Locate invoice with one transfer, and a cash deposit
function locatePaid(db, acc, period, amount_h) {
  db.prepare(`INSERT INTO loc_invoices (locate_no, branch_id, period, orders_h, online_h, subtotal_h, vat_h, total_h, transactions, read_from, created_by, created_at)
    VALUES (?, (SELECT MIN(id) FROM branches), ?, 900000, 900000, 0, 0, 0, ?, 'PDF', ?, 'x')`).run(`TEST-${period}`, period, JSON.stringify([{ type: 'transfer', amount_h, ref: '1' }]), acc.id);
}
function cashPaid(db, cfo, account_id, amount) {
  tills(db, cfo, [closing('C1', '2026-11-14', amount)]);
  const h = CC.receive(db, cfo, { closing_ids: ['C1'], counted: amount, received_on: '2026-11-15' }).id;
  CC.deposit(db, cfo, { handover_ids: [h], bank_account_id: account_id, deposit_date: '2026-11-15', amount, slip_no: 'S1' });
}

test('money received: a transfer with a day takes its bank line before Locate, which gives no days', () => {
  const { db, cfo, acc, account_id, line, see } = setup();
  locatePaid(db, acc, '2026-11', 500000);
  cashPaid(db, cfo, account_id, 5000);
  line('2026-11-16', 5000, 'TEST plain line');
  let o = see();
  assert.deepEqual([o.by.CASH.banked_h, o.by.LOCATE.banked_h], [500000, 0]);
  line('2026-11-20', 5000, 'TEST second plain line');
  o = see();
  assert.deepEqual([o.by.CASH.banked_h, o.by.LOCATE.banked_h], [500000, 500000]);
});

test('money received: a transfer is late only when every account it could be in has a statement past its day', () => {
  const { db, cfo, acc, account_id, line, see } = setup();
  const HEAD = ['payment_id', 'type', 'amount', 'net_amount', 'entity_fee', 'entity_tax', 'transaction_date', 'settlement_reference', 'currency', 'scheme', 'lw_basket_minor', 'lw_branch_id'];
  MOY.importFiles(db, acc, { rows: [HEAD, ['P1', 'pay', '101.15', '97.70', '2', '0.3', '2026-11-09 10:00 PM', '2026111000000001', 'SAR', 'mada', '10000', 'TEST-LW']], file_name: 'TEST.csv', confirm: true });
  cashPaid(db, cfo, account_id, 50);
  B.saveAccount(db, cfo, null, { name: 'TEST second', bank_name: 'TEST bank', last4: '0014' });
  const second = db.prepare("SELECT id FROM bank_accounts WHERE name='TEST second'").get().id;
  const other = (txn_date) => B.addLine(db, acc, { account_id: second, txn_date, amount: '1', description: `TEST other ${txn_date}`, direction: 'CREDIT', reference: `TEST-${txn_date}` });
  const state = () => { const o = see(); return [o.by.MOYASAR.late, o.by.CASH.late]; };
  line('2026-11-28', 2, 'TEST later');
  assert.deepEqual(state(), [false, true], 'nothing from the second account yet; the deposit says which account it went to');
  other('2026-11-10');
  assert.deepEqual(state(), [false, true], 'the second account stops too early');
  other('2026-11-20');
  assert.deepEqual(state(), [true, true]);
  B.saveAccount(db, cfo, null, { name: 'TEST closed', bank_name: 'TEST bank', last4: '0099' });
  assert.deepEqual(state(), [false, true]);
  B.saveAccount(db, cfo, db.prepare("SELECT id FROM bank_accounts WHERE name='TEST closed'").get().id, { name: 'TEST closed', bank_name: 'TEST bank', last4: '0099', active: false });
  assert.deepEqual(state(), [true, true], 'an account switched off is not waited for');
});

test('money received: ANB’s own card machine lines are placed by themselves, and the fee is read from them', () => {
  const { db, cfo, acc, line, see, idOf } = setup();
  tills(db, cfo, [closing('C1', '2026-11-10', 0, [['Mada', 1000]])]);
  CM.importReport(db, acc, { confirm: true, rows: [ANB_HEAD, anb('T001', '11/11/2026', '00:30:00', 1000)] });
  line('2026-11-11', 1000, 'POS MD_117864418_SPICY MEAL 301128594742_T001_101126 Mada_1.2_8_TX_43');
  line('2026-11-11', 8, 'POS MD_MR_FEE_117864418 301128594742_T001_101126 Mada_1000_TX_43', 'DEBIT');
  line('2026-11-11', 1.2, 'POS MD_VAT_117864418 301128594742_T001_101126 Mada_1000_TX_43', 'DEBIT');
  line('2026-11-12', 50, 'POS MD_REFUND_1 something new');   // the bank's words, but not one of the three kinds: still ANB's
  let o = see(), r = o.by.ANB;
  assert.deepEqual(o.placed.rows.map((l) => [l.channel, l.by]), [['ANB', 'BANK'], ['ANB', 'BANK'], ['ANB', 'BANK'], ['ANB', 'BANK']]);
  assert.deepEqual([r.sold_h, r.fees_h, r.expected_h, r.banked_h, r.left_h, r.taken_h], [100000, 920, 99080, 105000, -5920, 920], 'with no rate, the fee is what the bank took, and both sides are after it');
  M.saveFee(db, cfo, { percent: '0.92' });
  r = see().by.ANB;
  assert.deepEqual([r.fees_h, r.expected_h, r.banked_h], [920, 99080, 104080], 'with a rate, the fee lines come off what reached the bank');
  // a person's word goes before the bank's, and by hand before both
  M.saveRule(db, acc, { words: 'POS MD_REFUND', channel: 'NONE' });
  assert.equal(see().by.ANB.banked_h, 99080);
  M.placeLine(db, acc, idOf('POS MD_REFUND_1 something new'), { channel: 'ANB' });
  assert.deepEqual(see().placed.rows.find((l) => l.description.includes('REFUND')).by, 'HAND');
  // the other providers' lines, as ANB writes them, are only suggested
  line('2026-11-13', 7, 'Incoming Transfer-SARIE at Arab National Bank . Remitter: شركة تحديد لنقل الطرود, AC-SA78. Purpose:Rem:5703 /Ref:32/Purp:');
  line('2026-11-13', 9, 'Incoming Transfer-SARIE at Arab National Bank . Remitter: Moyasar Financial Company, AC-SA87');
  line('2026-11-13', 11, 'Cash Deposit - Bank Branch at Arab National Bank SAFWA, SAFWA. Depositor:TEST. Currency:SAR.');
  assert.deepEqual(see().open.rows.map((l) => l.hint?.channel), ['LOCATE', 'MOYASAR', 'CASH']);
});

test('money received: an empty system, and who may see and change it', async () => {
  const { db, cfo, acc, admin, jish, see } = setup();
  const o = see();
  assert.deepEqual([o.totals.sold_h, o.open.n, o.by.CASH.sold_h, o.by.HALA], [0, 0, null, undefined]);
  assert.throws(() => M.view(db, jish, {}), /Accounts access only/);
  assert.throws(() => M.view(db, acc, { month: '2026-13' }), /Invalid month/);
  assert.throws(() => M.saveFee(db, acc, { percent: '1' }), /Only the CFO/);
  for (const v of ['6', 'x', '-1']) assert.throws(() => M.saveFee(db, admin, { percent: v }), /between 0 and 5/);
  M.saveFee(db, cfo, { percent: '0.92' }); assert.equal(see().fee_bp, 92);
  M.saveFee(db, cfo, { percent: '' }); assert.equal(see().fee_bp, null);
  const { server } = createServer({ dbFile: ':memory:' });
  await new Promise((r) => server.listen(0, r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const login = async (email) => (await fetch(base + '/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: '1234' }) })).headers.get('set-cookie').split(';')[0];
  const call = (c, method, p, body) => fetch(base + p, { method, headers: { cookie: c, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  try {
    const [br, ac] = [await login('jish'), await login('accounts')];
    assert.deepEqual([(await call(br, 'GET', '/api/money-received')).status, (await call(ac, 'GET', '/api/money-received')).status], [403, 200]);
    assert.equal((await call(ac, 'PUT', '/api/money-received/fee', { percent: '1' })).status, 403);
    assert.equal((await call(br, 'POST', '/api/money-received/words', { words: 'TEST words', channel: 'HALA' })).status, 403);
  } finally { server.close(); }
});

test('money received: the fixed text of the page is translated', () => {
  const read = (f) => fs.readFileSync(path.join(__dirname, '..', 'public', f), 'utf8');
  const ctx = vm.createContext({ localStorage: { getItem: () => 'ar' }, document: { documentElement: {}, addEventListener() {} }, window: {}, navigator: {} });
  vm.runInContext(`${read('i18n.js').split('function translateNode(')[0]}\n${read('i18n-people.js').replace("'use strict';", '')}\n;globalThis.__look = look;`, ctx);
  const src = read('moneyin.js').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, ''), texts = new Set();
  for (const m of src.replace(/<[^<>]*data-noi18n[^<>]*>[^<]*/g, '').matchAll(/>([^<>{}$`'"=;|\n]*[A-Za-z]{3}[^<>{}$`'"=;|\n]*)</g)) texts.add(m[1].trim());
  for (const m of src.matchAll(/'([A-Z][^'\n<>]{2,})'/g)) if (!/^[A-Z_]+$/.test(m[1])) texts.add(m[1]);
  assert.deepEqual([...texts].filter((t) => t && ctx.__look(t) == null), []);
});

test('money received: the providers are compared with the tills only over the days both have in full', () => {
  const { db, cfo, acc, see } = setup();
  tills(db, cfo, ['10', '11', '12', '13'].map((d) => closing(`C${d}`, `2026-11-${d}`, 0, [['Mada', 100]])));
  assert.equal(see().by.ANB.against, null);
  const rows = [ANB_HEAD, anb('T001', '11/11/2026', '00:30:00', 40), anb('T001', '12/11/2026', '00:30:00', 100), anb('T001', '13/11/2026', '00:30:00', 95)];
  CM.importReport(db, acc, { confirm: true, rows });
  assert.deepEqual(see().by.ANB.against, { from: '2026-11-11', to: '2026-11-12', diff_h: -500 }, 'the file starts in the night of the 10th and ends before the 13th');
});
