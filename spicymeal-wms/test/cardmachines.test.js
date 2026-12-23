'use strict';
// The bank's card machine report against the cashiers' closings. All test data is made up and marked TEST.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { openDb } = require('../src/db');
const SL = require('../src/sales');
const CM = require('../src/cardmachines');
const { createServer } = require('../src/server');

const HEAD = ['Terminal', 'Version', 'Reconciliation Date', 'Response', 'Card Name', 'Card Scheme Acquirer Id', 'Ter. Debit', 'Ter. Total Debit', 'Ter. Credit', 'Ter. Total Credit', 'Ter. Auth', 'Ter.Total Debit Credit',
  'Host Debit', 'Host Total Debit', 'Host Credit', 'Host Total Credit', 'Host Auth', 'Host Total Debit Credit', 'Status', 'Sl. No ', 'Reconciliation Time', 'STAN'];
// one line of the report, cells as text the way the browser reads them
const line = (t, date, time, amount, o = {}) => { const bank = o.bank ?? amount, back = o.back || 0;
  return [t, '0', date, '500', o.scheme || 'SPAN/mada', 'ANBB', '3', String(amount + back), back ? '1' : '0', String(back), '0', String(amount), '3', String(bank + back), back ? '1' : '0', String(back), '0', String(bank),
    bank === amount ? 'TOTAL AGREED' : 'TOTAL NOT AGREED', '', time, o.stan || '000123']; };
const settle = (...a) => [line(...a), line(a[0], a[1], a[2], 0, { ...a[4], bank: 0, back: 0, scheme: 'GCC' })];

const closing = (id, branch, closed_at, card, extra = []) => ({ branch_id: branch, closing_id: id, terminal_name: 'iPad', opened_at: closed_at, closed_at, closed_by: 'TEST cashier', sales_total: card + 50,
  cash: { system: 50, counted: 50 }, cards: { system: 0, counted: 0 }, other: { system: card, counted: card }, card_brands: [], other_by_type: [{ name: 'Mada', amount: card }, ...extra] });
function setup(closings) {
  const { db } = openDb(':memory:');
  const user = (email) => db.prepare('SELECT * FROM users WHERE email=?').get(email);
  const cfo = user('cfo');
  const branches = ['A', 'B', 'C', 'D'].map((x) => ({ id: `TEST-LW-${x}`, name_en: `TEST ${x}` }));
  SL.importSales(db, cfo, { confirm: true, data: { format: 'spicymeal.lazywait.v1', branches, closings,
    days: [{ branch_id: 'TEST-LW-A', date: '2026-12-18', net_sales: 100, vat: 15, gross_sales: 115, order_count: 1, payments: [{ method: 'جهاز جيديا', kind: 'other', amount: 290 }, { method: 'ONLINE CREDIT CARD', kind: 'other', amount: 70 }, { method: 'CASH', kind: 'cash', amount: 5 }] }] } });
  return { db, cfo, acc: user('accounts'), admin: user('admin'), jish: user('jish') };
}
const load = (db, u, rows) => CM.importReport(db, u, { rows: [HEAD, ...rows], file_name: 'TEST.xlsx', confirm: true });
const at = (t, place, since) => ({ terminal_no: t, place: place === 'UNUSED' || !place ? place : `TEST-LW-${place}`, since });

test('card machines: the report is previewed, saved, and loading it again counts nothing twice', () => {
  const { db, acc } = setup([]);
  const rows = [HEAD, ...settle('T001', '19/12/2026', '00:30:10', 200.5, { back: 20 }), ...settle('T001', '19/12/2026', '17:02:00', 80), ...settle('T002', '19/12/2026', '00:31:00', 405, { bank: 473 })];
  const p = CM.importReport(db, acc, { rows });
  assert.equal(p.saved, false);
  assert.deepEqual([p.summary.settlements, p.summary.machines, p.summary.added, p.summary.disagreed, p.summary.bank_h], [3, 2, 3, 1, 75350]);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM card_settlements').get().n, 0, 'a preview saves nothing');
  CM.importReport(db, acc, { rows, confirm: true });
  const s = db.prepare("SELECT * FROM card_settlements WHERE terminal_no='T001' ORDER BY settled_at").all();
  assert.deepEqual([s[0].business_date, s[1].business_date], ['2026-12-18', '2026-12-19'], 'settled before 04:00: the day before');
  assert.deepEqual([s[0].b_sales_h, s[0].b_refund_h, s[0].b_net_h, s[0].b_refund_n], [22050, 2000, 20050, 1]);
  // a line twice in one file, and a file that overlaps: once
  const again = CM.importReport(db, acc, { rows: [...rows, rows[1], ...settle('T001', '20/12/2026', '00:20:00', 10)], confirm: true });
  assert.deepEqual([again.summary.added, again.summary.changed, again.summary.same], [1, 0, 3]);
  assert.equal(db.prepare('SELECT SUM(b_net_h) h FROM card_settlements').get().h, 76350);
});

test('card machines: a file that is not the report, or has bad rows, is not brought in', () => {
  const { db, acc } = setup([]);
  assert.throws(() => CM.importReport(db, acc, { rows: [['Date', 'Amount'], ['1', '2']] }), /not the bank’s card machine report/);
  assert.throws(() => CM.importReport(db, acc, { rows: [HEAD.filter((h) => h !== 'STAN'), line('T001', '19/12/2026', '00:30:00', 1)] }), /no column for: stan/);
  const bad = [HEAD, line('T001', '31/02/2026', '00:30:00', 1), line('T001', '19/12/2026', '25:00', 1), line('', '19/12/2026', '01:00:00', 1), line('T001', '19/12/2026', '01:00:00', 'x')];
  assert.equal(CM.importReport(db, acc, { rows: bad }).summary.problems.length, 4);
  assert.throws(() => CM.importReport(db, acc, { rows: bad, confirm: true }), /4 problem/);
});

test('card machines: the bank against the cashiers, by branch and business day', () => {
  const { db, cfo, acc } = setup([
    closing('TEST-1', 'TEST-LW-A', '2026-12-18 17:05', 100), closing('TEST-2', 'TEST-LW-A', '2026-12-19 00:40', 200, [{ name: 'Locate', amount: 500 }, { name: 'ONLINE CREDIT CARD', amount: 70 }]),
    closing('TEST-3', 'TEST-LW-B', '2026-12-19 00:35', 400), closing('TEST-4', 'TEST-LW-C', '2026-12-19 00:35', 60),
    closing('TEST-5', 'TEST-LW-A', '2026-12-19 17:00', 999),   // closed after the bank's file ends
  ]);
  load(db, cfo, [...settle('T001', '18/12/2026', '17:01:00', 100), ...settle('T001', '19/12/2026', '00:30:00', 150), ...settle('T002', '19/12/2026', '00:31:00', 50),
    ...settle('T003', '19/12/2026', '00:31:00', 390), ...settle('T004', '19/12/2026', '00:33:00', 25), ...settle('T005', '19/12/2026', '00:33:00', 7), ...settle('T006', '19/12/2026', '00:34:00', 40)]);
  CM.saveMachines(db, cfo, { rows: [at('T001', 'A'), at('T002', 'A'), at('T003', 'B'), at('T005', 'UNUSED'), at('T006', 'D')] });
  const o = CM.compare(db, cfo, { from: '2026-12-18', to: '2026-12-19' });
  const of = (x) => o.rows.find((r) => r.lw_branch === `TEST-LW-${x}`);
  assert.equal(o.rows.length, 4, 'the shift closed after the file ends is not shown as missing');
  assert.deepEqual([of('A').bank_h, of('A').cashier_h, of('A').diff_h, of('A').state, of('A').machines.length], [30000, 30000, 0, 'SAME', 2], 'Locate and online cards are not card machines');
  assert.equal(of('A').orders_h, 29000);
  assert.deepEqual([of('B').diff_h, of('B').state], [-1000, 'LESS']);
  assert.deepEqual([of('C').bank_h, of('C').state], [0, 'NO_BANK']);
  assert.deepEqual([of('D').diff_h, of('D').state], [null, 'NO_CLOSING']);
  assert.deepEqual([o.totals.days, o.totals.same, o.totals.no_closing, o.totals.diff_h], [3, 1, 1, -7000], 'a day without closings is in no total');
  assert.deepEqual(o.unplaced.map((u) => [u.terminal_no, u.unused, u.bank_h]), [['T004', false, 2500], ['T005', true, 700]]);
  assert.equal(o.branches[0].lw_branch, 'TEST-LW-C', 'the biggest shortage first');
  const a = CM.compare(db, acc, { from: '2026-12-18', to: '2026-12-19', branch: 'TEST-LW-A' });
  assert.equal(a.rows.length, 1);
  assert.deepEqual([a.can.sales, a.rows[0].orders_h], [false, null], 'the accountants do not see what was sold');
});

test('card machines: a day missing from the bank’s file is pointed out', () => {
  const { db, cfo } = setup(['A', 'B', 'C'].flatMap((x) => [closing(`TEST-${x}1`, `TEST-LW-${x}`, '2026-12-18 00:30', 100), closing(`TEST-${x}2`, `TEST-LW-${x}`, '2026-12-19 00:30', 100), closing(`TEST-${x}3`, `TEST-LW-${x}`, '2026-12-20 00:30', 100)]));
  load(db, cfo, ['A', 'B', 'C'].flatMap((x) => [...settle(`T-${x}`, '18/12/2026', '00:20:00', 100), ...settle(`T-${x}`, '20/12/2026', '00:20:00', 100)]));
  CM.saveMachines(db, cfo, { rows: ['A', 'B', 'C'].map((x) => at(`T-${x}`, x)) });
  assert.deepEqual(CM.compare(db, cfo, {}).missing_days, [{ date: '2026-12-18', bank_h: 0, cashier_h: 30000 }]);
});

test('card machines: a machine that moves keeps its earlier settlements at the old branch', () => {
  const { db, cfo } = setup([]);
  load(db, cfo, [...settle('T001', '16/12/2026', '17:00:00', 10), ...settle('T001', '18/12/2026', '17:00:00', 20)]);
  const where = () => Object.fromEntries(CM.compare(db, cfo, { from: '2026-12-10', to: '2026-12-20' }).rows.map((r) => [r.business_date, r.lw_branch.slice(-1)]));
  CM.saveMachines(db, cfo, { rows: [at('T001', 'A')] });
  CM.saveMachines(db, cfo, { rows: [at('T001', 'B', '2026-12-18')] });
  assert.deepEqual(where(), { '2026-12-16': 'A', '2026-12-18': 'B' });
  const m = CM.machineList(db, cfo).machines[0];
  assert.deepEqual([m.place, m.since, m.before], ['TEST-LW-B', '2026-12-18', [{ place: 'TEST-LW-A', since: '' }]]);
  assert.equal(CM.saveMachines(db, cfo, { rows: [at('T001', 'B', '2026-12-18')] }).changed, 0);
  CM.saveMachines(db, cfo, { rows: [at('T001', 'C')] });   // no day: it was there all along
  assert.deepEqual(where(), { '2026-12-16': 'C', '2026-12-18': 'C' });
  CM.saveMachines(db, cfo, { rows: [at('T001', '')] });
  assert.equal(CM.machineList(db, cfo).machines[0].saved, false);
  assert.throws(() => CM.saveMachines(db, cfo, { rows: [at('T001', 'NOPE')] }), /Choose a branch/);
});

test('card machines: the known machines are suggested once each, and only for branches that are here', () => {
  const all = Object.values(CM.internal.SUGGESTED).flat();
  assert.equal(new Set(all).size, all.length);
  const { db, cfo } = setup([]);
  load(db, cfo, settle('64335215', '16/12/2026', '17:00:00', 10));
  assert.equal(CM.machineList(db, cfo).machines[0].suggested, null);
  SL.importSales(db, cfo, { confirm: true, data: { format: 'spicymeal.lazywait.v1', branches: [{ id: 'FOlfWiFR1ExvST94Ym6t', name_en: 'TEST Qudaih' }], days: [{ branch_id: 'FOlfWiFR1ExvST94Ym6t', date: '2026-12-16', net_sales: 1, vat: 0, gross_sales: 1 }] } });
  const m = CM.machineList(db, cfo).machines[0];
  assert.deepEqual([m.suggested, m.saved, m.place], ['FOlfWiFR1ExvST94Ym6t', false, '']);
});

test('card machines: only the accountants, the CFO and the administrator', async () => {
  const { server } = createServer({ dbFile: ':memory:' });
  await new Promise((r) => server.listen(0, r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const login = async (email) => (await fetch(base + '/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: '1234' }) })).headers.get('set-cookie').split(';')[0];
  const call = (c, method, p, body) => fetch(base + p, { method, headers: { cookie: c, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  try {
    const [br, acc] = [await login('jish'), await login('accounts')];
    for (const p of ['/api/card-machines', '/api/card-machines/list']) {
      assert.equal((await call(br, 'GET', p)).status, 403, p);
      assert.equal((await call(acc, 'GET', p)).status, 200, p);
    }
    assert.equal((await call(br, 'POST', '/api/card-machines/import', { rows: [HEAD] })).status, 403);
    assert.equal((await call(acc, 'POST', '/api/card-machines/import', { rows: [HEAD, ...settle('T001', '16/12/2026', '17:00:00', 10)] })).status, 200);
  } finally { server.close(); }
});

test('card machines: the fixed text of the tab is translated', () => {
  const read = (f) => fs.readFileSync(path.join(__dirname, '..', 'public', f), 'utf8');
  const ctx = vm.createContext({ localStorage: { getItem: () => 'ar' }, document: { documentElement: {}, addEventListener() {} }, window: {}, navigator: {} });
  vm.runInContext(`${read('i18n.js').split('function translateNode(')[0]}\n${read('i18n-people.js').replace("'use strict';", '')}\n;globalThis.__look = look;`, ctx);
  const src = read('cardmachines.js').replace(/<[^<>]*data-noi18n[^<>]*>[^<]*/g, ''), missing = [];
  for (const m of src.matchAll(/>([^<>{}$`'"=;|\n]*[A-Za-z]{3}[^<>{}$`'"=;|\n]*)</g)) if (m[1].trim() && ctx.__look(m[1].trim()) == null) missing.push(m[1].trim());
  assert.deepEqual(missing, []);
});
