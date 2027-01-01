'use strict';
// Till Sales read over the LazyWait connection (lwdays.js), against a made-up LazyWait (all data marked TEST).
const test = require('node:test');
const assert = require('node:assert/strict');
const { openDb } = require('../src/db');
const LW = require('../src/lwsource');
const LD = require('../src/lwdays');
const SL = require('../src/sales');
const { createServer } = require('../src/server');

const DAY = '2026-12-10';
const NOW = Date.parse('2026-12-11T03:00:00Z');   // 06:00 Riyadh, the morning after
const env = { LW_DAYS_FROM: DAY };
const NO_WAIT = async () => {};
const zero = { system: 0, counted: 0, difference: 0 };

// LazyWait's answers in the shapes seen on 23 Dec 2026
function fake({ fail = {}, over = {} } = {}) {
  const calls = [];
  const sales = { 'TEST-B1': { net_sales: 100, vat: 15, gross_sales: 120, order_count: 5 }, 'TEST-B2': { net_sales: 40, vat: 6, gross_sales: 46, order_count: 2 } };
  const source = LW.readOnly({ async call(tool, a) {
    calls.push(`${tool}|${a.branch_id || ''}|${a.from || a.date || ''}`);
    if (fail[a.branch_id || tool]) throw Object.assign(new Error('TEST down'), { code: fail[a.branch_id || tool] });
    const s = sales[a.branch_id];
    if (tool === 'list_branches') return { branches: [{ branch_id: 'TEST-B1', name_en: 'Al Jesh', name_ar: 'الجش', is_active: true }, { branch_id: 'TEST-B2', name_en: 'Nasserah', is_active: true },
      { branch_id: 'TEST-SPARE', name_en: '###', is_active: true }, { branch_id: 'TEST-SHUT', name_en: 'TEST Shut', is_active: false }] };
    if (tool === 'get_sales_summary') return { discounts: s ? 3 : 0, tips: 0, refunds: { count: 1, amount: -5 }, voids: { count: 1, amount: 14 }, daily: s ? [{ date: a.from, ...s }] : [] };
    if (tool === 'get_payment_mix') return { complete: true, by_method: [{ kind: 'cash', method: 'CASH', amount: s.gross_sales - 10, orders: 1 }, { kind: 'other', method: 'Locate', amount: a.branch_id === 'TEST-B2' ? 9 : 10, orders: 1 }] };
    if (tool === 'get_channel_sales') return { complete: true, by_source: [{ source: 'LAZYWAITPOS', orders: s.order_count, gross_sales: s.gross_sales, net_sales: s.net_sales }], by_order_type: [{ order_type: 'pickup', orders: s.order_count, gross_sales: s.gross_sales, net_sales: s.net_sales }] };
    if (tool === 'get_top_items') return { items: [{ rank: 1, name: 'TEST Coral', units: 4, net_sales: 30, refunded_units: 0 }] };
    if (tool === 'get_daily_closing_report') return { business_date: a.date, degraded_sections: ['drawer_openings', ...(over.degraded || [])], branches: a.branch_id !== 'TEST-B1' ? [] : [{ branch_id: 'TEST-B1', closings: [
      { closing_id: `TEST-C-${a.date}`, terminal_name: 'iPad', opened_at: `${a.date} 11:00`, closed_at: `${a.date} 23:50`, opened_by: 'TEST cashier', closed_by: 'TEST cashier', opening_cash: 0, sales_total: 120,
        cash: { system: 110, counted: 105, difference: -5 }, cards: zero, other: { system: 10, counted: 10, difference: 0 }, card_brands: [{ brand: 'Visa', amount: 0 }], other_by_type: [{ name: 'Locate', amount: 10 }, { name: 'Coupons', amount: 0 }],
        cash_added: 0, cash_removed: 0, cash_end: 0, total_difference: -5, difference_reason: null },
      { closing_id: `TEST-EMPTY-${a.date}`, sales_total: 0, cash: zero, cards: zero, other: zero, card_brands: [], other_by_type: [], total_difference: 0 }] }] };
    throw new Error(`unexpected ${tool}`);
  } });
  return { source, calls, sales };
}
const run = async (db, source, opts = {}) => { let r, last = null; for (let i = 0; i < 20 && (r = await LD.tick(db, source, { nowMs: NOW, env, sleep: NO_WAIT, ...opts })); i++) last = r; return last; };
const n = (db, sql, ...a) => db.prepare(sql).get(...a).n;

test('till sales: the day before is read from LazyWait by itself, as a file would bring it in', async () => {
  const { db } = openDb(':memory:');
  const { source } = fake();
  assert.equal((await run(db, source)).saved, true);
  const d = db.prepare("SELECT * FROM lw_days WHERE lw_branch='TEST-B1'").get();
  assert.deepEqual([d.business_date, d.net_h, d.vat_h, d.gross_h, d.discounts_h, d.void_count, d.order_count], [DAY, 10000, 1500, 12000, 300, 1, 5]);
  assert.equal(JSON.parse(d.payments).length, 2);
  assert.equal(JSON.parse(d.items)[0].name, 'TEST Coral');
  assert.equal(db.prepare("SELECT payments FROM lw_days WHERE lw_branch='TEST-B2'").get().payments, null, 'a split that does not add up to the day is not kept');
  assert.equal(n(db, 'SELECT COUNT(*) n FROM lw_days'), 2, 'the spare licence sold nothing, the closed branch is not read');
  const c = db.prepare('SELECT * FROM lw_closings').all();
  assert.equal(c.length, 1, 'a till closed without a sale is left out');
  assert.deepEqual([c[0].business_date, c[0].cash_counted_h, JSON.parse(c[0].tenders).length], [DAY, 10500, 1]);
  const imp = db.prepare('SELECT * FROM lw_imports').all();
  assert.deepEqual([imp.length, imp[0].source, imp[0].imported_by], [1, 'PUSH', null]);
  assert.equal(LD.due(db, NOW, env), false, 'nothing left to read');
  const cfo = db.prepare("SELECT * FROM users WHERE role='CFO'").get();
  assert.equal(SL.overview(db, cfo, { from: DAY, to: DAY }).totals.gross_h, 16600);
});

test('till sales: a day is ready from 05:30, is read once more the next morning, and history is read newest first', async () => {
  assert.equal(LD.lastDay(Date.parse('2026-12-11T02:29:00Z')), '2026-12-09');
  assert.equal(LD.lastDay(Date.parse('2026-12-11T02:30:00Z')), DAY);
  const { db } = openDb(':memory:');
  assert.equal(LD.nextDay(db, {}, NOW, {}), DAY);
  assert.equal(LD.nextDay(db, { [DAY]: { at: new Date(NOW).toISOString(), last: DAY } }, NOW, {}), '2026-12-09', 'then back to the first of the month');
  const f = fake();
  await run(db, f.source);
  f.sales['TEST-B1'].gross_sales = 130; f.sales['TEST-B1'].net_sales = 110;
  await run(db, f.source, { nowMs: NOW + 864e5 });
  const d = db.prepare("SELECT gross_h FROM lw_days WHERE lw_branch='TEST-B1' AND business_date=?").get(DAY);
  assert.equal(d.gross_h, 13000, 'the correction came in');
  assert.equal(n(db, "SELECT COUNT(*) n FROM lw_days WHERE lw_branch='TEST-B1'"), 2, 'replaced, not counted twice');
  assert.equal(LD.due(db, NOW + 864e5, env), false);
});

test('till sales: the reading stops at the deadline and goes on from there on the next call', async () => {
  const { db } = openDb(':memory:');
  const { source, calls } = fake();
  const first = await LD.tick(db, source, { nowMs: NOW, env, sleep: NO_WAIT, deadline: 0 });
  assert.deepEqual(first, { date: DAY, saved: false });
  assert.equal(n(db, 'SELECT COUNT(*) n FROM lw_days'), 0, 'nothing half saved');
  assert.equal(LD.status(db).reading, DAY);
  assert.equal((await run(db, source, { deadline: 0 })).saved, true);
  assert.equal(new Set(calls).size, calls.length, 'nothing was read twice');
});

test('till sales: a branch that cannot be read does not hold back the others and is read again later', async () => {
  const { db } = openDb(':memory:');
  assert.deepEqual((await run(db, fake({ fail: { 'TEST-B2': 'LW_HTTP' } }).source)).failed, ['TEST-B2']);
  assert.equal(n(db, 'SELECT COUNT(*) n FROM lw_days'), 1);
  assert.deepEqual(LD.status(db).missing, [{ date: DAY, branches: ['Nasserah'] }]);
  assert.equal(LD.due(db, NOW + 60e3, env), false);
  await run(db, fake().source, { nowMs: NOW + 3600e3 });
  assert.equal(n(db, 'SELECT COUNT(*) n FROM lw_days'), 2);
  assert.deepEqual(LD.status(db).missing, []);
  // closings LazyWait could not give are not taken for "no closings"
  const { db: db2 } = openDb(':memory:');
  await assert.rejects(run(db2, fake({ over: { degraded: ['closings'] } }).source), /any branch/);
  assert.equal(n(db2, 'SELECT COUNT(*) n FROM lw_days'), 0);
});

test('till sales: when LazyWait cannot be reached the screen says so, and it is tried again after 15 minutes', async () => {
  const { db } = openDb(':memory:');
  await assert.rejects(LD.tick(db, fake({ fail: { list_branches: 'LW_AUTH' } }).source, { nowMs: NOW, env, sleep: NO_WAIT }), /TEST down/);
  assert.equal(LD.status(db).error.message, 'TEST down');
  assert.equal(LD.due(db, NOW + 60e3, env), false);
  assert.equal(LD.due(db, NOW + 15 * 60e3, env), true);
  await run(db, fake().source, { nowMs: NOW + 15 * 60e3 });
  assert.equal(LD.status(db).error, null);
});

test('till sales: a day that fails as a whole does not block the older days, and is tried again an hour later', async () => {
  const { db } = openDb(':memory:');
  const f = fake();
  let bad = true;
  const source = { ...f.source, salesSummary: async (from, to, b) => { const r = await f.source.salesSummary(from, to, b); if (bad && from === DAY && r.daily[0]) r.daily[0].net_sales = 'TEST not money'; return r; } };
  const env7 = { LW_DAYS_FROM: '2026-12-07' };
  const pass = async (nowMs) => { while (LD.due(db, nowMs, env7)) await LD.tick(db, source, { nowMs, env: env7, sleep: NO_WAIT }).catch(() => {}); };
  await pass(NOW);
  await pass(NOW + 16 * 60e3);
  const got = () => db.prepare('SELECT DISTINCT business_date d FROM lw_days ORDER BY d').all().map((r) => r.d);
  assert.deepEqual(got(), ['2026-12-07', '2026-12-08', '2026-12-09']);
  assert.equal(LD.status(db).missing[0].date, DAY);
  assert.match(LD.status(db).missing[0].error, /not an amount/);
  bad = false;
  await pass(NOW + 3600e3);
  assert.deepEqual(got(), ['2026-12-07', '2026-12-08', '2026-12-09', DAY]);
  assert.deepEqual(LD.status(db).missing, []);
});

test('till sales: how the automatic reading is going is for accounts, the CFO and the administrator', async () => {
  const { server, db } = createServer({ dbFile: ':memory:', timers: false });
  await new Promise((r) => server.listen(0, r));
  try {
    const url = `http://localhost:${server.address().port}/api/lazywait/automatic`;
    assert.equal((await fetch(url)).status, 401);
    const as = async (role) => {
      const token = require('node:crypto').randomBytes(32).toString('hex'), u = db.prepare('SELECT id FROM users WHERE role=?').get(role);
      db.prepare('UPDATE users SET must_change_password=0 WHERE id=?').run(u.id);
      db.prepare('INSERT INTO sessions (token, user_id, expires_at) VALUES (?,?,?)').run(require('node:crypto').createHash('sha256').update(token).digest('hex'), u.id, new Date(Date.now() + 3600e3).toISOString());
      return fetch(url, { headers: { Authorization: `Bearer ${token}` } });
    };
    assert.equal((await as('BRANCH')).status, 403);
    assert.equal((await as('ACCOUNTANT')).status, 200, 'accountants read the till sales (27 Dec 2026)');
    const r = await as('CFO');
    assert.equal(r.status, 200);
    assert.deepEqual(await r.json(), { connected: false, last_day: null, last_at: null, reading: null, missing: [], error: null });
  } finally { server.close(); }
});
