// Fix First on My Day: who sees it, the words of a line, and that every line opens a screen of the app.
import assert from 'node:assert/strict';
import test from 'node:test';
import { FF_LEVEL, FF_TITLE, ffDetail, ffLines, ffSees, type FfLine } from '../src/lib/fixfirst-core.ts';
import { translate } from '../src/lib/i18n.ts';
import { nativeRoute } from '../src/lib/route-core.ts';

const line = (o: Partial<FfLine>): FfLine => ({ key: 'BILLS_LATE', level: 'NOW', n: 2, amount_h: 100, no_amount: 0, names: ['TEST A', 'TEST B'], labels: [], more: 0, title_en: null, title_ar: null, date: null, href: '#/payables', ...o });
const en = (p: string, v?: Record<string, string | number>) => translate('en', p, v), ar = (p: string, v?: Record<string, string | number>) => translate('ar', p, v);
const date = (d: string) => d.split('-').reverse().join('/');

test('fix first: only the administrator and the CFO have the list', () => {
  assert.deepEqual(['ADMIN', 'CFO', 'ACCOUNTANT', 'BRANCH', undefined].map(ffSees), [true, true, false, false, false]);
});
test('fix first: the grey line says who it is about and since when, in the reader’s language', () => {
  assert.equal(ffDetail(line({ more: 3, date: '2026-12-19' }), 'en', en, date), 'TEST A, TEST B and 3 more · Since 19/12/2026');
  assert.equal(ffDetail(line({ level: 'SOON', date: '2026-12-30' }), 'en', en, date), 'TEST A, TEST B · First on 30/12/2026');
  assert.equal(ffDetail(line({ title_en: 'Till B is quiet', title_ar: 'الجهاز ب صامت', names: [] }), 'ar', ar, date), 'الجهاز ب صامت');
  assert.equal(ffDetail(line({ title_en: 'Till B is quiet', names: [] }), 'ar', ar, date), 'Till B is quiet');
  assert.equal(ffDetail(line({ names: [] }), 'en', en, date), '');
  assert.equal(ffDetail(line({ title_en: 'Till B is quiet', names: [], more: 2, no_amount: 1 }), 'en', en, date), 'Till B is quiet and 2 more · 1 without an amount yet');
  assert.equal(ffDetail(line({ names: ['TEST Omar', 'TEST Civil defence: Safwa'], labels: ['Iqama', null] }), 'ar', ar, date), 'الإقامة: TEST Omar، TEST Civil defence: Safwa');
});
test('fix first: a hidden application takes its lines with it', () => {
  const lines = [line({}), line({ key: 'PO_APPROVE', href: '#/po' }), line({ key: 'LISTS_MISSED', href: '#/checklists?from=2026-12-23&to=2026-12-23' })];
  assert.deepEqual(ffLines(lines, (h) => h === '#/checklists').map((l) => l.key), ['BILLS_LATE', 'PO_APPROVE']);
});
test('fix first: every word has Arabic, and every line opens a screen of the app', () => {
  for (const w of [...Object.values(FF_TITLE), ...Object.values(FF_LEVEL).map(([l]) => l), 'Fix First', 'Since {d}', 'First on {d}', 'and {n} more', 'Show all {n}']) assert.notEqual(translate('ar', w), w, w);
  const both = ['#/till-watch', '#/dashboard', '#/due-payments?view=OVERDUE', '#/cash', '#/lazywait?tab=closings&from=2026-12-22&to=2026-12-25&review=todo', '#/due-payments', '#/sales-intel?tab=alerts&severity=High', '#/checklists?from=2026-12-23&to=2026-12-23', '#/inbox', '#/inbox/4'];
  for (const [role, hrefs] of [['ADMIN', [...both, '#/gr?status=EXPIRED', '#/gr?status=EXPIRING', '#/supplier-accounts', '#/supplier-accounts/3', '#/po', '#/requests?status=APPROVED', '#/instagram?tab=complaints&status=FOLLOW', '#/handbook']], ['CFO', [...both, '#/company-sales?stage=PRICE', '#/payables', '#/change-requests', '#/requests?status=SUBMITTED']]] as const)
    for (const h of hrefs) assert.ok(nativeRoute(h, role), `${role} ${h}`);
});
