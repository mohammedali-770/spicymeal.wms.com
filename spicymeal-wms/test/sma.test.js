'use strict';
// The Spicy Meal App inside the ERP: the read-only client of the customer app's database, the figures of its screens,
// and who may open them. Uses a fake app database (no network); data is made up.
const test = require('node:test');
const assert = require('node:assert/strict');
const SMAC = require('../src/smaclient');
const SMA = require('../src/sma');
const { createServer } = require('../src/server');

const URL_OK = 'https://abcdefghijklmnopqrst.supabase.co';
const KEY = 'test-service-key';

/** A fake PostgREST: answers from `tables`, and records every request. */
function fakeApp(tables, { status = 200 } = {}) {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url: String(url), init });
    if (status !== 200) return { ok: false, status, json: async () => ({}), headers: new Map() };
    const u = new URL(url);
    const table = u.pathname.split('/').pop();
    let rows = (tables[table] || []).slice();
    for (const [k, v] of u.searchParams) {
      if (k === 'id' && v.startsWith('eq.')) rows = rows.filter((r) => r.id === v.slice(3));
      if (k === 'order_id' && v.startsWith('eq.')) rows = rows.filter((r) => r.order_id === v.slice(3));
      if (k === 'order_id' && v.startsWith('in.(')) { const s = v.slice(4, -1).split(','); rows = rows.filter((r) => s.includes(r.order_id)); }
      if (k === 'status' && v.startsWith('in.(')) { const s = v.slice(4, -1).split(','); rows = rows.filter((r) => s.includes(r.status)); }
    }
    const offset = Number(u.searchParams.get('offset') || 0), limit = Number(u.searchParams.get('limit') || 1000);
    const page = rows.slice(offset, offset + limit);
    return { ok: true, status: 200, json: async () => page, headers: new Map([['content-range', `0-${page.length}/${rows.length}`]]) };
  };
  return { calls, c: SMAC.client({ url: URL_OK, key: KEY, fetchImpl }) };
}

const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
// 2026-12-20 Riyadh: 10:00 Riyadh = 07:00 UTC
const order = (n, extra = {}) => ({ id: id(n), order_number: `SM-TEST-${n}`, status: 'delivered', order_type: 'pickup', subtotal: 86.96, delivery_fee: 0, discount_amount: 0,
  loyalty_discount_amount: 0, comp_discount_amount: 0, vat_amount: 13.04, total: 100, payment_status: 'paid', payment_method: 'cash',
  branch_id: id(900), branch_name_en: 'Test Branch', branch_name_ar: 'فرع تجريبي', created_at: '2026-12-20T07:00:00.000Z', is_comped: false, ...extra });

test('client: needs both settings, a real Supabase address, and sends the key only as headers', async () => {
  assert.equal(SMAC.configured({}), false);
  assert.equal(SMAC.configured({ SMA_SUPABASE_URL: URL_OK }), false);
  assert.equal(SMAC.configured({ SMA_SUPABASE_URL: URL_OK, SMA_SERVICE_ROLE_KEY: KEY }), true);
  assert.throws(() => SMAC.client({}), (e) => e.status === 503);
  assert.throws(() => SMAC.client({ url: 'https://evil.example.com', key: KEY }), (e) => e.status === 503);
  assert.throws(() => SMAC.client({ url: 'http://abcdefghijklmnopqrst.supabase.co', key: KEY }), (e) => e.status === 503);
  const { calls, c } = fakeApp({ branches: [{ id: id(1) }] });
  await c.select('branches', { select: 'id' });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].init.method, 'GET', 'reads only');
  assert.ok(!calls[0].url.includes(KEY), 'the key is never in the address');
  assert.equal(calls[0].init.headers.apikey, KEY);
  await assert.rejects(c.select('branches; drop', {}), (e) => e.status === 400);
});

test('client: a refused or failed request becomes a clear error, never the app\'s answer', async () => {
  const { c } = fakeApp({}, { status: 401 });
  await assert.rejects(c.select('orders', {}), (e) => e.status === 502 && /refused/.test(e.message));
  const down = SMAC.client({ url: URL_OK, key: KEY, fetchImpl: async () => { throw new Error('ECONNRESET'); } });
  await assert.rejects(down.select('orders', {}), (e) => e.status === 502 && /reach/.test(e.message));
});

test('overview: sales leave out cancelled orders; open orders, branches, types and hours add up', async () => {
  const { c } = fakeApp({ orders: [
    order(1), order(2, { order_type: 'delivery', delivery_fee: 10, total: 110, payment_method: 'online' }),
    order(3, { status: 'cancelled', total: 500 }), order(4, { status: 'preparing', created_at: '2026-12-20T15:30:00.000Z' }),
  ] });
  const d = await SMA.overview({ date: '2026-12-20' }, c);
  assert.equal(d.totals.orders, 3);
  assert.equal(d.totals.cancelled, 1);
  assert.equal(d.totals.total, 310);
  assert.equal(d.totals.average, 103.33);
  assert.equal(d.by_status.cancelled, 1);
  assert.equal(d.by_branch.length, 1);
  assert.equal(d.by_type.find((g) => g.key === 'delivery').total, 110);
  assert.equal(d.by_payment.find((g) => g.key === 'card').orders, 1);
  assert.equal(d.hours[10].orders, 2, '07:00 UTC is 10:00 in Riyadh');
  assert.equal(d.hours[18].orders, 1);
  assert.equal(d.open_now.preparing, 1);
  await assert.rejects(SMA.overview({ date: '20-12-2026' }, c), (e) => e.status === 400);
});

test('orders: filters are checked before they reach the app, and one order hides its internal tokens', async () => {
  const { calls, c } = fakeApp({ orders: [order(1, { idempotency_key: 'secret-key', pos_create_attempt_token: 'secret-token' })], branches: [],
    order_items: [{ id: id(50), order_id: id(1), name_en: 'Test item', unit_price: 50, quantity: 2, line_total: 100, order_item_modifiers: [{ name_en: 'Extra cheese', name_ar: 'جبن إضافي', price: 3 }] }],
    payment_records: [{ id: id(70), order_id: id(1), provider: 'moyasar', provider_ref: 'pay-1', status: 'paid', card_last_four: '1234' }] });
  for (const bad of [{ status: 'gone' }, { branch: 'x' }, { type: 'drone' }, { q: 'a),or=(id.neq.0' }, { date: 'yesterday' }]) {
    await assert.rejects(SMA.orders(bad, c), (e) => e.status === 400, JSON.stringify(bad));
  }
  const list = await SMA.orders({ status: 'active', q: 'SM-TEST' }, c);
  assert.equal(list.page_size, 50);
  assert.ok(calls.some((x) => decodeURIComponent(x.url).includes('order_number.ilike.*SM-TEST*')));
  const one = await SMA.order(id(1), c);
  assert.equal(one.items.length, 1);
  assert.deepEqual(one.items[0].addons.map((a) => [a.name_en, a.price]), [['Extra cheese', 3]]);
  assert.equal(one.payment, null, 'a cash order has no card payment to show');
  assert.equal(one.order.idempotency_key, undefined);
  assert.equal(one.order.pos_create_attempt_token, undefined);
  await assert.rejects(SMA.order('not-an-id', c), (e) => e.status === 404);
  await assert.rejects(SMA.order(id(2), c), (e) => e.status === 404);
});

test('report: at most 92 days, start before end, money summed per day', async () => {
  const { c } = fakeApp({ orders: [order(1), order(2, { created_at: '2026-12-18T22:00:00.000Z' })] });
  await assert.rejects(SMA.report({ from: '2026-01-01', to: '2026-12-20' }, c), (e) => e.status === 400);
  await assert.rejects(SMA.report({ from: '2026-12-20', to: '2026-12-01' }, c), (e) => e.status === 400);
  const r = await SMA.report({ from: '2026-12-01', to: '2026-12-20' }, c);
  assert.equal(r.totals.total, 200);
  assert.deepEqual(r.by_day.map((g) => g.key), ['2026-12-19', '2026-12-20'], '22:00 UTC on the 18th is the 19th in Riyadh');
});

test('report: best-selling items by quantity, cancelled orders left out, an item counted once per order', async () => {
  const line = (o, pid, name, quantity, line_total) => ({ order_id: id(o), product_id: pid && id(pid), name_en: name, name_ar: name, quantity, line_total });
  const { c } = fakeApp({ orders: [order(1), order(2), order(3, { status: 'cancelled' })], order_items: [
    line(1, 50, 'Burger', 2, 40), line(1, 50, 'Burger', 1, 25), line(2, 50, 'Burger', 1, 20), line(2, 51, 'Fries', 5, 50),
    line(2, null, 'Old item', 1, 9), line(3, 51, 'Fries', 99, 990)] });
  const r = await SMA.report({ from: '2026-12-01', to: '2026-12-20' }, c);
  assert.deepEqual(r.best_sellers.map((b) => [b.name_en, b.quantity, b.orders, b.total]), [['Fries', 5, 1, 50], ['Burger', 4, 2, 85], ['Old item', 1, 1, 9]]);
});

test('order: a card order shows its latest payment attempt, only the safe columns', async () => {
  const { calls, c } = fakeApp({ orders: [order(1, { payment_method: 'online', payment_status: 'pending' })], order_items: [], payment_records: [{ id: id(70), order_id: id(1), provider: 'moyasar', status: 'failed' }] });
  assert.equal((await SMA.order(id(1), c)).payment.status, 'failed');
  const u = new URL(calls.find((x) => x.url.includes('payment_records')).url);
  assert.ok(!u.searchParams.get('select').includes('*'), 'never the whole row');
  assert.match(u.searchParams.get('or'), /neq\.duplicate_payment/);
});

test('live mark: names the newest orders, so a new one can be told apart', async () => {
  const { c } = fakeApp({ orders: [order(2), order(1)] });
  assert.deepEqual((await SMA.liveMark(c)).newest.map((o) => o.order_number), ['SM-TEST-2', 'SM-TEST-1']);
});

test('live mark: changes when the newest changed order changes', async () => {
  const { c } = fakeApp({ orders: [{ id: id(1), updated_at: '2026-12-24T08:00:00Z' }] });
  assert.equal((await SMA.liveMark(c)).v, `2026-12-24T08:00:00Z|${id(1)}`);
  assert.equal((await SMA.liveMark(fakeApp({}).c)).v, 'none');
});

test('menu: sizes are listed under their item', async () => {
  const { c } = fakeApp({ categories: [{ id: id(1), name_en: 'Burgers' }], products: [{ id: id(2), category_id: id(1), name_en: 'Test burger', price: 20 }],
    product_variants: [{ id: id(3), product_id: id(2), name_en: 'Large', price: 25 }] });
  const m = await SMA.menu({}, c);
  assert.equal(m.products[0].variants[0].name_en, 'Large');
});

test('only the administrator can open the Spicy Meal App, and it says when it is not connected', async () => {
  const saved = { u: process.env.SMA_SUPABASE_URL, k: process.env.SMA_SERVICE_ROLE_KEY };
  delete process.env.SMA_SUPABASE_URL; delete process.env.SMA_SERVICE_ROLE_KEY;
  const { server } = createServer({ dbFile: ':memory:' });
  await new Promise((r) => server.listen(0, r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const login = async (email) => {
    const r = await fetch(base + '/api/app/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: '1234' }) });
    return (await r.json()).token;
  };
  const get = (token, p) => fetch(base + p, { headers: { Authorization: `Bearer ${token}` } });
  try {
    const admin = await login('admin');
    const st = await get(admin, '/api/sma/status');
    assert.equal(st.status, 200);
    assert.deepEqual(await st.json(), { connected: false, can_edit: false });
    const ov = await get(admin, '/api/sma/overview');
    assert.equal(ov.status, 503);
    assert.match((await ov.json()).error, /not connected/);
    for (const who of ['cfo', 'accounts', 'warehouse']) {
      const t = await login(who);
      for (const p of ['/api/sma/status', '/api/sma/orders', '/api/sma/menu', '/api/sma/report']) assert.equal((await get(t, p)).status, 403, `${who} ${p}`);
    }
  } finally {
    server.close();
    if (saved.u !== undefined) process.env.SMA_SUPABASE_URL = saved.u;
    if (saved.k !== undefined) process.env.SMA_SERVICE_ROLE_KEY = saved.k;
  }
});

test('SMA client: a reply whose body stalls is cut off by the timeout', async () => {
  const fetchImpl = async (_u, { signal }) => ({
    ok: true, status: 200, headers: { get: () => null },
    json: () => new Promise((_r, rej) => signal.addEventListener('abort', () => { const e = new Error('aborted'); e.name = 'AbortError'; rej(e); })),
  });
  const c = SMAC.client({ url: 'https://abc.supabase.co', key: 'k', fetchImpl, timeoutMs: 30 });
  await assert.rejects(c.select('orders'), /did not answer in time/);
});

test('SMA overview: open-now counts every open order, however old', async () => {
  const calls = [];
  const c = { select: async (t, p) => { calls.push(p); if (p.select === 'id,status') return p.offset === '0' ? Array.from({ length: 1000 }, () => ({ status: 'received' })) : [{ status: 'ready' }]; return []; } };
  const r = await SMA.overview({}, c);
  assert.equal(r.open_now.received, 1000);
  assert.equal(r.open_now.ready, 1);
  assert.ok(calls.filter((p) => p.select === 'id,status').every((p) => !('created_at' in p)));
});
