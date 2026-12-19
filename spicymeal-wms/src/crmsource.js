'use strict';
// Customer insights: the one way this module reads LazyWait. Read-only by construction.
// Only the tools on ALLOWED can be asked for; anything else is refused before it reaches the transport.
// The transport is the ERP's own direct client (lwmcp.js, decision 1 = A), or a fake in tests.
// Responses are never logged. Customer names and cashier names are dropped by the caller before anything is stored.

const ALLOWED = Object.freeze(['list_branches', 'list_orders', 'get_order', 'get_sales_summary', 'get_refund_void_summary',
  'search_menu_items', 'list_campaigns', 'get_campaign_performance', 'list_discounts', 'get_discount_usage']);

class RefusedTool extends Error {
  constructor(tool) { super(`LazyWait tool “${String(tool).slice(0, 60)}” is not on the read-only list`); this.code = 'LW_TOOL_REFUSED'; }
}

function readOnly(transport) {
  if (!transport || typeof transport.call !== 'function') throw new Error('A LazyWait transport needs a call(tool, args) function');
  const call = async (tool, args = {}) => {
    if (typeof tool !== 'string' || !ALLOWED.includes(tool)) throw new RefusedTool(tool);
    return transport.call(tool, { ...args });
  };
  return Object.freeze({
    call,
    listBranches: () => call('list_branches'),
    listOrdersPage: (day, branchId, cursor) => call('list_orders', { from: day, to: day, branch_id: branchId, limit: 100, ...(cursor ? { cursor } : {}) }),
    getOrder: (orderRef) => call('get_order', { order_ref: orderRef }),
    salesSummary: (day, branchId) => call('get_sales_summary', { from: day, to: day, branch_id: branchId }),
    menuPage: (args) => call('search_menu_items', { limit: 100, ...args }),
    whatsappCampaigns: (from, to, cursor) => call('list_campaigns', { channel: 'whatsapp', from, to, limit: 100, ...(cursor ? { cursor } : {}) }),
    discountUsage: (from, to) => call('get_discount_usage', { from, to }),
  });
}

/** Retries a transient error with backoff; a refused tool is never retried. */
async function withRetry(fn, { tries = 4, waitMs = 2000, sleep = (ms) => new Promise((r) => setTimeout(r, ms)) } = {}) {
  let last;
  for (let i = 0; i < tries; i++) {
    try { return await fn(); } catch (e) {
      if (e instanceof RefusedTool || e.code === 'LW_AUTH') throw e;
      last = e;
      if (i < tries - 1) await sleep(waitMs * 2 ** i);
    }
  }
  throw last;
}

/** The read-only source for this server (direct LazyWait client), or null when LW_MCP_URL / LW_MCP_TOKEN are not set. */
function fromEnv(env = process.env) {
  const LM = require('./lwmcp');
  if (!LM.configured(env)) return null;
  return readOnly(LM.transport({ url: env.LW_MCP_URL, token: env.LW_MCP_TOKEN }));
}

module.exports = { ALLOWED, RefusedTool, readOnly, withRetry, fromEnv };
