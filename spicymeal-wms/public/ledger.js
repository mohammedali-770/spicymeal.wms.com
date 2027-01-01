'use strict';
/* SpicyMeal ERP — the books: financial statements, the journal, manual journals, the chart of accounts,
   the books settings, bank lines to book and the books check before closing a month.
   Every figure comes from the server, which keeps the books up to date from the records themselves
   (deliveries, branch orders, counts, payments, bank lines, petty cash, customer invoices, assets…).
   Petty cash, customers, fixed assets, the VAT return and the profit plan are in bookkeeping.js. */

const accName = (a) => (a ? (LANG === 'ar' && a.name_ar ? a.name_ar : a.name_en) || '' : '');
const accLabel = (a) => (a ? `${a.code ? `${a.code} · ` : ''}${accName(a)}` : '');
// a signed amount the way accountants write it: credits / negatives in brackets
const amt = (h) => (h == null ? '—' : h < 0 ? `<span class="neg" data-noi18n>(${sar(-h)})</span>` : `<span data-noi18n>${sar(h)}</span>`);
const amtOrBlank = (h) => (h ? amt(h) : '<span class="muted">—</span>');
const drCr = (h) => [h > 0 ? h : 0, h < 0 ? -h : 0];
const TYPE_LABEL = { ASSET: 'Asset', LIABILITY: 'Liability', EQUITY: 'Equity', INCOME: 'Income', COST: 'Cost of sales', EXPENSE: 'Expense' };
const GRP_LABEL = { CASH: 'Cash and bank', RECEIVABLE: 'Receivables', INVENTORY: 'Stock', OTHER_CURRENT_ASSET: 'Other current assets', FIXED_ASSET: 'Fixed assets', ACC_DEPR: 'Accumulated depreciation', OTHER_ASSET: 'Other assets',
  PAYABLE: 'Payables', TAX: 'Taxes', OTHER_CURRENT_LIABILITY: 'Other current liabilities', LONG_TERM_LIABILITY: 'Long-term liabilities', CAPITAL: 'Capital', RESERVES: 'Reserves', RETAINED: 'Retained earnings', OWNER: "Owner's account", OPENING: 'Opening balances',
  SALES: 'Sales', OTHER_INCOME: 'Other income', COGS: 'Cost of sales', OPEX: 'Operating expenses', DEPRECIATION: 'Depreciation', FINANCE: 'Finance costs', ZAKAT: 'Zakat' };
const GL_KIND_LABEL = { AUTO: 'Automatic', MANUAL: 'Manual journal', OPENING: 'Opening balance' };
const canBook = () => isAcc() || isCfo();
const bkOpts = () => GET('/api/gl/options');
const accOptions = (accounts, cur, filter = () => true, blank = '') => `${blank ? `<option value="">${esc(tr(blank))}</option>` : ''}${accounts.filter((a) => (a.active || String(a.id) === String(cur)) && filter(a)).map((a) => opt(a.id, accLabel(a), cur)).join('')}`;
const branchOptions = (branches, cur, blank = 'All branches', extra = []) => `<option value="">${esc(tr(blank))}</option>${extra.map(([v, l]) => opt(v, tr(l), cur)).join('')}${branches.map((b) => opt(b.id, b.branch_name, cur)).join('')}`;
const accLink = (r, from, to, extra = '') => (r.account_id ? `<a href="#/gl-account?${qs({ account_id: r.account_id, from, to })}${extra}" data-noi18n>${esc(accLabel(r))}</a>` : `<i data-noi18n>${esc(accName(r))}</i>`);
const salesNote = (on) => (on ? '' : '<div class="note no-print"><span>Sales are not in the books yet: they will come from the tills (LazyWait) once that link is set up. Until then the figures show costs and expenses only.</span></div>');
const plPct = (part, whole) => (whole ? `<span class="muted" data-noi18n>${((part * 100) / whole).toFixed(1)}%</span>` : '');
const firstOfMonth = (d) => `${d.slice(0, 7)}-01`;
const periodFields = (q, from, to) => `<label class="f">From<input class="input" type="date" name="from" value="${esc(from)}" required></label><label class="f">To<input class="input" type="date" name="to" value="${esc(to)}" required></label>`;
async function refreshBooks(btn) {
  await busy(btn, async () => { await api('POST', '/api/gl/refresh'); toast('The books are up to date'); router(); });
}
const refreshBtn = () => (canBook() ? '<button class="btn" id="bk-refresh" type="button">Bring the books up to date</button>' : '');
const wireRefresh = (main) => { const b = $('#bk-refresh', main); if (b) b.onclick = () => refreshBooks(b); };

// Where an automatic entry came from, as a link to that record (when there is a screen for it).
// the address of the record behind an automatic entry, or '' when this login has no screen for it
function sourceLink(e) { const h = sourceHref(e); return hasScreen(h) ? h : ''; }
function sourceHref(e) {
  if (e.journal_id) return `#/journals/${e.journal_id}`;
  const [k, a] = String(e.source || '').split(':');
  return ({ SOI: '#/opening-balances', SR: `#/invoices/${a}`, PRV: `#/requests/${a}`, PRP: `#/requests/${a}`, MJ: `#/maintenance/${a}`, MP: '#/maint-costs', RO: `#/due-payments/${a}`, ROS: `#/due-payments/${a}`, RPO: `#/recurring/${a}`, RPS: `#/recurring/${a}`, BL: `#/bank/lines/${a}`, PC: '#/petty',
    CI: `#/cust-invoices/${a}`, CR: '#/receivables?tab=receipts', CF: '#/receivables?tab=receipts', FAA: `#/fixed-assets/${a}`, FAX: `#/fixed-assets/${a}`, FAD: '#/fixed-assets', VATS: '#/vat', VATP: '#/vat', LWD: '#/lazywait', LWC: '#/lazywait?tab=closings',
    GI: '#/summary', BSM: '#/branch-stock', BW: '#/branch-stock?tab=waste', BT: '#/branch-stock?tab=transfers', BTL: '#/branch-stock?tab=transfers', SC: '#/inventory', SCO: '#/inventory', PB: '#/yield', ADJ: '#/losses', RS: '#/losses', RV: '#/costs' })[k] || '';
}
const SOURCE_LABEL = { SOI: 'Supplier opening balance', SR: 'Supplier delivery', GI: 'Branch orders', RS: 'Receiving difference', SC: 'Stock count', SCO: 'Opening stock count', ADJ: 'Write-off or return', PB: 'Production', RV: 'Cost price change',
  BW: 'Branch waste', BT: 'Branch transfer', BTL: 'Stock lost between branches', BSM: 'Branch shelf stock', PRV: 'VAT on a payment request', PRP: 'Supplier payment', MJ: 'Maintenance bill', MP: 'Maintenance parts', RO: 'Recurring bill', ROS: 'Month of a bill paid ahead', RPO: 'Paid before the books started', RPS: 'Month of a bill paid ahead', ROP: 'Recurring payment', ROPX: 'Payment reversed',
  BL: 'Bank line', PC: 'Petty cash', CI: 'Customer invoice', CR: 'Money received', CF: 'Money paid back to a customer', FAA: 'Asset bought', FAD: 'Depreciation', FAX: 'Asset sold or written off', VATS: 'VAT return filed', VATP: 'VAT paid' };
const sourceLabel = (e) => (e.journal_id || e.kind !== 'AUTO' ? GL_KIND_LABEL[e.kind] : SOURCE_LABEL[String(e.source || '').split(':')[0]] || 'Automatic');

// ───────────────────────── books dashboard ─────────────────────────
async function BooksHome(main) {
  const r = await GET('/api/gl/dashboard');
  const k = r.kpi, tm = r.this_month, lm = r.last_month;
  const tile = (v, l, href, hot) => (hasScreen(href) ? `<a class="card tile money-t ${hot ? 'hot' : ''}" href="${href}"><div class="v">${v}</div><div class="l">${l}</div></a>` : `<div class="card tile money-t ${hot ? 'hot' : ''}"><div class="v">${v}</div><div class="l">${l}</div></div>`);
  main.innerHTML = head('Books Dashboard', `<span>Worked out from the books</span> · <span data-noi18n>${fmtDate(r.today)}</span>`, `${refreshBtn()}<a class="btn primary" href="#/balance-sheet">Balance Sheet</a><a class="btn" href="#/profit-loss">Profit &amp; Loss</a>`) + `<div class="stack">
    ${salesNote(r.sales_link)}
    <div class="tiles">
      ${tile(amt(k.cash_h), 'Cash and bank (SAR)', '#/cash-flow', k.cash_h < 0)}
      ${tile(amt(k.receivables_h), 'Customers owe us (SAR)', '#/receivables')}
      ${tile(amt(k.payables_h), 'We owe suppliers (SAR)', '#/parties')}
      ${tile(amt(k.vat_h), k.vat_h < 0 ? 'VAT to reclaim (SAR)' : 'VAT to pay (SAR)', '#/vat')}
      ${tile(amt(k.stock_h), 'Stock (SAR)', '#/stock-value')}
      ${tile(amt(k.fixed_assets_h), 'Fixed assets, after depreciation (SAR)', '#/fixed-assets')}
      ${tile(amt(k.equity_h), 'Equity (SAR)', '#/balance-sheet')}
      ${k.clearing_h ? tile(amt(-k.clearing_h), 'Paid from a bank the books do not know (SAR)', '#/gl-mappings', true) : ''}
      ${r.pending.journals ? tile(r.pending.journals, 'Journals waiting for the CFO', '#/journals?status=PENDING', true) : ''}
      ${r.pending.petty ? tile(r.pending.petty, 'Petty cash waiting for accounts', '#/petty?status=PENDING', true) : ''}
      ${r.health ? tile(r.health.open ? r.health.open : '✓', `<span>Books check</span> · <span>${monthName(r.health.month)}</span>`, `#/books-check?month=${r.health.month}`, r.health.open > 0) : ''}
    </div>
    <div class="grid2">
      <div class="card"><div class="card-h"><h2>This month and last month</h2></div><div class="tbl-wrap"><table class="t"><thead><tr><th></th><th class="num">${esc(monthName(tm.month))}</th><th class="num">${esc(monthName(lm.month))}</th></tr></thead><tbody>
        ${[['Sales', 'sales_h'], ['Other income', 'other_income_h'], ['Cost of sales', 'cost_h'], ['Expenses', 'expenses_h']].map(([l, f]) => `<tr><td>${l}</td><td class="num">${amt(tm[f])}</td><td class="num">${amt(lm[f])}</td></tr>`).join('')}
        <tr class="total"><td><b>Result</b></td><td class="num"><b>${amt(tm.profit_h)}</b></td><td class="num"><b>${amt(lm.profit_h)}</b></td></tr></tbody></table></div></div>
      <div class="card"><div class="card-h"><h2>Biggest costs this month</h2></div>${r.top_costs.length ? `<div class="tbl-wrap"><table class="t"><tbody>
        ${r.top_costs.map((c) => `<tr><td>${accLink({ ...c, account_id: c.id }, firstOfMonth(r.today), r.today)}</td><td class="num">${amt(c.s)}</td></tr>`).join('')}</tbody></table></div>` : '<div class="empty">No costs booked this month yet.</div>'}</div>
    </div>
    <div class="card"><div class="card-h"><h2>The last 12 months</h2><span class="muted no-print">Point at a month to see its numbers; click it to open its Profit &amp; Loss.</span></div><div class="card-b"><div id="bk-trend"></div></div><div class="tbl-wrap"><table class="t"><thead><tr><th>Month</th><th class="num">Income (SAR)</th><th class="num">Costs and expenses (SAR)</th><th class="num">Result (SAR)</th></tr></thead><tbody>
      ${r.trend.map((m) => `<tr class="click" data-href="#/profit-loss?${qs({ from: `${m.month}-01`, to: monthEndC(m.month) })}"><td>${esc(monthName(m.month))}</td><td class="num">${amt(m.sales_h + m.other_income_h)}</td><td class="num">${amt(m.cost_h + m.expenses_h)}</td><td class="num"><b>${amt(m.profit_h)}</b></td></tr>`).join('')}</tbody></table></div></div>
    <div class="card"><div class="card-h"><h2>Cash and bank accounts</h2><a class="btn sm" href="#/cash-flow">Cash Flow</a></div>${r.cash.length ? `<div class="tbl-wrap"><table class="t"><tbody>
      ${r.cash.map((c) => `<tr><td>${accLink(c, firstOfMonth(r.today), r.today)}</td><td class="num"><b>${amt(c.balance_h)}</b></td></tr>`).join('')}</tbody></table></div>` : '<div class="empty">No money recorded in any bank or cash account yet.</div>'}</div>
    <div class="muted"><span>The books are kept up to date by themselves from every record in the system. Closed months never change; anything changed later is booked as a correction in the first open month.</span></div>
  </div>`;
  wireRefresh(main);
  clickRows(main);
  vizColumns($('#bk-trend', main), { label: 'The last 12 months',
    cats: r.trend.map((m, i) => { const t = vizMonth(m.month, i === 0 || m.month.endsWith('-01')); return { label: t.full, short: t.short, href: `#/profit-loss?${qs({ from: `${m.month}-01`, to: monthEndC(m.month) })}` }; }),
    bars: [{ name: 'Income', values: r.trend.map((m) => (m.sales_h + m.other_income_h) / 100) }, { name: 'Costs and expenses', values: r.trend.map((m) => (m.cost_h + m.expenses_h) / 100) }],
    line: { name: 'Result', values: r.trend.map((m) => m.profit_h / 100) } });
}

// ───────────────────────── balance sheet ─────────────────────────
async function BalanceSheet(main, _p, q) {
  const r = await GET('/api/gl/balance-sheet?' + qs({ date: q.date || '', compare_date: q.compare_date || '' }));
  const two = r.dates.length > 1, d0 = r.dates[0];
  const cols = `<th class="num" data-noi18n>${fmtDate(d0)}</th>${two ? `<th class="num" data-noi18n>${fmtDate(r.dates[1])}</th>` : ''}`;
  const vals = (arr, bold) => arr.map((v) => `<td class="num">${bold ? `<b>${amt(v)}</b>` : amt(v)}</td>`).join('');
  const section = (s) => `<tr class="sec"><td colspan="${two ? 3 : 2}"><b>${s.label}</b></td></tr>
    ${s.rows.length ? s.rows.map((x) => `<tr><td style="padding-inline-start:22px">${accLink(x, firstOfMonth(d0), d0)}${x.virtual ? ' <span class="muted">(worked out)</span>' : ''}</td>${vals(x.values)}</tr>`).join('') : `<tr><td class="muted" style="padding-inline-start:22px" colspan="${two ? 3 : 2}">Nothing</td></tr>`}
    <tr class="total"><td><span>Total ${s.label.toLowerCase()}</span></td>${vals(s.totals, true)}</tr>`;
  const sec = (side) => r.sections.filter((s) => s.side === side);
  const off = r.totals.difference_h.some((v) => v);
  main.innerHTML = head('Balance Sheet', `<span>What the company owns and owes on</span> <span data-noi18n>${fmtDate(d0)}</span>`, refreshBtn() + exportBtns()) + `<div class="stack">
    ${filterForm('bsf', `<label class="f">On<input class="input" type="date" name="date" value="${esc(d0)}" required></label><label class="f">Compare with<input class="input" type="date" name="compare_date" value="${esc(q.compare_date || '')}"></label>`)}
    ${off ? `<div class="note bad"><span>The balance sheet does not balance by</span> <b data-noi18n>${sar(Math.abs(r.totals.difference_h[0]))}</b>. <span>Bring the books up to date; if it stays, tell the system administrator.</span></div>` : ''}
    <div class="card doc"><div class="print-only">${docHead({}, 'Balance Sheet', `<div data-noi18n>${fmtDate(d0)}</div>`)}</div><div class="tbl-wrap"><table class="t"><thead><tr><th></th>${cols}</tr></thead><tbody>
      ${sec('A').map(section).join('')}
      <tr class="total"><td><b>Total assets</b></td>${vals(r.totals.assets_h, true)}</tr>
      <tr><td colspan="${two ? 3 : 2}">&nbsp;</td></tr>
      ${sec('L').map(section).join('')}
      <tr class="total"><td><b>Total liabilities</b></td>${vals(r.totals.liabilities_h, true)}</tr>
      ${sec('E').map(section).join('')}
      <tr class="total"><td><b>Total liabilities and equity</b></td>${vals(r.totals.liabilities_h.map((v, i) => v + r.totals.equity_h[i]), true)}</tr>
    </tbody></table></div></div>
    <div class="muted"><span>The financial year starts on</span> <span data-noi18n>${fmtDate(r.fy_start)}</span>. <span>Profit of earlier years is carried into equity by itself: there is no year-end closing entry to make.</span></div></div>`;
  onFilter(main, 'bsf', '#/balance-sheet');
  wireRefresh(main);
  wireExport(main, `balance-sheet-${d0}`, () => [{ name: 'Balance sheet', header: ['Section', 'Code', 'Account', ...r.dates.map((d) => `SAR ${d}`)],
    rows: r.sections.flatMap((s) => [...s.rows.map((x) => [s.label, x.code, accName(x), ...x.values.map(sarNum)]), [s.label, '', `Total ${s.label.toLowerCase()}`, ...s.totals.map(sarNum)]])
      .concat([['', '', 'Total assets', ...r.totals.assets_h.map(sarNum)], ['', '', 'Total liabilities', ...r.totals.liabilities_h.map(sarNum)], ['', '', 'Total equity', ...r.totals.equity_h.map(sarNum)]]) }]);
}

// ───────────────────────── profit and loss ─────────────────────────
const PL_ORDER = [['SALES'], ['COGS'], ['=', 'gross_profit', 'Gross profit'], ['OPEX'], ['DEPRECIATION'], ['=', 'operating_profit', 'Operating profit'], ['OTHER_INCOME'], ['FINANCE'], ['=', 'before_zakat', 'Profit before zakat'], ['ZAKAT'], ['=', 'net_profit', 'Net profit']];
async function ProfitLoss(main, _p, q) {
  const t = state.me.today;
  const from = q.from || firstOfMonth(t), to = q.to || t;
  const [r, o] = await Promise.all([GET('/api/gl/profit-loss?' + qs({ from, to, by: q.by || '', compare: q.compare || '', branch_id: q.branch_id || '' })), bkOpts()]);
  const n = r.columns.length, single = !r.by;
  const showPct = single && n === 1 && r.sales_link; // a share of sales only means something once the till sales are in the books
  const sales = r.sections.find((s) => s.key === 'SALES').totals;
  const colHead = r.columns.map((c) => `<th class="num">${c.key === 'none' ? esc(c.label) : r.by === 'month' ? `<span>${esc(monthName(c.label))}</span>` : `<span data-noi18n>${esc(r.by === 'branch' ? c.label : `${fmtDate(c.from)} – ${fmtDate(c.to)}`)}</span>`}</th>`).join('');
  const sh = (v, i) => (showPct ? `<td class="num">${plPct(v, sales[i])}</td>` : '');
  const body = PL_ORDER.map((p) => {
    if (p[0] === '=') return `<tr class="total"><td><b>${p[2]}</b></td>${r.lines[p[1]].map((v, i) => `<td class="num"><b>${amt(v)}</b></td>${sh(v, i)}`).join('')}${n === 2 && single ? `<td class="num">${amt(r.lines[p[1]][0] - r.lines[p[1]][1])}</td>` : ''}</tr>`;
    const s = r.sections.find((x) => x.key === p[0]);
    if (!s.rows.length && !['SALES', 'COGS', 'OPEX'].includes(s.key)) return '';
    return `<tr class="sec"><td colspan="${n + 2}"><b>${s.label}</b></td></tr>${s.rows.map((x) => `<tr><td style="padding-inline-start:22px">${accLink(x, from, to)}</td>${x.values.map((v, i) => `<td class="num">${amtOrBlank(v)}</td>${sh(v, i)}`).join('')}${n === 2 && single ? `<td class="num">${amtOrBlank(x.values[0] - x.values[1])}</td>` : ''}</tr>`).join('')}
      <tr class="sub"><td><span>Total ${s.label.toLowerCase()}</span></td>${s.totals.map((v, i) => `<td class="num">${amt(v)}</td>${sh(v, i)}`).join('')}${n === 2 && single ? `<td class="num">${amt(s.totals[0] - s.totals[1])}</td>` : ''}</tr>`;
  }).join('');
  main.innerHTML = head('Profit & Loss', `<span data-noi18n>${fmtDate(from)} – ${fmtDate(to)}</span>`, refreshBtn() + mailButton('profit-loss') + exportBtns()) + `<div class="stack">
    ${filterForm('plf', `${periodFields(q, from, to)}
      <label class="f">Show<select class="input" name="by">${opt('', tr('One column'), q.by)}${opt('month', tr('Month by month'), q.by)}${opt('branch', tr('Branch by branch'), q.by)}</select></label>
      <label class="f">Compare with<select class="input" name="compare">${opt('', tr('Nothing'), q.compare)}${opt('previous', tr('The period before'), q.compare)}${opt('last_year', tr('The same period last year'), q.compare)}</select></label>
      <label class="f">Branch<select class="input" name="branch_id" data-noi18n>${branchOptions(o.branches, q.branch_id, 'All branches', [['none', 'Head office and not by branch']])}</select></label>`)}
    ${salesNote(r.sales_link)}
    ${!single && n > 1 ? `<div class="card no-print"><div class="card-h"><h2>${r.by === 'month' ? 'Income, costs and net profit by month' : 'Income, costs and net profit by branch'}</h2></div><div class="card-b"><div id="pl-viz"></div></div></div>` : ''}
    <div class="card doc"><div class="print-only">${docHead({}, 'Profit & Loss', `<div data-noi18n>${fmtDate(from)} – ${fmtDate(to)}</div>`)}</div><div class="tbl-wrap"><table class="t"><thead><tr><th></th>${showPct ? r.columns.map(() => '<th class="num">SAR</th><th class="num">% of sales</th>').join('') : single && n === 1 ? '<th class="num">SAR</th>' : colHead}${n === 2 && single ? '<th class="num">Change</th>' : ''}</tr></thead><tbody>${body}</tbody></table></div></div>
    <div class="muted"><span>Every amount opens the account's statement for the period.</span> <span>The cost of food is booked when the warehouse accepts a branch's order; the month-end branch count moves what is still on the shelves back into stock.</span></div></div>`;
  onFilter(main, 'plf', '#/profit-loss');
  wireRefresh(main);
  if (!single && n > 1) {
    const inc = r.columns.map((_, i) => r.sections.filter((s) => ['SALES', 'OTHER_INCOME'].includes(s.key)).reduce((t, s) => t + s.totals[i], 0));
    vizColumns($('#pl-viz', main), { label: r.by === 'month' ? 'Income, costs and net profit by month' : 'Income, costs and net profit by branch',
      cats: r.columns.map((c, i) => {
        const t = r.by === 'month' ? vizMonth(c.key, i === 0 || c.key.endsWith('-01')) : { full: tr(c.label), short: tr(c.label).length > 14 ? tr(c.label).slice(0, 13) + '…' : tr(c.label) };
        return { label: t.full, short: t.short, href: `#/profit-loss?${qs({ from: c.from, to: c.to, branch_id: r.by === 'branch' ? c.branch_id : q.branch_id || '' })}` };
      }),
      bars: [{ name: 'Income', values: inc.map((v) => v / 100) }, { name: 'Costs and expenses', values: inc.map((v, i) => (v - r.lines.net_profit[i]) / 100) }],
      line: { name: 'Net profit', values: r.lines.net_profit.map((v) => v / 100) } });
  }
  wireExport(main, `profit-loss-${from}-${to}`, () => [{ name: 'Profit and loss', header: ['Section', 'Code', 'Account', ...r.columns.map((c) => c.label)],
    rows: PL_ORDER.flatMap((p) => (p[0] === '=' ? [['', '', p[2], ...r.lines[p[1]].map(sarNum)]] : (() => { const s = r.sections.find((x) => x.key === p[0]); return [...s.rows.map((x) => [s.label, x.code, accName(x), ...x.values.map(sarNum)]), [s.label, '', `Total ${s.label.toLowerCase()}`, ...s.totals.map(sarNum)]]; })())) }]);
}

// ───────────────────────── cash flow ─────────────────────────
const CF_GROUP = { OPERATING: 'From running the business', INVESTING: 'From equipment and other assets', FINANCING: 'From owners and loans' };
async function CashFlow(main, _p, q) {
  const t = state.me.today, from = q.from || firstOfMonth(t), to = q.to || t;
  const r = await GET('/api/gl/cash-flow?' + qs({ from, to }));
  main.innerHTML = head('Cash Flow', `<span>Where the money came from and went</span> · <span data-noi18n>${fmtDate(from)} – ${fmtDate(to)}</span>`, refreshBtn() + exportBtns()) + `<div class="stack">
    ${filterForm('cff', periodFields(q, from, to))}
    ${salesNote(true)}
    <div class="card doc"><div class="tbl-wrap"><table class="t"><tbody>
      <tr class="total"><td><b>Cash and bank at the start</b></td><td class="num"><b>${amt(r.opening_h)}</b></td></tr>
      ${r.opening_entries_h ? `<tr><td>Opening balances entered in the period</td><td class="num">${amt(r.opening_entries_h)}</td></tr>` : ''}
      ${r.groups.map((g) => `<tr class="sec"><td colspan="2"><b>${CF_GROUP[g.key]}</b></td></tr>${g.rows.length ? g.rows.map((x) => `<tr><td style="padding-inline-start:22px">${esc(x.label)}</td><td class="num">${amt(x.amount_h)}</td></tr>`).join('') : '<tr><td class="muted" style="padding-inline-start:22px" colspan="2">Nothing</td></tr>'}
        <tr class="sub"><td>Net</td><td class="num">${amt(g.total_h)}</td></tr>`).join('')}
      <tr class="total"><td><b>Net change in cash</b></td><td class="num"><b>${amt(r.net_h)}</b></td></tr>
      <tr class="total"><td><b>Cash and bank at the end</b></td><td class="num"><b>${amt(r.closing_h)}</b></td></tr>
    </tbody></table></div></div>
    ${r.check_h ? `<div class="note bad">The cash flow does not add up. Bring the books up to date.</div>` : ''}
    <div class="card"><div class="card-h"><h2>Each bank and cash account</h2></div><div class="tbl-wrap"><table class="t"><thead><tr><th>Account</th><th class="num">At the start (SAR)</th><th class="num">At the end (SAR)</th><th class="num">Change (SAR)</th></tr></thead><tbody>
      ${r.accounts.map((a) => `<tr><td>${accLink(a, from, to)}</td><td class="num">${amt(a.opening_h)}</td><td class="num"><b>${amt(a.closing_h)}</b></td><td class="num">${amt(a.closing_h - a.opening_h)}</td></tr>`).join('') || '<tr><td colspan="4" class="muted">No bank or cash movements yet.</td></tr>'}</tbody></table></div></div>
    <div class="muted"><span>Worked out from every movement of the bank, cash and petty cash accounts, by what was on the other side.</span> <span>“Payments not yet tied to a bank account” counts as cash until it is tied to its bank in Books Settings.</span></div></div>`;
  onFilter(main, 'cff', '#/cash-flow');
  wireRefresh(main);
  wireExport(main, `cash-flow-${from}-${to}`, () => [{ name: 'Cash flow', header: ['', 'SAR'], rows: [['Cash and bank at the start', sarNum(r.opening_h)], ...(r.opening_entries_h ? [['Opening balances entered', sarNum(r.opening_entries_h)]] : []),
    ...r.groups.flatMap((g) => [...g.rows.map((x) => [`${CF_GROUP[g.key]} — ${x.label}`, sarNum(x.amount_h)]), [`${CF_GROUP[g.key]} — net`, sarNum(g.total_h)]]), ['Net change', sarNum(r.net_h)], ['Cash and bank at the end', sarNum(r.closing_h)]] }]);
}

// ───────────────────────── trial balance ─────────────────────────
async function TrialBalance(main, _p, q) {
  const t = state.me.today, from = q.from || firstOfMonth(t), to = q.to || t;
  const r = await GET('/api/gl/trial-balance?' + qs({ from, to }));
  const T = r.totals;
  main.innerHTML = head('Trial Balance', `<span data-noi18n>${fmtDate(from)} – ${fmtDate(to)}</span>`, refreshBtn() + exportBtns()) + `<div class="stack">
    ${filterForm('tbf', periodFields(q, from, to))}
    ${r.balanced ? '<div class="note no-print">Debits and credits are equal.</div>' : '<div class="note bad">Debits and credits are not equal. Bring the books up to date.</div>'}
    <div class="card doc"><div class="tbl-wrap"><table class="t"><thead><tr><th>Code</th><th>Account</th><th class="num">Opening debit</th><th class="num">Opening credit</th><th class="num">Debit</th><th class="num">Credit</th><th class="num">Closing debit</th><th class="num">Closing credit</th></tr></thead><tbody>
      ${r.rows.map((x) => { const [od, oc] = drCr(x.opening_h), [cd, cc] = drCr(x.closing_h); return `<tr><td class="code" data-noi18n>${esc(x.code)}</td><td>${accLink(x, from, to)}</td><td class="num">${amtOrBlank(od)}</td><td class="num">${amtOrBlank(oc)}</td><td class="num">${amtOrBlank(x.debit_h)}</td><td class="num">${amtOrBlank(x.credit_h)}</td><td class="num">${amtOrBlank(cd)}</td><td class="num">${amtOrBlank(cc)}</td></tr>`; }).join('')}
      <tr class="total"><td></td><td><b>Total</b></td><td class="num"><b>${amt(T.opening_dr_h)}</b></td><td class="num"><b>${amt(T.opening_cr_h)}</b></td><td class="num"><b>${amt(T.debit_h)}</b></td><td class="num"><b>${amt(T.credit_h)}</b></td><td class="num"><b>${amt(T.closing_dr_h)}</b></td><td class="num"><b>${amt(T.closing_cr_h)}</b></td></tr>
    </tbody></table></div></div>
    <div class="muted"><span>Income and expense accounts start from zero at the beginning of each financial year</span> (<span data-noi18n>${fmtDate(r.fy_start)}</span>); <span>earlier years show as one line in equity.</span></div></div>`;
  onFilter(main, 'tbf', '#/trial-balance');
  wireRefresh(main);
  wireExport(main, `trial-balance-${from}-${to}`, () => [{ name: 'Trial balance', header: ['Code', 'Account', 'Type', 'Opening debit', 'Opening credit', 'Debit', 'Credit', 'Closing debit', 'Closing credit'],
    rows: r.rows.map((x) => { const [od, oc] = drCr(x.opening_h), [cd, cc] = drCr(x.closing_h); return [x.code, accName(x), TYPE_LABEL[x.type], sarNum(od), sarNum(oc), sarNum(x.debit_h), sarNum(x.credit_h), sarNum(cd), sarNum(cc)]; }) }]);
}

// ───────────────────────── one account's statement ─────────────────────────
async function AccountLedger(main, _p, q) {
  const t = state.me.today, from = q.from || firstOfMonth(t), to = q.to || t;
  const o = await bkOpts();
  const accId = q.account_id || o.accounts[0]?.id;
  const r = await GET('/api/gl/account?' + qs({ account_id: accId, from, to, branch_id: q.branch_id || '', party: q.party || '' }));
  const a = r.account;
  main.innerHTML = head(`<span data-noi18n>${esc(accLabel(a))}</span>`, `<span>${TYPE_LABEL[a.type]}</span> · <span>${GRP_LABEL[a.grp] || ''}</span> · <span data-noi18n>${fmtDate(from)} – ${fmtDate(to)}</span>`, exportBtns()) + `<div class="stack">
    ${filterForm('alf', `<label class="f">Account<select class="input" name="account_id" data-noi18n>${accOptions(o.accounts, a.id)}</select></label>${periodFields(q, from, to)}
      <label class="f">Branch<select class="input" name="branch_id" data-noi18n>${branchOptions(o.branches, q.branch_id, 'All branches', [['none', 'Head office and not by branch']])}</select></label>${q.party ? `<input type="hidden" name="party" value="${esc(q.party)}">` : ''}`)}
    <div class="card"><div class="tbl-wrap"><table class="t"><thead><tr><th>Date</th><th>Reference</th><th>What</th><th>Branch</th><th class="num">Debit</th><th class="num">Credit</th><th class="num">Balance</th></tr></thead><tbody>
      <tr class="sub"><td></td><td></td><td>Balance at the start</td><td></td><td></td><td></td><td class="num"><b>${amt(r.opening_h)}</b></td></tr>
      ${r.rows.map((x) => `<tr class="click" data-href="#/gl-entry/${x.entry_id}"><td class="nowrap" data-noi18n>${fmtDate(x.d)}</td><td class="code" data-noi18n>${esc(x.ref || '')}</td><td><span data-noi18n>${esc(x.memo || '')}</span>${x.party_name ? `<div class="muted" data-noi18n>${esc(x.party_name)}</div>` : ''}${x.line_memo ? `<div class="muted" data-noi18n>${esc(x.line_memo)}</div>` : ''}</td>
        <td data-noi18n>${esc(x.branch_name || '')}${x.cc_code ? ` <span class="muted">${esc(x.cc_code)}</span>` : ''}</td><td class="num">${x.amount_h > 0 ? amt(x.amount_h) : ''}</td><td class="num">${x.amount_h < 0 ? amt(-x.amount_h) : ''}</td><td class="num">${amt(x.balance_h)}</td></tr>`).join('')}
      <tr class="total"><td></td><td></td><td><b>Balance at the end</b></td><td></td><td class="num"><b>${amt(r.totals.debit_h)}</b></td><td class="num"><b>${amt(r.totals.credit_h)}</b></td><td class="num"><b>${amt(r.closing_h)}</b></td></tr></tbody></table></div>
      ${r.more ? '<div class="note">Only the first 5,000 lines are shown. Choose a shorter period.</div>' : ''}</div>
    <div class="muted"><span>Debits are positive and credits are in brackets.</span> <span>Click a line to see the whole entry and the record it came from.</span></div></div>`;
  onFilter(main, 'alf', '#/gl-account');
  clickRows(main);
  wireExport(main, `account-${a.code}-${from}-${to}`, () => [{ name: a.code, header: ['Date', 'Reference', 'What', 'Supplier or customer', 'Branch', 'Debit', 'Credit', 'Balance'],
    rows: [['', '', 'Balance at the start', '', '', '', '', sarNum(r.opening_h)], ...r.rows.map((x) => [x.d, x.ref || '', x.memo || '', x.party_name || '', x.branch_name || '', x.amount_h > 0 ? sarNum(x.amount_h) : '', x.amount_h < 0 ? sarNum(-x.amount_h) : '', sarNum(x.balance_h)])] }]);
}

// ───────────────────────── the journal: every entry ─────────────────────────
async function GeneralJournal(main, _p, q) {
  const t = state.me.today, from = q.from || firstOfMonth(t), to = q.to || t;
  const r = await GET('/api/gl/journal?' + qs({ from, to, kind: q.kind || '', source: q.source || '', q: q.q || '', offset: q.offset || '' }));
  main.innerHTML = head('General Journal', `<span>Every entry in the books</span> · <span data-noi18n>${fmtDate(from)} – ${fmtDate(to)}</span>`, `${refreshBtn()}<button class="btn" id="gl-x" type="button">Export all lines (Excel)</button>`) + `<div class="stack">
    ${filterForm('gjf', `${periodFields(q, from, to)}<label class="f">Kind<select class="input" name="kind">${opt('', tr('All'), q.kind)}${Object.entries(GL_KIND_LABEL).map(([k, l]) => opt(k, tr(l), q.kind)).join('')}</select></label>
      <label class="f">From<select class="input" name="source">${opt('', tr('Anything'), q.source)}${Object.entries(SOURCE_LABEL).map(([k, l]) => opt(k, tr(l), q.source)).join('')}</select></label>
      <label class="f">Search<input class="input" name="q" value="${esc(q.q || '')}" placeholder="Reference or words"></label>`)}
    <div class="card">${r.rows.length ? `<div class="tbl-wrap"><table class="t"><thead><tr><th>Date</th><th>Reference</th><th>What</th><th>From</th><th class="num">Amount (SAR)</th></tr></thead><tbody>
      ${r.rows.map((e) => `<tr class="click" data-href="#/gl-entry/${e.id}"><td class="nowrap" data-noi18n>${fmtDate(e.entry_date)}</td><td class="code" data-noi18n>${esc(e.ref || '')}</td><td data-noi18n>${esc(e.memo || '')}</td><td>${sourceLabel(e)}${e.seq ? ' <span class="badge b-SUBMITTED">Correction</span>' : ''}</td><td class="num">${amt(e.total_h)}</td></tr>`).join('')}</tbody></table></div>
      ${r.more ? `<div class="card-b"><a class="btn" href="#/gl-journal?${qs({ ...q, from, to, offset: r.offset + 300 })}">Next 300</a></div>` : ''}` : '<div class="empty">No entries in this period.</div>'}</div></div>`;
  onFilter(main, 'gjf', '#/gl-journal');
  wireRefresh(main);
  clickRows(main);
  $('#gl-x', main).onclick = (e) => busy(e.target, async () => {
    const x = await GET('/api/gl/export?' + qs({ from, to }));
    XLSX.download(`books-${from}-${to}`, [{ name: 'Lines', header: ['Entry', 'Date', 'Kind', 'Reference', 'What', 'Account code', 'Account', 'Debit', 'Credit', 'Branch code', 'Branch', 'Cost center', 'Supplier or customer', 'VAT box', 'Amount before VAT'],
      rows: x.rows.map((l) => [l.entry_id, l.entry_date, GL_KIND_LABEL[l.kind], l.ref || '', l.memo || '', l.code, LANG === 'ar' && l.name_ar ? l.name_ar : l.name_en, l.amount_h > 0 ? sarNum(l.amount_h) : '', l.amount_h < 0 ? sarNum(-l.amount_h) : '', l.branch_code || '', l.branch_name || '', l.cc_code || '', l.party_name || '', l.vat_box || '', l.base_h == null ? '' : sarNum(l.base_h)]) },
    { name: 'Accounts', header: ['Code', 'Name', 'Arabic name', 'Type', 'Group', 'Active'], rows: x.accounts.map((a) => [a.code, a.name_en, a.name_ar || '', TYPE_LABEL[a.type], GRP_LABEL[a.grp] || a.grp, a.active ? 'Yes' : 'No']) }]);
  });
}
async function GLEntry(main, { id }) {
  const e = await GET(`/api/gl/entries/${id}`);
  const link = sourceLink(e);
  const dr = e.lines.reduce((s, l) => s + Math.max(0, l.amount_h), 0);
  main.innerHTML = head(`<span data-noi18n>${esc(e.ref || e.journal_number || `#${e.id}`)}</span>`, `<span>${sourceLabel(e)}</span> · <span data-noi18n>${fmtDate(e.entry_date)}</span>`, `${link ? `<a class="btn primary" href="${link}">Open the record</a>` : ''}<button class="btn" data-print>Print / PDF</button>`) + `<div class="stack">
    <div class="card card-b"><div data-noi18n><b>${esc(e.memo || '')}</b></div>
      <div class="muted">${e.locked ? '<span class="badge b-RECEIVED">Closed month — never changes</span>' : e.kind === 'AUTO' ? '<span>Kept up to date from the record it came from.</span>' : '<span>Posted by the CFO. It is changed only by a reversing journal.</span>'}${e.seq ? ' <span class="badge b-SUBMITTED">Correction of a closed month</span>' : ''}</div></div>
    <div class="card"><div class="tbl-wrap"><table class="t"><thead><tr><th>Account</th><th>Branch</th><th>Detail</th><th class="num">Debit</th><th class="num">Credit</th></tr></thead><tbody>
      ${e.lines.map((l) => `<tr><td>${accLink({ ...l, account_id: l.account_id }, firstOfMonth(e.entry_date), e.entry_date)}</td><td data-noi18n>${esc(l.branch_name || l.warehouse_name || '')}${l.cc_code ? ` <span class="muted">${esc(l.cc_code)}</span>` : ''}</td>
        <td data-noi18n>${esc([l.party_name, l.memo, l.vat_box ? `${tr(l.vat_box === 'PURCHASES' ? 'VAT on purchases' : l.vat_box === 'SALES_ZERO' ? 'Zero-rated sales' : 'VAT on sales')}: ${sar(Math.abs(l.base_h || 0))}` : ''].filter(Boolean).join(' · '))}</td><td class="num">${l.amount_h > 0 ? amt(l.amount_h) : ''}</td><td class="num">${l.amount_h < 0 ? amt(-l.amount_h) : ''}</td></tr>`).join('')}
      <tr class="total"><td colspan="3"><b>Total</b></td><td class="num"><b>${amt(dr)}</b></td><td class="num"><b>${amt(dr)}</b></td></tr></tbody></table></div></div></div>`;
  wireExport(main, '', () => []);
}

// ───────────────────────── manual journals ─────────────────────────
const JV_STATE = { PENDING: ['Waiting for the CFO', 'b-SUBMITTED'], POSTED: ['Posted', 'b-RECEIVED'], RETURNED: ['Returned', 'b-REJECTED'], WITHDRAWN: ['Withdrawn', 'b-DRAFT'] };
const jvBadge = (s) => `<span class="badge ${JV_STATE[s]?.[1] || ''}">${JV_STATE[s]?.[0] || esc(s)}</span>`;
async function ManualJournals(main, _p, q) {
  const list = await GET('/api/gl/journals?' + qs({ status: q.status || '' }));
  main.innerHTML = head('Manual Journals', 'Entries accounts write by hand: opening balances, accruals, corrections, transfers between accounts', canBook() ? '<a class="btn primary" href="#/journals/new">New journal</a>' : '') + `<div class="stack">
    <div class="seg no-print">${[['', 'All'], ['PENDING', 'Waiting for the CFO'], ['POSTED', 'Posted'], ['RETURNED', 'Returned']].map(([k, l]) => `<a class="${(q.status || '') === k ? 'on' : ''}" href="#/journals${k ? `?status=${k}` : ''}">${l}</a>`).join('')}</div>
    <div class="card">${list.length ? `<div class="tbl-wrap"><table class="t"><thead><tr><th>Number</th><th>Date</th><th>What</th><th>Status</th><th>Written by</th><th class="num">Amount (SAR)</th></tr></thead><tbody>
      ${list.map((j) => `<tr class="click" data-href="#/journals/${j.id}"><td class="code" data-noi18n>${esc(j.number)}</td><td class="nowrap" data-noi18n>${fmtDate(j.entry_date)}</td><td><span data-noi18n>${esc(j.memo)}</span>${j.reversal_of ? ' <span class="muted">(reversal)</span>' : ''}${j.reversed_by ? ' <span class="muted">(reversed)</span>' : ''}</td><td>${jvBadge(j.status)}</td><td data-noi18n>${esc(j.created_by_name || '')}</td><td class="num">${amt(j.total_h)}</td></tr>`).join('')}</tbody></table></div>` : '<div class="empty">No journals yet.</div>'}</div>
    <div class="muted"><span>Accounts write a journal and send it to the CFO, who posts it or returns it with a reason. The CFO's own journals are posted at once. A posted journal is never changed or deleted: it is reversed by a new one.</span></div></div>`;
  clickRows(main);
}
async function JournalEditor(main, _p, q) {
  if (!canBook()) { location.hash = '#/journals'; return; }
  const o = await bkOpts();
  const t = state.me.today;
  const lineRow = (l = {}) => `<tr><td><select class="input" name="account_id" required data-noi18n>${accOptions(o.accounts, l.account_id, () => true, 'Choose an account')}</select></td>
    <td><input class="input num" name="debit" inputmode="decimal" value="${esc(l.debit || '')}" placeholder="0.00"></td><td><input class="input num" name="credit" inputmode="decimal" value="${esc(l.credit || '')}" placeholder="0.00"></td>
    <td><select class="input" name="branch_id" data-noi18n>${branchOptions(o.branches, l.branch_id, 'No branch')}</select></td><td><input class="input" name="note" maxlength="200" value="${esc(l.memo || '')}"></td>
    <td><button type="button" class="btn sm" data-del aria-label="Remove line">${icon('x')}</button></td></tr>`;
  main.innerHTML = head('New journal', isCfo() ? 'Your journal is posted as soon as you save it' : 'It goes to the CFO to post') + `<form class="stack" id="jv">
    <div class="card card-b"><div class="form-grid">
      <label class="f">Date<input class="input" type="date" name="date" value="${esc(q.date || t)}" required></label>
      <label class="f">Kind<select class="input" name="kind">${opt('JOURNAL', tr('Journal'), q.kind)}${opt('OPENING', tr('Opening balances'), q.kind)}</select></label>
      <label class="f full">What it is for<input class="input" name="memo" maxlength="300" required placeholder="For example: rent for March accrued, or opening bank balance"></label></div></div>
    <div class="card"><div class="tbl-wrap"><table class="t" id="jv-lines"><thead><tr><th style="min-width:240px">Account</th><th class="num">Debit (SAR)</th><th class="num">Credit (SAR)</th><th>Branch</th><th>Note</th><th></th></tr></thead><tbody>${lineRow()}${lineRow()}</tbody>
      <tfoot><tr class="total"><td><button type="button" class="btn sm" id="jv-add">${icon('plus')}<span>Add line</span></button></td><td class="num"><b id="jv-dr" data-noi18n>0.00</b></td><td class="num"><b id="jv-cr" data-noi18n>0.00</b></td><td colspan="3" id="jv-diff"></td></tr></tfoot></table></div></div>
    <div class="row"><button class="btn primary" id="jv-save">${isCfo() ? 'Post journal' : 'Send to the CFO'}</button><a class="btn" href="#/journals">Cancel</a></div></form>`;
  const body = $('#jv-lines tbody', main);
  const totals = () => {
    let dr = 0, cr = 0;
    for (const row of $$('tr', body)) { dr += parseSar($('[name=debit]', row).value) || 0; cr += parseSar($('[name=credit]', row).value) || 0; }
    $('#jv-dr', main).textContent = sar(dr); $('#jv-cr', main).textContent = sar(cr);
    $('#jv-diff', main).innerHTML = dr === cr ? (dr ? '<span class="pos">Balanced</span>' : '') : `<span class="neg"><span>Difference</span> <span data-noi18n>${sar(Math.abs(dr - cr))}</span></span>`;
  };
  $('#jv-add', main).onclick = () => { body.insertAdjacentHTML('beforeend', lineRow()); state.dirty = true; };
  body.addEventListener('click', (e) => { if (e.target.closest('[data-del]') && $$('tr', body).length > 2) { e.target.closest('tr').remove(); totals(); } });
  body.addEventListener('input', () => { state.dirty = true; totals(); });
  $('#jv', main).onsubmit = (e) => {
    e.preventDefault();
    const f = e.target;
    const lines = $$('tr', body).map((row) => ({ account_id: $('[name=account_id]', row).value, debit: $('[name=debit]', row).value.trim(), credit: $('[name=credit]', row).value.trim(), branch_id: $('[name=branch_id]', row).value || null, memo: $('[name=note]', row).value.trim() }))
      .filter((l) => l.account_id || l.debit || l.credit);
    busy($('#jv-save', main), async () => {
      const j = await api('POST', '/api/gl/journals', { date: f.date.value, kind: f.kind.value, memo: f.memo.value, lines });
      state.dirty = false;
      toast(j.status === 'POSTED' ? 'Journal posted' : 'Sent to the CFO');
      location.hash = `#/journals/${j.id}`;
    });
  };
}
async function JournalDetail(main, { id }) {
  const j = await GET(`/api/gl/journals/${id}`);
  const dr = j.lines.reduce((s, l) => s + Math.max(0, l.amount_h), 0);
  main.innerHTML = head(`<span data-noi18n>${esc(j.number)}</span>`, `${jvBadge(j.status)} · <span data-noi18n>${fmtDate(j.entry_date)}</span>${j.kind === 'OPENING' ? ' · <span>Opening balances</span>' : ''}`,
    `${j.can.decide ? '<button class="btn primary" id="jv-post">Post</button><button class="btn" id="jv-ret">Return</button>' : ''}${j.can.withdraw ? '<button class="btn" id="jv-wd">Withdraw</button>' : ''}${j.can.reverse ? '<button class="btn danger" id="jv-rev">Reverse</button>' : ''}<button class="btn" data-print>Print / PDF</button>`) + `<div class="stack">
    <div class="card card-b"><div data-noi18n><b>${esc(j.memo)}</b></div>
      <div class="muted"><span>Written by</span> <span data-noi18n>${esc(j.created_by_name || '')} · ${fmtTime(j.created_at)}</span>${j.decided_at ? ` · <span>${j.status === 'POSTED' ? 'Posted by' : j.status === 'RETURNED' ? 'Returned by' : 'Withdrawn'}</span> <span data-noi18n>${esc(j.decided_by_name || '')} · ${fmtTime(j.decided_at)}</span>` : ''}</div>
      ${j.decision_note ? `<div class="note" data-noi18n>${esc(j.decision_note)}</div>` : ''}
      ${j.reversal_of_number ? `<div><span>Reverses</span> <a href="#/journals/${j.reversal_of}" data-noi18n>${esc(j.reversal_of_number)}</a></div>` : ''}${j.reversed_by_number ? `<div><span>Reversed by</span> <a href="#/journals/${j.reversed_by}" data-noi18n>${esc(j.reversed_by_number)}</a></div>` : ''}</div>
    <div class="card"><div class="tbl-wrap"><table class="t"><thead><tr><th>Account</th><th>Branch</th><th>Note</th><th class="num">Debit</th><th class="num">Credit</th></tr></thead><tbody>
      ${j.lines.map((l) => `<tr><td data-noi18n>${esc(accLabel(l))}</td><td data-noi18n>${esc(l.branch_name || '')}</td><td data-noi18n>${esc([l.party_name, l.memo].filter(Boolean).join(' · '))}</td><td class="num">${l.amount_h > 0 ? amt(l.amount_h) : ''}</td><td class="num">${l.amount_h < 0 ? amt(-l.amount_h) : ''}</td></tr>`).join('')}
      <tr class="total"><td colspan="3"><b>Total</b></td><td class="num"><b>${amt(dr)}</b></td><td class="num"><b>${amt(dr)}</b></td></tr></tbody></table></div></div></div>`;
  addHistory(main, 'gl_journal', j.id);
  wireExport(main, '', () => []);
  const act = (sel, fn) => { const b = $(sel, main); if (b) b.onclick = () => fn(b); };
  act('#jv-post', (b) => busy(b, async () => { await api('POST', `/api/gl/journals/${id}/decide`, { approve: true }); toast('Journal posted'); router(); }));
  act('#jv-ret', async (b) => { const why = await modal({ title: 'Return this journal?', input: 'Reason (required)', ok: 'Return' }); if (why) busy(b, async () => { await api('POST', `/api/gl/journals/${id}/decide`, { approve: false, note: why }); toast('Journal returned'); router(); }); });
  act('#jv-wd', async (b) => { if (await modal({ title: 'Withdraw this journal?', body: 'It will not go to the CFO.', ok: 'Withdraw' })) busy(b, async () => { await api('POST', `/api/gl/journals/${id}/withdraw`); router(); }); });
  act('#jv-rev', (b) => formModal({ title: 'Reverse this journal', ok: 'Reverse', note: '<div class="note">A new journal with every line the other way round is posted on the date you choose. This one stays on record.</div>',
    fields: [{ name: 'date', label: 'Date of the reversal', type: 'date', value: state.me.today, required: true }, { name: 'reason', label: 'Reason', type: 'textarea', required: true, full: true }],
    save: async (v) => { const rj = await api('POST', `/api/gl/journals/${id}/reverse`, v); toast('Journal reversed'); location.hash = `#/journals/${rj.id}`; } }));
}

// ───────────────────────── chart of accounts ─────────────────────────
const typeGroupOptions = (types, groups) => types.flatMap((t) => groups[t].map((g) => [`${t}|${g}`, `${tr(TYPE_LABEL[t])} — ${tr(GRP_LABEL[g] || g)}`]));
async function ChartOfAccounts(main, _p, q) {
  const r = await GET('/api/gl/accounts');
  const t = state.me.today;
  const groups = r.types.map((ty) => [ty, r.accounts.filter((a) => a.type === ty && (q.all || a.active || a.lines))]);
  main.innerHTML = head('Chart of Accounts', 'The accounts the books use. The system adds bank, petty cash, stock and expense accounts by itself.', `${canBook() ? '<button class="btn primary" id="acc-new">New account</button>' : ''}${exportBtns(false)}`) + `<div class="stack">
    ${groups.map(([ty, list]) => `<div class="card"><div class="card-h"><h2>${TYPE_LABEL[ty]}</h2></div><div class="tbl-wrap"><table class="t"><thead><tr><th>Code</th><th>Account</th><th>Group</th><th class="num">Balance (SAR)</th><th></th></tr></thead><tbody>
      ${list.map((a) => `<tr class="${a.active ? '' : 'muted'}"><td class="code" data-noi18n>${esc(a.code)}</td><td><a href="#/gl-account?${qs({ account_id: a.id, from: firstOfMonth(t), to: t })}" data-noi18n>${esc(accName(a))}</a>${a.system ? ' <span class="badge">System</span>' : ''}${a.active ? '' : ' <span class="badge b-DRAFT">Switched off</span>'}${a.note ? `<div class="muted" data-noi18n>${esc(a.note)}</div>` : ''}</td>
        <td>${GRP_LABEL[a.grp] || esc(a.grp)}</td><td class="num">${amt(a.balance_h)}</td><td>${canBook() ? `<button class="btn sm" data-edit="${a.id}">Change</button>` : ''}</td></tr>`).join('')}</tbody></table></div></div>`).join('')}
    <div class="muted"><a href="#/chart${q.all ? '' : '?all=1'}">${q.all ? 'Hide switched-off accounts' : 'Show switched-off accounts'}</a></div></div>`;
  const form = (a) => formModal({ title: a ? 'Change account' : 'New account', ok: 'Save',
    note: a?.system ? '<div class="note">Automatic entries use this account: its type stays as it is and it cannot be switched off.</div>' : '',
    fields: [{ name: 'code', label: 'Code', value: a?.code, required: true }, { name: 'tg', label: 'Type', value: a ? `${a.type}|${a.grp}` : 'EXPENSE|OPEX', options: typeGroupOptions(r.types, r.groups) },
      { name: 'name_en', label: 'Name (English)', value: a?.name_en, required: true }, { name: 'name_ar', label: 'Name (Arabic)', value: a?.name_ar },
      ...(a ? [{ name: 'active', label: 'In use', value: a.active ? '1' : '0', options: [['1', 'Yes'], ['0', 'No — switched off']] }] : []), { name: 'note', label: 'Note', value: a?.note, full: true }],
    save: async (v) => { const [type, grp] = v.tg.split('|'); await api(a ? 'PUT' : 'POST', a ? `/api/gl/accounts/${a.id}` : '/api/gl/accounts', { ...v, type, grp, active: v.active === undefined ? undefined : v.active === '1' }); toast('Account saved'); router(); } });
  const nb = $('#acc-new', main); if (nb) nb.onclick = () => form(null);
  main.addEventListener('click', (e) => { const b = e.target.closest('[data-edit]'); if (b) form(r.accounts.find((a) => String(a.id) === b.dataset.edit)); });
  wireExport(main, 'chart-of-accounts', () => [{ name: 'Accounts', header: ['Code', 'Name', 'Arabic name', 'Type', 'Group', 'Balance SAR', 'In use'], rows: r.accounts.map((a) => [a.code, a.name_en, a.name_ar || '', TYPE_LABEL[a.type], GRP_LABEL[a.grp] || a.grp, sarNum(a.balance_h), a.active ? 'Yes' : 'No']) }]);
}

// ───────────────────────── books settings ─────────────────────────
async function BooksSettings(main) {
  const [m, o] = await Promise.all([GET('/api/gl/mappings'), bkOpts()]);
  const can = canBook();
  const expAcc = (a) => ['EXPENSE', 'COST'].includes(a.type) || a.grp === 'FIXED_ASSET' || a.grp === 'OTHER_CURRENT_ASSET';
  const months = Array.from({ length: 12 }, (_, i) => [String(i + 1), new Date(Date.UTC(2026, i, 1)).toLocaleDateString(LANG === 'ar' ? 'ar-SA-u-ca-gregory' : 'en-GB', { month: 'long', timeZone: 'UTC' })]);
  const dis = can ? '' : 'disabled';
  main.innerHTML = head('Books Settings', 'What the automatic entries use. A change is applied to every month that is still open.') + `<div class="stack">
    <div class="card card-b"><label class="f" style="max-width:320px">The financial year starts in<select class="input" data-map="FY" ${dis} data-noi18n>${months.map(([v, l]) => opt(v, l, m.fy_start_month)).join('')}</select></label></div>
    <div class="card"><div class="card-h"><h2>Payments: which bank or cash account</h2></div>
      <div class="card-b muted">The “Paid from” written on each paid payment request. The system reads the last 4 digits of the IBAN; choose the account here when it cannot.</div>
      ${m.paid_from.length ? `<div class="tbl-wrap"><table class="t"><thead><tr><th>Paid from</th><th class="num">Payments</th><th class="num">SAR</th><th>Account in the books</th></tr></thead><tbody>
      ${m.paid_from.map((p) => `<tr><td class="iban" data-noi18n>${esc(p.text)}</td><td class="num" data-noi18n>${p.payments}</td><td class="num">${amt(p.total_h)}</td><td><select class="input" data-map="PAIDFROM" data-ref="${esc(p.text)}" ${dis} data-noi18n><option value="">${esc(tr('Not known (payments not tied to a bank)'))}</option>${accOptions(o.accounts, p.account_id, (a) => a.grp === 'CASH' && a.sys_key !== 'CLEARING')}</select></td></tr>`).join('')}</tbody></table></div>` : '<div class="empty">No paid payment requests yet.</div>'}</div>
    <div class="card"><div class="card-h"><h2>Expense categories: which account</h2></div><div class="card-b muted">Recurring bills and petty cash are booked to the account of their category. A sub-category without its own account uses its parent's.</div>
      <div class="tbl-wrap"><table class="t"><thead><tr><th>Category</th><th>Account</th></tr></thead><tbody>
      ${m.categories.map((c) => `<tr><td style="${c.parent_id ? 'padding-inline-start:26px' : ''}">${catName(c.name_en, c.name_ar)}</td><td><select class="input" data-map="EXPCAT" data-ref="${c.id}" ${dis} data-noi18n><option value="">${esc(`${tr('Automatic')}: ${accLabel(o.accounts.find((a) => a.id === c.default_account_id)) || '—'}`)}</option>${accOptions(o.accounts, c.account_id, expAcc)}</select></td></tr>`).join('')}</tbody></table></div></div>
    <div class="card"><div class="card-h"><h2>Cost centers: which branch</h2></div><div class="card-b muted">Costs of a cost center are shown under its branch in Profit &amp; Loss and Branch Results. The system matches the branch written on the cost center; correct it here.</div>
      ${m.cost_centers.length ? `<div class="tbl-wrap"><table class="t"><thead><tr><th>Cost center</th><th>Branch written on it</th><th>Branch in the books</th></tr></thead><tbody>
      ${m.cost_centers.map((c) => `<tr><td data-noi18n>${esc(`${c.code} · ${c.name}`)}</td><td data-noi18n>${esc(c.branch || '')}</td><td><select class="input" data-map="CC_BRANCH" data-ref="${c.id}" ${dis} data-noi18n><option value="">${esc(tr(c.set ? 'Automatic' : c.branch_id ? 'Automatic' : 'No branch (head office)'))}</option>${opt('0', tr('Head office — not a branch'), c.set && !c.branch_id ? '0' : '')}${o.branches.map((b) => opt(b.id, b.branch_name, c.set ? c.branch_id : '')).join('')}</select>${!c.set && c.branch_id ? `<div class="muted" data-noi18n>${esc(o.branches.find((b) => b.id === c.branch_id)?.branch_name || '')}</div>` : ''}</td></tr>`).join('')}</tbody></table></div>` : '<div class="empty">No cost centers.</div>'}</div>
    <div class="card card-b"><a class="btn" href="#/chart">Chart of Accounts</a> <a class="btn" href="#/bank-book">Bank Lines to Book</a> <a class="btn" href="#/journals/new?kind=OPENING">Enter opening balances</a></div></div>`;
  main.addEventListener('change', (e) => {
    const s = e.target.closest('[data-map]');
    if (!s) return;
    busy(s, async () => { await api('PUT', '/api/gl/mappings', { kind: s.dataset.map, ref: s.dataset.ref, value: s.value === '' ? null : s.value }); toast('Saved — the books are updated'); });
  });
}

// ───────────────────────── bank lines to book ─────────────────────────
async function BankBook(main) {
  const [r, o] = await Promise.all([GET('/api/gl/bank'), bkOpts()]);
  const can = canBook();
  const other = (a) => a.grp !== 'CASH' || !String(a.sys_key || '').startsWith('BANK:');
  const anbRules = ['POS MD_MR_FEE', 'POS MD_VAT', 'POS MD_'].filter((w) => !r.rules.some((x) => x.contains.toLowerCase() === w.toLowerCase()));
  main.innerHTML = head('Bank Lines to Book', 'Bank lines that are not a recurring payment: bank charges, money received, transfers, supplier payments', can ? `${anbRules.length ? '<button class="btn" id="rule-anb">Add the ANB card machine rules</button>' : ''}<button class="btn" id="rule-new">New rule</button>` : '') + `<div class="stack">
    ${can && anbRules.length ? '<div class="note"><b>ANB card machines.</b> <span>One click adds three rules for how ANB writes its card machine lines: the settlement (“POS MD_…”) to the card money the tills booked, the fee (“POS MD_MR_FEE”) to bank charges and the VAT on the fee (“POS MD_VAT”) to input VAT. Transfers between our own accounts are paired on the Bank Statement screen and never show here.</span></div>' : ''}
    <div class="card"><div class="card-h"><h2><span>${say('Waiting', 'بانتظار القيد')}</span> · <span data-noi18n>${r.lines.length}</span></h2></div>${r.lines.length ? `<div class="tbl-wrap"><table class="t"><thead><tr><th>Date</th><th>Bank</th><th>Description</th><th class="num">In (SAR)</th><th class="num">Out (SAR)</th><th>Book to</th></tr></thead><tbody>
      ${r.lines.map((l) => `<tr><td class="nowrap" data-noi18n>${fmtDate(l.txn_date)}</td><td data-noi18n>${esc(l.account_name)}</td><td><span data-noi18n>${esc(l.description)}</span>${l.reference ? `<div class="muted code" data-noi18n>${esc(l.reference)}</div>` : ''}${l.full_h > l.amount_h ? `<div class="muted"><span>What is left after matching. Whole line (SAR)</span>: <span data-noi18n>${amt(l.full_h)}</span></div>` : ''}</td>
        <td class="num">${l.direction === 'CREDIT' ? amt(l.amount_h) : ''}</td><td class="num">${l.direction === 'DEBIT' ? amt(l.amount_h) : ''}</td>
        <td>${can ? `<div class="row" style="flex-wrap:nowrap"><select class="input" data-line="${l.id}" data-noi18n style="min-width:220px"><option value="">${esc(tr('Choose…'))}</option>
          <optgroup label="${esc(tr('An account'))}">${o.accounts.filter((a) => a.active && other(a)).map((a) => opt(`A${a.id}`, accLabel(a), '')).join('')}</optgroup>
          ${l.direction === 'DEBIT' && r.requests.some((p) => p.total_h === l.amount_h) ? `<optgroup label="${esc(tr('A paid payment request'))}">${r.requests.filter((p) => p.total_h === l.amount_h).map((p) => opt(`R${p.id}`, `${p.number} · ${p.pay_supplier_name || ''} · ${sar(p.total_h)}`, '')).join('')}</optgroup>` : ''}
          <option value="I">${esc(tr('Leave out of the books…'))}</option></select><button class="btn sm primary" data-book="${l.id}">Book</button></div>` : ''}</td></tr>`).join('')}</tbody></table></div>` : '<div class="empty">Every bank line is in the books.</div>'}</div>
    <div class="card"><div class="card-h"><h2>Rules</h2></div><div class="card-b muted">A rule books every new bank line whose description contains its words, by itself (lines in closed months are left for you).</div>
      ${r.rules.length ? `<div class="tbl-wrap"><table class="t"><thead><tr><th>Description contains</th><th>Direction</th><th>Book to</th><th></th></tr></thead><tbody>
      ${r.rules.map((x) => `<tr class="${x.active ? '' : 'muted'}"><td data-noi18n>“${esc(x.contains)}”</td><td>${({ DEBIT: 'Money out', CREDIT: 'Money in', ANY: 'Both' })[x.direction]}</td><td data-noi18n>${esc(accLabel(x))}</td><td>${can ? `<button class="btn sm" data-rule="${x.id}">Change</button>` : ''}</td></tr>`).join('')}</tbody></table></div>` : '<div class="empty">No rules yet.</div>'}</div>
    <div class="card"><div class="card-h"><h2>Booked recently</h2></div>${r.booked.length ? `<div class="tbl-wrap"><table class="t"><thead><tr><th>Date</th><th>Description</th><th class="num">SAR</th><th>Booked to</th><th>By</th><th></th></tr></thead><tbody>
      ${r.booked.map((b) => `<tr><td class="nowrap" data-noi18n>${fmtDate(b.txn_date)}</td><td data-noi18n>${esc(b.description)}</td><td class="num">${amt(b.direction === 'DEBIT' ? -b.amount_h : b.amount_h)}</td>
        <td>${b.kind === 'ACCOUNT' ? `<span data-noi18n>${esc(accLabel({ code: b.acc_code, name_en: b.name_en, name_ar: b.name_ar }))}</span>` : b.kind === 'REQUEST' ? `<a href="#/requests/${b.pr_id}" data-noi18n>${esc(b.pr_number)}</a>` : `<span>Left out</span>: <span data-noi18n>${esc(b.note || '')}</span>`}</td>
        <td data-noi18n>${b.rule_id ? esc(tr('Rule')) : esc(b.by_name || '')}</td><td>${can ? `<button class="btn sm" data-unbook="${b.line_id}">Undo</button>` : ''}</td></tr>`).join('')}</tbody></table></div>` : '<div class="empty">Nothing booked yet.</div>'}</div>
    <div class="muted"><span>Lines matched to recurring payments on the Bank Statement screen are already in the books and do not show here.</span> <span>A payment request is offered only for a line of exactly the same amount.</span></div></div>`;
  const ruleForm = (x) => formModal({ title: x ? 'Change rule' : 'New rule', fields: [{ name: 'contains', label: 'Description contains', value: x?.contains, required: true },
    { name: 'direction', label: 'Direction', value: x?.direction || 'ANY', options: [['ANY', 'Both'], ['DEBIT', 'Money out'], ['CREDIT', 'Money in']] },
    { name: 'account_id', label: 'Book to', value: x?.account_id, options: o.accounts.filter((a) => a.active && other(a)).map((a) => [String(a.id), accLabel(a)]) },
    ...(x ? [{ name: 'active', label: 'In use', value: x.active ? '1' : '0', options: [['1', 'Yes'], ['0', 'No']] }] : [])],
  save: async (v) => { const res = await api(x ? 'PUT' : 'POST', x ? `/api/gl/bank-rules/${x.id}` : '/api/gl/bank-rules', { ...v, active: v.active === undefined ? true : v.active === '1' }); toast(res.booked ? `Rule saved: ${res.booked} line(s) booked` : 'Rule saved'); router(); } });
  const nb = $('#rule-new', main); if (nb) nb.onclick = () => ruleForm(null);
  const ab = $('#rule-anb', main); if (ab) ab.onclick = () => busy(ab, async () => { const res = await api('POST', '/api/gl/bank-rules/anb'); toast(res.added ? `${res.added} rule(s) added, ${res.booked} line(s) booked` : 'The rules are already here'); router(); });
  main.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-book]'), rb = e.target.closest('[data-rule]'), ub = e.target.closest('[data-unbook]');
    if (rb) return ruleForm(r.rules.find((x) => String(x.id) === rb.dataset.rule));
    if (ub) return busy(ub, async () => { await api('POST', `/api/gl/bank/${ub.dataset.unbook}/unbook`); toast('Taken back out of the books'); router(); });
    if (!b) return;
    const v = $(`[data-line="${b.dataset.book}"]`, main).value;
    if (!v) return toast('Choose where to book the line', true);
    let body;
    if (v === 'I') { const why = await modal({ title: 'Leave this line out of the books?', input: 'Reason (required)', ok: 'Leave out' }); if (!why) return; body = { kind: 'IGNORE', note: why }; }
    else body = v[0] === 'A' ? { kind: 'ACCOUNT', account_id: v.slice(1) } : { kind: 'REQUEST', pr_id: v.slice(1) };
    busy(b, async () => { await api('POST', `/api/gl/bank/${b.dataset.book}/book`, body); toast('Booked'); router(); });
  });
}

// ───────────────────────── books check before closing a month ─────────────────────────
async function BooksCheck(main, _p, q) {
  const r = await GET('/api/gl/health?' + qs({ month: q.month || '' }));
  const open = r.checks.filter((c) => !c.ok);
  main.innerHTML = head('Books Check', `<span>Before closing</span> <span>${esc(monthName(r.month))}</span>`, `${refreshBtn()}<a class="btn ${open.length ? '' : 'primary'}" href="#/periods">Month-End</a>`) + `<div class="stack">
    ${filterForm('hcf', `<label class="f">Month<input class="input" type="month" name="month" value="${esc(r.month)}" required></label>`)}
    ${r.locked ? '<div class="note">This month is closed. Its entries are frozen; later changes are booked in the first open month.</div>' : open.filter((c) => !c.info).length ? '' : '<div class="note">Everything checks out: the month can be closed.</div>'}
    <div class="card"><div class="tbl-wrap"><table class="t"><tbody>
      ${r.checks.map((c) => `<tr class="${c.link ? 'click' : ''}" ${c.link ? `data-href="${c.link}"` : ''}><td style="width:36px"><span class="${c.ok ? 'pos' : c.info ? 'muted' : 'neg'}">${icon(c.ok ? 'check' : c.info ? 'clock' : 'x')}</span></td>
        <td>${esc(c.text)}</td><td class="num">${c.amount_h ? amt(c.amount_h) : c.count ? `<span data-noi18n>${c.count}</span>` : ''}</td><td class="num">${c.link ? icon('chevR') : ''}</td></tr>`).join('')}</tbody></table></div></div>
    <div class="muted"><span>The books themselves are always up to date. These checks find what is missing in the records they are built from.</span></div></div>`;
  onFilter(main, 'hcf', '#/books-check');
  wireRefresh(main);
  clickRows(main);
}
