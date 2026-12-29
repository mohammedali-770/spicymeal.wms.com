'use strict';
/* SpicyMeal ERP — staff list: people, where they work, who has left, and import from the owner's file. The administrator keeps
   the list; HR reads it, keeps the scheduling facts and makes the schedules. */

const stStatus = (s) => (s.status === 'LEFT' ? '<span class="badge b-DRAFT">Has left</span>' : '<span class="badge b-RECEIVED">Active</span>');
const stAdm = () => state.me?.role === 'ADMIN'; // HR opens these screens too; adding, changing and importing people stays with the administrator
const stNav = (cur) => `<div class="seg no-print" style="margin-bottom:14px;flex-wrap:wrap">${[['#/staff', 'Staff list'], ['#/staff/check', 'Facts check'], ['#/staff/places', 'Workplaces'], ['#/staff/rules', 'Rules'], ['#/staff/schedules', 'Schedules'], ...(stAdm() ? [['#/staff/import', 'Import'], ['#/staff/imports', 'Import history']] : [])].map(([h, l]) => `<a href="${h}" class="${cur === h ? 'on' : ''}">${l}</a>`).join('')}</div>`;
const stCount = (title, list) => `<div class="card"><div class="card-h"><h2>${title}</h2></div><div class="tbl-wrap"><table class="t"><tbody>${list.map((x) => `<tr><td>${x.name ? esc(x.name) : '<span class="muted">Not recorded</span>'}</td><td class="num"><b>${x.n}</b></td></tr>`).join('')}</tbody></table></div></div>`;

async function Staff(main, _p, query) {
  const r = await GET('/api/staff?' + qs({ search: query.search || '', status: query.status || '', job: query.job || '', department: query.department || '', place: query.place || '' }));
  const s = r.summary, o = r.options;
  main.innerHTML = head('Staff', stAdm() ? 'Everyone who works for the company. HR reads this list for the schedules.' : 'Everyone who works for the company. The administrator adds and changes people; HR keeps the scheduling facts.', `${stAdm() ? '<a class="btn primary" href="#/staff/new">Add a person</a>' : ''}${exportBtns()}`) + stNav('#/staff') + `<div class="stack">
    ${!s.total ? '<div class="note warn"><b>The staff list is empty.</b> <span>People are never invented: import your own staff file, or add each person by hand.</span> <a href="#/staff/import">Import from a file</a></div>' : `
    <div class="tiles">
      <div class="card tile"><div class="v">${s.active}</div><div class="l">Working now</div></div>
      <div class="card tile"><div class="v">${s.left}</div><div class="l">Left (records kept)</div></div>
      <div class="card tile"><div class="v">${s.by_place.length}</div><div class="l">Workplaces</div></div>
      <div class="card tile"><div class="v">${s.by_job.length}</div><div class="l">Jobs</div></div>
    </div>
    ${s.last_import ? `<div class="muted"><span>Last import</span>: <span data-noi18n>${esc(s.last_import.file_name)}</span> · ${fmtTime(s.last_import.imported_at)} · ${esc(s.last_import.by_name)}</div>` : ''}
    ${filterForm('sf', `<label class="f">Search<input class="input" name="search" value="${esc(query.search || '')}" placeholder="Number or name"></label>
      <label class="f">Job<select class="input" name="job">${opt('', 'All', query.job)}${o.jobs.map((j) => opt(j, j, query.job)).join('')}</select></label>
      <label class="f">Department<select class="input" name="department">${opt('', 'All', query.department)}${o.departments.map((d) => opt(d, d, query.department)).join('')}</select></label>
      <label class="f">Workplace<select class="input" name="place">${opt('', 'All', query.place)}${o.places.map((p) => opt(p.value, p.label, query.place)).join('')}</select></label>
      <label class="f">Status<select class="input" name="status">${opt('', 'Working now', query.status)}${opt('left', 'Has left', query.status)}${opt('all', 'Everyone', query.status)}</select></label>`)}
    <div class="card"><div class="card-h"><h2><span>People</span> · <span data-noi18n>${r.staff.length}</span></h2></div>${r.staff.length ? `<div class="tbl-wrap"><table class="t"><thead><tr><th>Number</th><th>Name</th><th>Job</th><th>Department</th><th>Workplace</th><th>Status</th></tr></thead><tbody>
      ${r.staff.map((p) => `<tr data-href="#/staff/${p.id}" class="click"><td><b class="code" data-noi18n>${esc(p.staff_no)}</b></td><td data-noi18n>${esc(p.name)}${p.name_en ? `<div class="muted">${esc(p.name_en)}</div>` : ''}</td><td>${esc(p.job_title || '')}</td><td>${esc(p.department || '')}</td><td>${esc(p.place || '')}</td><td>${stStatus(p)}${p.left_on ? ` <span class="muted">${fmtDate(p.left_on)}</span>` : ''}</td></tr>`).join('')}
      </tbody></table></div>` : '<div class="empty">Nothing matches.</div>'}</div>
    <div class="no-print" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:16px;align-items:start">${stCount('Working now, by workplace', s.by_place)}${stCount('Working now, by job', s.by_job)}</div>`}</div>`;
  if ($('#sf', main)) onFilter(main, 'sf', '#/staff');
  clickRows(main);
  wireExport(main, 'staff', () => [{ name: 'Staff', header: ['Number', 'Name', 'Name in English', 'Job', 'Department', 'Workplace', 'Status', 'Left on', 'Note'], rows: r.staff.map((p) => [p.staff_no, p.name, p.name_en || '', p.job_title || '', p.department || '', p.place || '', p.status === 'LEFT' ? 'Has left' : 'Active', p.left_on || '', p.note || '']) }]);
}

async function StaffDetail(main, { id }) {
  const p = await GET('/api/staff/' + id);
  const kv = (l, v) => `<div><div class="k">${l}</div><div class="v">${v || '<span class="muted">Not recorded</span>'}</div></div>`;
  main.innerHTML = head(`<span data-noi18n>${esc(p.name)}</span>`, `<span class="code" data-noi18n>${esc(p.staff_no)}</span> · ${stStatus(p)}`, `<a class="btn" href="#/staff">Staff list</a>${stAdm() ? `<a class="btn" href="#/staff/${p.id}/edit">Edit</a>${p.status === 'LEFT' ? '<button class="btn" id="back">Working again</button>' : '<button class="btn danger" id="left">Mark as left</button>'}` : ''}`) + `<div class="stack">
    ${p.status === 'LEFT' ? `<div class="note warn"><b><span>Left on</span> ${fmtDate(p.left_on)}.</b> ${p.left_reason ? `<span data-noi18n>${esc(p.left_reason)}</span>` : ''} <span>The record is kept and is never deleted.</span></div>` : ''}
    <div class="card card-b doc"><div class="form-grid">${kv('Number', `<span class="code" data-noi18n>${esc(p.staff_no)}</span>`)}${kv('Name', `<span data-noi18n>${esc(p.name)}</span>`)}${kv('Name in English', p.name_en ? `<span data-noi18n>${esc(p.name_en)}</span>` : '')}
      ${kv('Job', esc(p.job_title || ''))}${kv('Department', esc(p.department || ''))}${kv('Workplace', p.place ? `${esc(p.place)}${p.branch_id ? ' <span class="muted">(branch)</span>' : ''}` : '')}${kv('Note', p.note ? `<span data-noi18n>${esc(p.note)}</span>` : '')}</div></div>
    ${stFactsCard(p)}
    <div id="stsched"></div>
    <div class="card"><div class="card-h"><h2>History</h2></div>${p.history.length ? `<div class="tbl-wrap"><table class="t"><thead><tr><th>When</th><th>By</th><th>What changed</th></tr></thead><tbody>
      ${p.history.map((h) => `<tr><td>${fmtTime(h.at)}</td><td>${esc(h.by_name || '')}</td><td>${esc(h.summary)}${(h.details?.changes || []).map((c) => `<div class="muted"><span>${esc(c.field)}</span>: <span data-noi18n>${esc(c.from ?? '—')} → ${esc(c.to ?? '—')}</span></div>`).join('')}${h.details?.reason ? `<div class="muted" data-noi18n>${esc(h.details.reason)}</div>` : ''}</td></tr>`).join('')}
      </tbody></table></div>` : '<div class="empty">No history yet.</div>'}</div></div>`;
  const left = $('#left', main), back = $('#back', main);
  GET('/api/schedules?staff=' + p.id).then((r) => { const box = $('#stsched', main); if (box && r.schedules.length) box.innerHTML = `<div class="card"><div class="card-h"><h2>Schedules</h2></div><div class="tbl-wrap"><table class="t"><tbody>${r.schedules.map((x) => `<tr><td><a href="#/staff/schedules/${x.id}?view=person&person=${p.id}" data-noi18n>${esc(x.name)}</a></td><td data-noi18n>${fmtDate(x.start_date)} – ${fmtDate(x.end_date)}</td><td>${x.status === 'ARCHIVED' ? '<span class="badge b-DRAFT">Put away</span>' : '<span class="badge b-RECEIVED">In use</span>'}</td></tr>`).join('')}</tbody></table></div></div>`; }).catch(() => {});
  if (left) left.onclick = async () => {
    const v = await formModal({ title: 'Mark as left', ok: 'Mark as left', note: '<div class="muted" style="margin-bottom:10px">The person stays in the records with everything recorded about them. They only stop appearing among the people working now.</div>',
      fields: [{ name: 'left_on', label: 'Last day', type: 'date', value: new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Riyadh' }), required: true }, { name: 'reason', label: 'Reason (optional)', full: true }], save: (v) => { return api('POST', `/api/staff/${p.id}/leave`, v); } });
    if (!v) return;
    toast('Saved'); router();
  };
  if (back) back.onclick = async () => {
    const v = await formModal({ title: 'Working again', ok: 'Save', fields: [{ name: 'reason', label: 'Reason', required: true, full: true }], save: (v) => { return api('POST', `/api/staff/${p.id}/return`, v); } });
    if (!v) return;
    toast('Saved'); router();
  };
}

async function StaffForm(main, { id }) {
  const [o, p] = await Promise.all([GET('/api/staff/options'), id ? GET('/api/staff/' + id) : null]);
  const v = p || {}, dl = (n, list) => `<datalist id="${n}">${list.map((x) => `<option value="${esc(x)}">`).join('')}</datalist>`;
  main.innerHTML = head(p ? 'Edit person' : 'Add a person', p ? `<span class="code" data-noi18n>${esc(p.staff_no)}</span>` : 'Enter only what you know. Anything left empty stays empty.', `<a class="btn" href="${p ? '#/staff/' + p.id : '#/staff'}">Cancel</a>`) + `
    <form class="card card-b" id="stf"><div class="form-grid">
      <label class="f">Staff number<input class="input" name="staff_no" required maxlength="20" value="${esc(v.staff_no || '')}" dir="ltr" autocomplete="off"></label>
      <label class="f">Name<input class="input" name="name" required maxlength="120" value="${esc(v.name || '')}" autocomplete="off"></label>
      <label class="f">Name in English (optional)<input class="input" name="name_en" maxlength="120" value="${esc(v.name_en || '')}" autocomplete="off"></label>
      <label class="f">Job<input class="input" name="job_title" maxlength="80" list="stjobs" value="${esc(v.job_title || '')}" autocomplete="off"></label>
      <label class="f">Department<input class="input" name="department" maxlength="80" list="stdeps" value="${esc(v.department || '')}" autocomplete="off"></label>
      <label class="f">Works at<select class="input" name="branch_id" id="stbr">${opt('', 'Not a branch', v.branch_id || '')}${o.branches.filter((b) => b.active || b.id === v.branch_id).map((b) => opt(b.id, b.branch_name, v.branch_id || '')).join('')}</select></label>
      <label class="f" id="stwpl">Other workplace (head office, call center…)<input class="input" name="workplace" maxlength="80" list="stwps" value="${esc(v.workplace || '')}" autocomplete="off"></label>
      <label class="f full">Note (optional)<textarea class="input" name="note" rows="2" maxlength="500">${esc(v.note || '')}</textarea></label>
    </div>${dl('stjobs', o.jobs)}${dl('stdeps', o.departments)}${dl('stwps', o.workplaces)}
    <div class="row" style="justify-content:flex-end;margin-top:14px"><button class="btn primary">Save</button></div></form>`;
  const br = $('#stbr', main), sync = () => { $('#stwpl', main).hidden = !!br.value; };
  br.onchange = sync; sync();
  $('#stf', main).oninput = () => { state.dirty = true; };
  $('#stf', main).onsubmit = (e) => {
    e.preventDefault();
    const body = Object.fromEntries(new FormData(e.target));
    if (body.branch_id) body.workplace = '';
    busy(e.submitter, async () => { const r = p ? await api('PUT', '/api/staff/' + p.id, body) : await api('POST', '/api/staff', body); state.dirty = false; toast('Saved'); location.hash = '#/staff/' + r.id; });
  };
}

// The file is read in the browser; only the rows are sent to the system, and only when you confirm.
function stRows(data) {
  let list = Array.isArray(data) ? data : data && typeof data === 'object' ? (Array.isArray(data.people) ? data.people : Array.isArray(data.staff) ? data.staff : [data]) : null;
  if (!list) throw new Error('This file is not a staff list');
  const pick = (o, keys) => { for (const k of keys) if (o[k] != null && String(o[k]).trim() !== '') return o[k]; return ''; };
  return list.map((o) => (o && typeof o === 'object' ? { staff_no: pick(o, ['staff_no', 'no', 'number', 'employee_no']), name: pick(o, ['name', 'n', 'a', 'name_ar']), name_en: pick(o, ['name_en']), job_title: pick(o, ['job_title', 'job', 'j']), location: pick(o, ['location', 'workplace', 'branch', 'l']), department: pick(o, ['department', 'd']) } : o));
}
async function StaffImport(main) {
  const OUT = { CREATED: ['New', 'b-RECEIVED'], UPDATED: ['Will change', 'b-SUBMITTED'], UNCHANGED: ['No change', 'b-DRAFT'], REJECTED: ['Not imported', 'b-REJECTED'] };
  let rows = null, fileName = '', places = {};
  main.innerHTML = head('Import staff from a file', 'Adds new people and updates changed details. It never removes anyone and never changes who has left.', '') + stNav('#/staff/import') + `<div class="stack">
    <div class="card card-b"><label class="f">Staff file (.json)<input class="input" type="file" id="stfile" accept=".json,application/json"></label>
      <div class="muted" style="margin-top:8px">The file is checked first; nothing is saved until you press Import. Each person needs a number and a name; job, workplace and department are optional.</div></div>
    <div id="stprev"></div>
    <div class="card card-b"><b>Staffing facts</b><div class="muted" style="margin:4px 0 10px">Days off, shifts, branch lists, workplace facts and rules collected in the staffing facts sheet are imported separately.</div><a class="btn" href="#/staff/facts-import">Import staffing facts</a></div></div>`;
  const box = $('#stprev', main);
  const preview = async () => {
    let ev;
    try { ev = await api('POST', '/api/staff/import', { file_name: fileName, rows, places }); } catch (e) { box.innerHTML = `<div class="note bad">${esc(e.message)}</div>`; return; }
    const s = ev.summary, bad = ev.rows.filter((r) => r.outcome === 'REJECTED'), ch = ev.rows.filter((r) => r.outcome === 'UPDATED'), nw = ev.rows.filter((r) => r.outcome === 'CREATED');
    box.innerHTML = `<div class="stack">
      <div class="tiles"><div class="card tile"><div class="v">${s.created}</div><div class="l">New people</div></div><div class="card tile"><div class="v">${s.updated}</div><div class="l">Will change</div></div><div class="card tile"><div class="v">${s.unchanged}</div><div class="l">No change</div></div><div class="card tile"><div class="v">${s.rejected}</div><div class="l">Not imported</div></div></div>
      ${s.not_in_file ? `<div class="note"><span data-noi18n>${s.not_in_file}</span> <span>people already in the system are not in this file. They are left exactly as they are.</span></div>` : ''}
      ${ev.unknown_places.length ? `<div class="card"><div class="card-h"><h2>Where do these workplaces belong?</h2></div><div class="card-b"><div class="muted" style="margin-bottom:10px">These names in the file do not match a branch in the system. Choose the branch, or say it is not a branch. The choice is remembered for next time.</div>
        <div class="form-grid">${ev.unknown_places.map((u) => `<label class="f"><span><span data-noi18n>${esc(u.name)}</span> · <span data-noi18n>${u.rows}</span></span><select class="input stpl" data-k="${esc(u.key)}"><option value="">Choose…</option><option value="0">Not a branch (keep the name)</option>${ev.branches.map((b) => `<option value="${b.id}">${esc(b.branch_name)}</option>`).join('')}</select></label>`).join('')}</div></div></div>` : ''}
      ${bad.length ? `<div class="card"><div class="card-h"><h2>Not imported</h2></div><div class="tbl-wrap"><table class="t"><thead><tr><th>Row</th><th>Number</th><th>Why</th></tr></thead><tbody>${bad.map((r) => `<tr><td data-noi18n>${r.row_number}</td><td data-noi18n>${esc(r.staff_no || '')}</td><td>${r.errors.map(esc).join('<br>')}</td></tr>`).join('')}</tbody></table></div></div>` : ''}
      ${ch.length ? `<div class="card"><div class="card-h"><h2>Will change</h2></div><div class="tbl-wrap"><table class="t"><thead><tr><th>Number</th><th>Name</th><th>What changes</th></tr></thead><tbody>${ch.map((r) => `<tr><td data-noi18n>${esc(r.staff_no)}</td><td data-noi18n>${esc(r.name)}</td><td>${r.changes.map((c) => `<div><span>${esc(c.field)}</span>: <span data-noi18n>${esc(c.from ?? '—')} → ${esc(c.to ?? '—')}</span></div>`).join('')}${r.left ? '<div class="muted">Marked as left — stays that way.</div>' : ''}</td></tr>`).join('')}</tbody></table></div></div>` : ''}
      ${nw.length ? `<div class="card"><div class="card-h"><h2>New people</h2></div><div class="tbl-wrap"><table class="t"><thead><tr><th>Number</th><th>Name</th><th>Job</th><th>Department</th><th>Workplace</th></tr></thead><tbody>${nw.map((r) => `<tr><td data-noi18n>${esc(r.staff_no)}</td><td data-noi18n>${esc(r.name)}</td><td>${esc(r.job_title || '')}</td><td>${esc(r.department || '')}</td><td>${esc(r.place || '')}${r.pending ? ' <span class="badge b-SUBMITTED">To choose</span>' : ''}</td></tr>`).join('')}</tbody></table></div></div>` : ''}
      <div class="row" style="justify-content:flex-end"><button class="btn primary" id="stgo" ${ev.unknown_places.length || s.created + s.updated + s.unchanged === 0 ? 'disabled' : ''}>Import</button></div></div>`;
    for (const sel of $$('.stpl', box)) sel.onchange = () => { if (sel.value === '') delete places[sel.dataset.k]; else places[sel.dataset.k] = Number(sel.value); if ($$('.stpl', box).every((x) => x.value !== '')) preview(); };
    $('#stgo', box).onclick = (e) => busy(e.target, async () => {
      if (!(await modal({ title: 'Import this file?', body: `<span data-noi18n>${s.created}</span> <span>new</span> · <span data-noi18n>${s.updated}</span> <span>changed</span> · <span data-noi18n>${s.rejected}</span> <span>not imported</span>`, ok: 'Import' }))) return;
      await api('POST', '/api/staff/import', { file_name: fileName, rows, places, confirm: true }); toast('Imported'); location.hash = '#/staff';
    });
  };
  $('#stfile', main).onchange = async (e) => {
    const f = e.target.files[0]; if (!f) return;
    box.innerHTML = '';
    try {
      if (f.size > 1.5 * 1024 * 1024) throw new Error('The file is too large (at most 1.5 MB)');
      rows = stRows(JSON.parse(await f.text())); fileName = f.name; places = {};
    } catch (err) { box.innerHTML = `<div class="note bad">${esc(err instanceof SyntaxError ? 'This file could not be read. It must be a .json staff list.' : err.message)}</div>`; return; }
    preview();
  };
}

async function StaffImports(main) {
  const r = await GET('/api/staff/imports');
  main.innerHTML = head('Import history', 'Every staff file that was imported', '') + stNav('#/staff/imports') + `<div class="card">${r.imports.length ? `<div class="tbl-wrap"><table class="t"><thead><tr><th>When</th><th>By</th><th>File</th><th class="num">Rows</th><th class="num">New</th><th class="num">Changed</th><th class="num">No change</th><th class="num">Not imported</th></tr></thead><tbody>
    ${r.imports.map((i) => `<tr><td>${fmtTime(i.imported_at)}</td><td>${esc(i.by_name)}</td><td data-noi18n>${esc(i.file_name)}</td><td class="num">${i.total_rows}</td><td class="num">${i.created_count}</td><td class="num">${i.updated_count}</td><td class="num">${i.unchanged_count}</td><td class="num">${i.rejected_count}</td></tr>`).join('')}
    </tbody></table></div>` : '<div class="empty">No file has been imported yet.</div>'}</div>`;
}

// ───────────────────────── stage 2: staffing facts, workplaces, rules ─────────────────────────
const SF_SCHED = { SCHEDULED: 'On the schedule', OFFICE: 'Not on branch schedules', LEAVE: 'On leave' };
const SF_ROLE = { CASHIER: 'Cashier', SUPPORT: 'Support services', KITCHEN: 'Kitchen', DRIVER: 'Delivery driver', AGENT: 'Call center agent', SUPERVISOR: 'Supervisor', OFFICE: 'Office' };
const SF_SHIFT = { DAY: say('Day', 'نهاري'), EVENING: 'Evening', FULL: 'Full day' };
const SF_RELIEF = { NO: 'No, own shift only', YES: 'Yes, as relief', ONLY: 'Relief only (no fixed branch)' };
const SF_NEVER = { D: say('Day', 'نهاري'), N: 'Evening' };
const SF_DAY = { Sun: 'Sunday', Mon: 'Monday', Tue: 'Tuesday', Wed: 'Wednesday', Thu: 'Thursday', Fri: 'Friday', Sat: 'Saturday' };
const SF_PATTERN = { TWO: 'Day and evening', EVENING: 'Evening only' };
const SF_NEED = { cashier: 'Cashiers', support: 'Support services', kitchen: 'Kitchen', driver: 'Delivery drivers', agent: 'Call center agents' };
const SF_COMMA = `<span data-noi18n>${LANG === 'ar' ? '، ' : ', '}</span>`; // the Arabic comma in Arabic
const sfList = (l, map) => (l && l.length ? l.map((x) => `<span>${esc(map ? map[x] || x : x)}</span>`).join(SF_COMMA) : '');
const sfNone = '<span class="muted">Not recorded</span>';
const sfDayOff = (v) => (v ? `<span>${v === 'ROTATING' ? 'Rotating' : SF_DAY[v]}</span>` : '');
const sfChips = (name, opts, cur) => `<div class="row" style="flex-wrap:wrap;gap:6px">${opts.map(([v, l, noI]) => `<label class="chk" style="border:1px solid var(--line);border-radius:8px;padding:6px 10px;display:inline-flex;gap:6px;align-items:center"><input type="checkbox" name="${name}" value="${esc(v)}" ${cur.includes(v) ? 'checked' : ''}><span ${noI ? 'data-noi18n' : ''}>${esc(l)}</span></label>`).join('')}</div>`;
const sfChanges = (l) => l.map((c) => `<div><span>${esc(c.field)}</span>: <span data-noi18n>${esc(c.from ?? '—')} → ${esc(c.to ?? '—')}</span></div>`).join('');

function stFactsCard(p) {
  const f = p.facts, kv = (l, v) => `<div><div class="k">${l}</div><div>${v || sfNone}</div></div>`;
  return `<div class="card"><div class="card-h"><h2>Scheduling facts</h2><div class="row no-print">${f.checked ? '<span class="badge b-RECEIVED">Confirmed</span>' : f.recorded ? '<span class="badge b-SUBMITTED">Not confirmed yet</span>' : ''}<a class="btn sm" href="#/staff/${p.id}/facts">Edit facts</a></div></div>
    ${f.recorded ? `<div class="card-b doc"><div class="form-grid">${kv('Scheduling', f.scheduling ? `<span>${SF_SCHED[f.scheduling]}</span>${f.status_note ? ` <span class="muted" data-noi18n>${esc(f.status_note)}</span>` : ''}` : (f.status_note ? `<span data-noi18n>${esc(f.status_note)}</span>` : ''))}
      ${kv('Jobs they can do', sfList(f.roles, SF_ROLE))}${kv('Shifts allowed', sfList(f.shifts, SF_SHIFT))}${kv('Daily hours', f.daily_hours != null ? `<span data-noi18n>${f.daily_hours}</span>` : '')}${kv('Day off', sfDayOff(f.day_off))}
      ${kv('Days they cannot work', sfList(f.cannot_days, SF_DAY))}${kv('Covers others', f.relief ? `<span>${SF_RELIEF[f.relief]}</span>` : '')}
      ${kv('Cover order (1 fills a gap first)', f.cover_rank != null ? `<span data-noi18n>${f.cover_rank}</span>` : '')}${kv('Branch shifts they never work', f.never.length ? f.never.map((x) => `<span data-noi18n>${esc(x.label)}</span> <span>${SF_NEVER[x.shift]}</span>`).join(' · ') : '')}
      ${kv('Preferred branches, in order', f.pref.length ? `<span data-noi18n>${f.pref.map((x, i) => `${i + 1}. ${esc(x.label)}`).join(' · ')}</span>` : '')}${kv('Branches they can cover', f.cover.length ? `<span data-noi18n>${f.cover.map((x) => esc(x.label)).join(' · ')}</span>` : '')}
      ${kv('Scheduling note', f.note ? `<span data-noi18n>${esc(f.note)}</span>` : '')}</div></div>` : '<div class="empty">Nothing is recorded yet. Facts are never guessed.</div>'}</div>`;
}

async function StaffFacts(main, { id }) {
  const r = await GET(`/api/staff/${id}/facts`), f = r.facts, places = r.options.places.filter((x) => x.active || f.pref.some((y) => y.ref === x.ref) || f.cover.some((y) => y.ref === x.ref));
  const sel = (name, opts, cur, none = 'Not recorded') => `<select class="input" name="${name}">${opt('', none, cur ?? '')}${opts.map(([v, l]) => opt(v, l, cur ?? '')).join('')}</select>`;
  const placeOpt = (cur) => `<option value="">—</option>${places.map((x) => `<option value="${esc(x.ref)}" ${x.ref === cur ? 'selected' : ''} data-noi18n>${esc(x.label)}</option>`).join('')}`;
  main.innerHTML = head('Scheduling facts', `<span class="code" data-noi18n>${esc(r.staff.staff_no)}</span> · <span data-noi18n>${esc(r.staff.name)}</span>`, `<a class="btn" href="#/staff/${r.staff.id}">Cancel</a>`) + `
    <form class="card card-b stack" id="sff"><div class="muted">Fill in only what you know. Anything left empty stays "not recorded" — the system never guesses.</div><div class="form-grid">
      <label class="f">Scheduling${sel('scheduling', Object.entries(SF_SCHED), f.scheduling)}</label>
      <label class="f">Status note (optional)<input class="input" name="status_note" maxlength="300" value="${esc(f.status_note || '')}"></label>
      <label class="f">Daily hours<input class="input" name="daily_hours" type="number" min="1" max="24" step="0.5" value="${f.daily_hours ?? ''}"></label>
      <label class="f">Day off${sel('day_off', [['ROTATING', 'Rotating'], ...Object.entries(SF_DAY)], f.day_off)}</label>
      <label class="f">Covers others' days off?${sel('relief', Object.entries(SF_RELIEF), f.relief)}</label>
      <label class="f">Cover order (1 fills a gap first)<input class="input" name="cover_rank" type="number" min="1" max="99" step="1" value="${f.cover_rank ?? ''}"></label>
      <div class="f full"><span>Jobs they can do</span>${sfChips('roles', Object.entries(SF_ROLE), f.roles)}</div>
      <div class="f full"><span>Shifts allowed</span>${sfChips('shifts', Object.entries(SF_SHIFT), f.shifts)}</div>
      <div class="f full"><span>Days they cannot work</span>${sfChips('cannot_days', Object.entries(SF_DAY), f.cannot_days)}</div>
      <div class="f full"><span>Preferred branches, in order (where to send them first)</span><div class="form-grid">${[0, 1, 2, 3, 4].map((i) => `<label class="f"><span data-noi18n>${i + 1}</span><select class="input sfpref">${placeOpt(f.pref[i]?.ref)}</select></label>`).join('')}</div></div>
      <div class="f full"><span>Branches they can cover</span>${sfChips('cover', places.map((x) => [x.ref, x.label, true]), f.cover.map((x) => x.ref))}</div>
      <details class="f full" ${f.never.length ? 'open' : ''}><summary>Branch shifts they never work</summary>${sfChips('never', places.filter((x) => x.branch).flatMap((x) => ['D', 'N'].map((k) => [`${x.ref}|${k}`, `${x.label} · ${k === 'D' ? (LANG === 'ar' ? 'نهاري' : 'day') : (LANG === 'ar' ? 'مسائي' : 'evening')}`, true])), f.never.map((x) => `${x.ref}|${x.shift}`))}</details>
      <label class="f full">Scheduling note<textarea class="input" name="note" rows="2" maxlength="1000">${esc(f.note || '')}</textarea></label>
      <label class="chk full" style="display:flex;gap:8px;align-items:center"><input type="checkbox" name="checked" ${f.checked ? 'checked' : ''}><span>These facts are confirmed</span></label>
    </div><div class="row" style="justify-content:flex-end"><button class="btn primary">Save</button></div></form>`;
  const form = $('#sff', main);
  form.oninput = () => { state.dirty = true; };
  form.onsubmit = (e) => {
    e.preventDefault();
    const fd = new FormData(form), body = { scheduling: fd.get('scheduling'), status_note: fd.get('status_note'), daily_hours: fd.get('daily_hours'), day_off: fd.get('day_off'), relief: fd.get('relief'), cover_rank: fd.get('cover_rank'), never: fd.getAll('never'), note: fd.get('note'), checked: fd.get('checked') === 'on',
      roles: fd.getAll('roles'), shifts: fd.getAll('shifts'), cannot_days: fd.getAll('cannot_days'), cover: fd.getAll('cover'), pref: $$('.sfpref', form).map((x) => x.value).filter(Boolean) };
    busy(e.submitter, async () => { await api('PUT', `/api/staff/${r.staff.id}/facts`, body); state.dirty = false; toast('Saved'); location.hash = '#/staff/' + r.staff.id; });
  };
}

async function StaffPlaces(main) {
  const r = await GET('/api/staff/places');
  const row = (p) => `<tr data-href="#/staff/place?ref=${encodeURIComponent(p.ref)}" class="click"><td><b data-noi18n>${esc(p.label)}</b>${p.branch ? '' : ' <span class="muted">(not a branch)</span>'}</td><td class="num">${p.staff || '—'}</td><td>${p.shift_pattern ? SF_PATTERN[p.shift_pattern] : sfNone}</td>
    <td><span data-noi18n>${[p.day_start && `${p.day_start}–${p.day_end}`, p.eve_start && `${p.eve_start}–${p.eve_end}`].filter(Boolean).join(' · ') || '—'}</span>${p.no_times ? ' <span class="badge b-REJECTED">No shift times</span>' : ''}</td><td class="num">${p.ss_rank ?? '—'}</td>
    <td>${Object.keys(p.hours).length ? '<span class="badge b-RECEIVED">Recorded</span>' : sfNone}</td><td>${Object.keys(p.needs).length ? '<span class="badge b-RECEIVED">Recorded</span>' : sfNone}</td><td>${Object.keys(p.busy).length ? '<span class="badge b-RECEIVED">Recorded</span>' : sfNone}</td></tr>`;
  const noTimes = r.places.filter((p) => p.no_times);
  main.innerHTML = head('Workplaces', 'What the schedule needs to know about each branch and other workplace', exportBtns()) + stNav('#/staff/places') + (noTimes.length ? `<div class="note warn" style="margin-bottom:14px">${tr('Shifts without times are never counted absent in attendance or payroll. Give these workplaces their shift times, or set them once under Rules:')} <span data-noi18n>${noTimes.map((p) => esc(p.label)).join('، ')}</span></div>` : '') + `<div class="card"><div class="tbl-wrap"><table class="t"><thead><tr><th>Workplace</th><th class="num">People</th><th>Shifts</th><th>Own shift times</th><th class="num">Support priority</th><th>Opening hours</th><th>People needed</th><th>Busy days</th></tr></thead><tbody>
    ${r.places.map(row).join('')}</tbody></table></div></div>`;
  clickRows(main);
  wireExport(main, 'workplaces', () => [{ name: 'Workplaces', header: ['Workplace', 'People', 'Shifts', 'Support priority'], rows: r.places.map((p) => [p.label, p.staff, p.shift_pattern ? SF_PATTERN[p.shift_pattern] : '', p.ss_rank ?? '']) }]);
}

async function StaffPlace(main, _p, query) {
  const p = await GET('/api/staff/place?' + qs({ ref: query.ref })), t = (n, v) => `<input class="input" type="time" name="${n}" value="${esc(v || '')}">`;
  main.innerHTML = head(`<span data-noi18n>${esc(p.label)}</span>`, p.branch ? 'Branch' : 'Workplace (not a branch)', '<a class="btn" href="#/staff/places">Cancel</a>') + `
    <form class="stack" id="spf">
      <div class="card card-b"><div class="form-grid">
        <label class="f">Shifts<select class="input" name="shift_pattern">${opt('', 'Not recorded', p.shift_pattern || '')}${Object.entries(SF_PATTERN).map(([v, l]) => opt(v, l, p.shift_pattern || '')).join('')}</select></label>
        <label class="f">Support services priority (1 = gets support first)<input class="input" type="number" name="ss_rank" min="1" max="99" value="${p.ss_rank ?? ''}"></label>
        <label class="f">Day shift from${t('day_start', p.day_start)}</label><label class="f">Day shift to${t('day_end', p.day_end)}</label>
        <label class="f">Evening shift from${t('eve_start', p.eve_start)}</label><label class="f">Evening shift to${t('eve_end', p.eve_end)}</label>
        <div class="muted full">Leave the shift times empty to use the times on the Rules page.</div></div></div>
      <div class="card"><div class="card-h"><h2>Opening hours</h2></div><div class="tbl-wrap"><table class="t"><thead><tr><th>Day</th><th>Opens</th><th>Closes</th><th>Closed all day</th><th>Busy rank (1 = busiest)</th></tr></thead><tbody>
        ${p.days.map((d) => `<tr><td>${SF_DAY[d]}</td><td><input class="input" type="time" data-h="${d}.open" value="${esc(p.hours[d]?.open || '')}"></td><td><input class="input" type="time" data-h="${d}.close" value="${esc(p.hours[d]?.close || '')}"></td><td><input type="checkbox" data-h="${d}.closed" ${p.hours[d]?.closed ? 'checked' : ''}></td>
          <td><select class="input" data-b="${d}"><option value="">—</option>${[1, 2, 3, 4, 5, 6, 7].map((n) => `<option ${p.busy[d] === n ? 'selected' : ''}>${n}</option>`).join('')}</select></td></tr>`).join('')}</tbody></table></div>
        <div class="card-b muted">A closing time after midnight is fine (for example 01:00).</div></div>
      <div class="card"><div class="card-h"><h2>People needed on each shift</h2></div><div class="tbl-wrap"><table class="t"><thead><tr><th>Job</th><th>Day shift</th><th>Evening shift</th></tr></thead><tbody>
        ${p.need_roles.map((r) => `<tr><td>${SF_NEED[r]}</td>${['day', 'eve'].map((s) => `<td><input class="input" type="number" min="0" max="40" style="max-width:110px" data-n="${r}_${s}" value="${p.needs[`${r}_${s}`] ?? ''}"></td>`).join('')}</tr>`).join('')}</tbody></table></div>
        <div class="card-b muted">Empty means not recorded. 0 means nobody is needed.</div></div>
      <div class="card card-b"><label class="f">Note<textarea class="input" name="note" rows="2" maxlength="1000">${esc(p.note || '')}</textarea></label>
        <div class="row" style="justify-content:flex-end;margin-top:12px"><button class="btn primary">Save</button></div></div></form>`;
  const form = $('#spf', main);
  form.oninput = () => { state.dirty = true; };
  form.onsubmit = (e) => {
    e.preventDefault();
    const body = { ...Object.fromEntries(new FormData(form)), hours: {}, needs: {}, busy: {} };
    for (const el of $$('[data-h]', form)) { const [d, k] = el.dataset.h.split('.'); body.hours[d] = body.hours[d] || {}; body.hours[d][k] = k === 'closed' ? el.checked : el.value; }
    for (const el of $$('[data-n]', form)) body.needs[el.dataset.n] = el.value;
    for (const el of $$('[data-b]', form)) body.busy[el.dataset.b] = el.value;
    busy(e.submitter, async () => { await api('PUT', '/api/staff/place?' + qs({ ref: p.ref }), body); state.dirty = false; toast('Saved'); location.hash = '#/staff/places'; });
  };
}

async function StaffRules(main) {
  const r = await GET('/api/staff/rules'), v = r.rules, open = r.items.filter((i) => i.status === 'OPEN'), done = r.items.filter((i) => i.status === 'DONE');
  const sel = (name, opts) => `<select class="input" name="${name}">${opt('', 'Not recorded', v[name] || '')}${opts.map(([k, l]) => opt(k, l, v[name] || '')).join('')}</select>`;
  const t = (n) => `<input class="input" type="time" name="${n}" value="${esc(v[n] || '')}">`, ta = (n, ph) => `<textarea class="input" name="${n}" rows="3" maxlength="3000" placeholder="${ph}">${esc(v[n] || '')}</textarea>`;
  main.innerHTML = head('Scheduling rules', 'The rules every schedule must follow, and the questions still waiting for a decision', '') + stNav('#/staff/rules') + `<div class="stack">
    <div class="card"><div class="card-h"><h2><span>Waiting for the owner</span> · <span data-noi18n>${open.length}</span></h2><button class="btn sm no-print" id="qadd">Add a question</button></div>
      ${open.length ? `<div class="tbl-wrap"><table class="t"><tbody>${open.map((i) => `<tr><td data-noi18n style="white-space:pre-wrap">${esc(i.text)}</td><td class="muted" style="white-space:nowrap">${fmtDate(i.created_at.slice(0, 10))}</td><td style="text-align:end"><button class="btn sm no-print" data-ans="${i.id}">Record the decision</button></td></tr>`).join('')}</tbody></table></div>` : '<div class="empty">Nothing is waiting.</div>'}
      ${done.length ? `<details class="card-b"><summary><span>Decided</span> · <span data-noi18n>${done.length}</span></summary><div class="tbl-wrap"><table class="t"><tbody>${done.map((i) => `<tr><td data-noi18n style="white-space:pre-wrap">${esc(i.text)}<div class="muted">→ ${esc(i.answer || '')}</div></td><td class="muted" style="white-space:nowrap">${fmtTime(i.closed_at)} · ${esc(i.closed_by_name || '')}</td><td style="text-align:end"><button class="btn sm no-print" data-reopen="${i.id}">Reopen</button></td></tr>`).join('')}</tbody></table></div></details>` : ''}</div>
    <form class="stack" id="srf">
      <div class="card card-b"><div class="form-grid">
        <label class="f">Days off per week<input class="input" type="number" name="off_per_week" min="0" max="7" value="${v.off_per_week ?? ''}"></label>
        <label class="f">Minimum rest between shifts (hours)<input class="input" type="number" name="min_rest_hours" min="0" max="24" value="${v.min_rest_hours ?? ''}"></label>
        <label class="f">Most days in a row<input class="input" type="number" name="max_days_in_row" min="1" max="31" value="${v.max_days_in_row ?? ''}"></label>
        <label class="f">Day shift the day before a day off${sel('day_before_off', [['NO', 'Not allowed'], ['YES', 'Allowed']])}</label>
        <label class="f">Share the day shift fairly${sel('fair_day', [['YES', 'Yes'], ['STRICT', 'Yes, never the same weekday twice or two in a row'], ['NO', 'No']])}</label>
        <label class="f">Two shifts in one day${sel('double', [['NO', 'Never'], ['SAME', 'Only at the same branch'], ['YES', 'Allowed']])}</label>
        <label class="f">Kitchen workers as cashier${sel('kw_cashier', [['NO', 'Never'], ['NEED_SS', 'Yes, and the branch then needs support'], ['YES', 'Yes']])}</label>
        <div class="f full"><span>No days off on</span>${sfChips('no_off_days', Object.entries(SF_DAY), v.no_off_days)}</div></div></div>
      <div class="card"><div class="card-h"><h2>Usual shift times</h2></div><div class="card-b"><div class="form-grid">
        <label class="f">Day shift from${t('day_start')}</label><label class="f">Day shift to${t('day_end')}</label><label class="f">Evening shift from${t('eve_start')}</label><label class="f">Evening shift to${t('eve_end')}</label><label class="f">Full day from${t('full_start')}</label><label class="f">Full day to${t('full_end')}</label></div>
        <div class="muted" style="margin-top:8px">A workplace can have its own times on the Workplaces page.</div></div></div>
      <div class="card card-b"><div class="form-grid">
        <label class="f full">Who covers a day off, in order${ta('cover_order', 'Write the order')}</label>
        <label class="f full">Ramadan and holidays${ta('ramadan', 'Different hours or rules during Ramadan, Eid, National Day…')}</label>
        <label class="f full">Other rules${ta('other', 'Other rules the schedule must follow')}</label></div>
        <div class="row" style="justify-content:flex-end;margin-top:12px"><button class="btn primary">Save the rules</button></div></div></form></div>`;
  const form = $('#srf', main);
  form.oninput = () => { state.dirty = true; };
  form.onsubmit = (e) => { e.preventDefault(); const fd = new FormData(form), body = { ...Object.fromEntries(fd), no_off_days: fd.getAll('no_off_days') }; busy(e.submitter, async () => { await api('PUT', '/api/staff/rules', body); state.dirty = false; toast('Saved'); router(); }); };
  $('#qadd', main).onclick = async () => { const v2 = await formModal({ title: 'Add a question', fields: [{ name: 'text', label: 'What needs a decision?', type: 'textarea', required: true, full: true }], save: (v) => api('POST', '/api/staff/questions', v) }); if (v2) { toast('Saved'); router(); } };
  main.addEventListener('click', async (e) => {
    const a = e.target.dataset?.ans, ro = e.target.dataset?.reopen;
    if (a) { const v2 = await formModal({ title: 'Record the decision', fields: [{ name: 'answer', label: 'What was decided?', type: 'textarea', required: true, full: true }], note: '<div class="muted" style="margin-bottom:10px">This only records the decision. Change the facts or rules themselves on their own pages.</div>', save: (v2) => api('POST', '/api/staff/questions/' + a, v2) }); if (v2) { toast('Saved'); router(); } }
    if (ro) { try { await api('POST', '/api/staff/questions/' + ro, { reopen: true }); router(); } catch (err) { toast(err.message, true); } }
  });
}

async function StaffCheck(main) {
  const r = await GET('/api/staff/check'), s = r.summary;
  const why = (i) => { switch (i.kind) {
    case 'MISSING': return `<span>Not recorded yet</span>: ${i.missing.map((m) => `<span>${esc(m)}</span>`).join(SF_COMMA)}`;
    case 'OFF_ON_BLOCKED_DAY': return `<span>The day off is</span> <span>${SF_DAY[i.day]}</span><span>, a day the rules say nobody takes off.</span>`;
    case 'OFF_ALSO_CANNOT': return `<span>The day off is also listed as a day they cannot work</span> (<span>${SF_DAY[i.day]}</span>).`;
    case 'DAY_AT_EVENING_BRANCH': return '<span>Allowed a day or full-day shift, but the workplace has evening shifts only and no other branch is listed.</span>';
    case 'SUPPORT_NO_BRANCHES': return '<span>Support services, but no branches are listed for them.</span>';
    default: return '<span>Relief only, but no branches are listed for them.</span>'; } };
  main.innerHTML = head('Facts check', 'What is recorded so far, and what does not fit together. The system only points; it changes nothing.', exportBtns()) + stNav('#/staff/check') + `<div class="stack">
    <div class="tiles"><div class="card tile"><div class="v">${s.active}</div><div class="l">Working now</div></div><div class="card tile"><div class="v">${s.recorded}</div><div class="l">Have facts recorded</div></div><div class="card tile"><div class="v">${s.confirmed}</div><div class="l">Facts confirmed</div></div>
      <div class="card tile"><div class="v">${s.scheduled}</div><div class="l">On the schedule</div></div><div class="card tile"><div class="v">${s.not_recorded}</div><div class="l">No facts yet</div></div><a class="card tile" href="#/staff/rules"><div class="v">${s.open_questions}</div><div class="l">Questions waiting for the owner</div></a></div>
    <div class="card"><div class="card-h"><h2><span>People to look at</span> · <span data-noi18n>${r.items.length}</span></h2></div>${r.items.length ? `<div class="tbl-wrap"><table class="t"><thead><tr><th>Number</th><th>Name</th><th>Workplace</th><th>Why it is listed</th></tr></thead><tbody>
      ${r.items.map((i) => `<tr data-href="#/staff/${i.staff_id}" class="click"><td><b class="code" data-noi18n>${esc(i.staff_no)}</b></td><td data-noi18n>${esc(i.name)}</td><td data-noi18n>${esc(i.place || '')}</td><td>${why(i)}</td></tr>`).join('')}</tbody></table></div>` : '<div class="empty">Nothing to look at among the people on the schedule.</div>'}</div>
    <div class="card"><div class="card-h"><h2><span>Workplaces to look at</span> · <span data-noi18n>${r.places.length}</span></h2></div>${r.places.length ? `<div class="tbl-wrap"><table class="t"><tbody>
      ${r.places.map((p) => (p.kind === 'SAME_RANK' ? `<tr><td><span>The same support priority</span> <span data-noi18n>${p.rank}</span> <span>is given to</span> <span data-noi18n>${p.names.map(esc).join(', ')}</span></td></tr>` : `<tr data-href="#/staff/place?ref=${encodeURIComponent(p.ref)}" class="click"><td><b data-noi18n>${esc(p.label)}</b> — <span>Not recorded yet</span>: ${p.missing.map((m) => `<span>${esc(m)}</span>`).join(SF_COMMA)}</td></tr>`)).join('')}</tbody></table></div>` : '<div class="empty">Nothing to look at.</div>'}</div></div>`;
  clickRows(main);
  wireExport(main, 'facts-check', () => [{ name: 'People', header: ['Number', 'Name', 'Workplace', 'Why'], rows: r.items.map((i) => [i.staff_no, i.name, i.place || '', i.kind + (i.missing ? ': ' + i.missing.join(', ') : i.day ? ': ' + i.day : '')]) }]);
}

// Reads the staffing facts sheet folder in the browser and sorts its files: people, workplaces, rules, added people.
async function sfReadFiles(files) {
  const body = { people: [], extras: [], places: [], patterns: [], rules: null, open_items: [] }, skipped = [];
  for (const f of files) {
    if (!/\.json$/i.test(f.name)) continue;
    if (f.size > 2 * 1024 * 1024) { skipped.push(f.name); continue; }
    let d; try { d = JSON.parse(await f.text()); } catch { skipped.push(f.name); continue; }
    const base = f.name.replace(/\.json$/i, ''), dir = (f.webkitRelativePath || '').split('/').slice(-2, -1)[0] || '';
    if (!d || typeof d !== 'object') { skipped.push(f.name); continue; }
    if (Array.isArray(d)) { skipped.push(f.name); continue; }
    if (Array.isArray(d.open_items)) body.open_items.push(...d.open_items.filter((x) => typeof x === 'string'));
    if (Array.isArray(d.branches) && d.branches.every((b) => b && typeof b.name === 'string')) { body.patterns.push(...d.branches.filter((b) => typeof b.two === 'boolean').map((b) => ({ name: b.name, two: b.two }))); continue; }
    if (Array.isArray(d.open_items)) continue;
    const isRules = dir === 'rules' || 'off_per_week' in d || 'no_off_days' in d || 'cover_order' in d;
    const isPlace = dir === 'branches' || 'ss_rank' in d || Object.keys(d).some((k) => /^(busy_|need_|open_|close_|closed_)/.test(k));
    const isExtra = dir === 'extra' || ('no' in d && 'n' in d);
    if (isRules) body.rules = { ...(body.rules || {}), ...d }; else if (isExtra) body.extras.push(d); else if (isPlace) body.places.push({ name: base, data: d }); else body.people.push({ staff_no: base, data: d });
  }
  return { body, skipped };
}
async function StaffFactsImport(main) {
  let body = null, name = '', choices = {};
  main.innerHTML = head('Import staffing facts', 'Brings in what was collected in the staffing facts sheet. Only what the files contain is applied; everything else is left as it is.', '<a class="btn" href="#/staff/import">Back</a>') + stNav('#/staff/import') + `<div class="stack">
    <div class="card card-b"><div class="form-grid"><label class="f">The whole folder<input class="input" type="file" id="sfdir" webkitdirectory multiple></label><label class="f">Or choose files (.json)<input class="input" type="file" id="sffiles" accept=".json,application/json" multiple></label></div>
      <div class="muted" style="margin-top:8px">Choose the "staffing_facts_sheet" folder. A schedule file can be added too: it tells which branches have a day shift. The files stay on this computer until you press Import.</div></div>
    <div id="sfprev"></div></div>`;
  const box = $('#sfprev', main);
  const preview = async () => {
    let ev;
    try { ev = await api('POST', '/api/staff/facts/import', { ...body, file_name: name, choices }); } catch (e) { box.innerHTML = `<div class="note bad">${esc(e.message)}</div>`; return; }
    const s = ev.summary, rej = ev.people.filter((p) => p.outcome === 'REJECTED').concat(ev.extras.filter((p) => p.outcome === 'REJECTED')), ch = ev.people.filter((p) => p.changes && p.changes.length), noted = ev.people.filter((p) => p.notes && p.notes.length), nw = ev.extras.filter((p) => p.outcome === 'CREATED'), pl = ev.places.filter((p) => p.errors.length || (p.changes && p.changes.length));
    box.innerHTML = `<div class="stack">
      <div class="tiles"><div class="card tile"><div class="v">${s.people_changed}</div><div class="l">People whose facts change</div></div><div class="card tile"><div class="v">${s.people_same}</div><div class="l">No change</div></div><div class="card tile"><div class="v">${s.added}</div><div class="l">New people</div></div>
        <div class="card tile"><div class="v">${s.places_changed}</div><div class="l">Workplaces that change</div></div><div class="card tile"><div class="v">${s.rules_changed}</div><div class="l">Rules that change</div></div><div class="card tile"><div class="v">${s.people_rejected}</div><div class="l">Not imported</div></div></div>
      ${ev.unknown_places.length ? `<div class="card"><div class="card-h"><h2>Where do these workplaces belong?</h2></div><div class="card-b"><div class="muted" style="margin-bottom:10px">These names in the file do not match a branch in the system. Choose the branch, or say it is not a branch. The choice is remembered for next time.</div>
        <div class="form-grid">${ev.unknown_places.map((u) => `<label class="f"><span data-noi18n>${esc(u.name)}</span><select class="input sfpl" data-k="${esc(u.key)}"><option value="">Choose…</option><option value="0">Not a branch (keep the name)</option>${ev.branches.map((b) => `<option value="${b.id}">${esc(b.branch_name)}</option>`).join('')}</select></label>`).join('')}</div></div></div>` : ''}
      ${rej.length ? `<div class="card"><div class="card-h"><h2>Not imported</h2></div><div class="tbl-wrap"><table class="t"><tbody>${rej.map((p) => `<tr><td data-noi18n>${esc(p.staff_no || '')}</td><td>${p.errors.map(esc).join('<br>')}</td></tr>`).join('')}</tbody></table></div></div>` : ''}
      ${ev.rules_error ? `<div class="note bad">${ev.rules_error.map(esc).join('<br>')}</div>` : ''}
      ${nw.length ? `<div class="card"><div class="card-h"><h2>New people</h2></div><div class="tbl-wrap"><table class="t"><tbody>${nw.map((p) => `<tr><td data-noi18n>${esc(p.staff_no)}</td><td data-noi18n>${esc(p.name)}</td><td data-noi18n>${esc(p.place || '')}</td></tr>`).join('')}</tbody></table></div></div>` : ''}
      ${ch.length ? `<div class="card"><div class="card-h"><h2>People whose facts change</h2></div><div class="tbl-wrap"><table class="t"><thead><tr><th>Number</th><th>Name</th><th>What changes</th></tr></thead><tbody>${ch.map((p) => `<tr><td data-noi18n>${esc(p.staff_no)}</td><td data-noi18n>${esc(p.name || '')}</td><td>${sfChanges(p.changes)}${(p.notes || []).map((n) => `<div class="muted">${esc(n)}</div>`).join('')}${p.pending ? '<span class="badge b-SUBMITTED">To choose</span>' : ''}</td></tr>`).join('')}</tbody></table></div></div>` : ''}
      ${noted.filter((p) => !p.changes.length).length ? `<div class="card"><div class="card-h"><h2>Notes</h2></div><div class="tbl-wrap"><table class="t"><tbody>${noted.filter((p) => !p.changes.length).map((p) => `<tr><td data-noi18n>${esc(p.staff_no)}</td><td>${p.notes.map(esc).join('<br>')}</td></tr>`).join('')}</tbody></table></div></div>` : ''}
      ${pl.length ? `<div class="card"><div class="card-h"><h2>Workplaces that change</h2></div><div class="tbl-wrap"><table class="t"><tbody>${pl.map((p) => `<tr><td data-noi18n>${esc(p.name)}</td><td>${p.errors.length ? p.errors.map(esc).join('<br>') : sfChanges(p.changes)}</td></tr>`).join('')}</tbody></table></div></div>` : ''}
      ${ev.rules.length && !ev.rules_error ? `<div class="card"><div class="card-h"><h2>Rules that change</h2></div><div class="card-b">${sfChanges(ev.rules)}</div></div>` : ''}
      ${ev.items.length ? `<div class="card"><div class="card-h"><h2>Questions added to "Waiting for the owner"</h2></div><div class="tbl-wrap"><table class="t"><tbody>${ev.items.map((x) => `<tr><td data-noi18n>${esc(x)}</td></tr>`).join('')}</tbody></table></div></div>` : ''}
      <div class="row" style="justify-content:flex-end"><button class="btn primary" id="sfgo" ${ev.unknown_places.length || s.people_changed + s.added + s.places_changed + s.rules_changed + s.questions === 0 ? 'disabled' : ''}>Import</button></div></div>`;
    for (const sel of $$('.sfpl', box)) sel.onchange = () => { if (sel.value === '') delete choices[sel.dataset.k]; else choices[sel.dataset.k] = Number(sel.value); if ($$('.sfpl', box).every((x) => x.value !== '')) preview(); };
    $('#sfgo', box).onclick = (e) => busy(e.target, async () => {
      if (!(await modal({ title: 'Import these facts?', body: '<span>Everything shown above will be saved. People, workplaces and rules that are not in the files stay as they are.</span>', ok: 'Import' }))) return;
      await api('POST', '/api/staff/facts/import', { ...body, file_name: name, choices, confirm: true }); toast('Imported'); location.hash = '#/staff/check';
    });
  };
  const load = async (e) => {
    const files = [...e.target.files]; if (!files.length) return;
    box.innerHTML = '<div class="muted">Loading…</div>';
    const r = await sfReadFiles(files); body = r.body; choices = {};
    name = (files[0].webkitRelativePath || '').split('/')[0] || (files.length === 1 ? files[0].name : `${files.length} files`);
    if (r.skipped.length) toast(`${r.skipped.length} file(s) could not be read`, true);
    preview();
  };
  $('#sfdir', main).onchange = load; $('#sffiles', main).onchange = load;
}
