'use strict';
// Call Centre: who is calling, their last orders, orders taken on the phone, and missed calls to ring back.
//
//   the phone system   sends each call to receive() (Yeastar P-Series: its "Webhook Event Push", signed with a secret). Until it is
//                      connected, or when it misses one, a call is written down by hand.
//   the call centre    (CALL_CENTER, and the administrator) sees who is calling, takes the order and rings back missed calls.
//   the branch         sees the phone orders sent to it and types each one into its till, or says it cannot make it. The sale
//                      itself is made on the till: an order here is never counted as a sale.
//   the CFO            sees the results only, without numbers or names.
//
// Numbers are kept encrypted under the customer key the rest of the ERP uses (crmcore.js), and a branch stops seeing a
// customer's number the day after the order.
const crypto = require('node:crypto');
const S = require('./services');
const N = require('./notify');
const C = require('./crmcore');
const { AppError, bad, notFound, conflict, now, audit } = S;

const AGENT = 'CALL_CENTER', ADM = 'ADMIN', CFO = 'CFO', BR = 'BRANCH';
const TAKERS = [AGENT, ADM], RESULTS = [ADM, CFO];
const RING_STALE_MIN = 15;       // a call that has been "ringing" this long has ended without the phone system saying so
const TALK_STALE_MIN = 180;
const JUST_ENDED_MIN = 10;       // a number typed this soon after a call from it means that call
const LATE_MIN = 5;              // a branch that has not answered a phone order after this long is reminded once
const BRANCH_DAYS = 7;           // a branch sees the phone orders of the last week
const MAX_DAYS = 92, MAX_LIST = 500, MAX_LINES = 60, MAX_QTY = 99;
const MAX_FEE_H = 1000_00;

const must = (u, roles, what) => { if (!u || !roles.includes(u.role)) throw new AppError(403, what); };
const taker = (u) => must(u, TAKERS, 'Only the call centre and the administrator can do this');
const lastId = (r) => Number(r.lastInsertRowid);
const riyadh = (iso) => new Date(Date.parse(iso) + 3 * 3600e3).toISOString();
const dayOf = (iso) => riyadh(iso).slice(0, 10);
const dayStart = (d) => new Date(Date.parse(`${d}T00:00:00Z`) - 3 * 3600e3).toISOString();
const minutes = (a, b) => Math.max(0, Math.round((Date.parse(b) - Date.parse(a)) / 60e3));
function text(v, field, max, required = false) {
  if (v != null && typeof v !== 'string' && typeof v !== 'number') throw bad(`Invalid ${field}`);
  const s = String(v ?? '').replace(/\r\n?/g, '\n').trim();
  if (!s) { if (required) throw bad(`${field} is required`); return null; }
  if (s.length > max) throw bad(`${field} is too long (at most ${max} characters)`);
  return s;
}
function range(q = {}) {
  const today = S.today(), to = q.to ? S.reqDate(q.to) : today, from = q.from ? S.reqDate(q.from) : S.addDays(to, -6);
  if (from > to) throw bad('The first day must be before the last');
  if (S.addDays(from, MAX_DAYS - 1) < to) throw bad(`Choose at most ${MAX_DAYS} days`);
  return { from, to, a: dayStart(from), z: dayStart(S.addDays(to, 1)) };
}

// ───────────────────────── numbers ─────────────────────────
function keysOf() {
  if (!C.keysConfigured()) throw new AppError(503, 'The keys that protect customer numbers are not set on the server yet (CUSTOMER_KEY_SECRET and CRM_PHONE_ENC_KEY)');
  return C.keysFromEnv();
}
/** What was dialled or shown → the number to keep, or null for a hidden number or an extension inside the company. */
function readNumber(raw) {
  const s = String(raw ?? '').replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[۰-۹]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d));
  const t = /<([^>]*)>/.exec(s)?.[1] ?? s, d = t.replace(/\D/g, '');                   // "Name<0551234567>"
  const sa = (/^\s*\+/.test(t) ? /^9660?(5\d{8}|1[1-7]\d{7})$/ : /^(?:\d?(?:00)?9660?|\d?0|)(5\d{8}|1[1-7]\d{7})$/).exec(d);              // a mobile or a landline, also behind the digit that gives an outside line
  if (sa) return `+966${sa[1]}`;
  const abroad = /^\s*(\+|00)/.test(t), n = abroad ? d.replace(/^00/, '') : d;
  return n.length >= 7 && n.length <= 15 ? (abroad ? '+' : '') + n : null;
}
const keyOf = (keys, number) => C.phoneHash(keys, number) || crypto.createHmac('sha256', keys.hash).update(`cc:${number.replace(/\D/g, '')}`).digest('hex').slice(0, 12);
/** As people here write it: 05XXXXXXXX, 011XXXXXXX. */
const show = (number) => String(number || '').replace(/^\+966/, '0');
function reveal(keys, enc) { try { return enc ? show(C.decryptPhone(keys, enc)) : null; } catch { return null; } }
const masked = (phone) => (phone ? `••••••• ${phone.slice(-3)}` : null);
/** While an administrator views as somebody else, customers' numbers stay masked and their addresses are left out, wherever they sit in the answer. */
function forView(x) {
  if (Array.isArray(x)) return x.map(forView);
  if (!x || typeof x !== 'object') return x;
  return Object.fromEntries(Object.entries(x).map(([k, v]) => [k, k === 'phone' ? (String(v || '').startsWith('•') ? v : masked(v)) : k === 'address' ? null : forView(v)]));
}
function typedNumber(raw) {
  const n = readNumber(raw);
  if (!n) throw bad('Type the customer’s phone number, for example 05XXXXXXXX');
  return n;
}

// ───────────────────────── settings ─────────────────────────
const meta = (db, key) => { try { return JSON.parse(db.prepare('SELECT value FROM app_meta WHERE key=?').get(key)?.value || 'null'); } catch { return null; } };
const setMeta = (db, key, v) => db.prepare('INSERT INTO app_meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run(key, JSON.stringify(v));
const deliveryFee = (db) => Number(meta(db, 'calls.settings')?.delivery_fee_h || 0);
const secretOf = (env = process.env) => env.YEASTAR_WEBHOOK_SECRET || '';

function settings(db, user) {
  must(user, [ADM], 'Only the administrator can do this');
  return { delivery_fee_h: deliveryFee(db), keys: C.keysConfigured(), phone_system: { secret: !!secretOf(), path: '/api/calls/webhook', last_event: meta(db, 'calls.last_event') },
    extensions: db.prepare(`SELECT x.id, x.ext, x.name, x.user_id, x.branch_id, x.active, u.name user_name, b.branch_name FROM cc_extensions x
      LEFT JOIN users u ON u.id=x.user_id LEFT JOIN branches b ON b.id=x.branch_id ORDER BY x.active DESC, x.ext`).all().map((x) => ({ ...x, active: !!x.active })),
    // who has a phone already stays in the list, also after leaving, so editing the extension does not empty it
    users: db.prepare(`SELECT id, name, role FROM users WHERE (active=1 AND role IN ('${AGENT}','${ADM}')) OR id IN (SELECT user_id FROM cc_extensions WHERE user_id IS NOT NULL) ORDER BY name`).all(),
    branches: db.prepare('SELECT id, branch_name FROM branches WHERE active=1 OR id IN (SELECT branch_id FROM cc_extensions WHERE branch_id IS NOT NULL) ORDER BY branch_name').all() };
}
const branches = (db) => db.prepare('SELECT id, branch_name FROM branches WHERE active=1 ORDER BY branch_name').all();
function saveSettings(db, user, b = {}) {
  must(user, [ADM], 'Only the administrator can do this');
  const h = S.money(b.delivery_fee, 'delivery fee') ?? 0;
  if (h > MAX_FEE_H) throw bad('The delivery fee is too high');
  db.tx(() => { setMeta(db, 'calls.settings', { delivery_fee_h: h }); audit(db, user, 'UPDATE', 'cc_settings', null, `Phone orders: delivery fee ${(h / 100).toFixed(2)} SAR`); });
  return settings(db, user);
}
function saveExtension(db, user, xid, b = {}) {
  must(user, [ADM], 'Only the administrator can do this');
  const ext = String(b.ext ?? '').trim();
  if (!/^\d{1,8}$/.test(ext)) throw bad('The extension is a number of up to 8 digits');
  const name = text(b.name, 'Name', 60, true), uid = b.user_id ? S.id(b.user_id, 'person') : null, bid = b.branch_id ? S.id(b.branch_id, 'branch') : null;
  if (uid && bid) throw bad('An extension is a person’s or a branch’s, not both');
  return db.tx(() => {
    const was = xid ? db.prepare('SELECT user_id, branch_id FROM cc_extensions WHERE id=?').get(S.id(xid)) : null;
    if (uid && uid !== was?.user_id && !db.prepare(`SELECT 1 FROM users WHERE id=? AND active=1 AND role IN ('${AGENT}','${ADM}')`).get(uid)) throw bad('Choose the person from the list');
    if (bid && bid !== was?.branch_id && !db.prepare('SELECT 1 FROM branches WHERE id=? AND active=1').get(bid)) throw bad('Choose the branch');
    const same = db.prepare('SELECT id FROM cc_extensions WHERE ext=?').get(ext);
    if (same && same.id !== Number(xid)) throw conflict('This extension is already in the list');
    const on = b.active === false ? 0 : 1, t = now();
    if (xid) {
      if (!db.prepare('UPDATE cc_extensions SET ext=?, name=?, user_id=?, branch_id=?, active=?, updated_by=?, updated_at=? WHERE id=?').run(ext, name, uid, bid, on, user.id, t, S.id(xid)).changes) throw notFound('Extension not found');
    } else db.prepare('INSERT INTO cc_extensions (ext, name, user_id, branch_id, active, updated_by, updated_at) VALUES (?,?,?,?,1,?,?)').run(ext, name, uid, bid, user.id, t);
    audit(db, user, 'UPDATE', 'cc_extensions', xid ? Number(xid) : null, `Phone extension ${ext} (${name})${on ? '' : ' switched off'}`);
    return settings(db, user);
  });
}

// ───────────────────────── calls ─────────────────────────
const extOf = (db, ext) => (ext ? db.prepare('SELECT user_id, branch_id FROM cc_extensions WHERE ext=? AND active=1').get(ext) : null) || { user_id: null, branch_id: null };
/** A conversation with somebody settles every missed call of theirs from before it. weRang: we called them, so it counts as rung back. */
function settleMissed(db, key, userId, at, weRang) {
  if (!key) return 0;
  return db.prepare("UPDATE cc_calls SET back_state=?, back_by=?, back_at=?, back_note=NULL WHERE customer_key=? AND back_state='OPEN' AND started_at<=?").run(weRang ? 'DONE' : 'SPOKE', userId, at, key, at).changes;
}
/** After a missed call: it waits to be rung back, unless they have been spoken to since. A hidden number cannot be rung back. */
const missedState = (db, key, at) => (key && !db.prepare("SELECT 1 FROM cc_calls WHERE customer_key=? AND state='ANSWERED' AND started_at>=?").get(key, at) ? 'OPEN' : null);

/** What the phone system sends. Only calls signed with the webhook's secret are read (Yeastar: X-Signature). */
function receive(db, raw, signature, env = process.env) {
  const secret = secretOf(env);
  if (!secret) throw new AppError(403, 'Not allowed');
  const want = crypto.createHmac('sha256', secret).update(raw).digest('base64'), got = String(signature || '');
  if (got.length !== want.length || !crypto.timingSafeEqual(Buffer.from(got), Buffer.from(want))) throw new AppError(403, 'Not allowed');
  let d;
  try { d = JSON.parse(raw.toString('utf8')); } catch { throw bad('Invalid data'); }
  let msg = d?.msg;
  if (typeof msg === 'string') { try { msg = JSON.parse(msg); } catch { msg = null; } }   // some versions send the list as text
  const list = (Array.isArray(msg) ? msg : msg ? [msg] : []).filter((m) => m && typeof m === 'object').slice(0, 100), type = Number(d?.type);
  return db.tx(() => {
    setMeta(db, 'calls.last_event', now());
    if (!list.length || ![30011, 30012].includes(type)) return { ok: true, calls: 0 };
    const keys = keysOf();
    let n = 0;
    for (const m of list) n += (type === 30011 ? stateChanged : callEnded)(db, keys, m) ? 1 : 0;
    return { ok: true, calls: n };
  });
}
const callId = (m) => (typeof m.call_id === 'string' || typeof m.call_id === 'number' ? String(m.call_id).slice(0, 100) : null);
const short = (v, n = 60) => (v == null || v === '' ? null : String(v).slice(0, n));
const who = (keys, number) => (number ? [keyOf(keys, number), C.encryptPhone(keys, number)] : [null, null]);

/** 30011: a call rings, is taken, moves. Its end comes with 30012, so a late report of this kind never reopens an ended call. */
function stateChanged(db, keys, m) {
  const id = callId(m), members = Array.isArray(m.members) ? m.members : [];
  if (!id) return false;
  const outside = members.map((x) => (x?.inbound ? ['IN', x.inbound] : x?.outbound ? ['OUT', x.outbound] : null)).find(Boolean);
  const phones = members.map((x) => x?.extension).filter((x) => x && x.number != null);
  const up = (x) => ['ANSWER', 'ANSWERED', 'HOLD'].includes(String(x?.member_status || '').toUpperCase());
  const taken = phones.find(up), ext = short((taken || phones[0])?.number, 20);
  const ringing = phones.length ? `,${phones.map((x) => short(x.number, 20)).slice(0, 50).join(',')},` : null;
  let c = db.prepare('SELECT id, state, direction, ended_at, ext FROM cc_calls WHERE pbx_id=?').get(id);
  if (!c && !outside) return false;                                   // between two extensions of the company
  const t = now(), dir = c?.direction || outside[0];
  // the caller hears an answer from the menu or the queue too: an incoming call is taken only when one of our phones took it
  const talking = dir === 'IN' ? !!taken : up(outside?.[1]);
  if (!c) {
    const [key, enc] = who(keys, readNumber(dir === 'IN' ? outside[1].from : outside[1].to)), x = extOf(db, ext);
    db.prepare(`INSERT INTO cc_calls (pbx_id, direction, customer_key, phone_enc, line, ext, ringing, user_id, branch_id, state, started_at, answered_at, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`)
      .run(id, dir, key, enc, short(dir === 'IN' ? outside[1].to || outside[1].trunk_name : outside[1].trunk_name), ext, ringing ?? '', x.user_id, x.branch_id, talking ? 'TALKING' : 'RINGING', t, talking ? t : null, t);
    return true;
  }
  if (c.ended_at) return false;
  if (ringing) db.prepare('UPDATE cc_calls SET ringing=? WHERE id=?').run(ringing, c.id);
  if (ext && (taken || !c.ext) && ext !== c.ext) { const x = extOf(db, ext); db.prepare('UPDATE cc_calls SET ext=?, user_id=?, branch_id=? WHERE id=?').run(ext, x.user_id, x.branch_id, c.id); }
  if (talking && c.state === 'RINGING') db.prepare("UPDATE cc_calls SET state='TALKING', answered_at=? WHERE id=?").run(t, c.id);
  return true;
}
/** 30012: a call has ended. One call that rang several phones may be reported more than once: having been taken wins. */
function callEnded(db, keys, m) {
  const id = callId(m), kind = String(m.type || '').toLowerCase();
  if (!id || !['inbound', 'outbound'].includes(kind)) return false;
  const dir = kind === 'inbound' ? 'IN' : 'OUT', talk = Math.max(0, Math.min(86400, Math.round(Number(m.talk_duration) || 0))), all = Math.max(talk, Math.min(86400, Math.round(Number(m.call_duration) || 0)));
  const c = db.prepare('SELECT * FROM cc_calls WHERE pbx_id=?').get(id), t = now();
  const inside = String((dir === 'IN' ? m.call_to : m.call_from) ?? ''), ext = short((/<([^>]*)>/.exec(inside)?.[1] ?? inside).replace(/\D/g, ''), 20), x = extOf(db, ext);
  // a caller who only heard the menu or the queue was followed the whole time without one of our phones taking the call
  const onlyMenu = dir === 'IN' && c?.ringing != null && !c.answered_at && !(ext && (c.ringing.includes(`,${ext},`) || db.prepare('SELECT 1 FROM cc_extensions WHERE ext=?').get(ext)));
  const state = String(m.status || '').toUpperCase() === 'ANSWERED' && talk > 0 && !onlyMenu ? 'ANSWERED' : dir === 'IN' ? 'MISSED' : 'NO_ANSWER';
  // the phone system gives its own clock's time, which is Riyadh's; a time it cannot have been is not believed
  const said = Date.parse(`${String(m.time_start || '').trim().replace(/\//g, '-').replace(' ', 'T')}+03:00`);
  const started = c?.started_at || (Number.isFinite(said) && Math.abs(Date.now() - said) < 7 * 864e5 ? new Date(said).toISOString() : new Date(Date.now() - all * 1e3).toISOString());
  if (c?.state === 'ANSWERED' && c.ended_at) { if (talk > c.talk_s) db.prepare('UPDATE cc_calls SET talk_s=? WHERE id=?').run(talk, c.id); return true; }
  const ended = new Date(Math.min(Date.now(), Date.parse(started) + all * 1e3)).toISOString();
  let cid = c?.id, key = c?.customer_key ?? null;
  if (!c) {
    const [k, enc] = who(keys, readNumber(dir === 'IN' ? m.call_from : m.call_to)); key = k;
    cid = lastId(db.prepare(`INSERT INTO cc_calls (pbx_id, direction, customer_key, phone_enc, line, ext, user_id, branch_id, state, started_at, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)`)
      .run(id, dir, key, enc, short(m.did_name || m.did_number || m.src_trunk_name || m.dst_trunk_name), ext, x.user_id, x.branch_id, state, started, t));
  } else if (x.user_id || x.branch_id) db.prepare('UPDATE cc_calls SET ext=?, user_id=?, branch_id=? WHERE id=?').run(ext, x.user_id, x.branch_id, cid);
  db.prepare('UPDATE cc_calls SET state=?, ended_at=?, talk_s=?, answered_at=COALESCE(answered_at, ?), back_state=? WHERE id=?')
    .run(state, ended, talk, state === 'ANSWERED' ? new Date(Date.parse(ended) - talk * 1e3).toISOString() : null, state === 'MISSED' ? (c?.back_state || missedState(db, key, started)) : null, cid);
  if (state === 'ANSWERED') settleMissed(db, key, db.prepare('SELECT user_id FROM cc_calls WHERE id=?').get(cid).user_id, ended, dir === 'OUT');
  return true;
}

/** A call written down by hand: the phone system is not connected, or the call came another way (a personal phone, WhatsApp). */
function addCall(db, user, b = {}) {
  taker(user);
  const keys = keysOf(), number = typedNumber(b.phone), dir = b.direction === 'OUT' ? 'OUT' : 'IN', taken = b.answered !== false;
  const note = text(b.note, 'The note', 500);
  return db.tx(() => {
    const [key, enc] = who(keys, number), t = now(), state = taken ? 'ANSWERED' : dir === 'IN' ? 'MISSED' : 'NO_ANSWER';
    const cid = lastId(db.prepare(`INSERT INTO cc_calls (direction, customer_key, phone_enc, user_id, state, started_at, answered_at, ended_at, by_hand, note, back_state, created_at) VALUES (?,?,?,?,?,?,?,?,1,?,?,?)`)
      .run(dir, key, enc, dir === 'IN' && !taken ? null : user.id, state, t, taken ? t : null, t, note, state === 'MISSED' ? 'OPEN' : null, t));
    if (taken) settleMissed(db, key, user.id, t, dir === 'OUT');
    return { id: cid };
  });
}

/** What a call was about, written on the call itself, so it is not counted twice. */
function noteCall(db, user, cid, b = {}) {
  taker(user);
  const note = text(b.note, 'The note', 500);
  if (!db.prepare('UPDATE cc_calls SET note=? WHERE id=?').run(note, S.id(cid, 'call')).changes) throw notFound('Call not found');
  return { ok: true };
}

const CALL = `SELECT c.*, u.name user_name, b.branch_name, p.name customer_name, bu.name back_by_name FROM cc_calls c LEFT JOIN users u ON u.id=c.user_id
  LEFT JOIN branches b ON b.id=c.branch_id LEFT JOIN cc_people p ON p.customer_key=c.customer_key LEFT JOIN users bu ON bu.id=c.back_by`;
const callRow = (keys, c) => ({ id: c.id, direction: c.direction, state: c.state, phone: reveal(keys, c.phone_enc), customer_name: c.customer_name, line: c.line, ext: c.ext, user_name: c.user_name, branch_name: c.branch_name,
  started_at: c.started_at, ended_at: c.ended_at, talk_s: c.talk_s, by_hand: !!c.by_hand, note: c.note, back_state: c.back_state, back_by_name: c.back_by_name, back_at: c.back_at, back_note: c.back_note });

/** The first tab: the calls going on now, who waits to be rung back, and the phone orders that need somebody. */
function live(db, user) {
  taker(user);
  const ready = C.keysConfigured(), t = Date.now(), open = missedPeople(db);
  const today = dayStart(S.today()), exts = db.prepare('SELECT ext FROM cc_extensions WHERE user_id=? AND active=1 ORDER BY id').all(user.id).map((x) => x.ext);
  const mine = (c) => c.user_id === user.id || (c.state === 'RINGING' && exts.some((x) => String(c.ringing || '').includes(`,${x},`)));
  const calls = ready ? db.prepare(`${CALL} WHERE (c.state='RINGING' AND c.started_at>=?) OR (c.state='TALKING' AND c.started_at>=?) ORDER BY c.id DESC LIMIT 50`)
    .all(new Date(t - RING_STALE_MIN * 60e3).toISOString(), new Date(t - TALK_STALE_MIN * 60e3).toISOString()).map((c) => ({ ...callRow(C.keysFromEnv(), c), mine: mine(c) })) : [];
  const n = (sql, ...a) => Number(db.prepare(sql).get(...a).n);
  return { ready, connected: !!meta(db, 'calls.last_event'), my_ext: exts[0] || null,
    calls: calls.sort((a, b) => Number(b.mine) - Number(a.mine) || (a.state === b.state ? b.id - a.id : a.state === 'RINGING' ? -1 : 1)),
    missed: open.length, missed_wait_min: open.length ? minutes(open.reduce((a, x) => (x.first_at < a ? x.first_at : a), open[0].first_at), now()) : 0,
    calls_today: n("SELECT COUNT(*) n FROM cc_calls WHERE direction='IN' AND started_at>=?", today), orders_today: n("SELECT COUNT(*) n FROM cc_orders WHERE status IN ('NEW','IN_TILL') AND created_at>=?", today),
    late_min: LATE_MIN, orders: ready ? withLines(db, db.prepare(`${ORDER} WHERE o.status IN ('REFUSED','NEW') ORDER BY CASE o.status WHEN 'REFUSED' THEN 0 ELSE 1 END, o.sent_at, o.id LIMIT 100`).all(), C.keysFromEnv()) : [] };
}

/** One row per caller who is still to be rung back, however often they tried; who has waited longest comes first. */
function missedPeople(db) {
  const by = new Map();
  for (const c of db.prepare(`${CALL} WHERE c.back_state='OPEN' ORDER BY c.started_at DESC, c.id DESC LIMIT 2000`).all()) {
    const g = by.get(c.customer_key);
    if (g) { g.times++; g.first_at = c.started_at; } else by.set(c.customer_key, { c, id: c.id, times: 1, last_at: c.started_at, first_at: c.started_at });
  }
  return [...by.values()].sort((a, b) => (a.first_at < b.first_at ? -1 : a.first_at > b.first_at ? 1 : a.id - b.id));
}
function missed(db, user) {
  taker(user);
  const keys = keysOf(), since = dayStart(S.addDays(S.today(), -6));
  return { people: missedPeople(db).map(({ c, ...g }) => ({ ...g, phone: reveal(keys, c.phone_enc), customer_name: c.customer_name, line: c.line, branch_name: c.branch_name, note: c.note })),
    done: db.prepare(`${CALL} WHERE c.back_state IN ('DONE','SPOKE','SKIPPED') AND c.back_at>=? ORDER BY c.back_at DESC, c.id DESC LIMIT 100`).all(since).map((c) => callRow(keys, c)),
    hidden_week: Number(db.prepare("SELECT COUNT(*) n FROM cc_calls WHERE state='MISSED' AND customer_key IS NULL AND started_at>=?").get(since).n) };
}
/** Rung back, or left with a reason. It covers every missed call of the same number. */
function ringBack(db, user, cid, b = {}) {
  taker(user);
  const done = b.result !== 'SKIPPED', note = text(b.note, 'The reason', 300, !done);
  return db.tx(() => {
    const c = db.prepare('SELECT id, customer_key, back_state FROM cc_calls WHERE id=?').get(S.id(cid, 'call'));
    if (!c) throw notFound('Call not found');
    if (c.back_state !== 'OPEN') throw conflict('This caller has already been taken care of');
    const n = db.prepare("UPDATE cc_calls SET back_state=?, back_by=?, back_at=?, back_note=? WHERE customer_key=? AND back_state='OPEN'").run(done ? 'DONE' : 'SKIPPED', user.id, now(), note, c.customer_key).changes;
    return { ok: true, calls: Number(n) };
  });
}
function callLog(db, user, q = {}) {
  taker(user);
  const keys = keysOf(), r = range(q), where = [], args = [r.a, r.z];
  if (['ANSWERED', 'MISSED', 'NO_ANSWER'].includes(q.state)) { where.push('c.state=?'); args.push(q.state); }
  const rows = db.prepare(`${CALL} WHERE c.started_at>=? AND c.started_at<?${where.map((w) => ` AND ${w}`).join('')} ORDER BY c.started_at DESC, c.id DESC LIMIT ${MAX_LIST + 1}`).all(...args);
  return { from: r.from, to: r.to, more: rows.length > MAX_LIST, max: MAX_LIST, calls: rows.slice(0, MAX_LIST).map((c) => callRow(keys, c)) };
}

// ───────────────────────── the caller ─────────────────────────
/** Everything that helps with a caller: name and note, addresses, their last phone orders and till orders, their last calls. */
function caller(db, user, b = {}) {
  taker(user);
  const keys = keysOf();
  let number, call = null;
  if (b.call_id) {
    call = db.prepare('SELECT id, phone_enc, state, note FROM cc_calls WHERE id=?').get(S.id(b.call_id, 'call'));
    if (!call) throw notFound('Call not found');
    if (!call.phone_enc) throw bad('This caller hides their number. Ask for it and type it.');
    number = C.decryptPhone(keys, call.phone_enc);
  } else number = typedNumber(b.phone);
  const key = keyOf(keys, number);
  // the number was typed, but the phone system knows the call: it is this one, now or just ended
  if (!call) call = db.prepare("SELECT id, phone_enc, state, note FROM cc_calls WHERE customer_key=? AND pbx_id IS NOT NULL AND ((state IN ('RINGING','TALKING') AND started_at>=?) OR (state='ANSWERED' AND ended_at>=?)) ORDER BY id DESC LIMIT 1")
    .get(key, new Date(Date.now() - TALK_STALE_MIN * 60e3).toISOString(), new Date(Date.now() - JUST_ENDED_MIN * 60e3).toISOString()) || null;
  const p = db.prepare('SELECT id, name, note FROM cc_people WHERE customer_key=?').get(key);
  // a number many people order from (a branch's, a delivery company's) says nothing about this caller
  const shared = require('./lwstore').DUMMY_CUSTOMER_KEYS.includes(key) || !!db.prepare('SELECT 1 FROM crm_shared WHERE phone_hash=?').get(key) || !!db.prepare('SELECT 1 FROM crm_phones WHERE phone_hash=? AND shared_manual=1').get(key);
  const c = shared ? null : db.prepare('SELECT orders, last_day, stage, favourite_item FROM crm_customers WHERE phone_hash=?').get(key);
  const fav = c?.favourite_item ? db.prepare('SELECT name_en, name_ar FROM lw_menu_items WHERE menu_item_id=?').get(c.favourite_item) : null;
  const till = shared ? [] : db.prepare(`SELECT o.order_ref, o.created_utc, o.total_h, o.order_type_class, o.channel, o.status, b.name_en branch_en, b.name_ar branch_ar FROM lw_orders o LEFT JOIN lw_branches b ON b.lw_id=o.lw_branch
      WHERE o.customer_key=? AND o.status IN ('PAID','REFUND') ORDER BY o.created_utc DESC LIMIT 5`).all(key);
  const items = till.length ? db.prepare(`SELECT order_ref, name, quantity_m, menu_item_id FROM lw_order_items WHERE order_ref IN (${S.IN(till)}) ORDER BY order_ref, seq`).all(...till.map((o) => o.order_ref)) : [];
  // a call somebody took gets the note itself; after a missed one the conversation is another call
  const spoke = !!call && !['MISSED', 'NO_ANSWER'].includes(call.state);
  return { phone: show(number), call_id: call?.id ?? null, note_on_call: spoke, call_note: spoke ? call.note : null, name: p?.name || null, note: p?.note || null, shared,
    addresses: p && !shared ? db.prepare('SELECT address FROM cc_addresses WHERE person_id=? ORDER BY used_at DESC, id DESC LIMIT 5').all(p.id).map((a) => a.address) : [],
    profile: c ? { orders: Number(c.orders), last_day: c.last_day, stage: c.stage, favourite: fav || null } : null,
    orders: shared ? [] : withLines(db, db.prepare(`${ORDER} WHERE o.customer_key=? ORDER BY o.created_at DESC, o.id DESC LIMIT 5`).all(key), keys),
    till: till.map((o) => ({ at: o.created_utc, total_h: o.total_h, delivery: o.order_type_class === 'Delivery' || o.order_type_class === 'Driver-named', channel: o.channel, refunded: o.status === 'REFUND', branch_en: o.branch_en, branch_ar: o.branch_ar,
      items: items.filter((i) => i.order_ref === o.order_ref).map((i) => ({ name: i.name, menu_item_id: i.menu_item_id, qty: i.quantity_m / 1000 })) })),
    calls: db.prepare(`${CALL} WHERE c.customer_key=? AND c.id<>? ORDER BY c.started_at DESC, c.id DESC LIMIT 5`).all(key, call?.id ?? 0).map((x) => callRow(keys, x)) };
}
function savePerson(db, user, keys, number, f) {
  const key = keyOf(keys, number), t = now(), old = db.prepare('SELECT id, name, note FROM cc_people WHERE customer_key=?').get(key);
  const name = f.name === undefined ? old?.name ?? null : f.name, note = f.note === undefined ? old?.note ?? null : f.note;
  if (old) { db.prepare('UPDATE cc_people SET name=?, note=?, updated_by=?, updated_at=? WHERE id=?').run(name, note, user.id, t, old.id); return old.id; }
  return lastId(db.prepare('INSERT INTO cc_people (customer_key, phone_enc, name, note, updated_by, updated_at) VALUES (?,?,?,?,?,?)').run(key, C.encryptPhone(keys, number), name, note, user.id, t));
}
/** The caller's name and the note the next person sees. */
function saveCaller(db, user, b = {}) {
  taker(user);
  const keys = keysOf(), number = typedNumber(b.phone), name = text(b.name, 'The name', 80), note = text(b.note, 'The note', 500);
  db.tx(() => savePerson(db, user, keys, number, { name, note }));
  return caller(db, user, { phone: number });
}

// ───────────────────────── phone orders ─────────────────────────
/** What can be ordered: the till's menu at the till's prices (VAT included), and the add-ons of each item. */
function menu(db, user) {
  taker(user);
  const { addon_groups, item_addons } = require('./posmenu').forTill(db, { branch_id: 0 });
  return { ...require('./pos').menu(db), addon_groups, item_addons, branches: branches(db), delivery_fee_h: deliveryFee(db) };
}
/** The lines as typed, priced again from the menu. The screen's own prices are never taken. */
function priced(db, user, lines) {
  S.arr(lines, 'The order');
  if (!lines.length) throw bad('Add something to the order first');
  if (lines.length > MAX_LINES) throw bad('This order has too many lines');
  const m = menu(db, user), items = new Map(m.items.map((i) => [i.menu_item_id, i])), groups = new Map(m.addon_groups.map((g) => [g.id, g]));
  return lines.map((l) => {
    const i = items.get(String(l?.menu_item_id ?? ''));
    if (!i) throw conflict('Something in this order is no longer on the menu. Take it out and add it again.');
    const name = i.name_en || i.name_ar, z = i.sizes.length === 1 ? i.sizes[0] : i.sizes.find((s) => String(s.price_id ?? s.size) === String(l.price_id ?? ''));
    if (!z) throw bad(`Choose the size of ${name}`);
    const qty = Number(l.qty);
    if (!Number.isInteger(qty) || qty < 1 || qty > MAX_QTY) throw bad(`How many ${name}? From 1 to ${MAX_QTY}`);
    const ids = [...new Set(S.arr(l.addon_ids ?? [], 'Add-ons').map(Number))], adds = [];
    for (const gid of m.item_addons[i.menu_item_id] || []) {
      const g = groups.get(gid), got = g.addons.filter((a) => ids.includes(a.id));
      if (got.length < g.min_pick) throw bad(`${name}: choose at least ${g.min_pick} from ${g.name_en || g.name_ar}`);
      if (g.max_pick && got.length > g.max_pick) throw bad(`${name}: choose at most ${g.max_pick} from ${g.name_en || g.name_ar}`);
      adds.push(...got);
    }
    if (adds.length !== ids.length) throw conflict('An add-on in this order is no longer offered. Choose the add-ons again.');
    return { menu_item_id: i.menu_item_id, price_id: z.price_id, name_en: i.name_en, name_ar: i.name_ar, size: z.size, qty, unit_h: z.price_h + adds.reduce((a, x) => a + x.price_h, 0), addons: adds, note: text(l.note, 'The note', 200) };
  });
}
function wantedFor(v) {
  if (v == null || v === '') return null;
  const s = String(v).slice(0, 16), t = Date.parse(`${s}:00+03:00`);
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(s) || !Number.isFinite(t)) throw bad('Choose the day and time again');
  if (t < Date.now() - 5 * 60e3) throw bad('The time the customer wants it has already passed');
  if (t > Date.now() + 14 * 864e5) throw bad('An order can be taken for the next 14 days');
  return s;
}
const ORDER = `SELECT o.*, b.branch_name, u.name created_by_name, a.name answered_by_name, x.name closed_by_name FROM cc_orders o JOIN branches b ON b.id=o.branch_id
  LEFT JOIN users u ON u.id=o.created_by LEFT JOIN users a ON a.id=o.answered_by LEFT JOIN users x ON x.id=o.closed_by`;
/** Orders with their lines. seesNumber says whose number may be read in full. */
function withLines(db, rows, keys, seesNumber = () => true) {
  const lines = new Map(rows.map((o) => [o.id, []]));
  for (let i = 0; i < rows.length; i += 200) {
    const part = rows.slice(i, i + 200);
    for (const l of db.prepare(`SELECT * FROM cc_order_lines WHERE order_id IN (${S.IN(part)}) ORDER BY id`).all(...part.map((o) => o.id)))
      lines.get(l.order_id).push({ menu_item_id: l.menu_item_id, price_id: l.price_id, name_en: l.name_en, name_ar: l.name_ar, size: l.size, qty: l.qty, unit_h: l.unit_h, addons: JSON.parse(l.addons), note: l.note });
  }
  return rows.map((o) => {
    const phone = reveal(keys, o.phone_enc), full = seesNumber(o);
    return { id: o.id, branch_id: o.branch_id, branch_name: o.branch_name, kind: o.kind, phone: full ? phone : masked(phone), customer_name: o.customer_name, address: full ? o.address : null, wanted_for: o.wanted_for, note: o.note,
      items_h: o.items_h, delivery_h: o.delivery_h, total_h: o.total_h, status: o.status, till_no: o.till_no, reason: o.reason, created_by_name: o.created_by_name, created_at: o.created_at, sent_at: o.sent_at,
      answered_by_name: o.answered_by_name, answered_at: o.answered_at, closed_by_name: o.closed_by_name, closed_at: o.closed_at, lines: lines.get(o.id) };
  });
}
const oneOrder = (db, oid, keys) => withLines(db, db.prepare(`${ORDER} WHERE o.id=?`).all(oid), keys)[0];
const sar = (h) => `${(h / 100).toFixed(2)} SAR`;
const tellBranch = (db, bid, title, body, by) => N.notify(db, N.roleUsers(db, BR, { branch_id: bid }), { kind: 'REQUEST', title, body, link: '#/phone-orders' }, by);
const tellCentre = (db, o, title, body, by) => N.notify(db, [o.created_by, ...N.roleUsers(db, AGENT)], { kind: 'REQUEST', title, body, link: '#/calls' }, by);

/** What an order said when it was sent, as one short text to compare. */
const sent = (b, key) => crypto.createHash('sha256').update(JSON.stringify([key, b.kind, Number(b.branch_id), b.name, b.address, b.note, String(b.wanted_for ?? '').slice(0, 16), String(b.delivery_fee ?? ''),
  (Array.isArray(b.lines) ? b.lines : []).map((l) => [String(l?.menu_item_id ?? ''), String(l?.price_id ?? ''), Number(l?.qty), (Array.isArray(l?.addon_ids) ? l.addon_ids : []).map(Number).sort((x, y) => x - y), String(l?.note ?? '').trim()])])).digest('hex');
/** Somebody else moved, answered or sent the order again since the screen was drawn. */
const unchanged = (o, b) => { if (b.sent_at !== undefined && b.sent_at !== o.sent_at) throw conflict('Somebody else has already sent this order to another branch, or sent it again. Look at it again first.'); };
function takeOrder(db, user, b = {}) {
  taker(user);
  const keys = keysOf(), uuid = String(b.uuid || '');
  if (!/^[0-9a-f-]{32,36}$/i.test(uuid)) throw bad('Open the order again');
  const number = typedNumber(b.phone), kind = b.kind === 'DELIVERY' ? 'DELIVERY' : b.kind === 'PICKUP' ? 'PICKUP' : null;
  if (!kind) throw bad('Choose pickup or delivery');
  const name = text(b.name, 'The name', 80), address = kind === 'DELIVERY' ? text(b.address, 'The address', 400, true) : null, note = text(b.note, 'The note', 500);
  const content = sent({ ...b, kind, name, address, note }, keyOf(keys, number));
  return db.tx(() => {
    const again = db.prepare('SELECT id, content, status FROM cc_orders WHERE uuid=?').get(uuid);
    if (again && again.status === 'CANCELLED') db.prepare('UPDATE cc_orders SET uuid=? WHERE id=?').run(`${uuid}/${again.id}`, again.id);   // it was called off: this is a new one
    else if (again?.content === content) return oneOrder(db, again.id, keys);
    else if (again) throw conflict('This order was already sent, without your last changes. Tell the branch about the change, or cancel it under Orders and take it again.');
    const wanted = wantedFor(b.wanted_for);
    const branch = db.prepare('SELECT id, branch_name FROM branches WHERE id=? AND active=1').get(S.id(b.branch_id, 'branch'));
    if (!branch) throw bad('Choose the branch');
    const lines = priced(db, user, b.lines), items_h = lines.reduce((a, l) => a + l.qty * l.unit_h, 0);
    const fee = kind === 'DELIVERY' ? (b.delivery_fee === undefined ? deliveryFee(db) : S.money(b.delivery_fee, 'delivery fee') ?? 0) : 0;
    if (fee > MAX_FEE_H) throw bad('The delivery fee is too high');
    const key = keyOf(keys, number), t = now();
    const call = b.call_id ? db.prepare('SELECT id, direction, state FROM cc_calls WHERE id=? AND customer_key=?').get(S.id(b.call_id, 'call'), key) : null;
    const pid = savePerson(db, user, keys, number, name ? { name } : {});
    if (address) db.prepare('INSERT INTO cc_addresses (person_id, address, used_at) VALUES (?,?,?) ON CONFLICT(person_id, address) DO UPDATE SET used_at=excluded.used_at').run(pid, address, t);
    const oid = lastId(db.prepare(`INSERT INTO cc_orders (uuid, content, call_id, branch_id, kind, customer_key, phone_enc, customer_name, address, wanted_for, note, items_h, delivery_h, total_h, created_by, created_at, sent_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(uuid, content, call?.id ?? null, branch.id, kind, key, C.encryptPhone(keys, number), name, address, wanted, note, items_h, fee, items_h + fee, user.id, t, t));
    const put = db.prepare('INSERT INTO cc_order_lines (order_id, menu_item_id, price_id, name_en, name_ar, size, qty, unit_h, addons, note) VALUES (?,?,?,?,?,?,?,?,?,?)');
    for (const l of lines) put.run(oid, l.menu_item_id, l.price_id, l.name_en, l.name_ar, l.size, l.qty, l.unit_h, JSON.stringify(l.addons), l.note);
    settleMissed(db, key, user.id, t, !!call && (call.direction === 'OUT' || call.state === 'MISSED'));
    audit(db, user, 'CREATE', 'cc_orders', oid, `Phone order ${oid} sent to ${branch.branch_name}: ${sar(items_h + fee)}`);
    tellBranch(db, branch.id, `New phone order ${oid}: ${sar(items_h + fee)}`, 'Type it into the till, then mark it here.', user);
    return oneOrder(db, oid, keys);
  });
}
function orders(db, user, q = {}) {
  taker(user);
  const keys = keysOf(), r = range(q), args = [r.a, r.z], where = [];
  if (['NEW', 'IN_TILL', 'REFUSED', 'CANCELLED'].includes(q.status)) { where.push('o.status=?'); args.push(q.status); }
  if (q.branch_id) { where.push('o.branch_id=?'); args.push(S.id(q.branch_id, 'branch')); }
  const rows = db.prepare(`${ORDER} WHERE o.created_at>=? AND o.created_at<?${where.map((w) => ` AND ${w}`).join('')} ORDER BY o.created_at DESC, o.id DESC LIMIT ${MAX_LIST + 1}`).all(...args);
  return { from: r.from, to: r.to, more: rows.length > MAX_LIST, max: MAX_LIST, branches: branches(db), orders: withLines(db, rows.slice(0, MAX_LIST), keys) };
}
const orderRow = (db, oid) => { const o = db.prepare('SELECT o.*, b.branch_name FROM cc_orders o JOIN branches b ON b.id=o.branch_id WHERE o.id=?').get(S.id(oid, 'order')); if (!o) throw notFound('Order not found'); return o; };
const SAY = { NEW: 'is still waiting for the branch', IN_TILL: 'is already in the branch’s till', REFUSED: 'was refused by the branch', CANCELLED: 'was cancelled' };
const only = (o, states) => { if (!states.includes(o.status)) throw conflict(`This order ${SAY[o.status]}`); };

/** To another branch: because the first one cannot make it, or it went to the wrong one. A branch that refused can be asked again. */
function moveOrder(db, user, oid, b = {}) {
  taker(user);
  const keys = keysOf();
  return db.tx(() => {
    const o = orderRow(db, oid), to = db.prepare('SELECT id, branch_name FROM branches WHERE id=? AND active=1').get(S.id(b.branch_id, 'branch')), t = now();
    only(o, ['NEW', 'REFUSED']); unchanged(o, b);
    if (!to) throw bad('Choose the branch');
    if (to.id === o.branch_id && o.status === 'NEW') throw bad('The order is already with this branch. Choose another one.');
    db.prepare("UPDATE cc_orders SET branch_id=?, status='NEW', sent_at=?, reason=NULL, answered_by=NULL, answered_at=NULL, reminded_at=NULL WHERE id=?").run(to.id, t, o.id);
    audit(db, user, 'UPDATE', 'cc_orders', o.id, to.id === o.branch_id ? `Phone order ${o.id} sent to ${to.branch_name} again` : `Phone order ${o.id} moved from ${o.branch_name} to ${to.branch_name}`);
    if (o.status === 'NEW') tellBranch(db, o.branch_id, `Phone order ${o.id} went to another branch`, 'Do not make it.', user);
    tellBranch(db, to.id, `New phone order ${o.id}: ${sar(o.total_h)}`, 'Type it into the till, then mark it here.', user);
    return oneOrder(db, o.id, keys);
  });
}
function cancelOrder(db, user, oid, b = {}) {
  taker(user);
  const keys = keysOf(), reason = text(b.reason, 'The reason', 300, true);
  return db.tx(() => {
    const o = orderRow(db, oid);
    only(o, ['NEW', 'REFUSED', 'IN_TILL']); unchanged(o, b);
    db.prepare("UPDATE cc_orders SET status='CANCELLED', reason=?, closed_by=?, closed_at=? WHERE id=?").run(reason, user.id, now(), o.id);
    audit(db, user, 'CANCEL', 'cc_orders', o.id, `Phone order ${o.id} cancelled: ${reason}`);
    if (o.status !== 'REFUSED') tellBranch(db, o.branch_id, `Phone order ${o.id} was cancelled`, o.status === 'IN_TILL' ? `Take it out of the till${o.till_no ? ` (order ${o.till_no})` : ''}: ${reason}` : `Do not make it: ${reason}`, user);
    return oneOrder(db, o.id, keys);
  });
}

// ───────────────────────── the branch ─────────────────────────
const seesAll = (o) => o.status === 'NEW' || dayOf(o.created_at) === S.today() || (o.wanted_for || '').slice(0, 10) >= S.today();
function branchOrders(db, user) {
  must(user, [BR], 'Only a branch has phone orders to make');
  if (!C.keysConfigured()) return { orders: [], late_min: LATE_MIN, days: BRANCH_DAYS, reason: 'NOT_CONFIGURED' };   // the screen says why the list is empty
  const rows = db.prepare(`${ORDER} WHERE o.branch_id=? AND (o.status='NEW' OR o.created_at>=?) ORDER BY CASE o.status WHEN 'NEW' THEN 0 ELSE 1 END, CASE o.status WHEN 'NEW' THEN o.sent_at END, o.created_at DESC, o.id DESC LIMIT 300`)
    .all(user.branch_id, dayStart(S.addDays(S.today(), 1 - BRANCH_DAYS)));
  return { orders: withLines(db, rows, C.keysFromEnv(), seesAll), late_min: LATE_MIN, days: BRANCH_DAYS };
}
function ownOrder(db, user, oid) {
  must(user, [BR], 'Only the branch can do this');
  const o = orderRow(db, oid);
  if (o.branch_id !== user.branch_id) throw notFound('This order is not with your branch any more');
  return o;
}
/** The branch typed the order into its till. */
function inTill(db, user, oid, b = {}) {
  const no = text(b.till_no, 'The till number', 30);
  return db.tx(() => {
    const o = ownOrder(db, user, oid);
    only(o, ['NEW']);
    db.prepare("UPDATE cc_orders SET status='IN_TILL', till_no=?, answered_by=?, answered_at=? WHERE id=?").run(no, user.id, now(), o.id);
    audit(db, user, 'UPDATE', 'cc_orders', o.id, `Phone order ${o.id} typed into the till${no ? ` (${no})` : ''}`);
    return { ok: true };
  });
}
function refuse(db, user, oid, b = {}) {
  const reason = text(b.reason, 'The reason', 300, true);
  return db.tx(() => {
    const o = ownOrder(db, user, oid);
    only(o, ['NEW']);
    const t = now();
    db.prepare("UPDATE cc_orders SET status='REFUSED', reason=?, answered_by=?, answered_at=? WHERE id=?").run(reason, user.id, t, o.id);
    db.prepare('INSERT INTO cc_refusals (order_id, branch_id, reason, user_id, sent_at, at) VALUES (?,?,?,?,?,?)').run(o.id, o.branch_id, reason, user.id, o.sent_at, t);
    audit(db, user, 'UPDATE', 'cc_orders', o.id, `Phone order ${o.id} refused by ${o.branch_name}: ${reason}`);
    tellCentre(db, o, `${o.branch_name} cannot make phone order ${o.id}`, reason, user);
    return { ok: true };
  });
}

// ───────────────────────── every minute ─────────────────────────
/** Ends the calls the phone system never closed, and reminds a branch, and the call centre, of an order nobody has answered. */
function minute(db) {
  if (!C.keysConfigured()) return 0;
  return db.tx(() => {
    const ago = (m) => new Date(Date.now() - m * 60e3).toISOString(), t = now();
    let n = 0;
    for (const c of db.prepare("SELECT id, direction, customer_key, started_at FROM cc_calls WHERE state='RINGING' AND started_at<?").all(ago(RING_STALE_MIN))) {
      n += Number(db.prepare('UPDATE cc_calls SET state=?, ended_at=?, back_state=? WHERE id=?').run(c.direction === 'IN' ? 'MISSED' : 'NO_ANSWER', c.started_at, c.direction === 'IN' ? missedState(db, c.customer_key, c.started_at) : null, c.id).changes);
    }
    n += Number(db.prepare("UPDATE cc_calls SET state='ANSWERED', ended_at=? WHERE state='TALKING' AND started_at<?").run(t, ago(TALK_STALE_MIN)).changes);
    for (const o of db.prepare("SELECT o.*, b.branch_name FROM cc_orders o JOIN branches b ON b.id=o.branch_id WHERE o.status='NEW' AND o.reminded_at IS NULL AND o.sent_at<?").all(ago(LATE_MIN))) {
      db.prepare('UPDATE cc_orders SET reminded_at=? WHERE id=?').run(t, o.id);
      tellBranch(db, o.branch_id, `Phone order ${o.id} is waiting for you`, `It has waited ${LATE_MIN} minutes.`);
      tellCentre(db, o, `${o.branch_name} has not answered phone order ${o.id}`, `Ring the branch: the order has waited ${LATE_MIN} minutes.`);
      n++;
    }
    return n;
  });
}

// ───────────────────────── results ─────────────────────────
/** Counts for the administrator and the CFO: no names or numbers of customers. */
function results(db, user, q = {}) {
  must(user, RESULTS, 'Only the administrator and the CFO can see the results');
  const r = range(q);
  const calls = db.prepare('SELECT c.customer_key, c.direction, c.state, c.started_at, c.answered_at, c.talk_s, c.by_hand, c.user_id, c.back_state, c.back_by, c.back_at, u.name user_name, bu.name back_name FROM cc_calls c LEFT JOIN users u ON u.id=c.user_id LEFT JOIN users bu ON bu.id=c.back_by WHERE c.started_at>=? AND c.started_at<?').all(r.a, r.z);
  const ord = db.prepare(`SELECT o.id, o.status, o.total_h, o.created_by, o.sent_at, o.answered_at, o.branch_id, b.branch_name, u.name user_name FROM cc_orders o JOIN branches b ON b.id=o.branch_id LEFT JOIN users u ON u.id=o.created_by WHERE o.created_at>=? AND o.created_at<?`).all(r.a, r.z);
  const refusals = db.prepare('SELECT f.order_id, f.branch_id, f.sent_at, f.at, b.branch_name FROM cc_refusals f JOIN cc_orders o ON o.id=f.order_id JOIN branches b ON b.id=f.branch_id WHERE o.created_at>=? AND o.created_at<?').all(r.a, r.z);
  const avg = (l) => (l.length ? Math.round((l.reduce((a, x) => a + x, 0) / l.length) * 10) / 10 : null), kept = (o) => o.status === 'NEW' || o.status === 'IN_TILL';
  const inc = calls.filter((c) => c.direction === 'IN' && c.state !== 'RINGING' && c.state !== 'TALKING'), miss = inc.filter((c) => c.state === 'MISSED');
  // one ring-back per caller, however often they had tried; the wait runs from their first try
  const back = [...miss.filter((c) => c.back_state === 'DONE').reduce((m, c) => { const k = `${c.customer_key} ${c.back_at}`, g = m.get(k); if (!g || c.started_at < g.started_at) m.set(k, c); return m; }, new Map()).values()];
  const people = new Map(), person = (id, name) => { if (!people.has(id)) people.set(id, { name, answered: 0, talks: 0, talk_s: 0, rung_back: 0, orders: 0, orders_h: 0 }); return people.get(id); };
  for (const c of inc) if (c.state === 'ANSWERED' && c.user_id) { const p = person(c.user_id, c.user_name); p.answered++; p.talk_s += c.talk_s; if (c.talk_s) p.talks++; }
  for (const c of back) if (c.back_by) person(c.back_by, c.back_name).rung_back++;
  const places = new Map(), place = (x) => { if (!places.has(x.branch_id)) places.set(x.branch_id, { branch_name: x.branch_name, orders: 0, orders_h: 0, refused: 0, wait: [] }); return places.get(x.branch_id); };
  const mins = (a, b) => (Date.parse(b) - Date.parse(a)) / 60e3;
  for (const f of refusals) { const b = place(f); b.refused++; b.wait.push(mins(f.sent_at, f.at)); }   // counted for the branch that refused, wherever the order went next
  for (const o of ord) {
    if (kept(o)) { const p = person(o.created_by, o.user_name); p.orders++; p.orders_h += o.total_h; }
    const b = place(o);
    if (kept(o)) { b.orders++; b.orders_h += o.total_h; }
    if (o.answered_at && !refusals.some((f) => f.order_id === o.id && f.at === o.answered_at)) b.wait.push(mins(o.sent_at, o.answered_at));
  }
  const hours = Array.from({ length: 24 }, (_, h) => ({ hour: h, calls: 0, missed: 0 }));
  for (const c of inc) { const h = hours[Number(riyadh(c.started_at).slice(11, 13))]; h.calls++; if (c.state === 'MISSED') h.missed++; }
  return { from: r.from, to: r.to,
    totals: { incoming: inc.length, answered: inc.length - miss.length, missed: miss.length, rung_back: back.length, still_open: new Set(miss.filter((c) => c.back_state === 'OPEN').map((c) => c.customer_key)).size,
      back_min: avg(back.map((c) => (Date.parse(c.back_at) - Date.parse(c.started_at)) / 60e3)), talk_min: avg(inc.filter((c) => c.state === 'ANSWERED' && c.talk_s).map((c) => c.talk_s / 60)),
      wait_s: avg(inc.filter((c) => c.state === 'ANSWERED' && !c.by_hand && c.answered_at).map((c) => Math.max(0, (Date.parse(c.answered_at) - Date.parse(c.started_at)) / 1e3))),
      outgoing: calls.filter((c) => c.direction === 'OUT').length, orders: ord.filter(kept).length, orders_h: ord.filter(kept).reduce((a, o) => a + o.total_h, 0),
      refused: refusals.length, cancelled: ord.filter((o) => o.status === 'CANCELLED').length },
    people: [...people.values()].map(({ talks, ...p }) => ({ ...p, talk_min: talks ? Math.round(p.talk_s / talks / 6) / 10 : null })).sort((a, b) => b.orders_h - a.orders_h || b.answered - a.answered || String(a.name).localeCompare(String(b.name))),
    branches: [...places.values()].map(({ wait, ...b }) => ({ ...b, answer_min: avg(wait) })).sort((a, b) => b.orders_h - a.orders_h || a.branch_name.localeCompare(b.branch_name)),
    hours: hours.filter((h) => h.calls) };
}

module.exports = { receive, live, missed, ringBack, callLog, addCall, noteCall, caller, saveCaller, menu, takeOrder, orders, moveOrder, cancelOrder, branchOrders, inTill, refuse, results, settings, saveSettings, saveExtension, minute, forView,
  AGENT, LATE_MIN, internal: { readNumber, show, keyOf, stateChanged, callEnded } };
