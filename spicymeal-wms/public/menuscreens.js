'use strict';
/* SpicyMeal ERP — Menu screens. Administrator and Marketing; a branch account looks at its own screens.
   The TV screens in each branch that show the menu: their logins, what each one plays and when,
   the playlists, and the pictures and videos they play. A TV runs the ERP app and is linked to its screen by a code;
   a TV without the app opens screen.html and signs in with the screen's login. */

const MS_TABS = [['screens', 'Screens'], ['playlists', 'Playlists'], ['files', 'Pictures & videos']];
const MS_DAYS = [['0', 'Sun'], ['1', 'Mon'], ['2', 'Tue'], ['3', 'Wed'], ['4', 'Thu'], ['5', 'Fri'], ['6', 'Sat']];
const MS_ROTATE = { 0: 'Not turned', 90: 'Turned right (portrait)', 180: 'Upside down', 270: 'Turned left (portrait)' };
const msMB = (b) => `${(Number(b || 0) / 1048576).toLocaleString('en-US', { maximumFractionDigits: 1 })} MB`;
const msDays = (d) => (d === '0123456' ? 'Every day' : MS_DAYS.filter(([k]) => String(d).includes(k)).map(([, l]) => l).join(', '));
const msScreenName = (s) => `${esc(s.branch_name)} · <span>Screen</span> ${s.slot}${s.name ? ` · ${esc(s.name)}` : ''}`;

// Pictures and videos are kept in parts; small files open straight from their address, larger ones are put together here.
const msBlobs = new Map();
async function msFileUrl(m) {
  if (m.parts === 1) return `/api/screen/media/${m.file_key}/0`;
  if (msBlobs.has(m.file_key)) return msBlobs.get(m.file_key);
  const parts = [];
  for (let n = 0; n < m.parts; n += 1) {
    const r = await fetch(`/api/screen/media/${m.file_key}/${n}`, { credentials: 'same-origin' });
    if (!r.ok) throw new Error('The file could not be opened');
    parts.push(await r.blob());
  }
  const url = URL.createObjectURL(new Blob(parts, { type: m.mime }));
  msBlobs.set(m.file_key, url);
  return url;
}

// How a screen is doing (src/mswatch.js). "Online" and "Offline" mean something else on other pages, so their Arabic is said here.
const MS_PROBLEM = { NO_ROOM: 'The TV has no room for a file', DAMAGED: 'A file arrived damaged', MISSING: 'A file could not be found',
  DOWNLOAD: 'A file could not be downloaded', CANNOT_SHOW: 'The TV cannot show one of the files' };
const msWhy = (s, w) => (w === 'PENDING' ? 'A change has not reached the TV yet' : w === 'STORAGE' ? 'The TV is almost full' : MS_PROBLEM[s.tv && s.tv.problem] || 'The TV reported a problem with a file');
const msLastSeen = (s) => (s.last_seen_at ? `<div class="muted"><span>Last seen</span> <span data-noi18n>${fmtTime(s.last_seen_at)}</span></div>` : '');
function msStatus(s) {
  if (s.state === 'off') return '<span class="badge b-DRAFT">Switched off</span>';
  if (s.state === 'waiting') return '<span class="badge b-DRAFT">Waiting for the TV</span>';
  if (s.state === 'offline') return `<span class="badge b-REJECTED">${say('Offline', 'غير متصلة')}</span>${msLastSeen(s)}`;
  const sync = s.in_sync == null ? '' : s.in_sync ? ' <span class="badge b-DRAFT">In sync</span>' : ' <span class="badge b-SUBMITTED">Update pending</span>';
  if (s.state === 'warning') return `<span class="badge b-ACCEPTED">${say('Needs a look', 'تحتاج نظرة')}</span>${sync}${s.warnings.map((w) => `<div class="muted">${esc(msWhy(s, w))}</div>`).join('')}`;
  if (s.state === 'online') return `<span class="badge b-RECEIVED">${say('Online', 'متصلة')}</span>${sync}`;
  return '<span class="badge b-DRAFT">Never signed in</span>';
}
const msRoom = (mb) => (mb == null ? '—' : mb >= 1024 ? `${(mb / 1024).toLocaleString('en-US', { maximumFractionDigits: 1 })} GB` : `${n0(mb)} MB`);

// What marketing can ask a linked TV to do, and how a request went (src/msremote.js).
const MS_CMD = { SYNC: 'Read the content again', SHOT: 'Take a picture of the screen', RESTART: 'Start the player again', CLEAR: 'Clear the files on the TV' };
const MS_CMD_WHY = { NOT_PICKED_UP: 'The TV did not pick it up in half an hour', NO_ANSWER: 'The TV did not answer', UNLINKED: 'The TV was unlinked',
  NOT_SUPPORTED: 'This TV cannot do it', BAD_PICTURE: 'The picture did not arrive whole', ERROR: 'It failed on the TV' };
const MS_CMD_SURE = {
  RESTART: 'The TV stops playing for a moment and starts again, as if the app had just been opened. Use it when a screen is stuck.',
  CLEAR: 'The TV deletes its pictures and videos and downloads all of them again. The screen is empty until they have arrived, which can take several minutes on a slow line.',
};
function msCmdStatus(c) {
  if (c.status === 'DONE') return '<span class="badge b-RECEIVED">Done</span>';
  if (c.status === 'FAILED') return `<span class="badge b-REJECTED">Failed</span><div class="muted">${MS_CMD_WHY[c.note] || MS_CMD_WHY.ERROR}</div>`;
  if (c.status === 'SENT') return '<span class="badge b-SUBMITTED">The TV is doing it</span>';
  return '<span class="badge b-DRAFT">Waiting for the TV</span>';
}
// the remote control part of "TV details": the buttons, what was asked lately, and the last picture of the screen
function msRemote(s, form, first) {
  const box = $('#ms-remote', form), time = (v) => (v ? `<span data-noi18n>${fmtTime(v)}</span>` : '—');
  let timer = null;
  const draw = (r) => {
    const open = r.commands.some((c) => c.status === 'WAITING' || c.status === 'SENT');
    box.innerHTML = `${r.shot_at ? `<div><div style="aspect-ratio:16/9;max-width:480px;background:#111;display:grid;place-items:center">
        <img src="/api/menu-screens/screens/${s.id}/shot?v=${encodeURIComponent(r.shot_at)}" alt="${say('Picture of the screen', 'صورة الشاشة')}" style="width:100%;height:100%;object-fit:contain"></div>
        <div class="muted"><span>Picture taken</span> ${time(r.shot_at)}</div></div>` : ''}
      <div class="tbl-wrap"><table class="t"><thead><tr><th>Asked</th><th>When</th><th>By</th><th>Result</th></tr></thead><tbody>
      ${r.commands.map((c) => `<tr><td>${MS_CMD[c.kind] || esc(c.kind)}</td><td>${time(c.created_at)}</td><td data-noi18n>${esc(c.by_name || '—')}</td><td>${msCmdStatus(c)}</td></tr>`).join('')
        || '<tr><td colspan="4" class="empty">Nothing was asked of this TV yet</td></tr>'}</tbody></table></div>`;
    // while a request is open, look again every few seconds, as long as this dialog is open
    clearTimeout(timer);
    if (open) timer = setTimeout(() => { if (form.isConnected) load(); }, 6000);
  };
  const load = () => GET(`/api/menu-screens/screens/${s.id}/remote`).then((r) => { if (form.isConnected) draw(r); }).catch(() => {});
  $$('[data-cmd]', form).forEach((b) => b.addEventListener('click', () => busy(b, async () => {
    const kind = b.dataset.cmd;
    if (MS_CMD_SURE[kind] && !await modal({ title: MS_CMD[kind], body: `<p>${MS_CMD_SURE[kind]}</p>`, ok: MS_CMD[kind] })) return;
    const r = await api('POST', `/api/menu-screens/screens/${s.id}/commands`, { kind });
    toast(r.again ? 'This was already asked. The TV has not done it yet.' : 'Asked. The TV does it within a minute or two.');
    await load();
  })));
  draw(first);
}

// What a linked TV last said about itself, and the remote control.
async function msTvDetails(s) {
  // read first, as msTimes does: a failure is told before any dialog opens
  const remote = await GET(`/api/menu-screens/screens/${s.id}/remote`);
  const d = s.tv, time = (v) => (v ? `<span data-noi18n>${fmtTime(v)}</span>` : '—'), plain = (v) => (v ? `<span data-noi18n>${esc(v)}</span>` : '—');
  const rows = [
    ['Status', msStatus({ ...s, last_seen_at: null })],
    ['Last report', time(d.last_seen_at)],
    ['The TV says it plays', s.last_playing ? plain(s.last_playing) : 'Nothing'],
    ['Files on the TV', d.files_total == null ? '—' : `<span data-noi18n>${n0(d.files_ready ?? 0)} / ${n0(d.files_total)}</span>`],
    ['Free room on the TV', `<span data-noi18n>${msRoom(d.free_mb)}</span>`],
    ['Problem', d.problem ? `${esc(MS_PROBLEM[d.problem] || 'The TV reported a problem with a file')}<div class="muted"><span>Since</span> ${time(d.problem_at)}</div>` : 'None'],
    ['App running since', time(d.up_since)],
    ['TV', plain(d.model)], ['System', plain(d.os)], ['App', plain(d.app_version)],
    ['Linked on', `${time(d.linked_at)}${d.linked_by_name ? ` · <span data-noi18n>${esc(d.linked_by_name)}</span>` : ''}`],
  ];
  return dialog({ title: 'TV details', ok: 'Close', cancel: null, wide: true,
    body: `<div class="muted" style="margin-bottom:8px" data-noi18n>${esc(s.branch_name)} · ${s.slot}</div>
      <div class="stack"><div><div class="tbl-wrap"><table class="t"><tbody>${rows.map(([k, v]) => `<tr><td>${k}</td><td>${v}</td></tr>`).join('')}</tbody></table></div>
      <div class="muted">The TV reports every five minutes. A TV that is switched off shows as offline.</div></div>
      <div><h4 style="margin:12px 0 4px">Remote control</h4><div class="stack">
        ${s.active ? `<div class="row">${Object.keys(MS_CMD).map((k) => `<button type="button" class="btn" data-cmd="${k}">${MS_CMD[k]}</button>`).join('')}</div>
        <div class="muted">The TV does what you ask within a minute or two. A TV that is switched off or has no internet does not get it, and the request is dropped after half an hour.</div>`
    : '<div class="note">This screen is switched off. Switch it on to use the remote control.</div>'}
        <div id="ms-remote" class="stack"></div></div></div></div>`,
    onOpen: (form) => { msRemote(s, form, remote); } });
}

// A branch account: its own screens, to look at only. Marketing sets them up and chooses what they play.
async function MenuScreensMine(main) {
  const o = await GET('/api/menu-screens/mine');
  const rows = o.screens.map((s) => `<tr><td><span>Screen</span> <span data-noi18n>${s.slot}</span>${s.name ? `<div class="muted" data-noi18n>${esc(s.name)}</div>` : ''}</td>
    <td>${s.now_playlist_name ? `<b data-noi18n>${esc(s.now_playlist_name)}</b>` : '<span class="muted">Nothing</span>'}</td>
    <td>${msStatus(s)}</td></tr>`).join('');
  main.innerHTML = head('Menu Screens', 'The TV screens in your branch: what each one plays, and whether it is on. Marketing chooses what they play.') + `<div class="stack">
    ${o.screens.some((s) => s.state === 'offline') ? '<div class="note warn">A screen is offline. Check that the TV is switched on and connected to the internet. If it stays offline, tell Marketing.</div>' : ''}
    <div class="card"><div class="tbl-wrap"><table class="t"><thead><tr><th>Screen</th><th>Plays now</th><th>Status</th></tr></thead>
      <tbody>${rows || '<tr><td colspan="3" class="empty">No screens in this branch yet</td></tr>'}</tbody></table></div></div>
    <div class="note">You get a notification when one of these screens goes offline. A TV that is switched off shows as offline too.</div></div>`;
}

async function MenuScreens(main, p, q) {
  const tab = MS_TABS.some(([k]) => k === q.tab) ? q.tab : 'screens';
  const tabs = `<div class="seg no-print">${MS_TABS.map(([k, l]) => `<a class="${tab === k ? 'on' : ''}" href="#/menu-screens?tab=${k}">${l}</a>`).join('')}</div>`;
  const top = (sub) => head('Menu Screens', sub) + tabs;
  if (tab === 'playlists') return msPlaylists(main, top('A playlist is the pictures and videos a screen plays, in order, again and again. Pictures show for the seconds you choose; videos play to the end.'));
  if (tab === 'files') return msFiles(main, top('Upload the menu pictures and videos here once, then put them in playlists. Make them the size of the TV: 1920 × 1080, or 1080 × 1920 for a screen standing up.'));
  return msScreens(main, top('The two TV screens in each branch. Choose what each one plays and at which times; a screen picks up a change within a minute.'));
}

// ───────────────────────── screens ─────────────────────────
function msScreenPicker(screens, chosen = []) {
  const on = screens.filter((s) => s.active);
  const slots = [...new Set(on.map((s) => s.slot))].sort();
  return `<div class="f"><span>Screens</span>
    <div class="row" style="flex-wrap:wrap;gap:6px;margin:4px 0">
      <button type="button" class="btn" data-pick="all">All screens</button>
      ${slots.map((n) => `<button type="button" class="btn" data-pick="${n}"><span>Every screen</span> <span data-noi18n>${n}</span></button>`).join('')}
      <button type="button" class="btn" data-pick="none">None</button></div>
    <div style="max-height:240px;overflow:auto;border:1px solid var(--line);border-radius:10px;padding:8px">
      ${on.map((s) => `<label class="chk" style="display:flex;margin:4px 0"><input type="checkbox" name="scr" value="${s.id}" data-slot="${s.slot}" ${chosen.includes(s.id) ? 'checked' : ''}> <span data-noi18n>${esc(s.branch_name)}</span> · <span>Screen</span> <span data-noi18n>${s.slot}</span></label>`).join('') || '<div class="muted">No screens yet</div>'}</div></div>`;
}
function msWirePicker(form) {
  form.querySelectorAll('[data-pick]').forEach((b) => b.addEventListener('click', () => {
    const k = b.dataset.pick;
    form.querySelectorAll('input[name=scr]').forEach((c) => { c.checked = k === 'all' ? true : k === 'none' ? false : c.dataset.slot === k ? true : c.checked; });
    form.dataset.touched = '1';
  }));
}
const msPicked = (form) => [...form.querySelectorAll('input[name=scr]:checked')].map((c) => Number(c.value));
const msPlaylistSelect = (list, cur, none = 'Nothing (the screen shows the logo)') =>
  `<select class="input" name="playlist_id">${none ? `<option value="">${esc(none)}</option>` : ''}${list.filter((x) => x.active || String(x.id) === String(cur)).map((x) => `<option value="${x.id}" ${String(x.id) === String(cur ?? '') ? 'selected' : ''} data-noi18n>${esc(x.name)}</option>`).join('')}</select>`;

// The username and password of each new screen login: shown once, to write on the TV or print.
async function msShowLogins(made) {
  if (!made.length) { toast('Every branch chosen already has those screens'); return; }
  await dialog({ title: 'Screen logins', wide: true, ok: 'Done', cancel: null, extra: '<button type="button" class="btn" id="ms-print">Print</button>',
    body: `<div class="note warn">Write these down now: the passwords are not shown again. If one is lost, give that screen a new password.</div>
      <div class="tbl-wrap"><table class="t"><thead><tr><th>Branch</th><th>Screen</th><th>Username</th><th>Password</th></tr></thead><tbody>
      ${made.map((m) => `<tr><td data-noi18n>${esc(m.branch_name)}</td><td data-noi18n>${m.slot}</td><td data-noi18n><code>${esc(m.username)}</code></td><td data-noi18n><code>${esc(m.password)}</code></td></tr>`).join('')}</tbody></table></div>
      <div class="muted">On the TV: open the ERP website, sign in with the username and password, and it starts playing. Press any button on the remote once to fill the whole screen.</div>
      <div class="card card-b" style="margin-top:10px"><b>For the branch (print this sheet and keep it by the TV)</b>
        <ol style="margin:6px 0 0 18px;padding:0">
          <li>Open the TV's internet browser and go to <code data-noi18n>${esc(location.origin)}/</code></li>
          <li>Sign in with the username and password of this screen. Tick "stay signed in" if the browser asks.</li>
          <li>Press any button on the remote once: the menu fills the whole screen. Leave the TV on this page.</li>
          <li>If the TV shows the sign-in page again, sign in with the same login. If it asks for a password you do not have, call marketing.</li>
        </ol>
        <ol dir="rtl" lang="ar" data-noi18n style="margin:8px 18px 0 0;padding:0;text-align:right">
          <li>افتح متصفح الإنترنت في التلفزيون وادخل إلى <code dir="ltr">${esc(location.origin)}/</code></li>
          <li>سجّل الدخول باسم المستخدم وكلمة المرور الخاصين بهذه الشاشة. اختر «ابقَ مسجلاً» إن سأل المتصفح.</li>
          <li>اضغط أي زر في جهاز التحكم مرة واحدة: تملأ القائمة الشاشة كلها. اترك التلفزيون على هذه الصفحة.</li>
          <li>إذا ظهرت صفحة تسجيل الدخول من جديد سجّل الدخول بالبيانات نفسها. وإذا طُلبت كلمة مرور لا تملكها فاتصل بالتسويق.</li>
        </ol></div>`,
    onOpen: (form) => $('#ms-print', form).addEventListener('click', () => window.print()) });
}

async function msScreens(main, top) {
  const [o, pl] = await Promise.all([GET('/api/menu-screens'), GET('/api/menu-screens/playlists')]);
  const t = o.totals;
  const tvLine = (s) => (s.tv ? `<div class="muted"><span>TV linked</span>${s.tv.model ? ` · <span data-noi18n>${esc(s.tv.model)}</span>` : ''}${s.tv.app_version ? ` · <span>App</span> <span data-noi18n>${esc(s.tv.app_version)}</span>` : ''}</div>` : '');
  const rows = o.screens.map((s) => `<tr class="${s.active ? '' : 'dim'}"><td data-noi18n>${esc(s.branch_name)}</td>
    <td><span>Screen</span> <span data-noi18n>${s.slot}</span>${s.name ? `<div class="muted" data-noi18n>${esc(s.name)}</div>` : ''}${s.rotate ? `<div class="muted">${esc(MS_ROTATE[s.rotate])}</div>` : ''}</td>
    <td data-noi18n><code>${esc(s.username)}</code></td>
    <td>${s.now_playlist_name ? `<b data-noi18n>${esc(s.now_playlist_name)}</b>${s.now_from_slot ? '<div class="muted">From a time slot</div>' : ''}` : '<span class="muted">Nothing</span>'}</td>
    <td>${s.playlist_name ? `<span data-noi18n>${esc(s.playlist_name)}</span>` : '—'}${s.slots ? `<div class="muted"><span>Time slots</span>: <span data-noi18n>${s.slots}</span></div>` : ''}</td>
    <td>${msStatus(s)}${tvLine(s)}</td>
    <td class="no-print" style="white-space:nowrap"><button class="btn" data-edit="${s.id}">Edit</button> <button class="btn" data-times="${s.id}">Times</button> <a class="btn" href="/screen.html?preview=${s.id}" target="_blank" rel="noopener">Look</a> ${s.tv ? `<button class="btn" data-info="${s.id}">Details</button> <button class="btn" data-unlink="${s.id}">Unlink TV</button>` : s.active ? `<button class="btn" data-link="${s.id}">Link a TV</button>` : ''} <button class="btn" data-pw="${s.id}">New password</button></td></tr>`).join('');
  main.innerHTML = top + `<div class="stack">
    <div class="tiles">
      <div class="card tile"><div class="v" data-noi18n>${n0(t.screens)}</div><div class="l">Screens</div></div>
      <div class="card tile"><div class="v" data-noi18n>${n0(t.online)}</div><div class="l">Online now</div></div>
      <div class="card tile"><div class="v" data-noi18n>${n0(t.offline)}</div><div class="l">Offline now</div></div>
      <div class="card tile"><div class="v" data-noi18n>${n0(t.warning)}</div><div class="l">Need a look</div></div>
      <div class="card tile"><div class="v" data-noi18n>${n0(t.empty)}</div><div class="l">With nothing to play</div></div>
      <div class="card tile"><div class="v" data-noi18n>${msMB(t.storage_bytes)}</div><div class="l">Pictures and videos kept</div></div></div>
    <div class="row no-print" style="flex-wrap:wrap"><div class="grow"></div>
      <button class="btn" id="ms-many">One playlist for many screens</button>
      <button class="btn" id="ms-slot">Add a time slot</button>
      <button class="btn primary" id="ms-add">Add screens</button></div>
    ${o.screens.length ? '' : '<div class="note">Start by adding the screens: choose the branches, and each branch gets a login for screen 1 and screen 2. Then upload the menu pictures, make a playlist, and give it to the screens.</div>'}
    <div class="card"><div class="tbl-wrap"><table class="t"><thead><tr><th>Branch</th><th>Screen</th><th>Login</th><th>Plays now</th><th>Usual playlist</th><th>Status</th><th></th></tr></thead>
      <tbody>${rows || '<tr><td colspan="7" class="empty">No screens yet</td></tr>'}</tbody></table></div></div>
    <div class="note">Setting up a TV: install the First Taste Co app on the TV and open it. The TV shows a code of 8 digits: press Link a TV on its screen here and type the code. It then plays by itself, keeps the pictures and videos on the TV so it goes on playing when the internet is down, and picks up changes within a few minutes. Times follow Riyadh time.</div>
    <div class="note">A TV without the app: open the ERP website in the TV's browser and sign in with the screen's login.</div></div>`;

  $('#ms-add').addEventListener('click', (e) => busy(e.currentTarget, async () => {
    const ans = await dialog({ title: 'Add screens', wide: true,
      body: `<div class="f"><span>Branches</span><div class="row" style="margin:4px 0"><button type="button" class="btn" data-all>All branches</button></div>
        <div style="max-height:260px;overflow:auto;border:1px solid var(--line);border-radius:10px;padding:8px">${o.branches.map((b) => `<label class="chk" style="display:flex;margin:4px 0"><input type="checkbox" name="br" value="${b.id}"> <span data-noi18n>${esc(b.branch_name)}</span></label>`).join('')}</div></div>
        <div class="f"><span>Screens in each branch</span><div>${[1, 2, 3, 4].map((n) => `<label class="chk"><input type="checkbox" name="slot" value="${n}" ${n <= 2 ? 'checked' : ''}> <span>Screen</span> <span data-noi18n>${n}</span></label>`).join('')}</div></div>
        <label class="f">Playlist to start with${msPlaylistSelect(pl.playlists, '')}</label>
        <div class="muted">A branch that already has a screen with that number keeps it.</div>`,
      onOpen: (form) => $('[data-all]', form).addEventListener('click', () => { form.querySelectorAll('input[name=br]').forEach((c) => { c.checked = true; }); form.dataset.touched = '1'; }),
      onOk: async (form) => {
        const branch_ids = [...form.querySelectorAll('input[name=br]:checked')].map((c) => Number(c.value));
        const slots = [...form.querySelectorAll('input[name=slot]:checked')].map((c) => Number(c.value));
        if (!branch_ids.length) throw new Error('Choose at least one branch');
        return api('POST', '/api/menu-screens/screens', { branch_ids, slots, playlist_id: form.elements.playlist_id.value || null });
      } });
    if (!ans) return;
    await msShowLogins(ans.made); router();
  }));

  $('#ms-many').addEventListener('click', (e) => busy(e.currentTarget, async () => {
    const ans = await dialog({ title: 'One playlist for many screens', wide: true,
      body: `<label class="f">Usual playlist${msPlaylistSelect(pl.playlists, '')}</label>${msScreenPicker(o.screens)}
        <div class="muted">The usual playlist plays whenever no time slot says otherwise.</div>`,
      onOpen: msWirePicker,
      onOk: (form) => {
        const screen_ids = msPicked(form);
        if (!screen_ids.length) throw new Error('Choose at least one screen');
        return api('POST', '/api/menu-screens/playlist-many', { screen_ids, playlist_id: form.elements.playlist_id.value || null });
      } });
    if (ans) { toast('Saved'); router(); }
  }));

  $('#ms-slot').addEventListener('click', (e) => busy(e.currentTarget, () => msAddSlot(o.screens, pl.playlists, [])));

  main.querySelectorAll('[data-edit]').forEach((b) => b.addEventListener('click', () => busy(b, async () => {
    const s = o.screens.find((x) => String(x.id) === b.dataset.edit);
    const ans = await dialog({ title: 'Edit screen', body: `<div class="muted" style="margin-bottom:8px" data-noi18n>${esc(s.branch_name)} · ${s.slot}</div>
      <label class="f">Name (optional, for example "Left of the counter")<input class="input" name="name" maxlength="60" value="${esc(s.name || '')}"></label>
      <label class="f">Usual playlist${msPlaylistSelect(pl.playlists, s.playlist_id)}</label>
      <label class="f">How the TV is mounted<select class="input" name="rotate">${Object.entries(MS_ROTATE).map(([k, l]) => opt(k, l, s.rotate)).join('')}</select></label>
      <label class="chk"><input type="checkbox" name="active" ${s.active ? 'checked' : ''}> <span>Switched on (switched off: the screen is signed out and cannot sign in)</span></label>`,
    onOk: (form) => api('PUT', `/api/menu-screens/screens/${s.id}`, { name: form.elements.name.value, playlist_id: form.elements.playlist_id.value || null, rotate: Number(form.elements.rotate.value), active: form.elements.active.checked }) });
    if (ans) { toast('Saved'); router(); }
  })));

  main.querySelectorAll('[data-times]').forEach((b) => b.addEventListener('click', () => busy(b, () => msTimes(o.screens, pl.playlists, Number(b.dataset.times)))));

  main.querySelectorAll('[data-link]').forEach((b) => b.addEventListener('click', () => busy(b, async () => {
    const s = o.screens.find((x) => String(x.id) === b.dataset.link);
    const ans = await dialog({ title: 'Link a TV', ok: 'Link the TV', body: `<div class="muted" style="margin-bottom:8px" data-noi18n>${esc(s.branch_name)} · ${s.slot}</div>
      <label class="f">Code shown on the TV<input class="input" name="code" inputmode="numeric" autocomplete="off" maxlength="9" pattern="[0-9]{4} ?[0-9]{4}" placeholder="1234 5678" required></label>
      <div class="muted">Open the First Taste Co app on the TV: it shows the code. A code works for 15 minutes.</div>`,
    onOk: (form) => api('POST', `/api/menu-screens/screens/${s.id}/link`, { code: form.elements.code.value }) });
    if (ans) { toast('TV linked. It starts playing in a few seconds.'); router(); }
  })));

  main.querySelectorAll('[data-info]').forEach((b) => b.addEventListener('click', () => busy(b, () => msTvDetails(o.screens.find((x) => String(x.id) === b.dataset.info)))));

  main.querySelectorAll('[data-unlink]').forEach((b) => b.addEventListener('click', () => busy(b, async () => {
    const s = o.screens.find((x) => String(x.id) === b.dataset.unlink);
    if (!await modal({ title: 'Unlink TV', body: '<p>The TV stops playing this screen within a few minutes and shows a code again. Use this when the TV is replaced or moved to another screen.</p>', ok: 'Unlink TV', okClass: 'danger' })) return;
    await api('POST', `/api/menu-screens/screens/${s.id}/unlink`);
    toast('TV unlinked'); router();
  })));

  main.querySelectorAll('[data-pw]').forEach((b) => b.addEventListener('click', () => busy(b, async () => {
    const s = o.screens.find((x) => String(x.id) === b.dataset.pw);
    if (!await modal({ title: 'New password', body: '<p>The TV is signed out at once and has to sign in again with the new password. Use this for a new TV, or when a TV should stop playing.</p>', ok: 'Give a new password' })) return;
    const r = await api('POST', `/api/menu-screens/screens/${s.id}/password`);
    await msShowLogins(r.made); router();
  })));
}

async function msTimes(screens, playlists, screenId) {
  const r = await GET(`/api/menu-screens/screens/${screenId}/slots`);
  const body = `<div class="muted" style="margin-bottom:8px" data-noi18n>${esc(r.screen.branch_name)} · ${r.screen.slot}</div>
    <div class="note">In a time slot the screen plays another playlist, for example breakfast in the morning or an offer on the weekend. Outside every time slot it plays its usual playlist. When two time slots meet, the one added last wins.</div>
    <div class="tbl-wrap"><table class="t"><thead><tr><th>Playlist</th><th>Days</th><th>Time</th><th>Dates</th><th></th></tr></thead><tbody>
    ${r.slots.map((x) => `<tr><td data-noi18n>${esc(x.playlist_name)}</td><td>${esc(msDays(x.days))}</td><td data-noi18n>${esc(x.start_time)} – ${esc(x.end_time)}</td>
      <td>${x.from_day || x.to_day ? `<span data-noi18n>${fmtDate(x.from_day)} – ${fmtDate(x.to_day)}</span>` : 'Always'}</td><td><button type="button" class="btn" data-rm="${x.id}">Remove</button></td></tr>`).join('') || '<tr><td colspan="5" class="empty">No time slots: the usual playlist plays all day</td></tr>'}</tbody></table></div>`;
  const ans = await dialog({ title: 'Times', wide: true, body, ok: 'Add a time slot', cancel: 'Close',
    onOpen: (form, { close }) => form.querySelectorAll('[data-rm]').forEach((b) => b.addEventListener('click', () => busy(b, async () => {
      await api('POST', `/api/menu-screens/slots/${b.dataset.rm}/remove`); toast('Removed'); close('again');
    }))) });
  if (ans === 'again') return msTimes(screens, playlists, screenId).then(() => router());
  if (ans) { await msAddSlot(screens, playlists, [screenId]); return; }
  router();
}

async function msAddSlot(screens, playlists, chosen) {
  if (!playlists.some((x) => x.active)) { toast('Make a playlist first', true); return; }
  const ans = await dialog({ title: 'Add a time slot', wide: true,
    body: `<label class="f">Playlist${msPlaylistSelect(playlists, '', null)}</label>
      <div class="f"><span>Days</span><div>${MS_DAYS.map(([k, l]) => `<label class="chk"><input type="checkbox" name="day" value="${k}" checked> <span>${l}</span></label>`).join('')}</div></div>
      <div class="form-grid"><label class="f">From<input class="input" type="time" name="start_time" value="06:00" required></label>
      <label class="f">To<input class="input" type="time" name="end_time" value="11:00" required></label>
      <label class="f">First day (optional)<input class="input" type="date" name="from_day"></label>
      <label class="f">Last day (optional)<input class="input" type="date" name="to_day"></label></div>
      <div class="muted" style="margin-bottom:8px">A time slot can pass midnight, for example 22:00 to 02:00. Leave the dates empty for every week.</div>
      ${msScreenPicker(screens, chosen)}`,
    onOpen: msWirePicker,
    onOk: (form) => {
      const screen_ids = msPicked(form);
      if (!screen_ids.length) throw new Error('Choose at least one screen');
      return api('POST', '/api/menu-screens/slots', { screen_ids, playlist_id: form.elements.playlist_id.value,
        days: [...form.querySelectorAll('input[name=day]:checked')].map((c) => c.value).join(''),
        start_time: form.elements.start_time.value, end_time: form.elements.end_time.value, from_day: form.elements.from_day.value || null, to_day: form.elements.to_day.value || null });
    } });
  if (ans) { toast('Saved'); router(); }
}

// ───────────────────────── playlists ─────────────────────────
async function msPlaylists(main, top) {
  const [r, f] = await Promise.all([GET('/api/menu-screens/playlists'), GET('/api/menu-screens/media')]);
  const rows = r.playlists.map((x) => `<tr class="${x.active ? '' : 'dim'}"><td><b data-noi18n>${esc(x.name)}</b>${x.active ? '' : ' <span class="badge b-DRAFT">Switched off</span>'}</td>
    <td class="num" data-noi18n>${x.pictures}</td><td class="num" data-noi18n>${x.videos}</td>
    <td class="num"><span data-noi18n>${x.picture_seconds}</span> <span>seconds</span>${x.videos ? ' <span class="muted">+ videos</span>' : ''}</td>
    <td class="num" data-noi18n>${x.screens}${x.slot_screens ? ` + ${x.slot_screens}` : ''}</td>
    <td class="no-print"><button class="btn" data-edit="${x.id}">Edit</button></td></tr>`).join('');
  main.innerHTML = top + `<div class="stack">
    <div class="row no-print"><div class="grow"></div><button class="btn primary" id="ms-addp">New playlist</button></div>
    <div class="card"><div class="tbl-wrap"><table class="t"><thead><tr><th>Playlist</th><th class="num">Pictures</th><th class="num">Videos</th><th class="num">Pictures play for</th><th class="num">Screens (usual + time slots)</th><th></th></tr></thead>
      <tbody>${rows || '<tr><td colspan="6" class="empty">No playlists yet</td></tr>'}</tbody></table></div></div></div>`;
  $('#ms-addp').addEventListener('click', (e) => busy(e.currentTarget, () => msPlaylistEditor(null, f.media)));
  main.querySelectorAll('[data-edit]').forEach((b) => b.addEventListener('click', () => busy(b, () => msPlaylistEditor(r.playlists.find((x) => String(x.id) === b.dataset.edit), f.media))));
}

async function msPlaylistEditor(pl, media) {
  if (!media.length) { toast('Upload pictures or videos first', true); return; }
  const byId = new Map(media.map((m) => [m.id, m]));
  let items = (pl?.items || []).map((i) => ({ media_id: i.media_id, seconds: i.seconds }));
  const thumb = (m) => (m.kind === 'IMAGE' ? `<img data-thumb="${m.id}" alt="" style="width:96px;height:54px;object-fit:cover;border-radius:6px;background:#111">`
    : `<div style="width:96px;height:54px;border-radius:6px;background:#111;color:#fff;display:grid;place-items:center">▶</div>`);
  const fill = (root) => root.querySelectorAll('img[data-thumb]').forEach((img) => { const m = byId.get(Number(img.dataset.thumb)); if (m) msFileUrl(m).then((u) => { img.src = u; }).catch(() => {}); });
  const listHtml = () => items.map((it, i) => {
    const m = byId.get(it.media_id);
    return `<div class="row" style="gap:10px;padding:6px 0;border-bottom:1px solid var(--line)"><span class="muted" data-noi18n>${i + 1}</span>${m ? thumb(m) : ''}
      <div class="grow" data-noi18n>${esc(m?.title || '?')}</div>
      ${m?.kind === 'IMAGE' ? `<label class="chk"><input class="input" type="number" min="3" max="3600" style="width:80px" data-sec="${i}" value="${it.seconds}"> <span>seconds</span></label>` : '<span class="muted">Plays to the end</span>'}
      <button type="button" class="btn" data-up="${i}" ${i ? '' : 'disabled'} aria-label="Up">↑</button><button type="button" class="btn" data-down="${i}" ${i < items.length - 1 ? '' : 'disabled'} aria-label="Down">↓</button>
      <button type="button" class="btn" data-out="${i}">Take out</button></div>`;
  }).join('') || '<div class="empty">Click pictures and videos below to add them</div>';
  const ans = await dialog({ title: pl ? 'Edit playlist' : 'New playlist', wide: true,
    body: `<label class="f">Name<input class="input" name="name" maxlength="80" required value="${esc(pl?.name || '')}" placeholder="Main menu"></label>
      ${pl ? `<label class="chk"><input type="checkbox" name="active" ${pl.active ? 'checked' : ''}> <span>Switched on</span></label>` : ''}
      <div class="f"><span>Plays in this order</span><div id="ms-items"></div></div>
      <div class="f"><span>Add</span><div style="display:flex;flex-wrap:wrap;gap:8px;max-height:220px;overflow:auto">${media.map((m) => `<button type="button" class="btn" data-add="${m.id}" style="height:auto;padding:6px;flex-direction:column;gap:4px">${thumb(m)}<span data-noi18n style="max-width:96px;overflow:hidden;text-overflow:ellipsis;font-size:12px">${esc(m.title)}</span></button>`).join('')}</div></div>`,
    onOpen: (form) => {
      const box = $('#ms-items', form);
      const draw = () => { box.innerHTML = listHtml(); fill(box); };
      box.addEventListener('input', (e) => { const i = e.target.dataset.sec; if (i !== undefined) items[i].seconds = Number(e.target.value); });
      box.addEventListener('click', (e) => {
        const b = e.target.closest('button'); if (!b) return;
        const i = Number(b.dataset.up ?? b.dataset.down ?? b.dataset.out);
        if (b.dataset.up !== undefined) [items[i - 1], items[i]] = [items[i], items[i - 1]];
        else if (b.dataset.down !== undefined) [items[i + 1], items[i]] = [items[i], items[i + 1]];
        else if (b.dataset.out !== undefined) items.splice(i, 1);
        form.dataset.touched = '1'; draw();
      });
      form.querySelectorAll('[data-add]').forEach((b) => b.addEventListener('click', () => { items.push({ media_id: Number(b.dataset.add), seconds: 10 }); form.dataset.touched = '1'; draw(); }));
      fill(form); draw();
    },
    onOk: (form) => {
      if (!items.length) throw new Error('Add at least one picture or video');
      const body = { name: form.elements.name.value, items };
      if (pl) body.active = form.elements.active.checked;
      return api(pl ? 'PUT' : 'POST', pl ? `/api/menu-screens/playlists/${pl.id}` : '/api/menu-screens/playlists', body);
    } });
  if (ans) { toast('Saved'); router(); }
}

// ───────────────────────── pictures and videos ─────────────────────────
const msReadPart = (blob) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(new Error('The file could not be read')); r.readAsDataURL(blob); });

async function msUpload(file, info, say) {
  const mime = file.type === 'image/jpg' ? 'image/jpeg' : file.type;
  if (!info.types[mime]) throw new Error('Pictures must be JPEG, PNG or WebP; videos must be MP4 or WebM');
  const start = await api('POST', '/api/menu-screens/media', { title: file.name.replace(/\.[^.]+$/, ''), mime, size: file.size });
  for (let n = 0; n < start.parts; n += 1) {
    say(n, start.parts);
    const data = await msReadPart(file.slice(n * start.part_size, (n + 1) * start.part_size));
    let tries = 0;
    for (;;) { // a part that fails on a weak connection is sent again (twice at most)
      try { await api('POST', `/api/menu-screens/media/${start.id}/parts/${n}`, { data }); break; } catch (e) { if (!e.offline || ++tries > 2) throw e; }
    }
  }
}

async function msFiles(main, top) {
  const f = await GET('/api/menu-screens/media');
  const card = (m) => `<div class="card" style="width:230px;overflow:hidden">
    <div style="aspect-ratio:16/9;background:#111;display:grid;place-items:center;color:#fff">${m.kind === 'IMAGE' ? `<img data-thumb="${m.id}" alt="" style="width:100%;height:100%;object-fit:contain">` : `<button class="btn" data-play="${m.id}">▶ <span>Play</span></button>`}</div>
    <div class="card-b"><b data-noi18n style="word-break:break-word">${esc(m.title)}</b>
      <div class="muted"><span>${m.kind === 'VIDEO' ? 'Video' : 'Picture'}</span> · <span data-noi18n>${msMB(m.size)}</span> · <span>Playlists using it</span>: <span data-noi18n>${m.playlists}</span></div>
      <div class="row no-print" style="margin-top:6px"><button class="btn" data-ren="${m.id}">Rename</button><button class="btn" data-rm="${m.id}">Remove</button></div></div></div>`;
  main.innerHTML = top + `<div class="stack">
    <div class="row no-print"><div class="muted" id="ms-up-say"></div><div class="grow"></div>
      <label class="btn primary" style="cursor:pointer">${'<span>Upload pictures or videos</span>'}<input type="file" id="ms-file" multiple accept="image/jpeg,image/png,image/webp,video/mp4,video/webm" hidden></label></div>
    <div class="note">Pictures up to 15 MB (JPEG, PNG or WebP), videos up to 60 MB (MP4 or WebM). Every TV keeps its own copy, so smaller files reach the branches faster.</div>
    <div style="display:flex;flex-wrap:wrap;gap:14px">${f.media.map(card).join('') || '<div class="card"><div class="empty">Nothing uploaded yet</div></div>'}</div></div>`;
  const byId = new Map(f.media.map((m) => [m.id, m]));
  main.querySelectorAll('img[data-thumb]').forEach((img) => msFileUrl(byId.get(Number(img.dataset.thumb))).then((u) => { img.src = u; }).catch(() => {}));
  main.querySelectorAll('[data-play]').forEach((b) => b.addEventListener('click', () => busy(b, async () => {
    const url = await msFileUrl(byId.get(Number(b.dataset.play)));
    const v = document.createElement('video');
    Object.assign(v, { src: url, controls: true, autoplay: true, muted: true, playsInline: true });
    v.style.cssText = 'width:100%;height:100%;object-fit:contain';
    b.parentElement.replaceChildren(v);
  })));
  $('#ms-file').addEventListener('change', async (e) => {
    const files = [...e.target.files]; e.target.value = '';
    const say = $('#ms-up-say');
    let ok = 0;
    for (const [i, file] of files.entries()) {
      try {
        await msUpload(file, f, (n, parts) => { say.textContent = `${tr('Uploading')} ${i + 1}/${files.length}: ${file.name}${parts > 1 ? ` (${n + 1}/${parts})` : ''}`; });
        ok += 1;
      } catch (x) { toast(`${file.name}: ${x.message}`, true); }
    }
    say.textContent = '';
    if (ok) { toast(`${tr('Uploaded')}: ${ok}`); router(); }
  });
  main.querySelectorAll('[data-ren]').forEach((b) => b.addEventListener('click', () => busy(b, async () => {
    const m = byId.get(Number(b.dataset.ren));
    const ans = await dialog({ title: 'Rename', body: `<label class="f">Title<input class="input" name="title" maxlength="120" required value="${esc(m.title)}"></label>`,
      onOk: (form) => api('PUT', `/api/menu-screens/media/${m.id}`, { title: form.elements.title.value }) });
    if (ans) { toast('Saved'); router(); }
  })));
  main.querySelectorAll('[data-rm]').forEach((b) => b.addEventListener('click', () => busy(b, async () => {
    const m = byId.get(Number(b.dataset.rm));
    if (m.playlists) { toast('A playlist uses this. Take it out of the playlist first.', true); return; }
    if (!await modal({ title: 'Remove', body: '<p>The file is deleted to free the space. This cannot be undone.</p>', ok: 'Remove', okClass: 'danger' })) return;
    await api('POST', `/api/menu-screens/media/${m.id}/remove`); toast('Removed'); router();
  })));
}
