import assert from 'node:assert/strict';
import { test } from 'node:test';
import { alertWhy, change, comparePresets, groupName, icsOf, monthGrid, payRepRoute, type Alert, type Group } from '../src/lib/payrep-core.ts';

const t = (p: string, v?: Record<string, string | number>) => (v ? p.replace(/\{(\w+)\}/g, (_, k) => String(v[k])) : p);
const sar = (h: number) => (h / 100).toFixed(2);

test('a change shows the difference and the percent, more spent going up', () => {
  assert.deepEqual(change(15000, 10000, sar), { text: '+50.00 (+50%)', up: true });
  assert.deepEqual(change(5000, 10000, sar), { text: '−50.00 (−50%)', up: false });
  assert.deepEqual(change(5000, 0, sar), { text: '+50.00', up: true });
  assert.equal(change(100, 100, sar), null);
});

test('breakdown rows are named as on the website', () => {
  const g = (label: string | null, extra: Partial<Group> = {}) => ({ key: 'k', label, expense_h: 0, paid_h: 0, outstanding_h: 0, ...extra });
  assert.equal(groupName('category', g('Utilities', { label_ar: 'المرافق' }), t, 'ar', (m) => m, (d) => d), 'المرافق');
  assert.equal(groupName('cc', g(null), t, 'en', (m) => m, (d) => d), 'Not allocated');
  assert.equal(groupName('type', g('FIXED'), t, 'en', (m) => m, (d) => d), 'Fixed');
  assert.equal(groupName('month', g('2026-12'), t, 'en', (m) => `M${m}`, (d) => d), 'M2026-12');
  assert.equal(groupName('week', g('2026-12-19', { to: '2026-12-25' }), t, 'en', (m) => m, (d) => `D${d}`), 'D2026-12-19 – D2026-12-25');
});

test('an alert says why it is listed', () => {
  const a = { kind: 'NOT_SETTLED', days: 3, diff_h: 29900 } as Alert;
  assert.equal(alertWhy(a, t, sar), 'Due 3 day(s) ago. SAR 299.00 is still to pay.');
  assert.match(alertWhy({ kind: 'ABOVE_AVERAGE', amount_h: 20000, compare_h: 10000, periods: 4, pct: 100 } as Alert, t, sar), /SAR 200.00 against an average of SAR 100.00 over the last 4 invoiced period\(s\) — \+100%/);
});

test('ready-made periods to compare', () => {
  assert.deepEqual(comparePresets('2026-03-15')[0], ['This month and the month before', '2026-03-01', '2026-03-31', '2026-02-01', '2026-02-28']);
  assert.deepEqual(comparePresets('2026-01-10')[0].slice(3), ['2025-12-01', '2025-12-31']);
  assert.deepEqual(comparePresets('2026-03-15')[2].slice(3), ['2025-03-01', '2025-03-31']);
});

test('the month grid starts on the company’s first day of the week', () => {
  const g = monthGrid('2026-12', 6); // 1 Dec 2026 is a Tuesday; weeks start on Saturday
  assert.deepEqual(g[0], [null, null, null, '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04']);
  assert.equal(g.flat().filter(Boolean).length, 31);
  assert.ok(g.every((w) => w.length === 7));
});

test('the calendar file has one all-day event per payment', () => {
  const ics = icsOf([{ code: 'DUE-7', name: 'Electricity, Factory', payee: 'SEC', due_date: '2026-12-31', estimated: false, payable_h: 299025, outstanding_h: 299025 }], sar, new Date('2026-12-22T07:00:00Z'));
  assert.match(ics, /DTSTART;VALUE=DATE:20261231\r\nDTEND;VALUE=DATE:20270101/);
  assert.match(ics, /SUMMARY:Electricity\\, Factory — SAR 2990.25/);
  assert.ok(ics.endsWith('END:VCALENDAR\r\n'));
});

test('website report addresses open the native screens', () => {
  assert.deepEqual(payRepRoute('#/pay-reports?tab=monthly', 'CFO'), { pathname: '/pay/reports', params: { tab: 'monthly' } });
  assert.deepEqual(payRepRoute('#/pay-calendar', 'ACCOUNTANT'), { pathname: '/pay/calendar', params: {} });
  assert.equal(payRepRoute('#/pay-alerts', 'BRANCH'), null);
  assert.equal(payRepRoute('#/payables', 'CFO'), null);
});
