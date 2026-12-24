'use strict';
// Changes in the Spicy Meal App, made from the ERP (owner decision 20 Dec 2026).
//
// The app's own actions (change an order's status, pause an item, pause delivery, ...) are database functions that check
// for a signed-in app administrator who has passed the authenticator step (is_admin(): role admin AND AAL2). The ERP
// therefore signs in to the app as ONE dedicated app administrator account, "ERP", exactly like a person would:
// password, then the 6-digit authenticator code, which the server computes itself from the account's authenticator secret.
// Every app rule (refunds, loyalty points, POS resend, the app's change log) then runs unchanged; the app records "ERP"
// as the actor and the ERP's own change log records which ERP person asked.
//
// Server environment only, never in code, the database, logs or screens:
//   SMA_SUPABASE_URL        the app's https://<ref>.supabase.co address (also used for reading)
//   SMA_SERVICE_ROLE_KEY    sent only as the "apikey" header that Supabase requires on every call; the account's own
//                           session token decides what the call may do
//   SMA_ERP_EMAIL           the ERP account's sign-in email in the app
//   SMA_ERP_PASSWORD        its password
//   SMA_ERP_TOTP_SECRET     its authenticator secret (the base32 text shown when the authenticator was set up)
// Answers are never logged.

const crypto = require('node:crypto');
const { SmaError } = require('./smaclient');

function configured(env = process.env) {
  return !!(env.SMA_SUPABASE_URL && env.SMA_SERVICE_ROLE_KEY && env.SMA_ERP_EMAIL && env.SMA_ERP_PASSWORD && env.SMA_ERP_TOTP_SECRET);
}

/** RFC 4648 base32 (spaces and padding ignored) to bytes. */
function base32(text) {
  const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const s = String(text || '').toUpperCase().replace(/[\s=-]/g, '');
  let bits = 0, value = 0;
  const out = [];
  for (const ch of s) {
    const i = A.indexOf(ch);
    if (i < 0) throw new SmaError(503, 'SMA_ERP_TOTP_SECRET is not a valid authenticator secret');
    value = (value << 5) | i; bits += 5;
    if (bits >= 8) { out.push((value >>> (bits - 8)) & 255); bits -= 8; }
  }
  return Buffer.from(out);
}

/** RFC 6238 time-based code: 6 digits, 30-second steps, HMAC-SHA1 (what Supabase authenticators use). */
function totp(secret, now = Date.now(), step = 30, digits = 6) {
  const key = base32(secret);
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(now / 1000 / step)));
  const h = crypto.createHmac('sha1', key).update(counter).digest();
  const o = h[h.length - 1] & 15;
  const n = ((h[o] & 127) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3];
  return String(n % 10 ** digits).padStart(digits, '0');
}

/** A signed-in ERP session in the app, kept until a minute before it ends, then made again. */
function session({ url, apikey, email, password, secret, fetchImpl = globalThis.fetch, now = Date.now, timeoutMs = 20e3 } = {}) {
  if (!url || !apikey || !email || !password || !secret) {
    throw new SmaError(503, 'Changes in the Spicy Meal App are not set up yet: the ERP account (SMA_ERP_EMAIL, SMA_ERP_PASSWORD, SMA_ERP_TOTP_SECRET) is needed on the server');
  }
  const base = String(url).replace(/\/+$/, '');
  if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(base)) throw new SmaError(503, 'SMA_SUPABASE_URL must be the app\'s https://<ref>.supabase.co address');
  let token = null, until = 0, pending = null;

  /** One request to the app. `raw` (a Buffer) is sent as it is, with its own Content-Type; otherwise `body` as JSON. */
  async function send(method, path, { body, raw, type, headers = {}, bearer } = {}) {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), timeoutMs);
    let res, text;
    try {
      res = await fetchImpl(`${base}${path}`, { method, signal: ctl.signal,
        headers: { apikey, 'Content-Type': raw ? type : 'application/json', Accept: 'application/json', ...headers, ...(bearer ? { Authorization: `Bearer ${bearer}` } : {}) },
        body: method === 'GET' ? undefined : raw || JSON.stringify(body ?? {}) });
      text = await res.text(); // still inside the timeout
    } catch (e) {
      throw new SmaError(502, e?.name === 'AbortError' ? 'The Spicy Meal App did not answer in time' : 'Could not reach the Spicy Meal App');
    } finally { clearTimeout(t); }
    let data = null;
    try { data = text ? JSON.parse(text) : null; } catch { data = null; }
    return { ok: res.ok, status: res.status, data };
  }
  const call = (path, body, bearer) => send('POST', path, { body, bearer });

  async function signIn() {
    const pw = await call('/auth/v1/token?grant_type=password', { email, password });
    if (!pw.ok || !pw.data?.access_token) throw new SmaError(502, 'The Spicy Meal App refused the ERP account\'s sign-in. Check SMA_ERP_EMAIL and SMA_ERP_PASSWORD.');
    const factors = (pw.data.user?.factors || []).filter((f) => f.factor_type === 'totp' && f.status === 'verified');
    if (factors.length !== 1) throw new SmaError(502, 'The ERP account in the Spicy Meal App must have exactly one confirmed authenticator');
    const fid = encodeURIComponent(factors[0].id);
    const ch = await call(`/auth/v1/factors/${fid}/challenge`, {}, pw.data.access_token);
    if (!ch.ok || !ch.data?.id) throw new SmaError(502, 'The Spicy Meal App refused the ERP account\'s authenticator step');
    const ok = await call(`/auth/v1/factors/${fid}/verify`, { challenge_id: ch.data.id, code: totp(secret, now()) }, pw.data.access_token);
    if (!ok.ok || !ok.data?.access_token) throw new SmaError(502, 'The Spicy Meal App did not accept the ERP account\'s authenticator code. Check SMA_ERP_TOTP_SECRET.');
    token = ok.data.access_token;
    until = now() + Math.max(60, Number(ok.data.expires_in) || 3600) * 1000 - 60e3;
  }
  async function ready() {
    if (token && now() < until) return token;
    if (!pending) pending = signIn().finally(() => { pending = null; });
    await pending;
    return token;
  }

  /** A request as the ERP account; when the session ended early it signs in once more. The app's refusal is passed on. */
  async function authed(method, path, opts = {}) {
    let r = await send(method, path, { ...opts, bearer: await ready() });
    if (r.status === 401) { token = null; r = await send(method, path, { ...opts, bearer: await ready() }); }
    if (!r.ok) {
      // the app's own refusal ("Only admins may ...", "This order is cancelled", ...) is shown as it is: it is meant for staff
      const said = typeof r.data?.message === 'string' ? r.data.message : r.data?.error; // database actions say "message", the app's server functions "error"
      const msg = typeof said === 'string' && said.length < 300 ? said : `The Spicy Meal App refused the change (${r.status})`;
      const e = new SmaError(r.status === 403 || r.status === 401 ? 403 : 409, msg);
      e.dbCode = typeof r.data?.code === 'string' ? r.data.code : null; // the database's own code (23503: still used), for a clearer message
      throw e;
    }
    return r.data;
  }

  /** Calls one of the app's database actions (POST /rest/v1/rpc/<name>) as the ERP account. */
  async function rpc(name, args) {
    if (!/^[a-z_]+$/.test(name)) throw new SmaError(400, 'Invalid action');
    return authed('POST', `/rest/v1/rpc/${name}`, { body: args });
  }

  /** Calls one of the app's server functions (POST /functions/v1/<name>) as the ERP account. */
  async function fn(name, body) {
    if (!/^[a-z-]+$/.test(name)) throw new SmaError(400, 'Invalid action');
    return authed('POST', `/functions/v1/${name}`, { body });
  }

  /** Reads or writes one of the app's tables as the ERP account, so the app's own row rules (admin only) still apply.
   *  `query` is an object of PostgREST parameters, already made safe by the caller. Writes return the changed rows. */
  async function rest(method, table, { query = {}, body } = {}) {
    if (!/^[a-z_]+$/.test(table) || !['GET', 'POST', 'PATCH', 'DELETE'].includes(method)) throw new SmaError(400, 'Invalid table');
    const q = new URLSearchParams(query).toString();
    return authed(method, `/rest/v1/${table}${q ? `?${q}` : ''}`, { body, headers: method === 'GET' ? {} : { Prefer: 'return=representation' } });
  }

  /** Stores a file in one of the app's public storage buckets as the ERP account; never replaces a file already there. */
  async function upload(bucket, path, raw, type) {
    if (!/^[a-z-]+$/.test(bucket) || !/^[a-z0-9/._-]+$/i.test(path) || path.includes('..')) throw new SmaError(400, 'Invalid file name');
    await authed('POST', `/storage/v1/object/${bucket}/${path}`, { raw, type, headers: { 'x-upsert': 'false', 'cache-control': '31536000' } });
    return `${base}/storage/v1/object/public/${bucket}/${path}`;
  }
  /** Deletes files from one of the app's storage buckets as the ERP account. */
  async function remove(bucket, paths) {
    if (!/^[a-z-]+$/.test(bucket)) throw new SmaError(400, 'Invalid file name');
    return authed('DELETE', `/storage/v1/object/${bucket}`, { body: { prefixes: paths } });
  }
  /** The file's path in this bucket when `url` is one of the app's own public files there; otherwise null. */
  function pathOf(bucket, url) {
    const marker = `${base}/storage/v1/object/public/${bucket}/`;
    const u = String(url || '').split(/[?#]/)[0];
    return u.startsWith(marker) && u.length > marker.length ? u.slice(marker.length) : null;
  }
  return { rpc, fn, rest, upload, remove, pathOf, totp: () => totp(secret, now()) };
}

let shared = null;
function fromEnv(env = process.env) {
  const k = [env.SMA_SUPABASE_URL, env.SMA_SERVICE_ROLE_KEY, env.SMA_ERP_EMAIL, env.SMA_ERP_PASSWORD, env.SMA_ERP_TOTP_SECRET].join('\n');
  if (!shared || shared.k !== k) {
    shared = { k, s: configured(env) ? session({ url: env.SMA_SUPABASE_URL, apikey: env.SMA_SERVICE_ROLE_KEY, email: env.SMA_ERP_EMAIL, password: env.SMA_ERP_PASSWORD, secret: env.SMA_ERP_TOTP_SECRET }) : null };
  }
  if (!shared.s) return session({});
  return shared.s;
}

module.exports = { configured, session, fromEnv, totp, base32 };
