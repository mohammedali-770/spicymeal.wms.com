'use strict';
/* The History box on a record's page: who created it, who changed what, who cancelled it, and when. One list for every
   kind of record, read from GET /api/history/:entity/:id (src/history.js). Loaded after finance.js (ACTION_LABEL) and
   before app.js. Screens call addHistory(main, entity, id) once their page is drawn. */

// the page of each kind of record, for the links in the Change Log
const RECORD_PAGE = { order: 'orders', purchase_order: 'po', supplier_receipt: 'invoices', payment_request: 'requests', recurring_payment: 'recurring', payment_occurrence: 'due-payments',
  bank_line: 'bank/lines', direct_sale: 'direct-sales', cust_invoice: 'cust-invoices', customer: 'customers', fa_asset: 'fixed-assets', maint_asset: 'assets', maint_job: 'maintenance',
  item: 'inventory', quote_request: 'quotes', gl_journal: 'journals', supplier: 'supplier-accounts', driver: 'drivers', staff: 'staff', loc_invoice: 'locate', sign_doc: 'sign', company_lead: 'company-sales' };
// the words of each action in the History box, where the Change Log's names (finance.js ACTION_NAME) have none
const HIST_ACTION = { CREATED: 'Created', ORDER_SENT: 'Order sent', ORDER_CHANGED: 'Order changed', ORDER_DISPATCHED: 'Order loaded', ORDER_DELIVERED: 'Order delivered' };
const histAction = (a) => HIST_ACTION[a] || (typeof ACTION_LABEL === 'function' ? ACTION_LABEL(a) : a);

/** A link to the record's own page, or '' when this login has no such page. */
function recordLink(entity, id, text = 'Open') {
  const page = RECORD_PAGE[entity];
  if (!page || !id) return '';
  const table = { ...(ROUTES[state.me.role] || {}), ...(typeof hrRoutes === 'function' ? hrRoutes(state.me) : {}), ...(typeof grRoutes === 'function' ? grRoutes(state.me) : {}) };
  if (!table[`${page}/:id`]) return '';
  return `<a href="#/${page}/${id}">${text}</a>`;
}

// what changed, from the details a line carries: [{ item, from, to }] or { changes: [{ field|label, from, to }] }
function histDetails(d) {
  const v = (x) => (x === null || x === undefined || x === '' ? '—' : typeof x === 'object' ? JSON.stringify(x) : String(x));
  const rows = Array.isArray(d) ? d.filter((x) => x && typeof x === 'object' && 'from' in x && 'to' in x).map((x) => [x.item || x.label || x.field || '', x.from, x.to])
    : Array.isArray(d?.changes) ? d.changes.map((c) => [c.label || c.field || '', c.from, c.to]) : [];
  if (!rows.length) return '';
  return `<div class="hist-diff">${rows.slice(0, 30).map(([k, f, t]) => `<div><span>${esc(k)}</span>${k ? ': ' : ''}<span data-noi18n dir="ltr">${esc(v(f))} → ${esc(v(t))}</span></div>`).join('')}</div>`;
}

const SYSTEM_BY = 'System';
function histLines(lines) {
  if (!lines.length) return '<div class="muted">No changes recorded yet.</div>';
  return `<ul class="timeline hist">${[...lines].reverse().map((l) => `<li>
    <div class="muted hist-who"><span data-noi18n>${fmtTime(l.at)}</span> · <b data-noi18n>${esc(l.by_name || tr(SYSTEM_BY))}</b>${l.by_role && ROLE_LABEL[l.by_role] && ROLE_LABEL[l.by_role] !== l.by_name ? ` <span class="muted">(<span>${ROLE_LABEL[l.by_role]}</span>)</span>` : ''}</div>
    <div><span class="badge">${esc(histAction(l.action))}</span>${l.action === 'CREATED' ? '' : ` <span>${esc(l.summary)}</span>`}</div>${histDetails(l.details)}</li>`).join('')}</ul>`;
}

/** Puts the History box at the end of the page and fills it. */
function addHistory(main, entity, id) {
  if (!id) return;
  const host = main.querySelector('.stack') || main;
  host.insertAdjacentHTML('beforeend', `<div class="card hist-card no-print" data-history="${esc(entity)}:${esc(id)}"><div class="card-h"><h3>${icon('history')} History</h3><span class="muted">Who created, changed or cancelled this, and when</span></div>
    <div class="card-b hist-body"><div class="muted">Loading…</div></div></div>`);
  const box = host.querySelector(`[data-history="${entity}:${id}"] .hist-body`);
  GET(`/api/history/${encodeURIComponent(entity)}/${encodeURIComponent(id)}`)
    .then((r) => { if (box.isConnected || box.closest('#main')) box.innerHTML = histLines(r.lines); })
    .catch((e) => { box.innerHTML = `<div class="muted">${e.status === 403 ? 'The history of this record is not open to this login.' : 'The history could not be read.'}</div>`; });
}
