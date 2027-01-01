'use strict';
/* SpicyMeal ERP — Delivery Control Tower: the customer deliveries still open across the branches (late ones first), and how the days
   went. For the CFO and the administrator. It shows the orders the ERP already stores from LazyWait, read once an hour by the shared
   sync (src/tower.js). The Trucks tab shows our own cars from the warehouse and the factory to the branches (the orders module). */

const CT_WHO = { OWN: 'Our driver', LOCATE: 'Locate driver' };
const CT_FROM = { CALL: 'Call centre', APP: 'Our app', TILL: 'Till', LOCATE: 'Locate app' };
const CT_STAGE = { RECEIVED: ['Confirmed', 'b-ACCEPTED'], READY: ['Ready', 'b-ASSIGNED'], ON_WAY: ['On the way', 'b-DISPATCHED'] };
const CT_DID = { BRANCH: 'Called the branch', DRIVER: 'Called the driver', CUSTOMER: 'Called the customer', LOCATE: 'Contacted Locate', OTHER: 'Other' };
const ctMin = (m) => (m == null ? '<span class="muted">—</span>' : `<span class="nowrap"><span data-noi18n>${Math.round(m)}</span> <span>min</span></span>`);
const ctBadge = (l) => (l === 'late' ? '<span class="badge b-REJECTED">Late</span>' : l === 'watch' ? '<span class="badge b-REORDER">Watch</span>' : l === 'ok' ? '<span class="badge b-DONE">On time</span>' : '<span class="badge">Not timed</span>');
const ctTile = (v, l, hot = '') => `<div class="card tile ${hot ? 'hot' : ''}"><div class="v">${v}</div><div class="l">${l}</div></div>`;

async function DeliveryTower(main, _p, q) {
  const tab = ['results', 'trucks'].includes(q.tab) ? q.tab : 'live';
  const tabs = `<div class="seg no-print">${[['live', 'Now'], ['trucks', 'Trucks'], ['results', 'Results']].map(([k, l]) => `<a class="${tab === k ? 'on' : ''}" href="#/tower?${qs({ tab: k, branch: q.branch || '' })}">${l}</a>`).join('')}</div>`;
  return tab === 'results' ? ctResults(main, q, tabs) : tab === 'trucks' ? ctTrucks(main, tabs) : ctLive(main, q, tabs);
}

// ───────────────────────── now ─────────────────────────
async function ctLive(main, q, tabs) {
  const r = await GET('/api/tower'), s = r.settings, t = r.total;
  const mine = q.branch ? r.orders.filter((o) => o.lw_branch === q.branch) : r.orders;
  const late = mine.filter((o) => o.level === 'late' || o.level === 'watch'), rest = mine.filter((o) => !late.includes(o));
  const table = (list) => `<div class="tbl-wrap"><table class="t"><thead><tr><th>Status</th><th class="num">Open for at least</th><th>Order</th><th>Branch</th><th>Carried by</th><th>Step</th><th class="num">Amount (SAR)</th><th>What was done</th></tr></thead><tbody>
    ${list.map((o) => `<tr><td>${ctBadge(o.level)}</td><td class="num"><b>${ctMin(o.minutes)}</b><div class="muted" data-noi18n>${dtClock(o.created_at)}</div></td><td><span data-noi18n>${esc(o.order_number || '—')}</span><div class="muted">${CT_FROM[o.channel]}</div></td>
      <td>${dtBranch(r.names, o.lw_branch)}</td><td>${CT_WHO[o.fleet]}${o.driver ? `<div>${dtName(o.driver)}</div>` : ''}</td><td><span class="badge ${CT_STAGE[o.stage][1]}">${CT_STAGE[o.stage][0]}</span></td>
      <td class="num">${amt(o.total_h)}${o.fleet === 'OWN' ? `<div class="muted">${o.paid ? 'Paid' : 'Not paid yet'}</div>` : ''}</td>
      <td>${o.handled ? `<div>${CT_DID[o.handled.action]}</div>${o.handled.note ? `<div data-noi18n dir="auto">${esc(o.handled.note)}</div>` : ''}<div class="muted" data-noi18n>${esc(o.handled.by_name)} · ${dtClock(o.handled.created_at)}</div>` : ''}
        ${o.level === 'late' || o.level === 'watch' ? `<button class="btn sm ${o.handled ? 'ghost' : ''} no-print" data-did="${esc(o.order_ref)}">${o.handled ? 'Add more' : 'Record what was done'}</button>` : ''}</td></tr>`).join('')}</tbody></table></div>`;
  const state = !r.connected ? '<div class="note warn"><span>LazyWait is not connected, so no orders arrive here. The administrator connects it in Settings.</span></div>'
    : !r.as_of ? `<div class="note warn"><span>${r.failed ? 'The last hourly reading of LazyWait did not work. It is tried again every hour.' : 'The first reading of today’s orders is on its way. This page fills by itself within the hour.'}</span></div>`
    : r.stale ? `<div class="note bad"><span>These figures are old: LazyWait was last read at</span> <span data-noi18n>${dtClock(r.as_of)}</span>. <span>Orders finished since then still show as open.</span></div>`
    : `<div class="note"><span>The orders were last read from LazyWait at</span> <span data-noi18n>${dtClock(r.as_of)}</span>. <span>They are read once an hour, so this page shows how things stood then.</span></div>`;
  main.innerHTML = head('Delivery Control Tower', 'Every customer delivery still open, late ones first', '<button class="btn" id="ct-set">Time limits</button>') + tabs + `<div class="stack">
    ${state}
    <div class="tiles">${ctTile(dtN(t.open), 'Deliveries still open')}${ctTile(dtN(t.late), 'Late', t.late)}${ctTile(dtN(t.unhandled), 'Late, nothing done yet', t.unhandled)}${ctTile(dtN(t.watch), 'To watch')}
      <div class="card tile money-t"><div class="v">${sar(t.unsettled_h)}</div><div class="l">Not collected yet, our drivers (SAR)</div></div>${ctTile(`${dtN(t.done)} <small>/</small> ${dtN(t.today)}`, 'Finished of today’s deliveries')}</div>
    <div class="card"><div class="card-h"><h2>Needs attention</h2>${q.branch ? `<div class="row">${dtBranch(r.names, q.branch)} <a class="btn sm" href="#/tower">All branches</a></div>` : ''}</div>
      ${late.length ? table(late) : '<div class="empty">No late deliveries.</div>'}</div>
    <div class="card"><div class="card-h"><h2>Branches</h2></div>${r.branches.length ? `<div class="tbl-wrap"><table class="t"><thead><tr><th>Branch</th><th class="num">Late</th><th class="num">To watch</th><th class="num">Open</th><th class="num">Oldest</th><th class="num">With our drivers</th><th class="num">Not collected yet (SAR)</th><th class="num">Finished today</th><th class="num">Last read</th></tr></thead><tbody>
      ${r.branches.map((b) => `<tr class="click ${b.late ? 'warnrow' : ''}" data-href="#/tower?${qs({ branch: b.lw_branch })}"><td><b>${dtBranch(r.names, b.lw_branch)}</b></td><td class="num">${b.late ? `<b class="neg" data-noi18n>${b.late}</b>` : dtN(0)}</td><td class="num">${dtN(b.watch)}</td><td class="num">${dtN(b.open)}</td><td class="num">${ctMin(b.oldest)}</td>
        <td class="num">${dtN(b.own_open)}</td><td class="num">${amtOrBlank(b.unsettled_h)}</td><td class="num"><span data-noi18n>${b.done} / ${b.today}</span></td><td class="num ${b.behind ? 'bad' : ''}" data-noi18n>${dtClock(b.read_at)}</td></tr>`).join('')}</tbody></table></div>` : '<div class="empty">No deliveries yet today.</div>'}</div>
    ${rest.length ? `<details class="card"><summary class="card-h"><h2>Other open deliveries</h2> <span data-noi18n>${rest.length}</span></summary>${table(rest)}</details>` : ''}
    <div class="card card-b muted"><div><b>How to read this</b></div>
      <div>The minutes run from the order to the last reading. A late delivery was still open then; it may have been delivered since.</div>
      <div>Our drivers: LazyWait records no delivery time, so a delivery counts as finished when it is paid in LazyWait. A driver who returns late makes the delivery look late.</div>
      <div>Orders paid in our app: LazyWait shows nothing after the payment, so they are not timed. They leave this page after 90 minutes.</div>
      <div>Locate: finished when LazyWait shows the order as delivered.</div>
      <div><span>Late after:</span> <span>Our driver</span> ${ctMin(s.own_late)} · <span>Locate driver</span> ${ctMin(s.locate_late)}</div></div></div>`;
  $('#ct-set', main).onclick = () => ctSettings(s);
  for (const b of main.querySelectorAll('[data-did]')) b.onclick = () => ctDid(r.orders.find((o) => o.order_ref === b.dataset.did));
  for (const tr of main.querySelectorAll('tr[data-href]')) tr.onclick = () => { location.hash = tr.dataset.href; };
}
async function ctDid(o) {
  const v = await formModal({ title: 'What was done about this order', fields: [
    { name: 'action', label: 'What was done', required: true, options: Object.entries(CT_DID).filter(([k]) => (o.fleet === 'LOCATE' ? k !== 'DRIVER' : k !== 'LOCATE')) },
    { name: 'note', label: 'Note', type: 'textarea', full: true }], save: (x) => api('POST', `/api/tower/orders/${encodeURIComponent(o.order_ref)}/notes`, x) });
  if (v) { toast('Saved'); router(); }
}
async function ctSettings(s) {
  const f = (name, label) => ({ name, label, type: 'number', value: s[name], required: true, attrs: 'min="5" max="480" step="1"' });
  const v = await formModal({ title: 'Time limits', note: '<p>Minutes since the order was made.</p>',
    fields: [f('own_watch', 'Our driver: watch after (minutes)'), f('own_late', 'Our driver: late after (minutes)'), f('locate_watch', 'Locate: watch after (minutes)'), f('locate_late', 'Locate: late after (minutes)'),
      f('truck_watch', 'Truck: watch after (minutes on the road)'), f('truck_late', 'Truck: late after (minutes on the road)')],
    save: (x) => api('PUT', '/api/tower/settings', x) });
  if (v) { toast('Saved'); router(); }
}

// ───────────────────────── trucks: warehouse and factory deliveries to the branches ─────────────────────────
const CT_TRUCK = { NO_CAR: ['No car yet', 'b-REJECTED'], TO_LOAD: ['To load', 'b-ACCEPTED'], ON_THE_WAY: ['On the way', 'b-DISPATCHED'], DELIVERED: ['Delivered', 'b-DONE'], RECEIVED: ['Received', 'b-DONE'] };
async function ctTrucks(main, tabs) {
  const r = await GET('/api/tower/trucks'), s = r.settings, t = r.total;
  const stage = (o) => `<span class="badge ${CT_TRUCK[o.stage][1]}">${CT_TRUCK[o.stage][0]}</span>`;
  const cars = (o) => (o.cars.length ? o.cars.map((c) => `<span data-noi18n>${esc(c)}</span>`).join(' · ') : '<span class="muted">—</span>');
  const parts = (o) => o.parts.map((p) => `<span class="badge ${p.delivered_at ? 'b-DONE' : p.loaded_at ? 'b-DISPATCHED' : ''}">${esc(p.section)}</span>`).join(' ');
  const when = (o) => (o.since ? `<b>${ctMin(o.minutes)}</b><div class="muted" data-noi18n>${hhmm(o.since)}</div>` : o.old ? `<span class="muted">${fmtDate(o.order_date)}</span>` : '<span class="muted">—</span>');
  const row = (o) => `<tr class="click ${o.level === 'late' ? 'flag' : ''}" data-href="#/orders/${o.order_id}"><td>${o.level ? ctBadge(o.level) : '<span class="badge">Not loaded</span>'}${o.old ? '<div class="muted">From an earlier day</div>' : ''}</td><td class="num">${when(o)}</td>
    <td><b>${esc(o.branch_name)}</b><div class="muted">${srcTag(o.source_code, o.source_name)} <span data-noi18n>#${o.order_id}</span></div></td><td>${cars(o)}</td><td>${stage(o)}</td><td>${parts(o)}</td><td class="num" data-noi18n>${o.items}</td></tr>`;
  main.innerHTML = head('Delivery Control Tower', 'Our trucks from the warehouse and the factory to the branches, today', `<button class="btn" id="ct-ref">Refresh</button><button class="btn" id="ct-set">Time limits</button>`) + tabs + `<div class="stack">
    <div class="tiles">${ctTile(dtN(t.open), 'Stops still to deliver', t.open ? 'y' : '')}${ctTile(dtN(t.on_road), 'On the road now')}${ctTile(dtN(t.late), 'Late', t.late ? 'y' : '')}${ctTile(dtN(t.to_load), 'Not loaded yet')}${ctTile(dtN(t.done), 'Delivered today')}</div>
    <div class="card"><div class="card-h"><h2>Stops still to deliver</h2></div>${t.open ? `<div class="tbl-wrap"><table class="t"><thead><tr><th>Status</th><th class="num">On the road</th><th>Branch</th><th>Car</th><th>Step</th><th>Sections</th><th class="num">Items</th></tr></thead>
      <tbody>${r.stops.map(row).join('')}</tbody></table></div>` : '<div class="empty">Nothing on the road. Every order of today was delivered, or none was accepted yet.</div>'}</div>
    <div class="card"><div class="card-h"><h2>Cars</h2></div><div class="tbl-wrap"><table class="t"><thead><tr><th>Car</th><th class="num">To load</th><th class="num">On the road</th><th class="num">Late</th><th class="num">Oldest</th><th class="num">Delivered today</th></tr></thead>
      <tbody>${r.cars.map((c) => `<tr class="${c.late ? 'flag' : ''}"><td>${c.driver_name ? `<b data-noi18n>${esc(c.driver_name)}</b>` : '<span class="muted">No car yet</span>'}</td><td class="num">${dtN(c.to_load)}</td><td class="num">${dtN(c.on_road)}</td><td class="num ${c.late ? 'bad' : ''}">${dtN(c.late)}</td><td class="num">${ctMin(c.oldest)}</td><td class="num">${dtN(c.done)}</td></tr>`).join('') || '<tr><td colspan="6" class="empty">No deliveries today</td></tr>'}</tbody></table></div></div>
    ${r.done.length ? `<details class="card"><summary class="card-h"><h2>Delivered today</h2><span class="muted" data-noi18n>${r.done.length}</span></summary><div class="tbl-wrap"><table class="t"><thead><tr><th>Branch</th><th>Car</th><th class="num">Loaded</th><th class="num">Took</th><th>Step</th></tr></thead>
      <tbody>${r.done.map((o) => `<tr class="click" data-href="#/orders/${o.order_id}"><td><b>${esc(o.branch_name)}</b> ${srcTag(o.source_code, o.source_name)}</td><td>${cars(o)}</td><td class="num" data-noi18n>${o.since ? hhmm(o.since) : '—'}</td><td class="num">${ctMin(o.minutes)}</td><td>${stage(o)}</td></tr>`).join('')}</tbody></table></div></details>` : ''}
    <div class="card card-b muted"><div><b>How to read this</b></div>
      <div>A stop is on the road from the moment its first section is loaded until the driver marks it delivered or the branch confirms receiving. The warehouse and the factory load the same stop separately.</div>
      <div><span>Late after:</span> <span data-noi18n>${s.truck_late}</span> <span>min on the road</span> · <span>Watch after:</span> <span data-noi18n>${s.truck_watch}</span> <span>min on the road</span></div>
      <div>These are starting values: change them under Time limits. An order from an earlier day that was not delivered is always late.</div>
      <div>The cars, loading and stop order are managed in Drivers &amp; Picking.</div></div></div>`;
  $('#ct-ref', main).onclick = () => router();
  $('#ct-set', main).onclick = () => ctSettings(s);
  main.addEventListener('click', (e) => { const tr = e.target.closest('tr[data-href]'); if (tr) location.hash = tr.dataset.href; });
}

// ───────────────────────── results ─────────────────────────
async function ctResults(main, q, tabs) {
  const r = await GET('/api/tower/results?' + qs({ from: q.from || '', to: q.to || '', branch: q.branch || '' })), t = r.total;
  const heads = '<th class="num">Deliveries</th><th class="num">Our drivers</th><th class="num">Locate</th><th class="num">From our app</th><th class="num">From the call centre</th><th class="num">Cancelled</th><th class="num">Never closed</th><th class="num">Never entered as paid (SAR)</th>';
  const cells = (g) => `<td class="num"><b>${dtN(g.orders)}</b></td><td class="num">${dtN(g.own)}</td><td class="num">${dtN(g.locate)}</td><td class="num">${dtN(g.app)}</td><td class="num">${dtN(g.call)}</td><td class="num">${dtN(g.cancelled)}</td><td class="num ${g.never_closed ? 'bad' : ''}">${dtN(g.never_closed)}</td><td class="num">${amtOrBlank(g.unpaid_h)}</td>`;
  main.innerHTML = head('Delivery Control Tower', 'Deliveries per branch and hour, and the ones never closed', dtPrintBtn) + tabs + `<div class="stack">${dtFilters({ ...q, from: r.from, to: r.to }, 'results', r.names, { range: true })}
    <div class="tiles">${ctTile(dtN(t.orders), 'Deliveries')}${ctTile(dtN(t.own), 'Our drivers')}${ctTile(dtN(t.locate), 'Locate')}${ctTile(dtN(t.never_closed), 'Never closed', t.never_closed)}<div class="card tile money-t"><div class="v">${sar(t.unpaid_h)}</div><div class="l">Never entered as paid (SAR)</div></div></div>
    ${t.orders || t.cancelled ? `<div class="card"><div class="card-h"><h2>Branches</h2></div><div class="tbl-wrap"><table class="t"><thead><tr><th>Branch</th>${heads}</tr></thead><tbody>
      ${r.branches.map((b) => `<tr><td><b>${dtBranch(r.names, b.lw_branch)}</b></td>${cells(b)}</tr>`).join('')}<tr class="total"><td><b>Total</b></td>${cells(t)}</tr></tbody></table></div></div>
    <div class="card"><div class="card-h"><h2>By hour of the order</h2></div><div class="tbl-wrap"><table class="t"><thead><tr><th>Hour</th>${heads}</tr></thead><tbody>
      ${r.hours.map((h) => `<tr><td data-noi18n>${String(h.hour).padStart(2, '0')}:00</td>${cells(h)}</tr>`).join('')}</tbody></table></div></div>` : '<div class="card"><div class="empty">No deliveries are stored for these days.</div></div>'}
    <div class="card card-b muted"><div>Days run from 04:00 to 04:00. Cancelled orders are not counted as deliveries.</div>
      <div>Never closed: still open in LazyWait 12 hours after the order. For our drivers that means the money was never entered; the amount is shown beside it.</div>
      <div>How long a delivery took is not shown: the orders are read once an hour, which is too far apart to time them.</div></div></div>`;
  const f = $('#dt-f', main);
  f.onsubmit = (e) => { e.preventDefault(); location.hash = `#/tower?${qs({ tab: 'results', ...Object.fromEntries(new FormData(f)) })}`; };
  $('[data-print]', main).onclick = () => window.print();
}
