'use strict';
// The app of the branch TVs, kept up to date by the ERP itself (no app store in between). The administrator uploads a
// new install file (an .apk, built with the tag tvapk-*) in Menu Screens > TV app. Every linked TV hears of it with its
// next report (src/mstv.js), downloads it at night, checks it, and installs it over itself (mobile/src/lib/tv-update.ts).
// Android itself refuses a file that is not signed with the same key as the app on the TV.
// The file is kept like a video: in parts of 3 MB in the file storage (src/msstore.js), and a TV gets links to them that
// stop working after a few hours. Only the newest version is kept.
const crypto = require('node:crypto');
const S = require('./services');
const { AppError, bad, notFound, conflict, id, audit, now } = S;
const MSS = require('./msstore');

const PACKAGE = 'com.firsttaste.spicymeal';     // mobile/app.json
const PART = 3 * 1024 * 1024;
const MAX = 400 * 1048576;
const LINK_SECONDS = 6 * 3600;
const UPLOAD_HOURS = 6;                         // an upload nobody finished in this time is thrown away
const SAYS = ['AUTO', 'HAND', 'FAILED', 'PLAY']; // what a TV may say about updating itself

const look = (u) => { if (!u || !['ADMIN', 'MARKETING'].includes(u.role)) throw new AppError(403, 'Only the administrator or marketing can do this'); };
const admin = (u) => { if (!u || u.role !== 'ADMIN') throw new AppError(403, 'Only the administrator can do this'); };
const needStore = (store) => { if (!store) throw new AppError(503, 'The file storage is not set up on this server, so the app of the TVs cannot be kept here'); return store; };
const partPath = (key, n) => `app/${key}/${n}`;
const sumsOf = (a) => { try { const s = JSON.parse(a.sums || '[]'); return Array.isArray(s) ? s : []; } catch { return []; } };
const paths = (a) => Array.from({ length: a.parts }, (_, n) => partPath(a.file_key, n));

/** The version the TVs should have, or null when none was uploaded. */
const newest = (db) => db.prepare("SELECT * FROM ms_apps WHERE status='READY' ORDER BY code DESC, id DESC LIMIT 1").get() || null;
/** The same as the TV hears it with every report. */
const heard = (db) => { const a = newest(db); return a ? { code: a.code, version: a.version } : null; };

/** The build number in "1.0.0 (3)", as a TV reports its version; null for an app from before it said so. */
const codeOf = (v) => { const m = /\((\d{1,9})\)\s*$/.exec(String(v || '')); return m ? Number(m[1]) : null; };
/** Where a linked TV stands: NEWEST; AUTO it updates by itself tonight; HAND somebody presses OK on the TV; FAILED it tried
 *  and could not; PLAY its app came from the Play Store, which updates it; OLD an app from before it could update itself. */
function stateOf(d, a) {
  if (!a) return null;
  if (d.app_update === 'PLAY') return 'PLAY';
  const code = codeOf(d.app_version);
  if (code !== null && code >= a.code) return 'NEWEST';
  return SAYS.includes(d.app_update) ? d.app_update : 'OLD';
}

const shown = (a) => a && ({ id: a.id, version: a.version, code: a.code, size: a.size, at: a.ready_at, by_name: a.by_name ?? null });
/** For Menu Screens > TV app: the newest version and which TV has it. */
function overview(db, user, store = MSS.fromEnv()) {
  look(user);
  const a = db.prepare("SELECT a.*, u.name AS by_name FROM ms_apps a LEFT JOIN users u ON u.id=a.created_by WHERE a.status='READY' ORDER BY a.code DESC, a.id DESC LIMIT 1").get() || null;
  const tvs = db.prepare(`SELECT d.*, s.slot, s.name AS screen_name, b.branch_name FROM ms_devices d JOIN ms_screens s ON s.id=d.screen_id JOIN branches b ON b.id=s.branch_id
    WHERE d.status='LINKED' ORDER BY b.branch_name, s.slot`).all()
    .map((d) => ({ screen_id: d.screen_id, branch_name: d.branch_name, slot: d.slot, name: d.screen_name, model: d.model, os: d.os, app_version: d.app_version, last_seen_at: d.last_seen_at, state: stateOf(d, a) }));
  return { storage: !!store, may_change: user.role === 'ADMIN' && !user.look_only, app: shown(a), tvs };
}

// Files nobody needs any more: older versions, and uploads that were never finished. What the storage does not delete
// now is tried again with the next upload.
async function sweep(db, store) {
  const old = new Date(Date.now() - UPLOAD_HOURS * 3600e3).toISOString();
  for (const a of db.prepare("SELECT * FROM ms_apps WHERE status='OLD' OR (status='UPLOADING' AND created_at < ?)").all(old)) {
    try { await store.remove(paths(a)); db.prepare("UPDATE ms_apps SET status='REMOVED' WHERE id=?").run(a.id); } catch (e) { console.error('Old TV app file not removed:', e.message); }
  }
}

/** The administrator starts an upload. The browser read the package, the version and the build number out of the file
 *  (public/apkinfo.js); the TV reads them again before it installs anything. */
async function start(db, user, body = {}, store = MSS.fromEnv()) {
  admin(user); needStore(store);
  const size = Number(body.size), code = Number(body.code), version = String(body.version || '').trim();
  if (body.package !== PACKAGE) throw bad('This file is not the First Taste Co app');
  if (!Number.isInteger(code) || code < 1 || code > 2e9 || !/^[0-9A-Za-z.+-]{1,24}$/.test(version)) throw bad('The version of this file could not be read');
  if (body.updates !== true) throw bad('This build cannot update itself. Use the install file for TVs (a build with the tag tvapk-).');
  if (!Number.isInteger(size) || size <= 0) throw bad('The file is empty');
  if (size > MAX) throw new AppError(413, `The file can be at most ${MAX / 1048576} MB`);
  const a = newest(db);
  if (a && code <= a.code) throw conflict(`The TVs already have a version as new as this one: ${a.version} (${a.code})`);
  await sweep(db, store);
  const parts = Math.ceil(size / PART), key = crypto.randomBytes(16).toString('hex');
  const aid = Number(db.prepare("INSERT INTO ms_apps (version, code, size, parts, file_key, created_by, created_at) VALUES (?,?,?,?,?,?,?)").run(version, code, size, parts, key, user.id, now()).lastInsertRowid);
  return { id: aid, parts, part_size: PART };
}

function check(db, appId, partNo, body) {
  const a = db.prepare("SELECT * FROM ms_apps WHERE id=? AND status IN ('UPLOADING','READY')").get(id(appId, 'file'));
  if (!a) throw notFound('Upload not found. Start it again.');
  const n = Number(partNo);
  if (!Number.isInteger(n) || n < 0 || n >= a.parts) throw bad('Invalid part');
  if (n < a.parts_done) return { answer: { status: a.status, parts_done: a.parts_done } }; // sent twice (a retry): already kept
  if (n > a.parts_done) throw conflict('Parts must be sent in order');
  const buf = Buffer.from(String(body.data || '').replace(/^data:[^,]*,/, ''), 'base64');
  if (buf.length !== (n < a.parts - 1 ? PART : a.size - PART * (a.parts - 1))) throw bad('This part of the file did not arrive whole. Try again.');
  if (n === 0 && buf.readUInt32LE(0) !== 0x04034b50) throw bad('This is not an Android install file (.apk)');
  return { a, n, buf };
}
/** One part of the file. With the last one the version is out: every TV hears of it with its next report. */
async function part(db, user, appId, partNo, body = {}, store = MSS.fromEnv()) {
  admin(user); needStore(store);
  const first = check(db, appId, partNo, body);
  if (first.answer) return first.answer;
  await store.put(partPath(first.a.file_key, first.n), first.buf);
  const out = db.tx(() => {
    const { a, n, buf, answer } = check(db, appId, partNo, body); // again: another request may have counted this part meanwhile
    if (answer) return answer;
    const done = n + 1, ready = done === a.parts, had = ready ? newest(db) : null;
    if (had && had.code >= a.code) throw conflict(`The TVs already have a version as new as this one: ${had.version} (${had.code})`);
    const sums = [...sumsOf(a).slice(0, n), crypto.createHash('sha256').update(buf).digest('hex')];
    db.prepare('UPDATE ms_apps SET parts_done=?, sums=?, status=?, ready_at=? WHERE id=?').run(done, JSON.stringify(sums), ready ? 'READY' : 'UPLOADING', ready ? now() : null, a.id);
    if (ready) {
      db.prepare("UPDATE ms_apps SET status='OLD' WHERE status='READY' AND id<>?").run(a.id);
      audit(db, user, 'MS_APP_ADD', 'ms_apps', a.id, `Version ${a.version} (${a.code}) of the TV app uploaded for the branch TVs`);
    }
    return { status: ready ? 'READY' : 'UPLOADING', parts_done: done };
  });
  if (out.status === 'READY') await sweep(db, store);
  return out;
}

/** Takes a version back: a TV that has not installed it yet leaves it alone. One that has it keeps it, for Android
 *  never puts an older version over a newer one. */
async function withdraw(db, user, appId, store = MSS.fromEnv()) {
  admin(user);
  const a = db.prepare("SELECT * FROM ms_apps WHERE id=? AND status='READY'").get(id(appId, 'file'));
  if (!a) throw notFound('Not found');
  db.prepare("UPDATE ms_apps SET status='OLD' WHERE id=?").run(a.id);
  audit(db, user, 'MS_APP_REMOVE', 'ms_apps', a.id, `Version ${a.version} (${a.code}) of the TV app taken back`);
  if (store) await sweep(db, store);
  return { ok: true };
}

/** For a linked TV: the newest version, the fingerprint of each part, and where to download them. */
async function forTv(db, store = MSS.fromEnv()) {
  const a = newest(db);
  if (!a || !store) return { app: null };
  const signed = await store.sign(paths(a), LINK_SECONDS);
  const urls = paths(a).map((p) => signed[p]);
  if (!urls.every(Boolean)) throw new AppError(503, 'The file of the app is not in the file storage');
  return { app: { code: a.code, version: a.version, key: a.file_key, size: a.size, parts: a.parts, part_size: PART, sums: sumsOf(a) }, urls, expires_in: LINK_SECONDS };
}

module.exports = { overview, start, part, withdraw, forTv, heard, newest, stateOf, codeOf, SAYS, PART, PACKAGE };
