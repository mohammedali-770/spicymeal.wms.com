import assert from 'node:assert/strict';
import test from 'node:test';
import { filterSupItems, onlyThis, poFromQuote, priceBody, priceProblem, qtSendText, quoteActions, quoteNote, quotesRoute, readAsk, supImportRows, supRows, type Quote, type QuoteMsg, type SupItem } from '../src/lib/quotes-core.ts';

const item = (id: number, name: string, sups: [number, string, string | null][], extra: Partial<SupItem> = {}): SupItem => ({
  id, item_code: 'I' + id, item_name: name, item_name_ar: null, unit: 'kg', category: 'Dry', source_code: 'WH', source_name: 'Warehouse', last_bought_from: null,
  suppliers: sups.map(([supplier_id, supplier_name, whatsapp]) => ({ supplier_id, supplier_name, whatsapp, contact_name: null })), ...extra,
});
const items = [item(1, 'Rice', [[10, 'ABC', '966500000001'], [11, 'Najd', null]]), item(2, 'Oil', [[10, 'ABC', '966500000001'], [12, 'Gulf', '966500000002']]), item(3, 'Salt', [])];

test('quotations: website links open the native screens for the manager and the administrator', () => {
  assert.deepEqual(quotesRoute('#/quotes?tab=closed', 'WAREHOUSE_MANAGER'), { pathname: '/quotes', params: { tab: 'closed' } });
  assert.deepEqual(quotesRoute('#/quotes/new?item=1,2', 'WAREHOUSE_MANAGER'), { pathname: '/quotes/new', params: { item: '1,2' } });
  assert.deepEqual(quotesRoute('#/quotes/7', 'ADMIN'), { pathname: '/quotes/[id]', params: { id: '7' } });
  assert.deepEqual(quotesRoute('#/item-suppliers', 'ADMIN'), { pathname: '/quotes/suppliers', params: {} });
  assert.equal(quotesRoute('#/quotes/new', 'ADMIN'), null); // only the manager asks
  assert.equal(quotesRoute('#/quotes', 'CFO'), null);
});

test('quotations: each supplier gets one message with the items they sell', () => {
  let r = readAsk([{ key: 1, item: '1', qty: '5' }, { key: 2, item: '2', qty: '' }, { key: 3, item: '', qty: '' }], items, new Set());
  assert.equal(r.ok, true);
  assert.deepEqual(r.lines.map((l) => [l.item_id, l.quantity]), [[1, 5], [2, null]]);
  assert.deepEqual(r.suppliers.map((s) => [s.supplier_name, s.items]), [['ABC', ['Rice', 'Oil']], ['Najd', ['Rice']], ['Gulf', ['Oil']]]);
  assert.deepEqual(r.to.map((s) => s.supplier_id), [10, 12]); // Najd has no WhatsApp number
  // unticking ABC leaves Rice with nobody to ask
  r = readAsk([{ key: 1, item: '1', qty: '5' }, { key: 2, item: '2', qty: '' }], items, new Set([10]));
  assert.deepEqual(r.left.map((l) => l.it.item_name), ['Rice']);
  assert.equal(r.ok, false);
  // an item with no supplier, a bad quantity, or the same item twice stop the send
  assert.equal(readAsk([{ key: 1, item: '3', qty: '' }], items, new Set()).noSupplier, 1);
  assert.equal(readAsk([{ key: 1, item: '1', qty: '2.5' }], items, new Set()).bad, 1);
  assert.equal(readAsk([{ key: 1, item: '1', qty: '' }, { key: 2, item: '1', qty: '' }], items, new Set()).bad, 1);
  // from a suggested order only that supplier stays ticked
  assert.deepEqual([...onlyThis([{ supplier_id: 10 }, { supplier_id: 12 }], 12)], [10]);
  assert.deepEqual([...onlyThis([{ supplier_id: 10 }], 99)], []);
});

const msg = (over: Partial<QuoteMsg>): QuoteMsg => ({ id: 1, direction: 'OUT', status: 'SENT', delivery: null, phone: '9665', body: 'Hi', last_error: null, media_mime: null, media_name: null, media_error: null, has_file: false, created_at: '', sent_at: null, user_name: null, link: null, ...over });

test('quotations: what the manager can do with a request, and the note above it', () => {
  const q = { status: 'OPEN' as const, po_id: null, can_reply: true, messages: [msg({ status: 'BY_HAND', link: 'https://wa.me/9665?text=Hi' })] };
  assert.deepEqual(quoteActions(q, 'WAREHOUSE_MANAGER'), { close: true, price: true, order: false, byHand: 'https://wa.me/9665?text=Hi', reply: true });
  assert.deepEqual(quoteActions(q, 'ADMIN'), { close: false, price: false, order: false, byHand: null, reply: false });
  assert.equal(quoteActions({ ...q, status: 'QUOTED' }, 'WAREHOUSE_MANAGER').order, true);
  assert.equal(quoteActions({ ...q, status: 'CLOSED' }, 'WAREHOUSE_MANAGER').reply, false);
  assert.equal(quoteNote(q)!.tone, 'warn');
  assert.equal(quoteNote({ status: 'OPEN', messages: [msg({ status: 'FAILED' })] })!.tone, 'bad');
  assert.equal(quoteNote({ status: 'OPEN', messages: [msg({})] }), null);
  assert.equal(qtSendText('SENT', 'read'), 'Read');
  assert.equal(qtSendText('BY_HAND'), 'Send it from your phone');
});

test('quotations: the price form and the purchase order it fills', () => {
  assert.equal(priceProblem({ p1: '12.50', p2: '' }, '3'), null);
  assert.equal(priceProblem({ p1: '12.505' }, ''), 'Enter prices like 12.50');
  assert.equal(priceProblem({ p1: '1' }, '2.5'), 'Delivery days must be a whole number');
  assert.deepEqual(priceBody([{ item_id: 1 }, { item_id: 2 }], { p1: '1,200.50', p2: '', lead: ' 3 ', until: '', qn: 'cash' }),
    { lines: [{ item_id: 1, unit_price: '1200.50' }, { item_id: 2, unit_price: '' }], lead_days: '3', valid_until: null, quote_note: 'cash' });
  const lines = [{ item_id: 1, unit_price_h: 1250, quantity: 4 }, { item_id: 2, unit_price_h: null, quantity: 1 }, { item_id: 3, unit_price_h: 300, quantity: null }] as Quote['lines'];
  assert.deepEqual(poFromQuote({ lines }), [{ item: '1', qty: '4', price_h: 1250 }, { item: '3', qty: '', price_h: 300 }]);
});

test('item suppliers: search, the sheet to share, and reading an uploaded one', () => {
  assert.deepEqual(filterSupItems(items, 'gulf', false).map((i) => i.id), [2]);
  assert.deepEqual(filterSupItems(items, '', true).map((i) => i.id), [3]);
  const rows = supRows(items);
  assert.deepEqual(rows[0], ['Item code', 'Item', 'Supplier', 'WhatsApp number', 'Contact person']);
  assert.deepEqual(rows[1], ['I1', 'Rice', 'ABC', '+966500000001', '']);
  assert.deepEqual(rows.at(-1), ['I3', 'Salt', '', '', '']);
  const up = supImportRows([['Title'], ['Code', 'Supplier', 'Phone'], ['I1', 'ABC', '0500'], ['I2', '', ''], ['I3', ' Gulf ', '']], 1, { item_code: 0, supplier_name: 1, whatsapp: 2, contact_name: '' });
  assert.deepEqual(up, [{ row: 3, item_code: 'I1', supplier_name: 'ABC', whatsapp: '0500', contact_name: '' }, { row: 5, item_code: 'I3', supplier_name: 'Gulf', whatsapp: '', contact_name: '' }]);
});
