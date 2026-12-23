'use strict';
// Customer insights: the exact rules from the handover brief (Part 7), as pure functions with no database and no I/O.
// Everything here works on numbers, dates and hashes; nothing here logs or stores a phone number.

const crypto = require('node:crypto');

/* ---------- 7.2 Phone numbers ---------- */

const DIGIT_MAP = { '٠': '0', '١': '1', '٢': '2', '٣': '3', '٤': '4', '٥': '5', '٦': '6', '٧': '7', '٨': '8', '٩': '9',
  '۰': '0', '۱': '1', '۲': '2', '۳': '3', '۴': '4', '۵': '5', '۶': '6', '۷': '7', '۸': '8', '۹': '9' };

/**
 * Normalises a raw phone value. Returns { kind, e164? } where kind is one of
 * 'mobile' (valid Saudi mobile, e164 = '+9665XXXXXXXX'), 'suspect', 'landline', 'too_short', 'other', 'empty'.
 */
function normalizePhone(raw) {
  if (raw === null || raw === undefined) return { kind: 'empty' };
  let s = String(raw).replace(/[٠-٩۰-۹]/g, (d) => DIGIT_MAP[d]).replace(/\D/g, '');
  if (!s) return { kind: 'empty' };
  if (s.startsWith('00')) s = s.slice(2);
  if (s.startsWith('966')) s = s.slice(3);
  s = s.replace(/^0+/, '');
  if (/^5\d{8}$/.test(s)) {
    const distinct = new Set(s).size;
    if (distinct <= 2 || /000000|1234567|9876543/.test(s)) return { kind: 'suspect' };
    return { kind: 'mobile', e164: `+966${s}` };
  }
  if (/^1\d{7,8}$/.test(s)) return { kind: 'landline' };
  if (s.length < 7) return { kind: 'too_short' };
  return { kind: 'other' };
}

/** '+966551234567' -> '+966 5•• ••• 567' */
function maskPhone(e164) {
  const m = /^\+966(5)\d{5}(\d{3})$/.exec(String(e164 || ''));
  return m ? `+966 ${m[1]}•• ••• ${m[2]}` : '•••';
}

/** '+966551234567' -> '966551234567' (the form the sending platform expects) */
const fileForm = (e164) => String(e164).replace(/^\+/, '');

/* ---------- Keys: keyed hash and encryption (keys come from the environment only) ---------- */

function keyFrom(v, name) {
  if (!v) throw Object.assign(new Error(`${name} is not set`), { code: 'CRM_KEYS' });
  const b = /^[0-9a-f]{64}$/i.test(v) ? Buffer.from(v, 'hex') : Buffer.from(v, 'base64');
  if (b.length !== 32) throw Object.assign(new Error(`${name} must be 32 bytes (64 hex characters)`), { code: 'CRM_KEYS' });
  return b;
}

/**
 * Keys from the environment: the shared customer-key secret (CUSTOMER_KEY_SECRET, the same one the LazyWait store uses) and the
 * 32-byte encryption key for stored numbers (CRM_PHONE_ENC_KEY, Customer insights only).
 */
function keysFromEnv(env = process.env) {
  if (!env.CUSTOMER_KEY_SECRET) throw Object.assign(new Error('CUSTOMER_KEY_SECRET is not set'), { code: 'CRM_KEYS' });
  return { hash: String(env.CUSTOMER_KEY_SECRET), enc: keyFrom(env.CRM_PHONE_ENC_KEY, 'CRM_PHONE_ENC_KEY') };
}
const keysConfigured = (env = process.env) => !!(env.CUSTOMER_KEY_SECRET && env.CRM_PHONE_ENC_KEY);

/** The shared 12-hex customer key (lwstore.customerKey), so Customer insights joins straight onto lw_orders.customer_key. */
const phoneHash = (keys, e164) => require('./lwstore').customerKey(e164, keys.hash);

function encryptPhone(keys, e164) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', keys.enc, iv);
  const ct = Buffer.concat([c.update(e164, 'utf8'), c.final()]);
  return `v1:${iv.toString('base64')}:${c.getAuthTag().toString('base64')}:${ct.toString('base64')}`;
}
function decryptPhone(keys, blob) {
  const [v, iv, tag, ct] = String(blob).split(':');
  if (v !== 'v1') throw new Error('unknown phone encryption version');
  const d = crypto.createDecipheriv('aes-256-gcm', keys.enc, Buffer.from(iv, 'base64'));
  d.setAuthTag(Buffer.from(tag, 'base64'));
  return Buffer.concat([d.update(Buffer.from(ct, 'base64')), d.final()]).toString('utf8');
}

/* ---------- Dates (Riyadh calendar days, UTC+3, no DST) ---------- */

const riyadhDay = (isoUtc) => new Date(new Date(isoUtc).getTime() + 3 * 3600e3).toISOString().slice(0, 10);
const dayNum = (d) => Math.round(Date.parse(`${d}T00:00:00Z`) / 86400e3);
const daysBetween = (a, b) => dayNum(b) - dayNum(a);
const addDays = (d, n) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86400e3).toISOString().slice(0, 10);

/* ---------- 7.1 Order kinds ---------- */

/** sale | zero | refund | void | unpaid | other, from a list_orders row. */
function orderKind(o) {
  const st = String(o.status || '').toLowerCase();
  if (st === 'void') return 'void';
  if (st === 'refunded') return 'refund';
  if (st === 'unpaid') return 'unpaid';
  if (st === 'paid') return Number(o.total) > 0 ? 'sale' : Number(o.total) === 0 ? 'zero' : 'refund';
  return 'other';
}

/* ---------- 7.4 Channel ---------- */

const APP_WORDS = ['locate', 'hunger station', 'hungerstation', 'keeta', 'jahez', 'to you', 'toyou', 'mrsool', 'noon', 'koinz'];
const PICKUP_WORDS = ['pickup', 'pick up', 'pick-up', 'takeaway', 'take away', 'استلام', 'سفري'];

/** 'delivery_app' | 'pickup' | 'own_delivery' | 'dine_in' | 'unknown' */
function orderChannel({ payments = [], order_type } = {}) {
  for (const p of payments) {
    const m = String(p?.method || '').toLowerCase();
    if (APP_WORDS.some((w) => m.includes(w))) return 'delivery_app';
  }
  const t = String(order_type || '').trim().toLowerCase();
  if (PICKUP_WORDS.includes(t)) return 'pickup';
  if (t === 'delivery' || t === 'توصيل') return 'own_delivery';
  if (t === 'dine_in' || t === 'dine in' || t === 'محلي') return 'dine_in';
  return 'unknown';
}

/** Most frequent channel; ties go to the order below (pickup first, delivery app last). */
function topChannel(channels) {
  const order = ['pickup', 'own_delivery', 'dine_in', 'unknown', 'delivery_app'];
  const n = {};
  for (const c of channels) n[c] = (n[c] || 0) + 1;
  let best = null;
  for (const c of order) if (n[c] && (best === null || n[c] > n[best])) best = c;
  return best;
}

/* ---------- 7.3 Shared numbers ---------- */

/** { orders, activeDays, manual? } -> true when the number is a staff, branch or relay phone. manual (true/false) wins. */
function isShared({ orders, activeDays, manual }) {
  if (manual === true || manual === false) return manual;
  if (orders >= 2000) return true;
  return activeDays > 0 && orders / activeDays >= 6;
}

/* ---------- 7.5 Lifecycle stage (rule set E v1) ---------- */

function median(a) {
  const s = [...a].sort((x, y) => x - y);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/** visitDays: sorted unique 'YYYY-MM-DD'; asOf: 'YYYY-MM-DD'. Returns { stage, usualGap, cutoff, recency }. */
function lifecycle(visitDays, asOf) {
  const v = [...new Set(visitDays)].sort();
  if (!v.length) return { stage: null, usualGap: null, cutoff: null, recency: null };
  const gaps = v.slice(1).map((d, i) => daysBetween(v[i], d));
  const E = Math.max(1, v.length >= 3 ? median(gaps) : 33);
  const C = Math.max(180, 5 * E);
  const recency = daysBetween(v[v.length - 1], asOf);
  const sinceFirst = daysBetween(v[0], asOf);
  const gapBeforeLast = gaps.length ? gaps[gaps.length - 1] : null;
  let stage;
  if (gapBeforeLast !== null && gapBeforeLast > C && recency <= 30) stage = 'reactivated';
  else if (sinceFirst <= 30) stage = 'new';
  else if (recency <= 2 * E) stage = 'active';
  else if (recency <= 3 * E) stage = 'reduced';
  else if (recency <= C) stage = 'at_risk';
  else stage = 'lapsed';
  return { stage, usualGap: E, cutoff: C, recency };
}

/* ---------- 7.6 RFM bands ---------- */

/** Quintile scores 1..5 for values (higher value -> higher score); ties share a score. */
function quintiles(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const n = sorted.length;
  const firstIdx = new Map();
  sorted.forEach((v, i) => { if (!firstIdx.has(v)) firstIdx.set(v, i); });
  return values.map((v) => Math.min(5, Math.floor((firstIdx.get(v) / n) * 5) + 1));
}
const frequencyBand = (visitDays) => (visitDays >= 10 ? 5 : visitDays >= 5 ? 4 : visitDays >= 3 ? 3 : visitDays === 2 ? 2 : 1);

/* ---------- 7.7 Favourite meal ---------- */

const FAV_CATEGORIES = ['meals', 'sandwich'];
/** lines: [{ menu_item_id, quantity }], categoryOf: id -> category name. Returns the menu_item_id or null. */
// lines may already be added up per meal in the database.
function favouriteMeal(lines, categoryOf) {
  const q = new Map();
  for (const l of lines) {
    const cat = String(categoryOf(l.menu_item_id) || '').trim().toLowerCase();
    if (!FAV_CATEGORIES.includes(cat)) continue;
    q.set(l.menu_item_id, (q.get(l.menu_item_id) || 0) + Number(l.quantity || 0));
  }
  let best = null;
  for (const [id, n] of q) if (n > 0 && (best === null || n > q.get(best) || (n === q.get(best) && String(id) < String(best)))) best = id;
  return best;
}

/* ---------- 6.1 Level draw ---------- */

/** Splits customer ids into `levels` near-equal random levels, repeatably. Returns Map(id -> level). */
function drawLevels(campaignKey, customerIds, levels = 10) {
  const keyed = customerIds.map((id) => ({ id, h: crypto.createHash('md5').update(`${campaignKey}:spicymeal-levels-v2:${id}`).digest('hex') }));
  keyed.sort((a, b) => (a.h < b.h ? -1 : a.h > b.h ? 1 : String(a.id) < String(b.id) ? -1 : 1));
  const out = new Map();
  keyed.forEach((k, i) => out.set(k.id, (i % levels) + 1));
  return out;
}

/** Splits by fixed sizes instead (e.g. Campaign 4: [500, rest]). The last size may be null for "the rest". */
function drawSized(campaignKey, customerIds, sizes) {
  const keyed = customerIds.map((id) => ({ id, h: crypto.createHash('md5').update(`${campaignKey}:spicymeal-levels-v2:${id}`).digest('hex') }))
    .sort((a, b) => (a.h < b.h ? -1 : a.h > b.h ? 1 : String(a.id) < String(b.id) ? -1 : 1));
  const out = new Map();
  let i = 0;
  sizes.forEach((size, li) => {
    const end = size === null ? keyed.length : Math.min(keyed.length, i + size);
    for (; i < end; i++) out.set(keyed[i].id, li + 1);
  });
  return out;
}

/* ---------- 7.8 Measuring a level ---------- */

/** Lift in percentage points with the unpooled 95% range. */
function lift({ returned1, n1, returned2, n2 }) {
  if (!n1 || !n2) return { available: false, reason: 'a group is empty' };
  const p1 = returned1 / n1, p2 = returned2 / n2;
  const se = Math.sqrt((p1 * (1 - p1)) / n1 + (p2 * (1 - p2)) / n2);
  const d = p1 - p2;
  const lo = (d - 1.959964 * se) * 100, hi = (d + 1.959964 * se) * 100;
  const verdict = lo > 0 ? 'more' : hi < 0 ? 'fewer' : 'unclear';
  return { available: true, rate1: p1 * 100, rate2: p2 * 100, lift: d * 100, low: lo, high: hi, verdict };
}

/* ---------- 6.2 Offer validity ---------- */

const AR_MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
const EN_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** Last valid day = send day + 13, as '24 نوفمبر' / '24 Nov'. */
function validUntil(sendDay) {
  const d = addDays(sendDay, 13);
  const m = Number(d.slice(5, 7)) - 1, day = Number(d.slice(8, 10));
  return { date: d, ar: `${day} ${AR_MONTHS[m]}`, en: `${day} ${EN_MONTHS[m]}` };
}

module.exports = {
  FAV_CATEGORIES,
  normalizePhone, maskPhone, fileForm,
  keysFromEnv, keysConfigured, phoneHash, encryptPhone, decryptPhone,
  riyadhDay, daysBetween, addDays,
  orderKind, orderChannel, topChannel, isShared,
  lifecycle, quintiles, frequencyBand, favouriteMeal,
  drawLevels, drawSized, lift, validUntil,
};
