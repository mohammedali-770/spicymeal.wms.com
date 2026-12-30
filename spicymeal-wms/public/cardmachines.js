'use strict';
/* SpicyMeal ERP — the branches' card machines: the bank's settlement report against what the cashiers entered at closing.
   A tab of Till Sales (lazywait.js), also open to the accountants. Three views: the comparison, bringing in the bank's file,
   and the list of which machine is at which branch. Helpers (amt, accLabel…) are in ledger.js, the period form in lazywait.js. */

const CMX_STATE = { SAME: ['Same', 'b-DONE'], LESS: ['Bank has less', 'b-REJECTED'], MORE: ['Bank has more', 'b-REJECTED'], NO_BANK: ['Not in the bank’s file', 'b-REJECTED'], NO_CLOSING: ['No till closing here', ''], WAITING: ['A file is missing', ''] };
const CMX_FROM = { ANB: 'ANB', HALA: 'Hala' };
const cmxHala = (p) => (p === 'HALA' ? ' <span class="badge" data-noi18n>Hala</span>' : '');
const cmxAt = (s) => (s ? `<span dir="ltr" data-noi18n>${fmtDate(s.slice(0, 10))} ${s.slice(11, 16)}</span>` : '—');
const cmxDiff = (h) => (h == null ? '<span class="muted">—</span>' : h ? amt(h) : '<span class="muted">0.00</span>');
const cmxNav = (view, o = {}) => `<div class="row no-print" style="margin-top:12px"><div class="grow"></div>${[['', 'Compare'], ['bank', 'Bank statement'], ['import', 'Bring in a file'], ['machines', 'Machines and branches']]
  .map(([k, l]) => `<a class="btn ${view === k ? 'primary' : ''}" href="#/lazywait?${qs({ tab: 'cards', view: k, from: o.from || '', to: o.to || '', branch: o.branch || '' })}">${l}</a>`).join('')}</div>`;

async function CardMachines(main, q, top) {
  if (q.view === 'import') return cmxImport(main, q, top);
  if (q.view === 'machines') return cmxMachines(main, q, top);
  if (q.view === 'bank') return cmxBank(main, q, top);
  const o = await GET('/api/card-machines?' + qs({ from: q.from || '', to: q.to || '', branch: q.branch || '' }));
  if (o.empty) {
    main.innerHTML = top + `<div class="stack">${cmxNav('')}<div class="card"><div class="empty"><div>Nothing from the bank yet. Download the card machine report (ReconciliationDetails) from the bank, or Hala’s statement, and bring it in here.</div>
      <a class="btn primary" href="#/lazywait?${qs({ tab: 'cards', view: 'import' })}">Bring in a file</a></div></div></div>`;
    return;
  }
  const t = o.totals, only = q.show !== 'all';
  const rows = only ? o.rows.filter((r) => r.state !== 'SAME') : o.rows;
  const lost = o.unplaced.filter((u) => !u.unused), idle = o.unplaced.filter((u) => u.unused);
  const names = (l) => l.map((u) => `${u.terminal_no} (${sar(u.bank_h)})`).join(', ');
  const toList = `<a href="#/lazywait?${qs({ tab: 'cards', view: 'machines' })}">Machines and branches</a>`;
  const showLink = (v) => `#/lazywait?${qs({ tab: 'cards', from: o.from, to: o.to, branch: o.branch || '', show: v })}`;
  const badge = (s) => `<span class="badge ${CMX_STATE[s][1]}">${CMX_STATE[s][0]}</span>`;
  main.innerHTML = top + `<div class="stack">${cmxNav('', o)}${lwPeriod({ branch: o.branch }, o, 'cards')}
    <div class="muted"><span>The files here cover</span>: ${Object.entries(o.files).filter(([, l]) => l.length).map(([p, l]) => `<b data-noi18n>${CMX_FROM[p]}</b> <span data-noi18n>${l.map((r) => `${cmxAt(r.from)} – ${cmxAt(r.to)}`).join(' · ')}</span>`).join(' &nbsp; ')}</div>
    ${t.waiting ? `<div class="note"><span data-noi18n>${t.waiting}</span> <span>branch day(s) are waiting for the other provider’s file. The branch has machines of both ANB and Hala, so these days are not in the totals yet.</span></div>` : ''}
    ${o.missing_days.map((d) => `<div class="note warn"><b data-noi18n>${fmtDate(d.date)}</b>: <span>most branches have almost nothing from the bank on this day, so the settlements are probably missing from the file. Ask the bank for them, and check that the money arrived.</span> <span>Cashiers</span> <span data-noi18n>${sar(d.cashier_h)}</span> · <span>Bank</span> <span data-noi18n>${sar(d.bank_h)}</span></div>`).join('')}
    ${lost.length ? `<div class="note warn"><span>Machines not placed at a branch, so their money is in no branch below</span>: <span data-noi18n>${esc(names(lost))}</span> · ${toList}</div>` : ''}
    ${idle.length ? `<div class="note warn"><span>Machines marked as not in use took money</span>: <span data-noi18n>${esc(names(idle))}</span> · ${toList}</div>` : ''}
    <div class="tiles"><div class="card tile money-t"><div class="v">${sar(t.bank_h)}</div><div class="l">Bank (SAR)</div></div>
      <div class="card tile money-t"><div class="v">${sar(t.cashier_h)}</div><div class="l">Entered by the cashiers (SAR)</div></div>
      <div class="card tile money-t ${t.diff_h < -100 ? 'hot' : ''}"><div class="v">${sar(t.diff_h)}</div><div class="l">Difference (SAR)</div></div>
      <div class="card tile"><div class="v"><span dir="ltr" data-noi18n>${t.same} / ${t.days}</span></div><div class="l">Branch days that are the same</div></div></div>
    ${o.branches.length > 1 ? `<div class="card"><div class="card-h"><h2>By branch</h2><span class="muted">The biggest shortage first</span></div><div class="tbl-wrap"><table class="t"><thead><tr><th>Branch</th><th class="num">Bank</th><th class="num">Cashiers</th><th class="num">Difference</th><th class="num">Days the same</th></tr></thead><tbody>
      ${o.branches.map((b) => `<tr><td><a data-noi18n href="#/lazywait?${qs({ tab: 'cards', from: o.from, to: o.to, branch: b.lw_branch, show: 'all' })}">${esc(b.branch_name)}</a></td><td class="num">${amt(b.bank_h)}</td><td class="num">${amt(b.cashier_h)}</td><td class="num"><b>${cmxDiff(b.diff_h)}</b></td><td class="num"><span dir="ltr" data-noi18n>${b.same} / ${b.days}</span></td></tr>`).join('')}</tbody></table></div></div>` : ''}
    <div class="card"><div class="card-h"><h2>By day</h2><div class="seg no-print"><a class="${only ? 'on' : ''}" href="${showLink('')}">Only differences</a><a class="${only ? '' : 'on'}" href="${showLink('all')}">All days</a></div></div>
      ${rows.length ? `<div class="tbl-wrap"><table class="t"><thead><tr><th>Day</th><th>Branch</th><th class="num">Bank</th><th class="num">Cashiers</th><th class="num">Difference</th>${o.can.sales ? '<th class="num">Card on the orders</th>' : ''}<th>Result</th><th>Machines</th></tr></thead><tbody>
      ${rows.map((r) => `<tr><td class="nowrap" data-noi18n>${fmtDate(r.business_date)}</td><td data-noi18n>${esc(r.branch_name)}</td><td class="num">${amt(r.bank_h)}</td><td class="num">${r.closings ? amt(r.cashier_h) : '<span class="muted">—</span>'}</td><td class="num"><b>${cmxDiff(r.diff_h)}</b></td>
        ${o.can.sales ? `<td class="num">${amt(r.orders_h)}</td>` : ''}<td>${badge(r.state)}</td><td data-noi18n>${r.machines.map((m) => `<div class="muted">${esc(m.terminal_no)}: ${sar(m.bank_h)}${m.provider === 'HALA' ? ' · Hala' : ` · ${m.times.join(', ')}`}</div>`).join('')}</td></tr>`).join('')}</tbody></table></div>`
    : `<div class="empty">${o.rows.length ? 'No differences in this period.' : 'Nothing to compare in this period.'}</div>`}</div>
    ${o.disagreed.length ? `<div class="card"><div class="card-h"><h2>The machine and the bank do not agree</h2><span class="muted">The bank’s own report marks these settlements. The bank’s amount is the one used above.</span></div><div class="tbl-wrap"><table class="t"><thead><tr><th>Settled</th><th>Branch</th><th>Machine</th><th class="num">On the machine</th><th class="num">At the bank</th><th class="num">Difference</th></tr></thead><tbody>
      ${o.disagreed.map((d) => `<tr><td class="nowrap" data-noi18n>${cmxAt(d.settled_at)}</td><td data-noi18n>${esc(d.branch_name || '—')}</td><td data-noi18n>${esc(d.terminal_no)}</td><td class="num">${amt(d.machine_h)}</td><td class="num">${amt(d.bank_h)}</td><td class="num">${cmxDiff(d.bank_h - d.machine_h)}</td></tr>`).join('')}</tbody></table></div></div>` : ''}
    <div class="muted"><span>“Cashiers” is what they entered for Mada, Geidea and other card machine payments at closing; Locate and online cards are left out. A difference below zero means the bank has less. A day runs from 04:00 to 04:00.</span>
      <span>Hala gives each payment after its fee. The fee (0.92% on Mada) is added back here, so it can be compared with the cashiers.</span>
      <span>Nothing here is booked into the books.</span></div></div>`;
  $('#lw-f', main).onsubmit = (e) => { e.preventDefault(); const v = Object.fromEntries(new FormData(e.target)); location.hash = `#/lazywait?${qs({ tab: 'cards', ...v, show: q.show || '' })}`; };
}

// ───────────────────────── bringing in the bank's file ─────────────────────────
async function cmxImport(main, q, top) {
  const st = { rows: null, file: null, sum: null };
  const { imports } = await GET('/api/card-machines');
  const draw = () => {
    const s = st.sum;
    main.innerHTML = top + `<div class="stack">${cmxNav('import', q)}
      <div class="card card-b stack"><h3 style="margin:0"><span data-noi18n>1 · </span><span>Choose the file</span></h3>
        <div class="row nowrap"><label class="btn">${st.file ? 'Choose another file' : 'Choose a file'}<input type="file" id="cmxfile" hidden accept=".xlsx,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"></label>
          ${st.file ? `<b data-noi18n style="overflow-wrap:anywhere">${esc(st.file)}</b>` : '<span class="muted">No file chosen yet</span>'}</div>
        <div class="muted">The bank’s ReconciliationDetails report or Hala’s statement, as you download it (Excel). What is already here is not counted twice, so files may overlap.</div></div>
      ${s ? `<div class="card card-b stack" id="cmxres"><h3 style="margin:0"><span data-noi18n>2 · </span><span>Check, then bring in</span></h3>
        <div class="tiles">${(s.info ? [['payments', 'Payments']] : [['settlements', 'Settlements']]).concat([['machines', 'Machines'], ['added', 'New'], ['changed', 'Changed'], ['same', 'Already here, the same']]).map(([k, l]) => `<div class="card tile"><div class="v" data-noi18n>${(s.info?.[k] ?? s[k]).toLocaleString('en-US')}</div><div class="l">${l}</div></div>`).join('')}
          <div class="card tile money-t"><div class="v">${sar(s.bank_h)}</div><div class="l">${s.info ? 'Paid by the customers (SAR)' : 'Bank (SAR)'}</div></div></div>
        ${s.info ? `<div class="note"><b>Hala’s statement.</b> <span>New and changed count the days of each machine, not the payments.</span>
          <span>Received after the fee</span>: <span data-noi18n>${sar(s.info.received_h)}</span> · <span>Fee</span>: <span data-noi18n>${sar(s.info.fee_h)}</span>${s.info.left_out ? ` · <span>Transfers to the bank, left out</span>: <span data-noi18n>${sar(Math.abs(s.info.left_out_h))}</span>` : ''}
          ${s.info.other_cards ? `<div><span data-noi18n>${s.info.other_cards}</span> <span>payment(s) by other cards than Mada: their fee is not known, so they count as they arrived.</span></div>` : ''}</div>` : ''}
        <div class="muted"><span>From</span> <span data-noi18n>${cmxAt(s.first)}</span> <span>to</span> <span data-noi18n>${cmxAt(s.last)}</span></div>
        ${s.problems.length ? `<div class="note warn"><b>The file has problems and cannot be brought in:</b>${s.problems.slice(0, 20).map((p) => `<div>${esc(p)}</div>`).join('')}</div>` : ''}
        ${s.new_machines.length ? `<div class="note"><span>Machines seen for the first time</span>: <span data-noi18n>${esc(s.new_machines.join(', '))}</span>. <span>After bringing the file in, say which branch each one is at.</span></div>` : ''}
        <div class="row"><div class="grow"></div><button class="btn primary" id="cmxgo" ${s.problems.length ? 'disabled' : ''}>Bring in</button></div></div>` : ''}
      <div class="card"><div class="card-h"><h2>Brought in before</h2></div>${imports.length ? `<div class="tbl-wrap"><table class="t"><thead><tr><th>When</th><th>File</th><th>From and to</th><th class="num">Settlements</th><th class="num">New</th><th class="num">Changed</th><th>By</th></tr></thead><tbody>
        ${imports.map((i) => `<tr><td class="nowrap" data-noi18n>${fmtDate(String(i.imported_at).slice(0, 10))}</td><td data-noi18n>${esc(i.file_name || '')}${cmxHala(i.provider)}</td><td data-noi18n>${cmxAt(i.first_at)} – ${cmxAt(i.last_at)}</td><td class="num" data-noi18n>${i.settlement_count}</td><td class="num" data-noi18n>${i.added_count}</td><td class="num" data-noi18n>${i.changed_count}</td><td data-noi18n>${esc(i.by_name || '')}</td></tr>`).join('')}</tbody></table></div>` : '<div class="empty">Nothing brought in yet.</div>'}</div></div>`;
    $('#cmxfile', main).onchange = async (e) => {
      const file = e.target.files[0]; if (!file) return;
      st.rows = st.file = st.sum = null;
      try {
        const sheet = (await SheetReader.read(file)).find((x) => x.rows.length);
        if (!sheet) throw new Error('There is nothing to import in this file');
        if (sheet.truncated) throw new Error('The file has more than 5,000 rows. Download a shorter period.');
        st.sum = (await api('POST', '/api/card-machines/import', { rows: sheet.rows, file_name: file.name })).summary;
        st.rows = sheet.rows; st.file = file.name; state.dirty = true;
      } catch (err) { state.dirty = false; toast(err.message, true); }
      draw(); $('#cmxres', main)?.scrollIntoView({ behavior: 'smooth' });
    };
    const go = $('#cmxgo', main);
    if (go) go.onclick = () => busy(go, async () => {
      await api('POST', '/api/card-machines/import', { rows: st.rows, file_name: st.file, confirm: true });
      state.dirty = false; toast('Card machine file brought in');
      const list = await GET('/api/card-machines/list');
      location.hash = `#/lazywait?${qs({ tab: 'cards', view: list.machines.some((m) => !m.saved) ? 'machines' : '' })}`;
    });
  };
  draw();
}

// ───────────────────────── which machine is at which branch ─────────────────────────
async function cmxMachines(main, q, top) {
  const o = await GET('/api/card-machines/list');
  const added = [];
  const nameOf = (p) => { const b = o.branches.find((x) => x.lw_id === p); return b ? b.branch_name || b.name_en : ''; };
  const row = (m) => `<tr data-t="${esc(m.terminal_no)}"><td><b data-noi18n>${esc(m.terminal_no)}</b>${cmxHala(m.provider)}</td>
    <td><select class="input" data-k="place"><option value="">Not placed yet</option>${o.branches.map((b) => `<option data-noi18n value="${esc(b.lw_id)}" ${(m.place || m.suggested) === b.lw_id ? 'selected' : ''}>${esc(b.branch_name || b.name_en)}</option>`).join('')}<option value="UNUSED" ${(m.place || m.suggested) === 'UNUSED' ? 'selected' : ''}>Not in use</option></select>${m.suggested ? '<div class="muted">Suggested, not saved yet</div>' : ''}</td>
    <td><input class="input" type="date" data-k="since" value="${esc(m.since)}">${m.before.map((b) => `<div class="muted"><span>Before</span>: ${b.place === 'UNUSED' ? '<span>Not in use</span>' : `<span data-noi18n>${esc(nameOf(b.place))}</span>`}</div>`).join('')}</td>
    <td class="num">${amt(m.bank_h)}</td><td class="nowrap" data-noi18n>${m.provider === 'HALA' ? fmtDate(m.last_at.slice(0, 10)) : cmxAt(m.last_at)}</td></tr>`;
  const draw = () => {
    const list = [...added, ...o.machines], open = o.machines.filter((m) => !m.saved).length;
    main.innerHTML = top + `<div class="stack">${cmxNav('machines', q)}
      ${open ? `<div class="note warn"><span data-noi18n>${open}</span> <span>machine(s) are not saved at a branch yet. Check the suggested branches, then save.</span></div>` : ''}
      <form class="card" id="cmxm"><div class="card-h"><h2>Machines and branches</h2><button class="btn" type="button" id="cmxadd">Add a machine</button></div>
        <div class="card-b muted">When a machine moves to another branch, choose the new branch and the first day it is there: its earlier settlements stay with the old branch. Leave the day empty to correct a machine that was at the wrong branch all along.</div>
        ${list.length ? `<div class="tbl-wrap"><table class="t"><thead><tr><th>Machine</th><th>Branch</th><th>There since (empty: always)</th><th class="num">Bank so far (SAR)</th><th>Last settled</th></tr></thead><tbody>${list.map(row).join('')}</tbody></table></div>
        <div class="card-b row"><div class="grow"></div><button class="btn primary">Save machines</button></div>` : '<div class="empty">The machines appear here after the first file is brought in.</div>'}</form></div>`;
    $('#cmxadd', main).onclick = async () => {
      const t = await modal({ title: 'Add a machine', ok: 'Add', input: 'The machine’s number' });
      if (!t) return;
      if (!/^[A-Za-z0-9-]{3,30}$/.test(t.trim())) return toast('A machine number is letters and digits only', true);
      if (list.some((m) => m.terminal_no === t.trim())) return toast('This machine is already on the list', true);
      keep(); added.unshift({ terminal_no: t.trim(), place: '', since: '', before: [], bank_h: 0, last_at: null }); draw();
    };
    $('#cmxm', main).onsubmit = (e) => { e.preventDefault(); busy(e.submitter, async () => {
      const r = await api('PUT', '/api/card-machines/list', { rows: read() });
      state.dirty = false; toast(r.changed ? 'Machines saved' : 'Nothing changed'); router();
    }); };
    $('#cmxm', main).onchange = () => { state.dirty = true; };
  };
  const read = () => $$('tr[data-t]', main).map((tr) => ({ terminal_no: tr.dataset.t, place: $('[data-k=place]', tr).value, since: $('[data-k=since]', tr).value }));
  // what was chosen so far stays when the list is drawn again
  const keep = () => { for (const v of read()) { const m = [...added, ...o.machines].find((x) => x.terminal_no === v.terminal_no); m.place = v.place; m.since = v.since; m.suggested = null; } };
  draw();
}


// ───────────────────────── the statement: settlement, fee and VAT lines against the report ─────────────────────────
// The bank pays each machine once a day (the settlements of the business day before, 04:00 to 04:00) and takes the fee and its VAT as two lines of
// their own. Server: src/banklinks.js cardCheck. The bank's monthly fee invoice (PDF) is read here with pdf.js into rows of text and sent as such.
const CMB_PROBLEM = { NO_CREDIT: ['Fee taken, no settlement on the statement', 'b-REJECTED'], NO_FEE: ['No fee line', 'b-SUBMITTED'], NO_VAT: ['No VAT line', 'b-SUBMITTED'], FEE_DIFFERS: ['The fee differs from what the settlement line says', 'b-REJECTED'],
  HIGH_FEE: ['Fee above 1.2%', 'b-REJECTED'], DOUBLE: ['A repeated line was let in', 'b-REJECTED'], NOT_IN_REPORT: ['Not in the machine report', 'b-REJECTED'], NO_REPORT: ['No machine report for this day', ''], REPORT_DIFFERS: ['The report has another amount', 'b-REJECTED'] };
const CMB_DAY = { SAME: ['Same', 'b-DONE'], DIFFERS: ['Differs', 'b-REJECTED'], NOT_INVOICED: ['Taken by the bank, not on the invoice', 'b-REJECTED'], NOT_ON_STATEMENT: ['On the invoice, not taken from the account', 'b-REJECTED'] };
const cmbBadge = (map, k) => `<span class="badge ${map[k][1]}">${map[k][0]}</span>`;
async function cmxBank(main, q, top) {
  const month = q.month || '';
  const o = await GET('/api/card-machines/bank?' + qs(month ? { month, branch: q.branch || '' } : { from: q.from || '', to: q.to || '', branch: q.branch || '' }));
  const link = (v) => `#/lazywait?${qs({ tab: 'cards', view: 'bank', month, from: o.from || '', to: o.to || '', branch: o.branch || '', ...v })}`;
  if (o.empty) {
    main.innerHTML = top + `<div class="stack">${cmxNav('bank', q)}<div class="card"><div class="empty"><div>No card machine line is on a bank statement yet. Import the statement of the card machine account on the Bank Statement screen first.</div><a class="btn primary" href="#/bank/import">Import a statement</a></div></div></div>`;
    return;
  }
  const t = o.totals, only = q.show !== 'all', rows = only ? o.rows.filter((r) => !r.ok) : o.rows, inv = o.invoice, cmp = inv?.compare;
  const diff = (h) => (h ? `<b class="${h < 0 ? 'neg' : ''}">${amt(h)}</b>` : '<span class="muted">0.00</span>');
  main.innerHTML = top + `<div class="stack">${cmxNav('bank', o)}
    <form class="card card-b row no-print" id="cmb-f" style="flex-wrap:wrap;align-items:flex-end">
      <label class="f">Month<input class="input" type="month" name="month" value="${esc(month)}"></label><span class="muted">or</span>
      <label class="f">From<input class="input" type="date" name="from" value="${esc(month ? '' : o.from)}"></label><label class="f">To<input class="input" type="date" name="to" value="${esc(month ? '' : o.to)}"></label>
      <label class="f">Branch<select class="input" name="branch" data-noi18n><option value="">${esc(tr('All branches'))}</option>${o.branches.map((b) => opt(b.lw_id, b.branch_name || b.name_en, o.branch || '')).join('')}</select></label>
      <button class="btn primary">Show</button></form>
    <div class="muted"><span>Statement days</span> <span data-noi18n>${fmtDate(o.from)} – ${fmtDate(o.to)}</span>${o.report ? ` · <span>The machine report covers</span> <span data-noi18n>${fmtDate(o.report.first)} – ${fmtDate(o.report.last)}</span>` : ' · <span>No machine report has been brought in</span>'}</div>
    <div class="tiles"><div class="card tile money-t"><div class="v">${sar(t.gross_h)}</div><div class="l"><span>Settled by the bank (SAR)</span> · <span data-noi18n>${t.settlements}</span></div></div>
      <div class="card tile money-t"><div class="v">${sar(t.fee_h)}</div><div class="l">Fees taken (SAR)</div></div><div class="card tile money-t"><div class="v">${sar(t.vat_h)}</div><div class="l">VAT on the fees (SAR)</div></div>
      <div class="card tile money-t"><div class="v">${sar(t.net_h)}</div><div class="l">Kept after fees (SAR)</div></div>
      <div class="card tile ${t.problems ? 'hot' : ''}"><div class="v" data-noi18n>${t.problems}</div><div class="l">Machine days to look at</div></div>
      <div class="card tile ${t.missing ? 'hot' : ''}"><div class="v">${sar(t.missing_h)}</div><div class="l"><span>In the report, not on the statement (SAR)</span> · <span data-noi18n>${t.missing}</span></div></div></div>
    ${month ? `<div class="card"><div class="card-h"><h2>The bank’s fee invoice for the month</h2>${o.can.invoice ? `<div class="row no-print"><label class="btn">${inv ? 'Read another invoice (PDF)' : 'Read the invoice (PDF)'}<input type="file" id="cmbpdf" hidden accept=".pdf,application/pdf"></label><button class="btn" id="cmbtype">Type the totals</button></div>` : ''}</div>
      ${inv ? `<div class="card-b stack">
        <div><span>Invoice</span> <b data-noi18n>${esc(inv.number || '—')}</b>${inv.issue_date ? ` · <span>issued</span> <span data-noi18n>${fmtDate(inv.issue_date)}</span>` : ''} · <span>card machine fees</span> <b data-noi18n>${sar(inv.fee_h)}</b> <span>+ VAT</span> <b data-noi18n>${sar(inv.vat_h)}</b>${inv.other_h ? ` · <span>other bank charges</span> <span data-noi18n>${sar(inv.other_h)} + ${sar(inv.other_vat_h)}</span>` : ''} <span class="muted" data-noi18n>· ${esc(inv.by_name || '')} ${fmtTime(inv.at)}</span></div>
        ${inv.from_file && !inv.buyer_vat ? '<div class="note warn"><b>Our VAT number is not on this invoice.</b> <span>A tax invoice without the buyer’s VAT number may not be accepted for claiming the VAT. Ask the bank to add the company’s VAT number to the account and reissue.</span></div>' : ''}
        <div class="tiles"><div class="card tile money-t"><div class="v">${sar(cmp.bank_fee_h)}</div><div class="l">Fees taken from the account (SAR)</div></div><div class="card tile money-t"><div class="v">${sar(inv.fee_h)}</div><div class="l">Fees on the invoice (SAR)</div></div>
          <div class="card tile money-t ${cmp.diff_h ? 'hot' : ''}"><div class="v">${sar(cmp.diff_h)}</div><div class="l">Invoice minus account, fees (SAR)</div></div><div class="card tile money-t ${cmp.diff_vat_h ? 'hot' : ''}"><div class="v">${sar(cmp.diff_vat_h)}</div><div class="l">Invoice minus account, VAT (SAR)</div></div></div>
        ${cmp.days.length ? `<div class="tbl-wrap"><table class="t"><thead><tr><th>Day</th><th class="num">Taken from the account</th><th class="num">On the invoice</th><th class="num">Difference</th><th class="num">VAT taken</th><th class="num">VAT invoiced</th><th>Result</th></tr></thead><tbody>
          ${cmp.days.filter((d) => !only || d.state !== 'SAME').map((d) => `<tr><td class="nowrap" data-noi18n>${fmtDate(d.day)}</td><td class="num">${amt(d.bank_fee_h)}</td><td class="num">${d.invoice_fee_h == null ? '<span class="muted">—</span>' : amt(d.invoice_fee_h)}</td><td class="num">${diff(d.diff_h)}</td><td class="num">${amt(d.bank_vat_h)}</td><td class="num">${d.invoice_vat_h == null ? '<span class="muted">—</span>' : amt(d.invoice_vat_h)}</td><td>${cmbBadge(CMB_DAY, d.state)}</td></tr>`).join('')}</tbody></table></div>
          ${only && !cmp.different ? '<div class="muted">Every day of the invoice is the same as the account.</div>' : ''}` : '<div class="muted">The totals were typed in, so there is no day-by-day comparison.</div>'}
        ${inv.lines.some((l) => l.kind !== 'CARD') ? `<details><summary><span>Other charges on the invoice</span> · <span data-noi18n>${inv.lines.filter((l) => l.kind !== 'CARD').length}</span></summary><div class="tbl-wrap"><table class="t"><thead><tr><th>Day</th><th>Charge</th><th class="num">Net</th><th class="num">VAT</th></tr></thead><tbody>
          ${inv.lines.filter((l) => l.kind !== 'CARD').map((l) => `<tr><td class="nowrap" data-noi18n>${fmtDate(l.day)}</td><td data-noi18n>${esc(l.description)}</td><td class="num">${amt(l.net_h)}</td><td class="num">${amt(l.vat_h)}</td></tr>`).join('')}</tbody></table></div></details>` : ''}</div>`
      : `<div class="card-b muted">The bank issues one tax invoice a month for its fees, with one line per day for the card machines. Read it here (PDF) or type its totals, and each day is compared with the fee and VAT lines taken from the account.</div>`}</div>` : ''}
    ${o.missing.length ? `<div class="card"><div class="card-h"><h2>In the machine report, not on the statement</h2><span class="muted">The machine settled, and the statement has run past the day the money should have come.</span></div><div class="tbl-wrap"><table class="t"><thead><tr><th>Statement day</th><th>Business day</th><th>Branch</th><th>Machine</th><th class="num">Settled (SAR)</th><th class="num">Payments</th></tr></thead><tbody>
      ${o.missing.map((m) => `<tr><td class="nowrap" data-noi18n>${fmtDate(m.day)}</td><td class="nowrap" data-noi18n>${fmtDate(m.business_date)}</td><td data-noi18n>${esc(m.branch_name || '—')}</td><td data-noi18n>${esc(m.terminal_no)}</td><td class="num"><b>${amt(m.report_h)}</b></td><td class="num" data-noi18n>${m.report_n ?? ''}</td></tr>`).join('')}</tbody></table></div></div>` : ''}
    <div class="card"><div class="card-h"><h2>Machine days on the statement</h2><div class="seg no-print"><a class="${only ? 'on' : ''}" href="${link({ show: '' })}">Only what needs a look</a><a class="${only ? '' : 'on'}" href="${link({ show: 'all' })}">All</a></div></div>
      ${rows.length ? `<div class="tbl-wrap"><table class="t"><thead><tr><th>Statement day</th><th>Branch</th><th>Machine</th><th class="num">Settled</th><th class="num">Fee</th><th class="num">VAT</th><th class="num">Fee %</th><th class="num">Machine report</th><th>Result</th></tr></thead><tbody>
      ${rows.map((r) => `<tr><td class="nowrap" data-noi18n>${fmtDate(r.day)}</td><td data-noi18n>${esc(r.branch_name || '—')}</td><td data-noi18n>${esc(r.terminal_no)}${r.tx != null ? `<div class="muted">${r.tx} <span>payments</span></div>` : ''}</td>
        <td class="num">${r.credit_h ? `<div>${r.lines.filter((l) => l.direction === 'CREDIT').map((l) => `<a class="code" href="#/bank/lines/${l.id}" data-noi18n>${amt(l.amount_h)}</a>`).join('<br>')}</div>` : '<span class="muted">—</span>'}</td>
        <td class="num">${r.fee_h ? amt(r.fee_h) : '<span class="muted">—</span>'}</td><td class="num">${r.vat_h ? amt(r.vat_h) : '<span class="muted">—</span>'}</td><td class="num" data-noi18n>${r.fee_bp != null ? (r.fee_bp / 100).toFixed(2) + '%' : ''}</td>
        <td class="num">${r.report_h == null ? '<span class="muted">—</span>' : `${amt(r.report_h)}<div class="muted" data-noi18n>${r.report_settlements} <span>${tr('settlement(s)')}</span></div>`}</td>
        <td>${r.ok ? '<span class="badge b-DONE">Same</span>' : r.problems.map((p) => cmbBadge(CMB_PROBLEM, p)).join(' ')}</td></tr>`).join('')}</tbody></table></div>${o.more ? `<div class="muted card-b"><span data-noi18n>${o.more}</span> <span>more machine days are not shown. Choose a shorter period.</span></div>` : ''}`
      : `<div class="empty">${o.rows.length ? 'Every machine day is the same as the report, with its fee and VAT lines.' : 'No card machine line on the statement in this period.'}</div>`}</div>
    ${o.machines.length ? `<div class="card"><div class="card-h"><h2>By machine</h2><span class="muted">The fees of the period, for the bank’s fee invoice</span></div><div class="tbl-wrap"><table class="t"><thead><tr><th>Branch</th><th>Machine</th><th class="num">Days</th><th class="num">Settled</th><th class="num">Fees</th><th class="num">VAT</th></tr></thead><tbody>
      ${o.machines.map((m) => `<tr><td data-noi18n>${esc(m.branch_name || '—')}</td><td data-noi18n>${esc(m.terminal_no)}</td><td class="num" data-noi18n>${m.days}</td><td class="num">${amt(m.gross_h)}</td><td class="num">${amt(m.fee_h)}</td><td class="num">${amt(m.vat_h)}</td></tr>`).join('')}</tbody></table></div></div>` : ''}
    ${o.stray.length ? `<div class="note"><span data-noi18n>${o.stray.length}</span> <span>“POS MD” line(s) could not be read as a settlement, fee or VAT line. They are on the Bank Statement screen as usual.</span></div>` : ''}
    <div class="muted"><span>The bank pays each machine once a day: the settlements of the business day before (04:00 to 04:00) as one line, and takes the fee (0.80% on Mada) and the VAT on it as two lines of their own. Nothing here is booked: the three rules in Bank Lines to Book do that.</span></div></div>`;
  $('#cmb-f', main).onsubmit = (e) => { e.preventDefault(); const v = Object.fromEntries(new FormData(e.target)); if (v.month) { v.from = ''; v.to = ''; } location.hash = `#/lazywait?${qs({ tab: 'cards', view: 'bank', ...v, show: q.show || '' })}`; };
  const pdf = $('#cmbpdf', main);
  if (pdf) pdf.onchange = async (e) => {
    const file = e.target.files[0]; if (!file) return;
    try {
      const rows = await cmbPdfRows(file);
      const x = await api('PUT', '/api/card-machines/fee-invoice', { month, rows });
      const inv2 = x.invoice;
      const body = `<div><span>Invoice</span> <b data-noi18n>${esc(inv2.number || '—')}</b>${inv2.issue_date ? ` · <span data-noi18n>${fmtDate(inv2.issue_date)}</span>` : ''}</div><div><span>Card machine fees</span> <b data-noi18n>${sar(inv2.fee_h)}</b> <span>+ VAT</span> <b data-noi18n>${sar(inv2.vat_h)}</b> <span>in</span> <span data-noi18n>${inv2.lines.filter((l) => l.kind === 'CARD').length}</span> <span>day line(s)</span>${inv2.other_h ? `; <span>other charges</span> <span data-noi18n>${sar(inv2.other_h)}</span>` : ''}${inv2.elsewhere ? `; <span data-noi18n>${inv2.elsewhere}</span> <span>line(s) of another month left out</span>` : ''}</div>
        ${inv2.problems.length ? `<div class="note warn">${inv2.problems.map((p) => `<div>${esc(p)}</div>`).join('')}</div>` : ''}${!inv2.buyer_vat ? '<div class="muted" style="margin-top:6px">Our VAT number is not on the invoice.</div>' : ''}`;
      if (inv2.problems.length) { await modal({ title: 'This invoice cannot be read', body, ok: 'Close' }); return; }
      if (await modal({ title: 'Keep this invoice for the month?', body, ok: 'Keep' })) { await api('PUT', '/api/card-machines/fee-invoice', { month, rows, confirm: true }); toast('Invoice read'); router(); }
    } catch (err) { toast(err.message, true); }
    e.target.value = '';
  };
  const ty = $('#cmbtype', main);
  if (ty) ty.onclick = () => formModal({ title: 'The bank’s fee invoice', note: '<div class="muted" style="margin-bottom:10px">The card machine fees of the month as the invoice states them. Leave both empty to remove it.</div>',
    fields: [{ name: 'number', label: 'Invoice number', value: inv?.number || '' }, { name: 'fee', label: 'Card machine fees without VAT (SAR)', value: inv ? sarIn(inv.fee_h) : '', attrs: 'inputmode="decimal"' }, { name: 'vat', label: 'VAT on them (SAR)', value: inv ? sarIn(inv.vat_h) : '', attrs: 'inputmode="decimal"' }],
    save: async (v) => { await api('PUT', '/api/card-machines/fee-invoice', { month, ...v, confirm: true }); toast('Saved'); router(); } });
}
/** The text of a PDF as rows, top to bottom, each row's pieces left to right (pdf.js, as the e-signature screen loads it). */
async function cmbPdfRows(file) {
  const lib = await import('/vendor/pdfjs/pdf.min.mjs');
  lib.GlobalWorkerOptions.workerSrc = '/vendor/pdfjs/pdf.worker.min.mjs';
  const pdf = await lib.getDocument({ data: new Uint8Array(await file.arrayBuffer()), standardFontDataUrl: '/vendor/pdfjs/standard_fonts/', isEvalSupported: false }).promise;
  const rows = [];
  for (let p = 1; p <= Math.min(pdf.numPages, 40); p++) {
    const page = await pdf.getPage(p), content = await page.getTextContent(), vp = page.getViewport({ scale: 1 });
    const byY = new Map();
    for (const it of content.items) {
      if (!it.str || !it.str.trim()) continue;
      const [x, y] = vp.convertToViewportPoint(it.transform[4], it.transform[5]);   // as seen on the page, whichever way it is rotated
      const row = Math.round(y / 3) * 3;   // pieces within 3 points are one row
      if (!byY.has(row)) byY.set(row, []);
      byY.get(row).push({ x, s: it.str });
    }
    for (const y of [...byY.keys()].sort((a, b) => a - b)) rows.push(byY.get(y).sort((a, b) => a.x - b.x).map((i) => i.s).join(' ').replace(/\s+/g, ' ').trim());
  }
  return rows;
}
