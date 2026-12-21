// Me: months, money, leave balances, request lines, payslip rows and picked files.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hasArabic, translate } from '../src/lib/i18n.ts';
import { balancePhrase, DOC_KIND, fileProblem, HR_ST, LETTER_KIND, monthName, nextMonth, payslipRows, prevMonth, requestWhat, sar, type Payslip } from '../src/lib/me-core.ts';

test('months in both languages and across the year end', () => {
  assert.equal(monthName('2026-12', 'en'), 'December 2026');
  assert.equal(monthName('2027-01', 'ar'), 'يناير 2027');
  assert.equal(prevMonth('2027-01'), '2026-12');
  assert.equal(nextMonth('2026-12'), '2027-01');
  assert.equal(prevMonth('2026-10'), '2026-09');
});

test('money from halalas like the website', () => {
  assert.equal(sar(123456789), '1,234,567.89');
  assert.equal(sar(5), '0.05');
  assert.equal(sar(-150000), '-1,500.00');
  assert.equal(sar(null), '—');
});

test('what a leave balance says', () => {
  const type = { id: 1, name: 'Annual leave' };
  assert.deepEqual(balancePhrase({ type, known: true, per: 'YEAR', balance: 21, available: 12.5, pending: 3 }), { phrase: '{n} available · {p} waiting', vars: { n: 12.5, p: 3 } });
  assert.deepEqual(balancePhrase({ type, known: true, limit: 30, available: 30 }), { phrase: '{n} of {l} left this service year', vars: { n: 30, l: 30 } });
  assert.deepEqual(balancePhrase({ type, known: true, max_days: 5, used_before: true }), { phrase: 'Up to {n} days · already taken', vars: { n: 5 } });
  assert.deepEqual(balancePhrase({ type, known: false, note: 'Ask HR' }), { phrase: 'Ask HR', vars: {} });
  assert.equal(translate('ar', '{n} available · {p} waiting', { n: 12.5, p: 3 }), '12.5 متاح · 3 بانتظار الموافقة');
});

test('one line for each kind of request', () => {
  assert.deepEqual(requestWhat({ kind: 'LEAVE', data: { type_name: 'Annual leave', start_date: '2027-01-03', end_date: '2027-01-07', days: 5 } }),
    { phrase: '{type} · {from} – {to} ({n})', vars: { type: 'Annual leave', from: '03/01/2027', to: '07/01/2027', n: 5 } });
  assert.equal(requestWhat({ kind: 'FIX', data: { day: '2026-12-20', in_time: '08:05' } }).phrase, '{day} in {in}');
  assert.deepEqual(requestWhat({ kind: 'ADVANCE', data: { amount_h: 300000, months: 3 } }).vars, { a: '3,000.00', m: 3 });
  assert.equal(requestWhat({ kind: 'LETTER', data: { kind: 'SALARY' } }).phrase, 'Salary certificate');
});

test('a payslip shows only lines with an amount', () => {
  const line = { basic_h: 400000, allowances_h: 100000, overtime_h: 0, additions_h: 0, gross_h: 500000, absence_h: 0, late_h: 2500, sick_h: 0, other_ded_h: 0, gosi_emp_h: 39000, advance_h: 0, net_h: 458500,
    detail: { paid_days: 30, overtime_min: 0, absent_days: 0, unpaid_days: 0, late_min: 45 } } as Payslip['line'];
  const r = payslipRows(line);
  assert.deepEqual(r.earn.map(([w]) => w), ['Basic', 'Allowances']);
  assert.deepEqual(r.ded.map(([w, h, v]) => [w, h, v]), [['Lateness ({n} min)', 2500, { n: 45 }], ['GOSI', 39000, undefined]]);
});

test('only PDF, JPEG or PNG up to 5 MB can be sent', () => {
  assert.equal(fileProblem('data:application/pdf;base64,JVBERi0='), null);
  assert.equal(fileProblem('data:image/gif;base64,R0lG'), 'Choose a PDF, JPEG or PNG file.');
  assert.equal(fileProblem(`data:image/jpeg;base64,${'A'.repeat(7_000_000)}`), 'The file is too large (at most 5 MB)');
});

test('every Me word has Arabic', () => {
  const words = [...Object.values(HR_ST).map(([w]) => w), ...Object.values(LETTER_KIND), ...Object.values(DOC_KIND), 'Choose a PDF, JPEG or PNG file.', 'The file is too large (at most 5 MB)'];
  assert.deepEqual(words.filter((w) => !hasArabic(w)), []);
});
