'use strict';
// The books (general ledger) and what is built on them. All test data is made up and marked TEST.
const test = require('node:test');
const assert = require('node:assert/strict');
const { openDb } = require('../src/db');
const S = require('../src/services');
const F = require('../src/finance');
const GL = require('../src/ledger');
const GR = require('../src/glreports');
const PC = require('../src/pettycash');
const AR = require('../src/receivables');
const FX = require('../src/fixedassets');
const VT = require('../src/vat');
const { createServer } = require('../src/server');

function setup() {
  const { db } = openDb(':memory:');
  const user = (email) => db.prepare('SELECT * FROM users WHERE email=?').get(email);
  const item = (code) => db.prepare('SELECT id FROM items WHERE item_code=?').get(code).id;
  const branch = (name) => db.prepare('SELECT id FROM branches WHERE branch_name=?').get(name).id;
  const acct = (key) => GL.accountFor(db, key);
  const bal = (key) => { GL.sync(db); return db.prepare('SELECT COALESCE(SUM(amount_h),0) s FROM gl_lines WHERE account_id=?').get(acct(key)).s; };
  return { db, mgr: user('warehouse'), acc: user('accounts'), cfo: user('cfo'), admin: user('admin'), user, item, branch, acct, bal };
}
const D = S.today();
const balanced = (db, u) => {
  const tb = GR.trialBalance(db, u, { from: '2000-01-01', to: D });
  assert.equal(tb.balanced, true, 'trial balance adds up to zero');
  assert.equal(tb.totals.debit_h, tb.totals.credit_h);
  const bs = GR.balanceSheet(db, u, { date: D });
  assert.equal(bs.totals.difference_h[0], 0, 'assets = liabilities + equity');
  return { tb, bs };
};

test('books: a delivery, a branch order and a supplier payment are booked by themselves and the statements agree', () => {
  const { db, mgr, acc, cfo, user, item, branch, acct, bal } = setup();
  const FF = item('W0001');
  F.setItemCosts(db, acc, { effective_from: D, lines: [{ item_id: FF, unit_cost: '40' }] });
  const r1 = S.supplierReceipt(db, mgr, { supplier_name: 'ABC Food', invoice_no: 'TEST-INV-1', date: D, lines: [{ item_id: FF, quantity: 10, unit_price: '42' }] });
  assert.equal(bal('INV:1'), 40000, 'stock at the standard cost');
  assert.equal(bal('PPV'), 2000, 'paid 2 SAR a unit over the standard cost');
  assert.equal(bal('AP'), -48300, 'owed to the supplier at the invoice price plus VAT, booked on the invoice date');
  assert.equal(bal('VAT_INPUT'), 6300, 'input VAT is booked when the invoice is entered, not when it is paid');
  const abc = db.prepare("SELECT id FROM suppliers WHERE supplier_name='ABC Food'").get().id;
  assert.equal(GR.partyBalances(db, acc, {}).suppliers.find((p) => p.party === `S:${abc}`).owed_by_us_h, 48300);

  const jish = user('jish');
  const o = S.saveBranchOrder(db, jish, { date: D, submit: true, lines: [{ item_id: FF, quantity: 5 }] });
  S.acceptOrder(db, mgr, o.id, { version: o.version, lines: [{ item_id: FF, accepted_quantity: 5 }] });
  assert.equal(bal('INV:1'), 20000);
  assert.equal(bal('COGS_FOOD'), 20000);
  const jl = db.prepare('SELECT branch_id FROM gl_lines WHERE account_id=?').get(acct('COGS_FOOD'));
  assert.equal(jl.branch_id, branch('Jish'), 'food cost is booked to the branch that received it');

  // pay the supplier: VAT goes to input VAT, the payment clears what is owed
  F.setInvoiceMatched(db, acc, r1.id, { matched: true });
  const pr = F.createPaymentRequest(db, acc, { supplier_id: abc, receipt_ids: [r1.id], add_vat: true });
  assert.equal(bal('VAT_INPUT'), pr.vat_h);
  F.approveRequest(db, cfo, pr.id);
  F.markPaid(db, cfo, pr.id, { payment_ref: 'TEST-TRF-1', paid_date: D, paid_from: 'TEST Bank · SA12' });
  assert.equal(bal('AP'), 0, 'supplier paid in full');
  assert.equal(bal('CLEARING'), -pr.total_h, 'paid from a bank the books do not know yet');
  const h = GR.health(db, acc, { month: D.slice(0, 7) });
  assert.equal(h.checks.find((c) => c.key === 'clearing').ok, false);
  // tell the books which account "TEST Bank · SA12" is: the payment moves there by itself
  GL.setMapping(db, acc, { kind: 'PAIDFROM', ref: 'TEST Bank · SA12', value: acct('CASH_HQ') });
  assert.equal(bal('CLEARING'), 0);
  assert.equal(bal('CASH_HQ'), -pr.total_h);
  assert.equal(GR.health(db, acc, { month: D.slice(0, 7) }).checks.find((c) => c.key === 'clearing').ok, true);

  const { bs } = balanced(db, cfo);
  assert.equal(bs.totals.assets_h[0], 20000 + pr.vat_h - pr.total_h, 'stock + VAT to reclaim - cash paid');
  const pl = GR.profitLoss(db, cfo, { from: `${D.slice(0, 7)}-01`, to: D });
  assert.equal(pl.lines.net_profit[0], -22000, 'food cost 200 + price difference 20');
  const byBranch = GR.profitLoss(db, cfo, { from: `${D.slice(0, 7)}-01`, to: D, by: 'branch' });
  assert.ok(byBranch.columns.some((c) => c.label === 'Jish'));
  const cf = GR.cashFlow(db, cfo, { from: `${D.slice(0, 7)}-01`, to: D });
  assert.equal(cf.check_h, 0, 'opening cash + movements = closing cash');
  assert.equal(cf.net_h, -pr.total_h);
  const led = GR.accountLedger(db, acc, { account_id: acct('AP'), from: `${D.slice(0, 7)}-01`, to: D });
  assert.equal(led.closing_h, 0);
  assert.equal(led.rows.length, 3, 'delivery, VAT on the request, payment');
  // the same result twice: nothing is rebuilt when nothing changed
  const again = GL.sync(db, { force: true });
  assert.deepEqual([again.added, again.changed, again.removed], [0, 0, 0]);
  // only accounts, the CFO and the administrator open the books
  assert.throws(() => GR.trialBalance(db, mgr, {}), /Accounts access only/);
  assert.throws(() => GR.balanceSheet(db, jish, {}), /Accounts access only/);
  assert.ok(GR.dashboard(db, user('admin')).kpi);
});

test('books: manual journals — accounts write, the CFO posts or returns, a posted journal is reversed, never deleted', () => {
  const { db, mgr, acc, cfo, acct, bal } = setup();
  const cash = acct('CASH_HQ'), cap = acct('CAPITAL');
  assert.throws(() => GL.createJournal(db, acc, { date: D, memo: 'TEST capital', lines: [{ account_id: cash, debit: '1000' }, { account_id: cap, credit: '900' }] }), /equal/);
  assert.throws(() => GL.createJournal(db, acc, { date: D, memo: 'TEST', lines: [{ account_id: cash, debit: '1000', credit: '1' }, { account_id: cap, credit: '1000' }] }), /either a debit or a credit/);
  assert.throws(() => GL.createJournal(db, mgr, { date: D, memo: 'TEST', lines: [] }), /Only accounts or the CFO/);
  const j = GL.createJournal(db, acc, { date: D, memo: 'TEST capital paid in', lines: [{ account_id: cash, debit: '1000' }, { account_id: cap, credit: '1000' }] });
  assert.match(j.number, /^JV-\d{4}-0001$/);
  assert.equal(j.status, 'PENDING');
  assert.equal(bal('CASH_HQ'), 0, 'not in the books until the CFO posts it');
  assert.ok(db.prepare('SELECT 1 FROM notifications WHERE user_id=? AND link=?').get(cfo.id, `#/journals/${j.id}`), 'the CFO is told');
  assert.throws(() => GL.decideJournal(db, acc, j.id, { approve: true }), /Only the CFO/);
  assert.equal(GL.decideJournal(db, cfo, j.id, { approve: true }).status, 'POSTED');
  assert.equal(bal('CASH_HQ'), 100000);
  assert.throws(() => GL.withdrawJournal(db, acc, j.id), /waiting/);
  const j2 = GL.createJournal(db, acc, { date: D, memo: 'TEST wrong', lines: [{ account_id: cash, debit: '5' }, { account_id: cap, credit: '5' }] });
  assert.throws(() => GL.decideJournal(db, cfo, j2.id, { approve: false }), /why/);
  assert.equal(GL.decideJournal(db, cfo, j2.id, { approve: false, note: 'Wrong account' }).status, 'RETURNED');
  const j3 = GL.createJournal(db, cfo, { date: D, memo: 'TEST CFO own', lines: [{ account_id: cash, debit: '10' }, { account_id: cap, credit: '10' }] });
  assert.equal(j3.status, 'POSTED', "the CFO's own journal is posted at once");
  assert.equal(bal('CASH_HQ'), 101000);
  assert.throws(() => GL.reverseJournal(db, acc, j.id, { date: D, reason: 'x' }), /Only the CFO/);
  assert.throws(() => GL.reverseJournal(db, cfo, j.id, { date: D }), /why/);
  const rv = GL.reverseJournal(db, cfo, j.id, { date: D, reason: 'TEST entered twice' });
  assert.equal(rv.reversal_of, j.id);
  assert.equal(bal('CASH_HQ'), 1000);
  assert.throws(() => GL.reverseJournal(db, cfo, j.id, { date: D, reason: 'again' }), /already reversed/);
  assert.throws(() => db.prepare('DELETE FROM gl_entries WHERE journal_id=?').run(j.id), /journal|never|cannot/i);
  assert.throws(() => db.prepare('DELETE FROM gl_journals WHERE id=?').run(j.id));
  // an opening balance journal is numbered OB
  const ob = GL.createJournal(db, cfo, { kind: 'OPENING', date: D, memo: 'TEST opening cash', lines: [{ account_id: cash, debit: '50' }, { account_id: acct('OPENING'), credit: '50' }] });
  assert.match(ob.number, /^OB-\d{4}-0001$/);
  // a re-sync keeps manual entries as they are
  GL.sync(db, { force: true });
  assert.equal(bal('CASH_HQ'), 6000);
  balanced(db, cfo);
});

test('books: a closed month is frozen; a later change is booked as a correction on an open day', () => {
  const { db, acc, cfo, acct, bal } = setup();
  const { prevMonth } = GL.internal;
  const m1 = prevMonth(prevMonth(D.slice(0, 7)));
  const a = FX.createAsset(db, acc, { name: 'TEST fryer', category: 'KITCHEN', location: 'HEAD_OFFICE', acquired_date: `${m1}-01`, cost: '1200', life_months: 12, funding: 'PAID', paid_account_id: acct('CASH_HQ') });
  assert.match(a.code, /^FA-0001$/);
  const n = FX.schedule(a, FX.lastDueMonth()).length;
  assert.ok(n >= 2, 'at least the two ended months');
  assert.equal(bal('DEPRECIATION'), n * 10000, '100 SAR a month');
  assert.equal(bal('FA:KITCHEN'), 120000);
  F.lockPeriod(db, acc, { month: m1 });
  const frozen = db.prepare('SELECT * FROM gl_entries WHERE source=?').get(`FAD:${m1}`);
  assert.ok(frozen);
  assert.throws(() => db.prepare('DELETE FROM gl_entries WHERE id=?').run(frozen.id), /closed|locked|cannot|never/i);
  assert.throws(() => db.prepare('UPDATE gl_lines SET amount_h=amount_h+1 WHERE entry_id=?').run(frozen.id));
  // the life is shortened: the closed month keeps its 100, the difference is booked on an open day
  FX.updateAsset(db, acc, a.id, { life_months: 6 });
  assert.equal(bal('DEPRECIATION'), n * 20000);
  const rows = db.prepare('SELECT * FROM gl_entries WHERE source=? ORDER BY seq').all(`FAD:${m1}`);
  assert.equal(rows.length, 2);
  assert.equal(rows[0].lhash, frozen.lhash, 'the closed month did not change');
  assert.match(rows[1].memo, /^Correction/);
  assert.equal(S.isLocked(db, rows[1].entry_date), false);
  // sold: cost and depreciation leave the books, the gain or loss is booked
  FX.disposeAsset(db, acc, a.id, { date: D, proceeds: '500', account_id: acct('CASH_HQ'), note: 'TEST sold' });
  assert.equal(bal('FA:KITCHEN'), 0);
  assert.equal(bal('FAD:KITCHEN'), 0);
  const bookValue = 120000 - n * 20000;
  assert.equal(bal('ASSET_GAIN') + bal('ASSET_LOSS'), bookValue - 50000);
  assert.throws(() => FX.cancelAsset(db, acc, a.id, { reason: 'x' }), /Only the CFO/);
  balanced(db, cfo);
});

test('books: petty cash — head office only; accounts top up and record spending, a count books the difference', () => {
  const { db, acc, cfo, user, branch, acct, bal } = setup();
  const jish = user('jish');
  assert.throws(() => PC.saveBox(db, jish, null, { name: 'x' }), /Only accounts/);
  const box = PC.saveBox(db, acc, null, { name: 'TEST HQ box', branch_id: branch('Jish'), float: '500', low: '100' });
  assert.equal(db.prepare('SELECT branch_id FROM pc_boxes WHERE id=?').get(box.id).branch_id, null, 'boxes are never given to a branch');
  PC.addMove(db, acc, { box_id: box.id, kind: 'TOPUP', date: D, amount: '500', account_id: acct('CASH_HQ') });
  assert.throws(() => PC.listBoxes(db, jish), /No access/, 'branches have no petty cash');
  assert.throws(() => PC.addMove(db, jish, { box_id: box.id, kind: 'EXPENSE', date: D, amount: '5', description: 'x' }), /Only accounts/);
  const cat = db.prepare('SELECT id FROM expense_categories WHERE parent_id IS NULL AND active=1 ORDER BY id LIMIT 1').get().id;
  const e = PC.addMove(db, acc, { box_id: box.id, kind: 'EXPENSE', date: D, amount: '115', vat: '15', description: 'TEST cleaning supplies', receipt_no: 'TEST-R1', category_id: cat });
  assert.equal(e.status, 'POSTED', 'accounts post at once');
  assert.equal(bal(`PETTY:${box.id}`), 38500);
  assert.equal(bal('VAT_INPUT'), 1500);
  const vl = db.prepare('SELECT vat_box, base_h FROM gl_lines WHERE account_id=?').get(acct('VAT_INPUT'));
  assert.deepEqual([vl.vat_box, vl.base_h], ['PURCHASES', 10000]);
  // counted 380: 5 SAR short
  PC.addMove(db, acc, { box_id: box.id, kind: 'COUNT', date: D, amount: '380' });
  assert.equal(bal(`PETTY:${box.id}`), 38000);
  assert.equal(bal('CASH_DIFF'), 500);
  assert.equal(PC.listBoxes(db, acc)[0].balance_h, 38000, 'the box screen and the books agree');
  assert.throws(() => PC.cancelMove(db, acc, e.id, { reason: 'x' }), /Only the CFO/);
  PC.cancelMove(db, cfo, e.id, { reason: 'TEST receipt was for another box' });
  assert.equal(bal('VAT_INPUT'), 0);
  balanced(db, cfo);
});

test('books: customers — invoices with VAT, money received set against the oldest, credit notes, aging and statement', () => {
  const { db, acc, cfo, acct, bal } = setup();
  assert.throws(() => AR.saveCustomer(db, acc, null, { name: 'TEST X', vat_number: '123' }), /15 digits/);
  assert.throws(() => AR.saveCustomer(db, cfo, null, { name: 'TEST X' }), /Only accounts/);
  const c = AR.saveCustomer(db, acc, null, { name: 'TEST Catering Client', vat_number: '300000000000003', credit_days: 30 });
  const i1 = AR.createInvoice(db, acc, { customer_id: c.id, date: D, lines: [{ description: 'TEST catering, 50 meals', quantity: 50, unit_price: '20' }] });
  assert.match(i1.number, /^CI-\d{4}-0001$/);
  assert.deepEqual([i1.subtotal_h, i1.vat_h, i1.total_h], [100000, 15000, 115000]);
  assert.equal(i1.due_date, S.addDays(D, 30));
  const i2 = AR.createInvoice(db, acc, { customer_id: c.id, date: D, einvoice_no: 'TEST-EINV-2', lines: [{ description: 'TEST 10 meals', quantity: 10, unit_price: '10' }] });
  assert.throws(() => AR.createInvoice(db, acc, { customer_id: c.id, date: D, einvoice_no: 'TEST-EINV-2', lines: [{ description: 'x', quantity: 1, unit_price: '1' }] }), /already recorded/);
  assert.throws(() => AR.createCredit(db, acc, i2.id, { date: D, lines: [{ description: 'x', quantity: 1, unit_price: '1' }] }), /why/);
  const cn = AR.createCredit(db, acc, i2.id, { date: D, reason: 'TEST two meals returned', lines: [{ description: 'Returned', quantity: 2, unit_price: '10' }] });
  assert.match(cn.number, /^CN-/);
  AR.addReceipt(db, acc, { customer_id: c.id, date: D, amount: '1200', account_id: acct('CASH_HQ'), reference: 'TEST-TRF' });
  assert.equal(AR.getInvoice(db, acc, i1.id).open_h, 0, 'the oldest invoice is paid first');
  assert.equal(AR.getInvoice(db, acc, i2.id).open_h, 11500 - 2300 - 5000);
  const ag = AR.aging(db, acc, {});
  assert.equal(ag.totals.total_h, 4200);
  assert.equal(AR.statement(db, acc, c.id, {}).closing_h, 4200);
  assert.equal(bal('AR'), 4200, 'the books agree with the open invoices');
  assert.equal(bal('VAT_OUTPUT'), -(15000 + 1500 - 300));
  assert.equal(bal('SALES_CATERING'), -(100000 + 10000 - 2000));
  const vo = db.prepare("SELECT SUM(base_h) b FROM gl_lines WHERE account_id=? AND vat_box='SALES'").get(acct('VAT_OUTPUT'));
  assert.equal(vo.b, 100000 + 10000 - 2000, 'the VAT return sees the sales amounts too (credit notes less)');
  assert.throws(() => AR.cancelInvoice(db, acc, i1.id, { reason: 'x' }), /Only the CFO/);
  assert.throws(() => AR.cancelInvoice(db, cfo, i1.id, { reason: 'x' }), /received|credit/i);
  assert.throws(() => db.prepare('DELETE FROM cust_invoices WHERE id=?').run(i1.id), /never deleted/);
  balanced(db, cfo);
});

test('books: VAT return from the books — filed by the CFO, then paid', () => {
  const { db, acc, cfo, acct, bal } = setup();
  const kind = VT.periodKind(db);
  const prev = VT.periodOf(S.addDays(VT.periodOf(D, kind).from, -1), kind);
  if (S.isLocked(db, prev.to)) return;
  const c = AR.saveCustomer(db, acc, null, { name: 'TEST VAT client' });
  AR.createInvoice(db, acc, { customer_id: c.id, date: prev.to, lines: [{ description: 'TEST catering', quantity: 1, unit_price: '1000' }] });
  const box = PC.saveBox(db, acc, null, { name: 'TEST HQ box' });
  PC.addMove(db, acc, { box_id: box.id, kind: 'TOPUP', date: prev.to, amount: '200', account_id: acct('CASH_HQ') });
  const cat = db.prepare('SELECT id FROM expense_categories WHERE parent_id IS NULL AND active=1 ORDER BY id LIMIT 1').get().id;
  PC.addMove(db, acc, { box_id: box.id, kind: 'EXPENSE', date: prev.to, amount: '115', vat: '15', description: 'TEST supplies', category_id: cat });
  const v = VT.vatReturn(db, acc, {});
  assert.deepEqual([v.period.from, v.period.to], [prev.from, prev.to]);
  assert.equal(v.figures.sales_std_base_h, 100000);
  assert.equal(v.figures.output_h, 15000);
  assert.equal(v.figures.input_h, 1500);
  assert.equal(v.figures.net_h, 13500);
  assert.throws(() => VT.fileReturn(db, acc, { from: prev.from, to: prev.to }), /Only the CFO/);
  for (let m = prev.from.slice(0, 7); m <= prev.to.slice(0, 7); m = GL.internal.nextMonth(m)) F.lockPeriod(db, acc, { month: m }); // a period is filed once its months are closed
  const r = VT.fileReturn(db, cfo, { from: prev.from, to: prev.to, reference: 'TEST-ZATCA-1' });
  assert.throws(() => VT.fileReturn(db, cfo, { from: prev.from, to: prev.to }), /already recorded/);
  assert.equal(bal('VAT_OUTPUT'), 0);
  assert.equal(bal('VAT_INPUT'), 0);
  assert.equal(bal('VAT_DUE'), -13500);
  assert.equal(VT.vatReturn(db, acc, { from: prev.from, to: prev.to }).figures.net_h, 13500, 'filing does not change the return');
  VT.payReturn(db, cfo, r.id, { date: D, account_id: acct('CASH_HQ'), reference: 'TEST-SADAD' });
  assert.equal(bal('VAT_DUE'), 0);
  assert.throws(() => VT.cancelReturn(db, cfo, r.id, { reason: 'x' }), /paid/);
  balanced(db, cfo);
});

test('books: budgets by account, the books check, export and who may open what', async () => {
  const { db, acc, cfo, acct } = setup();
  const y = Number(D.slice(0, 4));
  const util = acct('MAINTENANCE');
  assert.throws(() => GR.setBudgets(db, acc, { year: y, rows: [] }), /Only the CFO/);
  assert.throws(() => GR.setBudgets(db, cfo, { year: y, rows: [{ account_id: acct('CASH_HQ'), months: Array(12).fill('1') }] }), /income and expense/);
  const b = GR.setBudgets(db, cfo, { year: y, rows: [{ account_id: util, months: Array(12).fill('1000') }] });
  const row = b.rows.find((r) => r.account_id === util);
  assert.equal(row.budget_total_h, 1200000);
  assert.equal(GR.budgets(db, acc, { year: y }).rows.find((r) => r.account_id === util).budget[0], 100000);
  const h = GR.health(db, acc, {});
  assert.ok(h.checks.length >= 10);
  assert.ok(h.checks.every((c) => typeof c.ok === 'boolean' && c.text));
  const x = GR.exportLines(db, acc, { from: '2000-01-01', to: D });
  assert.ok(Array.isArray(x.accounts) && x.accounts.length > 50);
  assert.ok(db.prepare("SELECT 1 FROM audit_log WHERE action='GL_EXPORTED'").get(), 'exports are logged');

  const { server } = createServer({ dbFile: ':memory:' });
  await new Promise((r) => server.listen(0, r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const login = async (email) => {
    const r = await fetch(base + '/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: '1234' }) });
    assert.equal(r.status, 200);
    return r.headers.get('set-cookie').split(';')[0];
  };
  const call = (c, method, p, body) => fetch(base + p, { method, headers: { cookie: c || '', 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }).then((r) => r.status);
  try {
    const [br, mgr, a, cf, ad] = [await login('jish'), await login('warehouse'), await login('accounts'), await login('cfo'), await login('admin')];
    for (const p of ['/api/gl/balance-sheet', '/api/gl/profit-loss', '/api/gl/trial-balance', '/api/gl/dashboard', '/api/gl/export', '/api/ar/aging', '/api/assets', '/api/vat']) {
      assert.equal(await call(br, 'GET', p), 403, `branch: ${p}`);
      assert.equal(await call(mgr, 'GET', p), 403, `warehouse: ${p}`);
      assert.equal(await call(a, 'GET', p), 200, `accounts: ${p}`);
      assert.equal(await call(cf, 'GET', p), 200, `CFO: ${p}`);
      assert.equal(await call(ad, 'GET', p), 200, `administrator: ${p}`);
    }
    for (const [m, p] of [['GET', '/api/petty/boxes'], ['GET', '/api/petty/moves'], ['POST', '/api/petty/moves'], ['GET', '/api/gl/options']]) assert.equal(await call(br, m, p, m === 'POST' ? {} : undefined), 403, `branches have no petty cash: ${p}`);
    assert.equal(await call(br, 'POST', '/api/gl/journals', { date: D, memo: 'x', lines: [] }), 403);
    assert.equal(await call(ad, 'POST', '/api/gl/journals', { date: D, memo: 'x', lines: [] }), 403, 'the administrator only reads the books');
    assert.equal(await call(a, 'PUT', '/api/gl/budgets', { year: y, rows: [] }), 403);
    assert.equal(await call(a, 'POST', '/api/gl/journals/1/decide', { approve: true }), 403);
    assert.equal(await call(a, 'POST', '/api/vat/returns', {}), 403);
    assert.equal(await call(cf, 'POST', '/api/ar/invoices', {}), 400, 'the CFO may issue an invoice (over the credit limit only the CFO does, audit MO-6)');
    assert.equal(await call(a, 'POST', '/api/gl/refresh'), 200);
    // the lists behind the forms: books roles only (branches have no petty cash, so they need none of it)
    const opts = (c) => fetch(base + '/api/gl/options', { headers: { cookie: c } }).then((r) => r.json());
    const oa = await opts(a), od = await opts(ad);
    assert.ok(oa.accounts.length > 20 && oa.branches.length > 0 && Array.isArray(oa.customers), 'accounts get the full lists');
    assert.ok(od.accounts.length > 20, 'the administrator can read them');
    assert.equal(await call(mgr, 'GET', '/api/gl/options'), 403, 'the warehouse has no books');
  } finally { server.close(); }
});

test('books: daily reminders for payment requests waiting, approved past due, waiting for the owner, reopen and change requests (audit MO-7)', () => {
  const { db, mgr, acc, cfo, admin } = setup();
  const notes = (u) => db.prepare('SELECT title, link FROM notifications WHERE user_id=? ORDER BY id').all(u.id);
  const FF = db.prepare("SELECT id FROM items WHERE item_code='W0001'").get().id;
  F.setItemCosts(db, acc, { effective_from: D, lines: [{ item_id: FF, unit_cost: '40' }] });
  const rec = (no) => { const r = S.supplierReceipt(db, mgr, { supplier_name: 'TEST Remind Co', invoice_no: no, date: D, lines: [{ item_id: FF, quantity: 10, unit_price: '40' }] }); F.setInvoiceMatched(db, acc, r.id, { matched: true }); return r.id; };
  const sup = () => db.prepare("SELECT id FROM suppliers WHERE supplier_name='TEST Remind Co'").get().id;
  const r1 = rec('TEST-R-1'), r2 = rec('TEST-R-2'), r3 = rec('TEST-R-3');
  const waiting = F.createPaymentRequest(db, acc, { supplier_id: sup(), receipt_ids: [r1] });
  db.prepare('UPDATE payment_requests SET created_at=? WHERE id=?').run(new Date(Date.now() - 3 * 864e5).toISOString(), waiting.id);
  const late = F.createPaymentRequest(db, acc, { supplier_id: sup(), receipt_ids: [r2], due_date: S.addDays(D, -2) });
  F.approveRequest(db, cfo, late.id);
  db.prepare("INSERT INTO app_meta (key, value) VALUES ('pay.owner_approval_above_h', '100') ON CONFLICT(key) DO UPDATE SET value=excluded.value").run();
  const big = F.createPaymentRequest(db, acc, { supplier_id: sup(), receipt_ids: [r3] });
  assert.equal(F.approveRequest(db, cfo, big.id).needs_owner, 1);
  // a closed month the accountant asks to reopen
  const pm = GL.internal.prevMonth(D.slice(0, 7));
  F.lockPeriod(db, acc, { month: pm });
  F.askReopen(db, acc, { month: pm, reason: 'TEST a late invoice' });
  const before = { cfo: notes(cfo).length, admin: notes(admin).length };
  GR.reminders(db);
  const cfoNew = notes(cfo).slice(before.cfo), adminNew = notes(admin).slice(before.admin);
  assert.ok(cfoNew.some((n) => n.title === `1 payment request(s) waiting for your approval for more than two days: ${waiting.number}` && n.link === '#/requests'), JSON.stringify(cfoNew));
  assert.ok(cfoNew.some((n) => n.title === `1 approved payment request(s) past their due date and not paid: ${late.number}`));
  assert.ok(cfoNew.some((n) => n.title === `1 request(s) to reopen a month waiting for you: ${pm}` && n.link === '#/periods'));
  assert.ok(adminNew.some((n) => n.title === `1 payment request(s) waiting for your second approval: ${big.number}`));
  assert.ok(!cfoNew.some((n) => n.title.includes('change request')), 'no change requests waiting');
  assert.equal(GR.reminders(db).sent, 0, 'once a day');
});

test('books: an automatic entry that does not balance is set aside and shown in the books check, not a failure of every screen (audit MO-12)', () => {
  const { db, acc, cfo, bal } = setup();
  const GOV = require('../src/gov');
  const orig = GOV.glEntries;
  GOV.glEntries = (ctx) => { orig(ctx); ctx.add({ source: 'TEST:bad', date: D, ref: 'TEST', memo: 'TEST unbalanced', lines: [{ a: ctx.acc('CASH_HQ'), v: 100 }] }); };
  try {
    assert.throws(() => GL.sync(db, { force: true }), /TEST:bad: does not balance/, 'in the tests it still throws');
    process.env.GL_STRICT = '0';
    const s = GL.sync(db, { force: true });
    assert.deepEqual(s.notes.entries_set_aside, [{ source: 'TEST:bad', why: 'does not balance (100)' }]);
    assert.equal(db.prepare("SELECT COUNT(*) n FROM gl_entries WHERE source='TEST:bad'").get().n, 0, 'nothing of it was booked');
    const h = GR.health(db, cfo, {});
    const c = h.checks.find((x) => x.key === 'set_aside');
    assert.equal(c.ok, false);
    assert.match(c.text, /1 automatic entry could not be booked and is set aside: TEST:bad/);
    assert.ok(bal('CASH_HQ') !== undefined, 'the other screens still work');
    balanced(db, acc);
  } finally { GOV.glEntries = orig; delete process.env.GL_STRICT; }
  GL.sync(db, { force: true });
  assert.equal(GR.health(db, cfo, {}).checks.find((x) => x.key === 'set_aside').ok, true);
});
