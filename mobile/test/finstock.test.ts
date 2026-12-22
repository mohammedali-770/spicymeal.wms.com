import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fillBlanks, filterItems, finStockRoute, offCost, parsePrice, pctOrDash, readPrices } from '../src/lib/finstock-core.ts';

test('finance stock links open natively for accounts and the CFO', () => {
  assert.deepEqual(finStockRoute('#/summary?from=2026-12-01', 'CFO'), { pathname: '/books/stock-summary', params: { from: '2026-12-01' } });
  assert.deepEqual(finStockRoute('#/statement?branch_id=3&month=2026-11', 'ACCOUNTANT'), { pathname: '/books/statement', params: { branch_id: '3', month: '2026-11' } });
  assert.equal(finStockRoute('#/stock-value', 'ACCOUNTANT')?.pathname, '/books/stock-value');
  assert.deepEqual(finStockRoute('#/costs?missing=1', 'ACCOUNTANT'), { pathname: '/books/costs', params: { missing: '1' } });
  assert.equal(finStockRoute('#/food-cost', 'ADMIN')?.pathname, '/books/food-cost', 'the administrator sees transfer prices');
  assert.equal(finStockRoute('#/costs', 'ADMIN'), null);
  assert.equal(finStockRoute('#/summary', 'BRANCH'), null);
  assert.equal(finStockRoute('#/statement-check', 'CFO'), null);
});

test('items are found by code or either name, and by where they come from', () => {
  const it = (id: number, code: string, name: string, ar: string | null, src: string) => ({ id, item_code: code, item_name: name, item_name_ar: ar, unit: null, source_code: src, source_name: '' });
  const rows = [it(1, 'W0001', 'French fries', 'بطاطس', 'WH'), it(2, 'F0002', 'Dinner bag', null, 'FAC')];
  assert.deepEqual(filterItems(rows, { q: 'fries' }).map((i) => i.id), [1]);
  assert.deepEqual(filterItems(rows, { q: 'بطاطس' }).map((i) => i.id), [1]);
  assert.deepEqual(filterItems(rows, { q: 'f0002' }).map((i) => i.id), [2]);
  assert.deepEqual(filterItems(rows, { src: 'FAC' }).map((i) => i.id), [2]);
});

test('new prices are read like the website: plain numbers, Arabic digits, wrong ones flagged', () => {
  assert.equal(parsePrice('1,234.5'), 123450);
  assert.equal(parsePrice('١٢٫٥٠'), 1250);
  assert.equal(parsePrice(''), null);
  assert.ok(Number.isNaN(parsePrice('12.345')));
  assert.deepEqual(readPrices({ 1: '12.5', 2: '', 3: 'abc', 4: '٧' }, 'unit_cost'), { lines: [{ item_id: 1, unit_cost: '12.50' }, { item_id: 4, unit_cost: '7.00' }], bad: [3] });
  assert.deepEqual(readPrices({ 9: '3' }, 'price').lines, [{ item_id: 9, price: '3.00' }]);
});

test('fill blanks copies the last purchase price only where nothing is typed', () => {
  const f = fillBlanks([{ id: 1, last_purchase_h: 5200 }, { id: 2, last_purchase_h: null }, { id: 3, last_purchase_h: 100 }], { 3: '2' });
  assert.deepEqual(f, { typed: { 1: '52.00', 3: '2' }, n: 1 });
  assert.equal(offCost({ last_purchase_h: 106, unit_cost_h: 100 }), true);
  assert.equal(offCost({ last_purchase_h: 104, unit_cost_h: 100 }), false);
  assert.equal(offCost({ last_purchase_h: null, unit_cost_h: 100 }), false);
  assert.equal(pctOrDash(null), '—'); assert.equal(pctOrDash(31.5), '31.5%');
});
