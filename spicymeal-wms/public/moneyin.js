'use strict';
/* SpicyMeal ERP — Money Received: for one month, each way customers pay, from the sale to the bank: what was sold, the fees, what should
   arrive and what reached the bank. The server works it all out (src/moneyin.js); here a person only says whose money a bank line is.
   Helpers: finance.js (sar, formModal, opt, filterForm…), hr.js (hrCard, hrTable), ledger.js (amt), locate.js (locMonth, locRate). */

const MI_CHANNEL = { ANB: 'ANB card machines', HALA: 'Hala card machines', MOYASAR: 'LazyWait app (Moyasar)', LOCATE: 'Locate', CASH: 'Cash', NONE: 'Not sales money' };
const MI_LINK = { ANB: '#/lazywait?tab=cards', HALA: '#/lazywait?tab=cards', MOYASAR: '#/lazywait?tab=app', LOCATE: '#/locate', CASH: '#/cash' };
const MI_STATE = { AT_BANK: ['At the bank', 'b-DONE'], NOT_SEEN: ['Not seen at the bank', 'b-REJECTED'], NO_STATEMENT: ['No bank statement yet', ''] };
const MI_BY = { TRANSFER: 'Same amount as a transfer', HAND: 'Placed by hand', WORDS: 'Placed by its words', BANK: 'ANB’s own wording for its card machines' };
const miDay = (d) => `<span data-noi18n>${d ? fmtDate(String(d).slice(0, 10)) : '—'}</span>`;
const miSar = (h) => `<span data-noi18n>${sar(h)}</span>`;
const miChannels = () => Object.entries(MI_CHANNEL);

/** The short remarks under a channel: [text, amount or null, warn]. */
function miNotes(r) {
  const out = [], add = (text, h = null, warn = false) => out.push(`<div class="${warn ? 'neg' : 'muted'}"><span>${text}</span>${h === null ? '' : `: ${miSar(h)}`}</div>`);
  const none = { ANB: 'The bank’s card machine report is not here for this month', HALA: 'Hala’s statement is not here for this month', MOYASAR: 'Moyasar’s files are not here for this month', LOCATE: 'Locate’s invoices are not here for this month', CASH: 'No till closings in this month' };
  if (r.sold_h === null) add(none[r.channel], null, !!r.tills_h);
  if (r.channel === 'ANB' && r.sold_h !== null) {
    if (r.fee_bp === null && !r.taken_h) add('The bank’s fee is not known, so “should arrive” is before the fee');
    if (r.fee_bp === null && r.taken_h) add('Fees as the bank took them on the statement', r.taken_h);
    if (r.fee_bp !== null && r.taken_h) add('Fees the bank took in lines of their own', r.taken_h);
    if (r.banked_h === null) add('No bank lines are placed here yet. Place them below.', null, true);
  }
  if (r.channel === 'HALA') {
    if (r.held_h !== null) out.push(`<div class="${r.held_h > 0 ? 'neg' : 'muted'}"><span>Still in our Hala account on</span> ${miDay(r.held_at)}: ${miSar(r.held_h)}</div>`);
    if (r.unseen_h) add('Transferred by Hala, not seen at the bank', r.unseen_h, r.late);
  }
  if (r.channel === 'MOYASAR' && r.unseen_h) add('Transferred by Moyasar, not seen at the bank', r.unseen_h, r.late);
  if (r.channel === 'LOCATE' && r.sold_h !== null) {
    out.push(`<div class="muted"><span>Branches with an invoice</span>: <span data-noi18n>${r.branches}</span></div>`);
    if (r.unseen_h) add('Transferred by Locate, not seen at the bank', r.unseen_h, r.late);
    if (Math.abs(r.not_sent_h) > 100) add('Not transferred by Locate, by its own invoices', r.not_sent_h, r.not_sent_h > 0);
  }
  if (r.channel === 'CASH' && r.sold_h !== null) {
    if (r.at_branch_h) add('Still at the branches', r.at_branch_h);
    if (r.collector_h) add('With the cash collector', r.collector_h);
    if (r.unseen_h) add('Deposited, not seen at the bank', r.unseen_h, r.late);
    if (r.diff_h) add(r.diff_h < 0 ? 'Short when the collector counted it' : 'Over when the collector counted it', Math.abs(r.diff_h), r.diff_h < 0);
  }
  if (r.loose_h) add('Also reached the bank, but fits no transfer here', r.loose_h, true);
  if (r.up_to && r.channel !== 'CASH') out.push(`<div class="muted"><span>Files here up to</span> ${miDay(r.up_to)}</div>`);
  return out.join('');
}

async function MoneyReceived(main, _p, q) {
  const o = await GET('/api/money-received?' + qs({ month: q.month || '' }));
  const t = o.totals, view = q.lines === 'placed' ? 'placed' : 'open', list = o[view];
  const hala = o.rows.some((r) => r.channel === 'HALA');
  const gap = (r) => {
    const a = r.against;
    return a ? `<div class="muted">${miDay(a.from)} – ${miDay(a.to)}: ${Math.abs(a.diff_h) <= 100 ? '<span>Same</span>' : `<span>${a.diff_h < 0 ? 'Provider has less' : 'Provider has more'}</span> ${miSar(Math.abs(a.diff_h))}`}</div>` : '';
  };
  const tile = (h, l, hot) => `<div class="card tile money-t ${hot ? 'hot' : ''}"><div class="v">${sar(h)}</div><div class="l">${l}</div></div>`;
  const lastDay = o.statements.filter((a) => a.last), noLines = o.statements.filter((a) => !a.last);
  const account = (a) => `<span data-noi18n>${esc(a.name)}${a.last4 ? ` ••${esc(a.last4)}` : ''}</span>`;
  main.innerHTML = head('Money Received', 'Each way customers pay, from the sale to the bank: what was sold, the fees, what should arrive and what reached the bank', exportBtns()) + `<div class="stack">
    ${filterForm('mif', `<label class="f">Month<input class="input" type="month" name="month" value="${esc(o.month)}" required></label>`)}
    <div class="tiles">${tile(t.sold_h, 'Paid by customers (SAR)')}${tile(t.fees_h, 'Fees we know of (SAR)')}${tile(t.expected_h, 'Should arrive (SAR)')}${tile(t.banked_h, 'Reached the bank (SAR)')}${tile(t.left_h, 'Still to arrive (SAR)', t.left_h > 100)}</div>
    ${lastDay.length ? `<div class="muted"><span>Bank statements here up to</span>: ${lastDay.map((a) => `${account(a)} ${miDay(a.last)}`).join(' · ')}</div>${noLines.length ? `<div class="muted"><span>No bank statement yet</span>: ${noLines.map(account).join(' · ')}</div>` : ''}`
    : '<div class="note warn"><span>No bank statement has been brought in, so nothing can be seen at the bank yet.</span> <a href="#/bank/import">Import a statement</a></div>'}
    ${!o.tills.n ? '<div class="note"><span>There are no till closings from LazyWait for this month, so there is nothing to compare the providers with.</span></div>'
    : `<div class="muted"><span>Till closings here</span>: ${miDay(o.tills.first)} – ${miDay(o.tills.last)}</div>`}
    ${hrCard(`<span>From the sale to the bank</span> · ${locMonth(o.month)}`, hrTable(['Paid by', 'On the tills', 'Paid by customers', 'Fees', 'Should arrive', 'Reached the bank', 'Still to arrive'],
      o.rows.map((r) => `<tr><td style="min-width:230px"><a href="${MI_LINK[r.channel]}${r.channel === 'LOCATE' ? `?month=${o.month}` : r.channel === 'CASH' ? '' : `&from=${o.from}&to=${o.to}`}"><b>${MI_CHANNEL[r.channel]}</b></a>${miNotes(r)}</td>
        <td class="num">${r.channel === 'HALA' ? '<span class="muted">Counted with ANB</span>' : `${amt(r.tills_h)}${r.channel === 'ANB' && hala ? '<div class="muted">ANB and Hala together</div>' : ''}${gap(r)}`}</td>
        <td class="num">${amt(r.sold_h)}</td><td class="num">${amt(r.fees_h)}${r.fees_h && r.sold_h > 0 ? `<div class="muted">${locRate(Math.round((r.fees_h * 10000) / r.sold_h))}</div>` : ''}</td>
        <td class="num">${amt(r.expected_h)}</td><td class="num">${amt(r.banked_h)}</td><td class="num"><b>${amt(r.left_h)}</b></td></tr>`)))}
    ${hrCard('Bank lines and whose money they are', `<div class="card-b muted">Money in on the statement that is not yet known to be from one of the providers. Say once which words are always in a provider’s lines, and the next ones are placed by themselves.</div>
      ${hrTable(['Date', 'Bank account', 'What the bank wrote', 'Amount', 'Whose money', ''], list.rows.map((l) => `<tr><td class="nowrap">${miDay(l.txn_date)}</td><td data-noi18n>${esc(l.account_name)}</td><td data-noi18n style="overflow-wrap:anywhere">${esc(l.description)}${l.reference ? `<div class="muted">${esc(l.reference)}</div>` : ''}</td>
        <td class="num">${amt(l.direction === 'DEBIT' ? -l.amount_h : l.amount_h)}</td>
        <td>${l.channel ? `${MI_CHANNEL[l.channel]}<div class="muted">${MI_BY[l.by]}</div>` : l.hint ? `<span class="muted">Probably</span> <span>${MI_CHANNEL[l.hint.channel]}</span>` : '<span class="muted">Not known</span>'}</td>
        <td class="no-print">${l.by === 'TRANSFER' || l.direction === 'DEBIT' ? '' : `<button class="btn sm" data-place="${l.id}">${l.channel ? 'Change' : 'Say whose it is'}</button>`}</td></tr>`),
    view === 'open' ? 'Every line of money in is placed.' : 'No lines are placed yet.')}
      ${list.n > list.rows.length ? `<div class="card-b muted"><span>Only the first lines are shown. In all</span>: <span data-noi18n>${list.n}</span></div>` : ''}`,
    `<div class="seg no-print"><a class="${view === 'open' ? 'on' : ''}" href="#/money-received?${qs({ month: o.month })}"><span>To place</span> <span data-noi18n>(${o.open.n})</span></a><a class="${view === 'placed' ? 'on' : ''}" href="#/money-received?${qs({ month: o.month, lines: 'placed' })}"><span>Already placed</span> <span data-noi18n>(${o.placed.n})</span></a></div>`)}
    ${hrCard('What the providers and the cash collector sent', hrTable(['Date', 'From', 'Number', 'Amount', 'At the bank'], o.transfers.map((p) => `<tr><td class="nowrap">${p.day ? miDay(p.day) : locMonth(p.period)}</td><td>${MI_CHANNEL[p.channel]}${p.branch_name ? ` · ${p.invoice_id ? `<a href="#/locate/${p.invoice_id}">${locName(p.branch_name)}</a>` : locName(p.branch_name)}` : ''}</td>
      <td data-noi18n>${esc(p.ref || '')}</td><td class="num">${amt(p.amount_h)}</td><td><span class="badge ${MI_STATE[p.state][1]}">${MI_STATE[p.state][0]}</span>${p.bank ? ` ${miDay(p.bank.date)} <span class="muted" data-noi18n>${esc(p.bank.account)}</span>` : ''}</td></tr>`),
    'No transfers are known for this month.'))}
    ${hrCard('Words that place a line', hrTable(['Words in the line', 'Whose money', 'Kind', 'Added by', ''], o.rules.map((r) => `<tr><td data-noi18n>${esc(r.words)}</td><td>${MI_CHANNEL[r.channel]}</td><td>${r.direction === 'DEBIT' ? 'Fee taken out' : 'Money in'}</td><td data-noi18n>${esc(r.by_name)}</td><td class="no-print"><button class="btn sm ghost" data-gone="${r.id}">Remove</button></td></tr>`),
      'No words saved yet.'), `<button class="btn sm no-print" id="miwords">Add words</button>`)}
    ${hrCard('The bank’s fee on ANB card machines', `<div class="card-b row"><span>${o.fee_bp === null ? 'Not known. The bank’s card machine report does not show it.' : `${locRate(o.fee_bp)} <span>of card sales, VAT included</span>`}</span><div class="grow"></div>${o.can.fee ? '<button class="btn sm no-print" id="mifee">Set the fee</button>' : ''}</div>`)}
    <div class="muted"><span>ANB’s own card machine lines are placed by themselves.</span> <span>A transfer has reached the bank when a statement line of the same amount follows it within ten days.</span> <span>It is marked as not seen only when the statements of all our accounts have gone past that day.</span> <span>Card machine money of a month is looked for from the 2nd to the 1st of the next month, because the tills settle after midnight.</span> <span>Nothing here is booked into the books.</span></div></div>`;

  onFilter(main, 'mif', '#/money-received');
  const num = (h) => (h === null ? '' : sarNum(h));
  wireExport(main, `money-received-${o.month}`, () => [{ name: 'From sale to bank', header: ['Paid by', 'On the tills SAR', 'Paid by customers SAR', 'Fees SAR', 'Should arrive SAR', 'Reached the bank SAR', 'Still to arrive SAR'],
    rows: o.rows.map((r) => [MI_CHANNEL[r.channel], num(r.tills_h), num(r.sold_h), num(r.fees_h), num(r.expected_h), num(r.banked_h), num(r.left_h)]) },
  { name: 'Transfers', header: ['Day or month', 'From', 'Branch', 'Number', 'Amount SAR', 'At the bank', 'Bank day', 'Bank account'], rows: o.transfers.map((p) => [p.day || p.period, MI_CHANNEL[p.channel], p.branch_name || '', p.ref || '', sarNum(p.amount_h), MI_STATE[p.state][0], p.bank?.date || '', p.bank?.account || '']) },
  { name: 'Lines to place', header: ['Day', 'Bank account', 'What the bank wrote', 'Reference', 'Amount SAR'], rows: o.open.rows.map((l) => [l.txn_date, l.account_name, l.description, l.reference || '', sarNum(l.amount_h)]) }]);

  $$('[data-place]', main).forEach((b) => { b.onclick = async () => {
    const l = list.rows.find((x) => String(x.id) === b.dataset.place);
    const v = await formModal({ title: 'Whose money is this?', ok: 'Save', note: `<p data-noi18n>${esc(l.description)} · ${sar(l.amount_h)}</p>`, fields: [
      { name: 'channel', label: 'Whose money', options: [['', 'Not known'], ...miChannels()], value: l.channel || l.hint?.channel || '' },
      { name: 'words', label: 'Place every line that has these words (empty: only this line)', value: l.channel ? '' : l.hint?.words || '', attrs: 'maxlength="80"', full: true }],
      save: (x) => api('PUT', `/api/money-received/lines/${l.id}`, x) });
    if (v) { toast('Saved'); router(); }
  }; });
  $('#miwords', main).onclick = async () => {
    const v = await formModal({ title: 'Add words', ok: 'Save', note: '<p class="muted">Copy words from the bank statement that are always in this provider’s lines and in no others.</p>', fields: [
      { name: 'words', label: 'Words in the line', required: true, attrs: 'maxlength="80"' }, { name: 'channel', label: 'Whose money', options: miChannels(), required: true },
      { name: 'direction', label: 'Kind', options: [['CREDIT', 'Money in'], ['DEBIT', 'Fee taken out (ANB card machines only)']] }], save: (x) => api('POST', '/api/money-received/words', x) });
    if (v) { toast('Saved'); router(); }
  };
  $$('[data-gone]', main).forEach((b) => { b.onclick = async () => {
    if (!await modal({ title: 'Remove these words?', body: 'Lines placed by them go back to the lines to place.', ok: 'Remove', okClass: 'danger' })) return;
    try { await api('POST', `/api/money-received/words/${b.dataset.gone}/remove`); toast('Removed'); router(); } catch (e) { toast(e.message, true); }
  }; });
  if (o.can.fee) $('#mifee', main).onclick = async () => {
    const v = await formModal({ title: 'The bank’s fee on ANB card machines', ok: 'Save', note: '<p class="muted">From the agreement with the bank. It is used for every month shown here.</p>', fields: [
      { name: 'percent', label: 'Fee, % of card sales with VAT on it (empty: not known)', value: o.fee_bp === null ? '' : o.fee_bp / 100, attrs: 'inputmode="decimal"' }], save: (x) => api('PUT', '/api/money-received/fee', x) });
    if (v) { toast('Saved'); router(); }
  };
}
