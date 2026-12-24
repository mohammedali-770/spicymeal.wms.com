'use strict';
/* SpicyMeal ERP — Locate invoices: what the Locate delivery app charges each branch, as a share of sales, checked against the agreed
   deal, the month before, the other branches and our own tills. The server reads the PDF and does the checks (src/locate.js).
   Helpers: finance.js (sar, formModal, opt…), hr.js (hrCard, hrTable, hrKv, readAsData), ledger.js (amt). */

const locPct = (bp) => (bp === null || bp === undefined ? '—' : `<span data-noi18n>${(bp / 100).toLocaleString('en-US', { maximumFractionDigits: 1 })}%</span>`);
const locRate = (bp) => (bp === null || bp === undefined ? '—' : `<span data-noi18n>${(bp / 100).toLocaleString('en-US', { maximumFractionDigits: 2 })}%</span>`);
const locMonth = (m) => `<span>${esc(monthName(m))}</span>`;
const locName = (s) => `<span data-noi18n>${esc(s)}</span>`;
// each check: what it is, what to do about it
const LOC_CHECK = {
  SALES_RATE: ['Sales commission is higher than the agreed deal', 'Ask Locate to correct it.'],
  PAID_RATE: ['Commission on paid orders is higher than the agreed deal', 'Ask Locate to correct it.'],
  LINE_MATH: ['The commission is more than its own percentage gives', 'Ask Locate to correct it.'],
  SALES_BASE: ['Sales commission is charged on more than the orders before VAT', 'Ask Locate to correct it.'],
  PAID_BASE: ['Commission is charged on more than the orders paid in the app', 'Ask Locate to correct it.'],
  DELIVERY_OVER: ['Delivery offers cost more than the agreed limit', 'Ask Locate to correct it.'],
  SUBTOTAL: ['The total before VAT is more than its lines add up to', 'Ask Locate to correct it.'],
  SUBTOTAL_LESS: ['The total before VAT is less than its lines add up to', 'A discount may be missing from the lines.'],
  SALES_UP: ['Sales commission went up since the invoice before', 'Ask Locate why it changed.'],
  PAID_UP: ['Commission on paid orders went up since the invoice before', 'Ask Locate why it changed.'],
  SALES_BRANCH: ['Another branch pays a lower sales commission this month', 'Ask Locate for the same rate.'],
  PAID_BRANCH: ['Another branch pays a lower commission on paid orders this month', 'Ask Locate for the same rate.'],
  DELIVERY_UP: ['Delivery offers take a bigger share of sales than the invoice before', 'Check which offers were running.'],
  NEW_CHARGE: ['A kind of charge we have not seen before', 'Ask Locate what it is.'],
  OTHER_CHARGES: ['Other charges', 'Ask Locate what each one was for.'],
  VAT: ['VAT is not 15% of the total before VAT', 'Ask Locate to correct it.'],
  TOTAL: ['The total is not the amount before VAT plus VAT', 'Ask Locate to correct it.'],
  STATEMENT: ['The balance statement does not add up', 'Ask Locate what is still open.'],
  TRANSFERS: ['The transfers listed do not add up to the amount sent to us', 'Check the bank statement.'],
  TILLS: ['Locate counts more orders than our tills', 'Ask Locate for the list of orders. Delivery fees paid by customers can be one reason.'],
};
const LOC_FOLLOW = { ASKED: ['Asked Locate', 'b-SUBMITTED'], SETTLED: ['Settled', 'b-RECEIVED'] };
const locFollow = (s) => (s ? `<span class="badge ${LOC_FOLLOW[s][1]}">${LOC_FOLLOW[s][0]}</span>` : '');
const locState = (r) => {
  const ask = r.checks.filter((c) => c.level === 'ASK').length;
  return (r.over_h ? `<span class="badge b-REJECTED">Overcharged</span> ${amt(r.over_h)}` : ask ? `<span class="badge b-REORDER">To ask</span> <span class="muted" data-noi18n>${ask}</span>` : '<span class="badge b-RECEIVED">Fine</span>') + (r.followup ? ` ${locFollow(r.followup)}` : '');
};

async function locDealForm(v = {}) {
  const out = await formModal({ title: 'The deal with Locate', ok: 'Save deal', note: '<p class="muted">Each invoice is checked against the newest deal that had started by its month.</p>', fields: [
    { name: 'from_month', label: 'From month', type: 'month', value: v.from_month || monthNow(), required: true },
    { name: 'sales', label: 'Sales commission (% of sales before VAT)', value: v.sales_bp == null ? '' : v.sales_bp / 100, required: true, attrs: 'inputmode="decimal"' },
    { name: 'paid', label: 'Commission on orders paid in the app (%)', value: v.paid_bp == null ? '' : v.paid_bp / 100, required: true, attrs: 'inputmode="decimal"' },
    { name: 'delivery_max', label: 'Most that delivery offers may cost (% of sales before VAT, optional)', value: v.delivery_max_bp == null ? '' : v.delivery_max_bp / 100, attrs: 'inputmode="decimal"' },
    { name: 'note', label: 'What was agreed (for example: we do not sign with other delivery apps)', type: 'textarea', value: v.note || '', full: true }],
    save: (x) => api('POST', '/api/locate/deals', x) });
  if (out) { toast('Deal saved'); router(); }
}

async function LocateInvoices(main, _p, q) {
  const o = await GET('/api/locate?' + qs({ month: q.month || '' }));
  const t = o.totals, d = o.deal;
  const tile = (v, l, hot) => `<div class="card tile money-t ${hot ? 'hot' : ''}"><div class="v">${v}</div><div class="l">${l}</div></div>`;
  main.innerHTML = head('Locate Invoices', 'What Locate charges each branch, as a share of sales, and where it charged too much', '<a class="btn primary" href="#/locate/add">Add invoices</a>' + (o.months.length ? exportBtns() : '')) + `<div class="stack">
    ${o.months.length ? filterForm('locf', `<label class="f">Month<select class="input" name="month">${[...new Set([o.month, ...o.months])].map((m) => opt(m, monthName(m), o.month)).join('')}</select></label>`) : ''}
    ${o.months.length ? `<div class="tiles">
      ${tile(sar(t.orders_h), 'Orders through Locate, with VAT (SAR)')}
      ${tile(sar(t.fees_h), 'Charged by Locate, before VAT (SAR)')}
      ${tile(locPct(t.all_in_bp), 'All charges, share of sales')}
      ${tile(locPct(t.commission_bp), 'Both commissions, share of sales')}
      ${tile(locPct(t.delivery_bp), 'Delivery offers, share of sales')}
      ${tile(sar(t.over_h), 'Overcharged (SAR)', t.over_h > 0)}
      ${tile(`<span data-noi18n>${t.asks}</span>`, 'Things to ask Locate', t.asks > 0)}
    </div>` : ''}
    ${!d && o.months.length ? '<div class="note warn"><span>No agreed deal is saved for this month, so a rate is compared with the invoice before and with the other branches only.</span></div>' : ''}
    ${hrCard(o.months.length ? `<span>By branch</span> · ${locMonth(o.month)}` : 'Invoices', hrTable(['Branch', 'Invoice', 'Orders, with VAT', 'Sales commission', 'Paid orders commission', 'Delivery offers', 'Other charges', 'Total before VAT', 'Share of sales', 'Check'],
      o.rows.map((r) => `<tr class="click" data-href="#/locate/${r.id}"><td><b>${locName(r.branch_name)}</b></td><td class="code" data-noi18n>${esc(r.locate_no)}</td><td class="num">${amt(r.orders_h)}</td>
        <td class="num">${amt(r.figures.sales_h)}<div class="muted">${locRate(r.figures.sales_bp)}</div></td><td class="num">${amt(r.figures.paid_h)}<div class="muted">${locRate(r.figures.paid_bp)}</div></td>
        <td class="num">${amt(r.figures.delivery_h)}<div class="muted">${locPct(r.figures.delivery_bp)}</div></td><td class="num">${amt(r.figures.other_h)}</td>
        <td class="num"><b>${amt(r.figures.fees_h)}</b></td><td class="num"><b>${locPct(r.figures.all_in_bp)}</b></td><td>${locState(r)}</td></tr>`),
      'No Locate invoices yet. Press Add invoices and choose the PDFs.'))}
    ${o.missing.length && o.rows.length ? `<div class="note"><span>No invoice this month for</span>: ${o.missing.map(locName).join(', ')}</div>` : ''}
    ${o.trend.length ? hrCard('Month by month', hrTable(['Month', 'Invoices', 'Orders, with VAT', 'Commissions', 'Delivery offers', 'Other charges', 'Total before VAT', 'Share of sales'], o.trend.map((m) => `<tr class="click" data-href="#/locate?month=${m.month}"><td>${locMonth(m.month)}</td><td class="num" data-noi18n>${m.invoices}</td><td class="num">${amt(m.orders_h)}</td>
      <td class="num">${amt(m.sales_h + m.paid_h)}<div class="muted">${locPct(m.commission_bp)}</div></td><td class="num">${amt(m.delivery_h)}<div class="muted">${locPct(m.delivery_bp)}</div></td><td class="num">${amt(m.other_h)}</td><td class="num"><b>${amt(m.fees_h)}</b></td><td class="num"><b>${locPct(m.all_in_bp)}</b></td></tr>`))) : ''}
    ${hrCard('The deal with Locate', hrTable(['From', 'Sales commission', 'Paid orders commission', 'Delivery offers up to', 'What was agreed', ''], o.deals.map((x) => `<tr><td>${locMonth(x.from_month)}${d && d.id === x.id ? ' <span class="badge b-ACCEPTED">Used for this month</span>' : ''}</td><td class="num">${locRate(x.sales_bp)}</td><td class="num">${locRate(x.paid_bp)}</td>
      <td class="num">${x.delivery_max_bp === null ? '<span class="muted">No limit</span>' : locRate(x.delivery_max_bp)}</td><td data-noi18n>${esc(x.note || '')}</td><td>${o.can.keep ? `<div class="row no-print"><button class="btn sm" data-dedit="${x.id}">Edit</button><button class="btn sm ghost" data-dgone="${x.id}">Withdraw</button></div>` : ''}</td></tr>`),
      'No deal saved yet. When you know the agreed percentages, save them here and every invoice is checked against them.'), o.can.keep ? '<button class="btn sm" id="locdeal">Add a deal</button>' : '')}
    <div class="muted">Every share is of the orders before VAT. “Overcharged” is only what the invoice itself or the agreed deal proves; the rest are questions for Locate. Nothing here is booked to the books.</div></div>`;
  if (o.months.length) onFilter(main, 'locf', '#/locate');
  clickRows(main);
  wireExport(main, `locate-${o.month}`, () => [{ name: 'By branch', header: ['Branch', 'Invoice', 'Month', 'Orders with VAT SAR', 'Orders before VAT SAR', 'Sales commission SAR', 'Sales commission %', 'Paid orders commission SAR', 'Paid orders commission %', 'Delivery offers SAR', 'Other charges SAR', 'Total before VAT SAR', 'Share of sales %', 'Overcharged SAR', 'To ask Locate'],
    rows: o.rows.map((r) => [r.branch_name, r.locate_no, r.period, sarNum(r.orders_h), sarNum(r.figures.net_h), sarNum(r.figures.sales_h), (r.figures.sales_bp ?? 0) / 100, sarNum(r.figures.paid_h), (r.figures.paid_bp ?? 0) / 100, sarNum(r.figures.delivery_h), sarNum(r.figures.other_h), sarNum(r.figures.fees_h), (r.figures.all_in_bp ?? 0) / 100, sarNum(r.over_h), r.checks.filter((c) => c.level === 'ASK').map((c) => LOC_CHECK[c.code][0]).join('; ')]) },
  { name: 'Month by month', header: ['Month', 'Invoices', 'Orders with VAT SAR', 'Commissions SAR', 'Delivery offers SAR', 'Other charges SAR', 'Total before VAT SAR', 'Share of sales %'],
    rows: o.trend.map((m) => [m.month, m.invoices, sarNum(m.orders_h), sarNum(m.sales_h + m.paid_h), sarNum(m.delivery_h), sarNum(m.other_h), sarNum(m.fees_h), (m.all_in_bp ?? 0) / 100]) }]);
  if (!o.can.keep) return;
  $('#locdeal', main).onclick = () => locDealForm();
  $$('[data-dedit]', main).forEach((b) => { b.onclick = () => locDealForm(o.deals.find((x) => String(x.id) === b.dataset.dedit)); });
  $$('[data-dgone]', main).forEach((b) => { b.onclick = async () => {
    if (!await modal({ title: 'Withdraw this deal?', body: 'Invoices are no longer checked against it. It stays on record.', ok: 'Withdraw', okClass: 'danger' })) return;
    try { await api('POST', `/api/locate/deals/${b.dataset.dgone}/withdraw`); toast('Deal withdrawn'); router(); } catch (e) { toast(e.message, true); }
  }; });
}

// ───────────────────────── adding invoices ─────────────────────────
// Several PDFs at once (one per branch). Each is read by the server first; nothing is saved until Save is pressed.
async function LocateAdd(main) {
  const o = await GET('/api/locate');
  const list = []; // {name, data, read, branch_id, error, saved}
  const brs = [['', 'Choose the branch'], ...o.branches.map((b) => [b.id, b.branch_name])];
  const ready = (x) => x.read?.readable && !x.read.saved_id && x.branch_id && !x.saved;
  const typeIn = async (x) => {
    const num = (name, label, required = true, value = '') => ({ name, label, required, value, attrs: 'inputmode="decimal"' });
    const v = await formModal({ title: 'Type a Locate invoice', ok: 'Save invoice', note: '<p class="muted">Copy the figures from the invoice. Amounts in SAR.</p>', fields: [
      { name: 'branch_id', label: 'Branch', options: brs, value: x?.branch_id, required: true }, { name: 'period', label: 'Month', type: 'month', required: true, value: x?.read?.period || '' },
      { name: 'locate_no', label: 'Invoice number (for example R123456)', required: true, value: x?.read?.locate_no || '' }, { name: 'issue_date', label: 'Invoice date', type: 'date', value: x?.read?.issue_date || '' },
      num('orders', 'Total orders value, with VAT'), num('online', 'Of which paid online (empty = all)', false),
      num('sales_amount', 'Sales commission'), num('sales_rate', 'Sales commission %', false), num('paid_amount', 'Paid orders commission'), num('paid_rate', 'Paid orders commission %', false),
      num('delivery_amount', 'Delivery offers', false), num('other_amount', 'Other charges', false), num('subtotal', 'Total before VAT'), num('vat', 'VAT'), num('total', 'Total with VAT')],
      save: async (f) => { const r = await api('POST', '/api/locate/invoices', { ...f, typed: true, data: x?.data, file_name: x?.name }); location.hash = `#/locate/${r.id}`; } });
    if (v) toast('Invoice saved');
  };
  const draw = () => {
    const n = list.filter(ready).length;
    main.innerHTML = head('Add Locate Invoices', 'Choose the PDFs Locate sent, one per branch. Nothing is saved until you press Save.', '<a class="btn" href="#/locate">Back to Locate invoices</a>') + `<div class="stack">
      <div class="card card-b"><div class="row"><label class="btn primary" style="cursor:pointer"><span>${list.length ? 'Choose more PDFs' : 'Choose PDFs'}</span><input type="file" id="locfile" multiple hidden accept=".pdf,application/pdf"></label><button class="btn" id="loctype">Type an invoice instead</button></div></div>
      ${list.length ? hrCard('Read from the PDFs', hrTable(['File', 'Branch', 'Month', 'Invoice', 'Orders, with VAT', 'Total before VAT', 'Share of sales', ''], list.map((x, i) => {
        const r = x.read, ok = r?.readable;
        const state = x.saved ? '<span class="badge b-RECEIVED">Saved</span>' : x.error ? `<span class="neg">${esc(x.error)}</span>` : !r ? '<span class="muted">Reading…</span>'
          : r.saved_id ? `<a href="#/locate/${r.saved_id}">Already saved</a>` : ok ? (x.branch_id ? '<span class="badge b-ACCEPTED">Ready</span>' : '<span class="badge b-REORDER">Choose the branch</span>')
            : `<div class="neg">This PDF could not be read.</div><button class="btn sm" data-type="${i}">Type it in</button>`;
        return `<tr><td>${locName(x.name)}${r?.locate_branch ? `<div class="muted" data-noi18n>${esc(r.locate_branch)}</div>` : ''}</td>
          <td>${ok && !r.saved_id && !x.saved ? `<select class="input" data-br="${i}">${brs.map(([v, l]) => opt(v, l, x.branch_id)).join('')}</select>` : locName(o.branches.find((b) => b.id === Number(x.branch_id))?.branch_name || '')}</td>
          <td>${r?.period ? locMonth(r.period) : ''}</td><td class="code" data-noi18n>${esc(r?.locate_no || '')}</td><td class="num">${ok ? amt(r.orders_h) : ''}</td><td class="num">${ok ? amt(r.subtotal_h) : ''}</td><td class="num">${ok ? `<b>${locPct(r.figures.all_in_bp)}</b>` : ''}</td><td>${state}</td></tr>`;
      }))) : ''}
      ${list.length ? `<div class="row"><div class="grow"></div><button class="btn primary" id="locsave" ${n ? '' : 'disabled'}><span>Save invoices</span> <span data-noi18n>(${n})</span></button></div>` : ''}</div>`;
    $('#locfile', main).onchange = async (e) => {
      const files = [...e.target.files], added = files.map((f) => ({ name: f.name, file: f }));
      list.push(...added); draw();
      for (const x of added) {
        try {
          if (x.file.size > 3e6) throw new Error('The file is too large (at most 3 MB)');
          x.data = await readAsData(x.file);
          x.read = await api('POST', '/api/locate/read', { data: x.data, file_name: x.name });
          x.branch_id = x.read.branch_id || '';
          if (x.read.locate_no && list.some((y) => y !== x && y.read?.locate_no === x.read.locate_no && !y.error)) { x.error = 'This invoice was chosen twice'; x.read = null; }
        } catch (err) { x.error = err.message; }
        if (!main.isConnected || !location.hash.startsWith('#/locate/add')) return; // the person has moved on
        draw();
      }
    };
    $('#loctype', main).onclick = () => typeIn(null);
    $$('[data-type]', main).forEach((b) => { b.onclick = () => typeIn(list[Number(b.dataset.type)]); });
    $$('[data-br]', main).forEach((s) => { s.onchange = () => { list[Number(s.dataset.br)].branch_id = s.value; draw(); }; });
    const save = $('#locsave', main);
    if (save) save.onclick = () => busy(save, async () => {
      const todo = list.filter(ready);
      for (const x of todo) { try { await api('POST', '/api/locate/invoices', { data: x.data, file_name: x.name, branch_id: x.branch_id }); x.saved = true; } catch (err) { x.error = err.message; } }
      const done = todo.filter((x) => x.saved);
      if (done.length) toast('Invoices saved');
      if (done.length && list.every((x) => x.saved || x.read?.saved_id)) location.hash = `#/locate?month=${done[0].read.period}`; else draw();
    });
  };
  draw();
}

// ───────────────────────── one invoice ─────────────────────────
async function LocateInvoice(main, p) {
  const r = await GET('/api/locate/invoices/' + p.id);
  const f = r.figures, live = r.status === 'SAVED', st = r.statement;
  const share = (l) => (f.net_h ? Math.round((l.amount_h * 10000) / f.net_h) : null);
  const over = r.checks.filter((c) => c.level === 'OVER'), ask = r.checks.filter((c) => c.level === 'ASK');
  const why = (c) => [
    c.charged_bp !== undefined ? `<span>Charged</span> ${locRate(c.charged_bp)}` : '', c.agreed_bp !== undefined ? `<span>it should be</span> ${locRate(c.agreed_bp)}` : '',
    c.was_bp !== undefined ? `<span>${c.was_period ? 'before it was' : 'the lowest is'}</span> ${locRate(c.was_bp)}${c.was_period ? ` (${locMonth(c.was_period)})` : ''}` : '',
    c.right_h !== undefined ? `<span>Locate says</span> ${amt(c.charged_h)}` : '', c.right_h !== undefined ? `<span>${c.code === 'TILLS' ? 'our tills say' : 'it should be'}</span> ${amt(c.right_h)}` : '',
    c.line && c.code === 'NEW_CHARGE' ? locName(c.line) : '', ...(c.names || []).map(locName)].filter(Boolean).join(' · ');
  const checks = (list) => hrTable(['What', 'Details', 'Amount (SAR)', 'What to do'], list.map((c) => `<tr><td><b>${LOC_CHECK[c.code][0]}</b></td><td>${why(c)}</td><td class="num"><b>${c.amount_h === null ? '—' : amt(c.amount_h)}</b></td><td>${LOC_CHECK[c.code][1]}</td></tr>`));
  main.innerHTML = head(`<span data-noi18n>${esc(r.branch_name)}</span> · ${locMonth(r.period)}`, `<span>Locate invoice</span> <span data-noi18n>${esc(r.locate_no)}</span>${r.issue_date ? ` · ${fmtDate(r.issue_date)}` : ''}`,
    `<a class="btn" href="#/locate?month=${r.period}">Back to Locate invoices</a>` + (r.has_file ? `<a class="btn" href="/api/locate/invoices/${r.id}/file" target="_blank" rel="noopener">Open the PDF</a>` : '') + (live ? '<button class="btn" id="locfu">Follow up</button>' : '')
      + (live && r.can.keep ? `${r.deal || f.sales_bp === null || f.paid_bp === null ? '' : '<button class="btn" id="locuse">Use these rates as the deal</button>'}<button class="btn ghost" id="loccancel">Cancel invoice</button>` : '')) + `<div class="stack">
    ${live ? '' : `<div class="note bad"><b>Cancelled</b>: <span data-noi18n>${esc(r.cancel_reason || '')}</span></div>`}
    <div class="tiles">
      <div class="card tile money-t"><div class="v">${sar(r.orders_h)}</div><div class="l">Orders through Locate, with VAT (SAR)</div></div>
      <div class="card tile money-t"><div class="v">${sar(f.net_h)}</div><div class="l">Orders before VAT (SAR)</div></div>
      <div class="card tile money-t"><div class="v">${sar(f.fees_h)}</div><div class="l">Charged by Locate, before VAT (SAR)</div></div>
      <div class="card tile money-t"><div class="v">${locPct(f.all_in_bp)}</div><div class="l">All charges, share of sales</div></div>
      <div class="card tile money-t ${r.over_h ? 'hot' : ''}"><div class="v">${sar(r.over_h)}</div><div class="l">Overcharged (SAR)</div></div></div>
    ${r.followup ? `<div class="note">${locFollow(r.followup)} <span data-noi18n>${esc(r.followup_note || '')}</span></div>` : ''}
    ${over.length ? hrCard('Overcharged', checks(over)) : ''}
    ${ask.length ? hrCard('To ask Locate', checks(ask)) : ''}
    ${r.checks.length ? '' : '<div class="note"><span>Nothing to question on this invoice.</span></div>'}
    ${hrCard('What Locate charged', hrTable(['Charge', 'Charged on', 'Rate on the invoice', 'Amount (SAR)', 'Share of sales', ...(r.prev ? ['Invoice before'] : [])], [...r.lines.map((l) => {
      const was = r.prev && { SALES: r.prev.figures.sales_h, PAID: r.prev.figures.paid_h, DELIVERY: r.prev.figures.delivery_h, OTHER: r.prev.figures.other_h }[l.kind];
      return `<tr><td>${locName(l.label)}</td><td class="num">${l.rate_bp === null ? '—' : amt(l.base_h)}</td><td class="num">${locRate(l.rate_bp)}</td><td class="num">${amt(l.amount_h)}</td><td class="num">${locPct(share(l))}</td>${r.prev ? `<td class="num">${was === undefined ? '—' : `${amt(was)}<div class="muted">${locPct(r.prev.figures.net_h ? Math.round((was * 10000) / r.prev.figures.net_h) : null)}</div>`}</td>` : ''}</tr>`;
    }), `<tr class="total"><td><b>Total before VAT</b></td><td></td><td></td><td class="num"><b>${amt(r.subtotal_h)}</b></td><td class="num"><b>${locPct(f.all_in_bp)}</b></td>${r.prev ? `<td class="num">${amt(r.prev.figures.fees_h)}<div class="muted">${locPct(r.prev.figures.all_in_bp)}</div></td>` : ''}</tr>`,
    `<tr><td>VAT</td><td></td><td></td><td class="num">${amt(r.vat_h)}</td><td></td>${r.prev ? '<td></td>' : ''}</tr>`, `<tr><td><b>Total with VAT</b></td><td></td><td></td><td class="num"><b>${amt(r.total_h)}</b></td><td></td>${r.prev ? '<td></td>' : ''}</tr>`]))}
    <div class="card card-b"><div class="form-grid">
      ${r.can.keep ? hrKv('Paid through Locate at our tills, with VAT', r.till ? `${amt(r.till.total_h)} · <span data-noi18n>${r.till.orders}</span> <span>orders</span>` : '<span class="muted">No complete till sales for this branch and month</span>') : ''}
      ${st ? hrKv('Balance before', amt(st.previous_h)) + hrKv('Orders paid in the app', amt(st.paid_orders_h)) + hrKv('Sent to our bank', amt(st.transferred_h)) + hrKv('Still open', amt(st.payable_h)) : ''}
      ${hrKv('Added by', `<span data-noi18n>${esc(r.created_by_name)}</span> · ${fmtTime(r.created_at)} · ${r.read_from === 'PDF' ? '<span>read from the PDF</span>' : '<span>typed by hand</span>'}`)}</div></div>
    ${r.charges.length ? hrCard('Inside other charges', hrTable(['Charge', 'How many', 'Amount (SAR)'], r.charges.map((c) => `<tr><td>${locName(c.label)}</td><td class="num" data-noi18n>${c.count}</td><td class="num">${amt(c.amount_h)}</td></tr>`))) : ''}
    ${r.transactions.length ? hrCard('Transfers and charges Locate lists', hrTable(['Reference', 'Type', 'Amount (SAR)'], r.transactions.map((t) => `<tr><td class="code" data-noi18n>${esc(t.ref)}</td><td>${{ transfer: 'Transfer to us', charge: 'Charge' }[t.type] || locName(t.type)}</td><td class="num">${amt(t.amount_h)}</td></tr>`))) : ''}
    ${hrCard('History', hrTable(['When', 'Who', 'What'], r.history.map((x) => `<tr><td>${fmtTime(x.at)}</td><td data-noi18n>${esc(x.by_name || '')}</td><td data-noi18n>${esc(x.summary)}</td></tr>`)))}</div>`;
  if (!live) return;
  $('#locfu', main).onclick = async () => {
    const v = await formModal({ title: 'Follow up with Locate', fields: [{ name: 'followup', label: 'Where it stands', value: r.followup || '', options: [['', 'Not asked yet'], ['ASKED', 'Asked Locate'], ['SETTLED', 'Settled']] }, { name: 'note', label: 'Note', type: 'textarea', value: r.followup_note || '', full: true }], save: (x) => api('PUT', `/api/locate/invoices/${r.id}/followup`, x) });
    if (v) { toast('Saved'); router(); }
  };
  if ($('#locuse', main)) $('#locuse', main).onclick = () => locDealForm({ from_month: r.period, sales_bp: f.sales_bp, paid_bp: f.paid_bp });
  if ($('#loccancel', main)) $('#loccancel', main).onclick = async () => {
    const v = await formModal({ title: 'Cancel this invoice', ok: 'Cancel invoice', note: '<p>For an invoice added by mistake. It stays on record and can be added again.</p>', fields: [{ name: 'reason', label: 'Why', required: true, full: true }], save: (x) => api('POST', `/api/locate/invoices/${r.id}/cancel`, x) });
    if (v) { toast('Invoice cancelled'); location.hash = `#/locate?month=${r.period}`; }
  };
}
