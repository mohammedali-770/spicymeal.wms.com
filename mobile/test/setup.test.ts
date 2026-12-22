import assert from 'node:assert/strict';
import { test } from 'node:test';
import { budgetBar, importRows, setupRoute } from '../src/lib/setup-core.ts';

const sheet = [['Cost centres'], ['Code', 'Name', 'Dept'], ['0010', 'Olaya', 'Ops'], ['', '', ''], ['0101', 'مخزن', '']];

test('cost centre rows are taken from under the heading row, codes kept as they are', () => {
  const r = importRows(sheet, 1, { code: 0, name: 1, department: 2, branch: '' });
  assert.equal(r.problem, undefined);
  assert.deepEqual(r.rows, [
    { row_number: 3, skip: false, code: '0010', name: 'Olaya', department: 'Ops' },
    { row_number: 5, skip: false, code: '0101', name: 'مخزن', department: '' },
  ]);
});

test('the import says what is wrong before anything is sent', () => {
  assert.equal(importRows(sheet, 1, { code: 0, name: '' }).problem, 'Choose the columns for the code and the name');
  assert.equal(importRows(sheet, 1, { code: 0, name: 0 }).problem, 'Each column can be used only once');
  assert.equal(importRows(sheet, 4, { code: 0, name: 1 }).problem, 'The file has no rows to import');
  const big = [['c', 'n'], ...Array.from({ length: 3001 }, (_, i) => [String(i), 'x'])];
  assert.equal(importRows(big, 0, { code: 0, name: 1 }).problem, 'The file has too many rows (at most 3000)');
});

test('the budget bar fills to 100 at most and turns gold, then red', () => {
  assert.equal(budgetBar({ used_pct: null, over: false }), null);
  assert.deepEqual(budgetBar({ used_pct: 40, over: false }), { width: 40, tone: 'ok' });
  assert.deepEqual(budgetBar({ used_pct: 90, over: false }), { width: 90, tone: 'gold' });
  assert.deepEqual(budgetBar({ used_pct: 130, over: true }), { width: 100, tone: 'bad' });
});

test('website addresses open the native setup screens for the right people', () => {
  assert.deepEqual(setupRoute('#/budgets?month=2026-11', 'CFO'), { pathname: '/pay/budgets', params: { month: '2026-11' } });
  assert.equal(setupRoute('#/budgets', 'ADMIN'), null);
  assert.deepEqual(setupRoute('#/cost-centers/import', 'ADMIN'), { pathname: '/pay/cc-import' });
  assert.deepEqual(setupRoute('#/cost-centers/import', 'CFO'), { pathname: '/pay/cost-centers' });
  assert.deepEqual(setupRoute('#/cost-centers/imports/7', 'ACCOUNTANT'), { pathname: '/pay/cc-imports', params: { id: '7' } });
  assert.deepEqual(setupRoute('#/cost-centers/imports', 'ADMIN'), { pathname: '/pay/cc-imports' });
  assert.deepEqual(setupRoute('#/expense-categories', 'ADMIN'), { pathname: '/pay/categories' });
  assert.equal(setupRoute('#/cost-centers', 'BRANCH'), null);
  assert.equal(setupRoute('#/somewhere', 'ADMIN'), null);
});
