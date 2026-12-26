'use strict';
// Where the menu screens' pictures and videos are kept when the server has a file storage: a private bucket in the
// ERP's own Supabase project. The parts of a file (3 MB each, see src/menuscreens.js) are objects in that bucket, and
// a TV downloads them straight from Supabase with links that stop working after a while, so videos pass through
// neither the database nor the Vercel function.
//
// Server environment only, never in code, the database, logs or screens:
//   MS_STORAGE_URL   the project's https://<ref>.supabase.co address
//   MS_STORAGE_KEY   a secret (service) key of that project
//   MS_STORAGE_BUCKET   optional, the bucket's name (menu-screens); the server makes the bucket, private, on first use
// Without the first two, files stay where they were (src/filestore.js). Answers are never logged.
const { AppError } = require('./services');

const BUCKET = 'menu-screens';
const DOWN = 'The file storage did not answer. Try again in a moment.';

function configured(env = process.env) {
  return !!(env.MS_STORAGE_URL && env.MS_STORAGE_KEY);
}

const safe = (p) => {
  const s = String(p || '');
  if (!/^[a-z0-9/._-]+$/i.test(s) || s.includes('..') || s.startsWith('/') || s.endsWith('/')) throw new AppError(400, 'Invalid file name');
  return s;
};
const chunks = (list, n) => { const out = []; for (let i = 0; i < list.length; i += n) out.push(list.slice(i, i + n)); return out; };

function client({ url, key, bucket = BUCKET, fetchImpl = globalThis.fetch, timeoutMs = 25e3 } = {}) {
  const base = String(url || '').replace(/\/+$/, '');
  if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(base)) throw new AppError(503, 'MS_STORAGE_URL must be the https://<ref>.supabase.co address of the Supabase project');
  if (!key) throw new AppError(503, 'MS_STORAGE_KEY is missing on the server');
  if (!/^[a-z0-9][a-z0-9-]{1,40}$/.test(bucket)) throw new AppError(503, 'MS_STORAGE_BUCKET may only have small letters, digits and dashes');
  const api = `${base}/storage/v1`;

  async function call(method, path, { json, raw, type, headers } = {}) {
    let res;
    try {
      res = await fetchImpl(api + path, { method, signal: AbortSignal.timeout(timeoutMs), body: raw ?? (json ? JSON.stringify(json) : undefined),
        headers: { apikey: key, Authorization: `Bearer ${key}`, ...(raw ? { 'Content-Type': type || 'application/octet-stream' } : json ? { 'Content-Type': 'application/json' } : {}), ...headers } });
    } catch { throw new AppError(502, DOWN); }
    if (res.status === 401 || res.status === 403) throw new AppError(503, 'The file storage refused the server\'s key. Check MS_STORAGE_KEY.');
    return res;
  }
  // what went wrong, as the storage says it (a short text; never the key)
  const why = async (res) => { try { const j = await res.json(); return String(j.message || j.error || '').slice(0, 200); } catch { return ''; } };
  const noBucket = (res, msg) => (res.status === 404 || res.status === 400) && /bucket not found/i.test(msg);

  /** Makes the bucket (private) when it is not there yet. */
  async function ensureBucket() {
    const res = await call('POST', '/bucket', { json: { id: bucket, name: bucket, public: false } });
    if (res.ok) return true;
    const msg = await why(res);
    if (res.status === 409 || /already exists|duplicate/i.test(msg)) return false;
    throw new AppError(502, `The file storage could not make its bucket${msg ? `: ${msg}` : ''}`);
  }

  /** Keeps a file; one already there under the same name is replaced (a part sent twice is the same part).
   *  `fresh` is for a file that is written again under the same name: nothing on the way may keep an old copy. */
  async function put(path, buf, type, { fresh = false } = {}) {
    const p = safe(path);
    for (let turn = 0; ; turn += 1) {
      const res = await call('POST', `/object/${bucket}/${p}`, { raw: buf, type, headers: { 'x-upsert': 'true', 'cache-control': fresh ? 'no-cache' : 'max-age=31536000' } });
      if (res.ok) return;
      const msg = await why(res);
      if (turn === 0 && noBucket(res, msg)) { await ensureBucket(); continue; }
      throw new AppError(res.status === 413 ? 413 : 502, res.status === 413 ? 'The file storage refused this part as too big' : `The file could not be kept${msg ? `: ${msg}` : ''}`);
    }
  }

  /** The bytes of a file, or null when it is not there. */
  async function get(path) {
    const res = await call('GET', `/object/${bucket}/${safe(path)}`);
    if (res.ok) return Buffer.from(await res.arrayBuffer());
    if (res.status === 404 || res.status === 400) return null;
    throw new AppError(502, DOWN);
  }

  /** Deletes files. One that is already gone is not an error. */
  async function remove(paths) {
    for (const part of chunks(paths.map(safe), 100)) {
      const res = await call('DELETE', `/object/${bucket}`, { json: { prefixes: part } });
      if (res.ok) continue;
      const msg = await why(res);
      if (noBucket(res, msg)) return;
      throw new AppError(502, `The files could not be removed from the storage${msg ? `: ${msg}` : ''}`);
    }
  }

  /** Download links that work for `seconds`, by file name. A file that is missing has no link. */
  async function sign(paths, seconds) {
    const out = {};
    const expiresIn = Math.max(60, Math.round(Number(seconds) || 0));
    for (const part of chunks([...new Set(paths.map(safe))], 200)) {
      const res = await call('POST', `/object/sign/${bucket}`, { json: { expiresIn, paths: part } });
      if (!res.ok) { const msg = await why(res); if (noBucket(res, msg)) continue; throw new AppError(502, DOWN); }
      const rows = await res.json().catch(() => []);
      for (const r of Array.isArray(rows) ? rows : []) {
        const rel = r && !r.error && (r.signedURL || r.signedUrl);
        if (rel && typeof r.path === 'string') out[r.path] = /^https:\/\//.test(rel) ? rel : `${api}${rel.startsWith('/') ? '' : '/'}${rel}`;
      }
    }
    return out;
  }

  return { bucket, put, get, remove, sign, ensureBucket };
}

let shared = null;
/** The storage of this server, or null when it has none (files then stay in src/filestore.js). */
function fromEnv(env = process.env) {
  if (!configured(env)) return null;
  const k = [env.MS_STORAGE_URL, env.MS_STORAGE_KEY, env.MS_STORAGE_BUCKET || ''].join('\n');
  if (!shared || shared.k !== k) shared = { k, c: client({ url: env.MS_STORAGE_URL, key: env.MS_STORAGE_KEY, bucket: env.MS_STORAGE_BUCKET || BUCKET }) };
  return shared.c;
}

module.exports = { configured, client, fromEnv, BUCKET };
