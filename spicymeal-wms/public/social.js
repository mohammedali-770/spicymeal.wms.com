'use strict';
/* Customer Inbox (administrator and Marketing): chats, comments and reviews from Instagram, Google Maps and WhatsApp in one
   list, answered from here (the website's contact form: by phone or e-mail); and the Connections screen, where the administrator connects the accounts and sets what the AI
   may do. See src/social.js. What customers wrote is shown as it is (data-noi18n). */

const SO_PLATFORM = { INSTAGRAM: 'Instagram', GOOGLE: 'Google Maps', WHATSAPP: 'WhatsApp', WEBSITE: 'Website' };
const SO_ABOUT = { GENERAL: 'General question', COMPLAINT: 'Customer complaint', BRANCH: 'Note about a branch', BUSINESS: 'Business inquiry', SUPPORT: 'Technical support', OTHER: 'Other' };
const soKind = (t) => (t.platform === 'WEBSITE' ? 'Contact form' : SO_KIND[t.kind]);
const SO_KIND = { DM: 'Private chat', COMMENT: 'Comment', REVIEW: 'Customer review' };
const SO_VIEWS = [['open', 'Waiting', 'inbox'], ['person', 'Needs a person', 'user'], ['drafts', 'AI answers', 'star'], ['answered', 'Answered', 'check'], ['closed', 'Closed', 'file'], ['all', 'All conversations', 'list']];
const SO_STATUS = { OPEN: ['Waiting for a reply', 'b-ACCEPTED'], ANSWERED: ['Answered', 'b-RECEIVED'], CLOSED: ['Closed', 'b-DRAFT'] };
const SO_REASON = { COMPLAINT: 'a complaint or a low rating', ORDER: 'a problem with an order', REFUND: 'a refund or money', HEALTH: 'allergy or health', ANGRY: 'the customer is angry', ASKED_PERSON: 'the customer asked for a person',
  UNSURE: 'the AI was not sure of the answer', NUMBER: 'the AI’s answer had a number or a link that is not in our facts, so check it', FILE: 'the customer sent a photo, a voice message or a file', LIMIT: 'the AI already answered many times today in this chat', FAILED: 'the AI could not answer or its answer did not go out' };
const SO_FILE = { image: 'Photo', audio: 'Voice message', video: 'Video', document: 'File', sticker: 'Sticker', share: 'Shared post or file (open it on the platform)', location: 'Location', deleted: 'The customer deleted this message', stars: 'Stars only, without words' };
const soStars = (n) => (n ? `<span class="so-stars" data-noi18n dir="ltr" role="img" aria-label="${n}/5">${'★'.repeat(n)}${'☆'.repeat(5 - n)}</span>` : '');
const soName = (t) => (t.customer_name ? `<span data-noi18n dir="auto">${esc(t.customer_name)}</span>` : '<span>Customer</span>');

async function SocialInbox(main, p, query) {
  const isAdmin = state.me.role === 'ADMIN';
  const st = { view: query.view || 'open', platform: query.platform || '', search: query.search || '', page: Number(query.page) || 1, open: Number(p.id) || null, list: null, data: null };
  st.list = await GET('/api/social?' + qs({ view: st.view, platform: st.platform, search: st.search, page: st.page }));
  st.view = st.list.view;
  const top = head('Customer Inbox', 'What customers write on Instagram, Google Maps, WhatsApp and the website, in one list.', soLinks('#/social') + (isAdmin ? `<a class="btn" href="#/social/connections">${icon('gear')}<span>Connections</span></a>` : ''));
  if (!st.list.connected) {
    main.innerHTML = top + `<div class="card"><div class="empty big">${icon('chat')}<b>No account connected yet</b><div>${isAdmin ? 'Connect Instagram, Google Maps or WhatsApp once. After that, everything customers write appears here.' : 'The administrator connects Instagram, Google Maps and WhatsApp. After that, everything customers write appears here.'}</div>
      ${isAdmin ? `<div class="row" style="justify-content:center;margin-top:12px"><a class="btn primary" href="#/social/connections">${icon('gear')}<span>Connect an account</span></a></div>` : ''}</div></div>`;
    return;
  }
  main.innerHTML = top + `<div class="ml" id="so">
      <nav class="card ml-folders" id="so-views" aria-label="Conversations"></nav>
      <section class="card ml-list">
        <div class="ml-bar">
          <form class="ib-search ml-search" role="search">${icon('search')}<input class="input" name="search" type="search" data-nodirty placeholder="Search" aria-label="Search customers and messages" value="${esc(st.search)}"></form>
          <label><span class="sr-only">Platform</span><select class="input sm" id="so-platform">${opt('', tr('All platforms'), st.platform)}${Object.entries(SO_PLATFORM).map(([k, l]) => opt(k, tr(l), st.platform)).join('')}</select></label>
        </div>
        <div id="so-rows"></div>
      </section>
      <section class="card ml-read" id="so-read"><div class="empty">${icon('chat')}<b>Choose a conversation to read</b></div></section>
    </div>`;
  const pane = $('#so-read', main);
  const keepUrl = () => history.replaceState(null, '', `#/social${st.open ? '/' + st.open : ''}?` + qs({ view: st.view, platform: st.platform, search: st.search, page: st.page > 1 ? st.page : '' }));

  function drawList() {
    const r = st.list, n = { open: r.counts.open, person: r.counts.person, drafts: r.counts.drafts };
    $('#so-views', main).innerHTML = SO_VIEWS.filter(([k]) => r.ai_mode !== 'OFF' || (k !== 'drafts' && k !== 'person') || n[k] || k === st.view)
      .map(([k, l, ic]) => `<a href="#" data-view="${k}" class="ml-f ${k === st.view ? 'on' : ''}">${icon(ic)}<span>${l}</span>${n[k] ? `<span class="badge count">${n[k]}</span>` : ''}</a>`).join('');
    const pages = Math.max(1, Math.ceil(r.total / r.page_size));
    $('#so-rows', main).innerHTML = (r.threads.map((t) => `<a class="ml-row ${t.unread ? 'unread' : ''} ${st.open === t.id ? 'on' : ''}" href="#/social/${t.id}" data-id="${t.id}">${avatar(t.customer_name || '?', 'sm')}
        <span class="ml-main"><span class="ml-top"><b class="ml-who">${soName(t)}</b><time data-noi18n>${mlWhen(t.last_at)}</time></span>
        <span class="ml-subj"><span data-noi18n dir="auto">${esc(/^\[\w+\]$/.test(t.preview || '') ? tr(SO_FILE[t.preview.slice(1, -1)] || 'File') : t.preview || '')}</span></span>
        <span class="so-tags"><span class="badge">${SO_PLATFORM[t.platform]}</span><span class="badge">${soKind(t)}</span>${soStars(t.rating)}${t.ai_state === 'PERSON' && t.status === 'OPEN' ? '<span class="badge b-REJECTED">Needs a person</span>' : t.ai_state === 'DRAFT' ? '<span class="badge b-SUBMITTED">AI answer ready</span>' : ''}${t.branch_name ? `<span class="muted small" data-noi18n>${esc(t.branch_name)}</span>` : ''}</span></span></a>`).join('')
      || `<div class="empty big">${icon('inbox')}<b>${st.search ? 'Nothing matches this search' : st.view === 'open' ? 'Every customer has an answer' : 'Nothing here'}</b></div>`)
      + (pages > 1 ? `<div class="ml-pager"><button type="button" class="btn sm" data-page="${st.page - 1}" ${st.page <= 1 ? 'disabled' : ''} aria-label="Newer">${icon('chevL')}</button>
          <span class="muted small">${tr('Page {n} of {m}').replace('{n}', st.page).replace('{m}', pages)}</span><button type="button" class="btn sm" data-page="${st.page + 1}" ${st.page >= pages ? 'disabled' : ''} aria-label="Older">${icon('chevR')}</button></div>` : '');
  }
  async function load() {
    st.list = await GET('/api/social?' + qs({ view: st.view, platform: st.platform, search: st.search, page: st.page }));
    drawList(); keepUrl();
  }

  function drawThread(keepText = null) {
    const d = st.data, t = d.thread, [sl, sb] = SO_STATUS[t.status], open = t.status === 'OPEN';
    const text = keepText ?? (open && t.ai_draft ? t.ai_draft : '');
    const bubble = (m) => `<div class="ask-msg ${m.direction === 'OUT' ? 'me' : 'ai'}"><div class="so-m">
        <div class="ask-b" ${m.body ? 'data-noi18n dir="auto"' : ''}>${m.body ? esc(m.body).replace(/\n/g, '<br>') : `<i>${SO_FILE[m.file_kind] || 'File'}</i>`}</div>
        <div class="so-meta">${m.has_file ? `<a href="/api/social/messages/${m.id}/file" target="_blank" rel="noopener">View the file</a> · ` : ''}<span data-noi18n>${fmtTime(m.at)}</span>${m.direction === 'OUT' ? ` · ${m.by_ai ? '<span>AI</span>' : m.by_name ? `<span data-noi18n>${esc(m.by_name)}</span>` : '<span>Answered on the platform</span>'}` : ''}${m.private_reply ? ' · <span>Private reply</span>' : ''}${m.status === 'SENDING' ? ' · <span>Sending…</span>' : ''}${m.delivery === 'read' ? ' · <span>Read</span>' : ''}</div>
        ${m.status === 'FAILED' ? `<div class="so-meta ml-err"><b>Not sent</b> · <span data-noi18n>${esc(tr(m.error || ''))}</span></div>` : ''}</div></div>`;
    const why = open && t.ai_state === 'PERSON' ? `<div class="note warn"><b>Needs a person</b>: <span>${SO_REASON[t.ai_reason] || SO_REASON.UNSURE}</span></div>` : open && t.ai_state === 'DRAFT' ? '<div class="note ok">The AI wrote the answer below. Check it, change it if needed, then press Send.</div>'
      : open && ['PENDING', 'WORKING'].includes(t.ai_state) ? '<div class="note">The AI is reading this conversation. Its answer comes within a minute or two.</div>'
      : open && t.ai_state === 'ASKED' ? '<div class="note">The AI asked the customer for the details of the complaint. Their answer comes to a person. You can also answer now.</div>' : '';
    const told = open && t.intake ? `<div class="note"><b>What the customer told the AI about the complaint</b><div>${[['When', t.intake.when], ['What went wrong', t.intake.what]].filter(([, v]) => v).map(([l, v]) => `<div><span class="muted">${l}:</span> <span data-noi18n dir="auto">${esc(v)}</span></div>`).join('')}</div></div>` : '';
    const site = t.platform === 'WEBSITE', late = !site && t.kind === 'DM' && !d.answer.ok;
    pane.innerHTML = `<div class="ml-head"><button type="button" class="btn sm ml-back" data-act="back">${icon('chevL')}<span>Back</span></button>
        <div class="ml-from">${avatar(t.customer_name || '?')}<div><h2>${soName(t)}</h2><div class="so-tags"><span class="badge">${SO_PLATFORM[t.platform]}</span><span class="badge">${soKind(t)}</span>${t.about ? `<span class="badge">${SO_ABOUT[t.about] || SO_ABOUT.OTHER}</span>` : ''}${soStars(t.rating)}<span class="badge ${sb}">${sl}</span>${t.hidden ? '<span class="badge b-DRAFT">Hidden</span>' : ''}${t.place ? `<span class="muted small" data-noi18n>${esc(t.place)}</span>` : ''}${t.phone && t.customer_name !== t.phone ? `<span class="muted small" data-noi18n dir="ltr">${esc(t.phone)}</span>` : ''}</div>
          ${t.post_url || t.post_text ? `<div class="muted small so-post">${t.post_url ? `<a href="${esc(t.post_url)}" target="_blank" rel="noopener">Open the post</a> ` : ''}<span data-noi18n dir="auto">${esc((t.post_text || '').slice(0, 140))}</span></div>` : ''}</div></div>
        <div class="row ml-acts">
          <label class="f so-f">Subject<select class="input sm" data-set="topic">${opt('', tr('Not chosen'), t.topic || '')}${d.topics.map((k) => opt(k, tr(IG_TOPIC[k]), t.topic)).join('')}</select></label>
          <label class="f so-f">Branch<select class="input sm" data-noi18n data-set="branch_id">${opt('', tr('Not chosen'), t.branch_id || '')}${d.branches.map((b) => opt(b.id, b.branch_name, t.branch_id)).join('')}</select></label>
          <span class="grow"></span>
          ${t.platform === 'INSTAGRAM' && t.kind === 'COMMENT' ? `<button type="button" class="btn sm" data-act="hide">${t.hidden ? 'Show the comment again' : 'Hide the comment'}</button>` : ''}
          ${t.status === 'CLOSED' || (site && t.status === 'ANSWERED') ? '<button type="button" class="btn sm" data-act="reopen">Open again</button>' : `<button type="button" class="btn sm" data-act="close">${icon('check')}<span>Close</span></button>`}
        </div></div>
      <div class="ask-log so-log" tabindex="0" role="log" aria-label="Messages">${d.messages.map(bubble).join('')}</div>
      ${why}${told}
      ${t.ai_hold && d.ai_mode === 'AUTO' ? '<div class="note row"><span class="grow">A person is answering this chat. The AI stays out of it until the chat is closed or handed back.</span><button type="button" class="btn sm" data-act="unhold">Let the AI answer again</button></div>' : ''}
      ${site ? `<div class="so-form"><div class="muted small">This came from the website’s contact form. Answer the customer by phone or e-mail, then press Answered.</div>
          <div class="row"><a class="btn ${open ? 'primary' : ''}" href="tel:${esc(t.phone)}">${icon('phone')}<span>Call</span> <span data-noi18n dir="ltr">${esc(t.phone)}</span></a>
            ${t.email ? `<a class="btn" href="mailto:${encodeURIComponent(t.email).replace('%40', '@')}">${icon('mail')}<span data-noi18n dir="ltr">${esc(t.email)}</span></a>` : ''}
            ${open ? `<button type="button" class="btn" data-act="answered">${icon('check')}<span>Answered</span></button>` : ''}</div></div>`
        : late ? '<div class="note">More than 24 hours have passed since the customer’s last message, so the platform no longer allows a reply here. When the customer writes again, you can answer.</div>'
        : `<form class="so-form" id="so-reply"><label class="f">Your reply<textarea class="input" data-noi18n name="text" rows="4" dir="auto" maxlength="4000">${esc(text)}</textarea></label>
          <div class="muted small">${t.kind === 'DM' ? `<span>You can answer until</span> <span data-noi18n>${fmtTime(d.answer.until)}</span>` : t.kind === 'REVIEW' ? 'Everyone can read this reply on Google Maps. A new reply takes the place of the old one.' : 'Everyone can read this reply under the comment. Move complaints to a private reply.'}</div>
          <div class="row"><button class="btn primary">${icon('send')}<span>${t.kind === 'DM' ? 'Send' : 'Reply in public'}</span></button>
            ${t.kind === 'COMMENT' && d.answer.private_ok ? '<button type="button" class="btn" data-act="private">Reply privately</button>' : ''}
            <span class="grow"></span><button type="button" class="btn" data-act="suggest" hidden>${icon('star')}<span>Suggest an answer (AI)</span></button></div></form>`}`;
    const log = $('.so-log', pane); log.scrollTop = log.scrollHeight;
    const f = $('#so-reply', pane);
    if (f) {
      f.onsubmit = (e) => { e.preventDefault(); send(f, $('button.primary', f), false); };
      if (st.ai_ready == null) st.ai_ready = GET('/api/social/connections').then((c) => c.ai_ready).catch(() => false);
      st.ai_ready.then((ok) => { const b = $('[data-act="suggest"]', f); if (b) b.hidden = !ok; });
    }
  }
  const setThread = (d) => { st.data = d; drawThread(); return load(); };
  const send = (f, btn, isPrivate) => busy(btn, async () => {
    const text = f.elements.text.value.trim();
    if (!text) { f.elements.text.focus(); throw new Error(tr('Write the reply first')); }
    let d;
    try { d = await api('POST', `/api/social/threads/${st.open}/reply`, { text, private: isPrivate }); } catch (e) {
      try { st.data = await GET(`/api/social/threads/${st.open}`); drawThread(text); } catch { /* the message below says what happened */ }
      throw e;
    }
    toast('Sent');
    await setThread(d);
  });
  async function openThread(id) {
    st.open = id; $('#so', main).classList.add('reading');
    $$('.ml-row', main).forEach((r) => { const on = Number(r.dataset.id) === id; r.classList.toggle('on', on); if (on) r.classList.remove('unread'); });
    pane.innerHTML = '<div class="ml-wait"><span class="spin"></span></div>';
    keepUrl();
    let d;
    try { d = await GET(`/api/social/threads/${id}`); } catch (e) { if (st.open === id) pane.innerHTML = `<button type="button" class="btn sm ml-back" data-act="back">${icon('chevL')}<span>Back</span></button><div class="note bad">${esc(e.message)}</div>`; return; }
    if (st.open !== id) return;
    st.data = d; drawThread();
    if (matchMedia('(max-width: 1250px)').matches) pane.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }
  const typed = () => { const x = $('#so-reply', pane)?.elements.text; return !!x && x.value !== x.defaultValue; };
  const leaveOk = async () => !typed() || modal({ title: 'Leave this reply?', body: 'What you typed here and have not sent will be lost.', ok: 'Leave' });

  drawList();
  $('#so-views', main).onclick = async (e) => { const a = e.target.closest('[data-view]'); if (!a) return; e.preventDefault(); st.view = a.dataset.view; st.page = 1; await busy(null, load); };
  $('.ml-search', main).onsubmit = (e) => { e.preventDefault(); st.search = e.target.elements.search.value.trim(); st.page = 1; if (st.search) st.view = 'all'; busy(null, load); };
  $('#so-platform', main).onchange = (e) => { st.platform = e.target.value; st.page = 1; busy(null, load); };
  $('#so-rows', main).onclick = async (e) => {
    const pg = e.target.closest('[data-page]'); if (pg) { st.page = Number(pg.dataset.page); return busy(pg, load); }
    const a = e.target.closest('[data-id]'); if (!a || e.ctrlKey || e.metaKey) return;
    e.preventDefault();
    if (await leaveOk()) openThread(Number(a.dataset.id));
  };
  pane.addEventListener('change', (e) => {
    const k = e.target.dataset.set; if (!k) return;
    const text = $('#so-reply', pane)?.elements.text.value;
    busy(e.target, async () => { st.data = await api('PUT', `/api/social/threads/${st.open}`, { [k]: e.target.value }); drawThread(text); toast('Saved'); await load(); });
  });
  pane.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-act]'); if (!b) return;
    const act = b.dataset.act, put = (body) => busy(b, async () => setThread(await api('PUT', `/api/social/threads/${st.open}`, body)));
    if (act === 'back') { if (await leaveOk()) { st.open = null; $('#so', main).classList.remove('reading'); keepUrl(); } }
    if (act === 'close' && await leaveOk()) await put({ status: 'CLOSED' });
    if (act === 'answered') await put({ status: 'ANSWERED' });
    if (act === 'reopen') await put({ status: 'OPEN' });
    if (act === 'unhold') await put({ ai_hold: false });
    if (act === 'private') send($('#so-reply', pane), b, true);
    if (act === 'hide') {
      const on = !st.data.thread.hidden;
      if (on && !(await modal({ title: 'Hide this comment?', body: 'Other people will no longer see it under the post. You can show it again later.', ok: 'Hide' }))) return;
      busy(b, async () => setThread(await api('POST', `/api/social/threads/${st.open}/hide`, { hidden: on })));
    }
    if (act === 'suggest') {
      if (typed() && !(await modal({ title: 'Replace what you typed?', body: 'The AI writes a new answer in its place. Nothing is sent.', ok: 'Replace' }))) return;
      busy(b, async () => { const r = await api('POST', `/api/social/threads/${st.open}/draft`, {}); const x = $('#so-reply', pane)?.elements.text; if (x) { x.value = r.draft; x.focus(); } });
    }
  });
  if (st.open) await openThread(st.open);
  // new messages appear by themselves; a reply being written is never touched
  const again = async () => {
    if (!main.isConnected || !$('#so', main)) return;
    if (!document.hidden) {
      try {
        await load();
        const id = st.open;
        if (id && !typed() && document.activeElement?.closest?.('#so-read') == null) {
          const d = await GET(`/api/social/threads/${id}`);
          const key = (x) => JSON.stringify([x.thread, x.messages.map((m) => [m.id, m.status, m.delivery, m.body])]);
          if (st.open === id && !typed() && key(d) !== key(st.data)) { st.data = d; drawThread(); }
        }
      } catch { /* tried again at the next turn */ }
    }
    setTimeout(again, 30e3);
  };
  setTimeout(again, 30e3);
}

// ───────────────────────── Connections ─────────────────────────
const SO_RESULT = { ok: 'Connected. The first messages appear in a few minutes.', state: 'This sign-in was already used or is not from this system. Press Connect again.', expired: 'The sign-in took too long. Press Connect again.', refused: 'The sign-in was cancelled.',
  token: 'The platform did not give access. Check the keys on the server and try again.', account: 'No business account was found for this sign-in.', not_approved: 'Google has not approved access to reviews for this company yet. Ask Google for access first (step 3).', error: 'Something went wrong. Try again.' };
async function SocialConnections(main, _p, query) {
  const c = await GET('/api/social/connections'), k = c.keys, s = c.settings;
  const back = `<a class="btn" href="#/social">${icon('inbox')}<span>Customer Inbox</span></a>`;
  if (!c.is_admin) { location.replace('#/social/knowledge'); return; }
  const facts = `<div class="card"><div class="card-h"><h3>What the AI knows</h3></div><div class="card-b row"><span class="grow muted">The questions and answers the AI may use are kept by Marketing on their own page.</span><a class="btn" href="#/social/knowledge">${icon('file')}<span>AI knowledge</span></a><a class="btn" href="#/social/results">${icon('report')}<span>AI results</span></a></div></div>`;
  const key = (name, what) => `<li class="${k[name] ? 'ok' : 'miss'}"><span class="ck">${icon(k[name] ? 'check' : 'x')}</span><span><code data-noi18n>${name}</code> — <span>${what}</span></span></li>`;
  const addr = (label, v) => `<label class="f">${label}<input class="input" readonly data-nodirty data-noi18n dir="ltr" value="${esc(v)}"></label>`;
  const accs = (p) => c.accounts.filter((a) => a.platform === p);
  const accRow = (a) => `<div class="row"><span class="badge b-DONE">Connected</span><b data-noi18n>${esc(a.name || '')}</b><span class="muted small">${a.last_ok_at ? `<span>Last read</span> <span data-noi18n>${fmtTime(a.last_ok_at)}</span>` : 'Not read yet'}</span><span class="grow"></span><button type="button" class="btn sm danger" data-off="${a.id}">Disconnect</button></div>
      ${a.last_error ? `<div class="note bad"><span data-noi18n>${esc(tr(a.last_error))}</span></div>` : ''}`;
  const connect = (p, ready) => `<div class="row"><button type="button" class="btn ${accs(p).length ? '' : 'primary'}" data-connect="${p}" ${ready ? '' : 'disabled'}>${accs(p).length ? 'Connect again' : 'Connect'}</button>${ready ? '' : '<span class="muted small">Add the keys to the server first.</span>'}</div>`;
  const waReady = k.WHATSAPP_TOKEN && k.WHATSAPP_PHONE_NUMBER_ID && k.WHATSAPP_APP_SECRET && k.WHATSAPP_VERIFY_TOKEN;
  main.innerHTML = head('Connections', 'Connect the company’s Instagram, Google Maps and WhatsApp to the Customer Inbox, and choose what the AI may do.', back) + `<div class="stack">
    ${SO_RESULT[query.result] ? `<div class="note ${query.result === 'ok' ? 'ok' : 'bad'}">${SO_RESULT[query.result]}</div>` : ''}
    <div class="grid2">
      <div class="card"><div class="card-h"><h3>1. Instagram</h3></div><div class="card-b stack">${accs('INSTAGRAM').map(accRow).join('')}
        <ul class="checklist">${key('INSTAGRAM_APP_ID', 'the app’s number in Meta')}${key('INSTAGRAM_APP_SECRET', 'the app’s secret in Meta')}${key('INSTAGRAM_LOGIN_CONFIG_ID', 'the number of the login configuration in Meta')}${key('INSTAGRAM_VERIFY_TOKEN', 'a password you choose for the message address')}</ul>
        ${addr('Sign-in address to add in Meta', c.addresses.instagram_callback)}${addr('Message address (webhook) to add in Meta', c.addresses.instagram_webhook)}${connect('INSTAGRAM', k.INSTAGRAM_APP_ID && k.INSTAGRAM_APP_SECRET && k.INSTAGRAM_LOGIN_CONFIG_ID)}</div></div>
      <div class="card"><div class="card-h"><h3>2. WhatsApp</h3>${s.wa_on && waReady ? '<span class="badge b-DONE">Connected</span>' : ''}</div><div class="card-b stack">
        <ul class="checklist">${key('WHATSAPP_TOKEN', 'access token from Meta')}${key('WHATSAPP_PHONE_NUMBER_ID', 'the number messages are sent from')}${key('WHATSAPP_APP_SECRET', 'lets the system trust replies')}${key('WHATSAPP_VERIFY_TOKEN', 'a password you choose for the reply address')}</ul>
        ${addr('Message address (webhook) to add in Meta', c.addresses.whatsapp_webhook)}
        <label class="switch"><input type="checkbox" id="so-wa" data-nodirty ${s.wa_on ? 'checked' : ''}><span></span><b>Bring customers’ WhatsApp chats into the Customer Inbox</b></label>
        <div class="muted small">Only one system can answer on a WhatsApp number. Switch off any other system on this number first. Staff and suppliers keep writing as they do today; their messages do not come here.</div></div></div>
      <div class="card"><div class="card-h"><h3>3. Google Maps reviews</h3></div><div class="card-b stack">${accs('GOOGLE').map(accRow).join('')}
        <div class="muted">Google must first approve the company’s request for access to its reviews. It can take some days.</div>
        <ul class="checklist">${key('GOOGLE_BUSINESS_CLIENT_ID', 'the sign-in client from Google Cloud')}${key('GOOGLE_BUSINESS_CLIENT_SECRET', 'the secret of that client')}</ul>
        ${addr('Sign-in address to add in Google Cloud', c.addresses.google_callback)}${connect('GOOGLE', k.GOOGLE_BUSINESS_CLIENT_ID && k.GOOGLE_BUSINESS_CLIENT_SECRET)}</div></div>
      <form class="card" id="so-ai"><div class="card-h"><h3>4. AI answers</h3></div><div class="card-b stack">
        ${c.ai_ready ? '' : '<div class="note warn"><span>AI is switched off, so nothing is written yet.</span> <a href="#/ai">Open AI Settings</a></div>'}
        ${[['OFF', 'Switched off', 'People answer everything.'], ['DRAFT', 'Trial: the AI writes, a person sends', 'The answer waits in the Customer Inbox until Marketing checks it and presses Send.'], ['AUTO', 'Automatic', 'The AI answers simple questions and thanks by itself. Complaints, low ratings, refunds, order problems, photos and anything it is not sure of go to a person.']]
          .map(([v, l, d]) => `<label class="so-mode"><input type="radio" name="mode" value="${v}" ${s.ai_mode === v ? 'checked' : ''}><span><b>${l}</b><span class="muted small">${d}</span></span></label>`).join('')}
        <label class="switch"><input type="checkbox" name="lookups" data-nodirty ${s.ai_lookups ? 'checked' : ''}><span></span><b>On WhatsApp, let the AI look up the customer’s own order and loyalty points</b></label>
        <div class="muted small">It reads the Spicy Meal app by the number the customer writes from, and only reads. The AI is given the order’s number, state and branch and the points, never a name, a phone number or an address.${c.app_ready ? '' : ' <b>The Spicy Meal app is not connected to the server yet, so nothing is looked up.</b>'}</div>
        <label class="switch"><input type="checkbox" name="intake" data-nodirty ${s.ai_intake ? 'checked' : ''}><span></span><b>In a private chat, let the AI ask a complaining customer for the details</b></label>
        <div class="muted small">It apologises and asks which branch, when and what went wrong, twice at most, then a person takes the complaint and decides. It never offers compensation, and it never asks under a public comment or a review.</div>
        <label class="switch"><input type="checkbox" name="reviews" data-nodirty ${s.ai_reviews ? 'checked' : ''}><span></span><b>Write a draft answer to every Google review</b></label>
        <div class="muted small">Marketing checks it in the Customer Inbox and presses Reply in public. A review is never answered automatically, whatever is chosen above.</div>
        <div class="f"><span>A colleague answers customers every day from</span><div class="row nowrap"><input class="input t-only" type="time" name="duty_from" data-nodirty aria-label="${esc(tr('From'))}" value="${esc(s.duty_from || '')}"><span>to</span><input class="input t-only" type="time" name="duty_to" data-nodirty aria-label="${esc(tr('To'))}" value="${esc(s.duty_to || '')}"></div></div>
        <div class="muted small">Outside these hours, a customer the AI passes to a person is told the hours instead of “as soon as possible”. Leave both empty to always say “as soon as possible”.</div>
        <div class="muted small">What customers write is sent to Claude (Anthropic) to prepare the answer, without their name or number. The privacy page says so.</div>
        <div class="row"><button class="btn primary">Save</button></div></div></form></div>
    ${facts}
    ${c.places.length ? `<div class="card"><div class="card-h"><h3>Places on Google Maps</h3><span class="badge">${c.places.length}</span></div><div class="tbl-wrap"><table class="t"><thead><tr><th>Place</th><th>Our branch</th><th class="num">Rating</th><th class="num">Reviews</th><th>Read its reviews</th></tr></thead><tbody>
      ${c.places.map((p) => `<tr data-place="${p.id}"><td><b data-noi18n dir="auto">${esc(p.title || '')}</b><div class="muted small" data-noi18n dir="auto">${esc(p.address || '')}</div>${p.last_error ? `<div class="small ml-err" data-noi18n>${esc(p.last_error)}</div>` : ''}</td>
        <td><select class="input sm" name="branch" data-nodirty data-noi18n aria-label="${esc(tr('Our branch'))}">${opt('', tr('Not chosen'), p.branch_id || '')}${c.branches.map((b) => opt(b.id, b.branch_name, p.branch_id)).join('')}</select></td>
        <td class="num" data-noi18n>${esc(p.rating || '—')}</td><td class="num" data-noi18n>${p.review_count ?? '—'}</td><td><input type="checkbox" name="active" data-nodirty aria-label="Read its reviews" ${p.active ? 'checked' : ''}></td></tr>`).join('')}</tbody></table></div></div>` : ''}
    <div class="muted small">For safety the keys are never typed into this screen or kept in the database. They are added to the server's settings (Vercel → Settings → Environment Variables), then the system is published again.</div></div>`;
  const save = (b) => api('PUT', '/api/social/settings', b);
  $('#so-wa', main).onchange = async (e) => {
    const on = e.target.checked;
    if (on && !(await modal({ title: 'Bring WhatsApp chats here?', body: 'Make sure no other system still answers customers on this number, or they may get two answers.', ok: 'Switch on' }))) { e.target.checked = false; return; }
    busy(e.target, async () => { try { await save({ wa_on: on }); toast('Saved'); } catch (x) { e.target.checked = !on; throw x; } });
  };
  const fa = $('#so-ai', main);
  fa.onsubmit = async (e) => {
    e.preventDefault();
    const mode = fa.elements.mode.value;
    if (mode === 'AUTO' && s.ai_mode !== 'AUTO' && !(await modal({ title: 'Let the AI answer customers by itself?', body: 'Its answers go out at once, without a person reading them first. You can switch back to the trial at any time.', ok: 'Switch to automatic' }))) return;
    busy($('button.primary', fa), async () => { await save({ ai_mode: mode, ai_lookups: fa.elements.lookups.checked, ai_intake: fa.elements.intake.checked, ai_reviews: fa.elements.reviews.checked, duty_from: fa.elements.duty_from.value, duty_to: fa.elements.duty_to.value }); toast('Saved'); router(); });
  };
  main.addEventListener('click', async (e) => {
    const on = e.target.closest('[data-connect]'), off = e.target.closest('[data-off]');
    if (on) busy(on, async () => { const r = await api('POST', `/api/social/connect/${on.dataset.connect}`, {}); location.href = r.url; });
    if (off && await modal({ title: 'Disconnect this account?', body: 'New messages stop coming in and nobody can answer from here. The conversations already here are kept.', ok: 'Disconnect', okClass: 'danger' })) busy(off, async () => { await api('POST', `/api/social/accounts/${off.dataset.off}/disconnect`, {}); toast('Disconnected'); router(); });
  });
  main.addEventListener('change', (e) => {
    const row = e.target.closest('[data-place]'); if (!row) return;
    busy(e.target, async () => { await api('PUT', `/api/social/places/${row.dataset.place}`, { branch_id: $('[name=branch]', row).value, active: $('[name=active]', row).checked }); toast('Saved'); });
  });
}

// ───────────────────────── AI knowledge ─────────────────────────
const SO_SUBJECT = { ORDERING: 'How to order', DELIVERY: 'Delivery to customers', PAYMENT: 'Ways to pay', LOYALTY: 'Loyalty points', BRANCHES: 'Our branches', CATERING: 'Catering and large orders', JOBS: 'Job applications', SUPPLIERS: 'Suppliers and business offers', OTHER: 'Other subjects' };
const soLinks = (now) => [['#/social', 'Customer Inbox', 'inbox'], ['#/social/knowledge', 'AI knowledge', 'file'], ['#/social/results', 'AI results', 'report']].filter(([h]) => h !== now).map(([h, l, ic]) => `<a class="btn" href="${h}">${icon(ic)}<span>${l}</span></a>`).join('');
async function SocialKnowledge(main) {
  let d = await GET('/api/social/knowledge'), pg = await GET('/api/social/pages'), edit = null, page = null;
  const draw = () => {
    const e = edit ? d.entries.find((x) => x.id === edit) : null;
    main.innerHTML = head('AI knowledge', 'The questions and answers the AI may use when it answers customers.', soLinks('#/social/knowledge')) + `<div class="stack">
      <div class="note">The AI already knows the branches and their hours, the menu with prices, and the offers running now. Everything else it may say is written here. It never answers from anything that is not written.</div>
      ${soPages(pg, page)}
      <form class="card" id="so-know"><div class="card-h"><h3>${e ? 'Change this answer' : 'Add a question and its answer'}</h3></div><div class="card-b stack">
        <div class="grid2">
          <label class="f">Subject<select class="input" name="subject" required>${opt('', tr('Not chosen'), e?.subject || '')}${d.subjects.map((k) => opt(k, tr(SO_SUBJECT[k]), e?.subject)).join('')}</select></label>
          <label class="f">What customers ask<input class="input" name="question" required maxlength="300" dir="auto" data-noi18n value="${esc(e?.question || '')}"></label>
        </div>
        <label class="f">Our answer<textarea class="input" name="answer" rows="4" required maxlength="1500" dir="auto" data-noi18n>${esc(e?.answer || '')}</textarea></label>
        <div class="muted small">Write the facts in Arabic or English. The AI words the reply itself, in the customer's language.</div>
        <div class="row"><button class="btn primary">Save</button>${e ? '<button type="button" class="btn" data-act="cancel">Cancel</button>' : ''}</div></div></form>
      <div class="card"><div class="card-h"><h3>What the AI may say</h3><span class="badge">${d.entries.length}</span></div>
        ${d.entries.length ? `<div class="tbl-wrap"><table class="t"><thead><tr><th>Subject</th><th>Question and answer</th><th>Last checked</th><th>The AI uses it</th><th></th></tr></thead><tbody>
          ${d.entries.map((k) => `<tr data-id="${k.id}"><td>${SO_SUBJECT[k.subject] || SO_SUBJECT.OTHER}</td>
            <td><div data-noi18n dir="auto"><b>${esc(k.question)}</b></div><div data-noi18n dir="auto">${esc(k.answer).replace(/\n/g, '<br>')}</div></td>
            <td><span data-noi18n>${fmtDate(k.checked_at.slice(0, 10))}</span>${k.updated_by ? `<div class="muted small" data-noi18n>${esc(k.updated_by)}</div>` : ''}</td>
            <td><input type="checkbox" data-act="active" data-nodirty aria-label="The AI uses it" ${k.active ? 'checked' : ''}></td>
            <td><div class="row"><button type="button" class="btn sm" data-act="edit">Change</button><button type="button" class="btn sm" data-act="check">Still correct</button><button type="button" class="btn sm danger" data-act="remove">Remove</button></div></td></tr>`).join('')}</tbody></table></div>`
    : `<div class="empty big">${icon('file')}<b>Nothing written yet</b><div>Add the questions customers ask most, such as delivery areas, ways to pay and how to apply for a job.</div></div>`}</div>
      <form class="card" id="so-facts"><div class="card-h"><h3>Other notes</h3></div><div class="card-b stack">
        <div class="muted">Short facts that do not fit a question, such as parking or family sections.</div>
        <label class="f">Other facts<textarea class="input" name="facts" rows="5" maxlength="6000" dir="auto" data-noi18n>${esc(d.notes)}</textarea></label>
        <div class="row"><button class="btn primary">Save</button></div></div></form></div>`;
    const f = $('#so-know', main);
    f.onsubmit = (ev) => {
      ev.preventDefault();
      const b = { subject: f.elements.subject.value, question: f.elements.question.value, answer: f.elements.answer.value, active: e ? !!e.active : true };
      busy($('button.primary', f), async () => { d = e ? await api('PUT', `/api/social/knowledge/${e.id}`, b) : await api('POST', '/api/social/knowledge', b); edit = null; toast('Saved'); draw(); });
    };
    const n = $('#so-facts', main);
    n.onsubmit = (ev) => { ev.preventDefault(); busy($('button.primary', n), async () => { await api('PUT', '/api/social/settings', { ai_facts: n.elements.facts.value }); d.notes = n.elements.facts.value.trim(); toast('Saved'); }); };
    const pf = $('#so-page', main);
    if (pf) pf.onsubmit = (ev) => {
      ev.preventDefault();
      const el = pf.elements, b = { title_ar: el.title_ar.value, title_en: el.title_en.value, body_ar: el.body_ar.value, body_en: el.body_en.value, published: el.published.checked, auto_list: !!el.auto_list?.checked };
      busy($('button.primary', pf), async () => { pg = await api('PUT', `/api/social/pages/${page}`, b); page = null; toast('Saved'); draw(); });
    };
    const pa = $('#so-page-add', main);
    pa.onsubmit = (ev) => { ev.preventDefault(); busy($('button', pa), async () => { pg = await api('POST', '/api/social/pages', { title_ar: pa.elements.title_ar.value, title_en: pa.elements.title_en.value }); page = pg.added; toast('Saved'); draw(); $('#so-page', main).scrollIntoView({ block: 'start', behavior: 'smooth' }); }); };
    if (e) f.elements.answer.focus();
  };
  draw();
  main.onclick = async (ev) => {
    const b = ev.target.closest('[data-act]'); if (!b) return;
    const act = b.dataset.act, id = Number(b.closest('[data-id]')?.dataset.id), k = d.entries.find((x) => x.id === id);
    if (act === 'page-edit') { page = b.dataset.slug; draw(); $('#so-page', main).scrollIntoView({ block: 'start', behavior: 'smooth' }); return; }
    if (act === 'page-cancel') { page = null; draw(); return; }
    if (act === 'page-fill') { busy(b, async () => { pg = await api('POST', '/api/social/pages/fill', {}); page = null; toast('Saved'); draw(); }); return; }
    if (act === 'page-remove') { if (await modal({ title: 'Remove this page?', body: 'Its link stops working for customers and the AI no longer uses it. The text stays in the activity log.', ok: 'Remove', okClass: 'danger' })) busy(b, async () => { pg = await api('DELETE', `/api/social/pages/${b.dataset.slug}`); if (page === b.dataset.slug) page = null; toast('Removed'); draw(); }); return; }
    if (act === 'page-copy') { try { await navigator.clipboard.writeText(b.dataset.url); toast('Link copied'); } catch { toast('Copy did not work. Select the link and copy it by hand.', true); } return; }
    if (act === 'cancel') { edit = null; draw(); }
    if (act === 'edit') { edit = id; draw(); $('#so-know', main).scrollIntoView({ block: 'start', behavior: 'smooth' }); }
    if (act === 'check') busy(b, async () => { d = await api('POST', `/api/social/knowledge/${id}/check`, {}); toast('Saved'); draw(); });
    if (act === 'active') busy(b, async () => { try { d = await api('PUT', `/api/social/knowledge/${id}`, { subject: k.subject, question: k.question, answer: k.answer, active: b.checked }); toast('Saved'); } finally { draw(); } });
    if (act === 'remove' && await modal({ title: 'Remove this answer?', body: 'The AI will no longer use it. The text stays in the activity log.', ok: 'Remove', okClass: 'danger' })) busy(b, async () => { d = await api('DELETE', `/api/social/knowledge/${id}`); if (edit === id) edit = null; toast('Removed'); draw(); });
  };
}

// The public information pages: one per subject, read by customers at /info/<subject> and by the AI.
const SO_PAGE_HELP = { offers: 'The offers running now and until when.', branches: 'Every branch with its area, its hours and its place on the map.', hours: 'When each branch opens and closes.', order: 'The ordering link, the phone number and the delivery rules.', menu: 'The meals and their prices.', sources: 'Where the chicken and the meat come from.' };
const pageTitle = (p) => (LANG === 'ar' ? p.title_ar : p.title_en);
function soPages(pg, now) {
  const origin = pg.base || location.origin, e = now ? pg.pages.find((p) => p.slug === now) : null;
  const form = e ? `<form class="card" id="so-page"><div class="card-h"><h3>Change this page</h3><span class="badge"${e.own ? ' data-noi18n' : ''}>${esc(e.name)}</span></div><div class="card-b stack">
      ${e.own ? '' : `<div class="muted">${SO_PAGE_HELP[e.slug]}</div>`}
      <div class="grid2">
        <label class="f">Title in Arabic<input class="input" name="title_ar" maxlength="80" dir="rtl" data-noi18n value="${esc(e.title_ar)}"></label>
        <label class="f">Title in English<input class="input" name="title_en" maxlength="80" dir="ltr" data-noi18n value="${esc(e.title_en)}"></label>
      </div>
      <label class="f">Text in Arabic<textarea class="input" name="body_ar" rows="8" maxlength="6000" dir="rtl" data-noi18n>${esc(e.body_ar)}</textarea></label>
      <label class="f">Text in English<textarea class="input" name="body_en" rows="8" maxlength="6000" dir="ltr" data-noi18n>${esc(e.body_en)}</textarea></label>
      <div class="muted small">Leave an empty line between paragraphs. Start a line with a dash for a list, or with # for a small heading. A link that starts with https:// can be tapped.</div>
      ${e.can_auto ? `<div><label class="switch"><input type="checkbox" name="auto_list" ${e.auto_list ? 'checked' : ''}><span></span><b>Also show the list kept in the ERP under the text</b></label></div>` : ''}
      <div><label class="switch"><input type="checkbox" name="published" ${e.published ? 'checked' : ''}><span></span><b>Show this page to customers</b></label></div>
      <div class="row"><button class="btn primary">Save</button><button type="button" class="btn" data-act="page-cancel">Cancel</button></div></div></form>` : '';
  return `<div class="card"><div class="card-h"><h3>Public information pages</h3></div>
      <div class="card-b muted">Customers open these pages from a link, without signing in, and the AI answers from the same text. Write each subject once and keep it up to date.</div>
      <div class="card-b"><div class="note">${pg.branches_read_at ? `<span>The branches and their hours come from the ordering app. Change them there. Last read:</span> <span data-noi18n>${fmtTime(pg.branches_read_at)}</span>` : 'The ordering app is not connected yet, so the branches and their hours come from what Marketing wrote in the branches post.'}</div></div>
      ${pg.to_fill ? `<div class="card-b row"><span class="grow muted">Some pages are not written yet. Fill them with the agreed text and show them to customers, then change any of them.</span><button type="button" class="btn primary" data-act="page-fill">Fill the empty pages and show them</button></div>` : ''}
      <div class="tbl-wrap"><table class="t"><thead><tr><th>Page</th><th>Page link</th><th>Customers see it</th><th>Last changed</th><th></th></tr></thead><tbody>
        ${pg.pages.map((p) => `<tr><td><b${p.own ? ' data-noi18n' : ''}>${esc(p.own ? pageTitle(p) : p.name)}</b>${p.own ? '' : `<div class="muted small">${SO_PAGE_HELP[p.slug]}</div>`}</td>
          <td><a href="${esc(origin + p.path)}" target="_blank" rel="noopener" data-noi18n dir="ltr">${esc(origin + p.path)}</a></td>
          <td>${p.published ? '<span class="badge b-RECEIVED">Shown</span>' : '<span class="badge b-DRAFT">Hidden</span>'}</td>
          <td>${p.updated_at ? `<span data-noi18n>${fmtDate(p.updated_at.slice(0, 10))}</span>${p.updated_by ? `<div class="muted small" data-noi18n>${esc(p.updated_by)}</div>` : ''}` : '<span class="muted">Not written yet</span>'}</td>
          <td><div class="row"><button type="button" class="btn sm" data-act="page-edit" data-slug="${p.slug}">Change</button><button type="button" class="btn sm" data-act="page-copy" data-url="${esc(origin + p.path)}">Copy the link</button>${p.own ? `<button type="button" class="btn sm danger" data-act="page-remove" data-slug="${p.slug}">Remove</button>` : ''}</div></td></tr>`).join('')}</tbody></table></div>
      <form class="card-b stack" id="so-page-add"><b>Add a page for another highlight</b>
        <div class="grid2">
          <label class="f">Title in Arabic<input class="input" name="title_ar" required maxlength="80" dir="rtl" data-noi18n></label>
          <label class="f">Title in English<input class="input" name="title_en" required maxlength="80" dir="ltr" data-noi18n></label>
        </div>
        <div class="muted small">The page link is made from the English title. The page stays hidden until you write its text and show it.</div>
        <div class="row"><button class="btn">Add the page</button></div></form></div>${form}`;
}

// ───────────────────────── AI results ─────────────────────────
async function SocialResults(main, _p, query) {
  let d = await GET('/api/social/results?' + qs({ days: query.days || '' }));
  const pct = (n, of) => (of ? `<span data-noi18n dir="ltr">${Math.round((n / of) * 100)}%</span>` : '<span data-noi18n>—</span>');
  const num = (n) => `<span data-noi18n>${n}</span>`;
  const mins = (m) => (m == null ? '<span data-noi18n>—</span>' : m < 60 ? `<span data-noi18n>${m}</span> <span>min</span>` : `<span data-noi18n>${(m / 60).toFixed(1)}</span> <span>hours</span>`);
  const tile = (v, l, hot) => `<div class="card tile ${hot ? 'hot' : ''}"><div class="v">${v}</div><div class="l">${l}</div></div>`;
  const rowOf = (r, first) => `<tr><td>${first}</td><td class="num">${num(r.total)}</td><td class="num">${num(r.alone)}</td><td class="num">${num(r.person)}</td><td class="num">${num(r.same)}</td><td class="num">${num(r.edited)}</td><td class="num">${num(r.dropped)}</td></tr>`;
  const cols = '<th class="num">Conversations</th><th class="num">Answered by the AI alone</th><th class="num">Handed to a person</th><th class="num">AI answer sent as written</th><th class="num">AI answer changed first</th><th class="num">AI answer not used</th>';
  const draw = () => {
    const t = d.total, drafts = t.same + t.edited + t.dropped, c = d.cost;
    const period = `<label><span class="sr-only">Period</span><select class="input sm" id="so-days">${[[7, 'Last 7 days'], [28, 'Last 28 days'], [90, 'Last 90 days']].map(([v, l]) => opt(v, tr(l), d.days)).join('')}</select></label>`;
    main.innerHTML = head('AI results', 'What became of the conversations the AI looked at.', period + soLinks('#/social/results')) + (t.total || d.weeks.length ? `<div class="stack">
      <div class="tiles">
        ${tile(num(t.total), 'Conversations the AI looked at')}
        ${tile(pct(t.alone, t.total), 'Answered by the AI alone')}
        ${tile(pct(t.person, t.total), 'Handed to a person')}
        ${tile(pct(t.same, drafts), 'AI answers sent as written (trial)')}
        ${tile(mins(d.wait.ai), 'Time to the AI’s answer')}
        ${tile(mins(d.wait.people), 'Time to a person’s answer')}
        ${tile(`<span data-noi18n dir="ltr">${aiUsd(c.period_micro)}</span>`, 'AI cost of these conversations')}
        ${tile(`<span data-noi18n dir="ltr">${aiUsd(c.month_micro)} / $${c.cap_usd}</span>`, 'All AI use this month against the cap', c.cap_usd && c.month_micro >= c.cap_usd * 0.8e6)}
      </div>
      <div class="card"><div class="card-h"><h3>By platform</h3></div>${d.platforms.length ? `<div class="tbl-wrap"><table class="t"><thead><tr><th>Platform</th>${cols}</tr></thead><tbody>${d.platforms.map((r) => rowOf(r, SO_PLATFORM[r.platform] || esc(r.platform))).join('')}</tbody></table></div>` : '<div class="empty">Nothing in this period</div>'}</div>
      <div class="grid2">
        <div class="card"><div class="card-h"><h3>Why a person had to answer</h3></div>${d.reasons.length ? `<div class="tbl-wrap"><table class="t"><thead><tr><th>Reason</th><th class="num">Conversations</th></tr></thead><tbody>${d.reasons.map((r) => `<tr><td>${SO_REASON[r.reason] || SO_REASON.UNSURE}</td><td class="num">${num(r.n)}</td></tr>`).join('')}</tbody></table></div>` : '<div class="empty">Nothing in this period</div>'}</div>
        <div class="card"><div class="card-h"><h3>Week by week</h3></div><div class="tbl-wrap"><table class="t"><thead><tr><th>Week starting</th><th class="num">Conversations</th><th class="num">Answered by the AI alone</th><th class="num">AI answer sent as written</th></tr></thead><tbody>
          ${d.weeks.map((w) => `<tr><td data-noi18n>${fmtDate(w.week)}</td><td class="num">${num(w.total)}</td><td class="num">${pct(w.alone, w.total)}</td><td class="num">${pct(w.same, w.same + w.edited + w.dropped)}</td></tr>`).join('')}</tbody></table></div></div>
      </div>
      <div class="card"><div class="card-h"><h3>Answers a person changed before sending</h3><span class="badge">${d.edits.length}</span></div><div class="card-b stack">
        <div class="muted">Read what was changed. When the same correction repeats, add it to the AI knowledge so the AI writes it right next time.</div>
        ${d.edits.map((e) => `<div class="so-edit" data-line="${e.id}"><div class="grid2">
            <div><div class="muted small">The AI wrote</div><div data-noi18n dir="auto">${esc(e.draft || '').replace(/\n/g, '<br>')}</div></div>
            <div><div class="muted small">What was sent</div><div data-noi18n dir="auto">${esc(e.final || '').replace(/\n/g, '<br>')}</div></div></div>
          <div class="row"><span class="badge">${SO_PLATFORM[e.platform] || ''}</span><span class="muted small" data-noi18n>${fmtTime(e.at)}</span><span class="grow"></span><a class="btn sm" href="#/social/${e.thread_id}?view=all">Open the conversation</a><button type="button" class="btn sm" data-act="reviewed">Reviewed</button></div></div>`).join('<hr>') || '<div class="empty">Nothing waiting to be read</div>'}</div></div>
      <div class="card"><div class="card-h"><h3>Questions the AI could not answer</h3><span class="badge">${d.missing.length}</span></div>
        ${d.missing.length ? `<div class="tbl-wrap"><table class="t"><thead><tr><th>When</th><th>Platform</th><th>Subject</th><th>The customer wrote</th><th></th></tr></thead><tbody>
          ${d.missing.map((m) => `<tr data-line="${m.id}"><td data-noi18n>${fmtTime(m.at)}</td><td>${SO_PLATFORM[m.platform] || ''}</td><td>${m.topic && IG_TOPIC[m.topic] ? IG_TOPIC[m.topic] : '<span data-noi18n>—</span>'}</td><td data-noi18n dir="auto">${esc(m.preview || '')}</td>
            <td><div class="row"><a class="btn sm" href="#/social/${m.thread_id}?view=all">Open the conversation</a><a class="btn sm" href="#/social/knowledge">Add the answer</a><button type="button" class="btn sm" data-act="reviewed">Reviewed</button></div></td></tr>`).join('')}</tbody></table></div>` : '<div class="empty">Nothing waiting to be read</div>'}</div></div>`
      : `<div class="card"><div class="empty big">${icon('report')}<b>No results yet</b><div>Figures appear here once the AI has looked at its first conversations. Switch the AI on under Connections.</div></div></div>`);
    $('#so-days', main).onchange = (ev) => busy(ev.target, async () => { d = await GET('/api/social/results?' + qs({ days: ev.target.value })); history.replaceState(null, '', '#/social/results?' + qs({ days: d.days })); draw(); });
  };
  draw();
  main.onclick = (ev) => {
    const b = ev.target.closest('[data-act="reviewed"]'); if (!b) return;
    busy(b, async () => { d = await api('POST', `/api/social/results/${b.closest('[data-line]').dataset.line}/reviewed?` + qs({ days: d.days }), {}); draw(); });
  };
}
