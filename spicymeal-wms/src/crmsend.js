'use strict';
// Customer insights: a campaign level sent by the ERP itself, on the company's own WhatsApp (Meta's Cloud API).
//
// Nothing leaves by itself: a person presses Send for one level. The people are checked and put in line (crm_sends, by customer
// key only), then minute() sends them: inside the hours and under the limit the administrator chose, each person once.
// A number is decrypted only in the moment its message goes out. What Meta answers later (delivered, read, failed and why)
// comes back through the WhatsApp webhook. Someone who writes "stop", or switched offers off in WhatsApp, is opted out for good.
const crypto = require('node:crypto');
const S = require('./services');
const N = require('./notify');
const C = require('./crmcore');
const CC = require('./crmdata');
const WA = require('./whatsapp');
const { AppError, bad, audit } = S;

const ADM = 'ADMIN', MKT = 'MARKETING';
const NUMBERS = [ADM, MKT];
const must = (u, roles, what) => { if (!u || !roles.includes(u.role)) throw new AppError(403, `Only ${what} can do this`); };
const nowIso = () => new Date().toISOString();

/* ---------- settings (administrator) ---------- */
const KEY = 'sending', DAY = 864e5, LIMIT_MAX = 100000;
const DEFAULTS = { on: false, daily: 250, from: '12:00', to: '21:00' };
const HOUR = /^([01]\d|2[0-3]):00$/;
const settings = (db) => ({ ...DEFAULTS, ...(CC.getSetting(db, KEY) || {}) });
/** The keys, and the number campaigns go out from: its own when there is one, otherwise the company number. */
function envOf(env = process.env) {
  const e = env.token !== undefined ? env : WA.internal.env(env);
  return { ...e, from: e.marketing_id || env.WHATSAPP_PHONE_NUMBER_ID_MARKETING || e.phone_id };
}
/** What still has to be done before a level can be sent from here. */
function missing(db, env = process.env) {
  const e = envOf(env), out = [];
  if (!e.token) out.push('WHATSAPP_TOKEN');
  if (!e.from) out.push('WHATSAPP_PHONE_NUMBER_ID');
  if (!e.app_secret) out.push('WHATSAPP_APP_SECRET');   // without it no "stop" and no delivery report can come in
  if (!e.verify_token) out.push('WHATSAPP_VERIFY_TOKEN');
  if (!C.keysConfigured()) out.push('CRM_PHONE_ENC_KEY');
  return out;
}
const ready = (db, env) => settings(db).on && !missing(db, env).length;
/** Messages that went out in the last 24 hours (Meta counts the same way), the ones going out now included. */
const used = (db, at = new Date()) => Number(db.prepare("SELECT COUNT(*) n FROM crm_sends WHERE tried_at>? AND status IN ('SENDING','SENT','FAILED')").get(new Date(at.getTime() - DAY).toISOString()).n);

function info(db, user, env = process.env) {
  const s = settings(db), miss = missing(db, env);
  return { on: s.on, daily: s.daily, from: s.from, to: s.to, ready: s.on && !miss.length, missing: miss, used: used(db), in_line: Number(db.prepare("SELECT COUNT(*) n FROM crm_sends WHERE status='QUEUED'").get().n), can_change: user.role === ADM };
}
function saveSettings(db, user, b = {}, env = process.env) {
  must(user, [ADM], 'the administrator');
  const s = settings(db), next = { ...s };
  if (b.daily != null) { next.daily = Number(b.daily); if (!Number.isInteger(next.daily) || next.daily < 1 || next.daily > LIMIT_MAX) throw bad('The limit is a whole number from 1 to 100,000'); }
  if (b.from != null) next.from = String(b.from);
  if (b.to != null) next.to = String(b.to);
  if (!HOUR.test(next.from) || !HOUR.test(next.to) || next.from >= next.to) throw bad('Choose a start hour before the end hour');
  if (b.on != null) next.on = b.on === true;
  if (next.on && !s.on) {
    if (b.agreed !== true) throw bad('Confirm first that the customers on these lists agreed to receive offers');
    const miss = missing(db, env);
    if (miss.length) throw new AppError(409, `WhatsApp is not ready for campaigns yet. Missing on the server: ${miss.join(', ')}`);
  }
  CC.setSetting(db, KEY, next);
  audit(db, user, 'UPDATE', 'crm_sending', null, `Campaigns sent from the ERP: ${next.on ? 'on' : 'off'}${next.on && !s.on ? ' (confirmed that the customers agreed to offers)' : ''}; at most ${next.daily} in 24 hours, ${next.from} to ${next.to}`);
  return info(db, user, env);
}

/* ---------- the message of one campaign ---------- */
const LANGS = ['ar', 'en', 'en_US'];
const campOf = (db, id) => { const c = db.prepare('SELECT * FROM crm_campaigns WHERE id=?').get(Number(id)); if (!c) throw new AppError(404, 'Campaign not found'); return c; };
// A message that goes out by itself (come-back, rating request) is changed and switched only on its own card (crmauto, ratings), which has its own rules: off before a change, the administrator to switch on.
const own = (c, comeBack = false) => { if (c.status === 'auto' && !comeBack) throw new AppError(409, 'This message goes out by itself. Change it on its own card.'); return c; };
const messageOf = (db, id) => db.prepare('SELECT template, lang, tested_at FROM crm_messages WHERE campaign_id=?').get(Number(id)) || null;
const slots = (text) => [...new Set([...String(text).matchAll(/\{\{(\d+)\}\}/g)].map((m) => Number(m[1])))].sort((a, b) => a - b);

/** The Meta template this campaign uses and its language. A change needs a new test before anything can be sent. */
function saveMessage(db, user, { id, template, lang, text } = {}, { comeBack = false } = {}) {
  must(user, NUMBERS, 'the administrator or marketing');
  const c = own(campOf(db, id), comeBack), vars = JSON.parse(c.file_vars || '[]');
  if (!['active', 'auto'].includes(c.status)) throw new AppError(409, 'This campaign is stopped or replaced');
  // a paused level may need another template (Meta refused this one); its people keep the words filled in for them, so the language stays
  const live = db.prepare("SELECT state, lang FROM crm_level_sends WHERE campaign_id=? AND state IN ('sending','paused')").get(c.id);
  if (live?.state === 'sending') throw new AppError(409, 'A level is being sent. Pause it first, or change the message after it has ended.');
  const name = String(template || '').trim();
  if (!/^[a-z0-9_]{1,512}$/.test(name)) throw bad('Template name: small letters, numbers and _ only (as written in Meta)');
  if (!LANGS.includes(lang)) throw bad('Choose the language of the template');
  if (live && (live.lang === 'ar') !== (lang === 'ar')) throw new AppError(409, 'Keep the language of the paused level: its words are already filled in');
  const col = lang === 'ar' ? 'template_ar' : 'template_en';
  const words = text == null ? null : String(text).replace(/\r\n?/g, '\n').trim();
  if (words != null) {
    if (!words || words.length > 1024) throw bad('Write the message as it is in Meta (at most 1,024 characters)');
    const want = vars.map((_, i) => i + 1);
    if (JSON.stringify(slots(words)) !== JSON.stringify(want)) throw bad(want.length ? `The message needs exactly these places to fill: ${want.map((n) => `{{${n}}}`).join(' ')}` : 'This campaign fills nothing in, so the message cannot hold {{1}}');
  }
  const old = messageOf(db, c.id);
  const changed = !old || old.template !== name || old.lang !== lang || (words != null && words !== c[col]);
  db.tx(() => {
    if (words != null) db.prepare(`UPDATE crm_campaigns SET ${col}=? WHERE id=?`).run(words, c.id);
    db.prepare(`INSERT INTO crm_messages (campaign_id, template, lang, tested_at, updated_by, updated_at) VALUES (?,?,?,NULL,?,?)
      ON CONFLICT(campaign_id) DO UPDATE SET template=excluded.template, lang=excluded.lang, tested_at=${changed ? 'NULL' : 'crm_messages.tested_at'}, updated_by=excluded.updated_by, updated_at=excluded.updated_at`).run(c.id, name, lang, user.id, nowIso());
    audit(db, user, 'UPDATE', 'crm_campaign', c.id, `WhatsApp message of ${c.code} v${c.version}: template ${name} (${lang})`);
  });
  return require('./crmcampaigns').get(db, user, { id: c.id });
}

const body = (m, to, vars) => ({ messaging_product: 'whatsapp', to, type: 'template', template: { name: m.template, language: { code: m.lang },
  ...(vars.length ? { components: [{ type: 'body', parameters: vars.map((v) => ({ type: 'text', text: WA.internal.slot(v) })) }] } : {}) } });

/** The real message, to the person who pressed: it shows that Meta approved the template and that the filled-in words are right. */
async function sendTest(db, user, { id } = {}, { fetchImpl = globalThis.fetch, env = process.env, comeBack = false } = {}) {
  must(user, NUMBERS, 'the administrator or marketing');
  const c = own(campOf(db, id), comeBack), m = messageOf(db, c.id);
  if (!m) throw new AppError(409, 'Add the message template first');
  if (!ready(db, env)) throw new AppError(409, 'Sending from the ERP is not switched on yet');
  const phone = db.prepare('SELECT phone FROM user_contact WHERE user_id=?').get(user.id)?.phone;
  if (!phone) throw bad('First add your own phone number under My notifications');
  const names = JSON.parse(c.file_vars || '[]');
  if (names.includes('code') && !c.discount_code) throw bad('This campaign has no discount code yet. Create it in LazyWait first, then add it here with Change the code.');
  const e = envOf(env), vars = require('./crmcampaigns').wordsFor(db, c, names, C.riyadhDay(nowIso()), m.lang === 'ar' ? 'ar' : 'en')(null);
  const r = await WA.internal.post(fetchImpl, e, e.from, body(m, phone, vars));
  if (!r.ok) throw new AppError(409, `The test did not go out. WhatsApp answered: ${r.err}`);
  db.prepare('UPDATE crm_messages SET tested_at=? WHERE campaign_id=? AND template=? AND lang=?').run(nowIso(), c.id, m.template, m.lang);
  audit(db, user, 'TEST', 'crm_campaign', c.id, `Test of ${c.code} v${c.version} sent to the sender's own phone (template ${m.template})`);
  return require('./crmcampaigns').get(db, user, { id: c.id });
}

/* ---------- send one level ---------- */
const riyadhHour = (at) => new Date(at.getTime() + 3 * 3600e3).toISOString().slice(11, 16);
/** The day the first message goes out: tomorrow when today's hours are over. */
const firstDay = (s, at) => { const d = C.riyadhDay(at.toISOString()); return riyadhHour(at) >= s.to ? C.addDays(d, 1) : d; };

/** Checks the people of a level once more and puts them in line. Nothing is sent in this moment; minute() does it. */
function start(db, user, keys, { id, level } = {}, { env = process.env, at = new Date() } = {}) {
  must(user, NUMBERS, 'the administrator or marketing');
  const CM = require('./crmcampaigns');
  const c = campOf(db, id), lv = db.prepare('SELECT * FROM crm_levels WHERE campaign_id=? AND level=?').get(c.id, Number(level));
  if (!lv) throw new AppError(404, 'Level not found');
  if (!ready(db, env)) throw new AppError(409, 'Sending from the ERP is not switched on yet');
  if (c.status !== 'active') throw new AppError(409, 'This campaign is stopped or replaced');
  const m = messageOf(db, c.id);
  if (!m || !m.tested_at) throw new AppError(409, 'Send yourself a test of the message first');
  const names = JSON.parse(c.file_vars || '[]'), s = settings(db);
  if (names.includes('code') && !c.discount_code) throw bad('This campaign has no discount code yet. Create it in LazyWait first, then add it here with Change the code.');
  const { members, dropped } = CM.checkLevel(db, c, lv);
  const send_day = firstDay(s, at), days = Math.max(1, Math.ceil(members.length / s.daily));
  // when the level needs several days, the offer's last day leaves the last person the same two weeks
  const words_day = C.addDays(send_day, days - 1), words = CM.wordsFor(db, c, names, words_day, m.lang === 'ar' ? 'ar' : 'en');
  CM.checkNumbers(db, keys, c, lv.level, members);   // throws, releasing nothing, when a number is not right
  const t = at.toISOString();
  db.tx(() => {
    CM.register(db, user, c, lv, members, dropped, { status: 'sending', send_day, at: t });
    CC.insertMany(db, 'crm_sends', ['campaign_id', 'level', 'phone_hash', 'vars', 'status', 'tries', 'created_at'], members.map((x) => [c.id, lv.level, x.phone_hash, JSON.stringify(words(x)), 'QUEUED', 0, t]));
    db.prepare("INSERT INTO crm_level_sends (campaign_id, level, state, template, lang, words_day, started_by, started_at) VALUES (?,?,'sending',?,?,?,?,?)").run(c.id, lv.level, m.template, m.lang, words_day, user.id, t);
    db.prepare('INSERT INTO crm_access (at, user_id, action, campaign_id, level, rows) VALUES (?,?,?,?,?,?)').run(t, user.id, 'send', c.id, lv.level, members.length);
    audit(db, user, 'SEND', 'crm_level', c.id, `${CM.codeName(c, lv.level)} sent from the ERP: ${members.length} people, template ${m.template} (${m.lang})`, dropped);
  });
  return CM.get(db, user, { id: c.id });
}

// In line, or taken by a run but not handed to WhatsApp yet: it can still be held back.
const NOT_OUT = "(status='QUEUED' OR (status='SENDING' AND COALESCE(claim,'')<>'out'))";
/** Pause, go on, or stop for good. The people not reached yet when it stops can be in another campaign later. */
function control(db, user, { id, level, action } = {}) {
  must(user, NUMBERS, 'the administrator or marketing');
  const CM = require('./crmcampaigns');
  const c = own(campOf(db, id)), x = db.prepare('SELECT * FROM crm_level_sends WHERE campaign_id=? AND level=?').get(c.id, Number(level));
  if (!x) throw new AppError(404, 'Level not found');
  if (!['pause', 'continue', 'stop'].includes(action)) throw bad('Choose pause, continue or stop');
  if (x.state === 'done' || (action === 'pause' && x.state !== 'sending') || (action === 'continue' && x.state !== 'paused')) throw new AppError(409, 'This level has moved on. Open it again.');
  const name = CM.codeName(c, x.level), m = messageOf(db, c.id);
  if (action === 'continue' && !m?.tested_at) throw new AppError(409, 'Send yourself a test of the message first');
  db.tx(() => {
    if (action === 'stop') {
      const unsent = `SELECT phone_hash FROM crm_sends WHERE campaign_id=? AND level=? AND ${NOT_OUT}`;
      db.prepare(`DELETE FROM crm_released WHERE campaign_id=? AND level=? AND phone_hash IN (${unsent})`).run(c.id, x.level, c.id, x.level);
      const n = db.prepare(`UPDATE crm_sends SET status='SKIPPED', reason='cancelled' WHERE campaign_id=? AND level=? AND ${NOT_OUT}`).run(c.id, x.level).changes;
      audit(db, user, 'UPDATE', 'crm_level', c.id, `${name}: sending stopped, ${n} people not messaged`);
      db.prepare("UPDATE crm_level_sends SET state='sending', pause_reason=NULL WHERE campaign_id=? AND level=?").run(c.id, x.level);
    } else {
      db.prepare('UPDATE crm_level_sends SET state=?, pause_reason=NULL WHERE campaign_id=? AND level=?').run(action === 'pause' ? 'paused' : 'sending', c.id, x.level);
      // what was tested last is what goes on
      if (action === 'continue') db.prepare('UPDATE crm_level_sends SET template=?, lang=? WHERE campaign_id=? AND level=?').run(m.template, m.lang, c.id, x.level);
      audit(db, user, 'UPDATE', 'crm_level', c.id, `${name}: sending ${action === 'pause' ? 'paused' : 'continued'}`);
    }
  });
  if (action === 'stop') finish(db);
  return CM.get(db, user, { id: c.id });
}

/* ---------- every minute ---------- */
// Meta's error numbers, in the words the screens show. PAUSE: it would fail for everybody, so the level waits for a person.
const REASONS = { 131026: 'no_whatsapp', 131030: 'no_whatsapp', 131021: 'no_whatsapp', 131049: 'meta_limit', 130472: 'meta_limit', 131050: 'stopped',
  132000: 'template', 132001: 'template', 132005: 'template', 132007: 'template', 132012: 'template', 132015: 'template', 132016: 'template', 132068: 'template', 132069: 'template', 131008: 'template', 131009: 'template',
  131042: 'billing', 131048: 'quality', 131031: 'access', 368: 'access', 190: 'access', 0: 'access', 3: 'access', 10: 'access', 200: 'access', 131005: 'access', 133010: 'access', 100: 'access',
  130429: 'busy', 80007: 'busy', 131056: 'busy', 4: 'busy', 131016: 'busy' };
const PAUSE = ['template', 'billing', 'quality', 'access'];
const reasonOf = (code) => (code == null ? 'other' : REASONS[code] || 'other');
const BATCH = 100, AT_ONCE = 8, TRIES = 5;

function optOut(db, hash, note) {
  const r = db.prepare('UPDATE crm_phones SET opted_out_at=?, opt_out_note=? WHERE phone_hash=? AND opted_out_at IS NULL').run(nowIso(), note, hash).changes;
  if (r) audit(db, null, 'CREATE', 'crm_optout', null, `Opt-out: ${note}`);
  return r;
}
function tell(db, x, title, text) {
  const people = [...new Set([x.started_by, ...N.roleUsers(db, MKT)])].filter(Boolean);
  N.notify(db, people, { kind: 'REQUEST', title, body: text, link: `#/customers/campaign/${x.campaign_id}` });
}
const labelOf = (db, x) => { const c = db.prepare('SELECT code FROM crm_campaigns WHERE id=?').get(x.campaign_id); return require('./crmcampaigns').codeName(c, x.level); };
const isAuto = (db, id) => db.prepare('SELECT status FROM crm_campaigns WHERE id=?').get(id)?.status === 'auto';   // a come-back message (crmauto.js) or the rating request (ratings.js): each day is a level
function pause(db, campaign_id, level, reason) {
  const auto = isAuto(db, campaign_id);
  if (auto) require('./crmauto').paused(db, campaign_id, reason);   // also when that day was already finished: tomorrow would fail as well
  // also when a person had paused it already: the refusal came in late and has to be seen
  if (!db.prepare("UPDATE crm_level_sends SET state='paused', pause_reason=? WHERE campaign_id=? AND level=? AND (state='sending' OR (state='paused' AND pause_reason IS NULL))").run(reason, campaign_id, level).changes && !auto) return;
  if (reason === 'template') db.prepare('UPDATE crm_messages SET tested_at=NULL WHERE campaign_id=?').run(campaign_id);   // a new test shows that Meta takes it again
  if (auto) return;
  const x = db.prepare('SELECT * FROM crm_level_sends WHERE campaign_id=? AND level=?').get(campaign_id, level);
  tell(db, x, `Sending ${labelOf(db, x)} was paused`, 'WhatsApp refused the messages. Open the campaign to see why.');
}
/** Stopped before the first message: as if it had never been pressed. */
function undo(db, x) {
  for (const t of ['crm_sends', 'crm_level_sends', 'crm_released']) db.prepare(`DELETE FROM ${t} WHERE campaign_id=? AND level=?`).run(x.campaign_id, x.level);
  db.prepare("UPDATE crm_levels SET status='next', released_at=NULL, released_by=NULL, file_rows=NULL, dropped=NULL, send_day=NULL WHERE campaign_id=? AND level=? AND status='sending'").run(x.campaign_id, x.level);
}
/** Levels with nobody left in line become "Sent". */
function finish(db) {
  let n = 0;
  for (const x of db.prepare(`SELECT * FROM crm_level_sends l WHERE state='sending' AND NOT EXISTS (SELECT 1 FROM crm_sends s WHERE s.campaign_id=l.campaign_id AND s.level=l.level AND s.status IN ('QUEUED','SENDING'))`).all()) {
    db.tx(() => {
      const got = db.prepare("SELECT 1 FROM crm_sends WHERE campaign_id=? AND level=? AND status<>'SKIPPED' LIMIT 1").get(x.campaign_id, x.level);
      if (!got) return undo(db, x);
      if (!db.prepare("UPDATE crm_level_sends SET state='done', finished_at=? WHERE campaign_id=? AND level=? AND state='sending'").run(nowIso(), x.campaign_id, x.level).changes) return;
      if (isAuto(db, x.campaign_id)) { n++; return; }
      const c = db.prepare("SELECT SUM(CASE WHEN status='SENT' THEN 1 ELSE 0 END) sent, SUM(CASE WHEN status IN ('FAILED','SKIPPED') THEN 1 ELSE 0 END) failed FROM crm_sends WHERE campaign_id=? AND level=?").get(x.campaign_id, x.level);
      db.prepare("UPDATE crm_levels SET status='sent', sent_by=?, sent_noted_at=? WHERE campaign_id=? AND level=? AND status='sending'").run(x.started_by, nowIso(), x.campaign_id, x.level);
      tell(db, x, `${labelOf(db, x)} is sent`, `Sent: ${Number(c.sent || 0)}. Not sent: ${Number(c.failed || 0)}.`);
      n++;
    });
  }
  return n;
}

async function minute(db, { fetchImpl = globalThis.fetch, env = process.env, at = new Date(), deadline = Date.now() + 20e3 } = {}) {
  const out = { sent: 0, failed: 0, finished: 0 };
  // a server that ended in the middle: what was handed over may have gone out, and nobody gets the same message twice; the rest goes back in line
  const old = new Date(at.getTime() - 3 * 60e3).toISOString();
  out.failed += db.prepare("UPDATE crm_sends SET status='FAILED', reason='unsure' WHERE status='SENDING' AND claim='out' AND tried_at<?").run(old).changes;
  db.prepare("UPDATE crm_sends SET status='QUEUED', claim=NULL, tries=tries-1, tried_at=NULL WHERE status='SENDING' AND COALESCE(claim,'')<>'out' AND tried_at<?").run(old);
  const s = settings(db), h = riyadhHour(at);
  const open = ready(db, env) && h >= s.from && h < s.to;
  if (open) { require('./crmauto').daily(db, { at }); require('./ratings').daily(db, { at }); }   // come-back messages and rating requests: today's people join the line
  if (open && db.prepare("SELECT 1 FROM crm_level_sends WHERE state='sending' LIMIT 1").get()) { newDates(db, s, at); await batch(db, s, envOf(env), { fetchImpl, at, deadline, out, on: () => ready(db, env) }); }
  out.finished = finish(db);
  return out;
}

/** Messages that wait longer than planned (paused, or the daily limit went to others) get a new last day, so nobody is offered something that is over. */
function newDates(db, s, at) {
  const today = C.riyadhDay(at.toISOString()), CM = require('./crmcampaigns');
  for (const x of db.prepare("SELECT * FROM crm_level_sends WHERE state='sending' AND words_day<?").all(today)) {
    const c = campOf(db, x.campaign_id), i = JSON.parse(c.file_vars || '[]').indexOf('valid_until');
    if (i < 0) continue;
    const left = Number(db.prepare("SELECT COUNT(*) n FROM crm_sends WHERE campaign_id=? AND level=? AND status='QUEUED'").get(x.campaign_id, x.level).n);
    if (!left) continue;
    const day = C.addDays(today, Math.ceil(left / s.daily) - 1), until = CM.wordsFor(db, c, ['valid_until'], day, x.lang === 'ar' ? 'ar' : 'en')()[0];
    db.tx(() => {
      if (!db.prepare("UPDATE crm_level_sends SET words_day=? WHERE campaign_id=? AND level=? AND words_day=?").run(day, x.campaign_id, x.level, x.words_day).changes) return;
      for (const r of db.prepare("SELECT DISTINCT vars FROM crm_sends WHERE campaign_id=? AND level=? AND status='QUEUED'").all(x.campaign_id, x.level)) {
        const v = JSON.parse(r.vars); v[i] = until;
        db.prepare("UPDATE crm_sends SET vars=? WHERE campaign_id=? AND level=? AND status='QUEUED' AND vars=?").run(JSON.stringify(v), x.campaign_id, x.level, r.vars);
      }
      tell(db, x, `${labelOf(db, x)}: the offer has a new last day`, `The messages went out later than planned, so those still waiting now say the offer is valid until ${C.validUntil(day).date}. Check the last day of the code in LazyWait.`);
    });
  }
}

async function batch(db, s, e, { fetchImpl, at, deadline, out, on }) {
  const t = at.toISOString(), mark = crypto.randomBytes(8).toString('hex');
  // What is left of the day and the messages it is used for are settled in one transaction, and transactions run one after the other
  // (on Postgres too, see db.tx): two servers never send to the same person, nor use the same part of the daily limit twice.
  const took = db.tx(() => {
    const room = Math.min(BATCH, s.daily - used(db, at));
    return room <= 0 ? 0 : db.prepare(`UPDATE crm_sends SET status='SENDING', claim=?, tried_at=?, tries=tries+1 WHERE status='QUEUED' AND id IN (SELECT q.id FROM crm_sends q JOIN crm_level_sends l ON l.campaign_id=q.campaign_id AND l.level=q.level
      WHERE q.status='QUEUED' AND l.state='sending' AND (q.next_try_at IS NULL OR q.next_try_at<=?) ORDER BY q.id LIMIT ${Number(room)})`).run(mark, t, t).changes;
  });
  if (!took) return;
  const rows = db.prepare(`SELECT q.id, q.campaign_id, q.level, q.phone_hash, q.vars, q.tries, l.template, l.lang, p.phone_enc FROM crm_sends q
    JOIN crm_level_sends l ON l.campaign_id=q.campaign_id AND l.level=q.level JOIN crm_phones p ON p.phone_hash=q.phone_hash WHERE q.claim=? AND q.status='SENDING' ORDER BY q.id`).all(mark);
  if (!rows.length) return;
  const keys = C.keysFromEnv(), stopped = new Set(), of = (r) => `${r.campaign_id}:${r.level}`;
  for (const k of new Set(rows.map(of))) { const [cid, l] = k.split(':').map(Number); firstOut(db, cid, l, C.riyadhDay(t)); }
  const back = db.prepare("UPDATE crm_sends SET status='QUEUED', claim=NULL, tries=tries-1, tried_at=NULL WHERE id=? AND status='SENDING'");
  const set = db.prepare("UPDATE crm_sends SET status=?, reason=?, wamid=?, sent_at=?, next_try_at=? WHERE id=? AND status='SENDING'");
  // Handing one over is a single step that looks at everything as it is now: still ours, the level not paused, the customer not opted out.
  const hand = db.prepare(`UPDATE crm_sends SET claim='out' WHERE id=? AND status='SENDING' AND claim=? AND EXISTS (SELECT 1 FROM crm_level_sends l WHERE l.campaign_id=crm_sends.campaign_id AND l.level=crm_sends.level AND l.state='sending')
    AND NOT EXISTS (SELECT 1 FROM crm_phones p WHERE p.phone_hash=crm_sends.phone_hash AND p.opted_out_at IS NOT NULL)`);
  const optedOut = db.prepare('SELECT 1 FROM crm_phones WHERE phone_hash=? AND opted_out_at IS NOT NULL');
  const one = async (r) => {
    if (stopped.has(of(r)) || Date.now() > deadline || !on()) { back.run(r.id); return; }
    if (!hand.run(r.id, mark).changes) { if (optedOut.get(r.phone_hash)) set.run('SKIPPED', 'opted_out', null, null, null, r.id); else back.run(r.id); return; }   // stopped meanwhile: it is no longer SENDING, and neither line touches it
    const to = C.fileForm(C.decryptPhone(keys, r.phone_enc));
    const x = await WA.internal.post(fetchImpl, e, e.from, body(r, to, JSON.parse(r.vars || '[]')));
    if (x.ok) { set.run('SENT', null, x.wamid, nowIso(), null, r.id); out.sent++; return; }
    // no answer at all: it may have gone out, so it is not tried again
    const why = x.lost ? 'unsure' : x.code != null ? reasonOf(x.code) : x.retry ? 'busy' : 'other';
    if (PAUSE.includes(why)) { back.run(r.id); if (!stopped.has(of(r))) { stopped.add(of(r)); pause(db, r.campaign_id, r.level, why); } return; }
    if (why === 'busy' && r.tries < TRIES) { set.run('QUEUED', null, null, null, new Date(at.getTime() + r.tries * r.tries * 5 * 60e3).toISOString(), r.id); return; }
    set.run('FAILED', why, null, null, null, r.id); out.failed++;
    if (why === 'stopped') optOut(db, r.phone_hash, 'Switched offers off in WhatsApp');
  };
  const line = [...rows];
  await Promise.all(Array.from({ length: AT_ONCE }, async () => { while (line.length) await one(line.shift()); }));
}
/** The level's send day is the day its first message really went out. */
function firstOut(db, cid, level, day) {
  if (db.prepare("SELECT 1 FROM crm_sends WHERE campaign_id=? AND level=? AND status IN ('SENT','FAILED') LIMIT 1").get(cid, level)) return;
  db.prepare('UPDATE crm_levels SET send_day=? WHERE campaign_id=? AND level=? AND send_day<>?').run(day, cid, level, day);
}

/* ---------- what Meta tells us later ---------- */
/** A delivery report for one of our campaign messages. Returns 1 when it was ours. */
function report(db, st) {
  const r = db.prepare('SELECT id, campaign_id, level, phone_hash, delivery FROM crm_sends WHERE wamid=?').get(String(st.id).slice(0, 200));
  if (!r) return 0;
  if (st.status === 'failed') {
    const why = reasonOf(st.errors?.[0]?.code);
    db.prepare("UPDATE crm_sends SET status='FAILED', reason=?, delivery='failed' WHERE id=?").run(why, r.id);
    if (why === 'stopped') optOut(db, r.phone_hash, 'Switched offers off in WhatsApp');
    if (PAUSE.includes(why)) pause(db, r.campaign_id, r.level, why);
    return 1;
  }
  const rank = { sent: 1, delivered: 2, read: 3 };
  if ((rank[st.status] || 0) > (rank[r.delivery] || 0)) db.prepare('UPDATE crm_sends SET delivery=? WHERE id=?').run(st.status, r.id);
  return 1;
}
/** A customer answered one of our campaign messages. */
const answered = (db, wamid) => (wamid ? db.prepare('UPDATE crm_sends SET replied_at=? WHERE wamid=? AND replied_at IS NULL').run(nowIso(), wamid).changes : 0);

const plain = (s) => String(s || '').toLowerCase().replace(/[\u064B-\u065F\u0640]/g, '').replace(/[أإآ]/g, 'ا').replace(/[.!,،؛:"'«»()\s]+/g, ' ').trim();
const STOP = new Set(['stop', 'stop all', 'stop promotions', 'unsubscribe', 'opt out', 'ايقاف', 'ايقاف الرسائل', 'اوقف', 'اوقفوا الرسائل', 'الغاء الاشتراك', 'ايقاف العروض'].map(plain));
/** "Stop" (and nothing else) from a customer: opted out for good. True when it was that. */
function stopWord(db, from, text) {
  if (!STOP.has(plain(text)) || !C.keysConfigured()) return false;
  const n = C.normalizePhone(from);
  if (n.kind !== 'mobile') return false;
  const keys = C.keysFromEnv(), h = C.phoneHash(keys, n.e164), t = nowIso();
  db.prepare('INSERT INTO crm_phones (phone_hash, phone_enc, first_seen) VALUES (?,?,?) ON CONFLICT(phone_hash) DO NOTHING').run(h, C.encryptPhone(keys, n.e164), t);
  optOut(db, h, 'Wrote stop on WhatsApp');
  return true;
}

/* ---------- for the campaign page ---------- */
/** Per level: how far it is, and why some did not get it. Counts only, never who. */
/** People in line outside the hours: the day the next messages go out. Inside the hours: whether the 24-hour limit holds them back. */
function next(db, at = new Date()) {
  const s = settings(db), h = riyadhHour(at), next_day = h >= s.from && h < s.to ? null : firstDay(s, at);
  return { next_day, full: !next_day && used(db, at) >= s.daily };
}
function progress(db, campaign_id, at = new Date()) {
  const out = new Map(), { next_day, full } = next(db, at);
  for (const x of db.prepare('SELECT l.*, u.name started_name FROM crm_level_sends l LEFT JOIN users u ON u.id=l.started_by WHERE campaign_id=?').all(campaign_id)) out.set(x.level, { state: x.state, pause_reason: x.pause_reason, started_at: x.started_at, finished_at: x.finished_at, started_by: x.started_name, next_day, full, total: 0, waiting: 0, sent: 0, delivered: 0, read: 0, replied: 0, failed: 0, skipped: 0, reasons: [] });
  if (!out.size) return out;
  for (const r of db.prepare(`SELECT level, status, delivery, reason, COUNT(*) n, SUM(CASE WHEN replied_at IS NOT NULL THEN 1 ELSE 0 END) replied FROM crm_sends WHERE campaign_id=? GROUP BY level, status, delivery, reason`).all(campaign_id)) {
    const o = out.get(r.level), n = Number(r.n);
    if (!o) continue;
    o.total += n; o.replied += Number(r.replied || 0);
    if (['QUEUED', 'SENDING'].includes(r.status)) o.waiting += n;
    if (r.status === 'SENT') { o.sent += n; if (['delivered', 'read'].includes(r.delivery)) o.delivered += n; if (r.delivery === 'read') o.read += n; }
    if (r.status === 'FAILED') o.failed += n;
    if (r.status === 'SKIPPED') o.skipped += n;
    if (r.reason && ['FAILED', 'SKIPPED'].includes(r.status)) { const y = o.reasons.find((z) => z.reason === r.reason); if (y) y.n += n; else o.reasons.push({ reason: r.reason, n }); }
  }
  for (const o of out.values()) o.reasons.sort((a, b) => b.n - a.n);
  return out;
}

module.exports = { settings, missing, ready, info, saveSettings, messageOf, saveMessage, sendTest, start, control, finish, minute, next, report, answered, stopWord, progress, internal: { NOT_OUT, reasonOf, plain, used } };
