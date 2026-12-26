'use strict';
/* Messages and requests between people, the bell, the shared calendar, each person's own
   notification settings, and the administrator's Teams and WhatsApp pages.
   Text people type (subjects, messages, names) is shown exactly as typed — never machine-translated. */

// ───────────────────────── small shared pieces ─────────────────────────
const AV_COLORS = ['#e31937', '#c98f00', '#15803d', '#1d4ed8', '#7c3aed', '#0f766e', '#b45309', '#be185d'];
const initials = (n) => String(n || '?').trim().split(/\s+/).slice(0, 2).map((w) => w[0] || '').join('').toUpperCase() || '?';
function avatar(name, cls = '') {
  let h = 0; for (const c of String(name || '')) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return `<span class="avatar ${cls}" style="--av:${AV_COLORS[h % AV_COLORS.length]}" data-noi18n aria-hidden="true">${esc(initials(name))}</span>`;
}
const plain = (s) => `<span data-noi18n>${esc(s)}</span>`;
const SYS_SUBJECTS = new Set(['Sent from WhatsApp']);
const subj = (s) => (SYS_SUBJECTS.has(s) ? `<span>${esc(s)}</span>` : plain(s));
// what people typed, with line breaks kept and links to pages of this system made clickable
const richText = (s) => `<span data-noi18n>${esc(s).replace(/\n/g, '<br>').replace(/(^|\s)(#\/[A-Za-z0-9/_\-?=&;.%]+)/g, '$1<a href="$2">$2</a>')}</span>`;
const riyadhToday = () => dayOf(new Date().toISOString());
// addDays and hhmm come from app.js
function ago(iso) {
  if (!iso) return '';
  const s = (Date.now() - Date.parse(iso)) / 1000;
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  const d = dayOf(iso), today = riyadhToday();
  if (d === today) return hhmm(iso);
  if (d === addDays(today, -1)) return 'yesterday';
  return fmtDate(d);
}
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const DOW_LONG = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const dowOf = (d) => new Date(d + 'T00:00:00Z').getUTCDay();
const longDay = (d) => `<span>${DOW_LONG[dowOf(d)]}</span> <span data-noi18n>${Number(d.slice(8, 10))}</span> <span>${MONTHS[Number(d.slice(5, 7)) - 1]}</span>`;
function dayWord(d) {
  const t = riyadhToday();
  return d === t ? '<span>Today</span>' : d === addDays(t, -1) ? '<span>Yesterday</span>' : d === addDays(t, 1) ? '<span>Tomorrow</span>' : longDay(d);
}

// The list of people, jobs and teams, kept for five minutes.
let cmDir = null;
async function cmPeople(fresh = false) {
  if (fresh || !cmDir || Date.now() - cmDir.at > 300e3) cmDir = { at: Date.now(), d: await GET('/api/people') };
  return cmDir.d;
}

// ───────────────────────── choosing people, jobs or teams ─────────────────────────
// Type a name, a job or a team; pick with the mouse or the arrow keys and Enter.
function peoplePicker(host, dir, { initial = [], placeholder = 'Type a name, a job or a team…', onChange, people = true, groups = true } = {}) {
  const opts = [
    ...(groups ? dir.teams.map((t) => ({ key: 't' + t.id, to: { team: t.id }, label: t.name, sub: `Team · ${t.members.length} people`, kind: 'team', own: true, find: `${t.name} ${t.members.map((m) => m.name).join(' ')}` })) : []),
    ...(groups ? dir.roles.map((r) => ({ key: 'r' + r.role, to: { role: r.role }, label: r.label, sub: `Everyone with this job · ${r.count}`, kind: 'role', own: false, find: `${r.label} ${tr(r.label)}` })) : []),
    ...(people ? dir.people.filter((p) => p.id !== dir.me).map((p) => ({ key: 'u' + p.id, to: { user: p.id }, label: p.name, sub: [tr(p.job), p.branch_name].filter(Boolean).join(' · '), kind: 'user', own: true, find: `${p.name} ${p.job} ${tr(p.job)} ${p.branch_name || ''}` })) : []),
  ];
  const sel = [];
  host.innerHTML = `<div class="picker"><div class="pk-box">${''}<span class="pk-chips"></span><input class="pk-in" type="text" autocomplete="off" aria-label="Who" placeholder="${esc(placeholder)}"></div>
    <div class="pk-list" role="listbox" hidden></div>
    ${groups && (dir.teams.length || dir.roles.length) ? `<div class="pk-quick"><span class="muted">Quick:</span>${[...dir.teams.slice(0, 6).map((t) => 't' + t.id), ...['WAREHOUSE_MANAGER', 'ACCOUNTANT', 'CFO', 'MAINT_SUPERVISOR', 'ADMIN'].filter((r) => dir.roles.some((x) => x.role === r)).slice(0, dir.teams.length ? 3 : 5).map((r) => 'r' + r)].map((k) => { const o = opts.find((x) => x.key === k); return o ? `<button type="button" class="chip add" data-k="${o.key}">${icon(o.kind === 'team' ? 'users' : 'user')}<span ${o.own ? 'data-noi18n' : ''}>${esc(o.label)}</span></button>` : ''; }).join('')}</div>` : ''}</div>`;
  const box = $('.pk-box', host), chips = $('.pk-chips', host), inp = $('.pk-in', host), list = $('.pk-list', host);
  let shown = [], hi = 0;
  const draw = () => {
    chips.innerHTML = sel.map((o) => `<span class="chip on k-${o.kind}">${o.kind === 'user' ? avatar(o.label, 'xs') : icon(o.kind === 'team' ? 'users' : 'user')}<span ${o.own ? 'data-noi18n' : ''}>${esc(o.label)}</span><button type="button" class="chip-x" data-rm="${o.key}" aria-label="Remove">×</button></span>`).join('');
    $$('.pk-quick [data-k]', host).forEach((b) => { b.hidden = sel.some((s) => s.key === b.dataset.k); });
    inp.placeholder = sel.length ? '' : tr(placeholder);
    if (onChange) onChange(sel.map((o) => o.to));
  };
  const add = (k) => { const o = opts.find((x) => x.key === k); if (o && !sel.includes(o)) { sel.push(o); draw(); } inp.value = ''; filter(); };
  const filter = () => {
    const q = inp.value.trim().toLowerCase();
    shown = opts.filter((o) => !sel.includes(o) && (!q || o.find.toLowerCase().includes(q))).slice(0, 8);
    hi = 0;
    if (!shown.length || document.activeElement !== inp) { list.hidden = true; return; }
    list.innerHTML = shown.map((o, i) => `<button type="button" role="option" class="pk-opt ${i === hi ? 'hi' : ''}" data-k="${o.key}">${o.kind === 'user' ? avatar(o.label, 'sm') : `<span class="pk-ic">${icon(o.kind === 'team' ? 'users' : 'user')}</span>`}<span class="pk-t"><b ${o.own ? 'data-noi18n' : ''}>${esc(o.label)}</b><small>${esc(o.sub)}</small></span></button>`).join('');
    list.hidden = false;
  };
  const mark = () => $$('.pk-opt', list).forEach((b, i) => b.classList.toggle('hi', i === hi));
  inp.addEventListener('input', filter);
  inp.addEventListener('focus', filter);
  inp.addEventListener('blur', () => setTimeout(() => { list.hidden = true; }, 150));
  inp.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' && shown.length) { e.preventDefault(); hi = (hi + 1) % shown.length; mark(); }
    else if (e.key === 'ArrowUp' && shown.length) { e.preventDefault(); hi = (hi - 1 + shown.length) % shown.length; mark(); }
    else if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey) { e.preventDefault(); if (!list.hidden && shown[hi]) add(shown[hi].key); }
    else if (e.key === 'Backspace' && !inp.value && sel.length) { sel.pop(); draw(); }
    else if (e.key === 'Escape' && !list.hidden) { e.stopPropagation(); list.hidden = true; }
  });
  list.addEventListener('pointerdown', (e) => e.preventDefault()); // keep the cursor in the box
  host.addEventListener('click', (e) => {
    const o = e.target.closest('.pk-opt, .pk-quick [data-k]'); if (o) { add(o.dataset.k); inp.focus(); return; }
    const x = e.target.closest('[data-rm]'); if (x) { const i = sel.findIndex((s) => s.key === x.dataset.rm); if (i >= 0) sel.splice(i, 1); draw(); inp.focus(); return; }
    if (e.target === box || e.target === chips) inp.focus();
  });
  for (const k of initial) { const o = opts.find((x) => x.key === k); if (o && !sel.includes(o)) sel.push(o); }
  draw();
  return { get: () => sel.map((o) => o.to), keys: () => sel.map((o) => o.key), input: inp };
}

// ───────────────────────── the bell and the counts ─────────────────────────
const KIND_ICON = { MESSAGE: 'chat', REQUEST: 'check', REQUEST_UPDATE: 'check', REQUEST_DONE: 'check', REQUEST_DUE: 'clock', EVENT_INVITE: 'cal', EVENT_CHANGED: 'cal', EVENT_REMINDER: 'clock', DIGEST: 'home' };
const cm = { last: null, timer: null };
function ntRow(n) {
  return `<a class="nt ${n.read_at ? '' : 'unread'}" href="${esc(n.link || '#/home')}" data-nid="${n.id}"><span class="nt-ic k-${esc(n.kind)}">${icon(KIND_ICON[n.kind] || 'bell')}</span>
    <span class="nt-t"><b>${esc(n.title)}</b>${n.body ? `<span class="nt-b">${esc(n.body)}</span>` : ''}<time>${ago(n.created_at)}</time></span></a>`;
}
function applyCounts(c) {
  if (!c) return;
  $$('[data-bell]').forEach((b) => { b.hidden = !c.unread_notifications; b.textContent = c.unread_notifications > 99 ? '99+' : c.unread_notifications; });
  $$('[data-msgs]').forEach((b) => {
    const n = c.unread_threads || c.open_requests_for_me;
    b.hidden = !n; b.textContent = n > 99 ? '99+' : n;
    b.classList.toggle('gold', !c.unread_threads && !!c.open_requests_for_me);
    b.title = `${c.unread_threads} unread · ${c.open_requests_for_me} request(s) waiting for you`;
  });
  const before = cm.last;
  cm.last = c;
  if (before && c.unread_notifications > before.unread_notifications) {
    $$('.bell').forEach((b) => { b.classList.remove('ring'); void b.offsetWidth; b.classList.add('ring'); });
    GET('/api/notifications?unread=1').then((r) => { const n = r.notifications[0]; if (n && !location.hash.startsWith(n.link || '#none')) popNotice(n); }).catch(() => {});
  }
}
async function refreshCounts() {
  if (!state.me || state.me.must_change_password) return;
  try { applyCounts(await GET('/api/counts')); } catch { /* offline: try again later */ }
}
// a card that slides in for a new notification; click it to open
function popNotice(n) {
  const el = document.createElement('a');
  el.className = 'pop-notice';
  el.href = n.link || '#/home';
  el.innerHTML = `<span class="nt-ic k-${esc(n.kind)}">${icon(KIND_ICON[n.kind] || 'bell')}</span><span class="nt-t"><b>${esc(n.title)}</b>${n.body ? `<span class="nt-b">${esc(n.body)}</span>` : ''}</span>`;
  el.onclick = () => { api('POST', '/api/notifications/read', { id: n.id }).then(applyCounts).catch(() => {}); el.remove(); };
  document.body.appendChild(el);
  setTimeout(() => el.classList.add('out'), 6500);
  setTimeout(() => el.remove(), 7200);
}
async function openBell(btn) {
  const old = $('.bell-panel');
  if (old) { old.remove(); return; }
  const p = document.createElement('div');
  p.className = 'bell-panel';
  p.setAttribute('role', 'dialog');
  p.innerHTML = '<div class="bp-h"><b>Notifications</b><span class="grow"></span><button class="btn sm ghost" data-allread>Mark all as read</button><a class="btn sm ghost" href="#/notifications" title="My notification settings">' + icon('gear') + '</a></div><div class="bp-list"><div class="empty">Loading…</div></div>';
  const r = btn.getBoundingClientRect();
  const rtl = document.documentElement.dir === 'rtl';
  // under the bell, lined up with its far edge and kept inside the window
  if (window.innerWidth > 860) { p.style.top = `${Math.round(r.bottom + 10)}px`; p.style[rtl ? 'left' : 'right'] = `${Math.max(12, Math.round(rtl ? r.left : window.innerWidth - r.right))}px`; }
  document.body.appendChild(p);
  const close = (e) => { if (!e || (!p.contains(e.target) && !btn.contains(e.target)) || e.key === 'Escape') { p.remove(); document.removeEventListener('pointerdown', close, true); document.removeEventListener('keydown', close, true); } };
  setTimeout(() => { document.addEventListener('pointerdown', close, true); document.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); }, { capture: true, once: true }); }, 0);
  const load = async () => {
    const d = await GET('/api/notifications');
    applyCounts(d);
    $('.bp-list', p).innerHTML = d.notifications.slice(0, 40).map(ntRow).join('') || `<div class="empty big">${icon('bell')}<b>All quiet</b><div>Messages, requests and reminders for you show here.</div></div>`;
  };
  p.addEventListener('click', async (e) => {
    const a = e.target.closest('[data-nid]');
    if (a) { api('POST', '/api/notifications/read', { id: Number(a.dataset.nid) }).then(applyCounts).catch(() => {}); close(); return; }
    if (e.target.closest('[data-allread]')) { applyCounts(await api('POST', '/api/notifications/read', { all: true })); load(); }
    if (e.target.closest('a[href]')) close();
  });
  try { await load(); } catch (x) { $('.bp-list', p).innerHTML = `<div class="note bad">${esc(x.message)}</div>`; }
}
// Called once when the app frame is built: the bell and the "new request" button in the top bar,
// and a light check for new messages every 30 seconds while the page is in view.
function commsShell() {
  const bell = (id) => `<button type="button" class="bell" id="${id}" aria-label="Notifications" title="Notifications">${icon('bell')}<span class="badge count" data-bell hidden></span></button>`;
  $('#hud-tools')?.insertAdjacentHTML('beforeend', `${bell('bell1')}<a class="bell hud-new" href="#/inbox/new?kind=REQUEST" title="New request" aria-label="New request">${icon('plus')}</a>`);
  $$('.bell[id]').forEach((b) => { b.onclick = () => openBell(b); });
  cm.last = null;
  refreshCounts();
  clearInterval(cm.timer);
  cm.timer = setInterval(() => { if (!document.hidden) refreshCounts(); }, 30000);
}
document.addEventListener('visibilitychange', () => { if (!document.hidden && state.me) refreshCounts(); });

// ───────────────────────── messages and requests: the list ─────────────────────────
const BOXES = [['todo', 'For me to do'], ['sent', 'Asked by me'], ['all', 'All'], ['messages', 'Messages'], ['done', 'Finished'], ['archived', 'Put away']];
function dueChip(d, late) {
  const t = riyadhToday();
  const word = late ? 'Late' : d === t ? 'Due today' : d === addDays(t, 1) ? 'Due tomorrow' : 'Due';
  return `<span class="chip ${late ? 'bad' : d <= addDays(t, 1) ? 'warn' : ''}">${icon('clock')}<span>${word}</span>${word === 'Due' || late ? ` <span data-noi18n>${fmtDate(d)}</span>` : ''}</span>`;
}
function threadBadges(t) {
  const b = [];
  if (t.kind === 'REQUEST') b.push('<span class="badge b-REQ">Request</span>');
  if (t.priority === 'URGENT' && t.status === 'OPEN') b.push('<span class="badge b-URGENT">Urgent</span>');
  if (t.kind === 'REQUEST' && t.status === 'DONE') b.push('<span class="badge b-DONE">Done</span>');
  if (t.kind === 'REQUEST' && t.status === 'CANCELLED') b.push('<span class="badge b-CANCELLED">Cancelled</span>');
  if (t.kind === 'REQUEST' && t.status === 'OPEN' && t.due_date) b.push(dueChip(t.due_date, t.late));
  return b.join('');
}
function threadRow(t) {
  const me = state.me.id, mine = t.created_by === me;
  const face = mine ? (t.assignee_name || t.to_label) : t.created_by_name;
  const who = mine ? `<span>To</span> ${plain(t.to_label)}` : `<span>From</span> ${plain(t.created_by_name)}`;
  const withWho = t.kind === 'REQUEST' && t.status === 'OPEN'
    ? (t.assignee_id === me ? ' · <b class="you">With you</b>' : t.assignee_id ? ` · <span>With</span> ${plain(t.assignee_name)}` : ' · <span>Anyone can take it</span>') : '';
  const last = t.last && t.last.text && (t.last.kind === 'TEXT' || t.last.kind === 'WHATSAPP') ? `<div class="ib-last">${plain(`${t.last.by || ''}: ${t.last.text}`)}</div>` : '';
  return `<a class="ib-row ${t.unread ? 'unread' : ''} ${t.late ? 'late' : ''}" href="#/inbox/${t.id}">${avatar(face)}
    <span class="ib-main"><span class="ib-top"><b class="ib-subj">${subj(t.subject)}</b>${threadBadges(t)}</span>
      <span class="ib-meta">${who}${withWho}</span>${last}</span>
    <span class="ib-side"><time>${ago(t.updated_at)}</time>${t.unread ? `<span class="dot">${t.unread}</span>` : ''}</span></a>`;
}
async function Inbox(main, _p, query) {
  let box = query.box;
  if (!box) { const c = await GET('/api/counts'); box = c.open_requests_for_me ? 'todo' : 'all'; }
  const d = await GET('/api/inbox?' + qs({ box, search: query.search }));
  applyCounts(d);
  const empty = {
    todo: ['Nothing waiting for you', 'Requests people send you stay here until they are done.'],
    sent: ['No open requests from you', 'Ask someone for something with New request — you will see here when it is done.'],
    done: ['Nothing finished yet', 'Requests that are done or cancelled move here.'],
    archived: ['Nothing put away', 'Put a conversation away to tidy your list. It comes back when someone writes.'],
  }[box] || ['No messages yet', 'Start one with New message or New request.'];
  main.innerHTML = head('Messages & requests', 'Ask someone for something, pass it on to the right person, and see when it is done.',
    `<a class="btn" href="#/inbox/new">${icon('chat')}<span>New message</span></a><a class="btn primary" href="#/inbox/new?kind=REQUEST">${icon('plus')}<span>New request</span></a>`)
    + `<div class="ib-bar"><div class="seg seg-scroll">${BOXES.map(([k, l]) => `<a class="${k === box ? 'on' : ''}" href="#/inbox?box=${k}"><span>${l}</span>${k === 'todo' && d.open_requests_for_me ? ` <span class="badge count">${d.open_requests_for_me}</span>` : ''}</a>`).join('')}</div>
      <form class="ib-search" role="search">${icon('search')}<input class="input" name="search" type="search" placeholder="Search" value="${esc(query.search || '')}"></form></div>
      ${query.search ? `<div class="note"><span>Showing results for</span> ${plain(query.search)} · <a href="#/inbox?box=${box}">Show all</a></div>` : ''}
      <div class="card ib-list">${d.threads.length ? d.threads.map(threadRow).join('') : `<div class="empty big">${icon(box === 'todo' ? 'check' : 'chat')}<b>${empty[0]}</b><div>${empty[1]}</div></div>`}</div>`;
  $('.ib-search', main).onsubmit = (e) => { e.preventDefault(); location.hash = '#/inbox?' + qs({ box, search: e.target.search.value.trim() }); };
}

// ───────────────────────── a new message or request ─────────────────────────
async function InboxNew(main, _p, query) {
  const dir = await cmPeople();
  let kind = query.kind === 'REQUEST' ? 'REQUEST' : 'MESSAGE', priority = 'NORMAL';
  const today = riyadhToday();
  const link = /^#\/[A-Za-z0-9/_\-?=&.%]{0,200}$/.test(query.link || '') ? query.link : '';
  main.innerHTML = head('New message or request', 'A request stays open until it is done, and can be passed on. A message is just to tell or ask something.', '<a class="btn" href="#/inbox">Cancel</a>')
    + `<form class="card card-b stack ib-new" id="nf" autocomplete="off">
      <div class="choose two" role="radiogroup">
        <button type="button" role="radio" class="choice" data-kind="REQUEST"><span class="choice-t">${icon('check')} <span>Request</span></span><span class="choice-s">Ask someone to do something. It stays open — with a due date if you want — until it is marked done.</span></button>
        <button type="button" role="radio" class="choice" data-kind="MESSAGE"><span class="choice-t">${icon('chat')} <span>Message</span></span><span class="choice-s">Tell or ask something. Nothing to follow up.</span></button>
      </div>
      <div class="f"><span>To</span><div id="pk"></div><small class="muted" id="to-hint"></small></div>
      <label class="f">Subject<input class="input" name="subject" maxlength="150" required placeholder="For example: Count the cooking oil before Thursday"></label>
      <label class="f">Message<textarea class="input" name="body" rows="4" maxlength="4000" required placeholder="Write what you need…"></textarea></label>
      <div class="req-only form-grid">
        <div class="f"><span>Needed by</span><input class="input" type="date" name="due_date" min="${today}">
          <div class="quick-dates">${[['Today', today], ['Tomorrow', addDays(today, 1)], ['In 3 days', addDays(today, 3)], ['In a week', addDays(today, 7)], ['No date', '']].map(([l, v]) => `<button type="button" class="chip add" data-due="${v}">${l}</button>`).join('')}</div></div>
        <div class="f"><span>How urgent</span><div class="seg small" id="prio"><button type="button" class="on" data-p="NORMAL">Normal</button><button type="button" data-p="URGENT">Urgent</button></div></div>
      </div>
      ${link ? `<div class="chip about">${icon('file')}<span>About the page</span> <a href="${esc(link)}" data-noi18n>${esc(link)}</a></div>` : ''}
      <div class="row"><span class="grow muted small">Ctrl+Enter sends</span><button class="btn primary lg">${icon('send')}<span>Send</span></button></div>
    </form>`;
  const f = $('#nf', main);
  const initial = String(query.to || '').split(',').filter(Boolean);
  const pk = peoplePicker($('#pk', main), dir, { initial, onChange: (to) => {
    const one = to.length === 1 && to[0].user != null;
    $('#to-hint', main).textContent = tr(kind === 'REQUEST' ? (to.length && !one ? 'Anyone in the group can take it; it stays with whoever does.' : one ? 'It goes to this person. They can pass it on to someone else.' : '') : '');
  } });
  if (query.subject) f.subject.value = String(query.subject).slice(0, 150);
  if (query.body) f.body.value = String(query.body).slice(0, 4000);
  autoGrow(f.body, 420);
  const setKind = (k) => {
    kind = k;
    $$('[data-kind]', f).forEach((b) => { b.classList.toggle('on', b.dataset.kind === k); b.setAttribute('aria-checked', b.dataset.kind === k); });
    $('.req-only', f).hidden = k !== 'REQUEST';
    $('#to-hint', main).textContent = '';
  };
  setKind(kind);
  f.addEventListener('click', (e) => {
    const k = e.target.closest('[data-kind]'); if (k) setKind(k.dataset.kind);
    const q = e.target.closest('[data-due]'); if (q) { f.due_date.value = q.dataset.due; $$('[data-due]', f).forEach((b) => b.classList.toggle('on', b === q)); }
    const p = e.target.closest('[data-p]'); if (p) { priority = p.dataset.p; $$('[data-p]', f).forEach((b) => b.classList.toggle('on', b === p)); }
  });
  f.addEventListener('input', () => { state.dirty = true; });
  f.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); f.requestSubmit(); } });
  f.onsubmit = (e) => {
    e.preventDefault();
    const to = pk.get();
    if (!to.length) { toast('Choose who it is for', true); pk.input.focus(); return; }
    if (!f.subject.value.trim()) { f.subject.focus(); return toast('Subject is required', true); }
    if (!f.body.value.trim()) { f.body.focus(); return toast('Message is required', true); }
    busy($('button.primary', f), async () => {
      const r = await api('POST', '/api/inbox', { kind, to, subject: f.subject.value, body: f.body.value, due_date: kind === 'REQUEST' ? f.due_date.value || null : null, priority: kind === 'REQUEST' ? priority : 'NORMAL', link: link || null });
      state.dirty = false;
      toast(kind === 'REQUEST' ? 'Request sent' : 'Message sent');
      location.hash = `#/inbox/${r.id}`;
    });
  };
  (initial.length ? f.subject : pk.input).focus();
}

// ───────────────────────── one conversation ─────────────────────────
function postHtml(p, me, firstNew) {
  const sep = firstNew ? '<div class="chat-new"><span>New</span></div>' : '';
  const who = `<b data-noi18n>${esc(p.name || '—')}</b>`;
  if (p.kind === 'FORWARD') {
    const to = `<b data-noi18n>${esc(p.details?.to || '')}</b>`;
    return `${sep}<div class="sys">${icon('send')}<span>${who} <span>passed it to</span> ${to}${p.details?.assignee && p.details.assignee !== p.details.to ? ` <span>(now with</span> <b data-noi18n>${esc(p.details.assignee)}</b><span>)</span>` : ''}</span><time>${hhmm(p.created_at)}</time></div>${p.body ? `<div class="sys-note">${richText(p.body)}</div>` : ''}`;
  }
  if (p.kind === 'STATUS') {
    const what = p.details?.took ? 'is on it' : { DONE: 'marked it done', OPEN: 'opened it again', CANCELLED: 'cancelled it' }[p.details?.status] || '';
    const cls = p.details?.status === 'DONE' ? 'ok' : p.details?.status === 'CANCELLED' ? 'bad' : '';
    return `${sep}<div class="sys ${cls}">${icon(p.details?.status === 'DONE' ? 'check' : p.details?.took ? 'user' : 'clock')}<span>${who} <span>${what}</span></span><time>${hhmm(p.created_at)}</time></div>${p.body ? `<div class="sys-note">${richText(p.body)}</div>` : ''}`;
  }
  const mine = p.user_id === me;
  return `${sep}<div class="msg ${mine ? 'me' : ''}">${mine ? '' : avatar(p.name, 'sm')}<div class="bubble">${mine ? '' : `<div class="b-who">${who}</div>`}<div class="b-text">${richText(p.body)}</div>
    <div class="b-foot">${p.kind === 'WHATSAPP' ? `<span class="wa-tag">${icon('phone')}<span>via WhatsApp</span></span>` : ''}<time>${hhmm(p.created_at)}</time></div></div></div>`;
}
function chatHtml(d) {
  const me = state.me.id;
  let day = '', html = '', newShown = false;
  for (const p of d.posts) {
    const pd = dayOf(p.created_at);
    if (pd !== day) { day = pd; html += `<div class="chat-day"><span>${dayWord(pd)}</span></div>`; }
    const isNew = !newShown && p.id > d.last_read && p.user_id !== me;
    if (isNew) newShown = true;
    html += postHtml(p, me, isNew);
  }
  return html;
}
function requestPanel(d) {
  const t = d.thread, me = state.me.id;
  if (t.kind !== 'REQUEST') return '';
  const withWho = t.assignee_id ? (t.assignee_id === me ? '<b>You</b>' : plain(t.assignee_name)) : `<span>Anyone in</span> ${plain(t.to_label)}`;
  const step = (cls, ic, label, val) => `<div class="rp-step ${cls}"><span class="rp-dot">${icon(ic)}</span><span class="rp-t"><small>${label}</small><span>${val}</span></span></div>`;
  const done = t.status === 'DONE', cancelled = t.status === 'CANCELLED';
  const c = d.can;
  return `<div class="req-panel ${t.status.toLowerCase()} ${t.late ? 'late' : ''}">
    <div class="rp-steps">${step('ok', 'user', 'Asked by', plain(t.created_by_name))}${step(done || cancelled ? 'ok' : 'now', 'clock', 'With', withWho)}
      ${step(done ? 'ok' : cancelled ? 'bad' : '', done ? 'check' : cancelled ? 'x' : 'check', done ? 'Done' : cancelled ? 'Cancelled' : 'Not done yet', done || cancelled ? `${plain(t.closed_by_name || '')} · <span data-noi18n>${fmtTime(t.closed_at)}</span>` : (t.due_date ? dueChip(t.due_date, t.late) : '<span class="muted">No due date</span>'))}</div>
    <div class="rp-actions">${c.take ? '<button class="btn primary" data-act="take">I’ll do it</button>' : ''}${c.done ? `<button class="btn ${c.take ? '' : 'primary'}" data-act="done">${icon('check')}<span>Mark done</span></button>` : ''}
      ${c.pass ? `<button class="btn" data-act="pass">${icon('send')}<span>Pass on</span></button>` : ''}${c.reopen ? '<button class="btn" data-act="reopen">Open again</button>' : ''}${c.cancel ? '<button class="btn ghost danger" data-act="cancel">Cancel request</button>' : ''}</div></div>`;
}
async function InboxThread(main, { id }) {
  let d = await GET(`/api/inbox/${id}`);
  const t = d.thread;
  applyCounts(d);
  const sub = t.kind === 'REQUEST'
    ? `<span>Request from</span> ${plain(t.created_by_name)} · <span>to</span> ${plain(t.to_label)} · <span data-noi18n>${fmtTime(t.created_at)}</span>`
    : `<span>Message from</span> ${plain(t.created_by_name)} · <span>to</span> ${plain(t.to_label)}`;
  main.innerHTML = head(`${subj(t.subject)} ${t.priority === 'URGENT' && t.status === 'OPEN' ? '<span class="badge b-URGENT">Urgent</span>' : ''}`, sub,
    `<a class="btn" href="#/inbox">${icon('inbox')}<span>All messages</span></a><button class="btn" id="ib-arch">${t.archived ? 'Bring back' : 'Put it away'}</button>`)
    + `<div class="ib-layout"><div class="card ib-conv"><div id="rp">${requestPanel(d)}</div>
        <div class="chat" id="chat" aria-live="polite">${chatHtml(d)}</div>
        <form class="composer" id="composer"><textarea class="input" name="body" rows="1" maxlength="4000" placeholder="Write a reply…" aria-label="Reply"></textarea>
          <button class="btn primary" title="Send (Ctrl+Enter)">${icon('send')}<span>Send</span></button></form></div>
      <aside class="ib-aside stack"><div class="card card-b"><div class="k">People in this conversation</div><div class="people" id="ppl"></div>
        ${t.kind === 'MESSAGE' ? `<button class="btn sm" data-act="add">${icon('plus')}<span>Add people</span></button>` : ''}</div>
        ${t.link ? `<a class="card card-b link-card" href="${esc(t.link)}">${icon('file')}<span>Open the page this is about</span></a>` : ''}
        <div class="card card-b muted small">Only the people in this conversation can read it.</div></aside></div>`;
  const chat = $('#chat', main), comp = $('#composer', main), ta = comp.body;
  const drawPeople = () => { $('#ppl', main).innerHTML = d.members.map((m) => `<span class="person ${m.active ? '' : 'off'}">${avatar(m.name, 'sm')}<span><b data-noi18n>${esc(m.name)}</b><small>${esc(m.job)}</small></span></span>`).join(''); };
  drawPeople();
  const toBottom = () => { chat.scrollTop = chat.scrollHeight; };
  requestAnimationFrame(() => { const nw = $('.chat-new', chat); if (nw) nw.scrollIntoView({ block: 'center' }); else toBottom(); });
  autoGrow(ta, 220);
  ta.addEventListener('input', () => { state.dirty = !!ta.value.trim(); });
  ta.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); comp.requestSubmit(); } });
  const sig = (x) => `${x.posts.length}|${x.posts[x.posts.length - 1]?.id}|${x.thread.status}|${x.thread.assignee_id}|${x.members.length}`;
  const reload = async (onlyIfChanged = false) => {
    const before = sig(d);
    d = await GET(`/api/inbox/${id}`);
    applyCounts(d);
    if (onlyIfChanged && sig(d) === before) return;
    const near = chat.scrollHeight - chat.scrollTop - chat.clientHeight < 80;
    chat.innerHTML = chatHtml({ ...d, last_read: Infinity });
    $('#rp', main).innerHTML = requestPanel(d);
    drawPeople();
    if (near) toBottom();
  };
  comp.onsubmit = (e) => {
    e.preventDefault();
    if (!ta.value.trim()) return ta.focus();
    busy($('button', comp), async () => {
      await api('POST', `/api/inbox/${id}/reply`, { body: ta.value });
      ta.value = ''; ta.dispatchEvent(new Event('input')); state.dirty = false;
      await reload(); toBottom(); ta.focus();
    });
  };
  $('#ib-arch', main).onclick = (e) => busy(e.currentTarget, async () => {
    await api('POST', `/api/inbox/${id}/archive`, { archived: !t.archived });
    toast(t.archived ? 'Back in your list' : 'Put away — it comes back when someone writes');
    location.hash = '#/inbox';
  });
  main.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-act]'); if (!b) return;
    const act = b.dataset.act;
    if (act === 'take') return busy(b, async () => { await api('POST', `/api/inbox/${id}/take`, {}); toast('It is with you now'); await reload(); });
    if (act === 'reopen') return busy(b, async () => { await api('POST', `/api/inbox/${id}/status`, { status: 'OPEN' }); await reload(); });
    if (act === 'done' || act === 'cancel') {
      const ok = await dialog({ title: act === 'done' ? 'Mark this request done?' : 'Cancel this request?', ok: act === 'done' ? 'Mark done' : 'Cancel request', okClass: act === 'done' ? 'primary' : 'danger', cancel: 'Back',
        body: `<label class="f">${act === 'done' ? 'Note for the others (optional)' : 'Why? (optional)'}<textarea class="input" name="note" rows="3" maxlength="2000"></textarea></label>`,
        onOk: (f) => api('POST', `/api/inbox/${id}/status`, { status: act === 'done' ? 'DONE' : 'CANCELLED', note: f.note.value }) });
      if (ok) { toast(act === 'done' ? 'Marked done — everyone in it is told' : 'Request cancelled'); await reload(); }
      return;
    }
    if (act === 'pass' || act === 'add') {
      const dir = await cmPeople();
      let pk;
      const ok = await dialog({ title: act === 'pass' ? 'Pass this request on' : 'Add people to this conversation', ok: act === 'pass' ? 'Pass on' : 'Add', wide: true,
        body: `<div class="stack"><div class="f"><span>${act === 'pass' ? 'To' : 'Who'}</span><div id="fpk"></div></div>
          ${act === 'pass' ? '<div class="muted small">They see the whole conversation. If you choose one person, it is with them; if you choose a team or a job, anyone there can take it.</div>' : '<div class="muted small">They see the whole conversation.</div>'}
          <label class="f">Note (optional)<textarea class="input" name="note" rows="3" maxlength="2000" placeholder="${act === 'pass' ? 'For example: Procurement, please order 20 tins' : ''}"></textarea></label></div>`,
        onOpen: (f, h) => { pk = peoplePicker($('#fpk', f), dir, { onChange: h.touch }); },
        onOk: (f) => { const to = pk.get(); if (!to.length) throw new Error(tr('Choose who it is for')); return api('POST', `/api/inbox/${id}/forward`, { to, note: f.note.value }); } });
      if (ok) { toast(act === 'pass' ? 'Passed on' : 'Added'); await reload(); }
    }
  });
  // new replies appear by themselves while this conversation is open
  const tick = setInterval(async () => {
    if (!main.isConnected) return clearInterval(tick);
    if (document.hidden || $('.modal-bg')) return;
    try { await reload(true); } catch { /* offline, or no longer in it */ }
  }, 10000);
}

// ───────────────────────── the shared calendar ─────────────────────────
const CAL_COLORS = { red: '#e31937', gold: '#d99a00', green: '#15803d', blue: '#1d4ed8', purple: '#7c3aed', teal: '#0f766e', gray: '#6b7280', request: '#b45309' };
const VIS_LABEL = { PRIVATE: ['lock', 'Only me'], PEOPLE: ['users', 'Shared with chosen people'], EVERYONE: ['globe', 'Everyone'] };
const REPEAT_LABEL = { NONE: 'Does not repeat', DAILY: 'Every day', WEEKLY: 'Every week', MONTHLY: 'Every month', YEARLY: 'Every year' };
const REMIND_LABEL = [['', 'No reminder'], ['0', 'When it starts'], ['5', '5 minutes before'], ['10', '10 minutes before'], ['15', '15 minutes before'], ['30', '30 minutes before'], ['60', '1 hour before'], ['120', '2 hours before'], ['1440', '1 day before']];
const RESP_LABEL = { YES: 'Going', MAYBE: 'Maybe', NO: 'Not going', INVITED: 'Not answered yet' };
// a sales day tag on a calendar entry (src/daytags.js): the kinds of day that are noted beside that day's sales
const DAY_TAG = { HOLIDAY: 'Public holiday', RAMADAN: 'Ramadan', SCHOOL: 'School holiday', SALARY: 'Salary day', EVENT: 'Match or event', WEATHER: 'Weather', OFFER: 'Offer or campaign', OTHER: 'Other' };
const evColor = (i) => CAL_COLORS[i.color] || (i.mine ? CAL_COLORS.red : CAL_COLORS.blue);
const evTime = (i) => (i.all_day ? '<span>All day</span>' : `<span data-noi18n>${i.start.slice(11, 16)}${i.end && i.end.slice(0, 10) === i.start.slice(0, 10) ? '–' + i.end.slice(11, 16) : ''}</span>`);
function evRow(i) {
  if (i.request_id) return `<a class="ev ev-req ${i.done ? 'done' : ''} ${i.late ? 'late' : ''}" href="#/inbox/${i.request_id}" style="--c:${CAL_COLORS.request}"><span class="ev-time">${icon('check')}<span>Request due</span></span><span class="ev-t"><b data-noi18n>${esc(i.title)}</b>${i.done ? '<small>Done</small>' : i.late ? '<small class="bad">Late</small>' : ''}</span></a>`;
  const [vi, vl] = VIS_LABEL[i.visibility] || VIS_LABEL.PRIVATE;
  return `<button type="button" class="ev ${i.my_response === 'NO' ? 'declined' : ''}" data-ev="${i.id}" style="--c:${evColor(i)}"><span class="ev-time">${evTime(i)}</span>
    <span class="ev-t"><b data-noi18n>${esc(i.title)}</b><small>${i.location ? `<span data-noi18n>${esc(i.location)}</span> · ` : ''}${i.mine ? '' : `<span>by</span> <span data-noi18n>${esc(i.owner_name)}</span> · `}<span class="vis" title="${vl}">${icon(vi)}</span>${i.repeat && i.repeat !== 'NONE' ? ` · <span>${REPEAT_LABEL[i.repeat]}</span>` : ''}${DAY_TAG[i.day_tag] ? ` · <span>${DAY_TAG[i.day_tag]}</span>` : ''}${i.my_response ? ` · <span class="resp r-${i.my_response}">${RESP_LABEL[i.my_response] || ''}</span>` : ''}</small></span></button>`;
}
async function CalendarPage(main, _p, query) {
  const today = riyadhToday();
  const phone = window.matchMedia('(max-width: 700px)').matches;
  const view = ['month', 'week', 'list'].includes(query.view) ? query.view : phone ? 'list' : 'month';
  let day = /^\d{4}-\d{2}-\d{2}$/.test(query.day || '') ? query.day : today;
  const who = query.who || 'all';
  let from, to;
  if (view === 'month') { const first = day.slice(0, 8) + '01'; from = addDays(first, -dowOf(first)); to = addDays(from, 41); }
  else if (view === 'week') { from = addDays(day, -dowOf(day)); to = addDays(from, 6); }
  else { from = day; to = addDays(day, 30); }
  const d = await GET('/api/calendar?' + qs({ from, to, who }));
  cm.tagging = d.tagging;
  const link = (o) => '#/calendar?' + qs({ view, day, who, ...o });
  const shift = (n) => {
    if (view === 'month') { const x = new Date(day.slice(0, 8) + '01T00:00:00Z'); x.setUTCMonth(x.getUTCMonth() + n); return x.toISOString().slice(0, 10); }
    return addDays(day, n * (view === 'week' ? 7 : 31));
  };
  const y = day.slice(0, 4), m = Number(day.slice(5, 7)) - 1;
  const title = view === 'month' ? `<span>${MONTHS[m]}</span> <span data-noi18n>${y}</span>`
    : view === 'week' ? `<span data-noi18n>${fmtDate(from)} – ${fmtDate(to)}</span>` : `<span>From</span> <span data-noi18n>${fmtDate(from)}</span>`;
  // what happens on each day (an entry over several days shows on each of them)
  const byDay = new Map();
  for (const i of d.items) {
    const s = i.start.slice(0, 10), e = (i.end || i.start).slice(0, 10);
    for (let k = s, n = 0; k <= e && n < 125; k = addDays(k, 1), n++) { if (k < from || k > to) continue; if (!byDay.has(k)) byDay.set(k, []); byDay.get(k).push(i); }
  }
  main.innerHTML = head('Calendar', 'Your own entries, what others share with you, and requests with a due date.',
    `<button class="btn primary" id="cal-new">${icon('plus')}<span>New entry</span></button>`)
    + `<div class="cal-bar card card-b">
      <div class="row"><a class="btn sm" href="${link({ day: shift(-1) })}" aria-label="Earlier">${icon('chevL')}</a><a class="btn sm" href="${link({ day: today })}">Today</a><a class="btn sm" href="${link({ day: shift(1) })}" aria-label="Later">${icon('chevR')}</a><h2 class="cal-title">${title}</h2></div>
      <div class="row"><div class="seg small">${[['month', 'Month'], ['week', 'Week'], ['list', 'List']].map(([k, l]) => `<a class="${k === view ? 'on' : ''}" href="${link({ view: k })}">${l}</a>`).join('')}</div>
        <select class="input" id="cal-who" aria-label="Whose calendar"><option value="all">Everything I can see</option><option value="mine" ${who === 'mine' ? 'selected' : ''}>Only mine</option>
          <optgroup label="${esc(tr('What I can see from…'))}">${d.people.filter((p) => p.id !== state.me.id).map((p) => `<option value="${p.id}" ${String(p.id) === String(who) ? 'selected' : ''} data-noi18n>${esc(p.name)} — ${esc(tr(p.job))}</option>`).join('')}</optgroup></select></div></div>
    <div class="cal-layout view-${view}"><div class="cal-main"></div><aside class="card day-panel" id="dp"></aside></div>`;
  const cm0 = $('.cal-main', main);
  if (view === 'month') {
    let cells = '';
    for (let k = 0; k < 42; k++) {
      const dd = addDays(from, k), list = byDay.get(dd) || [];
      cells += `<div class="mc-day ${dd.slice(5, 7) !== day.slice(5, 7) ? 'out' : ''} ${dd === today ? 'today' : ''} ${dd === day ? 'sel' : ''}" data-day="${dd}" tabindex="0">
        <div class="mc-n"><span data-noi18n>${Number(dd.slice(8))}</span><button type="button" class="mc-add" data-add="${dd}" aria-label="New entry on this day" title="New entry on this day">${icon('plus')}</button></div>
        ${list.slice(0, 3).map((i) => `<span class="mc-chip ${i.request_id ? 'req' : ''} ${i.done || i.my_response === 'NO' ? 'done' : ''}" style="--c:${i.request_id ? CAL_COLORS.request : evColor(i)}" ${i.request_id ? `data-req="${i.request_id}"` : `data-ev="${i.id}"`}>${i.all_day || i.request_id ? '' : `<b data-noi18n>${i.start.slice(11, 16)}</b> `}<span data-noi18n>${esc(i.title)}</span></span>`).join('')}
        ${list.length > 3 ? `<span class="mc-more"><span data-noi18n>+${list.length - 3}</span> <span>more</span></span>` : ''}</div>`;
    }
    cm0.innerHTML = `<div class="mc card"><div class="mc-dow">${DOW.map((w) => `<span>${w}</span>`).join('')}</div><div class="mc-grid">${cells}</div></div>`;
  } else if (view === 'week') {
    cm0.innerHTML = `<div class="wk">${Array.from({ length: 7 }, (_, k) => addDays(from, k)).map((dd) => `<div class="wk-day card ${dd === today ? 'today' : ''}" data-day="${dd}">
      <div class="wk-h"><span>${DOW[dowOf(dd)]}</span> <b data-noi18n>${Number(dd.slice(8))}</b><button type="button" class="mc-add" data-add="${dd}" aria-label="New entry on this day">${icon('plus')}</button></div>
      <div class="wk-list">${(byDay.get(dd) || []).map(evRow).join('') || '<span class="muted small">—</span>'}</div></div>`).join('')}</div>`;
  } else {
    const days = [...byDay.keys()].sort();
    cm0.innerHTML = days.length ? `<div class="agenda">${days.map((dd) => `<div class="ag-day ${dd === today ? 'today' : ''}"><div class="ag-h">${dayWord(dd)}${dd === today || dd === addDays(today, 1) || dd === addDays(today, -1) ? ` <span class="muted" data-noi18n>${fmtDate(dd)}</span>` : ''}</div><div class="ag-list card">${byDay.get(dd).map(evRow).join('')}</div></div>`).join('')}</div>`
      : `<div class="card empty big">${icon('cal')}<b>Nothing in these days</b><div>Add an entry with New entry, or look further ahead.</div></div>`;
  }
  const drawDay = () => {
    const list = byDay.get(day) || [];
    $('#dp', main).innerHTML = `<div class="card-h"><h3>${dayWord(day)}</h3><button class="btn sm" data-add="${day}">${icon('plus')}<span>Add</span></button></div>
      <div class="dp-list">${list.map(evRow).join('') || `<div class="empty">${icon('cal')}<div>Nothing on this day</div></div>`}</div>`;
    $$('.mc-day', main).forEach((c) => c.classList.toggle('sel', c.dataset.day === day));
  };
  drawDay();
  $('#cal-who', main).onchange = (e) => { location.hash = link({ who: e.target.value }); };
  $('#cal-new', main).onclick = () => calForm(null, view === 'list' ? today : day);
  main.addEventListener('click', (e) => {
    const add = e.target.closest('[data-add]'); if (add) { e.stopPropagation(); return calForm(null, add.dataset.add); }
    const ev = e.target.closest('[data-ev]'); if (ev) { e.stopPropagation(); return calView(Number(ev.dataset.ev)); }
    const rq = e.target.closest('[data-req]'); if (rq) { location.hash = `#/inbox/${rq.dataset.req}`; return; }
    const cell = e.target.closest('.mc-day[data-day]');
    if (cell) { day = cell.dataset.day; history.replaceState(null, '', link({})); drawDay(); if (phone) $('#dp', main).scrollIntoView({ behavior: 'smooth', block: 'start' }); }
  });
  main.addEventListener('dblclick', (e) => { const cell = e.target.closest('.mc-day[data-day]'); if (cell && !e.target.closest('[data-ev],[data-req]')) calForm(null, cell.dataset.day); });
  main.addEventListener('keydown', (e) => { const cell = e.target.closest('.mc-day[data-day]'); if (cell && e.key === 'Enter') { day = cell.dataset.day; drawDay(); } });
  if (/^\d+$/.test(query.open || '')) calView(Number(query.open));
}
async function calView(eid) {
  let r;
  try { r = await GET(`/api/calendar/${eid}`); } catch (x) { return toast(x.message, true); }
  const e = r.event, inv = r.invites, me = state.me.id;
  const [vi, vl] = VIS_LABEL[e.visibility];
  const when = e.all_day ? `${longDay(e.starts_at.slice(0, 10))}${e.ends_at.slice(0, 10) !== e.starts_at.slice(0, 10) ? ` – ${longDay(e.ends_at.slice(0, 10))}` : ''} · <span>All day</span>`
    : `${longDay(e.starts_at.slice(0, 10))} · <span data-noi18n>${e.starts_at.slice(11)}–${e.ends_at.slice(0, 10) !== e.starts_at.slice(0, 10) ? fmtDate(e.ends_at.slice(0, 10)) + ' ' : ''}${e.ends_at.slice(11)}</span>`;
  const invited = inv.find((x) => x.user_id === me);
  const body = `<div class="ev-view" style="--c:${CAL_COLORS[e.color] || CAL_COLORS.red}">
    <div class="evv-row">${icon('clock')}<span>${when}${e.repeat !== 'NONE' ? ` · <span>${REPEAT_LABEL[e.repeat]}</span>${e.repeat_until ? ` <span>until</span> <span data-noi18n>${fmtDate(e.repeat_until)}</span>` : ''}` : ''}</span></div>
    ${e.location ? `<div class="evv-row">${icon('home')}<span data-noi18n>${esc(e.location)}</span></div>` : ''}
    <div class="evv-row">${icon(vi)}<span>${vl}</span>${e.share_label ? ` <span class="muted">(<span data-noi18n>${esc(e.share_label)}</span>)</span>` : ''}</div>
    ${DAY_TAG[e.day_tag] ? `<div class="evv-row">${icon('tag')}<span><span>Sales day tag</span>: <span>${DAY_TAG[e.day_tag]}</span> · ${e.tag_branch ? `<span data-noi18n>${esc((LANG === 'ar' && e.tag_branch_ar) || e.tag_branch_en || e.tag_branch)}</span>` : '<span>Every branch</span>'}</span></div>` : ''}
    <div class="evv-row">${icon('user')}<span><span>Made by</span> <b data-noi18n>${esc(e.owner_name)}</b></span></div>
    ${e.remind_minutes != null ? `<div class="evv-row">${icon('bell')}<span>${(REMIND_LABEL.find(([v]) => v === String(e.remind_minutes)) || [, ''])[1]}</span></div>` : ''}
    ${e.notes ? `<div class="evv-notes">${richText(e.notes)}</div>` : ''}
    ${inv.length ? `<div class="k">Invited</div><div class="people">${inv.map((x) => `<span class="person">${avatar(x.name, 'sm')}<span><b data-noi18n>${esc(x.name)}</b><small class="resp r-${x.response}">${RESP_LABEL[x.response]}</small></span></span>`).join('')}</div>` : ''}
    ${invited ? `<div class="k">Are you going?</div><div class="seg small resp-seg">${['YES', 'MAYBE', 'NO'].map((k) => `<button type="button" class="${invited.response === k ? 'on' : ''}" data-resp="${k}">${RESP_LABEL[k]}</button>`).join('')}</div>` : ''}</div>`;
  const choice = await dialog({ title: e.title, rawTitle: true, body, ok: e.can_edit ? 'Change' : null, okClass: '', cancel: 'Close',
    extra: `${e.can_edit ? `<button type="button" class="btn ghost danger" data-del>${icon('x')}<span>Remove</span></button>` : ''}<a class="btn ghost" href="#/inbox/new?${qs({ to: e.owner_id !== me ? 'u' + e.owner_id : '', subject: e.title })}">${icon('chat')}<span>Message</span></a>`,
    onOpen: (f, h) => {
      f.addEventListener('click', async (ev) => {
        const r1 = ev.target.closest('[data-resp]');
        if (r1) return busy(r1, async () => { await api('POST', `/api/calendar/${eid}/respond`, { response: r1.dataset.resp }); $$('[data-resp]', f).forEach((b) => b.classList.toggle('on', b === r1)); toast('Answer sent'); cm.calDirty = true; });
        if (ev.target.closest('[data-del]')) {
          if (!window.confirm(tr(inv.length ? 'Remove this entry? The people invited are told it is cancelled.' : 'Remove this entry?'))) return;
          await busy(ev.target.closest('[data-del]'), async () => { await api('POST', `/api/calendar/${eid}/delete`, {}); toast('Removed'); h.close('deleted'); });
        }
        if (ev.target.closest('a[href]')) h.close(null);
      });
    },
    onOk: () => 'edit' });
  if (choice === 'edit') return calForm(r);
  if (choice === 'deleted' || cm.calDirty) { cm.calDirty = false; router(); }
}
async function calForm(existing, dayStr) {
  const dir = await cmPeople();
  const e = existing?.event;
  const now = new Date(Date.now() + 3 * 3600e3);
  const nextHour = String(Math.min(23, now.getUTCHours() + 1)).padStart(2, '0') + ':00';
  const d0 = e ? e.starts_at.slice(0, 10) : dayStr || riyadhToday();
  const t0 = e ? e.starts_at.slice(11, 16) : (d0 === riyadhToday() ? nextHour : '09:00');
  const t1 = e ? e.ends_at.slice(11, 16) : String(Math.min(23, Number(t0.slice(0, 2)) + 1)).padStart(2, '0') + (t0.slice(0, 2) === '23' ? ':59' : ':00');
  const d1 = e ? e.ends_at.slice(0, 10) : d0;
  const vis = e?.visibility || 'PRIVATE';
  const tg = (existing ? existing.tagging : cm.tagging) || {};   // who may tag a day for sales: the administrator and marketing
  let pk;
  const body = `<div class="stack ev-form">
    <label class="f">Title<input class="input" name="title" maxlength="150" required value="${esc(e?.title || '')}" placeholder="For example: Monthly stock count"></label>
    <label class="switch"><input type="checkbox" name="all_day" ${e?.all_day ? 'checked' : ''}><span></span><b>All day</b></label>
    <div class="form-grid"><div class="f"><span>Starts</span><div class="row nowrap"><input class="input" type="date" name="d0" required value="${d0}"><input class="input t-only" type="time" name="t0" value="${t0}"></div></div>
      <div class="f"><span>Ends</span><div class="row nowrap"><input class="input" type="date" name="d1" required value="${d1}"><input class="input t-only" type="time" name="t1" value="${t1}"></div></div></div>
    <label class="f">Where (optional)<input class="input" name="location" maxlength="150" value="${esc(e?.location || '')}"></label>
    <div class="f"><span>Who can see it</span><div class="seg small" id="vis">${Object.entries(VIS_LABEL).map(([k, [ic, l]]) => `<button type="button" class="${k === vis ? 'on' : ''}" data-vis="${k}">${icon(ic)}<span>${k === 'PEOPLE' ? 'Chosen people' : l}</span></button>`).join('')}</div>
      <small class="muted" id="vis-hint"></small><div id="share" class="share"></div></div>
    ${tg.can ? `<div class="form-grid"><label class="f">Sales day tag<select class="input" name="day_tag">${opt('', 'No tag', e?.day_tag || '')}${tg.kinds.map((k) => opt(k, DAY_TAG[k], e?.day_tag || '')).join('')}</select></label>
      <label class="f tag-only">Branch<select class="input" name="tag_branch"><option value="">Every branch</option>${e?.tag_branch && !tg.branches.some((b) => String(b.lw_id) === String(e.tag_branch)) ? `<option value="${esc(e.tag_branch)}" selected data-noi18n>${esc((LANG === 'ar' && e.tag_branch_ar) || e.tag_branch_en || e.tag_branch)}</option>` : ''}${tg.branches.map((b) => `<option value="${esc(b.lw_id)}" ${String(b.lw_id) === String(e?.tag_branch || '') ? 'selected' : ''} data-noi18n>${esc((LANG === 'ar' && b.name_ar) || b.name_en || b.lw_id)}</option>`).join('')}</select></label></div>
      <small class="muted">A tagged day is marked beside that day’s sales, in sales alerts and in the Offer check. It is always all day and for everyone.</small>` : ''}
    <div class="form-grid"><label class="f">Repeats<select class="input" name="repeat">${Object.entries(REPEAT_LABEL).map(([k, l]) => opt(k, l, e?.repeat || 'NONE')).join('')}</select></label>
      <label class="f rep-only">Until (optional)<input class="input" type="date" name="repeat_until" value="${esc(e?.repeat_until || '')}"></label></div>
    <div class="form-grid"><label class="f">Reminder<select class="input" name="remind">${REMIND_LABEL.map(([v, l]) => opt(v, l, e ? (e.remind_minutes == null ? '' : String(e.remind_minutes)) : '30')).join('')}</select></label>
      <div class="f"><span>Colour</span><div class="swatches">${Object.entries(CAL_COLORS).filter(([k]) => k !== 'request').map(([k, c]) => `<label class="sw" style="--c:${c}" title="${k}"><input type="radio" name="color" value="${k}" ${(e?.color || 'red') === k ? 'checked' : ''}><span></span></label>`).join('')}</div></div></div>
    <label class="f">Notes (optional)<textarea class="input" name="notes" rows="3" maxlength="2000">${esc(e?.notes || '')}</textarea></label></div>`;
  let visNow = vis, held = null;   // held: All day and Who can see it as they were before a sales day tag was chosen
  const r = await dialog({ title: e ? 'Change calendar entry' : 'New calendar entry', ok: 'Save', wide: true, body,
    onOpen: (f, h) => {
      const sync = () => {
        const tagged = !!(tg.can && f.day_tag.value);
        // a tagged day is all day and for everyone: both controls show it and are locked; taking the tag off gives back what they were
        if (tagged && !held) { held = { all_day: f.all_day.checked, vis: visNow }; f.all_day.checked = true; visNow = 'EVERYONE'; }
        else if (!tagged && held) { f.all_day.checked = held.all_day; visNow = held.vis; held = null; }
        if (tg.can) { f.all_day.disabled = tagged; $$('[data-vis]', f).forEach((x) => { x.disabled = tagged; x.classList.toggle('on', x.dataset.vis === visNow); }); }
        $$('.tag-only', f).forEach((x) => { x.hidden = !tagged; });
        const ad = f.all_day.checked;
        $$('.t-only', f).forEach((x) => { x.hidden = ad; });
        $$('.rep-only', f).forEach((x) => { x.hidden = f.repeat.value === 'NONE'; });
        if (!e && ad && ['5', '10', '15', '30', '60', '120'].includes(f.remind.value)) f.remind.value = '1440';
        if (!e && !ad && f.remind.value === '1440') f.remind.value = '30';
        $('#share', f).hidden = visNow !== 'PEOPLE';
        $('#vis-hint', f).textContent = tr({ PRIVATE: 'Only you see it.', PEOPLE: 'The people you choose see it and are asked if they are coming.', EVERYONE: 'Everyone who uses the system sees it — for company events and holidays.' }[visNow]);
      };
      pk = peoplePicker($('#share', f), dir, { initial: (existing?.invites || []).map((x) => 'u' + x.user_id), placeholder: 'Who should see it? Names, jobs or teams', onChange: h.touch });
      f.addEventListener('change', sync);
      f.d0.addEventListener('change', () => { if (f.d1.value < f.d0.value) f.d1.value = f.d0.value; });
      f.addEventListener('click', (ev) => { const b = ev.target.closest('[data-vis]'); if (b) { visNow = b.dataset.vis; $$('[data-vis]', f).forEach((x) => x.classList.toggle('on', x === b)); h.touch(); sync(); } });
      sync();
    },
    onOk: async (f) => {
      const ad = f.all_day.checked;
      const b = { title: f.title.value, all_day: ad, starts_at: ad ? f.d0.value : `${f.d0.value}T${f.t0.value || '00:00'}`, ends_at: ad ? f.d1.value : `${f.d1.value}T${f.t1.value || f.t0.value || '00:00'}`,
        location: f.location.value, notes: f.notes.value, visibility: visNow, share: visNow === 'PEOPLE' ? pk.get() : [], repeat: f.repeat.value, repeat_until: f.repeat.value === 'NONE' ? null : f.repeat_until.value || null,
        remind_minutes: f.remind.value, color: f.color.value, ...(tg.can ? { day_tag: f.day_tag.value, tag_branch: f.day_tag.value ? f.tag_branch.value : '' } : {}) };
      if (!b.title.trim()) throw new Error(tr('Title is required'));
      return e ? api('PUT', `/api/calendar/${e.id}`, b) : api('POST', '/api/calendar', b);
    } });
  if (r) { toast(e ? 'Saved — the people invited are told if the time changed' : 'Added to the calendar'); router(); }
}

// ───────────────────────── my notification settings ─────────────────────────
const KIND_SAY = { PAYMENT: 'Payments waiting too long', MESSAGE: 'Messages to me', REQUEST: 'Requests to me, and news about requests I am in', CALENDAR: 'Calendar invitations and reminders', DIGEST: 'A morning summary of what is waiting for me' };
async function MyNotifications(main) {
  const [c, n] = await Promise.all([GET('/api/me/contact'), GET('/api/notifications')]);
  applyCounts(n);
  main.innerHTML = head('My notifications', 'How you hear about messages, requests and calendar reminders. Only you can change this.')
    + `<div class="grid2"><form class="card" id="waf">
      <div class="card-h"><h3>WhatsApp</h3>${c.whatsapp_ready ? '<span class="badge b-DONE">Connected</span>' : '<span class="badge">Not connected yet</span>'}</div>
      <div class="card-b stack">
        ${c.whatsapp_ready ? '' : '<div class="note warn">The company’s WhatsApp is not connected yet — the administrator does that once. You can save your number now; messages start when it is connected.</div>'}
        <label class="f">My mobile number<input class="input" name="phone" inputmode="tel" autocomplete="tel" value="${esc(c.phone ? '+' + c.phone : '')}" placeholder="05XXXXXXXX" data-noi18n></label>
        <label class="switch"><input type="checkbox" name="wa_on" ${c.wa_on ? 'checked' : ''}><span></span><b>Send me notifications on WhatsApp</b></label>
        <fieldset class="kinds"><legend>What to send</legend>${c.kinds_all.map((k) => `<label class="chk"><input type="checkbox" name="kind" value="${k}" ${c.kinds.includes(k) ? 'checked' : ''}> <span>${KIND_SAY[k] || k}</span></label>`).join('')}</fieldset>
        <div class="muted small">Your number is only used to send you these notifications. Other people cannot see it; the administrator sees only its first and last digits. Reply to a WhatsApp message to answer the conversation it came from.</div>
        <div class="row"><button class="btn primary">Save</button></div></div></form>
      <form class="card" id="emf"><div class="card-h"><h3>E-mail</h3></div>
        <div class="card-b stack">
          <label class="f">My e-mail address<input class="input" name="email" type="email" autocomplete="email" value="${esc(c.email || '')}" placeholder="name@company.com" data-noi18n></label>
          <div class="muted small">Payment reminders that stay unanswered are e-mailed here (to accountants and the CFO after a day, to the administrator and the General Manager after two). Nothing else is sent to this address.</div>
          <div class="row"><button class="btn primary">Save</button></div></div></form>
      <div class="card"><div class="card-h"><h3>In the app</h3><button class="btn sm" id="allread">Mark all as read</button></div>
        <div class="card-b muted small">Everything also shows under the bell <span style="display:inline-block;width:1.2em;height:1.2em;vertical-align:-.25em">${icon('bell')}</span> at the top. The newest are first.</div>
        <div class="nt-list">${n.notifications.map(ntRow).join('') || '<div class="empty">Nothing yet</div>'}</div></div></div>`;
  const f = $('#waf', main);
  f.addEventListener('input', () => { state.dirty = true; });
  f.onsubmit = (e) => {
    e.preventDefault();
    busy($('button.primary', f), async () => {
      const r = await api('PUT', '/api/me/contact', { phone: f.phone.value, wa_on: f.wa_on.checked, kinds: $$('[name=kind]:checked', f).map((x) => x.value) });
      state.dirty = false;
      f.phone.value = r.phone ? '+' + r.phone : '';
      toast(r.wa_on ? 'Saved — WhatsApp notifications are on' : 'Saved');
    });
  };
  const ef = $('#emf', main);
  ef.addEventListener('input', () => { state.dirty = true; });
  ef.onsubmit = (e) => {
    e.preventDefault();
    busy($('button.primary', ef), async () => { await api('PUT', '/api/me/contact', { email: ef.email.value }); state.dirty = false; toast('Saved'); });
  };
  $('#allread', main).onclick = (e) => busy(e.currentTarget, async () => { applyCounts(await api('POST', '/api/notifications/read', { all: true })); router(); });
  main.addEventListener('click', (e) => { const a = e.target.closest('[data-nid]'); if (a) api('POST', '/api/notifications/read', { id: Number(a.dataset.nid) }).then(applyCounts).catch(() => {}); });
}

// ───────────────────────── administrator: teams ─────────────────────────
async function AdminTeams(main) {
  const d = await GET('/api/teams');
  main.innerHTML = head('Teams', 'A team is a group people can send a request to — for example “Procurement”. Anyone in the team can take it, and everyone in it sees it.', `<button class="btn primary" id="tnew">${icon('plus')}<span>New team</span></button>`)
    + (d.teams.length ? `<div class="team-grid">${d.teams.map((t) => `<div class="card team-card ${t.active ? '' : 'off'}"><div class="card-h"><h3 data-noi18n>${esc(t.name)}</h3>${t.active ? '' : '<span class="badge">Not in use</span>'}<button class="btn sm" data-edit="${t.id}">Change</button></div>
      <div class="card-b">${t.note ? `<div class="muted" data-noi18n>${esc(t.note)}</div>` : ''}<div class="people">${t.members.map((m) => `<span class="person">${avatar(m.name, 'sm')}<b data-noi18n>${esc(m.name)}</b></span>`).join('') || '<span class="muted">Nobody yet</span>'}</div></div></div>`).join('')}</div>`
      : `<div class="card empty big">${icon('users')}<b>No teams yet</b><div>Make one for each group people often ask things of — Procurement, Quality, IT…</div></div>`);
  const edit = async (t) => {
    const r = await dialog({ title: t ? 'Change team' : 'New team', wide: true, ok: 'Save',
      body: `<div class="stack"><label class="f">Team name<input class="input" name="name" maxlength="80" required value="${esc(t?.name || '')}" placeholder="For example: Procurement"></label>
        <label class="f">What they do (optional)<input class="input" name="note" maxlength="300" value="${esc(t?.note || '')}"></label>
        <div class="f"><span>People in the team</span><input class="input" type="search" id="tsearch" placeholder="Find a person"><div class="member-list">${d.people.map((p) => `<label class="chk mem"><input type="checkbox" name="m" value="${p.id}" ${t?.members.some((m) => m.user_id === p.id) ? 'checked' : ''}> ${avatar(p.name, 'xs')}<b data-noi18n>${esc(p.name)}</b> <small class="muted">${esc(p.job)}${p.branch_name ? ` · <span data-noi18n>${esc(p.branch_name)}</span>` : ''}</small></label>`).join('')}</div></div>
        ${t ? `<label class="switch"><input type="checkbox" name="active" ${t.active ? 'checked' : ''}><span></span><b>In use</b></label>` : ''}</div>`,
      onOpen: (f) => { $('#tsearch', f).addEventListener('input', (e) => { const q = e.target.value.trim().toLowerCase(); $$('.mem', f).forEach((l) => { l.hidden = q && !l.textContent.toLowerCase().includes(q); }); }); },
      onOk: (f) => { const body = { name: f.name.value, note: f.note.value, members: $$('[name=m]:checked', f).map((x) => Number(x.value)), active: t ? f.active.checked : true }; return t ? api('PUT', `/api/teams/${t.id}`, body) : api('POST', '/api/teams', body); } });
    if (r) { cmDir = null; toast('Team saved'); router(); }
  };
  $('#tnew', main).onclick = () => edit(null);
  main.addEventListener('click', (e) => { const b = e.target.closest('[data-edit]'); if (b) edit(d.teams.find((t) => t.id === Number(b.dataset.edit))); });
}

// ───────────────────────── administrator: WhatsApp ─────────────────────────
// The steps are written whole in each language (they are too long to translate piece by piece).
function waSteps(template) {
  const tpl = `<code dir="ltr">${esc(template)}</code>`, hook = `<code dir="ltr">${esc(location.origin)}/api/whatsapp/webhook</code>`, body = '<code dir="ltr">SpicyMeal: {{1}}</code>';
  const en = [
    'Open a <b>Meta Business</b> account and a <b>WhatsApp Business</b> account for the company, with the phone number the company will send from. That number cannot also be used in the normal WhatsApp app.',
    'In <b>Meta for Developers</b>, create an app of type Business and add <b>WhatsApp</b> to it. Copy the <b>Phone number ID</b>.',
    'Create a <b>permanent access token</b> (a system user with the WhatsApp messaging permission). Copy the app’s <b>App secret</b>. Make up a long random word to use as the verify token.',
    `Create a <b>message template</b> named ${tpl}, category <b>Utility</b>, in the language chosen above, with this text: ${body}. Wait until Meta approves it.`,
    `Under <b>Webhooks</b>, set the callback address to ${hook}, the verify token to your random word, and subscribe to <b>messages</b>.`,
    'Give the four keys to whoever looks after the server. After the restart, switch WhatsApp on here and press <b>Send me a test message</b> (add your own number under My notifications first).'];
  const ar = [
    'افتح حساب <b>Meta Business</b> وحساب <b>WhatsApp Business</b> للشركة، برقم الهاتف الذي سترسل منه الشركة. لا يمكن استخدام هذا الرقم أيضًا في تطبيق واتساب العادي.',
    'في <b>Meta for Developers</b> أنشئ تطبيقًا من نوع Business وأضف إليه <b>WhatsApp</b>. انسخ <b>Phone number ID</b> (معرّف رقم الهاتف).',
    'أنشئ <b>رمز وصول دائمًا</b> (مستخدم نظام لديه صلاحية إرسال رسائل واتساب). انسخ <b>App secret</b> (السر الخاص بالتطبيق). اختر كلمة عشوائية طويلة لتكون رمز التحقق.',
    `أنشئ <b>قالب رسالة</b> باسم ${tpl} من فئة <b>Utility</b>، باللغة المختارة أعلاه، بهذا النص: ${body}. انتظر حتى توافق Meta عليه.`,
    `في <b>Webhooks</b> اجعل عنوان الاستدعاء ${hook}، ورمز التحقق كلمتك العشوائية، واشترك في <b>messages</b>.`,
    'أعطِ المفاتيح الأربعة للشخص المسؤول عن الخادم. بعد إعادة التشغيل، فعّل واتساب هنا واضغط <b>أرسل لي رسالة تجريبية</b> (أضف رقمك أولًا في «إشعاراتي»).'];
  return `<ol class="steps" data-noi18n>${(LANG === 'ar' ? ar : en).map((x) => `<li>${x}</li>`).join('')}</ol>`;
}
// the wording of the quotation template: the same text as in src/quotes.js, with the three slots
const WA_QUOTE_TEXT = {
  ar: 'السلام عليكم، معكم {{1}}.\nنحتاج عرض سعر بشكل عاجل للأصناف التالية: {{2}}.\nيرجى الرد على هذه الرسالة بالسعر وموعد التوريد. رقم الطلب {{3}}، وشكرًا لكم.',
  en: 'Hello, this is {{1}}.\nWe urgently need a quotation for these items: {{2}}.\nPlease reply to this message with your price and delivery time. Request number {{3}}, thank you.',
};
async function AdminWhatsApp(main) {
  const s = await GET('/api/whatsapp');
  const k = s.keys, st = s.settings;
  const key = (ok, name, what) => `<li class="${ok ? 'ok' : 'miss'}"><span class="ck">${icon(ok ? 'check' : 'x')}</span><span><code data-noi18n>${name}</code> — <span>${what}</span></span></li>`;
  const stat = (k2, l) => `<div class="tile card"><div class="v">${s.stats[k2] || 0}</div><div class="l">${l}</div></div>`;
  main.innerHTML = head('WhatsApp', 'Notifications and reminders on WhatsApp, and replies from WhatsApp straight into the conversation.', s.ready ? `<button class="btn" id="watest">${icon('send')}<span>Send me a test message</span></button>` : '')
    + `<div class="stack"><div class="note ${s.ready ? 'ok' : 'warn'}">${s.ready ? 'WhatsApp is connected and switched on. People who added their number under My notifications get messages.' : 'WhatsApp is not working yet. Below is what is missing.'}</div>
    <div class="grid2"><div class="card"><div class="card-h"><h3>1. Keys on the server</h3></div><div class="card-b stack">
        <ul class="checklist">${key(k.token, 'WHATSAPP_TOKEN', 'access token from Meta')}${key(k.phone_id, 'WHATSAPP_PHONE_NUMBER_ID', 'the number messages are sent from')}${key(k.app_secret, 'WHATSAPP_APP_SECRET', 'lets the system trust replies')}${key(k.verify_token, 'WHATSAPP_VERIFY_TOKEN', 'a password you choose for the reply address')}</ul>
        <div class="muted small">For safety these keys are never typed into this screen or kept in the database. Whoever looks after the server adds them to its settings, then restarts it.</div></div></div>
      <form class="card" id="waset"><div class="card-h"><h3>2. Settings</h3></div><div class="card-b stack">
        <label class="switch"><input type="checkbox" name="enabled" ${st.enabled ? 'checked' : ''}><span></span><b>Switched on</b></label>
        <div class="form-grid"><label class="f">Message template name<input class="input" name="template" value="${esc(st.template)}" data-noi18n></label>
        <label class="f">Template language<select class="input" name="lang">${[['ar', 'Arabic'], ['en', 'English'], ['en_US', 'English (US)']].map(([v, l]) => opt(v, l, st.lang)).join('')}</select></label>
        <label class="f">Morning summary at<select class="input" name="digest_hour">${Array.from({ length: 24 }, (_, h) => String(h).padStart(2, '0') + ':00').map((h) => opt(h, h, st.digest_hour)).join('')}</select></label></div>
        <div class="row"><button class="btn primary">Save</button></div></div></form></div>
    <div class="tiles">${stat('SENT', 'Sent')}${stat('QUEUED', 'Waiting to go')}${stat('FAILED', 'Could not send')}${stat('SKIPPED', 'Too old, not sent')}</div>
    <form class="card" id="waq"><div class="card-h"><h3>Quotation requests to suppliers</h3>${s.quotes_ready.warehouse && s.quotes_ready.factory ? '<span class="badge b-DONE">Connected</span>' : '<span class="badge">Not connected yet</span>'}</div><div class="card-b stack">
        <div class="muted">When a warehouse or factory manager presses Send on a quotation request, the supplier gets this message. While this is off, managers send the same text from their own phone.</div>
        <label class="switch"><input type="checkbox" name="quotes_on" ${st.quotes_on ? 'checked' : ''}><span></span><b>Send quotation requests from the company WhatsApp</b></label>
        <div class="form-grid"><label class="f">Message template name<input class="input" name="quote_template" value="${esc(st.quote_template)}" data-noi18n></label>
        <label class="f">Language of the message<select class="input" name="quote_lang">${[['ar', 'Arabic'], ['en', 'English']].map(([v, l]) => opt(v, l, st.quote_lang)).join('')}</select></label></div>
        <div><div class="k">Text to paste in Meta for this template (category Utility)</div><pre class="note" data-noi18n dir="auto" style="white-space:pre-wrap;font:inherit;margin:6px 0 0">${esc(WA_QUOTE_TEXT[st.quote_lang] || WA_QUOTE_TEXT.ar)}</pre></div>
        <ul class="checklist">${key(k.phone_id, 'WHATSAPP_PHONE_NUMBER_ID', 'the company number, used for both unless they have their own')}</ul>
        <div class="muted small">${[[s.own_numbers.warehouse, 'WHATSAPP_PHONE_NUMBER_ID_WAREHOUSE', 'optional: a number only for the warehouse'], [s.own_numbers.factory, 'WHATSAPP_PHONE_NUMBER_ID_FACTORY', 'optional: a number only for the factory']].map(([ok, name, what]) => `<div><code data-noi18n>${name}</code> — <span>${what}</span>${ok ? ' · <b>Added</b>' : ''}</div>`).join('')}</div>
        <div class="row"><button class="btn primary">Save</button></div></div></form>
    <div class="card"><div class="card-h"><h3>How to connect it (done once)</h3></div><div class="card-b">${waSteps(st.template)}
      <div class="note">Meta charges the company per conversation it starts. Messages only go to people who switched WhatsApp on for themselves.</div></div></div>
    <div class="grid2"><div class="card"><div class="card-h"><h3>People who switched it on</h3><span class="badge">${s.people.length}</span></div>
      <div class="card-b">${s.people.map((p) => `<div class="person">${avatar(p.name, 'sm')}<b data-noi18n>${esc(p.name)}</b> <span class="muted code">${esc(p.phone)}</span></div>`).join('') || '<div class="muted">Nobody yet</div>'}</div></div>
      <div class="card"><div class="card-h"><h3>Last messages</h3></div><div class="tbl-wrap"><table class="t"><thead><tr><th>When</th><th>To</th><th>Status</th><th>Delivery</th></tr></thead><tbody>
        ${s.recent.map((r) => `<tr><td data-noi18n>${fmtTime(r.created_at)}</td><td><span data-noi18n>${esc(r.name)}</span> <span class="muted code">${esc(r.phone)}</span></td><td><span class="badge b-WA-${esc(r.status)}">${esc({ SENT: 'Sent', QUEUED: 'Waiting', FAILED: 'Failed', SKIPPED: 'Not sent' }[r.status] || r.status)}</span>${r.last_error ? `<div class="small muted" data-noi18n>${esc(r.last_error)}</div>` : ''}</td><td>${esc({ sent: 'Sent', delivered: 'Delivered', read: 'Read', failed: 'Failed' }[r.delivery] || '—')}</td></tr>`).join('') || '<tr><td colspan="4" class="empty">Nothing sent yet</td></tr>'}</tbody></table></div></div></div></div>`;
  const f = $('#waset', main);
  f.onsubmit = (e) => { e.preventDefault(); busy($('button.primary', f), async () => { await api('PUT', '/api/whatsapp', { enabled: f.enabled.checked, template: f.template.value.trim(), lang: f.lang.value, digest_hour: f.digest_hour.value }); toast('Saved'); router(); }); };
  const fq = $('#waq', main);
  fq.onsubmit = (e) => { e.preventDefault(); busy($('button.primary', fq), async () => { await api('PUT', '/api/whatsapp', { quotes_on: fq.quotes_on.checked, quote_template: fq.quote_template.value.trim(), quote_lang: fq.quote_lang.value }); toast('Saved'); router(); }); };
  $('#watest', main)?.addEventListener('click', (e) => busy(e.currentTarget, async () => { const r = await api('POST', '/api/whatsapp/test', {}); toast(r.recent[0]?.status === 'SENT' ? 'Test message sent — check your WhatsApp' : 'Could not send — see Last messages', r.recent[0]?.status !== 'SENT'); router(); }));
}
