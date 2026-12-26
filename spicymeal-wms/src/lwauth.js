'use strict';
// The WMS's own sign-in to LazyWait. LazyWait gives no fixed access key: its server (LW_MCP_URL, by default
// https://apiv2.lazywait.com/mcp) only accepts OAuth sign-ins whose access expires. So the administrator signs in once from
// Settings ("Connect LazyWait"), asking only for the read scope, and the server renews its access with the refresh token.
//
//   start()        registers the WMS with LazyWait if needed (dynamic client registration), keeps a one-time state and a PKCE
//                  verifier for ten minutes, and gives the LazyWait sign-in address
//   finish()       LazyWait sends the browser back to /api/lazywait/callback with a code; the state must match and be fresh
//   accessToken()  a valid access token for the LazyWait client (lwmcp.js), renewed a minute before it runs out
//   disconnect()   asks LazyWait to revoke the refresh token and forgets everything
//
// Tokens are stored encrypted (AES-256-GCM). The key comes from LW_TOKEN_KEY (64 hex characters) or, when that is not set,
// is derived from CRON_SECRET; on one computer without either, a random key is kept in app_meta. If the key changes, the stored
// sign-in can no longer be read and the administrator connects again. Tokens and LazyWait's answers are never logged.

const crypto = require('node:crypto');

const DEFAULT_MCP_URL = 'https://apiv2.lazywait.com/mcp';
const SCOPE = 'read';
const PENDING_MIN = 10;
const RENEW_BEFORE_MS = 60e3;
const ROW = 'main';

class LwAuthError extends Error {
  constructor(message, code = 'LW_AUTH') { super(message); this.code = code; }
}

const mcpUrl = (env = process.env) => env.LW_MCP_URL || DEFAULT_MCP_URL;
const sha256 = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');
const b64u = (buf) => Buffer.from(buf).toString('base64url');

/* ---------- encryption of the stored tokens ---------- */
function keyOf(db, env = process.env) {
  if (env.LW_TOKEN_KEY) {
    if (!/^[0-9a-f]{64}$/i.test(env.LW_TOKEN_KEY)) throw new LwAuthError('LW_TOKEN_KEY must be 64 hexadecimal characters', 'LW_CONFIG');
    return Buffer.from(env.LW_TOKEN_KEY, 'hex');
  }
  if (env.CRON_SECRET) return Buffer.from(crypto.hkdfSync('sha256', env.CRON_SECRET, 'spicymeal-wms', 'lazywait-token-v1', 32));
  let k = db.prepare("SELECT value FROM app_meta WHERE key='lw.token_key'").get()?.value;
  if (!k) {
    k = crypto.randomBytes(32).toString('hex');
    db.prepare("INSERT INTO app_meta (key, value) VALUES ('lw.token_key', ?) ON CONFLICT(key) DO NOTHING").run(k);
    k = db.prepare("SELECT value FROM app_meta WHERE key='lw.token_key'").get().value;
  }
  return Buffer.from(k, 'hex');
}
function seal(key, text) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', key, iv);
  const ct = Buffer.concat([c.update(String(text), 'utf8'), c.final()]);
  return `v1.${b64u(iv)}.${b64u(c.getAuthTag())}.${b64u(ct)}`;
}
function open(key, sealed) {
  if (!sealed) return null;
  const [v, iv, tag, ct] = String(sealed).split('.');
  if (v !== 'v1') return null;
  try {
    const d = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(iv, 'base64url'));
    d.setAuthTag(Buffer.from(tag, 'base64url'));
    return Buffer.concat([d.update(Buffer.from(ct, 'base64url')), d.final()]).toString('utf8');
  } catch { return null; }   // another key: the sign-in has to be made again
}

/* ---------- the stored row ---------- */
const row = (db) => db.prepare('SELECT * FROM lw_oauth WHERE id=?').get(ROW) || null;
function save(db, fields) {
  if (!row(db)) db.prepare('INSERT INTO lw_oauth (id) VALUES (?) ON CONFLICT(id) DO NOTHING').run(ROW);
  const keys = Object.keys(fields);
  db.prepare(`UPDATE lw_oauth SET ${keys.map((k) => `${k}=?`).join(', ')} WHERE id=?`).run(...keys.map((k) => fields[k] ?? null), ROW);
}
const connected = (db) => { const r = row(db); return !!(r && r.refresh_enc); };

/* ---------- talking to LazyWait's sign-in server ---------- */
const WAIT = () => AbortSignal.timeout(15e3);   // a sign-in server that does not answer must not hold up the jobs
async function getJson(fetchImpl, url) {
  const res = await fetchImpl(url, { headers: { Accept: 'application/json' }, signal: WAIT() });
  if (!res.ok) throw new LwAuthError(`LazyWait sign-in setup could not be read (${res.status})`, 'LW_DISCOVERY');
  return res.json();
}
function httpsOnly(u) {
  const url = new URL(u);
  if (url.protocol !== 'https:' && !['localhost', '127.0.0.1'].includes(url.hostname)) throw new LwAuthError('LazyWait sign-in addresses must use https', 'LW_DISCOVERY');
  return url.toString();
}
/** Finds LazyWait's sign-in server from its MCP address (RFC 9728, then RFC 8414). */
async function discover(fetchImpl, resource) {
  const r = new URL(resource);
  const tries = [`${r.origin}/.well-known/oauth-protected-resource${r.pathname === '/' ? '' : r.pathname}`, `${r.origin}/.well-known/oauth-protected-resource`];
  let meta = null;
  for (const u of tries) { try { meta = await getJson(fetchImpl, u); break; } catch { /* try the next */ } }
  const issuer = httpsOnly(meta?.authorization_servers?.[0] || r.origin).replace(/\/$/, '');
  const as = await getJson(fetchImpl, `${issuer}/.well-known/oauth-authorization-server`);
  for (const k of ['authorization_endpoint', 'token_endpoint']) if (!as[k]) throw new LwAuthError('LazyWait sign-in server is missing ' + k, 'LW_DISCOVERY');
  return { issuer, authorize: httpsOnly(as.authorization_endpoint), token: httpsOnly(as.token_endpoint),
    register: as.registration_endpoint ? httpsOnly(as.registration_endpoint) : null, revoke: as.revocation_endpoint ? httpsOnly(as.revocation_endpoint) : null };
}
async function postForm(fetchImpl, url, form) {
  const res = await fetchImpl(url, { signal: WAIT(), method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' }, body: new URLSearchParams(form).toString() });
  let body = null;
  try { body = await res.json(); } catch { /* no JSON */ }
  return { status: res.status, ok: res.ok, body: body || {} };
}

/** Step 1: the LazyWait sign-in address for the administrator's browser. */
async function start(db, user, { redirectUri, env = process.env, fetchImpl = globalThis.fetch, nowMs = Date.now() } = {}) {
  if (!redirectUri) throw new LwAuthError('No return address for the LazyWait sign-in', 'LW_CONFIG');
  const key = keyOf(db, env);
  const resource = mcpUrl(env);
  const ep = await discover(fetchImpl, resource);
  let r = row(db);
  let clientId = r && r.auth_server === ep.issuer && r.redirect_uri === redirectUri ? r.client_id : null;
  if (!clientId) {
    if (!ep.register) throw new LwAuthError('LazyWait does not let the WMS register itself', 'LW_DISCOVERY');
    const res = await fetchImpl(ep.register, { signal: WAIT(), method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ client_name: 'SpicyMeal WMS', redirect_uris: [redirectUri], grant_types: ['authorization_code', 'refresh_token'],
        response_types: ['code'], token_endpoint_auth_method: 'none', scope: SCOPE }) });
    const out = res.ok ? await res.json().catch(() => ({})) : {};
    if (!out.client_id) throw new LwAuthError(`LazyWait did not register the WMS (${res.status})`, 'LW_REGISTER');
    clientId = String(out.client_id);
    save(db, { auth_server: ep.issuer, client_id: clientId, redirect_uri: redirectUri });
  }
  const state = crypto.randomBytes(32).toString('hex');
  const verifier = b64u(crypto.randomBytes(48));
  const challenge = b64u(crypto.createHash('sha256').update(verifier).digest());
  save(db, { pending_state: sha256(state), pending_verifier_enc: seal(key, verifier), pending_user: user?.id ?? null,
    pending_expires: new Date(nowMs + PENDING_MIN * 60e3).toISOString() });
  const url = new URL(ep.authorize);
  Object.entries({ response_type: 'code', client_id: clientId, redirect_uri: redirectUri, scope: SCOPE, state,
    code_challenge: challenge, code_challenge_method: 'S256', resource }).forEach(([k, v]) => url.searchParams.set(k, v));
  return { url: url.toString() };
}

/** Step 2: LazyWait sent the browser back. Returns { ok, user_id } or { ok: false, reason }. */
async function finish(db, query, { env = process.env, fetchImpl = globalThis.fetch, nowMs = Date.now() } = {}) {
  const r = row(db);
  const given = String(query.state || '');
  const match = r && r.pending_state && given && r.pending_state.length === 64
    && crypto.timingSafeEqual(Buffer.from(r.pending_state), Buffer.from(sha256(given)));
  if (!match) return { ok: false, reason: 'state' };
  // the state is used once, whatever happens next
  save(db, { pending_state: null, pending_verifier_enc: null, pending_expires: null });
  if (!r.pending_expires || Date.parse(r.pending_expires) < nowMs) return { ok: false, reason: 'expired' };
  if (query.error) { save(db, { last_error: `Sign-in not completed: ${String(query.error).slice(0, 60)}` }); return { ok: false, reason: 'refused' }; }
  if (!query.code) return { ok: false, reason: 'code' };
  const key = keyOf(db, env);
  const verifier = open(key, r.pending_verifier_enc);
  if (!verifier) return { ok: false, reason: 'state' };
  const ep = await discover(fetchImpl, mcpUrl(env));
  if (query.iss && String(query.iss).replace(/\/$/, '') !== ep.issuer) return { ok: false, reason: 'issuer' };
  const t = await postForm(fetchImpl, ep.token, { grant_type: 'authorization_code', code: String(query.code), redirect_uri: r.redirect_uri,
    client_id: r.client_id, code_verifier: verifier, resource: mcpUrl(env) });
  if (!t.ok || !t.body.access_token) {
    save(db, { last_error: `LazyWait did not accept the sign-in (${t.status})` });
    return { ok: false, reason: 'token' };
  }
  const scope = String(t.body.scope || SCOPE);
  storeTokens(db, key, t.body, nowMs, { connected_by: r.pending_user, connected_at: new Date(nowMs).toISOString(), scope, last_error: null });
  return { ok: true, user_id: r.pending_user, scope };
}

function storeTokens(db, key, body, nowMs, extra = {}) {
  const secs = Number(body.expires_in) > 0 ? Number(body.expires_in) : 3600;
  save(db, { access_enc: seal(key, body.access_token), ...(body.refresh_token ? { refresh_enc: seal(key, body.refresh_token) } : {}),
    expires_at: new Date(nowMs + secs * 1000).toISOString(), refresh_lock_until: null, ...extra });
}

/** A valid access token, renewed with the refresh token when it is about to run out; null when not connected. */
async function accessToken(db, { env = process.env, fetchImpl = globalThis.fetch, nowMs = Date.now(), sleep = (ms) => new Promise((res) => setTimeout(res, ms)) } = {}) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const r = row(db);
    if (!r || !r.refresh_enc) return null;
    const key = keyOf(db, env);
    const access = open(key, r.access_enc);
    if (access && r.expires_at && Date.parse(r.expires_at) - RENEW_BEFORE_MS > nowMs) return access;
    // several servers can share the database: only the one that takes the lock renews (LazyWait may replace the refresh token)
    const lockUntil = new Date(nowMs + 30e3).toISOString();
    const took = db.prepare('UPDATE lw_oauth SET refresh_lock_until=? WHERE id=? AND (refresh_lock_until IS NULL OR refresh_lock_until < ?)')
      .run(lockUntil, ROW, new Date(nowMs).toISOString()).changes;
    if (!took) { await sleep(1500); nowMs += 1500; continue; }
    // another server may have renewed it between the read above and the lock: read again under the lock
    const cur = row(db);
    if (!cur || !cur.refresh_enc) return null;
    const curAccess = open(key, cur.access_enc);
    if (curAccess && cur.expires_at && Date.parse(cur.expires_at) - RENEW_BEFORE_MS > nowMs) {
      save(db, { refresh_lock_until: null });
      return curAccess;
    }
    const refresh = open(key, cur.refresh_enc);
    if (!refresh) { forget(db, 'The stored LazyWait sign-in cannot be read (the key changed). Connect LazyWait again.'); return null; }
    const ep = await discover(fetchImpl, mcpUrl(env));
    const t = await postForm(fetchImpl, ep.token, { grant_type: 'refresh_token', refresh_token: refresh, client_id: cur.client_id, resource: mcpUrl(env) });
    if (t.ok && t.body.access_token) {
      storeTokens(db, key, t.body, nowMs, { last_ok_at: new Date(nowMs).toISOString(), last_error: null });
      return t.body.access_token;
    }
    if (t.status === 400 || t.status === 401) {   // invalid_grant: the sign-in was revoked or ran out
      // forget it only if it is still the sign-in that was refused (not one saved meanwhile by a new Connect)
      if (row(db)?.refresh_enc === cur.refresh_enc) forget(db, 'LazyWait ended the sign-in. Connect LazyWait again.');
      else { save(db, { refresh_lock_until: null }); continue; }
      return null;
    }
    save(db, { refresh_lock_until: null, last_error: `LazyWait could not renew the sign-in (${t.status})` });
    throw new LwAuthError(`LazyWait could not renew the sign-in (${t.status})`, 'LW_HTTP');
  }
  throw new LwAuthError('LazyWait sign-in is being renewed by another server; try again', 'LW_BUSY');
}

/** The access token was refused: make the next call renew it. */
function invalidate(db) { if (row(db)) save(db, { expires_at: new Date(0).toISOString() }); }

// The administrators hear about it at once: nothing new comes in from LazyWait until it is connected again. A notice that cannot
// be written never stops the sign-in work itself.
function tellAdmins(db, title, body) {
  try { const N = require('./notify'); N.notify(db, N.roleUsers(db, 'ADMIN'), { kind: 'REQUEST', title, body, link: '#/settings' }); } catch (e) { console.error('LazyWait notice failed:', e.message); }
}

/**
 * Called every minute. A sign-in that LazyWait ended is announced by forget() the moment it is seen. This covers the other case: LazyWait
 * is connected but does not answer. Two hourly readings failing one after the other are announced once; the next good one ends it.
 */
const DOWN = 'lw.down_told';
function watch(db, env = process.env) {
  if (!status(db, env).connected) return false;
  // a reading that was only slow (replaced by the next one, or not finished in time) says nothing about the connection
  const last = db.prepare(`SELECT status FROM lw_sync_runs WHERE kind='HOURLY' AND (status IN ('OK','PARTIAL') OR (status='FAILED'
    AND COALESCE(note,'') NOT IN ('Replaced by a later hourly pass','Not finished in time'))) ORDER BY id DESC LIMIT 2`).all();
  if (last[0] && last[0].status !== 'FAILED') { db.prepare('DELETE FROM app_meta WHERE key=?').run(DOWN); return false; }
  if (last.length < 2 || last.some((r) => r.status !== 'FAILED')) return false;
  if (!db.prepare('INSERT INTO app_meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO NOTHING').run(DOWN, new Date().toISOString()).changes) return false;
  tellAdmins(db, 'LazyWait is not answering', 'The last two hourly readings failed, so new sales are not coming in. The system keeps trying by itself.');
  return true;
}

function forget(db, why) {
  const was = connected(db);
  save(db, { access_enc: null, refresh_enc: null, expires_at: null, scope: null, connected_by: null, connected_at: null,
    refresh_lock_until: null, last_error: why || null });
  if (was && why) {   // not when the administrator disconnected it
    try { db.prepare('DELETE FROM app_meta WHERE key=?').run(DOWN); } catch { /* the notice matters more */ }
    tellAdmins(db, 'LazyWait is disconnected', 'New sales are not coming in. Open Settings and press Connect LazyWait.');
  }
}

async function disconnect(db, { env = process.env, fetchImpl = globalThis.fetch } = {}) {
  const r = row(db);
  if (r && r.refresh_enc) {
    try {
      const refresh = open(keyOf(db, env), r.refresh_enc);
      const ep = await discover(fetchImpl, mcpUrl(env));
      if (refresh && ep.revoke) await postForm(fetchImpl, ep.revoke, { token: refresh, token_type_hint: 'refresh_token', client_id: r.client_id });
    } catch { /* forgetting it here is what matters */ }
  }
  forget(db, null);
  return { ok: true };
}

/** For Settings: whether the server can reach LazyWait, and how. */
function status(db, env = process.env) {
  const viaEnv = !!(env.LW_MCP_URL && env.LW_MCP_TOKEN);
  const r = row(db);
  const by = r?.connected_by ? db.prepare('SELECT name FROM users WHERE id=?').get(r.connected_by) : null;
  return {
    connected: viaEnv || !!(r && r.refresh_enc),
    via: viaEnv ? 'key' : r && r.refresh_enc ? 'signin' : null,
    address: mcpUrl(env),
    connected_at: r?.connected_at || null,
    connected_by: by ? by.name : null,
    scope: r?.scope || null,
    last_ok_at: r?.last_ok_at || null,
    last_error: r?.last_error || null,
  };
}

module.exports = { watch, DEFAULT_MCP_URL, SCOPE, LwAuthError, mcpUrl, start, finish, accessToken, invalidate, disconnect, status, connected, discover, _seal: seal, _open: open, _keyOf: keyOf };
