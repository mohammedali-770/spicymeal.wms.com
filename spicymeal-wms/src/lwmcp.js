'use strict';
// A direct, read-only client of the LazyWait connector's server (decision D2: the ERP calls LazyWait itself).
//
// It speaks MCP over HTTP (JSON-RPC: initialize, then tools/call). How it signs in:
//   - the administrator's "Connect LazyWait" sign-in in Settings (lwauth.js): read scope only, renewed automatically,
//     kept encrypted in the database. This is the normal way: LazyWait gives no fixed key.
//   - or, if LazyWait ever gives one, a fixed key from the server's environment (never from code, logs or the screens):
//       LW_MCP_URL     the address of LazyWait's server (default https://apiv2.lazywait.com/mcp)
//       LW_MCP_TOKEN   a read-only access key (sent as a Bearer token)
// The transport itself is wrapped by lwsource.readOnly(), which refuses every tool that is not on the read-only list.
// Responses are never logged.

const LW = require('./lwsource');

const AUTH = require('./lwauth');

/** Whether this server can reach LazyWait: a fixed key in the environment, or the administrator's sign-in (pass db). */
function configured(env = process.env, db = null) {
  if (env.LW_MCP_URL && env.LW_MCP_TOKEN) return true;
  try { return !!db && AUTH.connected(db); } catch { return false; }
}

/** Reads a JSON-RPC answer that came back either as JSON or as an event stream. */
async function readAnswer(res, id) {
  const type = String(res.headers.get('content-type') || '');
  const body = await res.text();
  if (!type.includes('text/event-stream')) return body ? JSON.parse(body) : null;
  for (const block of body.split(/\r?\n\r?\n/)) {
    const data = block.split(/\r?\n/).filter((l) => l.startsWith('data:')).map((l) => l.slice(5).trimStart()).join('\n');
    if (!data) continue;
    const msg = JSON.parse(data);
    if (msg && msg.id === id) return msg;
  }
  return null;
}

// token: a fixed key, or getToken: an async function giving the current access token (null = not connected);
// onAuthFail: called once when LazyWait refuses the token, before one retry with a fresh one.
function transport({ url, token, getToken = null, onAuthFail = null, fetchImpl = globalThis.fetch, timeoutMs = 60e3 } = {}) {
  if (!url || (!token && !getToken)) throw new Error('LazyWait is not set up: connect LazyWait in Settings');
  let session = null, nextId = 1, ready = null, bearer = null;
  async function rpc(method, params, { notify = false } = {}) {
    const id = notify ? undefined : nextId++;
    const headers = { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', Authorization: `Bearer ${bearer}` };
    if (session) headers['Mcp-Session-Id'] = session;
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), timeoutMs);
    let res;
    try {
      res = await fetchImpl(url, { method: 'POST', headers, body: JSON.stringify({ jsonrpc: '2.0', method, ...(params ? { params } : {}), ...(notify ? {} : { id }) }), signal: ctl.signal });
    } finally { clearTimeout(t); }
    if (res.headers.get('mcp-session-id')) session = res.headers.get('mcp-session-id');
    if (res.status === 401 || res.status === 403) throw Object.assign(new Error('LazyWait refused the ERP\'s access key'), { code: 'LW_AUTH' });
    if (!res.ok && !(notify && res.status === 202)) throw Object.assign(new Error(`LazyWait answered ${res.status}`), { code: 'LW_HTTP' });
    if (notify) return null;
    const msg = await readAnswer(res, id);
    if (!msg) throw Object.assign(new Error('LazyWait sent no answer'), { code: 'LW_EMPTY' });
    if (msg.error) throw Object.assign(new Error(`LazyWait error: ${String(msg.error.message || '').slice(0, 120)}`), { code: 'LW_RPC' });
    return msg.result;
  }
  async function init() {
    bearer = token || await getToken();
    if (!bearer) throw Object.assign(new Error('LazyWait is not connected: connect it in Settings'), { code: 'LW_NOT_CONNECTED' });
    session = null;
    await rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'spicymeal-erp', version: '1' } });
    await rpc('notifications/initialized', null, { notify: true });
  }
  return {
    async call(tool, args) {
      const once = async () => {
        if (getToken && ready) {
          // the administrator may have connected again (another account) or disconnected: follow the stored sign-in
          const now = await getToken();
          if (!now) { ready = null; throw Object.assign(new Error('LazyWait is not connected: connect it in Settings'), { code: 'LW_NOT_CONNECTED' }); }
          if (now !== bearer) ready = null;
        }
        ready ||= init().catch((e) => { ready = null; throw e; });
        await ready;
        return rpc('tools/call', { name: tool, arguments: args || {} });
      };
      let result;
      try { result = await once(); } catch (e) {
        if (e.code !== 'LW_AUTH' || !getToken) throw e;
        // the access token ran out or was revoked: renew it and start a new session, once
        ready = null;
        if (onAuthFail) await onAuthFail();
        result = await once();
      }
      if (result?.isError) {
        const t = (result.content || []).map((c) => c.text || '').join(' ');
        throw Object.assign(new Error(`LazyWait could not answer ${tool}: ${t.slice(0, 120)}`), { code: 'LW_TOOL' });
      }
      if (result?.structuredContent) return result.structuredContent;
      const text = (result?.content || []).filter((c) => c.type === 'text').map((c) => c.text).join('');
      return text ? JSON.parse(text) : null;
    },
  };
}

/** The raw transport for this server: the fixed key when set, else the administrator's sign-in kept in db. Null when neither. */
function transportFor(env = process.env, db = null, { fetchImpl = globalThis.fetch } = {}) {
  if (env.LW_MCP_URL && env.LW_MCP_TOKEN) return transport({ url: env.LW_MCP_URL, token: env.LW_MCP_TOKEN, fetchImpl });
  if (!db) return null;
  return transport({ url: AUTH.mcpUrl(env), fetchImpl,
    getToken: () => AUTH.accessToken(db, { env, fetchImpl }), onAuthFail: () => AUTH.invalidate(db) });
}

/** The read-only LazyWait source for this server, or null when it is not set up. With db, it signs in with the stored sign-in;
 *  the token is read on each new session, so a source made before the administrator connects starts working once they do. */
function fromEnv(env = process.env, db = null) {
  if (!configured(env, db) && !db) return null;
  const t = transportFor(env, db);
  return t ? LW.readOnly(t) : null;
}

module.exports = { configured, transport, transportFor, fromEnv };
