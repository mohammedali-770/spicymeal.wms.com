'use strict';
/* Bank statement: import a statement file, match what the bank paid to the recorded payments, reconcile the month.
   Nothing here talks to a bank — the file is read in this browser and only the mapped cells are sent to the server. */

const BK_STATUS = { UNMATCHED: ['To match', 'b-SUBMITTED'], PARTLY: ['Partly matched', 'b-ACCEPTED'], MATCHED: ['Matched', 'b-RECEIVED'], ASIDE: ['Set aside', 'b-DRAFT'], MONEY_IN: ['Money in', 'b-DRAFT'], TRANSFER: ['Between our accounts', 'b-DONE'], VOID: ['Voided', 'b-REJECTED'] };
const bkBadge = (l) => `<span class="badge ${BK_STATUS[l.status][1]}">${BK_STATUS[l.status][0]}</span>`;
const bkAccount = (a) => `${a.name}${a.bank_name ? ' · ' + a.bank_name : ''}${a.last4 ? ' · …' + a.last4 : ''}`;
const bkNav = (except) => [['#/bank', 'Bank lines'], ['#/bank/reconciliation', 'Reconciliation'], ['#/bank/imports', 'Import history'], ['#/bank/accounts', 'Bank accounts']].filter(([h]) => h !== except).map(([h, l]) => `<a class="btn" href="${h}">${l}</a>`).join('');
const bkKv = (k, val) => `<div><div class="k">${k}</div><div>${val || '<span class="muted">—</span>'}</div></div>`;

// ───────────────────────── lines ─────────────────────────
async function BankLines(main, _p, query) {
  const view = query.view || 'TO_MATCH';
  const r = await GET('/api/bank/lines?' + qs({ account_id: query.account_id || '', view, from: query.from || '', to: query.to || '', search: query.search || '' }));
  if (!r.account) {
    main.innerHTML = head('Bank Statement', 'Match what the bank paid to the payments recorded here', bkNav('#/bank')) + `<div class="card card-b stack"><div class="note warn"><b>Setup pending.</b> <span>No bank account has been added yet.</span></div>
      <div class="muted">${r.can_manage ? 'Add the bank account first. Only its name and the last 4 digits are kept here — never the full account number.' : 'The CFO adds the bank account first. After that, statements can be imported.'}</div>
      ${r.can_manage ? '<div><a class="btn primary" href="#/bank/accounts">Add the bank account</a></div>' : ''}</div>`;
    return;
  }
  const t = r.totals, acc = r.account.id;
  main.innerHTML = head('Bank Statement', `<span data-noi18n>${esc(bkAccount(r.account))}</span>`, (r.can_edit ? `<a class="btn primary" href="#/bank/import?account_id=${acc}">Import a statement</a><button class="btn" id="bladd">Type in one line</button>` : '') + bkNav('#/bank') + exportBtns(false)) + `<div class="stack">
    <div class="tiles">
      <a class="card tile money-t ${t.to_match ? 'hot' : ''}" href="#/bank?${qs({ account_id: acc, view: 'TO_MATCH' })}"><div class="v">${sar(t.to_match_h)}</div><div class="l"><span>Still to match</span> · <span data-noi18n>${t.to_match}</span></div></a>
      <div class="card tile money-t"><div class="v">${sar(t.matched_h)}</div><div class="l">Matched to payments (SAR)</div></div>
      <div class="card tile money-t"><div class="v">${sar(t.aside_h)}</div><div class="l">Set aside (SAR)</div></div>
      <div class="card tile money-t"><div class="v">${sar(t.credit_h)}</div><div class="l">Money in (SAR)</div></div>
      <a class="card tile money-t" href="#/bank?${qs({ account_id: acc, view: 'TRANSFER' })}"><div class="v">${sar(t.transfer_h)}</div><div class="l"><span>Between our accounts</span> · <span data-noi18n>${t.transfer}</span></div></a></div>
    ${r.can_edit && r.accounts.length > 1 ? `<div class="row no-print" style="flex-wrap:wrap"><div class="muted grow">A transfer from one of our accounts to another is paired by itself when both statements are here: by the bank’s reference, or by amount and day when the bank calls both lines a transfer.</div><button class="btn" id="bltr">Find transfers between our accounts</button></div>` : ''}
    ${filterForm('bf', `${r.accounts.length > 1 ? `<label class="f">Bank account<select class="input" name="account_id" data-noi18n>${r.accounts.map((a) => opt(a.id, bkAccount(a), acc)).join('')}</select></label>` : `<input type="hidden" name="account_id" value="${acc}">`}
      <label class="f">Show<select class="input" name="view">${opt('TO_MATCH', 'Still to match', view)}${opt('MATCHED', 'Matched', view)}${opt('ASIDE', 'Set aside', view)}${opt('MONEY_IN', 'Money in', view)}${opt('TRANSFER', 'Between our accounts', view)}${opt('VOID', 'Voided', view)}${opt('ALL', 'All', view)}</select></label>
      <label class="f">From<input class="input" type="date" name="from" value="${esc(query.from || '')}"></label><label class="f">To<input class="input" type="date" name="to" value="${esc(query.to || '')}"></label>
      <label class="f">Search<input class="input" name="search" value="${esc(query.search || '')}" maxlength="80"></label>`)}
    <div class="card">${r.rows.length ? `<div class="tbl-wrap"><table class="t"><thead><tr><th>Date</th><th>Bank line</th><th>Description</th><th>Reference</th><th class="num">Out (SAR)</th><th class="num">In (SAR)</th><th class="num">Still to match (SAR)</th><th>Status</th></tr></thead><tbody>
      ${r.rows.map((l) => `<tr class="click ${l.status === 'VOID' ? 'muted' : ''}" data-href="#/bank/lines/${l.id}"><td>${fmtDate(l.txn_date)}</td><td><b class="code" data-noi18n>${esc(l.code)}</b></td>
        <td data-noi18n>${esc(l.description.slice(0, 90))}${l.beneficiary ? `<div class="muted">${esc(l.beneficiary)}</div>` : ''}</td><td data-noi18n>${esc(l.reference || '')}</td>
        <td class="num">${l.direction === 'DEBIT' ? sar(l.amount_h) : ''}</td><td class="num">${l.direction === 'CREDIT' ? sar(l.amount_h) : ''}</td><td class="num">${l.available_h ? `<b>${sar(l.available_h)}</b>` : ''}</td><td>${bkBadge(l)}</td></tr>`).join('')}</tbody></table></div>`
      : `<div class="empty">${view === 'TO_MATCH' ? 'Nothing is waiting to be matched.' : 'Nothing to show.'}</div>`}</div>
    ${r.more ? `<div class="muted"><span data-noi18n>${r.more}</span> more line(s) are not shown. Narrow the dates.</div>` : ''}</div>`;
  onFilter(main, 'bf', '#/bank');
  clickRows(main);
  wireExport(main, `bank-lines-${r.today}`, () => [{ name: 'Bank lines', header: ['Bank line', 'Date', 'Description', 'Beneficiary', 'Reference', 'Out SAR', 'In SAR', 'Matched SAR', 'Still to match SAR', 'Status', 'Set aside because'],
    rows: r.rows.map((l) => [l.code, l.txn_date, l.description, l.beneficiary || '', l.reference || '', l.direction === 'DEBIT' ? sarNum(l.amount_h) : '', l.direction === 'CREDIT' ? sarNum(l.amount_h) : '', sarNum(l.matched_h), sarNum(l.available_h), BK_STATUS[l.status][0], l.aside_reason || '']) }]);
  const tr = $('#bltr', main);
  if (tr) tr.onclick = () => busy(tr, async () => { const x = await api('POST', '/api/bank/transfers/find'); toast(x.paired ? `${x.paired} transfer(s) paired` : 'No new transfer found: the other side is not on a statement yet, or two lines fit and a person must choose'); router(); });
  const add = $('#bladd', main);
  if (add) add.onclick = async () => {
    let line = null;
    const val = await formModal({ title: 'Type in one bank line', ok: 'Add', note: '<div class="muted" style="margin-bottom:10px">For a payment that is on the bank’s screen but not yet in a statement file. Copy it exactly as the bank shows it.</div>',
      fields: [{ name: 'txn_date', label: 'Date', type: 'date', value: r.today, required: true, attrs: `max="${r.today}"` }, { name: 'direction', label: 'Money', options: [['DEBIT', 'Out of the account'], ['CREDIT', 'Into the account']] },
        { name: 'amount', label: 'Amount (SAR)', required: true, attrs: 'inputmode="decimal"' }, { name: 'reference', label: 'Bank reference', attrs: 'maxlength="120"' },
        { name: 'description', label: 'Description', required: true, full: true, attrs: 'maxlength="500"' }, { name: 'beneficiary', label: 'Beneficiary', full: true, attrs: 'maxlength="200"' }],
      save: async (v) => { line = await sendDupAware('POST', '/api/bank/lines', { ...v, account_id: acc }); return line ? undefined : false; } });
    if (!val || !line) return;
    toast('Bank line added'); location.hash = `#/bank/lines/${line.id}`;
  };
}

// ───────────────────────── one line: match, set aside, void ─────────────────────────
const BK_KIND = { PAYMENT: ['Payment already recorded', 'b-RECEIVED'], DUE: ['Due payment', 'b-SUBMITTED'], NEEDS_INVOICE: ['Invoice not recorded yet', 'b-DRAFT'],
  REQUEST: ['Payment request — approved', 'b-SUBMITTED'], REQUEST_PAID: ['Payment request — already paid', 'b-RECEIVED'],
  INVOICE: ['Customer invoice', 'b-SUBMITTED'], CUSTOMER: ['All a customer owes', 'b-SUBMITTED'], RECEIPT: ['Money received already recorded', 'b-RECEIVED'],
  TRANSFER: ['Transfer between our accounts', 'b-DONE'], GOV_FEE: ['Government fee (GR)', 'b-SUBMITTED'] };
// one suggestion: its link, what it is, who, and the date shown under it
const bkSug = (s) => {
  if (s.kind === 'REQUEST' || s.kind === 'REQUEST_PAID') return { href: `#/requests/${s.pr_id}`, code: s.number, what: s.supplier_name !== s.payee ? s.supplier_name : 'Supplier payment', who: s.payee, when: s.kind === 'REQUEST' ? 'approved' : 'paid' };
  if (s.kind === 'INVOICE') return { href: `#/cust-invoices/${s.invoice_ids[0]}`, code: s.number, what: s.einvoice_no ? `e-invoice ${s.einvoice_no}` : 'Customer invoice', who: s.customer_name, when: 'due' };
  if (s.kind === 'CUSTOMER') return { href: `#/customers/${s.customer_id}`, code: s.number, what: 'Oldest first', who: s.customer_name, when: '' };
  if (s.kind === 'RECEIPT') return { href: '#/receivables', code: s.number, what: s.reference || 'Money received', who: s.customer_name, when: 'received' };
  if (s.kind === 'TRANSFER') return { href: `#/bank/lines/${s.line_id}`, code: s.code, what: s.description.slice(0, 60), who: s.account_name, when: s.direction === 'CREDIT' ? 'arrived' : 'left' };
  if (s.kind === 'GOV_FEE') return { href: '#/gr/fees', code: s.code, what: `${s.category}: ${s.description}`, who: s.branch_name || '', when: 'paid' };
  return { href: `#/due-payments/${s.occurrence_id}`, code: s.code, what: s.name, who: s.payee, when: s.kind === 'PAYMENT' ? 'paid' : 'due' };
};
async function BankLine(main, { id }, query) {
  const l = await GET(`/api/bank/lines/${id}?` + qs({ search: query.search || '' }));
  const live = l.matches.filter((m) => !m.undone_at), undone = l.matches.filter((m) => m.undone_at);
  const out = l.direction === 'DEBIT';
  const acts = [];
  if (l.can_edit && out && !l.aside_at && l.available_h > 0 && !l.booked_kind) acts.push(`<button class="btn" id="aside">${l.matched_h ? 'Set the rest aside' : 'Set it aside'}</button>`);
  if (l.can_edit && l.aside_at) acts.push('<button class="btn" id="back">Bring back for matching</button>');
  if (l.can_void) acts.push('<button class="btn danger" id="void">Void this line</button>');
  main.innerHTML = head(`<span>Bank line</span> <span data-noi18n>${esc(l.code)}</span>`, `<span data-noi18n>${esc(l.account_name)}</span> · ${fmtDate(l.txn_date)} · ${bkBadge(l)}`, `<a class="btn" href="#/bank?account_id=${l.account_id}">All bank lines</a>`) + `<div class="stack">
    ${l.closed ? '<div class="note warn">This month of the bank statement is closed. Nothing on this line can be changed until the CFO reopens the month.</div>' : ''}
    ${l.void_at ? `<div class="note warn"><b>Voided.</b> <span data-noi18n>${esc(l.void_by_name || '')} · ${fmtTime(l.void_at)} · ${esc(l.void_reason || '')}</span></div>` : ''}
    ${l.aside_at && !l.void_at ? `<div class="note"><b>Set aside</b> — <span>not one of the recurring payments.</span> <span data-noi18n>${esc(l.aside_by_name || '')} · ${fmtTime(l.aside_at)} · ${esc(l.aside_reason || '')}</span></div>` : ''}
    ${l.transfer ? `<div class="card card-b"><h3 style="margin:0 0 6px">Transfer between our accounts</h3><div><span>${l.transfer.side === 'OUT' ? 'This money arrived in' : 'This money left'}</span> <b data-noi18n>${esc(l.transfer.other.account_name)}</b> <span>on</span> <span data-noi18n>${fmtDate(l.transfer.other.txn_date)}</span>: <a class="code" href="#/bank/lines/${l.transfer.other.id}" data-noi18n>${esc(l.transfer.other.code)}</a> <span class="muted" data-noi18n>${esc(l.transfer.other.description.slice(0, 80))}</span></div>
      <div class="muted" style="margin-top:6px"><span>${({ REFERENCE: 'Paired by the bank’s reference', AMOUNT: 'Paired by amount and day: the bank calls both lines a transfer', HAND: 'Paired by hand' })[l.transfer.how]}</span> · <span data-noi18n>${esc(l.transfer.made_by_name || '')} ${fmtTime(l.transfer.made_at)}</span> · <span>one entry in the books, from the one bank account to the other.</span></div>
      ${l.can_edit ? '<div class="row no-print" style="margin-top:8px"><div class="grow"></div><button class="btn sm" id="untr">Not the same money — undo</button></div>' : ''}</div>` : ''}
    ${acts.length ? `<div class="card card-b row no-print" style="flex-wrap:wrap"><div class="grow"></div>${acts.join('')}</div>` : ''}
    <div class="card card-b"><div class="form-grid">
      ${bkKv('Date', fmtDate(l.txn_date))}
      ${bkKv(out ? 'Out of the account (SAR)' : 'Into the account (SAR)', `<b>${sar(l.amount_h)}</b>`)}
      ${out ? bkKv('Matched (SAR)', sar(l.matched_h)) + bkKv('Still to match (SAR)', `<b class="${l.available_h ? 'neg' : ''}">${sar(l.available_h)}</b>`)
          + (l.booked_kind && l.booked_kind !== 'REQUEST' ? bkKv('In the books', '<a href="#/bank-book">Booked in Bank Lines to Book</a>') : '')
        : bkKv('Received from customers (SAR)', sar(l.matched_h)) + (l.booked_kind ? bkKv('In the books', '<a href="#/bank-book">Booked in Bank Lines to Book</a>') : bkKv('Not matched yet (SAR)', `<b>${sar(l.available_h)}</b>`))}
      ${bkKv('Bank reference', l.reference ? `<span data-noi18n>${esc(l.reference)}</span>` : '')}
      ${bkKv('Beneficiary', l.beneficiary ? `<span data-noi18n>${esc(l.beneficiary)}</span>` : '')}
      ${bkKv('Came from', l.source === 'IMPORT' ? `<a href="#/bank/imports/${l.import_id}" data-noi18n>${esc(l.import_file || '')}</a> · <span>row</span> <span data-noi18n>${l.import_row}</span>` : `<span>Typed in</span> · <span data-noi18n>${esc(l.created_by_name || '')}</span>`)}
      ${l.kept_duplicate ? bkKv('Duplicate warning accepted', `<span data-noi18n>${esc(l.dup_reason || '')}</span>`) : ''}
      <div class="full"><div class="k">Description</div><div data-noi18n>${esc(l.description)}</div></div></div></div>
    ${live.length ? `<div class="card"><div class="card-b" style="padding-bottom:0"><h3 style="margin:0">Matched to</h3></div><div class="tbl-wrap"><table class="t"><thead><tr><th>Due payment</th><th>Payment</th><th>Paid to</th><th>Paid on</th><th class="num">Amount (SAR)</th><th>Matched by</th><th></th></tr></thead><tbody>
      ${live.map((m) => `<tr><td><a class="code" href="#/due-payments/${m.occurrence_id}" data-noi18n>${esc(m.occ_code)}</a></td><td data-noi18n>${esc(m.name)}</td><td data-noi18n>${esc(m.payee || '')}</td><td>${fmtDate(m.paid_date)}</td><td class="num"><b>${sar(m.amount_h)}</b></td>
        <td><span data-noi18n>${esc(m.by_name)}</span><div class="muted">${fmtTime(m.matched_at)}${m.created_payment ? ' · <span>payment recorded from this line</span>' : ''}</div></td>
        <td>${l.can_edit ? `<button class="btn sm no-print" data-undo="${m.id}">Undo the match</button>` : ''}</td></tr>`).join('')}</tbody></table></div></div>` : ''}
    ${l.request ? `<div class="card"><div class="card-b" style="padding-bottom:0"><h3 style="margin:0">Pays this payment request</h3></div><div class="tbl-wrap"><table class="t"><thead><tr><th>Payment request</th><th>Supplier</th><th>Paid on</th><th>Reference</th><th class="num">Amount (SAR)</th><th>Matched by</th><th></th></tr></thead><tbody>
      <tr><td><a class="code" href="#/requests/${l.request.id}" data-noi18n>${esc(l.request.number)}</a></td><td><a href="#/supplier-accounts/${l.request.supplier_id}" data-noi18n>${esc(l.request.payee)}</a></td><td>${fmtDate(l.request.paid_date)}</td><td data-noi18n>${esc(l.request.payment_ref || '')}</td>
        <td class="num"><b>${sar(l.request.total_h)}</b></td><td><span data-noi18n>${esc(l.request.by_name || '')}</span><div class="muted">${fmtTime(l.request.at)}</div></td>
        <td>${l.can_edit ? '<button class="btn sm no-print" id="unreq">Undo the match</button>' : ''}</td></tr></tbody></table></div></div>` : ''}
    ${l.receipts.length ? `<div class="card"><div class="card-b" style="padding-bottom:0"><h3 style="margin:0">Money received from</h3></div><div class="tbl-wrap"><table class="t"><thead><tr><th>Receipt</th><th>Customer</th><th>Date</th><th class="num">Amount (SAR)</th><th>Recorded by</th><th></th></tr></thead><tbody>
      ${l.receipts.map((r) => `<tr><td class="code" data-noi18n>${esc(r.number)}</td><td><a href="#/customers/${r.customer_id}" data-noi18n>${esc(r.customer_name)}</a></td><td>${fmtDate(r.receipt_date)}</td><td class="num"><b>${sar(r.amount_h)}</b></td>
        <td><span data-noi18n>${esc(r.by_name)}</span><div class="muted">${r.bank_made ? 'recorded from this line' : 'typed in by hand, then matched'}</div></td>
        <td>${l.can_edit ? `<button class="btn sm no-print" data-unrec="${r.id}" data-made="${r.bank_made}">Undo the match</button>` : ''}</td></tr>`).join('')}</tbody></table></div></div>` : ''}
    ${l.can_edit && !l.aside_at && !l.booked_kind && l.available_h > 0 ? `<div class="card card-b stack" id="sug"><h3 style="margin:0">${l.search ? 'Search results' : 'Suggested matches'}</h3>
      <div class="muted">A suggestion is only a suggestion. Nothing is matched until you press “Match”.</div>
      <form class="row no-print" id="sf"><input class="input grow" name="search" value="${esc(l.search)}" maxlength="80" placeholder="${out ? 'Search by payment, payment request, supplier, reference or invoice number' : 'Search by customer, invoice number or receipt'}"><button class="btn">Search</button>${l.search ? '<button type="button" class="btn" id="sclear">Back to suggestions</button>' : ''}</form>
      ${l.suggestions.length ? `<div class="tbl-wrap"><table class="t"><thead><tr><th>What</th><th>${out ? 'Payment' : 'Details'}</th><th>${out ? 'Paid to' : 'Customer'}</th><th>Date</th><th class="num">Amount (SAR)</th><th>Why</th><th></th></tr></thead><tbody>
        ${l.suggestions.map((s, i) => { const v = bkSug(s); return `<tr><td><span class="badge ${BK_KIND[s.kind][1]}">${BK_KIND[s.kind][0]}</span><div><a class="code" href="${v.href}" data-noi18n>${esc(v.code)}</a></div></td>
          <td data-noi18n>${esc(v.what || '')}</td><td data-noi18n>${esc(v.who || '')}</td><td>${s.date ? fmtDate(s.date) : ''}<div class="muted">${v.when}</div></td>
          <td class="num"><b>${sar(s.amount_h)}</b>${s.kind === 'DUE' && s.outstanding_h !== s.amount_h ? `<div class="muted"><span>of</span> <span data-noi18n>${sar(s.outstanding_h)}</span></div>` : ''}${(s.kind === 'INVOICE' || s.kind === 'CUSTOMER') && s.open_h !== s.amount_h ? `<div class="muted"><span>owed</span> <span data-noi18n>${sar(s.open_h)}</span></div>` : ''}${s.kind === 'NEEDS_INVOICE' ? '<div class="muted">estimate</div>' : ''}</td>
          <td>${s.reasons.map((x) => `<div class="muted">${x}</div>`).join('')}</td>
          <td class="no-print">${s.matchable ? `<button class="btn sm primary" data-match="${i}">Match</button>` : s.kind === 'NEEDS_INVOICE' ? `<a class="btn sm" href="#/due-payments/${s.occurrence_id}">Record the invoice</a>` : `<span class="muted">${s.why || 'More than is left on this line'}</span>`}</td></tr>`; }).join('')}</tbody></table></div>`
        : `<div class="empty">${l.search ? 'Nothing found.' : out ? 'No suggestion. Search for the payment, or set the line aside if it is not one of the payments here.' : 'No suggestion. Search for the customer, or book the line in Bank Lines to Book if it is not money from a customer.'}</div>`}</div>` : ''}
    ${undone.length ? `<div class="card card-b"><h3 style="margin-top:0">Matches that were undone</h3>${undone.map((m) => `<div class="muted"><span data-noi18n>${esc(m.occ_code)} · ${esc(m.name)} · SAR ${sar(m.amount_h)}</span> — <span data-noi18n>${esc(m.undone_by_name || '')} · ${fmtTime(m.undone_at)} · ${esc(m.undo_reason || '')}</span></div>`).join('')}</div>` : ''}</div>`;
  addHistory(main, 'bank_line', l.id);
  const send = async (path, body, ok) => { try { const x = await sendDupAware('POST', path, body); if (x) { toast(x.waiting ? 'Saved. The payment waits for the CFO to confirm it.' : ok); router(); } } catch (err) { toast(err.message, true); } };
  const on = (sel, fn) => { const e = $(sel, main); if (e) e.onclick = fn; };
  on('#aside', async () => { const reason = await modal({ title: 'Set this money aside?', body: `<div><span>SAR</span> <b data-noi18n>${sar(l.available_h)}</b> <span>will be marked as not one of the recurring payments — bank charges, a supplier purchase, a transfer between accounts and the like.</span></div>`, ok: 'Set aside', input: 'What it was for' }); if (reason) send(`/api/bank/lines/${l.id}/aside`, { reason }, 'Set aside'); });
  on('#back', async () => { if (await modal({ title: 'Bring this line back for matching?', body: 'It will wait to be matched again.', ok: 'Bring back' })) send(`/api/bank/lines/${l.id}/aside`, { restore: true }, 'Brought back'); });
  on('#void', async () => { const reason = await modal({ title: 'Void this bank line?', body: 'Use this only for a line that should not be here at all, such as one typed in by mistake. It stays on record as voided.', ok: say('Void', 'إبطال الحركة'), cancel: say('Cancel', 'تراجع'), okClass: 'danger', input: 'Reason' }); if (reason) send(`/api/bank/lines/${l.id}/void`, { reason }, 'Bank line voided'); });
  $$('[data-undo]', main).forEach((b) => { b.onclick = async () => { const reason = await modal({ title: 'Undo this match?', body: '<div>Only the link is removed. The payment itself stays recorded — if it was wrong, it is reversed on the due payment.</div><div class="muted" style="margin-top:8px">A payment that was in the books only because of this bank line waits for the CFO again.</div>', ok: 'Undo the match', okClass: 'danger', input: 'Reason' }); if (reason) send(`/api/bank/matches/${b.dataset.undo}/undo`, { reason }, 'Match undone'); }; });
  on('#untr', async () => { const reason = await modal({ title: 'Undo this pairing?', body: 'Both lines go back to waiting, and the entry in the books is removed.', ok: 'Undo', okClass: 'danger', input: 'Reason' }); if (reason) send(`/api/bank/transfers/${l.transfer.id}/undo`, { reason }, 'Pairing undone'); });
  on('#unreq', async () => { const reason = await modal({ title: 'Undo this match?', body: 'Only the link is removed. The payment request stays paid, because the money did leave the bank.', ok: 'Undo the match', okClass: 'danger', input: 'Reason' }); if (reason) send(`/api/bank/lines/${l.id}/unmatch-request`, { reason }, 'Match undone'); });
  $$('[data-unrec]', main).forEach((b) => { b.onclick = async () => {
    const made = b.dataset.made === '1';
    const reason = await modal({ title: 'Undo this match?', body: made ? 'The receipt recorded from this line is cancelled, and its invoices are open again.' : 'The receipt stays recorded and goes back to the account it had before.', ok: 'Undo the match', okClass: 'danger', input: 'Reason' });
    if (reason) send(`/api/bank/receipts/${b.dataset.unrec}/undo`, { reason }, 'Match undone');
  }; });
  $$('[data-match]', main).forEach((b) => { b.onclick = async () => {
    const s = l.suggestions[Number(b.dataset.match)];
    if (s.kind === 'REQUEST' || s.kind === 'REQUEST_PAID') {
      const body = s.kind === 'REQUEST'
        ? `<div class="muted" style="margin-top:8px"><span>The request will be marked paid on</span> <span data-noi18n>${fmtDate(l.txn_date)}</span><span>, from this bank account, with the bank's reference. Its invoices show as paid.</span></div>`
        : '<div class="muted" style="margin-top:8px">The request is already marked paid. This only ties it to the bank line.</div>';
      if (await modal({ title: 'Match to this payment request?', body: `<div data-noi18n><b>${esc(s.number)}</b> · ${esc(s.payee)} · SAR ${sar(s.total_h)}</div>${body}`, ok: 'Match' })) send(`/api/bank/lines/${l.id}/match-request`, { pr_id: s.pr_id }, s.kind === 'REQUEST' ? 'Matched — request marked paid' : 'Matched');
      return;
    }
    if (s.kind === 'TRANSFER') {
      const o = out ? { out_line_id: l.id, in_line_id: s.line_id } : { out_line_id: s.line_id, in_line_id: l.id };
      if (await modal({ title: 'The same money, moved between our accounts?', body: `<div data-noi18n><b>${esc(s.code)}</b> · ${esc(s.account_name)} · SAR ${sar(s.amount_h)} · ${fmtDate(s.date)}</div><div class="muted" style="margin-top:8px">Both lines are finished, and the books get one entry: from the one bank account to the other.</div>`, ok: 'Pair them' })) send('/api/bank/transfers', o, 'Paired');
      return;
    }
    if (s.kind === 'GOV_FEE') {
      if (await modal({ title: 'This line paid this government fee?', body: `<div data-noi18n><b>${esc(s.code)}</b> · ${esc(s.category)} · ${esc(s.description)} · SAR ${sar(s.amount_h)} · ${fmtDate(s.date)}</div><div class="muted" style="margin-top:8px">The fee is posted to the books as paid from this bank account, and the line is finished.</div>`, ok: 'Match' })) send(`/api/bank/lines/${l.id}/match-fee`, { fee_id: s.fee_id }, 'Matched — fee posted');
      return;
    }
    if (s.kind === 'RECEIPT') {
      if (await modal({ title: 'Match to this money received?', body: `<div data-noi18n><b>${esc(s.number)}</b> · ${esc(s.customer_name)} · SAR ${sar(s.amount_h)} · ${fmtDate(s.receipt_date)}</div><div class="muted" style="margin-top:8px">It is already recorded. It moves into this bank account in the books.</div>`, ok: 'Match' })) send(`/api/bank/lines/${l.id}/match-customer`, { receipt_id: s.receipt_id }, 'Matched');
      return;
    }
    if (s.kind === 'INVOICE' || s.kind === 'CUSTOMER') {
      const val = await formModal({ title: 'Record the money received', ok: 'Match', note: `<div style="margin-bottom:10px"><div data-noi18n><b>${esc(s.customer_name)}</b> · ${esc(s.number)}</div><div class="muted"><span>Money received dated</span> <span data-noi18n>${fmtDate(l.txn_date)}</span> <span>is recorded for this customer. It pays the chosen invoice first, then their oldest open invoices.</span></div></div>`,
        fields: [{ name: 'amount', label: 'Amount (SAR)', value: sarIn(s.kind === 'CUSTOMER' ? s.amount_h : l.available_h), required: true, attrs: 'inputmode="decimal"' }, { name: 'owed', label: 'They owe on this (SAR)', value: sarIn(s.open_h), attrs: 'readonly tabindex="-1"' }],
        save: async (v) => ((await sendDupAware('POST', `/api/bank/lines/${l.id}/match-customer`, { customer_id: s.customer_id, invoice_ids: s.invoice_ids, amount: v.amount })) ? undefined : false) });
      if (val) { toast('Matched — money received recorded'); router(); }
      return;
    }
    if (s.kind === 'PAYMENT') {
      if (await modal({ title: 'Match to this payment?', body: `<div data-noi18n><b>${esc(s.code)}</b> · ${esc(s.name)} · SAR ${sar(s.amount_h)} · ${fmtDate(s.paid_date)}</div><div class="muted" style="margin-top:8px">The payment is already recorded. This only links it to the bank line.</div>`, ok: 'Match' })) send(`/api/bank/lines/${l.id}/match`, { payment_id: s.payment_id }, 'Matched');
      return;
    }
    let saved = null;
    const val = await formModal({ title: 'Match and record the payment', ok: 'Match', note: `<div style="margin-bottom:10px"><div data-noi18n><b>${esc(s.code)}</b> · ${esc(s.name)} · ${esc(s.payee || '')}</div><div class="muted"><span>A payment dated</span> <span data-noi18n>${fmtDate(l.txn_date)}</span> <span>will be recorded on this due payment.</span></div></div>`,
      fields: [{ name: 'amount', label: 'Amount (SAR)', value: sarIn(s.amount_h), required: true, attrs: 'inputmode="decimal"' }, { name: 'still', label: 'Still to pay on the due payment (SAR)', value: sarIn(s.outstanding_h), attrs: 'readonly tabindex="-1"' }],
      save: async (v) => { saved = await sendDupAware('POST', `/api/bank/lines/${l.id}/match`, { occurrence_id: s.occurrence_id, amount: v.amount }); return saved ? undefined : false; } });
    if (val) { toast(saved?.waiting ? 'Saved. The payment waits for the CFO to confirm it.' : 'Matched — payment recorded'); router(); }
  }; });
  const sf = $('#sf', main);
  if (sf) sf.onsubmit = (e) => { e.preventDefault(); location.hash = `#/bank/lines/${l.id}?` + qs({ search: new FormData(sf).get('search').trim() }); };
  on('#sclear', () => { location.hash = `#/bank/lines/${l.id}`; });
}

// ───────────────────────── import a statement ─────────────────────────
const BK_FIELDS = {
  date: ['transaction date', 'txn date', 'trans date', 'posting date', 'booking date', 'date', 'value date', 'تاريخ العملية', 'تاريخ الحركة', 'التاريخ', 'تاريخ'],
  description: ['description', 'transaction description', 'details', 'transaction details', 'narration', 'narrative', 'particulars', 'remarks', 'البيان', 'الوصف', 'التفاصيل', 'تفاصيل العملية', 'الشرح'],
  debit: ['debit', 'debit amount', 'withdrawal', 'withdrawals', 'dr', 'money out', 'paid out', 'مدين', 'المدين', 'سحب', 'السحوبات', 'مبلغ مدين', 'الخصم', 'خصم'],
  credit: ['credit', 'credit amount', 'deposit', 'deposits', 'cr', 'money in', 'paid in', 'دائن', 'الدائن', 'ايداع', 'إيداع', 'الإيداع', 'الإيداعات', 'مبلغ دائن'],
  amount: ['amount', 'transaction amount', 'txn amount', 'المبلغ', 'مبلغ', 'مبلغ العملية'],
  type: ['type', 'dr cr', 'dr/cr', 'debit credit', 'transaction type', 'cr dr', 'نوع العملية', 'النوع', 'نوع'],
  reference: ['reference', 'reference number', 'reference no', 'ref', 'ref no', 'transaction reference', 'bank reference', 'transaction id', 'cheque no', 'المرجع', 'رقم المرجع', 'الرقم المرجعي', 'مرجع', 'معرف العملية', 'رقم العملية'],
  beneficiary: ['beneficiary', 'beneficiary name', 'payee', 'counterparty', 'party', 'المستفيد', 'اسم المستفيد', 'الطرف المقابل'],
  balance: ['balance', 'running balance', 'available balance', 'closing balance', 'الرصيد', 'رصيد'],
};
const BK_FIELD_LABEL = { date: 'Date', description: 'Description', debit: 'Money out (debit)', credit: 'Money in (credit)', amount: 'Amount', type: 'Debit / credit word', reference: 'Bank reference', beneficiary: 'Beneficiary', balance: 'Balance' };
const BK_MODE_FIELDS = { SEPARATE: ['date', 'description', 'debit', 'credit', 'reference', 'beneficiary', 'balance'], SIGNED: ['date', 'description', 'amount', 'reference', 'beneficiary', 'balance'], TYPE: ['date', 'description', 'amount', 'type', 'reference', 'beneficiary', 'balance'] };
const BK_OUTCOME = { IMPORT: ['Will be imported', 'b-RECEIVED'], DUPLICATE: ['Already here — left out', 'b-SUBMITTED'], DUPLICATE_KEPT: ['Duplicate — kept', 'b-ACCEPTED'], SKIPPED: ['Skipped', 'b-DRAFT'], REJECTED: ['Has a problem', 'b-REJECTED'] };
const BK_DONE = { IMPORT: 'Imported', DUPLICATE: 'Duplicate — left out', DUPLICATE_KEPT: 'Duplicate — kept', SKIPPED: 'Skipped', REJECTED: 'Rejected' };

async function BankImport(main, _p, query) {
  if (!isAcc() && !isCfo()) { location.hash = '#/bank'; return; }
  const accounts = (await GET('/api/bank/accounts')).accounts.filter((a) => a.active);
  if (!accounts.length) { location.hash = '#/bank'; return; }
  const st = { account: String(query.account_id && accounts.some((a) => String(a.id) === query.account_id) ? query.account_id : accounts[0].id), file: null, sheets: null, sheet: 0, header: 0, map: {}, mode: 'SEPARATE', negative: 'DEBIT', order: 'AUTO', rows: null, result: null };
  const has = (k) => st.map[k] !== '' && st.map[k] != null;
  const template = () => XLSX.download('bank-statement-template', [{ name: 'Statement', header: ['Date', 'Description', 'Debit', 'Credit', 'Reference', 'Beneficiary', 'Balance'], rows: [] }]);
  const pickSheet = () => { const d = SheetReader.detect(st.sheets[st.sheet].rows, BK_FIELDS); st.header = d.header_row; st.map = d.mapping; st.mode = has('debit') || has('credit') ? 'SEPARATE' : has('type') ? 'TYPE' : has('amount') ? 'SIGNED' : 'SEPARATE'; };
  // The layout kept from the last import into this account, found again by the headings' words. Used only when every
  // heading it names is in the new file; otherwise the columns are worked out as for a new bank.
  const hnorm = (v) => String(v ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
  const applyLayout = () => {
    st.usedLayout = false;
    const lay = accounts.find((a) => String(a.id) === String(st.account))?.layout;
    if (!lay || !st.sheets) return;
    const si = lay.sheet_name ? st.sheets.findIndex((x) => x.name === lay.sheet_name) : -1;
    const sheet = si >= 0 ? si : st.sheet, rows = st.sheets[sheet].rows;
    const tries = [lay.header_row, ...rows.slice(0, 20).map((_, i) => i)].filter((i) => i < rows.length);
    for (const hr of tries) {
      const heads = (rows[hr] || []).map(hnorm), map = {};
      const ok = Object.entries(lay.headings).every(([k, h]) => { const c = heads.indexOf(hnorm(h)); map[k] = c; return c >= 0; });
      if (!ok) continue;
      st.sheet = sheet; st.header = hr; st.map = Object.fromEntries(Object.keys(BK_FIELDS).map((k) => [k, map[k] ?? '']));
      st.mode = lay.amount_mode; st.negative = lay.negative_is; st.order = lay.date_order; st.usedLayout = true;
      return;
    }
  };
  const layoutNow = () => {
    const heads = st.sheets[st.sheet].rows[st.header] || [], headings = {};
    for (const k of BK_MODE_FIELDS[st.mode]) if (has(k) && String(heads[Number(st.map[k])] ?? '').trim()) headings[k] = String(heads[Number(st.map[k])]).trim().slice(0, 80);
    return { sheet_name: st.sheets[st.sheet].name, header_row: st.header, headings, amount_mode: st.mode, negative_is: st.negative, date_order: st.order };
  };
  const draw = () => {
    const sh = st.sheets?.[st.sheet], res = st.result, s = res?.summary;
    const colOpts = (cur) => `<option value="">Not in the file</option>${sh.rows[st.header].map((h, i) => `<option value="${i}" ${String(cur) === String(i) ? 'selected' : ''} data-noi18n>${esc(colName(i))}${h ? ' · ' + esc(String(h).slice(0, 40)) : ''}</option>`).join('')}`;
    const need = (k) => k === 'date' || k === 'amount' || k === 'type' || (k === 'debit' && !has('credit')) || (k === 'credit' && !has('debit'));
    main.innerHTML = head('Import a Bank Statement', 'From the Excel (.xlsx) or CSV file your bank gives you. Nothing is saved until you confirm.', '<a class="btn" href="#/bank">Back to bank lines</a><button class="btn" id="tpl">Download a blank template</button>') + `<div class="stack">
      <div class="card card-b stack"><h3 style="margin:0"><span data-noi18n>1 · </span><span>Choose the account and the file</span></h3>
        <div class="form-grid"><label class="f">Bank account<select class="input" id="bkacc" data-noi18n>${accounts.map((a) => opt(a.id, bkAccount(a), st.account)).join('')}</select></label>
          <div class="f"><span>Statement file</span><div class="row nowrap"><label class="btn">${st.file ? 'Choose another file' : 'Choose a file'}<input type="file" id="bkfile" hidden accept=".xlsx,.csv,.txt,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"></label>
            ${st.file ? `<b data-noi18n style="overflow-wrap:anywhere">${esc(st.file)}</b>` : '<span class="muted">No file chosen yet</span>'}</div></div></div>
        ${st.file ? '' : '<div class="muted">The file is read on this device. Lines that are already here are recognised and left out, so the same statement — or one that overlaps an earlier one — can be imported safely.</div>'}</div>
      ${sh ? `<div class="card card-b stack"><h3 style="margin:0"><span data-noi18n>2 · </span><span>Tell us which column is which</span></h3>
        ${st.usedLayout ? '<div class="note">The columns are set as in the last statement imported into this account. Check them, then press “Check the file”.</div>' : ''}
        <div class="form-grid">
          ${st.sheets.length > 1 ? `<label class="f">Sheet<select class="input" id="bksheet">${st.sheets.map((x, i) => `<option value="${i}" ${i === st.sheet ? 'selected' : ''} data-noi18n>${esc(x.name)}${x.hidden ? ' (hidden)' : ''} · ${x.rows.length}</option>`).join('')}</select></label>` : ''}
          <label class="f">The headings are in row<select class="input" id="bkhead">${sh.rows.slice(0, 20).map((_, i) => `<option value="${i}" ${i === st.header ? 'selected' : ''}>${i + 1}</option>`).join('')}</select></label>
          <label class="f">How the file shows amounts<select class="input" id="bkmode">${opt('SEPARATE', 'One column for money out, one for money in', st.mode)}${opt('SIGNED', 'One column, with a minus sign', st.mode)}${opt('TYPE', 'One column, and a column saying debit or credit', st.mode)}</select></label>
          ${st.mode === 'SIGNED' ? `<label class="f">A minus amount means<select class="input" id="bkneg">${opt('DEBIT', 'Money out of the account', st.negative)}${opt('CREDIT', 'Money into the account', st.negative)}</select></label>` : ''}
          <label class="f">Dates like 03/04/2026 are<select class="input" id="bkorder">${opt('AUTO', 'Work it out from the file', st.order)}${opt('DMY', 'Day first (3 April)', st.order)}${opt('MDY', 'Month first (4 March)', st.order)}</select></label>
          ${BK_MODE_FIELDS[st.mode].map((k) => `<label class="f"><span><span>${BK_FIELD_LABEL[k]}</span>${need(k) ? ' <span data-noi18n>*</span>' : ''}</span><select class="input bkmap" data-k="${k}">${colOpts(st.map[k])}</select></label>`).join('')}</div>
        ${sh.truncated ? '<div class="note warn">The sheet is very long; only the first 10,000 rows were read.</div>' : ''}
        <div class="tbl-wrap" style="max-height:260px;overflow:auto"><table class="t" data-noi18n><thead><tr><th>#</th>${(sh.rows[0] || []).map((_, i) => `<th>${colName(i)}</th>`).join('')}</tr></thead><tbody>
          ${sh.rows.slice(0, 12).map((row, i) => `<tr class="${i === st.header ? 'warnrow' : ''}"><td class="muted">${i + 1}</td>${row.map((c) => `<td>${esc(String(c).slice(0, 60))}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
        <div class="row"><div class="grow muted">${sh.rows.length ? `<span data-noi18n>${Math.max(0, sh.rows.length - st.header - 1)}</span> row(s) under the headings` : 'This sheet is empty.'}</div><button class="btn primary" id="bkcheck">Check the file</button></div></div>` : ''}
      ${res ? `<div class="card card-b stack" id="bkres"><h3 style="margin:0"><span data-noi18n>3 · </span><span>Check, then import</span></h3>
        <div class="tiles">${[['imported', 'Will be imported'], ['duplicate', 'Already here — left out'], ['duplicate_kept', 'Duplicates kept'], ['skipped', 'Skipped'], ['rejected', 'Have a problem']].map(([k, lab]) => `<div class="card tile ${k === 'rejected' && s[k] ? 'hot' : ''}"><div class="v">${s[k]}</div><div class="l">${lab}</div></div>`).join('')}
          <div class="card tile money-t"><div class="v">${sar(s.debit_h)}</div><div class="l"><span>Money out (SAR)</span> · <span data-noi18n>${s.debit_count}</span></div></div>
          <div class="card tile money-t"><div class="v">${sar(s.credit_h)}</div><div class="l"><span>Money in (SAR)</span> · <span data-noi18n>${s.credit_count}</span></div></div></div>
        ${s.date_from ? `<div class="muted"><span>Dates in the file:</span> <span data-noi18n>${fmtDate(s.date_from)} – ${fmtDate(s.date_to)}</span> · <span>${s.date_order === 'MDY' ? 'read as month first' : 'read as day first'}</span></div>` : ''}
        ${s.balance_check ? (s.balance_check.ok ? '<div class="note">The balance column agrees with the amounts on every row.</div>' : `<div class="note warn"><b>The balance column does not agree with the amounts on <span data-noi18n>${s.balance_check.breaks}</span> row(s).</b> <span>Check that money out and money in are not the wrong way round, and that no rows are missing.</span></div>`) : ''}
        ${s.rejected ? '<div class="note warn"><b>Some rows have a problem.</b> <span>They are never imported. Fix the file and upload it again, or go ahead without them.</span></div>' : ''}
        ${s.duplicate ? `<div class="note"><b>Some rows look the same as a line that is already here, or as another row in this file.</b> <span>They are left out. Tick “Import anyway” only when the bank really made the same payment twice.</span>${isCfo() ? ' <span>For a line that is already in this account you will be asked for the reason.</span>' : ' <span>A line that is already in this account can be imported again only by the CFO, with a reason.</span>'}</div>` : ''}
        <div class="tbl-wrap" style="max-height:480px;overflow:auto"><table class="t"><thead><tr><th>Row</th><th>Date</th><th>Description</th><th>Reference</th><th class="num">Out (SAR)</th><th class="num">In (SAR)</th><th>Result</th><th>Details</th><th>Skip</th></tr></thead><tbody>
          ${res.rows.map((r, i) => `<tr class="${r.outcome === 'REJECTED' ? 'row-bad' : ''}"><td class="muted">${r.row_number}</td><td>${r.txn_date ? fmtDate(r.txn_date) : `<span class="neg" data-noi18n>${esc(r.raw_date)}</span>`}</td>
            <td data-noi18n>${esc((r.description || '').slice(0, 70))}</td><td data-noi18n>${esc(r.reference || '')}</td><td class="num">${r.direction === 'DEBIT' ? sar(r.amount_h) : ''}</td><td class="num">${r.direction === 'CREDIT' ? sar(r.amount_h) : ''}</td>
            <td><span class="badge ${BK_OUTCOME[r.outcome][1]}">${BK_OUTCOME[r.outcome][0]}</span></td>
            <td>${r.errors.map((x) => `<div class="neg">${esc(x)}</div>`).join('')}${r.duplicate ? `<div class="muted">${r.duplicate.kind === 'EXISTING' ? `<span>Same as</span> <span data-noi18n>${esc(r.duplicate.code)}</span>` : `<span>Same as row</span> <span data-noi18n>${r.duplicate.row_number}</span>`}</div>
              ${r.duplicate.kind === 'EXISTING' && !isCfo() ? '<div class="muted">Only the CFO can import this line again.</div>' : `<label class="row" style="gap:6px"><input type="checkbox" class="bkkeep" data-i="${i}" ${st.rows[i].decision === 'keep' ? 'checked' : ''}><span>Import anyway</span></label>`}` : ''}</td>
            <td>${r.duplicate ? '' : `<input type="checkbox" class="bkskip" data-i="${i}" ${st.rows[i].decision === 'skip' ? 'checked' : ''} aria-label="Skip">`}</td></tr>`).join('')}</tbody></table></div>
        <div class="row"><div class="grow"></div><button class="btn" id="bkagain">Check again</button><button class="btn primary" id="bkgo" ${s.imported + s.duplicate_kept ? '' : 'disabled'}><span>Import</span> <span data-noi18n>${s.imported + s.duplicate_kept}</span> <span>bank line(s)</span></button></div></div>` : ''}</div>`;
    $('#tpl', main).onclick = template;
    $('#bkacc', main).onchange = (e) => { st.account = e.target.value; st.result = null; if (st.sheets) { pickSheet(); applyLayout(); } draw(); };
    $('#bkfile', main).onchange = async (e) => {
      const file = e.target.files[0]; if (!file) return;
      try { st.sheets = await SheetReader.read(file); } catch (err) { st.sheets = null; st.file = null; st.result = null; draw(); return toast(err.message, true); }
      st.file = file.name; st.sheet = Math.max(0, st.sheets.findIndex((x) => !x.hidden && x.rows.length)); st.result = null; pickSheet(); applyLayout(); draw();
      state.dirty = true; // a file chosen and not imported yet
    };
    const sel = (sid, fn) => { const e = $(sid, main); if (e) e.onchange = () => { fn(e.value); st.result = null; draw(); }; };
    sel('#bksheet', (v) => { st.sheet = Number(v); pickSheet(); });
    sel('#bkhead', (v) => { st.header = Number(v); st.map = SheetReader.detect([st.sheets[st.sheet].rows[st.header]], BK_FIELDS).mapping; });
    sel('#bkmode', (v) => { st.mode = v; });
    sel('#bkneg', (v) => { st.negative = v; });
    sel('#bkorder', (v) => { st.order = v; });
    $$('.bkmap', main).forEach((e) => { e.onchange = () => { st.map[e.dataset.k] = e.value; }; });
    const check = (btn, confirm, override_reason) => busy(btn, async () => {
      const r = await api('POST', '/api/bank/import', { account_id: Number(st.account), file_name: st.file, sheet_name: st.sheets[st.sheet].name, options: { amount_mode: st.mode, negative_is: st.negative, date_order: st.order }, rows: st.rows, confirm, override_reason, layout: confirm ? layoutNow() : undefined });
      if (r.saved) { state.dirty = false; toast('Bank statement imported'); location.hash = `#/bank/imports/${r.import_id}`; return; }
      st.result = r; draw(); $('#bkres', main)?.scrollIntoView({ behavior: 'smooth' });
    });
    const ck = $('#bkcheck', main);
    if (ck) ck.onclick = () => {
      const fields = BK_MODE_FIELDS[st.mode];
      if (!has('date')) return toast('Choose the column for the date', true);
      if (st.mode === 'SEPARATE' ? !has('debit') && !has('credit') : !has('amount')) return toast('Choose the column for the amount', true);
      if (st.mode === 'TYPE' && !has('type')) return toast('Choose the column that says debit or credit', true);
      if (!has('description') && !has('beneficiary') && !has('reference')) return toast('Choose the column for the description', true);
      const cols = fields.filter(has).map((k) => String(st.map[k]));
      if (new Set(cols).size !== cols.length) return toast('Each column can be used only once', true);
      st.rows = [];
      st.sheets[st.sheet].rows.forEach((row, i) => { if (i <= st.header || row.every((c) => !c)) return; const o = { row_number: i + 1 };
        for (const k of fields) if (has(k)) o[k] = String(row[Number(st.map[k])] ?? '').slice(0, 600); st.rows.push(o); });
      if (!st.rows.length) return toast('The file has no rows to import', true);
      if (st.rows.length > 8000) return toast('The file has too many rows (at most 8000). Split it into shorter periods.', true);
      check(ck, false);
    };
    $$('.bkskip', main).forEach((e) => { e.onchange = () => { st.rows[Number(e.dataset.i)].decision = e.checked ? 'skip' : undefined; }; });
    $$('.bkkeep', main).forEach((e) => { e.onchange = () => { st.rows[Number(e.dataset.i)].decision = e.checked ? 'keep' : undefined; }; });
    const again = $('#bkagain', main); if (again) again.onclick = () => check(again, false);
    const go = $('#bkgo', main);
    if (go) go.onclick = async () => {
      if (!await modal({ title: 'Import this statement?', body: `<div>${[['Will be imported', s.imported + s.duplicate_kept], ['Left out', s.duplicate + s.skipped + s.rejected]].map(([lab, n]) => `<span>${lab}</span>: <b data-noi18n>${n}</b>`).join(' · ')}</div><div class="muted" style="margin-top:8px">Importing only records what the bank already did. No payment is made and nothing is matched yet.</div>`, ok: 'Import' })) return;
      let reason;
      if (s.kept_existing) {
        reason = await modal({ title: 'Import lines that are already here?', body: `<div><b data-noi18n>${s.kept_existing}</b> <span>line(s) in this file are already in this account. Importing them again records the same bank movement twice.</span></div><div class="muted" style="margin-top:8px">Do this only when the bank really made the same payment twice. The reason is kept with the lines.</div>`, ok: 'Import anyway', okClass: 'danger', input: 'Reason' });
        if (!reason) return;
      }
      check(go, true, reason);
    };
  };
  draw();
}

async function BankImports(main, { id }) {
  if (id) {
    const i = await GET('/api/bank/imports/' + id);
    main.innerHTML = head('Bank statement import', `<span data-noi18n>${esc(i.file_name)} · ${esc(i.account_name)}</span> · ${fmtTime(i.imported_at)} · <span data-noi18n>${esc(i.by_name)}</span>`, `<a class="btn primary" href="#/bank?account_id=${i.account_id}">Go and match</a><a class="btn" href="#/bank/imports">Import history</a>` + exportBtns()) + `<div class="stack">
      <div class="tiles">${[['imported_count', 'Imported'], ['duplicate_count', 'Duplicates left out'], ['skipped_count', 'Skipped'], ['rejected_count', 'Rejected']].map(([k, lab]) => `<div class="card tile"><div class="v">${i[k]}</div><div class="l">${lab}</div></div>`).join('')}
        <div class="card tile money-t"><div class="v">${sar(i.debit_h)}</div><div class="l">Money out (SAR)</div></div><div class="card tile money-t"><div class="v">${sar(i.credit_h)}</div><div class="l">Money in (SAR)</div></div></div>
      <div class="card"><div class="tbl-wrap"><table class="t"><thead><tr><th>Row</th><th>Date</th><th>Description</th><th class="num">Out (SAR)</th><th class="num">In (SAR)</th><th>Result</th><th>Details</th></tr></thead><tbody>
        ${i.rows.map((r) => `<tr class="${r.line_id ? 'click' : ''}" ${r.line_id ? `data-href="#/bank/lines/${r.line_id}"` : ''}><td class="muted">${r.row_number}</td><td>${r.txn_date ? fmtDate(r.txn_date) : ''}</td><td data-noi18n>${esc((r.description || '').slice(0, 80))}</td>
          <td class="num">${r.direction === 'DEBIT' ? sar(r.amount_h) : ''}</td><td class="num">${r.direction === 'CREDIT' ? sar(r.amount_h) : ''}</td><td><span class="badge ${BK_OUTCOME[r.outcome][1]}">${BK_DONE[r.outcome]}</span></td>
          <td>${r.line_code ? `<span class="code" data-noi18n>${esc(r.line_code)}</span>` : ''}${r.message ? `<div class="muted" data-noi18n>${esc(r.message)}</div>` : ''}</td></tr>`).join('')}</tbody></table></div></div></div>`;
    clickRows(main);
    wireExport(main, `bank-import-${i.id}`, () => [{ name: 'Import', header: ['Row', 'Date', 'Description', 'Out SAR', 'In SAR', 'Result', 'Bank line', 'Details'], rows: i.rows.map((r) => [r.row_number, r.txn_date || '', r.description || '', r.direction === 'DEBIT' ? sarNum(r.amount_h) : '', r.direction === 'CREDIT' ? sarNum(r.amount_h) : '', BK_DONE[r.outcome], r.line_code || '', r.message || '']) }]);
    return;
  }
  const list = await GET('/api/bank/imports');
  main.innerHTML = head('Import history', 'Every bank statement file that was imported', bkNav('#/bank/imports')) + `<div class="card">${list.length ? `<div class="tbl-wrap"><table class="t"><thead><tr><th>When</th><th>File</th><th>Bank account</th><th>By</th><th>Dates</th><th class="num">Imported</th><th class="num">Duplicates left out</th><th class="num">Rejected</th></tr></thead><tbody>
    ${list.map((i) => `<tr class="click" data-href="#/bank/imports/${i.id}"><td>${fmtTime(i.imported_at)}</td><td data-noi18n>${esc(i.file_name)}</td><td data-noi18n>${esc(i.account_name)}</td><td data-noi18n>${esc(i.by_name)}</td><td data-noi18n>${i.date_from ? `${fmtDate(i.date_from)} – ${fmtDate(i.date_to)}` : ''}</td>
      <td class="num">${i.imported_count}</td><td class="num">${i.duplicate_count}</td><td class="num">${i.rejected_count}</td></tr>`).join('')}</tbody></table></div>` : '<div class="empty">No statement has been imported yet.</div>'}</div>`;
  clickRows(main);
}

// ───────────────────────── reconciliation ─────────────────────────
async function BankReconcile(main, _p, query) {
  const r = await GET('/api/bank/reconciliation?' + qs({ account_id: query.account_id || '', month: query.month || '' }));
  if (!r.account) { location.hash = '#/bank'; return; }
  const f = r.figures, c = r.closing;
  main.innerHTML = head('Bank Reconciliation', `<span data-noi18n>${esc(r.account.name)}</span> · ${monthName(r.month)}`, bkNav('#/bank/reconciliation') + exportBtns()) + `<div class="stack">
    ${filterForm('rf', `${r.accounts.length > 1 ? `<label class="f">Bank account<select class="input" name="account_id" data-noi18n>${r.accounts.map((a) => opt(a.id, a.name, r.account.id)).join('')}</select></label>` : `<input type="hidden" name="account_id" value="${r.account.id}">`}
      <label class="f">Month<input class="input" type="month" name="month" value="${esc(r.month)}" max="${r.today.slice(0, 7)}" required></label>`)}
    ${c ? `<div class="note"><b>This month is closed.</b> <span data-noi18n>${esc(c.by_name)} · ${fmtTime(c.closed_at)}${c.note ? ' · ' + esc(c.note) : ''}</span></div>` : ''}
    <div class="tiles">
      <div class="card tile money-t"><div class="v">${sar(f.debit_h)}</div><div class="l"><span>Money out on the statement (SAR)</span> · <span data-noi18n>${f.debit_count}</span></div></div>
      <div class="card tile money-t"><div class="v">${sar(f.matched_h)}</div><div class="l">Matched to payments (SAR)</div></div>
      <div class="card tile money-t"><div class="v">${sar(f.aside_h)}</div><div class="l">Set aside (SAR)</div></div>
      <a class="card tile money-t ${f.open_count ? 'hot' : ''}" href="#/bank?${qs({ account_id: r.account.id, view: 'TO_MATCH', from: r.month + '-01' })}"><div class="v">${sar(f.open_h)}</div><div class="l"><span>Still to match</span> · <span data-noi18n>${f.open_count}</span></div></a>
      <a class="card tile money-t ${f.open_in_count ? 'hot' : ''}" href="#/bank?${qs({ account_id: r.account.id, view: 'MONEY_IN', from: r.month + '-01' })}"><div class="v">${sar(f.open_in_h)}</div><div class="l"><span>Money in not in the books yet</span> · <span data-noi18n>${f.open_in_count}</span></div></a>
      <div class="card tile money-t ${r.not_at_bank.length ? 'hot' : ''}"><div class="v">${sar(r.not_at_bank_h)}</div><div class="l"><span>Recorded as paid, not on a statement</span> · <span data-noi18n>${r.not_at_bank.length}</span></div></div></div>
    ${!f.line_count ? '<div class="note warn">No bank lines in this month. Import the statement first.</div>' : ''}
    ${(r.can_close || r.can_reopen) ? `<div class="card card-b row no-print"><div class="grow muted">${r.can_close ? 'Every line of the month is matched or set aside. Closing locks the month so nothing in it can be changed.' : 'Reopen the month to change anything in it.'}</div>${r.can_close ? '<button class="btn primary" id="close">Close the month</button>' : '<button class="btn" id="reopen">Reopen the month</button>'}</div>`
      : !c && f.line_count ? `<div class="muted no-print">${f.open_count ? 'The month can be closed once every line is matched or set aside.' : f.open_in_count ? 'The month can be closed once every money-in line is booked to an account or matched to a customer.' : !r.month_over ? 'The month can be closed after it has ended.' : 'The CFO closes the month.'}</div>` : ''}
    <div class="card"><div class="card-b" style="padding-bottom:0"><h3 style="margin:0">On the statement, still to match</h3></div>${r.open.length ? `<div class="tbl-wrap"><table class="t"><thead><tr><th>Date</th><th>Bank line</th><th>Description</th><th>Reference</th><th class="num">Still to match (SAR)</th></tr></thead><tbody>
      ${r.open.map((l) => `<tr class="click" data-href="#/bank/lines/${l.id}"><td>${fmtDate(l.txn_date)}</td><td><b class="code" data-noi18n>${esc(l.code)}</b></td><td data-noi18n>${esc(l.description.slice(0, 90))}</td><td data-noi18n>${esc(l.reference || '')}</td><td class="num"><b>${sar(l.available_h)}</b></td></tr>`).join('')}</tbody></table></div>` : '<div class="empty">Nothing. Every line of this month is matched or set aside.</div>'}</div>
    ${r.open_in && r.open_in.length ? `<div class="card"><div class="card-b" style="padding-bottom:0"><h3 style="margin:0">Money in, not in the books yet</h3><div class="muted">Book each line to an account in Bank Lines to Book, or match it to a customer invoice.</div></div><div class="tbl-wrap"><table class="t"><thead><tr><th>Date</th><th>Bank line</th><th>Description</th><th>Reference</th><th class="num">Amount (SAR)</th></tr></thead><tbody>
      ${r.open_in.map((l) => `<tr class="click" data-href="#/bank/lines/${l.id}"><td>${fmtDate(l.txn_date)}</td><td><b class="code" data-noi18n>${esc(l.code)}</b></td><td data-noi18n>${esc(l.description.slice(0, 90))}</td><td data-noi18n>${esc(l.reference || '')}</td><td class="num"><b>${sar(l.available_h)}</b></td></tr>`).join('')}</tbody></table></div></div>` : ''}
    <div class="card"><div class="card-b" style="padding-bottom:0"><h3 style="margin:0">Recorded as paid, not on a statement</h3><div class="muted">Payments dated in this month that no bank line has been matched to. Cash payments are left out.</div></div>${r.not_at_bank.length ? `<div class="tbl-wrap"><table class="t"><thead><tr><th>Paid on</th><th>Due payment</th><th>Payment</th><th>Paid to</th><th>Reference</th><th class="num">Amount (SAR)</th></tr></thead><tbody>
      ${r.not_at_bank.map((p) => `<tr class="click" data-href="#/due-payments/${p.occurrence_id}"><td>${fmtDate(p.paid_date)}</td><td><b class="code" data-noi18n>${esc(p.code)}</b></td><td data-noi18n>${esc(p.name)}</td><td data-noi18n>${esc(p.payee || '')}</td><td data-noi18n>${esc(p.reference || '')}</td><td class="num"><b>${sar(p.amount_h)}</b></td></tr>`).join('')}</tbody></table></div>` : '<div class="empty">Nothing. Every payment recorded in this month is matched to a bank line.</div>'}</div>
    ${r.history.length ? `<div class="card card-b no-print"><h3 style="margin-top:0">Months closed before</h3>${r.history.map((h) => `<div class="muted"><a href="#/bank/reconciliation?${qs({ account_id: r.account.id, month: h.month })}">${monthName(h.month)}</a> — <span data-noi18n>${esc(h.by_name)} · ${fmtTime(h.closed_at)}</span>${h.reopened_at ? ` · <span>reopened</span> <span data-noi18n>${esc(h.reopened_by_name || '')} · ${fmtTime(h.reopened_at)} · ${esc(h.reopen_reason || '')}</span>` : ''}</div>`).join('')}</div>` : ''}</div>`;
  onFilter(main, 'rf', '#/bank/reconciliation');
  clickRows(main);
  wireExport(main, `bank-reconciliation-${r.month}`, () => [{ name: 'Summary', header: ['Bank account', 'Month', 'Money out SAR', 'Matched SAR', 'Set aside SAR', 'Still to match SAR', 'Recorded, not on a statement SAR', 'Closed'], rows: [[r.account.name, r.month, sarNum(f.debit_h), sarNum(f.matched_h), sarNum(f.aside_h), sarNum(f.open_h), sarNum(r.not_at_bank_h), c ? 'Yes' : 'No']] },
    { name: 'Still to match', header: ['Bank line', 'Date', 'Description', 'Reference', 'Still to match SAR'], rows: r.open.map((l) => [l.code, l.txn_date, l.description, l.reference || '', sarNum(l.available_h)]) },
    { name: 'Not on a statement', header: ['Due payment', 'Paid on', 'Payment', 'Paid to', 'Reference', 'Amount SAR'], rows: r.not_at_bank.map((p) => [p.code, p.paid_date, p.name, p.payee || '', p.reference || '', sarNum(p.amount_h)]) }]);
  const send = async (path, body, ok) => { try { await api('POST', path, { account_id: r.account.id, month: r.month, ...body }); toast(ok); router(); } catch (err) { toast(err.message, true); } };
  const cl = $('#close', main);
  if (cl) cl.onclick = async () => { if (await modal({ title: 'Close this month?', body: `<div>${r.not_at_bank.length ? `<div class="note warn" style="margin-bottom:8px"><span data-noi18n>${r.not_at_bank.length}</span> payment(s) recorded in this month are not on a statement. You can still close.</div>` : ''}After closing, no line of this month can be matched, set aside, voided or added until you reopen it.</div>`, ok: 'Close the month' })) send('/api/bank/reconciliation/close', {}, 'Month closed'); };
  const ro = $('#reopen', main);
  if (ro) ro.onclick = async () => { const reason = await modal({ title: 'Reopen this month?', body: 'The month can then be changed again, and must be closed again afterwards.', ok: 'Reopen', okClass: 'danger', input: 'Reason' }); if (reason) send('/api/bank/reconciliation/reopen', { reason }, 'Month reopened'); };
}

// ───────────────────────── bank accounts ─────────────────────────
async function BankAccounts(main) {
  const r = await GET('/api/bank/accounts');
  main.innerHTML = head('Bank Accounts', 'The accounts whose statements are imported here', bkNav('#/bank/accounts') + (r.can_edit ? '<button class="btn primary" id="baadd">Add a bank account</button>' : '')) + `<div class="stack">
    <div class="card">${r.accounts.length ? `<div class="tbl-wrap"><table class="t"><thead><tr><th>Name</th><th>Bank</th><th>Account ends in</th><th>Status</th><th class="num">Bank lines</th><th>Latest line</th>${r.can_edit ? '<th></th>' : ''}</tr></thead><tbody>
      ${r.accounts.map((a) => `<tr class="${a.active ? '' : 'muted'}"><td data-noi18n><b>${esc(a.name)}</b></td><td data-noi18n>${esc(a.bank_name || '')}</td><td data-noi18n>${a.last4 ? '…' + esc(a.last4) : ''}</td><td>${a.active ? '<span class="badge b-RECEIVED">Active</span>' : '<span class="badge b-DRAFT">Switched off</span>'}</td>
        <td class="num">${a.line_count}</td><td>${a.last_date ? fmtDate(a.last_date) : ''}</td>${r.can_edit ? `<td class="no-print"><button class="btn sm" data-edit="${a.id}">Edit</button></td>` : ''}</tr>`).join('')}</tbody></table></div>` : '<div class="empty">No bank account has been added yet.</div>'}</div>
    <div class="muted">${r.can_edit ? 'Only a name and the last 4 digits are kept — never the full account number or IBAN. An account with lines is switched off, not deleted.' : 'Bank accounts are managed by the CFO.'}</div></div>`;
  if (!r.can_edit) return;
  const edit = async (a) => {
    const val = await formModal({ title: a ? 'Edit bank account' : 'Add a bank account', fields: [{ name: 'name', label: 'Name', value: a?.name || '', required: true, attrs: 'maxlength="80"', placeholder: 'Main account' }, { name: 'bank_name', label: 'Bank', value: a?.bank_name || '', attrs: 'maxlength="80"' },
      { name: 'last4', label: 'Last 4 digits of the account', value: a?.last4 || '', attrs: 'maxlength="4" inputmode="numeric" pattern="[0-9]{4}"' }, ...(a ? [{ name: 'active', label: 'Status', options: [['1', 'Active'], ['0', 'Switched off']], value: String(a.active) }] : [])],
      save: (v) => api(a ? 'PUT' : 'POST', '/api/bank/accounts' + (a ? '/' + a.id : ''), { ...v, active: v.active === undefined ? undefined : v.active === '1' }) });
    if (val) { toast('Saved'); router(); }
  };
  $('#baadd', main).onclick = () => edit(null);
  $$('[data-edit]', main).forEach((b) => { b.onclick = () => edit(r.accounts.find((a) => String(a.id) === b.dataset.edit)); });
}
