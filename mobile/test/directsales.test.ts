import assert from 'node:assert/strict';
import test from 'node:test';
import { directSalesRoute, profit, readSale, returnBody, saleNote, type DsItem, type SaleDraft } from '../src/lib/directsales-core.ts';

const item = (id: number, available: number, price_h: number | null): DsItem => ({ id, item_code: 'W' + id, item_name: 'TEST ' + id, item_name_ar: null, category: 'Dry', unit: 'box', available, price_h });
const o = { vat_rate_bp: 1500, items: [item(1, 20, 6000), item(2, 100, null), item(3, 5, 37)] };
const line = (item: string, qty: string, price = ''): SaleDraft => ({ key: 1, item, qty, price });

test('direct sales: website links open the native screens for each role', () => {
  assert.deepEqual(directSalesRoute('#/direct-sales?tab=invoiced', 'WAREHOUSE_MANAGER'), { pathname: '/direct', params: { tab: 'invoiced' } });
  assert.deepEqual(directSalesRoute('#/direct-sales/new?from=3', 'WAREHOUSE_MANAGER'), { pathname: '/direct/new', params: { from: '3' } });
  assert.equal(directSalesRoute('#/direct-sales/new', 'ACCOUNTANT'), null);
  for (const r of ['WAREHOUSE_MANAGER', 'ACCOUNTANT', 'CFO', 'ADMIN']) assert.deepEqual(directSalesRoute('#/direct-sales/7', r), { pathname: '/direct/[id]', params: { id: '7' } });
  assert.deepEqual(directSalesRoute('#/selling-prices', 'CFO'), { pathname: '/direct/prices', params: {} });
  assert.equal(directSalesRoute('#/selling-prices', 'WAREHOUSE_MANAGER'), null);
  assert.equal(directSalesRoute('#/direct-sales', 'BRANCH'), null);
});

test('direct sales: totals, the list price, and what needs the CFO', () => {
  let r = readSale([line('1', '5'), line('', '')], o);
  assert.deepEqual([r.sub, r.vat, r.total, r.special, r.bad], [30000, 4500, 34500, false, 0]);
  assert.deepEqual(r.lines, [{ item_id: 1, quantity: 5, unit_price: null }]);
  r = readSale([line('1', '1', '60')], o); // the list price typed out is still the list price
  assert.equal(r.special, false);
  r = readSale([line('1', '2', '55'), line('2', '10', '7')], o);
  assert.deepEqual([r.sub, r.special, r.lines[1].unit_price], [18000, true, '7.00']);
  const problems = (l: SaleDraft[]) => readSale(l, o).state.map((x) => x.problem);
  assert.deepEqual(problems([line('1', '21'), line('2', '1'), line('3', '0'), line('', '4'), line('3', '1', 'x')]), ['over', 'price', 'qty', 'item', 'price']);
  assert.deepEqual(problems([line('3', '1'), line('3', '1')]), [null, 'twice']);
});

test('direct sales: the note, the profit and the returned goods', () => {
  assert.equal(saleNote({ status: 'READY', invoice_id: null }).tone, 'warn');
  assert.equal(saleNote({ status: 'INVOICED', invoice_id: 1 }).tone, 'ok');
  assert.match(saleNote({ status: 'CANCELLED', invoice_id: 1 }).phrase, /back in stock/);
  assert.match(saleNote({ status: 'CANCELLED', invoice_id: null }).phrase, /withdrawn/);
  assert.deepEqual(profit({ subtotal_h: 30000, cost_h: 20000 }), { h: 10000, pct: 33.3 });
  assert.equal(profit({ subtotal_h: 30000, cost_h: null }), null);
  const l = (item_id: number, quantity: number, returned: number) => ({ item_id, item_code: 'W', item_name: 'TEST', quantity, returned, unit_price_h: 100 });
  const sale = { id: 1, number: 'DS-2026-0001', source_code: 'WH', source_name: 'Warehouse', lines: [l(1, 5, 5), l(2, 5, 1), l(3, 2, 0)] };
  assert.deepEqual(returnBody(sale, { date: '2026-12-23', reason: 'TEST', einvoice_no: '', q2: ' 3 ' }).returns, [{ item_id: 2, quantity: '3' }, { item_id: 3, quantity: '' }]);
});
