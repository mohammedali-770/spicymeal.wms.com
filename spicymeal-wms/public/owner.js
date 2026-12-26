'use strict';
/* SpicyMeal ERP — owner dashboard and branch scorecard. */

const pctChange = (now, before) => (before ? Math.round(((now - before) / before) * 100) : null);
// "good" says which direction is good news: 'up' for sales, 'down' for costs and losses.
function deltaTag(now, before, good) {
  const p = pctChange(now, before);
  if (p === null) return '<span class="muted">No figure last month</span>';
  if (p === 0) return '<span class="muted">Same as last month</span>';
  const cls = (p > 0) === (good === 'up') ? 'pos' : 'neg';
  return `<span class="${cls}" data-noi18n>${p > 0 ? '▲' : '▼'} ${Math.abs(p)}%</span> <span class="muted">vs last month</span>`;
}
/** Value issued to branches per day: one column per day, the numbers on pointing (charts.js). */
function trendChart(host, trend) {
  vizColumns(host, { label: 'Value issued per day', cats: trend.map((d) => ({ label: fmtDate(d.date), short: d.date.slice(8), notes: [['Orders', String(d.orders)]] })),
    bars: [{ name: 'Issued to branches (SAR)', values: trend.map((d) => d.value_h / 100) }] });
}
async function OwnerDashboard(main) {
  const d = await GET('/api/dashboard');
  const fig = (label, k, good, href) => `<a class="card tile money-t" href="${href}"><div class="v">${sar(d.now[k])}</div><div class="l">${label}</div><div class="delta">${deltaTag(d.now[k], d.before[k], good)}</div></a>`;
  const w = d.waiting, adm = state.me.role === 'ADMIN';
  const wait = [[w.purchase_orders, 'Purchase orders waiting for approval', '#/po'], [w.payments_owner, 'Payments waiting for the administrator', '#/requests?status=APPROVED'],
    [w.payments_cfo, 'Payment requests waiting for the CFO', adm ? '#/requests?status=SUBMITTED' : '#/requests?status=SUBMITTED'], [w.branch_orders, 'Branch orders not yet accepted', ''], [w.maintenance_open, 'Maintenance jobs open', '']];
  main.innerHTML = head('Dashboard', `${monthName(d.month)} · this month so far, compared with the same days last month`, '<a class="btn" href="#/scorecard">Branch scorecard</a><button class="btn" data-print>Print / PDF</button>') + `<div class="stack">
    <div class="tiles">
      ${fig('Issued to branches (SAR)', 'issued_h', 'up', adm ? '#/scorecard' : '#/summary')}
      ${fig('Bought from suppliers (SAR)', 'purchases_h', 'down', adm ? '#/po' : '#/invoices')}
      ${fig('Written off (SAR)', 'written_off_h', 'down', '#/losses')}
      ${fig('Branch waste (SAR)', 'branch_waste_h', 'down', '#/branch-stock')}
      ${fig('Maintenance (SAR)', 'maintenance_h', 'down', adm ? '#/dashboard' : '#/maint-costs')}
      <div class="card tile money-t"><div class="v">${sar(d.stock_value_h)}</div><div class="l">Stock on hand today (SAR)</div></div>
      <a class="card tile money-t ${d.overdue_h ? 'hot' : ''}" href="${adm ? '#/dashboard' : '#/payables'}"><div class="v">${sar(d.owed_h)}</div><div class="l">Owed to suppliers (SAR)</div><div class="delta">${d.overdue_h ? `<span class="neg"><span>Overdue</span>: <span data-noi18n>SAR ${sar(d.overdue_h)}</span></span>` : '<span class="muted">Nothing overdue</span>'}</div></a>
    </div>
    ${d.missing_costs ? '<div class="note warn no-print">Some items have no cost price, so the money figures are lower than the truth. Accounts can add the prices in Item Costs.</div>' : ''}
    <div class="grid2">
      <div class="card"><div class="card-h"><h2>Issued to branches, last 14 days</h2></div><div class="card-b"><div id="own-trend"></div></div></div>
      <div class="card"><div class="card-h"><h2>Waiting for someone</h2></div><table class="t compact"><tbody>
        ${wait.map(([n, l, href]) => `<tr class="${n && href ? 'click' : ''}" ${n && href ? `data-href="${href}"` : ''}><td>${l}</td><td class="num"><b class="${n ? '' : 'muted'}">${n}</b></td></tr>`).join('')}</tbody></table></div>
    </div>
    <div class="grid2">
      <div class="card"><div class="card-h"><h2>Top branches this month</h2><a class="btn sm no-print" href="#/scorecard">Scorecard</a></div>
        ${d.top_branches.length ? `<table class="t compact"><tbody>${d.top_branches.map((b) => `<tr><td><b>${esc(b.branch_name)}</b></td><td class="num">${sar(b.total_value_h)}</td></tr>`).join('')}</tbody></table>` : '<div class="empty">No valued issues yet this month.</div>'}</div>
      <div class="card"><div class="card-h"><h2>Budgets this month</h2></div>
        ${d.budgets.length ? `<table class="t compact"><tbody>${d.budgets.map((a) => `<tr><td><b>${a.label}</b><div class="bbar ${a.over ? 'over' : a.used_pct >= 85 ? 'near' : ''}"><i style="width:${Math.min(a.used_pct ?? 0, 100)}%"></i></div></td>
          <td class="num"><span class="${a.over ? 'neg' : ''}" data-noi18n>${a.used_pct ?? 0}%</span><div class="muted" data-noi18n>${sar(a.spent_h + a.on_order_h)} / ${sar(a.budget_h)}</div></td></tr>`).join('')}</tbody></table>` : '<div class="empty">No budgets set yet. The CFO sets them in Budgets.</div>'}</div>
    </div></div>`;
  clickRows(main);
  trendChart($('#own-trend', main), d.trend);
  $('[data-print]', main).onclick = () => window.print();
}

const scoreClass = (s) => (s == null ? '' : s >= 85 ? 'sc-good' : s >= 65 ? 'sc-mid' : 'sc-bad');
async function BranchScorecard(main, _p, query) {
  const s = await GET('/api/scorecard?' + qs({ from: query.from || '', to: query.to || '' }));
  const cmp = s.branches.some((r) => r.complaints); // the complaints column shows once a complaint names a branch in the period
  const rat = s.branches.some((r) => r.rated); // the rating column shows once a customer rated an order in the period
  const lost = (r) => { const o = []; if (r.lost.waste) o.push(['Waste', r.lost.waste]); if (r.lost.differences) o.push(['Delivery differences', r.lost.differences]); if (r.lost.no_count) o.push(['No stock count', r.lost.no_count]); if (r.lost.stock_use) o.push(['Stock use above expected', r.lost.stock_use]); if (r.lost.complaints) o.push(['Complaints at fault', r.lost.complaints]); if (r.lost.checklists) o.push(['Missed checklists', r.lost.checklists]);
    return o.map(([l, n]) => `<span class="lost"><span>${l}</span> <span data-noi18n>−${n}</span></span>`).join(' ') || '<span class="muted">—</span>'; };
  main.innerHTML = head('Branch Scorecard', `${fmtDate(s.from)} – ${fmtDate(s.to)} · best first`, mailButton('scorecard') + exportBtns()) + `<div class="stack">
    ${filterForm('scf', `<label class="f">From<input class="input" type="date" name="from" value="${s.from}"></label><label class="f">To<input class="input" type="date" name="to" value="${s.to}" max="${state.me.today}"></label>`)}
    <div class="tiles"><div class="card tile"><div class="v">${s.average ?? '—'}</div><div class="l">Average score</div></div>
      <div class="card tile money-t"><div class="v">${sar(s.totals.value_h)}</div><div class="l">Received by branches (SAR)</div></div>
      <div class="card tile money-t"><div class="v">${sar(s.totals.waste_h)}</div><div class="l">Branch waste (SAR)</div></div></div>
    <div class="card"><div class="tbl-wrap"><table class="t"><thead><tr><th>#</th><th>Branch</th><th class="num">Score</th><th>Points lost</th><th class="num">Received SAR</th><th class="num">Waste SAR</th><th class="num">Waste %</th><th class="num">Deliveries with a difference</th><th class="num">Stock counts</th>${s.checklist_points ? '<th class="num">Checklists finished</th>' : ''}<th class="num">Stock use vs expected</th><th class="num">Rejected orders</th><th class="num">Maintenance requests</th>${cmp ? '<th class="num">Complaints at fault</th>' : ''}${rat ? '<th class="num">Customer rating</th>' : ''}</tr></thead><tbody>
      ${s.branches.map((r, i) => `<tr class="${r.score == null ? 'dim' : ''}"><td class="muted">${r.score == null ? '' : i + 1}</td><td><b>${esc(r.branch_name)}</b></td>
        <td class="num">${r.score == null ? '<span class="muted" style="white-space:nowrap">No activity</span>' : `<span class="score ${scoreClass(r.score)}" data-noi18n>${r.score}</span>`}</td><td>${r.score == null ? '' : lost(r)}</td>
        <td class="num">${sar(r.value_h)}</td><td class="num">${r.waste_h ? sar(r.waste_h) : '—'}</td><td class="num ${r.waste_pct > s.waste_free_pct ? 'neg' : ''}" data-noi18n>${r.waste_pct == null ? '—' : r.waste_pct + '%'}</td>
        <td class="num ${r.deliveries_with_diff ? 'neg' : ''}" data-noi18n>${r.deliveries_with_diff} / ${r.deliveries}</td><td class="num ${r.counts ? '' : 'neg'}">${r.counts}</td>${s.checklist_points ? `<td class="num ${r.checklists_done < r.checklists_due ? 'neg' : ''}" data-noi18n>${r.checklists_done} / ${r.checklists_due}</td>` : ''}<td class="num ${r.lost.stock_use ? 'neg' : ''}" data-noi18n>${r.use_pct == null ? '—' : `<span dir="ltr">${r.use_pct > 0 ? '+' : ''}${r.use_pct}%</span>`}</td><td class="num">${r.rejected || '—'}</td><td class="num">${r.maintenance || '—'}</td>${cmp ? `<td class="num ${r.complaints_fault ? 'neg' : ''}" data-noi18n>${r.complaints_fault} / ${r.complaints}</td>` : ''}${rat ? `<td class="num" data-noi18n>${r.rated ? `${r.rating.toFixed(1)} (${r.rated})` : '—'}</td>` : ''}</tr>`).join('')}
      </tbody></table></div></div>
    <div class="card"><div class="card-h"><h3>Orders rejected by department</h3></div><div class="tbl-wrap"><table class="t"><thead><tr><th>Department</th><th class="num">Orders from branches</th><th class="num">Rejected orders</th><th>Rejected by</th></tr></thead><tbody>
      ${s.departments.map((d) => `<tr><td>${srcTag(d.code, d.name)}</td><td class="num">${d.orders}</td><td class="num ${d.rejected ? 'neg' : ''}">${d.rejected || '—'}</td><td data-noi18n>${d.rejected_by.map((x) => `${esc(x.name)} (${x.n})`).join(', ') || '—'}</td></tr>`).join('')}</tbody></table></div></div>
    <div class="card card-b muted">How the score works: every branch starts at 100. It loses up to 30 points for waste above ${s.waste_free_pct}% of what it received, up to 30 for deliveries where it reported a difference, and 20 if it did not count its stock at least once every 30 days. Rejected orders do not lower the branch score: they are the responsibility of the department that rejected them.${cmp ? ' <span>A branch also loses 2 points for each customer complaint it was at fault for, 10 at most.</span>' : ''}${rat ? ' <span>Customer rating is the average of 5 stars, with the number of ratings. It takes no points by itself: a rating of 3 stars or less opens a complaint.</span>' : ''}${s.use_points ? ` <span>A branch also loses up to ${s.use_points} points when it used more than ${s.use_free_pct}% above what its sales and the menu recipes explain, between its stock counts at the start and at the end of the period. This is judged only when at least 90% of the portions sold have a recipe.</span>` : ''}${s.checklist_points ? ` <span>A branch also loses up to ${s.checklist_points} points for checklists it did not finish.</span>` : ''}</div></div>`;
  onFilter(main, 'scf', '#/scorecard');
  wireExport(main, `branch-scorecard-${s.to}`, () => [{ name: 'Scorecard', title: `Branch scorecard ${s.from} to ${s.to}`, header: ['Rank', 'Branch', 'Score', 'Received SAR', 'Waste SAR', 'Waste %', 'Deliveries', 'With a difference', 'Stock counts', ...(s.checklist_points ? ['Checklists due', 'Checklists finished'] : []), 'Stock use vs expected %', 'Rejected orders', 'Maintenance requests', ...(cmp ? ['Complaints', 'Complaints at fault'] : []), ...(rat ? ['Customer rating', 'Ratings received'] : [])],
    rows: s.branches.map((r, i) => [r.score == null ? '' : i + 1, r.branch_name, r.score ?? '', sarNum(r.value_h), sarNum(r.waste_h), r.waste_pct ?? '', r.deliveries, r.deliveries_with_diff, r.counts, ...(s.checklist_points ? [r.checklists_due, r.checklists_done] : []), r.use_pct ?? '', r.rejected, r.maintenance, ...(cmp ? [r.complaints, r.complaints_fault] : []), ...(rat ? [r.rating ?? '', r.rated] : [])]) },
    { name: 'Rejected orders', title: 'Orders rejected by department', header: ['Department', 'Orders from branches', 'Rejected orders', 'Rejected by'], rows: s.departments.map((d) => [d.name, d.orders, d.rejected, d.rejected_by.map((x) => `${x.name} (${x.n})`).join(', ')]) }]);
}
