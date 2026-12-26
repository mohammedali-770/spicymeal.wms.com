import { test } from 'node:test';
import assert from 'node:assert/strict';
import { barcode39, batchLabelsHtml, expectFor, isFactoryMgr, labelCount, menuRecipeText, menuRows, plainDigits, prodRoute, q4, readRecipe, readSide, signedPct, type Batch, type MenuItem, type RecipeLine } from '../src/lib/prod-core.ts';
import { booksRoute } from '../src/lib/books-core.ts';
import { finStockRoute } from '../src/lib/finstock-core.ts';
import { stockRoute } from '../src/lib/stock-core.ts';

test('factory links open natively for the right roles', () => {
  assert.deepEqual(prodRoute('#/production', 'WAREHOUSE_MANAGER'), { pathname: '/prod', params: {} });
  assert.deepEqual(prodRoute('#/plan?date=2026-12-24', 'WAREHOUSE_MANAGER'), { pathname: '/prod/plan', params: { date: '2026-12-24' } });
  assert.deepEqual(prodRoute('#/recipes/12', 'WAREHOUSE_MANAGER'), { pathname: '/prod/recipe/[id]', params: { id: '12' } });
  assert.equal(prodRoute('#/recipes/12', 'ACCOUNTANT'), null, 'only the factory manager edits a recipe');
  assert.equal(prodRoute('#/recipes', 'ADMIN')?.pathname, '/prod/recipes');
  assert.deepEqual(prodRoute('#/yield-check?from=2026-12-01&to=2026-12-22', 'CFO'), { pathname: '/prod/yield-check', params: { from: '2026-12-01', to: '2026-12-22' } });
  assert.equal(prodRoute('#/yield', 'ACCOUNTANT')?.pathname, '/prod/yield');
  assert.equal(prodRoute('#/yield', 'ADMIN'), null);
  assert.deepEqual(prodRoute('#/labels/7', 'WAREHOUSE_MANAGER'), { pathname: '/prod/labels/[id]', params: { id: '7' } });
  assert.equal(prodRoute('#/plan', 'BRANCH'), null);
  assert.equal(prodRoute('#/recipes', 'BRANCH'), null);
  assert.ok(isFactoryMgr({ role: 'WAREHOUSE_MANAGER', warehouse_code: 'FAC' }));
  assert.ok(!isFactoryMgr({ role: 'WAREHOUSE_MANAGER', warehouse_code: 'WH' }));
});

test('no earlier screen family takes the factory links', () => {
  for (const h of ['#/production', '#/plan', '#/recipes', '#/yield-check', '#/yield', '#/labels/3'])
    for (const r of ['WAREHOUSE_MANAGER', 'ACCOUNTANT', 'CFO', 'ADMIN']) {
      assert.equal(stockRoute(h, r), null, `${h} ${r}`);
      assert.equal(booksRoute(h, r), null, `${h} ${r}`);
      assert.equal(finStockRoute(h, r), null, `${h} ${r}`);
    }
});

test('recipe lines: decimals up to 3, above 0, Arabic digits, duplicates found', () => {
  const r = readRecipe([{ key: 1, item: '5', qty: '0.25' }, { key: 2, item: '', qty: '' }, { key: 3, item: '6', qty: '٠٫٥' }, { key: 4, item: '7', qty: '0' }, { key: 5, item: '', qty: '1' }, { key: 6, item: '8', qty: '1.2345' }]);
  assert.deepEqual(r.lines, [{ item_id: 5, quantity: '0.25' }, { item_id: 6, quantity: '0.5' }]);
  assert.deepEqual(r.bad, [4, 5, 6]);
  assert.equal(r.twice, false);
  assert.equal(readRecipe([{ key: 1, item: '5', qty: '1' }, { key: 2, item: '5', qty: '2' }]).twice, true);
  assert.equal(plainDigits('١٢،٥'), '12.5');
});

test('production lines: whole quantities, optional kg, an item with no quantity is left out', () => {
  const r = readSide([
    { key: 1, item: '1', qty: '40', kg: '52.5' }, { key: 2, item: '2', qty: '', kg: '' }, { key: 3, item: '', qty: '', kg: '' },
    { key: 4, item: '3', qty: '2.5', kg: '' }, { key: 5, item: '', qty: '3', kg: '' }, { key: 6, item: '4', qty: '5', kg: 'x' }, { key: 7, item: '5', qty: '0', kg: '' },
  ]);
  assert.deepEqual(r.lines, [{ item_id: 1, quantity: 40, weight_kg: '52.5' }]);
  assert.deepEqual(r.bad, [4, 5, 6, 7]);
  assert.equal(r.units, 40);
});

test('what the recipes expect against what was entered', () => {
  const rl = (o: number, i: number, q: number, n: string): RecipeLine => ({ output_item_id: o, input_item_id: i, quantity: q, item_code: 'C' + i, item_name: n, item_name_ar: null, unit: null });
  const recipes = new Map([[10, [rl(10, 1, 0.25, 'Whole chicken')]], [11, [rl(11, 1, 0.5, 'Whole chicken'), rl(11, 2, 0.1, 'Spice')]]]);
  const e = expectFor([{ item_id: 10, quantity: 40 }, { item_id: 11, quantity: 20 }, { item_id: 12, quantity: 5 }], [{ item_id: 1, quantity: 22 }], recipes);
  assert.equal(e.noRecipe, 1);
  assert.deepEqual(e.rows, [{ item_id: 1, name: 'Whole chicken', expected: 20, used: 22, over: 10 }, { item_id: 2, name: 'Spice', expected: 2, used: 0, over: null }]);
  assert.equal(signedPct(4.5), '+4.5%');
  assert.equal(signedPct(-2), '-2%');
  assert.equal(signedPct(null), '—');
});

test('labels: barcode, counts and one label per copy', () => {
  assert.match(barcode39('ab-1'), /^<svg class="bc" viewBox="0 0 \d+ 34"/);
  assert.equal(barcode39('X').match(/<rect/g)?.length, 15, 'start, X and stop: 5 bars each');
  assert.equal(labelCount('3'), 3);
  assert.equal(labelCount('٢'), 2);
  assert.equal(labelCount('-4'), 0);
  assert.equal(labelCount('9999'), 500);
  const b = { id: 9, production_date: '2026-12-22', company: { company_name: 'Spicy <Meal>' },
    outputs: [{ item_id: 1, item_code: 'NUG', item_name: 'Nuggets', item_name_ar: 'ناجتس', unit: 'bag', quantity: 4, weight_g: null, expiry_date: '2026-12-29' }, { item_id: 2, item_code: 'WNG', item_name: 'Wings', item_name_ar: null, unit: 'bag', quantity: 2, weight_g: null, expiry_date: null }] } as unknown as Batch;
  const html = batchLabelsHtml(b, [2, 0], { batch: 'Batch', produced: 'Produced', useBy: 'Use by' }, (d) => d);
  assert.equal(html.match(/class="l"/g)?.length, 2);
  assert.ok(html.includes('NUG-9') && !html.includes('WNG-9'));
  assert.ok(html.includes('Spicy &#60;Meal&#62;'), 'names are escaped');
});

test('menu recipes: the links, the rows and quantities up to 4 decimals', () => {
  // the tab opens for everyone who sees recipes; the edit screen only for the administrator and the CFO
  assert.deepEqual(prodRoute('#/recipes?tab=menu', 'ACCOUNTANT'), { pathname: '/prod/recipes', params: { tab: 'menu' } });
  assert.deepEqual(prodRoute('#/recipes/menu?item=a%20b&size=L', 'CFO'), { pathname: '/prod/menu-recipe', params: { item: 'a b', size: 'L' } });
  assert.equal(prodRoute('#/recipes/menu?item=m1', 'ADMIN')?.pathname, '/prod/menu-recipe');
  assert.deepEqual(prodRoute('#/recipes/menu?item=m1', 'WAREHOUSE_MANAGER'), { pathname: '/prod/recipes', params: { tab: 'menu' } }, 'the others land on the list');
  assert.equal(prodRoute('#/recipes/menu?item=m1', 'BRANCH'), null);

  const items: MenuItem[] = [
    { menu_item_id: 'm1', name_en: 'Chicken Meal', name_ar: 'وجبة دجاج', category_en: 'Meals', category_ar: null, sizes: [
      { size_key: 'r', size: 'Regular', price_h: 2300, version: 2, lines: [{ item_id: 5, quantity: 0.15, item_code: 'CH', item_name: 'Chicken', item_name_ar: 'دجاج', unit: 'kg' }, { item_id: 6, quantity: 1, item_code: 'BX', item_name: 'Box', unit: 'pc' }] },
      { size_key: 'l', size: 'Large', price_h: 2900, version: null, lines: [] },
    ] },
    { menu_item_id: 'm2', name_en: 'Hummus', name_ar: null, category_en: 'Sides', category_ar: null, sizes: [{ size_key: 'h', size: null, price_h: 700, version: null, lines: [] }] },
  ];
  assert.deepEqual(menuRows({ items }).map((x) => x.key), ['m1|r', 'm1|l', 'm2|h']);
  assert.deepEqual(menuRows({ items }, '', true).map((x) => x.key), ['m1|l', 'm2|h'], 'only the ones without a recipe');
  assert.deepEqual(menuRows({ items }, 'chicken').map((x) => x.key), ['m1|r', 'm1|l'], 'by the menu item');
  assert.deepEqual(menuRows({ items }, 'box').map((x) => x.key), ['m1|r'], 'by an ingredient');
  assert.deepEqual(menuRows({ items }, 'دجاج').map((x) => x.key), ['m1|r', 'm1|l'], 'by the Arabic name');
  assert.deepEqual(menuRows({ items }, ' sides ').map((x) => x.key), ['m2|h']);
  assert.equal(menuRecipeText(items[0].sizes[0].lines), '0.15 × Chicken + 1 × Box');
  assert.equal(q4(0.0125), '0.0125');
  assert.equal(q4(2), '2');

  const r = readRecipe([{ key: 1, item: '5', qty: '0.0125' }, { key: 2, item: '6', qty: '0.12345' }, { key: 3, item: '', qty: '' }], 4);
  assert.deepEqual(r.lines, [{ item_id: 5, quantity: '0.0125' }]);
  assert.deepEqual(r.bad, [2], 'a fifth decimal is refused');
  assert.deepEqual(readRecipe([{ key: 1, item: '5', qty: '0.0125' }]).bad, [1], 'a factory recipe still stops at 3 decimals');
});
