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
// How a line is done right: the picture (the office's own photo, or else the ready one), a video and short steps.
const chkPic = (i) => (i.guide_photo_id ? `/api/checklists/guides/${i.guide_photo_id}/parts/0` : i.ready_key ? `/chk/${encodeURIComponent(i.ready_key)}.png` : '');
const chkSteps = (i) => ((LANG === 'ar' && i.how_ar ? i.how_ar : i.how_en) || i.how_ar || '').split('\n').map((x) => x.trim()).filter(Boolean);
const chkHasHow = (i) => !!(chkPic(i) || i.guide_video || chkSteps(i).length);
const chkHowBtn = (i, attrs, label) => `<button type="button" class="btn sm chk-how" ${attrs}>${chkPic(i) ? `<img src="${chkPic(i)}" alt="" loading="lazy">` : ''}${i.guide_video ? '<span aria-hidden="true">▶</span>' : ''}<span>${label}</span></button>`;
const chkPlayType = (mime) => (mime === 'video/quicktime' ? 'video/mp4' : mime);   // an iPhone's .mov plays in the other browsers when it is called MP4
// A video is kept in parts of 3 MB: they are fetched one after the other and played as one file.
async function chkVideo(v) {
  const parts = [];
  for (let n = 0; n < v.parts; n += 1) {
    const r = await fetch(`/api/checklists/guides/${v.id}/parts/${n}`).catch(() => null);
    if (!r?.ok) throw new Error('The video could not be loaded');
    parts.push(await r.blob());
  }
  return new Blob(parts, { type: chkPlayType(v.mime) });
}
const CHK_WHY = say('Explanation', 'الشرح');
const chkVideoBox = (v) => (v ? '<figure class="help-video chk-video"><p class="muted">Loading the video…</p></figure>' : '');
// Fills the box chkVideoBox left; the file is let go when the box is no longer on the screen.
async function chkPlay(root, v) {
  const box = $('.chk-video', root);
  if (!box || !v) return;
  const lost = (m) => { box.innerHTML = `<div class="note bad">${m}</div>`; };
  try {
    const url = URL.createObjectURL(v.file ? v.file.slice(0, v.file.size, chkPlayType(v.mime)) : await chkVideo(v));
    if (!box.isConnected) { URL.revokeObjectURL(url); return; }
    box.innerHTML = '<video controls playsinline preload="metadata"></video>';
    const el = $('video', box);
    el.onerror = () => lost('This video cannot be played here');
    el.src = url;
    const gone = setInterval(() => { if (!box.isConnected) { clearInterval(gone); URL.revokeObjectURL(url); } }, 5000);
  } catch (e) { lost(esc(e.message)); }
}
function chkShowHow(i) {
  const steps = chkSteps(i);
  return dialog({ rawTitle: true, title: LANG === 'ar' && i.text_ar ? i.text_ar : i.text_en, ok: 'Close', cancel: null, wide: true,
    body: `${chkPic(i) ? `<img class="chk-pic" src="${chkPic(i)}" alt="${esc(i.guide_photo_id ? tr('Photo') : tr('Left: the wrong way. Right: the right way.'))}">` : ''}${chkVideoBox(i.guide_video)}
      ${steps.length ? `<ol class="chk-steps">${steps.map((x) => `<li data-noi18n dir="auto">${esc(x)}</li>`).join('')}</ol>` : ''}`,
    onOpen: (form) => { chkPlay(form, i.guide_video); } });
}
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
      ${r.items.map((i) => `<tr data-item="${i.id}"><td>${chkText(i)}${i.answer === 'NUMBER' ? `<div class="muted">Allowed: <span data-noi18n>${chkRange(i)}</span></div>` : ''}${i.needs_photo ? '<div><span class="badge">Photo needed</span></div>' : ''}${chkHasHow(i) ? chkHowBtn(i, `data-how aria-label="${esc(`${tr('Show me how')}: ${LANG === 'ar' && i.text_ar ? i.text_ar : i.text_en}`)}"`, 'Show me how') : ''}</td>
        <td>${answerCell(i)}</td><td>${detailCell(i)}</td></tr>`).join('')}
    </tbody></table></div></div>
    ${done ? '' : `<div class="actionbar"><div class="grow"><b data-noi18n>${r.answered} / ${r.items.length}</b> <span>lines answered</span>${r.problems ? ` · <b class="neg" data-noi18n>${r.problems}</b> <span class="neg">${r.problems === 1 ? 'problem reported' : 'problems reported'}</span>` : ''}</div><button class="btn primary lg" id="chk-finish">Finish checklist</button></div>`}</div>`;
  const itemOf = (el) => r.items.find((i) => i.id === Number(el.closest('tr').dataset.item));
  main.addEventListener('click', (e) => { const b = e.target.closest('[data-how]'); if (b) chkShowHow(itemOf(b)); });
  if (done) return;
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

// How each of those lines is done right: one step per line, English then Arabic. The name is also its picture's, public/chk/<name>.png.
const CHK_HOW = {
  'health-card': ['Check the date on each worker’s health certificate before the shift.\nKeep a copy of each certificate in the branch file.\nSomeone whose certificate has expired does not handle food until it is renewed.',
    'تأكد من تاريخ الشهادة الصحية لكل عامل قبل بدء الوردية.\nاحفظ نسخة من كل شهادة في ملف الفرع.\nمن انتهت شهادته لا يلمس الطعام حتى تُجدد.'],
  'uniform': ['Put on a clean uniform at the branch, not on the way to it.\nCover all the hair, and cover the nose and mouth with the mask.\nWear new gloves, and change them when they tear or get dirty.\nTake one photo that shows the team ready.',
    'البس الزي النظيف داخل الفرع، وليس في الطريق إليه.\nغطِّ الشعر كاملًا، والأنف والفم بالكمامة.\nالبس قفازات جديدة، وبدّلها إذا تمزقت أو اتسخت.\nالتقط صورة واحدة تُظهر الفريق جاهزًا.'],
  'hands': ['Take off rings, watches and bracelets, and cut nails short.\nCover a small cut with a waterproof plaster, then wear a glove over it.\nAnyone with vomiting, diarrhoea, fever or an open wound tells the manager and does not touch food.',
    'انزع الخواتم والساعات والأساور، وقصّ الأظافر.\nغطِّ الجرح الصغير بلاصق مقاوم للماء، ثم البس القفاز فوقه.\nمن لديه قيء أو إسهال أو حرارة أو جرح مكشوف يبلغ المدير ولا يلمس الطعام.'],
  'fridge-temp': ['Read the screen of every fridge and write the warmest one.\nIf a fridge has no screen, leave a thermometer on its middle shelf and read it after 10 minutes.\nAbove 4: close the door, wait 30 minutes and read it again.\nStill above 4: move the food to another fridge and open a maintenance request.',
    'اقرأ شاشة كل ثلاجة واكتب درجة الأدفأ بينها.\nإذا لم تكن للثلاجة شاشة، ضع ميزان حرارة على الرف الأوسط واقرأه بعد 10 دقائق.\nأعلى من 4: أغلق الباب وانتظر 30 دقيقة ثم اقرأها مرة أخرى.\nما زالت أعلى من 4: انقل الطعام إلى ثلاجة أخرى وافتح طلب صيانة.'],
  'freezer-temp': ['Read the screen of every freezer and write the warmest one, with the minus sign: -18.\nWarmer than -18: close the door well and read it again after 30 minutes.\nStill warm, or the food is soft: move the food to another freezer and open a maintenance request.',
    'اقرأ شاشة كل فريزر واكتب درجة الأدفأ بينها مع علامة السالب: ‎-18.\nأدفأ من 18 تحت الصفر: أغلق الباب جيدًا واقرأها مرة أخرى بعد 30 دقيقة.\nما زال دافئًا أو أصبح الطعام طريًا: انقل الطعام إلى فريزر آخر وافتح طلب صيانة.'],
  'kitchen': ['Look at the corners, the ceiling and behind the taps, not only the middle of the floor.\nWash grease with hot water and degreaser, then dry the floor.\nA broken tile, a crack or peeling paint: open a maintenance request with a photo.',
    'انظر إلى الزوايا والسقف وخلف الصنابير، وليس وسط الأرضية فقط.\nاغسل الدهون بماء ساخن ومزيل دهون، ثم جفف الأرضية.\nبلاطة مكسورة أو شق أو دهان متقشر: افتح طلب صيانة مع صورة.'],
  'pests': ['Look under the sinks, behind the fridges and in the store for insects or droppings.\nCheck that the lamp of the insect trap is on and its tray is clean.\nKeep the outside doors closed and block any hole.\nIf you see any trace, call the pest-control company the same day.',
    'ابحث تحت المغاسل وخلف الثلاجات وفي المخزن عن حشرات أو فضلات.\nتأكد أن مصباح مصيدة الحشرات يعمل وأن درجها نظيف.\nأبقِ الأبواب الخارجية مغلقة وسدّ أي فتحة.\nإذا وجدت أي أثر، اتصل بشركة مكافحة الحشرات في اليوم نفسه.'],
  'leaks': ['Look under each sink and at the floor drains for water or a bad smell.\nA water leak: close the valve, dry the floor and open a maintenance request.\nA smell of gas: close the gas valve, open the doors, do not touch any electric switch, take everyone out and call Civil Defence from outside.',
    'انظر تحت كل مغسلة وعند مصارف الأرضية: هل يوجد ماء أو رائحة كريهة؟\nتسرب ماء: أغلق المحبس وجفف الأرضية وافتح طلب صيانة.\nرائحة غاز: أغلق محبس الغاز وافتح الأبواب ولا تلمس أي مفتاح كهرباء، وأخرج الجميع واتصل بالدفاع المدني من الخارج.'],
  'storage': ['Keep all food on shelves, never on the floor.\nCover or close every container.\nPut raw meat and chicken on the lowest shelf, and ready food and vegetables above them.',
    'ضع كل الطعام على الأرفف، ولا تضعه على الأرض أبدًا.\nغطِّ كل وعاء أو أغلقه.\nضع اللحم والدجاج النيء على الرف الأسفل، والطعام الجاهز والخضار فوقه.'],
  'dates': ['When you open or prepare an item, write on it its name, today’s date and the date it must be used by.\nPut the oldest in front and use it first.\nThrow away what is expired or has no date, and record it as waste.',
    'عند فتح صنف أو تحضيره، اكتب عليه اسمه وتاريخ اليوم وآخر تاريخ لاستخدامه.\nضع الأقدم في الأمام واستخدمه أولًا.\nتخلص من المنتهي أو ما ليس عليه تاريخ، وسجّله في الهدر.'],
  'handwash': ['Open the hot tap and check that warm water comes.\nFill the soap and the paper towels before opening.\nKeep the sink for hands only: no dishes and no food in it.\nTake a photo that shows the sink, the soap, the towels and the bin.',
    'افتح صنبور الماء الساخن وتأكد من نزول ماء دافئ.\nعبّئ الصابون والمناديل الورقية قبل الفتح.\nالمغسلة للأيدي فقط: لا أوانٍ ولا طعام فيها.\nالتقط صورة تُظهر المغسلة والصابون والمناديل والسلة.'],
  'qr': ['Put the unified QR code on the door or the counter, where a customer sees it at once.\nScan it with your phone: it must open this branch’s page.\nTake off old papers, offers and stickers that have no permit.',
    'ضع الرمز الموحد على الباب أو طاولة الطلب حيث يراه العميل فورًا.\nامسحه بجوالك: يجب أن يفتح صفحة هذا الفرع.\nأزل الأوراق والعروض والملصقات القديمة التي ليس لها ترخيص.'],
  'menu-info': ['Compare the price on the menu with the price on the till: they must be the same.\nCheck that each meal shows its calories and its allergens.\nCheck that the source of the meat and chicken is shown.\nIf something is missing or old, tell the office the same day.',
    'قارن السعر في القائمة بالسعر في الكاشير: يجب أن يتطابقا.\nتأكد أن كل وجبة تظهر سعراتها ومسببات الحساسية فيها.\nتأكد أن مصدر اللحوم والدجاج معروض.\nإذا كان شيء ناقصًا أو قديمًا، أبلغ الإدارة في اليوم نفسه.'],
  'pay': ['Switch the card machine on and check that it is charged and connected.\nCheck that the electronic payment sticker is on the door or the counter.\nIf the machine stops, tell the office at once. Never tell a customer that you take cash only.',
    'شغّل جهاز الشبكة وتأكد أنه مشحون ومتصل.\nتأكد أن ملصق الدفع الإلكتروني على الباب أو طاولة الطلب.\nإذا توقف الجهاز فأبلغ الإدارة فورًا، ولا تقل للعميل إن الدفع نقدًا فقط.'],
  'cooked': ['Clean the thermometer with an alcohol wipe.\nPush it into the thickest part, away from the bone, and wait until the number stops.\nBelow 75: cook longer and measure again. Do not serve it before that.',
    'نظف ميزان الحرارة بمسحة كحول.\nأدخله في أسمك جزء بعيدًا عن العظم، وانتظر حتى يثبت الرقم.\nأقل من 75: أكمل الطهي وقِس مرة أخرى، ولا تقدمه قبل ذلك.'],
  'hot-hold': ['Heat the holding unit before you put food in it.\nMeasure in the middle of the food, and write the lowest number.\nBelow 60: heat the food to 75 again, or throw it away if you do not know how long it has been there.',
    'سخّن جهاز الحفظ قبل وضع الطعام فيه.\nقِس في وسط الطعام، واكتب أقل رقم.\nأقل من 60: أعد تسخين الطعام إلى 75، أو تخلص منه إذا لم تعرف منذ متى وهو هناك.'],
  'chilled-in': ['Measure before you sign for the goods: put the thermometer between two packs.\nWrite the warmest number.\nAbove 4: do not accept the goods, and tell the office.\nPut accepted goods in the fridge at once.\nNothing chilled came today? Choose Not applicable.',
    'قِس قبل التوقيع على الاستلام: ضع ميزان الحرارة بين عبوتين.\nاكتب أعلى رقم.\nأعلى من 4: لا تستلم البضاعة وأبلغ الإدارة.\nضع ما استلمته في الثلاجة فورًا.\nلم تصل بضاعة مبردة اليوم؟ اختر «لا ينطبق».'],
  'frozen-in': ['Measure between two packs before you sign, and write the warmest number with the minus sign.\nSoft packs, or ice and water in the box, mean the goods thawed on the way: do not accept them.\nPut accepted goods in the freezer at once.\nNothing frozen came today? Choose Not applicable.',
    'قِس بين عبوتين قبل التوقيع، واكتب أعلى رقم مع علامة السالب.\nالعبوات الطرية أو وجود ثلج وماء في الكرتون يعني أن البضاعة ذابت في الطريق: لا تستلمها.\nضع ما استلمته في الفريزر فورًا.\nلم تصل بضاعة مجمدة اليوم؟ اختر «لا ينطبق».'],
  'thaw': ['Move the food from the freezer to the fridge the day before.\nPut it in a deep tray on the lowest shelf, so its water does not drip on other food.\nNever thaw on the counter or in the sun.\nWrite the thawing date on it, and do not freeze it again.',
    'انقل الطعام من الفريزر إلى الثلاجة قبل يوم.\nضعه في صينية عميقة على الرف الأسفل حتى لا يقطر ماؤه على طعام آخر.\nلا تذوّبه على الطاولة أو في الشمس أبدًا.\nاكتب عليه تاريخ التذويب، ولا تجمده مرة أخرى.'],
  'wash-hands': ['Wet the hands, rub them with soap for 20 seconds, also between the fingers, then rinse.\nDry with a paper towel, and close the tap with it.\nDo it after raw food, the toilet, a break, waste or money, then wear new gloves.',
    'بلل اليدين وافركهما بالصابون 20 ثانية مع ما بين الأصابع، ثم اشطفهما.\nجففهما بمنديل ورقي وأغلق الصنبور به.\nافعل ذلك بعد الطعام النيء ودورة المياه والاستراحة والنفايات والنقود، ثم البس قفازات جديدة.'],
  'boards': ['Keep one board and knife for raw meat and chicken, and others for vegetables and ready food. Colours make it easy: red for raw, green for ready.\nWash and disinfect them after each use, and let them dry standing.\nChange a board that has deep cuts or stains.',
    'خصص لوحًا وسكينًا للحم والدجاج النيء، وغيرهما للخضار والطعام الجاهز. الألوان تسهّل ذلك: أحمر للنيء وأخضر للجاهز.\nاغسلها وعقمها بعد كل استخدام، واتركها تجف واقفة.\nبدّل اللوح الذي فيه شقوق عميقة أو بقع.'],
  'dining': ['Wipe each table with disinfectant after every customer.\nCheck the toilets every hour: floor, soap, paper and smell.\nEmpty a bin before it is full, put in a new bag and close its lid.',
    'امسح كل طاولة بالمعقم بعد كل عميل.\nتفقد دورات المياه كل ساعة: الأرضية والصابون والمناديل والرائحة.\nفرّغ السلة قبل أن تمتلئ، وضع كيسًا جديدًا وأغلق غطاءها.'],
  'hood': ['Switch the hood and the burners off, and wait until they cool.\nTake the filters out and soak them in hot water with degreaser, then brush, rinse and dry them.\nWipe the inside of the hood, then put the filters back.\nTake the photo from below, so the filters show.',
    'أطفئ الشفاط والمواقد وانتظر حتى تبرد.\nأخرج الفلاتر وانقعها في ماء ساخن مع مزيل الدهون، ثم افركها واشطفها وجففها.\nامسح الشفاط من الداخل، ثم أعد الفلاتر.\nالتقط الصورة من الأسفل حتى تظهر الفلاتر.'],
  'ac': ['Switch the air conditioner off and take its filter out.\nWash the filter with water, dry it well, then put it back.\nWipe the air vents with a damp cloth. Black spots or dripping water: open a maintenance request.',
    'أطفئ المكيف وأخرج الفلتر.\nاغسل الفلتر بالماء وجففه جيدًا ثم أعده.\nامسح فتحات الهواء بقطعة مبللة. بقع سوداء أو ماء يقطر: افتح طلب صيانة.'],
  'ice': ['Switch the machine off and take all the ice out.\nWash the inside with a food-safe cleaner, then disinfect, rinse and dry it.\nThrow away the first ice it makes after cleaning.\nKeep the scoop clean and outside the ice.',
    'أطفئ الآلة وأخرج كل الثلج.\nاغسلها من الداخل بمنظف آمن للأغذية، ثم عقمها واشطفها وجففها.\nتخلص من أول ثلج تنتجه بعد التنظيف.\nأبقِ المغرفة نظيفة وخارج الثلج.'],
  'seals': ['Move the food to another fridge, then wash the shelves and walls with warm water and soap, and dry them.\nClean the folds of the door seal with a small brush.\nClose the door on a sheet of paper: if the paper slides out easily, the seal is weak. Open a maintenance request.',
    'انقل الطعام إلى ثلاجة أخرى، ثم اغسل الأرفف والجدران بماء دافئ وصابون وجففها.\nنظف ثنايا إطار الباب بفرشاة صغيرة.\nأغلق الباب على ورقة: إذا خرجت بسهولة فالإطار ضعيف. افتح طلب صيانة.'],
  'behind': ['Switch the equipment off and pull it out if it has wheels.\nSweep, then wash the floor and the wall behind it with degreaser.\nDry the floor and put the equipment back. Look for insects while you are there.',
    'أطفئ المعدات واسحبها إذا كانت لها عجلات.\nاكنس، ثم اغسل الأرضية والجدار خلفها بمزيل الدهون.\nجفف الأرضية وأعد المعدات إلى مكانها، وابحث عن الحشرات أثناء ذلك.'],
  'front': ['Clean the glass, the door and the sign.\nSwitch the lights on and check that every lamp works.\nA broken letter, a dark lamp or cracked glass: open a maintenance request.\nTake the photo from across the pavement, so the whole front shows.',
    'نظف الزجاج والباب واللوحة.\nشغّل الإضاءة وتأكد أن كل مصباح يعمل.\nحرف مكسور أو مصباح مطفأ أو زجاج مشروخ: افتح طلب صيانة.\nالتقط الصورة من بعيد حتى تظهر الواجهة كاملة.'],
  'pavement': ['Sweep and wash the pavement in front of the branch.\nTake in boxes, crates, gas cylinders and bins. Nothing stays on the pavement.\nPut waste in the municipality’s container, never beside it.',
    'اكنس الرصيف أمام الفرع واغسله.\nأدخل الكراتين والصناديق وأسطوانات الغاز والسلال، ولا تترك شيئًا على الرصيف.\nضع النفايات داخل حاوية البلدية، وليس بجانبها.'],
  'licences': ['Read the end date on the municipality licence and on the civil defence certificate.\nIf less than 60 days are left, tell the office today.\nHang the licence where the inspector sees it, and keep a copy in the file.',
    'اقرأ تاريخ الانتهاء في رخصة البلدية وشهادة الدفاع المدني.\nإذا بقي أقل من 60 يومًا، أبلغ الإدارة اليوم.\nعلّق الرخصة حيث يراها المراقب، واحفظ نسخة في الملف.'],
  'pest-file': ['Open the file and read the contract’s end date and the date of the last visit.\nThe report must carry the company’s stamp and the materials it used.\nMore than a month without a visit: call the company today.\nTake a photo of the last report.',
    'افتح الملف واقرأ تاريخ انتهاء العقد وتاريخ آخر زيارة.\nيجب أن يكون على التقرير ختم الشركة والمواد التي استخدمتها.\nمضى أكثر من شهر بدون زيارة: اتصل بالشركة اليوم.\nالتقط صورة لآخر تقرير.'],
  'oil-file': ['Keep used oil in its closed container, away from food.\nNever pour oil into the sink or the street drain.\nGive it only to the company in the contract, and put its receipt in the file.',
    'احفظ الزيت المستعمل في وعائه المغلق بعيدًا عن الطعام.\nلا تسكب الزيت في المغسلة أو في تصريف الشارع أبدًا.\nسلّمه فقط للشركة المتعاقد معها، وضع الإيصال في الملف.'],
  'tank-file': ['Find the last cleaning report in the file and read its date.\nIf there is no report or it is old, ask the office to book a cleaning.\nCheck that the tank’s lid is closed and locked.',
    'ابحث عن آخر تقرير تنظيف في الملف واقرأ تاريخه.\nإذا لم يوجد تقرير أو كان قديمًا، اطلب من الإدارة حجز موعد تنظيف.\nتأكد أن غطاء الخزان مغلق ومقفل.'],
  'safety': ['Read the date on each extinguisher’s card, and check that its needle is in the green part.\nNothing stands in front of an extinguisher or an exit.\nOpen the first-aid box: plasters, gauze, disinfectant and burn cream are there and in date.',
    'اقرأ التاريخ على بطاقة كل طفاية، وتأكد أن مؤشرها في الجزء الأخضر.\nلا تضع شيئًا أمام الطفاية أو المخرج.\nافتح صندوق الإسعافات: اللاصق والشاش والمعقم وكريم الحروق موجودة وسارية.'],
  'probe-test': ['Fill a cup with ice, add a little cold water and stir.\nPut the thermometer in the middle, not touching the cup, and wait until the number stops.\nIt must read 0, or at most one degree above or below.\nIf it does not, change its battery and test again, or ask for a new one.',
    'املأ كوبًا بالثلج وأضف قليلًا من الماء البارد وحرّك.\nضع ميزان الحرارة في الوسط دون أن يلمس الكوب، وانتظر حتى يثبت الرقم.\nيجب أن يقرأ 0، بفارق درجة واحدة على الأكثر.\nإذا لم يقرأ ذلك، بدّل البطارية واختبره مرة أخرى، أو اطلب ميزانًا جديدًا.'],
  'cameras': ['Open the camera screen and check that every camera shows a clear picture.\nCheck that the date and time on the screen are right.\nPlay a recording from last week to be sure it is kept.\nA dark camera or no recording: open a maintenance request.',
    'افتح شاشة الكاميرات وتأكد أن كل كاميرا تعرض صورة واضحة.\nتأكد أن التاريخ والوقت على الشاشة صحيحان.\nشغّل تسجيلًا من الأسبوع الماضي للتأكد من حفظه.\nكاميرا مطفأة أو لا يوجد تسجيل: افتح طلب صيانة.'],
};
/* Ready-made lists for the municipality's inspections (Ministry of Municipalities and Housing requirements for restaurants, and
   its penalties table of March 2026). The administrator opens one, changes what they like and saves it: nothing is due in a
   branch before that. A line is [its picture and steps in CHK_HOW, English, Arabic, options]; options: photo, min, max. A line with min or max is a measured number. */
const CHK_READY = [
  { key: 'opening', name: 'Municipality: before opening', name_ar: 'البلدية: قبل الفتح', kind: 'OPENING', days: '0123456', lines: [
    ['health-card', 'Every worker on this shift has a valid health certificate', 'كل عامل في هذه الوردية لديه شهادة صحية سارية'],
    ['uniform', 'Workers wear a clean uniform, a hair cover, a mask and gloves', 'العاملون بزي نظيف وغطاء رأس وكمامة وقفازات', { photo: true }],
    ['hands', 'No rings, watches or long nails, and nobody works while sick or with an open wound', 'لا خواتم ولا ساعات ولا أظافر طويلة، ولا يعمل مريض أو من لديه جرح مكشوف'],
    ['fridge-temp', 'Warmest fridge: its temperature in °C (0 to 4)', 'أدفأ ثلاجة: درجة حرارتها °م (من 0 إلى 4)', { min: 0, max: 4, photo: true }],
    ['freezer-temp', 'Warmest freezer: its temperature in °C, with the minus sign (-18 or colder)', 'أدفأ فريزر: درجة حرارته °م مع علامة السالب (18 تحت الصفر أو أبرد)', { max: -18, photo: true }],
    ['kitchen', 'Kitchen floor, walls, ceiling and work surfaces are clean and not broken', 'أرضية المطبخ وجدرانه وسقفه وأسطح العمل نظيفة وغير مكسورة', { photo: true }],
    ['pests', 'No insects, rodents or their traces, and the insect traps work', 'لا حشرات ولا قوارض ولا آثار لها، ومصائد الحشرات تعمل'],
    ['leaks', 'No water or sewage leak, and no smell of gas', 'لا تسرب ماء أو صرف صحي، ولا رائحة غاز'],
    ['storage', 'No food on the floor, food is covered, and raw food is kept below ready food', 'لا طعام على الأرض، والطعام مغطى، والنيء أسفل الجاهز'],
    ['dates', 'Every opened item carries its dates, and nothing is expired', 'كل صنف مفتوح عليه تواريخه، ولا يوجد صنف منتهي الصلاحية'],
    ['handwash', 'The hand-wash sink has hot water, soap and paper towels, and its bin opens by foot', 'مغسلة الأيدي فيها ماء ساخن وصابون ومناديل ورقية، وسلتها تفتح بالقدم', { photo: true }],
    ['qr', 'The unified QR code is where customers see it, and there are no stickers without a permit', 'الرمز الإلكتروني الموحد ظاهر للعملاء، ولا توجد ملصقات بدون ترخيص', { photo: true }],
    ['menu-info', 'Prices, calories, allergens and the source of the meat are shown to customers', 'الأسعار والسعرات ومسببات الحساسية ومصدر اللحوم معروضة للعملاء'],
    ['pay', 'Electronic payment works and its sticker is shown', 'الدفع الإلكتروني يعمل وملصقه ظاهر'],
  ] },
  { key: 'work', name: 'Municipality: during work', name_ar: 'البلدية: أثناء العمل', kind: 'FOOD_SAFETY', days: '0123456', lines: [
    ['cooked', 'Inside of a cooked piece of chicken or meat: its temperature in °C (75 or more)', 'داخل قطعة دجاج أو لحم مطبوخة: درجة حرارتها °م (75 أو أكثر)', { min: 75 }],
    ['hot-hold', 'Food kept hot: the lowest temperature in °C (60 or more)', 'الطعام المحفوظ ساخنًا: أقل درجة حرارة °م (60 أو أكثر)', { min: 60 }],
    ['chilled-in', 'Chilled goods received today: the warmest in °C (0 to 4)', 'البضاعة المبردة المستلمة اليوم: أعلى درجة حرارة °م (من 0 إلى 4)', { min: 0, max: 4 }],
    ['frozen-in', 'Frozen goods received today: the warmest in °C, with the minus sign (-18 or colder)', 'البضاعة المجمدة المستلمة اليوم: أعلى درجة حرارة °م مع علامة السالب (18 تحت الصفر أو أبرد)', { max: -18 }],
    ['thaw', 'Frozen food thaws in the fridge, and thawed food is never frozen again', 'المجمد يذوب داخل الثلاجة، وما ذاب لا يُجمد مرة أخرى'],
    ['wash-hands', 'Hands are washed and gloves changed after raw food and after each break', 'تُغسل الأيدي وتُبدل القفازات بعد الطعام النيء وبعد كل استراحة'],
    ['boards', 'Raw and ready food have separate knives and cutting boards', 'للطعام النيء والجاهز سكاكين وألواح تقطيع منفصلة'],
    ['dining', 'Tables, toilets and bins are clean, and no waste is left outside a bin', 'الطاولات ودورات المياه وسلال النفايات نظيفة، ولا نفايات خارج السلال'],
  ] },
  { key: 'weekly', name: 'Municipality: weekly cleaning', name_ar: 'البلدية: النظافة الأسبوعية', kind: 'CLEANING', days: '0', lines: [
    ['hood', 'The kitchen hood and its filters are free of grease', 'شفاط المطبخ وفلاتره بدون دهون', { photo: true }],
    ['ac', 'Air conditioner filters and air vents are clean', 'فلاتر المكيفات وفتحات الهواء نظيفة'],
    ['ice', 'The ice machine is clean inside', 'آلة الثلج نظيفة من الداخل'],
    ['seals', 'Fridges and freezers are clean inside, and their door seals are whole', 'الثلاجات والفريزرات نظيفة من الداخل، وإطارات أبوابها سليمة'],
    ['behind', 'Behind and under the equipment is clean', 'خلف المعدات وتحتها نظيف'],
    ['front', 'The shop front, its sign and its lights are clean and whole', 'واجهة المحل ولوحته وإضاءتها نظيفة وسليمة', { photo: true }],
    ['pavement', 'The pavement in front of the branch is clean and nothing is stored on it', 'الرصيف أمام الفرع نظيف ولا شيء مخزن عليه', { photo: true }],
  ] },
  { key: 'file', name: 'Municipality: branch file', name_ar: 'البلدية: ملف الفرع', kind: 'OTHER', days: '1', lines: [
    ['licences', 'The municipality licence and the civil defence certificate are valid', 'رخصة البلدية وشهادة الدفاع المدني ساريتان'],
    ['pest-file', 'The pest-control contract is valid, and the last visit report is not older than a month', 'عقد مكافحة الحشرات سارٍ، وآخر تقرير زيارة لم يمض عليه أكثر من شهر', { photo: true }],
    ['oil-file', 'The used-oil collection contract and its last receipt are in the file', 'عقد جمع الزيت المستعمل وآخر إيصال له في الملف'],
    ['tank-file', 'The last water tank cleaning report is in the file', 'آخر تقرير لتنظيف خزان الماء في الملف'],
    ['safety', 'The fire extinguishers are in date and easy to reach, and the first-aid box is full', 'طفايات الحريق سارية ويسهل الوصول إليها، وصندوق الإسعافات مكتمل'],
    ['probe-test', 'The food thermometer was tested this month', 'تم اختبار ميزان حرارة الطعام هذا الشهر'],
    ['cameras', 'The cameras work and keep their recordings', 'الكاميرات تعمل وتحفظ تسجيلاتها'],
  ] },
];
const chkReady = (key) => {
  const r = CHK_READY.find((x) => x.key === key);
  return r && { name: r.name, name_ar: r.name_ar, kind: r.kind, days: r.days, all_branches: true, branch_ids: [], active: true,
    items: r.lines.map(([k, text_en, text_ar, o = {}]) => ({ how_en: CHK_HOW[k][0], how_ar: CHK_HOW[k][1], ready_key: k, text_en, text_ar, answer: o.min == null && o.max == null ? 'CHECK' : 'NUMBER', min_value: o.min ?? null, max_value: o.max ?? null, needs_photo: !!o.photo })) };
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
const CHK_VIDEO_MAX = 20 * 1024 * 1024, CHK_VIDEO_TYPES = ['video/mp4', 'video/quicktime', 'video/webm'];
// Sends a photo or a video part by part and answers with its number.
async function chkSend(file, mime, step = () => {}) {
  const up = await api('POST', '/api/checklists/guides', { mime, size: file.size });
  for (let n = 0; n < up.parts; n += 1) {
    step(Math.round((n / up.parts) * 100));
    await msSendPart(`/api/checklists/guides/${up.id}/parts/${n}`, await hvDataUrl(file.slice(n * up.part_size, (n + 1) * up.part_size)));
  }
  return { id: up.id, parts: up.parts, mime, size: file.size };
}
// The explanation of one line: its steps, a picture and a video. Answers with the new one; the list itself is saved after.
function chkEditHow(was, title) {
  let how = { ...was }, sending = false;
  const area = (name, label, v) => `<label class="f full">${label}<textarea class="input" name="${name}" rows="5" maxlength="800" dir="auto">${esc(v)}</textarea></label>`;
  return dialog({ title: title || CHK_WHY, rawTitle: true, ok: say('Done', 'تم'), wide: true,
    body: `<div class="form-grid">${area('how_en', 'Steps, one on each line', how.how_en)}${area('how_ar', 'Steps in Arabic, one on each line', how.how_ar)}
      <div class="f full"><span>Picture</span><div data-box="photo"></div></div><div class="f full"><span>Video</span><div data-box="video"></div></div></div>`,
    onOpen: (form, h) => {
      const file = (kind, label) => `<label class="btn sm"><input type="file" hidden data-file="${kind}" accept="${kind === 'photo' ? 'image/*' : 'video/*'}">${label}</label>`;
      const draw = { photo: () => {
        const p = chkPic(how);
        $('[data-box=photo]', form).innerHTML = `${p ? `<img class="chk-pic" src="${p}" alt="">` : ''}<div class="row" style="gap:8px;flex-wrap:wrap">${file('photo', p ? 'Change picture' : 'Choose picture')}${p ? `<button type="button" class="btn sm ghost" data-off="photo">${how.guide_photo_id && how.ready_key ? 'Back to the ready picture' : 'Remove picture'}</button>` : ''}</div>`;
      }, video: () => {
        $('[data-box=video]', form).innerHTML = `${chkVideoBox(how.guide_video)}<div class="row" style="gap:8px;flex-wrap:wrap">${file('video', how.guide_video ? 'Change video' : 'Add a video')}${how.guide_video ? '<button type="button" class="btn sm ghost" data-off="video">Remove video</button>' : '<span class="muted">At most 20 MB: about 20 to 60 seconds from a phone.</span>'}</div>`;
        chkPlay(form, how.guide_video);
      } };
      draw.photo(); draw.video();
      // while a file is on its way, the other buttons wait
      const wait = (on) => { sending = on; $('[data-ok]', form).disabled = on; form.querySelectorAll('[data-off], [data-file]').forEach((x) => { x.disabled = on; if (x.dataset.file) x.parentElement.classList.toggle('is-busy', on); }); };
      form.addEventListener('click', (e) => {
        const off = e.target.dataset.off;
        if (!off || sending) return;
        if (off === 'video') how.guide_video = null; else if (how.guide_photo_id) how.guide_photo_id = null; else how.ready_key = null;
        h.touch(); draw[off]();
      });
      form.addEventListener('change', async (e) => {
        const kind = e.target.dataset.file, f = e.target.files?.[0];
        if (!kind || !f || sending) return;
        const box = $(`[data-box=${kind}]`, form);
        h.touch(); wait(true);
        try {
          if (kind === 'photo') {
            box.innerHTML = '<div class="muted">Sending the photo…</div>';
            const small = new Blob([Uint8Array.from(atob((await shrinkPhoto(f)).split(',')[1]), (c) => c.charCodeAt(0))]);
            how.guide_photo_id = (await chkSend(small, 'image/jpeg')).id;
          } else {
            if (f.size > CHK_VIDEO_MAX) throw new Error('The video is too large (at most 20 MB)');
            const mime = CHK_VIDEO_TYPES.includes(f.type) ? f.type : VIDEO_EXT[f.name.split('.').pop().toLowerCase()];
            if (!CHK_VIDEO_TYPES.includes(mime)) throw new Error('That file is not a video (MP4, MOV or WebM)');
            box.innerHTML = '<div class="muted"><span>Sending the video…</span> <span data-noi18n data-pct></span></div>';
            how.guide_video = { ...(await chkSend(f, mime, (n) => { const el = $('[data-pct]', box); if (el) el.textContent = `${n}%`; })), file: f };
          }
        } catch (err) { toast(err.message, true); }
        if (form.isConnected) { draw[kind](); wait(false); }
      });
    },
    onOk: (form) => {
      if (sending) return false;
      const lines = (n) => form.elements[n].value.split('\n').map((x) => x.trim()).filter(Boolean).join('\n');
      return { ...how, how_en: lines('how_en'), how_ar: lines('how_ar') };
    } });
}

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
    <div class="card"><div class="card-h"><h2>Lines</h2></div><div class="tbl-wrap"><table class="t"><thead><tr><th style="width:26%">What to check</th><th style="width:24%">In Arabic</th><th>${CHK_ANSWER}</th><th class="num">Lowest</th><th class="num">Highest</th><th>Photo needed</th><th>${CHK_WHY}</th><th></th></tr></thead><tbody id="ck-lines"></tbody></table></div>
      <div class="card-b row"><button class="btn" id="ck-add">+ Add line</button><span class="grow"></span><span class="muted">A line answered with a number is a problem when the value is outside lowest and highest.</span></div></div>
    <div class="actionbar"><div class="grow" id="ck-sum"></div><button class="btn primary lg" id="ck-save">Save checklist</button></div></div>`;
  const drawHow = (row) => { $('.how', row).innerHTML = chkHasHow(row.chkHow) ? chkHowBtn(row.chkHow, 'data-how', 'Edit') : '<button type="button" class="btn sm" data-how>Add</button>'; };
  const addLine = (l) => {
    const row = document.createElement('tr');
    if (l?.id) row.dataset.id = l.id;
    row.innerHTML = `<td><textarea class="input en" rows="2" style="width:100%;min-width:220px" maxlength="200" dir="auto" aria-label="What to check">${esc(l?.text_en || '')}</textarea></td>
      <td><textarea class="input ar-in" rows="2" style="width:100%;min-width:220px" maxlength="200" dir="auto" aria-label="In Arabic">${esc(l?.text_ar || '')}</textarea></td>
      <td><select class="input kind">${opt('CHECK', 'Tick', l?.answer)}${opt('NUMBER', say('Number', 'قيمة رقمية'), l?.answer)}</select></td>
      <td class="num"><input class="input lo" dir="ltr" style="width:80px" value="${l?.min_value ?? ''}" aria-label="Lowest"></td>
      <td class="num"><input class="input hi" dir="ltr" style="width:80px" value="${l?.max_value ?? ''}" aria-label="Highest"></td>
      <td><input type="checkbox" class="ph" ${l?.needs_photo ? 'checked' : ''} aria-label="Photo needed"></td><td class="how"></td><td><button type="button" class="btn sm ghost rm">Remove</button></td>`;
    row.chkHow = { how_en: l?.how_en || '', how_ar: l?.how_ar || '', ready_key: l?.ready_key || null, guide_photo_id: l?.guide_photo_id || null, guide_video: l?.guide_video || null };
    drawHow(row);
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
      if (!ok) bad++; else if (!empty) lines.push({ id: row.dataset.id ? Number(row.dataset.id) : undefined, text_en: en, text_ar: chkLine($('.ar-in', row).value), answer: isNum ? 'NUMBER' : 'CHECK', min_value: isNum ? lo : '', max_value: isNum ? hi : '', needs_photo: $('.ph', row).checked,
        how_en: row.chkHow.how_en, how_ar: row.chkHow.how_ar, ready_key: row.chkHow.ready_key, guide_photo_id: row.chkHow.guide_photo_id, guide_video_id: row.chkHow.guide_video?.id || null });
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
  main.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-how]');
    if (!b) return;
    const row = b.closest('tr'), next = await chkEditHow(row.chkHow, chkLine($(LANG === 'ar' && $('.ar-in', row).value.trim() ? '.ar-in' : '.en', row).value));
    if (!next) return;
    row.chkHow = next; drawHow(row); state.dirty = true; read();
    $('[data-how]', row).focus();
  });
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
