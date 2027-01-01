import assert from 'node:assert/strict';
import test from 'node:test';
import { featureName, featureWarnings, nodeBody, parentChoices, permRoute, treeRows, whoGetsWhat, type PermTreePage } from '../src/lib/perm-core.ts';
import { nativeRoute } from '../src/lib/route-core.ts';

const node = (id: number, parent_id: number | null, feature: string | null, active = 1) => ({ id, parent_id, name: `T${id}`, name_ar: null, feature, active, sort_order: id });
const member = (node_id: number, user_id: number, name: string) => ({ node_id, user_id, name, username: name.toLowerCase(), role: 'DRIVER', active: 1 });
const d: PermTreePage = {
  nodes: [node(1, null, 'po_view'), node(2, null, 'hr', 0), node(3, 1, 'customers'), node(4, 3, null), node(5, 2, 'customers')],
  members: [member(4, 9, 'Saud'), member(1, 7, 'Ali'), member(5, 7, 'Ali')], people: [],
  features: [{ key: 'po_view', en: 'Orders', ar: 'الأوامر', as: 'ACCOUNTANT', admin_level: true, warning: null }, { key: 'hr', en: 'HR', ar: 'الموارد', as: 'HR_MANAGER', admin_level: true, warning: 'Opens salaries' },
    { key: 'customers', en: 'Customers', ar: 'العملاء', as: 'MARKETING', admin_level: false, warning: null }],
};

test('the permissions tree opens natively for the administrator only', () => {
  assert.deepEqual(permRoute('#/permissions', 'ADMIN'), { pathname: '/admin/permissions', params: {} });
  assert.equal(permRoute('#/permissions', 'CFO'), null);
  assert.deepEqual(nativeRoute('#/permissions', 'ADMIN'), { pathname: '/admin/permissions', params: {} });
});

test('the tree from the top down; a switched-off task dims what is under it', () => {
  assert.deepEqual(treeRows(d).map((r) => [r.node.id, r.depth, r.off]), [[1, 0, false], [3, 1, false], [4, 2, false], [2, 0, true], [5, 1, true]]);
  assert.deepEqual(parentChoices(d, 1).map((n) => n.id), [2, 5], 'a task never goes under itself or its own sub-tasks');
  assert.equal(parentChoices(d, null).length, 5);
});

test('people get the features of their task and of every task above it, and nothing from a switched-off one', () => {
  assert.deepEqual(whoGetsWhat(d).map((p) => [p.name, p.features]), [['Ali', ['po_view']], ['Saud', ['customers', 'po_view']]]);
});

test('warnings, names and the form', () => {
  assert.deepEqual(featureWarnings(d, 'hr'), ['Their login needs the authenticator code.', 'Opens salaries']);
  assert.deepEqual(featureWarnings(d, 'customers'), []);
  assert.equal(featureName(d, 'hr', 'ar'), 'الموارد');
  assert.deepEqual(nodeBody({ name: ' A ', feature: 'hr' }, true), { name: 'A', name_ar: '', feature: 'hr', parent_id: '' });
  assert.equal(nodeBody({ name: 'A', active: '0' }, false).active, '0');
});
