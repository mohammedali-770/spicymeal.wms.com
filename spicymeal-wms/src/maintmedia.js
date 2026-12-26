'use strict';
// Photos and videos on a maintenance job: what is broken, or what the repair looks like. The person who reported it adds
// them with the report or later, and so can everyone who works on the job. A file is sent and kept in parts of 3 MB
// (like the menu screens' files), so a phone video fits through Vercel's limit for one request.
const crypto = require('node:crypto');
const S = require('./services');
const { putFile, readFile, removeFile } = require('./filestore');
const { AppError, bad, notFound, conflict, id, audit, now } = S;

const PART = 3 * 1024 * 1024, MB = 1024 * 1024;
const ftyp = (b) => b.subarray(4, 8).toString('latin1') === 'ftyp';
const TYPES = {
  'image/jpeg': { kind: 'IMAGE', max: 8 * MB, magic: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  'image/png': { kind: 'IMAGE', max: 8 * MB, magic: (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) },
  'video/mp4': { kind: 'VIDEO', max: 60 * MB, magic: ftyp },
  'video/quicktime': { kind: 'VIDEO', max: 60 * MB, magic: ftyp },   // iPhone
  'video/3gpp': { kind: 'VIDEO', max: 60 * MB, magic: ftyp },        // older Android phones
  'video/webm': { kind: 'VIDEO', max: 60 * MB, magic: (b) => b.subarray(0, 4).equals(Buffer.from('1a45dfa3', 'hex')) },
};
const LIMIT = { IMAGE: 8, VIDEO: 3 };   // on one job
const ADD_STATES = ['OPEN', 'ASSIGNED', 'IN_PROGRESS', 'DONE'];
const partName = (key, n) => `mm-${key}-${n}`;

// Everyone who can open the job, and the person who reported it: an employee who scanned an equipment label has no
// maintenance pages, but still adds photos to their own report.
function jobFor(db, user, jobId) {
  const own = db.prepare('SELECT * FROM maint_jobs WHERE id=? AND requested_by=?').get(id(jobId, 'job'), user.id);
  return own || require('./maintenance').loadJob(db, user, jobId);
}
const canAdd = (user, j) => ADD_STATES.includes(j.status) && !['ACCOUNTANT', 'CFO', 'SCREEN'].includes(user.role);
const canRemove = (user, j, m) => canAdd(user, j) && (m.created_by === user.id || user.role === 'MAINT_SUPERVISOR');

function dropFiles(db, m) {
  for (let n = 0; n < m.parts_done; n += 1) removeFile(db, partName(m.file_key, n));
  db.prepare("UPDATE maint_media SET status='REMOVED', parts_done=0 WHERE id=?").run(m.id);
}

/** The job's photos and videos, oldest first, for its page. */
function listFor(db, user, j) {
  return db.prepare(`SELECT m.id, m.kind, m.mime, m.size, m.parts, m.created_by, m.created_at, u.name AS by_name FROM maint_media m LEFT JOIN users u ON u.id=m.created_by
    WHERE m.job_id=? AND m.status='READY' ORDER BY m.id`).all(j.id).map(({ created_by, ...m }) => ({ ...m, can_remove: canRemove(user, j, { created_by }) }));
}

// Step 1: what the file is. Then its parts are sent one by one, in order (addPart).
function start(db, user, jobId, body) {
  const mime = String(body.mime || '').toLowerCase().split(';')[0].trim();
  const t = Object.hasOwn(TYPES, mime) ? TYPES[mime] : null;
  if (!t) throw bad('Only photos and videos can be added');
  const size = Number(body.size);
  if (!Number.isInteger(size) || size <= 0) throw bad('The file is empty');
  if (size > t.max) throw new AppError(413, t.kind === 'VIDEO' ? 'The video is too large (at most 60 MB). Record a shorter one: half a minute is enough.' : 'The photo is too large (at most 8 MB)');
  return db.tx(() => {
    const j = jobFor(db, user, jobId);
    if (!canAdd(user, j)) throw conflict('Photos and videos cannot be added to this job');
    // an upload left half-way for a day is dropped
    for (const m of db.prepare("SELECT * FROM maint_media WHERE status='UPLOADING' AND created_at < ?").all(new Date(Date.now() - 86400e3).toISOString())) dropFiles(db, m);
    const have = Number(db.prepare("SELECT COUNT(*) n FROM maint_media WHERE job_id=? AND kind=? AND status='READY'").get(j.id, t.kind).n);
    if (have >= LIMIT[t.kind]) throw conflict(t.kind === 'VIDEO' ? 'A job can have at most 3 videos' : 'A job can have at most 8 photos');
    const parts = Math.ceil(size / PART);
    const mid = Number(db.prepare('INSERT INTO maint_media (job_id, kind, mime, size, parts, file_key, created_by, created_at) VALUES (?,?,?,?,?,?,?,?)')
      .run(j.id, t.kind, mime, size, parts, crypto.randomBytes(12).toString('hex'), user.id, now()).lastInsertRowid);
    return { id: mid, parts, part_size: PART };
  });
}

function addPart(db, user, mediaId, partNo, body) {
  return db.tx(() => {
    const m = db.prepare('SELECT * FROM maint_media WHERE id=?').get(id(mediaId, 'file'));
    if (!m || m.status === 'REMOVED' || m.created_by !== user.id) throw notFound('Upload not found. Start it again.');
    const n = Number(partNo);
    if (!Number.isInteger(n) || n < 0 || n >= m.parts) throw bad('Invalid part');
    if (n < m.parts_done) return { status: m.status, parts_done: m.parts_done };   // sent twice (a retry): already kept
    if (n > m.parts_done) throw conflict('Parts must be sent in order');
    const buf = Buffer.from(String(body.data || '').replace(/^data:[^,]*,/, ''), 'base64');
    if (buf.length !== (n < m.parts - 1 ? PART : m.size - PART * (m.parts - 1))) throw bad('This part of the file did not arrive whole. Try again.');
    if (n === 0 && !TYPES[m.mime].magic(buf)) throw bad(m.kind === 'VIDEO' ? 'That file is not a video' : 'That file is not a photo');
    const done = n + 1, status = done === m.parts ? 'READY' : 'UPLOADING';
    const number = db.prepare('SELECT number FROM maint_jobs WHERE id=?').get(m.job_id).number;
    putFile(db, partName(m.file_key, n), buf);
    db.prepare('UPDATE maint_media SET parts_done=?, status=? WHERE id=?').run(done, status, m.id);
    if (status === 'READY') audit(db, user, 'MAINT_MEDIA_ADDED', 'maint_job', m.job_id, `${number} ${m.kind === 'VIDEO' ? 'video' : 'photo'} added`);
    return { status, parts_done: done };
  });
}

function getPart(db, user, mediaId, partNo) {
  const m = db.prepare("SELECT * FROM maint_media WHERE id=? AND status='READY'").get(id(mediaId, 'file'));
  const n = Number(partNo);
  if (!m || !Number.isInteger(n) || n < 0 || n >= m.parts) throw notFound('Not found');
  jobFor(db, user, m.job_id);
  const f = readFile(db, partName(m.file_key, n));
  if (!f) throw notFound('Not found');
  return { ...f, mime: m.parts === 1 ? m.mime : 'application/octet-stream' };
}

// Added by mistake: the person who added it, or the supervisor, takes it away while the job is not closed.
function remove(db, user, mediaId) {
  return db.tx(() => {
    const m = db.prepare("SELECT * FROM maint_media WHERE id=? AND status='READY'").get(id(mediaId, 'file'));
    if (!m) throw notFound('Not found');
    const j = jobFor(db, user, m.job_id);
    if (!canRemove(user, j, m)) throw new AppError(403, 'Only the person who added it or the maintenance supervisor can remove it');
    dropFiles(db, m);
    audit(db, user, 'MAINT_MEDIA_REMOVED', 'maint_job', j.id, `${j.number} ${m.kind === 'VIDEO' ? 'video' : 'photo'} removed`);
    return { ok: true };
  });
}

module.exports = { PART, LIMIT, start, addPart, getPart, remove, listFor, canAdd };
