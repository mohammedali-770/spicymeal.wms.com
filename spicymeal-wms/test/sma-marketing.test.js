'use strict';
// The app's banners and promo codes changed from the ERP, as the app's ERP account, every change logged.
// Uses the fake app in test/smafake.js; no network, data made up.
const test = require('node:test');
const assert = require('node:assert/strict');
const { openDb } = require('../src/db');
const K = require('../src/smamarketing');
const { fakeApp, id, PNG } = require('./smafake');

function setup() {
  const { db } = openDb(':memory:');
  return { db, admin: db.prepare("SELECT * FROM users WHERE email='admin'").get() };
}
const audit = (db) => db.prepare("SELECT action FROM audit_log WHERE entity='sma' ORDER BY id").all().map((r) => r.action);

test('Riyadh date and time from the form is stored as the right moment', () => {
  assert.equal(K.riyadhTime('2026-12-24T18:00'), '2026-12-24T15:00:00.000Z');
  assert.equal(K.riyadhTime(''), null);
  assert.throws(() => K.riyadhTime('24/12/2026'), (e) => e.status === 400);
});

test('banners: added with a picture at the end, changed, moved, switched off, picture replaced, deleted with its file', async () => {
  const { db, admin } = setup();
  const app = fakeApp({ products: [{ id: id(5), name_en: 'Burger' }], homepage_banners: [{ id: id(1), title_en: 'Old', image_url: 'https://x.example/a.png', sort_order: 1, is_active: true }] });
  await assert.rejects(K.addBanner(db, admin, { title_en: 'No picture' }, app.s), (e) => e.status === 400 && /picture/.test(e.message));
  await assert.rejects(K.addBanner(db, admin, { data: PNG, action_type: 'product', action_value: id(9) }, app.s), (e) => e.status === 404);
  await assert.rejects(K.addBanner(db, admin, { data: PNG, starts_at: '2026-12-25T10:00', ends_at: '2026-12-24T10:00' }, app.s), (e) => e.status === 400 && /after the start/.test(e.message));
  assert.equal(app.files.size, 0, 'nothing stored when the form is wrong');
  const b = await K.addBanner(db, admin, { title_en: 'Winter', title_ar: 'شتاء', data: PNG, action_type: 'product', action_value: id(5), starts_at: '2026-12-24T18:00' }, app.s);
  assert.equal(b.sort_order, 2);
  assert.equal(b.starts_at, '2026-12-24T15:00:00.000Z');
  assert.equal(app.files.size, 1);
  assert.match(b.image_url, /\/storage\/v1\/object\/public\/banner-images\/banners\//);
  assert.equal(b.storage_path, [...app.files][0].replace('banner-images/', ''));

  await K.editBanner(db, admin, b.id, { title_en: 'Winter deals', action_type: 'none' }, app.s);
  const row = app.t.homepage_banners.find((x) => x.id === b.id);
  assert.equal(row.action_value, null);
  assert.equal(row.is_active, true, 'editing without the switch keeps it on');

  await K.moveBanner(db, admin, b.id, { dir: 'up' }, app.s);
  assert.deepEqual(app.t.homepage_banners.sort((x, y) => x.sort_order - y.sort_order).map((x) => x.title_en), ['Winter deals', 'Old']);

  await K.setBannerOn(db, admin, b.id, { active: false }, app.s);
  assert.equal(row.is_active, false);

  const first = [...app.files][0];
  await K.setBannerPicture(db, admin, b.id, { data: PNG }, app.s);
  assert.equal(app.files.size, 1);
  assert.notEqual([...app.files][0], first, 'the old file is removed');

  await K.deleteBanner(db, admin, b.id, app.s);
  assert.equal(app.files.size, 0);
  assert.equal(app.t.homepage_banners.length, 1);
  assert.deepEqual(audit(db), ['sma.banner_add', 'sma.banner_edit', 'sma.banner_move', 'sma.banner_off', 'sma.banner_picture', 'sma.banner_delete']);
});

test('promo codes: checked like the app, added, changed, switched off; a taken or used code is refused in words', async () => {
  const { db, admin } = setup();
  const app = fakeApp({ coupons: [{ id: id(1), code: 'USED10', type: 'fixed', value: 10, is_active: true, used: true, usage_count: 3 }] });
  const bad = [
    [{ code: 'ab', type: 'fixed', value: 5 }, /3 to 32/],
    [{ code: 'NO SPACE', type: 'fixed', value: 5 }, /3 to 32/],
    [{ code: 'TEN', type: 'percentage', value: 120 }, /100 at most/],
    [{ code: 'TEN', type: 'fixed', value: 0 }, /more than 0/],
    [{ code: 'TEN', type: 'fixed', value: 5, usage_limit: '0' }, /whole number/],
    [{ code: 'TEN', type: 'gift', value: 5 }, /percentage or a fixed/],
    [{ code: 'TEN', type: 'fixed', value: '1.234' }, /at most 2 decimals/],
  ];
  for (const [body, msg] of bad) await assert.rejects(K.addCoupon(db, admin, body, app.s), (e) => e.status === 400 && msg.test(e.message), JSON.stringify(body));
  const odd = await K.addCoupon(db, admin, { code: 'ODD', type: 'percentage', value: '8.2', min_order_amount: '19.99' }, app.s);
  assert.equal(odd.value, 8.2); assert.equal(odd.min_order_amount, 19.99); // 8.2 * 100 is not a whole number in floating point
  const c = await K.addCoupon(db, admin, { code: 'riyadh15', type: 'percentage', value: '15', max_discount_amount: '30', usage_limit: '100', ends_at: '2026-12-31T23:59' }, app.s);
  assert.equal(c.code, 'RIYADH15');
  assert.equal(c.min_order_amount, 0);
  assert.equal(c.is_active, true);
  await assert.rejects(K.addCoupon(db, admin, { code: 'RIYADH15', type: 'fixed', value: 5 }, app.s), (e) => e.status === 409 && /already exists/.test(e.message));
  await K.editCoupon(db, admin, c.id, { code: 'RIYADH15', type: 'fixed', value: '20', max_discount_amount: '30' }, app.s);
  const row = app.t.coupons.find((x) => x.id === c.id);
  assert.equal(row.type, 'fixed');
  assert.equal(row.max_discount_amount, null, 'a fixed amount has no most-off amount');
  await assert.rejects(K.editCoupon(db, admin, id(1), { code: 'NEW10', type: 'fixed', value: 10 }, app.s), (e) => e.status === 409 && /cannot be renamed/.test(e.message));
  await K.setCouponOn(db, admin, id(1), { active: false }, app.s);
  assert.equal(app.t.coupons[0].is_active, false);
  assert.deepEqual(audit(db), ['sma.coupon_add', 'sma.coupon_add', 'sma.coupon_edit', 'sma.coupon_off']);
});

test('promo codes: a first-order gift never makes an order free, and only one is on at a time', async () => {
  const { db, admin } = setup();
  const app = fakeApp({});
  const gift = (over) => ({ code: 'FIRST', type: 'fixed', value: 10, min_order_amount: 40, first_order_only: true, ...over });
  for (const bad of [{ min_order_amount: 10 }, { min_order_amount: '' }, { type: 'percentage', value: 100 }]) {
    await assert.rejects(K.addCoupon(db, admin, gift(bad), app.s), (e) => e.status === 400 && /cannot make an order free/.test(e.message), JSON.stringify(bad));
  }
  const a = await K.addCoupon(db, admin, gift(), app.s);
  assert.equal(a.first_order_only, true);
  await assert.rejects(K.addCoupon(db, admin, gift({ code: 'FIRST2' }), app.s), (e) => e.status === 409 && /Another first-order gift/.test(e.message));
  await K.setCouponOn(db, admin, a.id, { active: false }, app.s);
  await K.addCoupon(db, admin, gift({ code: 'FIRST2' }), app.s);
  await assert.rejects(K.setCouponOn(db, admin, a.id, { active: true }, app.s), (e) => e.status === 409 && /Another first-order gift/.test(e.message));
  await K.editCoupon(db, admin, a.id, { code: 'FIRST', type: 'fixed', value: 12, min_order_amount: 40 }, app.s);
  assert.equal(app.t.coupons[0].first_order_only, true, 'a form that does not send it leaves it alone');
});
