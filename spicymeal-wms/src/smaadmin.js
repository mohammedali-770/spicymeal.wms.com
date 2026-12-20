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

  async function call(path, body, bearer) {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), timeoutMs);
    let res, text;
    try {
      res = await fetchImpl(`${base}${path}`, { method: 'POST', signal: ctl.signal,
        headers: { apikey, 'Content-Type': 'application/json', Accept: 'application/json', ...(bearer ? { Authorization: `Bearer ${bearer}` } : {}) },
        body: JSON.stringify(body ?? {}) });
      text = await res.text(); // still inside the timeout
    } catch (e) {
      throw new SmaError(502, e?.name === 'AbortError' ? 'The Spicy Meal App did not answer in time' : 'Could not reach the Spicy Meal App');
    } finally { clearTimeout(t); }
    let data = null;
    try { data = text ? JSON.parse(text) : null; } catch { data = null; }
    return { ok: res.ok, status: res.status, data };
  }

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

  /** Calls one of the app's database actions (POST /rest/v1/rpc/<name>) as the ERP account. */
  async function rpc(name, args) {
    if (!/^[a-z_]+$/.test(name)) throw new SmaError(400, 'Invalid action');
    let r = await call(`/rest/v1/rpc/${name}`, args, await ready());
    if (r.status === 401) { token = null; r = await call(`/rest/v1/rpc/${name}`, args, await ready()); } // the session ended early: once more
    if (!r.ok) {
      // the app's own refusal ("Only admins may ...", "This order is cancelled", ...) is shown as it is: it is meant for staff
      const msg = typeof r.data?.message === 'string' && r.data.message.length < 300 ? r.data.message : `The Spicy Meal App refused the change (${r.status})`;
      throw new SmaError(r.status === 403 || r.status === 401 ? 403 : 409, msg);
    }
    return r.data;
  }
  return { rpc, totp: () => totp(secret, now()) };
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
