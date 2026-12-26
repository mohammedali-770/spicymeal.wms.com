import assert from 'node:assert/strict';
import test from 'node:test';
import { agentPicks, atPlace, buildBody, buildForm, importShifts, byLabel, dayBody, dayShift, placeRows, printHtml, riyadhDay, schedRoute, scIndex, scKey, scWeeks, supportOrder, weekOf, type SchedPage, type Shift } from '../src/lib/sched-core.ts';

const sh = (x: Partial<Shift>): Shift => ({ job: 'CASHIER', staff_id: 1, day: '2026-12-27', seq: 1, kind: 'N', place: 'b1', place_label: 'Safwa', from: '17:00', to: '01:00', note: null, ...x });

test('schedules: website links open the native screens for HR and the administrator only', () => {
  assert.deepEqual(schedRoute('#/staff/schedules', 'ADMIN'), { pathname: '/staff/schedules', params: {} });
  assert.deepEqual(schedRoute('#/staff/schedules/3?view=person&person=10&week=1', 'ADMIN'), { pathname: '/staff/schedule/[id]', params: { id: '3', view: 'person', person: '10' } });
  assert.deepEqual(schedRoute('#/staff/schedules/3/print', 'ADMIN'), { pathname: '/staff/schedule/print', params: { id: '3' } });
  assert.deepEqual(schedRoute('#/staff/schedules/import', 'ADMIN'), { pathname: '/staff/schedule/import', params: {} });
  assert.deepEqual(schedRoute('#/staff/schedules/build?kind=CALLCENTER&base=2&x=1', 'ADMIN'), { pathname: '/staff/schedule/build', params: { kind: 'CALLCENTER', base: '2' } });
  assert.deepEqual(schedRoute('#/staff/schedules', 'HR_MANAGER'), { pathname: '/staff/schedules', params: {} });
  assert.equal(schedRoute('#/staff/schedules', 'ACCOUNTANT'), null);
});

test('schedules: days, weeks and who works where', () => {
  const days = Array.from({ length: 10 }, (_, i) => `2027-01-${String(i + 1).padStart(2, '0')}`);
  assert.deepEqual(scWeeks(days).map((w) => w.length), [7, 3]);
  assert.equal(weekOf(scWeeks(days), '2027-01-09'), 1);
  assert.equal(weekOf(scWeeks(days), '2030-01-01'), 0);
  assert.equal(riyadhDay(new Date('2026-12-22T22:30:00Z')), '2026-12-23');
  const by = scIndex([sh({ seq: 2, kind: 'SP' }), sh({ seq: 1, kind: 'D' })]);
  assert.deepEqual(by.get(scKey('CASHIER', 1, '2026-12-27'))!.map((x) => x.kind), ['D', 'SP']);
  const list = [sh({ kind: 'N', staff_id: 1 }), sh({ job: 'SUPPORT', kind: 'N', staff_id: 2 }), sh({ kind: 'D', staff_id: 3 }), sh({ kind: 'SP', staff_id: 4 }), sh({ day: '2026-12-28' })];
  assert.deepEqual(atPlace(list, 'b1', '2026-12-27').map((x) => x.staff_id), [3, 1, 2, 4]);
  assert.deepEqual(placeRows({ places: [{ ref: 'b1', label: 'Safwa', two_shifts: true, support_rank: 1 }], shifts: [sh({ place: 'w:Kiosk', place_label: 'Kiosk' })] }).map((p) => p.label), ['Safwa', 'Kiosk']);
  assert.deepEqual(byLabel([{ label: 'A', day: '2' }, { label: 'B', day: '1' }, { label: 'B', day: '0' }]), [['B', ['0', '1']], ['A', ['2']]]);
  assert.deepEqual(supportOrder([{ ref: 'b1', rank: '2' }, { ref: 'b2', rank: '' }, { ref: 'b3', rank: '1' }, { ref: 'b4', rank: '1.5' }]), ['b3', 'b1']);
});

test('schedules: a changed day becomes the shifts sent, or a problem', () => {
  const off = dayShift();
  assert.deepEqual(dayBody([off, off], 'CASHIER'), { shifts: [] });
  assert.deepEqual(dayBody([{ ...off, kind: 'N' }, off], 'CASHIER'), { error: 'Choose the branch' });
  assert.deepEqual(dayBody([{ ...off, kind: 'SB' }, off], 'CASHIER'), { shifts: [{ kind: 'SB', place: null, from: '', to: '', note: '' }] });
  assert.deepEqual(dayBody([{ ...off, kind: 'D', from: '12:00' }, off], 'AGENT'), { error: 'A shift needs both a start and an end time' });
  assert.deepEqual(dayBody([off, { ...off, kind: 'N', place: 'b1' }], 'CASHIER'), { shifts: [] }); // a second shift needs a first
  const n = { ...off, kind: 'N', place: 'b1', from: '17:00', to: '01:00', note: ' cover ' };
  assert.deepEqual(dayBody([n, n], 'CASHIER'), { error: 'The two shifts are the same' });
  assert.deepEqual(dayBody([n, { ...n, kind: 'SP' }], 'CASHIER'), { shifts: [{ kind: 'N', place: 'b1', from: '17:00', to: '01:00', note: 'cover' }, { kind: 'SP', place: 'b1', from: '17:00', to: '01:00', note: 'cover' }] });
  assert.equal(dayShift(sh({ note: 'x' })).note, 'x');
});

test('schedules: the printed sheet', () => {
  const d = {
    schedule: { id: 3, name: 'Week <1>', kind: 'BRANCH', start_date: '2026-12-27', end_date: '2026-12-28', version: 2, status: 'ACTIVE', draft: false },
    days: ['2026-12-27', '2026-12-28'], jobs: ['CASHIER'], places: [{ ref: 'b1', label: 'Safwa', two_shifts: false, support_rank: null }],
    people: [{ job: 'CASHIER', staff_id: 1, staff_no: 'TC-1', name: 'Ali', name_en: 'Ali E', hide_off: false }, { job: 'CASHIER', staff_id: 2, staff_no: 'TC-2', name: 'Omar', name_en: null, hide_off: true }],
    shifts: [sh({ note: 'covers TC-2' }), sh({ staff_id: 2, day: '2026-12-28' })],
  } as unknown as SchedPage;
  const P = (x: string) => (x === 'Day off' ? 'راحة' : x);
  const en = printHtml(d, { layout: 'person', job: 'all', times: true, notes: true, ar: false }, P, (x) => x);
  assert.match(en, /Week &lt;1&gt;/);
  assert.match(en, /Ali E/);
  assert.doesNotMatch(en, /covers TC-2/); // a note naming a hidden person is left out
  assert.equal((en.match(/راحة/g) ?? []).length, 1); // only the person not hidden shows a day off
  assert.match(en, /17:00–01:00/);
  const ar = printHtml(d, { layout: 'place', job: 'all', times: false, notes: false, ar: true }, P, (x) => x);
  assert.match(ar, /dir="rtl"/);
  assert.match(ar, />Ali </); // the Arabic sheet uses the recorded name
  assert.doesNotMatch(ar, /Day cashier/); // evening-only branch with no day shifts
  assert.doesNotMatch(ar, /17:00/);
});

test('schedules: loading a file and the builder', () => {
  assert.equal(importShifts({ jobs: [{ job: 'CASHIER', people: 3, shifts: 20 }, { job: 'SUPPORT', people: 1, shifts: 4 }], by_kind: { N: 24 } } as never), 24);
  assert.equal(importShifts({ jobs: [], by_kind: { D: 5, N: 7 } } as never), 12);
  assert.deepEqual(agentPicks([{ name: 'Ali', staff_id: 10, suggested: 10 }, { name: 'Omar', staff_id: null, suggested: 11 }, { name: 'Sami', staff_id: null, suggested: null }], { Sami: 12 }), { Ali: 10, Sami: 12 });
  const o = { kind: 'CALLCENTER', bases: [], base_id: 2, start: '2026-12-27', weeks: 2, rules: {}, day_need: 3,
    agents: [{ staff_id: 10, ticked: true, left: false, min_day: null }, { staff_id: 12, ticked: true, left: false, min_day: 3 }, { staff_id: 15, ticked: false, left: true, min_day: null }] } as never;
  const f = buildForm(o);
  assert.deepEqual(f.agents, { 10: { on: true, min: '' }, 12: { on: true, min: '3' }, 15: { on: false, min: '' } });
  assert.deepEqual(buildBody('CALLCENTER', f), { kind: 'CALLCENTER', base_id: 2, start: '2026-12-27', weeks: 2, name: '', day_need: 3, agents: [{ staff_id: 10, min_day: null }, { staff_id: 12, min_day: 3 }] });
  const b = buildForm({ kind: 'BRANCH', bases: [], base_id: null, start: null, weeks: 2, rules: {}, standby_days: ['Thu'] } as never);
  assert.deepEqual(buildBody('BRANCH', { ...b, weeks: '' }), { kind: 'BRANCH', base_id: null, start: '', weeks: null, name: '', standby_days: ['Thu'] });
});
