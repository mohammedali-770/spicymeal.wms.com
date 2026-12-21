// Stage 6 on the till: refunds of a whole sale or chosen items, the money back the way it was paid, the credit note and the
// slip. The numbers are the server's own test (spicymeal-wms/test/posrefund.test.js), so the till and server agree.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  businessDay, emptyOutbox, withQueuedRefunds, leftToRefund, putOrder, putRefund, refundAsOrder, refundPlan, refundProblem, refundShare, syncOutbox, vatOf,
  type Outbox, type PosOrder, type PosRefundKept,
} from '../src/lib/pos-core.ts';
import { amounts, invoiceLines } from '../src/lib/zatca-core.ts';
import { refundSlip } from '../src/lib/print-core.ts';

// 2 x (11.50 + 2.00 cheese) + 1 x 7.00 = 34.00, less 2.00 = 32.00: paid 20.00 cash and 12.00 card
const sale = (over: Partial<PosOrder> = {}): PosOrder => ({
  uuid: '00000000-0000-4000-8000-000000000001', seq: 1, cashier_id: 1, shift_uuid: null, order_type: 'PICKUP', status: 'PAID',
  created_at: '2026-12-20T09:15:00.000Z', customer_name: null, customer_phone: null, note: null,
  lines: [
    { menu_item_id: 'TEST-M1', price_id: null, name_en: 'TEST Shawarma', name_ar: 'TEST شاورما', size: null, qty: 2, unit_price_h: 1150, addons: [{ name: 'TEST cheese', price_h: 200 }], total_h: 2700 },
    { menu_item_id: 'TEST-M2', price_id: null, name_en: 'TEST Hummus', name_ar: null, size: null, qty: 1, unit_price_h: 700, addons: [], total_h: 700 },
  ],
  subtotal_h: 3400, discount_h: 200, total_h: 3200, vat_h: vatOf(3200),
  payments: [{ method: 'CASH', brand: null, amount_h: 2000, reference: null }, { method: 'CARD', brand: 'Mada', amount_h: 1200, reference: null }],
  ...over,
});
const kept = (o: PosOrder, plan: NonNullable<ReturnType<typeof refundPlan>>, n: number): PosRefundKept => ({
  uuid: `00000000-0000-4000-8000-00000000010${n}`, order_uuid: o.uuid, number: `A1-R${n}`, cashier_id: 2, shift_uuid: null,
  created_at: '2026-12-20T12:00:00.000Z', reason: 'TEST wrong item', lines: plan.lines, amount_h: plan.amount_h, vat_h: plan.vat_h, payments: plan.payments,
});

test('refund plan: chosen items get their share of the discount, cash goes back first, parts add up to the sale', () => {
  const o = sale();
  assert.equal(refundShare(1350, 3400, 3200), 1271);
  const p1 = refundPlan(o, { 1: 1 });
  assert.ok(p1);
  assert.deepEqual(p1, { lines: [{ line_seq: 1, qty: 1 }], gross_h: 1350, amount_h: 1271, vat_h: vatOf(1271),
    payments: [{ method: 'CASH', amount_h: 1271 }] }, 'cash goes back first (the owner chose)');
  const o2 = { ...o, refunds: [kept(o, p1, 1)] };
  assert.deepEqual(leftToRefund(o2), [1, 1]);
  assert.equal(refundPlan(o2, { 1: 2 }), null, 'only one shawarma is left');
  assert.equal(refundPlan(o2, {}), null, 'nothing picked');
  const p2 = refundPlan(o2, { 1: 1, 2: 1 });
  assert.ok(p2);
  assert.equal(p2.amount_h, 3200 - 1271, 'the rest is exactly what is left of the paid total');
  assert.deepEqual(p2.payments, [{ method: 'CASH', amount_h: 729 }, { method: 'CARD', amount_h: 1200 }], 'the rest of the cash, then the card');
  const o3 = { ...o2, refunds: [...o2.refunds, kept(o2, p2, 2)] };
  assert.equal(refundProblem(o3, new Date('2026-12-20T13:00:00Z')), 'all_back');
});

test('refund: only a paid sale of today’s business day (04:00 Riyadh cut-off)', () => {
  const o = sale();
  assert.equal(businessDay('2026-12-21T00:30:00.000Z'), '2026-12-20', '03:30 Riyadh is still the day before');
  assert.equal(refundProblem(o, new Date('2026-12-21T00:30:00Z')), null);
  assert.equal(refundProblem(o, new Date('2026-12-21T02:00:00Z')), 'other_day');
  assert.equal(refundProblem({ ...o, status: 'VOIDED' }, new Date('2026-12-20T10:00:00Z')), 'voided');
});

test('refund: its credit note is for exactly the money given back; its slip shows what and how', () => {
  const o = { ...sale(), zatca: { number: 'A1', qr: 'x', vat_h: vatOf(3200), total_h: 3200 } };
  const p = refundPlan(o, { 1: 1 })!;
  const part = refundAsOrder(o, kept(o, p, 1));
  assert.equal(part.total_h, 1271);
  const a = amounts(invoiceLines(part), part.discount_h);
  assert.equal(a.total, 1271);
  assert.equal(a.vat, vatOf(1271), 'the credit note’s VAT is what the server checks');
  assert.equal(a.taxable + a.vat + a.rounding, a.total);
  const r = { ...kept(o, p, 1), zatca: { number: 'A1-R1', qr: 'q', vat_h: vatOf(1271), total_h: 1271 } };
  const slip = refundSlip(o, r, { branchName: 'TEST', tillLetter: 'A', tillName: 'Till A', training: false, cashierName: 'TEST', seller: { name: 'TEST Co', vatNumber: '300000000000003', env: 'sandbox' } });
  assert.equal(slip.total, '12.71');
  assert.equal(slip.refund?.of, 'A1');
  assert.equal(slip.tax?.doc, 'credit');
  assert.equal(slip.tax?.creditFor, 'A1');
  assert.deepEqual(slip.lines.map((l) => [l.qty, l.amount]), [[1, '13.50']]);
  assert.deepEqual(slip.payments.map((x) => x.amount), ['12.71']);
});

test('refund outbox: refunds are sent with the sales and leave once taken; a sale’s local refunds are not sent', async () => {
  let box: Outbox = emptyOutbox();
  const store = { get: async () => box, set: async (o: Outbox) => { box = o; } };
  const o = sale();
  const p = refundPlan(o, { 2: 1 })!;
  const r = kept(o, p, 1);
  await putOrder(store, { ...o, refunds: [r] });
  await putRefund(store, r);
  let body: Parameters<Parameters<typeof syncOutbox>[1]>[0] | null = null;
  const res = await syncOutbox(store, async (b) => {
    body = b;
    return { accepted: [{ kind: 'order', uuid: o.uuid, result: 'added' }, { kind: 'refund', uuid: r.uuid, result: 'added' }], rejected: [], last_seq: 1 };
  });
  assert.ok(body);
  const sent = body as unknown as { orders: PosOrder[]; refunds: unknown[] };
  assert.equal('refunds' in sent.orders[0], false);
  assert.deepEqual(sent.refunds, [r]);
  assert.equal(res.left, 0);
});

test('refund: a refund still in the outbox counts on its sale, so the same items cannot be given back twice', () => {
  const o = sale();
  const r = kept(o, refundPlan(o, { 1: 2, 2: 1 })!, 1);
  const back = withQueuedRefunds(o, [r]);
  assert.equal(refundProblem(back, new Date('2026-12-20T13:00:00Z')), 'all_back');
  assert.equal(withQueuedRefunds(back, [r]).refunds?.length, 1, 'not added twice');
});
