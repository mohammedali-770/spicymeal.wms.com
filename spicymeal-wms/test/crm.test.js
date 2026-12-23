'use strict';
// Customer insights end to end on synthetic data: collect, reconcile, profiles, campaign, level file, send, measure.
// Every number here is made up. No LazyWait is contacted: a fake transport plays LazyWait.
const test = require('node:test');
const assert = require('node:assert/strict');
const zlib = require('node:zlib');
const { openDb } = require('../src/db');
const C = require('../src/crmcore');
const LWSRC = require('../src/lwsource');
const LWS = require('../src/lwsync');
const CC = require('../src/crmdata');
const CP = require('../src/crmprofiles');
const CM = require('../src/crmcampaigns');
const CV = require('../src/crmview');

process.env.CUSTOMER_KEY_SECRET = 'TEST-secret-not-real';
process.env.CRM_PHONE_ENC_KEY = 'cd'.repeat(32);
const keys = C.keysFromEnv();
LWS.onPhone(CC.phoneHook(keys));   // what the server does at start when the keys are set
const TODAY = '2026-12-01';
const day = (n) => C.addDays(TODAY, n);
const B1 = 'TESTBRANCH1', B2 = 'TESTBRANCH2';
const MENU = [{ menu_item_id: 'TM1', name: 'TEST Meal', name_ar: 'وجبة تجربة', names: { en: 'TEST Meal', ar: 'وجبة تجربة' }, category: 'Meals', category_id: 'TC1' },
  { menu_item_id: 'TD1', name: 'TEST Drink', names: { en: 'TEST Drink' }, category: 'Drinks', category_id: 'TC2' }];
const custPhone = (i) => `05${String(72345678 + i * 1371).padStart(8, '0')}`;   // synthetic 05xxxxxxxx numbers
const SHARED = '0598765401';

function fakeLazyWait() {
  const orders = [];   // full orders as get_order would give them
  let seq = 0;
  const add = (d, branch, phone, { total = 46, status = 'paid', type = 'pickup', pay = 'Mada', item = 'TM1' } = {}) => {
    const vat = Math.round((total - total / 1.15) * 100) / 100;
    orders.push({ order_ref: `TESTREF${++seq}`, order_number: `A${seq}`, date: `${C.addDays(d, -1)}T22:00:00.000Z`, branch_id: branch,
      status, order_type: type, source: 'LAZYWAITPOS', total, subtotal: Math.round((total - vat) * 100) / 100, vat, discount: 0, tip: 0,
      customer_name: 'TEST NAME', customer_phone: phone, cashier: 'TEST CASHIER', items: [{ menu_item_id: item, quantity: 1, unit_price: total - vat, total: total - vat, is_refunded: false, note: 'TEST note' }],
      payments: [{ method: pay, amount: total, is_cash: false }], _day: d });
  };
  const calls = [];
  const transport = { async call(tool, a) {
    calls.push(tool);
    if (tool === 'list_branches') return { branches: [{ branch_id: B1, name: 'TEST One' }, { branch_id: B2, name: 'TEST Two' }] };
    if (tool === 'search_menu_items') return { items: MENU, has_more: false };
    if (tool === 'list_orders') {
      const all = orders.filter((o) => o._day >= a.from && o._day <= a.to && (!a.branch_id || o.branch_id === a.branch_id));
      const start = Number(a.cursor || 0);
      const page = all.slice(start, start + a.limit).map(({ customer_phone, cashier, items, payments, _day, ...o }) => o);
      return { orders: page, next_cursor: start + a.limit < all.length ? String(start + a.limit) : null };
    }
    if (tool === 'get_order') { const { _day, ...o } = orders.find((x) => x.order_ref === a.order_ref); return o; }
    if (tool === 'get_sales_summary') {
      const daily = [];
      for (let d = a.from; d <= a.to; d = C.addDays(d, 1)) {
        const paid = orders.filter((o) => o._day === d && o.branch_id === a.branch_id && o.status === 'paid');
        const gross = Math.round(paid.reduce((s, o) => s + o.total, 0) * 100) / 100;
        const vat = Math.round(paid.reduce((s, o) => s + o.vat, 0) * 100) / 100;
        daily.push({ date: d, order_count: paid.length, gross_sales: gross, vat });
      }
      return { daily };
    }
    throw new Error('unexpected tool ' + tool);
  } };
  return { orders, add, calls, src: LWSRC.readOnly(transport) };
}

/** One night of the shared sync up to `today` (yesterday is the last full day), then the Customer insights after-night step. */
async function night(db, src, from, today) {
  const sleep = async () => {};
  const nowMs = Date.parse(`${today}T06:00:00+03:00`);
  await LWS.listPass(db, src, from, C.addDays(today, -1), { kind: 'BACKFILL', nowMs, sleep });
  const r = await LWS.detailPass(db, src, { limit: 1e6, detailFrom: from, nowMs, sleep });
  await LWS.reconcile(db, src, from, C.addDays(today, -1), { nowMs, sleep });
  await LWS.syncMenu(db, src, { nowMs });
  return r;
}

function setup() {
  const { db } = openDb(':memory:');
  const user = (role) => db.prepare('SELECT * FROM users WHERE role=? LIMIT 1').get(role);
  db.prepare("INSERT INTO users (name, email, password_hash, role) VALUES ('TEST Marketing','mkt','x','MARKETING')").run();
  CC.setSetting(db, 'history_from', day(-100));
  return { db, admin: user('ADMIN'), cfo: user('CFO'), mkt: user('MARKETING'), acc: user('ACCOUNTANT') };
}

function unzipSheet(buf) {
  // stored (uncompressed) zip from public/xlsx.js: find the sheet entry by name
  const s = buf.toString('latin1');
  const i = s.indexOf('xl/worksheets/sheet1.xml');
  const start = i + 'xl/worksheets/sheet1.xml'.length;
  const end = s.indexOf('</worksheet>', start) + '</worksheet>'.length;
  void zlib;
  return Buffer.from(s.slice(start, end), 'latin1').toString('utf8');
}

test('Customer insights\' own LazyWait source reads campaign records only', async () => {
  const SRC = require('../src/crmsource');
  const src = SRC.readOnly({ call: async () => ({}) });
  await assert.rejects(src.call('list_orders', {}), /read-only list/);
  await assert.rejects(src.call('create_discount', {}), /read-only list/);
  await assert.rejects(src.call('update_menu_item_price', {}), (e) => e.code === 'LW_TOOL_REFUSED');
});

test('collect, reconcile, profile, campaign levels, file, send and measure', async () => {
  const { db, admin, cfo, mkt, acc } = setup();
  const lw = fakeLazyWait();
  // 30 regulars: three pickup visits 90, 80, 70 days before the first run (→ at risk)
  for (let i = 0; i < 30; i++) for (const d of [-90, -80, -70]) lw.add(day(d), i % 2 ? B1 : B2, custPhone(i));
  // a delivery-app customer (never in a campaign), a shared phone (8 orders a day), a walk-in without number, a void
  for (const d of [-90, -80, -70]) lw.add(day(d), B1, custPhone(99), { pay: 'Locate', type: 'delivery' });
  for (let d = -100; d <= -1; d++) for (let k = 0; k < 8; k++) lw.add(day(d), B2, SHARED, { total: 20 });
  for (let k = 0; k < 120; k++) lw.add(day(-45), B1, null, { total: 30 });   // more than one page
  lw.add(day(-45), B1, custPhone(1), { status: 'void', total: 32 });

  // first night: as of day -30 (history -100 … -31)
  let run = await night(db, lw.src, day(-100), day(-30));
  assert.equal(run.failures, 0);
  assert.equal(CC.completeThrough(db), day(-31));
  const bd = db.prepare('SELECT * FROM lw_reconcile WHERE lw_branch=? AND cal_date=?').get(B1, day(-45));
  assert.equal(bd.ok, 1); assert.equal(bd.our_orders, 120);
  assert.equal(db.prepare("SELECT count(*) n FROM crm_orders WHERE lw_branch=? AND day=?").get(B1, day(-45)).n, 121);
  // nothing personal stored in clear
  const dump = JSON.stringify(db.prepare('SELECT * FROM crm_orders').all()) + JSON.stringify(db.prepare('SELECT * FROM crm_phones').all())
    + JSON.stringify(db.prepare('SELECT * FROM lw_sync_runs').all()) + JSON.stringify(db.prepare('SELECT * FROM audit_log').all());
  assert.ok(!/TEST NAME|TEST note|7234|7235|7236|598765401/.test(dump), 'no names, notes or raw numbers stored');
  assert.equal(db.prepare('SELECT count(*) n FROM crm_phones').get().n, 32, '30 regulars, the delivery-app customer and the shared phone, encrypted');
  assert.ok(lw.calls.every((t) => LWSRC.ALLOWED.includes(t)));

  const r = CP.rebuild(db, day(-31));
  assert.equal(r.shared, 1);
  assert.equal(r.customers, 31);
  const one = db.prepare("SELECT * FROM crm_customers WHERE top_channel='pickup' LIMIT 1").get();
  assert.equal(one.stage, 'at_risk'); assert.equal(one.visit_days, 3); assert.equal(one.favourite_item, 'TM1');
  assert.equal(db.prepare("SELECT COUNT(*) n FROM crm_customers WHERE top_channel='delivery_app'").get().n, 1);

  // roles: accountants see nothing; the CFO sees but cannot build or download
  assert.throws(() => CM.list(db, acc), /Only/);
  assert.throws(() => CM.build(db, cfo, { preset: 'C3' }), /Only/);
  const camp = CM.build(db, mkt, { preset: 'C3' });
  assert.equal(camp.code, 'C3'); assert.equal(camp.version, 1); assert.equal(camp.freeze_day, day(-31));
  assert.equal(camp.levels.length, 10);
  assert.equal(camp.levels.reduce((a, l) => a + l.drawn, 0), 30, 'delivery-app customer and shared phone left out');
  assert.equal(camp.levels[0].status, 'next');

  // one customer of level 1 opts out before the file
  const lvl1 = db.prepare('SELECT phone_hash FROM crm_members WHERE campaign_id=? AND level=1').all(camp.id).map((x) => x.phone_hash);
  const optIdx = [...Array(30).keys()].find((i) => lvl1.includes(C.phoneHash(keys, C.normalizePhone(custPhone(i)).e164)));
  const oo = CM.addOptOuts(db, mkt, keys, { numbers: `${custPhone(optIdx)}\n12345` });
  assert.deepEqual([oo.added, oo.invalid], [1, 1]);

  assert.throws(() => CM.levelFile(db, cfo, keys, { id: camp.id, level: 1 }), /Only/);
  const f = CM.levelFile(db, mkt, keys, { id: camp.id, level: 1 });
  assert.equal(f.name, 'SM-C3-L01.xlsx');
  const xml = unzipSheet(f.download);
  const phones = [...xml.matchAll(/<c r="A\d+" t="inlineStr"[^>]*><is><t xml:space="preserve">(\d+)<\/t>/g)].map((m) => m[1]);
  assert.equal(phones.length, lvl1.length - 1);
  assert.ok(phones.every((p) => /^9665\d{8}$/.test(p)), 'phone column is text, 9665XXXXXXXX');
  assert.equal(new Set(phones).size, phones.length);
  assert.ok(xml.includes('وجبة تجربة'), 'favourite meal in var1');
  const lv = CM.get(db, mkt, { id: camp.id }).levels[0];
  assert.equal(lv.status, 'file_ready'); assert.equal(lv.dropped.opted_out, 1);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM crm_access WHERE action='download'").get().n, 1);
  // a customer who opts out after the first download is left out when the file is downloaded again
  const late = phones[phones.length - 1];
  CM.addOptOuts(db, mkt, keys, { numbers: '0' + late.slice(3) });
  const again = [...unzipSheet(CM.levelFile(db, mkt, keys, { id: camp.id, level: 1 }).download).matchAll(/<c r="A\d+" t="inlineStr"[^>]*><is><t xml:space="preserve">(\d+)<\/t>/g)].map((m) => m[1]);
  assert.equal(again.length, phones.length - 1);
  assert.ok(!again.includes(late), 'opted out after release: not in the new file');
  // level 2 cannot be released before level 1 is marked sent
  assert.throws(() => CM.levelFile(db, mkt, keys, { id: camp.id, level: 2 }), /not marked as sent/);

  assert.throws(() => CM.markSent(db, mkt, { id: camp.id, level: 1, send_day: C.addDays(C.riyadhDay(new Date().toISOString()), 1) }), /in the future/);
  assert.throws(() => CM.markSent(db, mkt, { id: camp.id, level: 1, send_day: day(-29) }), /before the day the file was made/);
  db.prepare('UPDATE crm_levels SET released_at=? WHERE campaign_id=? AND level=1').run(`${day(-29)}T08:00:00.000Z`, camp.id); // the file was made that morning
  CM.markSent(db, mkt, { id: camp.id, level: 1, send_day: day(-29), lw_campaign_name: 'SM-C3-L01' });
  assert.throws(() => CM.levelFile(db, mkt, keys, { id: camp.id, level: 2 }), /in order/);
  // two contacted customers come back within the 14 days; one comparison customer orders too
  const back = phones.slice(0, 2).map((p) => '0' + p.slice(3));
  for (const p of back) lw.add(day(-25), B1, p, { total: 58 });
  const lvl5 = db.prepare('SELECT phone_hash FROM crm_members WHERE campaign_id=? AND level=5').get(camp.id).phone_hash;
  const i5 = [...Array(30).keys()].find((i) => C.phoneHash(keys, C.normalizePhone(custPhone(i)).e164) === lvl5);
  lw.add(day(-20), B2, custPhone(i5));

  assert.throws(() => CM.measure(db, mkt, { id: camp.id, level: 1 }), /Not available yet/);
  run = await night(db, lw.src, day(-100), TODAY);
  assert.equal(run.failures, 0);
  const res = CM.measure(db, cfo, { id: camp.id, level: 1 });
  assert.equal(res.contacted.size, phones.length);
  assert.equal(res.contacted.returned, 2);
  assert.equal(res.comparison.size, 27);
  assert.equal(res.comparison.returned, 1);
  assert.equal(res.verdict, 'more');   // 2 of 2 against 1 of 27
  assert.equal(CM.get(db, mkt, { id: camp.id }).levels[0].status, 'measured');

  CM.decide(db, mkt, { id: camp.id, level: 1, decision: 'next' });
  const after = CM.get(db, mkt, { id: camp.id });
  assert.equal(after.levels[0].status, 'done'); assert.equal(after.levels[1].status, 'next');

  // customer page is masked; reveal is for admin/marketing only and logged
  const page = CV.customer(db, cfo, keys, { phone: custPhone(3) });
  assert.match(page.masked, /^\+966 5•• ••• \d{3}$/);
  assert.ok(!JSON.stringify(page).includes(custPhone(3).slice(1)));
  assert.throws(() => CV.reveal(db, cfo, keys, { id: page.id }), /Only/);
  assert.equal(CV.reveal(db, admin, keys, { id: page.id }).phone, C.normalizePhone(custPhone(3)).e164);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM crm_access WHERE action='reveal'").get().n, 1);

  const h = CV.health(db, admin, {});
  assert.equal(h.problems, 0);
  const ov = CV.overview(db, cfo);
  assert.ok(ov.coverage.sales > 0); assert.equal(typeof ov.coverage.percent, 'number');
});

test('campaign code, send records of the right version, and the number of questions to the database', async () => {
  const { db, cfo, mkt } = setup();
  const lw = fakeLazyWait();
  for (let i = 0; i < 40; i++) for (const d of [-90, -80, -70]) lw.add(day(d), B1, custPhone(i));
  await night(db, lw.src, day(-100), day(-30));
  // profiles, a file and a result ask the database the same number of times for 40 people as for a few
  const counted = (fn) => { let n = 0; const p = db.prepare.bind(db); db.prepare = (q) => { const st = p(q); return new Proxy(st, { get: (t, k) => (['get', 'all', 'run'].includes(k) ? (...a) => { n++; return t[k](...a); } : t[k]) }); }; try { fn(); } finally { delete db.prepare; } return n; };
  assert.ok(counted(() => CP.rebuild(db, day(-31))) < 12);
  const v1 = CM.build(db, mkt, { preset: 'C1', rule_key: 'miss_you', params: {}, exclude: [], split: { levels: 1 } });
  assert.throws(() => CM.setCode(db, cfo, { id: v1.id, discount_code: 'NEW10' }), /Only/);
  assert.throws(() => CM.setCode(db, mkt, { id: v1.id, discount_code: 'NEW 10' }), /without spaces/);
  assert.equal(CM.setCode(db, mkt, { id: v1.id, discount_code: 'NEW10' }).discount_code, 'NEW10');
  const now = C.riyadhDay(new Date().toISOString());
  assert.throws(() => CM.levelFile(db, mkt, keys, { id: v1.id, level: 1, send_day: C.addDays(now, -1) }), /has passed/);
  let f; const n = counted(() => { f = CM.levelFile(db, mkt, keys, { id: v1.id, level: 1, send_day: now }); });
  assert.ok(n < 20, `${n} statements`);
  assert.equal((unzipSheet(f.download).match(/NEW10/g) || []).length, 40);
  // a second version with the same level name: each version keeps its own send
  const v2 = CM.build(db, mkt, { preset: 'C1', rule_key: 'miss_you', params: {}, exclude: [], split: { levels: 1 } });
  const at = (h) => new Date(Date.now() + h * 3600e3).toISOString();
  db.prepare('UPDATE crm_levels SET released_at=? WHERE campaign_id=?').run(at(-72), v1.id);
  db.prepare("UPDATE crm_levels SET released_at=?, status='file_ready' WHERE campaign_id=?").run(at(-24), v2.id);
  const sends = [{ id: 'old', name: 'SM-C1-L01', sent_at: at(-60), delivered: 10 }, { id: 'new', name: 'sm-c1-l01 second', sent_at: at(-12), delivered: 39 }];
  await CM.matchSends(db, { whatsappCampaigns: async () => ({ campaigns: sends }) }, { today: now });
  const id = (c) => CM.get(db, mkt, { id: c.id }).levels[0].lw_campaign_id;
  assert.deepEqual([id(v1), id(v2)], ['old', 'new']);
});

test('a branch-day that does not match LazyWait is not complete and blocks the campaign day', async () => {
  const { db } = setup();
  const lw = fakeLazyWait();
  lw.add(day(-100), B1, custPhone(1));
  lw.add(day(-99), B1, custPhone(2));
  const src = LWSRC.readOnly({ call: async (tool, a) => {
    const x = fakeLazyWait(); x.orders.push(...lw.orders);
    const r = await x.src.call(tool, a);
    if (tool === 'get_sales_summary' && a.branch_id === B1) r.daily = r.daily.map((d) => (d.date === day(-99) ? { ...d, order_count: d.order_count + 1, gross_sales: d.gross_sales + 32 } : d));
    return r;
  } });
  await night(db, src, day(-100), day(-97));
  assert.equal(db.prepare('SELECT ok FROM lw_reconcile WHERE lw_branch=? AND cal_date=?').get(B1, day(-99)).ok, 0);
  assert.equal(CC.dayComplete(db, day(-100)), true);
  assert.equal(CC.dayComplete(db, day(-99)), false);
  assert.equal(CC.completeThrough(db), day(-100));
  const { admin } = { admin: db.prepare("SELECT * FROM users WHERE role='ADMIN'").get() };
  const h = CV.health(db, admin);
  assert.equal(h.problems, 1); assert.equal(h.complete_through, day(-100));
});

test('history days the sync never checked are checked after the night, 92 days at a time', async () => {
  const { db } = setup();
  const lw = fakeLazyWait();
  lw.add(day(-100), B1, custPhone(1));
  const nowMs = Date.parse(`${day(-90)}T06:00:00+03:00`);
  await LWS.listPass(db, lw.src, day(-100), day(-91), { kind: 'BACKFILL', nowMs, sleep: async () => {} });
  await LWS.detailPass(db, lw.src, { limit: 100, detailFrom: day(-100), nowMs, sleep: async () => {} });
  assert.equal(CC.completeThrough(db), null, 'nothing checked yet');
  await CC.afterNight(db, { lwSource: lw.src, today: day(-90) });
  assert.equal(CC.completeThrough(db), day(-91));
});

test('over HTTP: who gets in, and the contact file arrives as an .xlsx attachment', async () => {
  const { createServer } = require('../src/server');
  const { hashPassword } = require('../src/crypto');
  const { server, db } = createServer({ dbFile: ':memory:' });
  db.prepare("INSERT INTO users (name, email, password_hash, role) VALUES ('TEST Marketing','mkt',?,'MARKETING')").run(hashPassword('1234'));
  CC.setSetting(db, 'history_from', day(-100));
  const lw = fakeLazyWait();
  for (let i = 0; i < 20; i++) for (const d of [-90, -80, -70]) lw.add(day(d), B1, custPhone(i));
  await night(db, lw.src, day(-100), day(-30));
  await new Promise((r) => server.listen(0, r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const login = async (email) => {
    const r = await fetch(base + '/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: '1234' }) });
    assert.equal(r.status, 200, email);
    return r.headers.get('set-cookie').split(';')[0];
  };
  const call = (c, method, p, body) => fetch(base + p, { method, headers: { cookie: c, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  try {
    const [acc, cfo, mkt] = [await login('accounts'), await login('cfo'), await login('mkt')];
    assert.equal((await call(acc, 'GET', '/api/crm/campaigns')).status, 403);
    assert.equal((await call(cfo, 'GET', '/api/crm/campaigns')).status, 200);
    assert.equal((await call(cfo, 'POST', '/api/crm/campaigns', { preset: 'C3' })).status, 403);
    const b = await call(mkt, 'POST', '/api/crm/campaigns', { preset: 'C3' });
    assert.equal(b.status, 200);
    const camp = await b.json();
    assert.equal((await call(cfo, 'POST', `/api/crm/campaigns/${camp.id}/levels/1/file`, {})).status, 403);
    const f = await call(mkt, 'POST', `/api/crm/campaigns/${camp.id}/levels/1/file`, {});
    assert.equal(f.status, 200);
    assert.match(f.headers.get('content-type'), /spreadsheetml/);
    assert.match(f.headers.get('content-disposition'), /^attachment; filename\*=UTF-8''SM-C3-L01\.xlsx$/);
    assert.equal(f.headers.get('cache-control'), 'no-store');
    const buf = Buffer.from(await f.arrayBuffer());
    assert.equal(buf.subarray(0, 2).toString(), 'PK');
    const look = await call(cfo, 'POST', '/api/crm/customer', { phone: custPhone(2) });
    assert.equal(look.status, 200);
    assert.ok(!(await look.text()).includes(custPhone(2).slice(2)), 'masked for the CFO');
  } finally { server.close(); }
});
