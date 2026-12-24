'use strict';
// Customer insights: come-back messages. Three fixed messages that go out by themselves, to a few customers a day, on the company's WhatsApp.
//
// The administrator switches each one on; marketing writes and tests it. Once a day (minute() of crmsend.js, inside the sending hours)
// the ERP picks who is due today, leaves one in ten out on purpose to see what the message really changes, and puts the others in
// the same line campaigns use. Each message has its own hidden campaign (status 'auto'), and each day is one "level" of it (20261224).
const crypto = require('node:crypto');
const S = require('./services');
const N = require('./notify');
const C = require('./crmcore');
const CC = require('./crmdata');
const CM = require('./crmcampaigns');
const SEND = require('./crmsend');
const { AppError, bad, audit } = S;

const ADM = 'ADMIN', MKT = 'MARKETING';
const must = (u, roles, what) => { if (!u || !roles.includes(u.role)) throw new AppError(403, `Only ${what} can do this`); };
const nowIso = () => new Date().toISOString();

const GAP = 60;        // nobody gets two offers from us within this many days
const FRESH = 7;       // the customer profiles must not be older than this
const WINDOW = 14;     // who came back is counted over this many days
const ENOUGH = 30;     // people left out before a result says anything
const DAILY_MAX = 1000;
/** `preset`: the campaign its first text comes from. `again`: days before the same person can get the same message again (null: never). */
const MESSAGES = {
  second_visit: { name: 'Second visit', preset: 'C1', daily: 30, days: 21, max_away: 180, again: null },
  third_visit: { name: 'Third visit', preset: 'C2', daily: 30, days: null, max_away: 365, again: null },
  miss_you: { name: 'We miss you', preset: 'C3', daily: 30, days: null, max_away: 365, again: 180 },
};
const defOf = (key) => { const d = Object.hasOwn(MESSAGES, key) ? MESSAGES[key] : null; if (!d) throw new AppError(404, 'Message not found'); return d; };
const rowOf = (db, key) => db.prepare('SELECT * FROM crm_auto WHERE key=?').get(key);
const NAMES = { rating: 'Rate your order' };   // sent the same way, but not a come-back message: ratings.js
const nameOf = (key) => MESSAGES[key]?.name || NAMES[key];
const campOf = (db, r) => db.prepare('SELECT * FROM crm_campaigns WHERE id=?').get(r.campaign_id);
const whole = (v, lo, hi, text) => { const n = Number(v); if (!Number.isInteger(n) || n < lo || n > hi) throw bad(text); return n; };

/* ---------- write, test, switch ---------- */

/** The message, who it is for and how many a day. It cannot change while it is on: what the administrator switched on is what goes out. */
function save(db, user, { key, template, lang, text, discount_code, days, max_away, daily } = {}) {
  must(user, [ADM, MKT], 'the administrator or marketing');
  const d = defOf(key), P = CM.PRESETS[d.preset];
  const next = {
    days: d.days == null ? null : whole(days, 7, 365, 'The days since the visit are a whole number from 7 to 365'),
    max_away: whole(max_away, 30, 730, 'The longest time away is a whole number of days from 30 to 730'),
    daily: whole(daily, 1, DAILY_MAX, 'The people a day are a whole number from 1 to 1,000'),
  };
  if (next.days != null && next.days >= next.max_away) throw bad('The longest time away must be more than the days since the visit');
  const code = String(discount_code || '').trim();
  if (P.file_vars.includes('code') && !/^[A-Za-z0-9_-]{2,30}$/.test(code)) throw bad('The code has 2 to 30 letters and digits, without spaces');
  const old = rowOf(db, key);
  if (old?.state === 'on') throw new AppError(409, 'Switch this message off first, then change it');
  const t = nowIso();
  db.tx(() => {
    if (old) clearLine(db, old);
    let id = old?.campaign_id;
    if (!id) {
      id = Number(db.prepare(`INSERT INTO crm_campaigns (code, version, name, rule_key, params, split, freeze_day, template_ar, template_en, offer, file_vars, status, created_by, created_at)
        VALUES (?,1,?,?,'{}','{}',?,?,?,?,?,'auto',?,?)`).run(`AUTO-${key}`, d.name, key, C.riyadhDay(t), P.template_ar, P.template_en, P.offer, JSON.stringify(P.file_vars), user.id, t).lastInsertRowid);
      db.prepare("INSERT INTO crm_auto (key, campaign_id, state, days, max_away, daily, updated_by, updated_at) VALUES (?,?,'off',?,?,?,?,?)").run(key, id, next.days, next.max_away, next.daily, user.id, t);
    } else db.prepare('UPDATE crm_auto SET days=?, max_away=?, daily=?, updated_by=?, updated_at=? WHERE key=?').run(next.days, next.max_away, next.daily, user.id, t, key);
    if (P.file_vars.includes('code')) db.prepare('UPDATE crm_campaigns SET discount_code=? WHERE id=?').run(code, id);
    audit(db, user, 'UPDATE', 'crm_auto', id, `Come-back message "${d.name}": ${next.daily} people a day${next.days == null ? '' : `, ${next.days} days after the visit`}, at most ${next.max_away} days away${code ? `, code ${code}` : ''}`);
    SEND.saveMessage(db, user, { id, template, lang, text }, { comeBack: true });   // throws, saving nothing, when the message is not right
  });
  return list(db, user);
}

/** The real message, to the person who pressed. */
async function test(db, user, { key } = {}, opts = {}) {
  must(user, [ADM, MKT], 'the administrator or marketing');
  defOf(key);
  await trial(db, user, key, opts);
  return list(db, user, opts.env);
}
async function trial(db, user, key, opts) {
  const r = rowOf(db, key);
  if (!r) throw new AppError(409, 'Write the message first');
  await SEND.sendTest(db, user, { id: r.campaign_id }, { ...opts, comeBack: true });
}

/** on: the administrator only. off: at once, and the people still in line do not get it. continue: after WhatsApp refused it. */
function control(db, user, { key, action } = {}, { env = process.env } = {}) {
  must(user, [ADM, MKT], 'the administrator or marketing');
  defOf(key);
  flip(db, user, key, action, env);
  return list(db, user, env);
}
function flip(db, user, key, action, env) {
  const name = nameOf(key), r = rowOf(db, key);
  if (!['on', 'off', 'continue'].includes(action)) throw bad('Choose switch on, switch off or continue');
  if (action === 'on') must(user, [ADM], 'the administrator');
  if (!r) throw new AppError(409, 'Write the message first');
  if (r.state !== { on: 'off', continue: 'paused' }[action] && !(action === 'off' && r.state !== 'off')) throw new AppError(409, 'This message has changed. Open the page again.');
  if (action !== 'off') {
    if (!SEND.ready(db, env)) throw new AppError(409, 'Sending from the ERP is not switched on yet');
    if (!SEND.messageOf(db, r.campaign_id)?.tested_at) throw new AppError(409, 'Send yourself a test of the message first');
  }
  const done = db.tx(() => {
    const n = db.prepare('UPDATE crm_auto SET state=?, pause_reason=NULL, on_by=CASE WHEN ?=1 THEN ? ELSE on_by END, on_at=CASE WHEN ?=1 THEN ? ELSE on_at END WHERE key=? AND state=?')
      .run(action === 'off' ? 'off' : 'on', action === 'on' ? 1 : 0, user.id, action === 'on' ? 1 : 0, nowIso(), key, r.state).changes;
    if (n && action === 'continue') db.prepare("UPDATE crm_level_sends SET state='sending', pause_reason=NULL WHERE campaign_id=? AND state='paused'").run(r.campaign_id);
    if (n) audit(db, user, 'UPDATE', 'crm_auto', r.campaign_id, `WhatsApp message "${name}": ${{ on: 'switched on', off: 'switched off', continue: 'continued' }[action]}`);
    return n;
  });
  if (!done) throw new AppError(409, 'This message has changed. Open the page again.');
  if (action === 'off') clearLine(db, r);
}

/** Takes the people still in line out again, as if they had never been picked: another day may pick them. */
function clearLine(db, r, before = null) {
  const days = db.prepare(`SELECT level FROM crm_level_sends WHERE campaign_id=? AND state<>'done'${before ? ' AND level<?' : ''}`).all(r.campaign_id, ...(before ? [before] : [])).map((x) => x.level);
  if (!days.length) return;
  db.tx(() => {
    for (const l of days) {
      db.prepare(`DELETE FROM crm_auto_picks WHERE campaign_id=? AND level=? AND phone_hash IN (SELECT phone_hash FROM crm_sends WHERE campaign_id=? AND level=? AND ${SEND.internal.NOT_OUT})`).run(r.campaign_id, l, r.campaign_id, l);
      db.prepare(`DELETE FROM crm_ratings WHERE campaign_id=? AND level=? AND phone_hash IN (SELECT phone_hash FROM crm_sends WHERE campaign_id=? AND level=? AND ${SEND.internal.NOT_OUT})`).run(r.campaign_id, l, r.campaign_id, l);
      db.prepare(`DELETE FROM crm_sends WHERE campaign_id=? AND level=? AND ${SEND.internal.NOT_OUT}`).run(r.campaign_id, l);
      db.prepare("UPDATE crm_level_sends SET state='sending', pause_reason=NULL WHERE campaign_id=? AND level=? AND state='paused'").run(r.campaign_id, l);
    }
  });
  SEND.finish(db);
}

/** WhatsApp refused the message for everybody: nothing more goes out until a person has looked. */
function paused(db, campaign_id, reason) {
  const r = db.prepare('SELECT * FROM crm_auto WHERE campaign_id=?').get(campaign_id);
  if (!r || !db.prepare("UPDATE crm_auto SET state='paused', pause_reason=? WHERE key=? AND state='on'").run(reason, r.key).changes) return;
  N.notify(db, [...new Set([r.on_by, ...N.roleUsers(db, MKT)])].filter(Boolean), { kind: 'REQUEST', title: r.key === 'rating' ? 'Asking customers for a rating was paused' : `The come-back message "${nameOf(r.key)}" was paused`, body: `WhatsApp refused the messages. Open ${r.key === 'rating' ? 'Ratings' : 'Campaigns'} to see why.`, link: r.key === 'rating' ? '#/instagram?tab=ratings' : '#/customers?tab=campaigns' });
}

/* ---------- once a day ---------- */

const asOf = (db) => db.prepare('SELECT MAX(as_of) d FROM crm_customers').get().d;
const fresh = (db, day) => { const d = asOf(db); return !!d && d >= C.addDays(day, -FRESH); };
/** One in ten is left out on purpose. By a hash, so that nobody chooses who. */
const leftOut = (key, day, hash) => crypto.createHash('sha256').update(`${key}|${day}|${hash}`).digest().readUInt32BE(0) % 10 === 0;

/** Who is due today, the most recent visitors first. */
function due(db, r, day) {
  const d = MESSAGES[r.key], freeze = asOf(db), rule = CM.RULES[r.key];
  const [where, args] = rule.sql({ ...rule.defaults, ...(r.days == null ? {} : { min_days_since: r.days }) }, freeze);
  const since = C.addDays(day, -GAP);
  return db.prepare(`SELECT c.phone_hash, c.favourite_item FROM crm_customers c WHERE ${CM.BASE} AND ${where} AND c.recency<=?
      AND c.phone_hash NOT IN (SELECT phone_hash FROM crm_orders WHERE day>? AND kind IN ('sale','zero') AND phone_hash IS NOT NULL)
      AND c.phone_hash NOT IN (SELECT phone_hash FROM crm_auto_picks WHERE day>?)
      AND c.phone_hash NOT IN (SELECT phone_hash FROM crm_auto_picks WHERE key=? AND day>?)
      AND c.phone_hash NOT IN (SELECT phone_hash FROM crm_released WHERE released_at>?)
      AND c.phone_hash NOT IN (SELECT m.phone_hash FROM crm_members m JOIN crm_campaigns k ON k.id=m.campaign_id WHERE k.status='active'
        AND EXISTS (SELECT 1 FROM crm_levels l WHERE l.campaign_id=k.id AND l.status NOT IN ('done','stopped')))
    ORDER BY c.recency, c.phone_hash LIMIT ${Number(r.daily) * 2 + 20}`)
    .all(...args, r.max_away, freeze, since, r.key, d.again == null ? '0000-00-00' : C.addDays(day, -d.again), since);
}

/** Picks today's people of every message that is on. crmsend.minute() calls it inside the sending hours; the first call of a day does the work. */
function daily(db, { at = new Date() } = {}) {
  const day = C.riyadhDay(at.toISOString()), level = Number(day.replaceAll('-', '')), t = at.toISOString();
  let n = 0;
  const rows = db.prepare("SELECT * FROM crm_auto WHERE state='on' AND key<>'rating' AND (last_day IS NULL OR last_day<?) ORDER BY key").all(day);
  for (const r of rows) clearLine(db, r, level);   // whoever did not get it yesterday: the words filled in for them name a day that has moved
  if (!rows.length || !fresh(db, day)) return 0;
  for (const r of rows) {
    n += db.tx(() => {
      // one server takes the day; the other finds it taken
      if (!db.prepare("UPDATE crm_auto SET last_day=? WHERE key=? AND state='on' AND (last_day IS NULL OR last_day<?)").run(day, r.key, day).changes) return 0;
      const c = campOf(db, r), m = SEND.messageOf(db, c.id);
      if (!m?.tested_at) return 0;
      const picks = [];
      let go = 0;
      for (const x of due(db, r, day)) { if (go >= r.daily) break; const held = leftOut(r.key, day, x.phone_hash); if (!held) go++; picks.push({ ...x, held }); }
      if (!picks.length) return 0;
      const words = CM.wordsFor(db, c, JSON.parse(c.file_vars || '[]'), day, m.lang === 'ar' ? 'ar' : 'en');
      CC.insertMany(db, 'crm_auto_picks', ['key', 'campaign_id', 'level', 'phone_hash', 'day', 'until', 'held'], picks.map((x) => [r.key, c.id, level, x.phone_hash, day, C.addDays(day, WINDOW - 1), x.held ? 1 : 0]));
      if (go) {
        CC.insertMany(db, 'crm_sends', ['campaign_id', 'level', 'phone_hash', 'vars', 'status', 'tries', 'created_at'], picks.filter((x) => !x.held).map((x) => [c.id, level, x.phone_hash, JSON.stringify(words(x)), 'QUEUED', 0, t]));
        db.prepare("INSERT INTO crm_level_sends (campaign_id, level, state, template, lang, started_by, started_at) VALUES (?,?,'sending',?,?,?,?)").run(c.id, level, m.template, m.lang, r.on_by, t);
        db.prepare('INSERT INTO crm_access (at, user_id, action, campaign_id, level, rows) VALUES (?,?,?,?,?,?)').run(t, r.on_by, 'send', c.id, level, go);
      }
      return go;
    });
  }
  return n;
}

/* ---------- for the page ---------- */

/** How it does: messages of the last 30 days, and who came back among everybody whose 14 days are over. Counts only, never who. */
function results(db, r, day, through) {
  const out = { sent: 0, waiting: 0, failed: 0, reasons: [], result: null };
  if (!r) return out;
  const from = Number(C.addDays(day, -29).replaceAll('-', ''));
  for (const x of db.prepare('SELECT status, reason, COUNT(*) n FROM crm_sends WHERE campaign_id=? AND level>=? GROUP BY status, reason').all(r.campaign_id, from)) {
    const n = Number(x.n);
    if (x.status === 'SENT') out.sent += n;
    else if (['QUEUED', 'SENDING'].includes(x.status)) out.waiting += n;
    else { out.failed += n; out.reasons.push({ reason: x.reason || 'other', n }); }
  }
  out.reasons.sort((a, b) => b.n - a.n);
  if (!through) return out;
  const g = [{ n: 0, back: 0 }, { n: 0, back: 0 }];
  for (const x of db.prepare(`SELECT p.held, COUNT(*) n, SUM(CASE WHEN EXISTS (SELECT 1 FROM crm_orders o WHERE o.phone_hash=p.phone_hash AND o.day BETWEEN p.day AND p.until AND o.kind IN ('sale','zero')) THEN 1 ELSE 0 END) back
    FROM crm_auto_picks p WHERE p.key=? AND p.until<=? GROUP BY p.held`).all(r.key, through)) g[x.held ? 1 : 0] = { n: Number(x.n), back: Number(x.back || 0) };
  const [m, h] = g;
  if (m.n) {
    const l = C.lift({ returned1: m.back, n1: m.n, returned2: h.back, n2: h.n });
    out.result = { messaged: m, left_out: h, rate: (m.back / m.n) * 100, rate_left_out: h.n ? (h.back / h.n) * 100 : null, verdict: l.available && h.n >= ENOUGH ? l.verdict : null };
  }
  return out;
}

function list(db, user, env = process.env, at = new Date()) {
  const day = C.riyadhDay(at.toISOString()), through = CC.completeThrough(db), gate = SEND.next(db, at);
  // a message that is on: the day its next messages go out (null: they go out now), and whether the 24-hour limit holds back the people in line
  const when = (r, waiting) => (r?.state !== 'on' ? { next_day: null, full: false } : waiting ? gate : { next_day: r.last_day === day ? C.addDays(day, 1) : gate.next_day, full: false });
  return {
    messages: Object.entries(MESSAGES).map(([key, d]) => {
      const r = rowOf(db, key), P = CM.PRESETS[d.preset], c = r ? campOf(db, r) : null, res = results(db, r, day, through);
      return { key, name: d.name, state: r?.state || 'off', pause_reason: r?.pause_reason || null, days: r ? r.days : d.days, max_away: r?.max_away ?? d.max_away, daily: r?.daily ?? d.daily,
        needs_code: P.file_vars.includes('code'), places: P.file_vars, discount_code: c ? c.discount_code : null, text_ar: c ? c.template_ar : P.template_ar, text_en: c ? c.template_en : P.template_en,
        message: r ? SEND.messageOf(db, r.campaign_id) : null, on_at: r?.on_at || null, last_day: r?.last_day || null, ...res, ...when(r, res.waiting) };
    }),
    fresh: fresh(db, day), gap: GAP, can_edit: [ADM, MKT].includes(user.role), can_switch: user.role === ADM,
  };
}

module.exports = { MESSAGES, GAP, save, test, control, paused, daily, list, shared: { rowOf, trial, flip, clearLine }, internal: { leftOut, due } };
