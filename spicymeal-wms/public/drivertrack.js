'use strict';
/* SpicyMeal ERP — Delivery drivers (LazyWait): orders per branch and per exact driver name, hour by hour, and the daily and
   date-range reports. For the CFO and the administrator. "Driver" here is a restaurant delivery driver named in LazyWait,
   not a warehouse truck driver. Driver names are shown exactly as typed in LazyWait (data-noi18n), never merged or corrected.
   Every number comes from the server's snapshots; a missing hour or branch is shown as missing, never as zero. */

const DT_TABS = [['day', 'Daily overview'], ['hourly', 'Hourly tracking'], ['drivers', 'Driver performance'], ['range', 'Branches and months'], ['pay', 'Driver pay'],
  ['quality', 'Data quality'], ['monitor', 'Collection'], ['import', 'Bring in a file']];
const DT_CH = [['DRV', 'Own drivers (named)'], ['LWA', 'LazyWait app'], ['LOC', 'Locate app'], ['UNK', 'Delivery, source unknown'], ['OTH', 'Other']];
const DT_STATE = { live: 'On time', late: 'Late', recovered: 'Recovered', manual: 'Manual', missing: 'Missing' };
const DT_FLAG = { staff_generic_delivery: 'Delivery without a driver name', app_check_missing: 'App order whose detail could not be read', unidentified_type: 'Order type is not a name',
  conflict: 'Conflicting signs (app and driver)', phone_like_type: 'Order type looks like a phone number (hidden)', deliverect_other_channel: 'Deliverect, not Locate', deliverect_no_channel: 'Deliverect without a channel' };
const dtN = (v) => (v == null ? '<span class="muted">—</span>' : `<span data-noi18n>${Number(v).toLocaleString('en-US')}</span>`);
const dtPct = (v) => (v == null ? '<span class="muted">—</span>' : `<span data-noi18n>${(v * 100).toFixed(1)}%</span>`);
const dtSigned = (v) => (v == null ? '<span class="muted">—</span>' : `<span data-noi18n class="${v < 0 ? 'neg' : ''}">${v > 0 ? '+' : ''}${v}</span>`);
const dtName = (s) => `<span data-noi18n dir="auto" style="white-space:pre">${esc(s)}</span>`;   // exact name: inner double spaces kept
const dtBranch = (names, id) => { const b = names?.[id]; return `<span data-noi18n>${esc((LANG === 'ar' && b?.name_ar) || b?.name_en || id)}</span>`; };
// LazyWait times are kept in UTC; people read Riyadh time (UTC+3 all year)
const dtClock = (iso) => (iso ? new Date(Date.parse(iso) + 3 * 3600e3).toISOString().slice(11, 16) : '—');
const dtStateBadge = (s) => `<span class="badge ${s === 'missing' ? 'b-REJECTED' : s === 'live' ? 'b-DONE' : ''}">${DT_STATE[s] || esc(s)}</span>`;

function dtFilters(q, tab, names, { range = false, driver = false, slot = false, branch = true } = {}) {
  const branches = Object.entries(names || {}).filter(([, b]) => !b.ignored).sort((a, b) => String(a[1].name_en).localeCompare(String(b[1].name_en)));
  return `<form class="card card-b no-print filters" id="dt-f"><div class="form-grid">
    ${range ? `<label class="f">From<input class="input" type="date" name="from" value="${esc(q.from || '')}"></label><label class="f">To<input class="input" type="date" name="to" value="${esc(q.to || '')}"></label>`
      : `<label class="f">Date<input class="input" type="date" name="date" value="${esc(q.date || '')}"></label>`}
    ${branch ? `<label class="f">Branch<select class="input" name="branch"><option value="">All branches</option>${branches.map(([id, b]) => opt(id, (LANG === 'ar' && b.name_ar) || b.name_en || id, q.branch)).join('')}</select></label>` : ''}
    ${driver ? `<label class="f">Driver (exact name)<input class="input" name="driver" dir="auto" value="${esc(q.driver || '')}"></label>` : ''}
    ${slot ? `<label class="f">Hour<select class="input" name="slot"><option value="">Latest</option>${['13:00', '14:00', '15:00', '16:00', '17:00', '18:00', '19:00', '20:00', '21:00', '22:00', '23:00', '00:00', '01:00'].map((s) => opt(s, s, q.slot)).join('')}</select></label>` : ''}
  </div><div class="row"><div class="grow"></div><button class="btn primary">Show</button></div></form>`;
}
function dtWire(main, tab) {
  const f = $('#dt-f', main);
  if (f) f.onsubmit = (e) => { e.preventDefault(); location.hash = `#/delivery-drivers?${qs({ tab, ...Object.fromEntries(new FormData(f)) })}`; };
  const p = $('[data-print]', main);
  if (p) p.onclick = () => window.print();
}
// a day n days before today (Riyadh), as YYYY-MM-DD
const dtDaysBack = (n) => { const t = state.me?.today || new Date().toISOString().slice(0, 10); return new Date(Date.parse(`${t}T00:00:00Z`) - n * 864e5).toISOString().slice(0, 10); };
const dtPrintBtn = '<button class="btn" data-print>Print / PDF</button>';
const dtMatrix = (m) => `<table class="t"><thead><tr><th></th><th class="num">Paid</th><th class="num">Open</th><th class="num">Void</th><th class="num">Refund</th></tr></thead><tbody>
  ${[...DT_CH, ['PCK', 'Pickup / in store']].map(([c, l]) => `<tr><td>${l}</td>${['P', 'O', 'V', 'R'].map((s) => `<td class="num">${dtN(m?.[c]?.[s] || 0)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;

async function DeliveryDrivers(main, _p, q) {
  const tab = DT_TABS.some(([k]) => k === q.tab) ? q.tab : 'day';
  const tabs = `<div class="seg no-print">${DT_TABS.map(([k, l]) => `<a class="${tab === k ? 'on' : ''}" href="#/delivery-drivers?${qs({ tab: k, date: q.date || '', from: q.from || '', to: q.to || '', branch: q.branch || '' })}">${l}</a>`).join('')}</div>`;
  const top = (sub) => head('Delivery Drivers (LazyWait)', sub, ['day', 'hourly', 'drivers', 'range'].includes(tab) ? dtPrintBtn : '') + tabs;
  if (tab === 'pay') return dtPay(main, q, head('Delivery Drivers (LazyWait)', 'What our own drivers earn for each delivery, month by month. Nothing is paid before the CFO approves.', exportBtns()) + tabs);
  if (tab === 'import') return dtImport(main, top('Bring in LazyWait orders from a file (history rebuild). Customer and staff details in the file are dropped before anything is saved.'));
  if (tab === 'monitor') return dtMonitor(main, q, top('Each collection from LazyWait: when it ran, how late, which branches answered'));
  if (tab === 'quality') return dtQuality(main, q, top('Flags, similar driver names to look at, and checks against LazyWait’s own totals'));
  if (tab === 'range' || tab === 'drivers') return dtRange(main, q, tab, top(tab === 'drivers' ? 'Each driver by exact name, per branch, for the days you choose' : 'Each branch for the days you choose: monthly or any range'));
  return dtDay(main, q, tab, top(tab === 'hourly' ? 'The 13 collections of the day (13:00 to 01:00): cumulative and new in each hour' : 'One day, 00:00 to 24:00 Riyadh time. Daily figure = the day’s latest snapshot.'));
}

// ───────────────────────── one day: overview and hourly ─────────────────────────
async function dtDay(main, q, tab, top) {
  const d = await GET('/api/drivers/day?' + qs({ date: q.date || '', branch: q.branch || '' }));
  q = { ...q, date: d.op_date };
  const label = q.branch ? dtBranch(d.names, q.branch) : '<span>All branches</span>';
  const printHead = `<div class="print-only">${docHead({}, tab === 'hourly' ? 'Delivery drivers: hourly report' : q.branch ? 'Delivery drivers: daily branch report' : 'Delivery drivers: daily company report',
    `<div data-noi18n>${fmtDate(d.op_date)}</div><div>${label}</div>`)}</div>`;
  if (!d.total) {
    main.innerHTML = top + `<div class="stack">${dtFilters(q, tab, d.names)}<div class="empty">No snapshot for this day yet. It shows as missing, not as zero.</div></div>`;
    return dtWire(main, tab);
  }
  const t = d.total;
  const asOf = `<div class="note ${d.complete ? '' : 'warn'}"><span>${d.complete ? 'Day complete (final 01:00 snapshot).' : 'Day not complete yet.'}</span>
    <span>Figures as of</span> <span data-noi18n>${esc(d.as_of.slot)}</span> · ${dtStateBadge(d.as_of.kind)}${d.as_of.status === 'partial' ? ` · <span class="badge b-REJECTED">Some branches missing</span>` : ''}
    ${d.branches_failed?.length ? `<div><span>Branches that did not answer (left out, not zero):</span> ${d.branches_failed.map((b) => dtBranch(d.names, b)).join(', ')}</div>` : ''}</div>`;
  const tiles = `<div class="tiles">
    <div class="card tile"><div class="v">${dtN(t.assigned)}</div><div class="l">Driver-assigned orders (paid + open)</div></div>
    <div class="card tile"><div class="v">${dtN(t.paid)}</div><div class="l">Paid driver orders (not “delivered”)</div></div>
    <div class="card tile"><div class="v">${dtN(t.delivery_total)}</div><div class="l">Delivery total (all channels)</div></div>
    <div class="card tile"><div class="v">${dtN(t.pickups)}</div><div class="l">Pickups and in store</div></div>
    <div class="card tile ${t.coverage != null && t.coverage < 0.5 ? 'hot' : ''}"><div class="v">${dtPct(t.coverage)}</div><div class="l">Driver-name coverage</div></div></div>`;
  let body;
  if (tab === 'hourly') {
    body = `<div class="card"><div class="card-h"><h2>Hour by hour</h2></div><div class="tbl-wrap"><table class="t"><thead><tr><th>Hour</th><th>State</th><th class="num">Driver-assigned</th><th class="num">New this hour</th><th class="num">Paid</th><th class="num">Delivery total</th><th class="num">New deliveries</th><th class="num">LazyWait dispatch</th><th>Retrieved</th></tr></thead><tbody>
      ${d.slots.map((s) => (s.state === 'missing' ? `<tr class="warnrow"><td data-noi18n>${s.slot}</td><td>${dtStateBadge('missing')}</td><td colspan="7" class="muted">Missing: no collection for this hour.</td></tr>`
        : `<tr><td data-noi18n>${s.slot}</td><td>${dtStateBadge(s.state)}${s.status === 'partial' ? ' <span class="badge b-REJECTED">Partial</span>' : ''}</td><td class="num"><b>${dtN(s.total.assigned)}</b></td>
          <td class="num">${s.new ? dtSigned(s.new.assigned) : '<span class="muted">—</span>'}</td><td class="num">${dtN(s.total.paid)}</td><td class="num">${dtN(s.total.delivery_total)}</td>
          <td class="num">${s.new ? dtSigned(s.new.delivery_total) : '<span class="muted">—</span>'}</td><td class="num">${dtN(s.dispatched)}</td><td class="nowrap" data-noi18n>${dtClock(s.retrieved_at)}</td></tr>`)).join('')}</tbody></table></div>
      <div class="card-b muted"><span>Each hour is cumulative for the day. “New this hour” compares with the hour before over the same branches; a negative number is real (a void or a driver changed).</span>
      <span>“Recovered” hours were rebuilt later from the orders’ creation times. LazyWait dispatch is read at the hour itself and cannot be rebuilt for past hours.</span></div></div>`;
  } else {
    const dispRows = d.dispatch?.drivers || [];
    body = `<div class="card"><div class="card-h"><h2>Branches</h2></div><div class="tbl-wrap"><table class="t"><thead><tr><th>Branch</th><th class="num">Driver-assigned</th><th class="num">Paid</th><th class="num">Open</th><th class="num">Void</th><th class="num">Refund</th><th class="num">Delivery total</th>${DT_CH.slice(1).map(([, l]) => `<th class="num">${l}</th>`).join('')}<th class="num">Pickups</th><th class="num">Coverage</th><th class="num">LazyWait dispatch</th></tr></thead><tbody>
        ${d.branches.map((b) => `<tr class="click" data-href="#/delivery-drivers?${qs({ tab: 'day', date: d.op_date, branch: b.lw_branch })}"><td>${dtBranch(d.names, b.lw_branch)}</td><td class="num"><b>${dtN(b.assigned)}</b></td><td class="num">${dtN(b.paid)}</td><td class="num">${dtN(b.open)}</td><td class="num">${dtN(b.void)}</td><td class="num">${dtN(b.refund)}</td><td class="num">${dtN(b.delivery_total)}</td>
          ${DT_CH.slice(1).map(([c]) => `<td class="num">${dtN(b.channels[c])}</td>`).join('')}<td class="num">${dtN(b.pickups)}</td><td class="num">${dtPct(b.coverage)}</td><td class="num">${b.dispatch ? dtN(b.dispatch.deliveries - b.dispatch.canceled) : '<span class="muted">—</span>'}</td></tr>`).join('')}
        <tr class="total"><td><b>Total</b></td><td class="num"><b>${dtN(t.assigned)}</b></td><td class="num">${dtN(t.paid)}</td><td class="num">${dtN(t.open)}</td><td class="num">${dtN(t.void)}</td><td class="num">${dtN(t.refund)}</td><td class="num">${dtN(t.delivery_total)}</td>${DT_CH.slice(1).map(([c]) => `<td class="num">${dtN(t.channels[c])}</td>`).join('')}<td class="num">${dtN(t.pickups)}</td><td class="num">${dtPct(t.coverage)}</td><td></td></tr></tbody></table></div></div>
      <div class="card"><div class="card-h"><h2>Drivers by exact name</h2></div>${d.drivers.length ? `<div class="tbl-wrap"><table class="t"><thead><tr><th>Driver</th><th>Branch</th><th class="num">Assigned</th><th class="num">Paid</th><th class="num">Open</th><th class="num">Void</th><th class="num">Refund</th></tr></thead><tbody>
        ${d.drivers.map((x) => `<tr><td>${dtName(x.driver)}</td><td>${dtBranch(d.names, x.lw_branch)}</td><td class="num"><b>${dtN(x.assigned)}</b></td><td class="num">${dtN(x.P)}</td><td class="num">${dtN(x.O)}</td><td class="num">${dtN(x.V)}</td><td class="num">${dtN(x.R)}</td></tr>`).join('')}</tbody></table></div>` : '<div class="empty">No order carries a driver name on this day.</div>'}</div>
      ${d.dispatch ? `<div class="card"><div class="card-h"><h2>Dispatched in LazyWait</h2><span class="muted"><span>as of</span> <span data-noi18n>${esc(d.dispatch.as_of.slot)}</span></span></div>${dispRows.length ? `<div class="tbl-wrap"><table class="t"><thead><tr><th>Driver</th><th>Branch</th><th class="num">Deliveries</th><th class="num">Delivered</th><th class="num">Canceled</th></tr></thead><tbody>
        ${dispRows.map((x) => `<tr><td>${dtName(x.driver_name || x.driver_id)}</td><td>${dtBranch(d.names, x.lw_branch)}</td><td class="num"><b>${dtN(x.deliveries)}</b></td><td class="num">${dtN(x.delivered)}</td><td class="num">${dtN(x.canceled)}</td></tr>`).join('')}</tbody></table></div>` : '<div class="empty">No delivery was dispatched through LazyWait on this day.</div>'}</div>` : ''}
      <div class="card"><div class="card-h"><h2>Orders by channel and status</h2></div><div class="tbl-wrap">${dtMatrix(t.matrix)}</div></div>
      <div class="muted"><span>LazyWait has no “delivered” status on orders, so paid orders are not called delivered. Driver-name coverage = named-driver orders ÷ (named-driver orders + deliveries with no driver name).</span></div>`;
  }
  main.innerHTML = top + `<div class="stack">${dtFilters(q, tab, d.names)}${printHead}${asOf}${tiles}${body}</div>`;
  dtWire(main, tab);
  main.addEventListener('click', (e) => { const r = e.target.closest('tr[data-href]'); if (r) location.hash = r.dataset.href; });
}

// ───────────────────────── a date range: branches, months, drivers ─────────────────────────
async function dtRange(main, q, tab, top) {
  const r = await GET('/api/drivers/range?' + qs({ from: q.from || '', to: q.to || '', branch: q.branch || '', driver: tab === 'drivers' ? q.driver || '' : '' }));
  q = { ...q, from: r.from, to: r.to };
  const label = q.branch ? dtBranch(r.names, q.branch) : '<span>All branches</span>';
  const printHead = `<div class="print-only">${docHead({}, tab === 'drivers' ? 'Delivery drivers: driver report' : 'Delivery drivers: branch report', `<div data-noi18n>${fmtDate(r.from)} – ${fmtDate(r.to)}</div><div>${label}</div>`)}</div>`;
  const days = `<div class="note ${r.incomplete_days || r.missing_days ? 'warn' : ''}"><span>Complete days</span>: ${dtN(r.complete_days)} · <span>Incomplete days</span>: ${dtN(r.incomplete_days)} · <span>Missing days</span>: ${dtN(r.missing_days)}.
    <span>Averages use complete days only; incomplete and missing days are never filled in.</span></div>`;
  const t = r.total;
  let body;
  if (tab === 'drivers') {
    body = `<div class="card"><div class="card-h"><h2>Drivers by exact name and branch</h2></div>${r.drivers.length ? `<div class="tbl-wrap"><table class="t"><thead><tr><th>Driver</th><th>Branch</th><th class="num">Assigned</th><th class="num">Paid</th><th class="num">Open</th><th class="num">Void</th><th class="num">Refund</th><th class="num">Days active</th><th>First order day</th><th>Last order day</th></tr></thead><tbody>
      ${r.drivers.map((x) => `<tr><td>${dtName(x.driver)}</td><td>${dtBranch(r.names, x.lw_branch)}</td><td class="num"><b>${dtN(x.assigned)}</b></td><td class="num">${dtN(x.P)}</td><td class="num">${dtN(x.O)}</td><td class="num">${dtN(x.V)}</td><td class="num">${dtN(x.R)}</td><td class="num">${dtN(x.days_active)}</td><td data-noi18n>${fmtDate(x.first_day)}</td><td data-noi18n>${fmtDate(x.last_day)}</td></tr>`).join('')}</tbody></table></div>` : '<div class="empty">No driver names in these days.</div>'}</div>
      ${r.drivers.length && r.drivers.length <= 60 ? `<div class="card"><div class="card-h"><h2>Per day</h2></div><div class="tbl-wrap"><table class="t"><thead><tr><th>Date</th>${r.drivers.map((x) => `<th class="num">${dtName(x.driver)}<div class="muted">${dtBranch(r.names, x.lw_branch)}</div></th>`).join('')}</tr></thead><tbody>
        ${r.days.map((dd) => `<tr class="${dd.state === 'complete' ? '' : 'warnrow'}"><td class="nowrap"><span data-noi18n>${fmtDate(dd.op_date)}</span>${dd.state === 'complete' ? '' : ` ${dtStateBadge(dd.state === 'missing' ? 'missing' : 'late').replace(DT_STATE.late, 'Incomplete')}`}</td>${r.drivers.map((x) => `<td class="num">${dd.state === 'missing' ? '<span class="muted">—</span>' : dtN(x.by_day[dd.op_date]?.assigned ?? 0)}</td>`).join('')}</tr>`).join('')}</tbody></table></div></div>` : ''}
      ${r.dispatch_drivers.length ? `<div class="card"><div class="card-h"><h2>Dispatched in LazyWait</h2></div><div class="tbl-wrap"><table class="t"><thead><tr><th>Driver</th><th>Branch</th><th class="num">Deliveries</th><th class="num">Delivered</th><th class="num">Canceled</th><th class="num">Days active</th><th>First order day</th><th>Last order day</th></tr></thead><tbody>
        ${r.dispatch_drivers.map((x) => `<tr><td>${dtName(x.driver_name || x.driver_id)}</td><td>${dtBranch(r.names, x.lw_branch)}</td><td class="num"><b>${dtN(x.deliveries)}</b></td><td class="num">${dtN(x.delivered)}</td><td class="num">${dtN(x.canceled)}</td><td class="num">${dtN(x.days_active)}</td><td data-noi18n>${fmtDate(x.first_day)}</td><td data-noi18n>${fmtDate(x.last_day)}</td></tr>`).join('')}</tbody></table></div></div>` : ''}`;
  } else {
    body = `<div class="tiles"><div class="card tile"><div class="v">${dtN(t.assigned)}</div><div class="l">Driver-assigned orders</div></div><div class="card tile"><div class="v">${dtN(t.paid)}</div><div class="l">Paid driver orders</div></div>
      <div class="card tile"><div class="v">${dtN(t.delivery_total)}</div><div class="l">Delivery total</div></div><div class="card tile"><div class="v">${r.average_per_complete_day ? dtN(Math.round(r.average_per_complete_day.assigned)) : '—'}</div><div class="l">Driver-assigned per complete day</div></div>
      <div class="card tile"><div class="v">${dtPct(t.coverage)}</div><div class="l">Driver-name coverage</div></div></div>
      <div class="card"><div class="card-h"><h2>Branches</h2></div><div class="tbl-wrap"><table class="t"><thead><tr><th>Branch</th><th class="num">Driver-assigned</th><th class="num">Paid</th><th class="num">Open</th><th class="num">Void</th><th class="num">Refund</th><th class="num">Delivery total</th>${DT_CH.slice(1).map(([, l]) => `<th class="num">${l}</th>`).join('')}<th class="num">Pickups</th><th class="num">Coverage</th><th class="num">Days</th></tr></thead><tbody>
        ${r.branches.map((b) => `<tr class="click" data-href="#/delivery-drivers?${qs({ tab: 'range', from: r.from, to: r.to, branch: b.lw_branch })}"><td>${dtBranch(r.names, b.lw_branch)}</td><td class="num"><b>${dtN(b.assigned)}</b></td><td class="num">${dtN(b.paid)}</td><td class="num">${dtN(b.open)}</td><td class="num">${dtN(b.void)}</td><td class="num">${dtN(b.refund)}</td><td class="num">${dtN(b.delivery_total)}</td>${DT_CH.slice(1).map(([c]) => `<td class="num">${dtN(b.channels[c])}</td>`).join('')}<td class="num">${dtN(b.pickups)}</td><td class="num">${dtPct(b.coverage)}</td><td class="num"><span data-noi18n>${b.complete_days}/${b.days}</span></td></tr>`).join('')}
        <tr class="total"><td><b>Company total</b></td><td class="num"><b>${dtN(t.assigned)}</b></td><td class="num">${dtN(t.paid)}</td><td class="num">${dtN(t.open)}</td><td class="num">${dtN(t.void)}</td><td class="num">${dtN(t.refund)}</td><td class="num">${dtN(t.delivery_total)}</td>${DT_CH.slice(1).map(([c]) => `<td class="num">${dtN(t.channels[c])}</td>`).join('')}<td class="num">${dtN(t.pickups)}</td><td class="num">${dtPct(t.coverage)}</td><td></td></tr></tbody></table></div></div>
      <div class="card"><div class="card-h"><h2>Per day</h2></div><div class="tbl-wrap"><table class="t"><thead><tr><th>Date</th><th>State</th><th class="num">Driver-assigned</th><th class="num">Paid</th><th class="num">Delivery total</th><th class="num">Pickups</th><th class="num">Coverage</th><th class="num">LazyWait dispatch</th></tr></thead><tbody>
        ${r.days.map((dd) => (dd.state === 'missing' ? `<tr class="warnrow"><td data-noi18n>${fmtDate(dd.op_date)}</td><td>${dtStateBadge('missing')}</td><td colspan="6" class="muted">No data for this day.</td></tr>`
          : `<tr class="click ${dd.state === 'complete' ? '' : 'warnrow'}" data-href="#/delivery-drivers?${qs({ tab: 'day', date: dd.op_date, branch: q.branch || '' })}"><td data-noi18n>${fmtDate(dd.op_date)}</td><td>${dd.state === 'complete' ? '<span class="badge b-DONE">Complete</span>' : `<span class="badge">Incomplete</span> <span class="muted" data-noi18n>${esc(dd.as_of)}</span>`}${dd.branches_failed?.length ? ' <span class="badge b-REJECTED">Branches missing</span>' : ''}</td>
            <td class="num"><b>${dtN(dd.total.assigned)}</b></td><td class="num">${dtN(dd.total.paid)}</td><td class="num">${dtN(dd.total.delivery_total)}</td><td class="num">${dtN(dd.total.pickups)}</td><td class="num">${dtPct(dd.total.coverage)}</td><td class="num">${dd.dispatch ? dtN(dd.dispatch.deliveries) : '<span class="muted">—</span>'}</td></tr>`)).join('')}</tbody></table></div></div>`;
  }
  main.innerHTML = top + `<div class="stack">${dtFilters(q, tab, r.names, { range: true, driver: tab === 'drivers' })}${printHead}${days}${body}</div>`;
  dtWire(main, tab);
  main.addEventListener('click', (e) => { const x = e.target.closest('tr[data-href]'); if (x) location.hash = x.dataset.href; });
}

// ───────────────────────── data quality ─────────────────────────
async function dtQuality(main, q, top) {
  const r = await GET('/api/drivers/quality?' + qs({ from: q.from || '', to: q.to || '' }));
  const names = (await GET('/api/drivers/day?' + qs({ date: r.to }))).names;
  main.innerHTML = top + `<div class="stack">${dtFilters({ ...q, from: r.from, to: r.to }, 'quality', names, { range: true, branch: false })}
    <div class="card"><div class="card-h"><h2>Similar driver names to look at</h2></div><div class="card-b muted">These are only suggestions for a person to check. They are never merged or counted together: each exact name stays its own driver.</div>
      ${r.similar_names.length ? `<div class="tbl-wrap"><table class="t"><thead><tr><th>Name</th><th>Name</th><th>Why</th></tr></thead><tbody>${r.similar_names.map((p) => `<tr><td>${dtName(p.a)}</td><td>${dtName(p.b)}</td><td>${{ same_letters: 'Only spaces or letter forms differ', one_letter: 'One letter differs', contained: 'One name is inside the other' }[p.reason]}</td></tr>`).join('')}</tbody></table></div>` : '<div class="empty">No similar names.</div>'}</div>
    <div class="card"><div class="card-h"><h2>Flags</h2></div>${r.flags.length ? `<div class="tbl-wrap"><table class="t"><thead><tr><th>Date</th><th>Branch</th><th>Flag</th><th class="num">Orders</th></tr></thead><tbody>${r.flags.map((f) => `<tr><td data-noi18n>${fmtDate(f.op_date)}</td><td>${dtBranch(names, f.lw_branch)}</td><td>${DT_FLAG[f.flag] || esc(f.flag)}</td><td class="num">${dtN(f.n)}</td></tr>`).join('')}</tbody></table></div>` : '<div class="empty">No flags.</div>'}</div>
    <div class="card"><div class="card-h"><h2>Check against LazyWait’s channel sales</h2></div>${r.reconciliation.length ? `<div class="tbl-wrap"><table class="t"><thead><tr><th>Date</th><th>Branch</th><th>Result</th><th>Differences (order type: ours / LazyWait, paid-void-refund)</th></tr></thead><tbody>
      ${r.reconciliation.map((x) => `<tr class="${x.ok ? '' : 'warnrow'}"><td data-noi18n>${fmtDate(x.op_date)}</td><td>${dtBranch(names, x.lw_branch)}</td><td>${x.ok ? '<span class="badge b-DONE">Same</span>' : '<span class="badge b-REJECTED">Differs</span>'}</td>
        <td>${x.detail.slice(0, 8).map((d) => `<div>${dtName(d.order_type)}: <span data-noi18n>${d.ours.P}-${d.ours.V}-${d.ours.R} / ${d.lazywait.P}-${d.lazywait.V}-${d.lazywait.R}</span></div>`).join('')}</td></tr>`).join('')}</tbody></table></div>` : '<div class="empty">No checks yet. They run with the 01:00 collection.</div>'}</div>
    ${r.legacy_vs_lazywait.length ? `<div class="card"><div class="card-h"><h2>Old tracker against LazyWait</h2></div><div class="card-b muted">Days where the old tracker’s final figures differ from the rebuild from LazyWait (usually an order paid, voided or refunded after the day closed).</div><div class="tbl-wrap"><table class="t"><thead><tr><th>Date</th><th>Branch</th><th>Differences (old tracker / LazyWait)</th></tr></thead><tbody>
      ${r.legacy_vs_lazywait.map((x) => `<tr><td data-noi18n>${fmtDate(x.op_date)}</td><td>${dtBranch(names, x.lw_branch)}</td><td>${x.differences.map((d) => `<span>${{ paid: 'Paid', open: 'Open', void: 'Void', refund: 'Refund', pickups: 'Pickups', delivery_total: 'Delivery total' }[d.what]}</span> <span data-noi18n>${d.legacy} / ${d.lazywait}</span>`).join(' · ')}</td></tr>`).join('')}</tbody></table></div></div>` : ''}
    <div class="card"><div class="card-h"><h2>Fulfilment states seen</h2></div><div class="card-b">${r.fulfillment_statuses.map((f) => `<span class="badge" data-noi18n>${esc(f.v ?? '—')} · ${f.n}</span>`).join(' ') || '<span class="muted">—</span>'}
      <div class="muted">Shown for information only; not used in any figure yet.</div></div></div></div>`;
  dtWire(main, 'quality');
}

// ───────────────────────── collection monitoring ─────────────────────────
async function dtMonitor(main, q, top) {
  const r = await GET('/api/drivers/monitor?' + qs({ from: q.from || '', to: q.to || '' }));
  const cell = (s) => `<td class="${s.kind === 'missing' ? 'warnrow' : ''}" title="${esc(s.slot)}">${s.kind === 'missing' ? '<span class="muted">—</span>' : `${dtStateBadge(s.kind)}${s.status === 'partial' ? ' <span class="badge b-REJECTED">Partial</span>' : ''}`}</td>`;
  main.innerHTML = top + `<div class="stack">
    <div class="note ${r.lazywait_connected ? '' : 'warn'}">${r.lazywait_connected ? '<span>LazyWait is connected: the collection runs every hour from 13:00 to 01:00.</span>'
      : '<span>LazyWait is not connected yet, so nothing is collected automatically. The administrator connects it in Settings.</span>'}</div>
    ${r.rebuild ? `<div class="note"><span>History rebuild</span> <span data-noi18n>${esc(r.rebuild.from)} – ${esc(r.rebuild.to)}</span>: ${r.rebuild.running ? '<span>running</span>' : '<span>finished</span>'} · <span data-noi18n>${r.rebuild.days.length}</span> <span>days</span>${r.rebuild.days.some((d) => d.outcome === 'failed') ? ` · <span class="neg"><span>Days that could not be read:</span> <span data-noi18n>${r.rebuild.days.filter((d) => d.outcome === 'failed').map((d) => fmtDate(d.op_date)).join(', ')}</span></span>` : ''}${r.rebuild.error ? ` · <span class="neg" data-noi18n>${esc(r.rebuild.error)}</span>` : ''}</div>` : ''}
    <div class="card"><div class="card-h"><h2>Hours collected</h2></div><div class="tbl-wrap"><table class="t"><thead><tr><th>Date</th>${r.grid[0]?.slots.map((s) => `<th data-noi18n>${s.slot}</th>`).join('') || ''}</tr></thead><tbody>
      ${r.grid.map((g) => `<tr><td data-noi18n class="nowrap">${fmtDate(g.op_date)}</td>${g.slots.map(cell).join('')}</tr>`).join('')}</tbody></table></div></div>
    <div class="card"><div class="card-h"><h2>Runs</h2></div>${r.runs.length ? `<div class="tbl-wrap"><table class="t"><thead><tr><th>Date</th><th>Hour</th><th>Kind</th><th>Result</th><th>Started</th><th class="num">Orders</th><th class="num">Requests</th><th>Branches that failed</th></tr></thead><tbody>
      ${r.runs.map((x) => `<tr class="${x.outcome === 'success' ? '' : 'warnrow'}"><td data-noi18n>${fmtDate(x.op_date)}</td><td data-noi18n>${esc(x.slot || '')}</td><td>${{ schedule: 'Scheduled', manual: 'Manual', recovery: 'Recovery', history: 'History rebuild', legacy: 'Old tracker file' }[x.trigger] || esc(x.trigger)}</td>
        <td>${{ success: 'Success', partial: 'Partial', failed: 'Failed', skipped: 'Skipped' }[x.outcome]}${x.error_code ? ` <span class="muted" data-noi18n>${esc(x.error_code)}</span>` : ''}</td><td data-noi18n class="nowrap">${fmtTime(x.started_at)}</td>
        <td class="num">${dtN(x.orders)}</td><td class="num">${dtN(x.requests)}</td><td>${x.branches_failed.map((b) => dtBranch(r.names, b)).join(', ')}</td></tr>`).join('')}</tbody></table></div>` : '<div class="empty">No collections yet.</div>'}</div>
    ${state.me?.role === 'ADMIN' && r.lazywait_connected ? `<form class="card card-b no-print" id="dt-rb"><h3 style="margin:0">Rebuild history from LazyWait</h3><div class="form-grid"><label class="f">From<input class="input" type="date" name="from" value="${[dtDaysBack(45), '2026-12-01'].sort()[1]}" required></label><label class="f">To<input class="input" type="date" name="to" value="${dtDaysBack(1)}" required></label></div>
      <div class="muted">The last 45 days are what the reports need; older days can be added the same way. Days that already have a final snapshot are skipped. Rebuilt days are marked “Recovered”.</div>
      <div class="muted">It works in the background, one day about every two minutes. You can leave this page.</div><div class="row"><div class="grow"></div><button class="btn primary">Start</button></div></form>` : ''}</div>`;
  const f = $('#dt-rb', main);
  if (f) f.onsubmit = async (e) => { e.preventDefault(); try { await api('POST', '/api/drivers/rebuild', Object.fromEntries(new FormData(f))); toast('Rebuild started'); DeliveryDrivers(main, null, { tab: 'monitor' }); } catch (err) { toast(err.message, true); } };
}

// ───────────────────────── bringing in a file ─────────────────────────
async function dtImport(main, top) {
  main.innerHTML = top + `<div class="stack"><div class="card card-b stack">
    <div class="row nowrap"><label class="btn">Choose a file<input type="file" id="dtfile" hidden accept=".json,application/json"></label></div>
    <div class="muted">A delivery-driver file (format spicymeal.lwdrivers.v1) with one or more days of LazyWait orders, or the old driver tracker’s hourly figures. Each day is added as new snapshots; nothing already here is changed.</div>
    <div id="dtres"></div></div></div>`;
  $('#dtfile', main).onchange = async (e) => {
    const file = e.target.files[0]; if (!file) return;
    let data; try { data = JSON.parse(await file.text()); } catch { return toast('This is not a delivery-driver file', true); }
    if (bodyTooBig(data)) { e.target.value = ''; return toast(TOO_BIG, true); }
    try {
      const r = await api('POST', '/api/drivers/import', data);
      state.dirty = true;
      $('#dtres', main).innerHTML = `<div class="tbl-wrap"><table class="t"><thead><tr><th>Date</th><th>Hour</th><th>Result</th><th class="num">Orders</th><th class="num">Snapshots</th></tr></thead><tbody>
        ${r.results.map((x) => `<tr class="${x.error ? 'warnrow' : ''}"><td data-noi18n>${fmtDate(x.op_date)}</td><td data-noi18n>${esc(x.slot || '')}</td><td>${x.error ? `<span class="neg">${esc(x.error)}</span>` : esc(x.outcome)}</td><td class="num">${dtN(x.orders)}</td><td class="num">${dtN(x.snapshots)}</td></tr>`).join('')}</tbody></table></div>`;
    } catch (err) { toast(err.message, true); }
  };
}

// ───────────────────────── driver pay, month by month ─────────────────────────
const DT_PAY_STATE = { WAITING: ['Waits for the next payroll', ''], IN_PAYROLL: ['In the payroll', 'b-OPEN'], PAID: ['Paid', 'b-DONE'], REMOVED: ['Taken off by HR', 'b-REJECTED'] };
const dtMoney = (h) => `<span data-noi18n class="${h < 0 ? 'neg' : ''}">${sar(h)}</span>`;
async function dtPay(main, q, top) {
  const r = await GET('/api/drivers/pay?' + qs({ month: q.month || '' })), s = r.sheet, t = r.totals, cfo = isCfo();
  const base = '/api/drivers/pay', again = () => router();
  const nDel = (rows) => rows.reduce((a, x) => a + x.n, 0), where = (x) => dtBranch(r.names, x.lw_branch);
  const names = (l) => l.names.map((x) => `<div class="muted">${dtName(x.driver_name)} · ${where(x)} · ${dtN(x.n)}</div>`).join('');
  const tile = (v, l, hot) => `<div class="card tile money-t ${hot ? 'hot' : ''}"><div class="v">${v}</div><div class="l">${l}</div></div>`;
  const stands = (l) => (!l.staff_id ? (l.amount_h && s.due ? `<a href="#/due-payments/${s.due.id}" data-noi18n>${esc(s.due.code)}</a>` : '')
    : l.pay ? `<span class="badge ${DT_PAY_STATE[l.pay.state][1]}">${DT_PAY_STATE[l.pay.state][0]}</span>${l.pay.month ? `<div class="muted">${locMonth(l.pay.month)}</div>` : ''}` : '');
  const state = s ? `<div class="note"><span>Approved by</span> <b data-noi18n>${esc(s.approved_by_name || '')}</b> · <span data-noi18n>${fmtTime(s.approved_at)}</span>.
      ${s.due ? `<span>Due payment</span> <a href="#/due-payments/${s.due.id}" data-noi18n>${esc(s.due.code)}</a> · ${s.due.cancelled ? '<b>It was cancelled, so nobody pays it. The CFO can restore it on its own page.</b>' : `<span>to pay by</span> <span data-noi18n>${fmtDate(s.due.due_date)}</span>`}${s.due.paid_h ? ` · <span>paid so far</span>: ${dtMoney(s.due.paid_h)}` : ''}${s.due.cancelled ? '' : '.'}` : ''}
      ${cfo && s.locked ? `<div>${esc(s.locked)}</div>` : ''}</div>`
    : !r.over ? '<div class="note">This month is not over yet, so the figures still grow. It can be approved from the first day of the next month.</div>' : '';
  const holes = r.empty_days.length ? `<div class="note warn"><span>There are no orders from the tills for these days, so the count may be too low</span>: <span data-noi18n>${r.empty_days.map(fmtDate).join(', ')}</span></div>` : '';
  const missed = s ? s.open_names : r.open_names; // an approved month keeps the names that were not in it
  const openNote = missed.length ? `<div class="note warn"><span>${s ? 'Names that were not set up when this month was approved are not in the figures.' : 'Some names are not set up yet, so their deliveries are not in the figures.'}</span> <span>Names</span>: ${dtN(missed.length)} · <span>Deliveries</span>: ${dtN(nDel(missed))}</div>` : '';
  const stop = r.stop ? `<div class="note warn">${esc(r.stop)}</div>` : '';
  const edit = cfo && r.can.edit;
  const act = [r.can.approve ? '<button class="btn primary no-print" id="dpok">Approve</button>' : '', r.can.reopen ? '<button class="btn no-print" id="dpre">Open again</button>' : ''].join('');
  const lines = hrCard(`<span>Drivers</span> · ${locMonth(r.month)}`, r.lines.length ? `<div class="tbl-wrap"><table class="t"><thead><tr><th>Driver</th><th>Paid through</th><th class="num">Deliveries</th><th class="num">Rate for each</th><th class="num">Added or taken off</th><th class="num">Amount SAR</th>${s ? '<th>Where it stands</th>' : ''}${edit ? '<th class="no-print"></th>' : ''}</tr></thead><tbody>
      ${r.lines.map((l) => `<tr><td style="min-width:200px"><b data-noi18n>${esc(l.name)}</b>${names(l)}</td>
        <td>${l.staff_id ? `<span>With the salary</span><div class="muted" data-noi18n>${esc(l.staff_no)} ${esc(l.staff_name)}</div>` : 'Due payment'}</td>
        <td class="num">${dtN(l.deliveries)}</td><td class="num">${dtMoney(l.rate_h)}</td><td class="num">${l.adjust_h ? `${dtMoney(l.adjust_h)}<div class="muted" data-noi18n>${esc(l.adjust_reason)}</div>` : '<span class="muted">—</span>'}</td>
        <td class="num"><b>${dtMoney(l.amount_h)}</b></td>${s ? `<td>${stands(l)}</td>` : ''}
        ${edit ? `<td class="no-print nowrap"><button class="btn sm" data-dpedit="${l.payee_id}">Change</button> <button class="btn sm" data-dpadj="${l.payee_id}">Add or take off</button></td>` : ''}</tr>`).join('')}
      <tr class="total"><td><b>Total</b></td><td></td><td class="num"><b>${dtN(t.deliveries)}</b></td><td></td><td></td><td class="num"><b>${dtMoney(t.amount_h)}</b></td>${s ? '<td></td>' : ''}${edit ? '<td class="no-print"></td>' : ''}</tr></tbody></table></div>`
    : `<div class="empty">${r.open_names.length ? 'No driver is set up for this month yet. Start with the names below.' : 'No order of this month carries a driver name.'}</div>`, act);
  const tillTable = (rows) => `<div class="tbl-wrap"><table class="t"><thead><tr><th>Name on the till</th><th class="num">Deliveries</th>${cfo ? '<th class="no-print"></th>' : ''}</tr></thead><tbody>${rows.join('')}</tbody></table></div>`;
  const idle = edit ? r.payees.filter((p) => !r.lines.some((l) => l.payee_id === p.id)) : [];
  const rest = idle.length ? hrCard('Drivers with no deliveries this month', `<div class="tbl-wrap"><table class="t"><thead><tr><th>Driver</th><th class="num">Rate for each</th><th class="no-print"></th></tr></thead><tbody>${idle.map((p) => `<tr><td data-noi18n>${esc(p.name)}</td><td class="num">${dtMoney(p.rate_h)}</td>
        <td class="no-print nowrap"><button class="btn sm" data-dpedit="${p.id}">Change</button> <button class="btn sm" data-dpadj="${p.id}">Add or take off</button></td></tr>`).join('')}</tbody></table></div>`) : '';
  const open = r.open_names.length ? hrCard('Names not set up', `<div class="card-b muted">Each name is written here exactly as it was typed on the till. Say who it is once, and the next months count by themselves.</div>
      ${tillTable(r.open_names.map((x, i) => `<tr><td>${dtName(x.driver_name)}<div class="muted">${where(x)}</div></td><td class="num">${dtN(x.n)}</td>
        ${cfo ? `<td class="no-print nowrap"><button class="btn sm" data-dpnew="${i}">New driver</button>${r.payees.length ? ` <button class="btn sm" data-dpold="${i}">Already on the list</button>` : ''} <button class="btn sm" data-dpout="${i}">Not paid here</button></td>` : ''}</tr>`))}`) : '';
  const out = r.left_out.length ? hrCard('Names not paid here', tillTable(r.left_out.map((x, i) => `<tr><td>${dtName(x.driver_name)}<div class="muted">${where(x)}</div></td><td class="num">${dtN(x.n)}</td>
        ${cfo ? `<td class="no-print"><button class="btn sm" data-dpback="${i}">Bring back</button></td>` : ''}</tr>`))) : '';
  main.innerHTML = top + `<div class="stack">
    ${filterForm('dpf', `<input type="hidden" name="tab" value="pay"><label class="f">Month<input class="input" type="month" name="month" value="${esc(r.month)}" max="${esc(r.today.slice(0, 7))}" required></label>`)}
    <div class="print-only">${docHead({}, 'Driver pay', locMonth(r.month))}</div>
    ${state}${stop}${holes}${openNote}
    <div class="tiles">${tile(dtN(t.deliveries), 'Deliveries counted')}${tile(dtMoney(t.amount_h), 'Driver pay (SAR)')}${tile(dtMoney(t.payroll_h), 'Goes with the salaries (SAR)')}${tile(dtMoney(t.payment_h), 'Goes into one due payment (SAR)')}</div>
    ${lines}${rest}${open}${out}
    <div class="muted"><span>A delivery is a paid order with a driver’s name on it. Refunded, cancelled and unpaid orders are not counted, nor are orders the delivery apps carry themselves.</span>
      <span>Days are business days, so the figures can differ a little from the other tabs, which count from midnight to midnight.</span></div></div>`;
  onFilter(main, 'dpf', '#/delivery-drivers');
  wireExport(main, `driver-pay-${r.month}`, () => [{ name: 'Driver pay', header: ['Driver', 'Paid through', 'Employee number', 'Deliveries', 'Rate SAR', 'Added or taken off SAR', 'Reason', 'Amount SAR'],
    rows: r.lines.map((l) => [l.name, l.staff_id ? 'With the salary' : 'Due payment', l.staff_no || '', l.deliveries, sarNum(l.rate_h), sarNum(l.adjust_h), l.adjust_reason || '', sarNum(l.amount_h)]) },
  { name: 'Names on the till', header: ['Name on the till', 'Branch', 'Driver', 'Deliveries'], rows: [...r.lines.flatMap((l) => l.names.map((x) => [x, l.name])), ...missed.map((x) => [x, 'Not set up']), ...r.left_out.map((x) => [x, 'Not paid here'])]
    .map(([x, who]) => [x.driver_name, r.names[x.lw_branch]?.name_en || x.lw_branch, who, x.n]) }]);
  if (!cfo) return;

  const on = (sel, fn) => $$(`[${sel}]`, main).forEach((b) => { b.onclick = () => fn(b.getAttribute(sel), b); });
  const lineOf = (id) => r.lines.find((x) => String(x.payee_id) === id) || { payee_id: Number(id), name: r.payees.find((x) => String(x.id) === id).name, names: [], adjust_h: 0 };
  const said = (x) => `<p>${dtName(x.driver_name)} · ${where(x)} · <span>Deliveries</span>: ${dtN(x.n)}</p>`;
  const driverFields = (p = {}, name = '') => [
    { name: 'name', label: 'Driver’s name', value: p.name || name, required: true, attrs: 'maxlength="120" dir="auto"' },
    { name: 'rate', label: 'SAR for each delivery', value: p.rate_h != null ? sarIn(p.rate_h) : r.usual_rate_h ? sarIn(r.usual_rate_h) : '', required: true, attrs: 'inputmode="decimal"' },
    { name: 'staff_id', label: 'Employee (their driver pay is added to the salary)', full: true, value: p.staff_id || '',
      options: [['', 'Not an employee: paid through the due payment'], ...(p.staff_id && !r.staff.some((x) => x.id === p.staff_id) ? [[p.staff_id, `${p.staff_no} · ${p.staff_name}`]] : []), ...r.staff.map((x) => [x.id, `${x.staff_no} · ${x.name}`])] }];
  const done = (text) => { toast(text); again(); };
  on('data-dpnew', async (i) => {
    const x = r.open_names[i];
    const v = await formModal({ title: 'New driver', ok: 'Add driver', note: said(x), fields: driverFields({}, x.driver_name.trim().replace(/\s+/g, ' ')),
      save: (y) => api('POST', `${base}/drivers`, { ...y, lw_branch: x.lw_branch, driver_name: x.driver_name }) });
    if (v) done('Driver added');
  });
  on('data-dpold', async (i) => {
    const x = r.open_names[i];
    const v = await formModal({ title: 'Which driver is this?', note: said(x), fields: [{ name: 'payee_id', label: 'Driver', required: true, full: true, options: [['', 'Choose'], ...r.payees.map((p) => [p.id, p.name])] }],
      save: (y) => api('PUT', `${base}/names`, { payee_id: Number(y.payee_id), lw_branch: x.lw_branch, driver_name: x.driver_name }) });
    if (v) done('Saved');
  });
  const setName = async (x, body, text) => { try { await api('PUT', `${base}/names`, { ...body, lw_branch: x.lw_branch, driver_name: x.driver_name }); done(text); } catch (e) { toast(e.message, true); } };
  on('data-dpout', async (i) => {
    const x = r.open_names[i];
    if (await modal({ title: 'Leave this name out of driver pay?', body: `${said(x)}<p>Its deliveries are not paid here, this month or later. You can bring it back at any time.</p>`, ok: 'Leave out' })) setName(x, { leave_out: true }, 'Left out');
  });
  on('data-dpback', (i) => setName(r.left_out[i], {}, 'Brought back'));
  on('data-dpedit', async (id) => {
    const l = lineOf(id), p = r.payees.find((x) => String(x.id) === id);
    const v = await formModal({ title: 'Change the driver', ok: 'Save', note: `<p data-noi18n>${esc(p.name)}</p><p class="muted">The rate counts for every month that is not approved yet.</p>`,
      fields: [...driverFields(p), ...(l.names.length ? [{ name: 'off', label: 'Take a name away from this driver', full: true, value: '', options: [['', 'None'], ...l.names.map((x, i) => [i, `${x.driver_name} · ${(LANG === 'ar' && r.names[x.lw_branch]?.name_ar) || r.names[x.lw_branch]?.name_en || x.lw_branch}`])] }] : [])],
      save: async ({ off, ...y }) => {
        await api('PUT', `${base}/drivers/${id}`, y);
        if (off !== undefined && off !== '') { const x = l.names[off]; await api('PUT', `${base}/names`, { lw_branch: x.lw_branch, driver_name: x.driver_name }); }
      } });
    if (v) done('Saved');
  });
  on('data-dpadj', async (id) => {
    const l = lineOf(id);
    const v = await formModal({ title: 'Add or take off an amount', ok: 'Save', note: `<p><b data-noi18n>${esc(l.name)}</b> · ${locMonth(r.month)}</p>`, fields: [
      { name: 'way', label: 'Add or take off', value: l.adjust_h < 0 ? '-' : '', options: [['', 'Add to the pay'], ['-', 'Take off the pay']] },
      { name: 'amount', label: 'SAR (0 for none)', value: l.adjust_h ? sarIn(Math.abs(l.adjust_h)) : '', required: true, attrs: 'inputmode="decimal"' },
      { name: 'reason', label: 'Reason', value: l.adjust_reason || '', full: true, attrs: 'maxlength="200" dir="auto"' }],
    save: ({ way, amount, reason }) => api('PUT', `${base}/adjust`, { amount: way + amount.trim(), reason, month: r.month, payee_id: l.payee_id }) });
    if (v) done('Saved');
  });
  const ok = $('#dpok', main), re = $('#dpre', main);
  if (ok) ok.onclick = async () => {
    const pays = t.payment_h > 0;
    const v = await formModal({ title: 'Approve driver pay', ok: 'Approve', note: `<p><b>${locMonth(r.month)}</b> · <span>Deliveries</span>: ${dtN(t.deliveries)} · <b>${dtMoney(t.amount_h)}</b> <span>SAR</span></p>
        ${r.open_names.length ? `<div class="note warn"><span>Names not set up are left out</span>: ${dtN(r.open_names.length)} · <span>Deliveries</span>: ${dtN(nDel(r.open_names))}</div>` : ''}
        ${t.payroll_h ? `<p>${dtMoney(t.payroll_h)} <span>SAR goes into the draft payroll, or the next one HR prepares, for you to approve as always.</span></p>` : ''}
        ${pays ? `<p>${dtMoney(t.payment_h)} <span>SAR becomes one due payment for the accountant.</span></p>` : ''}`,
      fields: pays ? [{ name: 'due_date', label: 'Pay by', type: 'date', required: true, value: dtDaysBack(-5), attrs: `min="${esc(r.today)}" max="${dtDaysBack(-31)}"` },
        ...(r.payment ? [{ name: 'category_id', label: 'Category of the due payment', required: true, options: [['', 'Choose'], ...r.payment.categories.map((c) => [c.id, catText(c.name_en, c.name_ar)])] },
          { name: 'payment_method', label: 'Payment method', required: true, value: 'BANK_TRANSFER', options: r.payment.methods.map((m) => [m, RC_METHOD[m] || m]) }] : [])] : [],
      save: (y) => api('POST', `${base}/approve`, { ...y, ...(y.category_id ? { category_id: Number(y.category_id) } : {}), month: r.month, amount_h: t.amount_h }) });
    if (v) done('Driver pay approved');
  };
  if (re) re.onclick = async () => {
    const v = await formModal({ title: 'Open driver pay again', ok: 'Open again', note: `<p><b>${locMonth(r.month)}</b></p><p class="muted">${!s.due ? 'Its amounts are taken out of the draft payroll, until you approve it again.' : t.payroll_h ? 'Its due payment is cancelled and its amounts are taken out of the draft payroll, until you approve it again.' : 'Its due payment is cancelled, until you approve it again.'}</p>`,
      fields: [{ name: 'reason', label: 'Reason', required: true, full: true, attrs: 'maxlength="200" dir="auto"' }], save: (y) => api('POST', `${base}/reopen`, { ...y, month: r.month }) });
    if (v) done('Opened again');
  };
}
