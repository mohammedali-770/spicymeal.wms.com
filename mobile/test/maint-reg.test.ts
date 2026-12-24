import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  assetCounts, assetMatch, canReport, every, fullAssetPage, labelsHtml, maintRoute, mmss, openReports, places, placeWord, registerRows, scheduleValues, shareOfCost, withActive, type Asset, type Register,
  type ScanView,
} from '../src/lib/maint-reg-core.ts';
import { canSend } from '../src/lib/maint-core.ts';

const asset = (x: Partial<Asset>): Asset => ({
  id: 1, code: 'EQ-0001', name: 'Fryer 2', kind: 'EQUIPMENT', category: 'KITCHEN', type_label: 'Kitchen', brand: 'Pitco', model: 'SG14', tag: 'SN-77',
  location_type: 'BRANCH', branch_id: 3, branch_name: 'Jish', place: 'Jish', driver_id: null, driver_name: null, status: 'IN_SERVICE', purchase_date: null,
  supplier_id: null, supplier_name: null, warranty_until: null, warranty_state: null, notes: null, jobs: 0, open_jobs: 0, cost_h: 0, ...x,
});

test('repeats: "Every month", "Every 3 months"', () => {
  assert.deepEqual(every({ every_n: 1, every_unit: 'MONTH' }), ['Every month', { n: 1 }]);
  assert.deepEqual(every({ every_n: 3, every_unit: 'MONTH' }), ['Every {n} months', { n: 3 }]);
  assert.deepEqual(every({ every_n: 2, every_unit: 'WEEK' }), ['Every {n} weeks', { n: 2 }]);
  assert.deepEqual(every({ every_n: 1, every_unit: 'DAY' }), ['Every day', { n: 1 }]);
});

test('the register filters, as on the website', () => {
  const van = asset({ id: 2, code: 'VH-0001', name: 'Van 1', kind: 'VEHICLE', category: null, tag: 'ABC 123', location_type: 'WAREHOUSE', branch_id: null, place: 'Warehouse', warranty_state: 'ENDING' });
  const old = asset({ id: 3, status: 'RETIRED', warranty_state: 'ENDING' });
  const down = asset({ id: 4, status: 'OUT_OF_ORDER' });
  const all = [asset({}), van, old, down];
  const f = { q: '', type: '', place: '', status: 'LIVE' };
  assert.deepEqual(all.filter((a) => assetMatch(a, f)).map((a) => a.id), [1, 2, 4]);
  assert.deepEqual(all.filter((a) => assetMatch(a, { ...f, status: '' })).map((a) => a.id), [1, 2, 3, 4]);
  assert.deepEqual(all.filter((a) => assetMatch(a, { ...f, status: 'WARRANTY' })).map((a) => a.id), [2]);
  assert.deepEqual(all.filter((a) => assetMatch(a, { ...f, q: 'abc' })).map((a) => a.id), [2]);
  assert.deepEqual(all.filter((a) => assetMatch(a, { ...f, type: 'VEHICLE' })).map((a) => a.id), [2]);
  assert.deepEqual(all.filter((a) => assetMatch(a, { ...f, type: 'KITCHEN', place: 'BRANCH:3' })).map((a) => a.id), [1, 4]);
  assert.deepEqual(places(all), [['BRANCH:3', 'Jish'], ['WAREHOUSE:', 'Warehouse']]);
  assert.deepEqual(assetCounts(all), { working: 2, down: 1, repair: 0, ending: 1 });
});

test('where it is kept: a branch name is data, the rest are words', () => {
  assert.deepEqual(placeWord('BRANCH', 'Jish'), { data: 'Jish' });
  assert.deepEqual(placeWord('COMPANY', null), { phrase: 'Company / head office' });
  assert.deepEqual(placeWord(null, null), {});
});

test('the Asset Register tabs and the share of cost', () => {
  const books = { count: 1, codes: ['FA-1'], cost_h: 1000, accumulated_h: 100, book_value_h: 900, monthly_h: 10 };
  const r = { totals: {} as Register['totals'], books_only: [],
    assets: [{ ...asset({ id: 1 }), books, books_flag: null }, { ...asset({ id: 2 }), books, books_flag: 'NOT_IN_BOOKS' }, { ...asset({ id: 3, status: 'RETIRED' }), books, books_flag: 'RETIRED_STILL_IN_BOOKS' }] } as Register;
  assert.deepEqual(registerRows(r, '').map((a) => a.id), [1, 2]);
  assert.deepEqual(registerRows(r, 'gaps').map((a) => a.id), [2, 3]);
  assert.deepEqual(registerRows(r, 'retired').map((a) => a.id), [3]);
  assert.equal(shareOfCost(250, 1000), 25);
  assert.equal(shareOfCost(250, 0), null);
});

test('schedule form: website defaults, and the status sent as true / false', () => {
  const v = scheduleValues(null, '2026-12-22');
  assert.equal(v.every_n, '3'); assert.equal(v.every_unit, 'MONTH'); assert.equal(v.next_due, '2026-12-22'); assert.equal(v.lead_days, '7');
  assert.equal('active' in v, false);
  assert.deepEqual(withActive({ title: 'x', active: '' }, true), { title: 'x', active: false });
  assert.deepEqual(withActive({ title: 'x', active: '1' }, true), { title: 'x', active: true });
  assert.deepEqual(withActive({ title: 'x' }, false), { title: 'x' });
});

test('website links open the native screens for the right roles', () => {
  assert.deepEqual(maintRoute('#/assets/12', 'BRANCH'), { pathname: '/maint/asset/[id]', params: { id: '12' } });
  assert.deepEqual(maintRoute('#/maintenance/5', 'CFO'), { pathname: '/maint/[id]', params: { id: '5' } });
  assert.deepEqual(maintRoute('#/documents?status=EXPIRED', 'MAINT_SUPERVISOR'), { pathname: '/maint/documents', params: { status: 'EXPIRED' } });
  assert.deepEqual(maintRoute('#/maintenance?show=equipment', 'BRANCH'), { pathname: '/maint', params: { show: 'equipment' } });
  assert.deepEqual(maintRoute('#/maint-bills', 'ACCOUNTANT'), { pathname: '/maint/bills', params: {} });
  assert.deepEqual(maintRoute('#/asset-register?show=gaps', 'ADMIN'), { pathname: '/maint/register', params: { show: 'gaps' } });
  assert.equal(maintRoute('#/technicians', 'BRANCH'), null);
  assert.equal(maintRoute('#/maint-bills', 'CFO'), null);
  assert.equal(maintRoute('#/fixed-assets/3', 'ADMIN'), null);
});

test('QR label sheet escapes names', () => {
  const h = labelsHtml([{ id: 1, code: 'EQ-1', name: 'Fryer <2>', tag: null, place: 'Jish', url: 'x', qr: 'data:image/svg+xml;base64,AA' }], 'Maintenance');
  assert.match(h, /Fryer &lt;2&gt;/);
  assert.match(h, /src="data:image\/svg\+xml;base64,AA"/);
});

test('a scanned label: the full page for maintenance, accounts and the administrator, a report form for everyone else', () => {
  for (const r of ['MAINT_SUPERVISOR', 'TECHNICIAN', 'ACCOUNTANT', 'CFO', 'ADMIN']) assert.equal(fullAssetPage(r), true, r);
  for (const r of ['BRANCH', 'WAREHOUSE_MANAGER', 'DRIVER', 'EMPLOYEE', 'HR_MANAGER', 'CASH_COLLECTOR', 'MARKETING', 'GR_OFFICER', undefined]) assert.equal(fullAssetPage(r), false, String(r));
  // an employee's notification about their report opens the same screen, which shows them the simple page
  assert.deepEqual(maintRoute('#/assets/12', 'EMPLOYEE'), { pathname: '/maint/asset/[id]', params: { id: '12' } });
  const v = { requests: [{ status: 'OPEN' }, { status: 'IN_PROGRESS' }, { status: 'CLOSED' }, { status: 'REJECTED' }] } as unknown as ScanView;
  assert.deepEqual(openReports(v).map((r) => r.status), ['OPEN', 'IN_PROGRESS']);
});

test('a voice note can stand in for the typed problem', () => {
  assert.equal(canReport('  ', false), false);
  assert.equal(canReport('', true), true);
  assert.equal(canReport('Not cooling', false), true);
  const v = { category: 'HARDWARE', title: '', asset_id: '' };
  assert.equal(canSend(v, 'BRANCH'), false);
  assert.equal(canSend(v, 'BRANCH', true), true);
  assert.equal(canSend({ ...v, category: '' }, 'BRANCH', true), false, 'the kind of problem is still needed on the request form');
  assert.deepEqual([0, 9, 75, 120].map(mmss), ['0:00', '0:09', '1:15', '2:00']);
});
