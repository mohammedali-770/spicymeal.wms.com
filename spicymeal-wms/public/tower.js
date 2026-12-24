'use strict';
/* SpicyMeal ERP — Delivery Control Tower: the customer deliveries open now across the branches (late ones first), and how long
   deliveries took. For the CFO and the administrator. The server reads LazyWait every 5 minutes (src/tower.js); this page
   refreshes by itself. Customer deliveries only, not the warehouse trucks (those are in Drivers & Picking). */

const CT_WHO = { OWN: 'Our driver', LOCATE: 'Locate driver' };
const CT_FROM = { CALL: 'Call centre', APP: 'Our app', TILL: 'Till', LOCATE: 'Locate app' };
const CT_STAGE = { RECEIVED: ['Confirmed', 'b-ACCEPTED'], READY: ['Ready', 'b-ASSIGNED'], ON_WAY: ['On the way', 'b-DISPATCHED'] };
const CT_DID = { BRANCH: 'Called the branch', DRIVER: 'Called the driver', CUSTOMER: 'Called the customer', LOCATE: 'Contacted Locate', OTHER: 'Other' };
const ctMin = (m) => (m == null ? '<span class="muted">—</span>' : `<span class="nowrap"><span data-noi18n>${Math.round(m)}</span> <span>min</span></span>`);
const ctBadge = (l) => (l === 'late' ? '<span class="badge b-REJECTED">Late</span>' : l === 'watch' ? '<span class="badge b-REORDER">Watch</span>' : l === 'ok' ? '<span class="badge b-DONE">On time</span>' : '<span class="badge">Not timed</span>');
const ctTile = (v, l, hot = '') => `<div class="card tile ${hot ? 'hot' : ''}"><div class="v">${v}</div><div class="l">${l}</div></div>`;

async function DeliveryTower(main, _p, q) {
  const tab = q.tab === 'results' ? 'results' : 'live';
  const tabs = `<div class="seg no-print">${[['live', 'Now'], ['results', 'Results']].map(([k, l]) => `<a class="${tab === k ? 'on' : ''}" href="#/tower?${qs({ tab: k, branch: q.branch || '' })}">${l}</a>`).join('')}</div>`;
  return tab === 'results' ? ctResults(main, q, tabs) : ctLive(main, q, tabs);
}

// ───────────────────────── now ─────────────────────────
async function ctLive(main, q, tabs) {
  const r = await GET('/api/tower'), s = r.settings, t = r.total;
  const mine = q.branch ? r.orders.filter((o) => o.lw_branch === q.branch) : r.orders;
  const late = mine.filter((o) => o.level === 'late' || o.level === 'watch'), rest = mine.filter((o) => !late.includes(o));
  const table = (list) => `<div class="tbl-wrap"><table class="t"><thead><tr><th>Status</th><th class="num">Since the order</th><th>Order</th><th>Branch</th><th>Carried by</th><th>Step</th><th class="num">Amount (SAR)</th><th>What was done</th></tr></thead><tbody>
    ${list.map((o) => `<tr><td>${ctBadge(o.level)}</td><td class="num"><b>${ctMin(o.minutes)}</b><div class="muted" data-noi18n>${dtClock(o.created_at)}</div></td><td><span data-noi18n>${esc(o.order_number || '—')}</span><div class="muted">${CT_FROM[o.channel]}</div></td>
      <td>${dtBranch(r.names, o.lw_branch)}</td><td>${CT_WHO[o.fleet]}${o.driver ? `<div>${dtName(o.driver)}</div>` : ''}</td><td><span class="badge ${CT_STAGE[o.stage][1]}">${CT_STAGE[o.stage][0]}</span></td>
      <td class="num">${amt(o.total_h)}${o.fleet === 'OWN' ? `<div class="muted">${o.paid ? 'Paid' : 'Not paid yet'}</div>` : ''}</td>
      <td>${o.handled ? `<div>${CT_DID[o.handled.action]}</div>${o.handled.note ? `<div data-noi18n dir="auto">${esc(o.handled.note)}</div>` : ''}<div class="muted" data-noi18n>${esc(o.handled.by_name)} · ${dtClock(o.handled.created_at)}</div>` : ''}
        ${o.level === 'late' || o.level === 'watch' ? `<button class="btn sm ${o.handled ? 'ghost' : ''} no-print" data-did="${esc(o.order_ref)}">${o.handled ? 'Add more' : 'Record what was done'}</button>` : ''}</td></tr>`).join('')}</tbody></table></div>`;
  const state = !r.connected ? '<div class="note warn"><span>LazyWait is not connected, so no orders arrive here. The administrator connects it in Settings.</span></div>'
    : !r.as_of ? `<div class="note warn"><span>${r.error ? 'LazyWait could not be read. The next try is in a few minutes.' : 'The first reading of today’s orders is on its way. This page fills by itself in a few minutes.'}</span></div>`
    : r.stale ? `<div class="note bad"><span>These figures are old: LazyWait was last read at</span> <span data-noi18n>${dtClock(r.as_of)}</span>. <span>Orders finished since then still show as open.</span></div>`
    : `<div class="note"><span>LazyWait was last read at</span> <span data-noi18n>${dtClock(r.as_of)}</span>. <span>It is read every 5 minutes and this page refreshes by itself.</span></div>`;
  main.innerHTML = head('Delivery Control Tower', 'Every customer delivery still open, late ones first', '<button class="btn" id="ct-set">Time limits</button>') + tabs + `<div class="stack">
    ${state}
    <div class="tiles">${ctTile(dtN(t.open), 'Deliveries open now')}${ctTile(dtN(t.late), 'Late', t.late)}${ctTile(dtN(t.unhandled), 'Late, nothing done yet', t.unhandled)}${ctTile(dtN(t.watch), 'To watch')}
      <div class="card tile money-t"><div class="v">${sar(t.unsettled_h)}</div><div class="l">Not collected yet, our drivers (SAR)</div></div>${ctTile(`${dtN(t.done)} <small>/</small> ${dtN(t.today)}`, 'Finished of today’s deliveries')}</div>
    <div class="card"><div class="card-h"><h2>Needs attention</h2>${q.branch ? `<div class="row">${dtBranch(r.names, q.branch)} <a class="btn sm" href="#/tower">All branches</a></div>` : ''}</div>
      ${late.length ? table(late) : '<div class="empty">No late deliveries.</div>'}</div>
    <div class="card"><div class="card-h"><h2>Branches</h2></div>${r.branches.length ? `<div class="tbl-wrap"><table class="t"><thead><tr><th>Branch</th><th class="num">Late</th><th class="num">To watch</th><th class="num">Open</th><th class="num">Oldest</th><th class="num">With our drivers</th><th class="num">Drivers in LazyWait</th><th class="num">Not collected yet (SAR)</th><th class="num">Finished today</th></tr></thead><tbody>
      ${r.branches.map((b) => `<tr class="click ${b.late ? 'warnrow' : ''}" data-href="#/tower?${qs({ branch: b.lw_branch })}"><td><b>${dtBranch(r.names, b.lw_branch)}</b></td><td class="num">${b.late ? `<b class="neg" data-noi18n>${b.late}</b>` : dtN(0)}</td><td class="num">${dtN(b.watch)}</td><td class="num">${dtN(b.open)}</td><td class="num">${ctMin(b.oldest)}</td>
        <td class="num">${dtN(b.own_open)}</td><td class="num">${dtN(b.drivers)}</td><td class="num">${amtOrBlank(b.unsettled_h)}</td><td class="num"><span data-noi18n>${b.done} / ${b.today}</span></td></tr>`).join('')}</tbody></table></div>` : '<div class="empty">No deliveries yet today.</div>'}</div>
    ${rest.length ? `<details class="card"><summary class="card-h"><h2>Other open deliveries</h2> <span data-noi18n>${rest.length}</span></summary>${table(rest)}</details>` : ''}
    <div class="card card-b muted"><div><b>How to read this</b></div>
      <div>Our drivers: LazyWait records no delivery time, so a delivery counts as finished when it is paid in LazyWait. A driver who returns late makes the delivery look late.</div>
      <div>Orders paid in our app before the delivery: LazyWait shows nothing after that, so they are not timed. They leave this page after 90 minutes.</div>
      <div>Locate: finished when LazyWait shows the order as delivered.</div>
      <div><span>Late after:</span> <span>Our driver</span> ${ctMin(s.own_late)} · <span>Locate driver</span> ${ctMin(s.locate_late)}</div>
      ${r.fleet ? `<div><span>Drivers registered in LazyWait’s driver app:</span> ${dtN(r.fleet.drivers)} · <span>Deliveries given to a driver there today:</span> ${dtN(r.fleet.assigned)}</div>` : ''}</div></div>`;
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
  const f = (name, label) => ({ name, label, type: 'number', value: s[name], required: true, attrs: 'min="5" max="240" step="1"' });
  const v = await formModal({ title: 'Time limits', note: '<p>Minutes since the order was made. The results use the same limits.</p>',
    fields: [f('own_watch', 'Our driver: watch after (minutes)'), f('own_late', 'Our driver: late after (minutes)'), f('locate_watch', 'Locate: watch after (minutes)'), f('locate_late', 'Locate: late after (minutes)')],
    save: (x) => api('PUT', '/api/tower/settings', x) });
  if (v) { toast('Saved'); router(); }
}

// ───────────────────────── results ─────────────────────────
async function ctResults(main, q, tabs) {
  const r = await GET('/api/tower/results?' + qs({ from: q.from || '', to: q.to || '', branch: q.branch || '' }));
  const heads = '<th class="num">Deliveries</th><th class="num">Our drivers: on time</th><th class="num">Usual time</th><th class="num">Slowest 10%</th><th class="num">Locate: on time</th><th class="num">Usual time</th><th class="num">Slowest 10%</th><th class="num">Never closed</th><th class="num">Cancelled</th>';
  const side = (x) => `<td class="num">${dtPct(x.on_time)}${x.timed ? `<div class="muted"><span data-noi18n>${x.timed}</span> <span>timed</span></div>` : ''}</td><td class="num">${ctMin(x.median)}</td><td class="num">${ctMin(x.slow)}</td>`;
  const cells = (g) => `<td class="num">${dtN(g.orders)}</td>${side(g.own)}${side(g.locate)}<td class="num">${dtN(g.never_closed)}</td><td class="num">${dtN(g.cancelled)}</td>`;
  const t = r.total;
  main.innerHTML = head('Delivery Control Tower', 'How long deliveries took', dtPrintBtn) + tabs + `<div class="stack">${dtFilters({ ...q, from: r.from, to: r.to }, 'results', r.names, { range: true })}
    <div class="tiles">${ctTile(dtN(t.orders), 'Deliveries')}${ctTile(dtPct(t.own.on_time), 'Our drivers: on time')}${ctTile(ctMin(t.own.median), 'Our drivers: usual time')}${ctTile(dtPct(t.locate.on_time), 'Locate: on time')}${ctTile(ctMin(t.locate.median), 'Locate: usual time')}</div>
    ${t.orders ? `<div class="card"><div class="card-h"><h2>Branches</h2></div><div class="tbl-wrap"><table class="t"><thead><tr><th>Branch</th>${heads}</tr></thead><tbody>
      ${r.branches.map((b) => `<tr><td><b>${dtBranch(r.names, b.lw_branch)}</b></td>${cells(b)}</tr>`).join('')}<tr class="total"><td><b>Total</b></td>${cells(t)}</tr></tbody></table></div></div>
    <div class="card"><div class="card-h"><h2>By hour of the order</h2></div><div class="tbl-wrap"><table class="t"><thead><tr><th>Hour</th>${heads}</tr></thead><tbody>
      ${r.hours.map((h) => `<tr><td data-noi18n>${String(h.hour).padStart(2, '0')}:00</td>${cells(h)}</tr>`).join('')}</tbody></table></div></div>` : '<div class="card"><div class="empty">No deliveries were followed on these days.</div></div>'}
    <div class="card card-b muted"><div>Days run from 04:00 to 04:00. Times are right to about 5 minutes and start on the day this page was switched on.</div>
      <div>Our drivers’ time ends when the order is paid in LazyWait, so it includes the drive back. Orders paid in our app are counted but not timed.</div>
      <div>Usual time: half of the deliveries took this long or less. Never closed: still open 12 hours after the order.</div></div></div>`;
  const f = $('#dt-f', main);
  f.onsubmit = (e) => { e.preventDefault(); location.hash = `#/tower?${qs({ tab: 'results', ...Object.fromEntries(new FormData(f)) })}`; };
  $('[data-print]', main).onclick = () => window.print();
}
