'use strict';
/* SpicyMeal ERP — Branch POS (test system). The selling happens on the iPad app; this screen is the office side:
   the sales the iPads have sent, their shifts and cash counts, the tills (iPads) of each branch with their linking codes,
   the cashiers with their 4-digit PINs, the add-on groups and the discount list the tills offer, and the daily reports
   (sales less refunds per business day, by payment, order type, cashier and item, and each shift's cash; Excel export).
   The administrator and the CFO manage the tills; the accountants see the sales and shifts. Helpers (amt) are in ledger.js. */

const POS_TABS = [['sales', 'Sales'], ['report', 'Reports'], ['shifts', 'Shifts'], ['tills', 'Tills'], ['cashiers', 'Cashiers'], ['addons', 'Add-ons'], ['discounts', 'Discounts'], ['zatca', 'ZATCA']];
const POS_ZATCA_ROLES = ['ADMIN', 'CFO'];
const POS_TYPES = { PICKUP: 'Pickup', DINE_IN: 'Dine-in', DELIVERY: 'Delivery', CALL_CENTER: 'Call centre', APP: 'Spicy Meal app', AGGREGATOR: 'Delivery app' };
const POS_STATUS = { PAID: 'Paid', VOIDED: 'Voided', REFUNDED: 'Refunded' };
const POS_METHODS = { CASH: 'Cash', CARD: 'Card', OTHER: 'Other' };
const posStatus = (s) => `<span class="badge ${s === 'PAID' ? 'b-RECEIVED' : 'b-REJECTED'}">${POS_STATUS[s] || s}</span>`;
const posPeriod = (o, tab) => `<form class="card card-b no-print" id="pos-f"><input type="hidden" name="tab" value="${tab}"><div class="form-grid">
    <label class="f">From<input class="input" type="date" name="from" value="${esc(o.from)}" required></label><label class="f">To<input class="input" type="date" name="to" value="${esc(o.to)}" required></label>
    ${tab !== 'tills' ? `<label class="f">Show<select class="input" name="training">${opt('', tab === 'shifts' ? 'Shifts' : 'Sales', o.training ? '1' : '')}${opt('1', 'Training tills only', o.training ? '1' : '')}</select></label>` : ''}
    ${o.branches ? `<label class="f">Branch<select class="input" name="branch_id"><option value="">All branches</option>${o.branches.map((b) => opt(b.id, b.branch_name, String(o.branch_id || ''))).join('')}</select></label>` : ''}
  </div><div class="row"><div class="grow"></div><button class="btn primary">Show</button></div></form>`;

async function PosOffice(main, _p, q) {
  const tab = POS_TABS.some(([k]) => k === q.tab) && (q.tab !== 'zatca' || POS_ZATCA_ROLES.includes(state.me.role)) ? q.tab : 'sales';
  const tabList = POS_TABS.filter(([k]) => k !== 'zatca' || POS_ZATCA_ROLES.includes(state.me.role));
  const tabs = `<div class="seg no-print">${tabList.map(([k, l]) => `<a class="${tab === k ? 'on' : ''}" href="#/pos?${qs({ tab: k, from: q.from || '', to: q.to || '' })}">${l}</a>`).join('')}</div>`;
  const top = head('Branch POS', 'The test POS on the branch iPads: what they sold, their shifts, and the tills. LazyWait is still the branches’ POS.', '') + tabs;
  if (tab === 'tills') return posTills(main, top);
  if (tab === 'cashiers') return posCashiers(main, top);
  if (tab === 'zatca') return posZatca(main, q, top);
  if (tab === 'addons') return posAddons(main, top);
  if (tab === 'discounts') return posDiscounts(main, top);
  if (tab === 'shifts') return posShifts(main, q, top);
  if (tab === 'report') return posReport(main, q, top);
  return posSales(main, q, top);
}

async function posSales(main, q, top) {
  const o = await GET('/api/pos/sales?' + qs({ from: q.from || '', to: q.to || '', branch_id: q.branch_id || '', training: q.training || '' }));
  o.branch_id = q.branch_id;
  const t = o.totals;
  const rows = o.orders.length ? `<div class="tbl-wrap"><table class="t"><thead><tr><th>Receipt</th><th>Time</th><th>Branch</th><th>Type</th><th>Cashier</th><th>Status</th><th class="num">Discount</th><th class="num">VAT</th><th class="num">Total</th></tr></thead><tbody>
    ${o.orders.map((r) => `<tr class="click" data-order="${r.id}" tabindex="0"><td data-noi18n><b>${esc(r.order_no)}</b></td><td class="nowrap" data-noi18n>${fmtTime(r.created_at)}</td>
      <td data-noi18n>${esc(r.branch_name)} · ${esc(r.till_name)}</td><td>${POS_TYPES[r.order_type] || esc(r.order_type)}</td><td data-noi18n>${esc(r.cashier || '')}</td><td>${posStatus(r.status)}</td>
      <td class="num">${r.discount_h ? amt(r.discount_h) : '<span class="muted">—</span>'}</td><td class="num">${amt(r.vat_h)}</td><td class="num"><b>${amt(r.total_h)}</b></td></tr>`).join('')}</tbody></table></div>`
    : '<div class="empty">No sales from the POS iPads in this period.</div>';
  main.innerHTML = top + `<div class="stack">${posPeriod(o, 'sales')}
    <div class="tiles"><div class="card tile money-t"><div class="v">${sar(t.total_h)}</div><div class="l">Sales, VAT included (SAR)</div></div>
      <div class="card tile"><div class="v" data-noi18n>${t.orders}</div><div class="l">Orders</div></div>
      <div class="card tile money-t"><div class="v">${sar(t.by_method.CASH)}</div><div class="l">Cash (SAR)</div></div>
      <div class="card tile money-t"><div class="v">${sar(t.by_method.CARD)}</div><div class="l">Card (SAR)</div></div>
      <div class="card tile money-t"><div class="v">${sar(t.vat_h)}</div><div class="l">VAT (SAR)</div></div>
      <div class="card tile ${t.voided ? 'hot' : ''}"><div class="v" data-noi18n>${t.voided}</div><div class="l">Voided or refunded</div></div></div>
    <div class="card"><div class="card-h"><h2>Orders</h2><span class="muted">Select an order to see its lines and payments.</span></div>${rows}</div></div>`;
  posPeriodWire(main);
  const open = (id) => posOrder(id);
  main.onclick = (e) => { const r = e.target.closest('tr[data-order]'); if (r) open(r.dataset.order); };
  main.onkeydown = (e) => { const r = e.target.closest('tr[data-order]'); if (r && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); open(r.dataset.order); } };
}

async function posOrder(id) {
  const { order: o, lines, payments, refunds = [], tax } = await GET(`/api/pos/orders/${id}`);
  const body = `<div class="stack"><div class="muted"><span data-noi18n>${esc(o.branch_name)} · ${esc(o.till_name)} · ${fmtTime(o.created_at)}</span> · ${POS_TYPES[o.order_type] || ''} · ${posStatus(o.status)}</div>
    ${o.status !== 'PAID' ? `<div class="note warn"><span>${POS_STATUS[o.status]}</span>: <span data-noi18n>${esc(o.status_reason || '')} · ${esc(o.status_by_name || '')} · ${fmtTime(o.status_at)}</span></div>` : ''}
    ${o.customer_name || o.customer_phone ? `<div><span>Customer</span>: <span data-noi18n>${esc([o.customer_name, o.customer_phone].filter(Boolean).join(' · '))}</span></div>` : ''}
    <div class="tbl-wrap"><table class="t"><thead><tr><th>Item</th><th class="num">Qty</th><th class="num">Price</th><th class="num">Total</th></tr></thead><tbody>
      ${lines.map((l) => `<tr><td><span data-noi18n>${esc(LANG === 'ar' && l.name_ar ? l.name_ar : l.name_en || l.name_ar)}${l.size ? ` · ${esc(l.size)}` : ''}</span>
        ${l.addons.length ? `<div class="muted" data-noi18n>+ ${l.addons.map((a) => `${esc(a.name)} ${sar(a.price_h)}`).join(', ')}</div>` : ''}</td>
        <td class="num" data-noi18n>${l.qty}</td><td class="num">${amt(l.unit_price_h)}</td><td class="num">${amt(l.total_h)}</td></tr>`).join('')}
      <tr><td colspan="3">Subtotal</td><td class="num">${amt(o.subtotal_h)}</td></tr>
      ${o.discount_h ? `<tr><td colspan="3">Discount</td><td class="num">${amt(-o.discount_h)}</td></tr>` : ''}
      <tr><td colspan="3"><b>Total, VAT included</b></td><td class="num"><b>${amt(o.total_h)}</b></td></tr>
      <tr><td colspan="3" class="muted">VAT 15% included</td><td class="num">${amt(o.vat_h)}</td></tr></tbody></table></div>
    <div><b>Paid with</b>: ${payments.map((p) => `<span>${POS_METHODS[p.method]}</span><span data-noi18n>${p.brand ? ` (${esc(p.brand)})` : ''} ${sar(p.amount_h)}</span>`).join(' · ')}</div>
    ${tax ? `<div><b>Tax invoice to a company</b>: <span data-noi18n>${esc(tax.buyer.name)}</span></div>${tax.docs.map((d) => `<div class="row"><span>${txKind(d)}</span> <b data-noi18n>${esc(d.number)}</b> ${txBadge(d)}</div>`).join('')}` : ''}
    ${refunds.map((f) => `<div class="note warn"><b>Refund</b> <b data-noi18n>${esc(f.number)}</b>: <span data-noi18n>${amt(f.amount_h)} · ${fmtTime(f.created_at)} · ${esc(f.cashier || '')} · ${esc(f.reason)}</span>
      <div class="muted"><span data-noi18n>${f.lines.map((l) => `${l.qty} × ${esc(LANG === 'ar' && l.name_ar ? l.name_ar : l.name_en || l.name_ar)}`).join(', ')}</span> · <span>Given back</span>: ${f.payments.map((p) => `<span>${POS_METHODS[p.method]}</span> <span data-noi18n>${sar(p.amount_h)}</span>`).join(' · ')}</div></div>`).join('')}</div>`;
  await dialog({ title: `${tr('Receipt')} ${o.order_no}`, rawTitle: true, body, ok: '', cancel: 'Close', wide: true });
}

async function posShifts(main, q, top) {
  const o = await GET('/api/pos/shifts?' + qs({ from: q.from || '', to: q.to || '', training: q.training || '' }));
  const diff = (d) => (d == null ? '<span class="muted">—</span>' : d ? `<span class="${d < 0 ? 'neg' : ''}" data-noi18n>${sar(d)}</span>` : '<span data-noi18n>0.00</span>');
  const rows = o.shifts.length ? `<div class="tbl-wrap"><table class="t"><thead><tr><th>Branch and till</th><th>Opened</th><th>Closed</th><th class="num">Orders</th><th class="num">Opening cash</th><th class="num">Cash refunds</th><th class="num">Cash expected</th><th class="num">Cash counted</th><th class="num">Short / over</th><th>Note</th></tr></thead><tbody>
    ${o.shifts.map((s) => `<tr class="${s.diff_h < 0 ? 'warnrow' : ''}"><td data-noi18n>${esc(s.branch_name)} · ${esc(s.till_name)}</td>
      <td class="nowrap"><span data-noi18n>${fmtTime(s.opened_at)}</span><div class="muted" data-noi18n>${esc(s.opened_by || '')}</div></td>
      <td class="nowrap">${s.closed_at ? `<span data-noi18n>${fmtTime(s.closed_at)}</span><div class="muted" data-noi18n>${esc(s.closed_by || '')}</div>` : '<span class="badge">Open</span>'}</td>
      <td class="num" data-noi18n>${s.orders}</td><td class="num">${amt(s.opening_cash_h)}</td><td class="num">${s.cash_refunds_h ? amt(-s.cash_refunds_h) : '<span class="muted">—</span>'}</td><td class="num">${amt(s.cash_expected_h)}</td>
      <td class="num">${s.cash_counted_h == null ? '<span class="muted">—</span>' : amt(s.cash_counted_h)}</td><td class="num">${diff(s.diff_h)}</td><td data-noi18n>${esc(s.note || '')}</td></tr>`).join('')}</tbody></table></div>`
    : '<div class="empty">No shifts from the POS iPads in this period.</div>';
  main.innerHTML = top + `<div class="stack">${posPeriod(o, 'shifts')}<div class="card"><div class="card-h"><h2>Shifts</h2><span class="muted">A shift is the cashier’s, on any till of the branch. Cash expected = opening cash + cash taken on paid orders of the shift − cash given back on refunds; the cashier counts without seeing it.</span></div>${rows}</div></div>`;
  posPeriodWire(main);
}

async function posReport(main, q, top) {
  const o = await GET('/api/pos/report?' + qs({ from: q.from || '', to: q.to || '', branch_id: q.branch_id || '', training: q.training || '' }));
  o.branch_id = q.branch_id;
  const t = o.totals;
  const tbl = (head, rows, empty) => rows.length ? `<div class="tbl-wrap"><table class="t"><thead><tr>${head.map(([h, num]) => `<th${num ? ' class="num"' : ''}>${h}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table></div>` : `<div class="empty">${empty}</div>`;
  const money = (h) => `<td class="num">${amt(h)}</td>`, count = (v) => `<td class="num" data-noi18n>${v}</td>`;
  const itemName = (i) => `${LANG === 'ar' && i.name_ar ? i.name_ar : i.name_en || i.name_ar || ''}${i.size ? ` · ${i.size}` : ''}`;
  const card = (title, note, body) => `<div class="card"><div class="card-h"><h2>${title}</h2>${note ? `<span class="muted">${note}</span>` : ''}</div>${body}</div>`;
  main.innerHTML = top + `<div class="stack">${posPeriod(o, 'report')}
    <div class="tiles"><div class="card tile money-t"><div class="v">${sar(t.net_h)}</div><div class="l">Net sales after refunds (SAR)</div></div>
      <div class="card tile money-t"><div class="v">${sar(t.sales_h)}</div><div class="l">Sales, VAT included (SAR)</div></div>
      <div class="card tile ${t.refunds ? 'hot' : ''}"><div class="v">${sar(t.refunds_h)}</div><div class="l">Refunds (SAR)</div></div>
      <div class="card tile money-t"><div class="v">${sar(t.discount_h)}</div><div class="l">Discounts (SAR)</div></div>
      <div class="card tile money-t"><div class="v">${sar(t.net_vat_h)}</div><div class="l">VAT after refunds (SAR)</div></div>
      <div class="card tile"><div class="v" data-noi18n>${t.orders}</div><div class="l">Orders</div></div>
      <div class="card tile money-t"><div class="v">${sar(t.average_h)}</div><div class="l">Average order (SAR)</div></div>
      <div class="card tile ${t.voids ? 'hot' : ''}"><div class="v" data-noi18n>${t.voids}</div><div class="l">Voided</div></div></div>
    <div class="row no-print"><div class="grow muted">A business day runs from 04:00 to 04:00 Riyadh time. Refunds count on the day they were given.</div><button class="btn" id="pos-xlsx">Download Excel</button></div>
    ${card('By day', '', tbl([['Business day'], ['Orders', 1], ['Sales', 1], ['Discounts', 1], ['Refunds', 1], ['Net sales', 1], ['VAT', 1], ['Voided', 1]],
      o.days.map((d) => `<tr><td class="nowrap" data-noi18n>${d.day}</td>${count(d.orders)}${money(d.sales_h)}${money(d.discount_h)}${money(d.refunds_h)}<td class="num"><b>${amt(d.net_h)}</b></td>${money(d.vat_h)}${count(d.voids)}</tr>`), 'No sales in this period.'))}
    <div class="grid2">
      ${card('By payment', 'Refunds went back the way the sale was paid.', tbl([['Payment'], ['Sales', 1], ['Refunds', 1], ['Net', 1]],
        o.by_method.map((m) => `<tr><td>${POS_METHODS[m.method]}</td>${money(m.sales_h)}${money(m.refunds_h)}<td class="num"><b>${amt(m.net_h)}</b></td></tr>`), ''))}
      ${card('By order type', '', tbl([['Order type'], ['Orders', 1], ['Sales', 1]],
        o.by_type.map((x) => `<tr><td>${POS_TYPES[x.order_type] || esc(x.order_type)}</td>${count(x.orders)}${money(x.sales_h)}</tr>`), 'No sales in this period.'))}</div>
    ${card('By cashier', 'Refunds and voids are counted for the cashier who gave them.', tbl([['Cashier'], ['Orders', 1], ['Sales', 1], ['Refunds', 1], ['Refunded', 1], ['Voided', 1]],
      o.by_cashier.map((c) => `<tr><td data-noi18n>${esc(c.cashier)}${c.branch_name && !o.branch_id ? ` · ${esc(c.branch_name)}` : ''}</td>${count(c.orders)}${money(c.sales_h)}${count(c.refunds)}${money(c.refunds_h)}${count(c.voids)}</tr>`), 'No sales in this period.'))}
    ${card('Top items', 'The 30 items that sold most, with how many were given back.', tbl([['Item'], ['Sold', 1], ['Sales', 1], ['Given back', 1]],
      o.top_items.map((i) => `<tr><td data-noi18n>${esc(itemName(i))}</td>${count(i.qty)}${money(i.sales_h)}${count(i.qty_back || '—')}</tr>`), 'No sales in this period.'))}
    ${card('Shift cash', 'Expected = opening cash + cash sales − cash refunds; counted blind by the cashier.', tbl([['Branch and till'], ['Opened'], ['Opening cash', 1], ['Cash sales', 1], ['Cash refunds', 1], ['Cash expected', 1], ['Cash counted', 1], ['Short / over', 1]],
      o.shifts.map((s) => `<tr class="${s.diff_h < 0 ? 'warnrow' : ''}"><td data-noi18n>${esc(s.branch_name)} · ${esc(s.till_name)} · ${esc(s.opened_by || '')}</td><td class="nowrap" data-noi18n>${fmtTime(s.opened_at)}</td>
        ${money(s.opening_cash_h)}${money(s.cash_sales_h)}${money(-s.cash_refunds_h)}${money(s.cash_expected_h)}<td class="num">${s.cash_counted_h == null ? '<span class="muted">—</span>' : amt(s.cash_counted_h)}</td>
        <td class="num">${s.diff_h == null ? '<span class="muted">—</span>' : `<span class="${s.diff_h < 0 ? 'neg' : ''}" data-noi18n>${sar(s.diff_h)}</span>`}</td></tr>`), 'No shifts in this period.'))}</div>`;
  posPeriodWire(main);
  const r = (h) => Math.round(h) / 100;
  $('#pos-xlsx', main).onclick = () => XLSX.download(`pos-report-${o.from}-${o.to}`, [
    { name: tr('By day'), header: ['Business day', 'Orders', 'Sales', 'Discounts', 'Refunds', 'Net sales', 'VAT', 'Voided'].map(tr), rows: o.days.map((d) => [d.day, d.orders, r(d.sales_h), r(d.discount_h), r(d.refunds_h), r(d.net_h), r(d.vat_h), d.voids]) },
    { name: tr('By payment'), header: ['Payment', 'Sales', 'Refunds', 'Net'].map(tr), rows: o.by_method.map((m) => [tr(POS_METHODS[m.method]), r(m.sales_h), r(m.refunds_h), r(m.net_h)]) },
    { name: tr('By order type'), header: ['Order type', 'Orders', 'Sales'].map(tr), rows: o.by_type.map((x) => [tr(POS_TYPES[x.order_type] || x.order_type), x.orders, r(x.sales_h)]) },
    { name: tr('By cashier'), header: ['Cashier', 'Branch', 'Orders', 'Sales', 'Refunds', 'Refunded', 'Voided'].map(tr), rows: o.by_cashier.map((c) => [c.cashier, c.branch_name || '', c.orders, r(c.sales_h), c.refunds, r(c.refunds_h), c.voids]) },
    { name: tr('Top items'), header: ['Item', 'Sold', 'Sales', 'Given back'].map(tr), rows: o.top_items.map((i) => [itemName(i), i.qty, r(i.sales_h), i.qty_back]) },
    { name: tr('Shift cash'), header: ['Branch', 'Till', 'Cashier', 'Opened', 'Opening cash', 'Cash sales', 'Cash refunds', 'Cash expected', 'Cash counted', 'Short / over'].map(tr),
      rows: o.shifts.map((s) => [s.branch_name, s.till_name, s.opened_by || '', s.opened_at, r(s.opening_cash_h), r(s.cash_sales_h), r(s.cash_refunds_h), r(s.cash_expected_h), s.cash_counted_h == null ? '' : r(s.cash_counted_h), s.diff_h == null ? '' : r(s.diff_h)]) },
  ]);
}

function posPeriodWire(main) {
  const f = $('#pos-f', main);
  if (f) f.onsubmit = (e) => { e.preventDefault(); location.hash = `#/pos?${qs(Object.fromEntries(new FormData(f)))}`; };
}

async function posTills(main, top) {
  const o = await GET('/api/pos/tills');
  const man = o.can.manage;
  const rows = o.terminals.length ? `<div class="tbl-wrap"><table class="t"><thead><tr><th>Branch</th><th>Till</th><th>iPad</th><th>Last seen</th><th>Status</th>${man ? '<th></th>' : ''}</tr></thead><tbody>
    ${o.terminals.map((t) => `<tr><td data-noi18n>${esc(t.branch_name)}</td><td><b data-noi18n>${esc(t.letter)}</b> · <span data-noi18n>${esc(t.name)}</span>${t.training ? ' <span class="badge">Training</span>' : ''}</td>
      <td>${t.paired ? `<span>Linked</span> <span class="muted" data-noi18n>${fmtTime(t.paired_at)}</span>` : t.code_waiting ? '<span class="badge">Code waiting</span>' : '<span class="muted">Not linked</span>'}</td>
      <td class="nowrap" data-noi18n>${fmtTime(t.last_seen_at)}</td><td>${t.active ? '<span class="badge b-RECEIVED">Active</span>' : '<span class="badge b-REJECTED">Switched off</span>'}</td>
      ${man ? `<td class="nowrap">${t.active ? `<button class="btn sm" data-code="${t.id}">New linking code</button> <button class="btn sm ghost" data-off="${t.id}">Switch off</button>` : `<button class="btn sm" data-on="${t.id}">Switch on</button>`}</td>` : ''}</tr>`).join('')}</tbody></table></div>`
    : '<div class="empty">No POS tills yet.</div>';
  const add = man ? `<form class="card card-b stack" id="pos-add"><h2 style="margin:0">Add a till</h2><div class="form-grid">
      <label class="f">Branch<select class="input" name="branch_id" required><option value="">Choose…</option>${o.branches.map((b) => opt(b.id, b.branch_name)).join('')}</select></label>
      <label class="f">Till letter<input class="input" name="letter" maxlength="1" pattern="[A-Za-z]" required></label>
      <label class="f">Name<input class="input" name="name" maxlength="60" placeholder="iPad 1"></label>
      <div class="f"><label class="row" style="gap:6px"><input type="checkbox" name="training" value="1"><span>Training till</span></label><span class="muted">Its sales are kept apart and never counted.</span></div></div>
    <div class="row"><span class="muted">Each till is one iPad. Its letter starts every receipt number from it.</span><div class="grow"></div><button class="btn primary">Add till</button></div></form>` : '';
  main.innerHTML = top + `<div class="stack">${add}<div class="card"><div class="card-h"><h2>Tills</h2></div>${rows}</div>
    <div class="muted">To link an iPad: open the SpicyMeal app on it, sign in with the branch login, open Branch POS and type the linking code. A code works once, for 24 hours.</div></div>`;
  const showCode = (c) => dialog({ title: 'Linking code', body: `<div class="stack"><div style="font-size:32px;letter-spacing:6px;font-weight:700" data-noi18n>${esc(c.code)}</div>
    <div class="muted">Type this code on the iPad, signed in with the branch login. It works once, until</div><div data-noi18n>${fmtTime(c.expires_at)}</div></div>`, ok: '', cancel: 'Close' });
  const f = $('#pos-add', main);
  if (f) f.onsubmit = (e) => { e.preventDefault(); busy($('button', f), async () => {
    const c = await api('POST', '/api/pos/tills', Object.fromEntries(new FormData(f)));
    toast('Till added'); await showCode(c); router(); }); };
  main.onclick = async (e) => {
    const b = e.target.closest('button[data-code],button[data-off],button[data-on]');
    if (!b) return;
    if (b.dataset.code) {
      if (!await modal({ title: 'Make a new linking code?', body: 'The iPad linked to this till now stops working once the new code is used.', ok: 'Make code' })) return;
      return busy(b, async () => { await showCode(await api('POST', `/api/pos/tills/${b.dataset.code}/code`)); router(); });
    }
    const on = !!b.dataset.on;
    if (!on && !await modal({ title: 'Switch this till off?', body: 'Its iPad is unlinked at once and can send nothing more. You can switch it on and link an iPad again later.', ok: 'Switch off', okClass: 'danger' })) return;
    busy(b, async () => { await api('PUT', `/api/pos/tills/${b.dataset.on || b.dataset.off}/active`, { active: on }); toast(on ? 'Till switched on' : 'Till switched off'); router(); });
  };
}

async function posCashiers(main, top) {
  const o = await GET('/api/pos/cashiers');
  const man = o.can.manage;
  const rows = o.cashiers.length ? `<div class="tbl-wrap"><table class="t"><thead><tr><th>Branch</th><th>Cashier</th><th>PIN made</th><th>Status</th>${man ? '<th></th>' : ''}</tr></thead><tbody>
    ${o.cashiers.map((c) => `<tr><td data-noi18n>${esc(c.branch_name)}</td><td data-noi18n><b>${esc(c.name)}</b></td><td class="nowrap" data-noi18n>${fmtTime(c.pin_set_at)}</td>
      <td>${c.active ? '<span class="badge b-RECEIVED">Active</span>' : '<span class="badge b-REJECTED">Switched off</span>'}</td>
      ${man ? `<td class="nowrap">${c.active ? `<button class="btn sm" data-newpin="${c.id}">New PIN</button> <button class="btn sm ghost" data-off="${c.id}">Switch off</button>` : `<button class="btn sm" data-on="${c.id}">Switch on</button>`}</td>` : ''}</tr>`).join('')}</tbody></table></div>`
    : '<div class="empty">No POS cashiers yet.</div>';
  const add = man ? `<form class="card card-b stack" id="pos-cadd"><h2 style="margin:0">Add a cashier</h2><div class="form-grid">
      <label class="f">Branch<select class="input" name="branch_id" required><option value="">Choose…</option>${o.branches.map((b) => opt(b.id, b.branch_name)).join('')}</select></label>
      <label class="f">Name<input class="input" name="name" maxlength="60" required></label></div>
    <div class="row"><span class="muted">The cashier gets a 4-digit PIN, shown once. On the iPad they tap their name and type it.</span><div class="grow"></div><button class="btn primary">Add cashier</button></div></form>` : '';
  main.innerHTML = top + `<div class="stack">${add}<div class="card"><div class="card-h"><h2>Cashiers</h2></div>${rows}</div>
    <div class="muted">The iPads pick up new cashiers and PINs the next time they are online.</div></div>`;
  const showPin = (c) => dialog({ title: 'Cashier PIN', body: `<div class="stack"><div data-noi18n><b>${esc(c.name)}</b></div>
    <div style="font-size:32px;letter-spacing:8px;font-weight:700" data-noi18n>${esc(c.pin)}</div>
    <div class="muted">Give this PIN to the cashier only. It is shown once; if it is lost, make a new one.</div></div>`, ok: '', cancel: 'Close' });
  const f = $('#pos-cadd', main);
  if (f) f.onsubmit = (e) => { e.preventDefault(); busy($('button', f), async () => {
    const c = await api('POST', '/api/pos/cashiers', Object.fromEntries(new FormData(f)));
    toast('Cashier added'); await showPin(c); router(); }); };
  main.onclick = async (e) => {
    const b = e.target.closest('button[data-newpin],button[data-off],button[data-on]');
    if (!b) return;
    if (b.dataset.newpin) {
      if (!await modal({ title: 'Make a new PIN?', body: 'The old PIN stops working on each iPad once it is next online.', ok: 'Make PIN' })) return;
      return busy(b, async () => { await showPin(await api('POST', `/api/pos/cashiers/${b.dataset.newpin}/pin`)); router(); });
    }
    const on = !!b.dataset.on;
    if (!on && !await modal({ title: 'Switch this cashier off?', body: 'They can no longer sign in on the iPads once each iPad is next online. Their past sales stay.', ok: 'Switch off', okClass: 'danger' })) return;
    busy(b, async () => {
      const r = await api('PUT', `/api/pos/cashiers/${b.dataset.on || b.dataset.off}/active`, { active: on });
      toast(on ? 'Cashier switched on' : 'Cashier switched off');
      if (r.pin) await showPin(r);
      router();
    });
  };
}

// ZATCA e-invoicing (stage 4): the company's tax details on every invoice, each till's link to ZATCA, and the invoices
// the tills signed with what ZATCA answered, and their archive. The sandbox or the simulation while the POS is a test
// system; the real one is offered only once the server is told so.
const ZATCA_UNIT = { NONE: 'Not linked', COMPLIANCE: 'Checks running', READY: 'Linked' };
const ZATCA_INV = { PENDING: 'Waiting', REPORTED: 'Reported to ZATCA', WARNING: 'Reported with warnings', REJECTED: 'Refused', FAILED: 'Not sent', TRAINING: 'Training' };
const ZATCA_ENV = { sandbox: 'Sandbox (developer portal)', simulation: 'Simulation', production: 'Production (real invoices)' };
const ZATCA_WHY = { HASH: 'It was changed after the till signed it', CHAIN: 'It does not follow the till’s invoice before it' };
const zBadge = (s) => `<span class="badge ${['REPORTED', 'READY'].includes(s) ? 'b-RECEIVED' : ['REJECTED', 'FAILED'].includes(s) ? 'b-REJECTED' : ''}">${ZATCA_INV[s] || ZATCA_UNIT[s] || s}</span>`;
// the full tax invoices of till sales to companies, made by the ERP and accepted by ZATCA (src/tilltax.js)
const TX_WORD = { ...ZI_WORD, DETAILS: 'Tax details missing', NOT_LINKED: 'Not linked to ZATCA', OLD_ENV: 'From another ZATCA environment', NOT_ISSUED: 'Not needed: the sale was voided first' };
const txBadge = (r) => `<span class="badge ${['CLEARED', 'WARNING'].includes(r.state) ? 'b-RECEIVED' : ['REJECTED', 'DETAILS'].includes(r.state) ? 'b-REJECTED' : ''}">${TX_WORD[r.state] || r.state}</span>${r.test ? ' <span class="badge">Test</span>' : ''}`;
const txKind = (r) => (r.kind === 'CREDIT' ? 'Credit note' : 'Tax invoice');
async function txOpen(id) {
  const r = await GET(`/api/pos/zatca/companies/${id}`);
  return dialog({ title: r.number, rawTitle: true, ok: '', cancel: 'Close', wide: true, extra: '<button type="button" class="btn" data-pr>Print</button>', body: `<div class="tx-print" data-noi18n>${r.html}</div>`,
    onOpen: (form) => { $('[data-pr]', form).onclick = () => window.print(); } });
}
async function txFix(id) {
  const r = await GET(`/api/pos/zatca/companies/${id}`), b = r.buyer;
  return formModal({ title: 'Correct the company’s details', ok: 'Save and send to ZATCA', note: `<p><b data-noi18n>${esc(r.number)}</b> · <span data-noi18n>${esc(r.order_no)}</span></p>${r.problem || r.messages.length ? `<div class="note bad">${r.problem ? `<span>${esc(r.problem)}</span>` : `<span data-noi18n>${esc(r.messages.join(' · '))}</span>`}</div>` : ''}<div style="margin:10px 0">${CUST_NOTE}</div>`,
    fields: custFields({ ...b, name_ar: b.name }).filter((f) => ['name_ar', 'vat_number', 'street', 'building', 'district', 'city', 'postal_code'].includes(f.name)).flatMap((f) => (f.name !== 'vat_number' ? [{ ...f, required: true }] : [f,
      { name: 'id_type', label: 'Another ID, if there is no VAT number', value: b.id_type || '', options: [CUST_ID[0], ['CRN', 'CR number'], ...CUST_ID.slice(1)] }, { name: 'id_no', label: 'ID number', value: b.id_no }])),
    save: async ({ name_ar, ...v }) => { await api('POST', `/api/pos/zatca/companies/${id}/buyer`, { ...v, name: name_ar }); toast('Sent to ZATCA'); reloadKeeping(); } });
}
async function posZatca(main, q, top) {
  const o = await GET('/api/pos/zatca');
  const list = await GET(`/api/pos/zatca/invoices?${qs({ status: q.status || '' })}`);
  const sold = await GET('/api/pos/zatca/companies');
  const st = o.settings;
  const field = (name, label, extra = '') => `<label class="f">${label}<input class="input" name="${name}" value="${esc(st[name] || '')}" ${extra} required></label>`;
  const arabic = (name, label) => field(name, label, 'pattern=".*[ء-ي].*" placeholder="In Arabic" title="In Arabic" dir="auto"'); // ZATCA wants these in Arabic
  const form = `<form class="card card-b stack" id="zatca-f"><h2 style="margin:0">Company tax details</h2>${st.env === 'production' ? '<b>Real invoices, reported to ZATCA for tax</b>' : '<span class="muted">Test only, nothing is reported for tax</span>'}<div class="form-grid">
      <label class="f">ZATCA environment<select class="input" name="env">${o.envs.map((e) => opt(e, ZATCA_ENV[e], st.env)).join('')}</select></label>
      ${field('vat_number', 'VAT number', 'maxlength="15" pattern="3[0-9]{13}3" inputmode="numeric" title="15 digits, starting and ending with 3"')}${field('crn', 'Commercial registration number', 'maxlength="10" pattern="[0-9]{10}" inputmode="numeric" title="10 digits"')}
      ${arabic('name', 'Registered name')}${arabic('street', 'Street')}${field('building', 'Building number', 'maxlength="4" pattern="[0-9]{4}" inputmode="numeric" title="4 digits"')}
      ${arabic('district', 'District')}${arabic('city', 'City')}${field('postal_code', 'Postal code', 'maxlength="5" pattern="[0-9]{5}" inputmode="numeric" title="5 digits"')}
      <label class="f">Industry<input class="input" name="industry" value="${esc(st.industry || 'Restaurant')}"></label></div>
    <div class="row"><span class="muted">Printed on every invoice. Changing the environment or the VAT number unlinks every till and the invoices to companies from ZATCA.</span><div class="grow"></div><button class="btn primary">Save</button></div></form>`;
  const units = `<div class="card"><div class="card-h"><h2>Tills and ZATCA</h2></div><div class="tbl-wrap"><table class="t"><thead><tr><th>Branch</th><th>Till</th><th>ZATCA</th><th>Linked on</th><th>Certificate ends</th></tr></thead><tbody>
    ${o.units.map((u) => `<tr><td data-noi18n>${esc(u.branch_name)}</td><td><b data-noi18n>${esc(u.letter)}</b> · <span data-noi18n>${esc(u.name)}</span>${u.training ? ' <span class="badge">Training</span>' : ''}</td>
      <td>${u.training ? '<span class="muted">No tax invoices</span>' : zBadge(u.status)}</td><td class="nowrap" data-noi18n>${u.onboarded_at ? fmtTime(u.onboarded_at) : ''}</td>
      <td class="nowrap ${u.cert_ends_at && Date.parse(u.cert_ends_at) - Date.now() < 30 * 86400e3 ? 'neg' : ''}" data-noi18n>${u.cert_ends_at ? fmtDate(u.cert_ends_at.slice(0, 10)) : ''}</td></tr>`).join('')}</tbody></table></div>
    <div class="card-b muted">To link a till: on the iPad open the POS till, then ZATCA, and type the one-time code from the Fatoora portal (in the sandbox the code is 123345). From 60 days before its certificate ends, link it again the same way.</div></div>`;
  const c = o.company, linked = c.status === 'READY', fact = (k, v) => `<div><div class="k">${k}</div><div>${v}</div></div>`;
  const company = `<div class="card"><div class="card-h"><h2>Invoices to companies</h2>${zBadge(c.status)}<div class="grow"></div><button class="btn sm" id="zatca-link" ${o.complete ? '' : 'disabled title="Fill in and save the company’s tax details first"'}>${linked ? 'Link again' : 'Link to ZATCA'}</button></div>
    ${linked ? `<div class="card-b summary">${fact('Linked on', `<span data-noi18n>${fmtTime(c.linked_at)}</span>`)}${fact('Certificate ends', `<span class="${c.cert_ends_at && Date.parse(c.cert_ends_at) - Date.now() < 30 * 86400e3 ? 'neg' : ''}" data-noi18n>${c.cert_ends_at ? fmtDate(c.cert_ends_at.slice(0, 10)) : '—'}</span>`)}
      ${fact('Accepted', `<span data-noi18n>${(c.counts.CLEARED || 0) + (c.counts.WARNING || 0)}</span>`)}${fact('Waiting', `<span data-noi18n>${c.counts.PENDING || 0}</span>`)}${fact('Refused', `<span class="${c.counts.REJECTED ? 'neg' : ''}" data-noi18n>${c.counts.REJECTED || 0}</span>`)}</div>` : ''}
    <div class="card-b muted">${!linked ? 'The ERP makes the full tax invoices of customers, direct sales and company orders, and ZATCA accepts each one before the customer gets it. Until this is linked for real invoices, accounts type the number of the invoice made in the other e-invoicing system.' : st.env === 'production' ? 'Every new customer invoice and credit note goes to ZATCA by itself. Accounts see its state on the invoice.' : 'Test only: new customer invoices also go to ZATCA’s test system. The official ones still come from the other e-invoicing system.'}</div></div>`;
  const filters = `<div class="seg no-print">${[['', 'All'], ...Object.entries(ZATCA_INV)].map(([k, l]) => `<a class="${(q.status || '') === k ? 'on' : ''}" href="#/pos?${qs({ tab: 'zatca', status: k })}">${l}${k && o.counts[k] ? ` <span data-noi18n>(${o.counts[k]})</span>` : ''}</a>`).join('')}</div>`;
  // one ZATCA refused is issued again by its till, as a new invoice; one that was not sent is sent again as it is
  const zNext = (r) => (r.old_env && ['PENDING', 'FAILED', 'REJECTED'].includes(r.status) && !r.replaced_by_number ? ' <span class="muted">From another ZATCA environment</span>' : r.status === 'FAILED' ? ` <button class="btn sm" data-retry="${r.id}">Send again</button>` : r.status !== 'REJECTED' ? ''
    : r.replaced_by_number ? ` <span class="muted"><span>Issued again as</span> <b data-noi18n>${esc(r.replaced_by_number)}</b></span>`
      : r.reissue_at ? ` <span class="muted">${r.till_ready ? 'Waiting for the iPad' : 'Waiting for its till to be linked again'}</span>` : ` <button class="btn sm" data-reissue="${r.id}" data-no="${esc(r.number || '')}">Issue again</button>`);
  const rows = list.length ? `<div class="tbl-wrap"><table class="t"><thead><tr><th>Number</th><th>Kind</th><th>Branch and till</th><th>Issued on</th><th>Status</th><th>ZATCA’s answer</th><th></th></tr></thead><tbody>
    ${list.map((r) => `<tr><td data-noi18n><b>${esc(r.number || '')}</b> <span class="muted">#${r.icv}</span></td><td>${r.kind === 'CREDIT' ? 'Credit note' : 'Invoice'}</td>
      <td data-noi18n>${esc(r.branch_name)} · ${esc(r.letter)}</td><td class="nowrap" data-noi18n>${fmtTime(r.issued_at || r.received_at)}</td><td>${zBadge(r.status)}</td>
      <td data-noi18n class="muted">${r.problem ? `<div class="neg">${tr(ZATCA_WHY[r.problem] || r.problem)}</div>` : ''}${esc((r.result?.messages || []).join(' · '))}</td>
      <td class="nowrap"><a class="btn sm ghost" href="/api/pos/zatca/invoices/${r.id}/xml">XML</a>${zNext(r)}</td></tr>`).join('')}</tbody></table></div>`
    : '<div class="empty">No invoices yet.</div>';
  const companies = `<div class="card"><div class="card-h"><h2>Tax invoices to companies from the tills</h2></div><div class="card-b muted">When a company buys at a till, the ERP makes its full tax invoice, and the cashier prints it at the till once ZATCA has accepted it. ZATCA wants one from SAR 1,000 before VAT.</div>
    ${sold.length ? `<div class="tbl-wrap"><table class="t"><thead><tr><th>Number</th><th>Branch and receipt</th><th>Sold on</th><th>Company</th><th class="num">Total (SAR)</th><th>Status</th><th></th></tr></thead><tbody>
    ${sold.map((r) => `<tr><td style="white-space:nowrap"><b data-noi18n>${esc(r.number)}</b><div class="muted">${txKind(r)}</div></td><td data-noi18n>${esc(r.branch_name)} · ${esc(r.order_no)}</td><td style="white-space:nowrap" data-noi18n>${fmtTime(r.sold_at)}</td>
      <td data-noi18n>${esc(r.buyer_name)}<div class="muted">${esc(r.buyer_vat)}</div></td><td class="num" data-noi18n>${sarIn(r.total_h)}</td>
      <td>${txBadge(r)}${r.problem ? `<div class="neg">${esc(r.problem)}</div>` : ''}${r.messages.length ? `<div class="${r.state === 'REJECTED' ? 'neg' : 'muted'}" data-noi18n>${esc(r.messages.join(' · '))}</div>` : ''}</td>
      <td style="white-space:nowrap">${r.can_fix ? `<button class="btn sm" data-txfix="${r.id}">Correct the details</button> ` : ''}${r.can_resend ? `<button class="btn sm" data-txsend="${r.id}">Send again</button> ` : ''}${['CLEARED', 'WARNING'].includes(r.state) ? `<button class="btn sm" data-tx="${r.id}">View</button> ` : ''}${r.xml ? `<a class="btn sm ghost" href="/api/pos/zatca/companies/${r.id}/xml">XML</a>` : ''}</td></tr>`).join('')}</tbody></table></div>${sold.length >= 200 ? '<div class="card-b muted">Showing the latest 200.</div>' : ''}`
      : '<div class="empty">No sales to companies yet.</div>'}</div>`;
  const warn = (o.missing.length ? `<div class="card"><div class="card-h"><h2>Invoices that never arrived</h2></div><div class="card-b"><div class="muted">These tills signed more invoices than the ERP received. Open the POS on the iPad and press “Send now”. ZATCA needs every one.</div>
      ${o.missing.map((m) => `<div><span data-noi18n>${esc(m.branch_name)} · ${esc(m.letter)}</span>: <b class="neg" data-noi18n>${m.n}</b></div>`).join('')}</div></div>` : '')
    + (o.names.count ? `<div class="card"><div class="card-h"><h2>Items with no Arabic name</h2></div><div class="card-b"><div class="muted">ZATCA wants the name of each item on the invoice in Arabic. Until these have one, the till writes the Arabic word for “item” and the English name.</div>
      <div data-noi18n>${esc(o.names.first.join(', '))}${o.names.count > o.names.first.length ? ` +${o.names.count - o.names.first.length}` : ''}</div></div></div>` : '');
  const archive = `<form class="card card-b stack" id="zatca-a"><h2 style="margin:0">Archive</h2><span class="muted">The signed invoices of a period, one file each under ZATCA’s file names. The law asks you to keep them at least 6 years; the ERP never deletes them.</span> <span class="muted">The till sales to companies of a branch are in it. The other invoices to companies are in it only with all branches.</span>
    <div class="form-grid"><label class="f">Branch<select class="input" name="branch_id"><option value="">All branches</option>${o.branches.map((b) => opt(b.id, b.branch_name)).join('')}</select></label>
      <label class="f">From<input class="input" type="date" name="from" value="${state.me.today.slice(0, 8)}01" max="${state.me.today}" required></label><label class="f">To<input class="input" type="date" name="to" value="${state.me.today}" max="${state.me.today}" required></label></div>
    <div class="row"><div id="zatca-files" class="row"></div><div class="grow"></div><button class="btn">Prepare the files</button></div></form>`;
  main.innerHTML = top + `<div class="stack">${o.complete ? '' : '<div class="card card-b"><b>Fill in the company’s tax details as ZATCA wants them (name and address in Arabic, a commercial registration number of 10 digits) before linking a till.</b></div>'}${warn}${form}${company}${units}
    <div class="card"><div class="card-h"><h2>Invoices from the tills</h2></div><div class="card-b">${filters}</div>${rows}</div>${companies}${archive}</div>`;
  const f = $('#zatca-f', main), forms = guardForms(f);
  f.onsubmit = async (e) => {
    e.preventDefault();
    const v = Object.fromEntries(new FormData(f));
    const real = v.env === 'production' && st.env !== 'production';
    if ((real || (st.vat_number && (v.env !== st.env || v.vat_number.trim() !== st.vat_number))) && !await modal(real
      ? { title: 'Start sending real invoices?', body: 'From now on each till that is linked reports its sales to ZATCA as real tax invoices. Every till and the invoices to companies are unlinked now and linked again, each with a code from the Fatoora portal. The test invoices are kept and never sent as real ones.', ok: 'Use production', okClass: 'danger' }
      : { title: 'Unlink from ZATCA?', body: `<p>Changing the environment or the VAT number unlinks every till and the invoices to companies from ZATCA. Each is then linked again with a new one-time code.</p>${v.env !== st.env ? '<p>Invoices of the old environment that ZATCA has not accepted are kept and not sent any more.</p>' : ''}`, ok: 'Save', okClass: 'danger' })) return;
    busy($('button', f), async () => { await api('PUT', '/api/pos/zatca/settings', v); forms.saved(f); toast('Saved'); router(); });
  };
  $('#zatca-link', main).onclick = () => formModal({ title: 'Link the invoices to companies to ZATCA', ok: 'Link to ZATCA',
    note: `<div class="note"><span>Open the Fatoora portal, choose “Onboard new solution unit” and make a one-time code. Type it here within the hour.</span>${st.env === 'sandbox' ? ' <span>In the sandbox the code is 123345.</span>' : ''}${st.env === 'production' ? '<div><b>From then on ZATCA must accept every new invoice to a company, and it counts for tax.</b></div>' : ''}</div>`,
    fields: [{ name: 'otp', label: 'One-time code (6 digits)', required: true, attrs: 'inputmode="numeric" maxlength="6" pattern="[0-9]{6}" autocomplete="off"' }],
    save: async (v) => { await api('POST', '/api/pos/zatca/company/link', v); toast('Linked to ZATCA'); reloadKeeping(); } });
  const a = $('#zatca-a', main);
  a.oninput = () => { $('#zatca-files', a).innerHTML = ''; }; // the links below belong to the period they were made for
  a.onsubmit = (e) => {
    e.preventDefault();
    const v = Object.fromEntries(new FormData(a));
    busy($('button', a), async () => {
      const r = await GET(`/api/pos/zatca/archive?${qs(v)}`);
      $('#zatca-files', a).innerHTML = r.count ? `<span class="muted"><b data-noi18n>${r.count}</b> <span>invoices</span></span>${Array.from({ length: r.parts }, (_, i) =>
        `<a class="btn sm" href="/api/pos/zatca/archive?${qs({ ...v, part: i + 1 })}"><span>Download</span>${r.parts > 1 ? ` <span data-noi18n>${i + 1}/${r.parts}</span>` : ''}</a>`).join('')}` : '<span class="muted">No invoices in this period</span>';
    });
  };
  main.onclick = async (e) => {
    const again = e.target.closest('button[data-txsend]');
    if (again) return busy(again, async () => { await api('POST', `/api/pos/zatca/companies/${again.dataset.txsend}/send`); toast('Sent to ZATCA'); reloadKeeping(); });
    const x = e.target.closest('button[data-tx],button[data-txfix]');
    if (x) return busy(x, () => (x.dataset.tx ? txOpen(x.dataset.tx) : txFix(x.dataset.txfix)));
    const n = e.target.closest('button[data-reissue]');
    if (n) {
      if (await modal({ title: 'Issue this invoice again?', body: `<p><b data-noi18n>${esc(n.dataset.no)}</b></p><p>Correct what ZATCA refused first, for example the company’s tax details above. The till then makes a new invoice with a new number for the same sale, the next time it reaches the ERP. The refused one is kept.</p>`, ok: 'Issue again' }))
        busy(n, async () => { await api('POST', `/api/pos/zatca/invoices/${n.dataset.reissue}/reissue`); toast('The till will issue it again'); reloadKeeping(); });
      return;
    }
    const b = e.target.closest('button[data-retry]');
    if (b) busy(b, async () => { await api('POST', `/api/pos/zatca/invoices/${b.dataset.retry}/retry`); toast('Sent again'); reloadKeeping(); });
  };
}

// Add-ons and discounts (stage 5): what the tills offer on top of the menu. Both are first filled from LazyWait (its menu has
// no add-on list, so add-ons come from the extras seen in its orders) and then kept here. Prices in SAR, VAT included.
const posSarIn = (v) => Math.round(Number(String(v ?? '').replace(/,/g, '')) * 100);
const posPick = (g) => (g.min_pick && g.max_pick && g.min_pick === g.max_pick ? `${tr('Pick')} <span data-noi18n>${g.min_pick}</span>`
  : `${g.min_pick ? `${tr('At least')} <span data-noi18n>${g.min_pick}</span>` : tr('Optional')}${g.max_pick ? ` · ${tr('at most')} <span data-noi18n>${g.max_pick}</span>` : ''}`);

async function posAddons(main, top) {
  const o = await GET('/api/pos/addons');
  const man = o.can.manage;
  const menuName = new Map(o.menu.map((m) => [m.menu_item_id, LANG === 'ar' && m.name_ar ? m.name_ar : m.name_en || m.name_ar || m.menu_item_id]));
  const cards = o.groups.length ? o.groups.map((g) => `<div class="card"><div class="card-h"><h2 data-noi18n>${esc(LANG === 'ar' && g.name_ar ? g.name_ar : g.name_en)}</h2>
      ${g.active ? '' : '<span class="badge b-REJECTED">Switched off</span>'} <span class="muted">${posPick(g)}</span><div class="grow"></div>${man ? `<button class="btn sm" data-edit="${g.id}">Edit</button>` : ''}</div>
    <div class="card-b stack"><div>${g.addons.filter((a) => a.active).map((a) => `<span class="badge" data-noi18n>${esc(LANG === 'ar' && a.name_ar ? a.name_ar : a.name_en)} · ${a.price_h ? sar(a.price_h) : tr('free')}</span>`).join(' ') || '<span class="muted">No add-ons</span>'}</div>
      <div class="muted"><span>Offered on</span>: <span data-noi18n>${g.items.length ? esc(g.items.map((i) => menuName.get(i) || i).join(', ')) : '—'}</span></div></div></div>`).join('')
    : '<div class="card card-b empty">No add-on groups yet. Fill them from LazyWait, or add one.</div>';
  const bar = man ? `<div class="card card-b row"><span class="muted">LazyWait’s menu has no add-on list, so the fill uses the extras seen in its orders: items sold with the same extras share one group. Filling again only adds what is new.</span><div class="grow"></div>
    <button class="btn" id="pa-fill">Fill from LazyWait</button> <button class="btn primary" id="pa-add">Add group</button></div>` : '';
  main.innerHTML = top + `<div class="stack">${bar}${cards}<div class="muted">The iPads pick up changes the next time they are online. Prices include VAT.</div></div>`;
  if (!man) return;
  $('#pa-fill', main).onclick = (e) => busy(e.currentTarget, async () => {
    const r = await api('POST', '/api/pos/addons/fill');
    toast(`${tr('Groups added')}: ${r.groups_added} · ${tr('Add-ons added')}: ${r.addons_added} · ${tr('Items linked')}: ${r.items_linked}`); router();
  });
  $('#pa-add', main).onclick = () => posGroupDialog(null, o.menu);
  main.onclick = (e) => { const b = e.target.closest('button[data-edit]'); if (b) posGroupDialog(o.groups.find((g) => g.id === Number(b.dataset.edit)), o.menu); };
}

async function posGroupDialog(g, menu) {
  const row = (a = {}) => `<div class="row pa-row" style="gap:6px"><input type="hidden" name="aid" value="${a.id || ''}">
    <input class="input" name="aen" placeholder="${esc(tr('Name (English)'))}" value="${esc(a.name_en || '')}" maxlength="80" style="flex:2">
    <input class="input" name="aar" placeholder="${esc(tr('Name (Arabic)'))}" value="${esc(a.name_ar || '')}" maxlength="80" dir="rtl" style="flex:2">
    <input class="input" name="apr" type="number" min="0" step="0.01" value="${a.price_h != null ? sarIn(a.price_h) : '0.00'}" style="flex:1" aria-label="${esc(tr('Price (SAR)'))}">
    <button type="button" class="btn sm ghost" data-rm aria-label="${esc(tr('Remove'))}">×</button></div>`;
  const on = new Set(g ? g.items : []);
  const body = `<div class="stack"><div class="form-grid">
      <label class="f">Name (English)<input class="input" name="name_en" value="${esc(g?.name_en || '')}" maxlength="80" required></label>
      <label class="f">Name (Arabic)<input class="input" name="name_ar" value="${esc(g?.name_ar || '')}" maxlength="80" dir="rtl"></label>
      <label class="f">Least to pick<input class="input" name="min_pick" type="number" min="0" max="30" value="${g?.min_pick ?? 0}"></label>
      <label class="f">Most to pick (0 = no limit)<input class="input" name="max_pick" type="number" min="0" max="30" value="${g?.max_pick ?? 0}"></label>
      <div class="f"><label class="row" style="gap:6px"><input type="checkbox" name="active" ${!g || g.active ? 'checked' : ''}><span>Offered on the tills</span></label></div></div>
    <div><b>Add-ons</b> <span class="muted">Name, name in Arabic, price in SAR with VAT.</span></div><div class="stack" id="pa-rows">${(g?.addons.filter((a) => a.active) || []).map(row).join('') || row()}</div>
    <div><button type="button" class="btn sm" id="pa-more">Add an add-on</button></div>
    <div><b>Offered on these menu items</b></div><input class="input" id="pa-find" placeholder="${esc(tr('Search the menu'))}">
    <div id="pa-items" style="max-height:240px;overflow:auto;border:1px solid var(--line);border-radius:8px;padding:6px">${menu.map((m) => `<label class="row" style="gap:6px" data-name="${esc(((m.name_en || '') + ' ' + (m.name_ar || '')).toLowerCase())}"><input type="checkbox" name="items" value="${esc(m.menu_item_id)}" ${on.has(m.menu_item_id) ? 'checked' : ''}><span data-noi18n>${esc(LANG === 'ar' && m.name_ar ? m.name_ar : m.name_en || m.name_ar)}</span><span class="muted" data-noi18n>${esc(m.category_en || '')}</span></label>`).join('')}</div></div>`;
  const saved = await dialog({ title: g ? 'Edit add-on group' : 'Add an add-on group', body, wide: true,
    onOpen: (f) => {
      $('#pa-more', f).onclick = () => { $('#pa-rows', f).insertAdjacentHTML('beforeend', row()); $$('.pa-row input[name=aen]', f).pop().focus(); };
      $('#pa-rows', f).onclick = (e) => { const b = e.target.closest('[data-rm]'); if (b) b.closest('.pa-row').remove(); };
      $('#pa-find', f).oninput = (e) => { const q = e.target.value.trim().toLowerCase(); $$('#pa-items label', f).forEach((l) => { l.hidden = !!q && !l.dataset.name.includes(q); }); };
    },
    onOk: async (f) => {
      const addons = $$('.pa-row', f).map((r) => ({ id: $('[name=aid]', r).value || null, name_en: $('[name=aen]', r).value, name_ar: $('[name=aar]', r).value, price_h: posSarIn($('[name=apr]', r).value) }))
        .filter((a) => a.name_en.trim() || a.name_ar.trim());
      const body2 = { name_en: f.name_en.value, name_ar: f.name_ar.value, min_pick: Number(f.min_pick.value || 0), max_pick: Number(f.max_pick.value || 0), active: f.active.checked,
        addons, items: $$('input[name=items]:checked', f).map((x) => x.value) };
      return g ? api('PUT', `/api/pos/addons/${g.id}`, body2) : api('POST', '/api/pos/addons', body2);
    } });
  if (saved) { toast('Saved'); router(); }
}

async function posDiscounts(main, top) {
  const o = await GET('/api/pos/discounts');
  const man = o.can.manage;
  const bname = new Map(o.branches.map((b) => [b.id, b.branch_name]));
  const value = (d) => (d.kind === 'PERCENT' ? `<span data-noi18n>${(d.percent_bp / 100).toLocaleString('en-US', { maximumFractionDigits: 2 })}%</span>` : amt(d.amount_h));
  const rows = o.discounts.length ? `<div class="tbl-wrap"><table class="t"><thead><tr><th>Discount</th><th class="num">Value</th><th class="num">Minimum order</th><th>Days</th><th>Branches</th><th>Status</th>${man ? '<th></th>' : ''}</tr></thead><tbody>
    ${o.discounts.map((d) => `<tr><td><b data-noi18n>${esc(LANG === 'ar' && d.name_ar ? d.name_ar : d.name_en)}</b>${d.from_lazywait ? ' <span class="badge">LazyWait</span>' : ''}</td><td class="num">${value(d)}</td>
      <td class="num">${d.min_spend_h ? amt(d.min_spend_h) : '<span class="muted">—</span>'}</td><td class="nowrap" data-noi18n>${d.valid_from || d.valid_to ? `${esc(d.valid_from || '…')} → ${esc(d.valid_to || '…')}` : '—'}</td>
      <td>${d.branch_ids.length ? `<span data-noi18n>${esc(d.branch_ids.map((b) => bname.get(b) || b).join(', '))}</span>` : 'Every branch'}</td>
      <td>${d.active ? '<span class="badge b-RECEIVED">Active</span>' : '<span class="badge b-REJECTED">Switched off</span>'}</td>${man ? `<td><button class="btn sm" data-edit="${d.id}">Edit</button></td>` : ''}</tr>`).join('')}</tbody></table></div>`
    : '<div class="empty">No discounts yet. Fill them from LazyWait, or add one.</div>';
  const bar = man ? `<div class="card card-b row"><span class="muted"><span>Cashiers can only give a discount from this list.</span> <span>LazyWait has</span> <span data-noi18n>${o.lazywait_active}</span> <span>active discounts; the fill copies the ones not here yet, with VAT added to fixed amounts.</span></span><div class="grow"></div>
    <button class="btn" id="pd-fill">Fill from LazyWait</button> <button class="btn primary" id="pd-add">Add discount</button></div>` : '';
  main.innerHTML = top + `<div class="stack">${bar}<div class="card"><div class="card-h"><h2>Discounts</h2></div>${rows}</div><div class="muted">The iPads pick up changes the next time they are online. Amounts include VAT.</div></div>`;
  if (!man) return;
  $('#pd-fill', main).onclick = (e) => busy(e.currentTarget, async () => { const r = await api('POST', '/api/pos/discounts/fill'); toast(`${tr('Discounts added')}: ${r.added}`); router(); });
  $('#pd-add', main).onclick = () => posDiscountDialog(null, o.branches);
  main.onclick = (e) => { const b = e.target.closest('button[data-edit]'); if (b) posDiscountDialog(o.discounts.find((d) => d.id === Number(b.dataset.edit)), o.branches); };
}

async function posDiscountDialog(d, branches) {
  const on = new Set(d ? d.branch_ids : []);
  const body = `<div class="stack"><div class="form-grid">
      <label class="f">Name (English)<input class="input" name="name_en" value="${esc(d?.name_en || '')}" maxlength="80" required></label>
      <label class="f">Name (Arabic)<input class="input" name="name_ar" value="${esc(d?.name_ar || '')}" maxlength="80" dir="rtl"></label>
      <label class="f">Kind<select class="input" name="kind">${opt('PERCENT', 'Percent of the order', d?.kind)}${opt('AMOUNT', 'Fixed amount (SAR, VAT included)', d?.kind)}</select></label>
      <label class="f">Value<input class="input" name="value" type="number" min="0.01" step="0.01" required value="${d ? (d.kind === 'PERCENT' ? d.percent_bp / 100 : sarIn(d.amount_h)) : ''}"></label>
      <label class="f">Minimum order (SAR, VAT included)<input class="input" name="min_spend" type="number" min="0" step="0.01" value="${d ? sarIn(d.min_spend_h) : '0.00'}"></label>
      <label class="f">Valid from<input class="input" type="date" name="valid_from" value="${esc(d?.valid_from || '')}"></label>
      <label class="f">Valid until<input class="input" type="date" name="valid_to" value="${esc(d?.valid_to || '')}"></label>
      <div class="f"><label class="row" style="gap:6px"><input type="checkbox" name="active" ${!d || d.active ? 'checked' : ''}><span>Offered on the tills</span></label></div></div>
    <div><b>Branches</b> <span class="muted">None ticked = every branch.</span></div>
    <div class="form-grid">${branches.map((b) => `<label class="row" style="gap:6px"><input type="checkbox" name="branch_ids" value="${b.id}" ${on.has(b.id) ? 'checked' : ''}><span data-noi18n>${esc(b.branch_name)}</span></label>`).join('')}</div></div>`;
  const saved = await dialog({ title: d ? 'Edit discount' : 'Add a discount', body, wide: true, onOk: async (f) => {
    const kind = f.kind.value, v = Number(f.value.value);
    const b = { name_en: f.name_en.value, name_ar: f.name_ar.value, kind, percent_bp: kind === 'PERCENT' ? Math.round(v * 100) : null, amount_h: kind === 'AMOUNT' ? posSarIn(f.value.value) : null,
      min_spend_h: posSarIn(f.min_spend.value || 0), valid_from: f.valid_from.value, valid_to: f.valid_to.value, active: f.active.checked,
      branch_ids: $$('input[name=branch_ids]:checked', f).map((x) => Number(x.value)) };
    return d ? api('PUT', `/api/pos/discounts/${d.id}`, b) : api('POST', '/api/pos/discounts', b);
  } });
  if (saved) { toast('Saved'); router(); }
}
