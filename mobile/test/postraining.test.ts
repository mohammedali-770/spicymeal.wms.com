// Stage 7 on the till: training mode. A practice shift is found only in training mode (and a real one only out of it),
// and every slip of a practice sale says TRAINING, even on an ordinary till.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openShiftFor, type PosOrder, type PosShift } from '../src/lib/pos-core.ts';
import { receiptSlip, kitchenSlip } from '../src/lib/print-core.ts';

const real: PosShift = { uuid: 'r', cashier_id: 1, opened_at: '2026-12-20T08:00:00.000Z', opening_cash_h: 0 };
const practice: PosShift = { uuid: 'p', cashier_id: 1, opened_at: '2026-12-20T08:30:00.000Z', opening_cash_h: 0, training: true };

test('training: the cashier gets the shift of the mode the till is in', () => {
  const waiting = new Set(['r', 'p']);
  assert.equal(openShiftFor(1, [real, practice], [], waiting)?.uuid, 'r');
  assert.equal(openShiftFor(1, [real, practice], [], waiting, true)?.uuid, 'p');
  assert.equal(openShiftFor(1, [real], [], waiting, true), null, 'a real shift is never used for practice');
  // from the server (opened on another till of the branch)
  const srv = [{ uuid: 'p2', cashier_id: 1, terminal_id: 9, opened_at: practice.opened_at, opening_cash_h: 0, training: true }];
  assert.equal(openShiftFor(1, [], srv), null);
  assert.deepEqual(openShiftFor(1, [], srv, new Set(), true), { uuid: 'p2', cashier_id: 1, opened_at: practice.opened_at, opening_cash_h: 0, training: true });
});

test('training: a practice sale prints TRAINING on an ordinary till', () => {
  const o: PosOrder = { uuid: 'u', seq: 3, cashier_id: 1, shift_uuid: 'p', order_type: 'PICKUP', status: 'PAID', created_at: '2026-12-20T09:00:00.000Z',
    customer_name: null, customer_phone: null, note: null, lines: [{ menu_item_id: 'M', price_id: null, name_en: 'Tea', name_ar: null, size: null, qty: 1, unit_price_h: 115, addons: [], total_h: 115 }],
    subtotal_h: 115, discount_h: 0, total_h: 115, vat_h: 15, payments: [{ method: 'CASH', brand: null, amount_h: 115, reference: null }], training: true };
  const ctx = { branchName: 'B', tillLetter: 'A', tillName: 'A', training: false, cashierName: null, seller: null };
  assert.equal(receiptSlip(o, ctx).training, true);
  assert.equal(kitchenSlip(o, ctx).training, true);
  assert.equal(receiptSlip({ ...o, training: undefined }, ctx).training, false);
});
