'use strict';
// Administrators, finance and HR sign in with a password and an authenticator code (src/mfa.js).
const test = require('node:test');
const assert = require('node:assert/strict');
const MFA = require('../src/mfa');
const { createServer } = require('../src/server');

process.env.ADMIN_MFA = 'on'; // this file only: the other tests run with it off (test/setup.js)

async function start() {
  const { server, db } = createServer({ dbFile: ':memory:' });
  await new Promise((r) => server.listen(0, r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const json = { 'Content-Type': 'application/json' };
  const login = (email, password = '1234', code) => fetch(base + '/api/app/login', { method: 'POST', headers: json, body: JSON.stringify({ email, password, ...(code ? { code } : {}) }) });
  const call = (token, method, p, body) => fetch(base + p, { method, headers: { ...json, Authorization: `Bearer ${token}` }, body: body ? JSON.stringify(body) : undefined });
  return { server, db, login, call };
}
const plain = (s) => s.replace(/\s/g, '');

test('TOTP: RFC 6238 SHA-1 vectors, base32 round trip, one step of drift, no reuse', () => {
  const secret = MFA.toBase32(Buffer.from('12345678901234567890'));
  assert.equal(secret, 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ');
  assert.equal(MFA.totp(secret, 59e3), '287082');
  assert.equal(MFA.totp(secret, 1111111109e3), '081804');
  assert.equal(MFA.totp(secret, 1234567890e3), '005924');
  assert.deepEqual(MFA.fromBase32(MFA.toBase32(Buffer.from([1, 2, 3, 250]))), Buffer.from([1, 2, 3, 250]));
  const now = 1234567890e3, step = Math.floor(now / 30e3);
  assert.equal(MFA.check(secret, MFA.totp(secret, now), { now }), step);
  assert.equal(MFA.check(secret, MFA.totp(secret, now - 30e3), { now }), step - 1, 'the previous code still works');
  assert.equal(MFA.check(secret, MFA.totp(secret, now - 90e3), { now }), null, 'an old code does not');
  assert.equal(MFA.check(secret, MFA.totp(secret, now), { now, lastStep: step }), null, 'a used code does not work again');
  assert.equal(MFA.check(secret, 'abcdef', { now }), null);
});

test('an administrator without an authenticator can only set it up; then sign-in needs the code', async () => {
  const { server, db, login, call } = await start();
  try {
    // other roles are not affected
    assert.equal((await login('warehouse')).status, 200);

    const r = await login('admin');
    assert.equal(r.status, 200, 'first sign-in with the password alone');
    const { token, user } = await r.json();
    assert.equal(user.needs_authenticator, true);
    assert.equal((await call(token, 'GET', '/api/admin/users')).status, 403, 'nothing else answers before the setup');
    assert.equal((await call(token, 'GET', '/api/me')).status, 200);

    const st = await (await call(token, 'POST', '/api/me/authenticator/start', {})).json();
    assert.match(st.qr, /^data:image\/svg\+xml;base64,/);
    const secret = plain(st.secret);
    assert.equal((await call(token, 'POST', '/api/me/authenticator/confirm', { code: '000000' })).status, 400);
    assert.equal((await call(token, 'POST', '/api/me/authenticator/confirm', { code: MFA.totp(secret) })).status, 200);
    assert.equal((await call(token, 'GET', '/api/admin/users')).status, 200, 'the setup session now works');
    assert.equal((await call(token, 'POST', '/api/me/authenticator/start', {})).status, 409, 'cannot be replaced without a reset');
    assert.ok(db.prepare("SELECT 1 FROM audit_log WHERE action='user.authenticator_on'").get());

    // next sign-in: password alone is not enough
    const noCode = await login('admin');
    assert.equal(noCode.status, 401);
    assert.equal((await noCode.json()).need_code, true);
    assert.equal((await login('admin', 'wrong', MFA.totp(secret))).status, 401, 'the code does not replace the password');
    const bad = await login('admin', '1234', '000000');
    assert.equal(bad.status, 401);
    assert.equal((await bad.json()).need_code, true);
    // the code used to confirm the setup cannot be used again; the next one can
    const later = Date.now() + 30e3;
    const ok = await login('admin', '1234', MFA.totp(secret, later));
    assert.equal(ok.status, 200);
    assert.equal((await ok.json()).user.needs_authenticator, false);
    assert.equal((await login('admin', '1234', MFA.totp(secret, later))).status, 401, 'one use only');
  } finally { server.close(); }
});

test('another administrator can reset an authenticator; nobody resets their own; the break-glass switch', async () => {
  const { server, db, login, call } = await start();
  try {
    const hash = db.prepare("SELECT password_hash FROM users WHERE email='admin'").get().password_hash;
    db.prepare("INSERT INTO users (name, email, password_hash, role) VALUES ('Second admin', 'admin2', ?, 'ADMIN')").run(hash);
    const secret = MFA.newSecret();
    db.prepare("UPDATE users SET totp_secret=?, totp_enabled_at='2026-12-20T00:00:00Z' WHERE email IN ('admin','admin2')").run(secret);
    const a1 = (await (await login('admin', '1234', MFA.totp(secret))).json()).token;
    const id2 = db.prepare("SELECT id FROM users WHERE email='admin2'").get().id;
    const id1 = db.prepare("SELECT id FROM users WHERE email='admin'").get().id;
    const list = await (await call(a1, 'GET', '/api/admin/users')).json();
    assert.equal(list.find((u) => u.id === id2).has_authenticator, 1);
    assert.equal((await call(a1, 'POST', `/api/admin/users/${id1}/reset-authenticator`, {})).status, 400);
    assert.equal((await call(a1, 'POST', `/api/admin/users/${id2}/reset-authenticator`, {})).status, 200);
    assert.equal(db.prepare('SELECT totp_enabled_at FROM users WHERE id=?').get(id2).totp_enabled_at, null);
    const again = await (await login('admin2')).json();
    assert.equal(again.user.needs_authenticator, true, 'sets it up again at the next sign-in');

    process.env.ADMIN_MFA = 'off';
    assert.equal((await login('admin')).status, 200, 'ADMIN_MFA=off lets a locked-out administrator in with the password');
  } finally { process.env.ADMIN_MFA = 'on'; server.close(); }
});

test('a task on the permissions tree that opens money, pay or settings needs the authenticator too, and signs the person out when given', async () => {
  const PT = require('../src/permtree');
  const { server, db, login, call } = await start();
  try {
    const admin = db.prepare("SELECT * FROM users WHERE email='admin'").get();
    const driver = db.prepare("SELECT * FROM users WHERE email='driver1'").get();
    const viewer = PT.addNode(db, admin, { name: 'TEST campaigns', feature: 'customers' });
    PT.setMembers(db, admin, viewer.id, { user_ids: [driver.id] });
    const t1 = (await (await login('driver1')).json()).token;
    assert.equal((await call(t1, 'GET', '/api/crm/campaigns')).status, 200, 'a feature of a role without the code needs none');

    const appr = PT.addNode(db, admin, { name: 'TEST books', feature: 'po_view' });
    PT.setMembers(db, admin, appr.id, { user_ids: [driver.id] });
    assert.equal((await call(t1, 'GET', '/api/me')).status, 401, 'given a feature that acts as an accountant: signed out');

    const r = await login('driver1');
    assert.equal(r.status, 200, 'first sign-in with the password alone, to set the authenticator up');
    const { token, user } = await r.json();
    assert.equal(user.needs_authenticator, true);
    assert.equal((await call(token, 'GET', '/api/po')).status, 403, 'nothing else answers before the setup');
    const st = await (await call(token, 'POST', '/api/me/authenticator/start', {})).json();
    const secret = plain(st.secret);
    assert.equal((await call(token, 'POST', '/api/me/authenticator/confirm', { code: MFA.totp(secret) })).status, 200);
    assert.equal((await call(token, 'GET', '/api/po')).status, 200);
    assert.equal((await login('driver1')).status, 401, 'from now on the password alone is not enough');
    assert.equal((await login('driver1', '1234', MFA.totp(secret, Date.now() + 30e3))).status, 200);
    // other people without such a task are not affected
    assert.equal((await login('warehouse')).status, 200);
    assert.equal((await call((await (await login('warehouse')).json()).token, 'POST', '/api/me/authenticator/start', {})).status, 403);
  } finally { server.close(); }
});

test('every feature that acts as a role with the code needs the code: the same list as MFA.ROLES', async () => {
  const PT = require('../src/permtree');
  for (const [k, f] of Object.entries(PT.FEATURES)) assert.equal(PT.ADMIN_LEVEL.has(k), MFA.ROLES.includes(f.as), `${k} acts as ${f.as}`);
  for (const k of ['finance_cfo', 'hr', 'accounting', 'payments', 'tills', 'pos_office', 'reports', 'sales_intel', 'delivery_drivers', 'po_view', 'po_approve']) assert.ok(PT.ADMIN_LEVEL.has(k), k);
  const { server, db, login, call } = await start();
  try {
    const admin = db.prepare("SELECT * FROM users WHERE email='admin'").get();
    const wm = db.prepare("SELECT * FROM users WHERE email='warehouse'").get(), acc = db.prepare("SELECT * FROM users WHERE email='accounts'").get();
    const node = PT.addNode(db, admin, { name: 'TEST any' });
    for (const k of ['finance_cfo', 'hr', 'accounting']) {
      PT.setMembers(db, admin, node.id, { user_ids: [] });
      PT.updateNode(db, admin, node.id, { feature: '' });
      const token = (await (await login('warehouse')).json()).token;
      PT.setMembers(db, admin, node.id, { user_ids: [wm.id] });
      assert.equal((await call(token, 'GET', '/api/me')).status, 200, 'a task without a feature signs nobody out');
      PT.updateNode(db, admin, node.id, { feature: k });
      assert.equal((await call(token, 'GET', '/api/me')).status, 401, `${k}: signed out when the task gets the feature`);
      assert.equal((await (await login('warehouse')).json()).user.needs_authenticator, true, k);
    }
    // someone whose own role already has the code is not signed out again
    db.prepare("INSERT INTO sessions (token, user_id, expires_at) VALUES ('test-acc', ?, '2099-01-01')").run(acc.id);
    PT.setMembers(db, admin, node.id, { user_ids: [wm.id, acc.id] });
    assert.equal(db.prepare('SELECT COUNT(*) n FROM sessions WHERE user_id=?').get(acc.id).n, 1);
  } finally { server.close(); }
});

test('the CFO, HR, accountants and the General Manager need the code too; an administrator resets it; other roles do not', async () => {
  const { server, db, login, call } = await start();
  try {
    const hash = db.prepare("SELECT password_hash FROM users WHERE email='admin'").get().password_hash;
    const add = db.prepare('INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)');
    const admin2 = MFA.newSecret();
    db.prepare("UPDATE users SET totp_secret=?, totp_enabled_at='2026-12-20T00:00:00Z' WHERE email='admin'").run(admin2);
    const adm = (await (await login('admin', '1234', MFA.totp(admin2))).json()).token;
    for (const [role, closed] of [['CFO', '/api/finance/home'], ['HR_MANAGER', '/api/hr/settings'], ['ACCOUNTANT', '/api/finance/home'], ['GENERAL_MANAGER', '/api/finance/home']]) {
      const email = `mfa-${role.toLowerCase()}`;
      add.run(role, email, hash, role);
      const id = db.prepare('SELECT id FROM users WHERE email=?').get(email).id;
      const { token, user } = await (await login(email)).json();
      assert.equal(user.needs_authenticator, true, role);
      const shut = await call(token, 'GET', closed);
      assert.equal(shut.status, 403, role);
      assert.equal((await shut.json()).error, 'Please set up your authenticator first');
      const secret = plain((await (await call(token, 'POST', '/api/me/authenticator/start', {})).json()).secret);
      assert.equal((await call(token, 'POST', '/api/me/authenticator/confirm', { code: MFA.totp(secret) })).status, 200);
      const alone = await login(email);
      assert.equal(alone.status, 401, `${role}: the password alone is not enough`);
      assert.equal((await alone.json()).need_code, true);
      assert.equal((await login(email, '1234', MFA.totp(secret, Date.now() + 30e3))).status, 200);
      assert.equal((await call(token, 'POST', `/api/admin/users/${id}/reset-authenticator`, {})).status, 403, 'only an administrator resets');
      assert.equal((await call(adm, 'POST', `/api/admin/users/${id}/reset-authenticator`, {})).status, 200);
      assert.equal((await call(token, 'GET', '/api/me')).status, 401, 'signed out by the reset');
    }
    const w = await (await login('warehouse')).json();
    assert.equal(w.user.needs_authenticator, false);
    assert.equal((await call(w.token, 'POST', '/api/me/authenticator/start', {})).status, 403);
  } finally { server.close(); }
});
