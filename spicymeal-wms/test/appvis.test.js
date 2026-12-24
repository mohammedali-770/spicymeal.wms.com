'use strict';
// Administration → Applications: the administrator hides an application from everyone else.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createServer } = require('../src/server');
const { hashPassword } = require('../src/crypto');

test('hidden applications: only the administrator changes them, everyone is told, each change is logged', async (t) => {
  const { server, db } = createServer({ dbFile: ':memory:', timers: false });
  await new Promise((r) => { server.listen(0, '127.0.0.1', r); });
  t.after(() => server.close());
  const base = `http://127.0.0.1:${server.address().port}`;
  const signIn = async (role) => {
    const u = db.prepare('SELECT id, email FROM users WHERE role=? AND active=1 ORDER BY id LIMIT 1').get(role);
    db.prepare('UPDATE users SET password_hash=?, must_change_password=0 WHERE id=?').run(hashPassword('Test-Pass-91x'), u.id);
    const r = await fetch(`${base}/api/app/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: u.email, password: 'Test-Pass-91x' }) });
    const { token } = await r.json();
    return async (method, p, body) => {
      const x = await fetch(base + p, { method, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) });
      return { status: x.status, json: await x.json() };
    };
  };
  const admin = await signIn('ADMIN'), cfo = await signIn('CFO');
  assert.deepEqual((await cfo('GET', '/api/me')).json.hidden_apps, []);
  assert.equal((await cfo('PUT', '/api/admin/apps/pos', { shown: false })).status, 403);
  assert.deepEqual((await admin('PUT', '/api/admin/apps/pos', { shown: false })).json, { hidden: ['pos'] });
  assert.deepEqual((await admin('PUT', '/api/admin/apps/pos', { shown: false })).json, { hidden: ['pos'] }, 'twice is the same as once');
  assert.deepEqual((await admin('PUT', '/api/admin/apps/hr', { shown: false })).json, { hidden: ['pos', 'hr'] });
  assert.deepEqual((await cfo('GET', '/api/me')).json.hidden_apps, ['pos', 'hr']);
  assert.deepEqual((await cfo('GET', '/api/changes')).json.hidden_apps, ['pos', 'hr'], 'open screens hear of it');
  assert.deepEqual((await admin('PUT', '/api/admin/apps/pos', { shown: true })).json, { hidden: ['hr'] });
  for (const [id, body] of [['day', { shown: false }], ['admin', { shown: false }], ['Bad_Id', { shown: false }], ['pos', {}], ['pos', { shown: 'no' }]]) {
    assert.equal((await admin('PUT', `/api/admin/apps/${id}`, body)).status, 400, id);
  }
  assert.deepEqual(db.prepare("SELECT action FROM audit_log WHERE entity='application' ORDER BY id").all().map((r) => r.action), ['APP_HIDDEN', 'APP_HIDDEN', 'APP_SHOWN']);
});

test('hidden applications: which screens close on the website', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'public', 'launcher.js'), 'utf8');
  const cut = (from, to) => src.slice(src.indexOf(from), src.indexOf(to));
  const nav = { CFO: ['home', 'pos', 'maint-bills', 'receivables', 'customers'], BRANCH: ['home', 'maintenance'], MARKETING: ['customers', 'instagram'], ADMIN: ['home', 'pos'] };
  const ctx = vm.createContext({ HR_SCREENS: [], GR_SCREENS: [], navAll: (me) => nav[me.role].map((k) => [`#/${k}`, k, 'home']) });
  vm.runInContext(`${cut('const APPS = [', '/** The applications of the person')}\n;globalThis.f = hiddenPath;`.replace(/\/\*\* Administration → Applications[\s\S]*$/, ';globalThis.f = hiddenPath;'), ctx);
  const page = (n) => n, table = { home: 'Customers', customers: 'Customers', pos: 'Pos', maintenance: 'Maint', receivables: 'Rec' };
  const hid = (role, p, pg) => ctx.f({ role, hidden_apps: ['pos', 'maintenance', 'customers'] }, p, page(pg), table);
  assert.equal(hid('CFO', 'pos', 'Pos'), true);
  assert.equal(hid('ADMIN', 'pos', 'Pos'), false);
  assert.equal(hid('BRANCH', 'maintenance/5', 'Job'), true);
  assert.equal(hid('CFO', 'maintenance/5', 'Job'), false, 'a record reached from another application');
  assert.equal(hid('CFO', 'customers', 'Customers'), true);
  assert.equal(hid('CFO', 'customers/7', 'Statement'), false);
  assert.equal(hid('MARKETING', 'home', 'Customers'), true, 'their first screen is a hidden one');
  assert.equal(hid('CFO', 'panel', 'Launcher'), false);
  assert.equal(ctx.f({ role: 'CFO', hidden_apps: [] }, 'pos', 'Pos', table), false);
});
