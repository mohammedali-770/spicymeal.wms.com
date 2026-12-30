'use strict';
// Teaching videos in the Help panel. Every head-office screen has a written guide (public/help/<ROLE>.js); this module
// keeps a short Arabic video for each of them, uploaded once by the administrator and shown above the written steps
// when a head-office person presses the ? button. Branch, warehouse, factory, driver, technician, employee and
// menu-screen logins do not get them: the ask was for the head office only.
// A video is named by the guide it belongs to: the screen's address pattern plus the roles the guide is written for,
// made safe for a file name — see videoKey, which the website mirrors in help.js (helpVideoKey).
const S = require('./services');
const { putFile, readFile, removeFile } = require('./filestore');
const { AppError, bad, notFound, audit, now } = S;

// The head-office logins that see the videos (the General Manager reads what the administrator reads).
const HQ_ROLES = ['ADMIN', 'CFO', 'ACCOUNTANT', 'CASH_COLLECTOR', 'HR_MANAGER', 'GR_OFFICER', 'MARKETING', 'MAINT_SUPERVISOR', 'CALL_CENTER', 'GENERAL_MANAGER'];
const MAX_VIDEO = 3 * 1024 * 1024; // the hosted server takes a request of at most 4.5 MB, and the file travels base64-encoded
const KEY_RE = /^[A-Za-z0-9_][A-Za-z0-9_-]{0,159}$/;

const SQL = `
CREATE TABLE IF NOT EXISTS help_videos (
  key TEXT PRIMARY KEY,                        -- videoKey(screen pattern, roles), e.g. po-id--ADMIN
  title TEXT NOT NULL,                         -- the guide's Arabic title, for the administrator's list
  file_name TEXT NOT NULL,                     -- in the file store
  mime TEXT NOT NULL,                          -- video/mp4 or video/webm
  size INTEGER NOT NULL,
  seconds INTEGER,                             -- length, when the uploader knows it
  uploaded_by INTEGER NOT NULL REFERENCES users(id),
  uploaded_at TEXT NOT NULL
);
`;

/** The name of a guide's video: the screen pattern and the roles it is written for, as a safe file name.
    'po/:id' for 'ADMIN' → 'po-id--ADMIN'; 'inbox' for everyone ('*') → 'inbox--all'. */
function videoKey(pattern, roles) {
  const r = roles === '*' || (Array.isArray(roles) && roles[0] === '*') ? 'all' : (Array.isArray(roles) ? roles : String(roles).split(/\s+/)).join('-');
  return `${pattern}--${r}`.replace(/:/g, '').replace(/[^A-Za-z0-9_-]+/g, '-').replace(/-{3,}/g, '--').replace(/^-+|-+$/g, '').slice(0, 160);
}

const isHq = (user) => HQ_ROLES.includes(user.role);
const isMp4 = (b) => b.length > 12 && b.toString('latin1', 4, 8) === 'ftyp';
const isWebm = (b) => b.length > 4 && b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3;

/** Which guides have a video, for the person signed in: {} for anyone outside the head office. */
function list(db, user) {
  if (!isHq(user)) return { videos: {}, hq: false };
  const rows = db.prepare('SELECT key, seconds, uploaded_at FROM help_videos').all();
  return { videos: Object.fromEntries(rows.map((r) => [r.key, { seconds: r.seconds, v: r.uploaded_at }])), hq: true };
}

/** The administrator's list: every uploaded video with its size and date. */
function adminList(db) {
  const rows = db.prepare('SELECT v.key, v.title, v.mime, v.size, v.seconds, v.uploaded_at, u.name AS uploaded_by_name FROM help_videos v JOIN users u ON u.id=v.uploaded_by ORDER BY v.key').all();
  return { videos: rows, total_size: rows.reduce((a, r) => a + r.size, 0), max_size: MAX_VIDEO, roles: HQ_ROLES };
}

function file(db, user, keyRaw) {
  if (!isHq(user)) throw new AppError(403, 'You do not have access to this');
  const key = String(keyRaw || '');
  if (!KEY_RE.test(key)) throw notFound('Not found');
  const v = db.prepare('SELECT * FROM help_videos WHERE key=?').get(key);
  if (!v) throw notFound('Not found');
  const f = readFile(db, v.file_name);
  if (!f) throw notFound('Not found');
  return { ...f, mime: v.mime, keep: true, range: true };
}

/** Upload (or replace) one video. body: { key, title, seconds, data: 'data:video/mp4;base64,…' } */
function upload(db, user, body) {
  const key = String(body.key || '').trim();
  if (!KEY_RE.test(key)) throw bad('The video name is not valid (letters, digits, - and _ only)');
  const buf = Buffer.from(String(body.data || '').replace(/^data:[^,]*,/, ''), 'base64');
  if (!buf.length) throw bad('Choose a video file');
  const mime = isMp4(buf) ? 'video/mp4' : isWebm(buf) ? 'video/webm' : null;
  if (!mime) throw bad('The file must be a video (MP4 or WebM)');
  if (buf.length > MAX_VIDEO) throw new AppError(413, 'The video is too large (at most 3 MB)');
  const title = String(body.title || key).trim().slice(0, 160) || key;
  const seconds = Number.isFinite(Number(body.seconds)) && Number(body.seconds) > 0 ? Math.round(Number(body.seconds)) : null;
  // the time plus a random part: two uploads of the same guide within one millisecond must not share a name, or
  // removing the old file would remove the new one
  const name = `help-video-${key}-${Date.now().toString(36)}-${require('node:crypto').randomBytes(3).toString('hex')}.${mime === 'video/mp4' ? 'mp4' : 'webm'}`;
  return db.tx(() => {
    const old = db.prepare('SELECT file_name FROM help_videos WHERE key=?').get(key);
    putFile(db, name, buf);
    db.prepare(`INSERT INTO help_videos (key, title, file_name, mime, size, seconds, uploaded_by, uploaded_at) VALUES (?,?,?,?,?,?,?,?)
      ON CONFLICT(key) DO UPDATE SET title=excluded.title, file_name=excluded.file_name, mime=excluded.mime, size=excluded.size, seconds=excluded.seconds, uploaded_by=excluded.uploaded_by, uploaded_at=excluded.uploaded_at`)
      .run(key, title, name, mime, buf.length, seconds, user.id, now());
    if (old) removeFile(db, old.file_name);
    audit(db, user, 'HELP_VIDEO_UPLOAD', 'help_video', 0, `Help video "${title}" (${key}) ${old ? 'replaced' : 'uploaded'} (${(buf.length / 1024).toFixed(0)} KB)`);
    return { key, size: buf.length, replaced: !!old };
  });
}

function remove(db, user, keyRaw) {
  const key = String(keyRaw || '');
  const v = KEY_RE.test(key) && db.prepare('SELECT * FROM help_videos WHERE key=?').get(key);
  if (!v) throw notFound('Not found');
  return db.tx(() => {
    db.prepare('DELETE FROM help_videos WHERE key=?').run(key);
    removeFile(db, v.file_name);
    audit(db, user, 'HELP_VIDEO_REMOVE', 'help_video', 0, `Help video "${v.title}" (${key}) removed`);
    return { ok: true };
  });
}

module.exports = { SQL, HQ_ROLES, MAX_VIDEO, videoKey, list, adminList, file, upload, remove };
