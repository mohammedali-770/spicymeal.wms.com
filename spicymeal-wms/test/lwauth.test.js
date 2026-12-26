'use strict';
// The WMS's own sign-in to LazyWait (Settings → Connect LazyWait), against a made-up LazyWait sign-in server (all TEST).
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { openDb } = require('../src/db');
const A = require('../src/lwauth');
const LM = require('../src/lwmcp');
const { createServer } = require('../src/server');

const ENV = { CRON_SECRET: 'TEST-cron-secret-0123456789' };
const MCP = 'https://lw.test/mcp';
const env = { ...ENV, LW_MCP_URL: MCP };
const REDIRECT = 'https://wms.test/api/lazywait/callback';

/** A fake LazyWait: OAuth discovery, registration, token, revoke, and an MCP server that wants a valid Bearer token. */
function fakeLazyWait() {
  const s = { registered: [], codes: new Map(), access: new Map(), refresh: new Set(), revoked: [], tokenCalls: 0, mcpCalls: [], lastAuth: null };
  const json = (status, body, headers = {}) => ({ ok: status >= 200 && status < 300, status, headers: { get: (k) => ({ 'content-type': 'application/json', ...headers })[k.toLowerCase()] ?? null },
    json: async () => body, text: async () => JSON.stringify(body) });
  const issue = () => {
    const a = 'acc-' + crypto.randomBytes(6).toString('hex'), r = 'ref-' + crypto.randomBytes(6).toString('hex');
    s.access.set(a, true); s.refresh.add(r);
    return { access_token: a, refresh_token: r, token_type: 'Bearer', expires_in: 3600, scope: 'read' };
  };
  async function fetchImpl(url, opts = {}) {
    const u = new URL(url);
    if (u.pathname === '/.well-known/oauth-protected-resource/mcp') return json(200, { resource: MCP, authorization_servers: ['https://lw.test'], scopes_supported: ['read', 'write'] });
    if (u.pathname === '/.well-known/oauth-authorization-server') return json(200, { issuer: 'https://lw.test', authorization_endpoint: 'https://lw.test/oauth/authorize',
      token_endpoint: 'https://lw.test/oauth/token', registration_endpoint: 'https://lw.test/oauth/register', revocation_endpoint: 'https://lw.test/oauth/revoke' });
    if (u.pathname === '/oauth/register') { const b = JSON.parse(opts.body); s.registered.push(b); return json(201, { client_id: 'TEST-client-' + s.registered.length, ...b }); }
    if (u.pathname === '/oauth/token') {
      s.tokenCalls += 1;
      const f = Object.fromEntries(new URLSearchParams(opts.body));
      if (f.grant_type === 'authorization_code') {
        const c = s.codes.get(f.code);
        if (!c || c.client_id !== f.client_id || c.redirect_uri !== f.redirect_uri) return json(400, { error: 'invalid_grant' });
        if (crypto.createHash('sha256').update(f.code_verifier).digest('base64url') !== c.challenge) return json(400, { error: 'invalid_grant' });
        s.codes.delete(f.code);
        return json(200, issue());
      }
      if (f.grant_type === 'refresh_token') {
        if (!s.refresh.has(f.refresh_token)) return json(400, { error: 'invalid_grant' });
        s.refresh.delete(f.refresh_token);   // rotation
        return json(200, issue());
      }
      return json(400, { error: 'unsupported_grant_type' });
    }
    if (u.pathname === '/oauth/revoke') { const f = Object.fromEntries(new URLSearchParams(opts.body)); s.revoked.push(f.token); s.refresh.delete(f.token); return json(200, {}); }
    if (u.pathname === '/mcp') {
      const tok = String(opts.headers?.Authorization || '').replace(/^Bearer /, '');
      s.lastAuth = tok;
      if (!s.access.get(tok)) return json(401, { error: 'unauthorized' });
      const m = JSON.parse(opts.body);
      if (m.method === 'initialize') return json(200, { jsonrpc: '2.0', id: m.id, result: { protocolVersion: '2025-06-18' } }, { 'mcp-session-id': 'TEST-session' });
      if (m.method === 'notifications/initialized') return json(202, {});
      s.mcpCalls.push(m.params.name);
      return json(200, { jsonrpc: '2.0', id: m.id, result: { structuredContent: { branches: [{ branch_id: 'TEST-B1' }] } } });
    }
    return json(404, {});
  }
  /** What LazyWait's sign-in page does when the administrator agrees: a code for the client, back to the redirect address. */
  function approve(authUrl) {
    const q = new URL(authUrl).searchParams;
    const code = 'code-' + crypto.randomBytes(6).toString('hex');
    s.codes.set(code, { client_id: q.get('client_id'), redirect_uri: q.get('redirect_uri'), challenge: q.get('code_challenge') });
    return { state: q.get('state'), code, iss: 'https://lw.test' };
  }
  return { s, fetchImpl, approve };
}

test('Connect LazyWait: registers once, asks only for read access, keeps the tokens encrypted', async () => {
  const { db } = openDb(':memory:');
  const lw = fakeLazyWait();
  const admin = db.prepare("SELECT * FROM users WHERE role='ADMIN'").get();
  assert.equal(LM.configured({}, db), false);
  const { url } = await A.start(db, admin, { redirectUri: REDIRECT, env, fetchImpl: lw.fetchImpl });
  const q = new URL(url).searchParams;
  assert.equal(q.get('scope'), 'read');
  assert.equal(q.get('code_challenge_method'), 'S256');
  assert.equal(q.get('resource'), MCP);
  assert.equal(lw.s.registered.length, 1);
  assert.deepEqual(lw.s.registered[0].redirect_uris, [REDIRECT]);
  const r = await A.finish(db, lw.approve(url), { env, fetchImpl: lw.fetchImpl });
  assert.equal(r.ok, true);
  assert.equal(r.user_id, admin.id);
  assert.equal(LM.configured({}, db), true);
  const row = db.prepare("SELECT * FROM lw_oauth WHERE id='main'").get();
  assert.ok(row.access_enc.startsWith('v1.') && row.refresh_enc.startsWith('v1.'));
  for (const t of lw.s.access.keys()) assert.ok(!JSON.stringify(row).includes(t), 'no token in clear');
  assert.equal(row.pending_state, null);
  // a second Connect reuses the registered client
  await A.start(db, admin, { redirectUri: REDIRECT, env, fetchImpl: lw.fetchImpl });
  assert.equal(lw.s.registered.length, 1);
  const st = A.status(db, env);
  assert.equal(st.connected, true);
  assert.equal(st.via, 'signin');
  assert.equal(st.scope, 'read');
});

test('The return from LazyWait is refused with a wrong, used or late state', async () => {
  const { db } = openDb(':memory:');
  const lw = fakeLazyWait();
  const admin = db.prepare("SELECT * FROM users WHERE role='ADMIN'").get();
  const { url } = await A.start(db, admin, { redirectUri: REDIRECT, env, fetchImpl: lw.fetchImpl });
  const back = lw.approve(url);
  assert.equal((await A.finish(db, { ...back, state: 'f'.repeat(64) }, { env, fetchImpl: lw.fetchImpl })).reason, 'state');
  assert.equal((await A.finish(db, back, { env, fetchImpl: lw.fetchImpl })).ok, true);
  assert.equal((await A.finish(db, back, { env, fetchImpl: lw.fetchImpl })).reason, 'state', 'a state works only once');
  const late = await A.start(db, admin, { redirectUri: REDIRECT, env, fetchImpl: lw.fetchImpl });
  const r = await A.finish(db, lw.approve(late.url), { env, fetchImpl: lw.fetchImpl, nowMs: Date.now() + 11 * 60e3 });
  assert.equal(r.reason, 'expired');
  const other = await A.start(db, admin, { redirectUri: REDIRECT, env, fetchImpl: lw.fetchImpl });
  assert.equal((await A.finish(db, { ...lw.approve(other.url), iss: 'https://evil.test' }, { env, fetchImpl: lw.fetchImpl })).reason, 'issuer');
});

test('The client renews an expired access token, and forgets a sign-in LazyWait ended', async () => {
  const { db } = openDb(':memory:');
  const lw = fakeLazyWait();
  const admin = db.prepare("SELECT * FROM users WHERE role='ADMIN'").get();
  const { url } = await A.start(db, admin, { redirectUri: REDIRECT, env, fetchImpl: lw.fetchImpl });
  await A.finish(db, lw.approve(url), { env, fetchImpl: lw.fetchImpl });
  const t = LM.transportFor(env, db, { fetchImpl: lw.fetchImpl });
  const tr = t;
  assert.deepEqual(await tr.call('list_branches', {}), { branches: [{ branch_id: 'TEST-B1' }] });
  const before = lw.s.tokenCalls;
  // LazyWait drops the access token (it ran out): the call renews it and tries once more
  lw.s.access.clear();
  assert.deepEqual(await tr.call('list_branches', {}), { branches: [{ branch_id: 'TEST-B1' }] });
  assert.equal(lw.s.tokenCalls, before + 1);
  // LazyWait ends the sign-in: nothing can be renewed, the WMS shows it is not connected
  lw.s.access.clear(); lw.s.refresh.clear();
  await assert.rejects(tr.call('list_branches', {}), (e) => e.code === 'LW_NOT_CONNECTED');
  assert.equal(LM.configured({}, db), false);
  assert.match(A.status(db, env).last_error, /Connect LazyWait again/);
});

test('A new Connect (another account) is followed by a running client without a restart', async () => {
  const { db } = openDb(':memory:');
  const lw = fakeLazyWait();
  const admin = db.prepare("SELECT * FROM users WHERE role='ADMIN'").get();
  const first = await A.start(db, admin, { redirectUri: REDIRECT, env, fetchImpl: lw.fetchImpl });
  await A.finish(db, lw.approve(first.url), { env, fetchImpl: lw.fetchImpl });
  const t = LM.transportFor(env, db, { fetchImpl: lw.fetchImpl });
  await t.call('list_branches', {});
  const oldBearer = lw.s.lastAuth;
  const again = await A.start(db, admin, { redirectUri: REDIRECT, env, fetchImpl: lw.fetchImpl });
  await A.finish(db, lw.approve(again.url), { env, fetchImpl: lw.fetchImpl });
  await t.call('list_branches', {});
  assert.notEqual(lw.s.lastAuth, oldBearer, 'the old account\'s token is not used any more');
  await A.disconnect(db, { env, fetchImpl: lw.fetchImpl });
  await assert.rejects(t.call('list_branches', {}), (e) => e.code === 'LW_NOT_CONNECTED');
});

test('A refused renewal does not forget a sign-in another server saved meanwhile', async () => {
  const { db } = openDb(':memory:');
  const lw = fakeLazyWait();
  const admin = db.prepare("SELECT * FROM users WHERE role='ADMIN'").get();
  const { url } = await A.start(db, admin, { redirectUri: REDIRECT, env, fetchImpl: lw.fetchImpl });
  await A.finish(db, lw.approve(url), { env, fetchImpl: lw.fetchImpl });
  db.prepare("UPDATE lw_oauth SET expires_at=? WHERE id='main'").run(new Date(0).toISOString());
  const key = A._keyOf(db, env);
  let raced = false;
  const racing = async (u, opts) => {
    if (!raced && new URL(u).pathname === '/oauth/token') {
      raced = true;   // the other server renewed first (rotating the refresh token) and saved its tokens
      db.prepare("UPDATE lw_oauth SET access_enc=?, refresh_enc=?, expires_at=? WHERE id='main'")
        .run(A._seal(key, 'TEST-other-access'), A._seal(key, 'TEST-other-refresh'), new Date(Date.now() + 3600e3).toISOString());
      return { ok: false, status: 400, json: async () => ({ error: 'invalid_grant' }) };
    }
    return lw.fetchImpl(u, opts);
  };
  assert.equal(await A.accessToken(db, { env, fetchImpl: racing }), 'TEST-other-access');
  assert.equal(LM.configured({}, db), true);
});

test('Disconnect revokes the refresh token at LazyWait and forgets it', async () => {
  const { db } = openDb(':memory:');
  const lw = fakeLazyWait();
  const admin = db.prepare("SELECT * FROM users WHERE role='ADMIN'").get();
  const { url } = await A.start(db, admin, { redirectUri: REDIRECT, env, fetchImpl: lw.fetchImpl });
  await A.finish(db, lw.approve(url), { env, fetchImpl: lw.fetchImpl });
  await A.disconnect(db, { env, fetchImpl: lw.fetchImpl });
  assert.equal(lw.s.revoked.length, 1);
  assert.equal(LM.configured({}, db), false);
  assert.equal(db.prepare("SELECT refresh_enc FROM lw_oauth WHERE id='main'").get().refresh_enc, null);
});

test('Tokens sealed with one key cannot be read with another', () => {
  const k1 = crypto.randomBytes(32), k2 = crypto.randomBytes(32);
  const sealed = A._seal(k1, 'TEST-token');
  assert.equal(A._open(k1, sealed), 'TEST-token');
  assert.equal(A._open(k2, sealed), null);
});

test('Settings routes: only the administrator, and the callback needs a valid state', async () => {
  const srv = createServer({ dbFile: ':memory:', timers: false });
  const call = (method, url, { cookie, body } = {}) => new Promise((resolve) => {
    const req = new (require('node:events').EventEmitter)();
    Object.assign(req, { method, url, headers: { host: 'wms.test', 'content-type': 'application/json', ...(cookie ? { cookie } : {}) }, socket: {} });
    const res = { headers: {}, setHeader(k, v) { this.headers[k] = v; }, writeHead(s, h) { this.status = s; Object.assign(this.headers, h || {}); },
      end(d) { resolve({ status: this.status, headers: this.headers, body: d ? String(d) : '' }); } };
    srv.handler(req, res);
    process.nextTick(() => { if (body !== undefined) req.emit('data', Buffer.from(JSON.stringify(body))); req.emit('end'); });
  });
  const anon = await call('GET', '/api/admin/lazywait');
  assert.equal(anon.status, 401);
  const cb = await call('GET', '/api/lazywait/callback?state=' + 'a'.repeat(64) + '&code=x');
  assert.equal(cb.status, 302);
  assert.equal(cb.headers.Location, '/#/settings?lw=state');
});

const notes = (db) => db.prepare("SELECT u.role, n.title FROM notifications n JOIN users u ON u.id=n.user_id WHERE n.title LIKE 'LazyWait%' ORDER BY n.id").all().map((r) => ({ ...r }));
test('the administrator is told at once, and once, when LazyWait ends the sign-in; not when they disconnect it themselves', async () => {
  const { db } = openDb(':memory:');
  const lw = fakeLazyWait();
  const admin = db.prepare("SELECT * FROM users WHERE role='ADMIN'").get();
  const connect = async () => A.finish(db, lw.approve((await A.start(db, admin, { redirectUri: REDIRECT, env, fetchImpl: lw.fetchImpl })).url), { env, fetchImpl: lw.fetchImpl });
  await connect();
  await A.disconnect(db, { env, fetchImpl: lw.fetchImpl });
  assert.deepEqual(notes(db), []);
  await connect();
  lw.s.refresh.clear();
  db.prepare("UPDATE lw_oauth SET expires_at=? WHERE id='main'").run(new Date(0).toISOString());
  assert.equal(await A.accessToken(db, { env, fetchImpl: lw.fetchImpl }), null);
  assert.equal(await A.accessToken(db, { env, fetchImpl: lw.fetchImpl }), null);
  assert.deepEqual(notes(db), [{ role: 'ADMIN', title: 'LazyWait is disconnected' }]);
});

test('LazyWait connected but not answering: told once after two failed hourly readings, again only after a good one', () => {
  const { db } = openDb(':memory:');
  const run = (status, note = null) => db.prepare("INSERT INTO lw_sync_runs (kind, started_at, status, note) VALUES ('HOURLY', '2026-12-24T10:05:00Z', ?, ?)").run(status, note);
  const key = { LW_MCP_URL: MCP, LW_MCP_TOKEN: 'TEST' };
  run('FAILED'); run('FAILED');
  assert.equal(A.watch(db, {}), false, 'not connected: nothing to watch');
  db.prepare('DELETE FROM lw_sync_runs').run();
  run('OK'); run('FAILED');
  assert.equal(A.watch(db, key), false, 'one failure is not a disconnection');
  run('FAILED', 'Replaced by a later hourly pass');
  assert.equal(A.watch(db, key), false, 'a slow reading does not count');
  run('FAILED');
  assert.equal(A.watch(db, key), true); assert.equal(A.watch(db, key), false);
  run('FAILED'); assert.equal(A.watch(db, key), false);
  run('OK'); assert.equal(A.watch(db, key), false);
  run('FAILED'); run('FAILED'); assert.equal(A.watch(db, key), true);
  assert.equal(notes(db).filter((n) => n.title === 'LazyWait is not answering').length, 2);
});
