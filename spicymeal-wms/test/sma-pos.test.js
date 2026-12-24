'use strict';
// The app's POS link from the ERP: connection settings, the POS menu, copying it into the app, and matching app records
// to POS records. Fake app: reads answer from in-memory tables; changes are recorded as the app's own actions.
const test = require('node:test');
const assert = require('node:assert/strict');
const { openDb } = require('../src/db');
const P = require('../src/smapos');

const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const SECRET_TOKEN = 'lw_live_do_not_show_me';

function fakeApp(over = {}) {
  const t = {
    integration_settings: [{ provider_type: 'lazywait', provider_name: 'lazywait', enabled: true, public_config: { base_url: 'https://apiv2-dev.lazywait.com/v1', client_id: 'cli1', extra: 'kept' }, secret_config: { api_token: SECRET_TOKEN, sync_trigger_secret: 'x' }, updated_at: '2026-12-01T10:00:00+00:00' }],
    lazywait_catalog_items: [
      { entity_type: 'branch', lazywait_id: 'B1', name_en: 'Olaya', name_ar: 'العليا', pulled_at: '2026-12-20T08:00:00+00:00' },
      { entity_type: 'item', lazywait_id: 'I1', name_en: 'Chicken Shawarma', name_ar: 'شاورما دجاج', prices: [{ price_id: 'P1', name: 'Regular', price_with_vat: 12 }, { price_id: 'P2', name: 'Large', price_with_vat: 16 }], pulled_at: '2026-12-21T08:00:00+00:00' },
      { entity_type: 'item', lazywait_id: 'I2', name_en: 'Hummus', name_ar: 'حمص', prices: [], pulled_at: '2026-12-21T08:00:00+00:00' },
      { entity_type: 'category', lazywait_id: 'C1', name_en: 'Sandwiches', pulled_at: '2026-12-21T08:00:00+00:00' },
    ],
    branches: [{ id: id(1), name_en: 'Olaya Branch', name_ar: 'فرع العليا', is_active: true, lazywait_branch_id: null }],
    categories: [{ id: id(2), name_en: 'Sandwiches', name_ar: 'سندويشات', is_active: true, lazywait_category_id: 'C9' }],
    products: [
      { id: id(3), name_en: 'chicken shawarma', name_ar: 'شاورما دجاج', is_active: true, lazywait_item_id: null, lazywait_price_id: null },
      { id: id(4), name_en: 'Hummus', name_ar: 'حمّص', is_active: true, lazywait_item_id: 'I2', lazywait_price_id: null },
    ],
    modifier_groups: [], modifiers: [], ...over,
  };
  const rpcs = [], fns = [];
  const c = { async select(table, params) {
    let rows = t[table] || [];
    for (const [k, v] of Object.entries(params)) if (typeof v === 'string' && v.startsWith('eq.')) rows = rows.filter((r) => String(r[k]) === v.slice(3));
    const from = Number(params.offset || 0); // like PostgREST: at most 1000 rows per answer
    return structuredClone(rows.slice(from, from + Math.min(Number(params.limit || 1000), 1000)));
  } };
  const s = {
    async rpc(name, args) {
      rpcs.push([name, args]);
      if (name === 'import_lazywait_catalog') return { categories: { created: 1, updated: 2, deactivated: 0 }, products: { created: 3, updated: 4, deactivated: 1 } };
      return null;
    },
    async fn(name, body) { fns.push([name, body]); return { status: 'success', counts: { items: 2 }, errors: [], pulled_at: '2026-12-24T08:00:00Z' }; },
  };
  return { t, c, s, rpcs, fns };
}
function setup() {
  const { db } = openDb(':memory:');
  return { db, admin: db.prepare("SELECT * FROM users WHERE email='admin'").get() };
}
const audit = (db) => db.prepare("SELECT action, details FROM audit_log WHERE entity='sma' ORDER BY id").all();

test('overview: keys are only said to be set, records carry their POS twin or a suggestion, and readiness is worked out', async () => {
  const app = fakeApp();
  const d = await P.overview(app.c);
  assert.ok(!JSON.stringify(d).includes(SECRET_TOKEN), 'the POS key never reaches the screen');
  assert.deepEqual(d.settings.keys, { api_token: true, webhook_secret: false });
  assert.equal(d.settings.client_id, 'cli1');
  assert.equal(d.last_pull_at, '2026-12-21T08:00:00+00:00');
  const [shawarma, hummus] = d.kinds.product.rows;
  assert.deepEqual(shawarma.suggestion, { id: 'I1', level: 'same' }); // case and Arabic marks do not matter
  assert.equal(hummus.current_name, 'Hummus');
  assert.equal(hummus.suggestion, null);
  assert.deepEqual(d.kinds.product.pos[0].prices.map((p) => p.id), ['P1', 'P2']);
  assert.equal(d.kinds.category.rows[0].current_missing, true); // matched to a record the POS no longer has
  assert.equal(d.kinds.branch.rows[0].suggestion.level, 'close');
  assert.deepEqual(d.ready, { keys: true, branch: false, items: false });
});

test('overview: a POS menu and app records past 1000 rows are read page by page', async () => {
  const many = (n, f) => Array.from({ length: n }, (_, i) => f(i));
  const app = fakeApp({
    lazywait_catalog_items: many(1500, (i) => ({ entity_type: 'item', lazywait_id: `I${i}`, name_en: `Item ${i}`, prices: [], pulled_at: '2026-12-21T08:00:00+00:00' })),
    products: many(1200, (i) => ({ id: id(10000 + i), name_en: `Item ${i}`, name_ar: 'صنف', is_active: true, lazywait_item_id: i === 1100 ? 'I1100' : null, lazywait_price_id: null })),
  });
  const d = await P.overview(app.c);
  assert.equal(d.kinds.product.pos.length, 1500);
  assert.equal(d.kinds.product.rows.length, 1200);
  assert.equal(d.kinds.product.rows[1100].current_name, 'Item 1100', 'a match past the first page is found');
  assert.deepEqual(d.kinds.product.rows[1199].suggestion, { id: 'I1199', level: 'same' });
});

test('settings: checked first, other settings kept, an empty key keeps the old one, and no key is logged', async () => {
  const { db, admin } = setup();
  const app = fakeApp();
  await assert.rejects(P.saveSettings(db, admin, { base_url: 'http://x.com', client_id: 'a' }, app.s, app.c), (e) => e.status === 400 && /https/.test(e.message));
  await assert.rejects(P.saveSettings(db, admin, { base_url: 'https://x.com', client_id: '' }, app.s, app.c), (e) => e.status === 400 && /client ID/.test(e.message));
  await assert.rejects(P.saveSettings(db, admin, { base_url: 'https://x.com', client_id: 'a', updated_at: '2026-01-01' }, app.s, app.c), (e) => e.status === 409);
  await P.saveSettings(db, admin, { enabled: true, base_url: 'https://apiv2.lazywait.com/v1/', client_id: 'cli2', api_token: '', webhook_secret: 'whsec_new', updated_at: '2026-12-01T10:00:00+00:00' }, app.s, app.c);
  const [name, args] = app.rpcs[0];
  assert.equal(name, 'upsert_integration_settings');
  assert.deepEqual(args.p_public_config, { base_url: 'https://apiv2.lazywait.com/v1', client_id: 'cli2', extra: 'kept' });
  assert.deepEqual(args.p_secret_config, { webhook_secret: 'whsec_new' });
  assert.equal(args.p_enabled, true);
  const row = audit(db)[0];
  assert.equal(row.action, 'sma.pos_settings');
  assert.ok(!row.details.includes('whsec_new'));
  assert.match(row.details, /webhook_secret/);
  // turning on with no token anywhere is refused
  const bare = fakeApp({ integration_settings: [] });
  await assert.rejects(P.saveSettings(db, admin, { enabled: 'on', base_url: 'https://x.com', client_id: 'a' }, bare.s, bare.c), (e) => e.status === 400 && /API token/.test(e.message));
});

test('POS menu: fetched through the app server function, copied through the app action, both logged', async () => {
  const { db, admin } = setup();
  const app = fakeApp();
  const r = await P.pull(db, admin, app.s);
  assert.deepEqual(app.fns, [['lazywait-catalog', { action: 'pull' }]]);
  assert.equal(r.status, 'success');
  const i = await P.importMenu(db, admin, app.s);
  assert.equal(app.rpcs[0][0], 'import_lazywait_catalog');
  assert.equal(i.products.created, 3);
  assert.deepEqual(audit(db).map((x) => x.action), ['sma.pos_pull', 'sma.pos_import']);
});

test('matching: only to a record in the POS menu fetched last; an item takes the chosen POS price', async () => {
  const { db, admin } = setup();
  const app = fakeApp();
  await assert.rejects(P.match(db, admin, { kind: 'dish', id: id(3), pos_id: 'I1' }, app.s, app.c), (e) => e.status === 400);
  await assert.rejects(P.match(db, admin, { kind: 'product', id: 'x', pos_id: 'I1' }, app.s, app.c), (e) => e.status === 400);
  await assert.rejects(P.match(db, admin, { kind: 'product', id: id(3), pos_id: 'B1' }, app.s, app.c), (e) => e.status === 404); // a branch is not an item
  await assert.rejects(P.match(db, admin, { kind: 'product', id: id(3), pos_id: 'I1', price_id: 'P9' }, app.s, app.c), (e) => e.status === 400);
  await P.match(db, admin, { kind: 'product', id: id(3), pos_id: 'I1', price_id: 'P2' }, app.s, app.c);
  assert.deepEqual(app.rpcs[0], ['set_lazywait_mapping', { p_entity: 'product', p_local_id: id(3), p_lazywait_id: 'I1', p_price_ref: { price_id: 'P2', name: 'Large', price_with_vat: 16 } }]);
  await P.match(db, admin, { kind: 'product', id: id(4), pos_id: 'I2' }, app.s, app.c); // no prices: no price ref
  assert.equal(app.rpcs[1][1].p_price_ref, null);
  await P.match(db, admin, { kind: 'branch', id: id(1), pos_id: 'B1' }, app.s, app.c);
  await P.unmatch(db, admin, { kind: 'branch', id: id(1) }, app.s);
  assert.deepEqual(app.rpcs[3], ['clear_lazywait_mapping', { p_entity: 'branch', p_local_id: id(1) }]);
  assert.deepEqual(audit(db).map((x) => x.action), ['sma.pos_match', 'sma.pos_match', 'sma.pos_match', 'sma.pos_unmatch']);
});

test('names compare across case, accents, Turkish letters and Arabic letter forms', () => {
  assert.equal(P.normalizeName('  Çiğ Köfte! '), 'cig kofte');
  assert.equal(P.normalizeName('أُمّ علي'), P.normalizeName('ام علي'));
  assert.equal(P.normalizeName('وجبة ٢'), 'وجبه 2');
  assert.equal(P.suggest({ name_en: 'Pepsi' }, [{ lazywait_id: 'x', name_en: 'Water' }]), null);
});

test('the app server function is called as the ERP account, and its own refusal is passed on', async () => {
  const A = require('../src/smaadmin');
  const seen = [];
  const fetchImpl = async (url, init) => {
    const u = new URL(url), reply = (status, b) => ({ ok: status < 300, status, text: async () => JSON.stringify(b) });
    if (u.pathname === '/auth/v1/token') return reply(200, { access_token: 'aal1', user: { factors: [{ id: 'f1', factor_type: 'totp', status: 'verified' }] } });
    if (u.pathname.endsWith('/challenge')) return reply(200, { id: 'ch1' });
    if (u.pathname.endsWith('/verify')) return reply(200, { access_token: 'aal2', expires_in: 3600 });
    seen.push([u.pathname, init.headers.Authorization, init.body]);
    return reply(400, { error: 'lazywait not configured' });
  };
  const s = A.session({ url: 'https://abcdefghijklmnopqrst.supabase.co', apikey: 'svc', email: 'e', password: 'p', secret: 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ', fetchImpl });
  await assert.rejects(s.fn('lazywait-catalog', { action: 'pull' }), (e) => e.status === 409 && e.message === 'lazywait not configured');
  assert.deepEqual(seen, [['/functions/v1/lazywait-catalog', 'Bearer aal2', '{"action":"pull"}']]);
  await assert.rejects(s.fn('../x', {}), (e) => e.status === 400);
});

test('card payments needing attention: the app action is read and the lists are totalled', async () => {
  const E = require('../src/smaedit');
  const calls = [];
  const s = { async rpc(name, args) { calls.push([name, args]); return { failed_refunds: { total: 2, items: [{ id: 'r1' }] }, retrying_refunds: { total: 0, items: [] }, unconfirmed_payments: { total: 1, items: [{ payment_ref: 'p' }] } }; } };
  const d = await E.paymentsAttention(s);
  assert.deepEqual(calls, [['list_payments_needing_attention', { p_limit: 20 }]]);
  assert.equal(d.total, 3);
  assert.deepEqual(d.payments_to_refund, { total: 0, items: [] }); // a list the app left out is empty, not missing
});
