'use strict';
/* SpicyMeal ERP — Tills & Licences: a daily look at the ERP's own tills (Branch POS), at the e-invoices they send to ZATCA,
   and at the licences and subscriptions the administrator lists with the day each one ends. For the CFO and the
   administrator; only the administrator changes the licence list.
   Four tabs: what to look at, the tills, the e-invoices, the licences. The server words each line to look at in both
   languages (it names branches and days), so those lines are shown as they come. */

const TW_TABS = [['look', 'To look at'], ['tills', 'Tills'], ['einvoices', 'E-invoices'], ['licences', 'Licences']];
const TW_STATE = { in_use: ['In use', 'b-DONE'], quiet: ['Quiet', 'b-REJECTED'], idle: ['Not in use', ''], not_linked: ['No iPad linked', ''], training: ['Training', ''] };
const TW_EINV = { REJECTED: 'Refused', FAILED: 'Not sent', LATE: 'Waiting over 24 hours' };   // Branch POS's words for the same invoices
const TW_KIND = { INVOICE: 'Invoice', CREDIT: 'Credit note' };
const twBranch = (r) => (r.branch_name ? `<span data-noi18n>${esc(r.branch_name)}</span>` : '<span class="muted">—</span>');
const twCount = (v) => Number(v || 0).toLocaleString('en-US');
const twN = (v) => `<span data-noi18n>${twCount(v)}</span>`;
const twBad = (v) => (Number(v) ? `<b class="neg" data-noi18n>${twCount(v)}</b>` : twN(0));
const twWhen = (v) => (v ? `<span data-noi18n>${fmtTime(v)}</span>` : '<span class="muted">—</span>');
const twTill = (letter, name) => `<b data-noi18n>${esc(letter || '')}</b>${name ? ` · <span data-noi18n>${esc(name)}</span>` : ''}`;
// a licence's state in the words the other licence lists use (Maintenance, Government Relations)
const twLicState = (l) => (l.days_left < 0 ? 'EXPIRED' : l.days_left <= 30 ? 'EXPIRING' : 'VALID');

async function TillWatch(main, _p, q) {
  const o = await GET('/api/till-watch');
  const tab = TW_TABS.some(([k]) => k === q.tab) ? q.tab : 'look';
  const c = o.counts;
  const tabs = `<div class="seg no-print">${TW_TABS.map(([k, l]) => `<a class="${tab === k ? 'on' : ''}" href="#/till-watch?${qs({ tab: k })}">${l}</a>`).join('')}</div>`;
  const tile = (v, label, hot) => `<div class="card tile ${hot ? 'hot' : ''}"><div class="v" data-noi18n>${twCount(v)}</div><div class="l">${label}</div></div>`;
  const tiles = `<div class="tiles">${tile(c.issues, 'To look at', c.urgent)}${tile(c.tills_in_use, 'Tills in use')}${tile(c.einvoices_bad, 'E-invoices that need somebody', c.einvoices_bad)}${tile(c.licences_soon, 'Licences expired or expiring in 30 days', c.licences_soon)}</div>`;

  let body = '';
  if (tab === 'look') {
    body = `<div class="card"><div class="card-h"><h2>Open now</h2></div>${o.issues.length ? `<div class="tbl-wrap"><table class="t"><thead><tr><th>Severity</th><th>What</th><th>Branch</th><th>Since</th></tr></thead><tbody>
      ${o.issues.map((i) => `<tr><td>${i.severity === 'HIGH' ? '<span class="badge b-REJECTED">Urgent</span>' : '<span class="badge">Warning</span>'}</td>
        <td><span data-noi18n dir="auto">${esc(LANG === 'ar' ? i.title_ar || i.title_en : i.title_en)}</span></td><td>${twBranch(i)}</td><td class="nowrap" data-noi18n>${fmtTime(i.first_seen)}</td></tr>`).join('')}</tbody></table></div>`
      : '<div class="empty">Nothing to look at right now.</div>'}
      <div class="card-b muted">A line goes away by itself once it is no longer true. The administrator and the CFO get a notification for each new one.</div></div>`;
  } else if (tab === 'tills') {
    const rows = o.tills.map((t) => `<tr class="${t.state === 'quiet' ? 'warnrow' : ''}"><td>${twBranch(t)}</td><td>${twTill(t.letter, t.name)}</td>
      <td class="nowrap">${twWhen(t.last_seen_at)}</td><td class="nowrap">${twWhen(t.last_sale_at)}</td>
      <td>${t.training ? '<span class="muted">No tax invoices</span>' : zBadge(t.zatca_status)}</td>
      <td><span class="badge ${TW_STATE[t.state]?.[1] || ''}">${TW_STATE[t.state]?.[0] || esc(t.state)}</span></td></tr>`).join('');
    body = `<div class="card"><div class="card-h"><h2>Tills by branch</h2></div>${rows ? `<div class="tbl-wrap"><table class="t"><thead><tr><th>Branch</th><th>Till</th><th>Last seen</th><th>Last sale</th><th>ZATCA</th><th>State</th></tr></thead>
      <tbody>${rows}</tbody></table></div>` : '<div class="empty">No tills yet. The administrator adds them in Branch POS.</div>'}
      <div class="card-b muted">A till is “Quiet” when it sold in the last 30 days and has not reached the ERP for 3 days or more. Tills are added, linked and switched off in Branch POS.</div></div>`;
  } else if (tab === 'einvoices') {
    const e = o.einvoices;
    const sum = (k) => e.rows.reduce((n, r) => n + Number(r[k] || 0), 0);
    body = `<div class="card"><div class="card-h"><h2>E-invoices sent to ZATCA by the tills</h2><span class="muted"><span>Days counted</span> <span data-noi18n>${fmtDate(e.from)} – ${fmtDate(e.to)}</span></span></div>${e.rows.length ? `<div class="tbl-wrap"><table class="t"><thead><tr><th>Branch</th><th class="num">Reported to ZATCA</th><th class="num">Reported with warnings</th><th class="num">Waiting</th><th class="num">Waiting over 24 hours</th><th class="num">Refused</th><th class="num">Not sent</th><th class="num">Total</th></tr></thead><tbody>
      ${e.rows.map((r) => `<tr class="${r.rejected + r.failed + r.late ? 'warnrow' : ''}"><td>${twBranch(r)}</td><td class="num">${twN(r.reported)}</td><td class="num">${twN(r.warned)}</td><td class="num">${twN(r.waiting)}</td>
        <td class="num">${twBad(r.late)}</td><td class="num">${twBad(r.rejected)}</td><td class="num">${twBad(r.failed)}</td><td class="num"><b>${twN(r.total)}</b></td></tr>`).join('')}
      <tr class="total"><td><b>Total</b></td><td class="num">${twN(sum('reported'))}</td><td class="num">${twN(sum('warned'))}</td><td class="num">${twN(sum('waiting'))}</td>
        <td class="num">${twBad(sum('late'))}</td><td class="num">${twBad(sum('rejected'))}</td><td class="num">${twBad(sum('failed'))}</td><td class="num"><b>${twN(sum('total'))}</b></td></tr></tbody></table></div>`
      : '<div class="empty">No e-invoices from the tills yet.</div>'}
      <div class="card-b muted">ZATCA expects each invoice within 24 hours of the sale. “Refused”, “Not sent” and “Waiting over 24 hours” count every such invoice, however old, until ZATCA accepts it or the one issued in its place.</div></div>
      ${e.stuck.length ? `<div class="card"><div class="card-h"><h2>E-invoices that need somebody</h2></div><div class="tbl-wrap"><table class="t"><thead><tr><th>Number</th><th>Kind</th><th>Branch and till</th><th>Received</th><th>Status</th><th class="num">Tries</th><th>ZATCA’s answer</th></tr></thead><tbody>
      ${e.stuck.map((f) => `<tr><td data-noi18n><b>${esc(f.number || '')}</b></td><td>${TW_KIND[f.kind] || '<span class="muted">—</span>'}</td><td data-noi18n>${esc(f.branch_name)} · ${esc(f.till || '')}</td>
        <td class="nowrap" data-noi18n>${fmtTime(f.received_at)}</td><td><span class="badge b-REJECTED">${TW_EINV[f.status] || esc(f.status)}</span></td>
        <td class="num">${f.tries == null ? '<span class="muted">—</span>' : twN(f.tries)}</td><td data-noi18n class="muted">${esc(f.why || '')}</td></tr>`).join('')}</tbody></table></div>
      <div class="card-b muted">Open Branch POS, then the ZATCA tab: press “Issue again” on a “Refused” invoice, or “Send again” on one “Not sent”. A waiting invoice is sent by the ERP itself once its till is linked to ZATCA.</div></div>` : ''}`;
  } else {
    body = `<div class="card"><div class="card-h"><h2>Licences and subscriptions</h2></div>${o.licences.length ? `<div class="tbl-wrap"><table class="t"><thead><tr><th>Licence or subscription</th><th>Status</th><th>Expires</th><th>Notes</th>${o.can.edit ? '<th></th>' : ''}</tr></thead><tbody>
      ${o.licences.map((l) => `<tr><td><b data-noi18n dir="auto">${esc(l.name)}</b></td><td>${docBadge(twLicState(l))}</td>
        <td class="${l.days_left < 0 ? 'neg' : ''}"><b>${fmtDate(l.ends_on)}</b><div class="muted">${grLeft(l.days_left)}</div></td>
        <td><span data-noi18n dir="auto">${esc(l.notes || '')}</span></td>${o.can.edit ? `<td class="no-print"><div class="row"><button class="btn sm" data-edit="${l.id}">Edit</button><button class="btn sm ghost" data-remove="${l.id}">Remove</button></div></td>` : ''}</tr>`).join('')}</tbody></table></div>`
      : '<div class="empty">No licences listed yet.</div>'}
      <div class="card-b muted"><span>The ERP warns 30 days before a licence or subscription expires and again 7 days before.</span> <span>${o.can.edit ? 'List each one the company depends on, with the day it expires.' : 'The administrator keeps this list.'}</span></div></div>`;
  }

  main.innerHTML = head('Tills & Licences', 'A daily look at the tills, their e-invoices and the licences, so that what needs attention is seen before it stops a branch',
    tab === 'licences' && o.can.edit ? '<button class="btn primary" id="tw-add">Add a licence</button>' : '') + tabs + `<div class="stack">${tiles}${body}</div>`;

  const edit = async (x) => {
    const v = await formModal({ title: x ? 'Edit licence' : 'Add a licence', fields: [
      { name: 'name', label: 'Licence or subscription', value: x?.name, required: true, attrs: 'maxlength="120" dir="auto"' },
      { name: 'ends_on', label: 'Expires on', type: 'date', value: x?.ends_on, required: true },
      { name: 'notes', label: 'Notes', type: 'textarea', value: x?.notes, full: true }],
      save: (b) => api(x ? 'PUT' : 'POST', x ? `/api/till-watch/licences/${x.id}` : '/api/till-watch/licences', b) });
    if (!v) return;
    toast('Saved'); router();
  };
  const add = $('#tw-add', main);
  if (add) add.addEventListener('click', () => busy(add, () => edit(null)));
  main.querySelectorAll('[data-edit]').forEach((b) => b.addEventListener('click', () => busy(b, () => edit(o.licences.find((l) => String(l.id) === b.dataset.edit)))));
  main.querySelectorAll('[data-remove]').forEach((b) => b.addEventListener('click', async () => {
    const l = o.licences.find((x) => String(x.id) === b.dataset.remove);
    if (!await modal({ title: 'Remove this licence?', body: `<p><b data-noi18n dir="auto">${esc(l.name)}</b></p><p>The ERP stops counting its days down. You can add it again later.</p>`, ok: 'Remove', okClass: 'danger' })) return;
    busy(b, async () => { await api('DELETE', `/api/till-watch/licences/${l.id}`); toast('Removed'); router(); });
  }));
}
