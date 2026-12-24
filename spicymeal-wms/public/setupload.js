'use strict';
/* SpicyMeal ERP — loading the lists accounts kept in Excel: expense categories, and recurring payments such as rents.
   Same way as suppliers (supplierload.js): the file is checked first and shown row by row; nothing is saved until "Load". */

const SU_CAT = {
  account: ['Books account', 'Account', 'Account code', 'حساب الدفاتر', 'الحساب', 'رمز الحساب'],
  main: ['Main category', 'Under', 'الفئة الرئيسية', 'تحت'],
  name_en: ['English name', 'Name (English)', 'الاسم الإنجليزي', 'الاسم بالإنجليزية'],
  name_ar: ['Arabic name', 'Name (Arabic)', 'الاسم العربي', 'الاسم بالعربية'],
};
const SU_CAT_LABEL = { name_ar: 'Arabic name', name_en: 'English name', main: 'Main category', account: 'Books account' };
const SU_RC = {
  prepaid_from: ['As at (the day before the books start)', 'كما في (اليوم السابق لبدء الدفاتر)'],
  prepaid_until: ['Paid up to', 'مدفوع حتى'],
  prepaid: ['Already paid, not used yet (SAR)', 'مدفوع ولم يُستهلك بعد (ريال)'],
  spread: ['Spread over its months', 'توزيع على أشهره'],
  vat_included: ['Includes VAT', 'يشمل الضريبة'],
  start_date: ['Next due date', 'First due date', 'تاريخ الاستحقاق القادم', 'تاريخ أول استحقاق'],
  end_date: ['Last date', 'التاريخ الأخير'],
  frequency: ['How often', 'كل كم', 'التكرار'],
  amount: ['Amount (SAR)', 'Amount', 'المبلغ (ريال)', 'المبلغ'],
  category: ['Category', 'الفئة'],
  cost_centers: ['Cost center', 'Cost centers', 'مركز التكلفة', 'مراكز التكلفة'],
  method: ['Payment method', 'طريقة الدفع'],
  reference: ['Account / contract number', 'رقم الحساب / العقد'],
  payee: ['Paid to', 'يُدفع إلى'],
  notes: ['Notes', 'ملاحظات'],
  name: ['Payment name', 'اسم الدفعة'],
};
const SU_RC_LABEL = { name: 'Payment name', payee: 'Paid to', category: 'Category', amount: 'Amount (SAR)', frequency: 'How often', start_date: 'Next due date', cost_centers: 'Cost center', vat_included: 'Includes VAT', spread: 'Spread over its months', prepaid: 'Already paid, not used yet (SAR)',
  prepaid_from: 'As at (the day before the books start)', prepaid_until: 'Paid up to', reference: 'Account / contract number', method: 'Payment method', end_date: 'Last date', notes: 'Notes' };
const SU_ACT = { ADD: ['New', 'b-RECEIVED'], UPDATE: ['Will change', 'b-SUBMITTED'], SAME: ['Already here', 'b-DRAFT'], PROBLEM: ['Has a problem', 'b-REJECTED'] };

/* One upload page. o: title, sub, back, allowed, denied, steps, note, fields, labels, need, sheet, heads, detail(row), url, ask(r) → extra body or null, done(r) */
function suPage(main, o) {
  main.innerHTML = head(o.title, o.sub, `<a class="btn" href="${o.back}">Back</a>${o.allowed ? `<button class="btn" id="suform">Download Excel form</button>${slFileBtn}` : ''}`) + `<div class="stack">
    ${o.allowed ? '' : `<div class="note">${o.denied}</div>`}
    <div class="card card-b"><h2 style="margin-top:0">How it works</h2><ol style="margin:0;padding-inline-start:20px;line-height:1.9">${o.steps.map((s) => `<li>${s}</li>`).join('')}</ol><div class="muted" style="margin-top:8px">${o.note}</div></div>
    <div id="subox"></div></div>`;
  if (!o.allowed) return;
  $('#suform', main).onclick = () => { try { XLSX.download(o.sheet[0], [{ name: o.sheet[1], header: Object.values(o.labels).map(tr), rows: [] }]); } catch (e) { toast(e.message, true); } };
  const box = $('#subox', main);
  slUpload(main, async (f) => {
    const file = await slRead(f, o.fields, o.need, o.labels);
    const r = await api('POST', o.url, { rows: file.rows });
    const order = { PROBLEM: 0, ADD: 1, UPDATE: 2, SAME: 3 }, n = r.counts, load = n.ADD + n.UPDATE;
    state.dirty = true;
    box.innerHTML = `<div class="card card-b stack"><h2 style="margin:0"><span>Check the file</span> · ${slText(file.name)}</h2>
      <div class="tiles">${Object.entries(SU_ACT).map(([k, v]) => `<div class="card tile ${k === 'PROBLEM' && n[k] ? 'hot' : ''}"><div class="v" data-noi18n>${n[k]}</div><div class="l">${v[0]}</div></div>`).join('')}</div>
      ${file.unused.length ? `<div class="muted"><span>Columns not in the file:</span> ${file.unused.map((k) => `<span>${o.labels[k]}</span>`).join(' · ')}</div>` : ''}
      ${n.PROBLEM ? '<div class="note warn">Rows with a problem are left out. Correct them in the file and upload it again: what is already loaded is not added twice.</div>' : ''}
      <div class="tbl-wrap" style="max-height:560px;overflow:auto"><table class="t"><thead><tr><th>Row</th>${o.heads}<th>Result</th></tr></thead><tbody>
        ${[...r.rows].sort((a, b) => order[a.action] - order[b.action] || a.row - b.row).map((x) => `<tr class="${x.action === 'PROBLEM' ? 'row-bad' : ''}"><td class="muted" data-noi18n>${x.row}</td>${o.detail(x)}
          <td><span class="badge ${SU_ACT[x.action][1]}">${SU_ACT[x.action][0]}</span>${x.error ? `<div class="neg">${esc(x.error)}</div>` : ''}</td></tr>`).join('')}</tbody></table></div>
      <div class="row"><div class="grow muted">Nothing is saved until you press the button.</div><button class="btn" id="sustop">Cancel</button><button class="btn primary" id="sugo" ${load ? '' : 'disabled'}><span>Load</span> <span data-noi18n>(${load})</span></button></div></div>`;
    $('#sustop', box).onclick = () => { state.dirty = false; router(); };
    $('#sugo', box).onclick = (e) => busy(e.target, async () => {
      const extra = o.ask ? await o.ask(r) : {};
      if (!extra) return;
      const out = await api('POST', o.url, { rows: file.rows, commit: true, ...extra });
      state.dirty = false; o.done(out);
    });
    box.scrollIntoView({ behavior: 'smooth' });
  });
}

async function CategoriesImport(main) {
  suPage(main, { title: 'Upload expense categories', sub: 'Add many expense categories at once from an Excel or CSV file', back: '#/expense-categories', allowed: isAdm(), denied: 'Only the administrator can upload expense categories.',
    steps: ['Download the Excel form.', 'Fill in one category on each row, with its Arabic and English names. For a subcategory, write the main category it belongs to.', 'Upload it and check each row before anything is saved.'],
    note: 'Books account: leave it empty to use the account of the main category, write “new” to give a subcategory an account of its own, or write the code of an account that is already in the chart of accounts.',
    fields: SU_CAT, labels: SU_CAT_LABEL, need: ['name_en', 'name_ar'], sheet: ['expense-categories', 'Expense categories'], url: '/api/expense-categories/import',
    heads: '<th>Arabic name</th><th>English name</th><th>Main category</th><th>Books account</th>',
    detail: (x) => { const v = x.values || {}; return `<td data-noi18n><b>${esc(v.name_ar || x.name || '—')}</b></td><td>${slText(v.name_en || '—')}</td><td>${slText(v.main || '—')}</td>
      <td>${v.account_name ? catName(v.account_name.en, v.account_name.ar) : !v.name_en ? '—' : v.account === 'new' || !v.main ? 'Its own account' : 'Same as the main category'}${x.was ? `<div class="muted"><span>was</span> ${catName(x.was.en, x.was.ar)}</div>` : ''}</td>`; },
    done: (r) => { toast(`${r.counts.ADD} categories added, ${r.counts.UPDATE} updated`); location.hash = '#/expense-categories'; } });
}

async function RecurringImport(main) {
  suPage(main, { title: 'Upload recurring payments', sub: 'Add rents and other payments that repeat, from an Excel or CSV file', back: '#/recurring', allowed: canPay(), denied: 'Only accounts and the CFO can upload recurring payments.',
    steps: ['Load the cost centers and expense categories first.', 'Download the Excel form and fill in one payment on each row.', 'Upload it and check each row before anything is saved.'],
    note: 'How often: for example Every 6 months, Every year or Every 354 days (a Hijri year). To split a payment, write the cost center codes with their shares: B11 40%; B04 60%.',
    fields: SU_RC, labels: SU_RC_LABEL, need: ['name', 'payee', 'category', 'amount', 'frequency', 'start_date'], sheet: ['recurring-payments', 'Recurring payments'], url: '/api/recurring/import',
    heads: '<th>Payment</th><th>Paid to</th><th>Cost center</th><th>How often</th><th>Next due date</th><th class="num">Amount (SAR)</th><th class="num">Already paid, not used yet (SAR)</th>',
    detail: (x) => { const s = x.show; return `<td data-noi18n><b>${esc(x.name || '—')}</b>${x.code ? ` <span class="code">${esc(x.code)}</span>` : ''}</td>${s ? `<td>${slText(s.payee)}<div class="muted">${catName(s.category_en, s.category_ar)}</div></td>
      <td>${x.centers.map((c) => `<div data-noi18n>${esc(ccLabel(c))}${x.centers.length > 1 ? ` <b>${pct(c.percent_bp)}</b>` : ''}</div>`).join('') || '<span class="muted">Not set</span>'}</td>
      <td>${rcFreq(s)}${s.spread ? '<div class="muted">Cost spread over its months</div>' : ''}</td><td>${fmtDate(s.start_date)}</td><td class="num"><b>${sar(s.amount_h)}</b>${s.vat_included ? '<div class="muted">Includes VAT</div>' : ''}</td><td class="num">${s.prepaid_h ? `${sar(s.prepaid_h)}<div class="muted"><span>up to</span> <span data-noi18n>${fmtDate(s.prepaid_until)}</span></div>` : '—'}</td>` : '<td>—</td><td>—</td><td>—</td><td>—</td><td class="num">—</td><td class="num">—</td>'}`; },
    ask: async (r) => { if (!r.needs_approval) return {}; const reason = await modal({ title: 'Send these payments to the CFO?', body: 'Each one waits for the CFO’s approval. No due payment is created until then.', ok: 'Send to the CFO', input: 'Reason' }); return reason ? { reason } : null; },
    done: (r) => { toast(r.needs_approval ? 'Sent to the CFO for approval' : `${r.counts.ADD} recurring payments added`); location.hash = r.needs_approval ? '#/recurring?status=approval' : '#/recurring'; } });
}
