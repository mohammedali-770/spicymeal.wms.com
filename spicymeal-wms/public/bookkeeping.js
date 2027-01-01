'use strict';
/* SpicyMeal ERP — bookkeeping screens: petty cash, customers (invoices, money received, aging, statements),
   fixed assets, the VAT return, the profit plan (budget by account), branch results and supplier and customer
   balances. Everything is booked into the books by the server; these screens only record and show.
   Helpers (accName, amt, bkOpts…) are in ledger.js. */

// ───────────────────────── petty cash ─────────────────────────
const PC_KIND = { TOPUP: 'Top-up', EXPENSE: 'Spending', COUNT: 'Cash count', RETURN: 'Money taken back' };
const PC_STATE = { PENDING: ['Waiting for a second person', 'b-SUBMITTED'], POSTED: ['Posted', 'b-RECEIVED'], RETURNED: ['Returned', 'b-REJECTED'], CANCELLED: ['Cancelled', 'b-DRAFT'] };
const pcBadge = (s) => `<span class="badge ${PC_STATE[s]?.[1] || ''}">${PC_STATE[s]?.[0] || esc(s)}</span>`;
async function PettyCash(main, _p, q) {
  const [boxes, moves, o, pcs] = await Promise.all([GET('/api/petty/boxes'), GET('/api/petty/moves?' + qs({ box_id: q.box_id || '', status: q.status || '' })), bkOpts(), GET('/api/petty/settings').catch(() => null)]);   // the read-only General Manager login is not given settings
  const acc = isAcc(), decider = acc || isCfo();
  const live = boxes.filter((b) => b.active);
  const cats = o.categories.map((c) => [String(c.id), `${c.parent_id ? '— ' : ''}${catText(c.name_en, c.name_ar)}`]);
  const cash = (o.accounts || []).filter((a) => a.active && a.grp === 'CASH' && !String(a.sys_key || '').startsWith('PETTY:') && a.sys_key !== 'CLEARING').map((a) => [String(a.id), accLabel(a)]);
  main.innerHTML = head('Petty Cash', 'Cash boxes at head office', `${acc ? '<button class="btn" id="pc-box">New box</button>' : ''}${live.length && acc ? '<button class="btn primary" id="pc-spend">Record spending</button><button class="btn" id="pc-count">Count the box</button>' : ''}${acc && live.length ? '<button class="btn" id="pc-top">Top up</button><button class="btn" id="pc-ret">Take money back</button>' : ''}`) + `<div class="stack">
    ${boxes.length ? `<div class="tiles">${boxes.map((b) => `<a class="card tile money-t ${b.low || b.pending ? 'hot' : ''} ${b.active ? '' : 'muted'}" href="#/petty?box_id=${b.id}"><div class="v">${amt(b.balance_h)}</div>
      <div class="l"><b data-noi18n>${esc(b.name)}</b>${b.branch_name ? ` · <span data-noi18n>${esc(b.branch_name)}</span>` : ''}</div>
      ${b.pending ? `<div class="l"><span data-noi18n>${b.pending}</span> <span>waiting for a second person</span></div>` : ''}${b.low ? '<div class="l neg">Below the reminder level</div>' : ''}${b.topup_needed_h && acc ? `<div class="l muted"><span>To bring it back to its usual amount</span>: <span data-noi18n>${sar(b.topup_needed_h)}</span></div>` : ''}${b.active ? '' : '<div class="l">Switched off</div>'}
      ${acc ? `<button class="btn sm" data-boxedit="${b.id}" type="button">Change</button>` : ''}</a>`).join('')}</div>` : `<div class="empty">${acc ? 'No petty cash boxes yet. Add one for each office that keeps cash.' : 'No petty cash boxes yet.'}</div>`}
    ${!pcs ? '' : `<div class="note"><span>Spending or money taken back above</span> <b data-noi18n>${sar(pcs.second_eye_h)}</b> <span>SAR waits for another accountant or the CFO to post it; the person who recorded it cannot.</span>${isCfo() ? ' <button class="btn sm" id="pc-eye" type="button">Change the amount</button>' : ''}</div>`}
    <div class="seg no-print">${[['', 'All'], ['PENDING', 'Waiting for a second person'], ['POSTED', 'Posted'], ['RETURNED', 'Returned']].map(([k, l]) => `<a class="${(q.status || '') === k ? 'on' : ''}" href="#/petty?${qs({ box_id: q.box_id || '', status: k })}">${l}</a>`).join('')}</div>
    <div class="card">${moves.length ? `<div class="tbl-wrap"><table class="t"><thead><tr><th>Date</th><th>Reference</th><th>Box</th><th>What</th><th>Status</th><th class="num">SAR</th><th></th></tr></thead><tbody>
      ${moves.map((m) => `<tr><td class="nowrap" data-noi18n>${fmtDate(m.move_date)}</td><td class="code" data-noi18n>${esc(m.code)}</td><td data-noi18n>${esc(m.box_name)}</td>
        <td><b>${PC_KIND[m.kind]}</b>${m.description ? ` · <span data-noi18n>${esc(m.description)}</span>` : ''}${m.category_en ? `<div class="muted">${catName(m.category_en, m.category_ar)}</div>` : ''}${m.receipt_no ? `<div class="muted"><span>Receipt no.</span> <span data-noi18n>${esc(m.receipt_no)}</span></div>` : ''}
          ${m.kind === 'COUNT' && m.book_h != null ? `<div class="muted"><span>The books said</span> <span data-noi18n>${sar(m.book_h)}</span>${m.amount_h !== m.book_h ? ` · <span class="${m.amount_h < m.book_h ? 'neg' : 'pos'}"><span>${m.amount_h < m.book_h ? 'Short' : 'Extra'}</span> <span data-noi18n>${sar(Math.abs(m.amount_h - m.book_h))}</span></span>` : ''}</div>` : ''}
          ${m.decision_note ? `<div class="muted" data-noi18n>${esc(m.decision_note)}</div>` : ''}<div class="muted" data-noi18n>${esc(m.created_by_name || '')}</div>
          ${m.kind === 'EXPENSE' ? `<div class="row no-print" style="gap:6px;margin-top:4px">${m.photos ? `<button class="btn sm ghost" type="button" data-photos="${m.id}"><span>Receipt photos</span> (<span data-noi18n>${m.photos}</span>)</button>` : '<span class="muted">No receipt photo</span>'}
            ${m.photos < 3 && m.status !== 'CANCELLED' && acc ? `<label class="btn sm"><input type="file" accept="image/*" hidden data-addphoto="${m.id}">Add receipt photo</label>` : ''}</div>` : ''}</td>
        <td>${pcBadge(m.status)}</td><td class="num">${m.kind === 'EXPENSE' || m.kind === 'RETURN' ? amt(-m.amount_h) : amt(m.amount_h)}${m.vat_h ? `<div class="muted"><span>VAT</span> <span data-noi18n>${sar(m.vat_h)}</span></div>` : ''}</td>
        <td class="nowrap">${m.status === 'PENDING' && decider && m.created_by !== state.me.id ? `<button class="btn sm primary" data-post="${m.id}">Post</button> <button class="btn sm" data-back="${m.id}">Return</button> ` : ''}${(m.status === 'PENDING' || m.status === 'RETURNED') && acc ? `<button class="btn sm" data-cancel="${m.id}">Cancel</button>` : ''}${m.status === 'POSTED' && isCfo() && !m.hr_ref ? `<button class="btn sm" data-cancel="${m.id}">Cancel</button>` : ''}</td></tr>`).join('')}</tbody></table></div>` : '<div class="empty">Nothing recorded yet.</div>'}</div>
    <div class="muted"><span>Counting the box books any shortage or extra cash by itself. Nothing is deleted: a mistake is cancelled with a reason.</span></div></div>`;
  const boxOpts = live.map((b) => [String(b.id), b.name]);
  const boxField = { name: 'box_id', label: 'Box', value: q.box_id || live[0]?.id, options: boxOpts };
  // a box counted on the record's own day: was this before the count? (it then explains a shortage the count found)
  const whenField = live.some((b) => b.last_count) ? [{ name: 'before_count', label: 'If the box was counted on that day', options: [['0', 'This was after the count'], ['1', 'This was before the count']] }] : [];
  const recountText = (r) => `${r.code}: ${r.diff_h ? `the count is now ${r.diff_h < 0 ? 'short' : 'extra'} ${sar(Math.abs(r.diff_h))}` : 'the count now matches the books'}`;
  const send = (kind, extra = []) => formModal({ title: { EXPENSE: 'Record spending', COUNT: 'Count the box', TOPUP: 'Top up a box', RETURN: 'Take money back' }[kind],
    note: kind === 'COUNT' ? '<div class="note">Count the cash in the box and enter what is there. Any difference with the books is booked by itself.</div>' : '',
    fields: [boxField, { name: 'date', label: 'Date', type: 'date', value: state.me.today, required: true }, { name: 'amount', label: kind === 'COUNT' ? 'Cash in the box (SAR)' : kind === 'EXPENSE' ? 'Amount paid, with VAT (SAR)' : 'Amount (SAR)', required: true, attrs: 'inputmode="decimal"' }, ...extra, ...(kind === 'COUNT' ? [] : whenField)],
    save: async (v) => { const r = await api('POST', '/api/petty/moves', { ...v, kind }); toast(r.recounted ? recountText(r.recounted) : r.status === 'PENDING' ? 'Saved. It waits for another accountant or the CFO to post it.' : 'Posted'); router(); } });
  const bind = (id, fn) => { const b = $(id, main); if (b) b.onclick = fn; };
  // Record spending: with AI on, accounts can fill the form from a receipt photo, and the photo is kept on the record.
  const spend = async () => {
    const ai = (await aiAvail()).receipts;
    let photo = null;
    const done = formModal({ title: 'Record spending',
      note: ai ? '<div class="row" style="gap:8px;align-items:center;margin-bottom:8px"><button type="button" class="btn" id="pc-ai">Fill from a receipt photo (AI)</button><span class="muted small">Check every field before you save.</span></div><div id="pc-ai-out"></div>' : '',
      fields: [boxField, { name: 'date', label: 'Date', type: 'date', value: state.me.today, required: true }, { name: 'amount', label: 'Amount paid, with VAT (SAR)', required: true, attrs: 'inputmode="decimal"' },
        { name: 'vat', label: 'VAT in it (SAR)', attrs: 'inputmode="decimal"', placeholder: '0.00' }, { name: 'category_id', label: 'Expense category', options: cats },
        { name: 'description', label: 'What was bought', required: true, full: true }, { name: 'receipt_no', label: 'Receipt number' }, { name: 'supplier_vat_no', label: "Shop's VAT number" }],
      save: async (v) => {
        const m = await api('POST', '/api/petty/moves', { ...v, kind: 'EXPENSE' });
        if (photo && m && m.id) await api('POST', `/api/petty/moves/${m.id}/photos`, { data: photo }).catch(() => toast('The receipt photo was not added. Add it from the list.'));
        toast(m.status === 'PENDING' ? 'Saved. It waits for another accountant or the CFO to post it.' : 'Posted'); router();
      } });
    const b = $('#pc-ai', $$('.modal-bg').pop() || document);
    if (b) b.onclick = () => busy(b, async () => {
      const f = await aiPickFile();
      if (!f) return;
      const r = await api('POST', '/api/ai/read/petty', { data: f.data });
      const form = b.closest('form');
      for (const [k, val] of Object.entries(r.fields)) if (val && form.elements[k]) { form.elements[k].value = val; form.elements[k].classList.add('ai-filled'); }
      form.dataset.touched = '1';
      photo = f.photo;
      $('#pc-ai-out', form).innerHTML = `<div class="note"><span>Filled by AI from the receipt. Check every field before you save.</span>${photo ? ' <span>The photo is added to the record when you save.</span>' : ''}${aiDoubts(r.doubts)}</div>`;
    });
    return done;
  };
  bind('#pc-spend', spend);
  bind('#pc-count', () => send('COUNT'));
  bind('#pc-top', () => send('TOPUP', [{ name: 'account_id', label: 'From', options: cash }]));
  bind('#pc-ret', () => send('RETURN', [{ name: 'account_id', label: 'Put back into', options: cash }]));
  const boxForm = (b) => formModal({ title: b ? 'Change box' : 'New petty cash box', fields: [{ name: 'name', label: 'Name', value: b?.name, required: true },
    { name: 'float', label: 'Usual amount (SAR)', value: b ? sarIn(b.float_h) : '', attrs: 'inputmode="decimal"' }, { name: 'low', label: 'Remind accounts below (SAR)', value: b ? sarIn(b.low_h) : '', attrs: 'inputmode="decimal"' },
    ...(b ? [{ name: 'active', label: 'In use', value: b.active ? '1' : '0', options: [['1', 'Yes'], ['0', 'No — switched off']] }] : [])],
  save: async (v) => { await api(b ? 'PUT' : 'POST', b ? `/api/petty/boxes/${b.id}` : '/api/petty/boxes', { ...v, active: v.active === undefined ? undefined : v.active === '1' }); toast('Box saved'); router(); } });
  bind('#pc-box', () => boxForm(null));
  bind('#pc-eye', () => formModal({ title: 'Second person above', fields: [{ name: 'second_eye', label: 'Amount (SAR)', value: sarIn(pcs.second_eye_h), required: true, attrs: 'inputmode="decimal"' }],
    save: async (v) => { await api('PUT', '/api/petty/settings', v); toast('Saved'); router(); } }));
  main.addEventListener('change', async (e) => {
    const mid = e.target.dataset?.addphoto;
    if (!mid || !e.target.files?.[0]) return;
    await busy(e.target.closest('label'), async () => { await api('POST', `/api/petty/moves/${mid}/photos`, { data: await shrinkPhoto(e.target.files[0]) }); toast('Photo added'); router(); });
  });
  main.addEventListener('click', async (e) => {
    const ph = e.target.closest('[data-photos]');
    if (ph) {
      const list = await GET(`/api/petty/moves/${ph.dataset.photos}/photos`);
      return dialog({ title: 'Receipt photos', cancel: 'Close', ok: null, body: `<span class="thumbs">${list.map((p) => `<a class="thumb" href="/api/petty/photos/${p.id}" target="_blank" rel="noopener"><img src="/api/petty/photos/${p.id}" alt="Receipt photo" loading="lazy"></a>`).join('')}</span><p class="muted">Tap a photo to open it full size.</p>` });
    }
    const t = e.target.closest('[data-post],[data-back],[data-cancel],[data-boxedit]');
    if (!t) return;
    e.preventDefault();
    if (t.dataset.boxedit) return boxForm(boxes.find((b) => String(b.id) === t.dataset.boxedit));
    if (t.dataset.post) return busy(t, async () => { await api('POST', `/api/petty/moves/${t.dataset.post}/decide`, { approve: true }); toast('Posted'); router(); });
    const why = await modal({ title: t.dataset.back ? 'Return this record?' : 'Cancel this record?', input: 'Reason (required)', ok: t.dataset.back ? 'Return' : 'Cancel record', okClass: t.dataset.back ? 'primary' : 'danger' });
    if (!why) return;
    if (t.dataset.back) busy(t, async () => { await api('POST', `/api/petty/moves/${t.dataset.back}/decide`, { approve: false, note: why }); router(); });
    else busy(t, async () => { await api('POST', `/api/petty/moves/${t.dataset.cancel}/cancel`, { reason: why }); toast('Cancelled'); router(); });
  });
}

// ───────────────────────── customers ─────────────────────────
const AR_TABS = [['customers', 'Customers'], ['invoices', 'Invoices'], ['receipts', 'Money received'], ['aging', 'Aging']];
// the other numbers ZATCA takes for a customer without a VAT number (einvoice.js ID_TYPES)
const CUST_ID = [['', 'None'], ['700', 'Unified number (700)'], ['NAT', 'National ID'], ['IQA', 'Iqama'], ['TIN', 'Tax number (TIN)'], ['MOM', 'MOMRAH licence'], ['MLS', 'MHRSD licence'], ['SAG', 'MISA licence'], ['GCC', 'GCC ID'], ['PAS', 'Passport'], ['OTH', 'Other']];
const custFields = (c) => [{ name: 'name', label: 'Name', value: c?.name, required: true }, { name: 'name_ar', label: 'Name in Arabic', value: c?.name_ar, attrs: 'dir="rtl" maxlength="120"' }, { name: 'vat_number', label: 'VAT number (15 digits)', value: c?.vat_number }, { name: 'cr_number', label: 'CR number', value: c?.cr_number },
  { name: 'id_type', label: 'Another ID, if there is no VAT number', value: c?.id_type || '', options: CUST_ID }, { name: 'id_no', label: 'ID number', value: c?.id_no },
  { name: 'street', label: 'Street', value: c?.street, attrs: 'dir="auto" maxlength="120"' }, { name: 'building', label: 'Building number (4 digits)', value: c?.building, attrs: 'inputmode="numeric" maxlength="4"' }, { name: 'district', label: 'District', value: c?.district, attrs: 'dir="auto" maxlength="80"' },
  { name: 'city', label: 'City', value: c?.city, attrs: 'dir="auto" maxlength="80"' }, { name: 'postal_code', label: 'Postal code (5 digits)', value: c?.postal_code, attrs: 'inputmode="numeric" maxlength="5"' },
  { name: 'contact_name', label: 'Contact person', value: c?.contact_name }, { name: 'phone', label: 'Phone', value: c?.phone }, { name: 'email', label: 'Email', value: c?.email },
  { name: 'credit_days', label: 'Days to pay', type: 'number', value: c?.credit_days ?? '', attrs: 'min="0" max="365"' }, { name: 'credit_limit', label: 'Credit limit (SAR)', value: c?.credit_limit_h != null ? sarIn(c.credit_limit_h) : '', attrs: 'inputmode="decimal"' },
  { name: 'address', label: 'Other address details', value: c?.address, full: true }, ...(c ? [{ name: 'active', label: 'Active', value: c.active ? '1' : '0', options: [['1', 'Yes'], ['0', 'No']] }] : [])];
const CUST_NOTE = '<div class="note">A tax invoice to a company needs its name in Arabic, its VAT number (or another ID) and its full national address. Copy them from the company’s tax certificate and national address.</div>';
const custForm = (c, after = router) => formModal({ title: c ? 'Change customer' : 'New customer', note: CUST_NOTE, fields: custFields(c), save: async (v) => { await api(c ? 'PUT' : 'POST', c ? `/api/ar/customers/${c.id}` : '/api/ar/customers', { ...v, active: v.active === undefined ? undefined : v.active === '1' }); toast('Customer saved'); await after(); } });
const custAddress = (c) => [[c.building, c.street].filter(Boolean).join(' '), c.district, [c.city, c.postal_code].filter(Boolean).join(' '), c.address].filter(Boolean).reduce((s, w) => (s ? `${s}${/[\u0600-\u06ff]/.test(s) ? '، ' : ', '}${w}` : w), ''); // the comma of the address's own language
// invoices to companies and ZATCA (einvoice.js)
const CI_TYPED = 'Make the official e-invoice in the e-invoicing system and keep its number here.', CI_REAL = 'The tax invoice goes to ZATCA by itself. Give it to the customer after ZATCA has accepted it.';
const ZI_WORD = { PENDING: 'Waiting for ZATCA', CLEARED: 'Accepted by ZATCA', WARNING: 'Accepted with a warning', REJECTED: 'Refused by ZATCA' };
const ziBadge = (z) => (z ? ` <span class="badge ${['CLEARED', 'WARNING'].includes(z.status) ? 'b-RECEIVED' : z.status === 'REJECTED' ? 'b-REJECTED' : ''}">${ZI_WORD[z.status]}</span>${z.test ? ' <span class="badge">Test</span>' : ''}` : '');
const ziMissing = (list) => `<span data-noi18n>${esc(list.map((w) => tr(w)).join(LANG === 'ar' ? '، ' : ', '))}</span>`;
async function receiptForm(customers, cur) {
  const o = await bkOpts();
  return formModal({ title: 'Money received', note: '<div class="note">It is set against the oldest open invoices of the customer by itself.</div>',
    fields: [{ name: 'customer_id', label: 'Customer', value: cur, options: customers.filter((c) => c.active).map((c) => [String(c.id), c.name]) }, { name: 'date', label: 'Date', type: 'date', value: state.me.today, required: true },
      { name: 'amount', label: 'Amount (SAR)', required: true, attrs: 'inputmode="decimal"' }, { name: 'account_id', label: 'Into', options: o.accounts.filter((a) => a.active && a.grp === 'CASH' && a.sys_key !== 'CLEARING').map((a) => [String(a.id), accLabel(a)]) },
      { name: 'reference', label: 'Bank reference' }, { name: 'notes', label: 'Note', full: true }],
    save: async (v) => { const r = await api('POST', '/api/ar/receipts', v); toast(`${r.number} recorded`); router(); } });
}
async function Receivables(main, _p, q) {
  const tab = AR_TABS.some(([k]) => k === q.tab) ? q.tab : 'customers';
  const customers = await GET('/api/ar/customers');
  const acc = isAcc();
  const tabs = `<div class="seg no-print">${AR_TABS.map(([k, l]) => `<a class="${k === tab ? 'on' : ''}" href="#/receivables?tab=${k}">${l}</a>`).join('')}</div>`;
  const actions = acc ? '<button class="btn" id="c-new">New customer</button><a class="btn primary" href="#/cust-invoices/new">New invoice</a><button class="btn" id="r-new">Money received</button>' : isCfo() ? '<a class="btn" href="#/cust-invoices/new">New invoice</a>' : '';
  const real = (customers.length ? customers[0].zatca_mode : (await bkOpts()).zatca) === 'real'; // ZATCA clears every invoice from here
  let body = '', sheets = () => [];
  if (tab === 'customers') {
    body = `<div class="card">${customers.length ? `<div class="tbl-wrap"><table class="t"><thead><tr><th>Customer</th><th>VAT number</th><th class="num">Open invoices</th><th class="num">Owes (SAR)</th><th class="num">Overdue (SAR)</th><th></th></tr></thead><tbody>
      ${customers.map((c) => `<tr class="click ${c.active ? '' : 'muted'}" data-href="#/customers/${c.id}"><td><b data-noi18n>${esc(c.name)}</b>${c.active && c.zatca_missing ? ' <span class="badge b-PENDING">Tax details missing</span>' : ''}${c.contact_name ? `<div class="muted" data-noi18n>${esc(c.contact_name)}${c.phone ? ` · ${esc(c.phone)}` : ''}</div>` : ''}</td><td class="code" data-noi18n>${esc(c.vat_number || '')}</td>
        <td class="num" data-noi18n>${c.open_invoices || ''}</td><td class="num"><b>${amt(c.owed_h)}</b></td><td class="num">${c.overdue_h ? `<span class="neg">${amt(c.overdue_h)}</span>` : ''}</td><td>${acc ? `<button class="btn sm" data-cedit="${c.id}">Change</button>` : ''}</td></tr>`).join('')}</tbody></table></div>` : '<div class="empty">No customers yet: add the companies you invoice (catering, events, corporate meals).</div>'}</div>`;
    sheets = () => [{ name: 'Customers', header: ['Customer', 'VAT number', 'Open invoices', 'Owes SAR', 'Overdue SAR'], rows: customers.map((c) => [c.name, c.vat_number || '', c.open_invoices, sarNum(c.owed_h), sarNum(c.overdue_h)]) }];
  } else if (tab === 'invoices') {
    const list = await GET('/api/ar/invoices?' + qs({ open: q.open || '' }));
    body = `<div class="row no-print"><a class="btn sm ${q.open ? '' : 'primary'}" href="#/receivables?tab=invoices">All</a><a class="btn sm ${q.open ? 'primary' : ''}" href="#/receivables?tab=invoices&open=1">Still owed</a></div>
      <div class="card">${list.length ? `<div class="tbl-wrap"><table class="t"><thead><tr><th>Number</th><th>Date</th><th>Customer</th><th>Due</th><th class="num">Total (SAR)</th><th class="num">Still owed (SAR)</th></tr></thead><tbody>
      ${list.map((i) => `<tr class="click ${i.status === 'CANCELLED' ? 'muted' : ''}" data-href="#/cust-invoices/${i.id}"><td class="code" data-noi18n>${esc(i.number)}</td><td class="nowrap" data-noi18n>${fmtDate(i.invoice_date)}</td><td data-noi18n>${esc(i.customer_name)}</td>
        <td class="nowrap"><span class="${i.overdue ? 'neg' : ''}" data-noi18n>${i.kind === 'INVOICE' ? fmtDate(i.due_date) : ''}</span>${i.kind === 'CREDIT' ? '<span class="badge">Credit note</span>' : ''}${i.status === 'CANCELLED' ? ' <span class="badge b-DRAFT">Cancelled</span>' : ziBadge(i.zatca)}</td>
        <td class="num">${amt(i.kind === 'CREDIT' ? -i.total_h : i.total_h)}</td><td class="num">${i.open_h ? `<b>${amt(i.open_h)}</b>` : ''}</td></tr>`).join('')}</tbody></table></div>` : '<div class="empty">No invoices.</div>'}</div>`;
    sheets = () => [{ name: 'Invoices', header: ['Number', 'Kind', 'Date', 'Customer', 'Due', 'E-invoice', 'Before VAT', 'VAT', 'Total', 'Still owed', 'Status'], rows: list.map((i) => [i.number, i.kind === 'CREDIT' ? 'Credit note' : 'Invoice', i.invoice_date, i.customer_name, i.due_date || '', i.einvoice_no || '', sarNum(i.subtotal_h), sarNum(i.vat_h), sarNum(i.total_h), sarNum(i.open_h), i.status]) }];
  } else if (tab === 'receipts') {
    const [list, refunds] = await Promise.all([GET('/api/ar/receipts'), GET('/api/ar/refunds')]);
    body = `<div class="card">${list.length ? `<div class="tbl-wrap"><table class="t"><thead><tr><th>Number</th><th>Date</th><th>Customer</th><th>Into</th><th class="num">Amount (SAR)</th><th class="num">Not yet set against an invoice</th><th></th></tr></thead><tbody>
      ${list.map((r) => `<tr class="${r.status === 'CANCELLED' ? 'muted' : ''}"><td class="code" data-noi18n>${esc(r.number)}</td><td class="nowrap" data-noi18n>${fmtDate(r.receipt_date)}</td><td data-noi18n>${esc(r.customer_name)}</td><td data-noi18n>${esc(accLabel({ code: r.account_code, name_en: r.account_en, name_ar: r.account_ar }))}${r.reference ? `<div class="muted code">${esc(r.reference)}</div>` : ''}</td>
        <td class="num"><b>${amt(r.amount_h)}</b>${r.status === 'CANCELLED' ? ' <span class="badge b-DRAFT">Cancelled</span>' : ''}</td><td class="num">${r.status === 'POSTED' && r.amount_h - r.allocated_h - r.refunded_h ? amt(r.amount_h - r.allocated_h - r.refunded_h) : ''}${r.refunded_h ? `<div class="muted"><span>Money paid back</span> <span data-noi18n>${sar(r.refunded_h)}</span></div>` : ''}</td><td>${isCfo() && r.status === 'POSTED' ? `<button class="btn sm" data-rcancel="${r.id}">Cancel</button>` : ''}</td></tr>`).join('')}</tbody></table></div>` : '<div class="empty">No money received yet.</div>'}</div>
      ${refunds.length ? `<div class="card"><div class="card-h"><h2>Money paid back</h2></div><div class="tbl-wrap"><table class="t"><thead><tr><th>Number</th><th>Date</th><th>Customer</th><th>Paid from</th><th>Why</th><th class="num">Amount (SAR)</th><th></th></tr></thead><tbody>
      ${refunds.map((f) => `<tr class="${f.status === 'CANCELLED' ? 'muted' : ''}"><td class="code" data-noi18n>${esc(f.number)}</td><td class="nowrap" data-noi18n>${fmtDate(f.refund_date)}</td><td data-noi18n>${esc(f.customer_name)}</td><td data-noi18n>${esc(accLabel({ code: f.account_code, name_en: f.account_en, name_ar: f.account_ar }))}${f.reference ? `<div class="muted code">${esc(f.reference)}</div>` : ''}</td><td data-noi18n>${esc(f.reason)}</td>
        <td class="num"><b>${amt(f.amount_h)}</b>${f.status === 'CANCELLED' ? ' <span class="badge b-DRAFT">Cancelled</span>' : ''}</td><td>${isCfo() && f.status === 'POSTED' ? `<button class="btn sm" data-fcancel="${f.id}">Cancel</button>` : ''}</td></tr>`).join('')}</tbody></table></div></div>` : ''}`;
    sheets = () => [{ name: 'Money received', header: ['Number', 'Date', 'Customer', 'Amount SAR', 'Reference', 'Status'], rows: list.map((r) => [r.number, r.receipt_date, r.customer_name, sarNum(r.amount_h), r.reference || '', r.status]) },
      ...(refunds.length ? [{ name: 'Money paid back', header: ['Number', 'Date', 'Customer', 'Amount SAR', 'Why', 'Status'], rows: refunds.map((f) => [f.number, f.refund_date, f.customer_name, sarNum(f.amount_h), f.reason, f.status]) }] : [])];
  } else {
    const ag = await GET('/api/ar/aging?' + qs({ date: q.date || '' }));
    const B = [['current', 'Not due yet'], ['d30', '1–30 days late'], ['d60', '31–60 days'], ['d90', '61–90 days'], ['older', 'Over 90 days']];
    body = `${filterForm('agf', `<label class="f">On<input class="input" type="date" name="date" value="${esc(ag.date)}"><input type="hidden" name="tab" value="aging"></label>`)}
      <div class="card">${ag.rows.length ? `<div class="tbl-wrap"><table class="t"><thead><tr><th>Customer</th>${B.map(([, l]) => `<th class="num">${l}</th>`).join('')}<th class="num">Total (SAR)</th></tr></thead><tbody>
      ${ag.rows.map((r) => `<tr class="click" data-href="#/customers/${r.customer_id}"><td data-noi18n>${esc(r.customer_name)}${r.unapplied_h ? `<div class="muted"><span>Money received not yet set against an invoice</span>: <span data-noi18n>${sar(r.unapplied_h)}</span></div>` : ''}</td>${B.map(([k]) => `<td class="num">${r[k] ? amt(r[k]) : ''}</td>`).join('')}<td class="num"><b>${amt(r.total_h)}</b></td></tr>`).join('')}
      <tr class="total"><td><b>Total</b></td>${B.map(([k]) => `<td class="num"><b>${amt(ag.totals[k])}</b></td>`).join('')}<td class="num"><b>${amt(ag.totals.total_h)}</b></td></tr></tbody></table></div>` : '<div class="empty">No customer owes anything.</div>'}</div>`;
    sheets = () => [{ name: 'Aging', header: ['Customer', ...B.map(([, l]) => l), 'Total'], rows: ag.rows.map((r) => [r.customer_name, ...B.map(([k]) => sarNum(r[k])), sarNum(r.total_h)]) }];
  }
  main.innerHTML = head('Customers', 'Invoices to companies (catering, events, corporate meals) and the money they pay', actions + exportBtns()) + `<div class="stack">${tabs}${body}
    <div class="muted">${real ? '<span>Each invoice goes into the books and to ZATCA by itself. Give it to the customer after ZATCA has accepted it.</span>' : "<span>These are the company's records and go into the books by themselves. The official e-invoice (ZATCA) comes from the e-invoicing system; keep its number on each invoice.</span>"}</div></div>`;
  if ($('#agf', main)) onFilter(main, 'agf', '#/receivables');
  clickRows(main);
  wireExport(main, `customers-${tab}`, sheets);
  const bind = (id, fn) => { const b = $(id, main); if (b) b.onclick = fn; };
  bind('#c-new', () => custForm(null));
  bind('#r-new', () => receiptForm(customers, q.customer_id));
  main.addEventListener('click', async (e) => {
    const ce = e.target.closest('[data-cedit]'), rc = e.target.closest('[data-rcancel]');
    if (ce) return custForm(customers.find((c) => String(c.id) === ce.dataset.cedit));
    const fc = e.target.closest('[data-fcancel]');
    if (fc) { const why = await modal({ title: 'Cancel this refund?', input: 'Reason (required)', ok: 'Cancel refund', okClass: 'danger' }); if (why) busy(fc, async () => { await api('POST', `/api/ar/refunds/${fc.dataset.fcancel}/cancel`, { reason: why }); toast('Cancelled'); router(); }); }
    if (rc) { const why = await modal({ title: 'Cancel this receipt?', input: 'Reason (required)', ok: 'Cancel receipt', okClass: 'danger' }); if (why) busy(rc, async () => { await api('POST', `/api/ar/receipts/${rc.dataset.rcancel}/cancel`, { reason: why }); toast('Cancelled'); router(); }); }
  });
}
async function CustomerStatement(main, { id }, q) {
  const [s, customers] = await Promise.all([GET(`/api/ar/customers/${id}/statement?` + qs({ from: q.from || '', to: q.to || '' })), GET('/api/ar/customers')]);
  const c = s.customer;
  const KIND = { INVOICE: 'Invoice', CREDIT: 'Credit note', RECEIPT: 'Money received', REFUND: 'Money paid back' };
  const plain = (k) => k === 'RECEIPT' || k === 'REFUND'; // nothing to open
  main.innerHTML = head(`<span data-noi18n>${esc(c.name)}</span>`, 'Statement of account', `${isAcc() ? `<a class="btn primary" href="#/cust-invoices/new?customer_id=${c.id}">New invoice</a><button class="btn" id="r-new">Money received</button><button class="btn" id="c-edit">Change</button>` : isCfo() ? `<a class="btn" href="#/cust-invoices/new?customer_id=${c.id}">New invoice</a>` : ''}${isCfo() && s.unapplied_h ? '<button class="btn primary" id="c-refund">Pay money back</button>' : ''}${exportBtns()}`) + `<div class="stack">
    ${filterForm('csf', `<label class="f">From<input class="input" type="date" name="from" value="${esc(s.from || '')}"></label><label class="f">To<input class="input" type="date" name="to" value="${esc(s.to)}"></label>`)}
    ${s.unapplied_h ? `<div class="note no-print"><span>Money received that no invoice needs</span>: <b data-noi18n>${sar(s.unapplied_h)}</b>. <span>It goes to the next invoice by itself, or the CFO pays it back.</span></div>` : ''}
    <div class="card doc"><div class="card-b">${docHead(s.company, 'Statement of account', `<div data-noi18n>${s.from ? `${fmtDate(s.from)} – ` : ''}${fmtDate(s.to)}</div>`)}
      <div class="grid2 doc-parties"><div><div class="k">Customer</div><b data-noi18n>${esc(c.name)}</b>${c.vat_number ? `<div data-noi18n>VAT ${esc(c.vat_number)}</div>` : ''}${custAddress(c) ? `<div class="muted" data-noi18n><bdi>${esc(custAddress(c))}</bdi></div>` : ''}</div></div></div>
      <div class="tbl-wrap"><table class="t"><thead><tr><th>Date</th><th>Reference</th><th>What</th><th class="num">Charged</th><th class="num">Paid or credited</th><th class="num">Balance</th></tr></thead><tbody>
      <tr class="sub"><td></td><td></td><td>Balance brought forward</td><td></td><td></td><td class="num"><b>${amt(s.opening_h)}</b></td></tr>
      ${s.moves.map((m) => `<tr class="${plain(m.kind) ? '' : 'click'}" ${plain(m.kind) ? '' : `data-href="#/cust-invoices/${m.id}"`}><td class="nowrap" data-noi18n>${fmtDate(m.date)}</td><td class="code" data-noi18n>${esc(m.ref)}</td><td><span>${KIND[m.kind]}</span>${m.einvoice_no ? ` <span class="muted" data-noi18n>· ${esc(m.einvoice_no)}</span>` : ''}${m.reference ? ` <span class="muted" data-noi18n>· ${esc(m.reference)}</span>` : ''}</td>
        <td class="num">${m.amount_h > 0 ? amt(m.amount_h) : ''}</td><td class="num">${m.amount_h < 0 ? amt(-m.amount_h) : ''}</td><td class="num">${amt(m.balance_h)}</td></tr>`).join('')}
      <tr class="total"><td></td><td></td><td><b>Balance owed</b></td><td></td><td></td><td class="num"><b>${amt(s.closing_h)}</b></td></tr></tbody></table></div></div></div>`;
  addHistory(main, 'customer', c.id);
  onFilter(main, 'csf', `#/customers/${id}`);
  clickRows(main);
  wireExport(main, `statement-${c.name}`, () => [{ name: 'Statement', header: ['Date', 'Reference', 'What', 'Charged', 'Paid or credited', 'Balance'], rows: [['', '', 'Balance brought forward', '', '', sarNum(s.opening_h)], ...s.moves.map((m) => [m.date, m.ref, KIND[m.kind], m.amount_h > 0 ? sarNum(m.amount_h) : '', m.amount_h < 0 ? sarNum(-m.amount_h) : '', sarNum(m.balance_h)])] }]);
  const bind = (sel, fn) => { const b = $(sel, main); if (b) b.onclick = fn; };
  bind('#r-new', () => receiptForm(customers, c.id));
  bind('#c-refund', async () => {
    const o = await bkOpts();
    formModal({ title: 'Pay money back', ok: 'Record it', note: `<div class="note"><span>At most</span> <b data-noi18n>${sar(s.unapplied_h)}</b>. <span>Record it when it is paid. If it leaves the bank, choose “Leave out of the books” for its bank line, because it is already booked here.</span></div>`,
      fields: [{ name: 'date', label: 'Date', type: 'date', value: state.me.today, required: true, attrs: `max="${state.me.today}"` }, { name: 'amount', label: 'Amount (SAR)', required: true, value: sarIn(s.unapplied_h), attrs: 'inputmode="decimal"' },
        { name: 'account_id', label: 'Paid from', options: o.accounts.filter((a) => a.active && a.grp === 'CASH' && a.sys_key !== 'CLEARING').map((a) => [String(a.id), accLabel(a)]) }, { name: 'reference', label: 'Bank reference' }, { name: 'reason', label: 'Why', required: true, full: true }],
      save: async (v) => { const f = await api('POST', '/api/ar/refunds', { ...v, customer_id: c.id }); toast(`${f.number} recorded`); router(); } });
  });
  bind('#c-edit', () => custForm(customers.find((x) => x.id === c.id) || c));
}
async function CustInvoiceEditor(main, _p, q) {
  if (!isAcc() && !isCfo()) { location.hash = '#/receivables'; return; }
  let customers;
  const [list, o, company] = await Promise.all([GET('/api/ar/customers'), bkOpts(), GET('/api/finance/company')]);
  customers = list;
  const real = o.zatca === 'real', rate = real ? 15 : (company.vat_rate_bp ?? 1500) / 100;
  const lineRow = () => `<tr><td><input class="input" name="description" maxlength="200" placeholder="What was sold"></td><td><input class="input num" name="quantity" inputmode="decimal" value="1"></td>
    <td><input class="input num" name="unit_price" inputmode="decimal" placeholder="0.00"></td><td><input class="input num" name="vat_rate" inputmode="decimal" value="${rate}" ${real ? 'readonly title="Every line of a tax invoice sent from here has 15% VAT"' : ''}></td><td class="num" data-amt data-noi18n></td><td><button type="button" class="btn sm" data-del aria-label="Remove line">${icon('x')}</button></td></tr>`;
  main.innerHTML = head('New customer invoice', 'Prices before VAT; VAT is added on the sum of the lines') + `<form class="stack" id="ci">
    <div id="ci-miss"></div>
    <div class="card card-b"><div class="form-grid">
      <label class="f">Customer<select class="input" name="customer_id" required data-noi18n><option value="">${esc(tr('Choose…'))}</option>${customers.filter((c) => c.active).map((c) => opt(c.id, c.name, q.customer_id)).join('')}</select></label>
      <label class="f">Invoice date<input class="input" type="date" name="date" value="${esc(state.me.today)}" ${real ? `max="${esc(state.me.today)}"` : ''} required></label>
      <label class="f">Due date<input class="input" type="date" name="due_date"><span class="muted small">Empty: from the customer's days to pay</span></label>
      <label class="f">Branch<select class="input" name="branch_id" data-noi18n>${branchOptions(o.branches, '', 'Head office — not a branch')}</select></label>
      <label class="f">Income account<select class="input" name="account_id" data-noi18n>${accOptions(o.accounts, o.accounts.find((a) => a.sys_key === 'SALES_CATERING')?.id, (a) => a.type === 'INCOME')}</select></label>
      ${real ? '' : '<label class="f">E-invoice number<input class="input" name="einvoice_no" maxlength="60" placeholder="From the e-invoicing system"></label>'}
      <label class="f full">Notes<input class="input" name="notes" maxlength="500"></label></div></div>
    <div class="card"><div class="tbl-wrap"><table class="t" id="ci-lines"><thead><tr><th style="min-width:240px">Description</th><th class="num">Quantity</th><th class="num">Unit price (SAR)</th><th class="num">VAT %</th><th class="num">Amount (SAR)</th><th></th></tr></thead><tbody>${lineRow()}</tbody>
      <tfoot><tr><td><button type="button" class="btn sm" id="ci-add">${icon('plus')}<span>Add line</span></button></td><td colspan="3" class="num">Before VAT</td><td class="num" id="ci-sub" data-noi18n></td><td></td></tr>
      <tr><td></td><td colspan="3" class="num">VAT</td><td class="num" id="ci-vat" data-noi18n></td><td></td></tr><tr class="total"><td></td><td colspan="3" class="num"><b>Total</b></td><td class="num"><b id="ci-tot" data-noi18n></b></td><td></td></tr></tfoot></table></div></div>
    <div class="row"><button class="btn primary" id="ci-save">Save invoice</button><a class="btn" href="#/receivables?tab=invoices">Cancel</a></div></form>`;
  const body = $('#ci-lines tbody', main);
  const calc = () => {
    let sub = 0;
    const at = new Map(); // VAT is worked out on the sum of the lines at each rate, as ZATCA does
    for (const r of $$('tr', body)) {
      const qn = Number(String($('[name=quantity]', r).value).replace(/,/g, '')) || 0, p = parseSar($('[name=unit_price]', r).value) || 0, vr = Number($('[name=vat_rate]', r).value) || 0;
      const a = Math.round(qn * p);
      sub += a; at.set(vr, (at.get(vr) || 0) + a); $('[data-amt]', r).textContent = a ? sar(a) : '';
    }
    const vat = [...at].reduce((s, [vr, a]) => s + Math.round((a * vr) / 100), 0);
    $('#ci-sub', main).textContent = sar(sub); $('#ci-vat', main).textContent = sar(vat); $('#ci-tot', main).textContent = sar(sub + vat);
  };
  calc();
  const sel = $('[name=customer_id]', main), box = $('#ci-miss', main);
  const missing = () => { // what ZATCA would refuse is put right here, with the typed lines kept
    const c = real ? customers.find((x) => String(x.id) === sel.value) : null;
    box.innerHTML = c?.zatca_missing ? `<div class="note warn"><b>ZATCA needs more details of this customer before the invoice can be issued</b><div>${ziMissing(c.zatca_missing)}</div><button type="button" class="btn sm" style="margin-top:8px">Add the details</button></div>` : '';
    if (c?.zatca_missing) $('button', box).onclick = () => custForm(c, async () => { customers = await GET('/api/ar/customers'); state.dirty = true; missing(); });
  };
  sel.addEventListener('change', missing); missing();
  $('#ci-add', main).onclick = () => body.insertAdjacentHTML('beforeend', lineRow());
  body.addEventListener('click', (e) => { if (e.target.closest('[data-del]') && $$('tr', body).length > 1) { e.target.closest('tr').remove(); calc(); } });
  body.addEventListener('input', () => { state.dirty = true; calc(); });
  $('#ci', main).onsubmit = (e) => {
    e.preventDefault();
    const f = e.target;
    const lines = $$('tr', body).map((r) => ({ description: $('[name=description]', r).value.trim(), quantity: $('[name=quantity]', r).value.trim(), unit_price: $('[name=unit_price]', r).value.trim(), vat_rate: $('[name=vat_rate]', r).value.trim() })).filter((l) => l.description || l.unit_price);
    busy($('#ci-save', main), async () => {
      const inv = await api('POST', '/api/ar/invoices', { customer_id: f.customer_id.value, date: f.date.value, due_date: f.due_date.value || null, branch_id: f.branch_id.value || null, account_id: f.account_id.value, einvoice_no: f.einvoice_no?.value || null, notes: f.notes.value, lines });
      state.dirty = false; toast(`${inv.number} saved`); location.hash = `#/cust-invoices/${inv.id}`;
    });
  };
}
/** Where the invoice stands with ZATCA, and what accounts do next. */
function ziNote(i, waits) {
  const z = i.zatca, cn = i.kind === 'CREDIT', said = z.messages.length ? `<div data-noi18n dir="auto">${esc(z.messages.join(' · '))}</div>` : '';
  if (i.status === 'CANCELLED' || (z.mode === 'off' && !z.status)) return '';
  const send = z.can_send && isAcc() ? `<button class="btn sm" id="ci-z">${z.status ? 'Send again' : z.mode === 'real' ? 'Send to ZATCA' : 'Send to ZATCA’s test system'}</button>` : '';
  const xml = z.status ? `<a class="btn sm" href="/api/ar/invoices/${i.id}/zatca.xml"><span>XML file</span></a>` : '';
  const miss = z.missing ? `<div><span>Add to the customer:</span> ${ziMissing(z.missing)}</div>` : '', change = (z.missing || (z.status === 'REJECTED' && z.can_send)) && isAcc() ? '<button class="btn sm" id="ci-cust">Change customer</button>' : '';
  const late = z.late && waits ? `<div><span>ZATCA wants it at the latest by</span> <b data-noi18n>${fmtDate(z.last_day)}</b></div>` : '';
  const head = z.status === 'REJECTED' ? ['bad', z.test ? (cn ? 'ZATCA’s test system refused this credit note.' : 'ZATCA’s test system refused this invoice.') : cn ? 'ZATCA refused this credit note, so the customer does not have it yet.' : 'ZATCA refused this invoice, so the customer does not have it yet.', z.mode === 'off' ? '' : isAcc() ? 'Put right what it names, then send it again.' : 'Accounts put right what it names, then send it again.']
    : z.status === 'PENDING' ? ['warn', z.test ? 'Waiting for ZATCA’s test system' : cn ? 'Waiting for ZATCA. Give the credit note to the customer only after ZATCA has accepted it. The ERP keeps trying by itself.' : 'Waiting for ZATCA. Give the invoice to the customer only after ZATCA has accepted it. The ERP keeps trying by itself.']
      : z.status ? ['ok', z.test ? (cn ? 'ZATCA’s test system accepted this credit note. Nothing is reported for tax.' : 'ZATCA’s test system accepted this invoice. Nothing is reported for tax.')
        : z.status === 'WARNING' ? (cn ? 'ZATCA accepted this credit note with a warning' : 'ZATCA accepted this invoice with a warning') : cn ? 'ZATCA accepted this credit note' : 'ZATCA accepted this invoice']
        : z.can_send || waits ? [waits ? 'warn' : '', waits ? (cn ? 'This credit note was not sent to ZATCA yet' : 'This invoice was not sent to ZATCA yet') : cn ? 'This credit note was not sent to ZATCA’s test system' : 'This invoice was not sent to ZATCA’s test system'] : null;
  if (!head) return '';
  return `<div class="note ${head[0]} no-print"><b>${head[1]}</b>${head[2] ? ` <span>${head[2]}</span>` : ''}${said}${miss}${late}${send || xml || change ? `<div class="row" style="margin-top:8px">${change}${send}${xml}</div>` : ''}</div>`;
}
async function CustInvoiceView(main, { id }) {
  const i = await GET(`/api/ar/invoices/${id}`);
  const credit = i.kind === 'CREDIT', z = i.zatca;
  const cleared = ['CLEARED', 'WARNING'].includes(z.status), official = cleared && !z.test, waits = z.mode === 'real' && !official && !i.einvoice_no && !z.elsewhere; // not the customer's yet
  main.innerHTML = head(`<span data-noi18n>${esc(i.number)}</span>`, `<span>${credit ? 'Credit note' : 'Customer invoice'}</span> · <span data-noi18n>${esc(i.customer_name)}</span>${i.status === 'CANCELLED' ? ' · <span class="badge b-DRAFT">Cancelled</span>' : ''}`,
    `${i.can.return_goods ? '<button class="btn" id="ci-ret">Return goods</button>' : ''}${i.can.credit ? '<button class="btn" id="ci-cn">Credit note</button>' : ''}${i.can.cancel ? '<button class="btn danger" id="ci-x">Cancel</button>' : ''}<a class="btn" href="#/customers/${i.customer_id}">Statement</a>${waits ? '' : '<button class="btn primary" data-print>Print / PDF</button>'}`) + `<div class="stack">
    ${ziNote(i, waits)}
    ${i.status === 'CANCELLED' ? `<div class="note bad"><span>Cancelled</span>: <span data-noi18n>${esc(i.cancel_reason || '')}</span></div>` : ''}
    ${i.sale ? `<div class="note no-print"><span>Goods sold from stock:</span> <a href="#/direct-sales/${i.sale.id}" data-noi18n>${esc(i.sale.number)}</a> ${srcTag(i.sale.source_code, i.sale.source_name)}</div>` : ''}
    ${official && (credit || i.branch_name) ? `<div class="note no-print">${credit ? `<span>Against invoice</span>: <a href="#/cust-invoices/${i.credit_of}" data-noi18n>${esc(i.credit_of_number || '')}</a>` : ''}${credit && i.branch_name ? ' · ' : ''}${i.branch_name ? `<span>Branch</span>: <b data-noi18n>${esc(i.branch_name)}</b>` : ''}</div>` : ''}
    ${official ? `<div class="card doc" data-noi18n>${z.html}</div>` : `<div class="card doc"><div class="card-b">${docHead(i.company, credit ? 'Credit note' : 'Invoice', `<div class="code" data-noi18n>${esc(i.number)}</div><div data-noi18n>${fmtDate(i.invoice_date)}</div>`)}
      <div class="grid2 doc-parties"><div><div class="k">Customer</div><b data-noi18n>${esc(i.customer_name)}</b>${i.customer.vat_number ? `<div data-noi18n>VAT ${esc(i.customer.vat_number)}</div>` : ''}${custAddress(i.customer) ? `<div class="muted" data-noi18n><bdi>${esc(custAddress(i.customer))}</bdi></div>` : ''}</div>
        <div>${credit ? `<div class="k">Against invoice</div><a href="#/cust-invoices/${i.credit_of}" data-noi18n>${esc(i.credit_of_number || '')}</a>` : `<div class="k">Due</div><b data-noi18n>${fmtDate(i.due_date)}</b>`}${i.einvoice_no ? `<div class="k">E-invoice number</div><div><span class="code" data-noi18n>${esc(i.einvoice_no)}</span></div>` : ''}${i.branch_name ? `<div class="k">Branch</div><div data-noi18n>${esc(i.branch_name)}</div>` : ''}</div></div></div>
      <div class="tbl-wrap"><table class="t"><thead><tr><th>Description</th><th class="num">Quantity</th><th class="num">Unit price</th><th class="num">VAT</th><th class="num">Amount (SAR)</th></tr></thead><tbody>
      ${i.lines.map((l) => `<tr><td data-noi18n>${esc(l.description)}</td><td class="num" data-noi18n>${l.quantity}</td><td class="num">${amt(l.unit_price_h)}</td><td class="num"><span data-noi18n>${l.vat_rate_bp / 100}%</span> · ${amt(l.vat_h)}</td><td class="num">${amt(l.amount_h)}</td></tr>`).join('')}
      <tr><td colspan="4" class="num">Before VAT</td><td class="num">${amt(i.subtotal_h)}</td></tr><tr><td colspan="4" class="num">VAT</td><td class="num">${amt(i.vat_h)}</td></tr>
      <tr class="total"><td colspan="4" class="num"><b>Total</b></td><td class="num"><b>${amt(i.total_h)}</b></td></tr></tbody></table></div>
      ${i.notes ? `<div class="card-b" data-noi18n>${esc(i.notes)}</div>` : ''}</div>`}
    ${cleared && z.test ? `<div class="card no-print"><div class="card-h"><h2>${credit ? 'How the credit note will look' : 'How the tax invoice will look'}</h2></div><div class="card-b" data-noi18n>${z.html}</div></div>` : ''}
    ${credit ? '' : `<div class="card no-print"><div class="card-h"><h2>Paid and credited</h2></div><div class="tbl-wrap"><table class="t"><tbody>
      ${i.receipts.map((r) => `<tr><td class="code" data-noi18n>${esc(r.number)}</td><td data-noi18n>${fmtDate(r.receipt_date)}</td><td>Money received${r.status === 'CANCELLED' ? ' <span class="badge b-DRAFT">Cancelled</span>' : ''}</td><td class="num">${amt(r.amount_h)}</td></tr>`).join('')}
      ${i.credits.map((c) => `<tr class="click" data-href="#/cust-invoices/${c.id}"><td class="code" data-noi18n>${esc(c.number)}</td><td data-noi18n>${fmtDate(c.invoice_date)}</td><td>Credit note${c.status === 'CANCELLED' ? ' <span class="badge b-DRAFT">Cancelled</span>' : ''}</td><td class="num">${amt(c.total_h)}</td></tr>`).join('')}
      <tr class="total"><td></td><td></td><td><b>Still owed</b></td><td class="num"><b>${amt(i.open_h)}</b></td></tr></tbody></table></div></div>`}
    ${(z.mode === 'real' && !z.elsewhere) || official ? '' : "<div class=\"muted no-print\">The official e-invoice (ZATCA) comes from the e-invoicing system; this is the company's record of it.</div>"}</div>`;
  addHistory(main, 'cust_invoice', i.id);
  wireExport(main, '', () => []);
  clickRows(main);
  const bind = (sel, fn) => { const b = $(sel, main); if (b) b.onclick = fn; };
  bind('#ci-x', async () => { const why = await modal({ title: 'Cancel this invoice?', input: 'Reason (required)', ok: 'Cancel invoice', okClass: 'danger' }); if (why) busy($('#ci-x', main), async () => { await api('POST', `/api/ar/invoices/${id}/cancel`, { reason: why }); toast('Cancelled'); router(); }); });
  bind('#ci-z', () => busy($('#ci-z', main), async () => { await api('POST', `/api/ar/invoices/${id}/zatca`); toast(z.mode === 'real' ? 'Sent to ZATCA' : 'Sent to ZATCA’s test system'); router(); }));
  bind('#ci-cust', async () => { const list = await GET('/api/ar/customers'); custForm(list.find((c) => c.id === i.customer_id)); });
  const here = z.mode === 'real' && !z.elsewhere; // its credit note goes to ZATCA from here too
  bind('#ci-ret', () => dsReturnForm(i));
  bind('#ci-cn', () => formModal({ title: 'Credit note', note: `<div class="note"><span>Lowers what is owed on</span> <b data-noi18n>${esc(i.number)}</b> <span>(at most</span> <span data-noi18n>${sar(i.creditable_h)}</span>).${i.open_h < i.creditable_h ? ' <span>What is already paid goes to the customer’s other open invoices, and the CFO can pay back the rest.</span>' : ''}</div>`,
    fields: [{ name: 'date', label: 'Date', type: 'date', value: state.me.today, required: true, attrs: `max="${state.me.today}"` }, { name: 'description', label: 'Description', required: true, value: 'Returned / discount' }, { name: 'quantity', label: 'Quantity', value: '1' },
      { name: 'unit_price', label: 'Amount before VAT (SAR)', required: true, attrs: 'inputmode="decimal"' }, { name: 'vat_rate', label: 'VAT %', value: String((i.lines[0]?.vat_rate_bp ?? 1500) / 100), attrs: here ? 'readonly title="Every line of a tax invoice sent from here has 15% VAT"' : 'inputmode="decimal"' }, ...(here ? [] : [{ name: 'einvoice_no', label: 'E-invoice number', required: z.mode === 'real' }]), { name: 'reason', label: 'Why', required: true, full: true }],
    save: async (v) => { const cn = await api('POST', `/api/ar/invoices/${id}/credit`, { date: v.date, reason: v.reason, einvoice_no: v.einvoice_no, lines: [{ description: v.description, quantity: v.quantity, unit_price: v.unit_price, vat_rate: v.vat_rate }] }); toast(`${cn.number} saved`); location.hash = `#/cust-invoices/${cn.id}`; } }));
}

// ───────────────────────── fixed assets ─────────────────────────
const FA_CAT = { VEHICLES: 'Vehicles', KITCHEN: 'Kitchen equipment', FURNITURE: 'Furniture and fittings', IT: 'Computers and devices', LEASEHOLD: 'Shop fit-out', OTHER: 'Other equipment' };
const FA_LOC = { HEAD_OFFICE: 'Head office', WAREHOUSE: 'Warehouse', FACTORY: 'Factory' };
const FA_FUND = { SUPPLIER: 'Bought on credit from a supplier', PAID: 'Paid from a bank or cash account', OPENING: 'Already owned when the books started' };
const FA_STATE = { IN_USE: ['In use', 'b-ACCEPTED'], DISPOSED: ['Sold or written off', 'b-DRAFT'], CANCELLED: ['Cancelled', 'b-REJECTED'] };
async function assetForm(a) {
  const [o, list] = await Promise.all([bkOpts(), GET('/api/assets')]);
  const cash = o.accounts.filter((x) => x.active && x.grp === 'CASH' && x.sys_key !== 'CLEARING').map((x) => [String(x.id), accLabel(x)]);
  return formModal({ title: a ? 'Change asset' : 'New fixed asset',
    note: '<div class="note">Depreciation is booked at the end of every month, the same amount each month, starting with the month it went into use. Enter its useful life: nothing is assumed.</div>',
    fields: [{ name: 'name', label: 'Name', value: a?.name, required: true }, { name: 'category', label: 'Kind', value: a?.category || 'KITCHEN', options: Object.entries(FA_CAT) },
      { name: 'branch_id', label: 'Branch', value: a?.branch_id || '', options: [['', 'Not at a branch'], ...o.branches.map((b) => [String(b.id), b.branch_name])] }, { name: 'location', label: 'If not at a branch', value: a?.location || 'HEAD_OFFICE', options: Object.entries(FA_LOC) },
      { name: 'acquired_date', label: 'Went into use on', type: 'date', value: a?.acquired_date || state.me.today, required: true }, { name: 'cost', label: 'Cost before VAT (SAR)', value: a ? sarIn(a.cost_h) : '', required: true, attrs: 'inputmode="decimal"' },
      { name: 'vat', label: 'VAT paid (SAR)', value: a ? sarIn(a.vat_h) : '', attrs: 'inputmode="decimal"' }, { name: 'salvage', label: 'Worth at the end (SAR)', value: a ? sarIn(a.salvage_h) : '', attrs: 'inputmode="decimal"' },
      { name: 'life_months', label: 'Useful life (months)', type: 'number', value: a?.life_months || '', required: true, attrs: 'min="1" max="600"' },
      { name: 'funding', label: 'How it was paid for', value: a?.funding || 'SUPPLIER', options: Object.entries(FA_FUND) },
      { name: 'supplier_id', label: 'Supplier (if bought on credit)', value: a?.supplier_id || '', options: [['', '—'], ...o.suppliers.map((s) => [String(s.id), s.name])] },
      { name: 'paid_account_id', label: 'Paid from (if paid)', value: a?.paid_account_id || '', options: [['', '—'], ...cash] },
      { name: 'opening_accum', label: 'Depreciation already charged (if already owned)', value: a ? sarIn(a.opening_accum_h) : '', attrs: 'inputmode="decimal"' },
      { name: 'invoice_no', label: 'Invoice number', value: a?.invoice_no }, { name: 'maint_asset_id', label: 'Same as maintenance vehicle or equipment', value: a?.maint_asset_id || '', options: [['', '—'], ...list.maint_assets.map((m) => [String(m.id), m.name])] },
      { name: 'notes', label: 'Notes', value: a?.notes, full: true }],
    save: async (v) => { const r = await api(a ? 'PUT' : 'POST', a ? `/api/assets/${a.id}` : '/api/assets', v); toast(`${r.code} saved`); if (a) router(); else location.hash = `#/fixed-assets/${r.id}`; } });
}
async function FixedAssets(main, _p, q) {
  const r = await GET('/api/assets?' + qs({ status: q.status || '' }));
  main.innerHTML = head('Fixed Assets', 'Equipment, vehicles and fit-out the company owns, with their monthly depreciation', `${isAcc() ? '<button class="btn primary" id="fa-new">New asset</button>' : ''}${exportBtns()}`) + `<div class="stack">
    <div class="tiles">${r.by_category.filter((c) => c.count).map((c) => `<div class="card tile money-t"><div class="v">${amt(c.book_value_h)}</div><div class="l"><span>${FA_CAT[c.category]}</span> · <span data-noi18n>${c.count}</span></div></div>`).join('')}</div>
    <div class="seg no-print">${[['', 'All'], ['IN_USE', 'In use'], ['DISPOSED', 'Sold or written off']].map(([k, l]) => `<a class="${(q.status || '') === k ? 'on' : ''}" href="#/fixed-assets${k ? `?status=${k}` : ''}">${l}</a>`).join('')}</div>
    <div class="card">${r.assets.length ? `<div class="tbl-wrap"><table class="t"><thead><tr><th>Code</th><th>Asset</th><th>Where</th><th>In use since</th><th class="num">Cost (SAR)</th><th class="num">Depreciated (SAR)</th><th class="num">Book value (SAR)</th><th class="num">Each month</th></tr></thead><tbody>
      ${r.assets.map((a) => `<tr class="click" data-href="#/fixed-assets/${a.id}"><td class="code" data-noi18n>${esc(a.code)}</td><td><b data-noi18n>${esc(a.name)}</b><div class="muted">${FA_CAT[a.category]}${a.status !== 'IN_USE' ? ` · <span class="badge ${FA_STATE[a.status][1]}">${FA_STATE[a.status][0]}</span>` : ''}</div></td>
        <td data-noi18n>${esc(a.branch_name || tr(FA_LOC[a.location] || ''))}</td><td class="nowrap" data-noi18n>${fmtDate(a.acquired_date)}</td><td class="num">${amt(a.cost_h)}</td><td class="num">${amt(a.accumulated_h)}</td><td class="num"><b>${amt(a.book_value_h)}</b></td><td class="num">${a.status === 'IN_USE' && !a.fully_depreciated ? amt(a.monthly_h) : '<span class="muted">—</span>'}</td></tr>`).join('')}</tbody></table></div>` : '<div class="empty">No fixed assets yet.</div>'}</div></div>`;
  clickRows(main);
  const nb = $('#fa-new', main); if (nb) nb.onclick = () => assetForm(null);
  wireExport(main, 'fixed-assets', () => [{ name: 'Fixed assets', header: ['Code', 'Asset', 'Kind', 'Where', 'In use since', 'Life months', 'Cost', 'Depreciated', 'Book value', 'Each month', 'Status'],
    rows: r.assets.map((a) => [a.code, a.name, FA_CAT[a.category], a.branch_name || FA_LOC[a.location] || '', a.acquired_date, a.life_months, sarNum(a.cost_h), sarNum(a.accumulated_h), sarNum(a.book_value_h), sarNum(a.monthly_h), FA_STATE[a.status][0]]) }]);
}
async function FixedAssetDetail(main, { id }) {
  const a = await GET(`/api/assets/${id}`);
  main.innerHTML = head(`<span data-noi18n>${esc(a.code)} · ${esc(a.name)}</span>`, `<span class="badge ${FA_STATE[a.status][1]}">${FA_STATE[a.status][0]}</span> · <span>${FA_CAT[a.category]}</span>`,
    `${a.owed && isAcc() ? `<a class="btn primary" href="#/requests/new?supplier_id=${a.supplier_id}">Request payment</a><button class="btn" id="fa-paid">Already paid</button>` : ''}${a.can.edit ? '<button class="btn" id="fa-edit">Change</button>' : ''}${a.can.dispose ? '<button class="btn" id="fa-out">Sold or written off</button>' : ''}${a.can.cancel ? '<button class="btn danger" id="fa-x">Cancel</button>' : ''}${exportBtns()}`) + `<div class="stack">
    ${sameNumber(a.same_number)}
    <div class="tiles"><div class="card tile money-t"><div class="v">${amt(a.cost_h)}</div><div class="l">Cost (SAR)</div></div><div class="card tile money-t"><div class="v">${amt(a.accumulated_h)}</div><div class="l">Depreciated so far (SAR)</div></div>
      <div class="card tile money-t"><div class="v">${amt(a.book_value_h)}</div><div class="l">Book value (SAR)</div></div><div class="card tile money-t"><div class="v">${amt(a.monthly_h)}</div><div class="l">Each month (SAR)</div></div></div>
    <div class="card card-b info-grid"><div><div class="k">Where</div><div data-noi18n>${esc(a.branch_name || tr(FA_LOC[a.location] || ''))}</div></div><div><div class="k">Went into use on</div><div data-noi18n>${fmtDate(a.acquired_date)}</div></div>
      <div><div class="k">Useful life</div><div><span data-noi18n>${a.life_months}</span> <span>months</span></div></div><div><div class="k">Worth at the end</div><div>${amt(a.salvage_h)}</div></div>
      <div><div class="k">How it was paid for</div><div>${FA_FUND[a.funding]}${a.supplier_name ? ` · <span data-noi18n>${esc(a.supplier_name)}</span>` : ''}${a.paid_code ? ` · <span data-noi18n>${esc(accLabel({ code: a.paid_code, name_en: a.paid_en, name_ar: a.paid_ar }))}</span>` : ''}</div></div>
      ${a.request ? `<div><div class="k">Payment request</div><div><a href="#/requests/${a.request.id}" data-noi18n>${esc(a.request.number)}</a></div></div>` : ''}${a.paid_elsewhere_at ? `<div><div class="k">Paid outside payment requests</div><div data-noi18n>${esc(a.paid_elsewhere_note)}</div></div>` : ''}
      ${a.opening_accum_h ? `<div><div class="k">Depreciation charged before the books started</div><div>${amt(a.opening_accum_h)}</div></div>` : ''}${a.invoice_no ? `<div><div class="k">Invoice number</div><div><span class="code" data-noi18n>${esc(a.invoice_no)}</span></div></div>` : ''}
      ${a.maint_asset_name ? `<div><div class="k">Maintenance record</div><div><a href="#/assets/${a.maint_asset_id}" data-noi18n>${esc(a.maint_asset_name)}</a></div></div>` : ''}${a.disposed_date ? `<div><div class="k">Left the books on</div><div data-noi18n>${fmtDate(a.disposed_date)} · ${sar(a.disposal_proceeds_h || 0)} · ${esc(a.disposal_note || '')}</div></div>` : ''}
      ${a.notes ? `<div><div class="k">Notes</div><div data-noi18n>${esc(a.notes)}</div></div>` : ''}</div>
    <div class="card"><div class="card-h"><h2>Depreciation month by month</h2></div>${a.schedule.length ? `<div class="tbl-wrap"><table class="t"><thead><tr><th>Month</th><th class="num">Depreciation (SAR)</th><th class="num">Depreciated so far</th><th class="num">Book value</th><th></th></tr></thead><tbody>
      ${a.schedule.map((s) => `<tr class="${s.booked ? '' : 'muted'}"><td>${esc(monthName(s.month))}</td><td class="num">${amt(s.amount_h)}</td><td class="num">${amt(s.accumulated_h)}</td><td class="num">${amt(s.book_value_h)}</td><td>${s.booked ? '<span class="badge b-RECEIVED">Booked</span>' : ''}</td></tr>`).join('')}</tbody></table></div>` : '<div class="empty">Nothing to depreciate.</div>'}</div></div>`;
  addHistory(main, 'fa_asset', a.id);
  wireExport(main, `asset-${a.code}`, () => [{ name: a.code, header: ['Month', 'Depreciation', 'Depreciated so far', 'Book value', 'Booked'], rows: a.schedule.map((s) => [s.month, sarNum(s.amount_h), sarNum(s.accumulated_h), sarNum(s.book_value_h), s.booked ? 'Yes' : '']) }]);
  const bind = (sel, fn) => { const b = $(sel, main); if (b) b.onclick = fn; };
  bind('#fa-edit', () => assetForm(a));
  bind('#fa-paid', async () => { const how = await modal({ title: 'Already paid?', body: 'Use this if the supplier was paid without a payment request. It will not be offered for payment again. The books do not change.', input: 'How and when it was paid (required)', ok: 'Save' }); if (how) busy($('#fa-paid', main), async () => { await api('POST', `/api/assets/${id}/paid-elsewhere`, { note: how }); toast('Saved'); router(); }); });
  bind('#fa-out', async () => {
    const o = await bkOpts();
    formModal({ title: 'Sold or written off', note: '<div class="note">Cost and depreciation leave the books; the gain or loss is booked by itself. Depreciation stops the month before.</div>',
      fields: [{ name: 'date', label: 'Date', type: 'date', value: state.me.today, required: true }, { name: 'proceeds', label: 'Money received (SAR, before VAT)', attrs: 'inputmode="decimal"', placeholder: '0.00' },
        { name: 'account_id', label: 'Into', options: [['', '—'], ...o.accounts.filter((x) => x.active && x.grp === 'CASH' && x.sys_key !== 'CLEARING').map((x) => [String(x.id), accLabel(x)])] }, { name: 'note', label: 'What happened (sold, scrapped, stolen…)', required: true, full: true }],
      save: async (v) => { await api('POST', `/api/assets/${id}/dispose`, v); toast('Saved'); router(); } });
  });
  bind('#fa-x', async () => { const why = await modal({ title: 'Cancel this asset?', body: 'Use this only for an asset entered by mistake. It leaves the books.', input: 'Reason (required)', ok: 'Cancel asset', okClass: 'danger' }); if (why) busy($('#fa-x', main), async () => { await api('POST', `/api/assets/${id}/cancel`, { reason: why }); router(); }); });
}

// ───────────────────────── VAT return ─────────────────────────
async function VatReturn(main, _p, q) {
  const [r, o] = await Promise.all([GET('/api/vat?' + qs({ from: q.from || '', to: q.to || '' })), bkOpts()]);
  const f = r.figures, p = r.period;
  const box = (n, l, base, vat) => `<tr><td class="muted" data-noi18n>${n}</td><td>${l}</td><td class="num">${base == null ? '' : amt(base)}</td><td class="num">${vat == null ? '' : amt(vat)}</td></tr>`;
  main.innerHTML = head('VAT Return', `<span data-noi18n>${fmtDate(p.from)} – ${fmtDate(p.to)}</span> · <span>Due by</span> <span data-noi18n>${fmtDate(p.due_date)}</span>`,
    `${r.can.file && !p.open_months.length ? '<button class="btn primary" id="vat-file">Record as filed</button>' : ''}${isCfo() ? '<button class="btn" id="vat-kind">Monthly or quarterly</button>' : ''}${exportBtns()}`) + `<div class="stack">
    ${filterForm('vtf', `<label class="f">From<input class="input" type="date" name="from" value="${esc(p.from)}" required></label><label class="f">To<input class="input" type="date" name="to" value="${esc(p.to)}" required></label>`)}
    ${salesNote(r.sales_link)}
    ${!r.filed && p.open_months.length ? `<div class="note warn"><b>Close the months of this period before filing.</b> <span>A change made after filing would otherwise be in no VAT return, or in two. Still open:</span> <b data-noi18n>${p.open_months.join(', ')}</b> <a href="#/periods">Month-End</a></div>` : ''}
    ${r.filed ? `<div class="note"><span>Recorded as filed on</span> <span data-noi18n>${fmtDate(r.filed.filed_date)}${r.filed.reference ? ` · ${esc(r.filed.reference)}` : ''}</span>. <span>The figures below are worked out from the books now.</span></div>` : ''}
    <div class="card doc"><div class="tbl-wrap"><table class="t"><thead><tr><th></th><th></th><th class="num">Amount (SAR)</th><th class="num">VAT (SAR)</th></tr></thead><tbody>
      <tr class="sec"><td colspan="4"><b>Sales</b></td></tr>
      ${box('1', 'Standard-rated sales', f.sales_std_base_h, f.sales_std_vat_h)}${box('4', 'Zero-rated sales', f.sales_zero_base_h, 0)}${box('', 'Adjustments to VAT on sales', null, f.sales_adj_vat_h)}
      <tr class="sub"><td></td><td>Total VAT on sales</td><td></td><td class="num"><b>${amt(f.output_h)}</b></td></tr>
      <tr class="sec"><td colspan="4"><b>Purchases</b></td></tr>
      ${box('7', 'Standard-rated purchases', f.purch_std_base_h, f.purch_std_vat_h)}${box('', 'Adjustments to VAT on purchases', null, f.purch_adj_vat_h)}
      <tr class="sub"><td></td><td>Total VAT on purchases</td><td></td><td class="num"><b>${amt(f.input_h)}</b></td></tr>
      <tr class="total"><td></td><td><b>${f.net_h >= 0 ? 'VAT to pay' : 'VAT to reclaim'}</b></td><td></td><td class="num"><b>${amt(Math.abs(f.net_h))}</b></td></tr></tbody></table></div></div>
    <div class="card"><div class="card-h"><h2>What it is made of</h2></div>${r.docs.length ? `<div class="tbl-wrap"><table class="t"><thead><tr><th>Date</th><th>Reference</th><th>What</th><th class="num">Amount</th><th class="num">VAT</th></tr></thead><tbody>
      ${r.docs.map((d) => `<tr class="click" data-href="#/gl-entry/${d.entry_id}"><td class="nowrap" data-noi18n>${fmtDate(d.date)}</td><td class="code" data-noi18n>${esc(d.ref || '')}</td><td><span>${d.side === 'SALES' ? 'Sales' : 'Purchases'}</span> · <span data-noi18n>${esc(d.memo || '')}</span></td><td class="num">${d.base_h == null ? '' : amt(d.base_h)}</td><td class="num">${amt(d.vat_h)}</td></tr>`).join('')}</tbody></table></div>` : '<div class="empty">No VAT in this period.</div>'}</div>
    <div class="card"><div class="card-h"><h2>Returns recorded</h2></div>${r.returns.length ? `<div class="tbl-wrap"><table class="t"><thead><tr><th>Period</th><th>Filed</th><th class="num">To pay (SAR)</th><th>Paid</th><th></th></tr></thead><tbody>
      ${r.returns.map((v) => `<tr class="${v.status === 'CANCELLED' ? 'muted' : ''}"><td data-noi18n><a href="#/vat?${qs({ from: v.period_from, to: v.period_to })}">${fmtDate(v.period_from)} – ${fmtDate(v.period_to)}</a></td><td data-noi18n>${fmtDate(v.filed_date)}${v.reference ? ` · ${esc(v.reference)}` : ''}</td><td class="num">${amt(v.net_h)}</td>
        <td>${v.status === 'CANCELLED' ? `<span class="badge b-DRAFT">Cancelled</span> <span data-noi18n>${esc(v.cancel_reason || '')}</span>` : v.paid_date ? `<span data-noi18n>${fmtDate(v.paid_date)} · ${esc(accLabel({ code: v.paid_code, name_en: v.paid_en, name_ar: v.paid_ar }))}</span>` : v.net_h > 0 ? `<span class="${v.due_date < state.me.today ? 'neg' : ''}"><span>Due by</span> <span data-noi18n>${fmtDate(v.due_date)}</span></span>` : ''}</td>
        <td class="nowrap">${isCfo() && v.status === 'FILED' && !v.paid_date ? `${v.net_h ? `<button class="btn sm primary" data-pay="${v.id}"${v.net_h < 0 ? ' data-back="1"' : ''}>${v.net_h > 0 ? 'Paid' : 'Refund received'}</button> ` : ''}<button class="btn sm" data-vx="${v.id}">Cancel</button>` : ''}</td></tr>`).join('')}</tbody></table></div>` : '<div class="empty">No returns recorded yet.</div>'}</div>
    <div class="muted"><span>Worked out from the VAT booked on supplier payment requests, recurring bills, petty cash and customer invoices. The return itself is filed on the ZATCA portal; record it here so the VAT moves to “VAT due” and then to the bank when paid.</span></div></div>`;
  onFilter(main, 'vtf', '#/vat');
  clickRows(main);
  wireExport(main, `vat-${p.from}-${p.to}`, () => [{ name: 'VAT return', header: ['', 'Amount SAR', 'VAT SAR'], rows: [['Standard-rated sales', sarNum(f.sales_std_base_h), sarNum(f.sales_std_vat_h)], ['Zero-rated sales', sarNum(f.sales_zero_base_h), 0], ['Adjustments on sales', '', sarNum(f.sales_adj_vat_h)],
    ['Standard-rated purchases', sarNum(f.purch_std_base_h), sarNum(f.purch_std_vat_h)], ['Adjustments on purchases', '', sarNum(f.purch_adj_vat_h)], ['Net VAT', '', sarNum(f.net_h)]] },
    { name: 'Details', header: ['Date', 'Reference', 'Side', 'What', 'Amount', 'VAT'], rows: r.docs.map((d) => [d.date, d.ref || '', d.side, d.memo || '', d.base_h == null ? '' : sarNum(d.base_h), sarNum(d.vat_h)]) }]);
  const bind = (sel, fn) => { const b = $(sel, main); if (b) b.onclick = fn; };
  bind('#vat-file', () => formModal({ title: 'Record the return as filed', note: `<div class="note"><span>Period</span> <b data-noi18n>${fmtDate(p.from)} – ${fmtDate(p.to)}</b>: <span>${f.net_h >= 0 ? 'VAT to pay' : 'VAT to reclaim'}</span> <b data-noi18n>${sar(Math.abs(f.net_h))}</b></div>`,
    fields: [{ name: 'filed_date', label: 'Filed on', type: 'date', value: state.me.today, required: true, attrs: `min="${p.to}" max="${state.me.today}"` }, { name: 'reference', label: 'ZATCA reference' }],
    save: async (v) => { await api('POST', '/api/vat/returns', { ...v, from: p.from, to: p.to }); toast('Recorded'); router(); } }));
  bind('#vat-kind', () => formModal({ title: 'VAT returns are', fields: [{ name: 'kind', label: 'Period', value: p.kind, options: [['QUARTER', 'Quarterly'], ['MONTH', 'Monthly']] }], save: async (v) => { await api('PUT', '/api/vat/period', v); toast('Saved'); location.hash = '#/vat'; router(); } }));
  main.addEventListener('click', async (e) => {
    const pb = e.target.closest('[data-pay]'), vx = e.target.closest('[data-vx]');
    if (pb) formModal({ title: pb.dataset.back ? 'VAT refund received' : 'VAT paid', fields: [{ name: 'date', label: pb.dataset.back ? 'Received on' : 'Paid on', type: 'date', value: state.me.today, required: true }, { name: 'account_id', label: pb.dataset.back ? 'Into' : 'From', options: o.accounts.filter((x) => x.active && x.grp === 'CASH' && x.sys_key !== 'CLEARING').map((x) => [String(x.id), accLabel(x)]) }, { name: 'reference', label: 'SADAD or bank reference' }],
      save: async (v) => { await api('POST', `/api/vat/returns/${pb.dataset.pay}/pay`, v); toast('Saved'); router(); } });
    if (vx) { const why = await modal({ title: 'Cancel this return?', input: 'Reason (required)', ok: 'Cancel return', okClass: 'danger' }); if (why) busy(vx, async () => { await api('POST', `/api/vat/returns/${vx.dataset.vx}/cancel`, { reason: why }); router(); }); }
  });
}

// ───────────────────────── profit plan: budget by account ─────────────────────────
async function ProfitPlan(main, _p, q) {
  const year = Number(q.year) || Number(state.me.today.slice(0, 4));
  const [r, o] = await Promise.all([GET('/api/gl/budgets?' + qs({ year, branch_id: q.branch_id || '', all: q.edit ? 1 : '' })), bkOpts()]);
  const edit = q.edit && r.can_edit;
  const mHead = r.months.map((m) => `<th class="num" data-noi18n>${new Date(m + '-01T00:00:00Z').toLocaleDateString(LANG === 'ar' ? 'ar-SA-u-ca-gregory' : 'en-GB', { month: 'short', timeZone: 'UTC' })}</th>`).join('');
  const nowM = state.me.today.slice(0, 7);
  const diffCell = (b, a, inc) => { if (b == null) return ''; const d = inc ? a - b : b - a; return `<div class="${d < 0 ? 'neg' : 'pos'} small" data-noi18n>${d < 0 ? '−' : '+'}${sar(Math.abs(d))}</div>`; };
  main.innerHTML = head('Profit Plan', `<span>Budget against actual, by account</span> · <span data-noi18n>${year}</span>`, `${r.can_edit && !edit ? `<a class="btn primary" href="#/profit-plan?${qs({ year, branch_id: q.branch_id || '', edit: 1 })}">Set the budget</a>` : ''}${exportBtns()}`) + `<div class="stack">
    ${filterForm('ppf', `<label class="f">Year<input class="input" type="number" name="year" value="${year}" min="2000" max="2100"></label><label class="f">Branch<select class="input" name="branch_id" data-noi18n>${branchOptions(o.branches, q.branch_id, 'The whole company')}</select></label>`)}
    ${salesNote(false)}
    ${edit ? '<div class="note">Enter the budget for each month (SAR, before VAT). Leave a month empty for no budget. Only the CFO sets the profit plan.</div>' : ''}
    <form id="ppe" class="card"><div class="tbl-wrap"><table class="t"><thead><tr><th style="min-width:220px">Account</th>${mHead}<th class="num">Year</th></tr></thead><tbody>
      ${r.rows.map((x) => `<tr data-acc="${x.account_id}"><td data-noi18n>${esc(accLabel(x))}</td>${r.months.map((m, i) => edit
        ? `<td><input class="input num" style="min-width:84px" data-m="${i}" inputmode="decimal" value="${x.budget[i] == null ? '' : sarIn(x.budget[i])}"></td>`
        : `<td class="num">${m <= nowM ? amtOrBlank(x.actual[i]) : ''}${x.budget[i] != null ? `<div class="muted small" data-noi18n>${sar(x.budget[i])}</div>${m <= nowM ? diffCell(x.budget[i], x.actual[i], x.type === 'INCOME') : ''}` : ''}</td>`).join('')}
        <td class="num"><b>${amt(x.actual_total_h)}</b>${x.budget_total_h ? `<div class="muted small" data-noi18n>${sar(x.budget_total_h)}</div>` : ''}</td></tr>`).join('') || `<tr><td colspan="14" class="muted">Nothing booked this year yet.</td></tr>`}</tbody></table></div>
      ${edit ? `<div class="card-b row"><button class="btn primary" id="pp-save">Save the budget</button><a class="btn" href="#/profit-plan?${qs({ year, branch_id: q.branch_id || '' })}">Cancel</a></div>` : ''}</form>
    ${edit ? '' : '<div class="muted"><span>In each month: the actual amount, then the budget in grey, then how far it is from the budget (green is better than planned).</span></div>'}</div>`;
  onFilter(main, 'ppf', '#/profit-plan');
  wireExport(main, `profit-plan-${year}`, () => [{ name: `Plan ${year}`, header: ['Code', 'Account', ...r.months.flatMap((m) => [`${m} actual`, `${m} budget`]), 'Year actual', 'Year budget'],
    rows: r.rows.map((x) => [x.code, accName(x), ...r.months.flatMap((m, i) => [sarNum(x.actual[i]), x.budget[i] == null ? '' : sarNum(x.budget[i])]), sarNum(x.actual_total_h), sarNum(x.budget_total_h)]) }]);
  if (edit) $('#ppe', main).onsubmit = (e) => {
    e.preventDefault();
    const rows = $$('tr[data-acc]', main).map((tr2) => ({ account_id: tr2.dataset.acc, months: $$('[data-m]', tr2).map((i) => i.value.trim()) })).filter((x) => x.months.some((v) => v) || r.rows.find((y) => String(y.account_id) === x.account_id)?.budget.some((v) => v != null));
    busy($('#pp-save', main), async () => { await api('PUT', '/api/gl/budgets', { year, branch_id: q.branch_id || null, rows }); toast('Budget saved'); location.hash = `#/profit-plan?${qs({ year, branch_id: q.branch_id || '' })}`; });
  };
}

// ───────────────────────── branch results ─────────────────────────
async function BranchResults(main, _p, q) {
  const t = state.me.today, from = q.from || firstOfMonth(t), to = q.to || t;
  const r = await GET('/api/gl/branches?' + qs({ from, to }));
  const C = [['food_h', 'Food sent'], ['stock_change_h', 'Shelf stock change'], ['waste_h', 'Waste'], ['short_h', 'Short on delivery'], ['maintenance_h', 'Maintenance'], ['depreciation_h', 'Depreciation'], ['other_h', 'Other costs']];
  const tot = (k) => r.rows.reduce((s, x) => s + (x[k] || 0), 0);
  main.innerHTML = head('Branch Results', `<span>What each branch costs, from the books</span> · <span data-noi18n>${fmtDate(from)} – ${fmtDate(to)}</span>`, mailButton('branch-results') + exportBtns()) + `<div class="stack">
    ${filterForm('brf', periodFields(q, from, to))}
    ${salesNote(r.sales_link)}
    ${r.rows.length > 1 ? '<div class="card no-print"><div class="card-h"><h2>Total costs by branch (SAR)</h2><span class="muted">Point at a branch for what its costs are made of; click it for its Profit &amp; Loss.</span></div><div class="card-b"><div id="br-viz"></div></div></div>' : ''}
    <div class="card">${r.rows.length ? `<div class="tbl-wrap"><table class="t"><thead><tr><th>Branch</th><th class="num">Sales</th>${C.map(([, l]) => `<th class="num">${l}</th>`).join('')}<th class="num">Total costs</th><th class="num">Result</th><th class="num">Food cost %</th></tr></thead><tbody>
      ${r.rows.map((x) => `<tr class="click" data-href="#/profit-loss?${qs({ from, to, branch_id: x.branch_id || 'none' })}"><td data-noi18n><b>${esc(x.branch_name || tr('Head office and not by branch'))}</b></td><td class="num">${amtOrBlank(x.sales_h)}</td>${C.map(([k]) => `<td class="num">${amtOrBlank(x[k])}</td>`).join('')}<td class="num"><b>${amt(x.total_cost_h)}</b></td><td class="num"><b>${amt(x.result_h)}</b></td><td class="num">${x.food_cost_pct == null ? '<span class="muted">—</span>' : `<span data-noi18n>${x.food_cost_pct}%</span>`}</td></tr>`).join('')}
      <tr class="total"><td><b>Total</b></td><td class="num"><b>${amt(tot('sales_h'))}</b></td>${C.map(([k]) => `<td class="num"><b>${amt(tot(k))}</b></td>`).join('')}<td class="num"><b>${amt(tot('total_cost_h'))}</b></td><td class="num"><b>${amt(tot('result_h'))}</b></td><td></td></tr></tbody></table></div>` : '<div class="empty">Nothing booked in this period.</div>'}</div>
    <div class="muted"><span>“Food sent” is the cost of what the warehouse and factory accepted for the branch; “Shelf stock change” comes from the branch's month-end count. Food cost % shows once sales are in the books.</span></div></div>`;
  onFilter(main, 'brf', '#/branch-results');
  clickRows(main);
  if (r.rows.length > 1) vizRanked($('#br-viz', main), { label: 'Total costs by branch (SAR)',
    rows: [...r.rows].sort((a, b) => b.total_cost_h - a.total_cost_h).map((x) => ({ label: x.branch_name || tr('Head office and not by branch'), value: x.total_cost_h / 100,
      href: `#/profit-loss?${qs({ from, to, branch_id: x.branch_id || 'none' })}`, notes: C.filter(([k]) => x[k]).map(([k, l]) => [l, sar(x[k])]) })) });
  wireExport(main, `branch-results-${from}-${to}`, () => [{ name: 'Branch results', header: ['Branch', 'Sales', ...C.map(([, l]) => l), 'Total costs', 'Result', 'Food cost %'], rows: r.rows.map((x) => [x.branch_name || 'Head office and not by branch', sarNum(x.sales_h), ...C.map(([k]) => sarNum(x[k])), sarNum(x.total_cost_h), sarNum(x.result_h), x.food_cost_pct ?? '']) }]);
}

// ───────────────────────── supplier and customer balances ─────────────────────────
async function Parties(main, _p, q) {
  const r = await GET('/api/gl/parties?' + qs({ date: q.date || '' }));
  const table = (list, us) => (list.length ? `<div class="tbl-wrap"><table class="t"><thead><tr><th>Name</th><th class="num">${us ? 'We owe (SAR)' : 'They owe (SAR)'}</th></tr></thead><tbody>
    ${list.map((x) => `<tr class="click" data-href="#/party?${qs({ party: x.party })}"><td data-noi18n>${esc(x.name)}</td><td class="num"><b>${amt(us ? -x.net_h : x.net_h)}</b></td></tr>`).join('')}
    <tr class="total"><td><b>Total</b></td><td class="num"><b>${amt(list.reduce((s, x) => s + (us ? -x.net_h : x.net_h), 0))}</b></td></tr></tbody></table></div>` : '<div class="empty">Nothing owed.</div>');
  main.innerHTML = head('Supplier & Customer Balances', `<span>From the books, on</span> <span data-noi18n>${fmtDate(r.date)}</span>`, exportBtns()) + `<div class="stack">
    ${filterForm('ptf', `<label class="f">On<input class="input" type="date" name="date" value="${esc(r.date)}"></label>`)}
    <div class="grid2"><div class="card"><div class="card-h"><h2>Suppliers and others we pay</h2></div>${table(r.suppliers, true)}</div><div class="card"><div class="card-h"><h2>Customers</h2></div>${table(r.customers, false)}</div></div>
    <div class="muted"><span>Supplier deliveries add to what we owe at the invoice price; VAT is added when the payment request is made; payments take it off.</span></div></div>`;
  onFilter(main, 'ptf', '#/parties');
  clickRows(main);
  wireExport(main, `balances-${r.date}`, () => [{ name: 'Suppliers', header: ['Name', 'We owe SAR'], rows: r.suppliers.map((x) => [x.name, sarNum(-x.net_h)]) }, { name: 'Customers', header: ['Name', 'They owe SAR'], rows: r.customers.map((x) => [x.name, sarNum(x.net_h)]) }]);
}
async function PartyLedger(main, _p, q) {
  const r = await GET('/api/gl/party?' + qs({ party: q.party || '', from: q.from || '', to: q.to || '' }));
  main.innerHTML = head(`<span data-noi18n>${esc(r.name)}</span>`, 'Account in the books', exportBtns()) + `<div class="stack">
    ${filterForm('plgf', `<input type="hidden" name="party" value="${esc(r.party)}"><label class="f">From<input class="input" type="date" name="from" value="${esc(q.from || '')}"></label><label class="f">To<input class="input" type="date" name="to" value="${esc(r.to)}"></label>`)}
    <div class="card"><div class="tbl-wrap"><table class="t"><thead><tr><th>Date</th><th>Reference</th><th>What</th><th>Account</th><th class="num">Debit</th><th class="num">Credit</th><th class="num">Balance</th></tr></thead><tbody>
      <tr class="sub"><td></td><td></td><td>Balance at the start</td><td></td><td></td><td></td><td class="num"><b>${amt(r.opening_h)}</b></td></tr>
      ${r.rows.map((x) => `<tr class="click" data-href="#/gl-entry/${x.entry_id}"><td class="nowrap" data-noi18n>${fmtDate(x.d)}</td><td class="code" data-noi18n>${esc(x.ref || '')}</td><td data-noi18n>${esc(x.memo || '')}</td><td data-noi18n>${esc(accLabel(x))}</td><td class="num">${x.amount_h > 0 ? amt(x.amount_h) : ''}</td><td class="num">${x.amount_h < 0 ? amt(-x.amount_h) : ''}</td><td class="num">${amt(x.balance_h)}</td></tr>`).join('')}
      <tr class="total"><td></td><td></td><td><b>Balance at the end</b></td><td></td><td></td><td></td><td class="num"><b>${amt(r.closing_h)}</b></td></tr></tbody></table></div></div>
    <div class="muted">A balance in brackets is owed by us; without brackets it is owed to us.</div></div>`;
  onFilter(main, 'plgf', '#/party');
  clickRows(main);
  wireExport(main, `account-${r.name}`, () => [{ name: 'Account', header: ['Date', 'Reference', 'What', 'Account', 'Debit', 'Credit', 'Balance'], rows: r.rows.map((x) => [x.d, x.ref || '', x.memo || '', accLabel(x), x.amount_h > 0 ? sarNum(x.amount_h) : '', x.amount_h < 0 ? sarNum(-x.amount_h) : '', sarNum(x.balance_h)]) }]);
}
