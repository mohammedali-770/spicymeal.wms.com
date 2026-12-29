'use strict';
// Notifications: the bell in the app, and — for people who switched it on themselves — a copy on
// WhatsApp. Every user only ever sees their own. A notification never carries pay or staff data:
// it is made from what people typed in a message, a request or a calendar entry.
const S = require('./services');
const { AppError, bad, now } = S;

const KINDS = ['MESSAGE', 'REQUEST', 'CALENDAR', 'DIGEST'];
const KIND_OF = { MESSAGE: 'MESSAGE', REQUEST: 'REQUEST', REQUEST_DONE: 'REQUEST', REQUEST_UPDATE: 'REQUEST', REQUEST_DUE: 'REQUEST', SIGN: 'REQUEST', EVENT_INVITE: 'CALENDAR', EVENT_CHANGED: 'CALENDAR', EVENT_REMINDER: 'CALENDAR', DIGEST: 'DIGEST', PAYMENT: 'REQUEST' };
const clip = (s, n) => { const t = String(s ?? '').replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n - 1) + '…' : t; };

// Riyadh is UTC+3 all year. Local time as "YYYY-MM-DDTHH:MM".
const riyadh = (d = new Date()) => new Date(d.getTime() + 3 * 3600e3).toISOString().slice(0, 16);

// ───────────────────────── phone and WhatsApp choice (each person sets their own) ─────────────────────────
function normPhone(v) {
  const raw = String(v ?? '').trim();
  if (!raw) return null;
  if (!/^[+0-9 ()\-]{6,24}$/.test(raw)) throw bad('Phone number: digits only, for example 05XXXXXXXX or +9665XXXXXXXX');
  let d = raw.replace(/[^0-9]/g, '');
  if (raw.startsWith('+')) { /* already international */ } else if (d.startsWith('00')) d = d.slice(2);
  else if (/^05\d{8}$/.test(d)) d = '966' + d.slice(1);
  else if (/^5\d{8}$/.test(d)) d = '966' + d;
  if (!/^[1-9]\d{7,14}$/.test(d)) throw bad('Phone number: digits only, for example 05XXXXXXXX or +9665XXXXXXXX');
  return d;
}
function contactOf(db, userId) {
  const r = db.prepare('SELECT * FROM user_contact WHERE user_id=?').get(userId);
  let kinds = KINDS;
  try { if (r && r.wa_kinds) kinds = JSON.parse(r.wa_kinds).filter((k) => KINDS.includes(k)); } catch { /* keep all */ }
  return { phone: r?.phone ?? null, wa_on: !!r?.wa_on, kinds, email: r?.email ?? null, updated_at: r?.updated_at ?? null };
}
function getMyContact(db, user) {
  const WA = require('./whatsapp');
  return { ...contactOf(db, user.id), kinds_all: KINDS, whatsapp_ready: WA.ready(db) };
}
function saveMyContact(db, user, b) {
  const phone = normPhone(b.phone);
  const on = b.wa_on === true || b.wa_on === 1 || b.wa_on === '1';
  if (on && !phone) throw bad('Add your phone number to get WhatsApp messages');
  if (b.kinds != null && !Array.isArray(b.kinds)) throw bad('Invalid choice');
  const kinds = b.kinds == null ? KINDS : KINDS.filter((k) => b.kinds.includes(k));
  // the e-mail address for payment reminders (src/payremind.js); left as it was when the screen does not send one
  let email = b.email === undefined ? (db.prepare('SELECT email FROM user_contact WHERE user_id=?').get(user.id)?.email ?? null) : String(b.email || '').trim().toLowerCase() || null;
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw bad('The e-mail address does not look right');
  if (email && email.length > 200) throw bad('The e-mail address is too long');
  const t = now();
  db.prepare(`INSERT INTO user_contact (user_id, phone, wa_on, wa_kinds, email, updated_at) VALUES (?,?,?,?,?,?)
    ON CONFLICT(user_id) DO UPDATE SET phone=excluded.phone, wa_on=excluded.wa_on, wa_kinds=excluded.wa_kinds, email=excluded.email, updated_at=excluded.updated_at`).run(user.id, phone, on ? 1 : 0, JSON.stringify(kinds), email, t);
  return contactOf(db, user.id);
}

// ───────────────────────── creating notifications ─────────────────────────
// to: user ids. The author is never notified about their own action.
function notify(db, to, n, author) {
  const ids = [...new Set((to || []).map(Number))].filter((x) => Number.isInteger(x) && x > 0 && x !== (author?.id ?? author));
  if (!ids.length) return [];
  const t = now(), out = [];
  const ins = db.prepare('INSERT INTO notifications (user_id, kind, title, body, link, thread_id, event_id, created_at) VALUES (?,?,?,?,?,?,?,?)');
  // what a demo login does (a leave request, a clock-in) never disturbs the real staff
  const by = author?.id ?? author, demo = by != null && !!db.prepare('SELECT 1 FROM users WHERE id=? AND demo=1').get(by);
  const active = db.prepare(`SELECT 1 FROM users WHERE id=? AND active=1${demo ? ' AND demo=1' : ''}`);
  for (const uid of ids) {
    if (!active.get(uid)) continue;
    const nid = Number(ins.run(uid, n.kind, clip(n.title, 200), clip(n.body, 600) || null, n.link || null, n.thread_id ?? null, n.event_id ?? null, t).lastInsertRowid);
    out.push(nid);
    queueWhatsApp(db, uid, nid, n);
  }
  return out;
}
// The active people in a role — for "waiting for your approval" notifications. A branch or warehouse narrows it down.
function roleUsers(db, role, { branch_id = null, warehouse_id = null } = {}) {
  return db.prepare(`SELECT id FROM users WHERE role=? AND active=1${branch_id != null ? ' AND branch_id=?' : ''}${warehouse_id != null ? ' AND warehouse_id=?' : ''}`)
    .all(role, ...(branch_id != null ? [branch_id] : []), ...(warehouse_id != null ? [warehouse_id] : [])).map((u) => u.id);
}
// A copy on WhatsApp — only for people who switched it on for this kind of notification.
function queueWhatsApp(db, uid, nid, n) {
  if (!require('./whatsapp').ready(db)) return;
  const c = contactOf(db, uid);
  if (!c.wa_on || !c.phone || !c.kinds.includes(KIND_OF[n.kind] || n.kind)) return;
  const text = clip(`${n.title}${n.body ? ' — ' + n.body : ''}`, 900);
  // several messages in the same conversation while one is still waiting to go out become one
  const waiting = n.thread_id ? db.prepare("SELECT id, text FROM wa_outbox WHERE user_id=? AND thread_id=? AND status='QUEUED' ORDER BY id DESC LIMIT 1").get(uid, n.thread_id) : null;
  if (waiting) { db.prepare('UPDATE wa_outbox SET text=?, notification_id=? WHERE id=?').run(clip(`${waiting.text} | ${text}`, 900), nid, waiting.id); return; }
  db.prepare("INSERT INTO wa_outbox (user_id, notification_id, thread_id, event_id, phone, text, status, tries, created_at) VALUES (?,?,?,?,?,?,'QUEUED',0,?)")
    .run(uid, nid, n.thread_id ?? null, n.event_id ?? null, c.phone, text, now());
}

// ───────────────────────── the bell ─────────────────────────
function listNotifications(db, user, q = {}) {
  const unread = q.unread === '1';
  const rows = db.prepare(`SELECT id, kind, title, body, link, thread_id, event_id, created_at, read_at FROM notifications WHERE user_id=? ${unread ? 'AND read_at IS NULL' : ''} ORDER BY id DESC LIMIT 100`).all(user.id);
  return { notifications: rows, ...counts(db, user) };
}
function counts(db, user) {
  const n = db.prepare('SELECT COUNT(*) n FROM notifications WHERE user_id=? AND read_at IS NULL').get(user.id).n;
  const threads = db.prepare(`SELECT COUNT(*) n FROM msg_members m WHERE m.user_id=? AND m.archived=0
    AND EXISTS (SELECT 1 FROM msg_posts p WHERE p.thread_id=m.thread_id AND p.id>m.last_read AND (p.user_id IS NULL OR p.user_id<>?))`).get(user.id, user.id).n;
  const mine = db.prepare(`SELECT COUNT(*) n FROM msg_threads t JOIN msg_members m ON m.thread_id=t.id AND m.user_id=?
    WHERE t.kind='REQUEST' AND t.status='OPEN' AND (t.assignee_id=? OR (t.assignee_id IS NULL AND t.created_by<>?))`).get(user.id, user.id, user.id).n;
  return { unread_notifications: n, unread_threads: threads, open_requests_for_me: mine };
}
function markRead(db, user, b) {
  const t = now();
  if (b.all === true) db.prepare('UPDATE notifications SET read_at=? WHERE user_id=? AND read_at IS NULL').run(t, user.id);
  else if (b.thread_id != null) db.prepare('UPDATE notifications SET read_at=? WHERE user_id=? AND thread_id=? AND read_at IS NULL').run(t, user.id, Number(b.thread_id));
  else if (b.event_id != null) db.prepare('UPDATE notifications SET read_at=? WHERE user_id=? AND event_id=? AND read_at IS NULL').run(t, user.id, Number(b.event_id));
  else if (b.id != null) db.prepare('UPDATE notifications SET read_at=? WHERE user_id=? AND id=?').run(t, user.id, Number(b.id));
  else throw bad('Nothing to mark');
  return counts(db, user);
}

// ───────────────────────── reminders (run every minute by the server) ─────────────────────────
// Each reminder goes out once: the day or minute it was sent is remembered.
function runReminders(db, at = new Date()) {
  const local = riyadh(at), day = local.slice(0, 10), hm = local.slice(11, 16);
  const out = { requests: 0, events: 0, digests: 0 };
  // requests due today or late: once a day, from 08:00
  if (hm >= '08:00') {
    const due = db.prepare("SELECT * FROM msg_threads WHERE kind='REQUEST' AND status='OPEN' AND due_date IS NOT NULL AND due_date<=? AND (reminded_on IS NULL OR reminded_on<?)").all(day, day);
    for (const t of due) {
      const to = t.assignee_id ? [t.assignee_id] : db.prepare('SELECT user_id FROM msg_members WHERE thread_id=? AND user_id<>?').all(t.id, t.created_by).map((r) => r.user_id);
      notify(db, to, { kind: 'REQUEST_DUE', title: t.due_date < day ? `Late request: ${t.subject}` : `Request due today: ${t.subject}`, body: `Due ${t.due_date}`, link: `#/inbox/${t.id}`, thread_id: t.id });
      db.prepare('UPDATE msg_threads SET reminded_on=? WHERE id=?').run(day, t.id);
      out.requests++;
    }
  }
  out.events = require('./calendar').sendReminders(db, local);
  // the morning summary, at the hour set by the administrator (07:00 if not set), for people who asked for it
  const hour = require('./whatsapp').settings(db).digest_hour;
  if (hm >= hour) {
    const people = db.prepare(`SELECT u.id FROM users u JOIN user_contact c ON c.user_id=u.id WHERE u.active=1 AND c.wa_on=1
      AND NOT EXISTS (SELECT 1 FROM digest_sent d WHERE d.user_id=u.id AND d.day=?)`).all(day);
    for (const p of people) {
      const c = contactOf(db, p.id);
      db.prepare('INSERT OR IGNORE INTO digest_sent (user_id, day, sent_at) VALUES (?,?,?)').run(p.id, day, now());
      if (!c.kinds.includes('DIGEST')) continue;
      const line = digestLine(db, p.id, day);
      if (line) { notify(db, [p.id], { kind: 'DIGEST', title: 'Good morning from SpicyMeal', body: line, link: '#/home' }); out.digests++; }
    }
  }
  return out;
}
function digestLine(db, uid, day) {
  const u = { id: uid }, c = counts(db, u), parts = [];
  const late = db.prepare(`SELECT COUNT(*) n FROM msg_threads t JOIN msg_members m ON m.thread_id=t.id AND m.user_id=? WHERE t.kind='REQUEST' AND t.status='OPEN' AND t.due_date<? AND (t.assignee_id=? OR (t.assignee_id IS NULL AND t.created_by<>?))`).get(uid, day, uid, uid).n;
  if (c.open_requests_for_me) parts.push(`${c.open_requests_for_me} request(s) waiting for you${late ? ` (${late} late)` : ''}`);
  if (c.unread_threads) parts.push(`${c.unread_threads} unread conversation(s)`);
  const ev = require('./calendar').todayFor(db, uid, day);
  if (ev.length) parts.push(`${ev.length} calendar item(s) today: ${ev.slice(0, 3).map((e) => `${e.all_day ? '' : e.starts_at.slice(11, 16) + ' '}${e.title}`).join(', ')}${ev.length > 3 ? '…' : ''}`);
  return parts.join(' · ');
}

module.exports = { notify, roleUsers, listNotifications, counts, markRead, getMyContact, saveMyContact, runReminders, internal: { normPhone, contactOf, riyadh, clip, KINDS } };
