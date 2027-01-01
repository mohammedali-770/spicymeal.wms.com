'use strict';
/* SpicyMeal ERP — GR (Government Relations): the expiry board of every government paper, the GR to-do list and
   government fees. The GR officer keeps them; the administrator and HR read them; accounts post the fees to the
   books and the CFO reads them. The server checks every request (src/gov.js). Loaded after hr.js (uses its helpers). */

const isGro = () => state.me?.role === 'GR_OFFICER';
const grSeesTasks = () => ['GR_OFFICER', 'ADMIN', 'HR_MANAGER'].includes(state.me?.role);
const GR_TASK_ST = { OPEN: ['Open', 'b-SUBMITTED'], WAITING: ['Waiting for the government', 'b-REORDER'], DONE: ['Done', 'b-RECEIVED'], CANCELLED: ['Cancelled', 'b-DRAFT'] };
const grTaskBadge = (s) => `<span class="badge ${GR_TASK_ST[s]?.[1] || ''}">${GR_TASK_ST[s]?.[0] || esc(s)}</span>`;
const GR_FEE_ST = { RECORDED: ['Waiting for accounts', 'b-SUBMITTED'], POSTED: ['In the books', 'b-RECEIVED'], CANCELLED: ['Cancelled', 'b-DRAFT'] };
const grFeeBadge = (s) => `<span class="badge ${GR_FEE_ST[s]?.[1] || ''}">${GR_FEE_ST[s]?.[0] || esc(s)}</span>`;
const GR_SRC = { HR: 'Employee', MAINT: 'Licence / vehicle' };
const grLeft = (n) => (n < 0 ? `${-n} days ago` : n === 0 ? 'today' : `in ${n} days`);
async function grMeta(force) { if (!state.grmeta || force || state.grmetaRole !== state.me.role) { state.grmetaRole = state.me.role; state.grmeta = await GET('/api/gr/meta'); } return state.grmeta; } // the lists differ by role
const grCat = (c) => (LANG === 'ar' && c.name_ar ? c.name_ar : c.name_en);
const grWho = (r) => [r.staff_name || r.who, r.staff_no].filter(Boolean).map((x) => `<span data-noi18n>${esc(x)}</span>`).join(' · ');

// ───────────────────────── overview: the expiry board ─────────────────────────
async function GovHome(main, _p, query) {
  const [h, all] = await Promise.all([GET('/api/gr/home'), GET('/api/gr/board')]);
  const st = query.status || '', src = query.source || '';
  const list = all.filter((r) => (!st || r.status === st) && (!src || r.source === src));
  const tabs = [['', 'All'], ['EXPIRED', 'Expired'], ['EXPIRING', 'Expiring soon'], ['VALID', 'Valid']];
  const link = (o) => `#/${location.hash.startsWith('#/home') ? 'home' : 'gr'}?${qs({ status: st, source: src, ...o })}`;
  main.innerHTML = head('Government Relations', `<span>Today</span> ${fmtDate(h.today)} · <span>Iqamas, passports, health certificates, licences and vehicle papers in one list</span>`,
    (isGro() ? '<button class="btn primary" id="gradd">Add licence or certificate</button>' : '') + exportBtns(false)) + `<div class="stack">
    <div class="tiles">
      ${hrTile(h.expired, 'Expired', link({ status: 'EXPIRED' }), h.expired)}
      ${hrTile(h.expiring_30, 'Expiring in 30 days', link({ status: 'EXPIRING' }), h.expiring_30)}
      ${hrTile(h.open_tasks, 'Open GR tasks', '#/gr/tasks')}
      ${hrTile(h.overdue_tasks, 'Overdue GR tasks', '#/gr/tasks', h.overdue_tasks)}
      ${hrTile(sar(h.fees_month_h), 'Government fees this month (SAR)', '#/gr/fees')}
      ${hrTile(h.fees_to_post, 'Fees waiting for accounts', '#/gr/fees?status=RECORDED')}
    </div>
    <div class="seg no-print">${tabs.map(([v, l]) => `<a href="${link({ status: v })}" class="${v === st ? 'on' : ''}">${l} <span class="muted">${v ? all.filter((r) => r.status === v).length : all.length}</span></a>`).join('')}</div>
    <div class="seg no-print">${[['', 'Everything'], ['HR', 'Employees'], ['MAINT', 'Licences & vehicles']].map(([v, l]) => `<a href="${link({ source: v })}" class="${v === src ? 'on' : ''}">${l}</a>`).join('')}</div>
    ${hrCard('Papers that expire', hrTable(['Paper', 'Whose', 'Where', 'Number', 'Status', 'Expires', 'GR task', ''], list.map((r) => `<tr>
      <td><b>${esc(r.title || r.label)}</b>${r.title ? `<div class="muted">${esc(r.label)}</div>` : `<div class="muted">${GR_SRC[r.source]}</div>`}</td>
      <td>${r.source === 'HR' ? `<a href="#/hr/people/${r.staff_id}" data-noi18n>${esc(r.who)}</a><div class="muted" data-noi18n>${esc(r.staff_no || '')}</div>` : r.who ? `<span data-noi18n>${esc(r.who)}</span>` : '—'}</td>
      <td>${esc(r.place || '—')}</td><td class="code" data-noi18n>${esc(r.reference || '—')}</td><td>${docBadge(r.status)}</td>
      <td class="${r.status === 'EXPIRED' ? 'neg' : ''}"><b>${fmtDate(r.expires_on)}</b><div class="muted">${grLeft(r.days_left)}</div></td>
      <td>${r.task_id ? `<a href="#/gr/tasks/${r.task_id}" data-noi18n>${esc(r.task_number)}</a>` : isGro() ? `<button class="btn sm" data-task="${r.source}:${r.id}">Start task</button>` : '—'}</td>
      <td>${isGro() && r.source === 'MAINT' ? `<div class="row"><button class="btn sm" data-renew="${r.id}">Renewed</button><button class="btn sm ghost" data-edit="${r.id}">Edit</button></div>` : ''}</td></tr>`),
      'No government papers with an expiry date yet. Employee papers are added in HR; licences and vehicle papers here or in Maintenance.'))}
    <div class="note">Employee papers (Iqama, ID, passport, health certificate, driving licence) are kept in each employee's file in HR. Licences, certificates and vehicle papers are the same list Maintenance sees.</div></div>`;
  wireExport(main, `gr-expiry-${h.today}`, () => [{ name: 'Expiry', header: ['Paper', 'Type', 'Whose', 'Number', 'Where', 'Number / reference', 'Expires', 'Days left', 'Status', 'GR task'],
    rows: list.map((r) => [r.title || r.label, r.label, r.who || '', r.staff_no || '', r.place || '', r.reference || '', r.expires_on, r.days_left, DOC_STATE[r.status]?.[0] || r.status, r.task_number || '']) }]);
  if (!isGro()) return;
  const m = await grMeta();
  const edit = async (d) => {
    const v = await formModal({ title: d ? `Edit: ${d.title}` : 'Add licence or certificate', ok: 'Save', fields: [
      { name: 'doc_type', label: 'Type', value: d?.kind || m.doc_types[0], options: [...new Set([...m.doc_types, ...(d ? [d.kind] : [])])].map((t) => [t, t]) },
      { name: 'title', label: 'Name', value: d?.title, placeholder: 'e.g. Jish Baladiya license' },
      { name: 'location_type', label: 'Where', value: d?.location_type || 'BRANCH', options: Object.entries(LOC_LABEL) },
      { name: 'branch_id', label: 'Branch (if Where = Branch)', value: d?.branch_id, options: [['', '—'], ...m.branches.map((b) => [b.id, b.branch_name])] },
      { name: 'asset_id', label: 'Vehicle / equipment (optional)', value: d?.asset_id, options: [['', '—'], ...m.assets.map((a) => [a.id, assetLabel(a)])] },
      { name: 'reference_no', label: 'Reference / license no.', value: d?.reference },
      { name: 'issued_on', label: 'Issued on', type: 'date', value: d?.issued_on },
      { name: 'expires_on', label: 'Expires on', type: 'date', value: d?.expires_on, required: true },
      { name: 'remind_days', label: 'Warn … days before', type: 'number', value: d?.remind_days ?? 30, attrs: 'min="0" max="365"' },
      { name: 'notes', label: 'Notes', type: 'textarea', value: d?.notes, full: true },
    ], save: (v) => api(d ? 'PUT' : 'POST', '/api/gr/documents' + (d ? '/' + d.id : ''), v) });
    if (v) { toast('Saved'); router(); }
  };
  $('#gradd', main).onclick = () => edit(null);
  main.addEventListener('click', async (e) => {
    const t = e.target.dataset;
    if (t.task) {
      const [source, rid] = t.task.split(':');
      const r = all.find((x) => x.source === source && String(x.id) === rid);
      const v = await formModal({ title: `Start task: ${r.title || r.label}`, ok: 'Start task', fields: [
        { name: 'due_date', label: 'Due', type: 'date', value: r.expires_on > h.today ? r.expires_on : h.today, required: true },
        { name: 'gov_ref', label: 'Government transaction no. (optional)' },
        { name: 'notes', label: 'Notes', type: 'textarea', full: true }],
        save: async (v) => { const made = await api('POST', '/api/gr/tasks', { ...v, [source === 'HR' ? 'hr_document_id' : 'maint_document_id']: r.id }); location.hash = '#/gr/tasks/' + made.id; } });
      if (v) toast('Task started');
      return;
    }
    const d = all.find((x) => x.source === 'MAINT' && String(x.id) === (t.edit || t.renew));
    if (!d) return;
    if (t.edit) edit(d);
    if (t.renew) {
      const v = await formModal({ title: `Renewed: ${d.title}`, ok: 'Save renewal', note: `<p>Current expiry ${fmtDate(d.expires_on)}.</p>`, fields: [
        { name: 'expires_on', label: 'New expiry date', type: 'date', required: true }, { name: 'reference_no', label: 'New reference no. (optional)', value: '' },
        { name: 'issued_on', label: 'Issued on', type: 'date', value: h.today }, { name: 'note', label: 'Note', full: true }],
        save: (v) => api('POST', `/api/gr/documents/${d.id}/renew`, v) });
      if (v) { toast('Renewal saved'); router(); }
    }
  });
}

// ───────────────────────── the GR to-do list ─────────────────────────
function grTaskFields(m, t = {}) {
  return [
    { name: 'kind', label: 'What', value: t.kind || 'IQAMA_RENEWAL', options: m.kinds.map((k) => [k.code, k.label]) },
    { name: 'staff_id', label: 'Employee (for employee work)', value: t.staff_id, options: [['', '—'], ...m.staff.map((s) => [s.id, `${s.name} · ${s.staff_no}${s.place ? ` · ${s.place}` : ''}`])] },
    { name: 'branch_id', label: 'Branch (optional)', value: t.branch_id, options: [['', '—'], ...m.branches.map((b) => [b.id, b.branch_name])] },
    { name: 'title', label: 'Title (optional)', value: t.title, placeholder: 'Filled in from what and who when left empty' },
    { name: 'due_date', label: 'Due', type: 'date', value: t.due_date || state.me.today, required: true },
    { name: 'return_by', label: 'Must be back by (exit re-entry)', type: 'date', value: t.return_by },
    { name: 'gov_ref', label: 'Government transaction no.', value: t.gov_ref },
    { name: 'notes', label: 'Notes', type: 'textarea', value: t.notes, full: true },
  ];
}
async function GovTasks(main, _p, query) {
  const st = query.status || '';
  const [list, m] = await Promise.all([GET('/api/gr/tasks?' + qs({ status: st })), grMeta()]);
  const tabs = [['', 'Open'], ['DONE', 'Done'], ['CANCELLED', 'Cancelled'], ['ALL', 'All']];
  main.innerHTML = head('GR Tasks', 'Renewals, visas and other government work, each with a due date', (isGro() ? '<button class="btn primary" id="gtadd">New task</button>' : '') + exportBtns(false)) + `<div class="stack">
    <div class="seg no-print">${tabs.map(([v, l]) => `<a href="#/gr/tasks?${qs({ status: v })}" class="${v === st ? 'on' : ''}">${l}</a>`).join('')}</div>
    ${hrCard('Tasks', hrTable(['Number', 'What', 'For', 'Due', 'Status', 'Government no.', 'Fees (SAR)'], list.map((t) => `<tr class="click" data-href="#/gr/tasks/${t.id}">
      <td class="code" style="white-space:nowrap" data-noi18n>${esc(t.number)}</td><td><b>${esc(t.title)}</b><div class="muted">${esc(t.kind_label)}</div></td>
      <td>${grWho(t) || ''}${t.branch_name ? `<div class="muted">${esc(t.branch_name)}</div>` : ''}</td>
      <td class="${t.overdue ? 'neg' : ''}"><b>${fmtDate(t.due_date)}</b>${['OPEN', 'WAITING'].includes(t.status) ? `<div class="muted">${grLeft(t.days_left)}</div>` : ''}${t.return_by ? `<div class="muted ${t.late_return ? 'neg' : ''}"><span>Back by</span> ${fmtDate(t.return_by)}</div>` : ''}</td>
      <td>${grTaskBadge(t.status)}</td><td class="code" data-noi18n>${esc(t.gov_ref || '—')}</td><td class="num">${t.fees_h ? sar(t.fees_h) : '—'}</td></tr>`), 'No tasks here.'))}</div>`;
  clickRows(main);
  wireExport(main, `gr-tasks-${state.me.today}`, () => [{ name: 'GR tasks', header: ['Number', 'What', 'Title', 'Employee', 'Employee no.', 'Branch', 'Due', 'Back by', 'Status', 'Government no.', 'Fees SAR'],
    rows: list.map((t) => [t.number, t.kind_label, t.title, t.staff_name || '', t.staff_no || '', t.branch_name || '', t.due_date, t.return_by || '', GR_TASK_ST[t.status]?.[0] || t.status, t.gov_ref || '', sarNum(t.fees_h)]) }]);
  if (!isGro()) return;
  $('#gtadd', main).onclick = async () => {
    await formModal({ title: 'New GR task', ok: 'Add task', fields: grTaskFields(m),
      save: async (v) => { const made = await api('POST', '/api/gr/tasks', v); toast(`${made.number} added`); location.hash = '#/gr/tasks/' + made.id; } });
  };
}
async function GovTask(main, p) {
  const [t, m] = await Promise.all([GET('/api/gr/tasks/' + p.id), grMeta()]);
  const open = ['OPEN', 'WAITING'].includes(t.status);
  main.innerHTML = head(`<span data-noi18n>${esc(t.number)}</span> · ${esc(t.title)}`, esc(t.kind_label), '<a class="btn" href="#/gr/tasks">Back to tasks</a>' + (isGro() && open
    ? `<button class="btn" id="gtedit">Edit</button><button class="btn" id="gtwait">${t.status === 'WAITING' ? 'Back to open' : 'Waiting for the government'}</button><button class="btn" id="gtfee">Record a fee</button><button class="btn primary" id="gtdone">Done</button><button class="btn ghost" id="gtcancel">Cancel task</button>` : '')) + `<div class="stack">
    <div class="card card-b"><div class="form-grid">${hrKv('Status', grTaskBadge(t.status))}${hrKv('Due', `<span class="${t.overdue ? 'neg' : ''}">${fmtDate(t.due_date)}</span>`)}
      ${hrKv('Employee', t.staff_id ? `<a href="#/hr/people/${t.staff_id}">${grWho(t)}</a>` : '')}${hrKv('Branch', esc(t.branch_name || ''))}
      ${t.kind === 'EXIT_REENTRY' ? hrKv('Must be back by', t.return_by ? `<span class="${t.late_return ? 'neg' : ''}">${fmtDate(t.return_by)}</span>` : '') : ''}
      ${hrKv('Government transaction no.', t.gov_ref ? `<span data-noi18n>${esc(t.gov_ref)}</span>` : '')}${hrKv('Notes', t.notes ? `<span data-noi18n>${esc(t.notes)}</span>` : '')}
      ${hrKv('Started by', `<span data-noi18n>${esc(t.created_by_name || '')}</span> · ${fmtTime(t.created_at)}`)}
      ${t.closed_at ? hrKv(t.status === 'DONE' ? 'Done' : 'Cancelled', `<span data-noi18n>${esc(t.closed_by_name || '')}</span> · ${fmtTime(t.closed_at)}${t.close_note ? `<div data-noi18n>${esc(t.close_note)}</div>` : ''}`) : ''}</div></div>
    ${hrCard('Fees', hrTable(['Code', 'Date', 'Type', 'For', 'Amount (SAR)', 'Status'], t.fees.map((f) => `<tr><td class="code" style="white-space:nowrap" data-noi18n>${esc(f.code)}</td><td>${fmtDate(f.fee_date)}</td><td>${esc(LANG === 'ar' && f.category_ar ? f.category_ar : f.category)}</td>
      <td data-noi18n>${esc(f.description)}</td><td class="num">${sar(f.amount_h)}</td><td>${grFeeBadge(f.status)}</td></tr>`), 'No fees recorded for this task.'))}
    ${hrCard('History', hrTable(['When', 'Who', 'What'], t.history.map((x) => `<tr><td>${fmtTime(x.at)}</td><td data-noi18n>${esc(x.by_name || '')}</td><td data-noi18n>${esc(x.summary)}</td></tr>`)))}</div>`;
  if (!isGro() || !open) return;
  $('#gtedit', main).onclick = async () => {
    const v = await formModal({ title: `Edit: ${t.number}`, ok: 'Save', fields: grTaskFields(m, t), save: (v) => api('PUT', `/api/gr/tasks/${t.id}`, v) });
    if (v) { toast('Saved'); router(); }
  };
  $('#gtwait', main).onclick = async () => { try { await api('PUT', `/api/gr/tasks/${t.id}`, { status: t.status === 'WAITING' ? 'OPEN' : 'WAITING' }); router(); } catch (e) { toast(e.message, true); } };
  $('#gtfee', main).onclick = () => grFeeForm(m, t);
  $('#gtdone', main).onclick = async () => {
    const v = await formModal({ title: `Done: ${t.title}`, ok: 'Mark done', note: t.maint_document_id ? '<p>Give the new expiry date and the licence is renewed in the list.</p>' : t.staff_id ? '<p>HR is told, to add the new copy to the employee file.</p>' : '', fields: [
      ...(t.maint_document_id ? [{ name: 'new_expiry', label: 'New expiry date', type: 'date' }, { name: 'new_reference', label: 'New reference no. (optional)' }] : []),
      { name: 'note', label: 'Note', full: true }], save: (v) => api('POST', `/api/gr/tasks/${t.id}/done`, v) });
    if (v) { toast('Task done'); router(); }
  };
  $('#gtcancel', main).onclick = async () => {
    const v = await formModal({ title: `Cancel task: ${t.number}`, ok: 'Cancel task', fields: [{ name: 'reason', label: 'Why', required: true, full: true }], save: (v) => api('POST', `/api/gr/tasks/${t.id}/cancel`, v) });
    if (v) { toast('Task cancelled'); router(); }
  };
}

// ───────────────────────── government fees ─────────────────────────
async function grFeeForm(m, task = null) {
  if (!m.categories.length) { toast('There is no Government expense category. The administrator can add it in Expense Categories.', true); return; }
  const v = await formModal({ title: task ? `Record a fee: ${task.number}` : 'Record a government fee', ok: 'Record fee', fields: [
    { name: 'category_id', label: 'Type', options: m.categories.map((c) => [c.id, grCat(c)]) },
    { name: 'amount', label: 'Amount (SAR)', required: true, attrs: 'inputmode="decimal"' },
    { name: 'fee_date', label: 'Paid on', type: 'date', value: state.me.today, required: true },
    { name: 'receipt_no', label: 'SADAD / receipt no.' },
    { name: 'branch_id', label: 'Branch (optional)', value: task?.branch_id, options: [['', '—'], ...m.branches.map((b) => [b.id, b.branch_name])] },
    { name: 'description', label: 'What it was for', required: true, full: true, value: task ? task.title : '' }],
    save: (v) => api('POST', '/api/gr/fees', { ...v, task_id: task?.id }) });
  if (v) { toast('Fee recorded. Accounts are told.'); router(); }
}
async function GovFees(main, _p, query) {
  const [r, m] = await Promise.all([GET('/api/gr/fees?' + qs({ status: query.status || '', from: query.from || '', to: query.to || '' })), grMeta()]);
  const acc = state.me.role === 'ACCOUNTANT';
  main.innerHTML = head('Government Fees', 'Qiwa, Muqeem, Balady and other government fees paid by GR', (isGro() ? '<button class="btn primary" id="gfadd">Record a fee</button>' : '') + exportBtns()) + `<div class="stack">
    ${filterForm('gff', `<label class="f">Status<select class="input" name="status">${opt('', 'All', query.status)}${Object.entries(GR_FEE_ST).map(([k, [l]]) => opt(k, l, query.status)).join('')}</select></label>
      <label class="f">From<input class="input" type="date" name="from" value="${esc(query.from || '')}"></label><label class="f">To<input class="input" type="date" name="to" value="${esc(query.to || '')}"></label>`)}
    ${r.totals.length ? `<div class="tiles">${r.totals.map((x) => hrTile(sar(x.amount_h), esc(LANG === 'ar' && x.category_ar ? x.category_ar : x.category), '#/gr/fees')).join('')}</div>` : ''}
    ${hrCard('Fees', hrTable(['Code', 'Paid on', 'Type', 'What for', 'Branch', 'Receipt no.', 'GR task', 'Amount (SAR)', 'Status', ''], r.rows.map((f) => `<tr>
      <td class="code" style="white-space:nowrap" data-noi18n>${esc(f.code)}</td><td>${fmtDate(f.fee_date)}</td><td>${esc(LANG === 'ar' && f.category_ar ? f.category_ar : f.category)}</td><td data-noi18n>${esc(f.description)}</td>
      <td>${esc(f.branch_name || '—')}</td><td class="code" style="white-space:nowrap" data-noi18n>${esc(f.receipt_no || '—')}</td><td>${f.task_id ? (grSeesTasks() ? `<a href="#/gr/tasks/${f.task_id}" data-noi18n>${esc(f.task_number)}</a>` : `<span data-noi18n>${esc(f.task_number)}</span>`) : '—'}</td>
      <td class="num">${sar(f.amount_h)}</td><td>${grFeeBadge(f.status)}${f.status === 'POSTED' && f.account_name ? `<div class="muted">${esc(LANG === 'ar' && f.account_name_ar ? f.account_name_ar : f.account_name)}</div>` : ''}${f.cancel_reason ? `<div class="muted" data-noi18n>${esc(f.cancel_reason)}</div>` : ''}</td>
      <td><div class="row">${f.status === 'RECORDED' && acc ? `<button class="btn sm primary" data-post="${f.id}">Post to the books</button>` : ''}${f.status === 'RECORDED' && (acc || isGro()) ? `<button class="btn sm ghost" data-cancel="${f.id}">Cancel</button>` : ''}</div></td></tr>`), 'No government fees here.'))}</div>`;
  onFilter(main, 'gff', '#/gr/fees');
  wireExport(main, `government-fees-${state.me.today}`, () => [{ name: 'Government fees', header: ['Code', 'Paid on', 'Type', 'What for', 'Branch', 'Receipt no.', 'GR task', 'Amount SAR', 'Status'],
    rows: r.rows.map((f) => [f.code, f.fee_date, f.category, f.description, f.branch_name || '', f.receipt_no || '', f.task_number || '', sarNum(f.amount_h), GR_FEE_ST[f.status]?.[0] || f.status]) }]);
  if (isGro()) $('#gfadd', main).onclick = () => grFeeForm(m);
  main.addEventListener('click', async (e) => {
    const t = e.target.dataset;
    const f = r.rows.find((x) => String(x.id) === (t.post || t.cancel));
    if (!f) return;
    if (t.post) {
      const v = await formModal({ title: `Post to the books: ${f.code}`, ok: 'Post to the books', note: `<p><b data-noi18n>SAR ${sar(f.amount_h)}</b> · <span data-noi18n>${esc(f.description)}</span></p><p>The fee is booked as a government expense, paid from the account you choose.</p>`, fields: [
        { name: 'account_id', label: 'Paid from (bank or cash)', required: true, options: [['', '—'], ...(m.pay_accounts || []).map((a) => [a.id, `${a.code} · ${LANG === 'ar' && a.name_ar ? a.name_ar : a.name_en}`])] }],
        save: (v) => api('POST', `/api/gr/fees/${f.id}/post`, v) });
      if (v) { toast('Posted to the books'); router(); }
    }
    if (t.cancel) {
      const v = await formModal({ title: `Cancel fee: ${f.code}`, ok: 'Cancel fee', fields: [{ name: 'reason', label: 'Why', required: true, full: true }], save: (v) => api('POST', `/api/gr/fees/${f.id}/cancel`, v) });
      if (v) { toast('Fee cancelled'); router(); }
    }
  });
}

// ───────────────────────── menus and screens ─────────────────────────
const GR_SCREENS = ['gr', 'gr/tasks', 'gr/fees'];
function grNav(me) {
  if (me.role === 'GR_OFFICER') return [['#/gr', 'Government Relations', 'file'], ['#/gr/tasks', 'GR Tasks', 'check'], ['#/gr/fees', 'Government Fees', 'money']];
  if (['ADMIN', 'HR_MANAGER', 'GENERAL_MANAGER'].includes(me.role)) return [['#/gr', 'Government Relations', 'file'], ['#/gr/tasks', 'GR Tasks', 'check'], ['#/gr/fees', 'Government Fees', 'money']];
  if (['ACCOUNTANT', 'CFO'].includes(me.role)) return [['#/gr/fees', 'Government Fees', 'money']];
  return [];
}
/** The GR screens this person may open. The server still checks every request. */
function grRoutes(me) {
  if (me.role === 'GR_OFFICER') return { home: GovHome, gr: GovHome, 'gr/tasks': GovTasks, 'gr/tasks/:id': GovTask, 'gr/fees': GovFees };
  if (['ADMIN', 'HR_MANAGER', 'GENERAL_MANAGER'].includes(me.role)) return { gr: GovHome, 'gr/tasks': GovTasks, 'gr/tasks/:id': GovTask, 'gr/fees': GovFees };
  if (['ACCOUNTANT', 'CFO'].includes(me.role)) return { 'gr/fees': GovFees };
  return {};
}
/** Which menu entry lights up on a GR screen: the longest entry the address starts with. */
function grIsOn(path, href, nav) {
  const best = nav.map((n) => n[0]).filter((h) => h.startsWith('#/gr') && ('#/' + path === h || ('#/' + path).startsWith(h + '/'))).sort((a, b) => b.length - a.length)[0];
  return href === (best || '');
}
