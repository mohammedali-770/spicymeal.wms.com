'use strict';
/* SpicyMeal ERP — purchasing screens: purchase orders, receiving against an order, write-offs & returns, losses. */

const PO_STATE = { DRAFT: ['Draft', 'DRAFT'], PENDING_APPROVAL: ['Waiting for approval', 'SUBMITTED'], APPROVED: ['Approved', 'ACCEPTED'],
  PARTIALLY_RECEIVED: ['Partly delivered', 'DISPATCHED'], RECEIVED: ['Delivered', 'RECEIVED'], CLOSED: ['Closed', 'RECEIVED'], REJECTED: ['Rejected', 'REJECTED'], CANCELLED: ['Cancelled', 'REJECTED'] };
const poBadge = (s) => `<span class="badge b-${PO_STATE[s][1]}">${PO_STATE[s][0]}</span>`;
const KIND_LABEL = { WRITE_OFF: 'Written off', SUPPLIER_RETURN: 'Returned to supplier', BRANCH_RETURN: 'Returned from branch', DIRECT_SALE: 'Sold to a customer', DIRECT_SALE_RETURN: 'Returned by a customer', DIRECT_SALE_CANCEL: 'Customer sale cancelled' };
const REASON_LABEL = { EXPIRED: 'Expired', DAMAGED: 'Damaged', LOST: 'Lost or missing', QUALITY: 'Quality problem', OTHER: 'Other', WRONG_ITEM: 'Wrong item',
  OVER_DELIVERY: 'Delivered too much', NOT_NEEDED: 'Not needed' };
const ADJ_REASONS = { WRITE_OFF: ['EXPIRED', 'DAMAGED', 'LOST', 'QUALITY', 'OTHER'], SUPPLIER_RETURN: ['DAMAGED', 'WRONG_ITEM', 'QUALITY', 'OVER_DELIVERY', 'OTHER'], BRANCH_RETURN: ['NOT_NEEDED', 'WRONG_ITEM', 'DAMAGED', 'OTHER'] };
const isPoMgr = () => state.me.role === 'WAREHOUSE_MANAGER';
const isAdminUser = () => state.me.role === 'ADMIN' || state.me.role === 'CFO'; // who may approve an order above the limit
const money2 = (h) => (h == null ? '' : (h / 100).toFixed(2));

// ───────────────────────── list + suggestions ─────────────────────────
async function PurchaseOrders(main, params, query) {
  const tab = query.tab || 'open';
  const tabs = { open: ['Open', 'DRAFT,PENDING_APPROVAL,APPROVED,PARTIALLY_RECEIVED'], done: ['Delivered', 'RECEIVED,CLOSED'], stopped: ['Rejected / cancelled', 'REJECTED,CANCELLED'] };
  const [list, sug] = await Promise.all([GET('/api/po?status=' + tabs[tab][1]), isPoMgr() && tab === 'open' ? GET('/api/po/suggestions') : null]);
  const waiting = list.filter((p) => p.status === 'PENDING_APPROVAL').length;
  main.innerHTML = head('Purchase Orders', isAdminUser() ? 'Orders to suppliers — the large ones wait for your approval' : 'Orders to suppliers, from request to delivery',
    isPoMgr() ? '<a class="btn primary" href="#/po/new">New purchase order</a>' : '') + `<div class="stack">
    ${isAdminUser() && waiting ? `<div class="note warn"><b>${waiting} purchase order${waiting > 1 ? 's' : ''} waiting for your approval</b></div>` : ''}
    ${sug && sug.groups.length ? `<div class="card"><div class="card-h"><h2>Suggested orders</h2><span class="muted">From the last 28 days of usage · delivery ${sug.lead_days} days · keep ${sug.cover_days} days of stock</span></div>
      ${sug.groups.map((g) => `<div class="card-b" style="border-top:1px solid var(--line)"><div class="row" style="justify-content:space-between;flex-wrap:wrap"><b>${g.supplier_name ? esc(g.supplier_name) : 'No supplier yet'}</b>
        <span class="muted">${g.lines.length} item${g.lines.length > 1 ? 's' : ''} · about SAR ${sar(g.total_h)}</span>
        <a class="btn primary sm" href="#/po/new?suggest=${g.supplier_id || 0}">Create order</a>
        <a class="btn sm" href="#/quotes/new?suggest=${g.supplier_id || 0}">Ask for a quotation</a></div>
        <div class="tbl-wrap"><table class="t"><thead><tr><th>Item</th><th class="num">In stock</th><th class="num">On order</th><th class="num">Used per day</th><th class="num">Lasts</th><th class="num">Suggested</th></tr></thead><tbody>
        ${g.lines.map((l) => `<tr><td><span class="code">${esc(l.item_code)}</span> ${iName(l)}</td><td class="num ${l.stock <= 0 ? 'neg' : ''}">${n0(l.stock)}</td><td class="num">${l.on_order ? n0(l.on_order) : '—'}</td>
          <td class="num">${l.daily || '—'}</td><td class="num">${l.days_left == null ? '—' : l.days_left + ' days'}</td><td class="num"><b>${n0(l.suggested)}</b></td></tr>`).join('')}</tbody></table></div></div>`).join('')}</div>` : ''}
    <div class="card"><div class="card-h no-print"><div class="seg">${Object.entries(tabs).map(([k, v]) => `<a class="${k === tab ? 'on' : ''}" href="#/po?tab=${k}">${v[0]}</a>`).join('')}</div></div>
    <div class="tbl-wrap"><table class="t"><thead><tr><th>Number</th><th>Supplier</th><th>Date</th><th>Expected</th><th class="num">Total SAR</th><th class="num">Delivered</th><th>Status</th></tr></thead><tbody>
    ${list.map((p) => `<tr class="click" data-href="#/po/${p.id}"><td><b>${esc(p.number)}</b>${isPoMgr() ? '' : ` ${srcTag(p.source_code, p.source_name)}`}</td><td>${esc(p.supplier_name)}</td><td>${fmtDate(p.order_date)}</td><td>${fmtDate(p.expected_date)}</td>
      <td class="num">${sar(p.total_h)}</td><td class="num">${n0(p.received_qty)} / ${n0(p.ordered_qty)}</td><td>${poBadge(p.status)}</td></tr>`).join('') || emptyRow(7, 'No purchase orders here. Start one when stock runs low or a supplier quotation is accepted.', canOpen('po/new') ? '#/po/new' : '', 'New purchase order')}
    </tbody></table></div></div></div>`;
  clickRows(main);
}

// ───────────────────────── new / edit a draft ─────────────────────────
async function POEditor(main, params, query) {
  const h = await GET('/api/po/hints');
  const po = params.id ? await GET('/api/po/' + params.id) : null;
  if (po && po.status !== 'DRAFT') { location.replace('#/po/' + po.id); return; }
  let start = po ? po.lines.map((l) => ({ item_id: l.item_id, quantity: l.quantity, price_h: l.unit_price_h })) : [];
  let supplierName = po ? po.supplier_name : '';
  if (!po && query.suggest !== undefined) {
    const g = (await GET('/api/po/suggestions')).groups.find((x) => (x.supplier_id || 0) === Number(query.suggest));
    if (g) { start = g.lines.map((l) => ({ item_id: l.item_id, quantity: l.suggested, price_h: l.price_h })); supplierName = g.supplier_name || ''; }
  }
  // from a quotation: its supplier, items and prices; the order stays linked to it
  const quote = !po && query.quote ? await GET('/api/quotes/' + Number(query.quote)) : null;
  if (quote) { start = quote.lines.filter((l) => l.unit_price_h != null).map((l) => ({ item_id: l.item_id, quantity: l.quantity || '', price_h: l.unit_price_h })); supplierName = quote.supplier_name; }
  const limit = h.settings.approval_limit_h;
  main.innerHTML = head(po ? `Edit ${esc(po.number)}` : 'New purchase order', 'What you want the supplier to deliver', `<a class="btn" href="${po ? '#/po/' + po.id : quote ? '#/quotes/' + quote.id : '#/po'}">Back</a>`) + `<div class="stack">
    ${quote ? `<div class="note">Filled in from quotation <b data-noi18n>${esc(quote.number)}</b>. Check the quantities before you place the order.</div>` : ''}
    <div class="card"><div class="card-b filters">
      <label class="f grow">Supplier<input class="input" id="psup" list="psup-dl" value="${esc(supplierName)}" placeholder="e.g. ABC Food" autocomplete="off"></label>
      <datalist id="psup-dl">${h.suppliers.map((s) => `<option value="${esc(s.supplier_name)}">`).join('')}</datalist>
      <label class="f">Expected delivery<input class="input" type="date" id="pexp" value="${esc(po?.expected_date || '')}" min="${state.me.today}"></label></div>
    ${itemPicker(h.items)}
    <div class="tbl-wrap"><table class="t"><thead><tr><th style="width:44%">Item</th><th class="num">Quantity</th><th class="num">Unit price SAR</th><th class="num">Amount</th><th></th></tr></thead><tbody id="pl"></tbody></table></div>
    <div class="card-b row"><button class="btn" id="padd">+ Add line</button><span class="grow"></span>
      <label class="f grow">Note to the supplier (optional)<input class="input" id="pnote" value="${esc(po?.notes || '')}"></label></div></div>
    <div class="actionbar"><div class="grow" id="psum"></div><button class="btn lg" id="psave">Save draft</button><button class="btn primary lg" id="pplace">Place order</button></div></div>`;
  const addLine = (l) => {
    const it = l && h.items.find((i) => i.id === l.item_id);
    const tr = document.createElement('tr');
    tr.innerHTML = `<td><input class="input it" list="items-dl" placeholder="Type code or name…" style="width:100%" value="${it ? esc(it.item_code + ' · ' + it.item_name) : ''}"><div class="muted it-ok"></div></td>
      <td class="num"><input class="qty" inputmode="numeric" pattern="[0-9]*" placeholder="0" value="${l ? l.quantity : ''}"></td>
      <td class="num"><input class="money price" inputmode="decimal" placeholder="0.00" value="${l ? money2(l.price_h) : ''}"></td><td class="num amt">—</td><td><button class="btn sm ghost rm">Remove</button></td>`;
    $('#pl', main).appendChild(tr);
    return tr;
  };
  const read = () => {
    const lines = []; let bad = 0, total = 0;
    for (const tr of $$('#pl tr', main)) {
      const it = findItem(h.items, $('.it', tr).value);
      const price = $('.price', tr);
      // a newly chosen item gets its last purchase price (or cost price) as a starting point
      if (it && !price.value.trim() && tr.dataset.filled !== String(it.id)) { price.value = money2(it.last_price_h ?? it.cost_h); tr.dataset.filled = String(it.id); }
      const qv = $('.qty', tr).value.trim(), q = Number(qv), pv = price.value.trim().replace(/,/g, '');
      const priceOk = /^\d+(\.\d{1,2})?$/.test(pv);
      const empty = !$('.it', tr).value.trim() && !qv;
      $('.it-ok', tr).innerHTML = it ? `<span class="ar">${esc(it.item_name_ar || '')}</span>` : ($('.it', tr).value.trim() ? '<span class="neg">Unknown item — pick from the list</span>' : '');
      const ok = empty || (it && Number.isInteger(q) && q > 0 && priceOk);
      $('.qty', tr).classList.toggle('err', !empty && qv !== '' && !(Number.isInteger(q) && q > 0));
      price.classList.toggle('err', !empty && !priceOk);
      const amt = ok && !empty ? Math.round(q * Number(pv) * 100) : null;
      $('.amt', tr).textContent = amt == null ? '—' : sar(amt);
      if (!ok) bad++; else if (!empty) { lines.push({ item: it, item_id: it.id, quantity: q, unit_price: pv }); total += amt; }
    }
    const supOk = $('#psup', main).value.trim();
    $('#psum', main).innerHTML = bad ? '<span class="note bad">Complete or remove incomplete lines</span>'
      : `<b>${lines.length}</b> line${lines.length === 1 ? '' : 's'} · Total <b>SAR ${sar(total)}</b> <span class="${total > limit ? 'neg' : 'muted'}">· ${total > limit ? `Above SAR ${sar(limit)}: the CFO must approve it` : `Within SAR ${sar(limit)}: approved as soon as you place it`}</span>`;
    $('#psave', main).disabled = $('#pplace', main).disabled = !!bad || !lines.length || !supOk;
    return { lines, total };
  };
  if (start.length) start.forEach(addLine); else addLine();
  $('#padd', main).onclick = () => $('.it', addLine()).focus();
  main.addEventListener('input', () => { state.dirty = true; read(); });
  main.addEventListener('click', (e) => { if (e.target.matches('.rm')) { e.target.closest('tr').remove(); read(); } });
  const send = async (btn, place) => {
    const { lines, total } = read();
    const sup = $('#psup', main).value.trim();
    if (place && !await modal({ title: `Place this order with ${sup}?`, ok: 'Place order',
      body: `<p>Total <b>SAR ${sar(total)}</b>. ${total > limit ? 'It goes to the CFO for approval first.' : 'It is approved straight away and ready to send to the supplier.'}</p>` })) return;
    await busy(btn, async () => {
      const body = { supplier_name: sup, expected_date: $('#pexp', main).value || null, notes: $('#pnote', main).value, place, quote_id: quote?.id, lines: lines.map(({ item_id, quantity, unit_price }) => ({ item_id, quantity, unit_price })) };
      const saved = po ? await api('PUT', '/api/po/' + po.id, body) : await api('POST', '/api/po', body);
      state.dirty = false;
      toast(!place ? 'Draft saved' : saved.status === 'PENDING_APPROVAL' ? `${saved.number} sent for approval` : `${saved.number} approved — send it to the supplier`);
      location.hash = '#/po/' + saved.id;
    });
  };
  $('#psave', main).onclick = (e) => send(e.target, false);
  $('#pplace', main).onclick = (e) => send(e.target, true);
  read();
}

// ───────────────────────── one purchase order ─────────────────────────
async function PODetail(main, { id }) {
  const po = await GET('/api/po/' + id);
  const mgr = isPoMgr(), fin = ['ACCOUNTANT', 'CFO'].includes(state.me.role);
  const canReceive = mgr && ['APPROVED', 'PARTIALLY_RECEIVED'].includes(po.status);
  const acts = ['<a class="btn" href="#/po">Back</a>'];
  if (mgr && po.status === 'DRAFT') acts.push(`<a class="btn primary" href="#/po/${po.id}/edit">Edit and place</a>`);
  if (canReceive) acts.push(`<a class="btn primary" href="#/po/${po.id}/receive">Receive delivery</a>`);
  if (canReceive && !po.sent_at) acts.push('<button class="btn" data-a="sent">Mark as sent to supplier</button>');
  if (mgr && ['DRAFT', 'PENDING_APPROVAL', 'APPROVED'].includes(po.status) && !po.receipts.length) acts.push('<button class="btn" data-a="cancel">Cancel order</button>');
  if (mgr && po.status === 'PARTIALLY_RECEIVED') acts.push('<button class="btn" data-a="close">Close — rest not coming</button>');
  if (isAdminUser() && po.status === 'PENDING_APPROVAL') acts.push('<button class="btn" data-a="reject">Reject</button><button class="btn primary" data-a="approve">Approve</button>');
  if (po.status !== 'DRAFT') acts.push('<button class="btn" data-a="print">Print / PDF</button>');
  const note = po.status === 'PENDING_APPROVAL' ? `<div class="note warn">${isAdminUser() ? 'Waiting for your approval' : 'Waiting for the CFO'}: ${po.total_h > po.approval_limit_h ? 'the total' : 'together with other orders placed with this supplier today, the total'} is above SAR ${sar(po.approval_limit_h)}.</div>`
    : po.status === 'REJECTED' ? `<div class="note bad"><b>Rejected</b> by ${esc(po.rejected_by_name || '')} · ${fmtTime(po.rejected_at)} — ${esc(po.reject_reason)}</div>`
      : ['CANCELLED', 'CLOSED'].includes(po.status) && po.close_reason ? `<div class="note">${po.status === 'CLOSED' ? 'Closed with items not delivered' : 'Cancelled'}: ${esc(po.close_reason)}</div>`
        : po.status === 'APPROVED' && mgr ? `<div class="note ok">${po.sent_at ? `Sent to the supplier ${fmtTime(po.sent_at)}.` : 'Approved. Print or share it with the supplier, then mark it as sent.'} When the goods arrive, press Receive delivery.</div>` : '';
  main.innerHTML = head(`${esc(po.number)} ${poBadge(po.status)}`, `${esc(po.supplier_name)} · ${srcTag(po.source_code, po.source_name)}`, `<span class="row no-print">${acts.join('')}</span>`) + `<div class="stack">
    ${note}
    <div class="card card-b doc">${docHead(po.company, 'Purchase Order', `<div><b>${esc(po.number)}</b></div><div>Date ${fmtDate(po.order_date)}</div>${po.expected_date ? `<div>Deliver by ${fmtDate(po.expected_date)}</div>` : ''}`)}
      <div class="summary" style="margin:12px 0"><div><div class="k">Supplier</div><div class="v">${esc(po.supplier_name)}</div>${po.supplier_contact || po.supplier_phone ? `<div class="muted">${esc([po.supplier_contact, po.supplier_phone].filter(Boolean).join(' · '))}</div>` : ''}</div>
        <div><div class="k">Deliver to</div><div class="v">${esc(srcLabel(po.source_code, po.source_name))}</div></div>
        <div><div class="k">Ordered by</div><div class="v">${esc(po.created_by_name)}</div></div>
        ${po.approved_at ? `<div><div class="k">Approved</div><div class="v" style="font-size:14px">${po.approved_by_name ? esc(po.approved_by_name) : 'Within the limit'} · ${fmtTime(po.approved_at)}</div></div>` : ''}</div>
      <div class="tbl-wrap"><table class="t"><thead><tr><th>Code</th><th>Item</th><th>Unit</th><th class="num">Ordered</th><th class="num">Unit price</th><th class="num">Amount</th><th class="num no-print">Delivered</th><th class="num no-print">Still to come</th></tr></thead><tbody>
      ${po.lines.map((l) => `<tr><td class="code">${esc(l.item_code)}</td><td>${itemCell(l)}</td><td class="muted">${esc(l.unit || '')}</td><td class="num"><b>${n0(l.quantity)}</b></td><td class="num">${sar(l.unit_price_h)}</td><td class="num">${sar(l.unit_price_h * l.quantity)}</td>
        <td class="num no-print ${l.received > l.quantity ? 'neg' : ''}">${n0(l.received)}</td><td class="num no-print">${l.received >= l.quantity ? '<span class="muted">—</span>' : n0(l.quantity - l.received)}</td></tr>`).join('')}</tbody>
      <tfoot><tr><td colspan="5" class="num"><b>Total SAR (before VAT)</b></td><td class="num"><b>${sar(po.total_h)}</b></td><td class="no-print" colspan="2"></td></tr></tfoot></table></div>
      ${po.notes ? `<div class="note" style="margin-top:12px">Note: ${esc(po.notes)}</div>` : ''}</div>
    ${po.receipts.length ? `<div class="card no-print"><div class="card-h"><h2>Supplier deliveries</h2></div><div class="tbl-wrap"><table class="t"><thead><tr><th>Receipt</th><th>Date</th><th>Supplier invoice</th><th class="num">Units</th><th>Received by</th></tr></thead><tbody>
      ${po.receipts.map((r) => `<tr><td>${fin ? `<a href="#/invoices/${r.id}">Receipt #${r.id}</a>` : `Receipt #${r.id}`}</td><td>${fmtDate(r.received_date)}</td><td>${esc(r.invoice_no || '—')}</td><td class="num">${n0(r.units)}</td><td class="muted">${esc(r.received_by_name)}</td></tr>`).join('')}</tbody></table></div></div>` : ''}
  </div>`;
  addHistory(main, 'purchase_order', po.id);
  main.addEventListener('click', async (e) => {
    const a = e.target.dataset.a; if (!a) return;
    if (a === 'print') return window.print();
    const run = (fn, msg) => busy(e.target, async () => { await fn(); toast(msg); router(); });
    if (a === 'sent') return run(() => api('POST', `/api/po/${po.id}/sent`, {}), 'Marked as sent');
    if (a === 'approve') {
      if (await modal({ title: `Approve ${po.number}?`, body: `<p><b>SAR ${sar(po.total_h)}</b> to ${esc(po.supplier_name)}.</p>`, ok: 'Approve' })) run(() => api('POST', `/api/po/${po.id}/approve`, {}), 'Approved');
    }
    if (a === 'reject') {
      const why = await modal({ title: `Reject ${po.number}?`, input: 'Reason (the manager will see it)', ok: 'Reject', okClass: 'danger' });
      if (why) run(() => api('POST', `/api/po/${po.id}/reject`, { reason: why }), 'Rejected');
    }
    if (a === 'cancel') {
      if (await modal({ title: `Cancel ${po.number}?`, body: '<p>Nothing has been delivered on it yet.</p>', ok: 'Cancel order', okClass: 'danger', cancel: 'Keep' })) run(() => api('POST', `/api/po/${po.id}/close`, {}), 'Cancelled');
    }
    if (a === 'close') {
      const why = await modal({ title: `Close ${po.number}?`, input: 'Why will the rest not be delivered?', ok: 'Close order' });
      if (why) run(() => api('POST', `/api/po/${po.id}/close`, { reason: why }), 'Closed');
    }
  });
}

// ───────────────────────── receive a delivery against an order ─────────────────────────
async function POReceive(main, { id }) {
  const po = await GET('/api/po/' + id);
  if (!['APPROVED', 'PARTIALLY_RECEIVED'].includes(po.status)) { location.replace('#/po/' + po.id); return; }
  main.innerHTML = head(`Receive delivery — ${esc(po.number)}`, `${esc(po.supplier_name)} · enter what actually arrived`, `<a class="btn" href="#/po/${po.id}">Back</a>`) + `<div class="stack">
    <div class="card"><div class="card-b filters">
      <label class="f">Date received<input class="input" type="date" id="rdate" value="${state.me.today}" max="${state.me.today}"></label>
      <label class="f grow">Supplier invoice no.<input class="input" id="rinv" placeholder="If you have it"></label>
      <label class="f grow">Note (optional)<input class="input" id="rnote" placeholder="Delivery note number, remarks"></label></div>
    <div class="tbl-wrap"><table class="t"><thead><tr><th>Code</th><th>Item</th><th class="num">Ordered</th><th class="num">Already delivered</th><th class="num">Arrived now</th><th class="num">Unit price SAR</th><th>Expiry date · batch no. <span class="muted">(optional)</span></th>${isFactoryMgr() ? '<th class="num">Weight kg <span class="muted">(optional)</span></th>' : ''}</tr></thead><tbody>
    ${po.lines.map((l) => `<tr data-item="${l.item_id}" data-left="${Math.max(0, l.quantity - l.received)}"><td class="code">${esc(l.item_code)}</td><td>${itemCell(l)}</td><td class="num">${n0(l.quantity)}</td><td class="num">${n0(l.received)}</td>
      <td class="num"><input class="qty" inputmode="numeric" pattern="[0-9]*" value="${Math.max(0, l.quantity - l.received) || ''}" placeholder="0" aria-label="${esc(l.item_name)} arrived"></td>
      <td class="num"><input class="money price" inputmode="decimal" value="${money2(l.unit_price_h)}" data-po="${money2(l.unit_price_h)}"></td><td><input class="input exp" type="date" min="${state.me.today}" style="width:150px"><input class="input slot" placeholder="Supplier batch no." maxlength="40" style="width:150px;margin-top:4px"></td>${isFactoryMgr() ? '<td class="num"><input class="money kgw" inputmode="decimal" placeholder="kg" style="width:90px"></td>' : ''}</tr>`).join('')}</tbody></table></div>
    <div class="card-b muted">Quantities are filled with what is still to come. Change them to what really arrived. If the delivery note shows a different price, change the price: accounts will see the difference.</div></div>
    <div class="actionbar"><div class="grow" id="rsum"></div><button class="btn primary lg" id="rsave">Confirm receipt</button></div></div>`;
  const read = () => {
    const lines = []; let bad = 0, over = 0, priceUp = 0;
    for (const tr of $$('tbody tr[data-item]', main)) {
      const qv = $('.qty', tr).value.trim(), q = qv === '' ? 0 : Number(qv), pv = $('.price', tr).value.trim().replace(/,/g, '');
      const qOk = Number.isInteger(q) && q >= 0, pOk = /^\d+(\.\d{1,2})?$/.test(pv);
      $('.qty', tr).classList.toggle('err', !qOk); $('.price', tr).classList.toggle('err', q > 0 && !pOk);
      if (!qOk || (q > 0 && !pOk)) { bad++; continue; }
      if (q > 0) { lines.push({ item_id: Number(tr.dataset.item), quantity: q, unit_price: pv, expiry_date: $('.exp', tr).value || null, supplier_lot: $('.slot', tr).value.trim() || null, weight_kg: $('.kgw', tr)?.value.trim() || null }); if (q > Number(tr.dataset.left)) over++; if (Number(pv) > Number($('.price', tr).dataset.po)) priceUp++; }
    }
    $('#rsum', main).innerHTML = bad ? '<span class="note bad">Use whole numbers for quantities and numbers like 12.50 for prices</span>'
      : `<b>${lines.length}</b> item${lines.length === 1 ? '' : 's'} · <b>${lines.reduce((a, l) => a + l.quantity, 0)}</b> units${over ? ` · <span class="neg">${over} more than ordered</span>` : ''}${priceUp ? ` · <span class="neg">${priceUp} above the order price</span>` : ''}`;
    $('#rsave', main).disabled = !!bad || !lines.length;
    return lines;
  };
  main.addEventListener('input', () => { state.dirty = true; read(); });
  $('#rsave', main).onclick = async (e) => {
    const lines = read();
    if (!await modal({ title: `Confirm delivery from ${po.supplier_name}?`, ok: 'Confirm & add to stock', body: `<p>${lines.reduce((a, l) => a + l.quantity, 0)} units will be added to stock.</p>` })) return;
    await busy(e.target, async () => {
      const r = await sendReceipt(`/api/po/${po.id}/receive`, { date: $('#rdate', main).value, invoice_no: $('#rinv', main).value, notes: $('#rnote', main).value, lines });
      if (!r) return;
      state.dirty = false; toast(r.status === 'RECEIVED' ? 'Order fully delivered — stock increased' : 'Delivery recorded — stock increased'); location.hash = '#/po/' + po.id;
    });
  };
  read();
}

// ───────────────────────── write-offs & returns ─────────────────────────
async function StockAdjustments(main, params, query) {
  const kind = ADJ_REASONS[query.kind] ? query.kind : 'WRITE_OFF';
  const [list, suppliers, branches, recent] = await Promise.all([items(), GET('/api/suppliers'), GET('/api/branches'), GET('/api/adjustments?from=' + addDays(state.me.today, -30))]);
  const hint = { WRITE_OFF: 'Stock that is gone: expired, damaged or missing. It leaves stock and shows in the losses report.',
    SUPPLIER_RETURN: 'Goods sent back to a supplier. They leave stock; accounts can claim the value.', BRANCH_RETURN: 'Goods a branch sent back to you. They go back into stock.' }[kind];
  main.innerHTML = head('Write-offs & Returns', 'Stock that leaves or comes back outside normal orders') + `<div class="stack">
    <div class="card"><div class="card-h no-print"><div class="seg">${Object.keys(ADJ_REASONS).map((k) => `<a class="${k === kind ? 'on' : ''}" href="#/adjust?kind=${k}">${{ WRITE_OFF: 'Write off', SUPPLIER_RETURN: 'Return to supplier', BRANCH_RETURN: 'Return from branch' }[k]}</a>`).join('')}</div></div>
    <div class="card-b muted">${hint}</div>
    <div class="card-b filters">
      <label class="f">Date<input class="input" type="date" id="adate" value="${state.me.today}" max="${state.me.today}"></label>
      <label class="f">Reason<select class="input" id="areason">${ADJ_REASONS[kind].map((r) => opt(r, REASON_LABEL[r])).join('')}</select></label>
      ${kind === 'SUPPLIER_RETURN' ? `<label class="f grow">Supplier<select class="input" id="asup">${opt('', 'Select supplier ▾')}${suppliers.map((s) => opt(s.id, s.supplier_name)).join('')}</select></label>` : ''}
      ${kind === 'BRANCH_RETURN' ? `<label class="f grow">Branch<select class="input" id="abr">${opt('', 'Select branch ▾')}${branches.map((b) => opt(b.id, b.branch_name)).join('')}</select></label>` : ''}
      <label class="f grow">Note<input class="input" id="anote" placeholder="What happened"></label></div>
    ${itemPicker(list)}
    <div class="tbl-wrap"><table class="t"><thead><tr><th style="width:60%">Item</th><th class="num">Quantity</th><th></th></tr></thead><tbody id="al"></tbody></table></div>
    <div class="card-b row"><button class="btn" id="aadd">+ Add line</button></div></div>
    <div class="actionbar"><div class="grow" id="asum"></div><button class="btn primary lg" id="asave">Confirm</button></div>
    <div class="card"><div class="card-h"><h2>Last 30 days</h2></div><div class="tbl-wrap"><table class="t"><thead><tr><th>Date</th><th>What</th><th>Item</th><th class="num">Quantity</th><th>Reason</th><th>By</th></tr></thead><tbody>
    ${recent.map((r) => `<tr><td>${fmtDate(r.adj_date)}</td><td>${KIND_LABEL[r.kind]}${r.supplier_name ? `<div class="muted">${esc(r.supplier_name)}</div>` : ''}${r.branch_name ? `<div class="muted">${esc(r.branch_name)}</div>` : ''}</td>
      <td><span class="code">${esc(r.item_code)}</span> ${iName(r)}</td><td class="num ${r.kind === 'BRANCH_RETURN' ? 'pos' : 'neg'}">${r.kind === 'BRANCH_RETURN' ? '+' : '−'}${n0(r.quantity)}</td>
      <td>${REASON_LABEL[r.reason] || esc(r.reason)}${r.note ? `<div class="muted">${esc(r.note)}</div>` : ''}</td><td class="muted">${esc(r.created_by_name)}</td></tr>`).join('') || '<tr><td colspan="6" class="empty">Nothing recorded.</td></tr>'}
    </tbody></table></div></div></div>`;
  const addLine = () => {
    const tr = document.createElement('tr');
    tr.innerHTML = `<td><input class="input it" list="items-dl" placeholder="Type code or name…" style="width:100%"><div class="muted it-ok"></div></td>
      <td class="num"><input class="qty" inputmode="numeric" pattern="[0-9]*" placeholder="0"></td><td><button class="btn sm ghost rm">Remove</button></td>`;
    $('#al', main).appendChild(tr); return tr;
  };
  const read = () => {
    const lines = []; let bad = 0;
    for (const tr of $$('#al tr', main)) {
      const it = findItem(list, $('.it', tr).value), qv = $('.qty', tr).value.trim(), q = Number(qv);
      const empty = !$('.it', tr).value.trim() && !qv;
      $('.it-ok', tr).innerHTML = it ? `<span class="ar">${esc(it.item_name_ar || '')}</span>` : ($('.it', tr).value.trim() ? '<span class="neg">Unknown item — pick from the list</span>' : '');
      const ok = empty || (it && Number.isInteger(q) && q > 0);
      $('.qty', tr).classList.toggle('err', !empty && qv !== '' && !(Number.isInteger(q) && q > 0));
      if (!ok) bad++; else if (!empty) lines.push({ item: it, item_id: it.id, quantity: q });
    }
    const who = kind === 'SUPPLIER_RETURN' ? $('#asup', main).value : kind === 'BRANCH_RETURN' ? $('#abr', main).value : 'x';
    $('#asum', main).innerHTML = bad ? '<span class="note bad">Complete or remove incomplete lines</span>' : `<b>${lines.length}</b> line${lines.length === 1 ? '' : 's'} · <b>${lines.reduce((a, l) => a + l.quantity, 0)}</b> units`;
    $('#asave', main).disabled = !!bad || !lines.length || !who;
    return lines;
  };
  addLine();
  $('#aadd', main).onclick = () => $('.it', addLine()).focus();
  main.addEventListener('input', () => { state.dirty = true; read(); });
  main.addEventListener('change', read);
  main.addEventListener('click', (e) => { if (e.target.matches('.rm')) { e.target.closest('tr').remove(); read(); } });
  $('#asave', main).onclick = async (e) => {
    const lines = read();
    if (!await modal({ title: { WRITE_OFF: 'Write off this stock?', SUPPLIER_RETURN: 'Return this to the supplier?', BRANCH_RETURN: 'Put this back into stock?' }[kind], ok: 'Confirm',
      body: `<table class="t"><tbody>${lines.map((l) => `<tr><td class="code">${esc(l.item.item_code)}</td><td>${iName(l.item)}</td><td class="num ${kind === 'BRANCH_RETURN' ? 'pos' : 'neg'}">${kind === 'BRANCH_RETURN' ? '+' : '−'}${l.quantity}</td></tr>`).join('')}</tbody></table>` })) return;
    await busy(e.target, async () => {
      await api('POST', '/api/adjustments', { kind, date: $('#adate', main).value, reason: $('#areason', main).value, note: $('#anote', main).value,
        supplier_id: $('#asup', main)?.value || null, branch_id: $('#abr', main)?.value || null, lines: lines.map(({ item_id, quantity }) => ({ item_id, quantity })) });
      state.dirty = false; toast('Recorded — stock updated'); router();
    });
  };
  read();
}

// ───────────────────────── losses report ─────────────────────────
async function LossesReport(main, params, query) {
  const f = { from: query.from || state.me.today.slice(0, 8) + '01', to: query.to || state.me.today };
  const r = await GET('/api/reports/losses?' + qs(f));
  const tile = (v, l, hot) => `<div class="card tile ${hot ? 'hot' : ''} ${String(v).length > 5 ? 'money-t' : ''}"><div class="v">${v}</div><div class="l">${l}</div></div>`;
  const tbl = (title, rows, first, label) => `<div class="card"><div class="card-h"><h2>${title}</h2></div><div class="tbl-wrap"><table class="t"><thead><tr><th>${first}</th><th class="num">Quantity</th><th class="num">Value SAR</th></tr></thead><tbody>
    ${rows.map((x) => `<tr><td>${label(x)}</td><td class="num">${n0(x.quantity)}</td><td class="num">${sar(x.value_h)}${x.unpriced ? ' <span class="muted">(no cost)</span>' : ''}</td></tr>`).join('') || '<tr><td colspan="3" class="empty">Nothing written off in this period.</td></tr>'}</tbody></table></div></div>`;
  main.innerHTML = head('Losses', 'Stock written off, valued at cost', mailButton('write-offs') + '<button class="btn" data-xlsx>Excel</button><button class="btn" data-print>Print / PDF</button>') + `<div class="stack">
    <form class="card card-b filters no-print" id="lf"><label class="f">From<input class="input" type="date" name="from" value="${f.from}"></label><label class="f">To<input class="input" type="date" name="to" value="${f.to}"></label><button class="btn primary">Show</button></form>
    <div class="tiles">${tile('SAR ' + sar(r.written_off.value_h), 'Written off', r.written_off.value_h > 0)}${tile(n0(r.written_off.quantity), 'Units written off')}
      ${tile('SAR ' + sar(r.returned_to_suppliers_h), 'Returned to suppliers')}${tile('SAR ' + sar(r.returned_from_branches_h), 'Returned from branches')}</div>
    ${r.written_off.unpriced ? `<div class="note warn">${r.written_off.unpriced} written-off line(s) have no cost price, so they count as SAR 0. Accounts can set costs under Item Costs.</div>` : ''}
    ${tbl('By reason', r.by_reason, 'Reason', (x) => REASON_LABEL[x.key] || esc(x.key))}
    ${tbl('By item', r.by_item, 'Item', (x) => esc(x.label))}
    ${shortCosts(r.short)}
    <div class="card"><div class="card-h"><h2>Every entry</h2></div><div class="tbl-wrap"><table class="t"><thead><tr><th>Date</th><th>What</th><th>Item</th><th class="num">Quantity</th><th class="num">Value SAR</th><th>Reason</th><th>By</th></tr></thead><tbody>
    ${r.rows.map((x) => `<tr><td>${fmtDate(x.adj_date)}</td><td>${KIND_LABEL[x.kind]} ${srcTag(x.source_code, x.source_name)}${x.supplier_name ? `<div class="muted">${esc(x.supplier_name)}</div>` : ''}${x.branch_name ? `<div class="muted">${esc(x.branch_name)}</div>` : ''}</td>
      <td><span class="code">${esc(x.item_code)}</span> ${iName(x)}</td><td class="num">${n0(x.quantity)}</td><td class="num">${x.unit_cost_h == null ? '—' : sar(x.unit_cost_h * x.quantity)}</td>
      <td>${REASON_LABEL[x.reason] || esc(x.reason)}${x.note ? `<div class="muted">${esc(x.note)}</div>` : ''}</td><td class="muted">${esc(x.created_by_name)}</td></tr>`).join('') || '<tr><td colspan="7" class="empty">Nothing recorded in this period.</td></tr>'}
    </tbody></table></div></div></div>`;
  $('#lf', main).onsubmit = (e) => { e.preventDefault(); location.hash = '#/losses?' + qs(Object.fromEntries(new FormData(e.target))); };
  wireExport(main, `losses-${r.from}-to-${r.to}`, () => [{ name: 'Losses', title: `Write-offs and returns — ${r.from} to ${r.to}`,
    header: ['Date', 'What', 'Source', 'Code', 'Item', 'Quantity', 'Value SAR', 'Reason', 'Note', 'Supplier', 'Branch', 'By'],
    rows: r.rows.map((x) => [x.adj_date, KIND_LABEL[x.kind], x.source_name, x.item_code, x.item_name, x.quantity, x.unit_cost_h == null ? '' : sarNum(x.unit_cost_h * x.quantity), REASON_LABEL[x.reason] || x.reason, x.note || '', x.supplier_name || '', x.branch_name || '', x.created_by_name]) },
    { name: 'Short deliveries', title: `Short deliveries — ${r.from} to ${r.to}`, header: ['Date', 'Order', 'Source', 'Branch', 'Code', 'Item', 'Sent', 'Received', 'Missing', 'Value SAR', 'Reason', 'Who pays', 'Note'],
      rows: r.short.rows.map((x) => [x.order_date, x.order_id, x.source_name, x.branch_name, x.item_code, x.item_name, x.sent, x.received, x.quantity, x.value_h == null ? '' : sarNum(x.value_h), shortLabel(x.reason), SHORT_PAID[x.paid_by], x.note || '']) }]);
}
