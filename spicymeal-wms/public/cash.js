'use strict';
/* SpicyMeal ERP — cash collection: the cash collector takes each branch's till cash, counts it against what the cashiers
   reported at closing, and puts it in the bank every few days. The accountants, the CFO and the administrator see it too. */

async function CashCollect(main, _p, q) {
  const o = await GET('/api/cash?' + qs({ from: q.from || '', to: q.to || '' }));
  const rec = o.can.record, t = o.totals;
  const today = new Date(Date.now() + 3 * 3600e3).toISOString().slice(0, 10); // Riyadh
  const bankLabel = (b) => [b.name, b.bank_name, b.last4 ? `••${b.last4}` : ''].filter(Boolean).join(' · ');
  const diffCell = (d) => (d ? `<span class="${d < 0 ? 'neg' : ''}">${amt(d)}</span>` : '<span class="muted">—</span>');
  const waiting = o.waiting.map((w) => `<form class="card cc-recv" data-branch="${esc(w.lw_branch)}"><div class="card-h"><h2 data-noi18n>${esc(w.branch_name)}</h2>
      <span class="muted"><span>Cash reported by the cashiers</span>: <b data-noi18n>${sar(w.cash_h)}</b> · <span data-noi18n>${w.closings.length}</span> <span>closing(s)</span></span></div>
    <div class="tbl-wrap"><table class="t"><thead><tr>${rec ? '<th></th>' : ''}<th>Day</th><th>Till and cashier</th><th class="num">Cash reported</th></tr></thead><tbody>
      ${w.closings.map((c) => `<tr>${rec ? `<td><input type="checkbox" name="c" value="${esc(c.closing_id)}" data-h="${c.cash_h}" checked></td>` : ''}<td class="nowrap" data-noi18n>${fmtDate(c.business_date)}</td>
        <td><span data-noi18n>${esc(c.terminal || '')}</span>${c.cashier ? ` · <span data-noi18n>${esc(c.cashier)}</span>` : ''}<div class="muted" data-noi18n>${esc(c.closed_at || '')}</div></td><td class="num">${amt(c.cash_h)}</td></tr>`).join('')}</tbody></table></div>
    ${rec ? `<div class="card-b stack"><div class="form-grid">
        <label class="f">Cash you counted (SAR)<input class="input" name="counted" inputmode="decimal" required></label>
        <label class="f">Day received<input class="input" type="date" name="received_on" value="${today}" max="${today}" required></label>
        <label class="f wide">Note (needed when the count differs)<input class="input" name="note" maxlength="500"></label></div>
      <div class="row"><span class="muted"><span>Chosen</span>: <b data-noi18n class="cc-sum">${sar(w.cash_h)}</b></span><div class="grow"></div><button class="btn primary">Record cash received</button></div></div>` : ''}</form>`).join('');
  const held = o.held.length ? `<form class="card" id="cc-dep"><div class="card-h"><h2>Cash you hold</h2><span class="muted">Received from the branches and not in the bank yet. Choose what goes into one deposit.</span></div>
    <div class="tbl-wrap"><table class="t"><thead><tr>${rec ? '<th></th>' : ''}<th>Received</th><th>Branch</th><th>Business days</th><th class="num">Counted</th><th class="num">Short / over</th></tr></thead><tbody>
      ${o.held.map((h) => `<tr>${rec ? `<td><input type="checkbox" name="h" value="${h.id}" data-h="${h.counted_h}" checked></td>` : ''}<td class="nowrap" data-noi18n>${fmtDate(h.received_on)}</td><td data-noi18n>${esc(h.branch_name)}</td>
        <td class="nowrap" data-noi18n>${fmtDate(h.day_from)}${h.day_to !== h.day_from ? ` – ${fmtDate(h.day_to)}` : ''}</td><td class="num">${amt(h.counted_h)}</td><td class="num">${diffCell(h.diff_h)}</td></tr>`).join('')}</tbody></table></div>
    ${rec ? (o.banks.length ? `<div class="card-b stack"><div class="form-grid">
        <label class="f">Bank account<select class="input" name="bank_account_id" required data-noi18n>${o.banks.map((b) => opt(b.id, bankLabel(b))).join('')}</select></label>
        <label class="f">Deposit day<input class="input" type="date" name="deposit_date" value="${today}" max="${today}" required></label>
        <label class="f">Deposit slip number<input class="input" name="slip_no" maxlength="60" required></label>
        <label class="f">Amount on the slip (SAR)<input class="input" name="amount" inputmode="decimal" required></label></div>
      <div class="row"><span class="muted"><span>Chosen</span>: <b data-noi18n class="cc-sum">${sar(t.held_h)}</b></span><div class="grow"></div><button class="btn primary">Record bank deposit</button></div></div>`
      : '<div class="card-b note warn">No bank account is set up yet. Ask accounts to add the bank account under Bank Statement.</div>') : ''}</form>` : '';
  const hist = o.handovers.length ? `<div class="tbl-wrap"><table class="t"><thead><tr><th>Received</th><th>Branch</th><th>Business days</th><th class="num">Reported</th><th class="num">Counted</th><th class="num">Short / over</th><th>Note</th><th>Deposit</th><th>By</th>${rec ? '<th></th>' : ''}</tr></thead><tbody>
    ${o.handovers.map((h) => `<tr class="${h.diff_h < 0 ? 'warnrow' : ''}"><td class="nowrap" data-noi18n>${fmtDate(h.received_on)}</td><td data-noi18n>${esc(h.branch_name)}</td><td class="nowrap" data-noi18n>${fmtDate(h.day_from)}${h.day_to !== h.day_from ? ` – ${fmtDate(h.day_to)}` : ''} · ${h.closings}</td>
      <td class="num">${amt(h.expected_h)}</td><td class="num">${amt(h.counted_h)}</td><td class="num">${diffCell(h.diff_h)}</td><td data-noi18n>${esc(h.note || '')}</td>
      <td>${h.deposit_id ? `<span data-noi18n>${fmtDate(h.deposit_date)} · ${esc(h.slip_no || '')}</span>` : '<span class="badge">Held</span>'}</td><td data-noi18n>${esc(h.by_name || '')}</td>
      ${rec ? `<td>${h.deposit_id ? '' : `<button class="btn sm ghost" data-undo-h="${h.id}">Take back</button>`}</td>` : ''}</tr>`).join('')}</tbody></table></div>` : '<div class="empty">No cash received in this period.</div>';
  const deps = o.deposits.length ? `<div class="tbl-wrap"><table class="t"><thead><tr><th>Deposit day</th><th>Bank account</th><th>Slip</th><th class="num">Amount</th><th class="num">Handovers</th><th>By</th>${rec ? '<th></th>' : ''}</tr></thead><tbody>
    ${o.deposits.map((d) => `<tr><td class="nowrap" data-noi18n>${fmtDate(d.deposit_date)}</td><td data-noi18n>${esc(bankLabel({ name: d.bank_name, bank_name: d.bank, last4: d.last4 }))}</td><td data-noi18n>${esc(d.slip_no || '')}</td>
      <td class="num"><b>${amt(d.amount_h)}</b></td><td class="num" data-noi18n>${d.handovers}</td><td data-noi18n>${esc(d.by_name || '')}</td>${rec ? `<td><button class="btn sm ghost" data-undo-d="${d.id}">Take back</button></td>` : ''}</tr>`).join('')}</tbody></table></div>` : '<div class="empty">No deposits in this period.</div>';
  // LazyWait changed a closing after its cash was collected: shown whatever the period, until it is accepted
  const changed = o.changed?.length ? `<div class="card"><div class="card-h"><h2>Changed in LazyWait after collection</h2></div>
    <div class="card-b muted">The cash of these closings was collected against the old figure. If the new figure is right, use it: the difference then shows as short or over.</div>
    <div class="tbl-wrap"><table class="t"><thead><tr><th>Day</th><th>Branch</th><th>Till and cashier</th><th>Received</th><th class="num">Reported then</th><th class="num">Reported now</th><th class="num">Difference</th>${o.can.accept ? '<th></th>' : ''}</tr></thead><tbody>
      ${o.changed.map((c) => `<tr><td class="nowrap" data-noi18n>${fmtDate(c.business_date)}</td><td data-noi18n>${esc(c.branch_name)}</td><td data-noi18n>${esc([c.terminal, c.cashier].filter(Boolean).join(' · '))}</td><td class="nowrap" data-noi18n>${fmtDate(c.received_on)}</td>
        <td class="num">${amt(c.was_h)}</td><td class="num">${amt(c.now_h)}</td><td class="num"><b>${amt(c.diff_h)}</b></td>${o.can.accept ? `<td><button class="btn sm" data-accept="${esc(c.closing_id)}">Use the new figure</button></td>` : ''}</tr>`).join('')}</tbody></table></div></div>` : '';
  main.innerHTML = head('Cash Collection', 'Each branch’s till cash: counted against what the cashiers reported, then deposited in the bank', '') + `<div class="stack">
    <div class="tiles"><div class="card tile money-t ${t.waiting_h ? 'hot' : ''}"><div class="v">${sar(t.waiting_h)}</div><div class="l">Cash still at the branches (SAR)</div></div>
      <div class="card tile money-t"><div class="v">${sar(t.held_h)}</div><div class="l">Cash held, not in the bank yet (SAR)</div></div>
      <div class="card tile money-t ${t.short_h ? 'hot' : ''}"><div class="v">${sar(-t.short_h)}</div><div class="l">Short against the closings (SAR)</div></div>
      <div class="card tile money-t"><div class="v">${sar(t.deposited_h)}</div><div class="l">Deposited in this period (SAR)</div></div></div>
    ${changed}
    <h3 style="margin:12px 0 0">Cash still at the branches</h3>
    ${waiting || '<div class="card"><div class="empty">Every till closing’s cash has been received.</div></div>'}
    ${held}
    <form class="card card-b no-print" id="cc-f"><div class="form-grid"><label class="f">From<input class="input" type="date" name="from" value="${esc(o.from)}" required></label><label class="f">To<input class="input" type="date" name="to" value="${esc(o.to)}" required></label></div>
      <div class="row"><div class="grow"></div><button class="btn">Show</button></div></form>
    <div class="card"><div class="card-h"><h2>Cash received</h2></div>${hist}</div>
    <div class="card"><div class="card-h"><h2>Bank deposits</h2></div>${deps}</div>
    <div class="muted"><span>The cash a closing hands over is what the cashier counted at closing. Till closings come in with the daily LazyWait sales.</span></div></div>`;
  const sumOf = (form, name) => [...form.querySelectorAll(`input[name="${name}"]:checked`)].reduce((s, x) => s + Number(x.dataset.h), 0);
  const route = location.hash.split('?')[0];
  for (const f of main.querySelectorAll('form.cc-recv')) {
    if (!rec) continue;
    f.onchange = () => { $('.cc-sum', f).textContent = sar(sumOf(f, 'c')); };
    f.onsubmit = (e) => { e.preventDefault(); const b = $('button', f); busy(b, async () => {
      const ids = [...f.querySelectorAll('input[name="c"]:checked')].map((x) => x.value);
      await api('POST', '/api/cash/handovers', { closing_ids: ids, counted: f.elements.counted.value, received_on: f.elements.received_on.value, note: f.elements.note.value });
      toast('Cash received recorded'); router(); }); };
  }
  const dep = $('#cc-dep', main);
  if (dep && rec && dep.elements.slip_no) {
    dep.onchange = () => { $('.cc-sum', dep).textContent = sar(sumOf(dep, 'h')); };
    dep.onsubmit = (e) => { e.preventDefault(); const b = $('button', dep); busy(b, async () => {
      const ids = [...dep.querySelectorAll('input[name="h"]:checked')].map((x) => Number(x.value));
      await api('POST', '/api/cash/deposits', { handover_ids: ids, bank_account_id: dep.elements.bank_account_id.value, deposit_date: dep.elements.deposit_date.value, slip_no: dep.elements.slip_no.value, amount: dep.elements.amount.value });
      toast('Bank deposit recorded'); router(); }); };
  }
  $('#cc-f', main).onsubmit = (e) => { e.preventDefault(); const v = Object.fromEntries(new FormData(e.target)); location.hash = `${route}?${qs(v)}`; };
  main.onclick = async (e) => {
    const ac = e.target.closest('button[data-accept]');
    if (ac) {
      if (!await modal({ title: 'Use the new figure?', body: 'The cash received is then compared with what LazyWait says now.', ok: 'Use the new figure' })) return;
      return busy(ac, async () => { await api('POST', `/api/cash/closings/${encodeURIComponent(ac.dataset.accept)}/accept`); toast('Saved'); router(); });
    }
    const b = e.target.closest('button[data-undo-h],button[data-undo-d]');
    if (!b) return;
    const h = b.dataset.undoH;
    if (!await modal({ title: h ? 'Take back this cash received?' : 'Take back this deposit?', body: h ? 'Its closings go back to “Cash still at the branches”.' : 'Its cash goes back to “Cash you hold”.', ok: 'Take back', okClass: 'danger' })) return;
    busy(b, async () => { await api('POST', h ? `/api/cash/handovers/${h}/undo` : `/api/cash/deposits/${b.dataset.undoD}/undo`); toast('Taken back'); router(); });
  };
}
