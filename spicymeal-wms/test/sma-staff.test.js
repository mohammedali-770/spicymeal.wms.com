'use strict';
// The app's staff accounts managed from the ERP through the app's ERP account. A fake app; no network, data made up.
const test = require('node:test');
const assert = require('node:assert/strict');
const { openDb } = require('../src/db');
const St = require('../src/smastaff');
const { id } = require('./smafake');

const ENV = { SMA_ERP_EMAIL: 'erp@app.test' };
function setup() {
  const { db } = openDb(':memory:');
  const calls = [];
  const office = [{ id: id(1), full_name: 'ERP', email: 'ERP@app.test', role: 'admin', mfa_confirmed: true, verified_factors: 1 },
    { id: id(2), full_name: 'Huda', email: 'huda@app.test', role: 'accountant', mfa_confirmed: false, verified_factors: 1 }];
  const s = {
    rpc: async (name, args) => { calls.push([name, args]); if (name === 'admin_list_staff') return office; if (name === 'admin_list_role_change_audit') return []; if (name === 'admin_search_role_candidates') return [{ id: id(3), full_name: 'Sara', role: 'customer' }, office[0]]; return { ok: true, changed: true }; },
    fn: async (name, body) => { calls.push([name, body]); if (body.action === 'list') return { accounts: [{ id: id(4), fullName: 'Olaya till', email: 'olaya@app.test', role: 'branch_staff', branchId: id(5) }, { id: id(9), fullName: 'Call 1', email: 'cc@app.test', role: 'call_center', branchId: null }] }; if (body.action === 'create') return { id: id(6) }; return { ok: true }; },
  };
  const c = { select: async () => [{ id: id(5), name_en: 'Olaya', name_ar: 'العليا' }] };
  return { db, admin: db.prepare("SELECT * FROM users WHERE email='admin'").get(), s, c, calls };
}
const audit = (db) => db.prepare("SELECT action, details FROM audit_log WHERE entity='sma' ORDER BY id").all();

test('staff: the overview marks the ERP account and maps branch accounts', async () => {
  const { s, c } = setup();
  const o = await St.overview(s, c, ENV);
  assert.deepEqual(o.office.map((p) => p.erp), [true, false]);
  assert.deepEqual(o.ops[0], { id: id(4), full_name: 'Olaya till', email: 'olaya@app.test', role: 'branch_staff', branch_id: id(5) });
  assert.equal(o.ops.length, 1, 'call-centre accounts are not listed');
  assert.equal(o.min_password, 12);
  const found = await St.search('Sa', s, ENV);
  assert.deepEqual(found.map((p) => p.erp), [false, true]);
  await assert.rejects(St.search('S', s, ENV), (e) => e.status === 400);
});

test('staff: a role change needs a reason, and never touches the ERP account itself', async () => {
  const { db, admin, s, calls } = setup();
  await assert.rejects(St.setRole(db, admin, id(3), { role: 'admin', reason: 'x' }, s, ENV), (e) => e.status === 400 && /reason/.test(e.message));
  await assert.rejects(St.setRole(db, admin, id(3), { role: 'branch_staff', reason: 'New manager' }, s, ENV), (e) => e.status === 400);
  await assert.rejects(St.setRole(db, admin, id(1), { role: 'customer', reason: 'Tidy up' }, s, ENV), (e) => e.status === 409 && /ERP account/.test(e.message));
  await St.setRole(db, admin, id(3), { role: 'accountant', reason: 'New accountant' }, s, ENV);
  assert.deepEqual(calls.at(-1), ['admin_set_user_role', { p_user_id: id(3), p_role: 'accountant', p_reason: 'New accountant' }]);
  await St.confirmAuthenticator(db, admin, id(2), { reason: 'Checked by phone' }, s);
  assert.deepEqual(calls.at(-1), ['admin_pin_staff_factor', { p_user_id: id(2), p_reason: 'Checked by phone' }]);
  assert.deepEqual(audit(db).map((a) => a.action), ['sma.staff_role', 'sma.staff_mfa_confirm']);
});

test('staff: branch accounts (no call-centre accounts) go through the app\'s own function; passwords are never logged', async () => {
  const { db, admin, s, calls } = setup();
  const pw = 'Correct-Horse-9';
  await assert.rejects(St.createOps(db, admin, { email: 'x', role: 'branch_staff', branch_id: id(5), password: pw }, s), (e) => e.status === 400 && /email/.test(e.message));
  await assert.rejects(St.createOps(db, admin, { email: 'a@b.co', role: 'branch_staff', password: pw }, s), (e) => e.status === 400 && /branch/.test(e.message));
  await assert.rejects(St.createOps(db, admin, { email: 'a@b.co', role: 'branch_staff', branch_id: id(5), password: 'short' }, s), (e) => e.status === 400 && /12/.test(e.message));
  await assert.rejects(St.createOps(db, admin, { email: 'a@b.co', role: 'admin', password: pw }, s), (e) => e.status === 400);
  await assert.rejects(St.createOps(db, admin, { email: 'a@b.co', role: 'call_center', password: pw }, s), (e) => e.status === 400 && /branch accounts/.test(e.message));
  const out = await St.createOps(db, admin, { email: ' New@B.co ', full_name: 'Olaya 2', branch_id: id(5), password: pw }, s);
  assert.deepEqual(out, { id: id(6), email: 'new@b.co', role: 'branch_staff', branch_id: id(5) });
  assert.equal(calls.at(-1)[1].role, 'branch_staff', 'only branch accounts are made from the ERP');
  await St.resetPassword(db, admin, id(4), { password: pw }, s);
  assert.deepEqual(calls.at(-1), ['staff-accounts', { action: 'reset_password', userId: id(4), password: pw }]);
  await St.deleteOps(db, admin, id(4), s);
  assert.deepEqual(calls.at(-1), ['staff-accounts', { action: 'delete', userId: id(4) }]);
  assert.ok(!audit(db).some((a) => a.details.includes(pw)), 'no password in the ERP log');
});
