'use strict';
/* SpicyMeal ERP — the menu screen player (screen.html). A TV in a branch signs in once with its screen login and
   then only plays. It reads what to play (GET /api/screen/feed) every minute, keeps the pictures and videos on the TV
   (Cache Storage), and decides by itself which playlist is due, so it goes on playing, and switching on time,
   when the internet is down. Marketing opens it with ?preview=<screen id> to look at a screen from the office.

   Same rule as src/menuscreens.js (slotMatches): Riyadh time (UTC+3), days 0 = Sunday … 6 = Saturday. */

const PREVIEW = /^\d+$/.test(new URLSearchParams(location.search).get('preview') || '') ? new URLSearchParams(location.search).get('preview') : null;
const FEED_KEY = 'ms_feed';
const CACHE_NAME = 'menu-screen-media';
const ASK_EVERY = 60e3;
const $id = (x) => document.getElementById(x);

const st = { feed: null, urls: new Map(), pid: undefined, idx: 0, timer: 0, guard: 0, turn: 0, preparing: false, front: 'la', showing: null, loadedAt: Date.now() };

// ───────────────────────── what plays when ─────────────────────────
function riyadhNow(t = Date.now()) {
  const d = new Date(t + 3 * 3600e3);
  return { day: d.toISOString().slice(0, 10), dow: d.getUTCDay(), time: d.toISOString().slice(11, 16) };
}
function slotMatches(s, at) {
  const inDates = (d) => !(s.from_day && d < s.from_day) && !(s.to_day && d > s.to_day);
  const days = String(s.days || '');
  if (s.start_time < s.end_time) return inDates(at.day) && days.includes(String(at.dow)) && at.time >= s.start_time && at.time < s.end_time;
  const before = new Date(Date.parse(`${at.day}T00:00:00Z`) - 864e5).toISOString().slice(0, 10);
  return (inDates(at.day) && days.includes(String(at.dow)) && at.time >= s.start_time) || (inDates(before) && days.includes(String((at.dow + 6) % 7)) && at.time < s.end_time);
}
// Closed hours: a stretch every day in which the screen is black.
function closedNow(f = st.feed) {
  const c = f && f.closed;
  return !!c && slotMatches({ days: '0123456', start_time: c.start_time, end_time: c.end_time }, riyadhNow());
}
// An urgent message: until its end time it shows instead of everything else (the closed hours stay black). It is a text
// to draw, or the key of a playlist in the feed (a picture is a playlist of one).
function urgentNow(f = st.feed) {
  const u = f && f.urgent;
  if (!u || typeof u.until !== 'string' || !(Date.now() < Date.parse(u.until)) || closedNow(f)) return null;
  if (typeof u.playlist === 'string') return f.playlists[u.playlist] ? u : null;
  return u.title || u.body ? u : null;
}
// An urgent message goes first. Then, of the entries that match now (the screen's time slots, rank 0, and campaigns,
// rank 1 to 3) the highest rank plays, and of two alike the one added last; with none, the usual playlist.
const duePlaylist = (f = st.feed) => due(f).pid;
// the same with the reason, for the play log: the campaign (c) or the urgent message (u) it plays for, 0 = neither
function due(f = st.feed) {
  if (!f || closedNow(f)) return { pid: null, c: 0, u: 0 };
  const u = urgentNow(f);
  if (u) return { pid: u.playlist || `u${u.id}`, c: 0, u: u.id };
  const at = riyadhNow();
  const hit = [...f.slots].sort((a, b) => (b.rank || 0) - (a.rank || 0) || b.id - a.id).find((s) => slotMatches(s, at) && f.playlists[s.playlist_id]);
  const pid = hit ? hit.playlist_id : f.playlist_id;
  return { pid: pid && f.playlists[pid] ? String(pid) : null, c: hit && hit.rank ? hit.id : 0, u: 0 };
}

// ───────────────────────── play log ─────────────────────────
// What this screen showed, how many times and for how long, added up by day (src/msplays.js; the app on a TV does the
// same in mobile/src/lib/tv-plays.ts). The totals so far go to the ERP every quarter of an hour, so a report that is
// sent twice changes nothing. Marketing's look from the office is not counted.
const LOG_KEY = 'ms_plays', LOG_EVERY = 15 * 60e3, LOG_LINES = 200;
const plays = { source: '', screen: 0, lines: {}, on: null, mark: 0, sentAt: 0 };
const playsName = () => [...crypto.getRandomValues(new Uint8Array(8))].map((b) => b.toString(16).padStart(2, '0')).join('');
function playsLoad() {
  try { const k = JSON.parse(localStorage.getItem(LOG_KEY) || 'null'); if (k && k.source && k.lines) { plays.source = k.source; plays.screen = k.screen || 0; plays.lines = k.lines; } } catch { /* nothing kept */ }
  // a browser that forgot its totals counts from zero, under a new name
  if (!plays.source) plays.source = playsName();
}
// this browser was signed in for another screen now: what it counted for the one before is not mixed in
function playsFor(screen) {
  if (plays.screen && plays.screen !== screen) Object.assign(plays, { source: playsName(), lines: {}, on: null, sentAt: 0 });
  plays.screen = screen;
}
function playsKeep() {
  if (PREVIEW || !plays.source) return;
  playsTick();
  const keys = Object.keys(plays.lines).sort();
  for (const k of keys.slice(0, Math.max(0, keys.length - 1000))) delete plays.lines[k]; // without internet for weeks: the newest stay
  try { localStorage.setItem(LOG_KEY, JSON.stringify({ source: plays.source, screen: plays.screen, lines: plays.lines })); } catch { /* full: the TV still plays */ }
}
function playsLine() {
  const t = Date.now(), w = plays.on, d = riyadhNow(t).day, k = [d, w.p, w.m, w.c, w.u].join();
  const l = plays.lines[k] || (plays.lines[k] = { d, ...w, n: 0, s: 0, ms: 0, a: new Date(t).toISOString() });
  l.z = new Date(t).toISOString(); l.unsent = true;
  return l;
}
function playsTick() {
  const t = Date.now();
  const passed = plays.on ? Math.min(Math.max(0, t - plays.mark), 60e3) : 0; // a longer gap: the TV was asleep
  if (passed) { const l = playsLine(); l.ms += passed; l.s = Math.floor(l.ms / 1e3); if (!l.n) l.n = 1; }
  plays.mark = t;
}
const playsStart = (what) => { playsTick(); plays.on = what; playsLine().n += 1; };
const playsStay = (what) => { if (JSON.stringify(plays.on) === JSON.stringify(what)) playsTick(); else playsStart(what); };
const playsEnd = () => { playsTick(); plays.on = null; };
async function playsSend() {
  if (PREVIEW || Date.now() - plays.sentAt < LOG_EVERY - 5e3) return;
  const lines = Object.entries(plays.lines).filter(([, l]) => l.unsent && l.n).sort(([a], [b]) => (a < b ? -1 : 1)).slice(0, LOG_LINES)
    .map(([, { d, p, m, c, u, n, s, a, z }]) => ({ d, p, m, c, u, n, s, a, z }));
  if (!lines.length) return;
  try {
    const r = await fetch('/api/screen/plays', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ source: plays.source, screen: plays.screen, plays: lines }) });
    if (!r.ok || !(await r.json()).plays_ok) return;
  } catch { return; } // offline: they go with a later one
  if (lines.length < LOG_LINES) plays.sentAt = Date.now();
  for (const x of lines) { const l = plays.lines[[x.d, x.p, x.m, x.c, x.u].join()]; if (l && l.n === x.n && l.s === x.s) l.unsent = false; }
  const today = riyadhNow().day;
  for (const [k, l] of Object.entries(plays.lines)) if ((!l.unsent || !l.n) && l.d < today) delete plays.lines[k];
}

// ───────────────────────── files kept on the TV ─────────────────────────
const store = () => (window.caches ? caches.open(CACHE_NAME) : Promise.resolve(null));
const cacheKey = (key) => `${location.origin}/ms-cache/${key}`;
// One part of a file. A weak connection gets three tries, and a part that hangs is given up after five minutes.
async function readPart(m, n) {
  for (let tries = 1; ; tries += 1) {
    const stop = window.AbortController ? new AbortController() : null;
    const limit = setTimeout(() => stop?.abort(), 5 * 60e3);
    try {
      const r = await fetch(`/api/screen/media/${m.key}/${n}`, { credentials: 'same-origin', ...(stop ? { signal: stop.signal } : {}) });
      if (!r.ok) throw new Error(`file ${r.status}`);
      return await r.blob();
    } catch (e) { if (tries >= 3) throw e; } finally { clearTimeout(limit); }
    await new Promise((ok) => setTimeout(ok, tries * 3e3));
  }
}
async function fileUrl(m) {
  if (st.urls.has(m.key)) return st.urls.get(m.key);
  const c = await store().catch(() => null);
  let blob = null;
  const hit = c && await c.match(cacheKey(m.key)).catch(() => null);
  if (hit) blob = await hit.blob();
  if (!blob || blob.size !== m.size) {
    const parts = [];
    for (let n = 0; n < m.parts; n += 1) parts.push(await readPart(m, n));
    blob = new Blob(parts, { type: m.mime });
    if (c) await c.put(cacheKey(m.key), new Response(blob, { headers: { 'Content-Type': m.mime } })).catch(() => {});
  }
  const url = URL.createObjectURL(blob);
  st.urls.set(m.key, url);
  return url;
}
// Every file of a feed on the TV first; only then is the new feed played, so the screen never goes black.
async function prepare(f) {
  for (const m of Object.values(f.media)) await fileUrl(m);
}
async function tidy(f) {
  const keep = new Set(Object.values(f.media).map((m) => m.key));
  for (const [k, u] of st.urls) if (!keep.has(k) && st.showing?.key !== k) { URL.revokeObjectURL(u); st.urls.delete(k); }
  const c = await store().catch(() => null);
  if (!c) return;
  for (const req of await c.keys()) if (!keep.has(req.url.split('/').pop())) await c.delete(req);
}

// ───────────────────────── playing ─────────────────────────
function idle(lines) {
  playsEnd();
  for (const id of ['la', 'lb']) { $id(id).classList.remove('on'); $id(id).replaceChildren(); }
  st.showing = null;
  const s = st.feed?.screen;
  $id('idle-name').textContent = s ? `${s.branch_name || ''} · ${s.slot}${s.name ? ` · ${s.name}` : ''}` : '';
  $id('idle-say').textContent = lines;
  $id('idle').hidden = false;
}
function black() {
  playsEnd();
  for (const id of ['la', 'lb']) { $id(id).querySelectorAll('video').forEach((v) => v.pause()); $id(id).classList.remove('on'); $id(id).replaceChildren(); }
  st.showing = null;
  $id('idle').hidden = true;
}
function swapIn(el) {
  const back = st.front === 'la' ? 'lb' : 'la';
  const b = $id(back), f = $id(st.front);
  b.replaceChildren(el);
  $id('idle').hidden = true;
  b.classList.add('on'); f.classList.remove('on');
  setTimeout(() => { if (!f.classList.contains('on')) { f.querySelectorAll('video').forEach((v) => v.pause()); f.replaceChildren(); } }, 800);
  st.front = back;
}
function later(ms) { clearTimeout(st.timer); st.timer = setTimeout(next, ms); }
// An urgent message in words: a title and a few lines, large enough to read from across the room.
function notice(u) {
  const key = `notice ${u.id} ${u.title || ''} ${u.body || ''}`;
  if (st.showing?.key === key) return;
  const box = document.createElement('div');
  box.className = 'notice';
  box.dir = 'auto';
  if (u.title) { const h = document.createElement('div'); h.className = 'notice-title'; h.dir = 'auto'; h.textContent = u.title; box.append(h); }
  if (u.title && u.body) { const r = document.createElement('div'); r.className = 'notice-rule'; box.append(r); }
  if (u.body) { const b = document.createElement('div'); b.className = 'notice-body'; b.dir = 'auto'; b.textContent = u.body; box.append(b); }
  swapIn(box); st.showing = { key }; playsStart({ p: 0, m: 0, c: 0, u: u.id });
  // a long text is drawn smaller until all of it fits
  for (let k = 1; k > 0.3 && box.scrollHeight > box.clientHeight; ) { k -= 0.05; box.style.setProperty('--k', k.toFixed(2)); }
}

async function next() {
  clearTimeout(st.timer); clearTimeout(st.guard);
  const turn = ++st.turn; // a picture still loading when the screen moves on is not shown
  if (closedNow()) {
    st.pid = undefined; black();
    if (PREVIEW) $id('bar').textContent = `Preview · معاينة — ${st.feed.screen.branch_name} · ${st.feed.screen.slot} — Closed hours · ساعات الإغلاق`;
    return later(15e3);
  }
  const { pid, c, u } = due();
  if (pid !== st.pid) { st.pid = pid; st.idx = 0; }
  const urgent = urgentNow();
  if (urgent && !urgent.playlist) { notice(urgent); return later(15e3); } // it stays until its end time
  const pl = pid && st.feed.playlists[pid];
  if (!pl || !pl.items.length) { idle('Nothing to play yet — marketing chooses what this screen shows.\nلا يوجد ما يُعرض بعد — يختار التسويق ما تعرضه هذه الشاشة.'); return later(15e3); }
  const item = pl.items[st.idx % pl.items.length];
  st.idx = (st.idx + 1) % pl.items.length;
  const m = st.feed.media[item.media_id];
  const url = m && st.urls.get(m.key);
  if (!url) return later(2e3);
  const front = $id(st.front).firstElementChild;
  const what = { p: Number(pid) || 0, m: item.media_id, c, u };
  // the same video again (a playlist of one video): start it over in place, without a fade
  if (m.kind === 'VIDEO' && st.showing?.key === m.key && front?.tagName === 'VIDEO') {
    front.currentTime = 0; front.play().catch(() => {}); playsStart(what);
    st.guard = setTimeout(next, ((front.duration || 600) + 15) * 1e3);
    return;
  }
  if (m.kind === 'IMAGE') {
    if (st.showing?.key === m.key && front) { playsStay(what); return later(item.seconds * 1e3); }
    const img = new Image();
    img.src = url;
    try { await img.decode(); } catch { return turn === st.turn ? later(2e3) : undefined; }
    if (turn !== st.turn) return;
    swapIn(img); st.showing = { key: m.key }; playsStart(what);
    return later(item.seconds * 1e3);
  }
  const v = document.createElement('video');
  Object.assign(v, { src: url, muted: true, autoplay: true, playsInline: true, preload: 'auto' });
  v.setAttribute('muted', ''); v.setAttribute('playsinline', '');
  // every time it ends, not only the first: a playlist of one video plays it again in place
  v.addEventListener('ended', () => { if ($id(st.front).firstElementChild === v) next(); });
  v.addEventListener('error', () => { if (st.showing?.key === m.key && plays.on === what) { playsLine().n -= 1; plays.on = null; } later(2e3); }, { once: true }); // not shown: not counted
  v.addEventListener('loadedmetadata', () => { clearTimeout(st.guard); st.guard = setTimeout(next, ((v.duration || 600) + 15) * 1e3); }, { once: true });
  swapIn(v); st.showing = { key: m.key }; playsStart(what);
  v.play().catch(() => {});
  st.guard = setTimeout(next, 30 * 60e3); // a video that never starts or never ends does not stop the screen
}

// ───────────────────────── the feed ─────────────────────────
function playingLabel() {
  const u = urgentNow();
  if (u && !u.playlist) return String(u.title || u.body).slice(0, 80);
  const pid = st.pid;
  return pid && st.feed?.playlists[pid] ? st.feed.playlists[pid].name : '';
}
// An urgent message does not wait for the files of the content that came with it: what plays now takes it over (or stops
// showing one that was stopped) at once. One with a picture or a playlist follows when its files are there.
function hear(f) {
  st.urgent = f.urgent || null;
  if (!st.feed) {
    playsFor(f.screen.id);
    const u = urgentNow(f);
    $id('stage').className = f.screen.rotate ? `r${f.screen.rotate}` : '';
    if (u && !u.playlist) notice(u); else if (st.showing) idle('Loading… · جارٍ التحميل…');
    return;
  }
  if (st.feed.version === f.version || JSON.stringify(st.feed.urgent || null) === JSON.stringify(st.urgent)) return;
  st.feed = { ...st.feed, urgent: st.urgent };
  if (duePlaylist() !== st.pid) next();
}
async function apply(f, fresh) {
  try { await prepare(f); } catch { return false; } // a file did not arrive: keep playing what we have, try again next minute
  const changed = !st.feed || st.feed.version !== f.version;
  st.feed = fresh ? { ...f, urgent: st.urgent } : f; // a newer message may have come while the files did
  playsFor(f.screen.id);
  $id('stage').className = f.screen.rotate ? `r${f.screen.rotate}` : '';
  if (fresh && !PREVIEW) { try { localStorage.setItem(FEED_KEY, JSON.stringify(f)); } catch { /* full: the TV still plays */ } }
  if (changed) { st.pid = undefined; next(); tidy(f).catch(() => {}); }
  if (PREVIEW) $id('bar').textContent = `Preview · معاينة — ${f.screen.branch_name} · ${f.screen.slot}${playingLabel() ? ` — ${playingLabel()}` : ''}`;
  return true;
}
async function ask() {
  playsKeep(); playsSend();
  const url = PREVIEW ? `/api/screen/feed?screen_id=${PREVIEW}` : `/api/screen/feed?playing=${encodeURIComponent(playingLabel())}`;
  let r;
  try { r = await fetch(url, { credentials: 'same-origin', cache: 'no-store' }); } catch { return; } // offline: keep playing
  if (r.status === 401) { location.replace('/'); return; } // signed out (a new password was given): the sign-in page
  if (r.status === 403 || r.status === 404) {
    if (!st.feed) idle('This login is not a menu screen, or the screen was switched off. Ask marketing.\nهذا الدخول ليس لشاشة قائمة، أو تم إيقاف الشاشة. تواصل مع التسويق.');
    return;
  }
  if (!r.ok) return;
  // New files can take longer than a minute on a slow line: the screen goes on checking in, but only one set is fetched at a time.
  let f;
  try { f = await r.json(); } catch { return; }
  hear(f);
  if (st.preparing) return;
  st.preparing = true;
  try { await apply(f, true); } finally { st.preparing = false; }
}

// ───────────────────────── start ─────────────────────────
function fullScreen() {
  const el = document.documentElement;
  if (!document.fullscreenElement && el.requestFullscreen) el.requestFullscreen().catch(() => {});
}
let lock = null;
async function keepAwake() { try { if (navigator.wakeLock && !lock) { lock = await navigator.wakeLock.request('screen'); lock.addEventListener('release', () => { lock = null; }); } } catch { /* not offered */ } }

async function start() {
  if (PREVIEW) { $id('bar').hidden = false; document.body.style.cursor = 'default'; }
  else if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
  playsLoad();
  // the last feed this TV saw plays at once, even before the internet answers
  if (!PREVIEW) {
    try { const saved = JSON.parse(localStorage.getItem(FEED_KEY) || 'null'); if (saved) await apply(saved, false); } catch { /* nothing kept */ }
  }
  // ask the TV's browser not to clear the kept files when it is short of space
  try { navigator.storage?.persist?.().catch(() => {}); } catch { /* not offered */ }
  if (!st.feed) idle('Loading… · جارٍ التحميل…');
  await ask();
  setInterval(ask, ASK_EVERY);
  // a time slot starts or ends: switch without waiting for the picture or video to finish
  setInterval(() => { playsTick(); if (st.feed && duePlaylist() !== st.pid) next(); }, 20e3);
  addEventListener('pagehide', playsKeep);
  // once a night (04:00 Riyadh) the page is loaded again, so a TV picks up a newer version of this player
  setInterval(() => { const t = riyadhNow().time; if (!PREVIEW && navigator.onLine && t >= '04:00' && t < '04:10' && Date.now() - st.loadedAt > 20 * 3600e3) location.reload(); }, 5 * 60e3);
  keepAwake();
  document.addEventListener('visibilitychange', () => { if (!document.hidden) keepAwake(); });
  for (const ev of ['keydown', 'click', 'touchend']) document.addEventListener(ev, () => { if (!PREVIEW) fullScreen(); });
}
start();
