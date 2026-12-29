'use strict';
/* Equipment register: the vehicles and equipment maintenance looks after (supervisor), each asset's page (everyone who
   may see it, opened from a QR label too), QR labels, and the Asset Register for accounts, the CFO and the administrator,
   with each asset's cost, depreciation and book value beside what maintenance has spent on it. Loaded after maintenance.js. */

const A_STATE = { IN_SERVICE: ['Working', 'b-RECEIVED'], OUT_OF_ORDER: ['Out of order', 'b-DIFF'], UNDER_REPAIR: ['Under repair', 'b-REORDER'], RETIRED: ['Retired', 'b-DRAFT'] };
const aBadge = (s) => `<span class="badge ${A_STATE[s]?.[1] || ''}">${A_STATE[s]?.[0] || esc(s)}</span>`;
const W_STATE = { VALID: ['Under warranty', 'b-ACCEPTED'], ENDING: ['Warranty ending', 'b-REORDER'], EXPIRED: ['Warranty ended', 'b-DRAFT'] };
const wBadge = (s) => (s ? `<span class="badge ${W_STATE[s][1]}">${W_STATE[s][0]}</span>` : '');
const BOOKS_FLAG = { NOT_IN_BOOKS: ['Not in Fixed Assets', 'b-SUBMITTED'], RETIRED_STILL_IN_BOOKS: ['Retired, still in the books', 'b-DIFF'], LEFT_BOOKS_STILL_USED: ['Sold in the books, still in use', 'b-DIFF'] };
const flagBadge = (s) => (s ? `<span class="badge ${BOOKS_FLAG[s][1]}">${BOOKS_FLAG[s][0]}</span>` : '');
const FA_STATE_L = { IN_USE: 'In use', DISPOSED: 'Sold or written off', CANCELLED: 'Cancelled' };
const kindIcon = (a) => (a.kind === 'VEHICLE' ? '🚚' : '🛠️');
const makeModel = (a) => [a.brand, a.model].filter(Boolean).join(' ');
// a branch's name is data; the warehouse, factory and head office are words to translate
const placeHtml = (type, branchName) => (type === 'BRANCH' ? nd(branchName) : esc(LOC_LABEL[type] || type || ''));
const FA_PLACE = { HEAD_OFFICE: 'Company / head office', WAREHOUSE: 'Warehouse', FACTORY: 'Factory' };
const nd = (v) => (v == null || v === '' ? '' : `<span data-noi18n>${esc(v)}</span>`);   // data (names, codes) is never translated

async function scanAsset() {
  const code = await openScanner();
  if (!code) return;
  try { const r = await GET('/api/maint/assets/find?' + qs({ code, any: 1 })); location.hash = '#/assets/' + r.id; } catch (e) { toast(e.message, true); }
}

// ───────────────────────── a scanned label, for everyone below the supervisor ─────────────────────────
// A branch, a driver, the warehouse or factory manager, an employee's own login and the other office logins: what the
// equipment is, whether it is already reported, and a short form to say it needs maintenance. No costs, supplier,
// purchase or warranty details: those stay on the full page (AssetDetail) for the supervisor, technicians, accounts,
// the CFO and the administrator.
async function AssetScan(main, { id }) {
  const a = await GET(`/api/maint/assets/${id}/scan`);
  const info = (k, v) => (v ? `<div><div class="k">${k}</div><div>${v}</div></div>` : '');
  const open = a.requests.filter((r) => ['OPEN', 'ASSIGNED', 'IN_PROGRESS', 'DONE'].includes(r.status));
  main.innerHTML = head(`<span data-noi18n>${esc(a.code || '')} · ${esc(a.name)}</span>`,
    `${aBadge(a.status)} ${a.type_label ? `<span>${esc(a.type_label)}</span>` : `<span>${a.kind === 'VEHICLE' ? 'Vehicle' : 'Equipment'}</span>`}`,
    `<a class="btn" href="#/home">Back</a>`) + `<div class="stack">
    ${a.status === 'OUT_OF_ORDER' ? '<div class="note warn">Out of order: reported as not working and waiting for repair.</div>' : ''}
    ${a.status === 'UNDER_REPAIR' ? '<div class="note">Under repair: maintenance is working on it.</div>' : ''}
    <div class="card card-b info-grid">
      ${info('Asset code', `<span class="code">${esc(a.code || '')}</span>`)}${info('Where', placeHtml(a.location_type, a.branch_name))}${info('Plate / serial', nd(a.tag))}
      ${info('Brand', nd(a.brand))}${info('Model', nd(a.model))}
    </div>
    ${a.requests.length ? `<div class="card"><div class="card-h"><h2>${open.length ? 'Already reported' : 'Your recent reports'}</h2></div><div class="tbl-wrap"><table class="t compact"><tbody>
      ${a.requests.map((r) => `<tr><td><span class="code" data-noi18n>${esc(r.number)}</span> ${nd(r.title)}${r.mine ? ' <span class="muted">(you)</span>' : ''}</td>
        <td class="muted">${fmtDate(dayOf(r.requested_at))}</td><td>${mBadge(r.status)}</td></tr>`).join('')}</tbody></table></div></div>` : ''}
    ${a.can_report ? `<form class="stack" id="srf"><div class="card card-b form-grid">
      <h2 class="full" style="margin:0">Report a problem</h2>
      ${open.length ? '<div class="note full">This is already reported. Send a new report only if it is a different problem.</div>' : ''}
      <div class="full"><div class="k-label">Say what is wrong</div><div id="svoice"></div></div>
      <label class="f full">Or type it<input class="input" name="title" maxlength="150" placeholder="e.g. Not cooling, door does not close"></label>
      <label class="f full">Details (optional)<textarea class="input" name="description" rows="3" placeholder="Since when, anything already tried"></textarea></label>
      <div class="full"><div class="k-label">Photos and video (optional)</div><div id="smedia"></div></div>
      <label class="row full" style="gap:6px;font-weight:600"><input type="checkbox" name="asset_down" value="1"> <span>It has stopped working</span></label>
      </div>
      <div class="actionbar"><div class="grow muted" id="ssay">Your report goes to the maintenance supervisor. You are told when it is done.</div><button class="btn primary lg">Send report</button></div>
    </form>` : '<div class="card card-b muted">This has been retired and is no longer looked after.</div>'}
  </div>`;
  const f = $('#srf', main);
  if (!f) return;
  const voice = voiceRecorder($('#svoice', main));
  const media = mediaPicker($('#smedia', main));
  f.addEventListener('input', () => { state.dirty = true; });
  f.onsubmit = (e) => {
    e.preventDefault();
    const v = voice();
    if (v === false) return;
    if (!v && !f.title.value.trim()) { toast('Record a voice note or type the problem', true); return; }
    const body = { ...Object.fromEntries(new FormData(f)), ...(v || {}) };
    busy(e.submitter, async () => {
      const j = await api('POST', `/api/maint/assets/${a.id}/report`, body);
      state.dirty = false;
      const failed = await sendMedia(j.id, media(), (t) => { $('#ssay', main).textContent = t; });
      toast(`${j.number} sent`);
      if (failed) toast('The report was sent, but a photo or video did not arrive.', true);
      router();
    });
  };
}

// ───────────────────────── supervisor: the register ─────────────────────────
async function Assets(main, _p, query) {
  const [m, list, drivers] = await Promise.all([mMeta(true), GET('/api/maint/assets'), isSupv() ? GET('/api/drivers') : []]);
  const f = { q: query.q || '', type: query.type || '', place: query.place || '', status: query.status || 'LIVE' };
  const places = [...new Map(list.map((a) => [`${a.location_type}:${a.branch_id || ''}`, a.place])).entries()].sort((x, y) => String(x[1]).localeCompare(String(y[1])));
  const count = (s) => list.filter((a) => a.status === s).length;
  const ending = list.filter((a) => a.status !== 'RETIRED' && a.warranty_state === 'ENDING').length;
  main.innerHTML = head('Vehicles & Equipment', 'Everything maintenance looks after: where it is, its state, warranty and what it has cost',
    `<button class="btn" id="ascan">Scan label</button>${isSupv() ? '<button class="btn" id="alabels">Print labels</button>' : ''}${exportBtns(false)}${isSupv() ? '<button class="btn primary" id="aadd">Add</button>' : ''}`) + `<div class="stack">
    <div class="tiles">
      <div class="card tile"><div class="v">${count('IN_SERVICE')}</div><div class="l">Working</div></div>
      <a class="card tile ${count('OUT_OF_ORDER') ? 'hot' : ''}" href="#/assets?status=OUT_OF_ORDER"><div class="v">${count('OUT_OF_ORDER')}</div><div class="l">Out of order</div></a>
      <a class="card tile" href="#/assets?status=UNDER_REPAIR"><div class="v">${count('UNDER_REPAIR')}</div><div class="l">Under repair</div></a>
      <a class="card tile ${ending ? 'hot' : ''}" href="#/assets?status=WARRANTY"><div class="v">${ending}</div><div class="l">Warranty ending in 30 days</div></a>
    </div>
    <form class="card card-b filters no-print" id="af">
      <label class="f grow">Find<input class="input" name="q" value="${esc(f.q)}" placeholder="Code, name, plate or serial, brand"></label>
      <label class="f">Type<select class="input" name="type">${opt('', 'All types', f.type)}${opt('VEHICLE', 'Vehicles', f.type)}${opt('EQUIPMENT', 'Equipment', f.type)}${m.asset_types.map((t) => opt(t.code, t.label, f.type)).join('')}</select></label>
      <label class="f">Where<select class="input" name="place">${opt('', 'Everywhere', f.place)}${places.map(([k, l]) => opt(k, l, f.place)).join('')}</select></label>
      <label class="f">Status<select class="input" name="status">${opt('LIVE', 'Not retired', f.status)}${opt('', 'All', f.status)}${Object.entries(A_STATE).map(([k, [l]]) => opt(k, l, f.status)).join('')}${opt('WARRANTY', 'Warranty ending', f.status)}</select></label>
    </form>
    <div class="card"><div class="tbl-wrap"><table class="t">
      <thead><tr>${isSupv() ? '<th class="no-print"><input type="checkbox" id="aall" aria-label="Select all"></th>' : ''}<th>Code</th><th>Name</th><th>Where</th><th>Status</th><th>Warranty</th><th class="num">Open jobs</th><th class="num">Cost SAR</th></tr></thead>
      <tbody id="arows"></tbody></table></div></div></div>`;
  const form = $('#af', main);
  const shown = () => {
    const v = Object.fromEntries(new FormData(form));
    const q = v.q.trim().toLowerCase();
    return list.filter((a) => (!q || [a.code, a.name, a.tag, a.brand, a.model].some((x) => String(x || '').toLowerCase().includes(q)))
      && (!v.type || a.kind === v.type || a.category === v.type)
      && (!v.place || `${a.location_type}:${a.branch_id || ''}` === v.place)
      && (v.status === '' || (v.status === 'LIVE' ? a.status !== 'RETIRED' : v.status === 'WARRANTY' ? a.status !== 'RETIRED' && a.warranty_state === 'ENDING' : a.status === v.status)));
  };
  const draw = () => {
    const rows = shown();
    $('#arows', main).innerHTML = rows.map((a) => `<tr class="click ${a.status === 'RETIRED' ? 'muted' : ''}" data-href="#/assets/${a.id}">
      ${isSupv() ? `<td class="no-print"><input type="checkbox" data-pick="${a.id}" aria-label="Select"></td>` : ''}
      <td style="white-space:nowrap"><span class="code">${esc(a.code || '')}</span></td>
      <td><b>${kindIcon(a)} ${nd(a.name)}</b><div class="muted">${a.type_label ? `<span>${esc(a.type_label)}</span>` : ''}${a.type_label && (makeModel(a) || a.tag) ? ' · ' : ''}${nd([makeModel(a), a.tag].filter(Boolean).join(' · '))}</div></td>
      <td>${placeHtml(a.location_type, a.branch_name)}${a.driver_name ? `<div class="muted">${nd(a.driver_name)}</div>` : ''}</td>
      <td>${aBadge(a.status)}</td><td>${a.warranty_until ? `${wBadge(a.warranty_state)}<div class="muted">${fmtDate(a.warranty_until)}</div>` : '—'}</td>
      <td class="num">${a.open_jobs ? `<a href="#/jobs?status=OPEN,ASSIGNED,IN_PROGRESS,DONE&asset_id=${a.id}">${a.open_jobs}</a>` : '0'}</td><td class="num">${sar(a.cost_h)}</td></tr>`).join('')
      || `<tr><td colspan="8" class="empty">${list.length ? 'Nothing matches.' : 'Nothing added yet — add the delivery vans first.'}</td></tr>`;
  };
  draw();
  form.addEventListener('input', draw);
  form.onsubmit = (e) => e.preventDefault();
  clickRows(main);
  $('#ascan', main).onclick = scanAsset;
  wireExport(main, `equipment-register-${state.me.today}`, () => [{ name: 'Vehicles & Equipment', header: ['Code', 'Name', 'Vehicle or equipment', 'Type', 'Brand', 'Model', 'Plate / serial', 'Where', 'Driver', 'Status', 'Bought on', 'Bought from', 'Warranty until', 'Jobs', 'Open jobs', 'Maintenance cost', 'Notes'],
    rows: shown().map((a) => [a.code, a.name, a.kind === 'VEHICLE' ? 'Vehicle' : 'Equipment', a.type_label || '', a.brand || '', a.model || '', a.tag || '', a.place || '', a.driver_name || '', A_STATE[a.status]?.[0] || a.status,
      a.purchase_date || '', a.supplier_name || '', a.warranty_until || '', a.jobs, a.open_jobs, sarNum(a.cost_h), a.notes || '']) }]);
  if (!isSupv()) return;
  $('#aall', main).onchange = (e) => { for (const c of $$('[data-pick]', main)) c.checked = e.target.checked; };
  $('#alabels', main).onclick = () => {
    const picked = $$('[data-pick]:checked', main).map((c) => c.dataset.pick);
    const ids = picked.length ? picked : shown().map((a) => a.id);
    if (!ids.length) return toast('Nothing to print', true);
    location.hash = '#/asset-labels?' + qs({ ids: ids.join(',') });
  };
  $('#aadd', main).onclick = async () => { const r = await equipmentForm(m, drivers, null); if (r) location.hash = '#/assets/' + r.id; };
}

// (bookkeeping.js has the form of a fixed asset, assetForm: every page script shares one set of names)
async function equipmentForm(m, drivers, a) {
  let saved = null;
  const v = await formModal({ title: a ? `Edit ${a.code}` : 'Add vehicle or equipment', ok: 'Save',
    note: a ? '' : '<div class="note">Leave the asset code empty and the system gives the next one (EQ-0001 for equipment, VH-0001 for vehicles).</div>', fields: [
      { name: 'kind', label: 'Vehicle or equipment', value: a?.kind || 'EQUIPMENT', options: [['EQUIPMENT', 'Equipment'], ['VEHICLE', 'Vehicle']] },
      { name: 'category', label: 'Type', value: a?.category || '', options: [['', '—'], ...m.asset_types.map((t) => [t.code, t.label])] },
      { name: 'name', label: 'Name', value: a?.name, required: true, placeholder: 'e.g. Fryer 2 / Walk-in freezer / Van 1' },
      { name: 'code', label: 'Asset code', value: a?.code, placeholder: 'Automatic' },
      { name: 'brand', label: 'Brand', value: a?.brand }, { name: 'model', label: 'Model', value: a?.model },
      { name: 'tag', label: 'Plate / serial no.', value: a?.tag },
      ...(a ? [] : [{ name: 'location_type', label: 'Kept at', value: 'BRANCH', options: Object.entries(LOC_LABEL) },
        { name: 'branch_id', label: 'Branch (if kept at a branch)', value: '', options: [['', '—'], ...m.branches.map((b) => [b.id, b.branch_name])] }]),
      { name: 'driver_id', label: 'Driver (vehicles)', value: a?.driver_id, options: [['', '—'], ...drivers.map((d) => [d.id, d.name])] },
      { name: 'purchase_date', label: 'Bought on', type: 'date', value: a?.purchase_date },
      { name: 'supplier_id', label: 'Bought from', value: a?.supplier_id, options: [['', '—'], ...m.contractors.map((c) => [c.id, c.supplier_name])] },
      { name: 'warranty_until', label: 'Warranty until', type: 'date', value: a?.warranty_until },
      { name: 'notes', label: 'Notes', value: a?.notes, full: true },
    ], save: async (v) => { saved = await api(a ? 'PUT' : 'POST', '/api/maint/assets' + (a ? '/' + a.id : ''), v); } });
  if (!v) return null;
  state.mmeta = null; toast('Saved');
  return saved;
}

// ───────────────────────── one asset (opened from a QR label too) ─────────────────────────
async function AssetDetail(main, { id }) {
  const a = await GET('/api/maint/assets/' + id);
  const role = state.me.role;
  const sup = isSupv();
  const costs = a.cost_h !== undefined;
  const back = sup ? '#/assets' : ['ACCOUNTANT', 'CFO', 'ADMIN'].includes(role) ? '#/asset-register' : role === 'TECHNICIAN' ? '#/home' : '#/maintenance?show=equipment';
  const info = (k, v) => (v ? `<div><div class="k">${k}</div><div>${v}</div></div>` : '');
  const books = a.books_list;
  const bought = books ? a.books.cost_h : 0;
  const placeCell = (t, p) => (t ? (t === 'BRANCH' ? nd(p) : esc(LOC_LABEL[t] || t)) : '—');
  main.innerHTML = head(`<span data-noi18n>${esc(a.code || '')} · ${esc(a.name)}</span>`, `${aBadge(a.status)} ${wBadge(a.warranty_state)} ${a.type_label ? `<span>${esc(a.type_label)}</span>` : `<span>${a.kind === 'VEHICLE' ? 'Vehicle' : 'Equipment'}</span>`}`,
    `<a class="btn" href="${back}" ${['ACCOUNTANT', 'CFO', 'ADMIN'].includes(role) ? 'data-back' : ''}>Back</a>${a.can.report ? `<a class="btn primary" href="#/maintenance/new?asset=${a.id}">Report a problem</a>` : ''}
     ${a.can.move ? '<button class="btn" id="amove">Move</button>' : ''}${a.can.status ? '<button class="btn" id="astatus">Change status</button>' : ''}${a.can.edit ? '<button class="btn" id="aedit">Edit</button>' : ''}${a.can.label ? `<a class="btn" href="#/asset-labels?ids=${a.id}">Print label</a>` : ''}`) + `<div class="stack">
    ${a.status === 'OUT_OF_ORDER' ? '<div class="note warn">Out of order: reported as not working and waiting for repair.</div>' : ''}
    ${costs ? `<div class="tiles">
      <div class="card tile money-t"><div class="v">${sar(a.cost_h)}</div><div class="l">Maintenance spent (SAR)</div></div>
      <div class="card tile money-t"><div class="v">${sar(a.work_h)}</div><div class="l">Contractors and own work (SAR)</div></div>
      <div class="card tile money-t"><div class="v">${sar(a.parts_h)}</div><div class="l">Parts from stock (SAR)</div></div>
      <div class="card tile"><div class="v">${a.jobs}</div><div class="l">Jobs</div></div></div>` : ''}
    <div class="card card-b info-grid">
      ${info('Asset code', `<span class="code">${esc(a.code || '')}</span>`)}${info('Where', placeHtml(a.location_type, a.branch_name))}${info('Plate / serial', nd(a.tag))}
      ${info('Brand', nd(a.brand))}${info('Model', nd(a.model))}${info('Driver', a.driver_name ? nd(a.driver_name) : '')}
      ${info('Bought on', a.purchase_date ? fmtDate(a.purchase_date) : '')}${info('Bought from', a.supplier_name ? nd(a.supplier_name) : '')}
      ${info('Warranty until', a.warranty_until ? fmtDate(a.warranty_until) : '')}${info('Notes', a.notes ? nd(a.notes) : '')}
    </div>
    ${books ? `<div class="card"><div class="card-h"><h2>In the books (Fixed Assets)</h2>${flagBadge(a.books_flag)}</div>
      ${books.length ? `<div class="tbl-wrap"><table class="t"><thead><tr><th>Fixed asset</th><th>Went into use</th><th class="num">Cost SAR</th><th class="num">Depreciated so far</th><th class="num">Book value</th><th class="num">Each month</th><th>Status</th></tr></thead><tbody>
        ${books.map((f) => `<tr class="click" data-href="#/fixed-assets/${f.id}"><td><span class="code">${esc(f.code)}</span> ${nd(f.name)}</td><td>${fmtDate(f.acquired_date)}</td><td class="num">${sar(f.cost_h)}</td><td class="num">${sar(f.accumulated_h)}</td>
          <td class="num"><b>${sar(f.book_value_h)}</b></td><td class="num">${f.status === 'IN_USE' && !f.fully_depreciated ? sar(f.monthly_h) : '—'}</td><td>${FA_STATE_L[f.status] || esc(f.status)}${f.fully_depreciated && f.status === 'IN_USE' ? '<div class="muted">Fully depreciated</div>' : ''}</td></tr>`).join('')}</tbody></table></div>
        <div class="card-b summary"><div><div class="k">Bought for</div><div class="v">${sar(bought)}</div></div><div><div class="k">Maintenance spent</div><div class="v">${sar(a.cost_h)}</div></div><div><div class="k">Cost of owning it so far</div><div class="v">${sar(bought + a.cost_h)}</div></div>
          <div><div class="k">Maintenance as a share of the cost</div><div class="v">${bought ? Math.round((a.cost_h / bought) * 100) + '%' : '—'}</div></div></div>`
    : `<div class="card-b muted">${a.status === 'RETIRED' ? 'Not in Fixed Assets.' : 'Not in Fixed Assets yet. Accounts add it under Fixed Assets and choose this record as its maintenance record.'}</div>`}
      ${a.books_flag === 'RETIRED_STILL_IN_BOOKS' ? '<div class="card-b note warn">Maintenance has retired this, but the books still depreciate it. Record it as sold or written off under Fixed Assets.</div>' : ''}
      ${a.books_flag === 'LEFT_BOOKS_STILL_USED' ? '<div class="card-b note warn">The books show this as sold or written off, but maintenance still has it in use.</div>' : ''}</div>` : ''}
    ${a.by_year?.length ? `<div class="card"><div class="card-h"><h2>Maintenance spent by year</h2></div><table class="t compact"><thead><tr><th>Year</th><th class="num">Jobs</th><th class="num">Contractors and own work</th><th class="num">Parts from stock</th><th class="num">Total SAR</th></tr></thead><tbody>
      ${a.by_year.map((y) => `<tr><td>${nd(y.year)}</td><td class="num">${y.jobs}</td><td class="num">${sar(y.work_h)}</td><td class="num">${sar(y.parts_h)}</td><td class="num"><b>${sar(y.total_h)}</b></td></tr>`).join('')}</tbody></table></div>` : ''}
    <div class="card"><div class="card-h"><h2>Jobs</h2></div><div class="tbl-wrap"><table class="t">${jobHead({ noWhere: true, cost: costs })}<tbody>
      ${a.jobs_list.map((j) => jobRow(j, { noWhere: true, cost: costs })).join('') || '<tr><td colspan="7" class="empty">No jobs yet.</td></tr>'}</tbody></table></div></div>
    ${a.schedules?.length || a.documents?.length ? `<div class="grid2">
      <div class="card"><div class="card-h"><h2>Schedules</h2></div><table class="t compact"><tbody>${(a.schedules || []).map((s) => `<tr class="${s.active ? '' : 'muted'}"><td>${nd(s.title)}<div class="muted">${everyLabel(s)}</div></td><td class="num">${fmtDate(s.next_due)}</td></tr>`).join('') || '<tr><td class="empty">—</td></tr>'}</tbody></table></div>
      <div class="card"><div class="card-h"><h2>Licenses & Documents</h2></div><table class="t compact"><tbody>${(a.documents || []).map((d) => `<tr class="${d.active ? '' : 'muted'}"><td>${nd(d.title)}<div class="muted">${esc(d.doc_type)}</div></td><td class="num">${fmtDate(d.expires_on)}</td></tr>`).join('') || '<tr><td class="empty">—</td></tr>'}</tbody></table></div></div>` : ''}
    <div class="card"><div class="card-h"><h2>History</h2></div><div class="tbl-wrap"><table class="t compact"><tbody>
      ${a.history.map((l) => `<tr><td class="muted">${fmtDate(dayOf(l.at))}</td><td>${l.kind === 'ADDED' ? `<span>Added at</span> ${placeCell(l.to_location_type, l.to_place)}`
        : l.kind === 'MOVED' ? `<span>Moved</span> ${placeCell(l.from_location_type, l.from_place)} → ${placeCell(l.to_location_type, l.to_place)}`
          : `${l.from_status ? aBadge(l.from_status) : ''} → ${aBadge(l.to_status)}${l.job_number ? ` <a href="#/maintenance/${l.job_id}" data-noi18n>${esc(l.job_number)}</a>` : ''}`}
        ${l.note ? `<div class="muted">${nd(l.note)}</div>` : ''}</td><td class="muted">${nd(l.user_name || '')}</td></tr>`).join('') || '<tr><td class="empty">History is kept from the day the register started.</td></tr>'}
    </tbody></table></div></div></div>`;
  addHistory(main, 'maint_asset', a.id);
  if (role !== 'ADMIN') clickRows(main);
  else main.addEventListener('click', (e) => { const r = e.target.closest('tr[data-href^="#/fixed-assets"]'); if (r) location.hash = r.dataset.href; });
  if (!sup) return;
  const m = await mMeta();
  const bind = (sel, fn) => { const b = $(sel, main); if (b) b.onclick = fn; };
  bind('#aedit', async () => { const drivers = await GET('/api/drivers'); if (await equipmentForm(m, drivers, a)) router(); });
  bind('#amove', () => formModal({ title: `Move ${a.code}`, ok: 'Move', fields: [
    { name: 'location_type', label: 'Move to', value: a.location_type, options: Object.entries(LOC_LABEL) },
    { name: 'branch_id', label: 'Branch (if moved to a branch)', value: a.branch_id || '', options: [['', '—'], ...m.branches.map((b) => [b.id, b.branch_name])] },
    { name: 'note', label: 'Note (optional)', full: true }], save: async (v) => { await api('POST', `/api/maint/assets/${a.id}/move`, v); toast('Moved'); router(); } }));
  bind('#astatus', () => formModal({ title: `Status of ${a.code}`, ok: 'Save', note: '<div class="note">Jobs change the status by themselves too: starting the work sets Under repair, and closing the last open job sets Working.</div>', fields: [
    { name: 'status', label: 'Status', value: a.status, options: Object.entries(A_STATE).map(([k, [l]]) => [k, l]) },
    { name: 'note', label: 'Note (required when retiring: sold, scrapped, stolen…)', full: true }], save: async (v) => { await api('POST', `/api/maint/assets/${a.id}/status`, v); toast('Saved'); router(); } }));
}

// ───────────────────────── QR labels ─────────────────────────
async function AssetLabels(main, _p, query) {
  const list = await api('POST', '/api/maint/assets/labels', { ids: String(query.ids || ''), base: location.origin });
  main.innerHTML = head('Asset labels', 'Print, cut out and stick on. Scanning a label with a phone camera opens the asset.', '<a class="btn" href="#/assets">Back</a><button class="btn primary" data-print>Print</button>') + `
    <div class="asset-labels">${list.map((l) => `<div class="asset-label"><img src="${l.qr}" alt=""><div><div class="al-code" data-noi18n>${esc(l.code || '')}</div><div class="al-name" data-noi18n>${esc(l.name)}</div>
      <div class="al-place" data-noi18n>${esc([l.place, l.tag].filter(Boolean).join(' · '))}</div><div class="al-co">SpicyMeal · <span>Maintenance</span></div></div></div>`).join('')}</div>`;
  $('[data-print]', main).onclick = () => window.print();
}

// ───────────────────────── branches, managers, drivers: their own equipment ─────────────────────────
async function MyEquipment(main) {
  const list = await GET('/api/maint/assets');
  main.innerHTML = head('Maintenance', 'Your vehicles and equipment', '<button class="btn" id="ascan">Scan label</button><a class="btn primary" href="#/maintenance/new">Report a problem</a>') + `<div class="stack">
    <div class="seg"><a href="#/maintenance?show=open">Open</a><a href="#/maintenance?show=all">All</a><a href="#/maintenance?show=equipment" class="on">Equipment</a></div>
    <div class="card"><div class="tbl-wrap"><table class="t"><thead><tr><th>Code</th><th>Name</th><th>Status</th><th>Warranty</th><th class="num">Open jobs</th></tr></thead><tbody>
      ${list.map((a) => `<tr class="click" data-href="#/assets/${a.id}"><td style="white-space:nowrap"><span class="code">${esc(a.code || '')}</span></td><td><b>${kindIcon(a)} ${nd(a.name)}</b><div class="muted">${a.type_label ? `<span>${esc(a.type_label)}</span>` : ''}${a.type_label && (makeModel(a) || a.tag) ? ' · ' : ''}${nd([makeModel(a), a.tag].filter(Boolean).join(' · '))}</div></td>
        <td>${aBadge(a.status)}</td><td>${a.warranty_until ? `${wBadge(a.warranty_state)}<div class="muted">${fmtDate(a.warranty_until)}</div>` : '—'}</td><td class="num">${a.open_jobs}</td></tr>`).join('') || '<tr><td colspan="5" class="empty">No vehicles or equipment are listed for you yet.</td></tr>'}
    </tbody></table></div></div></div>`;
  clickRows(main);
  $('#ascan', main).onclick = scanAsset;
}

// ───────────────────────── accounts, CFO, administrator: the Asset Register ─────────────────────────
async function AssetRegister(main, _p, query) {
  const r = await GET('/api/maint/assets/register');
  const t = r.totals;
  const show = query.show || '';
  const rows = r.assets.filter((a) => (show === 'gaps' ? !!a.books_flag : show === 'retired' ? a.status === 'RETIRED' : a.status !== 'RETIRED'));
  main.innerHTML = head('Asset Register', 'Equipment and vehicles: where they are, their state, what they cost, their depreciation and what maintenance has spent on them', exportBtns()) + `<div class="stack">
    <div class="tiles">
      <div class="card tile money-t"><div class="v">${sar(t.book_value_h)}</div><div class="l">Book value (SAR)</div></div>
      <div class="card tile money-t"><div class="v">${sar(t.cost_h)}</div><div class="l">Bought for (SAR)</div></div>
      <div class="card tile money-t"><div class="v">${sar(t.accumulated_h)}</div><div class="l">Depreciated so far (SAR)</div></div>
      <div class="card tile money-t"><div class="v">${sar(t.maintenance_h)}</div><div class="l">Maintenance spent (SAR)</div></div>
      <a class="card tile ${t.not_in_books + t.mismatched ? 'hot' : ''}" href="#/asset-register?show=gaps"><div class="v">${t.not_in_books + t.mismatched}</div><div class="l">To look at: not in the books, or the books disagree</div></a>
    </div>
    <div class="seg no-print"><a href="#/asset-register" class="${show === '' ? 'on' : ''}">In use</a><a href="#/asset-register?show=gaps" class="${show === 'gaps' ? 'on' : ''}">To look at</a><a href="#/asset-register?show=retired" class="${show === 'retired' ? 'on' : ''}">Retired</a></div>
    <div class="card"><div class="tbl-wrap"><table class="t">
      <thead><tr><th>Code</th><th>Name</th><th>Where</th><th>Status</th><th>In the books</th><th class="num">Bought for</th><th class="num">Depreciated so far</th><th class="num">Book value</th><th class="num">Maintenance spent</th><th class="num">Cost of owning it so far</th></tr></thead><tbody>
      ${rows.map((a) => `<tr class="click" data-href="#/assets/${a.id}"><td style="white-space:nowrap"><span class="code">${esc(a.code || '')}</span></td><td><b>${kindIcon(a)} ${nd(a.name)}</b>${a.type_label ? `<div class="muted">${esc(a.type_label)}</div>` : ''}</td><td>${placeHtml(a.location_type, a.branch_name)}</td><td>${aBadge(a.status)}</td>
        <td>${a.books.count ? `<span class="code">${esc(a.books.codes.join(', '))}</span>` : ''} ${flagBadge(a.books_flag)}</td><td class="num">${a.books.count ? sar(a.books.cost_h) : '—'}</td><td class="num">${a.books.count ? sar(a.books.accumulated_h) : '—'}</td>
        <td class="num"><b>${a.books.count ? sar(a.books.book_value_h) : '—'}</b></td><td class="num">${sar(a.cost_h)}</td><td class="num">${sar(a.books.cost_h + a.cost_h)}</td></tr>`).join('') || '<tr><td colspan="10" class="empty">Nothing here.</td></tr>'}
      </tbody></table></div></div>
    ${r.books_only.length ? `<div class="card"><div class="card-h"><h2>In Fixed Assets with no maintenance record</h2></div><div class="card-b muted">Furniture, fit-out and the like need none. For equipment and vehicles, choose their maintenance record under Fixed Assets so their repairs show here.</div>
      <div class="tbl-wrap"><table class="t"><thead><tr><th>Fixed asset</th><th>Where</th><th class="num">Bought for</th><th class="num">Depreciated so far</th><th class="num">Book value</th></tr></thead><tbody>
      ${r.books_only.map((f) => `<tr class="click" data-href="#/fixed-assets/${f.id}"><td><span class="code">${esc(f.code)}</span> ${nd(f.name)}</td><td>${f.branch_name ? nd(f.branch_name) : esc(FA_PLACE[f.location] || '')}</td><td class="num">${sar(f.cost_h)}</td><td class="num">${sar(f.accumulated_h)}</td><td class="num">${sar(f.book_value_h)}</td></tr>`).join('')}</tbody></table></div></div>` : ''}
  </div>`;
  clickRows(main);
  wireExport(main, `asset-register-${state.me.today}`, () => [
    { name: 'Asset Register', title: `Asset register ${state.me.today} (SAR)`, header: ['Code', 'Name', 'Type', 'Where', 'Status', 'Fixed asset', 'Note', 'Bought for', 'Depreciated so far', 'Book value', 'Each month', 'Maintenance spent', 'Cost of owning it so far', 'Bought on', 'Warranty until'],
      rows: rows.map((a) => [a.code, a.name, a.type_label || (a.kind === 'VEHICLE' ? 'Vehicle' : 'Equipment'), a.place || '', A_STATE[a.status]?.[0] || a.status, a.books.codes.join(', '), BOOKS_FLAG[a.books_flag]?.[0] || '',
        sarNum(a.books.cost_h), sarNum(a.books.accumulated_h), sarNum(a.books.book_value_h), sarNum(a.books.monthly_h), sarNum(a.cost_h), sarNum(a.books.cost_h + a.cost_h), a.purchase_date || '', a.warranty_until || '']) },
    { name: 'No maintenance record', header: ['Fixed asset', 'Name', 'Where', 'Bought for', 'Depreciated so far', 'Book value'], rows: r.books_only.map((f) => [f.code, f.name, f.place || '', sarNum(f.cost_h), sarNum(f.accumulated_h), sarNum(f.book_value_h)]) },
  ]);
}
