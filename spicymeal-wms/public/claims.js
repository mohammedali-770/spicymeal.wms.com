'use strict';
/* SpicyMeal ERP — purchases paid by head-office staff from their own pocket (src/expenseclaims.js).
   My Purchases (#/my-purchases): every head-office login records a purchase with the receipt, what was bought, why and for
   which branch, and follows it until it is paid back. Staff Purchases (#/staff-claims): accounts check each purchase, put a
   person's accepted purchases into a settlement, and the CFO approves and pays it; a settlement has a page of its own. */

const EC_STAGE = { WITH_ACCOUNTS: ['Waiting for accounts', 'b-SUBMITTED'], RETURNED: ['Returned — correct it', 'b-REJECTED'], ACCEPTED: ['Accepted — to be settled', 'b-ACCEPTED'], WITH_CFO: ['With the CFO', 'b-SUBMITTED'],
  TO_PAY: ['Approved — to pay', 'b-ACCEPTED'], PAID: ['Paid back', 'b-RECEIVED'], CANCELLED: ['Cancelled', 'b-DRAFT'] };
const ES_STATE = { SUBMITTED: ['Waiting for CFO', 'b-SUBMITTED'], APPROVED: ['Approved — to pay', 'b-ACCEPTED'], PAID: ['Paid', 'b-RECEIVED'], REJECTED: ['Returned', 'b-REJECTED'], CANCELLED: ['Cancelled', 'b-DRAFT'] };
// waitsAdmin: a settlement with the CFO's own purchases is approved by the administrator, so it is not with the CFO
const ecBadge = (s, waitsAdmin) => `<span class="badge ${EC_STAGE[s]?.[1] || ''}">${s === 'WITH_CFO' && waitsAdmin ? 'With the administrator' : EC_STAGE[s]?.[0] || esc(s)}</span>`;
const esBadge = (s, waitsAdmin) => `<span class="badge ${ES_STATE[s]?.[1] || ''}">${s === 'SUBMITTED' && waitsAdmin ? 'Waiting for the administrator' : ES_STATE[s]?.[0] || esc(s)}</span>`;
const ecPerson = (s) => (LANG === 'ar' ? s.staff_name : s.staff_name_en || s.staff_name) || '';
const ecPlace = (c) => (c.branch_id ? `<span data-noi18n>${esc(c.branch_name)}</span>` : '<span>Head office</span>');
const ecCat = (c) => (c.category_en ? `<span data-noi18n>${esc(LANG === 'ar' && c.category_ar ? c.category_ar : c.category_en)}</span>` : '');
const EC_FILE_MAX = 3e6;

// What the purchase form asks. Accounts' fields (expense type, cost centre, branch) are asked of the buyer too, so accounts
// only have to check them.
function ecFields(o, c = null) {
  const cats = o.categories.map((x) => [String(x.id), `${x.parent_id ? '— ' : ''}${LANG === 'ar' && x.name_ar ? x.name_ar : x.name_en}`]);
  const ccs = [['', tr('No cost centre')], ...o.cost_centers.map((x) => [String(x.id), `${x.code} · ${x.name}`])];
  const branches = [['HQ', tr('Head office')], ...o.branches.map((b) => [String(b.id), b.branch_name])];
  return [
    ...(o.pick_person ? [{ name: 'staff_id', label: 'Who paid', value: c?.staff_id ?? o.my_staff_id ?? '', options: [['', tr('Choose the person')], ...o.staff.map((s) => [String(s.id), `${LANG === 'ar' ? s.name : s.name_en || s.name}${s.job_title ? ` · ${s.job_title}` : ''}`])], required: true }] : []),
    { name: 'purchase_date', label: 'Date of purchase', type: 'date', value: c?.purchase_date || o.today, required: true },
    { name: 'amount', label: 'Amount paid, with VAT (SAR)', value: c ? sarIn(c.amount_h) : '', required: true, attrs: 'inputmode="decimal"' },
    { name: 'what', label: 'What was bought', value: c?.what, required: true, full: true },
    { name: 'why', label: 'Why it was needed', value: c?.why, required: true, full: true },
    { name: 'branch_id', label: 'For which branch', value: c?.branch_id ? String(c.branch_id) : 'HQ', options: branches },
    { name: 'category_id', label: 'Expense type', value: c?.category_id ? String(c.category_id) : '', options: [['', tr('Choose the expense type')], ...cats], required: true },
    { name: 'cost_center_id', label: 'Cost centre (if known)', value: c?.cost_center_id ? String(c.cost_center_id) : '', options: ccs },
    { name: 'shop_name', label: 'Shop or seller', value: c?.shop_name },
    { name: 'receipt_no', label: 'Receipt or invoice number', value: c?.receipt_no },
    { name: 'tax_invoice', label: "Tax invoice in the company's name?", value: c?.tax_invoice ? '1' : '0', options: [['0', tr('No — a plain receipt (the whole amount is the cost)')], ['1', tr('Yes — the company name and the seller VAT number are on it')]] },
    { name: 'shop_vat_no', label: "Seller's VAT number (15 digits)", value: c?.shop_vat_no, attrs: 'inputmode="numeric" maxlength="15"' },
    { name: 'vat', label: 'VAT in it (SAR), tax invoices only', value: c?.vat_h ? sarIn(c.vat_h) : '', attrs: 'inputmode="decimal"', placeholder: '0.00' },
  ];
}
// A receipt as a data URL: photos are made smaller first, a PDF goes as it is.
async function ecReadFile(f) {
  if (f.type === 'application/pdf') {
    if (f.size > EC_FILE_MAX) throw new Error(tr('The file is too large (at most 3 MB)'));
    return new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(f); });
  }
  return shrinkPhoto(f);
}
// The purchase form: new (with the receipt files and, when AI is on, filled from the receipt) or a correction of one.
async function ecForm(o, c, after) {
  const files = [];
  const filesNote = c ? '' : `<div class="row" style="gap:8px;align-items:center;flex-wrap:wrap;margin-bottom:8px"><label class="btn primary"><input type="file" accept="image/*,application/pdf" multiple hidden id="ec-files">Add the receipt (photo or PDF)</label>
      <span class="muted small" id="ec-files-n">No receipt added yet — it is required.</span>${o.ai ? '<button type="button" class="btn" id="ec-ai">Fill the form from the receipt (AI)</button>' : ''}</div><div id="ec-ai-out"></div>`;
  const bindForm = (form) => {
    const count = () => { $('#ec-files-n', form).innerHTML = `<span data-noi18n>${files.length}</span> <span>${files.length === 1 ? 'file added' : 'files added'}</span>`; form.dataset.touched = '1'; };
    const inp = $('#ec-files', form);
    if (inp) inp.onchange = async () => {
      try { for (const f of inp.files) { if (files.length >= o.max_photos) break; files.push(await ecReadFile(f)); } count(); } catch (e) { toast(e.message, true); }
      inp.value = '';
    };
    const ai = $('#ec-ai', form);
    if (ai) ai.onclick = () => busy(ai, async () => {
      const f = await aiPickFile();
      if (!f) return;
      const r = await api('POST', '/api/ai/read/claim', { data: f.data });
      const [shop, ...rest] = (r.fields.description || '').split(': ');
      const map = { amount: r.fields.amount, vat: r.fields.vat, purchase_date: r.fields.date, receipt_no: r.fields.receipt_no, shop_vat_no: r.fields.supplier_vat_no, category_id: r.fields.category_id, what: rest.join(': ') || shop, shop_name: rest.length ? shop : '' };
      for (const [k, val] of Object.entries(map)) if (val && form.elements[k]) { form.elements[k].value = val; form.elements[k].classList.add('ai-filled'); }
      if (r.fields.supplier_vat_no && form.elements.tax_invoice) form.elements.tax_invoice.value = '1';
      if (files.length < o.max_photos) files.push(f.data);
      count();
      $('#ec-ai-out', form).innerHTML = `<div class="note"><span>Filled by AI from the receipt. Check every field before you send it; the VAT counts only if the receipt is a tax invoice in the company's name.</span>${aiDoubts(r.doubts)}</div>`;
    });
  };
  return formModal({ title: c ? 'Correct the purchase' : 'Record a purchase you paid for', ok: c ? 'Save and send again' : 'Send to accounts', onOpen: c ? undefined : bindForm,
    note: `${filesNote}<div class="note">Paid with your own money for the company? Record it here with the receipt. Accounts check it, and the CFO pays you back to the bank account in your HR file.</div>`,
    fields: ecFields(o, c),
    save: async (v) => {
      if (!c && !files.length) { toast(tr('Add a photo or a PDF of the receipt'), true); return false; }
      const body = { ...v, tax_invoice: v.tax_invoice === '1' };
      const r = c ? await api('PUT', `/api/claims/${c.id}`, body) : await api('POST', '/api/claims', { ...body, photos: files });
      toast(c ? 'Sent to accounts again' : r.duplicates?.length ? 'Sent to accounts. The receipt number is already on record; accounts will check it.' : 'Sent to accounts');
      await after();
    } });
}
const ecFilesBtn = (c) => (c.photos ? `<button class="btn sm ghost" type="button" data-ecfiles="${c.id}"><span>Receipt</span> (<span data-noi18n>${c.photos}</span>)</button>` : '<span class="muted">No receipt file</span>');
async function ecShowFiles(claimId) {
  const list = await GET(`/api/claims/${claimId}/files`);
  return dialog({ title: 'Receipt', cancel: 'Close', ok: null, body: `<span class="thumbs">${list.map((p) => (p.mime === 'application/pdf' ? `<a class="btn" href="/api/claims/files/${p.id}" target="_blank" rel="noopener" data-noi18n>PDF</a>` : `<a class="thumb" href="/api/claims/files/${p.id}" target="_blank" rel="noopener"><img src="/api/claims/files/${p.id}" alt="Receipt" loading="lazy"></a>`)).join('')}</span><p class="muted">Tap a file to open it full size.</p>` });
}
const ecWhat = (c) => `<b data-noi18n>${esc(c.what)}</b><div class="muted" data-noi18n>${esc(c.why)}</div>${c.shop_name || c.receipt_no ? `<div class="muted" data-noi18n>${esc([c.shop_name, c.receipt_no].filter(Boolean).join(' · '))}</div>` : ''}`;

// ───────────────────────── my purchases ─────────────────────────
async function MyPurchases(main) {
  const [m, o] = await Promise.all([GET('/api/claims/mine'), GET('/api/claims/options')]);
  const canAdd = o.pick_person || o.my_staff_id;
  main.innerHTML = head('My Purchases', 'What you paid for the company from your own pocket, and when it is paid back', canAdd ? '<button class="btn primary" id="ec-new">Record a purchase</button>' : '') + `<div class="stack">
    ${!canAdd ? '<div class="note warn">Your login is not linked to your employee file yet. Ask HR to link it, then you can record purchases.</div>' : ''}
    <div class="tiles">
      <div class="card tile money-t ${m.owed_h ? 'hot' : ''}"><div class="v">${amt(m.owed_h)}</div><div class="l">Owed to you (SAR)</div></div>
      <div class="card tile money-t"><div class="v">${amt(m.waiting_h)}</div><div class="l">Waiting for accounts (SAR)</div></div>
      <div class="card tile money-t"><div class="v">${amt(m.paid_h)}</div><div class="l">Paid back (SAR)</div></div>
    </div>
    <div class="card">${m.claims.length ? `<div class="tbl-wrap"><table class="t"><thead><tr><th>Date</th><th>Reference</th><th>What and why</th><th>For</th><th>Status</th><th class="num">SAR</th><th></th></tr></thead><tbody>
      ${m.claims.map((c) => `<tr class="${c.stage === 'CANCELLED' ? 'muted' : ''}"><td class="nowrap" data-noi18n>${fmtDate(c.purchase_date)}</td><td><span class="code" data-noi18n>${esc(c.code)}</span>${o.pick_person ? `<div class="muted" data-noi18n>${esc(ecPerson(c))}</div>` : ''}</td>
        <td>${ecWhat(c)}<div class="muted">${ecCat(c)}</div><div class="row no-print" style="gap:6px;margin-top:4px">${ecFilesBtn(c)}${['WITH_ACCOUNTS', 'RETURNED'].includes(c.stage) && c.photos < o.max_photos ? `<label class="btn sm"><input type="file" accept="image/*,application/pdf" hidden data-ecadd="${c.id}">Add a file</label>` : ''}</div></td>
        <td>${ecPlace(c)}</td><td>${ecBadge(c.stage, c.waits_admin)}${c.stage === 'RETURNED' && c.check_note ? `<div class="muted neg" data-noi18n>${esc(c.check_note)}</div>` : ''}${c.settlement_code ? `<div class="muted" data-noi18n>${esc(c.settlement_code)}${c.paid_date ? ` · ${fmtDate(c.paid_date)}` : ''}</div>` : ''}</td>
        <td class="num">${amt(c.amount_h)}${c.vat_h ? `<div class="muted"><span>VAT</span> <span data-noi18n>${sar(c.vat_h)}</span></div>` : ''}</td>
        <td class="nowrap">${['WITH_ACCOUNTS', 'RETURNED'].includes(c.stage) ? `<button class="btn sm" data-ecedit="${c.id}">Correct</button> <button class="btn sm" data-eccancel="${c.id}">Withdraw</button>` : ''}</td></tr>`).join('')}</tbody></table></div>`
    : emptyNote('No purchases recorded yet. When you pay for something for the company with your own money, record it here with the receipt.')}</div>
    <div class="muted"><span>Accounts check each purchase, put your accepted purchases into one settlement, and the CFO transfers the money to the bank account in your HR file.</span></div></div>`;
  const bind = (id, fn) => { const b = $(id, main); if (b) b.onclick = fn; };
  bind('#ec-new', () => ecForm(o, null, router));
  main.addEventListener('change', async (e) => {
    const cid = e.target.dataset?.ecadd;
    if (!cid || !e.target.files?.[0]) return;
    await busy(e.target.closest('label'), async () => { await api('POST', `/api/claims/${cid}/files`, { data: await ecReadFile(e.target.files[0]) }); toast('File added'); router(); });
  });
  main.addEventListener('click', async (e) => {
    const ph = e.target.closest('[data-ecfiles]');
    if (ph) return ecShowFiles(ph.dataset.ecfiles);
    const t = e.target.closest('[data-ecedit],[data-eccancel]');
    if (!t) return;
    e.preventDefault();
    if (t.dataset.ecedit) return ecForm(o, m.claims.find((c) => String(c.id) === t.dataset.ecedit), router);
    const why = await modal({ title: 'Withdraw this purchase?', input: 'Reason (required)', ok: 'Withdraw', okClass: 'danger' });
    if (why) busy(t, async () => { await api('POST', `/api/claims/${t.dataset.eccancel}/cancel`, { reason: why }); toast('Withdrawn'); router(); });
  });
}

// ───────────────────────── accounts and the CFO ─────────────────────────
const EC_TABS = [['check', 'To check'], ['settle', 'Accepted — to settle'], ['settlements', 'Settlements'], ['all', 'All purchases']];
async function StaffClaims(main, _p, q) {
  const tab = EC_TABS.some(([k]) => k === q.tab) ? q.tab : 'check';
  const [o, opts] = await Promise.all([GET('/api/claims/overview'), isLookOnly() ? Promise.resolve(null) : GET('/api/claims/options').catch(() => null)]);
  const acc = isAcc(), n = o.counts;
  const tabs = `<div class="seg no-print">${EC_TABS.map(([k, l]) => `<a class="${k === tab ? 'on' : ''}" href="#/staff-claims?tab=${k}">${l}${k === 'check' && n.to_check ? ` (<span data-noi18n>${n.to_check}</span>)` : k === 'settlements' && n.with_cfo ? ` (<span data-noi18n>${n.with_cfo}</span>)` : ''}</a>`).join('')}</div>`;
  const dupMark = (c) => (c.duplicates ? '<span class="badge b-PENDING">Receipt already on record</span> ' : '');
  const claimsTable = (list, actions) => (list.length ? `<div class="tbl-wrap"><table class="t"><thead><tr><th>Date</th><th>Reference</th><th>Who paid</th><th>What and why</th><th>For</th><th>Expense type</th><th>Status</th><th class="num">SAR</th>${actions ? '<th></th>' : ''}</tr></thead><tbody>
      ${list.map((c) => `<tr class="${c.stage === 'CANCELLED' ? 'muted' : ''}"><td class="nowrap" data-noi18n>${fmtDate(c.purchase_date)}</td><td class="code" data-noi18n>${esc(c.code)}</td><td><b data-noi18n>${esc(ecPerson(c))}</b><div class="muted" data-noi18n>${esc(c.job_title || '')}</div></td>
        <td>${dupMark(c)}${ecWhat(c)}<div class="row no-print" style="gap:6px;margin-top:4px">${ecFilesBtn(c)}</div></td><td>${ecPlace(c)}${c.cc_code ? `<div class="muted" data-noi18n>${esc(c.cc_code)} · ${esc(c.cc_name)}</div>` : ''}</td><td>${ecCat(c)}${c.tax_invoice ? '<div class="muted">Tax invoice</div>' : ''}</td>
        <td>${ecBadge(c.stage, c.waits_admin)}${c.check_note ? `<div class="muted" data-noi18n>${esc(c.check_note)}</div>` : ''}${c.settlement_code ? `<div class="muted"><a href="#/staff-claims/${c.settlement_id}" data-noi18n>${esc(c.settlement_code)}</a></div>` : ''}<div class="muted" data-noi18n>${esc(c.created_by_name || '')}</div></td>
        <td class="num">${amt(c.amount_h)}${c.vat_h ? `<div class="muted"><span>VAT</span> <span data-noi18n>${sar(c.vat_h)}</span></div>` : ''}</td>
        ${actions ? `<td class="nowrap">${c.can_check ? `<button class="btn sm primary" data-accept="${c.id}">Accept</button> ` : ''}${c.can_check && c.stage === 'WITH_ACCOUNTS' ? `<button class="btn sm" data-return="${c.id}">Return</button> ` : ''}${acc && ['WITH_ACCOUNTS', 'RETURNED', 'ACCEPTED'].includes(c.stage) ? `<button class="btn sm" data-eccancel="${c.id}">Cancel</button>` : ''}${acc && c.can_check === false ? '<div class="muted">Yours: another person checks it</div>' : ''}</td>` : ''}</tr>`).join('')}</tbody></table></div>` : '');
  let body = '';
  if (tab === 'check') {
    const list = o.claims.filter((c) => ['WITH_ACCOUNTS', 'RETURNED'].includes(c.stage));
    body = `<div class="card">${claimsTable(list, true) || emptyNote('Nothing to check. Purchases head-office staff record appear here.')}</div>`;
  } else if (tab === 'settle') {
    body = `<div class="card">${o.to_settle.length ? `<div class="tbl-wrap"><table class="t"><thead><tr><th>Who</th><th class="num">Purchases</th><th>Oldest</th><th class="num">To pay back (SAR)</th><th></th></tr></thead><tbody>
      ${o.to_settle.map((g) => `<tr><td><b data-noi18n>${esc(g.staff_name)}</b> <span class="muted code" data-noi18n>${esc(g.staff_no)}</span></td><td class="num" data-noi18n>${g.count}</td><td class="nowrap" data-noi18n>${fmtDate(g.oldest)}</td><td class="num"><b>${amt(g.total_h)}</b></td>
        <td class="nowrap">${acc ? `<button class="btn sm primary" data-settle="${g.staff_id}">Make the settlement</button>` : ''} <a class="btn sm" href="#/staff-claims?tab=all&staff_id=${g.staff_id}">Purchases</a></td></tr>`).join('')}</tbody></table></div>` : emptyNote('No accepted purchases waiting. Accept purchases under To check first.')}</div>
      <div class="muted"><span>A settlement takes all of a person's accepted purchases and goes to the CFO, with the bank details from the HR file.</span></div>`;
  } else if (tab === 'settlements') {
    const list = o.settlements;
    body = `<div class="card">${list.length ? `<div class="tbl-wrap"><table class="t"><thead><tr><th>Reference</th><th>Made</th><th>Who</th><th class="num">Purchases</th><th>Status</th><th>Paid</th><th class="num">SAR</th></tr></thead><tbody>
      ${list.map((s) => `<tr class="click" data-href="#/staff-claims/${s.id}"><td class="code" data-noi18n>${esc(s.code)}</td><td class="nowrap" data-noi18n>${fmtDate(dayOf(s.created_at))}</td><td><b data-noi18n>${esc(ecPerson(s))}</b>${s.pay_iban ? '' : ' <span class="badge b-PENDING">No IBAN</span>'}</td><td class="num" data-noi18n>${s.claims}</td>
        <td>${esBadge(s.status, s.waits_admin)}</td><td class="nowrap">${s.paid_date ? `<span data-noi18n>${fmtDate(s.paid_date)}</span>${s.bank_line_code ? ' <span class="badge b-RECEIVED">Bank line</span>' : ''}` : ''}</td><td class="num"><b>${amt(s.total_h)}</b></td></tr>`).join('')}</tbody></table></div>` : emptyNote('No settlements yet.')}</div>`;
  } else {
    const list = q.staff_id ? o.claims.filter((c) => String(c.staff_id) === String(q.staff_id)) : o.claims;
    body = `${filterForm('ecf', `<label class="f">Who paid<select class="input" name="staff_id"><option value="">${tr('Everyone')}</option>${o.staff.map((s) => opt(s.id, LANG === 'ar' ? s.name : s.name_en || s.name, q.staff_id)).join('')}</select><input type="hidden" name="tab" value="all"></label>`)}
      <div class="card">${claimsTable(list, true) || emptyNote('No purchases yet.')}</div>`;
  }
  main.innerHTML = head('Staff Purchases', 'Purchases head-office staff paid from their own pocket: checked by accounts, paid back by the CFO', exportBtns(false)) + `<div class="stack">
    <div class="tiles">
      <a class="card tile ${n.to_check ? 'hot' : ''}" href="#/staff-claims?tab=check"><div class="v" data-noi18n>${n.to_check}</div><div class="l">To check</div>${n.doubtful ? `<div class="l neg"><span data-noi18n>${n.doubtful}</span> <span>with a receipt already on record</span></div>` : ''}</a>
      <a class="card tile money-t" href="#/staff-claims?tab=settle"><div class="v">${amt(n.accepted_h)}</div><div class="l">Accepted, not yet settled (SAR)</div></a>
      <a class="card tile ${n.to_decide ? 'hot' : ''}" href="#/staff-claims?tab=settlements"><div class="v" data-noi18n>${n.with_cfo}</div><div class="l">Settlements waiting for approval</div></a>
      <a class="card tile money-t ${n.to_pay_h && isCfo() ? 'hot' : ''}" href="#/staff-claims?tab=settlements"><div class="v">${amt(n.to_pay_h)}</div><div class="l">Approved — to pay (SAR)</div></a>
      <div class="card tile money-t"><div class="v">${amt(n.paid_month_h)}</div><div class="l">Paid back this month (SAR)</div></div>
    </div>
    ${tabs}${body}
    <div class="muted"><span>Each accepted purchase is a cost of its branch or cost centre on the day it was bought, and is owed to the person until the settlement is paid. VAT is claimed only on a tax invoice in the company's name.</span></div></div>`;
  if ($('#ecf', main)) onFilter(main, 'ecf', '#/staff-claims');
  clickRows(main);
  wireExport(main, `staff-purchases-${tab}`, () => [{ name: 'Purchases', header: ['Date', 'Reference', 'Who', 'What', 'Why', 'For', 'Expense type', 'Cost centre', 'Receipt no.', 'Tax invoice', 'Status', 'Amount SAR', 'VAT SAR', 'Settlement'],
    rows: o.claims.map((c) => [c.purchase_date, c.code, c.staff_name, c.what, c.why, c.branch_name || 'Head office', c.category_en || '', c.cc_code || '', c.receipt_no || '', c.tax_invoice ? 'Yes' : 'No', EC_STAGE[c.stage]?.[0] || c.stage, sarNum(c.amount_h), sarNum(c.vat_h), c.settlement_code || '']) },
  { name: 'Settlements', header: ['Reference', 'Made', 'Who', 'Purchases', 'Status', 'Paid', 'Reference of payment', 'Amount SAR'], rows: o.settlements.map((s) => [s.code, dayOf(s.created_at), s.staff_name, s.claims, ES_STATE[s.status]?.[0] || s.status, s.paid_date || '', s.payment_ref || '', sarNum(s.total_h)]) }]);
  // accept: accounts may correct the expense type, cost centre, branch and VAT, and must say why when the receipt is already on record
  const accept = async (c) => {
    const full = await GET(`/api/claims/${c.id}`);
    const dups = full.duplicates || [];
    const f = ecFields(opts, full).filter((x) => ['branch_id', 'category_id', 'cost_center_id', 'tax_invoice', 'shop_vat_no', 'vat'].includes(x.name));
    return formModal({ title: `${tr('Accept')} ${c.code}`, ok: 'Accept',
      note: `<div class="note"><b data-noi18n>${esc(ecPerson(c))}</b> · <span data-noi18n>${esc(c.what)}</span> · <b data-noi18n>${sar(c.amount_h)}</b><div class="muted" data-noi18n>${esc(c.why)}</div></div>
        ${dups.length ? `<div class="note warn"><b>This receipt is already on record:</b><ul>${dups.map((d) => `<li><span data-noi18n>${d.href ? `<a href="${d.href}">${esc(d.ref)}</a>` : esc(d.ref)} · ${esc(d.who || '')}${d.date ? ` · ${fmtDate(d.date)}` : ''}${d.amount_h != null ? ` · ${sar(d.amount_h)}` : ''}</span> — <span>${esc(d.reason)}</span></li>`).join('')}</ul><span>Say why it is accepted anyway, or return it.</span></div>` : ''}`,
      fields: [...f, { name: 'note', label: dups.length ? 'Why it is accepted anyway (required)' : 'Note (optional)', full: true, required: !!dups.length }],
      save: async (v) => { await api('POST', `/api/claims/${c.id}/accept`, { ...v, tax_invoice: v.tax_invoice === '1' }); toast('Accepted'); router(); } });
  };
  main.addEventListener('click', async (e) => {
    const ph = e.target.closest('[data-ecfiles]');
    if (ph) return ecShowFiles(ph.dataset.ecfiles);
    const t = e.target.closest('[data-accept],[data-return],[data-eccancel],[data-settle]');
    if (!t) return;
    e.preventDefault();
    const c = o.claims.find((x) => String(x.id) === (t.dataset.accept || t.dataset.return || t.dataset.eccancel));
    if (t.dataset.accept) return accept(c);
    if (t.dataset.settle) {
      const g = o.to_settle.find((x) => String(x.staff_id) === t.dataset.settle);
      const v = await formModal({ title: 'Make the settlement', ok: 'Send to the CFO', note: `<div class="note"><b data-noi18n>${esc(g.staff_name)}</b>: <span data-noi18n>${g.count}</span> <span>accepted purchases</span>, <b data-noi18n>${sar(g.total_h)}</b>. <span>The bank details come from the HR file.</span></div>`,
        fields: [{ name: 'notes', label: 'Note for the CFO (optional)', full: true }], save: async (val) => { const s = await api('POST', '/api/claims/settlements', { staff_id: g.staff_id, notes: val.notes }); toast(`${s.code} sent to the CFO`); location.hash = `#/staff-claims/${s.id}`; } });
      return v;
    }
    const why = await modal({ title: t.dataset.return ? 'Return this purchase to the employee?' : 'Cancel this purchase?', input: t.dataset.return ? 'What should be corrected (required)' : 'Reason (required)', ok: t.dataset.return ? 'Return' : 'Cancel purchase', okClass: t.dataset.return ? 'primary' : 'danger' });
    if (!why) return;
    if (t.dataset.return) busy(t, async () => { await api('POST', `/api/claims/${c.id}/return`, { note: why }); toast('Returned to the employee'); router(); });
    else busy(t, async () => { await api('POST', `/api/claims/${c.id}/cancel`, { reason: why }); toast('Cancelled'); router(); });
  });
}

// ───────────────────────── one settlement ─────────────────────────
async function SettlementView(main, { id }) {
  const s = await GET(`/api/claims/settlements/${id}`);
  const can = s.can || {};
  const acts = [];
  if (can.approve) acts.push('<button class="btn primary" id="es-ap">Approve</button>');
  if (can.pay) acts.push('<button class="btn primary" id="es-pay">Mark as paid</button>');
  if (can.match && s.bank_candidates?.length) acts.push(`<button class="btn ${can.pay ? '' : 'primary'}" id="es-match">${s.status === 'PAID' ? 'Tie to the bank line' : 'Pay from the bank statement'}</button>`);
  if (can.reject) acts.push('<button class="btn danger" id="es-rj">Return to accounts</button>');
  if (can.cancel) acts.push('<button class="btn danger" id="es-cx">Cancel settlement</button>');
  if (can.unmatch) acts.push('<button class="btn" id="es-unmatch">Untie the bank line</button>');
  const iban = s.pay_iban ? (s.pay_iban.startsWith('…') ? s.pay_iban : s.pay_iban.replace(/(.{4})/g, '$1 ').trim()) : '';
  main.innerHTML = head(esc(s.code), `<span data-noi18n>${esc(ecPerson(s))}</span> · ${esBadge(s.status, s.waits_admin)}`, `<a class="btn" href="#/staff-claims?tab=settlements">All settlements</a><button class="btn" data-print>Print / PDF</button>`) + `<div class="stack">
    ${s.status === 'SUBMITTED' && s.waits_admin && !can.approve ? '<div class="note">The CFO’s own purchases are in this settlement, so the administrator approves it.</div>' : ''}
    ${s.status === 'REJECTED' ? `<div class="note bad"><span>Returned by</span> <span data-noi18n>${esc(s.rejected_by_name || '')}</span> <span>on</span> <span data-noi18n>${fmtTime(s.rejected_at)}</span>: <span data-noi18n>${esc(s.reject_reason || '')}</span>. <span>The purchases are free to be settled again.</span></div>` : ''}
    ${s.status === 'CANCELLED' ? `<div class="note bad"><span>Cancelled</span>: <span data-noi18n>${esc(s.reject_reason || '')}</span></div>` : ''}
    ${!s.pay_iban && !['PAID', 'CANCELLED', 'REJECTED'].includes(s.status) ? '<div class="note warn">No IBAN in this person\'s HR file. Ask HR to add it, or pay by another way and say so when marking it paid.</div>' : ''}
    ${s.hr_iban_now && s.pay_iban && s.hr_iban_now !== s.pay_iban && s.status !== 'PAID' ? '<div class="note warn">The IBAN in the HR file changed since this settlement was made. Check it before paying.</div>' : ''}
    ${acts.length ? `<div class="card card-b row no-print"><div class="grow">${isCfo() || can.approve ? (s.status === 'SUBMITTED' ? 'Check the purchases below, then approve or return.' : s.status === 'APPROVED' ? 'Approved. Transfer the money, then record the payment, or match the bank line when the statement arrives.' : 'Paid.') : s.status === 'SUBMITTED' ? (s.waits_admin ? 'Waiting for the administrator.' : 'Waiting for the CFO.') : s.status === 'PAID' && !s.bank_line_id ? 'Paid. Tie it to its line on the bank statement when it arrives.' : ''}</div>${acts.join('')}</div>` : ''}
    <div class="card card-b doc">
      ${docHead(s.company, 'Staff purchases settlement', `<div><b data-noi18n>${esc(s.code)}</b></div><div><span>Date</span> <span data-noi18n>${fmtDate(dayOf(s.created_at))}</span></div><div>${esBadge(s.status, s.waits_admin)}</div>`)}
      <div class="grid2 doc-parties">
        <div><div class="k">Pay back to</div><b data-noi18n>${esc(ecPerson(s))}</b>${s.pay_name && s.pay_name !== s.staff_name ? `<div class="muted" data-noi18n>${esc(s.pay_name)}</div>` : ''}<div class="muted" data-noi18n>${esc([s.staff_no, s.job_title].filter(Boolean).join(' · '))}</div></div>
        <div><div class="k">Bank details (from the HR file)</div>${iban ? `<div data-noi18n>${esc(s.pay_bank_name || '')}</div><div class="iban" data-noi18n>${esc(iban)}</div>` : '<div class="neg">No IBAN on file</div>'}</div></div>
      <table class="t compact" style="margin-top:14px"><thead><tr><th>Date</th><th>Reference</th><th>What and why</th><th>For</th><th>Expense type</th><th class="num">VAT</th><th class="num">Amount SAR</th></tr></thead><tbody>
        ${s.items.map((c) => `<tr><td class="nowrap" data-noi18n>${fmtDate(c.purchase_date)}</td><td class="code" data-noi18n>${esc(c.code)}</td><td>${ecWhat(c)}<div class="row no-print" style="gap:6px;margin-top:4px">${ecFilesBtn(c)}</div></td><td>${ecPlace(c)}${c.cc_code ? `<div class="muted" data-noi18n>${esc(c.cc_code)}</div>` : ''}</td><td>${ecCat(c)}${c.tax_invoice ? '<div class="muted">Tax invoice</div>' : ''}</td><td class="num">${c.vat_h ? sar(c.vat_h) : ''}</td><td class="num">${sar(c.amount_h)}</td></tr>`).join('')}
      </tbody></table>
      <table class="t doc-total"><tbody><tr><td>Of which VAT (tax invoices)</td><td class="num" data-noi18n>${sar(s.vat_h)}</td></tr><tr class="total"><td><b>To pay back (SAR)</b></td><td class="num"><b data-noi18n>${sar(s.total_h)}</b></td></tr></tbody></table>
      ${s.notes ? `<div class="muted" style="margin-top:10px"><span>Note</span>: <span data-noi18n>${esc(s.notes)}</span></div>` : ''}
      <div class="grid2" style="margin-top:14px">
        <div><div class="k">Prepared by</div><div data-noi18n>${esc(s.created_by_name || '')} · ${fmtTime(s.created_at)}</div></div>
        <div><div class="k">Approved by</div><div data-noi18n>${s.approved_at ? `${esc(s.approved_by_name || '')} · ${fmtTime(s.approved_at)}` : '—'}</div></div>
        <div><div class="k">Paid</div><div>${s.paid_date ? `<span data-noi18n>${fmtDate(s.paid_date)} · ${esc(s.paid_from || '')} · ${esc(s.payment_ref || '')}</span>` : '—'}</div></div>
        <div><div class="k">Bank line</div><div>${s.bank_line_code ? `<a href="#/bank/${esc(String(s.bank_line_id))}" data-noi18n>${esc(s.bank_line_code)} · ${fmtDate(s.bank_line_date)}</a>` : '<span class="muted">Not tied to the bank statement yet</span>'}</div></div>
      </div></div></div>`;
  addHistory(main, 'ec_settlement', s.id);
  const send = (path, body, msg) => api('POST', `/api/claims/settlements/${s.id}/${path}`, body).then(() => { toast(msg); router(); });
  const bind = (id2, fn) => { const b = $(id2, main); if (b) b.onclick = fn; };
  bind('#es-ap', () => busy($('#es-ap', main), () => send('approve', {}, 'Approved')));
  bind('#es-rj', async () => { const why = await modal({ title: 'Return this settlement to accounts?', input: 'Reason (required)', ok: 'Return', okClass: 'danger' }); if (why) send('reject', { reason: why }, 'Returned to accounts'); });
  bind('#es-cx', async () => { const why = await modal({ title: 'Cancel this settlement?', input: 'Reason (required)', ok: 'Cancel settlement', okClass: 'danger' }); if (why) send('cancel', { reason: why }, 'Cancelled'); });
  bind('#es-unmatch', async () => { const why = await modal({ title: 'Untie the bank line?', input: 'Reason (required)', ok: 'Untie', okClass: 'danger' }); if (why) send('unmatch-bank', { reason: why }, 'Untied'); });
  bind('#es-pay', () => {
    const accts = s.company.bank_accounts || [];
    return formModal({ title: `${tr('Record the payment of')} ${s.code}`, ok: 'Mark as paid', note: `<div class="note"><b data-noi18n>${sar(s.total_h)}</b> → <span data-noi18n>${esc(s.pay_name || s.staff_name)}${iban ? ` · ${esc(iban)}` : ''}</span></div>`,
      fields: [accts.length ? { name: 'paid_from', label: 'Paid from (our bank account)', value: accts.length === 1 ? acctLabel(accts[0]) : undefined, options: accts.map((a) => [acctLabel(a), acctLabel(a)]), required: true } : { name: 'paid_from', label: 'Paid from (our bank / account)', required: true, placeholder: 'ANB · SA03…' },
        { name: 'paid_date', label: 'Payment date', type: 'date', value: state.me.today, required: true }, { name: 'payment_ref', label: 'Bank transfer reference', required: true }],
      save: async (v) => { await api('POST', `/api/claims/settlements/${s.id}/paid`, v); toast('Marked as paid'); router(); } });
  });
  bind('#es-match', () => formModal({ title: s.status === 'PAID' ? 'Tie to the bank line' : 'Pay from the bank statement', ok: 'Match',
    note: `<div class="note">${s.status === 'PAID' ? '<span>Lines on the bank statement of exactly this amount, not matched to anything yet.</span>' : '<span>Lines on the bank statement of exactly this amount, not matched to anything yet. The settlement is marked paid with the bank\'s date and reference.</span>'}</div>`,
    fields: [{ name: 'line_id', label: 'Bank line', options: s.bank_candidates.map((l) => [String(l.id), `${fmtDate(l.txn_date)} · ${l.account_name} · ${l.description.slice(0, 60)}${l.reference ? ` · ${l.reference}` : ''}`]), required: true }],
    save: async (v) => { await api('POST', `/api/claims/settlements/${s.id}/match-bank`, v); toast('Matched'); router(); } }));
  main.addEventListener('click', (e) => { const ph = e.target.closest('[data-ecfiles]'); if (ph) ecShowFiles(ph.dataset.ecfiles); });
}
