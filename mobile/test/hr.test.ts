import assert from 'node:assert/strict';
import { test } from 'node:test';
import { coord, custodyStart, deductions, firstOfMonth, nextMonths, payMonths, paySourceFields, SETTINGS_FORM, settingsBody, settingValues, hrFiles, hrPay, hrRoute, isHrM, personMatch, profileValues, requestTabs, workDays } from '../src/lib/hr-core.ts';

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
  assert.equal(hrRoute('#/hr/payroll', 'ADMIN'), null);
});

test('the pay screens open natively for HR, accounts and the CFO', () => {
  assert.deepEqual(hrRoute('#/hr/payroll', 'HR_MANAGER'), { pathname: '/hr/payroll' });
  assert.deepEqual(hrRoute('#/hr/payroll/4', 'CFO'), { pathname: '/hr/payrun/[id]', params: { id: '4' } });
  assert.deepEqual(hrRoute('#/hr/advances', 'ACCOUNTANT'), { pathname: '/hr/advances' });
  assert.deepEqual(hrRoute('#/hr/eosb', 'CFO'), { pathname: '/hr/eosb' });
  assert.deepEqual(hrRoute('#/hr/leave-setup', 'HR_MANAGER'), { pathname: '/hr/leave-setup' });
  assert.deepEqual(hrRoute('#/hr/reports', 'ADMIN'), { pathname: '/hr/reports' });
  assert.deepEqual(hrRoute('#/hr/settings', 'ACCOUNTANT'), { pathname: '/hr/settings' });
  assert.equal(hrRoute('#/hr/eosb', 'ADMIN'), null);
  assert.equal(hrRoute('#/hr/settings', 'BRANCH'), null);
});

test('payroll months back over the new year, pauses forward', () => {
  assert.deepEqual(payMonths('2027-02-10', 4), ['2027-02', '2027-01', '2026-12', '2026-11']);
  assert.deepEqual(nextMonths('2026-11-30'), ['2026-11', '2026-12', '2027-01']);
  assert.equal(deductions({ gross_h: 540000, net_h: 501250 }), 38750);
});

test('HR settings round trip: lists as text, yes/no back to true/false', () => {
  const v = settingValues({ grace_min: 10, doc_alert_days: [90, 60, 30], late_deduct: true, company_name: null });
  assert.deepEqual(v, { grace_min: '10', doc_alert_days: '90,60,30', late_deduct: 'true', company_name: '' });
  assert.equal(settingsBody({ ...v, late_deduct: 'false' }).late_deduct, false);
  // every key the website's form has, once
  const keys = SETTINGS_FORM.flatMap(([, f]) => f.map(([k]) => k));
  assert.equal(new Set(keys).size, keys.length);
  assert.equal(keys.length, 24);
});

test('cashier custody: link and the starting values of the sheet', () => {
  assert.deepEqual(hrRoute('#/hr/custody', 'ACCOUNTANT'), { pathname: '/hr/custody' });
  assert.deepEqual(hrRoute('#/hr/custody', 'ADMIN'), { pathname: '/hr/custody' });
  assert.equal(hrRoute('#/hr/custody', 'EMPLOYEE'), null);
  assert.deepEqual(custodyStart('RETURNED', 50000, '2026-12-23'), { amount: '500.00', day: '2026-12-23' });
  assert.deepEqual(custodyStart('GIVEN', 0, '2026-12-23', '2026-11-01'), { amount: '', day: '2026-11-01' });
  assert.deepEqual(custodyStart('GIVEN', 0, '2026-12-23', '2027-01-05'), { amount: '', day: '2026-12-23' }); // a start date still to come is not allowed
});

test('HR money names the bank account or petty cash box it was paid from', () => {
  const t = (p: string) => p, none = { banks: [], boxes: [] };
  const src = { banks: [{ id: 1, name: 'Main', last4: '1234' }], boxes: [{ id: 2, name: 'HQ' }, { id: 3, name: 'Factory' }] };
  assert.deepEqual(paySourceFields(none, ['BANK', 'CASH'], t), []); // nothing to choose, nothing asked
  const [bank] = paySourceFields(src, ['BANK'], t);
  assert.deepEqual([bank.name, bank.required, bank.value], ['bank_account_id', true, '1']); // the only account is already chosen
  const both = paySourceFields(src, ['BANK', 'CASH'], t);
  assert.deepEqual(both.map((f) => [f.name, f.required]), [['bank_account_id', false], ['box_id', false]]);
  assert.equal(paySourceFields(src, ['CASH'], t, true)[0].label, 'Petty cash box the cash goes back to');
  assert.equal(paySourceFields(src, ['CASH'], t)[0].value, undefined);
});
