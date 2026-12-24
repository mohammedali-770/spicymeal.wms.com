'use strict';
// Delivery drivers (LazyWait): the one way this module reads LazyWait. Read-only by construction.
//
// LazyWait tools that are not read-only change live data the business uses straight away (prices on the tills and delivery apps),
// so a source may only ever be asked for the tools on ALLOWED. Anything else is refused here, before it reaches the transport.
//
// A transport is whatever actually reaches LazyWait: today a Claude scheduled task with the LazyWait connector (it sends files
// or pushes to the ERP), later perhaps a direct client of LazyWait (decision D2). Every transport is wrapped by readOnly().
// Responses are cleaned of personal data (customer name / phone, cashier name …) by the caller with dtrules.cleanOrder before
// anything is stored, and raw responses are never logged.

const ALLOWED = Object.freeze(['list_branches', 'list_orders', 'get_order', 'get_channel_sales', 'get_delivery_kpis',
  'get_driver_roster_summary', 'get_driver_rating_summary',
  'get_sales_summary', 'search_menu_items',     // Sales Intelligence: the day check and the menu
  'get_payment_mix', 'get_top_items', 'get_daily_closing_report',   // Till Sales: a branch's day and its till closings (lwdays.js)
  'list_discounts',                              // the branch POS: LazyWait's discounts, to fill the till's discount list
  'list_terminals', 'get_einvoice_status', 'list_einvoice_failures']);   // Tills & Licences: the tills and the e-invoice counts (lwwatch.js)

class RefusedTool extends Error {
  constructor(tool) { super(`LazyWait tool “${String(tool).slice(0, 60)}” is not on the read-only list`); this.code = 'LW_TOOL_REFUSED'; }
}

/** Wraps a transport ({ call(tool, args) → Promise }) so that only the read-only tools can be called. */
function readOnly(transport) {
  if (!transport || typeof transport.call !== 'function') throw new Error('A LazyWait transport needs a call(tool, args) function');
  const call = async (tool, args = {}) => {
    if (typeof tool !== 'string' || !ALLOWED.includes(tool)) throw new RefusedTool(tool);
    return transport.call(tool, { ...args });
  };
  return Object.freeze({
    call,
    listBranches: () => call('list_branches'),
    listOrdersPage: (from, to, cursor, branchId) => call('list_orders', { from, to, limit: 100, ...(cursor ? { cursor } : {}), ...(branchId ? { branch_id: branchId } : {}) }),
    getOrder: (orderRef) => call('get_order', { order_ref: orderRef }),
    channelSales: (from, to, branchId) => call('get_channel_sales', { from, to, ...(branchId ? { branch_id: branchId } : {}) }),
    deliveryKpis: (from, to, branchId) => call('get_delivery_kpis', { from, to, ...(branchId ? { branch_id: branchId } : {}) }),
    salesSummary: (from, to, branchId) => call('get_sales_summary', { from, to, ...(branchId ? { branch_id: branchId } : {}) }),
    paymentMix: (from, to, branchId) => call('get_payment_mix', { from, to, ...(branchId ? { branch_id: branchId } : {}) }),
    topItems: (from, to, branchId, limit = 20) => call('get_top_items', { from, to, limit, ...(branchId ? { branch_id: branchId } : {}) }),
    closingReport: (date, branchId) => call('get_daily_closing_report', { date, ...(branchId ? { branch_id: branchId } : {}) }),
    searchMenu: (args = {}) => call('search_menu_items', { limit: 100, ...args }),
    listDiscounts: (args = {}) => call('list_discounts', { limit: 100, ...args }),
    listTerminals: (branchId) => call('list_terminals', branchId ? { branch_id: branchId } : {}),
    einvoiceStatus: (from, to) => call('get_einvoice_status', { from, to }),
    einvoiceFailures: (from, to, cursor) => call('list_einvoice_failures', { from, to, limit: 100, ...(cursor ? { cursor } : {}) }),
  });
}

/** Retries a transient LazyWait error ("could not read this data right now") with backoff, then gives up. */
async function withRetry(fn, { tries = 3, waitMs = 2000, sleep = (ms) => new Promise((r) => setTimeout(r, ms)) } = {}) {
  let last;
  for (let i = 0; i < tries; i++) {
    try { return await fn(); } catch (e) {
      if (e instanceof RefusedTool) throw e;
      last = e;
      if (i < tries - 1) await sleep(waitMs * 2 ** i);
    }
  }
  throw last;
}

module.exports = { ALLOWED, RefusedTool, readOnly, withRetry };
