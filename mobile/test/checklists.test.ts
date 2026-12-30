import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CHK_KIND, CHK_RESULT, CHK_STATE, checklistRoute, chkLine, chkName, chkRange, finishBlock, guideVideoName, hasHow, howPicture, howSteps, inRange, readValue, runsToShow, type DueRow, type Run, type RunItem } from '../src/lib/checklists-core.ts';
import { lostPoints, type ScoreRow } from '../src/lib/report-core.ts';
import { nativeRoute } from '../src/lib/route-core.ts';
import { hasArabic, translate } from '../src/lib/i18n.ts';

test('checklist links open natively for the right roles', () => {
  assert.deepEqual(checklistRoute('#/checklists', 'BRANCH'), { pathname: '/checklists' });
  assert.deepEqual(checklistRoute('#/checklists?from=2026-12-01&to=2026-12-20', 'CFO'), { pathname: '/checklists', params: { from: '2026-12-01', to: '2026-12-20' } });
  assert.deepEqual(checklistRoute('#/checklists?tab=lists', 'ADMIN'), { pathname: '/checklists', params: {} });
  assert.equal(checklistRoute('#/checklists', 'ACCOUNTANT')?.pathname, '/checklists');
  assert.equal(checklistRoute('#/checklists', 'DRIVER'), null);
  assert.deepEqual(checklistRoute('#/checklists/fill/7', 'BRANCH'), { pathname: '/checklists/[id]', params: { id: '7' } });
  assert.equal(checklistRoute('#/checklists/fill/7', 'ADMIN'), null);
  assert.equal(checklistRoute('#/checklists/list/3', 'ADMIN'), null); // the lists are written on the website
  assert.equal(checklistRoute('#/scorecard', 'ADMIN'), null);
  assert.equal(nativeRoute('#/checklists', 'BRANCH')?.pathname, '/checklists');
});

const item = (o: Partial<RunItem>): RunItem => ({ id: 1, text_en: 'Fridge temperature', text_ar: null, answer: 'CHECK', min_value: null, max_value: null, needs_photo: false,
  result: null, value: null, note: null, answer_id: null, maint_job_id: null, maint_number: null, photo_ids: [], ...o });
const run = (items: RunItem[]): Run => ({ template_id: 1, name: 'Opening', name_ar: 'الفتح', kind: 'OPENING', run_id: 1, run_date: '2026-12-24', status: 'OPEN', done_at: null, items, answered: 0, problems: 0 });

test('a measured value: what is typed, and whether it is inside the range', () => {
  assert.equal(readValue(' 4.5 '), 4.5);
  assert.equal(readValue('٤٫٥'), 4.5);
  assert.equal(readValue('-18'), -18);
  assert.equal(readValue('4,25'), 4.25);
  assert.equal(readValue(''), null);
  assert.equal(readValue('4.555'), null);
  assert.equal(readValue('cold'), null);
  assert.equal(inRange({ min_value: 1, max_value: 5 }, 5), true);
  assert.equal(inRange({ min_value: 1, max_value: 5 }, 5.1), false);
  assert.equal(inRange({ min_value: null, max_value: -18 }, -20), true);
  assert.equal(inRange({ min_value: 63, max_value: null }, 60), false);
  assert.deepEqual(chkRange({ min_value: 1, max_value: 5 }), ['Allowed: {a} to {b}', { a: 1, b: 5 }]);
  assert.deepEqual(chkRange({ min_value: null, max_value: 5 }), ['Allowed: at most {a}', { a: 5 }]);
  assert.deepEqual(chkRange({ min_value: 63, max_value: null }), ['Allowed: at least {a}', { a: 63 }]);
});

test('finishing waits for every line and every needed photo', () => {
  assert.deepEqual(finishBlock(run([item({}), item({ id: 2, result: 'OK' })])), ['One line is not answered yet', {}]);
  assert.deepEqual(finishBlock(run([item({}), item({ id: 2 })])), ['{n} lines are not answered yet', { n: 2 }]);
  assert.deepEqual(finishBlock(run([item({ result: 'OK', needs_photo: true })])), ['One line still needs its photo', {}]);
  assert.deepEqual(finishBlock(run([item({ result: 'OK', needs_photo: true }), item({ id: 2, result: 'FAIL', needs_photo: true })])), ['{n} lines still need their photo', { n: 2 }]);
  assert.equal(finishBlock(run([item({ result: 'NA', needs_photo: true }), item({ id: 2, result: 'OK', needs_photo: true, photo_ids: [9] })])), null);
});

test('names follow the language, and the day-by-day list leaves out what is only due', () => {
  assert.equal(chkName({ name: 'Opening', name_ar: 'الفتح' }, 'ar'), 'الفتح');
  assert.equal(chkName({ name: 'Opening', name_ar: null }, 'ar'), 'Opening');
  assert.equal(chkLine({ text_en: 'Floor clean', text_ar: 'الأرضية نظيفة' }, 'en'), 'Floor clean');
  assert.equal(chkLine({ text_en: 'Floor clean', text_ar: 'الأرضية نظيفة' }, 'ar'), 'الأرضية نظيفة');
  const rows = ['DUE', 'MISSED', 'DONE', 'OPEN'].map((status, i) => ({ status, template_id: i }) as DueRow);
  assert.deepEqual(runsToShow(rows).map((x) => x.status), ['MISSED', 'DONE', 'OPEN']);
  assert.equal(runsToShow(Array.from({ length: 80 }, () => ({ status: 'MISSED' }) as DueRow)).length, 60);
});

test('every checklist word has its Arabic, and missed checklists show on the scorecard', () => {
  for (const k of [...Object.values(CHK_KIND), ...Object.values(CHK_STATE).map((x) => x[0]), ...Object.values(CHK_RESULT).map((x) => x[0]),
    'Checklists', 'Finish checklist', 'Photo needed', 'Problem details', '{a} of {b} lines answered', '{n} problems reported', 'Missed checklists', 'Checklists finished']) assert.ok(hasArabic(k), k);
  assert.equal(translate('en', 'Closing##checklist'), 'Closing');
  assert.equal(translate('ar', 'Closing##checklist'), 'الإغلاق');
  assert.deepEqual(lostPoints({ lost: { waste: 0, differences: 0, no_count: 0, checklists: 6 } } as ScoreRow), [['Missed checklists', 6]]);
});

test('how a line is done right: own photo before the ready picture, steps in the language, nothing when there is nothing', () => {
  const ready = item({ ready_key: 'thaw', how_en: 'One\n\n Two ', how_ar: 'واحد\nاثنان' });
  assert.equal(howPicture(ready), '/chk/thaw.png');
  assert.equal(howPicture({ ...ready, guide_photo_id: 7 }), '/api/checklists/guides/7/parts/0');
  assert.deepEqual(howSteps(ready, 'en'), ['One', 'Two']);
  assert.deepEqual(howSteps(ready, 'ar'), ['واحد', 'اثنان']);
  assert.deepEqual(howSteps({ how_ar: 'واحد' }, 'en'), ['واحد'], 'written in one language only: shown in both');
  assert.equal(hasHow(item({})), false);
  assert.equal(hasHow(item({ how_ar: 'واحد' })), true);
  const v = { id: 3, mime: 'video/quicktime', size: 9, parts: 1 };
  assert.equal(hasHow(item({ guide_video: v })), true);
  assert.deepEqual([v.mime, 'video/mp4', 'video/webm'].map((mime) => guideVideoName({ ...v, mime })), ['3.mov', '3.mp4', '3.webm']);
  for (const w of ['Show me how', 'Loading the video…', 'The video could not be loaded', 'This video cannot be played here', 'Left: the wrong way. Right: the right way.']) assert.ok(hasArabic(w), w);
});
