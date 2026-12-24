import assert from 'node:assert/strict';
import test from 'node:test';
import { nativeRoute } from '../src/lib/route-core.ts';
import { translate } from '../src/lib/i18n.ts';
import { TW_EINV, TW_KIND, TW_STATE, TW_TABS, TW_ZATCA, tillWatchRoute, twByBranch, twLicState, twLicenceBody, twTab, twTitle, type TwTill } from '../src/lib/tillwatch-core.ts';

test('tills and licences: the website link opens the app screen for the CFO and the administrator only', () => {
  assert.deepEqual(nativeRoute('#/till-watch', 'CFO'), { pathname: '/reports/tills', params: {} });
  assert.deepEqual(nativeRoute('#/till-watch?tab=licences', 'ADMIN'), { pathname: '/reports/tills', params: { tab: 'licences' } });
  assert.deepEqual(tillWatchRoute('#/till-watch?tab=nothing', 'ADMIN'), { pathname: '/reports/tills', params: {} });
  for (const role of ['ACCOUNTANT', 'BRANCH', 'EMPLOYEE', undefined]) assert.equal(tillWatchRoute('#/till-watch', role), null);
  assert.equal(tillWatchRoute('#/tills', 'ADMIN'), null);
  assert.deepEqual([twTab('einvoices'), twTab('x'), twTab(undefined)], ['einvoices', 'look', 'look']);
});

test('tills and licences: the line is read in the reader’s language, and a licence’s state is worded as on the website', () => {
  const i = { title_en: 'TEST till B has not reached the ERP for 4 days', title_ar: 'تجربة: جهاز البيع B لم يتصل بالنظام منذ 4 أيام' };
  assert.equal(twTitle(i, 'en'), i.title_en);
  assert.equal(twTitle(i, 'ar'), i.title_ar);
  assert.equal(twTitle({ ...i, title_ar: '' }, 'ar'), i.title_en);
  assert.deepEqual([-3, 0, 5, 7, 8, 30, 31].map((n) => { const x = twLicState({ days_left: n }); return `${x.label}/${x.tone}/${x.left.join(' ')}`; }),
    ['Expired/bad/{n} days ago 3', 'Expiring soon/bad/today ', 'Expiring soon/bad/in {n} days 5', 'Expiring soon/bad/in {n} days 7', 'Expiring soon/plain/in {n} days 8', 'Expiring soon/plain/in {n} days 30', 'Valid/ok/in {n} days 31']);
  assert.equal(translate('ar', 'in {n} days', { n: 5 }).includes('5'), true);
  assert.deepEqual(twLicenceBody({ name: '  TEST delivery app link ', ends_on: '2027-01-04', notes: ' TEST ' }), { name: 'TEST delivery app link', ends_on: '2027-01-04', notes: 'TEST' });
  assert.deepEqual(twLicenceBody({}), { name: '', ends_on: '', notes: '' });
});

test('tills and licences: the tills are grouped branch by branch in the order they come', () => {
  const till = (id: number, branch_id: number, letter: string) => ({ id, branch_id, branch_name: `TEST branch ${branch_id}`, letter } as TwTill);
  assert.deepEqual(twByBranch([till(1, 7, 'A'), till(2, 7, 'B'), till(3, 9, 'A')]).map((b) => [b.branch_name, b.tills.map((x) => x.letter).join('')]), [['TEST branch 7', 'AB'], ['TEST branch 9', 'A']]);
  assert.deepEqual(twByBranch([]), []);
});

test('tills and licences: every word on the screen has Arabic', () => {
  const words = [...TW_TABS.map(([, l]) => l), ...Object.values(TW_STATE).map(([l]) => l), ...Object.values(TW_EINV), ...Object.values(TW_ZATCA), ...Object.values(TW_KIND), 'Expired', 'Expiring soon', 'Valid', 'today', 'No tax invoices', 'Last seen', 'Reported with warnings', 'Tills & Licences'];
  for (const w of words) assert.notEqual(translate('ar', w), w, w);
});
