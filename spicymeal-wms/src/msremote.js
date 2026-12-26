'use strict';
// Remote control of a linked TV (Menu Screens). Marketing asks from the screen's "TV details":
//   SYNC     read the content again now and check every file on the TV
//   RESTART  start the player again, as if the app had just been opened
//   CLEAR    delete the pictures and videos kept on the TV and download them again
//   SHOT     send a picture of what the screen shows now
// The request waits in ms_commands. The number in the TV's version file moves (src/mstv.js), so the TV, which reads that
// file every minute, reports at once and is handed the request; it does it and says how it went. A TV that is off or
// has no internet does not pick it up: the request is given up after half an hour instead of running at a surprising time.
const crypto = require('node:crypto');
const S = require('./services');
const { AppError, bad, audit, now } = S;
const { putFile, readFile } = require('./filestore');
const MS = require('./menuscreens');
const MSS = require('./msstore');
const TV = require('./mstv');

const KINDS = ['SYNC', 'RESTART', 'CLEAR', 'SHOT'];
const SAID = { SYNC: 'to read its content again', RESTART: 'to start the player again', CLEAR: 'to clear its files and download them again', SHOT: 'for a picture of its screen' };
const NOTES = ['NOT_SUPPORTED', 'ERROR', 'BAD_PICTURE'];   // what a TV may say went wrong; anything else is kept as ERROR
const SHOT_MAX = 600e3;      // a picture of the screen, as a JPEG
const KEEP = 30;             // requests kept per screen

const linkedTv = (db, screenId) => db.prepare("SELECT * FROM ms_devices WHERE screen_id=? AND status='LINKED'").get(screenId);
const row = (c) => ({ id: c.id, kind: c.kind, status: c.status, note: c.note, created_at: c.created_at, done_at: c.done_at, by_name: c.by_name ?? null });

/** Marketing asks the screen's TV to do something. Asking again while the same request is still open changes nothing. */
async function ask(db, user, screenId, body = {}, store = MSS.fromEnv()) {
  MS.must(user);
  const s = MS.getScreen(db, screenId);
  const kind = String(body.kind || '').toUpperCase();
  if (!KINDS.includes(kind)) throw bad('Choose what the TV should do');
  if (!s.active) throw bad('This screen is switched off. Switch it on first.');
  const d = linkedTv(db, s.id);
  if (!d) throw bad('No TV is linked to this screen');
  TV.settleCommands(db, s.id);
  const open = db.prepare("SELECT * FROM ms_commands WHERE screen_id=? AND kind=? AND status IN ('WAITING','SENT')").get(s.id, kind);
  if (open) return { ok: true, command: row(open), again: true };
  let cid;
  db.tx(() => {
    cid = db.prepare("INSERT INTO ms_commands (screen_id, device_id, kind, status, created_by, created_at) VALUES (?,?,?,'WAITING',?,?)").run(s.id, d.id, kind, user.id, now()).lastInsertRowid;
    // the number in the TV's version file moves, so the TV asks for its requests with its next look
    db.prepare('UPDATE ms_screens SET cmd_seq=cmd_seq+1, feed_dirty=feed_dirty+1 WHERE id=?').run(s.id);
    // only the newest requests of a screen are kept
    db.prepare('DELETE FROM ms_commands WHERE screen_id=? AND id NOT IN (SELECT id FROM ms_commands WHERE screen_id=? ORDER BY id DESC LIMIT ?)').run(s.id, s.id, KEEP);
    audit(db, user, 'MS_TV_COMMAND', 'ms_screens', s.id, `TV of menu screen ${s.slot} of ${s.branch_name} asked ${SAID[kind]}`);
  });
  await TV.publishFeeds(db, store).catch((e) => console.error('Menu screens feed files failed:', e.message)); // the minute job writes it then
  return { ok: true, command: row(db.prepare('SELECT * FROM ms_commands WHERE id=?').get(cid)) };
}

/** What was asked of this screen's TV lately and how it went, and when its last picture was taken. */
function remote(db, user, screenId) {
  MS.must(user);
  const s = MS.getScreen(db, screenId);
  TV.settleCommands(db, s.id);
  const commands = db.prepare(`SELECT c.*, u.name AS by_name FROM ms_commands c LEFT JOIN users u ON u.id=c.created_by
    WHERE c.screen_id=? ORDER BY c.id DESC LIMIT 8`).all(s.id).map(row);
  return { linked: !!linkedTv(db, s.id), active: !!s.active, commands, shot_at: s.shot_name ? s.shot_at : null };
}

/** The last picture the screen's TV sent. */
async function shot(db, user, screenId, store = MSS.fromEnv()) {
  MS.must(user);
  const s = MS.getScreen(db, screenId);
  if (!s.shot_name) throw S.notFound('No picture of this screen yet');
  if (s.shot_store === 'STORAGE') {
    if (!store) throw new AppError(503, 'The file storage is not set up on this server, so this file cannot be reached');
    const data = await store.get(`shots/${s.shot_name}`);
    if (!data) throw S.notFound('No picture of this screen yet');
    return { data, mime: 'image/jpeg' };
  }
  const f = readFile(db, s.shot_name);
  if (!f) throw S.notFound('No picture of this screen yet');
  return { ...f, mime: 'image/jpeg' };
}

const isJpeg = (b) => b.length > 1000 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;

/** The TV says how a request went. With a picture of the screen it sends the picture (a JPEG, as base64). */
async function report(db, tokenHash, commandId, body = {}, store = MSS.fromEnv()) {
  const { d, s } = TV.deviceOf(db, tokenHash);
  const c = db.prepare("SELECT * FROM ms_commands WHERE id=? AND device_id=? AND screen_id=? AND status IN ('WAITING','SENT')").get(Number(commandId) || 0, d.id, s.id);
  if (!c) throw S.notFound('Not found');
  let ok = body.ok === true;
  let note = ok ? null : (NOTES.includes(body.note) ? body.note : 'ERROR');
  if (ok && c.kind === 'SHOT') {
    const text = typeof body.shot === 'string' ? body.shot : '';
    const data = /^[A-Za-z0-9+/=\s]+$/.test(text) && text.length < SHOT_MAX * 1.4 ? Buffer.from(text, 'base64') : Buffer.alloc(0);
    if (!isJpeg(data) || data.length > SHOT_MAX) { ok = false; note = 'BAD_PICTURE'; } else {
      const name = `ms-shot-${crypto.randomBytes(12).toString('hex')}.jpg`;
      const where = store ? 'STORAGE' : 'DB';
      if (store) await store.put(`shots/${name}`, data, 'image/jpeg'); else putFile(db, name, data);
      await TV.dropShot(db, store, s);
      db.prepare('UPDATE ms_screens SET shot_name=?, shot_store=?, shot_at=? WHERE id=?').run(name, where, now(), s.id);
    }
  }
  db.prepare("UPDATE ms_commands SET status=?, note=?, done_at=? WHERE id=? AND status IN ('WAITING','SENT')").run(ok ? 'DONE' : 'FAILED', note, now(), c.id);
  return { ok: true };
}

module.exports = { ask, remote, shot, report, KINDS, SHOT_MAX };
