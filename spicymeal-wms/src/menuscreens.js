'use strict';
// Menu screens: the TV screens in each branch (usually two) that show the menu. Marketing (and the administrator)
// uploads pictures and videos, puts them in playlists, and chooses what each screen plays and at which times.
// Each screen signs in once with its own SCREEN login and then only plays (public/screen.html). It keeps the files
// on the TV, so it goes on playing when the internet is down, and checks for changes every minute.
// A TV that runs the ERP app is linked by a code instead (src/mstv.js) and plays the same feed.
// The files are kept in 3 MB parts: in the server's file storage when it has one (src/msstore.js), otherwise with the
// other uploads (src/filestore.js). Each file remembers where its parts are, so both kinds work side by side.
const crypto = require('node:crypto');
const S = require('./services');
const { AppError, bad, notFound, conflict, id, audit, now } = S;
const { hashPassword } = require('./crypto');
const { tempPassword } = require('./accounts');
const { putFile, readFile, removeFile } = require('./filestore');
const MSS = require('./msstore');

const ADM = 'ADMIN', MKT = 'MARKETING', SCR = 'SCREEN';
const must = (u) => { if (!u || ![ADM, MKT].includes(u.role)) throw new AppError(403, 'Only the administrator or marketing can do this'); };

// Files are sent and kept in parts of 3 MB: one part fits in one request on Vercel (4.5 MB, with base64 on top).
const PART = 3 * 1024 * 1024;
const TYPES = {
  'image/jpeg': { kind: 'IMAGE', max: 15 * 1024 * 1024, magic: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  'image/png': { kind: 'IMAGE', max: 15 * 1024 * 1024, magic: (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) },
  'image/webp': { kind: 'IMAGE', max: 15 * 1024 * 1024, magic: (b) => b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP' },
  'video/mp4': { kind: 'VIDEO', max: 60 * 1024 * 1024, magic: (b) => b.subarray(4, 8).toString('latin1') === 'ftyp' },
  'video/webm': { kind: 'VIDEO', max: 60 * 1024 * 1024, magic: (b) => b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3 },
};
const MAX_ITEMS = 100;
const MAX_SLOTS = 20;
const { ONLINE_MS, TV_ONLINE_MS, stateOf } = require('./mswatch'); // when a screen counts as online, and its state for the list

const text = (v, max, field) => { const t = String(v ?? '').trim(); if (t.length > max) throw bad(`${field} is too long`); return t; };
const partName = (key, n) => `ms-${key}-${n}`;          // a part kept with the other uploads
const objectName = (key, n) => `media/${key}/${n}`;     // a part kept in the file storage
const STORED = 'STORAGE';
const noStore = () => new AppError(503, 'The file storage is not set up on this server, so this file cannot be reached');
const sumsOf = (m) => { try { const a = JSON.parse(m.sums || '[]'); return Array.isArray(a) ? a : []; } catch { return []; } };
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const validDay = (d) => DAY.test(d) && new Date(d + 'T00:00:00Z').toISOString().slice(0, 10) === d;

// ───────────────────────── what plays when ─────────────────────────
// Riyadh is UTC+3 all year. Days are 0 = Sunday … 6 = Saturday.
function riyadhNow(t = Date.now()) {
  const d = new Date(t + 3 * 3600e3);
  return { day: d.toISOString().slice(0, 10), dow: d.getUTCDay(), time: d.toISOString().slice(11, 16) };
}
// The same rule runs on the screen (public/screen.js), so a screen without internet still switches on time.
function slotMatches(s, at) {
  const inDates = (d) => !(s.from_day && d < s.from_day) && !(s.to_day && d > s.to_day);
  const days = String(s.days || '');
  if (s.start_time < s.end_time) return inDates(at.day) && days.includes(String(at.dow)) && at.time >= s.start_time && at.time < s.end_time;
  // past midnight (22:00 to 02:00): the evening of a chosen day, and the early hours of the day after it. Those early hours
  // belong to the evening before, for the first and last day too: an offer whose last day is the 10th plays until 02:00 on the 11th.
  const before = new Date(Date.parse(`${at.day}T00:00:00Z`) - 864e5).toISOString().slice(0, 10);
  return (inDates(at.day) && days.includes(String(at.dow)) && at.time >= s.start_time) || (inDates(before) && days.includes(String((at.dow + 6) % 7)) && at.time < s.end_time);
}
function playlistAt(screen, slots, at) {
  const hit = [...slots].sort((a, b) => b.id - a.id).find((s) => slotMatches(s, at));
  return hit ? hit.playlist_id : screen.playlist_id;
}

// What a linked TV plays is also kept as a small file in the file storage (src/mstv.js). Every change to what the
// screens play moves this counter, inside the same save, and the file is written again right after and by the minute job.
const touchFeeds = (db) => db.prepare('UPDATE ms_screens SET feed_dirty=feed_dirty+1').run();

// ───────────────────────── screens ─────────────────────────
function screenRows(db) {
  return db.prepare(`SELECT s.*, b.branch_name, b.branch_code, u.email AS username, p.name AS playlist_name
    FROM ms_screens s JOIN branches b ON b.id=s.branch_id JOIN users u ON u.id=s.user_id LEFT JOIN ms_playlists p ON p.id=s.playlist_id
    ORDER BY s.active DESC, b.branch_name, s.slot`).all();
}

// Every screen with what it plays now and how it is doing (src/mswatch.js). A linked TV's content version is worked out
// here, to tell whether the TV has taken the latest change.
function screenList(db) {
  const at = riyadhNow();
  const slots = db.prepare('SELECT * FROM ms_slots ORDER BY id').all();
  const names = new Map(db.prepare('SELECT id, name FROM ms_playlists').all().map((p) => [p.id, p.name]));
  const t = Date.now();
  const tvs = new Map(db.prepare(`SELECT d.*, u.name AS linked_by_name FROM ms_devices d LEFT JOIN users u ON u.id=d.linked_by WHERE d.status='LINKED'`).all().map((d) => [d.screen_id, d]));
  return screenRows(db).map((s) => {
    const mine = slots.filter((x) => x.screen_id === s.id);
    const pid = playlistAt(s, mine, at);
    const d = tvs.get(s.id);
    const how = stateOf(s, d, d && s.active ? feedBody(db, s).version : null, t);
    return { id: s.id, branch_id: s.branch_id, branch_name: s.branch_name, slot: s.slot, name: s.name, username: s.username, active: s.active, rotate: s.rotate,
      playlist_id: s.playlist_id, playlist_name: s.playlist_name, slots: mine.length,
      now_playlist_id: pid, now_playlist_name: pid ? names.get(pid) ?? null : null, now_from_slot: !!pid && pid !== s.playlist_id,
      last_seen_at: s.last_seen_at, last_playing: s.last_playing, ...how,
      tv: d ? { model: d.model, os: d.os, app_version: d.app_version, linked_at: d.linked_at, linked_by_name: d.linked_by_name, last_seen_at: d.last_seen_at,
        free_mb: d.free_mb, files_ready: d.files_ready, files_total: d.files_total, problem: d.problem, problem_at: d.problem_at, up_since: d.up_since, synced_at: d.synced_at } : null };
  });
}
const totalsOf = (screens) => {
  const on = screens.filter((s) => s.active);
  return { screens: on.length, online: on.filter((s) => s.state === 'online').length, warning: on.filter((s) => s.state === 'warning').length,
    offline: on.filter((s) => s.state === 'offline').length, empty: on.filter((s) => !s.now_playlist_id).length };
};

function overview(db, user) {
  must(user);
  const screens = screenList(db);
  const branches = db.prepare('SELECT id, branch_name FROM branches WHERE active=1 ORDER BY branch_name').all();
  const used = db.prepare("SELECT COALESCE(SUM(size),0) n FROM ms_media WHERE status='READY'").get().n;
  return { screens, branches, now: riyadhNow(), totals: { ...totalsOf(screens), storage_bytes: Number(used) } };
}

/** A branch account's own screens, to look at only: what each plays and whether it is on. No logins, nothing to change;
 *  of the TV only what went wrong with a file, so the branch reads the same reason as the office. */
function mine(db, user) {
  if (!user || user.role !== 'BRANCH') throw new AppError(403, 'Only a branch account can do this');
  const screens = screenList(db).filter((s) => s.active && user.branch_id != null && s.branch_id === user.branch_id)
    .map((s) => ({ id: s.id, branch_name: s.branch_name, slot: s.slot, name: s.name, now_playlist_name: s.now_playlist_name, last_playing: s.last_playing,
      last_seen_at: s.last_seen_at, state: s.state, online: s.online, in_sync: s.in_sync, warnings: s.warnings, tv: s.tv ? { problem: s.tv.problem } : null }));
  return { screens };
}

function uniqueUsername(db, base) {
  for (let i = 0; i < 100; i += 1) {
    const u = i ? `${base}-${i + 1}` : base;
    if (!db.prepare('SELECT 1 FROM users WHERE email=?').get(u)) return u;
  }
  throw conflict('Could not find a free username');
}
const slugOf = (v) => String(v || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 16).replace(/-+$/, '');
const shortName = (b) => slugOf(b.branch_name) || slugOf(b.branch_code) || `b${b.id}`; // screen-alsaif-1 (an Arabic name falls back to the code)

// Adds screen logins: every chosen branch × every chosen screen number that does not have one yet.
// The passwords are shown once; a screen does not have to change its password (nobody types on a TV twice).
function addScreens(db, user, body) {
  must(user);
  const branchIds = [...new Set(S.arr(body.branch_ids, 'branches').map((x) => id(x, 'branch')))];
  const slotNos = [...new Set(S.arr(body.slots ?? [1, 2], 'screens').map(Number))];
  if (!branchIds.length) throw bad('Choose at least one branch');
  if (!slotNos.length || slotNos.some((n) => !Number.isInteger(n) || n < 1 || n > 9)) throw bad('Screen numbers are 1 to 9');
  const playlistId = body.playlist_id ? activePlaylist(db, body.playlist_id).id : null;
  return db.tx(() => {
    const made = [];
    for (const bid of branchIds) {
      const b = db.prepare('SELECT * FROM branches WHERE id=? AND active=1').get(bid);
      if (!b) throw bad('Choose the branch');
      for (const slot of slotNos) {
        if (db.prepare('SELECT 1 FROM ms_screens WHERE branch_id=? AND slot=?').get(bid, slot)) continue;
        const username = uniqueUsername(db, `screen-${shortName(b)}-${slot}`);
        const password = tempPassword();
        const uid = Number(db.prepare("INSERT INTO users (name, email, password_hash, role, branch_id, must_change_password) VALUES (?,?,?,'SCREEN',?,0)")
          .run(`${b.branch_name} — Menu screen ${slot}`, username, hashPassword(password), bid).lastInsertRowid);
        const sid = Number(db.prepare('INSERT INTO ms_screens (branch_id, slot, user_id, playlist_id, created_by, created_at) VALUES (?,?,?,?,?,?)')
          .run(bid, slot, uid, playlistId, user.id, now()).lastInsertRowid);
        audit(db, user, 'MS_SCREEN_ADD', 'ms_screens', sid, `Menu screen ${slot} added for ${b.branch_name} (login ${username})`);
        made.push({ id: sid, branch_name: b.branch_name, slot, username, password });
      }
    }
    return { made };
  });
}

function getScreen(db, screenId) {
  const s = db.prepare('SELECT s.*, b.branch_name FROM ms_screens s JOIN branches b ON b.id=s.branch_id WHERE s.id=?').get(id(screenId, 'screen'));
  if (!s) throw notFound('Screen not found');
  return s;
}

function updateScreen(db, user, screenId, body) {
  must(user);
  const s = getScreen(db, screenId);
  const name = body.name === undefined ? s.name : text(body.name, 60, 'Name') || null;
  const playlistId = body.playlist_id === undefined ? s.playlist_id : body.playlist_id ? activePlaylist(db, body.playlist_id).id : null;
  const rotate = body.rotate === undefined ? s.rotate : Number(body.rotate);
  if (![0, 90, 180, 270].includes(rotate)) throw bad('Turn the picture by 0, 90, 180 or 270 degrees');
  const active = body.active === undefined ? s.active : body.active ? 1 : 0;
  return db.tx(() => {
    db.prepare('UPDATE ms_screens SET name=?, playlist_id=?, rotate=?, active=? WHERE id=?').run(name, playlistId, rotate, active, s.id);
    touchFeeds(db);
    if (active !== s.active) {
      db.prepare('UPDATE users SET active=? WHERE id=?').run(active, s.user_id);
      if (!active) db.prepare('DELETE FROM sessions WHERE user_id=?').run(s.user_id);
    }
    audit(db, user, 'MS_SCREEN_EDIT', 'ms_screens', s.id, `Menu screen ${s.slot} of ${s.branch_name} changed${active !== s.active ? (active ? ' (switched on)' : ' (switched off)') : ''}`);
    return { ok: true };
  });
}

// One playlist for many screens at once (for example every screen 1 in every branch).
function setPlaylistMany(db, user, body) {
  must(user);
  const ids = [...new Set(S.arr(body.screen_ids, 'screens').map((x) => id(x, 'screen')))];
  if (!ids.length) throw bad('Choose at least one screen');
  const pid = body.playlist_id ? activePlaylist(db, body.playlist_id).id : null;
  return db.tx(() => {
    for (const sid of ids) { getScreen(db, sid); db.prepare('UPDATE ms_screens SET playlist_id=? WHERE id=?').run(pid, sid); }
    touchFeeds(db);
    audit(db, user, 'MS_SCREEN_PLAYLIST', 'ms_screens', null, `Usual playlist set on ${ids.length} menu screen(s)`);
    return { changed: ids.length };
  });
}

// A new password for a screen (a new TV, or the old one should stop). The screen is signed out at once.
function newPassword(db, user, screenId) {
  must(user);
  const s = getScreen(db, screenId);
  const password = tempPassword();
  return db.tx(() => {
    db.prepare('UPDATE users SET password_hash=?, must_change_password=0, login_failures=0, login_failed_since=NULL, locked_until=NULL WHERE id=?').run(hashPassword(password), s.user_id);
    db.prepare('DELETE FROM sessions WHERE user_id=?').run(s.user_id);
    audit(db, user, 'MS_SCREEN_PASSWORD', 'ms_screens', s.id, `New password for menu screen ${s.slot} of ${s.branch_name}`);
    const username = db.prepare('SELECT email FROM users WHERE id=?').get(s.user_id).email;
    return { made: [{ id: s.id, branch_name: s.branch_name, slot: s.slot, username, password }] };
  });
}

// ───────────────────────── time slots ─────────────────────────
function listSlots(db, user, screenId) {
  must(user);
  const s = getScreen(db, screenId);
  return { screen: { id: s.id, branch_name: s.branch_name, slot: s.slot, name: s.name },
    slots: db.prepare('SELECT x.*, p.name AS playlist_name FROM ms_slots x JOIN ms_playlists p ON p.id=x.playlist_id WHERE x.screen_id=? ORDER BY x.id DESC').all(s.id) };
}

function addSlots(db, user, body) {
  must(user);
  const ids = [...new Set(S.arr(body.screen_ids, 'screens').map((x) => id(x, 'screen')))];
  if (!ids.length) throw bad('Choose at least one screen');
  const p = activePlaylist(db, body.playlist_id);
  const days = [...new Set(String(body.days ?? '').split(''))].filter((d) => /^[0-6]$/.test(d)).sort().join('');
  if (!days) throw bad('Choose at least one day');
  const start = String(body.start_time || ''), end = String(body.end_time || '');
  if (!TIME.test(start) || !TIME.test(end)) throw bad('Times are written like 06:00 or 23:30');
  if (start === end) throw bad('The start and end times must be different');
  const from = body.from_day ? String(body.from_day) : null, to = body.to_day ? String(body.to_day) : null;
  if ((from && !validDay(from)) || (to && !validDay(to))) throw bad('Invalid date');
  if (from && to && to < from) throw bad('The last day is before the first day');
  return db.tx(() => {
    for (const sid of ids) {
      getScreen(db, sid);
      if (db.prepare('SELECT COUNT(*) n FROM ms_slots WHERE screen_id=?').get(sid).n >= MAX_SLOTS) throw conflict(`A screen can have at most ${MAX_SLOTS} time slots`);
      db.prepare('INSERT INTO ms_slots (screen_id, playlist_id, days, start_time, end_time, from_day, to_day, created_by, created_at) VALUES (?,?,?,?,?,?,?,?,?)')
        .run(sid, p.id, days, start, end, from, to, user.id, now());
    }
    touchFeeds(db);
    audit(db, user, 'MS_SLOT_ADD', 'ms_slots', null, `Time slot ${start}–${end} with "${p.name}" added to ${ids.length} menu screen(s)`);
    return { added: ids.length };
  });
}

function removeSlot(db, user, slotId) {
  must(user);
  const x = db.prepare('SELECT * FROM ms_slots WHERE id=?').get(id(slotId, 'time slot'));
  if (!x) throw notFound('Time slot not found');
  return db.tx(() => {
    db.prepare('DELETE FROM ms_slots WHERE id=?').run(x.id);
    touchFeeds(db);
    audit(db, user, 'MS_SLOT_REMOVE', 'ms_slots', x.id, `Time slot ${x.start_time}–${x.end_time} removed from menu screen #${x.screen_id}`);
    return { ok: true };
  });
}

// ───────────────────────── playlists ─────────────────────────
function activePlaylist(db, pid) {
  const p = db.prepare('SELECT * FROM ms_playlists WHERE id=? AND active=1').get(id(pid, 'playlist'));
  if (!p) throw bad('Choose a playlist');
  return p;
}

function listPlaylists(db, user) {
  must(user);
  const rows = db.prepare('SELECT * FROM ms_playlists ORDER BY active DESC, name').all();
  const items = db.prepare(`SELECT i.*, m.title, m.kind, m.status FROM ms_playlist_items i JOIN ms_media m ON m.id=i.media_id ORDER BY i.playlist_id, i.position`).all();
  const screens = db.prepare('SELECT playlist_id, COUNT(*) n FROM ms_screens WHERE active=1 AND playlist_id IS NOT NULL GROUP BY playlist_id').all();
  const slots = db.prepare('SELECT playlist_id, COUNT(DISTINCT screen_id) n FROM ms_slots GROUP BY playlist_id').all();
  return { playlists: rows.map((p) => {
    const mine = items.filter((i) => i.playlist_id === p.id);
    return { ...p, items: mine, pictures: mine.filter((i) => i.kind === 'IMAGE').length, videos: mine.filter((i) => i.kind === 'VIDEO').length,
      picture_seconds: mine.filter((i) => i.kind === 'IMAGE').reduce((a, i) => a + i.seconds, 0),
      screens: Number(screens.find((x) => x.playlist_id === p.id)?.n || 0), slot_screens: Number(slots.find((x) => x.playlist_id === p.id)?.n || 0) };
  }) };
}

function savePlaylist(db, user, pid, body) {
  must(user);
  const old = pid ? db.prepare('SELECT * FROM ms_playlists WHERE id=?').get(id(pid, 'playlist')) : null;
  if (pid && !old) throw notFound('Playlist not found');
  const name = body.name === undefined && old ? old.name : text(body.name, 80, 'Name');
  if (!name) throw bad('Name is required');
  const active = body.active === undefined ? (old ? old.active : 1) : body.active ? 1 : 0;
  let items = null;
  if (body.items !== undefined || !old) {
    items = S.arr(body.items ?? [], 'items').map((x) => ({ media_id: id(x?.media_id, 'picture or video'), seconds: Math.round(Number(x?.seconds ?? 10)) }));
    if (items.length > MAX_ITEMS) throw bad(`At most ${MAX_ITEMS} pictures and videos in one playlist`);
    for (const it of items) {
      if (!Number.isInteger(it.seconds) || it.seconds < 3 || it.seconds > 3600) throw bad('Each picture shows for 3 to 3600 seconds');
      if (!db.prepare("SELECT 1 FROM ms_media WHERE id=? AND status='READY'").get(it.media_id)) throw bad('A picture or video in the list is not ready or was removed');
    }
  }
  if (old && old.active && !active) {
    const n = db.prepare('SELECT COUNT(*) n FROM ms_screens WHERE playlist_id=?').get(old.id).n + db.prepare('SELECT COUNT(*) n FROM ms_slots WHERE playlist_id=?').get(old.id).n;
    if (n) throw conflict('Screens still use this playlist. Give them another one first.');
  }
  return db.tx(() => {
    let plid = old?.id;
    if (old) db.prepare('UPDATE ms_playlists SET name=?, active=?, updated_at=? WHERE id=?').run(name, active, now(), old.id);
    else plid = Number(db.prepare('INSERT INTO ms_playlists (name, active, created_by, created_at) VALUES (?,?,?,?)').run(name, active, user.id, now()).lastInsertRowid);
    if (items) {
      db.prepare('DELETE FROM ms_playlist_items WHERE playlist_id=?').run(plid);
      items.forEach((it, i) => db.prepare('INSERT INTO ms_playlist_items (playlist_id, media_id, position, seconds) VALUES (?,?,?,?)').run(plid, it.media_id, i + 1, it.seconds));
    }
    db.prepare('UPDATE ms_playlists SET updated_at=? WHERE id=?').run(now(), plid);
    touchFeeds(db);
    audit(db, user, old ? 'MS_PLAYLIST_EDIT' : 'MS_PLAYLIST_ADD', 'ms_playlists', plid, `Menu playlist "${name}" ${old ? 'changed' : 'added'}`);
    return { id: plid };
  });
}

// ───────────────────────── pictures and videos ─────────────────────────
async function listMedia(db, user, store = MSS.fromEnv()) {
  must(user);
  // an upload left half-way for a day is dropped (the parts already sent are deleted)
  const stale = db.prepare("SELECT * FROM ms_media WHERE status='UPLOADING' AND created_at < ?").all(new Date(Date.now() - 86400e3).toISOString());
  for (const m of stale) { try { await dropFiles(db, m, store); } catch { /* the storage is away: tried again the next time the list opens */ } }
  const used = db.prepare('SELECT media_id, COUNT(DISTINCT playlist_id) n FROM ms_playlist_items GROUP BY media_id').all();
  return { part_size: PART, kept_in: store ? STORED : 'FILES', types: Object.fromEntries(Object.entries(TYPES).map(([k, v]) => [k, { kind: v.kind, max: v.max }])),
    media: db.prepare("SELECT id, title, kind, mime, size, parts, file_key, status, created_at FROM ms_media WHERE status='READY' ORDER BY id DESC").all()
      .map((m) => ({ ...m, playlists: Number(used.find((u) => u.media_id === m.id)?.n || 0) })) };
}

// The parts go first and the file is marked as removed after: if the storage does not answer, nothing has changed and
// removing can be tried again. (One part more than counted, because a part may be kept just before its count is.)
async function dropFiles(db, m, store) {
  if (m.store === STORED) {
    if (!store) throw noStore();
    // marked as removed before the storage is asked: while its files are going, nothing can put it into a playlist.
    // A storage that fails gives the file back as it was, so the delete can be tried again.
    db.prepare("UPDATE ms_media SET status='REMOVED' WHERE id=?").run(m.id);
    try {
      await store.remove(Array.from({ length: Math.min(m.parts, m.parts_done + 1) }, (_, n) => objectName(m.file_key, n)));
    } catch (e) {
      db.prepare("UPDATE ms_media SET status=? WHERE id=? AND status='REMOVED'").run(m.status, m.id);
      throw e;
    }
  } else {
    for (let n = 0; n < m.parts_done; n += 1) removeFile(db, partName(m.file_key, n));
  }
  db.prepare("UPDATE ms_media SET status='REMOVED', parts_done=0 WHERE id=?").run(m.id);
}

// Step 1 of an upload: what the file is. Then its parts are sent one by one, in order (addPart).
function startUpload(db, user, body, store = MSS.fromEnv()) {
  must(user);
  const mime = String(body.mime || '').toLowerCase();
  const t = TYPES[mime];
  if (!t) throw bad('Pictures must be JPEG, PNG or WebP; videos must be MP4 or WebM');
  const size = Number(body.size);
  if (!Number.isInteger(size) || size <= 0) throw bad('The file is empty');
  if (size > t.max) throw new AppError(413, t.kind === 'VIDEO' ? `A video can be at most ${t.max / 1048576} MB. Make it shorter or smaller first.` : `A picture can be at most ${t.max / 1048576} MB`);
  const title = text(body.title, 120, 'Title') || (t.kind === 'VIDEO' ? 'Video' : 'Picture');
  const key = crypto.randomBytes(12).toString('hex');
  const parts = Math.ceil(size / PART);
  const mid = Number(db.prepare('INSERT INTO ms_media (title, kind, mime, size, parts, file_key, store, created_by, created_at) VALUES (?,?,?,?,?,?,?,?,?)')
    .run(title, t.kind, mime, size, parts, key, store ? STORED : 'FILES', user.id, now()).lastInsertRowid);
  return { id: mid, parts, part_size: PART };
}

// A part is checked, kept, and only then counted. In the file storage the keeping is a call to another server, so it
// happens before the count is written: a part cut off half-way, or kept but not counted, can simply be sent again.
async function addPart(db, user, mediaId, partNo, body, store = MSS.fromEnv()) {
  must(user);
  const first = checkPart(db, mediaId, partNo, body);
  if (first.answer) return first.answer;
  if (first.m.store === STORED) {
    if (!store) throw noStore();
    await store.put(objectName(first.m.file_key, first.n), first.buf);
  }
  return db.tx(() => {
    const { m, n, buf, answer } = checkPart(db, mediaId, partNo, body); // again: another request may have counted this part meanwhile
    if (answer) return answer;
    if (m.store !== STORED) putFile(db, partName(m.file_key, n), buf);
    const done = n + 1, status = done === m.parts ? 'READY' : 'UPLOADING';
    const sums = [...sumsOf(m).slice(0, n), crypto.createHash('sha256').update(buf).digest('hex')];
    db.prepare('UPDATE ms_media SET parts_done=?, status=?, sums=? WHERE id=?').run(done, status, JSON.stringify(sums), m.id);
    if (status === 'READY') audit(db, user, 'MS_MEDIA_ADD', 'ms_media', m.id, `${m.kind === 'VIDEO' ? 'Video' : 'Picture'} "${m.title}" added for the menu screens`);
    return { status, parts_done: done };
  });
}
function checkPart(db, mediaId, partNo, body) {
  const m = db.prepare('SELECT * FROM ms_media WHERE id=?').get(id(mediaId, 'file'));
  if (!m || m.status === 'REMOVED') throw notFound('Upload not found. Start it again.');
  const n = Number(partNo);
  if (!Number.isInteger(n) || n < 0 || n >= m.parts) throw bad('Invalid part');
  if (n < m.parts_done) return { answer: { status: m.status, parts_done: m.parts_done } }; // sent twice (a retry): already kept
  if (n > m.parts_done) throw conflict('Parts must be sent in order');
  const buf = Buffer.from(String(body.data || '').replace(/^data:[^,]*,/, ''), 'base64');
  const want = n < m.parts - 1 ? PART : m.size - PART * (m.parts - 1);
  if (buf.length !== want) throw bad('This part of the file did not arrive whole. Try again.');
  if (n === 0 && !TYPES[m.mime].magic(buf)) throw bad(m.kind === 'VIDEO' ? 'That file is not an MP4 or WebM video' : 'That file is not a JPEG, PNG or WebP picture');
  return { m, n, buf };
}

function renameMedia(db, user, mediaId, body) {
  must(user);
  const m = db.prepare("SELECT * FROM ms_media WHERE id=? AND status='READY'").get(id(mediaId, 'file'));
  if (!m) throw notFound('Not found');
  const title = text(body.title, 120, 'Title');
  if (!title) throw bad('Title is required');
  db.prepare('UPDATE ms_media SET title=? WHERE id=?').run(title, m.id);
  return { ok: true };
}

// Removing frees the space; only a file that no playlist uses can be removed.
async function removeMedia(db, user, mediaId, store = MSS.fromEnv()) {
  must(user);
  const m = db.prepare("SELECT * FROM ms_media WHERE id=? AND status<>'REMOVED'").get(id(mediaId, 'file'));
  if (!m) throw notFound('Not found');
  if (db.prepare('SELECT 1 FROM ms_playlist_items WHERE media_id=?').get(m.id)) throw conflict('A playlist uses this. Take it out of the playlist first.');
  await dropFiles(db, m, store);
  audit(db, user, 'MS_MEDIA_REMOVE', 'ms_media', m.id, `"${m.title}" removed from the menu screens files`);
  return { ok: true };
}

// One part of a file, for the screens (and for marketing to look at). The key in the address is random.
async function getPart(db, user, key, partNo, store = MSS.fromEnv()) {
  if (![ADM, MKT, SCR].includes(user?.role)) throw new AppError(403, 'You do not have access to this');
  const m = db.prepare("SELECT * FROM ms_media WHERE file_key=? AND status='READY'").get(String(key));
  const n = Number(partNo);
  if (!m || !Number.isInteger(n) || n < 0 || n >= m.parts) throw notFound('Not found');
  const mime = m.parts === 1 ? m.mime : 'application/octet-stream';
  if (m.store === STORED) {
    if (!store) throw noStore();
    const data = await store.get(objectName(m.file_key, n));
    if (!data) throw notFound('Not found');
    return { data, mime };
  }
  const f = readFile(db, partName(m.file_key, n));
  if (!f) throw notFound('Not found');
  return { ...f, mime };
}

// ───────────────────────── the screen itself ─────────────────────────
// Everything a screen needs to play by itself: its usual playlist, its time slots, those playlists and their files.
// A screen asks every minute; it is marked as seen and says what it is showing. Marketing can look at any screen.
function feed(db, user, query = {}) {
  let s;
  if (user?.role === SCR) {
    s = db.prepare('SELECT * FROM ms_screens WHERE user_id=?').get(user.id);
    if (!s || !s.active) throw notFound('This screen is not set up. Ask marketing.');
    const playing = text(String(query.playing ?? '').slice(0, 120), 120, 'Playing') || null;
    db.prepare('UPDATE ms_screens SET last_seen_at=?, last_playing=? WHERE id=?').run(now(), playing, s.id);
  } else {
    must(user);
    s = getScreen(db, query.screen_id);
  }
  return { ...feedBody(db, s), server_time: new Date().toISOString() };
}

// What one screen plays, with a version that moves only when something in it changes.
function feedBody(db, s) {
  const b = db.prepare('SELECT branch_name FROM branches WHERE id=?').get(s.branch_id);
  const slots = db.prepare('SELECT id, playlist_id, days, start_time, end_time, from_day, to_day FROM ms_slots WHERE screen_id=? ORDER BY id DESC').all(s.id);
  const pids = [...new Set([s.playlist_id, ...slots.map((x) => x.playlist_id)].filter(Boolean))];
  const playlists = {}, media = {};
  for (const pid of pids) {
    const p = db.prepare('SELECT id, name FROM ms_playlists WHERE id=? AND active=1').get(pid);
    if (!p) continue;
    const items = db.prepare(`SELECT i.media_id, i.seconds, m.kind, m.mime, m.size, m.parts, m.file_key, m.sums FROM ms_playlist_items i JOIN ms_media m ON m.id=i.media_id
      WHERE i.playlist_id=? AND m.status='READY' ORDER BY i.position`).all(pid);
    playlists[pid] = { name: p.name, items: items.map((i) => ({ media_id: i.media_id, seconds: i.seconds })) };
    for (const i of items) {
      const sums = sumsOf(i); // the SHA-256 of each part, for a player that checks what it downloaded (files from before have none)
      media[i.media_id] = { kind: i.kind, mime: i.mime, size: i.size, parts: i.parts, key: i.file_key, ...(sums.length === i.parts ? { sums } : {}) };
    }
  }
  const body = { screen: { id: s.id, slot: s.slot, name: s.name, branch_name: b?.branch_name, rotate: s.rotate },
    playlist_id: s.playlist_id, slots, playlists, media };
  const version = crypto.createHash('sha1').update(JSON.stringify(body)).digest('hex').slice(0, 16);
  return { ...body, version };
}

module.exports = { overview, mine, addScreens, updateScreen, setPlaylistMany, newPassword, listSlots, addSlots, removeSlot,
  listPlaylists, savePlaylist, listMedia, startUpload, addPart, renameMedia, removeMedia, getPart, feed,
  feedBody, getScreen, must, partName, slotMatches, playlistAt, riyadhNow, PART, objectName, TV_ONLINE_MS };
