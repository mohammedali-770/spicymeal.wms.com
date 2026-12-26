'use strict';
// Menu screens, urgent message: something that must be on the screens now ("Closed today from 4 pm", a recall, a
// correction of a price) and goes away by itself.
//   - It is a text (a title and a few lines), one picture from the files, or a playlist.
//   - It goes to every screen or to chosen screens and shows until its end time, ahead of campaigns, time slots and
//     the usual playlist. Only a screen's closed hours stay black.
//   - Of two urgent messages on one screen the one sent last shows.
//   - Marketing can stop one before its time. The minute job marks the ones whose time is over as ended, so the screens
//     stop keeping their files; a TV does not wait for that, it follows the end time on its own clock.
// What reaches the players is put together in src/menuscreens.js (feedBody), from the rows kept here.
const S = require('./services');
const { bad, notFound, conflict, id, audit, now } = S;
const MS = require('./menuscreens');

const KINDS = ['TEXT', 'MEDIA', 'PLAYLIST'];
const MINUTES = [15, 30, 60, 120, 240, 480, 1440];   // how long a message can show
const MAX_ACTIVE = 20;
const KEPT = 10;                                      // ended messages still listed

const stateOf = (u, t) => (!u.ended_at && Date.parse(u.ends_at) > t ? 'showing' : u.stopped_by ? 'stopped' : 'ended');

/** The messages that show now, and the last few that ended. */
function list(db, user, { nowMs = Date.now() } = {}) {
  MS.must(user);
  const active = new Set(db.prepare('SELECT id FROM ms_screens WHERE active=1').all().map((s) => Number(s.id)));
  const reach = new Map();
  for (const r of db.prepare('SELECT urgent_id, screen_id FROM ms_urgent_screens ORDER BY screen_id').all()) {
    if (!reach.has(r.urgent_id)) reach.set(r.urgent_id, []);
    reach.get(r.urgent_id).push(Number(r.screen_id));
  }
  // the ones that show now come first, so that no number of newer, ended ones can push them out of the list
  const rows = db.prepare(`SELECT u.*, m.title AS media_title, p.name AS playlist_name, c.name AS by_name, x.name AS stopped_by_name
    FROM ms_urgent u LEFT JOIN ms_media m ON m.id=u.media_id LEFT JOIN ms_playlists p ON p.id=u.playlist_id
    LEFT JOIN users c ON c.id=u.created_by LEFT JOIN users x ON x.id=u.stopped_by 
    ORDER BY CASE WHEN u.ended_at IS NULL AND u.ends_at > ? THEN 0 ELSE 1 END, u.id DESC LIMIT 60`).all(new Date(nowMs).toISOString()).map((u) => {
    const screen_ids = reach.get(u.id) || [];
    return { id: u.id, kind: u.kind, title: u.title, body: u.body, media_id: u.media_id, media_title: u.media_title, playlist_id: u.playlist_id, playlist_name: u.playlist_name,
      everywhere: u.everywhere ? 1 : 0, screen_ids, screens: u.everywhere ? active.size : screen_ids.filter((x) => active.has(x)).length,
      ends_at: u.ends_at, ended_at: u.ended_at, created_at: u.created_at, by_name: u.by_name, stopped_by_name: u.stopped_by_name, state: stateOf(u, nowMs) };
  });
  const showing = rows.filter((u) => u.state === 'showing');
  return { showing, ended: rows.filter((u) => u.state !== 'showing').slice(0, KEPT), minutes: MINUTES, now: new Date(nowMs).toISOString() };
}

function send(db, user, body, { nowMs = Date.now() } = {}) {
  MS.must(user);
  const kind = String(body.kind || '');
  if (!KINDS.includes(kind)) throw bad('Choose what to show: a text, a picture or a playlist');
  let title = null, text = null, mediaId = null, playlistId = null, label;
  if (kind === 'TEXT') {
    title = MS.text(body.title, 80, 'Title') || null;
    text = MS.text(body.body, 400, 'The message') || null;
    if (!title && !text) throw bad('Write the message');
    label = title || text;
  } else if (kind === 'MEDIA') {
    const m = db.prepare("SELECT id, title, kind FROM ms_media WHERE id=? AND status='READY'").get(id(body.media_id, 'picture'));
    if (!m) throw notFound('The picture is not ready or was removed');
    if (m.kind !== 'IMAGE') throw bad('Choose a picture. To show a video, put it in a playlist.');
    mediaId = m.id; label = m.title;
  } else {
    const p = MS.activePlaylist(db, body.playlist_id);
    playlistId = p.id; label = p.name;
  }
  const minutes = Number(body.minutes);
  if (!MINUTES.includes(minutes)) throw bad('Choose how long the message shows');
  const everywhere = body.everywhere ? 1 : 0;
  const ids = everywhere ? [] : [...new Set(S.arr(body.screen_ids ?? [], 'screens').map((x) => id(x, 'screen')))];
  for (const sid of ids) MS.getScreen(db, sid);
  if (!everywhere && !ids.length) throw bad('Choose at least one screen');
  endOld(db, { nowMs });
  if (db.prepare('SELECT COUNT(*) n FROM ms_urgent WHERE ended_at IS NULL').get().n >= MAX_ACTIVE) throw conflict(`At most ${MAX_ACTIVE} urgent messages at the same time. Stop one first.`);
  const ends = new Date(nowMs + minutes * 60e3).toISOString();
  return db.tx(() => {
    const uid = Number(db.prepare('INSERT INTO ms_urgent (kind, title, body, media_id, playlist_id, everywhere, ends_at, created_by, created_at) VALUES (?,?,?,?,?,?,?,?,?)')
      .run(kind, title, text, mediaId, playlistId, everywhere, ends, user.id, now()).lastInsertRowid);
    for (const sid of ids) db.prepare('INSERT INTO ms_urgent_screens (urgent_id, screen_id) VALUES (?,?)').run(uid, sid);
    MS.touchFeeds(db);
    audit(db, user, 'MS_URGENT_SEND', 'ms_urgent', uid, `Urgent message on the menu screens: "${String(label).slice(0, 80)}" (${kind.toLowerCase()}, ${everywhere ? 'every screen' : `${ids.length} screen(s)`}, ${minutes} minutes)`);
    return { id: uid, ends_at: ends };
  });
}

function stop(db, user, urgentId) {
  MS.must(user);
  const u = db.prepare('SELECT * FROM ms_urgent WHERE id=?').get(id(urgentId, 'urgent message'));
  if (!u) throw notFound('Urgent message not found');
  if (u.ended_at) return { ok: true };
  return db.tx(() => {
    db.prepare('UPDATE ms_urgent SET ended_at=?, stopped_by=? WHERE id=? AND ended_at IS NULL').run(now(), user.id, u.id);
    MS.touchFeeds(db);
    audit(db, user, 'MS_URGENT_STOP', 'ms_urgent', u.id, 'Urgent message on the menu screens stopped');
    return { ok: true };
  });
}

/** Marks the messages whose time is over as ended. The screens' content moves on only when something was marked. Run by
 *  the minute job, and before a new message is sent. */
function endOld(db, { nowMs = Date.now() } = {}) {
  const t = new Date(nowMs).toISOString();
  return db.prepare('UPDATE ms_urgent SET ended_at=? WHERE ended_at IS NULL AND ends_at <= ?').run(t, t).changes;
}
function expire(db, opts) {
  const n = endOld(db, opts);
  if (n) MS.touchFeeds(db);
  return { ended: n };
}

module.exports = { list, send, stop, expire, MINUTES, MAX_ACTIVE };
