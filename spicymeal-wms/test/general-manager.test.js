'use strict';
// The General Manager login only looks: it reads what the head office reads, and every change is refused by the server.
const test = require('node:test');
const assert = require('node:assert/strict');
const { createServer } = require('../src/server');
const { hashPassword } = require('../src/crypto');
const ML = require('../src/mail');
const { fakeHost } = require('./fakemail');
const { internal: SRV } = require('../src/server');

async function start() {
  const { server, db } = createServer({ dbFile: ':memory:' });
  db.prepare("INSERT INTO users (name, email, password_hash, role, must_change_password) VALUES ('TEST GM', 'gm', ?, 'GENERAL_MANAGER', 0)").run(hashPassword('1234'));
  await new Promise((r) => server.listen(0, r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const json = { 'Content-Type': 'application/json' };
  const login = async (email) => {
    const r = await fetch(base + '/api/app/login', { method: 'POST', headers: json, body: JSON.stringify({ email, password: '1234' }) });
    assert.equal(r.status, 200, `sign in as ${email}`);
    return (await r.json()).token;
  };
  const call = (token, method, p, body) => fetch(base + p, { method, headers: { ...json, Authorization: `Bearer ${token}` }, body: method === 'GET' ? undefined : JSON.stringify(body || {}) });
  return { server, db, login, call };
}

test('general manager: sees the head-office screens, not the keys, and changes nothing', async () => {
  const { server, db, login, call } = await start();
  try {
    const gm = await login('gm');
    const me = await (await call(gm, 'GET', '/api/me')).json();
    assert.equal(me.role, 'GENERAL_MANAGER');
    // reads open to the administrator, the CFO or the accountants answer
    for (const p of ['/api/admin/home', '/api/po', '/api/gl/dashboard', '/api/finance/home', '/api/maint/jobs', '/api/hr/people', '/api/gr/home', '/api/sma/status', '/api/staff', '/api/notifications']) {
      assert.equal((await call(gm, 'GET', p)).status, 200, p);
    }
    // the screens that hold keys and passwords stay closed, and so do other people's own screens
    for (const p of ['/api/admin/users', '/api/admin/settings', '/api/whatsapp', '/api/ai', '/api/sma/payment', '/api/social/connections', '/api/branch/home', '/api/driver/route']) {
      assert.equal((await call(gm, 'GET', p)).status, 403, p);
    }
    // nothing can be changed: not even what "everyone" may do
    const before = db.prepare('SELECT COUNT(*) n FROM audit_log').get().n;
    for (const [m, p, b] of [['POST', '/api/admin/users', { name: 'x', username: 'x1', role: 'BRANCH' }], ['POST', '/api/maint/jobs', { category: 'LIGHTING', title: 'x' }],
      ['POST', '/api/inbox', { kind: 'MESSAGE', to: [1], subject: 'x', body: 'x' }], ['PUT', '/api/admin/settings', {}], ['POST', '/api/finance/requests/1/approve', {}]]) {
      const r = await call(gm, m, p, b);
      assert.equal(r.status, 403, `${m} ${p}`);
      assert.match((await r.json()).error, /can only look/);
    }
    assert.equal(db.prepare('SELECT COUNT(*) n FROM audit_log').get().n, before, 'nothing was written');
    // its own language, password and read marks are the exceptions
    assert.equal((await call(gm, 'PUT', '/api/me/lang', { lang: 'ar' })).status, 200);
    assert.equal((await call(gm, 'POST', '/api/notifications/read', { all: true })).status, 200);
    assert.equal((await call(gm, 'POST', '/api/logout')).status, 200);
    assert.equal((await call(gm, 'GET', '/api/admin/home')).status, 401);
  } finally { server.close(); }
});

test('general manager: the administrator can make the login; it is a role of its own', async () => {
  const { server, db, login, call } = await start();
  try {
    const adm = await login('admin');
    const r = await call(adm, 'POST', '/api/admin/users', { name: 'TEST GM two', username: 'gm2', role: 'GENERAL_MANAGER' });
    assert.equal(r.status, 200, await r.text());
    assert.equal(db.prepare("SELECT role FROM users WHERE email='gm2'").get().role, 'GENERAL_MANAGER');
  } finally { server.close(); }
});

test('general manager: sees how the menu screens are doing, not their keys, and cannot link or steer a TV', async () => {
  const { server, db, login, call } = await start();
  try {
    const adm = await login('admin'), gm = await login('gm');
    const branch = db.prepare('SELECT id FROM branches WHERE active=1 ORDER BY id').get().id;
    assert.equal((await call(adm, 'POST', '/api/menu-screens/screens', { branch_ids: [branch], slots: [1] })).status, 200);
    const pair = await (await call('', 'POST', '/api/tv/pair/start', { model: 'Test TV' })).json();
    const sid = db.prepare('SELECT id FROM ms_screens').get().id;
    assert.equal((await call(gm, 'POST', `/api/menu-screens/screens/${sid}/link`, { code: pair.code })).status, 403, 'only looks');
    assert.equal((await call(adm, 'POST', `/api/menu-screens/screens/${sid}/link`, { code: pair.code })).status, 200);
    const res = await call(gm, 'GET', '/api/menu-screens');
    assert.equal(res.status, 200);
    const text = await res.text(), kept = db.prepare('SELECT feed_key FROM ms_screens WHERE id=?').get(sid).feed_key;
    assert.ok(kept && !text.includes(kept) && !/feed_key|_hash|password/.test(text), 'no address or key of a TV');
    assert.equal(JSON.parse(text).screens[0].tv.model, 'Test TV');
    for (const p of [`screens/${sid}/commands`, `screens/${sid}/unlink`, 'urgent', 'campaigns', 'groups']) {
      assert.equal((await call(gm, 'POST', `/api/menu-screens/${p}`, {})).status, 403, p);
    }
  } finally { server.close(); }
});

test('general manager: e-mail stays its own — a shared mailbox opens only when it is shared with this login', async () => {
  const { server, db, login, call } = await start();
  try {
    const host = fakeHost();
    Object.assign(ML.internal.drivers, host.drivers);
    const admin = db.prepare("SELECT * FROM users WHERE email='admin'").get();
    const SETTINGS = { email: 'test.buyer@example.com', imap_host: 'imap.example.com', imap_port: 993, smtp_host: 'smtp.example.com', smtp_port: 465, kind: 'SHARED', label: 'TEST Purchasing' };
    const box = await ML.saveAccount(db, admin, { ...SETTINGS, password: 'secret', access: [{ role: 'ACCOUNTANT' }] });
    const gm = await login('gm');
    const mine = await (await call(gm, 'GET', '/api/mail/accounts')).json();
    assert.deepEqual(mine.accounts, [], 'not shared with the General Manager: not listed');
    assert.equal(mine.is_admin, false);
    for (const p of [`/api/mail/${box.id}/messages`, `/api/mail/${box.id}/message?folder=INBOX&uid=1`, `/api/mail/${box.id}/attachment?folder=INBOX&uid=1&part=1`]) {
      assert.equal((await call(gm, 'GET', p)).status, 404, p);
    }
    assert.equal((await call(gm, 'GET', '/api/mail/shared')).status, 403, 'the mailbox settings stay closed');
    // shared with the General Manager's role by the administrator: it opens, read only
    await ML.saveAccount(db, admin, { ...SETTINGS, access: [{ role: 'ACCOUNTANT' }, { role: 'GENERAL_MANAGER' }] }, box.id);
    assert.deepEqual((await (await call(gm, 'GET', '/api/mail/accounts')).json()).accounts.map((a) => a.label), ['TEST Purchasing']);
    assert.equal((await call(gm, 'GET', `/api/mail/${box.id}/messages`)).status, 200);
    assert.equal((await call(gm, 'POST', `/api/mail/${box.id}/send`, { to: 'x@example.com', subject: 'x', html: 'x' })).status, 403, 'still look only');
  } finally { server.close(); }
});

test('general manager: every settings, users, key and mailbox-setup route is refused, including ones added later', () => {
  // GM_HIDDEN is a list of what is refused, so this guards the shape of future routes: anything that reads like a setup screen must be in it
  const SETUP = /settings$|\/users$|\/whatsapp|\/teams|\/ai$|\/connections$|\/admin\/lazywait$|\/lazywait\/settings$|\/shared$|\/logins$|\/phones$|\/payment$|\/messaging$|\/sma\/pos$|\/report-mail$|secret|token|password/;
  const open = SRV.routes.filter((r) => r.method === 'GET' && r.roles !== null && SETUP.test(r.pattern) && SRV.gmMay(r)).map((r) => r.pattern);
  assert.deepEqual(open, [], 'setup routes open to the General Manager');
  // the payroll bank file (every IBAN and ID number) is for HR and the CFO, never for a login that only looks
  const bankFiles = SRV.routes.filter((r) => r.method === 'GET' && /bank-file|bank-test/.test(r.pattern));
  assert.ok(bankFiles.length >= 2, 'the bank file routes exist');
  assert.deepEqual(bankFiles.filter((r) => SRV.gmMay(r)).map((r) => r.pattern), [], 'bank files open to the General Manager');
  assert.ok(require('../src/mfa').ROLES.includes('GENERAL_MANAGER'), 'the General Manager signs in with an authenticator');
  assert.ok(SRV.routes.some((r) => r.method === 'GET' && r.pattern === '/api/admin/settings'), 'the list of routes is the real one');
  // and no route that changes anything is open, whatever its roles
  assert.deepEqual(SRV.routes.filter((r) => r.method !== 'GET' && SRV.gmMay(r)).map((r) => `${r.method} ${r.pattern}`).sort(),
    ['POST /api/logout', 'POST /api/me/authenticator/confirm', 'POST /api/me/authenticator/start', 'POST /api/me/password', 'POST /api/notifications/read', 'PUT /api/me/lang']);
  assert.ok(SRV.GM_OWN('/api/mail/3/messages') && SRV.GM_OWN('/api/me') && !SRV.GM_OWN('/api/menu-screens'));
});
