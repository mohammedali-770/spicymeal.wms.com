'use strict';
// The TV's link to the ERP. A branch TV runs the ERP app in TV mode. It is not signed in as a person:
//   1. the TV asks for a code and shows it (pairStart);
//   2. marketing types the code on the screen's row in Menu Screens (linkTv);
//   3. the TV, which keeps asking (pairCheck), then gets a key of its own, once. Only the key's hash is kept here.
// After that the TV reports every five minutes (beat) and plays the screen's feed (src/menuscreens.js).
// With a file storage (src/msstore.js) the feed is also kept there as a small file per screen, with a second file that
// holds only its version: the TV reads the version every minute straight from the storage, so the ERP is not called
// every minute by every TV. The pictures and videos are downloaded straight from the storage too, through links
// that work for a few hours (links). Without a file storage the TV reads everything from the ERP.
const crypto = require('node:crypto');
const S = require('./services');
const { AppError, bad, audit, now } = S;
const { newToken, hashToken } = require('./crypto');
const { readFile } = require('./filestore');
const MS = require('./menuscreens');
const MSS = require('./msstore');
const { PROBLEMS } = require('./mswatch');

const CODE_MINUTES = 15;          // how long a code on the TV can be used
const CHECK_SECONDS = 5;          // how often a waiting TV asks whether it was linked
const POLL_SECONDS = 60;          // how often a linked TV looks for a change
const BEAT_SECONDS = 300;         // how often a linked TV reports to the ERP
const FEED_LINK_SECONDS = 30 * 86400; // the TV's links to its two feed files; renewed with every report
const MEDIA_LINK_SECONDS = 6 * 3600;  // download links for pictures and videos; asked for again when they ran out
const STARTS_PER_HOUR = 120;     // codes one network (a branch with several TVs) may ask for in an hour
const MAX_KEYS = 60;

const short = (v, max) => { const t = String(v ?? '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max); return t || null; };
const feedFile = (key) => `feeds/${key}.json`;
const versionFile = (key) => `feeds/${key}.v`;
const unlinked = () => new AppError(401, 'This TV is not linked to a screen. Link it again from Menu Screens.', { code: 'UNLINKED' });
const tvOf = (d) => ({ model: d.model, os: d.os, app_version: d.app_version, linked_at: d.linked_at, last_seen_at: d.last_seen_at });

// ───────────────────────── linking ─────────────────────────
/** The TV asks for a code to show. `ipKey` is a keyed hash of its network address (never the address itself). */
function pairStart(db, body = {}, ipKey = null) {
  const t = Date.now();
  // codes nobody used are dropped after a day, so this table cannot fill up
  db.prepare("DELETE FROM ms_devices WHERE status='WAITING' AND created_at < ?").run(new Date(t - 86400e3).toISOString());
  if (ipKey && db.prepare("SELECT COUNT(*) n FROM ms_devices WHERE ip_hash=? AND created_at > ?").get(ipKey, new Date(t - 3600e3).toISOString()).n >= STARTS_PER_HOUR) {
    throw new AppError(429, 'Too many codes were asked for from this network. Try again in an hour.');
  }
  const key = newToken();
  for (let i = 0; i < 20; i += 1) {
    const code = String(crypto.randomInt(0, 1e8)).padStart(8, '0');
    if (db.prepare("SELECT 1 FROM ms_devices WHERE code_hash=? AND status='WAITING' AND code_expires_at > ?").get(hashToken(code), now())) continue;
    db.prepare(`INSERT INTO ms_devices (status, code_hash, code_expires_at, poll_hash, model, os, app_version, ip_hash, created_at) VALUES ('WAITING',?,?,?,?,?,?,?,?)`)
      .run(hashToken(code), new Date(t + CODE_MINUTES * 60e3).toISOString(), hashToken(key), short(body.model, 80), short(body.os, 40), short(body.app_version, 40), ipKey, now());
    return { code, key, expires_in: CODE_MINUTES * 60, check_seconds: CHECK_SECONDS };
  }
  throw new AppError(503, 'Could not make a code. Try again.');
}

/** The waiting TV asks whether it was linked. `keyHash` is the hash of the key pairStart gave it. The TV's own key is given once. */
function pairCheck(db, keyHash) {
  const d = keyHash && db.prepare('SELECT * FROM ms_devices WHERE poll_hash=?').get(keyHash);
  if (!d || d.status === 'UNLINKED') throw new AppError(404, 'This code is no longer valid. Start again.', { code: 'GONE' });
  if (d.status === 'WAITING') {
    const left = Math.round((Date.parse(d.code_expires_at) - Date.now()) / 1e3);
    if (left <= 0) throw new AppError(410, 'This code has expired. Start again.', { code: 'EXPIRED' });
    return { waiting: true, expires_in: left, check_seconds: CHECK_SECONDS };
  }
  const s = db.prepare('SELECT s.*, b.branch_name FROM ms_screens s JOIN branches b ON b.id=s.branch_id WHERE s.id=?').get(d.screen_id);
  const token = newToken();
  // the key is handed over once: the asking key stops working in the same step
  const done = db.prepare("UPDATE ms_devices SET token_hash=?, poll_hash=NULL WHERE id=? AND poll_hash=? AND status='LINKED'").run(hashToken(token), d.id, keyHash);
  if (!done.changes) throw new AppError(404, 'This code is no longer valid. Start again.', { code: 'GONE' });
  return { linked: true, token, screen: { id: s.id, slot: s.slot, name: s.name, branch_name: s.branch_name } };
}

const normCode = (v) => String(v ?? '').replace(/[^0-9]/g, '');

/** Marketing types the code the TV shows on a screen's row. A TV linked to this screen before is unlinked. */
async function linkTv(db, user, screenId, body = {}, store = MSS.fromEnv()) {
  MS.must(user);
  const s = MS.getScreen(db, screenId);
  if (!s.active) throw bad('This screen is switched off. Switch it on first.');
  const code = normCode(body.code);
  if (code.length !== 8) throw bad('Type the 8 digits the TV shows');
  const d = db.prepare("SELECT * FROM ms_devices WHERE code_hash=? AND status='WAITING' AND code_expires_at > ?").get(hashToken(code), now());
  if (!d) throw bad('This code is wrong or has expired. Check the code on the TV.');
  const key = crypto.randomBytes(16).toString('hex');
  db.tx(() => {
    db.prepare("UPDATE ms_devices SET status='UNLINKED', token_hash=NULL, poll_hash=NULL WHERE screen_id=? AND status='LINKED'").run(s.id);
    db.prepare("UPDATE ms_devices SET status='LINKED', screen_id=?, code_hash=NULL, code_expires_at=NULL, linked_by=?, linked_at=? WHERE id=?").run(s.id, user.id, now(), d.id);
    db.prepare('UPDATE ms_screens SET feed_key=?, feed_hash=NULL, feed_dirty=feed_dirty+1, last_seen_at=NULL, last_playing=NULL WHERE id=?').run(key, s.id);
    audit(db, user, 'MS_TV_LINK', 'ms_screens', s.id, `TV${d.model ? ` (${d.model})` : ''} linked to menu screen ${s.slot} of ${s.branch_name}`);
  });
  await dropFeed(store, s.feed_key);
  await publishFeeds(db, store).catch((e) => console.error('Menu screens feed files failed:', e.message));
  return { ok: true, tv: tvOf(db.prepare('SELECT * FROM ms_devices WHERE id=?').get(d.id)) };
}

/** Takes the TV off a screen. The TV goes back to showing a code within a few minutes. */
async function unlinkTv(db, user, screenId, store = MSS.fromEnv()) {
  MS.must(user);
  const s = MS.getScreen(db, screenId);
  const d = db.prepare("SELECT * FROM ms_devices WHERE screen_id=? AND status='LINKED'").get(s.id);
  if (!d) throw bad('No TV is linked to this screen');
  db.tx(() => {
    db.prepare("UPDATE ms_devices SET status='UNLINKED', token_hash=NULL, poll_hash=NULL WHERE id=?").run(d.id);
    // the screen has no TV any more: it is not "offline", and nobody is alerted about it
    db.prepare('UPDATE ms_screens SET feed_key=NULL, feed_hash=NULL, last_seen_at=NULL, last_playing=NULL, offline_alert_at=NULL WHERE id=?').run(s.id);
    audit(db, user, 'MS_TV_UNLINK', 'ms_screens', s.id, `TV${d.model ? ` (${d.model})` : ''} unlinked from menu screen ${s.slot} of ${s.branch_name}`);
  });
  await dropFeed(store, s.feed_key);
  return { ok: true };
}

// the feed files of a link that ended: its addresses stop working at once (a storage that is away is not a reason to fail)
async function dropFeed(store, key) {
  if (!store || !key) return;
  try { await store.remove([feedFile(key), versionFile(key)]); } catch (e) { console.error('Menu screens feed files were not removed:', e.message); }
}

// ───────────────────────── the feed files ─────────────────────────
/** Writes the feed file of every linked screen whose content changed. Called after a change and by the minute job. */
async function publishFeeds(db, store = MSS.fromEnv()) {
  if (!store) return 0;
  const rows = db.prepare(`SELECT s.* FROM ms_screens s WHERE s.feed_dirty > 0 AND s.feed_key IS NOT NULL
    AND EXISTS (SELECT 1 FROM ms_devices d WHERE d.screen_id=s.id AND d.status='LINKED')`).all();
  let written = 0;
  for (let i = 0; i < rows.length; i += 6) {
    await Promise.all(rows.slice(i, i + 6).map(async (s) => { if (await publishOne(db, store, s)) written += 1; }));
  }
  return written;
}
async function publishOne(db, store, s) {
  const f = MS.feedBody(db, s);
  if (f.version !== s.feed_hash) {
    // the feed first, its version last: a TV that sees the new version always finds the feed that goes with it
    await store.put(feedFile(s.feed_key), Buffer.from(JSON.stringify(f)), 'application/json', { fresh: true });
    await store.put(versionFile(s.feed_key), Buffer.from(f.version), 'text/plain', { fresh: true });
    // the link ended, or another TV took the screen, while the files were going up: nothing may stay at the old address
    if (db.prepare('SELECT feed_key FROM ms_screens WHERE id=?').get(s.id)?.feed_key !== s.feed_key) { await dropFeed(store, s.feed_key); return false; }
  }
  // only when nothing changed meanwhile: a change made during the upload keeps the screen marked, and the next pass writes it
  db.prepare('UPDATE ms_screens SET feed_hash=? WHERE id=? AND feed_key=?').run(f.version, s.id, s.feed_key);
  db.prepare('UPDATE ms_screens SET feed_dirty=0 WHERE id=? AND feed_key=? AND feed_dirty=?').run(s.id, s.feed_key, s.feed_dirty);
  return f.version !== s.feed_hash;
}

// ───────────────────────── the linked TV ─────────────────────────
function deviceOf(db, tokenHash) {
  const d = tokenHash && db.prepare("SELECT * FROM ms_devices WHERE token_hash=? AND status='LINKED'").get(tokenHash);
  if (!d) throw unlinked();
  const s = db.prepare('SELECT s.*, b.branch_name FROM ms_screens s JOIN branches b ON b.id=s.branch_id WHERE s.id=?').get(d.screen_id);
  if (!s) throw unlinked();
  return { d, s };
}
// what the TV said with its call; a call that does not say what is playing (or which version it has) leaves that as it was
function seen(db, d, s, query = {}) {
  const at = now(), says = query.playing !== undefined;
  const playing = says ? short(query.playing, 120) : d.last_playing;
  db.prepare('UPDATE ms_devices SET last_seen_at=?, last_playing=?, feed_version=COALESCE(?, feed_version), app_version=COALESCE(?, app_version) WHERE id=?')
    .run(at, playing, short(query.version, 32), short(query.app_version, 40), d.id);
  if (says) db.prepare('UPDATE ms_screens SET last_seen_at=?, last_playing=? WHERE id=?').run(at, playing, s.id);
  else db.prepare('UPDATE ms_screens SET last_seen_at=? WHERE id=?').run(at, s.id);
  health(db, d, query, at);
}
// How the TV is doing, said with its report (an older app does not say, and what is kept stays): free room, the files of
// its content it has, what last went wrong with a file, and how long the app has been running.
const count = (v, max) => { const n = Number(v); return v !== undefined && v !== '' && Number.isFinite(n) && n >= 0 ? Math.min(Math.round(n), max) : null; };
function health(db, d, query, at) {
  if (query.up === undefined) return;
  const problem = PROBLEMS.includes(query.problem) ? query.problem : null;
  const up = count(query.up, 1e9);
  db.prepare('UPDATE ms_devices SET free_mb=?, files_ready=?, files_total=?, problem=?, problem_at=?, up_since=? WHERE id=?')
    .run(count(query.free, 1e8), count(query.ready, 1e5), count(query.total, 1e5), problem, problem ? (problem === d.problem && d.problem_at ? d.problem_at : at) : null,
      up == null ? null : new Date(Date.parse(at) - up * 1e3).toISOString(), d.id);
}
// the TV says it plays the version it should: remembered, so a change that does not arrive can be told from one just made
function inSync(db, d, query, version) {
  if (short(query.version, 32) === version) db.prepare('UPDATE ms_devices SET synced_at=? WHERE id=?').run(now(), d.id);
}
const off = () => new AppError(403, 'This screen is switched off', { code: 'OFF' });
const timing = { poll_seconds: POLL_SECONDS, beat_seconds: BEAT_SECONDS };

/** The TV's report, every five minutes: it is marked as seen and learns the version it should have and where its feed files are. */
async function beat(db, tokenHash, query = {}, store = MSS.fromEnv()) {
  const { d, s } = deviceOf(db, tokenHash);
  seen(db, d, s, query);
  if (!s.active) throw off();
  const f = MS.feedBody(db, s);
  inSync(db, d, query, f.version);
  const out = { screen: f.screen, version: f.version, ...timing, feed_url: null, version_url: null, server_time: new Date().toISOString() };
  if (store && s.feed_key) {
    try {
      let links = await store.sign([feedFile(s.feed_key), versionFile(s.feed_key)], FEED_LINK_SECONDS);
      if (!links[feedFile(s.feed_key)] || !links[versionFile(s.feed_key)] || s.feed_hash !== f.version) {
        await publishOne(db, store, { ...s, feed_hash: null });
        links = await store.sign([feedFile(s.feed_key), versionFile(s.feed_key)], FEED_LINK_SECONDS);
      }
      out.feed_url = links[feedFile(s.feed_key)] || null;
      out.version_url = links[versionFile(s.feed_key)] || null;
    } catch (e) { console.error('Menu screens feed links failed:', e.message); } // the TV then reads its feed from the ERP
  }
  return out;
}

/** The whole feed from the ERP: right after linking, and always when the server has no file storage. */
function feed(db, tokenHash, query = {}) {
  const { d, s } = deviceOf(db, tokenHash);
  seen(db, d, s, query);
  if (!s.active) throw off();
  const f = MS.feedBody(db, s);
  inSync(db, d, query, f.version);
  return { ...f, ...timing, server_time: new Date().toISOString() };
}

// the files this screen plays, by their key
function mediaOf(db, s) {
  const f = MS.feedBody(db, s);
  return new Map(Object.values(f.media).map((m) => [m.key, m]));
}

/** Where to download the parts of the given files: straight from the file storage when they are there, else from the ERP. */
async function links(db, tokenHash, query = {}, store = MSS.fromEnv()) {
  const { s } = deviceOf(db, tokenHash);
  if (!s.active) throw off();
  const mine = mediaOf(db, s);
  const keys = [...new Set(String(query.keys || '').split(',').map((k) => k.trim()).filter(Boolean))].slice(0, MAX_KEYS).filter((k) => mine.has(k));
  const rows = keys.length ? db.prepare(`SELECT file_key, parts, store FROM ms_media WHERE status='READY' AND file_key IN (${keys.map(() => '?').join(',')})`).all(...keys) : [];
  const out = {}, wanted = [];
  for (const m of rows) {
    out[m.file_key] = Array.from({ length: m.parts }, (_, n) => `/api/tv/media/${m.file_key}/${n}`);
    if (store && m.store === 'STORAGE') for (let n = 0; n < m.parts; n += 1) wanted.push(MS.objectName(m.file_key, n));
  }
  if (wanted.length) {
    try {
      const signed = await store.sign(wanted, MEDIA_LINK_SECONDS);
      for (const m of rows) {
        if (m.store !== 'STORAGE') continue;
        const urls = Array.from({ length: m.parts }, (_, n) => signed[MS.objectName(m.file_key, n)]);
        if (urls.every(Boolean)) out[m.file_key] = urls;
      }
    } catch (e) { console.error('Menu screens download links failed:', e.message); } // the TV then downloads through the ERP
  }
  return { links: out, expires_in: MEDIA_LINK_SECONDS };
}

/** One part of a file through the ERP, for a TV: only files its own screen plays. */
async function mediaPart(db, tokenHash, key, partNo, store = MSS.fromEnv()) {
  const { s } = deviceOf(db, tokenHash);
  const m = db.prepare("SELECT * FROM ms_media WHERE file_key=? AND status='READY'").get(String(key));
  const n = Number(partNo);
  if (!m || !Number.isInteger(n) || n < 0 || n >= m.parts || !mediaOf(db, s).has(m.file_key)) throw S.notFound('Not found');
  const mime = m.parts === 1 ? m.mime : 'application/octet-stream';
  if (m.store === 'STORAGE') {
    if (!store) throw new AppError(503, 'The file storage is not set up on this server, so this file cannot be reached');
    const data = await store.get(MS.objectName(m.file_key, n));
    if (!data) throw S.notFound('Not found');
    return { data, mime, keep: true };
  }
  const f = readFile(db, MS.partName(m.file_key, n));
  if (!f) throw S.notFound('Not found');
  return { ...f, mime, keep: true };
}

module.exports = { pairStart, pairCheck, linkTv, unlinkTv, publishFeeds, beat, feed, links, mediaPart,
  CODE_MINUTES, POLL_SECONDS, BEAT_SECONDS, feedFile, versionFile };
