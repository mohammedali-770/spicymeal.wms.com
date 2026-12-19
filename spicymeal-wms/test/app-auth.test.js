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
