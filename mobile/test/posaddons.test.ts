// Stage 5 on the till: add-ons on an item, a discount from the office list, and how both reach the order, the tax
// invoice and the slips. Checked against the server's rules (spicymeal-wms/src/pos.js and posmenu.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  addToBasket, basketTotals, buildOrder, discountAmount, discountProblem, groupsFor, pickProblem, toggleAddon, unitOf, vatOf,
  type PosAddonGroup, type PosDiscount, type PosItem,
} from '../src/lib/pos-core.ts';
import { amounts, invoiceLines } from '../src/lib/zatca-core.ts';
import { kitchenSlip, receiptSlip } from '../src/lib/print-core.ts';

const burger: PosItem = { menu_item_id: 'TEST-B', name_en: 'TEST Burger', name_ar: 'TEST برجر', category_en: 'TEST', category_ar: null, sizes: [{ price_id: 'P1', size: null, price_h: 2500 }] };
const extras: PosAddonGroup = { id: 1, name_en: 'Extras', name_ar: 'إضافات', min_pick: 0, max_pick: 0,
  addons: [{ id: 11, name_en: 'Cheese', name_ar: 'جبن', price_h: 0 }, { id: 12, name_en: 'Extra patty', name_ar: null, price_h: 500 }] };
const sauce: PosAddonGroup = { id: 2, name_en: 'Sauce', name_ar: null, min_pick: 1, max_pick: 1,
  addons: [{ id: 21, name_en: 'Garlic', name_ar: 'ثوم', price_h: 0 }, { id: 22, name_en: 'Spicy', name_ar: null, price_h: 100 }] };
const boot = { addon_groups: [extras, sauce, { ...extras, id: 3, addons: [] }], item_addons: { 'TEST-B': [2, 1, 3, 99] } };
const pct: PosDiscount = { id: 5, name_en: '15% discount', name_ar: 'خصم 15%', kind: 'PERCENT', percent_bp: 1500, amount_h: null, min_spend_h: 0, valid_from: null, valid_to: null };
const twenty: PosDiscount = { id: 6, name_en: '20 Riyal', name_ar: null, kind: 'AMOUNT', percent_bp: null, amount_h: 2000, min_spend_h: 5000, valid_from: '2026-12-01', valid_to: '2026-12-31' };

test('add-ons: the item’s groups in the office’s order; a pick-one group swaps; least and most are checked', () => {
  const g = groupsFor(boot, burger);
  assert.deepEqual(g.map((x) => x.id), [2, 1], 'unknown and empty groups are left out');
  let p = toggleAddon(sauce, [], sauce.addons[0]);
  p = toggleAddon(sauce, p, sauce.addons[1]);
  assert.deepEqual(p.map((a) => a.id), [22], 'a group of one keeps the last tapped');
  assert.equal(pickProblem(g, [])?.need, 'more');
  assert.equal(pickProblem(g, p), null);
  p = toggleAddon(extras, p, extras.addons[1]);
  assert.deepEqual(p.map((a) => a.id), [22, 12]);
  assert.deepEqual(toggleAddon(extras, p, extras.addons[1]).map((a) => a.id), [22], 'tapped again: off');
});

test('add-ons: the same item with other add-ons is its own line; totals and the order line add the add-ons in', () => {
  let b = addToBasket([], burger, burger.sizes[0], 1, [sauce.addons[1], extras.addons[1]]);
  b = addToBasket(b, burger, burger.sizes[0], 1, [extras.addons[1], sauce.addons[1]]);
  b = addToBasket(b, burger, burger.sizes[0], 1, [sauce.addons[0]]);
  assert.equal(b.length, 2);
  assert.equal(b[0].qty, 2);
  assert.equal(unitOf(b[0]), 3100);
  assert.equal(basketTotals(b).subtotal_h, 2 * 3100 + 2500);
  const o = buildOrder({ basket: b, seq: 1, cashierId: 1, shiftUuid: null, orderType: 'PICKUP', payments: [{ method: 'CASH', brand: null, amount_h: 8700, reference: null }] });
  assert.deepEqual(o.lines[0].addons, [{ name: 'Spicy', price_h: 100 }, { name: 'Extra patty', price_h: 500 }]);
  assert.deepEqual(o.lines[1].addons, [{ name: 'Garlic', name_ar: 'ثوم', price_h: 0 }]);
  // the server's rule: line total = qty × (unit + add-ons)
  for (const l of o.lines) assert.equal(l.total_h, l.qty * (l.unit_price_h + l.addons.reduce((s, a) => s + a.price_h, 0)));
});

test('discounts: worked out like the server; minimum order and Riyadh days; the order names its discount', () => {
  assert.equal(discountAmount(pct, 2333), 350);
  assert.equal(discountAmount(twenty, 1500), 1500, 'never more than the order');
  const now = new Date('2026-12-31T22:30:00Z'); // already 1 January in Riyadh
  assert.equal(discountProblem(twenty, 6000, now), 'ended');
  assert.equal(discountProblem(twenty, 4999, new Date('2026-12-20T10:00:00Z')), 'min_spend');
  assert.equal(discountProblem(twenty, 6000, new Date('2026-11-30T20:59:00Z')), 'not_yet');
  const b = addToBasket([], burger, burger.sizes[0], 3);
  const o = buildOrder({ basket: b, seq: 2, cashierId: 1, shiftUuid: null, orderType: 'PICKUP', discount: pct, payments: [{ method: 'CASH', brand: null, amount_h: 6375, reference: null }] });
  assert.equal(o.subtotal_h, 7500);
  assert.equal(o.discount_h, 1125);
  assert.equal(o.total_h, 6375);
  assert.equal(o.vat_h, vatOf(6375));
  assert.equal(o.discount_id, 5);
  assert.equal(o.discount_name, '15% discount');
  assert.throws(() => buildOrder({ basket: addToBasket([], burger, burger.sizes[0]), seq: 3, cashierId: 1, shiftUuid: null, orderType: 'PICKUP', discount: twenty,
    now: new Date('2026-12-20T10:00:00Z'), payments: [{ method: 'CASH', brand: null, amount_h: 500, reference: null }] }), /cannot be given/);
});

test('the tax invoice: add-ons inside the item’s price; a discount is an allowance and the totals are what was paid', () => {
  const b = addToBasket(addToBasket([], burger, burger.sizes[0], 2, [extras.addons[1], extras.addons[0]]), burger, burger.sizes[0], 3);
  for (const d of [pct, { ...pct, percent_bp: 10000 }, { ...twenty, amount_h: 1215, min_spend_h: 0, valid_from: null, valid_to: null }]) {
    const sub = basketTotals(b).subtotal_h;
    const o = buildOrder({ basket: b, seq: 4, cashierId: 1, shiftUuid: null, orderType: 'PICKUP', discount: d,
      payments: [{ method: 'CASH', brand: null, amount_h: sub - discountAmount(d, sub), reference: null }].filter((p) => p.amount_h > 0) });
    const lines = invoiceLines(o);
    assert.equal(lines[0].name, 'TEST برجر TEST Burger + صنف Extra patty، جبن Cheese');
    assert.equal(lines[0].unitPriceH, 3000);
    const a = amounts(lines, o.discount_h);
    assert.equal(a.total, o.total_h, 'the invoice total is what the customer paid');
    assert.equal(a.vat, o.vat_h, 'and its VAT the order’s');
    assert.equal(a.taxable + a.vat + a.rounding, a.total);
    assert.equal(a.net - a.allowance + a.charge, a.taxable);
    assert.ok(a.allowance > 0);
  }
  assert.equal(amounts([{ name: 'x', qty: 1, unitPriceH: 2500 }]).allowance, 0, 'no discount, no allowance');
});

test('slips: add-ons under their item on the receipt and the kitchen ticket; the receipt shows the discount', () => {
  const b = addToBasket([], burger, burger.sizes[0], 2, [extras.addons[0], sauce.addons[0]]);
  const o = buildOrder({ basket: b, seq: 9, cashierId: 1, shiftUuid: null, orderType: 'PICKUP', discount: pct, payments: [{ method: 'CASH', brand: null, amount_h: 4250, reference: null }] });
  const ctx = { branchName: 'TEST', tillLetter: 'A', tillName: 'A', training: false, cashierName: null };
  const r = receiptSlip(o, ctx);
  assert.deepEqual(r.lines[0].addons, [{ en: 'Cheese', ar: 'جبن' }, { en: 'Garlic', ar: 'ثوم' }]);
  assert.equal(r.subtotal, '50.00');
  assert.deepEqual(r.discount, { en: '15% discount', ar: 'خصم 15%', amount: '-7.50' });
  assert.equal(r.total, '42.50');
  const k = kitchenSlip(o, ctx);
  assert.equal(k.lines[0].addons?.length, 2);
  assert.equal(k.discount, null);
  assert.equal(receiptSlip({ ...o, discount_h: 0 }, ctx).discount, null);
});

test('zatca amounts: VAT is always taxable x 15%, allowance and charge never negative, totals add up', () => {
  let seed = 7;
  const rnd = (n: number) => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n; };
  for (let k = 0; k < 2000; k++) {
    const lines = Array.from({ length: 1 + rnd(6) }, (_, i) => ({ name: `I${i}`, qty: 1 + rnd(12), unitPriceH: 100 + rnd(9000) }));
    const gross = lines.reduce((s, l) => s + l.qty * l.unitPriceH, 0);
    const d = rnd(4) === 0 ? 0 : rnd(gross + 1);
    const a = amounts(lines, d);
    assert.ok(a.allowance >= 0 && a.charge >= 0);
    assert.equal(a.total, gross - d);
    assert.equal(a.net - a.allowance + a.charge, a.taxable);
    assert.equal(a.vat, Math.round((a.taxable * 15) / 100));
    assert.equal(a.inclusive + a.rounding, a.total);
    assert.ok(Math.abs(a.rounding) <= 1, `rounding ${a.rounding}`);
    assert.equal(a.vat, vatOf(a.total), 'the till shows the same VAT as the invoice');
  }
  const t = amounts([{ name: 'Item', qty: 10, unitPriceH: 1500 }], 1); // the case from review: 10 x 15.00 less 0.01
  assert.deepEqual([t.net, t.taxable, t.allowance, t.charge, t.vat, t.total], [13040, 13043, 0, 3, 1956, 14999]);
});
