// Staff awards: the words for lost days, when a reason is asked for, whose menu has the page, and its Arabic.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hrNav } from '../src/lib/apps-core.ts';
import { AWARD_KIND, costDays, needsWhy, winnerName, type SeenAward } from '../src/lib/awards-core.ts';
import { hasArabic, translate } from '../src/lib/i18n.ts';
import { lostPoints } from '../src/lib/report-core.ts';
import { nativeRoute } from '../src/lib/route-core.ts';

test('the days that cost points are written in words, and a clean month is empty', () => {
  const none = { late_days: 0, early_days: 0, absent_days: 0, missing_punch: 0 };
  assert.equal(costDays(none, (x) => x), '');
  assert.equal(costDays({ ...none, late_days: 2, absent_days: 1 }, (x) => x), 'Late 2 · Absent 1');
  assert.match(costDays({ late_days: 1, early_days: 1, absent_days: 1, missing_punch: 1 }, (x) => translate('ar', x)), /^[^A-Za-z]+$/);
  assert.deepEqual(lostPoints({ lost: { waste: 3, differences: 0, no_count: 20, checklists: 0 } }), [['Waste', 3], ['No stock count', 20]]);
});

test('a reason is asked for unless the winner shares the first score', () => {
  const rows = [{ score: 97 }, { score: 97 }, { score: 90 }];
  assert.equal(needsWhy(rows[0], rows), false);
  assert.equal(needsWhy(rows[1], rows), false);
  assert.equal(needsWhy(rows[2], rows), true);
  assert.equal(needsWhy(null, rows), true);
  assert.equal(needsWhy(null, []), true);
});

test('the winner is named in the language of the screen when the file has both', () => {
  const a: SeenAward = { kind: 'EMPLOYEE', month: '2026-11', name: 'موظف تجريبي', name_en: 'TEST Person', job_title: null, place_name: null, message: null };
  assert.equal(winnerName(a, 'en'), 'TEST Person');
  assert.equal(winnerName(a, 'ar'), 'موظف تجريبي');
  assert.equal(winnerName({ ...a, name_en: null }, 'en'), 'موظف تجريبي');
});

test('HR and the administrator have the page, nobody else, and it opens natively', () => {
  const has = (role: Parameters<typeof hrNav>[0]['role']) => hrNav({ role, staff_id: 5, team_size: 2 }).some((x) => x[0] === '#/hr/awards');
  assert.ok(has('HR_MANAGER') && has('ADMIN'));
  assert.ok(!has('CFO') && !has('EMPLOYEE') && !has('BRANCH') && !has('ACCOUNTANT'));
  assert.deepEqual(nativeRoute('#/hr/awards?month=2026-11', 'HR_MANAGER'), { pathname: '/hr/awards', params: { month: '2026-11' } });
  for (const w of [...Object.values(AWARD_KIND), 'Staff Awards', 'Awarded', 'Give the award', 'Award given']) assert.ok(hasArabic(w), w);
});
