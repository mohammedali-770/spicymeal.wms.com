'use strict';
/* SpicyMeal ERP — Company Sales: the companies we are trying to sell to, from the first contact to the invoice. Each one has
   an owner, a stage and a next day to follow up. A quote is of cooked meals or of goods; once the company accepts it, accounts
   choose the customer and issue the invoice (meals), or the manager records a direct sale (goods).
   Names, notes and what the company asked for are shown exactly as typed (data-noi18n). */

const CB_STAGE = { NEW: ['New', ''], TALKING: ['Talking', 'b-DISPATCHED'], QUOTED: ['Quote given', 'b-SUBMITTED'], WON: ['Won', 'b-RECEIVED'], LOST: ['Lost', 'b-REJECTED'] };
const CB_QUOTE = { PRICE_APPROVAL: ['Price waiting for the CFO', 'b-SUBMITTED'], READY: ['Ready to give', 'b-ACCEPTED'], REJECTED: ['Price rejected', 'b-REJECTED'], SENT: ['Given to the company', 'b-DISPATCHED'], ACCEPTED: ['Accepted', 'b-RECEIVED'], REFUSED: ['Not accepted', 'b-REJECTED'], REPLACED: ['Replaced', 'b-DRAFT'], CANCELLED: ['Cancelled', 'b-DRAFT'] };
const CB_KIND = { MEALS: 'Cooked meals', GOODS: 'Goods from the warehouse or factory' };
const CB_NOTE = { CALL: 'Phone call', VISIT: 'Visit', MESSAGE: 'Message', NOTE: 'Note', QUOTE: 'Quote made', SENT: 'Quote given to the company', WON: 'Quote accepted', LOST: 'Lost', REOPENED: 'Opened again', INVOICE: 'Invoice issued', SALE: 'Direct sale recorded', UNDONE: 'Answer taken back' };
const cbBadge = (map, s) => `<span class="badge ${map[s]?.[1] || ''}">${map[s]?.[0] || esc(s)}</span>`;
const cbName = (s) => `<span data-noi18n dir="auto">${esc(s)}</span>`;
/** The size behind a meal's name, "(4 pieces)", keeps its own direction inside an Arabic name. */
const cbMeal = (s) => `<span data-noi18n dir="auto">${esc(s).replace(/\(([^()]+)\)$/, '(<bdi>$1</bdi>)')}</span>`;
const cbNext = (l) => (l.next_date ? `<span class="${l.late ? 'neg' : ''}" data-noi18n>${fmtDate(l.next_date)}</span>${l.late ? ' <span class="badge b-REJECTED">Late</span>' : l.due ? ' <span class="badge b-SUBMITTED">Today</span>' : ''}` : '<span class="muted">—</span>');
const cbNextFields = (l) => [{ name: 'next_date', label: 'Follow up on', type: 'date', required: true, value: l?.next_date && l.next_date >= state.me.today ? l.next_date : addDays(state.me.today, 1), attrs: `min="${state.me.today}"` },
  { name: 'next_step', label: 'Next step', value: l?.next_step || '', placeholder: 'For example: call about the quote', attrs: 'maxlength="200"' }];

function cbLeadForm(l, owners) {
  return formModal({ title: l ? 'Change this lead' : 'New lead', fields: [
    { name: 'company', label: 'Company', value: l?.company, required: true, attrs: 'maxlength="120" dir="auto"' }, { name: 'contact_name', label: 'Contact person', value: l?.contact_name, attrs: 'maxlength="120" dir="auto"' },
    { name: 'phone', label: 'Phone', type: 'tel', value: l?.phone, attrs: 'maxlength="30"' }, { name: 'email', label: 'Email', type: 'email', value: l?.email, attrs: 'maxlength="120"' },
    { name: 'wants', label: 'What they need', type: 'textarea', value: l?.wants, required: true, full: true, attrs: 'maxlength="500" dir="auto"' },
    { name: 'value', label: 'Expected value before VAT (SAR)', value: l ? sarIn(l.value_h) : '', attrs: 'inputmode="decimal"' }, { name: 'source', label: 'How they reached us', value: l?.source, attrs: 'maxlength="120" dir="auto"' },
    { name: 'owner_id', label: 'Who follows up', value: l?.owner_id || state.me.id, options: (l && !owners.some((o) => o.id === l.owner_id) ? [{ id: l.owner_id, name: l.owner_name }, ...owners] : owners).map((o) => [String(o.id), o.name]) }, ...(l ? [] : cbNextFields())],
  save: async (v) => {
    const r = await api(l ? 'PUT' : 'POST', l ? `/api/company-sales/${l.id}` : '/api/company-sales', v);
    toast(l ? 'Lead saved' : 'Lead added');
    if (l && !r.gone) router(); else location.hash = r.gone ? '#/company-sales' : `#/company-sales/${r.id}`;
  } });
}

// ───────────────────────── the list ─────────────────────────
async function CompanySales(main, _p, q) {
  const d = await GET('/api/company-sales?' + qs({ stage: q.stage || '', owner: q.owner || '', q: q.q || '' })), t = d.totals, mkt = state.me.role === 'MARKETING';
  const tabs = [['OPEN', 'Open'], ...Object.entries(CB_STAGE).map(([k, [l]]) => [k, l]), ...(d.counts.PRICE || d.stage === 'PRICE' ? [['PRICE', 'Price waiting for the CFO']] : []), ...(d.counts.ACCOUNTS || d.stage === 'ACCOUNTS' ? [['ACCOUNTS', 'Waiting for accounts']] : []), ['ALL', 'All']];
  const tile = (v, l, hot) => `<div class="card tile ${hot ? 'hot' : ''} ${String(v).length > 5 ? 'money-t' : ''}"><div class="v" data-noi18n>${v}</div><div class="l">${l}</div></div>`;
  main.innerHTML = head('Company Sales', 'Companies that may order meals or goods from us, from the first contact to the invoice',
    `${d.can.edit ? '<button class="btn primary" id="cb-new">New lead</button>' : ''}${mkt ? '' : '<a class="btn" href="#/direct-sales">Direct Sales</a>'}${exportBtns(false)}`) + `<div class="stack">
    <div class="tiles">${tile(t.open, 'Open leads')}${tile(t.due, 'To follow up today or late', t.due)}${tile(sar(t.open_value_h), 'Open leads, before VAT (SAR)')}${tile(sar(t.won_month_h), 'Won this month, before VAT (SAR)')}
      ${tile(t.closed_90 ? `${Math.round((t.won_90 / t.closed_90) * 100)}%` : '—', 'Won out of all closed, last 90 days')}</div>
    <div class="seg no-print">${tabs.map(([k, l]) => `<a class="${d.stage === k ? 'on' : ''}" href="#/company-sales?${qs({ stage: k, owner: q.owner || '', q: q.q || '' })}"><span>${l}</span> <span data-noi18n>${n0(d.counts[k])}</span></a>`).join('')}</div>
    ${filterForm('cbf', `<input type="hidden" name="stage" value="${d.stage}"><label class="f">Who follows up<select class="input" name="owner" data-noi18n>${opt('', tr('Everyone'), q.owner)}${d.owners.map((o) => opt(o.id, o.name, q.owner)).join('')}</select></label>
      <label class="f grow">Search<input class="input" name="q" value="${esc(q.q || '')}" placeholder="Company or number"></label>`)}
    <div class="card"><div class="tbl-wrap"><table class="t"><thead><tr><th>Company</th><th>What they need</th><th>Stage</th><th>Follow up on</th><th>Who follows up</th><th class="num">Before VAT (SAR)</th></tr></thead><tbody>
    ${d.rows.map((l) => `<tr class="click" data-href="#/company-sales/${l.id}"><td><b>${cbName(l.company)}</b><div class="code" data-noi18n>${esc(l.number)}</div></td><td>${cbName(l.wants.length > 80 ? `${l.wants.slice(0, 80)}…` : l.wants)}</td>
      <td>${cbBadge(CB_STAGE, l.stage)}${l.quote?.status === 'PRICE_APPROVAL' ? `<div class="muted small">${CB_QUOTE.PRICE_APPROVAL[0]}</div>` : ''}</td><td>${cbNext(l)}${l.next_step ? `<div class="muted small">${cbName(l.next_step)}</div>` : ''}</td><td>${cbName(l.owner_name)}</td>
      <td class="num" data-noi18n>${l.quote ? sar(l.quote.subtotal_h) : l.value_h == null ? '—' : sar(l.value_h)}</td></tr>`).join('') || `<tr><td colspan="6" class="empty">${d.counts.ALL ? 'No leads here.' : d.can.edit ? 'No leads yet. Add the first company that asked for meals or goods.' : 'No leads yet.'}</td></tr>`}
    </tbody></table></div><div class="card-b muted">The amount is the last quote, or the expected value while there is no quote.${d.partial ? ' <span>You see the companies you added or follow up, and those with a quote for goods from your warehouse or factory. The figures above count only these.</span>' : ''}${d.more ? ' <span>Only the first 500 are shown. Use the search to find the others.</span>' : ''}</div></div></div>`;
  clickRows(main);
  onFilter(main, 'cbf', '#/company-sales');
  if (d.can.edit) $('#cb-new', main).onclick = () => cbLeadForm(null, d.owners);
  wireExport(main, 'company-sales', () => [{ name: 'Company Sales', header: ['Number', 'Company', 'What they need', 'Stage', 'Follow up on', 'Next step', 'Who follows up', 'Quote number', 'Before VAT', 'Why it was lost'],
    rows: d.rows.map((l) => [l.number, l.company, l.wants, CB_STAGE[l.stage][0], l.next_date || '', l.next_step || '', l.owner_name, l.quote?.number || '', sarNum(l.quote ? l.quote.subtotal_h : l.value_h), l.lost_reason || '']) }]);
}

// ───────────────────────── one lead ─────────────────────────
/** What happens next with the last quote, in one line. */
function cbQuoteNote(q, customer, can) {
  const passed = ['warn', can.quote ? 'The last day of this quote has passed. Make a new one, or record the answer if the company still accepts it.' : 'The last day of this quote has passed.'];
  const N = { PRICE_APPROVAL: ['warn', can.decide ? 'A price here is not the list price. Approve it or reject it.' : can.quote ? 'A price here is not the list price. Give the quote to the company once the CFO has approved it.' : 'Waiting for the CFO to approve the price.'], READY: q.expired ? passed : ['', can.send ? 'Print the quote or save it as a PDF, give it to the company, then press “Given to the company”.' : 'Waiting to be given to the company.'], REJECTED: ['bad', can.quote ? 'The CFO did not approve the price. Make a new quote.' : 'The CFO did not approve the price.'],
    SENT: q.expired ? passed : ['', 'Waiting for the company to answer.'], REFUSED: ['bad', 'The company did not accept this quote.'], CANCELLED: ['bad', 'This quote was cancelled.'] };
  if (q.status !== 'ACCEPTED') return N[q.status];
  if (q.invoice_status === 'ISSUED' || q.sale_status === 'INVOICED') return ['ok', 'The order is invoiced.'];
  if (['PRICE_APPROVAL', 'READY'].includes(q.sale_status)) return ['ok', 'The order is recorded in Direct Sales. Accounts issue its invoice there.'];
  if (!customer) return ['warn', 'Waiting for accounts to choose the customer.'];
  return ['warn', q.kind === 'MEALS' ? 'Waiting for accounts to issue the invoice.' : 'Waiting for the manager to record the sale.'];
}
/** The quote as the company gets it. */
function cbQuoteDoc(d, q) {
  const special = q.lines.some((l) => l.unit_price_h !== l.list_price_h && l.list_price_h != null);
  return `<div class="card doc"><div class="card-b">${docHead(d.company_info, 'Quotation', `<div class="code" data-noi18n>${esc(q.number)}</div><div data-noi18n>${fmtTime(q.created_at).slice(0, 10)}</div>`)}
    <div class="grid2 doc-parties"><div><div class="k">Prepared for</div><b>${cbName(d.company)}</b>${d.contact_name ? `<div>${cbName(d.contact_name)}</div>` : ''}</div>
      <div><div class="k">Valid until</div><b class="${q.expired ? 'neg' : ''}" data-noi18n>${fmtDate(q.valid_until)}</b>${q.for_date ? `<div class="k">Day of the order</div><b data-noi18n>${fmtDate(q.for_date)}</b>` : ''}</div></div></div>
    <div class="tbl-wrap"><table class="t"><thead><tr><th>Description</th><th class="num">Quantity</th>${special ? '<th class="num no-print">List price</th>' : ''}<th class="num">Price SAR</th><th class="num">Amount SAR</th></tr></thead><tbody>
    ${q.lines.map((l) => `<tr><td>${cbMeal(LANG === 'ar' && l.name_ar ? l.name_ar : l.name)}${l.item_code ? `<div class="code no-print" data-noi18n>${esc(l.item_code)}</div>` : ''}</td><td class="num" data-noi18n>${n0(l.quantity)}</td>${special ? `<td class="num no-print" data-noi18n>${sar(l.list_price_h)}</td>` : ''}
      <td class="num" data-noi18n>${sar(l.unit_price_h)}</td><td class="num" data-noi18n>${sar(l.quantity * l.unit_price_h)}</td></tr>`).join('')}
    ${[['Before VAT', q.subtotal_h], ['VAT', q.vat_h]].map(([k, v]) => `<tr><td></td><td></td>${special ? '<td class="no-print"></td>' : ''}<td class="num">${k}</td><td class="num" data-noi18n>${sar(v)}</td></tr>`).join('')}
    <tr class="total"><td></td><td></td>${special ? '<td class="no-print"></td>' : ''}<td class="num"><b>Total</b></td><td class="num"><b data-noi18n>${sar(q.total_h)}</b></td></tr></tbody></table></div>
    ${q.note ? `<div class="card-b" data-noi18n dir="auto">${esc(q.note)}</div>` : ''}</div>`;
}
async function CompanyLead(main, { id }) {
  const d = await GET('/api/company-sales/' + id), last = d.quotes[0], q = last && last.status !== 'REPLACED' ? last : null, older = d.quotes.filter((x) => x !== q), url = `/api/company-sales/${d.id}`;
  const fact = (k, v) => (v ? `<div><div class="k">${k}</div><div>${v}</div></div>` : ''), can = d.can, b = (a, l, c = '') => `<button class="btn ${c}" data-a="${a}">${l}</button>`;
  const acts = [can.reopen ? b('reopen', 'Open again', 'primary') : '', can.lose ? b('lose', 'Close as lost') : '', can.edit ? b('edit', 'Change') : '', can.quote ? `<a class="btn ${q ? '' : 'primary'}" href="#/company-sales/${d.id}/quote">${q ? 'New quote' : 'Make a quote'}</a>` : ''].join('');
  const qActs = q ? [can.decide ? b('no', 'Reject price') + b('yes', 'Approve price', 'primary') : '', ['READY', 'SENT', 'ACCEPTED'].includes(q.status) ? '<button class="btn" data-print>Print / PDF</button>' : '', can.send ? b('sent', 'Given to the company', 'primary') : '', can.unaccept ? b('unaccept', 'Take back the answer') : '', can.accept ? b('accept', 'The company accepted', can.send ? '' : 'primary') : '',
    can.customer ? b('customer', d.customer_id ? 'Choose another customer' : 'Choose the customer', d.customer_id ? '' : 'primary') + b('newcustomer', 'New customer') : '', can.invoice ? b('invoice', 'Issue invoice', 'primary') : '', can.sale ? b('sale', 'Record sale', 'primary') : '',
    can.open_invoice ? `<a class="btn" href="#/cust-invoices/${q.invoice_id}">Open invoice</a>` : '', can.open_sale ? `<a class="btn" href="#/direct-sales/${q.sale_id}">Open sale</a>` : ''].join('') : '';
  const note = q ? cbQuoteNote(q, d.customer_id, can) : null;
  main.innerHTML = head(cbName(d.company), `<span class="code" data-noi18n>${esc(d.number)}</span> ${cbBadge(CB_STAGE, d.stage)}`, acts).replace('page-head', 'page-head no-print') + `<div class="stack">
    ${d.stage === 'LOST' ? `<div class="note bad no-print"><span>Lost</span>: ${cbName(d.lost_reason || '')}</div>` : ''}
    ${d.next_date ? `<div class="note ${d.late ? 'bad' : d.due ? 'warn' : ''} no-print"><b>Follow up on</b> ${cbNext(d)}${d.next_step ? ` · ${cbName(d.next_step)}` : ''}</div>` : ''}
    <div class="card card-b summary no-print">${fact('What they need', `<span class="pre" data-noi18n dir="auto">${esc(d.wants || '')}</span>`)}${fact('Contact person', d.contact_name && cbName(d.contact_name))}${fact('Phone', d.phone && `<a href="tel:${esc(d.phone.replace(/[^+\d]/g, ''))}" data-noi18n dir="ltr">${esc(d.phone)}</a>`)}
      ${fact('Email', d.email && `<a href="mailto:${esc(d.email)}" data-noi18n>${esc(d.email)}</a>`)}${fact('Expected value before VAT (SAR)', d.value_h != null && `<span data-noi18n>${sar(d.value_h)}</span>`)}${fact('How they reached us', d.source && cbName(d.source))}
      ${fact('Who follows up', cbName(d.owner_name) + (d.owner_active ? '' : ' <span class="badge b-REJECTED">Account switched off</span>'))}${fact('Customer', d.customer_name && cbName(d.customer_name))}</div>
    ${q ? `<div class="card no-print"><div class="card-h"><h2>The quote</h2>${cbBadge(CB_QUOTE, q.status)}<span class="grow"></span><div class="row">${qActs}</div></div>
      <div class="card-b"><div class="note ${note[0]}">${note[1]}</div></div>
      <div class="card-b summary">${fact('Kind', CB_KIND[q.kind])}${fact('From', q.warehouse_name && srcTag(q.warehouse_code, q.warehouse_name))}${fact('Branch', q.branch_name && cbName(q.branch_name))}${fact('Why this price?', q.price_reason && cbName(q.price_reason))}${fact('The CFO’s note', q.decision_note && cbName(q.decision_note))}
        ${fact('Made by', `${cbName(q.created_by_name)}<div class="muted" data-noi18n>${fmtTime(q.created_at)}</div>`)}</div></div>${cbQuoteDoc(d, q)}` : '<div class="card no-print"><div class="card-h"><h2>The quote</h2></div><div class="empty">No quote yet.</div></div>'}
    ${older.length ? `<div class="card no-print"><div class="card-h"><h2>Earlier quotes</h2></div><div class="tbl-wrap"><table class="t"><thead><tr><th>Number</th><th>Status</th><th class="num">Before VAT (SAR)</th></tr></thead><tbody>
      ${older.map((x) => `<tr><td><button class="btn sm ghost code" data-old="${x.id}" data-noi18n>${esc(x.number)}</button></td><td>${cbBadge(CB_QUOTE, x.status)}</td><td class="num" data-noi18n>${sar(x.subtotal_h)}</td></tr>`).join('')}</tbody></table></div></div>` : ''}
    <div class="card no-print"><div class="card-h"><h2>History</h2>${can.note ? b('note', 'Add a note', 'sm') : ''}</div><div class="card-b"><ul class="timeline">
      ${d.notes.map((n) => `<li><div class="muted"><span data-noi18n>${fmtTime(n.at)}</span> · ${cbName(n.by_name)}</div><div><b>${CB_NOTE[n.kind] || esc(n.kind)}</b>${n.text ? ` <span class="pre" data-noi18n dir="auto">${esc(n.text)}</span>` : ''}</div></li>`).join('')}
      <li><div class="muted"><span data-noi18n>${fmtTime(d.created_at)}</span>${d.created_by_name ? ` · ${cbName(d.created_by_name)}` : ''}</div><div><b>Lead added</b></div></li></ul></div></div></div>`;
  wireExport(main, '', () => []);
  const done = (msg) => { toast(msg); router(); };
  const reason = async (title, ok) => { const why = await modal({ title, input: 'Reason (required)', ok, okClass: 'danger' }); if (why === null) toast('A reason is required', true); return why || null; };
  const DO = {
    edit: () => cbLeadForm(d, d.owners),
    note: () => formModal({ title: 'Add a note', fields: [{ name: 'kind', label: 'What it was', options: ['CALL', 'VISIT', 'MESSAGE', 'NOTE'].map((k) => [k, CB_NOTE[k]]) }, { name: 'text', label: 'What was said', type: 'textarea', required: true, full: true, attrs: 'maxlength="1000" dir="auto"' }, ...(d.next_date ? cbNextFields(d) : [])],
      save: async (v) => { await api('POST', `${url}/notes`, v); done('Note saved'); } }),
    lose: async (btn) => { const why = await reason('Close this lead as lost?', 'Close as lost'); if (why) busy(btn, async () => { await api('POST', `${url}/lose`, { reason: why }); done('Lead closed'); }); },
    reopen: () => formModal({ title: 'Open this lead again', ok: 'Open again', fields: cbNextFields(), save: async (v) => { await api('POST', `${url}/reopen`, v); done('Lead opened again'); } }),
    yes: async (btn) => { if (await modal({ title: 'Approve this price?', ok: 'Approve price', body: '<p>The quote can then be given to the company.</p>' })) busy(btn, async () => { await api('POST', `${url}/quotes/${q.id}/price`, { approve: true }); done('Price approved'); }); },
    no: async (btn) => { const why = await reason('Reject this price?', 'Reject price'); if (why) busy(btn, async () => { await api('POST', `${url}/quotes/${q.id}/price`, { approve: false, note: why }); done('Price rejected'); }); },
    sent: () => formModal({ title: 'The company has the quote', note: '<div class="note">Say when to ask for the answer.</div>', fields: cbNextFields({ next_date: addDays(state.me.today, 3) }), save: async (v) => { await api('POST', `${url}/quotes/${q.id}/sent`, v); done('Saved'); } }),
    accept: async (btn) => { if (await modal({ title: 'Did the company accept this quote?', ok: 'Yes, accepted', body: `<p>${q.kind === 'MEALS' ? 'Accounts choose the customer and issue the invoice.' : 'Accounts choose the customer, then the manager records the sale.'} After this the quote changes only if you take back the answer.</p>` })) busy(btn, async () => { await api('POST', `${url}/quotes/${q.id}/accept`, {}); done('Quote accepted'); }); },
    unaccept: () => formModal({ title: 'Take back the answer?', ok: 'Take back the answer', note: '<div class="note">The quote is with the company again, and you can make a new one. Accounts are told.</div>', fields: cbNextFields(), save: async (v) => { await api('POST', `${url}/quotes/${q.id}/unaccept`, v); done('Answer taken back'); } }),
    customer: () => formModal({ title: 'Which customer is this company?', fields: [{ name: 'customer_id', label: 'Customer', required: true, value: d.customer_id || d.customers.find((c) => c.name.toLowerCase() === d.company.toLowerCase())?.id || '', options: [['', tr('Choose…')], ...d.customers.map((c) => [String(c.id), c.name])] }],
      save: async (v) => { await api('POST', `${url}/customer`, v); done('Customer saved'); } }),
    newcustomer: () => formModal({ title: 'New customer', note: CUST_NOTE, fields: custFields().map((f) => ({ ...f, value: { name: d.company, contact_name: d.contact_name, phone: d.phone, email: d.email }[f.name] || f.value })), save: async (v) => { await api('POST', `${url}/customer`, v); done('Customer saved'); } }),
    invoice: () => formModal({ title: 'Issue invoice', ok: 'Issue invoice', note: `<div class="note"><span>The lines and prices of the quote go on the invoice. No warehouse stock moves.</span> <span>${d.zatca === 'real' ? CI_REAL : CI_TYPED}</span></div>`,
      fields: [{ name: 'date', label: 'Invoice date', type: 'date', value: state.me.today, required: true, attrs: `max="${state.me.today}"` }, { name: 'due_date', label: 'Due date (empty: from the customer\'s days to pay)', type: 'date' }, ...(d.zatca === 'real' ? [] : [{ name: 'einvoice_no', label: 'E-invoice number' }]), { name: 'notes', label: 'Notes', value: `Quote ${q.number}`, full: true }],
      save: async (v) => { const r = await api('POST', `${url}/quotes/${q.id}/invoice`, v); toast('Invoice issued'); location.hash = `#/cust-invoices/${r.invoice_id}`; } }),
    sale: async (btn) => { if (await modal({ title: 'Record this order as a sale?', ok: 'Record sale', body: '<p>The items and prices come from the quote. The stock goes down when accounts issue the invoice.</p>' })) busy(btn, async () => { const r = await api('POST', `${url}/quotes/${q.id}/sale`, {}); toast('Sale recorded. Accounts will issue the invoice.'); location.hash = `#/direct-sales/${r.sale_id}`; }); },
  };
  main.addEventListener('click', (e) => {
    const a = e.target.closest('[data-a]'), o = e.target.closest('[data-old]');
    if (a) DO[a.dataset.a](a);
    if (o) dialog({ title: 'Earlier quote', wide: true, ok: 'Close', cancel: null, onOk: () => true, body: cbQuoteDoc(d, d.quotes.find((x) => x.id === Number(o.dataset.old))) });
  });
}

// ───────────────────────── a quote ─────────────────────────
async function CompanyQuote(main, { id }, query) {
  const [d, o] = await Promise.all([GET('/api/company-sales/' + id), GET('/api/company-sales/options')]), from = d.quotes[0], back = `#/company-sales/${d.id}`;
  if (!d.can.quote) { location.hash = back; return; }
  const kind = CB_KIND[query.kind] ? query.kind : from?.kind || 'MEALS', old = from?.kind === kind && (kind === 'MEALS' || o.warehouses.some((w) => w.id === from.warehouse_id)) ? from : null, cfo = isCfo();
  // a meal is found by the name shown in the list; two meals with one name are told apart by their category
  const seen = new Set(), menu = o.menu.map((m) => { const show = seen.has(m.name) ? `${m.name} · ${m.category || m.menu_item_id}` : m.name; seen.add(m.name); return { ...m, show }; });
  const wh = Number((o.warehouses.find((w) => w.id === old?.warehouse_id) || o.warehouses[0])?.id), goods = () => o.goods.filter((i) => i.warehouse_id === Number($('#cq-wh', main)?.value || wh));
  const find = (typed) => (kind === 'GOODS' ? findItem(goods(), typed) : menu.find((m) => m.show.toLowerCase() === typed.toLowerCase()));
  const dl = () => (kind === 'GOODS' ? itemPicker(goods()) : `<datalist id="items-dl">${menu.map((m) => `<option value="${esc(m.show)}">${esc(m.name_ar || '')}</option>`).join('')}</datalist>`);
  main.innerHTML = head(from ? 'New quote' : 'Make a quote', cbName(d.company), `<a class="btn" href="${back}">Back</a>`) + `<div class="stack">
    ${from && ['PRICE_APPROVAL', 'READY', 'SENT', 'REJECTED'].includes(from.status) ? `<div class="note warn"><span>The new quote takes the place of</span> <b data-noi18n>${esc(from.number)}</b>.</div>` : ''}
    <div class="seg">${Object.entries(CB_KIND).map(([k, l]) => `<a class="${k === kind ? 'on' : ''}" href="${back}/quote?kind=${k}">${l}</a>`).join('')}</div>
    <div class="card card-b"><div class="form-grid">
      ${kind === 'GOODS' ? `<label class="f">From<select class="input" id="cq-wh">${o.warehouses.map((w) => opt(w.id, srcLabel(w.code, w.name), wh)).join('')}</select></label>` : `<label class="f">Branch that cooks (optional)<select class="input" id="cq-branch" data-noi18n>${opt('', tr('Not decided yet'), '')}${o.branches.map((x) => opt(x.id, x.branch_name, old?.branch_id)).join('')}</select></label>`}
      <label class="f">Day of the order (optional)<input class="input" type="date" id="cq-day" min="${state.me.today}" value="${old?.for_date >= state.me.today ? old.for_date : ''}"></label>
      <label class="f">Valid until<input class="input" type="date" id="cq-until" min="${state.me.today}" value="${old && old.valid_until >= state.me.today ? old.valid_until : addDays(state.me.today, 14)}" required></label>
      <label class="f full">Note for the company (optional)<textarea class="input" id="cq-note" rows="2" maxlength="500" dir="auto">${esc(old?.note || '')}</textarea></label></div></div>
    <div class="card"><div class="card-h"><h2>What is offered</h2><span class="muted">Prices before VAT</span></div><div id="cq-dl">${dl()}</div>
      ${kind === 'MEALS' ? '<div class="card-b muted">Pick a meal from the menu, or type anything else (delivery, waiters, a special tray) and its price.</div>' : '<div class="card-b muted">The stock is not checked here. It is checked when the manager records the sale.</div>'}
      <div class="tbl-wrap"><table class="t"><thead><tr><th style="width:46%;min-width:210px">${kind === 'MEALS' ? 'Meal or service' : 'Item'}</th><th class="num">Quantity</th><th class="num">Price SAR</th><th class="num">Amount SAR</th><th></th></tr></thead><tbody id="cq-lines"></tbody></table></div>
      <div class="card-b"><button class="btn" id="cq-add">+ Add line</button></div></div>
    <div class="card card-b" id="cq-why" hidden><div class="note warn">${cfo ? 'A price here is not the list price.' : 'A price here is not the list price, so the CFO has to approve this quote first.'}</div>
      <label class="f" style="margin-top:10px">${cfo ? 'Why this price? (optional)' : 'Why this price?'}<input class="input" id="cq-reason" maxlength="300" value="${esc(old?.price_reason || '')}"></label></div>
    <div class="actionbar"><div class="grow" id="cq-sum"></div><button class="btn primary lg" id="cq-save">Save quote</button></div></div>`;
  const nameOf = (l) => { if (kind === 'GOODS') return l.item_code ? `${l.item_code} · ${l.name}` : l.name; return menu.find((m) => l.menu_item_id && m.menu_item_id === l.menu_item_id && m.size_key === (l.size_key || ''))?.show || l.name; };
  const addLine = (l) => {
    const row = document.createElement('tr'), it = l && find(nameOf(l));
    row.innerHTML = `<td><input class="input it" list="items-dl" maxlength="150" placeholder="${kind === 'MEALS' ? 'Type a meal or a service…' : 'Type code or name…'}" style="width:100%" value="${l ? esc(nameOf(l)) : ''}"><div class="muted it-ok"></div></td>
      <td class="num"><input class="qty" inputmode="numeric" pattern="[0-9]*" placeholder="0" aria-label="Quantity" value="${l ? l.quantity : ''}"></td>
      <td class="num"><input class="money price" inputmode="decimal" placeholder="0.00" aria-label="Price SAR" value="${l && l.unit_price_h !== it?.price_h ? sarIn(l.unit_price_h) : ''}"><div class="muted small lp"></div></td><td class="num am" data-noi18n></td><td><button type="button" class="btn sm ghost rm">Remove</button></td>`;
    $('#cq-lines', main).appendChild(row);
    return row;
  };
  const say = (el, html) => { if (el.dataset.said !== html) { el.dataset.said = html; el.innerHTML = html; } };
  const read = () => {
    const lines = [], keys = new Set(); let badN = 0, sub = 0, vat = 0, special = false;
    for (const row of $$('#cq-lines tr', main)) {
      const typed = $('.it', row).value.trim(), it = typed ? find(typed) : null, qv = $('.qty', row).value.trim(), n = Number(qv), pv = $('.price', row).value.trim(), p = parseSar(pv), price = p === null ? it?.price_h ?? null : p;
      const qOk = Number.isInteger(n) && n > 0, pOk = price !== null && !Number.isNaN(price) && price > 0, key = it ? (kind === 'GOODS' ? `i${it.id}` : `m${it.menu_item_id}/${it.size_key}`) : null, twice = key && keys.has(key), unknown = !!typed && !it && kind === 'GOODS';
      $('.qty', row).classList.toggle('err', !!qv && !qOk);
      $('.price', row).classList.toggle('err', !!pv && !pOk);
      $('.price', row).placeholder = it?.price_h != null ? sarIn(it.price_h) : '0.00';
      say($('.it-ok', row), !typed ? '' : unknown ? '<span class="neg">Unknown item — pick from the list</span>' : twice ? '<span class="neg">The same item is listed twice — combine it into one line</span>' : it ? `<span class="ar">${cbMeal((kind === 'GOODS' ? it.item_name_ar : it.name_ar) || '')}</span>` : 'Not on the menu: enter its price');
      say($('.lp', row), !it ? '' : it.price_h == null ? 'No list price' : p !== null && p !== it.price_h ? `<span>List price</span> <span data-noi18n>${sar(it.price_h)}</span>` : '');
      if (!typed && !qv && !pv) { $('.am', row).textContent = ''; continue; }
      if (!typed || unknown || twice || !qOk || !pOk) { badN++; $('.am', row).textContent = ''; continue; }
      if (key) keys.add(key);
      const a = n * price;
      $('.am', row).textContent = sar(a);
      sub += a; vat = Math.round((sub * o.vat_rate_bp) / 10000);
      if (price !== (it ? it.price_h : null)) special = true;
      lines.push({ quantity: n, unit_price: pv || null, ...(kind === 'GOODS' ? { item_id: it.id } : it ? { menu_item_id: it.menu_item_id, size_key: it.size_key } : { name: typed }) });
    }
    $('#cq-why', main).hidden = !special;
    $('#cq-sum', main).innerHTML = badN ? '<span class="note bad">Complete or remove incomplete lines</span>'
      : `<span>Before VAT</span> <b data-noi18n>${sar(sub)}</b> · <span>VAT</span> <b data-noi18n>${sar(vat)}</b> · <span>Total</span> <b data-noi18n>${sar(sub + vat)}</b> <span>SAR</span>`;
    $('#cq-save', main).disabled = !!badN || !lines.length || !$('#cq-until', main).value || (special && !cfo && !$('#cq-reason', main).value.trim());
    $('#cq-save', main).textContent = tr(special && !cfo ? 'Send to the CFO' : 'Save quote');
    return { lines, special };
  };
  if (old) old.lines.forEach(addLine); else addLine();
  $('#cq-add', main).onclick = () => $('.it', addLine()).focus();
  main.addEventListener('input', () => { state.dirty = true; read(); });
  main.addEventListener('change', (e) => { if (e.target.id === 'cq-wh') { $('#cq-dl', main).innerHTML = dl(); read(); } });
  main.addEventListener('click', (e) => { if (e.target.matches('.rm')) { e.target.closest('tr').remove(); read(); } });
  $('#cq-save', main).onclick = (e) => busy(e.target, async () => {
    const { lines, special } = read(), r = await api('POST', `/api/company-sales/${d.id}/quotes`, { kind, warehouse_id: $('#cq-wh', main)?.value, branch_id: $('#cq-branch', main)?.value, for_date: $('#cq-day', main).value, valid_until: $('#cq-until', main).value, note: $('#cq-note', main).value, price_reason: special ? $('#cq-reason', main).value : null, lines });
    state.dirty = false; toast(!r.gone && r.quotes[0].status === 'PRICE_APPROVAL' ? 'Sent to the CFO to approve the price' : 'Quote saved');
    location.hash = r.gone ? '#/company-sales' : back;
  });
  read();
}
