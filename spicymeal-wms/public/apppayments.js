'use strict';
/* SpicyMeal ERP — the LazyWait app's online payments: what customers paid in the app, what Moyasar (the payment gateway) kept, and what
   it transferred to the bank. A tab of Till Sales (lazywait.js), also open to the accountants. Three views: the transfers, the payments
   against the app's orders (CFO and administrator), and bringing in Moyasar's files. Helpers (amt…) are in ledger.js. */

const apPct = (bp) => (bp == null ? '<span class="muted">—</span>' : `<span dir="ltr" data-noi18n>${(bp / 100).toFixed(2).replace(/0$/, '')}%</span>`);
const apAt = (s) => (s ? `<span dir="ltr" data-noi18n>${fmtDate(s.slice(0, 10))} ${s.slice(11, 16)}</span>` : '—');
const apDay = (s) => `<span data-noi18n>${s ? fmtDate(s) : '—'}</span>`;
const apSchemes = { mada: 'Mada', visa: 'Visa', mastercard: 'Mastercard' };
const apScheme = (s) => `<span data-noi18n>${esc(apSchemes[s] || s)}</span>`;
const apLink = (o) => `#/lazywait?${qs({ tab: 'app', ...o })}`;
const apNav = (view, orders) => `<div class="row no-print" style="margin-top:12px"><div class="grow"></div>${[['', 'Transfers'], ...(orders ? [['orders', 'Against the app’s orders']] : []), ['import', 'Bring in Moyasar’s files']]
  .map(([k, l]) => `<a class="btn ${view === k ? 'primary' : ''}" href="${apLink({ view: k })}">${l}</a>`).join('')}</div>`;
const apTile = (v, l, cls = '') => `<div class="card tile ${cls}"><div class="v">${v}</div><div class="l">${l}</div></div>`;

// what each check says: [the finding, what to do]
const AP_CHECKS = {
  INVOICE: ['The invoice is not the same as the fees in the list', 'Ask Moyasar which one is right.'],
  NO_INVOICE: ['The invoice is not here yet', 'Download it from Moyasar and bring it in.'],
  INVOICE_UNREAD: ['The invoice PDF could not be read', 'Open it and compare its total with the fees here.'],
  NO_VAT_NUMBER: ['The invoice does not carry our VAT number', 'Ask LazyWait or Moyasar to put the company’s name and VAT number on it. Check with the tax accountant before claiming this VAT back.'],
  DEDUCTED: ['More or less was taken out than what was added to the order', 'Ask LazyWait what the difference is.'],
  TWICE: ['Payments that are also in another transfer', 'Check that they were not counted twice.'],
  ODD_FEE: ['Payments charged at another rate than the rest', 'Ask Moyasar why.'],
  RATE_UP: ['The fee went up since the transfer before', 'Ask LazyWait or Moyasar why.'],
  OTHER_ROWS: ['Lines that are neither payments nor refunds', 'Ask Moyasar what they are.'],
  NOT_AT_BANK: ['The transfer is not in the bank statements here', 'Check the account Moyasar pays into.'],
};
const apCheck = (c) => `<div class="note ${c.level === 'WRONG' ? 'bad' : 'warn'}"><b>${AP_CHECKS[c.code][0]}</b>${c.scheme ? ` · ${apScheme(c.scheme)}` : ''}${c.was_bp != null ? ` · ${apPct(c.was_bp)} → ${apPct(c.is_bp)}` : ''}${c.n ? ` · <span data-noi18n>${c.n}</span> <span>payment(s)</span>` : ''}${c.names ? ` · <span data-noi18n>${esc(c.names.join(', '))}</span>` : ''}${c.amount_h ? ` · <span data-noi18n>${sar(c.amount_h)}</span> <span>SAR</span>` : ''}
  <div>${AP_CHECKS[c.code][1]}</div></div>`;
const apBank = (b) => (!b ? '—' : b.state === 'FOUND' ? `<span class="badge b-DONE">Arrived at the bank</span> ${apDay(b.date)}` : b.state === 'NOT_FOUND' ? '<span class="badge b-REJECTED">Not seen at the bank</span>' : '<span class="muted">No bank statement yet</span>');

async function AppPayments(main, q, top) {
  if (q.view === 'import') return apImport(main, top);
  if (q.view === 'orders' && state.me?.role !== 'ACCOUNTANT') return apOrders(main, q, top);
  if (q.id) return apTransfer(main, q, top);
  const o = await GET('/api/app-payments'), t = o.totals;
  main.innerHTML = top + `<div class="stack">${apNav('', o.can.orders)}${o.transfers.length ? `
    <div class="tiles">${apTile(sar(t.sales_h), 'App orders paid online (SAR)', 'money-t')}${apTile(sar(t.fees_h), 'Moyasar’s fees with VAT (SAR)', 'money-t')}
      ${apTile(apPct(t.fee_bp), 'Fees as a share of the orders')}${apTile(sar(t.net_h), 'Transferred to us (SAR)', 'money-t')}</div>
    <div class="card"><div class="card-h"><h2>Transfers</h2></div><div class="tbl-wrap"><table class="t"><thead><tr><th>Transfer</th><th>Payments from and to</th><th class="num">Payments</th><th class="num">Orders</th><th class="num">Moyasar’s fees</th><th class="num">Fees %</th><th class="num">Transferred</th><th>Bank</th><th>Invoice</th><th>To check</th></tr></thead><tbody>
      ${o.transfers.map((x) => `<tr class="click" data-href="${apLink({ id: x.id })}"><td><a href="${apLink({ id: x.id })}">${apDay(x.settled_on)}</a></td><td>${apAt(x.first_at)} – ${apAt(x.last_at)}</td><td class="num" data-noi18n>${x.totals.n}</td><td class="num">${amt(x.totals.sales_h)}</td><td class="num">${amt(x.totals.fees_h)}</td><td class="num">${apPct(x.totals.fee_bp)}</td><td class="num"><b>${amt(x.totals.net_h)}</b></td>
        <td>${apBank(x.bank)}</td><td>${x.invoice_no ? `<span data-noi18n>${esc(x.invoice_no)}</span>` : '<span class="muted">—</span>'}</td><td>${x.checks.length ? `<span class="badge ${x.checks.some((c) => c.level === 'WRONG') ? 'b-REJECTED' : ''}" data-noi18n>${x.checks.length}</span>` : '<span class="badge b-DONE">Fine</span>'}</td></tr>`).join('')}</tbody></table></div></div>
    ${o.older ? '<div class="muted">Only the latest transfers are shown.</div>' : ''}
    <div class="muted"><span>“Orders” is the price of the orders without the service amount, which the customer pays on top.</span> <span>Nothing here is booked into the books.</span></div>`
    : `<div class="card"><div class="empty"><div>Nothing from Moyasar yet. For each transfer, download the list of payments (CSV) and the invoice (PDF) from Moyasar, and bring them in here.</div><a class="btn primary" href="${apLink({ view: 'import' })}">Bring in Moyasar’s files</a></div></div>`}</div>`;
  main.addEventListener('click', (e) => { const r = e.target.closest('tr[data-href]'); if (r) location.hash = r.dataset.href; });
}

// ───────────────────────── one transfer ─────────────────────────
async function apTransfer(main, q, top) {
  const r = await GET('/api/app-payments/' + encodeURIComponent(q.id)), t = r.totals, live = r.status === 'SAVED';
  const step = (l, h, b) => `<tr class="${b ? 'total' : ''}"><td>${b ? `<b>${l}</b>` : l}</td><td class="num">${b ? `<b>${amt(h)}</b>` : amt(h)}</td></tr>`;
  main.innerHTML = top + `<div class="stack">${apNav(null, r.can.orders)}
    <div class="card card-b row"><div class="grow"><h2 style="margin:0"><span>Transfer of</span> ${apDay(r.settled_on)}</h2><div class="muted"><span>Payments</span> ${apAt(r.first_at)} – ${apAt(r.last_at)} · <span>Reference</span> <span data-noi18n>${esc(r.settlement_ref)}</span> · <span>Added by</span> <span data-noi18n>${esc(r.created_by_name || '')}</span></div></div>
      ${r.has_invoice ? `<a class="btn" href="/api/app-payments/${r.id}/invoice" target="_blank" rel="noopener">Open the invoice</a>` : ''}${live && r.can.cancel ? '<button class="btn danger" id="apcancel">Cancel transfer</button>' : ''}</div>
    ${live ? r.checks.map(apCheck).join('') : `<div class="note bad"><b>Cancelled</b>: <span data-noi18n>${esc(r.cancel_reason || '')}</span></div>`}
    <div class="card"><div class="card-h"><h2>From what customers paid to our bank</h2></div><div class="tbl-wrap"><table class="t"><tbody>
      ${step('Paid by customers in the app', t.paid_h)}${step('Service amount added on top of the order', -t.service_h)}${t.refunds ? step('Given back to customers', t.refunds_h) : ''}${step('Moyasar’s fees', -t.fee_h)}${step('VAT on the fees', -t.fee_vat_h)}${step('Transferred to us', t.net_h, true)}</tbody></table></div>
      <div class="card-b muted">${live ? `<span>Bank</span>: ${apBank(r.bank)} · ` : ''}${r.invoice_no ? `<span>Invoice</span> <span data-noi18n>${esc(r.invoice_no)}</span>, ${apDay(r.invoice_date)}: <span data-noi18n>${sar(r.invoice_net_h)} + ${sar(r.invoice_vat_h)} = ${sar(r.invoice_total_h)}</span>` : '<span>No invoice figures</span>'}</div></div>
    <div class="card"><div class="card-h"><h2>By card</h2></div><div class="tbl-wrap"><table class="t"><thead><tr><th>Card</th><th class="num">Payments</th><th class="num">Paid by customers</th><th class="num">Fee of each payment</th><th class="num">Fees with VAT</th><th class="num">Fees %</th></tr></thead><tbody>
      ${r.schemes.map((s) => `<tr><td>${apScheme(s.scheme)}</td><td class="num" data-noi18n>${s.n}</td><td class="num">${amt(s.amount_h)}</td><td class="num"><span dir="ltr" data-noi18n>1 SAR + ${(s.rate_bp / 100).toFixed(2).replace(/\.?0+$/, '')}%</span> <span class="muted">+ VAT</span></td><td class="num">${amt(s.fee_h + s.fee_vat_h)}</td><td class="num">${apPct(Math.round(((s.fee_h + s.fee_vat_h) * 10000) / s.amount_h))}</td></tr>`).join('')}</tbody></table></div></div>
    <div class="card"><div class="card-h"><h2>By branch</h2></div><div class="tbl-wrap"><table class="t"><thead><tr><th>Branch</th><th class="num">Payments</th><th class="num">Orders</th><th class="num">Given back</th><th class="num">Moyasar’s fees</th><th class="num">Fees %</th><th class="num">Transferred</th></tr></thead><tbody>
      ${r.branches.map((b) => `<tr><td data-noi18n>${esc(b.branch_name || '—')}</td><td class="num" data-noi18n>${b.n}</td><td class="num">${amt(b.sales_h)}</td><td class="num">${b.refunds ? amt(b.refunds_h) : '<span class="muted">—</span>'}</td><td class="num">${amt(b.fees_h)}</td><td class="num">${apPct(b.fee_bp)}</td><td class="num"><b>${amt(b.net_h)}</b></td></tr>`).join('')}</tbody></table></div>
      <div class="card-b muted">Moyasar rounds the VAT once on the invoice, so the branches can add up to a few halalas more or less than the transfer.</div></div>
    ${r.refunds.length ? `<div class="card"><div class="card-h"><h2>Given back to customers</h2><span class="muted">Moyasar charges a fee for giving money back too</span></div><div class="tbl-wrap"><table class="t"><thead><tr><th>When</th><th>Branch</th><th>Moyasar’s payment number</th><th class="num">Amount</th><th class="num">Fee with VAT</th></tr></thead><tbody>
      ${r.refunds.map((x) => `<tr><td class="nowrap">${apAt(x.paid_at)}</td><td data-noi18n>${esc(x.branch_name || '—')}</td><td data-noi18n style="overflow-wrap:anywhere">${esc(x.payment_id)}</td><td class="num">${amt(x.amount_h)}</td><td class="num">${amt(x.fees_h)}</td></tr>`).join('')}</tbody></table></div></div>` : ''}</div>`;
  const c = $('#apcancel', main);
  if (c) c.onclick = async () => {
    const v = await formModal({ title: 'Cancel this transfer', ok: 'Cancel transfer', note: '<p>For files added by mistake. The transfer stays on record and can be brought in again.</p>', fields: [{ name: 'reason', label: 'Why', required: true, full: true }], save: (x) => api('POST', `/api/app-payments/${r.id}/cancel`, x) });
    if (v) { toast('Transfer cancelled'); location.hash = apLink({}); }
  };
}

// ───────────────────────── the payments against the app's orders ─────────────────────────
const AP_STATE = { SAME: ['Same', 'b-DONE'], LESS: ['Moyasar has less', 'b-REJECTED'], MORE: ['Moyasar has more', 'b-REJECTED'], CHECK: ['Orders do not match', 'b-REJECTED'], OPEN: ['Day not complete yet', ''], NO_ORDERS: ['No LazyWait sales here', ''] };
const AP_ODD = { NO_ORDER: ['Paid, but no order found', 'b-REJECTED'], NO_PAYMENT: ['Marked as paid online, not in Moyasar', 'b-REJECTED'], KEPT: ['Order cancelled, money not given back', 'b-REJECTED'] };
async function apOrders(main, q, top) {
  const o = await GET('/api/app-payments/orders?' + qs({ from: q.from || '', to: q.to || '', branch: q.branch || '' }));
  if (o.empty) { main.innerHTML = top + `<div class="stack">${apNav('orders', true)}<div class="card"><div class="empty">Bring in a transfer from Moyasar first.</div></div></div>`; return; }
  const only = q.show !== 'all', t = o.totals, rows = only ? o.rows.filter((r) => !['SAME', 'OPEN'].includes(r.state)) : o.rows;
  const badge = ([l, c]) => `<span class="badge ${c}">${l}</span>`, show = (v) => apLink({ view: 'orders', from: o.from, to: o.to, branch: o.branch || '', show: v });
  main.innerHTML = top + `<div class="stack">${apNav('orders', true)}${lwPeriod({ branch: o.branch }, o, 'app')}
    <div class="muted"><span>Moyasar’s lists here end at</span> ${apAt(o.last_at)}</div>
    <div class="tiles">${apTile(sar(t.moyasar_h), 'Paid through Moyasar (SAR)', 'money-t')}${apTile(sar(t.lazywait_h), 'Paid online in LazyWait (SAR)', 'money-t')}${apTile(sar(t.diff_h), 'Difference (SAR)', `money-t ${t.diff_h ? 'hot' : ''}`)}${apTile(`<span dir="ltr" data-noi18n>${t.same} / ${t.days}</span>`, 'Branch days that are the same')}</div>
    ${o.odd.length ? `<div class="card"><div class="card-h"><h2>Orders and payments to look at</h2></div><div class="tbl-wrap"><table class="t"><thead><tr><th>When</th><th>Branch</th><th>What</th><th class="num">Amount</th><th>Order</th><th>Moyasar’s payment number</th></tr></thead><tbody>
      ${o.odd.map((x) => `<tr><td class="nowrap">${apAt(x.at)}</td><td data-noi18n>${esc(x.branch_name || '')}</td><td>${badge(AP_ODD[x.kind])}</td><td class="num">${amt(x.amount_h)}</td><td data-noi18n>${esc(x.order_number || '—')}</td><td data-noi18n style="overflow-wrap:anywhere">${esc(x.payment_id || '—')}</td></tr>`).join('')}</tbody></table></div></div>` : ''}
    <div class="card"><div class="card-h"><h2>By day</h2><div class="seg no-print"><a class="${only ? 'on' : ''}" href="${show('')}">Only differences</a><a class="${only ? '' : 'on'}" href="${show('all')}">All days</a></div></div>
      ${rows.length ? `<div class="tbl-wrap"><table class="t"><thead><tr><th>Day</th><th>Branch</th><th class="num">Payments</th><th class="num">Moyasar</th><th class="num" data-noi18n>LazyWait</th><th class="num">Difference</th><th>Result</th></tr></thead><tbody>
      ${rows.map((r) => `<tr><td class="nowrap">${apDay(r.date)}</td><td data-noi18n>${esc(r.branch_name || '')}</td><td class="num" data-noi18n>${r.n}</td><td class="num">${amt(r.moyasar_h)}</td><td class="num">${r.lazywait_h == null ? '<span class="muted">—</span>' : amt(r.lazywait_h)}</td><td class="num"><b>${r.diff_h == null ? '<span class="muted">—</span>' : r.diff_h ? amt(r.diff_h) : '<span class="muted">0.00</span>'}</b></td><td>${badge(AP_STATE[r.state])}</td></tr>`).join('')}</tbody></table></div>`
    : `<div class="empty">${o.rows.length ? 'No differences in this period.' : 'Nothing to compare in this period.'}</div>`}</div>
    <div class="muted"><span>Below zero: LazyWait marked more orders as paid online than Moyasar has transferred. The payment can still come with a later transfer; if it does not, ask LazyWait.</span>
      <span>Days here run from midnight to midnight, as in LazyWait’s daily totals. The service amount is left out.</span>${o.by_day ? ' <span>Where the orders themselves are not here, only the day’s totals are compared.</span>' : ''}</div></div>`;
  $('#lw-f', main).onsubmit = (e) => { e.preventDefault(); const v = Object.fromEntries(new FormData(e.target)); location.hash = apLink({ view: 'orders', ...v, show: q.show || '' }); };
}

// ───────────────────────── bringing in Moyasar's files ─────────────────────────
// Only these columns leave the browser: the list also has the customers' names, phones and emails, which are not needed.
const AP_COLS = ['payment_id', 'type', 'amount', 'net_amount', 'entity_fee', 'entity_tax', 'transaction_date', 'settlement_reference', 'currency', 'scheme', 'source', 'lw_basket_minor', 'lw_branch_id', 'vendorName'];
function apColumns(rows) {
  const heads = (rows[0] || []).map((h) => String(h).replace(/^\ufeff/, '').trim()), at = AP_COLS.map((c) => heads.indexOf(c)).filter((i) => i >= 0);
  return rows.map((r) => at.map((i) => r[i] ?? '')).map((r, i) => (i ? r : r.map((h) => h.replace(/^\ufeff/, '').trim())));
}
async function apImport(main, top) {
  const st = { body: null, names: [], sum: null };
  const draw = () => {
    const s = st.sum, x = s?.transfer, inv = s?.invoice;
    main.innerHTML = top + `<div class="stack">${apNav('import', state.me?.role !== 'ACCOUNTANT')}
      <div class="card card-b stack"><h3 style="margin:0"><span data-noi18n>1 · </span><span>Choose the files</span></h3>
        <div class="row nowrap"><label class="btn">${st.names.length ? 'Choose other files' : 'Choose files'}<input type="file" id="apfile" hidden multiple accept=".csv,.pdf,text/csv,application/pdf"></label>
          ${st.names.length ? `<b data-noi18n style="overflow-wrap:anywhere">${esc(st.names.join(', '))}</b>` : '<span class="muted">No file chosen yet</span>'}</div>
        <div class="muted">The two files of one transfer: the list of payments (CSV) and the invoice (PDF). Choose both together, or add the invoice later. The customers’ names, phones and emails in the list are not sent or kept.</div></div>
      ${s ? `<div class="card card-b stack" id="apres"><h3 style="margin:0"><span data-noi18n>2 · </span><span>Check, then bring in</span></h3>
        ${x ? `<div class="tiles">${apTile(`<span data-noi18n>${x.n}</span>`, 'Payments')}${apTile(sar(x.sales_h), 'App orders paid online (SAR)', 'money-t')}${apTile(sar(x.fees_h), 'Moyasar’s fees with VAT (SAR)', 'money-t')}${apTile(sar(x.net_h), 'Transferred to us (SAR)', 'money-t')}</div>
          <div class="muted"><span>From</span> ${apAt(x.first_at)} <span>to</span> ${apAt(x.last_at)}</div>` : '<div class="note"><span>The list of this transfer is already here. The invoice will be added to it.</span></div>'}
        ${inv ? (inv.readable ? `<div class="note"><span>Invoice</span> <span data-noi18n>${esc(inv.invoice_no)}</span>: <span data-noi18n>${sar(inv.total_h)}</span> <span>SAR</span></div>` : '<div class="note warn">The invoice PDF could not be read. It will be kept with the transfer, but not compared.</div>') : '<div class="note warn">No invoice chosen. You can add it later.</div>'}
        ${s.problems.length ? `<div class="note warn"><b>The file has problems and cannot be brought in:</b>${s.problems.slice(0, 20).map((p) => `<div>${esc(p)}</div>`).join('')}</div>` : ''}
        <div class="row"><div class="grow"></div><button class="btn primary" id="apgo" ${s.problems.length ? 'disabled' : ''}>Bring in</button></div></div>` : ''}</div>`;
    $('#apfile', main).onchange = async (e) => {
      const files = [...e.target.files]; if (!files.length) return;
      st.body = st.sum = null; st.names = [];
      try {
        const pdfs = files.filter((f) => /\.pdf$/i.test(f.name) || f.type === 'application/pdf'), lists = files.filter((f) => !pdfs.includes(f));
        if (pdfs.length > 1 || lists.length > 1) throw new Error('Choose the files of one transfer at a time: one list and one invoice');
        const body = {};
        if (lists[0]) {
          const sheet = (await SheetReader.read(lists[0])).find((s) => s.rows.length);
          if (!sheet) throw new Error('There is nothing to import in this file');
          if (sheet.truncated) throw new Error('The file has more than 5,000 rows, so it cannot be read here');
          body.rows = apColumns(sheet.rows); body.file_name = lists[0].name;
        }
        if (pdfs[0]) {
          if (pdfs[0].size > 3e6) throw new Error('The file is too large (at most 3 MB)');
          body.pdf = { data: await readAsData(pdfs[0]), file_name: pdfs[0].name };
        }
        st.sum = (await api('POST', '/api/app-payments/import', body)).summary;
        st.body = body; st.names = files.map((f) => f.name); state.dirty = true;
      } catch (err) { state.dirty = false; toast(err.message, true); }
      draw(); $('#apres', main)?.scrollIntoView({ behavior: 'smooth' });
    };
    const go = $('#apgo', main);
    if (go) go.onclick = () => busy(go, async () => {
      const r = await api('POST', '/api/app-payments/import', { ...st.body, confirm: true });
      state.dirty = false; toast('Moyasar’s files brought in'); location.hash = apLink({ id: r.id });
    });
  };
  draw();
}
