'use strict';
/* Accounts & CFO screens. Loaded before app.js; uses app.js helpers at call time. */

// ───────────────────────── helpers ─────────────────────────
const sar = (h) => (h === null || h === undefined ? '—' : (h / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
const sarNum = (h) => (h === null || h === undefined ? '' : Math.round(h) / 100); // for Excel
const sarIn = (h) => (h === null || h === undefined ? '' : (h / 100).toFixed(2));
const parseSar = (v) => { const s = String(v ?? '').trim().replace(/,/g, ''); if (!s) return null; return /^\d+(\.\d{1,2})?$/.test(s) ? Math.round(Number(s) * 100) : NaN; };
const isAcc = () => state.me?.role === 'ACCOUNTANT';
const isCfo = () => state.me?.role === 'CFO';
const monthNow = () => state.me.today.slice(0, 7);
const monthName = (m) => new Date(m + '-01T00:00:00Z').toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const monthEndC = (m) => { const [y, mo] = m.split('-').map(Number); return new Date(Date.UTC(y, mo, 0)).toISOString().slice(0, 10); };
const prevMonth = (m) => { const [y, mo] = m.split('-').map(Number); return new Date(Date.UTC(y, mo - 2, 1)).toISOString().slice(0, 7); };
const exportBtns = (print = true) => `<button class="btn" data-xlsx>Excel</button>${print ? '<button class="btn" data-print>Print / PDF</button>' : ''}`;
function wireExport(main, fileName, sheetsFn) {
  const x = $('[data-xlsx]', main);
  if (x) x.onclick = () => { try { XLSX.download(fileName, sheetsFn()); } catch (e) { toast(e.message, true); } };
  const p = $('[data-print]', main);
  if (p) p.onclick = () => window.print();
}
const acctLabel = (a) => [a.bank, a.iban].filter(Boolean).join(' · ');
const INV_STATE = { INCOMPLETE: ['Needs details', 'b-DRAFT'], TO_CHECK: ['To check', 'b-SUBMITTED'], MATCHED: ['Checked', 'b-ACCEPTED'], IN_REQUEST: ['In payment request', 'b-DISPATCHED'], PAID: ['Paid', 'b-RECEIVED'], CANCELLED: ['Cancelled', 'b-REJECTED'] };
const invBadge = (s) => `<span class="badge ${INV_STATE[s]?.[1] || ''}">${INV_STATE[s]?.[0] || esc(s)}</span>`;
const PR_STATE = { SUBMITTED: ['Waiting for CFO', 'b-SUBMITTED'], APPROVED: ['Approved — to pay', 'b-ACCEPTED'], PAID: ['Paid', 'b-RECEIVED'], REJECTED: ['Returned', 'b-REJECTED'], CANCELLED: ['Cancelled', 'b-DRAFT'] };
const prBadge = (s) => `<span class="badge ${PR_STATE[s]?.[1] || ''}">${PR_STATE[s]?.[0] || esc(s)}</span>`;
const filterForm = (id, fields, btn = 'Show') => `<form class="card card-b filters no-print" id="${id}">${fields}<button class="btn primary">${btn}</button></form>`;
const onFilter = (main, id, base) => { $('#' + id, main).onsubmit = (e) => { e.preventDefault(); location.hash = base + '?' + qs(Object.fromEntries(new FormData(e.target))); }; };
const opt = (v, label, cur) => `<option value="${esc(v)}" ${String(v) === String(cur ?? '') ? 'selected' : ''}>${esc(label)}</option>`;
const srcSelect = (srcs, cur, all = 'Warehouse + Factory') => `<label class="f">Source<select class="input" name="source">${opt('', all, cur)}${srcs.map((x) => opt(x.id, srcLabel(x.code, x.name), cur)).join('')}</select></label>`;
const docHead = (c, title, right = '') => `<div class="doc-head">
  <div class="doc-co"><img src="/logo.png" alt=""><div><b>${esc(c.company_name || 'SpicyMeal')}</b>${c.company_name_ar ? `<span class="ar">${esc(c.company_name_ar)}</span>` : ''}
    <div class="muted">${[c.address, c.phone, c.email].filter(Boolean).map(esc).join(' · ')}</div>
    <div class="muted">${c.cr_number ? `CR ${esc(c.cr_number)}` : ''}${c.cr_number && c.vat_number ? ' · ' : ''}${c.vat_number ? `VAT ${esc(c.vat_number)}` : ''}</div></div></div>
  <div class="doc-title"><h2>${title}</h2>${right}</div></div>`;

// Simple form in a pop-up. fields: [{name,label,value,type,options:[[v,l]],required,full,readonly}]
// save(values): called while the pop-up is still open. If the server says no, its message shows inside the pop-up
// and nothing typed is lost; the pop-up closes only when saving worked. Resolves the values (null when cancelled).
function formModal({ title, fields, ok = 'Save', note = '', save, onOpen }) {
  const input = (f) => f.options
    ? `<select class="input" name="${f.name}" ${f.required ? 'required' : ''}>${f.options.map(([v, l]) => opt(v, l, f.value)).join('')}</select>`
    : f.type === 'textarea' ? `<textarea class="input" name="${f.name}" rows="2" ${f.required ? 'required' : ''} ${f.attrs || ''}>${esc(f.value ?? '')}</textarea>`
    : `<input class="input" name="${f.name}" type="${f.type || 'text'}" value="${esc(f.value ?? '')}" ${f.required ? 'required' : ''} ${f.placeholder ? `placeholder="${esc(f.placeholder)}"` : ''} ${f.attrs || ''}>`;
  return dialog({ title, ok, wide: true, onOpen,
    body: `${note}<div class="form-grid">${fields.map((f) => `<label class="f ${f.full ? 'full' : ''}">${esc(f.label)}${input(f)}</label>`).join('')}</div>`,
    onOk: async (form) => {
      const v = Object.fromEntries(new FormData(form));
      if (save && (await save(v)) === false) return false; // false: stay open (the caller said why)
      return v;
    } });
}

// ───────────────────────── home ─────────────────────────
async function FinanceHome(main) {
  const h = await GET('/api/finance/home');
  const tile = (v, l, href, hot) => (hasScreen(href) ? `<a class="card tile ${hot ? 'hot' : ''} ${String(v).length > 5 ? 'money-t' : ''}" href="${href}"><div class="v">${v}</div><div class="l">${l}</div></a>` : `<div class="card tile ${hot ? 'hot' : ''} ${String(v).length > 5 ? 'money-t' : ''}"><div class="v">${v}</div><div class="l">${l}</div></div>`);
  const cfo = isCfo();
  main.innerHTML = head(cfo ? 'CFO' : 'Accounts', `${monthName(h.month)} · today ${fmtDate(h.today)}`,
    cfo ? '<a class="btn primary" href="#/requests?status=SUBMITTED">Review payment requests</a>' : '<a class="btn primary" href="#/requests/new">New payment request</a>') + `<div class="stack">
    <div class="tiles">
      ${cfo ? tile(h.requests_waiting, 'Waiting for your approval', '#/requests?status=SUBMITTED', h.requests_waiting) : ''}
      ${cfo ? tile(h.requests_to_pay, 'Approved — to pay', '#/requests?status=APPROVED', h.requests_to_pay) : ''}
      ${cfo && h.transfers_waiting ? tile(h.transfers_waiting, 'Stock requests waiting for your approval', '#/branch-stock?tab=transfers', true) : ''}
      ${cfo && h.reopen_waiting ? tile(h.reopen_waiting, 'Months waiting for you to reopen', '#/periods', true) : ''}
      ${cfo && h.sales_price_waiting ? tile(h.sales_price_waiting, 'Sales waiting for you to approve the price', '#/direct-sales', true) : ''}
      ${!cfo && h.sales_to_invoice ? tile(h.sales_to_invoice, 'Sales ready for their invoice', '#/direct-sales', true) : ''}
      ${cfo && h.quotes_price_waiting ? tile(h.quotes_price_waiting, 'Quotes waiting for you to approve the price', '#/company-sales?stage=PRICE', true) : ''}
      ${!cfo && h.quotes_accepted ? tile(h.quotes_accepted, 'Accepted quotes that need accounts', '#/company-sales?stage=ACCOUNTS', true) : ''}
      ${tile(sar(h.overdue_h), 'Overdue to suppliers (SAR)', '#/payables', h.overdue_count)}
      ${tile(sar(h.due_week_h), 'Due in the next 7 days (SAR)', '#/payables')}
      ${h.over_budget ? tile(h.over_budget, 'Budget areas over budget', '#/budgets', true) : ''}
      ${h.waiting_owner ? tile(h.waiting_owner, 'Payments waiting for the administrator', '#/requests?status=APPROVED') : ''}
      ${h.change_requests ? tile(h.change_requests, 'Change requests waiting for the CFO', '#/change-requests', isCfo()) : ''}
      ${h.bank_to_match ? tile(h.bank_to_match, 'Bank lines still to match', '#/bank', true) : ''}
      ${h.reminders ? tile(h.reminders, 'Payment reminders not seen yet', '#/pay-calendar', true) : ''}
      ${tile(sar(h.month_value_h), 'Issued to branches this month (SAR)', `#/summary?from=${h.month}-01&to=${h.today}`)}
      ${tile(sar(h.month_wh_h), 'From warehouse (SAR)', `#/summary?from=${h.month}-01&to=${h.today}`)}
      ${tile(sar(h.month_fac_h), 'From factory (SAR)', `#/summary?from=${h.month}-01&to=${h.today}`)}
      ${!cfo ? tile(h.invoices_to_check, 'Supplier invoices to check (90 days)', '#/invoices?status=INCOMPLETE,TO_CHECK', h.invoices_to_check) : ''}
      ${!cfo ? tile(h.invoices_ready + h.maint_bills_ready, 'Checked — ready for a payment request', '#/requests/new', h.invoices_ready + h.maint_bills_ready) : ''}
      ${!cfo ? tile(h.maint_bills_to_check, 'Maintenance bills to check', '#/maint-bills', h.maint_bills_to_check) : ''}
      ${!cfo ? tile(h.requests_waiting, 'Requests waiting for CFO', '#/requests?status=SUBMITTED') : ''}
      ${tile(sar(h.to_pay_h), 'Open payment requests (SAR)', '#/requests?status=SUBMITTED,APPROVED')}
      ${tile(sar(h.paid_this_month_h), 'Paid this month (SAR)', '#/requests?status=PAID')}
      ${tile(h.items_without_cost, 'Items without a cost price', '#/costs?missing=1', !cfo && h.items_without_cost)}
      ${tile(h.last_closed ? monthName(h.last_closed) : 'None', 'Last closed month', '#/periods')}
    </div>
    <div class="card"><div class="card-h"><h2>Top branches this month</h2><a class="btn sm" href="#/summary">All branches</a></div>
      ${h.top_branches.length ? `<div class="tbl-wrap"><table class="t"><thead><tr><th>Branch</th><th class="num">Warehouse</th><th class="num">Factory</th><th class="num">Returned</th><th class="num">Total SAR</th></tr></thead><tbody>
      ${h.top_branches.map((b) => `<tr class="click" data-href="#/statement?branch_id=${b.branch_id}&month=${h.month}"><td><b>${esc(b.branch_name)}</b></td><td class="num">${sar(b.wh_value_h)}</td><td class="num">${sar(b.fac_value_h)}</td><td class="num">${b.returned_qty ? sar(-b.returned_value_h || 0) : '—'}</td><td class="num"><b>${sar(b.total_value_h)}</b></td></tr>`).join('')}
      </tbody></table></div>` : '<div class="empty">No valued issues yet this month. Add item cost prices to see values.</div>'}</div>
  </div>`;
  clickRows(main);
}

// ───────────────────────── all-branches summary ─────────────────────────
async function BranchSummary(main, _p, query) {
  const t = state.me.today;
  const f = { from: query.from || t.slice(0, 8) + '01', to: query.to || t };
  const r = await GET('/api/finance/summary?' + qs(f));
  const month = f.from.slice(0, 7);
  main.innerHTML = head('All Branches', `Value of accepted quantities by branch · ${fmtDate(r.from)} – ${fmtDate(r.to)}`, exportBtns()) + `<div class="stack">
    ${filterForm('sf', `<label class="f">From<input class="input" type="date" name="from" value="${f.from}" required></label>
      <label class="f">To<input class="input" type="date" name="to" value="${f.to}" required></label>
      <div class="row"><a class="btn sm" href="#/summary?from=${monthNow()}-01&to=${t}">This month</a><a class="btn sm" href="#/summary?from=${prevMonth(monthNow())}-01&to=${monthEndC(prevMonth(monthNow()))}">Last month</a></div>`)}
    ${r.missing_costs ? `<div class="note warn">${r.missing_costs} accepted line(s) have no cost price for their date, so they count as 0. <a href="#/costs?missing=1">Set item costs</a></div>` : ''}
    <div class="card card-b summary"><div><div class="k">Warehouse</div><div class="v">${sar(r.totals.wh_value_h)}</div></div>
      <div><div class="k">Factory</div><div class="v">${sar(r.totals.fac_value_h)}</div></div>
      <div><div class="k">Total SAR</div><div class="v">${sar(r.totals.total_value_h)}</div></div>
      <div><div class="k">Orders</div><div class="v">${r.totals.wh_orders + r.totals.fac_orders}</div></div></div>
    <div class="card"><div class="tbl-wrap"><table class="t">
      <thead><tr><th>Branch</th><th class="num">WH orders</th><th class="num">WH qty</th><th class="num">WH value</th><th class="num">Factory orders</th><th class="num">Factory qty</th><th class="num">Factory value</th><th class="num">Returned</th><th class="num">Total SAR</th></tr></thead>
      <tbody>${r.branches.map((b) => `<tr class="click" data-href="#/statement?branch_id=${b.branch_id}&month=${month}"><td><b>${esc(b.branch_name)}</b></td>
        <td class="num">${b.wh_orders || '—'}</td><td class="num">${b.wh_qty ? n0(b.wh_qty) : '—'}</td><td class="num">${sar(b.wh_value_h)}</td>
        <td class="num">${b.fac_orders || '—'}</td><td class="num">${b.fac_qty ? n0(b.fac_qty) : '—'}</td><td class="num">${sar(b.fac_value_h)}</td><td class="num">${b.returned_qty ? sar(-b.returned_value_h || 0) : '—'}</td><td class="num"><b>${sar(b.total_value_h)}</b></td></tr>`).join('')}</tbody>
      <tfoot><tr><td>Total</td><td class="num">${r.totals.wh_orders}</td><td></td><td class="num">${sar(r.totals.wh_value_h)}</td><td class="num">${r.totals.fac_orders}</td><td></td><td class="num">${sar(r.totals.fac_value_h)}</td><td class="num">${sar(-r.totals.returned_value_h || 0)}</td><td class="num">${sar(r.totals.total_value_h)}</td></tr></tfoot>
    </table></div><div class="card-b muted no-print">Click a branch to open its statement for ${monthName(month)}.</div></div></div>`;
  onFilter(main, 'sf', '#/summary');
  clickRows(main);
  wireExport(main, `branches-${r.from}-to-${r.to}`, () => [{
    name: 'Branches', title: `All branches — accepted value, ${r.from} to ${r.to} (SAR)`,
    header: ['Branch', 'WH orders', 'WH qty', 'WH value', 'Factory orders', 'Factory qty', 'Factory value', 'Returned', 'Total'],
    rows: r.branches.map((b) => [b.branch_name, b.wh_orders, b.wh_qty, sarNum(b.wh_value_h), b.fac_orders, b.fac_qty, sarNum(b.fac_value_h), sarNum(-b.returned_value_h || 0), sarNum(b.total_value_h)]),
    footer: [['Total', r.totals.wh_orders, '', sarNum(r.totals.wh_value_h), r.totals.fac_orders, '', sarNum(r.totals.fac_value_h), sarNum(-r.totals.returned_value_h || 0), sarNum(r.totals.total_value_h)]],
  }]);
}

// ───────────────────────── monthly branch statement ─────────────────────────
async function Statement(main, _p, query) {
  const branches = await GET('/api/branches');
  const f = { branch_id: query.branch_id || '', month: query.month || monthNow() };
  main.innerHTML = head('Branch Statement', 'Everything issued to one branch in a month, valued at cost', f.branch_id ? exportBtns() : '') + `<div class="stack">
    ${filterForm('stf', `<label class="f grow">Branch<select class="input" name="branch_id" required>${opt('', 'Select branch ▾', f.branch_id)}${branches.map((b) => opt(b.id, b.branch_name, f.branch_id)).join('')}</select></label>
      <label class="f">Month<input class="input" type="month" name="month" value="${f.month}" required></label>`)}<div id="res"></div></div>`;
  onFilter(main, 'stf', '#/statement');
  if (!f.branch_id) { $('#res', main).innerHTML = '<div class="card empty">Select a branch and month.</div>'; return; }
  const r = await GET('/api/finance/statement?' + qs(f));
  const T = r.totals;
  $('#res', main).innerHTML = `<div class="card card-b doc">
    ${docHead(r.company, 'Branch Statement', `<div><b>${esc(r.branch.branch_name)}</b> · ${esc(r.branch.branch_code)}</div><div>${monthName(r.month)}</div>
      <div class="muted">${r.locked ? 'Month closed' : 'Month open — figures may still change'}</div>`)}
    ${T.missing ? `<div class="note warn no-print">${T.missing} line(s) have no cost price and count as 0.</div>` : ''}
    <div class="summary" style="margin:14px 0"><div><div class="k">Orders</div><div class="v">${r.orders.length}</div></div>
      <div><div class="k">Warehouse</div><div class="v">${sar(T.wh_h)}</div></div><div><div class="k">Factory</div><div class="v">${sar(T.fac_h)}</div></div>
      ${r.returns.length ? `<div><div class="k">Returned from branch</div><div class="v">${sar(-T.returns_h || 0)}</div></div>` : ''}
      <div><div class="k">Total SAR</div><div class="v">${sar(T.total_h)}</div></div>
      <div><div class="k">Receiving differences</div><div class="v">${T.diff_lines ? `${T.diff_lines} line(s) · ${sar(T.diff_value_h)}` : 'None'}</div></div></div>
    ${r.orders.map((o) => `<div class="doc-sec"><div class="row" style="justify-content:space-between"><div><b>${fmtDate(o.order_date)}</b> · Order #${o.id} · ${srcTag(o.source_code, o.source_name)}${o.driver_name ? ` · ${esc(o.driver_name)}` : ''}</div>
      <div>${badge(o.status)} <b>${sar(o.value_h)}</b></div></div>
      <div class="tbl-wrap"><table class="t compact"><thead><tr><th>Code</th><th>Item</th><th>Unit</th><th class="num">Accepted</th><th class="num">Received</th><th class="num">Unit cost</th><th class="num">Value</th></tr></thead><tbody>
      ${o.lines.map((l) => `<tr><td class="code">${esc(l.item_code)}</td><td>${itemCell(l)}</td><td class="muted">${esc(l.unit || '')}</td><td class="num"><b>${l.accepted_quantity}</b></td>
        <td class="num ${l.received_quantity != null && l.received_quantity !== l.accepted_quantity ? 'neg' : ''}">${l.received_quantity ?? '—'}</td><td class="num">${sar(l.unit_cost_h)}</td><td class="num">${sar(l.value_h)}</td></tr>`).join('')}
      </tbody></table></div></div>`).join('') || '<div class="empty">No accepted orders in this month.</div>'}
    ${r.returns.length ? `<div class="doc-sec"><div class="row" style="justify-content:space-between"><div><b>Returned from branch</b></div><div><b>${sar(-T.returns_h || 0)}</b></div></div>
      <div class="tbl-wrap"><table class="t compact"><thead><tr><th>Date</th><th>Code</th><th>Item</th><th>Unit</th><th class="num">Quantity</th><th class="num">Unit cost</th><th class="num">Value</th></tr></thead><tbody>
      ${r.returns.map((l) => `<tr><td>${fmtDate(l.adj_date)} ${srcTag(l.source_code, l.source_name)}</td><td class="code">${esc(l.item_code)}</td><td>${itemCell(l)}</td><td class="muted">${esc(l.unit || '')}</td><td class="num"><b>${l.quantity}</b></td>
        <td class="num">${sar(l.unit_cost_h)}</td><td class="num">${sar(l.value_h == null ? null : -l.value_h || 0)}</td></tr>`).join('')}
      </tbody></table></div></div>` : ''}
    <table class="t doc-total"><tbody><tr><td>Warehouse</td><td class="num">${sar(T.wh_h)}</td></tr><tr><td>Factory</td><td class="num">${sar(T.fac_h)}</td></tr>${r.returns.length ? `<tr><td>Returned from branch</td><td class="num">${sar(-T.returns_h || 0)}</td></tr>` : ''}<tr><th>Total (SAR, at cost)</th><th class="num">${sar(T.total_h)}</th></tr></tbody></table>
    <div class="muted" style="margin-top:10px">Values use the item cost price effective on each order date. Generated ${fmtTime(r.generated_at)} by ${esc(state.me.name)}.</div>
  </div>`;
  wireExport(main, `statement-${r.branch.branch_name}-${r.month}`, () => [{
    name: r.branch.branch_name, title: `${r.company.company_name} — ${r.branch.branch_name} statement ${r.month} (SAR at cost)`,
    header: ['Date', 'Order', 'Source', 'Code', 'Item', 'Item (AR)', 'Unit', 'Accepted', 'Received', 'Unit cost', 'Value'],
    rows: [...r.orders.flatMap((o) => o.lines.map((l) => [o.order_date, o.id, srcLabel(o.source_code, o.source_name), l.item_code, l.item_name, l.item_name_ar || '', l.unit || '', l.accepted_quantity, l.received_quantity ?? '', sarNum(l.unit_cost_h), sarNum(l.value_h)])),
      ...r.returns.map((l) => [l.adj_date, 'Returned from branch', srcLabel(l.source_code, l.source_name), l.item_code, l.item_name, l.item_name_ar || '', l.unit || '', -l.quantity, '', sarNum(l.unit_cost_h), sarNum(l.value_h == null ? null : -l.value_h || 0)])],
    footer: [['Warehouse', '', '', '', '', '', '', '', '', '', sarNum(T.wh_h)], ['Factory', '', '', '', '', '', '', '', '', '', sarNum(T.fac_h)], ...(r.returns.length ? [['Returned from branch', '', '', '', '', '', '', '', '', '', sarNum(-T.returns_h || 0)]] : []), ['Total', '', '', '', '', '', '', '', '', '', sarNum(T.total_h)]],
  }]);
}

// ───────────────────────── stock value ─────────────────────────
async function StockValue(main, _p, query) {
  const srcs = await sources();
  const f = { date: query.date || state.me.today, source: query.source || '', all: query.all || '' };
  const r = await GET('/api/finance/stock-value?' + qs({ date: f.date, source: f.source }));
  const rows = f.all ? r.items : r.items.filter((i) => i.quantity !== 0);
  main.innerHTML = head('Stock Value', `Quantity on hand at end of ${fmtDate(r.date)} × cost price`, exportBtns()) + `<div class="stack">
    ${filterForm('vf', `<label class="f">On date<input class="input" type="date" name="date" value="${f.date}" max="${state.me.today}" required></label>${srcSelect(srcs, f.source)}
      <label class="f row" style="align-self:end"><input type="checkbox" name="all" value="1" ${f.all ? 'checked' : ''}> Include zero stock</label>`)}
    ${r.missing_costs ? `<div class="note warn">${r.missing_costs} item(s) with stock have no cost price — they are valued at 0. <a href="#/costs?missing=1">Set item costs</a></div>` : ''}
    <div class="grid2">${r.by_source.map((s) => `<div class="card"><div class="card-h"><h2>${srcTag(s.source_code, s.source_name)}</h2><b>SAR ${sar(s.value_h)}</b></div>
      <table class="t compact"><tbody>${Object.entries(s.categories).filter(([, v]) => v).map(([c, v]) => `<tr><td>${esc(c)}</td><td class="num">${sar(v)}</td></tr>`).join('') || '<tr><td class="empty">No value</td></tr>'}</tbody></table></div>`).join('')}</div>
    <div class="card card-b summary"><div><div class="k">Total stock value</div><div class="v">SAR ${sar(r.total_value_h)}</div></div><div><div class="k">Items listed</div><div class="v">${rows.length}</div></div></div>
    <div class="card"><div class="tbl-wrap"><table class="t">
      <thead><tr><th>Code</th><th>Item</th><th>From</th><th>Category</th><th class="num">Quantity</th><th class="num">Unit cost</th><th class="num">Value</th></tr></thead>
      <tbody>${rows.map((i) => `<tr><td class="code">${esc(i.item_code)}</td><td>${itemCell(i)}</td><td>${srcTag(i.source_code, i.source_name)}</td><td class="muted">${esc(i.category)}</td>
        <td class="num ${i.quantity < 0 ? 'neg' : ''}"><b>${n0(i.quantity)}</b></td><td class="num">${i.unit_cost_h == null ? '<span class="neg">no cost</span>' : sar(i.unit_cost_h)}</td><td class="num">${sar(i.value_h)}</td></tr>`).join('') || '<tr><td colspan="7" class="empty">No stock.</td></tr>'}</tbody>
      <tfoot><tr><td></td><td>Total</td><td></td><td></td><td></td><td></td><td class="num">${sar(r.total_value_h)}</td></tr></tfoot></table></div></div></div>`;
  onFilter(main, 'vf', '#/stock-value');
  wireExport(main, `stock-value-${r.date}`, () => [{
    name: 'Stock value', title: `Stock value at end of ${r.date} (SAR)`,
    header: ['Code', 'Item', 'Item (AR)', 'Source', 'Category', 'Unit', 'Quantity', 'Unit cost', 'Value'],
    rows: rows.map((i) => [i.item_code, i.item_name, i.item_name_ar || '', srcLabel(i.source_code, i.source_name), i.category, i.unit || '', i.quantity, sarNum(i.unit_cost_h), sarNum(i.value_h)]),
    footer: [['Total', '', '', '', '', '', '', '', sarNum(r.total_value_h)]],
  }]);
}

// ───────────────────────── item costs ─────────────────────────
async function ItemCosts(main, _p, query) {
  const srcs = await sources();
  const list = await GET('/api/finance/costs');
  const avg = await GET('/api/costing/settings').catch(() => null);
  const acc = isAcc();
  const f = { source: query.source || '', q: query.q || '', missing: query.missing || '' };
  const qq = f.q.toLowerCase();
  const rows = list.filter((i) => (!f.source || String(srcs.find((s) => s.code === i.source_code)?.id) === f.source)
    && (!qq || `${i.item_code} ${i.item_name} ${i.item_name_ar || ''}`.toLowerCase().includes(qq))
    && (!f.missing || i.unit_cost_h == null));
  const missing = list.filter((i) => i.unit_cost_h == null).length;
  main.innerHTML = head('Item Costs', 'Standard cost price per unit (SAR). A new price applies from its start date — history is kept.', exportBtns(false)) + `<div class="stack">
    ${filterForm('cf', `${srcSelect(srcs, f.source, 'All')}<label class="f grow">Search<input class="input" name="q" value="${esc(f.q)}" placeholder="Code or name"></label>
      <label class="f row" style="align-self:end"><input type="checkbox" name="missing" value="1" ${f.missing ? 'checked' : ''}> Only items without a cost (${missing})</label>`)}
    ${avg ? `<div class="card card-b row" style="gap:12px;align-items:center"><div class="grow"><b>Average cost</b> · ${avg.auto_average ? '<span class="badge b-RECEIVED">On</span>' : '<span class="badge b-DRAFT">Off</span>'}
      <div class="muted">When on, every priced supplier delivery (and every batch that makes one product) sets the item's cost price to the average of what was on the shelf and what came in, from the delivery's date. Earlier figures never change.</div></div>
      ${acc || isCfo() ? `<button class="btn" id="avgsw">${avg.auto_average ? 'Switch off' : 'Switch on'}</button>` : ''}</div>` : ''}
    ${acc ? `<div class="card card-b filters">
      <label class="f">New prices start on<input class="input" type="date" id="eff" value="${state.me.today}"></label>
      <label class="f grow">Note (optional)<input class="input" id="cnote" placeholder="e.g. Supplier price list Sept 2026"></label>
      <button class="btn" id="fill">Fill blanks with last purchase price</button></div>` : ''}
    <div class="card"><div class="tbl-wrap"><table class="t">
      <thead><tr><th>Code</th><th>Item</th><th>From</th><th>Unit</th><th class="num">Current cost</th><th>Since</th><th class="num">Last purchase</th>${acc ? '<th class="num">New cost</th>' : ''}<th></th></tr></thead>
      <tbody>${rows.map((i) => `<tr data-id="${i.id}"><td class="code">${esc(i.item_code)}</td><td>${itemCell(i)}</td><td>${srcTag(i.source_code, i.source_name)}</td><td class="muted">${esc(i.unit || '')}</td>
        <td class="num">${i.unit_cost_h == null ? '<span class="neg">not set</span>' : `<b>${sar(i.unit_cost_h)}</b>`}${i.next_cost_h != null ? `<div class="muted">→ ${sar(i.next_cost_h)} from ${fmtDate(i.next_cost_from)}</div>` : ''}</td>
        <td class="muted">${fmtDate(i.cost_from)}</td>
        <td class="num">${i.last_purchase_h == null ? '—' : sar(i.last_purchase_h)}${i.last_purchase_h != null && i.unit_cost_h != null && Math.abs(i.last_purchase_h - i.unit_cost_h) > i.unit_cost_h * 0.05 ? ' <span class="badge b-REORDER" title="Differs from the cost price by more than 5%">≠</span>' : ''}</td>
        ${acc ? `<td class="num"><input class="money" inputmode="decimal" placeholder="0.00" data-last="${sarIn(i.last_purchase_h)}"></td>` : ''}
        <td><button class="btn sm ghost hist">History</button></td></tr>`).join('') || `<tr><td colspan="${acc ? 9 : 8}" class="empty">No items match.</td></tr>`}</tbody></table></div></div>
    ${acc ? '<div class="actionbar"><div class="grow" id="csum"></div><button class="btn primary lg" id="csave" disabled>Save new costs</button></div>' : ''}</div>`;
  onFilter(main, 'cf', '#/costs');
  const read = () => {
    const lines = []; let bad = 0;
    for (const inp of $$('input.money', main)) {
      const v = parseSar(inp.value);
      inp.classList.toggle('err', Number.isNaN(v));
      if (Number.isNaN(v)) bad++; else if (v !== null) lines.push({ item_id: Number(inp.closest('tr').dataset.id), unit_cost: inp.value.trim() });
    }
    if (acc) {
      $('#csum', main).innerHTML = bad ? '<span class="note bad">Use numbers like 12.50</span>' : `<b>${lines.length}</b> new price(s)`;
      $('#csave', main).disabled = !!bad || !lines.length;
    }
    return lines;
  };
  main.addEventListener('input', (e) => { if (e.target.matches('input.money')) { state.dirty = true; read(); } });
  const sw = $('#avgsw', main);
  if (sw) sw.onclick = async (e) => {
    const on = !avg.auto_average;
    if (!(await modal({ title: on ? 'Switch average cost on?' : 'Switch average cost off?', body: on ? 'From now on, priced deliveries and batches set cost prices by themselves. You can still set a price by hand.' : 'Cost prices will be set by hand only.', ok: on ? 'Switch on' : 'Switch off' }))) return;
    await busy(e.target, async () => { await api('PUT', '/api/costing/settings', { auto_average: on }); toast(on ? 'Average cost is on' : 'Average cost is off'); router(); });
  };
  main.addEventListener('click', async (e) => {
    if (!e.target.matches('.hist')) return;
    const tr = e.target.closest('tr');
    const it = list.find((i) => i.id === Number(tr.dataset.id));
    const h = await GET('/api/finance/costs/' + it.id);
    modal({ title: `${it.item_code} · ${it.item_name}`, ok: 'Close', cancel: null,
      body: h.length ? `<table class="t compact"><thead><tr><th>From</th><th class="num">Cost</th><th>Note</th><th>By</th></tr></thead><tbody>${h.map((c) => `<tr><td>${fmtDate(c.effective_from)}</td><td class="num"><b>${sar(c.unit_cost_h)}</b></td><td>${esc(c.note || '')}</td><td class="muted">${esc(c.created_by_name)}<div>${fmtTime(c.created_at)}</div></td></tr>`).join('')}</tbody></table>` : '<div class="empty">No cost set yet.</div>' });
  });
  if (acc) {
    $('#fill', main).onclick = () => {
      let n = 0;
      for (const inp of $$('input.money', main)) if (!inp.value && inp.dataset.last) { inp.value = inp.dataset.last; n++; }
      toast(n ? `${n} price(s) filled — review, then save` : 'No purchase prices to copy');
      read();
    };
    $('#csave', main).onclick = async (e) => {
      const lines = read();
      const eff = $('#eff', main).value;
      if (!(await modal({ title: `Save ${lines.length} new cost price(s)?`, body: `They apply to orders and stock from <b>${fmtDate(eff)}</b>. Earlier figures keep their old cost.`, ok: 'Save costs' }))) return;
      await busy(e.target, async () => {
        const r = await api('POST', '/api/finance/costs', { effective_from: eff, note: $('#cnote', main).value, lines });
        state.dirty = false; toast(r.saved ? `${r.saved} cost price(s) saved` : 'Nothing changed'); router();
      });
    };
  }
  wireExport(main, `item-costs-${state.me.today}`, () => [{
    name: 'Item costs', title: `Item cost prices on ${state.me.today} (SAR)`,
    header: ['Code', 'Item', 'Item (AR)', 'Source', 'Category', 'Unit', 'Cost', 'Since', 'Last purchase', 'Next cost', 'Next from'],
    rows: rows.map((i) => [i.item_code, i.item_name, i.item_name_ar || '', srcLabel(i.source_code, i.source_name), i.category, i.unit || '', sarNum(i.unit_cost_h), i.cost_from || '', sarNum(i.last_purchase_h), sarNum(i.next_cost_h), i.next_cost_from || '']),
  }]);
}

// ───────────────────────── supplier invoices ─────────────────────────
async function Invoices(main, _p, query) {
  const [srcs, sups] = await Promise.all([sources(), GET('/api/finance/suppliers')]);
  const t = state.me.today;
  const f = { from: query.from || addDays(t, -60), to: query.to || t, supplier_id: query.supplier_id || '', source: query.source || '', status: query.status || '' };
  const r = await GET('/api/finance/invoices?' + qs(f));
  const stOpts = [['', 'All'], ['INCOMPLETE,TO_CHECK', 'Needs checking'], ['INCOMPLETE', 'Needs details'], ['TO_CHECK', 'To check'], ['MATCHED', 'Checked'], ['IN_REQUEST', 'In payment request'], ['PAID', 'Paid'], ['CANCELLED', 'Cancelled']];
  main.innerHTML = head('Supplier Invoices', 'Goods received from suppliers — add the invoice number and prices, then check them against the invoice', exportBtns(false)) + `<div class="stack">
    ${filterForm('if', `<label class="f">From<input class="input" type="date" name="from" value="${f.from}"></label><label class="f">To<input class="input" type="date" name="to" value="${f.to}"></label>
      <label class="f">Supplier<select class="input" name="supplier_id">${opt('', 'All', f.supplier_id)}${sups.map((s) => opt(s.id, s.supplier_name, f.supplier_id)).join('')}</select></label>${srcSelect(srcs, f.source, 'All')}
      <label class="f">Status<select class="input" name="status">${stOpts.map(([v, l]) => opt(v, l, f.status)).join('')}</select></label>`)}
    <div class="card"><div class="tbl-wrap"><table class="t">
      <thead><tr><th>Received</th><th>Supplier</th><th>Invoice no.</th><th>For</th><th>Status</th><th class="num">Amount (SAR)</th><th>Request</th></tr></thead>
      <tbody>${r.receipts.map((x) => `<tr class="click" data-href="#/invoices/${x.id}"><td>${fmtDate(x.received_date)}<div class="muted">#${x.id}</div></td><td><b>${esc(x.supplier_name)}</b><div class="muted">by ${esc(x.received_by_name)}</div>${x.no_po_reason ? '<span class="badge b-REORDER">No purchase order</span>' : ''}</td>
        <td>${x.invoice_no ? esc(x.invoice_no) : '<span class="neg">missing</span>'}</td><td>${srcTag(x.source_code, x.source_name)}</td><td>${invBadge(x.state)}</td>
        <td class="num">${x.unpriced ? `<span class="neg">${x.unpriced} line(s) unpriced</span>${x.total_h ? `<div>${sar(x.total_h)}</div>` : ''}` : `<b>${sar(x.total_h)}</b>`}</td>
        <td>${x.request_number ? `<a href="#/requests/${x.request_id}">${esc(x.request_number)}</a>` : ''}</td></tr>`).join('') || '<tr><td colspan="7" class="empty">No receipts in this period.</td></tr>'}</tbody></table></div></div>
    <div class="card"><div class="card-h"><h2>Totals by supplier and month</h2></div><div class="tbl-wrap"><table class="t">
      <thead><tr><th>Month</th><th>Supplier</th><th class="num">Receipts</th><th class="num">Amount (SAR)</th><th></th></tr></thead>
      <tbody>${r.by_supplier_month.map((s) => `<tr><td>${monthName(s.month)}</td><td><b>${esc(s.supplier_name)}</b></td><td class="num">${s.receipts}</td><td class="num"><b>${sar(s.total_h)}</b></td><td>${s.unpriced ? `<span class="neg">${s.unpriced} not fully priced</span>` : ''}</td></tr>`).join('') || '<tr><td colspan="5" class="empty">—</td></tr>'}</tbody></table></div></div></div>`;
  onFilter(main, 'if', '#/invoices');
  clickRows(main);
  wireExport(main, `supplier-invoices-${r.from}-to-${r.to}`, () => [
    { name: 'Receipts', title: `Supplier receipts ${r.from} to ${r.to} (SAR)`, header: ['Received', 'Receipt #', 'Supplier', 'Invoice no.', 'For', 'Status', 'Amount', 'Unpriced lines', 'Payment request'],
      rows: r.receipts.map((x) => [x.received_date, x.id, x.supplier_name, x.invoice_no || '', srcLabel(x.source_code, x.source_name), INV_STATE[x.state]?.[0] || x.state, sarNum(x.total_h), x.unpriced, x.request_number || '']) },
    { name: 'By supplier', header: ['Month', 'Supplier', 'Receipts', 'Amount'], rows: r.by_supplier_month.map((s) => [s.month, s.supplier_name, s.receipts, sarNum(s.total_h)]) },
  ]);
}

// Order vs delivery vs invoice, for a receipt made against a purchase order.
const PO_ISSUE = { PRICE_HIGHER: 'Invoice price is higher than the order', MORE_THAN_ORDERED: 'More delivered than ordered', NOT_ORDERED: 'Not on the order' };
function poMatchCard(m) {
  if (!m) return '';
  return `<div class="card"><div class="card-h"><h2>Compared with purchase order <a href="#/po/${m.po_id}">${esc(m.po_number)}</a></h2>
    ${m.issues ? `<span class="badge b-REJECTED">${m.issues} difference${m.issues > 1 ? 's' : ''}${m.extra_cost_h ? ` · SAR ${sar(m.extra_cost_h)} more than ordered` : ''}</span>` : '<span class="badge b-RECEIVED">Matches the order</span>'}</div>
    <div class="tbl-wrap"><table class="t"><thead><tr><th>Item</th><th class="num">Ordered</th><th class="num">Delivered so far</th><th class="num">Order price</th><th class="num">Invoice price</th><th>Check</th></tr></thead><tbody>
    ${m.lines.map((l) => `<tr><td><span class="code">${esc(l.item_code)}</span> ${iName(l)}</td><td class="num">${l.ordered == null ? '—' : n0(l.ordered)}</td>
      <td class="num ${l.issues.includes('MORE_THAN_ORDERED') ? 'neg' : ''}">${n0(l.received_total)}</td><td class="num">${sar(l.po_price_h)}</td>
      <td class="num ${l.issues.includes('PRICE_HIGHER') ? 'neg' : ''}">${sar(l.invoice_price_h)}</td>
      <td>${l.issues.length ? l.issues.map((i) => `<div class="neg">${PO_ISSUE[i]}</div>`).join('') : '<span class="muted">OK</span>'}</td></tr>`).join('')}</tbody></table></div></div>`;
}

// one invoice number recorded in more than one place for the same supplier: a warning, never a block
const USE_KIND = { INVOICE: 'Supplier invoice', MAINTENANCE: 'Maintenance bill', RECURRING: 'Recurring payment', ASSET: 'Equipment' };
const sameNumber = (list, cls = 'note warn') => (list?.length ? `<div class="${cls}"><b>The same invoice number is also recorded here:</b> ${list.map((u) => `<a href="#/${u.href}"><span>${USE_KIND[u.kind]}</span> <span data-noi18n>${fmtDate(u.date)}</span>${u.supplier_name ? ` <span>under</span> <span data-noi18n>${esc(u.supplier_name)}</span> <span>(same VAT number)</span>` : ''}</a>`).join(' · ')}. <span>Check that it is not paid twice.</span></div>` : '');
async function InvoiceDetail(main, { id }) {
  const r = await GET('/api/finance/invoices/' + id);
  const state_ = r.cancelled_at ? 'CANCELLED' : r.request_status === 'PAID' ? 'PAID' : r.request_status ? 'IN_REQUEST' : r.matched_at ? 'MATCHED' : r.unpriced || !r.invoice_no ? 'INCOMPLETE' : 'TO_CHECK';
  const editable = isAcc() && !r.matched_at && !r.request_status && !r.cancelled_at;
  const canFix = (isAcc() || isCfo()) && !r.matched_at && !r.request_status && !r.cancelled_at;
  main.innerHTML = head(`Receipt #${r.id} · ${esc(r.supplier_name)}`, `${fmtDate(r.received_date)} · received by ${esc(r.received_by_name)} · ${srcTag(r.source_code, r.source_name)}`,
    '<a class="btn" href="#/invoices" data-back>Back</a>') + `<div class="stack">
    <div class="card card-b summary"><div><div class="k">Status</div><div class="v">${invBadge(state_)}</div></div>
      <div><div class="k">Invoice no.</div><div class="v">${editable ? `<input class="input" id="invno" value="${esc(r.invoice_no || '')}" placeholder="Supplier invoice number">` : esc(r.invoice_no || '—')}</div></div>
      <div><div class="k">Amount (SAR)</div><div class="v" id="tot">${sar(r.total_h)}</div></div>
      ${r.request_number ? `<div><div class="k">Payment request</div><div class="v"><a href="#/requests/${r.request_id}">${esc(r.request_number)}</a></div></div>` : ''}
      ${r.matched_at ? `<div><div class="k">Checked</div><div class="v" style="font-size:14px">${esc(r.matched_by_name)} · ${fmtTime(r.matched_at)}${r.match_note ? `<div class="muted">${esc(r.match_note)}</div>` : ''}</div></div>` : ''}</div>
    ${r.cancelled_at ? `<div class="note bad"><b>This delivery was cancelled.</b> <span>Its stock was taken back and it counts in no report.</span> <span data-noi18n>${esc(r.cancelled_by_name || '')} · ${fmtTime(r.cancelled_at)} · ${esc(r.cancel_reason || '')}</span></div>` : ''}
    ${r.notes ? `<div class="note">Receiving note: ${esc(r.notes)}</div>` : ''}
    ${r.no_po_reason ? `<div class="note warn"><b>Received without a purchase order.</b> <span>Reason:</span> <span data-noi18n>${esc(r.no_po_reason)}</span></div>` : ''}
    ${sameNumber(r.same_number)}
    ${canFix ? `<div class="card card-b row"><div class="grow"><b>Entered by mistake?</b><div class="muted">Correct a quantity, or cancel the delivery. Stock, the purchase order and the books follow.</div></div>
      <button class="btn" id="ifix">Correct quantities</button><button class="btn danger" id="icancel">Cancel this delivery</button></div>` : ''}
    ${poMatchCard(r.po_match)}
    <div id="iai-out"></div>
    <div class="card"><div class="tbl-wrap"><table class="t">
      <thead><tr><th>Code</th><th>Item</th><th>Unit</th><th class="num">Qty received</th><th class="num">Unit price</th><th class="num">Amount</th><th class="num">Cost price</th></tr></thead>
      <tbody>${r.lines.map((l) => `<tr data-item="${l.item_id}" data-q="${l.quantity}"><td class="code">${esc(l.item_code)}</td><td>${itemCell(l)}</td><td class="muted">${esc(l.unit || '')}</td><td class="num"><b>${l.quantity}</b></td>
        <td class="num">${editable ? `<input class="money" inputmode="decimal" value="${sarIn(l.unit_cost_h)}" placeholder="0.00">` : l.unit_cost_h == null ? '<span class="neg">—</span>' : sar(l.unit_cost_h)}</td>
        <td class="num amt">${l.unit_cost_h == null ? '—' : sar(l.unit_cost_h * l.quantity)}</td>
        <td class="num muted">${sar(l.standard_cost_h)}${l.standard_cost_h != null && l.unit_cost_h != null && Math.abs(l.unit_cost_h - l.standard_cost_h) > l.standard_cost_h * 0.05 ? ' <span class="badge b-REORDER" title="More than 5% from cost price">≠</span>' : ''}</td></tr>`).join('')}</tbody>
      </table></div></div>
    ${isAcc() && !r.cancelled_at ? `<div class="actionbar"><div class="grow" id="isum">${r.request_status ? `In ${esc(r.request_number)} — ${r.request_status === 'PAID' ? 'paid' : 'cancel or reject that request to change it'}` : r.matched_at ? 'Checked. Remove the check to edit.' : 'Enter the invoice number and every unit price, save, then mark as checked.'}</div>
      ${editable ? '<button class="btn" id="iai" hidden>Read the supplier invoice (AI)</button><button class="btn" id="isave">Save</button><button class="btn primary" id="icheck">Save & mark as checked</button>' : ''}
      ${r.matched_at && !r.request_status ? '<button class="btn" id="iuncheck">Remove check</button><a class="btn primary" href="#/requests/new?supplier_id=' + r.supplier_id + '">Add to payment request</a>' : ''}</div>` : ''}
  </div>`;
  addHistory(main, 'supplier_receipt', r.id);
  if (canFix) {
    $('#ifix', main).onclick = async () => {
      const done = await formModal({ title: 'Correct quantities', ok: 'Save the correction', note: '<p>Enter what really arrived. If an item never arrived, cancel the delivery and enter it again without it.</p>',
        fields: [...r.lines.map((l) => ({ name: 'q' + l.item_id, label: `${l.item_code} · ${l.item_name}`, value: l.quantity, attrs: 'inputmode="numeric"' })), { name: 'reason', label: 'Why is it corrected?', full: true, required: true }],
        save: (v) => api('POST', `/api/finance/invoices/${r.id}/correct`, { reason: v.reason, lines: r.lines.map((l) => ({ item_id: l.item_id, quantity: v['q' + l.item_id] })) }) });
      if (done) { state.dirty = false; toast('Delivery corrected — stock updated'); router(); }
    };
    $('#icancel', main).onclick = async (e) => {
      const reason = await modal({ title: 'Cancel this delivery?', body: '<p>Its stock is taken back and it leaves the supplier account and the books. This cannot be undone: a real delivery has to be entered again.</p>', ok: 'Cancel the delivery', okClass: 'danger', cancel: 'Keep', input: 'Why is it cancelled?' });
      if (!reason) return;
      await busy(e.target, async () => { await api('POST', `/api/finance/invoices/${r.id}/cancel`, { reason }); state.dirty = false; toast('Delivery cancelled — stock updated'); router(); });
    };
  }
  if (!editable) {
    const u = $('#iuncheck', main);
    if (u) u.onclick = (e) => busy(e.target, async () => { await api('POST', `/api/finance/invoices/${r.id}/check`, { matched: false }); toast('Check removed'); router(); });
    return;
  }
  const read = () => {
    let tot = 0, bad = 0;
    for (const tr of $$('tbody tr[data-item]', main)) {
      const inp = $('input.money', tr);
      const v = parseSar(inp.value);
      inp.classList.toggle('err', Number.isNaN(v));
      if (Number.isNaN(v)) { bad++; continue; }
      $('.amt', tr).textContent = v == null ? '—' : sar(v * Number(tr.dataset.q));
      tot += (v || 0) * Number(tr.dataset.q);
    }
    $('#tot', main).textContent = sar(tot);
    return bad;
  };
  main.addEventListener('input', () => { state.dirty = true; read(); });
  const save = async () => {
    if (read()) throw new Error('Use numbers like 12.50 for prices');
    await api('PUT', '/api/finance/invoices/' + r.id, { invoice_no: $('#invno', main).value,
      lines: $$('tbody tr[data-item]', main).map((tr) => ({ item_id: Number(tr.dataset.item), unit_price: $('input.money', tr).value.trim() })) });
    state.dirty = false;
  };
  $('#isave', main).onclick = (e) => busy(e.target, async () => { await save(); toast('Saved'); router(); });
  // With AI on, Claude reads the supplier's invoice (photo or PDF): the invoice number and each unit price are filled in
  // for the accountant to check, and differences with what was received are listed. Nothing is saved until Save.
  const aiBtn = $('#iai', main);
  aiAvail().then((a) => { if (a.receipts && aiBtn.isConnected) aiBtn.hidden = false; });
  aiBtn.onclick = () => busy(aiBtn, async () => {
    const f = await aiPickFile();
    if (!f) return;
    const x = await api('POST', `/api/ai/read/invoice/${r.id}`, { data: f.data });
    if (x.invoice_no) $('#invno', main).value = x.invoice_no;
    for (const pr of x.prices) {
      const tr = $(`tbody tr[data-item="${pr.item_id}"]`, main);
      if (!tr) continue;
      const inp = $('input.money', tr);
      if (pr.unit_price !== '') { inp.value = pr.unit_price; inp.classList.add('ai-filled'); }
    }
    state.dirty = true; read();
    const ours = r.lines.reduce((t, l) => t + (parseSar($(`tbody tr[data-item="${l.item_id}"] input.money`, main).value) || 0) * l.quantity, 0) / 100;
    const notes = [];
    for (const pr of x.prices) if (pr.quantity_differs) { const l = r.lines.find((y) => y.item_id === pr.item_id); notes.push(`<li><span data-noi18n>${esc(l.item_code)} ${iName(l)}</span>: <span>invoice quantity</span> <b data-noi18n>${pr.invoice_quantity}</b>, <span>received</span> <b data-noi18n>${l.quantity}</b></li>`); }
    for (const m of x.missing) notes.push(`<li><span data-noi18n>${esc(m.item_code)} ${iName(m)}</span>: <span>not found on the invoice</span></li>`);
    for (const e of x.extra) notes.push(`<li><span>On the invoice but not received</span>: <span data-noi18n>${esc(e.description)}${e.quantity != null ? ` × ${e.quantity}` : ''}${e.unit_price != null ? ` @ ${e.unit_price.toFixed(2)}` : ''}</span></li>`);
    if (x.total_before_vat != null && Math.abs(x.total_before_vat - ours) > 0.05) notes.push(`<li><span>Invoice total before VAT</span> <b data-noi18n>${x.total_before_vat.toFixed(2)}</b>, <span>this receipt</span> <b data-noi18n>${ours.toFixed(2)}</b></li>`);
    $('#iai-out', main).innerHTML = `<div class="note"><b>Filled by AI from the supplier invoice. Check every price before you save.</b>
      ${x.supplier_name ? `<div class="muted"><span>Supplier on the invoice</span>: <span data-noi18n>${esc(x.supplier_name)}</span>${x.date ? ` · <span data-noi18n>${fmtDate(x.date)}</span>` : ''}</div>` : ''}
      ${notes.length ? `<ul class="brief-list warn">${notes.join('')}</ul>` : '<div>The invoice matches what was received.</div>'}${aiDoubts(x.doubts)}</div>`;
  });
  $('#icheck', main).onclick = async (e) => {
    const diff = r.po_match && r.po_match.issues;
    const note = await formModal({ title: 'Mark invoice as checked', ok: 'Mark as checked', note: diff ? '<p class="neg">This invoice differs from the purchase order. Say why it is accepted.</p>' : '<p>Confirm the supplier invoice matches the quantities received and the prices entered.</p>',
      fields: [diff ? { name: 'note', label: 'Why is it accepted? (required)', full: true, required: true } : { name: 'note', label: 'Note (optional)', full: true }],
      save: async (v) => { await save(); await api('POST', `/api/finance/invoices/${r.id}/check`, { matched: true, note: v.note }); } });
    if (!note) return;
    toast('Invoice checked'); router();
  };
}

// ───────────────────────── payment requests ─────────────────────────
const waitOwner = (p) => p.status === 'APPROVED' && !!p.needs_owner && !p.owner_approved_at;
const isAdm = () => state.me?.role === 'ADMIN';
async function Requests(main, _p, query) {
  const st = query.status ?? (isCfo() ? 'SUBMITTED' : isAdm() ? 'APPROVED' : '');
  const list = await GET('/api/finance/requests?' + qs({ status: st }));
  const tabs = [['', 'All'], ['SUBMITTED', 'Waiting for CFO'], ['APPROVED', 'Approved'], ['PAID', 'Paid'], ['REJECTED', 'Returned']];
  main.innerHTML = head('Payment Requests', isAdm() ? 'Payments above the limit need your approval after the CFO' : isCfo() ? 'Supplier payments sent by accounts for your approval' : 'Combine checked supplier invoices and send them to the CFO for payment',
    (isAcc() ? '<a class="btn primary" href="#/requests/new">New payment request</a>' : '') + exportBtns(false)) + `<div class="stack">
    <div class="seg no-print">${tabs.map(([v, l]) => `<a href="#/requests?status=${v}" class="${v === st ? 'on' : ''}">${l}</a>`).join('')}</div>
    <div class="card"><div class="tbl-wrap"><table class="t">
      <thead><tr><th>Request</th><th>Supplier</th><th>Status</th><th class="num">Invoices</th><th class="num">Total SAR</th><th>Due</th><th>Sent</th></tr></thead>
      <tbody>${list.map((p) => `<tr class="click" data-href="#/requests/${p.id}"><td><b>${esc(p.number)}</b></td><td>${esc(p.supplier_name)}</td><td>${prBadge(p.status)}${waitOwner(p) ? ' <span class="badge b-SUBMITTED">Waiting for administrator</span>' : ''}${p.status === 'PAID' ? `<div class="muted">${fmtDate(p.paid_date)} · ${esc(p.payment_ref || '')}</div>${p.paid_from ? `<div class="muted">${esc(p.paid_from)}</div>` : ''}` : ''}</td>
        <td class="num">${p.invoices}</td><td class="num"><b>${sar(p.total_h)}</b></td>
        <td class="${p.due_date && p.due_date < state.me.today && ['SUBMITTED', 'APPROVED'].includes(p.status) ? 'neg' : ''}">${fmtDate(p.due_date)}</td><td class="muted">${fmtTime(p.created_at)}<div>${esc(p.created_by_name)}</div></td></tr>`).join('') || (canOpen('requests/new') ? emptyRow(7, 'No payment requests yet. Start one from a supplier invoice.', '#/requests/new', 'New payment request') : emptyRow(7, 'No payment requests. Accounts send them here from supplier invoices.'))}</tbody>
      ${list.length ? `<tfoot><tr><td>Total</td><td></td><td></td><td></td><td class="num">${sar(list.reduce((a, p) => a + p.total_h, 0))}</td><td></td><td></td></tr></tfoot>` : ''}</table></div></div></div>`;
  clickRows(main);
  wireExport(main, `payment-requests-${state.me.today}`, () => [{ name: 'Payment requests', header: ['Request', 'Supplier', 'Status', 'Invoices', 'Subtotal', 'VAT', 'Total', 'Due', 'Sent', 'Paid on', 'Paid from', 'Payment ref'],
    rows: list.map((p) => [p.number, p.supplier_name, PR_STATE[p.status]?.[0] || p.status, p.invoices, sarNum(p.subtotal_h), sarNum(p.vat_h), sarNum(p.total_h), p.due_date || '', dayOf(p.created_at), p.paid_date || '', p.paid_from || '', p.payment_ref || '']) }]);
}

// how a supplier paid on a day of the next month is written
const termsText = (s) => (s.payment_terms_day ? (s.payment_terms_day === 1 ? 'Start of the next month' : `Day ${s.payment_terms_day} of the next month`) : '');

async function NewRequest(main, _p, query) {
  const [sups, company] = await Promise.all([GET('/api/finance/suppliers'), GET('/api/finance/company')]);
  const sid = query.supplier_id || '';
  const sup = sups.find((s) => String(s.id) === sid);
  main.innerHTML = head('New Payment Request', 'Pick a supplier, tick the checked invoices to pay together, and send to the CFO') + `<div class="stack">
    <div class="card card-b filters"><label class="f grow">Supplier<select class="input" id="psup">${opt('', 'Select supplier ▾', sid)}${sups.filter((s) => s.active).map((s) => opt(s.id, s.supplier_name, sid)).join('')}</select></label></div>
    <div id="pbody"></div></div>`;
  $('#psup', main).onchange = (e) => { location.hash = '#/requests/new?' + qs({ supplier_id: e.target.value }); };
  if (!sup) { $('#pbody', main).innerHTML = '<div class="card empty">Select a supplier to see their invoices.</div>'; return; }
  const [rec, jobs, more, old] = await Promise.all([GET('/api/finance/payable?supplier_id=' + sup.id), GET('/api/finance/payable-jobs?supplier_id=' + sup.id), GET('/api/finance/payable-more?supplier_id=' + sup.id), GET('/api/finance/payable-opening?supplier_id=' + sup.id)]);
  const dup = (x) => sameNumber(x.same_number, 'neg');
  const due = sup.payment_terms_days != null ? addDays(state.me.today, sup.payment_terms_days) : ''; // paid on a day of the next month: filled from the invoices ticked, in calc()
  const rate = company.vat_rate_bp / 100;
  $('#pbody', main).innerHTML = `
    ${!sup.iban ? `<div class="note warn">No IBAN saved for ${esc(sup.supplier_name)}. <a href="#/settings">Add bank details</a> so the CFO can pay.</div>` : ''}
    <div class="card"><div class="card-h"><h2>Invoices not yet requested</h2><button class="btn sm" id="pall">Select all ready</button></div><div class="tbl-wrap"><table class="t">
      <thead><tr><th></th><th>Received</th><th>Invoice no.</th><th>For</th><th>Status</th><th class="num">Amount SAR</th></tr></thead>
      <tbody>${rec.map((x) => `<tr><td><input type="checkbox" class="pick" data-kind="r" data-due="${x.due_date || ''}" value="${x.id}" data-amt="${x.total_h || 0}" ${x.ready ? '' : 'disabled'}></td>
        <td>${fmtDate(x.received_date)} <a class="muted" href="#/invoices/${x.id}">#${x.id}</a></td><td>${esc(x.invoice_no || '—')}${dup(x)}</td><td>${srcTag(x.source_code, x.source_name)}</td>
        <td>${x.ready ? invBadge('MATCHED') : `<a href="#/invoices/${x.id}">${invBadge(x.invoice_no && !x.unpriced ? 'TO_CHECK' : 'INCOMPLETE')}</a>`}</td><td class="num"><b>${sar(x.total_h)}</b></td></tr>`).join('') || '<tr><td colspan="6" class="empty">No open goods invoices for this supplier.</td></tr>'}</tbody></table></div>
      <div class="card-b muted">Only checked invoices can be requested. Open an invoice to add its number and prices.</div></div>
    ${jobs.length ? `<div class="card"><div class="card-h"><h2>Maintenance bills (contractor)</h2></div><div class="tbl-wrap"><table class="t">
      <thead><tr><th></th><th>${say('Job', 'أمر العمل')}</th><th>Invoice no.</th><th>Work</th><th>Status</th><th class="num">Amount SAR</th></tr></thead>
      <tbody>${jobs.map((j) => `<tr><td><input type="checkbox" class="pick" data-kind="j" data-due="${j.due_date || ''}" value="${j.id}" data-amt="${j.cost_h || 0}" ${j.ready ? '' : 'disabled'}></td>
        <td><a href="#/maintenance/${j.id}">${esc(j.number)}</a><div class="muted">${j.done_at ? fmtDate(dayOf(j.done_at)) : ''}</div></td><td>${esc(j.invoice_no || '—')}${dup(j)}</td>
        <td>${esc(j.title)}<div class="muted">${esc(j.location_name)}</div></td><td><a href="#/maintenance/${j.id}">${billBadge(j.bill_state)}</a></td><td class="num"><b>${sar(j.cost_h)}</b></td></tr>`).join('')}</tbody></table></div></div>` : ''}
    ${old.length ? `<div class="card"><div class="card-h"><h2>Owed from before the books started</h2></div><div class="tbl-wrap"><table class="t">
      <thead><tr><th></th><th>Invoice date</th><th>Invoice no.</th><th>Due date</th><th class="num">Still to pay (SAR)</th><th class="num">Pay now (SAR)</th></tr></thead>
      <tbody>${old.map((o) => `<tr><td><input type="checkbox" class="pick" data-kind="o" data-due="${o.due_date || ''}" value="${o.id}" data-amt="${o.left_h}"></td><td>${fmtDate(o.invoice_date)}</td><td data-noi18n>${esc(o.invoice_no)}</td><td>${o.due_date ? fmtDate(o.due_date) : '—'}</td>
        <td class="num"><b>${sar(o.left_h)}</b>${o.paid_h || o.requested_h ? `<div class="muted">of ${sar(o.amount_h)}</div>` : ''}</td><td class="num"><input class="input num oldamt" style="max-width:140px" inputmode="decimal" value="${sarIn(o.left_h)}" data-max="${o.left_h}" placeholder="0.00"></td></tr>`).join('')}</tbody></table></div>
      <div class="card-b muted">These amounts already include VAT, so no VAT is added to them. Lower the amount to pay part of an invoice; the rest stays on the list.</div></div>` : ''}
    ${more.assets.length ? `<div class="card"><div class="card-h"><h2>Equipment bought on credit</h2></div><div class="tbl-wrap"><table class="t">
      <thead><tr><th></th><th>Equipment</th><th>Invoice no.</th><th>Bought on</th><th class="num">Amount with VAT (SAR)</th></tr></thead>
      <tbody>${more.assets.map((a) => `<tr><td><input type="checkbox" class="pick" data-kind="a" data-due="${a.due_date || ''}" value="${a.id}" data-amt="${a.amount_h}" ${a.ready ? '' : 'disabled'}></td>
        <td><a href="#/fixed-assets/${a.id}" data-noi18n>${esc(a.code)} · ${esc(a.name)}</a></td><td>${a.invoice_no ? esc(a.invoice_no) : '<span class="neg">Add the invoice number first</span>'}${dup(a)}</td><td>${fmtDate(a.acquired_date)}</td><td class="num"><b>${sar(a.amount_h)}</b></td></tr>`).join('')}</tbody></table></div>
      <div class="card-b muted">If one of these is already paid, open it and press “Already paid” so it is not paid again.</div></div>` : ''}
    ${more.returns.length ? `<div class="card"><div class="card-h"><h2>Goods returned to this supplier</h2></div><div class="tbl-wrap"><table class="t">
      <thead><tr><th></th><th>Returned</th><th>Item</th><th class="num">Quantity</th><th class="num">Taken off, before VAT (SAR)</th></tr></thead>
      <tbody>${more.returns.map((x) => `<tr><td><input type="checkbox" class="ret" value="${x.id}" checked></td><td>${fmtDate(x.adj_date)}</td><td><span class="code">${esc(x.item_code)}</span> ${itemCell(x)}</td><td class="num">${x.quantity}</td>
        <td class="num"><input class="input num retamt" style="max-width:140px" inputmode="decimal" value="${sarIn(x.amount_h)}" placeholder="0.00"></td></tr>`).join('')}</tbody></table></div>
      <div class="card-b muted">Change the amount if the supplier’s credit note is different. Untick a return to leave it for a later request.</div></div>` : ''}
    <div class="card card-b filters">
      <label class="f row" style="align-self:end"><input type="checkbox" id="pvat" checked> Add VAT ${rate}%</label>
      <label class="f">Due date<input class="input" type="date" id="pdue" value="${due}"></label>
      <label class="f grow">Note to CFO<input class="input" id="pnote" placeholder="Optional"></label></div>
    <div class="actionbar"><div class="grow" id="ptot"></div><button class="btn primary lg" id="psend" disabled>Send to CFO</button></div>`;
  let dueTyped = false;
  $('#pdue', main).addEventListener('input', () => { dueTyped = true; });
  const calc = () => {
    const picked = $$('.pick:checked', main);
    if (sup.payment_terms_day && !dueTyped) $('#pdue', main).value = picked.map((c) => c.dataset.due).filter(Boolean).sort()[0] || '';
    const add = (list) => list.reduce((a, c) => a + Number(c.dataset.amt), 0);
    // an old invoice can be paid in part: the amount typed on its line (what is left of it when nothing is typed)
    for (const c of picked.filter((c) => c.dataset.kind === 'o')) { const inp = c.closest('tr').querySelector('.oldamt'); const v = parseSar(inp.value); inp.classList.toggle('err', Number.isNaN(v) || (v != null && v > Number(inp.dataset.max))); c.dataset.amt = v == null || Number.isNaN(v) ? inp.dataset.max : v; }
    const equip = add(picked.filter((c) => ['a', 'o'].includes(c.dataset.kind))); // has its VAT already
    const returns = picked.some((c) => !['a', 'o'].includes(c.dataset.kind)) ? $$('.ret:checked', main).map((c) => ({ id: Number(c.value), amount: c.closest('tr').querySelector('.retamt').value })) : [];
    const back = returns.reduce((a, x) => a + Math.round((Number(String(x.amount).replace(/,/g, '')) || 0) * 100), 0);
    const goods = add(picked) - equip - back;
    const vat = $('#pvat', main).checked ? Math.round((goods * company.vat_rate_bp) / 10000) : 0, sub = goods + equip;
    $('#ptot', main).innerHTML = `<b>${picked.length}</b> invoice(s)${back ? ` · <span>Goods returned</span> <span data-noi18n>−${sar(back)}</span>` : ''} · Subtotal ${sar(sub)} · VAT ${sar(vat)} · <b>Total SAR ${sar(sub + vat)}</b>`;
    $('#psend', main).disabled = !picked.length || !!$('.oldamt.err', main);
    return { opening: picked.filter((c) => c.dataset.kind === 'o').map((c) => ({ id: Number(c.value), amount: c.closest('tr').querySelector('.oldamt').value })), ids: picked.filter((c) => c.dataset.kind === 'r').map((c) => Number(c.value)), jids: picked.filter((c) => c.dataset.kind === 'j').map((c) => Number(c.value)), oids: picked.filter((c) => c.dataset.kind === 'o').map((c) => Number(c.value)), aids: picked.filter((c) => c.dataset.kind === 'a').map((c) => Number(c.value)), returns, total: sub + vat };
  };
  main.addEventListener('change', calc);
  main.addEventListener('input', (e) => { if (e.target.matches('#pnote, #pdue, .retamt, .oldamt')) state.dirty = true; if (e.target.matches('.retamt, .oldamt')) calc(); }); // a note typed and not sent yet
  $('#pall', main).onclick = () => { $$('.pick:not(:disabled)', main).forEach((c) => { c.checked = true; }); calc(); };
  $('#psend', main).onclick = async (e) => {
    const { ids, jids, oids, aids, returns, total, opening } = calc();
    if (!(await modal({ title: `Send ${ids.length + jids.length + oids.length + aids.length} invoice(s) to the CFO?`, body: `${esc(sup.supplier_name)} — <b>SAR ${sar(total)}</b>`, ok: 'Send to CFO' }))) return;
    await busy(e.target, async () => {
      const pr = await api('POST', '/api/finance/requests', { supplier_id: sup.id, receipt_ids: ids, job_ids: jids, opening_ids: oids, opening, asset_ids: aids, returns, add_vat: $('#pvat', main).checked, due_date: $('#pdue', main).value || null, notes: $('#pnote', main).value });
      state.dirty = false; toast(`${pr.number} sent to the CFO`); location.hash = '#/requests/' + pr.id;
    });
  };
  calc();
}

async function RequestDetail(main, { id }) {
  const p = await GET('/api/finance/requests/' + id);
  const c = p.company, s = p.supplier;
  const acts = [];
  if (isCfo() && p.status === 'SUBMITTED') acts.push('<button class="btn primary" id="ap">Approve</button>', '<button class="btn danger" id="rj">Return to accounts</button>');
  const wo = waitOwner(p);
  if (isAdm() && wo) acts.push('<button class="btn primary" id="oa">Approve payment</button>', '<button class="btn danger" id="rj">Return to accounts</button>');
  if (isCfo() && p.status === 'APPROVED' && !wo) acts.push('<button class="btn primary" id="pd">Mark as paid</button>', '<button class="btn danger" id="rj">Return to accounts</button>');
  if (isAcc() && p.status === 'SUBMITTED') acts.push('<button class="btn danger" id="cx">Cancel request</button>');
  const qtyTotal = p.receipts.reduce((a, r) => a + r.lines.reduce((b, l) => b + l.quantity, 0), 0);
  p.jobs = p.jobs || []; p.opening = p.opening || [];
  const oldSum = [...p.opening, ...p.assets].reduce((a, o) => a + o.amount_h, 0);
  const backTotal = p.returns.reduce((a, x) => a + x.amount_h, 0), dups = [...p.receipts, ...p.jobs, ...p.assets].filter((x) => x.same_number?.length);
  main.innerHTML = head(esc(p.number), `${esc(s.supplier_name)} · ${prBadge(p.status)}`, '<a class="btn" href="#/requests">All requests</a><button class="btn" data-xlsx>Excel</button><button class="btn" data-print>Print / PDF</button>') + `<div class="stack">
    ${p.status === 'REJECTED' ? `<div class="note bad">Returned by ${esc(p.rejected_by_name)} on ${fmtTime(p.rejected_at)}: ${esc(p.reject_reason)}. The invoices are free to be requested again.</div>` : ''}
    ${wo && !isAdm() ? '<div class="note warn no-print">This payment is above the limit. It is waiting for the administrator’s approval before it can be paid.</div>' : ''}
    ${acts.length ? `<div class="card card-b row no-print"><div class="grow">${isAdm() ? 'This payment is above the limit. The CFO has approved it — it needs your approval before it can be paid.' : isCfo() ? (p.status === 'SUBMITTED' ? 'Review the invoices below, then approve or return.' : 'Approved. After the bank transfer, record the payment reference.') : 'Waiting for the CFO.'}</div>${acts.join('')}</div>` : ''}
    ${dups.map((x) => `<div class="note warn no-print"><b data-noi18n>${esc(x.invoice_no)}</b> ${sameNumber(x.same_number, '')}</div>`).join('')}
    <div class="card card-b doc">
      ${docHead(c, 'Payment Request', `<div><b>${esc(p.number)}</b></div><div>Date ${fmtDate(dayOf(p.created_at))}</div>${p.due_date ? `<div>Due ${fmtDate(p.due_date)}</div>` : ''}<div>${prBadge(p.status)}</div>`)}
      <div class="grid2 doc-parties">
        <div><div class="k">Pay to</div><b>${esc(s.supplier_name)}</b>
          ${s.contact_name ? `<div>${esc(s.contact_name)}</div>` : ''}${s.address ? `<div>${esc(s.address)}</div>` : ''}
          <div class="muted">${[s.phone, s.email].filter(Boolean).map(esc).join(' · ')}</div>
          <div class="muted">${s.cr_number ? `CR ${esc(s.cr_number)}` : ''} ${s.vat_number ? `· VAT ${esc(s.vat_number)}` : ''}</div></div>
        <div><div class="k">Bank details</div>
          ${s.iban ? `<div>${esc(s.bank_name || '')}</div><div class="iban">${esc(s.iban.replace(/(.{4})/g, '$1 ').trim())}</div>` : '<div class="neg">No IBAN on file</div>'}
          ${p.bank_changed ? `<div class="neg"><b>Bank details changed on <span data-noi18n>${fmtDate(dayOf(p.bank_changed.at))}</span> by <span data-noi18n>${esc(p.bank_changed.by_name || '')}</span></b> — check them with the supplier before paying.</div>` : ''}
          ${s.payment_terms_days != null ? `<div class="muted">Terms: ${s.payment_terms_days} days</div>` : s.payment_terms_day ? `<div class="muted">${termsText(s)}</div>` : ''}</div></div>
      <table class="t compact" style="margin-top:14px"><thead><tr><th>Received</th><th>Supplier invoice</th><th>Reference</th><th>For</th><th class="num">Amount SAR</th></tr></thead><tbody>
        ${p.receipts.map((r) => `<tr><td>${fmtDate(r.received_date)}</td><td><b>${esc(r.invoice_no || '—')}</b></td><td>#${r.id} · ${esc(r.received_by_name)}</td><td>${srcTag(r.source_code, r.source_name)}</td><td class="num">${sar(r.amount_h)}</td></tr>`).join('')}
        ${p.jobs.map((j) => `<tr><td>${j.done_at ? fmtDate(dayOf(j.done_at)) : '—'}</td><td><b>${esc(j.invoice_no || '—')}</b></td><td>${isAdm() ? esc(j.number) : `<a href="#/maintenance/${j.id}">${esc(j.number)}</a>`} · maintenance</td><td>${esc(j.location_name)}</td><td class="num">${sar(j.amount_h)}</td></tr>`).join('')}
        ${p.opening.map((o) => `<tr><td>${fmtDate(o.invoice_date)}</td><td><b data-noi18n>${esc(o.invoice_no)}</b></td><td>Owed from before the books started${o.invoice_h && o.amount_h !== o.invoice_h ? ` <span class="muted">(part of ${sar(o.invoice_h)})</span>` : ''}</td><td class="muted">No delivery in the system</td><td class="num">${sar(o.amount_h)}<div class="muted">with VAT</div></td></tr>`).join('')}
        ${p.assets.map((a) => `<tr><td>${fmtDate(a.acquired_date)}</td><td><b>${esc(a.invoice_no || '—')}</b></td><td data-noi18n>${esc(a.code)} · ${esc(a.name)}</td><td>Equipment, VAT included</td><td class="num">${sar(a.amount_h)}</td></tr>`).join('')}
        ${p.returns.map((x) => `<tr><td>${fmtDate(x.adj_date)}</td><td>Goods returned</td><td><span class="code">${esc(x.item_code)}</span> ${itemCell(x)} × <span data-noi18n>${x.quantity}</span></td><td></td><td class="num neg">−${sar(x.amount_h)}</td></tr>`).join('')}
      </tbody></table>
      ${p.jobs.length ? `<h3 style="margin:18px 0 6px">Maintenance work</h3><table class="t compact"><thead><tr><th>${say('Job', 'أمر العمل')}</th><th>Work</th><th>Where</th><th>Done</th><th class="num">Amount</th></tr></thead><tbody>
        ${p.jobs.map((j) => `<tr><td><b>${esc(j.number)}</b><div class="muted">Invoice ${esc(j.invoice_no || '—')}</div></td><td>${esc(j.title)}<div class="muted">${esc(j.category_label)}${j.work_note ? ` · ${esc(j.work_note)}` : ''}</div></td>
          <td>${esc(j.location_name)}${j.asset_name ? `<div class="muted">${esc(j.asset_name)}${j.asset_tag ? ` · ${esc(j.asset_tag)}` : ''}</div>` : ''}</td><td>${j.done_at ? fmtDate(dayOf(j.done_at)) : '—'}</td><td class="num">${sar(j.amount_h)}</td></tr>`).join('')}
      </tbody></table>` : ''}
      ${p.receipts.length ? '<h3 style="margin:18px 0 6px">Products received</h3>' : ''}
      ${p.receipts.map((r) => `<div class="doc-sec"><div class="muted">Invoice <b>${esc(r.invoice_no || '—')}</b> · received ${fmtDate(r.received_date)}</div>
        <table class="t compact"><thead><tr><th>Code</th><th>Item</th><th>Unit</th><th class="num">Qty received</th><th class="num">Unit price</th><th class="num">Amount</th></tr></thead><tbody>
        ${r.lines.map((l) => `<tr><td class="code">${esc(l.item_code)}</td><td>${itemCell(l)}</td><td class="muted">${esc(l.unit || '')}</td><td class="num"><b>${l.quantity}</b></td><td class="num">${sar(l.unit_cost_h)}</td><td class="num">${sar(l.amount_h)}</td></tr>`).join('')}
        </tbody></table></div>`).join('')}
      <table class="t doc-total"><tbody>
        <tr><td>Invoices</td><td class="num">${p.receipts.length + p.jobs.length + p.opening.length + p.assets.length}</td></tr>${backTotal ? `<tr><td>Goods returned, taken off</td><td class="num neg">−${sar(backTotal)}</td></tr>` : ''}${p.receipts.length ? `<tr><td>Units received</td><td class="num">${n0(qtyTotal)}</td></tr>` : ''}
        <tr><td>Subtotal</td><td class="num">${sar(p.subtotal_h)}</td></tr>
        ${oldSum ? `<tr><td>Of which already include VAT</td><td class="num">${sar(oldSum)}</td></tr>` : ''}
        <tr><td>VAT ${p.add_vat ? `${p.vat_rate_bp / 100}%` : '(not added)'}</td><td class="num">${sar(p.vat_h)}</td></tr>
        <tr><th>Total to pay (SAR)</th><th class="num">${sar(p.total_h)}</th></tr></tbody></table>
      ${p.notes ? `<div class="note" style="margin-top:12px">Note: ${esc(p.notes)}</div>` : ''}
      <div class="signs">
        <div><div class="k">Prepared by (Accounts)</div><b>${esc(p.created_by_name)}</b><div class="muted">${fmtTime(p.created_at)}</div></div>
        <div><div class="k">Approved by (CFO)</div>${p.approved_at ? `<b>${esc(p.approved_by_name)}</b><div class="muted">${fmtTime(p.approved_at)}</div>` : '<div class="sign-line"></div>'}</div>
        ${p.needs_owner ? `<div><div class="k">Approved by (Administrator)</div>${p.owner_approved_at ? `<b>${esc(p.owner_approved_by_name)}</b><div class="muted">${fmtTime(p.owner_approved_at)}</div>` : '<div class="sign-line"></div>'}</div>` : ''}
        <div><div class="k">Paid</div>${p.status === 'PAID' ? `<b>${fmtDate(p.paid_date)}</b><div>From ${esc(p.paid_from || '—')}</div><div class="muted">Ref ${esc(p.payment_ref)} · ${esc(p.paid_by_name)}</div>` : '<div class="sign-line"></div>'}</div></div>
    </div>
    <div class="card no-print"><div class="card-h"><h2>History</h2></div><table class="t compact"><tbody>
      ${p.history.map((h) => `<tr><td class="muted" style="white-space:nowrap">${fmtTime(h.at)}</td><td>${esc(h.user_name || '')}</td><td>${esc(h.summary)}</td></tr>`).join('')}</tbody></table></div>
  </div>`;
  const act = (sel, fn) => { const b = $(sel, main); if (b) b.onclick = (e) => fn(e.target); };
  const go = (b, path, body, msg) => busy(b, async () => { await api('POST', `/api/finance/requests/${p.id}/${path}`, body); toast(msg); router(); });
  act('#ap', async (b) => { if (await modal({ title: `Approve ${p.number}?`, body: `Payment to <bdi data-noi18n>${esc(s.supplier_name)}</bdi>: <b>SAR ${sar(p.total_h)}</b>`, ok: 'Approve' })) go(b, 'approve', {}, 'Approved'); });
  act('#oa', async (b) => { if (await modal({ title: `Approve ${p.number}?`, body: `Payment to <bdi data-noi18n>${esc(s.supplier_name)}</bdi>: <b>SAR ${sar(p.total_h)}</b>`, ok: 'Approve payment' })) go(b, 'owner-approve', {}, 'Approved'); });
  act('#rj', async (b) => { const why = await modal({ title: `Return ${p.number} to accounts?`, input: 'Reason (required)', ok: 'Return', okClass: 'danger' }); if (why) go(b, 'reject', { reason: why }, 'Returned to accounts'); });
  act('#cx', async (b) => { if (await modal({ title: `Cancel ${p.number}?`, body: 'The invoices become free to request again.', ok: 'Cancel request', okClass: 'danger', cancel: 'Keep' })) go(b, 'cancel', {}, 'Request cancelled'); });
  act('#pd', async (b) => {
    const accts = c.bank_accounts || [];
    const v = await formModal({ title: `Record payment for ${p.number}`, ok: 'Mark as paid', note: `<p>Payment to <bdi data-noi18n>${esc(s.supplier_name)}</bdi>: <b>SAR ${sar(p.total_h)}</b>${s.iban ? ` · <span data-noi18n>${esc(s.iban)}</span>` : ''}</p>${accts.length ? '' : '<p class="muted">Tip: accounts can save the company bank accounts in Company &amp; Suppliers so you can pick one here.</p>'}`,
      fields: [
        accts.length
          ? { name: 'paid_from', label: 'Paid from (our bank account)', full: true, required: true, value: accts.length === 1 ? acctLabel(accts[0]) : '', options: [['', 'Select bank account ▾'], ...accts.map((a) => [acctLabel(a), acctLabel(a)])] }
          : { name: 'paid_from', label: 'Paid from (our bank / account)', full: true, required: true, placeholder: 'e.g. Al Rajhi Bank · SA03…' },
        { name: 'paid_date', label: 'Payment date', type: 'date', value: state.me.today, required: true, attrs: `max="${state.me.today}"` }, { name: 'payment_ref', label: 'Bank transfer reference', required: true }],
      save: async (v) => {
        if (!v.paid_from) throw new Error('Choose the bank account the payment was made from');
        await api('POST', `/api/finance/requests/${p.id}/paid`, v);
      } });
    if (!v) return;
    toast('Marked as paid'); router();
  });
  wireExport(main, p.number, () => [{
    name: p.number, title: `${c.company_name} — Payment request ${p.number} — ${s.supplier_name}${s.iban ? ` — IBAN ${s.iban}` : ''}`,
    header: ['Received', 'Invoice no.', 'Code', 'Item', 'Item (AR)', 'Unit', 'Qty received', 'Unit price', 'Amount'],
    rows: [...p.receipts.flatMap((r) => r.lines.map((l) => [r.received_date, r.invoice_no || '', l.item_code, l.item_name, l.item_name_ar || '', l.unit || '', l.quantity, sarNum(l.unit_cost_h), sarNum(l.amount_h)])),
      ...p.jobs.map((j) => [j.done_at ? dayOf(j.done_at) : '', j.invoice_no || '', j.number, `Maintenance: ${j.title}`, j.location_name, '', '', '', sarNum(j.amount_h)]),
      ...p.opening.map((o) => [o.invoice_date, o.invoice_no, '', 'Owed from before the books started (with VAT)', '', '', '', '', sarNum(o.amount_h)]),
      ...p.assets.map((a) => [a.acquired_date, a.invoice_no || '', a.code, a.name, '', '', '', '', sarNum(a.amount_h)]), ...p.returns.map((x) => [x.adj_date, 'Goods returned', x.item_code, x.item_name, x.item_name_ar || '', x.unit || '', -x.quantity, '', -sarNum(x.amount_h)])],
    footer: [['Subtotal', '', '', '', '', '', qtyTotal, '', sarNum(p.subtotal_h)], ['VAT', '', '', '', '', '', '', '', sarNum(p.vat_h)], ['Total', '', '', '', '', '', '', '', sarNum(p.total_h)],
      ...(p.status === 'PAID' ? [[`Paid ${p.paid_date} from ${p.paid_from || '—'} · ref ${p.payment_ref}`]] : [])],
  }]);
}

// ───────────────────────── factory yield ─────────────────────────
async function Yield(main, _p, query) {
  const t = state.me.today;
  const f = { from: query.from || addDays(t, -30), to: query.to || t };
  const r = await GET('/api/finance/yield?' + qs(f));
  const T = r.totals;
  main.innerHTML = head('Factory Yield', 'What the factory produced from the raw chicken it used', exportBtns()) + `<div class="stack">
    ${filterForm('yf', `<label class="f">From<input class="input" type="date" name="from" value="${f.from}"></label><label class="f">To<input class="input" type="date" name="to" value="${f.to}"></label>`)}
    <div class="card card-b summary"><div><div class="k">Batches</div><div class="v">${r.batches.length}</div></div>
      <div><div class="k">Raw used</div><div class="v">${n0(T.used)}</div></div><div><div class="k">Produced</div><div class="v">${n0(T.produced)}</div></div>
      <div><div class="k">Produced per raw unit</div><div class="v">${T.per_raw_unit ?? '—'}</div></div>
      <div><div class="k">Raw cost</div><div class="v">${sar(T.input_value_h)}</div></div><div><div class="k">Output at cost</div><div class="v">${sar(T.output_value_h)}</div></div></div>
    <div class="grid2">
      <div class="card"><div class="card-h"><h2>Used</h2></div><table class="t compact"><thead><tr><th>Item</th><th class="num">Qty</th><th class="num">Value</th></tr></thead><tbody>
        ${r.inputs.map((i) => `<tr><td><span class="code">${esc(i.item_code)}</span> ${iName(i)}</td><td class="num"><b>${n0(i.quantity)}</b></td><td class="num">${sar(i.value_h)}</td></tr>`).join('') || '<tr><td colspan="3" class="empty">No production.</td></tr>'}</tbody></table></div>
      <div class="card"><div class="card-h"><h2>Produced</h2></div><table class="t compact"><thead><tr><th>Item</th><th class="num">Qty</th><th class="num">Per raw unit</th><th class="num">Value</th></tr></thead><tbody>
        ${r.outputs.map((i) => `<tr><td><span class="code">${esc(i.item_code)}</span> ${iName(i)}</td><td class="num"><b>${n0(i.quantity)}</b></td><td class="num">${i.per_raw_unit ?? '—'}</td><td class="num">${sar(i.value_h)}</td></tr>`).join('') || '<tr><td colspan="4" class="empty">—</td></tr>'}</tbody></table></div></div>
    <div class="card"><div class="card-h"><h2>Batches</h2></div><div class="tbl-wrap"><table class="t">
      <thead><tr><th>Date</th><th>Batch</th><th>Used</th><th>Produced</th><th class="num">Per raw unit</th></tr></thead><tbody>
      ${r.batches.map((b) => `<tr><td>${fmtDate(b.production_date)}</td><td>#${b.id}<div class="muted">${esc(b.notes || '')} · ${esc(b.created_by_name)}</div></td>
        <td>${b.lines.filter((l) => l.direction < 0).map((l) => `<div>${esc(l.item_code)} ${iName(l)} — <b>${l.quantity}</b></div>`).join('')}</td>
        <td>${b.lines.filter((l) => l.direction > 0).map((l) => `<div>${esc(l.item_code)} ${iName(l)} — <b>${l.quantity}</b></div>`).join('')}</td><td class="num"><b>${b.per_unit ?? '—'}</b></td></tr>`).join('') || '<tr><td colspan="5" class="empty">No batches.</td></tr>'}
      </tbody></table></div></div></div>`;
  onFilter(main, 'yf', '#/yield');
  wireExport(main, `factory-yield-${r.from}-to-${r.to}`, () => [
    { name: 'Produced', title: `Factory yield ${r.from} to ${r.to}`, header: ['Code', 'Item', 'Quantity', 'Per raw unit', 'Value'], rows: r.outputs.map((i) => [i.item_code, i.item_name, i.quantity, i.per_raw_unit ?? '', sarNum(i.value_h)]),
      footer: [['Total', '', T.produced, T.per_raw_unit ?? '', sarNum(T.output_value_h)]] },
    { name: 'Used', header: ['Code', 'Item', 'Quantity', 'Value'], rows: r.inputs.map((i) => [i.item_code, i.item_name, i.quantity, sarNum(i.value_h)]) },
    { name: 'Batches', header: ['Date', 'Batch', 'Direction', 'Code', 'Item', 'Quantity'], rows: r.batches.flatMap((b) => b.lines.map((l) => [b.production_date, b.id, l.direction < 0 ? 'Used' : 'Produced', l.item_code, l.item_name, l.quantity])) },
  ]);
}

// ───────────────────────── month-end ─────────────────────────
const reopenNote = (q) => (!q ? '' : q.status === 'PENDING'
  ? `<div class="note warn"><b>Waiting for the CFO to reopen it</b><div data-noi18n>${esc(q.asked_by_name)} · ${fmtTime(q.asked_at)}: ${esc(q.reason)}</div></div>`
  : `<div class="neg"><b>The CFO refused to reopen it</b><div data-noi18n>${esc(q.decided_by_name)} · ${fmtTime(q.decided_at)}: ${esc(q.decision_note)}</div></div>`);
async function Periods(main) {
  const list = await GET('/api/finance/periods');
  main.innerHTML = head('Month-End', 'A closed month cannot be changed: no orders, receipts, counts, production, prices or costs dated in it') + `<div class="stack">
    <div class="card"><div class="tbl-wrap"><table class="t">
      <thead><tr><th>Month</th><th>Status</th><th>Before closing</th><th>Closed / reopened</th><th></th></tr></thead><tbody>
      ${list.filter((p) => !p.future).map((p) => {
        const warn = [p.open_orders && `${p.open_orders} order(s) not accepted`, p.not_received && `${p.not_received} order(s) not received`, p.unchecked_invoices && `${p.unchecked_invoices} invoice(s) not checked`].filter(Boolean);
        return `<tr><td><b>${monthName(p.month)}</b>${p.current ? ' <span class="muted">(current)</span>' : ''}</td>
          <td>${p.locked ? '<span class="badge b-RECEIVED">Closed</span>' : '<span class="badge b-DRAFT">Open</span>'}</td>
          <td>${warn.length ? warn.map((w) => `<div class="neg">${w}</div>`).join('') : '<span class="muted">All clear</span>'}</td>
          <td class="muted">${p.locked_at ? `Closed by ${esc(p.locked_by_name)} · ${fmtTime(p.locked_at)}` : ''}${p.unlocked_at ? `<div>Reopened by ${esc(p.unlocked_by_name)} · ${fmtTime(p.unlocked_at)}: ${esc(p.unlock_reason)}</div>` : ''}${reopenNote(p.reopen)}</td>
          <td>${isCfo() && p.reopen?.status === 'PENDING' ? `<div class="row"><button class="btn sm primary" data-reopen="${p.reopen.id}" data-month="${p.month}">Reopen the month</button><button class="btn sm" data-refuse="${p.reopen.id}" data-month="${p.month}">Refuse</button></div>`
            : isAcc() ? (p.locked ? (p.reopen?.status === 'PENDING' ? `<button class="btn sm" data-withdraw="${p.reopen.id}">Withdraw the request</button>` : `<button class="btn sm" data-unlock="${p.month}">Ask to reopen</button>`) : `<button class="btn sm primary" data-lock="${p.month}" data-warn="${warn.length}">Close month</button>`) : ''}</td></tr>`;
      }).join('')}</tbody></table></div></div></div>`;
  main.addEventListener('click', async (e) => {
    const l = e.target.dataset.lock, u = e.target.dataset.unlock;
    if (l && await modal({ title: `Close ${monthName(l)}?`, ok: 'Close month', body: `${Number(e.target.dataset.warn) ? '<div class="note warn">This month still has open items (see the list).</div>' : ''}Nobody will be able to add or change anything dated in ${monthName(l)} until it is reopened.` })) {
      busy(e.target, async () => { await api('POST', '/api/finance/periods/lock', { month: l }); toast(`${monthName(l)} closed`); router(); });
    }
    if (u) {
      const why = await modal({ title: `Ask the CFO to reopen ${monthName(u)}?`, body: 'The month stays closed until the CFO approves.', input: 'Reason (required, kept in the change log)', ok: 'Send to the CFO' });
      if (why) busy(e.target, async () => { await api('POST', '/api/finance/periods/reopen', { month: u, reason: why }); toast('Sent to the CFO'); router(); });
    }
    const { reopen, refuse, withdraw, month } = e.target.dataset;
    if (reopen && await modal({ title: `Reopen ${monthName(month)}?`, body: 'Accounts can change what is dated in it until they close it again.', ok: 'Reopen the month', okClass: 'danger' })) {
      busy(e.target, async () => { await api('POST', `/api/finance/periods/reopen/${reopen}/decide`, { approve: true }); toast(`${monthName(month)} reopened`); router(); });
    }
    if (refuse) {
      const why = await modal({ title: `Refuse to reopen ${monthName(month)}?`, input: 'Reason (required, kept in the change log)', ok: 'Refuse', okClass: 'danger' });
      if (why) busy(e.target, async () => { await api('POST', `/api/finance/periods/reopen/${refuse}/decide`, { approve: false, note: why }); toast('Refused. The accountant is told why.'); router(); });
    }
    if (withdraw) busy(e.target, async () => { await api('POST', `/api/finance/periods/reopen/${withdraw}/withdraw`); toast('Request withdrawn'); router(); });
  });
}

// ───────────────────────── change log ─────────────────────────
// What each change log action is called. An action not listed here shows its code in plain words.
const ACTION_NAME = {
  REPORT_ADDRESS: 'Email address for reports set', REPORT_MAILBOX: 'Mailbox for scheduled reports chosen', REPORT_SCHEDULE_ADD: 'Scheduled report added', REPORT_SCHEDULE_EDIT: 'Scheduled report changed', REPORT_SCHEDULE_OFF: 'Scheduled report paused',
  REPORT_SCHEDULE_ON: 'Scheduled report started again', REPORT_SCHEDULE_REMOVE: 'Scheduled report removed', REPORT_SENT_NOW: 'Scheduled report sent to oneself',
  DRIVER_PAY_ADJUST: 'Driver pay added or taken off', DRIVER_PAY_APPROVED: 'Driver pay approved', DRIVER_PAY_DRIVER: 'Driver and rate saved', DRIVER_PAY_NAME: 'Driver name from the till decided', DRIVER_PAY_REOPENED: 'Driver pay opened again',
  ALLOCATION_RESET: 'Cost-center split reset', ALLOCATION_SET: 'Cost-center split changed', ALLOCATION_TEMPLATE_SET: 'Standing cost-center split changed', AMOUNT_ADJUSTED: 'Amount adjusted',
  ASSET_ADDED: 'Fixed asset added', ASSET_CANCELLED: 'Fixed asset cancelled', ASSET_DISPOSED: 'Fixed asset sold or disposed of', ASSET_UPDATED: 'Fixed asset changed',
  BANK_ACCOUNT_ADDED: 'Bank account added', BANK_ACCOUNT_UPDATED: 'Bank account changed', BANK_LINE_ADDED: 'Bank line added', BANK_LINE_BOOKED: 'Bank line booked',
  BANK_LINE_BROUGHT_BACK: 'Bank line brought back', BANK_LINE_MATCHED: 'Bank line matched', BANK_LINE_SET_ASIDE: 'Bank line set aside', BANK_LINE_UNBOOKED: 'Bank line booking undone',
  BANK_LINE_VOIDED: 'Bank line voided', BANK_MATCH_UNDONE: 'Bank match undone', BANK_MONTH_CLOSED: 'Bank month closed', BANK_MONTH_REOPENED: 'Bank month reopened',
  APP_HIDDEN: 'Application hidden', APP_SHOWN: 'Application shown', BANK_RULE: 'Bank rule changed', BANK_STATEMENT_IMPORTED: 'Bank statement imported', BRANCH_ADDED: 'Branch added', BRANCH_CHANGED: 'Branch changed', BRANCH_COUNT: 'Branch stock count',
  BRANCH_RECEIVED: 'Order received by the branch', BRANCH_RETURN: 'Return from a branch', BRANCH_TRANSFER: 'Transfer between branches', BRANCH_WASTE: 'Branch waste', BUDGET_SET: 'Budget set',
  CATEGORY_ADDED: 'Expense category added', CATEGORY_CHANGED: 'Expense category changed', CHANGE_APPROVED: 'Change approved', CHANGE_REJECTED: 'Change rejected',
  CHANGE_REQUESTED: 'Change requested', CHANGE_WITHDRAWN: 'Change request withdrawn', COMPANY_UPDATED: 'Company details changed', COST_CENTERS_IMPORTED: 'Cost centers imported',
  COST_CENTER_CHANGED: 'Cost center changed', COST_CHANGED: 'Item costs changed', CUSTOMER_CREATED: 'Customer added', CUSTOMER_CREDIT: 'Credit note issued',
  CUSTOMER_INVOICE: 'Customer invoice issued', CUSTOMER_INVOICE_CANCELLED: 'Customer invoice cancelled', CUSTOMER_RECEIPT: 'Money received from a customer',
  CUSTOMER_REFUND: 'Money paid back to a customer', CUSTOMER_REFUND_CANCELLED: 'Customer refund cancelled', CUSTOMER_RECEIPT_CANCELLED: 'Customer receipt cancelled', CUSTOMER_UPDATED: 'Customer changed', DOCUMENT_ADDED: 'Document attached', DOCUMENT_REMOVED: 'Document removed',
  DRIVER_ADDED: 'Driver added', DRIVER_UPDATED: 'Driver changed', DUE_PAYMENT_ADDED: 'Due payment added', DUE_PAYMENT_CANCELLED: 'Due payment cancelled',
  DUE_PAYMENT_CHANGED: 'Due payment changed', DUE_PAYMENT_PAID: 'Due payment paid', DUE_PAYMENT_CONFIRMED: 'Due payment confirmed', DUE_PAYMENT_UNCONFIRMED: 'Due payment waits for the CFO again', DUE_PAYMENT_RESTORED: 'Due payment restored', DUE_PAYMENT_REVERSED: 'Due payment reversed',
  B2B_LEAD: 'Company lead saved', B2B_LEAD_LOST: 'Company lead lost', B2B_LEAD_WON: 'Company lead won', B2B_QUOTE: 'Quote made', B2B_QUOTE_APPROVED: 'Quote price approved', B2B_QUOTE_REJECTED: 'Quote price rejected', B2B_QUOTE_SENT: 'Quote given to the company', B2B_QUOTE_INVOICED: 'Quote invoiced',
  SELLING_PRICE_CHANGED: 'Selling prices changed', DIRECT_SALE: 'Direct sale recorded', DIRECT_SALE_APPROVED: 'Direct sale price approved', DIRECT_SALE_REJECTED: 'Direct sale turned down', DIRECT_SALE_WITHDRAWN: 'Direct sale withdrawn', DIRECT_SALE_INVOICED: 'Direct sale invoiced', DIRECT_SALE_CANCELLED: 'Direct sale cancelled',
  DUPLICATE_OVERRIDDEN: 'Invoice number recorded again', GL_ACCOUNT_CREATED: 'Account added to the chart', GL_ACCOUNT_UPDATED: 'Account in the chart changed', GL_EXPORTED: 'Books exported',
  GL_MAPPING: 'Books account link changed', GL_SETTING: 'Books setting changed', INVOICE_CHANGED: 'Invoice changed', INVOICE_MATCHED: 'Invoice checked', INVOICE_RECORDED: 'Invoice recorded',
  INVOICE_REMOVED: 'Invoice removed', INVOICE_UNMATCHED: 'Invoice check undone', ITEM_ADDED: 'Item added', ITEM_CHANGED: 'Item changed', ITEM_UNIT: 'Item unit changed', ITEM_PHOTO: 'Item picture changed',
  JOURNAL_CREATED: 'Journal written', JOURNAL_POSTED: 'Journal posted', JOURNAL_RETURNED: 'Journal returned', JOURNAL_REVERSED: 'Journal reversed', JOURNAL_WITHDRAWN: 'Journal withdrawn',
  MAINT_ASSET_ADDED: 'Maintenance asset added', MAINT_ASSET_UPDATED: 'Maintenance asset changed', MAINT_ASSIGNED: 'Maintenance job assigned', MAINT_BILL_CHECKED: 'Maintenance bill checked',
  MAINT_BILL_UNCHECKED: 'Maintenance bill check undone', MAINT_CANCELLED: 'Maintenance job cancelled', MAINT_CLOSED: 'Maintenance job closed', MAINT_PAID_HOW: 'How a maintenance cost was paid', PETTY_RECOUNTED: 'Petty cash count worked out again', CASH_CLOSING_CHANGED: 'Changed till closing accepted', MAINT_COST: 'Maintenance cost entered',
  MAINT_DOC_ADDED: 'Maintenance document added', MAINT_DOC_RENEWED: 'Maintenance document renewed', MAINT_DOC_UPDATED: 'Maintenance document changed', MAINT_DONE: 'Maintenance work done',
  MAINT_REJECTED: 'Maintenance request rejected', MAINT_REQUESTED: 'Maintenance requested', MAINT_SCHEDULED: 'Mandatory maintenance job raised',
  MAINT_SCHEDULE_ADDED: 'Maintenance schedule added', MAINT_SCHEDULE_UPDATED: 'Maintenance schedule changed', MAINT_SENT_BACK: 'Maintenance job sent back',
  MAINT_STARTED: 'Maintenance work started', MAINT_UPDATED: 'Maintenance job changed', MENU_RECIPE_CHANGED: 'Menu recipe changed', ORDER_ACCEPTED: 'Order accepted', ORDER_REJECTED: 'Order rejected',
  ORDER_REVISED: 'Accepted order changed', PAYMENT_APPROVED: 'Payment approved', PAYMENT_CANCELLED: 'Payment request withdrawn',
  PAYMENT_OWNER_APPROVED: 'Payment approved by the administrator', PAYMENT_PAID: 'Payment made', PAYMENT_REJECTED: 'Payment returned to accounts', PAYMENT_REQUESTED: 'Payment requested',
  PERIOD_LOCKED: 'Month closed', PERIOD_UNLOCKED: 'Month reopened', PERIOD_REOPEN_ASKED: 'CFO asked to reopen a month', PERIOD_REOPEN_REFUSED: 'Reopening a month refused', PERIOD_REOPEN_WITHDRAWN: 'Request to reopen a month withdrawn', RECEIVED_WITHOUT_PO: 'Goods received without a purchase order', PETTY_BOX_CREATED: 'Petty cash box added', PETTY_BOX_UPDATED: 'Petty cash box changed',
  PETTY_CANCELLED: 'Petty cash entry cancelled', PETTY_HR: 'Petty cash paid out for an HR record', PETTY_POSTED: 'Petty cash entry posted', PETTY_RETURNED: 'Petty cash entry returned', PETTY_SENT: 'Petty cash entry sent to accounts',
  PO_APPROVED: 'Purchase order approved', PO_CANCELLED: 'Purchase order cancelled', PO_CLOSED: 'Purchase order closed', PO_PLACED: 'Purchase order raised',
  PRICE_ON_PURPOSE: 'Price difference marked as on purpose', PRICE_ON_PURPOSE_ENDED: 'Price difference looked at again', PRICE_ITEM_MATCHED: 'Delivery app item matched to the till', PRICE_PLACE_ADDED: 'Delivery app added to the price check', PRICE_PLACE_CHANGED: 'Delivery app changed in the price check', PRICE_LIST_SAVED: 'Delivery app price list saved', PRICE_TYPED: 'Delivery app price typed',
  PO_RECEIVED: 'Purchase order received', PO_REJECTED: 'Purchase order rejected', PO_SENT: 'Purchase order sent to the supplier', PRODUCTION: 'Production recorded',
  RECEIPT_PRICED: 'Delivery prices changed', RECIPE_CHANGED: 'Recipe changed', RECURRING_ADDED: 'Recurring payment added', RECURRING_APPROVED: 'Recurring payment approved',
  RECURRING_CHANGED: 'Recurring payment changed', RECURRING_OFF: 'Recurring payment switched off', RECURRING_ON: 'Recurring payment switched on', REORDER_LEVEL: 'Reorder level changed',
  SETTINGS_CHANGED: 'Settings changed', STOCK_COUNT: 'Stock count', SUPPLIER_ADDED: 'Supplier added', SUPPLIERS_IMPORTED: 'Suppliers uploaded from a file', OPENING_DATE: 'Opening balance date set', OPENING_IMPORTED: 'Opening balances uploaded', OPENING_ADDED: 'Opening invoice added', OPENING_CHANGED: 'Opening invoice changed', OPENING_REMOVED: 'Opening invoice removed', SUPPLIER_RECEIPT: 'Delivery received', SUPPLIER_RETURN: 'Return to supplier',
  SUPPLIER_UPDATED: 'Supplier changed', TASK_CANCELLED: 'Driver task cancelled', TASK_CREATED: 'Driver task assigned', TEAM_ADDED: 'Team added', TEAM_CHANGED: 'Team changed',
  TECHNICIAN_ADDED: 'Technician added', TECHNICIAN_UPDATED: 'Technician changed', USER_ADDED: 'User added', USER_CHANGED: 'User changed', USER_PASSWORD_RESET: 'Temporary password issued',
  VIEW_AS_STARTED: 'Started viewing as another user', VIEW_AS_ENDED: 'Stopped viewing as another user',
  VAT_CANCELLED: 'VAT return cancelled', VAT_FILED: 'VAT return filed', VAT_PAID: 'VAT paid', VAT_SETTING: 'VAT return period changed', WHATSAPP_SETTINGS: 'WhatsApp settings changed',
  HANDBOOK_SENT: 'Handbook page sent to be published', HANDBOOK_PUBLISHED: 'Handbook page published', HANDBOOK_RETURNED: 'Handbook page sent back', HANDBOOK_DRAFT_REMOVED: 'Handbook draft removed',
  HANDBOOK_TAKEN_OUT: 'Handbook page taken out', HANDBOOK_PUT_BACK: 'Handbook page put back', WRITE_OFF: 'Write-off',
};
Object.assign(ACTION_NAME, {
  'sma.': 'Spicy Meal App', HR_LEAVE_TYPE: 'Leave type', HR_LEAVE_OPENING: 'Opening leave balance', HR_HOLIDAY: 'Public holiday', LW_CONNECT: 'LazyWait sign-in started', LW_DISCONNECT: 'LazyWait disconnected', LW_CONNECTED: 'LazyWait connected',
  SI_ALERT: 'Sales alert follow-up', SI_CUTOFF: 'Business-day cut-off', SI_SYNC: 'LazyWait sync', SOCIAL_CONNECT: 'Customer Inbox sign-in started', SOCIAL_DISCONNECT: 'Customer Inbox disconnected', SOCIAL_CONNECTED: 'Customer Inbox connected',
  CATEGORIES_IMPORTED: 'Expense categories from a file', RECURRING_IMPORTED: 'Recurring payments from a file', SOCIAL_PAGE: 'Public page', LICENCE_ADD: 'Licence added', LICENCE_EDIT: 'Licence changed', LICENCE_REMOVE: 'Licence taken off the list',
  AI_SETTINGS_CHANGED: 'AI settings changed', MAINT_ASSET_MOVED: 'Vehicle / equipment moved', MAINT_ASSET_STATUS: 'Vehicle / equipment status', CUSTOMER_RECEIPT_BANKED: 'Receipt matched to the bank', CUSTOMER_RECEIPT_UNBANKED: 'Receipt bank match undone',
  LW_IMPORTED: 'Till sales brought in', CARD_IMPORTED: 'Card settlements brought in', CASH_RECEIVED: 'Branch cash received', CASH_DEPOSITED: 'Cash deposited', CASH_DEPOSIT_UNDONE: 'Cash deposit undone', CASH_RECEIVED_UNDONE: 'Branch cash receipt undone',
  CARD_MACHINES: 'Card machines placed', LW_BOOKING: 'Till sales booking', LW_SETTINGS: 'LazyWait settings', RECEIPT_CORRECTED: 'Receipt corrected', RECEIPT_CANCELLED: 'Receipt cancelled', CREATE: 'Campaign built', RELEASE: 'Campaign released', UPDATE: 'Campaign changed',
  PRODUCTION_CANCELLED: 'Production cancelled', BRANCH_WASTE_CANCELLED: 'Branch waste cancelled', ORDER_CANCELLED: 'Order cancelled', STAFF_ADDED: 'Staff added', HR_LOGIN_LINKED: 'Login linked to employee', HR_LOGIN_UNLINKED: 'Login unlinked', COSTING_CHANGED: 'Costing changed',
  MKT_OFFER_ADD: 'Offer recorded', DT_IMPORT: 'Delivery drivers brought in', HR_PROFILE: 'Employee file changed', DT_IMPORT_LEGACY: 'Old tracker brought in', TRANSFER_PRICE_CHANGED: 'Transfer price changed', HR_DOCUMENT: 'Employee document',
  GR_TASK_ADDED: 'GR task added', GR_TASK_UPDATED: 'GR task changed', GR_TASK_DONE: 'GR task done', GR_TASK_CANCELLED: 'GR task cancelled', DT_REBUILD: 'Delivery drivers history rebuilt', MAINT_PARTS: 'Parts taken from stock',
  GR_FEE_RECORDED: 'Government fee recorded', GR_FEE_POSTED: 'Government fee booked', GR_FEE_CANCELLED: 'Government fee cancelled', GR_FEE_UNPOSTED: 'Government fee taken back out of the books', PETTY_PHOTO: 'Receipt photo', HR_SALARY: 'Pay set', HR_CUSTODY: 'Cashier custody', HR_SITE: 'Map pin', HR_DEVICE: 'Clock-in phone',
  IG_POST_ADD: 'Instagram post planned', IG_POST_STATUS: 'Instagram post status', IG_POST_SCHEDULE: 'Instagram post scheduled', IG_POST_UNSCHEDULE: 'Instagram post taken off the schedule', IG_POST_PUBLISHED: 'Instagram post published', IG_POST_FAILED: 'Instagram post not published', STAFF_LEFT: 'Staff left', IG_COMMENT_STATUS: 'Instagram comment status', IG_CHECK: 'Instagram weekly check', HR_SETTLEMENT: 'Final settlement', HR_REQUEST: 'Employee request',
  IG_STARTER: 'Instagram starter plan', HR_MONTH_CLOSED: 'Attendance month closed', HR_PAYROLL: 'Payroll', HR_PAY_VIEW: 'Payroll opened', HR_ADVANCE: 'Salary advance', LW_BRANCH: 'LazyWait branch matched', LW_PUSH_KEY: 'LazyWait push key', LOCATE_INVOICE: 'Locate invoice',
  LW_GROUPS: 'LazyWait names regrouped', LW_CLOSING_REVIEW: 'Till closing reviewed', LOCATE_DEAL: 'Locate deal', LOCATE_DEAL_WITHDRAWN: 'Locate deal withdrawn', LOCATE_FOLLOWUP: 'Locate asked', LOCATE_CANCELLED: 'Locate invoice cancelled', HR_MONTH_REOPENED: 'Attendance month reopened',
  MAILBOX_ADDED: 'Mailbox added', MAILBOX_CHANGED: 'Mailbox changed', MAILBOX_REMOVED: 'Mailbox disconnected', MAINT_MEDIA_ADDED: 'Job photo or video added', MAINT_MEDIA_REMOVED: 'Job photo or video removed', HR_PHOTO: 'Reference photo', MS_SCREEN_ADD: 'Menu screen added',
  HR_SETTINGS: 'HR settings', MS_MEDIA_ADD: 'Menu screen file added', 'user.authenticator_on': 'Authenticator set up', MS_PLAYLIST_ADD: 'Menu playlist added', MS_SCREEN_EDIT: 'Menu screen changed', MS_SLOT_ADD: 'Menu screen time slot', MS_SLOT_REMOVE: 'Menu screen time slot',
  MS_PLAYLIST_EDIT: 'Menu playlist changed', MS_MEDIA_REMOVE: 'Menu screen file removed', 'user.authenticator_reset': 'Authenticator reset', MS_SCREEN_PLAYLIST: 'Menu screens playlist set', MONEY_WORDS: 'Money received words', MONEY_LINE: 'Money received line placed',
  MONEY_ANB_FEE: 'ANB fee', MONEY_WORDS_REMOVED: 'Money received words removed', MS_SCREEN_PASSWORD: 'Menu screen password', MOYASAR_TRANSFER: 'Moyasar transfer', MOYASAR_INVOICE: 'Moyasar invoice', MOYASAR_CANCELLED: 'Moyasar transfer cancelled',
  POS_CASHIER_ADD: 'POS cashier added', POS_DISCOUNT_ADD: 'POS discount added', POS_TILL_ADD: 'POS till added', POS_TILL_LINK: 'iPad linked to a till', POS_TILL_CODE: 'Till linking code', POS_TILL_OFF: 'Till switched off', POS_VOID: 'Sale voided', POS_ADDONS_FILL: 'POS add-ons filled',
  POS_ADDONS_ADD: 'POS add-on group added', POS_ADDONS_EDIT: 'POS add-on group changed', POS_REFUND: 'Sale refunded', POS_CASHIER_PIN: 'Cashier PIN', POS_CASHIER_OFF: 'Cashier switched off', POS_CASHIER_ON: 'Cashier switched on', POS_DISCOUNT_FILL: 'POS discounts filled',
  POS_ZATCA_SETTINGS: 'ZATCA settings', SUPPLIER_CONTACT: 'Supplier contact', ITEM_SUPPLIERS: 'Item suppliers', POS_ZATCA_ONBOARD: 'ZATCA onboarding', POS_ZATCA_READY: 'ZATCA certificate', QUOTE_REQUESTED: 'Quotation requested', QUOTE_SENT: 'Quotation sent', POS_ZATCA_RETRY: 'ZATCA sent again', POS_ZATCA_REISSUE: 'ZATCA invoice issued again', ZATCA_COMPANY_LINKED: 'Invoices to companies linked to ZATCA', ZATCA_INVOICE_SENT: 'Customer invoice sent to ZATCA',
  QUOTE_PRICED: 'Quotation priced', QUOTE_ORDERED: 'Quotation ordered', QUOTE_CLOSED: 'Quotation closed', SECTION_CAR_SET: 'Usual car for a section', SOCIAL_SETTINGS: 'Customer Inbox settings', SOCIAL_REPLY: 'Customer answered', SOCIAL_HIDE: 'Comment hidden',
  ASSET_PAID_ELSEWHERE: 'Fixed asset paid elsewhere', SOCIAL_KNOWLEDGE: 'AI knowledge', SOCIAL_STATUS: 'Conversation status', STAFF_IMPORTED: 'Staff imported', STAFF_CHANGED: 'Staff changed', STAFF_RETURNED: 'Staff returned', STAFF_FACTS_CHANGED: 'Staff scheduling facts',
  STAFF_PLACE_CHANGED: 'Workplace facts', STAFF_RULES_CHANGED: 'Scheduling rules', STAFF_QUESTION_ADDED: 'Staffing question added', STAFF_QUESTION_ANSWERED: 'Staffing question answered', STAFF_QUESTION_REOPENED: 'Staffing question reopened', VAT_REFUNDED: 'VAT refund received',
  SCHEDULE_LOADED: 'Schedule loaded', SCHEDULE_CHANGED: 'Schedule changed', SCHEDULE_SETTINGS: 'Schedule settings', SCHEDULE_PUT_AWAY: 'Schedule put away', SCHEDULE_BROUGHT_BACK: 'Schedule brought back', SCHEDULE_BUILT: 'Schedule built', SCHEDULE_STARTED: 'Schedule taken into use',
});
// the customer app's own actions (sma.item_add, sma.banner_off …) all show as one name
const ACTION_LABEL = (a) => (a.startsWith('sma.') ? ACTION_NAME['sma.'] : null) || ACTION_NAME[a] || a.toLowerCase().replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());
// Full old → new values kept with a change (e.g. a supplier's IBAN), under the one-line summary.
const changeVal = (v) => (v === null || v === undefined || v === '' ? '—' : Array.isArray(v) ? (v.map(acctLabel).join('; ') || '—') : String(v));
function changeLines(details) {
  let d = null; try { d = JSON.parse(details || 'null'); } catch { /* not ours */ }
  return (d?.changes || []).map((c) => `<div class="muted"><span>${esc(c.label || c.field)}</span>: <span data-noi18n>${esc(changeVal(c.from))} → ${esc(changeVal(c.to))}</span></div>`).join('');
}

async function AuditLog(main, _p, query) {
  const t = state.me.today;
  const f = { from: query.from || addDays(t, -7), to: query.to || t, action: query.action || '', user_id: query.user_id || '', q: query.q || '' };
  const r = await GET('/api/finance/audit?' + qs(f));
  main.innerHTML = head('Change Log', 'Who changed what and when — entries cannot be edited or deleted', exportBtns(false)) + `<div class="stack">
    ${filterForm('af', `<label class="f">From<input class="input" type="date" name="from" value="${f.from}"></label><label class="f">To<input class="input" type="date" name="to" value="${f.to}"></label>
      <label class="f">Action<select class="input" name="action">${opt('', 'All', f.action)}${r.actions.map((a) => opt(a, ACTION_LABEL(a), f.action)).join('')}</select></label>
      <label class="f">User<select class="input" name="user_id">${opt('', 'All', f.user_id)}${r.users.map((u) => opt(u.id, u.name, f.user_id)).join('')}</select></label>
      <label class="f grow">Contains<input class="input" name="q" value="${esc(f.q)}" placeholder="e.g. W0001, Jish, PR-2026"></label>`)}
    <div class="card"><div class="tbl-wrap"><table class="t">
      <thead><tr><th>When</th><th>Who</th><th>Action</th><th>Details</th></tr></thead><tbody>
      ${r.entries.map((a) => `<tr><td class="muted" style="white-space:nowrap">${fmtTime(a.at)}</td><td>${esc(a.user_name || 'System')}<div class="muted">${esc(ROLE_LABEL[a.user_role] || '')}</div></td>
        <td><span class="badge">${esc(ACTION_LABEL(a.action))}</span></td><td>${esc(a.summary)}${changeLines(a.details)}${a.entity_id ? ` ${recordLink(a.entity, a.entity_id, 'view')}` : ''}</td></tr>`).join('') || '<tr><td colspan="4" class="empty">No changes in this period.</td></tr>'}
      </tbody></table></div>${r.entries.length >= 1000 ? '<div class="card-b muted">Showing the latest 1000 — narrow the filter.</div>' : ''}</div></div>`;
  onFilter(main, 'af', '#/audit');
  wireExport(main, `change-log-${r.from}-to-${r.to}`, () => [{ name: 'Change log', header: ['When', 'User', 'Role', 'Action', 'Details'],
    rows: r.entries.map((a) => [fmtTime(a.at), a.user_name || 'System', ROLE_LABEL[a.user_role] || '', tr(ACTION_LABEL(a.action)), tr(a.summary)]) }]);
}

// ───────────────────────── settings: company & suppliers ─────────────────────────
const bankRow = (a, edit) => (edit
  ? `<tr class="bacc"><td><input class="input bk" value="${esc(a.bank || '')}" placeholder="e.g. Al Rajhi Bank"></td><td><input class="input ib" value="${esc(a.iban || '')}" placeholder="SA…"></td><td><button type="button" class="btn sm ghost brm">Remove</button></td></tr>`
  : `<tr><td>${esc(a.bank)}</td><td class="iban">${esc(a.iban || '')}</td><td></td></tr>`);
async function Settings(main) {
  const [c, sups] = await Promise.all([GET('/api/finance/company'), GET('/api/finance/suppliers')]);
  const acc = isAcc();
  const F = [['company_name', 'Company name'], ['company_name_ar', 'Company name (Arabic)'], ['cr_number', 'CR number'], ['vat_number', 'VAT number'], ['phone', 'Phone'], ['email', 'Email'], ['address', 'Address']];
  main.innerHTML = head('Company & Suppliers', 'Shown on statements and payment requests') + `<div class="stack">
    <form class="card" id="cof"><div class="card-h"><h2>Company</h2></div><div class="card-b form-grid">
      ${F.map(([k, l]) => `<label class="f ${k === 'address' ? 'full' : ''}">${l}<input class="input" name="${k}" value="${esc(c[k] || '')}" ${acc ? '' : 'readonly'} ${k === 'company_name' ? 'required' : ''}></label>`).join('')}
      <label class="f">VAT rate %<input class="input" name="vat_rate_bp" inputmode="decimal" value="${c.vat_rate_bp / 100}" ${acc ? '' : 'readonly'}></label>
    </div>
    <div class="card-b"><h3 style="margin:0 0 4px">Company bank accounts</h3><div class="muted" style="margin-bottom:8px">The CFO picks one of these as "Paid from" when recording a payment.</div>
      <table class="t compact"><thead><tr><th>Bank</th><th>IBAN</th><th></th></tr></thead><tbody id="baccs">
      ${(c.bank_accounts || []).map((a) => bankRow(a, acc)).join('') || (acc ? '' : '<tr><td colspan="3" class="empty">None saved.</td></tr>')}</tbody></table>
      ${acc ? '<button type="button" class="btn sm" id="badd" style="margin-top:8px">+ Add bank account</button>' : ''}</div>${acc ? '<div class="card-b"><button class="btn primary">Save company details</button></div>' : ''}</form>
    <div class="card"><div class="card-h"><h2>Suppliers</h2>${acc ? '<a class="btn sm" href="#/suppliers-import">Upload Excel</a><button class="btn primary sm" id="sadd">Add supplier</button>' : ''}</div><div class="tbl-wrap"><table class="t">
      <thead><tr><th>Supplier</th><th>Contact</th><th>VAT / CR</th><th>Bank</th><th class="num">Terms</th><th class="num">Receipts</th><th></th></tr></thead><tbody>
      ${sups.map((s) => `<tr class="${s.active ? '' : 'muted'}"><td><b>${esc(s.supplier_name)}</b>${s.active ? '' : ' (inactive)'}</td><td>${esc(s.contact_name || '')}<div class="muted">${[s.phone, s.email].filter(Boolean).map(esc).join(' · ')}</div></td>
        <td class="muted">${esc(s.vat_number || '—')}<div>${esc(s.cr_number || '')}</div></td><td>${s.iban ? `${esc(s.bank_name || '')}<div class="iban">${esc(s.iban)}</div>` : '<span class="neg">No IBAN</span>'}</td>
        <td class="num">${s.payment_terms_days != null ? `${s.payment_terms_days} d` : termsText(s) || '—'}</td><td class="num">${s.receipts}</td>
        <td>${acc ? `<button class="btn sm" data-edit="${s.id}">Edit</button>` : ''}</td></tr>`).join('') || '<tr><td colspan="7" class="empty">No suppliers yet — they are added when goods are received.</td></tr>'}
      </tbody></table></div></div></div>`;
  if (!acc) return;
  $('#badd', main).onclick = () => { $('#baccs', main).insertAdjacentHTML('beforeend', bankRow({}, true)); $('#baccs tr:last-child .bk', main).focus(); };
  $('#baccs', main).addEventListener('click', (e) => { if (e.target.matches('.brm')) e.target.closest('tr').remove(); });
  $('#cof', main).onsubmit = (e) => {
    e.preventDefault();
    const body = Object.fromEntries(new FormData(e.target));
    body.bank_accounts = $$('#baccs tr.bacc', main).map((tr) => ({ bank: $('.bk', tr).value, iban: $('.ib', tr).value }));
    busy(e.submitter || $('button.primary', e.target), async () => { await api('PUT', '/api/finance/company', body); toast('Company details saved'); router(); });
  };
  const edit = async (s) => {
    const v = await formModal({ title: s ? `Edit ${s.supplier_name}` : 'Add supplier', ok: 'Save', fields: [
      { name: 'supplier_name', label: 'Name', value: s?.supplier_name, required: true, full: true },
      { name: 'contact_name', label: 'Contact person', value: s?.contact_name }, { name: 'phone', label: 'Phone', value: s?.phone },
      { name: 'email', label: 'Email', value: s?.email, type: 'email' }, { name: 'payment_terms_days', label: 'Payment terms (days)', value: s?.payment_terms_days, type: 'number', attrs: 'min="0" step="1"' },
      { name: 'payment_terms_day', label: 'Or paid on this day of the next month (1 to 31)', value: s?.payment_terms_day, type: 'number', attrs: 'min="1" max="31" step="1"' },
      { name: 'vat_number', label: 'VAT number', value: s?.vat_number }, { name: 'cr_number', label: 'CR number', value: s?.cr_number },
      { name: 'bank_name', label: 'Bank', value: s?.bank_name }, { name: 'iban', label: 'IBAN', value: s?.iban, placeholder: 'SA…' },
      { name: 'address', label: 'Address', value: s?.address, full: true },
      ...(s ? [{ name: 'active', label: 'Status', value: s.active ? '1' : '', options: [['1', 'Active'], ['', 'Inactive']] }] : []),
    ], save: (v) => {
      const body = { ...v };
      for (const k of ['payment_terms_days', 'payment_terms_day']) if (body[k] === '') body[k] = null;
      if (s) body.active = !!body.active;
      return api(s ? 'PUT' : 'POST', '/api/finance/suppliers' + (s ? '/' + s.id : ''), body);
    } });
    if (!v) return;
    toast('Supplier saved'); router();
  };
  $('#sadd', main).onclick = () => edit(null);
  main.addEventListener('click', (e) => { const id = e.target.dataset.edit; if (id) edit(sups.find((s) => String(s.id) === id)); });
}

// ───────────────────────── payables calendar ─────────────────────────
const PAY_BUCKET = { OVERDUE: 'Overdue', THIS_WEEK: 'Due in the next 7 days', NEXT_WEEK: 'Due the week after', LATER: 'Later', NO_DATE: 'No due date' };
const PAY_STAGE = { WAITING_CFO: ['Waiting for CFO', 'b-SUBMITTED'], WAITING_OWNER: ['Waiting for administrator', 'b-SUBMITTED'], TO_PAY: ['Approved — to pay', 'b-ACCEPTED'], CHECKED: ['Checked', 'b-ACCEPTED'], TO_CHECK: ['To check', 'b-SUBMITTED'], NEEDS_DETAILS: ['Needs details', 'b-DRAFT'], ESTIMATE: ['Estimate', 'b-DRAFT'], PART_PAID: ['Partly paid', 'b-SUBMITTED'], TO_TAKE_OFF: ['To take off', 'b-RECEIVED'] };
const PAY_KIND = { REQUEST: 'Payment request', INVOICE: 'Supplier invoice', MAINTENANCE: 'Maintenance bill', RECURRING: 'Recurring payment', OPENING: 'Owed from before', ASSET: 'Equipment', RETURN: 'Goods returned' };
const payStage = (s) => `<span class="badge ${PAY_STAGE[s]?.[1] || ''}">${PAY_STAGE[s]?.[0] || esc(s)}</span>`;
async function Payables(main) {
  const p = await GET('/api/finance/payables');
  const tile = (k, hot) => `<a class="card tile money-t ${hot && p.buckets[k].count ? 'hot' : ''}" href="#/payables" data-jump="${k}"><div class="v">${sar(p.buckets[k].amount_h)}</div><div class="l"><span>${PAY_BUCKET[k]}</span> · <span data-noi18n>${p.buckets[k].count}</span></div></a>`;
  const section = (k) => { const rows = p.rows.filter((r) => r.bucket === k); if (!rows.length) return '';
    return `<div class="card" id="pb-${k}"><div class="card-h"><h2>${PAY_BUCKET[k]}</h2><span class="${k === 'OVERDUE' ? 'neg' : 'muted'}"><b>SAR ${sar(p.buckets[k].amount_h)}</b></span></div>
      <div class="tbl-wrap"><table class="t"><thead><tr><th>Due</th><th>Supplier</th><th>What</th><th>Reference</th><th>Stage</th><th class="num">Amount SAR</th></tr></thead><tbody>
      ${rows.map((r) => `<tr class="click" data-href="#/${r.href}"><td class="${k === 'OVERDUE' ? 'neg' : ''}">${r.due_date ? fmtDate(r.due_date) : '—'}</td><td><b>${esc(r.supplier_name)}</b></td><td>${PAY_KIND[r.kind]}${r.title ? `<div class="muted">${esc(r.title)}</div>` : ''}</td>
        <td data-noi18n>${esc(r.ref)}</td><td>${payStage(r.stage)}</td><td class="num">${r.amount_h == null ? `<span class="muted">${r.kind === 'RECURRING' ? 'Amount not known yet' : 'Not priced'}</span>` : `<b>${sar(r.amount_h)}</b>`}</td></tr>`).join('')}
      </tbody></table></div></div>`; };
  main.innerHTML = head('Payables Calendar', `Everything owed to suppliers and contractors, by due date · today ${fmtDate(p.today)}`, exportBtns()) + `<div class="stack">
    <div class="tiles">${tile('OVERDUE', true)}${tile('THIS_WEEK')}${tile('NEXT_WEEK')}${tile('LATER')}${tile('NO_DATE')}
      <div class="card tile money-t"><div class="v">${sar(p.total_h)}</div><div class="l">Total owed (SAR)</div></div></div>
    ${p.no_terms ? `<div class="note warn no-print"><b><span data-noi18n>${p.no_terms}</span> supplier(s) have no payment terms</b>, so their invoices have no due date. <a href="#/settings">Add the number of days</a></div>` : ''}
    ${p.unpriced ? `<div class="note warn no-print"><b><span data-noi18n>${p.unpriced}</span> delivery(ies) have no prices yet</b> and are not counted in the totals.</div>` : ''}
    ${p.amount_unknown ? `<div class="note warn no-print"><b><span data-noi18n>${p.amount_unknown}</span> recurring bill(s) have no amount yet</b> — the invoice is not recorded and there is no estimate — so they are not counted in the totals.</div>` : ''}
    ${p.rows.length ? Object.keys(PAY_BUCKET).map(section).join('') : '<div class="card"><div class="empty">Nothing is owed right now.</div></div>'}
    ${p.by_supplier.length ? `<div class="card"><div class="card-h"><h2>By supplier</h2></div><div class="tbl-wrap"><table class="t"><thead><tr><th>Supplier</th><th class="num">Open items</th><th>Next due</th><th class="num">Overdue SAR</th><th class="num">Total SAR</th></tr></thead><tbody>
      ${p.by_supplier.map((s) => `<tr><td><b>${esc(s.supplier_name)}</b></td><td class="num">${s.count}</td><td>${s.next_due ? fmtDate(s.next_due) : '—'}</td><td class="num ${s.overdue_h ? 'neg' : ''}">${s.overdue_h ? sar(s.overdue_h) : '—'}</td><td class="num"><b>${sar(s.amount_h)}</b></td></tr>`).join('')}
      </tbody></table></div></div>` : ''}
    <div class="muted">Invoices not yet in a payment request are shown with ${p.vat_rate_bp / 100}% VAT added as an estimate. Due date = delivery date + the supplier’s payment terms.${p.recurring_h ? ' <span>Recurring payments are shown when they are overdue or fall due in the next 30 days.</span>' : ''}</div></div>`;
  clickRows(main);
  $$('[data-jump]', main).forEach((a) => { a.onclick = (e) => { e.preventDefault(); $('#pb-' + a.dataset.jump, main)?.scrollIntoView({ behavior: 'smooth' }); }; });
  wireExport(main, `payables-${p.today}`, () => [{ name: 'Payables', header: ['Due', 'When', 'Supplier', 'What', 'Reference', 'Stage', 'Amount SAR'],
    rows: p.rows.map((r) => [r.due_date || '', PAY_BUCKET[r.bucket], r.supplier_name, PAY_KIND[r.kind] + (r.title ? ` — ${r.title}` : ''), r.ref, PAY_STAGE[r.stage]?.[0] || r.stage, r.amount_h == null && r.kind === 'RECURRING' ? 'Amount not known yet' : sarNum(r.amount_h)]), footer: [['Total', '', '', '', '', '', sarNum(p.total_h)]] }]);
}

// ───────────────────────── budgets ─────────────────────────
async function Budgets(main, _p, query) {
  const b = await GET('/api/finance/budgets?' + qs({ month: query.month || '' }));
  const bar = (a) => { if (a.used_pct == null) return ''; const w = Math.min(a.used_pct, 100); return `<div class="bbar ${a.over ? 'over' : a.used_pct >= 85 ? 'near' : ''}"><i style="width:${w}%"></i></div>`; };
  main.innerHTML = head('Budgets', `${monthName(b.month)} · spending against the monthly budget, before VAT`, exportBtns()) + `<div class="stack">
    ${filterForm('bf', `<label class="f">Month<input class="input" type="month" name="month" value="${b.month}"></label>`)}
    ${b.areas.some((a) => a.over) ? `<div class="note bad"><b>Over budget:</b> ${b.areas.filter((a) => a.over).map((a) => `<span>${a.label}</span>`).join(', ')}</div>` : ''}
    <form class="card" id="bform"><div class="tbl-wrap"><table class="t"><thead><tr><th>Area</th><th class="num">Budget SAR</th><th class="num">Spent</th>${b.current ? '<th class="num">On order</th>' : ''}<th class="num">Left</th><th style="min-width:140px">Used</th></tr></thead><tbody>
      ${b.areas.map((a) => `<tr class="${a.over ? 'row-bad' : ''}"><td><b>${a.label}</b>${a.carried_from ? `<div class="muted">Same as ${monthName(a.carried_from)}</div>` : ''}${a.unpriced ? `<div class="muted"><span data-noi18n>${a.unpriced}</span> delivery line(s) without a price are not counted</div>` : ''}</td>
        <td class="num">${b.can_edit ? `<input class="input num bud no-print" data-area="${a.area}" inputmode="decimal" value="${sarIn(a.budget_h)}" placeholder="No budget" style="max-width:140px"><span class="print-only">${sar(a.budget_h)}</span>` : (a.budget_h == null ? '<span class="muted">No budget</span>' : sar(a.budget_h))}</td>
        <td class="num">${sar(a.spent_h)}</td>${b.current ? `<td class="num">${a.on_order_h ? sar(a.on_order_h) : '—'}</td>` : ''}
        <td class="num ${a.remaining_h != null && a.remaining_h < 0 ? 'neg' : ''}"><b>${a.remaining_h == null ? '—' : sar(a.remaining_h)}</b></td>
        <td>${bar(a)}${a.used_pct == null ? '<span class="muted">—</span>' : `<span class="${a.over ? 'neg' : 'muted'}" data-noi18n>${a.used_pct}%</span>`}</td></tr>`).join('')}
      </tbody><tfoot><tr><td>Total</td><td class="num">${sar(b.totals.budget_h)}</td><td class="num">${sar(b.totals.spent_h)}</td>${b.current ? `<td class="num">${sar(b.totals.on_order_h)}</td>` : ''}<td></td><td></td></tr></tfoot></table></div>
      ${b.can_edit ? '<div class="card-b row no-print"><div class="grow muted">A budget stays the same in later months until you change it. Leave empty for no budget.</div><button class="btn primary" id="bsave">Save budgets</button></div>' : ''}</form>
    <div class="muted">Spent = priced deliveries received in the month, and maintenance jobs finished in it. On order = what approved purchase orders still have to deliver.${b.can_edit ? '' : ' <span>Budgets are set by the CFO.</span>'}</div></div>`;
  onFilter(main, 'bf', '#/budgets');
  $('#bform', main).onsubmit = async (e) => {
    e.preventDefault(); if (!b.can_edit) return;
    await busy($('#bsave', main), async () => { await api('PUT', '/api/finance/budgets', { month: b.month, lines: $$('.bud', main).map((i) => ({ area: i.dataset.area, amount: i.value.trim() })) }); toast('Budgets saved'); router(); });
  };
  wireExport(main, `budget-${b.month}`, () => [{ name: 'Budget', title: `Budget ${monthName(b.month)}`, header: ['Area', 'Budget', 'Spent', 'On order', 'Left', 'Used %'],
    rows: b.areas.map((a) => [a.label, sarNum(a.budget_h), sarNum(a.spent_h), sarNum(a.on_order_h), sarNum(a.remaining_h), a.used_pct ?? '']) }]);
}

// ───────────────────────── supplier statement check ─────────────────────────
const ST_RESULT = { MATCH: ['Agrees', 'b-RECEIVED'], MATCH_AMOUNT: ['Agrees by amount', 'b-SUBMITTED'], AMOUNT_DIFFERS: ['Amount differs', 'b-REJECTED'], NOT_IN_OUR_RECORDS: ['Not in our records', 'b-REJECTED'], DUPLICATE: ['Listed twice', 'b-REJECTED'], NOT_PRICED: ['We have no price yet', 'b-SUBMITTED'],
  NOT_ON_STATEMENT: ['Not on the statement', 'b-SUBMITTED'], NO_INVOICE_NUMBER: ['We have no invoice number', 'b-DRAFT'] };
const stBadge = (r) => `<span class="badge ${ST_RESULT[r]?.[1] || ''}">${ST_RESULT[r]?.[0] || esc(r)}</span>`;
// A date at the start or the end of what stands before the amount (2026-12-05, 05/12/2026 or 5-12-2026: day first).
function stDate(s) {
  const f = s.match(/^(\d{4}-\d{1,2}-\d{1,2}|\d{1,2}[/-]\d{1,2}[/-]\d{4})(?=$|[\s,;])/) || s.match(/[\s,;](\d{4}-\d{1,2}-\d{1,2}|\d{1,2}[/-]\d{1,2}[/-]\d{4})$/);
  if (!f) return { date: null, rest: s };
  const p = f[1].split(/[/-]/), [y, m, d] = p[0].length === 4 ? p : [p[2], p[1], p[0]], iso = `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
  const at = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(at.getTime()) || at.toISOString().slice(0, 10) !== iso) return { date: null, rest: s };
  return { date: iso, rest: s.replace(f[1], '').replace(/^[\s,;]+|[\s,;]+$/g, '') };
}
// One statement line per row: invoice number (or date, or both), then the amount (comma, tab or spaces between; pasting from Excel works).
function parseStatement(text) {
  const lines = [], bad = [];
  for (const raw of String(text).split(/\r?\n/)) {
    const t = raw.trim(); if (!t) continue;
    const m = t.match(/^(.+?)[\s,;]+((?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{1,2})?)$/);
    if (!m) { bad.push(t); continue; }
    const { date, rest } = stDate(m[1].replace(/[\s,;]+$/, ''));
    lines.push({ invoice_no: rest, ...(date ? { date } : {}), amount: m[2].replace(/,/g, '') });
  }
  return { lines, bad };
}
async function StatementCheck(main) {
  const sups = (await GET('/api/finance/suppliers')).filter((s) => s.active !== 0);
  const t = state.me.today, m0 = prevMonth(monthNow());
  main.innerHTML = head('Supplier Statement Check', 'Compare a statement a supplier sent you with what the system has') + `<div class="stack">
    <form class="card card-b stack no-print" id="stf">
      <div class="filters" style="padding:0;border:0;box-shadow:none"><label class="f">Supplier<select class="input" name="supplier_id" required>${opt('', 'Select supplier ▾', '')}${sups.map((s) => opt(s.id, s.supplier_name, '')).join('')}</select></label>
        <label class="f">From<input class="input" type="date" name="from" value="${m0}-01" required></label><label class="f">To<input class="input" type="date" name="to" value="${monthEndC(m0)}" max="${t}" required></label></div>
      <label class="f">Statement lines — one per row: invoice number or date, amount<textarea class="input" name="text" rows="7" dir="ltr" placeholder="INV-1001, 1150.00&#10;INV-1002, 2300.00&#10;05/12/2026, 480.00" required></textarea></label>
      <label class="row" style="gap:6px;font-weight:600"><input type="checkbox" name="vat" checked> The statement amounts include VAT</label>
      <div class="row"><div class="grow muted">You can paste two columns straight from Excel. Nothing is saved — this only compares.</div><button class="btn primary">Compare</button></div></form>
    <div id="stout"></div></div>`;
  $('#stf', main).onsubmit = async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target); const { lines, bad } = parseStatement(fd.get('text'));
    if (bad.length) { toast(`Could not read this line: ${bad[0]}`, true); return; }
    if (!lines.length) { toast('Enter at least one line from the statement', true); return; }
    await busy($('button', e.target), async () => {
      const r = await api('POST', '/api/finance/statement-check', { supplier_id: fd.get('supplier_id'), from: fd.get('from'), to: fd.get('to'), includes_vat: !!fd.get('vat'), lines });
      const c = r.counts; const problems = c.differs + c.not_ours + c.duplicate + c.not_priced + c.missing;
      const link = (x) => (x.href && !x.href.startsWith('maintenance') ? `<a href="#/${x.href}" data-noi18n>${esc(x.ref)}</a>` : `<span data-noi18n>${esc(x.ref || '')}</span>`);
      const pay = (x) => (x.paid ? `<span class="badge b-RECEIVED">Paid</span>` : x.request_number ? `<span class="muted" data-noi18n>${esc(x.request_number)}</span>` : '<span class="muted">Not paid</span>');
      $('#stout', main).innerHTML = `<div class="stack">
        <div class="row no-print" style="justify-content:flex-end">${exportBtns()}</div>
        <div class="note ${r.clean ? 'ok' : 'bad'}"><b>${r.clean ? 'The statement agrees with our records.' : `<span data-noi18n>${problems}</span> line(s) need a look`}</b> · <span data-noi18n>${esc(r.supplier.supplier_name)}</span> · ${fmtDate(r.from)} – ${fmtDate(r.to)}</div>
        <div class="tiles"><div class="card tile money-t"><div class="v">${sar(r.totals.statement_h)}</div><div class="l">Statement total (SAR)</div></div>
          <div class="card tile money-t"><div class="v">${sar(r.totals.ours_h)}</div><div class="l">Our records (SAR)</div></div>
          <div class="card tile money-t ${r.totals.statement_h !== r.totals.ours_h ? 'hot' : ''}"><div class="v">${sar(r.totals.statement_h - r.totals.ours_h)}</div><div class="l">Difference (SAR)</div></div>
          <div class="card tile money-t"><div class="v">${sar(r.totals.unpaid_h)}</div><div class="l">We still owe, by our records (SAR)</div></div></div>
        <div class="card"><div class="card-h"><h2>Statement lines</h2></div><div class="tbl-wrap"><table class="t"><thead><tr><th>Invoice</th><th>Result</th><th>Our record</th><th class="num">Statement</th><th class="num">Ours</th><th class="num">Difference</th><th>Payment</th></tr></thead><tbody>
          ${r.lines.map((l) => `<tr class="${l.result === 'MATCH' || l.result === 'MATCH_AMOUNT' ? '' : 'row-bad'}"><td data-noi18n><b>${esc(l.invoice_no || (l.statement_date ? fmtDate(l.statement_date) : ''))}</b></td><td>${stBadge(l.result)}</td><td>${l.href ? `${link(l)} <span class="muted">${fmtDate(l.date)}</span>` : '—'}</td>
            <td class="num">${sar(l.statement_h)}</td><td class="num">${sar(l.ours_h)}</td><td class="num ${l.diff_h ? 'neg' : ''}">${l.diff_h ? sar(l.diff_h) : '—'}</td><td>${l.href ? pay(l) : ''}</td></tr>`).join('')}</tbody></table></div></div>
        ${r.missing.length ? `<div class="card"><div class="card-h"><h2>In our records, not on the statement</h2></div><div class="tbl-wrap"><table class="t"><thead><tr><th>Date</th><th>Our record</th><th>Invoice</th><th>Result</th><th class="num">Amount SAR</th><th>Payment</th></tr></thead><tbody>
          ${r.missing.map((x) => `<tr><td>${fmtDate(x.date)}</td><td>${link(x)}</td><td data-noi18n>${esc(x.invoice_no || '—')}</td><td>${stBadge(x.result)}</td><td class="num">${sar(x.amount_h)}</td><td>${pay(x)}</td></tr>`).join('')}</tbody></table></div></div>` : ''}
        ${r.payments.length ? `<div class="card"><div class="card-h"><h2>Payments we made in these dates</h2><span class="muted">SAR ${sar(r.totals.paid_h)}</span></div><div class="tbl-wrap"><table class="t"><thead><tr><th>Paid on</th><th>Request</th><th>Bank reference</th><th class="num">Amount SAR</th></tr></thead><tbody>
          ${r.payments.map((x) => `<tr><td>${fmtDate(x.paid_date)}</td><td data-noi18n>${esc(x.number)}</td><td data-noi18n>${esc(x.payment_ref || '')}</td><td class="num">${sar(x.total_h)}</td></tr>`).join('')}</tbody></table></div></div>` : ''}
        <div class="muted">${r.includes_vat ? `Our amounts are shown with ${r.vat_rate_bp / 100}% VAT added to compare like with like.` : 'Amounts are compared before VAT.'} Differences of up to SAR 0.10 count as agreeing. <span>A line without an invoice number is matched by its amount, to one of our records within 3 days of its date.</span></div></div>`;
      wireExport($('#stout', main), `statement-check-${r.supplier.supplier_name}-${r.to}`, () => [{ name: 'Statement check', title: `${r.supplier.supplier_name} — ${r.from} to ${r.to}`, header: ['Invoice', 'Result', 'Our record', 'Date', 'Statement', 'Ours', 'Difference'],
        rows: [...r.lines.map((l) => [l.invoice_no || l.statement_date || '', ST_RESULT[l.result][0], l.ref || '', l.date || '', sarNum(l.statement_h), sarNum(l.ours_h), sarNum(l.diff_h)]),
          ...r.missing.map((x) => [x.invoice_no || '', ST_RESULT[x.result][0], x.ref, x.date || '', '', sarNum(x.amount_h), ''])] }]);
    });
  };
}


// ───────────────────────── transfer prices and food cost (from the ERP project) ─────────────────────────
// What branches are charged for each item, and what each factory product costs to make against that price.
async function FoodCost(main, _p, query) {
  const d = query.date || state.me.today;
  const [list, fc] = await Promise.all([GET('/api/transfer-prices?date=' + d), GET('/api/food-cost?date=' + d)]);
  const can = isAcc() || isCfo();
  const f = { q: query.q || '', src: query.src || '' };
  const qq = f.q.toLowerCase();
  const rows = list.filter((i) => (!f.src || i.source_code === f.src) && (!qq || `${i.item_code} ${i.item_name} ${i.item_name_ar || ''}`.toLowerCase().includes(qq)));
  const pc = (v) => (v == null ? '—' : `${v}%`);
  main.innerHTML = head('Transfer Prices & Food Cost', 'What branches are charged for each item, and what each factory product costs to make at today\u2019s cost prices', exportBtns()) + `<div class="stack">
    ${filterForm('tpf', `<label class="f">On<input class="input" type="date" name="date" value="${esc(d)}"></label>
      <label class="f">From<select class="input" name="src"><option value="">All</option><option value="WH" ${f.src === 'WH' ? 'selected' : ''}>Warehouse</option><option value="FAC" ${f.src === 'FAC' ? 'selected' : ''}>Factory</option></select></label>
      <label class="f grow">Search<input class="input" name="q" value="${esc(f.q)}" placeholder="Code or name"></label>`)}
    <div class="card"><div class="card-h"><h2>Food cost of factory products</h2>${fc.average_food_cost_pct != null ? `<span class="muted">Average ${pc(fc.average_food_cost_pct)}</span>` : ''}</div>
      ${fc.without_recipe || fc.without_price ? `<div class="card-b"><div class="note warn">${fc.without_recipe ? `${fc.without_recipe} product(s) have no recipe. ` : ''}${fc.without_price ? `${fc.without_price} product(s) have no transfer price.` : ''}</div></div>` : ''}
      <div class="tbl-wrap"><table class="t"><thead><tr><th>Code</th><th>Product</th><th>Recipe</th><th class="num">Recipe cost</th><th class="num">Transfer price</th><th class="num">Food cost</th></tr></thead><tbody>
      ${fc.rows.filter((r) => r.lines.length || r.price_h != null).map((r) => `<tr><td class="code">${esc(r.item_code)}</td><td>${itemCell(r)}</td>
        <td>${r.lines.map((l) => `<div>${l.quantity} × ${iName(l)} <span class="muted">${l.cost_h == null ? 'no cost price' : sar(l.cost_h)}</span></div>`).join('') || '<span class="muted">No recipe</span>'}</td>
        <td class="num">${r.recipe_cost_h == null ? '—' : `<b>${sar(r.recipe_cost_h)}</b>`}</td><td class="num">${sar(r.price_h)}</td>
        <td class="num ${r.food_cost_pct > 35 ? 'neg' : ''}"><b>${pc(r.food_cost_pct)}</b></td></tr>`).join('') || '<tr><td colspan="6" class="empty">No factory product has a recipe or a transfer price yet.</td></tr>'}</tbody></table></div>
      <div class="card-b muted">Food cost = recipe cost ÷ transfer price. Recipe cost uses each ingredient\u2019s cost price on the day chosen above.</div></div>
    ${can ? `<div class="card card-b filters"><label class="f">New prices start on<input class="input" type="date" id="tpeff" value="${state.me.today}"></label>
      <label class="f grow">Note (optional)<input class="input" id="tpnote" placeholder="e.g. Price list January 2027"></label></div>` : ''}
    <div class="card"><div class="card-h"><h2>Transfer prices</h2></div><div class="tbl-wrap"><table class="t">
      <thead><tr><th>Code</th><th>Item</th><th>From</th><th class="num">Cost price</th><th class="num">Transfer price</th><th>Since</th><th class="num">Margin</th>${can ? '<th class="num">New price</th>' : ''}<th></th></tr></thead>
      <tbody>${rows.map((i) => `<tr data-id="${i.id}"><td class="code">${esc(i.item_code)}</td><td>${itemCell(i)}</td><td>${srcTag(i.source_code, i.source_name)}</td>
        <td class="num">${sar(i.unit_cost_h)}</td><td class="num">${i.price_h == null ? '<span class="muted">not set</span>' : `<b>${sar(i.price_h)}</b>`}${i.next_price_h != null ? `<div class="muted">→ ${sar(i.next_price_h)} from ${fmtDate(i.next_price_from)}</div>` : ''}</td>
        <td class="muted">${fmtDate(i.price_from)}</td><td class="num ${i.margin_pct != null && i.margin_pct < 0 ? 'neg' : ''}">${pc(i.margin_pct)}</td>
        ${can ? '<td class="num"><input class="money" inputmode="decimal" placeholder="0.00"></td>' : ''}<td><button class="btn sm ghost tphist">History</button></td></tr>`).join('') || `<tr><td colspan="${can ? 9 : 8}" class="empty">No items match.</td></tr>`}</tbody></table></div></div>
    ${can ? '<div class="actionbar"><div class="grow" id="tpsum"></div><button class="btn primary lg" id="tpsave" disabled>Save new prices</button></div>' : ''}</div>`;
  onFilter(main, 'tpf', '#/food-cost');
  const read = () => {
    const lines = []; let badN = 0;
    for (const inp of $$('input.money', main)) {
      const v = parseSar(inp.value);
      inp.classList.toggle('err', Number.isNaN(v));
      if (Number.isNaN(v)) badN++; else if (v !== null) lines.push({ item_id: Number(inp.closest('tr').dataset.id), price: inp.value.trim() });
    }
    if (can) { $('#tpsum', main).innerHTML = badN ? '<span class="note bad">Use numbers like 12.50</span>' : `<b>${lines.length}</b> new price(s)`; $('#tpsave', main).disabled = !!badN || !lines.length; }
    return lines;
  };
  main.addEventListener('input', (e) => { if (e.target.matches('input.money')) { state.dirty = true; read(); } });
  main.addEventListener('click', async (e) => {
    if (!e.target.matches('.tphist')) return;
    const it = list.find((i) => i.id === Number(e.target.closest('tr').dataset.id));
    const h = await GET('/api/transfer-prices/' + it.id);
    modal({ title: `${it.item_code} · ${it.item_name}`, ok: 'Close', cancel: null,
      body: h.length ? `<table class="t compact"><thead><tr><th>From</th><th class="num">Price</th><th>Note</th><th>By</th></tr></thead><tbody>${h.map((c) => `<tr><td>${fmtDate(c.effective_from)}</td><td class="num"><b>${sar(c.price_h)}</b></td><td>${esc(c.note || '')}</td><td class="muted">${esc(c.created_by_name)}<div>${fmtTime(c.created_at)}</div></td></tr>`).join('')}</tbody></table>` : '<div class="empty">No transfer price set yet.</div>' });
  });
  if (can) $('#tpsave', main).onclick = async (e) => {
    const lines = read(), eff = $('#tpeff', main).value;
    if (!(await modal({ title: `Save ${lines.length} new transfer price(s)?`, body: `They apply from <b>${fmtDate(eff)}</b>. Earlier figures keep their old price.`, ok: 'Save prices' }))) return;
    await busy(e.target, async () => { const r = await api('POST', '/api/transfer-prices', { effective_from: eff, note: $('#tpnote', main).value, lines }); state.dirty = false; toast(r.saved ? `${r.saved} price(s) saved` : 'Nothing changed'); router(); });
  };
  wireExport(main, `transfer-prices-${d}`, () => [
    { name: 'Transfer prices', title: `Transfer prices on ${d} (SAR)`, header: ['Code', 'Item', 'Source', 'Cost price', 'Transfer price', 'Since', 'Margin %'],
      rows: rows.map((i) => [i.item_code, i.item_name, i.source_name, sarNum(i.unit_cost_h), sarNum(i.price_h), i.price_from || '', i.margin_pct ?? '']) },
    { name: 'Food cost', title: `Food cost of factory products on ${d}`, header: ['Code', 'Product', 'Recipe cost', 'Transfer price', 'Food cost %'],
      rows: fc.rows.map((r) => [r.item_code, r.item_name, sarNum(r.recipe_cost_h), sarNum(r.price_h), r.food_cost_pct ?? '']) }]);
}

// ───────────────────────── supplier accounts ─────────────────────────
// One page per supplier for accounts: what the books say we owe, invoices not paid yet, payment requests and payments,
// recurring bills and a statement with a running balance. Read only — each change is made on its own screen.
async function SupplierAccounts(main, _p, query) {
  const show = query.show === 'ALL' ? 'ALL' : '';
  const r = await GET('/api/supplier-accounts?' + qs({ search: query.search || '', show }));
  const t = r.totals;
  main.innerHTML = head('Supplier Accounts', 'Each supplier’s account: what we owe, invoices not paid yet, payments and a statement', exportBtns(false)) + `<div class="stack">
    <div class="tiles">
      <div class="card tile money-t"><div class="v">${sar(t.owed_h)}</div><div class="l">We owe suppliers (SAR)</div></div>
      <div class="card tile money-t"><div class="v">${sar(t.to_check_h)}</div><div class="l">Invoices to check (SAR)</div></div>
      <div class="card tile money-t"><div class="v">${sar(t.ready_h)}</div><div class="l">Checked, not in a request (SAR)</div></div>
      <div class="card tile money-t"><div class="v">${sar(t.waiting_h)}</div><div class="l">In requests not paid yet (SAR)</div></div>
      <div class="card tile money-t"><div class="v">${sar(t.paid_year_h)}</div><div class="l">Paid this year (SAR)</div></div></div>
    ${filterForm('saf', `<label class="f">Search<input class="input" name="search" value="${esc(query.search || '')}" maxlength="80" placeholder="Supplier name"></label>
      <label class="f">Show<select class="input" name="show">${opt('', 'Suppliers with activity', show)}${opt('ALL', 'All suppliers', show)}</select></label>`)}
    <div class="card">${r.rows.length ? `<div class="tbl-wrap"><table class="t"><thead><tr><th>Supplier</th><th class="num">Score</th><th class="num">We owe (SAR)</th><th class="num">To check (SAR)</th><th class="num">Checked, not in a request (SAR)</th><th class="num">In requests (SAR)</th><th class="num">Paid this year (SAR)</th><th>Last paid</th><th>Last delivery</th></tr></thead><tbody>
      ${r.rows.map((s) => `<tr class="click ${s.active ? '' : 'muted'}" data-href="#/supplier-accounts/${s.id}"><td><b data-noi18n>${esc(s.supplier_name)}</b>${s.active ? '' : ' <span class="badge b-DRAFT">Inactive</span>'}${s.has_iban ? '' : '<div class="muted">No IBAN saved</div>'}</td>
        <td class="num">${supScore(s.score)}</td><td class="num"><b>${sar(s.owed_h)}</b></td><td class="num">${s.to_check_count ? `${sar(s.to_check_h)}<div class="muted"><span data-noi18n>${s.to_check_count}</span> invoice(s)</div>` : ''}</td>
        <td class="num">${s.ready_count ? `${sar(s.ready_h)}<div class="muted"><span data-noi18n>${s.ready_count}</span> invoice(s)</div>` : ''}</td><td class="num">${s.waiting_count ? sar(s.waiting_h) : ''}</td>
        <td class="num">${s.paid_year_h ? sar(s.paid_year_h) : ''}</td><td>${s.last_paid ? fmtDate(s.last_paid) : ''}</td><td>${s.last_delivery ? fmtDate(s.last_delivery) : ''}</td></tr>`).join('')}</tbody></table></div>`
      : '<div class="empty">Nothing to show.</div>'}</div>
    <div class="muted">“We owe” is the supplier’s balance in the books, VAT included. Invoice amounts before a payment request are without VAT, except invoices owed from before the books started. <span>The score is how the supplier delivered over the last ${r.score_days} days; open the supplier and press Supplier score to see what is behind it.</span></div></div>`;
  onFilter(main, 'saf', '#/supplier-accounts');
  clickRows(main);
  wireExport(main, `supplier-accounts-${r.today}`, () => [{ name: 'Supplier accounts', header: ['Supplier', 'Score', 'We owe SAR', 'To check SAR', 'Checked, not in a request SAR', 'In requests SAR', 'Paid this year SAR', 'Last paid', 'Last delivery'],
    rows: r.rows.map((s) => [s.supplier_name, s.score ?? '', sarNum(s.owed_h), sarNum(s.to_check_h), sarNum(s.ready_h), sarNum(s.waiting_h), sarNum(s.paid_year_h), s.last_paid || '', s.last_delivery || '']) }]);
}

async function SupplierAccount(main, { id }, query) {
  const r = await GET(`/api/supplier-accounts/${id}?` + qs({ from: query.from || '', to: query.to || '' }));
  const s = r.supplier, m = r.summary;
  const open = r.invoices.filter((x) => x.state !== 'PAID'), paidInv = r.invoices.filter((x) => x.state === 'PAID');
  const kv = (k, v) => `<div><div class="k">${k}</div><div>${v || '<span class="muted">—</span>'}</div></div>`;
  const invRows = (list) => list.map((x) => `<tr class="click" data-href="#/invoices/${x.id}"><td>${fmtDate(x.received_date)}</td><td class="code" data-noi18n>${esc(x.invoice_no || '—')}</td><td data-noi18n>${esc(x.source_name)}</td>
    <td><span class="badge ${INV_STATE[x.state][1]}">${INV_STATE[x.state][0]}</span>${x.request_number ? `<div class="muted" data-noi18n>${esc(x.request_number)}</div>` : ''}</td><td class="num"><b>${sar(x.total_h)}</b>${x.unpriced ? '<div class="muted">some prices missing</div>' : ''}</td></tr>`).join('');
  main.innerHTML = head(`<span data-noi18n>${esc(s.supplier_name)}</span>`, 'Supplier account', '<a class="btn" href="#/supplier-accounts">All suppliers</a><button class="btn" id="sascore">Supplier score</button>' + exportBtns()) + `<div class="stack">
    <div class="tiles">
      <div class="card tile money-t ${m.owed_h > 0 ? 'hot' : ''}"><div class="v">${sar(m.owed_h)}</div><div class="l">We owe them now (SAR)</div></div>
      <div class="card tile money-t"><div class="v">${sar(m.to_check_h)}</div><div class="l">Invoices to check (SAR)</div></div>
      <div class="card tile money-t"><div class="v">${sar(m.ready_h)}</div><div class="l">Checked, not in a request (SAR)</div></div>
      <div class="card tile money-t ${m.overdue_h ? 'hot' : ''}"><div class="v">${sar(m.waiting_h)}</div><div class="l">In requests not paid yet (SAR)</div></div>
      ${m.bills_due_h ? `<div class="card tile money-t"><div class="v">${sar(m.bills_due_h)}</div><div class="l">Recurring bills still to pay (SAR)</div></div>` : ''}
      <div class="card tile money-t"><div class="v">${sar(m.paid_in_range_h)}</div><div class="l">Paid in these dates (SAR)</div></div></div>
    <div class="card card-b"><div class="form-grid">
      ${kv('Contact', [s.contact_name, s.phone, s.email].filter(Boolean).map((x) => `<span data-noi18n>${esc(x)}</span>`).join(' · '))}
      ${kv('Payment terms', s.payment_terms_days != null ? `${s.payment_terms_days} days` : termsText(s))}
      ${kv('Bank', [s.bank_name, s.iban].filter(Boolean).map((x) => `<span data-noi18n>${esc(x)}</span>`).join(' · '))}
      ${kv('VAT number', s.vat_number ? `<span data-noi18n>${esc(s.vat_number)}</span>` : '')}</div>
      <div class="muted no-print" style="margin-top:8px">Supplier details are changed in <a href="#/settings">Company &amp; Suppliers</a>.</div></div>
    ${filterForm('sacf', `<label class="f">From<input class="input" type="date" name="from" value="${esc(r.from)}"></label><label class="f">To<input class="input" type="date" name="to" value="${esc(r.to)}"></label>`)}
    <div class="card"><div class="card-b" style="padding-bottom:0"><h3 style="margin:0">Invoices not paid yet</h3><div class="muted">Every one, whatever its date. Amounts without VAT.</div></div>
      ${open.length ? `<div class="tbl-wrap"><table class="t"><thead><tr><th>Received</th><th>Invoice no.</th><th>For</th><th>Status</th><th class="num">Amount (SAR)</th></tr></thead><tbody>${invRows(open)}</tbody></table></div>` : '<div class="empty">Nothing waiting.</div>'}</div>
    ${r.opening.length ? `<div class="card"><div class="card-b" style="padding-bottom:0"><h3 style="margin:0">Owed from before the books started</h3><div class="muted">Amounts with VAT.</div></div><div class="tbl-wrap"><table class="t"><thead><tr><th>Invoice date</th><th>Invoice no.</th><th>Due date</th><th>Status</th><th class="num">Amount (SAR)</th></tr></thead><tbody>
      ${r.opening.map((o) => `<tr><td>${fmtDate(o.invoice_date)}</td><td class="code" data-noi18n>${esc(o.invoice_no)}</td><td>${o.due_date ? fmtDate(o.due_date) : '—'}</td><td>${openingBadge(o)}</td><td class="num"><b>${sar(o.amount_h)}</b></td></tr>`).join('')}</tbody></table></div></div>` : ''}
    ${r.assets.length || r.returns.length ? `<div class="card"><div class="card-b" style="padding-bottom:0"><h3 style="margin:0">Equipment on credit, and goods returned</h3><div class="muted">Not in a payment request yet. Equipment includes VAT; returns are before VAT and come off the next request.</div></div><div class="tbl-wrap"><table class="t"><thead><tr><th>Date</th><th>What</th><th>Reference</th><th class="num">Amount (SAR)</th></tr></thead><tbody>
      ${r.assets.map((a) => `<tr class="click" data-href="#/fixed-assets/${a.id}"><td>${fmtDate(a.acquired_date)}</td><td><span>Equipment</span>: <span data-noi18n>${esc(a.name)}</span></td><td class="code" data-noi18n>${esc(a.invoice_no || a.code)}</td><td class="num"><b>${sar(a.amount_h)}</b></td></tr>`).join('')}
      ${r.returns.map((x) => `<tr><td>${fmtDate(x.adj_date)}</td><td><span>Goods returned</span>: ${itemCell(x)} × <span data-noi18n>${x.quantity}</span></td><td class="code" data-noi18n>${esc(x.item_code)}</td><td class="num neg">${x.amount_h === null ? '<span>Not priced</span>' : `<b>−${sar(x.amount_h)}</b>`}</td></tr>`).join('')}</tbody></table></div></div>` : ''}
    <div class="card"><div class="card-b" style="padding-bottom:0"><h3 style="margin:0">Payment requests</h3><div class="muted">Waiting or approved, and those paid in these dates.</div></div>
      ${r.requests.length ? `<div class="tbl-wrap"><table class="t"><thead><tr><th>Request</th><th>Status</th><th>Due</th><th class="num">Total with VAT (SAR)</th><th>Paid on</th><th>Reference</th><th>Bank line</th></tr></thead><tbody>
        ${r.requests.map((p) => `<tr class="click" data-href="#/requests/${p.id}"><td class="code" data-noi18n>${esc(p.number)}</td><td>${prBadge(p.status)}</td><td>${p.due_date ? fmtDate(p.due_date) : ''}${p.due_date && p.due_date < r.today && ['SUBMITTED', 'APPROVED'].includes(p.status) ? '<div class="neg">overdue</div>' : ''}</td>
          <td class="num"><b>${sar(p.total_h)}</b></td><td>${p.paid_date ? fmtDate(p.paid_date) : ''}</td><td data-noi18n>${esc(p.payment_ref || '')}</td>
          <td>${p.bank_line_id ? `<a class="code" href="#/bank/lines/${p.bank_line_id}" data-noi18n>${esc(p.bank_line_code)}</a>` : p.status === 'PAID' ? '<span class="muted">not matched yet</span>' : ''}</td></tr>`).join('')}</tbody></table></div>` : '<div class="empty">Nothing to show.</div>'}</div>
    ${r.bills.length ? `<div class="card"><div class="card-b" style="padding-bottom:0"><h3 style="margin:0">Recurring bills</h3></div><div class="tbl-wrap"><table class="t"><thead><tr><th>Due payment</th><th>What</th><th>Due</th><th>Status</th><th class="num">Amount (SAR)</th><th class="num">Still to pay (SAR)</th></tr></thead><tbody>
      ${r.bills.map((b) => `<tr class="click" data-href="#/due-payments/${b.id}"><td class="code" data-noi18n>${esc(b.code)}</td><td><span data-noi18n>${esc(b.name)} · ${esc(b.period_key)}</span>${b.invoice_no ? `<div class="muted" data-noi18n>${esc(b.invoice_no)}</div>` : ''}</td><td>${fmtDate(b.due_date)}</td>
        <td><span class="badge ${RC_STATUS[b.status]?.[1] || ''}">${RC_STATUS[b.status]?.[0] || esc(b.status)}</span></td><td class="num">${sar(b.amount_h)}${b.estimated ? '<div class="muted">estimate</div>' : ''}</td><td class="num"><b>${sar(b.outstanding_h)}</b></td></tr>`).join('')}</tbody></table></div></div>` : ''}
    <div class="card"><div class="card-b" style="padding-bottom:0"><h3 style="margin:0">Statement</h3><div class="muted">From the books, VAT included. A positive balance is owed by us to the supplier.</div></div>
      <div class="tbl-wrap"><table class="t"><thead><tr><th>Date</th><th>Reference</th><th>What</th><th class="num">Charged (SAR)</th><th class="num">Paid (SAR)</th><th class="num">Balance (SAR)</th></tr></thead><tbody>
        <tr class="sub"><td></td><td></td><td>Balance at the start</td><td></td><td></td><td class="num"><b>${sar(r.statement.opening_h)}</b></td></tr>
        ${r.statement.rows.map((x) => `<tr class="click" data-href="#/gl-entry/${x.entry_id}"><td class="nowrap">${fmtDate(x.d)}</td><td class="code" data-noi18n>${esc(x.ref || '')}</td><td data-noi18n>${esc(x.memo || '')}</td>
          <td class="num">${x.charged_h ? sar(x.charged_h) : ''}</td><td class="num">${x.paid_h ? sar(x.paid_h) : ''}</td><td class="num">${sar(x.balance_h)}</td></tr>`).join('')}
        <tr class="total"><td></td><td></td><td><b>Balance at the end</b></td><td></td><td></td><td class="num"><b>${sar(r.statement.closing_h)}</b></td></tr></tbody></table></div></div>
    ${paidInv.length ? `<div class="card"><div class="card-b" style="padding-bottom:0"><h3 style="margin:0">Invoices paid</h3><div class="muted">Received in these dates.</div></div><div class="tbl-wrap"><table class="t"><thead><tr><th>Received</th><th>Invoice no.</th><th>For</th><th>Status</th><th class="num">Amount (SAR)</th></tr></thead><tbody>${invRows(paidInv)}</tbody></table></div></div>` : ''}</div>`;
  addHistory(main, 'supplier', s.id);
  onFilter(main, 'sacf', `#/supplier-accounts/${s.id}`);
  $('#sascore', main).onclick = () => supplierScoreDialog(s.id);
  clickRows(main);
  wireExport(main, `supplier-${s.supplier_name}-${r.to}`, () => [
    { name: 'Statement', header: ['Date', 'Reference', 'What', 'Charged SAR', 'Paid SAR', 'Balance SAR'], rows: [['', '', 'Balance at the start', '', '', sarNum(r.statement.opening_h)],
      ...r.statement.rows.map((x) => [x.d, x.ref || '', x.memo || '', x.charged_h ? sarNum(x.charged_h) : '', x.paid_h ? sarNum(x.paid_h) : '', sarNum(x.balance_h)]), ['', '', 'Balance at the end', '', '', sarNum(r.statement.closing_h)]] },
    { name: 'Invoices', header: ['Received', 'Invoice no.', 'For', 'Status', 'Request', 'Amount SAR'], rows: r.invoices.map((x) => [x.received_date, x.invoice_no || '', x.source_name, INV_STATE[x.state][0], x.request_number || '', sarNum(x.total_h)]) },
    ...(r.opening.length ? [{ name: 'Owed from before', header: ['Invoice date', 'Invoice no.', 'Due date', 'Status', 'Request', 'Amount with VAT SAR'], rows: r.opening.map((o) => [o.invoice_date, o.invoice_no, o.due_date || '', openingState(o)[0], o.request_number || '', sarNum(o.amount_h)]) }] : []),
    { name: 'Payment requests', header: ['Request', 'Status', 'Due', 'Total SAR', 'Paid on', 'Reference', 'Bank line'], rows: r.requests.map((p) => [p.number, PR_STATE[p.status]?.[0] || p.status, p.due_date || '', sarNum(p.total_h), p.paid_date || '', p.payment_ref || '', p.bank_line_code || '']) },
  ]);
}
