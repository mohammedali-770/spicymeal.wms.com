'use strict';
// Delivery drivers (LazyWait): classification rules. Ported from the stand-alone tracker's tests/test_classify.py, plus the
// cases of rules version 2026-12-erp-v1 (brief section 8.1). Synthetic orders only.
const test = require('node:test');
const assert = require('node:assert/strict');
const R = require('../src/dtrules');

const order = (ty, src = 'LAZYWAITPOS', cashier = 'SYNTH STAFF', payments = [], total = 40) => ({ order_type: ty, source: src, cashier, payments, total });
const LOCATE = [{ method: 'Online - Locate' }];
const LOCATE_OLD = [{ payment_type_id: 'ONLINE_CARD_Locate', name_lan_p: 'Online - Locate' }];
const CASH = [{ method: 'CASH', is_cash: true }];
const cf = (o) => { const r = R.classify(o); return [r.cls, r.flag]; };
const cls = (o) => R.classify(o).cls;

test('LOC: Deliverect paid through Locate, and (new) the Locate source', () => {
  assert.equal(cls(order('delivery', 'DELIVERECT', '', LOCATE)), 'LOC');
  assert.equal(cls(order('توصيل', 'DELIVERECT', '', LOCATE_OLD)), 'LOC');
  assert.equal(cls(order('delivery', 'Locate', '', [])), 'LOC');                 // brief 8.1: Locate + delivery → LOC
});

test('Deliverect without Locate is UNK with a flag', () => {
  assert.deepEqual(cf(order('delivery', 'DELIVERECT', '', [{ payment_type_id: 'ONLINE_CARD_Jahez', name_lan_p: 'Online - Jahez' }])), ['UNK', 'deliverect_other_channel']);
  assert.deepEqual(cf(order('delivery', 'DELIVERECT', '', [])), ['UNK', 'deliverect_no_channel']);
});

test('LazyWait app indicators', () => {
  assert.equal(cls(order('delivery', 'LWAPI', '', CASH)), 'LWA');
  assert.equal(cls(order('delivery', 'LAZYWAITPOS', 'STAFF', [{ method: 'LazyWait App' }])), 'LWA');
  assert.deepEqual(cf(order('delivery', 'LWAPI', 'SYNTH STAFF', CASH)), ['UNK', 'staff_generic_delivery']);   // staff touched it
  assert.deepEqual(cf(order('delivery', 'LWAPI', '', LOCATE)), ['OTH', 'conflict']);
  // the Spicy Meal app's own name follows the same rules
  assert.equal(cls(order('delivery', 'Spicy Meal App', '', CASH)), 'LWA');
  assert.deepEqual(cf(order('delivery', 'Spicy Meal App', 'SYNTH STAFF', CASH)), ['UNK', 'staff_generic_delivery']);
  assert.deepEqual(cf({ order_type: 'delivery', source: 'Spicy Meal App' }), ['UNK', 'app_check_missing']);
  // the order detail was not read: never guess that it is an app order
  assert.deepEqual(cf({ order_type: 'delivery', source: 'LWAPI' }), ['UNK', 'app_check_missing']);
});

test('Generic delivery entered by staff, and (new) call-center deliveries, are UNK', () => {
  assert.deepEqual(cf(order('Delivery', 'LAZYWAITPOS', 'STAFF', CASH)), ['UNK', 'staff_generic_delivery']);
  assert.deepEqual(cf(order('delivery', 'LW_CC', 'STAFF')), ['UNK', 'staff_generic_delivery']);              // brief 8.1
  assert.deepEqual(cf({ order_type: 'delivery', source: 'LW_CC' }), ['UNK', 'staff_generic_delivery']);
});

test('Pickup and in-store variants, including (new) dine_in', () => {
  for (const t of ['pickup', 'PICKUP', ' Pickup ', 'استلام', 'سفري', 'takeaway', 'Take Away', 'dine in', 'Dine-In', 'dine_in', 'محلي', 'table', 'طاولة']) {
    assert.equal(cls(order(t)), 'PCK', t);
  }
  assert.equal(cls(order('pickup', 'DELIVERECT', '', LOCATE)), 'PCK');
  assert.equal(cls(order('pickup', 'Locate', '', [])), 'PCK');
});

test('Driver names', () => {
  for (const t of ['محمد علي', 'علي النشمي ', ' فهد  العتيبي ', 'jumahir', 'علي 1', "O'Neil Ali", 'عبد-الله']) {
    assert.deepEqual(cf(order(t)), ['DRV', null], t);
  }
  const r = R.classify(order(' محمد علي '));                                     // brief 8.1: outer spaces only are removed
  assert.equal(r.cls, 'DRV');
  assert.equal(r.driver, 'محمد علي');
});

test('Channel words and symbols are OTH', () => {
  for (const t of ['Jahez', 'Test driver', 'free', 'Locate', 'Mrsool Ali', 'كريم', 'تطبيق', 'a@b', 'x'.repeat(41), 'one two three four five six', 'علي (جديد)', '']) {
    assert.deepEqual(cf(order(t)), ['OTH', 'unidentified_type'], JSON.stringify(t));
  }
  assert.equal(cls(order('محمد كريم')), 'DRV');      // كريم is also a given name: only the whole value is excluded
  assert.equal(cls(order('كريم')), 'OTH');
});

test('A driver name on an aggregator order is a conflict', () => {
  for (const o of [order('محمد علي', 'DELIVERECT', ''), order('محمد علي', 'LAZYWAITPOS', 'STAFF', LOCATE), order('محمد علي', 'Locate', '')]) {
    assert.deepEqual(cf(o), ['OTH', 'conflict']);
  }
});

const PHONE_VARIANTS = ['0551234567', '055 123 4567', '055-123-4567', '055.123.4567', '+966 55 123 4567', '00966551234567', '(055) 123-4567',
  '055 1234', '٠٥٥ ١٢٣ ٤٥٦٧', '٠٥٥١٢٣٤٥٦٧', '۰۵۵ ۱۲۳ ۴۵۶۷', '٠٥٥-123-4567', ' 055 123 4567 ', '٩٦٦ ٥٥ ١٢٣ ٤٥٦٧', '٠٥٥ ١٢٣ ٤٥٦٧ علي'];
const ORDINARY_NAMES = ['محمد علي', 'محمد علي 1', 'محمد علي 12', 'علي 123456', "O'Neil Ali 7", 'عبد-الله 3', 'فهد  العتيبي', 'أحمد ٣', 'علي ١٢٣', '٣ ٢ ١ علي'];

test('Privacy guard: phone-like order types are OTH and masked', () => {
  for (const v of PHONE_VARIANTS) {
    assert.ok(R.digitCount(v) >= R.PHONE_MIN_DIGITS, v);
    const r = R.classify(order(v));
    assert.deepEqual([r.cls, r.flag, r.driver], ['OTH', 'phone_like_type', null], v);
    assert.doesNotMatch(r.type, /\p{Nd}/u, v);
  }
  assert.equal(R.classify(order('0551234567')).type, '#');                        // brief 8.1
  assert.equal(R.classify(order('٠٥٥١٢٣٤٥٦٧')).type, '#');
  assert.deepEqual(cf(order('0551234567', 'DELIVERECT', '')), ['OTH', 'phone_like_type']);
  assert.equal(cls(order('pickup')), 'PCK');
  assert.deepEqual(cf(order('Jahez 2')), ['OTH', 'unidentified_type']);
});

test('Privacy guard leaves ordinary names alone', () => {
  for (const v of ORDINARY_NAMES) {
    assert.ok(R.digitCount(v) < R.PHONE_MIN_DIGITS, v);
    assert.deepEqual(cf(order(v)), ['DRV', null], v);
  }
  assert.equal(R.digitCount('123456'), 6);
  assert.equal(R.digitCount('1234567'), 7);
  assert.equal(R.digitCount(null), 0);
});

test('maskDigits turns every digit run into one mark', () => {
  assert.equal(R.maskDigits('+966 55 123 4567'), '+# # # #');
  assert.equal(R.maskDigits('٠٥٥-١٢٣-٤٥٦٧'), '#-#-#');
  assert.equal(R.maskDigits('abc'), 'abc');
  assert.equal(R.maskDigits(null), '');
  assert.equal(R.maskDigits('a1b22c333', '*'), 'a*b*c*');
});

test('Missing fields', () => {
  assert.equal(cls({}), 'OTH');
  assert.equal(cls({ order_type: null, source: null }), 'OTH');
});

test('Status codes', () => {
  assert.deepEqual(['paid', 'unpaid', 'void', 'refunded', 'pending', undefined].map(R.statusCode), ['P', 'O', 'V', 'R', 'U', 'U']);
});

test('Exact names: five similar names stay five drivers; real look-alikes stay apart', () => {
  const FIVE = ['محمد علي', 'محمد العلي', 'محمد على', 'محمدعلي', 'محمد علي 1'];                // brief 8.1
  assert.equal(new Set(FIVE.map((n) => R.classify(order(n)).driver)).size, 5);
  const REAL = [['محمد إبراهيم', 'محمد ابراهيم', 'محمدابراهيم', 'محمد  ابراهيم'], ['جماهير', 'جومهاري', 'جومحير', 'جومهير', 'جوماهير', 'jumahir'],
    ['عبدالراضي', 'عبد الراضي', 'عبد الراضى'], ['علي النشمي', 'علي نشمي'], ['خضر  الزاير', 'خضر الزاير']];
  for (const group of REAL) {
    const names = group.map((n) => R.classify(order(n)).driver);
    assert.deepEqual(names, group);                       // exactly as typed, inner double spaces kept
    assert.equal(new Set(names).size, group.length);
  }
  // letter forms are never normalised
  assert.equal(new Set(['إبراهيم', 'ابراهيم', 'إحمد', 'احمة'].map((n) => R.classify(order(n)).driver)).size, 4);
});

test('Similar-name pairs are suggestions only', () => {
  const FIVE = ['محمد علي', 'محمد العلي', 'محمد على', 'محمدعلي', 'محمد علي 1'];
  const pairs = R.similarPairs(FIVE);
  assert.ok(pairs.length >= 3);
  for (const p of pairs) { assert.ok(FIVE.includes(p.a) && FIVE.includes(p.b) && p.a !== p.b); }
  const reasons = Object.fromEntries(R.similarPairs(['محمد إبراهيم', 'محمد ابراهيم', 'عبدالراضي', 'عبد الراضى']).map((p) => [`${p.a}|${p.b}`, p.reason]));
  assert.equal(reasons['محمد إبراهيم|محمد ابراهيم'] || reasons['محمد ابراهيم|محمد إبراهيم'], 'same_letters');
  assert.ok(Object.keys(reasons).some((k) => k.includes('عبدالراضي') && k.includes('عبد الراضى')));
});

test('Personal data is dropped from an order before anything else sees it', () => {
  const raw = { order_ref: 'r1', order_number: 'CC1', date: '2026-11-05T10:00:00Z', branch_id: 'b1', status: 'paid', order_type: 'delivery', source: 'LWAPI',
    total: 50, customer_name: 'SYNTH CUSTOMER', customer_phone: '0550000000', cashier: 'SYNTH CASHIER', notes: 'call me', address: 'street', items: [{ name: 'x' }],
    payments: [{ method: 'CASH', amount: 50, is_cash: true }] };
  const c = R.cleanOrder(raw);
  const s = JSON.stringify(c);
  for (const bad of ['SYNTH CUSTOMER', '0550000000', 'SYNTH CASHIER', 'call me', 'street', 'items']) assert.ok(!s.includes(bad), bad);
  assert.equal(c.staff_present, true);
  assert.equal(R.classify(c).cls, 'UNK');
});

test('Days and slots (Asia/Riyadh)', () => {
  assert.equal(R.opDate('2026-11-05T20:59:59Z'), '2026-11-05');
  assert.equal(R.opDate('2026-11-05T21:00:00Z'), '2026-11-06');                   // 00:00 Riyadh
  assert.equal(new Date(R.slotAt('2026-11-05', '13:00')).toISOString(), '2026-11-05T10:00:00.000Z');
  assert.equal(new Date(R.slotAt('2026-11-05', '00:00')).toISOString(), '2026-11-05T21:00:00.000Z');
  assert.equal(new Date(R.slotAt('2026-11-05', '01:00')).toISOString(), '2026-11-05T22:00:00.000Z');
  assert.equal(R.cutoff('2026-11-05', '01:00'), R.dayEnd('2026-11-05'));           // the 01:00 snapshot holds the whole day only
  assert.deepEqual(R.resolveSlot(Date.parse('2026-11-05T22:05:00Z')), { op_date: '2026-11-05', slot: '01:00' });
  assert.deepEqual(R.resolveSlot(Date.parse('2026-11-05T10:03:00Z')), { op_date: '2026-11-05', slot: '13:00' });
  assert.equal(R.resolveSlot(Date.parse('2026-11-05T23:30:00Z')), null);          // 02:30: no slot
  assert.equal(R.snapshotKind(600, 'schedule'), 'live');
  assert.equal(R.snapshotKind(1500, 'schedule'), 'late');
  assert.equal(R.snapshotKind(4000, 'schedule'), 'recovered');
  assert.equal(R.snapshotKind(30, 'manual'), 'manual');
  assert.equal(R.snapshotKind(30, 'recovery'), 'recovered');
  const s = (status, kind, at) => ({ status, kind, retrieved_at: at });
  assert.deepEqual(R.canonical([s('partial', 'live', '1'), s('success', 'recovered', '2')]), s('success', 'recovered', '2'));
  assert.deepEqual(R.canonical([s('success', 'late', '1'), s('success', 'live', '0')]), s('success', 'live', '0'));
  assert.deepEqual(R.canonical([s('success', 'live', '1'), s('success', 'live', '3')]), s('success', 'live', '3'));
});
