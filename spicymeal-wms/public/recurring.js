'use strict';
/* Recurring payments: the register, its due periods and payments, cost centers (imported from a file)
   and expense categories. Accounts and the CFO work here; the administrator imports cost centers,
   manages categories and can read everything. */
const RC_FREQ = { WEEKLY: 'Weekly', BIWEEKLY: 'Every 2 weeks', MONTHLY: 'Monthly', QUARTERLY: 'Every 3 months', SEMIANNUAL: 'Every 6 months', ANNUAL: 'Yearly', CUSTOM: 'Custom' };
const RC_METHOD = { BANK_TRANSFER: 'Bank transfer', SADAD: 'SADAD', DIRECT_DEBIT: 'Direct debit', CHEQUE: 'Cheque', CARD: 'Card', CASH: 'Cash', OTHER: 'Other' };
const RC_STATUS = { UPCOMING: ['Upcoming', 'b-DRAFT'], DUE: ['Due', 'b-ACCEPTED'], PARTIALLY_PAID: ['Partly paid', 'b-SUBMITTED'], INVOICE_RECEIVED: ['Invoice received', 'b-SUBMITTED'], PAID: ['Paid', 'b-RECEIVED'], OVERDUE: ['Overdue', 'b-REJECTED'], CANCELLED: ['Cancelled', 'b-DRAFT'] };
const RC_UNIT = { day: 'day(s)', week: 'week(s)', month: 'month(s)' };
// settled with nothing paid (a credit note brought the bill to 0): say so, instead of "Paid"
const rcBadge = (o) => `<span class="badge ${RC_STATUS[o.status][1]}">${o.status === 'PAID' && !o.paid_h ? 'Nothing to pay' : RC_STATUS[o.status][0]}</span>${o.overdue && o.status === 'PARTIALLY_PAID' ? ' <span class="badge b-REJECTED">Overdue</span>' : ''}`;
const catName = (en, ar) => (en ? `<span data-noi18n>${esc(LANG === 'ar' && ar ? ar : en)}</span>` : '');
const catText = (en, ar) => (LANG === 'ar' && ar ? ar : en) || '';
const rcFreq = (d) => (d.frequency === 'CUSTOM' ? `<span>Every</span> <span data-noi18n>${d.interval_count}</span> <span>${RC_UNIT[d.interval_unit]}</span>` : `<span>${RC_FREQ[d.frequency]}</span>`);
const rcPeriod = (o) => (/^\d{4}-\d{2}$/.test(o.period_key) ? monthName(o.period_key) : /^\d{4}-\d{2}-\d{2}$/.test(o.period_key) ? fmtDate(o.period_key) : `<span data-noi18n>${esc(o.period_key)}</span>`);
const rcAmount = (o) => `<b>${sar(o.payable_h)}</b>${o.estimated ? ' <span class="muted">estimate</span>' : ''}`;
const rcType = (t) => (t === 'FIXED' ? 'Fixed' : 'Variable');
const ccLabel = (c) => `${c.code} · ${c.name}`;
const canPay = () => isAcc() || isCfo();

// ───────────────────────── recurring payments: list ─────────────────────────
async function Recurring(main, _p, query) {
  const status = query.status ?? 'active';
  const [r, cats] = await Promise.all([GET('/api/recurring?' + qs({ status, category_id: query.category_id || '', search: query.search || '' })), GET('/api/expense-categories')]);
  const s = r.summary;
  main.innerHTML = head('Recurring Payments', 'Rent, salaries, bills, government fees and every other payment that repeats', `${r.can_edit ? '<a class="btn" href="#/recurring/import">Upload Excel</a><a class="btn primary" href="#/recurring/new">Add recurring payment</a>' : ''}${exportBtns()}`) + `<div class="stack">
    <div class="tiles">
      <div class="card tile"><div class="v">${s.active}</div><div class="l">Active recurring payments</div></div>
      <div class="card tile money-t"><div class="v">${sar(s.monthly_h)}</div><div class="l">Expected each month (SAR)</div></div>
      <div class="card tile money-t"><div class="v">${sar(s.annual_h)}</div><div class="l">Expected each year (SAR)</div></div>
      <a class="card tile" href="#/cost-centers"><div class="v">${s.cost_centers}</div><div class="l">Active cost centers</div></a></div>
    ${s.waiting || s.not_approved ? `<a class="note ${s.waiting ? 'warn' : ''} no-print" href="#/recurring?status=approval" style="display:block">${s.waiting ? `<b data-noi18n>${s.waiting}</b> <span>new recurring payment(s) waiting for the CFO's approval.</span> ` : ''}${s.not_approved ? `<span data-noi18n>${s.not_approved}</span> <span>not approved.</span> ` : ''}<span>They are not counted until approved.</span></a>` : ''}
    ${s.cost_centers ? '' : `<div class="note warn no-print"><b>No cost centers yet.</b> <span>They are imported from your Excel file by the administrator.</span> <a href="#/cost-centers">Cost Centers</a></div>`}
    ${s.variable ? `<div class="muted"><span data-noi18n>${s.variable}</span> variable payment(s): their expected amount is only an estimate until each period’s bill is entered.</div>` : ''}
    ${filterForm('rf', `<label class="f">Status<select class="input" name="status">${opt('active', 'Active', status)}${opt('inactive', 'Switched off', status)}${opt('approval', 'New, not approved yet', status)}${opt('all', 'All', status)}</select></label>
      <label class="f">Category<select class="input" name="category_id"><option value="">All</option>${cats.categories.map((c) => `<option value="${c.id}" ${String(c.id) === query.category_id ? 'selected' : ''} data-noi18n>${esc(catText(c.name_en, c.name_ar))}</option>`).join('')}</select></label>
      <label class="f">Search<input class="input" name="search" value="${esc(query.search || '')}" placeholder="Name, code or who is paid"></label>`)}
    <div class="card">${r.rows.length ? `<div class="tbl-wrap"><table class="t"><thead><tr><th>Payment</th><th>Paid to</th><th>Category</th><th>Cost center</th><th>How often</th><th class="num">Expected SAR</th><th>Next due</th><th>Last paid</th></tr></thead><tbody>
      ${r.rows.map((d) => `<tr class="click ${d.overdue ? 'warnrow' : ''}" data-href="#/recurring/${d.id}"><td><b>${esc(d.name)}</b> <span class="code">${esc(d.code)}</span>${d.active ? '' : ` ${rcState(d)}`}</td>
        <td>${esc(d.payee)}</td><td>${catName(d.category_en, d.category_ar)}${d.subcategory_en ? `<div class="muted">${catName(d.subcategory_en, d.subcategory_ar)}</div>` : ''}</td>
        <td>${d.cc_code ? `<span data-noi18n>${esc(d.cc_code)}</span><div class="muted">${esc(d.cc_name)}</div>` : '<span class="muted">—</span>'}</td>
        <td>${rcFreq(d)}<div class="muted">${rcType(d.payment_type)}</div></td><td class="num"><b>${sar(d.expected_amount_h)}</b></td>
        <td class="${d.overdue ? 'neg' : ''}">${d.next_due ? fmtDate(d.next_due) : '—'}${d.overdue ? `<div><span data-noi18n>${d.overdue}</span> overdue</div>` : ''}</td><td>${d.last_paid ? fmtDate(d.last_paid) : '—'}</td></tr>`).join('')}
      </tbody></table></div>` : `<div class="empty">${status === 'active' && !query.search && !query.category_id ? 'No recurring payments yet.' : 'Nothing matches.'}</div>`}</div></div>`;
  onFilter(main, 'rf', '#/recurring');
  clickRows(main);
  wireExport(main, `recurring-payments-${r.today}`, () => [{ name: 'Recurring payments', header: ['Code', 'Payment', 'Paid to', 'Category', 'Subcategory', 'Cost center', 'Type', 'How often', 'Expected SAR', 'Each month SAR', 'Start', 'End', 'Next due', 'Last paid', 'Status'],
    rows: r.rows.map((d) => [d.code, d.name, d.payee, d.category_en, d.subcategory_en || '', d.cc_code ? ccLabel({ code: d.cc_code, name: d.cc_name }) : '', rcType(d.payment_type), d.frequency === 'CUSTOM' ? `Every ${d.interval_count} ${d.interval_unit}` : RC_FREQ[d.frequency],
      sarNum(d.expected_amount_h), sarNum(d.monthly_h), d.start_date, d.end_date || '', d.next_due || '', d.last_paid || '', rcStateText(d)]) }]);
}

// ───────────────────────── recurring payments: add / edit ─────────────────────────
async function RecurringForm(main, { id }) {
  const [o, d] = await Promise.all([GET('/api/recurring/options'), id ? GET('/api/recurring/' + id) : null]);
  if (!canPay()) { location.hash = id ? `#/recurring/${id}` : '#/recurring'; return; }
  const v = d || { payment_type: 'FIXED', frequency: 'MONTHLY', payment_method: 'BANK_TRANSFER', start_date: '', interval_unit: 'month' };
  const cats = o.categories.filter((c) => c.active || c.id === v.category_id);
  const sups = d && d.supplier_id && !o.suppliers.some((s) => s.id === d.supplier_id) ? [...o.suppliers, { id: d.supplier_id, supplier_name: d.payee }] : o.suppliers;
  const ccs = d && d.cost_center_id && !o.cost_centers.some((c) => c.id === d.cost_center_id) ? [...o.cost_centers, { id: d.cost_center_id, code: d.cc_code, name: d.cc_name }] : o.cost_centers;
  // accounts: a change to a live payment is a request; a new payment waits for the CFO; one not approved is still theirs to change
  if (d?.approval === 'PENDING' && isAcc()) { location.replace(`#/recurring/${d.id}`); return; }
  const locked = d?.schedule_locked, asks = !!d && isAcc() && !d.approval, asksNew = !d && isAcc();
  main.innerHTML = head(d ? `Edit ${esc(d.name)}` : 'Add recurring payment', d ? `<span class="code">${esc(d.code)}</span>` : 'The payment is set up once; each due period is then created for you', `<a class="btn" href="#/recurring${d ? '/' + d.id : ''}">Cancel</a>`) + `
    <form class="card card-b stack" id="rpf" style="max-width:900px">
      ${asks ? '<div class="note">Changes to a recurring payment go to the CFO for approval. Nothing changes until the CFO approves.</div>' : ''}
      ${asksNew ? '<div class="note">A new recurring payment goes to the CFO for approval. No due payment is created until the CFO approves it.</div>' : ''}
      ${d?.approval && isAcc() ? '<div class="note warn">This payment is not approved yet. Save your changes, then send it to the CFO again from its page.</div>' : ''}
      ${locked ? '<div class="note warn">Payments are already recorded against this schedule, so its start date and frequency cannot change.</div>' : ''}
      <div class="form-grid">
        <label class="f full">Payment name<input class="input" name="name" maxlength="120" required value="${esc(v.name || '')}" placeholder="For example: Rent – Jish branch"></label>
        <label class="f">Category<select class="input" name="category_id" required><option value="">Choose…</option>${cats.map((c) => `<option value="${c.id}" ${c.id === v.category_id ? 'selected' : ''} data-noi18n>${esc(catText(c.name_en, c.name_ar))}</option>`).join('')}</select></label>
        <label class="f">Subcategory<select class="input" name="subcategory_id"></select></label>
        <label class="f">Paid to (supplier)<select class="input" name="supplier_id"><option value="">Not a supplier on file</option>${sups.map((s) => opt(s.id, s.supplier_name, v.supplier_id)).join('')}</select></label>
        <label class="f" id="benf">Paid to (name)<input class="input" name="beneficiary" maxlength="200" value="${esc(v.beneficiary || '')}" placeholder="Landlord, authority, company…"></label>
        <label class="f">Account / contract number<input class="input" name="supplier_reference" maxlength="100" value="${esc(v.supplier_reference || '')}"></label>
        <label class="f">Type<select class="input" name="payment_type">${opt('FIXED', 'Fixed — the same amount every time', v.payment_type)}${opt('VARIABLE', 'Variable — the bill changes every time', v.payment_type)}</select></label>
        <label class="f"><span id="amtl">Amount (SAR)</span><input class="input" name="expected_amount" inputmode="decimal" value="${sarIn(v.expected_amount_h)}"></label>
        <label class="f">How often<select class="input" name="frequency" ${locked ? 'disabled' : ''}>${Object.entries(RC_FREQ).map(([k, l]) => opt(k, l, v.frequency)).join('')}</select></label>
        <label class="f cust">Every<input class="input" name="interval_count" type="number" min="1" max="3650" value="${v.interval_count || 1}" ${locked ? 'disabled' : ''}></label>
        <label class="f cust">Unit<select class="input" name="interval_unit" ${locked ? 'disabled' : ''}>${opt('day', 'Days', v.interval_unit)}${opt('week', 'Weeks', v.interval_unit)}${opt('month', 'Months', v.interval_unit)}</select></label>
        <label class="f">First due date<input class="input" type="date" name="start_date" required value="${v.start_date || ''}" ${locked ? 'disabled' : ''}></label>
        <label class="f">Last date (optional)<input class="input" type="date" name="end_date" value="${v.end_date || ''}"></label>
        <label class="f">Cost center<select class="input" name="cost_center_id"><option value="">${ccs.length ? 'Not set' : 'No cost centers imported yet'}</option>${ccs.map((c) => `<option value="${c.id}" ${c.id === v.cost_center_id ? 'selected' : ''} data-noi18n>${esc(ccLabel(c))}</option>`).join('')}</select></label>
        <label class="f">Payment method<select class="input" name="payment_method">${o.methods.map((m) => opt(m, RC_METHOD[m], v.payment_method)).join('')}</select></label>
        <label class="full row" style="gap:8px;align-items:center"><input type="checkbox" name="vat_included" ${v.vat_included ? 'checked' : ''}> <span>The amount includes VAT (it is claimed once the tax invoice is recorded)</span></label>
        <label class="full long row" style="gap:8px;align-items:center"><input type="checkbox" name="spread" ${v.spread ? 'checked' : ''}> <span>Spread the cost over the months it covers (each month’s profit then carries its own share)</span></label>
        <details class="full" ${v.prepaid_h ? 'open' : ''}><summary>Already paid when the books started</summary><div class="form-grid" style="margin-top:10px">
          <label class="f">Already paid, not used yet (SAR)<input class="input" name="prepaid_amount" inputmode="decimal" value="${sarIn(v.prepaid_h)}"></label>
          <label class="f">As at (the day before the books start)<input class="input" type="date" name="prepaid_from" value="${v.prepaid_from || ''}"></label>
          <label class="f">Paid up to<input class="input" type="date" name="prepaid_until" value="${v.prepaid_until || ''}"></label></div>
          <div class="muted">It enters the books as a prepaid expense, then becomes a cost month by month. Do not also put it in an opening journal.</div><div class="muted">If its VAT was already claimed, enter the amount without VAT.</div></details>
        <label class="f full">Description<input class="input" name="description" maxlength="500" value="${esc(v.description || '')}"></label>
        <label class="f full">Notes<textarea class="input" name="notes" rows="2" maxlength="1000">${esc(v.notes || '')}</textarea></label>
        ${asks ? '<label class="f full">Reason for the change (the CFO sees this)<input class="input" name="reason" maxlength="300" required></label>' : ''}
        ${asksNew ? '<label class="f full">Why is this payment needed? (the CFO sees this)<input class="input" name="reason" maxlength="300" required></label>' : ''}
      </div>
      ${d ? '' : '<label id="bfl" class="row" style="gap:8px;align-items:center" hidden><input type="checkbox" name="backfill"> <span>Also create the past periods since the first due date (to enter history)</span></label>'}
      <div class="muted" id="sched"></div>
      <div class="row"><div class="grow muted">Due periods are created <span data-noi18n>${o.horizon_days}</span> days ahead, automatically.</div><button class="btn primary">${asks || asksNew ? 'Send to the CFO for approval' : d ? 'Save changes' : 'Add recurring payment'}</button></div>
    </form>`;
  const f = $('#rpf', main), today = d?.today || new Date(Date.now() + 3 * 3600e3).toISOString().slice(0, 10);
  let wasLong = false;
  const subs = () => { const c = o.categories.find((x) => String(x.id) === f.category_id.value);
    f.subcategory_id.innerHTML = '<option value="">—</option>' + (c ? c.subs.filter((x) => x.active || x.id === v.subcategory_id).map((x) => `<option value="${x.id}" ${x.id === v.subcategory_id ? 'selected' : ''} data-noi18n>${esc(catText(x.name_en, x.name_ar))}</option>`).join('') : ''); };
  const sync = () => {
    $('#benf', main).hidden = !!f.supplier_id.value;
    $$('.cust', main).forEach((e) => { e.hidden = f.frequency.value !== 'CUSTOM'; });
    $('#amtl', main).textContent = f.payment_type.value === 'FIXED' ? 'Amount (SAR)' : 'Estimated amount (SAR)';
    const n = Number(f.interval_count.value), u = f.interval_unit.value;
    const long = ['QUARTERLY', 'SEMIANNUAL', 'ANNUAL'].includes(f.frequency.value) || (f.frequency.value === 'CUSTOM' && (u === 'month' ? n > 1 : n * (u === 'week' ? 7 : 1) > 31));
    $('.long', main).hidden = !long;
    if (!d && long && !wasLong) f.spread.checked = true; // a new payment covering several months is spread unless someone says no
    wasLong = long;
    const bf = $('#bfl', main); if (bf) bf.hidden = !(f.start_date.value && f.start_date.value < today);
  };
  subs(); sync();
  f.category_id.onchange = subs;
  f.addEventListener('change', sync);
  f.addEventListener('input', () => { state.dirty = true; });
  f.onsubmit = async (e) => {
    e.preventDefault();
    const body = Object.fromEntries(new FormData(f));
    if (locked) Object.assign(body, { frequency: d.frequency, interval_count: d.interval_count, interval_unit: d.interval_unit, start_date: d.start_date });
    body.backfill = body.backfill === 'on'; body.spread = body.spread === 'on'; body.vat_included = body.vat_included === 'on';
    await busy($('button.primary', f), async () => {
      const r = await api(d ? 'PUT' : 'POST', '/api/recurring' + (d ? '/' + d.id : ''), body);
      state.dirty = false; toast(r.request_id ? 'Sent to the CFO for approval' : d && !r.changed ? 'Nothing was changed' : d ? 'Saved' : 'Recurring payment added'); location.hash = `#/recurring/${r.id}`;
    });
  };
}

// ───────────────────────── recurring payments: one payment ─────────────────────────
const occTable = (rows, withName) => `<div class="tbl-wrap"><table class="t"><thead><tr><th>Due</th>${withName ? '<th>Payment</th><th>Paid to</th>' : ''}<th>Period</th><th>Status</th><th class="num">Amount SAR</th><th class="num">Paid</th><th class="num">Still to pay</th>${withName ? '<th>Cost center</th>' : '<th>Reference</th>'}</tr></thead><tbody>
  ${rows.map((o) => `<tr class="click ${o.overdue ? 'warnrow' : ''}" data-href="#/due-payments/${o.id}"><td class="${o.overdue ? 'neg' : ''}">${fmtDate(o.due_date)}${o.days_overdue ? `<div><span data-noi18n>${o.days_overdue}</span> day(s) late</div>` : ''}</td>
    ${withName ? `<td><b>${esc(o.name)}</b><div class="muted">${catName(o.category_en, o.category_ar)}</div></td><td>${esc(o.payee)}</td>` : ''}
    <td>${rcPeriod(o)}</td><td>${rcBadge(o)}</td><td class="num">${rcAmount(o)}</td><td class="num">${o.paid_h ? sar(o.paid_h) : '—'}</td><td class="num">${o.cancelled || o.status === 'PAID' ? '—' : `<b>${sar(o.outstanding_h)}</b>`}</td>
    ${withName ? `<td>${o.cc_code ? `<span data-noi18n>${esc(o.cc_code)}</span>` : '<span class="muted">—</span>'}</td>` : `<td><span class="code">${esc(o.code)}</span></td>`}</tr>`).join('')}</tbody></table></div>`;

async function RecurringDetail(main, { id }) {
  const d = await GET('/api/recurring/' + id);
  const kv = (k, val) => `<div><div class="k">${k}</div><div>${val || '<span class="muted">—</span>'}</div></div>`;
  const open = d.occurrences.filter((o) => !o.cancelled && o.status !== 'PAID'), tpl = d.allocation_template || [];
  const asks = d.needs_approval, pend = d.requests.filter((q) => q.status === 'PENDING'), done = d.requests.filter((q) => q.status !== 'PENDING');
  // a new payment waiting for the CFO cannot be changed by accounts; one not approved is sent again by accounts, or switched on (approved) by the CFO
  const waiting = d.approval === 'PENDING', lockedForMe = waiting && isAcc(), canSplit = d.can_edit && !lockedForMe;
  const togBtn = !d.can_edit || waiting ? '' : d.can_submit ? '<button class="btn primary" id="sub">Send to the CFO for approval</button>'
    : d.approval ? (d.can_decide ? '<button class="btn primary" id="tog">Approve and switch on</button>' : '')
      : `<button class="btn ${d.active ? 'danger' : 'primary'}" id="tog">${d.active ? 'Switch off' : 'Switch on again'}</button>`;
  main.innerHTML = head(esc(d.name), `<span class="code">${esc(d.code)}</span> · <span data-noi18n>${esc(d.payee)}</span> · ${rcState(d)}`,
    `<a class="btn" href="#/recurring">All recurring payments</a>${d.can_edit && !lockedForMe ? `<a class="btn" href="#/recurring/${d.id}/edit">Edit</a>` : ''}${togBtn}`) + `<div class="stack">
    ${pend.map((q) => `<div class="card card-b row cr-pend" style="border-inline-start:4px solid var(--gold)"><div class="grow"><b>${CR_TYPE[q.type]}</b>${crDetail(q) ? `<div>${crDetail(q)}</div>` : ''}<div class="muted">${esc(q.requested_by_name)} · ${fmtTime(q.requested_at)} · ${esc(q.reason)}</div></div>${crBadge(q.status)} ${crButtons(q, d.can_decide, d.me)}</div>`).join('')}
    ${waiting ? '<div class="note warn">A new recurring payment, waiting for the CFO\'s approval. No due payment is created until then.</div>'
    : d.approval ? `<div class="note warn">Not approved by the CFO, so no due payment is created. ${d.can_submit ? 'Change it if needed, then send it to the CFO again.' : d.can_decide ? 'Switching it on approves it.' : ''}</div>`
    : d.active ? '' : `<div class="note warn">Switched off${d.deactivate_reason ? `: ${esc(d.deactivate_reason)}` : ''}. Its history is kept; no new due periods are created.</div>`}
    ${d.cost_center_id && !d.cc_active ? '<div class="note warn">The cost center of this payment is switched off.</div>' : ''}
    <div class="card card-b doc"><div class="form-grid">
      ${kv('Category', `${catName(d.category_en, d.category_ar)}${d.subcategory_en ? ` · ${catName(d.subcategory_en, d.subcategory_ar)}` : ''}`)}
      ${kv('Type', rcType(d.payment_type))}
      ${kv(d.payment_type === 'FIXED' ? 'Amount (SAR)' : 'Estimated amount (SAR)', `<b>${sar(d.expected_amount_h)}</b>`)}
      ${kv('How often', rcFreq(d))}
      ${kv('First due date', fmtDate(d.start_date))}
      ${kv('Last date', d.end_date ? fmtDate(d.end_date) : '<span class="muted">No end</span>')}
      ${kv('Cost center', d.cc_code ? `<span data-noi18n>${esc(ccLabel({ code: d.cc_code, name: d.cc_name }))}</span>` : '')}
      ${kv('Payment method', RC_METHOD[d.payment_method])}
      ${kv('Account / contract number', d.supplier_reference ? `<span data-noi18n>${esc(d.supplier_reference)}</span>` : '')}
      ${kv('Expected each month (SAR)', sar(d.monthly_h))}
      ${d.vat_included ? kv('VAT', 'Included in the amount') : ''}
      ${d.spread ? kv('Cost in the books', 'Spread over the months it covers') : ''}
      ${d.prepaid_h ? kv('Already paid when the books started', `<b data-noi18n>SAR ${sar(d.prepaid_h)}</b> <span>up to</span> <span data-noi18n>${fmtDate(d.prepaid_until)}</span>`) : ''}
      ${d.description ? `<div class="full">${kv('Description', esc(d.description))}</div>` : ''}${d.notes ? `<div class="full">${kv('Notes', esc(d.notes))}</div>` : ''}
    </div>${d.upcoming_dates.length ? `<div class="muted" style="margin-top:12px"><span>Next dates</span>: <span data-noi18n>${d.upcoming_dates.map(fmtDate).join(' · ')}</span></div>` : ''}</div>
    <div class="card"><div class="card-h"><h2>Due periods</h2><div class="row"><span class="muted"><span>Still to pay</span>: <b data-noi18n>SAR ${sar(open.reduce((a, o) => a + o.outstanding_h, 0))}</b></span>${d.can_edit && !d.approval ? '<button class="btn no-print" id="addo">Add a due payment by hand</button>' : ''}</div></div>
      ${d.occurrences.length ? occTable(d.occurrences, false) : `<div class="empty">${d.approval ? 'Due periods are created once the CFO approves this payment.' : 'No due periods yet.'}</div>`}</div>
    <div class="card" id="alloc"><div class="card-h"><h2>Split across cost centers</h2><div class="row no-print">${canSplit ? `<button class="btn" id="aledit">${tpl.length ? 'Change the split' : 'Split across cost centers'}</button>${tpl.length ? '<button class="btn" id="alreset">Remove the split</button>' : ''}` : ''}</div></div>
      ${tpl.length ? `<div class="tbl-wrap"><table class="t"><thead><tr><th>Cost center</th><th class="num">Share</th><th class="num">Of the usual amount (SAR)</th></tr></thead><tbody>${tpl.map((r) => `<tr class="${r.cc_active ? '' : 'muted'}"><td data-noi18n><b class="code">${esc(r.code)}</b> · ${esc(r.name)}</td><td class="num" data-noi18n>${pct(r.percent_bp)}</td><td class="num">${sar(Math.round((d.expected_amount_h * r.percent_bp) / 10000))}</td></tr>`).join('')}</tbody></table></div>` : ''}
      <div class="card-b muted" id="alnote">${tpl.length ? 'Every due period follows this split unless it is given its own.' : d.cc_code ? 'The whole amount goes to the one cost center above.' : 'No cost center yet.'}</div><div class="card-b stack" id="albox" hidden></div></div>
    ${filesCard(d.files, d.can_edit, ['CONTRACT', 'OTHER'])}
    ${done.length ? `<div class="card"><div class="card-h"><h2>Earlier requests</h2></div><div class="tbl-wrap"><table class="t"><thead><tr><th>Asked</th><th>Request</th><th>Reason</th><th>Result</th></tr></thead><tbody>
      ${done.map((q) => `<tr><td>${esc(q.requested_by_name)}<div class="muted">${fmtTime(q.requested_at)}</div></td><td>${CR_TYPE[q.type]}<div>${crDetail(q)}</div></td><td>${esc(q.reason)}</td>
        <td>${crBadge(q.status)}<div class="muted">${esc(q.decided_by_name || '')}${q.decision_note ? `: ${esc(q.decision_note)}` : ''}</div></td></tr>`).join('')}</tbody></table></div></div>` : ''}</div>`;
  addHistory(main, 'recurring_payment', d.id);
  // accounts send changes to the whole payment to the CFO, with a reason; the CFO's own are made straight away
  const askReason = (title, body) => modal({ title, body, ok: 'Send to the CFO', input: 'Reason' });
  const sent = (r, msg) => { toast(r.request_id ? 'Sent to the CFO for approval' : msg); router(); };
  const ale = $('#aledit', main);
  if (ale) ale.onclick = () => openAllocEditor(main, { rows: tpl, mode: 'PERCENT', total_h: d.expected_amount_h, allowAmount: false, askTemplate: false, previous: null,
    save: async (body) => {
      const reason = asks ? await askReason('Send this split to the CFO?', 'The CFO approves changes to a recurring payment. Nothing changes until then.') : undefined;
      if (asks && !reason) return;
      sent(await api('PUT', `/api/recurring/${d.id}/allocation`, { rows: body.rows, reason }), 'Split saved');
    } });
  const alr = $('#alreset', main);
  if (alr) alr.onclick = async () => {
    const what = 'Due periods without their own split go back to the one cost center of this payment. Periods that were given their own split keep it.';
    const reason = asks ? await askReason('Ask the CFO to remove the split?', what) : await modal({ title: 'Remove the split?', body: what, ok: 'Remove the split', okClass: 'danger' });
    if (!reason) return;
    await busy(alr, async () => sent(await api('PUT', `/api/recurring/${d.id}/allocation`, { rows: [], reason: asks ? reason : undefined }), 'Split removed'));
  };
  wireFiles(main, { recurring_id: d.id });
  wireRequests(main);
  clickRows(main);
  const tog = $('#tog', main);
  if (tog) tog.onclick = async () => {
    if (d.active) {
      const what = 'Its history stays. Future due periods that nobody has touched are removed.';
      const reason = asks ? await askReason('Ask the CFO to switch this payment off?', `The CFO decides. Nothing changes until then. ${what}`) : await modal({ title: `Switch off ${d.name}?`, body: what, ok: 'Switch off', okClass: 'danger', input: 'Reason' });
      if (!reason) return;
      await busy(tog, async () => sent(await api('POST', `/api/recurring/${d.id}/active`, { active: false, reason }), 'Switched off'));
    } else if (d.approval) { // the CFO approving a payment that was not approved
      if (!await modal({ title: 'Approve this payment?', body: 'It is switched on and its due periods are created.', ok: 'Approve' })) return;
      await busy(tog, async () => sent(await api('POST', `/api/recurring/${d.id}/active`, { active: true }), 'Approved and switched on'));
    } else {
      const reason = asks ? await askReason('Ask the CFO to switch this payment on again?', 'The CFO decides. Nothing changes until then.') : undefined;
      if (asks && !reason) return;
      await busy(tog, async () => sent(await api('POST', `/api/recurring/${d.id}/active`, { active: true, reason }), 'Switched on'));
    }
  };
  const sub = $('#sub', main);
  if (sub) sub.onclick = async () => {
    const reason = await askReason('Send this payment to the CFO again?', 'The CFO approves or rejects it. No due payment is created until it is approved.');
    if (reason) await busy(sub, async () => sent(await api('POST', `/api/recurring/${d.id}/submit`, { reason }), 'Sent'));
  };
  const add = $('#addo', main);
  if (add) add.onclick = async () => {
    const val = await formModal({ title: 'Add a due payment by hand', ok: 'Add', fields: [{ name: 'due_date', label: 'Due date', type: 'date', required: true }, { name: 'expected_amount', label: 'Amount (SAR)', value: sarIn(d.expected_amount_h), attrs: 'inputmode="decimal"' }, { name: 'notes', label: 'Notes', full: true }], save: (val) => { return api('POST', `/api/recurring/${d.id}/due-payments`, val); } });
    if (!val) return;
    toast('Added'); router();
  };
}

// ───────────────────────── cost center split ─────────────────────────
const ALLOC_SOURCE = { OWN: 'Set for this period', KEPT: 'Kept as it was when the first payment was recorded — later changes to the recurring payment do not move it', TEMPLATE: 'Follows the standing split of the recurring payment', SINGLE: 'The cost center of the recurring payment', NONE: 'Not allocated to a cost center yet' };
const pct = (bp) => `${(bp / 100).toFixed(2).replace(/\.?0+$/, '')}%`;
function allocCard(a, canEdit, cancelled) {
  return `<div class="card" id="alloc"><div class="card-h"><h2>Cost centers</h2><div class="row no-print">${canEdit && !cancelled ? `<button class="btn" id="aledit">${a.rows.length ? 'Change the split' : 'Allocate to cost centers'}</button>${a.source === 'OWN' ? '<button class="btn" id="alreset">Follow the recurring payment again</button>' : ''}` : ''}</div></div>
    ${a.problem ? `<div class="card-b" style="padding-bottom:0"><div class="note warn"><b>The split no longer matches the amount.</b> <span>${a.unallocated_h > 0 ? 'Not allocated' : 'Allocated too much'}</span>: <b data-noi18n>SAR ${sar(Math.abs(a.unallocated_h))}</b>. <span>Change the split so it adds up.</span></div></div>` : ''}
    ${a.rows.length ? `<div class="tbl-wrap"><table class="t"><thead><tr><th>Cost center</th><th class="num">Share</th><th class="num">Amount (SAR)</th><th class="num">Paid (SAR)</th></tr></thead><tbody>
      ${a.rows.map((r) => `<tr><td data-noi18n><b class="code">${esc(r.code)}</b> · ${esc(r.name)}</td><td class="num" data-noi18n>${r.share_bp == null ? '' : pct(r.share_bp)}</td><td class="num"><b>${sar(r.amount_h)}</b></td><td class="num">${sar(r.paid_h)}</td></tr>`).join('')}
      ${a.unallocated_h > 0 ? `<tr class="row-bad"><td>Not allocated</td><td></td><td class="num"><b>${sar(a.unallocated_h)}</b></td><td></td></tr>` : ''}</tbody></table></div>` : ''}
    <div class="card-b muted" id="alnote">${ALLOC_SOURCE[a.source]}</div><div class="card-b stack" id="albox" hidden></div></div>`;
}
/* The in-place editor. opts: { centers, rows:[{cost_center_id, percent_bp, amount_h}], mode, total_h, allowAmount, askTemplate, previous, save(body) } */
function allocEditor(box, opts) {
  const st = { mode: opts.mode === 'AMOUNT' && opts.allowAmount ? 'AMOUNT' : 'PERCENT', rows: [], template: false };
  const load = (rows, mode) => { st.mode = mode === 'AMOUNT' && opts.allowAmount ? 'AMOUNT' : 'PERCENT'; st.rows = rows.map((r) => ({ cc: String(r.cost_center_id), v: st.mode === 'AMOUNT' ? (r.amount_h == null ? '' : sarIn(r.amount_h)) : (r.percent_bp == null ? '' : String(r.percent_bp / 100)) })); };
  load(opts.rows, opts.mode);
  if (!st.rows.length) st.rows = [{ cc: '', v: st.mode === 'PERCENT' ? '100' : sarIn(opts.total_h) }];
  const num = (v) => { const n = Number(String(v).replace(/,/g, '')); return Number.isFinite(n) && n > 0 ? n : 0; };
  const sums = () => {
    const total = st.rows.reduce((a, r) => a + num(r.v), 0);
    if (st.mode === 'PERCENT') { const left = Math.round((100 - total) * 100) / 100; return { ok: left === 0, text: `${Math.round(total * 100) / 100}%`, left: left === 0 ? '' : `${Math.abs(left)}%`, over: left < 0 }; }
    const left = opts.total_h - Math.round(total * 100); return { ok: left === 0, text: sar(Math.round(total * 100)), left: left === 0 ? '' : `SAR ${sar(Math.abs(left))}`, over: left < 0 };
  };
  const other = (r) => { const n = num(r.v); if (!n || !opts.total_h) return ''; return st.mode === 'PERCENT' ? `SAR ${sar(Math.round((opts.total_h * n) / 100))}` : pct(Math.round((n * 1000000) / opts.total_h)); };
  const foot = () => { const s = sums(); $('#altot', box).innerHTML = `<span>Total</span>: <b data-noi18n>${s.text}</b>${s.ok ? ' <span class="badge b-RECEIVED">Adds up</span>' : ` · <span class="neg"><span>${s.over ? 'Too much' : 'Not allocated'}</span>: <b data-noi18n>${s.left}</b></span>`}`; $$('.alother', box).forEach((e, i) => { e.textContent = other(st.rows[i]); }); };
  const draw = () => {
    const used = new Set(st.rows.map((r) => r.cc));
    box.innerHTML = `<div class="form-grid">${opts.allowAmount ? `<label class="f">Split by<select class="input" id="almode">${opt('PERCENT', 'Percentage', st.mode)}${opt('AMOUNT', 'Amount (SAR)', st.mode)}</select></label>` : ''}
      ${opts.total_h ? `<div><div class="k">Amount to split (SAR)</div><div><b>${sar(opts.total_h)}</b></div></div>` : ''}</div>
      ${st.rows.map((r, i) => `<div class="row" style="flex-wrap:wrap;gap:8px"><select class="input grow alcc" data-i="${i}" data-noi18n style="min-width:180px"><option value="">—</option>${opts.centers.filter((c) => c.active !== 0 || String(c.id) === r.cc).map((c) => `<option value="${c.id}" ${String(c.id) === r.cc ? 'selected' : ''} ${used.has(String(c.id)) && String(c.id) !== r.cc ? 'disabled' : ''}>${esc(ccLabel(c))}</option>`).join('')}</select>
        <input class="input num alv" data-i="${i}" value="${esc(r.v)}" inputmode="decimal" style="max-width:130px" aria-label="${st.mode === 'PERCENT' ? 'Share %' : 'Amount (SAR)'}"><span class="muted" data-noi18n>${st.mode === 'PERCENT' ? '%' : 'SAR'}</span>
        <span class="muted alother" data-noi18n style="min-width:110px"></span><button type="button" class="btn sm alrm" data-i="${i}" ${st.rows.length === 1 ? 'disabled' : ''}>Remove</button></div>`).join('')}
      <div class="row" style="flex-wrap:wrap"><button type="button" class="btn sm" id="aladd">Add a cost center</button><button type="button" class="btn sm" id="aleq">Split equally</button>${opts.previous ? '<button type="button" class="btn sm" id="alprev">Same as last time</button>' : ''}<div class="grow"></div><div id="altot"></div></div>
      ${opts.askTemplate && st.mode === 'PERCENT' ? `<label class="row" style="gap:8px"><input type="checkbox" id="altpl" ${st.template ? 'checked' : ''}><span>Use this split for the coming periods of this payment too</span>${isAcc() ? '<span class="muted">(the CFO approves this part)</span>' : ''}</label>` : ''}
      <div class="row"><div class="grow"></div><button type="button" class="btn" id="alx">Cancel</button><button type="button" class="btn primary" id="alsave">Save the split</button></div>`;
    foot();
    $$('.alcc', box).forEach((e) => { e.onchange = () => { st.rows[Number(e.dataset.i)].cc = e.value; draw(); }; });
    $$('.alv', box).forEach((e) => { e.oninput = () => { st.rows[Number(e.dataset.i)].v = e.value; foot(); }; });
    $$('.alrm', box).forEach((e) => { e.onclick = () => { st.rows.splice(Number(e.dataset.i), 1); draw(); }; });
    const on = (sel, fn) => { const e = $(sel, box); if (e) e.onclick = fn; };
    on('#aladd', () => { if (st.rows.length >= 30) return; st.rows.push({ cc: '', v: '' }); draw(); });
    on('#aleq', () => { const n = st.rows.length; if (st.mode === 'PERCENT') { const each = Math.floor(10000 / n); st.rows.forEach((r, i) => { r.v = String((each + (i < 10000 - each * n ? 1 : 0)) / 100); }); } else { const each = Math.floor(opts.total_h / n); st.rows.forEach((r, i) => { r.v = sarIn(each + (i < opts.total_h - each * n ? 1 : 0)); }); } draw(); });
    on('#alprev', () => { load(opts.previous.rows, opts.previous.mode); draw(); });
    on('#alx', () => opts.cancel());
    const m = $('#almode', box); if (m) m.onchange = () => { const was = st.mode; st.mode = m.value; st.rows.forEach((r) => { const n = num(r.v); r.v = !n || !opts.total_h ? '' : was === 'PERCENT' ? sarIn(Math.round((opts.total_h * n) / 100)) : String(Math.round((n * 1000000) / opts.total_h) / 100); }); draw(); };
    const tp = $('#altpl', box); if (tp) tp.onchange = () => { st.template = tp.checked; };
    on('#alsave', () => {
      if (st.rows.some((r) => !r.cc)) return toast('Choose a cost center on every row', true);
      busy($('#alsave', box), () => opts.save({ mode: st.mode, save_as_template: st.template && st.mode === 'PERCENT', rows: st.rows.map((r) => (st.mode === 'PERCENT' ? { cost_center_id: Number(r.cc), percent: r.v.trim() } : { cost_center_id: Number(r.cc), amount: r.v.trim() })) }));
    });
  };
  draw();
}
async function openAllocEditor(main, opts) {
  const box = $('#albox', main), centers = (await GET('/api/recurring/options')).cost_centers;
  for (const r of opts.rows) if (!centers.some((c) => c.id === r.cost_center_id)) centers.push({ id: r.cost_center_id, code: r.code, name: r.name || '', active: 0 });
  if (!centers.length) return toast('No cost centers yet. The administrator imports them first.', true);
  box.hidden = false; $$('#aledit, #alreset, #alnote', main).forEach((e) => { e.hidden = true; });
  allocEditor(box, { ...opts, centers, cancel: () => router() });
  box.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

// ───────────────────────── due payments ─────────────────────────
async function DuePayments(main, _p, query) {
  const view = query.view || 'OPEN';
  const r = await GET('/api/due-payments?' + qs({ view, from: query.from || '', to: query.to || '' }));
  const t = r.totals;
  main.innerHTML = head('Due Payments', `Every due period of the recurring payments · today ${fmtDate(r.today)}`, exportBtns()) + `<div class="stack">
    <div class="tiles">
      <a class="card tile money-t ${t.overdue ? 'hot' : ''}" href="#/due-payments?view=OVERDUE"><div class="v">${sar(t.overdue_h)}</div><div class="l"><span>Overdue</span> · <span data-noi18n>${t.overdue}</span></div></a>
      <div class="card tile money-t"><div class="v">${sar(t.week_h)}</div><div class="l">Due in the next 7 days (SAR)</div></div>
      <div class="card tile money-t"><div class="v">${sar(t.month_h)}</div><div class="l">Due in the next 30 days (SAR)</div></div>
      <div class="card tile money-t"><div class="v">${sar(t.open_h)}</div><div class="l">All open due payments (SAR)</div></div></div>
    ${t.estimates ? `<div class="note warn no-print"><b><span data-noi18n>${t.estimates}</span> open period(s) of variable payments still show an estimate.</b> <span>Record the invoice when it arrives.</span></div>` : ''}
    ${t.requests ? `<div class="note warn no-print"><b><span data-noi18n>${t.requests}</span> change request(s) are waiting for the CFO.</b> <a href="#/change-requests">Change Requests</a></div>` : ''}
    ${filterForm('df', `<label class="f">Show<select class="input" name="view">${opt('OPEN', 'Still to pay', view)}${opt('OVERDUE', 'Overdue', view)}${opt('PAID', 'Paid', view)}${opt('CANCELLED', 'Cancelled', view)}${opt('ALL', 'All', view)}</select></label>
      <label class="f">Due from<input class="input" type="date" name="from" value="${esc(query.from || '')}"></label><label class="f">Due to<input class="input" type="date" name="to" value="${esc(query.to || '')}"></label>`)}
    <div class="card">${r.rows.length ? occTable(r.rows, true) : '<div class="empty">Nothing to show.</div>'}</div></div>`;
  onFilter(main, 'df', '#/due-payments');
  clickRows(main);
  wireExport(main, `due-payments-${r.today}`, () => [{ name: 'Due payments', header: ['Reference', 'Due', 'Payment', 'Paid to', 'Category', 'Cost center', 'Period', 'Status', 'Amount SAR', 'Estimate', 'Paid SAR', 'Still to pay SAR', 'Last paid'],
    rows: r.rows.map((o) => [o.code, o.due_date, o.name, o.payee, o.category_en, o.cc_code || '', o.period_key, RC_STATUS[o.status][0], sarNum(o.payable_h), o.estimated ? 'Yes' : '', sarNum(o.paid_h), sarNum(o.outstanding_h), o.last_paid || '']) }]);
}

const FILE_KIND = { CONTRACT: 'Contract', INVOICE: 'Invoice', PAYMENT_PROOF: 'Payment proof', OTHER: 'Other document' };
const CR_TYPE = { ADJUSTMENT: 'Adjust the amount', PAYMENT_REVERSAL: 'Reverse a payment', CANCEL: 'Cancel a due payment',
  RECURRING_EDIT: 'Change the payment details', RECURRING_OFF: 'Switch off a recurring payment', RECURRING_ON: 'Switch a recurring payment on again', RECURRING_SPLIT: 'Change the cost-center split', RECURRING_NEW: 'Add a new recurring payment' };
const RC_FIELD = { name: 'Payment name', category_id: 'Category', subcategory_id: 'Subcategory', supplier_id: 'Paid to (supplier)', beneficiary: 'Paid to (name)', supplier_reference: 'Account / contract number',
  description: 'Description', payment_type: 'Type', frequency: 'How often', interval_count: 'Every', interval_unit: 'Unit', expected_amount_h: 'Amount (SAR)', start_date: 'First due date', end_date: 'Last date',
  cost_center_id: 'Cost center', payment_method: 'Payment method', notes: 'Notes',
  vat_included: 'Includes VAT', spread: 'Spread over its months', prepaid_h: 'Already paid, not used yet (SAR)', prepaid_from: 'As at (the day before the books start)', prepaid_until: 'Paid up to' };
const crVal = (k, v) => (v == null || v === '' ? '<span class="muted">—</span>' : k === 'expected_amount_h' || k === 'prepaid_h' ? `<span data-noi18n>SAR&nbsp;${sar(v)}</span>` : k === 'payment_type' ? rcType(v)
  : k === 'frequency' ? RC_FREQ[v] || esc(v) : k === 'payment_method' ? RC_METHOD[v] || esc(v) : k === 'interval_unit' ? ({ day: 'Days', week: 'Weeks', month: 'Months' })[v] || esc(v)
  : k === 'spread' || k === 'vat_included' ? (v ? 'Yes' : 'No') : ['start_date', 'end_date', 'prepaid_from', 'prepaid_until'].includes(k) ? fmtDate(v) : typeof v === 'object' ? catName(v.en, v.ar) : `<span data-noi18n>${esc(v)}</span>`);
const crSplit = (rows) => (rows.length ? `<span data-noi18n>${rows.map((r) => `${esc(r.code)} ${pct(r.percent_bp)}`).join(' · ')}</span>` : '<span>No split (one cost center)</span>');
const ARROW = '<span class="arr" aria-hidden="true">→</span>';
const CR_STATUS = { PENDING: ['Waiting for CFO', 'b-SUBMITTED'], APPROVED: ['Approved', 'b-RECEIVED'], REJECTED: ['Rejected', 'b-REJECTED'], WITHDRAWN: ['Withdrawn', 'b-DRAFT'] };
const crBadge = (s) => `<span class="badge ${CR_STATUS[s][1]}">${CR_STATUS[s][0]}</span>`;
const crDetail = (q) => (q.type === 'ADJUSTMENT' ? `<span>${q.amount_h < 0 ? 'Reduce by' : 'Increase by'}</span> <b data-noi18n>SAR ${sar(Math.abs(q.amount_h))}</b>`
  : q.type === 'PAYMENT_REVERSAL' ? `<span>Payment of</span> <b data-noi18n>SAR ${sar(q.payment_amount_h)} · ${fmtDate(q.payment_date)}</b>`
  : q.type === 'RECURRING_EDIT' && q.changes ? q.changes.map((c) => `<div class="cr-ch"><span>${RC_FIELD[c.k] || esc(c.k)}</span>: <span class="muted">${crVal(c.k, c.before)}</span> ${ARROW} <b>${crVal(c.k, c.after)}</b></div>`).join('')
  : q.type === 'RECURRING_SPLIT' && q.split ? `<span class="muted">${crSplit(q.split.before)}</span> ${ARROW} <b>${crSplit(q.split.after)}</b>`
  : q.type === 'RECURRING_NEW' && q.proposal ? `<span>${rcType(q.proposal.payment_type)}</span> · ${rcFreq(q.proposal)} · <b data-noi18n>SAR&nbsp;${sar(q.proposal.expected_amount_h)}</b> · <span>from</span> ${fmtDate(q.proposal.start_date)}` : '');
// a new payment: not live until the CFO approves it
const rcState = (d) => (d.approval === 'PENDING' ? '<span class="badge b-SUBMITTED">Waiting for CFO approval</span>' : d.approval ? '<span class="badge b-REJECTED">Not approved</span>'
  : d.active ? '<span class="badge b-RECEIVED">Active</span>' : '<span class="badge b-DRAFT">Switched off</span>');
const rcStateText = (d) => (d.approval === 'PENDING' ? 'Waiting for CFO approval' : d.approval ? 'Not approved' : d.active ? 'Active' : 'Switched off');
const fileSize = (n) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1000))} KB`);

// Sends an entry. When the server answers "this looks like a duplicate" it shows what was found;
// the CFO may save anyway with a written explanation, everyone else is stopped.
async function sendDupAware(method, path, body) {
  try { return await api(method, path, body); } catch (err) {
    if (!err.data?.duplicate) throw err;
    const found = `<div class="note warn"><b>${esc(err.message)}</b></div><ul style="margin:10px 0;padding-inline-start:18px">${err.data.duplicates.map((d) => `<li data-noi18n><b>${esc(d.what)}</b> — ${esc(d.detail)}</li>`).join('')}</ul>`;
    if (!err.data.can_override) { await modal({ title: 'Possible duplicate', body: `${found}<div class="muted">Nothing was saved. Only the CFO can save it anyway, with an explanation.</div>`, ok: 'OK', cancel: '' }); return null; }
    const reason = await modal({ title: 'Possible duplicate', body: found, ok: 'Save anyway', okClass: 'danger', input: 'Why this is not a duplicate' });
    if (!reason) return null;
    return api(method, path, { ...body, override_reason: reason });
  }
}
const adjustFields = () => [{ name: 'direction', label: 'Change', options: [['DOWN', 'Reduce — credit note or discount'], ['UP', 'Increase — penalty or extra charge']] },
  { name: 'amount', label: 'By how much (SAR)', required: true, attrs: 'inputmode="decimal"' }, { name: 'reason', label: 'Reason', required: true, full: true }];

function filesCard(files, canEdit, kinds) {
  return `<div class="card"><div class="card-h"><h2>Documents</h2>${canEdit ? `<div class="row no-print"><select class="input" id="fkind" style="width:auto">${kinds.map((k) => `<option value="${k}">${FILE_KIND[k]}</option>`).join('')}</select>
      <input type="file" id="ffile" accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png" hidden><button class="btn" id="fadd">Attach a file</button></div>` : ''}</div>
    ${files.length ? `<div class="tbl-wrap"><table class="t"><thead><tr><th>Document</th><th>Type</th><th>Attached by</th><th></th></tr></thead><tbody>
      ${files.map((f) => `<tr class="${f.removed ? 'muted' : ''}"><td data-noi18n>${f.removed ? `<s>${esc(f.original_name)}</s>` : `<a href="/api/finance-files/${f.id}" target="_blank" rel="noopener"><b>${esc(f.original_name)}</b></a>`} <span class="muted">${fileSize(f.size)}</span></td>
        <td>${FILE_KIND[f.kind]}</td><td>${esc(f.by_name)}<div class="muted">${fmtTime(f.uploaded_at)}</div></td>
        <td>${f.removed ? `<span class="badge b-DRAFT">Removed</span><div class="muted">${esc(f.remove_reason || '')}</div>` : canEdit ? `<button class="btn sm danger no-print" data-frm="${f.id}">Remove</button>` : ''}</td></tr>`).join('')}</tbody></table></div>`
    : '<div class="empty">No documents attached. PDF, JPEG or PNG, up to 4 MB each; photos are made smaller before they are sent.</div>'}</div>`;
}
function wireFiles(main, owner) {
  const add = $('#fadd', main), input = $('#ffile', main);
  if (add) {
    add.onclick = () => input.click();
    input.onchange = async () => {
      const file = input.files[0]; if (!file) return;
      if (file.size > 5e6) return toast('The file is too large (at most 5 MB)', true);
      // photos are made smaller in the browser first: the hosted site refuses a request over 4.5 MB before the ERP sees it
      let data;
      try {
        data = /^image\/(jpeg|png)$/.test(file.type) && typeof shrinkPhoto === 'function' ? await shrinkPhoto(file, 1600)
          : await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(new Error('The file could not be read')); r.readAsDataURL(file); });
      } catch (e) { return toast(e.message, true); }
      if (data.length > 4e6) return toast('The file is too large to upload (at most 4 MB). Shrink the PDF or take the photo again at a lower quality.', true);
      await busy(add, async () => { await api('POST', '/api/finance-files', { ...owner, kind: $('#fkind', main).value, file_name: file.name, data }); toast('Document attached'); router(); });
    };
  }
  $$('[data-frm]', main).forEach((b) => { b.onclick = async () => {
    const reason = await modal({ title: 'Remove this document?', body: 'It stays on record as removed, but can no longer be opened.', ok: 'Remove', okClass: 'danger', input: 'Reason' });
    if (!reason) return;
    try { await api('POST', `/api/finance-files/${b.dataset.frm}/remove`, { reason }); toast('Removed'); router(); } catch (err) { toast(err.message, true); }
  }; });
}
// Approve / reject / withdraw buttons of change requests, wherever they are listed.
function wireRequests(main) {
  // the button stays switched off while the answer is on its way, so a double-click sends it once
  const act = (b, path, body, msg) => busy(b, async () => { await api('POST', `/api/change-requests/${b.dataset.id}/${path}`, body); toast(msg); router(); });
  $$('[data-crok]', main).forEach((b) => { b.onclick = async () => { if (await modal({ title: 'Approve this request?', body: 'The change is made straight away and recorded under your name.', ok: 'Approve' })) act(b, 'decide', { decision: 'APPROVE' }, 'Approved'); }; });
  $$('[data-crno]', main).forEach((b) => { b.onclick = async () => { const note = await modal({ title: 'Reject this request?', ok: 'Reject', okClass: 'danger', input: 'Reason' }); if (note) act(b, 'decide', { decision: 'REJECT', note }, 'Rejected'); }; });
  $$('[data-crwd]', main).forEach((b) => { b.onclick = () => act(b, 'withdraw', {}, 'Withdrawn'); });
}
const crButtons = (q, canDecide, me) => (q.status !== 'PENDING' ? '' : `${canDecide ? `<button class="btn sm primary no-print" data-crok data-id="${q.id}">Approve</button> <button class="btn sm danger no-print" data-crno data-id="${q.id}">Reject</button>` : ''}${q.requested_by === me ? `<button class="btn sm no-print" data-crwd data-id="${q.id}">Withdraw</button>` : ''}`);

async function DuePaymentDetail(main, { id }) {
  const o = await GET('/api/due-payments/' + id);
  const kv = (k, val) => `<div><div class="k">${k}</div><div>${val || '<span class="muted">—</span>'}</div></div>`;
  const pending = o.requests.filter((q) => q.status === 'PENDING'), me = state.me.id;
  const acts = [];
  if (o.can_edit && !o.cancelled) {
    if (o.status !== 'PAID') acts.push(`<button class="btn ${o.estimated ? '' : 'primary'}" id="pay">Record a payment</button>`);
    acts.push(`<button class="btn ${o.estimated ? 'primary' : ''}" id="inv">${o.has_invoice ? 'Change the invoice' : 'Record the invoice'}</button>`);
    acts.push(`<button class="btn" id="chg">${o.has_invoice ? 'Change the due date' : 'Change the expected amount or due date'}</button>`);
    if (!o.estimated) acts.push(`<button class="btn" id="adj">${o.can_decide ? 'Adjust the amount' : 'Ask to adjust the amount'}</button>`);
    if (!o.paid_h) acts.push(`<button class="btn danger" id="cx">${o.can_decide ? 'Cancel this due payment' : 'Ask to cancel'}</button>`);
  }
  if (o.can_decide && o.cancelled) acts.push('<button class="btn" id="rs">Restore</button>');
  main.innerHTML = head(`${esc(o.name)} — ${rcPeriod(o)}`, `<span class="code">${esc(o.code)}</span> · <span data-noi18n>${esc(o.payee)}</span> · ${rcBadge(o)}`, `<a class="btn" href="#/due-payments">All due payments</a><a class="btn" href="#/recurring/${o.recurring_payment_id}">The recurring payment</a>`) + `<div class="stack">
    ${o.cancelled ? `<div class="note warn">Cancelled: ${esc(o.cancel_reason || '')}</div>` : ''}
    ${o.estimated && !o.cancelled ? '<div class="note warn">This is a variable payment. The amount shown is only an estimate — record this period’s invoice before recording a payment.</div>' : ''}
    ${pending.map((q) => `<div class="card card-b row cr-pend" style="border-inline-start:4px solid var(--gold)"><div class="grow"><b>${CR_TYPE[q.type]}</b> — ${crDetail(q)}<div class="muted">${esc(q.requested_by_name)} · ${fmtTime(q.requested_at)} · ${esc(q.reason)}</div></div>${crBadge(q.status)} ${crButtons(q, o.can_decide, me)}</div>`).join('')}
    ${acts.length ? `<div class="card card-b row no-print" style="flex-wrap:wrap"><div class="grow"></div>${acts.join('')}</div>` : ''}
    <div class="card card-b doc"><div class="form-grid">
      ${kv('Due date', `<span class="${o.overdue ? 'neg' : ''}">${fmtDate(o.due_date)}</span>${o.days_overdue ? ` <span class="neg"><span data-noi18n>${o.days_overdue}</span> day(s) late</span>` : ''}`)}
      ${kv('Period', rcPeriod(o))}
      ${kv(o.estimated ? 'Estimated amount (SAR)' : 'Amount to pay (SAR)', `<b>${sar(o.payable_h)}</b>`)}
      ${kv('Paid (SAR)', sar(o.paid_h))}
      ${kv('Still to pay (SAR)', `<b class="${o.outstanding_h && o.overdue ? 'neg' : ''}">${sar(o.outstanding_h)}</b>`)}
      ${kv('Category', catName(o.category_en, o.category_ar))}
      ${kv(o.allocation.rows.length > 1 ? 'Cost centers' : 'Cost center', o.allocation.rows.length ? `<span data-noi18n>${esc(o.allocation.rows.length > 1 ? o.allocation.rows.map((r) => r.code).join(' · ') : ccLabel(o.allocation.rows[0]))}</span>` : '')}
      ${kv('Payment method', RC_METHOD[o.payment_method])}
      ${o.notes ? `<div class="full">${kv('Notes', esc(o.notes))}</div>` : ''}</div></div>
    ${o.vat_inside_h && !o.vat_claimed_h ? `<div class="note"><span>VAT inside this amount</span>: <b data-noi18n>SAR ${sar(o.vat_inside_h)}</b>. <span>Record the tax invoice to claim it. Until then the full amount is a cost.</span></div>` : ''}
    ${sameNumber(o.same_number)}
    <div class="card"><div class="card-h"><h2>Invoice</h2>${o.has_invoice && o.can_edit && !o.cancelled && !o.paid_h && !o.adjust_h ? '<button class="btn sm danger no-print" id="invx">Remove the invoice</button>' : ''}</div>
      ${o.has_invoice ? `<div class="card-b doc"><div class="form-grid">
        ${kv('Invoice number', o.invoice_no ? `<b data-noi18n>${esc(o.invoice_no)}</b>` : '')}${kv('Invoice date', o.invoice_date ? fmtDate(o.invoice_date) : '')}
        ${kv('Invoice amount (SAR)', `<b>${sar(o.actual_amount_h)}</b>`)}${kv('Expected was (SAR)', sar(o.expected_amount_h))}
        ${o.invoice_vat_h ? `${kv('VAT claimed (SAR)', `<b>${sar(o.vat_claimed_h)}</b>`)}${kv('Seller’s VAT number', `<span data-noi18n>${esc(o.invoice_vat_no)}</span>`)}` : ''}
        ${kv('Recorded by', `${esc(o.invoice_by_name || '')}<div class="muted">${fmtTime(o.invoice_at)}</div>`)}
        ${o.invoice_notes ? `<div class="full">${kv('Notes', esc(o.invoice_notes))}</div>` : ''}</div>
        ${o.invoice_dup_reason ? `<div class="note warn" style="margin-top:12px"><b>This invoice number is also used elsewhere.</b> <span>Accepted by the CFO</span>: ${esc(o.invoice_dup_reason)}</div>` : ''}</div>`
    : '<div class="empty">No invoice recorded for this period yet.</div>'}
      ${o.adjustments.length ? `<div class="tbl-wrap"><table class="t"><thead><tr><th>Adjustment</th><th class="num">Amount SAR</th><th>Reason</th><th>Asked by</th><th>Approved by</th></tr></thead><tbody>
        ${o.adjustments.map((a) => `<tr><td>${a.amount_h < 0 ? 'Reduction' : 'Increase'}</td><td class="num"><b data-noi18n>${a.amount_h < 0 ? '−' : '+'}${sar(Math.abs(a.amount_h))}</b></td><td>${esc(a.reason)}</td><td>${esc(a.requested_by_name)}</td><td>${esc(a.approved_by_name)}<div class="muted">${fmtTime(a.approved_at)}</div></td></tr>`).join('')}
        </tbody><tfoot><tr><td>Amount to pay</td><td class="num">${sar(o.payable_h)}</td><td colspan="3"></td></tr></tfoot></table></div>` : ''}</div>
    <div class="card"><div class="card-h"><h2>Payments made</h2></div>${o.waiting_h ? `<div class="note warn"><span>A payment typed in by accounts is in the books only once the CFO confirms it or a line of an imported bank statement is matched to it.</span> <span>Waiting</span>: <b data-noi18n>SAR ${sar(o.waiting_h)}</b></div>` : ''}${o.payments.length ? `<div class="tbl-wrap"><table class="t"><thead><tr><th>Paid on</th><th class="num">Amount SAR</th><th>Method</th><th>Reference</th><th>Note</th><th>Recorded by</th><th></th></tr></thead><tbody>
      ${o.payments.map((p) => `<tr class="${p.reversed_at ? 'muted' : ''}"><td>${fmtDate(p.paid_date)}</td><td class="num">${p.reversed_at ? `<s>${sar(p.amount_h)}</s>` : `<b>${sar(p.amount_h)}</b>`}</td><td>${RC_METHOD[p.method] || esc(p.method)}</td><td><span data-noi18n>${esc(p.reference || '')}</span>${p.bank_code ? `<div><a class="code" href="#/bank/lines/${p.bank_line_id}" data-noi18n>${esc(p.bank_code)}</a></div>` : ''}</td>
        <td>${esc(p.note || '')}${p.dup_reason ? `<div class="muted"><span>Duplicate warning accepted</span>: ${esc(p.dup_reason)}</div>` : ''}</td>
        <td>${esc(p.by_name)}<div class="muted">${fmtTime(p.recorded_at)}</div></td>
        <td>${p.reversed_at ? `<span class="badge b-REJECTED">Reversed</span><div class="muted">${esc(p.reversed_by_name || '')}: ${esc(p.reverse_reason || '')}</div>` : p.confirm_state === 'WAITING' ? `<span class="badge b-PENDING">Waiting for the CFO</span>${o.can_confirm ? ` <button class="btn sm primary no-print" data-confirm="${p.id}">Confirm</button>` : ''}` : ''}${!p.reversed_at && o.can_reverse ? `<button class="btn sm danger no-print" data-rev="${p.id}">Reverse</button>` : o.can_request ? `<button class="btn sm no-print" data-askrev="${p.id}">Ask to reverse</button>` : ''}</td></tr>`).join('')}
      </tbody></table></div>` : '<div class="empty">No payment recorded yet.</div>'}</div>
    ${allocCard(o.allocation, o.can_edit, o.cancelled)}
    ${filesCard(o.files, o.can_edit, ['INVOICE', 'PAYMENT_PROOF', 'OTHER'])}
    ${o.requests.some((q) => q.status !== 'PENDING') ? `<div class="card"><div class="card-h"><h2>Earlier requests</h2></div><div class="tbl-wrap"><table class="t"><thead><tr><th>Asked</th><th>Request</th><th>Reason</th><th>Result</th></tr></thead><tbody>
      ${o.requests.filter((q) => q.status !== 'PENDING').map((q) => `<tr><td>${esc(q.requested_by_name)}<div class="muted">${fmtTime(q.requested_at)}</div></td><td>${CR_TYPE[q.type]}<div>${crDetail(q)}</div></td><td>${esc(q.reason)}</td>
        <td>${crBadge(q.status)}<div class="muted">${esc(q.decided_by_name || '')}${q.decision_note ? `: ${esc(q.decision_note)}` : ''}</div></td></tr>`).join('')}</tbody></table></div></div>` : ''}</div>`;
  addHistory(main, 'payment_occurrence', o.id);
  const on = (sel, fn) => { const b = $(sel, main); if (b) b.onclick = () => fn(b); };
  const done = (msg) => { toast(msg); router(); };
  const send = async (method, path, body, msg) => { try { await api(method, path, body); done(msg); } catch (err) { toast(err.message, true); } };
  const ask = (body, msg = 'Sent to the CFO') => send('POST', '/api/change-requests', body, msg);
  on('#pay', async () => {
    if (o.estimated) return toast('Record the invoice first — the expected amount of a variable payment is only an estimate', true);
    let saved = null;
    const val = await formModal({ title: 'Record a payment', ok: 'Record payment', note: `<div class="muted" style="margin-bottom:10px"><span>Still to pay</span>: <b data-noi18n>SAR ${sar(o.outstanding_h)}</b>. <span>A smaller amount is saved as a part payment.</span></div>`,
      fields: [{ name: 'amount', label: 'Amount paid (SAR)', value: sarIn(o.outstanding_h), required: true, attrs: 'inputmode="decimal"' }, { name: 'paid_date', label: 'Paid on', type: 'date', value: o.today, required: true },
        { name: 'method', label: 'Payment method', options: Object.entries(RC_METHOD), value: o.payment_method }, { name: 'reference', label: 'Bank / transfer reference' }, { name: 'note', label: 'Note', full: true }],
      save: async (v) => { saved = await sendDupAware('POST', `/api/due-payments/${o.id}/payments`, v); return saved ? undefined : false; } });
    if (val) done(saved?.waiting ? 'Payment recorded. It waits for the CFO to confirm it.' : 'Payment recorded');
  });
  on('#inv', async () => {
    const val = await formModal({ title: o.has_invoice ? 'Change the invoice' : 'Record the invoice', fields: [
      { name: 'amount', label: 'Invoice amount (SAR)', value: sarIn(o.actual_amount_h ?? (o.payment_type === 'FIXED' ? o.expected_amount_h : null)), required: true, attrs: 'inputmode="decimal"' },
      { name: 'invoice_no', label: 'Invoice number', value: o.invoice_no || '', attrs: 'maxlength="60"' }, { name: 'invoice_date', label: 'Invoice date', type: 'date', value: o.invoice_date || '', attrs: `max="${o.today}"` },
      { name: 'vat_amount', label: 'VAT inside the amount (SAR), only with a tax invoice', value: sarIn(o.invoice_vat_h), attrs: `inputmode="decimal"${o.vat_inside_h ? ` placeholder="${sarIn(o.vat_inside_h)}"` : ''}` },
      { name: 'seller_vat_no', label: 'Seller’s VAT number', value: o.seller_vat_no || '', attrs: 'inputmode="numeric" maxlength="15"' },
      { name: 'invoice_notes', label: 'Notes', value: o.invoice_notes || '', full: true }],
      save: async (v) => ((await sendDupAware('PUT', `/api/due-payments/${o.id}/invoice`, v)) ? undefined : false) });
    if (val) done('Invoice saved');
  });
  on('#invx', async () => { const reason = await modal({ title: 'Remove the invoice?', body: 'The period goes back to its expected amount.', ok: 'Remove', okClass: 'danger', input: 'Reason' }); if (reason) send('POST', `/api/due-payments/${o.id}/invoice/void`, { reason }, 'Invoice removed'); });
  on('#chg', async () => {
    // Before the invoice: the expected amount and the date can change. After it: the amount is the invoice's, only the date can change.
    const note = o.has_invoice
      ? '<div class="muted" style="margin-bottom:10px">The amount now comes from the invoice. To change it, use <b>Change the invoice</b>. To correct what is owed, use <b>Adjust the amount</b>.</div>'
      : '<div class="muted" style="margin-bottom:10px">This changes what is expected for this period before its invoice arrives. Once the invoice is recorded, the invoice amount is used.</div>';
    const val = await formModal({ title: o.has_invoice ? 'Change the due date' : 'Change the expected amount or due date', note, fields: [
      ...(o.has_invoice ? [] : [{ name: 'expected_amount', label: o.payment_type === 'VARIABLE' ? 'Estimated amount (SAR)' : 'Amount (SAR)', value: sarIn(o.expected_amount_h), required: true, attrs: 'inputmode="decimal"' }]),
      { name: 'due_date', label: 'Due date', type: 'date', value: o.due_date, required: true }, { name: 'notes', label: 'Notes', value: o.notes || '', full: true }],
      save: (v) => api('PUT', `/api/due-payments/${o.id}`, v) });
    if (val) done('Saved');
  });
  on('#adj', async () => {
    const val = await formModal({ title: o.can_decide ? 'Adjust the amount' : 'Ask to adjust the amount', ok: o.can_decide ? 'Adjust' : 'Send to the CFO', fields: adjustFields(),
      note: `<div class="muted" style="margin-bottom:10px"><span>Amount to pay now</span>: <b data-noi18n>SAR ${sar(o.payable_h)}</b>. ${o.can_decide ? '' : '<span>Nothing changes until the CFO approves.</span>'}</div>`,
      save: (v) => (o.can_decide ? api('POST', `/api/due-payments/${o.id}/adjustments`, v) : api('POST', '/api/change-requests', { type: 'ADJUSTMENT', occurrence_id: o.id, ...v })) });
    if (val) done(o.can_decide ? 'Amount adjusted' : 'Sent to the CFO');
  });
  on('#cx', async () => {
    const reason = await modal({ title: o.can_decide ? 'Cancel this due payment?' : 'Ask to cancel this due payment?', body: o.can_decide ? 'It stays on record as cancelled and is no longer counted as owed.' : 'The CFO decides. Nothing changes until then.', ok: o.can_decide ? 'Cancel it' : 'Send to the CFO', okClass: 'danger', cancel: 'Back', input: 'Reason' });
    if (!reason) return;
    if (o.can_decide) send('POST', `/api/due-payments/${o.id}/cancel`, { reason }, 'Cancelled'); else ask({ type: 'CANCEL', occurrence_id: o.id, reason });
  });
  on('#rs', (b) => busy(b, async () => { await api('POST', `/api/due-payments/${o.id}/cancel`, { restore: true }); done('Restored'); })); // switched off while sending: a double-click sends once
  $$('[data-rev]', main).forEach((b) => { b.onclick = async () => { const reason = await modal({ title: 'Reverse this payment?', body: 'The payment stays on record, marked as reversed, and the amount becomes owed again.', ok: 'Reverse', okClass: 'danger', input: 'Reason' }); if (reason) send('POST', `/api/due-payment-entries/${b.dataset.rev}/reverse`, { reason }, 'Payment reversed'); }; });
  $$('[data-confirm]', main).forEach((b) => { b.onclick = async () => { if (await modal({ title: 'Confirm this payment?', body: 'It enters the books with the date it was paid.', ok: 'Confirm' })) send('POST', `/api/due-payment-entries/${b.dataset.confirm}/confirm`, {}, 'Payment confirmed'); }; });
  $$('[data-askrev]', main).forEach((b) => { b.onclick = async () => { const reason = await modal({ title: 'Ask to reverse this payment?', body: 'The CFO decides. Nothing changes until then.', ok: 'Send to the CFO', input: 'Reason' }); if (reason) ask({ type: 'PAYMENT_REVERSAL', payment_id: Number(b.dataset.askrev), reason }); }; });
  wireFiles(main, { occurrence_id: o.id });
  const ale = $('#aledit', main), al = o.allocation;
  if (ale) ale.onclick = () => openAllocEditor(main, { rows: al.rows, mode: al.mode || 'PERCENT', total_h: o.payable_h, allowAmount: !o.estimated, askTemplate: true, previous: al.previous,
    save: async (body) => { const r = await api('PUT', `/api/due-payments/${o.id}/allocation`, body); toast(r.template_request_id ? 'Split saved. Using it for the coming periods was sent to the CFO.' : 'Split saved'); router(); } });
  const alr = $('#alreset', main);
  if (alr) alr.onclick = async () => { if (!await modal({ title: 'Follow the recurring payment again?', body: 'The split set for this period is removed. The period goes back to the cost centers of the recurring payment.', ok: 'Remove the split', okClass: 'danger' })) return; try { await api('POST', `/api/due-payments/${o.id}/allocation/reset`, {}); toast('Split removed'); router(); } catch (err) { toast(err.message, true); } };
  wireRequests(main);
}

// ───────────────────────── change requests ─────────────────────────
async function ChangeRequests(main, _p, query) {
  const status = query.status || 'PENDING';
  const r = await GET('/api/change-requests?' + qs({ status }));
  main.innerHTML = head('Change Requests', 'New recurring payments, and changes to recurring and due payments, that accounts asked for — the CFO decides', '') + `<div class="stack">
    ${filterForm('qf', `<label class="f">Show<select class="input" name="status">${opt('PENDING', 'Waiting for CFO', status)}${opt('APPROVED', 'Approved', status)}${opt('REJECTED', 'Rejected', status)}${opt('WITHDRAWN', 'Withdrawn', status)}${opt('ALL', 'All', status)}</select></label>`)}
    <div class="card">${r.rows.length ? `<div class="tbl-wrap"><table class="t"><thead><tr><th>Asked</th><th>Request</th><th>Recurring payment</th><th>Reason</th><th>Status</th><th></th></tr></thead><tbody>
      ${r.rows.map((q) => `<tr><td>${esc(q.requested_by_name)}<div class="muted">${fmtTime(q.requested_at)}</div></td><td><b>${CR_TYPE[q.type]}</b><div>${crDetail(q)}</div></td>
        <td>${q.occurrence_id ? `<a href="#/due-payments/${q.occurrence_id}"><b>${esc(q.payment_name)}</b></a><div class="muted"><span class="code">${esc(q.occ_code)}</span> · ${fmtDate(q.due_date)}</div>`
          : `<a href="#/recurring/${q.rp_id}"><b>${esc(q.payment_name)}</b></a><div class="muted"><span class="code">${esc(q.rp_code)}</span> · <span>The whole recurring payment</span></div>`}</td><td>${esc(q.reason)}</td>
        <td>${crBadge(q.status)}${q.decided_by_name ? `<div class="muted">${esc(q.decided_by_name)}${q.decision_note ? `: ${esc(q.decision_note)}` : ''}</div>` : ''}</td><td>${crButtons(q, r.can_decide, r.me)}</td></tr>`).join('')}
      </tbody></table></div>` : `<div class="empty">${status === 'PENDING' ? 'Nothing is waiting.' : 'Nothing to show.'}</div>`}</div></div>`;
  onFilter(main, 'qf', '#/change-requests');
  wireRequests(main);
}

// ───────────────────────── cost centers ─────────────────────────
async function CostCenters(main, _p, query) {
  const r = await GET('/api/cost-centers?' + qs({ search: query.search || '', status: query.status || '' }));
  const s = r.summary;
  main.innerHTML = head('Cost Centers', 'The branches, departments and operations that expenses are charged to', `${r.can_edit ? '<a class="btn primary" href="#/cost-centers/import">Import from Excel</a>' : ''}<a class="btn" href="#/cost-centers/imports">Import history</a>${exportBtns()}`) + `<div class="stack">
    ${s.setup_pending ? `<div class="note warn"><b>Cost center setup is pending.</b> <span>No file has been imported yet. Cost centers are never typed in by hand or invented — they come from your own Excel or CSV file.</span>${r.can_edit ? ' <a href="#/cost-centers/import">Import from Excel</a>' : ' <span>The administrator imports the file.</span>'}</div>` : `
    <div class="muted"><span>Active</span>: <span data-noi18n>${s.active} / ${s.total}</span>${s.last_import ? ` · <span>last import</span> <span data-noi18n>${esc(s.last_import.file_name)}</span> · ${fmtTime(s.last_import.imported_at)} · ${esc(s.last_import.by_name)}` : ''}</div>
    ${filterForm('cf', `<label class="f">Search<input class="input" name="search" value="${esc(query.search || '')}" placeholder="Code, name, department or branch"></label>
      <label class="f">Status<select class="input" name="status">${opt('', 'All', query.status)}${opt('active', 'Active', query.status)}${opt('inactive', 'Switched off', query.status)}</select></label>`)}
    <div class="card">${r.cost_centers.length ? `<div class="tbl-wrap"><table class="t"><thead><tr><th>Code</th><th>Name</th><th>Department</th><th>Branch</th><th>Description</th><th>Status</th><th class="num">Used by</th>${r.can_edit ? '<th></th>' : ''}</tr></thead><tbody>
      ${r.cost_centers.map((c) => `<tr><td><b class="code" data-noi18n>${esc(c.code)}</b></td><td>${esc(c.name)}</td><td>${esc(c.department || '')}</td><td>${esc(c.branch || '')}</td><td class="muted">${esc(c.description || '')}</td>
        <td>${c.active ? '<span class="badge b-RECEIVED">Active</span>' : '<span class="badge b-DRAFT">Switched off</span>'}</td><td class="num">${c.used || '—'}</td>${r.can_edit ? `<td><button class="btn sm no-print" data-edit="${c.id}">Edit</button></td>` : ''}</tr>`).join('')}
      </tbody></table></div>` : '<div class="empty">Nothing matches.</div>'}</div>`}</div>`;
  if ($('#cf', main)) onFilter(main, 'cf', '#/cost-centers');
  main.addEventListener('click', async (e) => {
    const c = r.cost_centers.find((x) => String(x.id) === e.target.dataset?.edit);
    if (!c) return;
    const val = await formModal({ title: `Cost center ${c.code}`, note: '<div class="muted" style="margin-bottom:10px">The code comes from the imported file and cannot be changed.</div>', fields: [{ name: 'name', label: 'Name', value: c.name, required: true }, { name: 'department', label: 'Department', value: c.department || '' }, { name: 'branch', label: 'Branch', value: c.branch || '' },
      { name: 'active', label: 'Status', options: [['1', 'Active'], ['0', 'Switched off']], value: String(c.active) }, { name: 'description', label: 'Description', value: c.description || '', full: true }], save: (val) => { return api('PUT', '/api/cost-centers/' + c.id, { ...val, active: val.active === '1' }); } });
    if (!val) return;
    toast('Saved'); router();
  });
  wireExport(main, 'cost-centers', () => [{ name: 'Cost Centers', header: ['CC Code', 'CC Name', 'Department', 'Branch', 'Description', 'Status'], rows: r.cost_centers.map((c) => [c.code, c.name, c.department || '', c.branch || '', c.description || '', c.active ? 'Active' : 'Inactive']) }]);
}

const CC_IMPORT_FIELDS = { code: ['cc code', 'code', 'cost center code', 'cost centre code', 'cost center', 'cc', 'cc no', 'cc number', 'الرمز', 'رمز مركز التكلفة', 'كود', 'رقم مركز التكلفة'],
  name: ['cc name', 'name', 'cost center name', 'cost centre name', 'title', 'الاسم', 'اسم مركز التكلفة', 'مركز التكلفة'], department: ['department', 'dept', 'division', 'القسم', 'الإدارة'],
  branch: ['branch', 'location', 'site', 'الفرع', 'الموقع'], description: ['description', 'notes', 'remarks', 'details', 'الوصف', 'ملاحظات'], status: ['status', 'active', 'state', 'الحالة'] };
const CC_FIELD_LABEL = { code: 'CC Code', name: 'CC Name', department: 'Department', branch: 'Branch', description: 'Description', status: 'Status' };
const CC_OUTCOME = { CREATED: ['New', 'b-RECEIVED'], UPDATED: ['Will be updated', 'b-SUBMITTED'], UNCHANGED: ['No change', 'b-DRAFT'], SKIPPED: ['Skipped', 'b-DRAFT'], REJECTED: ['Has a problem', 'b-REJECTED'] };
const colName = (i) => { let s = ''; for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s; return s; };

async function CostCenterImport(main) {
  if (!isAdm()) { location.hash = '#/cost-centers'; return; }
  const st = { file: null, sheets: null, sheet: 0, header: 0, map: {}, rows: null, result: null };
  const template = () => XLSX.download('cost-centers-import-template', [{ name: 'Cost Centers', header: ['CC Code', 'CC Name', 'Department', 'Branch', 'Description', 'Status'], rows: [] }]);
  const draw = () => {
    const sh = st.sheets?.[st.sheet];
    const colOpts = (cur) => `<option value="">Not in the file</option>${sh.rows[st.header].map((h, i) => `<option value="${i}" ${String(cur) === String(i) ? 'selected' : ''} data-noi18n>${esc(colName(i))}${h ? ' · ' + esc(String(h).slice(0, 40)) : ''}</option>`).join('')}`;
    const res = st.result;
    main.innerHTML = head('Import Cost Centers', 'From your own Excel (.xlsx) or CSV file. Nothing is saved until you confirm.', '<a class="btn" href="#/cost-centers">Back to cost centers</a><button class="btn" id="tpl">Download the template</button>') + `<div class="stack">
      <div class="card card-b stack"><h3 style="margin:0"><span data-noi18n>1 · </span><span>Choose the file</span></h3>
        <input type="file" id="ccfile" accept=".xlsx,.csv,.txt,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet">
        ${st.file ? `<div class="muted"><span data-noi18n>${esc(st.file)}</span></div>` : '<div class="muted">Codes are kept exactly as they are in the file, including zeros at the start. A cost center that is already here is updated, never duplicated; one that is missing from the file is left as it is.</div>'}</div>
      ${sh ? `<div class="card card-b stack"><h3 style="margin:0"><span data-noi18n>2 · </span><span>Tell us which column is which</span></h3>
        <div class="form-grid">
          ${st.sheets.length > 1 ? `<label class="f">Sheet<select class="input" id="ccsheet">${st.sheets.map((s, i) => `<option value="${i}" ${i === st.sheet ? 'selected' : ''} data-noi18n>${esc(s.name)}${s.hidden ? ' (hidden)' : ''} · ${s.rows.length}</option>`).join('')}</select></label>` : ''}
          <label class="f">The headings are in row<select class="input" id="cchead">${sh.rows.slice(0, 20).map((_, i) => `<option value="${i}" ${i === st.header ? 'selected' : ''}>${i + 1}</option>`).join('')}</select></label>
          ${Object.keys(CC_FIELD_LABEL).map((k) => `<label class="f"><span><span>${CC_FIELD_LABEL[k]}</span>${k === 'code' || k === 'name' ? ' <span data-noi18n>*</span>' : ''}</span><select class="input ccmap" data-k="${k}">${colOpts(st.map[k])}</select></label>`).join('')}</div>
        ${sh.truncated ? '<div class="note warn">The sheet is very long; only the first 10,000 rows were read.</div>' : ''}
        <div class="tbl-wrap" style="max-height:260px;overflow:auto"><table class="t" data-noi18n><thead><tr><th>#</th>${(sh.rows[0] || []).map((_, i) => `<th>${colName(i)}</th>`).join('')}</tr></thead><tbody>
          ${sh.rows.slice(0, 12).map((row, i) => `<tr class="${i === st.header ? 'warnrow' : ''}"><td class="muted">${i + 1}</td>${row.map((c) => `<td>${esc(String(c).slice(0, 60))}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
        <div class="row"><div class="grow muted">${sh.rows.length ? `<span data-noi18n>${Math.max(0, sh.rows.length - st.header - 1)}</span> row(s) under the headings` : 'This sheet is empty.'}</div><button class="btn primary" id="cccheck">Check the file</button></div></div>` : ''}
      ${res ? `<div class="card card-b stack" id="ccres"><h3 style="margin:0"><span data-noi18n>3 · </span><span>Check, then import</span></h3>
        <div class="tiles">${[['created', 'New'], ['updated', 'Will be updated'], ['unchanged', 'No change'], ['skipped', 'Skipped'], ['rejected', 'Have a problem']].map(([k, l]) => `<div class="card tile ${k === 'rejected' && res.summary[k] ? 'hot' : ''}"><div class="v">${res.summary[k]}</div><div class="l">${l}</div></div>`).join('')}</div>
        ${res.summary.rejected ? '<div class="note warn"><b>Some rows have a problem.</b> <span>Correct them here and check again, tick “Skip” to leave them out, or fix the file and upload it again. Rows with a problem are never imported.</span></div>' : ''}
        ${res.not_in_file ? `<div class="muted"><span data-noi18n>${res.not_in_file}</span> cost center(s) already here are not in this file. They stay exactly as they are.</div>` : ''}
        <div class="tbl-wrap" style="max-height:480px;overflow:auto"><table class="t"><thead><tr><th>Row</th><th>Code</th><th>Name</th><th>Department</th><th>Branch</th><th>Result</th><th>Details</th><th>Skip</th></tr></thead><tbody>
          ${res.rows.map((r, i) => { const bad = r.outcome === 'REJECTED' || (r.outcome === 'SKIPPED' && r.errors.length);
            return `<tr class="${r.outcome === 'REJECTED' ? 'row-bad' : ''}"><td class="muted">${r.row_number}</td>
            <td data-noi18n>${bad ? `<input class="input ccfix" data-i="${i}" data-k="code" value="${esc(r.code)}" style="min-width:110px">` : `<b class="code">${esc(r.code)}</b>`}</td>
            <td data-noi18n>${bad ? `<input class="input ccfix" data-i="${i}" data-k="name" value="${esc(r.name)}" style="min-width:160px">` : esc(r.name)}</td><td data-noi18n>${esc(r.department ?? '')}</td><td data-noi18n>${esc(r.branch ?? '')}</td>
            <td><span class="badge ${CC_OUTCOME[r.outcome][1]}">${CC_OUTCOME[r.outcome][0]}</span></td>
            <td>${r.errors.map((x) => `<div class="neg">${esc(x)}</div>`).join('')}${r.changes.map((c) => `<div class="muted" data-noi18n>${esc(c.field)}: ${esc(c.field === 'active' ? (c.from ? 'Active' : 'Inactive') : c.from ?? '—')} → ${esc(c.field === 'active' ? (c.to ? 'Active' : 'Inactive') : c.to ?? '—')}</div>`).join('')}</td>
            <td><input type="checkbox" class="ccskip" data-i="${i}" ${r.skip ? 'checked' : ''} aria-label="Skip"></td></tr>`; }).join('')}</tbody></table></div>
        <div class="row"><div class="grow"></div><button class="btn" id="ccagain">Check again</button><button class="btn primary" id="ccgo" ${res.summary.created + res.summary.updated + res.summary.unchanged ? '' : 'disabled'}><span>Import</span> <span data-noi18n>${res.summary.created + res.summary.updated}</span> <span>cost center(s)</span></button></div></div>` : ''}</div>`;
    $('#tpl', main).onclick = template;
    $('#ccfile', main).onchange = async (e) => {
      const file = e.target.files[0]; if (!file) return;
      try { st.sheets = await SheetReader.read(file); } catch (err) { st.sheets = null; st.file = null; st.result = null; draw(); return toast(err.message, true); }
      st.file = file.name; st.sheet = Math.max(0, st.sheets.findIndex((s) => !s.hidden && s.rows.length)); st.result = null; pickSheet(); draw();
    };
    const sel = (id, fn) => { const e = $(id, main); if (e) e.onchange = () => { fn(e.value); st.result = null; draw(); }; };
    sel('#ccsheet', (v) => { st.sheet = Number(v); pickSheet(); });
    sel('#cchead', (v) => { st.header = Number(v); st.map = SheetReader.detect([st.sheets[st.sheet].rows[st.header]], CC_IMPORT_FIELDS).mapping; });
    $$('.ccmap', main).forEach((e) => { e.onchange = () => { st.map[e.dataset.k] = e.value; }; });
    const check = (btn, confirm) => busy(btn, async () => {
      const r = await api('POST', '/api/cost-centers/import', { file_name: st.file, sheet_name: st.sheets[st.sheet].name, rows: st.rows.map(({ row_number, code, name, department, branch, description, status, skip }) => ({ row_number, code, name, department, branch, description, status, skip })), confirm });
      if (r.saved) { toast('Cost centers imported'); location.hash = `#/cost-centers/imports/${r.import_id}`; return; }
      st.result = r; r.rows.forEach((x, i) => { st.rows[i].skip = x.skip; }); draw(); $('#ccres', main)?.scrollIntoView({ behavior: 'smooth' });
    });
    const ck = $('#cccheck', main);
    if (ck) ck.onclick = () => {
      if (st.map.code === '' || st.map.code == null || st.map.name === '' || st.map.name == null) return toast('Choose the columns for the code and the name', true);
      const cols = Object.values(st.map).filter((v) => v !== '' && v != null).map(String);
      if (new Set(cols).size !== cols.length) return toast('Each column can be used only once', true);
      const sh2 = st.sheets[st.sheet];
      st.rows = [];
      sh2.rows.forEach((row, i) => { if (i <= st.header || row.every((c) => !c)) return; const o = { row_number: i + 1, skip: false };
        for (const k of Object.keys(CC_FIELD_LABEL)) if (st.map[k] !== '' && st.map[k] != null) o[k] = row[Number(st.map[k])] ?? ''; st.rows.push(o); });
      if (!st.rows.length) return toast('The file has no rows to import', true);
      if (st.rows.length > 3000) return toast('The file has too many rows (at most 3000)', true);
      check(ck, false);
    };
    $$('.ccfix', main).forEach((e) => { e.oninput = () => { st.rows[Number(e.dataset.i)][e.dataset.k] = e.value; }; });
    $$('.ccskip', main).forEach((e) => { e.onchange = () => { st.rows[Number(e.dataset.i)].skip = e.checked; }; });
    const again = $('#ccagain', main); if (again) again.onclick = () => check(again, false);
    const go = $('#ccgo', main);
    if (go) go.onclick = async () => {
      const s = res.summary;
      if (!await modal({ title: 'Import these cost centers?', body: `<div>${[['New', s.created], ['Will be updated', s.updated], ['No change', s.unchanged], ['Left out', s.skipped + s.rejected]].map(([l, n]) => `<span>${l}</span>: <b data-noi18n>${n}</b>`).join(' · ')}</div><div class="muted" style="margin-top:8px">Nothing is deleted. The import is kept in the import history.</div>`, ok: 'Import' })) return;
      check(go, true);
    };
  };
  const pickSheet = () => { const d = SheetReader.detect(st.sheets[st.sheet].rows, CC_IMPORT_FIELDS); st.header = d.header_row; st.map = d.mapping; };
  draw();
}

async function CostCenterImports(main, { id }) {
  if (id) {
    const i = await GET('/api/cost-centers/imports/' + id);
    main.innerHTML = head('Cost center import', `<span data-noi18n>${esc(i.file_name)}</span> · ${fmtTime(i.imported_at)} · ${esc(i.by_name)}`, '<a class="btn" href="#/cost-centers/imports">Import history</a><a class="btn" href="#/cost-centers">Cost centers</a>' + exportBtns()) + `<div class="stack">
      <div class="tiles">${[['created_count', 'New'], ['updated_count', 'Updated'], ['unchanged_count', 'No change'], ['skipped_count', 'Skipped'], ['rejected_count', 'Rejected']].map(([k, l]) => `<div class="card tile"><div class="v">${i[k]}</div><div class="l">${l}</div></div>`).join('')}</div>
      <div class="card"><div class="tbl-wrap"><table class="t"><thead><tr><th>Row</th><th>Code</th><th>Name</th><th>Result</th><th>Details</th></tr></thead><tbody>
        ${i.rows.map((r) => `<tr><td class="muted">${r.row_number}</td><td data-noi18n><b class="code">${esc(r.code || '')}</b></td><td data-noi18n>${esc(r.name || '')}</td><td><span class="badge ${CC_OUTCOME[r.outcome][1]}">${{ CREATED: 'New', UPDATED: 'Updated', UNCHANGED: 'No change', SKIPPED: 'Skipped', REJECTED: 'Rejected' }[r.outcome]}</span></td><td class="muted">${(r.message || '').split('; ').map((m) => `<div>${esc(m)}</div>`).join('')}</td></tr>`).join('')}</tbody></table></div></div></div>`;
    wireExport(main, `cost-center-import-${i.id}`, () => [{ name: 'Import', header: ['Row', 'Code', 'Name', 'Result', 'Details'], rows: i.rows.map((r) => [r.row_number, r.code || '', r.name || '', r.outcome, r.message || '']) }]);
    return;
  }
  const list = await GET('/api/cost-centers/imports');
  main.innerHTML = head('Import history', 'Every cost center file that was imported', '<a class="btn" href="#/cost-centers">Back to cost centers</a>') + `<div class="card">${list.length ? `<div class="tbl-wrap"><table class="t"><thead><tr><th>When</th><th>File</th><th>By</th><th class="num">Rows</th><th class="num">New</th><th class="num">Updated</th><th class="num">No change</th><th class="num">Skipped</th><th class="num">Rejected</th></tr></thead><tbody>
    ${list.map((i) => `<tr class="click" data-href="#/cost-centers/imports/${i.id}"><td>${fmtTime(i.imported_at)}</td><td data-noi18n>${esc(i.file_name)}${i.sheet_name ? ` · ${esc(i.sheet_name)}` : ''}</td><td>${esc(i.by_name)}</td><td class="num">${i.total_rows}</td><td class="num">${i.created_count}</td><td class="num">${i.updated_count}</td><td class="num">${i.unchanged_count}</td><td class="num">${i.skipped_count}</td><td class="num">${i.rejected_count}</td></tr>`).join('')}</tbody></table></div>` : '<div class="empty">No file has been imported yet.</div>'}</div>`;
  clickRows(main);
}

// ───────────────────────── expense categories ─────────────────────────
async function ExpenseCategories(main) {
  const r = await GET('/api/expense-categories');
  const row = (c, sub) => `<tr class="${c.active ? '' : 'muted'}"><td style="${sub ? 'padding-inline-start:34px' : ''}" data-noi18n>${sub ? esc(c.name_en) : `<b>${esc(c.name_en)}</b>`}</td><td class="ar" data-noi18n>${esc(c.name_ar || '')}</td>
    <td>${c.active ? '<span class="badge b-RECEIVED">Active</span>' : '<span class="badge b-DRAFT">Switched off</span>'}</td><td class="num">${c.used || '—'}</td>
    ${r.can_edit ? `<td class="no-print">${sub ? '' : `<button class="btn sm" data-sub="${c.id}">Add subcategory</button> `}<button class="btn sm" data-edit="${c.id}">Edit</button></td>` : ''}</tr>`;
  main.innerHTML = head('Expense Categories', 'How recurring payments are grouped in lists and reports', r.can_edit ? '<a class="btn" href="#/expense-categories/import">Upload Excel</a><button class="btn primary" id="cadd">Add category</button>' : '') + `<div class="stack">
    <div class="card"><div class="tbl-wrap"><table class="t"><thead><tr><th>Category</th><th>Arabic name</th><th>Status</th><th class="num">Used by</th>${r.can_edit ? '<th></th>' : ''}</tr></thead><tbody>
      ${r.categories.map((c) => row(c, false) + c.subs.map((s) => row(s, true)).join('')).join('')}</tbody></table></div></div>
    <div class="muted">${r.can_edit ? 'A category that is in use is switched off, not deleted, so past payments keep their category.' : 'Categories are managed by the administrator.'}</div></div>`;
  if (!r.can_edit) return;
  const all = r.categories.flatMap((c) => [c, ...c.subs]);
  const edit = async (c, parent) => {
    const val = await formModal({ title: c ? 'Edit category' : parent ? `Add subcategory to ${parent.name_en}` : 'Add category', fields: [{ name: 'name_en', label: 'English name', value: c?.name_en || '', required: true, attrs: 'maxlength="80"' }, { name: 'name_ar', label: 'Arabic name', value: c?.name_ar || '', attrs: 'maxlength="80" dir="rtl"' },
      ...(c ? [{ name: 'active', label: 'Status', options: [['1', 'Active'], ['0', 'Switched off']], value: String(c.active) }] : [])], save: (val) => { return api(c ? 'PUT' : 'POST', '/api/expense-categories' + (c ? '/' + c.id : ''), { ...val, active: val.active === undefined ? undefined : val.active === '1', parent_id: parent?.id }); } });
    if (!val) return;
    toast('Saved'); router();
  };
  $('#cadd', main).onclick = () => edit(null, null);
  main.addEventListener('click', (e) => { const d = e.target.dataset; if (d?.edit) edit(all.find((c) => String(c.id) === d.edit)); else if (d?.sub) edit(null, r.categories.find((c) => String(c.id) === d.sub)); });
}
