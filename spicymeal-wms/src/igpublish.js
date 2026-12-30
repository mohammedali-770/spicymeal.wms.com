'use strict';
// Publishing the posts of the Post plan on Instagram by themselves (src/instagram.js keeps the plan, src/socialnet.js the connection).
//   files        the pictures and videos of a post, sent in parts of 3 MB and then put together in the file storage (src/msstore.js)
//   schedule()   a person (administrator or Marketing) gives a post its time, or publishes it now
//   minute()     hands the files to Instagram up to an hour before the time, and publishes at the time
// Instagram fetches each file from the storage with a link that stops working after some hours. Nothing is published that a
// person did not schedule, and an answer that never came is looked up before anything is tried again, so no post goes out twice.
const crypto = require('node:crypto');
const S = require('./services');
const { AppError, bad, notFound, conflict, audit, now } = S;
const NET = require('./socialnet');
const N = require('./notify');
const MSS = require('./msstore');

const ADM = 'ADMIN', MKT = 'MARKETING';
const must = (u) => { if (!u || ![ADM, MKT].includes(u.role)) throw new AppError(403, 'Only the administrator or marketing can do this'); };
const PART = 3 * 1024 * 1024;
const TYPES = {
  'image/jpeg': { kind: 'IMAGE', ext: 'jpg', max: 8 * 1024 * 1024, magic: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  'video/mp4': { kind: 'VIDEO', ext: 'mp4', max: 50 * 1024 * 1024, magic: (b) => b.subarray(4, 8).toString('latin1') === 'ftyp' },
  'video/quicktime': { kind: 'VIDEO', ext: 'mov', max: 50 * 1024 * 1024, magic: (b) => ['ftyp', 'moov', 'mdat', 'wide', 'free'].includes(b.subarray(4, 8).toString('latin1')) },
};
const MAX_FILES = 10, CAPTION = 2200, HASHTAGS = 30;
const AHEAD = 60 * 60e3;      // the files are handed over this long before the time, so a file Instagram refuses is known early
const LATE = 3 * 3600e3;      // a post this late is not published any more: a person decides
const HOLD = 90e3;            // how long one server keeps a post to itself while it talks to Instagram
const LINK_SECONDS = 6 * 3600;
const WAITING = ['SCHEDULED', 'PREPARING', 'READY'];
const NO_PERMISSION = 'Instagram has not allowed the ERP to publish yet. The administrator adds the publishing permission at Meta and connects Instagram again.';
const NO_STORE = () => new AppError(503, 'The file storage is not set up on this server, so posts cannot be published from here');

const partName = (key, n) => `instagram/${key}/${n}`;
const fileName = (f) => `instagram/${f.file_key}/file.${TYPES[f.mime].ext}`;
const inMs = (ms) => new Date(Date.now() + ms).toISOString();
const postOf = (db, pid) => { const p = db.prepare('SELECT * FROM ig_posts WHERE id=?').get(S.id(pid, 'post')); if (!p) throw notFound('Post not found'); return p; };
const planOf = (db, postId) => db.prepare('SELECT * FROM ig_publish WHERE post_id=?').get(postId);
const filesOf = (db, postId) => db.prepare("SELECT * FROM ig_post_files WHERE post_id=? AND status='READY' ORDER BY sort, id").all(postId);
/** Nothing of a post changes while it waits to be published, while it is being published, or after. */
function free(db, post) {
  const r = planOf(db, post.id);
  if (r && r.state !== 'FAILED') throw conflict(r.state === 'DONE' ? 'This post is already published' : 'This post is scheduled. Take it off the schedule first, then change it.');
  if (post.status === 'POSTED') throw conflict('This post is already published');
}

/* ---------- the files ---------- */
/** Width and height written in a JPEG, or null. */
function jpegSize(b) {
  for (let i = 2; i + 9 < b.length;) {
    if (b[i] !== 0xff) return null;
    const m = b[i + 1];
    if (m === 0xff) { i += 1; continue; }
    if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) return { height: b.readUInt16BE(i + 5), width: b.readUInt16BE(i + 7) };
    i += 2 + b.readUInt16BE(i + 2);
  }
  return null;
}
/** Instagram wants the index of a video ("moov") before its pictures and sound ("mdat"); phones write it at the end. Moves it. */
function indexFirst(buf) {
  const boxes = (from, to) => {
    const out = [];
    for (let at = from; at + 8 <= to;) {
      let size = buf.readUInt32BE(at), head = 8;
      if (size === 1) { if (at + 16 > to) return null; size = Number(buf.readBigUInt64BE(at + 8)); head = 16; } else if (size === 0) size = to - at;
      if (size < head || at + size > to) return null;
      out.push({ at, size, head, type: buf.toString('latin1', at + 4, at + 8) });
      at += size;
    }
    return out;
  };
  const top = boxes(0, buf.length);
  const moov = top?.find((x) => x.type === 'moov'), mdat = top?.find((x) => x.type === 'mdat');
  if (!moov || !mdat || moov.at < mdat.at) return buf;
  const idx = Buffer.from(buf.subarray(moov.at, moov.at + moov.size));
  // every place that says where a piece of picture or sound starts moves on by the size of the index
  let ok = true;
  const fix = (from, to) => {
    for (const x of boxes(from, to) || (ok = false, [])) {
      if (['trak', 'mdia', 'minf', 'stbl'].includes(x.type)) { fix(x.at + x.head, x.at + x.size); continue; }
      if (x.type === 'cmov') ok = false;
      if (x.type !== 'stco' && x.type !== 'co64') continue;
      const o = x.at - moov.at + x.head, wide = x.type === 'co64', n = idx.readUInt32BE(o + 4), step = wide ? 8 : 4;
      if (o + 8 + n * step > x.at - moov.at + x.size) { ok = false; continue; }
      for (let i = 0; i < n; i += 1) {
        const p = o + 8 + i * step, v = wide ? Number(idx.readBigUInt64BE(p)) : idx.readUInt32BE(p);
        if (v < mdat.at || v >= moov.at) continue;   // a piece after the index does not move
        if (wide) idx.writeBigUInt64BE(BigInt(v + moov.size), p); else idx.writeUInt32BE(v + moov.size, p);
      }
    }
  };
  fix(moov.at + moov.head, moov.at + moov.size);
  if (!ok) return buf;
  return Buffer.concat([buf.subarray(0, mdat.at), idx, buf.subarray(mdat.at, moov.at), buf.subarray(moov.at + moov.size)]);
}

// Taken first by everything that changes the files or the schedule of a post, so that two of them wait for each other (Postgres).
const hold = (db, pid) => { db.prepare('UPDATE ig_posts SET updated_at=updated_at WHERE id=?').run(pid); return postOf(db, pid); };
const num = (v, max) => { const n = Number(v); return Number.isFinite(n) && n > 0 && n <= max ? Math.round(n) : null; };
/** Step 1 of an upload: what the file is. Then its parts in order (addPart), then finish(). */
async function startFile(db, user, pid, body = {}, store = MSS.fromEnv()) {
  must(user);
  if (!store) throw NO_STORE();
  const post = postOf(db, pid);
  free(db, post);
  // an upload of this post that was left half-way is dropped: the same person's at once, somebody else's after an hour
  for (const f of db.prepare("SELECT * FROM ig_post_files WHERE post_id=? AND status='UPLOADING' AND (created_by=? OR created_at<?)").all(post.id, user.id, inMs(-3600e3))) {
    try { await drop(db, f, store); } catch { /* the storage is away: tried again at the next upload */ }
  }
  const mime = String(body.mime || '').toLowerCase(), t = TYPES[mime];
  if (!t) throw bad('Choose a picture, or a video in MP4 or MOV');
  if (post.kind === 'REEL' && t.kind !== 'VIDEO') throw bad('A Reel needs a video');
  if (post.kind === 'PHOTO' && t.kind !== 'IMAGE') throw bad('This post is a photo. For a video, change its type to Reel.');
  const size = Number(body.size);
  if (!Number.isInteger(size) || size <= 0) throw bad('The file is empty');
  if (size > t.max) throw new AppError(413, t.kind === 'VIDEO' ? 'A video can be at most 50 MB. Make it shorter or smaller first.' : 'A picture can be at most 8 MB');
  const seconds = t.kind === 'VIDEO' ? num(body.seconds, 86400) : null;
  if (seconds && post.kind === 'STORY' && seconds > 60) throw bad('A video in a story can be at most 60 seconds');
  if (seconds && seconds > 900) throw bad('A Reel can be at most 15 minutes');
  const parts = Math.ceil(size / PART), key = crypto.randomBytes(12).toString('hex');
  return db.tx(() => {
    free(db, postOf(db, post.id));
    const have = db.prepare("SELECT COUNT(*) n, COALESCE(MAX(sort),0) s FROM ig_post_files WHERE post_id=? AND status<>'REMOVED'").get(post.id);
    if (Number(have.n) >= (post.kind === 'CAROUSEL' ? MAX_FILES : 1)) throw conflict(post.kind === 'CAROUSEL' ? 'A carousel can have at most 10 pictures and videos' : 'This post already has its file. Remove it first to use another one.');
    const id = Number(db.prepare(`INSERT INTO ig_post_files (post_id, sort, kind, mime, size, width, height, seconds, file_key, parts, created_by, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`)
      .run(post.id, Number(have.s) + 1, t.kind, mime, size, num(body.width, 20000), num(body.height, 20000), seconds, key, parts, user.id, now()).lastInsertRowid);
    return { id, parts, part_size: PART };
  });
}
const fileRow = (db, id) => { const f = db.prepare("SELECT * FROM ig_post_files WHERE id=? AND status<>'REMOVED'").get(S.id(id, 'file')); if (!f) throw notFound('Upload not found. Start it again.'); return f; };
async function addPart(db, user, fileId, partNo, body = {}, store = MSS.fromEnv()) {
  must(user);
  if (!store) throw NO_STORE();
  const f = fileRow(db, fileId), n = Number(partNo);
  if (!Number.isInteger(n) || n < 0 || n >= f.parts) throw bad('Invalid part');
  if (n < f.parts_done) return { parts_done: f.parts_done };   // sent twice (a retry): already kept
  if (n > f.parts_done) throw conflict('Parts must be sent in order');
  const buf = Buffer.from(String(body.data || '').replace(/^data:[^,]*,/, ''), 'base64');
  if (buf.length !== (n < f.parts - 1 ? PART : f.size - PART * (f.parts - 1))) throw bad('This part of the file did not arrive whole. Try again.');
  if (n === 0 && !TYPES[f.mime].magic(buf)) throw bad('Choose a picture, or a video in MP4 or MOV');
  await store.put(partName(f.file_key, n), buf);
  db.prepare("UPDATE ig_post_files SET parts_done=? WHERE id=? AND parts_done=? AND status='UPLOADING'").run(n + 1, f.id, n);
  return { parts_done: n + 1 };
}
/** The last step: the parts become one file, which is what Instagram fetches. It can be asked again if it was cut off. */
async function finish(db, user, fileId, store = MSS.fromEnv()) {
  must(user);
  if (!store) throw NO_STORE();
  const f = fileRow(db, fileId);
  if (f.status === 'READY') return forPost(db, user, f.post_id);
  free(db, postOf(db, f.post_id));
  if (f.parts_done < f.parts) throw conflict('The file did not arrive whole. Send it again.');
  const bufs = new Array(f.parts).fill(null);
  for (let i = 0; i < f.parts; i += 5) await Promise.all(bufs.slice(i, i + 5).map(async (_, k) => { bufs[i + k] = await store.get(partName(f.file_key, i + k)); }));
  if (bufs.some((b) => !b)) throw conflict('The file did not arrive whole. Send it again.');
  let whole = Buffer.concat(bufs), wh = null;
  if (f.kind === 'IMAGE') {
    wh = jpegSize(whole);
    const post = postOf(db, f.post_id);
    const r = wh && wh.height ? wh.width / wh.height : 0;
    // Instagram takes 4:5 up to 1.91:1 in the feed; a story takes any shape
    if (!wh || (post.kind !== 'STORY' && (r < 0.795 || r > 1.915))) {
      await drop(db, f, store);
      throw bad(wh ? 'Instagram does not take a picture this tall or this wide. Crop it to something between 4:5 (tall) and 1.91:1 (wide).' : 'That picture could not be read. Save it as a JPEG and try again.');
    }
  } else whole = indexFirst(whole);
  await store.put(fileName(f), whole, f.mime);
  // a colleague can have scheduled the post meanwhile: what goes out is what was there then
  db.tx(() => { free(db, hold(db, f.post_id)); db.prepare("UPDATE ig_post_files SET status='READY', width=COALESCE(?, width), height=COALESCE(?, height) WHERE id=? AND status='UPLOADING'").run(wh?.width ?? null, wh?.height ?? null, f.id); });
  try { await store.remove(bufs.map((_, n) => partName(f.file_key, n))); } catch { /* only space: the parts are not used again */ }
  return forPost(db, user, f.post_id);
}
async function drop(db, f, store) {
  db.prepare("UPDATE ig_post_files SET status='REMOVED' WHERE id=?").run(f.id);
  try { await store.remove([fileName(f), ...Array.from({ length: Math.min(f.parts, f.parts_done + 1) }, (_, n) => partName(f.file_key, n))]); } catch (e) {
    db.prepare("UPDATE ig_post_files SET status=? WHERE id=? AND status='REMOVED'").run(f.status, f.id);
    throw e;
  }
}
async function removeFile(db, user, fileId, store = MSS.fromEnv()) {
  must(user);
  if (!store) throw NO_STORE();
  const f = fileRow(db, fileId);
  db.tx(() => { free(db, hold(db, f.post_id)); db.prepare("UPDATE ig_post_files SET status='REMOVED' WHERE id=?").run(f.id); });
  await drop(db, f, store);
  return forPost(db, user, f.post_id);
}
/** The order the pictures of a carousel are shown in. */
function orderFiles(db, user, pid, body = {}) {
  must(user);
  const post = postOf(db, pid), have = filesOf(db, post.id).map((f) => f.id), want = (Array.isArray(body.order) ? body.order : []).map(Number);
  if (want.length !== have.length || new Set(want).size !== want.length || want.some((x) => !have.includes(x))) throw conflict('The files changed meanwhile. Open the post again.');
  db.tx(() => { free(db, hold(db, post.id)); want.forEach((id, i) => db.prepare('UPDATE ig_post_files SET sort=? WHERE id=?').run(i + 1, id)); });
  return forPost(db, user, post.id);
}
/** A picture as it is, or for a video a link of the storage that works for a while. */
async function getFile(db, user, fileId, store = MSS.fromEnv()) {
  must(user);
  if (!store) throw NO_STORE();
  const f = db.prepare("SELECT * FROM ig_post_files WHERE id=? AND status='READY'").get(S.id(fileId, 'file'));
  if (!f) throw notFound('Not found');
  if (f.kind === 'VIDEO') {
    const url = (await store.sign([fileName(f)], 3600))[fileName(f)];
    if (!url) throw notFound('Not found');
    return { redirect: url };
  }
  const data = await store.get(fileName(f));
  if (!data) throw notFound('Not found');
  return { data, mime: f.mime };
}

/* ---------- the schedule ---------- */
const captionOf = (post, english) => [post.caption_ar, (english || !post.caption_ar) && post.caption_en, post.hashtags].filter(Boolean).join('\n\n');
const shown = (r) => (r ? { state: r.state, publish_at: r.publish_at, error: r.error, english: !!r.english } : null);
const accountOf = (db) => db.prepare("SELECT * FROM social_accounts WHERE platform='INSTAGRAM' AND active=1 ORDER BY id LIMIT 1").get();
const fileOut = (f) => ({ id: f.id, kind: f.kind, size: f.size, width: f.width, height: f.height, seconds: f.seconds });
function forPost(db, user, pid) {
  must(user);
  const post = postOf(db, pid);
  return { post, files: filesOf(db, post.id).map(fileOut), publish: shown(planOf(db, post.id)), connected: !!accountOf(db), storage: MSS.configured() };
}
/** For the list of the Post plan: the schedule of each post. */
const plans = (db, from, to) => Object.fromEntries(db.prepare('SELECT r.* FROM ig_publish r JOIN ig_posts p ON p.id=r.post_id WHERE p.plan_day BETWEEN ? AND ?').all(from, to).map((r) => [r.post_id, shown(r)]));

function check(post, files, caption) {
  const n = files.length, video = files.filter((f) => f.kind === 'VIDEO').length;
  if (!n) throw bad('Add the picture or video first');
  if (post.kind === 'PHOTO' && (n !== 1 || video)) throw bad('A photo post needs exactly one picture');
  if (post.kind === 'REEL' && (n !== 1 || !video)) throw bad('A Reel needs exactly one video');
  if (post.kind === 'STORY' && n !== 1) throw bad('A story needs exactly one picture or video');
  if (post.kind === 'CAROUSEL' && (n < 2 || n > MAX_FILES)) throw bad('A carousel needs 2 to 10 pictures or videos');
  for (const f of files) {
    const r = f.kind === 'IMAGE' && f.height ? f.width / f.height : 1;   // the type can have changed after the picture was added
    if (post.kind !== 'STORY' && (r < 0.795 || r > 1.915)) throw bad('Instagram does not take a picture this tall or this wide. Crop it to something between 4:5 (tall) and 1.91:1 (wide).');
    if (post.kind === 'STORY' && f.seconds > 60) throw bad('A video in a story can be at most 60 seconds');
    if (f.seconds && f.seconds < 3) throw bad('A video must be at least 3 seconds');
  }
  if (post.kind === 'STORY') return;
  if (/\[\s*(\.\.|…)/.test(caption)) throw bad('The caption still has [..] to fill in');
  if (caption.length > CAPTION) throw bad('The caption with its hashtags is too long for Instagram (at most 2,200 characters)');
  if ((caption.match(/#[\p{L}\p{N}_]+/gu) || []).length > HASHTAGS) throw bad('Instagram takes at most 30 hashtags');
}

/** Gives a post its time. `at` is a moment (ISO), or `now: true`. */
async function schedule(db, user, pid, body = {}, { fetchImpl = globalThis.fetch, env = process.env, store = MSS.fromEnv() } = {}) {
  must(user);
  if (!store) throw NO_STORE();
  const post = postOf(db, pid);
  free(db, post);
  const at = body.now === true ? new Date() : new Date(typeof body.at === 'string' && /(Z|[+-]\d\d:\d\d)$/.test(body.at) ? body.at : NaN);
  if (Number.isNaN(at.getTime())) throw bad('Choose the day and time');
  if (body.now !== true && at.getTime() < Date.now() + 60e3) throw bad('Choose a time that is still to come, or publish it now');
  if (at.getTime() > Date.now() + 180 * 864e5) throw bad('Choose a time in the next 6 months');
  const english = body.english === true;
  check(post, filesOf(db, post.id), captionOf(post, english));
  const a = accountOf(db);
  if (!a) throw conflict('Instagram is not connected yet. The administrator connects it under Customer Inbox, Connections.');
  const token = await NET.tokenOf(db, a, { fetchImpl, env });
  if (!token) throw conflict('Instagram must be connected again first (Customer Inbox, Connections)');
  // the same question tells whether we may publish at all, and how many posts of the last 24 hours are left
  const q = await NET.ig.quota(fetchImpl, token, a.external_id);
  if (!q.ok) throw q.unknown || !denied(q) ? new AppError(502, 'Instagram did not answer. Try again in a moment.') : conflict(NO_PERMISSION);
  return db.tx(() => {
    const p = hold(db, post.id);
    free(db, p);
    check(p, filesOf(db, p.id), captionOf(p, english));
    const day = new Date(at.getTime() + 3 * 3600e3).toISOString().slice(0, 10);
    db.prepare('DELETE FROM ig_publish WHERE post_id=?').run(p.id);
    db.prepare("INSERT INTO ig_publish (post_id, account_id, publish_at, english, state, next_at, scheduled_by, scheduled_at) VALUES (?,?,?,?,'SCHEDULED',?,?,?)")
      .run(p.id, a.id, at.toISOString(), english ? 1 : 0, new Date(Math.max(Date.now(), at.getTime() - AHEAD)).toISOString(), user.id, now());
    db.prepare("UPDATE ig_posts SET plan_day=?, status='READY', updated_at=? WHERE id=?").run(day, now(), p.id);
    audit(db, user, 'IG_POST_SCHEDULE', 'ig_posts', p.id, `Instagram post ${p.title}: will be published ${at.toISOString()}`);
    return forPost(db, user, p.id);
  });
}
function unschedule(db, user, pid) {
  must(user);
  const post = postOf(db, pid);
  return db.tx(() => {
    const gone = db.prepare(`DELETE FROM ig_publish WHERE post_id=? AND state IN ('SCHEDULED','PREPARING','READY','FAILED')`).run(post.id).changes;
    if (!gone && planOf(db, post.id)) throw conflict('It is being published right now, or already is');
    if (gone) audit(db, user, 'IG_POST_UNSCHEDULE', 'ig_posts', post.id, `Instagram post ${post.title}: taken off the schedule`);
    return forPost(db, user, post.id);
  });
}

/* ---------- every minute ---------- */
const denied = (r) => [10, 190, 200, 803].includes(Number(r.code)) || (Number(r.code) === 100 && /permission/i.test(r.error || '')) || r.status === 403;
const busy = (r) => r.unknown || r.status === 429 || [1, 2, 4, 17, 32, 613].includes(Number(r.code)) || r.body?.error?.is_transient === true;
const said = (r) => (denied(r) ? NO_PERMISSION : String(r.body?.error?.error_user_msg || r.error || 'Instagram refused it').slice(0, 300));

async function minute(db, { fetchImpl = globalThis.fetch, env = process.env, store = MSS.fromEnv(), deadline = Date.now() + 30e3 } = {}) {
  let changed = 0;
  const due = db.prepare(`SELECT * FROM ig_publish WHERE state IN ('SCHEDULED','PREPARING','READY','PUBLISHING') AND next_at<=? ORDER BY publish_at, post_id LIMIT 10`).all(now());
  for (const r of due) {
    if (Date.now() > deadline - 5e3) break;
    changed += await turn(db, r, { fetchImpl, env, store, deadline });
  }
  return changed;
}
// One post, one step after the other as far as it goes now. Only the server that holds the claim writes; taking a post off the
// schedule deletes its row, so whatever is still under way for it then changes nothing.
async function turn(db, row, { fetchImpl, env, store, deadline }) {
  const claim = crypto.randomBytes(8).toString('hex');
  if (!db.prepare("UPDATE ig_publish SET claim=?, next_at=? WHERE post_id=? AND state=? AND next_at=? AND COALESCE(claim,'')=?").run(claim, inMs(HOLD), row.post_id, row.state, row.next_at, row.claim || '').changes) return 0;
  let r = { ...row, claim }, moved = 0;
  const set = (f) => {
    const k = Object.keys(f);
    const ok = db.prepare(`UPDATE ig_publish SET ${k.map((x) => `${x}=?`).join(', ')} WHERE post_id=? AND claim=?`).run(...k.map((x) => f[x]), r.post_id, claim).changes > 0;
    if (ok) { r = { ...r, ...f }; moved = 1; }
    return ok;
  };
  const wait = (ms) => { set({ next_at: inMs(ms) }); return moved; };
  const fail = (why) => {
    db.tx(() => {
      if (!set({ state: 'FAILED', error: why, next_at: inMs(0) })) return;
      const p = db.prepare('SELECT title FROM ig_posts WHERE id=?').get(r.post_id);
      tell(db, r, 'An Instagram post was not published', p.title);
      audit(db, null, 'IG_POST_FAILED', 'ig_posts', r.post_id, `Instagram post ${p.title}: not published. ${why}`);
    });
    return moved;
  };
  // tried again a few times when Instagram is busy or silent, with longer breaks
  const again = (x) => { if (r.tries >= 6 || !busy(x)) return fail(said(x)); set({ tries: r.tries + 1, next_at: inMs(60e3 * (r.tries + 1)) }); return moved; };

  const post = db.prepare('SELECT * FROM ig_posts WHERE id=?').get(r.post_id);
  const a = db.prepare('SELECT * FROM social_accounts WHERE id=?').get(r.account_id);
  const token = a && await NET.tokenOf(db, a, { fetchImpl, env });
  if (!token) return r.state === 'PUBLISHING' ? unsure() : fail('Instagram must be connected again first (Customer Inbox, Connections)');
  const at = Date.parse(r.publish_at), us = a.external_id;
  if (r.state !== 'PUBLISHING' && Date.now() > at + LATE) return fail('Its time passed more than 3 hours ago. Choose a new time.');

  // 1. Instagram is told where each file is, and fetches it
  if (r.state === 'SCHEDULED') {
    if (!store) return fail('The file storage is not set up on this server, so posts cannot be published from here');
    const files = filesOf(db, post.id);
    let links;
    try { links = await store.sign(files.map(fileName), LINK_SECONDS); } catch { if (r.tries >= 6) return fail('The file storage did not answer'); set({ tries: r.tries + 1 }); return wait(60e3); }
    if (!files.length || files.some((f) => !links[fileName(f)])) return fail('A file of this post is missing. Add it again.');
    const caption = captionOf(post, !!r.english), made = JSON.parse(r.children || '[]');
    for (const f of files.slice(made.length)) {
      if (Date.now() > deadline - 15e3) return wait(0);   // the rest at the next turn
      const video = f.kind === 'VIDEO', url = links[fileName(f)];
      const c = await NET.ig.container(fetchImpl, token, us, {
        [video ? 'video_url' : 'image_url']: url,
        ...(post.kind === 'CAROUSEL' ? { is_carousel_item: true, ...(video ? { media_type: 'VIDEO' } : {}) }
          : post.kind === 'STORY' ? { media_type: 'STORIES' } : { ...(video ? { media_type: 'REELS', share_to_feed: true } : {}), ...(caption ? { caption } : {}) }) });
      if (!c.ok || !c.body.id) return again(c);
      made.push(String(c.body.id));
      if (!set({ children: JSON.stringify(made) })) return moved;   // kept one by one, so a turn that is cut off goes on from here
    }
    const single = post.kind !== 'CAROUSEL';
    if (!set({ state: 'PREPARING', children: single ? null : JSON.stringify(made), container_id: single ? made[0] : null, made_at: now(), tries: 0 })) return moved;
  }
  // 2. until it has everything; a carousel is put together once all its files are there
  if (r.state === 'PREPARING') {
    const ids = r.container_id ? [r.container_id] : JSON.parse(r.children);
    for (let i = 0; ; i += 1) {
      const got = await Promise.all(ids.map((id) => NET.ig.containerState(fetchImpl, token, id)));
      const wrong = got.find((x) => !x.ok);
      if (wrong) return again(wrong);
      if (got.some((x) => x.body.status_code === 'EXPIRED')) { set({ state: 'SCHEDULED', container_id: null, children: null }); return wait(0); }
      const err = got.find((x) => x.body.status_code === 'ERROR');
      if (err) return fail(`Instagram could not use the file${err.body.status ? `: ${String(err.body.status).slice(0, 200)}` : ''}`);
      if (got.every((x) => x.body.status_code === 'FINISHED')) break;
      if (Date.now() - Date.parse(r.made_at) > 45 * 60e3) return fail('Instagram did not finish reading the file');
      if (i >= 2 || Date.now() > deadline - 12e3) return wait(30e3);   // pictures take a moment, videos some minutes
      await new Promise((ok) => { setTimeout(ok, 3e3); });
    }
    if (!r.container_id) {
      const caption = captionOf(post, !!r.english);
      const c = await NET.ig.container(fetchImpl, token, us, { media_type: 'CAROUSEL', children: ids.join(','), ...(caption ? { caption } : {}) });
      if (!c.ok || !c.body.id) return again(c);
      set({ container_id: String(c.body.id), tries: 0 });
      return wait(0);
    }
    if (!set({ state: 'READY', tries: 0, next_at: at > Date.now() ? r.publish_at : inMs(HOLD) })) return moved;
    if (at > Date.now()) return moved;
  }
  // 3. at its time. The state is written before the call, so an answer that gets lost is looked up and never simply repeated.
  if (r.state === 'READY') {
    if (!set({ state: 'PUBLISHING', sent_at: now(), next_at: inMs(HOLD) })) return moved;
    const p = await NET.ig.publish(fetchImpl, token, us, r.container_id);
    if (p.ok && p.body.id) return done(String(p.body.id));
    if (p.unknown || p.ok) return wait(60e3);
    if (busy(p) || Number(p.code) === 9007) { if (r.tries >= 6) return fail(said(p)); set({ state: 'READY', tries: r.tries + 1 }); return wait(60e3); }
    return fail(said(p));
  }
  // 4. it was sent, but no answer came: Instagram is asked what became of it
  if (r.state === 'PUBLISHING') {
    const c = await NET.ig.containerState(fetchImpl, token, r.container_id);
    if (c.ok && c.body.status_code === 'PUBLISHED') return done(null);
    if (c.ok && ['ERROR', 'EXPIRED'].includes(c.body.status_code)) return fail('Instagram did not publish it. Schedule it again.');
    // still not published some minutes after it was sent: that call came to nothing
    if (c.ok && c.body.status_code === 'FINISHED' && Date.now() - Date.parse(r.sent_at) > 3 * 60e3) {
      if (r.tries >= 3) return fail('Instagram did not publish it. Schedule it again.');
      set({ state: 'READY', tries: r.tries + 1 }); return wait(0);
    }
    return unsure();
  }
  return moved;

  function unsure() {
    if (Date.now() - Date.parse(r.sent_at) > 20 * 60e3) return fail('Could not confirm that it was published. Look at Instagram before you schedule it again.');
    return wait(60e3);
  }
  async function done(mediaId) {
    let link = null;
    if (mediaId) { const m = await NET.ig.permalink(fetchImpl, token, mediaId); link = m.ok ? m.body.permalink : null; }
    if (!/^https:\/\/(www\.)?instagram\.com\/\S{1,250}$/.test(link || '')) link = null;
    db.tx(() => {
      if (!set({ state: 'DONE', media_id: mediaId, error: null, done_at: now() })) return;
      db.prepare("UPDATE ig_posts SET status='POSTED', posted_at=?, post_url=COALESCE(?, post_url), updated_at=? WHERE id=?").run(S.today(), link, now(), post.id);
      tell(db, r, 'An Instagram post was published', post.title);
      audit(db, null, 'IG_POST_PUBLISHED', 'ig_posts', post.id, `Instagram post ${post.title}: published by the ERP`);
    });
    return moved;
  }
}
function tell(db, r, title, body) {
  const ids = [r.scheduled_by, ...N.roleUsers(db, MKT)];
  N.notify(db, ids, { kind: 'REQUEST', title, body, link: '#/instagram?tab=plan' });
}

module.exports = { startFile, addPart, finish, removeFile, orderFiles, getFile, forPost, plans, schedule, unschedule, minute, planOf, PART, indexFirst, jpegSize, captionOf, WAITING };
