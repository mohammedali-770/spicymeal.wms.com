'use strict';
// The General Manager login only looks: it reads what the head office reads, and every change is refused by the server.
const test = require('node:test');
const assert = require('node:assert/strict');
const { createServer } = require('../src/server');
const { hashPassword } = require('../src/crypto');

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
