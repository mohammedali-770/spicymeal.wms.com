'use strict';
// Sign-in for the phone app: a token sent as "Authorization: Bearer <token>" instead of the browser cookie.
const test = require('node:test');
const assert = require('node:assert/strict');
const { createServer } = require('../src/server');

async function start() {
  const { server, db } = createServer({ dbFile: ':memory:' });
  await new Promise((r) => server.listen(0, r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const json = { 'Content-Type': 'application/json' };
  const appLogin = (email, password = '1234') => fetch(base + '/api/app/login', { method: 'POST', headers: json, body: JSON.stringify({ email, password }) });
  const call = (token, method, p, body, headers = {}) => fetch(base + p, {
    method, headers: { ...json, ...(token ? { Authorization: `Bearer ${token}` } : {}), ...headers }, body: body ? JSON.stringify(body) : undefined });
  return { server, db, base, appLogin, call };
}

test('app sign-in returns a token and sets no cookie; the token works like the website session', async () => {
  const { server, db, appLogin, call } = await start();
  try {
    const r = await appLogin('warehouse');
    assert.equal(r.status, 200);
    assert.equal(r.headers.get('set-cookie'), null, 'no cookie for the app');
    const out = await r.json();
    assert.match(out.token, /^[0-9a-f]{64}$/);
    assert.equal(out.user.role, 'WAREHOUSE_MANAGER');
    const hours = (Date.parse(out.expires_at) - Date.now()) / 3600e3;
    assert.ok(hours > 11.9 && hours <= 12, 'same 12-hour session as the website');
    assert.equal(db.prepare('SELECT COUNT(*) n FROM sessions WHERE token=?').get(out.token).n, 0, 'only the hash of the token is stored');

    const me = await call(out.token, 'GET', '/api/me');
    assert.equal(me.status, 200);
    assert.equal((await me.json()).role, 'WAREHOUSE_MANAGER');
    // role rules still apply
    assert.equal((await call(out.token, 'GET', '/api/inventory')).status, 200);
    assert.equal((await call(out.token, 'GET', '/api/driver/route')).status, 403);
    // a changing request from the app has no Origin of the website and is still accepted
    assert.equal((await call(out.token, 'PUT', '/api/me/lang', { lang: 'ar' }, { Origin: 'capacitor://localhost' })).status, 200);
  } finally { server.close(); }
});

test('app sign-in: wrong password, unknown token, malformed header, sign-out', async () => {
  const { server, appLogin, call } = await start();
  try {
    assert.equal((await appLogin('warehouse', 'wrong')).status, 401);
    assert.equal((await call('0'.repeat(64), 'GET', '/api/me')).status, 401, 'unknown token');
    assert.equal((await call('not-a-token', 'GET', '/api/me')).status, 401, 'malformed header is ignored');
    const { token } = await (await appLogin('driver1')).json();
    const route = await call(token, 'GET', '/api/driver/route');
    assert.equal(route.status, 200);
    assert.ok(Array.isArray((await route.json()).stops));
    assert.equal((await call(token, 'POST', '/api/logout', {})).status, 200);
    assert.equal((await call(token, 'GET', '/api/me')).status, 401, 'token is gone after sign-out');
  } finally { server.close(); }
});

test('app sign-in counts wrong passwords together with the website', async () => {
  const { server, base, appLogin } = await start();
  try {
    for (let i = 0; i < 5; i++) assert.equal((await appLogin('jish', 'x')).status, 401);
    for (let i = 0; i < 5; i++) {
      assert.equal((await fetch(base + '/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"email":"jish","password":"x"}' })).status, 401);
    }
    assert.equal((await appLogin('jish')).status, 429, 'locked after 10 wrong attempts from either place');
  } finally { server.close(); }
});

test('without a token, requests from another website are still refused', async () => {
  const { server, base } = await start();
  try {
    const login = await fetch(base + '/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"email":"warehouse","password":"1234"}' });
    const cookie = login.headers.get('set-cookie').split(';')[0];
    const r = await fetch(base + '/api/me/lang', { method: 'PUT', headers: { cookie, 'Content-Type': 'application/json', Origin: 'https://evil.example' }, body: '{"lang":"ar"}' });
    assert.equal(r.status, 403);
  } finally { server.close(); }
});

test('a one-time link opens the website signed in, once, and only to a screen of the site', async () => {
  const { server, db, base, appLogin, call } = await start();
  try {
    const { token } = await (await appLogin('warehouse')).json();
    const link = await (await call(token, 'POST', '/api/app/web-link', {})).json();
    assert.match(link.path, /^\/api\/app\/open\?code=[0-9a-f]{64}$/);
    const code = link.path.split('=')[1];
    // the code is not a session token on its own
    assert.equal((await call(code, 'GET', '/api/me')).status, 401);
    assert.equal((await fetch(base + '/api/me', { headers: { Cookie: `wms_session=${code}` } })).status, 401);

    const open = await fetch(base + link.path + '&to=' + encodeURIComponent('#/orders'), { redirect: 'manual' });
    assert.equal(open.status, 302);
    assert.equal(open.headers.get('location'), '/#/orders');
    const cookie = /wms_session=([0-9a-f]{64})/.exec(open.headers.get('set-cookie'))?.[1];
    assert.ok(cookie, 'a website session cookie is set');
    const me = await fetch(base + '/api/me', { headers: { Cookie: `wms_session=${cookie}` } });
    assert.equal((await me.json()).role, 'WAREHOUSE_MANAGER');

    // used once only
    const again = await fetch(base + link.path, { redirect: 'manual' });
    assert.equal(again.headers.get('location'), '/');
    assert.equal(again.headers.get('set-cookie'), null);

    // an address outside the site is never followed
    const l2 = await (await call(token, 'POST', '/api/app/web-link', {})).json();
    const odd = await fetch(base + l2.path + '&to=' + encodeURIComponent('//evil.example'), { redirect: 'manual' });
    assert.equal(odd.headers.get('location'), '/#/panel');

    // an expired link does nothing
    const l3 = await (await call(token, 'POST', '/api/app/web-link', {})).json();
    db.prepare("UPDATE sessions SET expires_at='2000-01-01T00:00:00.000Z' WHERE expires_at < ?").run(new Date(Date.now() + 120e3).toISOString());
    const late = await fetch(base + l3.path, { redirect: 'manual' });
    assert.equal(late.headers.get('location'), '/');
    assert.equal(late.headers.get('set-cookie'), null);

    assert.equal((await call(null, 'POST', '/api/app/web-link', {}, { Authorization: '' })).status, 401, 'needs a sign-in');
  } finally { server.close(); }
});

test('employees (self-service) stay signed in for 30 days so clocking in is one tap; other logins keep 12 hours', async () => {
  const { server, db, base, appLogin } = await start();
  try {
    const { hashPassword } = require('../src/crypto');
    db.prepare("INSERT INTO users (name, email, password_hash, role, must_change_password) VALUES ('TEST employee','test.emp',?, 'EMPLOYEE', 0)").run(hashPassword('1234'));
    const out = await (await appLogin('test.emp')).json();
    const days = (Date.parse(out.expires_at) - Date.now()) / 86400e3;
    assert.ok(days > 29.9 && days <= 30, 'employee app session is 30 days');
    const web = await fetch(base + '/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'test.emp', password: '1234' }) });
    assert.match(web.headers.get('set-cookie'), /Max-Age=2592000(;|$)/, 'website cookie lasts 30 days for an employee');
    const mgr = await fetch(base + '/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'warehouse', password: '1234' }) });
    assert.match(mgr.headers.get('set-cookie'), /Max-Age=43200(;|$)/, 'other logins keep 12 hours');
  } finally { server.close(); }
});
