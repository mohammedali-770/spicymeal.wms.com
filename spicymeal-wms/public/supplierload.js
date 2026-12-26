'use strict';
/* SpicyMeal ERP — loading what accounts already had: suppliers from Excel, and what was owed to each supplier when the
   books started. A file is always checked first and shown row by row; nothing is saved until "Load" is pressed. */

const SL_SUP = { // our name for the column → what people call it (the supplier's own name last: other headings contain "name" too)
  vat_number: ['VAT number', 'VAT', 'VAT no', 'Tax number', 'الرقم الضريبي', 'الرقم الضريبي للمورد', 'رقم ضريبة القيمة المضافة'],
  cr_number: ['CR number', 'CR', 'CR no', 'Commercial registration', 'السجل التجاري', 'رقم السجل التجاري'],
  phone: ['Mobile', 'Phone', 'Mobile number', 'Phone number', 'Contact number', 'الجوال', 'رقم الجوال', 'الهاتف', 'رقم الهاتف'],
  email: ['Email', 'E-mail', 'البريد الإلكتروني', 'البريد الالكتروني', 'الإيميل'],
  address: ['Address', 'العنوان'],
  iban: ['IBAN', 'IBAN number', 'الآيبان', 'الايبان', 'رقم الآيبان', 'رقم الايبان'],
  bank_name: ['Bank', 'Bank name', 'البنك', 'اسم البنك'],
  payment_terms_days: ['Payment terms (days)', 'Payment terms', 'Terms', 'Credit days', 'مدة السداد', 'شروط الدفع', 'شروط الدفع (أيام)', 'مدة السداد (أيام)', 'السداد'],
  contact_name: ['Contact person', 'Contact', 'Contact name', 'الشخص المسؤول', 'جهة الاتصال', 'اسم المسؤول', 'مسؤول التواصل'],
  supplier_name: ['Supplier', 'Supplier name', 'Name', 'Vendor', 'Vendor name', 'المورد', 'اسم المورد', 'الاسم'],
};
const SL_SUP_LABEL = { supplier_name: 'Supplier name', vat_number: 'VAT number', cr_number: 'CR number', contact_name: 'Contact person', phone: 'Mobile', email: 'Email', address: 'Address', bank_name: 'Bank', iban: 'IBAN', payment_terms_days: 'Payment terms' };
const SL_INV = {
  vat_number: ['VAT number', 'Tax number', 'الرقم الضريبي'],
  due_date: ['Due date', 'Due', 'Payment due', 'تاريخ الاستحقاق', 'الاستحقاق'],
  invoice_date: ['Invoice date', 'Date', 'تاريخ الفاتورة', 'التاريخ'],
  left: ['Amount owed', 'Amount still owed', 'Balance', 'Outstanding', 'Remaining', 'Amount due', 'المبلغ المستحق', 'المتبقي', 'الرصيد'],
  amount: ['Amount', 'Invoice amount', 'Total', 'المبلغ', 'الإجمالي', 'قيمة الفاتورة'],
  invoice_no: ['Invoice number', 'Invoice no', 'Invoice', 'رقم الفاتورة', 'الفاتورة'],
  supplier_name: ['Supplier', 'Supplier name', 'Vendor', 'Vendor name', 'المورد', 'اسم المورد', 'Name', 'الاسم'],
};
const SL_INV_LABEL = { supplier_name: 'Supplier name', invoice_no: 'Invoice number', invoice_date: 'Invoice date', amount: 'Amount still owed (SAR, with VAT)', due_date: 'Due date' };
const SL_ACT = { ADD: ['New', 'b-RECEIVED'], UPDATE: ['Will change', 'b-SUBMITTED'], SAME: ['No change', 'b-DRAFT'], CHOOSE: ['Choose', 'b-REJECTED'], PROBLEM: ['Has a problem', 'b-REJECTED'] };
const slText = (s) => `<span data-noi18n>${esc(s ?? '')}</span>`;

// The rows of the sheet that fits best, with our names for the columns.
async function slRead(file, fields, need, labels) {
  const best = (await SheetReader.read(file)).filter((s) => s.rows.length && !s.hidden).map((s) => ({ s, d: SheetReader.detect(s.rows, fields) })).sort((a, b) => b.d.score - a.d.score)[0];
  const missing = best ? need.filter((k) => best.d.mapping[k] === '' && !(k === 'amount' && best.d.mapping.left !== '')) : need;
  if (missing.length) throw new Error(`${tr('The file needs these columns:')} ${missing.map((k) => tr(labels[k])).join(', ')}. ${tr('Download the Excel form first and fill it in.')}`);
  const m = best.d.mapping, rows = [];
  best.s.rows.forEach((r, i) => {
    if (i <= best.d.header_row || r.every((c) => !c)) return;
    const o = { row: i + 1 };
    for (const k of Object.keys(fields)) if (m[k] !== '') o[k] = r[m[k]];
    if (o.left !== undefined) { o.amount = o.left; delete o.left; }
    if (Object.keys(o).some((k) => k !== 'row' && o[k])) rows.push(o);
  });
  if (!rows.length) throw new Error('The file has no rows');
  if (rows.length > 2000 || best.s.truncated) throw new Error('At most 2,000 rows at a time');
  return { rows, name: file.name, sheet: best.s.name, unused: Object.keys(labels).filter((k) => m[k] === '' && !(k === 'amount' && m.left !== '')) };
}

/* Shows what a checked file would do, row by row, inside `box`.
   send(rows, commit): asks the server. detail(row): the middle cells. head: their headings. */
function slPreview(box, { file, labels, heads, detail, send, other, okText, done }) {
  const draw = (r) => {
    const n = r.counts, order = { CHOOSE: 0, PROBLEM: 1, ADD: 2, UPDATE: 3, SAME: 4 };
    const rows = r.rows.map((x, i) => ({ x, i })).sort((a, b) => order[a.x.action] - order[b.x.action] || a.i - b.i);
    const load = n.ADD + n.UPDATE;
    const pick = (x, i) => `<select class="input slpick" data-i="${i}" aria-label="Which supplier is it?" style="min-width:210px"><option value="">${esc(tr('Which supplier is it?'))}</option>
      ${x.candidates.map((c) => `<option value="${c.id}" ${String(x.use) === String(c.id) ? 'selected' : ''}>${esc(c.supplier_name)} — ${esc(tr(c.why))}</option>`).join('')}<option value="${other[0]}" ${x.use === other[0] ? 'selected' : ''}>${esc(tr(other[1]))}</option></select>`;
    box.innerHTML = `<div class="card card-b stack"><div class="row"><h2 class="grow" style="margin:0"><span>Check the file</span> · ${slText(file.name)}</h2></div>
      <div class="tiles">${Object.entries(SL_ACT).map(([k, v]) => `<div class="card tile ${['CHOOSE', 'PROBLEM'].includes(k) && n[k] ? 'hot' : ''}"><div class="v" data-noi18n>${n[k]}</div><div class="l">${v[0]}</div></div>`).join('')}
        ${r.total_h !== undefined ? `<div class="card tile money-t"><div class="v">${sar(r.total_h)}</div><div class="l">Total without the rows left out (SAR)</div></div>` : ''}</div>
      ${file.unused.length ? `<div class="muted"><span>Columns not in the file:</span> ${file.unused.map((k) => `<span>${labels[k]}</span>`).join(' · ')}</div>` : ''}
      ${r.blocked ? `<div class="note bad">${esc(r.blocked)}</div>` : ''}
      ${n.CHOOSE ? '<div class="note warn">Some suppliers look like ones already here. Say which one it is, so nobody is added twice.</div>' : ''}
      ${n.PROBLEM ? '<div class="note warn">Rows with a problem are left out. Correct them in the file and upload it again: what is already loaded is not added twice.</div>' : ''}
      <div class="tbl-wrap" style="max-height:560px;overflow:auto"><table class="t"><thead><tr><th>Row</th><th>Supplier</th>${heads}<th>Result</th></tr></thead><tbody>
        ${rows.map(({ x, i }) => `<tr class="${x.action === 'PROBLEM' ? 'row-bad' : ''}"><td class="muted" data-noi18n>${x.row}</td><td><b data-noi18n>${esc(x.supplier_name || '—')}</b>${x.candidates ? `<div>${pick(x, i)}</div>` : ''}</td>${detail(x)}
          <td><span class="badge ${SL_ACT[x.action][1]}">${SL_ACT[x.action][0]}</span>${x.error ? `<div class="neg">${esc(x.error)}</div>` : ''}${x.warning ? `<div class="muted">${esc(x.warning)}</div>` : ''}</td></tr>`).join('')}</tbody></table></div>
      <div class="row"><div class="grow muted">Nothing is saved until you press the button.</div><button class="btn" id="slstop">Cancel</button><button class="btn primary" id="slgo" ${load && !n.CHOOSE && !r.blocked ? '' : 'disabled'}><span>${okText}</span> <span data-noi18n>(${load})</span></button></div></div>`;
    $$('.slpick', box).forEach((el) => { el.onchange = () => busy(el, async () => {
      const name = r.rows[Number(el.dataset.i)].supplier_name.toLowerCase(); // the same name on other rows is the same supplier
      r.rows.forEach((x, i) => { if (x.supplier_name.toLowerCase() === name) file.rows[i].use = el.value; });
      draw(await send(file.rows, false));
    }); });
    $('#slstop', box).onclick = () => { state.dirty = false; router(); };
    $('#slgo', box).onclick = (e) => busy(e.target, async () => { const out = await send(file.rows, true); state.dirty = false; done(out); });
  };
  state.dirty = true;
  return send(file.rows, false).then((r) => { draw(r); box.scrollIntoView({ behavior: 'smooth' }); });
}
const slUpload = (main, fn) => { $('#slfile', main).onchange = (e) => busy(e.target, async () => { const f = e.target.files[0]; if (!f) return; try { await fn(f); } finally { e.target.value = ''; } }); };
const slFileBtn = '<label class="btn primary" for="slfile">Upload Excel</label><input type="file" id="slfile" accept=".xlsx,.csv" hidden>';

// ───────────────────────── suppliers from Excel ─────────────────────────
const slTerms = (s) => tr(termsText(s) || (s.payment_terms_days != null ? `${s.payment_terms_days} days` : ''));
// the payment terms are two values in the system (days, or a day of the next month) but one line here
const slChanges = (x) => {
  const isTerms = (c) => c.field.startsWith('payment_terms_'), rest = x.changes.filter((c) => !isTerms(c));
  return x.changes.some(isTerms) ? [...rest, { field: 'payment_terms_days', from: slTerms(x.before), to: slTerms(x.values) }] : rest;
};
async function SuppliersImport(main) {
  const sups = await GET('/api/finance/suppliers');
  main.innerHTML = head('Upload Suppliers', 'Add or update many suppliers at once from an Excel or CSV file', `<a class="btn" href="#/settings">Back</a>${isAcc() ? `<button class="btn" id="slform">Download Excel form</button>${slFileBtn}` : ''}`) + `<div class="stack">
    ${isAcc() ? '' : '<div class="note">Only the accountant can upload suppliers.</div>'}
    <div class="card card-b"><h2 style="margin-top:0">How it works</h2><ol style="margin:0;padding-inline-start:20px;line-height:1.9">
      <li>Download the Excel form. It has the suppliers already here, so you can complete them too.</li>
      <li>Fill in one supplier on each row. Only the name is required. Arabic or English headings both work.</li>
      <li>Payment terms: a number of days, or for example “20 of next month” or “start of next month”.</li>
      <li>Upload it and check each row before anything is saved.</li></ol>
      <div class="muted" style="margin-top:8px">An empty cell never erases what is saved. A supplier the warehouse already added is recognised by name, VAT number, CR number or IBAN, and you decide if it is the same one.</div></div>
    <div id="slbox"></div></div>`;
  if (!isAcc()) return;
  const keys = Object.keys(SL_SUP_LABEL);
  $('#slform', main).onclick = () => { try { XLSX.download('suppliers', [{ name: 'Suppliers', header: keys.map((k) => tr(SL_SUP_LABEL[k])), rows: sups.filter((s) => s.active).map((s) => keys.map((k) => (k === 'payment_terms_days' && s.payment_terms_day ? tr(termsText(s)) : (s[k] ?? '') === '' ? '' : String(s[k])))) }]); } catch (e) { toast(e.message, true); } };
  const val = (k, v) => (v === null || v === undefined || v === '' ? '—' : v);
  slUpload(main, async (f) => slPreview($('#slbox', main), {
    file: await slRead(f, SL_SUP, ['supplier_name'], SL_SUP_LABEL), labels: SL_SUP_LABEL, heads: '<th>Details</th>', other: ['new', 'None of these: add as new'], okText: 'Load suppliers',
    send: (rows, commit) => api('POST', '/api/finance/suppliers-import', { rows, commit }),
    detail: (x) => `<td>${x.action === 'UPDATE' ? slChanges(x).map((c) => `<div><span class="muted">${SL_SUP_LABEL[c.field]}</span>: ${slText(val(c.field, c.from))} → <b data-noi18n>${esc(val(c.field, c.to))}</b></div>`).join('')
      : keys.slice(1).filter((k) => x.values?.[k] !== undefined).map((k) => `<div><span class="muted">${SL_SUP_LABEL[k]}</span>: ${slText(k === 'payment_terms_days' ? slTerms(x.values) : x.values[k])}</div>`).join('')}</td>`,
    done: (r) => { toast(`${r.counts.ADD} suppliers added, ${r.counts.UPDATE} updated`); location.hash = '#/settings'; },
  }));
}

// ───────────────────────── what was owed when the books started ─────────────────────────
async function OpeningBalances(main, _p, query) {
  const d = await GET('/api/finance/opening-invoices');
  const edit = d.can_edit && !d.closed, tab = query.tab === 'suppliers' ? 'suppliers' : 'invoices';
  main.innerHTML = head('Supplier Opening Balances', 'Invoices you still owed when the books started. Pay them through Payment Requests like any other invoice.',
    `${d.can_edit ? '<button class="btn" id="slform">Download Excel form</button>' : ''}${edit ? `<button class="btn" id="oadd">Add one invoice</button>${slFileBtn}` : ''}${d.rows.length ? exportBtns(false) : ''}`) + `<div class="stack">
    <div class="tiles">
      <div class="card tile money-t"><div class="v">${sar(d.totals.total_h)}</div><div class="l">Owed when the books started (SAR)</div></div>
      <div class="card tile money-t"><div class="v">${sar(d.totals.paid_h)}</div><div class="l">Paid since (SAR)</div></div>
      <div class="card tile money-t"><div class="v">${sar(d.totals.left_h)}</div><div class="l">Still to pay (SAR)</div></div>
      <div class="card tile"><div class="v" data-noi18n>${d.by_supplier.length}</div><div class="l">Suppliers</div></div></div>
    <div class="card card-b row"><div class="grow"><b>Balances as at</b> <span data-noi18n>${fmtDate(d.as_at)}</span><div class="muted">The day before the books start. These amounts enter the books on that day.</div></div>${edit ? '<button class="btn sm" id="odate">Change the date</button>' : ''}</div>
    ${d.closed && d.can_edit ? '<div class="note">That month is closed, so this list can no longer change. Reopen the month in Month-End to change it.</div>' : ''}
    ${d.maybe_twice.length ? `<div class="note warn"><b>Check these are not counted twice.</b> <span>These suppliers also have deliveries from before that day with no invoice number. If one of them is on this list, remove it here.</span><ul style="margin:6px 0 0">${d.maybe_twice.map((m) => `<li><a href="#/supplier-accounts/${m.supplier_id}" data-noi18n>${esc(m.supplier_name)}</a>: <b data-noi18n>${m.deliveries}</b></li>`).join('')}</ul></div>` : ''}
    <div id="slbox"></div>
    <div class="card"><div class="card-h no-print"><div class="seg"><a class="${tab === 'invoices' ? 'on' : ''}" href="#/opening-balances">Invoices</a><a class="${tab === 'suppliers' ? 'on' : ''}" href="#/opening-balances?tab=suppliers">Total per supplier</a></div></div>
      <div class="tbl-wrap"><table class="t">${tab === 'invoices' ? `<thead><tr><th>Supplier</th><th>Invoice no.</th><th>Invoice date</th><th>Due date</th><th>Status</th><th class="num">Amount (SAR)</th>${edit ? '<th></th>' : ''}</tr></thead><tbody>
        ${d.rows.map((o) => `<tr><td><a href="#/supplier-accounts/${o.supplier_id}" data-noi18n><b>${esc(o.supplier_name)}</b></a></td><td class="code" data-noi18n>${esc(o.invoice_no)}</td><td>${fmtDate(o.invoice_date)}</td><td>${o.due_date ? fmtDate(o.due_date) : '—'}${o.due_from_terms ? '<div class="muted">from the payment terms</div>' : ''}</td>
          <td>${openingBadge(o)}</td><td class="num"><b>${sar(o.amount_h)}</b></td>${edit ? `<td class="num">${o.request_number ? '' : `<button class="btn sm" data-edit="${o.id}">Edit</button> <button class="btn sm ghost" data-rm="${o.id}">Remove</button>`}</td>` : ''}</tr>`).join('') || `<tr><td colspan="7" class="empty">${d.can_edit ? 'Nothing here yet. Upload the suppliers first, then the list of what you owe them.' : 'Nothing here yet.'}</td></tr>`}</tbody>`
    : `<thead><tr><th>Supplier</th><th class="num">Invoices</th><th class="num">Owed then (SAR)</th><th class="num">Paid since (SAR)</th><th class="num">Still to pay (SAR)</th></tr></thead><tbody>
        ${d.by_supplier.map((s) => `<tr><td><a href="#/supplier-accounts/${s.supplier_id}" data-noi18n><b>${esc(s.supplier_name)}</b></a></td><td class="num">${s.invoices}</td><td class="num">${sar(s.total_h)}</td><td class="num">${sar(s.paid_h)}</td><td class="num"><b>${sar(s.total_h - s.paid_h)}</b></td></tr>`).join('') || '<tr><td colspan="5" class="empty">Nothing here yet.</td></tr>'}</tbody>`}</table></div></div>
    <div class="muted">Amounts include VAT. VAT on these invoices is not claimed again, because they are from before the books started.</div></div>`;
  wireExport(main, `supplier-opening-balances-${d.as_at}`, () => [
    { name: 'Invoices', header: ['Supplier', 'Invoice no.', 'Invoice date', 'Due date', 'Status', 'Request', 'Amount SAR'].map(tr), rows: d.rows.map((o) => [o.supplier_name, o.invoice_no, o.invoice_date, o.due_date || '', tr(openingState(o)[0]), o.request_number || '', sarNum(o.amount_h)]) },
    { name: 'Total per supplier', header: ['Supplier', 'Invoices', 'Owed then SAR', 'Paid since SAR', 'Still to pay SAR'].map(tr), rows: d.by_supplier.map((s) => [s.supplier_name, s.invoices, sarNum(s.total_h), sarNum(s.paid_h), sarNum(s.total_h - s.paid_h)]) }]);
  if (!d.can_edit) return;
  $('#slform', main).onclick = () => { try { XLSX.download('what-we-owe-suppliers', [{ name: 'Invoices owed', header: Object.values(SL_INV_LABEL).map(tr), rows: d.rows.filter((o) => !o.request_number).map((o) => [o.supplier_name, o.invoice_no, o.invoice_date, sarNum(o.amount_h), o.due_from_terms ? '' : o.due_date || '']) }]); } catch (e) { toast(e.message, true); } };
  if (!edit) return;
  slUpload(main, async (f) => {
    const file = await slRead(f, SL_INV, ['supplier_name', 'invoice_no', 'invoice_date', 'amount'], SL_INV_LABEL);
    if (!d.date_saved) { // asked once: every amount in the file is as at this day
      const v = await formModal({ title: 'Balances as at', ok: 'Continue', note: '<p>The day before the books start. The amounts in the file are what you still owed at the end of that day.</p>', fields: [{ name: 'as_at', label: 'Date', type: 'date', value: d.as_at, required: true }] });
      if (!v) return;
      d.as_at = v.as_at;
    }
    await slPreview($('#slbox', main), {
      file, labels: SL_INV_LABEL, heads: '<th>Invoice no.</th><th>Invoice date</th><th>Due date</th><th class="num">Amount (SAR)</th>', other: ['none', 'None of these: leave it out'], okText: 'Load invoices',
      send: (rows, commit) => api('POST', '/api/finance/opening-import', { as_at: d.as_at, rows, commit }),
      detail: (x) => {
        const was = (k, f2) => { const c = x.changes?.find((y) => y.field === k); return c ? `<div class="muted"><span>was</span> <span data-noi18n>${esc(c.from == null ? '—' : f2(c.from))}</span></div>` : ''; };
        return `<td class="code" data-noi18n>${esc(x.invoice_no || '—')}</td><td>${x.invoice_date ? fmtDate(x.invoice_date) : '—'}${was('invoice_date', fmtDate)}</td><td>${x.due_date ? fmtDate(x.due_date) : '—'}${was('due_date', fmtDate)}</td><td class="num"><b>${x.amount_h ? sar(x.amount_h) : '—'}</b>${was('amount_h', sar)}</td>`;
      },
      done: (r) => { toast(`${r.counts.ADD} invoices added, ${r.counts.UPDATE} changed`); router(); },
    });
  });
  $('#odate', main).onclick = async () => {
    if (await formModal({ title: 'Balances as at', ok: 'Save', note: '<p>The day before the books start. Every amount on this list is what you still owed at the end of that day.</p>', fields: [{ name: 'as_at', label: 'Date', type: 'date', value: d.as_at, required: true }],
      save: (v) => api('PUT', '/api/finance/opening-date', v) })) { toast('Saved'); router(); }
  };
  const form = async (o) => {
    const sups = o ? [] : (await GET('/api/finance/suppliers')).filter((s) => s.active);
    const v = await formModal({ title: o ? 'Change this invoice' : 'Add one invoice', ok: 'Save', note: '<p class="muted">Enter what is still owed on it, VAT included.</p>', fields: [
      ...(o ? [] : [{ name: 'supplier_id', label: 'Supplier', required: true, full: true, value: '', options: [['', tr('Select supplier ▾')], ...sups.map((s) => [s.id, s.supplier_name])] }]),
      { name: 'invoice_no', label: 'Invoice number', value: o?.invoice_no, required: true, attrs: 'maxlength="60"' }, { name: 'amount', label: 'Amount still owed (SAR, with VAT)', value: o ? sarIn(o.amount_h) : '', required: true, attrs: 'inputmode="decimal"' },
      { name: 'invoice_date', label: 'Invoice date', type: 'date', value: o?.invoice_date, required: true, attrs: `max="${d.as_at}"` }, { name: 'due_date', label: 'Due date (optional)', type: 'date', value: o && !o.due_from_terms ? o.due_date : '' }],
    save: (x) => { if (!o && !x.supplier_id) throw new Error('Choose the supplier'); return api(o ? 'PUT' : 'POST', '/api/finance/opening-invoices' + (o ? '/' + o.id : ''), { ...x, as_at: d.as_at }); } });
    if (v) { toast('Saved'); router(); }
  };
  $('#oadd', main).onclick = () => form(null);
  main.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-edit],[data-rm]'); if (!b) return;
    const o = d.rows.find((x) => x.id === Number(b.dataset.edit || b.dataset.rm));
    if (b.dataset.edit) return form(o);
    if (await modal({ title: 'Remove this invoice?', ok: 'Remove', okClass: 'danger', body: `<p>${slText(o.supplier_name)} · ${slText(o.invoice_no)} · <b>SAR ${sar(o.amount_h)}</b></p><p>It is taken out of what you owe in the books.</p>` })) busy(b, async () => { await api('POST', `/api/finance/opening-invoices/${o.id}/remove`, {}); toast('Removed'); router(); });
  });
}
const openingState = (o) => (o.state === 'PAID' ? INV_STATE.PAID : o.state === 'IN_REQUEST' ? INV_STATE.IN_REQUEST : o.state === 'PARTLY' ? ['Partly paid', 'b-ACCEPTED'] : ['To pay', 'b-SUBMITTED']);
const openingBadge = (o) => `<span class="badge ${openingState(o)[1]}">${openingState(o)[0]}</span>${o.request_id ? `<div><a class="muted" href="#/requests/${o.request_id}" data-noi18n>${esc(o.request_number)}</a></div>` : ''}`;
