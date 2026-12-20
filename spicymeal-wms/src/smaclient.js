'use strict';
// The Spicy Meal App (the customer ordering app, repository mohammedali-770/SMA) seen from the ERP.
//
// The ERP server reads the app's Supabase database itself, over its REST interface, with the app's service key.
// The address and the key come only from the server's environment, never from code, the database, logs or screens:
//   SMA_SUPABASE_URL           the app's Supabase address, e.g. https://<ref>.supabase.co
//   SMA_SERVICE_ROLE_KEY       the app's service key (secret)
// Without both, every Spicy Meal App screen says the connection is not set up; nothing else in the ERP changes.
//
// This file only READS. The app's own actions (changing an order's status, pausing an item, ...) check for a signed-in
// app administrator, so edits come in a later step through the app's own rules, never by writing its tables here.
// Answers are never logged.

const { AppError } = require('./services');
/** An error the screens show as it is (same class as every other ERP error). */
class SmaError extends AppError {}

function configured(env = process.env) {
  return !!(env.SMA_SUPABASE_URL && env.SMA_SERVICE_ROLE_KEY);
}

/** A PostgREST filter value is put in the query string; only plain words, numbers, dates and ids are let through. */
const SAFE = /^[\p{L}\p{N} _.:+@\-]*$/u;
function safe(v) {
  const s = String(v ?? '');
  if (!SAFE.test(s) || s.length > 120) throw new SmaError(400, 'Invalid filter');
  return s;
}

function client({ url, key, fetchImpl = globalThis.fetch, timeoutMs = 20e3 } = {}) {
  if (!url || !key) throw new SmaError(503, 'The Spicy Meal App is not connected yet: SMA_SUPABASE_URL and SMA_SERVICE_ROLE_KEY are needed on the server');
  const base = String(url).replace(/\/+$/, '');
  if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(base)) throw new SmaError(503, 'SMA_SUPABASE_URL must be the app\'s https://<ref>.supabase.co address');
  /** GET /rest/v1/<table>?<params>. `params` is an object of PostgREST query parameters, already made safe by the caller. */
  async function select(table, params = {}, { count = false } = {}) {
    if (!/^[a-z_]+$/.test(table)) throw new SmaError(400, 'Invalid table');
    const q = new URLSearchParams(params).toString();
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), timeoutMs);
    let res, rows;
    try {
      res = await fetchImpl(`${base}/rest/v1/${table}${q ? `?${q}` : ''}`, {
        method: 'GET', signal: ctl.signal,
        headers: { apikey: key, Authorization: `Bearer ${key}`, Accept: 'application/json', ...(count ? { Prefer: 'count=exact' } : {}) },
      });
      if (!res.ok) throw new SmaError(502, `The Spicy Meal App refused the request (${res.status})`);
      rows = await res.json(); // still inside the timeout: a stalled body is cut off too
    } catch (e) {
      if (e instanceof SmaError) throw e;
      throw new SmaError(502, e?.name === 'AbortError' ? 'The Spicy Meal App did not answer in time' : 'Could not reach the Spicy Meal App');
    } finally { clearTimeout(t); }
    if (!count) return rows;
    const total = Number(String(res.headers.get('content-range') || '').split('/')[1]);
    return { rows, total: Number.isFinite(total) ? total : rows.length };
  }
  return { select };
}

let shared = null;
function fromEnv(env = process.env) {
  if (!configured(env)) return client({});
  if (!shared || shared.url !== env.SMA_SUPABASE_URL || shared.key !== env.SMA_SERVICE_ROLE_KEY) {
    shared = { url: env.SMA_SUPABASE_URL, key: env.SMA_SERVICE_ROLE_KEY, c: client({ url: env.SMA_SUPABASE_URL, key: env.SMA_SERVICE_ROLE_KEY }) };
  }
  return shared.c;
}

module.exports = { SmaError, configured, client, fromEnv, safe };
