import assert from 'node:assert/strict';
import test from 'node:test';
import { checkWhy, factsBody, factsForm, listOf, sameForm, staffRoute, staffRows, toggle, utf8, type Facts } from '../src/lib/staff-core.ts';

test('staff: website links open the native screens for the administrator only', () => {
  assert.deepEqual(staffRoute('#/staff?status=left', 'ADMIN'), { pathname: '/staff', params: { status: 'left' } });
  assert.deepEqual(staffRoute('#/staff/12', 'ADMIN'), { pathname: '/staff/[id]', params: { id: '12' } });
  assert.deepEqual(staffRoute('#/staff/12/edit', 'ADMIN'), { pathname: '/staff/edit', params: { id: '12' } });
  assert.deepEqual(staffRoute('#/staff/12/facts', 'ADMIN'), { pathname: '/staff/facts', params: { id: '12' } });
  assert.deepEqual(staffRoute('#/staff/new', 'ADMIN'), { pathname: '/staff/edit', params: {} });
  assert.equal(staffRoute('#/staff/check', 'ADMIN')?.pathname, '/staff/check');
  assert.equal(staffRoute('#/staff/import', 'ADMIN')?.pathname, '/staff/import');
  assert.equal(staffRoute('#/staff/imports', 'ADMIN')?.pathname, '/staff/imports');
  assert.equal(staffRoute('#/staff/places', 'ADMIN'), null); // its own step
  assert.equal(staffRoute('#/staff', 'HR_MANAGER'), null);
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
