'use strict';
// Permissions tree: tasks, sub-tasks and people as leaves; a task's feature opens its screens when its people sign in.
const test = require('node:test');
const assert = require('node:assert/strict');
const { openDb } = require('../src/db');
const PT = require('../src/permtree');
const { createServer } = require('../src/server');

const user = (db, email) => db.prepare('SELECT * FROM users WHERE email=?').get(email);

test('permissions tree: tasks, sub-tasks, people and the features they get', () => {
  const { db } = openDb(':memory:');
  const admin = user(db, 'admin'), acc = user(db, 'accounts'), mgr = user(db, 'warehouse');
  const buy = PT.addNode(db, admin, { name: 'TEST Purchasing', name_ar: 'المشتريات', feature: 'po_view' });
  const appr = PT.addNode(db, admin, { name: 'TEST Approvals', parent_id: buy.id, feature: 'po_approve' });
  const con = PT.addNode(db, admin, { name: 'TEST Contracts' });
  assert.throws(() => PT.addNode(db, admin, { name: 'test purchasing' }), /already there/);
  assert.throws(() => PT.addNode(db, admin, { name: 'X', feature: 'everything' }), /feature/);
  assert.throws(() => PT.addNode(db, admin, { name: '' }), /required/);

  PT.setMembers(db, admin, appr.id, { user_ids: [acc.id] });
  PT.setMembers(db, admin, con.id, { user_ids: [mgr.id, acc.id] });
  // a leaf under a sub-task gets the sub-task's feature and the one of the task above it
  assert.deepEqual(PT.userFeatures(db, acc.id).map((f) => f.key), ['po_approve', 'po_view']);
  assert.deepEqual(PT.userFeatures(db, mgr.id), [], 'a task without a feature gives nothing');

  // switching off the task above takes both away; switching on again gives them back
  PT.updateNode(db, admin, buy.id, { active: 0 });
  assert.deepEqual(PT.userFeatures(db, acc.id), []);
  PT.updateNode(db, admin, buy.id, { active: 1 });
  assert.equal(PT.userFeatures(db, acc.id).length, 2);

  // no loops: a task cannot move under its own sub-task
  assert.throws(() => PT.updateNode(db, admin, buy.id, { parent_id: appr.id }), /under itself/);
  PT.updateNode(db, admin, appr.id, { parent_id: '' });
  assert.deepEqual(PT.userFeatures(db, acc.id).map((f) => f.key), ['po_approve'], 'moved to the top: only its own feature');

  // taking a person off
  const r = PT.setMembers(db, admin, appr.id, { user_ids: [] });
  assert.deepEqual(r, { added: 0, removed: 1 });
  assert.deepEqual(PT.userFeatures(db, acc.id), []);

  const t = PT.tree(db);
  assert.equal(t.nodes.length, 3);
  assert.equal(t.members.length, 2);
  assert.ok(t.features.some((f) => f.key === 'customers' && f.ar));
  assert.ok(db.prepare("SELECT COUNT(*) n FROM audit_log WHERE action LIKE 'PERM_%'").get().n >= 5, 'every change is in the change log');
});

test('permissions tree: a feature opens its routes for its people, and never more than its role has', async () => {
  const { server, db } = createServer({ dbFile: ':memory:' });
  await new Promise((r) => server.listen(0, r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const json = { 'Content-Type': 'application/json' };
  const login = async (email) => (await (await fetch(base + '/api/app/login', { method: 'POST', headers: json, body: JSON.stringify({ email, password: '1234' }) })).json()).token;
  const call = (token, method, p, body) => fetch(base + p, { method, headers: { ...json, Authorization: `Bearer ${token}` }, body: body ? JSON.stringify(body) : undefined });
  try {
    let drv = await login('driver1');
    const adm = await login('admin');
    const driver = user(db, 'driver1');
    assert.equal((await call(drv, 'GET', '/api/po')).status, 403);
    assert.equal((await call(drv, 'GET', '/api/crm/campaigns')).status, 403);

    // only the administrator builds the tree
    assert.equal((await call(drv, 'GET', '/api/admin/permissions')).status, 403);
    const node = await (await call(adm, 'POST', '/api/admin/permissions/nodes', { name: 'TEST Purchasing', feature: 'po_view' })).json();
    assert.equal((await call(adm, 'PUT', `/api/admin/permissions/nodes/${node.id}/members`, { user_ids: [driver.id] })).status, 200);

    assert.equal((await call(drv, 'GET', '/api/me')).status, 401, 'their first feature that needs the code signs them out');
    drv = await login('driver1');
    const me = await (await call(drv, 'GET', '/api/me')).json();
    assert.deepEqual(me.features, [{ key: 'po_view', as: 'ACCOUNTANT' }]);
    assert.equal(me.role, 'DRIVER', 'their own role is unchanged');
    assert.equal((await call(drv, 'GET', '/api/po')).status, 200, 'the feature opens the purchase orders');
    assert.equal((await call(drv, 'GET', '/api/driver/route')).status, 200, 'their own screens still work');
    assert.equal((await call(drv, 'POST', '/api/po/1/approve', {})).status, 403, 'viewing does not include approving');
    assert.equal((await call(drv, 'GET', '/api/crm/campaigns')).status, 403, 'other features stay closed');
    assert.equal((await call(drv, 'GET', '/api/admin/users')).status, 403);

    // the customers feature acts as marketing: never the administrator-only routes of the same area
    await call(adm, 'PUT', `/api/admin/permissions/nodes/${node.id}`, { feature: 'customers' });
    assert.equal((await call(drv, 'GET', '/api/crm/campaigns')).status, 200);
    assert.equal((await call(drv, 'PUT', '/api/crm/shared', {})).status, 403, 'administrator-only even inside the customers area');
    assert.equal((await call(drv, 'GET', '/api/instagram')).status, 403, 'Instagram is its own feature');

    // a second task: an accountant-free login gets HR as the HR manager would
    const hr = await (await call(adm, 'POST', '/api/admin/permissions/nodes', { name: 'TEST Recruitment', feature: 'hr' })).json();
    await call(adm, 'PUT', `/api/admin/permissions/nodes/${hr.id}/members`, { user_ids: [driver.id] });
    drv = await login('driver1');
    assert.equal((await call(drv, 'GET', '/api/hr/people')).status, 200, 'HR opens');
    assert.equal((await call(drv, 'GET', '/api/crm/campaigns')).status, 200, 'and customers still open');
    await call(adm, 'PUT', `/api/admin/permissions/nodes/${hr.id}`, { active: 0 });
    assert.equal((await call(drv, 'GET', '/api/po')).status, 403, 'the old feature is gone');

    // a route open to both the person's own role and a feature's: the open screen says which one it is shown as
    await call(adm, 'PUT', `/api/admin/permissions/nodes/${hr.id}`, { active: 1, feature: 'maintenance' });
    const meta = async (as) => (await (await fetch(base + '/api/maint/meta', { headers: { Authorization: `Bearer ${drv}`, ...(as ? { 'X-Acts-As': as } : {}) } })).json());
    assert.ok((await meta('MAINT_SUPERVISOR')).technicians, 'on the maintenance screens: as the supervisor');
    assert.ok(!(await meta('DRIVER')).technicians, 'on their own screens: as themselves');
    assert.ok(!(await meta()).technicians);
    assert.equal((await fetch(base + '/api/admin/users', { headers: { Authorization: `Bearer ${drv}`, 'X-Acts-As': 'ADMIN' } })).status, 403, 'it never gives a role the person does not hold');
    assert.ok(!(await meta('CFO')).technicians, 'nor one their features do not have');
    await call(adm, 'PUT', `/api/admin/permissions/nodes/${hr.id}`, { active: 0 });

    // switched off: nothing
    await call(adm, 'PUT', `/api/admin/permissions/nodes/${node.id}`, { active: 0 });
    assert.equal((await call(drv, 'GET', '/api/instagram')).status, 403);
    assert.deepEqual((await (await call(drv, 'GET', '/api/me')).json()).features, []);
  } finally { server.close(); }
});

test('permissions tree: every head-office area is on the tree; giving away access itself never is', () => {
  const { routes } = require('../src/server');
  const opened = (r) => r.roles && Object.values(PT.FEATURES).some((f) => r.roles.includes(f.as) && PT.covers(f, r.method, r.pattern));
  for (const r of routes) {
    if (/^\/api\/(admin\/(users|permissions)|teams|whatsapp|me\/authenticator|sma\/(staff|settings|payment|messaging|pos)(\/|$)|ai$|view-as)/.test(r.pattern)) assert.ok(!opened(r), `${r.method} ${r.pattern} must stay administrator-only`);
  }
  const { gmMay } = require('../src/server').internal;
  assert.ok(!gmMay(routes.find((r) => r.pattern === '/api/admin/permissions')), 'the General Manager, who only looks, does not see it');
  // features act only as head-office roles, never as a place (branch, warehouse, driver, technician, employee)
  for (const f of Object.values(PT.FEATURES)) assert.ok(!['BRANCH', 'WAREHOUSE_MANAGER', 'DRIVER', 'TECHNICIAN', 'EMPLOYEE'].includes(f.as), f.en);
  // each area of the ERP is reachable through some feature
  for (const area of ['gr', 'menu-screens', 'quotes', 'gl', 'finance', 'petty', 'vat', 'bank', 'recurring', 'due-payments', 'pay', 'lazywait', 'cash', 'pos', 'si', 'crm', 'instagram', 'marketing', 'hr', 'staff', 'schedules', 'maint', 'sma', 'po', 'dashboard', 'scorecard', 'stamps', 'social', 'complaints', 'ratings',
    'price-check', 'company-sales', 'direct-sales', 'selling-prices', 'menu-recipes', 'branch-invoices', 'claims', 'money-received', 'card-machines', 'app-payments', 'locate', 'report-mail',
    'till-watch', 'fix-first', 'checklists', 'calls', 'callers', 'phone-orders', 'ai/brief', 'ai/ask', 'supplier-scores']) {
    assert.ok(routes.some((r) => r.pattern.startsWith(`/api/${area}`) && opened(r)), `${area} is on the tree`);
  }
});

test('nobody approves, posts or pays what they raised themselves', () => {
  const { db } = openDb(':memory:');
  const S = require('../src/services');
  const P = require('../src/purchasing');
  const mgr = user(db, 'warehouse');
  assert.throws(() => S.notOwn(mgr, mgr.id), /someone else/);
  assert.doesNotThrow(() => S.notOwn(mgr, null, mgr.id + 1));
  // a purchase order above the limit, raised by the manager: the same person acting as the administrator cannot approve it
  const FF = db.prepare("SELECT id FROM items WHERE item_code='W0001'").get().id;
  const big = P.savePO(db, mgr, { supplier_name: 'ABC Food', place: true, lines: [{ item_id: FF, quantity: 200, unit_price: '52' }] });
  assert.equal(big.status, 'PENDING_APPROVAL');
  assert.throws(() => P.approvePO(db, { ...mgr, role: 'ADMIN' }, big.id), /someone else/);
  assert.equal(P.approvePO(db, user(db, 'admin'), big.id).status, 'APPROVED');
});
