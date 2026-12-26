'use strict';
// Menu screens, play log: what each screen showed, where, how many times and for how long ("proof of play").
//   - The player counts by itself, also without internet: for every day (Riyadh), and every picture or video in every
//     playlist, how often it came on and for how many seconds. It sends the day's totals so far, not single plays, so
//     the log stays small (some 20 lines a screen a day) and a report that is sent twice changes nothing.
//   - A linked TV sends them with its report (src/mstv.js), a TV that uses the website player on its own (public/screen.js).
//   - `source` tells players apart, for each one counts from zero: 'd<id>' a linked TV, 'w<random>' a browser.
//   - Lines are kept for KEEP_DAYS and then deleted by the hourly job.
// It is the player's own word: it cannot know whether the TV panel was switched off while the app went on playing.
const S = require('./services');
const { bad, id } = S;
const MS = require('./menuscreens');

const KEEP_DAYS = 400;            // a little over a year, so a month can be compared with the same month last year
const LATE_DAYS = 60;             // a TV that was without internet may still send days this old
const MAX_ROWS = 200;             // lines in one report; the player sends the rest with its next one
const MAX_RANGE = 92;             // days in one look
const MAX_DETAIL = 15000;         // lines in one Excel file
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const addDays = (d, n) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);

const whole = (v, max) => { const n = Number(v); return Number.isInteger(n) && n >= 0 && n <= max ? n : null; };
const idOr0 = (v) => (v === undefined || v === null ? 0 : whole(v, 2147483647));
const moment = (v, day) => { const t = typeof v === 'string' && v.length <= 40 ? Date.parse(v) : NaN; return Number.isFinite(t) && MS.riyadhNow(t).day >= day && MS.riyadhNow(t).day <= addDays(day, 1) ? new Date(t).toISOString() : null; };

/** Takes a player's totals. A line that cannot be right is left out without a word: the player would only send it again. */
function record(db, screenId, source, rows, { nowMs = Date.now() } = {}) {
  if (!Array.isArray(rows) || !rows.length) return 0;
  const today = MS.riyadhNow(nowMs).day, first = addDays(today, -LATE_DAYS), last = addDays(today, 1); // a TV's clock may run ahead
  const lines = new Map();
  for (const r of rows.slice(0, MAX_ROWS)) {
    if (!r || typeof r !== 'object' || !DAY.test(String(r.d)) || !MS.validDay(r.d) || r.d < first || r.d > last) continue;
    const l = { day: r.d, playlist_id: idOr0(r.p), media_id: idOr0(r.m), campaign_id: idOr0(r.c), urgent_id: idOr0(r.u), plays: whole(r.n, 1e6), seconds: whole(r.s, 90000),
      first_at: moment(r.a, r.d), last_at: moment(r.z, r.d) };
    if (Object.values(l).slice(0, 7).some((v) => v === null) || !(l.media_id || l.urgent_id)) continue;
    lines.set([l.day, l.playlist_id, l.media_id, l.campaign_id, l.urgent_id].join(), l);
  }
  // only what the ERP knows: files, playlists and messages stay listed after they are removed; a deleted campaign keeps the name it had
  const known = (table, key, col = 'id') => {
    const ids = [...new Set([...lines.values()].map((l) => l[key]).filter(Boolean))];
    return new Map(ids.length ? db.prepare(`SELECT id, ${col} AS name FROM ${table} WHERE id IN (${ids.map(() => '?').join(',')})`).all(...ids).map((x) => [Number(x.id), x.name]) : []);
  };
  const media = known('ms_media', 'media_id'), lists = known('ms_playlists', 'playlist_id'), urgent = known('ms_urgent', 'urgent_id'), camps = known('ms_campaigns', 'campaign_id', 'name');
  const good = [...lines.values()].filter((l) => (!l.media_id || media.has(l.media_id)) && (!l.playlist_id || lists.has(l.playlist_id)) && (!l.urgent_id || urgent.has(l.urgent_id)));
  if (!good.length) return 0;
  const cols = ['screen_id', 'source', 'day', 'playlist_id', 'media_id', 'campaign_id', 'urgent_id', 'campaign_name', 'plays', 'seconds', 'first_at', 'last_at'];
  const more = (c, op) => `${c}=CASE WHEN ms_plays.${c} IS NULL OR excluded.${c} ${op} ms_plays.${c} THEN excluded.${c} ELSE ms_plays.${c} END`;
  // totals only grow: an answer that got lost, or an older report that arrives late, never counts twice or takes away
  db.prepare(`INSERT INTO ms_plays (${cols.join(', ')}) VALUES ${good.map(() => `(${cols.map(() => '?').join(',')})`).join(', ')}
    ON CONFLICT(screen_id, source, day, playlist_id, media_id, campaign_id, urgent_id) DO UPDATE SET
      campaign_name=COALESCE(ms_plays.campaign_name, excluded.campaign_name), ${more('plays', '>')}, ${more('seconds', '>')}, ${more('first_at', '<')}, ${more('last_at', '>')}`)
    .run(...good.flatMap((l) => [screenId, source, l.day, l.playlist_id, l.media_id, l.campaign_id, l.urgent_id, l.campaign_id ? camps.get(l.campaign_id) ?? null : null, l.plays, l.seconds, l.first_at, l.last_at]));
  return good.length;
}

/** A browser that plays a screen from its screen login. Marketing's own look from the office is not counted. */
function fromBrowser(db, user, body, opts) {
  const s = db.prepare('SELECT id FROM ms_screens WHERE user_id=? AND active=1').get(user.id);
  if (!s) throw new S.AppError(403, 'This login is not a menu screen');
  const who = String(body.source || '');
  if (!/^[a-z0-9]{8,32}$/.test(who)) throw bad('Invalid report');
  // the totals name the screen they were counted for: a browser that played another screen before may still hold that one's
  if (Number(body.screen) !== Number(s.id)) return { plays_ok: false };
  record(db, s.id, `w${who}`, body.plays, opts);
  return { plays_ok: true };
}

// ───────────────────────── the report ─────────────────────────
const BY = ['file', 'why', 'screen', 'day'];
const n = (v) => Number(v) || 0;

function filterOf(db, query, nowMs) {
  const today = MS.riyadhNow(nowMs).day;
  const to = query.to || today, from = query.from || addDays(to, -6);
  for (const d of [from, to]) if (!DAY.test(String(d)) || !MS.validDay(d)) throw bad('Invalid date');
  if (from > to) throw bad('The first day is after the last day');
  if (Date.parse(to) - Date.parse(from) >= MAX_RANGE * 864e5) throw bad(`Choose at most ${MAX_RANGE} days`);
  const where = ['p.day >= ?', 'p.day <= ?'], args = [from, to];
  const branch = query.branch_id ? id(query.branch_id, 'branch') : null;
  if (branch) { where.push('s.branch_id=?'); args.push(branch); }
  if (query.screen_id) { where.push('p.screen_id=?'); args.push(id(query.screen_id, 'screen')); }
  // one file, one campaign, one urgent message, or what the screens play without either
  if (query.media_id) { where.push('p.media_id=?'); args.push(id(query.media_id, 'file')); }
  if (query.campaign_id) { where.push('p.campaign_id=?'); args.push(id(query.campaign_id, 'campaign')); }
  if (query.urgent_id) { where.push('p.urgent_id=?'); args.push(id(query.urgent_id, 'message')); }
  if (query.usual) where.push('p.campaign_id=0 AND p.urgent_id=0');
  return { from, to, branch, sql: `FROM ms_plays p JOIN ms_screens s ON s.id=p.screen_id JOIN branches b ON b.id=s.branch_id WHERE ${where.join(' AND ')}`, args };
}
const SUMS = 'SUM(p.plays) plays, SUM(p.seconds) seconds, COUNT(DISTINCT p.screen_id) screens, COUNT(DISTINCT p.day) days, MIN(p.first_at) first_at, MAX(p.last_at) last_at';
const sums = (r) => ({ plays: n(r.plays), seconds: n(r.seconds), screens: n(r.screens), days: n(r.days), first_at: r.first_at, last_at: r.last_at });
const urgentName = (u) => (u.kind === 'TEXT' ? String(u.title || u.body || '').slice(0, 80) : u.kind === 'MEDIA' ? u.media_title : u.playlist_name) || '';
const urgentRows = (db) => new Map(db.prepare(`SELECT u.id, u.kind, u.title, u.body, m.title AS media_title, l.name AS playlist_name FROM ms_urgent u
  LEFT JOIN ms_media m ON m.id=u.media_id LEFT JOIN ms_playlists l ON l.id=u.playlist_id`).all().map((u) => [Number(u.id), u]));

/** What played between two days: by file, by reason (campaign, urgent message, the usual content), by screen or by day. */
function report(db, user, query = {}, { nowMs = Date.now() } = {}) {
  MS.must(user);
  const f = filterOf(db, query, nowMs);
  const by = BY.includes(query.by) ? query.by : 'file';
  const all = (cols, group) => db.prepare(`SELECT ${cols}${cols ? ', ' : ''}${SUMS} ${f.sql}${group ? ` GROUP BY ${group}` : ''}`).all(...f.args);
  const total = sums(all('', '')[0]);
  let rows;
  if (by === 'file') {
    // a message in words has no file: it is listed under its own words
    const urgent = urgentRows(db);
    const files = new Map(db.prepare('SELECT id, title, kind, slide FROM ms_media').all().map((m) => [Number(m.id), m]));
    rows = all('p.media_id, CASE WHEN p.media_id=0 THEN p.urgent_id ELSE 0 END AS text_id', 'p.media_id, CASE WHEN p.media_id=0 THEN p.urgent_id ELSE 0 END').map((r) => {
      const m = files.get(n(r.media_id)), u = urgent.get(n(r.text_id));
      return { media_id: n(r.media_id) || null, urgent_id: n(r.text_id) || null, kind: m ? (m.kind === 'VIDEO' ? 'VIDEO' : m.slide ? 'SLIDE' : 'IMAGE') : 'TEXT', name: m ? m.title : u ? urgentName(u) : '', ...sums(r) };
    });
  } else if (by === 'why') {
    const urgent = urgentRows(db);
    const camps = new Map(db.prepare('SELECT id, name FROM ms_campaigns').all().map((c) => [Number(c.id), c.name]));
    rows = all('p.campaign_id, p.urgent_id, MAX(p.campaign_name) campaign_name', 'p.campaign_id, p.urgent_id').map((r) => ({
      kind: n(r.urgent_id) ? 'URGENT' : n(r.campaign_id) ? 'CAMPAIGN' : 'USUAL', campaign_id: n(r.campaign_id) || null, urgent_id: n(r.urgent_id) || null,
      name: n(r.urgent_id) ? urgentName(urgent.get(n(r.urgent_id)) || {}) : camps.get(n(r.campaign_id)) || r.campaign_name || '', ...sums(r) }));
  } else if (by === 'screen') {
    const got = new Map(all('p.screen_id', 'p.screen_id').map((r) => [Number(r.screen_id), sums(r)]));
    // a screen that is on and reported nothing is listed too: that is what the log is read for
    rows = db.prepare('SELECT s.id, s.slot, s.name, s.active, s.branch_id, b.branch_name FROM ms_screens s JOIN branches b ON b.id=s.branch_id ORDER BY b.branch_name, s.slot').all()
      .filter((s) => got.has(Number(s.id)) || (s.active && (!f.branch || s.branch_id === f.branch)))
      .map((s) => ({ screen_id: s.id, branch_name: s.branch_name, slot: s.slot, name: s.name, ...(got.get(Number(s.id)) || sums({})) }));
  } else {
    rows = all('p.day', 'p.day').map((r) => ({ day: r.day, ...sums(r) })).sort((a, b) => (a.day < b.day ? 1 : -1));
  }
  if (by === 'file' || by === 'why') rows.sort((a, b) => b.seconds - a.seconds || b.plays - a.plays || a.name.localeCompare(b.name));
  return { from: f.from, to: f.to, by, total, rows, keep_days: KEEP_DAYS };
}

/** Every line behind the report, for the Excel file: a day, a screen, a file, and why it played. */
function detail(db, user, query = {}, { nowMs = Date.now() } = {}) {
  MS.must(user);
  const f = filterOf(db, query, nowMs);
  const keys = 'p.day, p.screen_id, p.playlist_id, p.media_id, p.campaign_id, p.urgent_id';
  const got = db.prepare(`SELECT ${keys}, MAX(p.campaign_name) campaign_name, SUM(p.plays) plays, SUM(p.seconds) seconds, MIN(p.first_at) first_at, MAX(p.last_at) last_at
    ${f.sql} GROUP BY ${keys} LIMIT ${MAX_DETAIL + 1}`).all(...f.args);
  if (got.length > MAX_DETAIL) throw bad('This is too much for one file. Choose fewer days or one branch.');
  const named = (sql) => new Map(db.prepare(sql).all().map((x) => [Number(x.id), x]));
  const screens = named('SELECT s.id, s.slot, s.name, b.branch_name FROM ms_screens s JOIN branches b ON b.id=s.branch_id');
  const files = named('SELECT id, title FROM ms_media'), lists = named('SELECT id, name FROM ms_playlists'), camps = named('SELECT id, name FROM ms_campaigns'), urgent = urgentRows(db);
  const rows = got.map((r) => {
    const s = screens.get(n(r.screen_id)), u = urgent.get(n(r.urgent_id));
    return { day: r.day, branch_name: s.branch_name, slot: s.slot, screen_name: s.name || '', file: files.get(n(r.media_id))?.title || '', playlist: lists.get(n(r.playlist_id))?.name || '',
      campaign: camps.get(n(r.campaign_id))?.name || r.campaign_name || '', urgent: u ? urgentName(u) : '', plays: n(r.plays), seconds: n(r.seconds), first_at: r.first_at, last_at: r.last_at };
  }).sort((x, y) => (x.day !== y.day ? (x.day < y.day ? -1 : 1) : x.branch_name.localeCompare(y.branch_name) || x.slot - y.slot || y.seconds - x.seconds));
  return { from: f.from, to: f.to, rows };
}

/** Deletes the lines that are older than the log is kept. Run by the hourly job. */
function prune(db, { nowMs = Date.now() } = {}) {
  return db.prepare('DELETE FROM ms_plays WHERE day < ?').run(addDays(MS.riyadhNow(nowMs).day, -KEEP_DAYS)).changes;
}

module.exports = { record, fromBrowser, report, detail, prune, KEEP_DAYS, MAX_ROWS, MAX_RANGE, MAX_DETAIL };
