import assert from 'node:assert/strict';
import { test } from 'node:test';
import { coord, firstOfMonth, hrFiles, hrPay, hrRoute, isHrM, personMatch, profileValues, requestTabs, workDays } from '../src/lib/hr-core.ts';

test('who sees what in HR, as on the website', () => {
  assert.equal(isHrM('HR_MANAGER'), true);
  assert.equal(isHrM('CFO'), false);
  assert.deepEqual(['HR_MANAGER', 'ACCOUNTANT', 'CFO', 'ADMIN', 'BRANCH'].map(hrPay), [true, true, true, false, false]);
  assert.deepEqual(['HR_MANAGER', 'ACCOUNTANT', 'CFO', 'ADMIN', 'BRANCH'].map(hrFiles), [true, true, true, true, false]);
});

test('request tabs follow the person: team, own and all', () => {
  assert.deepEqual(requestTabs({ role: 'BRANCH' }).map(([v]) => v), ['']);
  assert.deepEqual(requestTabs({ role: 'BRANCH', team_size: 4, staff_id: 9 }).map(([v]) => v), ['', 'team', 'mine']);
  assert.deepEqual(requestTabs({ role: 'HR_MANAGER', staff_id: 2 }).map(([v]) => v), ['', 'mine', 'all']);
  assert.deepEqual(requestTabs({ role: 'CFO' }).map(([v]) => v), ['', 'all']);
});

test('the employee search: number, name or English name', () => {
  const p = { staff_no: 'E104', name: 'محمد علي', name_en: 'Mohammed Ali' };
  assert.equal(personMatch(p, ''), true);
  assert.equal(personMatch(p, 'e10'), true);
  assert.equal(personMatch(p, 'mohammed'), true);
  assert.equal(personMatch(p, 'علي'), true);
  assert.equal(personMatch(p, 'Ahmed'), false);
});

test('the edit form starts from the file, with yes/no as 1/0', () => {
  const v = profileValues({ name_ar: 'سالم', saudi: 1, geo_free: 0, manager_staff_id: 12, work_days: '0,1,2' });
  assert.equal(v.name_ar, 'سالم');
  assert.equal(v.saudi, '1');
  assert.equal(v.geo_free, '0');
  assert.equal(v.manager_staff_id, '12');
  assert.equal(v.iban, '');
  assert.equal(profileValues(null).saudi, '0');
});

test('working days and the first of the month', () => {
  assert.deepEqual(workDays('0,1,2,3,4,6'), ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Sat']);
  assert.deepEqual(workDays(null), []);
  assert.equal(firstOfMonth('2026-12-22'), '2026-12-01');
});

test('a typed latitude or longitude', () => {
  assert.equal(coord('24.7136', 90), 24.7136);
  assert.equal(coord('46,6753', 180), 46.6753);
  assert.equal(coord('', 90), null);
  assert.equal(coord('abc', 90), null);
  assert.equal(coord('95', 90), null);
});

test("the website's HR addresses open the native screens", () => {
  assert.deepEqual(hrRoute('#/hr/attendance/7?month=2026-11', 'HR_MANAGER'), { pathname: '/me/attendance', params: { month: '2026-11', staff: '7' } });
  assert.deepEqual(hrRoute('#/hr/people/7', 'ADMIN'), { pathname: '/hr/person/[id]', params: { id: '7' } });
  assert.deepEqual(hrRoute('#/hr/requests/31', 'BRANCH'), { pathname: '/me/request/[id]', params: { id: '31' } });
  assert.deepEqual(hrRoute('#/hr/payslip?run=4&staff=7', 'CFO'), { pathname: '/me/payslips', params: { run: '4', staff: '7' } });
  assert.deepEqual(hrRoute('#/me/leave?staff=7', 'HR_MANAGER'), { pathname: '/me/leave', params: { staff: '7' } });
  assert.deepEqual(hrRoute('#/hr', 'CFO'), { pathname: '/office', params: { view: 'hr' } });
  assert.deepEqual(hrRoute('#/hr/board', 'BRANCH'), { pathname: '/hr/board', params: {} });
  assert.deepEqual(hrRoute('#/hr/documents?days=90', 'ACCOUNTANT'), { pathname: '/hr/documents', params: { days: '90' } });
  // limited screens stay closed to other roles; pay screens are not native yet
  assert.equal(hrRoute('#/hr/phones', 'ADMIN'), null);
  assert.equal(hrRoute('#/hr/sites', 'ADMIN')?.pathname, '/hr/sites');
  assert.equal(hrRoute('#/hr/attendance', 'BRANCH'), null);
  assert.equal(hrRoute('#/hr/payroll', 'HR_MANAGER'), null);
});
