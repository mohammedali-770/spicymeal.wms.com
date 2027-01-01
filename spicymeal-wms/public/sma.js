'use strict';
/* SpicyMeal ERP — the Spicy Meal App: the admin console of the customer ordering app, inside the ERP.
   Every screen reads the app's own database through the server (/api/sma/...). Figures in SAR, days in Riyadh time.
   Changes are the app's own actions, made by the server as the app's "ERP" administrator account, so the app's rules
   decide what is allowed; the ERP's change log records who asked. */

const SMA_STATUS = { received: 'Received', preparing: 'Preparing', ready: 'Ready', out_for_delivery: 'Out for delivery', delivered: 'Delivered', cancelled: 'Cancelled' };
const SMA_BADGE = { received: 'SUBMITTED', preparing: 'SUBMITTED', ready: 'SUBMITTED', out_for_delivery: 'SUBMITTED', delivered: 'RECEIVED', cancelled: 'REJECTED' };
const SMA_TYPE = { delivery: 'Delivery', pickup: 'Pickup' };
const SMA_PAY = { cash: 'Cash', card: 'Card (online)', other: 'Other' };
const smaSar = (v) => (v == null ? '—' : (Number(v) || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
const smaN = (v) => (Number(v) || 0).toLocaleString('en-US');
const smaName = (o) => esc((LANG === 'ar' && o.name_ar) || o.name_en || o.branch_name_en || '—');
const smaBranch = (o) => esc((LANG === 'ar' && o.branch_name_ar) || o.branch_name_en || '—');
const smaTime = (iso) => (iso ? new Date(iso).toLocaleString('en-GB', { timeZone: 'Asia/Riyadh', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—');
const smaStatus = (s) => `<span class="badge b-${SMA_BADGE[s] || 'DRAFT'}">${esc(SMA_STATUS[s] || s || '—')}</span>`;
const smaYes = (b) => (b ? `<span class="badge b-RECEIVED" data-noi18n>${LANG === 'ar' ? 'مفعّل' : 'On'}</span>` : '<span class="badge b-DRAFT">Switched off</span>'); // "On" alone means a date elsewhere

/** Says plainly when the server has not been given the app's address and key yet; returns { connected, can_edit } when connected. */
async function smaReady(main, title) {
  const s = await GET('/api/sma/status');
  if (s.connected) return s;
  main.innerHTML = head(title) + `<div class="empty"><b>The Spicy Meal App is not connected yet.</b><br>
    <span>The ERP server needs the app's Supabase address and service key (SMA_SUPABASE_URL and SMA_SERVICE_ROLE_KEY). Ask the administrator to add them to the server settings.</span></div>`;
  return false;
}

const SMA_MINUTES = [[30, '30 minutes'], [60, '1 hour'], [180, '3 hours'], [360, '6 hours'], [720, '12 hours']];
const SMA_DELIVERY_REASONS = [['no_driver', 'No driver'], ['weather', 'Weather'], ['kitchen_overload', 'Kitchen too busy'], ['area_incident', 'Incident in the area'], ['other', 'Other']];
const SMA_NEXT = { received: ['preparing', 'cancelled'], preparing: ['ready', 'cancelled'], ready: ['out_for_delivery', 'delivered', 'cancelled'], out_for_delivery: ['delivered', 'cancelled'] };
const smaNoEdit = '<div class="note"><span>Changes are not set up yet: the server needs the app\'s ERP account (SMA_ERP_EMAIL, SMA_ERP_PASSWORD, SMA_ERP_TOTP_SECRET).</span></div>';
/** The fields of a "close for a while" pop-up: how long, why, and a note. */
const smaPauseFields = (reasons) => `<label class="f">How long<select class="input" name="minutes">${SMA_MINUTES.map(([m, l]) => `<option value="${m}">${esc(tr(l))}</option>`).join('')}</select></label>
  <label class="f">Reason<select class="input" name="reason">${reasons.map(([k, l]) => `<option value="${k}">${esc(tr(l))}</option>`).join('')}</select></label>
  <label class="f">Note (optional)<input class="input" name="note" maxlength="300" dir="auto"></label>
  <p class="muted">It opens again by itself when the time is up.</p>`;

/** A small table of totals grouped by branch, order type or payment. */
function smaGroupTable(title, rows, label) {
  if (!rows.length) return '';
  return `<div class="card"><div class="card-h"><h2>${title}</h2></div><div class="tbl-wrap"><table class="t"><thead><tr><th></th><th class="num">Orders</th><th class="num">Cancelled</th><th class="num">Average</th><th class="num">Sales (SAR)</th></tr></thead><tbody>
    ${rows.map((g) => `<tr><td>${label(g)}</td><td class="num">${smaN(g.orders)}</td><td class="num">${smaN(g.cancelled)}</td><td class="num">${smaSar(g.average)}</td><td class="num"><b>${smaSar(g.total)}</b></td></tr>`).join('')}</tbody></table></div></div>`;
}

// ───────────────────────── Sales overview ─────────────────────────
async function SmaOverview(main, _p, q) {
  const st = await smaReady(main, 'Spicy Meal App');
  if (!st) return;
  const d = await GET('/api/sma/overview?' + qs({ date: q.date || '' }));
  const t = d.totals, open = d.open_now;
  const openTotal = Object.values(open).reduce((a, b) => a + b, 0);
  const peak = Math.max(1, ...d.hours.map((h) => h.orders));
  main.innerHTML = head('Spicy Meal App', 'Orders from the customer app for one day (Riyadh time), and the orders open right now')
    + `<form class="card card-b no-print filters" id="sma-f"><div class="form-grid"><label class="f">Date<input class="input" type="date" name="date" value="${esc(d.date)}" max="${esc(d.today)}"></label></div>
      <div class="row"><div class="grow"></div><button class="btn primary">Show</button></div></form>
    <div data-pay-att></div>
    <div class="tiles">
      <div class="card tile"><div class="v">${smaN(t.orders)}</div><div class="l">Orders</div></div>
      <div class="card tile"><div class="v">${smaSar(t.total)}</div><div class="l">Sales (SAR, with VAT)</div></div>
      <div class="card tile"><div class="v">${smaSar(t.average)}</div><div class="l">Average order (SAR)</div></div>
      <div class="card tile ${t.cancelled ? 'hot' : ''}"><div class="v">${smaN(t.cancelled)}</div><div class="l">Cancelled</div></div>
      <a class="card tile" href="#/sma-orders?status=active"><div class="v">${smaN(openTotal)}</div><div class="l">Open right now</div></a>
    </div>
    <div class="card"><div class="card-h"><h2>Open right now</h2></div><div class="card-b row">${Object.entries(open).map(([s, n]) => `<a class="lx-chip" href="#/sma-orders?status=${s}">${smaStatus(s)} <b data-noi18n>${smaN(n)}</b></a>`).join('')}</div></div>
    ${smaGroupTable('By branch', d.by_branch, smaName)}
    ${smaGroupTable('Delivery or pickup', d.by_type, (g) => esc(SMA_TYPE[g.key] || g.key))}
    ${smaGroupTable('How customers paid', d.by_payment, (g) => esc(SMA_PAY[g.key] || g.key))}
    <div class="card"><div class="card-h"><h2>Hour by hour</h2></div><div class="tbl-wrap"><table class="t"><thead><tr><th>Hour</th><th class="num">Orders</th><th class="num">Sales (SAR)</th><th></th></tr></thead><tbody>
      ${d.hours.filter((h) => h.orders).map((h) => `<tr><td data-noi18n>${String(h.hour).padStart(2, '0')}:00</td><td class="num">${smaN(h.orders)}</td><td class="num">${smaSar(h.total)}</td>
        <td style="width:40%"><span style="display:block;height:8px;border-radius:4px;background:var(--accent,#b3261e);width:${Math.round((h.orders / peak) * 100)}%"></span></td></tr>`).join('') || '<tr><td colspan="4" class="muted">No orders on this day.</td></tr>'}</tbody></table></div></div>`;
  const f = $('#sma-f', main);
  f.onsubmit = (e) => { e.preventDefault(); location.hash = `#/sma?${qs(Object.fromEntries(new FormData(f)))}`; };
  smaPayAttention(main, st);
  smaFollow();
}

// ───────────────────────── New-order alert ─────────────────────────
/* A sound and a strip under the top bar when a customer places an order. The Spicy Meal App screens ask every 20 seconds
   (smaMark in app.js), also while the tab is in the background; an order counts as new when this browser has not seen it. */
const smaNew = { known: null, list: [], ctx: null };
const smaSoundOn = () => { try { return localStorage.getItem('sma-sound') !== 'off'; } catch { return true; } };
const smaSoundButton = () => `<button class="btn" type="button" data-sma-sound aria-pressed="${smaSoundOn()}">${icon('bell')}<span>${smaSoundOn() ? 'New-order sound: on' : 'New-order sound: off'}</span></button>`;
/** The orders of `newest` this browser has not seen, newest first; everything is seen from now on. The first list is only remembered. */
function smaUnseen(newest) {
  const first = !smaNew.known;
  if (first) smaNew.known = new Set();
  const fresh = newest.filter((o) => !smaNew.known.has(o.id));
  for (const o of fresh) smaNew.known.add(o.id);
  return first ? [] : fresh;
}
function smaNotice(newest) {
  const fresh = Array.isArray(newest) ? smaUnseen(newest) : [];
  if (!fresh.length) return;
  smaNew.list = [...fresh, ...smaNew.list];
  smaStrip();
  if (smaSoundOn()) smaRing();
}
/** Three short double beeps. A browser that has not been clicked yet keeps sound locked: the strip still shows. */
async function smaRing() {
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    const ctx = smaNew.ctx || (smaNew.ctx = new Ctx());
    if (ctx.state !== 'running') await Promise.race([ctx.resume(), new Promise((r) => { setTimeout(r, 500); })]);
    if (ctx.state !== 'running') return;
    for (let i = 0; i < 3; i++) {
      const t = ctx.currentTime + i * 0.55, osc = ctx.createOscillator(), vol = ctx.createGain();
      osc.connect(vol); vol.connect(ctx.destination);
      osc.frequency.setValueAtTime(880, t); osc.frequency.setValueAtTime(1200, t + 0.12);
      vol.gain.setValueAtTime(0.3, t); vol.gain.exponentialRampToValueAtTime(0.01, t + 0.42);
      osc.start(t); osc.stop(t + 0.42);
    }
  } catch { /* no sound on this device: the strip is enough */ }
}
function smaStrip() {
  $('#sma-new')?.remove();
  const [o] = smaNew.list, n = smaNew.list.length;
  if (!o || !$('.shell')) return;
  const el = document.createElement('div');
  el.id = 'sma-new'; el.className = 'sma-new no-print'; el.setAttribute('role', 'alert');
  el.innerHTML = `${icon('bell')}<span class="grow">${n > 1 ? `<b><span data-noi18n>${smaN(n)}</span> <span>new app orders</span></b>` : `<b>New app order</b> <span data-noi18n>${esc(o.order_number || '')} · ${smaBranch(o)}</span>`}</span>
    <a class="btn primary" href="${n > 1 ? '#/sma-orders' : `#/sma-orders/${esc(o.id)}`}">${n > 1 ? 'Show the orders' : 'Open the order'}</a><button class="btn" type="button" data-again>Play the sound again</button><button class="btn ghost" type="button" data-shut>Dismiss</button>`;
  $('#nav').after(el);
  const shut = () => { smaNew.list = []; el.remove(); };
  $('a', el).onclick = shut; $('[data-shut]', el).onclick = shut;
  $('[data-again]', el).onclick = () => smaRing();
}
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-sma-sound]');
  if (!b) return;
  try { localStorage.setItem('sma-sound', smaSoundOn() ? 'off' : 'on'); } catch { toast(tr('This browser does not keep the setting.'), true); }
  b.outerHTML = smaSoundButton();
  if (smaSoundOn()) smaRing(); // lets the person hear it, and unlocks sound in this browser
});

// ───────────────────────── Orders ─────────────────────────
async function SmaOrders(main, _p, q) {
  const st = await smaReady(main, 'App Orders');
  if (!st) return;
  const d = await GET('/api/sma/orders?' + qs({ status: q.status || '', branch: q.branch || '', type: q.type || '', date: q.date || '', q: q.q || '', page: q.page || '' }));
  const pages = Math.max(1, Math.ceil(d.total / d.page_size));
  const link = (page) => `#/sma-orders?${qs({ ...q, page: page || '' })}`;
  main.innerHTML = head('App Orders', 'Orders placed in the customer app, newest first', smaSoundButton())
    + `<form class="card card-b no-print filters" id="sma-f"><div class="form-grid">
      <label class="f">Search<input class="input" type="search" name="q" dir="auto" value="${esc(q.q || '')}" placeholder="Order number, name or phone"></label>
      <label class="f">Status<select class="input" name="status"><option value="">All</option>${opt('active', tr('Open (not delivered or cancelled)'), q.status)}${Object.entries(SMA_STATUS).map(([k, l]) => opt(k, tr(l), q.status)).join('')}</select></label>
      <label class="f">Branch<select class="input" name="branch"><option value="">All branches</option>${d.branches.map((b) => opt(b.id, (LANG === 'ar' && b.name_ar) || b.name_en, q.branch)).join('')}</select></label>
      <label class="f">Type<select class="input" name="type"><option value="">All</option>${Object.entries(SMA_TYPE).map(([k, l]) => opt(k, tr(l), q.type)).join('')}</select></label>
      <label class="f">Date<input class="input" type="date" name="date" value="${esc(q.date || '')}"></label>
    </div><div class="row"><div class="grow"></div><button class="btn primary">Show</button></div></form>
    <div data-pay-att></div>
    <div class="card"><div class="tbl-wrap"><table class="t"><thead><tr><th>Order</th><th>Placed</th><th>Customer</th><th>Branch</th><th>Type</th><th>Status</th><th>Payment</th><th class="num">Total (SAR)</th></tr></thead><tbody>
      ${d.orders.map((o) => `<tr class="clickable" data-href="#/sma-orders/${esc(o.id)}"><td><a href="#/sma-orders/${esc(o.id)}" data-noi18n><b>${esc(o.order_number || '—')}</b></a>${o.is_comped ? ' <span class="badge b-DRAFT">Comped</span>' : ''}</td>
        <td class="nowrap" data-noi18n>${smaTime(o.created_at)}</td><td dir="auto" data-noi18n>${esc(o.customer_name || '')}<div class="muted" dir="ltr">${esc(o.customer_phone || '')}</div></td>
        <td data-noi18n>${smaBranch(o)}</td><td>${esc(SMA_TYPE[o.order_type] || o.order_type || '')}</td><td>${smaStatus(o.status)}</td>
        <td>${esc(o.payment_method === 'cash' ? 'Cash' : 'Card (online)')} ${o.payment_status === 'paid' ? '<span class="badge b-RECEIVED">Paid</span>' : '<span class="badge b-DRAFT">Not paid</span>'}</td>
        <td class="num"><b>${smaSar(o.total)}</b></td></tr>`).join('') || '<tr><td colspan="8" class="muted">No orders match.</td></tr>'}</tbody></table></div>
      <div class="card-b row"><span class="muted"><span data-noi18n>${smaN(d.total)}</span> <span>orders</span></span><div class="grow"></div>
        ${d.page > 0 ? `<a class="btn" href="${link(d.page - 1)}">Newer</a>` : ''}<span class="muted" data-noi18n>${d.page + 1} / ${pages}</span>${d.page + 1 < pages ? `<a class="btn" href="${link(d.page + 1)}">Older</a>` : ''}</div></div>`;
  const f = $('#sma-f', main);
  f.onsubmit = (e) => { e.preventDefault(); location.hash = `#/sma-orders?${qs(Object.fromEntries(new FormData(f)))}`; };
  for (const r of $$('tr[data-href]', main)) r.onclick = (e) => { if (!e.target.closest('a')) location.hash = r.dataset.href; };
  smaPayAttention(main, st);
  smaFollow();
}

const SMA_ATTENTION = [
  ['failed_refunds', 'Refunds that failed', 'Look the payment up in Moyasar first. Refund it there by hand only if Moyasar shows it not refunded.'],
  ['payments_to_refund', 'Paid twice or paid a different amount', 'Check it in Moyasar and give back what was paid by mistake.'],
  ['unconfirmed_payments', 'Paid, but the order was not confirmed', 'The customer paid but has no confirmed order. Check it in Moyasar and contact the customer.'],
  ['retrying_refunds', 'Refunds still being retried', 'The app tries again by itself. Watch them if they stay here.'],
];
/** Card payments that need a person, at the top of the order screens (only when there are any). Needs the ERP account. */
async function smaPayAttention(main, st) {
  const box = $('[data-pay-att]', main);
  if (!box || !st.can_edit) return;
  let d;
  try { d = await GET('/api/sma/payments-attention'); } catch (e) { box.innerHTML = `<div class="note warn"><span>${esc(tr('Could not check card payments that need attention:'))} ${esc(tr(e.message))}</span></div>`; return; }
  if (!d.total) return;
  const amount = (x) => `${smaSar(x.amount)} ${esc(x.currency || 'SAR')}`;
  const order = (x) => (x.order_id ? `<a href="#/sma-orders/${esc(x.order_id)}" data-noi18n><b>${esc(x.order_number || '—')}</b></a>` : `<span data-noi18n>${esc(x.order_number || x.payment_ref || '—')}</span>`);
  box.innerHTML = `<div class="card"><div class="card-h"><h2>Card payments that need attention</h2> <span class="badge b-REJECTED" data-noi18n>${smaN(d.total)}</span></div>
    ${SMA_ATTENTION.filter(([k]) => d[k].total).map(([k, title, what]) => `<div class="card-b"><div class="k">${esc(tr(title))} <span data-noi18n>(${smaN(d[k].total)})</span></div><p class="muted">${esc(tr(what))}</p>
      <div class="tbl-wrap"><table class="t"><tbody>${d[k].items.map((x) => `<tr><td>${order(x)}</td><td class="num nowrap" data-noi18n>${amount(x)}</td>
        <td class="muted" data-noi18n dir="auto">${esc(x.last_error_safe || x.failure_message_safe || x.error || x.kind || '')}</td><td class="nowrap muted" data-noi18n>${smaTime(x.updated_at || x.last_logged_at || x.created_at)}</td></tr>`).join('')}</tbody></table></div></div>`).join('')}</div>`;
}

async function SmaOrder(main, p) {
  const st = await smaReady(main, 'App Order');
  if (!st) return;
  const { order: o, items, payment } = await GET(`/api/sma/orders/${encodeURIComponent(p.id)}`);
  const addr = o.address_snapshot || null;
  const line = (l, v) => `<tr><td colspan="3">${l}</td><td class="num">${smaSar(v)}</td></tr>`;
  main.innerHTML = head(`<span data-noi18n>${esc(o.order_number || '')}</span>`, `${smaStatus(o.status)} · ${esc(SMA_TYPE[o.order_type] || '')} · <span data-noi18n>${smaBranch(o)} · ${smaTime(o.created_at)}</span>`, '<a class="btn" href="#/sma-orders">All orders</a>')
    + `<div class="grid2">
      <div class="card"><div class="card-h"><h2>Customer</h2></div><div class="card-b" data-noi18n><div dir="auto"><b>${esc(o.customer_name || '—')}</b></div><div dir="ltr">${esc(o.customer_phone || '')}</div>
        ${o.notes ? `<p dir="auto">${esc(o.notes)}</p>` : ''}</div>${addr ? smaAddress(addr) : ''}</div>
      <div class="card"><div class="card-h"><h2>Payment and POS</h2></div><div class="card-b"><table class="t"><tbody>
        <tr><td>Payment</td><td>${esc(o.payment_method === 'cash' ? 'Cash' : 'Card (online)')} ${o.payment_status === 'paid' ? '<span class="badge b-RECEIVED">Paid</span>' : '<span class="badge b-DRAFT">Not paid</span>'}</td></tr>
        ${o.paid_at ? `<tr><td>Paid at</td><td data-noi18n>${smaTime(o.paid_at)}</td></tr>` : ''}
        ${payment ? smaPayRows(payment) : ''}
        ${o.refund_state ? `<tr><td>Refund</td><td data-noi18n>${esc(o.refund_state)}</td></tr>` : ''}
        <tr><td>POS (LazyWait)</td><td data-noi18n>${esc(o.lazywait_sync_state || o.sync_status || '—')}${o.lazywait_order_number ? ` · #${esc(o.lazywait_order_number)}` : ''}</td></tr>
        ${o.sync_last_error ? `<tr><td>Last POS error</td><td data-noi18n>${esc(o.sync_last_error)}</td></tr>` : ''}
        ${o.coupon_code ? `<tr><td>Promo code</td><td data-noi18n>${esc(o.coupon_code)}</td></tr>` : ''}
        ${o.loyalty_points_earned || o.loyalty_points_redeemed ? `<tr><td>Loyalty points</td><td><span>Earned</span> <span data-noi18n>${smaN(o.loyalty_points_earned)}</span> · <span>Used</span> <span data-noi18n>${smaN(o.loyalty_points_redeemed)}</span></td></tr>` : ''}
      </tbody></table>${st.can_edit && payment?.provider === 'moyasar' && o.payment_status !== 'paid' ? `<div class="row no-print" style="margin-top:12px"><button class="btn" data-pay-check>Check with Moyasar</button></div>
        <p class="muted no-print">Asks Moyasar whether this payment went through. If it did, the app marks the order paid.</p>` : ''}</div></div></div>
    ${smaOrderActions(o, st)}
    <div class="card"><div class="card-h"><h2>Items</h2></div><div class="tbl-wrap"><table class="t"><thead><tr><th>Item</th><th class="num">Qty</th><th class="num">Price (SAR)</th><th class="num">Total (SAR)</th></tr></thead><tbody>
      ${items.map((i) => `<tr><td data-noi18n dir="auto">${esc((LANG === 'ar' && i.name_ar) || i.name_en)}${i.variant_name_en ? ` · ${esc((LANG === 'ar' && i.variant_name_ar) || i.variant_name_en)}` : ''}${i.addons.map((a) => `<div class="muted">+ ${smaName(a)}${+a.price ? ` · ${smaSar(a.price)}` : ''}</div>`).join('')}${i.note ? `<div class="muted">${esc(i.note)}</div>` : ''}</td>
        <td class="num">${smaN(i.quantity)}</td><td class="num">${smaSar(i.unit_price)}</td><td class="num">${smaSar(i.line_total)}</td></tr>`).join('')}</tbody>
      <tfoot>${line('Subtotal', o.subtotal)}${+o.delivery_fee ? line('Delivery fee', o.delivery_fee) : ''}${+o.discount_amount ? line('Discount', -o.discount_amount) : ''}${+o.loyalty_discount_amount ? line('Points discount', -o.loyalty_discount_amount) : ''}${+o.comp_discount_amount ? line('Comped', -o.comp_discount_amount) : ''}${line('VAT', o.vat_amount)}<tr><td colspan="3"><b>Total</b></td><td class="num"><b>${smaSar(o.total)}</b></td></tr></tfoot></table></div></div>`;
  const again = () => SmaOrder(main, p);
  smaFollow();
  for (const b of $$('[data-to]', main)) {
    b.onclick = () => busy(b, async () => {
      const to = b.dataset.to, paidCard = o.payment_status === 'paid' && o.payment_method !== 'cash';
      const ok = await modal({ title: to === 'cancelled' ? tr('Cancel this order?') : `${tr('Move the order to')} ${tr(SMA_STATUS[to])}?`,
        body: to === 'cancelled' ? `<p>${esc(tr('The customer is told the order is cancelled. This cannot be undone.'))}</p>${paidCard ? `<p class="note warn">${esc(tr('It was paid by card: the app refunds it automatically. Do not refund it by hand as well.'))}</p>` : ''}`
          : `<p>${esc(tr('The customer gets the matching notification from the app.'))}</p>`,
        ok: to === 'cancelled' ? 'Cancel order' : 'Move', okClass: to === 'cancelled' ? 'danger' : 'primary', cancel: 'Keep as it is' });
      if (!ok) return;
      await api('POST', `/api/sma/orders/${encodeURIComponent(o.id)}/status`, { status: to, order_number: o.order_number });
      toast(tr('Order updated in the app')); again();
    });
  }
  const check = $('[data-pay-check]', main);
  if (check) check.onclick = () => busy(check, async () => {
    const r = await api('POST', `/api/sma/orders/${encodeURIComponent(o.id)}/payment-check`);
    toast(r.message || tr(SMA_PAY_CHECK[r.status] || SMA_PAY_CHECK.error), !['paid', 'pending', 'initiated', 'authorized'].includes(r.status));
    again();
  });
  const retry = $('[data-pos-retry]', main);
  if (retry) retry.onclick = () => busy(retry, async () => {
    if (!await modal({ title: tr('Send this order to the POS again?'), body: `<p>${esc(tr('The kitchen gets a new ticket if the POS accepts it.'))}</p>`, ok: 'Send again' })) return;
    await api('POST', `/api/sma/orders/${encodeURIComponent(o.id)}/pos-retry`); toast(tr('Sent to the POS again')); again();
  });
  const hand = $('[data-pos-hand]', main);
  if (hand) hand.onclick = () => busy(hand, async () => {
    const n = await modal({ title: tr('Mark as handled by hand at the POS?'), body: `<p>${esc(tr('Use this when the order was entered at the till by hand. The app stops warning about it.'))}</p>`, input: 'What was done', ok: 'Mark as handled' });
    if (!n) return;
    await api('POST', `/api/sma/orders/${encodeURIComponent(o.id)}/pos-handled`, { note: n }); toast(tr('Marked as handled')); again();
  });
}
/** Where a delivery goes: the address the customer chose, as it was when they ordered. */
function smaAddress(a) {
  const words = [...new Set([a.label, a.description].map((x) => String(x || '').trim()).filter(Boolean))];
  const lat = Number(a.latitude), lng = Number(a.longitude);
  return `<div class="card-b"><b>Delivery address</b>${words.map((w) => `<div dir="auto" data-noi18n>${esc(w)}</div>`).join('')}
    ${a.national_short_address ? `<div><span class="muted">National short address</span> <b dir="ltr" data-noi18n>${esc(a.national_short_address)}</b></div>` : ''}
    ${a.latitude != null && a.longitude != null && (lat || lng) ? `<div><a href="https://www.google.com/maps?q=${encodeURIComponent(`${lat},${lng}`)}" target="_blank" rel="noopener">Open the location on a map</a></div>` : ''}</div>`;
}
const SMA_PAY_STATE = { initiated: 'Started, not paid', pending: 'Waiting', authorized: 'Held on the card, not taken yet', paid: 'Paid', captured: 'Paid', failed: 'Failed', cancelled: 'Cancelled', expired: 'Expired', refunded: 'Refunded' };
const SMA_PAY_CHECK = { paid: 'Moyasar says it is paid. The app marked the order paid.', pending: 'Moyasar has no finished payment for this order yet.', initiated: 'Moyasar has no finished payment for this order yet.',
  authorized: 'The amount is held on the card but not taken yet.', failed: 'Moyasar says the payment failed.', refunded: 'Moyasar says this payment was refunded.', unavailable: 'Moyasar could not be reached. Try again in a minute.', error: 'The app could not check this payment. Try again in a minute.' };
/** The latest card payment attempt of an order. */
function smaPayRows(p) {
  const row = (l, v) => `<tr><td>${l}</td><td data-noi18n dir="auto">${v}</td></tr>`;
  const card = [p.card_scheme, p.card_last_four ? `•••• ${p.card_last_four}` : ''].filter(Boolean).join(' ');
  return `<tr><td>Card payment</td><td>${esc(SMA_PAY_STATE[p.status] || p.status || '—')}${p.mode === 'test' ? ' <span class="badge b-REJECTED">Test payment, no real money</span>' : ''}</td></tr>`
    + (card ? row('Card', `<span dir="ltr">${esc(card)}</span>`) : '')
    + (p.provider_ref ? row('Payment number', `<span dir="ltr" style="overflow-wrap:anywhere">${esc(p.provider_ref)}</span>`) : '')
    + (p.failure_message_safe ? row('Why it failed', esc(p.failure_message_safe)) : '')
    + (p.last_verified_at ? row('Last checked', smaTime(p.last_verified_at)) : '');
}
/** The buttons that change an order: the next statuses the app allows, and the POS fixes. */
function smaOrderActions(o, st) {
  const next = SMA_NEXT[o.status] || [];
  const posStuck = o.status !== 'cancelled' && (['failed', 'blocked', 'confirmation_required'].includes(o.lazywait_sync_state) || o.sync_status === 'failed');
  if (!next.length && !posStuck) return '';
  if (!st.can_edit) return `<div class="card"><div class="card-h"><h2>Change this order</h2></div><div class="card-b">${smaNoEdit}</div></div>`;
  return `<div class="card no-print"><div class="card-h"><h2>Change this order</h2></div><div class="card-b row">
    ${next.map((to) => `<button class="btn ${to === 'cancelled' ? 'danger' : 'primary'}" data-to="${to}">${to === 'cancelled' ? 'Cancel order' : `<span>Move to</span> <span>${esc(SMA_STATUS[to])}</span>`}</button>`).join('')}
    ${posStuck ? '<button class="btn" data-pos-retry>Send to the POS again</button><button class="btn" data-pos-hand>Handled by hand at the POS</button>' : ''}</div></div>`;
}

// ───────────────────────── Menu ─────────────────────────
async function SmaMenu(main, _p, q) {
  const st = await smaReady(main, 'App Menu');
  if (!st) return;
  const d = await GET('/api/sma/menu');
  const build = st.can_edit;
  const arrows = (kind, x, i, n) => `<button type="button" class="btn sm" data-move="up" data-${kind}="${esc(x.id)}" ${i ? '' : 'disabled'} aria-label="Up">↑</button><button type="button" class="btn sm" data-move="down" data-${kind}="${esc(x.id)}" ${i < n - 1 ? '' : 'disabled'} aria-label="Down">↓</button>`;
  const w = String(q.q || '').trim().toLowerCase();
  const hit = (p) => !w || `${p.name_en} ${p.name_ar}`.toLowerCase().includes(w);
  const cats = d.categories, groupName = (gid) => { const g = d.groups.find((x) => x.id === gid); return g ? smaName(g) : ''; };
  main.innerHTML = head('App Menu', 'Categories, items, sizes, add-ons and prices as customers see them in the app', build ? '<button class="btn" data-add-group>Add add-on group</button><button class="btn primary" data-add-cat>Add category</button>' : '')
    + `<form class="card card-b no-print filters" id="sma-f"><div class="form-grid"><label class="f">Search<input class="input" type="search" name="q" dir="auto" value="${esc(q.q || '')}"></label></div><div class="row"><div class="grow"></div><button class="btn primary">Show</button></div></form>
    ${build ? '<div class="note"><span>Changes here reach the customer app at once.</span></div>' : smaNoEdit}`
    + cats.map((c, ci) => {
      const all = d.products.filter((p) => p.category_id === c.id), items = all.filter(hit);
      if (!items.length && (w || !build)) return '';
      return `<div class="card"><div class="card-h"><h2 data-noi18n>${smaName(c)}</h2>${c.is_active ? '' : ' <span class="badge b-DRAFT">Hidden</span>'}
        ${build ? `<div class="grow"></div><div class="row no-print" style="gap:6px">${w ? '' : arrows('cat', c, ci, cats.length)}<button class="btn sm" data-edit-cat="${esc(c.id)}">Edit</button><button class="btn sm" data-add-item="${esc(c.id)}">Add item</button></div>` : ''}</div>
        ${items.length ? `<div class="tbl-wrap"><table class="t"><thead><tr><th>Item</th><th>Sizes</th><th>Add-ons</th><th class="num">Price (SAR)</th><th class="num">Calories</th><th>Earns points</th><th>Shown</th>${build ? '<th class="no-print"></th>' : ''}</tr></thead><tbody>
        ${items.map((p) => `<tr><td dir="auto"><b data-noi18n>${smaName(p)}</b>${p.image_url ? ` <a class="muted" href="${esc(p.image_url)}" target="_blank" rel="noopener">Picture</a>` : ''}</td>
          <td>${p.variants.map((v) => `<div class="row" style="gap:6px;margin:2px 0"><span data-noi18n>${esc((LANG === 'ar' && v.name_ar) || v.name_en)}</span> <span class="muted" data-noi18n>${smaSar(v.price)}</span>${v.is_active ? '' : ' <span class="muted">(off)</span>'}${build ? `<button class="btn sm ghost no-print" data-edit-size="${esc(v.id)}">Edit</button>` : ''}</div>`).join('') || '<span class="muted">—</span>'}
            ${build ? `<div class="no-print"><button class="btn sm ghost" data-add-size="${esc(p.id)}">Add size</button></div>` : ''}</td>
          <td data-noi18n>${p.group_ids.map(groupName).filter(Boolean).join('<br>') || '<span class="muted">—</span>'}</td>
          <td class="num">${smaSar(p.price)}</td><td class="num">${p.calories ?? '—'}</td><td>${smaYes(p.earns_loyalty_points)}</td><td>${smaYes(p.is_active)}</td>
          ${build ? `<td class="no-print"><div class="row" style="gap:6px;flex-wrap:nowrap">${w ? '' : arrows('product', p, all.indexOf(p), all.length)}<button class="btn sm" data-edit-item="${esc(p.id)}">Edit</button></div></td>` : ''}</tr>`).join('')}</tbody></table></div>`
        : '<div class="card-b muted">No items in this category yet.</div>'}</div>`;
    }).join('')
    + `<div class="card"><div class="card-h"><h2>Add-on groups</h2></div>${d.groups.length ? `<div class="tbl-wrap"><table class="t"><thead><tr><th>Group</th><th>Choose</th><th>Add-ons (SAR)</th><th class="num">Items</th>${build ? '<th class="no-print"></th>' : ''}</tr></thead><tbody>
      ${d.groups.map((g) => `<tr><td><b data-noi18n>${smaName(g)}</b></td><td>${g.min_select ? `<span>At least</span> ${g.min_select}` : '<span>Optional</span>'}${g.max_select ? `, <span>at most</span> ${g.max_select}` : ''}</td>
        <td>${g.addons.map((m) => `<div class="row" style="gap:6px;margin:2px 0"><span data-noi18n>${smaName(m)}</span> <span class="muted" data-noi18n>${smaSar(m.price)}</span>${m.is_active ? '' : ' <span class="muted">(off)</span>'}${build ? `<button class="btn sm ghost no-print" data-edit-addon="${esc(m.id)}">Edit</button>` : ''}</div>`).join('') || '<span class="muted">—</span>'}
          ${build ? `<div class="no-print"><button class="btn sm ghost" data-add-addon="${esc(g.id)}">Add add-on</button></div>` : ''}</td>
        <td class="num">${g.items}</td>${build ? `<td class="no-print"><button class="btn sm" data-edit-group="${esc(g.id)}">Edit</button></td>` : ''}</tr>`).join('')}</tbody></table></div>` : '<div class="card-b muted">No add-on groups yet.</div>'}</div>`;
  const again = () => SmaMenu(main, _p, q);
  const f = $('#sma-f', main);
  f.onsubmit = (e) => { e.preventDefault(); location.hash = `#/sma-menu?${qs(Object.fromEntries(new FormData(f)))}`; };
  if (!build) return;
  for (const b of $$('[data-move]', main)) {
    b.onclick = () => busy(b, async () => {
      await api('POST', '/api/sma/menu/move', { dir: b.dataset.move, ...(b.dataset.cat ? { category_id: b.dataset.cat } : { product_id: b.dataset.product }) }); again();
    });
  }
  const catOf = (cid) => cats.find((c) => c.id === cid), itemOf = (pid) => d.products.find((p) => p.id === pid), groupOf = (gid) => d.groups.find((g) => g.id === gid);
  $('[data-add-cat]', main).onclick = () => smaCategoryForm(null, again);
  $('[data-add-group]', main).onclick = () => smaGroupForm(null, again);
  for (const b of $$('[data-edit-cat]', main)) b.onclick = () => smaCategoryForm(catOf(b.dataset.editCat), again);
  for (const b of $$('[data-add-item]', main)) b.onclick = () => smaItemForm(null, d, b.dataset.addItem, again);
  for (const b of $$('[data-edit-item]', main)) b.onclick = () => smaItemForm(itemOf(b.dataset.editItem), d, null, again);
  for (const b of $$('[data-add-size]', main)) b.onclick = () => smaSizeForm(null, itemOf(b.dataset.addSize), again);
  for (const b of $$('[data-edit-size]', main)) {
    b.onclick = () => { const p = d.products.find((x) => x.variants.some((v) => v.id === b.dataset.editSize)); smaSizeForm(p.variants.find((v) => v.id === b.dataset.editSize), p, again); };
  }
  for (const b of $$('[data-edit-group]', main)) b.onclick = () => smaGroupForm(groupOf(b.dataset.editGroup), again);
  for (const b of $$('[data-add-addon]', main)) b.onclick = () => smaAddonForm(null, groupOf(b.dataset.addAddon), again);
  for (const b of $$('[data-edit-addon]', main)) {
    b.onclick = () => { const g = d.groups.find((x) => x.addons.some((m) => m.id === b.dataset.editAddon)); smaAddonForm(g.addons.find((m) => m.id === b.dataset.editAddon), g, again); };
  }
}
const smaField = (label, name, value, extra = '') => `<label class="f">${label}<input class="input" name="${name}" value="${esc(value ?? '')}" ${extra}></label>`;
const smaCheck = (label, name, on) => `<label class="row" style="gap:6px"><input type="checkbox" name="${name}" ${on ? 'checked' : ''}><span>${label}</span></label>`;
/** The form's values, with each tick box sent as true or false (a form leaves an unticked box out). */
const smaValues = (form) => { const v = Object.fromEntries(new FormData(form)); for (const c of $$('input[type=checkbox]', form)) v[c.name] = c.checked; return v; };
/** A "Delete" button in a pop-up's footer: asks first, then deletes and closes. */
function smaDeleteButton(f, h, ask, url, done, warn = 'It is removed from the customer app at once. To take it off the menu for now, untick "Shown" instead.') {
  const del = $('[data-del]', f);
  if (!del) return;
  del.onclick = async () => {
    if (!await modal({ title: ask, body: `<p>${esc(tr(warn))}</p>`, ok: 'Delete', okClass: 'danger' })) return;
    await busy(del, async () => { await api('DELETE', url); toast(tr('Deleted in the app')); h.close('deleted'); done(); });
  };
}
const smaDelExtra = (on) => (on ? `<button type="button" class="btn ghost danger" data-del>${icon('x')}<span>Delete</span></button>` : '');

async function smaCategoryForm(c, done) {
  const saved = await dialog({ title: c ? 'Edit category' : 'Add category', extra: smaDelExtra(c),
    body: `<div class="form-grid">${smaField('Name (English)', 'name_en', c?.name_en, 'required maxlength="120" dir="ltr"')}${smaField('Name (Arabic)', 'name_ar', c?.name_ar, 'required maxlength="120" dir="rtl"')}</div>
      ${smaCheck('Shown in the app', 'is_active', c ? c.is_active : true)}`,
    onOpen: (f, h) => smaDeleteButton(f, h, 'Delete this category?', `/api/sma/menu/categories/${c?.id}`, done),
    onOk: async (form) => { const v = smaValues(form); await (c ? api('PUT', `/api/sma/menu/categories/${c.id}`, v) : api('POST', '/api/sma/menu/categories', v)); return true; } });
  if (saved === true) { toast(tr('Saved in the app')); done(); }
}

async function smaItemForm(p, d, categoryId, done) {
  const cats = d.categories, on = new Set(p?.group_ids || []);
  const saved = await dialog({ title: p ? 'Edit item' : 'Add item', wide: true, extra: smaDelExtra(p),
    body: `<div class="form-grid">${smaField('Name (English)', 'name_en', p?.name_en, 'required maxlength="160" dir="ltr"')}${smaField('Name (Arabic)', 'name_ar', p?.name_ar, 'required maxlength="160" dir="rtl"')}
      <label class="f">Category<select class="input" name="category_id">${cats.map((c) => opt(c.id, (LANG === 'ar' && c.name_ar) || c.name_en, p ? p.category_id : categoryId)).join('')}</select></label>
      ${smaField('Price (SAR, with VAT)', 'price', p?.price, 'required inputmode="decimal"')}${smaField('Calories', 'calories', p?.calories, 'inputmode="numeric"')}</div>
      <label class="f">Description (English)<textarea class="input" name="description_en" maxlength="1000" dir="ltr" rows="2">${esc(p?.description_en || '')}</textarea></label>
      <label class="f">Description (Arabic)<textarea class="input" name="description_ar" maxlength="1000" dir="rtl" rows="2">${esc(p?.description_ar || '')}</textarea></label>
      <div class="row" style="gap:18px;flex-wrap:wrap">${smaCheck('Shown in the app', 'is_active', p ? p.is_active : true)}${smaCheck('Earns loyalty points', 'earns_loyalty_points', p ? p.earns_loyalty_points : true)}</div>
      <label class="f">Picture${p?.image_url ? ` <a class="muted" href="${esc(p.image_url)}" target="_blank" rel="noopener">Open the current picture</a>` : ''}<input class="input" type="file" name="picture" accept="image/jpeg,image/png,image/webp"></label>
      ${p?.image_url ? smaCheck('Remove the picture', 'no_picture', false) : ''}
      ${d.groups.length ? `<div class="k">Add-on groups offered with this item</div><div class="row" style="gap:6px 18px;flex-wrap:wrap">${[...d.groups].sort((a, b) => ((p?.group_ids || []).indexOf(a.id) + 1 || 999) - ((p?.group_ids || []).indexOf(b.id) + 1 || 999)).map((g) => `<label class="row" style="gap:6px"><input type="checkbox" data-group value="${esc(g.id)}" ${on.has(g.id) ? 'checked' : ''}><span data-noi18n>${smaName(g)}</span></label>`).join('')}</div>` : ''}
      ${p?.variants?.length ? '<p class="muted">This item has sizes: customers pay the price of the size they choose.</p>' : ''}`,
    onOpen: (f, h) => smaDeleteButton(f, h, 'Delete this item?', `/api/sma/menu/items/${p?.id}`, done),
    onOk: async (form) => {
      const v = smaValues(form), file = $('[name=picture]', form).files[0];
      delete v.picture; const drop = v.no_picture; delete v.no_picture;
      const groups = $$('[data-group]', form).filter((x) => x.checked).map((x) => x.value);
      const picture = file ? await shrinkPhoto(file) : null; // made small in the browser, like branch photos
      const row = await (p ? api('PUT', `/api/sma/menu/items/${p.id}`, v) : api('POST', '/api/sma/menu/items', v));
      try {
        if (String(groups) !== String(p?.group_ids || [])) await api('PUT', `/api/sma/menu/items/${row.id}/addons`, { group_ids: groups });
        if (picture) await api('POST', `/api/sma/menu/items/${row.id}/picture`, { data: picture });
        else if (drop) await api('DELETE', `/api/sma/menu/items/${row.id}/picture`);
      } catch (e) { toast(`${tr('The item is saved, but not all of it:')} ${tr(e.message)}`); } // the item is saved: do not offer to save it twice
      return true;
    } });
  if (saved === true) { toast(tr('Saved in the app')); done(); }
}

async function smaSizeForm(v, p, done) {
  const saved = await dialog({ title: `${tr(v ? 'Edit size' : 'Add size')}: ${(LANG === 'ar' && p.name_ar) || p.name_en}`, rawTitle: true, extra: smaDelExtra(v),
    body: `<div class="form-grid">${smaField('Name (English)', 'name_en', v?.name_en, 'required maxlength="80" dir="ltr" placeholder="Large"')}${smaField('Name (Arabic)', 'name_ar', v?.name_ar, 'required maxlength="80" dir="rtl"')}
      ${smaField('Price (SAR, with VAT)', 'price', v?.price, 'required inputmode="decimal"')}${smaField('Calories', 'calories', v?.calories, 'inputmode="numeric"')}</div>
      ${smaCheck('Shown in the app', 'is_active', v ? v.is_active : true)}`,
    onOpen: (f, h) => smaDeleteButton(f, h, 'Delete this size?', `/api/sma/menu/sizes/${v?.id}`, done),
    onOk: async (form) => { const x = smaValues(form); await (v ? api('PUT', `/api/sma/menu/sizes/${v.id}`, x) : api('POST', `/api/sma/menu/items/${p.id}/sizes`, x)); return true; } });
  if (saved === true) { toast(tr('Saved in the app')); done(); }
}

// ───────────────────────── POS link (LazyWait) ─────────────────────────
const SMA_POS_KINDS = [['branch', 'Branches'], ['category', 'Categories'], ['product', 'Items'], ['modifier_group', 'Add-on groups'], ['modifier', 'Add-ons']];
const SMA_POS_LEVEL = { same: ['Same name', 'RECEIVED'], close: ['Close name, check it', 'SUBMITTED'], weak: ['Weak, check it', 'SUBMITTED'] };
const smaPosName = (x) => esc(x.name_en || x.name_ar || x.name_other || x.id);
async function SmaPos(main, _p, q) {
  const st = await smaReady(main, 'App POS Link');
  if (!st) return;
  const d = await GET('/api/sma/pos');
  const build = st.can_edit, s = d.settings;
  const kind = SMA_POS_KINDS.some(([k]) => k === q.kind) ? q.kind : 'branch', only = q.show !== 'all';
  const K = d.kinds[kind], rows = K.rows.filter((r) => !only || !r.current);
  const done = (k) => d.kinds[k].rows.filter((r) => r.current).length;
  const link = (x) => `#/sma-pos?${qs({ kind: q.kind || '', show: q.show || '', ...x })}`;
  const ok = (b, l) => `<div class="row" style="gap:6px">${b ? '<span class="badge b-RECEIVED">Done</span>' : '<span class="badge b-REJECTED">Not yet</span>'}<span>${l}</span></div>`;
  main.innerHTML = head('App POS Link', 'How app orders reach the LazyWait tills: the connection, the POS menu, and which app item is which POS item')
    + (build ? '' : smaNoEdit)
    + `<div class="grid2"><div class="card"><div class="card-h"><h2>Connection</h2><div class="grow"></div>${build ? '<button class="btn sm" data-settings>Edit</button>' : ''}</div><div class="card-b"><table class="t"><tbody>
      <tr><td>Link</td><td>${smaYes(s.enabled)}</td></tr>
      <tr><td>POS address</td><td dir="ltr" data-noi18n>${esc(s.base_url || '—')}</td></tr>
      <tr><td>Client ID</td><td dir="ltr" data-noi18n>${esc(s.client_id || '—')}</td></tr>
      <tr><td>API token</td><td>${s.keys.api_token ? '<span>Set</span>' : '<span class="muted">Not set</span>'}</td></tr>
      <tr><td>Webhook secret</td><td>${s.keys.webhook_secret ? '<span>Set</span>' : '<span class="muted">Not set</span>'}</td></tr></tbody></table></div></div>
    <div class="card"><div class="card-h"><h2>Ready to send orders</h2></div><div class="card-b">
      ${ok(d.ready.keys, tr('Address, client ID and API token are set'))}${ok(d.ready.branch, tr('At least one shown branch is matched'))}${ok(d.ready.items, tr('Every shown item is matched'))}</div></div></div>
    <div class="card"><div class="card-h"><h2>POS menu</h2><div class="grow"></div>${build ? '<div class="row no-print" style="gap:6px"><button class="btn" data-pull>Get the POS menu</button><button class="btn danger" data-import>Copy into the app menu</button></div>' : ''}</div>
      <div class="card-b"><p>${d.last_pull_at ? `<span>Last fetched</span> <span data-noi18n>${smaTime(d.last_pull_at)}</span>` : '<span class="muted">Not fetched yet.</span>'}</p>
      <div class="row" style="gap:6px;flex-wrap:wrap">${[['branch', 'Branches'], ['category', 'Categories'], ['item', 'Items'], ['addon_group', 'Add-on groups'], ['addon', 'Add-ons']].map(([k, l]) => `<span class="lx-chip"><span>${l}</span> <b data-noi18n>${smaN(d.counts[k])}</b></span>`).join('')}</div>
      <p class="muted">Getting the POS menu changes nothing in the app: it only brings the POS names for matching. Copying it into the app menu takes names and prices from the POS, adds what is new, and hides what the POS no longer has.</p></div></div>
    <div class="card"><div class="card-h no-print"><div class="seg">${SMA_POS_KINDS.map(([k, l]) => `<a class="${k === kind ? 'on' : ''}" href="${link({ kind: k })}"><span>${l}</span> <span data-noi18n>${done(k)}/${d.kinds[k].rows.length}</span></a>`).join('')}</div>
      <div class="grow"></div><div class="seg"><a class="${only ? 'on' : ''}" href="${link({ show: '' })}">Not matched</a><a class="${only ? '' : 'on'}" href="${link({ show: 'all' })}">All</a></div></div>
      ${rows.length ? `<div class="tbl-wrap"><table class="t"><thead><tr><th>App name</th><th>In the POS</th>${build ? '<th class="no-print"></th>' : ''}</tr></thead><tbody>
      ${rows.map((r) => `<tr><td dir="auto"><b data-noi18n>${smaName(r)}</b>${r.is_active ? '' : ' <span class="badge b-DRAFT">Hidden</span>'}</td>
        <td>${r.current ? `<span data-noi18n dir="auto">${esc(r.current_name || r.current)}</span>${r.current_missing ? ' <span class="badge b-REJECTED">Not in the POS menu fetched last</span>' : ''}`
          : r.suggestion ? `<span class="muted">Suggested:</span> <span data-noi18n dir="auto">${smaPosName(K.pos.find((x) => x.id === r.suggestion.id) || { id: r.suggestion.id })}</span> <span class="badge b-${SMA_POS_LEVEL[r.suggestion.level][1]}">${esc(tr(SMA_POS_LEVEL[r.suggestion.level][0]))}</span>` : '<span class="muted">Not matched</span>'}</td>
        ${build ? `<td class="no-print nowrap"><button class="btn sm" data-match="${esc(r.id)}">${r.current ? 'Change' : 'Match'}</button>${r.current ? ` <button class="btn sm ghost" data-unmatch="${esc(r.id)}">Remove match</button>` : ''}</td>` : ''}</tr>`).join('')}</tbody></table></div>`
        : `<div class="card-b muted">${only ? 'Everything here is matched.' : 'Nothing here yet.'}</div>`}</div>`;
  const again = () => SmaPos(main, _p, q);
  if (!build) return;
  $('[data-settings]', main).onclick = () => smaPosSettings(s, again);
  $('[data-pull]', main).onclick = (e) => busy(e.currentTarget, async () => {
    const r = await api('POST', '/api/sma/pos/pull');
    toast(r.status === 'success' ? tr('POS menu fetched') : `${tr('POS menu fetched, but not all of it:')} ${r.errors.map((x) => x.message).join('; ')}`); again();
  });
  $('[data-import]', main).onclick = async (e) => {
    const b = e.currentTarget;
    if (!await modal({ title: 'Copy the POS menu into the app?', ok: 'Copy into the app menu', okClass: 'danger',
      body: `<p>${esc(tr('Names, prices, categories and the order of items in the customer app are replaced by the POS ones at once. New POS branches, categories and items are added, and app items the POS no longer has are hidden (not deleted). Pictures you added are kept.'))}</p><p class="muted">${esc(tr('Get the POS menu first, so the copy is up to date.'))}</p>` })) return;
    await busy(b, async () => {
      const r = await api('POST', '/api/sma/pos/import');
      const n = (x) => (x ? `${x.created || 0} ${tr('added')}, ${x.updated || 0} ${tr('updated')}${x.deactivated != null ? `, ${x.deactivated} ${tr('hidden')}` : ''}` : '0');
      toast(`${tr('The app menu is copied from the POS.')} ${tr('Categories')}: ${n(r.categories)}. ${tr('Items')}: ${n(r.products)}. ${tr('Sizes')}: ${n(r.variants)}.`);
      again();
    });
  };
  for (const b of $$('[data-match]', main)) b.onclick = () => smaPosMatch(kind, K, K.rows.find((r) => r.id === b.dataset.match), again);
  for (const b of $$('[data-unmatch]', main)) {
    b.onclick = () => busy(b, async () => {
      const r = K.rows.find((x) => x.id === b.dataset.unmatch);
      if (!await modal({ title: `${tr('Remove the POS match')}: ${(LANG === 'ar' && r.name_ar) || r.name_en}?`, rawTitle: true, ok: 'Remove match', okClass: 'danger', body: `<p>${esc(tr('App orders with it can no longer be sent to the POS until it is matched again.'))}</p>` })) return;
      await api('POST', '/api/sma/pos/unmatch', { kind, id: r.id }); toast(tr('Match removed')); again();
    });
  }
}

async function smaPosSettings(s, done) {
  const saved = await dialog({ title: 'POS connection',
    body: `${smaCheck('Link on (app orders are sent to the POS)', 'enabled', s.enabled)}
      <div class="form-grid">${smaField('POS address', 'base_url', s.base_url, 'required maxlength="200" dir="ltr" placeholder="https://apiv2-dev.lazywait.com/v1"')}${smaField('Client ID', 'client_id', s.client_id, 'required maxlength="200" dir="ltr"')}
      ${smaField(`${tr('API token')} (${tr(s.keys.api_token ? 'set: leave empty to keep it' : 'not set')})`, 'api_token', '', 'type="password" autocomplete="off" maxlength="500" dir="ltr"')}
      ${smaField(`${tr('Webhook secret')} (${tr(s.keys.webhook_secret ? 'set: leave empty to keep it' : 'not set')})`, 'webhook_secret', '', 'type="password" autocomplete="off" maxlength="500" dir="ltr"')}</div>
      <p class="muted">The keys are kept only in the app's server. Nobody can read them back here.</p>`,
    onOk: async (form) => { await api('PUT', '/api/sma/pos/settings', { ...smaValues(form), updated_at: s.updated_at }); return true; } });
  if (saved === true) { toast(tr('Saved in the app')); done(); }
}

async function smaPosMatch(kind, K, r, done) {
  const pos = [...K.pos].sort((a, b) => (a.id === r.suggestion?.id ? -1 : b.id === r.suggestion?.id ? 1 : 0));
  const pick = r.current || r.suggestion?.id || pos[0]?.id || ''; // the record the list opens on, so its prices are listed too
  const prices = (id) => (K.pos.find((x) => x.id === id)?.prices || []);
  const priceOpts = (id, cur) => prices(id).map((p) => opt(p.id, `${p.name || tr('Price')}${p.price != null ? ` · ${smaSar(p.price)}` : ''}`, cur)).join('');
  const saved = await dialog({ title: `${tr('Match to the POS')}: ${(LANG === 'ar' && r.name_ar) || r.name_en}`, rawTitle: true,
    body: pos.length ? `<label class="f">POS record<select class="input" name="pos_id" data-noi18n>${pos.map((x) => opt(x.id, `${x.name_en || x.name_ar || x.name_other || x.id}${x.name_ar && x.name_en ? ` · ${x.name_ar}` : ''}`, pick)).join('')}</select></label>
      ${kind === 'product' ? `<label class="f">POS price<select class="input" name="price_id" data-noi18n>${priceOpts(pick, r.price_id)}</select></label><p class="muted">The price the till charges for this item when the order arrives.</p>` : ''}`
      : `<p>${esc(tr('The POS menu has none of these yet. Get the POS menu first.'))}</p>`,
    onOpen: (f) => { const sel = $('[name=pos_id]', f), pr = $('[name=price_id]', f); if (sel && pr) sel.onchange = () => { pr.innerHTML = priceOpts(sel.value, ''); }; },
    onOk: async (form) => { if (!pos.length) return true; const v = Object.fromEntries(new FormData(form)); await api('POST', '/api/sma/pos/match', { kind, id: r.id, ...v }); return 'saved'; } });
  if (saved === 'saved') { toast(tr('Matched')); done(); }
}

// ───────────────────────── Branches ─────────────────────────
const smaMinutes = (m) => (m % 60 ? `${m} ${tr('minutes')}` : m === 60 ? tr('1 hour') : `${m / 60} ${tr('hours')}`);
const SMA_REQ_STATUS = { accepted: ['b-RECEIVED', 'Accepted'], declined: ['b-REJECTED', 'Declined'], cancelled: ['b-DRAFT', 'Withdrawn by the branch'], expired: ['b-DRAFT', 'Expired'] };
/** Branches' requests to close delivery for a while: waiting ones with Close / Decline, and the last answered ones. */
function smaRequestsCard(rq, branches, canEdit) {
  const bname = (bid) => { const b = branches.find((x) => x.id === bid); return b ? smaName(b) : ''; };
  const reason = (k) => tr((SMA_DELIVERY_REASONS.find(([x]) => x === k) || [k, k])[1]);
  const pending = rq.pending.map((r) => `<tr><td data-noi18n dir="auto"><b>${esc(bname(r.branch_id))}</b></td><td>${esc(smaMinutes(r.requested_minutes))}</td><td>${esc(reason(r.reason_code))}${r.note ? `<div class="muted" data-noi18n dir="auto">${esc(r.note)}</div>` : ''}</td>
      <td><span data-noi18n dir="auto">${esc(r.requested_by_name)}</span><div class="muted" data-noi18n>${smaTime(r.requested_at)}</div></td>
      <td>${r.overdue ? '<span class="badge b-DRAFT">Expired</span>' : `<span data-noi18n>${smaTime(r.expires_at)}</span>`}</td>
      ${canEdit ? `<td class="no-print nowrap"><button class="btn sm danger" data-answer="${esc(r.id)}" data-accept="1">Close delivery</button> <button class="btn sm" data-answer="${esc(r.id)}" data-accept="0">Decline</button></td>` : ''}</tr>`).join('');
  const answered = rq.answered.map((r) => { const [cls, label] = SMA_REQ_STATUS[r.status] || ['b-DRAFT', r.status]; return `<tr><td data-noi18n dir="auto">${esc(bname(r.branch_id))}</td><td>${esc(smaMinutes(r.applied_minutes || r.requested_minutes))}</td><td>${esc(reason(r.reason_code))}</td>
      <td><span class="badge ${cls}">${esc(tr(label))}</span>${r.resolution_note ? `<div class="muted" data-noi18n dir="auto">${esc(r.resolution_note)}</div>` : ''}</td><td><span data-noi18n dir="auto">${esc(r.resolved_by_name)}</span><div class="muted" data-noi18n>${r.resolved_at ? smaTime(r.resolved_at) : ''}</div></td></tr>`; }).join('');
  return `<div class="card"><div class="card-h"><h2>Requests to close delivery</h2>${rq.pending.length ? `<span class="badge b-SUBMITTED" data-noi18n>${rq.pending.length}</span>` : ''}</div>
    ${pending ? `<div class="tbl-wrap"><table class="t"><thead><tr><th>Branch</th><th>How long</th><th>Reason</th><th>Asked by</th><th>Answer by</th>${canEdit ? '<th class="no-print"></th>' : ''}</tr></thead><tbody>${pending}</tbody></table></div>` : '<p class="muted" style="padding:8px 12px">No branch is waiting for an answer.</p>'}
    ${answered ? `<details style="padding:8px 12px"><summary>Answered recently</summary><div class="tbl-wrap"><table class="t"><thead><tr><th>Branch</th><th>How long</th><th>Reason</th><th>Answer</th><th>Answered by</th></tr></thead><tbody>${answered}</tbody></table></div></details>` : ''}</div>`;
}

async function SmaBranches(main) {
  const st = await smaReady(main, 'App Branches');
  if (!st) return;
  const [rows, rq] = await Promise.all([GET('/api/sma/branches'), GET('/api/sma/delivery-requests').catch(() => null)]);
  main.innerHTML = head('App Branches', 'Each branch in the customer app: open for pickup and delivery, fees and delivery time', '<a class="btn" href="#/sma-map">Delivery map</a>')
    + (rq ? smaRequestsCard(rq, rows, st.can_edit) : '')
    + `<div class="card"><div class="tbl-wrap"><table class="t"><thead><tr><th>Branch</th><th>Shown</th><th>Pickup</th><th>Delivery</th><th class="num">Delivery fee</th><th class="num">Minimum order</th><th class="num">Delivery minutes</th><th>Phone</th>${st.can_edit ? '<th class="no-print"></th>' : ''}</tr></thead><tbody>
      ${rows.map((b) => `<tr><td data-noi18n dir="auto"><a href="#/sma-branches/${esc(b.id)}"><b>${smaName(b)}</b></a><div class="muted">${esc((LANG === 'ar' && b.address_ar) || b.address_en || '')}</div></td><td>${smaYes(b.is_active)}</td><td>${smaYes(b.pickup_enabled)}</td>
        <td>${smaYes(b.delivery_enabled)}${b.delivery_temporarily_closed ? ` <span class="badge b-REJECTED">Paused</span>${b.delivery_closed_until ? ` <span class="muted"><span>until</span> <span data-noi18n>${smaTime(b.delivery_closed_until)}</span></span>` : ''}` : ''}</td>
        <td class="num">${smaSar(b.delivery_fee)}</td><td class="num">${smaSar(b.min_delivery_order)}</td><td class="num">${b.estimated_delivery_minutes ?? '—'}</td><td dir="ltr" data-noi18n>${esc(b.phone || '')}</td>
        ${st.can_edit ? `<td class="no-print nowrap">${b.delivery_enabled ? (b.delivery_temporarily_closed ? `<button class="btn sm" data-resume="${esc(b.id)}">Resume delivery</button>` : `<button class="btn sm" data-pause="${esc(b.id)}">Pause delivery</button>`) : ''}</td>` : ''}</tr>`).join('') || '<tr><td colspan="8" class="muted">No branches.</td></tr>'}</tbody></table></div></div>
    ${st.can_edit ? '' : smaNoEdit}`;
  const name = (bid) => { const b = rows.find((x) => x.id === bid); return b ? ((LANG === 'ar' && b.name_ar) || b.name_en) : ''; };
  for (const btn of $$('[data-pause]', main)) {
    btn.onclick = async () => {
      const bid = btn.dataset.pause;
      const done = await dialog({ title: `${tr('Pause delivery')}: ${name(bid)}`, rawTitle: true, ok: 'Pause delivery', okClass: 'danger', body: `<p>${esc(tr('Customers cannot order delivery from this branch until it opens again. Pickup stays open.'))}</p>${smaPauseFields(SMA_DELIVERY_REASONS)}`,
        onOk: async (f) => { await api('POST', `/api/sma/branches/${encodeURIComponent(bid)}/delivery-pause`, Object.fromEntries(new FormData(f))); return true; } });
      if (done) { toast(tr('Delivery paused in the app')); SmaBranches(main); }
    };
  }
  for (const btn of $$('[data-answer]', main)) {
    btn.onclick = async () => {
      const r = rq.pending.find((x) => x.id === btn.dataset.answer), accept = btn.dataset.accept === '1';
      const minutes = rq.minutes.map((m) => `<option value="${m}" ${m === r.requested_minutes ? 'selected' : ''}>${esc(smaMinutes(m))}</option>`).join('');
      const done = await dialog({ title: `${tr(accept ? 'Close delivery' : 'Decline the request')}: ${name(r.branch_id)}`, rawTitle: true, ok: accept ? 'Close delivery' : 'Decline', okClass: accept ? 'danger' : 'primary',
        body: accept ? `<p>${esc(tr('Customers cannot order delivery from this branch until it opens again. Pickup stays open.'))}</p><label class="f">How long<select class="input" name="minutes">${minutes}</select></label><label class="f">Note (optional)<input class="input" name="note" maxlength="500" dir="auto"></label><p class="muted">It opens again by itself when the time is up.</p>`
          : `<label class="f">Why<input class="input" name="note" maxlength="500" dir="auto" required></label>`,
        onOk: async (f) => { await api('POST', `/api/sma/delivery-requests/${encodeURIComponent(r.id)}/answer`, { ...Object.fromEntries(new FormData(f)), accept }); return true; } });
      if (done === true) { toast(tr(accept ? 'Delivery closed in the app' : 'Request declined')); SmaBranches(main); }
    };
  }
  for (const btn of $$('[data-resume]', main)) {
    btn.onclick = () => busy(btn, async () => {
      if (!await modal({ title: `${tr('Resume delivery')}: ${name(btn.dataset.resume)}?`, body: `<p>${esc(tr('Customers can order delivery from this branch again right away.'))}</p>`, ok: 'Resume delivery' })) return;
      await api('POST', `/api/sma/branches/${encodeURIComponent(btn.dataset.resume)}/delivery-resume`); toast(tr('Delivery resumed in the app')); SmaBranches(main);
    });
  }
}

// ───────────────────────── Reports ─────────────────────────
async function SmaReports(main, _p, q) {
  if (!await smaReady(main, 'App Sales Report')) return;
  const d = await GET('/api/sma/report?' + qs({ from: q.from || '', to: q.to || '' }));
  const t = d.totals;
  main.innerHTML = head('App Sales Report', 'Sales from the customer app between two days (Riyadh time, at most 92 days). Cancelled orders are left out of the money.', '<button class="btn" data-print>Print</button>')
    + `<form class="card card-b no-print filters" id="sma-f"><div class="form-grid"><label class="f">From<input class="input" type="date" name="from" value="${esc(d.from)}"></label><label class="f">To<input class="input" type="date" name="to" value="${esc(d.to)}"></label></div><div class="row"><div class="grow"></div><button class="btn primary">Show</button></div></form>
    <div class="tiles">
      <div class="card tile"><div class="v">${smaN(t.orders)}</div><div class="l">Orders</div></div>
      <div class="card tile"><div class="v">${smaSar(t.total)}</div><div class="l">Sales (SAR, with VAT)</div></div>
      <div class="card tile"><div class="v">${smaSar(t.vat)}</div><div class="l">VAT</div></div>
      <div class="card tile"><div class="v">${smaSar(t.discount + t.loyalty_discount + t.comp_discount)}</div><div class="l">Discounts</div></div>
      <div class="card tile"><div class="v">${smaN(t.cancelled)}</div><div class="l">Cancelled</div></div>
    </div>
    <div class="card"><div class="card-h"><h2>Totals</h2></div><div class="tbl-wrap"><table class="t"><tbody>
      <tr><td>Items</td><td class="num">${smaSar(t.subtotal)}</td></tr><tr><td>Delivery fees</td><td class="num">${smaSar(t.delivery_fee)}</td></tr>
      <tr><td>Promo code discounts</td><td class="num">${smaSar(-t.discount)}</td></tr><tr><td>Points discounts</td><td class="num">${smaSar(-t.loyalty_discount)}</td></tr>
      <tr><td>Comped</td><td class="num">${smaSar(-t.comp_discount)}</td></tr><tr><td>VAT</td><td class="num">${smaSar(t.vat)}</td></tr><tr><td><b>Total</b></td><td class="num"><b>${smaSar(t.total)}</b></td></tr></tbody></table></div></div>
    ${d.best_sellers?.length ? `<div class="card"><div class="card-h"><h2>Best-selling items</h2></div><div class="tbl-wrap"><table class="t"><thead><tr><th class="num">#</th><th>Item</th><th class="num">Quantity sold</th><th class="num">In orders</th><th class="num">Sales (SAR, with VAT)</th></tr></thead><tbody>
      ${d.best_sellers.map((b, i) => `<tr><td class="num">${i + 1}</td><td dir="auto" data-noi18n><b>${smaName(b)}</b></td><td class="num"><b>${smaN(b.quantity)}</b></td><td class="num">${smaN(b.orders)}</td><td class="num">${smaSar(b.total)}</td></tr>`).join('')}</tbody></table></div></div>` : ''}
    ${smaGroupTable('By branch', d.by_branch, smaName)}
    ${smaGroupTable('Delivery or pickup', d.by_type, (g) => esc(SMA_TYPE[g.key] || g.key))}
    ${smaGroupTable('How customers paid', d.by_payment, (g) => esc(SMA_PAY[g.key] || g.key))}
    ${smaGroupTable('By day', d.by_day, (g) => `<span data-noi18n>${fmtDate(g.key)}</span>`)}`;
  const f = $('#sma-f', main);
  f.onsubmit = (e) => { e.preventDefault(); location.hash = `#/sma-reports?${qs(Object.fromEntries(new FormData(f)))}`; };
  $('[data-print]', main).onclick = () => window.print();
}

// ───────────────────────── Promo codes, comped customers, banners ─────────────────────────
/** A stored moment as the Riyadh date and time a datetime-local field shows ("2026-12-24T18:00"). */
const smaLocal = (iso) => (iso ? new Date(Date.parse(iso) + 3 * 3600e3).toISOString().slice(0, 16) : '');
const smaWhen = (from, to) => `${from ? smaTime(from) : '…'} → ${to ? smaTime(to) : '…'}`;
/** What a promo code is doing now, in the order the app refuses a code: off, not started, ended, used up. */
function smaCouponState(c) {
  const now = Date.now();
  if (!c.is_active) return '<span class="badge b-DRAFT">Switched off</span>';
  if (c.starts_at && Date.parse(c.starts_at) > now) return '<span class="badge b-SUBMITTED">Not started</span>';
  if (c.ends_at && Date.parse(c.ends_at) < now) return '<span class="badge b-DRAFT">Ended</span>';
  if (c.usage_limit != null && c.usage_count >= c.usage_limit) return '<span class="badge b-REJECTED">Used up</span>';
  return '<span class="badge b-RECEIVED">Live</span>';
}
async function SmaCoupons(main) {
  const st = await smaReady(main, 'App Promo Codes');
  if (!st) return;
  const rows = await GET('/api/sma/coupons');
  main.innerHTML = head('App Promo Codes', 'Codes customers can enter at checkout, and how often each was used', st.can_edit ? '<button class="btn primary" data-add>Add a promo code</button>' : '')
    + (st.can_edit ? '' : smaNoEdit)
    + `<div class="card"><div class="tbl-wrap"><table class="t"><thead><tr><th>Code</th><th>Discount</th><th class="num">Minimum order</th><th class="num">Most off</th><th>Valid</th><th class="num">Used</th><th>Now</th>${st.can_edit ? '<th class="no-print"></th>' : ''}</tr></thead><tbody>
      ${rows.map((c) => `<tr><td><b data-noi18n>${esc(c.code)}</b>${c.first_order_only ? '<div><span class="badge b-SUBMITTED">First-order gift</span></div>' : ''}</td><td data-noi18n>${c.type === 'percentage' ? `${smaN(c.value)}%` : `${smaSar(c.value)} SAR`}</td>
        <td class="num">${c.min_order_amount != null ? smaSar(c.min_order_amount) : '—'}</td><td class="num">${c.max_discount_amount != null ? smaSar(c.max_discount_amount) : '—'}</td>
        <td class="nowrap" data-noi18n>${smaWhen(c.starts_at, c.ends_at)}</td>
        <td class="num" data-noi18n>${smaN(c.usage_count)}${c.usage_limit ? ` / ${smaN(c.usage_limit)}` : ''}</td><td>${smaCouponState(c)}</td>
        ${st.can_edit ? `<td class="no-print nowrap"><button class="btn sm" data-edit="${esc(c.id)}">Edit</button> <button class="btn sm" data-on="${esc(c.id)}" data-to="${c.is_active ? '0' : '1'}">${c.is_active ? 'Switch off' : 'Switch on'}</button></td>` : ''}</tr>`).join('') || '<tr><td colspan="8" class="muted">No promo codes.</td></tr>'}</tbody></table></div></div>
    <p class="muted">A code used in an order cannot be renamed or deleted: switch it off instead. Every change is written to the change log.</p>`;
  const done = () => SmaCoupons(main);
  const add = $('[data-add]', main);
  if (add) add.onclick = () => smaCouponForm(null, done);
  for (const b of $$('[data-edit]', main)) b.onclick = () => smaCouponForm(rows.find((c) => c.id === b.dataset.edit), done);
  for (const b of $$('[data-on]', main)) {
    b.onclick = () => busy(b, async () => {
      const on = b.dataset.to === '1', c = rows.find((x) => x.id === b.dataset.on);
      if (!await modal({ title: on ? tr('Switch this promo code on?') : tr('Switch this promo code off?'), body: `<p><b data-noi18n>${esc(c.code)}</b> · ${esc(on ? tr('Customers can use it again at checkout.') : tr('Customers can no longer use it at checkout.'))}</p>`, ok: on ? 'Switch on' : 'Switch off', okClass: on ? '' : 'danger' })) return;
      await api('POST', `/api/sma/coupons/${c.id}/active`, { active: on }); toast(tr('Saved in the app')); done();
    });
  }
}
async function smaCouponForm(c, done) {
  const saved = await dialog({ title: c ? 'Edit promo code' : 'Add a promo code', wide: true,
    body: `<div class="form-grid">${smaField('Code', 'code', c?.code, 'required minlength="3" maxlength="32" dir="ltr" style="text-transform:uppercase" placeholder="RIYADH10"')}
      <label class="f">Discount type<select class="input" name="type">${opt('percentage', tr('Percentage'), c?.type || 'percentage')}${opt('fixed', tr('Fixed amount (SAR)'), c?.type)}</select></label>
      ${smaField('Discount (percent or SAR)', 'value', c?.value, 'required inputmode="decimal"')}${smaField('Minimum order (SAR)', 'min_order_amount', c ? c.min_order_amount : 0, 'inputmode="decimal"')}
      ${smaField('Most off (SAR, percentage codes, empty: no limit)', 'max_discount_amount', c?.max_discount_amount, 'inputmode="decimal"')}${smaField('Times it can be used (empty: no limit)', 'usage_limit', c?.usage_limit, 'inputmode="numeric"')}
      ${smaField('Starts (Riyadh time, empty: now)', 'starts_at', smaLocal(c?.starts_at), 'type="datetime-local"')}${smaField('Ends (Riyadh time, empty: never)', 'ends_at', smaLocal(c?.ends_at), 'type="datetime-local"')}</div>
      <div class="row" style="gap:18px;flex-wrap:wrap">${smaCheck('Switched on', 'is_active', c ? c.is_active : true)}${smaCheck('First-order gift', 'first_order_only', c?.first_order_only)}</div>
      <p class="muted" data-gift ${c?.first_order_only ? '' : 'hidden'}>The app applies it by itself for a customer who has never ordered, once per phone number. It starts as soon as the code is saved and switched on.</p>
      <p class="muted">A code with no end, no usage limit, or a percentage with no most-off amount has no limit on what it can cost. Set at least one.</p>
      ${c && c.usage_count ? `<p class="muted">${esc(tr('Already used'))}: ${smaN(c.usage_count)}. ${esc(tr('The code itself cannot be changed any more.'))}</p>` : ''}`,
    onOpen: (f) => { const g = $('[name=first_order_only]', f); g.onchange = () => { $('[data-gift]', f).hidden = !g.checked; }; },
    onOk: async (form) => { const v = smaValues(form); await (c ? api('PUT', `/api/sma/coupons/${c.id}`, v) : api('POST', '/api/sma/coupons', v)); return true; } });
  if (saved === true) { toast(tr('Saved in the app')); done(); }
}

async function SmaComps(main) {
  const st = await smaReady(main, 'Comped Customers');
  if (!st) return;
  const rows = await GET('/api/sma/comps');
  main.innerHTML = head('Comped Customers', 'Customers whose app orders are free (hospitality)', st.can_edit ? '<button class="btn primary" data-add>Add a customer</button>' : '')
    + (st.can_edit ? '' : smaNoEdit)
    + `<div class="card"><div class="tbl-wrap"><table class="t"><thead><tr><th>Customer</th><th>Phone</th><th>Note</th><th>Added</th><th>On</th>${st.can_edit ? '<th class="no-print"></th>' : ''}</tr></thead><tbody>
      ${rows.map((c) => `<tr><td dir="auto" data-noi18n>${esc(c.full_name || '—')}</td><td dir="ltr" data-noi18n>${esc(c.phone || '')}</td><td dir="auto" data-noi18n>${esc(c.note || '')}</td><td class="nowrap" data-noi18n>${smaTime(c.added_at)}</td><td>${smaYes(c.is_active)}</td>
      ${st.can_edit ? `<td class="no-print">${c.profile_id ? `<button class="btn sm" data-comp="${esc(c.profile_id)}" data-on="${c.is_active ? '0' : '1'}">${c.is_active ? 'Stop comping' : 'Comp again'}</button>` : ''}</td>` : ''}</tr>`).join('') || '<tr><td colspan="5" class="muted">No comped customers.</td></tr>'}</tbody></table></div></div>`;
  const add = $('[data-add]', main);
  if (add) add.onclick = async () => {
    const done = await dialog({ title: tr('Add a comped customer'), ok: 'Add', body: `<p>${esc(tr('Their app orders become free from the next order. They must already have an app account with this number.'))}</p>
      <label class="f">Mobile number<input class="input" name="phone" dir="ltr" inputmode="tel" required placeholder="+9665XXXXXXXX"></label><label class="f">Why (optional)<input class="input" name="note" maxlength="300" dir="auto"></label>`,
      onOk: async (f) => { await api('POST', '/api/sma/comps', { ...Object.fromEntries(new FormData(f)), active: true }); return true; } });
    if (done) { toast(tr('Customer comped in the app')); SmaComps(main); }
  };
  for (const b of $$('[data-comp]', main)) {
    b.onclick = () => busy(b, async () => {
      const on = b.dataset.on === '1';
      if (!await modal({ title: on ? tr('Comp this customer again?') : tr('Stop comping this customer?'), body: `<p>${esc(on ? tr('Their next app orders are free again.') : tr('Their next app orders are charged as usual.'))}</p>`, ok: on ? 'Comp again' : 'Stop comping' })) return;
      await api('POST', '/api/sma/comps', { profile_id: b.dataset.comp, active: on }); toast(tr('Saved in the app')); SmaComps(main);
    });
  }
}

const SMA_TAP = { none: 'Nothing', product: 'Opens an item', category: 'A category' };
async function SmaBanners(main) {
  const st = await smaReady(main, 'App Banners');
  if (!st) return;
  const [rows, menu] = await Promise.all([GET('/api/sma/banners'), st.can_edit ? GET('/api/sma/menu') : { products: [], categories: [] }]);
  const named = (b) => {
    const list = b.action_type === 'product' ? menu.products : b.action_type === 'category' ? menu.categories : [];
    const x = list.find((r) => r.id === b.action_value);
    return b.action_type === 'none' || !b.action_type ? esc(tr('Nothing')) : `${esc(tr(SMA_TAP[b.action_type] || b.action_type))}${x ? `: <span data-noi18n>${smaName(x)}</span>` : ''}`;
  };
  main.innerHTML = head('App Banners', 'The pictures at the top of the app’s home screen, in the order customers see them', st.can_edit ? '<button class="btn primary" data-add>Add a banner</button>' : '')
    + (st.can_edit ? '' : smaNoEdit)
    + `<div class="card"><div class="tbl-wrap"><table class="t"><thead><tr>${st.can_edit ? '<th class="no-print">Position</th>' : ''}<th>Picture</th><th>Title</th><th>Shown</th><th>When tapped</th><th>On</th>${st.can_edit ? '<th class="no-print"></th>' : ''}</tr></thead><tbody>
      ${rows.map((b, i) => `<tr>${st.can_edit ? `<td class="no-print nowrap"><button class="btn sm ghost" data-move="${esc(b.id)}" data-dir="up" ${i ? '' : 'disabled'} aria-label="Up">↑</button><button class="btn sm ghost" data-move="${esc(b.id)}" data-dir="down" ${i < rows.length - 1 ? '' : 'disabled'} aria-label="Down">↓</button></td>` : ''}
        <td>${b.image_url && /^https:\/\//.test(b.image_url) ? `<a href="${esc(b.image_url)}" target="_blank" rel="noopener noreferrer">Open picture</a>` : '—'}</td>
        <td dir="auto" data-noi18n>${esc((LANG === 'ar' && b.title_ar) || b.title_en || '—')}</td><td class="nowrap" data-noi18n>${smaWhen(b.starts_at, b.ends_at)}</td>
        <td>${named(b)}</td><td>${smaYes(b.is_active)}</td>
        ${st.can_edit ? `<td class="no-print nowrap"><button class="btn sm" data-edit="${esc(b.id)}">Edit</button> <button class="btn sm" data-on="${esc(b.id)}" data-to="${b.is_active ? '0' : '1'}">${b.is_active ? 'Switch off' : 'Switch on'}</button></td>` : ''}</tr>`).join('') || `<tr><td colspan="${st.can_edit ? 7 : 5}" class="muted">No banners.</td></tr>`}</tbody></table></div></div>
    <p class="muted">A banner shows only while it is on and inside its dates. Changes reach the customer app at once.</p>`;
  const done = () => SmaBanners(main);
  const add = $('[data-add]', main);
  if (add) add.onclick = () => smaBannerForm(null, menu, done);
  for (const b of $$('[data-edit]', main)) b.onclick = () => smaBannerForm(rows.find((r) => r.id === b.dataset.edit), menu, done);
  for (const b of $$('[data-on]', main)) b.onclick = () => busy(b, async () => { await api('POST', `/api/sma/banners/${b.dataset.on}/active`, { active: b.dataset.to === '1' }); toast(tr('Saved in the app')); done(); });
  for (const b of $$('[data-move]', main)) b.onclick = () => busy(b, async () => { await api('POST', `/api/sma/banners/${b.dataset.move}/move`, { dir: b.dataset.dir }); done(); });
}
async function smaBannerForm(b, menu, done) {
  const tap = b?.action_type || 'none';
  const items = (sel) => menu.products.map((p) => opt(p.id, (LANG === 'ar' && p.name_ar) || p.name_en, sel)).join('');
  const cats = (sel) => menu.categories.map((c) => opt(c.id, (LANG === 'ar' && c.name_ar) || c.name_en, sel)).join('');
  const saved = await dialog({ title: b ? 'Edit banner' : 'Add a banner', wide: true, extra: smaDelExtra(b),
    body: `<div class="form-grid">${smaField('Title (English, optional)', 'title_en', b?.title_en, 'maxlength="120" dir="ltr"')}${smaField('Title (Arabic, optional)', 'title_ar', b?.title_ar, 'maxlength="120" dir="rtl"')}
      ${smaField('Shown from (Riyadh time, empty: now)', 'starts_at', smaLocal(b?.starts_at), 'type="datetime-local"')}${smaField('Shown until (Riyadh time, empty: no end)', 'ends_at', smaLocal(b?.ends_at), 'type="datetime-local"')}
      <label class="f">When tapped<select class="input" name="action_type">${opt('none', tr('Nothing'), tap)}${opt('product', tr('Opens an item'), tap)}${tap === 'category' ? opt('category', tr('A category'), tap) : ''}</select></label>
      <label class="f" data-tap="product">Item<select class="input" name="product_value">${items(tap === 'product' ? b.action_value : '')}</select></label>
      <label class="f" data-tap="category">Category<select class="input" name="category_value">${cats(tap === 'category' ? b.action_value : '')}</select></label></div>
      ${smaCheck('Switched on', 'is_active', b ? b.is_active : true)}
      <label class="f">Picture${b?.image_url ? ` <a class="muted" href="${esc(b.image_url)}" target="_blank" rel="noopener">Open the current picture</a>` : ''}<input class="input" type="file" name="picture" accept="image/jpeg,image/png,image/webp" ${b ? '' : 'required'}></label>
      <p class="muted">A wide picture works best. It is made smaller before it is sent.</p>`,
    onOpen: (f, h) => {
      const sync = () => { const t = $('[name=action_type]', f).value; for (const x of $$('[data-tap]', f)) x.hidden = x.dataset.tap !== t; };
      $('[name=action_type]', f).onchange = sync; sync();
      smaDeleteButton(f, h, 'Delete this banner?', `/api/sma/banners/${b?.id}`, done, 'It is removed from the customer app at once. To hide it for now, switch it off instead.');
    },
    onOk: async (form) => {
      const v = smaValues(form), file = $('[name=picture]', form).files[0];
      v.action_value = v.action_type === 'product' ? v.product_value : v.action_type === 'category' ? v.category_value : '';
      delete v.picture; delete v.product_value; delete v.category_value;
      if (!b && !file) throw new Error('Choose a picture');
      const data = file ? await shrinkPhoto(file) : null;
      if (!b) { await api('POST', '/api/sma/banners', { ...v, data }); return true; }
      await api('PUT', `/api/sma/banners/${b.id}`, v);
      if (data) { try { await api('POST', `/api/sma/banners/${b.id}/picture`, { data }); } catch (e) { toast(`${tr('The banner is saved, but not its new picture:')} ${tr(e.message)}`); } }
      return true;
    } });
  if (saved === true) { toast(tr('Saved in the app')); done(); }
}

// ───────────────────────── Notifications ─────────────────────────
async function SmaPush(main) {
  const st = await smaReady(main, 'App Notifications');
  if (!st) return;
  if (!st.can_edit) { main.innerHTML = head('App Notifications', 'Offers sent to customers’ phones') + smaNoEdit; return; }
  const d = await GET('/api/sma/push');
  const L = d.limits;
  main.innerHTML = head('App Notifications', 'Offers sent to customers’ phones', '<button class="btn" data-test>Send a test notification</button>')
    + `<div class="tiles"><div class="card tile"><div class="v">${smaN(d.active_devices)}</div><div class="l">Phones with the app</div></div>
      <div class="card tile"><div class="v">${smaN(d.offers_on)}</div><div class="l">Phones with offers on</div></div></div>
    <form class="card card-b" id="sma-push-f"><h2>Send an offer</h2>
      <div class="note"><span>It goes at once to every phone with offers switched on, and cannot be taken back. Order updates are sent by the app itself and are not sent from here.</span></div>
      <div class="form-grid">${smaField('Title (English)', 'title_en', '', `required maxlength="${L.title}" dir="ltr"`)}${smaField('Title (Arabic)', 'title_ar', '', `required maxlength="${L.title}" dir="rtl"`)}</div>
      <label class="f">Message (English)<textarea class="input" name="body_en" required maxlength="${L.body}" rows="3" dir="ltr"></textarea></label>
      <label class="f">Message (Arabic)<textarea class="input" name="body_ar" required maxlength="${L.body}" rows="3" dir="rtl"></textarea></label>
      <div class="row"><button class="btn primary" type="submit">Check and send</button></div></form>
    <div class="card"><div class="card-h"><h2>Sent lately</h2></div><div class="tbl-wrap"><table class="t"><thead><tr><th>When</th><th>What</th><th>Title</th><th class="num">Phones</th><th class="num">Reached</th><th class="num">Failed</th></tr></thead><tbody>
      ${d.recent.map((r) => `<tr><td class="nowrap" data-noi18n>${smaTime(r.created_at)}</td><td>${r.kind === 'test' ? esc(tr('Test')) : esc(tr('Offer'))}</td>
        <td dir="auto" data-noi18n>${esc((LANG === 'ar' && r.title_ar) || r.title_en || '—')}</td><td class="num">${smaN(r.targeted)}</td><td class="num">${smaN(r.sent)}</td><td class="num">${smaN(r.failed)}</td></tr>`).join('') || '<tr><td colspan="6" class="muted">Nothing sent yet.</td></tr>'}</tbody></table></div></div>`;
  const done = () => SmaPush(main);
  const t = $('[data-test]', main);
  t.onclick = () => busy(t, async () => {
    const r = await api('POST', '/api/sma/push/test');
    if (r.status === 'no_devices') await modal({ title: tr('No phone to send the test to'), body: `<p>${esc(tr('A test goes to the phones signed in to the customer app with the app’s ERP account, and none is. Send a real offer only after checking its text carefully.'))}</p>`, ok: 'OK', cancel: false });
    else toast(`${tr('Test sent')}: ${smaN(r.sent)}`);
    done();
  });
  const f = $('#sma-push-f', main);
  f.onsubmit = async (e) => {
    e.preventDefault();
    if (!f.reportValidity()) return;
    const v = Object.fromEntries(new FormData(f));
    const btn = $('[type=submit]', f);
    await busy(btn, async () => {
      const now = await GET('/api/sma/push'); // read again: the page may have been open for hours
      if (!now.offers_on) { toast(tr('No phone has offers switched on, so nobody would get it')); return; }
      const ok = await modal({ title: tr('Send this offer now?'), okClass: 'danger', ok: 'Send now',
        body: `<p><b>${esc(tr('Phones it reaches'))}: ${smaN(now.offers_on)}</b></p>
          <div class="card card-b"><b dir="ltr" data-noi18n>${esc(v.title_en)}</b><p dir="ltr" data-noi18n>${esc(v.body_en)}</p></div>
          <div class="card card-b"><b dir="rtl" data-noi18n>${esc(v.title_ar)}</b><p dir="rtl" data-noi18n>${esc(v.body_ar)}</p></div>
          <p class="muted">${esc(tr('Customers who are deleting their account are left out, so slightly fewer may get it. It cannot be taken back.'))}</p>` });
      if (!ok) return;
      const r = await api('POST', '/api/sma/push/broadcast', { ...v, reach: now.offers_on });
      f.reset();
      await modal({ title: tr('Offer sent'), body: `<p>${esc(tr('Reached'))}: ${smaN(r.sent)} / ${smaN(r.targeted)}${r.failed ? ` · ${esc(tr('Failed'))}: ${smaN(r.failed)}` : ''}</p>`, ok: 'OK', cancel: false });
      done();
    });
  };
}

async function smaGroupForm(g, done) {
  const saved = await dialog({ title: g ? 'Edit add-on group' : 'Add add-on group', extra: smaDelExtra(g),
    body: `<div class="form-grid">${smaField('Name (English)', 'name_en', g?.name_en, 'required maxlength="120" dir="ltr" placeholder="Extra sauce"')}${smaField('Name (Arabic)', 'name_ar', g?.name_ar, 'required maxlength="120" dir="rtl"')}
      ${smaField('Least to choose', 'min_select', g ? g.min_select : 0, 'inputmode="numeric"')}${smaField('Most to choose (empty: any number)', 'max_select', g?.max_select, 'inputmode="numeric"')}</div>
      <p class="muted">Least 0 means the customer may skip it. Least 1 or more means they must choose before ordering.</p>`,
    onOpen: (f, h) => smaDeleteButton(f, h, 'Delete this add-on group?', `/api/sma/menu/addon-groups/${g?.id}`, done, 'Its add-ons are deleted too, and it is taken off every item.'),
    onOk: async (form) => { const v = smaValues(form); await (g ? api('PUT', `/api/sma/menu/addon-groups/${g.id}`, v) : api('POST', '/api/sma/menu/addon-groups', v)); return true; } });
  if (saved === true) { toast(tr('Saved in the app')); done(); }
}

async function smaAddonForm(m, g, done) {
  const saved = await dialog({ title: `${tr(m ? 'Edit add-on' : 'Add add-on')}: ${(LANG === 'ar' && g.name_ar) || g.name_en}`, rawTitle: true, extra: smaDelExtra(m),
    body: `<div class="form-grid">${smaField('Name (English)', 'name_en', m?.name_en, 'required maxlength="120" dir="ltr"')}${smaField('Name (Arabic)', 'name_ar', m?.name_ar, 'required maxlength="120" dir="rtl"')}
      ${smaField('Price (SAR, with VAT)', 'price', m ? m.price : 0, 'required inputmode="decimal"')}</div>
      ${smaCheck('Shown in the app', 'is_active', m ? m.is_active : true)}`,
    onOpen: (f, h) => smaDeleteButton(f, h, 'Delete this add-on?', `/api/sma/menu/addons/${m?.id}`, done),
    onOk: async (form) => { const v = smaValues(form); await (m ? api('PUT', `/api/sma/menu/addons/${m.id}`, v) : api('POST', `/api/sma/menu/addon-groups/${g.id}/addons`, v)); return true; } });
  if (saved === true) { toast(tr('Saved in the app')); done(); }
}

// ───────────── loyalty ─────────────
const SMA_MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const SMA_POINT_KIND = { earn: 'Earned on an order', earn_pending: 'Waiting for the order', redeem: 'Used on an order', adjustment: 'Correction', expire: 'Reset to zero' };
/** A campaign right now: Off, Not started, Ended or Live. */
function smaCampaignState(x) {
  const now = Date.now();
  if (!x.is_active) return '<span class="badge b-DRAFT">Switched off</span>';
  if (x.starts_at && Date.parse(x.starts_at) > now) return '<span class="badge b-SUBMITTED">Not started</span>';
  if (x.ends_at && Date.parse(x.ends_at) < now) return '<span class="badge b-DRAFT">Ended</span>';
  return '<span class="badge b-RECEIVED">Live</span>';
}
const smaNamed = (r) => (r ? `<span data-noi18n dir="auto">${esc(r.name_en)}</span>` : '');
async function SmaLoyalty(main) {
  const st = await smaReady(main, 'App Loyalty');
  if (!st) return;
  const d = await GET('/api/sma/loyalty');
  const s = d.settings || {}, ed = st.can_edit, dis = ed ? '' : 'disabled';
  const rate = +s.discount_per_point || 0;
  main.innerHTML = head('App Loyalty', 'Points customers earn on app orders and spend at checkout')
    + (ed ? '' : smaNoEdit)
    + `<div class="tiles"><div class="card tile"><div class="v">${esc(tr(s.loyalty_enabled ? 'Switched on' : 'Switched off'))}</div><div class="l">Loyalty programme</div></div>
      <div class="card tile"><div class="v" data-noi18n>${d.stats ? smaN(d.stats.members) : '—'}</div><div class="l">Customers</div></div>
      <div class="card tile"><div class="v" data-noi18n>${d.stats ? smaN(d.stats.points) : '—'}</div><div class="l">Points held</div></div>
      <div class="card tile"><div class="v" data-noi18n>${d.stats ? smaSar(d.stats.points * rate) : '—'}</div><div class="l">Points worth (SAR)</div></div></div>
    <form class="card card-b" id="sma-loy-f"><h2>Rules</h2>
      ${smaCheck('Loyalty programme switched on', 'loyalty_enabled', s.loyalty_enabled)}
      <div class="form-grid">${smaField('Points per riyal spent', 'points_per_riyal', s.points_per_riyal, `required inputmode="decimal" ${dis}`)}
        ${smaField('Value of one point (SAR)', 'discount_per_point', s.discount_per_point, `required inputmode="decimal" ${dis}`)}
        ${smaField('Points needed before they can be used', 'min_points_to_redeem', s.min_points_to_redeem, `required inputmode="numeric" ${dis}`)}</div>
      ${smaCheck('Pickup orders only (delivery orders neither earn nor use points)', 'loyalty_pickup_only', s.loyalty_pickup_only)}
      <h2>Points expiry</h2>
      ${smaCheck('Points expire', 'loyalty_expiry_enabled', s.loyalty_expiry_enabled)}
      <div class="form-grid"><label class="f">Reset month<select class="input" name="loyalty_expiry_anchor_month" ${dis}>${SMA_MONTHS.map((m, i) => opt(i + 1, tr(m), s.loyalty_expiry_anchor_month)).join('')}</select></label>
        ${smaField('Reset day (1 to 28)', 'loyalty_expiry_anchor_day', s.loyalty_expiry_anchor_day, `required inputmode="numeric" ${dis}`)}
        <label class="f">Reset every (months)<select class="input" name="loyalty_expiry_period_months" ${dis}>${d.periods.map((m) => opt(m, String(m), s.loyalty_expiry_period_months)).join('')}</select></label></div>
      <p class="muted">${esc(tr('On each reset date every customer\'s points go back to zero.'))} ${s.loyalty_expiry_enabled ? `${esc(tr('Next reset'))}: <b data-noi18n>${esc(s.loyalty_expiry_next_run_on || '—')}</b>` : ''}</p>
      ${ed ? '<div class="row"><button class="btn primary" type="submit">Save the rules</button></div>' : ''}</form>
    <div class="card"><div class="card-h"><h2>Double points campaigns</h2>${ed ? '<button class="btn" data-add>Add a campaign</button>' : ''}</div>
      <div class="tbl-wrap"><table class="t"><thead><tr><th>Name</th><th class="num">Points ×</th><th>Applies to</th><th>Branch</th><th>Valid</th><th>Now</th>${ed ? '<th class="no-print"></th>' : ''}</tr></thead><tbody>
      ${d.campaigns.map((x) => `<tr><td dir="auto" data-noi18n>${esc(x.name_en)}<div class="muted">${esc(x.name_ar)}</div></td><td class="num" data-noi18n>×${smaN(x.multiplier)}</td>
        <td>${x.product ? `<span>Item</span>: ${smaNamed(x.product)}` : x.category ? `<span>Category</span>: ${smaNamed(x.category)}` : '<span>The whole menu</span>'}</td>
        <td>${x.branch ? smaNamed(x.branch) : '<span>All branches</span>'}</td><td class="nowrap" data-noi18n>${smaWhen(x.starts_at, x.ends_at)}</td><td>${smaCampaignState(x)}</td>
        ${ed ? `<td class="no-print nowrap"><button class="btn sm" data-edit="${esc(x.id)}">Edit</button> <button class="btn sm" data-on="${esc(x.id)}" data-to="${x.is_active ? '0' : '1'}">${x.is_active ? 'Switch off' : 'Switch on'}</button></td>` : ''}</tr>`).join('') || '<tr><td colspan="7" class="muted">No campaigns.</td></tr>'}</tbody></table></div></div>
    <div class="card"><div class="card-h"><h2>Customers' points</h2><input class="input" type="search" data-q placeholder="${esc(tr('Name or phone'))}" style="max-width:240px"></div><div data-people></div></div>`;
  const done = () => SmaLoyalty(main);
  const f = $('#sma-loy-f', main);
  if (!ed) for (const c of $$('input[type=checkbox]', f)) c.disabled = true;
  f.onsubmit = (e) => {
    e.preventDefault();
    busy($('[type=submit]', f), async () => {
      const v = smaValues(f);
      if (v.loyalty_expiry_enabled && !s.loyalty_expiry_enabled) {
        if (!await modal({ title: tr('Turn on points expiry?'), body: `<p>${esc(tr('On each reset date every customer\'s points go back to zero. Tell customers before you turn this on.'))}</p>`, ok: 'Turn on expiry', okClass: 'danger' })) return;
        v.confirm_expiry = true;
      }
      if (!v.loyalty_enabled && s.loyalty_enabled && !await modal({ title: tr('Switch the loyalty programme off?'), body: `<p>${esc(tr('Customers stop earning and using points. Their balances are kept.'))}</p>`, ok: 'Switch off', okClass: 'danger' })) return;
      await api('PUT', '/api/sma/loyalty/settings', v); toast(tr('Saved in the app')); done();
    });
  };
  const add = $('[data-add]', main);
  if (add) add.onclick = () => smaCampaignForm(null, d, done);
  for (const b of $$('[data-edit]', main)) b.onclick = () => smaCampaignForm(d.campaigns.find((x) => x.id === b.dataset.edit), d, done);
  for (const b of $$('[data-on]', main)) {
    b.onclick = () => busy(b, async () => {
      const on = b.dataset.to === '1';
      await api('POST', `/api/sma/loyalty/campaigns/${b.dataset.on}/active`, { active: on }); toast(tr('Saved in the app')); done();
    });
  }
  const box = $('[data-people]', main), q = $('[data-q]', main);
  let page = 0, timer = null;
  const load = async () => {
    const r = await GET(`/api/sma/loyalty/customers?page=${page}&q=${encodeURIComponent(q.value.trim())}`);
    const pages = Math.max(1, Math.ceil(r.total / r.page_size));
    box.innerHTML = `<div class="tbl-wrap"><table class="t"><thead><tr><th>Customer</th><th>Phone</th><th class="num">Points</th><th class="num">Worth (SAR)</th><th class="no-print"></th></tr></thead><tbody>
      ${r.customers.map((p) => `<tr><td dir="auto" data-noi18n>${esc(p.full_name || '—')}</td><td dir="ltr" data-noi18n>${esc(p.phone_number || '')}</td><td class="num" data-noi18n>${smaN(p.loyalty_points)}</td><td class="num" data-noi18n>${smaSar((p.loyalty_points || 0) * rate)}</td>
        <td class="no-print nowrap"><button class="btn sm" data-hist="${esc(p.id)}">History</button>${ed ? ` <button class="btn sm" data-fix="${esc(p.id)}">Correct points</button>` : ''}</td></tr>`).join('') || '<tr><td colspan="5" class="muted">No customers found.</td></tr>'}</tbody></table></div>
      <div class="row" style="justify-content:space-between;padding:8px 12px"><span class="muted" data-noi18n>${smaN(r.total)} · ${page + 1} / ${pages}</span>
        <span><button class="btn sm" data-prev ${page ? '' : 'disabled'}>Previous page</button> <button class="btn sm" data-next ${page + 1 < pages ? '' : 'disabled'}>Next page</button></span></div>`;
    $('[data-prev]', box).onclick = () => { page -= 1; load(); };
    $('[data-next]', box).onclick = () => { page += 1; load(); };
    for (const b of $$('[data-hist]', box)) b.onclick = () => smaPointsHistory(b.dataset.hist);
    for (const b of $$('[data-fix]', box)) b.onclick = () => smaCorrectPoints(r.customers.find((p) => p.id === b.dataset.fix), d.max_adjust, load);
  };
  q.oninput = () => { clearTimeout(timer); timer = setTimeout(() => { page = 0; load(); }, 350); };
  await load();
}
async function smaPointsHistory(cid) {
  const h = await GET(`/api/sma/loyalty/customers/${cid}`);
  await dialog({ title: 'Points history', wide: true, ok: 'Close', cancel: false, onOk: () => true,
    body: `<p><b dir="auto" data-noi18n>${esc(h.customer.full_name || '—')}</b> <span dir="ltr" data-noi18n>${esc(h.customer.phone_number || '')}</span> · <span>Points now</span>: <b data-noi18n>${smaN(h.customer.loyalty_points)}</b></p>
      <div class="tbl-wrap"><table class="t"><thead><tr><th>When</th><th>What</th><th class="num">Points</th><th class="num">Balance after</th><th>Order</th><th>Reason</th></tr></thead><tbody>
      ${h.entries.map((x) => `<tr><td class="nowrap" data-noi18n>${smaTime(x.created_at)}</td><td>${esc(tr(SMA_POINT_KIND[x.type] || x.type))}</td><td class="num" data-noi18n>${x.points > 0 ? '+' : ''}${smaN(x.points)}</td>
        <td class="num" data-noi18n>${x.balance_after != null ? smaN(x.balance_after) : '—'}</td><td class="nowrap" data-noi18n>${esc(x.order_number || '')}</td><td dir="auto" data-noi18n style="min-width:160px">${esc(x.reason || '')}</td></tr>`).join('') || '<tr><td colspan="6" class="muted">No points yet.</td></tr>'}</tbody></table></div>
      <p class="muted">The last 100 entries.</p>` });
}
async function smaCorrectPoints(p, max, done) {
  const saved = await dialog({ title: tr('Correct points'), ok: 'Save',
    body: `<p><b dir="auto" data-noi18n>${esc(p.full_name || '—')}</b> · <span>Points now</span>: <b data-noi18n>${smaN(p.loyalty_points)}</b></p>
      ${smaField(`${tr('Points to add (use minus to take away)')} (±${max})`, 'points', '', `required inputmode="numeric" placeholder="+50 / -50" dir="ltr"`)}
      <label class="f">Reason<input class="input" name="reason" required maxlength="200" dir="auto"></label>
      <p class="muted">A balance never goes below zero. The customer sees the reason in their points history.</p>`,
    onOk: async (form) => { await api('POST', `/api/sma/loyalty/customers/${p.id}/adjust`, smaValues(form)); return true; } });
  if (saved === true) { toast(tr('Saved in the app')); done(); }
}
async function smaCampaignForm(x, d, done) {
  const menu = await GET('/api/sma/menu');
  const target = x?.product_id ? 'product' : x?.category_id ? 'category' : 'all';
  const items = (t) => (t === 'product' ? menu.products : t === 'category' ? menu.categories : []);
  const choices = (t, cur) => items(t).map((r) => opt(r.id, `${r.name_en} · ${r.name_ar}`, cur)).join('');
  const saved = await dialog({ title: x ? 'Edit the campaign' : 'Add a campaign', wide: true, extra: smaDelExtra(!!x),
    body: `<div class="form-grid">${smaField('Name (English)', 'name_en', x?.name_en, 'required maxlength="80" dir="ltr"')}${smaField('Name (Arabic)', 'name_ar', x?.name_ar, 'required maxlength="80" dir="rtl"')}
      ${smaField('Points × (1 to 10, e.g. 2 for double)', 'multiplier', x?.multiplier ?? 2, 'required inputmode="decimal"')}
      <label class="f">Branch<select class="input" name="branch_id">${opt('', tr('All branches'), x?.branch_id || '')}${d.branches.map((b) => opt(b.id, `${b.name_en} · ${b.name_ar}`, x?.branch_id)).join('')}</select></label>
      <label class="f">Applies to<select class="input" name="target">${opt('all', tr('The whole menu'), target)}${opt('category', tr('One category'), target)}${opt('product', tr('One item'), target)}</select></label>
      <label class="f" data-pick ${target === 'all' ? 'hidden' : ''}>Which one<select class="input" name="target_id">${choices(target, x?.product_id || x?.category_id)}</select></label>
      ${smaField('Starts (Riyadh time, empty: now)', 'starts_at', smaLocal(x?.starts_at), 'type="datetime-local"')}${smaField('Ends (Riyadh time, empty: never)', 'ends_at', smaLocal(x?.ends_at), 'type="datetime-local"')}</div>
      <p class="muted">Customers earn this many times the usual points on what the campaign is for. When two campaigns cover the same item, only one counts: an item campaign before a category one, a category one before a branch one, then the higher number.</p>`,
    onOpen: (f, h) => {
      const t = $('[name=target]', f), pick = $('[data-pick]', f);
      t.onchange = () => { pick.hidden = t.value === 'all'; $('[name=target_id]', f).innerHTML = choices(t.value, ''); };
      smaDeleteButton(f, h, 'Delete this campaign?', `/api/sma/loyalty/campaigns/${x?.id}`, done, 'It stops at once. To keep it on record, switch it off instead.');
    },
    onOk: async (form) => { const v = smaValues(form); await (x ? api('PUT', `/api/sma/loyalty/campaigns/${x.id}`, v) : api('POST', '/api/sma/loyalty/campaigns', v)); return true; } });
  if (saved === true) { toast(tr('Saved in the app')); done(); }
}

// ───────────── one branch ─────────────
const SMA_DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
async function SmaBranch(main, p) {
  const st = await smaReady(main, 'App Branch');
  if (!st) return;
  const [d, refs] = await Promise.all([GET(`/api/sma/branches/${encodeURIComponent(p.id)}`), GET(`/api/sma/branches/${encodeURIComponent(p.id)}/references`).catch(() => null)]);
  const b = d.branch, ed = st.can_edit, dis = ed ? '' : 'disabled', bid = encodeURIComponent(b.id);
  const reload = () => SmaBranch(main, p);
  const f = (label, name, v, extra = '') => smaField(label, name, v, `${extra} ${dis}`);
  main.innerHTML = head(`<span data-noi18n dir="auto">${esc(smaName(b))}</span>`, 'A branch in the customer app: details, opening hours and delivery zone', '<a class="btn" href="#/sma-branches">All branches</a>')
    + (ed ? '' : smaNoEdit)
    + `<form class="card card-b" id="sma-br-f"><h2>Details</h2>
      <div class="form-grid">${f('Name (English)', 'name_en', b.name_en, 'required maxlength="120" dir="ltr"')}${f('Name (Arabic)', 'name_ar', b.name_ar, 'required maxlength="120" dir="rtl"')}
        ${f('Address (English)', 'address_en', b.address_en, 'maxlength="300" dir="ltr"')}${f('Address (Arabic)', 'address_ar', b.address_ar, 'maxlength="300" dir="rtl"')}
        ${f('Phone', 'phone', b.phone, 'maxlength="20" dir="ltr" inputmode="tel" placeholder="+9665XXXXXXXX"')}${f('Email (customers see it)', 'email', b.email, 'type="email" maxlength="120" dir="ltr"')}
        ${f('Delivery fee (SAR)', 'delivery_fee', b.delivery_fee, 'required inputmode="decimal"')}${f('Minimum delivery order (SAR)', 'min_delivery_order', b.min_delivery_order, 'required inputmode="decimal"')}
        ${f('Delivery minutes (estimate)', 'estimated_delivery_minutes', b.estimated_delivery_minutes, 'inputmode="numeric"')}
        ${f('Latitude', 'latitude', b.latitude, 'inputmode="decimal" dir="ltr"')}${f('Longitude', 'longitude', b.longitude, 'inputmode="decimal" dir="ltr"')}</div>
      <div class="row" style="gap:18px;flex-wrap:wrap">${smaCheck('Shown in the app', 'is_active', b.is_active)}${smaCheck('Pickup', 'pickup_enabled', b.pickup_enabled)}${smaCheck('Delivery', 'delivery_enabled', b.delivery_enabled)}</div>
      ${b.latitude != null ? `<p class="muted"><a href="https://www.google.com/maps?q=${encodeURIComponent(`${b.latitude},${b.longitude}`)}" target="_blank" rel="noopener">Open the location on a map</a></p>` : ''}
      ${ed ? `<div class="row"><button class="btn primary" type="submit">Save</button><span class="grow"></span><button class="btn ghost danger" type="button" data-delbr>${icon('x')}<span>Delete the branch</span></button></div>` : ''}</form>
    <form class="card card-b" id="sma-hours-f"><h2>Opening hours</h2>
      <div class="tbl-wrap"><table class="t"><thead><tr><th>Day</th><th>Closed</th><th>Opens</th><th>Closes</th></tr></thead><tbody>
      ${d.hours.map((h) => `<tr data-day="${h.day_of_week}"><td>${esc(tr(SMA_DAYS[h.day_of_week]))}</td><td><input type="checkbox" name="closed" ${h.is_closed ? 'checked' : ''} ${dis}></td>
        <td><input class="input" type="time" name="opens" value="${esc(h.opens_at || '')}" ${dis}></td><td><input class="input" type="time" name="closes" value="${esc(h.closes_at || '')}" ${dis}></td></tr>`).join('')}</tbody></table></div>
      <p class="muted">The branch opens and closes by itself at these times. If you close it yourself ("Shown in the app" above), it stays closed until you open it. A closing time before the opening time runs past midnight.</p>
      ${ed ? '<div class="row"><button class="btn primary" type="submit">Save the hours</button></div>' : ''}</form>
    <div class="card card-b"><h2>Delivery zone</h2>
      ${d.zone ? `<p><span>A zone is set</span>: <b data-noi18n>${smaN(d.zone.points)}</b> <span>corners</span> · <span>last changed</span> <span data-noi18n>${smaTime(d.zone.updated_at)}</span>${d.zone.name ? ` · <span data-noi18n dir="auto">${esc(d.zone.name)}</span>` : ''}</p>` : '<p><b>No zone is set.</b></p>'}
      <p class="muted">The area on the map this branch delivers to. Without one the app refuses every delivery order from this branch.</p>
      <div class="row"><a class="btn" href="#/sma-map?branch=${bid}">Open on the delivery map</a></div></div>`
    + (refs ? smaRefsCard(refs, ed) : '');
  const form = $('#sma-br-f', main);
  if (!ed) for (const c of $$('input[type=checkbox]', form)) c.disabled = true;
  form.onsubmit = (e) => { e.preventDefault(); busy($('[type=submit]', form), async () => { 
    const v = smaValues(form);
    for (const k of ['is_active', 'pickup_enabled', 'delivery_enabled']) if (v[k] === !!b[k]) delete v[k]; // the app moves these by itself: only a tick this person moved is sent
    await api('PUT', `/api/sma/branches/${bid}`, v); toast(tr('Saved in the app')); reload(); }); };
  const delbr = $('[data-delbr]', main);
  if (delbr) delbr.onclick = async () => {
    if (!await modal({ title: tr('Delete this branch?'), body: `<p>${esc(tr('Only a branch with no orders can be deleted. Its hours and zone are deleted with it. To hide a branch, untick "Shown in the app" instead.'))}</p>`, ok: 'Delete', okClass: 'danger' })) return;
    await busy(delbr, async () => { await api('DELETE', `/api/sma/branches/${bid}`); toast(tr('Deleted in the app')); location.hash = '#/sma-branches'; });
  };
  const hours = $('#sma-hours-f', main);
  hours.onsubmit = (e) => {
    e.preventDefault();
    const days = $$('tr[data-day]', hours).map((r) => ({ day_of_week: +r.dataset.day, is_closed: $('[name=closed]', r).checked, opens_at: $('[name=opens]', r).value, closes_at: $('[name=closes]', r).value }));
    busy($('[type=submit]', hours), async () => { await api('PUT', `/api/sma/branches/${bid}/hours`, { days }); toast(tr('Saved in the app')); reload(); });
  };
  if (refs) smaRefsWire(main, refs, bid, reload);
}

const SMA_REF_KINDS = [['text', 'Note'], ['link', 'Web link'], ['phone', 'Phone number'], ['secret', 'Password']];
const smaRefKind = (k) => tr((SMA_REF_KINDS.find(([x]) => x === k) || [k, k])[1]);
/** A branch's reference sheet: what its cashiers look up. Passwords are shown only on "Show". */
function smaRefsCard(refs, ed) {
  const val = (r) => {
    if (r.kind === 'secret') return `<span data-secret="${esc(r.id)}" class="muted" data-noi18n>••••••••</span>${ed ? ` <button class="btn sm" data-reveal="${esc(r.id)}">Show</button>` : ''}`;
    if (r.kind === 'link') return `<a href="${esc(r.value)}" target="_blank" rel="noopener noreferrer" dir="ltr" data-noi18n>${esc(r.value)}</a>`;
    if (r.kind === 'phone') return `<a href="tel:${esc(r.value.replace(/[^\d+]/g, ''))}" dir="ltr" data-noi18n>${esc(r.value)}</a>`;
    return `<span data-noi18n dir="auto" style="white-space:pre-wrap">${esc(r.value)}</span>`;
  };
  return `<div class="card"><div class="card-h"><h2>Reference sheet</h2>${ed ? '<button class="btn" data-addref>Add an entry</button>' : ''}</div>
    <div class="tbl-wrap"><table class="t"><thead><tr>${ed ? '<th>Position</th>' : ''}<th>Name</th><th>Kind</th><th>Value</th>${ed ? '<th class="no-print"></th>' : ''}</tr></thead><tbody>
    ${refs.map((r, i) => `<tr>${ed ? `<td class="nowrap"><button class="btn sm" data-refup="${esc(r.id)}" ${i && r.kind !== 'secret' && refs[i - 1].kind !== 'secret' ? '' : 'disabled'} aria-label="${esc(tr('Move up'))}">↑</button> <button class="btn sm" data-refdown="${esc(r.id)}" ${i + 1 < refs.length && r.kind !== 'secret' && refs[i + 1].kind !== 'secret' ? '' : 'disabled'} aria-label="${esc(tr('Move down'))}">↓</button></td>` : ''}
      <td data-noi18n dir="auto"><b>${esc(LANG === 'ar' ? r.label_ar : r.label_en)}</b><div class="muted">${esc(LANG === 'ar' ? r.label_en : r.label_ar)}</div></td><td>${esc(smaRefKind(r.kind))}</td><td>${val(r)}</td>
      ${ed ? `<td class="no-print nowrap"><button class="btn sm" data-editref="${esc(r.id)}">Edit</button> <button class="btn sm danger" data-delref="${esc(r.id)}">Delete</button></td>` : ''}</tr>`).join('') || `<tr><td colspan="5" class="muted">No entries yet.</td></tr>`}</tbody></table></div>
    <p class="muted" style="padding:8px 12px">What this branch's cashiers look up in the app's console: links, phone numbers, notes and passwords. Passwords are kept locked in the app, and every "Show" is recorded with your name.</p><p class="muted" style="padding:0 12px 8px">Passwords keep their place: moving one needs the password typed again.</p></div>`;
}
function smaRefsWire(main, refs, bid, reload) {
  const form = (r) => dialog({ title: r ? 'Edit the entry' : 'Add an entry', ok: 'Save',
    body: `${r ? `<p class="muted">${esc(smaRefKind(r.kind))}</p>` : `<label class="f">Kind<select class="input" name="kind">${SMA_REF_KINDS.map(([k, l]) => `<option value="${k}">${esc(tr(l))}</option>`).join('')}</select></label>`}
      ${smaField('Name (English)', 'label_en', r?.label_en, 'required maxlength="120" dir="ltr"')}${smaField('Name (Arabic)', 'label_ar', r?.label_ar, 'required maxlength="120" dir="rtl"')}
      <label class="f" data-plain>Value<textarea class="input" name="value" rows="3" maxlength="2000" dir="auto">${esc(r?.value || '')}</textarea></label>
      <label class="f" data-pass hidden>Password<input class="input" type="password" name="password" maxlength="2000" autocomplete="new-password" dir="ltr"></label>
      ${r?.kind === 'secret' ? '<p class="muted">Type the password again to save any change: the ERP never shows a saved password in a form.</p>' : ''}`,
    onOpen: (fm) => {
      const sync = () => { const secret = (r ? r.kind : $('[name=kind]', fm).value) === 'secret'; $('[data-plain]', fm).hidden = secret; $('[data-pass]', fm).hidden = !secret; };
      if (!r) $('[name=kind]', fm).onchange = sync;
      sync();
    },
    onOk: async (fm) => {
      const v = Object.fromEntries(new FormData(fm));
      const kind = r ? r.kind : v.kind;
      const body = { kind, label_en: v.label_en, label_ar: v.label_ar, value: kind === 'secret' ? v.password : v.value };
      await (r ? api('PUT', `/api/sma/references/${r.id}`, body) : api('POST', `/api/sma/branches/${bid}/references`, body)); return true;
    } }).then((ok) => { if (ok === true) { toast(tr('Saved in the app')); reload(); } });
  const add = $('[data-addref]', main);
  if (add) add.onclick = () => form(null);
  for (const x of $$('[data-editref]', main)) x.onclick = () => form(refs.find((r) => r.id === x.dataset.editref));
  for (const [sel, dir] of [['refup', 'up'], ['refdown', 'down']]) {
    for (const x of $$(`[data-${sel}]`, main)) x.onclick = () => busy(x, async () => { await api('POST', `/api/sma/references/${x.dataset[sel]}/move`, { dir }); reload(); });
  }
  for (const x of $$('[data-delref]', main)) {
    x.onclick = async () => {
      if (!await modal({ title: tr('Delete this entry?'), body: `<p>${esc(tr('The branch\'s cashiers can no longer see it.'))}</p>`, ok: 'Delete', okClass: 'danger' })) return;
      await busy(x, async () => { await api('DELETE', `/api/sma/references/${x.dataset.delref}`); toast(tr('Deleted in the app')); reload(); });
    };
  }
  for (const x of $$('[data-reveal]', main)) {
    x.onclick = () => busy(x, async () => {
      const r = await api('POST', `/api/sma/references/${x.dataset.reveal}/reveal`);
      const span = $(`[data-secret="${x.dataset.reveal}"]`, main);
      span.textContent = r.value ?? ''; span.classList.remove('muted'); span.dir = 'ltr';
      x.remove();
      setTimeout(() => { if (span.isConnected) { span.textContent = '••••••••'; span.classList.add('muted'); } }, 30000);
    });
  }
}

// ───────────────────────── Staff ─────────────────────────
const SMA_ROLES = { admin: 'Administrator', accountant: 'Accountant', customer: 'Customer (no staff role)', branch_staff: 'Branch account', call_center: 'Call centre account' };
const smaRole = (r) => tr(SMA_ROLES[r] || r);
const smaWho = (p) => `<span data-noi18n dir="auto"><b>${esc(p.full_name || p.email || p.sign_in_email || p.phone_number || '—')}</b></span><div class="muted" data-noi18n dir="ltr" style="text-align:start">${esc([p.email || p.sign_in_email, p.phone_number].filter(Boolean).join(' · '))}</div>`;
/** A random password the person can copy and hand over (letters and digits, no look-alikes). */
function smaMakePassword(n = 16) {
  const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789', a = new Uint32Array(n);
  crypto.getRandomValues(a);
  return Array.from(a, (x) => abc[x % abc.length]).join('');
}
const smaPasswordField = (min) => `<label class="f">Password<span class="row" style="gap:6px"><input class="input grow" name="password" required minlength="${min}" maxlength="200" autocomplete="new-password" dir="ltr" data-noi18n>
  <button class="btn" type="button" data-makepw>Make one</button></span></label><p class="muted"><span>At least</span> <span data-noi18n>${min}</span> <span>characters. Copy it now and hand it over: it is not shown again.</span></p>`;
const smaWirePassword = (fm) => { const b = $('[data-makepw]', fm); if (b) b.onclick = () => { $('[name=password]', fm).value = smaMakePassword(); }; };

async function SmaStaff(main) {
  const st = await smaReady(main, 'App Staff');
  if (!st) return;
  if (!st.can_edit) { main.innerHTML = head('App Staff') + smaNoEdit; return; }
  const d = await GET('/api/sma/staff');
  const done = () => SmaStaff(main);
  const bname = (bid) => { const b = d.branches.find((x) => x.id === bid); return b ? smaName(b) : '—'; };
  const mfa = (p) => (p.mfa_confirmed ? '<span class="badge b-RECEIVED">Authenticator confirmed</span>'
    : !p.verified_factors ? '<span class="badge b-SUBMITTED">No authenticator yet</span>' : '<span class="badge b-SUBMITTED">Authenticator not confirmed</span>');
  main.innerHTML = head('App Staff', 'Who can use the customer app\'s console: administrators, accountants and branch accounts')
    + `<div class="card"><div class="card-h"><h2>Administrators and accountants</h2></div>
      <div class="tbl-wrap"><table class="t"><thead><tr><th>Person</th><th>Role</th><th>Authenticator</th><th class="no-print"></th></tr></thead><tbody>
      ${d.office.map((p) => `<tr><td>${smaWho(p)}</td><td>${esc(smaRole(p.role))}${p.erp ? ' <span class="badge b-DRAFT">ERP account</span>' : ''}</td><td>${mfa(p)}</td>
        <td class="no-print nowrap">${p.erp ? '' : `${p.mfa_confirmed === false && p.verified_factors === 1 ? `<button class="btn sm primary" data-pin="${esc(p.id)}">Confirm authenticator</button> ` : ''}<button class="btn sm" data-role="${esc(p.id)}">Change role</button>`}</td></tr>`).join('') || '<tr><td colspan="4" class="muted">No administrators or accountants.</td></tr>'}</tbody></table></div>
      <p class="muted" style="padding:8px 12px">A new administrator or accountant has no access until they set up an authenticator app and another administrator confirms it here.</p></div>
    <div class="card card-b"><h2>Give someone an office role</h2>
      <p class="muted">The person needs an app account first (they sign up in the app). Find them by name, email or phone.</p>
      <form class="row" style="gap:8px" data-find><input class="input" type="search" name="q" minlength="2" maxlength="100" placeholder="${esc(tr('Name, email or phone'))}" style="max-width:320px" required><button class="btn" type="submit">Find</button></form>
      <div data-found></div></div>
    <div class="card"><div class="card-h"><h2>Branch accounts</h2><button class="btn" data-addops>Add an account</button></div>
      <div class="tbl-wrap"><table class="t"><thead><tr><th>Person</th><th>Kind</th><th>Branch</th><th class="no-print"></th></tr></thead><tbody>
      ${d.ops.map((a) => `<tr><td>${smaWho(a)}</td><td>${esc(smaRole(a.role))}</td><td data-noi18n dir="auto">${a.role === 'branch_staff' ? esc(bname(a.branch_id)) : '—'}</td>
        <td class="no-print nowrap"><button class="btn sm" data-pw="${esc(a.id)}">New password</button> <button class="btn sm danger" data-delops="${esc(a.id)}">Delete</button></td></tr>`).join('') || '<tr><td colspan="4" class="muted">No branch accounts.</td></tr>'}</tbody></table></div>
      <p class="muted" style="padding:8px 12px">A branch account sees only its own branch in the app's console.</p></div>
    <div class="card"><div class="card-h"><h2>Role changes</h2></div>
      <div class="tbl-wrap"><table class="t"><thead><tr><th>When</th><th>Person</th><th>Change</th><th>Reason</th><th>By</th></tr></thead><tbody>
      ${d.audit.map((x) => `<tr><td class="nowrap" data-noi18n>${smaTime(x.changed_at)}</td><td data-noi18n dir="auto">${esc(x.target_name || x.target_email || x.target_phone || '—')}</td>
        <td>${esc(smaRole(x.old_role))} → ${esc(smaRole(x.new_role))}</td><td data-noi18n dir="auto">${esc(x.reason || '')}</td><td data-noi18n dir="auto">${esc(x.changed_by_name || x.changed_by_email || '')}</td></tr>`).join('') || '<tr><td colspan="5" class="muted">No role changes yet.</td></tr>'}</tbody></table></div></div>`;

  const roleForm = (p) => dialog({ title: `${tr('Change role')}: ${p.full_name || p.email || p.phone_number || ''}`, rawTitle: true, ok: 'Change role', okClass: 'danger',
    body: `<label class="f">New role<select class="input" name="role">${['admin', 'accountant', 'customer'].map((r) => `<option value="${r}" ${r === p.role ? 'selected' : ''}>${esc(smaRole(r))}</option>`).join('')}</select></label>
      <label class="f">Reason (kept in the app's record)<input class="input" name="reason" required minlength="3" maxlength="500" dir="auto"></label>
      <p class="muted">An administrator can change everything in the app, including payments and other people's access.</p>`,
    onOk: async (fm) => { await api('POST', `/api/sma/staff/${encodeURIComponent(p.id)}/role`, Object.fromEntries(new FormData(fm))); return true; } })
    .then((ok) => { if (ok === true) { toast(tr('Saved in the app')); done(); } });
  for (const b of $$('[data-role]', main)) b.onclick = () => roleForm(d.office.find((p) => p.id === b.dataset.role));
  for (const b of $$('[data-pin]', main)) {
    b.onclick = () => {
      const p = d.office.find((x) => x.id === b.dataset.pin);
      dialog({ title: `${tr('Confirm authenticator')}: ${p.full_name || p.email || ''}`, rawTitle: true, ok: 'Confirm authenticator',
        body: `<p>${esc(tr('Confirm only after checking with the person that they set up this authenticator themselves. From then on their role works.'))}</p>
          <label class="f">Reason (kept in the app's record)<input class="input" name="reason" required minlength="3" maxlength="500" dir="auto"></label>`,
        onOk: async (fm) => { await api('POST', `/api/sma/staff/${encodeURIComponent(p.id)}/confirm-authenticator`, Object.fromEntries(new FormData(fm))); return true; } })
        .then((ok) => { if (ok === true) { toast(tr('Saved in the app')); done(); } });
    };
  }
  const find = $('[data-find]', main), found = $('[data-found]', main);
  find.onsubmit = (e) => {
    e.preventDefault();
    busy($('[type=submit]', find), async () => {
      const rows = await GET(`/api/sma/staff/search?q=${encodeURIComponent(find.q.value.trim())}`);
      found.innerHTML = rows.length ? `<div class="tbl-wrap"><table class="t"><thead><tr><th>Person</th><th>Role now</th><th class="no-print"></th></tr></thead><tbody>
        ${rows.map((p) => `<tr><td>${smaWho(p)}</td><td>${esc(smaRole(p.role))}</td><td class="no-print">${p.erp || p.role === 'branch_staff' || p.role === 'call_center' ? '' : `<button class="btn sm" data-give="${esc(p.id)}">Change role</button>`}</td></tr>`).join('')}</tbody></table></div>`
        : `<p class="muted">${esc(tr('No account found.'))}</p>`;
      for (const b of $$('[data-give]', found)) b.onclick = () => roleForm(rows.find((p) => p.id === b.dataset.give));
    });
  };
  $('[data-addops]', main).onclick = () => dialog({ title: 'Add a branch account', ok: 'Create the account',
    body: `<label class="f">Branch<select class="input" name="branch_id">${d.branches.map((b) => `<option value="${esc(b.id)}">${esc(smaName(b))}</option>`).join('')}</select></label>
      ${smaField('Name', 'full_name', '', 'maxlength="120" dir="auto"')}${smaField('Email (they sign in with it)', 'email', '', 'type="email" required maxlength="200" dir="ltr"')}
      ${smaPasswordField(d.min_password)}`,
    onOpen: (fm) => smaWirePassword(fm),
    onOk: async (fm) => { await api('POST', '/api/sma/staff', { ...Object.fromEntries(new FormData(fm)), role: 'branch_staff' }); return true; } })
    .then((ok) => { if (ok === true) { toast(tr('Account created in the app')); done(); } });
  for (const b of $$('[data-pw]', main)) {
    b.onclick = () => {
      const a = d.ops.find((x) => x.id === b.dataset.pw);
      dialog({ title: `${tr('New password')}: ${a.full_name || a.email}`, rawTitle: true, ok: 'Save the password', body: smaPasswordField(d.min_password), onOpen: smaWirePassword,
        onOk: async (fm) => { await api('POST', `/api/sma/staff/${encodeURIComponent(a.id)}/password`, Object.fromEntries(new FormData(fm))); return true; } })
        .then((ok) => { if (ok === true) toast(tr('Password changed in the app')); });
    };
  }
  for (const b of $$('[data-delops]', main)) {
    b.onclick = async () => {
      const a = d.ops.find((x) => x.id === b.dataset.delops);
      if (!await modal({ title: `${tr('Delete this account?')}`, body: `<p data-noi18n dir="auto"><b>${esc(a.full_name || a.email)}</b></p><p>${esc(tr('They can no longer sign in to the app\'s console. This cannot be undone.'))}</p>`, ok: 'Delete', okClass: 'danger' })) return;
      await busy(b, async () => { await api('DELETE', `/api/sma/staff/${encodeURIComponent(a.id)}`); toast(tr('Deleted in the app')); done(); });
    };
  }
}

// ───────────────────────── App health ─────────────────────────
const SMA_PARTS = { lazywait: 'Orders to the POS (LazyWait)', order_integrity: 'Order checks', order_flow: 'Order flow', account_deletion: 'Account deletion', payment: 'Card payments',
  push: 'Notifications', email: 'Email', otp: 'Sign-in codes', database_jobs: 'Scheduled jobs', branch_availability: 'Branch and item reopening' };
const SMA_STATES = { healthy: ['b-RECEIVED', 'Healthy'], idle: ['b-RECEIVED', 'Nothing waiting'], degraded: ['b-SUBMITTED', 'Needs a look'], failing: ['b-REJECTED', 'Failing'],
  configuration_error: ['b-REJECTED', 'Set up wrongly'], disabled: ['b-DRAFT', 'Switched off'], not_configured: ['b-DRAFT', 'Not set up'], not_monitored: ['b-DRAFT', 'Not watched'], unavailable: ['b-DRAFT', 'Cannot tell'] };
const SMA_HEALTH_ATTN = {
  PAYMENT_INTEGRITY_INCIDENTS: 'Card payment problems need checking.',
  STALE_PAYMENT_INITIATIONS: 'A card payment has not been confirmed for more than 30 minutes.',
  PUSH_SEND_FAILURES_24H: 'Some notifications failed to send in the last 24 hours.',
  BRANCH_AVAILABILITY_FAILING: 'Closed items or paused delivery have stopped reopening on time.',
  BRANCH_AVAILABILITY_DEGRADED: 'Some closures are past their reopening time.',
  OPERATIONS_AUTOMATION_JOBS_FAILING: 'An automatic job (alerts or daily summary) has stopped running.',
  OPERATIONS_AUTOMATION_JOBS_DEGRADED: 'An automatic job (alerts or daily summary) needs a look.',
};
const SMA_RULES = {
  PAID_ORDER_NOT_SYNCED: 'Paid order not sent to the POS', PAID_ORDER_AWAITING_PAYMENT: 'Paid order still waiting for payment', CAPTURED_PAYMENT_WITHOUT_ORDER: 'Payment taken with no order',
  PAYMENT_AMOUNT_MISMATCH: 'Payment amount does not match the order', DUPLICATE_PROVIDER_REFERENCE: 'Same payment used twice', MULTIPLE_SUCCESSFUL_CAPTURES: 'Customer charged more than once',
  PAID_ORDER_DEAD_LETTER: 'Paid order could not be sent to the POS', SYNCED_WITHOUT_USABLE_REFERENCE: 'Sent to the POS without a POS number', REFERENCE_WITH_NON_SYNCED_STATE: 'POS number on an order not marked as sent',
  OVERDUE_SYNC_RETRY: 'Sending to the POS is overdue', ABANDONED_AWAITING_PAYMENT: 'Order left waiting for payment', UNPAID_ORDER_NOT_SYNCED: 'Cash order not sent to the POS',
  UNPAID_ORDER_DEAD_LETTER: 'Cash order could not be sent to the POS', REFUND_FAILED: 'Refund failed', DUPLICATE_PAYMENT_RECORDED: 'Payment recorded twice',
  PAYMENT_VERIFICATION_MISMATCH: 'Payment check does not match', PAYMENT_CONFIRMATION_FAILED: 'Payment taken but order not confirmed', REFUND_STUCK: 'Refund still being retried',
  POS_CONFIRMATION_REQUIRED: 'POS has not confirmed the order',
};
const smaHuman = (code) => String(code || '').replace(/_/g, ' ').toLowerCase().replace(/^./, (c) => c.toUpperCase());
const smaState = (s) => { const [cls, label] = SMA_STATES[s] || ['b-DRAFT', s]; return `<span class="badge ${cls}">${esc(tr(label))}</span>`; };
const smaSeverity = (s) => (s === 'critical' ? '<span class="badge b-REJECTED">Urgent</span>' : '<span class="badge b-SUBMITTED">Warning</span>');
const smaPart = (p) => (SMA_PARTS[p] ? esc(tr(SMA_PARTS[p])) : `<span data-noi18n>${esc(smaHuman(p))}</span>`);

/** Why the app stopped an account deletion, in plain words. */
function smaDeletionWhy(reason) {
  if (reason === 'staff_account_requires_admin') return 'A staff account asked to be deleted. Staff accounts are never deleted this way.';
  if (reason && /^blocked_.+_over_sla$/.test(reason)) return 'An order or payment was still open after the waiting period.';
  return 'Deleting failed several times.';
}
const SMA_REMIND = [[1, '1 hour'], [2, '2 hours'], [4, '4 hours'], [8, '8 hours'], [12, '12 hours'], [24, '1 day'], [48, '2 days'], [168, '1 week']];
/** The reminder choices, with the saved value picked. */
function smaHours(minutes) {
  const h = Math.round(Number(minutes) / 60);
  return SMA_REMIND.map(([v, l]) => `<option value="${v}" ${v === h ? 'selected' : ''}>${esc(tr(l))}</option>`).join('');
}

async function SmaHealth(main) {
  const st = await smaReady(main, 'App Health');
  if (!st) return;
  if (!st.can_edit) { main.innerHTML = head('App Health') + smaNoEdit; return; }
  const d = await GET('/api/sma/health');
  const sm = d.summary, done = () => SmaHealth(main);
  const bname = (bid) => { const b = d.branches.find((x) => x.id === bid); return b ? smaName(b) : ''; };
  const overall = sm ? (SMA_STATES[sm.overall_state] || SMA_STATES.unavailable) : SMA_STATES.unavailable;
  const missing = (err) => (err ? `<p class="muted" style="padding:8px 12px"><span>The app did not give this part</span>: <span data-noi18n>${esc(err)}</span></p>` : '');
  main.innerHTML = head('App Health', 'Is the customer app working? Each part of it, what needs attention, and order problems', `<button class="btn" data-reload>${icon('clock')}<span>Check again</span></button>`)
    + `<div class="tiles">
      <div class="card tile"><div class="v"><span class="badge ${overall[0]}">${esc(tr(overall[1]))}</span></div><div class="l">Overall</div>${sm ? `<div class="muted" data-noi18n>${smaTime(sm.generated_at)}</div>` : ''}</div>
      <div class="card tile"><div class="v" data-noi18n>${sm ? smaN(sm.critical_attention_count) : '—'}</div><div class="l">Urgent</div></div>
      <div class="card tile"><div class="v" data-noi18n>${sm ? smaN(sm.warning_attention_count) : '—'}</div><div class="l">Warnings</div></div>
      <div class="card tile"><div class="v" data-noi18n>${smaN(d.alerts.length)}</div><div class="l">Open alerts</div></div>
      <div class="card tile"><div class="v" data-noi18n>${smaN(d.incidents.length)}</div><div class="l">Order problems</div></div></div>`
    + `<div class="card"><div class="card-h"><h2>Needs attention</h2></div>
      ${sm && sm.attention.length ? `<div class="tbl-wrap"><table class="t"><thead><tr><th>Level</th><th>What</th><th>Part</th><th class="num">How many</th><th>Since</th></tr></thead><tbody>
        ${sm.attention.map((a) => `<tr><td>${smaSeverity(a.severity)}</td><td>${SMA_HEALTH_ATTN[a.code] ? esc(tr(SMA_HEALTH_ATTN[a.code])) : `<span data-noi18n>${esc(smaHuman(a.code))}</span>`}</td><td>${smaPart(a.subsystem)}</td><td class="num" data-noi18n>${smaN(a.count)}</td><td data-noi18n>${a.oldest_at ? smaTime(a.oldest_at) : ''}</td></tr>`).join('')}</tbody></table></div>`
        : sm ? '<p class="muted" style="padding:8px 12px">Nothing needs attention.</p>' : ''}${missing(d.summary_error)}</div>`
    + (sm ? `<div class="card"><div class="card-h"><h2>Parts of the app</h2></div><div class="tbl-wrap"><table class="t"><thead><tr><th>Part</th><th>State</th><th>Important</th></tr></thead><tbody>
        ${sm.systems.map((x) => `<tr><td>${smaPart(x.id)}</td><td>${smaState(x.state)}</td><td>${x.critical ? '<span>Yes</span>' : ''}</td></tr>`).join('')}</tbody></table></div></div>
      <div class="card"><div class="card-h"><h2>Scheduled jobs</h2></div><div class="tbl-wrap"><table class="t"><thead><tr><th>Scheduled job</th><th>Part</th><th>State</th><th>Last ran</th><th>Last worked</th></tr></thead><tbody>
        ${sm.jobs.map((j) => `<tr><td data-noi18n dir="ltr">${esc(j.job_name)}${j.active ? '' : ' <span class="badge b-DRAFT">Switched off</span>'}</td><td>${smaPart(j.subsystem)}</td><td>${smaState(j.state)}</td>
          <td data-noi18n>${j.latest_run_at ? smaTime(j.latest_run_at) : '—'}</td><td data-noi18n>${j.latest_success_at ? smaTime(j.latest_success_at) : '—'}</td></tr>`).join('') || '<tr><td colspan="5" class="muted">No scheduled jobs.</td></tr>'}</tbody></table></div></div>` : '')
    + `<div class="card"><div class="card-h"><h2>Order problems</h2></div>
      ${d.incidents.length ? `<div class="tbl-wrap"><table class="t"><thead><tr><th>Level</th><th>Problem</th><th>Order</th><th>Branch</th><th>First seen</th><th>Status</th><th class="no-print"></th></tr></thead><tbody>
        ${d.incidents.map((i) => `<tr><td>${smaSeverity(i.severity)}</td><td>${SMA_RULES[i.rule_code] ? esc(tr(SMA_RULES[i.rule_code])) : `<span data-noi18n>${esc(smaHuman(i.rule_code))}</span>`}</td>
          <td data-noi18n>${i.order_id ? `<a href="#/sma-orders/${esc(i.order_id)}">${esc(i.order_number || i.order_id.slice(0, 8))}</a>` : '—'}</td><td data-noi18n dir="auto">${esc(bname(i.branch_id))}</td>
          <td data-noi18n>${smaTime(i.first_detected_at)}</td><td>${i.status === 'acknowledged' ? '<span class="badge b-DRAFT">Someone is on it</span>' : '<span class="badge b-SUBMITTED">Open</span>'}</td>
          <td class="no-print">${i.status === 'open' ? `<button class="btn sm" data-ack="${esc(i.id)}">I'm on it</button>` : ''}</td></tr>`).join('')}</tbody></table></div>`
        : d.incidents_error ? '' : '<p class="muted" style="padding:8px 12px">No order problems.</p>'}${missing(d.incidents_error)}
      <p class="muted" style="padding:8px 12px">The app checks orders and payments every few minutes. A problem leaves this list by itself once it is fixed.</p></div>`
    + `<div class="card"><div class="card-h"><h2>Open alerts</h2></div>
      ${d.alerts.length ? `<div class="tbl-wrap"><table class="t"><thead><tr><th>Level</th><th>Part</th><th>What</th><th>First seen</th><th class="num">Times seen</th></tr></thead><tbody>
        ${d.alerts.map((a) => `<tr><td>${smaSeverity(a.severity)}</td><td>${smaPart(a.subsystem)}</td><td data-noi18n>${esc(smaHuman(a.condition_code))}</td><td data-noi18n>${a.first_seen_at ? smaTime(a.first_seen_at) : ''}</td><td class="num" data-noi18n>${smaN(a.occurrence_count)}</td></tr>`).join('')}</tbody></table></div>`
        : d.alerts_error ? '' : '<p class="muted" style="padding:8px 12px">No open alerts.</p>'}${missing(d.alerts_error)}</div>`
    + `<div class="card"><div class="card-h"><h2>Account deletions waiting for a decision</h2></div>
      ${d.deletions.length ? `<div class="tbl-wrap"><table class="t"><thead><tr><th>Asked on</th><th>Why it stopped</th><th class="no-print"></th></tr></thead><tbody>
        ${d.deletions.map((r) => `<tr><td data-noi18n>${smaTime(r.requested_at)}</td><td>${esc(tr(smaDeletionWhy(r.reason)))} <span class="muted" data-noi18n>(${esc(r.reason || '—')})</span></td>
          <td class="no-print nowrap">${r.can_retry && r.reason !== 'staff_account_requires_admin' ? `<button class="btn sm" data-del-retry="${esc(r.id)}">Try again</button> ` : ''}<button class="btn sm" data-del-fail="${esc(r.id)}">Close without deleting</button></td></tr>`).join('')}</tbody></table></div>`
        : d.deletions_error ? '' : '<p class="muted" style="padding:8px 12px">No account deletions waiting.</p>'}${missing(d.deletions_error)}
      <p class="muted" style="padding:8px 12px">While a request waits here the customer cannot place new orders. Try again once the reason is cleared; close it to keep the account.</p></div>`
    + (d.alert_email ? `<form class="card card-b" id="sma-alert-f"><h2>Alert emails</h2>
      <p class="muted">${esc(tr('The app emails its alerts to every administrator of the app.'))}</p>
      ${smaCheck('Send alert emails', 'on', d.alert_email.on)}
      <div class="form-grid"><label class="f">Which alerts<select class="input" name="min_severity">${[['critical', 'Urgent only'], ['warning', 'Urgent and warnings']].map(([v, l]) => `<option value="${v}" ${d.alert_email.min_severity === v ? 'selected' : ''}>${esc(tr(l))}</option>`).join('')}</select></label>
        <label class="f">Email language<select class="input" name="language"><option value="en" ${d.alert_email.language === 'en' ? 'selected' : ''} data-noi18n>English</option><option value="ar" ${d.alert_email.language === 'ar' ? 'selected' : ''} data-noi18n>العربية</option></select></label>
        <label class="f">Remind about urgent alerts every<select class="input" name="critical_reminder_hours">${smaHours(d.alert_email.critical_reminder_minutes)}</select></label>
        <label class="f">Remind about warnings every<select class="input" name="warning_reminder_hours">${smaHours(d.alert_email.warning_reminder_minutes)}</select></label></div>
      ${smaCheck('Also email when a problem clears', 'recovery', d.alert_email.recovery)}
      <div class="row"><button class="btn primary" type="submit">Save alert emails</button></div></form>` : `<div class="card">${missing(d.alert_email_error)}</div>`);
  $('[data-reload]', main).onclick = done;
  const af = $('#sma-alert-f', main);
  if (af) af.onsubmit = (e) => { e.preventDefault(); busy($('[type=submit]', af), async () => { await api('PUT', '/api/sma/health/alert-email', smaValues(af)); toast(tr('Saved in the app')); done(); }); };
  for (const b of $$('[data-del-retry]', main)) {
    b.onclick = () => dialog({ title: 'Try the deletion again', ok: 'Try again',
      body: `<p>${esc(tr('The app tries to delete this account again on its next run.'))}</p><label class="f">Note (optional)<input class="input" name="note" maxlength="500" dir="auto"></label>`,
      onOk: async (fm) => { await api('POST', `/api/sma/health/deletions/${encodeURIComponent(b.dataset.delRetry)}`, { action: 'retry', note: new FormData(fm).get('note') }); return true; } })
      .then((ok) => { if (ok === true) { toast(tr('Saved in the app')); done(); } });
  }
  for (const b of $$('[data-del-fail]', main)) {
    b.onclick = () => dialog({ title: 'Close without deleting', ok: 'Close without deleting', okClass: 'danger',
      body: `<p>${esc(tr('The account is kept and the customer can order again. Tell the customer why.'))}</p><label class="f">Why<input class="input" name="note" required minlength="3" maxlength="500" dir="auto"></label>`,
      onOk: async (fm) => { await api('POST', `/api/sma/health/deletions/${encodeURIComponent(b.dataset.delFail)}`, { action: 'fail', note: new FormData(fm).get('note') }); return true; } })
      .then((ok) => { if (ok === true) { toast(tr('Saved in the app')); done(); } });
  }
  for (const b of $$('[data-ack]', main)) {
    b.onclick = () => dialog({ title: "I'm on it", ok: "I'm on it",
      body: `<p>${esc(tr('Marks the problem so others know someone is dealing with it. It stays listed until it is fixed.'))}</p><label class="f">Note (optional)<input class="input" name="note" maxlength="500" dir="auto"></label>`,
      onOk: async (fm) => { await api('POST', `/api/sma/health/incidents/${encodeURIComponent(b.dataset.ack)}/acknowledge`, Object.fromEntries(new FormData(fm))); return true; } })
      .then((ok) => { if (ok === true) { toast(tr('Saved in the app')); done(); } });
  }
}

// ───────────────────────── App settings (general)
async function SmaSettings(main) {
  const st = await smaReady(main, 'App Settings');
  if (!st) return;
  if (!st.can_edit) { main.innerHTML = head('App Settings') + smaNoEdit; return; }
  const d = await GET('/api/sma/settings');
  const s = d.settings, done = () => SmaSettings(main);
  const opt = (v, l, cur) => `<option value="${v}" ${String(cur ?? '') === String(v) ? 'selected' : ''}>${esc(tr(l))}</option>`;
  const contact = (k, label, extra) => `<div class="form-grid">${smaField(label, `support_${k}`, s[`support_${k}`], extra)}
    <div class="f" style="justify-content:end">${smaCheck('Show it in the app', `support_${k}_enabled`, s[`support_${k}_enabled`])}</div></div>`;
  main.innerHTML = head('App Settings', 'How customers pay, the support contacts in the app, order limits and VAT')
    + `<form class="card card-b" id="sma-pay-f"><h2>How customers pay</h2>
      ${smaCheck('Card payment (Moyasar)', 'online_payment_enabled', s.online_payment_enabled)}
      <p class="muted">${d.card_ready ? `${esc(tr('The card payment connection is ready'))} <span data-noi18n>(${esc(d.card_mode || '')})</span>.`
        : esc(tr('The card payment connection is not switched on, so card payment cannot be switched on yet.'))}</p>
      ${smaCheck('Cash payment', 'cash_payment_enabled', s.cash_payment_enabled)}
      <div class="form-grid"><label class="f">Chosen first at checkout<select class="input" name="default_payment_method">
        ${opt('', 'No default', s.default_payment_method)}${opt('online', 'Card', s.default_payment_method)}${opt('cash', 'Cash', s.default_payment_method)}</select></label></div>
      ${smaCheck('Card payment outage (tells the team card payment is having problems)', 'payment_outage_mode_enabled', s.payment_outage_mode_enabled)}
      <div class="row"><button class="btn primary" type="submit">Save how customers pay</button></div></form>
    <form class="card card-b" id="sma-gen-f"><h2>Support contacts</h2>
      <p class="muted">${esc(tr('Shown to customers on the app\'s help screen. Each one shows only when it is filled in and ticked.'))}</p>
      ${contact('phone', 'Support phone', 'inputmode="tel" dir="ltr" maxlength="20"')}
      ${contact('whatsapp', 'WhatsApp number', 'inputmode="tel" dir="ltr" maxlength="20" placeholder="05XXXXXXXX"')}
      ${contact('email', 'Support email', 'type="email" dir="ltr" maxlength="200"')}
      <div class="form-grid">${smaField('Working hours (English)', 'support_hours_en', s.support_hours_en, 'maxlength="120" dir="ltr"')}
        ${smaField('Working hours (Arabic)', 'support_hours_ar', s.support_hours_ar, 'maxlength="120" dir="rtl"')}
        ${smaField('Note to customers (English)', 'support_desc_en', s.support_desc_en, 'maxlength="300" dir="ltr"')}
        ${smaField('Note to customers (Arabic)', 'support_desc_ar', s.support_desc_ar, 'maxlength="300" dir="rtl"')}</div>
      <h2>Order limits</h2>
      <div class="form-grid">${smaField('Open orders one customer may have at once', 'order_limit_open', s.order_limit_open, 'required inputmode="numeric" type="number" min="1" max="100"')}
        ${smaField('Orders one customer may place in an hour', 'order_limit_per_hour', s.order_limit_per_hour, 'required inputmode="numeric" type="number" min="1" max="100"')}</div>
      <h2>VAT</h2>
      <div class="form-grid">${smaField('VAT (%)', 'vat_percentage', s.vat_percentage, 'required inputmode="decimal"')}</div>
      <div class="row"><button class="btn primary" type="submit">Save the settings</button></div></form>`;
  const pf = $('#sma-pay-f', main);
  const sync = () => { const cb = pf.online_payment_enabled; cb.disabled = !d.card_ready && !cb.checked; };
  sync(); pf.online_payment_enabled.onchange = sync;
  pf.onsubmit = (e) => {
    e.preventDefault();
    busy($('[type=submit]', pf), async () => {
      const v = smaValues(pf);
      if (v.online_payment_enabled !== s.online_payment_enabled && !await modal({
        title: tr(v.online_payment_enabled ? 'Switch card payment on?' : 'Switch card payment off?'),
        body: `<p>${esc(tr(v.online_payment_enabled ? 'Customers can pay by card in the app at once.' : 'Customers can no longer pay by card in the app. Orders already paid are not affected.'))}</p>`,
        ok: v.online_payment_enabled ? 'Switch on' : 'Switch off', okClass: 'danger' })) return;
      await api('PUT', '/api/sma/settings/payments', v); toast(tr('Saved in the app')); done();
    });
  };
  const gf = $('#sma-gen-f', main);
  gf.onsubmit = (e) => {
    e.preventDefault();
    busy($('[type=submit]', gf), async () => {
      const v = smaValues(gf);
      if (Number(v.vat_percentage) !== Number(s.vat_percentage)) {
        if (!await modal({ title: tr('Change VAT?'), body: `<p>${esc(tr('Changing VAT changes the price of every new order in the app.'))}</p>`, ok: 'Change VAT', okClass: 'danger' })) return;
        v.confirm_vat = true;
      }
      await api('PUT', '/api/sma/settings', v); toast(tr('Saved in the app')); done();
    });
  };
}

// ───────────────────────── App card payment connection
async function SmaPayment(main) {
  const st = await smaReady(main, 'App Card Payment');
  if (!st) return;
  if (!st.can_edit) { main.innerHTML = head('App Card Payment') + smaNoEdit; return; }
  const d = await GET('/api/sma/payment');
  const done = () => SmaPayment(main);
  const secret = (k, label) => `<label class="f">${label}<input class="input" name="${k}" type="password" autocomplete="new-password" dir="ltr" maxlength="500" placeholder="${esc(tr(d.secrets_set[k] ? 'Saved. Leave empty to keep it' : 'Not set. Paste it here'))}"></label>`;
  const stt = d.status;
  main.innerHTML = head('App Card Payment', 'The customer app\'s card payment connection (Moyasar): keys, test or live, and a connection test', `<button class="btn" data-test>${icon('check')}<span>Test the connection</span></button>`)
    + `<div class="tiles">
      <div class="card tile"><div class="v">${esc(tr(d.enabled ? 'Switched on' : 'Switched off'))}</div><div class="l">Connection</div></div>
      <div class="card tile"><div class="v">${esc(tr(d.mode === 'live' ? 'Live' : 'Test'))}</div><div class="l">Mode</div></div>
      <div class="card tile"><div class="v">${esc(tr(d.card_payment_on ? 'Switched on' : 'Switched off'))}</div><div class="l">Customers pay by card</div><div class="muted"><a href="#/sma-settings">${esc(tr('Change in App Settings'))}</a></div></div>
      <div class="card tile"><div class="v">${stt ? esc(tr(stt.config_ok === false ? 'Needs a look' : 'Ready')) : '—'}</div><div class="l">App check</div>${stt && stt.config_reason ? `<div class="muted" data-noi18n>${esc(stt.config_reason)}</div>` : ''}</div></div>
    ${d.status_error ? `<p class="muted"><span>The app did not give this part</span>: <span data-noi18n>${esc(d.status_error)}</span></p>` : ''}
    <form class="card card-b" id="sma-payc-f"><h2>Connection</h2>
      ${smaCheck('Connection switched on', 'enabled', d.enabled)}
      <div class="form-grid"><label class="f">Mode<select class="input" name="mode"><option value="test" ${d.mode === 'test' ? 'selected' : ''}>${esc(tr('Test'))}</option><option value="live" ${d.mode === 'live' ? 'selected' : ''}>${esc(tr('Live (real payments)'))}</option></select></label>
        ${smaField('Payment page time limit (minutes, 5 to 60)', 'invoice_expiry_minutes', d.invoice_expiry_minutes, 'required type="number" min="5" max="60" inputmode="numeric"')}</div>
      <h2>Test keys</h2>
      <div class="form-grid">${smaField('Test publishable key (pk_test_…)', 'moyasar_test_publishable_key', d.moyasar_test_publishable_key, 'dir="ltr" maxlength="220"')}
        ${secret('moyasar_test_secret_key', 'Test secret key (sk_test_…)')}${secret('moyasar_test_webhook_secret_token', 'Test webhook token')}</div>
      <h2>Live keys</h2>
      <div class="form-grid">${smaField('Live publishable key (pk_live_…)', 'moyasar_live_publishable_key', d.moyasar_live_publishable_key, 'dir="ltr" maxlength="220"')}
        ${secret('moyasar_live_secret_key', 'Live secret key (sk_live_…)')}${secret('moyasar_live_webhook_secret_token', 'Live webhook token')}</div>
      <p class="muted">${esc(tr('Secret keys and tokens are never shown again once saved. Leave a box empty to keep the one already set.'))}</p>
      <div class="row"><button class="btn primary" type="submit">Save the connection</button></div></form>`;
  $('[data-test]', main).onclick = (e) => busy(e.currentTarget, async () => {
    const r = await api('POST', '/api/sma/payment/test', {});
    toast(`${tr(r.ok ? 'The connection works' : 'The connection test failed')}${r.message ? `: ${r.message}` : ''}`, !r.ok);
  });
  const f = $('#sma-payc-f', main);
  f.onsubmit = (e) => {
    e.preventDefault();
    busy($('[type=submit]', f), async () => {
      const v = smaValues(f);
      v.updated_at = d.updated_at;
      if (v.mode === 'live' && d.mode !== 'live') {
        if (!await modal({ title: tr('Switch to live?'), body: `<p>${esc(tr('Live mode takes real payments from customers\' cards.'))}</p>`, ok: 'Switch to live', okClass: 'danger' })) return;
        v.confirm_live = true;
      }
      if (d.card_payment_on && (v.mode !== d.mode || v.enabled !== d.enabled)) {
        if (!await modal({ title: tr('Customers are paying by card now'), body: `<p>${esc(tr('Changing the connection now affects customers paying at this moment.'))}</p>`, ok: 'Change it', okClass: 'danger' })) return;
        v.confirm_card_on = true;
      }
      await api('PUT', '/api/sma/payment', v); toast(tr('Saved in the app')); done();
    });
  };
}

// ───────────────────────── App messages: WhatsApp sign-in codes and the email server
async function SmaMessaging(main) {
  const st = await smaReady(main, 'App Messages');
  if (!st) return;
  if (!st.can_edit) { main.innerHTML = head('App Messages') + smaNoEdit; return; }
  const d = await GET('/api/sma/messaging');
  const done = () => SmaMessaging(main);
  const secret = (x, k, label) => `<label class="f">${label}<input class="input" name="${k}" type="password" autocomplete="new-password" dir="ltr" maxlength="1000" placeholder="${esc(tr(x.secrets_set[k] ? 'Saved. Leave empty to keep it' : 'Not set. Paste it here'))}"></label>`;
  const field = (x, k, label, extra = '') => smaField(label, k, x.config[k], `dir="ltr" ${extra}`);
  const ready = (x) => (x.status_error ? `<p class="muted"><span>The app did not give this part</span>: <span data-noi18n>${esc(x.status_error)}</span></p>`
    : x.status ? `<p class="muted">${esc(tr(x.status.ready === false || x.status.config_ok === false ? 'The app says this needs a look' : 'The app says this is ready'))}${x.status.reason || x.status.config_reason ? ` <span data-noi18n>(${esc(x.status.reason || x.status.config_reason)})</span>` : ''}</p>` : '');
  const w = d.whatsapp, m = d.email;
  main.innerHTML = head('App Messages', 'How the customer app sends sign-in codes on WhatsApp and its emails, with a test send')
    + `<form class="card card-b" id="sma-wa-f"><h2>WhatsApp sign-in codes</h2>${ready(w)}
      ${smaCheck('WhatsApp connection switched on', 'enabled', w.enabled)}
      ${smaCheck('Customers sign in with a WhatsApp code', 'whatsapp_login_enabled', w.config.whatsapp_login_enabled === true)}
      <div class="form-grid">${field(w, 'phone_number_id', 'Phone number ID', 'inputmode="numeric" maxlength="30"')}${field(w, 'business_account_id', 'Business account ID (optional)', 'inputmode="numeric" maxlength="30"')}
        ${field(w, 'graph_api_version', 'Graph API version', 'maxlength="10" placeholder="v21.0"')}
        <label class="f">Code language if the customer has none<select class="input" name="otp_default_language"><option value="en" ${w.config.otp_default_language !== 'ar' ? 'selected' : ''} data-noi18n>English</option><option value="ar" ${w.config.otp_default_language === 'ar' ? 'selected' : ''} data-noi18n>العربية</option></select></label>
        ${field(w, 'otp_template_name_en', 'Code message template (English)', 'maxlength="100"')}${field(w, 'otp_template_language_en', 'Its language (English)', 'maxlength="10" placeholder="en_US"')}
        ${field(w, 'otp_template_name_ar', 'Code message template (Arabic)', 'maxlength="100"')}${field(w, 'otp_template_language_ar', 'Its language (Arabic)', 'maxlength="10" placeholder="ar"')}</div>
      ${smaCheck('The template has a copy-code button', 'otp_template_has_copy_button', w.config.otp_template_has_copy_button === true)}
      <div class="form-grid">${secret(w, 'access_token', 'Access token')}${secret(w, 'app_secret', 'App secret')}${secret(w, 'webhook_verify_token', 'Webhook verify token')}${secret(w, 'send_sms_hook_secret', 'Sign-in hook secret (v1,whsec_…)')}</div>
      <div class="row"><button class="btn primary" type="submit">Save WhatsApp</button><button class="btn" type="button" data-test="whatsapp">Send a test code</button></div></form>
    <form class="card card-b" id="sma-em-f"><h2>Email server</h2>${ready(m)}
      ${smaCheck('Email switched on', 'enabled', m.enabled)}
      <div class="form-grid">${field(m, 'host', 'Mail server', 'maxlength="200" placeholder="smtp.example.com"')}${field(m, 'port', 'Port', 'inputmode="numeric" maxlength="5" placeholder="587"')}
        ${field(m, 'username', 'User name', 'maxlength="200"')}${secret(m, 'password', 'Password')}
        ${field(m, 'from_email', 'Sender email', 'type="email" maxlength="200"')}${smaField('Sender name', 'from_name', m.config.from_name, 'maxlength="100" dir="auto"')}
        ${field(m, 'reply_to', 'Reply-to email (optional)', 'type="email" maxlength="200"')}</div>
      ${smaCheck('Use a secure connection (TLS/SSL)', 'secure', m.config.secure === true)}
      <div class="row"><button class="btn primary" type="submit">Save email</button><button class="btn" type="button" data-test="email">Send a test email</button></div></form>`;
  for (const [id, kind, x] of [['#sma-wa-f', 'whatsapp', w], ['#sma-em-f', 'email', m]]) {
    const f = $(id, main);
    f.onsubmit = (e) => {
      e.preventDefault();
      busy($('[type=submit]', f), async () => {
        const v = smaValues(f);
        v.updated_at = x.updated_at;
        if (v.enabled !== x.enabled || (kind === 'whatsapp' && v.whatsapp_login_enabled !== (x.config.whatsapp_login_enabled === true))) {
          if (!await modal({ title: tr('Change it in the app now?'), body: `<p>${esc(tr(kind === 'whatsapp' ? 'Switching WhatsApp or WhatsApp sign-in on or off changes how customers sign in, at once.' : 'Switching email on or off changes the emails the app sends, at once.'))}</p>`, ok: 'Change it', okClass: 'danger' })) return;
          v.confirm_switch = true;
        }
        await api('PUT', `/api/sma/messaging/${kind}`, v); toast(tr('Saved in the app')); done();
      });
    };
  }
  for (const b of $$('[data-test]', main)) {
    const kind = b.dataset.test;
    b.onclick = () => dialog({ title: kind === 'whatsapp' ? 'Send a test code' : 'Send a test email', ok: 'Send',
      body: kind === 'whatsapp'
        ? `<label class="f">Phone number<input class="input" name="phone" required inputmode="tel" dir="ltr" maxlength="20" placeholder="05XXXXXXXX"></label>
           <label class="f">Language<select class="input" name="language"><option value="ar" data-noi18n>العربية</option><option value="en" data-noi18n>English</option></select></label>`
        : `<label class="f">Send to<input class="input" name="to" type="email" required dir="ltr" maxlength="200"></label>`,
      onOk: async (fm) => {
        const r = await api('POST', `/api/sma/messaging/${kind}/test`, Object.fromEntries(new FormData(fm)));
        toast(`${tr(r.ok ? 'Sent' : 'The test did not go through')}${r.message ? `: ${r.message}` : ''}`, !r.ok);
        return true;
      } });
  }
}

// ───────────────────────── App legal pages: privacy policy, terms and the other policies customers see in the app
const smaDocTitle = (d) => (LANG === 'ar' && d.title_ar) || d.title_en || d.document_type;
async function SmaLegal(main) {
  const st = await smaReady(main, 'App Legal Pages');
  if (!st) return;
  const d = await GET('/api/sma/legal');
  const on = d.pages.filter((p) => p.is_active).length;
  main.innerHTML = head('App Legal Pages', 'The privacy policy, terms and other policies customers read in the app, in English and Arabic')
    + `<div class="card"><div class="card-h"><h2><span>Pages</span> <span class="muted" data-noi18n>(${on}/${d.pages.length})</span></h2></div><div class="tbl-wrap"><table class="t"><thead><tr><th>Page</th><th>Version</th><th>Effective date</th><th>In the app</th><th>Customers must accept</th><th>Last saved</th></tr></thead><tbody>
      ${d.pages.map((p) => `<tr class="clickable" data-href="#/sma-legal/${esc(p.id)}"><td><a href="#/sma-legal/${esc(p.id)}" data-noi18n dir="auto"><b>${esc(smaDocTitle(p))}</b></a></td>
        <td data-noi18n>${esc(p.version)}</td><td data-noi18n>${esc(p.effective_date || '—')}</td>
        <td>${p.is_active ? '<span class="badge b-RECEIVED">Shown</span>' : '<span class="badge b-DRAFT">Hidden</span>'}</td>
        <td>${p.requires_acceptance ? 'Yes' : 'No'}</td><td data-noi18n>${esc(smaTime(p.updated_at))}</td></tr>`).join('') || '<tr><td colspan="6" class="muted">No legal pages in the app yet.</td></tr>'}
    </tbody></table></div></div>`;
  for (const r of $$('tr[data-href]', main)) r.onclick = (e) => { if (!e.target.closest('a')) location.hash = r.dataset.href; };
}

async function SmaLegalPage(main, p) {
  const st = await smaReady(main, 'App Legal Pages');
  if (!st) return;
  const d = await GET(`/api/sma/legal/${encodeURIComponent(p.id)}`);
  const doc = d.page, ed = st.can_edit, dis = ed ? '' : 'disabled';
  const reload = () => SmaLegalPage(main, p);
  const area = (label, name, dir) => `<label class="f">${label}<textarea class="input" name="${name}" required maxlength="100000" rows="18" dir="${dir}" ${dis}>${esc(doc[name] || '')}</textarea></label>`;
  main.innerHTML = head(`<span data-noi18n dir="auto">${esc(smaDocTitle(doc))}</span>`, 'A legal page in the customer app. Saving changes it for every customer at once', '<a class="btn" href="#/sma-legal">All legal pages</a>')
    + (ed ? '' : smaNoEdit)
    + `<form class="card card-b" id="sma-lg-f">
      <div class="form-grid">${smaField('Title (English)', 'title_en', doc.title_en, `required maxlength="200" dir="ltr" ${dis}`)}${smaField('Title (Arabic)', 'title_ar', doc.title_ar, `required maxlength="200" dir="rtl" ${dis}`)}
        ${smaField('Version', 'version', doc.version, `required maxlength="20" dir="ltr" placeholder="2.1" ${dis}`)}${smaField('Effective date', 'effective_date', doc.effective_date, `type="date" ${dis}`)}</div>
      ${smaCheck('Shown in the app', 'is_active', doc.is_active)}
      ${smaCheck('Customers must accept this version', 'requires_acceptance', doc.requires_acceptance)}
      <div class="form-grid" style="grid-template-columns:repeat(auto-fit,minmax(320px,1fr))">${area('Text (English)', 'content_en', 'ltr')}${area('Text (Arabic)', 'content_ar', 'rtl')}</div>
      <p class="muted">The app keeps no earlier text. The ERP keeps the text as it was before each save, listed below, so it can be put back.</p>
      ${ed ? '<div class="row"><button class="btn primary" type="submit">Save in the app</button></div>' : ''}</form>
    <div class="card"><div class="card-h"><h2>Earlier versions</h2></div><div class="tbl-wrap"><table class="t"><thead><tr><th>Replaced on</th><th>By</th><th>Version</th><th>Effective date</th><th></th></tr></thead><tbody>
      ${d.history.map((h, i) => `<tr><td data-noi18n>${esc(smaTime(h.at))}</td><td data-noi18n>${esc(h.by || '—')}</td><td data-noi18n>${esc(h.before.version || '—')}</td><td data-noi18n>${esc(h.before.effective_date || '—')}</td>
        <td>${ed ? `<button class="btn sm" type="button" data-back="${i}">Put this text back in the form</button>` : ''}</td></tr>`).join('') || '<tr><td colspan="5" class="muted">No earlier versions saved from the ERP yet.</td></tr>'}
    </tbody></table></div></div>`;
  const f = $('#sma-lg-f', main);
  if (!ed) { for (const c of $$('input', f)) c.disabled = true; return; }
  for (const b of $$('[data-back]', main)) {
    b.onclick = () => {
      const old = d.history[Number(b.dataset.back)].before;
      for (const k of ['title_en', 'title_ar', 'content_en', 'content_ar', 'version', 'effective_date']) f.elements[k].value = old[k] ?? '';
      for (const k of ['is_active', 'requires_acceptance']) f.elements[k].checked = !!old[k];
      f.scrollIntoView({ behavior: 'smooth' });
      toast(tr('The earlier text is in the form. Check it, then save'));
    };
  }
  f.onsubmit = (e) => {
    e.preventDefault();
    busy($('[type=submit]', f), async () => {
      const v = smaValues(f);
      v.updated_at = doc.updated_at;
      if (doc.is_active && !v.is_active) {
        if (!await modal({ title: tr('Hide this page from the app?'), body: `<p>${esc(tr('It leaves the app for every customer at once. The text is kept, and showing it again brings it back.'))}</p>`, ok: 'Hide it', okClass: 'danger' })) return;
        v.confirm_off = true;
      }
      if (!await modal({ title: tr('Save this page in the app?'), body: `<p>${esc(tr(v.is_active ? 'The new text shows to every customer at once, in both languages.' : 'This page is hidden in the app, so customers see the new text only once it is shown.'))}</p>`, ok: 'Save' })) return;
      v.confirm = true;
      const r = await api('PUT', `/api/sma/legal/${encodeURIComponent(doc.id)}`, v);
      toast(tr(r.unchanged ? 'Nothing changed' : 'Saved in the app'));
      reload();
    });
  };
}
