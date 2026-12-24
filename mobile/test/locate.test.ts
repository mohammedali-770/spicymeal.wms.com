import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { hasArabic, translate } from '../src/lib/i18n.ts';
import { allSaved, fileReady, lineBefore, LOC_CHECK, LOC_FOLLOW, locateRoute, locPct, locRate, locState, locWhy, monthChoices, monthCsv, pdfProblem, shareOf, twice, type LocCheck, type LocFigures, type LocFile, type LocRead, type LocRow } from '../src/lib/locate-core.ts';
import { nativeRoute } from '../src/lib/route-core.ts';

const en = (p: string) => translate('en', p), ar = (p: string) => translate('ar', p);
const fig: LocFigures = { net_h: 100000, sales_h: 6000, paid_h: 2500, delivery_h: 4000, other_h: 0, fees_h: 12500, sales_bp: 600, paid_bp: 250, all_in_bp: 1250, commission_bp: 850, delivery_bp: 400, other_bp: 0 };
const ask: LocCheck = { level: 'ASK', code: 'SALES_UP', amount_h: 1000, charged_bp: 600, was_bp: 500, was_period: '2026-10' };
const over: LocCheck = { level: 'OVER', code: 'SALES_RATE', amount_h: 1000, charged_bp: 600, agreed_bp: 500 };
const row = (checks: LocCheck[], over_h = 0): LocRow => ({ id: 1, branch_id: 1, branch_name: 'TEST, one', locate_no: 'R1', period: '2026-11', issue_date: null, status: 'SAVED', cancel_reason: null, orders_h: 115000, subtotal_h: 12500, vat_h: 1875, total_h: 14375, figures: fig, checks, over_h, followup: null, followup_note: null, deal: null, prev: null });

test('Locate: website links open the native screens for accounts, the CFO and the administrator only', () => {
  for (const r of ['ACCOUNTANT', 'CFO', 'ADMIN']) {
    assert.deepEqual(nativeRoute('#/locate', r), { pathname: '/locate', params: {} });
    assert.deepEqual(nativeRoute('#/locate?month=2026-11', r), { pathname: '/locate', params: { month: '2026-11' } });
    assert.deepEqual(nativeRoute('#/locate/add', r), { pathname: '/locate/add' });
    assert.deepEqual(nativeRoute('#/locate/7', r), { pathname: '/locate/[id]', params: { id: '7' } });
  }
  for (const r of ['BRANCH', 'WAREHOUSE_MANAGER', 'HR_MANAGER', undefined]) assert.equal(locateRoute('#/locate', r), null);
  assert.equal(locateRoute('#/locate/x', 'CFO'), null);
});

test('Locate: every check the server makes has its words here, the same as the website, in both languages', () => {
  const src = (f: string) => readFileSync(new URL(`../../spicymeal-wms/${f}`, import.meta.url), 'utf8');
  const web = src('public/locate.js').match(/const LOC_CHECK = (\{[\s\S]*?\n\});/)![1];
  assert.deepEqual(LOC_CHECK, new Function(`return ${web}`)());
  const phrases = [...Object.values(LOC_CHECK).flat(), ...Object.values(LOC_FOLLOW).map((x) => x[0]), 'Overcharged', 'To ask', 'Fine', 'Charged', 'it should be', 'before it was', 'the lowest is', 'Locate says', 'our tills say'];
  assert.deepEqual(phrases.filter((p) => !hasArabic(p)), []);
});

test('Locate: shares, the badge and the reason of a check', () => {
  assert.deepEqual([locPct(1254), locRate(1254), locRate(600), locPct(null)], ['12.5%', '12.54%', '6%', '—']);
  assert.deepEqual([shareOf(6000, 100000), shareOf(1, 0)], [600, null]);
  assert.deepEqual(locState(row([over, ask], 1000)), { phrase: 'Overcharged', tone: 'bad', more: '10.00' });
  assert.deepEqual(locState(row([ask])), { phrase: 'To ask', tone: 'warn', more: '1' });
  assert.equal(locState(row([])).phrase, 'Fine');
  assert.equal(locWhy(over, en, 'en'), 'Charged 6% · it should be 5%');
  assert.equal(locWhy(ask, en, 'en'), 'Charged 6% · before it was 5% (October 2026)');
  assert.equal(locWhy({ level: 'ASK', code: 'TILLS', amount_h: 5000, charged_h: 15000, right_h: 10000 }, en, 'en'), 'Locate says 150.00 · our tills say 100.00');
  assert.match(locWhy(ask, ar, 'ar'), /وكانت قبلها 5% \(أكتوبر 2026\)/);
  const prev = { id: 1, period: '2026-10', figures: fig };
  assert.deepEqual([lineBefore('PAID', prev), lineBefore('OTHER', prev), lineBefore('UNKNOWN', prev), lineBefore('SALES', null)], [2500, 0, null, null]);
});

test('Locate: the month as a table for Excel', () => {
  const [head, line] = monthCsv({ rows: [row([over, ask], 1000)] }, en).split('\r\n');
  assert.equal(head.split(',').length, 16); // "Orders, with VAT" is quoted and has a comma inside
  assert.equal(line, '"TEST, one",R1,2026-11,1150.00,1000.00,60.00,6,25.00,2.5,40.00,0.00,125.00,12.5,10.00,Sales commission went up since the invoice before');
});

test('Locate: choosing PDFs', () => {
  const read: LocRead = { readable: true, branch_id: 1, saved_id: null, locate_no: 'R1', locate_branch: null, period: '2026-11', issue_date: null, orders_h: 1, subtotal_h: 1, figures: fig };
  const f = (key: number, x: Partial<LocFile> = {}): LocFile => ({ key, name: 'a.pdf', data: '', branch_id: '1', read, ...x });
  assert.deepEqual([f(1), f(1, { branch_id: '' }), f(1, { saved: true }), f(1, { error: 'x' }), f(1, { read: undefined }), f(1, { read: { ...read, saved_id: 4 } }), f(1, { read: { ...read, readable: false } })].map(fileReady), [true, false, false, false, false, false, false]);
  assert.equal(twice([f(1), f(2, { read: undefined })], f(2), 'R1'), true);
  assert.equal(twice([f(1, { error: 'x' })], f(2), 'R1'), false);
  assert.equal(twice([f(1, { read: { ...read, locate_no: null } })], f(2), null), false);
  assert.deepEqual([allSaved([]), allSaved([f(1, { saved: true }), f(2, { read: { ...read, saved_id: 3 } })]), allSaved([f(1, { saved: true }), f(2)])], [false, true, false]);
  assert.equal(pdfProblem('data:application/pdf;base64,' + 'A'.repeat(4_000_000)), null);
  assert.match(pdfProblem('data:application/pdf;base64,' + 'A'.repeat(4_000_100))!, /at most 3 MB/);
});

test('Locate: months to choose from', () => {
  const m = monthChoices('2026-12', 'en', '2023-01');
  assert.deepEqual([m[0].value, m[24].value, m[25].value, m.length, m[0].label], ['2026-12', '2024-12', '2023-01', 26, 'December 2026']);
  assert.equal(monthChoices('2026-12', 'en', '2026-11').length, 25);
});
