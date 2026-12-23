'use strict';
/* SpicyMeal ERP — Delivery drivers (LazyWait): orders per branch and per exact driver name, hour by hour, and the daily and
   date-range reports. For the CFO and the administrator. "Driver" here is a restaurant delivery driver named in LazyWait,
   not a warehouse truck driver. Driver names are shown exactly as typed in LazyWait (data-noi18n), never merged or corrected.
   Every number comes from the server's snapshots; a missing hour or branch is shown as missing, never as zero. */

const DT_TABS = [['day', 'Daily overview'], ['hourly', 'Hourly tracking'], ['drivers', 'Driver performance'], ['range', 'Branches and months'],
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
    try {
      const r = await api('POST', '/api/drivers/import', data);
      state.dirty = true;
      $('#dtres', main).innerHTML = `<div class="tbl-wrap"><table class="t"><thead><tr><th>Date</th><th>Hour</th><th>Result</th><th class="num">Orders</th><th class="num">Snapshots</th></tr></thead><tbody>
        ${r.results.map((x) => `<tr class="${x.error ? 'warnrow' : ''}"><td data-noi18n>${fmtDate(x.op_date)}</td><td data-noi18n>${esc(x.slot || '')}</td><td>${x.error ? `<span class="neg">${esc(x.error)}</span>` : esc(x.outcome)}</td><td class="num">${dtN(x.orders)}</td><td class="num">${dtN(x.snapshots)}</td></tr>`).join('')}</tbody></table></div>`;
    } catch (err) { toast(err.message, true); }
  };
}
