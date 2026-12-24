'use strict';
/* SpicyMeal ERP — Tills & Licences (LazyWait): a daily look at the tills and e-invoices as LazyWait reports them, and at the
   licences the administrator lists by hand (LazyWait does not give the day a licence ends). For the CFO and the administrator;
   only the administrator changes the licence list and the e-invoice setting.
   Four tabs: what to look at, the tills, the e-invoices, the licences. The server words each line to look at in both
   languages (it names branches and days), so those lines are shown as they come. */

const LWW_TABS = [['look', 'To look at'], ['tills', 'Tills'], ['einvoices', 'E-invoices'], ['licences', 'Licences']];
const LWW_STATE = { in_use: ['In use', 'b-DONE'], quiet: ['Quiet', 'b-REJECTED'], spare: ['Spare', ''] };
const LWW_KIND = { POS: 'Till', KDS: 'Kitchen screen' };
// LazyWait's own words for an e-invoice, shown with the ERP's wording; a word not known here is shown as it comes
const LWW_EINV = { simplified: 'Simplified', standard: 'Standard', rejected: 'Rejected', failed: 'Failed' };
const lwwWord = (v) => (v == null || v === '' ? '<span class="muted">—</span>' : LWW_EINV[String(v).toLowerCase()] || `<span data-noi18n>${esc(v)}</span>`);
const lwwBranch = (r) => (r.name_en || r.lw_branch ? `<span data-noi18n>${esc((LANG === 'ar' && r.name_ar) || r.name_en || r.lw_branch)}</span>` : '<span class="muted">—</span>');
const lwwN = (v) => `<span data-noi18n>${Number(v || 0).toLocaleString('en-US')}</span>`;
const lwwBad = (v) => (Number(v) ? `<b class="neg" data-noi18n>${Number(v).toLocaleString('en-US')}</b>` : '<span class="muted">—</span>');

function lwwLicenceForm(x = {}) {
  return `<label class="f">Licence<input class="input" name="name" dir="auto" value="${esc(x.name || '')}" maxlength="120" required></label>
    <label class="f">Last day it works<input class="input" type="date" name="ends_on" value="${esc(x.ends_on || '')}" required></label>
    <label class="f">Notes (what stops when it ends)<textarea class="input" name="notes" dir="auto" rows="2" maxlength="500">${esc(x.notes || '')}</textarea></label>`;
}
const lwwLicenceBody = (f) => ({ name: f.elements.name.value, ends_on: f.elements.ends_on.value, notes: f.elements.notes.value });
function lwwDaysLeft(l) {
  if (l.days_left < 0) return '<span class="badge b-REJECTED">Ended</span>';
  if (l.days_left === 0) return '<span class="badge b-REJECTED">Ends today</span>';
  const n = `<span data-noi18n>${l.days_left}</span>`;
  return l.days_left <= 7 ? `<span class="badge b-REJECTED">${n}</span>` : l.days_left <= 30 ? `<span class="badge">${n}</span>` : n;
}

async function LwWatch(main, _p, q) {
  const o = await GET('/api/lw-watch');
  const tab = LWW_TABS.some(([k]) => k === q.tab) ? q.tab : 'look';
  const again = () => LwWatch(main, _p, q);
  const c = o.counts;
  const tabs = `<div class="seg no-print">${LWW_TABS.map(([k, l]) => `<a class="${tab === k ? 'on' : ''}" href="#/lw-watch?${qs({ tab: k })}">${l}</a>`).join('')}</div>`;
  const state = !o.connected ? '<div class="note warn">LazyWait is not connected yet, so the tills and e-invoices are not read. The administrator connects it in Settings. The licences are counted down all the same.</div>'
    : !o.read_at ? '<div class="note">LazyWait is connected. The first reading comes by itself after 06:00, or press “Read now”.</div>'
      : `<div class="note"><span>Last read from LazyWait</span>: <span data-noi18n>${fmtTime(o.read_at)}</span></div>`;
  const failed = o.error ? `<div class="note warn"><span>The last reading of LazyWait did not work</span> (<span data-noi18n>${fmtTime(o.error.at)}</span>). <span>It is tried again every half hour.</span></div>` : '';
  const tiles = `<div class="tiles">
      <div class="card tile ${c.urgent ? 'hot' : ''}"><div class="v" data-noi18n>${c.issues}</div><div class="l">To look at</div></div>
      <div class="card tile"><div class="v" data-noi18n>${c.tills_in_use}</div><div class="l">Tills in use</div></div>
      <div class="card tile ${c.einvoices_bad ? 'hot' : ''}"><div class="v" data-noi18n>${c.einvoices_bad}</div><div class="l">E-invoices rejected or failed</div></div>
      <div class="card tile ${c.licences_soon ? 'hot' : ''}"><div class="v" data-noi18n>${c.licences_soon}</div><div class="l">Licences ending within 30 days</div></div></div>`;

  let body = '';
  if (tab === 'look') {
    body = `<div class="card"><div class="card-h"><h2>To look at</h2></div>${o.issues.length ? `<div class="tbl-wrap"><table class="t"><thead><tr><th>Severity</th><th>What</th><th>Branch</th><th>Since</th></tr></thead><tbody>
      ${o.issues.map((i) => `<tr><td>${i.severity === 'HIGH' ? '<span class="badge b-REJECTED">Urgent</span>' : '<span class="badge">Warning</span>'}</td>
        <td><span data-noi18n dir="auto">${esc(LANG === 'ar' ? i.title_ar || i.title_en : i.title_en)}</span></td><td>${lwwBranch(i)}</td><td class="nowrap" data-noi18n>${fmtTime(i.first_seen)}</td></tr>`).join('')}</tbody></table></div>`
      : '<div class="empty">Nothing to look at right now.</div>'}
      <div class="card-b muted">A line goes away by itself once it is no longer true. The administrator and the CFO get a notification for each new one.</div></div>`;
  } else if (tab === 'tills') {
    const rows = o.branches.flatMap((b) => b.tills.map((t) => `<tr class="${t.state === 'quiet' ? 'warnrow' : ''}"><td>${lwwBranch(b)}</td>
      <td><b data-noi18n>${esc(t.letter || '')}</b>${t.is_main ? ' <span class="badge">Main</span>' : ''}</td><td data-noi18n>${esc(t.name || '')}</td>
      <td>${LWW_KIND[t.kind] || '<span class="muted">Other device</span>'}</td><td class="nowrap">${t.last_login ? `<span data-noi18n>${fmtTime(t.last_login)}</span>` : '<span class="muted">Never</span>'}</td>
      <td><span data-noi18n>${esc(t.app_version || '—')}</span>${t.old_app ? ' <span class="badge">Old version</span>' : ''}</td>
      <td>${LWW_STATE[t.state] ? `<span class="badge ${LWW_STATE[t.state][1]}">${LWW_STATE[t.state][0]}</span>` : '<span class="muted">—</span>'}</td></tr>`)).join('');
    body = `<div class="card"><div class="card-h"><h2>Tills by branch</h2></div>${rows ? `<div class="tbl-wrap"><table class="t"><thead><tr><th>Branch</th><th>Till</th><th>Device</th><th>Kind</th><th>Last sign-in</th><th>App version</th><th>State</th></tr></thead>
      <tbody>${rows}</tbody></table></div>` : '<div class="empty">No tills read from LazyWait yet.</div>'}
      <div class="card-b muted">A till is “Quiet” when nobody has signed in to it for 3 days or more, and “Spare” after 30 days. “Old version” means the LazyWait app on it is two months or more behind the newest till.</div></div>`;
  } else if (tab === 'einvoices') {
    const e = o.einvoices;
    body = `${e.elsewhere ? '<div class="note">E-invoices are reported to ZATCA by another system, so LazyWait sending none is not flagged. Rejected and failed ones still are.</div>' : ''}
      <div class="card"><div class="card-h"><h2>E-invoices sent to ZATCA by LazyWait</h2></div>${e.rows.length ? `<div class="card-b muted"><span>Days counted</span>: <span data-noi18n>${fmtDate(e.from)} – ${fmtDate(e.to)}</span></div>
      <div class="tbl-wrap"><table class="t"><thead><tr><th>Branch</th><th class="num">Signed</th><th class="num">Reported to ZATCA</th><th class="num">Cleared</th><th class="num">With warnings</th><th class="num">Rejected</th><th class="num">Failed</th><th class="num">Total</th></tr></thead><tbody>
      ${e.rows.map((r) => `<tr class="${Number(r.rejected) + Number(r.failed) ? 'warnrow' : ''}"><td>${lwwBranch(r)}</td><td class="num">${lwwN(r.signed)}</td><td class="num">${lwwN(r.reported)}</td><td class="num">${lwwN(r.cleared)}</td>
        <td class="num">${lwwN(r.warned)}</td><td class="num">${lwwBad(r.rejected)}</td><td class="num">${lwwBad(r.failed)}</td><td class="num"><b>${lwwN(r.total)}</b></td></tr>`).join('')}</tbody></table></div>`
      : '<div class="empty">No e-invoice figures read from LazyWait yet.</div>'}</div>
      ${e.failures.length ? `<div class="card"><div class="card-h"><h2>Rejected and failed e-invoices</h2></div><div class="tbl-wrap"><table class="t"><thead><tr><th>Branch</th><th>Invoice</th><th>Kind</th><th>Status</th><th class="num">Tries</th><th>Day</th></tr></thead><tbody>
      ${e.failures.map((f) => `<tr><td>${lwwBranch(f)}</td><td data-noi18n>${esc(f.invoice_no || '—')}</td><td>${lwwWord(f.kind)}</td><td>${lwwWord(f.status)}</td>
        <td class="num" data-noi18n>${f.retries == null ? '—' : f.retries}</td><td class="nowrap" data-noi18n>${fmtDate(f.day)}</td></tr>`).join('')}</tbody></table></div>
      <div class="card-b muted">Open each invoice in LazyWait to see why ZATCA did not take it. LazyWait does not pass the reason on.</div></div>` : ''}
      ${o.can.edit ? `<form class="card no-print" id="lww-set"><div class="card-h"><h2>Who reports the e-invoices</h2></div><div class="card-b stack"><label class="chk"><input type="checkbox" name="elsewhere" ${e.elsewhere ? 'checked' : ''}> <span>Another system reports our e-invoices to ZATCA, not LazyWait</span></label>
        <div class="muted">While this is ticked, LazyWait sending no e-invoices is not listed as something to look at.</div><div class="row"><div class="grow"></div><button class="btn primary">Save</button></div></div></form>` : ''}`;
  } else {
    body = `<div class="note">LazyWait does not tell the ERP when a licence ends. List each licence here with its last day as LazyWait shows it, and the ERP warns 30 days before and again 7 days before.</div>
      ${o.can.edit ? '<div class="row no-print"><div class="grow"></div><button class="btn primary" id="lww-add">Add a licence</button></div>' : ''}
      <div class="card">${o.licences.length ? `<div class="tbl-wrap"><table class="t"><thead><tr><th>Licence</th><th>Last day it works</th><th class="num">Days left</th><th>Notes</th>${o.can.edit ? '<th></th>' : ''}</tr></thead><tbody>
      ${o.licences.map((l) => `<tr class="${l.days_left <= 30 ? 'warnrow' : ''}"><td><span data-noi18n dir="auto">${esc(l.name)}</span></td><td class="nowrap" data-noi18n>${fmtDate(l.ends_on)}</td><td class="num">${lwwDaysLeft(l)}</td>
        <td><span data-noi18n dir="auto">${esc(l.notes || '')}</span></td>${o.can.edit ? `<td class="no-print nowrap"><button class="btn sm" data-edit="${l.id}">Edit</button> <button class="btn sm" data-remove="${l.id}">Remove</button></td>` : ''}</tr>`).join('')}</tbody></table></div>`
      : `<div class="empty">No licences listed yet.${o.can.edit ? '' : ' The administrator adds them.'}</div>`}</div>`;
  }

  main.innerHTML = head('Tills & Licences (LazyWait)', 'A daily look at the LazyWait tills, e-invoices and licences, so that what needs attention is seen before it stops a branch',
    o.can.read ? '<button class="btn" id="lww-read">Read now</button>' : '') + tabs + `<div class="stack">${state}${failed}${tiles}${body}</div>`;

  const read = $('#lww-read', main);
  if (read) read.addEventListener('click', () => busy(read, async () => { await api('POST', '/api/lw-watch/read'); toast('Read from LazyWait'); await again(); }));
  const set = $('#lww-set', main);
  if (set) set.onsubmit = (e) => { e.preventDefault(); busy($('button', set), async () => { await api('PUT', '/api/lw-watch/settings', { einvoice_elsewhere: set.elements.elsewhere.checked }); toast('Saved'); await again(); }); };
  const edit = async (x) => {
    const ok = await dialog({ title: x ? 'Edit licence' : 'Add a licence', body: lwwLicenceForm(x || {}),
      onOk: (f) => api(x ? 'PUT' : 'POST', x ? `/api/lw-watch/licences/${x.id}` : '/api/lw-watch/licences', lwwLicenceBody(f)) });
    if (!ok) return;
    toast('Saved'); await again();
  };
  const add = $('#lww-add', main);
  if (add) add.addEventListener('click', () => busy(add, () => edit(null)));
  main.querySelectorAll('[data-edit]').forEach((b) => b.addEventListener('click', () => busy(b, () => edit(o.licences.find((l) => String(l.id) === b.dataset.edit)))));
  main.querySelectorAll('[data-remove]').forEach((b) => b.addEventListener('click', async () => {
    const l = o.licences.find((x) => String(x.id) === b.dataset.remove);
    if (!await modal({ title: 'Take this licence off the list?', body: `<p><b data-noi18n dir="auto">${esc(l.name)}</b></p><p>The ERP stops counting its days down. You can add it again later.</p>`, ok: 'Remove', okClass: 'danger' })) return;
    busy(b, async () => { await api('DELETE', `/api/lw-watch/licences/${l.id}`); toast('Removed'); await again(); });
  }));
}
