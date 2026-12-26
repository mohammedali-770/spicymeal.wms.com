// Reviews and written warnings: the status of a letter, the review form, the search, and the way in.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hrNav } from '../src/lib/apps-core.ts';
import { hasArabic, translate } from '../src/lib/i18n.ts';
import { nativeRoute } from '../src/lib/route-core.ts';
import { period, personMatches, reviewBody, score, scoreChoices, VIEW_WHAT, WARN_ST, warnStatus } from '../src/lib/review-core.ts';

const ar = (s: string) => translate('ar', s);

test('the status of a warning letter follows what the person did with it', () => {
  assert.deepEqual(warnStatus({ status: 'ISSUED', seen_at: null, read_at: null }), ['Not opened yet', 'info']);
  assert.deepEqual(warnStatus({ status: 'ISSUED', seen_at: '2026-12-01T08:00:00Z', read_at: null }), ['Opened, not confirmed', 'info']);
  assert.deepEqual(warnStatus({ status: 'ISSUED', seen_at: '2026-12-01T08:00:00Z', read_at: '2026-12-01T08:05:00Z' }), ['Read and confirmed', 'ok']);
  // my own list has no "opened" time: confirmed or not
  assert.equal(warnStatus({ status: 'ISSUED', read_at: null })[0], 'Not opened yet');
  // withdrawn wins over everything else
  assert.deepEqual(warnStatus({ status: 'WITHDRAWN', seen_at: 'x', read_at: 'y' }), ['Withdrawn', 'plain']);
  for (const [word] of Object.values(WARN_ST)) assert.ok(hasArabic(word), word);
  for (const word of Object.values(VIEW_WHAT)) assert.ok(hasArabic(word), word);
});

test('the review form sends the six scores as numbers', () => {
  const criteria: [string, string][] = [['ATTENDANCE', 'Attendance and punctuality'], ['QUALITY', 'Quality of work']];
  const body = reviewBody(7, criteria, { period_from: '2026-09-01', period_to: '2026-11-30', s_ATTENDANCE: '4', s_QUALITY: '5', strengths: 'TEST fast', other: 'x' });
  assert.deepEqual(body, { staff_id: 7, period_from: '2026-09-01', period_to: '2026-11-30', scores: { ATTENDANCE: 4, QUALITY: 5 }, strengths: 'TEST fast', improve: '', goals: '' });
  const words = { 1: 'Poor', 2: 'Below expectations', 3: 'Meets expectations', 4: 'Good', 5: 'Excellent' };
  const choices = scoreChoices(words, ar);
  assert.deepEqual(choices.map((c) => c.value), ['5', '4', '3', '2', '1']);
  assert.ok(choices.every((c) => /[\u0600-\u06FF]/.test(c.label)));
  assert.equal(scoreChoices(words, (s) => s)[0].label, '5 · Excellent');
  assert.equal(score(4), '4.0');
  assert.equal(score(3.5), '3.5');
  assert.match(period({ period_from: '2026-09-01', period_to: '2026-11-30' }), /–/);
});

test('search by number or name', () => {
  const p = { staff_no: 'T901', name: 'TEST Ahmed Cashier' };
  assert.ok(personMatches(p, ''));
  assert.ok(personMatches(p, ' ahmed '));
  assert.ok(personMatches(p, 't901'));
  assert.ok(!personMatches(p, 'sara'));
  assert.ok(personMatches({ staff_no: 'T902', name: 'TEST سارة', name_en: 'TEST Sara' }, 'sara'));
});

test('HR and managers have the screen in their menu, and its addresses open natively', () => {
  const has = (me: Parameters<typeof hrNav>[0]) => hrNav(me).some((x) => x[0] === '#/hr/reviews');
  assert.ok(has({ role: 'HR_MANAGER', staff_id: null, team_size: 0 }));
  assert.ok(has({ role: 'BRANCH', staff_id: 5, team_size: 3 }));
  assert.ok(has({ role: 'ADMIN', staff_id: 5, team_size: 2 }));
  assert.ok(has({ role: 'CFO', staff_id: 5, team_size: 1 }));
  assert.ok(!has({ role: 'EMPLOYEE', staff_id: 5, team_size: 0 }));
  assert.ok(!has({ role: 'ADMIN', staff_id: null, team_size: 0 }));
  assert.deepEqual(nativeRoute('#/hr/reviews', 'HR_MANAGER'), { pathname: '/hr/reviews' });
  assert.deepEqual(nativeRoute('#/hr/reviews/12', 'BRANCH'), { pathname: '/hr/review/[id]', params: { id: '12' } });
  assert.deepEqual(nativeRoute('#/hr/warnings/3', 'HR_MANAGER'), { pathname: '/hr/warning/[id]', params: { id: '3' } });
  assert.deepEqual(nativeRoute('#/me/warnings/3', 'EMPLOYEE'), { pathname: '/hr/warning/[id]', params: { id: '3' } });
  assert.ok(hasArabic('Reviews & Warnings'));
});
