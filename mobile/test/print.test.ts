// The till's printing logic (src/lib/print-core.ts): what goes on a receipt and a kitchen ticket, and the queue that
// keeps slips while a printer is off and tries them again.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  addJobs, defaultPrintSettings, jobDone, jobFailed, jobsForSale, kitchenSlip, MAX_AUTO_TRIES, nextJob, printerFromIp, receiptSlip, sellerAddress,
  retryJobs, riyadhTime, stuckJobs, updatePrints, type PrintQueue, type PrintStore, type SlipContext,
} from '../src/lib/print-core.ts';
import type { PosOrder } from '../src/lib/pos-core.ts';

const ctx: SlipContext = { branchName: 'TEST Branch', tillLetter: 'A', tillName: 'Till A', training: true, cashierName: 'TEST Cashier' };
const order: PosOrder = {
  uuid: 'u-1', seq: 12, cashier_id: 1, shift_uuid: 's-1', order_type: 'PICKUP', status: 'PAID', created_at: '2026-12-20T11:37:00.000Z',
  customer_name: null, customer_phone: null, note: 'no onion',
  lines: [{ menu_item_id: 'M1', price_id: 'P1', name_en: 'TEST Shawarma', name_ar: 'TEST شاورما', size: 'Large', qty: 2, unit_price_h: 1500, addons: [], total_h: 3000 }],
  subtotal_h: 3000, discount_h: 0, total_h: 3000, vat_h: 391, payments: [{ method: 'CARD', brand: 'Mada', amount_h: 3000, reference: '77' }],
};
const memStore = (): PrintStore & { q: PrintQueue } => {
  const m = { q: { jobs: [] } as PrintQueue, async get() { return structuredClone(m.q); }, async set(q: PrintQueue) { m.q = structuredClone(q); } };
  return m;
};
const printer = { target: 'TCP:192.168.1.50', name: 'TM-m30', ip: '192.168.1.50' };

test('the slip shows Riyadh time whatever the iPad clock is set to', () => {
  assert.equal(riyadhTime('2026-12-20T22:05:00.000Z'), '21/12/2026 01:05');
});

test('a receipt carries the prices, VAT, payment and change; the kitchen ticket has no money on it', () => {
  const r = receiptSlip(order, ctx, { changeH: 0 });
  assert.equal(r.receiptNo, 'A12');
  assert.equal(r.total, '30.00');
  assert.equal(r.vat, '3.91');
  assert.equal(r.lines[0].amount, '30.00');
  assert.match(r.payments[0].label, /Mada .*#77/);
  assert.equal(r.change, null);
  assert.equal(receiptSlip(order, ctx, { changeH: 500 }).change, '5.00');
  const k = kitchenSlip(order, ctx);
  assert.equal(k.kind, 'kitchen');
  assert.equal(k.total, null);
  assert.equal(k.lines[0].amount, null);
  assert.deepEqual(k.payments, []);
  assert.equal(k.barcode, 'A12');
  assert.equal(k.note, 'no onion');
  assert.ok(k.training);
});

test('a printer typed by IP address is checked', () => {
  assert.deepEqual(printerFromIp(' 192.168.1.50 '), { target: 'TCP:192.168.1.50', name: 'Epson', ip: '192.168.1.50' });
  assert.equal(printerFromIp('192.168.1'), null);
  assert.equal(printerFromIp('192.168.1.300'), null);
  assert.equal(printerFromIp('printer.local'), null);
});

test('after a sale only printers that are set and print on their own get a slip', () => {
  const slips = { receipt: receiptSlip(order, ctx), kitchen: kitchenSlip(order, ctx) };
  let n = 0;
  const id = () => `j${++n}`;
  assert.equal(jobsForSale(defaultPrintSettings(), slips, new Date(), id).length, 0);
  const both = { ...defaultPrintSettings(), receipt: printer, kitchen: printer };
  assert.deepEqual(jobsForSale(both, slips, new Date(), id).map((j) => j.role), ['receipt', 'kitchen']);
  assert.deepEqual(jobsForSale({ ...both, autoReceipt: false }, slips, new Date(), id).map((j) => j.role), ['kitchen']);
});

test('a slip that fails is tried again later, then waits for Print again', async () => {
  const store = memStore();
  const t0 = new Date('2026-12-20T10:00:00Z');
  const settings = { ...defaultPrintSettings(), receipt: printer };
  await addJobs(store, [{ id: 'a', role: 'receipt', slip: receiptSlip(order, ctx), created_at: t0.toISOString() },
    { id: 'b', role: 'kitchen', slip: kitchenSlip(order, ctx), created_at: t0.toISOString() }]);
  // the kitchen printer is not set, so only the receipt is due
  assert.equal(nextJob(store.q, settings, t0)?.id, 'a');
  await jobFailed(store, 'a', 'Printer is off', t0);
  assert.equal(nextJob(store.q, settings, t0), null, 'not straight away');
  assert.equal(nextJob(store.q, settings, new Date(t0.getTime() + 10_000))?.id, 'a', 'after 10 seconds');
  for (let i = 1; i < MAX_AUTO_TRIES; i++) await jobFailed(store, 'a', 'Printer is off', t0);
  assert.equal(store.q.jobs[0].next_at, null, 'stopped trying on its own');
  assert.equal(nextJob(store.q, settings, new Date(t0.getTime() + 3600e3)), null);
  assert.equal(stuckJobs(store.q).length, 1);
  await retryJobs(store, t0, 'a');
  assert.equal(nextJob(store.q, settings, t0)?.id, 'a');
  await jobDone(store, 'a');
  assert.deepEqual(store.q.jobs.map((j) => j.id), ['b']);
});

test('two changes to the queue at once both land', async () => {
  const store = memStore();
  const slip = receiptSlip(order, ctx);
  await Promise.all([1, 2, 3].map((i) => addJobs(store, [{ id: `j${i}`, role: 'receipt', slip, created_at: new Date().toISOString() }])));
  assert.equal(store.q.jobs.length, 3);
  await Promise.all([jobDone(store, 'j1'), updatePrints(store, (q) => q)]);
  assert.equal(store.q.jobs.length, 2);
});

test('a long printer outage keeps every slip until it prints or is removed', async () => {
  const store = memStore();
  const slip = kitchenSlip(order, ctx);
  for (let i = 0; i < 60; i++) await addJobs(store, [{ id: `j${i}`, role: 'kitchen', slip, created_at: new Date().toISOString() }]);
  assert.equal(store.q.jobs.length, 60);
  assert.equal(store.q.jobs[0].id, 'j0', 'the first sale is still there');
});

test('a sale with a ZATCA invoice prints as a tax invoice (QR under it); a voided one as its credit note', () => {
  const seller = { name: 'TEST First Taste', vatNumber: '399999999900003', address: sellerAddress({ street: 'شارع تجريبي', building: '1234', district: 'حي تجريبي', city: 'الرياض', postalCode: '12345' }), env: 'sandbox' };
  const signed = { ...order, zatca: { number: 'A12', qr: 'QR-INVOICE', vat_h: 392, total_h: 3000 } };
  const r = receiptSlip(signed, { ...ctx, seller });
  assert.deepEqual(r.tax, { doc: 'invoice', number: 'A12', vatNumber: '399999999900003', sellerName: 'TEST First Taste', sellerAddress: '1234 شارع تجريبي، حي تجريبي، الرياض 12345', qr: 'QR-INVOICE', test: true });
  assert.equal(r.vat, '3.92'); // the VAT the invoice states
  const v = receiptSlip({ ...signed, status: 'VOIDED', zatca_credit: { number: 'A12-V', qr: 'QR-CREDIT', vat_h: 392, total_h: 3000 } }, { ...ctx, seller });
  assert.equal(v.tax?.doc, 'credit');
  assert.equal(v.tax?.qr, 'QR-CREDIT');
  assert.equal(receiptSlip(order, { ...ctx, seller }).tax, null); // no invoice: a test receipt
  assert.equal(kitchenSlip(signed, { ...ctx, seller }).tax, null);
});
