import assert from 'node:assert/strict';
import { test } from 'node:test';
import { amt, amtOrBlank, bookable, booksRoute, checkPhrase, csvOf, jvSend, jvTotals, parseSar, planGap, countGap, pcCan, pcSigned, drCr, monthEnd, pct, PL_ORDER, sarNum, sourceLabel, sourceLink } from '../src/lib/books-core.ts';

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
});

test('journal amounts: typed riyals to halalas, Arabic digits too', () => {
  assert.equal(parseSar('1,250.5'), 125050);
  assert.equal(parseSar('٣٠٠'), 30000);
  assert.equal(parseSar(''), null);
  assert.ok(Number.isNaN(parseSar('12.345')));
  assert.ok(Number.isNaN(parseSar('abc')));
});

test('a journal balances only when debits equal credits and are more than zero', () => {
  const l = (account_id: string, debit: string, credit: string) => ({ account_id, debit, credit, branch_id: '', memo: '' });
  assert.deepEqual(jvTotals([l('1', '100', ''), l('2', '', '100.00')]), { dr: 10000, cr: 10000, bad: false, balanced: true });
  assert.equal(jvTotals([l('1', '100', ''), l('2', '', '90')]).balanced, false);
  assert.equal(jvTotals([l('1', 'x', ''), l('2', '', '')]).bad, true);
  assert.equal(jvTotals([l('', '', ''), l('', '', '')]).balanced, false);
  // empty lines are not sent; a line without a branch sends null
  assert.deepEqual(jvSend([l('1', ' 5 ', ''), l('', '', '')]), [{ account_id: '1', debit: '5.00', credit: '', branch_id: null, memo: '' }]);
  assert.deepEqual(jvSend([l('1', '', '١٬٢٠٠٫٥')])[0].credit, '1200.50');
});

test('a bank line is never booked to a bank account itself', () => {
  assert.equal(bookable({ grp: 'CASH', sys_key: 'BANK:3' }), false);
  assert.equal(bookable({ grp: 'CASH', sys_key: 'PETTY:1' }), true);
  assert.equal(bookable({ grp: 'OPEX', sys_key: null }), true);
});

test('the books check is worded in the app so it can be translated', () => {
  assert.deepEqual(checkPhrase({ key: 'journals', ok: false, text: '2 journal(s) waiting for the CFO', count: 2 }, 'November 2026'), ['{n} journal(s) waiting for the CFO', { n: 2, month: 'November 2026' }]);
  assert.equal(checkPhrase({ key: 'unpriced', ok: true, text: 'x', count: 0 }, 'Nov')[0], 'Every delivery in {month} has prices');
  assert.deepEqual(checkPhrase({ key: 'vat', ok: false, text: 'VAT return for 2026-10-01 to 2026-12-31 is not recorded yet (due 2027-01-31)' }, ''),
    ['VAT return for {from} to {to} is not recorded yet (due {due})', { from: '2026-10-01', to: '2026-12-31', due: '2027-01-31' }]);
  assert.deepEqual(checkPhrase({ key: 'new_one', ok: true, text: 'Something new' }, ''), ['Something new', {}]);
});

test('bookkeeping links open natively too', () => {
  assert.deepEqual(booksRoute('#/journals?status=PENDING', 'CFO'), { pathname: '/books/journals', params: { status: 'PENDING' } });
  assert.deepEqual(booksRoute('#/journals/12', 'ADMIN'), { pathname: '/books/jv/[id]', params: { id: '12' } });
  assert.deepEqual(booksRoute('#/journals/new?kind=OPENING', 'ACCOUNTANT'), { pathname: '/books/jv-new', params: { kind: 'OPENING' } });
  assert.deepEqual(booksRoute('#/journals/new', 'ADMIN'), { pathname: '/books/journals', params: {} });
  assert.deepEqual(booksRoute('#/books-check?month=2026-11', 'CFO'), { pathname: '/books/check', params: { month: '2026-11' } });
  assert.equal(booksRoute('#/gl-mappings', 'CFO')?.pathname, '/books/settings');
  assert.equal(booksRoute('#/bank-book', 'ACCOUNTANT')?.pathname, '/books/bank-book');
  assert.equal(booksRoute('#/chart', 'ADMIN')?.pathname, '/books/chart');
});

test('the profit plan calls a month better when income is above or costs are below the budget', () => {
  assert.deepEqual(planGap(1000, 1200, true), { h: 200, better: true });
  assert.deepEqual(planGap(1000, 1200, false), { h: -200, better: false });
  assert.deepEqual(planGap(1000, 800, false), { h: 200, better: true });
  assert.equal(planGap(null, 500, false), null);
});

test('results and balances links open natively', () => {
  assert.deepEqual(booksRoute('#/profit-loss?from=2026-12-01&to=2026-12-22&branch_id=none', 'CFO')?.params, { from: '2026-12-01', to: '2026-12-22', branch_id: 'none' });
  assert.deepEqual(booksRoute('#/party?party=S:4', 'ACCOUNTANT'), { pathname: '/books/party', params: { party: 'S:4' } });
  assert.deepEqual(booksRoute('#/vat?from=2026-10-01&to=2026-12-31', 'CFO'), { pathname: '/books/vat', params: { from: '2026-10-01', to: '2026-12-31' } });
  assert.equal(booksRoute('#/branch-results', 'ADMIN')?.pathname, '/books/branch-results');
  assert.equal(booksRoute('#/profit-plan?year=2026', 'CFO')?.pathname, '/books/profit-plan');
  assert.equal(booksRoute('#/parties', 'CFO')?.pathname, '/books/parties');
  assert.equal(booksRoute('#/vat', 'BRANCH'), null);
});

test('petty cash: money out shows as a minus and a count shows what is short or extra', () => {
  assert.equal(pcSigned({ kind: 'EXPENSE', amount_h: 500 }), -500);
  assert.equal(pcSigned({ kind: 'TOPUP', amount_h: 500 }), 500);
  assert.deepEqual(countGap({ kind: 'COUNT', amount_h: 900, book_h: 1000 }), { short: true, h: 100 });
  assert.deepEqual(countGap({ kind: 'COUNT', amount_h: 1100, book_h: 1000 }), { short: false, h: 100 });
  assert.equal(countGap({ kind: 'COUNT', amount_h: 1000, book_h: 1000 }), null);
});

test('petty cash: accounts post and cancel waiting records, only the CFO cancels a posted one', () => {
  assert.deepEqual(pcCan({ status: 'PENDING', kind: 'EXPENSE', photos: 0 }, 'ACCOUNTANT'), { decide: true, cancel: true, photo: true });
  assert.deepEqual(pcCan({ status: 'POSTED', kind: 'EXPENSE', photos: 3 }, 'ACCOUNTANT'), { decide: false, cancel: false, photo: false });
  assert.equal(pcCan({ status: 'POSTED', kind: 'COUNT', photos: 0 }, 'CFO').cancel, true);
  assert.equal(pcCan({ status: 'PENDING', kind: 'COUNT', photos: 0 }, 'CFO').decide, false);
});

test('petty cash and fixed asset links open natively', () => {
  assert.deepEqual(booksRoute('#/petty?status=PENDING', 'CFO'), { pathname: '/books/petty', params: { status: 'PENDING' } });
  assert.deepEqual(booksRoute('#/fixed-assets/7', 'ACCOUNTANT'), { pathname: '/books/asset/[id]', params: { id: '7' } });
  assert.equal(booksRoute('#/fixed-assets', 'ADMIN')?.pathname, '/books/fixed-assets');
});
