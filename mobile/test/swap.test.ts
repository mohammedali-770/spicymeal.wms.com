// Shift swaps: what a day reads as, whose side a swap is shown from, the steps of asking, and the way in.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hrNav } from '../src/lib/apps-core.ts';
import { hasArabic, translate } from '../src/lib/i18n.ts';
import { HR_ST } from '../src/lib/me-core.ts';
import { nativeRoute } from '../src/lib/route-core.ts';
import { askBody, freeDays, hasText, mySide, returnChoices, swapNotes, swapWith, type SwapHas } from '../src/lib/swap-core.ts';

const en = (s: string) => translate('en', s), ar = (s: string) => translate('ar', s);
const day: SwapHas = { off: false, shifts: [{ kind: 'D', label: 'Day', place: 'TEST Olaya', from: '10:00', to: '17:00' }] };
const evening: SwapHas = { off: false, shifts: [{ kind: 'N', label: 'Evening', place: 'TEST Malaz', from: '17:00', to: '23:30' }] };
const off: SwapHas = { off: true, shifts: [] };
const A = { staff_id: 1, staff_no: 'T901', name: 'TEST A' }, B = { staff_id: 2, staff_no: 'T902', name: 'TEST B' };

test('what a person has on a day, in both languages', () => {
  assert.equal(hasText(day, en), 'Day 10:00–17:00 · TEST Olaya');
  assert.equal(hasText(off, en), 'Day off');
  assert.equal(hasText({ off: false, shifts: [...day.shifts, ...evening.shifts] }, en), 'Day 10:00–17:00 · TEST Olaya + Evening 17:00–23:30 · TEST Malaz');
  assert.equal(hasText({ off: false, shifts: [{ kind: 'DN', label: 'Full day', place: null, from: null, to: null }] }, en), 'Full day');
  assert.equal(hasText(day, ar), 'نهاري 10:00–17:00 · TEST Olaya', 'the day shift, not the word for a date');
  assert.equal(hasText(off, ar), 'يوم الإجازة');
});

test('a swap is read from my side', () => {
  const days = [{ day: '2027-01-05', mine: day, theirs: evening }, { day: '2027-01-07', mine: off, theirs: day }];
  assert.deepEqual(mySide({ side: 'ASKER', days }).map((d) => [d.have, d.get]), [[day, evening], [off, day]]);
  assert.deepEqual(mySide({ side: 'OTHER', days }).map((d) => [d.have, d.get]), [[evening, day], [day, off]]);
  assert.equal(swapWith({ side: 'ASKER', asker: A, other: B }).staff_no, 'T902');
  assert.equal(swapWith({ side: 'OTHER', asker: A, other: B }).staff_no, 'T901');
  assert.deepEqual(swapNotes({ reason: 'TEST visit', answer_note: null, decide_note: 'TEST ok' }), ['TEST visit', 'TEST ok']);
});

test('asking: free days, the day in return and what is sent', () => {
  assert.deepEqual(freeDays({ my_days: [{ day: '2027-01-05', busy: true, ...day }, { day: '2027-01-06', busy: false, ...off }] }).map((d) => d.day), ['2027-01-06']);
  const c = returnChoices({ second_days: [{ day: '2027-01-07', mine: off, theirs: day }] }, en);
  assert.deepEqual(c[0], { value: 'none', label: 'No day in return' });
  assert.equal(c[1].value, '2027-01-07');
  assert.equal(c[1].sub, 'You: Day off · Colleague: Day 10:00–17:00 · TEST Olaya');
  assert.deepEqual(askBody('2027-01-05', '2', 'none', '  '), { day: '2027-01-05', with_staff_id: 2, day2: undefined, reason: undefined });
  assert.deepEqual(askBody('2027-01-05', '2', '2027-01-07', ' TEST visit '), { day: '2027-01-05', with_staff_id: 2, day2: '2027-01-07', reason: 'TEST visit' });
});

test('the way in: the menu, the screen and the status words', () => {
  assert.ok(hrNav({ role: 'EMPLOYEE', staff_id: 5 }).some((x) => x[0] === '#/me/swaps'));
  assert.ok(hrNav({ role: 'HR_MANAGER', staff_id: null }).some((x) => x[0] === '#/hr/swaps'), 'HR approves without a staff file');
  assert.ok(hrNav({ role: 'ADMIN', staff_id: null }).some((x) => x[0] === '#/hr/swaps'));
  assert.equal(hrNav({ role: 'HR_MANAGER', staff_id: 5 }).filter((x) => /swaps/.test(x[0])).length, 1, 'never twice');
  assert.ok(!hrNav({ role: 'BRANCH', staff_id: null }).some((x) => x[0] === '#/me/swaps'));
  assert.deepEqual(nativeRoute('#/me/swaps', 'EMPLOYEE'), { pathname: '/me/swaps' });
  assert.deepEqual(nativeRoute('#/me/swaps', 'HR_MANAGER'), { pathname: '/me/swaps' });
  assert.deepEqual(nativeRoute('#/hr/swaps', 'HR_MANAGER'), { pathname: '/me/swaps' });
  assert.deepEqual(nativeRoute('#/hr/swaps', 'ADMIN'), { pathname: '/me/swaps' });
  for (const k of ['ASKED', 'ACCEPTED', 'REJECTED', 'EXPIRED']) assert.ok(hasArabic(HR_ST[k][0]), k);
  assert.equal(translate('ar', 'Swap requests waiting for your answer: {n}', { n: 2 }), 'طلبات تبديل بانتظار ردّك: 2');
});
