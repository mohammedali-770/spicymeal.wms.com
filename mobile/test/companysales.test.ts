import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { CB_KIND, CB_NOTE, CB_QUOTE, CB_STAGE, companySalesRoute, currentQuote, draftOf, mealKey, mealLabel, OTHER, quoteHtml, quoteNote, readQuote, tabsFor, wonShare, type Quote, type QuoteDraft, type QuoteLine, type QuoteStatus } from '../src/lib/companysales-core.ts';
import { hasArabic } from '../src/lib/i18n.ts';
import { financeTiles, type FinanceHome } from '../src/lib/office-core.ts';

const meal = (menu_item_id: string, size_key: string, name: string, price_h: number | null) => ({ menu_item_id, size_key, category: 'Meals', name, name_ar: null, price_h });
const o = { vat_rate_bp: 1500, menu: [meal('10', '1', 'TEST Broast (4 pieces)', 2174), meal('10', '2', 'TEST Broast (8 pieces)', 3913), meal('11', '', 'TEST Hummus', 609), meal('12', '', 'TEST No price', null)],
  goods: [{ id: 5, warehouse_id: 1, item_code: 'W5', item_name: 'TEST Fries', item_name_ar: null, unit: 'box', price_h: 7000 }] };
const line = (item: string, qty: string, price = '', name = ''): QuoteDraft => ({ key: 1, item, qty, price, name });
const qline = (over: Partial<QuoteLine>): QuoteLine => ({ id: 1, menu_item_id: null, size_key: null, item_id: null, item_code: null, name: 'TEST', name_ar: null, quantity: 1, list_price_h: null, unit_price_h: 100, ...over });
const quote = (over: Partial<Quote>): Quote => ({ id: 1, number: 'QT-2026-0001', kind: 'MEALS', status: 'READY', warehouse_id: null, warehouse_code: null, branch_id: null, branch_name: null, for_date: null, valid_until: '2027-01-08', expired: false,
  note: null, price_reason: null, decision_note: null, subtotal_h: 100, vat_h: 15, total_h: 115, created_by_name: 'TEST', created_at: '', invoice_id: null, invoice_number: null, invoice_status: null, sale_id: null, sale_number: null, sale_status: null, lines: [], ...over });

const ALL = { quote: true, send: true, decide: false }, NONE = { quote: false, send: false, decide: false };

test('company sales: website links open the native screens for each role', () => {
  for (const r of ['MARKETING', 'WAREHOUSE_MANAGER', 'ACCOUNTANT', 'CFO', 'ADMIN']) {
    assert.deepEqual(companySalesRoute('#/company-sales?stage=WON', r), { pathname: '/company', params: { stage: 'WON' } });
    assert.deepEqual(companySalesRoute('#/company-sales/7', r), { pathname: '/company/[id]', params: { id: '7' } });
  }
  assert.deepEqual(companySalesRoute('#/company-sales/7/quote?kind=GOODS', 'MARKETING'), { pathname: '/company/quote', params: { kind: 'GOODS', id: '7' } });
  assert.equal(companySalesRoute('#/company-sales/7/quote', 'ACCOUNTANT'), null); // accounts make no quotes
  for (const r of ['BRANCH', 'DRIVER', 'HR_MANAGER', undefined]) assert.equal(companySalesRoute('#/company-sales', r), null);
  assert.equal(companySalesRoute('#/customers', 'MARKETING'), null);
});

test('company sales: a quote of meals, its total, and what needs the CFO', () => {
  let r = readQuote([line('10/1', '120'), line('11/', '10'), line('', '')], 'MEALS', o);
  assert.deepEqual([r.sub, r.special, r.bad], [266970, false, 0]);
  assert.equal(r.vat, Math.round(260880 * 0.15) + Math.round(6090 * 0.15));
  assert.deepEqual(r.lines, [{ quantity: 120, unit_price: null, menu_item_id: '10', size_key: '1' }, { quantity: 10, unit_price: null, menu_item_id: '11', size_key: '' }]);
  assert.equal(readQuote([line('11/', '1', '6.09')], 'MEALS', o).special, false); // the list price typed out
  assert.equal(readQuote([line('10/1', '1', '19.50')], 'MEALS', o).special, true);
  r = readQuote([line(OTHER, '2', '150', ' Two waiters ')], 'MEALS', o); // not on the menu: always for the CFO
  assert.deepEqual([r.lines, r.special, r.total], [[{ quantity: 2, unit_price: '150.00', name: 'Two waiters' }], true, 34500]);
  const problems = (l: QuoteDraft[]) => readQuote(l, 'MEALS', o).state.map((x) => x.problem);
  assert.deepEqual(problems([line('10/1', '1'), line('10/1', '2'), line('10/2', '0'), line('12/', '1'), line(OTHER, '1', '5'), line('99/', '1'), line('11/', '1', 'x')]), [null, 'twice', 'qty', 'price', 'item', 'item', 'price']);
});

test('company sales: a quote of goods, and an earlier quote to change', () => {
  assert.deepEqual(readQuote([line('5', '3')], 'GOODS', o).lines, [{ quantity: 3, unit_price: null, item_id: 5 }]);
  assert.equal(readQuote([line(OTHER, '1', '5', 'Delivery')], 'GOODS', o).bad, 1); // goods come from the item list only
  let k = 0;
  const d = draftOf({ kind: 'MEALS', lines: [qline({ menu_item_id: '10', size_key: '1', quantity: 120, unit_price_h: 1950 }), qline({ menu_item_id: '11', size_key: '', quantity: 5, unit_price_h: 609 }), qline({ menu_item_id: '77', size_key: '', name: 'TEST Gone', unit_price_h: 500 }), qline({ name: 'Waiters', quantity: 2, unit_price_h: 15000 })] }, o, () => ++k);
  assert.deepEqual(d.map((x) => [x.item, x.name, x.qty, x.price]), [[mealKey(o.menu[0]), '', '120', '19.50'], ['11/', '', '5', ''], [OTHER, 'TEST Gone', '1', '5.00'], [OTHER, 'Waiters', '2', '150.00']]);
  assert.equal(draftOf({ kind: 'GOODS', lines: [qline({ item_id: 5, unit_price_h: 7000 }), qline({ item_id: 9 })] }, o, () => ++k).map((x) => x.item).join(), '5,');
});

test('company sales: the next step of a quote, the share won, and the current quote', () => {
  const said = (over: Partial<Quote>, customer: number | null = null) => quoteNote(quote(over), customer, ALL).phrase;
  assert.match(said({ status: 'ACCEPTED' }), /choose the customer/);
  assert.match(said({ status: 'ACCEPTED' }, 3), /accounts to issue the invoice/);
  assert.match(said({ status: 'ACCEPTED', kind: 'GOODS' }, 3), /manager to record the sale/);
  assert.match(said({ status: 'ACCEPTED', kind: 'GOODS', sale_status: 'READY' }, 3), /Direct Sales/);
  assert.match(said({ status: 'ACCEPTED', invoice_status: 'ISSUED' }, 3), /is invoiced/);
  assert.match(said({ status: 'ACCEPTED', invoice_status: 'CANCELLED' }, 3), /accounts to issue the invoice/); // the invoice was cancelled: once more
  assert.equal(quoteNote(quote({ status: 'SENT', expired: true }), null, ALL).tone, 'warn');
  assert.match(said({ status: 'ACCEPTED', kind: 'GOODS', sale_status: 'INVOICED' }, 3), /is invoiced/);
  assert.match(said({ status: 'READY', expired: true }), /last day of this quote has passed/); // no longer to be given
  assert.match(quoteNote(quote({ status: 'PRICE_APPROVAL' }), null, { ...ALL, decide: true }).phrase, /Approve it or reject it/);
  assert.equal(quoteNote(quote({ status: 'READY' }), null, NONE).phrase, 'Waiting to be given to the company.'); // accounts have no such button
  const none = { OPEN: 0, NEW: 0, TALKING: 0, QUOTED: 0, WON: 0, LOST: 0, PRICE: 0, ACCOUNTS: 2, ALL: 2 };
  assert.deepEqual(tabsFor(none, 'OPEN').map(([k]) => k), ['OPEN', 'NEW', 'TALKING', 'QUOTED', 'WON', 'LOST', 'ACCOUNTS', 'ALL']);
  assert.ok(tabsFor(none, 'PRICE').some(([k]) => k === 'PRICE'));
  assert.equal(currentQuote({ quotes: [quote({ status: 'REPLACED' })] }), null);
  assert.equal(wonShare({ open: 0, open_value_h: 0, due: 0, won_month: 0, won_month_h: 0, closed_90: 3, won_90: 2 }), '67%');
  assert.equal(wonShare({ open: 0, open_value_h: 0, due: 0, won_month: 0, won_month_h: 0, closed_90: 0, won_90: 0 }), '—');
  for (const s of Object.keys(CB_QUOTE) as QuoteStatus[]) for (const kind of ['MEALS', 'GOODS'] as const) for (const expired of [true, false]) for (const c of [null, 1]) { for (const can of [ALL, NONE]) assert.ok(hasArabic(quoteNote(quote({ status: s, kind, expired }), c, can).phrase), s); }
  for (const p of [...Object.values(CB_STAGE).map((x) => x[0]), ...Object.values(CB_QUOTE).map((x) => x[0]), ...Object.values(CB_KIND), ...Object.values(CB_NOTE)]) assert.ok(hasArabic(p), p);
});

test('company sales: the PDF holds what the company needs and none of our own notes', () => {
  const q = quote({ status: 'READY', subtotal_h: 234000, vat_h: 35100, total_h: 269100, price_reason: 'TEST secret reason', note: 'Delivery <included>', lines: [qline({ name: 'Broast (4 pieces)', name_ar: 'بروست (4 pieces)', quantity: 120, list_price_h: 2174, unit_price_h: 1950 })] });
  const lead = { company: 'TEST & Bank', contact_name: 'Khalid', company_info: { company_name: 'SpicyMeal', vat_number: '3'.repeat(15) } };
  const html = quoteHtml(lead, q, false, (x) => x, (x) => x, '25/12/2026');
  for (const w of ['QT-2026-0001', 'TEST &amp; Bank', 'Khalid', 'Broast (<bdi>4 pieces</bdi>)', '2,340.00', '2,691.00', 'Delivery &lt;included&gt;', '2027-01-08', '25/12/2026']) assert.ok(html.includes(w), w);
  for (const w of ['secret', '21.74', 'List price']) assert.ok(!html.includes(w), w); // the reason and the list price are ours
  assert.match(quoteHtml(lead, q, true, (x) => x, (x) => x, ''), /dir="rtl"[\s\S]*بروست/);
});

test('company sales: the home tiles of accounts and the CFO', () => {
  const h = { month: '2026-12', today: '2026-12-25', quotes_price_waiting: 1, quotes_accepted: 2 } as FinanceHome;
  const keys = (cfo: boolean) => financeTiles(h, cfo, (x) => x).map((t) => t.key);
  assert.ok(keys(true).includes('qtprice') && !keys(true).includes('qtacc'));
  assert.ok(keys(false).includes('qtacc') && !keys(false).includes('qtprice'));
});

test('company sales: every phrase of the screens has Arabic', () => {
  for (const f of ['components/CompanyUi.tsx', 'app/(app)/company/index.tsx', 'app/(app)/company/[id].tsx', 'app/(app)/company/quote.tsx']) {
    const src = fs.readFileSync(new URL('../src/' + f, import.meta.url), 'utf8');
    for (const m of src.matchAll(/\b(?:t|fact|dateRow)\('((?:[^'\\]|\\.)+)'/g)) assert.ok(hasArabic(m[1].replace(/\\'/g, "'")), `${f}: ${m[1]}`);
    for (const m of src.matchAll(/(?:phrase|done): '((?:[^'\\]|\\.)+)'/g)) assert.ok(hasArabic(m[1]), `${f}: ${m[1]}`);
  }
});

test('a size in brackets keeps its reading order inside an Arabic name', () => {
  assert.equal(mealLabel('وجبة بروست دجاج (4 pieces)'), 'وجبة بروست دجاج (\u20684 pieces\u2069)');
  assert.equal(mealLabel('Hummus'), 'Hummus');
});
