'use strict';
/* SpicyMeal ERP — till sales and till closings from LazyWait (the restaurant tills). For the CFO, the administrator and the accountants (who read; files, setup and keys are the CFO's and the administrator's).
   Four tabs: sales by branch and day, till closings, bringing in a file, and the setup (branches, payment types, booking).
   The server books the sales into the books once the CFO switches that on; this screen only brings data in and shows it.
   Helpers (amt, accLabel…) are in ledger.js. */

const LW_TABS = [['report', 'Branch report'], ['items', 'Menu items'], ['sales', 'Sales by day'], ['closings', 'Till closings'], ['cashiers', 'Cashiers'], ['cards', 'Card machines'], ['app', 'App payments'], ['import', 'Bring in a file'], ['setup', 'Setup']];
const lwBranch = (r) => `<span data-noi18n>${esc(r.branch_name || r.lw_name || r.name_en || r.lw_branch || '')}</span>${r.matched === false || (r.branch_id === null && r.lw_id) ? ' <span class="badge b-REJECTED">Not matched</span>' : ''}`;
const lwPeriod = (q, o, tab) => `<form class="card card-b no-print" id="lw-f"><div class="form-grid">
    <label class="f">From<input class="input" type="date" name="from" value="${esc(o.from)}" required></label><label class="f">To<input class="input" type="date" name="to" value="${esc(o.to)}" required></label>
    <label class="f">Branch<select class="input" name="branch"><option value="">All branches</option>${(o.all_branches || []).filter((b) => !b.ignored).map((b) => opt(b.lw_id, b.branch_name || b.name_en || b.lw_id, q.branch)).join('')}</select></label>
    ${tab === 'closings' ? `<label class="f">Show<select class="input" name="short">${opt('', 'All closings', q.short)}${opt('1', 'Only cash shortages', q.short)}</select></label>
      <label class="f">Review<select class="input" name="review">${opt('', 'All', q.review)}${opt('todo', 'Not reviewed yet', q.review)}${opt('HR', 'Sent to HR', q.review)}${opt('OK', 'Reviewed, fine', q.review)}</select></label>
      ${q.cashier ? `<input type="hidden" name="cashier" value="${esc(q.cashier)}">` : ''}` : ''}
  </div><div class="row"><div class="grow"></div><button class="btn primary">Show</button></div></form>`;

async function TillSales(main, _p, q) {
  // the accountants read everything; bringing in a file and the setup are the CFO's and the administrator's
  const acc = state.me?.role === 'ACCOUNTANT';
  const mine = acc ? LW_TABS.filter(([k]) => k !== 'import' && k !== 'setup') : LW_TABS;
  const tab = mine.some(([k]) => k === q.tab) ? q.tab : mine[0][0];
  const tabs = `<div class="seg no-print">${mine.map(([k, l]) => `<a class="${tab === k ? 'on' : ''}" href="#/lazywait?${qs({ tab: k, from: q.from || '', to: q.to || '', branch: q.branch || '' })}">${l}</a>`).join('')}</div>`;
  const top = (sub) => head('Till Sales (LazyWait)', sub, '');
  if (tab === 'closings') return lwClosings(main, q, top('Each shift closed at a till: what the system expected, what the cashier counted, and the difference. Review each one: fine, or send it to HR.') + tabs);
  if (tab === 'cashiers') return lwCashiers(main, q, top('Each cashier’s till closings: how often and by how much the cash was short or over') + tabs);
  if (tab === 'cards') return CardMachines(main, q, top('What the bank settled on each branch’s card machines, against the card sales the cashiers entered at closing') + tabs);   // cardmachines.js
  if (tab === 'app') return AppPayments(main, q, top('What customers paid online in the LazyWait app, what Moyasar kept as fees, and what it transferred to us') + tabs);   // apppayments.js
  if (tab === 'import') return lwImport(main, top('Bring in sales and till closings from a LazyWait file. Nothing is saved until you confirm.') + tabs);
  if (tab === 'setup') return lwSetup(main, top('Which branch is which, where each payment type goes, and whether the sales are booked') + tabs);
  if (tab === 'items') return lwItems(main, q, top('What sells: each menu item’s units and sales, its share, and the change against the period before') + tabs);
  if (tab === 'report') return lwReport(main, q, top('Each branch’s sales for the days you choose: how they were paid, where the orders came from, and how much was delivery') + tabs);
  const o = await GET('/api/lazywait?' + qs({ from: q.from || '', to: q.to || '', branch: q.branch || '' }));
  const bookNote = o.settings.book ? `<div class="note"><span>Booked into the books from</span> <span data-noi18n>${fmtDate(o.settings.book_from)}</span>.</div>`
    : `<div class="note warn"><span>These sales are not in the books yet.</span> ${o.can.settings ? '<span>Switch booking on under Setup when the branches and payment types are right.</span>' : '<span>The CFO switches booking on.</span>'}</div>`;
  const warn = o.warnings.map((w) => `<div class="note warn"><span>${esc(w.text)}</span>${w.names ? `: <span data-noi18n>${esc(w.names.join(', '))}</span>${o.can.branches ? ' · <a href="#/lazywait?tab=setup">Match them</a>' : ''}` : ''}</div>`).join('');
  const last = o.last_import ? `<div class="muted"><span>Last brought in</span>: <span data-noi18n>${fmtDate(String(o.last_import.imported_at).slice(0, 10))} · ${fmtDate(o.last_import.date_from)} – ${fmtDate(o.last_import.date_to)}</span>${o.last_import.source === 'PUSH' ? ' · <span>automatic</span>' : ''}</div>` : '<div class="empty">Nothing brought in from LazyWait yet. Use “Bring in a file”.</div>';
  {
    const t = o.totals;
    main.innerHTML = top('Each branch’s sales by business day (04:00 to 04:00), as LazyWait recorded them') + tabs + `<div class="stack">${lwPeriod(q, o, tab)}${bookNote}${warn}${last}
      <div class="tiles"><div class="card tile money-t"><div class="v">${sar(t.net_h)}</div><div class="l">Net sales, before VAT (SAR)</div></div>
        <div class="card tile money-t"><div class="v">${sar(t.vat_h)}</div><div class="l">VAT (SAR)</div></div>
        <div class="card tile money-t"><div class="v">${sar(t.gross_h)}</div><div class="l">Gross sales (SAR)</div></div>
        <div class="card tile"><div class="v" data-noi18n>${t.orders.toLocaleString('en-US')}</div><div class="l">Orders</div></div>
        <div class="card tile money-t ${t.cash_diff_h < 0 ? 'hot' : ''}"><div class="v">${sar(t.cash_diff_h)}</div><div class="l">Cash short / over at closing (SAR)</div></div></div>
      ${o.branches.length > 1 ? `<div class="card"><div class="card-h"><h2>By branch</h2></div><div class="tbl-wrap"><table class="t"><thead><tr><th>Branch</th><th class="num">Days</th><th class="num">Orders</th><th class="num">Net sales</th><th class="num">VAT</th><th class="num">Gross</th><th class="num">Cash short / over</th></tr></thead><tbody>
        ${o.branches.map((b) => `<tr class="click" data-href="#/lazywait?${qs({ from: o.from, to: o.to, branch: b.lw_branch })}"><td>${lwBranch(b)}</td><td class="num" data-noi18n>${b.days}</td><td class="num" data-noi18n>${b.orders}</td><td class="num">${amt(b.net_h)}</td><td class="num">${amt(b.vat_h)}</td><td class="num"><b>${amt(b.gross_h)}</b></td><td class="num">${b.cash_diff_h ? amt(b.cash_diff_h) : '<span class="muted">—</span>'}</td></tr>`).join('')}</tbody></table></div></div>` : ''}
      <div class="card"><div class="card-h"><h2>By day</h2></div>${o.rows.length ? `<div class="tbl-wrap"><table class="t"><thead><tr><th>Day</th><th>Branch</th><th class="num">Orders</th><th class="num">Net sales</th><th class="num">VAT</th><th class="num">Gross</th><th class="num">Not net or VAT</th><th class="num">Closed at the tills</th><th class="num">Cash short / over</th><th class="num">Refunds</th><th class="num">Voids</th></tr></thead><tbody>
        ${o.rows.map((r) => `<tr><td class="nowrap" data-noi18n>${fmtDate(r.business_date)}</td><td>${lwBranch(r)}</td><td class="num" data-noi18n>${r.order_count}</td><td class="num">${amt(r.net_h)}</td><td class="num">${amt(r.vat_h)}</td><td class="num"><b>${amt(r.gross_h)}</b></td>
          <td class="num">${Math.abs(r.gap_h) >= 100 ? `<span class="neg" data-noi18n>${sar(r.gap_h)}</span>` : '<span class="muted">—</span>'}</td><td class="num">${r.closings ? `${amt(r.closed_sales_h)}<div class="muted"><span data-noi18n>${r.closings}</span> <span>closing(s)</span></div>` : '<span class="muted">—</span>'}</td>
          <td class="num">${r.cash_diff_h ? amt(r.cash_diff_h) : '<span class="muted">—</span>'}</td><td class="num">${r.refund_count ? `<span data-noi18n>${r.refund_count} · ${sar(Math.abs(r.refunds_h))}</span>` : '<span class="muted">—</span>'}</td><td class="num">${r.void_count ? `<span data-noi18n>${r.void_count} · ${sar(Math.abs(r.voids_h))}</span>` : '<span class="muted">—</span>'}</td></tr>`).join('')}
        <tr class="total"><td colspan="2"><b>Total</b></td><td class="num" data-noi18n>${t.orders}</td><td class="num"><b>${amt(t.net_h)}</b></td><td class="num"><b>${amt(t.vat_h)}</b></td><td class="num"><b>${amt(t.gross_h)}</b></td><td class="num">${amt(t.gap_h)}</td><td class="num">${amt(t.closed_sales_h)}</td><td class="num">${amt(t.cash_diff_h)}</td><td></td><td></td></tr></tbody></table></div>` : '<div class="empty">No sales in this period.</div>'}</div>
      <div class="muted"><span>“Not net or VAT” is the part of gross sales that is neither the price before VAT nor the VAT (for example delivery charges). It is booked to an account of its own so it can be looked into.</span>
        <span>“Closed at the tills” differs from gross sales while a shift is still open, or when a shift spans more than one day.</span></div></div>`;
  }
  const f = $('#lw-f', main);
  if (f) f.onsubmit = (e) => { e.preventDefault(); const v = Object.fromEntries(new FormData(f)); location.hash = `#/lazywait?${qs({ tab, ...v })}`; };
  main.addEventListener('click', (e) => { const r = e.target.closest('tr[data-href]'); if (r) location.hash = r.dataset.href; });
}

// ───────────────────────── till closings, and the accountants' review ─────────────────────────
const lwReview = (x) => (x.review === 'HR' ? `<span class="badge b-REJECTED">Sent to HR</span>${x.hr_action ? `<div class="muted"><span>HR</span>: <span data-noi18n>${esc(x.hr_action)}</span></div>` : ''}`
  : x.review === 'OK' ? '<span class="badge b-DONE">Fine</span>' : x.sales_h == null ? '' : '<span class="badge">Not reviewed yet</span>')
  + (x.review_note ? `<div class="muted" data-noi18n>${esc(x.review_note)}</div>` : '') + (x.reviewed_by_name ? `<div class="muted" data-noi18n>${esc(x.reviewed_by_name)} · ${fmtDate(String(x.reviewed_at).slice(0, 10))}</div>` : '');
async function lwClosings(main, q, top) {
  const c = await GET('/api/lazywait/closings?' + qs({ from: q.from || '', to: q.to || '', branch: q.branch || '', short: q.short || '', review: q.review || '', cashier: q.cashier || '' }));
  const tenders = (x) => x.tenders.map((t) => `<div class="muted" data-noi18n>${esc(t.name)}: ${sar(t.amount_h)}</div>`).join('');
  const acts = (x) => (x.sales_h == null || x.hr_action ? '' : `<div class="row nowrap" style="margin-top:4px">
    ${x.review !== 'OK' ? `<button class="btn sm" data-ok="${esc(x.closing_id)}">Fine</button>` : ''}${x.review !== 'HR' ? `<button class="btn sm danger" data-hr="${esc(x.closing_id)}">Send to HR</button>` : ''}
    ${x.review ? `<button class="btn sm ghost" data-undo="${esc(x.closing_id)}">Undo</button>` : ''}</div>`);
  main.innerHTML = top + `<div class="stack">${lwPeriod(q, c, 'closings')}
    ${q.cashier ? `<div class="note"><span>Cashier</span>: <b data-noi18n>${esc(q.cashier)}</b> · <a href="#/lazywait?${qs({ tab: 'closings', from: c.from, to: c.to, branch: q.branch || '' })}">Show all cashiers</a></div>` : ''}
    <div class="tiles"><div class="card tile money-t"><div class="v">${sar(c.totals.sales_h)}</div><div class="l">Sales on these closings (SAR)</div></div>
      <div class="card tile money-t ${c.totals.short_h ? 'hot' : ''}"><div class="v">${sar(Math.abs(c.totals.short_h))}</div><div class="l">Cash short (SAR)</div></div>
      <div class="card tile money-t"><div class="v">${sar(c.totals.over_h)}</div><div class="l">Cash over (SAR)</div></div>
      <div class="card tile"><div class="v" data-noi18n>${c.rows.length}</div><div class="l">Closings</div></div>
      <div class="card tile ${c.totals.todo ? 'hot' : ''}"><div class="v" data-noi18n>${c.totals.todo}</div><div class="l">Not reviewed yet</div></div>
      <div class="card tile"><div class="v" data-noi18n>${c.totals.hr}</div><div class="l">Sent to HR</div></div></div>
    <div class="card">${c.rows.length ? `<div class="tbl-wrap"><table class="t"><thead><tr><th>Day</th><th>Branch</th><th>Till and cashier</th><th class="num">Sales</th><th class="num">Cash expected</th><th class="num">Cash counted</th><th class="num">Cash short / over</th><th class="num">Cards</th><th class="num">Other payments</th><th>Reason given</th><th>Review</th></tr></thead><tbody>
      ${c.rows.map((x) => `<tr class="${x.cash_diff_h < 0 ? 'warnrow' : ''}"><td class="nowrap" data-noi18n>${fmtDate(x.business_date)}</td><td>${lwBranch(x)}</td>
        <td><span data-noi18n>${esc(x.terminal || '')}</span><div class="muted" data-noi18n>${esc(x.opened_at || '')} → ${esc(x.closed_at || '')}</div>${x.cashier ? `<div><a data-noi18n href="#/lazywait?${qs({ tab: 'closings', from: c.from, to: c.to, cashier: x.cashier })}">${esc(x.cashier)}</a></div>` : ''}</td>
        ${x.sales_h == null ? '<td colspan="6" class="muted">No amounts (moved over from the old till system)</td>' : `<td class="num">${amt(x.sales_h)}</td><td class="num">${amt(x.cash_system_h)}</td><td class="num">${amt(x.cash_counted_h)}</td><td class="num">${x.cash_diff_h ? amt(x.cash_diff_h) : '<span class="muted">—</span>'}</td>
        <td class="num">${amt(x.cards_system_h)}</td><td class="num">${amt(x.other_system_h)}${tenders(x)}${x.app_h ? `<div class="muted"><span>Paid in our app</span>: ${sar(x.app_h)}</div>` : ''}</td>`}<td data-noi18n>${esc(x.reason || '')}</td><td>${lwReview(x)}${acts(x)}</td></tr>`).join('')}</tbody></table></div>` : '<div class="empty">No till closings in this period.</div>'}</div>
    <div class="muted"><span>Only cash is booked as short or over. Cards and other payments are booked as the tills recorded them and are settled when the bank receives them.</span>
      <span>“Paid in our app” is money customers paid in the Spicy Meal app. The cashier has no line to enter it, so it is not a shortage.</span>
      <span>A closing sent to HR stays on HR’s list until HR records what it did.</span></div></div>`;
  const f = $('#lw-f', main);
  f.onsubmit = (e) => { e.preventDefault(); const v = Object.fromEntries(new FormData(f)); location.hash = `#/lazywait?${qs({ tab: 'closings', ...v })}`; };
  const send = (b, body) => busy(b, async () => { await api('PUT', '/api/lazywait/closings/review', body); toast('Saved'); router(); });
  main.onclick = async (e) => {
    const b = e.target.closest('button[data-ok],button[data-hr],button[data-undo]');
    if (!b) return;
    if (b.dataset.ok) return send(b, { closing_id: b.dataset.ok, status: 'OK' });
    if (b.dataset.undo) return send(b, { closing_id: b.dataset.undo, status: null });
    const x = c.rows.find((r) => r.closing_id === b.dataset.hr);
    const note = await modal({ title: 'Send this closing to HR?', ok: 'Send to HR', okClass: 'danger', input: 'Why (HR reads this)',
      body: `<div data-noi18n>${esc(x.cashier || '')} · ${esc(x.branch_name || x.lw_name || '')} · ${fmtDate(x.business_date)} · ${sar(x.cash_diff_h)}</div>` });
    if (note === false) return;
    if (!note) return toast('Say why this closing goes to HR', true);
    send(b, { closing_id: x.closing_id, status: 'HR', note });
  };
}

async function lwCashiers(main, q, top) {
  const o = await GET('/api/lazywait/cashiers?' + qs({ from: q.from || '', to: q.to || '', branch: q.branch || '' }));
  const watch = o.rows.filter((r) => r.watch).length;
  main.innerHTML = top + `<div class="stack">${lwPeriod(q, o, 'cashiers')}
    ${watch ? `<div class="note warn"><span data-noi18n>${watch}</span> <span>cashier(s) to watch: cash short on a third or more of their closings, or short by SAR 10 or more more than once.</span></div>` : ''}
    <div class="card">${o.rows.length ? `<div class="tbl-wrap"><table class="t"><thead><tr><th>Cashier</th><th>Branch</th><th class="num">Closings</th><th class="num">Sales</th><th class="num">Times short</th><th class="num">Cash short</th><th class="num">Biggest shortage</th><th class="num">Times over</th><th class="num">Cash over</th><th class="num">No reason given</th><th class="num">Sent to HR</th><th>Last closing</th></tr></thead><tbody>
      ${o.rows.map((r) => `<tr class="click ${r.watch ? 'warnrow' : ''}" data-href="#/lazywait?${qs({ tab: 'closings', from: o.from, to: o.to, cashier: r.cashier })}"><td><b data-noi18n>${esc(r.cashier)}</b>${r.watch ? ' <span class="badge b-REJECTED">Watch</span>' : ''}</td>
        <td data-noi18n>${esc(r.branches.join(', '))}</td><td class="num" data-noi18n>${r.closings}</td><td class="num">${amt(r.sales_h)}</td>
        <td class="num" data-noi18n>${r.short_n ? `${r.short_n} (${Math.round(r.short_share * 100)}%)` : '—'}</td><td class="num">${r.short_h ? `<span class="neg">${amt(r.short_h)}</span>` : '<span class="muted">—</span>'}</td>
        <td class="num">${r.worst_h ? amt(r.worst_h) : '<span class="muted">—</span>'}</td><td class="num" data-noi18n>${r.over_n || '—'}</td><td class="num">${r.over_h ? amt(r.over_h) : '<span class="muted">—</span>'}</td>
        <td class="num" data-noi18n>${r.no_reason_n || '—'}</td><td class="num" data-noi18n>${r.hr_n || '—'}</td><td class="nowrap" data-noi18n>${fmtDate(r.last)}</td></tr>`).join('')}</tbody></table></div>` : '<div class="empty">No till closings in this period.</div>'}</div>
    <div class="muted"><span>The cashier is whoever closed the shift and counted the cash. Click a cashier to see and review their closings.</span></div></div>`;
  const f = $('#lw-f', main);
  f.onsubmit = (e) => { e.preventDefault(); const v = Object.fromEntries(new FormData(f)); location.hash = `#/lazywait?${qs({ tab: 'cashiers', ...v })}`; };
  main.onclick = (e) => { const r = e.target.closest('tr[data-href]'); if (r) location.hash = r.dataset.href; };
}

// ───────────────────────── menu items ─────────────────────────
async function lwItems(main, q, top) {
  const o = await GET('/api/lazywait/items?' + qs({ from: q.from || '', to: q.to || '', branch: q.branch || '' }));
  const t = o.totals, pct = (x) => `${(100 * x).toFixed(1)}%`;
  const chg = (c) => (c == null ? '<span class="muted">—</span>' : `<span class="${c < 0 ? 'neg' : 'pos'}" data-noi18n>${c > 0 ? '+' : ''}${(100 * c).toFixed(0)}%</span>`);
  const row = (x, i) => `<tr><td class="num" data-noi18n>${i + 1}</td><td><b data-noi18n>${esc(x.name)}</b></td><td class="num" data-noi18n>${x.units.toLocaleString('en-US')}</td><td class="num">${amt(x.net_h)}</td>
    <td class="num" data-noi18n>${pct(x.share)}</td><td class="num" data-noi18n>${pct(x.cum_share)}</td><td class="num">${amt(x.avg_h)}</td>${o.branch ? '' : `<td class="num" data-noi18n>${x.branches}</td>`}
    <td class="num">${o.prev.has ? chg(x.change) : '<span class="muted">—</span>'}</td><td class="num" data-noi18n>${x.refunded || '—'}</td></tr>`;
  const thead = `<thead><tr><th class="num">#</th><th>Item</th><th class="num">Units</th><th class="num">Net sales</th><th class="num">Share</th><th class="num">Running share</th><th class="num">Average price</th>${o.branch ? '' : '<th class="num">Branches</th>'}<th class="num">Change</th><th class="num">Refunded</th></tr></thead>`;
  const slow = o.items.length > 15 ? o.items.slice(-10).reverse() : [];
  main.innerHTML = top + `<div class="stack">${lwPeriod(q, o, 'items')}
    ${t.days && t.days_with < t.days ? `<div class="note warn"><span data-noi18n>${t.days - t.days_with}</span> <span>branch day(s) in this period have no menu item figures yet.</span></div>` : ''}
    ${o.items.length ? `<div class="tiles"><div class="card tile"><div class="v" data-noi18n>${t.count}</div><div class="l">Items sold</div></div>
      <div class="card tile"><div class="v" data-noi18n>${t.units.toLocaleString('en-US')}</div><div class="l">Units sold</div></div>
      <div class="card tile money-t"><div class="v">${sar(t.net_h)}</div><div class="l">Net sales of these items (SAR)</div></div>
      <div class="card tile"><div class="v" data-noi18n>${pct(t.top_share)}</div><div class="l">Share of the top 5 items</div></div>
      <div class="card tile"><div class="v" data-noi18n>${t.items_for_80}</div><div class="l">Items that make 80% of sales</div></div></div>
    <div class="card"><div class="card-h"><h2>All items</h2><span class="muted">${o.prev.has ? `<span>Change is against</span> <span data-noi18n>${fmtDate(o.prev.from)} – ${fmtDate(o.prev.to)}</span>.` : '<span>No figures for the period before, so no change is shown.</span>'}</span></div>
      <div class="tbl-wrap"><table class="t">${thead}<tbody>${o.items.map(row).join('')}</tbody></table></div></div>
    ${o.branches.length > 1 ? `<div class="card"><div class="card-h"><h2>Best sellers by branch</h2></div><div class="tbl-wrap"><table class="t"><thead><tr><th>Branch</th><th class="num">Net sales of items</th><th>First</th><th>Second</th><th>Third</th></tr></thead><tbody>
      ${o.branches.map((b) => `<tr><td><a href="#/lazywait?${qs({ tab: 'items', from: o.from, to: o.to, branch: b.lw_branch })}">${lwBranch(b)}</a></td><td class="num">${amt(b.net_h)}</td>
        ${[0, 1, 2].map((i) => `<td>${b.top[i] ? `<span data-noi18n>${esc(b.top[i].name)}</span><div class="muted" data-noi18n>${pct(b.top[i].share)} · ${b.top[i].units}</div>` : ''}</td>`).join('')}</tr>`).join('')}</tbody></table></div></div>` : ''}
    ${slow.length ? `<div class="card"><div class="card-h"><h2>Slowest sellers</h2><span class="muted">The ten items with the lowest sales in this period.</span></div><div class="tbl-wrap"><table class="t">${thead}<tbody>${slow.map((x) => row(x, o.items.indexOf(x))).join('')}</tbody></table></div></div>` : ''}
    <div class="muted"><span>From LazyWait’s list of the best-selling items of each branch each day. Net sales are before VAT and after discounts.</span>
      ${t.sales_net_h ? `<span>These items are</span> <span data-noi18n>${pct(t.net_h / t.sales_net_h)}</span> <span>of the net sales of the period.</span>` : ''}</div>`
    : '<div class="empty">No menu item figures in this period.</div>'}</div>`;
  const f = $('#lw-f', main);
  f.onsubmit = (e) => { e.preventDefault(); const v = Object.fromEntries(new FormData(f)); location.hash = `#/lazywait?${qs({ tab: 'items', ...v })}`; };
}

// ───────────────────────── the branch report ─────────────────────────
const LW_GROUP_EN = ['Cash', 'Geidea', 'Locate', 'Online card', 'Card terminal', 'Coupons', 'Till (walk-in)', 'Call centre', 'Locate app', 'Online ordering', 'Pickup', 'Delivery', 'Delivery (own drivers)', 'Dine in'];
const lwPct = (part, whole) => (whole ? `${((100 * part) / whole).toFixed(1)}%` : '');
const lwGroup = (g) => `<span>${esc(g)}</span>`;   // the usual groups are translated; a group the CFO named stays as written
async function lwReport(main, q, top) {
  const o = await GET('/api/lazywait/report?' + qs({ from: q.from || '', to: q.to || '', branch: q.branch || '' }));
  const t = o.totals, avg = (x) => (x.orders ? Math.round(x.gross_h / x.orders) : 0);
  const cell = (c) => (c ? `${amt(c.amount_h)}<div class="muted" data-noi18n>${c.orders.toLocaleString('en-US')}</div>` : '<span class="muted">—</span>');
  const brCell = (b) => (o.branch ? lwBranch(b) : `<a href="#/lazywait?${qs({ tab: 'report', from: o.from, to: o.to, branch: b.lw_branch })}">${lwBranch(b)}</a>`);
  // one table: a row per branch, a column per group (payment, source or order type), amounts with the orders under them
  const matrix = (title, sub, kind) => {
    const cols = o.columns[kind];
    if (!cols.length) return '';
    const whole = cols.reduce((s, k) => s + t[kind][k].amount_h, 0);
    return `<div class="card"><div class="card-h"><h2>${title}</h2><span class="muted">${sub}</span></div><div class="tbl-wrap"><table class="t"><thead><tr><th>Branch</th>${cols.map((k) => `<th class="num">${lwGroup(k)}</th>`).join('')}<th class="num">Total</th></tr></thead><tbody>
      ${o.branches.map((b) => `<tr><td>${brCell(b)}${b.detail_days < b.days ? `<div class="muted"><span data-noi18n>${b.detail_days}/${b.days}</span> <span>days with detail</span></div>` : ''}</td>${cols.map((k) => `<td class="num">${cell(b[kind][k])}</td>`).join('')}
        <td class="num"><b>${amt(Object.values(b[kind]).reduce((s, c) => s + c.amount_h, 0))}</b></td></tr>`).join('')}
      <tr class="total"><td><b>Total</b></td>${cols.map((k) => `<td class="num"><b>${amt(t[kind][k].amount_h)}</b><div class="muted" data-noi18n>${lwPct(t[kind][k].amount_h, whole)}</div></td>`).join('')}<td class="num"><b>${amt(whole)}</b></td></tr></tbody></table></div></div>`;
  };
  const tile = (v, l, extra = '') => `<div class="card tile money-t"><div class="v">${v}</div><div class="l">${l}</div>${extra}</div>`;
  const payTiles = o.columns.pay.map((k) => tile(sar(t.pay[k].amount_h), `${lwGroup(k)} <span>(SAR)</span>`, `<div class="muted" data-noi18n>${lwPct(t.pay[k].amount_h, t.gross_h)}</div>`)).join('');
  // delivery: the "delivery" order type and the in-house drivers' order types
  const delivOf = (x) => Object.entries(x.type).filter(([k]) => /^Delivery/.test(k)).reduce((s, [, c]) => (s ? { amount_h: s.amount_h + c.amount_h, orders: s.orders + c.orders } : { ...c }), null);
  const deliv = delivOf(t);
  const missing = t.days - t.detail_days;
  main.innerHTML = top + `<div class="stack">${lwPeriod(q, o, 'report')}
    ${missing > 0 ? `<div class="note warn"><span data-noi18n>${missing}</span> <span>branch day(s) in this period have totals only, without the split by payment, source and order type. Bring them in again to fill it.</span></div>` : ''}
    ${t.days ? `<div class="tiles">${tile(sar(t.gross_h), 'Gross sales (SAR)')}${tile(sar(t.net_h), 'Net sales, before VAT (SAR)')}${tile(sar(t.vat_h), 'VAT (SAR)')}
      <div class="card tile"><div class="v" data-noi18n>${t.orders.toLocaleString('en-US')}</div><div class="l">Orders</div></div>${tile(sar(avg(t)), 'Average order (SAR)')}
      ${deliv ? tile(sar(deliv.amount_h), 'Delivery sales (SAR)', `<div class="muted" data-noi18n>${lwPct(deliv.amount_h, t.gross_h)} · ${deliv.orders.toLocaleString('en-US')}</div>`) : ''}</div>
    ${payTiles ? `<h3 style="margin:12px 0 0">How it was paid</h3><div class="tiles">${payTiles}</div>` : ''}
    <div class="card"><div class="card-h"><h2>Sales by branch</h2></div><div class="tbl-wrap"><table class="t"><thead><tr><th>Branch</th><th class="num">Days</th><th class="num">Orders</th><th class="num">Net sales</th><th class="num">VAT</th><th class="num">Gross</th><th class="num">Share</th><th class="num">Average order</th><th class="num">Refunds</th><th class="num">Voids</th></tr></thead><tbody>
      ${o.branches.map((b) => `<tr><td>${brCell(b)}</td><td class="num" data-noi18n>${b.days}</td><td class="num" data-noi18n>${b.orders.toLocaleString('en-US')}</td><td class="num">${amt(b.net_h)}</td><td class="num">${amt(b.vat_h)}</td><td class="num"><b>${amt(b.gross_h)}</b></td>
        <td class="num" data-noi18n>${lwPct(b.gross_h, t.gross_h)}</td><td class="num">${amt(avg(b))}</td><td class="num">${b.refunds_h ? amt(b.refunds_h) : '<span class="muted">—</span>'}</td><td class="num">${b.voids_h ? amt(b.voids_h) : '<span class="muted">—</span>'}</td></tr>`).join('')}
      <tr class="total"><td><b>Total</b></td><td></td><td class="num" data-noi18n><b>${t.orders.toLocaleString('en-US')}</b></td><td class="num"><b>${amt(t.net_h)}</b></td><td class="num"><b>${amt(t.vat_h)}</b></td><td class="num"><b>${amt(t.gross_h)}</b></td><td></td><td class="num">${amt(avg(t))}</td><td class="num">${amt(t.refunds_h)}</td><td class="num">${amt(t.voids_h)}</td></tr></tbody></table></div></div>
    ${matrix('How it was paid', 'Amount paid in each way, with the number of orders under it. The groups can be changed under Setup.', 'pay')}
    ${matrix('Where the orders came from', 'The till, the call centre, Locate and online ordering. Amounts are gross sales.', 'source')}
    ${matrix('Delivery, pickup and other order types', 'Amounts are gross sales.', 'type')}
    ${o.days.length > 1 ? `<div class="card"><div class="card-h"><h2>By day</h2></div><div class="tbl-wrap"><table class="t"><thead><tr><th>Day</th><th class="num">Orders</th><th class="num">Gross</th>${o.columns.pay.map((k) => `<th class="num">${lwGroup(k)}</th>`).join('')}${deliv ? '<th class="num">Delivery</th>' : ''}</tr></thead><tbody>
      ${o.days.map((d) => `<tr><td class="nowrap" data-noi18n>${fmtDate(d.date)}</td><td class="num" data-noi18n>${d.orders.toLocaleString('en-US')}</td><td class="num"><b>${amt(d.gross_h)}</b></td>${o.columns.pay.map((k) => `<td class="num">${d.pay[k] ? amt(d.pay[k].amount_h) : '<span class="muted">—</span>'}</td>`).join('')}${deliv ? `<td class="num">${delivOf(d) ? amt(delivOf(d).amount_h) : '<span class="muted">—</span>'}</td>` : ''}</tr>`).join('')}</tbody></table></div></div>` : ''}
    <div class="muted"><span>Payments are as recorded on the orders. Shifts still open are included, so the amounts can differ from the till closings.</span></div>`
    : '<div class="empty">No sales in this period.</div>'}</div>`;
  const f = $('#lw-f', main);
  f.onsubmit = (e) => { e.preventDefault(); const v = Object.fromEntries(new FormData(f)); location.hash = `#/lazywait?${qs({ tab: 'report', ...v })}`; };
}

// ───────────────────────── how the sales arrive by themselves ─────────────────────────
function lwAutoCard(a) {
  const day = (d) => `<span data-noi18n>${fmtDate(d)}</span>`;
  const admin = state.me?.role === 'ADMIN';
  return `<div class="card card-b stack" id="lw-auto"><h3 style="margin:0">Automatic from LazyWait</h3>
    ${a.connected ? '<div class="muted">Each branch’s sales and till closings come in by themselves the next morning, from 05:30. Today’s sales are not here yet. Use a file only for a day that is missing.</div>'
      : `<div class="note warn"><span>LazyWait is not connected, so no sales come in by themselves.</span> ${admin ? '<a href="#/settings">Connect LazyWait in Settings</a>' : '<span>The administrator connects it in Settings.</span>'}</div>`}
    ${a.last_day ? `<div><span>Latest day brought in</span>: ${day(a.last_day)}</div>` : a.connected && !a.error ? '<div>The first days are being read now. This can take an hour or two.</div>' : ''}
    ${a.connected && a.reading ? `<div class="muted"><span>Reading now</span>: ${day(a.reading)}</div>` : ''}
    ${a.missing.map((m) => (m.error ? `<div class="note warn"><span>This day could not be brought in and will be tried again</span>: ${day(m.date)} · <span data-noi18n>${esc(m.error)}</span></div>` : `<div class="note warn"><span>Some branches could not be read and will be tried again</span>: ${day(m.date)} · <span data-noi18n>${esc(m.branches.join(', '))}</span></div>`)).join('')}
    ${a.connected && a.error ? `<div class="note warn"><span>The last try did not work</span> (${day(String(a.error.at).slice(0, 10))}): <span data-noi18n>${esc(a.error.message)}</span></div>` : ''}</div>`;
}

// ───────────────────────── bringing in a file ─────────────────────────
async function lwImport(main, top) {
  const st = { data: null, file: null, res: null };
  const [imports, auto] = await Promise.all([GET('/api/lazywait/imports'), GET('/api/lazywait/automatic')]);
  const draw = () => {
    const r = st.res, s = r?.summary;
    main.innerHTML = top + `<div class="stack">${lwAutoCard(auto)}
      <div class="card card-b stack"><h3 style="margin:0"><span data-noi18n>1 · </span><span>Choose the file</span></h3>
        <div class="row nowrap"><label class="btn">${st.file ? 'Choose another file' : 'Choose a file'}<input type="file" id="lwfile" hidden accept=".json,application/json"></label>
          ${st.file ? `<b data-noi18n style="overflow-wrap:anywhere">${esc(st.file)}</b>` : '<span class="muted">No file chosen yet</span>'}</div>
        <div class="muted"><span>A LazyWait sales file (.json) with the branches’ daily sales and till closings. A day or closing that is already here is replaced, never counted twice, so a file can be brought in again safely.</span></div></div>
      ${r ? `<div class="card card-b stack" id="lwres"><h3 style="margin:0"><span data-noi18n>2 · </span><span>Check, then bring in</span></h3>
        <div class="tiles">${[['days', 'Branch days'], ['closings', 'Till closings'], ['added', 'New'], ['changed', 'Changed'], ['unchanged', 'Already here, the same']].map(([k, l]) => `<div class="card tile"><div class="v" data-noi18n>${s[k]}</div><div class="l">${l}</div></div>`).join('')}</div>
        ${s.date_from ? `<div class="muted"><span>Business days in the file:</span> <span data-noi18n>${fmtDate(s.date_from)} – ${fmtDate(s.date_to)}</span></div>` : ''}
        ${s.problems.length ? `<div class="note warn"><b>The file has problems and cannot be brought in:</b>${s.problems.slice(0, 20).map((p) => `<div data-noi18n>${esc(p)}</div>`).join('')}</div>` : ''}
        <div class="tbl-wrap"><table class="t"><thead><tr><th>LazyWait branch</th><th>Our branch</th><th class="num">Days</th><th class="num">Net sales</th><th class="num">VAT</th><th class="num">Gross</th><th class="num">Closings</th><th class="num">Cash short / over</th></tr></thead><tbody>
          ${r.branches.map((b) => `<tr class="${!b.branch_id && !b.ignored ? 'warnrow' : ''}"><td data-noi18n>${esc(b.name_en || b.lw_id)}</td><td>${b.ignored ? '<span class="muted">Not one of ours</span>' : b.branch_id ? `<span data-noi18n>${esc(b.branch_name)}</span>${b.new ? ' <span class="muted">(suggested)</span>' : ''}` : '<span class="badge b-REJECTED">Not matched</span>'}</td>
            <td class="num" data-noi18n>${b.days}</td><td class="num">${amt(b.net_h)}</td><td class="num">${amt(b.vat_h)}</td><td class="num">${amt(b.gross_h)}</td><td class="num" data-noi18n>${b.closings}</td><td class="num">${b.cash_diff_h ? amt(b.cash_diff_h) : '<span class="muted">—</span>'}</td></tr>`).join('')}</tbody></table></div>
        ${r.branches.some((b) => !b.branch_id && !b.ignored) ? '<div class="note">Branches that are not matched are brought in but not booked. Match them under Setup.</div>' : ''}
        <div class="row"><div class="grow"></div><button class="btn primary" id="lwgo" ${s.problems.length ? 'disabled' : ''}>Bring in</button></div></div>` : ''}
      <div class="card"><div class="card-h"><h2>Brought in before</h2></div>${imports.length ? `<div class="tbl-wrap"><table class="t"><thead><tr><th>When</th><th>File</th><th>Business days</th><th class="num">Branch days</th><th class="num">Closings</th><th class="num">New</th><th class="num">Changed</th><th>By</th></tr></thead><tbody>
        ${imports.map((i) => `<tr><td class="nowrap" data-noi18n>${esc(String(i.imported_at).slice(0, 16).replace('T', ' '))}</td><td data-noi18n>${esc(i.file_name || '')}</td><td data-noi18n>${fmtDate(i.date_from)} – ${fmtDate(i.date_to)}</td><td class="num" data-noi18n>${i.day_count}</td><td class="num" data-noi18n>${i.closing_count}</td><td class="num" data-noi18n>${i.added_count}</td><td class="num" data-noi18n>${i.changed_count}</td><td>${i.source === 'PUSH' ? '<span>Automatic</span>' : `<span data-noi18n>${esc(i.by_name || '')}</span>`}</td></tr>`).join('')}</tbody></table></div>` : '<div class="empty">Nothing brought in yet.</div>'}</div></div>`;
    $('#lwfile', main).onchange = async (e) => {
      const file = e.target.files[0]; if (!file) return;
      let data; try { data = JSON.parse(await file.text()); } catch { return toast('This file is not a LazyWait sales file', true); }
      if (bodyTooBig({ data, file_name: file.name })) { e.target.value = ''; return toast(TOO_BIG, true); }
      st.data = data; st.file = file.name; st.res = null;
      try { st.res = await api('POST', '/api/lazywait/import', { data, file_name: file.name }); state.dirty = true; } catch (err) { st.file = null; st.data = null; toast(err.message, true); }
      draw(); $('#lwres', main)?.scrollIntoView({ behavior: 'smooth' });
    };
    const go = $('#lwgo', main);
    if (go) go.onclick = () => busy(go, async () => {
      await api('POST', '/api/lazywait/import', { data: st.data, file_name: st.file, confirm: true });
      state.dirty = false; toast('Till sales brought in'); location.hash = `#/lazywait?${qs({ from: st.res.summary.date_from, to: st.res.summary.date_to })}`;
    });
  };
  draw();
}

// ───────────────────────── setup ─────────────────────────
async function lwSetup(main, top) {
  const s = await GET('/api/lazywait/settings');
  const cfo = s.can.settings;
  const accOpt = (cur, def) => `<option value="">${esc(tr('Default'))}: ${esc(accLabel(def) || '')}</option>${s.accounts.map((a) => opt(a.id, accLabel(a), cur)).join('')}`;
  main.innerHTML = top + `<div class="stack">
    <form class="card" id="lw-br"><div class="card-h"><h2>Branches</h2><span class="muted">Which of our branches each LazyWait branch is. Sales of a branch that is not matched are kept but not booked.</span></div>
      ${s.branches.length ? `<div class="tbl-wrap"><table class="t"><thead><tr><th>LazyWait branch</th><th>Our branch</th></tr></thead><tbody>
      ${s.branches.map((b) => `<tr><td><span data-noi18n>${esc(b.name_en || b.lw_id)}</span>${b.name_ar ? `<div class="muted" data-noi18n>${esc(b.name_ar)}</div>` : ''}</td>
        <td><select class="input" name="${esc(b.lw_id)}"><option value="">Not matched yet</option><option value="IGNORE" ${b.ignored ? 'selected' : ''}>Not one of our restaurants</option>${s.our_branches.map((x) => opt(x.id, x.branch_name, b.ignored ? '' : b.branch_id)).join('')}</select></td></tr>`).join('')}</tbody></table></div>
      <div class="card-b row"><div class="grow"></div><button class="btn primary">Save branches</button></div>` : '<div class="empty">The branches appear here after the first file is brought in.</div>'}</form>
    <form class="card" id="lw-tn"><div class="card-h"><h2>Payment types</h2><span class="muted">The account each card or other payment type is booked to until the money arrives: usually the bank account it is paid into, or an account for money to receive.</span></div>
      ${s.tenders.length ? `<div class="tbl-wrap"><table class="t"><thead><tr><th>Payment type</th><th class="num">Seen so far (SAR)</th><th>Booked to</th></tr></thead><tbody>
      ${s.tenders.map((t) => `<tr><td><span data-noi18n>${esc(t.name)}</span> <span class="muted">${t.kind === 'CARD' ? 'Card' : 'Other'}</span></td><td class="num">${amt(t.amount_h)}</td>
        <td>${cfo ? `<select class="input" data-ref="${esc(t.ref)}" data-noi18n>${accOpt(t.account_id, s.defaults[t.kind])}</select>` : `<span data-noi18n>${esc(accLabel(s.accounts.find((a) => a.id === t.account_id) || s.defaults[t.kind]) || '')}</span>`}</td></tr>`).join('')}</tbody></table></div>
      ${cfo ? '<div class="card-b row"><div class="grow"></div><button class="btn primary">Save payment types</button></div>' : '<div class="card-b muted">Only the CFO changes these.</div>'}` : '<div class="empty">Payment types appear here after till closings are brought in.</div>'}</form>
    ${['pay', 'source', 'type'].some((k) => s.groups[k].length) ? `<form class="card" id="lw-gr"><div class="card-h"><h2>Names in the branch report</h2><span class="muted">LazyWait names the same thing differently at different branches. Put each name in a group: names in the same group are added together in the report.</span></div>
      <datalist id="lw-gl">${[...new Set(['Cash', 'Geidea', 'Locate', 'Online card', 'Card terminal', 'Coupons', 'Till (walk-in)', 'Call centre', 'Locate app', 'Online ordering', 'Pickup', 'Delivery', 'Delivery (own drivers)', 'Dine in',
        ...['pay', 'source', 'type'].flatMap((k) => s.groups[k].map((g) => g.group))])].map((g) => `<option value="${esc(g)}">`).join('')}</datalist>
      ${[['pay', 'Payment methods'], ['source', 'Order sources'], ['type', 'Order types']].filter(([k]) => s.groups[k].length).map(([k, l]) => `<div class="card-b"><h3 style="margin:0">${l}</h3></div><div class="tbl-wrap"><table class="t"><thead><tr><th>Name on LazyWait</th><th class="num">Seen so far (SAR)</th><th>Group in the report</th></tr></thead><tbody>
        ${s.groups[k].map((g) => `<tr><td data-noi18n>${esc(g.name)}</td><td class="num">${amt(g.amount_h)}</td><td><input class="input" list="lw-gl" maxlength="40" data-kind="${k}" data-name="${esc(g.name)}" value="${esc(tr(g.group))}" data-noi18n></td></tr>`).join('')}</tbody></table></div>`).join('')}
      <div class="card-b row"><div class="grow"></div><button class="btn primary">Save groups</button></div></form>` : ''}
    <form class="card" id="lw-bk"><div class="card-h"><h2>Booking into the books</h2></div><div class="card-b stack">
      <div>${s.book ? `<b>On</b> · <span>from</span> <span data-noi18n>${fmtDate(s.book_from)}</span>` : '<b>Off</b> · <span>the sales are kept here only, and the statements show no sales.</span>'}</div>
      <div class="muted">When on, each branch’s day is booked as sales, VAT and till sales not yet closed; each till closing is booked as till cash, cards and other payments, and any cash shortage or extra. The Profit &amp; Loss, branch results and VAT return then include the sales, and accounts can see those statements.</div>
      ${cfo ? `<div class="form-grid"><label class="f">Book<select class="input" name="book">${opt('1', 'On', s.book ? '1' : '0')}${opt('0', 'Off', s.book ? '1' : '0')}</select></label>
        <label class="f">First business day to book<input class="input" type="date" name="book_from" value="${esc(s.book_from || s.first_day || '')}"></label></div>
        <div class="row"><div class="grow"></div><button class="btn primary">Save</button></div>` : '<div class="muted">Only the CFO switches booking on or off.</div>'}</div></form>
    <div class="card"><div class="card-h"><h2>Automatic daily push</h2></div><div class="card-b stack">
      <div class="muted">For when the system is reachable on the internet: a scheduled job can send each day’s sales by itself, with this key. Making a new key stops the old one.</div>
      <div>${s.push_key_at ? `<span>Key made on</span> <span data-noi18n>${fmtDate(String(s.push_key_at).slice(0, 10))}</span>` : '<span>No key yet.</span>'}</div>
      <div class="row"><div class="grow"></div><button class="btn" id="lw-key" type="button">Make a new key</button></div></div></div></div>`;
  const br = $('#lw-br', main);
  br.onsubmit = (e) => { e.preventDefault(); const b = $('button', br); busy(b, async () => {
    const rows = s.branches.map((x) => { const v = br.elements[x.lw_id].value; return { lw_id: x.lw_id, ignored: v === 'IGNORE', branch_id: v === 'IGNORE' ? '' : v }; });
    await api('PUT', '/api/lazywait/branches', { rows }); toast('Branches saved'); router(); }); };
  const tn = $('#lw-tn', main);
  tn.onsubmit = (e) => { e.preventDefault(); const b = $('button', tn); if (!b) return; busy(b, async () => {
    await api('PUT', '/api/lazywait/settings', { tenders: [...tn.querySelectorAll('select[data-ref]')].map((x) => ({ ref: x.dataset.ref, account_id: x.value })) }); toast('Payment types saved'); router(); }); };
  const gr = $('#lw-gr', main);
  if (gr) gr.onsubmit = (e) => { e.preventDefault(); const b = $('button', gr); busy(b, async () => {
    const body = { pay: {}, source: {}, type: {} };
    // a translated group name is saved under its English name, so the report keeps showing it in either language
    for (const i of gr.querySelectorAll('input[data-kind]')) { const v = i.value.trim(); const en = LW_GROUP_EN.find((g) => tr(g) === v) || v; body[i.dataset.kind][i.dataset.name] = en; }
    await api('PUT', '/api/lazywait/groups', body); toast('Groups saved'); router(); }); };
  const bk = $('#lw-bk', main);
  bk.onsubmit = (e) => { e.preventDefault(); const b = $('button', bk); if (!b) return; const on = bk.elements.book.value === '1'; busy(b, async () => {
    await api('PUT', '/api/lazywait/settings', { book: on, book_from: bk.elements.book_from.value }); toast(on ? 'Till sales are booked' : 'Till sales are no longer booked'); router(); }); };
  $('#lw-key', main).onclick = async (e) => {
    if (s.push_key_at && !await modal({ title: 'Make a new key?', body: 'The old key stops working at once.', ok: 'Make a new key' })) return;
    busy(e.target, async () => { const r = await api('POST', '/api/lazywait/push-key');
      await modal({ title: 'The new key', body: `<div class="stack"><div>Copy this key now: it is not shown again.</div><code data-noi18n style="overflow-wrap:anywhere;user-select:all">${esc(r.key)}</code></div>`, ok: 'Done', cancel: 'Close' }); router(); });
  };
}
