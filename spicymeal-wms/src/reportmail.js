'use strict';
// Scheduled Reports: a report the ERP emails by itself, as an Excel file, every day, week or month to a list of ERP users.
// The administrator and the CFO write the schedules; the administrator chooses the shared mailbox they are sent from and
// the address each person gets them at. Before each email the ERP checks again that the person may still open that report
// on its page; whoever may not is skipped, and the line in the sent list says why.
//
//   tick()  every minute: puts what is due in the queue (one line per person), then sends a few of the waiting lines.
//           A send that fails is tried again twice; a sales report waits for the night's sales, for up to six hours.

const S = require('./services');
const N = require('./notify');
const MAIL = require('./mail');
const RS = require('./reportsheets');
const XLSX = require('../public/xlsx.js');
const { AppError, bad, notFound, now, audit } = S;

const HOUR = 3600e3, MANAGERS = ['ADMIN', 'CFO'];
const TRIES = 3, RETRY_MIN = 15, WAIT_SALES_H = 6, PER_TICK = 6, STUCK_MIN = 10;
const MAX_PEOPLE = 40, MAX_SCHEDULES = 60;
const DAYS_EN = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const riyadhDay = (iso) => new Date(Date.parse(iso) + 3 * HOUR).toISOString().slice(0, 10);

// who may open the page a report comes from: asked of the server's own list of addresses, so there is one rule (server.js)
let gate = () => false;
const setGate = (fn) => { gate = fn; };
const mayOpen = (role, rep) => gate(role, rep.path) && (!rep.roles || rep.roles.includes(role));

function manager(user) { if (!user || !MANAGERS.includes(user.role)) throw new AppError(403, 'Only the administrator and the CFO schedule reports'); }
function adminOnly(user) { if (!user || user.role !== 'ADMIN') throw new AppError(403, 'Only the administrator changes this'); }
const mine = (user) => RS.REPORTS.filter((r) => mayOpen(user.role, r));

// ───────────────────────── people and their addresses ─────────────────────────
const PEOPLE = `SELECT u.id, u.name, u.role, u.active, u.demo, a.email AS set_email,
    (SELECT m.email FROM mail_accounts m WHERE m.kind='PERSONAL' AND m.active=1 AND m.owner_user_id=u.id ORDER BY m.id LIMIT 1) AS own_email
  FROM users u LEFT JOIN report_addresses a ON a.user_id=u.id`;
const person = (db, id) => db.prepare(`${PEOPLE} WHERE u.id=?`).get(id);
const addressOf = (p) => p.set_email || p.own_email || null;
/** Why this person would not get this report now, or null. */
function blocked(p, rep) {
  if (!p || !p.active || p.demo) return 'LEFT';
  if (!mayOpen(p.role, rep)) return 'NOT_ALLOWED';
  if (!addressOf(p)) return 'NO_ADDRESS';
  return null;
}

const mailboxId = (db) => Number(db.prepare("SELECT value FROM app_meta WHERE key='reports.mailbox'").get()?.value) || null;
function mailbox(db) {
  const id = mailboxId(db);
  return (id && db.prepare("SELECT id, label, email FROM mail_accounts WHERE id=? AND kind='SHARED' AND active=1").get(id)) || null;
}
function setMailbox(db, user, body) {
  adminOnly(user);
  const a = db.prepare("SELECT id, label, email FROM mail_accounts WHERE id=? AND kind='SHARED' AND active=1").get(Number(body.account_id) || 0);
  if (!a) throw bad('Choose a shared mailbox');
  db.tx(() => {
    db.prepare("INSERT INTO app_meta (key, value) VALUES ('reports.mailbox', ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").run(String(a.id));
    audit(db, user, 'REPORT_MAILBOX', 'mail_account', a.id, `Scheduled reports are sent from ${a.email}`);
  });
  return { mailbox: a };
}
function setAddress(db, user, userId, body) {
  adminOnly(user);
  const p = person(db, Number(userId) || 0);
  if (!p || !p.active || p.demo) throw notFound('Person not found');
  const email = String(body.email || '').trim().toLowerCase();
  if (email && (email.length > 254 || !MAIL.internal.EMAIL_RE.test(email))) throw bad('Enter a valid email address');
  db.tx(() => {
    if (email) db.prepare(`INSERT INTO report_addresses (user_id, email, set_by, set_at) VALUES (?,?,?,?)
      ON CONFLICT(user_id) DO UPDATE SET email=excluded.email, set_by=excluded.set_by, set_at=excluded.set_at`).run(p.id, email, user.id, now());
    else db.prepare('DELETE FROM report_addresses WHERE user_id=?').run(p.id);
    audit(db, user, 'REPORT_ADDRESS', 'user', p.id, email ? `Address for reports of ${p.name}: ${email}` : `Address for reports of ${p.name} removed`, { before: p.set_email });
  });
  return { ok: true };
}

// ───────────────────────── schedules ─────────────────────────
/** The first time after `afterMs` this schedule is due (Riyadh time, UTC+3 all year). */
function nextAt(s, afterMs) {
  for (let i = 0; i < 64; i++) {
    const day = new Date(afterMs + 3 * HOUR + i * 864e5).toISOString().slice(0, 10), d = new Date(`${day}T00:00:00Z`);
    if (s.every === 'WEEK' && d.getUTCDay() !== s.weekday) continue;
    if (s.every === 'MONTH' && d.getUTCDate() !== s.month_day) continue;
    const at = d.getTime() + (s.hour - 3) * HOUR;
    if (at > afterMs) return new Date(at).toISOString();
  }
  throw bad('Choose when the report is sent');
}
const int = (v, lo, hi, msg) => { const n = v === '' || v == null ? NaN : Number(v); if (!Number.isInteger(n) || n < lo || n > hi) throw bad(msg); return n; };

function clean(db, user, body, old) {
  const rep = mine(user).find((r) => r.id === body.report);
  if (!rep) throw bad('Choose a report');
  if (!rep.periods.includes(body.period)) throw bad('Choose the days the report covers');
  if (!['DAY', 'WEEK', 'MONTH'].includes(body.every)) throw bad('Choose when the report is sent');
  const s = { report: rep.id, period: body.period, lang: body.lang === 'ar' ? 'ar' : 'en', every: body.every, hour: int(body.hour, 0, 23, 'Choose the hour'),
    weekday: body.every === 'WEEK' ? int(body.weekday, 0, 6, 'Choose the day of the week') : null, month_day: body.every === 'MONTH' ? int(body.month_day, 1, 28, 'Choose a day of the month from 1 to 28') : null };
  const ids = [...new Set((Array.isArray(body.people) ? body.people : []).map(Number))];
  if (!ids.length) throw bad('Choose who gets the report');
  if (ids.length > MAX_PEOPLE) throw bad('Too many people for one schedule');
  // whoever is on the schedule already stays until unticked, even with no address right now: the email skips them and says why
  const stay = new Set(old && old.report === rep.id ? db.prepare('SELECT user_id FROM report_people WHERE schedule_id=?').all(old.id).map((x) => x.user_id) : []);
  for (const id of ids) {
    if (stay.has(id)) continue;
    const p = person(db, id), why = blocked(p, rep);
    if (why === 'LEFT') throw bad('Person not found');
    if (why === 'NOT_ALLOWED') throw bad(`${p.name} may not get this report by email`);
    if (why === 'NO_ADDRESS') throw bad(`${p.name} has no email address. The administrator adds it under Email addresses`);
  }
  return { s, ids, rep };
}
const whenText = (s) => (s.every === 'DAY' ? 'every day' : s.every === 'WEEK' ? `every ${DAYS_EN[s.weekday]}` : `on day ${s.month_day} of each month`) + ` at ${String(s.hour).padStart(2, '0')}:00`;
function load(db, user, id) {
  const s = db.prepare('SELECT * FROM report_schedules WHERE id=? AND removed_at IS NULL').get(Number(id) || 0);
  if (!s || !mine(user).some((r) => r.id === s.report)) throw notFound('Scheduled report not found');
  return s;
}

function save(db, user, id, body, nowMs = Date.now()) {
  manager(user);
  const old = id ? load(db, user, id) : null, { s, ids, rep } = clean(db, user, body, old), t = new Date(nowMs).toISOString();
  if (!old && !mailbox(db)) throw bad('The administrator first chooses the mailbox reports are sent from');
  if (!old && db.prepare('SELECT count(*) n FROM report_schedules WHERE removed_at IS NULL').get().n >= MAX_SCHEDULES) throw bad('Too many schedules');
  return db.tx(() => {
    let sid = old?.id;
    const next = old && !old.active ? null : nextAt(s, nowMs);
    if (old) db.prepare('UPDATE report_schedules SET report=?, period=?, lang=?, every=?, weekday=?, month_day=?, hour=?, next_at=?, updated_at=? WHERE id=?')
      .run(s.report, s.period, s.lang, s.every, s.weekday, s.month_day, s.hour, next, t, sid);
    else sid = Number(db.prepare('INSERT INTO report_schedules (report, period, lang, every, weekday, month_day, hour, next_at, created_by, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)')
      .run(s.report, s.period, s.lang, s.every, s.weekday, s.month_day, s.hour, next, user.id, t, t).lastInsertRowid);
    db.prepare('DELETE FROM report_people WHERE schedule_id=?').run(sid);
    const ins = db.prepare('INSERT INTO report_people (schedule_id, user_id) VALUES (?,?)');
    for (const p of ids) ins.run(sid, p);
    audit(db, user, old ? 'REPORT_SCHEDULE_EDIT' : 'REPORT_SCHEDULE_ADD', 'report_schedule', sid, `${rep.name[0]} by email ${whenText(s)} to ${ids.length} ${ids.length === 1 ? 'person' : 'people'}`, { people: ids, period: s.period });
    return { id: sid, next_at: next };
  });
}
function setActive(db, user, id, on, nowMs = Date.now()) {
  manager(user);
  if (typeof on !== 'boolean') throw bad('Choose on or off');
  const s = load(db, user, id), rep = RS.BY_ID.get(s.report);
  if (!!s.active === on) return { id: s.id, active: on };
  return db.tx(() => {
    db.prepare('UPDATE report_schedules SET active=?, next_at=?, updated_at=? WHERE id=?').run(on ? 1 : 0, on ? nextAt(s, nowMs) : null, now(), s.id);
    if (!on) db.prepare("UPDATE report_sends SET status='SKIPPED', reason='PAUSED', done_at=? WHERE schedule_id=? AND status='QUEUED'").run(now(), s.id);
    audit(db, user, on ? 'REPORT_SCHEDULE_ON' : 'REPORT_SCHEDULE_OFF', 'report_schedule', s.id, `${rep.name[0]} by email ${whenText(s)}: ${on ? 'switched on again' : 'paused'}`);
    return { id: s.id, active: on };
  });
}
function remove(db, user, id) {
  manager(user);
  const s = load(db, user, id), rep = RS.BY_ID.get(s.report);
  return db.tx(() => {
    db.prepare('UPDATE report_schedules SET active=0, next_at=NULL, removed_at=?, updated_at=? WHERE id=?').run(now(), now(), s.id);
    db.prepare("UPDATE report_sends SET status='SKIPPED', reason='PAUSED', done_at=? WHERE schedule_id=? AND status='QUEUED'").run(now(), s.id);
    audit(db, user, 'REPORT_SCHEDULE_REMOVE', 'report_schedule', s.id, `${rep.name[0]} by email ${whenText(s)}: removed`);
    return { ok: true };
  });
}

function overview(db, user) {
  manager(user);
  const reps = mine(user), ids = new Set(reps.map((r) => r.id));
  const people = db.prepare(`${PEOPLE} WHERE u.active=1 AND u.demo=0 ORDER BY u.name`).all().filter((p) => reps.some((r) => mayOpen(p.role, r)))
    .map((p) => ({ id: p.id, name: p.name, role: p.role, email: addressOf(p), typed: !!p.set_email }));
  const on = new Map();
  for (const r of db.prepare('SELECT schedule_id, user_id FROM report_people').all()) { if (!on.has(r.schedule_id)) on.set(r.schedule_id, []); on.get(r.schedule_id).push(r.user_id); }
  const schedules = db.prepare('SELECT s.*, u.name AS created_by_name FROM report_schedules s JOIN users u ON u.id=s.created_by WHERE s.removed_at IS NULL ORDER BY s.active DESC, s.next_at, s.id').all().filter((s) => ids.has(s.report))
    .map((s) => ({ id: s.id, report: s.report, period: s.period, lang: s.lang, every: s.every, weekday: s.weekday, month_day: s.month_day, hour: s.hour, active: !!s.active, next_at: s.next_at, created_by_name: s.created_by_name,
      people: (on.get(s.id) || []).map((id) => { const p = person(db, id); return { id, name: p.name, blocked: blocked(p, RS.BY_ID.get(s.report)) }; }).sort((a, b) => a.name.localeCompare(b.name)) }));
  const sends = db.prepare(`SELECT x.id, x.schedule_id, x.due_at, x.done_at, x.status, x.reason, x.email, s.report, u.name FROM report_sends x JOIN report_schedules s ON s.id=x.schedule_id JOIN users u ON u.id=x.user_id
    ORDER BY x.due_at DESC, u.name LIMIT 200`).all().filter((x) => ids.has(x.report));
  return { can: { admin: user.role === 'ADMIN' }, mailbox: mailbox(db), me: { email: addressOf(person(db, user.id)) },
    mailboxes: user.role === 'ADMIN' ? db.prepare("SELECT id, label, email FROM mail_accounts WHERE kind='SHARED' AND active=1 ORDER BY label").all() : [],
    reports: reps.map((r) => ({ id: r.id, name_en: r.name[0], name_ar: r.name[1], usual: r.usual, periods: r.periods, people: people.filter((p) => mayOpen(p.role, r)).map((p) => p.id) })),
    periods: Object.entries(RS.PERIODS).map(([id, [en, ar]]) => ({ id, en, ar })), people, schedules, sends };
}

// ───────────────────────── the email ─────────────────────────
const esc = (v) => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const dmy = (d) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;
const SHOW = 25;
function letter(r, lang) {
  const w = (en, ar) => (lang === 'ar' ? ar : en), rtl = lang === 'ar', first = r.sheets[0];
  const base = process.env.PUBLIC_URL ? String(process.env.PUBLIC_URL).replace(/\/$/, '') : '';
  const cell = (v, tag = 'td', b = '') => `<${tag} style="padding:6px 10px;border-bottom:1px solid #e5e0da;text-align:${typeof v === 'number' ? (rtl ? 'left' : 'right') : rtl ? 'right' : 'left'};${b}">${esc(typeof v === 'number' ? v.toLocaleString('en-US', { maximumFractionDigits: 2 }) : v)}</${tag}>`;
  const days = r.from === r.to ? dmy(r.from) : `${dmy(r.from)} – ${dmy(r.to)}`;
  const more = first.rows.length > SHOW ? `<p>${w(`The first ${SHOW} of ${first.rows.length} lines. All of them are in the attached file.`, `أول ${SHOW} سطرًا من ${first.rows.length}. كلها في الملف المرفق.`)}</p>` : '';
  const table = first.rows.length ? `<table style="border-collapse:collapse;font-size:13px"><tr>${first.header.map((h) => cell(h, 'th', 'background:#f6f2ed;')).join('')}</tr>${first.rows.slice(0, SHOW).map((x) => `<tr>${x.map((v) => cell(v)).join('')}</tr>`).join('')}${(first.footer || []).map((x) => `<tr>${x.map((v) => cell(v, 'td', 'font-weight:700;')).join('')}</tr>`).join('')}</table>${more}`
    : `<p>${w('There is nothing to show for these days.', 'لا يوجد ما يُعرض لهذه الأيام.')}</p>`;
  return { subject: `${r.title} · ${days}`,
    html: `<div dir="${rtl ? 'rtl' : 'ltr'}" lang="${lang}" style="font-family:Arial,sans-serif;color:#2b2320;text-align:${rtl ? 'right' : 'left'}"><h2 style="margin:0 0 4px">${esc(r.title)}</h2><p style="margin:0 0 14px;color:#6b625c">${days}</p>${table}
      ${base ? `<p><a href="${esc(base + '/' + r.href)}">${w('Open it in the ERP', 'افتحه في النظام')}</a></p>` : ''}
      <p style="color:#6b625c;font-size:12px">${w('The whole report is in the attached Excel file. The ERP sends it to you by itself; to stop it, ask the administrator or the CFO.', 'التقرير كاملًا في ملف Excel المرفق. يرسله النظام إليك تلقائيًا، ولإيقافه اطلب ذلك من مدير النظام أو المدير المالي.')}</p></div>` };
}
async function email(db, s, p, dueAt, nowMs = Date.now()) {
  const box = mailbox(db);
  if (!box) throw new AppError(409, 'No mailbox is chosen to send reports from');
  const user = db.prepare('SELECT id, name, email, role, branch_id, warehouse_id, driver_id, demo FROM users WHERE id=?').get(p.id);
  const r = RS.build(db, user, s.report, s.period, s.lang, riyadhDay(dueAt), nowMs), m = letter(r, s.lang);
  const file = Buffer.concat(XLSX.build(r.sheets).map((x) => (typeof x === 'string' ? Buffer.from(x) : Buffer.from(x.buffer, x.byteOffset, x.byteLength))));
  await MAIL.sendSystem(db, box.id, { to: addressOf(p), subject: m.subject, html: m.html,
    files: [{ filename: `${s.report}-${r.from}-to-${r.to}.xlsx`, contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', content: file }] });
}

/** "Send it to me now": the same email, to the person who pressed the button only. */
async function sendMe(db, user, id) {
  manager(user);
  const s = load(db, user, id), p = person(db, user.id);
  if (!addressOf(p)) throw bad(user.role === 'ADMIN' ? 'You have no email address yet. Add it under Email addresses' : 'You have no email address yet. The administrator adds it under Email addresses');
  await email(db, s, p, now());
  audit(db, user, 'REPORT_SENT_NOW', 'report_schedule', s.id, `${RS.BY_ID.get(s.report).name[0]} sent by email to ${user.name}`);
  return { email: addressOf(p) };
}

// ───────────────────────── the every-minute job ─────────────────────────
function enqueue(db, nowMs) {
  let n = 0;
  const t = new Date(nowMs).toISOString();
  for (const s of db.prepare('SELECT * FROM report_schedules WHERE active=1 AND removed_at IS NULL AND next_at IS NOT NULL AND next_at<=?').all(t)) {
    db.tx(() => {
      // moved on first: two servers waking at the same minute never queue the same time twice
      if (!db.prepare('UPDATE report_schedules SET next_at=? WHERE id=? AND next_at=? AND active=1').run(nextAt(s, nowMs), s.id, s.next_at).changes) return;
      const ins = db.prepare("INSERT INTO report_sends (schedule_id, user_id, due_at, status, next_try_at) VALUES (?,?,?,'QUEUED',?) ON CONFLICT(schedule_id, user_id, due_at) DO NOTHING");
      for (const p of db.prepare('SELECT user_id FROM report_people WHERE schedule_id=? ORDER BY user_id').all(s.id)) n += Number(ins.run(s.id, p.user_id, s.next_at, t).changes);
    });
  }
  return n;
}
function finish(db, x, status, reason, address) {
  db.prepare('UPDATE report_sends SET status=?, reason=?, email=?, done_at=? WHERE id=?').run(status, reason, address, now(), x.id);
}
/** Told once for each time a report was due and somebody did not get it. */
function tellFailed(db, x, s) {
  if (db.prepare("SELECT count(*) n FROM report_sends WHERE schedule_id=? AND due_at=? AND status='FAILED'").get(x.schedule_id, x.due_at).n !== 1) return;
  const rep = RS.BY_ID.get(s.report), who = new Set([...N.roleUsers(db, 'ADMIN'), s.created_by]);
  N.notify(db, [...who], { kind: 'REQUEST', title: `A scheduled report was not sent: ${rep.name[0]}`, body: 'Open Scheduled Reports to see why.', link: '#/report-mail?tab=sent' });
}
async function tick(db, nowMs = Date.now(), { budgetMs = 25e3 } = {}) {
  const started = Date.now(), t = new Date(nowMs).toISOString();
  let done = enqueue(db, nowMs);
  // a server that stopped in the middle of a send: tried again, but no more often than a refused email
  const stuck = new Date(nowMs - STUCK_MIN * 60e3).toISOString();
  for (const x of db.prepare("SELECT * FROM report_sends WHERE status='SENDING' AND next_try_at<=? AND tries>=?").all(stuck, TRIES)) {
    if (!db.prepare("UPDATE report_sends SET status='FAILED' WHERE id=? AND status='SENDING'").run(x.id).changes) continue;   // another server closed it
    const p = person(db, x.user_id);
    finish(db, x, 'FAILED', 'STOPPED', p ? addressOf(p) : null);
    tellFailed(db, x, db.prepare('SELECT * FROM report_schedules WHERE id=?').get(x.schedule_id));
  }
  db.prepare("UPDATE report_sends SET status='QUEUED' WHERE status='SENDING' AND next_try_at<=?").run(stuck);
  for (const x of db.prepare("SELECT * FROM report_sends WHERE status='QUEUED' AND next_try_at<=? ORDER BY next_try_at, id LIMIT ?").all(t, PER_TICK)) {
    if (Date.now() - started > budgetMs) break;
    if (!db.prepare("UPDATE report_sends SET status='SENDING', tries=tries+1, next_try_at=? WHERE id=? AND status='QUEUED'").run(t, x.id).changes) continue;   // another server took it
    const s = db.prepare('SELECT * FROM report_schedules WHERE id=?').get(x.schedule_id), rep = RS.BY_ID.get(s.report), p = person(db, x.user_id);
    const listed = db.prepare('SELECT 1 FROM report_people WHERE schedule_id=? AND user_id=?').get(s.id, x.user_id);
    const why = !s.active || s.removed_at || !listed ? 'PAUSED' : !rep ? 'NOT_ALLOWED' : blocked(p, rep);
    done += 1;
    if (why) { finish(db, x, 'SKIPPED', why, null); continue; }
    if (!RS.ready(db, s.report, s.period, riyadhDay(x.due_at), nowMs) && nowMs < Date.parse(x.due_at) + WAIT_SALES_H * HOUR) {
      db.prepare("UPDATE report_sends SET status='QUEUED', tries=tries-1, next_try_at=?, reason='WAITING_SALES' WHERE id=?").run(new Date(nowMs + RETRY_MIN * 60e3).toISOString(), x.id);
      continue;
    }
    try { await email(db, s, p, x.due_at, nowMs); finish(db, x, 'SENT', null, addressOf(p)); } catch (e) {
      const text = String(e.message || 'error').slice(0, 300);
      if (x.tries + 1 < TRIES) db.prepare("UPDATE report_sends SET status='QUEUED', reason=?, next_try_at=? WHERE id=?").run(text, new Date(nowMs + RETRY_MIN * 60e3).toISOString(), x.id);
      else { finish(db, x, 'FAILED', text, addressOf(p)); tellFailed(db, x, s); }
    }
  }
  return done;
}

module.exports = { setGate, overview, save, setActive, remove, sendMe, setMailbox, setAddress, tick, internal: { nextAt, letter, mayOpen, blocked } };
