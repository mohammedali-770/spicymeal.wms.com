'use strict';
/* SpicyMeal ERP — quotation requests to suppliers on WhatsApp, and the list of who sells each item.
   Names, numbers and messages people typed are shown exactly as typed (data-noi18n). */

const QT_STATE = { OPEN: ['Waiting for a price', 'SUBMITTED'], QUOTED: ['Price received', 'ACCEPTED'], ORDERED: ['Ordered', 'RECEIVED'], CLOSED: ['Closed', 'REJECTED'] };
const qtBadge = (s) => `<span class="badge b-${QT_STATE[s][1]}">${QT_STATE[s][0]}</span>`;
const QT_SEND = { QUEUED: 'Being sent', SENT: 'Sent', FAILED: 'Not sent', SKIPPED: 'Not sent', BY_HAND: 'Send it from your phone', SENT_BY_HAND: 'Sent from a phone', RECEIVED: '' };
const qtSendText = (status, delivery) => (status === 'SENT' && { delivered: 'Delivered', read: 'Read' }[delivery]) || QT_SEND[status] || '';
const waNum = (p) => (p ? `<span class="code" dir="ltr" data-noi18n>+${esc(p)}</span>` : '<span class="neg">No WhatsApp number</span>');
const noTr = (s) => `<span data-noi18n>${esc(s)}</span>`;
// A supplier's score (src/supplierscore.js), written as on the Branch Scorecard. Nothing is shown while there is too little to judge.
const supScore = (n) => (n == null ? '' : `<span class="score ${scoreClass(n)}" data-noi18n title="${esc(tr('Supplier score'))}">${n}</span>`);
const SUP_LOST = { late: 'Orders late', short: 'Lines not in full', price: 'Lines above the agreed price', returned: 'Goods returned' };
const supLost = (r) => Object.entries(SUP_LOST).filter(([k]) => r.lost[k]).map(([k, l]) => `<span class="lost"><span>${l}</span> <span data-noi18n>−${r.lost[k]}</span></span>`).join(' ') || '<span class="muted">—</span>';
const supOf = (bad, all) => (all ? `<span class="${bad ? 'neg' : ''}" data-noi18n>${bad} / ${all}</span>` : '<span class="muted">—</span>');

// What is behind one supplier's score: the orders that were due, prices above the agreed price, and goods returned.
async function supplierScoreDialog(id) {
  const d = await GET('/api/supplier-scores/' + id), s = d.supplier;
  const kv = (k, v) => `<div><div class="k">${k}</div><div class="v">${v}</div></div>`;
  const none = (n, text) => `<tr><td colspan="${n}" class="empty">${text}</td></tr>`;
  return dialog({ title: s.supplier_name, rawTitle: true, ok: 'Close', cancel: null, wide: true,
    onOpen: (f, { close }) => f.addEventListener('click', (e) => { if (e.target.closest('a[href^="#/po/"]')) close(null); }), // a link to a purchase order leaves this pop-up
    body: `
    <div class="summary">${s.score == null ? '<div><div class="k">Score</div><div><span class="muted" style="white-space:nowrap">Not enough yet</span></div></div>' : kv('Score', supScore(s.score))}${kv('Orders late', supOf(s.orders_late, s.orders_due))}${kv('Lines not in full', supOf(s.lines_short, s.lines))}
      ${kv('Lines above the agreed price', supOf(s.lines_over, s.priced_lines))}${kv('Extra cost (SAR)', s.extra_h ? `<span class="neg">${sar(s.extra_h)}</span>` : '<span class="muted">—</span>')}${kv('Goods returned', s.returned_pct == null ? '<span class="muted">—</span>' : `<span class="${s.units_returned ? 'neg' : ''}" data-noi18n>${s.returned_pct}%</span>`)}</div>
    <div class="muted" style="margin:8px 0 0">${fmtDate(d.from)} – ${fmtDate(d.to)}${d.own_department ? ' · <span>Your department’s orders only</span>' : ''}</div>
    <h4 style="margin:12px 0 4px">Purchase orders that were due</h4>
    <div class="tbl-wrap"><table class="t compact"><thead><tr><th>Number</th><th>Expected</th><th>First delivery</th><th class="num">Days late</th><th class="num">Lines not in full</th></tr></thead><tbody>
      ${d.orders.map((o) => `<tr><td class="code"><a href="#/po/${o.id}" data-noi18n>${esc(o.number)}</a></td><td>${fmtDate(o.expected_date)}</td><td>${o.first_delivery ? fmtDate(o.first_delivery) : '<span class="neg">Nothing delivered yet</span>'}</td>
        <td class="num ${o.late ? 'neg' : ''}">${o.late ? n0(o.days_late) : '—'}</td><td class="num">${supOf(o.lines_short, o.lines)}</td></tr>`).join('') || none(5, 'No purchase order was due in these dates.')}</tbody></table></div>
    <h4 style="margin:12px 0 4px">Lines above the agreed price</h4>
    <div class="tbl-wrap"><table class="t compact"><thead><tr><th>Number</th><th>Item</th><th class="num">Quantity</th><th class="num">Agreed price (SAR)</th><th class="num">Charged (SAR)</th><th class="num">Extra cost (SAR)</th></tr></thead><tbody>
      ${d.price_differences.map((x) => `<tr><td class="code"><a href="#/po/${x.po_id}" data-noi18n>${esc(x.number)}</a></td><td>${itemCell(x)}</td><td class="num">${n0(x.quantity)}</td><td class="num">${sar(x.agreed_h)}</td><td class="num neg">${sar(x.charged_h)}</td><td class="num neg"><b>${sar(x.extra_h)}</b></td></tr>`).join('') || none(6, 'Every delivered line was at the agreed price or below.')}</tbody></table></div>
    <h4 style="margin:12px 0 4px">Goods returned</h4>
    <div class="tbl-wrap"><table class="t compact"><thead><tr><th>Date</th><th>Item</th><th class="num">Quantity</th><th>Reason</th></tr></thead><tbody>
      ${d.returns.map((x) => `<tr><td>${fmtDate(x.adj_date)}</td><td>${itemCell(x)}</td><td class="num">${n0(x.quantity)}</td><td><span>${REASON_LABEL[x.reason] || 'Other'}</span>${x.note ? ` · ${noTr(x.note)}` : ''}</td></tr>`).join('') || none(4, 'Nothing was returned.')}</tbody></table></div>` });
}

// ───────────────────────── the list ─────────────────────────
async function Quotes(main, _p, query) {
  const tabs = { open: ['Open', 'OPEN,QUOTED'], ordered: ['Ordered', 'ORDERED'], closed: ['Closed', 'CLOSED'] };
  const tab = tabs[query.tab] ? query.tab : 'open';
  const list = await GET('/api/quotes?status=' + tabs[tab][1]);
  main.innerHTML = head('Quotation Requests', 'Ask suppliers for a price on WhatsApp, then turn the answer into a purchase order',
    `<a class="btn" href="#/item-suppliers">Item suppliers</a>${isPoMgr() ? '<a class="btn primary" href="#/quotes/new">Ask for a quotation</a>' : ''}`) + `
    <div class="card"><div class="card-h no-print"><div class="seg">${Object.entries(tabs).map(([k, v]) => `<a class="${k === tab ? 'on' : ''}" href="#/quotes?tab=${k}">${v[0]}</a>`).join('')}</div></div>
    <div class="tbl-wrap"><table class="t"><thead><tr><th>Number</th><th>Supplier</th><th>Items</th><th>Asked</th><th>Message</th><th class="num">Answers</th><th>Status</th></tr></thead><tbody>
    ${list.map((q) => `<tr class="click" data-href="#/quotes/${q.id}"><td><b>${esc(q.number)}</b>${isPoMgr() ? '' : ` ${srcTag(q.source_code, q.source_name)}`}</td><td>${noTr(q.supplier_name)}</td>
      <td>${noTr(q.items.slice(0, 3).join(', '))}${q.items.length > 3 ? ` <span class="muted">+${q.items.length - 3}</span>` : ''}</td><td>${fmtTime(q.created_at)}</td>
      <td class="${['FAILED', 'BY_HAND'].includes(q.send_status) ? 'neg' : 'muted'}">${qtSendText(q.send_status, q.delivery)}</td><td class="num">${q.replies || '—'}</td><td>${qtBadge(q.status)}</td></tr>`).join('') || emptyRow(7, 'No quotation requests here. Ask suppliers for prices before you order.', canOpen('quotes/new') ? '#/quotes/new' : '', 'Ask for a quotation')}
    </tbody></table></div></div>`;
  clickRows(main);
}

// ───────────────────────── ask for a quotation ─────────────────────────
async function QuoteNew(main, _p, query) {
  const d = await GET('/api/item-suppliers');
  let start = [];
  if (query.item) start = String(query.item).split(',').map((x) => ({ item_id: Number(x), quantity: '' }));
  if (query.suggest !== undefined || query.item) {
    const sug = (await GET('/api/po/suggestions')).groups;
    const of = new Map(sug.flatMap((g) => g.lines.map((l) => [l.item_id, l.suggested])));
    if (query.suggest !== undefined) start = (sug.find((g) => (g.supplier_id || 0) === Number(query.suggest))?.lines || []).map((l) => ({ item_id: l.item_id, quantity: l.suggested }));
    else start.forEach((l) => { l.quantity = of.get(l.item_id) || ''; });
  }
  const only = query.suggest !== undefined ? Number(query.suggest) : 0; // from "Suggested orders" only that supplier is ticked
  main.innerHTML = head('Ask for a quotation', 'Each supplier gets one WhatsApp message with the items they sell', '<a class="btn" href="#/quotes">Back</a>') + `<div class="stack">
    <div class="card"><div class="card-h"><h2>What do you need?</h2></div>${itemPicker(d.items)}
      <div class="tbl-wrap"><table class="t"><thead><tr><th style="width:60%">Item</th><th class="num">Quantity <span class="muted">(optional)</span></th><th></th></tr></thead><tbody id="ql"></tbody></table></div>
      <div class="card-b row"><button class="btn" id="qadd">+ Add line</button><span class="grow"></span>
        <label class="f grow">Note to the supplier (optional)<input class="input" id="qnote" maxlength="200"></label></div></div>
    <div class="card"><div class="card-h"><h2>Send to</h2></div><div class="card-b stack" id="qsup"></div></div>
    <div class="actionbar"><div class="grow" id="qsum"></div><button class="btn primary lg" id="qsend">Send on WhatsApp</button></div></div>`;
  const off = new Set(); // suppliers the manager unticked
  let first = true, shown = '';
  const addLine = (l) => {
    const it = l && d.items.find((i) => i.id === l.item_id);
    const tr = document.createElement('tr');
    tr.innerHTML = `<td><input class="input it" list="items-dl" placeholder="Type code or name…" style="width:100%" value="${it ? esc(it.item_code + ' · ' + it.item_name) : ''}"><div class="muted it-ok"></div></td>
      <td class="num"><input class="qty" inputmode="numeric" pattern="[0-9]*" placeholder="0" value="${l ? l.quantity : ''}"></td><td><button class="btn sm ghost rm">Remove</button></td>`;
    $('#ql', main).appendChild(tr);
    return tr;
  };
  const read = () => {
    const lines = []; let bad = 0;
    for (const tr of $$('#ql tr', main)) {
      const typed = $('.it', tr).value.trim(), it = findItem(d.items, typed), qv = $('.qty', tr).value.trim(), q = Number(qv || 0);
      const qOk = Number.isInteger(q) && q >= 0;
      $('.qty', tr).classList.toggle('err', !qOk);
      const say = !typed ? '' : !it ? '<span class="neg">Unknown item — pick from the list</span>'
        : it.suppliers.length ? `<span class="ar">${esc(it.item_name_ar || '')}</span>` : '<span class="neg">No supplier for this item yet.</span> <button type="button" class="btn sm setsup">Add its supplier</button>';
      if ($('.it-ok', tr).innerHTML !== say) $('.it-ok', tr).innerHTML = say;
      tr.dataset.item = it ? it.id : '';
      if (!typed && !qv) continue;
      if (!it || !qOk || !it.suppliers.length || lines.some((l) => l.item_id === it.id)) { bad += 1; continue; }
      lines.push({ item_id: it.id, quantity: q || null, it });
    }
    const sup = new Map();
    for (const l of lines) for (const s of l.it.suppliers) { if (!sup.has(s.supplier_id)) sup.set(s.supplier_id, { ...s, items: [] }); sup.get(s.supplier_id).items.push(l.it.item_name); }
    if (first && only && sup.has(only)) for (const k of sup.keys()) if (k !== only) off.add(k);
    if (lines.length) first = false;
    const html = [...sup.values()].map((s) => `<label class="chk row" style="gap:10px;align-items:flex-start"><input type="checkbox" data-sup="${s.supplier_id}" ${s.whatsapp && !off.has(s.supplier_id) ? 'checked' : ''} ${s.whatsapp ? '' : 'disabled'}>
      <span><b data-noi18n>${esc(s.supplier_name)}</b>${d.scores[s.supplier_id] == null ? '' : ' ' + supScore(d.scores[s.supplier_id])} ${waNum(s.whatsapp)}<br><span class="muted" data-noi18n>${esc(s.items.join(', '))}</span></span></label>`).join('') || '<div class="muted">Add an item to see its suppliers.</div>';
    if (html !== shown) { $('#qsup', main).innerHTML = html; shown = html; }
    const to = [...sup.values()].filter((s) => s.whatsapp && !off.has(s.supplier_id));
    const left = lines.filter((l) => !to.some((s) => l.it.suppliers.some((x) => x.supplier_id === s.supplier_id)));
    $('#qsum', main).innerHTML = bad ? '<span class="note bad">Complete or remove incomplete lines</span>'
      : left.length && lines.length ? `<span class="note bad"><span>Nobody chosen for</span> ${noTr(left.map((l) => l.it.item_name).join(', '))}</span>`
        : `<b>${lines.length}</b> <span>${lines.length === 1 ? 'item' : 'items'}</span> · <b>${to.length}</b> <span>${to.length === 1 ? 'message' : 'messages'}</span>`;
    $('#qsend', main).disabled = !!bad || !lines.length || !to.length || !!left.length;
    return { lines, to };
  };
  if (start.length) start.forEach(addLine); else addLine();
  $('#qadd', main).onclick = () => $('.it', addLine()).focus();
  main.addEventListener('input', (e) => { state.dirty = true; if (!e.target.dataset.sup) read(); });
  main.addEventListener('change', (e) => { const s = Number(e.target.dataset.sup); if (!s) return; if (e.target.checked) off.delete(s); else off.add(s); shown = ''; read(); });
  main.addEventListener('click', async (e) => {
    if (e.target.matches('.rm')) { e.target.closest('tr').remove(); read(); }
    if (e.target.matches('.setsup')) {
      const it = d.items.find((i) => i.id === Number(e.target.closest('tr').dataset.item));
      const next = await editItemSuppliers(it, d.suppliers);
      if (next) { Object.assign(d, next); shown = ''; read(); }
    }
  });
  $('#qsend', main).onclick = (e) => busy(e.target, async () => {
    const { lines, to } = read();
    const body = { lines: lines.map(({ item_id, quantity }) => ({ item_id, quantity })), supplier_ids: to.map((s) => s.supplier_id), note: $('#qnote', main).value };
    let r;
    try { r = await api('POST', '/api/quotes', body); } catch (err) {
      if (!err.data?.repeats) throw err;
      const ok = await modal({ title: 'Ask again?', ok: 'Send again', body: `<p>${esc(err.message)}:</p><ul>${err.data.repeats.map((x) => `<li data-noi18n>${esc(x.supplier_name)} — ${esc(x.number)}</li>`).join('')}</ul>` });
      if (!ok) return;
      r = await api('POST', '/api/quotes', { ...body, again: true });
    }
    state.dirty = false;
    const states = r.requests.map((q) => q.messages[0].status), n = states.length;
    if (states.includes('FAILED')) toast('Some messages could not be sent. Open the request to see why.', true);
    else toast(states[0] === 'BY_HAND' ? 'Request saved. Now send it from your phone.' : n === 1 ? 'Sent on WhatsApp' : `${n} messages sent on WhatsApp`);
    location.hash = n === 1 ? '#/quotes/' + r.requests[0].id : '#/quotes';
  });
  read();
}

// ───────────────────────── one request ─────────────────────────
async function QuoteDetail(main, { id }) {
  const q = await GET('/api/quotes/' + id);
  const mgr = isPoMgr(), live = ['OPEN', 'QUOTED'].includes(q.status), first = q.messages.find((m) => m.direction === 'OUT');
  const acts = ['<a class="btn" href="#/quotes">Back</a>'];
  if (mgr && live) acts.push('<button class="btn" data-a="close">Close request</button>');
  if (mgr && live) acts.push(`<button class="btn ${q.status === 'OPEN' ? 'primary' : ''}" data-a="price">${q.status === 'OPEN' ? 'Enter the price' : 'Change the price'}</button>`);
  if (mgr && q.status === 'QUOTED') acts.push(`<a class="btn primary" href="#/po/new?quote=${q.id}">Create purchase order</a>`);
  if (q.po_id) acts.push(`<a class="btn" href="#/po/${q.po_id}">${esc(q.po_number)}</a>`);
  const hand = mgr && live && first?.link;
  const note = first?.status === 'FAILED' ? `<div class="note bad"><b>WhatsApp did not send this message.</b> ${first.last_error ? noTr(first.last_error) : ''}</div>`
    : first?.status === 'BY_HAND' ? '<div class="note warn">The company WhatsApp is not connected for quotation requests yet, so send this message from your own phone. The supplier’s answer comes to your phone too.</div>'
      : q.status === 'CLOSED' ? `<div class="note"><span>Closed</span>${q.close_reason ? `: ${noTr(q.close_reason)}` : ''}</div>` : '';
  const msg = (m) => `<div class="msg ${m.direction === 'OUT' ? 'me' : ''}"><div class="bubble">${m.direction === 'IN' ? `<div class="b-who">${noTr(q.supplier_name)}</div>` : ''}
    ${m.body ? `<div class="b-text" data-noi18n dir="auto" style="white-space:pre-line">${esc(m.body)}</div>` : ''}
    ${m.media_mime ? (m.has_file ? `<a class="btn sm" href="/api/quotes/files/${m.id}" target="_blank" rel="noopener">${icon('file')}<span>${m.media_name ? noTr(m.media_name) : 'Open the file'}</span></a>` : `<div class="muted small">${m.media_error ? esc(m.media_error) : 'A file is on its way. It shows here within a minute.'}</div>`) : ''}
    <div class="b-foot"><span>${qtSendText(m.status, m.delivery)}</span>${m.direction === 'OUT' && m.status === 'FAILED' && m.last_error ? ` · ${noTr(m.last_error)}` : ''} <time>${fmtTime(m.sent_at || m.created_at)}</time></div></div></div>`;
  main.innerHTML = head(`${esc(q.number)} ${qtBadge(q.status)}`, `${noTr(q.supplier_name)}${q.score == null ? '' : ' ' + supScore(q.score)} · ${srcTag(q.source_code, q.source_name)}`, acts.join('')) + `<div class="stack">
    ${note}${hand ? `<div class="row"><a class="btn primary lg" href="${esc(first.link)}" target="_blank" rel="noopener">${icon('send')}<span>Open WhatsApp</span></a><button class="btn lg" data-a="sent">I sent it</button></div>` : ''}
    <div class="card"><div class="card-h"><h2>Items</h2><span class="muted">${q.contact_name ? noTr(q.contact_name) + ' · ' : ''}${waNum(q.whatsapp)}</span></div><div class="tbl-wrap"><table class="t"><thead><tr><th>Code</th><th>Item</th><th class="num">Quantity</th><th class="num">Quoted price SAR</th><th class="num">Last paid SAR</th><th>Other suppliers (90 days)</th></tr></thead><tbody>
      ${q.lines.map((l) => `<tr><td class="code">${esc(l.item_code)}</td><td>${itemCell(l)}</td><td class="num">${l.quantity ? n0(l.quantity) : '—'}</td>
        <td class="num ${l.unit_price_h != null && l.last_price_h != null && l.unit_price_h > l.last_price_h ? 'neg' : ''}"><b>${l.unit_price_h == null ? '—' : sar(l.unit_price_h)}</b></td><td class="num">${l.last_price_h == null ? '—' : sar(l.last_price_h)}</td>
        <td>${l.others.map((o) => `<div><a href="#/quotes/${o.id}" data-noi18n>${esc(o.supplier_name)}</a>${o.score == null ? '' : ' ' + supScore(o.score)} <span data-noi18n>${sar(o.unit_price_h)}</span></div>`).join('') || '<span class="muted">—</span>'}</td></tr>`).join('')}</tbody></table></div>
      ${q.lead_days != null || q.valid_until || q.quote_note ? `<div class="card-b summary">${q.lead_days != null ? `<div><div class="k">Delivery days</div><div class="v">${n0(q.lead_days)}</div></div>` : ''}${q.valid_until ? `<div><div class="k">Price valid until</div><div class="v">${fmtDate(q.valid_until)}</div></div>` : ''}${q.quote_note ? `<div><div class="k">Note</div><div>${noTr(q.quote_note)}</div></div>` : ''}</div>` : ''}</div>
    <div class="card"><div class="card-h"><h2>Messages</h2><span class="muted"><span>Asked by</span> ${noTr(q.created_by_name)}</span></div><div class="card-b"><div class="chat">${q.messages.map(msg).join('')}</div>
      ${mgr && q.can_reply && q.status !== 'CLOSED' ? `<form class="row" id="qreply" style="margin-top:12px"><input class="input grow" name="text" maxlength="1000" placeholder="Answer the supplier on WhatsApp" aria-label="Answer the supplier on WhatsApp"><button class="btn primary">${icon('send')}<span>Send</span></button></form>` : ''}</div></div></div>`;
  addHistory(main, 'quote_request', q.id);
  const f = $('#qreply', main);
  if (f) {
    f.oninput = () => { state.dirty = !!f.text.value.trim(); };
    f.onsubmit = (e) => { e.preventDefault(); if (f.text.value.trim()) busy($('button', f), async () => { await api('POST', `/api/quotes/${q.id}/reply`, { text: f.text.value }); state.dirty = false; router(); }); };
  }
  main.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-a]'); if (!b) return;
    const run = (fn, say) => busy(b, async () => { await fn(); toast(say); router(); });
    if (b.dataset.a === 'sent') return run(() => api('POST', `/api/quotes/${q.id}/sent`, {}), 'Marked as sent');
    if (b.dataset.a === 'close') {
      if (await modal({ title: 'Close this request?', ok: 'Close request', body: '<p>Close it when you no longer need a price from this supplier.</p>' })) run(() => api('POST', `/api/quotes/${q.id}/close`, {}), 'Closed');
      return;
    }
    if (b.dataset.a === 'price') {
      const v = await dialog({ title: 'The supplier’s price', wide: true, ok: 'Save price',
        body: `<table class="t"><thead><tr><th>Item</th><th class="num">Quantity</th><th class="num">Unit price SAR</th></tr></thead><tbody>${q.lines.map((l) => `<tr><td data-noi18n>${iName(l)}</td><td class="num">${l.quantity ? n0(l.quantity) : '—'}</td><td class="num"><input class="money" inputmode="decimal" name="p${l.item_id}" placeholder="0.00" value="${money2(l.unit_price_h)}" aria-label="Unit price SAR"></td></tr>`).join('')}</tbody></table>
          <div class="form-grid" style="margin-top:12px"><label class="f">Delivery days<input class="input" name="lead" inputmode="numeric" value="${q.lead_days ?? ''}"></label><label class="f">Price valid until<input class="input" type="date" name="until" value="${esc(q.valid_until || '')}"></label>
          <label class="f full">Note<input class="input" name="qn" maxlength="300" value="${esc(q.quote_note || '')}"></label></div><p class="muted">Enter prices before VAT.</p>`,
        onOk: async (form) => { await api('PUT', `/api/quotes/${q.id}/prices`, { lines: q.lines.map((l) => ({ item_id: l.item_id, unit_price: form.elements['p' + l.item_id].value })), lead_days: form.elements.lead.value.trim(), valid_until: form.elements.until.value || null, quote_note: form.elements.qn.value }); return true; } });
      if (v) { toast('Price saved'); router(); }
    }
  });
}

// ───────────────────────── who sells what ─────────────────────────
// The suppliers of one item: name, WhatsApp number and contact person. Returns the new list, or null.
async function editItemSuppliers(it, suppliers) {
  const row = (s) => `<tr><td><input class="input sn" style="width:100%;min-width:120px" list="qs-dl" value="${esc(s?.supplier_name || '')}" placeholder="e.g. ABC Food" aria-label="Supplier" autocomplete="off"></td>
    <td><input class="input sw" style="width:100%;min-width:130px" inputmode="tel" dir="ltr" value="${s?.whatsapp ? '+' + esc(s.whatsapp) : ''}" placeholder="05XXXXXXXX" aria-label="WhatsApp number"></td>
    <td><input class="input sc" style="width:100%;min-width:100px" value="${esc(s?.contact_name || '')}" aria-label="Contact person"></td><td><button type="button" class="btn sm ghost rmsup">Remove</button></td></tr>`;
  let out = null;
  await dialog({ title: it.item_name, rawTitle: true, wide: true, ok: 'Save',
    body: `<p class="muted">The first supplier is the usual one. Each of them can be asked for a price.</p><datalist id="qs-dl">${suppliers.map((s) => `<option value="${esc(s.supplier_name)}">`).join('')}</datalist>
      <div class="tbl-wrap"><table class="t"><thead><tr><th>Supplier</th><th>WhatsApp number</th><th>Contact person</th><th></th></tr></thead><tbody class="suprows">${(it.suppliers.length ? it.suppliers : [null]).map(row).join('')}</tbody></table></div>
      <button type="button" class="btn sm addsup" style="margin-top:8px">+ Add supplier</button>`,
    onOpen: (form) => {
      form.addEventListener('click', (e) => {
        if (e.target.matches('.rmsup')) { e.target.closest('tr').remove(); form.dataset.touched = '1'; }
        if (e.target.matches('.addsup')) { $('.suprows', form).insertAdjacentHTML('beforeend', row(null)); $('.suprows tr:last-child .sn', form).focus(); }
      });
      // a supplier already in the system brings its number along
      form.addEventListener('change', (e) => {
        if (!e.target.matches('.sn')) return;
        const s = suppliers.find((x) => x.supplier_name.toLowerCase() === e.target.value.trim().toLowerCase()), tr = e.target.closest('tr');
        if (s) { $('.sw', tr).value = s.whatsapp ? '+' + s.whatsapp : s.phone || ''; $('.sc', tr).value = s.contact_name || ''; }
      });
    },
    onOk: async (form) => {
      const list = $$('.suprows tr', form).map((tr) => ({ supplier_name: $('.sn', tr).value.trim(), whatsapp: $('.sw', tr).value.trim(), contact_name: $('.sc', tr).value.trim() })).filter((s) => s.supplier_name);
      out = await api('PUT', '/api/item-suppliers/' + it.id, { suppliers: list });
      return true;
    } });
  return out;
}

async function ItemSuppliers(main, _p, query) {
  const tab = ['numbers', 'scores'].includes(query.tab) ? query.tab : 'items';
  const [d, sc] = await Promise.all([GET('/api/item-suppliers'), tab === 'scores' ? GET('/api/supplier-scores') : null]);
  const none = d.items.filter((i) => !i.suppliers.length).length, noNum = d.suppliers.filter((s) => s.items && !s.whatsapp).length;
  const history = d.items.filter((i) => !i.suppliers.length && i.last_bought_from).length;
  main.innerHTML = head('Item Suppliers', 'Who sells each item, and the WhatsApp number to ask for a price',
    `<button class="btn" id="isdown">Download Excel</button><label class="btn" for="isfile">Upload Excel</label><input type="file" id="isfile" accept=".xlsx,.csv" hidden>`) + `<div class="stack">
    ${none ? `<div class="note warn row"><span class="grow"><b>${none}</b> <span>items have no supplier yet.</span></span>${history ? `<button class="btn sm" id="ishist">Fill ${history} from past deliveries</button>` : ''}</div>` : ''}
    ${noNum ? `<div class="note warn"><span>Suppliers without a WhatsApp number:</span> <b>${noNum}</b>. <a href="#/item-suppliers?tab=numbers">Add the numbers</a></div>` : ''}
    <div class="card"><div class="card-h no-print"><div class="seg"><a class="${tab === 'items' ? 'on' : ''}" href="#/item-suppliers">Items</a><a class="${tab === 'numbers' ? 'on' : ''}" href="#/item-suppliers?tab=numbers">Supplier numbers</a><a class="${tab === 'scores' ? 'on' : ''}" href="#/item-suppliers?tab=scores">Supplier scores</a></div>
      <input class="input grow" id="s" placeholder="${tab === 'items' ? 'Search item or supplier…' : 'Search supplier…'}">${tab === 'items' ? '<label class="row" style="gap:6px;font-weight:600"><input type="checkbox" id="only"> <span>Only items without a supplier</span></label>' : ''}</div>
    <div class="tbl-wrap"><table class="t">${tab === 'items' ? `<thead><tr><th>Code</th><th>Item</th><th>Suppliers</th><th></th></tr></thead><tbody>${d.items.map((i) => `<tr data-id="${i.id}" data-none="${i.suppliers.length ? '' : 1}" data-s="${esc([i.item_code, i.item_name, i.item_name_ar, ...i.suppliers.map((s) => s.supplier_name)].join(' ').toLowerCase())}">
        <td class="code">${esc(i.item_code)}${isPoMgr() ? '' : `<div>${srcTag(i.source_code, i.source_name)}</div>`}</td><td>${itemCell(i)}</td>
        <td>${i.suppliers.map((s) => `<div>${noTr(s.supplier_name)} ${waNum(s.whatsapp)}</div>`).join('') || `<span class="muted">${i.last_bought_from ? `<span>Last bought from</span> ${noTr(i.last_bought_from)}` : '—'}</span>`}</td>
        <td class="num"><button class="btn sm" data-edit="${i.id}">${i.suppliers.length ? 'Change' : 'Add supplier'}</button></td></tr>`).join('')}</tbody>`
    : tab === 'scores' ? `<thead><tr><th>Supplier</th><th class="num">Score</th><th>Points lost</th><th class="num">Orders late</th><th class="num">Lines not in full</th><th class="num">Lines above the agreed price</th><th class="num">Goods returned</th><th></th></tr></thead><tbody>${sc.suppliers.map((r) => `<tr class="${r.score == null ? 'dim' : ''}" data-s="${esc(r.supplier_name.toLowerCase())}"><td><b data-noi18n>${esc(r.supplier_name)}</b></td>
        <td class="num">${r.score == null ? '<span class="muted" style="white-space:nowrap">Not enough yet</span>' : supScore(r.score)}</td><td>${r.score == null ? '' : supLost(r)}</td>
        <td class="num">${supOf(r.orders_late, r.orders_due)}</td><td class="num">${supOf(r.lines_short, r.lines)}</td><td class="num">${supOf(r.lines_over, r.priced_lines)}</td>
        <td class="num ${r.units_returned ? 'neg' : ''}" data-noi18n>${r.returned_pct == null ? '—' : r.returned_pct + '%'}</td>
        <td class="num"><button class="btn sm" data-score="${r.id}">Details</button></td></tr>`).join('') || '<tr><td colspan="8" class="empty">No suppliers yet.</td></tr>'}</tbody>`
    : `<thead><tr><th>Supplier</th><th>WhatsApp number</th><th>Contact person</th><th class="num">Items</th><th></th></tr></thead><tbody>${d.suppliers.map((s) => `<tr data-s="${esc(s.supplier_name.toLowerCase())}"><td><b data-noi18n>${esc(s.supplier_name)}</b></td><td>${waNum(s.whatsapp)}</td><td>${s.contact_name ? noTr(s.contact_name) : '—'}</td><td class="num">${s.items || '—'}</td>
        <td class="num"><button class="btn sm" data-num="${s.id}">Change</button></td></tr>`).join('') || '<tr><td colspan="5" class="empty">No suppliers yet.</td></tr>'}</tbody>`}</table></div></div>
    ${tab === 'scores' ? `<div class="card card-b muted">How the score works: every supplier starts at 100. It loses up to ${sc.rules.max.late} points for purchase orders whose first delivery came after the expected date or has not come, up to ${sc.rules.max.short} for order lines not delivered in full, up to ${sc.rules.max.price} for delivered lines charged above the agreed price, and up to ${sc.rules.max.returned} for goods returned. The agreed price is the quotation’s price when the order came from a quotation. The score covers the last ${sc.rules.days} days and appears once there are at least ${sc.rules.min_base} orders and deliveries to judge.${sc.own_department ? ' <span>You see the score from your own department’s orders.</span>' : ''}</div>` : ''}</div>`;
  const filter = () => { const s = $('#s', main).value.trim().toLowerCase(), only = $('#only', main)?.checked; $$('tbody tr[data-s]', main).forEach((tr) => { tr.hidden = (s && !tr.dataset.s.includes(s)) || (only && !tr.dataset.none); }); };
  $('#s', main).oninput = filter; if ($('#only', main)) $('#only', main).onchange = filter;
  if ($('#ishist', main)) $('#ishist', main).onclick = (e) => busy(e.target, async () => { const r = await api('POST', '/api/item-suppliers/from-history', {}); toast(`${r.added} items now have a supplier`); router(); });
  main.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-edit],[data-num],[data-score]'); if (!b) return;
    if (b.dataset.score) { await supplierScoreDialog(b.dataset.score); return; }
    if (b.dataset.edit) { if (await editItemSuppliers(d.items.find((i) => i.id === Number(b.dataset.edit)), d.suppliers)) { toast('Saved'); router(); } return; }
    const s = d.suppliers.find((x) => x.id === Number(b.dataset.num));
    const v = await dialog({ title: s.supplier_name, rawTitle: true, ok: 'Save',
      body: `<label class="f">WhatsApp number<input class="input" name="wa" inputmode="tel" dir="ltr" placeholder="05XXXXXXXX" value="${s.whatsapp ? '+' + esc(s.whatsapp) : esc(s.phone || '')}"></label><label class="f" style="margin-top:10px">Contact person<input class="input" name="cn" value="${esc(s.contact_name || '')}"></label>`,
      onOk: async (form) => { await api('PUT', '/api/supplier-contacts/' + s.id, { whatsapp: form.elements.wa.value, contact_name: form.elements.cn.value }); return true; } });
    if (v) { toast('Saved'); router(); }
  });
  $('#isdown', main).onclick = () => { try {
    XLSX.download('item-suppliers', [{ name: 'Item suppliers', header: ['Item code', 'Item', 'Supplier', 'WhatsApp number', 'Contact person'],
      rows: d.items.flatMap((i) => (i.suppliers.length ? i.suppliers : [{}]).map((s) => [i.item_code, i.item_name, s.supplier_name || '', s.whatsapp ? '+' + s.whatsapp : '', s.contact_name || ''])) }]);
  } catch (e) { toast(e.message, true); } };
  $('#isfile', main).onchange = (e) => busy(e.target, async () => {
    const file = e.target.files[0]; if (!file) return;
    const sheet = (await SheetReader.read(file)).find((s) => s.rows.length);
    e.target.value = '';
    const m = sheet && SheetReader.detect(sheet.rows, { item_code: ['Item code', 'Code', 'كود الصنف', 'رمز الصنف'], supplier_name: ['Supplier', 'Supplier name', 'المورد', 'اسم المورد'], whatsapp: ['WhatsApp number', 'WhatsApp', 'Mobile', 'Phone', 'رقم الواتساب', 'واتساب', 'الجوال'], contact_name: ['Contact person', 'Contact', 'الشخص المسؤول', 'جهة الاتصال'] });
    if (!m || m.mapping.item_code === '' || m.mapping.supplier_name === '') throw new Error('The file needs the columns “Item code” and “Supplier”. Download the Excel first and fill it in.');
    const at = (r, k) => (m.mapping[k] === '' ? '' : r[m.mapping[k]]);
    const rows = sheet.rows.slice(m.header_row + 1).map((r, i) => ({ row: m.header_row + 2 + i, item_code: at(r, 'item_code'), supplier_name: at(r, 'supplier_name'), whatsapp: at(r, 'whatsapp'), contact_name: at(r, 'contact_name') })).filter((r) => String(r.supplier_name).trim());
    if (!rows.length) throw new Error('No suppliers were filled in');
    const r = await api('POST', '/api/item-suppliers/import', { rows });
    if (r.problems.length) await modal({ title: 'Some rows were skipped', ok: 'OK', cancel: null, body: `<p><b>${r.added}</b> <span>added.</span></p><ul>${r.problems.slice(0, 50).map((p) => `<li><span>Row</span> ${p.row} ${noTr(p.item_code)}: <span>${esc(p.error)}</span></li>`).join('')}</ul>` });
    else toast(`${r.added} suppliers added`);
    router();
  });
}
