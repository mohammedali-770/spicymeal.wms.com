'use strict';
/* SpicyMeal ERP — goods sold straight from the warehouse or the factory to a customer, and the selling price list.
   The manager records the sale, the CFO approves any price that is not the list price, accounts issue the invoice:
   that is when the stock goes down. Names and notes people typed are shown exactly as typed (data-noi18n). */

const DS_STATE = { PRICE_APPROVAL: ['Price waiting for the CFO', 'SUBMITTED'], READY: ['Ready for its invoice', 'ACCEPTED'], INVOICED: ['Invoiced', 'RECEIVED'], REJECTED: ['Turned down', 'REJECTED'], CANCELLED: ['Cancelled', 'DRAFT'] };
const dsBadge = (s) => `<span class="badge b-${DS_STATE[s][1]}">${DS_STATE[s][0]}</span>`;
const dsIsMgr = () => state.me?.role === 'WAREHOUSE_MANAGER';
const dsName = (s) => `<span data-noi18n>${esc(s)}</span>`;

// ───────────────────────── the list ─────────────────────────
async function DirectSales(main, _p, query) {
  const tabs = { open: ['Not invoiced yet', 'PRICE_APPROVAL,READY'], invoiced: ['Invoiced', 'INVOICED'], closed: ['Stopped', 'REJECTED,CANCELLED'] };
  const tab = tabs[query.tab] ? query.tab : 'open';
  const list = await GET('/api/direct-sales?status=' + tabs[tab][1]);
  main.innerHTML = head('Direct Sales', 'Goods sold from the warehouse or factory straight to a customer',
    `${dsIsMgr() ? '<a class="btn primary" href="#/direct-sales/new">New sale</a>' : '<a class="btn" href="#/selling-prices">Selling prices</a>'}<a class="btn" href="#/company-sales">Company Sales</a>${exportBtns(false)}`) + `
    <div class="card"><div class="card-h no-print"><div class="seg">${Object.entries(tabs).map(([k, v]) => `<a class="${k === tab ? 'on' : ''}" href="#/direct-sales?tab=${k}">${v[0]}</a>`).join('')}</div></div>
    <div class="tbl-wrap"><table class="t"><thead><tr><th>Number</th><th>Date</th><th>Customer</th><th>Items</th><th class="num">Before VAT (SAR)</th><th>Status</th><th>Invoice</th></tr></thead><tbody>
    ${list.map((d) => `<tr class="click" data-href="#/direct-sales/${d.id}"><td><b class="code">${esc(d.number)}</b>${dsIsMgr() ? '' : ` ${srcTag(d.source_code, d.source_name)}`}</td><td class="nowrap" data-noi18n>${fmtDate(d.sale_date)}</td><td>${dsName(d.customer_name)}</td>
      <td>${dsName(d.items.slice(0, 3).join(', '))}${d.items.length > 3 ? ` <span class="muted" data-noi18n>+${d.items.length - 3}</span>` : ''}</td><td class="num" data-noi18n>${sar(d.subtotal_h)}</td><td>${dsBadge(d.status)}</td><td class="code">${esc(d.invoice_number || '')}</td></tr>`).join('') || '<tr><td colspan="7" class="empty">No sales here.</td></tr>'}
    </tbody></table></div></div>`;
  clickRows(main);
  wireExport(main, `direct-sales-${tab}`, () => [{ name: 'Direct sales', header: ['Number', 'Date', 'From', 'Customer', 'Items', 'Before VAT', 'Status', 'Invoice'],
    rows: list.map((d) => [d.number, d.sale_date, d.source_name, d.customer_name, d.items.join(', '), sarNum(d.subtotal_h), DS_STATE[d.status][0], d.invoice_number || '']) }]);
}

// ───────────────────────── a new sale (the warehouse or factory manager) ─────────────────────────
async function DirectSaleNew(main, _p, query) {
  const [o, from] = await Promise.all([GET('/api/direct-sales/options'), query.from ? GET('/api/direct-sales/' + Number(query.from)) : null]);
  main.innerHTML = head('New sale', 'The stock goes down when accounts issue the invoice. Hand over the goods after that.', '<a class="btn" href="#/direct-sales">Back</a>') + `<div class="stack">
    <div class="card card-b"><div class="form-grid"><label class="f">Customer<select class="input" id="ds-cust" data-noi18n><option value="">${esc(tr('Choose…'))}</option>${o.customers.map((c) => opt(c.id, c.name, from?.customer_id)).join('')}</select>
      <span class="muted small">Not in the list? Ask accounts to add the customer.</span></label>
      <label class="f">Note (optional)<input class="input" id="ds-note" maxlength="300" value="${esc(from?.note || '')}"></label></div></div>
    <div class="card"><div class="card-h"><h2>What is sold</h2><span class="muted">Prices before VAT</span></div>${itemPicker(o.items)}
      <div class="tbl-wrap"><table class="t"><thead><tr><th style="width:42%;min-width:210px">Item</th><th class="num">Can be sold</th><th class="num">Quantity</th><th class="num">Price SAR</th><th class="num">Amount SAR</th><th></th></tr></thead><tbody id="ds-lines"></tbody></table></div>
      <div class="card-b"><button class="btn" id="ds-add">+ Add line</button></div></div>
    <div class="card card-b" id="ds-why" hidden><div class="note warn">A price here is not the list price, so the CFO has to approve this sale first.</div>
      <label class="f" style="margin-top:10px">Why this price?<input class="input" id="ds-reason" maxlength="300"></label></div>
    <div class="actionbar"><div class="grow" id="ds-sum"></div><button class="btn primary lg" id="ds-save">Record sale</button></div></div>`;
  const addLine = (l) => {
    const it = l && o.items.find((i) => i.id === l.item_id), row = document.createElement('tr');
    row.innerHTML = `<td><input class="input it" list="items-dl" placeholder="Type code or name…" style="width:100%" value="${it ? esc(`${it.item_code} · ${it.item_name}`) : ''}"><div class="muted it-ok"></div></td>
      <td class="num av" data-noi18n></td><td class="num"><input class="qty" inputmode="numeric" pattern="[0-9]*" placeholder="0" aria-label="Quantity" value="${it ? l.quantity : ''}"></td>
      <td class="num"><input class="money price" inputmode="decimal" placeholder="0.00" aria-label="Price SAR" value="${it ? sarIn(l.unit_price_h) : ''}"><div class="muted small lp"></div></td><td class="num am" data-noi18n></td><td><button type="button" class="btn sm ghost rm">Remove</button></td>`;
    $('#ds-lines', main).appendChild(row);
    return row;
  };
  const say = (el, html) => { if (el.dataset.said !== html) { el.dataset.said = html; el.innerHTML = html; } };
  const read = () => {
    const lines = []; let badN = 0, sub = 0, vat = 0, special = false;
    for (const row of $$('#ds-lines tr', main)) {
      const typed = $('.it', row).value.trim(), it = findItem(o.items, typed), qv = $('.qty', row).value.trim(), q = Number(qv), pv = $('.price', row).value.trim(), p = parseSar(pv);
      const over = it && q > it.available, price = p === null ? it?.price_h ?? null : p;
      const qOk = Number.isInteger(q) && q > 0 && !over, pOk = price !== null && !Number.isNaN(price) && price > 0;
      $('.qty', row).classList.toggle('err', !!qv && !qOk);
      $('.price', row).classList.toggle('err', !!pv && !pOk);
      $('.price', row).placeholder = it?.price_h != null ? sarIn(it.price_h) : '0.00';
      $('.av', row).textContent = it ? n0(it.available) : '';
      say($('.it-ok', row), !typed ? '' : !it ? '<span class="neg">Unknown item — pick from the list</span>' : over ? '<span class="neg">More than can be sold</span>' : `<span class="ar" data-noi18n>${esc(it.item_name_ar || '')}</span>`);
      say($('.lp', row), !it ? '' : it.price_h == null ? 'No list price' : p !== null && p !== it.price_h ? `<span>List price</span> <span data-noi18n>${sar(it.price_h)}</span>` : '');
      if (!typed && !qv && !pv) { $('.am', row).textContent = ''; continue; }
      if (!it || !qOk || !pOk || lines.some((l) => l.item_id === it.id)) { badN++; $('.am', row).textContent = ''; continue; }
      const a = q * price;
      $('.am', row).textContent = sar(a);
      sub += a; vat = Math.round((sub * o.vat_rate_bp) / 10000);
      if (price !== it.price_h) special = true;
      lines.push({ item_id: it.id, quantity: q, unit_price: pv || null });
    }
    $('#ds-why', main).hidden = !special;
    const reason = !special || $('#ds-reason', main).value.trim();
    $('#ds-sum', main).innerHTML = badN ? '<span class="note bad">Complete or remove incomplete lines</span>'
      : `<span>Before VAT</span> <b data-noi18n>${sar(sub)}</b> · <span>VAT</span> <b data-noi18n>${sar(vat)}</b> · <span>Total</span> <b data-noi18n>${sar(sub + vat)}</b> <span>SAR</span>`;
    $('#ds-save', main).disabled = !!badN || !lines.length || !$('#ds-cust', main).value || !reason;
    $('#ds-save', main).textContent = special ? tr('Send to the CFO') : tr('Record sale');
    return { lines, special };
  };
  if (from) from.lines.forEach(addLine); else addLine();
  $('#ds-add', main).onclick = () => $('.it', addLine()).focus();
  main.addEventListener('input', () => { state.dirty = true; read(); });
  main.addEventListener('click', (e) => { if (e.target.matches('.rm')) { e.target.closest('tr').remove(); read(); } });
  $('#ds-save', main).onclick = (e) => busy(e.target, async () => {
    const { lines, special } = read();
    const d = await api('POST', '/api/direct-sales', { customer_id: $('#ds-cust', main).value, note: $('#ds-note', main).value, price_reason: special ? $('#ds-reason', main).value : null, lines });
    state.dirty = false; toast(d.status === 'READY' ? 'Sale recorded. Accounts will issue the invoice.' : 'Sent to the CFO to approve the price');
    location.hash = '#/direct-sales/' + d.id;
  });
  read();
}

// ───────────────────────── one sale ─────────────────────────
async function DirectSaleView(main, { id }) {
  const d = await GET('/api/direct-sales/' + id);
  const books = !dsIsMgr(), waiting = ['PRICE_APPROVAL', 'READY'].includes(d.status);
  const acts = [];
  if (d.can.withdraw) acts.push('<button class="btn" data-a="stop">Withdraw sale</button>');
  if (d.can.reject) acts.push('<button class="btn" data-a="stop">Turn down</button>');
  if (d.can.decide) acts.push('<button class="btn" data-a="no">Reject price</button><button class="btn primary" data-a="yes">Approve price</button>');
  if (d.can.invoice) acts.push('<button class="btn primary" data-a="invoice">Issue invoice</button>');
  if (dsIsMgr() && ['REJECTED', 'CANCELLED'].includes(d.status)) acts.push(d.from_lead_id ? `<a class="btn" href="#/company-sales/${d.from_lead_id}">Open the quote</a>` : `<a class="btn" href="#/direct-sales/new?from=${d.id}">Record again</a>`);
  if (d.invoice_id && books) acts.push(`<a class="btn" href="#/cust-invoices/${d.invoice_id}">Open invoice</a>`);
  if (d.status === 'INVOICED') acts.push('<button class="btn" data-print>Print / PDF</button>');
  const NOTE = { PRICE_APPROVAL: ['warn', 'Waiting for the CFO to approve the price. Do not hand over the goods yet.'], READY: ['warn', 'Waiting for accounts to issue the invoice. Do not hand over the goods yet.'], INVOICED: ['ok', 'Invoiced and taken out of stock. The goods can be handed over.'],
    REJECTED: ['bad', 'This sale was turned down. No stock was moved.'], CANCELLED: ['bad', d.invoice_id ? 'The invoice was cancelled and the goods are back in stock.' : 'This sale was withdrawn. No stock was moved.'] }[d.status];
  const short = d.lines.some((l) => l.short), special = d.lines.some((l) => l.unit_price_h !== l.list_price_h), back = d.lines.some((l) => l.returned);
  const margin = books && d.cost_h != null ? d.subtotal_h - d.cost_h : null;
  const fact = (k, v) => `<div><div class="k">${k}</div><div>${v}</div></div>`;
  main.innerHTML = head(`<span data-noi18n>${esc(d.number)}</span> ${dsBadge(d.status)}`, `${dsName(d.customer_name)} · ${srcTag(d.source_code, d.source_name)}`, acts.join('')) + `<div class="stack">
    <div class="note ${NOTE[0]}"><span>${NOTE[1]}</span>${d.decision_note ? ` ${dsName(d.decision_note)}` : ''}</div>
    ${short ? '<div class="note bad">There is not enough stock for this sale now. Count the item or withdraw the sale.</div>' : ''}
    ${d.over_limit ? `<div class="note ${d.status === 'READY' ? 'bad' : 'warn'}"><span>This sale takes the customer over their credit limit of SAR</span> <span data-noi18n>${sar(d.credit_limit_h)}</span>. <span>Only the CFO can issue the invoice.</span></div>` : ''}
    ${special && d.price_reason ? `<div class="note"><b>Why this price?</b> ${dsName(d.price_reason)}</div>` : ''}
    <div class="card"><div class="tbl-wrap"><table class="t"><thead><tr><th>Code</th><th>Item</th>${waiting ? '<th class="num">Stock</th>' : ''}<th class="num">Quantity</th>${back ? '<th class="num">Returned</th>' : ''}${special ? '<th class="num">List price</th>' : ''}<th class="num">Price SAR</th>${books ? '<th class="num no-print">Cost price</th>' : ''}<th class="num">Amount SAR</th></tr></thead><tbody>
      ${d.lines.map((l) => `<tr><td class="code">${esc(l.item_code)}</td><td data-noi18n>${itemCell(l)}</td>${waiting ? `<td class="num ${l.short ? 'neg' : ''}" data-noi18n>${n0(l.stock)}</td>` : ''}<td class="num" data-noi18n>${n0(l.quantity)}</td>${back ? `<td class="num" data-noi18n>${l.returned || ''}</td>` : ''}
        ${special ? `<td class="num" data-noi18n>${sar(l.list_price_h)}</td>` : ''}<td class="num ${books && l.unit_cost_h != null && l.unit_price_h < l.unit_cost_h ? 'neg' : ''}" data-noi18n>${l.unit_price_h !== l.list_price_h ? `<b>${sar(l.unit_price_h)}</b>` : sar(l.unit_price_h)}</td>${books ? `<td class="num muted no-print" data-noi18n>${sar(l.unit_cost_h)}</td>` : ''}<td class="num" data-noi18n>${sar(l.amount_h)}</td></tr>`).join('')}
      </tbody></table></div><div class="card-b summary">${fact('Before VAT', `<span data-noi18n>${sar(d.subtotal_h)}</span>`)}${fact('VAT', `<span data-noi18n>${sar(d.vat_h)}</span>`)}${fact('Total', `<b data-noi18n>${sar(d.total_h)}</b>`)}</div></div>
    ${books ? `<div class="card card-b summary no-print">${fact('Cost of the goods', `<span data-noi18n>${sar(d.cost_h)}</span>`)}${fact('Profit before VAT', margin == null ? '—' : `<b class="${margin < 0 ? 'neg' : 'pos'}" data-noi18n>${sar(margin)} (${Math.round((margin / d.subtotal_h) * 1000) / 10}%)</b>`)}
      ${waiting ? fact('Customer owes now', `<span data-noi18n>${sar(d.customer_owed_h)}</span>`) + fact('Overdue', `<span class="${d.customer_overdue_h > 0 ? 'neg' : ''}" data-noi18n>${sar(d.customer_overdue_h)}</span>`) : ''}</div>` : ''}
    <div class="card card-b summary">${fact('Recorded by', `${dsName(d.created_by_name)}<div class="muted" data-noi18n>${fmtTime(d.created_at)}</div>`)}${d.decided_by_name ? fact(d.status === 'READY' || d.status === 'INVOICED' ? 'Price approved by' : 'Stopped by', `${dsName(d.decided_by_name)}<div class="muted" data-noi18n>${fmtTime(d.decided_at)}</div>`) : ''}
      ${d.invoice_number ? fact('Invoice', `<span class="code">${esc(d.invoice_number)}</span>`) : ''}${d.note ? fact('Note', dsName(d.note)) : ''}</div></div>`;
  addHistory(main, 'direct_sale', d.id);
  wireExport(main, '', () => []);
  main.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-a]'); if (!b) return;
    const a = b.dataset.a;
    if (a === 'invoice') return formModal({ title: 'Issue invoice', ok: 'Issue invoice', note: `<div class="note"><span>The goods leave the stock now and their cost is booked with the sale.</span> <span>${d.zatca === 'real' ? CI_REAL : CI_TYPED}</span></div>`,
      fields: [{ name: 'date', label: 'Invoice date', type: 'date', value: state.me.today, required: true, attrs: `max="${state.me.today}"` }, { name: 'due_date', label: 'Due date (empty: from the customer\'s days to pay)', type: 'date' }, ...(d.zatca === 'real' ? [] : [{ name: 'einvoice_no', label: 'E-invoice number' }]), { name: 'notes', label: 'Notes', value: d.note || '', full: true }],
      save: async (v) => { const r = await api('POST', `/api/direct-sales/${d.id}/invoice`, v); toast('Invoice issued — stock taken out'); location.hash = '#/cust-invoices/' + r.invoice_id; } });
    if (a === 'yes') { if (await modal({ title: 'Approve this price?', ok: 'Approve price', body: '<p>Accounts can then issue the invoice.</p>' })) busy(b, async () => { await api('POST', `/api/direct-sales/${d.id}/price`, { approve: true }); toast('Price approved'); router(); }); return; }
    const no = a === 'no';
    const why = await modal({ title: no ? 'Reject this price?' : 'Stop this sale?', input: 'Reason (required)', ok: no ? 'Reject price' : 'Stop sale', okClass: 'danger' });
    if (why === false) return;
    if (!why) { toast('A reason is required', true); return; }
    busy(b, async () => { await api('POST', `/api/direct-sales/${d.id}/${no ? 'price' : 'stop'}`, no ? { approve: false, note: why } : { reason: why }); toast(no ? 'Price rejected' : 'Sale stopped'); router(); });
  });
}

// Goods a customer gave back: how many of each item, credited at the price they were sold for (opened from the invoice).
function dsReturnForm(inv) {
  const left = inv.sale.lines.filter((l) => l.quantity > l.returned);
  return dialog({ title: 'Return goods', wide: true, ok: 'Save credit note',
    body: `<div class="note">The goods go back into stock and the customer owes less, at the price they were sold for. Record damaged goods as a write-off after that.</div>
      <table class="t" style="margin-top:10px"><thead><tr><th>Item</th><th class="num">Price SAR</th><th class="num">Can be returned</th><th class="num">Came back</th></tr></thead><tbody>${left.map((l) => `<tr><td data-noi18n>${iName(l)}</td><td class="num" data-noi18n>${sar(l.unit_price_h)}</td><td class="num" data-noi18n>${n0(l.quantity - l.returned)}</td>
        <td class="num"><input class="qty" name="q${l.item_id}" inputmode="numeric" pattern="[0-9]*" placeholder="0" aria-label="Came back"></td></tr>`).join('')}</tbody></table>
      <div class="form-grid" style="margin-top:12px"><label class="f">Date<input class="input" type="date" name="date" value="${esc(state.me.today)}" max="${esc(state.me.today)}"></label>${inv.zatca.mode === 'real' && !inv.zatca.elsewhere ? '' : `<label class="f">E-invoice number<input class="input" name="einvoice_no" maxlength="60" ${inv.zatca.mode === 'real' ? 'required' : ''}></label>`}<label class="f full">Why<input class="input" name="reason" maxlength="300"></label></div>`,
    onOk: async (form) => {
      const f = form.elements;
      const cn = await api('POST', `/api/ar/invoices/${inv.id}/credit`, { date: f.date.value, einvoice_no: f.einvoice_no?.value || null, reason: f.reason.value, returns: left.map((l) => ({ item_id: l.item_id, quantity: f['q' + l.item_id].value.trim() })) });
      toast('Goods back in stock'); location.hash = `#/cust-invoices/${cn.id}`; return true;
    } });
}

// ───────────────────────── the selling price list (set by the CFO) ─────────────────────────
async function SellingPrices(main, _p, query) {
  const list = await GET('/api/selling-prices'), can = isCfo();
  const f = { q: query.q || '', src: query.src || '' }, qq = f.q.toLowerCase();
  const rows = list.filter((i) => (!f.src || i.source_code === f.src) && (!qq || `${i.item_code} ${i.item_name} ${i.item_name_ar || ''}`.toLowerCase().includes(qq)));
  main.innerHTML = head('Selling Prices', 'What customers pay for goods sold from the warehouse or factory, before VAT. Only the CFO sets them.', `<a class="btn" href="#/direct-sales">Direct sales</a>${exportBtns()}`) + `<div class="stack">
    ${filterForm('spf', `<label class="f">From<select class="input" name="src"><option value="">All</option><option value="WH" ${f.src === 'WH' ? 'selected' : ''}>Warehouse</option><option value="FAC" ${f.src === 'FAC' ? 'selected' : ''}>Factory</option></select></label>
      <label class="f grow">Search<input class="input" name="q" value="${esc(f.q)}" placeholder="Code or name"></label>`)}
    ${can ? `<div class="card card-b filters"><label class="f">New prices start on<input class="input" type="date" id="speff" value="${state.me.today}" min="${state.me.today}"></label>
      <label class="f grow">Note (optional)<input class="input" id="spnote" maxlength="200"></label></div>` : ''}
    <div class="card"><div class="tbl-wrap"><table class="t"><thead><tr><th>Code</th><th>Item</th><th>From</th><th class="num">Cost price</th><th class="num">Selling price</th><th>Since</th><th class="num">Margin</th>${can ? '<th class="num">New price</th>' : ''}<th></th></tr></thead><tbody>
      ${rows.map((i) => `<tr data-id="${i.id}"><td class="code">${esc(i.item_code)}</td><td data-noi18n>${itemCell(i)}</td><td>${srcTag(i.source_code, i.source_name)}</td><td class="num" data-noi18n>${sar(i.unit_cost_h)}</td>
        <td class="num">${i.price_h == null ? '<span class="muted">not set</span>' : `<b data-noi18n>${sar(i.price_h)}</b>`}${i.next_price_h != null ? `<div class="muted" data-noi18n>→ ${sar(i.next_price_h)} · ${fmtDate(i.next_price_from)}</div>` : ''}</td>
        <td class="muted" data-noi18n>${fmtDate(i.price_from)}</td><td class="num ${i.margin_pct != null && i.margin_pct < 0 ? 'neg' : ''}" data-noi18n>${i.margin_pct == null ? '—' : `${i.margin_pct}%`}</td>
        ${can ? '<td class="num"><input class="money" inputmode="decimal" placeholder="0.00" aria-label="New price"></td>' : ''}<td><button class="btn sm ghost sphist">History</button></td></tr>`).join('') || `<tr><td colspan="${can ? 9 : 8}" class="empty">No items match.</td></tr>`}</tbody></table></div></div>
    ${can ? '<div class="actionbar"><div class="grow" id="spsum"></div><button class="btn primary lg" id="spsave" disabled>Save new prices</button></div>' : ''}</div>`;
  onFilter(main, 'spf', '#/selling-prices');
  const read = () => {
    const lines = []; let badN = 0;
    for (const inp of $$('tbody input.money', main)) {
      const v = parseSar(inp.value), wrong = Number.isNaN(v) || v === 0;
      inp.classList.toggle('err', wrong);
      if (wrong) badN++; else if (v !== null) lines.push({ item_id: Number(inp.closest('tr').dataset.id), price: inp.value.trim() });
    }
    $('#spsum', main).innerHTML = badN ? '<span class="note bad">Use numbers like 12.50</span>' : `<b>${lines.length}</b> new price(s)`;
    $('#spsave', main).disabled = !!badN || !lines.length;
    return lines;
  };
  main.addEventListener('input', (e) => { if (e.target.matches('tbody input.money')) { state.dirty = true; read(); } });
  main.addEventListener('click', async (e) => {
    if (!e.target.matches('.sphist')) return;
    const it = list.find((i) => i.id === Number(e.target.closest('tr').dataset.id)), h = await GET('/api/selling-prices/' + it.id);
    dialog({ title: `${it.item_code} · ${it.item_name}`, rawTitle: true, ok: 'Close', cancel: null, onOk: () => true,
      body: h.length ? `<table class="t compact"><thead><tr><th>From</th><th class="num">Price</th><th>Note</th><th>By</th></tr></thead><tbody>${h.map((c) => `<tr data-noi18n><td>${fmtDate(c.effective_from)}</td><td class="num"><b>${sar(c.price_h)}</b></td><td>${esc(c.note || '')}</td><td class="muted">${esc(c.created_by_name)}<div>${fmtTime(c.created_at)}</div></td></tr>`).join('')}</tbody></table>` : '<div class="empty">No selling price set yet.</div>' });
  });
  if (can) $('#spsave', main).onclick = (e) => busy(e.target, async () => {
    const r = await api('POST', '/api/selling-prices', { effective_from: $('#speff', main).value, note: $('#spnote', main).value, lines: read() });
    state.dirty = false; toast(r.saved ? 'Selling prices saved' : 'Nothing changed'); router();
  });
  wireExport(main, `selling-prices-${state.me.today}`, () => [{ name: 'Selling prices', header: ['Code', 'Item', 'Source', 'Cost price', 'Selling price', 'Since', 'Margin %'],
    rows: rows.map((i) => [i.item_code, i.item_name, i.source_name, sarNum(i.unit_cost_h), sarNum(i.price_h), i.price_from || '', i.margin_pct ?? '']) }]);
}
