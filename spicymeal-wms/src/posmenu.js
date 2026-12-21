'use strict';
// Branch POS, stage 5: add-ons (extras on an item) and the discount list.
//
//   • Add-on groups: a group is a list of extras with prices (VAT included), linked to the menu items that offer it, with how
//     many the cashier must or may pick. LazyWait's menu has no add-on list, only the add-ons inside its orders, so "Fill from
//     LazyWait" builds groups from the add-ons seen on each item in the orders already read (lw_order_items): items that were
//     sold with the same extras share one group. Filling again adds only what is new; the office edits the rest.
//   • Discounts: the cashier picks one from this list (no typed discounts). "Fill from LazyWait" copies LazyWait's active
//     discounts (lw_discounts, read nightly). LazyWait keeps fixed amounts and minimum spends without VAT, so they are
//     multiplied by 1.15 here (17.39 → 20.00 SAR).
//   • The till gets both in its bootstrap (forTill) and works out a discount with discountAmount, the same rule as here.
// Who: the administrator and the CFO edit; the accountants may look.
const crypto = require('node:crypto');
const S = require('./services');

const { AppError, bad, notFound, audit, now } = S;
const canManage = (u) => ['ADMIN', 'CFO'].includes(u?.role);
const canSee = (u) => ['ADMIN', 'CFO', 'ACCOUNTANT'].includes(u?.role);
const manageOnly = (u) => { if (!canManage(u)) throw new AppError(403, 'Only the administrator and the CFO can change the POS add-ons and discounts'); };
const seeOnly = (u) => { if (!canSee(u)) throw new AppError(403, 'Only the administrator, the CFO and the accountants can see the POS add-ons and discounts'); };

const MAX_PRICE_H = 10_000_000;
const text = (v, max) => (v == null || v === '' ? null : String(v).trim().slice(0, max) || null);
const halalas = (v, what, min = 0) => {
  const n = typeof v === 'string' && v.trim() !== '' ? Number(v) : v;
  if (!Number.isInteger(n) || n < min || n > MAX_PRICE_H) throw bad(`Invalid ${what}`);
  return n;
};
const day = (v, what) => {
  if (v == null || v === '') return null;
  const s = String(v);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || Number.isNaN(Date.parse(s))) throw bad(`Invalid ${what}`);
  return s;
};
const riyadhDay = (iso) => (iso && !Number.isNaN(Date.parse(iso)) ? new Date(Date.parse(iso) + 3 * 3600e3).toISOString().slice(0, 10) : null);
// LazyWait amounts in trillionths of a riyal (lwstore toP), possibly before VAT → halalas
const T = 10n ** 12n;
const big = (v) => (v == null ? null : BigInt(String(v)));
const pToHalalasWithVat = (p) => Number((big(p) * 115n + T / 2n) / T);
const pToBasisPoints = (p) => Number((big(p) * 100n + T / 2n) / T);

/** The discount on an order: a percent of the subtotal (rounded to the halala) or a fixed amount, never more than the subtotal. */
function discountAmount(d, subtotalH) {
  if (!d || subtotalH <= 0) return 0;
  const v = d.kind === 'PERCENT' ? Math.round((subtotalH * d.percent_bp) / 10000) : d.amount_h;
  return Math.max(0, Math.min(subtotalH, v || 0));
}

// ───────────────────────── add-ons ─────────────────────────
function groupsWithAddons(db, activeOnly) {
  const groups = db.prepare(`SELECT * FROM pos_addon_groups ${activeOnly ? 'WHERE active=1' : ''} ORDER BY name_en`).all();
  const addons = db.prepare(`SELECT * FROM pos_addons ${activeOnly ? 'WHERE active=1' : ''} ORDER BY group_id, sort, name_en`).all();
  const items = db.prepare('SELECT menu_item_id, group_id, sort FROM pos_item_addon_groups ORDER BY sort, group_id').all();
  return groups.map((g) => ({ id: g.id, name_en: g.name_en, name_ar: g.name_ar, min_pick: g.min_pick, max_pick: g.max_pick, active: !!g.active, from_lazywait: !!g.lw_key,
    addons: addons.filter((a) => a.group_id === g.id).map((a) => ({ id: a.id, name_en: a.name_en, name_ar: a.name_ar, price_h: a.price_h, active: !!a.active })),
    items: items.filter((i) => i.group_id === g.id).map((i) => i.menu_item_id) }));
}

function listAddons(db, user) {
  seeOnly(user);
  const menu = db.prepare('SELECT menu_item_id, name_en, name_ar, category_en FROM lw_menu_items ORDER BY category_en, name_en').all();
  return { groups: groupsWithAddons(db, false), menu, can: { manage: canManage(user) } };
}

/** Adds (no id) or changes a group: its names, how many to pick, its add-ons and the menu items that offer it. */
function saveGroup(db, user, body = {}, id = null) {
  manageOnly(user);
  const nameEn = text(body.name_en, 80);
  if (!nameEn) throw bad('Write the group’s name');
  const nameAr = text(body.name_ar, 80);
  const minPick = halalas(body.min_pick ?? 0, 'least to pick', 0);
  const maxPick = halalas(body.max_pick ?? 0, 'most to pick', 0);
  if (minPick > 30 || maxPick > 30) throw bad('A group can ask for at most 30 add-ons');
  if (maxPick && minPick > maxPick) throw bad('The least to pick is more than the most');
  const list = Array.isArray(body.addons) ? body.addons : [];
  if (list.length > 60) throw bad('A group can hold at most 60 add-ons');
  const addons = list.map((a, i) => {
    const en = text(a?.name_en, 80);
    if (!en) throw bad(`Write the name of add-on ${i + 1}`);
    return { id: a.id == null || a.id === '' ? null : Number(a.id), name_en: en, name_ar: text(a?.name_ar, 80), price_h: halalas(a?.price_h, `price of ${en}`), active: a?.active !== false };
  });
  if (new Set(addons.map((a) => a.name_en.toLowerCase())).size !== addons.length) throw bad('Two add-ons in the group have the same name');
  if (minPick && addons.filter((a) => a.active).length < minPick) throw bad('The group has fewer add-ons than the cashier must pick');
  const items = [...new Set((Array.isArray(body.items) ? body.items : []).map((x) => text(x, 64)).filter(Boolean))].slice(0, 500);
  const active = body.active === false || body.active === '0' ? 0 : 1;
  return db.tx(() => {
    const t = now();
    let gid = id == null ? null : Number(id);
    if (gid != null) {
      if (!db.prepare('SELECT 1 FROM pos_addon_groups WHERE id=?').get(gid)) throw notFound('Add-on group not found');
      db.prepare('UPDATE pos_addon_groups SET name_en=?, name_ar=?, min_pick=?, max_pick=?, active=?, updated_by=?, updated_at=? WHERE id=?').run(nameEn, nameAr, minPick, maxPick, active, user.id, t, gid);
    } else {
      gid = Number(db.prepare('INSERT INTO pos_addon_groups (name_en, name_ar, min_pick, max_pick, active, created_by, created_at, updated_by, updated_at) VALUES (?,?,?,?,?,?,?,?,?)')
        .run(nameEn, nameAr, minPick, maxPick, active, user.id, t, user.id, t).lastInsertRowid);
    }
    // add-ons left out are switched off, never deleted (past sales keep their names and prices anyway)
    const have = db.prepare('SELECT id, name_en FROM pos_addons WHERE group_id=?').all(gid);
    const keep = new Set();
    // a row that names its id is that add-on and nothing else; a row without an id may take over an unclaimed add-on of the same name
    const claimed = new Set(addons.filter((a) => a.id != null).map((a) => a.id));
    addons.forEach((a, i) => {
      const old = a.id != null ? have.find((h) => h.id === a.id)
        : have.find((h) => !claimed.has(h.id) && !keep.has(h.id) && h.name_en.toLowerCase() === a.name_en.toLowerCase());
      if (old) {
        db.prepare('UPDATE pos_addons SET name_en=?, name_ar=?, price_h=?, sort=?, active=? WHERE id=?').run(a.name_en, a.name_ar, a.price_h, i, a.active ? 1 : 0, old.id);
        keep.add(old.id);
      } else {
        keep.add(Number(db.prepare('INSERT INTO pos_addons (group_id, name_en, name_ar, price_h, sort, active) VALUES (?,?,?,?,?,?)').run(gid, a.name_en, a.name_ar, a.price_h, i, a.active ? 1 : 0).lastInsertRowid));
      }
    });
    for (const h of have) if (!keep.has(h.id)) db.prepare('UPDATE pos_addons SET active=0 WHERE id=?').run(h.id);
    db.prepare('DELETE FROM pos_item_addon_groups WHERE group_id=?').run(gid);
    const ins = db.prepare('INSERT INTO pos_item_addon_groups (menu_item_id, group_id, sort) VALUES (?,?,?)');
    for (const m of items) ins.run(m, gid, 0);
    audit(db, user, id == null ? 'POS_ADDONS_ADD' : 'POS_ADDONS_EDIT', 'pos_addon_group', gid, `${id == null ? 'Added' : 'Changed'} POS add-on group ${nameEn} (${addons.length} add-ons, ${items.length} items)`);
    return { id: gid };
  });
}

/** Builds add-on groups from the add-ons seen on each item in LazyWait's orders. Only adds; never changes what the office edited. */
function fillAddonsFromLazyWait(db, user) {
  manageOnly(user);
  const rows = db.prepare('SELECT menu_item_id, addons FROM lw_order_items WHERE menu_item_id IS NOT NULL AND addons IS NOT NULL').all();
  const perItem = new Map(); // menu item → add-on name → { count, prices: Map(price → count) }
  for (const r of rows) {
    let list;
    try { list = JSON.parse(r.addons); } catch { continue; }
    if (!Array.isArray(list)) continue;
    for (const a of list) {
      const name = text(a?.name, 80);
      if (!name) continue;
      const m = perItem.get(r.menu_item_id) || new Map();
      const e = m.get(name) || { count: 0, prices: new Map() };
      e.count += 1;
      const p = a.price == null || !Number.isFinite(Number(a.price)) ? 0 : Number(a.price);
      e.prices.set(p, (e.prices.get(p) || 0) + 1);
      m.set(name, e);
      perItem.set(r.menu_item_id, m);
    }
  }
  // items sold with the same set of add-ons share one group
  const bySet = new Map();
  for (const [item, m] of perItem) {
    const names = [...m.keys()].sort((a, b) => a.localeCompare(b));
    const key = crypto.createHash('sha256').update(names.join('\u0001')).digest('hex').slice(0, 40);
    const g = bySet.get(key) || { names, items: [], stats: new Map() };
    g.items.push(item);
    for (const [n, e] of m) {
      const s = g.stats.get(n) || { count: 0, prices: new Map() };
      s.count += e.count;
      for (const [p, c] of e.prices) s.prices.set(p, (s.prices.get(p) || 0) + c);
      g.stats.set(n, s);
    }
    bySet.set(key, g);
  }
  const menuName = db.prepare('SELECT name_en, name_ar FROM lw_menu_items WHERE menu_item_id=?');
  const out = { groups_added: 0, addons_added: 0, items_linked: 0 };
  db.tx(() => {
    const t = now();
    for (const [key, g] of bySet) {
      const have = db.prepare('SELECT id FROM pos_addon_groups WHERE lw_key=?').get(key);
      let gid = have?.id;
      if (!gid) {
        const first = g.items.map((i) => menuName.get(i)).find((x) => x && (x.name_en || x.name_ar)) || {};
        const more = g.items.length > 1 ? ` +${g.items.length - 1}` : '';
        const en = `Extras: ${first.name_en || first.name_ar || g.names[0]}${more}`.slice(0, 80);
        const ar = `إضافات: ${first.name_ar || first.name_en || g.names[0]}${more}`.slice(0, 80);
        gid = Number(db.prepare('INSERT INTO pos_addon_groups (name_en, name_ar, min_pick, max_pick, active, lw_key, created_by, created_at, updated_by, updated_at) VALUES (?,?,0,0,1,?,?,?,?,?)')
          .run(en, ar, key, user.id, t, user.id, t).lastInsertRowid);
        out.groups_added += 1;
        // most sold first; the price is the one LazyWait charged most often, plus VAT
        const names = [...g.stats.entries()].sort((a, b) => b[1].count - a[1].count || a[0].localeCompare(b[0])).slice(0, 60);
        names.forEach(([n, s], i) => {
          const price = [...s.prices.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0][0];
          db.prepare('INSERT INTO pos_addons (group_id, name_en, name_ar, price_h, sort, active) VALUES (?,?,?,?,?,1)').run(gid, n, null, Math.max(0, Math.round(price * 115)), i);
          out.addons_added += 1;
        });
      }
      for (const item of g.items) {
        if (db.prepare('SELECT 1 FROM pos_item_addon_groups WHERE menu_item_id=? AND group_id=?').get(item, gid)) continue;
        db.prepare('INSERT INTO pos_item_addon_groups (menu_item_id, group_id, sort) VALUES (?,?,0)').run(item, gid);
        out.items_linked += 1;
      }
    }
    audit(db, user, 'POS_ADDONS_FILL', 'pos_addon_group', null, `Filled POS add-ons from LazyWait: ${out.groups_added} groups, ${out.addons_added} add-ons, ${out.items_linked} items linked`);
  });
  return out;
}

// ───────────────────────── discounts ─────────────────────────
const discountRow = (d) => ({ id: d.id, name_en: d.name_en, name_ar: d.name_ar, kind: d.kind, percent_bp: d.percent_bp, amount_h: d.amount_h, min_spend_h: d.min_spend_h,
  valid_from: d.valid_from, valid_to: d.valid_to, branch_ids: d.branch_ids ? JSON.parse(d.branch_ids) : [], active: !!d.active, from_lazywait: !!d.lw_id });

function listDiscounts(db, user) {
  seeOnly(user);
  const rows = db.prepare('SELECT * FROM pos_discounts ORDER BY active DESC, name_en').all();
  const branches = db.prepare('SELECT id, branch_name FROM branches WHERE active=1 ORDER BY branch_name').all();
  const lw = db.prepare('SELECT count(*) n FROM lw_discounts WHERE active=1').get().n;
  return { discounts: rows.map(discountRow), branches, lazywait_active: lw, can: { manage: canManage(user) } };
}

function saveDiscount(db, user, body = {}, id = null) {
  manageOnly(user);
  const nameEn = text(body.name_en, 80);
  if (!nameEn) throw bad('Write the discount’s name');
  const kind = body.kind === 'PERCENT' ? 'PERCENT' : body.kind === 'AMOUNT' ? 'AMOUNT' : null;
  if (!kind) throw bad('Choose percent or amount');
  const percent = kind === 'PERCENT' ? halalas(body.percent_bp, 'percent', 1) : null;
  if (percent != null && percent > 10000) throw bad('A discount cannot be more than 100%');
  const amount = kind === 'AMOUNT' ? halalas(body.amount_h, 'amount', 1) : null;
  const minSpend = halalas(body.min_spend_h ?? 0, 'minimum spend');
  const from = day(body.valid_from, 'first day'), to = day(body.valid_to, 'last day');
  if (from && to && to < from) throw bad('The last day is before the first day');
  const branchIds = [...new Set((Array.isArray(body.branch_ids) ? body.branch_ids : []).map(Number))];
  for (const b of branchIds) if (!Number.isInteger(b) || !db.prepare('SELECT 1 FROM branches WHERE id=?').get(b)) throw bad('Unknown branch');
  const active = body.active === false || body.active === '0' ? 0 : 1;
  return db.tx(() => {
    const t = now();
    const vals = [nameEn, text(body.name_ar, 80), kind, percent, amount, minSpend, from, to, branchIds.length ? JSON.stringify(branchIds) : null, active];
    let did = id == null ? null : Number(id);
    if (did != null) {
      if (!db.prepare('SELECT 1 FROM pos_discounts WHERE id=?').get(did)) throw notFound('Discount not found');
      db.prepare('UPDATE pos_discounts SET name_en=?, name_ar=?, kind=?, percent_bp=?, amount_h=?, min_spend_h=?, valid_from=?, valid_to=?, branch_ids=?, active=?, updated_by=?, updated_at=? WHERE id=?').run(...vals, user.id, t, did);
    } else {
      did = Number(db.prepare('INSERT INTO pos_discounts (name_en, name_ar, kind, percent_bp, amount_h, min_spend_h, valid_from, valid_to, branch_ids, active, created_by, created_at, updated_by, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
        .run(...vals, user.id, t, user.id, t).lastInsertRowid);
    }
    audit(db, user, id == null ? 'POS_DISCOUNT_ADD' : 'POS_DISCOUNT_EDIT', 'pos_discount', did, `${id == null ? 'Added' : 'Changed'} POS discount ${nameEn}`);
    return { id: did };
  });
}

/** Copies LazyWait's active discounts that are not in the list yet. Fixed amounts and minimum spends get VAT added. */
function fillDiscountsFromLazyWait(db, user) {
  manageOnly(user);
  const lw = db.prepare('SELECT * FROM lw_discounts WHERE active=1 ORDER BY name').all();
  const map = new Map(db.prepare('SELECT lw_id, branch_id FROM lw_branches WHERE branch_id IS NOT NULL AND ignored=0').all().map((r) => [r.lw_id, r.branch_id]));
  const allBranches = db.prepare('SELECT id FROM branches WHERE active=1').all().map((b) => b.id);
  const out = { added: 0, skipped: 0 };
  db.tx(() => {
    const t = now();
    for (const d of lw) {
      if (db.prepare('SELECT 1 FROM pos_discounts WHERE lw_id=?').get(d.lw_id)) { out.skipped += 1; continue; }
      if (d.amount_p == null || big(d.amount_p) <= 0n) { out.skipped += 1; continue; }
      const kind = d.is_percentage ? 'PERCENT' : 'AMOUNT';
      const percent = kind === 'PERCENT' ? Math.min(10000, pToBasisPoints(d.amount_p)) : null;
      const amount = kind === 'AMOUNT' ? pToHalalasWithVat(d.amount_p) : null;
      // No branches in LazyWait = every branch. Otherwise its branches mapped to ours: a discount for branches none of which
      // is mapped to ours is left out (never made valid everywhere), and it is open to every branch only when it names them all.
      let raw = [];
      try { raw = JSON.parse(d.branch_ids || '[]') || []; } catch { raw = null; }
      if (!Array.isArray(raw)) { out.skipped += 1; continue; }
      const ids = [...new Set(raw.map((x) => map.get(x)).filter((x) => x != null))];
      if (raw.length && !ids.length) { out.skipped += 1; continue; }
      const allOurs = !raw.length || allBranches.every((b) => ids.includes(b));
      const name = (d.name || 'Discount') + (d.is_promo_code && d.promo_code ? ` (${d.promo_code})` : '');
      db.prepare(`INSERT INTO pos_discounts (name_en, name_ar, kind, percent_bp, amount_h, min_spend_h, valid_from, valid_to, branch_ids, active, lw_id, created_by, created_at, updated_by, updated_at)
          VALUES (?,?,?,?,?,?,?,?,?,1,?,?,?,?,?)`)
        .run(name.slice(0, 80), null, kind, percent, amount, d.minimum_spend_p == null ? 0 : pToHalalasWithVat(d.minimum_spend_p), riyadhDay(d.valid_from), riyadhDay(d.valid_to),
          allOurs ? null : JSON.stringify(ids.sort((a, b) => a - b)), d.lw_id, user.id, t, user.id, t);
      out.added += 1;
    }
    audit(db, user, 'POS_DISCOUNT_FILL', 'pos_discount', null, `Filled POS discounts from LazyWait: ${out.added} added`);
  });
  return out;
}

// ───────────────────────── for the till ─────────────────────────
/** What a till needs: the active add-on groups, which items offer them, and the discounts its branch may give. */
function forTill(db, t) {
  const groups = groupsWithAddons(db, true).filter((g) => g.addons.length)
    .map((g) => ({ id: g.id, name_en: g.name_en, name_ar: g.name_ar, min_pick: g.min_pick, max_pick: g.max_pick,
      addons: g.addons.map((a) => ({ id: a.id, name_en: a.name_en, name_ar: a.name_ar, price_h: a.price_h })) }));
  const ok = new Set(groups.map((g) => g.id));
  const itemAddons = {};
  for (const r of db.prepare('SELECT menu_item_id, group_id FROM pos_item_addon_groups ORDER BY sort, group_id').all()) {
    if (!ok.has(r.group_id)) continue;
    (itemAddons[r.menu_item_id] ||= []).push(r.group_id);
  }
  const discounts = db.prepare('SELECT * FROM pos_discounts WHERE active=1 ORDER BY name_en').all().map(discountRow)
    .filter((d) => !d.branch_ids.length || d.branch_ids.includes(t.branch_id))
    .map(({ branch_ids, active, from_lazywait, ...d }) => d);
  return { addon_groups: groups, item_addons: itemAddons, discounts };
}

module.exports = { discountAmount, listAddons, saveGroup, fillAddonsFromLazyWait, listDiscounts, saveDiscount, fillDiscountsFromLazyWait, forTill };
