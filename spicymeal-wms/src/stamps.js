'use strict';
// Loyalty cards: a stamp card for customers who do not use the Spicy Meal app, and the reward a full card brings.
//
//   the customer   opens a card on /card (a QR code at the branch), with a mobile number. No sign-in and no app. The card is a page
//                  of its own, /card/<token>, and can be added to Apple Wallet or Google Wallet (stampwallet.js).
//   the branch     scans the card, or types the number, and gives a stamp for a receipt. When the card is full it gives the reward.
//   the till       orders that carry the customer's number give a stamp by themselves, once one receipt has shown that the number
//                  really is the card holder's. The orders are the ones the ERP already has (lw_orders).
//   the office     (administrator and marketing) sets the rules, and sees every stamp checked against the till's receipts.
//
// What a card holds is never stored: it is the sum of its stamps (stamp_marks) less the stamps its rewards took (stamp_rewards).
// A stamp taken back stays on record. A deleted card loses the number, the name and the receipts; its figures stay.
const crypto = require('node:crypto');
const S = require('./services');
const C = require('./crmcore');
const LS = require('./lwstore');
const { AppError, bad, notFound, conflict, now, audit } = S;

const ADM = 'ADMIN', MKT = 'MARKETING', BR = 'BRANCH';
const OFFICE = [ADM, MKT];
const UNDO_MIN = 10;             // the person who gave a stamp or a reward can take it back for this long
const JOINS_AN_HOUR = 30;        // cards opened from one internet address (a branch's Wi-Fi is one address)
const TILL_DAYS = 10;            // a till order can still give its stamp this many days later
const REFUND_DAYS = 45;          // an order refunded within this time takes its stamp back
const PERIODS = [7, 30, 90], SHOWN = 200;
const DEFAULTS = { name_en: 'Spicy Meal card', name_ar: 'بطاقة سبايسي ميل', need: 8, reward_en: 'A free meal of your choice', reward_ar: 'وجبة مجانية من اختيارك', cost_h: 1000, min_h: 2000, day_max: 1, valid_days: 60, active: 0, auto_on: 0 };

const must = (u, roles, what) => { if (!u || !roles.includes(u.role)) throw new AppError(403, what); };
const office = (u) => must(u, OFFICE, 'Only the administrator and marketing can do this');
const atBranch = (u) => { must(u, [BR], 'Only a branch can do this'); if (!u.branch_id) throw new AppError(403, 'This user has no branch'); };
const lastId = (r) => Number(r.lastInsertRowid);
const whole = (v, lo, hi, text) => { const n = Number(v); if (v === '' || v == null || !Number.isInteger(n) || n < lo || n > hi) throw bad(text); return n; };
const riyadhDay = (iso) => C.riyadhDay(iso);
const dayStart = (d) => new Date(`${d}T00:00:00+03:00`).toISOString();
/** An amount in SAR, or the sentence that says what to type. */
const sum = (v, msg) => { let h = null; try { h = S.money(v); } catch { /* not an amount */ } if (h == null) throw bad(msg); return h; };
const minsAgo = (iso, at) => (Date.parse(at) - Date.parse(iso)) / 60e3;
function text(v, field, max, required = false) {
  if (v != null && typeof v !== 'string' && typeof v !== 'number') throw bad(`Invalid ${field}`);
  const s = String(v ?? '').replace(/[\u0000-\u001f\u200b-\u200f\u202a-\u202e\u2066-\u2069]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!s) { if (required) throw bad(`${field} is required`); return null; }
  if (s.length > max) throw bad(`${field} is too long (at most ${max} characters)`);
  return s;
}

/* ---------- numbers and codes ---------- */
function keysOf() {
  if (!C.keysConfigured()) throw new AppError(503, 'The keys that protect customer numbers are not set on the server yet (CUSTOMER_KEY_SECRET and CRM_PHONE_ENC_KEY)');
  return C.keysFromEnv();
}
function mobileOf(raw) {
  const p = C.normalizePhone(raw);
  if (p.kind !== 'mobile') throw bad('Type the customer’s mobile number, for example 05XXXXXXXX');
  return p.e164;
}
const reveal = (enc) => { try { return enc ? C.decryptPhone(keysOf(), enc) : null; } catch { return null; } };
const masked = (enc) => { const p = reveal(enc); return p ? `••••••• ${p.slice(-3)}` : null; };
const LETTERS = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';     // no 0/O, 1/I/L: the code is sometimes read aloud
const newCode = () => Array.from({ length: 10 }, () => LETTERS[crypto.randomInt(LETTERS.length)]).join('');
const newToken = () => crypto.randomBytes(16).toString('base64url');
const codeText = (c) => `${c.slice(0, 5)}-${c.slice(5)}`;
/** What the camera read or the cashier typed → the card's code, or null when it is not one. */
const readCode = (raw) => { const s = String(raw ?? '').toUpperCase().replace(/[^A-Z0-9]/g, ''); return s.length === 10 && [...s].every((x) => LETTERS.includes(x)) ? s : null; };
const flat = (v) => String(v ?? '').replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[۰-۹]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d)).toUpperCase().replace(/[^A-Z0-9]/g, '');

/* ---------- the programme ---------- */
const program = (db) => db.prepare('SELECT * FROM stamp_program WHERE id=1').get() || null;
const running = (db) => { const p = program(db); return p && p.active ? p : null; };
function mustRun(db) { const p = running(db); if (!p) throw conflict('The loyalty card is switched off'); return p; }

function saveProgram(db, user, b = {}, base = null) {
  office(user);
  const old = program(db);
  const v = {
    name_en: text(b.name_en, 'The name in English', 40, true), name_ar: text(b.name_ar, 'The name in Arabic', 40, true),
    need: whole(b.need, 2, 30, 'The stamps for one reward are a whole number from 2 to 30'),
    reward_en: text(b.reward_en, 'The reward in English', 80, true), reward_ar: text(b.reward_ar, 'The reward in Arabic', 80, true),
    cost_h: sum(b.cost, 'Type what one reward costs the company'), min_h: sum(b.min, 'Type the smallest order that earns a stamp'),
    day_max: whole(b.day_max, 1, 10, 'The stamps a day are a whole number from 1 to 10'),
    valid_days: whole(b.valid_days, 1, 730, 'The days to use a reward are a whole number from 1 to 730'),
    auto_on: b.auto_on ? 1 : 0,
  };
  const t = now(), cols = Object.keys(v);
  db.tx(() => {
    if (old) db.prepare(`UPDATE stamp_program SET ${cols.map((c) => `${c}=?`).join(', ')}, base=COALESCE(?, base), updated_by=?, updated_at=? WHERE id=1`).run(...cols.map((c) => v[c]), base, user.id, t);
    else db.prepare(`INSERT INTO stamp_program (id, ${cols.join(', ')}, active, base, updated_by, updated_at) VALUES (1, ${cols.map(() => '?').join(', ')}, 0, ?, ?, ?)`).run(...cols.map((c) => v[c]), base, user.id, t);
    // the cards show the name, the reward and the number of stamps: the wallets hear about it
    if (old && ['name_en', 'name_ar', 'need', 'reward_en', 'reward_ar'].some((c) => old[c] !== v[c])) db.prepare('UPDATE stamp_cards SET changed_at=? WHERE deleted_at IS NULL').run(t);
    if (old && v.need < old.need) while (fill(db, t)) { /* a card can hold more than one reward now */ }
    audit(db, user, 'UPDATE', 'stamp_program', 1, `Loyalty card: ${v.need} stamps for “${v.reward_en}”, orders from ${(v.min_h / 100).toFixed(2)} SAR, at most ${v.day_max} a day, reward valid ${v.valid_days} days${v.auto_on ? ', stamps from till orders on' : ''}`);
  });
  return overview(db, user, {});
}
function switchProgram(db, user, b = {}) {
  office(user);
  const p = program(db), on = !!b.on;
  if (!p) throw conflict('Save the rules of the card first');
  if (on) keysOf();
  if (!!p.active !== on) db.tx(() => {
    db.prepare('UPDATE stamp_program SET active=?, updated_by=?, updated_at=? WHERE id=1').run(on ? 1 : 0, user.id, now());
    audit(db, user, 'UPDATE', 'stamp_program', 1, `Loyalty card switched ${on ? 'on' : 'off'}`);
  });
  return overview(db, user, {});
}

/* ---------- what a card holds ---------- */
const OPEN = 'used_at IS NULL AND void_at IS NULL';
/** Stamps on the card now. Below zero when stamps were taken back after their reward was used; the customer sees 0. */
const held = (db, cardId) => Number(db.prepare('SELECT COALESCE(SUM(n),0) n FROM stamp_marks WHERE card_id=? AND void_at IS NULL').get(cardId).n)
  - Number(db.prepare('SELECT COALESCE(SUM(stamps),0) n FROM stamp_rewards WHERE card_id=? AND void_at IS NULL').get(cardId).n);
const ready = (db, cardId, day) => db.prepare(`SELECT id, reward_en, reward_ar, ends_on, ready_at FROM stamp_rewards WHERE card_id=? AND ${OPEN} AND ends_on>=? ORDER BY ends_on, id`).all(cardId, day);
const touch = (db, cardId, t = now()) => db.prepare('UPDATE stamp_cards SET changed_at=? WHERE id=?').run(t, cardId);

/** After any change: a full card becomes a reward, and a reward whose stamps were taken back is no longer one.
 *  An expired reward is lost: a stamp taken back can come out of it, but the rest of its stamps never return to the card. */
function settle(db, cardId, t = now()) {
  let n = held(db, cardId), made = 0;
  const day = riyadhDay(t);
  while (n < 0) {
    const r = db.prepare(`SELECT id, stamps, ends_on FROM stamp_rewards WHERE card_id=? AND ${OPEN} ORDER BY CASE WHEN ends_on>=? THEN 0 ELSE 1 END, id DESC LIMIT 1`).get(cardId, day);
    if (!r) break;
    if (r.ends_on < day && Number(r.stamps) > -n) { db.prepare('UPDATE stamp_rewards SET stamps=? WHERE id=?').run(Number(r.stamps) + n, r.id); n = 0; break; }
    db.prepare('UPDATE stamp_rewards SET void_at=? WHERE id=?').run(t, r.id);
    n += Number(r.stamps); made -= 1;
  }
  const p = program(db);
  while (p && n >= p.need) {
    db.prepare('INSERT INTO stamp_rewards (card_id, stamps, reward_en, reward_ar, cost_h, ready_at, ends_on) VALUES (?,?,?,?,?,?,?)')
      .run(cardId, p.need, p.reward_en, p.reward_ar, p.cost_h, t, C.addDays(riyadhDay(t), p.valid_days));
    n -= p.need; made += 1;
  }
  touch(db, cardId, t);
  return made;
}

/** Fewer stamps for a reward: every card that is full by the new rule gets its reward at once. One round gives one reward a card. */
const fill = (db, t) => Number(db.prepare(`INSERT INTO stamp_rewards (card_id, stamps, reward_en, reward_ar, cost_h, ready_at, ends_on)
  SELECT c.id, p.need, p.reward_en, p.reward_ar, p.cost_h, CAST(? AS TEXT), CAST(? AS TEXT) FROM stamp_cards c JOIN stamp_program p ON p.id=1
  WHERE c.deleted_at IS NULL AND (SELECT COALESCE(SUM(m.n),0) FROM stamp_marks m WHERE m.card_id=c.id AND m.void_at IS NULL)
    - (SELECT COALESCE(SUM(r.stamps),0) FROM stamp_rewards r WHERE r.card_id=c.id AND r.void_at IS NULL) >= p.need`).run(t, C.addDays(riyadhDay(t), program(db).valid_days)).changes);

/* ---------- opening, finding and deleting a card ---------- */
const byKey = (db, key) => db.prepare('SELECT * FROM stamp_cards WHERE customer_key=?').get(key);
function open(db, { e164, name, lang, branch_id = null, user = null }, at = now()) {
  const keys = keysOf(), key = C.phoneHash(keys, e164);
  if (byKey(db, key)) return null;
  const token = newToken();
  try {
    const id = lastId(db.prepare(`INSERT INTO stamp_cards (code, token, pass_key, customer_key, phone_enc, name, lang, joined_branch_id, joined_by, created_at, changed_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)`)
      .run(newCode(), token, newToken(), key, C.encryptPhone(keys, e164), name, lang, branch_id, user?.id ?? null, at, at));
    return db.prepare('SELECT * FROM stamp_cards WHERE id=?').get(id);
  } catch (e) { if (byKey(db, key)) return null; throw e; }      // two taps on the button at once
}

/** The public page. Returns { token } or { error }: OFF, PHONE, HAS_CARD, BUSY. A number that has a card never opens it from here, and the
 * page shows HAS_CARD as a quiet "done" (src/stamppage.js), so an outsider cannot learn whether a number is a customer. */
function join(db, b = {}, ipHash, at = now()) {
  if (!running(db) || !C.keysConfigured()) return { error: 'OFF' };
  const p = C.normalizePhone(b.phone);
  if (p.kind !== 'mobile') return { error: 'PHONE' };
  const hour = new Date(Date.parse(at) - 3600e3).toISOString();
  if (Number(db.prepare('SELECT COUNT(*) n FROM stamp_joins WHERE ip_hash=? AND at>=?').get(ipHash, hour).n) >= JOINS_AN_HOUR) return { error: 'BUSY' };
  db.prepare('INSERT INTO stamp_joins (ip_hash, at) VALUES (?,?)').run(ipHash, at);
  let name = null;
  try { name = text(String(b.name ?? '').slice(0, 60), 'The name', 60); } catch { /* a name is optional */ }
  const branch = b.branch ? db.prepare('SELECT id FROM branches WHERE branch_code=? AND active=1').get(String(b.branch).slice(0, 20)) : null;
  const card = db.tx(() => open(db, { e164: p.e164, name, lang: b.lang === 'en' ? 'en' : 'ar', branch_id: branch?.id ?? null }, at));
  return card ? { token: card.token } : { error: 'HAS_CARD' };
}
const byToken = (db, token) => (/^[A-Za-z0-9_-]{22}$/.test(String(token)) ? db.prepare('SELECT * FROM stamp_cards WHERE token=?').get(token) || null : null);

/** The number, the name and the receipts go; the stamps and rewards stay as figures without a person. */
function erase(db, card, by = null, at = now()) {
  db.tx(() => {
    db.prepare('UPDATE stamp_cards SET token=NULL, pass_key=NULL, customer_key=NULL, phone_enc=NULL, name=NULL, deleted_at=?, deleted_by=?, changed_at=? WHERE id=? AND deleted_at IS NULL').run(at, by?.id ?? null, at, card.id);
    db.prepare('UPDATE stamp_marks SET receipt=NULL, order_ref=NULL, note=NULL WHERE card_id=?').run(card.id);
    db.prepare(`UPDATE stamp_rewards SET void_at=? WHERE card_id=? AND ${OPEN}`).run(at, card.id);
    db.prepare('DELETE FROM stamp_devices WHERE card_id=?').run(card.id);
    audit(db, by, 'DELETE', 'stamp_card', card.id, by ? 'Loyalty card deleted by the office' : 'Loyalty card deleted by the customer');
  });
}

function findCard(db, b = {}) {
  const code = readCode(b.code);
  if (b.code && !b.phone) {
    if (!code) throw bad('This is not the code of a loyalty card');
    const c = db.prepare('SELECT * FROM stamp_cards WHERE code=? AND deleted_at IS NULL').get(code);
    if (!c) throw notFound('No loyalty card has this code');
    return c;
  }
  const c = byKey(db, C.phoneHash(keysOf(), mobileOf(b.phone)));
  return c && !c.deleted_at ? c : null;
}
const cardById = (db, id) => { const c = db.prepare('SELECT * FROM stamp_cards WHERE id=? AND deleted_at IS NULL').get(S.id(id, 'card')); if (!c) throw notFound('Loyalty card not found'); return c; };

/* ---------- the branch ---------- */
const lwOf = (db, branchId) => db.prepare('SELECT lw_id, cutoff_hour FROM lw_branches WHERE branch_id=? AND ignored=0').all(branchId);
/** The business day a branch is in: until its cut-off hour the night still belongs to the day before. */
function bizDay(db, branchId, at = now()) {
  const cut = branchId ? lwOf(db, branchId)[0]?.cutoff_hour ?? 4 : 4;
  return riyadhDay(new Date(Date.parse(at) - Number(cut) * 3600e3).toISOString());
}
const dayCount = (db, cardId, day) => Number(db.prepare("SELECT COALESCE(SUM(n),0) n FROM stamp_marks WHERE card_id=? AND biz_date=? AND void_at IS NULL AND kind<>'CORRECTION'").get(cardId, day).n);

function branchView(db, user, card, at = now()) {
  const p = program(db), day = bizDay(db, user.branch_id, at), today = riyadhDay(at), since = new Date(Date.parse(at) - UNDO_MIN * 60e3).toISOString();
  const n = held(db, card.id);
  return { id: card.id, code: codeText(card.code), name: card.name, phone: masked(card.phone_enc), since: riyadhDay(card.created_at),
    stamps: Math.max(0, n), need: p.need, day_full: dayCount(db, card.id, day) >= p.day_max, day_max: p.day_max,
    rewards: ready(db, card.id, today).map((r) => ({ id: r.id, reward_en: r.reward_en, reward_ar: r.reward_ar, ends_on: r.ends_on })),
    undo: [
      ...db.prepare("SELECT id, receipt, created_at AS at FROM stamp_marks WHERE card_id=? AND kind='BRANCH' AND user_id=? AND void_at IS NULL AND created_at>=? ORDER BY id DESC").all(card.id, user.id, since).map((x) => ({ kind: 'stamp', ...x })),
      ...db.prepare('SELECT id, reward_en, reward_ar, used_at AS at FROM stamp_rewards WHERE card_id=? AND used_by=? AND used_at>=? ORDER BY id DESC').all(card.id, user.id, since).map((x) => ({ kind: 'reward', ...x })),
    ] };
}
/** The branch's screen before a card is chosen: the rules, and the last cards of the day. */
function branchHome(db, user, at = now()) {
  atBranch(user);
  const p = program(db), day = bizDay(db, user.branch_id, at);
  const marks = db.prepare(`SELECT m.id, m.receipt, m.check_state, m.void_at, m.void_why, m.created_at AS at, c.name, c.phone_enc, u.name AS by_name FROM stamp_marks m JOIN stamp_cards c ON c.id=m.card_id LEFT JOIN users u ON u.id=m.user_id
    WHERE m.branch_id=? AND m.biz_date=? AND m.kind='BRANCH' ORDER BY m.id DESC LIMIT 100`).all(user.branch_id, day);
  const used = db.prepare(`SELECT r.id, r.reward_en, r.reward_ar, r.used_at AS at, c.name, c.phone_enc, u.name AS by_name FROM stamp_rewards r JOIN stamp_cards c ON c.id=r.card_id LEFT JOIN users u ON u.id=r.used_by
    WHERE r.used_branch_id=? AND r.used_at>=? ORDER BY r.id DESC LIMIT 100`).all(user.branch_id, new Date(Date.parse(at) - 24 * 3600e3).toISOString()).filter((r) => bizDay(db, user.branch_id, r.at) === day);
  const who = ({ phone_enc, ...x }) => ({ ...x, phone: masked(phone_enc) });
  return { active: !!p?.active, keys: C.keysConfigured(), day, program: !p ? null : { name_en: p.name_en, name_ar: p.name_ar, need: p.need, reward_en: p.reward_en, reward_ar: p.reward_ar, min_h: p.min_h, day_max: p.day_max, valid_days: p.valid_days },
    marks: marks.map(who), rewards: used.map(who) };
}
function find(db, user, b, at = now()) {
  atBranch(user); mustShow(db);
  const c = findCard(db, b);
  // Anyone can open a card with any number on the public page. Found by its number, such a card may not be the customer's own.
  return c ? { card: { ...branchView(db, user, c, at), unproven: !!b.phone && !c.joined_by && !c.confirmed_at } } : { card: null };
}
/** Rewards already earned can still be used after the programme is switched off. */
function mustShow(db) { if (!program(db)) throw conflict('The loyalty card is switched off'); }

/** The branch opens a card for the customer in front of it, who then opens it on their own phone from the QR code. */
function openForCustomer(db, user, b = {}, at = now()) {
  atBranch(user); mustRun(db);
  const e164 = mobileOf(b.phone), name = text(b.name, 'The name', 60);
  const c = db.tx(() => open(db, { e164, name, lang: b.lang === 'en' ? 'en' : 'ar', branch_id: user.branch_id, user }, at));
  if (!c) throw conflict('This number already has a loyalty card');
  return { card: branchView(db, user, c, at), path: `/card/${c.token}` };
}
/** The address of the card's page, for the customer to open it again. `fresh` replaces it: the old page and wallet card stop. */
function link(db, user, id, b = {}, at = now()) {
  atBranch(user);
  const c = cardById(db, id);
  let token = c.token;
  db.tx(() => {
    if (b.fresh) {
      token = newToken();
      db.prepare('UPDATE stamp_cards SET token=?, code=?, pass_key=?, google_at=NULL, changed_at=?, joined_by=COALESCE(joined_by,?) WHERE id=?').run(token, newCode(), newToken(), at, user.id, c.id);
      db.prepare('DELETE FROM stamp_devices WHERE card_id=?').run(c.id);
    }
    audit(db, user, b.fresh ? 'UPDATE' : 'VIEW', 'stamp_card', c.id, b.fresh ? 'Loyalty card replaced: the old one no longer works' : 'Loyalty card shown again to the customer');
  });
  return { path: `/card/${token}`, card: branchView(db, user, cardById(db, id), at) };
}

/** A branch acts on a card it has in front of it: the page sends the card's code with every action, never only its number in our list. */
function mustHold(db, user, { card, reward, code }) {
  atBranch(user);
  const id = reward == null ? card : db.prepare('SELECT card_id FROM stamp_rewards WHERE id=?').get(S.id(reward, 'reward'))?.card_id;
  const c = id == null ? null : db.prepare('SELECT code FROM stamp_cards WHERE id=? AND deleted_at IS NULL').get(S.id(id, 'card'));
  if (!c || c.code !== readCode(code)) throw notFound('Loyalty card not found');
}

/** The till order a typed receipt number means, on that branch and day: { row }, or { many } when it fits several, or {}.
 *  Of several, the one that carries the card's own number is meant. */
function orderOf(db, branchId, day, receipt, key = null) {
  const ids = lwOf(db, branchId).map((x) => x.lw_id);
  if (!ids.length) return {};
  const rows = db.prepare(`SELECT order_ref, order_id, order_number, total_h, status, customer_key FROM lw_orders WHERE biz_date=? AND lw_branch IN (${ids.map(() => '?').join(',')})`).all(day, ...ids);
  const exact = rows.filter((r) => flat(r.order_number) === receipt || flat(r.order_id) === receipt);
  const pick = (list) => { if (list.length === 1) return { row: list[0] }; const own = key ? list.filter((r) => r.customer_key === key) : []; return own.length === 1 ? { row: own[0] } : { many: true }; };
  if (exact.length) return pick(exact);
  // the cashier typed only the figures of "A-1024"
  const digits = /^\d+$/.test(receipt) ? rows.filter((r) => flat(r.order_number).replace(/\D/g, '') === receipt) : [];
  return digits.length ? pick(digits) : {};
}
/** "1024" and "A-1024" on one card, while the till's order is not known yet, are one receipt typed twice. */
const sameReceipt = (db, cardId, branchId, day, receipt) => db.prepare("SELECT receipt FROM stamp_marks WHERE card_id=? AND branch_id=? AND biz_date=? AND kind='BRANCH' AND order_ref IS NULL AND receipt IS NOT NULL AND void_at IS NULL").all(cardId, branchId, day)
  .some((m) => (/^\d+$/.test(m.receipt) || /^\d+$/.test(receipt)) && m.receipt.replace(/\D/g, '') === receipt.replace(/\D/g, ''));
const GOOD = ['PAID'], BACK = ['REFUND', 'VOID_REVERSAL', 'CANCELLED'];

function give(db, user, id, b = {}, at = now()) {
  atBranch(user);
  const p = mustRun(db), c = cardById(db, id), receipt = flat(b.receipt).slice(0, 40), day = bizDay(db, user.branch_id, at);
  if (!receipt || !/\d/.test(receipt)) throw bad('Type the number on the customer’s receipt');
  const { row: o, many } = orderOf(db, user.branch_id, day, receipt, c.customer_key);
  if (many) throw conflict(/[A-Z]/.test(receipt) ? 'More than one order today has this number. Ask marketing to add the stamp.' : 'More than one receipt today has this number. Type it with its letter, as it is printed.');
  if (o && BACK.includes(o.status)) throw conflict('This order was cancelled or refunded, so it gives no stamp');
  if (o && Number(o.total_h) < p.min_h) throw conflict('This order is below the smallest order that earns a stamp');
  let made;
  db.tx(() => {
    touch(db, c.id, at);                                         // holds the card, so two tills cannot pass the day's limit together
    if (dayCount(db, c.id, day) >= p.day_max) throw conflict('This card already has all its stamps for today');
    const twice = db.prepare('SELECT 1 FROM stamp_marks WHERE branch_id=? AND biz_date=? AND receipt=? AND void_at IS NULL').get(user.branch_id, day, receipt)
      || (o && db.prepare('SELECT 1 FROM stamp_marks WHERE order_ref=?').get(o.order_ref))
      || sameReceipt(db, c.id, user.branch_id, day, receipt);
    if (twice) throw conflict('This receipt already gave a stamp');
    db.prepare("INSERT INTO stamp_marks (card_id, kind, n, biz_date, branch_id, user_id, receipt, order_ref, check_state, created_at) VALUES (?,'BRANCH',1,?,?,?,?,?,?,?)")
      .run(c.id, day, user.branch_id, user.id, receipt, o?.order_ref ?? null, o && GOOD.includes(o.status) ? 'OK' : 'WAITING', at);
    made = settle(db, c.id, at);
  });
  confirm(db, at);
  return { card: branchView(db, user, cardById(db, id), at), full: made > 0 };
}
function useReward(db, user, id, at = now()) {
  atBranch(user);
  const r = db.prepare('SELECT * FROM stamp_rewards WHERE id=?').get(S.id(id, 'reward'));
  if (!r) throw notFound('Reward not found');
  cardById(db, r.card_id);
  if (r.used_at) throw conflict('This reward was already used');
  if (r.void_at) throw conflict('This reward is no longer valid');
  if (r.ends_on < riyadhDay(at)) throw conflict('This reward has ended');
  db.tx(() => {
    const done = db.prepare(`UPDATE stamp_rewards SET used_at=?, used_branch_id=?, used_by=? WHERE id=? AND ${OPEN}`).run(at, user.branch_id, user.id, r.id);
    if (Number(done.changes) !== 1) throw conflict('This reward was already used');
    touch(db, r.card_id, at);
  });
  return { card: branchView(db, user, cardById(db, r.card_id), at) };
}
/** A mistake, taken back within a few minutes by the person who made it. */
function undo(db, user, b = {}, at = now()) {
  atBranch(user);
  const late = b.kind === 'reward' ? 'It can be taken back for 10 minutes only. Marketing can add the stamps to the card again.' : 'It can be taken back for 10 minutes only. Ask marketing to correct it.';
  if (b.kind === 'reward') {
    const r = db.prepare('SELECT * FROM stamp_rewards WHERE id=?').get(S.id(b.id, 'reward'));
    if (!r || !r.used_at || r.used_by !== user.id) throw notFound('Reward not found');
    if (minsAgo(r.used_at, at) > UNDO_MIN) throw conflict(late);
    db.tx(() => { db.prepare('UPDATE stamp_rewards SET used_at=NULL, used_branch_id=NULL, used_by=NULL WHERE id=?').run(r.id); settle(db, r.card_id, at); });
    return { card: branchView(db, user, cardById(db, r.card_id), at) };
  }
  const m = db.prepare("SELECT * FROM stamp_marks WHERE id=? AND kind='BRANCH'").get(S.id(b.id, 'stamp'));
  if (!m || m.user_id !== user.id) throw notFound('Stamp not found');
  if (!m.void_at) {
    if (minsAgo(m.created_at, at) > UNDO_MIN) throw conflict(late);
    const c = cardById(db, m.card_id);
    db.tx(() => { takeBack(db, m, user, 'UNDO', at); if (held(db, c.id) < 0) throw conflict('The reward this stamp completed was already used'); });
  }
  return { card: branchView(db, user, cardById(db, m.card_id), at) };
}
/** The order stays free for another card when the branch only made a mistake. */
function takeBack(db, m, user, why, at) {
  db.prepare(`UPDATE stamp_marks SET void_at=?, void_by=?, void_why=?${['UNDO', 'USED'].includes(why) ? ', order_ref=NULL' : ''} WHERE id=? AND void_at IS NULL`).run(at, user?.id ?? null, why, m.id);
  settle(db, m.card_id, at);
}

/** The sheet a branch puts at its counter: the QR code that opens a card. */
function poster(db, user, code = null) {
  const b = user.role === BR ? (atBranch(user), db.prepare('SELECT branch_code, branch_name FROM branches WHERE id=?').get(user.branch_id)) : (office(user), code ? db.prepare('SELECT branch_code, branch_name FROM branches WHERE branch_code=?').get(String(code)) : null);
  if (code && !b) throw notFound('Branch not found');
  const p = mustRun(db);
  return { path: `/card${b ? `?b=${encodeURIComponent(b.branch_code)}` : ''}`, branch_name: b?.branch_name ?? null, name_en: p.name_en, name_ar: p.name_ar, need: p.need, reward_en: p.reward_en, reward_ar: p.reward_ar, min_h: p.min_h };
}

/* ---------- the till's orders: every hour ---------- */
/** A stamped receipt that carried the card's own number shows that the card is its customer's. */
const confirm = (db, at) => Number(db.prepare(`UPDATE stamp_cards SET confirmed_at=? WHERE confirmed_at IS NULL AND customer_key IS NOT NULL AND EXISTS (
    SELECT 1 FROM stamp_marks m JOIN lw_orders o ON o.order_ref=m.order_ref WHERE m.card_id=stamp_cards.id AND m.kind='BRANCH' AND m.void_at IS NULL AND o.customer_key=stamp_cards.customer_key)`).run(at).changes);

function hourly(db, at = now()) {
  const p = program(db), out = { ok: 0, small: 0, missing: 0, used: 0, back: 0, till: 0 };
  db.prepare('DELETE FROM stamp_joins WHERE at<?').run(new Date(Date.parse(at) - 24 * 3600e3).toISOString());
  if (!p) return out;
  const from = C.addDays(riyadhDay(at), -REFUND_DAYS), late = C.addDays(riyadhDay(at), -TILL_DAYS);
  // 1. the receipts the branches typed; one that was missing is looked for again, because a till can send its orders late
  for (const m of db.prepare(`SELECT m.*, c.customer_key FROM stamp_marks m JOIN stamp_cards c ON c.id=m.card_id
    WHERE ((m.check_state='WAITING' AND m.biz_date>=?) OR (m.check_state='MISSING' AND m.biz_date>=?)) AND m.void_at IS NULL AND m.receipt IS NOT NULL ORDER BY m.id LIMIT 2000`).all(from, late)) {
    const { row: o, many } = orderOf(db, m.branch_id, m.biz_date, m.receipt, m.customer_key);
    const state = (s, ref = null) => db.prepare('UPDATE stamp_marks SET check_state=?, order_ref=COALESCE(?, order_ref) WHERE id=?').run(s, ref, m.id);
    if (many || (o && !GOOD.includes(o.status) && !BACK.includes(o.status))) { if (m.check_state === 'MISSING') state('WAITING'); continue; }   // several orders fit, or not paid yet
    if (o) {
      if (db.prepare('SELECT 1 FROM stamp_marks WHERE order_ref=? AND id<>?').get(o.order_ref, m.id)) { db.tx(() => { state('USED'); takeBack(db, m, null, 'USED', at); }); out.used += 1; }
      else if (Number(o.total_h) < p.min_h && !BACK.includes(o.status)) { state('SMALL', o.order_ref); out.small += 1; }
      else { state('OK', o.order_ref); out.ok += 1; }                                               // a refunded one is taken back below
      continue;
    }
    if (m.check_state === 'MISSING') continue;
    // not there: only once the till's orders of a later day have arrived is it really missing
    const ids = lwOf(db, m.branch_id).map((x) => x.lw_id);
    if (ids.length && db.prepare(`SELECT 1 FROM lw_orders WHERE biz_date>? AND lw_branch IN (${ids.map(() => '?').join(',')}) LIMIT 1`).get(m.biz_date, ...ids)) { state('MISSING'); out.missing += 1; }
  }
  // 2. orders refunded or cancelled since
  for (const m of db.prepare("SELECT m.* FROM stamp_marks m JOIN lw_orders o ON o.order_ref=m.order_ref WHERE m.void_at IS NULL AND m.biz_date>=? AND o.status IN ('REFUND','VOID_REVERSAL','CANCELLED')").all(from)) {
    db.tx(() => takeBack(db, m, null, 'REFUND', at)); out.back += 1;
  }
  confirm(db, at);
  // 3. till orders that carry a card's number
  if (p.active && p.auto_on) {
    const rows = db.prepare(`SELECT o.order_ref, o.biz_date, o.lw_branch, l.branch_id, c.id AS card_id FROM stamp_cards c JOIN lw_orders o ON o.customer_key=c.customer_key LEFT JOIN lw_branches l ON l.lw_id=o.lw_branch
      WHERE c.confirmed_at IS NOT NULL AND c.deleted_at IS NULL AND o.biz_date>=? AND o.created_utc>=c.created_at AND o.status='PAID' AND o.total_h>=? AND o.total_h>0
        AND NOT EXISTS (SELECT 1 FROM stamp_marks m WHERE m.order_ref=o.order_ref) ORDER BY o.created_utc LIMIT 2000`).all(C.addDays(riyadhDay(at), -TILL_DAYS), p.min_h);
    for (const o of rows) db.tx(() => {
      touch(db, o.card_id, at);
      if (dayCount(db, o.card_id, o.biz_date) >= p.day_max) return;
      db.prepare("INSERT INTO stamp_marks (card_id, kind, n, biz_date, branch_id, order_ref, check_state, created_at) VALUES (?,'TILL',1,?,?,?,'OK',?)").run(o.card_id, o.biz_date, o.branch_id, o.order_ref, at);
      settle(db, o.card_id, at); out.till += 1;
    });
  }
  return out;
}

/* ---------- the office ---------- */
function overview(db, user, q = {}, at = now(), env = process.env) {
  office(user);
  const days = PERIODS.includes(Number(q.days)) ? Number(q.days) : 30, to = riyadhDay(at), from = C.addDays(to, 1 - days), t0 = dayStart(from), p = program(db);
  const one = (sql, ...a) => Number(db.prepare(sql).get(...a).n);
  const byBranch = new Map(), byUser = new Map(), blank = () => ({ cards: 0, branch: 0, till: 0, missing: 0, small: 0, undone: 0, rewards: 0, cost_h: 0 });
  const of = (map, id, name) => { const k = id ?? 0; if (!map.has(k)) map.set(k, { id: id ?? null, name: name ?? null, ...blank() }); return map.get(k); };
  for (const r of db.prepare('SELECT c.joined_branch_id AS id, b.branch_name AS name, COUNT(*) n FROM stamp_cards c LEFT JOIN branches b ON b.id=c.joined_branch_id WHERE c.created_at>=? GROUP BY c.joined_branch_id, b.branch_name').all(t0)) of(byBranch, r.id, r.name).cards = Number(r.n);
  const SUMS = `SUM(CASE WHEN m.kind='BRANCH' AND m.void_at IS NULL THEN 1 ELSE 0 END) branch, SUM(CASE WHEN m.kind='TILL' AND m.void_at IS NULL THEN 1 ELSE 0 END) till,
    SUM(CASE WHEN m.check_state='MISSING' AND m.void_at IS NULL AND c.deleted_at IS NULL THEN 1 ELSE 0 END) missing, SUM(CASE WHEN m.check_state='SMALL' AND m.void_at IS NULL AND c.deleted_at IS NULL THEN 1 ELSE 0 END) small, SUM(CASE WHEN m.void_why='UNDO' THEN 1 ELSE 0 END) undone`;
  const put = (x, r) => { for (const k of ['branch', 'till', 'missing', 'small', 'undone']) x[k] = Number(r[k]); };
  for (const r of db.prepare(`SELECT m.branch_id AS id, b.branch_name AS name, ${SUMS} FROM stamp_marks m JOIN stamp_cards c ON c.id=m.card_id LEFT JOIN branches b ON b.id=m.branch_id WHERE m.kind<>'CORRECTION' AND m.biz_date>=? GROUP BY m.branch_id, b.branch_name`).all(from)) put(of(byBranch, r.id, r.name), r);
  for (const r of db.prepare(`SELECT m.user_id AS id, u.name AS name, ${SUMS} FROM stamp_marks m JOIN stamp_cards c ON c.id=m.card_id JOIN users u ON u.id=m.user_id WHERE m.kind='BRANCH' AND m.biz_date>=? GROUP BY m.user_id, u.name`).all(from)) put(of(byUser, r.id, r.name), r);
  for (const [map, col, join] of [[byBranch, 'used_branch_id', 'branches'], [byUser, 'used_by', 'users']]) {
    for (const r of db.prepare(`SELECT r.${col} AS id, x.${join === 'users' ? 'name' : 'branch_name'} AS name, COUNT(*) n, SUM(r.cost_h) cost FROM stamp_rewards r LEFT JOIN ${join} x ON x.id=r.${col} WHERE r.used_at>=? GROUP BY r.${col}, x.${join === 'users' ? 'name' : 'branch_name'}`).all(t0)) Object.assign(of(map, r.id, r.name), { rewards: Number(r.n), cost_h: Number(r.cost) });
  }
  const list = (map) => [...map.values()].sort((a, b) => b.branch + b.till - a.branch - a.till || String(a.name).localeCompare(String(b.name)));
  const branches = list(byBranch), total = (k) => branches.reduce((a, b) => a + b[k], 0);
  const doubt = db.prepare(`SELECT m.id, m.card_id, m.biz_date, m.receipt, m.check_state, m.created_at AS at, o.total_h, b.branch_name, u.name AS by_name, c.name, c.phone_enc FROM stamp_marks m JOIN stamp_cards c ON c.id=m.card_id
    LEFT JOIN branches b ON b.id=m.branch_id LEFT JOIN users u ON u.id=m.user_id LEFT JOIN lw_orders o ON o.order_ref=m.order_ref WHERE m.check_state IN ('MISSING','SMALL') AND m.void_at IS NULL AND c.deleted_at IS NULL AND m.biz_date>=? ORDER BY m.biz_date DESC, m.id DESC LIMIT ${SHOWN}`).all(from);
  return { days, from, to, keys: C.keysConfigured(env), wallet: require('./stampwallet').status(env), program: p ? pub(p) : null, defaults: p ? null : pub(DEFAULTS),
    totals: { cards: one('SELECT COUNT(*) n FROM stamp_cards WHERE deleted_at IS NULL'), new_cards: total('cards'), stamps: total('branch') + total('till'), to_check: one("SELECT COUNT(*) n FROM stamp_marks m JOIN stamp_cards c ON c.id=m.card_id WHERE m.check_state IN ('MISSING','SMALL') AND m.void_at IS NULL AND c.deleted_at IS NULL AND m.biz_date>=?", from), rewards: total('rewards'), cost_h: total('cost_h'),
      waiting: one(`SELECT COUNT(*) n FROM stamp_rewards WHERE ${OPEN} AND ends_on>=?`, to) },
    branches, people: list(byUser), doubt: doubt.map(({ phone_enc, ...x }) => ({ ...x, phone: masked(phone_enc) })), shown: SHOWN,
    codes: db.prepare('SELECT branch_code AS code, branch_name AS name FROM branches WHERE active=1 ORDER BY branch_name').all() };
}
const pub = (p) => ({ name_en: p.name_en, name_ar: p.name_ar, need: p.need, reward_en: p.reward_en, reward_ar: p.reward_ar, cost_h: p.cost_h, min_h: p.min_h, day_max: p.day_max, valid_days: p.valid_days, active: !!p.active, auto_on: !!p.auto_on });

/** One card with everything that happened on it. */
function cardView(db, user, id) {
  office(user);
  const c = cardById(db, id), p = program(db), today = riyadhDay(now());
  return { id: c.id, code: codeText(c.code), name: c.name, phone: masked(c.phone_enc), since: c.created_at, confirmed: !!c.confirmed_at, stamps: Math.max(0, held(db, c.id)), owes: Math.max(0, -held(db, c.id)), need: p?.need ?? DEFAULTS.need,
    joined_branch: c.joined_branch_id ? db.prepare('SELECT branch_name FROM branches WHERE id=?').get(c.joined_branch_id).branch_name : null,
    marks: db.prepare(`SELECT m.id, m.kind, m.n, m.biz_date, m.receipt, m.check_state, m.note, m.created_at AS at, m.void_at, m.void_why, b.branch_name, u.name AS by_name, v.name AS void_by_name FROM stamp_marks m
      LEFT JOIN branches b ON b.id=m.branch_id LEFT JOIN users u ON u.id=m.user_id LEFT JOIN users v ON v.id=m.void_by WHERE m.card_id=? ORDER BY m.id DESC LIMIT ${SHOWN}`).all(c.id),
    rewards: db.prepare(`SELECT r.id, r.reward_en, r.reward_ar, r.stamps, r.ready_at, r.ends_on, r.used_at, r.void_at, b.branch_name, u.name AS by_name FROM stamp_rewards r LEFT JOIN branches b ON b.id=r.used_branch_id LEFT JOIN users u ON u.id=r.used_by
      WHERE r.card_id=? ORDER BY r.id DESC LIMIT ${SHOWN}`).all(c.id).map((r) => ({ ...r, state: r.void_at ? 'BACK' : r.used_at ? 'USED' : r.ends_on < today ? 'ENDED' : 'READY' })) };
}
function search(db, user, b = {}) { office(user); const c = findCard(db, b); return { card: c ? cardView(db, user, c.id) : null }; }
function correct(db, user, id, b = {}, at = now()) {
  office(user);
  const c = cardById(db, id), n = whole(b.n, -30, 30, 'Add or take back 1 to 30 stamps'), note = text(b.note, 'The reason', 200, true);
  if (!n) throw bad('Add or take back 1 to 30 stamps');
  if (!program(db)) throw conflict('Save the rules of the card first');
  db.tx(() => {
    touch(db, c.id, at);
    const free = Number(db.prepare(`SELECT COALESCE(SUM(stamps),0) n FROM stamp_rewards WHERE card_id=? AND ${OPEN} AND ends_on>=?`).get(c.id, riyadhDay(at)).n);
    if (n < 0 && held(db, c.id) + free + n < 0) throw conflict('The card does not have that many stamps');
    db.prepare("INSERT INTO stamp_marks (card_id, kind, n, biz_date, user_id, note, created_at) VALUES (?,'CORRECTION',?,?,?,?,?)").run(c.id, n, riyadhDay(at), user.id, note, at);
    settle(db, c.id, at);
    audit(db, user, 'UPDATE', 'stamp_card', c.id, `Loyalty card: ${n > 0 ? '+' : ''}${n} stamps, ${note}`);
  });
  return cardView(db, user, c.id);
}
function voidMark(db, user, id, b = {}, at = now()) {
  office(user);
  const m = db.prepare('SELECT * FROM stamp_marks WHERE id=?').get(S.id(id, 'stamp')), note = text(b.note, 'The reason', 200, true);
  if (!m) throw notFound('Stamp not found');
  const c = cardById(db, m.card_id);
  if (m.void_at) throw conflict('This stamp was already taken back');
  db.tx(() => { takeBack(db, m, user, note, at); audit(db, user, 'UPDATE', 'stamp_card', c.id, `Loyalty stamp ${m.id} taken back: ${note}`); });
  return cardView(db, user, c.id);
}
function removeCard(db, user, id, at = now()) { office(user); erase(db, cardById(db, id), user, at); return { ok: true }; }

module.exports = { saveProgram, switchProgram, overview, cardView, search, correct, voidMark, removeCard, branchHome, find, openForCustomer, mustHold, link, give, useReward, undo, poster, join, byToken, erase, hourly,
  program, held, ready, codeText, readCode, flat, orderOf, bizDay, UNDO_MIN, JOINS_AN_HOUR, DEFAULTS };
