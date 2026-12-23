'use strict';
/* Built-in email, like Outlook: folders on the left, the list in the middle, the email being read on the right.
   Mail is read live from the company mail host (IMAP) and sent through it (SMTP); see src/mail.js.
   Each person connects their own mailbox; the administrator also connects shared mailboxes (purchasing@ …)
   and chooses who may open them. Everything people typed or received is shown as it is (data-noi18n). */

const ML_KEY = 'wms_mail_acc';
const ml = { accounts: null, at: 0 };
async function mlAccounts(fresh = false) {
  if (fresh || !ml.accounts || Date.now() - ml.at > 60e3) { ml.accounts = await GET('/api/mail/accounts'); ml.at = Date.now(); }
  return ml.accounts;
}
const mlPick = (d, want) => {
  const ids = d.accounts.map((a) => String(a.id));
  let saved = null; try { saved = localStorage.getItem(ML_KEY); } catch { /* storage blocked */ }
  const id = [want, saved].find((x) => x && ids.includes(String(x))) || ids[0];
  try { if (id) localStorage.setItem(ML_KEY, id); } catch { /* storage blocked */ }
  return d.accounts.find((a) => String(a.id) === String(id)) || null;
};
const FOLDER_LABEL = { inbox: 'Inbox', drafts: 'Drafts', sent: 'Sent', archive: 'Archive', junk: 'Junk', trash: 'Deleted', flagged: 'Flagged', all: 'All mail' };
const FOLDER_ICON = { inbox: 'inbox', drafts: 'file', sent: 'send', archive: 'box', junk: 'x', trash: 'x' };
const folderName = (f) => (f.special && FOLDER_LABEL[f.special] ? `<span>${FOLDER_LABEL[f.special]}</span>` : `<span data-noi18n>${esc(f.name || f.path)}</span>`);
const who = (list) => (list || []).map((x) => x.name || x.address).join(', ');
const whoFull = (list) => (list || []).map((x) => (x.name ? `${x.name} <${x.address}>` : x.address)).join(', ');
const mlSize = (n) => (n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
function mlWhen(iso) {
  if (!iso) return '';
  const d = dayOf(iso), today = riyadhToday();
  if (d === today) return hhmm(iso);
  if (d.slice(0, 4) === today.slice(0, 4)) return `${d.slice(8, 10)}/${d.slice(5, 7)}`;
  return fmtDate(d);
}

// ───────────────────────── no mailbox yet ─────────────────────────
function mlNone(main, d) {
  main.innerHTML = head('Email', 'Read and send company email without leaving the system.')
    + `<div class="card"><div class="empty big">${icon('mail')}<b>No mailbox connected yet</b>
      <div>${d.can_add_personal ? 'Connect your work email address once with its password. Your mail stays on the mail host; nothing is copied here.' : 'Ask the administrator to give you a shared mailbox.'}</div>
      <div class="row" style="justify-content:center;margin-top:12px">${d.can_add_personal ? `<button class="btn primary" id="ml-add">${icon('plus')}<span>Connect my mailbox</span></button>` : ''}
      ${d.is_admin ? `<a class="btn" href="#/mail/settings">${icon('gear')}<span>Mailbox settings</span></a>` : ''}</div></div></div>`;
  const b = $('#ml-add', main);
  if (b) b.onclick = async () => { if (await mailboxDialog(null, 'PERSONAL')) router(); };
}

// ───────────────────────── the mailbox ─────────────────────────
async function MailPage(main, _p, query) {
  const d = await mlAccounts(true);
  if (!d.accounts.length) return mlNone(main, d);
  const a = mlPick(d, query.acc);
  const st = { folder: query.folder || '', page: Number(query.page) || 1, search: query.search || '', unread: query.unread === '1', list: null, open: null };
  const accSel = d.accounts.length > 1
    ? `<label class="ml-acc"><span class="sr-only">Mailbox</span><select class="input" id="ml-acc">${d.accounts.map((x) => `<option value="${x.id}" ${x.id === a.id ? 'selected' : ''} data-noi18n>${esc(x.label)}${x.kind === 'SHARED' ? ' · ' + esc(tr('Shared')) : ''}</option>`).join('')}</select></label>`
    : `<span class="chip" data-noi18n>${esc(a.email)}</span>`;
  main.innerHTML = head('Email', '', `${accSel}<a class="btn" href="#/mail/settings" title="Mailbox settings" aria-label="Mailbox settings">${icon('gear')}</a>
      <a class="btn primary" href="#/mail/new?acc=${a.id}">${icon('plus')}<span>New email</span></a>`)
    + `<div class="ml" id="ml">
      <nav class="card ml-folders" id="ml-folders" aria-label="Folders"><div class="ml-wait"><span class="spin"></span></div></nav>
      <section class="card ml-list" id="main-list">
        <div class="ml-bar">
          <form class="ib-search ml-search" role="search">${icon('search')}<input class="input" name="search" type="search" placeholder="Search this folder" value="${esc(st.search)}"></form>
          <div class="seg small"><button type="button" data-unread="0" class="${st.unread ? '' : 'on'}">All</button><button type="button" data-unread="1" class="${st.unread ? 'on' : ''}">Unread</button></div>
          <button type="button" class="btn sm" id="ml-refresh" title="Check for new email" aria-label="Check for new email">${icon('history')}</button>
        </div>
        <div id="ml-rows"><div class="ml-wait"><span class="spin"></span><span>Opening the mailbox…</span></div></div>
      </section>
      <section class="card ml-read" id="ml-read" aria-live="polite"><div class="empty">${icon('mail')}<b>Choose an email to read</b></div></section>
    </div>`;
  const acc = $('#ml-acc', main);
  if (acc) acc.onchange = () => { location.hash = '#/mail?' + qs({ acc: acc.value }); };
  const url = () => '#/mail?' + qs({ acc: a.id, folder: st.folder, page: st.page > 1 ? st.page : '', search: st.search, unread: st.unread ? '1' : '' });
  const keepUrl = () => history.replaceState(null, '', url());

  async function load() {
    $('#ml-rows', main).innerHTML = `<div class="ml-wait"><span class="spin"></span><span>Opening the mailbox…</span></div>`;
    let r;
    try { r = await GET(`/api/mail/${a.id}/messages?` + qs({ folder: st.folder, page: st.page, search: st.search, unread: st.unread ? '1' : '' })); } catch (e) {
      $('#ml-rows', main).innerHTML = `<div class="note bad">${esc(e.message)}</div><div class="row" style="padding:12px"><a class="btn" href="#/mail/settings">${icon('gear')}<span>Mailbox settings</span></a></div>`;
      $('#ml-folders', main).innerHTML = '';
      return;
    }
    st.list = r; st.folder = r.folder;
    keepUrl();
    $('#ml-folders', main).innerHTML = r.folders.map((f) => `<a href="#" data-folder="${esc(f.path)}" class="ml-f ${f.path === r.folder ? 'on' : ''}">${icon(FOLDER_ICON[f.special] || 'file')}${folderName(f)}${f.unseen && f.special !== 'sent' && f.special !== 'trash' && f.special !== 'drafts' ? `<span class="badge count">${f.unseen}</span>` : ''}</a>`).join('');
    const isSent = ['sent', 'drafts'].includes((r.folders.find((f) => f.path === r.folder) || {}).special);
    const pages = Math.max(1, Math.ceil(r.total / r.page_size));
    $('#ml-rows', main).innerHTML = (r.messages.length ? r.messages.map((m) => {
      const name = isSent ? who(m.to) : who(m.from);
      return `<a class="ml-row ${m.seen ? '' : 'unread'} ${st.open === m.uid ? 'on' : ''}" href="#" data-uid="${m.uid}">${avatar(name || '?', 'sm')}
        <span class="ml-main"><span class="ml-top"><b class="ml-who" data-noi18n dir="auto">${esc(name || tr('(no sender)'))}</b><time>${mlWhen(m.date)}</time></span>
        <span class="ml-subj"><span data-noi18n dir="auto">${esc(m.subject || tr('(no subject)'))}</span>${m.attachment ? `<span class="ml-clip" title="Has attachments" aria-label="Has attachments">📎</span>` : ''}${m.flagged ? `<span class="ml-flag" title="Flagged" aria-label="Flagged">${icon('star')}</span>` : ''}${m.answered ? `<span class="badge">Replied</span>` : ''}</span></span></a>`;
    }).join('') : `<div class="empty big">${icon('inbox')}<b>${st.search ? 'No email matches this search' : st.unread ? 'Nothing unread' : 'This folder is empty'}</b></div>`)
      + (pages > 1 ? `<div class="ml-pager"><button class="btn sm" data-page="${st.page - 1}" ${st.page <= 1 ? 'disabled' : ''} aria-label="Newer">${icon('chevL')}</button>
          <span class="muted small">${tr('Page {n} of {m}').replace('{n}', st.page).replace('{m}', pages)} · ${tr('{n} emails').replace('{n}', r.total)}</span>
          <button class="btn sm" data-page="${st.page + 1}" ${st.page >= pages ? 'disabled' : ''} aria-label="Older">${icon('chevR')}</button></div>` : '');
  }

  async function openMsg(uid) {
    st.open = uid;
    $$('.ml-row', main).forEach((r) => r.classList.toggle('on', Number(r.dataset.uid) === uid));
    const row = $(`.ml-row[data-uid="${uid}"]`, main); if (row) row.classList.remove('unread');
    $('#ml').classList.add('reading');
    const pane = $('#ml-read', main);
    pane.innerHTML = `<div class="ml-wait"><span class="spin"></span></div>`;
    if (matchMedia('(max-width: 1250px)').matches) pane.scrollIntoView({ block: 'start', behavior: 'smooth' });
    let m;
    try { m = await GET(`/api/mail/${a.id}/message?` + qs({ folder: st.folder, uid })); } catch (e) { pane.innerHTML = `<div class="note bad">${esc(e.message)}</div>`; return; }
    if (st.open !== uid) return;
    const folders = st.list ? st.list.folders : [];
    const here = folders.find((f) => f.path === st.folder) || {};
    const remote = m.html && /<img\b[^>]*\bsrc\s*=\s*["']?https?:/i.test(m.html);
    const href = (mode) => `#/mail/new?` + qs({ acc: a.id, mode, folder: st.folder, uid });
    pane.innerHTML = `<div class="ml-head">
        <button type="button" class="btn sm ml-back" id="ml-back">${icon('chevL')}<span>Back</span></button>
        <h2 data-noi18n dir="auto">${esc(m.subject || tr('(no subject)'))}</h2>
        <div class="ml-from">${avatar(who(m.from) || '?')}<div><b data-noi18n dir="auto">${esc(whoFull(m.from))}</b>
          <div class="muted small"><span>To</span>: <span data-noi18n>${esc(whoFull(m.to))}</span>${m.cc.length ? ` · <span>Cc</span>: <span data-noi18n>${esc(whoFull(m.cc))}</span>` : ''}</div>
          <div class="muted small">${m.date ? fmtTime(m.date) : ''}</div></div></div>
        <div class="row ml-acts">
          ${here.special === 'drafts' || m.draft ? `<a class="btn primary sm" href="${href('draft')}">${icon('file')}<span>Continue writing</span></a>` : `
          <a class="btn sm" href="${href('reply')}">${icon('chevL')}<span>Reply</span></a>
          <a class="btn sm" href="${href('all')}">${icon('users')}<span>Reply all</span></a>
          <a class="btn sm" href="${href('forward')}">${icon('chevR')}<span>Forward</span></a>`}
          <button type="button" class="btn sm" data-act="ai" hidden>${icon('star')}<span>Summarise (AI)</span></button>
          <span class="grow"></span>
          <button type="button" class="btn sm" data-act="unread">Mark unread</button>
          <button type="button" class="btn sm ${m.flagged ? 'on' : ''}" data-act="flag" aria-pressed="${m.flagged}">${icon('star')}<span>${m.flagged ? 'Flagged' : 'Flag for follow-up'}</span></button>
          <label class="ml-move"><span class="sr-only">Move to</span><select class="input sm" data-act="move"><option value="">Move to…</option>${folders.filter((f) => f.path !== st.folder).map((f) => `<option value="${esc(f.path)}" ${f.special ? '' : 'data-noi18n'}>${f.special && FOLDER_LABEL[f.special] ? esc(tr(FOLDER_LABEL[f.special])) : esc(f.name || f.path)}</option>`).join('')}</select></label>
          <button type="button" class="btn sm danger" data-act="delete">${icon('x')}<span>${here.special === 'trash' ? 'Delete for good' : 'Delete'}</span></button>
        </div></div>
      ${m.attachments.length ? `<div class="ml-files">${m.attachments.map((f) => `<a class="chip" href="/api/mail/${a.id}/attachment?${esc(qs({ folder: st.folder, uid, index: f.index }))}" download>${icon('file')}<span data-noi18n>${esc(f.name)}</span> <span class="muted">${mlSize(f.size)}</span></a>`).join('')}</div>` : ''}
      ${remote ? `<div class="note ml-note">Pictures from the internet are not shown, to keep your mailbox private. Pictures sent inside the email are shown.</div>` : ''}
      <div id="ml-ai"></div>
      <iframe class="ml-body" title="Email" sandbox="allow-same-origin allow-popups allow-popups-to-escape-sandbox" referrerpolicy="no-referrer"></iframe>`;
    const fr = $('.ml-body', pane);
    const base = `<meta charset="utf-8"><style>html,body{margin:0}body{padding:4px 2px 16px;font:14px/1.55 Inter,system-ui,-apple-system,"Segoe UI",Tahoma,sans-serif;color:#1f1a17;overflow-wrap:anywhere}img{max-width:100%;height:auto}pre{white-space:pre-wrap;font:inherit}blockquote{margin:0 0 0 8px;padding-left:10px;border-left:3px solid #e2d8c7;color:#5b524b}a{color:#b0102a}table{max-width:100%}</style>`;
    fr.srcdoc = `<!doctype html><html><head>${base}</head><body dir="auto">${m.html || `<pre>${esc(m.text)}</pre>`}</body></html>`;
    fr.onload = () => {
      try {
        const doc = fr.contentDocument;
        doc.querySelectorAll('a[href]').forEach((x) => { x.target = '_blank'; x.rel = 'noopener noreferrer'; });
        const fit = () => { fr.style.height = Math.min(Math.max(doc.documentElement.scrollHeight + 8, 120), 20000) + 'px'; };
        fit(); setTimeout(fit, 400);
        doc.querySelectorAll('img').forEach((im) => im.addEventListener('load', fit));
      } catch { /* the browser keeps it apart */ }
    };
    $('#ml-back', pane).onclick = () => { st.open = null; $('#ml').classList.remove('reading'); $$('.ml-row', main).forEach((r) => r.classList.remove('on')); };
    aiAvail().then((x) => { const b = $('[data-act="ai"]', pane); if (x.email && b && !(here.special === 'drafts' || m.draft)) b.hidden = false; });
    pane.onclick = async (e) => {
      const b = e.target.closest('button[data-act]'); if (!b) return;
      // the email helper: a short summary and what the sender asks for, with a way to draft the reply
      if (b.dataset.act === 'ai') await busy(b, async () => {
        const r = await api('POST', `/api/ai/mail/${a.id}/summary`, { folder: st.folder, uid });
        if (st.open !== uid) return;
        const URG = { high: ['Urgent', 'b-REJECTED'], normal: null, low: null };
        $('#ml-ai', pane).innerHTML = `<div class="note ml-ai"><div class="row" style="gap:8px;align-items:center"><b>Summary by AI</b>${URG[r.urgency] ? `<span class="badge ${URG[r.urgency][1]}">${URG[r.urgency][0]}</span>` : ''}</div>
          <p data-noi18n dir="auto">${esc(r.summary)}</p>${r.asks.length ? `<div class="muted small">What they ask for</div><ul class="brief-list warn" data-noi18n dir="auto">${r.asks.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
          <div class="row" style="margin-top:8px"><a class="btn sm primary" href="${href('reply')}&ai=1">Draft a reply with AI</a></div></div>`;
      });
      if (b.dataset.act === 'unread') await busy(b, async () => { await api('POST', `/api/mail/${a.id}/flags`, { folder: st.folder, uid, seen: false }); toast(tr('Marked unread')); await load(); });
      if (b.dataset.act === 'flag') await busy(b, async () => { await api('POST', `/api/mail/${a.id}/flags`, { folder: st.folder, uid, flagged: !m.flagged }); m.flagged = !m.flagged; b.classList.toggle('on', m.flagged); b.setAttribute('aria-pressed', m.flagged); $('span', b).textContent = tr(m.flagged ? 'Flagged' : 'Flag for follow-up'); load(); });
      if (b.dataset.act === 'delete') {
        if (here.special === 'trash' && !(await modal({ title: 'Delete this email for good?', body: 'It is removed from the mail host and cannot be brought back.', ok: 'Delete for good', okClass: 'danger' }))) return;
        await busy(b, async () => { const r = await api('POST', `/api/mail/${a.id}/move`, { folder: st.folder, uid, delete: true }); toast(tr(r.deleted ? 'Email deleted' : 'Moved to Deleted')); closeRead(); await load(); });
      }
    };
    $('select[data-act="move"]', pane).onchange = async (e) => {
      const to = e.target.value; if (!to) return;
      await busy(e.target, async () => { await api('POST', `/api/mail/${a.id}/move`, { folder: st.folder, uid, to }); toast(tr('Email moved')); closeRead(); await load(); });
    };
  }
  const closeRead = () => { st.open = null; $('#ml').classList.remove('reading'); $('#ml-read', main).innerHTML = `<div class="empty">${icon('mail')}<b>Choose an email to read</b></div>`; };

  main.addEventListener('click', (e) => {
    const f = e.target.closest('[data-folder]');
    if (f) { e.preventDefault(); st.folder = f.dataset.folder; st.page = 1; st.search = ''; $('.ml-search input', main).value = ''; closeRead(); load(); return; }
    const r = e.target.closest('.ml-row');
    if (r) { e.preventDefault(); openMsg(Number(r.dataset.uid)); return; }
    const p = e.target.closest('[data-page]');
    if (p && !p.disabled) { st.page = Number(p.dataset.page); load(); $('#main-list').scrollIntoView({ block: 'start' }); return; }
    const u = e.target.closest('[data-unread]');
    if (u) { st.unread = u.dataset.unread === '1'; st.page = 1; $$('[data-unread]', main).forEach((x) => x.classList.toggle('on', x === u)); load(); }
  });
  $('#ml-refresh', main).onclick = (e) => busy(e.currentTarget, load);
  $('.ml-search', main).onsubmit = (e) => { e.preventDefault(); st.search = e.target.search.value.trim(); st.page = 1; closeRead(); load(); };
  await load();
  if (query.uid) openMsg(Number(query.uid));
}

// ───────────────────────── writing an email ─────────────────────────
// A received email put into the writer: its own style sheets and fixed positions would reach the whole page, so they go.
function quoteSafe(html) {
  const doc = new DOMParser().parseFromString(String(html || ''), 'text/html');
  doc.querySelectorAll('style, link, meta, title, base, script, iframe, object, embed, form').forEach((x) => x.remove());
  doc.querySelectorAll('[style]').forEach((x) => { ['position', 'z-index', 'inset', 'top', 'left', 'right', 'bottom'].forEach((k) => x.style.removeProperty(k)); });
  doc.querySelectorAll('[class], [id]').forEach((x) => { x.removeAttribute('class'); x.removeAttribute('id'); });
  // the writer is part of the page itself (no sandbox), so nothing in a received email may run there:
  // no event handlers (onerror, onload...) and no javascript: links, however they are written
  doc.querySelectorAll('svg, math, noscript, template').forEach((x) => x.remove());
  doc.body.querySelectorAll('*').forEach((x) => {
    [...x.attributes].forEach((at) => {
      const n = at.name.toLowerCase(), v = at.value.replace(/[\u0000-\u0020]/g, '').toLowerCase();
      if (n.startsWith('on') || (/^(href|src|action|formaction|xlink:href|background|poster)$/.test(n) && /^(javascript|vbscript):/.test(v))) x.removeAttribute(at.name);
    });
  });
  return doc.body.innerHTML;
}
const quoteHead = (m) => `<p>${esc(tr('On {d}, {w} wrote:').replace('{d}', m.date ? fmtTime(m.date) : '').replace('{w}', whoFull(m.from)))}</p>`;
const quoted = (m) => `<br><blockquote>${quoteHead(m)}${m.html ? quoteSafe(m.html) : `<pre>${esc(m.text)}</pre>`}</blockquote>`;
const fwdHead = (m) => `<br><p>---------- ${esc(tr('Forwarded message'))} ----------<br>${esc(tr('From'))}: ${esc(whoFull(m.from))}<br>${esc(tr('Date'))}: ${m.date ? fmtTime(m.date) : ''}<br>${esc(tr('Subject'))}: ${esc(m.subject)}<br>${esc(tr('To'))}: ${esc(whoFull(m.to))}</p>`;
const addrList = (list) => (list || []).map((x) => (x.name ? `"${x.name.replace(/"/g, '')}" <${x.address}>` : x.address)).join(', ');
const prefixed = (p, s) => (new RegExp('^' + p + ':', 'i').test(s || '') ? s : `${p}: ${s || ''}`);
const TOOLS = [['bold', 'B', 'Bold'], ['italic', 'I', 'Italic'], ['underline', 'U', 'Underline'], ['strikeThrough', 'S', 'Strikethrough'], ['-'],
  ['insertUnorderedList', '•', 'Bulleted list'], ['insertOrderedList', '1.', 'Numbered list'], ['formatBlock:blockquote', '❝', 'Quote'], ['-'],
  ['justifyLeft', '⇤', 'Align left'], ['justifyCenter', '≡', 'Centre'], ['justifyRight', '⇥', 'Align right'], ['dir', '⇄', 'Right to left / left to right'], ['-'],
  ['createLink', '🔗', 'Add a link'], ['removeFormat', '⌫', 'Clear formatting']];
const COLORS = ['#1f1a17', '#c8102e', '#b45309', '#15803d', '#1d4ed8', '#7c3aed'];
function editorHtml(id) {
  return `<div class="ed"><div class="ed-bar" role="toolbar" aria-label="Formatting">${TOOLS.map(([c, g, l]) => (c === '-' ? '<span class="ed-sep"></span>'
    : `<button type="button" class="ed-b" data-cmd="${c}" title="${l}" aria-label="${l}"><span data-noi18n>${g}</span></button>`)).join('')}
    <span class="ed-sep"></span><label class="ed-size"><span class="sr-only">Text size</span><select class="input sm" data-size><option value="">Size</option><option value="2">Small</option><option value="3">Normal</option><option value="5">Large</option><option value="6">Larger</option></select></label>
    ${COLORS.map((c) => `<button type="button" class="ed-c" data-color="${c}" style="--c:${c}" title="Text colour" aria-label="Text colour"></button>`).join('')}</div>
    <div class="ed-area input" id="${id}" contenteditable="true" role="textbox" aria-multiline="true" aria-label="Message" data-noi18n dir="auto"></div></div>`;
}
function wireEditor(root, area, onChange) {
  const bar = $('.ed-bar', root);
  bar.addEventListener('mousedown', (e) => { if (e.target.closest('button')) e.preventDefault(); }); // keep the selection in the text
  bar.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-cmd]'), c = e.target.closest('[data-color]');
    area.focus();
    if (c) { document.execCommand('foreColor', false, c.dataset.color); onChange(); return; }
    if (!b) return;
    const cmd = b.dataset.cmd;
    if (cmd === 'dir') {
      const sel = getSelection(); let el = sel.anchorNode && (sel.anchorNode.nodeType === 1 ? sel.anchorNode : sel.anchorNode.parentElement);
      el = el && el.closest('p, div, li, blockquote'); if (!el || !area.contains(el) || el === area) el = area;
      el.dir = (el.dir || getComputedStyle(el).direction) === 'rtl' ? 'ltr' : 'rtl'; onChange(); return;
    }
    if (cmd === 'createLink') {
      const range = getSelection().rangeCount ? getSelection().getRangeAt(0) : null;
      const v = await modal({ title: 'Add a link', body: '', ok: 'Add link', input: 'Web address' });
      if (!v) return;
      area.focus(); if (range) { getSelection().removeAllRanges(); getSelection().addRange(range); }
      const url = /^(https?:|mailto:)/i.test(v) ? v : `https://${v}`;
      document.execCommand('createLink', false, url); onChange(); return;
    }
    const [name, arg] = cmd.split(':');
    document.execCommand(name, false, arg || null); onChange();
  });
  $('[data-size]', bar).onchange = (e) => { area.focus(); if (e.target.value) document.execCommand('fontSize', false, e.target.value); e.target.value = ''; onChange(); };
  area.addEventListener('input', onChange);
}
const readFile = (f) => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => no(r.error); r.readAsDataURL(f); });

async function MailCompose(main, _p, query) {
  const d = await mlAccounts();
  if (!d.accounts.length) return mlNone(main, d);
  let a = mlPick(d, query.acc);
  const mode = ['reply', 'all', 'forward', 'draft'].includes(query.mode) ? query.mode : null;
  let orig = null;
  if (mode) orig = await GET(`/api/mail/${a.id}/message?` + qs({ folder: query.folder, uid: query.uid, peek: '1' }));
  const sig = (acc) => (acc.signature ? `<div class="ml-sig"><br>-- <br>${acc.signature}</div>` : '');
  const mine = new Set(d.accounts.map((x) => x.email.toLowerCase()));
  let to = query.to || '', cc = '', bcc = '', subject = '', body = `<p><br></p>${sig(a)}`;
  if (orig && mode === 'draft') { to = addrList(orig.to); cc = addrList(orig.cc); bcc = addrList(orig.bcc); subject = orig.subject; body = orig.html ? quoteSafe(orig.html) : esc(orig.text).replace(/\n/g, '<br>'); }
  else if (orig && (mode === 'reply' || mode === 'all')) {
    const back = orig.reply_to.length ? orig.reply_to : orig.from;
    to = addrList(back);
    if (mode === 'all') cc = addrList([...orig.to, ...orig.cc].filter((x) => !mine.has(String(x.address).toLowerCase()) && !back.some((b) => b.address === x.address)));
    subject = prefixed('Re', orig.subject);
    body = `<p><br></p>${sig(a)}${quoted(orig)}`;
  } else if (orig && mode === 'forward') {
    subject = prefixed('Fwd', orig.subject);
    body = `<p><br></p>${sig(a)}${fwdHead(orig)}${orig.html ? quoteSafe(orig.html) : `<pre>${esc(orig.text)}</pre>`}`;
  }
  const title = { reply: 'Reply', all: 'Reply all', forward: 'Forward', draft: 'Draft' }[mode] || 'New email';
  main.innerHTML = head(title, '', `<a class="btn" href="#/mail?acc=${a.id}">Cancel</a>`)
    + `<form class="card card-b stack ml-compose" id="mf" autocomplete="off" novalidate>
      <div class="ml-line"><span class="ml-l">From</span>${d.accounts.length > 1 && !mode
        ? `<select class="input" name="acc">${d.accounts.map((x) => `<option value="${x.id}" ${x.id === a.id ? 'selected' : ''} data-noi18n>${esc(x.from_name ? `${x.from_name} <${x.email}>` : x.email)}</option>`).join('')}</select>`
        : `<span class="chip" data-noi18n>${esc(a.email)}</span>`}</div>
      <label class="ml-line"><span class="ml-l">To</span><input class="input" name="to" inputmode="email" data-noi18n placeholder="name@company.com, …"></label>
      <div class="ml-cc-btns"><button type="button" class="btn sm ghost" data-show="cc">Cc</button><button type="button" class="btn sm ghost" data-show="bcc">Bcc</button></div>
      <label class="ml-line" data-row="cc" hidden><span class="ml-l">Cc</span><input class="input" name="cc" inputmode="email" data-noi18n></label>
      <label class="ml-line" data-row="bcc" hidden><span class="ml-l">Bcc</span><input class="input" name="bcc" inputmode="email" data-noi18n></label>
      <label class="ml-line"><span class="ml-l">Subject</span><input class="input" name="subject" maxlength="300" data-noi18n></label>
      <div class="ml-aibar" id="ml-aibar" hidden><details ${query.ai === '1' ? 'open' : ''}><summary>${icon('star')}<span>Write with AI</span></summary><div class="stack" style="margin-top:8px">
        <label class="f">${mode === 'reply' || mode === 'all' ? 'What should the reply say? (optional)' : 'What should the email say?'}<textarea class="input" id="ml-ai-what" rows="2" maxlength="2000" dir="auto"></textarea></label>
        <div class="row" style="gap:8px;align-items:end"><label class="f">Language<select class="input" id="ml-ai-lang">${mode ? '<option value="">Same as the email</option>' : ''}<option value="en">English</option><option value="ar">العربية</option></select></label>
        <button type="button" class="btn" id="ml-ai-go">Draft it</button><span class="muted small">The draft replaces what you typed above the signature. Read it before you send.</span></div></div></details></div>
      ${editorHtml('ml-ed')}
      ${mode === 'forward' && orig.attachments.length ? `<div class="ml-files"><span class="muted small">Attachments of the original email go with it:</span> ${orig.attachments.map((f) => `<span class="chip">${icon('file')}<span data-noi18n>${esc(f.name)}</span></span>`).join('')}</div>` : ''}
      <div class="ml-files" id="ml-att"></div>
      <div class="row"><label class="btn">${icon('file')}<span>Attach files</span><input type="file" multiple hidden id="ml-file"></label>
        <span class="muted small">At most 3 MB in one email</span><span class="grow"></span>
        <span class="muted small">Ctrl+Enter sends</span>
        <button type="button" class="btn" id="ml-draft">Save draft</button>
        <button class="btn primary lg" id="ml-send">${icon('send')}<span>Send</span></button></div>
    </form>`;
  const f = $('#mf', main), area = $('#ml-ed', main);
  f.to.value = to; f.cc.value = cc; f.bcc.value = bcc; f.subject.value = subject;
  area.innerHTML = body;
  if (mode !== 'draft' && mode !== 'forward') aiAvail().then((x) => { if (x.email && $('#ml-aibar', main)) $('#ml-aibar', main).hidden = false; });
  $('#ml-ai-go', main).onclick = (e) => busy(e.target, async () => {
    const r = await api('POST', `/api/ai/mail/${a.id}/draft`, { folder: query.folder, uid: mode ? query.uid : undefined, instruction: $('#ml-ai-what', main).value, lang: $('#ml-ai-lang', main).value });
    const html = r.body.split(/\n{2,}/).map((p) => `<p dir="auto">${esc(p).replace(/\n/g, '<br>')}</p>`).join('');
    // keep the signature and the quoted email; replace what is above them
    const keep = $('.ml-sig', area) || $('blockquote', area);
    if (keep) { while (keep.previousSibling) keep.previousSibling.remove(); keep.insertAdjacentHTML('beforebegin', html); } else area.innerHTML = html + area.innerHTML;
    if (!mode && r.subject && !f.subject.value) f.subject.value = r.subject;
    state.dirty = true; toast('Draft written. Read it before you send.');
  });
  if (cc) $('[data-row="cc"]', f).hidden = false;
  if (bcc) $('[data-row="bcc"]', f).hidden = false;
  let draftUid = mode === 'draft' ? Number(query.uid) : null;
  const files = [];
  let keep = mode === 'draft' ? orig.attachments.map((x) => ({ index: x.index, name: x.name, size: x.size })) : [];
  const dirty = () => { state.dirty = true; };
  wireEditor(f, area, dirty);
  f.addEventListener('input', dirty);
  f.addEventListener('click', (e) => { const s = e.target.closest('[data-show]'); if (s) { const r = $(`[data-row="${s.dataset.show}"]`, f); r.hidden = false; $('input', r).focus(); s.hidden = true; } });
  if (f.acc) f.acc.onchange = () => {
    const was = a; a = d.accounts.find((x) => String(x.id) === f.acc.value) || a;
    const old = $('.ml-sig', area); if (old && was.signature !== a.signature) old.outerHTML = sig(a) || '';
  };
  const drawFiles = () => {
    $('#ml-att', f).innerHTML = keep.map((x, i) => `<span class="chip on">${icon('file')}<span data-noi18n>${esc(x.name)}</span> <span class="muted">${mlSize(x.size)}</span><button type="button" class="chip-x" data-rmk="${i}" aria-label="Remove">×</button></span>`).join('') + files.map((x, i) => `<span class="chip on">${icon('file')}<span data-noi18n>${esc(x.name)}</span> <span class="muted">${mlSize(x.size)}</span><button type="button" class="chip-x" data-rmf="${i}" aria-label="Remove">×</button></span>`).join('');
  };
  $('#ml-file', f).onchange = async (e) => {
    for (const file of e.target.files) {
      if (files.reduce((s, x) => s + x.size, 0) + file.size > 3 * 1024 * 1024) { toast(tr('Attachments are too large: at most 3 MB in one email'), true); break; }
      files.push({ name: file.name, type: file.type || 'application/octet-stream', size: file.size, data: await readFile(file) });
    }
    e.target.value = ''; drawFiles(); dirty();
  };
  drawFiles();
  $('#ml-att', f).addEventListener('click', (e) => { const k = e.target.closest('[data-rmk]'); if (k) { keep.splice(Number(k.dataset.rmk), 1); drawFiles(); dirty(); } });
  $('#ml-att', f).onclick = (e) => { const x = e.target.closest('[data-rmf]'); if (x) { files.splice(Number(x.dataset.rmf), 1); drawFiles(); } };
  const payload = () => ({
    to: f.to.value, cc: f.cc.value, bcc: f.bcc.value, subject: f.subject.value, html: area.innerHTML,
    attachments: files.map((x) => ({ name: x.name, type: x.type, data: x.data })), draft_uid: draftUid, draft_keep: draftUid ? keep.map((x) => x.index) : [],
    ...(orig && (mode === 'reply' || mode === 'all') ? { in_reply_to: orig.message_id, references: orig.references, reply_uid: orig.uid, reply_folder: orig.folder } : {}),
    ...(orig && mode === 'forward' ? { forward_uid: orig.uid, forward_folder: orig.folder } : {}),
  });
  const send = () => busy($('#ml-send', f), async () => {
    if (!f.to.value.trim() && !f.cc.value.trim() && !f.bcc.value.trim()) { f.to.focus(); throw new Error(tr('Add at least one recipient')); }
    if (!f.subject.value.trim() && !(await modal({ title: 'Send without a subject?', body: 'The email has no subject.', ok: 'Send' }))) return;
    await api('POST', `/api/mail/${a.id}/send`, payload());
    state.dirty = false;
    toast(tr('Email sent'));
    location.hash = `#/mail?acc=${a.id}`;
  });
  f.onsubmit = (e) => { e.preventDefault(); send(); };
  f.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); send(); } });
  $('#ml-draft', f).onclick = (e) => busy(e.currentTarget, async () => {
    const r = await api('POST', `/api/mail/${a.id}/draft`, payload());
    // the new draft holds the new files first, then the ones kept
    if (r.uid) { keep = [...files, ...keep].map((x, i) => ({ index: i, name: x.name, size: x.size })); files.length = 0; } else keep = [];
    draftUid = r.uid; state.dirty = false; drawFiles();
    toast(tr('Draft saved'));
  });
  (mode === 'reply' || mode === 'all' ? area : f.to).focus();
}

// ───────────────────────── mailbox settings ─────────────────────────
const PRESETS = [
  ['zoho', 'Zoho Mail (company domain)', 'imappro.zoho.com', 'smtppro.zoho.com'],
  ['zoho-free', 'Zoho Mail (zoho.com address)', 'imap.zoho.com', 'smtp.zoho.com'],
  ['zoho-eu', 'Zoho Mail Europe', 'imappro.zoho.eu', 'smtppro.zoho.eu'],
  ['godaddy', 'GoDaddy Workspace email', 'imap.secureserver.net', 'smtpout.secureserver.net'],
  ['hostinger', 'Hostinger', 'imap.hostinger.com', 'smtp.hostinger.com'],
  ['cpanel', 'cPanel hosting (mail.your-domain)', 'mail.{domain}', 'mail.{domain}'],
  ['other', 'Other (enter the servers)', '', ''],
];
async function mailboxDialog(acct, kind, people) {
  const shared = (acct ? acct.kind : kind) === 'SHARED';
  const v = acct || { imap_port: 993, smtp_port: 465, imap_tls: true, smtp_tls: true, save_sent: true };
  const preset = acct ? (PRESETS.find((p) => p[2] && p[2] === acct.imap_host) || PRESETS[PRESETS.length - 1])[0] : 'zoho';
  const dir = shared ? await cmPeople() : null;
  const r = await dialog({
    title: acct ? (shared ? 'Change shared mailbox' : 'Change my mailbox') : (shared ? 'Add a shared mailbox' : 'Connect my mailbox'), wide: true, ok: acct ? 'Check and save' : 'Check and connect',
    body: `<div class="form-grid">
      <label class="f">Email address<input class="input" name="email" type="email" required value="${esc(v.email || '')}" data-noi18n placeholder="name@company.com"></label>
      <label class="f">Password<input class="input" name="password" type="password" autocomplete="new-password" ${acct ? 'placeholder="Leave empty to keep the saved password"' : 'required'}></label>
      <label class="f">Mail host<select class="input" name="preset">${PRESETS.map((p) => `<option value="${p[0]}" ${p[0] === preset ? 'selected' : ''}>${p[1]}</option>`).join('')}</select></label>
      <label class="f">Name shown in the list<input class="input" name="label" maxlength="60" value="${esc(v.label || '')}" data-noi18n placeholder="${shared ? 'For example: Purchasing' : 'For example: My work email'}"></label>
      <label class="f">Sender name<input class="input" name="from_name" maxlength="80" value="${esc(v.from_name || '')}" data-noi18n placeholder="${shared ? 'For example: SpicyMeal Purchasing' : 'Your name'}"></label>
      <label class="f">User name<input class="input" name="username" value="${esc(acct && acct.username !== acct.email ? acct.username : '')}" data-noi18n placeholder="Usually the email address"></label>
    </div>
    <details class="ml-adv" ${preset === 'other' ? 'open' : ''}><summary>Servers</summary><div class="form-grid">
      <label class="f">Incoming server (IMAP)<input class="input" name="imap_host" value="${esc(v.imap_host || '')}" data-noi18n></label>
      <label class="f">Port<select class="input" name="imap_port">${[993, 143].map((p) => `<option ${p === v.imap_port ? 'selected' : ''}>${p}</option>`).join('')}</select></label>
      <label class="f">Outgoing server (SMTP)<input class="input" name="smtp_host" value="${esc(v.smtp_host || '')}" data-noi18n></label>
      <label class="f">Port<select class="input" name="smtp_port">${[465, 587, 25, 2525].map((p) => `<option ${p === v.smtp_port ? 'selected' : ''}>${p}</option>`).join('')}</select></label>
    </div><label class="row" style="gap:6px;margin-top:8px"><input type="checkbox" name="save_sent" ${v.save_sent ? 'checked' : ''}> <span>Keep a copy of sent email in the Sent folder (turn off if your mail host already does)</span></label></details>
    <div class="f"><span>Signature</span>${editorHtml('ml-sig-ed')}</div>
    ${shared ? `<div class="f"><span>Who can open it</span><div id="ml-pk"></div><small class="muted">The administrator can always open it.</small></div>` : ''}
    <p class="muted small">The password is kept encrypted. The connection is checked before it is saved.</p>`,
    onOpen: (form) => {
      const sigEd = $('#ml-sig-ed', form); sigEd.innerHTML = v.signature || ''; sigEd.classList.add('ed-small');
      wireEditor(form, sigEd, () => { form.dataset.touched = '1'; });
      const fill = () => {
        const p = PRESETS.find((x) => x[0] === form.preset.value); const dom = (form.email.value.split('@')[1] || '').trim();
        if (!p || p[0] === 'other') { $('.ml-adv', form).open = true; return; }
        form.imap_host.value = p[2].replace('{domain}', dom); form.smtp_host.value = p[3].replace('{domain}', dom);
        form.imap_port.value = '993'; form.smtp_port.value = '465';
      };
      form.preset.onchange = fill;
      form.email.addEventListener('change', () => { if (form.preset.value === 'cpanel' || !form.imap_host.value) fill(); });
      if (!acct) fill();
      if (shared) {
        const initial = (acct?.access || []).map((x) => (x.role ? 'r' + x.role : 'u' + x.user_id));
        form._pk = peoplePicker($('#ml-pk', form), { ...dir, teams: [] }, { initial, placeholder: 'Type a name or a job…' });
      }
    },
    onOk: async (form) => {
      const body = { kind: shared ? 'SHARED' : 'PERSONAL', email: form.email.value, password: form.password.value, label: form.label.value, from_name: form.from_name.value,
        username: form.username.value, imap_host: form.imap_host.value, imap_port: Number(form.imap_port.value), smtp_host: form.smtp_host.value, smtp_port: Number(form.smtp_port.value),
        save_sent: form.save_sent.checked, signature: $('#ml-sig-ed', form).innerHTML.replace(/^(<br>|\s)+$/, ''),
        access: shared ? form._pk.get().map((x) => (x.role ? { role: x.role } : { user_id: x.user })) : undefined };
      return acct ? api('PUT', `/api/mail/accounts/${acct.id}`, body) : api('POST', '/api/mail/accounts', body);
    },
  });
  if (r) { ml.accounts = null; toast(tr(acct ? 'Mailbox saved' : 'Mailbox connected')); }
  return r;
}
async function MailSettings(main) {
  const d = await mlAccounts(true);
  const shared = d.is_admin ? await GET('/api/mail/shared') : null;
  const mine = d.accounts.filter((x) => x.kind === 'PERSONAL');
  const others = d.accounts.filter((x) => x.kind === 'SHARED');
  const state_ = (x) => (x.last_error ? `<span class="badge b-REJECTED" title="${esc(x.last_error)}">Needs attention</span>` : `<span class="badge b-RECEIVED">Connected</span>`);
  const row = (x, extra = '') => `<tr><td><b data-noi18n>${esc(x.label)}</b><div class="muted small" data-noi18n>${esc(x.email)}</div>${x.last_error ? `<div class="small ml-err" data-noi18n>${esc(x.last_error)}</div>` : ''}</td>
    <td>${state_(x)}</td>${extra}<td class="num"><div class="row" style="justify-content:flex-end"><button class="btn sm" data-edit="${x.id}">Change</button><button class="btn sm danger" data-rm="${x.id}">Disconnect</button></div></td></tr>`;
  const who_ = (x) => `<td class="small">${x.access.length ? x.access.map((y) => (y.role ? `<span class="chip">${esc(ROLE_LABEL[y.role] || y.role)}</span>` : `<span class="chip" data-noi18n>${esc(y.name || '')}</span>`)).join(' ') : '<span class="muted">Only the administrator</span>'}</td>`;
  main.innerHTML = head('Mailbox settings', 'Connect email addresses to read and send mail inside the system.', `<a class="btn" href="#/mail">${icon('chevL')}<span>Back to email</span></a>`)
    + `<div class="card"><div class="card-h"><h3>My mailboxes</h3>${d.can_add_personal ? `<button class="btn primary sm" id="ml-add-p">${icon('plus')}<span>Connect my mailbox</span></button>` : ''}</div>
      ${mine.length ? `<div class="tbl-wrap"><table class="t"><thead><tr><th>Mailbox</th><th>Status</th><th></th></tr></thead><tbody>${mine.map((x) => row(x)).join('')}</tbody></table></div>`
        : `<div class="empty big">${icon('mail')}<b>No mailbox of your own yet</b>${d.can_add_personal ? '<div>Connect your work email address with its password.</div>' : ''}</div>`}</div>
    ${others.length && !d.is_admin ? `<div class="card" style="margin-top:16px"><div class="card-h"><h3>Shared mailboxes you can open</h3></div><div class="tbl-wrap"><table class="t"><tbody>${others.map((x) => `<tr><td><b data-noi18n>${esc(x.label)}</b><div class="muted small" data-noi18n>${esc(x.email)}</div></td><td>${state_(x)}</td></tr>`).join('')}</tbody></table></div></div>` : ''}
    ${shared ? `<div class="card" style="margin-top:16px"><div class="card-h"><h3>Shared mailboxes</h3><button class="btn primary sm" id="ml-add-s">${icon('plus')}<span>Add a shared mailbox</span></button></div>
      ${shared.accounts.length ? `<div class="tbl-wrap"><table class="t"><thead><tr><th>Mailbox</th><th>Status</th><th>Who can open it</th><th></th></tr></thead><tbody>${shared.accounts.map((x) => row(x, who_(x))).join('')}</tbody></table></div>`
        : `<div class="empty big">${icon('users')}<b>No shared mailbox yet</b><div>Add one for a team address such as purchasing@ or accounts@, and choose who can open it.</div></div>`}</div>` : ''}`;
  const all = [...mine, ...(shared ? shared.accounts : [])];
  main.onclick = async (e) => {
    if (e.target.closest('#ml-add-p')) { if (await mailboxDialog(null, 'PERSONAL')) router(); return; }
    if (e.target.closest('#ml-add-s')) { if (await mailboxDialog(null, 'SHARED')) router(); return; }
    const ed = e.target.closest('[data-edit]');
    if (ed) { const x = all.find((y) => String(y.id) === ed.dataset.edit); if (x && await mailboxDialog(x)) router(); return; }
    const rm = e.target.closest('[data-rm]');
    if (rm) {
      const x = all.find((y) => String(y.id) === rm.dataset.rm);
      if (!x || !(await modal({ title: 'Disconnect this mailbox?', body: `<p data-noi18n>${esc(x.email)}</p><p>${tr('The email stays on the mail host. Only the connection to this system is removed.')}</p>`, ok: 'Disconnect', okClass: 'danger' }))) return;
      await busy(rm, async () => { await api('POST', `/api/mail/accounts/${x.id}/remove`); ml.accounts = null; toast(tr('Mailbox disconnected')); router(); });
    }
  };
}
