'use strict';
// Payment reminders in three steps (Ahmed, 24 Dec 2026): first inside the system, then by e-mail if nothing was done
// after 24 hours, and after 48 hours in all it goes up to the administrator and the General Manager.
//
// What is reminded: a due payment (a period of a recurring payment) that is due and not paid, counted from its due
// date, and a supplier payment request waiting for the CFO, counted from the moment it was sent. Each step goes out
// once per item (pay_reminder_log). When more than one step falls due in the same run (the first run, or a job that
// was down), only the latest goes out. Items older than two weeks at the time of a run are left to the Due Payments
// screen, so a quiet system does not flood people the first time this runs.
// E-mails go from the shared mailbox the administrator chose, to the e-mail address each person entered under
// My notifications. Without a mailbox or an address, the in-system step still happens and the e-mail step is recorded
// as not sent.
const { AppError } = require('./services');

const meta = (db, key) => db.prepare('SELECT value FROM app_meta WHERE key=?').get(key)?.value ?? null;
const putMeta = (db, key, value) => db.prepare('INSERT INTO app_meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run(key, value);
const bad = (m) => new AppError(400, m);
const now = () => new Date().toISOString();
const sar = (h) => (h / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const TOO_OLD_DAYS = 14;
const DEFAULTS = { email_hours: 24, escalate_hours: 48, mail_account_id: null, site_url: '' };

function settings(db) {
  let s = {}; try { s = JSON.parse(meta(db, 'pay.reminders') || '{}') || {}; } catch { s = {}; }
  const out = { ...DEFAULTS, ...s };
  if (out.mail_account_id && !db.prepare("SELECT 1 FROM mail_accounts WHERE id=? AND kind='SHARED' AND active=1").get(out.mail_account_id)) out.mail_account_id = null;
  return out;
}
/** The administrator's choices (saved with the recurring payment settings). Returns what was changed, for the change record. */
function saveSettings(db, body) {
  const cur = settings(db), said = [];
  const hours = (v, name, min) => { const n = Number(v); if (!Number.isInteger(n) || n < min || n > 24 * 30) throw bad(`${name}: between ${min} and 720 hours`); return n; };
  if (body.email_hours !== undefined) { cur.email_hours = hours(body.email_hours, 'E-mail after', 1); said.push(`e-mail after ${cur.email_hours} h`); }
  if (body.escalate_hours !== undefined) { cur.escalate_hours = hours(body.escalate_hours, 'Escalate after', 1); said.push(`escalate after ${cur.escalate_hours} h`); }
  if (cur.escalate_hours <= cur.email_hours) throw bad('Escalation must come after the e-mail');
  if (body.mail_account_id !== undefined) {
    const id = body.mail_account_id === null || body.mail_account_id === '' ? null : Number(body.mail_account_id);
    if (id !== null && !db.prepare("SELECT 1 FROM mail_accounts WHERE id=? AND kind='SHARED' AND active=1").get(id)) throw bad('Choose a shared mailbox');
    cur.mail_account_id = id; said.push(id ? `sent from mailbox #${id}` : 'no mailbox');
  }
  if (body.site_url !== undefined) {
    const u = String(body.site_url || '').trim().replace(/\/+$/, '');
    if (u && !/^https:\/\/[a-z0-9.-]+(:\d+)?$/i.test(u)) throw bad('The system address must look like https://erp.example.com');
    cur.site_url = u; said.push(u ? `links to ${u}` : 'no link in e-mails');
  }
  putMeta(db, 'pay.reminders', JSON.stringify(cur));
  return said;
}
/** The shared mailboxes the administrator can pick from (label and address only). */
const mailboxes = (db) => db.prepare("SELECT id, label, email FROM mail_accounts WHERE kind='SHARED' AND active=1 ORDER BY label").all();

const roleIds = (db, roles) => db.prepare(`SELECT id FROM users WHERE active=1 AND demo=0 AND role IN (${roles.map(() => '?').join(',')})`).all(...roles).map((u) => u.id);
const READERS = { DUE: ['ACCOUNTANT', 'CFO'], REQUEST: ['CFO'] };
const ESCALATE_TO = ['ADMIN', 'GENERAL_MANAGER', 'CFO'];

/** What is waiting to be paid right now, with the moment the wait began. */
function waiting(db, at = new Date()) {
  const RC = require('./recurring'), PRP = require('./payreports');
  const t = require('./services').today();
  const items = [];
  for (const o of db.prepare(`${RC.internal.OCC_SELECT} WHERE o.cancelled=0 AND o.due_date<=? ORDER BY o.due_date, o.id`).all(t).map((x) => RC.internal.decorate(x, t))) {
    if (!PRP.internal.isOpen(o)) continue;
    items.push({ kind: 'DUE', id: o.id, since: `${o.due_date}T00:00:00+03:00`, payee: o.payee, amount_h: o.outstanding_h, due_date: o.due_date, ref: o.rp_code,
      what: `${o.name}${o.payee && o.payee !== o.name ? ` (${o.payee})` : ''}`, link: `#/due-payments/${o.id}` });
  }
  for (const p of db.prepare(`SELECT pr.id, pr.number, pr.total_h, pr.due_date, pr.created_at, s.supplier_name FROM payment_requests pr JOIN suppliers s ON s.id=pr.supplier_id
      WHERE pr.status='SUBMITTED' ORDER BY pr.id`).all()) {
    items.push({ kind: 'REQUEST', id: p.id, since: p.created_at, payee: p.supplier_name, amount_h: p.total_h, due_date: p.due_date, ref: p.number, what: `Payment request ${p.number}`, link: `#/requests/${p.id}` });
  }
  const cutoff = at.getTime() - TOO_OLD_DAYS * 86400e3;
  return items.filter((i) => Date.parse(i.since) <= at.getTime() && Date.parse(i.since) >= cutoff);
}

const STAGES = ['APP', 'EMAIL', 'ESCALATE'];
function texts(item, stage, hours, site) {
  const amount = `${sar(item.amount_h)} SAR`;
  const where = item.kind === 'DUE' ? `due ${item.due_date}` : 'waiting for the CFO';
  const en = { APP: `Payment waiting: ${item.what}`, EMAIL: `Still unpaid after ${hours} hours: ${item.what}`, ESCALATE: `Escalated — unpaid after ${hours} hours: ${item.what}` }[stage];
  const ar = { APP: `دفعة بانتظار السداد: ${item.what}`, EMAIL: `لم تُسدَّد بعد ${hours} ساعة: ${item.what}`, ESCALATE: `تصعيد — لم تُسدَّد بعد ${hours} ساعة: ${item.what}` }[stage];
  const link = site ? `${site}/${item.link}` : '';
  const body = `${item.payee ? item.payee + ' · ' : ''}${amount} · ${where}`;
  const text = [en, body, link, '', ar, `${item.payee ? item.payee + ' · ' : ''}${amount} · ${item.kind === 'DUE' ? `تاريخ الاستحقاق ${item.due_date}` : 'بانتظار المدير المالي'}`,
    '', 'SpicyMeal ERP — payment reminder · تذكير بالدفع'].filter((l, i, a) => l !== '' || (i > 0 && a[i - 1] !== '')).join('\n');
  return { title: en, body, subject: `${en} · ${ar}`, text };
}

/** One run (hourly): sends every step that is due and not yet sent. Returns counts. */
async function run(db, at = new Date()) {
  const s = settings(db);
  const sent = db.prepare('SELECT stage FROM pay_reminder_log WHERE kind=? AND ref_id=?');
  const log = db.prepare('INSERT OR IGNORE INTO pay_reminder_log (kind, ref_id, stage, sent_at, to_users, emails, note) VALUES (?,?,?,?,?,?,?)');
  const out = { app: 0, email: 0, escalate: 0, mails: 0 };
  const N = require('./notify');
  const addresses = (ids) => (ids.length ? db.prepare(`SELECT user_id, email FROM user_contact WHERE email IS NOT NULL AND email<>'' AND user_id IN (${ids.map(() => '?').join(',')})`).all(...ids).map((r) => r.email) : []);
  for (const item of waiting(db, at)) {
    const hours = Math.floor((at.getTime() - Date.parse(item.since)) / 3600e3);
    const done = new Set(sent.all(item.kind, item.id).map((r) => r.stage));
    const due = STAGES.filter((st) => !done.has(st) && (st === 'APP' ? hours >= 0 : st === 'EMAIL' ? hours >= s.email_hours : hours >= s.escalate_hours));
    // several steps due at once (the first run, or a job that was down for days): only the latest goes out, the rest are recorded as caught up
    for (const st of due.slice(0, -1)) log.run(item.kind, item.id, st, now(), '[]', '[]', 'caught up: a later step went out in the same run');
    for (const st of due.slice(-1)) {
      const to = roleIds(db, st === 'ESCALATE' ? ESCALATE_TO : READERS[item.kind]);
      const say = texts(item, st, st === 'EMAIL' ? s.email_hours : s.escalate_hours, s.site_url);
      let emails = [], note = null;
      if (st !== 'EMAIL') N.notify(db, to, { kind: 'PAYMENT', title: say.title, body: say.body, link: item.link });
      if (st !== 'APP') {
        emails = addresses(to);
        if (!s.mail_account_id) note = 'no mailbox chosen';
        else if (!emails.length) note = 'nobody has an e-mail address';
        else {
          try { await require('./mail').sendSystem(db, s.mail_account_id, { to: emails, subject: say.subject, text: say.text }); out.mails += emails.length; }
          catch (e) { note = `not sent: ${e.message}`.slice(0, 300); console.error('Payment reminder e-mail failed:', e.message); }
        }
      }
      log.run(item.kind, item.id, st, now(), JSON.stringify(to), JSON.stringify(emails), note);
      out[st.toLowerCase()] += 1;
    }
  }
  return out;
}

/** What went out for one item, for its history box. */
const logFor = (db, kind, refId) => db.prepare('SELECT stage, sent_at, emails, note FROM pay_reminder_log WHERE kind=? AND ref_id=? ORDER BY id').all(kind, refId)
  .map((r) => ({ ...r, emails: JSON.parse(r.emails || '[]').length }));

module.exports = { settings, saveSettings, mailboxes, waiting, run, logFor, internal: { texts, STAGES, TOO_OLD_DAYS, READERS, ESCALATE_TO } };
