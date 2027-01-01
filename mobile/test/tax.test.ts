// The full tax invoice of a sale to a company, the till's part (src/lib/tax-core.ts). All test data is made up and marked TEST.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addToBasket, buildOrder, type PosItem } from '../src/lib/pos-core.ts';
import { fullInvoiceSlip, receiptSlip, refundSlip, type SlipContext } from '../src/lib/print-core.ts';
import { buyerProblem, cleanBuyer, emptyBuyer, isCompanySale, isVat, mustAsk, saleState, stillComing, stillOpen, type SaleTax, type TaxDoc } from '../src/lib/tax-core.ts';

const buyer = { name: ' شركة المشتري TEST ', vat_number: '٣١١١١١١١١١٠٠٠٠٣', id_type: 'CRN', id_no: '', street: 'طريق الملك', building: '4321', district: 'العليا', city: 'الرياض', postal_code: '54321' };
const item: PosItem = { menu_item_id: 'TEST-M1', name_en: 'TEST Shawarma', name_ar: 'شاورما TEST', category_en: null, category_ar: null, sizes: [{ price_id: 'P1', size: null, price_h: 115000 }] };
const ctx: SlipContext = { branchName: 'TEST', tillLetter: 'A', tillName: 'TEST', training: false, cashierName: null, seller: { name: 'TEST', vatNumber: '3', address: '', env: 'sandbox' } };
const sale = (b: typeof buyer | null = cleanBuyer(buyer) as typeof buyer) => buildOrder({ basket: addToBasket([], item, item.sizes[0]), seq: 4, cashierId: 1, shiftUuid: null, orderType: 'PICKUP', payments: [{ method: 'CASH', brand: null, amount_h: 115000, reference: null }], buyer: b });

test('company sale: the till asks who is buying from SAR 1,000 before VAT', () => {
  assert.equal(mustAsk(115000), true);
  assert.equal(mustAsk(114999), false);
});
test('company sale: the details are cleaned, and what is wrong is said', () => {
  const b = cleanBuyer(buyer);
  assert.equal(b.vat_number, '311111111100003');
  assert.equal(b.name, 'شركة المشتري TEST');
  assert.equal(b.id_type, '', 'an ID type without its number is left out');
  assert.equal(buyerProblem(buyer), null);
  assert.equal(isVat('311 111 111 100 003'), true);
  assert.match(buyerProblem(emptyBuyer())!, /VAT number, or another ID/);
  for (const [k, v, why] of [['vat_number', '123', /15 digits/], ['name', 'TEST Company', /in Arabic/], ['building', '12', /4 digits/], ['postal_code', '', /5 digits/], ['city', ' ', /city/]] as const) assert.match(buyerProblem({ ...buyer, [k]: v })!, why);
  assert.match(buyerProblem(buyer, '311111111100003')!, /our own/);
  assert.equal(buyerProblem({ ...buyer, vat_number: '', id_no: '1010123456' }), null);
  assert.match(buyerProblem({ ...buyer, vat_number: '', id_no: '10101' })!, /10 digits/);
});
test('company sale: the order carries the buyer, and its receipt and slips say that they are not the tax invoice', () => {
  const o = sale(), p = sale(null);
  assert.equal(o.buyer!.vat_number, '311111111100003');
  assert.equal(o.customer_name, 'شركة المشتري TEST');
  assert.equal(isCompanySale(o), true);
  assert.equal(isCompanySale({ ...o, training: true }), false);
  assert.ok(!('buyer' in p) && !isCompanySale(p));
  assert.deepEqual([receiptSlip(o, ctx).company, receiptSlip(o, ctx).tax, receiptSlip(p, ctx).company], [true, null, false]);
  const r = { uuid: 'r', order_uuid: o.uuid, number: 'A4-R1', cashier_id: 1, shift_uuid: null, created_at: o.created_at, reason: 'TEST', lines: [{ line_seq: 1, qty: 1 }], amount_h: 115000, vat_h: 15000, payments: [] };
  assert.equal(refundSlip(o, r, ctx).company, true);
  const doc = { kind: 'INVOICE', number: 'TI-2026-0001', issued_at: '2026-12-27T09:00:00Z', qr: 'TESTqr' } as TaxDoc, full = fullInvoiceSlip(o, doc, ctx);
  assert.deepEqual([full.full!.qr, full.lines.length, full.company, full.when], ['TESTqr', 0, false, '27/12/2026 12:00']);
});
test('company sale: the screen looks again while ZATCA has not answered', () => {
  const x = (state: string) => ({ buyer, docs: [{ state }] }) as unknown as SaleTax;
  assert.deepEqual([stillComing(null), stillComing(x('PENDING')), stillComing(x('CLEARED')), stillComing(x('REJECTED'))], [false, true, false, false]);
  assert.deepEqual([stillOpen(x('REJECTED')), stillOpen(x('CLEARED')), stillOpen(null)], [true, false, false], 'a correction made in the office shows up');
});
test('company sale: the list of sales shows the state that needs someone', () => {
  const x = (...s: string[]) => ({ buyer, docs: s.map((state) => ({ state })) }) as unknown as SaleTax;
  assert.deepEqual([saleState(null), saleState(x('CLEARED')), saleState(x('CLEARED', 'REJECTED')), saleState(x('PENDING', 'PENDING')), saleState(x('NOT_ISSUED', 'NOT_ISSUED'))], [null, 'CLEARED', 'REJECTED', 'PENDING', 'NOT_ISSUED']);
});
