// The calendar: the month grid, entries over several days, times, the form and the words in Arabic.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addMonths, byDay, colorOf, defaults, DOW, eventBody, formFrom, monthGrid, MONTHS, REMIND_LABEL, REPEAT_LABEL, RESP_LABEL, timeOf, VIS_HINT, VIS_LABEL, type CalItem } from '../src/lib/calendar-core.ts';
import { hasArabic } from '../src/lib/i18n.ts';

test('the month grid starts on Sunday and has six weeks', () => {
  const g = monthGrid('2026-12-21');
  assert.equal(g.from, '2026-11-29');
  assert.equal(g.to, '2027-01-09');
  assert.equal(g.days.length, 42);
  assert.equal(addMonths('2026-12-21', 1), '2027-01-01');
  assert.equal(addMonths('2026-01-31', -1), '2025-12-01');
});

test('an entry over several days is on each of them', () => {
  const i: CalItem = { id: 1, title: 'Trip', start: '2026-12-20T09:00', end: '2026-12-22T17:00', all_day: false, color: null, mine: true };
  const m = byDay([i], '2026-12-21', '2026-12-31');
  assert.deepEqual([...m.keys()], ['2026-12-21', '2026-12-22']);
  assert.equal(timeOf(i), '09:00');
  assert.equal(timeOf({ ...i, end: '2026-12-20T10:30' }), '09:00–10:30');
  assert.equal(timeOf({ ...i, all_day: true }), null);
  assert.equal(colorOf({ color: null, mine: true }), '#e31937');
  assert.equal(colorOf({ color: 'green', mine: false }), '#15803d');
  assert.equal(colorOf({ color: 'request', mine: false, request_id: 4 }), '#b45309');
});

test('a new entry starts at the next full hour today, else 09:00', () => {
  assert.deepEqual(defaults('2026-12-21', '2026-12-21', 10), { d0: '2026-12-21', t0: '11:00', d1: '2026-12-21', t1: '12:00' });
  assert.deepEqual(defaults('2026-12-24', '2026-12-21', 10), { d0: '2026-12-24', t0: '09:00', d1: '2026-12-24', t1: '10:00' });
  assert.equal(defaults('2026-12-21', '2026-12-21', 23).t1, '23:59');
});

test('the form becomes the body the server reads, and back', () => {
  const f = { title: 'Count', all_day: false, d0: '2026-12-21', t0: '09:00', d1: '2026-12-21', t1: '10:00', location: '', notes: '', visibility: 'PEOPLE' as const, share: [{ user: 3 }], repeat: 'NONE', repeat_until: '2027-01-01', remind: '30', color: 'gold' };
  const b = eventBody(f);
  assert.equal(b.starts_at, '2026-12-21T09:00');
  assert.equal(b.ends_at, '2026-12-21T10:00');
  assert.deepEqual(b.share, [{ user: 3 }]);
  assert.equal(b.repeat_until, null, 'no repeat, no end of repeat');
  assert.equal(eventBody({ ...f, all_day: true }).starts_at, '2026-12-21');
  assert.deepEqual(eventBody({ ...f, visibility: 'PRIVATE' }).share, []);
  const back = formFrom({ id: 1, title: 'Count', all_day: false, starts_at: '2026-12-21T09:00', ends_at: '2026-12-21T10:00', location: null, notes: null, visibility: 'PRIVATE', share_label: null,
    repeat: 'WEEKLY', repeat_until: null, remind_minutes: null, color: null, owner_id: 1, owner_name: 'Me', can_edit: true, my_response: null });
  assert.equal(back.remind, '');
  assert.equal(back.color, 'red');
  assert.equal(back.t1, '10:00');
});

test('every calendar word has Arabic', () => {
  const words = [...MONTHS, ...DOW, ...REPEAT_LABEL.map((x) => x[1]), ...REMIND_LABEL.map((x) => x[1]), ...Object.values(RESP_LABEL), ...Object.values(VIS_LABEL).map((x) => x[1]), ...Object.values(VIS_HINT)];
  for (const w of words) assert.ok(hasArabic(w), w);
});
