'use strict';
/* Branch checklists (#/checklists).
   The branch: today's lists, filled line by line (a tick, a measured value, a note, a photo), then finished.
   The office: what was finished and missed per branch, the problems reported, and (administrator) the lists themselves. */

// say(): 'Closing', 'Cleaning', 'Open', 'Problem', 'Number' and 'Answer' already mean something else elsewhere in the ERP
const CHK_KIND = { OPENING: 'Opening', CLOSING: say('Closing', 'الإغلاق'), CLEANING: say('Cleaning', 'النظافة'), FOOD_SAFETY: 'Food safety', OTHER: 'Other' };
const CHK_STATE = { TODO: ['Not started', ''], OPEN: ['Started', 'b-ACCEPTED'], DONE: ['Finished', 'b-RECEIVED'], DUE: ['Due today', ''], MISSED: ['Missed', 'b-REJECTED'] };
const CHK_RESULT = { OK: ['OK', 'b-RECEIVED'], FAIL: [say('Problem', 'مشكلة'), 'b-REJECTED'], NA: ['Not applicable', ''] };
const CHK_OPEN = say('Open', 'فتح'), CHK_ANSWER = say('Answer', 'الإجابة');
const CHK_DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const chkKind = (k) => CHK_KIND[k] || esc(k);
const chkBadge = (s) => `<span class="badge ${CHK_STATE[s]?.[1] || ''}">${CHK_STATE[s]?.[0] || esc(s)}</span>`;
const chkResult = (r) => (r ? `<span class="badge ${CHK_RESULT[r]?.[1] || ''}">${CHK_RESULT[r]?.[0] || esc(r)}</span>` : '');
// names and lines are typed by the office in English and, if they wish, in Arabic
const chkName = (o) => `<span data-noi18n dir="auto">${esc(LANG === 'ar' && o.name_ar ? o.name_ar : o.name)}</span>`;
const chkText = (i) => (LANG === 'ar' && i.text_ar ? `<div data-noi18n dir="auto">${esc(i.text_ar)}</div>`
  : `<div data-noi18n dir="auto">${esc(i.text_en)}</div>${i.text_ar ? `<div class="ar" data-noi18n dir="auto">${esc(i.text_ar)}</div>` : ''}`);
const chkNum = (v) => (v < 0 ? `\u200e${v}` : v);   // the mark keeps the minus on the left of the number in Arabic text
const chkRange = (i) => (i.min_value != null && i.max_value != null ? say(`${i.min_value} to ${i.max_value}`, `من ${chkNum(i.min_value)} إلى ${chkNum(i.max_value)}`)
  : i.max_value != null ? say(`at most ${i.max_value}`, `${chkNum(i.max_value)} كحد أقصى`) : say(`at least ${i.min_value}`, `${chkNum(i.min_value)} كحد أدنى`));
const chkPhotos = (ids, canTakeOff) => (ids && ids.length ? `<span class="thumbs">${ids.map((p) => (canTakeOff ? `<span class="thumb"><a href="/api/checklists/photos/${p}" target="_blank" rel="noopener" style="display:block;height:100%"><img src="/api/checklists/photos/${p}" alt="Photo" loading="lazy"></a><button type="button" class="thumb-x" data-photo-off="${p}" aria-label="Remove photo">×</button></span>` : `<a class="thumb" href="/api/checklists/photos/${p}" target="_blank" rel="noopener"><img src="/api/checklists/photos/${p}" alt="Photo" loading="lazy"></a>`)).join('')}</span>` : '');
const chkDaysText = (days) => (days.length === 7 ? 'Every day' : days.split('').map((d) => tr(CHK_DAYS[Number(d)])).join(say(', ', '، ')));
const chkSaid = (i) => [i.value != null ? `<span data-noi18n>${esc(chkNum(i.value))}</span>` : '', i.note ? `<span data-noi18n dir="auto">${esc(i.note)}</span>` : ''].filter(Boolean).join(' · ');
const chkJob = (i) => (i.maint_job_id ? (state.me.role === 'BRANCH' ? `<a href="#/maintenance/${i.maint_job_id}" data-noi18n>${esc(i.maint_number)}</a>` : `<span data-noi18n>${esc(i.maint_number)}</span>`) : '');

async function Checklists(main, params, query) {
  return state.me.role === 'BRANCH' ? ChecklistsBranch(main) : ChecklistsOffice(main, params, query);
}

// ───────────────────────── the branch ─────────────────────────
async function ChecklistsBranch(main) {
  const d = await GET('/api/checklists/today');
  const act = (l) => (l.status === 'DONE' ? `<a class="btn sm" href="#/checklists/fill/${l.template_id}">${CHK_OPEN}</a>`
    : `<a class="btn sm primary" href="#/checklists/fill/${l.template_id}">${l.status === 'OPEN' ? 'Continue' : 'Fill'}</a>`);
  main.innerHTML = head('Checklists', `${fmtDate(d.day)} · fill each checklist once a day`) + `<div class="stack">
    <div class="note">A checklist counts for the day once you press “Finish checklist”. The day ends at 4:00 in the morning.</div>
    <div class="card"><div class="card-h"><h2>Today</h2></div><div class="tbl-wrap"><table class="t"><thead><tr><th>Checklist</th><th>Kind</th><th class="num">Lines answered</th><th class="num">Problems</th><th>State</th><th></th></tr></thead><tbody>
      ${d.lists.map((l) => `<tr><td><b>${chkName(l)}</b></td><td>${chkKind(l.kind)}</td><td class="num" data-noi18n>${l.answered} / ${l.lines}</td><td class="num ${l.problems ? 'neg' : ''}">${l.problems}</td><td>${chkBadge(l.status)}</td><td>${act(l)}</td></tr>`).join('') || '<tr><td colspan="6" class="empty">No checklist is due today.</td></tr>'}
    </tbody></table></div></div>
    <div class="card"><div class="card-h"><h2>Last 14 days</h2></div><div class="tbl-wrap"><table class="t"><thead><tr><th>Date</th><th class="num">Checklists due</th><th class="num">Finished</th></tr></thead><tbody>
      ${d.earlier.map((e) => `<tr><td><b>${fmtDate(e.date)}</b></td><td class="num">${e.due}</td><td class="num ${e.done < e.due ? 'neg' : ''}">${e.done}</td></tr>`).join('') || '<tr><td colspan="3" class="empty">No checklist was due.</td></tr>'}
    </tbody></table></div></div></div>`;
}

async function ChecklistFill(main, { id }) {
  let r;
  try { r = await GET('/api/checklists/today/' + encodeURIComponent(id)); } catch (e) { toast(e.message, true); location.replace('#/checklists'); return; }
  const done = r.status === 'DONE';
  const answerCell = (i) => {
    if (done) return `${chkResult(i.result)}${i.value != null ? ` <b data-noi18n>${esc(chkNum(i.value))}</b>` : ''}`;
    const seg = (list) => `<div class="seg small">${list.map(([k, l]) => `<button type="button" data-ans="${k}" class="${i.result === k ? 'on' : ''}">${l}</button>`).join('')}</div>`;
    if (i.answer === 'NUMBER') return `<div class="row" style="gap:8px;flex-wrap:wrap"><input class="input" dir="ltr" data-val inputmode="${(i.min_value ?? 0) < 0 || (i.max_value ?? 0) < 0 ? 'text' : 'decimal'}" style="width:100px" value="${i.value ?? ''}" aria-label="Measured value">
      <button type="button" class="btn sm" data-num>Save</button>${seg([['NA', 'Not applicable']])}${i.result && i.result !== 'NA' ? chkResult(i.result) : ''}</div>`;
    return seg([['OK', 'OK'], ['FAIL', CHK_RESULT.FAIL[0]], ['NA', 'Not applicable']]);
  };
  const detailCell = (i) => {
    const bits = [];
    if (i.note) bits.push(`<div data-noi18n dir="auto">${esc(i.note)}</div>`);
    if (i.maint_job_id) bits.push(`<div class="muted">Maintenance request ${chkJob(i)}</div>`);
    if (i.photo_ids.length) bits.push(chkPhotos(i.photo_ids, !done));
    if (!done && i.result) {
      bits.push(`<div class="row" style="gap:8px;flex-wrap:wrap">${i.photo_ids.length < 3 ? '<label class="btn sm"><input type="file" accept="image/*" hidden data-photo>Add photo</label>' : ''}${i.result === 'FAIL' ? '<button type="button" class="btn sm" data-problem>Problem details</button>' : ''}</div>`);
    }
    return bits.join('') || (i.needs_photo && !done ? '<span class="muted">Answer the line, then add its photo.</span>' : '');
  };
  main.innerHTML = head('Checklist', `<b>${chkName(r)}</b> · ${chkKind(r.kind)} · ${fmtDate(r.day)}`, '<a class="btn" href="#/checklists">Back</a>') + `<div class="stack">
    ${done ? `<div class="note ok">A finished checklist cannot be changed. <span data-noi18n>${fmtTime(r.done_at)}</span></div>` : ''}
    <div class="card"><div class="tbl-wrap"><table class="t"><thead><tr><th>What to check</th><th>${CHK_ANSWER}</th><th>Note and photos</th></tr></thead><tbody>
      ${r.items.map((i) => `<tr data-item="${i.id}"><td>${chkText(i)}${i.answer === 'NUMBER' ? `<div class="muted">Allowed: <span data-noi18n>${chkRange(i)}</span></div>` : ''}${i.needs_photo ? '<div><span class="badge">Photo needed</span></div>' : ''}</td>
        <td>${answerCell(i)}</td><td>${detailCell(i)}</td></tr>`).join('')}
    </tbody></table></div></div>
    ${done ? '' : `<div class="actionbar"><div class="grow"><b data-noi18n>${r.answered} / ${r.items.length}</b> <span>lines answered</span>${r.problems ? ` · <b class="neg" data-noi18n>${r.problems}</b> <span class="neg">${r.problems === 1 ? 'problem reported' : 'problems reported'}</span>` : ''}</div><button class="btn primary lg" id="chk-finish">Finish checklist</button></div>`}</div>`;
  if (done) return;
  const itemOf = (el) => r.items.find((i) => i.id === Number(el.closest('tr').dataset.item));
  const send = (body) => api('POST', `/api/checklists/today/${r.template_id}/answer`, body);
  const problem = async (i, value) => {
    const cats = i.maint_job_id ? [] : (await GET('/api/maint/meta')).categories;
    const ok = await formModal({ title: 'Report a problem', ok: 'Save',
      fields: [{ name: 'note', label: 'What is the problem?', type: 'textarea', value: i.note || '', required: i.answer !== 'NUMBER', full: true },
        ...(i.maint_job_id ? [] : [{ name: 'raise', label: 'Maintenance request', options: [['', 'No request'], ['1', 'Open a maintenance request']] },
          { name: 'category', label: 'Kind of repair', options: cats.map((c) => [c.code, c.label]), value: 'OTHER' }])],
      save: async (v) => { await send({ item_id: i.id, result: 'FAIL', value, note: v.note, raise_request: !!v.raise, category: v.category }); } });
    if (ok) { toast('Saved'); router(); }
  };
  main.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-ans], [data-num], [data-problem], [data-photo-off]');
    if (!b) return;
    const i = itemOf(b);
    if (b.dataset.photoOff !== undefined) return busy(b, async () => {
      if (!await modal({ title: 'Remove this photo?', ok: 'Remove photo', okClass: 'danger', cancel: 'Keep' })) return;
      await api('DELETE', '/api/checklists/photos/' + b.dataset.photoOff); toast('Photo removed'); router();
    });
    if (b.dataset.problem !== undefined) return busy(b, () => problem(i, i.value));
    if (b.dataset.ans === 'FAIL') return busy(b, () => problem(i, null));
    await busy(b, async () => {
      if (b.dataset.num !== undefined) {
        const out = await send({ item_id: i.id, value: $('[data-val]', b.closest('tr')).value, note: i.note });
        if (out.items.find((x) => x.id === i.id).result === 'FAIL') toast('Outside the allowed range: saved as a problem', true);
      } else await send({ item_id: i.id, result: b.dataset.ans });
      router();
    });
  });
  main.addEventListener('change', async (e) => {
    if (!e.target.matches('[data-photo]') || !e.target.files[0]) return;
    const i = itemOf(e.target), file = e.target.files[0];
    e.target.value = ''; e.target.disabled = true;   // one photo at a time, and the same file can be chosen again
    try {
      await api('POST', `/api/checklists/answers/${i.answer_id}/photos`, { data: await shrinkPhoto(file) });
      toast('Photo added'); router();
    } catch (err) { toast(err.message, true); e.target.disabled = false; }
  });
  $('#chk-finish', main).onclick = (e) => busy(e.target, async () => {
    if (!await modal({ title: 'Finish this checklist?', body: '<p>A finished checklist cannot be changed.</p>', ok: 'Finish checklist' })) return;
    await api('POST', `/api/checklists/today/${r.template_id}/finish`);
    toast('Checklist finished'); location.hash = '#/checklists';
  });
}

// ───────────────────────── the office ─────────────────────────
const chkTabs = (tab) => `<div class="seg" style="margin-bottom:14px">${[['results', 'Results'], ['lists', say('The lists', 'القوائم')]].map(([k, l]) => `<a class="${k === tab ? 'on' : ''}" href="#/checklists?tab=${k}">${l}</a>`).join('')}</div>`;
async function ChecklistsOffice(main, params, query) {
  return query.tab === 'lists' ? ChecklistLists(main) : ChecklistResults(main, query);
}
async function chkOpenRun(runId) {
  const v = await GET('/api/checklists/runs/' + runId);
  dialog({ rawTitle: true, title: `${LANG === 'ar' && v.name_ar ? v.name_ar : v.name} · ${v.branch_name} · ${fmtDate(v.run_date)}`, ok: 'Close', cancel: null,
    body: `<div class="tbl-wrap"><table class="t compact"><thead><tr><th>What to check</th><th>${CHK_ANSWER}</th><th>Note and photos</th></tr></thead><tbody>${v.items.map((i) => `<tr><td>${chkText(i)}</td>
      <td>${chkResult(i.result)}${i.value != null ? ` <b data-noi18n>${esc(chkNum(i.value))}</b>` : ''}</td><td>${i.note ? `<div data-noi18n dir="auto">${esc(i.note)}</div>` : ''}${i.maint_job_id ? `<div class="muted">Maintenance request ${chkJob(i)}</div>` : ''}${chkPhotos(i.photo_ids)}</td></tr>`).join('') || '<tr><td colspan="3" class="empty">Nothing was answered.</td></tr>'}</tbody></table></div>` });
}
async function ChecklistResults(main, query) {
  const r = await GET('/api/checklists/results?' + qs({ from: query.from || '', to: query.to || '', branch_id: query.branch_id || '' }));
  const pct = (v) => (v == null ? '<span class="muted">—</span>' : `<span data-noi18n>${v}%</span>`);
  const noLists = !r.has_templates ? `<div class="note">No checklist has been written yet. ${r.can_edit ? 'Write the first one under “The lists”.' : 'The administrator writes them under “The lists”.'}</div>` : '';
  main.innerHTML = head('Checklists', `${fmtDate(r.from)} – ${fmtDate(r.to)} · what the branches finished and missed`, mailButton('checklists') + exportBtns()) + chkTabs('results') + `<div class="stack">
    ${filterForm('ckf', `<label class="f">From<input class="input" type="date" name="from" value="${r.from}" max="${r.today}"></label><label class="f">To<input class="input" type="date" name="to" value="${r.to}" max="${r.today}"></label>
      <label class="f">Branch<select class="input" name="branch_id" data-noi18n>${opt('', tr('All branches'), query.branch_id)}${r.all_branches.map((b) => opt(b.id, b.branch_name, query.branch_id)).join('')}</select></label>`)}
    ${noLists}
    <div class="tiles"><div class="card tile"><div class="v" data-noi18n>${r.totals.done_pct == null ? '—' : r.totals.done_pct + '%'}</div><div class="l">Checklists finished</div></div>
      <div class="card tile"><div class="v">${r.totals.done}</div><div class="l">Finished</div></div>
      <div class="card tile ${r.totals.missed ? 'hot' : ''}"><div class="v">${r.totals.missed}</div><div class="l">Missed</div></div>
      <div class="card tile ${r.totals.problems ? 'hot' : ''}"><div class="v">${r.totals.problems}</div><div class="l">Problems reported</div></div></div>
    <div class="card"><div class="card-h"><h2>By branch</h2></div><div class="tbl-wrap"><table class="t"><thead><tr><th>Branch</th><th class="num">Checklists due</th><th class="num">Finished</th><th class="num">Missed</th><th class="num">Finished %</th><th class="num">Problems reported</th></tr></thead><tbody>
      ${r.branches.map((b) => `<tr class="${b.expected ? '' : 'dim'}"><td><b data-noi18n dir="auto">${esc(b.branch_name)}</b></td><td class="num">${b.expected}</td><td class="num">${b.done}</td><td class="num ${b.missed ? 'neg' : ''}">${b.missed}</td><td class="num">${pct(b.done_pct)}</td><td class="num ${b.problems ? 'neg' : ''}">${b.problems}</td></tr>`).join('') || '<tr><td colspan="6" class="empty">No branches.</td></tr>'}
    </tbody></table></div></div>
    <div class="card"><div class="card-h"><h2>Problems reported</h2></div><div class="tbl-wrap"><table class="t"><thead><tr><th>Date</th><th>Branch</th><th>Checklist</th><th>What was checked</th><th>What the branch reported</th><th>Photos</th><th>Maintenance request</th><th>By</th></tr></thead><tbody>
      ${r.problems.map((p) => `<tr><td>${fmtDate(p.run_date)}</td><td data-noi18n dir="auto">${esc(p.branch_name)}</td><td>${chkName(p)}</td><td>${chkText(p)}${p.answer === 'NUMBER' ? `<div class="muted">Allowed: <span data-noi18n>${chkRange(p)}</span></div>` : ''}</td>
        <td>${chkSaid(p) || '<span class="muted">—</span>'}</td><td>${chkPhotos(p.photo_ids)}</td><td>${chkJob(p) || '<span class="muted">—</span>'}</td><td class="muted" data-noi18n dir="auto">${esc(p.answered_by_name || '')}</td></tr>`).join('') || '<tr><td colspan="8" class="empty">No problems reported.</td></tr>'}
    </tbody></table></div></div>
    <div class="card"><div class="card-h"><h2>Day by day</h2></div><div class="tbl-wrap"><table class="t"><thead><tr><th>Date</th><th>Branch</th><th>Checklist</th><th>State</th><th class="num">Problems</th><th>Finished by</th><th></th></tr></thead><tbody>
      ${r.runs.map((x) => `<tr><td>${fmtDate(x.date)}</td><td data-noi18n dir="auto">${esc(x.branch_name)}</td><td>${chkName(x)} <span class="muted">${chkKind(x.kind)}</span></td><td>${chkBadge(x.status)}</td><td class="num ${x.problems ? 'neg' : ''}">${x.problems}</td>
        <td class="muted">${x.done_at ? `<span data-noi18n dir="auto">${esc(x.done_by_name || '')}</span> · ${fmtTime(x.done_at)}` : ''}</td><td>${x.run_id ? `<button class="btn sm" data-run="${x.run_id}">${CHK_OPEN}</button>` : ''}</td></tr>`).join('') || '<tr><td colspan="7" class="empty">No checklist was due.</td></tr>'}
    </tbody></table></div></div>
    <div class="card card-b muted">A checklist is finished when the branch presses “Finish checklist” before the day ends at 4:00 in the morning. A checklist that is still due today is not counted until it is finished. Missed checklists lower the branch’s score on the Branch Scorecard.</div></div>`;
  onFilter(main, 'ckf', '#/checklists');
  main.addEventListener('click', (e) => { const b = e.target.closest('[data-run]'); if (b) busy(b, () => chkOpenRun(b.dataset.run)); });
  wireExport(main, `checklists-${r.to}`, () => [
    { name: 'By branch', title: `Checklists ${r.from} to ${r.to}`, header: ['Branch', 'Checklists due', 'Finished', 'Missed', 'Finished %', 'Problems reported'], rows: r.branches.map((b) => [b.branch_name, b.expected, b.done, b.missed, b.done_pct ?? '', b.problems]) },
    { name: 'Problems', title: 'Problems reported', header: ['Date', 'Branch', 'Checklist', 'What was checked', 'Value', 'Note', 'Maintenance request', 'By'], rows: r.problems.map((p) => [p.run_date, p.branch_name, p.name, p.text_en, p.value ?? '', p.note || '', p.maint_number || '', p.answered_by_name || '']) },
    { name: 'Day by day', title: 'Day by day', header: ['Date', 'Branch', 'Checklist', 'State', 'Problems', 'Finished by'], rows: r.runs.map((x) => [x.date, x.branch_name, x.name, CHK_STATE[x.status]?.[0] || x.status, x.problems, x.done_by_name || '']) }]);
}

/* Ready-made lists for the municipality's inspections (Ministry of Municipalities and Housing requirements for restaurants, and
   its penalties table of March 2026). The administrator opens one, changes what they like and saves it: nothing is due in a
   branch before that. A line is [English, Arabic, options]; options: photo, min, max. A line with min or max is a measured number. */
const CHK_READY = [
  { key: 'opening', name: 'Municipality: before opening', name_ar: 'البلدية: قبل الفتح', kind: 'OPENING', days: '0123456', lines: [
    ['Every worker on this shift has a valid health certificate', 'كل عامل في هذه الوردية لديه شهادة صحية سارية'],
    ['Workers wear a clean uniform, a hair cover, a mask and gloves', 'العاملون بزي نظيف وغطاء رأس وكمامة وقفازات', { photo: true }],
    ['No rings, watches or long nails, and nobody works while sick or with an open wound', 'لا خواتم ولا ساعات ولا أظافر طويلة، ولا يعمل مريض أو من لديه جرح مكشوف'],
    ['Warmest fridge: its temperature in °C (0 to 4)', 'أدفأ ثلاجة: درجة حرارتها °م (من 0 إلى 4)', { min: 0, max: 4, photo: true }],
    ['Warmest freezer: its temperature in °C, with the minus sign (-18 or colder)', 'أدفأ فريزر: درجة حرارته °م مع علامة السالب (18 تحت الصفر أو أبرد)', { max: -18, photo: true }],
    ['Kitchen floor, walls, ceiling and work surfaces are clean and not broken', 'أرضية المطبخ وجدرانه وسقفه وأسطح العمل نظيفة وغير مكسورة', { photo: true }],
    ['No insects, rodents or their traces, and the insect traps work', 'لا حشرات ولا قوارض ولا آثار لها، ومصائد الحشرات تعمل'],
    ['No water or sewage leak, and no smell of gas', 'لا تسرب ماء أو صرف صحي، ولا رائحة غاز'],
    ['No food on the floor, food is covered, and raw food is kept below ready food', 'لا طعام على الأرض، والطعام مغطى، والنيء أسفل الجاهز'],
    ['Every opened item carries its dates, and nothing is expired', 'كل صنف مفتوح عليه تواريخه، ولا يوجد صنف منتهي الصلاحية'],
    ['The hand-wash sink has hot water, soap and paper towels, and its bin opens by foot', 'مغسلة الأيدي فيها ماء ساخن وصابون ومناديل ورقية، وسلتها تفتح بالقدم', { photo: true }],
    ['The unified QR code is where customers see it, and there are no stickers without a permit', 'الرمز الإلكتروني الموحد ظاهر للعملاء، ولا توجد ملصقات بدون ترخيص', { photo: true }],
    ['Prices, calories, allergens and the source of the meat are shown to customers', 'الأسعار والسعرات ومسببات الحساسية ومصدر اللحوم معروضة للعملاء'],
    ['Electronic payment works and its sticker is shown', 'الدفع الإلكتروني يعمل وملصقه ظاهر'],
  ] },
  { key: 'work', name: 'Municipality: during work', name_ar: 'البلدية: أثناء العمل', kind: 'FOOD_SAFETY', days: '0123456', lines: [
    ['Inside of a cooked piece of chicken or meat: its temperature in °C (75 or more)', 'داخل قطعة دجاج أو لحم مطبوخة: درجة حرارتها °م (75 أو أكثر)', { min: 75 }],
    ['Food kept hot: the lowest temperature in °C (60 or more)', 'الطعام المحفوظ ساخنًا: أقل درجة حرارة °م (60 أو أكثر)', { min: 60 }],
    ['Chilled goods received today: the warmest in °C (0 to 4)', 'البضاعة المبردة المستلمة اليوم: أعلى درجة حرارة °م (من 0 إلى 4)', { min: 0, max: 4 }],
    ['Frozen goods received today: the warmest in °C, with the minus sign (-18 or colder)', 'البضاعة المجمدة المستلمة اليوم: أعلى درجة حرارة °م مع علامة السالب (18 تحت الصفر أو أبرد)', { max: -18 }],
    ['Frozen food thaws in the fridge, and thawed food is never frozen again', 'المجمد يذوب داخل الثلاجة، وما ذاب لا يُجمد مرة أخرى'],
    ['Hands are washed and gloves changed after raw food and after each break', 'تُغسل الأيدي وتُبدل القفازات بعد الطعام النيء وبعد كل استراحة'],
    ['Raw and ready food have separate knives and cutting boards', 'للطعام النيء والجاهز سكاكين وألواح تقطيع منفصلة'],
    ['Tables, toilets and bins are clean, and no waste is left outside a bin', 'الطاولات ودورات المياه وسلال النفايات نظيفة، ولا نفايات خارج السلال'],
  ] },
  { key: 'weekly', name: 'Municipality: weekly cleaning', name_ar: 'البلدية: النظافة الأسبوعية', kind: 'CLEANING', days: '0', lines: [
    ['The kitchen hood and its filters are free of grease', 'شفاط المطبخ وفلاتره بدون دهون', { photo: true }],
    ['Air conditioner filters and air vents are clean', 'فلاتر المكيفات وفتحات الهواء نظيفة'],
    ['The ice machine is clean inside', 'آلة الثلج نظيفة من الداخل'],
    ['Fridges and freezers are clean inside, and their door seals are whole', 'الثلاجات والفريزرات نظيفة من الداخل، وإطارات أبوابها سليمة'],
    ['Behind and under the equipment is clean', 'خلف المعدات وتحتها نظيف'],
    ['The shop front, its sign and its lights are clean and whole', 'واجهة المحل ولوحته وإضاءتها نظيفة وسليمة', { photo: true }],
    ['The pavement in front of the branch is clean and nothing is stored on it', 'الرصيف أمام الفرع نظيف ولا شيء مخزن عليه', { photo: true }],
  ] },
  { key: 'file', name: 'Municipality: branch file', name_ar: 'البلدية: ملف الفرع', kind: 'OTHER', days: '1', lines: [
    ['The municipality licence and the civil defence certificate are valid', 'رخصة البلدية وشهادة الدفاع المدني ساريتان'],
    ['The pest-control contract is valid, and the last visit report is not older than a month', 'عقد مكافحة الحشرات سارٍ، وآخر تقرير زيارة لم يمض عليه أكثر من شهر', { photo: true }],
    ['The used-oil collection contract and its last receipt are in the file', 'عقد جمع الزيت المستعمل وآخر إيصال له في الملف'],
    ['The last water tank cleaning report is in the file', 'آخر تقرير لتنظيف خزان الماء في الملف'],
    ['The fire extinguishers are in date and easy to reach, and the first-aid box is full', 'طفايات الحريق سارية ويسهل الوصول إليها، وصندوق الإسعافات مكتمل'],
    ['The food thermometer was tested this month', 'تم اختبار ميزان حرارة الطعام هذا الشهر'],
    ['The cameras work and keep their recordings', 'الكاميرات تعمل وتحفظ تسجيلاتها'],
  ] },
];
const chkReady = (key) => {
  const r = CHK_READY.find((x) => x.key === key);
  return r && { name: r.name, name_ar: r.name_ar, kind: r.kind, days: r.days, all_branches: true, branch_ids: [], active: true,
    items: r.lines.map(([text_en, text_ar, o = {}]) => ({ text_en, text_ar, answer: o.min == null && o.max == null ? 'CHECK' : 'NUMBER', min_value: o.min ?? null, max_value: o.max ?? null, needs_photo: !!o.photo })) };
};

async function ChecklistLists(main) {
  const d = await GET('/api/checklists/templates');
  const where = (t) => (t.all_branches ? 'All branches' : `<span data-noi18n dir="auto">${t.branch_ids.map((b) => esc(d.branches.find((x) => x.id === b)?.branch_name || '')).filter(Boolean).join(say(', ', '، '))}</span>`);
  const left = d.can_edit ? CHK_READY.filter((r) => !d.templates.some((t) => t.name === r.name || t.name_ar === r.name_ar)) : [];   // one already added is in the table above
  main.innerHTML = head('Checklists', 'The lists each branch fills', d.can_edit ? '<a class="btn primary" href="#/checklists/list/new">New checklist</a>' : '') + chkTabs('lists') + `<div class="stack">
    <div class="card"><div class="tbl-wrap"><table class="t"><thead><tr><th>Checklist</th><th>Kind</th><th>Days</th><th>Branches</th><th class="num">Lines</th><th>State</th><th></th></tr></thead><tbody>
      ${d.templates.map((t) => `<tr class="${t.active ? '' : 'dim'}"><td><b>${chkName(t)}</b></td><td>${chkKind(t.kind)}</td><td>${chkDaysText(t.days)}</td><td>${where(t)}</td><td class="num">${t.items.length}</td>
        <td>${t.active ? '<span class="badge b-RECEIVED">In use</span>' : '<span class="badge b-DRAFT">Switched off</span>'}</td><td>${d.can_edit ? `<a class="btn sm" href="#/checklists/list/${t.id}">Edit</a>` : ''}</td></tr>`).join('') || '<tr><td colspan="7" class="empty">No checklist has been written yet.</td></tr>'}
    </tbody></table></div></div>
    ${left.length ? `<div class="card"><div class="card-h"><h2>Ready-made lists for municipality inspections</h2></div><div class="tbl-wrap"><table class="t"><thead><tr><th>Checklist</th><th>Kind</th><th>Days</th><th class="num">Lines</th><th></th></tr></thead><tbody>
      ${left.map((r) => `<tr><td><b>${chkName(r)}</b></td><td>${chkKind(r.kind)}</td><td>${chkDaysText(r.days)}</td><td class="num">${r.lines.length}</td><td><a class="btn sm" href="#/checklists/list/ready-${r.key}">Review</a></td></tr>`).join('')}
    </tbody></table></div><div class="card-b muted">Press Review, change the list’s lines, days or branches, then save it. No branch sees it before it is saved.</div></div>` : ''}
    <div class="card card-b muted">A checklist is due in its branches on its days, starting the day it is written. A line taken off a checklist stays on the days that were already filled.</div></div>`;
}

const chkLine = (v) => v.trim().replace(/\s*\n\s*/g, ' ');   // one line of text, whatever was pasted
const chkTyped = (v) => v.trim().replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[٫,]/g, '.').replace(/[−–]/g, '-');   // Arabic digits and a long minus
async function ChecklistEdit(main, { id }) {
  const d = await GET('/api/checklists/templates');
  const ready = String(id).startsWith('ready-') ? chkReady(id.slice(6)) : null, isNew = id === 'new' || !!ready;
  const t = ready || (id === 'new' ? { name: '', name_ar: '', kind: 'OPENING', days: '0123456', all_branches: true, branch_ids: [], active: true, items: [] } : d.templates.find((x) => x.id === Number(id)));
  if (!t || !d.can_edit) { location.replace('#/checklists?tab=lists'); return; }
  main.innerHTML = head(isNew ? 'New checklist' : 'Edit checklist', ready ? 'Ready-made list: read it, change what you need, then save it' : '', '<a class="btn" href="#/checklists?tab=lists">Back</a>') + `<div class="stack">
    <div class="card"><div class="card-b form-grid">
      <label class="f">Name<input class="input" id="ck-name" maxlength="80" value="${esc(t.name)}" dir="auto" required></label>
      <label class="f">Arabic name<input class="input" id="ck-name-ar" maxlength="80" value="${esc(t.name_ar || '')}" dir="auto"></label>
      <label class="f">Kind<select class="input" id="ck-kind">${Object.entries(CHK_KIND).map(([k, l]) => opt(k, l, t.kind)).join('')}</select></label>
      <label class="f">State<select class="input" id="ck-active">${opt('1', 'In use', t.active ? '1' : '0')}${opt('0', 'Switched off', t.active ? '1' : '0')}</select></label>
      <div class="f full">Days it is due<div class="row" style="gap:14px;flex-wrap:wrap">${CHK_DAYS.map((l, k) => `<label class="row" style="gap:6px"><input type="checkbox" data-day="${k}" ${t.days.includes(String(k)) ? 'checked' : ''}>${l}</label>`).join('')}</div></div>
      <div class="f full">Branches<div class="row" style="gap:14px;flex-wrap:wrap"><label class="row" style="gap:6px;font-weight:600"><input type="checkbox" id="ck-all" ${t.all_branches ? 'checked' : ''}>All branches</label>
        ${d.branches.map((b) => `<label class="row ck-br" style="gap:6px"><input type="checkbox" data-branch="${b.id}" ${t.branch_ids.includes(b.id) ? 'checked' : ''}><span data-noi18n dir="auto">${esc(b.branch_name)}</span></label>`).join('')}</div></div>
    </div></div>
    <div class="card"><div class="card-h"><h2>Lines</h2></div><div class="tbl-wrap"><table class="t"><thead><tr><th style="width:30%">What to check</th><th style="width:26%">In Arabic</th><th>${CHK_ANSWER}</th><th class="num">Lowest</th><th class="num">Highest</th><th>Photo needed</th><th></th></tr></thead><tbody id="ck-lines"></tbody></table></div>
      <div class="card-b row"><button class="btn" id="ck-add">+ Add line</button><span class="grow"></span><span class="muted">A line answered with a number is a problem when the value is outside lowest and highest.</span></div></div>
    <div class="actionbar"><div class="grow" id="ck-sum"></div><button class="btn primary lg" id="ck-save">Save checklist</button></div></div>`;
  const addLine = (l) => {
    const row = document.createElement('tr');
    if (l?.id) row.dataset.id = l.id;
    row.innerHTML = `<td><textarea class="input en" rows="2" style="width:100%;min-width:220px" maxlength="200" dir="auto" aria-label="What to check">${esc(l?.text_en || '')}</textarea></td>
      <td><textarea class="input ar-in" rows="2" style="width:100%;min-width:220px" maxlength="200" dir="auto" aria-label="In Arabic">${esc(l?.text_ar || '')}</textarea></td>
      <td><select class="input kind">${opt('CHECK', 'Tick', l?.answer)}${opt('NUMBER', say('Number', 'قيمة رقمية'), l?.answer)}</select></td>
      <td class="num"><input class="input lo" dir="ltr" style="width:80px" value="${l?.min_value ?? ''}" aria-label="Lowest"></td>
      <td class="num"><input class="input hi" dir="ltr" style="width:80px" value="${l?.max_value ?? ''}" aria-label="Highest"></td>
      <td><input type="checkbox" class="ph" ${l?.needs_photo ? 'checked' : ''} aria-label="Photo needed"></td><td><button type="button" class="btn sm ghost rm">Remove</button></td>`;
    $('#ck-lines', main).appendChild(row); return row;
  };
  const numOk = (s) => s === '' || /^-?\d+(\.\d{1,2})?$/.test(s);
  const read = () => {
    const lines = []; let bad = 0;
    for (const row of $$('#ck-lines tr', main)) {
      const en = chkLine($('.en', row).value), isNum = $('.kind', row).value === 'NUMBER', lo = chkTyped($('.lo', row).value), hi = chkTyped($('.hi', row).value);
      $('.lo', row).disabled = $('.hi', row).disabled = !isNum;
      const empty = !en && !$('.ar-in', row).value.trim();
      const ok = empty || (en && (!isNum || (numOk(lo) && numOk(hi) && (lo !== '' || hi !== '') && (lo === '' || hi === '' || Number(lo) <= Number(hi)))));
      $('.en', row).classList.toggle('err', !empty && !en);
      $('.lo', row).classList.toggle('err', !ok && !!en); $('.hi', row).classList.toggle('err', !ok && !!en);
      if (!ok) bad++; else if (!empty) lines.push({ id: row.dataset.id ? Number(row.dataset.id) : undefined, text_en: en, text_ar: chkLine($('.ar-in', row).value), answer: isNum ? 'NUMBER' : 'CHECK', min_value: isNum ? lo : '', max_value: isNum ? hi : '', needs_photo: $('.ph', row).checked });
    }
    const all = $('#ck-all', main).checked;
    for (const l of $$('.ck-br', main)) l.hidden = all;
    $('#ck-sum', main).innerHTML = bad ? '<span class="note bad">Every line needs its text; a line answered with a number needs a lowest or a highest value</span>' : `<b>${lines.length}</b> <span>${lines.length === 1 ? 'line' : 'lines'}</span>`;
    const top = !$('#ck-name', main).value.trim() ? 'Give the checklist a name' : !$$('[data-day]:checked', main).length ? 'Choose at least one day of the week'
      : !all && !$$('[data-branch]:checked', main).length ? 'Choose at least one branch' : !lines.length ? 'Add at least one line' : '';
    if (!bad && top) $('#ck-sum', main).innerHTML = `<span class="note bad">${top}</span>`;
    $('#ck-save', main).disabled = !!bad || !lines.length || !!top;
    return lines;
  };
  if (t.items.length) t.items.forEach(addLine); else addLine();
  $('#ck-add', main).onclick = () => { addLine(); read(); };
  main.addEventListener('input', () => { state.dirty = true; read(); });
  main.addEventListener('change', read);
  main.addEventListener('click', (e) => { if (e.target.classList.contains('rm')) { e.target.closest('tr').remove(); state.dirty = true; read(); } });
  $('#ck-save', main).onclick = (e) => busy(e.target, async () => {
    const body = { name: $('#ck-name', main).value, name_ar: $('#ck-name-ar', main).value, kind: $('#ck-kind', main).value, active: $('#ck-active', main).value === '1',
      days: $$('[data-day]', main).filter((c) => c.checked).map((c) => c.dataset.day).join(''), all_branches: $('#ck-all', main).checked,
      branch_ids: $$('[data-branch]', main).filter((c) => c.checked).map((c) => Number(c.dataset.branch)), items: read() };
    if (isNew) await api('POST', '/api/checklists/templates', body); else await api('PUT', '/api/checklists/templates/' + id, body);
    state.dirty = false; toast('Checklist saved'); location.hash = '#/checklists?tab=lists';
  });
  read();
}
