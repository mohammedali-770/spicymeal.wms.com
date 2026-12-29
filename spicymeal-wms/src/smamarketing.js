'use strict';
// Spicy Meal App: banners and promo codes, changed from the ERP.
// Every change goes through the app's ERP account (src/smaadmin.js), so the app's own rules and database checks
// apply exactly as in its console, and every change is written to the ERP change log with the person who made it.

const crypto = require('crypto');
const S = require('./services');
const A = require('./smaadmin');
const { SmaError } = require('./smaclient');
const { swap } = require('./smamenu');

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const BANNER_BUCKET = 'banner-images';
const PICTURE_TYPES = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
const PICTURE_MAX = 5 * 1024 * 1024; // the app's bucket limit
const ACTIONS = ['none', 'product', 'category'];

const id = (v, what) => { if (!UUID.test(String(v || ''))) throw new SmaError(400, `Choose a valid ${what}`); return String(v).toLowerCase(); }; // what: banner, promo code, item, category
const one = (rows, what) => { if (!Array.isArray(rows) || !rows.length) throw new SmaError(404, `${what} not found in the app`); return rows[0]; }; // what: Banner, Promo code
const yes = (v) => v === true || v === 'true' || v === 'on' || v === '1' || v === 1;
const opt = (v, max) => {
  const s = String(v ?? '').trim();
  if (s.length > max) throw new SmaError(400, `Too long (${max} characters at most)`);
  return s || null;
};
function log(db, user, action, summary, details) {
  S.audit(db, user, action, 'sma', null, summary, details);
}

/** A Riyadh date and time from the form ("2026-12-24T18:00"), or empty, as the moment the app stores. */
function riyadhTime(v) {
  const s = String(v ?? '').trim();
  if (!s) return null;
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(s)) throw new SmaError(400, 'Enter a valid date and time');
  const t = Date.parse(`${s}:00+03:00`);
  if (!Number.isFinite(t)) throw new SmaError(400, 'Enter a valid date and time');
  return new Date(t).toISOString();
}
function dates(body) {
  const starts_at = riyadhTime(body.starts_at), ends_at = riyadhTime(body.ends_at);
  if (starts_at && ends_at && starts_at >= ends_at) throw new SmaError(400, 'The end must be after the start');
  return { starts_at, ends_at };
}
/** A picture sent as a data: URL (JPEG, PNG or WebP), made small in the browser. */
function picture(data) {
  const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(String(data || ''));
  if (!m) throw new SmaError(400, 'Choose a JPEG, PNG or WebP picture');
  const raw = Buffer.from(m[2], 'base64');
  if (!raw.length) throw new SmaError(400, 'Choose a JPEG, PNG or WebP picture');
  if (raw.length > PICTURE_MAX) throw new SmaError(400, 'The picture is too large (5 MB at most)');
  return { raw, type: m[1] };
}

// ───────────── banners ─────────────
/** The fields a banner form sends. What a tap opens: nothing, an item, or a category (kept for banners set that way). */
async function bannerFields(body, s) {
  const action_type = ACTIONS.includes(body.action_type) ? body.action_type : 'none';
  let action_value = null;
  if (action_type === 'product') {
    action_value = id(body.action_value, 'item');
    one(await s.rest('GET', 'products', { query: { select: 'id', id: `eq.${action_value}` } }), 'Item');
  } else if (action_type === 'category') {
    action_value = id(body.action_value, 'category');
    one(await s.rest('GET', 'categories', { query: { select: 'id', id: `eq.${action_value}` } }), 'Category');
  }
  return { title_en: opt(body.title_en, 120), title_ar: opt(body.title_ar, 120), ...dates(body), action_type, action_value };
}
async function storeBanner(s, data) {
  const p = picture(data);
  const path = `banners/${Date.now()}-${crypto.randomUUID()}.${PICTURE_TYPES[p.type]}`;
  const url = await s.upload(BANNER_BUCKET, path, p.raw, p.type);
  return { url, path };
}
async function addBanner(db, user, body, s = A.fromEnv()) {
  const f = await bannerFields(body, s);
  picture(body.data); // checked before anything is stored
  const last = await s.rest('GET', 'homepage_banners', { query: { select: 'sort_order', order: 'sort_order.desc', limit: '1' } });
  const pic = await storeBanner(s, body.data);
  let row;
  try {
    row = one(await s.rest('POST', 'homepage_banners', { body: { ...f, image_url: pic.url, storage_path: pic.path, is_active: body.is_active === undefined ? true : yes(body.is_active), sort_order: (Number(last?.[0]?.sort_order) || 0) + 1 } }), 'Banner');
  } catch (e) { await dropBannerPicture(s, pic.url); throw e; } // the app refused it: do not leave the file behind
  log(db, user, 'sma.banner_add', `App banner added: ${f.title_en || f.title_ar || row.id}`, { banner_id: row.id, ...f });
  return row;
}
/** "On" is saved only when the form sends it, so correcting a title never switches a banner back on. */
async function editBanner(db, user, bannerId, body, s = A.fromEnv()) {
  const bid = id(bannerId, 'banner');
  const patch = await bannerFields(body, s);
  if (body.is_active !== undefined) patch.is_active = yes(body.is_active);
  const row = one(await s.rest('PATCH', 'homepage_banners', { query: { id: `eq.${bid}` }, body: patch }), 'Banner');
  log(db, user, 'sma.banner_edit', `App banner changed: ${patch.title_en || patch.title_ar || bid}`, { banner_id: bid, ...patch });
  return row;
}
async function setBannerOn(db, user, bannerId, body, s = A.fromEnv()) {
  const bid = id(bannerId, 'banner');
  const on = yes(body.active);
  const row = one(await s.rest('PATCH', 'homepage_banners', { query: { id: `eq.${bid}` }, body: { is_active: on } }), 'Banner');
  log(db, user, on ? 'sma.banner_on' : 'sma.banner_off', `App banner ${on ? 'switched on' : 'switched off'}: ${row.title_en || row.title_ar || bid}`, { banner_id: bid });
  return row;
}
async function setBannerPicture(db, user, bannerId, body, s = A.fromEnv()) {
  const bid = id(bannerId, 'banner');
  picture(body.data);
  const before = one(await s.rest('GET', 'homepage_banners', { query: { select: 'title_en,title_ar,image_url', id: `eq.${bid}` } }), 'Banner');
  const pic = await storeBanner(s, body.data);
  try {
    one(await s.rest('PATCH', 'homepage_banners', { query: { id: `eq.${bid}` }, body: { image_url: pic.url, storage_path: pic.path } }), 'Banner');
  } catch (e) { await dropBannerPicture(s, pic.url); throw e; }
  await dropBannerPicture(s, before.image_url);
  log(db, user, 'sma.banner_picture', `App banner picture changed: ${before.title_en || before.title_ar || bid}`, { banner_id: bid, image_url: pic.url });
  return { ok: true, image_url: pic.url };
}
async function deleteBanner(db, user, bannerId, s = A.fromEnv()) {
  const bid = id(bannerId, 'banner');
  const row = one(await s.rest('DELETE', 'homepage_banners', { query: { id: `eq.${bid}` } }), 'Banner');
  await dropBannerPicture(s, row.image_url);
  log(db, user, 'sma.banner_delete', `App banner deleted: ${row.title_en || row.title_ar || bid}`, { banner_id: bid });
  return { ok: true };
}
/** One place up or down in the order customers see; the neighbours are renumbered so equal numbers cannot tie. */
async function moveBanner(db, user, bannerId, body, s = A.fromEnv()) {
  const bid = id(bannerId, 'banner');
  const dir = body.dir === 'up' ? -1 : body.dir === 'down' ? 1 : 0;
  if (!dir) throw new SmaError(400, 'Choose up or down');
  const list = await s.rest('GET', 'homepage_banners', { query: { select: 'id,sort_order', order: 'sort_order.asc,created_at.desc' } });
  const ids = swap(list.map((r) => r.id), bid, dir);
  if (!ids) return { ok: true };
  const was = new Map(list.map((r) => [r.id, Number(r.sort_order)]));
  for (const [i, x] of ids.entries()) if (was.get(x) !== i + 1) await s.rest('PATCH', 'homepage_banners', { query: { id: `eq.${x}` }, body: { sort_order: i + 1 } });
  log(db, user, 'sma.banner_move', `App banner moved ${body.dir}`, { banner_id: bid });
  return { ok: true };
}
/** Removes one of the app's own banner files when no banner points at it any more. Never fails the change. */
async function dropBannerPicture(s, url) {
  const path = s.pathOf(BANNER_BUCKET, url);
  if (!path) return; // a picture from elsewhere: not ours to remove
  try {
    const used = await s.rest('GET', 'homepage_banners', { query: { select: 'id', image_url: `like.*${path}*`, limit: '1' } });
    if (used.length) return;
    await s.remove(BANNER_BUCKET, [path]);
  } catch { /* left behind, not a failure */ }
}

// ───────────── promo codes ─────────────
const money = (v, what, { required = false, max = 100000 } = {}) => {
  const t = String(v ?? '').trim();
  if (!t) { if (required) throw new SmaError(400, `Enter the ${what}`); return null; } // what: discount
  const n = Number(t); // the typed text decides the decimals: in floating point 8.2 * 100 is 819.9999999999999
  if (!/^\d+(\.\d{1,2})?$/.test(t) || n > max) throw new SmaError(400, 'Enter an amount in SAR (0 or more, at most 2 decimals)');
  return n;
};
function couponFields(body) {
  const code = String(body.code ?? '').trim().toUpperCase();
  if (code.length < 3 || code.length > 32 || !/^[A-Z0-9_-]+$/.test(code)) throw new SmaError(400, 'The code must be 3 to 32 letters, numbers, - or _');
  const type = body.type === 'fixed' ? 'fixed' : body.type === 'percentage' ? 'percentage' : null;
  if (!type) throw new SmaError(400, 'Choose a percentage or a fixed amount');
  const value = money(body.value, 'discount', { required: true });
  if (value <= 0) throw new SmaError(400, 'The discount must be more than 0');
  if (type === 'percentage' && value > 100) throw new SmaError(400, 'A percentage is 100 at most');
  const limitText = String(body.usage_limit ?? '').trim();
  const usage_limit = limitText ? Number(limitText) : null;
  if (usage_limit !== null && (!Number.isInteger(usage_limit) || usage_limit < 1 || usage_limit > 1e6)) throw new SmaError(400, 'Times it can be used must be a whole number (1 or more), or empty for no limit');
  const min_order_amount = money(body.min_order_amount, '') ?? 0;
  const out = {
    code, type, value, min_order_amount,
    max_discount_amount: type === 'percentage' ? money(body.max_discount_amount, '') : null,
    usage_limit, ...dates(body),
  };
  if (body.first_order_only !== undefined) out.first_order_only = yes(body.first_order_only); // left out: not changed
  // the app's own rule: the gift never makes an order free
  if (out.first_order_only && (type === 'percentage' ? value >= 100 : min_order_amount <= value)) throw new SmaError(400, FIRST_ORDER_FREE);
  return out;
}
const FIRST_ORDER_FREE = 'A first-order gift cannot make an order free: set a minimum order above the discount, or a percentage below 100';
/** The app's refusals, in words: a code already taken, a used code being renamed, and the two rules of the first-order gift. */
function couponRefused(e) {
  if (e instanceof SmaError && /coupons_one_active_first_order_idx/.test(e.message)) throw new SmaError(409, 'Another first-order gift is switched on. Switch it off first: the app gives one at a time.');
  if (e instanceof SmaError && /coupons_first_order_bounded/.test(e.message)) throw new SmaError(400, FIRST_ORDER_FREE);
  if (e instanceof SmaError && e.dbCode === '23505') throw new SmaError(409, 'This code already exists in the app');
  if (e instanceof SmaError && e.dbCode === '23503') throw new SmaError(409, 'This code was already used in orders, so it cannot be renamed. Switch it off and add a new one.');
  throw e;
}
const describe = (f) => `${f.code} (${f.type === 'percentage' ? `${f.value}%` : `${f.value} SAR`})`;
async function addCoupon(db, user, body, s = A.fromEnv()) {
  const f = couponFields(body);
  const row = one(await s.rest('POST', 'coupons', { body: { ...f, is_active: body.is_active === undefined ? true : yes(body.is_active) } }).catch(couponRefused), 'Promo code');
  log(db, user, 'sma.coupon_add', `App promo code added: ${describe(f)}`, { coupon_id: row.id, ...f, is_active: row.is_active });
  return row;
}
async function editCoupon(db, user, couponId, body, s = A.fromEnv()) {
  const cid = id(couponId, 'promo code');
  const patch = couponFields(body);
  if (body.is_active !== undefined) patch.is_active = yes(body.is_active);
  const before = one(await s.rest('GET', 'coupons', { query: { select: 'code,type,value,min_order_amount,max_discount_amount,usage_limit,starts_at,ends_at,is_active,first_order_only', id: `eq.${cid}` } }), 'Promo code');
  const row = one(await s.rest('PATCH', 'coupons', { query: { id: `eq.${cid}` }, body: patch }).catch(couponRefused), 'Promo code');
  log(db, user, 'sma.coupon_edit', `App promo code changed: ${describe(patch)}`, { coupon_id: cid, before, after: patch });
  return row;
}
async function setCouponOn(db, user, couponId, body, s = A.fromEnv()) {
  const cid = id(couponId, 'promo code');
  const on = yes(body.active);
  const row = one(await s.rest('PATCH', 'coupons', { query: { id: `eq.${cid}` }, body: { is_active: on } }).catch(couponRefused), 'Promo code');
  log(db, user, on ? 'sma.coupon_on' : 'sma.coupon_off', `App promo code ${on ? 'switched on' : 'switched off'}: ${row.code}`, { coupon_id: cid, code: row.code });
  return row;
}

module.exports = { addBanner, editBanner, setBannerOn, setBannerPicture, deleteBanner, moveBanner, addCoupon, editCoupon, setCouponOn, riyadhTime, couponFields };
