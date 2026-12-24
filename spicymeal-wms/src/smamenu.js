'use strict';
// The app's menu, edited from the ERP: categories, items, sizes, prices, pictures, what is shown, and the order customers see.
// Every change is made as the app's "ERP" administrator account (smaadmin.js), on the app's own tables, storage and
// ordering actions, so the app's own rules still decide (admin only, prices not below zero, picture addresses https only,
// an item still in an open checkout cannot be deleted, ...). Here we check the shape first, then write who asked into the
// ERP's change log.

const crypto = require('crypto');
const S = require('./services');
const A = require('./smaadmin');
const { SmaError } = require('./smaclient');

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const BUCKET = 'product-images';
const PICTURE_TYPES = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
const PICTURE_MAX = 5 * 1024 * 1024; // the app's bucket limit

const id = (v, what) => { if (!UUID.test(String(v || ''))) throw new SmaError(400, `Choose a valid ${what}`); return String(v).toLowerCase(); }; // what: category, item, size, add-on group, add-on
const text = (v, max, what, required = true) => {
  const s = String(v ?? '').trim();
  if (required && !s) throw new SmaError(400, `Enter the ${what}`); // what: English name, Arabic name
  if (s.length > max) throw new SmaError(400, `Too long (${max} characters at most)`);
  return s || null;
};
const price = (v) => {
  // Read the typed text, not n * 100: in floating point 19.99 * 100 is 1998.9999999999998.
  const s = String(v ?? '').trim();
  const n = Number(s);
  if (!/^\d+(\.\d{1,2})?$/.test(s) || n > 100000) throw new SmaError(400, 'Enter a price in SAR (0 or more, at most 2 decimals)');
  return n;
};
const calories = (v) => {
  if (v == null || String(v).trim() === '') return null;
  const n = Number(v);
  if (!Number.isInteger(n) || n < 0 || n > 20000) throw new SmaError(400, 'Calories must be a whole number (0 or more)');
  return n;
};
const yes = (v) => v === true || v === 'true' || v === 'on' || v === '1' || v === 1;
const one = (rows, what) => { if (!Array.isArray(rows) || !rows.length) throw new SmaError(404, `${what} not found in the app`); return rows[0]; }; // what: Category, Item, Size

function log(db, user, action, summary, details) {
  S.audit(db, user, action, 'sma', null, summary, details);
}
/** The database refused because something still uses it: say what to do instead of the raw message. */
function stillUsed(e, message) {
  if (e instanceof SmaError && e.dbCode === '23503') throw new SmaError(409, message);
  throw e;
}

// ───────────── categories ─────────────
function categoryFields(body) {
  return { name_en: text(body.name_en, 120, 'English name'), name_ar: text(body.name_ar, 120, 'Arabic name') };
}
async function addCategory(db, user, body, s = A.fromEnv()) {
  const f = categoryFields(body);
  const last = await s.rest('GET', 'categories', { query: { select: 'sort_order', order: 'sort_order.desc', limit: '1' } });
  const row = one(await s.rest('POST', 'categories', { body: { ...f, is_active: body.is_active === undefined ? true : yes(body.is_active), sort_order: (Number(last?.[0]?.sort_order) || 0) + 1 } }), 'Category');
  log(db, user, 'sma.category_add', `App category added: ${f.name_en}`, { category_id: row.id, ...f });
  return row;
}
async function editCategory(db, user, categoryId, body, s = A.fromEnv()) {
  const cid = id(categoryId, 'category');
  const patch = categoryFields(body);
  if (body.is_active !== undefined) patch.is_active = yes(body.is_active);
  const row = one(await s.rest('PATCH', 'categories', { query: { id: `eq.${cid}` }, body: patch }), 'Category');
  log(db, user, 'sma.category_edit', `App category changed: ${patch.name_en}`, { category_id: cid, ...patch });
  return row;
}
async function deleteCategory(db, user, categoryId, s = A.fromEnv()) {
  const cid = id(categoryId, 'category');
  const rows = await s.rest('DELETE', 'categories', { query: { id: `eq.${cid}` } })
    .catch((e) => stillUsed(e, 'This category still has items. Move them to another category or delete them first.'));
  const row = one(rows, 'Category');
  log(db, user, 'sma.category_delete', `App category deleted: ${row.name_en}`, { category_id: cid, name_en: row.name_en });
  return { ok: true };
}

// ───────────── items ─────────────
function itemFields(body) {
  return {
    category_id: id(body.category_id, 'category'),
    name_en: text(body.name_en, 160, 'English name'), name_ar: text(body.name_ar, 160, 'Arabic name'),
    description_en: text(body.description_en, 1000, '', false), description_ar: text(body.description_ar, 1000, '', false),
    price: price(body.price), calories: calories(body.calories),
  };
}
async function addItem(db, user, body, s = A.fromEnv()) {
  const f = itemFields(body);
  const last = await s.rest('GET', 'products', { query: { select: 'sort_order', category_id: `eq.${f.category_id}`, order: 'sort_order.desc', limit: '1' } });
  const row = one(await s.rest('POST', 'products', { body: { ...f, is_active: body.is_active === undefined ? true : yes(body.is_active), earns_loyalty_points: body.earns_loyalty_points === undefined ? true : yes(body.earns_loyalty_points), sort_order: (Number(last?.[0]?.sort_order) || 0) + 1 } }), 'Item');
  log(db, user, 'sma.item_add', `App item added: ${f.name_en}`, { product_id: row.id, ...f });
  return row;
}
/** Shown and "earns points" are saved only when the form sends them, so correcting a price never turns either back on. */
async function editItem(db, user, productId, body, s = A.fromEnv()) {
  const pid = id(productId, 'item');
  const patch = itemFields(body);
  if (body.is_active !== undefined) patch.is_active = yes(body.is_active);
  if (body.earns_loyalty_points !== undefined) patch.earns_loyalty_points = yes(body.earns_loyalty_points);
  const before = one(await s.rest('GET', 'products', { query: { select: 'price,category_id', id: `eq.${pid}` } }), 'Item');
  const row = one(await s.rest('PATCH', 'products', { query: { id: `eq.${pid}` }, body: patch }), 'Item');
  log(db, user, 'sma.item_edit', `App item changed: ${patch.name_en}${Number(before.price) !== patch.price ? ` (price ${before.price} → ${patch.price})` : ''}`, { product_id: pid, ...patch, price_before: Number(before.price) });
  return row;
}
async function deleteItem(db, user, productId, s = A.fromEnv()) {
  const pid = id(productId, 'item');
  const row = one(await s.rest('DELETE', 'products', { query: { id: `eq.${pid}` } }), 'Item');
  await dropPicture(s, row.image_url);
  log(db, user, 'sma.item_delete', `App item deleted: ${row.name_en}`, { product_id: pid, name_en: row.name_en, price: Number(row.price) });
  return { ok: true };
}

// ───────────── sizes ─────────────
function sizeFields(body) {
  return { name_en: text(body.name_en, 80, 'English name'), name_ar: text(body.name_ar, 80, 'Arabic name'), price: price(body.price), calories: calories(body.calories), is_active: body.is_active === undefined ? true : yes(body.is_active) };
}
async function addSize(db, user, productId, body, s = A.fromEnv()) {
  const pid = id(productId, 'item');
  const f = sizeFields(body);
  const last = await s.rest('GET', 'product_variants', { query: { select: 'sort_order', product_id: `eq.${pid}`, order: 'sort_order.desc', limit: '1' } });
  const row = one(await s.rest('POST', 'product_variants', { body: { product_id: pid, ...f, sort_order: (Number(last?.[0]?.sort_order) || 0) + 1 } }), 'Size');
  log(db, user, 'sma.size_add', `App size added: ${f.name_en}`, { product_id: pid, variant_id: row.id, ...f });
  return row;
}
async function editSize(db, user, sizeId, body, s = A.fromEnv()) {
  const vid = id(sizeId, 'size');
  const patch = sizeFields(body);
  const row = one(await s.rest('PATCH', 'product_variants', { query: { id: `eq.${vid}` }, body: patch }), 'Size');
  log(db, user, 'sma.size_edit', `App size changed: ${patch.name_en}`, { variant_id: vid, ...patch });
  return row;
}
async function deleteSize(db, user, sizeId, s = A.fromEnv()) {
  const vid = id(sizeId, 'size');
  const row = one(await s.rest('DELETE', 'product_variants', { query: { id: `eq.${vid}` } }), 'Size');
  log(db, user, 'sma.size_delete', `App size deleted: ${row.name_en}`, { variant_id: vid, product_id: row.product_id, name_en: row.name_en });
  return { ok: true };
}

// ───────────── add-ons ─────────────
/** An add-on group: how many a customer must and may choose (none = any number). */
function groupFields(body) {
  const min = Number(String(body.min_select ?? '0').trim() || 0);
  const maxRaw = String(body.max_select ?? '').trim(), max = maxRaw === '' ? null : Number(maxRaw);
  if (!Number.isInteger(min) || min < 0 || min > 50) throw new SmaError(400, 'The least to choose must be a whole number (0 or more)');
  if (max !== null && (!Number.isInteger(max) || max < 1 || max > 50)) throw new SmaError(400, 'The most to choose must be a whole number (1 or more), or empty for any number');
  if (max !== null && max < min) throw new SmaError(400, 'The most to choose cannot be less than the least');
  return { name_en: text(body.name_en, 120, 'English name'), name_ar: text(body.name_ar, 120, 'Arabic name'), min_select: min, max_select: max, is_required: min > 0 };
}
async function addGroup(db, user, body, s = A.fromEnv()) {
  const f = groupFields(body);
  const row = one(await s.rest('POST', 'modifier_groups', { body: f }), 'Add-on group');
  log(db, user, 'sma.addon_group_add', `App add-on group added: ${f.name_en}`, { group_id: row.id, ...f });
  return row;
}
async function editGroup(db, user, groupId, body, s = A.fromEnv()) {
  const gid = id(groupId, 'add-on group');
  const patch = groupFields(body);
  const row = one(await s.rest('PATCH', 'modifier_groups', { query: { id: `eq.${gid}` }, body: patch }), 'Add-on group');
  log(db, user, 'sma.addon_group_edit', `App add-on group changed: ${patch.name_en}`, { group_id: gid, ...patch });
  return row;
}
/** Deleting a group removes its add-ons and takes it off every item (the app's own rule); past orders keep their add-on names. */
async function deleteGroup(db, user, groupId, s = A.fromEnv()) {
  const gid = id(groupId, 'add-on group');
  const row = one(await s.rest('DELETE', 'modifier_groups', { query: { id: `eq.${gid}` } }), 'Add-on group');
  log(db, user, 'sma.addon_group_delete', `App add-on group deleted: ${row.name_en}`, { group_id: gid, name_en: row.name_en });
  return { ok: true };
}
function addonFields(body) {
  return { name_en: text(body.name_en, 120, 'English name'), name_ar: text(body.name_ar, 120, 'Arabic name'), price: price(body.price), is_active: body.is_active === undefined ? true : yes(body.is_active) };
}
async function addAddon(db, user, groupId, body, s = A.fromEnv()) {
  const gid = id(groupId, 'add-on group');
  const f = addonFields(body);
  const last = await s.rest('GET', 'modifiers', { query: { select: 'sort_order', group_id: `eq.${gid}`, order: 'sort_order.desc', limit: '1' } });
  const row = one(await s.rest('POST', 'modifiers', { body: { group_id: gid, ...f, sort_order: (Number(last?.[0]?.sort_order) || 0) + 1 } }), 'Add-on');
  log(db, user, 'sma.addon_add', `App add-on added: ${f.name_en}`, { group_id: gid, modifier_id: row.id, ...f });
  return row;
}
async function editAddon(db, user, addonId, body, s = A.fromEnv()) {
  const mid = id(addonId, 'add-on');
  const patch = addonFields(body);
  const row = one(await s.rest('PATCH', 'modifiers', { query: { id: `eq.${mid}` }, body: patch }), 'Add-on');
  log(db, user, 'sma.addon_edit', `App add-on changed: ${patch.name_en}`, { modifier_id: mid, ...patch });
  return row;
}
async function deleteAddon(db, user, addonId, s = A.fromEnv()) {
  const mid = id(addonId, 'add-on');
  const row = one(await s.rest('DELETE', 'modifiers', { query: { id: `eq.${mid}` } }), 'Add-on');
  log(db, user, 'sma.addon_delete', `App add-on deleted: ${row.name_en}`, { modifier_id: mid, group_id: row.group_id, name_en: row.name_en });
  return { ok: true };
}
/** Sets which add-on groups an item offers, in the order given. Only the difference is written. */
async function setItemGroups(db, user, productId, body, s = A.fromEnv()) {
  const pid = id(productId, 'item');
  const want = [...new Set((Array.isArray(body.group_ids) ? body.group_ids : []).map((g) => id(g, 'add-on group')))];
  if (want.length > 30) throw new SmaError(400, 'Too many add-on groups on one item');
  const have = (await s.rest('GET', 'product_modifier_groups', { query: { select: 'group_id,sort_order', product_id: `eq.${pid}` } })) || [];
  const gone = have.filter((h) => !want.includes(h.group_id)).map((h) => h.group_id);
  if (gone.length) await s.rest('DELETE', 'product_modifier_groups', { query: { product_id: `eq.${pid}`, group_id: `in.(${gone.join(',')})` } });
  for (const [i, g] of want.entries()) {
    const h = have.find((x) => x.group_id === g);
    if (!h) await s.rest('POST', 'product_modifier_groups', { body: { product_id: pid, group_id: g, sort_order: i + 1 } });
    else if (Number(h.sort_order) !== i + 1) await s.rest('PATCH', 'product_modifier_groups', { query: { product_id: `eq.${pid}`, group_id: `eq.${g}` }, body: { sort_order: i + 1 } });
  }
  log(db, user, 'sma.item_addons', 'App item add-on groups changed', { product_id: pid, group_ids: want });
  return { ok: true, group_ids: want };
}

// ───────────── order customers see ─────────────
/** Moves a category, or an item within its category, one place up or down; the app's own ordering action saves the whole list at once. */
async function move(db, user, body, s = A.fromEnv()) {
  const dir = body.dir === 'up' ? -1 : body.dir === 'down' ? 1 : 0;
  if (!dir) throw new SmaError(400, 'Choose up or down');
  if (body.product_id) {
    const pid = id(body.product_id, 'item');
    const it = one(await s.rest('GET', 'products', { query: { select: 'category_id', id: `eq.${pid}` } }), 'Item');
    const list = await s.rest('GET', 'products', { query: { select: 'id', category_id: `eq.${it.category_id}`, order: 'sort_order.asc,name_en.asc' } });
    const ids = swap(list.map((r) => r.id), pid, dir);
    if (ids) await s.rpc('reorder_products', { p_category_id: it.category_id, p_ids: ids });
    log(db, user, 'sma.item_move', `App item moved ${body.dir}`, { product_id: pid });
    return { ok: true };
  }
  const cid = id(body.category_id, 'category');
  const list = await s.rest('GET', 'categories', { query: { select: 'id', order: 'sort_order.asc,name_en.asc' } });
  const ids = swap(list.map((r) => r.id), cid, dir);
  if (ids) await s.rpc('reorder_categories', { p_ids: ids });
  log(db, user, 'sma.category_move', `App category moved ${body.dir}`, { category_id: cid });
  return { ok: true };
}
function swap(ids, x, dir) {
  const i = ids.indexOf(x), j = i + dir;
  if (i < 0) throw new SmaError(404, 'Not found in the app');
  if (j < 0 || j >= ids.length) return null; // already first or last
  [ids[i], ids[j]] = [ids[j], ids[i]];
  return ids;
}

// ───────────── pictures ─────────────
/** Puts a new picture on an item: stored in the app's picture storage under a new name, then the old one is removed
 *  when nothing else in the app uses it. `body.data` is a data: URL (JPEG, PNG or WebP), made small in the browser. */
async function setPicture(db, user, productId, body, s = A.fromEnv()) {
  const pid = id(productId, 'item');
  const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(String(body.data || ''));
  if (!m) throw new SmaError(400, 'Choose a JPEG, PNG or WebP picture');
  const raw = Buffer.from(m[2], 'base64');
  if (!raw.length) throw new SmaError(400, 'Choose a JPEG, PNG or WebP picture');
  if (raw.length > PICTURE_MAX) throw new SmaError(400, 'The picture is too large (5 MB at most)');
  const before = one(await s.rest('GET', 'products', { query: { select: 'name_en,image_url', id: `eq.${pid}` } }), 'Item');
  const url = await s.upload(BUCKET, `products/${Date.now()}-${crypto.randomUUID()}.${PICTURE_TYPES[m[1]]}`, raw, m[1]);
  try {
    one(await s.rest('PATCH', 'products', { query: { id: `eq.${pid}` }, body: { image_url: url } }), 'Item');
  } catch (e) { await dropPicture(s, url); throw e; } // the item refused it: do not leave the new file behind
  await dropPicture(s, before.image_url);
  log(db, user, 'sma.item_picture', `App item picture changed: ${before.name_en}`, { product_id: pid, image_url: url });
  return { ok: true, image_url: url };
}
async function removePicture(db, user, productId, s = A.fromEnv()) {
  const pid = id(productId, 'item');
  const before = one(await s.rest('GET', 'products', { query: { select: 'name_en,image_url', id: `eq.${pid}` } }), 'Item');
  one(await s.rest('PATCH', 'products', { query: { id: `eq.${pid}` }, body: { image_url: null } }), 'Item');
  await dropPicture(s, before.image_url);
  log(db, user, 'sma.item_picture_off', `App item picture removed: ${before.name_en}`, { product_id: pid });
  return { ok: true };
}
/** Removes one of the app's own picture files when no item or banner points at it any more. Never fails the change:
 *  a file left behind costs a few kilobytes, a wrongly removed one breaks a picture. */
async function dropPicture(s, url) {
  const path = s.pathOf(BUCKET, url);
  if (!path) return; // a picture from elsewhere (pasted address): not ours to remove
  try {
    const like = `*${path}*`;
    const [p, b] = await Promise.all([
      s.rest('GET', 'products', { query: { select: 'id', image_url: `like.${like}`, limit: '1' } }),
      s.rest('GET', 'homepage_banners', { query: { select: 'id', image_url: `like.${like}`, limit: '1' } }),
    ]);
    if (p.length || b.length) return;
    await s.remove(BUCKET, [path]);
  } catch { /* left behind, not a failure */ }
}

module.exports = { addGroup, editGroup, deleteGroup, addAddon, editAddon, deleteAddon, setItemGroups, addCategory, editCategory, deleteCategory, addItem, editItem, deleteItem, addSize, editSize, deleteSize, move, setPicture, removePicture, swap };
