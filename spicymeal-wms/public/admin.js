'use strict';
/* SpicyMeal ERP — administrator screens: users, branches, items, settings. */

const ADMIN_ROLES = [['BRANCH', 'Branch'], ['WAREHOUSE_MANAGER', 'Warehouse / Factory Manager'], ['ACCOUNTANT', 'Accountant'], ['CFO', 'CFO'],
  ['MAINT_SUPERVISOR', 'Maintenance Supervisor'], ['TECHNICIAN', 'Technician'], ['HR_MANAGER', 'HR Manager'], ['CASH_COLLECTOR', 'Cash Collector'], ['MARKETING', 'Marketing'], ['GR_OFFICER', 'GR Officer (government relations)'], ['CALL_CENTER', 'Call Centre'], ['GENERAL_MANAGER', 'General Manager (looks only)'], ['ADMIN', 'Administrator']];
const YES_NO = [['1', 'Yes'], ['0', 'No']];
const CUTOFF_DAYS = [['1', 'The day before delivery'], ['0', 'On the delivery day'], ['2', 'Two days before delivery']];
const cutoffText = (s) => (s.cutoff_time ? `${s.cutoff_time} · ${CUTOFF_DAYS.find((d) => Number(d[0]) === s.cutoff_days)[1].toLowerCase()}` : 'No cut-off');

// Shows a temporary password once, large enough to read out or copy.
function showTempPassword(title, r) {
  return modal({ title, ok: 'Done', cancel: null, body: `<p>Give these to the person. They will choose their own password when they first sign in.</p>
    <div class="summary" style="margin-top:10px"><div><div class="k">Username</div><div class="v code" data-noi18n style="font-size:18px">${esc(r.username)}</div></div>
    <div><div class="k">Temporary password</div><div class="v code" data-noi18n style="font-size:18px">${esc(r.temp_password)}</div></div></div>
    <p class="muted" style="margin-top:10px">This password is shown only now. If it is lost, use “Reset password”.</p>` });
}

async function AdminHome(main) {
  const h = await GET('/api/admin/home');
  const tile = (v, l, href, hot) => `<a class="card tile ${hot ? 'hot' : ''}" href="${href}"><div class="v">${v}</div><div class="l">${l}</div></a>`;
  main.innerHTML = head('Administration', 'Users, branches, items and settings', '<a class="btn primary" href="#/dashboard">Open the dashboard</a>') + `<div class="stack">
    <div class="tiles">
      ${tile(h.po_pending, 'Purchase orders waiting for your approval', '#/po', h.po_pending > 0)}
      ${tile(h.payments_waiting, 'Payments waiting for your approval', '#/requests?status=APPROVED', h.payments_waiting > 0)}
      ${tile(h.transfers_waiting, 'Stock requests waiting for your approval', '#/branch-stock?tab=transfers', h.transfers_waiting > 0)}
      ${tile(h.users, 'Active users', '#/users')}
      ${tile(h.waiting_password, 'Have not chosen a password yet', '#/users', h.waiting_password > 0)}
      ${tile(h.branches, 'Branches', '#/branches')}
      ${tile(h.items, 'Active items', '#/items')}
    </div>
    <div class="card card-b"><div class="row" style="justify-content:space-between"><div><div class="k">Order cut-off</div><div style="font-weight:600">${esc(cutoffText(h.settings))}</div></div>
      <a class="btn" href="#/settings">Change</a></div></div></div>`;
  clickRows(main);
}

// View as (src/viewas.js): not for an administrator (sees everything already) or a menu screen (has no pages).
const canView = (u) => u.active && !['ADMIN', 'SCREEN'].includes(u.role);

async function AdminUsers(main) {
  const [list, branches, srcs] = await Promise.all([GET('/api/admin/users'), GET('/api/admin/branches'), sources()]);
  const where = (u) => (u.branch_name ? esc(u.branch_name) : u.role === 'WAREHOUSE_MANAGER' ? esc(srcLabel(u.source_code, u.source_name)) : '<span class="muted">—</span>');
  const status = (u) => (!u.active ? '<span class="badge">Switched off</span>' : u.must_change_password ? '<span class="badge b-SUBMITTED">Has not chosen a password</span>' : '<span class="badge b-RECEIVED">Active</span>') + (u.demo ? ' <span class="badge">Demo</span>' : '');
  main.innerHTML = head('Users', 'Everyone who can sign in', '<button class="btn primary" id="uadd">Add user</button>') + `<div class="stack">
    <div class="card"><div class="card-h no-print"><input class="input grow" id="usearch" placeholder="Search name or username…" style="min-width:180px"></div>
    <div class="tbl-wrap"><table class="t"><thead><tr><th>Name</th><th>Username</th><th>Role</th><th>Branch / source</th><th>Status</th><th></th></tr></thead><tbody>
    ${list.map((u) => `<tr class="${u.active ? '' : 'dim'}" data-s="${esc((u.name + ' ' + u.username).toLowerCase())}"><td><b>${esc(u.name)}</b></td><td class="code" data-noi18n>${esc(u.username)}</td>
      <td>${esc(u.role === 'WAREHOUSE_MANAGER' ? 'Manager' : ROLE_LABEL[u.role] || u.role)}</td><td>${where(u)}</td><td>${status(u)}</td>
      <td style="white-space:nowrap"><button class="btn sm" data-edit="${u.id}">Edit</button> ${u.active ? `<button class="btn sm" data-reset="${u.id}">Reset password</button>` : ''}${u.has_authenticator ? ` <button class="btn sm" data-mfa="${u.id}">Reset authenticator</button>` : ''}${canView(u) ? ` <button class="btn sm" data-view="${u.id}">View as</button>` : ''}</td></tr>`).join('')}
    </tbody></table></div>
    <div class="card-b muted">Drivers are added by the warehouse manager under Drivers, and technicians by the maintenance supervisor. You can reset their passwords here.</div></div></div>`;
  $('#usearch', main).oninput = (e) => { const q = e.target.value.trim().toLowerCase(); $$('tbody tr', main).forEach((r) => { r.hidden = !!q && !r.dataset.s.includes(q); }); };
  $('#uadd', main).onclick = async () => {
    let made;
    const v = await formModal({ title: 'Add user', ok: 'Create user', note: '<p class="muted">A temporary password is created for you to hand over.</p><p class="muted">For a named head-office person, choose the role closest to their main job; anything else they need is given on the <a href="#/permissions">Permissions Tree</a>.</p>', fields: [
      { name: 'name', label: 'Name', required: true }, { name: 'username', label: 'Username', required: true, placeholder: 'e.g. ali', attrs: 'autocapitalize="none"' },
      { name: 'role', label: 'Role', options: ADMIN_ROLES, value: 'BRANCH' },
      { name: 'branch_id', label: 'Branch (for a branch user)', options: [['', '—'], ...branches.filter((b) => b.active).map((b) => [b.id, b.branch_name])] },
      { name: 'warehouse_id', label: 'Warehouse or factory (for a manager)', options: [['', '—'], ...srcs.map((s) => [s.id, srcLabel(s.code, s.name)])] }],
      save: async (v) => { made = await api('POST', '/api/admin/users', v); } });
    if (!v) return;
    await showTempPassword('User created', made); router();
  };
  main.addEventListener('click', async (e) => {
    const ed = e.target.dataset.edit, rs = e.target.dataset.reset, mf = e.target.dataset.mfa, vw = e.target.dataset.view;
    if (vw) {
      const u = list.find((x) => x.id === Number(vw));
      if (!await modal({ title: `View the ERP as ${u.name}?`, body: '<p>You see the applications and screens this user sees, on this device only. Nothing can be changed until you stop viewing.</p><p class="muted">Email, pay and personal files stay closed. The change log records when you start and stop.</p>', ok: 'View as this user' })) return;
      try { await api('POST', '/api/view-as', { user_id: u.id }); switchView('#/panel'); } catch (err) { toast(err.message, true); }
      return;
    }
    if (mf) {
      const u = list.find((x) => x.id === Number(mf));
      if (!await modal({ title: `Reset authenticator for ${u.name}?`, body: '<p>Use this when they lost their phone. They are signed out everywhere and scan a new QR code at their next sign-in.</p>', ok: 'Reset authenticator' })) return;
      try { await api('POST', `/api/admin/users/${u.id}/reset-authenticator`, {}); toast('Authenticator reset'); router(); } catch (err) { toast(err.message, true); }
    }
    if (ed) {
      const u = list.find((x) => x.id === Number(ed));
      const v = await formModal({ title: `Edit ${u.name}`, note: u.role === 'EMPLOYEE' ? '<p class="muted">A demo account sees and can message only other demo accounts, for example for an app store reviewer.</p>' : '', fields: [{ name: 'name', label: 'Name', value: u.name, required: true },
        { name: 'active', label: 'Can sign in', options: YES_NO, value: u.active ? '1' : '0' },
        ...(u.role === 'EMPLOYEE' ? [{ name: 'demo', label: 'Demo account', options: YES_NO, value: u.demo ? '1' : '0' }] : [])], save: (v) => api('PUT', '/api/admin/users/' + u.id, v) });
      if (v) { toast('Saved'); router(); }
    }
    if (rs) {
      const u = list.find((x) => x.id === Number(rs));
      if (!await modal({ title: `Reset password for ${u.name}?`, body: '<p>They are signed out everywhere and must use a new temporary password.</p>', ok: 'Reset password' })) return;
      try { const r = await api('POST', `/api/admin/users/${u.id}/reset-password`, {}); await showTempPassword('New temporary password', r); router(); } catch (err) { toast(err.message, true); }
    }
  });
}

async function AdminBranches(main) {
  const list = await GET('/api/admin/branches');
  main.innerHTML = head('Branches', 'Each branch has its own login for ordering and receiving', '<button class="btn primary" id="badd">Add branch</button>') + `<div class="stack">
    <div class="card"><div class="tbl-wrap"><table class="t"><thead><tr><th>Code</th><th>Branch</th><th>Login</th><th>Default driver</th><th class="num">Orders</th><th>Status</th><th></th></tr></thead><tbody>
    ${list.map((b) => `<tr class="${b.active ? '' : 'dim'}"><td class="code">${esc(b.branch_code)}</td><td><b>${esc(b.branch_name)}</b></td><td class="code" data-noi18n>${esc(b.usernames || '—')}</td>
      <td>${esc(b.default_driver_name || '—')}</td><td class="num">${n0(b.orders)}</td><td>${b.active ? '<span class="badge b-RECEIVED">Open</span>' : '<span class="badge">Closed</span>'}</td>
      <td><button class="btn sm" data-edit="${b.id}">Edit</button></td></tr>`).join('')}
    </tbody></table></div>
    <div class="card-b muted">The default driver and delivery order are set by the warehouse manager under Drivers &amp; Picking.</div></div></div>`;
  $('#badd', main).onclick = async () => {
    let r;
    const v = await formModal({ title: 'Add branch', ok: 'Create branch', note: '<p class="muted">A login for the branch is created with a temporary password.</p>',
      fields: [{ name: 'branch_name', label: 'Branch name', required: true, full: true }], save: async (v) => { r = await api('POST', '/api/admin/branches', v); } });
    if (!v) return;
    await showTempPassword(`Branch created (${r.branch_code})`, r); router();
  };
  main.addEventListener('click', async (e) => {
    const ed = e.target.dataset.edit; if (!ed) return;
    const b = list.find((x) => x.id === Number(ed));
    const v = await formModal({ title: `Edit ${b.branch_name}`, note: b.active ? '<p class="muted">Closing a branch switches off its logins. Its history is kept.</p>' : '',
      fields: [{ name: 'branch_name', label: 'Branch name', value: b.branch_name, required: true }, { name: 'active', label: 'Open', options: YES_NO, value: b.active ? '1' : '0' }],
      save: (v) => api('PUT', '/api/admin/branches/' + b.id, v) });
    if (v) { toast('Saved'); router(); }
  });
}

async function AdminItems(main, params, query) {
  const [list, srcs] = await Promise.all([GET('/api/admin/items'), sources()]);
  const src = Number(query.source) || srcs[0].id;
  const rows = list.filter((i) => i.warehouse_id === src);
  const cats = [...new Set(rows.map((i) => i.category))];
  const fields = (it) => [
    ...(it ? [] : [{ name: 'item_code', label: 'Code', required: true, placeholder: src === srcs[0].id ? 'e.g. W0090' : 'e.g. F0040', attrs: 'autocapitalize="characters"' }]),
    { name: 'item_name', label: 'English name', value: it?.item_name, required: true }, { name: 'item_name_ar', label: 'Arabic name', value: it?.item_name_ar, attrs: 'dir="rtl"' },
    { name: 'category', label: 'Category', options: cats.map((c) => [c, c]), value: it?.category || cats[0] }, { name: 'new_category', label: '…or a new category', placeholder: 'Leave empty to use the list' },
    { name: 'unit', label: 'Unit', value: it?.unit || 'unit', placeholder: 'carton, kg, bag…' },
    { name: 'barcode', label: 'Barcode on the carton (optional)', value: it?.barcode, placeholder: 'Scan or type it', attrs: 'dir="ltr" autocomplete="off"' },
    { name: 'orderable', label: 'Branches can order it', options: YES_NO, value: it ? String(it.orderable) : '1' },
    ...(it ? [{ name: 'active', label: 'In use', options: YES_NO, value: String(it.active) }] : [])];
  const saved = (msg, bad) => { state.items = null; toast(bad ? `${msg}. The picture could not be saved: ${bad}` : msg, !!bad); router(); };
  const clean = (v) => { if (v.new_category && v.new_category.trim()) v.category = v.new_category.trim(); delete v.new_category; return v; };
  main.innerHTML = head('Items', 'What the warehouse and the factory stock and supply', '<button class="btn primary" id="iadd">Add item</button>') + `<div class="stack">
    <div class="card"><div class="card-h no-print"><div class="seg">${srcs.map((s) => `<a class="${s.id === src ? 'on' : ''}" href="#/items?source=${s.id}">${esc(srcLabel(s.code, s.name))}</a>`).join('')}</div>
      <input class="input grow" id="isearch" placeholder="Search code or name…" style="min-width:180px"></div>
    <div class="tbl-wrap"><table class="t"><thead><tr><th>Code</th><th>Item</th><th>Category</th><th>Unit</th><th>Branches order it</th><th>Status</th><th></th></tr></thead><tbody>
    ${rows.map((i) => `<tr class="${i.active ? '' : 'dim'}" data-s="${esc((i.item_code + ' ' + i.item_name + ' ' + (i.item_name_ar || '')).toLowerCase())}"><td class="code">${esc(i.item_code)}</td><td>${itemCell(i)}</td>
      <td>${esc(i.category)}</td><td>${esc(i.unit)}</td><td>${i.orderable ? 'Yes' : '<span class="muted">No</span>'}</td><td>${i.active ? '<span class="badge b-RECEIVED">In use</span>' : '<span class="badge">Not in use</span>'}</td>
      <td><button class="btn sm" data-edit="${i.id}">Edit</button></td></tr>`).join('')}
    </tbody></table></div>
    <div class="card-b muted">An item’s code cannot be changed, and items are never deleted: switch one off instead so its history stays. Cost prices are set by accounts under Item Costs.</div></div></div>`;
  $('#isearch', main).oninput = (e) => { const q = e.target.value.trim().toLowerCase(); $$('tbody tr', main).forEach((r) => { r.hidden = !!q && !r.dataset.s.includes(q); }); };
  $('#iadd', main).onclick = async () => {
    const pic = itemPicField(null); let made, picErr = null;
    const v = await formModal({ title: `Add item — ${srcLabel(srcs.find((s) => s.id === src).code, '')}`, ok: 'Add item', fields: fields(null), note: pic.html, onOpen: pic.wire,
      save: async (v) => { made = await api('POST', '/api/admin/items', { ...clean({ ...v }), warehouse_id: src }); picErr = await pic.save(made.id).then(() => null, (e) => e.message); } }); // the item is in: a picture that fails is said, not retried as a second item
    if (v) saved('Item added', picErr);
  };
  main.addEventListener('click', async (e) => {
    const ed = e.target.dataset.edit; if (!ed) return;
    const it = rows.find((x) => x.id === Number(ed));
    const pic = itemPicField(it);
    const v = await formModal({ title: `Edit ${it.item_code}`, fields: fields(it), note: pic.html, onOpen: pic.wire,
      save: async (v) => { await api('PUT', '/api/admin/items/' + it.id, clean({ ...v })); await pic.save(it.id); } });
    if (v) saved('Saved');
  });
}

// LazyWait (the restaurant tills): the WMS signs in once with read-only access and renews it itself
const LW_BACK = { ok: 'LazyWait is connected', state: 'That sign-in link was already used or is not ours. Press Connect LazyWait again.',
  expired: 'The sign-in took longer than 10 minutes. Press Connect LazyWait again.', refused: 'The sign-in was cancelled in LazyWait',
  token: 'LazyWait did not accept the sign-in. Press Connect LazyWait again.', issuer: 'LazyWait did not accept the sign-in. Press Connect LazyWait again.',
  code: 'LazyWait did not accept the sign-in. Press Connect LazyWait again.', error: 'LazyWait could not be reached. Try again in a minute.' };
function lwConnectionCard(c) {
  const on = c.connected;
  return `<div class="card card-b stack" id="lwc" style="max-width:520px;margin-bottom:16px">
    <div><h3 style="margin:0 0 4px">LazyWait connection</h3><div class="muted">Till Sales, Sales Intelligence, Delivery Drivers and Customer insights read the restaurant sales from LazyWait. The WMS can only read: it asks LazyWait for read-only access and never changes anything there.</div></div>
    ${on ? `<div class="note"><span>${c.via === 'key' ? 'Connected with a fixed key on the server' : 'Connected'}</span>${c.connected_at ? ` <span data-noi18n>· ${esc(fmtTime(c.connected_at))}${c.connected_by ? ' · ' + esc(c.connected_by) : ''}</span>` : ''}</div>`
      : '<div class="note warn"><span>Not connected. Nothing new arrives from LazyWait until you connect it.</span></div>'}
    ${c.last_error ? `<div class="note warn" data-noi18n>${esc(c.last_error)}</div>` : ''}
    <div class="row"><div class="grow"></div>
      ${on && c.via === 'signin' ? '<button class="btn" id="lw-off" type="button">Disconnect</button>' : ''}
      ${c.via !== 'key' ? `<button class="btn primary" id="lw-on" type="button">${on ? 'Connect again' : 'Connect LazyWait'}</button>` : ''}</div></div>`;
}
function lwConnectionWire(main) {
  const onBtn = $('#lw-on', main), offBtn = $('#lw-off', main);
  if (onBtn) onBtn.onclick = () => busy(onBtn, async () => { const r = await api('POST', '/api/admin/lazywait/connect', {}); location.href = r.url; });
  if (offBtn) offBtn.onclick = async () => {
    if (!await modal({ title: 'Disconnect LazyWait?', body: 'Nothing new will arrive from LazyWait until you connect it again. What is already in the WMS stays.', ok: 'Disconnect', okClass: 'danger' })) return;
    busy(offBtn, async () => { await api('POST', '/api/admin/lazywait/disconnect', {}); toast('LazyWait disconnected'); router(); });
  };
}

// The jobs that run by themselves, and what went wrong in the last 7 days (src/problems.js).
function systemHealthCard(h) {
  const line = (label, ok, extra = '') => `<div class="row"><span>${label}</span><div class="grow"></div>${extra}<span class="badge ${ok ? 'b-RECEIVED' : 'b-REJECTED'}">${ok ? 'Working' : 'Not working'}</span></div>`;
  const when = (j) => (h.beats[j] ? `<span class="muted small" data-noi18n>${esc(fmtTime(h.beats[j]))}</span>` : '');
  const KIND = { JOB: 'Background job', SERVER: 'Server', SCREEN: 'Screen' };
  return `<div class="card card-b stack" id="syshealth" style="max-width:520px;margin-bottom:16px">
    <div><h3 style="margin:0 0 4px">System health</h3><div class="muted">The jobs that run by themselves, and anything that went wrong in the last 7 days.</div></div>
    ${line('Hourly jobs', h.hourly_jobs, when('hourly'))}${line('Jobs of every minute', h.minute_jobs, when('minute'))}
    ${h.problems.length ? `<div class="stack" style="gap:8px">${h.problems.map((p) => `<div class="note warn"><div class="row"><b>${KIND[p.kind]}</b><span data-noi18n dir="ltr">${esc(p.place)}</span></div>
      <div class="small" data-noi18n dir="ltr" style="overflow-wrap:anywhere">${esc(p.error)}</div><div class="muted small"><span data-noi18n>${n0(p.count)}×</span> · <span>Last time</span> <span data-noi18n>${esc(fmtTime(p.last_at))}</span></div></div>`).join('')}</div>`
      : '<div class="muted">Nothing went wrong in the last 7 days.</div>'}</div>`;
}
async function AdminSettings(main, _p, q = {}) {
  const [s, pu, pay, rc, lwc, sys] = await Promise.all([GET('/api/admin/settings'), GET('/api/admin/purchasing'), GET('/api/admin/payments'), GET('/api/recurring/options'), GET('/api/admin/lazywait'), GET('/api/admin/health')]);
  if (q.lw && LW_BACK[q.lw]) { toast(LW_BACK[q.lw], q.lw !== 'ok'); history.replaceState(null, '', '#/settings'); }
  main.innerHTML = head('Settings', 'Rules that apply to every branch', `<a class="btn" href="#/help-videos">${icon('video')} Teaching videos</a>`) + lwConnectionCard(lwc) + systemHealthCard(sys) + `<form class="card card-b stack" id="sf" style="max-width:520px">
    <div><h3 style="margin:0 0 4px">Order cut-off</h3><div class="muted">After this time, branches can no longer send or change an order for that delivery day. The warehouse can still adjust accepted quantities.</div></div>
    <label class="f">Ordering closes at (leave empty for no cut-off)<input class="input" type="time" name="cutoff_time" value="${esc(s.cutoff_time)}"></label>
    <label class="f">On which day<select class="input" name="cutoff_days">${CUTOFF_DAYS.map(([v, l]) => opt(v, l, String(s.cutoff_days))).join('')}</select></label>
    <div class="note">Example: 22:00 and “the day before delivery” means Wednesday’s order must be sent by Tuesday 22:00.</div>
    <button class="btn primary">Save settings</button></form>
  <form class="card card-b stack" id="pf2" style="max-width:520px;margin-top:16px">
    <div><h3 style="margin:0 0 4px">Purchase orders</h3><div class="muted">Orders to suppliers above the limit wait for your approval. Smaller ones are approved automatically.</div></div>
    <label class="f">Approval needed above (SAR)<input class="input" name="approval_limit" inputmode="decimal" value="${(pu.approval_limit_h / 100).toFixed(2)}" required></label>
    <div><h3 style="margin:8px 0 4px">Reorder suggestions</h3><div class="muted">Used to suggest what to order and how much.</div></div>
    <label class="f">Days a supplier takes to deliver<input class="input" name="lead_days" type="number" min="0" max="60" value="${pu.lead_days}" required></label>
    <label class="f">Days of stock to keep after a delivery<input class="input" name="cover_days" type="number" min="1" max="90" value="${pu.cover_days}" required></label>
    <button class="btn primary">Save purchasing settings</button></form>
  <form class="card card-b stack" id="pf3" style="max-width:520px;margin-top:16px">
    <div><h3 style="margin:0 0 4px">Payments to suppliers</h3><div class="muted">Every payment is approved by the CFO. Payments above this amount also need your approval before they can be paid.</div></div>
    <label class="f">Your approval needed above (SAR) — leave empty to switch off<input class="input" name="owner_approval_above" inputmode="decimal" value="${pay.owner_approval_above_h == null ? '' : (pay.owner_approval_above_h / 100).toFixed(2)}" placeholder="Switched off"></label>
    <button class="btn primary">Save payment settings</button></form>
  <form class="card card-b stack" id="pf4" style="max-width:520px;margin-top:16px">
    <div><h3 style="margin:0 0 4px">Recurring payments</h3><div class="muted">Due periods of rent, salaries, bills and other recurring payments are created ahead of time, so they show in the calendar before they fall due.</div></div>
    <label class="f">Create due periods this many days ahead<input class="input" name="horizon_days" type="number" min="35" max="400" value="${rc.horizon_days}" required></label>
    <label class="f">The week in the weekly report starts on<select class="input" name="week_start">${['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'].map((d, i) => opt(i, d, rc.week_start)).join('')}</select></label>
    <div><div class="k">Show a reminder</div><div class="row" style="flex-wrap:wrap;gap:6px 18px">${[['d7', '7 days before'], ['d3', '3 days before'], ['d1', '1 day before'], ['d0', 'On the due date'], ['overdue', 'When overdue']].map(([k, l]) => `<label class="row" style="gap:6px"><input type="checkbox" name="rem_${k}" ${rc.reminders[k] ? 'checked' : ''}><span>${l}</span></label>`).join('')}</div>
      <div class="muted" style="margin-top:6px">These reminders show on the Due Payments screen and under the bell.</div></div>
    <div><div class="k">When a payment stays unpaid</div>
      <div class="muted" style="margin:0 0 8px">A due payment that is not paid, or a payment request waiting for the CFO, is first shown in the system. If nothing happens, an e-mail follows, and after that it goes up to the administrator and the General Manager, in the system and by e-mail.</div>
      <div class="grid2">
        <label class="f">Send an e-mail after (hours)<input class="input" name="email_hours" type="number" min="1" max="720" value="${rc.escalation.email_hours}" required></label>
        <label class="f">Escalate after (hours in all)<input class="input" name="escalate_hours" type="number" min="1" max="720" value="${rc.escalation.escalate_hours}" required></label>
      </div>
      <label class="f">Send the e-mails from<select class="input" name="mail_account_id"><option value="">— no mailbox: nothing is e-mailed —</option>${(rc.mailboxes || []).map((m) => opt(m.id, `${m.label} (${m.email})`, rc.escalation.mail_account_id)).join('')}</select></label>
      ${(rc.mailboxes || []).length ? '' : '<div class="note warn">Set up a shared mailbox first (Email → Settings), then choose it here.</div>'}
      <label class="f">Address of the system in the e-mails (optional)<input class="input" name="site_url" type="url" value="${esc(rc.escalation.site_url || '')}" placeholder="https://erp.example.com" data-noi18n></label>
      <div class="muted small">Each person enters the e-mail address that receives these under My notifications. The e-mail goes to the accountants and the CFO; the escalation to the administrator, the General Manager and the CFO.</div></div>
    <div class="row"><a href="#/cost-centers">Cost Centers</a><a href="#/expense-categories">Expense Categories</a><div class="grow"></div><button class="btn primary">Save</button></div></form>`;
  // Each box saves on its own. Saving one keeps what is typed in the others (the page is not reloaded).
  const forms = ['#sf', '#pf2', '#pf3', '#pf4'].map((id) => $(id, main));
  const guard = guardForms(...forms);
  const saveForm = (f, send) => { f.onsubmit = (e) => { e.preventDefault(); busy(e.submitter || $('button.primary', f), async () => { await send(new FormData(f)); guard.saved(f); toast('Settings saved'); }); }; };
  saveForm(forms[3], (fd) => api('PUT', '/api/recurring/settings', { horizon_days: Number(fd.get('horizon_days')), week_start: Number(fd.get('week_start')), reminders: Object.fromEntries(['d7', 'd3', 'd1', 'd0', 'overdue'].map((k) => [k, fd.get('rem_' + k) === 'on'])),
    escalation: { email_hours: Number(fd.get('email_hours')), escalate_hours: Number(fd.get('escalate_hours')), mail_account_id: fd.get('mail_account_id') || null, site_url: fd.get('site_url') } }));
  saveForm(forms[2], (fd) => api('PUT', '/api/admin/payments', Object.fromEntries(fd)));
  saveForm(forms[1], (fd) => api('PUT', '/api/admin/purchasing', Object.fromEntries(fd)));
  saveForm(forms[0], (fd) => api('PUT', '/api/admin/settings', Object.fromEntries(fd)));
  lwConnectionWire(main);
}

// ───────────────────────── Teaching videos (#/help-videos) ─────────────────────────
// The short Arabic videos that the head office sees in the Help panel above the written steps (src/helpvideos.js).
// The administrator uploads them here, many at a time; each file is named after its guide (the name the recording
// kit gives it), and an optional manifest.json in the same batch brings the titles and lengths.
const hvMb = (n) => `${(n / 1048576).toFixed(n < 1048576 ? 2 : 1)} MB`;
const hvClip = (s) => (s ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : '—');
async function HelpVideosAdmin(main) {
  const r = await GET('/api/help/videos/admin');
  const row = (v) => `<tr data-key="${esc(v.key)}"><td data-noi18n><b>${esc(v.title)}</b><div class="muted small" dir="ltr">${esc(v.key)}</div></td>
    <td class="num" data-noi18n>${hvClip(v.seconds)}</td><td class="num" data-noi18n>${hvMb(v.size)}</td><td data-noi18n>${fmtDate(v.uploaded_at)}</td>
    <td><video controls preload="none" playsinline class="hv-mini" src="/api/help/videos/${encodeURIComponent(v.key)}/file?v=${encodeURIComponent(v.uploaded_at)}"></video></td>
    <td class="num"><button type="button" class="btn sm danger" data-del="${esc(v.key)}">Remove</button></td></tr>`;
  main.innerHTML = head('Teaching videos', 'Short Arabic videos shown in the Help panel, above the written steps, to everyone in the head office. Branches, the warehouse, the factory, drivers and technicians do not see them.',
    `<a class="btn" href="#/help">${icon('list')} User manual</a>`) + `<div class="stack">
    <div class="tiles"><div class="card tile"><div class="v" data-noi18n>${r.videos.length}</div><div class="l">Videos uploaded</div></div>
      <div class="card tile"><div class="v" data-noi18n>${hvMb(r.total_size)}</div><div class="l">Space used</div></div></div>
    <div class="card card-b stack" id="hv-up">
      <div><h3 style="margin:0 0 4px">Upload videos</h3><div class="muted">Choose the MP4 files made by the recording kit (you can select all of them at once), together with its <span dir="ltr" data-noi18n>manifest.json</span>. A file replaces the video with the same name. Each video must be under 3 MB.</div></div>
      <label class="f">Video files<input class="input" type="file" id="hv-files" multiple accept="video/mp4,video/webm,.mp4,.webm,.json"></label>
      <div class="note" id="hv-prog" hidden></div>
    </div>
    <div class="card"><div class="card-h"><h2>Uploaded videos</h2></div>
      ${r.videos.length ? `<div class="tbl-wrap"><table class="t"><thead><tr><th>Guide</th><th class="num">Length</th><th class="num">Size</th><th>Uploaded</th><th></th><th></th></tr></thead><tbody>${r.videos.map(row).join('')}</tbody></table></div>`
      : '<div class="empty">No videos yet. Upload the files made by the recording kit above.</div>'}</div>
    <div class="muted small">Who sees them: ${r.roles.map((x) => tr(ROLE_LABEL[x] || x)).join(tr(', '))}.</div></div>`;
  $('#hv-files', main).onchange = async (ev) => {
    const files = [...ev.target.files];
    const prog = $('#hv-prog', main); prog.hidden = false;
    let manifest = {};
    const mf = files.find((f) => /\.json$/i.test(f.name));
    if (mf) { try { manifest = JSON.parse(await mf.text()); } catch { toast(tr('The manifest file could not be read'), true); } }
    const vids = files.filter((f) => /\.(mp4|webm)$/i.test(f.name));
    if (!vids.length) { prog.textContent = tr('No video files were chosen'); return; }
    const fails = []; let n = 0;
    for (const f of vids) {
      n += 1; prog.textContent = `${tr('Uploading')} ${n} / ${vids.length}: ${f.name}`;
      const key = f.name.replace(/\.(mp4|webm)$/i, '');
      const m = manifest[key] || manifest.videos?.[key] || {};
      try {
        const seconds = m.seconds || await hvDuration(f);
        await api('POST', '/api/help/videos', { key, title: m.title || key, seconds, data: await hvDataUrl(f) });
      } catch (e) { fails.push(`${f.name}: ${e.message}`); }
    }
    prog.textContent = fails.length ? `${tr('Uploaded')} ${vids.length - fails.length} / ${vids.length}. ${tr('Not uploaded:')} ${fails.join('; ')}` : `${tr('Uploaded')} ${vids.length} / ${vids.length}`;
    toast(fails.length ? tr('Some videos were not uploaded') : tr('Videos uploaded'), !!fails.length);
    if (!fails.length) setTimeout(() => HelpVideosAdmin(main), 900);
  };
  $$('[data-del]', main).forEach((b) => { b.onclick = async () => {
    if (!window.confirm(tr('Take this video down? The written guide stays.'))) return;
    await api('DELETE', `/api/help/videos/${encodeURIComponent(b.dataset.del)}`); toast(tr('Video taken down')); HelpVideosAdmin(main);
  }; });
}
const hvDataUrl = (f) => new Promise((ok, no) => { const rd = new FileReader(); rd.onload = () => ok(rd.result); rd.onerror = () => no(new Error('The file could not be read')); rd.readAsDataURL(f); });
/** The length of a video file, read by the browser; 0 when it cannot tell. */
const hvDuration = (f) => new Promise((ok) => {
  const v = document.createElement('video'); const url = URL.createObjectURL(f);
  const done = (s) => { URL.revokeObjectURL(url); ok(s); };
  v.onloadedmetadata = () => done(Number.isFinite(v.duration) ? Math.round(v.duration) : 0); v.onerror = () => done(0);
  setTimeout(() => done(0), 4000); v.preload = 'metadata'; v.src = url;
});
