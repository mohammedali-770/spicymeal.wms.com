'use strict';
/* The staff handbook (#/handbook): the company's own rules and ways of working, in English and Arabic.
   Everyone reads the published pages and may ask them a question. Managers write pages and changes, the administrator
   publishes. It is not the manual of this system: that is Help (help.js). */

const HB_TOPIC = { WORK: 'Working here', SHIFT: 'Opening and closing the branch', FOOD: 'Food safety', SERVICE: 'Serving customers', KITCHEN: 'Kitchen', CASH: 'Cash and tills', SAFETY: 'Safety and emergencies', PEOPLE: 'Leave, pay and conduct', OTHER: 'Other' };
const HB_STATE = { DRAFT: ['Draft', 'b-DRAFT'], WAITING: ['Waiting to be published', 'b-SUBMITTED'], RETURNED: ['Sent back', 'b-REJECTED'], PUBLISHED: ['Published', 'b-RECEIVED'], REPLACED: ['Earlier version', ''], OUT: ['Taken out', ''] };
const hbTopic = (k) => HB_TOPIC[k] || esc(k);
const hbDay = (iso) => fmtTime(iso).slice(0, 10); // the day in Riyadh
const hbBadge = (s) => `<span class="badge ${HB_STATE[s]?.[1] || ''}">${HB_STATE[s]?.[0] || esc(s)}</span>`;
// a page is written in both languages; a draft may have only one so far
const hbTitle = (p, lang = LANG) => (lang === 'ar' ? p.title_ar || p.title_en : p.title_en || p.title_ar);
const hbText = (p, lang = LANG) => (lang === 'ar' ? p.body_ar || p.body_en : p.body_en || p.body_ar);

/** The page's text as HTML. A line starting with "# " is a heading, "- " a point, "1. " a numbered step; an empty line starts a new paragraph. */
function hbBody(text) {
  const out = []; let list = null, para = [];
  const flush = () => { if (para.length) out.push(`<p>${para.join('<br>')}</p>`); para = []; };
  const close = () => { if (list) out.push(`</${list}>`); list = null; };
  for (const raw of String(text || '').split('\n')) {
    const line = raw.trim();
    const head_ = /^#+\s+(.+)$/.exec(line), dot = /^[-*•]\s+(.+)$/.exec(line), num_ = /^([0-9٠-٩]+)[.)-]\s+(.+)$/.exec(line);
    if (dot || num_) {
      flush();
      const kind = dot ? 'ul' : 'ol';
      if (list !== kind) { close(); out.push(kind === 'ol' ? `<ol start="${Number(num_[1].replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d))) || 1}">` : '<ul>'); list = kind; }
      out.push(`<li>${esc((dot ? dot[1] : num_[2]))}</li>`);
      continue;
    }
    if (!line) { flush(); close(); continue; }
    close();
    if (head_) { flush(); out.push(`<h3>${esc(head_[1])}</h3>`); } else para.push(esc(line));
  }
  flush(); close();
  return out.join('');
}
const hbShow = (p, lang) => `<div class="hb-text" data-noi18n dir="${lang === 'ar' ? 'rtl' : 'ltr'}" lang="${lang}">${hbBody(hbText(p, lang))}</div>`;

// ───────────────────────── the list ─────────────────────────
async function Handbook(main, params, query) {
  const d = await GET('/api/handbook?' + qs({ q: query.q || '' }));
  const title = (p, href) => `<a href="${href}" data-noi18n dir="auto"><b>${esc(hbTitle(p))}</b></a>`;
  const actions = (d.ask_ready ? `<a class="btn" href="#/handbook/ask">${icon('star')}<span>Ask the handbook</span></a>` : '') + (d.can_write ? `<a class="btn primary" href="#/handbook/new">${icon('plus')}<span>New page</span></a>` : '');
  const waiting = (d.working || []).filter((w) => w.status === 'WAITING').length;
  const none = d.total ? 'No page has these words. Try another word.' : d.can_write ? 'No page is published yet. Write the first one with “New page”.' : 'No page is published yet.';
  main.innerHTML = head('Staff Handbook', 'The company’s own rules and ways of working', actions) + `<div class="stack">
    ${d.can_publish && waiting ? `<div class="note warn"><b data-noi18n>${waiting}</b> <span>${waiting === 1 ? 'page is waiting for you to publish' : 'pages are waiting for you to publish'}</span></div>` : ''}
    ${(d.working || []).length ? `<div class="card"><div class="card-h"><h2>Being written</h2></div><div class="tbl-wrap"><table class="t"><thead><tr><th>Page</th><th>Topic</th><th>State</th><th>Written by</th><th>Last change</th></tr></thead><tbody>
      ${d.working.map((w) => `<tr><td>${title(w, `#/handbook/edit/${w.id}`)}<div class="muted small">${w.has_live ? 'A change to a published page' : 'A new page'}</div></td><td>${hbTopic(w.topic)}</td><td>${hbBadge(w.status)}${w.status === 'RETURNED' && w.return_reason ? `<div class="muted small" data-noi18n dir="auto">${esc(w.return_reason)}</div>` : ''}</td><td data-noi18n>${esc(w.written_by || '—')}</td><td data-noi18n>${fmtTime(w.updated_at)}</td></tr>`).join('')}
    </tbody></table></div></div>` : ''}
    ${d.total ? filterForm('hbf', `<label class="f grow">Search the handbook<input class="input" name="q" type="search" maxlength="100" dir="auto" value="${esc(query.q || '')}"></label>`, 'Search') : ''}
    <div class="card"><div class="card-h"><h2>Pages</h2><span class="muted" data-noi18n>${d.pages.length}</span></div><div class="tbl-wrap"><table class="t"><thead><tr><th>Page</th><th>Topic</th><th>Published</th></tr></thead><tbody>
      ${d.pages.map((p) => `<tr><td>${title(p, `#/handbook/${p.id}`)}${p.is_new ? ` <span class="badge b-ACCEPTED">${p.version > 1 ? say('Updated', 'محدّثة') : say('New', 'جديدة')}</span>` : ''}</td><td>${hbTopic(p.topic)}</td><td data-noi18n>${hbDay(p.published_at)}</td></tr>`).join('') || `<tr><td colspan="3" class="empty">${none}</td></tr>`}
    </tbody></table></div></div>
    ${(d.taken_out || []).length ? `<div class="card"><div class="card-h"><h2>Taken out of the handbook</h2></div><div class="tbl-wrap"><table class="t"><thead><tr><th>Page</th><th>Topic</th><th>Taken out on</th></tr></thead><tbody>
      ${d.taken_out.map((p) => `<tr><td>${title(p, `#/handbook/${p.id}`)}</td><td>${hbTopic(p.topic)}</td><td data-noi18n>${hbDay(p.archived_at)}</td></tr>`).join('')}
    </tbody></table></div></div>` : ''}</div>`;
  $('#hbf', main)?.addEventListener('submit', (e) => { e.preventDefault(); location.hash = '#/handbook?' + qs({ q: e.target.q.value.trim() }); });
}

// ───────────────────────── one page ─────────────────────────
async function HandbookPage(main, { id }, query) {
  const p = await GET('/api/handbook/' + encodeURIComponent(id));
  if (!p.live) { location.replace(`#/handbook/edit/${p.id}`); return; }
  const lang = query.lang === 'en' || query.lang === 'ar' ? query.lang : LANG, other = lang === 'ar' ? 'en' : 'ar';
  const actions = `<a class="btn" href="#/handbook">All pages</a><a class="btn" href="#/handbook/${p.id}?lang=${other}"><span data-noi18n>${other === 'ar' ? 'عرض بالعربية' : 'Show in English'}</span></a>`
    + (p.can_write && !p.archived ? `<a class="btn" href="#/handbook/edit/${p.id}">${p.working ? 'Open the draft' : 'Change this page'}</a>` : '')
    + (p.can_publish ? `<button class="btn" id="hb-out">${p.archived ? 'Put back in the handbook' : 'Take out of the handbook'}</button>` : '');
  main.innerHTML = head(`<span data-noi18n dir="auto">${esc(hbTitle(p.live, lang))}</span>`, `<span>${hbTopic(p.topic)}</span> · <span>Published</span> <span data-noi18n>${hbDay(p.live.published_at)}</span>${p.can_write ? ` · <span>Version</span> <span data-noi18n>${p.live.version}</span>` : ''}`, actions) + `<div class="stack">
    ${p.archived ? '<div class="note warn">This page is taken out: staff do not see it and the handbook does not answer from it.</div>' : ''}
    ${p.working && !p.archived ? `<div class="note"><span>A new text of this page is being written. Staff see this one until the new one is published.</span> ${hbBadge(p.working.status)}</div>` : ''}
    <div class="card"><div class="card-b">${hbShow(p.live, lang)}</div></div>
    ${p.versions ? `<div class="card"><div class="card-h"><h2>Versions</h2></div><div class="tbl-wrap"><table class="t"><thead><tr><th class="num">Version</th><th>State</th><th>What changed</th><th>Written by</th><th>Published by</th><th>Published</th><th></th></tr></thead><tbody>
      ${p.versions.map((v) => `<tr><td class="num" data-noi18n>${v.n}</td><td>${hbBadge(v.status === 'PUBLISHED' && p.archived ? 'OUT' : v.status)}</td><td data-noi18n dir="auto">${esc(v.note || '—')}</td><td data-noi18n>${esc(v.written_by || '—')}</td><td data-noi18n>${esc(v.published_by || '—')}</td><td data-noi18n>${fmtTime(v.published_at)}</td>
        <td>${v.status === 'REPLACED' ? `<button class="btn sm" data-ver="${v.id}">Read the text</button>` : ''}</td></tr>`).join('')}
    </tbody></table></div></div>` : ''}</div>`;
  $('#hb-out', main)?.addEventListener('click', (e) => busy(e.currentTarget, async () => {
    if (!p.archived && !await modal({ title: 'Take this page out of the handbook?', body: `<p><b data-noi18n dir="auto">${esc(hbTitle(p.live))}</b></p><p>Staff no longer see it. Its text and versions are kept, and you can put it back.</p>`, ok: 'Take it out', okClass: 'danger' })) return;
    await api('POST', `/api/handbook/${p.id}/archive`, { archived: !p.archived });
    toast(p.archived ? 'The page is back in the handbook' : 'The page is taken out'); router();
  }));
  for (const b of $$('[data-ver]', main)) b.onclick = () => busy(b, async () => {
    const v = await GET(`/api/handbook/${p.id}/versions/${b.dataset.ver}`);
    const canUse = p.can_write && !p.archived && !p.working;
    const use = await dialog({ rawTitle: true, title: `${hbTitle(v, lang)} · ${tr('Version')} ${v.version}`, ok: canUse ? 'Start a change from this text' : 'Close', cancel: canUse ? 'Close' : null, body: hbShow(v, lang), onOk: () => true });
    if (use && canUse) location.hash = `#/handbook/edit/${p.id}?from=${v.id}`;
  });
}

// ───────────────────────── writing ─────────────────────────
async function HandbookEdit(main, { id }, query) {
  if (!id) {
    const l = await GET('/api/handbook');
    if (!l.can_write) { location.replace('#/handbook'); return; }
  }
  const p = id ? await GET('/api/handbook/' + encodeURIComponent(id)) : { id: null, topic: 'WORK', can_write: true, can_publish: state.me.role === 'ADMIN', live: null, working: null, versions: [] };
  if (!p.can_write || p.archived) { location.replace(id ? `#/handbook/${id}` : '#/handbook'); return; }
  const old = query.from && !p.working ? await GET(`/api/handbook/${p.id}/versions/${encodeURIComponent(query.from)}`) : null;
  const w = p.working, v = w || old || p.live || { title_en: '', title_ar: '', body_en: '', body_ar: '' }, adm = p.can_publish;
  const line = (label, name, dir) => `<label class="f">${label}<input class="input" name="${name}" maxlength="120" dir="${dir}" value="${esc(v[name] || '')}"></label>`;
  const area = (label, name, dir) => `<label class="f">${label}<textarea class="input" name="${name}" maxlength="20000" rows="18" dir="${dir}">${esc(v[name] || '')}</textarea></label>`;
  const two = 'grid-template-columns:repeat(auto-fit,minmax(min(320px,100%),1fr))'; // English beside Arabic
  const back = p.live ? `#/handbook/${p.id}` : '#/handbook';
  main.innerHTML = head(!p.id ? 'New handbook page' : p.live ? 'Change a handbook page' : 'Handbook page', p.live ? 'Staff see the published page until the new text is published' : 'Staff see the page once the administrator publishes it', `<a class="btn" href="${back}">Back</a>`) + `<div class="stack">
    ${w?.status === 'RETURNED' ? `<div class="note bad"><b>Sent back by the administrator:</b> <span data-noi18n dir="auto">${esc(w.return_reason || '')}</span></div>` : ''}
    ${w?.status === 'WAITING' ? `<div class="note warn">${adm ? 'This page is waiting for you: publish it, or send it back with what should change.' : 'This page is waiting for the administrator. Saving it as a draft takes it back.'}</div>` : ''}
    ${old ? '<div class="note">An earlier text is in the form. Check it, then save it.</div>' : ''}
    <form class="card" id="hb-f"><div class="card-b stack">
      <div class="form-grid"><label class="f">Topic<select class="input" name="topic">${Object.entries(HB_TOPIC).map(([k, l]) => opt(k, l, w?.topic || p.topic)).join('')}</select></label>
        ${p.live ? `<label class="f">What changed<input class="input" name="note" maxlength="300" dir="auto" value="${esc(w?.note || '')}"></label>` : ''}</div>
      <div class="form-grid" style="${two}">${line('Title (English)', 'title_en', 'ltr')}${line('Title (Arabic)', 'title_ar', 'rtl')}</div>
      <div class="form-grid" style="${two}">${area('Text (English)', 'body_en', 'ltr')}${area('Text (Arabic)', 'body_ar', 'rtl')}</div>
      <div class="muted small">Start a line with “# ” for a heading, “- ” for a point and “1. ” for a numbered step. An empty line starts a new paragraph. Do not write passwords, salaries or anyone’s private details here: every employee reads this.</div></div></form>
    <div class="actionbar"><div class="grow row" style="gap:8px;flex-wrap:wrap"><button class="btn" id="hb-look">Preview</button>${w?.can_drop ? '<button class="btn" id="hb-drop">Remove the draft</button>' : ''}</div>
      <button class="btn" data-act="draft">Save as a draft</button>${adm && w?.status === 'WAITING' ? '<button class="btn" id="hb-return">Send back</button>' : ''}
      ${adm ? '<button class="btn primary lg" data-act="publish">Publish</button>' : '<button class="btn primary lg" data-act="send">Send to be published</button>'}</div></div>`;
  const f = $('#hb-f', main), guard = guardForms(f);
  const read = () => ({ topic: f.topic.value, note: f.note?.value ?? w?.note ?? '', title_en: f.title_en.value, title_ar: f.title_ar.value, body_en: f.body_en.value, body_ar: f.body_ar.value, stamp: w?.stamp });
  f.onsubmit = (e) => e.preventDefault();
  for (const b of $$('[data-act]', main)) b.onclick = () => busy(b, async () => {
    const body = read(), act = b.dataset.act;
    if (act !== 'draft' && !(body.title_en.trim() && body.title_ar.trim() && body.body_en.trim() && body.body_ar.trim())) throw new Error('Write the title and the text in English and Arabic first');
    if (act === 'publish' && !await modal({ title: 'Publish this page?', body: `<p><b data-noi18n dir="auto">${esc(hbTitle(body))}</b></p><p>Every employee can read it at once, in English and Arabic.</p>`, ok: 'Publish' })) return;
    const r = await api(p.id ? 'PUT' : 'POST', '/api/handbook' + (p.id ? '/' + p.id : ''), { ...body, action: act });
    guard.saved(f);
    toast(act === 'publish' ? 'The page is published' : act === 'send' ? 'Sent to the administrator' : 'Draft saved');
    const to = act === 'publish' ? `#/handbook/${r.id}` : act === 'send' ? '#/handbook' : `#/handbook/edit/${r.id}`;
    if (location.hash === to) router(); else location.replace(to);
  });
  $('#hb-look', main).onclick = () => { const t = read(); dialog({ title: 'Preview', ok: 'Close', cancel: null, body: ['en', 'ar'].map((l) => `<h2 data-noi18n dir="${l === 'ar' ? 'rtl' : 'ltr'}">${esc(l === 'ar' ? t.title_ar : t.title_en) || '—'}</h2><div class="hb-text" data-noi18n dir="${l === 'ar' ? 'rtl' : 'ltr'}" lang="${l}">${hbBody(l === 'ar' ? t.body_ar : t.body_en)}</div>`).join('<hr>') }); };
  $('#hb-drop', main)?.addEventListener('click', (e) => busy(e.currentTarget, async () => {
    if (!await modal({ title: 'Remove this draft?', body: `<p><b data-noi18n dir="auto">${esc(hbTitle(v))}</b></p>` + (p.live ? '<p>The new text is lost. The published page stays as it is.</p>' : '<p>The page was never published, so its text is lost.</p>'), ok: 'Remove the draft', okClass: 'danger' })) return;
    await api('DELETE', `/api/handbook/${p.id}/draft`);
    guard.saved(f); toast('Draft removed'); location.replace(back);
  }));
  $('#hb-return', main)?.addEventListener('click', async () => {
    const ok = await formModal({ title: 'Send this page back', ok: 'Send back', note: `<p><b data-noi18n dir="auto">${esc(hbTitle(v))}</b></p>` + (state.dirty ? '<p class="note warn">Your own changes to the text are not kept.</p>' : ''), fields: [{ name: 'reason', label: 'What should change?', type: 'textarea', required: true, full: true }], save: (x) => api('POST', `/api/handbook/${p.id}/return`, { reason: x.reason }) });
    if (ok) { guard.saved(f); toast('Sent back to the writer'); location.replace('#/handbook'); }
  });
}

// ───────────────────────── asking ─────────────────────────
async function HandbookAsk(main) {
  const d = await GET('/api/handbook');
  askChat(main, { title: 'Ask the handbook', sub: 'Answers come only from the published pages of the staff handbook', key: `hb.ask.${state.me.id}`, max: 1000, on: d.ask_ready,
    actions: '<a class="btn" href="#/handbook">All pages</a>', examples: d.pages.slice(0, 4).map((p) => say(`What does the handbook say about “${hbTitle(p)}”?`, `ماذا يقول الدليل عن «${hbTitle(p)}»؟`)),
    off: d.total ? 'Questions are not switched on. You can still read and search the pages.' : 'No page is published yet.',
    foot: 'An answer can be wrong. Open the page it names before you act on it. The ERP does not save your question.',
    send: async (question, history) => {
      const r = await api('POST', '/api/handbook/ask', { question, history });
      return r.found ? { text: r.answer, pages: r.pages } : { text: tr('The handbook does not answer this. Ask your manager.') };
    },
    under: (m) => (m.pages?.length ? `<div class="small hb-from">${esc(tr('From:'))} ${m.pages.map((p) => `<a href="#/handbook/${Number(p.id)}">${esc(hbTitle(p))}</a>`).join(say(', ', '، '))}</div>` : '') });
}
