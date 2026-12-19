'use strict';
// Customer insights rules (brief Part 10). Synthetic data only.
const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../src/crmcore');

test('phone normalisation (Part 10.2)', () => {
  for (const raw of ['0551234560', '00966551234560', '+966 0551234560', '٠٥٥١٢٣٤٥٦٠', '551234560', '966551234560'])
    assert.deepEqual(C.normalizePhone(raw), { kind: 'mobile', e164: '+966551234560' }, raw);
  assert.equal(C.normalizePhone('555555555').kind, 'suspect');
  assert.equal(C.normalizePhone('0550000001').kind, 'suspect');
  assert.equal(C.normalizePhone('0512345670').kind, 'suspect');
  assert.equal(C.normalizePhone('0138123456').kind, 'landline');
  assert.equal(C.normalizePhone('12345').kind, 'too_short');
  assert.equal(C.normalizePhone(null).kind, 'empty');
  assert.equal(C.normalizePhone('+44 7700 900123').kind, 'other');
  assert.equal(C.maskPhone('+966551234567'), '+966 5•• ••• 567');
  assert.equal(C.fileForm('+966551234567'), '966551234567');
});

test('shared customer key and encryption round trip; keys only from the environment', () => {
  const env = { CUSTOMER_KEY_SECRET: 'TEST-secret', CRM_PHONE_ENC_KEY: '22'.repeat(32) };
  const k = C.keysFromEnv(env);
  const h = C.phoneHash(k, '+966551234560');
  assert.match(h, /^[0-9a-f]{12}$/);
  const crypto = require('node:crypto');
  assert.equal(h, crypto.createHmac('sha256', 'TEST-secret').update('551234560').digest('hex').slice(0, 12), 'same key as the shared LazyWait store');
  assert.equal(h, require('../src/lwstore').customerKey('0551234560', 'TEST-secret'));
  const blob = C.encryptPhone(k, '+966551234560');
  assert.ok(!blob.includes('551234560'));
  assert.equal(C.decryptPhone(k, blob), '+966551234560');
  assert.throws(() => C.keysFromEnv({}), /CUSTOMER_KEY_SECRET/);
  assert.throws(() => C.keysFromEnv({ CUSTOMER_KEY_SECRET: 'x', CRM_PHONE_ENC_KEY: 'abc' }), /32 bytes/);
});

test('lifecycle stages (Part 10.3)', () => {
  const asOf = '2026-12-01';
  const ago = (n) => C.addDays(asOf, -n);
  let r = C.lifecycle([ago(60), ago(50), ago(40)], asOf);
  assert.deepEqual([r.stage, r.usualGap, r.cutoff, r.recency], ['at_risk', 10, 180, 40]);
  assert.equal(C.lifecycle([ago(20)], asOf).stage, 'new');
  r = C.lifecycle([ago(100)], asOf);
  assert.equal(r.usualGap, 33); assert.equal(r.stage, 'at_risk');
  assert.equal(C.lifecycle([ago(200)], asOf).stage, 'lapsed');
  assert.equal(C.lifecycle([ago(400), ago(5)], asOf).stage, 'reactivated');
  assert.equal(C.lifecycle([ago(90), ago(80), ago(70), ago(15)], asOf).stage, 'active');
  assert.equal(C.lifecycle([ago(90), ago(80), ago(70), ago(25)], asOf).stage, 'reduced');
});

test('measurement maths (Part 10.4)', () => {
  const r = C.lift({ returned1: 120, n1: 1000, returned2: 900, n2: 10000 });
  assert.equal(r.lift.toFixed(1), '3.0');
  assert.equal(r.low.toFixed(2), '0.91');
  assert.equal(r.high.toFixed(2), '5.09');
  assert.equal(r.verdict, 'more');
  assert.equal(C.lift({ returned1: 57, n1: 494, returned2: 35, n2: 367 }).verdict, 'unclear');
  assert.equal(C.lift({ returned1: 1, n1: 0, returned2: 1, n2: 5 }).available, false);
});

test('level draw is repeatable and balanced (Part 10.5)', () => {
  const ids = Array.from({ length: 1003 }, (_, i) => `TEST-${i}`);
  const a = C.drawLevels('C1-v1', ids), b = C.drawLevels('C1-v1', [...ids].reverse());
  assert.deepEqual([...a].sort(), [...b].sort());
  const sizes = Array(10).fill(0); for (const l of a.values()) sizes[l - 1]++;
  assert.ok(Math.max(...sizes) - Math.min(...sizes) <= 1);
  const other = C.drawLevels('C2-v1', ids);
  assert.ok(ids.some((id) => a.get(id) !== other.get(id)));
  const sized = C.drawSized('C4-v1', ids.slice(0, 873), [500, null]);
  const s4 = [0, 0]; for (const l of sized.values()) s4[l - 1]++;
  assert.deepEqual(s4, [500, 373]);
});

test('order kinds, channels, shared numbers, favourite meal, validity', () => {
  assert.equal(C.orderKind({ status: 'paid', total: 40 }), 'sale');
  assert.equal(C.orderKind({ status: 'paid', total: 0 }), 'zero');
  assert.equal(C.orderKind({ status: 'void', total: 32 }), 'void');
  assert.equal(C.orderChannel({ payments: [{ method: 'Locate' }], order_type: 'pickup' }), 'delivery_app');
  assert.equal(C.orderChannel({ order_type: 'pickup' }), 'pickup');
  assert.equal(C.orderChannel({ order_type: 'delivery' }), 'own_delivery');
  assert.equal(C.orderChannel({ order_type: 'TEST Driver Name' }), 'unknown');
  assert.equal(C.topChannel(['pickup', 'delivery_app', 'pickup']), 'pickup');
  assert.equal(C.topChannel(['pickup', 'delivery_app']), 'pickup');
  assert.equal(C.isShared({ orders: 2000, activeDays: 900 }), true);
  assert.equal(C.isShared({ orders: 60, activeDays: 10 }), true);
  assert.equal(C.isShared({ orders: 50, activeDays: 10 }), false);
  assert.equal(C.isShared({ orders: 5000, activeDays: 900, manual: false }), false);
  const cat = (id) => ({ M1: 'Meals', M2: 'sandwich', D1: 'Drinks' })[id];
  assert.equal(C.favouriteMeal([{ menu_item_id: 'D1', quantity: 9 }, { menu_item_id: 'M2', quantity: 2 }, { menu_item_id: 'M1', quantity: 2 }], cat), 'M1');
  assert.equal(C.favouriteMeal([{ menu_item_id: 'D1', quantity: 9 }], cat), null);
  assert.deepEqual(C.validUntil('2026-11-11'), { date: '2026-11-24', ar: '24 نوفمبر', en: '24 Nov' });
  assert.equal(C.riyadhDay('2026-11-20T22:30:00Z'), '2026-11-21');
  assert.deepEqual(C.quintiles([1, 2, 3, 4, 5, 5, 5, 5, 9, 10]), [1, 1, 2, 2, 3, 3, 3, 3, 5, 5]);
});
