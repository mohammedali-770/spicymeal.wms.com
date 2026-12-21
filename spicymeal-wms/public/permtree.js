'use strict';
/* SpicyMeal ERP — permissions tree (administrator). Tasks branch out from the company, sub-tasks branch out
   from tasks, and people hang on them as leaves. A task can switch on a feature: everyone under it gets that
   feature's screens when they sign in, on top of their own role's screens. The server checks it again
   (src/permtree.js). */

/** The screens and menu entries each feature adds. A function, so the screens of later files exist when it runs. */
const FEATURE_UI = () => ({
  po_view: { routes: { po: PurchaseOrders, 'po/:id': PODetail }, nav: [['#/po', 'Purchase Orders', 'file']] },
  po_approve: { routes: { po: PurchaseOrders, 'po/:id': PODetail }, nav: [['#/po', 'Purchase Orders', 'file']] },
  customers: { routes: { customers: Customers, 'customers/campaign/:id': CustomerCampaign, instagram: Instagram },
    nav: [['#/customers', 'Customers & Campaigns', 'users'], ['#/instagram', 'Marketing', 'cal']] },
});
const hasFeature = (k) => !!state.me?.features?.some((f) => f.key === k);
function featureRoutes(me) {
  const ui = FEATURE_UI();
  return Object.assign({}, ...(me.features || []).map((f) => ui[f.key]?.routes || {}));
}
/** Menu entries given by features that the person's own menu does not have yet. */
function featureNav(me, have) {
  const ui = FEATURE_UI(), seen = new Set(have.map((n) => n[0])), out = [];
  for (const f of me.features || []) for (const n of ui[f.key]?.nav || []) if (!seen.has(n[0])) { seen.add(n[0]); out.push(n); }
  return out;
}

const ptName = (n) => (LANG === 'ar' && n.name_ar ? n.name_ar : n.name);
const ptFeature = (d, key) => { const f = d.features.find((x) => x.key === key); return f ? (LANG === 'ar' ? f.ar : f.en) : ''; };

async function PermTree(main) {
  const d = await GET('/api/admin/permissions');
  const kids = (pid) => d.nodes.filter((n) => (n.parent_id ?? null) === pid);
  const on = (nid) => d.members.filter((m) => m.node_id === nid);
  const leaf = (m) => `<span class="pt-leaf ${m.active ? '' : 'off'}" data-person="${m.user_id}" title="${esc(m.username)}">${avatar(m.name, 'xs')}<b data-noi18n>${esc(m.name)}</b></span>`;
  const node = (n) => {
    const sub = kids(n.id), people = on(n.id);
    return `<li><div class="pt-node ${n.active ? '' : 'off'}" data-node="${n.id}">
        <div class="pt-top"><b data-noi18n>${esc(ptName(n))}</b>${n.active ? '' : ' <span class="badge">Switched off</span>'}</div>
        ${n.feature ? `<div class="pt-feat">${icon('keys')}<span data-noi18n>${esc(ptFeature(d, n.feature))}</span></div>` : '<div class="pt-feat none">No feature linked</div>'}
        <div class="pt-leaves">${people.map(leaf).join('') || '<span class="muted">Nobody yet</span>'}</div>
        <div class="pt-acts no-print"><button class="btn sm" data-people="${n.id}">${icon('users')}<span>People</span></button>
          <button class="btn sm" data-sub="${n.id}">${icon('plus')}<span>Sub-task</span></button>
          <button class="btn sm" data-edit="${n.id}">Change</button></div></div>
      ${sub.length ? `<ul>${sub.map(node).join('')}</ul>` : ''}</li>`;
  };
  const top = kids(null);
  main.innerHTML = head('Permissions Tree', 'Tasks branch out from the company and people hang on them as leaves. A task can open a feature: everyone under it gets it when they sign in.',
    `<button class="btn primary" id="ptadd">${icon('plus')}<span>New task</span></button>`) + `<div class="stack">
    <div class="card"><div class="card-h no-print"><input class="input grow" type="search" id="ptsearch" placeholder="Find a person" style="min-width:180px"></div>
      <div class="pt-wrap"><ul class="ptree"><li><div class="pt-node pt-root">${icon('tree')}<b>SpicyMeal</b></div>
        ${top.length ? `<ul>${top.map(node).join('')}</ul>` : ''}</li></ul>
      ${top.length ? '' : '<div class="empty big">' + icon('tree') + '<b>No tasks yet</b><div>Start with a task such as Purchasing or Contracts, then add the people who do it.</div></div>'}</div></div>
    <div class="card"><div class="card-h"><h3>Who gets what</h3></div><div class="tbl-wrap"><table class="t"><thead><tr><th>Person</th><th>Username</th><th>Role</th><th>Tasks</th><th>Features they get</th></tr></thead><tbody>
      ${whoGetsWhat(d) || '<tr><td colspan="5" class="muted">Nobody is on the tree yet.</td></tr>'}</tbody></table></div>
      <div class="card-b muted">A person under a sub-task also gets the features of every task above it. A switched-off task gives nothing to anyone under it. Administrators already see every screen.</div></div></div>`;

  const editNode = async (n, parentId) => {
    const featOpts = [['', 'No feature (only for organising)'], ...d.features.map((f) => [f.key, LANG === 'ar' ? f.ar : f.en])];
    const parentOpts = [['', 'SpicyMeal (top level)'], ...d.nodes.filter((x) => !n || x.id !== n.id).map((x) => [x.id, x.name])];
    const fields = [{ name: 'name', label: 'Task name (English)', value: n?.name, required: true, placeholder: 'For example: Purchasing' },
      { name: 'name_ar', label: 'Task name (Arabic)', value: n?.name_ar, attrs: 'dir="rtl"' },
      { name: 'feature', label: 'Feature it opens', options: featOpts, value: n?.feature || '' },
      { name: 'parent_id', label: 'Under', options: parentOpts, value: String(n ? n.parent_id ?? '' : parentId ?? '') },
      ...(n ? [{ name: 'active', label: 'In use', options: [['1', 'Yes'], ['0', 'No']], value: String(n.active) }] : [])];
    const v = await formModal({ title: n ? 'Change task' : 'New task', ok: 'Save', fields,
      note: '<p class="muted">Switching a task off takes its feature away from everyone under it. Nothing is deleted.</p>',
      save: (v) => (n ? api('PUT', `/api/admin/permissions/nodes/${n.id}`, v) : api('POST', '/api/admin/permissions/nodes', v)) });
    if (v) { toast('Saved'); router(); }
  };
  const editPeople = async (n) => {
    const now = new Set(on(n.id).map((m) => m.user_id));
    const r = await dialog({ title: 'People on this task', wide: true, ok: 'Save',
      body: `<div class="stack"><input class="input" type="search" id="ppsearch" placeholder="Find a person"><div class="member-list">${d.people.map((p) => `<label class="chk mem"><input type="checkbox" name="m" value="${p.id}" ${now.has(p.id) ? 'checked' : ''}> ${avatar(p.name, 'xs')}<b data-noi18n>${esc(p.name)}</b> <small class="muted"><span data-noi18n>${esc(p.username)}</span> · ${esc(ROLE_LABEL[p.role] || p.role)}${p.branch_name ? ` · <span data-noi18n>${esc(p.branch_name)}</span>` : ''}</small></label>`).join('')}</div></div>`,
      onOpen: (f) => { $('#ppsearch', f).addEventListener('input', (e) => { const q = e.target.value.trim().toLowerCase(); $$('.mem', f).forEach((l) => { l.hidden = q && !l.textContent.toLowerCase().includes(q); }); }); },
      onOk: (f) => api('PUT', `/api/admin/permissions/nodes/${n.id}/members`, { user_ids: $$('[name=m]:checked', f).map((x) => Number(x.value)) }) });
    if (r) { toast('Saved'); router(); }
  };
  const byId = (v) => d.nodes.find((x) => x.id === Number(v));
  $('#ptadd', main).onclick = () => editNode(null, null);
  $('#ptsearch', main).oninput = (e) => {
    const q = e.target.value.trim().toLowerCase();
    $$('.pt-leaf', main).forEach((l) => l.classList.toggle('hit', !!q && l.textContent.toLowerCase().includes(q)));
  };
  main.addEventListener('click', (e) => {
    const b = e.target.closest('[data-people],[data-sub],[data-edit]');
    if (!b) return;
    if (b.dataset.people) editPeople(byId(b.dataset.people));
    else if (b.dataset.sub) editNode(null, Number(b.dataset.sub));
    else editNode(byId(b.dataset.edit));
  });
}

/** One row per person on the tree: their tasks and the features those give (as the server works them out). */
function whoGetsWhat(d) {
  const nodes = new Map(d.nodes.map((n) => [n.id, n]));
  const rows = new Map();
  for (const m of d.members) {
    const r = rows.get(m.user_id) || { m, tasks: [], feats: new Set() };
    const n = nodes.get(m.node_id);
    r.tasks.push(ptName(n));
    const chain = [];
    let off = false;
    for (let x = n, i = 0; x && i < 8; i++) { if (!x.active) { off = true; break; } chain.push(x); x = x.parent_id == null ? null : nodes.get(x.parent_id); }
    if (!off) for (const c of chain) if (c.feature) r.feats.add(c.feature);
    rows.set(m.user_id, r);
  }
  return [...rows.values()].sort((a, b) => a.m.name.localeCompare(b.m.name)).map((r) => `<tr class="${r.m.active ? '' : 'dim'}"><td><b data-noi18n>${esc(r.m.name)}</b></td><td class="code" data-noi18n>${esc(r.m.username)}</td>
    <td>${esc(ROLE_LABEL[r.m.role] || r.m.role)}</td><td data-noi18n>${r.tasks.map(esc).join(', ')}</td>
    <td>${[...r.feats].map((k) => `<span class="badge" data-noi18n>${esc(ptFeature(d, k))}</span>`).join(' ') || '<span class="muted">None</span>'}</td></tr>`).join('');
}
