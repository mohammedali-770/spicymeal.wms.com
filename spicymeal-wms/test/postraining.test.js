'use strict';
// Branch POS, stage 7: training mode on an ordinary till. Practice shifts, sales and refunds are marked training, never
// mix with real ones, stay out of the sales figures and reports, and their invoices are never reported. Data marked TEST.
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { openDb } = require('../src/db');
const POS = require('../src/pos');
const POSR = require('../src/posreport');

function setup() {
  const { db } = openDb(':memory:');
  const user = (email) => db.prepare('SELECT * FROM users WHERE email=?').get(email);
  const [b1] = db.prepare("SELECT b.id, u.email FROM branches b JOIN users u ON u.branch_id=b.id AND u.role='BRANCH' ORDER BY b.id").all();
  db.prepare(`INSERT INTO lw_menu_items (menu_item_id, name_en, prices, seen_at) VALUES ('TEST-M1', 'TEST Tea', '[{"price_id":"P1","price":1}]', '2026-12-19T01:00:00.000Z')`).run();
  const admin = user('admin'), br1 = user(b1.email);
  const cashier = POS.createCashier(db, admin, { branch_id: b1.id, name: 'TEST Trainee' });
  const t = POS.createTerminal(db, admin, { branch_id: b1.id, letter: 'A' });
  const { key } = POS.pair(db, br1, { code: t.code });
  return { db, admin, acc: user('accounts'), br1, b1, cashier, key };
}
const req = (key) => ({ headers: { 'x-pos-terminal': key } });
const shift = (cashier_id, over = {}) => ({ uuid: crypto.randomUUID(), cashier_id, opened_at: '2026-12-20T08:00:00.000Z', opening_cash_h: 0, ...over });
const sale = (seq, cashier_id, shift_uuid, over = {}) => ({ uuid: crypto.randomUUID(), seq, cashier_id, shift_uuid, order_type: 'PICKUP', status: 'PAID', created_at: '2026-12-20T09:00:00.000Z',
  lines: [{ menu_item_id: 'TEST-M1', name_en: 'TEST Tea', qty: 2, unit_price_h: 115, total_h: 230 }], subtotal_h: 230, discount_h: 0, total_h: 230, vat_h: 30,
  payments: [{ method: 'CASH', amount_h: 230 }], ...over });

test('postraining: a real till practises on its own shift; nothing mixes with real sales', () => {
  const { db, acc, br1, cashier, key } = setup();
  const err = (r) => r.rejected[0]?.error;
  const real = shift(cashier.id);
  const practice = shift(cashier.id, { training: true, opened_at: '2026-12-20T08:30:00.000Z' });
  // the same cashier can have a real and a practice shift open; the iPad sees both, marked
  assert.equal(POS.sync(db, br1, req(key), { shifts: [real, practice] }).rejected.length, 0);
  const open = POS.bootstrap(db, br1, req(key)).open_shifts;
  assert.deepEqual(open.map((s) => s.training).sort(), [false, true]);
  // a practice sale must be on the practice shift, a real sale on the real one
  assert.match(err(POS.sync(db, br1, req(key), { orders: [sale(1, cashier.id, real.uuid, { training: true })] })), /does not belong to that shift/);
  assert.match(err(POS.sync(db, br1, req(key), { orders: [sale(1, cashier.id, practice.uuid)] })), /does not belong to that shift/);
  const p = sale(1, cashier.id, practice.uuid, { training: true });
  const r = sale(2, cashier.id, real.uuid);
  assert.equal(POS.sync(db, br1, req(key), { orders: [p, r] }).rejected.length, 0);
  assert.equal(db.prepare('SELECT training FROM pos_orders WHERE uuid=?').get(p.uuid).training, 1);
  // closing: a practice shift only in training mode
  const close = { closed_at: '2026-12-20T10:00:00.000Z', closed_cashier_id: cashier.id, cash_counted_h: 0 };
  assert.match(err(POS.sync(db, br1, req(key), { shifts: [{ ...practice, ...close, training: false }] })), /training shift in training mode/);
  assert.equal(POS.sync(db, br1, req(key), { shifts: [{ ...practice, ...close, training: true }] }).rejected.length, 0);
  // a void must match the kind too
  assert.match(err(POS.sync(db, br1, req(key), { orders: [{ ...p, status: 'VOIDED', status_reason: 'TEST', status_cashier_id: cashier.id, status_at: '2026-12-20T10:00:00.000Z', training: false }] })), /training sale in training mode/);
  // refunds: a practice sale is refunded in training mode only
  const refund = (o, over = {}) => ({ uuid: crypto.randomUUID(), order_uuid: o.uuid, number: `A${o.seq}-R1`, reason: 'TEST', cashier_id: cashier.id, created_at: '2026-12-20T09:30:00.000Z',
    amount_h: 115, vat_h: 15, lines: [{ line_seq: 1, qty: 1 }], payments: [{ method: 'CASH', amount_h: 115 }], ...over });
  assert.match(err(POS.sync(db, br1, req(key), { refunds: [refund(p)] })), /training sale in training mode/);
  assert.match(err(POS.sync(db, br1, req(key), { refunds: [refund(r, { training: true })] })), /training sale in training mode/);
  assert.equal(POS.sync(db, br1, req(key), { refunds: [refund(p, { training: true })] }).rejected.length, 0);
  assert.equal(db.prepare('SELECT training FROM pos_refunds WHERE order_id=(SELECT id FROM pos_orders WHERE uuid=?)').get(p.uuid).training, 1);
  // the figures: the real sale only; the practice ones only under training
  const day = { from: '2026-12-20', to: '2026-12-20' };
  assert.equal(POS.sales(db, acc, day).totals.orders, 1);
  assert.equal(POS.sales(db, acc, { ...day, training: '1' }).totals.orders, 1);
  const rep = POSR.daily(db, acc, day);
  assert.equal(rep.totals.refunds, 0, 'the practice refund is not in the real report');
  const realShift = POS.shifts(db, acc, day).shifts;
  assert.equal(realShift.length, 1);
  assert.equal(realShift[0].orders, 1);
  assert.equal(POS.shifts(db, acc, { ...day, training: '1' }).shifts.length, 1);
});

test('postraining: an invoice for a practice sale is kept but never reported', () => {
  const { db, br1, cashier, key } = setup();
  const practice = shift(cashier.id, { training: true });
  const p = sale(1, cashier.id, practice.uuid, { training: true });
  POS.sync(db, br1, req(key), { shifts: [practice], orders: [p] });
  const inv = { uuid: crypto.randomUUID(), order_uuid: p.uuid, kind: 'invoice', number: 'A1', icv: 1, hash: 'A'.repeat(43) + '=', xml: '<?xml version="1.0"?><Invoice/>' };
  POS.sync(db, br1, req(key), { invoices: [inv] });
  assert.equal(db.prepare('SELECT status FROM pos_invoices WHERE uuid=?').get(inv.uuid).status, 'TRAINING');
});
