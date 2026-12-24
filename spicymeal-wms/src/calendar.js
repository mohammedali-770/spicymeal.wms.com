'use strict';
// The shared calendar. Everyone has one. An entry is private (only its owner sees it), shared with
// chosen people, teams or roles (they are invited and can answer yes / no / maybe), or for everyone
// in the company. Times are Riyadh time, kept as "YYYY-MM-DDTHH:MM". An entry can repeat every day,
// week or month, and can remind people before it starts (in the app, and on WhatsApp for those who
// switched it on). Requests with a due date show on the calendar of the people they concern.
const S = require('./services');
const { AppError, id, bad, notFound, now } = S;
const N = require('./notify');
const { clip, riyadh } = N.internal;
const IB = require('./inbox');
const DT = require('./daytags');

const DT_RE = /^\d{4}-\d{2}-\d{2}T([01]\d|2[0-3]):[0-5]\d$/;
const VIS = ['PRIVATE', 'PEOPLE', 'EVERYONE'], REPEAT = ['NONE', 'DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY'], RESP = ['YES', 'NO', 'MAYBE'];
const COLORS = ['red', 'gold', 'green', 'blue', 'purple', 'teal', 'gray'];
const REMIND = [0, 5, 10, 15, 30, 60, 120, 1440];
const ms = (s) => Date.parse(s + ':00Z');
const fromMs = (n) => new Date(n).toISOString().slice(0, 16);
const isDate = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s + 'T00:00:00Z')) && new Date(s + 'T00:00:00Z').toISOString().slice(0, 10) === s;
const isDT = (s) => typeof s === 'string' && DT_RE.test(s) && isDate(s.slice(0, 10));
const text = (v, field, max, required = false) => {
  if (v != null && typeof v !== 'string' && typeof v !== 'number') throw bad(`Invalid ${field}`);
  const s = String(v ?? '').replace(/\r\n?/g, '\n').trim();
  if (!s) { if (required) throw bad(`${field} is required`); return null; }
  if (s.length > max) throw bad(`${field} is too long (at most ${max} characters)`);
  return s;
};

// ───────────────────────── who sees what ─────────────────────────
function canSee(db, user, e) {
  if (e.owner_id === user.id) return true;
  // "everyone" is everyone on the same side: a demo login and the real staff never see each other's entries (src/inbox.js)
  if (e.visibility === 'EVERYONE') return db.prepare('SELECT demo FROM users WHERE id=?').get(e.owner_id).demo === (user.demo ? 1 : 0);
  return e.visibility === 'PEOPLE' && !!db.prepare('SELECT 1 FROM cal_invites WHERE event_id=? AND user_id=?').get(e.id, user.id);
}
function loadEvent(db, user, eid) {
  const e = db.prepare('SELECT * FROM cal_events WHERE id=?').get(id(eid, 'calendar entry'));
  if (!e || !canSee(db, user, e)) throw notFound('Calendar entry not found');
  return e;
}
const canEdit = (user, e) => e.owner_id === user.id || (user.role === 'ADMIN' && e.visibility === 'EVERYONE');

// the times an entry happens between two moments (local, inclusive of anything overlapping)
function occurrences(e, fromS, toS) {
  const dur = ms(e.ends_at) - ms(e.starts_at), out = [], lo = ms(fromS), hi = ms(toS);
  const until = e.repeat_until ? ms(e.repeat_until + 'T23:59') : Infinity;
  if (e.repeat === 'NONE') { if (ms(e.starts_at) <= hi && ms(e.ends_at) >= lo) out.push(e.starts_at); return out; }
  const base = new Date(ms(e.starts_at));
  for (let i = 0; i < 800; i++) {
    let d;
    if (e.repeat === 'DAILY') d = new Date(base.getTime() + i * 864e5);
    else if (e.repeat === 'WEEKLY') d = new Date(base.getTime() + i * 7 * 864e5);
    else if (e.repeat === 'YEARLY') { // 29 February → only in leap years
      d = new Date(base); d.setUTCFullYear(base.getUTCFullYear() + i);
      if (d.getUTCDate() !== base.getUTCDate()) continue;
    } else { // monthly on the same day; a month without that day is skipped (31st → only months with 31 days)
      d = new Date(base); d.setUTCMonth(base.getUTCMonth() + i);
      if (d.getUTCDate() !== base.getUTCDate()) continue;
    }
    const s = d.getTime();
    if (s > hi || s > until) break;
    if (s + dur >= lo) out.push(fromMs(s));
  }
  return out;
}

function view(db, user, e, start, invites) {
  const dur = ms(e.ends_at) - ms(e.starts_at), mine = e.owner_id === user.id;
  const me = invites.find((x) => x.user_id === user.id);
  return { id: e.id, title: e.title, start, end: fromMs(ms(start) + dur), all_day: !!e.all_day, location: e.location, color: e.color, visibility: e.visibility, repeat: e.repeat,
    owner_id: e.owner_id, owner_name: e.owner_name, mine, can_edit: canEdit(user, e), my_response: me ? me.response : null, invited: invites.length, day_tag: e.day_tag || null };
}

function listRange(db, user, q = {}) {
  const from = isDate(q.from) ? q.from : S.today(), to = isDate(q.to) ? q.to : from;
  if (to < from) throw bad('The end is before the start');
  if ((Date.parse(to) - Date.parse(from)) / 864e5 > 124) throw bad('Choose at most four months at a time');
  const fromS = from + 'T00:00', toS = to + 'T23:59';
  const who = q.who === 'mine' ? 'mine' : /^\d{1,9}$/.test(q.who || '') ? Number(q.who) : 'all';
  const rows = db.prepare(`SELECT e.*, u.name AS owner_name FROM cal_events e JOIN users u ON u.id=e.owner_id
    WHERE e.starts_at<=? AND (e.repeat<>'NONE' OR e.ends_at>=?) AND (e.repeat='NONE' OR e.repeat_until IS NULL OR e.repeat_until>=?)
      AND (e.owner_id=? OR (e.visibility='EVERYONE' AND u.demo=?) OR (e.visibility='PEOPLE' AND EXISTS (SELECT 1 FROM cal_invites i WHERE i.event_id=e.id AND i.user_id=?)))
    ORDER BY e.starts_at LIMIT 3000`).all(toS, fromS, from, user.id, user.demo ? 1 : 0, user.id);
  const inv = db.prepare('SELECT user_id, response FROM cal_invites WHERE event_id=?');
  const items = [];
  for (const e of rows) {
    if (who === 'mine' && e.owner_id !== user.id && !db.prepare("SELECT 1 FROM cal_invites WHERE event_id=? AND user_id=? AND response<>'NO'").get(e.id, user.id)) continue;
    if (typeof who === 'number' && e.owner_id !== who && !db.prepare("SELECT 1 FROM cal_invites WHERE event_id=? AND user_id=? AND response<>'NO'").get(e.id, who)) continue;
    const invites = inv.all(e.id);
    for (const s of occurrences(e, fromS, toS)) items.push(view(db, user, e, s, invites));
  }
  // requests with a due date, for the people they concern (read only; open the request to change it)
  if (q.requests !== '0' && (who === 'all' || who === 'mine' || who === user.id)) {
    const reqs = db.prepare(`SELECT t.id, t.subject, t.due_date, t.status, t.assignee_id, t.created_by FROM msg_threads t JOIN msg_members m ON m.thread_id=t.id AND m.user_id=?
      WHERE t.kind='REQUEST' AND t.due_date BETWEEN ? AND ? AND t.status<>'CANCELLED' AND (t.assignee_id=? OR t.created_by=? OR t.assignee_id IS NULL)`).all(user.id, from, to, user.id, user.id);
    for (const r of reqs) items.push({ request_id: r.id, title: r.subject, start: r.due_date + 'T00:00', end: r.due_date + 'T23:59', all_day: true, color: 'request', done: r.status !== 'OPEN', mine: r.created_by === user.id, late: r.status === 'OPEN' && r.due_date < S.today() });
  }
  items.sort((a, b) => (a.start < b.start ? -1 : a.start > b.start ? 1 : (b.all_day ? 1 : 0) - (a.all_day ? 1 : 0)));
  return { from, to, who, items, today: riyadh().slice(0, 10), now: riyadh(), people: IB.people(db, user).people.map((p) => ({ id: p.id, name: p.name, job: p.job })), tagging: tagging(db, user) };
}

// who may tag a day for sales, and the branches a tag can be for
const tagging = (db, user) => (DT.maySet(user) ? { can: true, kinds: DT.KINDS, branches: DT.branches(db) } : { can: false });

function getEvent(db, user, eid) {
  const e = loadEvent(db, user, eid);
  const invites = db.prepare('SELECT i.user_id, i.response, i.responded_at, u.name FROM cal_invites i JOIN users u ON u.id=i.user_id WHERE i.event_id=? ORDER BY u.name COLLATE NOCASE').all(e.id);
  const mine = invites.find((x) => x.user_id === user.id);
  const tb = e.day_tag && e.tag_branch ? db.prepare('SELECT name_en, name_ar FROM lw_branches WHERE lw_id=?').get(e.tag_branch) : null;
  return { event: { ...e, all_day: !!e.all_day, owner_name: db.prepare('SELECT name FROM users WHERE id=?').get(e.owner_id)?.name, can_edit: canEdit(user, e), my_response: mine ? mine.response : null,
    tag_branch_en: tb ? tb.name_en : null, tag_branch_ar: tb ? tb.name_ar : null }, tagging: tagging(db, user),
    invites: e.owner_id === user.id || e.visibility !== 'EVERYONE' || invites.length <= 200 ? invites : [], colors: COLORS, remind: REMIND };
}

// A sales day tag (src/daytags.js): only the administrator and marketing set or change one; anyone else's edit keeps what is there.
function cleanTag(db, user, b, old) {
  if (b.day_tag === undefined && old) return { day_tag: old.day_tag || null, tag_branch: old.day_tag ? old.tag_branch || null : null };
  if (b.day_tag == null || b.day_tag === '') {
    if (old && old.day_tag && !DT.maySet(user)) throw new AppError(403, 'Only the administrator or marketing can change a sales day tag');
    return { day_tag: null, tag_branch: null };
  }
  if (!DT.maySet(user)) throw new AppError(403, 'Only the administrator or marketing can tag a day for sales');
  if (!DT.KINDS.includes(b.day_tag)) throw bad('Choose the kind of day');
  const br = b.tag_branch == null || b.tag_branch === '' ? null : String(b.tag_branch);
  // a branch that has since left the list stays on a tag that already names it
  if (br && !(old && String(old.tag_branch || '') === br) && !DT.branches(db).some((x) => String(x.lw_id) === br)) throw bad('Choose a branch from the list');
  return { day_tag: b.day_tag, tag_branch: br };
}

function clean(db, user, b, old = null) {
  const title = text(b.title, 'Title', 150, true).replace(/\s+/g, ' ');
  const tag = cleanTag(db, user, b, old);
  const allDay = !!tag.day_tag || b.all_day === true || b.all_day === 1 || b.all_day === '1';   // a tagged day is a whole day
  let starts = String(b.starts_at ?? ''), ends = String(b.ends_at ?? '');
  if (allDay) {
    const d1 = starts.slice(0, 10), d2 = (ends || starts).slice(0, 10);
    if (!isDate(d1) || !isDate(d2)) throw bad('Choose the day');
    starts = d1 + 'T00:00'; ends = d2 + 'T23:59';
  } else {
    if (!isDT(starts)) throw bad('Choose when it starts');
    if (!ends) ends = fromMs(ms(starts) + 3600e3);
    if (!isDT(ends)) throw bad('Choose when it ends');
  }
  if (ends < starts) throw bad('The end is before the start');
  if (tag.day_tag ? ms(ends) - ms(starts) > DT.MAX_DAYS * 864e5 : ms(ends) - ms(starts) > 31 * 864e5) throw bad(tag.day_tag ? `A tagged entry can last at most ${DT.MAX_DAYS} days` : 'An entry can last at most 31 days');
  const visibility = tag.day_tag ? 'EVERYONE' : VIS.includes(b.visibility) ? b.visibility : 'PRIVATE';   // a tagged day is for everyone
  const repeat = REPEAT.includes(b.repeat) ? b.repeat : 'NONE';
  const until = repeat === 'NONE' || !b.repeat_until ? null : String(b.repeat_until);
  if (until && (!isDate(until) || until < starts.slice(0, 10))) throw bad('Repeat until: choose a day after the start');
  if (until && repeat !== 'YEARLY' && Date.parse(until) - Date.parse(starts.slice(0, 10)) > 2 * 366 * 864e5) throw bad('Repeat until: at most two years ahead');
  const remind = b.remind_minutes === '' || b.remind_minutes == null ? null : Number(b.remind_minutes);
  if (remind != null && !REMIND.includes(remind)) throw bad('Invalid reminder');
  const color = COLORS.includes(b.color) ? b.color : null;
  let invite = { ids: [], label: null };
  if (visibility === 'PEOPLE') { invite = IB.internal.resolve(db, b.share || [], user); invite.ids = invite.ids.filter((x) => x !== user.id); if (!invite.ids.length) throw bad('Choose who to share it with'); }
  return { title, all_day: allDay ? 1 : 0, starts_at: starts, ends_at: ends, location: text(b.location, 'Place', 150), notes: text(b.notes, 'Notes', 2000), visibility, repeat, repeat_until: until, remind_minutes: remind, color, invite, ...tag };
}
const when = (e) => (e.all_day ? (e.starts_at.slice(0, 10) === e.ends_at.slice(0, 10) ? e.starts_at.slice(0, 10) : `${e.starts_at.slice(0, 10)} – ${e.ends_at.slice(0, 10)}`) : `${e.starts_at.slice(0, 10)} ${e.starts_at.slice(11)}`);

function createEvent(db, user, b) {
  return db.tx(() => {
    const c = clean(db, user, b), t = now();
    const eid = Number(db.prepare(`INSERT INTO cal_events (title, all_day, starts_at, ends_at, location, notes, visibility, share_label, repeat, repeat_until, remind_minutes, color, owner_id, created_at, updated_at, day_tag, tag_branch)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(c.title, c.all_day, c.starts_at, c.ends_at, c.location, c.notes, c.visibility, c.invite.label ? clip(c.invite.label, 300) : null, c.repeat, c.repeat_until, c.remind_minutes, c.color, user.id, t, t, c.day_tag, c.tag_branch).lastInsertRowid);
    const ins = db.prepare("INSERT INTO cal_invites (event_id, user_id, response) VALUES (?,?,'INVITED')");
    for (const u of c.invite.ids) ins.run(eid, u);
    N.notify(db, c.invite.ids, { kind: 'EVENT_INVITE', title: `${user.name} invited you: ${c.title}`, body: `${when(c)}${c.location ? ' · ' + c.location : ''}`, link: `#/calendar?day=${c.starts_at.slice(0, 10)}&open=${eid}`, event_id: eid }, user);
    return { id: eid };
  });
}

function updateEvent(db, user, eid, b) {
  return db.tx(() => {
    const e = loadEvent(db, user, eid);
    if (!canEdit(user, e)) throw new AppError(403, 'Only the person who made it can change it');
    const c = clean(db, { ...user, id: e.owner_id }, b, e);
    const moved = c.starts_at !== e.starts_at || c.ends_at !== e.ends_at || c.repeat !== e.repeat || (c.location || null) !== (e.location || null);
    db.prepare(`UPDATE cal_events SET title=?, all_day=?, starts_at=?, ends_at=?, location=?, notes=?, visibility=?, share_label=?, repeat=?, repeat_until=?, remind_minutes=?, color=?, day_tag=?, tag_branch=?, updated_at=? WHERE id=?`)
      .run(c.title, c.all_day, c.starts_at, c.ends_at, c.location, c.notes, c.visibility, c.invite.label ? clip(c.invite.label, 300) : null, c.repeat, c.repeat_until, c.remind_minutes, c.color, c.day_tag, c.tag_branch, now(), e.id);
    const before = db.prepare('SELECT user_id FROM cal_invites WHERE event_id=?').all(e.id).map((r) => r.user_id);
    const keep = new Set(c.invite.ids);
    for (const u of before) if (!keep.has(u)) db.prepare('DELETE FROM cal_invites WHERE event_id=? AND user_id=?').run(e.id, u);
    const fresh = c.invite.ids.filter((u) => !before.includes(u));
    for (const u of fresh) db.prepare("INSERT INTO cal_invites (event_id, user_id, response) VALUES (?,?,'INVITED')").run(e.id, u);
    if (moved) { db.prepare("UPDATE cal_invites SET response='INVITED', responded_at=NULL WHERE event_id=? AND response='NO'").run(e.id); db.prepare('DELETE FROM cal_reminders_sent WHERE event_id=?').run(e.id); }
    const link = `#/calendar?day=${c.starts_at.slice(0, 10)}&open=${e.id}`;
    N.notify(db, fresh, { kind: 'EVENT_INVITE', title: `${user.name} invited you: ${c.title}`, body: `${when(c)}${c.location ? ' · ' + c.location : ''}`, link, event_id: e.id }, user);
    if (moved) N.notify(db, before.filter((u) => keep.has(u)), { kind: 'EVENT_CHANGED', title: `Changed: ${c.title}`, body: `Now ${when(c)}${c.location ? ' · ' + c.location : ''}`, link, event_id: e.id }, user);
    return { id: e.id };
  });
}

function removeEvent(db, user, eid) {
  return db.tx(() => {
    const e = loadEvent(db, user, eid);
    if (!canEdit(user, e)) throw new AppError(403, 'Only the person who made it can remove it');
    const inv = db.prepare("SELECT user_id FROM cal_invites WHERE event_id=? AND response<>'NO'").all(e.id).map((r) => r.user_id);
    N.notify(db, inv, { kind: 'EVENT_CHANGED', title: `Cancelled: ${e.title}`, body: when(e), link: `#/calendar?day=${e.starts_at.slice(0, 10)}` }, user);
    db.prepare('UPDATE notifications SET event_id=NULL WHERE event_id=?').run(e.id);
    db.prepare('UPDATE wa_outbox SET event_id=NULL WHERE event_id=?').run(e.id);
    db.prepare('DELETE FROM cal_reminders_sent WHERE event_id=?').run(e.id);
    db.prepare('DELETE FROM cal_invites WHERE event_id=?').run(e.id);
    db.prepare('DELETE FROM cal_events WHERE id=?').run(e.id);
    return { ok: true };
  });
}

function respond(db, user, eid, b) {
  const e = loadEvent(db, user, eid);
  if (!RESP.includes(b.response)) throw bad('Choose yes, no or maybe');
  const r = db.prepare('UPDATE cal_invites SET response=?, responded_at=? WHERE event_id=? AND user_id=?').run(b.response, now(), e.id, user.id);
  if (!r.changes) throw bad('You were not invited to this');
  const say = { YES: 'is coming', NO: 'is not coming', MAYBE: 'might come' }[b.response];
  N.notify(db, [e.owner_id], { kind: 'EVENT_CHANGED', title: `${user.name} ${say}: ${e.title}`, body: when(e), link: `#/calendar?day=${e.starts_at.slice(0, 10)}&open=${e.id}`, event_id: e.id }, user);
  return { ok: true };
}

// ───────────────────────── reminders and the morning summary ─────────────────────────
function sendReminders(db, local) {
  const horizon = fromMs(ms(local) + 1440 * 60e3 + 60e3);
  const rows = db.prepare(`SELECT * FROM cal_events WHERE remind_minutes IS NOT NULL AND starts_at<=? AND (repeat<>'NONE' OR starts_at>=?) AND (repeat='NONE' OR repeat_until IS NULL OR repeat_until>=?)`).all(horizon, fromMs(ms(local) - 60e3), local.slice(0, 10));
  let sent = 0;
  for (const e of rows) for (const s of occurrences({ ...e, ends_at: e.starts_at }, local, horizon)) {
    const at = fromMs(ms(s) - e.remind_minutes * 60e3);
    if (at > local || s < local) continue;
    if (!db.prepare('INSERT OR IGNORE INTO cal_reminders_sent (event_id, occ_start, sent_at) VALUES (?,?,?)').run(e.id, s, now()).changes) continue;
    const to = [e.owner_id, ...db.prepare("SELECT user_id FROM cal_invites WHERE event_id=? AND response<>'NO'").all(e.id).map((r) => r.user_id)];
    const startsIn = e.remind_minutes === 0 ? 'now' : e.remind_minutes >= 1440 ? 'tomorrow' : `at ${s.slice(11)}`;
    N.notify(db, to, { kind: 'EVENT_REMINDER', title: `Reminder: ${e.title} ${e.all_day ? (e.remind_minutes >= 1440 ? 'tomorrow' : 'today') : startsIn}`, body: `${s.slice(0, 10)}${e.all_day ? '' : ' ' + s.slice(11)}${e.location ? ' · ' + e.location : ''}`, link: `#/calendar?day=${s.slice(0, 10)}&open=${e.id}`, event_id: e.id });
    sent++;
  }
  return sent;
}
function todayFor(db, uid, day) {
  const u = db.prepare('SELECT * FROM users WHERE id=?').get(uid);
  return listRange(db, u, { from: day, to: day, who: 'mine', requests: '0' }).items;
}

module.exports = { listRange, getEvent, createEvent, updateEvent, removeEvent, respond, sendReminders, todayFor, internal: { occurrences } };
