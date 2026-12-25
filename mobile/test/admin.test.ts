import assert from 'node:assert/strict';
import test from 'node:test';
import { adminRoute, canViewAs, categoriesFor, changedBoxes, itemBody, matches, sarField, settingsForm, settingsSave, userBody, userStatus } from '../src/lib/admin-core.ts';

test('administration: website links open the native screens for the administrator only', () => {
  assert.deepEqual(adminRoute('#/users', 'ADMIN'), { pathname: '/admin/users', params: {} });
  assert.deepEqual(adminRoute('#/branches', 'ADMIN'), { pathname: '/admin/branches', params: {} });
  assert.deepEqual(adminRoute('#/items?source=2', 'ADMIN'), { pathname: '/admin/items', params: { source: '2' } });
  assert.deepEqual(adminRoute('#/settings', 'ADMIN'), { pathname: '/admin/settings', params: {} });
  assert.equal(adminRoute('#/settings', 'ACCOUNTANT'), null); // their Settings is Company & Suppliers
  assert.equal(adminRoute('#/users', 'CFO'), null);
  assert.equal(adminRoute('#/teams', 'ADMIN'), null);
});

test('administration: users and items', () => {
  assert.deepEqual(userStatus({ active: 0, must_change_password: 1 }), ['Switched off', 'plain']);
  assert.deepEqual(userStatus({ active: 1, must_change_password: 1 }), ['Has not chosen a password', 'warn']);
  assert.deepEqual(userStatus({ active: 1, must_change_password: 0 }), ['Active', 'ok']);
  assert.ok(matches('ALI', 'Ali Hassan', 'ali'));
  assert.ok(!matches('zz', 'Ali', null));
  assert.ok(matches(' ', 'x'));
  assert.deepEqual(userBody({ name: ' Ali ', username: ' Ali.B ', role: 'BRANCH', branch_id: '3', warehouse_id: '1' }), { name: 'Ali', username: 'ali.b', role: 'BRANCH', branch_id: '3', warehouse_id: '' });
  assert.deepEqual(userBody({ name: 'M', username: 'm', role: 'WAREHOUSE_MANAGER', branch_id: '3', warehouse_id: '2' }).branch_id, '');
  assert.deepEqual(categoriesFor([{ category: 'Dry' }, { category: 'Frozen' }, { category: 'Dry' }]), ['Dry', 'Frozen']);
  const v = { item_code: ' w0091 ', item_name: 'Rice ', item_name_ar: '', category: 'Dry', new_category: ' Grains ', unit: 'bag', barcode: '', orderable: '1', active: '0' };
  assert.deepEqual(itemBody(v, true), { item_name: 'Rice', item_name_ar: '', category: 'Grains', unit: 'bag', barcode: '', orderable: '1', item_code: 'W0091' });
  const e = itemBody({ ...v, new_category: '' }, false);
  assert.equal(e.category, 'Dry'); assert.equal(e.active, '0'); assert.equal('item_code' in e, false);
});

test('administration: settings save one box at a time', () => {
  assert.equal(sarField(150000), '1500.00');
  assert.equal(sarField(null), '');
  const f = settingsForm({ cutoff_time: null, cutoff_days: 1 }, { approval_limit_h: 500000, lead_days: 2, cover_days: 7 }, { owner_approval_above_h: null },
    { horizon_days: 90, week_start: 0, reminders: { d7: true, d3: false, d1: true, d0: true, overdue: true } });
  assert.equal(f.cutoff_time, ''); assert.equal(f.approval_limit, '5000.00'); assert.equal(f.owner_approval_above, '');
  assert.deepEqual(changedBoxes(f, f), []);
  const g = { ...f, cutoff_time: '22:00', reminders: { ...f.reminders, d3: true } };
  assert.deepEqual(changedBoxes(f, g), ['cutoff', 'recurring']);
  assert.deepEqual(settingsSave('cutoff', g), { path: '/api/admin/settings', body: { cutoff_time: '22:00', cutoff_days: '1' } });
  assert.deepEqual(settingsSave('payments', { ...g, owner_approval_above: ' 2000 ' }), { path: '/api/admin/payments', body: { owner_approval_above: '2000' } });
  assert.deepEqual(settingsSave('recurring', g).body, { horizon_days: 90, week_start: 0, reminders: { d7: true, d3: true, d1: true, d0: true, overdue: true } });
});

test('administration: "View as" is offered for anybody who signs in, except an administrator or a menu screen', () => {
  assert.equal(canViewAs({ active: 1, role: 'BRANCH' }), true);
  assert.equal(canViewAs({ active: 1, role: 'CFO' }), true);
  assert.equal(canViewAs({ active: 0, role: 'BRANCH' }), false);
  assert.equal(canViewAs({ active: 1, role: 'ADMIN' }), false);
  assert.equal(canViewAs({ active: 1, role: 'SCREEN' }), false);
});
