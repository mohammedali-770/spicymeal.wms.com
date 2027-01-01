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
const MSA = require('./msapp');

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
const { TIME, riyadhNow, slotMatches, closedAt, closedOf } = require('./mstime');
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const validDay = (d) => DAY.test(d) && new Date(d + 'T00:00:00Z').toISOString().slice(0, 10) === d;

// ───────────────────────── what plays when ─────────────────────────
// The clock rules are in src/mstime.js. Besides its usual playlist a screen has its own time slots and the campaigns that
// reach it (src/msplan.js). Each of those is an entry with a rank: a time slot 0, a campaign its priority (1 to 3). Of the
// entries that match the moment, the highest rank plays, and of two with the same rank the one added last. With no
// entry the screen plays its usual playlist, and a screen without one plays the default playlist. In its closed hours a
// screen is black whatever else says. The players run the same rule on the same entries, so they need no internet for it.
// An urgent message (src/msurgent.js) goes ahead of all of it except the closed hours, until its end time; of two on one
// screen the one sent last shows.
const ALL_DAY = { start_time: '00:00', end_time: '24:00' };
/** Everything that decides what the screens play, read once: time slots, campaigns with the screens they reach, the default. */
function planData(db, nowMs = Date.now()) {
  const slots = db.prepare('SELECT id, screen_id, playlist_id, days, start_time, end_time, from_day, to_day FROM ms_slots ORDER BY id DESC').all();
  const campaigns = db.prepare(`SELECT c.id, c.name, c.playlist_id, c.priority, c.everywhere, c.days, c.start_time, c.end_time, c.from_day, c.to_day
    FROM ms_campaigns c JOIN ms_playlists p ON p.id=c.playlist_id AND p.active=1 WHERE c.active=1 AND c.ended_at IS NULL ORDER BY c.id DESC`).all();
  const reach = new Map(campaigns.map((c) => [c.id, new Set()]));
  for (const t of db.prepare(`SELECT t.campaign_id, t.screen_id FROM ms_campaign_targets t WHERE t.screen_id IS NOT NULL
    UNION SELECT t.campaign_id, g.screen_id FROM ms_campaign_targets t JOIN ms_group_screens g ON g.group_id=t.group_id`).all()) reach.get(t.campaign_id)?.add(Number(t.screen_id));
  const def = db.prepare('SELECT id FROM ms_playlists WHERE is_default=1 AND active=1 ORDER BY id LIMIT 1').get();
  const urgent = db.prepare(`SELECT u.id, u.kind, u.title, u.body, u.media_id, u.playlist_id, u.everywhere, u.ends_at, m.title AS media_title FROM ms_urgent u
    LEFT JOIN ms_media m ON m.id=u.media_id WHERE u.ended_at IS NULL AND u.ends_at > ? ORDER BY u.id DESC`).all(new Date(nowMs).toISOString());
  const told = new Map(urgent.map((u) => [u.id, new Set()]));
  if (urgent.length) for (const t of db.prepare('SELECT urgent_id, screen_id FROM ms_urgent_screens').all()) told.get(t.urgent_id)?.add(Number(t.screen_id));
  return { slots, campaigns, reach, default_id: def ? def.id : null, urgent, told };
}
/** The urgent message a screen shows now (the one sent last), or null. */
const urgentOf = (plan, s) => plan.urgent.find((u) => u.everywhere || plan.told.get(u.id).has(s.id)) || null;
/** A short name for an urgent message in the lists: the title or the first words of a text, the picture's or the playlist's name. */
const urgentLabel = (u, names) => (u.kind === 'TEXT' ? String(u.title || u.body || '').slice(0, 80) : u.kind === 'PLAYLIST' ? names?.get(u.playlist_id) ?? null : u.media_title ?? null);
/** One screen's entries, the winner first within what matches: campaigns by priority, then its own time slots. */
function entriesOf(plan, s) {
  const mine = plan.slots.filter((x) => x.screen_id === s.id).map((x) => ({ id: x.id, rank: 0, playlist_id: x.playlist_id, days: x.days,
    start_time: x.start_time, end_time: x.end_time, from_day: x.from_day, to_day: x.to_day }));
  const camps = plan.campaigns.filter((c) => c.everywhere || plan.reach.get(c.id).has(s.id)).map((c) => ({ id: c.id, rank: c.priority, name: c.name,
    playlist_id: c.playlist_id, days: c.days, ...(c.start_time ? { start_time: c.start_time, end_time: c.end_time } : ALL_DAY), from_day: c.from_day, to_day: c.to_day }));
  return [...camps, ...mine].sort((a, b) => b.rank - a.rank || b.id - a.id);
}
/** What a screen plays at a moment: { playlist_id, from: 'urgent' | 'campaign' | 'slot' | 'usual' | 'default' | null,
 *  name (of the campaign), closed, urgent (the message, when one shows) }. The urgent messages are the ones that were
 *  running when the plan was read. */
function playsAt(plan, s, at, entries = entriesOf(plan, s)) {
  if (closedAt(s, at)) return { playlist_id: null, from: null, name: null, closed: true };
  const u = urgentOf(plan, s);
  if (u) return { playlist_id: u.kind === 'PLAYLIST' ? u.playlist_id : null, from: 'urgent', name: null, closed: false, urgent: u };
  const hit = entries.find((e) => slotMatches(e, at));
  if (hit) return { playlist_id: hit.playlist_id, from: hit.rank ? 'campaign' : 'slot', name: hit.name ?? null, closed: false };
  if (s.playlist_id) return { playlist_id: s.playlist_id, from: 'usual', name: null, closed: false };
  return { playlist_id: plan.default_id, from: plan.default_id ? 'default' : null, name: null, closed: false };
}
// the older, narrower question (a screen and its own time slots), still asked by tests and tools
function playlistAt(screen, slots, at) {
  const hit = [...slots].sort((a, b) => b.id - a.id).find((x) => slotMatches(x, at));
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
  const plan = planData(db);
  const names = new Map(db.prepare('SELECT id, name FROM ms_playlists').all().map((p) => [p.id, p.name]));
  const t = Date.now(), app = MSA.newest(db);
  const tvs = new Map(db.prepare(`SELECT d.*, u.name AS linked_by_name FROM ms_devices d LEFT JOIN users u ON u.id=d.linked_by WHERE d.status='LINKED'`).all().map((d) => [d.screen_id, d]));
  return screenRows(db).map((s) => {
    const entries = entriesOf(plan, s);
    const now_ = playsAt(plan, s, at, entries), pid = now_.playlist_id;
    const d = tvs.get(s.id);
    const how = stateOf(s, d, d && s.active ? feedBody(db, s, plan).version : null, t);
    return { id: s.id, branch_id: s.branch_id, branch_name: s.branch_name, slot: s.slot, name: s.name, username: s.username, active: s.active, rotate: s.rotate,
      playlist_id: s.playlist_id, playlist_name: s.playlist_name, slots: entries.filter((e) => !e.rank).length, campaigns: entries.filter((e) => e.rank).length,
      closed_from: s.closed_from || null, closed_to: s.closed_to || null, closed_now: now_.closed,
      now_playlist_id: pid, now_playlist_name: pid ? names.get(pid) ?? null : null, now_from: now_.from, now_campaign_name: now_.name, now_from_slot: now_.from === 'slot',
      now_urgent: now_.urgent ? { id: now_.urgent.id, kind: now_.urgent.kind, label: urgentLabel(now_.urgent, names), ends_at: now_.urgent.ends_at } : null,
      last_seen_at: s.last_seen_at, last_playing: s.last_playing, ...how,
      tv: d ? { model: d.model, os: d.os, app_version: d.app_version, linked_at: d.linked_at, linked_by_name: d.linked_by_name, last_seen_at: d.last_seen_at,
        free_mb: d.free_mb, files_ready: d.files_ready, files_total: d.files_total, problem: d.problem, problem_at: d.problem_at, up_since: d.up_since, synced_at: d.synced_at, app_state: MSA.stateOf(d, app) } : null };
  });
}
const totalsOf = (screens) => {
  const on = screens.filter((s) => s.active);
  return { screens: on.length, online: on.filter((s) => s.state === 'online').length, warning: on.filter((s) => s.state === 'warning').length,
    offline: on.filter((s) => s.state === 'offline').length, empty: on.filter((s) => !s.now_playlist_id && !s.closed_now && !s.now_urgent).length };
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
    .map((s) => ({ id: s.id, branch_name: s.branch_name, slot: s.slot, name: s.name, now_playlist_name: s.now_playlist_name, last_playing: s.last_playing, now_urgent: s.now_urgent,
      last_seen_at: s.last_seen_at, state: s.state, online: s.online, in_sync: s.in_sync, warnings: s.warnings, closed_now: s.closed_now, closed_from: s.closed_from, closed_to: s.closed_to, tv: s.tv ? { problem: s.tv.problem } : null }));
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
  const closed = body.closed_from === undefined && body.closed_to === undefined ? { from: s.closed_from || null, to: s.closed_to || null } : closedHours(body);
  return db.tx(() => {
    db.prepare('UPDATE ms_screens SET name=?, playlist_id=?, rotate=?, active=?, closed_from=?, closed_to=? WHERE id=?').run(name, playlistId, rotate, active, closed.from, closed.to, s.id);
    touchFeeds(db);
    if (active !== s.active) {
      db.prepare('UPDATE users SET active=? WHERE id=?').run(active, s.user_id);
      if (!active) db.prepare('DELETE FROM sessions WHERE user_id=?').run(s.user_id);
    }
    audit(db, user, 'MS_SCREEN_EDIT', 'ms_screens', s.id, `Menu screen ${s.slot} of ${s.branch_name} changed${active !== s.active ? (active ? ' (switched on)' : ' (switched off)') : ''}`);
    return { ok: true };
  });
}

// Closed hours: one stretch a day in which the screen is black (and is not reported as offline). Both times, or neither.
function closedHours(body) {
  const from = String(body.closed_from || ''), to = String(body.closed_to || '');
  if (!from && !to) return { from: null, to: null };
  if (!TIME.test(from) || !TIME.test(to)) throw bad('Times are written like 06:00 or 23:30');
  if (from === to) throw bad('The start and end times must be different');
  return { from, to };
}
function setClosedMany(db, user, body) {
  must(user);
  const ids = [...new Set(S.arr(body.screen_ids, 'screens').map((x) => id(x, 'screen')))];
  if (!ids.length) throw bad('Choose at least one screen');
  const c = closedHours(body);
  return db.tx(() => {
    for (const sid of ids) { getScreen(db, sid); db.prepare('UPDATE ms_screens SET closed_from=?, closed_to=? WHERE id=?').run(c.from, c.to, sid); }
    touchFeeds(db);
    audit(db, user, 'MS_SCREEN_CLOSED', 'ms_screens', null, c.from ? `Closed hours ${c.from}–${c.to} set on ${ids.length} menu screen(s)` : `Closed hours removed from ${ids.length} menu screen(s)`);
    return { changed: ids.length };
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
  const camps = db.prepare('SELECT playlist_id, COUNT(*) n FROM ms_campaigns WHERE ended_at IS NULL GROUP BY playlist_id').all();
  return { playlists: rows.map((p) => {
    const mine = items.filter((i) => i.playlist_id === p.id);
    return { ...p, items: mine, pictures: mine.filter((i) => i.kind === 'IMAGE').length, videos: mine.filter((i) => i.kind === 'VIDEO').length,
      picture_seconds: mine.filter((i) => i.kind === 'IMAGE').reduce((a, i) => a + i.seconds, 0),
      screens: Number(screens.find((x) => x.playlist_id === p.id)?.n || 0), slot_screens: Number(slots.find((x) => x.playlist_id === p.id)?.n || 0),
      campaigns: Number(camps.find((x) => x.playlist_id === p.id)?.n || 0), is_default: p.is_default ? 1 : 0 };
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
    if (db.prepare('SELECT 1 FROM ms_campaigns WHERE playlist_id=? AND ended_at IS NULL').get(old.id)) throw conflict('A campaign still uses this playlist. Change or delete the campaign first.');
    if (db.prepare('SELECT 1 FROM ms_urgent WHERE playlist_id=? AND ended_at IS NULL AND ends_at > ?').get(old.id, now())) throw conflict('An urgent message is showing this playlist. Stop the message first.');
    if (old.is_default) throw conflict('This is the default playlist. Choose another default first.');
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

// The default playlist: what a screen without a usual playlist plays. One at most; null takes it away.
function setDefaultPlaylist(db, user, body) {
  must(user);
  const p = body.playlist_id ? activePlaylist(db, body.playlist_id) : null;
  return db.tx(() => {
    db.prepare('UPDATE ms_playlists SET is_default=0 WHERE is_default=1').run();
    if (p) db.prepare('UPDATE ms_playlists SET is_default=1 WHERE id=?').run(p.id);
    touchFeeds(db);
    audit(db, user, 'MS_DEFAULT_PLAYLIST', 'ms_playlists', p ? p.id : null, p ? `"${p.name}" is now the default menu playlist` : 'The menu screens have no default playlist any more');
    return { ok: true };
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
    media: db.prepare("SELECT id, title, kind, mime, size, parts, file_key, status, created_at, slide FROM ms_media WHERE status='READY' ORDER BY id DESC").all()
      .map((m) => ({ ...m, slide: slideOf(m), playlists: Number(used.find((u) => u.media_id === m.id)?.n || 0) })) };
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

// A text slide is a picture drawn in the office's browser, so every TV can show it. The words it was drawn from are kept
// beside it, so it can be opened and changed again.
const SLIDE_LOOKS = ['RED', 'DARK', 'LIGHT', 'GOLD'], SLIDE_SHAPES = ['WIDE', 'TALL'];
const slideOf = (m) => { try { return m.slide ? JSON.parse(m.slide) : null; } catch { return null; } };
function readSlide(v) {
  if (!v || typeof v !== 'object' || Array.isArray(v)) throw bad('The text slide is not complete');
  const out = { title: text(v.title, 80, 'Title'), body: text(v.body, 600, 'The text'), look: String(v.look || ''), shape: String(v.shape || ''), logo: !!v.logo };
  if (!out.title && !out.body) throw bad('Write a title or a text');
  if (!SLIDE_LOOKS.includes(out.look)) throw bad('Choose the colours');
  if (!SLIDE_SHAPES.includes(out.shape)) throw bad('Choose a shape');
  return JSON.stringify(out);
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
  if (body.slide && t.kind !== 'IMAGE') throw bad('The text slide is not complete');
  const slide = body.slide ? readSlide(body.slide) : null;
  const key = crypto.randomBytes(12).toString('hex');
  const parts = Math.ceil(size / PART);
  const mid = Number(db.prepare('INSERT INTO ms_media (title, kind, mime, size, parts, file_key, store, slide, created_by, created_at) VALUES (?,?,?,?,?,?,?,?,?,?)')
    .run(title, t.kind, mime, size, parts, key, store ? STORED : 'FILES', slide, user.id, now()).lastInsertRowid);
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

// A changed text slide is a new picture: it takes the place of the old one everywhere, and the old file goes.
async function swapMedia(db, user, mediaId, body, store = MSS.fromEnv()) {
  must(user);
  const pic = (v) => db.prepare("SELECT * FROM ms_media WHERE id=? AND status='READY' AND kind='IMAGE'").get(id(v, 'picture'));
  const old = db.tx(() => {
    const from = pic(mediaId), to = pic(body.with);
    if (!from && to?.slide) {
      // the old one is gone: the same change sent again (the first answer was lost), or someone else was quicker
      const gone = db.prepare("SELECT slide FROM ms_media WHERE id=? AND status='REMOVED'").get(id(mediaId, 'picture'));
      if (gone && slideOf(gone)?.now === to.id) return null;
      if (gone) throw conflict('Someone changed this slide already. Open it again.');
    }
    if (!from || !to) throw notFound('The picture was not found');
    if (from.id === to.id) throw bad('Choose another picture');
    if (!from.slide || !to.slide) throw bad('Only a text slide can be changed this way');
    db.prepare('UPDATE ms_playlist_items SET media_id=? WHERE media_id=?').run(to.id, from.id);
    db.prepare('UPDATE ms_urgent SET media_id=? WHERE media_id=? AND ended_at IS NULL AND ends_at > ?').run(to.id, from.id, now());
    audit(db, user, 'MS_SLIDE_EDIT', 'ms_media', to.id, `Text slide "${to.title}" changed`);
    db.prepare('UPDATE ms_media SET slide=? WHERE id=?').run(JSON.stringify({ ...slideOf(from), now: to.id }), from.id); // which picture took its place
    touchFeeds(db);
    return from;
  });
  if (!old) return { ok: true };
  // nothing uses the old file any more; if the storage does not answer it stays in the list and can be removed there
  try { await dropFiles(db, old, store); } catch { /* removed by hand later */ }
  return { ok: true };
}

// Removing frees the space; only a file that no playlist uses can be removed.
async function removeMedia(db, user, mediaId, store = MSS.fromEnv()) {
  must(user);
  const m = db.prepare("SELECT * FROM ms_media WHERE id=? AND status<>'REMOVED'").get(id(mediaId, 'file'));
  if (!m) throw notFound('Not found');
  if (db.prepare('SELECT 1 FROM ms_playlist_items WHERE media_id=?').get(m.id)) throw conflict('A playlist uses this. Take it out of the playlist first.');
  if (db.prepare('SELECT 1 FROM ms_urgent WHERE media_id=? AND ended_at IS NULL AND ends_at > ?').get(m.id, now())) throw conflict('An urgent message is showing this picture. Stop the message first.');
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
function feedBody(db, s, plan = planData(db)) {
  const b = db.prepare('SELECT branch_name FROM branches WHERE id=?').get(s.branch_id);
  const slots = entriesOf(plan, s), usual = s.playlist_id || plan.default_id;
  const closed = closedOf(s);
  const u = urgentOf(plan, s);
  const pids = [...new Set([usual, ...slots.map((x) => x.playlist_id), u && u.kind === 'PLAYLIST' ? u.playlist_id : null].filter(Boolean))];
  const playlists = {}, media = {};
  const fileOf = (i) => {
    const sums = sumsOf(i); // the SHA-256 of each part, for a player that checks what it downloaded (files from before have none)
    return { kind: i.kind, mime: i.mime, size: i.size, parts: i.parts, key: i.file_key, ...(sums.length === i.parts ? { sums } : {}) };
  };
  for (const pid of pids) {
    const p = db.prepare('SELECT id, name FROM ms_playlists WHERE id=? AND active=1').get(pid);
    if (!p) continue;
    const items = db.prepare(`SELECT i.media_id, i.seconds, m.kind, m.mime, m.size, m.parts, m.file_key, m.sums FROM ms_playlist_items i JOIN ms_media m ON m.id=i.media_id
      WHERE i.playlist_id=? AND m.status='READY' ORDER BY i.position`).all(pid);
    playlists[pid] = { name: p.name, items: items.map((i) => ({ media_id: i.media_id, seconds: i.seconds })) };
    for (const i of items) media[i.media_id] = fileOf(i);
  }
  // The urgent message, as the players need it: a text to draw, or the key of a playlist in this feed (a picture is a
  // playlist of one, under a key of its own). A message whose picture or playlist is gone is left out.
  let urgent = null;
  if (u && u.kind === 'TEXT') urgent = { id: u.id, until: u.ends_at, title: u.title || '', body: u.body || '' };
  else if (u && u.kind === 'PLAYLIST' && playlists[u.playlist_id]) urgent = { id: u.id, until: u.ends_at, playlist: String(u.playlist_id) };
  else if (u && u.kind === 'MEDIA') {
    const m = db.prepare("SELECT id AS media_id, kind, mime, size, parts, file_key, sums FROM ms_media WHERE id=? AND status='READY'").get(u.media_id);
    if (m) {
      playlists[`u${u.id}`] = { name: 'Urgent message', items: [{ media_id: m.media_id, seconds: 3600 }] };
      media[m.media_id] = fileOf(m);
      urgent = { id: u.id, until: u.ends_at, playlist: `u${u.id}` };
    }
  }
  const body = { screen: { id: s.id, slot: s.slot, name: s.name, branch_name: b?.branch_name, rotate: s.rotate },
    playlist_id: usual, slots, ...(closed ? { closed } : {}), ...(urgent ? { urgent } : {}), playlists, media };
  const version = crypto.createHash('sha1').update(JSON.stringify(body)).digest('hex').slice(0, 16);
  return { ...body, version };
}

module.exports = { overview, mine, addScreens, updateScreen, setPlaylistMany, setClosedMany, newPassword, listSlots, addSlots, removeSlot,
  listPlaylists, savePlaylist, setDefaultPlaylist, activePlaylist, touchFeeds, screenList, planData, entriesOf, playsAt, validDay, text, listMedia, startUpload, addPart, renameMedia, swapMedia, removeMedia, getPart, feed,
  feedBody, getScreen, must, partName, slotMatches, playlistAt, riyadhNow, PART, objectName, TV_ONLINE_MS };
