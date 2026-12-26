'use strict';
// Price check: the till's prices beside the prices in the Spicy Meal app and in the delivery apps, size by size.
//
// Where the prices come from (all shown in halalas, VAT included):
//   the till           lw_menu_items, which the sync already keeps (without VAT there, so x 1.15)
//   the Spicy Meal app its own menu, read when the page is opened (sma.js); nothing is changed in the app from here
//   a delivery app     the ERP's own list: a price file somebody uploads, or prices typed one by one
// The till is what the others are compared with. A delivery app may carry a markup, and a difference that is allowed.
// What differs on purpose is marked with a reason. The mark of a different price counts only for
// the two prices it was given at, so the item comes back to look at when either one changes.
const S = require('./services');
const SMA = require('./sma');
const SMAC = require('./smaclient');
const { normalizeName, pairScore } = require('./smapos');

const { bad, notFound, audit, AppError } = S;
const APP = 'APP';
const ROLES = ['ADMIN', 'MARKETING'];
const MAX_LINES = 1000;
const STALE_DAYS = 2;   // a till item the sync last saw this many days before the newest ones is no longer on the till
const SUGGEST_AT = 0.6; // how alike two names must be for one to be offered
const allowed = (u) => { if (!ROLES.includes(u.role)) throw new AppError(403, 'You do not have access to this'); };
const sizeId = (menuItemId, sizeKey) => `${menuItemId}|${sizeKey}`;
/** An item's name with its size, in both languages, made comparable. */
const namesOf = (x) => [[x.name_en, x.size_en ?? x.size], [x.name_ar, x.size_ar ?? x.size]].filter(([n]) => n).map(([n, z]) => normalizeName(`${n} ${z || ''}`));

// ───────────── the till ─────────────
/** Every size on the till that has a price. Items the sync no longer sees are left out; so are items and sizes with no price (counted). */
function tillRows(db) {
  const all = db.prepare('SELECT menu_item_id, name_en, name_ar, category_en, category_ar, prices, seen_at FROM lw_menu_items ORDER BY category_en, name_en, menu_item_id').all();
  const newest = all.reduce((m, r) => (r.seen_at > m ? r.seen_at : m), '');
  const from = newest ? new Date(Date.parse(newest) - STALE_DAYS * 864e5).toISOString() : '';
  const rows = [];
  let no_price = 0;
  for (const r of all) {
    if (r.seen_at < from) continue;
    let prices = [];
    try { prices = JSON.parse(r.prices || '[]'); } catch { prices = []; }
    const sized = (Array.isArray(prices) ? prices : []).filter(Boolean);
    if (!sized.length) no_price++;
    for (const p of sized) {
      const price_h = p.price != null && Number.isFinite(Number(p.price)) ? Math.round(Number(p.price) * 115) : 0;
      if (price_h <= 0) { no_price++; continue; }
      const size_key = p.price_id == null ? '' : String(p.price_id);
      rows.push({ id: sizeId(r.menu_item_id, size_key), menu_item_id: r.menu_item_id, size_key, name_en: r.name_en, name_ar: r.name_ar,
        category_en: r.category_en, category_ar: r.category_ar, size: sized.length > 1 ? p.size || null : null, only_size: sized.length === 1 ? p.size || null : null, price_h });
    }
  }
  return { rows, seen_at: newest || null, no_price };
}

// ───────────── the other places ─────────────
/** What the app sells: one line for each size a customer can choose. Hidden items and sizes are marked, not left out. */
function appLines(menu) {
  const shownCat = new Map(menu.categories.map((c) => [c.id, c.is_active !== false]));
  const out = [];
  for (const p of menu.products) {
    const shown = p.is_active !== false && shownCat.get(p.category_id) !== false;
    const base = { name_en: p.name_en, name_ar: p.name_ar, pos_item: p.lazywait_item_id ? String(p.lazywait_item_id) : null };
    if (p.variants.length) {
      for (const v of p.variants) out.push({ ...base, key: `v:${v.id}`, size_en: v.name_en, size_ar: v.name_ar, price_h: Math.round(Number(v.price) * 100), pos_price: v.lazywait_price_id ? String(v.lazywait_price_id) : null, hidden: !shown || v.is_active === false });
    } else out.push({ ...base, key: `p:${p.id}`, size_en: null, size_ar: null, price_h: Math.round(Number(p.price) * 100), pos_price: p.lazywait_price_id ? String(p.lazywait_price_id) : null, hidden: !shown });
  }
  return out;
}
const listLines = (db, placeId) => db.prepare('SELECT id, name_key, name_en, name_ar, size, price_h FROM price_lines WHERE place_id=? ORDER BY id').all(placeId)
  .map((l) => ({ key: l.name_key, name_en: l.name_en, name_ar: l.name_ar, size: l.size, size_en: l.size, size_ar: l.size, price_h: l.price_h, hidden: false }));

/** Which till size each line is: what somebody chose, then the app's own link to the POS, then exactly the same name. One line for one till size. */
function pair(till, lines, chosen) {
  const byId = new Map(till.map((r) => [r.id, r]));
  const ofItem = new Map();
  for (const r of till) { if (!ofItem.has(r.menu_item_id)) ofItem.set(r.menu_item_id, []); ofItem.get(r.menu_item_id).push(r); }
  const byName = new Map();
  for (const r of till) {
    for (const n of new Set([...namesOf(r), ...(r.only_size ? namesOf({ ...r, size: r.only_size }) : [])])) byName.set(n, byName.has(n) && byName.get(n) !== r ? null : r); // null: two till items share the name, so it says nothing
  }
  const taken = new Map(), how = new Map();
  const put = (l, r, by) => { if (r && !taken.has(r.id) && !how.has(l.key)) { taken.set(r.id, l); how.set(l.key, { id: r.id, by }); } };
  // refused (null) or given to an item still on the till; a choice for an item that left the till says nothing any more
  const said = (l) => chosen.has(l.key) && (chosen.get(l.key) === null || byId.has(chosen.get(l.key)));
  const free = (l) => !how.has(l.key) && !said(l);
  // Lines a customer can see come first, so a hidden twin never takes the place of the one on sale.
  const order = [...lines].sort((a, b) => Number(a.hidden) - Number(b.hidden));
  for (const l of order) if (chosen.get(l.key)) put(l, byId.get(chosen.get(l.key)), 'HAND');
  for (const l of order) {
    if (!free(l) || !l.pos_item) continue;
    const sizes = ofItem.get(l.pos_item) || [];
    put(l, sizes.find((r) => r.size_key && r.size_key === l.pos_price) || (sizes.length === 1 && !l.size_en ? sizes[0] : null), 'LINK');
  }
  for (const l of order) if (free(l)) put(l, namesOf(l).map((n) => byName.get(n)).find((r) => r && !taken.has(r.id)), 'NAME');
  return { taken, how };
}
/** The till size whose name is most like this one's, when it is alike enough to offer. */
function suggestion(line, till, taken) {
  const mine = namesOf(line);
  let best = null;
  for (const r of till) {
    if (taken.has(r.id)) continue;
    for (const a of mine) for (const b of namesOf(r)) { const s = pairScore(a, b); if (s >= SUGGEST_AT && (!best || s > best.s)) best = { s, id: r.id }; }
  }
  return best && best.id;
}

const placeRows = (db) => db.prepare(`SELECT p.*, u.name AS list_by_name, (SELECT COUNT(*) FROM price_lines l WHERE l.place_id=p.id) AS lines
  FROM price_places p LEFT JOIN users u ON u.id=p.list_by ORDER BY p.active DESC, p.name_en, p.id`).all();
/** What an item should cost in a place: the till's price with the place's markup (kept in hundredths of a percent). */
const expected = (tillH, markupBp) => Math.round((tillH * (10000 + markupBp)) / 10000);

/** What somebody said about a place's lines: line key -> till size, or null when it is not the one its name says. */
const choices = (db, place) => new Map(db.prepare('SELECT other_key, menu_item_id, size_key FROM price_matches WHERE place=?').all(place).map((m) => [m.other_key, m.menu_item_id == null ? null : sizeId(m.menu_item_id, m.size_key)]));

/** One place beside the till. `lines` null = its prices are not known (no list yet, or the app could not be read). */
function compare(db, till, place, lines) {
  const chosen = choices(db, place.key);
  const notes = new Map(db.prepare('SELECT n.*, u.name AS by_name FROM price_notes n LEFT JOIN users u ON u.id=n.created_by WHERE n.place=?').all(place.key).map((n) => [n.row_key, n]));
  const said = (n) => n && { id: n.id, reason: n.reason, by_name: n.by_name, at: n.created_at };
  const cells = new Map(), extras = [];
  const n = { same: 0, diff: 0, missing: 0, extra: 0, on_purpose: 0 };
  if (!lines) return { cells, extras, counts: n };
  const { taken, how } = pair(till, lines, chosen);
  for (const r of till) {
    const l = taken.get(r.id), want = expected(r.price_h, place.markup_bp), note = notes.get(`t:${r.id}`);
    let c;
    if (!l || l.hidden) {
      c = { state: 'MISSING', hidden: !!l, price_h: null, expected_h: want };
      if (note && note.kind === 'MISSING') c.note = said(note);
    } else {
      const ok = Math.abs(l.price_h - want) <= Math.max(1, place.allow_h); // 1 halala: the till keeps prices without VAT, rounded
      c = { state: ok ? 'SAME' : 'DIFF', price_h: l.price_h, expected_h: want };
      if (!ok && note && note.kind === 'DIFF' && note.till_h === r.price_h && note.other_h === l.price_h) c.note = said(note);
    }
    if (l) Object.assign(c, { key: l.key, typed: l.key.startsWith('t:'), by: how.get(l.key).by, name_en: l.name_en, name_ar: l.name_ar, size_en: l.size_en, size_ar: l.size_ar });
    n[c.note ? 'on_purpose' : c.state === 'SAME' ? 'same' : c.state === 'DIFF' ? 'diff' : 'missing']++;
    cells.set(r.id, c);
  }
  for (const l of lines) {
    if (how.has(l.key) || l.hidden) continue;
    const note = notes.get(`o:${l.key}`);
    extras.push({ place: place.key, key: l.key, name_en: l.name_en, name_ar: l.name_ar, size_en: l.size_en, size_ar: l.size_ar, price_h: l.price_h,
      // somebody who took a line apart is not offered the same item again
      suggest: chosen.get(l.key) === null ? null : suggestion(l, till, taken), ...(note ? { note: said(note) } : {}) });
    n[note ? 'on_purpose' : 'extra']++;
  }
  return { cells, extras, counts: n };
}

/** Everything the page shows. `readMenu` reads the app's menu (tests give their own). */
async function view(db, user, { readMenu = () => SMA.menu(), connected = () => SMAC.configured() } = {}) {
  allowed(user);
  const till = tillRows(db);
  const places = [];
  let lines = null, state = 'OK', error = null;
  if (!connected()) state = 'NOT_CONNECTED';
  else {
    try { lines = appLines(await readMenu()); } catch (e) { if (!(e instanceof AppError)) throw e; state = 'NOT_READ'; error = e.message; }
  }
  places.push([{ key: APP, name_en: 'Spicy Meal App', name_ar: 'تطبيق سبايسي ميل', markup_bp: 0, allow_h: 0, active: 1, state, error, lines: lines && lines.length }, lines]);
  for (const p of placeRows(db)) {
    const place = { key: String(p.id), id: p.id, name_en: p.name_en, name_ar: p.name_ar, markup_bp: p.markup_bp, allow_h: p.allow_h, active: p.active, lines: p.lines, file_name: p.file_name, list_at: p.list_at, list_by_name: p.list_by_name,
      state: !p.active ? 'OFF' : p.lines ? 'OK' : 'NO_LIST' };
    places.push([place, place.state === 'OK' ? listLines(db, p.id) : null]);
  }
  const done = places.map(([p, l]) => ({ p, r: compare(db, till.rows, p, l) }));
  const live = done.filter(({ p }) => p.state === 'OK');
  return {
    till: { items: till.rows.length, seen_at: till.seen_at, no_price: till.no_price },
    places: done.map(({ p, r }) => ({ ...p, counts: r.counts })),
    rows: till.rows.map(({ only_size: _s, ...r }) => ({ ...r, cells: Object.fromEntries(live.map(({ p, r: x }) => [p.key, x.cells.get(r.id)])) })),
    extras: live.flatMap(({ r }) => r.extras),
  };
}

// ───────────── marks and matches ─────────────
const word = (v, max, what, need) => {
  const s = String(v ?? '').replace(/\s+/g, ' ').trim();
  if (!s && need) throw bad(`Write the ${what}`);
  if (s.length > max) throw bad(`The ${what} is too long (${max} characters at most)`);
  return s || null;
};
function placeOf(db, key) {
  if (key === APP) return { key: APP, name_en: 'Spicy Meal App' };
  const p = db.prepare('SELECT * FROM price_places WHERE id=?').get(S.id(key, 'delivery app'));
  if (!p) throw notFound('Delivery app not found');
  return { ...p, key: String(p.id) };
}

/** Marks what differs as "on purpose", with a reason. Only what the check shows now can be marked; each keeps the prices it was marked at.
 *  A line sent with the prices the person saw (till_h, price_h) is left alone when they are not the prices any more. */
async function mark(db, user, body = {}, src = {}) {
  allowed(user);
  const reason = word(body.reason, 300, 'reason', true);
  const asked = S.arr(body.items);
  if (!asked.length) throw bad('Choose at least one line');
  if (asked.length > 2000) throw bad('Choose fewer lines');
  const v = await view(db, user, src);
  const rows = new Map(v.rows.map((r) => [r.id, r])), extras = new Map(v.extras.map((x) => [`${x.place}\u0000${x.key}`, x]));
  const put = [];
  let changed = 0, already = 0;
  const moved = (a, till_h, price_h) => (a.till_h !== undefined && a.till_h !== till_h) || (a.price_h !== undefined && a.price_h !== price_h);
  for (const a of asked) {
    const place = String(a.place ?? '');
    if (a.other_key != null) {
      const x = extras.get(`${place}\u0000${a.other_key}`);
      if (!x || moved(a, undefined, x.price_h)) changed++;
      else if (x.note) already++;
      else put.push([place, `o:${x.key}`, 'EXTRA', null, x.price_h]);
    } else {
      const r = rows.get(String(a.id ?? '')), c = r && r.cells[place];
      if (!c || c.state === 'SAME' || moved(a, r.price_h, c.price_h)) changed++;
      else if (c.note) already++;
      else put.push([place, `t:${r.id}`, c.state, r.price_h, c.price_h]);
    }
  }
  if (!put.length && already && !changed) throw new AppError(409, 'This is already marked as on purpose');
  if (!put.length) throw new AppError(409, 'The prices changed a moment ago. Open the page again.');
  return db.tx(() => {
    const out = db.prepare('DELETE FROM price_notes WHERE place=? AND row_key=?');
    const ins = db.prepare('INSERT INTO price_notes (place, row_key, kind, till_h, other_h, reason, created_by, created_at) VALUES (?,?,?,?,?,?,?,?)');
    for (const [place, key, kind, t, o] of put) { out.run(place, key); ins.run(place, key, kind, t, o, reason, user.id, S.now()); }
    audit(db, user, 'PRICE_ON_PURPOSE', 'price_check', null, `${put.length} price difference(s) marked as on purpose: ${reason}`, { reason, lines: put.map(([place, key, kind]) => ({ place, key, kind })) });
    return { ok: true, marked: put.length, changed };
  });
}
function unmark(db, user, id) {
  allowed(user);
  const n = db.prepare('SELECT * FROM price_notes WHERE id=?').get(S.id(id, 'mark'));
  if (!n) throw notFound('This mark is already gone');
  return db.tx(() => {
    db.prepare('DELETE FROM price_notes WHERE id=?').run(n.id);
    audit(db, user, 'PRICE_ON_PURPOSE_ENDED', 'price_check', null, `Price difference no longer on purpose (it was: ${n.reason})`, { place: n.place, key: n.row_key });
    return { ok: true };
  });
}

/** Says which till item a line is (or, with no till item, that it is not the one the names suggest). Kept for every later price list. */
function match(db, user, body = {}) {
  allowed(user);
  const place = placeOf(db, String(body.place ?? ''));
  const other = String(body.other_key ?? '');
  if (!other || other.length > 400) throw bad('Choose a line');
  let r = null;
  if (!body.id && other.startsWith('t:')) throw bad('This price was typed for this item. Change it or empty it instead.');
  if (body.id) {
    r = tillRows(db).rows.find((x) => x.id === String(body.id));
    if (!r) throw notFound('Menu item not found');
  }
  return db.tx(() => {
    const now = S.now();
    if (r) db.prepare('DELETE FROM price_matches WHERE place=? AND menu_item_id=? AND size_key=? AND other_key<>?').run(place.key, r.menu_item_id, r.size_key, other); // one line for one till size: the last choice counts
    db.prepare('DELETE FROM price_matches WHERE place=? AND other_key=?').run(place.key, other);
    db.prepare('INSERT INTO price_matches (place, other_key, menu_item_id, size_key, created_by, created_at) VALUES (?,?,?,?,?,?)').run(place.key, other, r && r.menu_item_id, r ? r.size_key : '', user.id, now);
    db.prepare('DELETE FROM price_notes WHERE place=? AND row_key=?').run(place.key, `o:${other}`);
    audit(db, user, 'PRICE_ITEM_MATCHED', 'price_check', null, r ? `${place.name_en}: a line matched to till item ${r.name_en || r.name_ar || r.menu_item_id}` : `${place.name_en}: a line is not the till item it was matched to`, { place: place.key, other_key: other, till: r && r.id });
    return { ok: true };
  });
}

// ───────────── the delivery apps and their price lists ─────────────
function savePlace(db, user, id, body = {}) {
  allowed(user);
  const now = S.now();
  const old = id == null ? null : placeOf(db, String(id));
  const name_en = word(body.name_en, 60, 'name in English', true), name_ar = word(body.name_ar, 60, 'name in Arabic', true);
  const num = (v, what, max) => {
    const s = String(v ?? '').trim() || '0';
    if (!/^\d+(\.\d{1,2})?$/.test(s) || Number(s) > max) throw bad(`The ${what} must be a number from 0 to ${max}, with up to 2 decimals`);
    return Math.round(Number(s) * 100);
  };
  const markup_bp = num(body.markup, 'markup', 200), allow_h = num(body.allow, 'allowed difference', 100);
  const active = body.active === undefined ? (old ? old.active : 1) : (body.active === true || body.active === 1 || body.active === '1' || body.active === 'true' ? 1 : 0);
  if (db.prepare('SELECT id, name_en, name_ar FROM price_places').all().some((p) => p.id !== (old && old.id) && (normalizeName(p.name_en) === normalizeName(name_en) || normalizeName(p.name_ar) === normalizeName(name_ar)))) throw bad('There is already a delivery app with this name');
  return db.tx(() => {
    let pid = old && old.id;
    if (old) db.prepare('UPDATE price_places SET name_en=?, name_ar=?, markup_bp=?, allow_h=?, active=?, updated_by=?, updated_at=? WHERE id=?').run(name_en, name_ar, markup_bp, allow_h, active, user.id, now, pid);
    else pid = Number(db.prepare('INSERT INTO price_places (name_en, name_ar, markup_bp, allow_h, active, updated_by, updated_at) VALUES (?,?,?,?,?,?,?)').run(name_en, name_ar, markup_bp, allow_h, active, user.id, now).lastInsertRowid);
    audit(db, user, old ? 'PRICE_PLACE_CHANGED' : 'PRICE_PLACE_ADDED', 'price_check', pid, `Delivery app ${name_en}: markup ${markup_bp / 100}%, allowed difference SAR ${(allow_h / 100).toFixed(2)}${active ? '' : ', switched off'}`, { name_en, name_ar, markup_bp, allow_h, active });
    return { ok: true, id: pid };
  });
}

/** A price as people write it in a file: 25, 25.5, "25.50 SAR", ٢٥٫٥. Null when it is not a price. */
function priceOf(v) {
  const s = String(v ?? '').replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660)).replace(/٫/g, '.').replace(/(SAR|SR|ر\.?\s?س\.?|ريال)/gi, '').replace(/[\s\u200e\u200f\u20c1]/g, '').replace(/^(\d{1,3}),(\d{3})(\.\d+)?$/, '$1$2$3');
  if (!/^\d{1,5}(\.\d{1,2}0*)?$/.test(s)) return null;
  const h = Math.round(Number(s) * 100);
  return h > 0 ? h : null;
}
const lineKey = (l) => `n:${normalizeName(l.name_en || l.name_ar)}|${normalizeName(l.size)}`;

/** A delivery app's price list from a file. Without `confirm` it is only checked. Saving replaces the whole list; the matches made before stay. */
function saveList(db, user, id, body = {}) {
  allowed(user);
  const place = placeOf(db, String(id));
  if (!place.id) throw notFound('Delivery app not found');
  const file_name = word(body.file_name, 200, 'file name', false);
  const asked = S.arr(body.lines);
  if (!asked.length) throw bad('The file has no rows to read');
  if (asked.length > MAX_LINES) throw bad(`The list has too many rows (${MAX_LINES} at most)`);
  const before = listLines(db, place.id), old = new Map(before.map((l) => [l.key, l]));
  const seen = new Map();
  const n = { new: 0, changed: 0, same: 0, gone: 0, no_price: 0, left_out: 0 };
  const rows = asked.map((a, i) => {
    const l = { row: Number.isInteger(a.row) ? a.row : i + 1, name_en: String(a.name_en ?? '').trim().slice(0, 200) || null, name_ar: String(a.name_ar ?? '').trim().slice(0, 200) || null, size: String(a.size ?? '').trim().slice(0, 80) || null, price: String(a.price ?? '').trim().slice(0, 40) };
    const price_h = priceOf(l.price);
    let problem = null;
    if (!normalizeName(l.name_en || l.name_ar)) problem = 'No item name';
    else if (!l.price) { n.no_price++; return { ...l, no_price: true }; } // a row left empty in the till's menu: not sold there
    else if (price_h == null) problem = 'This is not a price';
    const key = lineKey(l);
    if (!problem && seen.has(key)) problem = seen.get(key) === price_h ? 'The same item is in the list twice' : 'The same item is in the list twice, with another price';
    if (problem) { n.left_out++; return { ...l, problem }; }
    seen.set(key, price_h);
    return { ...l, key, price_h };
  });
  const good = rows.filter((r) => r.key);
  // The price before: the same name in the list, or another line of it for the same till item (typed by hand, or under another name).
  const till = tillRows(db).rows, chosen = choices(db, place.key), was = pair(till, before, chosen).taken, now = pair(till, good.map((r) => ({ ...r, hidden: false })), chosen).how;
  const kept = new Set();
  for (const r of good) {
    const l = old.get(r.key) || (now.has(r.key) && was.get(now.get(r.key).id)) || null;
    if (l) kept.add(l.key);
    r.was_h = l && l.price_h;
    n[!l ? 'new' : l.price_h === r.price_h ? 'same' : 'changed']++;
  }
  n.gone = before.filter((l) => !kept.has(l.key)).length;
  if (!body.confirm) return { ok: true, saved: false, counts: n, rows: rows.map(({ key: _k, ...r }) => r) };
  if (!good.length) throw bad('No row in the file has both a name and a price');
  return db.tx(() => {
    db.prepare('DELETE FROM price_lines WHERE place_id=?').run(place.id);
    const ins = db.prepare('INSERT INTO price_lines (place_id, name_key, name_en, name_ar, size, price_h, updated_by, updated_at) VALUES (?,?,?,?,?,?,?,?)');
    const now = S.now();
    for (const r of good) ins.run(place.id, r.key, r.name_en, r.name_ar, r.size, r.price_h, user.id, now);
    db.prepare('UPDATE price_places SET file_name=?, list_by=?, list_at=? WHERE id=?').run(file_name, user.id, now, place.id);
    audit(db, user, 'PRICE_LIST_SAVED', 'price_check', place.id, `${place.name_en}: price list with ${good.length} line(s)${file_name ? ` from ${file_name}` : ''}`, { file_name, ...n });
    return { ok: true, saved: true, counts: n, lines: good.length };
  });
}

/** One price typed by hand for a till item in a delivery app; empty = the item is not sold there. */
function typePrice(db, user, id, body = {}) {
  allowed(user);
  const place = placeOf(db, String(id));
  if (!place.id) throw notFound('Delivery app not found');
  const till = tillRows(db).rows, r = till.find((x) => x.id === String(body.id ?? ''));
  if (!r) throw notFound('Menu item not found');
  const raw = String(body.price ?? '').trim(), price_h = raw ? priceOf(raw) : null;
  if (raw && price_h == null) throw bad('Enter a price like 25 or 25.50, or leave it empty when the item is not sold there');
  const c = compare(db, till, { ...place }, listLines(db, place.id)).cells.get(r.id);
  return db.tx(() => {
    const now = S.now();
    if (!raw) { if (c && c.key) db.prepare('DELETE FROM price_lines WHERE place_id=? AND name_key=?').run(place.id, c.key); }
    else if (c && c.key) db.prepare('UPDATE price_lines SET price_h=?, updated_by=?, updated_at=? WHERE place_id=? AND name_key=?').run(price_h, user.id, now, place.id, c.key);
    else {
      let key = `t:${r.id}`; // the till's own item, so it needs no matching
      while (db.prepare('SELECT 1 AS n FROM price_lines WHERE place_id=? AND name_key=?').get(place.id, key)) key += '+'; // that line is another till item's now
      db.prepare('INSERT INTO price_lines (place_id, name_key, name_en, name_ar, size, price_h, updated_by, updated_at) VALUES (?,?,?,?,?,?,?,?)').run(place.id, key, r.name_en, r.name_ar, r.size, price_h, user.id, now);
      db.prepare('DELETE FROM price_matches WHERE place=? AND other_key=?').run(place.key, key); // a choice for a line of another list stays remembered
      db.prepare('INSERT INTO price_matches (place, other_key, menu_item_id, size_key, created_by, created_at) VALUES (?,?,?,?,?,?)').run(place.key, key, r.menu_item_id, r.size_key, user.id, now);
    }
    db.prepare('UPDATE price_places SET list_by=?, list_at=? WHERE id=?').run(user.id, now, place.id);
    audit(db, user, 'PRICE_TYPED', 'price_check', place.id, `${place.name_en}: ${r.name_en || r.name_ar || r.menu_item_id}${r.size ? ` (${r.size})` : ''} ${raw ? `SAR ${(price_h / 100).toFixed(2)}` : 'not sold there'}`, { till: r.id, was_h: c ? c.price_h : null, price_h });
    return { ok: true };
  });
}

module.exports = { view, mark, unmark, match, savePlace, saveList, typePrice, internal: { tillRows, appLines, pair, compare, priceOf, expected } };
