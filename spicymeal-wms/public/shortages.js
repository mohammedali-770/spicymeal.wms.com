'use strict';
/* SpicyMeal ERP — short deliveries: the warehouse or factory manager says why an item arrived short. */

const SHORT_REASON = { LOADING: 'Loading mistake', DRIVER: 'Driver', DAMAGED: 'Damaged', COUNTING: 'Counting mistake' };
// Under an item on the order page: the reason it arrived short, for the branch, the managers and accounts.
const shortWhy = (l) => (l.short_reason ? `<div class="muted"><span>Arrived short:</span> <b>${SHORT_REASON[l.short_reason]}</b>${l.short_note ? ` · <span data-noi18n>${esc(l.short_note)}</span>` : ''}</div>` : '');

// Who bears the cost (src/shortreasons.js): loading and driver mistakes cost the warehouse or factory, the rest the branch.
const SHORT_PAID = { DEPARTMENT: 'Warehouse or factory pays', BRANCH: 'Branch pays' };
const shortLabel = (k) => SHORT_REASON[k] || 'No reason yet';
// On the Losses page: what short deliveries cost in the period, by reason and by branch.
function shortCosts(s) {
  const money = (x) => `${sar(x.value_h)}${x.unpriced ? ' <span class="muted">(no cost)</span>' : ''}`;
  const none = '<tr><td colspan="4" class="empty">No short deliveries in this period.</td></tr>';
  return `<div class="card" id="short-costs"><div class="card-h"><h2>Short deliveries by reason</h2></div>
    <div class="card-b summary"><div><div class="k">Short deliveries, at cost</div><div class="v">SAR ${sar(s.value_h)}</div></div><div><div class="k">Warehouse or factory pays</div><div class="v">SAR ${sar(s.department_h)}</div></div><div><div class="k">Branch pays</div><div class="v">SAR ${sar(s.branch_h)}</div></div></div>
    <div class="tbl-wrap"><table class="t"><thead><tr><th>Reason</th><th>Who pays</th><th class="num">Quantity</th><th class="num">Value SAR</th></tr></thead><tbody>
    ${s.by_reason.map((x) => `<tr><td>${shortLabel(x.key)}</td><td>${SHORT_PAID[x.paid_by]}</td><td class="num">${n0(x.quantity)}</td><td class="num">${money(x)}</td></tr>`).join('') || none}</tbody></table></div>
    <div class="card-b muted">Loading mistakes and the driver cost the warehouse or factory that sent the goods. Damaged goods, counting mistakes and items without a reason cost the branch.</div></div>
    ${s.by_branch.length ? `<div class="card"><div class="card-h"><h2>Short deliveries by branch</h2></div><div class="tbl-wrap"><table class="t"><thead><tr><th>Branch</th><th class="num">Quantity</th><th class="num">Value SAR</th></tr></thead><tbody>
    ${s.by_branch.map((x) => `<tr><td data-noi18n>${esc(x.label)}</td><td class="num">${n0(x.quantity)}</td><td class="num">${money(x)}</td></tr>`).join('')}</tbody></table></div></div>` : ''}`;
}

async function ShortDeliveries(main) {
  const d = await GET('/api/short-deliveries');
  const orders = new Map();
  for (const r of d.waiting) { if (!orders.has(r.order_id)) orders.set(r.order_id, []); orders.get(r.order_id).push(r); }
  const pick = (v = '') => opt('', 'Choose the reason ▾', v) + Object.entries(SHORT_REASON).map(([k, l]) => opt(k, l, v)).join('');
  const card = ([oid, ls]) => `<form class="card" data-order="${oid}"><div class="card-h"><h2 data-noi18n>${esc(ls[0].branch_name)} · ${fmtDate(ls[0].order_date)}</h2><a class="btn sm" href="#/orders/${oid}">Open the order</a></div>
    ${ls[0].receiving_notes ? `<div class="card-b"><b>Receiving note:</b> <span data-noi18n>${esc(ls[0].receiving_notes)}</span></div>` : ''}
    <div class="tbl-wrap"><table class="t"><thead><tr><th>Item</th><th class="num">Sent</th><th class="num">Received</th><th class="num">Missing</th><th>Driver</th><th>Reason</th><th>Note (optional)</th></tr></thead><tbody>
    ${ls.map((r) => `<tr data-id="${r.item_id}"><td>${itemCell(r)}<span class="code">${esc(r.item_code)}</span></td><td class="num">${n0(r.sent)}</td><td class="num">${n0(r.received)}</td><td class="num neg"><b>${n0(r.sent - r.received)}</b></td>
      <td data-noi18n>${esc(r.driver_name || '—')}</td><td><select class="input" data-why aria-label="Reason">${pick()}</select></td><td><input class="input" data-note maxlength="300" aria-label="Note (optional)"></td></tr>`).join('')}</tbody></table></div>
    <div class="card-b row"><span class="grow"></span><button class="btn primary">Save the reasons</button></div></form>`;
  main.innerHTML = head('Short Deliveries', 'Items a branch received less of than you sent. Say why each one arrived short.') + `<div class="stack">
    ${orders.size ? [...orders].map(card).join('') : '<div class="card empty">Every short delivery has a reason.</div>'}
    <div class="card"><div class="card-h"><h2>Reasons in the last ${d.days} days</h2></div><div class="card-b summary">${d.by_reason.map((g) => `<div><div class="k">${SHORT_REASON[g.reason]}</div><div class="v">${n0(g.units)}</div><div class="muted">${g.items} item${g.items === 1 ? '' : 's'}</div><div>SAR ${sar(g.value_h)}</div><div class="muted">${SHORT_PAID[g.paid_by]}</div></div>`).join('')}</div>
    ${d.explained.length ? `<div class="tbl-wrap"><table class="t"><thead><tr><th>Date</th><th>Branch</th><th>Item</th><th class="num">Missing</th><th class="num">Value SAR</th><th>Driver</th><th>Reason</th><th>By</th><th></th></tr></thead><tbody>
      ${d.explained.map((r) => `<tr><td>${fmtDate(r.order_date)}</td><td data-noi18n>${esc(r.branch_name)}</td><td><span class="code">${esc(r.item_code)}</span> ${esc(r.item_name)}</td><td class="num neg">${n0(r.sent - r.received)}</td><td class="num">${r.value_h == null ? '—' : sar(r.value_h)}</td><td data-noi18n>${esc(r.driver_name || '—')}</td>
        <td>${SHORT_REASON[r.reason]}${r.note ? `<div class="muted" data-noi18n>${esc(r.note)}</div>` : ''}</td><td class="muted" data-noi18n>${esc(r.decided_by_name || '')}</td><td><button class="btn sm" data-fix="${r.id}">Change</button></td></tr>`).join('')}</tbody></table></div>` : ''}</div></div>`;
  main.addEventListener('submit', async (e) => {
    const form = e.target.closest('[data-order]'); if (!form) return;
    e.preventDefault();
    // some items can be saved now and the others later
    const reasons = $$('tr[data-id]', form).map((tr) => ({ item_id: Number(tr.dataset.id), reason: $('[data-why]', tr).value, note: $('[data-note]', tr).value })).filter((r) => r.reason);
    if (!reasons.length) return toast('Choose a reason', true);
    await busy($('button.primary', form), async () => { await api('PUT', `/api/short-deliveries/${form.dataset.order}`, { reasons }); state.dirty = false; toast('Reasons saved'); router(); });
  });
  main.addEventListener('change', (e) => { if (e.target.matches('[data-why], [data-note]')) state.dirty = true; });
  main.addEventListener('click', async (e) => {
    const r = d.explained.find((x) => String(x.id) === e.target.dataset?.fix); if (!r) return;
    const ok = await dialog({ title: `${r.item_code} · ${r.item_name}`, rawTitle: true, body: `<label class="f">Reason<select class="input" name="why" required>${pick(r.reason)}</select></label><label class="f" style="margin-top:10px">Note (optional)<input class="input" name="note" maxlength="300" value="${esc(r.note || '')}"></label>`,
      onOk: (f) => api('PUT', `/api/short-deliveries/${r.order_id}`, { reasons: [{ item_id: r.item_id, reason: f.elements.why.value, note: f.elements.note.value }] }) });
    if (ok) { toast('Reasons saved'); router(); }
  });
}
