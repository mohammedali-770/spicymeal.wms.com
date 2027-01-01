'use strict';
/* SpicyMeal ERP — single-page frontend (no build step). */

// ───────────────────────── helpers ─────────────────────────
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const n0 = (v) => (v === null || v === undefined || v === '' ? '—' : Number(v).toLocaleString('en-US'));
const fmtDate = (d) => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}` : '—');
// Riyadh calendar date (UTC+3, no daylight saving) of a stored UTC timestamp.
const dayOf = (iso) => (iso ? new Date(Date.parse(iso) + 3 * 3600e3).toISOString().slice(0, 10) : '');
const fmtTime = (iso) => (iso ? new Date(iso).toLocaleString('en-GB', { timeZone: 'Asia/Riyadh', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—');
const STATUS_LABEL = { DRAFT: 'Draft', SUBMITTED: 'Submitted', ACCEPTED: 'Accepted', ASSIGNED: 'Assigned', DISPATCHED: 'Dispatched', RECEIVED: 'Received', REJECTED: 'Rejected' };
const urgentBadge = (o) => (o?.urgent ? ' <span class="badge b-URGENT">Urgent</span>' : '');
// a branch reads the car's progress, not the warehouse's words for it
const BRANCH_STATUS_LABEL = { ASSIGNED: 'Car chosen', DISPATCHED: 'On its way' };
const statusLabel = (s) => (state.me?.role === 'BRANCH' && BRANCH_STATUS_LABEL[s]) || STATUS_LABEL[s] || s;
const badge = (s, diffs = 0) => (!s ? '<span class="badge">Not started</span>'
  : s === 'RECEIVED' && diffs > 0 ? `<span class="badge b-DIFF">Received · ${diffs} difference${diffs > 1 ? 's' : ''}</span>`
    : `<span class="badge b-${esc(s)}">${esc(statusLabel(s))}</span>`);
const TX_LABEL = { PRODUCTION_INPUT: 'Production — used', PRODUCTION_OUTPUT: 'Production — produced', SUPPLIER_RECEIPT: 'Supplier receipt', BRANCH_ORDER_ACCEPTED: 'Branch order accepted', BRANCH_ORDER_REVISION: 'Accepted qty revised', STOCK_ADJUSTMENT: 'Stock count adjustment' };
// Categories in the order items arrive (items are pre-sorted by the server).
const categoriesOf = (list) => [...new Set(list.map((i) => i.category))];
const SOURCE_SHORT = { WH: 'Warehouse', FAC: 'Factory' };
const srcLabel = (code, name) => SOURCE_SHORT[code] || name || '';
const srcTag = (code, name) => `<span class="src src-${esc(code || '')}">${esc(srcLabel(code, name))}</span>`;
const ROLE_LABEL = { BRANCH: 'Branch', WAREHOUSE_MANAGER: 'Warehouse Manager', ACCOUNTANT: 'Accountant', DRIVER: 'Driver', CFO: 'CFO', MAINT_SUPERVISOR: 'Maintenance Supervisor', TECHNICIAN: 'Technician', CASH_COLLECTOR: 'Cash Collector', MARKETING: 'Marketing', GR_OFFICER: 'GR Officer', ADMIN: 'Administrator', HR_MANAGER: 'HR Manager', EMPLOYEE: 'Employee', SCREEN: 'Menu screen', CALL_CENTER: 'Call Centre', GENERAL_MANAGER: 'General Manager' };

function offlineError(sending, cause) {
  const err = new Error(sending ? "No answer from the server, so it may not be saved. Check the internet connection and press again: it is never saved twice." : "Can't reach the server — check the internet connection and try again.");
  err.offline = true; err.cause = cause; return err;
}
// Vercel refuses a request body above 4.5 MB before the ERP sees it; the screens that send a whole file in one request check first.
const UPLOAD_MAX = 4e6;
const bodyTooBig = (body) => JSON.stringify(body === undefined ? {} : body).length > UPLOAD_MAX;
const TOO_BIG = 'This file is too big to send in one go (4 MB at most). Export fewer days, or split the file.';
async function api(method, path, body) {
  const sending = method !== 'GET', press = sending ? pressKey(method, path, body) : null;
  if (sending) live.sending += 1;
  let res;
  try {
    res = await fetch(path, {
      method, credentials: 'same-origin',
      // the server refuses anything that changes data unless it is sent as JSON (other websites cannot do that),
      // so a request with nothing to say still sends an empty object
      headers: sending ? { 'Content-Type': 'application/json', 'X-Request-Key': press.key } : {},
      body: sending ? JSON.stringify(body === undefined ? {} : body) : undefined,
      signal: AbortSignal.timeout?.(sending ? 180e3 : 70e3), // the server stops at 60 seconds; a big photo needs time to go up
    });
  } catch (x) {
    // no answer at all: the connection or the server is down (not a refusal by the server)
    throw offlineError(sending && path !== '/api/login', x);
  } finally { if (sending) live.sending -= 1; }
  let data = null;
  try { data = await res.json(); } catch { /* empty */ }
  if ([502, 503, 504].includes(res.status) && !data?.error) throw offlineError(sending && path !== '/api/login'); // the server behind the web address is not running
  if (sending && (res.status < 500 || data?.error)) press.answered(data?.repeat);
  if (res.status === 401 && path !== '/api/login') { state.me = null; renderLogin(); throw new Error('Please sign in'); }
  if (!res.ok) { const err = new Error(data?.error || `Request failed (${res.status})`); err.data = data; throw err; }
  return data;
}
const GET = (p) => api('GET', p);
const qs = (o) => new URLSearchParams(Object.fromEntries(Object.entries(o).filter(([, v]) => v !== '' && v != null))).toString();

function toast(msg, err = false) {
  const t = document.createElement('div');
  t.className = 'toast' + (err ? ' err' : '');
  t.innerHTML = icon(err ? 'x' : 'check') + '<span></span>';
  t.lastChild.textContent = msg;
  $('#toasts').appendChild(t);
  setTimeout(() => { t.classList.add('out'); setTimeout(() => t.remove(), 260); }, err ? 6000 : 3000);
}

// A question in a pop-up (built on dialog() in ui.js: a double-click that opened it does not close it, the keyboard
// stays inside, and a typed answer is not thrown away by a stray click outside).
// Resolves true (or the typed answer, null when left empty) on OK, false on Cancel.
async function modal({ title, body, ok = 'Confirm', okClass = 'primary', cancel = 'Cancel', input }) {
  const v = await dialog({ title, ok, okClass, cancel,
    body: `${body || ''}${input ? `<label class="f" style="margin-top:10px">${esc(input)}<textarea class="input" rows="2" name="m-in"></textarea></label>` : ''}`,
    onOk: (form) => (input ? { answer: form.elements['m-in'].value.trim() || null } : true) });
  if (v == null) return false;
  return input ? v.answer : true;
}

async function busy(btn, fn) {
  const lit = btn?.classList?.contains('btn') ? btn : null; // a button also shows the band of light; a list or a tick box is only locked
  if (btn) btn.disabled = true;
  lit?.classList.add('is-busy');
  try { return await fn(); } catch (e) { reportProblem(e); toast(e.message, true); } finally { if (btn) btn.disabled = false; lit?.classList.remove('is-busy'); }
}

const ICON = {
  stamp: '<circle cx="12" cy="10" r="6"/><circle cx="12" cy="10" r="2.5"/><path d="M8 15l-2 6 6-3 6 3-2-6"/>',
  camera: '<path d="M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z"/><circle cx="12" cy="13" r="3.5"/>',
  video: '<rect x="2" y="6" width="13" height="12" rx="2"/><path d="m15 11 6-3.5v9L15 13"/>',
  mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>',
  home: '<path d="M3 11 12 4l9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
  order: '<path d="M9 4h6v3H9zM6 5h2m8 0h2v16H6V5"/><path d="M9 12h6M9 16h4"/>',
  list: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
  truck: '<path d="M2 6h11v10H2zM13 10h4l4 4v2h-8"/><circle cx="6" cy="18" r="2"/><circle cx="17" cy="18" r="2"/>',
  box: '<path d="M21 8 12 3 3 8v8l9 5 9-5z"/><path d="M3 8l9 5 9-5M12 13v8"/>',
  inbox: '<path d="M22 12h-6l-2 3h-4l-2-3H2"/><path d="M5.5 5h13L22 12v7H2v-7z"/>',
  count: '<path d="M9 11l3 3 8-8"/><path d="M20 12v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h9"/>',
  report: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 4-7 8-7s8 3 8 7"/>',
  cut: '<circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M20 4 8.12 15.88M14.47 14.48 20 20M8.12 8.12 12 12"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  money: '<rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/><path d="M6 12h.01M18 12h.01"/>',
  file: '<path d="M14 3H6a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8z"/><path d="M14 3v5h5M9 13h6M9 17h6"/>',
  tag: '<path d="M20.6 13.4 13.4 20.6a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8z"/><path d="M7.5 7.5h.01"/>',
  lock: '<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2 12h3M19 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1"/>',
  tool: '<path d="M14.7 6.3a4 4 0 0 0-5.4 5.2L3 17.8V21h3.2l6.3-6.3a4 4 0 0 0 5.2-5.4l-2.5 2.5-2.4-.6-.6-2.4z"/>',
  cal: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  car: '<path d="M5 17h14v-5l-2-5H7l-2 5z"/><circle cx="7.5" cy="17.5" r="1.5"/><circle cx="16.5" cy="17.5" r="1.5"/><path d="M5 12h14"/>',
  grid: '<path d="M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z"/>',
  tv: '<rect x="2" y="4" width="20" height="13" rx="2"/><path d="M8 21h8M12 17v4"/>',
  bell: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>',
  chat: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/><path d="M8 9h8M8 13h5"/>',
  send: '<path d="M22 2 11 13"/><path d="M22 2 15 22l-4-9-9-4z"/>',
  phone: '<path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.4 1.8.7 2.7a2 2 0 0 1-.5 2.1L8 9.8a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.7.7a2 2 0 0 1 1.7 2z"/>',
  eye: '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2 21c0-3.5 3-6 7-6s7 2.5 7 6"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7M22 21c0-3-2-5.2-5-5.8"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  x: '<path d="M18 6 6 18M6 6l12 12"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/>',
  sigma: '<path d="M18 7V4H6l6 8-6 8h12v-3"/>',
  star: '<path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2L12 17.3 6.4 20.2l1.1-6.2L3 9.6l6.2-.9z"/>',
  keys: '<rect x="2" y="6" width="20" height="12" rx="2"/><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 14h10"/>',
  history: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5M12 7v5l3 2"/>',
  chevL: '<path d="m15 18-6-6 6-6"/>',
  chevR: '<path d="m9 18 6-6-6-6"/>',
  chevD: '<path d="m6 9 6 6 6-6"/>',
  expand: '<path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/>',
  out: '<path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 17l5-5-5-5M15 12H3"/>',
  mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>',
  pen: '<path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3M12 17h.01"/>',
};
const icon = (k) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${ICON[k]}</svg>`;

// ───────────────────────── app state & routing ─────────────────────────
const state = { me: null, items: null, dirty: false };
async function items(source = '') {
  state.items = state.items || {};
  if (!state.items[source]) state.items[source] = await GET('/api/items' + (source ? '?source=' + source : ''));
  return state.items[source];
}
async function sources() { if (!state.sources) state.sources = await GET('/api/sources'); return state.sources; }
const isFactoryMgr = (me = state.me) => me?.role === 'WAREHOUSE_MANAGER' && me.warehouse_code === 'FAC';
const roleLabel = (me) => (me.role === 'WAREHOUSE_MANAGER' ? `${srcLabel(me.warehouse_code, me.warehouse_name)} Manager` : ROLE_LABEL[me.role]);

const NAV = {
  BRANCH: [['#/home', 'Overview', 'home'], ['#/order', 'Daily Order', 'order'], ['#/receiving', 'Receiving', 'check'], ['#/orders', 'My Orders', 'list'], ['#/phone-orders', 'Phone Orders', 'phone'], ['#/stock', 'Stock & Waste', 'box'], ['#/supplier-invoices', 'Invoice Photos', 'camera'], ['#/complaints', 'Complaints', 'chat'], ['#/loyalty-cards', 'Loyalty Cards', 'star'], ['#/checklists', 'Checklists', 'check'], ['#/maintenance', 'Maintenance', 'tool'], ['#/menu-screens', 'Menu Screens', 'tv']],
  WAREHOUSE_MANAGER: [['#/home', 'Overview', 'home'], ['#/orders', 'Daily Orders', 'order'], ['#/picking', 'Drivers & Picking', 'truck'], ['#/short-deliveries', 'Short Deliveries', 'cut'], ['#/returns', 'Branch Returns', 'inbox'], ['#/po', 'Purchase Orders', 'file'], ['#/quotes', 'Quotation Requests', 'send'], ['#/item-suppliers', 'Item Suppliers', 'users'], ['#/supplier', 'Supplier Receiving', 'inbox'], ['#/inventory', 'Inventory', 'box'], ['#/count', 'Stock Count', 'count'], ['#/expiry', 'Expiry Dates', 'clock'], ['#/adjust', 'Write-offs & Returns', 'tag'], ['#/direct-sales', 'Direct Sales', 'tag'], ['#/company-sales', 'Company Sales', 'send'], ['#/losses', 'Losses', 'cut'], ['#/branch-stock', 'Branch Stock', 'grid'], ['#/report', 'Accepted Report', 'report'], ['#/maintenance', 'Maintenance', 'tool']],
  ACCOUNTANT: [['#/home', 'Overview', 'home'], ['#/books', 'Books Dashboard', 'report'], ['#/balance-sheet', 'Balance Sheet', 'file'], ['#/profit-loss', 'Profit & Loss', 'report'], ['#/cash-flow', 'Cash Flow', 'money'], ['#/trial-balance', 'Trial Balance', 'list'], ['#/branch-results', 'Branch Results', 'grid'], ['#/profit-plan', 'Profit Plan', 'cal'], ['#/parties', 'Supplier & Customer Balances', 'users'], ['#/supplier-accounts', 'Supplier Accounts', 'users'], ['#/opening-balances', 'Supplier Opening Balances', 'inbox'], ['#/gl-journal', 'General Journal', 'list'], ['#/journals', 'Manual Journals', 'file'], ['#/petty', 'Petty Cash', 'money'], ['#/receivables', 'Customers', 'users'], ['#/direct-sales', 'Direct Sales', 'tag'], ['#/company-sales', 'Company Sales', 'send'], ['#/selling-prices', 'Selling Prices', 'tag'], ['#/fixed-assets', 'Fixed Assets', 'car'], ['#/asset-register', 'Asset Register', 'car'], ['#/vat', 'VAT Return', 'file'], ['#/lazywait', 'Till Sales (LazyWait)', 'money'], ['#/locate', 'Locate Invoices', 'file'], ['#/money-received', 'Money Received', 'money'], ['#/sales-intel', 'Sales Intelligence', 'report'], ['#/cash', 'Cash Collection', 'money'], ['#/pos', 'Branch POS', 'money'], ['#/bank-book', 'Bank Lines to Book', 'check'], ['#/books-check', 'Books Check', 'check'], ['#/chart', 'Chart of Accounts', 'list'], ['#/gl-mappings', 'Books Settings', 'gear'], ['#/scorecard', 'Branch Scorecard', 'grid'], ['#/checklists', 'Checklists', 'check'], ['#/invoices', 'Supplier Invoices', 'file'], ['#/requests', 'Payment Requests', 'money'], ['#/staff-claims', 'Staff Purchases', 'money'], ['#/payables', 'Payables Calendar', 'clock'], ['#/recurring', 'Recurring Payments', 'money'], ['#/due-payments', 'Due Payments', 'clock'], ['#/change-requests', 'Change Requests', 'lock'], ['#/bank', 'Bank Statement', 'file'], ['#/pay-dashboard', 'Payments Dashboard', 'report'], ['#/pay-reports', 'Payment Reports', 'grid'], ['#/cost-centers', 'Cost Centers', 'grid'], ['#/budgets', 'Budgets', 'report'], ['#/statement-check', 'Statement Check', 'file'], ['#/branch-invoices', 'Branch Invoices', 'camera'], ['#/po', 'Purchase Orders', 'order'], ['#/summary', 'All Branches', 'grid'], ['#/report', 'Accepted Quantities', 'report'], ['#/costs', 'Item Costs', 'tag'], ['#/food-cost', 'Transfer Prices & Food Cost', 'report'], ['#/stock-value', 'Stock Value', 'box'], ['#/losses', 'Losses', 'cut'], ['#/branch-stock', 'Branch Stock', 'grid'], ['#/yield', 'Factory Yield', 'cut'], ['#/yield-check', 'Yield Check', 'report'], ['#/recipes', 'Recipes', 'list'], ['#/periods', 'Month-End', 'lock'], ['#/maint-bills', 'Maintenance Bills', 'tool'], ['#/audit', 'Change Log', 'clock'], ['#/settings', 'Company & Suppliers', 'gear'], ['#/my-purchases', 'My Purchases', 'money']],
  CFO: [['#/home', 'Overview', 'home'], ['#/dashboard', 'Dashboard', 'report'], ['#/books', 'Books Dashboard', 'report'], ['#/balance-sheet', 'Balance Sheet', 'file'], ['#/profit-loss', 'Profit & Loss', 'report'], ['#/cash-flow', 'Cash Flow', 'money'], ['#/trial-balance', 'Trial Balance', 'list'], ['#/branch-results', 'Branch Results', 'grid'], ['#/profit-plan', 'Profit Plan', 'cal'], ['#/parties', 'Supplier & Customer Balances', 'users'], ['#/supplier-accounts', 'Supplier Accounts', 'users'], ['#/opening-balances', 'Supplier Opening Balances', 'inbox'], ['#/gl-journal', 'General Journal', 'list'], ['#/journals', 'Manual Journals', 'file'], ['#/petty', 'Petty Cash', 'money'], ['#/receivables', 'Customers', 'users'], ['#/direct-sales', 'Direct Sales', 'tag'], ['#/company-sales', 'Company Sales', 'send'], ['#/selling-prices', 'Selling Prices', 'tag'], ['#/fixed-assets', 'Fixed Assets', 'car'], ['#/asset-register', 'Asset Register', 'car'], ['#/vat', 'VAT Return', 'file'], ['#/lazywait', 'Till Sales (LazyWait)', 'money'], ['#/locate', 'Locate Invoices', 'file'], ['#/money-received', 'Money Received', 'money'], ['#/sales-intel', 'Sales Intelligence', 'report'], ['#/customers', 'Customers & Campaigns', 'users'], ['#/delivery-drivers', 'Delivery Drivers (LazyWait)', 'car'], ['#/till-watch', 'Tills & Licences', 'tool'], ['#/calls', 'Call Centre', 'phone'], ['#/cash', 'Cash Collection', 'money'], ['#/pos', 'Branch POS', 'money'], ['#/bank-book', 'Bank Lines to Book', 'check'], ['#/books-check', 'Books Check', 'check'], ['#/chart', 'Chart of Accounts', 'list'], ['#/gl-mappings', 'Books Settings', 'gear'], ['#/scorecard', 'Branch Scorecard', 'grid'], ['#/report-mail', 'Scheduled Reports', 'mail'], ['#/checklists', 'Checklists', 'check'], ['#/requests', 'Payment Requests', 'money'], ['#/staff-claims', 'Staff Purchases', 'money'], ['#/payables', 'Payables Calendar', 'clock'], ['#/recurring', 'Recurring Payments', 'money'], ['#/due-payments', 'Due Payments', 'clock'], ['#/change-requests', 'Change Requests', 'lock'], ['#/bank', 'Bank Statement', 'file'], ['#/pay-dashboard', 'Payments Dashboard', 'report'], ['#/pay-reports', 'Payment Reports', 'grid'], ['#/cost-centers', 'Cost Centers', 'grid'], ['#/budgets', 'Budgets', 'report'], ['#/statement-check', 'Statement Check', 'file'], ['#/branch-invoices', 'Branch Invoices', 'camera'], ['#/summary', 'All Branches', 'grid'], ['#/report', 'Accepted Quantities', 'report'], ['#/invoices', 'Supplier Invoices', 'file'], ['#/po', 'Purchase Orders', 'order'], ['#/stock-value', 'Stock Value', 'box'], ['#/losses', 'Losses', 'cut'], ['#/branch-stock', 'Branch Stock', 'grid'], ['#/costs', 'Item Costs', 'tag'], ['#/food-cost', 'Transfer Prices & Food Cost', 'report'], ['#/yield', 'Factory Yield', 'cut'], ['#/yield-check', 'Yield Check', 'report'], ['#/recipes', 'Recipes', 'list'], ['#/periods', 'Month-End', 'lock'], ['#/maint-costs', 'Maintenance Costs', 'tool'], ['#/audit', 'Change Log', 'clock'], ['#/settings', 'Company & Suppliers', 'gear'], ['#/my-purchases', 'My Purchases', 'money']],
  DRIVER: [['#/home', 'Today', 'truck'], ['#/tasks', 'My Tasks', 'check'], ['#/maintenance', 'Maintenance', 'tool']],
  MAINT_SUPERVISOR: [['#/home', 'Overview', 'home'], ['#/jobs', 'Jobs', 'tool'], ['#/schedules', 'Schedules', 'cal'], ['#/documents', 'Licenses & Documents', 'file'], ['#/assets', 'Vehicles & Equipment', 'car'], ['#/technicians', 'Technicians', 'user'], ['#/maint-costs', 'Costs', 'money'], ['#/my-purchases', 'My Purchases', 'money']],
  TECHNICIAN: [['#/home', 'My Jobs', 'tool']],
  HR_MANAGER: [['#/home', 'Overview', 'home'], ['#/staff', 'Staff List', 'user'], ['#/staff/schedules', 'Schedules', 'cal'], ['#/branch-invoices', 'Branch Invoices', 'camera'], ['#/my-purchases', 'My Purchases', 'money']],
  EMPLOYEE: [['#/home', 'Clock In & Out', 'clock'], ['#/my-purchases', 'My Purchases', 'money']],
  CASH_COLLECTOR: [['#/home', 'Cash Collection', 'money']],
  MARKETING: [['#/customers', 'Customers & Campaigns', 'users'], ['#/loyalty-cards', 'Loyalty Cards', 'star'], ['#/instagram', 'Marketing', 'cal'], ['#/social', 'Customer Inbox', 'chat'], ['#/company-sales', 'Company Sales', 'send'], ['#/menu-screens', 'Menu Screens', 'tv'], ['#/price-check', 'Price Check', 'tag'], ['#/my-purchases', 'My Purchases', 'money']],
  GR_OFFICER: [['#/home', 'Overview', 'home'], ['#/my-purchases', 'My Purchases', 'money']],
  CALL_CENTER: [['#/calls', 'Call Centre', 'phone'], ['#/my-purchases', 'My Purchases', 'money']],
  ADMIN: [['#/home', 'Overview', 'home'], ['#/dashboard', 'Dashboard', 'report'], ['#/scorecard', 'Branch Scorecard', 'grid'], ['#/report-mail', 'Scheduled Reports', 'mail'], ['#/checklists', 'Checklists', 'check'], ['#/books', 'Books Dashboard', 'report'], ['#/balance-sheet', 'Balance Sheet', 'file'], ['#/profit-loss', 'Profit & Loss', 'report'], ['#/cash-flow', 'Cash Flow', 'money'], ['#/trial-balance', 'Trial Balance', 'list'], ['#/branch-results', 'Branch Results', 'grid'], ['#/profit-plan', 'Profit Plan', 'cal'], ['#/parties', 'Supplier & Customer Balances', 'users'], ['#/supplier-accounts', 'Supplier Accounts', 'users'], ['#/branch-invoices', 'Branch Invoices', 'camera'], ['#/gl-journal', 'General Journal', 'list'], ['#/journals', 'Manual Journals', 'file'], ['#/petty', 'Petty Cash', 'money'], ['#/receivables', 'Customers', 'users'], ['#/direct-sales', 'Direct Sales', 'tag'], ['#/company-sales', 'Company Sales', 'send'], ['#/selling-prices', 'Selling Prices', 'tag'], ['#/fixed-assets', 'Fixed Assets', 'car'], ['#/asset-register', 'Asset Register', 'car'], ['#/vat', 'VAT Return', 'file'], ['#/lazywait', 'Till Sales (LazyWait)', 'money'], ['#/locate', 'Locate Invoices', 'file'], ['#/money-received', 'Money Received', 'money'], ['#/sales-intel', 'Sales Intelligence', 'report'], ['#/customers', 'Customers & Campaigns', 'users'], ['#/loyalty-cards', 'Loyalty Cards', 'star'], ['#/instagram', 'Marketing', 'cal'], ['#/social', 'Customer Inbox', 'chat'], ['#/price-check', 'Price Check', 'tag'], ['#/delivery-drivers', 'Delivery Drivers (LazyWait)', 'car'], ['#/till-watch', 'Tills & Licences', 'tool'], ['#/calls', 'Call Centre', 'phone'], ['#/cash', 'Cash Collection', 'money'], ['#/pos', 'Branch POS', 'money'], ['#/books-check', 'Books Check', 'check'], ['#/chart', 'Chart of Accounts', 'list'], ['#/po', 'Purchase Orders', 'file'], ['#/quotes', 'Quotation Requests', 'send'], ['#/item-suppliers', 'Item Suppliers', 'users'], ['#/requests', 'Payment Approvals', 'money'], ['#/staff-claims', 'Staff Purchases', 'money'], ['#/recurring', 'Recurring Payments', 'money'], ['#/due-payments', 'Due Payments', 'clock'], ['#/change-requests', 'Change Requests', 'lock'], ['#/bank', 'Bank Statement', 'file'], ['#/pay-dashboard', 'Payments Dashboard', 'report'], ['#/pay-reports', 'Payment Reports', 'grid'], ['#/cost-centers', 'Cost Centers', 'grid'], ['#/expense-categories', 'Expense Categories', 'tag'], ['#/losses', 'Losses', 'cut'], ['#/branch-stock', 'Branch Stock', 'grid'], ['#/yield-check', 'Yield Check', 'report'], ['#/recipes', 'Recipes', 'list'], ['#/staff', 'Staff', 'user'], ['#/users', 'Users', 'user'], ['#/branches', 'Branches', 'grid'], ['#/items', 'Items', 'box'], ['#/settings', 'Settings', 'gear'],
    ['#/sma', 'App Overview', 'phone'], ['#/sma-orders', 'App Orders', 'order'], ['#/sma-menu', 'App Menu', 'list'], ['#/sma-pos', 'App POS Link', 'send'], ['#/sma-branches', 'App Branches', 'grid'], ['#/sma-map', 'App Delivery Map', 'globe'], ['#/sma-reports', 'App Sales Report', 'report'], ['#/sma-coupons', 'App Promo Codes', 'tag'], ['#/sma-comps', 'Comped Customers', 'star'], ['#/sma-banners', 'App Banners', 'globe'], ['#/sma-push', 'App Notifications', 'bell'], ['#/sma-loyalty', 'App Loyalty', 'star'], ['#/sma-staff', 'App Staff', 'users'], ['#/sma-health', 'App Health', 'check'], ['#/sma-settings', 'App Settings', 'gear'], ['#/sma-payment', 'App Card Payment', 'money'], ['#/sma-messages', 'App Messages', 'chat'], ['#/sma-legal', 'App Legal Pages', 'file'], ['#/my-purchases', 'My Purchases', 'money']],
};

const ROUTES = {
  BRANCH: { 'menu-screens': MenuScreensMine, 'supplier-invoices': BranchSupplierInvoices, home: BranchHome, order: BranchOrder, 'order/new': DayOrderEditor, 'order/urgent': UrgentOrder, 'order/day/:date': DayOrderEditor, 'order/:id': DayOrderEditor, orders: BranchOrders, 'orders/:id': OrderDetail, 'phone-orders': PhoneOrders, receiving: BranchReceivingList, 'receive/:id': BranchReceive, stock: BranchStock, maintenance: MaintRequests, 'maintenance/new': MaintNew, 'maintenance/:id': MaintJob, account: Account },
  WAREHOUSE_MANAGER: { home: ManagerHome, orders: ManagerOrders, 'orders/:id': OrderDetail, picking: Picking, 'short-deliveries': ShortDeliveries, returns: ManagerReturns, drivers: Drivers, 'drivers/:id': DriverProfile, supplier: SupplierReceiving, po: PurchaseOrders, 'po/new': POEditor, 'po/:id/edit': POEditor, 'po/:id/receive': POReceive, 'po/:id': PODetail, quotes: Quotes, 'quotes/new': QuoteNew, 'quotes/:id': QuoteDetail, 'item-suppliers': ItemSuppliers, adjust: StockAdjustments, 'direct-sales': DirectSales, 'direct-sales/new': DirectSaleNew, 'direct-sales/:id': DirectSaleView, losses: LossesReport, expiry: ExpiryList, 'branch-stock': BranchStockReport, production: Production, plan: ProductionPlan, recipes: Recipes, 'recipes/:id': RecipeEdit, 'yield-check': YieldCheck, 'labels/:id': BatchLabels, inventory: Inventory, 'inventory/:id': ItemLedger, count: StockCount, report: Report, maintenance: MaintRequests, 'maintenance/new': MaintNew, 'maintenance/:id': MaintJob, account: Account },
  ACCOUNTANT: null, CFO: null,
  DRIVER: { home: DriverToday, tasks: DriverTasks, maintenance: MaintRequests, 'maintenance/new': MaintNew, 'maintenance/:id': MaintJob, account: Account },
  MAINT_SUPERVISOR: { home: SupHome, jobs: Jobs, 'maintenance/new': MaintNew, 'maintenance/:id': MaintJob, schedules: Schedules, documents: Documents, assets: Assets, 'assets/:id': AssetDetail, 'asset-labels': AssetLabels, technicians: Technicians, 'maint-costs': MaintCosts, account: Account },
  TECHNICIAN: { home: TechHome, 'maintenance/:id': MaintJob, 'assets/:id': AssetDetail, account: Account },
  HR_MANAGER: { home: HrHome, account: Account, 'branch-invoices': BranchInvoicesOffice, 'staff/schedules': StaffSchedules, 'staff/schedules/import': ScheduleImport, 'staff/schedules/build': ScheduleBuild, 'staff/schedules/:id/print': SchedulePrint, 'staff/schedules/:id': ScheduleView,
    staff: Staff, 'staff/check': StaffCheck, 'staff/places': StaffPlaces, 'staff/place': StaffPlace, 'staff/rules': StaffRules, 'staff/:id/facts': StaffFacts, 'staff/:id': StaffDetail },
  EMPLOYEE: { home: MeClock, account: Account },
  CASH_COLLECTOR: { home: CashCollect, account: Account },
  MARKETING: { home: Customers, customers: Customers, 'customers/campaign/:id': CustomerCampaign, instagram: Instagram, 'social/connections': SocialConnections, 'social/knowledge': SocialKnowledge, 'social/results': SocialResults, 'social/:id': SocialInbox, social: SocialInbox, 'menu-screens': MenuScreens, 'price-check': PriceCheck, 'price-check/list/:id': PriceListUpload, account: Account },
  CALL_CENTER: { home: CallCentre, calls: CallCentre, 'calls/order': CallOrder, account: Account },
  GR_OFFICER: { account: Account }, // its screens come from grRoutes (gov.js)
  ADMIN: { 'branch-invoices': BranchInvoicesOffice, 'staff/schedules': StaffSchedules, 'staff/schedules/import': ScheduleImport, 'staff/schedules/build': ScheduleBuild, 'staff/schedules/:id/print': SchedulePrint, 'staff/schedules/:id': ScheduleView, staff: Staff, 'staff/new': StaffForm, 'staff/import': StaffImport, 'staff/imports': StaffImports, 'staff/check': StaffCheck, 'staff/places': StaffPlaces, 'staff/place': StaffPlace, 'staff/rules': StaffRules, 'staff/facts-import': StaffFactsImport, 'staff/:id/facts': StaffFacts, 'staff/:id/edit': StaffForm, 'staff/:id': StaffDetail, recurring: Recurring, 'recurring/new': RecurringForm, 'recurring/import': RecurringImport, 'recurring/:id': RecurringDetail, 'recurring/:id/edit': RecurringForm, 'due-payments': DuePayments, 'due-payments/:id': DuePaymentDetail, 'change-requests': ChangeRequests, bank: BankLines, 'bank/import': BankImport, 'bank/imports': BankImports, 'bank/imports/:id': BankImports, 'bank/reconciliation': BankReconcile, 'bank/accounts': BankAccounts, 'bank/lines/:id': BankLine, 'pay-dashboard': PayDashboard, 'pay-reports': PayReports, 'pay-calendar': PayCalendar, 'pay-alerts': PayAlerts, 'cost-centers': CostCenters, 'cost-centers/import': CostCenterImport, 'cost-centers/imports': CostCenterImports, 'cost-centers/imports/:id': CostCenterImports, 'expense-categories': ExpenseCategories, 'expense-categories/import': CategoriesImport, home: AdminHome, dashboard: OwnerDashboard, scorecard: BranchScorecard, requests: Requests, 'requests/:id': RequestDetail, po: PurchaseOrders, 'po/:id': PODetail, quotes: Quotes, 'quotes/:id': QuoteDetail, 'item-suppliers': ItemSuppliers, losses: LossesReport, 'branch-stock': BranchStockReport, recipes: Recipes, 'yield-check': YieldCheck, users: AdminUsers, branches: AdminBranches, items: AdminItems, settings: AdminSettings, account: Account },
};

const FIN_ROUTES = { home: FinanceHome, 'branch-invoices': BranchInvoicesOffice, report: Report, 'orders/:id': OrderDetail, summary: BranchSummary, statement: Statement, 'stock-value': StockValue, costs: ItemCosts, 'food-cost': FoodCost,
  invoices: Invoices, 'invoices/:id': InvoiceDetail, 'supplier-accounts': SupplierAccounts, 'supplier-accounts/:id': SupplierAccount, 'opening-balances': OpeningBalances, 'suppliers-import': SuppliersImport, requests: Requests, 'requests/new': NewRequest, 'requests/:id': RequestDetail, yield: Yield, scorecard: BranchScorecard, payables: Payables, budgets: Budgets, recurring: Recurring, 'recurring/new': RecurringForm, 'recurring/import': RecurringImport, 'recurring/:id': RecurringDetail, 'recurring/:id/edit': RecurringForm, 'due-payments': DuePayments, 'due-payments/:id': DuePaymentDetail, 'change-requests': ChangeRequests, bank: BankLines, 'bank/import': BankImport, 'bank/imports': BankImports, 'bank/imports/:id': BankImports, 'bank/reconciliation': BankReconcile, 'bank/accounts': BankAccounts, 'bank/lines/:id': BankLine, 'pay-dashboard': PayDashboard, 'pay-reports': PayReports, 'pay-calendar': PayCalendar, 'pay-alerts': PayAlerts, 'cost-centers': CostCenters, 'cost-centers/import': CostCenterImport, 'cost-centers/imports': CostCenterImports, 'cost-centers/imports/:id': CostCenterImports, 'expense-categories': ExpenseCategories, 'expense-categories/import': CategoriesImport, 'statement-check': StatementCheck, periods: Periods, audit: AuditLog, settings: Settings,
  po: PurchaseOrders, 'po/:id': PODetail, losses: LossesReport, 'branch-stock': BranchStockReport, recipes: Recipes, 'yield-check': YieldCheck, 'maint-bills': MaintBills, 'maint-costs': MaintCosts, 'maintenance/:id': MaintJob, 'asset-register': AssetRegister, 'assets/:id': AssetDetail, account: Account };
// The books (ledger.js, bookkeeping.js). Accounts and the CFO keep them; the administrator can read them.
const BOOK_ROUTES = { books: BooksHome, 'balance-sheet': BalanceSheet, 'profit-loss': ProfitLoss, 'cash-flow': CashFlow, 'trial-balance': TrialBalance, 'gl-account': AccountLedger, 'gl-journal': GeneralJournal, 'gl-entry/:id': GLEntry,
  journals: ManualJournals, 'journals/new': JournalEditor, 'journals/:id': JournalDetail, chart: ChartOfAccounts, 'gl-mappings': BooksSettings, 'bank-book': BankBook, 'books-check': BooksCheck,
  petty: PettyCash, receivables: Receivables, 'direct-sales': DirectSales, 'direct-sales/:id': DirectSaleView, 'selling-prices': SellingPrices, 'customers/:id': CustomerStatement, 'cust-invoices/new': CustInvoiceEditor, 'cust-invoices/:id': CustInvoiceView, 'fixed-assets': FixedAssets, 'fixed-assets/:id': FixedAssetDetail,
  vat: VatReturn, 'profit-plan': ProfitPlan, 'branch-results': BranchResults, parties: Parties, party: PartyLedger };
Object.assign(FIN_ROUTES, BOOK_ROUTES);
// detail screens of the books light up the menu entry they belong to
const BOOK_PARENT = { 'suppliers-import': '#/settings', 'cust-invoices': '#/receivables', customers: '#/receivables', 'gl-entry': '#/gl-journal', 'gl-account': '#/trial-balance', party: '#/parties' };
{ const { 'journals/new': _j, 'cust-invoices/new': _c, 'gl-mappings': _m, 'bank-book': _b, ...read } = BOOK_ROUTES; Object.assign(ROUTES.ADMIN, read); }
Object.assign(ROUTES.ADMIN, { 'supplier-accounts': SupplierAccounts, 'supplier-accounts/:id': SupplierAccount, 'asset-register': AssetRegister, 'assets/:id': AssetDetail });
ROUTES.ACCOUNTANT = FIN_ROUTES;
ROUTES.CFO = { ...FIN_ROUTES, dashboard: OwnerDashboard };
// Till sales from LazyWait: the CFO, the administrator and the accountants (who read; the file, setup and keys stay with the CFO and the administrator).
// Cash collection: the cash collector's own screen, which accounts, the CFO and the administrator can open too.
ROUTES.CFO.lazywait = TillSales;
// Customer insights and WhatsApp campaign levels: the administrator, marketing and (numbers masked) the CFO
for (const r of ['CFO', 'ADMIN']) Object.assign(ROUTES[r], { customers: Customers, 'customers/campaign/:id': CustomerCampaign });
// Complaints: the branch's own page; marketing and the administrator follow them up in Marketing → All complaints.
ROUTES.BRANCH.complaints = Complaints;
// Menu recipes (factory.js): everyone who sees Recipes reads them; the administrator and the CFO type them.
for (const r of ['ACCOUNTANT', 'CFO', 'ADMIN']) ROUTES[r]['recipes/menu'] = MenuRecipeEdit;
Object.assign(ROUTES.ADMIN, { instagram: Instagram, 'social/connections': SocialConnections, 'social/knowledge': SocialKnowledge, 'social/results': SocialResults, 'social/:id': SocialInbox, social: SocialInbox, 'menu-screens': MenuScreens, 'price-check': PriceCheck, 'price-check/list/:id': PriceListUpload });
ROUTES.ADMIN.lazywait = TillSales;
ROUTES.CFO['delivery-drivers'] = DeliveryDrivers;
ROUTES.ADMIN['delivery-drivers'] = DeliveryDrivers;
// Purchases head-office staff paid from their own pocket (claims.js): everyone at head office records their own;
// accounts check them, the CFO pays them back, the administrator can read.
for (const r of ['ACCOUNTANT', 'CFO', 'ADMIN', 'HR_MANAGER', 'MARKETING', 'GR_OFFICER', 'CALL_CENTER', 'MAINT_SUPERVISOR', 'EMPLOYEE']) ROUTES[r]['my-purchases'] = MyPurchases;
for (const r of ['ACCOUNTANT', 'CFO', 'ADMIN']) Object.assign(ROUTES[r], { 'staff-claims': StaffClaims, 'staff-claims/:id': SettlementView });
// Company Sales: leads and quotes. Accounts see them and invoice what a company accepted.
for (const r of ['MARKETING', 'WAREHOUSE_MANAGER', 'ACCOUNTANT', 'CFO', 'ADMIN']) Object.assign(ROUTES[r], { 'company-sales': CompanySales, 'company-sales/:id': CompanyLead });
for (const r of ['MARKETING', 'WAREHOUSE_MANAGER', 'CFO', 'ADMIN']) ROUTES[r]['company-sales/:id/quote'] = CompanyQuote;
ROUTES.CFO['till-watch'] = TillWatch;
ROUTES.ADMIN['till-watch'] = TillWatch;
ROUTES.CFO['report-mail'] = ReportMail;
ROUTES.ADMIN['report-mail'] = ReportMail;
// Call Centre (calls.js): the CFO sees its results only
ROUTES.CFO.calls = CallCentre;
Object.assign(ROUTES.ADMIN, { calls: CallCentre, 'calls/order': CallOrder });
// Sales Intelligence: the CFO, the administrator and the accountants (Ahmed, 27 Dec 2026)
for (const r of ['CFO', 'ADMIN', 'ACCOUNTANT']) ROUTES[r]['sales-intel'] = SalesIntel;
// The Spicy Meal App (sma.js): the customer app's console, for the administrator only.
Object.assign(ROUTES.ADMIN, { sma: SmaOverview, 'sma-orders': SmaOrders, 'sma-orders/:id': SmaOrder, 'sma-menu': SmaMenu, 'sma-pos': SmaPos, 'sma-branches': SmaBranches, 'sma-branches/:id': SmaBranch, 'sma-map': SmaMap, 'sma-reports': SmaReports, 'sma-coupons': SmaCoupons, 'sma-comps': SmaComps, 'sma-banners': SmaBanners, 'sma-push': SmaPush, 'sma-loyalty': SmaLoyalty, 'sma-staff': SmaStaff, 'sma-health': SmaHealth, 'sma-settings': SmaSettings, 'sma-payment': SmaPayment, 'sma-messages': SmaMessaging, 'sma-legal': SmaLegal, 'sma-legal/:id': SmaLegalPage });
ROUTES.ACCOUNTANT.lazywait = TillSales;
// Money Received (moneyin.js): each way customers pay, from the sale to the bank
for (const r of ['CFO', 'ADMIN', 'ACCOUNTANT']) ROUTES[r]['money-received'] = MoneyReceived;
// Locate invoices (locate.js): accounts, the CFO and the administrator
for (const r of ['CFO', 'ADMIN', 'ACCOUNTANT']) Object.assign(ROUTES[r], { locate: LocateInvoices, 'locate/add': LocateAdd, 'locate/:id': LocateInvoice });
for (const r of ['CFO', 'ADMIN', 'ACCOUNTANT']) ROUTES[r].cash = CashCollect;
// Branch POS (test system): the office side of the iPad tills. The accountants see it; the administrator and the CFO also manage the tills.
for (const r of ['CFO', 'ADMIN', 'ACCOUNTANT']) ROUTES[r].pos = PosOffice;
// The launcher, messages, requests, the calendar and my notifications — for everyone who signs in.
const COMMS_ROUTES = { panel: Launcher, mail: MailPage, 'mail/new': MailCompose, 'mail/settings': MailSettings, inbox: Inbox, 'inbox/new': InboxNew, 'inbox/:id': InboxThread, calendar: CalendarPage, notifications: MyNotifications, help: HelpManual, handbook: Handbook, 'handbook/ask': HandbookAsk, 'handbook/new': HandbookEdit, 'handbook/edit/:id': HandbookEdit, 'handbook/:id': HandbookPage, 'assets/:id': AssetScan, sign: SignDocs, 'sign/:id': SignDoc };
for (const r of Object.keys(ROUTES)) ROUTES[r] = { ...COMMS_ROUTES, ...ROUTES[r], ...(r === 'ADMIN' ? { teams: AdminTeams, whatsapp: AdminWhatsApp, applications: AdminApps, 'help-videos': HelpVideosAdmin } : {}) };
for (const r of Object.keys(NAV)) NAV[r].splice(1, 0, ['#/inbox', 'Messages', 'chat'], ...(['DRIVER', 'EMPLOYEE'].includes(r) ? [] : [['#/mail', 'Email', 'mail']]), ['#/calendar', 'Calendar', 'cal'], ['#/handbook', 'Staff Handbook', 'file'], ['#/sign', 'Signatures', 'pen']);
NAV.ADMIN.splice(NAV.ADMIN.findIndex((n) => n[0] === '#/settings'), 0, ['#/teams', 'Teams', 'users'], ['#/whatsapp', 'WhatsApp', 'phone'], ['#/applications', 'Applications', 'grid']);
// Claude (AI): the daily brief for the administrator and the CFO; the AI settings for the administrator
for (const r of ['ADMIN', 'CFO']) {
  ROUTES[r].brief = DailyBrief; ROUTES[r].ask = AskErp;
  NAV[r].splice(NAV[r].findIndex((n) => n[0] === '#/dashboard') + 1, 0, ['#/brief', 'Daily Brief', 'star'], ['#/ask', 'Ask the ERP', 'star']);
}
ROUTES.ADMIN.ai = AdminAI;
// Branch checklists: the branch fills, the office reads the results, the administrator writes the lists.
Object.assign(ROUTES.BRANCH, { checklists: Checklists, 'checklists/fill/:id': ChecklistFill });
for (const r of ['CFO', 'ADMIN', 'ACCOUNTANT']) ROUTES[r].checklists = Checklists;
ROUTES.ADMIN['checklists/list/:id'] = ChecklistEdit;
// Loyalty cards (stamps.js): a branch gives stamps and rewards; marketing and the administrator set the rules and see the results.
ROUTES.BRANCH['loyalty-cards'] = LoyaltyCards;
for (const r of ['MARKETING', 'ADMIN']) Object.assign(ROUTES[r], { 'loyalty-cards': LoyaltyCards, 'loyalty-cards/:id': LoyaltyCard });
NAV.ADMIN.splice(NAV.ADMIN.findIndex((n) => n[0] === '#/settings'), 0, ['#/ai', 'AI Settings', 'star']);
// The General Manager only looks: the administrator's screens without the ones that set things up (users, settings,
// keys), and without the "new", "edit" and "import" screens. The server refuses every change from this login anyway.
const GM_HIDE = new Set(['users', 'settings', 'teams', 'whatsapp', 'applications', 'help-videos', 'ai', 'social/connections', 'sma-settings', 'sma-payment', 'sma-messages', 'sma-pos', 'sma-staff', 'mail/settings', 'menu-screens', 'report-mail']);
ROUTES.GENERAL_MANAGER = Object.fromEntries(Object.entries(ROUTES.ADMIN).filter(([k]) => !GM_HIDE.has(k) && !/\/(new|edit|import|build|add)$/.test(k) && !k.endsWith('-import')));
NAV.GENERAL_MANAGER = NAV.ADMIN.filter(([h]) => !GM_HIDE.has(h.slice(2)));
const isLookOnly = () => state.me?.role === 'GENERAL_MANAGER';
/** Does this login have a screen at this address? Links to a screen it lacks are drawn as plain text (see router). */
function hasScreen(href) {
  if (!state.me || !href || href[0] !== '#') return true;
  const p = href.slice(2).split('?')[0];
  const table = { ...ROUTES[state.me.role], ...hrRoutes(state.me), ...grRoutes(state.me) };
  return Object.keys(table).some((pat) => new RegExp('^' + pat.replace(/:(\w+)/g, '([^/]+)') + '$').test(p));
}
const isFin = () => ['ACCOUNTANT', 'CFO'].includes(state.me?.role);

/** Where a person lands: employees open straight on the Clock in button. */
const startScreen = () => (state.me?.role === 'EMPLOYEE' ? 'home' : 'panel');
function parseHash() {
  const [path, q] = (location.hash.slice(2) || startScreen()).split('?');
  return { path, query: Object.fromEntries(new URLSearchParams(q || '')) };
}

async function router(quiet) {
  quiet = quiet === true;
  if (!state.me) return;
  if (state.me.must_change_password) return renderFirstPassword();
  if (state.me.needs_authenticator) return renderAuthenticatorSetup();
  if (state.me.role === 'SCREEN') { location.replace('/screen.html'); return; } // a menu screen only plays (screen.js)
  const { path, query } = parseHash();
  const table = { ...ROUTES[state.me.role], ...hrRoutes(state.me), ...grRoutes(state.me) };
  let page = null, params = {};
  for (const [pat, fn] of Object.entries(table)) {
    const re = new RegExp('^' + pat.replace(/:(\w+)/g, '([^/]+)') + '$');
    const m = re.exec(path);
    if (m) { page = fn; const keys = [...pat.matchAll(/:(\w+)/g)].map((k) => k[1]); keys.forEach((k, i) => { params[k] = m[i + 1]; }); break; }
  }
  if (!page) { if (path !== 'panel') toast('This screen is not available for your login.', true); location.hash = '#/panel'; return; }
  const seq = ++live.seq;
  const v = await changeMark();
  if (seq !== live.seq) return;
  if (hiddenPath(state.me, path, page, table)) { toast('This application is not available yet.', true); location.hash = '#/panel'; return; }
  if (quiet) { // refresh in place: the new screen is built hidden and swapped in, so nothing flickers or jumps
    const ok = await swapInPlace(page, params, query, seq, true);
    if (ok) live.shown = v;
    return ok;
  }
  // one item beside its list (wide screens), see peekShow below
  if (peek.full === path) peek.full = null;
  else if (peekWide() && $('#main') && peekPair(peek.list || peek.base, path)) {
    if (!peek.list) peek.listMark = live.shown;
    live.shown = v;
    return peekShow(page, params, query, path, seq);
  }
  if (peek.list) {
    const back = path === peek.list && location.hash === peek.listHash;
    const same = back && v && v === peek.listMark; // nothing changed since the list was drawn: it stays exactly as it was
    peekClose(back);
    if (back) {
      renderShell(path);
      state.dirty = false; state.items = null; state.sources = null;
      if (!same) { ttKeep(); await swapInPlace(page, params, query, seq, false); }
      live.shown = v;
      helpSync();
      return;
    }
  }
  $('#main-old')?.remove();
  state.dirty = false;
  state.items = null; state.sources = null; // the item list is read again on every screen, so items added or switched off show at once
  live.shown = v;
  let main, done, covered = false;
  const swap = () => {
    renderShell(path);
    peek.base = path; peek.baseHash = location.hash;
    const old = $('#main');
    main = old.cloneNode(false); // fresh element → no stale listeners from the previous page
    old.replaceWith(main);
    main.innerHTML = SKELETON;
    $('#hud')?.classList.add('busy'); // the thin moving line under the top bar while the screen loads
    window.scrollTo(0, 0);
    done = (async () => { try { await page(main, params, query); tileLead(main); stampUpdated(main); } catch (e) { reportProblem(e); main.innerHTML = `<div class="note bad">${esc(e.message)}</div>`; } })();
    return done;
  };
  const vt = glideStart(path, () => { swap(); return Promise.race([done.then(() => 'ready'), wait(GLIDE_WAIT)]).then((w) => { covered = w === 'ready'; }); });
  if (vt) await vt.updateCallbackDone.catch(() => {}); else swap();
  await done;
  if (seq === live.seq) $('#hud')?.classList.remove('busy');
  window.scrollTo(0, 0);
  if (main?.isConnected) {
    // the glide already brought the finished screen in; when the screen came later, its parts rise in as before
    if (!covered) { main.classList.add('enter'); setTimeout(() => main.classList.remove('enter'), 900); }
    countUp(main);
  }
  helpSync();
  if (seq === live.seq) deckPortalDone(); // the path in the top bar gets the title of a page inside a screen
}

/** Draws the screen again where it is: the new one is built hidden and swapped in, so nothing flickers
    or jumps, and only the numbers that changed move. ask: only when nobody can be in the middle of work. */
async function swapInPlace(page, params, query, seq, ask) {
  const old = $('#main');
  if (!old || (ask && !canAutoRefresh())) return false;
  const main = old.cloneNode(false);
  main.hidden = true; main.classList.remove('enter'); old.id = 'main-old'; old.before(main);
  let ok = true;
  try { await page(main, params, query); tileLead(main); } catch { ok = false; }
  if (!ok || seq !== live.seq || !old.isConnected || (ask && !canAutoRefresh())) { main.remove(); if (old.isConnected) old.id = 'main'; return false; }
  const y = window.scrollY;
  const was = tileNumbers(old);
  old.remove(); main.hidden = false; stampUpdated(main);
  window.scrollTo(0, y);
  countUp(main, was);
  helpSync();
  return true;
}

/* One item beside its list. On a wide screen, a row clicked in one of the lists below opens beside the
   list instead of replacing it: the list stays as it was (same rows, scroll and sort), the row stays
   marked, and ‹ › step to the row above or below. The address is the item's own, so Back, a link sent
   to someone, Refresh and the help guide all work as before. Esc, × or Back returns to the list, which
   is read again only if something changed. Phones, narrow windows and links opened directly show the
   item on its own, as before; the ⤢ button does the same from the panel. */
const PEEK_PAIRS = [
  ['orders', /^orders\/\d+$/], ['requests', /^requests\/\d+$/], ['invoices', /^invoices\/\d+$/], ['po', /^po\/\d+$/], ['quotes', /^quotes\/\d+$/],
  ['jobs', /^maintenance\/\d+$/], ['maintenance', /^maintenance\/\d+$/], ['maint-bills', /^maintenance\/\d+$/],
  ['recurring', /^recurring\/\d+$/], ['due-payments', /^due-payments\/\d+$/], ['bank', /^bank\/lines\/\d+$/],
  ['staff', /^staff\/\d+$/], ['drivers', /^drivers\/\d+$/], ['inventory', /^inventory\/[^/]+$/], ['journals', /^journals\/\d+$/],
  ['gl-journal', /^gl-entry\/\d+$/], ['direct-sales', /^direct-sales\/\d+$/], ['company-sales', /^company-sales\/\d+$/], ['receivables', /^(cust-invoices|customers)\/\d+$/], ['fixed-assets', /^fixed-assets\/\d+$/],
  ['assets', /^assets\/\d+$/], ['asset-register', /^assets\/\d+$/],
  ['inbox', /^inbox\/\d+$/], ['recipes', /^recipes\/\d+$/],
];
const peek = { list: null, listHash: '', listMark: null, base: null, baseHash: '', full: null };
const peekWide = () => matchMedia('(min-width: 1100px)').matches;
const peekPair = (list, path) => !!list && PEEK_PAIRS.some(([l, re]) => l === list && re.test(path));
/** The items of the list, in the order shown (after sorting and finding), as links. */
function peekLinks() {
  const list = $('#main-list'), out = [];
  if (!list) return out;
  for (const el of list.querySelectorAll('[data-href], a[href^="#/"]')) {
    const h = el.dataset.href || el.getAttribute('href');
    if (!h || !peekPair(peek.list, h.slice(2).split('?')[0]) || out.some((o) => o.h === h)) continue;
    const row = el.closest('tr, a, .card') || el;
    if (!row.getClientRects().length) continue; // hidden by "Find in this table"
    out.push({ h, row });
  }
  return out;
}
function peekMark(path) {
  const list = $('#main-list'), box = $('#peek');
  if (!list || !box) return;
  list.querySelectorAll('.peek-on').forEach((r) => r.classList.remove('peek-on'));
  const all = peekLinks(), i = all.findIndex((o) => o.h === '#/' + path);
  if (i >= 0) { all[i].row.classList.add('peek-on'); all[i].row.scrollIntoView({ block: 'nearest' }); }
  $('[data-peek-prev]', box).disabled = i <= 0;
  $('[data-peek-next]', box).disabled = i < 0 || i >= all.length - 1;
  $('.peek-n', box).textContent = i >= 0 && all.length > 1 ? `${i + 1} of ${all.length}` : '';
  $('.peek-t', box).textContent = $('.page-head h1', list)?.textContent || '';
}
async function peekShow(page, params, query, path, seq) {
  renderShell(path);
  let box = $('#peek');
  const first = !box;
  if (first) {
    peek.list = peek.base; peek.listHash = peek.baseHash;
    const list = $('#main');
    list.id = 'main-list';
    box = document.createElement('aside');
    box.className = 'peek'; box.id = 'peek'; box.tabIndex = -1;
    box.setAttribute('aria-label', 'Details');
    box.innerHTML = `<div class="peek-bar no-print"><span class="peek-t"></span><span class="peek-n"></span>
      <button type="button" class="bell" data-peek-prev title="Previous item" aria-label="Previous item">${icon('chevL')}</button>
      <button type="button" class="bell" data-peek-next title="Next item" aria-label="Next item">${icon('chevR')}</button>
      <button type="button" class="bell" data-peek-full title="Open full screen" aria-label="Open full screen">${icon('expand')}</button>
      <button type="button" class="bell" data-peek-x title="Close (Esc)" aria-label="Close">${icon('x')}</button></div>
      <div class="peek-body"><div class="main" id="main"></div></div>`;
    box.addEventListener('click', peekButtons);
    list.before(box); // first in the page, so the item's own boxes and buttons are the ones found
    document.body.classList.add('peek-open');
  }
  box.querySelectorAll('#main-old').forEach((n) => n.remove());
  state.dirty = false; state.items = null; state.sources = null;
  const body = $('.peek-body', box), old = $('#main', box), main = old.cloneNode(false);
  if (first) { main.innerHTML = SKELETON; old.replaceWith(main); } else { old.id = 'main-old'; main.hidden = true; old.after(main); }
  $('#hud')?.classList.add('busy');
  try { await page(main, params, query); stampUpdated(main); } catch (e) { reportProblem(e); main.innerHTML = `<div class="note bad">${esc(e.message)}</div>`; }
  if (seq !== live.seq || !main.isConnected) return;
  // "Back" / "All requests" buttons that lead to the list itself: × does that here
  for (const a of main.querySelectorAll('.page-head a.btn[href]')) if (a.getAttribute('href').split('?')[0] === '#/' + peek.list) a.hidden = true;
  $('#hud')?.classList.remove('busy');
  if (!first) {
    old.remove(); main.hidden = false; body.scrollTop = 0;
    body.classList.remove('swap'); void body.offsetWidth; body.classList.add('swap');
  } else box.focus({ preventScroll: true });
  peekMark(path);
  countUp(main);
  helpSync();
}
function peekClose(animate) {
  const box = $('#peek'), list = $('#main-list');
  if (box) {
    box.id = ''; box.querySelectorAll('[id="main"], #main-old').forEach((n) => n.removeAttribute('id'));
    if (animate && !lessMotion()) { box.classList.add('closing'); setTimeout(() => box.remove(), 220); } else box.remove();
  }
  if (list) { list.id = 'main'; list.querySelectorAll('.peek-on').forEach((r) => r.classList.remove('peek-on')); }
  document.body.classList.remove('peek-open');
  peek.list = null;
}
const peekBack = () => { location.hash = peek.listHash || '#/' + peek.list; };
function peekButtons(e) {
  const b = e.target.closest('[data-peek-prev], [data-peek-next], [data-peek-full], [data-peek-x]');
  if (!b || b.disabled) return;
  if (b.matches('[data-peek-x]')) return peekBack();
  if (b.matches('[data-peek-full]')) { peek.full = parseHash().path; return router(); }
  const all = peekLinks(), i = all.findIndex((o) => o.h === '#/' + parseHash().path);
  const to = all[i + (b.matches('[data-peek-next]') ? 1 : -1)];
  if (i >= 0 && to) location.replace(to.h); // stepping through the rows does not pile up Back steps
}
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape' || !peek.list || e.defaultPrevented || $('.modal-bg, .quick-bg, .help-bg, .me-menu, .bell-panel, .scan-back')) return;
  if (/^(INPUT|SELECT|TEXTAREA)$/.test(document.activeElement?.tagName || '')) return;
  e.preventDefault(); peekBack();
});
let peekResize = 0;
addEventListener('resize', () => { clearTimeout(peekResize); peekResize = setTimeout(() => { if (peek.list && !peekWide()) { peek.full = parseHash().path; router(); } }, 150); });
/** The order a list was sorted in, and what was typed in its find box, survive the list being drawn again. */
function ttKeep() {
  if (typeof TT === 'undefined' || typeof ttKey !== 'function') return;
  for (const t of $$('#main table.t')) {
    const k = ttKey(t), st = t._tt;
    if (!k || !st) continue;
    if (st.col >= 0) TT.sorts.set(k, { col: st.col, dir: st.dir });
    if (st.q) TT.finds.set(k, st.q);
  }
}

/* Smooth changes between screens. The browser keeps a picture of the screen you were on, draws the
   next one, and glides between the two: going deeper (a list → one item) slides forward, going back
   slides back, a screen beside it rises in, and the same screen redrawn simply cross-fades. The top
   bar stays still. When the next screen is ready within GLIDE_WAIT ms it arrives finished (no grey
   placeholders); when it takes longer, the placeholders glide in and the screen fills them as before.
   Nothing moves for people who asked their device for less motion, on the first screen after signing
   in, during the zoom from a control panel card, or in browsers without this feature. */
const GLIDE_WAIT = 220;
const glide = { at: null, vt: null };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const lessMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
function glideWay(from, to) {
  if (from === to) return 'same';
  const depth = (p) => (p === 'panel' ? 0 : p.split('/').length);
  const a = depth(from), b = depth(to);
  return b > a ? 'in' : b < a ? 'out' : 'side';
}
function glideStart(path, update) {
  const from = glide.at;
  glide.at = path;
  const html = document.documentElement;
  if (!document.startViewTransition || lessMotion() || document.hidden || from === null || !$('#main') || deck.portal) return null;
  html.dataset.vt = glideWay(from.split('?')[0], path);
  const nav = $('#nav'), hud = $('#hud');
  // the row of screens under the top bar keeps still too, when it is in view
  const railShown = nav && hud && nav.getBoundingClientRect().bottom > hud.getBoundingClientRect().bottom + 4;
  if (nav) nav.style.viewTransitionName = railShown ? 'rail' : '';
  let vt;
  try { vt = document.startViewTransition(update); } catch { delete html.dataset.vt; if (nav) nav.style.viewTransitionName = ''; return null; }
  glide.vt = vt;
  vt.ready.catch(() => {}); // cut short (another click, the window resized): the screen still changes, only the glide is dropped
  vt.finished.catch(() => {}).then(() => {
    if (glide.vt !== vt) return;
    glide.vt = null;
    if (html.dataset.vt !== 'theme') delete html.dataset.vt;
    const n = $('#nav'); if (n) n.style.viewTransitionName = '';
  });
  return vt;
}

/* Refresh when there is something new. Every 20 seconds an open screen asks the server one small
   question — "has anything changed?" — and reloads itself only when the answer is yes AND nobody
   can be in the middle of work: only the waiting screens below, no pop-up open, nothing typed or
   picked, no cursor in a box, nothing being saved, the page in view and untouched for 5 seconds.
   Every screen also shows when it was loaded, with a Refresh button. */
const LIVE_SCREENS = new Set(['panel', 'home', 'orders', 'picking', 'receiving', 'requests', 'jobs', 'tasks', 'change-requests', 'phone-orders']);
const live = { seq: 0, shown: null, sending: 0, touched: Date.now() };
// The Spicy Meal App's orders change outside the ERP: its order screens follow the app's own mark (see smaFollow in sma.js)
const SMA_LIVE = /^sma(-orders(\/[^/]+)?)?$/;
const smaLive = { path: null, mark: null, hold: false };
async function smaMark() {
  try { const r = await fetch('/api/sma/live', { credentials: 'same-origin' }); if (!r.ok) return null; const j = await r.json(); if (state.me) smaNotice(j.newest); return j.v; } catch { return null; }
}
/** Called by a Spicy Meal App order screen once it is drawn: remembers what it shows. */
async function smaFollow() { if (smaLive.hold) return; const path = parseHash().path; const v = await smaMark(); if (!smaLive.hold && parseHash().path === path) { smaLive.path = path; smaLive.mark = v; } }
async function smaLiveCheck() {
  const path = parseHash().path;
  if (!state.me || !/^sma/.test(path)) return;
  const v = await smaMark(); // every screen of the app section asks, in the background too, so a new order rings (smaNotice in sma.js)
  if (!v || document.hidden || !SMA_LIVE.test(path) || smaLive.path !== path || parseHash().path !== path) return;
  if (!smaLive.mark) { smaLive.mark = v; return; } // the first ask failed when the screen was drawn: follow from now on
  if (v === smaLive.mark || !canAutoRefresh()) return;
  // move the mark only once the new screen is really shown; a redraw given up keeps the old one, so the next tick tries again
  smaLive.hold = true;
  let ok = false;
  try { ok = await router(true); } finally { smaLive.hold = false; }
  if (ok && parseHash().path === path) smaLive.mark = v;
}
async function changeMark() {
  try { const r = await fetch('/api/changes', { credentials: 'same-origin' }); if (r.status === 401) return 'signed-out'; if (!r.ok) return null; const j = await r.json(); if (state.me && j.hidden_apps) state.me.hidden_apps = j.hidden_apps; return j.v; } catch { return null; }
}
function formTouched(root) {
  for (const el of root.querySelectorAll('input:not([data-nodirty]), select, textarea')) {
    if (el.type === 'checkbox' || el.type === 'radio') { if (el.checked !== el.defaultChecked) return true; } else if (el.tagName === 'SELECT') {
      const anyDefault = [...el.options].some((o) => o.defaultSelected);
      if ([...el.options].some((o, i) => o.selected !== (anyDefault ? o.defaultSelected : i === 0))) return true;
    } else if (el.type === 'file' ? el.files.length : el.value !== el.defaultValue) return true;
  }
  return false;
}
function canAutoRefresh() {
  const main = $('#main-old') || $('#main');
  if (!state.me || state.me.must_change_password || state.me.needs_authenticator || !main || document.hidden) return false;
  const path = parseHash().path;
  if (!(LIVE_SCREENS.has(path) || SMA_LIVE.test(path)) || state.dirty || live.sending) return false;
  if ($('.modal-bg') || $('.scan-back')) return false;
  const a = document.activeElement;
  if (a && (/^(INPUT|SELECT|TEXTAREA)$/.test(a.tagName) || a.isContentEditable)) return false;
  if (Date.now() - live.touched < 5000) return false;
  return !formTouched(main);
}
async function liveCheck() {
  if (!state.me || document.hidden || !LIVE_SCREENS.has(parseHash().path)) return;
  const v = await changeMark();
  if (v === 'signed-out') { if (state.me) { state.me = null; renderLogin(); } return; }
  if (v && live.shown && v !== live.shown && canAutoRefresh()) router(true);
}
// keyboard users: the first Tab on any screen offers a jump past the bar and the tabs
document.addEventListener('click', (e) => { if (e.target.closest('#skip')) $('#main')?.focus(); });
function stampUpdated(main) {
  pageJewel(main);
  const h = main.querySelector('.page-head');
  if (!h || main.querySelector('.updated')) return;
  const el = document.createElement('div');
  el.className = 'updated no-print';
  const time = new Date().toLocaleTimeString('en-GB', { timeZone: 'Asia/Riyadh', hour: '2-digit', minute: '2-digit' });
  el.innerHTML = `<span>Updated</span> <span data-noi18n>${time}</span>${main.querySelector('#refresh') ? '' : ' <button class="btn sm ghost" type="button">Refresh</button>'}`;
  const row = h.querySelector(':scope > .row');
  if (row) row.prepend(el); else h.after(el);
  const b = el.querySelector('button');
  if (b) b.onclick = async () => {
    if ((state.dirty || formTouched(main)) && !(await modal({ title: 'Refresh this screen?', body: 'What you typed here and have not saved will be lost.', ok: 'Refresh' }))) return;
    router();
  };
}
for (const ev of ['pointerdown', 'keydown', 'input', 'wheel', 'touchmove']) window.addEventListener(ev, () => { live.touched = Date.now(); }, { passive: true, capture: true });

/** Pull to refresh, on a phone or tablet: at the top of a screen, drag down past the mark and let go, and the
    screen is read again, the same as its Refresh button. A pill under the top bar shows how far to pull.
    Nothing happens while a form is being filled in, inside a dialog or panel, or when the page is scrolled. */
const PULL = { limit: 72, start: 14 };
function pullState(d, limit = PULL.limit) { return d < PULL.start ? null : { pull: Math.min(1, d / limit), ready: d >= limit }; }
(function pullToRefresh() {
  if (typeof matchMedia !== 'function' || !matchMedia('(pointer: coarse)').matches) return;
  let y0 = null, st = null, pill = null, busy = false;
  const show = () => {
    if (!pill) { pill = document.createElement('div'); pill.className = 'pull-pill'; pill.setAttribute('aria-live', 'polite'); pill.innerHTML = '<span class="pull-ring"></span><span class="pull-t"></span>'; document.body.append(pill); }
    return pill;
  };
  const hide = () => { if (pill) { pill.classList.remove('show', 'ready', 'busy'); pill.style.removeProperty('--pull'); } };
  const inside = (t) => t.closest?.('dialog, .pop-menu, .peek, .bell-panel, .help-panel, .me-menu, input, textarea, select, [data-no-pull]');
  addEventListener('touchstart', (e) => { st = null; y0 = !busy && state.me && window.scrollY <= 0 && e.touches.length === 1 && !inside(e.target) ? e.touches[0].clientY : null; }, { passive: true });
  addEventListener('touchmove', (e) => {
    if (y0 == null) return;
    if (window.scrollY > 0) { y0 = null; st = null; hide(); return; }
    st = pullState(e.touches[0].clientY - y0);
    if (!st) { hide(); return; }
    const p = show();
    p.classList.add('show'); p.classList.toggle('ready', st.ready);
    p.style.setProperty('--pull', st.pull);
    p.querySelector('.pull-t').textContent = tr(st.ready ? 'Let go to refresh' : 'Pull to refresh');
  }, { passive: true });
  addEventListener('touchend', async () => {
    const go = !!st?.ready; y0 = null; st = null;
    if (!go) { hide(); return; }
    const main = $('#main');
    if (!main || state.dirty || formTouched(main)) { hide(); return; } // never over something half typed
    busy = true; pill.classList.add('busy'); pill.querySelector('.pull-t').textContent = tr('Refreshing…');
    try { await router(); } finally { busy = false; hide(); }
  }, { passive: true });
  addEventListener('touchcancel', () => { y0 = null; st = null; hide(); }, { passive: true });
})();
setInterval(liveCheck, 20000);
setInterval(smaLiveCheck, 20000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) { liveCheck(); smaLiveCheck(); } });

// (the initials on the account button come from initials() in comms.js)

/** The menu of the person signed in, without the applications the administrator has hidden (launcher.js). */
const navFor = (me) => navAll(me).filter((n) => !appHidden(me, n[0]));
/** Every screen of the person's role (the factory manager's differ from the warehouse manager's). */
function navAll(me) {
  let nav = NAV[me.role];
  if (isFactoryMgr(me)) {
    nav = nav.map((n) => (n[0] === '#/supplier' ? ['#/supplier', 'Purchases', 'inbox'] : n));
    nav.splice(4, 0, ['#/plan', 'Production Plan', 'cal'], ['#/production', 'Production', 'cut'], ['#/recipes', 'Recipes', 'list'], ['#/yield-check', 'Yield Check', 'report']);
  } else if (me.role === 'WAREHOUSE_MANAGER') {
    nav = [...nav.slice(0, 3), ['#/drivers', 'Drivers', 'user'], ...nav.slice(3)];
  }
  return [...nav, ...hrNav(me), ...grNav(me)];
}

/** Grey placeholder blocks while a screen loads (instead of the word "Loading…"). */
const SKELETON = `<div class="sk-page" aria-busy="true" aria-label="Loading"><div class="skel sk-h"></div><div class="skel short"></div>
  <div class="sk-tiles"><div class="skel sk-tile"></div><div class="skel sk-tile"></div><div class="skel sk-tile"></div></div>
  <div class="card card-b"><div class="skel"></div><div class="skel"></div><div class="skel short"></div><div class="skel"></div></div></div>`;

/** Big numbers on the summary tiles count up when a screen opens. The final text is exactly what the screen wrote.
    With `was` (the numbers on the screen before a quiet refresh), only the numbers that changed move,
    from their old value to the new one, and glow for a moment. */
const TILE_NUMS = '.tile .v, .summary .v, .pod-v';
const NUM_RE = /^([^\p{L}\d]*?)(-?\d{1,3}(?:,\d{3})+|-?\d+)(\.\d+)?([^\p{L}\d]*)$/u; // plain numbers and amounts only, no words
function tileNumbers(root) {
  return [...root.querySelectorAll(TILE_NUMS)].map((el) => {
    const m = el.children.length ? null : NUM_RE.exec(el.textContent);
    return { key: tileKey(el), n: m ? Number((m[2] + (m[3] || '')).replace(/,/g, '')) : null, text: el.textContent };
  });
}
/** The lead tile of a screen (onyx, its figure in gold) is the one that matters most, not the first by
    position: the first tile that needs attention (.hot) and is not at zero; when nothing needs attention,
    the first tile. Groups further down a screen and tiles inside a card have no lead, as before. */
function tileLead(root) {
  for (const g of root.querySelectorAll('.tiles')) {
    if (g.matches('.tiles ~ .tiles, .card .tiles')) continue;
    const tiles = [...g.children].filter((t) => t.classList.contains('tile'));
    const num = (t) => { const v = t.querySelector('.v'); const m = v && !v.children.length ? NUM_RE.exec(v.textContent) : null; return m ? Number((m[2] + (m[3] || '')).replace(/,/g, '')) : NaN; };
    const lead = tiles.find((t) => t.classList.contains('hot') && num(t) !== 0) || tiles[0];
    for (const t of tiles) t.classList.toggle('lead', t === lead);
  }
}
function tileKey(el) {
  const t = el.closest('.tile, .summary > *, .pod') || el.parentElement;
  return (t ? t.textContent.replace(el.textContent, '') : '').replace(/\s+/g, ' ').trim().slice(0, 80);
}
function countUp(root, was) {
  if (lessMotion()) return;
  const before = was ? new Map(was.map((x) => [x.key, x])) : null;
  for (const el of root.querySelectorAll(TILE_NUMS)) {
    if (el.children.length) continue;
    const text = el.textContent;
    const m = NUM_RE.exec(text);
    if (!m || /^-?0\d/.test(m[2])) continue;
    const target = Number((m[2] + (m[3] || '')).replace(/,/g, ''));
    let from = 0;
    if (before) {
      const old = before.get(tileKey(el));
      if (!old || old.text === text || old.n === null || !Number.isFinite(target)) continue;
      from = old.n;
      el.classList.remove('bump'); void el.offsetWidth; el.classList.add('bump');
      setTimeout(() => el.classList.remove('bump'), 1600);
    } else if (!Number.isFinite(target) || Math.abs(target) < 2) continue;
    const dec = m[3] ? m[3].length - 1 : 0, comma = m[2].includes(',');
    const fmt = (n) => { const s = Math.abs(n).toFixed(dec); const [i, f] = s.split('.'); return (n < 0 ? '-' : '') + (comma ? i.replace(/\B(?=(\d{3})+(?!\d))/g, ',') : i) + (f ? '.' + f : ''); };
    let start = null; const dur = 650;
    const step = (now) => {
      if (!el.isConnected || el.textContent !== el.dataset.cu) return; // the screen changed it: leave it alone
      start ??= now; // timed from the first frame drawn, so the number never runs past either end
      const t = Math.min(1, Math.max(0, (now - start) / dur)), e = 1 - Math.pow(1 - t, 3);
      el.textContent = el.dataset.cu = t < 1 ? m[1] + fmt(from + (target - from) * e) + m[4] : text;
      if (t < 1) requestAnimationFrame(step); else delete el.dataset.cu;
    };
    el.textContent = el.dataset.cu = m[1] + fmt(from) + m[4];
    requestAnimationFrame(step);
  }
}

// ───────────────────────── pinned and recently opened screens ─────────────────────────
// Kept on this device, for the person signed in (only the screens' addresses: no records, no amounts).
// If the browser blocks saved settings they last for this visit only.
const MINE = {
  mem: {},
  key: (k) => `wms_${k}_${state.me?.id || 0}`,
  get(k) { try { const v = JSON.parse(localStorage.getItem(MINE.key(k)) || 'null'); if (Array.isArray(v)) return v; } catch { /* blocked */ } return MINE.mem[MINE.key(k)] || []; },
  set(k, v) { MINE.mem[MINE.key(k)] = v; try { localStorage.setItem(MINE.key(k), JSON.stringify(v)); } catch { /* blocked: this visit only */ } },
};
/** The screens this person may open, by address. */
const myScreen = (h) => navFor(state.me).find((n) => n[0] === h);
const pinnedScreens = () => MINE.get('pins').map(myScreen).filter(Boolean);
const recentScreens = () => MINE.get('recent').map(myScreen).filter(Boolean);
function togglePin(href) {
  const p = MINE.get('pins').filter((h) => h !== href);
  const on = p.length === MINE.get('pins').length;
  if (on) p.push(href);
  MINE.set('pins', p.slice(-12));
  return on;
}
function noteRecent(href) { MINE.set('recent', [href, ...MINE.get('recent').filter((h) => h !== href)].slice(0, 6)); }
function pinButton(href) {
  const on = MINE.get('pins').includes(href);
  return `<button type="button" class="crumb-pin${on ? ' on' : ''}" data-pin="${esc(href)}" aria-pressed="${on}" title="${on ? 'Remove from favourites' : 'Add to favourites'}" aria-label="${on ? 'Remove from favourites' : 'Add to favourites'}">${icon('star')}</button>`;
}
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-pin]');
  if (!b) return;
  const on = togglePin(b.dataset.pin);
  b.outerHTML = pinButton(b.dataset.pin);
  toast(on ? 'Added to your favourites' : 'Removed from your favourites');
});

// ───────────────────────── quick search: Ctrl+K (or "Go to…" in the menu) ─────────────────────────
function quickItems() {
  const items = [{ h: '#/panel', l: tr('All applications'), i: 'grid', k: 'screen' }, ...navFor(state.me).map(([h, l, i]) => ({ h, l: tr(l), i, k: 'screen' }))];
  const add = (h, l, i) => { if (!items.some((x) => x.h === h)) items.push({ h, l: tr(l), i, k: 'screen' }); };
  add('#/inbox/new?kind=REQUEST', 'New request', 'plus');
  add('#/inbox/new', 'New message', 'chat');
  add('#/notifications', 'Notifications', 'bell');
  add('#/account', 'Password', 'lock');
  add('#/help', 'User manual', 'help');
  items.push({ act: () => setLang(LANG === 'ar' ? 'en' : 'ar'), l: LANG === 'ar' ? 'English' : 'العربية', i: 'globe', k: 'action' });
  items.push({ act: () => openHelp(), l: tr('Help for this screen'), i: 'help', k: 'action' });
  items.push({ act: () => ttShortcuts(), l: tr('Keyboard shortcuts'), i: 'keys', k: 'action' });
  return items;
}
function openQuick() {
  if ($('.quick-bg') || !state.me || state.me.must_change_password || state.me.needs_authenticator) return;
  const opener = document.activeElement;
  const items = quickItems();
  // with nothing typed: pinned screens first, then the ones opened lately, then everything else
  const firstOf = [['Favourites', pinnedScreens(), 'star'], ['Recent', recentScreens(), 'history']].map(([g, list, ic]) => [g, list.map(([h, l]) => ({ h, l: tr(l), i: ic, k: 'screen', g }))]);
  const lead = []; for (const [, list] of firstOf) for (const x of list) if (!lead.some((y) => y.h === x.h)) lead.push(x);
  const start = [...lead, ...items.filter((x) => !lead.some((y) => y.h && y.h === x.h))];
  const bg = document.createElement('div');
  bg.className = 'quick-bg';
  bg.innerHTML = `<div class="quick-box" role="dialog" aria-label="Go to">
      <div class="quick-in">${icon('search')}<input type="text" placeholder="Go to a screen or do something…" aria-label="Go to a screen or do something" autocomplete="off" spellcheck="false"><kbd data-noi18n>Esc</kbd></div>
      <div class="quick-list" role="listbox"></div></div>`;
  document.body.append(bg);
  const inp = $('input', bg), list = $('.quick-list', bg);
  let hits = start, at = 0, typed = false;
  const close = () => { bg.classList.add('closing'); setTimeout(() => bg.remove(), 150); if (opener?.isConnected) opener.focus(); };
  const go = (x) => { close(); if (!x) return; if (x.act) x.act(); else location.hash = x.h; };
  const draw = () => {
    list.innerHTML = hits.length ? hits.map((x, i) => `${!typed && (i === 0 ? x.g : x.g !== hits[i - 1].g) ? `<div class="quick-sec" data-noi18n>${esc(tr(x.g || 'All screens'))}</div>` : ''}<button type="button" role="option" class="quick-opt${i === at ? ' hi' : ''}" data-i="${i}" aria-selected="${i === at}">${icon(x.i)}<span data-noi18n>${esc(x.l)}</span>${x.k === 'action' ? '<small>⏎</small>' : ''}</button>`).join('')
      : `<div class="muted quick-none">${esc(tr('Nothing matches — try another word.'))}</div>`;
    list.querySelector('.hi')?.scrollIntoView({ block: 'nearest' });
  };
  inp.oninput = () => {
    const q = inp.value.trim().toLowerCase();
    typed = !!q;
    hits = !q ? start : items.filter((x) => x.l.toLowerCase().includes(q) || (x.h || '').toLowerCase().includes(q));
    at = 0; draw();
  };
  inp.onkeydown = (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); at = Math.min(hits.length - 1, at + 1); draw(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); at = Math.max(0, at - 1); draw(); }
    else if (e.key === 'Enter') { e.preventDefault(); go(hits[at]); }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); }
  };
  list.onclick = (e) => { const b = e.target.closest('.quick-opt'); if (b) go(hits[+b.dataset.i]); };
  bg.onclick = (e) => { if (e.target === bg) close(); };
  draw(); inp.focus();
}
document.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'k' && state.me && !$('.modal-bg')) { e.preventDefault(); openQuick(); }
});
document.addEventListener('click', (e) => { if (e.target.closest('[data-quick]')) openQuick(); });

/** The account menu under the round button with your initials, at the end of the top bar. */
function meMenu() {
  const btn = $('#me-btn');
  if ($('.me-menu')) return closeMeMenu();
  const m = document.createElement('div');
  m.className = 'me-menu';
  m.setAttribute('role', 'menu');
  m.innerHTML = `<div class="me-h"><span class="me-av" data-noi18n aria-hidden="true">${esc(initials(state.me.name))}</span><span><b>${esc(state.me.name)}</b><small>${[state.me.name === roleLabel(state.me) ? '' : esc(roleLabel(state.me)), esc(state.me.branch_name || ''), isLookOnly() ? 'Look only' : ''].filter(Boolean).join(' · ')}</small></span></div>
    <a role="menuitem" href="#/panel">${icon('grid')}<span>All applications</span></a>
    <a role="menuitem" href="#/account">${icon('lock')}<span>Password</span></a>
    <a role="menuitem" href="#/notifications">${icon('bell')}<span>Notifications</span></a>
    <button type="button" role="menuitem" data-help>${icon('help')}<span>How to use this screen</span></button>
    <a role="menuitem" href="#/help">${icon('file')}<span>User manual</span></a>
    <button type="button" role="menuitem" data-quick>${icon('search')}<span>Go to…</span></button>
    <button type="button" role="menuitem" id="me-keys">${icon('keys')}<span>Keyboard shortcuts</span></button>
    <button type="button" role="menuitem" data-lang-switch data-noi18n>${icon('globe')}<span>${LANG === 'ar' ? 'English' : 'العربية'}</span></button>
    <button type="button" role="menuitem" id="me-out" class="danger">${icon('out')}<span>Sign out</span></button>`;
  document.body.append(m);
  btn.setAttribute('aria-expanded', 'true');
  $('#me-keys', m).onclick = () => { closeMeMenu(); ttShortcuts(); };
  $('#me-out', m).onclick = () => { closeMeMenu(); $('#logout').click(); };
  m.addEventListener('click', (e) => { if (e.target.closest('a, [data-quick], [data-lang-switch], [data-help]')) closeMeMenu(); });
  m.querySelector('a').focus();
}
function closeMeMenu() {
  $('.me-menu')?.remove();
  $('#me-btn')?.setAttribute('aria-expanded', 'false');
}
document.addEventListener('click', (e) => { if ($('.me-menu') && !e.target.closest('.me-menu, #me-btn')) closeMeMenu(); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && $('.me-menu')) { closeMeMenu(); $('#me-btn')?.focus(); } });
window.addEventListener('hashchange', closeMeMenu);

/** Names for the crumb in the top bar, for screens that are not cards on the control panel. */
const PAGE_LABEL = { notifications: 'Notifications', account: 'Password', help: 'User manual' };

/** The frame of every screen: the bar at the top (logo, the open application, where you are, search,
    notifications, help, language, your account) and, under it, the application's screens as tabs.
    There is no side bar. The menus and the tab row themselves are in launcher.js. */
// View as: the bar over every screen while an administrator looks at the ERP as another user (src/viewas.js).
const viewBar = (v) => (!v ? '' : `<div class="viewbar" role="region" aria-label="Viewing as another user">${icon('eye')}<div class="viewbar-t"><b><span>Viewing as</span> <span data-noi18n>${esc(v.name)}</span></b><small><span>${v.role === 'WAREHOUSE_MANAGER' ? 'Manager' : esc(ROLE_LABEL[v.role] || v.role)}</span> · <span>Nothing can be changed</span></small></div><button type="button" class="btn sm" id="view-stop">Stop viewing</button></div>`);
// The whole page is loaded again, so nothing read as one user is left on the screens of the other.
function switchView(hash) { history.scrollRestoration = 'manual'; history.replaceState(null, '', hash); location.reload(); }

function renderShell(path) {
  const me = state.me;
  const nav = navFor(me);
  const top = path.split('/')[0], onPanel = top === 'panel';
  const isOn = (href) => (top === 'hr' || top === 'me' ? hrIsOn(path, href, nav) : top === 'gr' ? grIsOn(path, href, nav) : href.slice(2) === top) || (top === 'receive' && href === '#/receiving') || (top === 'orders' && href === '#/orders' && !isFin()) || (top === 'statement' && href === '#/summary') || (top === 'maintenance' && href === (isSupv() ? '#/jobs' : isFin() ? '#/maint-bills' : '#/maintenance')) || (top === 'inventory' && href === '#/inventory') || (top === 'drivers' && href === '#/drivers') || (top === 'assets' && href === (isSupv() ? '#/assets' : ['ACCOUNTANT', 'CFO', 'ADMIN'].includes(state.me?.role) ? '#/asset-register' : '#/maintenance')) || (top === 'asset-labels' && href === '#/assets') || BOOK_PARENT[top] === href;
  if (!$('.shell')) {
    peek.list = null; peek.base = null; document.body.classList.remove('peek-open'); // a new sign-in starts with nothing open beside a list
    $('#app').innerHTML = `<div class="shell">
      <button type="button" class="skip" id="skip">Skip to content</button>
      <header class="hud" id="hud">
        ${viewBar(me.viewing)}
        <a class="hud-logo" href="#/panel" title="All applications" aria-label="All applications"><span class="hud-mark"><img src="/logo.png" alt=""></span><span class="hud-word" data-noi18n>SpicyMeal<small>ERP</small></span></a>
        <button type="button" class="hud-app" id="app-btn" aria-haspopup="menu" aria-expanded="false" title="Change application" hidden></button>
        <nav class="hud-crumb" id="crumb" aria-label="Where you are"></nav>
        <span class="grow"></span>
        <button type="button" class="hud-search" id="quick1" data-quick aria-label="Search" title="Go to… (Ctrl K)">${icon('search')}<span>Search</span><kbd data-noi18n>Ctrl K</kbd></button>
        <div class="hud-tools" id="hud-tools"></div>
        ${langSwitch()}
        <button type="button" class="hud-me" id="me-btn" aria-haspopup="menu" aria-expanded="false" aria-label="My account" title="My account"><span class="me-av" data-noi18n aria-hidden="true">${esc(initials(me.name))}</span></button>
        <button type="button" id="logout" hidden>Sign out</button>
        <i class="hud-load" aria-hidden="true"></i>
      </header>
      <nav class="rail" id="nav" aria-label="Screens of this application" hidden></nav>
      <main class="main" id="main" tabindex="-1"></main>
    </div>`;
    const out = async () => { clearInterval(cm.timer); await api('POST', '/api/logout', {}).catch(() => {}); state.me = null; smaNew.known = null; smaNew.list = []; state.items = null; state.sources = null; state.mmeta = null; cm.reorder = null; location.hash = ''; window.fxIntroReset?.(); renderLogin(); };
    $('#logout').onclick = out;
    document.body.classList.toggle('viewing', !!me.viewing);
    if (me.viewing) $('#view-stop').onclick = (e) => busy(e.target, async () => { try { await api('POST', '/api/view-as/stop', {}); switchView('#/users'); } catch (err) { toast(err.message, true); } });
    $('#me-btn').onclick = (e) => { e.stopPropagation(); meMenu(); };
    $('#app-btn').onclick = () => appMenu();
    commsShell();
    helpButtons();
    window.fxIntro?.(); // the opening: once after signing in (fx.js)
  }
  const cur = onPanel ? null : nav.find((n) => isOn(n[0]));
  const app = cur ? appOf(me, cur[0]) : null;
  if (cur) { deck.last = cur[0]; noteRecent(cur[0]); }
  document.body.classList.toggle('on-panel', onPanel);
  shellBar(app, cur, top, path.includes('/'));
  shellRail(app, cur, isOn);
  if (cm.last) applyCounts(cm.last);
  applyReorder();
  if (me.role === 'WAREHOUSE_MANAGER') loadReorder();
}

function renderLogin() {
  $('#app').innerHTML = `<div class="login">
    <div class="login-art">
      <span class="login-medal"><img class="login-logo" src="/logo.png" alt="SpicyMeal logo"></span>
      <div><h1><span>SpicyMeal</span><br>ERP System</h1></div>
    </div>
    <div class="login-form">${langSwitch()}<form id="lf" autocomplete="on">
      <div><h2 style="margin:0 0 4px">Sign in</h2><div class="muted">Use the account provided by the warehouse.</div></div>
      <label class="f">Username<input class="input" name="email" type="text" autocomplete="username" required autofocus></label>
      <label class="f">Password<input class="input" name="password" type="password" autocomplete="current-password" required></label>
      <label class="f" id="lcode" hidden>Code from your authenticator app<input class="input" name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" pattern="[0-9]{6}" placeholder="123456"></label>
      <div id="lerr" class="note bad" hidden></div>
      <button class="btn primary lg">Sign in</button>
    </form></div></div>`;
  $('#lf').onsubmit = async (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    const btn = $('button', e.target);
    btn.disabled = true;
    try {
      await api('POST', '/api/login', { email: f.get('email'), password: f.get('password'), ...(f.get('code') ? { code: f.get('code') } : {}) });
      state.me = await GET('/api/me');
      if (!location.hash || location.hash === '#/') location.hash = '#/' + startScreen();
      // No saved choice yet: keep the language picked on the sign-in page.
      if (!state.me.lang) await api('PUT', '/api/me/lang', { lang: LANG }).catch(() => {});
      else if (state.me.lang !== LANG && await setLang(state.me.lang, false)) return;
      await loadItemNames();
      router();
    } catch (err) {
      if (err.data?.need_code) { $('#lcode').hidden = false; const c = $('[name=code]', e.target); c.required = true; c.value = ''; c.focus(); }
      $('#lerr').hidden = false; $('#lerr').textContent = err.message; btn.disabled = false;
    }
  };
}

// First sign-in of a login that needs an authenticator (src/mfa.js) and has none: scan a QR code, then type the first code.
async function renderAuthenticatorSetup() {
  $('#app').innerHTML = `<div class="login">
    <div class="login-art">
      <span class="login-medal"><img class="login-logo" src="/logo.png" alt="SpicyMeal logo"></span>
      <div><h1><span>SpicyMeal</span><br>ERP System</h1><p>Welcome, ${esc(state.me.name)}. You sign in with a password and a code from an authenticator app. Set it up once to continue.</p></div>
    </div>
    <div class="login-form">${langSwitch()}<form id="af" autocomplete="off">
      <div><h2 style="margin:0 0 4px">Set up your authenticator</h2><div class="muted">Open Google Authenticator or Microsoft Authenticator on your phone, add an account and scan this code.</div></div>
      <div id="aqr" style="text-align:center"><div class="muted">Loading…</div></div>
      <label class="f">Code shown in the app<input class="input" name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" pattern="[0-9]{6}" placeholder="123456" required></label>
      <div id="aerr" class="note bad" hidden></div>
      <button class="btn primary lg">Turn on and continue</button>
      <button type="button" class="btn" id="aout">Sign out</button>
    </form></div></div>`;
  $('#aout').onclick = async () => { await api('POST', '/api/logout', {}).catch(() => {}); state.me = null; renderLogin(); };
  const err = (m) => { $('#aerr').hidden = false; $('#aerr').textContent = m; };
  try {
    const r = await api('POST', '/api/me/authenticator/start', {});
    $('#aqr').innerHTML = `<img src="${esc(r.qr)}" alt="QR code" style="width:200px;height:200px;background:#fff;border-radius:8px">
      <div class="muted" style="margin-top:6px">Can’t scan? Type this key in the app:</div><div class="code" data-noi18n style="font-weight:600;letter-spacing:1px">${esc(r.secret)}</div>`;
  } catch (x) { err(x.message); }
  $('#af').onsubmit = async (e) => {
    e.preventDefault();
    const btn = $('button.primary', e.target); btn.disabled = true;
    try {
      await api('POST', '/api/me/authenticator/confirm', { code: new FormData(e.target).get('code') });
      state.me = await GET('/api/me');
      toast('Authenticator turned on');
      if (!location.hash || location.hash === '#/') location.hash = '#/' + startScreen();
      router();
    } catch (x) { err(x.message); btn.disabled = false; }
  };
}

// First sign-in with a temporary password: the person must choose their own before anything else.
function renderFirstPassword() {
  $('#app').innerHTML = `<div class="login">
    <div class="login-art">
      <span class="login-medal"><img class="login-logo" src="/logo.png" alt="SpicyMeal logo"></span>
      <div><h1><span>SpicyMeal</span><br>ERP System</h1><p>Welcome, ${esc(state.me.name)}. You signed in with a temporary password. Choose your own to continue.</p></div>
    </div>
    <div class="login-form">${langSwitch()}<form id="fp" autocomplete="on">
      <div><h2 style="margin:0 0 4px">Choose your password</h2><div class="muted">At least 8 characters. Don’t share it with anyone.</div></div>
      <input type="text" name="username" value="${esc(state.me.email)}" autocomplete="username" hidden>
      <label class="f">Temporary password<input class="input" name="current_password" type="password" autocomplete="current-password" required></label>
      <label class="f">New password<input class="input" name="new_password" type="password" minlength="8" autocomplete="new-password" required></label>
      <label class="f">Type the new password again<input class="input" name="confirm" type="password" minlength="8" autocomplete="new-password" required></label>
      <div id="ferr" class="note bad" hidden></div>
      <button class="btn primary lg">Save and continue</button>
      <button type="button" class="btn" id="fout">Sign out</button>
    </form></div></div>`;
  $('#fout').onclick = async () => { await api('POST', '/api/logout', {}).catch(() => {}); state.me = null; renderLogin(); };
  $('#fp').onsubmit = async (e) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target));
    const err = (m) => { $('#ferr').hidden = false; $('#ferr').textContent = m; };
    if (f.new_password !== f.confirm) return err('The two new passwords are not the same');
    const btn = $('button.primary', e.target); btn.disabled = true;
    try {
      await api('POST', '/api/me/password', { current_password: f.current_password, new_password: f.new_password });
      state.me = await GET('/api/me');
      toast('Password saved');
      if (!location.hash || location.hash === '#/') location.hash = '#/' + startScreen();
      router();
    } catch (x) { err(x.message); btn.disabled = false; }
  };
}

// Moving to another screen with something typed and not saved asks first (the tab bar, a link, Back).
// The old address is put back at once; it changes only when the person says "Leave".
let shownHash = location.hash, inAppSteps = 0, leaving = false;
window.addEventListener('hashchange', async () => {
  if (location.hash === shownHash) return;
  if (state.dirty && state.me && !leaving) {
    const to = location.hash;
    history.replaceState(null, '', shownHash || '#/home');
    leaving = true;
    const go = await modal({ title: 'Leave this screen?', body: '<p>What you typed here and have not saved will be lost.</p>', ok: 'Leave', okClass: 'danger', cancel: 'Stay' });
    leaving = false;
    if (!go) return;
    state.dirty = false;
    history.replaceState(null, '', to);
  }
  shownHash = location.hash; inAppSteps += 1;
  router();
});
// "Back" buttons marked data-back return to the screen the person came from (inside the app), else to their own link.
document.addEventListener('click', (e) => {
  const a = e.target.closest('a[data-back]');
  if (!a || e.ctrlKey || e.metaKey || e.shiftKey) return;
  if (inAppSteps > 0) { e.preventDefault(); history.back(); }
});
window.addEventListener('beforeunload', (e) => { if (state.dirty) { e.preventDefault(); e.returnValue = ''; } });

// Forms on a screen whose typing must not be lost: marks the screen as "not saved" while any of them differs
// from what was loaded. saved(form) is called after that form was saved.
function guardForms(...forms) {
  forms = forms.filter(Boolean);
  const check = () => { state.dirty = forms.some((f) => formTouched(f)); };
  for (const f of forms) { f.addEventListener('input', check); f.addEventListener('change', check); }
  return { check, saved(f) { markSaved(f); check(); } };
}
function markSaved(root) {
  for (const el of root.querySelectorAll('input, select, textarea')) {
    if (el.type === 'checkbox' || el.type === 'radio') el.defaultChecked = el.checked;
    else if (el.tagName === 'SELECT') [...el.options].forEach((o) => { o.defaultSelected = o.selected; });
    else if (el.type !== 'file') el.defaultValue = el.value;
  }
}
// Reload the screen after saving one part of it, keeping what was typed in its other boxes.
async function reloadKeeping(except) {
  const main = $('#main');
  const kept = [];
  if (main) for (const el of main.querySelectorAll('form[id] input[name], form[id] select[name], form[id] textarea[name]')) {
    const f = el.form;
    if (!f || (except && except.contains(el)) || el.type === 'file' || el.type === 'hidden') continue;
    const changed = el.type === 'checkbox' || el.type === 'radio' ? el.checked !== el.defaultChecked : el.tagName === 'SELECT' ? formTouched({ querySelectorAll: () => [el] }) : el.value !== el.defaultValue;
    if (changed) kept.push([f.id, el.name, el.type === 'checkbox' || el.type === 'radio' ? el.checked : el.value]);
  }
  await router();
  for (const [fid, name, v] of kept) {
    const el = $(`#main form#${CSS.escape(fid)} [name="${CSS.escape(name)}"]`);
    if (!el) continue;
    if (typeof v === 'boolean') el.checked = v; else el.value = v;
    el.dispatchEvent(new Event('input', { bubbles: true }));
  }
}

(async function boot() {
  let me;
  try { me = await GET('/api/me'); } catch (e) {
    if (e.offline) return renderOffline(boot);
    return renderLogin();
  }
  state.me = me;
  if (state.me.lang && state.me.lang !== LANG && await setLang(state.me.lang, false)) return;
  await loadItemNames();
  router();
})();
// The server could not be reached at start: say so plainly (not a sign-in page), with a button to try again.
function renderOffline(retry) {
  $('#app').innerHTML = `<div class="login">
    <div class="login-art"><span class="login-medal"><img class="login-logo" src="/logo.png" alt="SpicyMeal logo"></span>
      <div><h1><span>SpicyMeal</span><br>ERP System</h1></div></div>
    <div class="login-form"><div class="stack">
      <div><h2 style="margin:0 0 4px">Can't reach the SpicyMeal server</h2><div class="muted">Check the internet or Wi-Fi connection, then try again. Nothing you saved before is lost.</div></div>
      <button class="btn primary" id="retry">Try again</button></div></div></div>`;
  $('#retry').onclick = (e) => { e.target.disabled = true; e.target.classList.add('is-busy'); location.reload(); };
}

/** An empty list says what to do next: the sentence, then a small button when the reader can take the step. */
const canOpen = (k) => !!(state.me && ROUTES[state.me.role]?.[k]);
const nextStep = (href, label) => (href ? `<span class="next"><a class="btn sm" href="${href}">${label}</a></span>` : '');
const emptyNote = (text, href = '', label = '') => `<div class="empty">${text}${nextStep(href, label)}</div>`;
const emptyRow = (cols, text, href = '', label = '') => `<tr><td colspan="${cols}" class="empty">${text}${nextStep(href, label)}</td></tr>`;
const head = (title, sub = '', actions = '') => `<div class="page-head"><div><h1>${title}</h1>${sub ? `<div class="sub">${sub}</div>` : ''}</div><div class="row no-print">${actions}</div></div>`;
// Item names in the reader's language. In Arabic the Arabic name comes first and the English name
// follows in small type (it still matches the cartons and codes); in English it is the other way round.
// Lines that come without item_name_ar (order lines, batches, counts) look it up in the list of names
// loaded once after signing in, by item_id and then by item_code.
const NAMES = { id: new Map(), code: new Map() };
async function loadItemNames() {
  if (LANG !== 'ar' || NAMES.id.size) return;
  try { for (const r of await GET('/api/items/names')) if (r.item_name_ar) { NAMES.id.set(r.id, r.item_name_ar); NAMES.code.set(r.item_code, r.item_name_ar); } } catch { /* the English names still show */ }
}
const arNameOf = (x) => x?.item_name_ar || (x?.item_id != null && NAMES.id.get(x.item_id)) || (x?.item_code && NAMES.code.get(x.item_code)) || '';
// one line: "name" with the other language small after it
const iName = (x) => {
  const ar = arNameOf(x), en = esc(x?.item_name);
  if (LANG === 'ar' && ar) return `<span class="in-ar" dir="auto" data-noi18n>${esc(ar)}</span> <span class="in-en" dir="ltr" data-noi18n>${en}</span>`;
  return x?.item_name_ar ? `${en} <span class="ar" data-noi18n>${esc(ar)}</span>` : en;
};
// two lines, for item pickers and stock lists: the main name on the first, the other language under it
const iBlock = (x, extra = '') => {
  const ar = arNameOf(x);
  return LANG === 'ar' && ar ? `<div class="iname" dir="auto" data-noi18n>${esc(ar)}${extra}</div><div class="ar" dir="ltr" data-noi18n>${esc(x.item_name)}</div>`
    : `<div class="iname" data-noi18n>${esc(x.item_name)}${extra}</div><div class="ar" data-noi18n>${esc(ar)}</div>`;
};
const itemCell = (l) => withPic(l, iBlock(l), '');

// ───────────────────────── shared: order detail ─────────────────────────
function lifecycle(o) {
  const steps = [['Requested', o.submitted_at], ['Accepted', o.accepted_at], [`Loaded${o.dispatched_by_name ? ' · ' + o.dispatched_by_name : ''}`, o.dispatched_at],
    ...(o.delivered_at ? [['Delivered (driver)', o.delivered_at]] : []), ['Received', o.received_at]];
  if (o.status === 'REJECTED' && o.branch_cancelled_at) return `<div class="note warn"><b>Cancelled by the branch</b> ${fmtTime(o.branch_cancelled_at)} — <span>Nobody decided on this order before its day passed, so the branch took it back. No stock moved.</span></div>`;
  if (o.status === 'REJECTED') return `<div class="note bad"><b>Rejected</b> ${fmtTime(o.accepted_at)} — ${esc(o.reject_reason)}${o.accepted_by_name ? `<div>Rejected by <b data-noi18n>${esc(o.accepted_by_name)}</b>. <span>The department that rejected the order is responsible for it.</span></div>` : ''}</div>`;
  return `<div class="summary">${steps.map(([k, t]) => `<div><div class="k">${esc(k)}</div><div style="font-weight:600;color:${t ? 'var(--ink)' : 'var(--ink-3)'}">${t ? fmtTime(t) : 'Pending'}</div></div>`).join('')}
    ${o.driver_name ? `<div><div class="k">Driver</div><div style="font-weight:600">${esc(o.driver_name)}${o.sequence ? ` · stop ${o.sequence}` : ''}</div></div>` : ''}</div>`;
}

// Which car carries each section of an order, and where it is.
function carsCard(o) {
  if (!o.sections?.length || state.me.role === 'BRANCH' && !['DISPATCHED', 'RECEIVED'].includes(o.status) && !o.sections.some((x) => x.driver_id)) return '';
  const where = (x) => (x.delivered_at ? `Delivered ${fmtTime(x.delivered_at)}` : x.loaded_at ? `On the way since ${fmtTime(x.loaded_at)}` : x.driver_id ? 'To load' : 'No car yet');
  return `<div class="card"><div class="card-h"><h3>Cars</h3><span class="muted">Each section travels in its own car</span></div><div class="tbl-wrap"><table class="t"><thead><tr><th>Section</th><th>Car</th><th>Where</th></tr></thead><tbody>
    ${o.sections.map((x) => `<tr><td><span class="sec-chip">${esc(x.section)}</span></td><td>${x.driver_name ? esc(x.driver_name) : '<span class="muted">—</span>'}</td><td class="muted">${where(x)}</td></tr>`).join('')}</tbody></table></div></div>`;
}

async function OrderDetail(main, { id }) {
  const o = await GET(`/api/orders/${id}`);
  const role = state.me.role;
  const editable = role === 'WAREHOUSE_MANAGER' && (['SUBMITTED', 'ACCEPTED', 'ASSIGNED'].includes(o.status) || o.status === 'REJECTED' && o.order_date >= state.me.today);
  const back = role === 'BRANCH' ? '#/orders' : isFin() ? '#/summary' : `#/orders?date=${o.order_date}`;
  main.innerHTML = head(`${esc(o.branch_name)} — ${fmtDate(o.order_date)} ${badge(o.status, o.discrepancies)}${urgentBadge(o)}`, `${srcTag(o.source_code, o.source_name)} Order #${o.id} · ${esc(o.branch_code)}`,
    `<a class="btn" href="${back}" ${isFin() ? 'data-back' : ''}>Back</a>${role === 'BRANCH' && o.status === 'DISPATCHED' ? `<a class="btn primary" href="#/receive/${o.id}">Confirm receiving</a>` : ''}${role === 'BRANCH' && ['DRAFT', 'SUBMITTED'].includes(o.status) && !o.too_late ? `<a class="btn primary" href="#/order/${o.id}">${o.status === 'DRAFT' ? 'Continue editing' : 'Edit order'}</a>` : ''}`)
    + `<div class="stack">${o.urgent ? `<div class="note warn"><b>Urgent order.</b> <span>Why it could not wait:</span> <span data-noi18n>${esc(o.urgent_reason || '')}</span></div>` : ''}<div class="card card-b">${lifecycle(o)}</div>${carsCard(o)}<div id="lines"></div></div>`;
  addHistory(main, 'order', o.id);
  if (editable) return ManagerReview(main, o);
  if (role === 'BRANCH' && o.status === 'SUBMITTED' && o.order_date < state.me.today) {
    $('.stack', main).insertAdjacentHTML('afterbegin', '<div class="note warn row"><div class="grow"><b>Nobody accepted or rejected this order in time.</b> <span>Cancel it to send a new order.</span></div><button class="btn" id="olate">Cancel this order</button></div>');
    $('#olate', main).onclick = async (e) => {
      if (!await modal({ title: 'Cancel this order?', body: '<p>Nothing from this order will be sent.</p>', ok: 'Cancel the order', okClass: 'danger', cancel: 'Keep' })) return;
      await busy(e.target, async () => { await api('POST', `/api/branch/orders/${o.id}/cancel-late`, {}); toast('Order cancelled'); router(); });
    };
  }

  if (o.discrepancies) {
    $('.stack', main).insertAdjacentHTML('afterbegin', `<div class="note bad"><b>${o.discrepancies} receiving difference${o.discrepancies > 1 ? 's' : ''}</b> — ${role === 'BRANCH' ? 'reported to the warehouse.' : 'the branch received a different quantity than was sent. Accepted quantities and stock are unchanged.'}${o.receiving_notes ? ` Branch note: “${esc(o.receiving_notes)}”` : ''}</div>`);
  }
  if (o.status === 'RECEIVED') {
    GET(`/api/photos?kind=RECEIVING&ref_id=${o.id}`).then((ph) => { if (ph.length && $('.stack', main)) $('.stack', main).insertAdjacentHTML('beforeend', `<div class="card card-b"><div class="k">Photos from the branch</div>${photoStrip(ph.map((p) => p.id))}</div>`); }).catch(() => {});
  }
  const showAcc = o.status !== 'DRAFT' && o.status !== 'SUBMITTED' && o.status !== 'REJECTED';
  const showRec = o.status === 'RECEIVED';
  if (role === 'WAREHOUSE_MANAGER' && o.lines.some((l) => l.short_asked)) {
    $('.stack', main).insertAdjacentHTML('afterbegin', '<div class="note warn row"><b class="grow">Some items arrived short. Choose the reason for each.</b><a class="btn primary" href="#/short-deliveries">Choose the reasons</a></div>');
  }
  $('#lines', main).innerHTML = `<div class="card"><div class="card-h"><h3>Items</h3>
    ${o.discrepancies ? `<span class="badge b-REJECTED">${o.discrepancies} receiving difference${o.discrepancies > 1 ? 's' : ''}</span>` : ''}</div>
    <div class="tbl-wrap"><table class="t"><thead><tr><th>Code</th><th>Item</th><th class="num">Requested</th>
    ${showAcc ? '<th class="num">Accepted</th>' : ''}${showRec ? '<th class="num">Received</th><th class="num">Difference</th>' : ''}</tr></thead>
    <tbody>${o.lines.map((l) => {
      const diff = showRec ? (l.received_quantity ?? 0) - (l.accepted_quantity ?? 0) : 0;
      return `<tr class="${diff ? 'flag' : ''} ${showAcc && !l.accepted_quantity ? 'dim' : ''}"><td class="code">${esc(l.item_code)}</td><td>${itemCell(l)}${shortWhy(l)}</td>
      <td class="num">${n0(l.requested_quantity)}</td>${showAcc ? `<td class="num"><b>${n0(l.accepted_quantity)}</b></td>` : ''}
      ${showRec ? `<td class="num">${n0(l.received_quantity)}</td><td class="num ${diff < 0 ? 'neg' : diff > 0 ? 'pos' : ''}">${diff ? (diff > 0 ? '+' : '') + diff : '—'}</td>` : ''}</tr>`;
    }).join('')}</tbody>
    <tfoot><tr><td></td><td>Total</td><td class="num">${n0(o.totals.requested)}</td>${showAcc ? `<td class="num">${n0(o.totals.accepted)}</td>` : ''}
    ${showRec ? `<td class="num">${n0(o.totals.received)}</td><td class="num">${n0(o.totals.received - o.totals.accepted)}</td>` : ''}</tr></tfoot></table></div>
    ${o.receiving_notes ? `<div class="card-b"><b>Receiving note:</b> ${esc(o.receiving_notes)}</div>` : ''}
    ${showRec ? `<div class="card-b muted">Received by ${esc(o.received_by_name)} on ${fmtTime(o.received_at)}</div>` : ''}</div>`;
}

// Manager: edit accepted quantities, accept / reject / revise
function ManagerReview(main, o) {
  const rejected = o.status === 'REJECTED'; // rejected by this department, which can still accept it with lower quantities
  const first = o.status === 'SUBMITTED' || rejected;
  const val = new Map(o.lines.map((l) => [l.item_id, first ? l.requested_quantity : l.accepted_quantity]));
  // available to this order = current stock (+ what this order already holds, when revising)
  const avail = (l) => l.stock + (first ? 0 : l.accepted_quantity);

  $('#lines', main).innerHTML = `<div class="card">
    <div class="card-h"><h3>${first ? 'Review & accept' : 'Adjust accepted quantities'}</h3>
      <div class="row">${first ? '<button class="btn sm" id="all-req">Set all to requested</button>' : ''}
      <span class="muted">${first ? 'Accepted quantities are deducted from stock when you accept.' : 'Changes post only the difference to stock. Locked after dispatch.'}</span></div></div>
    <div class="tbl-wrap"><table class="t"><thead><tr><th>Code</th><th>Item</th><th class="num">Available</th><th class="num">Requested</th><th class="num">Accepted</th><th class="num">Stock after</th><th></th></tr></thead>
    <tbody>${o.lines.map((l) => `<tr data-id="${l.item_id}"><td class="code">${esc(l.item_code)}</td><td>${itemCell(l)}</td>
      <td class="num">${n0(avail(l))}</td><td class="num">${n0(l.requested_quantity)}</td>
      <td class="num"><input class="qty" inputmode="numeric" pattern="[0-9]*" value="${val.get(l.item_id)}" aria-label="Accepted quantity: ${esc(l.item_name)}"></td>
      <td class="num after"></td><td><button class="btn sm ghost zero" title="Don't send this item">Remove</button></td></tr>`).join('')}</tbody>
    <tfoot><tr><td></td><td>Total</td><td></td><td class="num">${n0(o.totals.requested)}</td><td class="num" id="acc-total"></td><td></td><td></td></tr></tfoot></table></div></div>
    <div class="actionbar"><div class="grow" id="bar-msg"></div>
      ${first ? (rejected ? '' : '<button class="btn danger lg" id="reject">Reject order</button>') + '<button class="btn primary lg" id="accept">Accept & finalize</button>'
    : '<button class="btn primary lg" id="save" disabled>Save changes</button>'}</div>`;

  const recalc = () => {
    let total = 0, invalid = 0, short = 0, changed = 0;
    for (const tr of $$('tbody tr[data-id]', main)) {
      const l = o.lines.find((x) => x.item_id === Number(tr.dataset.id));
      const inp = $('.qty', tr);
      const raw = inp.value.trim();
      const v = raw === '' ? 0 : Number(raw);
      const okNum = Number.isInteger(v) && v >= 0;
      const after = avail(l) - (okNum ? v : 0);
      $('.after', tr).textContent = n0(after);
      $('.after', tr).className = 'num after ' + (after < 0 ? 'neg' : '');
      if (after >= 0 && l.reorder_level !== null && l.reorder_level !== undefined && after <= l.reorder_level) {
        $('.after', tr).innerHTML = `${n0(after)} <span class="badge b-REORDER" title="Reorder level: ${l.reorder_level}">Reorder</span>`;
      }
      inp.classList.toggle('err', !okNum);
      tr.classList.toggle('flag', okNum && after < 0);
      inp.classList.toggle('has', okNum && v !== l.requested_quantity);
      tr.classList.toggle('dim', okNum && v === 0);
      if (!okNum) invalid++;
      else if (after < 0) short++;
      if (okNum) total += v;
      if (!first && okNum && v !== l.accepted_quantity) changed++;
    }
    $('#acc-total', main).textContent = n0(total);
    const msg = $('#bar-msg', main);
    msg.innerHTML = invalid ? `<span class="note bad">${invalid} invalid quantit${invalid > 1 ? 'ies' : 'y'} — whole numbers only</span>`
      : (short ? `<span class="note warn">${short} line${short > 1 ? 's' : ''} will take stock below zero</span> ` : '') + `Accepting <b>${n0(total)}</b> units across <b>${o.lines.length}</b> lines` + (!first ? ` · ${changed} change${changed === 1 ? '' : 's'}` : '');
    const b = $('#accept, #save', main);
    b.disabled = !!invalid || total === 0 || (!first && !changed);
    if (!first) state.dirty = changed > 0;
    return { total, short, lines: $$('tbody tr[data-id]', main).map((tr) => ({ item_id: Number(tr.dataset.id), accepted_quantity: $('.qty', tr).value.trim() || 0 })) };
  };
  main.addEventListener('input', (e) => { if (e.target.matches('.qty')) recalc(); });
  main.addEventListener('click', async (e) => {
    const t = e.target;
    if (t.matches('.zero')) { $('.qty', t.closest('tr')).value = 0; recalc(); }
    if (t.id === 'all-req') { $$('tbody tr[data-id]', main).forEach((tr) => { $('.qty', tr).value = o.lines.find((x) => x.item_id === Number(tr.dataset.id)).requested_quantity; }); recalc(); }
    if (t.id === 'accept' || t.id === 'save') {
      const { total, short, lines } = recalc();
      const warn = short ? `<p class="note warn"><b>${short} item${short > 1 ? 's' : ''} will go below zero.</b> Record the supplier receipt or a stock count later to correct it.</p>` : '';
      const ok = await modal({ title: first ? `Accept ${o.branch_name}'s order?` : 'Save changes?', body: warn + (first ? `<p><b>${n0(total)}</b> units will be deducted from warehouse stock and the order will be ready for picking.</p>` : '<p>Stock will be corrected by the difference for each changed line.</p>'), ok: first ? 'Accept & finalize' : 'Save' });
      if (!ok) return;
      await busy(t, async () => {
        const r = await api('POST', `/api/orders/${o.id}/accept`, { lines, version: o.version });
        state.dirty = false;
        toast(first ? 'Order accepted — stock updated' : 'Changes saved — stock corrected');
        if (r?.expired_stock?.length) await modal({ title: 'Expired stock on the shelf', ok: 'Close', cancel: null,
          body: `<p class="note warn">Do not send expired stock. Pick from the lots that are still good, and write the expired ones off.</p><ul>${r.expired_stock.map((x) => `<li><b data-noi18n>${esc(x.item_code)} ${iName(x)}</b>: ${n0(x.expired)} expired</li>`).join('')}</ul><p><a href="#/expiry">Expiry Dates</a></p>` });
        router();
      });
    }
    if (t.id === 'reject') {
      const reason = await modal({ title: `Reject ${o.branch_name}'s order?`, body: '<p class="note warn">If you can send only part of it, go back and lower the quantities instead. If you reject the order, your department is responsible for it: the branch cannot order again for this day.</p><p>No stock will move. The branch will see the reason.</p>', ok: 'Reject order', okClass: 'danger', input: 'Reason (required)' });
      if (reason === false) return;
      if (!reason) return toast('A reason is required', true);
      await busy(t, async () => { await api('POST', `/api/orders/${o.id}/reject`, { reason }); toast('Order rejected'); router(); });
    }
  });
  recalc();
}

// ───────────────────────── BRANCH ─────────────────────────
async function BranchHome(main) {
  const h = await GET('/api/branch/home');
  const la = h.last_accepted;
  // One order for the day covers the factory and the warehouse: both cards open the same screen.
  const anyToday = h.today_orders.some(({ order: t }) => t && !t.too_late);
  const card = ({ source, order: t }) => {
    const src = srcLabel(source.code, source.name);
    const link = anyToday ? `#/order/day/${h.today}` : '#/order/new';
    return `<div class="card"><div class="card-h"><h2>${srcTag(source.code, source.name)} Today's ${esc(src.toLowerCase())} order</h2>${badge(t?.status, t?.discrepancies)}</div><div class="card-b">
      ${!t ? `<p>Not started yet.</p><a class="btn primary lg" href="${link}">Order for today</a>`
    : t.status === 'DRAFT' && t.too_late ? `<p>Draft with ${t.lines.length} item${t.lines.length === 1 ? '' : 's'} — <b>too late to send</b>. The ordering time for today has passed.</p><a class="btn" href="${link}">Order for another day</a>`
    : t.status === 'DRAFT' ? `<p>Draft with ${t.lines.length} item${t.lines.length === 1 ? '' : 's'} — <b>not sent yet</b>.</p><a class="btn primary lg" href="${link}">Continue & submit</a>`
      : `<div class="summary"><div><div class="k">Items</div><div class="v">${t.lines.length}</div></div><div><div class="k">Requested</div><div class="v">${n0(t.totals.requested)}</div></div>
          ${t.accepted_at && t.status !== 'REJECTED' ? `<div><div class="k">Accepted</div><div class="v">${n0(t.totals.accepted)}</div></div>` : ''}</div>
          ${t.status === 'REJECTED' ? `<p class="note bad">Rejected: ${esc(t.reject_reason)}</p>` : ''}
          <p class="row"><a class="btn" href="#/orders/${t.id}">View details</a>${t.status === 'SUBMITTED' ? `<a class="btn primary" href="${link}">Edit order</a>` : ''}</p>`}
    </div></div>`;
  };
  const gate = await GET('/api/branch-invoices/today').then((x) => x.gate).catch(() => ({ missing: [] }));
  main.innerHTML = head(`${esc(h.branch.branch_name)} Branch`, `Today · ${fmtDate(h.today)}`) + `<div class="stack">
    ${gate.missing.length ? `<div class="note warn row"><b class="grow">Supplier invoices to photograph before the order can be sent: <span data-noi18n>${esc(gate.missing.join(', '))}</span></b><a class="btn primary" href="#/supplier-invoices${gate.day !== h.today ? `?date=${gate.day}` : ''}">Add the photos</a></div>` : ''}
    ${h.to_receive.length ? `<div class="note warn row"><b class="grow">${h.to_receive.length} deliver${h.to_receive.length > 1 ? 'ies' : 'y'} on the way — confirm what you receive.</b>
      ${h.to_receive.map((r) => `<a class="btn primary" href="#/receive/${r.id}">Receive ${esc(srcLabel(r.source_code, r.source_name))} · ${fmtDate(r.order_date)}</a>`).join('')}</div>` : ''}
    <div class="grid2">${h.today_orders.map(card).join('')}</div>
    <div class="card"><div class="card-h"><h2>Last accepted order</h2>${la ? badge(la.status, la.discrepancies) : ''}</div>
      ${la ? `<div class="card-b"><div class="row">${srcTag(la.source_code, la.source_name)}<b>${fmtDate(la.order_date)}</b><span class="muted">${la.lines.filter((l) => l.accepted_quantity).length} items · ${n0(la.totals.accepted)} units accepted</span><span class="grow"></span><a class="btn sm" href="#/orders/${la.id}">View</a></div></div>
      <div class="tbl-wrap"><table class="t"><thead><tr><th>Item</th><th class="num">Requested</th><th class="num">Accepted</th><th class="num">Received</th></tr></thead><tbody>
      ${la.lines.slice(0, 8).map((l) => `<tr><td>${iName(l)}</td><td class="num">${n0(l.requested_quantity)}</td><td class="num"><b>${n0(l.accepted_quantity)}</b></td><td class="num">${n0(l.received_quantity)}</td></tr>`).join('')}
      ${la.lines.length > 8 ? `<tr><td colspan="4" class="muted">+ ${la.lines.length - 8} more</td></tr>` : ''}</tbody></table></div>` : '<div class="empty">No accepted orders yet.</div>'}
    </div></div>`;
}

const addDays = (d, n) => { const x = new Date(d + 'T00:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const dayNameOnly = (d) => new Date(d + 'T00:00:00Z').toLocaleDateString('en-GB', { weekday: 'long', timeZone: 'UTC' });
const dayName = (d) => (d === state.me.today ? 'Today' : d === addDays(state.me.today, 1) ? 'Tomorrow' : new Date(d + 'T00:00:00Z').toLocaleDateString('en-GB', { weekday: 'long', timeZone: 'UTC' }));

// Daily Order landing: open (not yet accepted) orders, one card per day, + "Start new order".
// A day's order covers both sources: the factory part goes to the factory manager, the warehouse part to the warehouse manager.
async function BranchOrder(main) {
  const open = await GET('/api/orders?status=DRAFT,SUBMITTED');
  const days = new Map();
  open.slice().sort((x, y) => x.order_date.localeCompare(y.order_date) || x.warehouse_id - y.warehouse_id).forEach((o) => {
    if (!days.has(o.order_date)) days.set(o.order_date, []);
    days.get(o.order_date).push(o);
  });
  const dayCard = ([d, os]) => {
    const late = os.every((o) => o.too_late);
    const drafts = os.some((o) => o.status === 'DRAFT' && !o.too_late);
    return `<div class="card"><div class="card-b row">
      <div class="grow"><b style="font-size:16px">${dayName(d)} · ${fmtDate(d)}</b>
        ${os.map((o) => `<div class="row" style="gap:8px;margin-top:6px">${srcTag(o.source_code, o.source_name)}<span class="muted">${o.line_count} item${o.line_count === 1 ? '' : 's'} · ${n0(o.requested_total)} units</span>${badge(o.status)}
          ${o.too_late ? '<b class="muted">Too late to send</b>' : o.status === 'DRAFT' ? '<b style="color:var(--warn)">Not sent yet</b>' : '<span class="muted">Sent — waiting for approval</span>'}</div>`).join('')}</div>
      ${late ? `<a class="btn" href="#/orders/${os[0].id}">View</a>` : `<a class="btn primary lg" href="#/order/day/${d}">${drafts ? 'Continue' : 'Edit order'}</a>`}
    </div></div>`;
  };
  main.innerHTML = head('Daily Order', `${esc(state.me.branch_name)} · orders you can still change`,
    '<button class="btn lg" id="urgent">Urgent order</button><button class="btn primary lg" id="start">+ Start new order</button>') + `<div class="stack">
    ${days.size ? [...days].map(dayCard).join('')
    : '<div class="card empty" style="padding:48px 16px"><p style="font-size:16px;margin:0 0 14px">No open orders.</p><button class="btn primary lg" id="start2">+ Start new order</button></div>'}
    <div class="note">Order factory and warehouse items together in one list. When you send it, the factory part goes to the factory manager and the warehouse part to the warehouse manager.
      Each part can be changed until its manager accepts it, then it moves to <a href="#/orders">My Orders</a>.</div></div>`;
  const start = () => { location.hash = '#/order/new'; };
  $('#start', main).onclick = start;
  $('#urgent', main).onclick = () => { location.hash = '#/order/urgent'; };
  if ($('#start2', main)) $('#start2', main).onclick = start;
}

// A second order on the same day, when something ran out: only when it cannot wait, with the reason. One a day.
async function UrgentOrder(main) {
  const srcs = await sources();
  const lists = await Promise.all(srcs.map((s) => items(s.id)));
  const all = lists.flat();
  main.innerHTML = head('Urgent order', `${esc(state.me.branch_name)} · only when something ran out and cannot wait for the next order`, '<a class="btn" href="#/order">Back</a>') + `<div class="stack">
    <div class="note warn">One urgent order a day. It goes straight to the manager, who accepts or rejects it, even after the ordering time has passed. Write why it cannot wait.</div>
    <div class="card card-b"><label class="f">Why it cannot wait<textarea class="input" id="ureason" rows="2" required placeholder="e.g. Chicken ran out at 3 pm, Friday night ahead"></textarea></label></div>
    <div class="card"><div class="card-h no-print"><input class="input grow" id="search" placeholder="Search item or code… / بحث" style="min-width:180px"></div>
    <div class="order-list">${srcs.map((s, k) => `<div class="part"><div class="cat src-head"><span>${srcTag(s.code, s.name)} ${esc(srcLabel(s.code, s.name))} items</span></div>
      ${categoriesOf(lists[k]).map((c) => `<div class="grp"><div class="cat"><span>${esc(c)}</span></div>${lists[k].filter((i) => i.category === c).map((i) => `<div class="irow" data-id="${i.id}" data-s="${esc((i.item_code + ' ' + i.item_name + ' ' + (i.item_name_ar || '')).toLowerCase())}">
        ${withPic(i, `<div class="iname">${esc(i.item_name)} <span class="code">${esc(i.item_code)}</span></div><div class="ar">${esc(i.item_name_ar || '')}</div>`)}
        <div class="stepper"><button type="button" data-d="-1" aria-label="Less">−</button><input class="qty" inputmode="numeric" pattern="[0-9]*" placeholder="0" aria-label="${esc(i.item_name)} quantity"><button type="button" data-d="1" aria-label="More">+</button></div></div>`).join('')}</div>`).join('')}</div>`).join('')}</div></div></div>
    <div class="actionbar"><div class="grow" id="sum"></div><button class="btn primary lg" id="usend" disabled>Send urgent order</button></div>`;
  const read = () => {
    const lines = []; let bad = 0;
    for (const r of $$('.irow', main)) {
      const inp = $('.qty', r), s = inp.value.trim(), v = s === '' ? 0 : Number(s), ok = Number.isInteger(v) && v >= 0;
      inp.classList.toggle('err', !ok); r.classList.toggle('has', ok && v > 0);
      if (!ok) bad++; else if (v > 0) lines.push({ item_id: Number(r.dataset.id), quantity: v });
    }
    $('#sum', main).innerHTML = bad ? '<span class="note bad">Fix invalid quantities (whole numbers only)</span>' : `<b>${lines.length}</b> item${lines.length === 1 ? '' : 's'} · <b>${lines.reduce((a, l) => a + l.quantity, 0)} units</b>`;
    $('#usend', main).disabled = !!bad || !lines.length;
    return lines;
  };
  main.addEventListener('input', (e) => { if (e.target.matches('.qty')) { state.dirty = true; read(); } if (e.target.id === 'search') { const s = e.target.value.trim().toLowerCase(); for (const r of $$('.irow', main)) r.hidden = s && !r.dataset.s.includes(s); for (const g of $$('.grp', main)) g.hidden = !$$('.irow', g).some((r) => !r.hidden); } });
  main.addEventListener('click', async (e) => {
    const d = e.target.dataset.d;
    if (d) { const inp = $('.qty', e.target.closest('.stepper')); inp.value = Math.max(0, (Number(inp.value) || 0) + Number(d)) || ''; state.dirty = true; read(); return; }
    if (e.target.id !== 'usend') return;
    const lines = read(), reason = $('#ureason', main).value.trim();
    if (!reason) { $('#ureason', main).focus(); return toast('Write why this order cannot wait for tomorrow', true); }
    const ok = await modal({ title: 'Send this urgent order?', ok: 'Send urgent order', body: `<p>${esc(reason)}</p><table class="t"><tbody>${lines.map((l) => { const it = all.find((x) => x.id === l.item_id); return `<tr><td>${esc(it.item_name)} <span class="ar">${esc(it.item_name_ar || '')}</span></td><td class="num"><b>${l.quantity}</b></td></tr>`; }).join('')}</tbody></table>` });
    if (!ok) return;
    await busy(e.target, async () => {
      await api('POST', '/api/branch/urgent-order', { date: state.me.today, reason, lines });
      state.dirty = false; toast('Urgent order sent to the manager'); location.hash = '#/orders';
    });
  });
}

// One order for a day, factory and warehouse items in one list: #/order/new[?date=], #/order/day/:date, or #/order/:id (opens its day).
async function DayOrderEditor(main, params, query) {
  if (params.id) {
    const o = await GET('/api/orders/' + params.id);
    location.replace(['DRAFT', 'SUBMITTED'].includes(o.status) && !o.too_late ? `#/order/day/${o.order_date}` : `#/orders/${o.id}`);
    return;
  }
  const isNew = !params.date;
  let date = params.date, free = [], onlyTo = '';
  if (isNew) {
    const info = await GET('/api/branch/day-order-dates');
    free = info.free_dates;
    // one source's earlier order is still waiting: a new order on these days can only go to the other source
    if (info.partial && info.open_sources?.length) onlyTo = `<div class="note warn"><b>${esc(srcLabel(info.open_sources[0].code, info.open_sources[0].name))} only</b> <span>The other part is still waiting for its manager: change that order instead.</span></div>`;
    if (!free.length) {
      main.innerHTML = head('Start new order', '', '<a class="btn" href="#/order">Back</a>') + '<div class="note warn">There is no day you can start a new order for: every day in the next 7 days already has an order. Change one of them instead.</div><div class="row" style="margin-top:12px"><a class="btn" href="#/orders">Open my orders</a></div>';
      return;
    }
    date = free.includes(query.date) ? query.date : info.suggested_date;
  }
  const day = await GET('/api/branch/day-order?date=' + date);
  const gate = await GET('/api/branch-invoices/today').then((x) => x.gate).catch(() => ({ missing: [] }));
  const parts = day.parts;
  const lists = await Promise.all(parts.map((p) => items(p.source.id)));
  const editParts = parts.filter((p) => p.editable);
  if (!editParts.length && !isNew) {
    const o = parts.find((p) => p.order)?.order;
    if (o) { location.replace(`#/orders/${o.id}`); return; }
  }
  const sentAll = editParts.length && editParts.every((p) => p.order?.status === 'SUBMITTED');
  const sug = await Promise.all(editParts.map((p) => GET(`/api/branch/suggest?source=${p.source.id}&date=${date}`).catch(() => ({ last: null, usual: null }))));
  const q = new Map(parts.flatMap((p) => (p.order && p.order.status !== 'REJECTED' && !p.order.too_late ? p.order.lines : []).map((l) => [l.item_id, l.requested_quantity])));
  const dateCtl = isNew
    ? `<label class="f">Order date<select class="input" id="odate" style="min-width:220px">${free.map((d) => `<option value="${d}" ${d === date ? 'selected' : ''}>${dayName(d)} · ${fmtDate(d)}</option>`).join('')}</select></label>${onlyTo}`
    : `<div class="summary"><div><div class="k">Order date</div><div class="v">${dayName(date)} · ${fmtDate(date)}</div></div></div>`;
  const partHead = (p) => `<div class="cat src-head"><span>${srcTag(p.source.code, p.source.name)} ${esc(srcLabel(p.source.code, p.source.name))} items</span>
    ${p.order ? badge(p.order.status) : ''}<span class="muted">${p.editable ? (p.order?.status === 'SUBMITTED' ? 'Sent — you can still change it' : `Goes to the ${esc(srcLabel(p.source.code, p.source.name).toLowerCase())} manager`) : esc(p.reason || '')}</span>${p.open_elsewhere && p.open_elsewhere.order_date < state.me.today ? ` <a class="btn sm" href="#/orders/${p.open_elsewhere.id}">Open that order</a>` : ''}</div>`;
  const row = (i, p) => `<div class="irow" data-id="${i.id}" data-src="${p.source.id}" data-s="${esc((i.item_code + ' ' + i.item_name + ' ' + (i.item_name_ar || '')).toLowerCase())}">
    ${withPic(i, iBlock(i, ` <span class="code">${esc(i.item_code)}</span>`))}
    ${p.editable ? `<div class="stepper"><button type="button" data-d="-1" aria-label="Less">−</button>
    <input class="qty" inputmode="numeric" pattern="[0-9]*" value="${q.get(i.id) || ''}" placeholder="0" aria-label="${esc(i.item_name)} quantity">
    <button type="button" data-d="1" aria-label="More">+</button></div>` : `<b class="num">${n0(q.get(i.id) || 0)}</b>`}</div>`;
  const partBody = (p, list) => {
    const shown = p.editable ? list : list.filter((i) => q.get(i.id));
    if (!shown.length) return `<div class="grp"><div class="empty muted">${p.editable ? 'No items.' : 'Nothing ordered.'}</div></div>`;
    return categoriesOf(shown).map((c) => `<div class="grp" data-src="${p.source.id}"><div class="cat"><span>${esc(c)}</span></div>
      ${shown.filter((i) => i.category === c).map((i) => row(i, p)).join('')}</div>`).join('');
  };
  main.innerHTML = head(`${sentAll ? 'Edit order' : 'New order'} — factory & warehouse`, `${esc(state.me.branch_name)}`, '<a class="btn" href="#/order">Back</a>') + `<div class="stack">
    ${gate.missing.length ? `<div class="note warn row"><b class="grow">This order can be saved but not sent until the supplier invoices are photographed: <span data-noi18n>${esc(gate.missing.join(', '))}</span></b><a class="btn" href="#/supplier-invoices${gate.day !== state.me.today ? `?date=${gate.day}` : ''}">Add the photos</a></div>` : ''}
    <div class="card card-b">${dateCtl}<div id="deadline" class="muted" style="margin-top:8px">${day.deadline ? `Ordering for this day closes ${fmtTime(day.deadline)}` : ''}</div></div>
    ${sug.some((x) => x.last) ? `<div class="card card-b no-print"><div class="row" style="flex-wrap:wrap"><b>Quick fill</b>
      <button type="button" class="btn" data-fill="last">Same as last order</button>
      <button type="button" class="btn" data-fill="usual">Usual for this weekday</button>
      <span class="muted">Fills the quantities; you can change them before sending.</span></div></div>` : ''}
    ${!editParts.length ? '<div class="note warn">Nothing on this day can be changed any more.</div>' : ''}
    <div class="card"><div class="card-h no-print"><input class="input grow" id="search" placeholder="Search item or code… / بحث" style="min-width:180px">
      <label class="row" style="gap:6px;font-weight:600"><input type="checkbox" id="only"> Only items I entered</label>
      <span class="row" style="gap:6px">${parts.map((p) => `<button type="button" class="btn sm" data-jump="${p.source.id}">${esc(srcLabel(p.source.code, p.source.name))} items</button>`).join('')}</span></div>
    <div class="order-list">${parts.map((p, k) => `<div class="part" data-part="${p.source.id}">${partHead(p)}${partBody(p, lists[k])}</div>`).join('')}</div></div></div>
    <div class="actionbar"><div class="grow" id="sum"></div>
      ${!editParts.length ? '' : sentAll ? '<button class="btn primary lg" id="submit">Save changes</button>'
    : '<button class="btn lg" id="save">Save draft</button><button class="btn primary lg" id="submit">Send order</button>'}</div>`;

  const itemOf = new Map(lists.flat().map((i) => [i.id, i]));
  const srcName = (id) => { const p = parts.find((x) => x.source.id === id); return srcLabel(p.source.code, p.source.name); };
  const read = () => {
    const lines = [];
    let bad = 0;
    for (const r of $$('.irow', main)) {
      const inp = $('.qty', r);
      if (!inp) { r.classList.add('has'); continue; }
      const s2 = inp.value.trim();
      const v = s2 === '' ? 0 : Number(s2);
      const ok = Number.isInteger(v) && v >= 0;
      inp.classList.toggle('err', !ok);
      inp.classList.toggle('has', ok && v > 0);
      r.classList.toggle('has', ok && v > 0);
      if (!ok) bad++; else if (v > 0) lines.push({ item_id: Number(r.dataset.id), quantity: v, src: Number(r.dataset.src) });
    }
    const per = editParts.map((p) => { const ls = lines.filter((l) => l.src === p.source.id); return ls.length ? `<b>${esc(srcLabel(p.source.code, p.source.name))}: ${ls.length} item${ls.length === 1 ? '' : 's'}</b>` : ''; }).filter(Boolean);
    $('#sum', main).innerHTML = bad ? '<span class="note bad">Fix invalid quantities (whole numbers only)</span>'
      : `${per.join(' · ') || '<b>Nothing entered yet</b>'} · <b>${lines.reduce((a, l) => a + l.quantity, 0)} units</b>`;
    if ($('#submit', main)) $('#submit', main).disabled = !!bad || !lines.length;
    if ($('#save', main)) $('#save', main).disabled = !!bad;
    return lines;
  };
  const filter = () => {
    const s2 = $('#search', main).value.trim().toLowerCase();
    const only = $('#only', main).checked;
    for (const r of $$('.irow', main)) r.hidden = (s2 && !r.dataset.s.includes(s2)) || (only && !r.classList.contains('has'));
    for (const g of $$('.grp', main)) g.hidden = !!$$('.irow', g).length && !$$('.irow', g).some((r) => !r.hidden);
  };
  main.addEventListener('input', (e) => { if (e.target.matches('.qty')) { state.dirty = true; read(); } if (e.target.id === 'search') filter(); });
  $('#only', main).onchange = filter;
  if ($('#odate', main)) $('#odate', main).onchange = (e) => { state.dirty = false; location.replace('#/order/new?date=' + e.target.value); };
  main.addEventListener('click', async (e) => {
    if (e.target.dataset.jump) { $(`.part[data-part="${e.target.dataset.jump}"]`, main).scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
    const fill = e.target.dataset.fill;
    if (fill) {
      const got = editParts.map((p, k) => [p, sug[k][fill]]).filter(([, x]) => x);
      if (!got.length) { toast(fill === 'usual' ? 'Not enough earlier orders on this weekday yet to work out a usual order' : 'No earlier order to copy', true); return; }
      if ($$('.irow.has .qty', main).length && !await modal({ title: 'Replace the quantities you entered?', ok: 'Replace' })) return;
      const want = new Map(got.flatMap(([, x]) => x.lines.map((l) => [l.item_id, l.quantity])));
      const srcs = new Set(got.map(([p]) => String(p.source.id)));
      for (const r of $$('.irow', main)) if (srcs.has(r.dataset.src) && $('.qty', r)) $('.qty', r).value = want.get(Number(r.dataset.id)) || '';
      state.dirty = true; read();
      toast(`${want.size} items filled — check and send`);
      return;
    }
    const d = e.target.dataset.d;
    if (d) {
      const inp = $('.qty', e.target.closest('.stepper'));
      inp.value = Math.max(0, (Number(inp.value) || 0) + Number(d)) || '';
      state.dirty = true; read();
      return;
    }
    if (e.target.id !== 'save' && e.target.id !== 'submit') return;
    const submit = e.target.id === 'submit';
    const lines = read();
    const chosen = isNew ? $('#odate', main).value : date;
    if (submit) {
      const bySrc = editParts.map((p) => [p, lines.filter((l) => l.src === p.source.id)]).filter(([, ls]) => ls.length);
      const ok = await modal({ title: sentAll ? 'Save changes to this order?' : 'Send this order?', ok: sentAll ? 'Save changes' : 'Send order',
        body: `<p>${fmtDate(chosen)} · Each part can still be changed until its manager accepts it.</p>
        ${bySrc.map(([p, ls]) => `<h4 class="row" style="gap:8px;margin:12px 0 4px">${srcTag(p.source.code, p.source.name)} To the ${esc(srcLabel(p.source.code, p.source.name).toLowerCase())} manager · ${ls.length} item${ls.length === 1 ? '' : 's'}</h4>
        <table class="t"><tbody>${ls.map((l) => { const it = itemOf.get(l.item_id); return `<tr><td>${iName(it)}</td><td class="num"><b>${l.quantity}</b></td></tr>`; }).join('')}</tbody></table>`).join('')}` });
      if (!ok) return;
    }
    await busy(e.target, async () => {
      await api('PUT', '/api/branch/day-order', { date: chosen, submit, lines: lines.map(({ item_id, quantity }) => ({ item_id, quantity })) });
      state.dirty = false;
      if (submit) {
        const went = [...new Set(lines.map((l) => srcName(l.src).toLowerCase()))];
        toast(sentAll ? 'Changes saved' : `Order sent to the ${went.join(' and ')}`);
        location.hash = '#/order';
      } else {
        toast('Draft saved — not sent yet');
        if (isNew) location.replace(`#/order/day/${chosen}`);
      }
    });
  });
  read();
}

async function BranchOrders(main) {
  const rows = await GET('/api/orders');
  main.innerHTML = head('My Orders', 'Requested, accepted and received quantities') + `<div class="card"><div class="tbl-wrap"><table class="t">
    <thead><tr><th>Date</th><th>From</th><th>Status</th><th class="num">Items</th><th class="num">Requested</th><th class="num">Accepted</th><th class="num">Received</th><th></th></tr></thead>
    <tbody>${rows.map((r) => `<tr class="click" data-href="#/orders/${r.id}"><td><b>${fmtDate(r.order_date)}</b></td><td>${srcTag(r.source_code, r.source_name)}</td><td>${badge(r.status, r.discrepancies)}${urgentBadge(r)}</td>
      <td class="num">${r.line_count}</td><td class="num">${n0(r.requested_total)}</td><td class="num">${n0(r.accepted_total)}</td>
      <td class="num">${r.status === 'RECEIVED' ? n0(r.received_total) : '—'}</td>
      <td>${r.status === 'DISPATCHED' ? `<a class="btn sm primary" href="#/receive/${r.id}">Receive</a>` : ''}</td></tr>`).join('')
      || emptyRow(8, 'No orders for this day yet. Branches that have not ordered are listed on your Home page.', '#/home', 'Home')}</tbody></table></div></div>`;
  clickRows(main);
}

async function BranchReceivingList(main) {
  const rows = await GET('/api/orders?status=DISPATCHED');
  if (rows.length === 1) { location.replace(`#/receive/${rows[0].id}`); return; }
  const recent = await GET('/api/orders?status=RECEIVED');
  main.innerHTML = head('Receiving', 'Confirm what actually arrived') + `<div class="stack">
    <div class="card"><div class="card-h"><h2>On the way</h2></div>${rows.length ? `<div class="tbl-wrap"><table class="t"><tbody>
      ${rows.map((r) => `<tr><td><b>${fmtDate(r.order_date)}</b></td><td>${srcTag(r.source_code, r.source_name)}</td><td>${esc(r.driver_name || '')}</td><td class="num">${n0(r.accepted_total)} units</td><td class="num"><a class="btn primary" href="#/receive/${r.id}">Receive</a></td></tr>`).join('')}
      </tbody></table></div>` : emptyNote('Nothing to receive right now. Orders appear here once the warehouse sends the car.', canOpen('orders') ? '#/orders' : '', 'My Orders')}</div>
    <div class="card"><div class="card-h"><h2>Recently received</h2></div><div class="tbl-wrap"><table class="t"><tbody>
      ${recent.slice(0, 10).map((r) => `<tr class="click" data-href="#/orders/${r.id}"><td><b>${fmtDate(r.order_date)}</b></td><td>${srcTag(r.source_code, r.source_name)}</td><td class="num">Accepted ${n0(r.accepted_total)}</td><td class="num">Received ${n0(r.received_total)}</td><td>${badge(r.status, r.discrepancies)}</td></tr>`).join('') || '<tr><td class="empty">None yet.</td></tr>'}
    </tbody></table></div></div></div>`;
  clickRows(main);
}

async function BranchReceive(main, { id }) {
  const o = await GET(`/api/orders/${id}`);
  if (o.status !== 'DISPATCHED') { location.replace(`#/orders/${id}`); return; }
  const lines = o.lines.filter((l) => l.accepted_quantity > 0);
  const rpick = photoPicker('Add photo');
  main.innerHTML = head(`Receive ${esc(srcLabel(o.source_code, o.source_name).toLowerCase())} delivery — ${fmtDate(o.order_date)}`, `${o.driver_name ? 'Driver: ' + esc(o.driver_name) + ' · ' : ''}Enter what you physically received`) + `
    <div class="note" style="margin-bottom:14px">Received quantities are pre-filled with what the warehouse sent. Change only what's different.</div>
    <div class="card"><div class="tbl-wrap"><table class="t"><thead><tr><th>Item</th><th class="num">Sent</th><th class="num">Received</th><th class="num">Diff</th></tr></thead>
    <tbody>${lines.map((l) => `<tr data-id="${l.item_id}" data-acc="${l.accepted_quantity}"><td>${itemCell(l)}<span class="code">${esc(l.item_code)}</span></td>
      <td class="num"><b>${l.accepted_quantity}</b></td>
      <td class="num"><input class="qty" inputmode="numeric" pattern="[0-9]*" value="${l.accepted_quantity}" aria-label="Received ${esc(l.item_name)}"></td>
      <td class="num diff">—</td></tr>`).join('')}</tbody></table></div>
      <div class="card-b"><label class="f">Note (optional)<textarea class="input" id="notes" rows="2" placeholder="e.g. 1 oil carton damaged"></textarea></label></div>
      <div class="card-b">${rpick.html}<div class="muted" style="margin-top:6px">Something damaged or missing? Add a photo so the warehouse can see it.</div></div></div>
    <div class="actionbar"><div class="grow" id="sum"></div><button class="btn primary lg" id="confirm">Confirm receiving</button></div>`;
  const read = () => {
    let bad = 0; const diffs = []; const out = [];
    for (const tr of $$('tbody tr', main)) {
      const inp = $('.qty', tr);
      const s = inp.value.trim();
      const v = s === '' ? NaN : Number(s);
      const ok = Number.isInteger(v) && v >= 0;
      const acc = Number(tr.dataset.acc);
      const d = ok ? v - acc : 0;
      inp.classList.toggle('err', !ok);
      tr.classList.toggle('flag', ok && d !== 0);
      $('.diff', tr).textContent = !ok ? '?' : d ? (d > 0 ? '+' : '') + d : '—';
      $('.diff', tr).className = 'num diff ' + (d < 0 ? 'neg' : d > 0 ? 'pos' : '');
      if (!ok) bad++;
      if (ok && d) diffs.push({ name: lines.find((l) => l.item_id === Number(tr.dataset.id)).item_name, acc, v });
      out.push({ item_id: Number(tr.dataset.id), received_quantity: v });
    }
    $('#sum', main).innerHTML = bad ? '<span class="note bad">Enter a whole number for every item</span>' : diffs.length ? `<span class="note warn">${diffs.length} difference${diffs.length > 1 ? 's' : ''}</span>` : '<span class="note ok">Everything matches</span>';
    $('#confirm', main).disabled = !!bad;
    return { out, diffs };
  };
  rpick.wire(main);
  main.addEventListener('input', (e) => { if (e.target.matches('.qty')) { state.dirty = true; read(); } });
  $('#confirm', main).onclick = async (e) => {
    const { out, diffs } = read();
    const ok = await modal({ title: 'Confirm receiving?', ok: 'Confirm',
      body: diffs.length ? `<p>These differences will be reported to the warehouse:</p><ul>${diffs.map((d) => `<li><b>${esc(d.name)}</b>: sent ${d.acc}, received ${d.v}</li>`).join('')}</ul>` : '<p>All items received as sent.</p>' });
    if (!ok) return;
    await busy(e.target, async () => {
      await api('POST', `/api/branch/orders/${o.id}/receive`, { lines: out, notes: $('#notes', main).value });
      await uploadPhotos('RECEIVING', o.id, rpick.get());
      state.dirty = false;
      toast(diffs.length ? `Receiving confirmed — ${diffs.length} difference${diffs.length > 1 ? 's' : ''} reported to the warehouse` : 'Receiving confirmed');
      location.hash = `#/orders/${o.id}`;
    });
  };
  read();
}

// ───────────────────────── MANAGER ─────────────────────────
const alertBadge = (k) => ({ OUT: '<span class="badge b-DIFF">Out of stock</span>', REORDER: '<span class="badge b-REORDER">Reorder</span>',
  SHORT: '<span class="badge b-ACCEPTED">Requests exceed stock</span>' })[k] || '';

async function ManagerHome(main) {
  const h = await GET('/api/manager/home');
  const c = h.counts;
  const tile = (v, l, href, hot) => `<a class="card tile ${hot && v ? 'hot' : ''}" href="${href}"><div class="v">${v}</div><div class="l">${l}</div></a>`;
  main.innerHTML = head(esc(srcLabel(h.source.code, h.source.name)), `Today · ${fmtDate(h.today)}`, '<a class="btn primary" href="#/orders?status=SUBMITTED">Review orders</a>') + `<div class="stack">
    <div class="tiles">
      ${tile(c.submitted_today, "Today's submitted orders", `#/orders?date=${h.today}`)}
      ${tile(c.waiting_approval, 'Waiting for approval', '#/orders?status=SUBMITTED', true)}
      ${tile(c.accepted_today, 'Accepted today', `#/orders?date=${h.today}&status=ACCEPTED,ASSIGNED,DISPATCHED,RECEIVED`)}
      ${tile(c.waiting_assignment, 'Need a driver', '#/picking', true)}
      ${tile(c.waiting_dispatch, 'Waiting for dispatch', '#/picking', true)}
      ${tile(c.waiting_receiving, 'Waiting for branch receiving', '#/orders?status=DISPATCHED')}
      ${tile(c.receiving_differences, 'Received with differences (14 days)', '#/orders?status=RECEIVED&diff=1', true)}
      ${tile(c.short_unexplained, 'Short items without a reason', '#/short-deliveries', true)}
      ${tile(c.returns_waiting, 'Returns from branches to confirm', '#/returns', true)}
      ${tile(c.branches_not_submitted, 'Branches not ordered today', `#/orders?date=${h.today}`)}
      ${tile(c.to_reorder, 'Items to reorder', '#/inventory?filter=reorder', true)}
      ${tile(c.expiring, 'Expired or expiring this week', '#/expiry', true)}
    </div>
    <div class="grid2">
      <div class="card"><div class="card-h"><h2>Stock alerts</h2><a class="btn sm" href="#/inventory">Set reorder levels</a></div>
        ${h.alerts.length ? `<div class="tbl-wrap"><table class="t"><thead><tr><th>Item</th><th>Alert</th><th class="num">Stock</th><th class="num">Reorder at</th><th class="num">Waiting requests</th><th></th></tr></thead><tbody>
        ${h.alerts.map((a) => `<tr class="click" data-href="#/inventory/${a.item_id}"><td><span class="code">${esc(a.item_code)}</span> ${iName(a)}</td><td>${alertBadge(a.kind)}</td>
          <td class="num ${a.stock <= 0 ? 'neg' : ''}"><b>${n0(a.stock)}</b></td><td class="num">${a.reorder_level ?? '—'}</td><td class="num">${a.pending_requested ? n0(a.pending_requested) : '—'}</td><td class="num"><a class="btn sm" href="#/quotes/new?item=${a.item_id}">Ask for a price</a></td></tr>`).join('')}
        </tbody></table></div>` : '<div class="empty">No alerts. Set a reorder level on items in Inventory to be warned before they run out.</div>'}</div>
      <div class="card"><div class="card-h"><h2>Receiving differences</h2><span class="muted">Last 14 days</span></div>
        ${h.discrepancies.length ? `<div class="tbl-wrap"><table class="t"><thead><tr><th>Date</th><th>Branch</th><th>Item</th><th class="num">Sent</th><th class="num">Received</th></tr></thead><tbody>
        ${h.discrepancies.map((d) => `<tr class="click" data-href="#/orders/${d.id}"><td>${fmtDate(d.order_date)}</td><td>${esc(d.branch_name)}</td><td>${iName(d)}</td><td class="num">${d.accepted_quantity}</td><td class="num neg">${d.received_quantity}</td></tr>`).join('')}
        </tbody></table></div>` : '<div class="empty">No differences reported.</div>'}</div>
    </div></div>`;
  clickRows(main);
}

async function ManagerOrders(main, _p, query) {
  const f = { date: query.date ?? (query.status ? 'all' : state.me.today), branch_id: query.branch_id || '', status: query.status || '', diff: query.diff || '' };
  const apiF = { ...f, date: f.date === 'all' ? '' : f.date };
  const [rows, branches] = await Promise.all([GET('/api/orders?' + qs(apiF)), GET('/api/branches')]);
  const statuses = [['', 'All statuses'], ['SUBMITTED', 'Submitted'], ['ACCEPTED', 'Accepted'], ['ASSIGNED', 'Assigned'], ['DISPATCHED', 'Dispatched'], ['RECEIVED', 'Received'], ['REJECTED', 'Rejected'], ['ACCEPTED,ASSIGNED,DISPATCHED,RECEIVED', 'All accepted'], ['RECEIVED|diff', 'Received with differences']];
  const missing = apiF.date && !f.branch_id && (!f.status) ? branches.filter((b) => !rows.some((r) => r.branch_id === b.id)) : [];
  main.innerHTML = head('Daily Orders', 'Review, adjust and accept branch orders') + `<div class="stack">
    <div class="card card-b filters no-print">
      <label class="f">Date<input class="input" type="date" id="f-date" value="${esc(apiF.date)}"></label>
      <label class="f">Branch<select class="input" id="f-branch"><option value="">All branches</option>${branches.map((b) => `<option value="${b.id}" ${String(b.id) === f.branch_id ? 'selected' : ''}>${esc(b.branch_name)}</option>`).join('')}</select></label>
      <label class="f">Status<select class="input" id="f-status">${statuses.map(([v, l]) => `<option value="${v}" ${v === (f.diff ? f.status + '|diff' : f.status) ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
      <button class="btn" id="f-any">Any date</button>
    </div>
    <div class="card"><div class="tbl-wrap"><table class="t">
      <thead><tr><th>Branch</th><th>Date</th><th>Status</th><th class="num">Lines</th><th class="num">Requested</th><th class="num">Accepted</th><th class="num">Received</th><th>Driver</th><th></th></tr></thead>
      <tbody>${rows.map((r) => `<tr class="click" data-href="#/orders/${r.id}"><td><b>${esc(r.branch_name)}</b> <span class="code">${esc(r.branch_code)}</span></td>
        <td>${fmtDate(r.order_date)}</td><td>${badge(r.status, r.discrepancies)}${urgentBadge(r)}</td><td class="num">${r.line_count}</td><td class="num">${n0(r.requested_total)}</td>
        <td class="num">${r.accepted_at ? n0(r.accepted_total) : '—'}</td><td class="num">${r.status === 'RECEIVED' ? n0(r.received_total) : '—'}</td>
        <td>${esc(r.driver_name || '')}</td><td>${r.status === 'SUBMITTED' ? '<span class="btn sm primary">Review</span>' : ''}</td></tr>`).join('')
        || '<tr><td colspan="9" class="empty">No orders match these filters.</td></tr>'}</tbody></table></div></div>
    ${missing.length ? `<div class="card card-b"><b>Not submitted for ${fmtDate(f.date)}:</b> <span class="muted">${missing.map((b) => esc(b.branch_name)).join(' · ')}</span></div>` : ''}
    </div>`;
  const go = (o) => { location.hash = '#/orders?' + qs({ ...f, ...o }); };
  $('#f-date', main).onchange = (e) => go({ date: e.target.value || 'all' });
  $('#f-branch', main).onchange = (e) => go({ branch_id: e.target.value });
  $('#f-status', main).onchange = (e) => { const [st, d] = e.target.value.split('|'); go({ status: st, diff: d ? '1' : '' }); };
  $('#f-any', main).onclick = () => go({ date: 'all' });
  clickRows(main);
}

// Drivers & Picking: cars are loaded by section (item category), not by whole order — e.g. frozen and chicken in one car,
// dry items and drinks in another. The warehouse manager chooses the cars for warehouse and factory orders alike;
// the factory manager sees what each car takes from the factory and can mark it loaded.
async function Picking(main, _p, query) {
  const date = query.date || state.me.today;
  const [p, drivers, branches, allSections] = await Promise.all([GET('/api/picking?date=' + date), GET('/api/drivers'),
    GET('/api/branches?routes=1'), GET('/api/sections')]);
  const can = p.can_assign;
  const active = drivers.filter((d) => d.active);
  const opts = (cur, none = '— No car —') => `<option value="">${none}</option>${active.map((d) => `<option value="${d.id}" ${d.id === cur ? 'selected' : ''}>${esc(d.name)}</option>`).join('')}`;
  const chip = (x) => `<span class="sec-chip">${srcTag(x.source_code, x.source_name)} ${esc(x.section)}</span>`;
  const STG = { TO_LOAD: ['To load', 'b-ACCEPTED'], ON_THE_WAY: ['On the way', 'b-DISPATCHED'], DELIVERED: ['Delivered', 'b-RECEIVED'] };
  const part = (x) => `<div class="part-h">${chip(x)}<span class="badge ${STG[x.stage][1]}">${STG[x.stage][0]}</span><span class="grow"></span>
      ${can && !x.loaded_at ? `<select class="mini-sel no-print" data-move="${x.order_id}" data-section="${esc(x.section)}" aria-label="Car for ${esc(x.section)}">${opts(x.driver_id)}</select>` : ''}
      <a class="btn sm ghost no-print" href="#/orders/${x.order_id}">View</a></div>
    <ul>${x.lines.map((l) => `<li><span><span class="code">${esc(l.item_code)}</span> ${iName(l)}</span><b>${l.quantity}</b></li>`).join('')}</ul>`;
  const stop = (st, driverId) => `<div class="stop"><div class="stop-h">
      ${driverId ? `<span class="seq">${st.sequence}</span>` : ''}<b>${esc(st.branch_name)}</b><span class="code">${esc(st.branch_code)}</span><span class="grow"></span>
      ${can && driverId && st.stage === 'TO_LOAD' ? `<input class="mini-num no-print" type="number" min="1" value="${st.sequence}" data-stop="${st.branch_id}" data-driver="${driverId}" title="Stop number" aria-label="Stop number">` : ''}</div>
    ${st.parts.map(part).join('')}</div>`;
  const loadList = (pk) => `<details class="card-b" open><summary><b>${srcTag(pk.source_code, pk.source_name)} Load at the ${esc(srcLabel(pk.source_code, pk.source_name).toLowerCase())}</b>
      <span class="muted">${pk.sections.map(esc).join(' · ')}</span>${pk.loaded ? ' <span class="badge b-DISPATCHED">Loaded</span>' : ''}</summary><table class="t" style="margin-top:6px"><tbody>
      ${pk.totals.map((i) => `<tr><td class="code">${esc(i.item_code)}</td><td>${withPic(i, iName(i), '')}${i.lots?.length ? `<div class="muted">Pick from: ${i.lots.map((l) => `<span class="${l.expired ? 'neg' : ''}">${esc(l.lot_code)}${l.supplier_lot ? ` (${esc(l.supplier_lot)})` : ''} · exp ${fmtDate(l.expiry_date)} × ${l.quantity}${l.expired ? ' — EXPIRED, do not send' : ''}</span>`).join(' · ')}</div>` : ''}</td><td class="num"><b>${i.quantity}</b></td></tr>`).join('')}</tbody></table></details>`;
  const used = p.drivers.filter((d) => d.stops.length);
  const sectionRow = (x) => {
    const one = x.driver_ids.length === 1 && !x.unassigned ? x.driver_ids[0] : null;
    const mixed = x.driver_ids.length > 1 || (x.driver_ids.length && x.unassigned);
    const done = x.loaded === x.branches;
    return `<tr><td>${chip(x)}</td><td class="num">${x.branches}</td>
      <td>${done ? '<span class="muted">Loaded</span>' : `<select class="mini-sel" data-section-car="${esc(x.section)}">${mixed ? '<option value="" selected disabled>Mixed — choose to put all in one car</option>' : ''}${opts(one, mixed ? '— Take out of cars —' : '— No car —')}</select>`}</td>
      <td class="muted">${x.unassigned ? `<b style="color:var(--warn)">${x.unassigned} without a car</b>` : x.loaded ? `${x.loaded} loaded` : ''}</td></tr>`;
  };

  main.innerHTML = head('Drivers & Picking', `${fmtDate(date)} · ${can ? 'Section → car → branch → items' : 'What each car takes from the factory'}`,
    `<input class="input" type="date" id="pdate" value="${date}">${can ? `<button class="btn" id="defaults" ${p.unassigned.length ? '' : 'disabled'}>Apply usual cars</button>` : ''}<button class="btn" id="print-all">Print all</button>`)
    + `<div class="stack">
    ${!can ? '<div class="note">The warehouse manager chooses the cars for factory orders too. Here you see what each car takes from the factory; mark it loaded when it leaves.</div>' : ''}
    ${can && p.sections.length ? `<div class="card no-print"><div class="card-h"><h2>Sections → cars</h2><span class="muted">One car can carry several sections, e.g. frozen and chicken together. Choosing a car here puts that section of every branch in it.</span></div>
      <div class="tbl-wrap"><table class="t"><thead><tr><th>Section</th><th class="num">Branches</th><th>Car</th><th></th></tr></thead><tbody>${p.sections.map(sectionRow).join('')}</tbody></table></div></div>` : ''}
    ${can && p.unassigned.length ? `<div class="card"><div class="card-h"><h2>Needs a car (${p.unassigned.reduce((n, st) => n + st.parts.length, 0)})</h2><span class="muted">Choose a car for each section, or apply the usual cars</span></div>${p.unassigned.map((st) => stop(st, null)).join('')}</div>` : ''}
    <div class="board">${used.map((d) => `<div class="card driver-card" data-driver="${d.id}"><div class="card-h"><div><h2>${esc(d.name)}</h2>
        <div class="row" style="gap:4px;flex-wrap:wrap;margin-top:4px">${[...new Map(d.stops.flatMap((st) => st.parts).map((x) => [x.section, x])).values()].map(chip).join('')}</div>
        <div class="muted">${d.stops.length} branch${d.stops.length === 1 ? '' : 'es'} · ${d.item_totals.reduce((n, i) => n + i.quantity, 0)} units · ${fmtDate(date)}</div></div>
        <div class="row no-print"><button class="btn sm" data-print="${d.id}">Print sheet</button>
        <button class="btn sm dark" data-dispatch="${d.id}" ${d.to_load ? '' : 'disabled'}>${d.to_load ? `Mark loaded (${d.to_load})` : 'Loaded'}</button></div></div>
        ${d.pickups.map(loadList).join('')}
        ${d.stops.map((st) => stop(st, d.id)).join('')}
        <div class="print-only card-b">Picked by: ____________ &nbsp; Driver signature: ____________</div></div>`).join('')}</div>
    ${!p.unassigned.length && !used.length ? '<div class="card empty">No accepted orders for this date yet. Accept orders in Daily Orders first.</div>' : ''}
    ${can ? `<details class="card no-print"><summary class="card-h" style="cursor:pointer"><h3>Usual cars & routes</h3></summary>
      <div class="card-b"><div class="row"><input class="input" id="new-driver" placeholder="New driver name"><button class="btn" id="add-driver">Add driver</button></div></div>
      <div class="card-b muted">“Apply usual cars” puts each section in its usual car. A section with no usual car goes with the branch’s usual driver.</div>
      <div class="tbl-wrap"><table class="t"><thead><tr><th>Section</th><th>Usual car</th></tr></thead><tbody>
      ${allSections.map((x) => `<tr data-usual="${esc(x.section)}"><td>${chip(x)}</td><td><select class="mini-sel us-driver">${opts(x.default_driver_id, '— Branch’s driver —')}</select></td></tr>`).join('')}
      </tbody></table></div>
      <div class="tbl-wrap"><table class="t"><thead><tr><th>Branch</th><th>Usual driver</th><th>Stop #</th></tr></thead><tbody>
      ${branches.map((b) => `<tr data-branch="${b.id}"><td><b>${esc(b.branch_name)}</b> <span class="code">${esc(b.branch_code)}</span></td>
        <td><select class="mini-sel rt-driver">${opts(b.default_driver_id, '— None —')}</select></td>
        <td><input class="mini-num rt-seq" type="number" min="1" value="${b.default_sequence ?? ''}"></td></tr>`).join('')}
      </tbody></table></div></details>` : ''}</div>`;

  const reload = () => Picking(main, {}, { date });
  $('#pdate', main).onchange = (e) => { location.hash = '#/picking?date=' + e.target.value; };
  main.onchange = async (e) => {
    const t = e.target;
    if (t.dataset.sectionCar !== undefined) {
      await busy(t, async () => { const r = await api('POST', '/api/picking/assign', { date, section: t.dataset.sectionCar, driver_id: t.value || null }); toast(`${t.dataset.sectionCar}: ${r.assigned} branch${r.assigned === 1 ? '' : 'es'} ${t.value ? 'put in the car' : 'taken out of their car'}`); await reload(); });
    }
    if (t.dataset.move) {
      await busy(t, async () => { await api('POST', '/api/picking/assign', { order_id: Number(t.dataset.move), section: t.dataset.section, driver_id: t.value || null }); toast(t.value ? `${t.dataset.section} put in the car` : `${t.dataset.section} taken out of the car`); await reload(); });
    }
    if (t.dataset.stop) {
      await busy(t, async () => { await api('POST', '/api/picking/stop', { date, driver_id: Number(t.dataset.driver), branch_id: Number(t.dataset.stop), sequence: t.value }); await reload(); });
    }
    if (t.matches('.us-driver')) {
      const sec = t.closest('tr').dataset.usual;
      await busy(t, async () => { await api('PUT', '/api/sections/car', { section: sec, driver_id: t.value || null }); toast('Usual car saved'); });
    }
    if (t.matches('.rt-driver, .rt-seq')) {
      const tr = t.closest('tr');
      await busy(t, async () => { await api('PUT', `/api/branches/${tr.dataset.branch}/route`, { driver_id: $('.rt-driver', tr).value || null, sequence: $('.rt-seq', tr).value || null }); toast('Default route saved'); });
    }
  };
  main.onclick = async (e) => {
    const t = e.target.closest('button');
    if (!t) return;
    if (t.id === 'defaults') await busy(t, async () => { const r = await api('POST', '/api/picking/apply-defaults', { date }); toast(`${r.assigned} section${r.assigned === 1 ? '' : 's'} put in their usual car`); await reload(); });
    if (t.id === 'print-all') { document.body.classList.remove('print-one'); window.print(); }
    if (t.dataset.print) {
      $$('.driver-card', main).forEach((c) => c.classList.toggle('print-me', c.dataset.driver === t.dataset.print));
      document.body.classList.add('print-one'); window.print(); document.body.classList.remove('print-one');
    }
    if (t.dataset.dispatch) {
      const d = p.drivers.find((x) => x.id === Number(t.dataset.dispatch));
      const ok = await modal({ title: `Mark ${d.name}'s car loaded?`, body: `<p>${d.to_load} section${d.to_load > 1 ? 's' : ''} will be marked as loaded and on the way. Their accepted quantities are locked after that.</p>`, ok: 'Mark loaded', okClass: 'dark' });
      if (ok) await busy(t, async () => { await api('POST', '/api/dispatch', { driver_id: d.id, date }); toast(`${d.name} loaded`); await reload(); });
    }
    if (t.id === 'add-driver') {
      const name = $('#new-driver', main).value.trim();
      if (!name) return;
      await busy(t, async () => { await api('POST', '/api/drivers', { name }); toast('Driver added'); await reload(); });
    }
  };
}

function itemPicker(list) {
  return `<datalist id="items-dl">${list.map((i) => `<option value="${esc(i.item_code)} · ${esc(i.item_name)}">${esc(i.item_name_ar || '')}</option>`).join('')}</datalist>`;
}
const findItem = (list, s) => {
  const code = String(s || '').trim().split(/[\s·]/)[0].toUpperCase();
  return list.find((i) => i.item_code === code) || list.find((i) => i.item_name.toLowerCase() === String(s).trim().toLowerCase());
};

// Sends a supplier receipt. When that supplier's invoice number is already recorded, shows the earlier receipt(s) and
// sends again only with a reason, which is kept in the change log. Returns null when nothing was saved.
async function sendReceipt(path, body) {
  try { return await api('POST', path, body); } catch (err) {
    if (!err.data?.duplicate) throw err;
    const found = `<div class="note warn"><b>${esc(err.message)}</b></div><ul style="margin:10px 0;padding-inline-start:18px">${err.data.duplicates.map((d) => `<li data-noi18n><b>${esc(d.what)}</b> — ${esc(d.detail)}</li>`).join('')}</ul><div class="muted">Nothing was saved. Save it only if this really is another delivery.</div>`;
    const reason = await modal({ title: 'Possible duplicate', body: found, ok: 'Save anyway', okClass: 'danger', input: 'Reason' });
    if (reason === false) return null;
    if (!reason) { toast('A reason is required', true); return null; }
    return api('POST', path, { ...body, override_reason: reason });
  }
}

async function SupplierReceiving(main) {
  const [list, suppliers, recent] = await Promise.all([items(), GET('/api/suppliers'), GET('/api/supplier-receipts')]);
  main.innerHTML = head(isFactoryMgr() ? 'Purchases' : 'Supplier Receiving', isFactoryMgr() ? 'Record raw chicken and other goods bought — stock increases on confirm' : 'Record goods received — stock increases on confirm') + `<div class="stack">
    <div class="card"><div class="card-b filters">
      <label class="f grow">Supplier<input class="input" id="sup" list="sup-dl" placeholder="e.g. ABC Food" autocomplete="off"></label>
      <datalist id="sup-dl">${suppliers.map((s) => `<option value="${esc(s.supplier_name)}">`).join('')}</datalist>
      <label class="f">Date received<input class="input" type="date" id="rdate" value="${state.me.today}" max="${state.me.today}"></label>
      <label class="f">Supplier invoice no.<input class="input" id="rinv" placeholder="If you have it"></label>
    </div>
    ${itemPicker(list)}
    <div class="tbl-wrap"><table class="t"><thead><tr><th style="width:50%">Item</th><th class="num">Quantity received</th><th class="num">Unit price SAR <span class="muted">(optional)</span></th><th>Expiry date · batch no. <span class="muted">(optional)</span></th>${isFactoryMgr() ? '<th class="num">Weight kg <span class="muted">(optional)</span></th>' : ''}<th></th></tr></thead><tbody id="rl"></tbody></table></div>
    <div class="card-b row"><button class="btn" id="addl">+ Add line</button><span class="grow"></span>
      <label class="f grow">Note (optional)<input class="input" id="rnote" placeholder="Delivery note number, remarks"></label></div>
    <div class="card-b"><label class="f grow">Why is there no purchase order?<input class="input" id="rwhy" maxlength="300" placeholder="e.g. Urgent, bought the same day"></label>
      <div class="muted">The CFO is told each time goods arrive without a purchase order. If there is one, use Receive delivery on that order.</div></div></div>
    <div class="actionbar"><div class="grow" id="rsum"></div><button class="btn primary lg" id="rsave">Confirm receipt</button></div>
    <div class="card"><div class="card-h"><h2>Recent receipts</h2></div><div class="tbl-wrap"><table class="t">
      <thead><tr><th>Date</th><th>Supplier</th><th>Items</th><th class="num">Amount SAR</th><th>By</th></tr></thead><tbody>
      ${recent.map((r) => { const priced = r.lines.every((l) => l.unit_cost_h != null); return `<tr class="${r.cancelled_at ? 'dim' : ''}"><td>${fmtDate(r.received_date)}</td><td><b>${esc(r.supplier_name)}</b>${r.cancelled_at ? ` <span class="badge b-REJECTED">Cancelled</span><div data-noi18n>${esc(r.cancel_reason || '')}</div>` : ''}${r.invoice_no ? `<div>Invoice ${esc(r.invoice_no)}</div>` : ''}${r.notes ? `<div class="muted">${esc(r.notes)}</div>` : ''}${r.no_po_reason ? `<div class="muted"><span>No purchase order:</span> <span data-noi18n>${esc(r.no_po_reason)}</span></div>` : ''}</td>
        <td>${r.lines.map((l) => `<div><span class="code">${esc(l.item_code)}</span> ${iName(l)} — <b>${l.quantity}</b>${l.unit_cost_h != null ? ` <span class="muted">× ${(l.unit_cost_h / 100).toFixed(2)}</span>` : ''}</div>`).join('')}</td>
        <td class="num">${priced ? (r.lines.reduce((a, l) => a + l.quantity * l.unit_cost_h, 0) / 100).toLocaleString('en-US', { minimumFractionDigits: 2 }) : '<span class="muted">—</span>'}</td><td class="muted">${esc(r.received_by_name)}</td></tr>`; }).join('') || '<tr><td colspan="5" class="empty">No receipts yet.</td></tr>'}
      </tbody></table></div></div></div>`;
  const addLine = () => {
    const tr = document.createElement('tr');
    tr.innerHTML = `<td><input class="input it" list="items-dl" placeholder="Type code or name…" style="width:100%"><div class="muted it-ok"></div></td>
      <td class="num"><input class="qty" inputmode="numeric" pattern="[0-9]*" placeholder="0"></td><td class="num"><input class="money price" inputmode="decimal" placeholder="0.00"></td><td><input class="input exp" type="date" min="${state.me.today}" style="width:150px"><input class="input slot" placeholder="Supplier batch no." maxlength="40" style="width:150px;margin-top:4px"></td>${isFactoryMgr() ? '<td class="num"><input class="money kgw" inputmode="decimal" placeholder="kg" style="width:90px"></td>' : ''}<td><button class="btn sm ghost rm">Remove</button></td>`;
    $('#rl', main).appendChild(tr);
    $('.it', tr).focus();
  };
  const read = () => {
    const lines = []; let bad = 0;
    for (const tr of $$('#rl tr', main)) {
      const it = findItem(list, $('.it', tr).value);
      const qv = $('.qty', tr).value.trim();
      const q = Number(qv);
      const pv = $('.price', tr).value.trim().replace(/,/g, '');
      const priceOk = !pv || /^\d+(\.\d{1,2})?$/.test(pv);
      $('.price', tr).classList.toggle('err', !priceOk);
      const empty = !$('.it', tr).value.trim() && !qv && !pv;
      $('.it-ok', tr).innerHTML = it ? `<span class="ar">${esc(it.item_name_ar || '')}</span>` : ($('.it', tr).value.trim() ? '<span class="neg">Unknown item — pick from the list</span>' : '');
      const ok = empty || (it && Number.isInteger(q) && q > 0 && priceOk);
      $('.qty', tr).classList.toggle('err', !empty && !(Number.isInteger(q) && q > 0) && qv !== '');
      if (!ok) bad++; else if (!empty) lines.push({ item: it, item_id: it.id, quantity: q, unit_price: pv || null, expiry_date: $('.exp', tr).value || null, supplier_lot: $('.slot', tr).value.trim() || null, weight_kg: $('.kgw', tr)?.value.trim() || null });
    }
    const supOk = $('#sup', main).value.trim(), whyOk = $('#rwhy', main).value.trim();
    $('#rsum', main).innerHTML = bad ? '<span class="note bad">Complete or remove incomplete lines</span>' : `<b>${lines.length}</b> line${lines.length === 1 ? '' : 's'} · <b>${lines.reduce((s, l) => s + l.quantity, 0)}</b> units${lines.length && supOk && !whyOk ? ' <span class="neg">Say why there is no purchase order</span>' : ''}`;
    $('#rsave', main).disabled = !!bad || !lines.length || !supOk || !whyOk;
    return lines;
  };
  addLine();
  $('#addl', main).onclick = addLine;
  main.addEventListener('input', () => { state.dirty = true; read(); });
  main.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.matches('#rl .qty')) { e.preventDefault(); addLine(); } });
  main.addEventListener('click', (e) => { if (e.target.matches('.rm')) { e.target.closest('tr').remove(); read(); } });
  $('#rsave', main).onclick = async (e) => {
    const lines = read();
    const sup = $('#sup', main).value.trim();
    const ok = await modal({ title: `Confirm ${isFactoryMgr() ? 'purchase' : 'receipt'} from ${sup}?`, ok: 'Confirm & add to stock',
      body: `<table class="t"><tbody>${lines.map((l) => `<tr><td class="code">${esc(l.item.item_code)}</td><td>${iName(l.item)}</td><td class="num pos">+${l.quantity}</td><td class="num muted">${l.unit_price ? '× ' + esc(l.unit_price) : ''}</td></tr>`).join('')}</tbody></table>` });
    if (!ok) return;
    await busy(e.target, async () => {
      const r = await sendReceipt('/api/supplier-receipts', { supplier_name: sup, date: $('#rdate', main).value, notes: $('#rnote', main).value, invoice_no: $('#rinv', main).value, no_po_reason: $('#rwhy', main).value, lines: lines.map(({ item_id, quantity, unit_price, expiry_date, supplier_lot, weight_kg }) => ({ item_id, quantity, unit_price, expiry_date, supplier_lot, weight_kg })) });
      if (!r) return;
      state.dirty = false; toast('Receipt recorded — stock increased'); router();
    });
  };
  read();
}

async function cancelBatch(btn) {
  const reason = await modal({ title: 'Cancel this production batch?', body: '<p>What was produced comes out of stock and what was used goes back in. This cannot be undone: record the batch again if it was real.</p>', ok: 'Cancel the batch', okClass: 'danger', cancel: 'Keep', input: 'Why is it cancelled?' });
  if (!reason) return;
  await busy(btn, async () => { await api('POST', `/api/production/${btn.dataset.pcancel}/cancel`, { reason }); toast('Batch cancelled — stock updated'); router(); });
}

async function Production(main) {
  if (!isFactoryMgr()) { location.replace('#/home'); return; }
  const [list, recent, rec] = await Promise.all([items(), GET('/api/production'), GET('/api/factory/recipes')]);
  const raw = list.filter((i) => !i.orderable);
  const recipeOf = new Map(rec.products.map((p) => [p.id, p.lines]));
  main.innerHTML = head('Production', 'Record raw chicken used and the cuts produced — stock updates on confirm') + `<div class="stack">
    ${itemPicker(list)}
    <div class="card"><div class="card-b filters">
      <label class="f">Production date<input class="input" type="date" id="pdate" value="${state.me.today}" max="${state.me.today}"></label>
      <label class="f grow">Note (optional)<input class="input" id="pnote" placeholder="e.g. Morning cut — batch 1"></label>
      <label class="f">Expiry date of what is produced (optional)<input class="input" type="date" id="pexpiry" min="${state.me.today}"></label></div></div>
    <div class="grid2">
      <div class="card"><div class="card-h"><h2>Used <span class="muted">(stock goes down)</span></h2></div>
        <div class="tbl-wrap"><table class="t"><thead><tr><th style="width:55%">Item</th><th class="num">Qty</th><th class="num">Kg <span class="muted">(optional)</span></th><th></th></tr></thead><tbody id="in"></tbody></table></div>
        <div class="card-b"><button class="btn" data-add="in">+ Add item used</button></div></div>
      <div class="card"><div class="card-h"><h2>Produced <span class="muted">(stock goes up)</span></h2></div>
        <div class="tbl-wrap"><table class="t"><thead><tr><th style="width:55%">Item</th><th class="num">Qty</th><th class="num">Kg <span class="muted">(optional)</span></th><th></th></tr></thead><tbody id="out"></tbody></table></div>
        <div class="card-b"><button class="btn" data-add="out">+ Add item produced</button></div></div>
    </div>
    <div class="actionbar"><div class="grow" id="psum"></div><button class="btn primary lg" id="psave">Confirm production</button></div>
    <div class="card"><div class="card-h"><h2>Recent production</h2></div><div class="tbl-wrap"><table class="t">
      <thead><tr><th>Date</th><th>#</th><th>Used</th><th>Produced</th><th>Note</th><th>By</th><th></th></tr></thead><tbody>
      ${recent.map((b) => `<tr class="${b.cancelled_at ? 'dim' : ''}"><td>${fmtDate(b.production_date)}</td><td>${b.id}</td>
        <td>${b.lines.filter((l) => l.direction < 0).map((l) => `<div>${iName(l)} <b class="neg">−${l.quantity}</b>${l.weight_g ? ` <span class="muted">${kg(l.weight_g)} kg</span>` : ''}</div>`).join('') || '—'}</td>
        <td>${b.lines.filter((l) => l.direction > 0).map((l) => `<div>${iName(l)} <b class="pos">+${l.quantity}</b>${l.weight_g ? ` <span class="muted">${kg(l.weight_g)} kg</span>` : ''}</div>`).join('')}</td>
        <td class="muted">${esc(b.notes || '')}${b.cancelled_at ? `<div><span class="badge b-REJECTED">Cancelled</span> <span data-noi18n>${esc(b.cancel_reason || '')}</span></div>` : ''}</td><td class="muted">${esc(b.created_by_name)}</td>
        <td>${b.cancelled_at ? '' : `<a class="btn sm" href="#/labels/${b.id}">Labels</a> <button class="btn sm" data-pcancel="${b.id}">Cancel</button>`}</td></tr>`).join('') || emptyRow(7, 'No production recorded yet. Record each batch as it comes off the line.')}
      </tbody></table></div></div></div>`;
  const addLine = (where, preset) => {
    const tr = document.createElement('tr');
    tr.innerHTML = `<td><input class="input it" list="items-dl" placeholder="Type code or name…" style="width:100%" value="${preset ? esc(preset.item_code + ' · ' + preset.item_name) : ''}"><div class="muted it-ok"></div></td>
      <td class="num"><input class="qty" inputmode="numeric" pattern="[0-9]*" placeholder="0"></td><td class="num"><input class="money kgw" inputmode="decimal" placeholder="kg" style="width:84px"></td><td><button class="btn sm ghost rm">Remove</button></td>`;
    $('#' + where, main).appendChild(tr);
    return tr;
  };
  const readSide = (where) => {
    const lines = []; let bad = 0;
    for (const tr of $$(`#${where} tr`, main)) {
      const txt = $('.it', tr).value.trim();
      const it = findItem(list, txt);
      const qv = $('.qty', tr).value.trim();
      const q = Number(qv);
      const empty = !txt && !qv;
      $('.it-ok', tr).innerHTML = it ? `<span class="ar">${esc(it.item_name_ar || '')}</span>` : (txt ? '<span class="neg">Unknown item — pick from the list</span>' : '');
      const qtyBad = qv !== '' && !(Number.isInteger(q) && q > 0);
      $('.qty', tr).classList.toggle('err', qtyBad);
      const kv = $('.kgw', tr).value.trim().replace(/,/g, ''); const kgBad = kv !== '' && !/^\d+(\.\d{1,3})?$/.test(kv);
      $('.kgw', tr).classList.toggle('err', kgBad);
      if ((txt && !it) || qtyBad || kgBad || (!txt && qv !== '')) bad++;
      else if (it && qv !== '') lines.push({ item: it, item_id: it.id, quantity: q, weight_kg: kv || null }); // item with blank qty = ignored
    }
    return { lines, bad };
  };
  const read = () => {
    const i = readSide('in'), o = readSide('out');
    const bad = i.bad + o.bad;
    $('#psum', main).innerHTML = bad ? '<span class="note bad">Complete or remove incomplete lines</span>'
      : `Used <b>${i.lines.reduce((a, l) => a + l.quantity, 0)}</b> · Produced <b>${o.lines.reduce((a, l) => a + l.quantity, 0)}</b> across ${o.lines.length} item${o.lines.length === 1 ? '' : 's'}`;
    // what the recipes expect for what is being produced, against what was entered as used
    if (!bad && o.lines.length) {
      const exp = new Map(); let noRecipe = 0;
      for (const l of o.lines) { const rl = recipeOf.get(l.item_id) || []; if (!rl.length) noRecipe++; for (const r of rl) exp.set(r.input_item_id, { name: r.item_name, q: (exp.get(r.input_item_id)?.q || 0) + l.quantity * r.quantity }); }
      const notes = [...exp].map(([k, e]) => { const used = i.lines.filter((x) => x.item_id === k).reduce((a, x) => a + x.quantity, 0); const over = e.q ? ((used - e.q) / e.q) * 100 : 0;
        return `<span class="${over > 5 ? 'neg' : 'muted'}">Recipe expects ${q3(Math.round(e.q * 100) / 100)} ${esc(e.name)}${used ? ` · you entered ${used}${Math.abs(over) >= 1 ? ` (${over > 0 ? '+' : ''}${Math.round(over)}%)` : ''}` : ''}</span>`; });
      if (noRecipe && !exp.size) notes.push('<span class="muted">No recipe for these products yet</span>');
      $('#psum', main).innerHTML += notes.length ? '<div style="font-size:13px;margin-top:2px">' + notes.join(' · ') + '</div>' : '';
    }
    $('#psave', main).disabled = !!bad || !o.lines.length;
    return { i, o };
  };
  raw.forEach((r) => addLine('in', r));
  addLine('out');
  main.addEventListener('input', () => { state.dirty = true; read(); });
  main.addEventListener('click', (e) => {
    if (e.target.matches('.rm')) { e.target.closest('tr').remove(); read(); }
    if (e.target.dataset.add) { $('.it', addLine(e.target.dataset.add)).focus(); read(); }
    if (e.target.dataset.pcancel) cancelBatch(e.target);
  });
  main.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.matches('#out .qty')) { e.preventDefault(); $('.it', addLine('out')).focus(); } });
  $('#psave', main).onclick = async (e) => {
    const { i, o } = read();
    const row = (l, sign) => `<tr><td class="code">${esc(l.item.item_code)}</td><td>${iName(l.item)}</td><td class="num ${sign < 0 ? 'neg' : 'pos'}">${sign < 0 ? '−' : '+'}${l.quantity}</td></tr>`;
    const ok = await modal({ title: 'Confirm production?', ok: 'Confirm & update stock',
      body: `<table class="t"><tbody>${i.lines.map((l) => row(l, -1)).join('')}${o.lines.map((l) => row(l, 1)).join('')}</tbody></table>${i.lines.length ? '' : '<p class="note warn" style="margin-top:10px">No raw material entered as used — only the produced items will be added.</p>'}` });
    if (!ok) return;
    await busy(e.target, async () => {
      const r = await api('POST', '/api/production', { date: $('#pdate', main).value, notes: $('#pnote', main).value,
        inputs: i.lines.map(({ item_id, quantity, weight_kg }) => ({ item_id, quantity, weight_kg })), outputs: o.lines.map(({ item_id, quantity, weight_kg }) => ({ item_id, quantity, weight_kg, expiry_date: $('#pexpiry', main).value || null })) });
      state.dirty = false;
      if (r.negative_stock?.length) await modal({ title: 'Stock below zero', ok: 'OK', cancel: null, body: `<p class="note warn"><span>This batch used more than the factory had of:</span> ${r.negative_stock.map((x) => `<b data-noi18n>${esc(x.item_code)} ${esc(LANG === 'ar' ? x.item_name_ar || x.item_name : x.item_name)} (${x.stock})</b>`).join(', ')}. <span>Check the item and the quantity, or record the delivery that is missing.</span></p>` });
      else toast('Production recorded — stock updated');
      router();
    });
  };
  read();
}

async function Inventory(main, _p, query) {
  const rows = await GET('/api/inventory');
  const nReorder = rows.filter((r) => r.needs_reorder).length;
  const status = (r) => (r.stock <= 0 && (r.last_movement || r.reorder_level !== null) ? alertBadge('OUT') : r.needs_reorder ? alertBadge('REORDER') : '');
  main.innerHTML = head('Inventory', 'Calculated from transactions — click an item to see why. Set “Reorder at” to be alerted before an item runs out.',
    `${nReorder ? `<a class="btn primary" href="#/quotes/new?item=${rows.filter((r) => r.needs_reorder).slice(0, 40).map((r) => r.id).join(',')}">Ask for a quotation</a>` : ''}<a class="btn" href="#/count">Stock count</a><a class="btn" href="#/supplier">${isFactoryMgr() ? 'Purchases' : 'Receive goods'}</a>`) + `
    <div class="card"><div class="card-h no-print"><input class="input grow" id="s" placeholder="Search code or name…" value="${esc(query.q || '')}">
      <select class="input" id="cat"><option value="">All categories</option>${categoriesOf(rows).map((c) => `<option ${c === query.cat ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select>
      <label class="row" style="gap:6px;font-weight:600"><input type="checkbox" id="only" ${query.filter === 'reorder' ? 'checked' : ''}> Only items to reorder <span class="badge ${nReorder ? 'b-REORDER' : ''}" id="nre">${nReorder}</span></label></div>
    <div class="tbl-wrap"><table class="t"><thead><tr><th>Code</th><th>Item</th><th>Category</th><th class="num">Current stock</th><th class="num">Reorder at</th><th>Status</th><th>Last movement</th></tr></thead>
    <tbody>${rows.map((r) => `<tr class="click ${r.needs_reorder || r.stock < 0 ? 'warnrow' : ''}" data-id="${r.id}" data-stock="${r.stock}" data-href="#/inventory/${r.id}" data-cat="${esc(r.category)}" data-s="${esc((r.item_code + ' ' + r.item_name + ' ' + (r.item_name_ar || '')).toLowerCase())}">
      <td class="code">${esc(r.item_code)}</td><td>${itemCell(r)}${r.orderable ? '' : '<span class="badge">Internal — not orderable</span>'}</td><td class="muted">${esc(r.category)}</td>
      <td class="num ${r.stock <= 0 ? 'neg' : ''}" style="font-size:15px"><b>${n0(r.stock)}</b> <span class="muted">${esc(r.unit)}</span></td>
      <td class="num"><input class="qty rl" inputmode="numeric" pattern="[0-9]*" value="${r.reorder_level ?? ''}" placeholder="—" aria-label="Reorder level for ${esc(r.item_name)}" style="width:72px"></td>
      <td class="st">${status(r)}</td><td class="muted">${fmtTime(r.last_movement)}</td></tr>`).join('')}</tbody></table></div></div>`;
  const filter = () => {
    const s = $('#s', main).value.trim().toLowerCase(); const c = $('#cat', main).value; const only = $('#only', main).checked;
    $$('tbody tr', main).forEach((tr) => { tr.hidden = (s && !tr.dataset.s.includes(s)) || (c && tr.dataset.cat !== c) || (only && !tr.classList.contains('warnrow')); });
  };
  $('#s', main).oninput = filter; $('#cat', main).onchange = filter; $('#only', main).onchange = filter;
  main.addEventListener('change', async (e) => {
    if (!e.target.matches('.rl')) return;
    const inp = e.target; const tr = inp.closest('tr'); const v = inp.value.trim();
    if (v !== '' && !(Number.isInteger(Number(v)) && Number(v) >= 0)) { inp.classList.add('err'); return toast('Reorder level must be a whole number', true); }
    inp.classList.remove('err');
    await busy(inp, async () => {
      const r = await api('PUT', `/api/items/${tr.dataset.id}/reorder`, { reorder_level: v });
      const stock = Number(tr.dataset.stock);
      const need = r.reorder_level !== null && stock <= r.reorder_level;
      tr.classList.toggle('warnrow', need || stock < 0);
      $('.st', tr).innerHTML = stock <= 0 && r.reorder_level !== null ? alertBadge('OUT') : need ? alertBadge('REORDER') : '';
      $('#nre', main).textContent = $$('tbody tr.warnrow', main).length;
      toast(r.reorder_level === null ? 'Reorder alert removed' : `Alert when stock ≤ ${r.reorder_level}`);
      renderShell(parseHash().path);
    });
  });
  filter(); clickRows(main);
}

async function ItemLedger(main, { id }) {
  const l = await GET('/api/inventory/' + id);
  const ref = (t) => t.reference_type === 'ORDER' ? `<a href="#/orders/${t.reference_id}">Order #${t.reference_id}</a> · ${esc(t.branch_name)}`
    : t.reference_type === 'SUPPLIER_RECEIPT' ? `Receipt #${t.reference_id} · ${esc(t.supplier_name)}`
      : t.reference_type === 'PRODUCTION' ? `<a href="#/production">Production #${t.reference_id}</a>`
        : KIND_LABEL[t.reference_type] ? esc(t.note || '') : `Count #${t.reference_id}`;
  main.innerHTML = head(`${esc(l.item.item_name)} <span class="code" style="font-size:15px">${esc(l.item.item_code)}</span>`, `<span class="ar">${esc(l.item.item_name_ar || '')}</span> · ${esc(l.item.category)}`, `<a class="btn" href="#/inventory">Back to inventory</a><a class="btn primary" href="#/quotes/new?item=${l.item.id}">Ask for a quotation</a>`) + `
    <div class="stack"><div class="card card-b summary"><div class="row nowrap" style="align-items:center;gap:12px">${itemPic(l.item)}<button class="btn no-print" id="ipic">${l.item.photo ? 'Change picture' : 'Add picture'}</button></div><div><div class="k">Current stock</div><div class="v" style="font-size:28px">${n0(l.stock)}</div></div>
      <div><div class="k">Transactions</div><div class="v">${l.transactions.length}</div></div>
      <div class="grow"></div>
      <div class="row no-print" style="align-items:flex-end"><label class="f">Unit<input class="input" id="unit" list="units" value="${esc(l.item.unit)}" maxlength="30" style="width:140px"></label>
        <datalist id="units"><option value="unit"><option value="carton"><option value="box"><option value="pack"><option value="bag"><option value="bottle"><option value="can"><option value="roll"><option value="piece"><option value="kg"><option value="liter"></datalist>
        <button class="btn" id="save-unit">Save unit</button>
        <label class="f">Reorder at<input class="input" id="rlevel" inputmode="numeric" value="${l.item.reorder_level ?? ''}" placeholder="no alert" style="width:110px"></label>
        <button class="btn" id="save-rl">Save</button></div></div>
      ${l.item.reorder_level !== null && l.stock <= l.item.reorder_level ? `<div class="note warn"><b>Reorder now:</b> stock ${n0(l.stock)} is at or below the reorder level (${l.item.reorder_level}).</div>` : ''}
    <div class="card"><div class="card-h"><h2>Stock ledger</h2><span class="muted">Newest first · every change and its source</span></div><div class="tbl-wrap"><table class="t">
      <thead><tr><th>Date & time</th><th>Type</th><th>Reference</th><th class="num">In</th><th class="num">Out</th><th class="num">Balance</th><th>By</th><th>Note</th></tr></thead>
      <tbody>${l.transactions.map((t) => `<tr><td>${fmtTime(t.created_at)}</td><td>${esc(KIND_LABEL[t.reference_type] || TX_LABEL[t.transaction_type] || t.transaction_type)}</td><td>${ref(t)}</td>
        <td class="num pos">${t.direction > 0 ? '+' + t.quantity : ''}</td><td class="num neg">${t.direction < 0 ? '−' + t.quantity : ''}</td>
        <td class="num"><b>${n0(t.balance)}</b></td><td class="muted">${esc(t.created_by_name)}</td><td class="muted">${esc(t.note || '')}</td></tr>`).join('') || '<tr><td colspan="8" class="empty">No movements yet.</td></tr>'}
      </tbody></table></div></div></div>`;
  addHistory(main, 'item', l.item.id);
  $('#ipic', main).onclick = async () => { if (await editItemPicture(l.item)) router(); };
  $('#save-rl', main).onclick = (e) => busy(e.target, async () => {
    const r = await api('PUT', `/api/items/${l.item.id}/reorder`, { reorder_level: $('#rlevel', main).value.trim() });
    toast(r.reorder_level === null ? 'Reorder alert removed' : `Alert when stock ≤ ${r.reorder_level}`); router();
  });
  $('#save-unit', main).onclick = (e) => busy(e.target, async () => {
    await api('PUT', `/api/items/${l.item.id}/unit`, { unit: $('#unit', main).value });
    state.items = null; toast('Unit saved');
  });
}

async function StockCount(main) {
  const [rows, history, sugg] = await Promise.all([GET('/api/inventory'), GET('/api/stock-counts'), GET('/api/stock-counts/suggest?n=10')]);
  const todays = new Set(sugg.map((x) => x.item_id)); let onlyTodays = false;
  main.innerHTML = head('Stock Count', 'Enter physical counts — adjustments are posted only when you confirm') + `<div class="stack">
    <div class="card"><div class="card-b filters">
      <label class="f">Count date<input class="input" type="date" id="cdate" value="${state.me.today}" max="${state.me.today}"><span class="muted">A count dated earlier is compared with the stock at the end of that day.</span></label>
      <label class="f grow">Reason (required)<input class="input" id="reason" list="reasons" placeholder="e.g. Monthly count"></label>
      <datalist id="reasons"><option value="Monthly count"><option value="Weekly count"><option value="Opening balance"><option value="Damaged goods"><option value="Expired goods"><option value="Correction"></datalist>
    </div>
    <div class="card-h no-print" style="border-top:1px solid var(--line)"><input class="input grow" id="s" placeholder="Search code or name…">
      <select class="input" id="cat"><option value="">All categories</option>${categoriesOf(rows).map((c) => `<option>${esc(c)}</option>`).join('')}</select>
      <label class="row" style="gap:6px;font-weight:600"><input type="checkbox" id="only"> Only counted</label>
      <button class="btn" id="todays" type="button">Today’s list (${sugg.length})</button></div>
    <div class="tbl-wrap"><table class="t"><thead><tr><th>Code</th><th>Item</th><th class="num">System</th><th class="num">Physical</th><th class="num">Variance</th></tr></thead>
    <tbody>${rows.map((r) => `<tr data-id="${r.id}" data-sys="${r.stock + r.awaiting_dispatch}" data-cat="${esc(r.category)}" data-s="${esc((r.item_code + ' ' + r.item_name + ' ' + (r.item_name_ar || '')).toLowerCase())}">
      <td class="code">${esc(r.item_code)}</td><td>${itemCell(r)}</td><td class="num">${n0(r.stock + r.awaiting_dispatch)}${r.awaiting_dispatch ? `<div class="muted">incl. ${n0(r.awaiting_dispatch)} not yet dispatched</div>` : ''}</td>
      <td class="num"><input class="qty" inputmode="numeric" pattern="[0-9]*" placeholder="—"></td><td class="num var">—</td></tr>`).join('')}</tbody></table></div></div>
    <div class="actionbar"><div class="grow" id="csum"></div><button class="btn primary lg" id="csave">Review & confirm</button></div>
    <div class="card"><div class="card-h"><h2>Recent counts</h2></div><div class="tbl-wrap"><table class="t">
      <thead><tr><th>Date</th><th>Item</th><th class="num">System</th><th class="num">Physical</th><th class="num">Variance</th><th>Reason</th><th>By</th></tr></thead><tbody>
      ${history.slice(0, 50).map((h) => `<tr><td>${fmtDate(h.count_date)}</td><td><span class="code">${esc(h.item_code)}</span> ${iName(h)}</td><td class="num">${n0(h.system_quantity)}</td><td class="num">${n0(h.physical_quantity)}</td>
        <td class="num ${h.variance < 0 ? 'neg' : h.variance > 0 ? 'pos' : ''}">${h.variance > 0 ? '+' : ''}${h.variance}</td><td>${esc(h.reason)}</td><td class="muted">${esc(h.created_by_name)}</td></tr>`).join('') || '<tr><td colspan="7" class="empty">No counts yet.</td></tr>'}
      </tbody></table></div></div></div>`;
  const read = () => {
    const lines = []; let bad = 0;
    for (const tr of $$('tbody tr[data-id]', main)) {
      const inp = $('.qty', tr); const s = inp.value.trim();
      if (s === '') { $('.var', tr).textContent = '—'; $('.var', tr).className = 'num var'; inp.classList.remove('err', 'has'); tr.classList.remove('flag'); continue; }
      const v = Number(s); const ok = Number.isInteger(v) && v >= 0;
      inp.classList.toggle('err', !ok); inp.classList.toggle('has', ok);
      if (!ok) { bad++; continue; }
      const d = v - Number(tr.dataset.sys);
      $('.var', tr).textContent = d ? (d > 0 ? '+' : '') + d : '0';
      $('.var', tr).className = 'num var ' + (d < 0 ? 'neg' : d > 0 ? 'pos' : '');
      tr.classList.toggle('flag', d !== 0);
      lines.push({ item_id: Number(tr.dataset.id), physical_quantity: v, d, name: $('.iname', tr).textContent, code: $('.code', tr).textContent, sys: Number(tr.dataset.sys) });
    }
    const adj = lines.filter((l) => l.d).length;
    $('#csum', main).innerHTML = bad ? '<span class="note bad">Whole numbers only</span>' : `<b>${lines.length}</b> counted · <b>${adj}</b> with variance`;
    $('#csave', main).disabled = !!bad || !lines.length;
    return lines;
  };
  const filter = () => {
    const s = $('#s', main).value.trim().toLowerCase(); const c = $('#cat', main).value; const only = $('#only', main).checked;
    $$('tbody tr[data-id]', main).forEach((tr) => { tr.hidden = (s && !tr.dataset.s.includes(s)) || (c && tr.dataset.cat !== c) || (only && $('.qty', tr).value.trim() === '') || (onlyTodays && !todays.has(Number(tr.dataset.id))); });
  };
  // Daily count: the items that have gone longest without a count.
  $('#todays', main).onclick = (e) => { onlyTodays = !onlyTodays; e.target.classList.toggle('primary', onlyTodays); if (onlyTodays && !$('#reason', main).value) $('#reason', main).value = 'Daily count'; filter(); };
  main.addEventListener('input', (e) => { if (e.target.matches('.qty')) { state.dirty = true; read(); } if (e.target.id === 's') filter(); });
  $('#cat', main).onchange = filter; $('#only', main).onchange = filter;
  $('#csave', main).onclick = async (e) => {
    const lines = read();
    const reason = $('#reason', main).value.trim();
    if (!reason) { $('#reason', main).focus(); return toast('Enter a reason for this count', true); }
    const adj = lines.filter((l) => l.d);
    const ok = await modal({ title: 'Confirm stock count?', ok: adj.length ? `Confirm & post ${adj.length} adjustment${adj.length > 1 ? 's' : ''}` : 'Confirm count',
      body: `<p>Reason: <b>${esc(reason)}</b>. System quantities are re-checked at confirmation.</p>${adj.length ? `<table class="t"><thead><tr><th>Item</th><th class="num">System</th><th class="num">Physical</th><th class="num">Variance</th></tr></thead><tbody>
      ${adj.map((l) => `<tr><td><span class="code">${esc(l.code)}</span> ${esc(l.name)}</td><td class="num">${l.sys}</td><td class="num">${l.physical_quantity}</td><td class="num ${l.d < 0 ? 'neg' : 'pos'}">${l.d > 0 ? '+' : ''}${l.d}</td></tr>`).join('')}</tbody></table>` : '<p>All counted items match the system.</p>'}` });
    if (!ok) return;
    await busy(e.target, async () => {
      const r = await api('POST', '/api/stock-counts', { date: $('#cdate', main).value, reason, lines: lines.map(({ item_id, physical_quantity }) => ({ item_id, physical_quantity })) });
      state.dirty = false; toast(`${r.counted} counted · ${r.adjusted} adjusted`); router();
    });
  };
  read();
}

// ───────────────────────── ACCOUNTANT (and manager) ─────────────────────────
async function Report(main, _p, query) {
  const [branches, srcs] = await Promise.all([GET('/api/branches'), sources()]);
  const t = state.me.today;
  const acc = isFin();
  const f = { branch_id: query.branch_id || '', source: acc ? (query.source || '') : '', from: query.from || t.slice(0, 8) + '01', to: query.to || t };
  main.innerHTML = head('Accepted Quantities', 'Quantities accepted and issued to a branch, by order date', acc && f.branch_id ? `<a class="btn" href="#/statement?branch_id=${f.branch_id}&month=${f.from.slice(0, 7)}">Monthly statement</a><button class="btn" data-xlsx>Excel</button><button class="btn" data-print>Print / PDF</button>` : '') + `<div class="stack">
    <form class="card card-b filters no-print" id="rf">
      <label class="f grow">Branch<select class="input" name="branch_id" required><option value="">Select branch ▾</option>${branches.map((b) => `<option value="${b.id}" ${String(b.id) === f.branch_id ? 'selected' : ''}>${esc(b.branch_name)}</option>`).join('')}</select></label>
      ${acc ? `<label class="f">Source<select class="input" name="source"><option value="">Warehouse + Factory</option>${srcs.map((x) => `<option value="${x.id}" ${String(x.id) === f.source ? 'selected' : ''}>${esc(srcLabel(x.code, x.name))} only</option>`).join('')}</select></label>` : ''}
      <label class="f">From<input class="input" type="date" name="from" value="${f.from}" required></label>
      <label class="f">To<input class="input" type="date" name="to" value="${f.to}" required></label>
      <button class="btn primary">Search</button>
    </form><div id="res"></div></div>`;
  $('#rf', main).onsubmit = (e) => {
    e.preventDefault();
    const d = Object.fromEntries(new FormData(e.target));
    location.hash = '#/report?' + qs(d);
  };
  if (!f.branch_id) { $('#res', main).innerHTML = '<div class="card empty">Select a branch and date range, then search.</div>'; return; }
  const r = await GET('/api/reports/accepted?' + qs(f));
  $('#res', main).innerHTML = `
    <div class="card card-b summary"><div><div class="k">Branch</div><div class="v">${esc(r.branch.branch_name)}</div></div>
      <div><div class="k">Source</div><div class="v">${r.source ? esc(srcLabel(srcs.find((x) => x.id === r.source.id)?.code, r.source.name)) : 'All'}</div></div>
      <div><div class="k">Period</div><div class="v">${fmtDate(r.from)} – ${fmtDate(r.to)}</div></div>
      <div><div class="k">Orders</div><div class="v">${r.orders.length}</div></div>
      <div><div class="k">Items</div><div class="v">${r.items.length}</div></div>
      <div><div class="k">Total accepted</div><div class="v">${n0(r.total_quantity)}</div></div>
      ${acc ? `<div><div class="k">Value at cost (SAR)</div><div class="v">${sar(r.total_value_h)}</div></div>` : ''}</div>
    ${acc && r.missing_costs ? `<div class="note warn no-print" style="margin-top:12px">${r.missing_costs} item(s) have no cost price for some dates — counted as 0. <a href="#/costs?missing=1">Item costs</a></div>` : ''}
    <div class="card" style="margin-top:16px"><div class="card-h"><h2>Accepted by item</h2></div><div class="tbl-wrap"><table class="t">
      <thead><tr><th>Code</th><th>Item</th><th>From</th><th>Category</th><th class="num">Accepted quantity</th>${acc ? '<th class="num">Avg unit cost</th><th class="num">Value SAR</th>' : ''}</tr></thead>
      <tbody>${r.items.map((i) => `<tr><td class="code">${esc(i.item_code)}</td><td>${itemCell(i)}</td><td>${srcTag(i.source_code, i.source_name)}</td><td class="muted">${esc(i.category)}</td><td class="num" style="font-size:15px"><b>${n0(i.accepted_quantity)}</b></td>${acc ? `<td class="num">${i.missing_cost && i.value_h == null ? '<span class="neg">no cost</span>' : sar(i.avg_unit_cost_h)}</td><td class="num">${sar(i.value_h)}${i.missing_cost ? ' <span class="neg" title="Some dates have no cost">*</span>' : ''}</td>` : ''}</tr>`).join('') || '<tr><td colspan="7" class="empty">No accepted quantities in this period.</td></tr>'}</tbody>
      ${r.items.length ? `<tfoot>${r.source ? '' : [...new Set(r.items.map((i) => i.source_name))].map((sn) => `<tr><td></td><td>Subtotal — ${esc(sn === 'Central Warehouse' ? 'Warehouse' : sn)}</td><td></td><td></td><td class="num">${n0(r.items.filter((i) => i.source_name === sn).reduce((a, i) => a + i.accepted_quantity, 0))}</td>${acc ? `<td></td><td class="num">${sar(r.items.filter((i) => i.source_name === sn).reduce((a, i) => a + (i.value_h || 0), 0))}</td>` : ''}</tr>`).join('')}
        <tr><td></td><td>Total</td><td></td><td></td><td class="num">${n0(r.total_quantity)}</td>${acc ? `<td></td><td class="num">${sar(r.total_value_h)}</td>` : ''}</tr></tfoot>` : ''}</table></div></div>
    <div class="card" style="margin-top:16px"><div class="card-h"><h2>Orders in this period</h2><span class="muted">Click to see requested / accepted / received</span></div><div class="tbl-wrap"><table class="t">
      <thead><tr><th>Date</th><th>Order</th><th>From</th><th>Status</th><th class="num">Requested</th><th class="num">Accepted</th><th class="num">Received</th>${acc ? '<th class="num">Value SAR</th>' : ''}</tr></thead>
      <tbody>${r.orders.map((o) => `<tr class="click" data-href="#/orders/${o.id}"><td>${fmtDate(o.order_date)}</td><td>#${o.id}</td><td>${srcTag(o.source_code, o.source_name)}</td><td>${badge(o.status, o.discrepancies)}</td>
        <td class="num">${n0(o.requested_total)}</td><td class="num"><b>${n0(o.accepted_total)}</b></td><td class="num">${o.status === 'RECEIVED' ? n0(o.received_total) : '—'}</td>${acc ? `<td class="num">${sar(o.value_h)}</td>` : ''}</tr>`).join('') || '<tr><td colspan="8" class="empty">No orders.</td></tr>'}</tbody></table></div></div>`;
  clickRows(main);
  if (acc) {
    wireExport(main, `accepted-${r.branch.branch_name}-${r.from}-to-${r.to}`, () => [
      { name: 'By item', title: `Accepted quantities — ${r.branch.branch_name} — ${r.from} to ${r.to}`, header: ['Code', 'Item', 'Item (AR)', 'Source', 'Category', 'Accepted', 'Avg unit cost', 'Value SAR'],
        rows: r.items.map((i) => [i.item_code, i.item_name, i.item_name_ar || '', srcLabel(i.source_code, i.source_name), i.category, i.accepted_quantity, sarNum(i.avg_unit_cost_h), sarNum(i.value_h)]),
        footer: [['Total', '', '', '', '', r.total_quantity, '', sarNum(r.total_value_h)]] },
      { name: 'Orders', header: ['Date', 'Order', 'Source', 'Status', 'Requested', 'Accepted', 'Received', 'Value SAR'],
        rows: r.orders.map((o) => [o.order_date, o.id, srcLabel(o.source_code, o.source_name), STATUS_LABEL[o.status] || o.status, o.requested_total, o.accepted_total, o.status === 'RECEIVED' ? o.received_total : '', sarNum(o.value_h)]) },
    ]);
  }
}

// ───────────────────────── DRIVER ─────────────────────────
const hhmm = (iso) => (iso ? new Date(iso).toLocaleTimeString('en-GB', { timeZone: 'Asia/Riyadh', hour: '2-digit', minute: '2-digit' }) : '');
const STAGE = { TO_LOAD: ['To load', 'b-ACCEPTED'], ON_THE_WAY: ['On the way', 'b-DISPATCHED'], DELIVERED: ['Delivered', 'b-RECEIVED'] };

// The driver's day: pickups (warehouse, factory) with the total per item to load, then one stop per branch with the
// sections his car carries there (e.g. frozen from the warehouse and chicken from the factory together).
async function DriverToday(main) {
  const r = await GET('/api/driver/route');
  const lines = (ls) => `<ul class="plain">${ls.map((l) => `<li><span><span class="code">${esc(l.item_code)}</span> ${iName(l)}</span><b>${l.quantity}</b></li>`).join('')}</ul>`;
  const chip = (x) => `<span class="sec-chip">${srcTag(x.source_code, x.source_name)} ${esc(x.section)}</span>`;
  const todo = r.stops.filter((x) => x.stage !== 'DELIVERED');
  const done = r.stops.filter((x) => x.stage === 'DELIVERED');
  const units = (st) => st.parts.reduce((a, x) => a + x.lines.reduce((b, l) => b + l.quantity, 0), 0);
  main.innerHTML = head(`Today's route`, `${esc(r.driver.name)} · ${fmtDate(r.today)}`, '<button class="btn" id="refresh">Refresh</button>') + `<div class="stack">
    ${r.open_tasks ? `<a class="note warn row" href="#/tasks" style="text-decoration:none"><b class="grow">You have ${r.open_tasks} open task${r.open_tasks > 1 ? 's' : ''}</b><span class="btn sm">View tasks</span></a>` : ''}
    ${r.pickups.length ? `<h2 class="sec">1 · Pick up</h2>` + r.pickups.map((p) => `<div class="card">
      <div class="card-h"><h2>${srcTag(p.source_code, p.source_name)} Load at the ${esc(srcLabel(p.source_code, p.source_name).toLowerCase())}</h2><span class="muted">${fmtDate(p.order_date)}</span></div>
      <div class="card-b"><div class="muted" style="margin-bottom:6px">Sections: ${p.sections.map(esc).join(' · ')}<br>For: ${p.branches.map(esc).join(' · ')}</div>${lines(p.totals)}</div>
      <div class="card-b" style="border-top:1px solid var(--line)"><button class="btn primary lg wide" data-load="${p.warehouse_id}" data-date="${p.order_date}" data-n="${p.branches.length}">✓ Loaded — ${p.branches.length} branch${p.branches.length > 1 ? 'es' : ''}</button></div>
    </div>`).join('') : ''}
    <h2 class="sec">${r.pickups.length ? '2 · ' : ''}Deliveries ${todo.length ? `<span class="muted">(${todo.length} to go)</span>` : ''}</h2>
    ${todo.length ? todo.map((st) => `<div class="card stop-card">
      <div class="card-h"><div class="row" style="gap:8px"><span class="seq">${st.sequence}</span><h2>${esc(st.branch_name)}</h2></div>
        <span class="badge ${STAGE[st.stage][1]}">${STAGE[st.stage][0]}</span></div>
      <div class="card-b row" style="gap:4px;flex-wrap:wrap">${st.parts.map(chip).join('')}</div>
      <details class="card-b" ${st.stage === 'ON_THE_WAY' ? 'open' : ''}><summary>${st.parts.reduce((a, x) => a + x.lines.length, 0)} items · ${units(st)} units${st.order_date !== r.today ? ` · ${fmtDate(st.order_date)}` : ''}</summary>
        ${st.parts.map((x) => `<div class="muted" style="margin-top:8px">${esc(x.section)}${x.stage === 'TO_LOAD' ? ' — not loaded yet' : ''}</div>${lines(x.lines)}`).join('')}</details>
      ${st.parts.some((x) => x.stage === 'ON_THE_WAY') ? `<div class="card-b" style="border-top:1px solid var(--line)"><button class="btn dark lg wide" data-deliver="${st.branch_id}" data-date="${st.order_date}" data-branch="${esc(st.branch_name)}">Delivered to ${esc(st.branch_name)}</button></div>`
    : '<div class="card-b muted" style="border-top:1px solid var(--line)">Load it at the pickup first.</div>'}
    </div>`).join('') : '<div class="card empty">Nothing left to deliver. 👍</div>'}
    ${done.length ? `<div class="card"><div class="card-h"><h2>Delivered today</h2><span class="muted">${done.length}</span></div>
      <div class="tbl-wrap"><table class="t"><tbody>${done.map((st) => `<tr class="dim"><td><b>${esc(st.branch_name)}</b></td><td>${st.parts.map((x) => esc(x.section)).join(' · ')}</td><td class="num">${st.delivered_at ? hhmm(st.delivered_at) : '✓'}</td></tr>`).join('')}</tbody></table></div></div>` : ''}
  </div>`;
  $('#refresh', main).onclick = () => router();
  main.addEventListener('click', async (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.load) {
      const ok = await modal({ title: 'Everything loaded?', ok: 'Yes, loaded', body: `<p>Your sections for ${b.dataset.n} branch${b.dataset.n > 1 ? 'es' : ''} will be marked as on the way.</p>` });
      if (ok) await busy(b, async () => { await api('POST', '/api/driver/pickup', { source: Number(b.dataset.load), date: b.dataset.date }); toast('Loaded — on the way'); router(); });
    }
    if (b.dataset.deliver) {
      const ok = await modal({ title: `Delivered to ${b.dataset.branch}?`, ok: 'Yes, delivered', okClass: 'dark', body: '<p>The branch will count and confirm the quantities.</p>' });
      if (ok) await busy(b, async () => { await api('POST', '/api/driver/stops/delivered', { branch_id: Number(b.dataset.deliver), date: b.dataset.date }); toast(`Delivered to ${b.dataset.branch}`); router(); });
    }
  });
}

async function DriverTasks(main) {
  const tasks = await GET('/api/driver/tasks');
  const open = tasks.filter((t) => t.status === 'OPEN');
  const done = tasks.filter((t) => t.status !== 'OPEN').slice(0, 20);
  main.innerHTML = head('My Tasks', `${open.length} open`) + `<div class="stack">
    ${open.map((t) => `<div class="card ${t.overdue ? 'overdue' : ''}"><div class="card-b stack">
      <div class="row"><b class="grow" style="font-size:16px">${esc(t.title)}</b>${t.due_date ? `<span class="badge ${t.overdue ? 'b-REJECTED' : ''}">${t.overdue ? 'Overdue · ' : 'Due '}${fmtDate(t.due_date)}</span>` : ''}</div>
      ${t.details ? `<div style="white-space:pre-wrap">${esc(t.details)}</div>` : ''}
      <div class="muted">From ${esc(t.created_by_name)} · ${fmtTime(t.created_at)}</div>
      <button class="btn primary lg wide" data-done="${t.id}" data-title="${esc(t.title)}">✓ Mark done</button></div></div>`).join('') || '<div class="card empty">No open tasks. 👍</div>'}
    ${done.length ? `<div class="card"><div class="card-h"><h2>Recently finished</h2></div><div class="tbl-wrap"><table class="t"><tbody>
      ${done.map((t) => `<tr class="dim"><td>${esc(t.title)}${t.done_note ? `<div class="muted">${esc(t.done_note)}</div>` : ''}</td><td class="num">${t.status === 'DONE' ? `<span class="badge b-RECEIVED">Done ${fmtTime(t.done_at)}</span>` : '<span class="badge">Cancelled</span>'}</td></tr>`).join('')}
    </tbody></table></div></div>` : ''}</div>`;
  main.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-done]');
    if (!b) return;
    const note = await modal({ title: `Done: ${b.dataset.title}?`, ok: 'Mark done', input: 'Note (optional)' });
    if (note === false) return;
    await busy(b, async () => { await api('POST', `/api/driver/tasks/${b.dataset.done}/done`, { note: note || '' }); toast('Task done'); router(); });
  });
}

// ───────────────────────── MANAGER: drivers tracking ─────────────────────────
async function Drivers(main, _p, query) {
  const t = state.me.today;
  const f = { from: query.from || addDays(t, -30), to: query.to || t };
  const r = await GET('/api/drivers/stats?' + qs(f));
  const pct = (a, b) => (b ? Math.round((a / b) * 100) + '%' : '—');
  main.innerHTML = head('Drivers', 'Deliveries, receiving differences and tasks per driver') + `<div class="stack">
    <form class="card card-b filters no-print" id="df">
      <label class="f">From<input class="input" type="date" name="from" value="${f.from}"></label>
      <label class="f">To<input class="input" type="date" name="to" value="${f.to}"></label>
      <button class="btn">Update</button></form>
    <div class="card"><div class="tbl-wrap"><table class="t">
      <thead><tr><th>Driver</th><th>Login</th><th class="num">Stops</th><th class="num">Delivered</th><th class="num">Orders with differences</th><th class="num">Units short</th>
        <th class="num">Tasks done</th><th class="num">Open</th><th class="num">Overdue</th><th class="num">Avg task time</th></tr></thead>
      <tbody>${r.drivers.map((d) => `<tr class="click ${d.active ? '' : 'dim'}" data-href="#/drivers/${d.id}">
        <td style="white-space:nowrap"><b>${esc(d.name)}</b>${d.phone ? `<div class="muted">${esc(d.phone)}</div>` : ''}${d.active ? '' : ' <span class="badge">Inactive</span>'}</td>
        <td class="muted">${esc(d.login || '— no login')}</td>
        <td class="num">${d.stops}</td><td class="num">${d.delivered}</td>
        <td class="num ${d.diff_orders ? 'neg' : ''}">${d.diff_orders}${d.received ? ` <span class="muted">(${pct(d.diff_orders, d.received)})</span>` : ''}</td>
        <td class="num ${d.units_short ? 'neg' : ''}">${d.units_short}</td>
        <td class="num">${d.tasks_done} / ${d.tasks_assigned}</td><td class="num">${d.tasks_open}</td>
        <td class="num ${d.tasks_overdue ? 'neg' : ''}">${d.tasks_overdue}</td>
        <td class="num">${d.avg_task_hours == null ? '—' : d.avg_task_hours + ' h'}</td></tr>`).join('')}</tbody></table></div></div>
    <form class="card" id="nd"><div class="card-h"><h2>Add driver</h2><span class="muted">Email + password create his login</span></div>
      <div class="card-b filters">
        <label class="f grow">Name<input class="input" name="name" required></label>
        <label class="f">Phone<input class="input" name="phone" inputmode="tel"></label>
        <label class="f grow">Login username<input class="input" name="email" type="text" placeholder="driver4"></label>
        <label class="f">Password<input class="input" name="password" type="text" minlength="8" placeholder="min 8 characters"></label>
        <button class="btn primary">Add driver</button></div></form></div>`;
  $('#df', main).onsubmit = (e) => { e.preventDefault(); location.hash = '#/drivers?' + qs(Object.fromEntries(new FormData(e.target))); };
  $('#nd', main).onsubmit = async (e) => {
    e.preventDefault();
    const d = Object.fromEntries(new FormData(e.target));
    await busy($('button', e.target), async () => { await api('POST', '/api/drivers', d); toast('Driver added'); router(); });
  };
  clickRows(main);
}

async function DriverProfile(main, { id }, query) {
  const t = state.me.today;
  const f = { from: query.from || addDays(t, -30), to: query.to || t };
  const p = await GET(`/api/drivers/${id}/profile?` + qs(f));
  const d = p.driver;
  const tile = (v, l, bad) => `<div class="card tile ${bad ? 'hot' : ''}"><div class="v">${v}</div><div class="l">${l}</div></div>`;
  const taskBadge = (x) => x.status === 'DONE' ? `<span class="badge b-RECEIVED">Done</span>` : x.status === 'CANCELLED' ? '<span class="badge">Cancelled</span>'
    : x.overdue ? '<span class="badge b-REJECTED">Overdue</span>' : '<span class="badge b-SUBMITTED">Open</span>';
  main.innerHTML = head(esc(d.name), `${d.phone ? esc(d.phone) + ' · ' : ''}${esc(d.login || 'no login')} · ${fmtDate(p.from)} – ${fmtDate(p.to)}`, '<a class="btn" href="#/drivers">All drivers</a>') + `<div class="stack">
    <div class="tiles">
      ${tile(d.delivered + ' / ' + d.stops, 'Stops delivered')}
      ${tile(d.diff_orders, 'Orders with receiving differences', d.diff_orders)}
      ${tile(d.units_short, 'Units short (sent − received)', d.units_short)}
      ${tile(d.tasks_done + ' / ' + d.tasks_assigned, 'Tasks done')}
      ${tile(d.tasks_overdue, 'Tasks overdue', d.tasks_overdue)}
      ${tile(d.avg_task_hours == null ? '—' : d.avg_task_hours + ' h', 'Avg time to finish a task')}
    </div>
    <div class="grid2">
      <form class="card" id="nt"><div class="card-h"><h2>Give a task</h2></div><div class="card-b stack">
        <label class="f">Task<input class="input" name="title" required maxlength="120" placeholder="e.g. Pick up cups from ABC Food"></label>
        <label class="f">Details (optional)<textarea class="input" name="details" rows="2"></textarea></label>
        <div class="row"><label class="f">Due date<input class="input" type="date" name="due_date" value="${t}"></label><span class="grow"></span><button class="btn primary">Assign task</button></div>
      </div></form>
      <form class="card" id="ed"><div class="card-h"><h2>Driver details</h2></div><div class="card-b stack">
        <label class="f">Name<input class="input" name="name" value="${esc(d.name)}" required></label>
        <label class="f">Phone<input class="input" name="phone" value="${esc(d.phone || '')}" inputmode="tel"></label>
        <div class="row"><label class="row" style="gap:6px;font-weight:600"><input type="checkbox" name="active" ${d.active ? 'checked' : ''}> Active</label><span class="grow"></span><button class="btn">Save</button></div>
      </div></form>
    </div>
    <div class="card"><div class="card-h"><h2>Tasks</h2></div><div class="tbl-wrap"><table class="t">
      <thead><tr><th>Task</th><th>Status</th><th>Due</th><th>Given</th><th>Finished</th><th>Driver note</th><th></th></tr></thead>
      <tbody>${p.tasks.map((x) => `<tr><td><b>${esc(x.title)}</b>${x.details ? `<div class="muted">${esc(x.details)}</div>` : ''}</td><td>${taskBadge(x)}</td>
        <td>${x.due_date ? fmtDate(x.due_date) : '—'}</td><td class="muted">${fmtTime(x.created_at)}</td><td>${x.done_at ? fmtTime(x.done_at) : '—'}</td>
        <td class="muted">${esc(x.done_note || '')}</td><td>${x.status === 'OPEN' ? `<button class="btn sm danger" data-cancel="${x.id}">Cancel</button>` : ''}</td></tr>`).join('') || '<tr><td colspan="7" class="empty">No tasks yet.</td></tr>'}
      </tbody></table></div></div>
    <div class="card"><div class="card-h"><h2>Deliveries</h2><span class="muted">Differences are what branches reported at receiving</span></div><div class="tbl-wrap"><table class="t">
      <thead><tr><th>Date</th><th>Stop</th><th>Branch</th><th>From</th><th>Loaded</th><th>Delivered</th><th>Status</th><th class="num">Units short</th></tr></thead>
      <tbody>${p.deliveries.map((o) => `<tr class="click ${o.discrepancies ? 'flag' : ''}" data-href="#/orders/${o.id}"><td>${fmtDate(o.order_date)}</td><td>${o.sequence}</td><td><b>${esc(o.branch_name)}</b></td>
        <td>${srcTag(o.source_code, o.source_name)}</td><td>${o.dispatched_at ? hhmm(o.dispatched_at) : '—'}</td><td>${o.delivered_at ? hhmm(o.delivered_at) : '—'}</td>
        <td>${badge(o.status, o.discrepancies)}</td><td class="num ${o.net_short > 0 ? 'neg' : ''}">${o.status === 'RECEIVED' ? o.net_short : '—'}</td></tr>`).join('') || '<tr><td colspan="8" class="empty">No deliveries in this period.</td></tr>'}
      </tbody></table></div></div></div>`;
  addHistory(main, 'driver', d.id);
  $('#nt', main).onsubmit = async (e) => {
    e.preventDefault();
    const body = { ...Object.fromEntries(new FormData(e.target)), driver_id: d.id };
    await busy($('button', e.target), async () => { await api('POST', '/api/tasks', body); toast(`Task given to ${d.name}`); router(); });
  };
  $('#ed', main).onsubmit = async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    await busy($('button', e.target), async () => { await api('PUT', `/api/drivers/${d.id}`, { name: fd.get('name'), phone: fd.get('phone'), active: fd.get('active') === 'on' }); toast('Saved'); router(); });
  };
  main.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-cancel]');
    if (!b) return;
    if (await modal({ title: 'Cancel this task?', ok: 'Cancel task', okClass: 'danger', cancel: 'Keep' })) {
      await busy(b, async () => { await api('POST', `/api/tasks/${b.dataset.cancel}/cancel`, {}); toast('Task cancelled'); router(); });
    }
  });
  clickRows(main);
}

async function Account(main) {
  main.innerHTML = head('Change password', esc(state.me.email)) + `<form class="card card-b stack" id="pf" style="max-width:420px">
    <label class="f">Current password<input class="input" type="password" name="current_password" autocomplete="current-password" required></label>
    <label class="f">New password (min 8 characters)<input class="input" type="password" name="new_password" minlength="8" autocomplete="new-password" required></label>
    <button class="btn primary">Update password</button></form><div style="margin-top:16px">${installCard()}</div>`;
  wireInstall(main);
  $('#pf', main).onsubmit = async (e) => {
    e.preventDefault();
    await busy($('button', e.target), async () => { await api('POST', '/api/me/password', Object.fromEntries(new FormData(e.target))); toast('Password updated'); e.target.reset(); });
  };
}

function clickRows(root) {
  root.addEventListener('click', (e) => {
    if (e.target.closest('a, button, input, select')) return;
    const tr = e.target.closest('tr[data-href]');
    if (tr) location.hash = tr.dataset.href;
  });
}
