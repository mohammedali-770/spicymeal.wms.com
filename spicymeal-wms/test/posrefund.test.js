'use strict';
// Branch POS, stage 6: refunds (whole or chosen items, same business day, money back the way it was paid) and the office's
// daily report. All test data is made up and marked TEST.
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { openDb } = require('../src/db');
const POS = require('../src/pos');
const PM = require('../src/posmenu');
const PR = require('../src/posreport');

function setup() {
  const { db } = openDb(':memory:');
  const user = (email) => db.prepare('SELECT * FROM users WHERE email=?').get(email);
  const [b1, b2] = db.prepare("SELECT b.id, b.branch_name, u.email FROM branches b JOIN users u ON u.branch_id=b.id AND u.role='BRANCH' ORDER BY b.id").all();
  POS.createCashier(db, user('admin'), { branch_id: b1.id, name: 'TEST Cashier One' }); // id 1
  POS.createCashier(db, user('admin'), { branch_id: b1.id, name: 'TEST Cashier Two' }); // id 2
  PM.saveDiscount(db, user('admin'), { name_en: 'TEST 2 off', kind: 'AMOUNT', amount_h: 200 }); // id 1
  const admin = user('admin'), br1 = user(b1.email), br2 = user(b2.email);
  const link = (branchUser, branchId, letter) => {
    const { code } = POS.createTerminal(db, admin, { branch_id: branchId, letter });
    return { headers: { 'x-pos-terminal': POS.pair(db, branchUser, { code }).key } };
  };
  return { db, admin, acc: user('accounts'), br1, br2, b1, b2, req: link(br1, b1.id, 'A'), req2: link(br2, b2.id, 'A') };
}
// 2 x (11.50 + 2.00 cheese) + 1 x 7.00 = 34.00, less 2.00 = 32.00: paid 20.00 cash and 12.00 card
const sale = (over = {}) => ({ uuid: crypto.randomUUID(), seq: 1, cashier_id: 1, order_type: 'PICKUP', status: 'PAID', created_at: '2026-12-20T09:15:00.000Z',
  lines: [{ menu_item_id: 'TEST-M1', name_en: 'TEST Shawarma', qty: 2, unit_price_h: 1150, addons: [{ name: 'TEST cheese', price_h: 200 }], total_h: 2700 },
    { menu_item_id: 'TEST-M2', name_en: 'TEST Hummus', qty: 1, unit_price_h: 700, total_h: 700 }],
  subtotal_h: 3400, discount_h: 200, discount_id: 1, total_h: 3200, vat_h: POS.internal.vatOf(3200),
  payments: [{ method: 'CASH', amount_h: 2000 }, { method: 'CARD', brand: 'Mada', amount_h: 1200 }], ...over });
const refund = (o, lines, amount, payments, over = {}) => ({ uuid: crypto.randomUUID(), order_uuid: o.uuid, number: 'A1-R1', cashier_id: 2, created_at: '2026-12-20T12:00:00.000Z',
  reason: 'TEST wrong item', lines, amount_h: amount, vat_h: POS.internal.vatOf(amount), payments, ...over });
const one = (r) => { assert.deepEqual(r.rejected, [], JSON.stringify(r.rejected)); return r.accepted.map((a) => a.result); };
const refused = (r) => r.rejected.map((x) => x.error);

test('refund: chosen items get their share of the discount; refunds in parts add up exactly to the sale', () => {
  const { db, br1, req } = setup();
  const o = sale();
  one(POS.sync(db, br1, req, { orders: [o] }));
  const share = POS.internal.refundShare;
  // one shawarma (13.50 of 34.00) = 12.71 of the 32.00 paid
  assert.equal(share(1350, 3400, 3200), 1271);
  const r1 = refund(o, [{ line_seq: 1, qty: 1 }], 1271, [{ method: 'CARD', amount_h: 1200 }, { method: 'CASH', amount_h: 71 }]);
  assert.deepEqual(one(POS.sync(db, br1, req, { refunds: [r1] })), ['added']);
  assert.deepEqual(one(POS.sync(db, br1, req, { refunds: [r1] })), ['duplicate'], 'sent twice, stored once');
  // the card part is used up: more card is refused, and an amount that does not match the items is refused
  const rest = (pays, amount = 3200 - 1271) => refund(o, [{ line_seq: 1, qty: 1 }, { line_seq: 2, qty: 1 }], amount, pays, { number: 'A1-R2' });
  assert.match(refused(POS.sync(db, br1, req, { refunds: [rest([{ method: 'CARD', amount_h: 1929 }])] }))[0], /More card/);
  assert.match(refused(POS.sync(db, br1, req, { refunds: [rest([{ method: 'CASH', amount_h: 1900 }], 1900)] }))[0], /does not match/);
  assert.match(refused(POS.sync(db, br1, req, { refunds: [rest([{ method: 'CASH', amount_h: 1900 }])] }))[0], /does not add up/);
  assert.deepEqual(one(POS.sync(db, br1, req, { refunds: [rest([{ method: 'CASH', amount_h: 1929 }])] })), ['added']);
  const total = db.prepare('SELECT SUM(amount_h) h FROM pos_refunds').get().h;
  assert.equal(total, 3200, 'the whole sale given back in two parts is exactly what was paid');
  assert.match(refused(POS.sync(db, br1, req, { refunds: [refund(o, [{ line_seq: 2, qty: 1 }], 0, [], { number: 'A1-R3' })] }))[0], /already been given back/);
  assert.equal(db.prepare('SELECT status FROM pos_orders WHERE uuid=?').get(o.uuid).status, 'PAID', 'the sale stays as sold');
  assert.match(refused(POS.sync(db, br1, req, { orders: [{ ...o, status: 'VOIDED', status_cashier_id: 1, status_reason: 'TEST', status_at: '2026-12-20T13:00:00.000Z' }] }))[0], /has refunds/);
});

test('refund: same business day only, the way it was paid, this branch, and a voided sale cannot be refunded', () => {
  const { db, br1, br2, req, req2 } = setup();
  const o = sale({ payments: [{ method: 'CASH', amount_h: 3200 }] });
  one(POS.sync(db, br1, req, { orders: [o] }));
  const whole = (over) => refund(o, [{ line_seq: 1, qty: 2 }, { line_seq: 2, qty: 1 }], 3200, [{ method: 'CASH', amount_h: 3200 }], over);
  // 05:00 Riyadh the next day is a new business day; 03:30 is still the same one
  assert.match(refused(POS.sync(db, br1, req, { refunds: [whole({ created_at: '2026-12-21T02:00:00.000Z' })] }))[0], /same business day/);
  assert.match(refused(POS.sync(db, br1, req, { refunds: [refund(o, [{ line_seq: 2, qty: 1 }], 659, [{ method: 'CARD', amount_h: 659 }])] }))[0], /way it was paid/);
  assert.match(refused(POS.sync(db, br1, req, { refunds: [whole({ created_at: '2026-12-20T09:00:00.000Z' })] }))[0], /before the sale/);
  assert.match(refused(POS.sync(db, br1, req, { refunds: [whole({ reason: '' })] }))[0], /why the money/);
  assert.match(refused(POS.sync(db, br2, req2, { refunds: [whole({ cashier_id: 1 })] }))[0], /another branch/);
  assert.deepEqual(one(POS.sync(db, br1, req, { refunds: [whole({ created_at: '2026-12-21T00:30:00.000Z' })] })), ['added']);
  const v = sale({ seq: 2 });
  one(POS.sync(db, br1, req, { orders: [v] }));
  one(POS.sync(db, br1, req, { orders: [{ ...v, status: 'VOIDED', status_cashier_id: 1, status_reason: 'TEST', status_at: '2026-12-20T10:00:00.000Z' }] }));
  assert.match(refused(POS.sync(db, br1, req, { refunds: [refund(v, [{ line_seq: 2, qty: 1 }], 659, [{ method: 'CASH', amount_h: 659 }])] }))[0], /voided/);
});

test('refund: cash refunds come out of the refunding cashier’s shift; the office sees the refund on the sale', () => {
  const { db, admin, br1, req } = setup();
  const s1 = { uuid: crypto.randomUUID(), cashier_id: 1, opened_at: '2026-12-20T08:00:00.000Z', opening_cash_h: 10000 };
  const s2 = { uuid: crypto.randomUUID(), cashier_id: 2, opened_at: '2026-12-20T08:00:00.000Z', opening_cash_h: 5000 };
  const o = sale({ shift_uuid: s1.uuid });
  one(POS.sync(db, br1, req, { shifts: [s1, s2], orders: [o] }));
  const r = refund(o, [{ line_seq: 2, qty: 1 }], 659, [{ method: 'CASH', amount_h: 659 }], { shift_uuid: s2.uuid });
  assert.match(refused(POS.sync(db, br1, req, { refunds: [{ ...r, shift_uuid: s1.uuid }] }))[0], /does not belong to that shift/);
  one(POS.sync(db, br1, req, { refunds: [r] }));
  const sh = POS.shifts(db, admin, { from: '2026-12-20', to: '2026-12-20' }).shifts;
  const by = Object.fromEntries(sh.map((x) => [x.opening_cash_h, x]));
  assert.equal(by[10000].cash_expected_h, 12000, 'cashier one: 100.00 + 20.00 cash sales');
  assert.equal(by[5000].cash_expected_h, 5000 - 659, 'cashier two gave 6.59 back from their drawer');
  const id = db.prepare('SELECT id FROM pos_orders WHERE uuid=?').get(o.uuid).id;
  const d = POS.orderDetail(db, admin, id);
  assert.equal(d.refunds.length, 1);
  assert.deepEqual(d.refunds[0].lines.map((l) => [l.line_seq, l.qty]), [[2, 1]]);
  assert.deepEqual(d.refunds[0].payments.map((p) => [p.method, p.amount_h]), [['CASH', 659]]);
});

test('report: business days, sales less refunds by payment, type, cashier and item; voids apart; accountants may see it', () => {
  const { db, admin, acc, br1, br2, b1, b2, req, req2 } = setup();
  const a = sale();
  const b = sale({ seq: 2, order_type: 'DELIVERY', created_at: '2026-12-21T00:30:00.000Z', payments: [{ method: 'CASH', amount_h: 3200 }] }); // 03:30 Riyadh: still the 20th
  const c = sale({ seq: 3, created_at: '2026-12-21T05:00:00.000Z', payments: [{ method: 'CARD', amount_h: 3200 }] }); // the 21st
  const v = sale({ seq: 4 });
  one(POS.sync(db, br1, req, { orders: [a, b, c, v] }));
  one(POS.sync(db, br1, req, { orders: [{ ...v, status: 'VOIDED', status_cashier_id: 2, status_reason: 'TEST', status_at: '2026-12-20T10:00:00.000Z' }] }));
  one(POS.sync(db, br1, req, { refunds: [refund(a, [{ line_seq: 2, qty: 1 }], 659, [{ method: 'CARD', amount_h: 659 }])] }));
  // a shift opened at 03:30 Riyadh on the 21st belongs to the business day of the 20th
  one(POS.sync(db, br1, req, { shifts: [{ uuid: crypto.randomUUID(), cashier_id: 1, opened_at: '2026-12-21T00:30:00.000Z', opening_cash_h: 5000 }] }));
  // a cashier with the same name in another branch is another person
  const twin = POS.createCashier(db, admin, { branch_id: b2.id, name: 'TEST Cashier One' });
  one(POS.sync(db, br2, req2, { orders: [sale({ cashier_id: twin.id, payments: [{ method: 'CASH', amount_h: 3200 }] })] }));
  assert.throws(() => PR.daily(db, br1, {}), /Only the administrator/);
  assert.throws(() => PR.daily(db, admin, { from: '2026-12-01', to: '2027-01-15' }), /at most 31 days/);
  assert.equal(PR.daily(db, admin, { from: '2026-12-20', to: '2026-12-20' }).shifts.length, 1, 'the after-midnight shift is in its business day');
  const all = PR.daily(db, admin, { from: '2026-12-20', to: '2026-12-21' });
  assert.equal(all.by_cashier.filter((x) => x.cashier === 'TEST Cashier One').length, 2, 'same name, two branches, two rows');
  const r = PR.daily(db, acc, { from: '2026-12-20', to: '2026-12-21', branch_id: String(b1.id) });
  assert.deepEqual(r.days.map((d) => [d.day, d.orders, d.sales_h, d.refunds_h, d.net_h, d.voids]), [['2026-12-20', 2, 6400, 659, 5741, 1], ['2026-12-21', 1, 3200, 0, 3200, 0]]);
  assert.equal(r.totals.net_h, 9600 - 659);
  assert.equal(r.totals.discount_h, 600);
  assert.equal(r.totals.net_vat_h, 3 * POS.internal.vatOf(3200) - POS.internal.vatOf(659));
  assert.deepEqual(r.by_method.map((m) => [m.method, m.sales_h, m.refunds_h, m.net_h]), [['CASH', 5200, 0, 5200], ['CARD', 4400, 659, 3741], ['OTHER', 0, 0, 0]]);
  assert.deepEqual(r.by_type.map((t) => [t.order_type, t.orders]), [['PICKUP', 2], ['DELIVERY', 1]]);
  assert.deepEqual(r.by_cashier.map((x) => [x.cashier, x.orders, x.refunds, x.voids]).sort(), [['TEST Cashier One', 3, 0, 0], ['TEST Cashier Two', 0, 1, 1]], 'the void counts for the cashier who voided');
  const hummus = r.top_items.find((i) => i.name_en === 'TEST Hummus');
  assert.deepEqual([hummus.qty, hummus.qty_back], [3, 1]);
  assert.equal(PR.daily(db, admin, { from: '2026-12-21', to: '2026-12-21' }).totals.orders, 1);
});
