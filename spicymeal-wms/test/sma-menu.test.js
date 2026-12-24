'use strict';
// The app's menu edited from the ERP: categories, items, sizes, add-ons, pictures and order, written as the app's ERP
// account on the app's own tables, storage and ordering actions. A fake app keeps the tables in memory; no network.
const test = require('node:test');
const assert = require('node:assert/strict');
const { openDb } = require('../src/db');
const A = require('../src/smaadmin');
const M = require('../src/smamenu');

const BASE = 'https://abcdefghijklmnopqrst.supabase.co';
const SECRET = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const PNG = 'data:image/png;base64,' + Buffer.from('not really a png, but bytes').toString('base64');

/** A fake app with PostgREST-like tables (eq., in., like. filters; order; limit), storage, and the two ordering actions. */
function fakeApp(seed = {}) {
  const t = { categories: [], products: [], product_variants: [], modifier_groups: [], modifiers: [], product_modifier_groups: [], homepage_banners: [], ...structuredClone(seed) };
  const files = new Set(), calls = [];
  let next = 100;
  const match = (row, params) => [...params].every(([k, v]) => {
    if (['select', 'order', 'limit'].includes(k)) return true;
    if (v.startsWith('eq.')) return String(row[k]) === v.slice(3);
    if (v.startsWith('in.(')) return v.slice(4, -1).split(',').includes(String(row[k]));
    if (v.startsWith('like.')) { const p = v.slice(5).replace(/\*/g, ''); return String(row[k] || '').includes(p); }
    return true;
  });
  const fetchImpl = async (url, init) => {
    const u = new URL(url), m = init.method;
    const reply = (status, b) => ({ ok: status < 300, status, text: async () => (b == null ? '' : JSON.stringify(b)) });
    if (u.pathname === '/auth/v1/token') return reply(200, { access_token: 'aal1', user: { factors: [{ id: 'f1', factor_type: 'totp', status: 'verified' }] } });
    if (u.pathname.endsWith('/challenge')) return reply(200, { id: 'ch1' });
    if (u.pathname.endsWith('/verify')) return reply(200, { access_token: 'aal2', expires_in: 3600 });
    if (init.headers.Authorization !== 'Bearer aal2') return reply(401, { message: 'not signed in' });
    calls.push(`${m} ${u.pathname}`);
    if (u.pathname.startsWith('/storage/v1/object/')) {
      const rest = u.pathname.slice('/storage/v1/object/'.length);
      if (m === 'POST') { assert.equal(init.headers['x-upsert'], 'false'); assert.ok(Buffer.isBuffer(init.body)); files.add(rest); return reply(200, { Key: rest }); }
      if (m === 'DELETE') { for (const p of JSON.parse(init.body).prefixes) files.delete(`${rest}/${p}`); return reply(200, []); }
    }
    if (u.pathname.startsWith('/rest/v1/rpc/')) {
      const name = u.pathname.split('/').pop(), args = JSON.parse(init.body);
      if (name === 'reorder_categories') args.p_ids.forEach((x, i) => { t.categories.find((c) => c.id === x).sort_order = i + 1; });
      if (name === 'reorder_products') args.p_ids.forEach((x, i) => { t.products.find((p) => p.id === x).sort_order = i + 1; });
      return reply(200, null);
    }
    const table = u.pathname.split('/').pop(), rows = t[table];
    if (!rows) return reply(404, { message: 'no table' });
    if (m === 'GET') {
      let out = rows.filter((r) => match(r, u.searchParams));
      const o = u.searchParams.get('order');
      if (o) { const [col, dir] = o.split(',')[0].split('.'); out = out.slice().sort((a, b) => (a[col] > b[col] ? 1 : a[col] < b[col] ? -1 : 0) * (dir === 'desc' ? -1 : 1)); }
      if (u.searchParams.get('limit')) out = out.slice(0, Number(u.searchParams.get('limit')));
      return reply(200, out);
    }
    if (m === 'POST') {
      const body = JSON.parse(init.body);
      if (body.price != null && body.price < 0) return reply(400, { code: '23514', message: 'violates check constraint' });
      const row = { id: id(next++), ...body };
      rows.push(row); return reply(201, [row]);
    }
    if (m === 'PATCH') { const hit = rows.filter((r) => match(r, u.searchParams)); hit.forEach((r) => Object.assign(r, JSON.parse(init.body))); return reply(200, hit); }
    if (m === 'DELETE') {
      const hit = rows.filter((r) => match(r, u.searchParams));
      if (table === 'categories' && hit.some((c) => t.products.some((p) => p.category_id === c.id))) return reply(409, { code: '23503', message: 'update or delete on table "categories" violates foreign key constraint' });
      t[table] = rows.filter((r) => !hit.includes(r));
      return reply(200, hit);
    }
    return reply(400, null);
  };
  const s = A.session({ url: BASE, apikey: 'svc', email: 'erp@app', password: 'pw', secret: SECRET, fetchImpl });
  return { s, t, files, calls };
}
function setup() {
  const { db } = openDb(':memory:');
  return { db, admin: db.prepare("SELECT * FROM users WHERE email='admin'").get() };
}
const audit = (db) => db.prepare("SELECT action FROM audit_log WHERE entity='sma' ORDER BY id").all().map((r) => r.action);

test('categories: added at the end, changed, moved, and not deleted while they still hold items', async () => {
  const { db, admin } = setup();
  const app = fakeApp({ categories: [{ id: id(1), name_en: 'Burgers', name_ar: 'برجر', sort_order: 1, is_active: true }] });
  await assert.rejects(M.addCategory(db, admin, { name_en: 'Drinks', name_ar: '' }, app.s), (e) => e.status === 400 && /Arabic name/.test(e.message));
  const c = await M.addCategory(db, admin, { name_en: 'Drinks', name_ar: 'مشروبات' }, app.s);
  assert.equal(c.sort_order, 2);
  await M.editCategory(db, admin, c.id, { name_en: 'Cold drinks', name_ar: 'مشروبات باردة', is_active: false }, app.s);
  assert.equal(app.t.categories[1].is_active, false);
  await M.move(db, admin, { category_id: c.id, dir: 'up' }, app.s);
  assert.deepEqual(app.t.categories.sort((a, b) => a.sort_order - b.sort_order).map((x) => x.name_en), ['Cold drinks', 'Burgers']);
  app.t.products.push({ id: id(9), category_id: id(1), name_en: 'Burger', price: 20, sort_order: 1 });
  await assert.rejects(M.deleteCategory(db, admin, id(1), app.s), (e) => e.status === 409 && /still has items/.test(e.message));
  await M.deleteCategory(db, admin, c.id, app.s);
  assert.equal(app.t.categories.length, 1);
  assert.deepEqual(audit(db), ['sma.category_add', 'sma.category_edit', 'sma.category_move', 'sma.category_delete']);
});

test('items: checked before anything reaches the app; a price change is logged with the old price; shown and points stay unless sent', async () => {
  const { db, admin } = setup();
  const app = fakeApp({ categories: [{ id: id(1), name_en: 'Burgers', sort_order: 1 }] });
  const ok = { category_id: id(1), name_en: 'Test burger', name_ar: 'برجر تجريبي', price: '25.50', calories: '650' };
  for (const bad of [{ price: '-1' }, { price: '1.234' }, { price: 'abc' }, { price: '' }, { calories: '12.5' }, { category_id: 'x' }, { name_en: '  ' }, { description_en: 'x'.repeat(1001) }]) {
    await assert.rejects(M.addItem(db, admin, { ...ok, ...bad }, app.s), (e) => e.status === 400, JSON.stringify(bad));
  }
  assert.equal(app.calls.length, 0, 'nothing reached the app');
  for (const good of ['19.99', '8.2', '0.29', 17.99]) assert.equal((await M.addItem(db, admin, { ...ok, price: good }, app.s)).price, Number(good), `${good} is a valid price`);
  app.t.products.length = 0; app.calls.length = 0;
  const p = await M.addItem(db, admin, ok, app.s);
  assert.equal(p.price, 25.5); assert.equal(p.calories, 650); assert.equal(p.is_active, true); assert.equal(p.earns_loyalty_points, true);
  app.t.products[0].earns_loyalty_points = false; // somebody decided this item earns nothing
  await M.editItem(db, admin, p.id, { ...ok, price: '27' }, app.s);
  assert.equal(app.t.products[0].price, 27);
  assert.equal(app.t.products[0].earns_loyalty_points, false, 'correcting a price did not turn points back on');
  await M.editItem(db, admin, p.id, { ...ok, price: '27', is_active: false }, app.s);
  assert.equal(app.t.products[0].is_active, false);
  const row = db.prepare("SELECT summary, details FROM audit_log WHERE action='sma.item_edit' ORDER BY id LIMIT 1").get();
  assert.match(row.summary, /25\.5 → 27/);
  assert.equal(JSON.parse(row.details).price_before, 25.5);
  await assert.rejects(M.editItem(db, admin, id(77), ok, app.s), (e) => e.status === 404);
});

test('sizes and add-ons: added, changed, deleted, and an item offers the groups chosen, in that order', async () => {
  const { db, admin } = setup();
  const app = fakeApp({ categories: [{ id: id(1), name_en: 'Burgers' }], products: [{ id: id(2), category_id: id(1), name_en: 'Burger', price: 20, sort_order: 1 }] });
  const v = await M.addSize(db, admin, id(2), { name_en: 'Large', name_ar: 'كبير', price: '25' }, app.s);
  await M.editSize(db, admin, v.id, { name_en: 'Large', name_ar: 'كبير', price: '26', is_active: false }, app.s);
  assert.equal(app.t.product_variants[0].price, 26);
  await assert.rejects(M.addGroup(db, admin, { name_en: 'Sauce', name_ar: 'صوص', min_select: '2', max_select: '1' }, app.s), (e) => e.status === 400);
  const g1 = await M.addGroup(db, admin, { name_en: 'Sauce', name_ar: 'صوص', min_select: '1', max_select: '' }, app.s);
  assert.equal(g1.is_required, true); assert.equal(g1.max_select, null);
  const g2 = await M.addGroup(db, admin, { name_en: 'Extras', name_ar: 'إضافات', min_select: '0', max_select: '3' }, app.s);
  const a = await M.addAddon(db, admin, g1.id, { name_en: 'Garlic', name_ar: 'ثوم', price: '2' }, app.s);
  await M.editAddon(db, admin, a.id, { name_en: 'Garlic', name_ar: 'ثوم', price: '3', is_active: true }, app.s);
  await M.setItemGroups(db, admin, id(2), { group_ids: [g2.id, g1.id] }, app.s);
  assert.deepEqual(app.t.product_modifier_groups.map((l) => [l.group_id, l.sort_order]), [[g2.id, 1], [g1.id, 2]]);
  await M.setItemGroups(db, admin, id(2), { group_ids: [g1.id] }, app.s);
  assert.deepEqual(app.t.product_modifier_groups.map((l) => [l.group_id, l.sort_order]), [[g1.id, 1]]);
  await M.deleteAddon(db, admin, a.id, app.s);
  await M.deleteSize(db, admin, v.id, app.s);
  await M.deleteGroup(db, admin, g2.id, app.s);
  assert.equal(app.t.modifiers.length + app.t.product_variants.length + app.t.modifier_groups.length, 1);
  assert.ok(audit(db).includes('sma.item_addons'));
});

test('items move within their own category only', async () => {
  const { db, admin } = setup();
  const app = fakeApp({ products: [
    { id: id(1), category_id: id(50), name_en: 'A', sort_order: 1 }, { id: id(2), category_id: id(50), name_en: 'B', sort_order: 2 },
    { id: id(3), category_id: id(60), name_en: 'C', sort_order: 1 }] });
  await M.move(db, admin, { product_id: id(2), dir: 'up' }, app.s);
  assert.deepEqual([1, 2, 3].map((n) => app.t.products.find((p) => p.id === id(n)).sort_order), [2, 1, 1]);
  await M.move(db, admin, { product_id: id(2), dir: 'up' }, app.s); // already first: nothing is sent
  assert.equal(app.calls.filter((c) => c.endsWith('reorder_products')).length, 1);
  await assert.rejects(M.move(db, admin, { product_id: id(2), dir: 'sideways' }, app.s), (e) => e.status === 400);
});

test('pictures: stored under a new name, the old one removed only when nothing else uses it, pasted pictures never touched', async () => {
  const { db, admin } = setup();
  const app = fakeApp({ products: [{ id: id(1), name_en: 'A', image_url: 'https://images.example.com/a.jpg' }, { id: id(2), name_en: 'B', image_url: null }] });
  await assert.rejects(M.setPicture(db, admin, id(1), { data: 'data:image/gif;base64,R0lGOD' }, app.s), (e) => e.status === 400);
  const r1 = await M.setPicture(db, admin, id(1), { data: PNG }, app.s);
  assert.match(r1.image_url, /^https:\/\/abcdefghijklmnopqrst\.supabase\.co\/storage\/v1\/object\/public\/product-images\/products\/\d+-[0-9a-f-]+\.png$/);
  assert.equal(app.files.size, 1);
  assert.ok(!app.calls.some((c) => c.startsWith('DELETE /storage')), 'the pasted picture was not ours to remove');
  app.t.products[1].image_url = r1.image_url; // B now shows the same file
  await M.setPicture(db, admin, id(1), { data: PNG }, app.s);
  assert.equal(app.files.size, 2, 'the old file stays: item B still uses it');
  await M.removePicture(db, admin, id(2), app.s);
  assert.equal(app.files.size, 1, 'nobody uses the first file now: it is removed');
  assert.equal(app.t.products[1].image_url, null);
  assert.deepEqual(audit(db), ['sma.item_picture', 'sma.item_picture', 'sma.item_picture_off']);
});

test('a refused change writes nothing to the ERP change log', async () => {
  const { db, admin } = setup();
  const app = fakeApp({ categories: [{ id: id(1), name_en: 'Burgers' }] });
  await assert.rejects(M.editCategory(db, admin, id(5), { name_en: 'X', name_ar: 'س' }, app.s), (e) => e.status === 404);
  await assert.rejects(M.deleteItem(db, admin, id(6), app.s), (e) => e.status === 404);
  assert.deepEqual(audit(db), []);
});
