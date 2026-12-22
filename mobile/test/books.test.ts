import assert from 'node:assert/strict';
import { test } from 'node:test';
import { amt, amtOrBlank, booksRoute, csvOf, drCr, monthEnd, pct, PL_ORDER, sarNum, sourceLabel, sourceLink } from '../src/lib/books-core.ts';

test('amounts are written the way accountants do: credits in brackets', () => {
  assert.equal(amt(123456), '1,234.56');
  assert.equal(amt(-5000), '(50.00)');
  assert.equal(amt(null), '—');
  assert.equal(amtOrBlank(0), '—');
  assert.deepEqual(drCr(700), [700, 0]);
  assert.deepEqual(drCr(-700), [0, 700]);
  assert.equal(pct(250, 1000), '25.0%');
  assert.equal(pct(5, 0), '');
  assert.equal(sarNum(-1234), '-12.34');
});

test('the last day of a month, leap years too', () => {
  assert.equal(monthEnd('2026-02'), '2026-02-28');
  assert.equal(monthEnd('2028-02'), '2028-02-29');
  assert.equal(monthEnd('2026-12'), '2026-12-31');
});

test('an entry knows where it came from and links to that record', () => {
  assert.equal(sourceLabel({ journal_id: null, kind: 'AUTO', source: 'SR:12' }), 'Supplier delivery');
  assert.equal(sourceLabel({ journal_id: 4, kind: 'MANUAL', source: null }), 'Manual journal');
  assert.equal(sourceLabel({ journal_id: null, kind: 'AUTO', source: 'ZZ:1' }), 'Automatic');
  assert.equal(sourceLink({ journal_id: null, source: 'BL:9' }), '#/bank/lines/9');
  assert.equal(sourceLink({ journal_id: 3, source: 'SR:1' }), '#/journals/3');
  assert.equal(sourceLink({ journal_id: null, source: null }), '');
});

test('the profit and loss runs from sales to net profit', () => {
  assert.deepEqual(PL_ORDER[0], { sec: 'SALES' });
  assert.deepEqual(PL_ORDER[PL_ORDER.length - 1], { line: 'net_profit', label: 'Net profit' });
});

test('CSV quotes what needs it and starts with a BOM for Excel', () => {
  const s = csvOf(['A', 'B'], [['x, y', 'say "hi"'], [1, null]]);
  assert.equal(s, '\uFEFFA,B\r\n"x, y","say ""hi"""\r\n1,');
});

test('website links to the books open natively for finance roles only', () => {
  assert.deepEqual(booksRoute('#/books', 'CFO'), { pathname: '/books', params: {} });
  assert.deepEqual(booksRoute('#/profit-loss?from=2026-01-01&to=2026-01-31', 'ACCOUNTANT'), { pathname: '/books/profit-loss', params: { from: '2026-01-01', to: '2026-01-31' } });
  assert.deepEqual(booksRoute('#/gl-entry/77', 'ADMIN'), { pathname: '/books/entry/[id]', params: { id: '77' } });
  assert.deepEqual(booksRoute('#/gl-account?account_id=5', 'CFO'), { pathname: '/books/account', params: { account_id: '5' } });
  assert.equal(booksRoute('#/books', 'BRANCH'), null);
  assert.equal(booksRoute('#/journals', 'CFO'), null);
});
