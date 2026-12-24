'use strict';
// Branch POS, stage 1: tills, linking an iPad, offline sync (sent twice, stored once), the checks on each order, and the
// sales and shift screens. All test data is made up and marked TEST.
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { openDb } = require('../src/db');
const POS = require('../src/pos');

function setup() {
  const { db } = openDb(':memory:');
  const user = (email) => db.prepare('SELECT * FROM users WHERE email=?').get(email);
  const branches = db.prepare("SELECT b.id, b.branch_name, u.email FROM branches b JOIN users u ON u.branch_id=b.id AND u.role='BRANCH' ORDER BY b.id").all();
  const [b1, b2] = branches;
  db.prepare(`INSERT INTO lw_menu_items (menu_item_id, name_en, name_ar, category_en, category_ar, prices, seen_at) VALUES (?,?,?,?,?,?,?)`)
    .run('TEST-M1', 'TEST Shawarma', 'TEST شاورما', 'TEST Sandwiches', null, JSON.stringify([{ price_id: 'P1', size: 'Regular', price: 10 }, { price_id: 'P2', size: 'Large', price: 13.04 }]), '2026-12-19T01:00:00.000Z');
  db.prepare(`INSERT INTO lw_menu_items (menu_item_id, name_en, prices, seen_at) VALUES ('TEST-M2', 'TEST no price', '[]', '2026-12-19T01:00:00.000Z')`).run();
  // the first cashier of the first branch gets id 1, which order() and the shifts below use
  const cashier = POS.createCashier(db, user('admin'), { branch_id: b1.id, name: 'TEST Cashier One' });
  // the first discount of the list gets id 1, which order() uses
  require('../src/posmenu').saveDiscount(db, user('admin'), { name_en: 'TEST 2 off', kind: 'AMOUNT', amount_h: 200 });
  return { db, cashier, admin: user('admin'), cfo: user('cfo'), acc: user('accounts'), br1: user(b1.email), br2: user(b2.email), b1, b2 };
}

const req = (key) => ({ headers: { 'x-pos-terminal': key } });
function linked(db, admin, branchUser, branchId, letter = 'A') {
  const { id, code } = POS.createTerminal(db, admin, { branch_id: branchId, letter, name: `TEST iPad ${letter}` });
  const { key } = POS.pair(db, branchUser, { code: code.toLowerCase().replace(/(.{4})/, '$1-') });
  return { id, key };
}
const order = (seq, over = {}) => {
  const lines = [{ menu_item_id: 'TEST-M1', price_id: 'P1', name_en: 'TEST Shawarma', size: 'Regular', qty: 2, unit_price_h: 1150, addons: [{ name: 'TEST cheese', price_h: 200 }], total_h: 2700 }];
  const o = { uuid: crypto.randomUUID(), seq, cashier_id: 1, order_type: 'PICKUP', status: 'PAID', created_at: '2026-12-20T09:15:00.000Z', lines,
    subtotal_h: 2700, discount_h: 200, discount_id: 1, total_h: 2500, vat_h: 326, payments: [{ method: 'CASH', amount_h: 2000 }, { method: 'CARD', brand: 'Mada', amount_h: 500 }], ...over };
  return o;
};

test('pos: a till is added with a one-time code, an iPad of that branch links once, and only its key works', () => {
  const { db, admin, cfo, acc, br1, br2, b1 } = setup();
  assert.throws(() => POS.createTerminal(db, acc, { branch_id: b1.id, letter: 'A' }), /administrator and the CFO/);
  assert.throws(() => POS.createTerminal(db, cfo, { branch_id: b1.id, letter: 'AB' }), /one letter/);
  const t = POS.createTerminal(db, cfo, { branch_id: b1.id, letter: 'a' });
  assert.match(t.code, /^[A-HJ-NP-Z2-9]{8}$/);
  assert.throws(() => POS.createTerminal(db, cfo, { branch_id: b1.id, letter: 'A' }), /already has a till A/);
  assert.throws(() => POS.pair(db, br2, { code: t.code }), /this till’s branch/, 'another branch cannot link it');
  const { key, terminal } = POS.pair(db, br1, { code: t.code });
  assert.equal(terminal.letter, 'A');
  assert.throws(() => POS.pair(db, br1, { code: t.code }), /wrong or has expired/, 'the code works once');
  const row = db.prepare('SELECT * FROM pos_terminals WHERE id=?').get(t.id);
  assert.notEqual(row.key_hash, key, 'only the hash of the key is kept');
  assert.throws(() => POS.bootstrap(db, br1, req('0'.repeat(64))), /not linked/);
  assert.throws(() => POS.bootstrap(db, br2, req(key)), /this till’s branch/);
  const boot = POS.bootstrap(db, br1, req(key));
  assert.equal(boot.last_seq, 0);
  assert.deepEqual(boot.menu.items.map((i) => i.menu_item_id), ['TEST-M1'], 'an item with no price is left out');
  assert.deepEqual(boot.menu.items[0].sizes.map((s) => s.price_h), [1150, 1500]);
  // a new code links a replacement iPad; switching the till off stops the key at once
  const c2 = POS.newPairCode(db, admin, t.id);
  const k2 = POS.pair(db, admin, { code: c2.code }).key;
  assert.throws(() => POS.bootstrap(db, br1, req(key)), /not linked/, 'the old iPad stops working');
  POS.setTerminalActive(db, admin, t.id, { active: false });
  assert.throws(() => POS.bootstrap(db, br1, req(k2)), /not linked/);
  assert.equal(POS.listTerminals(db, acc).terminals[0].active, false);
});

test('pos: a batch sent twice is stored once; a wrong order is refused on its own; void needs a reason', () => {
  const { db, admin, acc, br1, b1 } = setup();
  const { key } = linked(db, admin, br1, b1.id, 'B');
  const shift = { uuid: crypto.randomUUID(), cashier_id: 1, opened_at: '2026-12-20T08:00:00.000Z', opening_cash_h: 50000 };
  const o1 = order(1, { shift_uuid: shift.uuid }), o2 = order(2, { shift_uuid: shift.uuid, order_type: 'DELIVERY', customer_phone: '0500000000' });
  const bad = order(3, { vat_h: 300 });
  let r = POS.sync(db, br1, req(key), { shifts: [shift], orders: [o1, o2, bad] });
  assert.deepEqual(r.accepted.map((a) => a.result), ['added', 'added', 'added']);
  assert.deepEqual(r.rejected.map((x) => x.error), ['The VAT is not 15% of the total']);
  assert.equal(r.last_seq, 2);
  r = POS.sync(db, br1, req(key), { shifts: [shift], orders: [o1, o2] });
  assert.deepEqual(r.accepted.map((a) => a.result), ['duplicate', 'duplicate', 'duplicate'], 'sent again: nothing doubles');
  assert.equal(db.prepare('SELECT COUNT(*) n FROM pos_orders').get().n, 2);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM pos_payments').get().n, 4);
  // same receipt number with a different order: refused
  r = POS.sync(db, br1, req(key), { orders: [order(1)] });
  assert.match(r.rejected[0].error, /B1 is already used/);
  // the checks
  const err = (over) => POS.sync(db, br1, req(key), { orders: [order(9, over)] }).rejected[0]?.error;
  assert.match(err({ lines: [{ ...order(9).lines[0], total_h: 2600 }] }), /Line 1 does not add up/);
  assert.match(err({ subtotal_h: 2800 }), /subtotal/);
  assert.match(err({ total_h: 2600 }), /subtotal less the discount/);
  assert.match(err({ payments: [{ method: 'CASH', amount_h: 2400 }] }), /payments do not add up/);
  assert.match(err({ order_type: 'TAKEAWAY' }), /order type/);
  assert.match(err({ created_at: 'yesterday' }), /order time/);
  // void: needs a reason, only from PAID, and only once
  assert.match(POS.sync(db, br1, req(key), { orders: [{ ...o1, status: 'VOIDED', status_cashier_id: 1 }] }).rejected[0].error, /Write why/);
  // only on the sale's business day (04:00 to 04:00): a void at 05:00 Riyadh the next day goes to the office
  assert.match(POS.sync(db, br1, req(key), { orders: [{ ...o1, status: 'VOIDED', status_cashier_id: 1, status_reason: 'TEST late', status_at: '2026-12-21T02:00:00.000Z' }] }).rejected[0].error, /same business day/);
  r = POS.sync(db, br1, req(key), { orders: [{ ...o1, status: 'VOIDED', status_cashier_id: 1, status_reason: 'TEST customer left', status_at: '2026-12-20T10:00:00.000Z' }] });
  assert.equal(r.accepted[0].result, 'updated');
  assert.match(POS.sync(db, br1, req(key), { orders: [{ ...o1, status: 'REFUNDED', status_cashier_id: 1, status_reason: 'TEST' }] }).rejected[0].error, /already voided/);
  assert.throws(() => db.prepare('DELETE FROM pos_orders').run(), /never deleted/);
  // the shift closes; the screens add it up
  assert.match(POS.sync(db, br1, req(key), { shifts: [{ ...shift, opened_at: '2026-12-20T02:00:00.000Z', closed_at: '2026-12-20T05:00:00.000Z', closed_cashier_id: 1, cash_counted_h: 0 }] }).rejected[0].error, /ends before it starts/, 'against the stored start, not the one sent');
  POS.sync(db, br1, req(key), { shifts: [{ ...shift, closed_at: '2026-12-20T16:00:00.000Z', closed_cashier_id: 1, cash_counted_h: 51900, note: 'TEST 1 short' }] });
  const sales = POS.sales(db, acc, { from: '2026-12-20', to: '2026-12-20' });
  assert.equal(sales.totals.orders, 1, 'the voided order is not a sale');
  assert.equal(sales.totals.total_h, 2500);
  assert.deepEqual(sales.totals.by_method, { CASH: 2000, CARD: 500, OTHER: 0 });
  assert.equal(sales.totals.voided, 1);
  const s = POS.shifts(db, acc, { from: '2026-12-20', to: '2026-12-20' }).shifts[0];
  assert.deepEqual([s.cash_expected_h, s.cash_counted_h, s.diff_h, s.orders], [52000, 51900, -100, 1]);
  const d = POS.orderDetail(db, acc, sales.orders.find((x) => x.status === 'PAID').id);
  assert.equal(d.lines[0].addons[0].name, 'TEST cheese');
  assert.throws(() => POS.sales(db, br1, {}), /accountants can see/);
});

test('pos: a discount is checked like the till checks it: never more than its rule gives, minimum spend, its days and its branches', () => {
  const { db, admin, br1, b1, b2 } = setup();
  const PM = require('../src/posmenu');
  const { key } = linked(db, admin, br1, b1.id);
  const pct = PM.saveDiscount(db, admin, { name_en: 'TEST 10%', kind: 'PERCENT', percent_bp: 1000 }).id;
  const spend = PM.saveDiscount(db, admin, { name_en: 'TEST 5 off 50', kind: 'AMOUNT', amount_h: 500, min_spend_h: 5000 }).id;
  const dated = PM.saveDiscount(db, admin, { name_en: 'TEST January', kind: 'PERCENT', percent_bp: 500, valid_from: '2027-01-01', valid_to: '2027-01-31' }).id;
  const other = PM.saveDiscount(db, admin, { name_en: 'TEST branch two', kind: 'PERCENT', percent_bp: 500, branch_ids: [b2.id] }).id;
  const err = (over) => POS.sync(db, br1, req(key), { orders: [order(1, over)] }).rejected[0]?.error;
  const with_ = (discount_id, discount_h, over = {}) => ({ discount_id, discount_h, total_h: 2700 - discount_h, vat_h: POS.internal.vatOf(2700 - discount_h), payments: [{ method: 'CASH', amount_h: 2700 - discount_h }], ...over });
  assert.match(err(with_(pct, 300)), /more than TEST 10% gives/, '10% of 27.00 is 2.70, not 3.00');
  assert.match(err(with_(spend, 500)), /at least 50.00 SAR/);
  assert.match(err(with_(dated, 135)), /not valid on 2026-12-20/);
  assert.match(err(with_(other, 135)), /not for this branch/);
  assert.equal(err(with_(pct, 200)), undefined, 'less than the rule gives is the cashier’s choice');
  assert.equal(err(with_(pct, 270, { uuid: crypto.randomUUID(), seq: 2 })), undefined);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM pos_orders').get().n, 2);
});

test('pos: VAT is 15/115 of the VAT-inclusive total', () => {
  assert.equal(POS.internal.vatOf(11500), 1500);
  assert.equal(POS.internal.vatOf(2500), 326);
  assert.equal(POS.internal.vatOf(0), 0);
});

test('pos: a shift is the cashier’s across the branch’s tills; training tills are kept out of the sales', () => {
  const { db, admin, acc, br1, b1 } = setup();
  const a = linked(db, admin, br1, b1.id, 'A'), b = linked(db, admin, br1, b1.id, 'B');
  const shift = { uuid: crypto.randomUUID(), cashier_id: 1, opened_at: '2026-12-20T08:00:00.000Z', opening_cash_h: 0 };
  POS.sync(db, br1, req(a.key), { shifts: [shift], orders: [order(1, { shift_uuid: shift.uuid })] });
  assert.deepEqual(POS.bootstrap(db, br1, req(b.key)).open_shifts.map((x) => [x.uuid, x.cashier_id]), [[shift.uuid, 1]], 'the other till sees the cashier’s open shift');
  POS.sync(db, br1, req(b.key), { orders: [order(1, { shift_uuid: shift.uuid })] });
  const r = POS.sync(db, br1, req(b.key), { shifts: [{ ...shift, closed_at: '2026-12-20T12:00:00.000Z', closed_cashier_id: 1, cash_counted_h: 4000 }] });
  assert.equal(r.accepted[0].result, 'updated', 'closed from the other till');
  const s = POS.shifts(db, acc, { from: '2026-12-20', to: '2026-12-20' }).shifts[0];
  assert.deepEqual([s.orders, s.cash_expected_h, s.diff_h], [2, 4000, 0], 'one shift covers both tills');
  const tr = POS.createTerminal(db, admin, { branch_id: b1.id, letter: 'T', training: true });
  const k = POS.pair(db, br1, { code: tr.code }).key;
  POS.sync(db, br1, req(k), { orders: [order(1)] });
  assert.equal(POS.sales(db, acc, { from: '2026-12-20', to: '2026-12-20' }).totals.orders, 2, 'training sales are not counted');
  assert.equal(POS.sales(db, acc, { from: '2026-12-20', to: '2026-12-20', training: '1' }).totals.orders, 1);
});

test('pos: cashiers get a 4-digit PIN the iPad can check offline; every sale and shift names a cashier of the branch', () => {
  const { db, admin, cfo, acc, br1, br2, b1, b2, cashier } = setup();
  assert.match(cashier.pin, /^\d{4}$/);
  assert.equal(POS.internal.weakPin(cashier.pin), false);
  assert.throws(() => POS.createCashier(db, acc, { branch_id: b1.id, name: 'TEST X' }), /administrator and the CFO/);
  assert.throws(() => POS.createCashier(db, cfo, { branch_id: b1.id, name: 'TEST Cashier One' }), /already has a cashier/);
  assert.throws(() => POS.createCashier(db, cfo, { branch_id: b1.id, name: ' ' }), /cashier’s name/);
  const two = POS.createCashier(db, cfo, { branch_id: b1.id, name: 'TEST Cashier Two' });
  const other = POS.createCashier(db, cfo, { branch_id: b2.id, name: 'TEST Other Branch' });
  assert.notEqual(two.pin, cashier.pin, 'two cashiers of one branch never share a PIN');
  for (const p of ['0000', '1234', '9876', '5555']) assert.equal(POS.internal.weakPin(p), true, p);
  // the iPad gets its branch's active cashiers with salt and hash, and can check a PIN with them
  const a = linked(db, admin, br1, b1.id, 'A');
  const boot = POS.bootstrap(db, br1, req(a.key));
  assert.deepEqual(boot.cashiers.map((c) => c.name), ['TEST Cashier One', 'TEST Cashier Two'], 'only this branch');
  const one = boot.cashiers.find((c) => c.id === cashier.id);
  assert.equal(POS.internal.pinHash(one.pin_salt, cashier.pin), one.pin_hash);
  assert.notEqual(POS.internal.pinHash(one.pin_salt, two.pin), one.pin_hash);
  assert.ok(!JSON.stringify(POS.listCashiers(db, acc)).includes(one.pin_hash), 'the office list never shows the hash');
  // a sale or shift must name a cashier of the till's branch
  const err = (body) => POS.sync(db, br1, req(a.key), body).rejected[0]?.error;
  assert.match(err({ orders: [order(1, { cashier_id: undefined })] }), /Invalid cashier/);
  assert.match(err({ orders: [order(1, { cashier_id: other.id })] }), /Unknown cashier/);
  const shift = { uuid: crypto.randomUUID(), cashier_id: two.id, opened_at: '2026-12-20T08:00:00.000Z', opening_cash_h: 0 };
  assert.equal(POS.sync(db, br1, req(a.key), { shifts: [shift] }).accepted[0].result, 'added');
  assert.match(err({ shifts: [{ ...shift, uuid: crypto.randomUUID() }] }), /already has an open shift/);
  assert.match(err({ shifts: [{ ...shift, closed_at: '2026-12-20T10:00:00.000Z', closed_cashier_id: cashier.id, cash_counted_h: 0 }] }), /Only the cashier who opened/);
  // a new PIN replaces the old one; switching off removes the cashier from the iPad, switching on gives a new PIN
  const np = POS.newCashierPin(db, admin, cashier.id);
  const after = POS.bootstrap(db, br1, req(a.key)).cashiers.find((c) => c.id === cashier.id);
  assert.equal(POS.internal.pinHash(after.pin_salt, np.pin), after.pin_hash);
  POS.setCashierActive(db, admin, two.id, { active: false });
  assert.deepEqual(POS.bootstrap(db, br1, req(a.key)).cashiers.map((c) => c.id), [cashier.id]);
  assert.equal(err({ orders: [order(1, { cashier_id: two.id })] }), undefined, 'a sale made offline before the switch-off is still kept');
  const on = POS.setCashierActive(db, admin, two.id, { active: true });
  assert.match(on.pin, /^\d{4}$/);
  assert.equal(POS.listCashiers(db, acc).cashiers.length, 3);
});

test('pos: an order must belong to its shift; training never touches real shifts; totals count every order', () => {
  const { db, admin, cfo, acc, br1, br2, b1, b2 } = setup();
  const a = linked(db, admin, br1, b1.id, 'A');
  const other = POS.createCashier(db, cfo, { branch_id: b2.id, name: 'TEST Other' });
  const b = linked(db, admin, br2, b2.id, 'A');
  const shift = { uuid: crypto.randomUUID(), cashier_id: 1, opened_at: '2026-12-20T08:00:00.000Z', opening_cash_h: 0 };
  const shift2 = { uuid: crypto.randomUUID(), cashier_id: other.id, opened_at: '2026-12-20T08:00:00.000Z', opening_cash_h: 0 };
  POS.sync(db, br1, req(a.key), { shifts: [shift] });
  POS.sync(db, br2, req(b.key), { shifts: [shift2] });
  const err = (r) => r.rejected[0]?.error;
  assert.match(err(POS.sync(db, br2, req(b.key), { orders: [order(1, { cashier_id: other.id, shift_uuid: shift.uuid })] })), /does not belong to that shift/, 'another branch’s shift');
  assert.match(err(POS.sync(db, br1, req(a.key), { orders: [order(1, { shift_uuid: crypto.randomUUID() })] })), /Unknown shift/);
  const two = POS.createCashier(db, cfo, { branch_id: b1.id, name: 'TEST Two' });
  assert.match(err(POS.sync(db, br1, req(a.key), { orders: [order(1, { cashier_id: two.id, shift_uuid: shift.uuid })] })), /does not belong/, 'another cashier’s shift');
  // a training till does not see the real shift, cannot sell on it, and keeps its own practice shift
  const tr = POS.createTerminal(db, admin, { branch_id: b1.id, letter: 'T', training: true });
  const tk = POS.pair(db, br1, { code: tr.code }).key;
  assert.deepEqual(POS.bootstrap(db, br1, req(tk)).open_shifts, []);
  assert.match(err(POS.sync(db, br1, req(tk), { orders: [order(1, { shift_uuid: shift.uuid })] })), /does not belong/);
  const practice = { uuid: crypto.randomUUID(), cashier_id: 1, opened_at: '2026-12-20T09:00:00.000Z', opening_cash_h: 0 };
  assert.equal(POS.sync(db, br1, req(tk), { shifts: [practice], orders: [order(1, { shift_uuid: practice.uuid })] }).rejected.length, 0);
  assert.match(err(POS.sync(db, br1, req(a.key), { shifts: [{ ...practice, closed_at: '2026-12-20T10:00:00.000Z', closed_cashier_id: 1, cash_counted_h: 0 }] })), /training shift in training mode/);
  POS.sync(db, br1, req(a.key), { orders: [order(1, { shift_uuid: shift.uuid })] });
  const real = POS.shifts(db, acc, { from: '2026-12-20', to: '2026-12-20' }).shifts;
  const mine = real.find((x) => x.opened_by === 'TEST Cashier One');
  assert.deepEqual([mine.orders, mine.cash_expected_h], [1, 2000], 'the practice sale is not on the real shift');
  assert.equal(POS.shifts(db, acc, { from: '2026-12-20', to: '2026-12-20', training: '1' }).shifts.length, 1);
  // more orders than the list shows: the totals still count them all
  const many = Array.from({ length: 1002 }, (_, i) => order(100 + i, { lines: [{ name_en: 'TEST tea', qty: 1, unit_price_h: 115, total_h: 115 }], subtotal_h: 115, discount_h: 0, total_h: 115, vat_h: 15, payments: [{ method: 'CASH', amount_h: 115 }] }));
  POS.sync(db, br1, req(a.key), { orders: many.slice(0, 500) }); POS.sync(db, br1, req(a.key), { orders: many.slice(500, 1000) }); POS.sync(db, br1, req(a.key), { orders: many.slice(1000) });
  const sales = POS.sales(db, acc, { from: '2026-12-20', to: '2026-12-20', branch_id: String(b1.id) });
  assert.equal(sales.orders.length, 1000);
  assert.equal(sales.totals.orders, 1003);
  assert.equal(sales.totals.total_h, 1002 * 115 + 2500);
  assert.equal(sales.totals.by_method.CASH, 1002 * 115 + 2000);
});
