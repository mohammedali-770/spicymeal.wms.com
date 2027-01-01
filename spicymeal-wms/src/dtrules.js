'use strict';
// Delivery drivers (LazyWait): the rules that turn one LazyWait order into a class, a status and (when it is one) an exact
// driver name. Pure functions, no database. Ported from the stand-alone SpicyMeal Driver Tracker (Python, rules version
// 2026-11-prior-project-v1) with the additions of rules version 2026-12-erp-v1 (Locate source, dine_in, call-center deliveries).
//
// "Driver" here means a restaurant delivery driver named in a LazyWait order. It has nothing to do with the warehouse truck
// drivers (the DRIVER login and the drivers table of the ERP).
//
// The one rule that matters most: a driver is the exact text of the order type with the whitespace at both ends removed.
// Nothing else is ever changed: no merging, spelling correction, letter normalisation, case folding or fuzzy matching.
// compareKey / lev / similarPairs exist only to list similar names for a person to look at; they never group or count.

const RULES_VERSION = '2026-12-erp-v1';

const GENERIC_DELIVERY = new Set(['delivery', 'توصيل']);
const GENERIC_PICKUP = new Set(['pickup', 'استلام', 'سفري', 'takeaway', 'take away', 'dine in', 'dine-in', 'dine_in', 'محلي', 'table', 'طاولة']);
// Latin channel / system words: never a person when they appear as a whole word anywhere in the value.
const NON_NAME_LATIN = new Set(['locate', 'jahez', 'hungerstation', 'keeta', 'mrsool', 'toyou', 'careem', 'talabat', 'deliverect',
  'lazywait', 'app', 'online', 'test', 'free', 'staff', 'pickup', 'delivery']);
// Arabic channel / system words: only when they are the whole value, because several are also given names (كريم = Karim).
const NON_NAME_ARABIC_WHOLE = new Set(['تطبيق', 'جاهز', 'هنقرستيشن', 'كيتا', 'مرسول', 'لوكيت', 'طلبات', 'كريم', 'اونلاين',
  'تجربة', 'اختبار', 'مجاني', 'مجاناً', 'موظف']);

const CLASSES = ['DRV', 'LWA', 'LOC', 'UNK', 'PCK', 'OTH'];
const STATUSES = ['P', 'O', 'V', 'R', 'U'];
const STATUS_OF = { paid: 'P', unpaid: 'O', void: 'V', refunded: 'R' };
const PHONE_MIN_DIGITS = 7;

const DIGIT = /\p{Nd}/u;
const DIGIT_RUN = /\p{Nd}+/gu;

/** The only text operation ever applied to a driver name. */
const trim = (s) => (s == null ? '' : String(s)).trim();
/** Number of digit characters in any script (0-9, Arabic-Indic ٠-٩, Persian ۰-۹ …), whatever separates them. */
const digitCount = (v) => { let n = 0; for (const ch of v == null ? '' : String(v)) if (DIGIT.test(ch)) n++; return n; };
const isPhoneLike = (v) => digitCount(v) >= PHONE_MIN_DIGITS;
/** Every run of digits becomes one mark; everything else is kept. */
const maskDigits = (v, mark = '#') => (v == null ? '' : String(v)).replace(DIGIT_RUN, mark);
/** LazyWait status word → P / O / V / R, anything else → U. */
const statusCode = (s) => STATUS_OF[s] || 'U';

const words = (t) => t.split(/\s+/u).filter(Boolean);

/** [ok, why]: can this (non generic) order type be a person's name? */
function isNameLike(v) {
  const t = trim(v);
  if (!t || [...t].length > 40) return [false, 'empty or too long'];
  if (words(t.toLowerCase()).some((w) => NON_NAME_LATIN.has(w)) || NON_NAME_ARABIC_WHOLE.has(t)) return [false, 'is or contains a channel/system word'];
  for (const ch of t) {
    if (/\s/u.test(ch) || DIGIT.test(ch) || /\p{L}|\p{Mn}/u.test(ch) || "'.-".includes(ch)) continue;
    return [false, 'contains symbols'];
  }
  if (words(t).length > 5) return [false, 'too many words'];
  return [true, ''];
}

// Payments, as get_order gives them ({method, amount, is_cash}), or as the old LazyWait API did (payment_type_id, name_lan_p …).
const payText = (p) => [p?.method, p?.payment_type_id, p?.name_lan_p, p?.name_lan_s].filter(Boolean).join(' ').toLowerCase();
const pays = (o) => (Array.isArray(o.payments) ? o.payments : Array.isArray(o.order_payments) ? o.order_payments : []);
const hasLocatePayment = (o) => pays(o).some((p) => payText(p).includes('locate'));
const deliverectChannels = (o) => pays(o).map((p) => String(p?.payment_type_id || p?.method || ''))
  .filter((id) => id.startsWith('ONLINE_CARD_')).map((id) => id.slice('ONLINE_CARD_'.length));

// Was a member of staff on the order? true / false / null (not looked up). From get_order's cashier (or the old API's user_name).
// Only the yes/no is ever kept, never the name.
function staffPresent(o) {
  if (o.staff_present === true || o.staff_present === false) return o.staff_present;
  if ('cashier' in o) return !!trim(typeof o.cashier === 'object' && o.cashier ? o.cashier.name : o.cashier);
  if ('user_name' in o) return !!trim(o.user_name);
  return null;
}

// Orders sent through LazyWait's API: its own app (LWAPI) and, under its own name, the Spicy Meal app. Until that name was used, the
// Spicy Meal app's orders came as LWAPI too, so both are read by the same rules.
const API_SOURCES = ['LWAPI', 'Spicy Meal App'];
const fromApi = (source) => API_SOURCES.includes(source);
// The sources whose generic deliveries need get_order, for the SQL of the collector and the order sync.
const DETAIL_SOURCES_SQL = [...API_SOURCES, 'DELIVERECT'].map((s) => `'${s}'`).join(',');

/** Does this generic delivery need get_order (payments, cashier) before it can be classified? */
function needsDetail(o) {
  const tl = trim(o.order_type).toLowerCase();
  return GENERIC_DELIVERY.has(tl) && (fromApi(o.source) || o.source === 'DELIVERECT');
}

/** The three classification rules: { cls, flag, reason }. */
function classifyRules(o) {
  const t = trim(o.order_type);
  const tl = t.toLowerCase();
  const src = o.source || null;
  if (GENERIC_DELIVERY.has(tl)) {
    if (src === 'Locate') return { cls: 'LOC', flag: null, reason: 'Delivery from the Locate app' };
    if (src === 'DELIVERECT') {
      if (hasLocatePayment(o)) return { cls: 'LOC', flag: null, reason: 'Deliverect order paid "Online - Locate"' };
      const ch = deliverectChannels(o);
      if (ch.length) return { cls: 'UNK', flag: 'deliverect_other_channel', reason: `Deliverect order from channel "${ch.join(', ')}" (not Locate)` };
      return { cls: 'UNK', flag: 'deliverect_no_channel', reason: 'Deliverect order without a channel' };
    }
    const staff = staffPresent(o);
    const appPay = pays(o).some((p) => payText(p).includes('lazywait app'));
    if ((fromApi(src) && staff === false) || appPay) {
      if (hasLocatePayment(o)) return { cls: 'OTH', flag: 'conflict', reason: 'Conflicting: LazyWait App and Locate indicators' };
      return { cls: 'LWA', flag: null, reason: 'Placed through the LazyWait app without staff' };
    }
    if (fromApi(src) && staff === null) return { cls: 'UNK', flag: 'app_check_missing', reason: 'LazyWait API delivery whose order detail could not be read' };
    return { cls: 'UNK', flag: 'staff_generic_delivery', reason: `Generic delivery entered by staff (${src || 'no source'}); no driver name` };
  }
  if (GENERIC_PICKUP.has(tl)) return { cls: 'PCK', flag: null, reason: 'Pickup / in-store' };
  const [ok, why] = isNameLike(t);
  if (!ok) return { cls: 'OTH', flag: 'unidentified_type', reason: `Order type is not a driver name (${why})` };
  if (src === 'DELIVERECT' || src === 'Locate' || hasLocatePayment(o)) return { cls: 'OTH', flag: 'conflict', reason: 'Driver name on an aggregator (Deliverect / Locate) order' };
  return { cls: 'DRV', flag: null, reason: 'Order type is a driver name' };
}

/**
 * Classify one order: the three rules plus the privacy guard.
 * Returns { cls, flag, reason, driver, type } where driver is the exact name (DRV only) and type is the order type as it may be
 * stored (digit runs masked when the value is phone-like).
 */
function classify(o) {
  const raw = o.order_type == null ? '' : String(o.order_type);
  const t = trim(raw);
  let r = classifyRules(o);
  let type = raw;
  if ((r.cls === 'DRV' || r.cls === 'OTH') && isPhoneLike(t)) {
    r = { cls: 'OTH', flag: 'phone_like_type', reason: 'Order type looks like a phone number; not stored as a driver name' };
    type = maskDigits(raw);
  }
  return { ...r, driver: r.cls === 'DRV' ? t : null, type };
}

// ───────────────────────── personal data ─────────────────────────
// Only these fields of a LazyWait order are ever kept. Everything else (customer name, phone, address, notes, cashier name,
// items …) is dropped here, before anything is stored or logged.
const KEEP = ['order_ref', 'order_number', 'date', 'branch_id', 'status', 'fulfillment_status', 'order_type', 'source',
  'total', 'subtotal', 'vat', 'discount', 'tip'];
function cleanOrder(o) {
  const out = {};
  for (const k of KEEP) if (o && o[k] !== undefined) out[k] = o[k];
  const sp = o ? staffPresent(o) : null;
  if (sp !== null) out.staff_present = sp;
  if (o && Array.isArray(o.payments)) out.payments = o.payments.map((p) => ({ method: p?.method == null ? null : String(p.method).slice(0, 80) }));
  return out;
}

// ───────────────────────── days and slots (Asia/Riyadh, UTC+3, no DST) ─────────────────────────
const TZ_MS = 3 * 3600e3;
const SLOTS = ['13:00', '14:00', '15:00', '16:00', '17:00', '18:00', '19:00', '20:00', '21:00', '22:00', '23:00', '00:00', '01:00'];
const KIND_RANK = { live: 0, late: 1, manual: 2, recovered: 3 };
const isDate = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`));
const addDays = (d, n) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
/** Riyadh calendar date of a UTC instant (ISO string or ms). */
function opDate(utc) {
  const ms = typeof utc === 'number' ? utc : Date.parse(utc);
  if (!Number.isFinite(ms)) return null;
  return new Date(ms + TZ_MS).toISOString().slice(0, 10);
}
/** Riyadh midnight of a date, as UTC ms. */
const dayStart = (d) => Date.parse(`${d}T00:00:00Z`) - TZ_MS;
const dayEnd = (d) => dayStart(addDays(d, 1));
function checkSlot(slot) { if (!SLOTS.includes(slot)) throw new Error(`unknown slot ${slot}`); }
/** The real time of a slot, UTC ms. 00:00 and 01:00 happen on the next calendar day but belong to opDate. */
function slotAt(d, slot) {
  checkSlot(slot);
  const h = Number(slot.slice(0, 2));
  return dayStart(h < 13 ? addDays(d, 1) : d) + h * 3600e3;
}
/** A slot's snapshot holds orders created from the start of the day up to min(slot time, end of day). */
const cutoff = (d, slot) => Math.min(slotAt(d, slot), dayEnd(d));
/** Which slot a run at this moment belongs to: {op_date, slot} or null (02:00 to 12:59, no slot). */
function resolveSlot(nowMs) {
  const local = new Date(nowMs + TZ_MS);
  const h = local.getUTCHours();
  const d = local.toISOString().slice(0, 10);
  if (h >= 13) return { op_date: d, slot: `${String(h).padStart(2, '0')}:00` };
  if (h <= 1) return { op_date: addDays(d, -1), slot: `0${h}:00` };
  return null;
}
/** live up to 20 min late, late up to 59 min, otherwise recovered; manual runs are manual. */
function snapshotKind(latenessS, trigger) {
  if (trigger === 'recovery') return 'recovered';
  if (latenessS > 3540) return 'recovered';
  if (trigger === 'manual') return 'manual';
  return latenessS <= 1200 ? 'live' : 'late';
}
/** The canonical snapshot of one slot: success beats partial, then live > late > manual > recovered, then the latest retrieval. */
function canonical(snaps) {
  const ok = snaps.filter((s) => s.status === 'success' || s.status === 'partial');
  ok.sort((a, b) => (a.status === b.status ? 0 : a.status === 'success' ? -1 : 1)
    || KIND_RANK[a.kind] - KIND_RANK[b.kind]
    || (a.retrieved_at < b.retrieved_at ? 1 : a.retrieved_at > b.retrieved_at ? -1 : 0));
  return ok[0] || null;
}

// ───────────────────────── similar names (for a person to look at; never grouping) ─────────────────────────
function compareKey(name) {
  let k = trim(name).toLowerCase();
  for (const [a, b] of [['أ', 'ا'], ['إ', 'ا'], ['آ', 'ا'], ['ى', 'ي'], ['ة', 'ه'], ['ـ', ''], [' ', '']]) k = k.split(a).join(b);
  return k;
}
function lev(a, b) {
  a = [...a]; b = [...b];
  if (Math.abs(a.length - b.length) > 2) return 9;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) cur.push(Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] !== b[j - 1] ? 1 : 0)));
    prev = cur;
  }
  return prev[b.length];
}
function similarPairs(names) {
  const list = [...new Set(names)].sort();
  const keys = new Map(list.map((n) => [n, compareKey(n)]));
  const out = [];
  for (let i = 0; i < list.length; i++) {
    for (let j = i + 1; j < list.length; j++) {
      const a = list[i], b = list[j], ka = keys.get(a), kb = keys.get(b);
      const short = Math.min([...ka].length, [...kb].length) >= 3;
      let reason = null;
      if (ka === kb) reason = 'same_letters';            // differ only by spacing or letter forms (أ/ا, ى/ي, ة/ه)
      else if (short && lev(ka, kb) === 1) reason = 'one_letter';
      else if (short && (ka.includes(kb) || kb.includes(ka))) reason = 'contained';
      if (reason) out.push({ a, b, reason });
    }
  }
  return out;
}

module.exports = {
  RULES_VERSION, CLASSES, STATUSES, SLOTS, PHONE_MIN_DIGITS, GENERIC_DELIVERY, GENERIC_PICKUP,
  trim, digitCount, isPhoneLike, maskDigits, statusCode, isNameLike, classify, classifyRules, needsDetail, fromApi, DETAIL_SOURCES_SQL, staffPresent, cleanOrder,
  isDate, addDays, opDate, dayStart, dayEnd, slotAt, cutoff, resolveSlot, snapshotKind, canonical,
  compareKey, lev, similarPairs,
};
