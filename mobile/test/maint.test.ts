import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hasArabic } from '../src/lib/i18n.ts';
import { assetsFor, canSend, historyLine, JOB_TABS, jobsQuery, M_STATE, maintView, nextStep, SUP_TILES, techSections, type JobRow, type Meta } from '../src/lib/maint-core.ts';

const job = (id: number, status: JobRow['status']): JobRow => ({ id, number: `MT-${id}`, title: 'x', category: 'OTHER', category_label: 'Other', kind: 'REQUEST', status, priority: 'NORMAL',
  requested_at: '2026-12-21T08:00:00Z', due_date: null, location_type: 'BRANCH', location_name: 'Olaya' });

test('each role gets its own maintenance home', () => {
  assert.equal(maintView('TECHNICIAN'), 'tech');
  assert.equal(maintView('MAINT_SUPERVISOR'), 'sup');
  for (const r of ['BRANCH', 'WAREHOUSE_MANAGER', 'DRIVER']) assert.equal(maintView(r), 'requests');
});

test('the technician sees in progress, then to do, then done', () => {
  const s = techSections([job(1, 'ASSIGNED'), job(2, 'IN_PROGRESS'), job(3, 'DONE'), job(4, 'ASSIGNED')]);
  assert.deepEqual(s.map(([k, rows]) => [k, rows.map((j) => j.id)]), [['In progress', [2]], ['To do', [1, 4]], ['Done — waiting for the supervisor', [3]]]);
});

test('next step depends on who is looking', () => {
  assert.equal(nextStep({ status: 'OPEN', reject_reason: null }, true), 'Assign a technician or contractor.');
  assert.equal(nextStep({ status: 'OPEN', reject_reason: null }, false), 'Waiting for the maintenance supervisor.');
  assert.equal(nextStep({ status: 'DONE', reject_reason: null }, false), 'Work is done — the supervisor will check it.');
});

test('a driver must choose a vehicle and only sees vehicles', () => {
  const m: Meta = { categories: [], priorities: [], assets: [{ id: 1, name: 'Van', tag: 'A1', kind: 'VEHICLE' }, { id: 2, name: 'Oven', tag: null, kind: 'EQUIPMENT' }] };
  assert.deepEqual(assetsFor(m, 'DRIVER').map((a) => a.id), [1]);
  assert.equal(assetsFor(m, 'BRANCH').length, 2);
  const v = { category: 'VEHICLE', title: 'Flat tyre', asset_id: '' };
  assert.equal(canSend(v, 'DRIVER'), false);
  assert.equal(canSend({ ...v, asset_id: '1' }, 'DRIVER'), true);
  assert.equal(canSend({ ...v, title: '  ' }, 'BRANCH'), false);
  assert.equal(canSend({ ...v, location_type: 'BRANCH', branch_id: '' }, 'MAINT_SUPERVISOR'), false);
  assert.equal(canSend({ ...v, location_type: 'WAREHOUSE' }, 'MAINT_SUPERVISOR'), true);
});

test('list query and history lines', () => {
  assert.equal(jobsQuery({ status: 'OPEN,ASSIGNED', q: 'door light', overdue: '' }), '?status=OPEN%2CASSIGNED&q=door%20light');
  assert.equal(jobsQuery({}), '');
  assert.equal(historyLine('MT-7: assigned to Ali', 'MT-7'), 'assigned to Ali');
});

test('every maintenance word has Arabic', () => {
  const words = [...Object.values(M_STATE).map(([w]) => w), ...SUP_TILES.map(([, w]) => w), ...JOB_TABS.map(([, w]) => w),
    ...techSections([]).map(([w]) => w), 'Cars & vehicles', 'Plumbing', 'Low', 'High', 'Urgent', 'Normal'];
  assert.deepEqual(words.filter((w) => !hasArabic(w)), []);
});
