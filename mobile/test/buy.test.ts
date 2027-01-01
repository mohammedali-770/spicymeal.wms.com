import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  buyRoute, farFromCost, invState, isFactory, lastMonth, parseSar, parseStatement, poActions, poNote, readInLines, readInvoice, readPoLines, receiptTotal,
  receiveStart, sarIn, stProblems, type InLine, type Po,
} from '../src/lib/buy-core.ts';

const line = (k: number, item: string, qty: string, price = '', extra: Partial<InLine> = {}): InLine => ({ key: k, item, qty, price, expiry: '', lot: '', kg: '', ...extra });

test('money as typed: halalas, empty or wrong', () => {
  assert.equal(parseSar('12.5'), 1250);
  assert.equal(parseSar('1,234.50'), 123450);
  assert.equal(parseSar(' '), null);
  assert.ok(Number.isNaN(parseSar('1.234')));
  assert.ok(Number.isNaN(parseSar('abc')));
  assert.equal(sarIn(5200), '52.00');
  assert.equal(sarIn(null), '');
});

test('purchase order lines: empty skipped, half-filled wrong, total in halalas', () => {
  const r = readPoLines([{ key: 1, item: '4', qty: '10', price: '2.50' }, { key: 2, item: '', qty: '', price: '' }, { key: 3, item: '5', qty: '', price: '1' }, { key: 4, item: '6', qty: '2', price: '' }]);
  assert.deepEqual(r.lines, [{ item_id: 4, quantity: 10, unit_price: '2.50' }]);
  assert.equal(r.bad, 2);
  assert.equal(r.total, 2500);
});

test('goods arriving without an order: price optional, weight checked', () => {
  const r = readInLines([line(1, '4', '3'), line(2, '5', '2', '1.25', { expiry: '2027-01-10', lot: ' L7 ', kg: '1.5' }), line(3, '', ''), line(4, '6', '1', '', { kg: 'x' })]);
  assert.deepEqual(r.lines[1], { item_id: 5, quantity: 2, unit_price: '1.25', expiry_date: '2027-01-10', supplier_lot: 'L7', weight_kg: '1.5' });
  assert.equal(r.lines[0].unit_price, null);
  assert.equal(r.bad, 1);
  assert.equal(r.units, 5);
  assert.equal(readInLines([line(1, '4', '')]).bad, 1);
});

const po = (extra: Partial<Po> = {}): Po => ({
  id: 1, number: 'PO-1', status: 'APPROVED', order_date: '2026-12-21', expected_date: null, total_h: 600000, placed_at: null, sent_at: null, supplier_name: 'ABC',
  source_name: 'Central Warehouse', source_code: 'WH', created_by_name: 'x', supplier_id: 1, notes: null, approved_at: null, approved_by_name: null, rejected_at: null,
  rejected_by_name: null, reject_reason: null, close_reason: null, supplier_phone: null, supplier_contact: null, approval_limit_h: 500000,
  lines: [{ item_id: 1, item_code: 'W1', item_name: 'A', item_name_ar: null, unit: 'unit', quantity: 10, unit_price_h: 500, received: 4 },
    { item_id: 2, item_code: 'W2', item_name: 'B', item_name_ar: null, unit: 'unit', quantity: 5, unit_price_h: 300, received: 5 }],
  receipts: [], ...extra,
});

test('a delivery against an order starts with what is still to come; differences are counted', () => {
  const start = receiveStart(po());
  assert.deepEqual(start.map((l) => [l.item, l.qty, l.price]), [['1', '6', '5.00'], ['2', '', '3.00']]);
  const r = readInLines([{ ...start[0], qty: '8', price: '5.50' }, start[1]], { priceRequired: true, left: { 1: 6, 2: 0 }, poPrice: { 1: 500, 2: 300 } });
  assert.equal(r.lines.length, 1);
  assert.equal(r.over, 1);
  assert.equal(r.priceUp, 1);
  assert.equal(readInLines([{ ...start[0], price: '' }], { priceRequired: true, left: { 1: 6 } }).bad, 1);
});

test('what can be done with an order depends on its state and the role', () => {
  assert.deepEqual(poActions(po(), 'WAREHOUSE_MANAGER'), { edit: false, receive: true, sent: true, cancel: true, close: false, decide: false });
  assert.equal(poActions(po({ status: 'PARTIALLY_RECEIVED', receipts: [{ id: 1, received_date: '', invoice_no: null, received_by_name: '', units: 4 }] }), 'WAREHOUSE_MANAGER').cancel, false);
  assert.equal(poActions(po({ status: 'PARTIALLY_RECEIVED' }), 'WAREHOUSE_MANAGER').close, true);
  assert.equal(poActions(po({ status: 'DRAFT' }), 'WAREHOUSE_MANAGER').edit, true);
  for (const who of ['ADMIN', 'CFO']) assert.equal(poActions(po({ status: 'PENDING_APPROVAL' }), who).decide, true);
  assert.equal(poActions(po({ status: 'PENDING_APPROVAL' }), 'ACCOUNTANT').decide, false);
  assert.deepEqual(Object.values(poActions(po(), 'ACCOUNTANT')).filter(Boolean), []);
});

test('order note', () => {
  assert.match(poNote(po({ status: 'PENDING_APPROVAL' }), 'ADMIN')!.phrase, /^Waiting for your approval: the total/);
  assert.match(poNote(po({ status: 'PENDING_APPROVAL' }), 'CFO')!.phrase, /^Waiting for your approval/);
  assert.match(poNote(po({ status: 'PENDING_APPROVAL' }), 'WAREHOUSE_MANAGER')!.phrase, /^Waiting for the CFO/);
  assert.match(poNote(po({ status: 'PENDING_APPROVAL', total_h: 100 }), 'WAREHOUSE_MANAGER')!.phrase, /together with other orders/);
  assert.match(poNote(po({ sent_at: 'x' }), 'WAREHOUSE_MANAGER')!.phrase, /^Sent to the supplier/);
  assert.equal(poNote(po(), 'ACCOUNTANT'), null);
  assert.equal(poNote(po({ status: 'CLOSED', close_reason: 'gone' }), 'ACCOUNTANT')!.phrase, 'Closed with items not delivered: {reason}');
});

test('invoice state, cost check and prices', () => {
  assert.equal(invState({ request_status: 'PAID', matched_at: null, unpriced: 0, invoice_no: 'x' }), 'PAID');
  assert.equal(invState({ request_status: 'SUBMITTED', matched_at: 'x', unpriced: 0, invoice_no: 'x' }), 'IN_REQUEST');
  assert.equal(invState({ request_status: null, matched_at: 'x', unpriced: 0, invoice_no: 'x' }), 'MATCHED');
  assert.equal(invState({ request_status: null, matched_at: null, unpriced: 0, invoice_no: null }), 'INCOMPLETE');
  assert.equal(invState({ request_status: null, matched_at: null, unpriced: 0, invoice_no: 'x' }), 'TO_CHECK');
  assert.equal(farFromCost(106, 100), true);
  assert.equal(farFromCost(104, 100), false);
  assert.equal(farFromCost(null, 100), false);
  assert.deepEqual(readInvoice([{ item_id: 1, quantity: 2 }, { item_id: 2, quantity: 3 }], { 1: '1.50', 2: '' }), { bad: 0, total: 300 });
  assert.equal(readInvoice([{ item_id: 1, quantity: 2 }], { 1: 'x' }).bad, 1);
  assert.equal(receiptTotal({ lines: [{ item_code: '', item_name: '', quantity: 2, unit_cost_h: 100 }] }), 200);
  assert.equal(receiptTotal({ lines: [{ item_code: '', item_name: '', quantity: 2, unit_cost_h: null }] }), null);
});

test('statement lines from typing or Excel', () => {
  const r = parseStatement('INV-1001, 1150.00\nINV 1002\t2,300.5\n\nnonsense');
  assert.deepEqual(r.lines, [{ invoice_no: 'INV-1001', amount: '1150.00' }, { invoice_no: 'INV 1002', amount: '2300.5' }]);
  assert.deepEqual(r.bad, ['nonsense']);
  assert.deepEqual(parseStatement('5/12/2026, 480.00\n2026-12-06 INV-3, 20\nINV-4\t07-12-2026\t30\n31/02/2026, 1').lines, [{ invoice_no: '', date: '2026-12-05', amount: '480.00' },
    { invoice_no: 'INV-3', date: '2026-12-06', amount: '20' }, { invoice_no: 'INV-4', date: '2026-12-07', amount: '30' }, { invoice_no: '31/02/2026', amount: '1' }]);
  assert.equal(stProblems({ counts: { differs: 1, not_ours: 2, duplicate: 0, not_priced: 1, missing: 3 } }), 7);
  assert.deepEqual(lastMonth('2026-12-21'), { from: '2026-11-01', to: '2026-11-30' });
  assert.deepEqual(lastMonth('2027-01-05'), { from: '2026-12-01', to: '2026-12-31' });
});

test('factory manager, and purchasing links that open natively', () => {
  assert.equal(isFactory({ role: 'WAREHOUSE_MANAGER', warehouse_code: 'FAC' }), true);
  assert.equal(isFactory({ role: 'WAREHOUSE_MANAGER', warehouse_code: 'WH' }), false);
  assert.deepEqual(buyRoute('#/po?tab=done', 'ADMIN'), { pathname: '/buy', params: { tab: 'done' } });
  assert.deepEqual(buyRoute('#/po/7', 'CFO'), { pathname: '/buy/po/[id]', params: { id: '7' } });
  assert.deepEqual(buyRoute('#/po/new?suggest=0', 'WAREHOUSE_MANAGER'), { pathname: '/buy/edit', params: { suggest: '0' } });
  assert.deepEqual(buyRoute('#/po/7/edit', 'WAREHOUSE_MANAGER'), { pathname: '/buy/edit', params: { id: '7' } });
  assert.deepEqual(buyRoute('#/po/7/receive', 'WAREHOUSE_MANAGER'), { pathname: '/buy/receive/[id]', params: { id: '7' } });
  assert.equal(buyRoute('#/po/new', 'ADMIN'), null);
  assert.equal(buyRoute('#/supplier', 'WAREHOUSE_MANAGER')?.pathname, '/buy/receiving');
  assert.equal(buyRoute('#/invoices', 'ACCOUNTANT')?.pathname, '/buy/invoices');
  assert.deepEqual(buyRoute('#/invoices/6', 'CFO'), { pathname: '/buy/invoice/[id]', params: { id: '6' } });
  assert.equal(buyRoute('#/invoices', 'WAREHOUSE_MANAGER'), null);
  assert.equal(buyRoute('#/statement-check', 'ACCOUNTANT')?.pathname, '/buy/statement');
  assert.equal(buyRoute('#/po', 'BRANCH'), null);
});
