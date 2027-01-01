import assert from 'node:assert/strict';
import { test } from 'node:test';
import { amt, amtOrBlank, bookable, booksRoute, checkPhrase, csvOf, jvSend, jvTotals, parseSar, planGap, countGap, pcCan, pcSigned, invTotals, invSend, invoiceHtml, drCr, monthEnd, pct, PL_ORDER, sarNum, sourceLabel, sourceLink, lwTabs, lwDelivery, lwAvg, chg, periodWarnings, lwWarning, readLwFile, lwBranchRows, lwGroupEn, CI_REAL, CI_TYPED, CUST_ID, CUST_NOTE, custAddress, ZI_WORD, ziState } from '../src/lib/books-core.ts';
import { hasArabic, translate } from '../src/lib/i18n.ts';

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
  assert.equal(pcCan({ status: 'PENDING', kind: 'COUNT', photos: 0 }, 'CFO').decide, true);
  // never the person who recorded it, and the cash of an HR record is not cancelled here
  assert.equal(pcCan({ status: 'PENDING', kind: 'EXPENSE', photos: 0, created_by: 7 }, 'ACCOUNTANT', 7).decide, false);
  assert.equal(pcCan({ status: 'PENDING', kind: 'EXPENSE', photos: 0, created_by: 7 }, 'ACCOUNTANT', 8).decide, true);
  assert.equal(pcCan({ status: 'POSTED', kind: 'EXPENSE', photos: 0, hr_ref: 'HRA:1' }, 'CFO', 8).cancel, false);
});

test('petty cash and fixed asset links open natively', () => {
  assert.deepEqual(booksRoute('#/petty?status=PENDING', 'CFO'), { pathname: '/books/petty', params: { status: 'PENDING' } });
  assert.deepEqual(booksRoute('#/fixed-assets/7', 'ACCOUNTANT'), { pathname: '/books/asset/[id]', params: { id: '7' } });
  assert.equal(booksRoute('#/fixed-assets', 'ADMIN')?.pathname, '/books/fixed-assets');
});

test('a customer invoice adds VAT on the sum of the lines at each rate, like the server', () => {
  const l = (q: string, p: string, r = '15') => ({ description: 'x', quantity: q, unit_price: p, vat_rate: r });
  assert.deepEqual(invTotals([l('3', '33.33'), l('1', '10', '0')]), { amounts: [9999, 1000], sub: 10999, vat: 1500, total: 12499, bad: false });
  assert.equal(invTotals([l('1', 'abc')]).bad, true);
  assert.deepEqual(invSend([l('2', '١٠٠'), { description: '', quantity: '1', unit_price: '', vat_rate: '15' }]), [{ description: 'x', quantity: '2', unit_price: '100.00', vat_rate: '15' }]);
});

test('the shared invoice page escapes what people typed', () => {
  const html = invoiceHtml({ id: 1, number: 'CI-1', kind: 'INVOICE', status: 'ISSUED', invoice_date: '2026-12-22', due_date: '2027-01-21', customer_id: 1, customer_name: '<b>Acme</b>', einvoice_no: null,
    subtotal_h: 10000, vat_h: 1500, total_h: 11500, open_h: 11500, overdue: false, lines: [{ description: 'Lunch & tea', quantity: 1, unit_price_h: 10000, vat_rate_bp: 1500, amount_h: 10000, vat_h: 1500 }],
    notes: null, branch_name: null, credit_of: null, credit_of_number: null, cancel_reason: null, receipts: [], credits: [], company: { company_name: 'SpicyMeal', vat_rate_bp: 1500 },
    customer: { id: 1, name: 'Acme', vat_number: null, cr_number: null, contact_name: null, phone: null, email: null, address: null, credit_days: 30, credit_limit_h: null, active: 1, owed_h: 0, overdue_h: 0, open_invoices: 0 }, can: { cancel: false, credit: false } }, (x) => x, true);
  assert.ok(html.includes('&lt;b&gt;Acme&lt;/b&gt;') && html.includes('Lunch &amp; tea') && html.includes('dir="rtl"') && html.includes('115.00'));
});

test('customer links open natively', () => {
  assert.deepEqual(booksRoute('#/receivables?tab=receipts', 'CFO'), { pathname: '/books/customers', params: { tab: 'receipts' } });
  assert.deepEqual(booksRoute('#/customers/4', 'ACCOUNTANT'), { pathname: '/books/customer/[id]', params: { id: '4' } });
  assert.deepEqual(booksRoute('#/cust-invoices/9', 'ADMIN'), { pathname: '/books/cust-invoice/[id]', params: { id: '9' } });
  assert.equal(booksRoute('#/cust-invoices/new', 'ACCOUNTANT')?.pathname, '/books/cust-invoice-new');
  assert.equal(booksRoute('#/cust-invoices/new', 'CFO')?.pathname, '/books/cust-invoice-new'); // an invoice over the credit limit is the CFO's
  assert.equal(booksRoute('#/cust-invoices/new', 'ADMIN')?.pathname, '/books/customers');
  assert.equal(booksRoute('#/customers', 'ADMIN'), null);
});

test('an empty VAT % is the company rate, and Arabic digits go as plain numbers', () => {
  const l = (q: string, p: string, r: string) => ({ description: 'x', quantity: q, unit_price: p, vat_rate: r });
  assert.equal(invTotals([l('1', '100', '')], 1500).vat, 1500, 'empty VAT % = the company rate');
  assert.equal(invTotals([l('1', '100', '')], 500).vat, 500);
  assert.equal(invTotals([l('١٫٥', '١٠', '١٥')]).sub, 1500, 'Arabic quantity and rate');
  assert.deepEqual(invSend([l('٢', '10', '١٥')]), [{ description: 'x', quantity: '2', unit_price: '10.00', vat_rate: '15' }]);
  assert.equal(invSend([l('1', '10', '')])[0].vat_rate, '', 'empty stays empty: the server uses its rate');
});

test('till sales and Month-End links open natively for the right people', () => {
  assert.deepEqual(booksRoute('#/lazywait?tab=closings&from=2026-12-01', 'ACCOUNTANT'), { pathname: '/books/lazywait', params: { tab: 'closings', from: '2026-12-01' } });
  assert.deepEqual(booksRoute('#/lazywait', 'CFO'), { pathname: '/books/lazywait', params: {} });
  assert.equal(booksRoute('#/lazywait?tab=report', 'ACCOUNTANT')?.params.tab, 'report', 'accounts read the branch report (27 Dec 2026)');
  assert.equal(booksRoute('#/lazywait?tab=import', 'CFO')?.pathname, '/books/lazywait-import');
  assert.equal(booksRoute('#/lazywait?tab=setup', 'ADMIN')?.pathname, '/books/lazywait-setup');
  assert.equal(booksRoute('#/lazywait?tab=setup', 'ACCOUNTANT')?.params.tab, 'report', 'accounts do not set up the tills');
  assert.equal(booksRoute('#/periods', 'ACCOUNTANT')?.pathname, '/books/periods');
  assert.equal(booksRoute('#/periods', 'ADMIN'), null, 'Month-End is not the administrator\'s');
  assert.deepEqual(lwTabs('ACCOUNTANT').map(([k]) => k), ['report', 'items', 'sales', 'closings', 'cashiers'], 'accounts read every tab (27 Dec 2026)');
  assert.deepEqual(lwTabs('BRANCH'), []);
});

test('till sales helpers', () => {
  assert.deepEqual(lwDelivery({ Pickup: { amount_h: 5, orders: 1 }, Delivery: { amount_h: 100, orders: 2 }, 'Delivery (own drivers)': { amount_h: 50, orders: 1 } }), { amount_h: 150, orders: 3 });
  assert.equal(lwDelivery({ Pickup: { amount_h: 5, orders: 1 } }), null);
  assert.equal(lwAvg({ gross_h: 1000, orders: 3 }), 333);
  assert.equal(lwAvg({ gross_h: 1000, orders: 0 }), 0);
  assert.equal(chg(0.256), '+26%'); assert.equal(chg(-0.1), '-10%'); assert.equal(chg(null), '');
  const p = { month: '2026-11', future: false, current: false, locked: false, open_orders: 2, not_received: 0, unchecked_invoices: 1, locked_at: null, locked_by_name: null, unlocked_at: null, unlocked_by_name: null, unlock_reason: null };
  assert.deepEqual(periodWarnings(p), [['{n} order(s) not accepted', 2], ['{n} invoice(s) not checked', 1]]);
});

test('till sales warnings are worded in the app', () => {
  assert.deepEqual(lwWarning({ kind: 'UNMATCHED', text: '3 LazyWait branch(es) are not matched to a branch here' }), ['{n} LazyWait branch(es) are not matched to a branch here', { n: 3 }]);
  assert.deepEqual(lwWarning({ kind: 'GAP', text: '2 branch day(s) where gross sales are not net sales plus VAT' }), ['{n} branch day(s) where gross sales are not net sales plus VAT', { n: 2 }]);
});

test('a LazyWait file and the till setup', () => {
  assert.ok('data' in readLwFile('\uFEFF{"format":"spicymeal.lazywait.v1"}'));
  assert.deepEqual(readLwFile('[1]'), { problem: 'This file is not a LazyWait sales file' });
  assert.deepEqual(readLwFile('not json'), { problem: 'This file is not a LazyWait sales file' });
  const br = [{ lw_id: 'A', name_en: 'A', name_ar: null, branch_id: 3, ignored: 0 }, { lw_id: 'B', name_en: 'B', name_ar: null, branch_id: null, ignored: 1 }, { lw_id: 'C', name_en: 'C', name_ar: null, branch_id: null, ignored: 0 }];
  assert.deepEqual(lwBranchRows(br, { C: '5' }), [{ lw_id: 'A', ignored: false, branch_id: '3' }, { lw_id: 'B', ignored: true, branch_id: '' }, { lw_id: 'C', ignored: false, branch_id: '5' }]);
  assert.deepEqual(lwBranchRows(br, { A: 'IGNORE', B: '' }).slice(0, 2), [{ lw_id: 'A', ignored: true, branch_id: '' }, { lw_id: 'B', ignored: false, branch_id: '' }]);
  const ar = (s: string) => (s === 'Cash' ? 'نقدي' : s);
  assert.equal(lwGroupEn('نقدي', ar), 'Cash'); assert.equal(lwGroupEn(' My group ', ar), 'My group');
});

test('an invoice to a company is shared only once ZATCA has accepted it', () => {
  const z = { mode: 'real' as const, status: null, test: false, messages: [], missing: null, can_send: false, last_day: '2027-01-15', late: false, html: null };
  const at = (v: Partial<typeof z> | { status: string; mode: 'off' | 'test' | 'real' }, i = {}) => ziState({ status: 'ISSUED', einvoice_no: null, zatca: { ...z, ...v } as never, ...i });
  assert.deepEqual([at({ status: 'PENDING' }).waits, at({ status: 'REJECTED' }).waits, at({ status: 'CLEARED' }).waits, at({}).waits], [true, true, false, true]);
  assert.deepEqual([at({ status: 'CLEARED' }).official, at({ status: 'WARNING' }).official, at({ status: 'CLEARED', test: true } as never).official], [true, true, false]);
  assert.equal(at({}, { einvoice_no: 'L-1' }).waits, false, 'one made in the other e-invoicing system');
  assert.deepEqual(at({ status: 'REJECTED' }).note?.tone, 'bad');
  assert.equal(at({ elsewhere: true } as never).waits, false, 'an older one with a line not at 15% VAT stays with the other system');
  assert.match(ziState({ status: 'ISSUED', einvoice_no: null, zatca: { ...z, status: 'REJECTED' } }, false).note?.next ?? '', /^Accounts put right/);
  assert.deepEqual(at({ mode: 'off' } as never), { official: false, waits: false, note: null });
  assert.deepEqual(ziState({ status: 'ISSUED', einvoice_no: null }), { official: false, waits: false, note: null }, 'a server from before this');
  assert.equal(at({ status: 'REJECTED' }, { status: 'CANCELLED' }).note, null);
  for (const s of ['PENDING', 'REJECTED', 'CLEARED', 'WARNING', null]) for (const test_ of [false, true]) for (const mode of ['real', 'test'] as const) for (const kind of ['INVOICE', 'CREDIT']) {
    const n = at({ status: s, test: test_, mode, can_send: !s } as never, { kind }).note;
    assert.ok(n && hasArabic(n.phrase) && (!n.next || hasArabic(n.next)), n?.phrase);
    assert.equal(kind === 'CREDIT' && /invoice/.test(n.phrase), false, n.phrase);
  }
  for (const w of [CUST_NOTE, CI_TYPED, CI_REAL, ...CUST_ID.map(([, l]) => l), ...Object.values(ZI_WORD).map(([l]) => l)]) assert.ok(hasArabic(w), w);
  assert.equal(custAddress({ building: '1234', street: 'King Rd', district: 'Olaya', city: 'Riyadh', postal_code: '12211', address: 'Gate 2' }), '1234 King Rd, Olaya, Riyadh 12211, Gate 2');
  assert.equal(custAddress({ building: '1234', street: 'طريق الملك', city: 'الرياض' }), '1234 طريق الملك، الرياض');
  assert.equal(custAddress({}), '');
  assert.match(translate('ar', 'ZATCA needs more details of this customer. Add to the customer: Arabic name, VAT number, or another ID number, street'), /: الاسم بالعربية، الرقم الضريبي أو .+، الشارع$/);
});
