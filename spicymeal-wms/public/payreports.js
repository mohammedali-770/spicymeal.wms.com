'use strict';
/* Recurring payments: dashboard, weekly / monthly / comparison reports, calendar with reminders, and expense alerts.
   Every figure comes from the server, which adds it up from the stored records each time. */

const prNav = (except) => [['#/pay-dashboard', 'Dashboard'], ['#/pay-reports', 'Reports'], ['#/pay-calendar', 'Calendar'], ['#/pay-alerts', 'Alerts']].filter(([h]) => h !== except).map(([h, l]) => `<a class="btn" href="${h}">${l}</a>`).join('');
const prCc = (r) => (r.label == null ? '<span class="muted">Not allocated</span>' : `<span data-noi18n>${esc(r.label)}</span>`);
const prCcText = (r) => (r.label == null ? 'Not allocated' : r.label);
const PR_TYPE = { FIXED: 'Fixed', VARIABLE: 'Variable' };
const prLabel = { category: (r) => catName(r.label, r.label_ar), cc: prCc, payee: (r) => `<span data-noi18n>${esc(r.label || '')}</span>`, type: (r) => PR_TYPE[r.label] || esc(r.label),
  month: (r) => monthName(r.label), week: (r) => `<span data-noi18n>${fmtDate(r.label)} – ${fmtDate(r.to)}</span>` };
const prText = { category: (r) => catText(r.label, r.label_ar), cc: prCcText, payee: (r) => r.label || '', type: (r) => PR_TYPE[r.label] || r.label, month: (r) => r.label, week: (r) => `${r.label} – ${r.to}` };
const prBar = (v, max) => `<div class="bbar" style="min-width:90px"><i style="width:${max > 0 ? Math.max(2, Math.round((v * 100) / max)) : 0}%"></i></div>`;
const prChange = (now, before) => { const d = now - before; if (!d) return '<span class="muted">—</span>'; return `<span class="${d > 0 ? 'neg' : 'pos'}" data-noi18n>${d > 0 ? '+' : '−'}${sar(Math.abs(d))}${before > 0 ? ` (${d > 0 ? '+' : '−'}${Math.abs(Math.round((d * 100) / before))}%)` : ''}</span>`; };
const prFilters = (r, extra = '') => `${extra}<label class="f">Category<select class="input" name="category_id"><option value="">All</option>${r.options.categories.map((c) => `<option value="${c.id}" ${String(c.id) === String(r.filters.category_id) ? 'selected' : ''} data-noi18n>${esc(catText(c.name_en, c.name_ar))}</option>`).join('')}</select></label>
  <label class="f">Cost center<select class="input" name="cost_center_id"><option value="">All</option>${opt('none', 'Not allocated', r.filters.cost_center_id)}${r.options.cost_centers.map((c) => `<option value="${c.id}" ${String(c.id) === String(r.filters.cost_center_id) ? 'selected' : ''} data-noi18n>${esc(ccLabel(c))}</option>`).join('')}</select></label>
  <label class="f">Paid to<select class="input" name="payee"><option value="">All</option>${r.options.payees.map((p) => `<option value="${esc(p.key)}" ${p.key === r.filters.payee ? 'selected' : ''} data-noi18n>${esc(p.label || '')}</option>`).join('')}</select></label>`;
const prFiltered = (r) => (r.filters.category_id || r.filters.cost_center_id || r.filters.payee ? '<div class="note no-print">A filter is on: the figures below are only for what was chosen. For a cost center, only its share of each expense and payment is counted.</div>' : '');
// a table of one breakdown: label, expense, paid, still to pay, with a bar for the expense
function prTable(title, rows, dim, { compare = false, labels = ['This period', 'Before'] } = {}) {
  if (!rows.length) return `<div class="card"><div class="card-h"><h2>${title}</h2></div><div class="empty">Nothing in this period.</div></div>`;
  const max = Math.max(...rows.map((r) => Math.max(r.expense_h, r.b_expense_h || 0)), 1), tot = (k) => rows.reduce((a, r) => a + (r[k] || 0), 0);
  return `<div class="card"><div class="card-h"><h2>${title}</h2></div><div class="tbl-wrap"><table class="t"><thead><tr><th></th><th class="num">Expense (SAR)</th><th style="min-width:110px"></th>${compare ? `<th class="num">${labels[1]} (SAR)</th><th class="num">Change</th>` : ''}<th class="num">Paid (SAR)</th>${compare ? '' : '<th class="num">Still to pay (SAR)</th>'}</tr></thead><tbody>
    ${rows.map((r) => `<tr><td>${prLabel[dim](r)}</td><td class="num"><b>${sar(r.expense_h)}</b></td><td>${prBar(r.expense_h, max)}</td>${compare ? `<td class="num">${sar(r.b_expense_h)}</td><td class="num">${prChange(r.expense_h, r.b_expense_h)}</td>` : ''}<td class="num">${sar(r.paid_h)}</td>${compare ? '' : `<td class="num">${sar(r.outstanding_h)}</td>`}</tr>`).join('')}
    <tr class="total"><td><b>Total</b></td><td class="num"><b>${sar(tot('expense_h'))}</b></td><td></td>${compare ? `<td class="num"><b>${sar(tot('b_expense_h'))}</b></td><td class="num">${prChange(tot('expense_h'), tot('b_expense_h'))}</td>` : ''}<td class="num"><b>${sar(tot('paid_h'))}</b></td>${compare ? '' : `<td class="num"><b>${sar(tot('outstanding_h'))}</b></td>`}</tr></tbody></table></div></div>`;
}
const prSheet = (name, rows, dim, compare) => ({ name, header: compare ? ['', 'Expense SAR', 'Before SAR', 'Change SAR', 'Paid SAR'] : ['', 'Expense SAR', 'Paid SAR', 'Still to pay SAR'],
  rows: rows.map((r) => (compare ? [prText[dim](r), sarNum(r.expense_h), sarNum(r.b_expense_h), sarNum(r.expense_h - r.b_expense_h), sarNum(r.paid_h)] : [prText[dim](r), sarNum(r.expense_h), sarNum(r.paid_h), sarNum(r.outstanding_h)])) });
const prOccTable = (rows, amountKey = 'amount_h', amountLabel = 'Amount (SAR)') => `<div class="tbl-wrap"><table class="t"><thead><tr><th>Due</th><th>Payment</th><th>Paid to</th><th>Status</th><th class="num">${amountLabel}</th></tr></thead><tbody>
  ${rows.map((o) => `<tr class="click" data-href="#/due-payments/${o.id}"><td><span class="${o.overdue ? 'neg' : ''}">${fmtDate(o.due_date)}</span>${o.days_overdue ? `<div class="neg"><span data-noi18n>${o.days_overdue}</span> day(s) late</div>` : ''}</td>
    <td><span data-noi18n>${esc(o.name)}</span><div class="muted code" data-noi18n>${esc(o.code)}</div></td><td data-noi18n>${esc(o.payee || '')}</td><td>${rcBadge(o)}</td><td class="num"><b>${sar(o[amountKey])}</b>${o.estimated ? '<div class="muted">estimate</div>' : ''}</td></tr>`).join('')}</tbody></table></div>`;
const prOccRows = (rows, k = 'amount_h') => rows.map((o) => [o.code, o.due_date, o.name, o.payee || '', RC_STATUS[o.status][0], sarNum(o[k]), o.estimated ? 'Yes' : '']);
const PR_OCC_HEAD = ['Reference', 'Due', 'Payment', 'Paid to', 'Status', 'Amount SAR', 'Estimate'];

// ───────────────────────── dashboard ─────────────────────────
async function PayDashboard(main, _p, query) {
  const r = await GET('/api/pay/dashboard?' + qs({ from: query.from || '', to: query.to || '', category_id: query.category_id || '', cost_center_id: query.cost_center_id || '', payee: query.payee || '' }));
  const o = r.overview, c = r.range, p = r.previous;
  const tile = (v, l, href, hot) => `<${href ? `a href="${href}"` : 'div'} class="card tile money-t ${hot ? 'hot' : ''}"><div class="v">${v}</div><div class="l">${l}</div></${href ? 'a' : 'div'}>`;
  const count = (n) => ` · <span data-noi18n>${n}</span>`;
  const eva = [['Expected (SAR)', 'expected_h'], ['Invoiced (SAR)', 'invoiced_h'], ['Still an estimate (SAR)', 'estimate_h'], ['Paid in the period (SAR)', 'paid_h'], ['Still to pay (SAR)', 'outstanding_h']];
  main.innerHTML = head('Payments Dashboard', `<span>Recurring payments</span> · <span data-noi18n>${fmtDate(r.from)} – ${fmtDate(r.to)}</span>`, prNav('#/pay-dashboard') + exportBtns()) + `<div class="stack">
    ${filterForm('pdf', prFilters(r, `<label class="f">From<input class="input" type="date" name="from" value="${esc(r.from)}" required></label><label class="f">To<input class="input" type="date" name="to" value="${esc(r.to)}" required></label>`))}
    ${prFiltered(r)}
    <div class="tiles">
      ${tile(sar(o.week.expected_h), `<span>Due this week (SAR)</span>`)}
      ${tile(sar(o.week.paid_h), 'Paid this week (SAR)')}
      ${tile(sar(o.month.expected_h), 'Due this month (SAR)')}
      ${tile(sar(o.month.paid_h), 'Paid this month (SAR)')}
      ${tile(sar(o.outstanding_invoices.amount_h), `<span>Invoices still to pay (SAR)</span>${count(o.outstanding_invoices.count)}`, '#/due-payments')}
      ${tile(sar(o.overdue.amount_h), `<span>Overdue (SAR)</span>${count(o.overdue.count)}`, '#/due-payments?view=OVERDUE', o.overdue.count > 0)}
      ${tile(sar(o.unmatched_bank.amount_h), `<span>Bank lines still to match (SAR)</span>${count(o.unmatched_bank.count)}`, '#/bank', o.unmatched_bank.count > 0)}
      ${tile(sar(o.commitments.monthly_h), `<span>Recurring commitments each month (SAR)</span>${count(o.commitments.count)}`, '#/recurring')}</div>
    <div class="muted"><span>This week</span>: <span data-noi18n>${fmtDate(o.week.from)} – ${fmtDate(o.week.to)}</span> · <span>“Due” is what the periods falling due cost; “Paid” is the money recorded on those dates.</span></div>
    <div class="card"><div class="card-h"><h2>Coming up</h2></div><div class="card-b"><div class="tiles">${r.upcoming.map((u) => `<div class="card tile money-t"><div class="v">${sar(u.amount_h)}</div><div class="l"><span>Next</span> <span data-noi18n>${u.days}</span> <span>days (SAR)</span>${count(u.count)}</div></div>`).join('')}</div></div></div>
    <div class="card"><div class="card-h"><h2>Expected and actual</h2></div><div class="tbl-wrap"><table class="t"><thead><tr><th></th><th class="num"><span>This period</span><div class="muted" data-noi18n>${fmtDate(r.from)} – ${fmtDate(r.to)}</div></th><th class="num"><span>The period before</span><div class="muted" data-noi18n>${fmtDate(p.from)} – ${fmtDate(p.to)}</div></th><th class="num">Change</th></tr></thead><tbody>
      ${eva.map(([l, k]) => `<tr><td>${l}</td><td class="num"><b>${sar(c[k])}</b></td><td class="num">${sar(p[k])}</td><td class="num">${prChange(c[k], p[k])}</td></tr>`).join('')}
      <tr><td>Invoiced compared with expected (SAR)</td><td class="num">${c.estimates ? `<span class="muted"><span data-noi18n>${c.estimates}</span> period(s) still wait for an invoice</span>` : prChange(c.invoiced_h, c.expected_h)}</td><td class="num">${p.estimates ? '' : prChange(p.invoiced_h, p.expected_h)}</td><td></td></tr></tbody></table></div></div>
    ${prTable('By category', r.by_category, 'category')}
    ${prTable('By cost center', r.by_cost_center, 'cc')}
    ${prTable('By who is paid', r.by_payee, 'payee')}
    ${prTable('Fixed and variable', r.by_type, 'type')}
    ${prTable('By month', r.by_month, 'month')}
    ${r.by_week.length > 1 ? prTable('By week', r.by_week, 'week') : ''}
    <div class="card"><div class="card-h"><h2><span>Overdue</span>${count(r.overdue_list.length)}</h2></div>${r.overdue_list.length ? prOccTable(r.overdue_list, 'amount_h', 'Still to pay (SAR)') : '<div class="empty">Nothing is overdue.</div>'}</div>
    <div class="card"><div class="card-h"><h2><span>Due in the next 30 days</span>${count(r.upcoming_list.length)}</h2></div>${r.upcoming_list.length ? prOccTable(r.upcoming_list, 'amount_h', 'Still to pay (SAR)') : '<div class="empty">Nothing falls due in the next 30 days.</div>'}</div></div>`;
  onFilter(main, 'pdf', '#/pay-dashboard');
  clickRows(main);
  wireExport(main, `payments-dashboard-${r.from}-${r.to}`, () => [{ name: 'Overview', header: ['Figure', 'SAR', 'Count'], rows: [['Due this week', sarNum(o.week.expected_h), ''], ['Paid this week', sarNum(o.week.paid_h), ''], ['Due this month', sarNum(o.month.expected_h), ''], ['Paid this month', sarNum(o.month.paid_h), ''],
    ['Invoices still to pay', sarNum(o.outstanding_invoices.amount_h), o.outstanding_invoices.count], ['Overdue', sarNum(o.overdue.amount_h), o.overdue.count], ['Bank lines still to match', sarNum(o.unmatched_bank.amount_h), o.unmatched_bank.count], ['Recurring commitments each month', sarNum(o.commitments.monthly_h), o.commitments.count],
    ...eva.map(([l, k]) => [`${l} — ${r.from} to ${r.to}`, sarNum(c[k]), '']), ...eva.map(([l, k]) => [`${l} — ${p.from} to ${p.to}`, sarNum(p[k]), ''])] },
    prSheet('By category', r.by_category, 'category'), prSheet('By cost center', r.by_cost_center, 'cc'), prSheet('By who is paid', r.by_payee, 'payee'), prSheet('Fixed and variable', r.by_type, 'type'), prSheet('By month', r.by_month, 'month'), prSheet('By week', r.by_week, 'week'),
    { name: 'Overdue', header: PR_OCC_HEAD, rows: prOccRows(r.overdue_list) }, { name: 'Next 30 days', header: PR_OCC_HEAD, rows: prOccRows(r.upcoming_list) }]);
}

// ───────────────────────── reports ─────────────────────────
const PR_TABS = [['weekly', 'Weekly'], ['monthly', 'Monthly'], ['compare', 'Compare periods']];
const prTabs = (tab) => `<div class="row no-print" style="flex-wrap:wrap">${PR_TABS.map(([k, l]) => `<a class="btn ${k === tab ? 'primary' : ''}" href="#/pay-reports?tab=${k}">${l}</a>`).join('')}</div>`;
const prFigures = (t, prev, labels) => `<div class="card"><div class="tbl-wrap"><table class="t"><thead><tr><th></th><th class="num">${labels[0]}</th><th class="num">${labels[1]}</th><th class="num">Change</th></tr></thead><tbody>
  ${[['Expenses falling due (SAR)', 'expense_h'], ['Expected (SAR)', 'expected_h'], ['Invoiced (SAR)', 'invoiced_h'], ['Payments made (SAR)', 'paid_h'], ['Still to pay (SAR)', 'outstanding_h'], ['Overdue (SAR)', 'overdue_h']].map(([l, k]) => `<tr><td>${l}</td><td class="num"><b>${sar(t[k])}</b></td><td class="num">${sar(prev[k])}</td><td class="num">${prChange(t[k], prev[k])}</td></tr>`).join('')}
  <tr><td>Due periods</td><td class="num" data-noi18n>${t.periods}</td><td class="num" data-noi18n>${prev.periods}</td><td></td></tr><tr><td>Payments recorded</td><td class="num" data-noi18n>${t.payments}</td><td class="num" data-noi18n>${prev.payments}</td><td></td></tr></tbody></table></div></div>`;
const prFigureRows = (t, prev) => [['Expenses falling due', 'expense_h'], ['Expected', 'expected_h'], ['Invoiced', 'invoiced_h'], ['Payments made', 'paid_h'], ['Still to pay', 'outstanding_h'], ['Overdue', 'overdue_h']].map(([l, k]) => [l, sarNum(t[k]), sarNum(prev[k]), sarNum(t[k] - prev[k])]);

async function PayReports(main, _p, query) {
  const tab = PR_TABS.some(([k]) => k === query.tab) ? query.tab : 'weekly';
  const fq = { category_id: query.category_id || '', cost_center_id: query.cost_center_id || '', payee: query.payee || '' };
  const hidden = `<input type="hidden" name="tab" value="${tab}">`;
  if (tab === 'weekly') {
    const r = await GET('/api/pay/weekly?' + qs({ date: query.date || '', ...fq })), w = r.week;
    const step = (n) => `#/pay-reports?${qs({ tab, date: new Date(Date.parse(w.from) + n * 864e5).toISOString().slice(0, 10), ...fq })}`;
    main.innerHTML = head('Payment Reports', `<span>Week</span> <span data-noi18n>${fmtDate(w.from)} – ${fmtDate(w.to)}</span>`, prNav('#/pay-reports') + mailButton('payments-week') + exportBtns()) + `<div class="stack">${prTabs(tab)}
      ${filterForm('prf', prFilters(r, `${hidden}<label class="f">Any day of the week<input class="input" type="date" name="date" value="${esc(query.date || r.today)}" required></label>`))}
      <div class="row no-print"><a class="btn sm" href="${step(-7)}">The week before</a><a class="btn sm" href="${step(7)}">The week after</a></div>${prFiltered(r)}
      ${prFigures(r.totals, r.previous, ['This week', 'The week before'])}
      <div class="card"><div class="card-h"><h2><span>Falling due this week</span> · <span data-noi18n>${r.due.length}</span></h2></div>${r.due.length ? prOccTable(r.due) : '<div class="empty">Nothing falls due this week.</div>'}</div>
      <div class="card"><div class="card-h"><h2><span>Paid this week</span> · <span data-noi18n>${r.settled.length}</span></h2></div>${r.settled.length ? `<div class="tbl-wrap"><table class="t"><thead><tr><th>Paid on</th><th>Payment</th><th>Paid to</th><th>Method</th><th>Reference</th><th class="num">Amount (SAR)</th></tr></thead><tbody>
        ${r.settled.map((x) => `<tr class="click" data-href="#/due-payments/${x.occurrence_id}"><td>${fmtDate(x.paid_date)}</td><td><span data-noi18n>${esc(x.name)}</span><div class="muted code" data-noi18n>${esc(x.code)}</div></td><td data-noi18n>${esc(x.payee || '')}</td><td>${RC_METHOD[x.method] || esc(x.method)}</td><td data-noi18n>${esc(x.reference || '')}</td><td class="num"><b>${sar(x.amount_h)}</b></td></tr>`).join('')}</tbody></table></div>` : '<div class="empty">No payment was recorded in this week.</div>'}</div>
      <div class="card"><div class="card-h"><h2><span>Due this week, still to pay</span> · <span data-noi18n>${r.outstanding.length}</span></h2></div>${r.outstanding.length ? prOccTable(r.outstanding, 'still_h', 'Still to pay (SAR)') : '<div class="empty">Nothing. Everything due this week is paid.</div>'}</div>
      <div class="card"><div class="card-h"><h2><span>Overdue at the end of the week</span> · <span data-noi18n>${r.overdue.length}</span> · <span data-noi18n>SAR ${sar(r.overdue_h)}</span></h2></div>${r.overdue.length ? prOccTable(r.overdue, 'still_h', 'Still to pay (SAR)') : '<div class="empty">Nothing is overdue.</div>'}</div>
      ${prTable('By category', r.by_category, 'category')}${prTable('By cost center', r.by_cost_center, 'cc')}
      <div class="card card-b row"><div class="grow"><b>Bank lines of this week still to match</b><div class="muted"><span data-noi18n>${r.unmatched_bank.count}</span> · <span data-noi18n>SAR ${sar(r.unmatched_bank.amount_h)}</span></div></div><a class="btn no-print" href="#/bank?${qs({ view: 'TO_MATCH', from: w.from, to: w.to })}">Bank Statement</a></div>
      <div class="muted">The week runs from <span>${['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][r.week_start]}</span>. The administrator can change the first day in Settings.</div></div>`;
    wireExport(main, `payments-week-${w.from}`, () => [{ name: 'Week', header: ['Figure', `${w.from} to ${w.to}`, 'Week before', 'Change'], rows: prFigureRows(r.totals, r.previous) }, { name: 'Falling due', header: PR_OCC_HEAD, rows: prOccRows(r.due) },
      { name: 'Paid', header: ['Paid on', 'Reference', 'Payment', 'Paid to', 'Method', 'Bank reference', 'Amount SAR'], rows: r.settled.map((x) => [x.paid_date, x.code, x.name, x.payee || '', x.method, x.reference || '', sarNum(x.amount_h)]) },
      { name: 'Still to pay', header: PR_OCC_HEAD, rows: prOccRows(r.outstanding, 'still_h') }, { name: 'Overdue', header: PR_OCC_HEAD, rows: prOccRows(r.overdue, 'still_h') }, prSheet('By category', r.by_category, 'category'), prSheet('By cost center', r.by_cost_center, 'cc')]);
  } else if (tab === 'monthly') {
    const r = await GET('/api/pay/monthly?' + qs({ month: query.month || '', ...fq }));
    const lab = { labels: ['This month', 'The month before'], compare: true };
    main.innerHTML = head('Payment Reports', monthName(r.month), prNav('#/pay-reports') + exportBtns()) + `<div class="stack">${prTabs(tab)}
      ${filterForm('prf', prFilters(r, `${hidden}<label class="f">Month<input class="input" type="month" name="month" value="${esc(r.month)}" required></label>`))}${prFiltered(r)}
      ${prFigures(r.totals, r.previous, [monthName(r.month), monthName(r.previous_month)])}
      ${r.totals.estimates ? `<div class="note warn"><span data-noi18n>${r.totals.estimates}</span> due period(s) of this month still show an estimate, because the invoice is not recorded yet.</div>` : ''}
      ${prTable('By category', r.by_category, 'category', lab)}${prTable('By cost center', r.by_cost_center, 'cc', lab)}${prTable('Fixed and variable', r.by_type, 'type', lab)}
      <div class="card"><div class="card-h"><h2>Who was paid</h2></div>${r.payees.length ? `<div class="tbl-wrap"><table class="t"><thead><tr><th>Paid to</th><th class="num">Expense of the month (SAR)</th><th class="num">Payments</th><th class="num">Paid in the month (SAR)</th><th>Last payment</th><th class="num">Still to pay (SAR)</th></tr></thead><tbody>
        ${r.payees.map((x) => `<tr><td data-noi18n>${esc(x.payee || '')}</td><td class="num">${sar(x.expense_h)}</td><td class="num" data-noi18n>${x.payments}</td><td class="num"><b>${sar(x.paid_h)}</b></td><td>${x.last_paid ? fmtDate(x.last_paid) : ''}</td><td class="num">${sar(x.outstanding_h)}</td></tr>`).join('')}</tbody></table></div>` : '<div class="empty">Nothing in this month.</div>'}</div></div>`;
    wireExport(main, `payments-month-${r.month}`, () => [{ name: 'Month', header: ['Figure', r.month, r.previous_month, 'Change'], rows: prFigureRows(r.totals, r.previous) }, prSheet('By category', r.by_category, 'category', true), prSheet('By cost center', r.by_cost_center, 'cc', true), prSheet('Fixed and variable', r.by_type, 'type', true),
      { name: 'Who was paid', header: ['Paid to', 'Expense SAR', 'Payments', 'Paid SAR', 'Last payment', 'Still to pay SAR'], rows: r.payees.map((x) => [x.payee || '', sarNum(x.expense_h), x.payments, sarNum(x.paid_h), x.last_paid || '', sarNum(x.outstanding_h)]) }]);
  } else {
    const t = S_today(), m = t.slice(0, 7), y = Number(t.slice(0, 4));
    const iso = (d) => d.toISOString().slice(0, 10), mEnd = (ym) => iso(new Date(Date.UTC(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)), 0)));
    const pm = iso(new Date(Date.UTC(y, Number(m.slice(5)) - 2, 1))).slice(0, 7), ly = `${y - 1}-${m.slice(5)}`;
    const presets = [['Month', 'This month and the month before', `${m}-01`, mEnd(m), `${pm}-01`, mEnd(pm)], ['Year', 'This year and last year', `${y}-01-01`, `${y}-12-31`, `${y - 1}-01-01`, `${y - 1}-12-31`], ['Same', 'This month and the same month last year', `${m}-01`, mEnd(m), `${ly}-01`, mEnd(ly)]];
    const q = { a_from: query.a_from || presets[0][2], a_to: query.a_to || presets[0][3], b_from: query.b_from || presets[0][4], b_to: query.b_to || presets[0][5], group: query.group || 'category', cc_ids: query.cc_ids || '' };
    const r = await GET('/api/pay/compare?' + qs({ ...q, ...fq }));
    const pick = new Set(r.cc_ids.map(String));
    const aL = `<span data-noi18n>${fmtDate(r.a.from)} – ${fmtDate(r.a.to)}</span>`, bL = `<span data-noi18n>${fmtDate(r.b.from)} – ${fmtDate(r.b.to)}</span>`;
    main.innerHTML = head('Payment Reports', 'Two periods side by side', prNav('#/pay-reports') + exportBtns()) + `<div class="stack">${prTabs(tab)}
      <div class="row no-print" style="flex-wrap:wrap">${presets.map(([, l, af, at, bf, bt]) => `<a class="btn sm" href="#/pay-reports?${qs({ tab, a_from: af, a_to: at, b_from: bf, b_to: bt, group: q.group, cc_ids: q.cc_ids, ...fq })}">${l}</a>`).join('')}</div>
      <form class="card card-b stack no-print" id="prc"><div class="form-grid">
        <label class="f">First period from<input class="input" type="date" name="a_from" value="${esc(q.a_from)}" required></label><label class="f">First period to<input class="input" type="date" name="a_to" value="${esc(q.a_to)}" required></label>
        <label class="f">Compared with, from<input class="input" type="date" name="b_from" value="${esc(q.b_from)}" required></label><label class="f">Compared with, to<input class="input" type="date" name="b_to" value="${esc(q.b_to)}" required></label>
        <label class="f">Group by<select class="input" name="group">${opt('category', 'Category', r.group)}${opt('cc', 'Cost center', r.group)}${opt('payee', 'Who is paid', r.group)}${opt('type', 'Fixed and variable', r.group)}</select></label>${prFilters(r)}</div>
        ${r.group === 'cc' && r.options.cost_centers.length ? `<div><div class="k">Only these cost centers (leave all unticked for every one)</div><div class="row" style="flex-wrap:wrap;gap:6px 16px">${r.options.cost_centers.map((c) => `<label class="row" style="gap:6px"><input type="checkbox" class="prcc" value="${c.id}" ${pick.has(String(c.id)) ? 'checked' : ''}><span data-noi18n>${esc(c.code)}</span></label>`).join('')}</div></div>` : ''}
        <div class="row"><div class="grow"></div><button class="btn primary">Show</button></div></form>${prFiltered(r)}
      ${prFigures(r.a, r.b, [aL, bL])}
      ${prTable({ category: 'By category', cc: 'By cost center', payee: 'By who is paid', type: 'Fixed and variable' }[r.group], r.rows, r.group, { compare: true, labels: ['First period', 'Compared with'] })}</div>`;
    $('#prc', main).onsubmit = (e) => { e.preventDefault(); const v = Object.fromEntries(new FormData(e.target)); location.hash = '#/pay-reports?' + qs({ tab, ...v, cc_ids: v.group === 'cc' ? $$('.prcc', main).filter((x) => x.checked).map((x) => x.value).join(',') : '' }); };
    wireExport(main, `payments-compare-${r.a.from}-${r.b.from}`, () => [{ name: 'Compare', header: ['Figure', `${r.a.from} to ${r.a.to}`, `${r.b.from} to ${r.b.to}`, 'Change'], rows: prFigureRows(r.a, r.b) }, prSheet('Breakdown', r.rows, r.group, true)]);
  }
  if ($('#prf', main)) onFilter(main, 'prf', '#/pay-reports');
  clickRows(main);
}
// today's business date as the browser knows it in Riyadh — used only to offer ready-made periods
const S_today = () => new Date(Date.now() + 3 * 3600 * 1000).toISOString().slice(0, 10);

// ───────────────────────── calendar and reminders ─────────────────────────
const PR_STAGE = { overdue: ['Overdue', 'b-REJECTED'], d0: ['Due today', 'b-SUBMITTED'], d1: ['Due tomorrow', 'b-SUBMITTED'], d3: ['Due within 3 days', 'b-ACCEPTED'], d7: ['Due within 7 days', 'b-DRAFT'] };
const PR_DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
function prIcs(rows) {
  const escIcs = (s) => String(s || '').replace(/\\/g, '\\\\').replace(/[,;]/g, (c) => '\\' + c).replace(/\r?\n/g, '\\n');
  const fold = (line) => { const out = []; let s = line; while (s.length > 70) { out.push(s.slice(0, 70)); s = ' ' + s.slice(70); } out.push(s); return out.join('\r\n'); };
  const stamp = new Date().toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z', day = (d) => d.replace(/-/g, ''), next = (d) => new Date(Date.parse(d) + 864e5).toISOString().slice(0, 10);
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//SpicyMeal ERP//Recurring payments//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH'];
  for (const o of rows) lines.push('BEGIN:VEVENT', `UID:${o.code}@spicymeal-wms`, `DTSTAMP:${stamp}`, `DTSTART;VALUE=DATE:${day(o.due_date)}`, `DTEND;VALUE=DATE:${day(next(o.due_date))}`,
    fold(`SUMMARY:${escIcs(`${o.name} — SAR ${sar(o.estimated ? o.payable_h : o.outstanding_h)}${o.estimated ? ' (estimate)' : ''}`)}`), fold(`DESCRIPTION:${escIcs(`${o.code} · ${o.payee || ''}`)}`), 'TRANSP:TRANSPARENT', 'END:VEVENT');
  lines.push('END:VCALENDAR');
  return lines.join('\r\n') + '\r\n';
}
async function PayCalendar(main, _p, query) {
  const r = await GET('/api/pay/calendar?' + qs({ month: query.month || '' })), rm = r.reminders, unread = rm.items.filter((i) => !i.read);
  const shift = (n) => { const d = new Date(`${r.month}-01T00:00:00Z`); d.setUTCMonth(d.getUTCMonth() + n); return d.toISOString().slice(0, 7); };
  const byDay = new Map(); for (const o of r.rows) { if (!byDay.has(o.due_date)) byDay.set(o.due_date, []); byDay.get(o.due_date).push(o); }
  const first = new Date(`${r.from}T00:00:00Z`), lead = (first.getUTCDay() - r.week_start + 7) % 7, days = Number(r.to.slice(8)), cells = [];
  for (let i = 0; i < lead; i++) cells.push(null);
  for (let d = 1; d <= days; d++) cells.push(`${r.month}-${String(d).padStart(2, '0')}`);
  while (cells.length % 7) cells.push(null);
  const chip = (o) => `<a class="cal-chip ${o.status === 'PAID' ? 'paid' : o.overdue ? 'late' : o.estimated ? 'est' : ''}" href="#/due-payments/${o.id}" title="${esc(o.payee || '')}"><span data-noi18n>${esc(o.name)}</span><b data-noi18n>${sar(o.status === 'PAID' ? o.paid_h : o.payable_h)}</b></a>`;
  const weeks = []; for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  const sum = (f) => r.rows.filter(f).reduce((a, o) => a + (o.status === 'PAID' ? o.paid_h : o.outstanding_h || (o.estimated ? o.payable_h : 0)), 0);
  main.innerHTML = head('Payment Calendar', monthName(r.month), prNav('#/pay-calendar') + '<button class="btn" id="ics">Calendar file</button>' + exportBtns()) + `<div class="stack">
    <div class="card" id="rem"><div class="card-h"><h2><span>Reminders</span>${unread.length ? ` <span class="badge count" data-noi18n>${unread.length}</span>` : ''}</h2>${unread.length ? '<button class="btn sm no-print" id="remall">Mark all as seen</button>' : ''}</div>
      ${rm.items.length ? `<div class="tbl-wrap"><table class="t"><thead><tr><th>Reminder</th><th>Due</th><th>Payment</th><th>Paid to</th><th class="num">Still to pay (SAR)</th><th></th></tr></thead><tbody>
        ${rm.items.map((i) => `<tr class="click ${i.read ? 'muted' : ''}" data-href="#/due-payments/${i.id}"><td><span class="badge ${PR_STAGE[i.stage][1]}">${PR_STAGE[i.stage][0]}</span></td><td>${fmtDate(i.due_date)}${i.days < 0 ? `<div class="neg"><span data-noi18n>${-i.days}</span> day(s) late</div>` : ''}</td>
          <td><span data-noi18n>${esc(i.name)}</span><div class="muted code" data-noi18n>${esc(i.code)}</div></td><td data-noi18n>${esc(i.payee || '')}</td><td class="num"><b>${sar(i.estimated ? i.payable_h : i.outstanding_h)}</b>${i.estimated ? '<div class="muted">estimate</div>' : ''}</td>
          <td class="no-print">${i.read ? '<span class="muted">Seen</span>' : `<button class="btn sm" data-seen="${i.id}" data-stage="${i.stage}">Seen</button>`}</td></tr>`).join('')}</tbody></table></div>` : '<div class="empty">No reminders right now.</div>'}
      <div class="card-b muted">Reminders show here and on the home page for everyone in accounts. They stay until the payment is made or you mark them as seen. Nothing is sent by e-mail, SMS or WhatsApp.</div></div>
    <div class="row no-print"><a class="btn" href="#/pay-calendar?month=${shift(-1)}">The month before</a><a class="btn" href="#/pay-calendar?month=${r.today.slice(0, 7)}">This month</a><a class="btn" href="#/pay-calendar?month=${shift(1)}">The month after</a><div class="grow"></div>
      <span class="muted"><span class="cal-key"></span> <span>To pay</span> · <span class="cal-key late"></span> <span>Overdue</span> · <span class="cal-key est"></span> <span>Estimate</span> · <span class="cal-key paid"></span> <span>Paid</span></span></div>
    <div class="tiles"><div class="card tile money-t"><div class="v">${sar(sum((o) => o.status !== 'PAID'))}</div><div class="l">Still to pay this month (SAR)</div></div><div class="card tile money-t"><div class="v">${sar(sum((o) => o.status === 'PAID'))}</div><div class="l">Paid this month (SAR)</div></div>
      <a class="card tile money-t ${r.overdue.length ? 'hot' : ''}" href="#/due-payments?view=OVERDUE"><div class="v">${sar(r.overdue.reduce((a, o) => a + o.outstanding_h, 0))}</div><div class="l"><span>Overdue, all months (SAR)</span> · <span data-noi18n>${r.overdue.length}</span></div></a></div>
    <div class="card"><div class="tbl-wrap"><table class="cal"><thead><tr>${[0, 1, 2, 3, 4, 5, 6].map((i) => `<th>${PR_DAYS[(r.week_start + i) % 7]}</th>`).join('')}</tr></thead><tbody>
      ${weeks.map((w) => `<tr>${w.map((d) => (d ? `<td class="${d === r.today ? 'today' : ''}"><div class="cal-n" data-noi18n>${Number(d.slice(8))}</div>${(byDay.get(d) || []).map(chip).join('')}</td>` : '<td class="off"></td>')).join('')}</tr>`).join('')}</tbody></table></div></div></div>`;
  clickRows(main);
  wireExport(main, `payment-calendar-${r.month}`, () => [{ name: 'Calendar', header: ['Due', 'Reference', 'Payment', 'Paid to', 'Status', 'Amount SAR', 'Paid SAR', 'Still to pay SAR', 'Estimate'], rows: r.rows.map((o) => [o.due_date, o.code, o.name, o.payee || '', RC_STATUS[o.status][0], sarNum(o.payable_h), sarNum(o.paid_h), sarNum(o.outstanding_h), o.estimated ? 'Yes' : '']) }]);
  const seen = async (body) => { try { await api('POST', '/api/pay/reminders/read', body); router(); } catch (err) { toast(err.message, true); } };
  $$('[data-seen]', main).forEach((b) => { b.onclick = (e) => { e.stopPropagation(); seen({ occurrence_id: Number(b.dataset.seen), stage: b.dataset.stage }); }; });
  const all = $('#remall', main); if (all) all.onclick = () => seen({ all: true });
  $('#ics', main).onclick = async () => {
    try {
      const to = new Date(Date.parse(r.today) + 180 * 864e5).toISOString().slice(0, 10), up = await GET('/api/pay/calendar?' + qs({ from: r.today, to }));
      const rows = [...up.overdue, ...up.rows.filter((o) => o.status !== 'PAID')];
      if (!rows.length) return toast('Nothing is due in the next 6 months', true);
      const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([prIcs(rows)], { type: 'text/calendar' })); a.download = `spicymeal-payments-${r.today}.ics`; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
      toast('Calendar file downloaded');
    } catch (err) { toast(err.message, true); }
  };
}

// ───────────────────────── alerts ─────────────────────────
const PR_ALERT = { NOT_SETTLED: 'Overdue and not paid', MISSING_INVOICE: 'Invoice not recorded', REPEATED_INVOICE: 'Invoice number used more than once', DIFFERS_FROM_FIXED: 'Invoice differs from the fixed amount', SPLIT_MISMATCH: 'Split does not match the amount', ABOVE_AVERAGE: 'Higher than usual', COST_CENTER_HIGH: 'Cost center higher than usual' };
function prAlertWhy(a) {
  const n = (v) => `<b data-noi18n>${v}</b>`, money = (h) => n(`SAR ${sar(h)}`);
  switch (a.kind) {
    case 'NOT_SETTLED': return `<span>Due</span> ${n(a.days)} <span>day(s) ago.</span> ${money(a.diff_h)} <span>is still to pay.</span>`;
    case 'MISSING_INVOICE': return `<span>The due date has passed and this period still has no invoice.</span> <span>The usual amount is</span> ${money(a.compare_h)}.`;
    case 'REPEATED_INVOICE': return `<span>Invoice number</span> ${n(esc(a.invoice_no))} <span>is also on</span> ${n(esc(a.others))}.${a.accepted ? ` <span>The CFO accepted it:</span> <span data-noi18n>${esc(a.accepted)}</span>` : ''}`;
    case 'DIFFERS_FROM_FIXED': return `<span>The invoice is</span> ${money(a.amount_h)}<span>; the fixed amount is</span> ${money(a.compare_h)}.`;
    case 'SPLIT_MISMATCH': return `<span>The cost-center split adds up to</span> ${money(a.compare_h)}<span>, but the amount is</span> ${money(a.amount_h)}. <span>Change the split on the due payment so it adds up.</span>`;
    case 'ABOVE_AVERAGE': return `${money(a.amount_h)} <span>against an average of</span> ${money(a.compare_h)} <span>over the last</span> ${n(a.periods)} <span>invoiced period(s)</span> — ${n(`+${a.pct}%`)}.`;
    default: return `${money(a.amount_h)} <span>so far this month against an average of</span> ${money(a.compare_h)} <span>in the months before</span> — ${n(`+${a.pct}%`)}.`;
  }
}
async function PayAlerts(main) {
  const r = await GET('/api/pay/alerts');
  const row = (a) => `<tr class="${a.occurrence_id ? 'click' : ''}" ${a.occurrence_id ? `data-href="#/due-payments/${a.occurrence_id}"` : ''}><td><b>${PR_ALERT[a.kind]}</b><div>${a.certainty === 'FACT' ? '<span class="badge b-SUBMITTED">From the records</span>' : '<span class="badge b-DRAFT">Worth a look</span>'}</div></td>
    <td>${a.occurrence_id ? `<span data-noi18n>${esc(a.name)}</span><div class="muted code" data-noi18n>${esc(a.code)}</div>` : monthName(a.month)}</td><td data-noi18n>${esc(a.payee || '')}</td><td data-noi18n>${esc(a.cost_centers || '')}</td><td>${fmtDate(a.date)}</td>
    <td class="num">${a.diff_h == null ? '' : `<b data-noi18n>${a.diff_h > 0 ? '+' : '−'}${sar(Math.abs(a.diff_h))}</b>`}</td><td>${prAlertWhy(a)}</td></tr>`;
  main.innerHTML = head('Expense Alerts', 'Things in the recurring payments that deserve a look', prNav('#/pay-alerts') + exportBtns()) + `<div class="stack">
    <div class="tiles"><div class="card tile ${r.facts ? 'hot' : ''}"><div class="v">${r.facts}</div><div class="l">From the records</div></div><div class="card tile"><div class="v">${r.possible}</div><div class="l">Worth a look</div></div></div>
    <div class="note"><b>How to read this.</b> <span>“From the records” is something the system knows for certain, such as a payment that is late. “Worth a look” is an amount that is unusual next to its own history. Unusual does not mean wrong — it only means someone should check.</span></div>
    <div class="card">${r.alerts.length ? `<div class="tbl-wrap"><table class="t"><thead><tr><th>What</th><th>Payment</th><th>Paid to</th><th>Cost center</th><th>Date</th><th class="num">Difference (SAR)</th><th>Why it is listed</th></tr></thead><tbody>${r.alerts.map(row).join('')}</tbody></table></div>` : '<div class="empty">Nothing to report.</div>'}</div>
    <div class="muted"><span>“Higher than usual” means at least</span> <span data-noi18n>${r.rules.jump_pct}%</span> <span>and</span> <span data-noi18n>SAR ${sar(r.rules.jump_min_h)}</span> <span>above the average of the earlier invoiced periods of the same payment. For a cost center: at least</span> <span data-noi18n>${r.rules.cc_pct}%</span> <span>and</span> <span data-noi18n>SAR ${sar(r.rules.cc_min_h)}</span> <span>above its average of the last three months.</span></div></div>`;
  clickRows(main);
  wireExport(main, `expense-alerts-${r.today}`, () => [{ name: 'Alerts', header: ['What', 'Certain', 'Reference', 'Payment', 'Paid to', 'Cost center', 'Date', 'Amount SAR', 'Compared with SAR', 'Difference SAR'],
    rows: r.alerts.map((a) => [PR_ALERT[a.kind], a.certainty === 'FACT' ? 'From the records' : 'Worth a look', a.code || '', a.name || '', a.payee || '', a.cost_centers || '', a.date, sarNum(a.amount_h), sarNum(a.compare_h), sarNum(a.diff_h)]) }]);
}
