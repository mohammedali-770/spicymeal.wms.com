'use strict';
/* SpicyMeal ERP — Tills & Licences: a daily look at the ERP's own tills (Branch POS), at the e-invoices they send to ZATCA,
   and at the licences and subscriptions the administrator lists with the day each one ends. For the CFO and the
   administrator; only the administrator changes the licence list.
   Four tabs: what to look at, the tills, the e-invoices, the licences. The server words each line to look at in both
   languages (it names branches and days), so those lines are shown as they come. */

const TW_TABS = [['look', 'To look at'], ['tills', 'Tills'], ['einvoices', 'E-invoices'], ['licences', 'Licences']];
const TW_STATE = { in_use: ['In use', 'b-DONE'], quiet: ['Quiet', 'b-REJECTED'], idle: ['Not in use', ''], not_linked: ['No iPad linked', ''], training: ['Training', ''] };
const TW_EINV = { REJECTED: ['Rejected', 'b-REJECTED'], FAILED: ['Failed', 'b-REJECTED'], LATE: ['Waiting over 24 hours', 'b-REJECTED'] };
const TW_KIND = { INVOICE: 'Invoice', CREDIT: 'Credit note' };
const twBranch = (r) => (r.branch_name ? `<span data-noi18n dir="auto">${esc(r.branch_name)}</span>` : '<span class="muted">—</span>');
const twN = (v) => `<span data-noi18n>${Number(v || 0).toLocaleString('en-US')}</span>`;
const twBad = (v) => (Number(v) ? `<b class="neg" data-noi18n>${Number(v).toLocaleString('en-US')}</b>` : '<span class="muted">—</span>');
const twWhen = (v, never) => (v ? `<span data-noi18n>${fmtTime(v)}</span>` : `<span class="muted">${never}</span>`);

function twLicenceForm(x = {}) {
  return `<label class="f">Licence or subscription<input class="input" name="name" dir="auto" value="${esc(x.name || '')}" maxlength="120" required></label>
    <label class="f">Last day it works<input class="input" type="date" name="ends_on" value="${esc(x.ends_on || '')}" required></label>
    <label class="f">Notes (what stops when it ends)<textarea class="input" name="notes" dir="auto" rows="2" maxlength="500">${esc(x.notes || '')}</textarea></label>`;
}
const twLicenceBody = (f) => ({ name: f.elements.name.value, ends_on: f.elements.ends_on.value, notes: f.elements.notes.value });
function twDaysLeft(l) {
  if (l.days_left < 0) return '<span class="badge b-REJECTED">Ended</span>';
  if (l.days_left === 0) return '<span class="badge b-REJECTED">Ends today</span>';
  const n = `<span data-noi18n>${l.days_left}</span>`;
  return l.days_left <= 7 ? `<span class="badge b-REJECTED">${n}</span>` : l.days_left <= 30 ? `<span class="badge">${n}</span>` : n;
}

async function TillWatch(main, _p, q) {
  const o = await GET('/api/till-watch');
  const tab = TW_TABS.some(([k]) => k === q.tab) ? q.tab : 'look';
  const again = () => TillWatch(main, _p, q);
  const c = o.counts;
  const tabs = `<div class="seg no-print">${TW_TABS.map(([k, l]) => `<a class="${tab === k ? 'on' : ''}" href="#/till-watch?${qs({ tab: k })}">${l}</a>`).join('')}</div>`;
  const tiles = `<div class="tiles">
      <div class="card tile ${c.urgent ? 'hot' : ''}"><div class="v" data-noi18n>${c.issues}</div><div class="l">To look at</div></div>
      <div class="card tile"><div class="v" data-noi18n>${c.tills_in_use}</div><div class="l">Tills in use</div></div>
      <div class="card tile ${c.einvoices_bad ? 'hot' : ''}"><div class="v" data-noi18n>${c.einvoices_bad}</div><div class="l">E-invoices not accepted or late</div></div>
      <div class="card tile ${c.licences_soon ? 'hot' : ''}"><div class="v" data-noi18n>${c.licences_soon}</div><div class="l">Licences ending within 30 days</div></div></div>`;

  let body = '';
  if (tab === 'look') {
    body = `<div class="card"><div class="card-h"><h2>To look at</h2></div>${o.issues.length ? `<div class="tbl-wrap"><table class="t"><thead><tr><th>Severity</th><th>What</th><th>Branch</th><th>Since</th></tr></thead><tbody>
      ${o.issues.map((i) => `<tr><td>${i.severity === 'HIGH' ? '<span class="badge b-REJECTED">Urgent</span>' : '<span class="badge">Warning</span>'}</td>
        <td><span data-noi18n dir="auto">${esc(LANG === 'ar' ? i.title_ar || i.title_en : i.title_en)}</span></td><td>${twBranch(i)}</td><td class="nowrap" data-noi18n>${fmtTime(i.first_seen)}</td></tr>`).join('')}</tbody></table></div>`
      : '<div class="empty">Nothing to look at right now.</div>'}
      <div class="card-b muted">A line goes away by itself once it is no longer true. The administrator and the CFO get a notification for each new one.</div></div>`;
  } else if (tab === 'tills') {
    const rows = o.tills.map((t) => `<tr class="${t.state === 'quiet' ? 'warnrow' : ''}"><td>${twBranch(t)}</td>
      <td><b data-noi18n>${esc(t.letter || '')}</b></td><td><span data-noi18n dir="auto">${esc(t.name || '')}</span></td>
      <td class="nowrap">${twWhen(t.last_seen_at, 'Never')}</td><td class="nowrap">${twWhen(t.last_sale_at, 'No sale yet')}</td>
      <td>${t.einvoice_ready ? '<span class="badge b-DONE">Ready</span>' : '<span class="muted">Not set up</span>'}</td>
      <td>${TW_STATE[t.state] ? `<span class="badge ${TW_STATE[t.state][1]}">${TW_STATE[t.state][0]}</span>` : '<span class="muted">—</span>'}</td></tr>`).join('');
    body = `<div class="card"><div class="card-h"><h2>Tills by branch</h2></div>${rows ? `<div class="tbl-wrap"><table class="t"><thead><tr><th>Branch</th><th>Till</th><th>Name</th><th>Last reached the ERP</th><th>Last sale</th><th>E-invoices</th><th>State</th></tr></thead>
      <tbody>${rows}</tbody></table></div>` : '<div class="empty">No tills yet. The administrator adds them in Branch POS.</div>'}
      <div class="card-b muted">A till is “Quiet” when it sold in the last 30 days and has not reached the ERP for 3 days or more. Tills are added, linked and switched off in Branch POS.</div></div>`;
  } else if (tab === 'einvoices') {
    const e = o.einvoices;
    body = `<div class="card"><div class="card-h"><h2>E-invoices sent to ZATCA by the tills</h2></div>${e.rows.length ? `<div class="card-b muted"><span>Days counted</span>: <span data-noi18n>${fmtDate(e.from)} – ${fmtDate(e.to)}</span></div>
      <div class="tbl-wrap"><table class="t"><thead><tr><th>Branch</th><th class="num">Reported to ZATCA</th><th class="num">With warnings</th><th class="num">Waiting</th><th class="num">Waiting over 24 hours</th><th class="num">Rejected</th><th class="num">Failed</th><th class="num">Total</th></tr></thead><tbody>
      ${e.rows.map((r) => `<tr class="${r.rejected + r.failed + r.late ? 'warnrow' : ''}"><td>${twBranch(r)}</td><td class="num">${twN(r.reported)}</td><td class="num">${twN(r.warned)}</td><td class="num">${twN(r.waiting)}</td>
        <td class="num">${twBad(r.late)}</td><td class="num">${twBad(r.rejected)}</td><td class="num">${twBad(r.failed)}</td><td class="num"><b>${twN(r.total)}</b></td></tr>`).join('')}</tbody></table></div>`
      : '<div class="empty">No e-invoices from the tills yet.</div>'}
      <div class="card-b muted">ZATCA expects each invoice within 24 hours of the sale. “Rejected”, “Failed” and “Waiting over 24 hours” count every such invoice, however old, until it is sent again and accepted.</div></div>
      ${e.stuck.length ? `<div class="card"><div class="card-h"><h2>E-invoices that need somebody</h2></div><div class="tbl-wrap"><table class="t"><thead><tr><th>Branch</th><th>Invoice</th><th>Kind</th><th>Status</th><th class="num">Tries</th><th>Received</th><th>What ZATCA said</th></tr></thead><tbody>
      ${e.stuck.map((f) => `<tr><td>${twBranch(f)}</td><td data-noi18n>${esc(f.number || '—')}</td><td>${TW_KIND[f.kind] || '<span class="muted">—</span>'}</td>
        <td>${TW_EINV[f.status] ? `<span class="badge ${TW_EINV[f.status][1]}">${TW_EINV[f.status][0]}</span>` : '<span class="muted">—</span>'}</td>
        <td class="num" data-noi18n>${f.tries == null ? '—' : f.tries}</td><td class="nowrap" data-noi18n>${fmtTime(f.received_at)}</td>
        <td>${f.why ? `<span data-noi18n dir="auto">${esc(f.why)}</span>` : '<span class="muted">—</span>'}</td></tr>`).join('')}</tbody></table></div>
      <div class="card-b muted">To send one again, open Branch POS, then the ZATCA tab, and press “Send again” on the invoice.</div></div>` : ''}`;
  } else {
    body = `<div class="note">List each licence and subscription the company depends on with its last day, and the ERP warns 30 days before and again 7 days before.</div>
      ${o.can.edit ? '<div class="row no-print"><div class="grow"></div><button class="btn primary" id="tw-add">Add a licence</button></div>' : ''}
      <div class="card">${o.licences.length ? `<div class="tbl-wrap"><table class="t"><thead><tr><th>Licence or subscription</th><th>Last day it works</th><th class="num">Days left</th><th>Notes</th>${o.can.edit ? '<th></th>' : ''}</tr></thead><tbody>
      ${o.licences.map((l) => `<tr class="${l.days_left <= 30 ? 'warnrow' : ''}"><td><span data-noi18n dir="auto">${esc(l.name)}</span></td><td class="nowrap" data-noi18n>${fmtDate(l.ends_on)}</td><td class="num">${twDaysLeft(l)}</td>
        <td><span data-noi18n dir="auto">${esc(l.notes || '')}</span></td>${o.can.edit ? `<td class="no-print nowrap"><button class="btn sm" data-edit="${l.id}">Edit</button> <button class="btn sm" data-remove="${l.id}">Remove</button></td>` : ''}</tr>`).join('')}</tbody></table></div>`
      : `<div class="empty">No licences listed yet.${o.can.edit ? '' : ' The administrator adds them.'}</div>`}</div>`;
  }

  main.innerHTML = head('Tills & Licences', 'A daily look at the tills, their e-invoices and the licences, so that what needs attention is seen before it stops a branch') + tabs + `<div class="stack">${tiles}${body}</div>`;

  const edit = async (x) => {
    const ok = await dialog({ title: x ? 'Edit licence' : 'Add a licence', body: twLicenceForm(x || {}),
      onOk: (f) => api(x ? 'PUT' : 'POST', x ? `/api/till-watch/licences/${x.id}` : '/api/till-watch/licences', twLicenceBody(f)) });
    if (!ok) return;
    toast('Saved'); await again();
  };
  const add = $('#tw-add', main);
  if (add) add.addEventListener('click', () => busy(add, () => edit(null)));
  main.querySelectorAll('[data-edit]').forEach((b) => b.addEventListener('click', () => busy(b, () => edit(o.licences.find((l) => String(l.id) === b.dataset.edit)))));
  main.querySelectorAll('[data-remove]').forEach((b) => b.addEventListener('click', async () => {
    const l = o.licences.find((x) => String(x.id) === b.dataset.remove);
    if (!await modal({ title: 'Take this licence off the list?', body: `<p><b data-noi18n dir="auto">${esc(l.name)}</b></p><p>The ERP stops counting its days down. You can add it again later.</p>`, ok: 'Remove', okClass: 'danger' })) return;
    busy(b, async () => { await api('DELETE', `/api/till-watch/licences/${l.id}`); toast('Removed'); await again(); });
  }));
}
