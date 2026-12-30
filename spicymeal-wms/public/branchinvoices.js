'use strict';
/* SpicyMeal ERP — supplier invoices photographed at the branches (bread, buns, drinks delivered straight to a branch).
   The branch: #/supplier-invoices — one card per supplier expected today, a photo per invoice, "No delivery" when nothing came.
   The office: #/branch-invoices — the photos, the suppliers' statements matched against them, the problems for accounts and HR,
   the month board and the rules (which supplier delivers to which branch, how many invoices a day). */

const BI_STATE = { OK: ['All uploaded', 'b-RECEIVED'], NONE: ['No delivery', 'b-DRAFT'], MISSING: ['Nothing uploaded', 'b-REJECTED'], FEWER: ['Fewer than expected', 'b-SUBMITTED'], MORE: ['More than expected', 'b-SUBMITTED'] };
const BI_RESULT = { MATCH: ['Agrees', 'b-RECEIVED'], AMOUNT_DIFFERS: ['Amount differs', 'b-REJECTED'], NO_PHOTO: ['No photo', 'b-REJECTED'], DUPLICATE: ['Listed twice', 'b-SUBMITTED'], CREDIT: ['Credit note', 'b-DRAFT'], NOT_ON_STATEMENT: ['Not on the statement', 'b-SUBMITTED'] };
const BI_DAYS = [['0', 'Sun'], ['1', 'Mon'], ['2', 'Tue'], ['3', 'Wed'], ['4', 'Thu'], ['5', 'Fri'], ['6', 'Sat']];
const biBadge = (map, k) => `<span class="badge ${map[k]?.[1] || ''}">${map[k]?.[0] || esc(k)}</span>`;
const biThumb = (id) => `<a class="thumb" href="/api/branch-invoices/${id}/photo" target="_blank" rel="noopener" aria-label="Open the photo"><img src="/api/branch-invoices/${id}/photo" alt="" loading="lazy"></a>`;
const biFin = () => ['ACCOUNTANT', 'CFO'].includes(state.me?.role);
const biWork = () => ['ACCOUNTANT', 'CFO', 'HR_MANAGER'].includes(state.me?.role);
const biDayList = (back) => Array.from({ length: back + 1 }, (_, i) => addDays(state.me.today, -i));
const biShrink = (file) => shrinkPhoto(file, 1600); // the text of an invoice must stay readable

// ───────────────────────── the branch ─────────────────────────
async function BranchSupplierInvoices(main, _p, query) {
  const d = await GET('/api/branch-invoices/today' + (query.date ? `?date=${encodeURIComponent(query.date)}` : ''));
  const day = d.day, isToday = day === d.today;
  const supName = (id) => d.suppliers.find((s) => s.id === id)?.supplier_name || '';
  const card = (r) => `<div class="card"><div class="card-h"><h2 data-noi18n>${esc(r.supplier_name)}</h2>${biBadge(BI_STATE, r.state)}</div><div class="card-b">
      <p class="row" style="gap:6px"><b class="num" data-noi18n>${r.uploaded}</b><span>of</span><b class="num" data-noi18n>${r.expected}</b><span>invoice(s) uploaded</span></p>
      <p class="row no-print"><button class="btn primary" data-add="${r.supplier_id}">${icon('camera')} Add invoice photo</button>
        ${r.none ? `<button class="btn" data-none="${r.supplier_id}" data-undo="1">Undo “No delivery”</button>` : r.uploaded ? '' : `<button class="btn" data-none="${r.supplier_id}">No delivery ${isToday ? 'today' : 'that day'}</button>`}</p>
    </div></div>`;
  const canCancel = (i) => i.invoice_date >= addDays(d.today, -d.back_days) && !i.statement_result;
  main.innerHTML = head('Invoice Photos', 'Photograph every supplier invoice that arrives at the branch. The daily order waits for them.',
    `<label class="f">Day<select class="input" id="biday">${biDayList(d.back_days).map((x) => `<option value="${x}" ${x === day ? 'selected' : ''}>${dayName(x)} · ${fmtDate(x)}</option>`).join('')}</select></label>`) + `<div class="stack">
    ${d.gate.missing.length ? `<div class="note warn"><b>Your order cannot be sent yet.</b> <span>Add the photos of ${d.gate.day === d.today ? "today's" : "yesterday's"} invoices from:</span> <b data-noi18n>${esc(d.gate.missing.join(', '))}</b><span>, or mark “No delivery” if nothing came.</span>
      ${d.gate.day !== day ? `<a class="btn sm" href="#/supplier-invoices?date=${d.gate.day}">Open that day</a>` : ''}</div>` : ''}
    ${d.rows.length ? `<div class="grid2">${d.rows.map(card).join('')}</div>` : emptyNote('No supplier is expected to deliver to this branch on this day. If an invoice arrived anyway, add it below.')}
    <div class="row no-print"><button class="btn" id="biother">${icon('camera')} Invoice from another supplier</button></div>
    <div class="card"><div class="card-h"><h2>Last 30 days</h2><span class="muted">${d.invoices.length} invoice(s)</span></div><div class="tbl-wrap"><table class="t"><thead><tr><th>Date</th><th>Supplier</th><th>Invoice no.</th><th class="num">Total (SAR)</th><th>Photo</th><th>Statement</th><th></th></tr></thead><tbody>
      ${d.invoices.map((i) => `<tr><td>${fmtDate(i.invoice_date)}</td><td data-noi18n>${esc(i.supplier_name)}</td><td data-noi18n>${esc(i.invoice_no || '—')}</td><td class="num">${sar(i.total_h)}</td><td>${biThumb(i.id)}</td>
        <td>${i.statement_result ? biBadge(BI_RESULT, i.statement_result) : i.checked_at ? '<span class="badge b-RECEIVED">Checked</span>' : '<span class="muted">Not yet</span>'}</td>
        <td>${canCancel(i) ? `<button class="btn sm" data-cancel="${i.id}">Cancel</button>` : ''}</td></tr>`).join('') || emptyRow(7, 'No invoice photos yet. Add the first one with the camera button above.')}
    </tbody></table></div></div>
    <div class="note">One photo per invoice: the whole page, flat and readable. Type the total exactly as printed, VAT included. The invoice number helps the accountant match the supplier's statement at month end; leave it empty if it is hard to read.</div></div>`;
  $('#biday', main).onchange = (e) => { location.hash = `#/supplier-invoices?date=${e.target.value}`; };
  main.addEventListener('click', async (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.add || b.id === 'biother') { if (await biAddDialog(d, b.dataset.add ? Number(b.dataset.add) : null, supName)) router(); }
    else if (b.dataset.none) await busy(b, async () => { await api('POST', '/api/branch-invoices/no-delivery', { supplier_id: Number(b.dataset.none), date: day, undo: !!b.dataset.undo }); router(); });
    else if (b.dataset.cancel) {
      const why = await modal({ title: 'Cancel this invoice photo?', body: '<p>Use this for a wrong photo or one uploaded twice.</p>', ok: 'Cancel invoice', okClass: 'danger', input: 'Why?' });
      if (!why) return;
      await busy(b, async () => { await api('POST', `/api/branch-invoices/${b.dataset.cancel}/cancel`, { reason: why }); toast('Invoice cancelled'); router(); });
    }
  });
}
// The branch adds one invoice: supplier, total, number, note and the photo (taken with the camera or chosen).
async function biAddDialog(d, supplierId, supName) {
  let photo = null;
  const body = `<div class="stack" style="gap:10px">
    <label class="f">Supplier${supplierId ? `<input class="input" value="${esc(supName(supplierId))}" disabled data-noi18n>` : `<select class="input" name="supplier_id" required>${opt('', 'Select supplier ▾', '')}${d.suppliers.map((s) => opt(s.id, s.supplier_name, '')).join('')}</select>`}</label>
    <div class="filters" style="padding:0;border:0;box-shadow:none"><label class="f grow">Total (SAR, VAT included)<input class="input" name="total" inputmode="decimal" placeholder="0.00" required></label>
      <label class="f grow">Invoice number (if readable)<input class="input" name="invoice_no" dir="ltr" maxlength="60"></label></div>
    <label class="f">Note<input class="input" name="note" maxlength="200" placeholder="Optional"></label>
    <div class="photos"><label class="btn primary"><input type="file" accept="image/*" capture="environment" hidden data-bi-photo>${icon('camera')} Take or choose the photo</label><span class="thumbs" data-bi-thumb></span></div><div data-bi-ai></div></div>`;
  const r = await dialog({ title: 'Add invoice photo', body, ok: 'Save invoice', wide: true,
    onOpen: (form, { touch }) => { $('[data-bi-photo]', form).onchange = async (e) => { const f = e.target.files[0]; if (!f) return; try { photo = await biShrink(f); $('[data-bi-thumb]', form).innerHTML = `<span class="thumb"><img src="${photo}" alt=""></span>`; touch(); await biPrefill(form, photo, supplierId || form.elements.supplier_id?.value, d.day); } catch (err) { toast(err.message, true); } e.target.value = ''; }; },
    onOk: async (form) => {
      if (!photo) throw new Error('Add a photo of the invoice (JPEG or PNG)');
      const fd = new FormData(form);
      return api('POST', '/api/branch-invoices', { supplier_id: supplierId || fd.get('supplier_id'), date: d.day, total: fd.get('total'), invoice_no: fd.get('invoice_no'), note: fd.get('note'), photo });
    } });
  if (r) toast('Invoice saved');
  return !!r;
}

// With AI on, the number and the total are read from the photo and prefilled; the manager checks them (ASSUMPTION:
// the fields stay editable and the photo is saved whatever was read). Reading fails quietly: the form still works.
async function biPrefill(form, photo, supplierId, day) {
  const out = $('[data-bi-ai]', form);
  if (!out) return;
  const can = await aiAvail();
  if (!can.branch_invoices) return;
  out.innerHTML = '<div class="note"><span>Reading the invoice…</span></div>';
  try {
    const r = await api('POST', '/api/ai/read/branch-invoice', { data: photo, supplier_id: supplierId || undefined });
    for (const [k, val] of Object.entries(r.fields)) if (val && form.elements[k] && !form.elements[k].value) { form.elements[k].value = val; form.elements[k].classList.add('ai-filled'); }
    const notes = [...(r.doubts || [])];
    if (r.date && day && r.date !== day) notes.unshift(`${tr('The invoice is dated')} ${fmtDate(r.date)}`);
    out.innerHTML = `<div class="note"><span>Filled from the photo. Check the number and the total against the paper before you save.</span>${aiDoubts(notes)}</div>`;
  } catch (err) { out.innerHTML = `<div class="note warn"><span>Could not read the photo.</span> <span data-noi18n>${esc(err.message)}</span> <span>Type the total and the number.</span></div>`; }
}

// ───────────────────────── the head office ─────────────────────────
const BI_TABS = [['invoices', 'Invoices'], ['problems', 'Problems'], ['statements', 'Statements'], ['board', 'Month board'], ['suppliers', 'Suppliers & rules']];
const biTabs = (tab, counts) => `<div class="seg" style="margin-bottom:14px">${BI_TABS.map(([k, l]) => `<a class="${k === tab ? 'on' : ''}" href="#/branch-invoices?tab=${k}">${l}${k === 'problems' && counts ? ` <b class="num" data-noi18n>${counts}</b>` : ''}</a>`).join('')}</div>`;
async function BranchInvoicesOffice(main, _p, query) {
  const tab = BI_TABS.some(([k]) => k === query.tab) ? query.tab : 'invoices';
  const alerts = await GET('/api/branch-invoices/alerts');
  const statements = await GET('/api/branch-invoices/statements');
  const open = alerts.length + statements.reduce((a, s) => a + s.open_count, 0);
  main.innerHTML = head('Branch Invoices', 'Supplier invoices photographed at the branches, matched with the suppliers’ statements') + biTabs(tab, open) + '<div id="bibody" class="stack"></div>';
  const box = $('#bibody', main);
  await { invoices: biInvoicesTab, problems: biProblemsTab, statements: biStatementsTab, board: biBoardTab, suppliers: biRulesTab }[tab](box, query, { alerts, statements });
}

async function biInvoicesTab(box, query) {
  const { branches, suppliers: sups } = await GET('/api/branch-invoices/lists');
  const q = { from: query.from || state.me.today.slice(0, 8) + '01', to: query.to || state.me.today, branch_id: query.branch_id || '', supplier_id: query.supplier_id || '', state: query.state || '' };
  const r = await GET('/api/branch-invoices?' + qs(q));
  box.innerHTML = `<form class="filters no-print" id="bif">
      <label class="f">From<input class="input" type="date" name="from" value="${q.from}"></label><label class="f">To<input class="input" type="date" name="to" value="${q.to}"></label>
      <label class="f">Branch<select class="input" name="branch_id">${opt('', 'All branches', q.branch_id)}${branches.map((b) => opt(b.id, b.branch_name, q.branch_id)).join('')}</select></label>
      <label class="f">Supplier<select class="input" name="supplier_id">${opt('', 'All suppliers', q.supplier_id)}${sups.map((s) => opt(s.id, s.supplier_name, q.supplier_id)).join('')}</select></label>
      <label class="f">Show<select class="input" name="state">${[['', 'All'], ['UNCHECKED', 'Not checked yet'], ['NO_NUMBER', 'No invoice number'], ['UNMATCHED', 'Not on a statement yet'], ['CANCELLED', 'Cancelled']].map(([k, l]) => opt(k, l, q.state)).join('')}</select></label>
      <button class="btn">Show</button><span class="grow"></span>${exportBtns(false)}</form>
    <div class="tiles"><div class="card tile"><div class="v" data-noi18n>${r.rows.length}</div><div class="l">Invoices</div></div><div class="card tile money-t"><div class="v">${sar(r.total_h)}</div><div class="l">Total (SAR, VAT included)</div></div></div>
    <div class="card"><div class="tbl-wrap"><table class="t"><thead><tr><th>Date</th><th>Branch</th><th>Supplier</th><th>Invoice no.</th><th class="num">Total (SAR)</th><th>Photo</th><th>Status</th><th>By</th>${biFin() ? '<th></th>' : ''}</tr></thead><tbody>
      ${r.rows.map((i) => `<tr class="${i.cancelled_at ? 'row-bad' : ''}"><td>${fmtDate(i.invoice_date)}</td><td data-noi18n>${esc(i.branch_name)}</td><td data-noi18n>${esc(i.supplier_name)}</td><td data-noi18n>${esc(i.invoice_no || '—')}</td><td class="num">${sar(i.total_h)}</td><td>${biThumb(i.id)}</td>
        <td>${i.cancelled_at ? `<span class="badge b-REJECTED">Cancelled</span> <span class="muted" data-noi18n>${esc(i.cancel_reason || '')}</span>` : i.statement_result ? biBadge(BI_RESULT, i.statement_result) : i.checked_at ? '<span class="badge b-RECEIVED">Checked</span>' : '<span class="badge b-DRAFT">Not checked</span>'}${i.note ? `<div class="muted" data-noi18n>${esc(i.note)}</div>` : ''}</td>
        <td class="muted" data-noi18n>${esc(i.created_by_name)}</td>${biFin() ? `<td>${i.cancelled_at ? '' : `<button class="btn sm" data-edit="${i.id}">Check / edit</button> <button class="btn sm" data-cancel="${i.id}">Cancel</button>`}</td>` : ''}</tr>`).join('') || emptyRow(9, 'No invoice photos in these dates. The branches add them on their Invoice Photos screen.')}
    </tbody></table></div></div>
    <div class="muted">Excel gives the list for the VAT schedule: date, branch, supplier, invoice number and total.</div>`;
  $('#bif', box).onsubmit = (e) => { e.preventDefault(); location.hash = '#/branch-invoices?' + qs({ tab: 'invoices', ...Object.fromEntries(new FormData(e.target)) }); };
  wireExport(box, `branch-invoices-${q.from}-${q.to}`, () => [{ name: 'Branch invoices', title: `${tr('Branch Invoices')} ${q.from} – ${q.to}`, header: ['Date', 'Branch', 'Supplier', 'Invoice no.', 'Total SAR', 'Status', 'Note', 'By'].map(tr),
    rows: r.rows.map((i) => [i.invoice_date, i.branch_name, i.supplier_name, i.invoice_no || '', sarNum(i.total_h), i.cancelled_at ? tr('Cancelled') : i.statement_result ? tr(BI_RESULT[i.statement_result][0]) : i.checked_at ? tr('Checked') : tr('Not checked'), i.note || '', i.created_by_name]) }]);
  box.addEventListener('click', async (e) => {
    const c = e.target.closest('[data-cancel]');
    if (c) {
      const why = await modal({ title: 'Cancel this invoice photo?', body: `<p>Use this for a wrong photo or one uploaded twice.</p>${r.rows.find((x) => x.id === Number(c.dataset.cancel)).statement_result ? '<p>Its line on the supplier statement shows No photo again.</p>' : ''}`, ok: 'Cancel invoice', okClass: 'danger', input: 'Why?' });
      if (why) await busy(c, async () => { await api('POST', `/api/branch-invoices/${c.dataset.cancel}/cancel`, { reason: why }); toast('Invoice cancelled'); router(); });
      return;
    }
    const b = e.target.closest('[data-edit]'); if (!b) return;
    const i = r.rows.find((x) => x.id === Number(b.dataset.edit));
    const ok = await dialog({ title: 'Check the invoice', wide: true, ok: 'Save', body: `<div class="row" style="align-items:flex-start;gap:14px;flex-wrap:wrap">
        <a href="/api/branch-invoices/${i.id}/photo" target="_blank" rel="noopener" class="thumb" style="width:220px;height:220px"><img src="/api/branch-invoices/${i.id}/photo" alt=""></a>
        <div class="stack grow" style="gap:10px;min-width:220px"><div class="muted"><span data-noi18n>${esc(i.branch_name)}</span> · <span data-noi18n>${esc(i.supplier_name)}</span> · ${fmtDate(i.invoice_date)}</div>
          <label class="f">Invoice number<input class="input" name="invoice_no" dir="ltr" value="${esc(i.invoice_no || '')}"></label>
          <label class="f">Total (SAR, VAT included)<input class="input" name="total" inputmode="decimal" value="${(i.total_h / 100).toFixed(2)}"></label>
          <label class="f">Note<input class="input" name="note" value="${esc(i.note || '')}"></label>
          <label class="row" style="gap:6px;font-weight:600"><input type="checkbox" name="checked" ${i.checked_at ? 'checked' : ''}> I read the photo: the number and the total are right</label></div></div>`,
      onOk: (form) => { const fd = new FormData(form); return api('PUT', `/api/branch-invoices/${i.id}`, { invoice_no: fd.get('invoice_no'), total: fd.get('total'), note: fd.get('note'), checked: !!fd.get('checked') }); } });
    if (ok) { toast('Saved'); router(); }
  });
}

async function biProblemsTab(box, _q, { alerts, statements }) {
  const withOpen = statements.filter((s) => s.open_count);
  box.innerHTML = `<div class="note">What accounts and HR look at together: a branch that uploaded fewer or more invoices than its suppliers should have delivered, and statement lines that do not agree with the photos. Settle each one with a note once it is explained.</div>
    <div class="card"><div class="card-h"><h2>Invoice counts that do not add up</h2><span class="muted">${alerts.length} open</span></div><div class="tbl-wrap"><table class="t"><thead><tr><th>Day</th><th>Branch</th><th>Supplier</th><th>What happened</th><th>Now</th>${biWork() ? '<th></th>' : ''}</tr></thead><tbody>
      ${alerts.map((a) => `<tr><td>${fmtDate(a.day)}</td><td data-noi18n>${esc(a.branch_name)}</td><td data-noi18n>${esc(a.supplier_name)}</td>
        <td>${a.kind === 'FEWER' ? (a.uploaded ? `<span class="badge b-SUBMITTED">Fewer than expected</span>` : '<span class="badge b-REJECTED">Nothing uploaded</span>') : '<span class="badge b-SUBMITTED">More than expected</span>'} <span class="muted"><span data-noi18n>${a.uploaded}</span> of <span data-noi18n>${a.expected}</span></span></td>
        <td>${a.none_now ? '<span class="badge b-DRAFT">Marked “No delivery”</span>' : a.uploaded_now !== a.uploaded ? `<span class="badge b-RECEIVED">Now ${a.uploaded_now} uploaded</span>` : '<span class="muted">Unchanged</span>'}</td>
        ${biWork() ? `<td><button class="btn sm" data-alert="${a.id}">Settle</button></td>` : ''}</tr>`).join('') || emptyRow(6, 'Every branch uploaded what its suppliers should have delivered. The check runs each morning at 9 for the day before.')}
    </tbody></table></div></div>
    <div class="card"><div class="card-h"><h2>Statements with lines to settle</h2></div><div class="tbl-wrap"><table class="t"><thead><tr><th>Supplier</th><th>Period</th><th class="num">Lines</th><th class="num">To settle</th><th></th></tr></thead><tbody>
      ${withOpen.map((s) => `<tr><td data-noi18n>${esc(s.supplier_name)}</td><td>${fmtDate(s.from_date)} – ${fmtDate(s.to_date)}</td><td class="num">${s.line_count}</td><td class="num"><b>${s.open_count}</b></td><td><a class="btn sm" href="#/branch-invoices?tab=statements&id=${s.id}">Open</a></td></tr>`).join('') || emptyRow(5, 'No statement line is waiting.', biFin() ? '#/branch-invoices?tab=statements' : '', 'Import a statement')}
    </tbody></table></div></div>`;
  box.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-alert]'); if (!b) return;
    const why = await modal({ title: 'Settle this', body: '<p>Write what was found: the photo was added late, the supplier confirmed no delivery, the branch was reminded…</p>', ok: 'Settle', input: 'What was done' });
    if (!why) return;
    await busy(b, async () => { await api('POST', `/api/branch-invoices/alerts/${b.dataset.alert}/resolve`, { note: why }); toast('Settled'); router(); });
  });
}

// ── statements: import (accounts) and the saved results (accounts and HR) ──
const BI_ST_FIELDS = {
  date: ['date', 'invoice date', 'transaction date', 'doc date', 'التاريخ', 'تاريخ', 'تاريخ الفاتورة'],
  branch: ['branch', 'customer', 'store', 'outlet', 'location', 'ship to', 'delivered to', 'الفرع', 'العميل', 'الموقع', 'جهة التوريد'],
  invoice_no: ['invoice no', 'invoice number', 'invoice', 'inv no', 'document', 'doc no', 'reference', 'رقم الفاتورة', 'الفاتورة', 'المرجع', 'رقم المستند'],
  amount: ['amount', 'total', 'net amount', 'invoice amount', 'debit', 'grand total', 'المبلغ', 'الإجمالي', 'إجمالي', 'مدين', 'قيمة الفاتورة'],
};
const BI_ST_LABEL = { date: 'Date', branch: 'Branch', invoice_no: 'Invoice number', amount: 'Amount' };
async function biStatementsTab(box, query, { statements }) {
  if (query.id) return biStatementView(box, query.id);
  const sups = (await GET('/api/branch-invoices/lists')).suppliers;
  const m0 = prevMonth(monthNow());
  const st = { rows: null, header: 0, map: {}, name: '' };
  box.innerHTML = `${biFin() ? `<form class="card card-b stack no-print" id="bisf">
      <div class="filters" style="padding:0;border:0;box-shadow:none"><label class="f">Supplier<select class="input" name="supplier_id" required>${opt('', 'Select supplier ▾', '')}${sups.map((s) => opt(s.id, s.supplier_name, '')).join('')}</select></label>
        <label class="f">From<input class="input" type="date" name="from" value="${m0}-01" required></label><label class="f">To<input class="input" type="date" name="to" value="${monthEndC(m0)}" max="${state.me.today}" required></label>
        <label class="row" style="gap:6px;font-weight:600;align-self:flex-end"><input type="checkbox" name="vat" checked> The statement amounts include VAT</label></div>
      <div class="row" style="flex-wrap:wrap"><label class="btn primary" for="bisfile">Upload the statement (Excel or CSV)</label><input type="file" id="bisfile" accept=".xlsx,.csv,.txt" hidden><span class="muted">or paste its lines below: date, branch, invoice number, amount — in any order, with a heading row if you can.</span></div>
      <textarea class="input" name="text" rows="5" dir="ltr" placeholder="Date	Branch	Invoice	Amount&#10;01/12/2026	Jish	INV-1001	1150.00"></textarea>
      <div id="bisprev"></div>
      <div class="row"><div class="grow muted">Every line is matched to a photo by invoice number, or by the same amount in the same branch on the same day. The result is saved for accounts and HR.</div><button class="btn primary" id="bisgo" disabled>Import and match</button></div></form>` : ''}
    <div class="card"><div class="card-h"><h2>Statements imported</h2></div><div class="tbl-wrap"><table class="t"><thead><tr><th>Supplier</th><th>Period</th><th>File</th><th class="num">Lines</th><th class="num">To look at</th><th class="num">To settle</th><th>Imported</th><th></th></tr></thead><tbody>
      ${statements.map((s) => `<tr><td data-noi18n>${esc(s.supplier_name)}</td><td>${fmtDate(s.from_date)} – ${fmtDate(s.to_date)}</td><td class="muted" data-noi18n>${esc(s.file_name || '')}</td><td class="num">${s.line_count}</td><td class="num">${s.problem_count}</td><td class="num">${s.open_count ? `<b>${s.open_count}</b>` : '0'}</td>
        <td class="muted">${fmtTime(s.created_at)} · <span data-noi18n>${esc(s.created_by_name)}</span></td><td><a class="btn sm" href="#/branch-invoices?tab=statements&id=${s.id}">Open</a></td></tr>`).join('') || emptyRow(8, 'No statement imported yet. At month end, upload each supplier’s statement here and every line is checked against the branch photos.')}
    </tbody></table></div></div>`;
  if (!biFin()) return;
  const form = $('#bisf', box), prev = $('#bisprev', box), go = $('#bisgo', box);
  const has = (k) => st.map[k] !== '' && st.map[k] != null;
  const lines = () => st.rows.slice(st.header + 1).filter((r) => r.some((c) => String(c ?? '').trim())).map((r) => ({ date: biDate(r[st.map.date]), branch: has('branch') ? r[st.map.branch] : '', invoice_no: has('invoice_no') ? r[st.map.invoice_no] : '', amount: String(r[st.map.amount] ?? '').replace(/−/g, '-').replace(/[^\d.\-()]/g, '') }));
  const draw = () => {
    if (!st.rows) { prev.innerHTML = ''; go.disabled = true; return; }
    const heads = st.rows[st.header] || [];
    const sel = (k) => `<label class="f">${BI_ST_LABEL[k]}<select class="input" data-col="${k}">${opt('', '— none —', st.map[k])}${heads.map((h, i) => opt(i, `${String.fromCharCode(65 + (i % 26))}: ${String(h ?? '').slice(0, 30) || '…'}`, st.map[k])).join('')}</select></label>`;
    const sample = lines().slice(0, 5);
    prev.innerHTML = `<div class="stack" style="gap:8px"><div class="row" style="flex-wrap:wrap"><b>Columns</b><span class="muted">(${st.rows.length - st.header - 1} lines${st.name ? ` · <span data-noi18n>${esc(st.name)}</span>` : ''})</span>
        <label class="f">Heading row<select class="input" data-head>${st.rows.slice(0, 10).map((r, i) => opt(i, `${i + 1}: ${r.filter(Boolean).slice(0, 3).join(' · ').slice(0, 40)}`, st.header)).join('')}</select></label></div>
      <div class="filters" style="padding:0;border:0;box-shadow:none">${['date', 'branch', 'invoice_no', 'amount'].map(sel).join('')}</div>
      ${has('amount') ? `<div class="tbl-wrap"><table class="t"><thead><tr><th>Date</th><th>Branch</th><th>Invoice no.</th><th class="num">Amount</th></tr></thead><tbody>${sample.map((l) => `<tr><td data-noi18n>${esc(l.date || '')}</td><td data-noi18n>${esc(l.branch || '')}</td><td data-noi18n>${esc(l.invoice_no || '')}</td><td class="num" data-noi18n>${esc(l.amount)}</td></tr>`).join('')}</tbody></table></div>` : '<div class="note bad">Choose the Amount column.</div>'}</div>`;
    go.disabled = !has('amount');
    $('[data-head]', prev).onchange = (e) => { st.header = Number(e.target.value); st.map = SheetReader.detect([st.rows[st.header]], BI_ST_FIELDS).mapping; draw(); };
    for (const s of $$('[data-col]', prev)) s.onchange = (e) => { st.map[e.target.dataset.col] = e.target.value === '' ? '' : Number(e.target.value); draw(); };
  };
  const load = (rows, name) => {
    st.rows = rows; st.name = name;
    const d = SheetReader.detect(rows, BI_ST_FIELDS); st.header = d.header_row; st.map = d.mapping;
    if (!d.score) { // no heading row: guess from the number of columns (pasted lines usually come without one)
      const w = rows[0]?.length || 0; st.header = -1;
      st.map = w >= 4 ? { date: 0, branch: 1, invoice_no: 2, amount: 3 } : w === 3 ? { date: 0, branch: '', invoice_no: 1, amount: 2 } : { date: '', branch: '', invoice_no: 0, amount: Math.max(w - 1, 0) };
    }
    draw();
  };
  $('#bisfile', box).onchange = async (e) => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    try { const sheets = (await SheetReader.read(f)).filter((s) => s.rows.length); if (!sheets.length) throw new Error('The file has no rows'); load(sheets[0].rows, f.name); form.elements.text.value = ''; } catch (err) { toast(err.message, true); }
  };
  form.elements.text.oninput = () => { const t = form.elements.text.value.trim(); if (!t) { st.rows = null; draw(); return; } const sheets = SheetReader.parseCsv(t.includes('\t') ? t : t.replace(/ {2,}|;/g, '\t')); load(sheets[0]?.rows || [], ''); };
  form.onsubmit = async (e) => {
    e.preventDefault();
    const fd = new FormData(form), ls = lines();
    if (!ls.length) return toast('The statement has no lines', true);
    await busy(go, async () => {
      const r = await api('POST', '/api/branch-invoices/statements', { supplier_id: fd.get('supplier_id'), from: fd.get('from'), to: fd.get('to'), includes_vat: !!fd.get('vat'), file_name: st.name, lines: ls });
      toast(r.counts.open ? `${r.counts.open} line(s) need a look` : 'The statement agrees with the photos');
      location.hash = `#/branch-invoices?tab=statements&id=${r.id}`;
    });
  };
}
// A statement date in any common shape → YYYY-MM-DD, else as typed (the server then matches without the date).
function biDate(v) {
  const s = String(v ?? '').trim(); if (!s) return '';
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const m = s.match(/^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{2,4})/);
  if (m) { const y = m[3].length === 2 ? '20' + m[3] : m[3]; return `${y}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`; }
  return s;
}
async function biStatementView(box, id) {
  const r = await GET('/api/branch-invoices/statements/' + id);
  const c = r.counts;
  const line = (l) => `<tr class="${['MATCH', 'CREDIT'].includes(l.result) ? '' : l.resolved_at ? '' : 'row-bad'}"><td class="muted">${l.row_no}</td><td>${l.line_date ? fmtDate(l.line_date) : '—'}</td><td data-noi18n>${esc(l.branch_name || l.branch_text || '—')}</td><td data-noi18n>${esc(l.invoice_no || '—')}</td><td class="num">${sar(l.amount_h)}</td>
      <td>${biBadge(BI_RESULT, l.result)}${l.resolved_at ? `<div class="muted">${say('Settled', 'سُوّي')}: <span data-noi18n>${esc(l.resolve_note)}</span> · <span data-noi18n>${esc(l.resolved_by_name || '')}</span></div>` : ''}</td>
      <td>${l.invoice_id ? `${biThumb(l.invoice_id)} <span class="muted"><span data-noi18n>${esc(l.our_branch_name)}</span> · ${fmtDate(l.invoice_date)}${l.our_invoice_no && l.our_invoice_no !== l.invoice_no ? ` · <span data-noi18n>${esc(l.our_invoice_no)}</span>` : ''}</span>` : '—'}</td>
      <td class="num">${l.invoice_id ? sar(l.ours_h) : '—'}</td><td class="num ${l.diff_h ? 'neg' : ''}">${l.diff_h ? sar(l.diff_h) : '—'}</td>
      <td>${biWork() && !['MATCH', 'CREDIT'].includes(l.result) ? (l.resolved_at ? `<button class="btn sm" data-line="${l.id}" data-undo="1">Reopen</button>` : `<button class="btn sm" data-line="${l.id}">Settle</button>`) : ''}</td></tr>`;
  box.innerHTML = `<div class="row no-print" style="justify-content:space-between;flex-wrap:wrap"><a class="btn" href="#/branch-invoices?tab=statements">Back</a><span class="row">${exportBtns()}${biFin() ? '<button class="btn danger" id="bisrm">Remove this statement</button>' : ''}</span></div>
    <div class="note ${c.open || c.not_on ? 'bad' : 'ok'}"><b>${c.open || c.not_on ? `<span data-noi18n>${c.open + c.not_on}</span> line(s) need a look` : 'The statement agrees with the branch photos.'}</b> · <span data-noi18n>${esc(r.supplier_name)}</span> · ${fmtDate(r.from_date)} – ${fmtDate(r.to_date)} · <span class="muted">${fmtTime(r.created_at)} · <span data-noi18n>${esc(r.created_by_name)}</span></span></div>
    <div class="tiles"><div class="card tile money-t"><div class="v">${sar(r.totals.statement_h)}</div><div class="l">Statement total (SAR)</div></div>
      <div class="card tile"><div class="v" data-noi18n>${c.match}</div><div class="l">Agree</div></div><div class="card tile ${c.differs ? 'hot' : ''}"><div class="v" data-noi18n>${c.differs}</div><div class="l">Amount differs</div></div>
      <div class="card tile ${c.no_photo ? 'hot' : ''}"><div class="v" data-noi18n>${c.no_photo}</div><div class="l">No photo</div></div><div class="card tile ${c.not_on ? 'hot' : ''}"><div class="v" data-noi18n>${c.not_on}</div><div class="l">Photos not on the statement</div></div></div>
    <div class="card"><div class="card-h"><h2>Statement lines</h2>${r.includes_vat ? '' : '<span class="muted">Amounts lifted by VAT to compare with the photos</span>'}</div><div class="tbl-wrap"><table class="t"><thead><tr><th>Row</th><th>Date</th><th>Branch</th><th>Invoice no.</th><th class="num">Statement (SAR)</th><th>Result</th><th>Our photo</th><th class="num">Ours (SAR)</th><th class="num">Difference</th><th></th></tr></thead><tbody>${r.lines.map(line).join('')}</tbody></table></div></div>
    ${r.not_on_statement.length ? `<div class="card"><div class="card-h"><h2>Our photos, not on the statement</h2><span class="muted">SAR ${sar(r.totals.not_on_h)}</span></div><div class="tbl-wrap"><table class="t"><thead><tr><th>Date</th><th>Branch</th><th>Invoice no.</th><th class="num">Total (SAR)</th><th>Photo</th></tr></thead><tbody>
      ${r.not_on_statement.map((i) => `<tr><td>${fmtDate(i.invoice_date)}</td><td data-noi18n>${esc(i.branch_name)}</td><td data-noi18n>${esc(i.invoice_no || '—')}</td><td class="num">${sar(i.total_h)}</td><td>${biThumb(i.id)}</td></tr>`).join('')}</tbody></table></div>
      <div class="card-b muted">The supplier did not bill these, or billed them in another period. Check them before paying the statement.</div></div>` : ''}
    <div class="muted">Differences of up to SAR 0.10 count as agreeing. A line without a photo means the branch did not upload that invoice, or typed another total.</div>`;
  wireExport(box, `branch-statement-${r.supplier_name}-${r.to_date}`, () => [{ name: 'Statement', title: `${r.supplier_name} — ${r.from_date} to ${r.to_date}`, header: ['Row', 'Date', 'Branch', 'Invoice no.', 'Statement SAR', 'Result', 'Our branch', 'Our date', 'Ours SAR', 'Difference', 'Settled'].map(tr),
    rows: [...r.lines.map((l) => [l.row_no, l.line_date || '', l.branch_name || l.branch_text || '', l.invoice_no || '', sarNum(l.amount_h), tr(BI_RESULT[l.result][0]), l.our_branch_name || '', l.invoice_date || '', sarNum(l.ours_h), sarNum(l.diff_h), l.resolve_note || '']),
      ...r.not_on_statement.map((i) => ['', i.invoice_date, i.branch_name, i.invoice_no || '', '', tr('Not on the statement'), i.branch_name, i.invoice_date, sarNum(i.total_h), '', ''])] }]);
  box.addEventListener('click', async (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.id === 'bisrm') {
      if (!await modal({ title: 'Remove this statement?', body: '<p>Its lines are deleted and the photos it matched can be matched again by another import.</p>', ok: 'Remove', okClass: 'danger' })) return;
      await busy(b, async () => { await api('DELETE', `/api/branch-invoices/statements/${r.id}`); toast('Statement removed'); location.hash = '#/branch-invoices?tab=statements'; });
    } else if (b.dataset.line) {
      if (b.dataset.undo) return busy(b, async () => { await api('POST', `/api/branch-invoices/statement-lines/${b.dataset.line}/resolve`, { undo: true }); router(); });
      const why = await modal({ title: 'Settle this line', body: '<p>Write what was agreed: a credit note, the branch found the invoice, the supplier corrected the statement…</p>', ok: 'Settle', input: 'What was done' });
      if (!why) return;
      await busy(b, async () => { await api('POST', `/api/branch-invoices/statement-lines/${b.dataset.line}/resolve`, { note: why }); toast('Settled'); router(); });
    }
  });
}

async function biBoardTab(box, query) {
  const m = query.month || monthNow();
  const r = await GET('/api/branch-invoices/board?' + qs({ from: m + '-01', to: monthEndC(m) < state.me.today ? monthEndC(m) : state.me.today }));
  box.innerHTML = `<form class="filters no-print" id="bibf"><label class="f">Month<input class="input" type="month" name="month" value="${m}" max="${monthNow()}"></label><button class="btn">Show</button><span class="grow"></span>${exportBtns(false)}</form>
    <div class="card"><div class="tbl-wrap"><table class="t"><thead><tr><th>Branch</th><th class="num">Expected</th><th class="num">Uploaded</th><th class="num">Days with nothing</th><th class="num">Days with fewer</th><th class="num">Days with more</th><th class="num">“No delivery” days</th></tr></thead><tbody>
      ${r.rows.map((b) => `<tr class="${b.missing_days ? 'row-bad' : ''}"><td data-noi18n><b>${esc(b.branch_name)}</b></td><td class="num">${b.expected}</td><td class="num"><b>${b.uploaded}</b></td><td class="num ${b.missing_days ? 'neg' : ''}">${b.missing_days}</td><td class="num">${b.fewer}</td><td class="num">${b.more}</td><td class="num">${b.none}</td></tr>`).join('') || emptyRow(7, 'No branch is expected to receive supplier deliveries yet.', biFin() ? '#/branch-invoices?tab=suppliers' : '', 'Set the suppliers')}
    </tbody></table></div></div>
    <div class="muted">Each day up to yesterday: how many invoices the rules expect from every supplier against how many photos the branch uploaded.</div>`;
  $('#bibf', box).onsubmit = (e) => { e.preventDefault(); location.hash = '#/branch-invoices?' + qs({ tab: 'board', month: new FormData(e.target).get('month') }); };
  wireExport(box, `branch-invoice-board-${m}`, () => [{ name: 'Board', header: ['Branch', 'Expected', 'Uploaded', 'Days with nothing', 'Days with fewer', 'Days with more', 'No delivery days'].map(tr), rows: r.rows.map((b) => [b.branch_name, b.expected, b.uploaded, b.missing_days, b.fewer, b.more, b.none]) }]);
}

async function biRulesTab(box) {
  const [rules, { branches, suppliers: sups }] = await Promise.all([GET('/api/branch-invoices/rules'), GET('/api/branch-invoices/lists')]);
  const daysText = (ds) => (ds === '0123456' ? tr('Every day') : BI_DAYS.filter(([k]) => ds.includes(k)).map(([, l]) => tr(l)).join(', '));
  box.innerHTML = `<div class="note">Which suppliers deliver straight to the branches, and how many invoices a delivery day brings. A row for every branch can be overridden by a row for one branch (0 invoices = that branch is not served). Only these suppliers hold up the daily order.</div>
    ${biFin() ? `<form class="card card-b filters" id="birf"><label class="f">Supplier<select class="input" name="supplier_id" required>${opt('', 'Select supplier ▾', '')}${sups.map((s) => opt(s.id, s.supplier_name, '')).join('')}</select></label>
      <label class="f">Branch<select class="input" name="branch_id">${opt('', 'Every branch', '')}${branches.map((b) => opt(b.id, b.branch_name, '')).join('')}</select></label>
      <label class="f">Invoices per day<input class="input" name="per_day" type="number" min="0" max="20" value="1" style="width:90px"></label>
      <fieldset class="f" style="border:0;padding:0;margin:0"><legend style="font-weight:600;font-size:13px">Delivery days</legend><span class="row" style="gap:8px;flex-wrap:wrap">${BI_DAYS.map(([k, l]) => `<label class="row" style="gap:4px"><input type="checkbox" name="d${k}" checked> ${l}</label>`).join('')}</span></fieldset>
      <button class="btn primary">Save</button></form>` : ''}
    <div class="card"><div class="tbl-wrap"><table class="t"><thead><tr><th>Supplier</th><th>Branch</th><th class="num">Invoices per day</th><th>Delivery days</th>${biFin() ? '<th></th>' : ''}</tr></thead><tbody>
      ${rules.map((r) => `<tr><td data-noi18n><b>${esc(r.supplier_name)}</b></td><td>${r.branch_name ? `<span data-noi18n>${esc(r.branch_name)}</span>` : 'Every branch'}</td><td class="num">${r.per_day}</td><td>${daysText(r.days)}</td>${biFin() ? `<td><button class="btn sm" data-rm="${r.id}">Remove</button></td>` : ''}</tr>`).join('') || emptyRow(5, 'No supplier delivers to the branches yet. Add the bread, bun and drinks suppliers above; until then no order is held up.')}
    </tbody></table></div></div>`;
  if (!biFin()) return;
  $('#birf', box).onsubmit = async (e) => {
    e.preventDefault(); const fd = new FormData(e.target);
    await busy($('button.primary', e.target), async () => {
      await api('POST', '/api/branch-invoices/rules', { supplier_id: fd.get('supplier_id'), branch_id: fd.get('branch_id'), per_day: fd.get('per_day'), days: BI_DAYS.map(([k]) => k).filter((k) => fd.get('d' + k)).join('') });
      toast('Saved'); router();
    });
  };
  box.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-rm]'); if (!b) return;
    if (!await modal({ title: 'Remove this rule?', body: '<p>The branches will no longer be asked for this supplier’s invoices.</p>', ok: 'Remove', okClass: 'danger' })) return;
    await busy(b, async () => { await api('DELETE', `/api/branch-invoices/rules/${b.dataset.rm}`); router(); });
  });
}
