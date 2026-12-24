'use strict';
// Menu recipes: what ONE portion of each menu item (and of each of its sizes) takes from the stock items.
// The menu items are the till's (lw_menu_items, which the sync already keeps); the recipes are the ERP's own, typed here.
// Every save is kept as a version. Expected stock use and the cost of a menu item are worked out from these recipes.
const S = require('./services');

const { bad, notFound, audit, AppError } = S;
const EDITORS = ['ADMIN', 'CFO'];
const READERS = ['WAREHOUSE_MANAGER', 'ACCOUNTANT', 'CFO', 'ADMIN'];
const canRead = (u) => { if (!READERS.includes(u.role)) throw new AppError(403, 'You do not have access to this'); };
const canEdit = (u) => EDITORS.includes(u.role);

// A menu item's sizes as the till keeps them. A size's key is always the till's own price id, also when the item has only one size:
// a recipe then stays with its size when the till adds or removes another one. Only an item with no price id has the key ''.
// The size's name is left out when there is only one, because the recipe is then for the whole item.
function sizesOf(row) {
  let prices = [];
  try { prices = JSON.parse(row.prices || '[]'); } catch { prices = []; }
  const all = (Array.isArray(prices) ? prices : []).filter(Boolean);
  const priceH = (p) => (p && p.price != null && Number.isFinite(Number(p.price)) ? Math.round(Number(p.price) * 115) : null);
  const sized = all.filter((p) => p.price_id != null);
  if (!sized.length) return [{ size_key: '', size: null, price_h: priceH(all[0]) }];
  return sized.map((p) => ({ size_key: String(p.price_id), size: sized.length > 1 ? p.size || null : null, price_h: priceH(p) }));
}

const menuRows = (db) => db.prepare('SELECT menu_item_id, name_en, name_ar, category_en, category_ar, prices FROM lw_menu_items ORDER BY category_en, name_en').all();
const keyOf = (menuItemId, sizeKey) => `${menuItemId}\u0000${sizeKey}`;

function list(db, user) {
  canRead(user);
  const items = S.itemsById(db);
  const lines = new Map();
  for (const r of db.prepare('SELECT menu_item_id, size_key, item_id, quantity FROM menu_recipes ORDER BY id').all()) {
    const k = keyOf(r.menu_item_id, r.size_key), it = items.get(r.item_id);
    if (!lines.has(k)) lines.set(k, []);
    lines.get(k).push({ item_id: r.item_id, quantity: r.quantity, item_code: it?.item_code, item_name: it?.item_name, item_name_ar: it?.item_name_ar, unit: it?.unit });
  }
  const vers = new Map(db.prepare('SELECT menu_item_id, size_key, MAX(version) v FROM menu_recipe_versions GROUP BY menu_item_id, size_key').all().map((r) => [keyOf(r.menu_item_id, r.size_key), r.v]));
  const menu = menuRows(db).map((m) => ({ menu_item_id: m.menu_item_id, name_en: m.name_en, name_ar: m.name_ar, category_en: m.category_en, category_ar: m.category_ar,
    sizes: sizesOf(m).map((z) => ({ ...z, lines: lines.get(keyOf(m.menu_item_id, z.size_key)) || [], version: vers.get(keyOf(m.menu_item_id, z.size_key)) ?? null })) }));
  const inputs = [...items.values()].filter((i) => i.active).sort((a, b) => a.sort_order - b.sort_order || a.item_code.localeCompare(b.item_code))
    .map((i) => ({ id: i.id, item_code: i.item_code, item_name: i.item_name, item_name_ar: i.item_name_ar, unit: i.unit, category: i.category }));
  return { can_edit: canEdit(user), items: menu, inputs, without_recipe: menu.reduce((a, m) => a + m.sizes.filter((z) => !z.lines.length).length, 0) };
}

// The menu item and the size a recipe is for; 404 when the till's menu has no such item or size.
function target(db, menuItemId, sizeKey) {
  const m = db.prepare('SELECT menu_item_id, name_en, name_ar, category_en, category_ar, prices FROM lw_menu_items WHERE menu_item_id=?').get(String(menuItemId ?? ''));
  if (!m) throw notFound('Menu item not found');
  const size = sizesOf(m).find((z) => z.size_key === String(sizeKey ?? ''));
  if (!size) throw notFound('Menu item not found');
  return { m, size };
}

function versions(db, user, menuItemId, { size } = {}) {
  canRead(user);
  const { m, size: z } = target(db, menuItemId, size);
  const items = S.itemsById(db);
  return db.prepare(`SELECT v.version, v.lines, v.created_at, u.name AS created_by_name FROM menu_recipe_versions v LEFT JOIN users u ON u.id=v.created_by
    WHERE v.menu_item_id=? AND v.size_key=? ORDER BY v.version DESC`).all(m.menu_item_id, z.size_key)
    .map((v) => ({ version: v.version, created_at: v.created_at, created_by_name: v.created_by_name,
      lines: JSON.parse(v.lines).map((l) => ({ ...l, item_code: items.get(l.item_id)?.item_code, item_name: items.get(l.item_id)?.item_name, item_name_ar: items.get(l.item_id)?.item_name_ar, unit: items.get(l.item_id)?.unit })) }));
}

function save(db, user, menuItemId, { size_key, lines } = {}) {
  if (!canEdit(user)) throw new AppError(403, 'Only the administrator and the CFO can change a menu recipe');
  const { m, size } = target(db, menuItemId, size_key);
  const items = S.itemsById(db);
  const clean = new Map();
  for (const l of S.arr(lines)) {
    if (l.quantity === '' || l.quantity === null || l.quantity === undefined) continue;
    const t = String(l.quantity).trim();
    if (!/^\d+(\.\d{1,4})?$/.test(t) || Number(t) <= 0) throw bad('Quantities must be numbers above 0, with up to 4 decimals (e.g. 0.0125)');
    const inp = items.get(S.id(l.item_id, 'item'));
    if (!inp || !inp.active) throw bad('Unknown or inactive item');
    if (clean.has(inp.id)) throw bad('The same item is listed twice — combine it into one line');
    clean.set(inp.id, Number(t));
  }
  const name = `${m.name_en || m.name_ar || m.menu_item_id}${size.size ? ` (${size.size})` : ''}`;
  return db.tx(() => {
    db.prepare('DELETE FROM menu_recipes WHERE menu_item_id=? AND size_key=?').run(m.menu_item_id, size.size_key);
    const ins = db.prepare('INSERT INTO menu_recipes (menu_item_id, size_key, item_id, quantity, updated_by, updated_at) VALUES (?,?,?,?,?,?)');
    for (const [itemId, q] of clean) ins.run(m.menu_item_id, size.size_key, itemId, q, user.id, S.now());
    // a new version, unless nothing changed
    const sorted = [...clean].sort((a, b) => a[0] - b[0]).map(([item_id, quantity]) => ({ item_id, quantity }));
    const json = JSON.stringify(sorted);
    const last = db.prepare('SELECT version, lines FROM menu_recipe_versions WHERE menu_item_id=? AND size_key=? ORDER BY version DESC LIMIT 1').get(m.menu_item_id, size.size_key);
    const same = last ? JSON.stringify(JSON.parse(last.lines).sort((a, b) => a.item_id - b.item_id)) === json : !clean.size;
    if (!same) {
      db.prepare('INSERT INTO menu_recipe_versions (menu_item_id, size_key, version, lines, created_by, created_at) VALUES (?,?,?,?,?,?)')
        .run(m.menu_item_id, size.size_key, (last?.version || 0) + 1, json, user.id, S.now());
      audit(db, user, 'MENU_RECIPE_CHANGED', 'menu_item', null, clean.size ? `Menu recipe for ${name}: ${[...clean].map(([k, q]) => `${q} × ${items.get(k).item_code}`).join(', ')}` : `Menu recipe for ${name} removed`,
        { menu_item_id: m.menu_item_id, size_key: size.size_key, lines: sorted });
    }
    return { ok: true, lines: clean.size };
  });
}

// The recipe in force at `at` (an ISO time) for every menu item and size: Map(key → [{item_id, quantity}]).
// Used by expected stock use and by the cost of a menu item; `at` empty = the recipes as they stand now.
function recipesAt(db, at) {
  const out = new Map();
  for (const v of db.prepare('SELECT menu_item_id, size_key, version, lines, created_at FROM menu_recipe_versions ORDER BY menu_item_id, size_key, version').all()) {
    if (at && v.created_at > at) continue;
    out.set(keyOf(v.menu_item_id, v.size_key), JSON.parse(v.lines));
  }
  return out;
}

module.exports = { list, versions, save, internal: { sizesOf, keyOf, recipesAt, canEdit, EDITORS, READERS } };
