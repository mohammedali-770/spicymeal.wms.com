'use strict';
// A direct, read-only client of the LazyWait connector's server (decision D2: the ERP calls LazyWait itself).
//
// It speaks MCP over HTTP (JSON-RPC: initialize, then tools/call). The address and the access key come only from the server's
// environment, never from code, the database, logs or the screens:
//   LW_MCP_URL     the address LazyWait gives for the ERP
//   LW_MCP_TOKEN   the ERP's read-only access key (sent as a Bearer token)
// The transport itself is wrapped by lwsource.readOnly(), which refuses every tool that is not on the read-only list.
// Responses are never logged.

const LW = require('./lwsource');

function configured(env = process.env) {
  return !!(env.LW_MCP_URL && env.LW_MCP_TOKEN);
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

function transport({ url, token, fetchImpl = globalThis.fetch, timeoutMs = 60e3 } = {}) {
  if (!url || !token) throw new Error('LazyWait is not set up: LW_MCP_URL and LW_MCP_TOKEN are needed');
  let session = null, nextId = 1, ready = null;
  async function rpc(method, params, { notify = false } = {}) {
    const id = notify ? undefined : nextId++;
    const headers = { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', Authorization: `Bearer ${token}` };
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
    await rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'spicymeal-erp', version: '1' } });
    await rpc('notifications/initialized', null, { notify: true });
  }
  return {
    async call(tool, args) {
      ready ||= init().catch((e) => { ready = null; throw e; });
      await ready;
      const result = await rpc('tools/call', { name: tool, arguments: args || {} });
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

/** The read-only LazyWait source for this server, or null when it is not set up. */
function fromEnv(env = process.env) {
  if (!configured(env)) return null;
  return LW.readOnly(transport({ url: env.LW_MCP_URL, token: env.LW_MCP_TOKEN }));
}

module.exports = { configured, transport, fromEnv };
