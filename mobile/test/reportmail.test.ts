// Scheduled Reports in the app: who sees it, the words for when a report is sent, and what the schedule form sends.
import assert from 'node:assert/strict';
import test from 'node:test';
import { translate } from '../src/lib/i18n.ts';
import { RM_DAYS, RM_EVERY, RM_STATUS, RM_TABS, RM_WHY, reportMailRoute, rmBody, rmForm, rmPeople, rmPickReport, rmWhen, type RmSchedule } from '../src/lib/reportmail-core.ts';
import { nativeRoute } from '../src/lib/route-core.ts';

const d = {
  reports: [{ id: 'scorecard', name_en: 'Branch Scorecard', name_ar: 'بطاقة الفروع', usual: 'last_week', periods: ['last_week', 'last_month'], people: [1, 2, 3] },
    { id: 'attendance', name_en: 'Attendance', name_ar: 'الحضور', usual: 'yesterday', periods: ['yesterday'], people: [1, 4] }],
  people: [{ id: 1, name: 'Amal', role: 'CFO', email: 'amal@example.com', typed: true }, { id: 2, name: 'Badr', role: 'ADMIN', email: null, typed: false },
    { id: 3, name: 'Dana', role: 'ADMIN', email: 'dana@example.com', typed: false }, { id: 4, name: 'Huda', role: 'HR', email: 'huda@example.com', typed: true }],
};

test('scheduled reports: the CFO and the administrator open it', () => {
  assert.deepEqual(nativeRoute('#/report-mail', 'CFO'), { pathname: '/reports/mail', params: {} });
  assert.deepEqual(nativeRoute('#/report-mail?tab=sent', 'ADMIN'), { pathname: '/reports/mail', params: { tab: 'sent' } });
  assert.deepEqual(reportMailRoute('#/report-mail?tab=nothing', 'ADMIN'), { pathname: '/reports/mail', params: {} });
  for (const role of ['ACCOUNTANT', 'BRANCH', 'EMPLOYEE', undefined]) assert.equal(reportMailRoute('#/report-mail', role), null);
});

test('scheduled reports: when a report is sent, in both languages', () => {
  const en = (k: string, v?: Record<string, string | number>) => translate('en', k, v), ar = (k: string, v?: Record<string, string | number>) => translate('ar', k, v);
  const s = { weekday: 0, month_day: 3, hour: 8 };
  assert.equal(rmWhen({ ...s, every: 'DAY' }, en), 'Every day at 08:00');
  assert.equal(rmWhen({ ...s, every: 'WEEK' }, en), 'Every Sunday at 08:00');
  assert.equal(rmWhen({ ...s, every: 'MONTH' }, en), 'On day 3 of each month at 08:00');
  for (const every of ['DAY', 'WEEK', 'MONTH'] as const) assert.doesNotMatch(rmWhen({ ...s, every }, ar), /[a-z]/i);
});

test('scheduled reports: the form offers only who may open the report, and sends only who has an address', () => {
  const f = { ...rmForm(d, null, 'ar'), people: [1, 2, 3] };
  assert.deepEqual([f.report, f.period, f.every, f.lang], ['scorecard', 'last_week', 'WEEK', 'ar']);
  assert.deepEqual(rmPeople(d, 'attendance').map((p) => p.name), ['Amal', 'Huda']);
  assert.deepEqual(rmPeople(d, 'scorecard', ' DAN').map((p) => p.name), ['Dana']);
  assert.deepEqual(rmBody(d, f).people, [1, 3], 'Badr has no address');
  const g = rmPickReport(d, f, 'attendance');
  assert.equal(g.period, 'yesterday');
  assert.deepEqual(rmBody(d, g).people, [1], 'Dana may not open attendance');
  assert.deepEqual(rmBody(d, rmPickReport(d, g, 'scorecard')).people, [1, 3], 'going back keeps who was ticked');
  const s: RmSchedule = { id: 9, report: 'scorecard', period: 'last_month', lang: 'en', every: 'MONTH', weekday: null, month_day: 5, hour: 7, active: true, next_at: null, created_by_name: 'Amal', people: [{ id: 3, name: 'Dana', blocked: null }] };
  assert.deepEqual(rmBody(d, rmForm(d, s, 'ar')), { report: 'scorecard', period: 'last_month', every: 'MONTH', weekday: '0', month_day: '5', hour: '7', lang: 'en', people: [3] });
  // Badr lost the address after being put on it: editing keeps them, another report does not
  const w = { ...s, people: [{ id: 2, name: 'Badr', blocked: 'NO_ADDRESS' }, { id: 3, name: 'Dana', blocked: null }] };
  assert.deepEqual(rmBody(d, rmForm(d, w, 'en'), w).people, [2, 3]);
  assert.deepEqual(rmBody(d, rmPickReport(d, rmForm(d, w, 'en'), 'attendance'), w).people, []);
});

test('scheduled reports: every word on the screen has Arabic', () => {
  for (const w of [...RM_TABS.map(([, l]) => l), ...RM_DAYS, ...RM_EVERY.map(([, l]) => l), ...Object.values(RM_STATUS).map(([l]) => l), ...Object.values(RM_WHY), 'Scheduled Reports', 'Send it to me now']) assert.notEqual(translate('ar', w), w, w);
});
