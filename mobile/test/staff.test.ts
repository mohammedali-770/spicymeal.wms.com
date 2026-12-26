import assert from 'node:assert/strict';
import test from 'node:test';
import { badWhole, checkWhy, factsBody, factsForm, factsReady, listOf, placeForm, rulesForm, sameForm, shiftTimes, sortFacts, staffRoute, staffRows, toggle, utf8, type Facts, type FactsImportCheck } from '../src/lib/staff-core.ts';

test('staff: website links open the native screens for the administrator only', () => {
  assert.deepEqual(staffRoute('#/staff?status=left', 'ADMIN'), { pathname: '/staff', params: { status: 'left' } });
  assert.deepEqual(staffRoute('#/staff/12', 'ADMIN'), { pathname: '/staff/[id]', params: { id: '12' } });
  assert.deepEqual(staffRoute('#/staff/12/edit', 'ADMIN'), { pathname: '/staff/edit', params: { id: '12' } });
  assert.deepEqual(staffRoute('#/staff/12/facts', 'ADMIN'), { pathname: '/staff/facts', params: { id: '12' } });
  assert.deepEqual(staffRoute('#/staff/new', 'ADMIN'), { pathname: '/staff/edit', params: {} });
  assert.equal(staffRoute('#/staff/check', 'ADMIN')?.pathname, '/staff/check');
  assert.equal(staffRoute('#/staff/import', 'ADMIN')?.pathname, '/staff/import');
  assert.equal(staffRoute('#/staff/imports', 'ADMIN')?.pathname, '/staff/imports');
  assert.equal(staffRoute('#/staff/places', 'ADMIN')?.pathname, '/staff/places');
  assert.deepEqual(staffRoute('#/staff/place?ref=b2', 'ADMIN'), { pathname: '/staff/place', params: { ref: 'b2' } });
  assert.equal(staffRoute('#/staff/place', 'ADMIN'), null);
  assert.equal(staffRoute('#/staff/rules', 'ADMIN')?.pathname, '/staff/rules');
  assert.equal(staffRoute('#/staff/facts-import', 'ADMIN')?.pathname, '/staff/facts-import');
  assert.equal(staffRoute('#/staff/schedules', 'ADMIN'), null); // its own step
  assert.deepEqual(staffRoute('#/staff', 'HR_MANAGER'), { pathname: '/staff', params: {} });
  assert.equal(staffRoute('#/staff', 'ACCOUNTANT'), null);
  assert.equal(staffRoute('#/staff', 'CFO'), null);
});

const F: Facts = { scheduling: 'SCHEDULED', status_note: null, roles: ['AGENT'], shifts: ['DAY', 'EVENING'], daily_hours: 8, day_off: 'ROTATING', cannot_days: [], relief: null, cover_rank: null,
  never: [{ ref: 'b2', label: 'Awamiyah', shift: 'N' }], note: null, checked: 0, recorded: true, pref: [{ ref: 'b1', label: 'Safwa' }], cover: [{ ref: 'b3', label: 'Qudaih' }] };

test('staff: the facts form round trip, and only what changed counts', () => {
  const v = factsForm(F);
  assert.equal(v.daily_hours, '8');
  assert.equal(v.cover_rank, '');
  assert.deepEqual(v.never, ['b2|N']);
  assert.deepEqual(v.pref, ['b1']);
  assert.equal(v.checked, false);
  assert.ok(sameForm(v, factsForm(F)));
  const w = { ...v, daily_hours: '7,5', pref: ['b1', '', 'b4'] };
  assert.ok(!sameForm(v, w));
  const body = factsBody(w);
  assert.equal(body.daily_hours, '7.5');
  assert.deepEqual(body.pref, ['b1', 'b4']);
});

test('staff: multiple choices keep the order of the options', () => {
  const order = ['CASHIER', 'SUPPORT', 'KITCHEN', 'DRIVER'];
  assert.deepEqual(toggle(['KITCHEN'], 'CASHIER', order), ['CASHIER', 'KITCHEN']);
  assert.deepEqual(toggle(['CASHIER', 'KITCHEN'], 'CASHIER', order), ['KITCHEN']);
  const t = (s: string) => ({ Cashier: 'كاشير', Kitchen: 'مطبخ' }[s] ?? s);
  assert.equal(listOf(['CASHIER', 'KITCHEN'], { CASHIER: 'Cashier', KITCHEN: 'Kitchen' }, t, 'ar'), 'كاشير، مطبخ');
  assert.equal(listOf(null, {}, t, 'en'), '');
});

test('staff: why the facts check lists a person', () => {
  assert.deepEqual(checkWhy({ staff_id: 1, staff_no: 'A', name: 'x', place: null, kind: 'MISSING', missing: ['Day off'] }), { text: 'Not recorded yet', missing: ['Day off'] });
  assert.equal(checkWhy({ staff_id: 1, staff_no: 'A', name: 'x', place: null, kind: 'OFF_ON_BLOCKED_DAY', day: 'Fri' }).day, 'Friday');
  assert.match(checkWhy({ staff_id: 1, staff_no: 'A', name: 'x', place: null, kind: 'RELIEF_NO_BRANCHES' }).text, /Relief only/);
});

test('staff: the owner file is read under any of its names, from UTF-8 bytes', () => {
  const text = JSON.stringify({ people: [{ no: 'S-1', n: 'محمد', job: 'Cashier', l: 'Safwa' }, { staff_no: 'S-2', name: 'Sara' }] });
  const u8 = new Uint8Array([0xef, 0xbb, 0xbf, ...new TextEncoder().encode(text)]);
  const rows = staffRows(JSON.parse(utf8(u8)));
  assert.equal(rows.length, 2);
  assert.deepEqual(rows[0], { staff_no: 'S-1', name: 'محمد', name_en: '', job_title: 'Cashier', location: 'Safwa', department: '' });
  assert.equal(rows[1].name, 'Sara');
  assert.throws(() => staffRows(null), /not a staff list/);
  assert.equal(utf8(new TextEncoder().encode('😀 ok')), '😀 ok');
});

test('staff: a workplace and the rules become forms where empty means not recorded', () => {
  const p = placeForm({ ref: 'b2', label: 'Awamiyah', branch: true, active: true, staff: 3, shift_pattern: 'EVENING', day_start: null, day_end: null, eve_start: '17:00', eve_end: '01:00',
    hours: { Fri: { closed: true }, Sat: { open: '12:00', close: '02:00' } }, needs: { cashier_eve: 2 }, busy: { Thu: 1 }, ss_rank: 2, note: null, days: ['Fri', 'Sat', 'Thu'], need_roles: ['cashier'] });
  assert.equal(p.shift_pattern, 'EVENING');
  assert.equal(p.ss_rank, '2');
  assert.deepEqual(p.hours.Fri, { open: '', close: '', closed: true });
  assert.deepEqual(p.hours.Sat, { open: '12:00', close: '02:00', closed: false });
  assert.deepEqual(p.needs, { cashier_day: '', cashier_eve: '2' });
  assert.deepEqual(p.busy, { Fri: '', Sat: '', Thu: '1' });
  assert.equal(shiftTimes({ day_start: null, day_end: null, eve_start: '17:00', eve_end: '01:00' }), '17:00–01:00');
  const r = rulesForm({ off_per_week: 1, no_off_days: ['Thu'], fair_day: 'YES', double: null });
  assert.equal(r.off_per_week, '1');
  assert.equal(r.double, '');
  assert.equal(r.cover_order, '');
  assert.deepEqual(r.no_off_days, ['Thu']);
  assert.equal(badWhole('', 0, 7), false);
  assert.equal(badWhole('8', 0, 7), true);
  assert.equal(badWhole('1.5', 0, 7), true);
  assert.equal(badWhole(' 3 ', 0, 7), false);
});

test('staff: the staffing facts files are sorted like the website does', () => {
  const { body, skipped } = sortFacts([
    { name: 'S001.json', data: { days_off: 'Fri' } },
    { name: 'Awamiyah.json', data: { ss_rank: 2 } },
    { name: 'rules.json', data: { off_per_week: 1 } },
    { name: 'more.json', data: { cover_order: 'A then B' } },
    { name: 'open_items.json', data: { open_items: ['Q1'], cover_order: 'only a question file' } },
    { name: 'added.json', data: { no: 'X9', n: 'New person' } },
    { name: 'schedule.json', data: { branches: [{ name: 'Safwa', two: true }, { name: 'Qudaih' }], open_items: ['Q2'] } },
    { name: 'list.json', data: [1, 2] },
  ]);
  assert.deepEqual(body.people, [{ staff_no: 'S001', data: { days_off: 'Fri' } }]);
  assert.deepEqual(body.places, [{ name: 'Awamiyah', data: { ss_rank: 2 } }]);
  assert.deepEqual(body.rules, { off_per_week: 1, cover_order: 'A then B' }); // a file with open_items carries questions only
  assert.deepEqual(body.extras, [{ no: 'X9', n: 'New person' }]);
  assert.deepEqual(body.patterns, [{ name: 'Safwa', two: true }]);
  assert.deepEqual(body.open_items, ['Q1', 'Q2']);
  assert.deepEqual(skipped, ['list.json']);
  const ev = { summary: { people_changed: 0, people_same: 3, added: 0, places_changed: 0, rules_changed: 0, people_rejected: 0, questions: 0 }, unknown_places: [] } as unknown as FactsImportCheck;
  assert.equal(factsReady(ev), false);
  assert.equal(factsReady({ ...ev, summary: { ...ev.summary, questions: 1 } }), true);
  assert.equal(factsReady({ ...ev, summary: { ...ev.summary, added: 1 }, unknown_places: [{ key: 'x', name: 'X' }] }), false);
});
