'use strict';
// Till sales and till closings from LazyWait. All test data is made up and marked TEST.
const test = require('node:test');
const assert = require('node:assert/strict');
const { openDb } = require('../src/db');
const S = require('../src/services');
const GL = require('../src/ledger');
const GR = require('../src/glreports');
const VT = require('../src/vat');
const SL = require('../src/sales');
const { createServer } = require('../src/server');

function setup() {
  const { db } = openDb(':memory:');
  const user = (email) => db.prepare('SELECT * FROM users WHERE email=?').get(email);
  const branch = (name) => db.prepare('SELECT id FROM branches WHERE branch_name=?').get(name).id;
  const acct = (key) => GL.accountFor(db, key);
  const bal = (key, b) => { GL.sync(db); return db.prepare(`SELECT COALESCE(SUM(amount_h),0) s FROM gl_lines WHERE account_id=? ${b ? 'AND branch_id=?' : ''}`).get(...[acct(key), ...(b ? [b] : [])]).s; };
  return { db, acc: user('accounts'), cfo: user('cfo'), admin: user('admin'), branch, acct, bal };
}
// a day in an open month (two days back, so it is an ended business day)
const D = S.addDays(S.today(), -2);
const file = (over = {}) => ({
  format: 'spicymeal.lazywait.v1', currency: 'SAR', from: D, to: D,
  branches: [{ id: 'TEST-LW-JESH', name_en: 'Al Jesh', name_ar: 'الجش' }, { id: 'TEST-LW-NAS', name_en: 'Nasserah' }, { id: 'TEST-LW-SPARE', name_en: '###' }],
  days: [
    { branch_id: 'TEST-LW-JESH', date: D, net_sales: 1000, vat: 150, gross_sales: 1160, discounts: 5, tips: 0, refunds: { count: 1, amount: -15 }, voids: { count: 2, amount: 30 }, order_count: 40 },
    { branch_id: 'TEST-LW-NAS', date: D, net_sales: 200, vat: 30, gross_sales: 230, order_count: 9 },
    { branch_id: 'TEST-LW-SPARE', date: D, net_sales: 1, vat: 0.15, gross_sales: 1.15, order_count: 1 },
  ],
  closings: [
    // Jesh: sold 1160, of which 400 cash (counted 390: 10 short), 100 cards, 600 + 60 other; split by type 300/100 (pro rata)
    { branch_id: 'TEST-LW-JESH', closing_id: 'TEST-C1', terminal_name: 'iPad', opened_at: `${D} 08:00`, closed_at: `${S.addDays(D, 1)} 01:30`, closed_by: 'TEST cashier', opening_cash: 0,
      sales_total: 1100, cash: { system: 400, counted: 390 }, cards: { system: 100, counted: 100 }, other: { system: 600, counted: 600 },
      card_brands: [{ brand: 'Mada', amount: 100 }], other_by_type: [{ name: 'TEST Geidea', amount: 450 }, { name: 'TEST Locate', amount: 150 }], total_difference: -10, difference_reason: 'TEST short' },
    // a closing moved over from the old system: no money, never booked
    { branch_id: 'TEST-LW-NAS', closing_id: 'TEST-C2', business_date: D, sales_total: null, cash: { system: null, counted: null } },
  ],
  ...over,
});

test('lazywait: a file is previewed, then saved; loading it again changes nothing', () => {
  const { db, cfo, branch } = setup();
  const p = SL.importSales(db, cfo, { data: file() });
  assert.equal(p.saved, false);
  assert.deepEqual([p.summary.days, p.summary.closings, p.summary.added, p.summary.problems.length], [3, 2, 5, 0]);
  const jesh = p.branches.find((b) => b.lw_id === 'TEST-LW-JESH');
  assert.equal(jesh.branch_id, branch('Jish'), 'Al Jesh is suggested as Jish');
  assert.equal(p.branches.find((b) => b.lw_id === 'TEST-LW-SPARE').branch_id, null, '### matches nothing');
  assert.equal(db.prepare('SELECT COUNT(*) n FROM lw_days').get().n, 0, 'a preview saves nothing');
  const r = SL.importSales(db, cfo, { data: file(), confirm: true, file_name: 'TEST.json' });
  assert.equal(r.saved, true);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM lw_days').get().n, 3);
  assert.equal(db.prepare("SELECT closed_at FROM lw_closings WHERE closing_id='TEST-C1'").get().closed_at, `${S.addDays(D, 1)} 01:30`);
  assert.equal(db.prepare("SELECT business_date FROM lw_closings WHERE closing_id='TEST-C1'").get().business_date, D, 'closed before 04:00: the day before');
  const again = SL.importSales(db, cfo, { data: file(), confirm: true });
  assert.deepEqual([again.summary.added, again.summary.changed, again.summary.unchanged], [0, 0, 5]);
  const f2 = file(); f2.days[1].net_sales = 210; f2.days[1].gross_sales = 241.5; f2.days[1].vat = 31.5;
  assert.equal(SL.importSales(db, cfo, { data: f2, confirm: true }).summary.changed, 1);
  assert.equal(db.prepare("SELECT net_h FROM lw_days WHERE lw_branch='TEST-LW-NAS'").get().net_h, 21000);
  assert.throws(() => SL.importSales(db, cfo, { data: { format: 'other' } }), /not a LazyWait sales file/);
  const bad = file(); bad.days[0].net_sales = 'abc';
  assert.throws(() => SL.importSales(db, cfo, { data: bad, confirm: true }), /problem/);
  assert.equal(SL.importSales(db, cfo, { data: bad }).summary.problems.length, 1, 'the preview lists the problem');
});

test('lazywait: nothing is booked until the CFO switches it on; then sales, VAT, till cash and shortages are booked', () => {
  const { db, cfo, admin, acc, branch, acct, bal } = setup();
  SL.importSales(db, cfo, { data: file(), confirm: true });
  assert.equal(bal('SALES_FOOD'), 0, 'not booked yet');
  assert.equal(SL.linked(db), false);
  assert.throws(() => SL.saveSettings(db, admin, { book: true, book_from: D }), /Only the CFO/);
  const s = SL.getSettings(db, cfo);
  const geidea = s.tenders.find((t) => t.name === 'TEST Geidea');
  assert.ok(geidea && geidea.kind === 'OTHER');
  const bank = acct('CASH_HQ'); // stands in for the ANB account Geidea pays into
  SL.saveSettings(db, cfo, { tenders: [{ ref: geidea.ref, account_id: bank }], book: true, book_from: D });
  assert.equal(SL.linked(db), true);
  const J = branch('Jish');
  assert.equal(bal('SALES_FOOD', J), -100000);
  assert.equal(bal('VAT_OUTPUT', J), -15000);
  assert.equal(bal('LW_SALES_GAP', J), -1000, 'gross 1160 − net 1000 − VAT 150');
  assert.equal(bal('LW_UNCLOSED', J), 6000, '1160 sold, 1100 closed');
  assert.equal(bal(`TILL:${J}`), 39000, '400 cash taken, 10 short');
  assert.equal(bal('CASH_DIFF', J), 1000);
  assert.equal(bal('LW_CARDS'), 10000);
  assert.equal(bal('CASH_HQ'), 45000, 'Geidea: 600 × 450/600');
  assert.equal(bal('LW_OTHER'), 15000, 'Locate is not mapped: other payments awaiting settlement');
  assert.equal(bal('SALES_FOOD', branch('Nasserah')), -20000);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM gl_entries WHERE source LIKE 'LWC:%'").get().n, 1, 'the closing without money is not booked');
  const spare = db.prepare("SELECT id FROM lw_days WHERE lw_branch='TEST-LW-SPARE'").get().id;
  assert.ok(!db.prepare('SELECT 1 FROM gl_entries WHERE source=?').get(`LWD:${spare}`), 'an unmatched branch is not booked');
  // the spare licence is set aside; the statements and the VAT return now include sales
  SL.saveBranches(db, admin, { rows: [{ lw_id: 'TEST-LW-SPARE', ignored: true }] });
  assert.equal(SL.overview(db, cfo, { from: D, to: D }).warnings.filter((w) => w.kind === 'UNMATCHED').length, 0);
  const pl = GR.profitLoss(db, acc, { from: D, to: D });
  assert.equal(pl.sales_link, true);
  const v = VT.vatReturn(db, acc, { from: D, to: D });
  assert.equal(v.figures.sales_std_vat_h, 15000 + 3000);
  assert.equal(v.figures.sales_std_base_h, 100000 + 20000);
  const tb = GR.trialBalance(db, acc, { from: '2000-01-01', to: S.today() });
  assert.equal(tb.balanced, true);
  // switched off again: the entries go
  SL.saveSettings(db, cfo, { book: false });
  assert.equal(bal('SALES_FOOD'), 0);
});

test('lazywait: matching branches, the overview, closings and the books check', () => {
  const { db, cfo, admin, branch } = setup();
  SL.importSales(db, admin, { data: file(), confirm: true });
  assert.throws(() => SL.saveBranches(db, admin, { rows: [{ lw_id: 'TEST-LW-NAS', branch_id: branch('Jish') }] }), /same branch/);
  SL.saveBranches(db, admin, { rows: [{ lw_id: 'TEST-LW-SPARE', branch_id: branch('Alsaif') }] });
  assert.equal(db.prepare("SELECT branch_id FROM lw_branches WHERE lw_id='TEST-LW-SPARE'").get().branch_id, branch('Alsaif'));
  const o = SL.overview(db, cfo, { from: D, to: D });
  assert.equal(o.rows.length, 3);
  assert.equal(o.totals.gross_h, 116000 + 23000 + 115);
  const c = SL.listClosings(db, admin, { from: D, to: D, short: '1' });
  assert.equal(c.rows.length, 1);
  assert.equal(c.totals.short_h, -1000);
  SL.saveSettings(db, cfo, { book: true, book_from: D });
  const missing = () => SL.missingDays(db).map((m) => `${m.date} ${m.branch_name}`).sort();
  const D1 = S.addDays(D, 1); // yesterday: not in yet for any branch
  assert.deepEqual(missing(), [`${D1} Alsaif`, `${D1} Jish`, `${D1} Nasserah`]);
  const later = file({ days: [{ branch_id: 'TEST-LW-JESH', date: D1, net_sales: 10, vat: 1.5, gross_sales: 11.5 }], closings: [] });
  SL.importSales(db, cfo, { data: later, confirm: true });
  assert.deepEqual(missing(), [`${D1} Alsaif`, `${D1} Nasserah`]);
  // a branch that went live later is not missing the days before
  const late = file({ branches: [{ id: 'TEST-LW-LATE', name_en: 'Safwa' }], days: [{ branch_id: 'TEST-LW-LATE', date: D1, net_sales: 1, vat: 0.15, gross_sales: 1.15 }], closings: [] });
  SL.importSales(db, cfo, { data: late, confirm: true });
  assert.ok(!missing().some((m) => m.endsWith('Safwa')));
  assert.ok(GR.health(db, cfo, { month: D1.slice(0, 7) }).checks.some((c) => c.key === 'till_sales' && !c.ok));
  assert.equal(SL.internal.closedDay('2026-12-18 03:59'), '2026-12-17');
  assert.equal(SL.internal.closedDay('2026-12-18 04:00'), '2026-12-18');
  assert.deepEqual(SL.internal.splitOver(1001, [{ name: 'a', amount_h: 1 }, { name: 'b', amount_h: 1 }]).map((x) => x.v), [501, 500]);
});

test('lazywait: accounts, the CFO and the administrator read; only the CFO and the administrator keep; the push needs its key', async () => {
  const { server, db } = createServer({ dbFile: ':memory:' });
  await new Promise((r) => server.listen(0, r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const login = async (email) => {
    const r = await fetch(base + '/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: '1234' }) });
    assert.equal(r.status, 200);
    return r.headers.get('set-cookie').split(';')[0];
  };
  const call = (c, method, p, body, headers = {}) => fetch(base + p, { method, headers: { cookie: c || '', 'Content-Type': 'application/json', ...headers }, body: body ? JSON.stringify(body) : undefined });
  try {
    const [br, a, cf, ad] = [await login('jish'), await login('accounts'), await login('cfo'), await login('admin')];
    for (const p of ['/api/lazywait', '/api/lazywait/report', '/api/lazywait/items', '/api/lazywait/settings', '/api/lazywait/imports', '/api/lazywait/automatic']) {
      assert.equal((await call(br, 'GET', p)).status, 403, `branch: ${p}`);
      assert.equal((await call(a, 'GET', p)).status, 200, `accounts read the till sales (27 Dec 2026): ${p}`);
      assert.equal((await call(cf, 'GET', p)).status, 200, `CFO: ${p}`);
      assert.equal((await call(ad, 'GET', p)).status, 200, `administrator: ${p}`);
    }
    for (const p of ['/api/lazywait/closings', '/api/lazywait/cashiers']) {
      assert.equal((await call(br, 'GET', p)).status, 403, `branch: ${p}`);
      assert.equal((await call(a, 'GET', p)).status, 200, `accounts review the closings: ${p}`);
    }
    assert.equal((await call(a, 'PUT', '/api/lazywait/groups', { pay: {} })).status, 403, 'accounts cannot match payment types');
    assert.equal((await call(a, 'POST', '/api/lazywait/import', { data: file() })).status, 403, 'accounts cannot bring in a file');
    assert.equal((await call(a, 'PUT', '/api/lazywait/branches', { rows: [] })).status, 403, 'accounts cannot match branches');
    assert.equal((await call(a, 'POST', '/api/lazywait/push-key')).status, 403, 'accounts cannot make a push key');
    assert.equal((await call(a, 'PUT', '/api/lazywait/settings', { book: true, book_from: D })).status, 403, 'accounts cannot switch booking on');
    assert.equal((await call(a, 'GET', '/api/si/overview?preset=p_7')).status, 200, 'accounts read Sales Intelligence (27 Dec 2026)');
    assert.equal((await call(br, 'GET', '/api/si/overview?preset=p_7')).status, 403, 'a branch does not');
    assert.equal((await call(a, 'PUT', '/api/si/branches/TB9/cutoff', { cutoff_hour: 4 })).status, 403, 'accounts do not change the business day');
    assert.equal((await call(a, 'POST', '/api/si/sync', {})).status, 403, 'accounts do not start a sync');
    assert.equal((await call(ad, 'POST', '/api/lazywait/import', { data: file() })).status, 200);
    assert.equal((await call(ad, 'PUT', '/api/lazywait/settings', { book: true, book_from: D })).status, 403, 'the administrator cannot switch booking on');
    assert.equal((await call(null, 'POST', '/api/lazywait/push', file())).status, 401);
    const { key } = await (await call(cf, 'POST', '/api/lazywait/push-key')).json();
    assert.equal((await call(null, 'POST', '/api/lazywait/push', file(), { authorization: 'Bearer wrong-key-wrong-key-wrong' })).status, 401);
    const r = await call(null, 'POST', '/api/lazywait/push', file(), { authorization: `Bearer ${key}` });
    assert.equal(r.status, 200);
    assert.equal(db.prepare("SELECT source FROM lw_imports ORDER BY id DESC LIMIT 1").get().source, 'PUSH');
  } finally { server.close(); }
});

test('lazywait: payments, sources and order types per day; the branch report adds them up by group', () => {
  const { db, cfo, admin, acc } = setup();
  const f = file();
  f.days[0].payments = [{ method: 'CASH', kind: 'cash', amount: 300, orders: 10 }, { method: 'جهاز جيديا', kind: 'other', amount: 500, orders: 20 },
    { method: 'Gedia POS', kind: 'other', amount: 60, orders: 2 }, { method: 'Locate', kind: 'other', amount: 300, orders: 8 }];
  f.days[0].sources = [{ source: 'LAZYWAITPOS', orders: 30, gross_sales: 860, net_sales: 750 }, { source: 'Locate', orders: 10, gross_sales: 300, net_sales: 250 }];
  f.days[0].order_types = [{ order_type: 'pickup', orders: 25, gross_sales: 700, net_sales: 610 }, { order_type: 'delivery', orders: 15, gross_sales: 460, net_sales: 390 }];
  f.days[1].payments = [{ method: 'CASH', kind: 'cash', amount: 230, orders: 9 }];
  SL.importSales(db, cfo, { data: f, confirm: true });
  // the same days again without the detail: the detail is kept, nothing counts as changed
  const again = SL.importSales(db, cfo, { data: file(), confirm: true });
  assert.equal(again.summary.changed, 0);
  assert.ok(db.prepare("SELECT payments FROM lw_days WHERE lw_branch='TEST-LW-JESH'").get().payments, 'the detail is kept');
  const r = SL.report(db, cfo, { from: D, to: D });
  assert.equal(r.totals.pay.Cash.amount_h, 53000);
  assert.equal(r.totals.pay.Geidea.amount_h, 56000, 'جهاز جيديا and Gedia POS are both Geidea');
  assert.equal(r.totals.pay.Locate.amount_h, 30000);
  assert.equal(r.totals.type.Delivery.amount_h, 46000);
  assert.equal(r.totals.source['Locate app'].orders, 10);
  assert.equal(r.columns.pay[0], 'Geidea', 'the biggest first');
  assert.equal(r.branches.find((b) => b.lw_branch === 'TEST-LW-SPARE').detail_days, 0);
  assert.equal(r.totals.detail_days, 2);
  // the administrator moves "Gedia POS" to a group of its own; an empty group puts it back
  SL.saveGroups(db, admin, { pay: { 'Gedia POS': 'TEST Geidea 2' } });
  assert.equal(SL.report(db, cfo, { from: D, to: D }).totals.pay['TEST Geidea 2'].amount_h, 6000);
  const g = SL.saveGroups(db, cfo, { pay: { 'Gedia POS': '' } });
  assert.equal(g.pay.find((x) => x.name === 'Gedia POS').group, 'Geidea');
  assert.ok(SL.report(db, acc, { from: D, to: D }).branches, 'accounts read the branch report (27 Dec 2026)');
  assert.throws(() => SL.report(db, { role: 'BRANCH' }, {}), /Only the accountants, the CFO/);
  assert.throws(() => SL.saveGroups(db, acc, { pay: {} }), /Only the CFO/);
});

test('lazywait: accountants review each closing and send careless ones to HR; the cashier view shows who is often short', () => {
  const { db, cfo, acc } = setup();
  const f = file();
  const close = (id, counted, by, day = D) => ({ branch_id: 'TEST-LW-NAS', closing_id: id, business_date: day, closed_by: by, sales_total: 100, cash: { system: 100, counted }, cards: { system: 0 }, other: { system: 0 } });
  f.closings.push(close('TEST-C3', 80, 'TEST careless'), close('TEST-C4', 85, 'TEST careless', S.addDays(D, -1)), close('TEST-C5', 100, 'TEST careful'), close('TEST-C6', 100, 'TEST careful', S.addDays(D, -1)));
  SL.importSales(db, cfo, { data: f, confirm: true });
  const c = SL.cashiers(db, acc, { from: S.addDays(D, -1), to: D });
  const careless = c.rows.find((r) => r.cashier === 'TEST careless'), careful = c.rows.find((r) => r.cashier === 'TEST careful');
  assert.deepEqual([careless.closings, careless.short_n, careless.short_h, careless.worst_h, careless.big_short_n, careless.watch], [2, 2, -3500, -2000, 2, true]);
  assert.equal(careful.watch, false);
  assert.equal(c.rows[0].cashier, 'TEST careless', 'the most short first');
  assert.equal(SL.listClosings(db, acc, { from: D, to: D, review: 'todo' }).rows.length, 3, 'the moved-over closing with no amounts needs no review');
  assert.throws(() => SL.reviewClosing(db, acc, { closing_id: 'TEST-C3', status: 'HR' }), /Say why/);
  SL.reviewClosing(db, acc, { closing_id: 'TEST-C3', status: 'HR', note: 'TEST short twice this week' });
  SL.reviewClosing(db, acc, { closing_id: 'TEST-C5', status: 'OK' });
  const hr = SL.listClosings(db, cfo, { from: D, to: D, review: 'HR' });
  assert.deepEqual(hr.rows.map((r) => [r.closing_id, r.review_note]), [['TEST-C3', 'TEST short twice this week']]);
  assert.equal(SL.listClosings(db, cfo, { from: D, to: D, cashier: 'TEST careless' }).rows.length, 1);
  assert.equal(SL.cashiers(db, cfo, { from: D, to: D }).rows.find((r) => r.cashier === 'TEST careless').hr_n, 1);
  SL.reviewClosing(db, acc, { closing_id: 'TEST-C5', status: null });
  assert.equal(SL.listClosings(db, cfo, { from: D, to: D, review: 'OK' }).rows.length, 0, 'a review can be taken back');
  // once HR has acted, the review is fixed
  db.prepare("UPDATE lw_closing_reviews SET hr_action='TEST warning', hr_at=? WHERE closing_id='TEST-C3'").run(S.now());
  assert.throws(() => SL.reviewClosing(db, acc, { closing_id: 'TEST-C3', status: 'OK' }), /HR has already acted/);
});

test('lazywait: menu items — what sells, its share, the change against the period before, and each branch’s best seller', () => {
  const { db, cfo, acc } = setup();
  const P = S.addDays(D, -1);
  const f = file();
  f.days.push({ branch_id: 'TEST-LW-JESH', date: P, net_sales: 300, vat: 45, gross_sales: 345, order_count: 5, items: [{ name: 'TEST Coral', units: 10, net_sales: 200 }, { name: 'TEST Fries', units: 20, net_sales: 100 }] });
  f.days[0].items = [{ name: 'TEST Coral', units: 30, net_sales: 600 }, { name: 'TEST Fries', units: 10, net_sales: 50 }, { name: 'TEST Slices', units: 5, net_sales: 150, refunded_units: 1 }];
  f.days[1].items = [{ name: 'TEST Slices', units: 4, net_sales: 120 }, { name: 'TEST Coral', units: 2, net_sales: 40 }];
  SL.importSales(db, cfo, { data: f, confirm: true });
  const r = SL.items(db, cfo, { from: D, to: D });
  assert.deepEqual(r.items.map((x) => [x.name, x.units, x.net_h, x.branches]), [['TEST Coral', 32, 64000, 2], ['TEST Slices', 9, 27000, 2], ['TEST Fries', 10, 5000, 1]]);
  assert.equal(r.items[0].avg_h, 2000);
  assert.equal(r.items[0].change, 64000 / 20000 - 1, 'against the day before');
  assert.equal(r.items[1].change, null, 'not sold the day before');
  assert.equal(r.items[1].refunded, 1);
  assert.equal(r.totals.items_for_80, 2);
  assert.equal(r.branches.find((b) => b.lw_branch === 'TEST-LW-NAS').top[0].name, 'TEST Slices');
  assert.equal(r.totals.days_with, 2);
  assert.equal(SL.items(db, cfo, { from: D, to: D, branch: 'TEST-LW-NAS' }).items.length, 2);
  assert.equal(SL.items(db, acc, { from: D, to: D, branch: 'TEST-LW-NAS' }).items.length, 2, 'accounts read the menu items (27 Dec 2026)');
  assert.throws(() => SL.items(db, { role: 'BRANCH' }, {}), /Only the accountants, the CFO/);
});
