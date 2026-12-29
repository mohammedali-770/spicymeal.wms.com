'use strict';
/* SpicyMeal ERP — Call Centre: who is calling and what they ordered before, orders taken on the phone, and missed calls to
   ring back. For the call centre and the administrator; the CFO sees only the results.
   A phone order is sent to a branch, which types it into its own till (Phone Orders, the branch's page). It is not a sale here.
   A customer's number is never put in an address: it goes to the server in the body, and an open caller is kept in telDesk. */

const TEL_TABS = [['now', 'Now'], ['missed', 'Missed calls'], ['orders', 'Orders'], ['log', 'All calls'], ['results', 'Results'], ['settings', 'Settings']];
const TEL_ORDER = { NEW: ['Waiting for the branch', 'b-SUBMITTED'], IN_TILL: ['In the till', 'b-RECEIVED'], REFUSED: ['Branch cannot make it', 'b-REJECTED'], CANCELLED: ['Cancelled', 'b-DRAFT'] };
const TEL_CALL = { RINGING: ['Ringing', 'b-ACCEPTED'], TALKING: ['On the call', 'b-RECEIVED'], ANSWERED: ['Answered', 'b-RECEIVED'], MISSED: ['Missed', 'b-REJECTED'], NO_ANSWER: ['No answer', 'b-DRAFT'] };
const TEL_BACK = { OPEN: ['To ring back', 'b-ACCEPTED'], DONE: ['Rung back', 'b-RECEIVED'], SPOKE: ['Spoken to since', 'b-RECEIVED'], SKIPPED: ['Not rung back', 'b-DRAFT'] };
const TEL_KIND = { PICKUP: 'Pickup', DELIVERY: 'Delivery' };
const telDesk = { who: null, again: null, menu: null, greeted: new Set() };   // the open caller, an order to repeat, the menu, the calls whose caller was opened here already
/** The order page: for a caller, or empty for somebody new; lines = "Same again". */
const telNew = (who = null, lines = null) => { telDesk.who = who; telDesk.again = lines; location.hash = '#/calls/order'; };

const telBadge = (map, k) => `<span class="badge ${map[k]?.[1] || ''}">${map[k]?.[0] || esc(k)}</span>`;
const telN = (v) => `<span data-noi18n>${Number(v || 0).toLocaleString('en-US')}</span>`;
const telText = (v) => (v ? `<span data-noi18n dir="auto">${esc(v)}</span>` : '<span class="muted">—</span>');
/** The number as a link to ring it, or as plain text when it is hidden or masked. */
const telRing = (p) => (/^[+\d]/.test(p || '') ? `<a href="tel:${esc(p)}">${telPhone(p)}</a>` : telPhone(p));
const telPhone = (p) => (p ? `<span class="nowrap" data-noi18n dir="ltr">${esc(p)}</span>` : '<span class="muted">Hidden number</span>');
const telWhen = (v) => (v ? `<span class="nowrap" data-noi18n>${fmtTime(v)}</span>` : '<span class="muted">—</span>');
const telMin = (iso, to) => Math.max(0, Math.round(((to ? Date.parse(to) : Date.now()) - Date.parse(iso)) / 60e3));
const telMins = (n) => (n == null ? '<span class="muted">—</span>' : `<span data-noi18n>${n}</span> <span>min</span>`);
const telName = (o) => esc((LANG === 'ar' && o.name_ar) || o.name_en || o.name_ar || o.name || '');
const telWanted = (o) => (o.wanted_for ? `<span data-noi18n>${fmtDate(o.wanted_for.slice(0, 10))} ${esc(o.wanted_for.slice(11, 16))}</span>` : '<span>As soon as possible</span>');
const telLine = (l) => `<div><b data-noi18n>${l.qty} ×</b> <span data-noi18n>${telName(l)}</span>${l.size ? ` <span class="muted" data-noi18n>(${esc(l.size)})</span>` : ''}${l.addons.length ? `<div class="muted small" data-noi18n>+ ${l.addons.map(telName).join(', ')}</div>` : ''}${l.note ? `<div class="small">${telText(l.note)}</div>` : ''}</div>`;
const telTile = (v, l, hot, href) => `<${href ? `a href="${href}"` : 'div'} class="card tile ${hot ? 'hot' : ''}"><div class="v">${v}</div><div class="l">${l}</div></${href ? 'a' : 'div'}>`;
const telSeesResultsOnly = () => state.me.role === 'CFO';

async function CallCentre(main, _p, q) {
  const mine = TEL_TABS.filter(([k]) => (telSeesResultsOnly() ? k === 'results' : state.me.role === 'ADMIN' || !['results', 'settings'].includes(k)));
  const tab = mine.some(([k]) => k === q.tab) ? q.tab : mine[0][0];
  const SUB = { now: 'Who is calling, what they ordered before, and the orders that still need somebody', missed: 'Callers nobody answered. Ring each one back.', orders: 'Orders taken on the phone and what each branch did with them',
    log: 'Every call the phone system sent, and the ones written down by hand', results: 'How calls are answered and what the phone sells. No customer names or numbers.', settings: 'The phone system, the extensions and the delivery fee' };
  const top = (acts = '') => head('Call Centre', SUB[tab], acts) + (mine.length > 1 ? `<div class="seg no-print">${mine.map(([k, l]) => `<a class="${tab === k ? 'on' : ''}" href="#/calls?${qs({ tab: k })}">${l}</a>`).join('')}</div>` : '');
  return { now: telNow, missed: telMissed, orders: telOrders, log: telLog, results: telResults, settings: telSettings }[tab](main, top, q);
}

// ───────────────────────── now ─────────────────────────
const TEL_NOT_READY = '<div class="note warn">Customer numbers cannot be kept yet: the keys that protect them are not set on the server. Ask the administrator.</div>';
async function telNow(main, top) {
  let o = await GET('/api/calls/now');
  const calls = () => (o.calls.length ? `<div class="tbl-wrap"><table class="t"><thead><tr><th>Caller</th><th>State</th><th class="num">Duration</th><th>Person</th><th></th></tr></thead><tbody>
    ${o.calls.map((c) => `<tr class="${c.mine ? 'warnrow' : ''}"><td><b>${telPhone(c.phone)}</b>${c.customer_name ? `<div>${telText(c.customer_name)}</div>` : ''}${c.direction === 'OUT' ? '<div class="muted">We are calling</div>' : ''}</td>
      <td>${telBadge(TEL_CALL, c.state)}</td><td class="num">${telMins(telMin(c.started_at))}</td>
      <td>${c.user_name || c.branch_name ? telText(c.user_name || c.branch_name) : c.ext ? `<span>Extension</span> <span data-noi18n>${esc(c.ext)}</span>` : '<span class="muted">—</span>'}</td>
      <td class="num">${c.phone ? `<button class="btn sm ${c.mine ? 'primary' : ''}" data-call="${c.id}">Show the caller</button>` : ''}</td></tr>`).join('')}</tbody></table></div>`
    : `<div class="empty">${o.connected ? 'Nobody is calling right now.' : 'No phone system is connected yet. Type the caller’s number below when somebody calls.'}</div>`);
  const tiles = () => `${telTile(telN(o.missed), 'Callers to ring back', o.missed, '#/calls?tab=missed')}${telTile(telN(o.orders.length), 'Orders waiting', o.orders.some((x) => x.status === 'REFUSED'))}${telTile(telN(o.calls_today), 'Calls from customers today')}${telTile(telN(o.orders_today), 'Phone orders today', false, '#/calls?tab=orders')}`;
  main.innerHTML = top(o.ready ? '<button class="btn primary" id="tel-new">Take an order</button>' : '') + `<div class="stack">${o.ready ? '' : TEL_NOT_READY}
    <div class="tiles" id="tel-tiles">${tiles()}</div>
    <div class="card"><div class="card-h"><h2>Calls now</h2></div><div id="tel-calls">${calls()}</div></div>
    ${o.ready ? `<form class="card card-b filters no-print" id="tel-find"><label class="f">The caller’s number<input class="input" name="phone" inputmode="tel" autocomplete="off" placeholder="05XXXXXXXX" dir="ltr" required></label><button class="btn">Find the caller</button></form>
    <div id="tel-who"></div>` : ''}
    <div id="tel-open">${telOpenOrders(o)}</div></div>`;
  telOrderActions(main, () => o.orders);
  if (!o.ready) return;
  const box = $('#tel-who', main);
  const open = async (body) => { telDesk.who = await api('POST', '/api/callers/find', body); if (telDesk.who.call_id) telDesk.greeted.add(telDesk.who.call_id); draw(); };
  // an open caller has their own "Take an order"; the one above is for somebody new
  const draw = () => { $('#tel-new', main).hidden = !!telDesk.who; if (telDesk.who) telDrawWho(box, open, draw); else box.innerHTML = ''; };
  $('#tel-new', main).onclick = () => telNew();
  $('#tel-find', main).onsubmit = (e) => { e.preventDefault(); const f = e.target; busy(e.submitter, async () => { await open({ phone: f.elements.phone.value }); f.reset(); box.scrollIntoView({ block: 'nearest' }); }); };
  main.addEventListener('click', (e) => { const b = e.target.closest('[data-call]'); if (b) busy(b, () => open({ call_id: Number(b.dataset.call) })); });
  draw();
  // a call to my own extension opens its caller by itself, once, and never over somebody already open
  const greet = async () => { const c = o.calls.find((x) => x.mine && x.phone); if (!c || telDesk.greeted.has(c.id) || telDesk.who) return; telDesk.greeted.add(c.id); try { await open({ call_id: c.id }); } catch { /* the button is still there */ } };
  const put = (id, html) => { const el = $(id, main); if (el && el.dataset.was !== html) { el.dataset.was = html; el.innerHTML = html; } };
  greet();
  const timer = setInterval(async () => {
    if (!box.isConnected) return clearInterval(timer);
    if (document.hidden || $('.modal-bg')) return;
    try { o = await GET('/api/calls/now'); } catch { return; }
    if (!box.isConnected) return;
    put('#tel-calls', calls()); put('#tel-tiles', tiles()); put('#tel-open', telOpenOrders(o)); greet();
  }, 5000);
}
const telOpenOrders = (o) => (o.orders.length ? `<div class="card"><div class="card-h"><h2>Orders that need somebody</h2></div><div class="tbl-wrap"><table class="t"><thead><tr><th>Order</th><th>Branch</th><th>Customer</th><th>Status</th><th class="num">Waiting</th><th></th></tr></thead><tbody>
  ${o.orders.map((x) => { const late = x.status === 'REFUSED' || telMin(x.sent_at) >= o.late_min;
    return `<tr class="${late ? 'warnrow' : ''}"><td><b data-noi18n>${x.id}</b></td><td>${telText(x.branch_name)}</td><td>${telText(x.customer_name)}<div>${telPhone(x.phone)}</div></td>
    <td>${telBadge(TEL_ORDER, x.status)}${x.reason ? `<div>${telText(x.reason)}</div>` : ''}</td><td class="num">${telMins(telMin(x.sent_at))}</td><td class="num"><button class="btn sm" data-order="${x.id}">Details</button></td></tr>`; }).join('')}</tbody></table></div>
  <div class="card-b muted">After 5 minutes without an answer the branch and the call centre get a reminder. Ring the branch.</div></div>` : '');

function telDrawWho(box, open, draw) {
  const w = telDesk.who, p = w.profile;
  box.innerHTML = `<div class="stack"><div class="card"><div class="card-h"><h2>${w.name ? `<span data-noi18n dir="auto">${esc(w.name)}</span> · ` : ''}${telPhone(w.phone)}</h2>
      <div class="row no-print"><button class="btn sm" data-w="edit">Name and note</button><button class="btn sm" data-w="note">Write down this call</button><button class="btn sm" data-w="close">Close</button><button class="btn sm primary" data-w="order">Take an order</button></div></div>
    ${w.note ? `<div class="card-b"><div class="note warn">${telText(w.note)}</div></div>` : ''}
    ${w.call_note ? `<div class="card-b"><span class="muted">This call:</span> ${telText(w.call_note)}</div>` : ''}
    ${w.shared ? '<div class="card-b"><div class="note">Many people order from this number (staff, a branch or a delivery company), so its old orders are not shown.</div></div>' : ''}
    <div class="card-b info-grid">
      <div><div class="k">Orders so far</div><div>${p ? telN(p.orders) : '<span class="muted">—</span>'}</div></div>
      <div><div class="k">Last order day</div><div>${p?.last_day || w.till[0] ? `<span data-noi18n>${fmtDate(p?.last_day || w.till[0].at)}</span>` : '<span class="muted">—</span>'}</div></div>
      <div><div class="k">Favourite meal</div><div>${p?.favourite ? `<span data-noi18n>${telName(p.favourite)}</span>` : '<span class="muted">—</span>'}</div></div>
      <div><div class="k">Last address</div><div>${telText(w.addresses[0])}</div></div></div></div>
    ${w.orders.length ? `<div class="card"><div class="card-h"><h2>Phone orders</h2></div><div class="tbl-wrap"><table class="t"><thead><tr><th>Taken at</th><th>Branch</th><th>Items</th><th class="num">Total SAR</th><th></th></tr></thead><tbody>
      ${w.orders.map((o) => `<tr><td>${telWhen(o.created_at)}</td><td>${telText(o.branch_name)}<div>${telBadge(TEL_ORDER, o.status)}</div></td><td>${o.lines.map(telLine).join('')}</td><td class="num" data-noi18n>${sar(o.total_h)}</td>
        <td class="num"><button class="btn sm" data-again="p${o.id}">Same again</button></td></tr>`).join('')}</tbody></table></div></div>` : ''}
    ${w.till.length ? `<div class="card"><div class="card-h"><h2>Last orders in the branches and the apps</h2></div><div class="tbl-wrap"><table class="t"><thead><tr><th>When</th><th>Branch</th><th>Items</th><th class="num">Total SAR</th><th></th></tr></thead><tbody>
      ${w.till.map((o, i) => `<tr><td>${telWhen(o.at)}</td><td>${telText((LANG === 'ar' && o.branch_ar) || o.branch_en)}${o.refunded ? '<div><span class="badge b-REJECTED">Refunded</span></div>' : ''}</td>
        <td>${o.items.map((l) => `<div><b data-noi18n>${l.qty} ×</b> <span data-noi18n>${esc(l.name || '')}</span></div>`).join('')}</td><td class="num" data-noi18n>${sar(o.total_h)}</td>
        <td class="num"><button class="btn sm" data-again="t${i}">Same again</button></td></tr>`).join('')}</tbody></table></div></div>` : ''}
    ${w.calls.length ? `<div class="card"><div class="card-h"><h2>Earlier calls</h2></div><div class="tbl-wrap"><table class="t"><thead><tr><th>When</th><th>Result</th><th>Answered by</th><th>Note</th></tr></thead><tbody>
      ${w.calls.map((c) => `<tr><td>${telWhen(c.started_at)}</td><td>${telBadge(TEL_CALL, c.state)}${c.direction === 'OUT' ? ' <span class="muted">We called</span>' : ''}</td><td>${telText(c.user_name || c.branch_name)}</td><td>${telText(c.note || c.back_note)}</td></tr>`).join('')}</tbody></table></div></div>` : ''}</div>`;
  box.onclick = (e) => {
    const b = e.target.closest('[data-w], [data-again]');
    if (!b) return;
    if (b.dataset.again) {
      return telNew(w, b.dataset.again[0] === 'p' ? w.orders.find((o) => `p${o.id}` === b.dataset.again).lines : w.till[Number(b.dataset.again.slice(1))].items.map((i) => ({ ...i, qty: Math.max(1, Math.round(i.qty)), addons: [], till: true })));
    }
    ({ order: () => telNew(w), close: () => { telDesk.who = null; draw(); },
      edit: async () => { if (await formModal({ title: 'Name and note', fields: [{ name: 'name', label: 'Name', value: w.name, attrs: 'maxlength="80" dir="auto"' }, { name: 'note', label: 'Note for the next call', type: 'textarea', value: w.note, full: true }],
        save: async (v) => { telDesk.who = { ...await api('PUT', '/api/callers', { phone: w.phone, ...v }), call_id: w.call_id, note_on_call: w.note_on_call, call_note: w.call_note }; } })) { toast('Saved'); draw(); } },
      note: async () => {
        if (!w.note_on_call) { if (await telWriteCall(w.phone, w.call_id ? 'OUT' : 'IN')) await open(w.call_id ? { call_id: w.call_id } : { phone: w.phone }); return; }
        // the phone system already sent this call: only what it was about is missing
        if (await formModal({ title: 'Write down this call', fields: [{ name: 'note', label: 'What it was about', type: 'textarea', value: w.call_note, required: true, full: true }], save: (v) => api('POST', `/api/calls/${w.call_id}/note`, v) })) { toast('Saved'); await open({ call_id: w.call_id }); }
      } })[b.dataset.w]();
  };
}
/** A call the phone system did not send: typed by hand. */
async function telWriteCall(phone = '', dir = 'IN') {
  const v = await formModal({ title: 'Write down a call', ok: 'Save', fields: [
    { name: 'phone', label: 'The caller’s number', value: phone, required: true, attrs: 'inputmode="tel" autocomplete="off" dir="ltr"' },
    { name: 'direction', label: 'Who called', options: [['IN', tr('The customer called us')], ['OUT', tr('We called the customer')]], value: dir },
    { name: 'answered', label: 'Did you speak?', options: [['1', tr('Yes')], ['', tr('No, it was not answered')]], value: '1' },
    { name: 'note', label: 'What it was about', type: 'textarea', full: true }],
  save: (b) => api('POST', '/api/calls', { ...b, answered: b.answered === '1' }) });
  if (v) toast('Call written down');
  return v;
}

// ───────────────────────── missed calls ─────────────────────────
async function telMissed(main, top) {
  let o = await GET('/api/calls/missed');
  const html = () => `
    <div class="card"><div class="card-h"><h2>To ring back</h2></div>${o.people.length ? `<div class="tbl-wrap"><table class="t"><thead><tr><th>Caller</th><th class="num">Number of calls</th><th>Last call</th><th class="num">Waiting</th><th></th></tr></thead><tbody>
      ${o.people.map((p) => `<tr><td><b>${telRing(p.phone)}</b>${p.customer_name ? `<div>${telText(p.customer_name)}</div>` : ''}${p.note ? `<div>${telText(p.note)}</div>` : ''}</td><td class="num">${telN(p.times)}</td><td>${telWhen(p.last_at)}</td><td class="num">${telAgo(p.first_at)}</td>
        <td class="num no-print"><button class="btn sm" data-who="${p.id}">Show the caller</button> <button class="btn sm primary" data-back="${p.id}">Rung back</button> <button class="btn sm ghost" data-skip="${p.id}">Do not ring back</button></td></tr>`).join('')}</tbody></table></div>`
      : '<div class="empty">Nobody is waiting to be rung back.</div>'}
      <div class="card-b muted"><span>A caller leaves this list by itself once somebody speaks to them.</span>${o.hidden_week ? ` <span>Missed calls from a hidden number in the last 7 days:</span> ${telN(o.hidden_week)}` : ''}</div></div>
    ${o.done.length ? `<div class="card"><div class="card-h"><h2>Taken care of in the last 7 days</h2></div><div class="tbl-wrap"><table class="t"><thead><tr><th>Caller</th><th>Called at</th><th>Result</th><th class="num">After</th><th>By</th></tr></thead><tbody>
      ${o.done.map((c) => `<tr><td><b>${telPhone(c.phone)}</b>${c.customer_name ? `<div>${telText(c.customer_name)}</div>` : ''}</td><td>${telWhen(c.started_at)}</td><td>${telBadge(TEL_BACK, c.back_state)}${c.back_note ? `<div>${telText(c.back_note)}</div>` : ''}</td><td class="num">${telAgo(c.started_at, c.back_at)}</td><td>${telText(c.back_by_name)}</td></tr>`).join('')}</tbody></table></div></div>` : ''}`;
  main.innerHTML = top('<button class="btn" id="tel-write">Write down a call</button>') + `<div class="stack" id="tel-miss">${html()}</div>`;
  const box = $('#tel-miss', main); let was = html();
  const timer = setInterval(async () => {
    if (!box.isConnected) return clearInterval(timer);
    if (document.hidden || $('.modal-bg')) return;
    try { o = await GET('/api/calls/missed'); } catch { return; }
    const now = html();
    if (box.isConnected && !$('.modal-bg') && now !== was) box.innerHTML = was = now;
  }, 20000);
  const of = (id) => o.people.find((p) => String(p.id) === id);
  $('#tel-write', main).onclick = async () => { if (await telWriteCall()) router(); };
  main.addEventListener('click', (e) => {
    const b = e.target.closest('[data-who], [data-back], [data-skip]');
    if (!b) return;
    if (b.dataset.who) return busy(b, async () => { telDesk.who = await api('POST', '/api/callers/find', { call_id: Number(b.dataset.who) }); location.hash = '#/calls'; });
    const p = of(b.dataset.back || b.dataset.skip), done = !!b.dataset.back, whom = `<p><b>${telPhone(p.phone)}</b> ${p.customer_name ? telText(p.customer_name) : ''}</p>`;
    dialog({ title: done ? 'Rung back?' : 'Do not ring this caller back?', ok: done ? 'Yes, rung back' : 'Do not ring back', body: `${whom}<label class="f">${done ? 'Note (optional)' : 'Why?'}<textarea class="input" name="note" rows="2" maxlength="300" ${done ? '' : 'required'}></textarea></label>`,
      onOk: async (f) => { await api('POST', `/api/calls/${p.id}/back`, { result: done ? 'DONE' : 'SKIPPED', note: f.elements.note.value }); toast('Saved'); router(); } });
  });
}
/** A wait in the unit that says it best. */
function telAgo(from, to) {
  const m = telMin(from, to);
  return m < 120 ? telMins(m) : m < 2880 ? `<span>${Math.round(m / 60)} hours</span>` : `<span>${Math.round(m / 1440)} days</span>`;   // one phrase: Arabic counts change the word
}

// ───────────────────────── orders ─────────────────────────
const telDates = (r) => `<label class="f">From<input class="input" type="date" name="from" value="${esc(r.from)}" required></label><label class="f">To<input class="input" type="date" name="to" value="${esc(r.to)}" required></label>`;
async function telOrders(main, top, q) {
  const o = await GET('/api/phone-orders?' + qs({ from: q.from || '', to: q.to || '', status: q.status || '', branch_id: q.branch_id || '' }));
  const sold = o.orders.filter((x) => x.status === 'NEW' || x.status === 'IN_TILL');
  main.innerHTML = top('<button class="btn primary" id="tel-new">Take an order</button>') + `<div class="stack">
    ${filterForm('tel-of', `<input type="hidden" name="tab" value="orders">${telDates(o)}<label class="f">Branch<select class="input" name="branch_id" data-noi18n>${opt('', tr('All branches'), q.branch_id)}${o.branches.map((b) => opt(b.id, b.branch_name, q.branch_id)).join('')}</select></label>
      <label class="f">Status<select class="input" name="status">${opt('', 'All', q.status)}${Object.entries(TEL_ORDER).map(([k, [l]]) => opt(k, l, q.status)).join('')}</select></label>`)}
    <div class="tiles">${telTile(telN(sold.length), 'Orders sent or in the till')}${telTile(`<span data-noi18n>${sar(sold.reduce((a, x) => a + x.total_h, 0))}</span>`, 'Their value (SAR, VAT included)')}</div>
    ${o.more ? `<div class="note warn"><span>Only the newest are shown:</span> ${telN(o.max)}. <span>Choose fewer days.</span></div>` : ''}
    <div class="card"><div class="card-h"><h2>Phone orders</h2></div>${o.orders.length ? `<div class="tbl-wrap"><table class="t"><thead><tr><th>Order</th><th>Taken at</th><th>Branch</th><th>Customer</th><th>Kind</th><th class="num">Total SAR</th><th>Status</th><th></th></tr></thead><tbody>
      ${o.orders.map((x) => `<tr><td><b data-noi18n>${x.id}</b></td><td>${telWhen(x.created_at)}<div class="muted">${telText(x.created_by_name)}</div></td><td>${telText(x.branch_name)}</td><td>${telText(x.customer_name)}<div>${telPhone(x.phone)}</div></td><td>${TEL_KIND[x.kind]}</td><td class="num" data-noi18n>${sar(x.total_h)}</td>
        <td>${telBadge(TEL_ORDER, x.status)}${x.till_no ? `<div><span>Order number on the till</span> <b data-noi18n>${esc(x.till_no)}</b></div>` : ''}${x.reason ? `<div>${telText(x.reason)}</div>` : ''}</td><td class="num"><button class="btn sm" data-order="${x.id}">Details</button></td></tr>`).join('')}</tbody></table></div>`
      : '<div class="empty">No phone orders in these days.</div>'}
      <div class="card-b muted">A phone order becomes a sale when the branch types it into its till, so it is counted there and never twice.</div></div></div>`;
  onFilter(main, 'tel-of', '#/calls');
  $('#tel-new', main).onclick = () => telNew();
  telOrderActions(main, () => o.orders);
}
const telOrderBody = (o) => `<div class="info-grid"><div><div class="k">Status</div><div>${telBadge(TEL_ORDER, o.status)}</div></div><div><div class="k">Branch</div><div>${telText(o.branch_name)}</div></div>
    <div><div class="k">Customer</div><div>${telText(o.customer_name)} ${telPhone(o.phone)}</div></div><div><div class="k">Kind</div><div>${TEL_KIND[o.kind]}</div></div><div><div class="k">Wanted</div><div>${telWanted(o)}</div></div>
    ${o.till_no ? `<div><div class="k">Order number on the till</div><div data-noi18n>${esc(o.till_no)}</div></div>` : ''}</div>
  ${o.address ? `<p><span class="muted">Address:</span> ${telText(o.address)}</p>` : ''}${o.note ? `<div class="note">${telText(o.note)}</div>` : ''}${o.reason ? `<div class="note bad">${telText(o.reason)}</div>` : ''}${telLinesTable(o)}`;
const telLinesTable = (o) => `<table class="t"><thead><tr><th>Items</th><th class="num">SAR</th></tr></thead><tbody>${o.lines.map((l) => `<tr><td>${telLine(l)}</td><td class="num" data-noi18n>${sar(l.qty * l.unit_h)}</td></tr>`).join('')}
  ${o.delivery_h ? `<tr><td>Delivery fee</td><td class="num" data-noi18n>${sar(o.delivery_h)}</td></tr>` : ''}<tr class="total"><td><b>Total, VAT included</b></td><td class="num" data-noi18n><b>${sar(o.total_h)}</b></td></tr></tbody></table>`;
/** The Details buttons of a list of orders: see one, send it to another branch, cancel it. */
function telOrderActions(main, list) {
  main.addEventListener('click', (e) => {
    const b = e.target.closest('[data-order]');
    const o = b && list().find((x) => String(x.id) === b.dataset.order);
    if (!o) return;
    const move = ['NEW', 'REFUSED'].includes(o.status), cancel = o.status !== 'CANCELLED';
    dialog({ title: `${tr('Phone order')} ${o.id}`, rawTitle: true, wide: true, ok: '', cancel: 'Close', body: telOrderBody(o),
      extra: `${cancel ? '<button type="button" class="btn danger" data-do="cancel">Cancel the order</button>' : ''}${move ? `<button type="button" class="btn" data-do="move">${o.status === 'REFUSED' ? 'Send it again' : 'Send to another branch'}</button>` : ''}`,
      onOpen: (form, { close }) => form.addEventListener('click', (ev) => { const x = ev.target.closest('[data-do]'); if (x) { close(null); (x.dataset.do === 'move' ? telMove : telCancel)(o); } }) });
  });
}
async function telMove(o) {
  const m = telDesk.menu ||= await GET('/api/phone-orders/menu');
  dialog({ title: `${tr('Phone order')} ${o.id}`, rawTitle: true, ok: 'Send to this branch', body: `<p>${o.status === 'REFUSED' ? '<span>Refused by</span>' : '<span>Now with</span>'} ${telText(o.branch_name)}${o.reason ? `: ${telText(o.reason)}` : ''}</p><label class="f">Send it to<select class="input" name="b" required data-noi18n>${opt('', tr('Choose…'), '')}${m.branches.filter((b) => b.id !== o.branch_id || o.status === 'REFUSED').map((b) => opt(b.id, b.branch_name, '')).join('')}</select></label>`,
    onOk: async (f) => { await api('POST', `/api/phone-orders/${o.id}/move`, { branch_id: f.elements.b.value, sent_at: o.sent_at }); toast('Sent to the branch'); router(); } });
}
function telCancel(o) {
  dialog({ title: `${tr('Phone order')} ${o.id}`, rawTitle: true, ok: 'Cancel the order', okClass: 'danger', cancel: 'Keep the order', body: `${o.status === 'IN_TILL' ? '<div class="note warn">The branch has already typed it into its till. It is told to take it out.</div>' : ''}<label class="f">Why is it cancelled?<textarea class="input" name="r" rows="2" maxlength="300" required></textarea></label>`,
    onOk: async (f) => { await api('POST', `/api/phone-orders/${o.id}/cancel`, { reason: f.elements.r.value, sent_at: o.sent_at }); toast('Order cancelled'); router(); } });
}

// ───────────────────────── take an order ─────────────────────────
async function CallOrder(main) {
  const m = telDesk.menu = await GET('/api/phone-orders/menu'), groups = new Map(m.addon_groups.map((g) => [g.id, g])), items = new Map(m.items.map((i) => [i.menu_item_id, i]));
  const uuid = crypto.randomUUID ? crypto.randomUUID() : '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, (c) => (c ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (c / 4)))).toString(16));
  const cats = [...new Map(m.items.map((i) => [i.category_en || '', i])).entries()], lines = [], gone = [];
  const addonsOf = (i) => (m.item_addons[i.menu_item_id] || []).map((g) => groups.get(g)).filter(Boolean);
  const priceOf = (l) => l.size.price_h + l.addons.reduce((a, x) => a + x.price_h, 0);
  let w = telDesk.who;
  const again = telDesk.again || [], fromTill = again.some((l) => l.till);
  // "Same again": what is still on the menu goes in; a size or an add-on that cannot be told is asked for
  for (const l of again) {
    const i = items.get(String(l.menu_item_id || ''));
    if (!i) { gone.push(l.name || telName(l)); continue; }
    const size = i.sizes.length === 1 ? i.sizes[0] : i.sizes.find((s) => l.price_id && s.price_id === l.price_id), all = addonsOf(i).flatMap((g) => g.addons);
    lines.push({ item: i, size: size || null, qty: l.qty, addons: all.filter((a) => l.addons.some((x) => x.id === a.id)), note: l.note || '' });
  }
  telDesk.again = null;
  /** What still stops a line from being sent. */
  const wrong = (l) => {
    if (!l.size) return tr('Choose the size');
    for (const g of addonsOf(l.item)) { const n = g.addons.filter((a) => l.addons.includes(a)).length; if (n < g.min_pick || (g.max_pick && n > g.max_pick)) return `${tr(n < g.min_pick ? 'Choose at least' : 'At most')} ${n < g.min_pick ? g.min_pick : g.max_pick}: ${telName(g)}`; }
    return null;
  };
  main.innerHTML = head('Take an order', 'The branch types it into its till and makes it', '<a class="btn" href="#/calls">Back</a>') + `<div class="stack">
    ${w?.note ? `<div class="note warn" id="co-note">${telText(w.note)}</div>` : ''}${gone.length ? `<div class="note warn"><span>No longer on the menu:</span> <span data-noi18n dir="auto">${esc(gone.join(', '))}</span></div>` : ''}
    ${fromTill ? '<div class="note">The add-ons and notes of an order made on the till are not copied. Ask the customer for them.</div>' : ''}
    <form class="card" id="co-f"><div class="card-h"><h2>The customer</h2>${w ? '<button type="button" class="btn sm" id="co-other">Another customer</button>' : ''}</div><div class="card-b form-grid">
      <label class="f">Phone number<input class="input" name="phone" inputmode="tel" autocomplete="off" dir="ltr" placeholder="05XXXXXXXX" value="${esc(w?.phone || '')}" ${w ? 'readonly' : ''}></label>
      <label class="f">Name<input class="input" name="name" maxlength="80" dir="auto" autocomplete="off" value="${esc(w?.name || '')}"></label>
      <label class="f">Pickup or delivery<select class="input" name="kind">${opt('PICKUP', 'Pickup', '')}${opt('DELIVERY', 'Delivery', '')}</select></label>
      <label class="f">Branch<select class="input" name="branch_id" data-noi18n>${opt('', tr('Choose…'), '')}${m.branches.map((b) => opt(b.id, b.branch_name, '')).join('')}</select></label>
      <label class="f full" data-del hidden>Address<input class="input" name="address" maxlength="400" dir="auto" autocomplete="off" list="co-adr" value="${esc(w?.addresses?.[0] || '')}"></label><datalist id="co-adr">${(w?.addresses || []).map((a) => `<option value="${esc(a)}">`).join('')}</datalist>
      <label class="f" data-del hidden>Delivery fee (SAR, VAT included)<input class="input" name="delivery_fee" inputmode="decimal" value="${sarIn(m.delivery_fee_h)}"></label>
      <label class="f">When does the customer want it?<select class="input" name="when">${opt('', 'As soon as possible', '')}${opt('1', 'At a time', '')}</select></label>
      <label class="f" data-at hidden>Day and time<input class="input" type="datetime-local" name="wanted_for"></label>
      <label class="f full">Note for the branch<input class="input" name="note" maxlength="500" dir="auto" autocomplete="off"></label></div></form>
    <div class="grid2"><div class="card"><div class="card-h"><h2>The menu</h2><span class="muted">Prices include VAT</span></div>
      <div class="card-b filters"><label class="f">Find an item<input class="input" type="search" id="co-q" autocomplete="off" dir="auto"></label>
        <label class="f">Category<select class="input" id="co-c" data-noi18n>${opt('', tr('All'), '')}${cats.map(([k, i]) => opt(k, (LANG === 'ar' && i.category_ar) || k || tr('Other'), '')).join('')}</select></label></div><div id="co-list"></div></div>
    <div class="card"><div class="card-h"><h2>The order</h2></div><div id="co-lines"></div></div></div>
    <div class="actionbar"><div class="grow" id="co-sum"></div><button class="btn primary lg" id="co-send">Send to the branch</button></div></div>`;
  const f = $('#co-f', main).elements, fold = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/[\u064B-\u065F\u0300-\u036f]/g, '').replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي');
  const from = (i) => { const p = i.sizes.map((s) => s.price_h), lo = Math.min(...p); return `${p.some((x) => x !== lo) ? '<span>from</span> ' : ''}<span data-noi18n>${sar(lo)}</span>`; };
  const drawList = () => {
    const words = fold($('#co-q', main).value).split(/\s+/).filter(Boolean), c = $('#co-c', main).value;
    const hits = m.items.filter((i) => (!c || (i.category_en || '') === c) && words.every((x) => fold(`${i.name_en} ${i.name_ar}`).includes(x))), some = hits.slice(0, words.length || c ? 40 : 12);
    $('#co-list', main).innerHTML = !m.items.length ? '<div class="empty">The menu is empty. It is read from the tills every night.</div>' : !hits.length ? '<div class="empty">Nothing on the menu has this name.</div>'
      : `<div class="tbl-wrap"><table class="t"><tbody>${some.map((i) => `<tr><td><b data-noi18n>${telName(i)}</b><div class="muted">${from(i)} <span>SAR</span></div></td><td class="num"><button type="button" class="btn sm" data-add="${esc(i.menu_item_id)}">Add</button></td></tr>`).join('')}</tbody></table></div>
        ${hits.length > some.length ? `<div class="card-b muted"><span>More items on the menu:</span> ${telN(hits.length - some.length)}. <span>Type a name to find them.</span></div>` : ''}`;
  };
  const del = () => f.kind.value === 'DELIVERY';
  const sum = () => {
    $$('[data-del]', main).forEach((el) => { el.hidden = !del(); }); $('[data-at]', main).hidden = !f.when.value;
    const items_h = lines.reduce((a, l) => a + (l.size ? l.qty * priceOf(l) : 0), 0), fee = del() ? parseSar(f.delivery_fee.value) ?? 0 : 0;
    const why = Number.isNaN(fee) ? 'Check the delivery fee' : lines.some(wrong) ? 'Finish the items marked in the order' : !f.phone.value.trim() ? 'Type the customer’s number' : !f.branch_id.value ? 'Choose the branch'
      : del() && !f.address.value.trim() ? 'Type the address' : f.when.value && !f.wanted_for.value ? 'Choose the day and the time' : !lines.length ? 'Add items from the menu' : null;
    $('#co-sum', main).innerHTML = `${Number.isNaN(fee) ? '' : `<span>Total</span> <b data-noi18n>${sar(items_h + fee)}</b> <span>SAR</span> <span class="muted">VAT included</span>`}${why ? ` <span class="${state.dirty ? 'neg' : 'muted'}">${why}</span>` : ''}`;
    $('#co-send', main).disabled = !!why;
  };
  const drawLines = () => {
    $('#co-lines', main).innerHTML = lines.length ? `<div class="tbl-wrap"><table class="t"><tbody>
      ${lines.map((l, n) => `<tr class="${wrong(l) ? 'warnrow' : ''}"><td><b data-noi18n>${telName(l.item)}</b>${l.size ? (l.size.size ? ` <span class="muted" data-noi18n>(${esc(l.size.size)})</span>` : '') : ''}${wrong(l) ? ` <div class="neg" data-noi18n>${wrong(l)}</div>` : ''}${l.addons.length ? `<div class="muted small" data-noi18n>+ ${l.addons.map(telName).join(', ')}</div>` : ''}${l.note ? `<div class="small">${telText(l.note)}</div>` : ''}${l.size ? `<div><span data-noi18n>${sar(l.qty * priceOf(l))}</span> <span>SAR</span></div>` : ''}
          <button type="button" class="btn sm" data-edit="${n}">Change</button> <button type="button" class="btn sm ghost" data-rm="${n}">Remove</button></td>
        <td><div class="stepper"><button type="button" data-n="${n}" data-d="-1" aria-label="Less">−</button><b data-noi18n>${l.qty}</b><button type="button" data-n="${n}" data-d="1" aria-label="More">+</button></div></td></tr>`).join('')}</tbody></table></div>`
      : '<div class="empty">Nothing yet. Add items from the menu.</div>';
    sum();
  };
  /** Size, add-ons, how many and a note of one line. */
  const ask = (l) => {
    const i = l.item, gs = addonsOf(i);
    return dialog({ title: (LANG === 'ar' && i.name_ar) || i.name_en || i.name_ar, rawTitle: true, ok: lines.includes(l) ? 'Save' : 'Add to the order',
      body: `<div class="stack">${i.sizes.length > 1 ? `<label class="f">Size<select class="input" name="size" required data-noi18n>${opt('', tr('Choose…'), '')}${i.sizes.map((s, n) => `<option value="${n}" ${s === l.size ? 'selected' : ''}>${esc(s.size || String(n + 1))} · ${sar(s.price_h)}</option>`).join('')}</select></label>` : ''}
        ${gs.map((g) => `<div class="f"><span><span data-noi18n>${telName(g)}</span> ${g.min_pick ? `<span class="muted">Choose at least</span> <span class="muted" data-noi18n>${g.min_pick}</span>` : ''} ${g.max_pick ? `<span class="muted">At most</span> <span class="muted" data-noi18n>${g.max_pick}</span>` : ''}</span>
          <div>${g.addons.map((a) => `<label class="chk"><input type="checkbox" name="ad" value="${a.id}" ${l.addons.includes(a) ? 'checked' : ''}> <span data-noi18n>${telName(a)}${a.price_h ? ` +${sar(a.price_h)}` : ''}</span></label>`).join('')}</div></div>`).join('')}
        <div class="form-grid"><label class="f">Quantity<input class="input" name="qty" type="number" min="1" max="99" value="${l.qty}" required></label><label class="f">Note<input class="input" name="note" maxlength="200" dir="auto" autocomplete="off" value="${esc(l.note)}"></label></div></div>`,
      onOk: (form) => {
        const ids = $$('[name=ad]:checked', form).map((x) => Number(x.value));
        for (const g of gs) { const n = g.addons.filter((a) => ids.includes(a.id)).length; if (n < g.min_pick || (g.max_pick && n > g.max_pick)) throw new Error(`${tr(n < g.min_pick ? 'Choose at least' : 'At most')} ${n < g.min_pick ? g.min_pick : g.max_pick}: ${(LANG === 'ar' && g.name_ar) || g.name_en || g.name_ar}`); }
        l.size = i.sizes.length > 1 ? i.sizes[Number(form.elements.size.value)] : i.sizes[0]; l.addons = gs.flatMap((g) => g.addons).filter((a) => ids.includes(a.id)); l.qty = Number(form.elements.qty.value); l.note = form.elements.note.value.trim();
      } });
  };
  main.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-add], [data-edit], [data-rm], [data-d]');
    if (!b) return;
    if (b.dataset.add) {
      const i = items.get(b.dataset.add), l = { item: i, size: i.sizes.length === 1 ? i.sizes[0] : null, qty: 1, addons: [], note: '' };
      if (i.sizes.length > 1 || addonsOf(i).length) { if (!await ask(l)) return; } else { const same = lines.find((x) => x.item === i && !x.note); if (same) { same.qty = Math.min(99, same.qty + 1); state.dirty = true; return drawLines(); } }
      lines.push(l);
    } else if (b.dataset.edit) { if (!await ask(lines[Number(b.dataset.edit)])) return; } else if (b.dataset.rm) lines.splice(Number(b.dataset.rm), 1);
    else { const l = lines[Number(b.dataset.n)]; l.qty = Math.max(1, Math.min(99, l.qty + Number(b.dataset.d))); }
    state.dirty = true; drawLines();
  });
  if (w) $('#co-other', main).onclick = (e) => {
    w = telDesk.who = null; e.target.remove(); $('#co-note', main)?.remove(); $('#co-adr', main).innerHTML = '';
    f.phone.readOnly = false; f.phone.value = f.name.value = f.address.value = ''; f.phone.focus(); sum();
  };
  $('#co-q', main).oninput = drawList; $('#co-c', main).onchange = drawList;
  $('#co-f', main).oninput = () => { state.dirty = true; sum(); };
  $('#co-f', main).onsubmit = (e) => e.preventDefault();
  $('#co-send', main).onclick = (e) => busy(e.target, async () => {
    const o = await api('POST', '/api/phone-orders', { uuid, call_id: w?.call_id || null, phone: f.phone.value, name: f.name.value, kind: f.kind.value, branch_id: f.branch_id.value, address: del() ? f.address.value : null, ...(del() ? { delivery_fee: f.delivery_fee.value } : {}),
      wanted_for: f.when.value ? f.wanted_for.value : null, note: f.note.value, lines: lines.map((l) => ({ menu_item_id: l.item.menu_item_id, price_id: l.size.price_id ?? l.size.size, qty: l.qty, addon_ids: l.addons.map((a) => a.id), note: l.note })) });
    state.dirty = false; telDesk.who = null;
    toast(`${tr('Phone order')} ${o.id} · ${o.branch_name}`); location.hash = '#/calls';
  });
  state.dirty = lines.length > 0;   // "Same again" has filled in the order
  drawList(); drawLines(); $(w ? '#co-q' : '[name=phone]', main).focus();
}

// ───────────────────────── all calls ─────────────────────────
async function telLog(main, top, q) {
  const o = await GET('/api/calls/log?' + qs({ from: q.from || '', to: q.to || '', state: q.state || '' }));
  main.innerHTML = top('<button class="btn" id="tel-write">Write down a call</button>') + `<div class="stack">
    ${filterForm('tel-lf', `<input type="hidden" name="tab" value="log">${telDates(o)}<label class="f">Result<select class="input" name="state">${opt('', 'All', q.state)}${['ANSWERED', 'MISSED', 'NO_ANSWER'].map((k) => opt(k, TEL_CALL[k][0], q.state)).join('')}</select></label>`)}
    ${o.more ? `<div class="note warn"><span>Only the newest are shown:</span> ${telN(o.max)}. <span>Choose fewer days.</span></div>` : ''}
    <div class="card"><div class="card-h"><h2>All calls</h2></div>${o.calls.length ? `<div class="tbl-wrap"><table class="t"><thead><tr><th>When</th><th>Customer</th><th>Who called</th><th>Result</th><th class="num">Talk time</th><th>Answered by</th><th>Note</th></tr></thead><tbody>
      ${o.calls.map((c) => `<tr><td>${telWhen(c.started_at)}</td><td>${telPhone(c.phone)}${c.customer_name ? `<div>${telText(c.customer_name)}</div>` : ''}</td><td>${c.direction === 'IN' ? 'The customer' : 'Us'}</td>
        <td>${telBadge(TEL_CALL, c.state)}${c.back_state ? ` ${telBadge(TEL_BACK, c.back_state)}` : ''}</td><td class="num">${c.talk_s ? `<span data-noi18n>${Math.floor(c.talk_s / 60)}:${String(c.talk_s % 60).padStart(2, '0')}</span>` : '<span class="muted">—</span>'}</td>
        <td>${c.state === 'MISSED' ? '<span class="muted">—</span>' : telText(c.user_name || c.branch_name || (c.ext ? c.ext : ''))}</td><td>${telText(c.note || c.back_note)}${c.by_hand ? '<div class="muted">Written by hand</div>' : ''}</td></tr>`).join('')}</tbody></table></div>` : '<div class="empty">No calls in these days.</div>'}</div></div>`;
  onFilter(main, 'tel-lf', '#/calls');
  $('#tel-write', main).onclick = async () => { if (await telWriteCall()) router(); };
}

// ───────────────────────── results ─────────────────────────
async function telResults(main, top, q) {
  const r = await GET('/api/calls/results?' + qs({ from: q.from || '', to: q.to || '' })), t = r.totals;
  main.innerHTML = top(exportBtns()) + `<div class="stack">${filterForm('tel-rf', `<input type="hidden" name="tab" value="results">${telDates(r)}`)}
    <div class="tiles">${telTile(telN(t.incoming), 'Calls from customers')}${telTile(t.incoming ? `<span data-noi18n>${Math.round((t.answered / t.incoming) * 100)}%</span>` : '—', 'Answered')}${telTile(telN(t.missed), 'Missed')}${telTile(telN(t.still_open), 'Still to ring back', t.still_open)}
      ${telTile(telMins(t.back_min), 'Average time to ring back')}${telTile(telN(t.orders), 'Phone orders')}${telTile(`<span data-noi18n>${sar(t.orders_h)}</span>`, 'Their value (SAR, VAT included)')}${telTile(telN(t.refused), 'Times a branch refused an order')}${telTile(telN(t.cancelled), 'Orders cancelled')}</div>
    <div class="card"><div class="card-h"><h2>By person</h2></div>${r.people.length ? `<div class="tbl-wrap"><table class="t"><thead><tr><th>Person</th><th class="num">Calls answered</th><th class="num">Average talk</th><th class="num">Rung back</th><th class="num">Orders</th><th class="num">Value SAR</th></tr></thead><tbody>
      ${r.people.map((p) => `<tr><td>${telText(p.name)}</td><td class="num">${telN(p.answered)}</td><td class="num">${p.talk_min != null ? telMins(p.talk_min) : '<span class="muted">—</span>'}</td><td class="num">${telN(p.rung_back)}</td><td class="num">${telN(p.orders)}</td><td class="num" data-noi18n>${sar(p.orders_h)}</td></tr>`).join('')}</tbody></table></div>`
      : '<div class="empty">Nothing in these days.</div>'}</div>
    <div class="card"><div class="card-h"><h2>By branch</h2></div>${r.branches.length ? `<div class="tbl-wrap"><table class="t"><thead><tr><th>Branch</th><th class="num">Orders</th><th class="num">Value SAR</th><th class="num">Refused</th><th class="num">Average time to answer</th></tr></thead><tbody>
      ${r.branches.map((b) => `<tr><td>${telText(b.branch_name)}</td><td class="num">${telN(b.orders)}</td><td class="num" data-noi18n>${sar(b.orders_h)}</td><td class="num">${telN(b.refused)}</td><td class="num">${telMins(b.answer_min)}</td></tr>`).join('')}</tbody></table></div>` : '<div class="empty">No phone orders in these days.</div>'}</div>
    <div class="card"><div class="card-h"><h2>Calls by hour</h2></div>${r.hours.length ? `<div class="tbl-wrap"><table class="t"><thead><tr><th>Hour</th><th class="num">Number of calls</th><th class="num">Missed</th></tr></thead><tbody>
      ${r.hours.map((h) => `<tr><td data-noi18n>${String(h.hour).padStart(2, '0')}:00</td><td class="num">${telN(h.calls)}</td><td class="num">${h.missed ? `<b class="neg">${telN(h.missed)}</b>` : telN(0)}</td></tr>`).join('')}</tbody></table></div>` : '<div class="empty">No calls in these days.</div>'}</div></div>`;
  onFilter(main, 'tel-rf', '#/calls');
  wireExport(main, `call-centre-${r.from}-${r.to}.xlsx`, () => [
    { name: 'People', rows: [['Person', 'Calls answered', 'Talk minutes', 'Rung back', 'Orders', 'Value SAR'], ...r.people.map((p) => [p.name, p.answered, Math.round(p.talk_s / 6) / 10, p.rung_back, p.orders, sarNum(p.orders_h)])] },
    { name: 'Branches', rows: [['Branch', 'Orders', 'Value SAR', 'Refused', 'Average minutes to answer'], ...r.branches.map((b) => [b.branch_name, b.orders, sarNum(b.orders_h), b.refused, b.answer_min])] },
    { name: 'Hours', rows: [['Hour', 'Calls', 'Missed'], ...r.hours.map((h) => [`${String(h.hour).padStart(2, '0')}:00`, h.calls, h.missed])] }]);
}

// ───────────────────────── settings ─────────────────────────
async function telSettings(main, top) {
  const o = await GET('/api/calls/settings'), p = o.phone_system;
  main.innerHTML = top('<button class="btn primary" id="tel-ext">Add an extension</button>') + `<div class="stack">${o.keys ? '' : TEL_NOT_READY}
    <div class="card"><div class="card-h"><h2>The phone system</h2>${p.last_event ? '<span class="badge b-RECEIVED">Connected</span>' : '<span class="badge">Not connected yet</span>'}</div><div class="card-b">
      ${p.last_event ? `<p><span>Last message from it:</span> ${telWhen(p.last_event)}</p>${Date.now() - Date.parse(p.last_event) > 864e5 ? '<div class="note warn">Nothing has come from it for more than a day. Check the webhook in the phone system.</div>' : ''}`
        : '<p>The ERP reads calls from a Yeastar P-Series phone system. Until it is connected, calls are written down by hand and everything else works.</p>'}
      ${p.secret ? (p.last_event ? '' : '<div class="note">The secret is set on the server. The first message from the phone system will show here.</div>') : '<div class="note warn">The secret is not set on the server yet, so no call can come in.</div>'}
      <details ${p.last_event ? '' : 'open'}><summary>How to connect it</summary>
        <ol><li>In the phone system open Integrations, then API, then Webhook, and add one with this address: <b data-noi18n dir="ltr">${esc(location.origin + p.path)}</b></li>
          <li>Choose the events 30011 (call state) and 30012 (call end details), method POST.</li>
          <li>Set a secret there, and put the same secret in the ERP’s hosting as YEASTAR_WEBHOOK_SECRET.</li></ol></details></div></div>
    <form class="card" id="tel-fee"><div class="card-h"><h2>Delivery fee</h2></div><div class="card-b filters"><label class="f">Added to a delivery order (SAR, VAT included)<input class="input" name="delivery_fee" inputmode="decimal" value="${sarIn(o.delivery_fee_h)}"></label><button class="btn primary">Save</button></div></form>
    <div class="card"><div class="card-h"><h2>Extensions</h2></div>${o.extensions.length ? `<div class="tbl-wrap"><table class="t"><thead><tr><th>Extension</th><th>Name</th><th>Whose</th><th>State</th><th></th></tr></thead><tbody>
      ${o.extensions.map((x) => `<tr><td><b data-noi18n>${esc(x.ext)}</b></td><td>${telText(x.name)}</td><td>${telText(x.user_name || x.branch_name)}</td><td>${x.active ? '<span class="badge b-RECEIVED">Active</span>' : '<span class="badge">Inactive</span>'}</td><td class="num"><button class="btn sm" data-ext="${x.id}">Edit</button></td></tr>`).join('')}</tbody></table></div>`
      : '<div class="empty">No extensions yet. Add one for each phone, so a call opens by itself on the website of the person it rings.</div>'}
      <div class="card-b muted">People with the call centre role are added in Administration, Users.</div></div></div>`;
  const edit = async (x) => {
    const v = await formModal({ title: x ? 'Edit extension' : 'Add an extension', fields: [
      { name: 'ext', label: 'Extension number', value: x?.ext, required: true, attrs: 'inputmode="numeric" maxlength="8" dir="ltr"' }, { name: 'name', label: 'Name', value: x?.name, required: true, attrs: 'maxlength="60" dir="auto"' },
      { name: 'whose', label: 'Whose phone is it?', value: x?.user_id ? `u${x.user_id}` : x?.branch_id ? `b${x.branch_id}` : '', options: [['', tr('Nobody’s')], ...o.users.map((u) => [`u${u.id}`, u.name]), ...o.branches.map((b) => [`b${b.id}`, b.branch_name])] },
      ...(x ? [{ name: 'active', label: 'State', value: x.active ? '1' : '', options: [['1', tr('Active')], ['', tr('Inactive')]] }] : [])],
    save: (b) => api(x ? 'PUT' : 'POST', `/api/calls/extensions${x ? `/${x.id}` : ''}`, { ext: b.ext, name: b.name, user_id: b.whose[0] === 'u' ? b.whose.slice(1) : null, branch_id: b.whose[0] === 'b' ? b.whose.slice(1) : null, active: !x || b.active === '1' }) });
    if (v) { toast('Saved'); router(); }
  };
  $('#tel-ext', main).onclick = () => edit(null);
  main.addEventListener('click', (e) => { const b = e.target.closest('[data-ext]'); if (b) edit(o.extensions.find((x) => String(x.id) === b.dataset.ext)); });
  $('#tel-fee', main).onsubmit = (e) => { e.preventDefault(); busy(e.submitter, async () => { await api('PUT', '/api/calls/settings', { delivery_fee: e.target.elements.delivery_fee.value }); toast('Saved'); }); };
}

// ───────────────────────── the branch's page ─────────────────────────
async function PhoneOrders(main) {
  const o = await GET('/api/phone-orders/branch'), open = o.orders.filter((x) => x.status === 'NEW'), past = o.orders.filter((x) => x.status !== 'NEW');
  main.innerHTML = head('Phone Orders', 'Orders the call centre took for your branch. Type each one into the till, then mark it here.') + `<div class="stack">
    ${o.reason === 'NOT_CONFIGURED' ? '<div class="card"><div class="card-b note warn">Phone orders are not set up on this server yet: the call centre cannot send orders until the administrator adds the customer keys.</div></div>' : ''}
    ${open.length ? open.map((x) => { const late = telMin(x.sent_at) >= o.late_min; return `<div class="card"><div class="card-h"><h2><span>Phone order</span> <span data-noi18n>${x.id}</span></h2><span class="badge ${late ? 'b-REJECTED' : 'b-SUBMITTED'}"><span>Waiting</span> ${telAgo(x.sent_at)}</span></div>
      <div class="card-b"><div class="info-grid"><div><div class="k">Customer</div><div>${telText(x.customer_name)}</div></div><div><div class="k">Phone number</div><div>${telRing(x.phone)}</div></div><div><div class="k">Kind</div><div><b>${TEL_KIND[x.kind]}</b></div></div><div><div class="k">Wanted</div><div><b>${telWanted(x)}</b></div></div></div>
        ${x.address ? `<p><span class="muted">Address:</span> ${telText(x.address)}</p>` : ''}${x.note ? `<div class="note warn">${telText(x.note)}</div>` : ''}</div>${telLinesTable(x)}
      <div class="card-b row no-print"><div class="grow"></div><button class="btn" data-no="${x.id}">We cannot make it</button><button class="btn primary" data-till="${x.id}">It is in the till</button></div></div>`; }).join('') : '<div class="card"><div class="empty">No phone order is waiting for you.</div></div>'}
    ${past.length ? `<div class="card"><div class="card-h"><h2>The last 7 days</h2></div><div class="tbl-wrap"><table class="t"><thead><tr><th>Order</th><th>Taken at</th><th>Customer</th><th>Items</th><th class="num">Total SAR</th><th>Status</th><th></th></tr></thead><tbody>
      ${past.map((x) => `<tr><td><b data-noi18n>${x.id}</b></td><td>${telWhen(x.created_at)}</td><td>${telText(x.customer_name)}<div>${telPhone(x.phone)}</div></td><td>${x.lines.map(telLine).join('')}</td><td class="num" data-noi18n>${sar(x.total_h)}</td>
        <td>${telBadge(TEL_ORDER, x.status)}${x.till_no ? `<div><span>Order number on the till</span> <b data-noi18n>${esc(x.till_no)}</b></div>` : ''}${x.reason ? `<div>${telText(x.reason)}</div>` : ''}</td><td class="num"><button class="btn sm" data-see="${x.id}">Details</button></td></tr>`).join('')}</tbody></table></div>
      <div class="card-b muted">A customer’s number and address are hidden after the day of the order, or after the day it is wanted.</div></div>` : ''}</div>`;
  main.addEventListener('click', (e) => {
    const b = e.target.closest('[data-till], [data-no], [data-see]');
    if (!b) return;
    if (b.dataset.see) { const x = past.find((y) => String(y.id) === b.dataset.see); return void dialog({ title: `${tr('Phone order')} ${x.id}`, rawTitle: true, wide: true, ok: '', cancel: 'Close', body: telOrderBody(x) }); }
    const id = b.dataset.till || b.dataset.no, yes = !!b.dataset.till;
    dialog({ title: `${tr('Phone order')} ${id}`, rawTitle: true, ok: yes ? 'It is in the till' : 'We cannot make it', okClass: yes ? 'primary' : 'danger', cancel: 'Back',
      body: yes ? '<label class="f">The order’s number on the till (optional)<input class="input" name="v" maxlength="30" autocomplete="off" dir="auto"></label>' : '<p>The call centre is told at once and sends it to another branch or rings the customer.</p><label class="f">Why?<textarea class="input" name="v" rows="2" maxlength="300" required></textarea></label>',
      onOk: async (f) => { const v = f.elements.v.value; await api('POST', `/api/phone-orders/${id}/${yes ? 'till' : 'refuse'}`, yes ? { till_no: v } : { reason: v }); toast('Saved'); router(); } });
  });
}
