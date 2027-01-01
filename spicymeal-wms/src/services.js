'use strict';
// Business rules for SpicyMeal ERP. HTTP-agnostic: every function takes (db, user, input).

const { putFile, readFile, removeFile } = require('./filestore');

class AppError extends Error {
  constructor(status, message, data) { super(message); this.status = status; if (data) this.data = data; } // data: extra fields for the screen
}
const bad = (m) => new AppError(400, m);
const notFound = (m = 'Not found') => new AppError(404, m);
const conflict = (m) => new AppError(409, m);

const TZ = 'Asia/Riyadh'; // UTC+3 all year (no daylight saving); SQL turns stored UTC times into Riyadh dates with date(x, '+3 hours')
const DEFAULT_WH = 1;
const COMMITTED = ['ACCEPTED', 'ASSIGNED', 'DISPATCHED', 'RECEIVED'];
const MAX_QTY = 1_000_000;

function today() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}
const now = () => new Date().toISOString();

// Optional weight typed in kg (up to 3 decimals), stored as whole grams. Stock itself stays in units.
function grams(v, field = 'weight') {
  if (v === '' || v === null || v === undefined) return null;
  const t = String(v).trim().replace(/,/g, '');
  if (!/^\d+(\.\d{1,3})?$/.test(t)) throw bad(`Invalid ${field}: ${v} (kg, up to 3 decimals)`);
  const g = Math.round(Number(t) * 1000);
  if (g <= 0) return null;
  if (g > 100_000_000) throw bad(`${field} is too large`);
  return g;
}

function isDate(s) { return typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s)) && new Date(s + 'T00:00:00Z').toISOString().slice(0, 10) === s; } // 2026-02-30 is not a date
function reqDate(s, field = 'date') { if (!isDate(s)) throw bad(`Invalid ${field}`); return s; }
// The date of something that has already happened (goods received, a count, production): today or earlier.
function pastDate(s, field = 'date') { reqDate(s, field); if (s > today()) throw bad('The date cannot be in the future'); return s; }
function qty(v, field = 'quantity') {
  if (v === '' || v === null || v === undefined) return 0;
  const n = Number(v);
  if (!Number.isInteger(n) || n < 0 || n > MAX_QTY) throw bad(`Invalid ${field}: ${v}`);
  return n;
}
function id(v, field = 'id') {
  const n = Number(v);
  if (!Number.isInteger(n) || n <= 0) throw bad(`Invalid ${field}`);
  return n;
}
function arr(v, field = 'lines') { if (!Array.isArray(v)) throw bad(`${field} must be a list`); return v; }
const IN = (a) => a.map(() => '?').join(',');

// ───── money: stored as integer halalas (1 SAR = 100) ─────
function money(v, field = 'price') {
  if (v === '' || v === null || v === undefined) return null;
  const s = String(v).trim().replace(/,/g, '');
  if (!/^\d+(\.\d{1,2})?$/.test(s)) throw bad(`Invalid ${field}: ${v} (use SAR, up to 2 decimals)`);
  const [w, f = ''] = s.split('.');
  const h = Number(w) * 100 + Number((f + '00').slice(0, 2));
  if (h > 100_000_000_00) throw bad(`${field} is too large`);
  return h;
}

// ───── change log (append-only) ─────
let heard = null;
/** Runs fn (not async) and gives the numbers of the change log lines written while it ran, by this server only. */
function hearAudit(fn) {
  const before = heard, mine = heard = [];
  try { fn(); } finally { heard = before; }
  return mine;
}
function audit(db, user, action, entity, entityId, summary, details) {
  const r = db.prepare('INSERT INTO audit_log (at, user_id, action, entity, entity_id, summary, details) VALUES (?,?,?,?,?,?,?)')
    .run(now(), user?.id ?? null, action, entity, entityId ?? null, String(summary).slice(0, 500), details === undefined ? null : JSON.stringify(details));
  if (heard) heard.push(Number(r.lastInsertRowid));
}

// ───── month-end lock: no quantity / stock / price changes dated in a locked month ─────
function isLocked(db, date) {
  return !!db.prepare('SELECT 1 FROM periods WHERE month=? AND locked=1').get(String(date).slice(0, 7));
}
function assertOpen(db, date) {
  if (isLocked(db, date)) throw conflict(`${String(date).slice(0, 7)} is closed by accounts (month-end lock) — changes for that month are not allowed`);
}

// ───────────────────────── inventory ledger ─────────────────────────

// Each item belongs to exactly one source (warehouse or factory), so stock is simply the item's ledger sum.
function stockOf(db, itemId) {
  return db.prepare('SELECT COALESCE(SUM(direction*quantity),0) s FROM inventory_transactions WHERE item_id=?').get(itemId).s;
}

// Stock at the end of a Riyadh day: the ledger entries made up to then.
// The stock at the end of a day. A movement counts on the day of its own document where it has one: a supplier delivery on its
// received date, a production batch on its production date and a count's difference on the counted day, even when they were typed
// in later. Everything else (orders, write-offs, returns) counts on the day it was recorded.
function stockOn(db, itemId, date) {
  return db.prepare(`SELECT COALESCE(SUM(t.direction*t.quantity),0) s FROM inventory_transactions t
      LEFT JOIN supplier_receipts sr ON t.reference_type='SUPPLIER_RECEIPT' AND sr.id=t.reference_id
      LEFT JOIN production_batches pb ON t.reference_type='PRODUCTION' AND pb.id=t.reference_id
      LEFT JOIN stock_counts sc ON t.reference_type='STOCK_COUNT' AND sc.id=t.reference_id
      WHERE t.item_id=? AND COALESCE(sr.received_date, pb.production_date, sc.count_date, date(t.created_at, '+3 hours')) <= ?`).get(itemId, date).s;
}

function stockMap(db, whId) {
  const m = new Map();
  const rows = whId
    ? db.prepare('SELECT item_id, SUM(direction*quantity) s FROM inventory_transactions WHERE warehouse_id=? GROUP BY item_id').all(whId)
    : db.prepare('SELECT item_id, SUM(direction*quantity) s FROM inventory_transactions GROUP BY item_id').all();
  for (const r of rows) m.set(r.item_id, r.s);
  return m;
}

// ───── sources (warehouse / factory) ─────
// A manager works on exactly one source; branches and accountants can see all.
const whOf = (user) => user.warehouse_id || DEFAULT_WH;
const isMgr = (user) => user.role === 'WAREHOUSE_MANAGER';

function listSources(db) {
  return db.prepare('SELECT id, name, code FROM warehouses WHERE active=1 ORDER BY id').all();
}
function sourceId(db, v) {
  const n = v === undefined || v === null || v === '' ? DEFAULT_WH : id(v, 'source');
  if (!db.prepare('SELECT 1 FROM warehouses WHERE id=? AND active=1').get(n)) throw bad('Unknown source');
  return n;
}
function requireOwnItem(user, item) {
  if (!item || (isMgr(user) && item.warehouse_id !== whOf(user))) throw notFound('Item not found');
  return item;
}

function post(db, user, { itemId, type, delta, refType, refId, branchId = null, note = null }) {
  if (!delta) return;
  db.prepare(`INSERT INTO inventory_transactions
    (item_id, transaction_type, quantity, direction, reference_type, reference_id, warehouse_id, branch_id, note, created_by, created_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?)`)
    .run(itemId, type, Math.abs(delta), delta > 0 ? 1 : -1, refType, refId,
      db.prepare('SELECT warehouse_id FROM items WHERE id=?').get(itemId).warehouse_id, branchId, note, user.id, now());
}

function itemsById(db) {
  const m = new Map();
  for (const r of db.prepare('SELECT * FROM items').all()) m.set(r.id, r);
  return m;
}

// every item's two names, for screens that list stock lines in Arabic (inactive items too: old lines still name them)
function itemNames(db) {
  return db.prepare('SELECT id, item_code, item_name, item_name_ar FROM items ORDER BY id').all();
}

function listItems(db, { warehouse_id, orderableOnly = false } = {}) {
  return db.prepare(`SELECT id, item_code, item_name, item_name_ar, category, unit, warehouse_id, orderable, reorder_level, photo FROM items
    WHERE active=1 ${warehouse_id ? 'AND warehouse_id=?' : ''} ${orderableOnly ? 'AND orderable=1' : ''}
    ORDER BY warehouse_id, sort_order, item_code`).all(...(warehouse_id ? [warehouse_id] : []));
}

function setItemUnit(db, user, itemId, { unit }) {
  const u = String(unit || '').trim();
  if (!u || u.length > 30) throw bad('Unit is required (max 30 characters)');
  itemId = id(itemId);
  requireOwnItem(user, db.prepare('SELECT * FROM items WHERE id=?').get(itemId));
  const before = db.prepare('SELECT item_code, unit FROM items WHERE id=?').get(itemId);
  db.prepare('UPDATE items SET unit=? WHERE id=?').run(u, itemId);
  if (before.unit !== u) audit(db, user, 'ITEM_UNIT', 'item', itemId, `${before.item_code} unit ${before.unit} → ${u}`);
  return { ok: true, unit: u };
}

// The item's picture, shown beside its name so branches and pickers know it by sight. One per item: a new one replaces the old.
// The administrator sets it for every item, a warehouse or factory manager for their own.
const MAX_ITEM_PHOTO = 1.5e6;
function ownItemRow(db, user, itemId) {
  return requireOwnItem(user, db.prepare('SELECT id, item_code, warehouse_id, photo FROM items WHERE id=?').get(id(itemId, 'item')));
}
function setItemPhoto(db, user, itemId, body) {
  const it = ownItemRow(db, user, itemId);
  const data = body && body.photo;
  if (typeof data !== 'string' || !data) throw bad('Choose a picture');
  const buf = Buffer.from(data.replace(/^data:[^,]*,/, ''), 'base64');
  const isJpeg = buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  const isPng = buf.length > 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  if (!isJpeg && !isPng) throw bad('The picture must be a JPEG or PNG file');
  if (buf.length > MAX_ITEM_PHOTO) throw new AppError(413, 'The picture is too large (at most 1.5 MB)');
  const name = `item-${it.id}-${require('node:crypto').randomBytes(8).toString('hex')}.${isJpeg ? 'jpg' : 'png'}`;
  return db.tx(() => {
    const old = db.prepare('SELECT photo FROM items WHERE id=?').get(it.id).photo;
    putFile(db, name, buf);
    db.prepare('UPDATE items SET photo=? WHERE id=?').run(name, it.id);
    audit(db, user, 'ITEM_PHOTO', 'item', it.id, `Item ${it.item_code}: picture ${old ? 'replaced' : 'added'}`);
    if (old) removeFile(db, old);
    return { ok: true, photo: name };
  });
}
function removeItemPhoto(db, user, itemId) {
  return db.tx(() => {
    const it = ownItemRow(db, user, itemId);
    if (!it.photo) throw notFound('This item has no picture');
    db.prepare('UPDATE items SET photo=NULL WHERE id=?').run(it.id);
    audit(db, user, 'ITEM_PHOTO', 'item', it.id, `Item ${it.item_code}: picture removed`);
    removeFile(db, it.photo);
    return { ok: true };
  });
}
// Anyone who sees items may see their pictures. The address carries the picture's name (?v=…), which changes with
// every new picture, so a phone keeps each one and does not ask for it again.
function getItemPhoto(db, itemId) {
  const it = db.prepare('SELECT photo FROM items WHERE id=?').get(id(itemId, 'item'));
  const f = it?.photo && readFile(db, it.photo);
  if (!f) throw notFound('This item has no picture');
  return { ...f, mime: it.photo.endsWith('.png') ? 'image/png' : 'image/jpeg', keep: true };
}

// Reorder level: when stock falls to this number or below, the item needs to be ordered. null = no alert.
function setReorderLevel(db, user, itemId, { reorder_level }) {
  itemId = id(itemId);
  requireOwnItem(user, db.prepare('SELECT * FROM items WHERE id=?').get(itemId));
  const v = reorder_level === '' || reorder_level === null || reorder_level === undefined ? null : qty(reorder_level, 'reorder level');
  const before = db.prepare('SELECT item_code, reorder_level FROM items WHERE id=?').get(itemId);
  db.prepare('UPDATE items SET reorder_level=? WHERE id=?').run(v, itemId);
  if (before.reorder_level !== v) audit(db, user, 'REORDER_LEVEL', 'item', itemId, `${before.item_code} reorder level ${before.reorder_level ?? '—'} → ${v ?? '—'}`);
  return { ok: true, reorder_level: v };
}

const needsReorder = (stock, level) => level !== null && level !== undefined && stock <= level;

// Accepted orders leave stock when they are accepted, but the goods stay on the shelf until they are dispatched.
function awaitingDispatch(db, wh) {
  return new Map(db.prepare(`SELECT oi.item_id, SUM(oi.accepted_quantity) n FROM orders o JOIN order_items oi ON oi.order_id=o.id
    WHERE o.warehouse_id=? AND o.status IN ('ACCEPTED','ASSIGNED') AND oi.accepted_quantity>0 GROUP BY oi.item_id`).all(wh).map((r) => [r.item_id, r.n]));
}

// The same at the end of an earlier day: orders accepted by then and not yet loaded by then. An order is "loaded" when
// all its sections are, which is when dispatched_at is set; a car loaded section by section over midnight counts as
// still on the shelf until then (a simplification: the goods of a half-loaded car may already have left).
function awaitingDispatchOn(db, wh, date) {
  return new Map(db.prepare(`SELECT oi.item_id, SUM(oi.accepted_quantity) n FROM orders o JOIN order_items oi ON oi.order_id=o.id
    WHERE o.warehouse_id=? AND o.status IN ('ACCEPTED','ASSIGNED','DISPATCHED','RECEIVED') AND oi.accepted_quantity>0
      AND o.accepted_at IS NOT NULL AND date(o.accepted_at, '+3 hours') <= ? AND (o.dispatched_at IS NULL OR date(o.dispatched_at, '+3 hours') > ?)
    GROUP BY oi.item_id`).all(wh, date, date).map((r) => [r.item_id, r.n]));
}

function inventory(db, user) {
  const wh = whOf(user);
  const stock = stockMap(db, wh);
  const waiting = awaitingDispatch(db, wh);
  const last = new Map(db.prepare('SELECT item_id, MAX(created_at) t FROM inventory_transactions WHERE warehouse_id=? GROUP BY item_id').all(wh).map((r) => [r.item_id, r.t]));
  return listItems(db, { warehouse_id: wh }).map((i) => {
    const st = stock.get(i.id) ?? 0;
    return { ...i, stock: st, awaiting_dispatch: waiting.get(i.id) || 0, last_movement: last.get(i.id) ?? null, needs_reorder: needsReorder(st, i.reorder_level) };
  });
}

function itemLedger(db, user, itemId) {
  const item = requireOwnItem(user, db.prepare('SELECT id, item_code, item_name, item_name_ar, category, unit, warehouse_id, reorder_level, photo FROM items WHERE id=?').get(id(itemId)));
  const rows = db.prepare(`
    SELECT t.id, t.created_at, t.transaction_type, t.quantity, t.direction, t.reference_type, t.reference_id, t.note,
           b.branch_name, u.name AS created_by_name,
           CASE WHEN t.reference_type='SUPPLIER_RECEIPT' THEN (SELECT s.supplier_name FROM supplier_receipts r JOIN suppliers s ON s.id=r.supplier_id WHERE r.id=t.reference_id) END AS supplier_name
    FROM inventory_transactions t
    LEFT JOIN branches b ON b.id=t.branch_id
    JOIN users u ON u.id=t.created_by
    WHERE t.item_id=? ORDER BY t.id`).all(item.id);
  let bal = 0;
  for (const r of rows) { bal += r.direction * r.quantity; r.balance = bal; }
  return { item, stock: bal, transactions: rows.reverse() };
}

// ───────────────────────── orders ─────────────────────────

function orderHeader(db, orderId) {
  return db.prepare(`
    SELECT o.*, b.branch_name, b.branch_code, w.name AS source_name, w.code AS source_code,
           ua.name AS accepted_by_name, uc.name AS created_by_name,
           udisp.name AS dispatched_by_name, udel.name AS delivered_by_name,
           r.received_at, ur.name AS received_by_name, r.notes AS receiving_notes
    FROM orders o JOIN branches b ON b.id=o.branch_id JOIN warehouses w ON w.id=o.warehouse_id
    LEFT JOIN users ua ON ua.id=o.accepted_by
    LEFT JOIN users uc ON uc.id=o.created_by
    LEFT JOIN receivings r ON r.order_id=o.id
    LEFT JOIN users ur ON ur.id=r.received_by
    LEFT JOIN users udisp ON udisp.id=o.dispatched_by
    LEFT JOIN users udel ON udel.id=o.delivered_by
    WHERE o.id=?`).get(orderId);
}

function orderLines(db, orderId) {
  return db.prepare(`
    SELECT oi.item_id, i.item_code, i.item_name, i.item_name_ar, i.category, i.unit, i.reorder_level, i.photo,
           oi.requested_quantity, oi.accepted_quantity,
           ri.received_quantity
    FROM order_items oi JOIN items i ON i.id=oi.item_id
    JOIN orders o ON o.id=oi.order_id
    LEFT JOIN receivings r ON r.order_id=o.id
    LEFT JOIN receiving_items ri ON ri.receiving_id=r.id AND ri.item_id=oi.item_id
    WHERE oi.order_id=? ORDER BY i.sort_order`).all(orderId);
}

// A short code for what the branch asked for (items and requested quantities). The manager's page sends it back on
// accept, so an order the branch changed after the page was opened is refused instead of accepted unseen.
function orderVersion(lines) {
  const key = lines.map((l) => `${l.item_id}:${l.requested_quantity}`).sort().join(',');
  return require('node:crypto').createHash('sha256').update(key).digest('hex').slice(0, 16);
}

function getOrder(db, user, orderId) {
  const o = orderHeader(db, id(orderId));
  if (!o) throw notFound('Order not found');
  if (user.role === 'BRANCH' && o.branch_id !== user.branch_id) throw notFound('Order not found');
  if (isMgr(user) && o.warehouse_id !== whOf(user)) throw notFound('Order not found');
  const lines = orderLines(db, o.id);
  Object.assign(o, sectionSummary(db, o.id));
  o.version = orderVersion(lines);
  o.too_late = deadDraft(db, o) ? 1 : 0; // a draft whose day (or ordering time) has passed can no longer be sent
  const committed = COMMITTED.includes(o.status);
  if (user.role === 'BRANCH' && !committed) lines.forEach((l) => { l.accepted_quantity = null; });
  if (user.role === 'WAREHOUSE_MANAGER') {
    const stock = stockMap(db, o.warehouse_id);
    lines.forEach((l) => { l.stock = stock.get(l.item_id) ?? 0; });
  }
  const totals = lines.reduce((t, l) => ({
    requested: t.requested + l.requested_quantity,
    accepted: t.accepted + (l.accepted_quantity ?? 0),
    received: t.received + (l.received_quantity ?? 0),
  }), { requested: 0, accepted: 0, received: 0 });
  const discrepancies = o.status === 'RECEIVED'
    ? lines.filter((l) => (l.accepted_quantity ?? 0) !== (l.received_quantity ?? 0)).length : 0;
  if (discrepancies) { // why an item arrived short, once the manager has said it (asked: it still needs a reason)
    const why = require('./shortages').forOrder(db, o.id);
    lines.forEach((l) => { const w = why.get(l.item_id); if (w) Object.assign(l, { short_asked: w.reason ? 0 : 1, short_reason: w.reason, short_note: w.note }); });
  }
  return { ...o, lines, totals, discrepancies };
}

// Branch: fetch (or return empty shell for) the branch's order on a date
function branchOrderForDate(db, user, date, source) {
  reqDate(date);
  const wh = sourceId(db, source);
  const o = db.prepare('SELECT id FROM orders WHERE branch_id=? AND order_date=? AND warehouse_id=? AND urgent=0').get(user.branch_id, date, wh);
  if (!o) return { id: null, order_date: date, warehouse_id: wh, status: null, lines: [] };
  return getOrder(db, user, o.id);
}

const OPEN = ['DRAFT', 'SUBMITTED']; // branch can still edit
// When an invoice of day d is due: a day of the month after it (the 31st of a short month is its last day), or a number of days later.
function dueFrom(d, s) {
  if (!d || !s) return null;
  if (s.payment_terms_day) {
    const [y, m] = d.split('-').map(Number);
    return new Date(Date.UTC(y, m, Math.min(s.payment_terms_day, new Date(Date.UTC(y, m + 1, 0)).getUTCDate()))).toISOString().slice(0, 10);
  }
  return s.payment_terms_days != null ? addDays(d, s.payment_terms_days) : null;
}
const addDays = (d, n) => { const x = new Date(d + 'T00:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };

// Order cut-off, set by the administrator. cutoff_time '' = none. Otherwise a branch can send or change an
// order for date D until cutoff_time (Riyadh) on day D − cutoff_days (0 = the delivery day, 1 = the day before).
function cutoffSettings(db) {
  const get = (k) => db.prepare('SELECT value FROM app_meta WHERE key=?').get(k)?.value;
  return { cutoff_time: get('orders.cutoff_time') || '', cutoff_days: Number(get('orders.cutoff_days') ?? 1) };
}
function orderDeadline(db, date) {
  const { cutoff_time: t, cutoff_days: days } = cutoffSettings(db);
  if (!t) return null;
  return new Date(Date.parse(`${addDays(date, -days)}T${t}:00+03:00`)).toISOString();
}
const orderingClosed = (db, date) => { const d = orderDeadline(db, date); return d !== null && now() >= d; };
// A draft that was never sent and whose day has passed (or whose ordering time is over) is dead: it no longer blocks a new order.
const deadDraft = (db, o) => o.status === 'DRAFT' && (o.order_date < today() || orderingClosed(db, o.order_date));

function openOrderFor(db, branchId, wh) {
  return db.prepare(`SELECT id, order_date, status FROM orders WHERE branch_id=? AND warehouse_id=? AND urgent=0 AND status IN ('DRAFT','SUBMITTED')
    ORDER BY order_date`).all(branchId, wh).find((o) => !deadDraft(db, o));
}

// Branch: what happens when "Start new order" is pressed for a source.
function newOrderInfo(db, user, source) {
  const wh = sourceId(db, source);
  const open = openOrderFor(db, user.branch_id, wh);
  const t = today();
  const taken = new Set(db.prepare('SELECT order_date d FROM orders WHERE branch_id=? AND warehouse_id=? AND urgent=0 AND order_date BETWEEN ? AND ?')
    .all(user.branch_id, wh, t, addDays(t, 7)).map((r) => r.d));
  const free = [];
  for (let i = 0; i <= 7; i++) if (!taken.has(addDays(t, i)) && !orderingClosed(db, addDays(t, i))) free.push(addDays(t, i));
  return { source: db.prepare('SELECT id, name, code FROM warehouses WHERE id=?').get(wh), open_order: open || null, free_dates: free, suggested_date: free[0] || null,
    deadlines: Object.fromEntries(free.map((d) => [d, orderDeadline(db, d)])) };
}

// Branch: create or edit an order. Editing is allowed while DRAFT or SUBMITTED (until the manager accepts it).
// One order per day per source: an earlier order still waiting for its manager does not block a later day (28 Dec 2026
// audit, SC-9; the evening order for tomorrow must go out while today's waits).
function saveBranchOrder(db, user, { order_id, date, lines, submit, source }) {
  const clean = new Map();
  for (const l of arr(lines)) {
    const q = qty(l.quantity);
    if (q > 0) clean.set(id(l.item_id, 'item'), q);
  }
  const items = itemsById(db);

  return db.tx(() => {
    let o;
    if (order_id) {
      o = db.prepare('SELECT * FROM orders WHERE id=?').get(id(order_id, 'order'));
      if (!o || o.branch_id !== user.branch_id) throw notFound('Order not found');
    } else {
      reqDate(date);
      const wh = sourceId(db, source);
      o = db.prepare('SELECT * FROM orders WHERE branch_id=? AND order_date=? AND warehouse_id=? AND urgent=0').get(user.branch_id, date, wh);
      if (o && !OPEN.includes(o.status)) throw conflict(`There is already an order for ${date} (${o.status.toLowerCase()}) — choose another date`);
    }
    if (o && !OPEN.includes(o.status)) throw conflict(`This order is already ${o.status.toLowerCase()} and can no longer be changed`);
    const day = o ? o.order_date : date;
    if (orderingClosed(db, day)) {
      const at = cutoffSettings(db).cutoff_time;
      throw conflict(o?.status === 'SUBMITTED' ? `Ordering for ${day} closed at ${at} — call the warehouse to change this order` : `Ordering for ${day} closed at ${at} — start a new order for a later date`);
    }
    if (o && o.status === 'DRAFT' && day < today()) throw conflict(`The date of this draft (${day}) has passed — start a new order`);
    assertOpen(db, day);
    const wh = o ? o.warehouse_id : sourceId(db, source);
    for (const itemId of clean.keys()) {
      const it = items.get(itemId);
      if (!it) throw bad('Unknown or inactive item');
      if (!it.active || !it.orderable) throw bad(`Unknown or inactive item: ${it.item_code} ${it.item_name} — reload the page to see the current list`);
      if (it.warehouse_id !== wh) throw bad(`${it.item_code} is not supplied by this source`);
    }
    const willBeSubmitted = submit || o?.status === 'SUBMITTED';
    if (willBeSubmitted && clean.size === 0) throw bad('Enter at least one quantity');
    if (!o) {
      const r = db.prepare('INSERT INTO orders (branch_id, warehouse_id, order_date, status, created_by, created_at) VALUES (?,?,?,?,?,?)')
        .run(user.branch_id, wh, date, 'DRAFT', user.id, now());
      o = { id: Number(r.lastInsertRowid), status: 'DRAFT', order_date: date };
    }
    // what the department had already been sent, so a change to a sent order is written down with its lines
    const had = o.status === 'SUBMITTED' ? new Map(db.prepare('SELECT item_id, requested_quantity q FROM order_items WHERE order_id=?').all(o.id).map((l) => [l.item_id, l.q])) : null;
    db.prepare('DELETE FROM order_items WHERE order_id=?').run(o.id);
    const ins = db.prepare('INSERT INTO order_items (order_id, item_id, requested_quantity) VALUES (?,?,?)');
    for (const [itemId, q] of clean) ins.run(o.id, itemId, q);
    if (submit && o.status === 'DRAFT') {
      db.prepare("UPDATE orders SET status='SUBMITTED', submitted_at=? WHERE id=?").run(now(), o.id);
      const dept = db.prepare('SELECT name FROM warehouses WHERE id=?').get(wh)?.name || 'the department';
      audit(db, user, 'ORDER_SENT', 'order', o.id, `Order #${o.id} for ${o.order_date} sent to ${dept}: ${clean.size} item(s)`);
      require('./orderalerts').newOrder(db, user, o.id);
    } else if (had) {
      const diffs = [];
      for (const itemId of new Set([...had.keys(), ...clean.keys()])) {
        const from = had.get(itemId) || 0, to = clean.get(itemId) || 0;
        if (from !== to) diffs.push({ item: items.get(itemId)?.item_code || String(itemId), from, to });
      }
      if (diffs.length) audit(db, user, 'ORDER_CHANGED', 'order', o.id, `Order #${o.id} changed by the branch: ${diffs.map((d) => `${d.item} ${d.from}→${d.to}`).join(', ')}`, diffs);
    }
    return getOrder(db, user, o.id);
  });
}

// A second order on the same day, when something ran out: sent at once, with the reason, even after the ordering time.
// One urgent order a day per branch (factory and warehouse items together, split by source like the day's order).
// The manager accepts or rejects it like any order.
function saveUrgentOrder(db, user, { date, reason, lines }) {
  reqDate(date);
  const why = String(reason || '').trim();
  if (!why) throw bad('Write why this order cannot wait for tomorrow');
  const items = itemsById(db);
  const bySrc = new Map();
  for (const l of arr(lines)) {
    const q = qty(l.quantity);
    if (q <= 0) continue;
    const it = items.get(id(l.item_id, 'item'));
    if (!it || !it.active || !it.orderable) throw bad('Unknown or inactive item');
    if (!bySrc.has(it.warehouse_id)) bySrc.set(it.warehouse_id, new Map());
    bySrc.get(it.warehouse_id).set(it.id, q);
  }
  if (!bySrc.size) throw bad('Enter at least one quantity');
  return db.tx(() => {
    assertOpen(db, date);
    const had = db.prepare("SELECT id FROM orders WHERE branch_id=? AND order_date=? AND urgent=1 AND status<>'REJECTED'").get(user.branch_id, date);
    if (had) throw conflict(`You already sent an urgent order for ${date}. Only one urgent order a day is allowed`);
    const ids = [];
    for (const [wh, clean] of bySrc) {
      const oid = Number(db.prepare("INSERT INTO orders (branch_id, warehouse_id, order_date, status, created_by, created_at, submitted_at, urgent, urgent_reason) VALUES (?,?,?,'SUBMITTED',?,?,?,1,?)")
        .run(user.branch_id, wh, date, user.id, now(), now(), why.slice(0, 300)).lastInsertRowid);
      const ins = db.prepare('INSERT INTO order_items (order_id, item_id, requested_quantity) VALUES (?,?,?)');
      for (const [itemId, q] of clean) ins.run(oid, itemId, q);
      audit(db, user, 'URGENT_ORDER', 'order', oid, `Urgent order #${oid} for ${date}: ${why.slice(0, 200)}`);
      require('./orderalerts').newOrder(db, user, oid);
      ids.push(oid);
    }
    return { ids, orders: ids.map((x) => getOrder(db, user, x)) };
  });
}

// An order nobody decided on by the end of its day keeps the branch from sending a new one. Once the day has passed the
// branch can take it back; it then counts like any order the department did not accept.
function cancelLateOrder(db, user, orderId) {
  return db.tx(() => {
    const o = db.prepare('SELECT * FROM orders WHERE id=?').get(id(orderId, 'order'));
    if (!o || o.branch_id !== user.branch_id) throw notFound('Order not found');
    if (o.status !== 'SUBMITTED') throw conflict(`This order is already ${o.status.toLowerCase()} and can no longer be changed`);
    if (o.order_date >= today()) throw conflict('The day of this order has not passed yet: change the order instead');
    // no closed-month check: an undecided order moved no stock, and leaving it open would stop the branch from ordering
    // kept apart from a department's rejection (branch_cancelled_at): the branch is not blamed for it and it is not counted
    // against the department either
    db.prepare("UPDATE orders SET status='REJECTED', reject_reason=?, accepted_by=?, accepted_at=?, branch_cancelled_at=? WHERE id=?").run('Not decided in time: cancelled by the branch', user.id, now(), now(), o.id);
    audit(db, user, 'ORDER_CANCELLED', 'order', o.id, `Order #${o.id} for ${o.order_date} was never decided: cancelled by the branch`);
    return getOrder(db, user, o.id);
  });
}

// ───── one order for the day, from both sources ─────
// The branch fills one list with factory and warehouse items together. Saving splits it by source: each part is an
// ordinary order that goes to its own manager (factory manager or warehouse manager), who accepts or rejects it.

// What the branch sees for a day: each source's part, and whether it can still be changed.
function branchDayOrder(db, user, date) {
  reqDate(date);
  const closed = orderingClosed(db, date);
  const parts = listSources(db).map((src) => {
    const row = db.prepare('SELECT id FROM orders WHERE branch_id=? AND order_date=? AND warehouse_id=? AND urgent=0').get(user.branch_id, date, src.id);
    const order = row ? getOrder(db, user, row.id) : null;
    let editable = !closed && date >= today(), reason = closed ? 'Ordering for this day is closed' : null;
    if (order && !(OPEN.includes(order.status) && !order.too_late)) { editable = false; reason = order.too_late ? 'Too late to send' : `Already ${order.status.toLowerCase()}`; }
    // an earlier order still waiting for this source is shown (so a late one can be taken back), but no longer blocks this day
    return { source: src, order, editable, reason, open_elsewhere: !order ? openOrderFor(db, user.branch_id, src.id) || null : null };
  });
  return { date, deadline: orderDeadline(db, date), closed, parts };
}

// Days the branch can start a new order for, and to which source. One order per day per source (28 Dec 2026 audit, SC-9):
// a day is offered while at least one source has no live order on it, and an order waiting for its manager on another day
// blocks nothing. open_sources are the sources still free on the first offered day; partial says the other source already
// has that day's order.
function dayOrderDates(db, user) {
  const t = today();
  const srcs = listSources(db);
  const free = [], openOn = new Map();
  for (let i = 0; i <= 7; i++) {
    const d = addDays(t, i);
    if (orderingClosed(db, d)) continue;
    const taken = db.prepare('SELECT id, order_date, status, warehouse_id FROM orders WHERE branch_id=? AND order_date=? AND urgent=0').all(user.branch_id, d).filter((o) => !deadDraft(db, o)).map((o) => o.warehouse_id);
    const open = srcs.filter((src) => !taken.includes(src.id));
    if (open.length) { free.push(d); openOn.set(d, open); }
  }
  const first = free[0] || null, open_sources = (first ? openOn.get(first) : srcs).map((src) => ({ id: src.id, code: src.code, name: src.name }));
  return { free_dates: free, suggested_date: first, deadlines: Object.fromEntries(free.map((d) => [d, orderDeadline(db, d)])), open_sources, partial: !!first && open_sources.length < srcs.length };
}

// Save the day's order: lines from both sources together. A source whose part can no longer change must not get lines
// that differ from what it has; a draft part left empty is removed.
function saveDayOrder(db, user, { date, lines, submit }) {
  reqDate(date);
  const items = itemsById(db);
  const bySrc = new Map();
  for (const l of arr(lines)) {
    const q = qty(l.quantity);
    if (q <= 0) continue;
    const it = items.get(id(l.item_id, 'item'));
    if (!it) throw bad('Unknown or inactive item');
    if (!bySrc.has(it.warehouse_id)) bySrc.set(it.warehouse_id, []);
    bySrc.get(it.warehouse_id).push({ item_id: it.id, quantity: q });
  }
  if (submit && !bySrc.size) throw bad('Enter at least one quantity');
  // the day's supplier invoices (bread, drinks delivered to the branch) must be photographed before the order goes (src/branchinvoices.js)
  if (submit) require('./branchinvoices').assertGate(db, user);
  return db.tx(() => {
    const day = branchDayOrder(db, user, date);
    for (const part of day.parts) {
      const mine = bySrc.get(part.source.id) || [];
      const name = part.source.name;
      if (!part.editable) {
        if (!mine.length) continue; // the page sends only the parts that can change, or all of them unchanged
        const had = new Map((part.order?.status === 'REJECTED' || part.order?.too_late ? [] : part.order?.lines || []).map((l) => [l.item_id, l.requested_quantity]));
        const same = mine.length === [...had.values()].filter((q) => q > 0).length && mine.every((l) => had.get(l.item_id) === l.quantity);
        if (!same) throw conflict(`${name}: ${part.reason || 'this part can no longer be changed'}`);
        continue;
      }
      if (!mine.length) {
        if (part.order?.status === 'DRAFT') {
          db.prepare('DELETE FROM order_items WHERE order_id=?').run(part.order.id);
          db.prepare('DELETE FROM orders WHERE id=?').run(part.order.id);
        } else if (part.order?.status === 'SUBMITTED') {
          throw conflict(`Your ${name.toLowerCase()} order is already sent — keep at least one item in it, or call the ${name.toLowerCase()} to cancel it`);
        }
        continue;
      }
      saveBranchOrder(db, user, part.order ? { order_id: part.order.id, lines: mine, submit } : { date, source: part.source.id, lines: mine, submit });
    }
    return branchDayOrder(db, user, date);
  });
}

function listOrders(db, user, { date, from, to, branch_id, status, diff, source } = {}) {
  const where = [];
  const p = [];
  if (isMgr(user)) { where.push('o.warehouse_id=?'); p.push(whOf(user)); }
  else if (source) { where.push('o.warehouse_id=?'); p.push(sourceId(db, source)); }
  if (user.role === 'BRANCH') { where.push('o.branch_id=?'); p.push(user.branch_id); }
  else if (branch_id) { where.push('o.branch_id=?'); p.push(id(branch_id, 'branch')); }
  if (date) { where.push('o.order_date=?'); p.push(reqDate(date)); }
  if (from) { where.push('o.order_date>=?'); p.push(reqDate(from, 'from')); }
  if (to) { where.push('o.order_date<=?'); p.push(reqDate(to, 'to')); }
  if (status) {
    const s = String(status).split(',');
    where.push(`o.status IN (${IN(s)})`); p.push(...s);
  }
  if (user.role !== 'BRANCH') where.push("o.status <> 'DRAFT'");
  const rows = db.prepare(`SELECT * FROM (
    SELECT o.id, o.order_date, o.status, o.submitted_at, o.accepted_at, o.branch_id, b.branch_name, b.branch_code, o.urgent, o.urgent_reason,
           o.warehouse_id, w.name AS source_name, w.code AS source_code,
           (SELECT GROUP_CONCAT(name, ' · ') FROM (SELECT DISTINCT d.name FROM order_sections s JOIN drivers d ON d.id=s.driver_id WHERE s.order_id=o.id ORDER BY d.name)) AS driver_name,
           COUNT(oi.id) AS line_count,
           COALESCE(SUM(oi.requested_quantity),0) AS requested_total,
           COALESCE(SUM(oi.accepted_quantity),0) AS accepted_total,
           (SELECT COALESCE(SUM(ri.received_quantity),0) FROM receivings r JOIN receiving_items ri ON ri.receiving_id=r.id WHERE r.order_id=o.id) AS received_total,
           (SELECT COUNT(*) FROM receivings r JOIN receiving_items ri ON ri.receiving_id=r.id WHERE r.order_id=o.id AND ri.received_quantity<>ri.accepted_quantity) AS discrepancies
    FROM orders o JOIN branches b ON b.id=o.branch_id JOIN warehouses w ON w.id=o.warehouse_id
    LEFT JOIN order_items oi ON oi.order_id=o.id
    ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
    GROUP BY o.id, b.id, w.id) x ${diff === '1' ? 'WHERE discrepancies > 0' : ''} ORDER BY order_date DESC, branch_code, urgent, warehouse_id`).all(...p);
  if (user.role === 'BRANCH') rows.forEach((r) => { if (!COMMITTED.includes(r.status)) r.accepted_total = null; r.too_late = deadDraft(db, r) ? 1 : 0; });
  return rows;
}

function ownOrder(db, user, orderId, cols = '*') {
  const o = db.prepare(`SELECT ${cols}, warehouse_id FROM orders WHERE id=?`).get(orderId);
  if (!o || (isMgr(user) && o.warehouse_id !== whOf(user))) throw notFound('Order not found');
  return o;
}

// Manager: accept a SUBMITTED order, or revise accepted quantities on an ACCEPTED/ASSIGNED order.
// A REJECTED order is the department's to put right (Ahmed, 2026-12-22): the branch cannot order again for that day, so
// until the day has passed the same department can still accept it, with lower quantities if needed.
// version: the order's version from the page the manager reviewed (see orderVersion).
function acceptOrder(db, user, orderId, { lines, version }) {
  orderId = id(orderId);
  const input = new Map(), shown = new Map();
  for (const l of arr(lines)) {
    const k = id(l.item_id, 'item');
    input.set(k, qty(l.accepted_quantity, 'accepted quantity'));
    if (l.requested_quantity !== undefined && l.requested_quantity !== null) shown.set(k, qty(l.requested_quantity, 'requested quantity'));
  }

  return db.tx(() => {
    const o = ownOrder(db, user, orderId);
    assertOpen(db, o.order_date);
    const rejected = o.status === 'REJECTED';
    if (rejected && o.order_date < today()) throw conflict('The day of this rejected order has passed, so it can no longer be accepted');
    const first = o.status === 'SUBMITTED' || rejected;
    if (!first && !['ACCEPTED', 'ASSIGNED'].includes(o.status)) {
      throw conflict(`Order is ${o.status.toLowerCase()}; accepted quantities can only be changed before dispatch`);
    }
    const existing = db.prepare('SELECT * FROM order_items WHERE order_id=?').all(orderId);
    const known = new Set(existing.map((e) => e.item_id));
    const changed = () => conflict('The branch changed this order while you were reviewing it — reload the page');
    if (version !== undefined && version !== null && version !== '') {
      if (String(version) !== orderVersion(existing)) throw changed();
    } else if (first && input.size) {
      // No version (a page opened before versions existed): every line must show the requested quantity it was
      // reviewed with, and the lines must be exactly the order's items.
      if (input.size !== existing.length || existing.some((e) => !input.has(e.item_id) || shown.get(e.item_id) !== e.requested_quantity)) throw changed();
    }
    for (const k of input.keys()) if (!known.has(k)) throw changed();

    const items = itemsById(db);
    // A section already loaded in a car can no longer change.
    const loaded = new Set(db.prepare('SELECT section FROM order_sections WHERE order_id=? AND loaded_at IS NOT NULL').all(orderId).map((r) => r.section));
    const plan = existing.map((e) => {
      const oldQ = first ? 0 : (e.accepted_quantity ?? 0);
      const newQ = input.has(e.item_id) ? input.get(e.item_id) : (first ? e.requested_quantity : (e.accepted_quantity ?? 0));
      return { e, oldQ, newQ, delta: newQ - oldQ };
    });
    if (plan.reduce((s, x) => s + x.newQ, 0) === 0) throw bad('All accepted quantities are zero — reject the order instead');
    const lockedLine = plan.find((x) => x.delta !== 0 && loaded.has(items.get(x.e.item_id).category));
    if (lockedLine) throw conflict(`${items.get(lockedLine.e.item_id).category} is already loaded in the car — its quantities can no longer change`);

    // Stock may go negative (business decision 15/09/2026). Shortages are reported, not blocked.

    const upd = db.prepare('UPDATE order_items SET accepted_quantity=? WHERE id=?');
    let changes = 0;
    for (const x of plan) {
      if (first || x.delta !== 0) upd.run(x.newQ, x.e.id);
      if (x.delta === 0) continue;
      changes++;
      post(db, user, first
        ? { itemId: x.e.item_id, type: 'BRANCH_ORDER_ACCEPTED', delta: -x.newQ, refType: 'ORDER', refId: orderId, branchId: o.branch_id }
        : { itemId: x.e.item_id, type: 'BRANCH_ORDER_REVISION', delta: -x.delta, refType: 'ORDER', refId: orderId, branchId: o.branch_id,
            note: `Accepted changed ${x.oldQ} → ${x.newQ}` });
    }
    if (first) {
      db.prepare("UPDATE orders SET status='ACCEPTED', reject_reason=NULL, accepted_by=?, accepted_at=? WHERE id=?").run(user.id, now(), orderId);
    }
    syncSections(db, user, orderId);
    const codeOf = (iid) => items.get(iid).item_code;
    const diffs = plan.filter((x) => (first ? x.newQ !== x.e.requested_quantity : x.delta !== 0))
      .map((x) => ({ item: codeOf(x.e.item_id), requested: x.e.requested_quantity, from: first ? null : x.oldQ, to: x.newQ }));
    if (first) audit(db, user, 'ORDER_ACCEPTED', 'order', orderId, `Accepted order #${orderId}${rejected ? ' after rejecting it' : ''}${diffs.length ? ` (${diffs.length} line(s) changed from requested)` : ''}`, diffs.length ? diffs : undefined);
    if (first) tellOrderBranch(db, user, o.branch_id, orderId, `Your order #${orderId} for ${o.order_date} was accepted`, diffs.length ? 'Some quantities were changed — open it to see them.' : null);
    else if (changes) {
      audit(db, user, 'ORDER_REVISED', 'order', orderId, `Changed accepted quantities on order #${orderId}: ` + diffs.map((d) => `${d.item} ${d.from}→${d.to}`).join(', '), diffs);
      tellOrderBranch(db, user, o.branch_id, orderId, `Your order #${orderId} for ${o.order_date} was changed`, diffs.map((d) => `${d.item} ${d.from}→${d.to}`).join(', '));
    }
    const out = getOrder(db, user, orderId);
    out.changes = changes;
    out.negative_stock = out.lines.filter((l) => l.stock < 0).map((l) => ({ item_code: l.item_code, item_name: l.item_name, stock: l.stock }));
    // first expiry first out: expired stock on the shelf must be written off, not sent (reported, like shortages)
    const expired = expiredOnHand(db, o.warehouse_id);
    out.expired_stock = plan.filter((x) => x.newQ > 0 && expired.get(x.e.item_id)).map((x) => ({ item_code: items.get(x.e.item_id).item_code, item_name: items.get(x.e.item_id).item_name, expired: expired.get(x.e.item_id) }));
    return out;
  });
}

// Tell the people of a branch what happened to their order.
function tellOrderBranch(db, user, branchId, orderId, title, body) {
  const N = require('./notify');
  N.notify(db, N.roleUsers(db, 'BRANCH', { branch_id: branchId }), { kind: 'REQUEST_UPDATE', title, body, link: orderId ? `#/orders/${orderId}` : '#/stock?tab=returns' }, user || undefined);
}

function rejectOrder(db, user, orderId, { reason }) {
  orderId = id(orderId);
  const r = String(reason || '').trim();
  if (!r) throw bad('A reason is required to reject an order');
  return db.tx(() => {
    const o = ownOrder(db, user, orderId, 'status, order_date, branch_id');
    if (o.status !== 'SUBMITTED') throw conflict('Only submitted orders can be rejected');   // also in a closed month: nothing has moved yet
    db.prepare("UPDATE orders SET status='REJECTED', reject_reason=?, accepted_by=?, accepted_at=? WHERE id=?").run(r.slice(0, 500), user.id, now(), orderId);
    audit(db, user, 'ORDER_REJECTED', 'order', orderId, `Rejected order #${orderId}: ${r.slice(0, 200)}`);
    tellOrderBranch(db, user, o.branch_id, orderId, `Your order #${orderId} for ${o.order_date} was rejected`, r.slice(0, 300));
    return getOrder(db, user, orderId);
  });
}

// ───────────────────────── drivers & picking ─────────────────────────

function listDrivers(db) {
  return db.prepare('SELECT id, name, phone, active FROM drivers ORDER BY name').all();
}

function addDriver(db, user, { name, phone, email, password }) {
  const n = String(name || '').trim();
  if (!n) throw bad('Driver name is required');
  const em = String(email || '').trim().toLowerCase();
  if (em && String(password || '').length < require('./accounts').MIN_PASSWORD) throw bad(`Password must be at least ${require('./accounts').MIN_PASSWORD} characters`);
  return db.tx(() => {
    if (db.prepare('SELECT 1 FROM drivers WHERE name=?').get(n)) throw conflict('A driver with that name already exists');
    if (em && db.prepare('SELECT 1 FROM users WHERE email=?').get(em)) throw conflict('That username is already used');
    const did = Number(db.prepare('INSERT INTO drivers (name, phone) VALUES (?,?)').run(n.slice(0, 80), phone ? String(phone).slice(0, 30) : null).lastInsertRowid);
    if (em) {
      const { hashPassword } = require('./crypto');
      db.prepare("INSERT INTO users (name, email, password_hash, role, driver_id, must_change_password) VALUES (?,?,?,'DRIVER',?,1)").run(n.slice(0, 80), em, hashPassword(String(password)), did);
    }
    audit(db, user, 'DRIVER_ADDED', 'driver', did, `Added driver ${n}${em ? ` (login ${em})` : ''}`);
    return { id: did, name: n, login: em || null };
  });
}

function updateDriver(db, user, driverId, { name, phone, active }) {
  driverId = id(driverId);
  const d = db.prepare('SELECT * FROM drivers WHERE id=?').get(driverId);
  if (!d) throw notFound('Driver not found');
  const n = name === undefined ? d.name : String(name).trim();
  if (!n) throw bad('Driver name is required');
  const on = active === undefined ? d.active : (active ? 1 : 0);
  return db.tx(() => {
    try {
      db.prepare('UPDATE drivers SET name=?, phone=?, active=? WHERE id=?').run(n.slice(0, 80), phone === undefined ? d.phone : (String(phone).trim().slice(0, 30) || null), on, driverId);
    } catch (e) { if (/UNIQUE/.test(e.message)) throw conflict('A driver with that name already exists'); throw e; }
    db.prepare("UPDATE users SET name=? WHERE role='DRIVER' AND driver_id=?").run(n.slice(0, 80), driverId);
    // Switching a driver off also switches off their login and signs them out; switching on lets them sign in again.
    if (on !== d.active) {
      db.prepare("UPDATE users SET active=? WHERE role='DRIVER' AND driver_id=?").run(on, driverId);
      if (!on) db.prepare("DELETE FROM sessions WHERE user_id IN (SELECT id FROM users WHERE role='DRIVER' AND driver_id=?)").run(driverId);
    }
    audit(db, user, 'DRIVER_UPDATED', 'driver', driverId, `Driver ${d.name} updated${n !== d.name ? ` (renamed to ${n})` : ''}${on !== d.active ? (on ? ' — switched on' : ' — switched off, their login no longer works') : ''}`);
    return { ok: true };
  });
}

function listBranches(db, { withRoutes } = {}) {
  return db.prepare(`SELECT b.id, b.branch_code, b.branch_name${withRoutes ? ', b.default_driver_id, b.default_sequence, d.name AS default_driver_name' : ''}
    FROM branches b LEFT JOIN drivers d ON d.id=b.default_driver_id WHERE b.active=1 ORDER BY b.branch_name`).all();
}

function setBranchRoute(db, user, branchId, { driver_id, sequence }) {
  branchId = id(branchId);
  const d = driver_id ? id(driver_id, 'driver') : null;
  const s = sequence ? qty(sequence, 'sequence') : null;
  if (d && !db.prepare('SELECT 1 FROM drivers WHERE id=?').get(d)) throw bad('Unknown driver');
  const r = db.prepare('UPDATE branches SET default_driver_id=?, default_sequence=? WHERE id=?').run(d, s, branchId);
  if (!r.changes) throw notFound('Branch not found');
  return { ok: true };
}

// ───────────────────────── delivery by section ─────────────────────────
// Cars are loaded by section (item category), not by whole order: frozen items and chicken can travel in one car,
// dry items and drinks in another. Each accepted order has one row per section in order_sections, with its car,
// stop number and loading and delivery times. The warehouse manager chooses the cars for warehouse and factory
// orders alike; the factory manager sees what each car loads at the factory and can mark it loaded.
// The order's own status follows its sections: ACCEPTED while a section has no car, ASSIGNED when every section has
// one, DISPATCHED when every section is loaded. The branch confirms receiving once, for the whole order.

const canAssignCars = (user) => isMgr(user) && whOf(user) === DEFAULT_WH;
function carsManager(user) {
  if (!canAssignCars(user)) throw new AppError(403, 'Cars and drivers are chosen by the warehouse manager');
}

// Keep the order's section rows in step with its accepted lines, then its status.
function syncSections(db, user, orderId) {
  const want = new Set(db.prepare(`SELECT DISTINCT i.category FROM order_items oi JOIN items i ON i.id=oi.item_id
    WHERE oi.order_id=? AND oi.accepted_quantity>0`).all(orderId).map((r) => r.category));
  const have = db.prepare('SELECT id, section, loaded_at FROM order_sections WHERE order_id=?').all(orderId);
  for (const h of have) if (!want.has(h.section) && !h.loaded_at) db.prepare('DELETE FROM order_sections WHERE id=?').run(h.id);
  const ins = db.prepare('INSERT OR IGNORE INTO order_sections (order_id, section) VALUES (?,?)');
  for (const sec of want) ins.run(orderId, sec);
  refreshOrderStatus(db, user, orderId);
}

// An item moved to another category: orders accepted but not loaded yet follow, so its lines stay on a pick sheet. The new section
// goes in the car the item was already planned for. An order whose old section is loaded is left alone: the goods are in the car.
// Refused while an order has one of the two sections loaded and the other not: its lines would count as loaded when they are not, or
// be loaded twice.
function moveItemSection(db, user, itemId, from, to) {
  const half = db.prepare(`SELECT 1 FROM orders o JOIN order_items oi ON oi.order_id=o.id AND oi.item_id=? AND oi.accepted_quantity>0
    JOIN order_sections a ON a.order_id=o.id AND a.section=? JOIN order_sections b ON b.order_id=o.id AND b.section=?
    WHERE o.status IN ('ACCEPTED','ASSIGNED') AND (a.loaded_at IS NULL) <> (b.loaded_at IS NULL) LIMIT 1`).get(itemId, from, to);
  if (half) throw conflict('An order with this item is being loaded now. Change the category once it is on its way');
  const rows = db.prepare(`SELECT s.order_id, s.driver_id, s.sequence FROM order_sections s JOIN orders o ON o.id=s.order_id
    JOIN order_items oi ON oi.order_id=o.id AND oi.item_id=? AND oi.accepted_quantity>0
    WHERE s.section=? AND s.loaded_at IS NULL AND o.status IN ('ACCEPTED','ASSIGNED')`).all(itemId, from);
  for (const r of rows) {
    db.prepare('INSERT OR IGNORE INTO order_sections (order_id, section, driver_id, sequence, assigned_by, assigned_at) VALUES (?,?,?,?,?,?)')
      .run(r.order_id, to, r.driver_id, r.sequence, r.driver_id ? user.id : null, r.driver_id ? now() : null);
    syncSections(db, user, r.order_id);
  }
}

function refreshOrderStatus(db, user, orderId) {
  const o = db.prepare('SELECT status, dispatched_at, delivered_at FROM orders WHERE id=?').get(orderId);
  if (!['ACCEPTED', 'ASSIGNED', 'DISPATCHED', 'RECEIVED'].includes(o.status)) return;
  const rows = db.prepare('SELECT driver_id, loaded_at, delivered_at FROM order_sections WHERE order_id=?').all(orderId);
  if (!rows.length) return;
  const last = (k) => rows.map((r) => r[k]).sort().at(-1);
  const allDelivered = rows.every((r) => r.delivered_at);
  if (allDelivered && !o.delivered_at) {
    db.prepare('UPDATE orders SET delivered_at=?, delivered_by=? WHERE id=?').run(last('delivered_at'), user.id, orderId);
    audit(db, user, 'ORDER_DELIVERED', 'order', orderId, `Order #${orderId} delivered to the branch`);
  }
  if (o.status === 'RECEIVED' || o.status === 'DISPATCHED') return;
  const status = rows.every((r) => r.loaded_at) ? 'DISPATCHED' : rows.every((r) => r.driver_id) ? 'ASSIGNED' : 'ACCEPTED';
  if (status === 'DISPATCHED') {
    db.prepare("UPDATE orders SET status='DISPATCHED', dispatched_at=?, dispatched_by=? WHERE id=?").run(last('loaded_at'), user.id, orderId);
    audit(db, user, 'ORDER_DISPATCHED', 'order', orderId, `Order #${orderId} loaded on the car`);
    const o2 = db.prepare('SELECT branch_id, order_date FROM orders WHERE id=?').get(orderId);
    tellOrderBranch(db, user, o2.branch_id, orderId, `Your order #${orderId} for ${o2.order_date} is on its way`, 'Confirm what you receive when the car arrives.');
  }
  else if (status !== o.status) db.prepare('UPDATE orders SET status=? WHERE id=?').run(status, orderId);
}

// What an order screen shows about its cars.
function sectionSummary(db, orderId) {
  const sections = db.prepare(`SELECT s.section, s.driver_id, d.name AS driver_name, s.sequence, s.loaded_at, s.delivered_at
    FROM order_sections s LEFT JOIN drivers d ON d.id=s.driver_id WHERE s.order_id=? ORDER BY s.section`).all(orderId);
  const ids = [...new Set(sections.map((x) => x.driver_id).filter(Boolean))];
  const names = [...new Set(sections.map((x) => x.driver_name).filter(Boolean))].sort();
  return { sections, driver_id: ids.length === 1 ? ids[0] : null, driver_name: names.join(' · ') || null,
    sequence: ids.length === 1 ? sections.find((x) => x.driver_id)?.sequence ?? null : null };
}

// Sections that can be given a usual car: every category of an orderable item, with its source.
function listSections(db) {
  return db.prepare(`SELECT i.category AS section, MIN(i.sort_order) so, w.id AS source_id, w.code AS source_code, w.name AS source_name,
      sd.driver_id AS default_driver_id, d.name AS default_driver_name
    FROM items i JOIN warehouses w ON w.id=i.warehouse_id
    LEFT JOIN section_drivers sd ON sd.section=i.category LEFT JOIN drivers d ON d.id=sd.driver_id
    WHERE i.active=1 AND i.orderable=1 GROUP BY i.category, w.id, w.code, w.name, sd.driver_id, d.name ORDER BY w.id DESC, so`).all().map(({ so, ...r }) => r);
}

function setSectionDriver(db, user, { section, driver_id }) {
  carsManager(user);
  const sec = String(section || '').trim();
  if (!sec || !db.prepare('SELECT 1 FROM items WHERE category=?').get(sec)) throw bad('Unknown section');
  if (!driver_id) { db.prepare('DELETE FROM section_drivers WHERE section=?').run(sec); return { ok: true }; }
  const d = id(driver_id, 'driver');
  if (!db.prepare('SELECT 1 FROM drivers WHERE id=? AND active=1').get(d)) throw bad('Unknown driver');
  db.prepare('INSERT INTO section_drivers (section, driver_id) VALUES (?,?) ON CONFLICT(section) DO UPDATE SET driver_id=excluded.driver_id').run(sec, d);
  audit(db, user, 'SECTION_CAR_SET', 'section', null, `Usual car for ${sec}: driver #${d}`);
  return { ok: true };
}

const LIVE_ORDER = "o.status IN ('ACCEPTED','ASSIGNED','DISPATCHED','RECEIVED')";

// The day's work, by car: every section row of the date, with its lines.
function sectionRows(db, date, wh) {
  const rows = db.prepare(`
    SELECT s.id, s.order_id, s.section, s.driver_id, s.sequence, s.loaded_at, s.delivered_at, d.name AS driver_name,
           o.status, o.branch_id, o.warehouse_id, w.code AS source_code, w.name AS source_name,
           b.branch_name, b.branch_code, b.default_driver_id, b.default_sequence
    FROM order_sections s JOIN orders o ON o.id=s.order_id JOIN branches b ON b.id=o.branch_id JOIN warehouses w ON w.id=o.warehouse_id
    LEFT JOIN drivers d ON d.id=s.driver_id
    WHERE o.order_date=? AND ${LIVE_ORDER} ${wh ? 'AND o.warehouse_id=?' : ''}
    ORDER BY b.branch_name, w.id DESC, s.section`).all(...(wh ? [date, wh] : [date]));
  const lineStmt = db.prepare(`SELECT i.id AS item_id, i.item_code, i.item_name, i.item_name_ar, i.unit, i.photo, oi.accepted_quantity AS quantity
    FROM order_items oi JOIN items i ON i.id=oi.item_id WHERE oi.order_id=? AND i.category=? AND oi.accepted_quantity>0 ORDER BY i.sort_order`);
  for (const r of rows) {
    r.lines = lineStmt.all(r.order_id, r.section);
    r.stage = !r.loaded_at ? 'TO_LOAD' : (r.delivered_at || r.status === 'RECEIVED') ? 'DELIVERED' : 'ON_THE_WAY';
  }
  return rows;
}

const sumItems = (rows) => {
  const totals = new Map();
  for (const r of rows) for (const l of r.lines) {
    const t = totals.get(l.item_id) || { ...l, quantity: 0 };
    t.quantity += l.quantity; totals.set(l.item_id, t);
  }
  return [...totals.values()].sort((a, b) => a.item_code.localeCompare(b.item_code));
};

// Group section rows into stops: one per branch (and day), in stop order.
function toStops(rows) {
  const stops = [];
  for (const r of rows) {
    let st = stops.find((x) => x.branch_id === r.branch_id && (x.order_date ?? null) === (r.order_date ?? null));
    if (!st) stops.push(st = { branch_id: r.branch_id, branch_name: r.branch_name, branch_code: r.branch_code, order_date: r.order_date, sequence: r.sequence, parts: [] });
    st.sequence = Math.min(st.sequence, r.sequence);
    st.parts.push(r);
  }
  for (const st of stops) {
    st.order_ids = [...new Set(st.parts.map((p) => p.order_id))];
    st.stage = st.parts.some((p) => p.stage === 'TO_LOAD') ? 'TO_LOAD' : st.parts.every((p) => p.stage === 'DELIVERED') ? 'DELIVERED' : 'ON_THE_WAY';
  }
  return stops.sort((a, b) => (a.order_date || '').localeCompare(b.order_date || '') || a.sequence - b.sequence || a.branch_name.localeCompare(b.branch_name));
}

function pickupsOf(rows) {
  const out = [];
  for (const r of rows) {
    let p = out.find((x) => x.warehouse_id === r.warehouse_id && (x.order_date ?? null) === (r.order_date ?? null));
    if (!p) out.push(p = { warehouse_id: r.warehouse_id, source_code: r.source_code, source_name: r.source_name, order_date: r.order_date, rows: [] });
    p.rows.push(r);
  }
  out.sort((a, b) => (a.order_date || '').localeCompare(b.order_date || '') || a.warehouse_id - b.warehouse_id);
  return out.map((p) => ({ warehouse_id: p.warehouse_id, source_code: p.source_code, source_name: p.source_name, order_date: p.order_date,
    sections: [...new Set(p.rows.map((r) => r.section))], branches: [...new Set(p.rows.map((r) => r.branch_name))],
    to_load: p.rows.filter((r) => !r.loaded_at).length, loaded: p.rows.every((r) => r.loaded_at), totals: sumItems(p.rows) }));
}

// Manager: the day by car. The warehouse manager sees and arranges both sources; the factory manager sees the
// factory's part only, to load it.
function picking(db, user, date) {
  reqDate(date);
  const can = canAssignCars(user);
  const rows = sectionRows(db, date, can ? null : whOf(user));
  const drivers = listDrivers(db).filter((d) => d.active || rows.some((r) => r.driver_id === d.id)).map((d) => {
    const mine = rows.filter((r) => r.driver_id === d.id);
    return { ...d, sections: [...new Set(mine.map((r) => r.section))], stops: toStops(mine), pickups: pickupsOf(mine), item_totals: sumItems(mine),
      to_load: mine.filter((r) => !r.loaded_at).length };
  });
  // first expiry first out: which lots each car's load comes from, per pickup place (only items whose lots are recorded)
  const lotsByWh = new Map(), taken = new Map();
  for (const d of drivers) for (const pk of d.pickups) {
    if (!lotsByWh.has(pk.warehouse_id)) lotsByWh.set(pk.warehouse_id, lotsOnHand(db, pk.warehouse_id, { awaiting: true }));
    const lots = lotsByWh.get(pk.warehouse_id);
    for (const t of pk.totals) {
      if (!lots.some((l) => l.item_id === t.item_id)) continue;
      const key = `${pk.warehouse_id}:${t.item_id}`, before = taken.get(key) || 0;
      const all = pickFrom(lots, t.item_id, before + t.quantity);
      // skip what earlier cars on the sheet already take
      let skip = before; t.lots = [];
      for (const p of all) { const q = Math.min(p.quantity, Math.max(0, p.quantity - skip)); skip = Math.max(0, skip - p.quantity); if (q > 0) t.lots.push({ ...p, quantity: q }); }
      taken.set(key, before + t.quantity);
    }
  }
  const sections = [];
  for (const r of rows) {
    let s = sections.find((x) => x.section === r.section);
    if (!s) sections.push(s = { section: r.section, source_code: r.source_code, source_name: r.source_name, warehouse_id: r.warehouse_id, branches: 0, unassigned: 0, driver_ids: [], loaded: 0 });
    s.branches++; if (!r.driver_id) s.unassigned++; if (r.loaded_at) s.loaded++;
    if (r.driver_id && !s.driver_ids.includes(r.driver_id)) s.driver_ids.push(r.driver_id);
  }
  const usual = new Map(listSections(db).map((x) => [x.section, x.default_driver_id]));
  sections.forEach((s) => { s.default_driver_id = usual.get(s.section) ?? null; });
  sections.sort((a, b) => b.warehouse_id - a.warehouse_id || a.section.localeCompare(b.section));
  return { date, can_assign: can, sections, unassigned: toStops(rows.filter((r) => !r.driver_id)), drivers };
}

// Put sections in a car. Either one order (all its sections, or one), or one section for every branch on a date.
// driver_id empty takes them out of their car. A section already loaded cannot move.
function assignSections(db, user, { order_id, date, section, driver_id, sequence }) {
  carsManager(user);
  const sec = section ? String(section) : null;
  const d = driver_id ? id(driver_id, 'driver') : null;
  if (d && !db.prepare('SELECT 1 FROM drivers WHERE id=? AND active=1').get(d)) throw bad('Unknown driver');
  const seqIn = sequence === undefined || sequence === null || sequence === '' ? null : Math.max(1, qty(sequence, 'sequence'));
  return db.tx(() => {
    let rows;
    if (order_id) {
      const o = db.prepare('SELECT id, status FROM orders WHERE id=?').get(id(order_id, 'order'));
      if (!o) throw notFound('Order not found');
      if (!['ACCEPTED', 'ASSIGNED'].includes(o.status)) throw conflict(`Order is ${o.status.toLowerCase()} and cannot be re-assigned`);
      rows = db.prepare(`SELECT s.*, o.order_date, o.branch_id FROM order_sections s JOIN orders o ON o.id=s.order_id WHERE s.order_id=? ${sec ? 'AND s.section=?' : ''}`)
        .all(...(sec ? [o.id, sec] : [o.id]));
      if (!rows.length) throw notFound('Section not found');
      if (sec && rows[0].loaded_at) throw conflict(`${sec} is already loaded`);
      rows = rows.filter((r) => !r.loaded_at);
    } else {
      reqDate(date);
      if (!sec) throw bad('Choose a section');
      rows = db.prepare(`SELECT s.*, o.order_date, o.branch_id FROM order_sections s JOIN orders o ON o.id=s.order_id
        WHERE o.order_date=? AND s.section=? AND s.loaded_at IS NULL AND o.status IN ('ACCEPTED','ASSIGNED')`).all(date, sec);
    }
    const up = db.prepare('UPDATE order_sections SET driver_id=?, sequence=?, assigned_by=?, assigned_at=? WHERE id=?');
    for (const r of rows) {
      const seq = d ? (seqIn ?? (r.driver_id === d ? r.sequence : stopNumber(db, d, r))) : 1;   // same car again: the stop number stays
      up.run(d, seq, user.id, now(), r.id);
    }
    for (const oid of new Set(rows.map((r) => r.order_id))) refreshOrderStatus(db, user, oid);
    return { assigned: rows.length };
  });
}

// A car stops once at a branch: reuse the stop number it already has there that day, else the branch's usual one,
// else the next free number.
function stopNumber(db, driverId, r) {
  const same = db.prepare(`SELECT s.sequence FROM order_sections s JOIN orders o ON o.id=s.order_id
    WHERE s.driver_id=? AND o.order_date=? AND o.branch_id=? AND s.id<>? LIMIT 1`).get(driverId, r.order_date, r.branch_id, r.id);
  if (same) return same.sequence;
  const b = db.prepare('SELECT default_sequence FROM branches WHERE id=?').get(r.branch_id);
  if (b?.default_sequence) return b.default_sequence;
  const max = db.prepare(`SELECT MAX(s.sequence) m FROM order_sections s JOIN orders o ON o.id=s.order_id WHERE s.driver_id=? AND o.order_date=?`).get(driverId, r.order_date).m;
  return (max || 0) + 1;
}

// Change a car's stop number at a branch on a date.
function setStopSequence(db, user, { date, driver_id, branch_id, sequence }) {
  carsManager(user);
  reqDate(date);
  const seq = Math.max(1, qty(sequence, 'stop number'));
  const r = db.prepare(`UPDATE order_sections SET sequence=? WHERE driver_id=? AND order_id IN (SELECT id FROM orders WHERE order_date=? AND branch_id=?)`)
    .run(seq, id(driver_id, 'driver'), date, id(branch_id, 'branch'));
  return { changed: Number(r.changes) };
}

// Kept for older screens and scripts: put a whole order (or one of its sections) in a car.
function assignOrder(db, user, orderId, { driver_id, sequence, section }) {
  return assignSections(db, user, { order_id: orderId, driver_id, sequence, section });
}

// Put every section still without a car in its usual car: the section's usual car first, else the branch's usual driver.
// A driver who was switched off is not used.
function applyDefaultRoutes(db, user, date) {
  carsManager(user);
  reqDate(date);
  return db.tx(() => {
    const rows = db.prepare(`SELECT s.id, s.order_id, s.section, o.order_date, o.branch_id, COALESCE(d1.id, d2.id) AS driver_id
      FROM order_sections s JOIN orders o ON o.id=s.order_id JOIN branches b ON b.id=o.branch_id
      LEFT JOIN section_drivers sd ON sd.section=s.section LEFT JOIN drivers d1 ON d1.id=sd.driver_id AND d1.active=1
      LEFT JOIN drivers d2 ON d2.id=b.default_driver_id AND d2.active=1
      WHERE o.order_date=? AND o.status IN ('ACCEPTED','ASSIGNED') AND s.driver_id IS NULL AND s.loaded_at IS NULL
        AND COALESCE(d1.id, d2.id) IS NOT NULL`).all(date);
    const up = db.prepare('UPDATE order_sections SET driver_id=?, sequence=?, assigned_by=?, assigned_at=? WHERE id=?');
    for (const r of rows) up.run(r.driver_id, stopNumber(db, r.driver_id, r), user.id, now(), r.id);
    for (const oid of new Set(rows.map((r) => r.order_id))) refreshOrderStatus(db, user, oid);
    return { assigned: rows.length };
  });
}

// Manager marks sections loaded: a car's sections on a date ({ driver_id, date }) or whole orders ({ order_ids }).
// The factory manager can do this only for the factory's part.
function dispatch(db, user, { order_ids, driver_id, date }) {
  const own = canAssignCars(user) ? null : whOf(user);
  return db.tx(() => {
    let rows;
    if (driver_id) {
      reqDate(date);
      rows = db.prepare(`SELECT s.id, s.order_id FROM order_sections s JOIN orders o ON o.id=s.order_id
        WHERE s.driver_id=? AND o.order_date=? AND s.loaded_at IS NULL AND o.status IN ('ACCEPTED','ASSIGNED') ${own ? 'AND o.warehouse_id=?' : ''}`)
        .all(...[id(driver_id, 'driver'), date, ...(own ? [own] : [])]);
      if (!rows.length) throw conflict('Nothing left to load in this car');
    } else {
      const ids = arr(order_ids, 'order_ids').map((x) => id(x));
      if (!ids.length) throw bad('Nothing to dispatch');
      const os = db.prepare(`SELECT id, status, warehouse_id FROM orders WHERE id IN (${IN(ids)})`).all(...ids);
      if (os.length !== ids.length || (own && os.some((o) => o.warehouse_id !== own))) throw notFound('Order not found');
      if (os.some((o) => o.status !== 'ASSIGNED')) throw conflict('Only orders assigned to a driver can be dispatched');
      rows = db.prepare(`SELECT id, order_id FROM order_sections WHERE order_id IN (${IN(ids)}) AND loaded_at IS NULL`).all(...ids);
    }
    const up = db.prepare('UPDATE order_sections SET loaded_at=?, loaded_by=? WHERE id=?');
    const t = now();
    for (const r of rows) up.run(t, user.id, r.id);
    const orders = [...new Set(rows.map((r) => r.order_id))];
    for (const oid of orders) refreshOrderStatus(db, user, oid);
    return { dispatched: orders.length, sections: rows.length };
  });
}

// ───────────────────────── branch receiving ─────────────────────────

function confirmReceiving(db, user, orderId, { lines, notes }) {
  orderId = id(orderId);
  const input = new Map();
  for (const l of arr(lines)) input.set(id(l.item_id, 'item'), qty(l.received_quantity, 'received quantity'));
  return db.tx(() => {
    const o = db.prepare('SELECT * FROM orders WHERE id=?').get(orderId);
    if (!o || o.branch_id !== user.branch_id) throw notFound('Order not found');
    if (o.status !== 'DISPATCHED') throw conflict(o.status === 'RECEIVED' ? 'Receiving was already confirmed' : 'This order has not been dispatched yet');
    // No month-end check: receiving moves no stock, and goods can arrive after their month was closed. The books put any
    // difference from a closed month on the first open day (ledger.js), so the closed month itself does not change.
    const expected = db.prepare('SELECT item_id, accepted_quantity FROM order_items WHERE order_id=? AND accepted_quantity>0').all(orderId);
    for (const e of expected) if (!input.has(e.item_id)) throw bad('Enter a received quantity for every item');
    const names = itemsById(db);
    // far more than was sent is nearly always a slip of the finger; a note says it is meant
    const more = expected.find((e) => input.get(e.item_id) > e.accepted_quantity * 1.5);
    if (more && !String(notes || '').trim()) {
      throw bad(`${names.get(more.item_id).item_name}: ${more.accepted_quantity} was sent, but you entered ${input.get(more.item_id)}. Check the number. If it is right, write a note.`);
    }
    const r = db.prepare('INSERT INTO receivings (order_id, branch_id, received_by, received_at, notes) VALUES (?,?,?,?,?)')
      .run(orderId, o.branch_id, user.id, now(), notes ? String(notes).slice(0, 500) : null);
    const rid = Number(r.lastInsertRowid);
    const ins = db.prepare('INSERT INTO receiving_items (receiving_id, item_id, accepted_quantity, received_quantity) VALUES (?,?,?,?)');
    for (const e of expected) ins.run(rid, e.item_id, e.accepted_quantity, input.get(e.item_id));
    db.prepare("UPDATE orders SET status='RECEIVED' WHERE id=?").run(orderId);
    const items = names;
    const diffs = expected.filter((e) => input.get(e.item_id) !== e.accepted_quantity)
      .map((e) => ({ item: items.get(e.item_id).item_code, sent: e.accepted_quantity, received: input.get(e.item_id) }));
    audit(db, user, 'BRANCH_RECEIVED', 'order', orderId, `Branch confirmed receiving of order #${orderId}${diffs.length ? ' — differences: ' + diffs.map((d) => `${d.item} ${d.sent}→${d.received}`).join(', ') : ''}`, diffs.length ? diffs : undefined);
    require('./shortages').report(db, user, o, expected.filter((e) => input.get(e.item_id) < e.accepted_quantity)
      .map((e) => ({ item_id: e.item_id, sent: e.accepted_quantity, received: input.get(e.item_id) })));
    // Rule 4: no inventory transaction on branch receiving.
    return getOrder(db, user, orderId);
  });
}

// ───────────────────────── expiry dates ─────────────────────────
// An expiry date can be given when goods are received or produced. Stock is not tracked lot by lot;
// what is on the shelf is ESTIMATED by assuming the oldest stock leaves first, so today's stock is
// made up of the lots that expire last.
function expiryDate(v, from, fromName = 'the date received') {
  const d = reqDate(v, 'expiry date');
  if (d < from) throw bad(`The expiry date is before ${fromName}`);
  return d;
}
function addLot(db, { itemId, wh, sourceType, sourceId, date, expiry, quantity, supplierLot = null }) {
  db.prepare('INSERT INTO stock_lots (item_id, warehouse_id, source_type, source_id, lot_date, expiry_date, quantity, created_at, supplier_lot) VALUES (?,?,?,?,?,?,?,?,?)')
    .run(itemId, wh, sourceType, sourceId, date, expiry, quantity, now(), supplierLot || null);
}
// Lots estimated to be on the shelf. Stock leaves first-expiry-first-out (FEFO), so what is left is in the lots that
// expire last. Accepted orders not yet dispatched are still on the shelf though the ledger already took them out, so
// they are counted back in: the picking sheet can then say which lots to pick them from.
// awaiting: also count accepted orders not yet dispatched as still on the shelf (picking and the expired-stock
// warning and the bell need that); the Expiry Dates list goes by the ledger, as it always has.
function lotsOnHand(db, wh, { awaiting = false } = {}) {
  const stock = stockMap(db, wh), extra = awaiting ? awaitingDispatch(db, wh) : new Map();
  const lots = db.prepare(`SELECT l.id, l.item_id, l.expiry_date, l.lot_date, l.quantity, l.source_type, l.source_id, l.supplier_lot, i.item_code, i.item_name, i.item_name_ar, i.unit
    FROM stock_lots l JOIN items i ON i.id=l.item_id WHERE l.warehouse_id=?
      AND NOT EXISTS (SELECT 1 FROM supplier_receipts r WHERE l.source_type='SUPPLIER_RECEIPT' AND r.id=l.source_id AND r.cancelled_at IS NOT NULL)
      AND NOT EXISTS (SELECT 1 FROM production_batches b WHERE l.source_type='PRODUCTION' AND b.id=l.source_id AND b.cancelled_at IS NOT NULL) ORDER BY l.item_id, l.expiry_date DESC, l.id DESC`).all(wh);
  const left = new Map(), out = [];
  for (const l of lots) {
    if (!left.has(l.item_id)) left.set(l.item_id, Math.max(0, (stock.get(l.item_id) || 0) + (extra.get(l.item_id) || 0)));
    const here = Math.min(l.quantity, left.get(l.item_id));
    left.set(l.item_id, left.get(l.item_id) - here);
    if (here > 0) out.push({ ...l, on_hand: here });
  }
  return out;
}
const lotCode = (l) => `${l.source_type === 'PRODUCTION' ? 'P' : 'D'}${l.source_id}`; // batch or delivery number

// Lots still (estimated) in stock that have expired or expire within `days` days.
function expiringStock(db, user, { days = 7 } = {}) {
  const wh = whOf(user), t = today(), limit = addDays(t, Number(days) || 7);
  return lotsOnHand(db, wh).filter((l) => l.expiry_date <= limit)
    .map((l) => ({ item_id: l.item_id, item_code: l.item_code, item_name: l.item_name, item_name_ar: l.item_name_ar, unit: l.unit, expiry_date: l.expiry_date, lot_date: l.lot_date,
      lot_code: lotCode(l), supplier_lot: l.supplier_lot, quantity: l.on_hand, expired: l.expiry_date < t, days_left: Math.round((Date.parse(l.expiry_date) - Date.parse(t)) / 864e5) }))
    .sort((a, b) => a.expiry_date.localeCompare(b.expiry_date));
}

// Expired stock still on the shelf, per item: it must be written off, not sent to a branch or used.
function expiredOnHand(db, wh) {
  const t = today(), m = new Map();
  for (const l of lotsOnHand(db, wh, { awaiting: true })) if (l.expiry_date < t) m.set(l.item_id, (m.get(l.item_id) || 0) + l.on_hand);
  return m;
}

// Which lots to pick `qty` units of an item from, earliest expiry first; `lots` from lotsOnHand.
function pickFrom(lots, itemId, qty) {
  const mine = lots.filter((l) => l.item_id === itemId).sort((a, b) => a.expiry_date.localeCompare(b.expiry_date) || a.id - b.id);
  const t = today(), out = [];
  let need = qty;
  for (const l of mine) {
    if (need <= 0) break;
    const q = Math.min(need, l.on_hand);
    out.push({ lot_code: lotCode(l), supplier_lot: l.supplier_lot, expiry_date: l.expiry_date, expired: l.expiry_date < t, quantity: q });
    need -= q;
  }
  return out;
}

// The bell: tell the warehouse or factory manager once when a lot on the shelf is within 3 days of its expiry date,
// and once more when it has expired. Runs every hour.
const LOT_WARN_DAYS = 3;
function lotAlerts(db) {
  const N = require('./notify');
  const t = today(), soon = addDays(t, LOT_WARN_DAYS);
  const sent = db.prepare('SELECT 1 FROM lot_alerts WHERE lot_id=? AND stage=?');
  const mark = db.prepare('INSERT INTO lot_alerts (lot_id, stage, sent_at) VALUES (?,?,?)');
  let n = 0;
  for (const w of db.prepare('SELECT id FROM warehouses WHERE active=1').all()) {
    const to = N.roleUsers(db, 'WAREHOUSE_MANAGER', { warehouse_id: w.id });
    for (const l of lotsOnHand(db, w.id, { awaiting: true })) {
      const stage = l.expiry_date < t ? 'EXPIRED' : l.expiry_date <= soon ? 'SOON' : null;
      if (!stage || sent.get(l.id, stage)) continue;
      db.tx(() => {
        mark.run(l.id, stage, now());
        N.notify(db, to, { kind: 'STOCK', link: '#/expiry',
          title: stage === 'EXPIRED' ? `${l.item_code} ${l.item_name}: ${l.on_hand} ${l.unit || 'unit'}(s) expired on ${l.expiry_date}` : `${l.item_code} ${l.item_name}: ${l.on_hand} ${l.unit || 'unit'}(s) expire on ${l.expiry_date}`,
          body: stage === 'EXPIRED' ? 'Write them off (reason: expired). Expired stock must not be sent to a branch or used in production.' : 'Send these first.' });
      });
      n++;
    }
  }
  return n;
}

// Daily count list: the items that have gone longest without a count (never counted first), busiest first.
function countSuggestions(db, user, { n = 10 } = {}) {
  const wh = whOf(user);
  return db.prepare(`SELECT item_id, item_code, item_name, last_count, moves FROM (SELECT i.id AS item_id, i.item_code, i.item_name, i.sort_order,
      (SELECT MAX(c.count_date) FROM stock_counts c WHERE c.item_id=i.id) AS last_count,
      (SELECT COUNT(*) FROM inventory_transactions t WHERE t.item_id=i.id) AS moves
    FROM items i WHERE i.warehouse_id=? AND i.active=1 AND EXISTS (SELECT 1 FROM inventory_transactions t WHERE t.item_id=i.id)) x
    ORDER BY last_count IS NOT NULL, last_count, moves DESC, sort_order LIMIT ?`).all(wh, Math.min(50, Math.max(1, Number(n) || 10)));
}

// ───────────────────────── supplier receiving ─────────────────────────

function listSuppliers(db) {
  return db.prepare('SELECT id, supplier_name FROM suppliers WHERE active=1 ORDER BY supplier_name').all();
}

// Without an invoice number: other deliveries without one, of the same day, from the same supplier, with exactly the same items and quantities
// (a different price or expiry date means another delivery).
function sameDelivery(db, supplierId, wh, date, { clean, prices, expiry }) {
  const lines = db.prepare(`SELECT ri.item_id, ri.quantity, ri.unit_cost_h, (SELECT MAX(l.expiry_date) FROM stock_lots l WHERE l.source_type='SUPPLIER_RECEIPT' AND l.source_id=ri.receipt_id AND l.item_id=ri.item_id) AS expiry
    FROM supplier_receipt_items ri WHERE ri.receipt_id=?`);
  const alike = (a, b) => a == null || b == null || a === b;
  return db.prepare('SELECT id, received_date, invoice_no FROM supplier_receipts WHERE cancelled_at IS NULL AND invoice_no IS NULL AND supplier_id=? AND warehouse_id=? AND received_date=? ORDER BY id LIMIT 50').all(supplierId, wh, date)
    .filter((r) => { const l = lines.all(r.id); return l.length === clean.size && l.every((x) => clean.get(x.item_id) === x.quantity && alike(prices.get(x.item_id), x.unit_cost_h) && alike(expiry.get(x.item_id), x.expiry)); }).slice(0, 10);
}
// supplier_id (receiving against a purchase order) is used as it is; otherwise the supplier is found or added by name.
// override_reason: why an invoice number already recorded for this supplier is recorded again.
function supplierReceipt(db, user, { supplier_id, supplier_name, date, lines, notes, invoice_no, override_reason }) {
  const name = String(supplier_name || '').trim().replace(/\s+/g, ' ');
  if (!supplier_id && !name) throw bad('Supplier name is required');
  pastDate(date);
  const clean = new Map();
  const prices = new Map();
  const expiry = new Map();
  const weights = new Map();
  const supplierLots = new Map();
  for (const l of arr(lines)) {
    const q = qty(l.quantity);
    if (q <= 0) continue;
    const it = id(l.item_id, 'item');
    if (clean.has(it)) throw bad('The same item is listed twice — combine it into one line');
    clean.set(it, q);
    prices.set(it, money(l.unit_price, 'unit price'));
    if (l.expiry_date) expiry.set(it, expiryDate(l.expiry_date, date));
    const lot = l.supplier_lot === undefined || l.supplier_lot === null ? '' : String(l.supplier_lot).trim().slice(0, 40);
    if (lot) { if (!l.expiry_date) throw bad('Enter the expiry date with the supplier\'s batch number'); supplierLots.set(it, lot); }
    weights.set(it, grams(l.weight_kg));
  }
  if (!clean.size) throw bad('Add at least one item with a quantity');
  const items = itemsById(db);
  for (const k of clean.keys()) {
    const it = items.get(k);
    if (!it?.active || it.warehouse_id !== whOf(user)) throw bad('Unknown or inactive item');
  }

  return db.tx(() => {
    assertOpen(db, date);
    let s;
    if (supplier_id) {
      s = db.prepare('SELECT id, supplier_name FROM suppliers WHERE id=?').get(id(supplier_id, 'supplier'));
      if (!s) throw bad('Unknown supplier');
    } else {
      s = db.prepare('SELECT id, supplier_name FROM suppliers WHERE supplier_name=?').get(name)
        || { id: Number(db.prepare('INSERT INTO suppliers (supplier_name) VALUES (?)').run(name.slice(0, 120)).lastInsertRowid), supplier_name: name.slice(0, 120) };
    }
    const sname = s.supplier_name;
    const inv = invoice_no ? String(invoice_no).trim().slice(0, 60) || null : null;
    // The same invoice number from the same supplier is usually the same delivery entered twice.
    let dupReason = null;
    const dups = inv ? db.prepare('SELECT id, received_date, invoice_no FROM supplier_receipts WHERE cancelled_at IS NULL AND supplier_id=? AND TRIM(invoice_no)=? COLLATE NOCASE ORDER BY id LIMIT 10').all(s.id, inv) : sameDelivery(db, s.id, whOf(user), date, { clean, prices, expiry });
    const old = inv ? require('./supplierload').openingWith(db, s.id, inv) : null; // or it is on the list of what was owed when the books started
    if (old) dups.push({ opening: true, invoice_no: old.invoice_no, received_date: old.invoice_date });
    // or the same number is under another supplier with the same VAT number (one company on the list twice): a warning, the reason lets it through
    if (inv) for (const sib of require('./supplierowed').siblings(db, s.id)) {
      for (const d of db.prepare('SELECT id, received_date, invoice_no FROM supplier_receipts WHERE cancelled_at IS NULL AND supplier_id=? AND TRIM(invoice_no)=? COLLATE NOCASE ORDER BY id LIMIT 10').all(sib.id, inv)) dups.push({ ...d, other: sib.supplier_name });
    }
    if (dups.length) {
      dupReason = override_reason ? String(override_reason).trim().slice(0, 300) || null : null;
      if (!dupReason) {
        const onlyOther = dups.every((d) => d.other);
        throw new AppError(409, onlyOther ? 'This invoice number is already recorded under another supplier with the same VAT number' : inv ? 'This invoice number is already recorded for this supplier' : 'The same goods from this supplier are already recorded for this day', {
          duplicate: true, duplicates: dups.map((d) => ({ what: d.opening ? `Supplier Opening Balances · ${sname}` : `Receipt #${d.id} · ${d.other || sname}`, detail: `${d.invoice_no || '—'} · ${d.received_date}` })) });
      }
    }
    const rid = Number(db.prepare('INSERT INTO supplier_receipts (supplier_id, received_date, received_by, created_at, notes, warehouse_id, invoice_no) VALUES (?,?,?,?,?,?,?)')
      .run(s.id, date, user.id, now(), notes ? String(notes).slice(0, 500) : null, whOf(user), inv || null).lastInsertRowid);
    const ins = db.prepare('INSERT INTO supplier_receipt_items (receipt_id, item_id, quantity, unit_cost_h, weight_g) VALUES (?,?,?,?,?)');
    let total = 0;
    // average cost (when accounts switched it on): before the stock moves, so the shelf is valued as it was
    require('./costing').applyAverage(db, user, { date, what: `delivery #${rid}`, lines: [...clean].map(([itemId, q]) => ({ itemId, qty: q, unitH: prices.get(itemId) })) });
    for (const [itemId, q] of clean) {
      ins.run(rid, itemId, q, prices.get(itemId), weights.get(itemId) ?? null);
      total += q * (prices.get(itemId) || 0);
      post(db, user, { itemId, type: 'SUPPLIER_RECEIPT', delta: q, refType: 'SUPPLIER_RECEIPT', refId: rid, note: sname });
      if (expiry.has(itemId)) addLot(db, { itemId, wh: whOf(user), sourceType: 'SUPPLIER_RECEIPT', sourceId: rid, date, expiry: expiry.get(itemId), quantity: q, supplierLot: supplierLots.get(itemId) });
    }
    audit(db, user, 'SUPPLIER_RECEIPT', 'supplier_receipt', rid, `Received from ${sname}${inv ? ` (invoice ${inv})` : ''}: ${clean.size} item(s)${total ? `, SAR ${(total / 100).toFixed(2)}` : ''}`);
    if (dupReason) audit(db, user, 'DUPLICATE_OVERRIDDEN', 'supplier_receipt', rid, `Receipt #${rid}: ${inv ? `invoice ${inv}` : 'the same goods on the same day'} from ${sname} was already recorded (receipt ${dups.map((d) => '#' + d.id).join(', ')}) — recorded again because: ${dupReason}`);
    return { id: rid, lines: clean.size };
  });
}

function listReceipts(db, user, { from, to } = {}) {
  const f = from ? reqDate(from, 'from') : '0000-01-01';
  const t = to ? reqDate(to, 'to') : '9999-12-31';
  const rows = db.prepare(`SELECT r.id, r.received_date, r.created_at, r.notes, r.invoice_no, r.no_po_reason, r.cancelled_at, r.cancel_reason, s.supplier_name, u.name AS received_by_name
    FROM supplier_receipts r JOIN suppliers s ON s.id=r.supplier_id JOIN users u ON u.id=r.received_by
    WHERE r.warehouse_id=? AND r.received_date BETWEEN ? AND ? ORDER BY r.received_date DESC, r.id DESC LIMIT 200`).all(whOf(user), f, t);
  const lines = db.prepare(`SELECT i.item_code, i.item_name, ri.quantity, ri.unit_cost_h FROM supplier_receipt_items ri JOIN items i ON i.id=ri.item_id
    WHERE ri.receipt_id=? ORDER BY i.sort_order`);
  for (const r of rows) r.lines = lines.all(r.id);
  return rows;
}

// ───────────────────────── stock count ─────────────────────────

function confirmStockCount(db, user, { date, reason, lines }) {
  pastDate(date);
  const why = String(reason || '').trim();
  if (!why) throw bad('A reason is required for the stock count');
  const input = new Map();
  for (const l of arr(lines)) {
    if (l.physical_quantity === '' || l.physical_quantity === null || l.physical_quantity === undefined) continue;
    input.set(id(l.item_id, 'item'), qty(l.physical_quantity, 'physical quantity'));
  }
  if (!input.size) throw bad('Enter at least one physical count');
  const items = itemsById(db);
  for (const k of input.keys()) if (items.get(k)?.warehouse_id !== whOf(user)) throw bad('Unknown item');

  return db.tx(() => {
    assertOpen(db, date);
    const ins = db.prepare(`INSERT INTO stock_counts (count_date, item_id, system_quantity, physical_quantity, variance, reason, created_by, status, created_at, awaiting_dispatch)
      VALUES (?,?,?,?,?,?,?,'CONFIRMED',?,?)`);
    // A count dated today is compared with the stock now. A count dated earlier is compared with the stock as it was at the
    // end of that day (Riyadh), so goods that arrived or left after the counted day are not booked as a count difference.
    // The adjustment itself is posted now, since the stock today is what is wrong by that difference.
    const asOf = date < today() ? date : null;
    const waiting = asOf ? awaitingDispatchOn(db, whOf(user), asOf) : awaitingDispatch(db, whOf(user));
    const results = [];
    for (const [itemId, physical] of input) {
      // re-computed at confirmation time. Accepted orders not yet dispatched are still on the shelf, so they are expected there.
      const away = waiting.get(itemId) || 0;
      const system = (asOf ? stockOn(db, itemId, asOf) : stockOf(db, itemId)) + away;
      const variance = physical - system;
      const cid = Number(ins.run(date, itemId, system, physical, variance, why.slice(0, 200), user.id, now(), away).lastInsertRowid);
      post(db, user, { itemId, type: 'STOCK_ADJUSTMENT', delta: variance, refType: 'STOCK_COUNT', refId: cid, note: why.slice(0, 200) });
      const it = items.get(itemId);
      results.push({ item_code: it.item_code, item_name: it.item_name, system_quantity: system, awaiting_dispatch: away, physical_quantity: physical, variance });
    }
    const adj = results.filter((r) => r.variance !== 0);
    audit(db, user, 'STOCK_COUNT', 'stock_count', null, `Stock count (${why.slice(0, 80)}): ${results.length} counted, ${adj.length} adjusted` + (adj.length ? ' — ' + adj.slice(0, 10).map((r) => `${r.item_code} ${r.system_quantity}→${r.physical_quantity}`).join(', ') : ''), adj);
    return { counted: results.length, adjusted: adj.length, results };
  });
}

function listStockCounts(db, user) {
  return db.prepare(`SELECT c.id, c.count_date, c.created_at, i.item_code, i.item_name, c.system_quantity, c.awaiting_dispatch, c.physical_quantity, c.variance, c.reason, u.name AS created_by_name
    FROM stock_counts c JOIN items i ON i.id=c.item_id JOIN users u ON u.id=c.created_by
    WHERE i.warehouse_id=? ORDER BY c.id DESC LIMIT 200`).all(whOf(user));
}

// ───────────────────────── production (factory) ─────────────────────────
// Raw material used goes out of stock (PRODUCTION_INPUT), cut/produced items come in (PRODUCTION_OUTPUT), in one step.
function recordProduction(db, user, { date, notes, inputs = [], outputs }) {
  if (whOf(user) !== require('./db').FACTORY_ID) throw new AppError(403, 'Only the factory manager records production');
  pastDate(date);
  const collect = (list, field) => {
    const m = new Map();
    for (const l of arr(list, field)) {
      const q = qty(l.quantity);
      if (q <= 0) continue;
      const k = id(l.item_id, 'item');
      m.set(k, (m.get(k) || 0) + q);
    }
    return m;
  };
  const ins = collect(inputs, 'inputs');
  const outs = collect(outputs, 'outputs');
  if (!outs.size) throw bad('Enter at least one produced item');
  const weightOf = (list) => { const m = new Map(); for (const l of list) { const g = grams(l.weight_kg); if (g && qty(l.quantity) > 0) { const k = id(l.item_id, 'item'); m.set(k, (m.get(k) || 0) + g); } } return m; };
  const inW = weightOf(inputs), outW = weightOf(outputs);
  const outExpiry = new Map();
  for (const l of outputs) if (l.expiry_date && qty(l.quantity) > 0) outExpiry.set(id(l.item_id, 'item'), expiryDate(l.expiry_date, date, 'the production date'));
  const items = itemsById(db);
  for (const k of [...ins.keys(), ...outs.keys()]) {
    const it = items.get(k);
    if (!it?.active || it.warehouse_id !== whOf(user)) throw bad('Unknown or inactive item');
  }
  return db.tx(() => {
    assertOpen(db, date);
    const bid = Number(db.prepare('INSERT INTO production_batches (warehouse_id, production_date, notes, created_by, created_at) VALUES (?,?,?,?,?)')
      .run(whOf(user), date, notes ? String(notes).slice(0, 500) : null, user.id, now()).lastInsertRowid);
    const line = db.prepare('INSERT INTO production_lines (batch_id, item_id, direction, quantity, weight_g) VALUES (?,?,?,?,?)');
    // average cost (when switched on): a batch that makes one product brings it in at what went into it
    const C = require('./costing');
    if (C.autoAverageOn(db)) {
      const unit = C.batchUnitCost(db, date, ins, outs);
      if (unit !== null) C.applyAverage(db, user, { date, what: `production #${bid}`, lines: [...outs].map(([itemId, q]) => ({ itemId, qty: q, unitH: unit })) });
    }
    for (const [k, q] of ins) {
      line.run(bid, k, -1, q, inW.get(k) ?? null);
      post(db, user, { itemId: k, type: 'PRODUCTION_INPUT', delta: -q, refType: 'PRODUCTION', refId: bid, note: notes ? String(notes).slice(0, 200) : null });
    }
    for (const [k, q] of outs) {
      line.run(bid, k, 1, q, outW.get(k) ?? null);
      post(db, user, { itemId: k, type: 'PRODUCTION_OUTPUT', delta: q, refType: 'PRODUCTION', refId: bid, note: notes ? String(notes).slice(0, 200) : null });
      if (outExpiry.has(k)) addLot(db, { itemId: k, wh: whOf(user), sourceType: 'PRODUCTION', sourceId: bid, date, expiry: outExpiry.get(k), quantity: q });
    }
    audit(db, user, 'PRODUCTION', 'production', bid, `Production #${bid}: used ${[...ins.values()].reduce((a, b) => a + b, 0)}, produced ${[...outs.values()].reduce((a, b) => a + b, 0)} unit(s)`);
    // like accepting an order: raw material taken below zero is reported, so a wrong item or quantity is noticed at once
    const negative_stock = [...ins.keys()].map((k) => ({ item_code: items.get(k).item_code, item_name: items.get(k).item_name, item_name_ar: items.get(k).item_name_ar, stock: stockOf(db, k) })).filter((x) => x.stock < 0);
    return { id: bid, used: ins.size, produced: outs.size, negative_stock };
  });
}

function listProduction(db, user) {
  const rows = db.prepare(`SELECT p.id, p.production_date, p.notes, p.created_at, p.cancelled_at, p.cancel_reason, u.name AS created_by_name
    FROM production_batches p JOIN users u ON u.id=p.created_by WHERE p.warehouse_id=? ORDER BY p.production_date DESC, p.id DESC LIMIT 100`).all(whOf(user));
  const lines = db.prepare(`SELECT i.item_code, i.item_name, l.direction, l.quantity, l.weight_g FROM production_lines l JOIN items i ON i.id=l.item_id
    WHERE l.batch_id=? ORDER BY l.direction, i.sort_order`);
  for (const r of rows) r.lines = lines.all(r.id);
  return rows;
}

// ───────────────────────── accountant report ─────────────────────────

function acceptedReport(db, user, { branch_id, from, to, source }) {
  const b = db.prepare('SELECT id, branch_code, branch_name FROM branches WHERE id=?').get(id(branch_id, 'branch'));
  if (!b) throw notFound('Branch not found');
  reqDate(from, 'from date'); reqDate(to, 'to date');
  if (from > to) throw bad('"From" date must be on or before "To" date');
  // Managers only ever see their own source; others may filter (empty = all sources).
  const wh = isMgr(user) ? whOf(user) : (source ? sourceId(db, source) : null);
  const items = db.prepare(`
    SELECT i.item_code, i.item_name, i.item_name_ar, i.category, i.unit, w.name AS source_name, w.code AS source_code, SUM(oi.accepted_quantity) AS accepted_quantity
    FROM orders o JOIN order_items oi ON oi.order_id=o.id JOIN items i ON i.id=oi.item_id JOIN warehouses w ON w.id=o.warehouse_id
    WHERE o.branch_id=? AND o.order_date BETWEEN ? AND ? AND o.status IN (${IN(COMMITTED)}) AND oi.accepted_quantity>0
      ${wh ? 'AND o.warehouse_id=?' : ''}
    GROUP BY i.id, w.id ORDER BY i.warehouse_id, i.sort_order`).all(b.id, from, to, ...COMMITTED, ...(wh ? [wh] : []));
  const orders = listOrders(db, user, { branch_id: b.id, from, to, status: COMMITTED.join(','), source: wh || '' });
  return {
    branch: b, from, to, items, orders, source: wh ? db.prepare('SELECT id, name FROM warehouses WHERE id=?').get(wh) : null,
    total_quantity: items.reduce((s, r) => s + r.accepted_quantity, 0),
  };
}

// ───────────────────────── home screens ─────────────────────────

function branchHome(db, user) {
  const d = today();
  const todayOrders = listSources(db).map((src) => {
    const o = db.prepare('SELECT id FROM orders WHERE branch_id=? AND order_date=? AND warehouse_id=? AND urgent=0').get(user.branch_id, d, src.id);
    return { source: src, order: o ? getOrder(db, user, o.id) : null };
  });
  const lastAccepted = db.prepare(`SELECT id FROM orders WHERE branch_id=? AND status IN (${IN(COMMITTED)}) ORDER BY order_date DESC LIMIT 1`).get(user.branch_id, ...COMMITTED);
  const toReceive = db.prepare(`SELECT o.id, o.order_date, w.name AS source_name, w.code AS source_code FROM orders o JOIN warehouses w ON w.id=o.warehouse_id
    WHERE o.branch_id=? AND o.status='DISPATCHED' ORDER BY o.order_date, o.warehouse_id`).all(user.branch_id);
  const branch = db.prepare('SELECT branch_code, branch_name FROM branches WHERE id=?').get(user.branch_id);
  return {
    today: d, branch,
    today_orders: todayOrders,
    last_accepted: lastAccepted ? getOrder(db, user, lastAccepted.id) : null,
    to_receive: toReceive,
  };
}

function managerHome(db, user) {
  const d = today();
  const count = (sql, ...p) => db.prepare(sql).get(...p).n;
  const wh = whOf(user);
  const stock = stockMap(db, wh);
  const items = itemsById(db);
  const pending = db.prepare(`SELECT oi.item_id, SUM(oi.requested_quantity) q FROM order_items oi JOIN orders o ON o.id=oi.order_id
    WHERE o.status='SUBMITTED' AND o.warehouse_id=? GROUP BY oi.item_id`).all(wh);
  // One alert per item: OUT (≤ 0) > REORDER (≤ reorder level) > SHORT (waiting requests exceed stock)
  const pend = new Map(pending.map((p) => [p.item_id, p.q]));
  const alerts = [];
  for (const it of items.values()) {
    if (!it.active || it.warehouse_id !== wh) continue;
    const s = stock.get(it.id) ?? 0;
    const q = pend.get(it.id) || 0;
    const kind = s <= 0 && (stock.has(it.id) || it.reorder_level !== null) ? 'OUT' : needsReorder(s, it.reorder_level) ? 'REORDER' : q > s ? 'SHORT' : null;
    if (kind) alerts.push({ item_id: it.id, item_code: it.item_code, item_name: it.item_name, unit: it.unit, stock: s, reorder_level: it.reorder_level, pending_requested: q, kind });
  }
  const rank = { OUT: 0, REORDER: 1, SHORT: 2 };
  alerts.sort((a, b) => rank[a.kind] - rank[b.kind] || a.item_code.localeCompare(b.item_code));
  const discrepancies = db.prepare(`
    SELECT o.id, o.order_date, b.branch_name, i.item_code, i.item_name, ri.accepted_quantity, ri.received_quantity
    FROM receiving_items ri JOIN receivings r ON r.id=ri.receiving_id JOIN orders o ON o.id=r.order_id
    JOIN branches b ON b.id=o.branch_id JOIN items i ON i.id=ri.item_id
    WHERE ri.accepted_quantity<>ri.received_quantity AND o.order_date >= date(?, '-14 days') AND o.warehouse_id=?
    ORDER BY o.order_date DESC, b.branch_name LIMIT 50`).all(d, wh);
  return {
    today: d,
    source: db.prepare('SELECT id, name, code FROM warehouses WHERE id=?').get(wh),
    counts: {
      submitted_today: count("SELECT COUNT(*) n FROM orders WHERE warehouse_id=? AND order_date=? AND status<>'DRAFT'", wh, d),
      waiting_approval: count("SELECT COUNT(*) n FROM orders WHERE warehouse_id=? AND status='SUBMITTED'", wh),
      accepted_today: count(`SELECT COUNT(*) n FROM orders WHERE warehouse_id=? AND order_date=? AND status IN (${IN(COMMITTED)})`, wh, d, ...COMMITTED),
      // the warehouse manager chooses the cars for the factory's orders too
      waiting_assignment: canAssignCars(user) ? count("SELECT COUNT(*) n FROM orders WHERE status='ACCEPTED'") : count("SELECT COUNT(*) n FROM orders WHERE warehouse_id=? AND status='ACCEPTED'", wh),
      waiting_dispatch: canAssignCars(user) ? count("SELECT COUNT(*) n FROM orders WHERE status='ASSIGNED'") : count("SELECT COUNT(*) n FROM orders WHERE warehouse_id=? AND status='ASSIGNED'", wh),
      waiting_receiving: count("SELECT COUNT(*) n FROM orders WHERE warehouse_id=? AND status='DISPATCHED'", wh),
      to_reorder: alerts.filter((a) => a.kind === 'OUT' || a.kind === 'REORDER').length,
      expiring: expiringStock(db, user).length,
      receiving_differences: count(`SELECT COUNT(DISTINCT r.order_id) n FROM receivings r JOIN receiving_items ri ON ri.receiving_id=r.id
        JOIN orders o ON o.id=r.order_id WHERE o.warehouse_id=? AND ri.received_quantity<>ri.accepted_quantity AND o.order_date >= date(?, '-14 days')`, wh, d),
      short_unexplained: require('./shortages').waitingCount(db, wh),
      returns_waiting: require('./branchreturns').waitingCount(db, wh),
      branches_not_submitted: count("SELECT COUNT(*) n FROM branches b WHERE b.active=1 AND NOT EXISTS (SELECT 1 FROM orders o WHERE o.branch_id=b.id AND o.warehouse_id=? AND o.order_date=? AND o.status<>'DRAFT')", wh, d),
    },
    alerts, discrepancies,
  };
}

// ───────────────────────── drivers: route, pickup, delivery, tasks, tracking ─────────────────────────

const myDriver = (user) => { if (user.role !== 'DRIVER' || !user.driver_id) throw new AppError(403, 'Driver login required'); return user.driver_id; };
const isWarehouseMgr = (user) => isMgr(user) && whOf(user) === DEFAULT_WH;

// Driver's work: every section in his car not yet delivered, plus what he delivered today, as stops (one per branch
// and day) and pickups (one per source and day, with the total per item still to load).
function driverRoute(db, user) {
  const did = myDriver(user);
  const t = today();
  const rows = db.prepare(`
    SELECT s.id, s.order_id, s.section, s.sequence, s.loaded_at, s.delivered_at,
           o.order_date, o.status, o.branch_id, o.warehouse_id, w.name AS source_name, w.code AS source_code, b.branch_name, b.branch_code
    FROM order_sections s JOIN orders o ON o.id=s.order_id
    JOIN branches b ON b.id=o.branch_id JOIN warehouses w ON w.id=o.warehouse_id
    WHERE s.driver_id=? AND ${LIVE_ORDER} AND (
      (s.delivered_at IS NULL AND o.status<>'RECEIVED')
      OR date(s.delivered_at, '+3 hours') = ? OR (s.delivered_at IS NULL AND o.status='RECEIVED' AND o.order_date = ?))
    ORDER BY o.order_date, s.sequence, b.branch_name, w.id DESC, s.section`).all(did, t, t);
  const lineStmt = db.prepare(`SELECT i.id AS item_id, i.item_code, i.item_name, i.item_name_ar, i.unit, oi.accepted_quantity AS quantity
    FROM order_items oi JOIN items i ON i.id=oi.item_id WHERE oi.order_id=? AND i.category=? AND oi.accepted_quantity>0 ORDER BY i.sort_order`);
  for (const r of rows) {
    r.lines = lineStmt.all(r.order_id, r.section);
    r.stage = !r.loaded_at ? 'TO_LOAD' : (r.delivered_at || r.status === 'RECEIVED') ? 'DELIVERED' : 'ON_THE_WAY';
  }
  const stops = toStops(rows);
  for (const st of stops) st.delivered_at = st.stage === 'DELIVERED' ? st.parts.map((p) => p.delivered_at).filter(Boolean).sort().at(-1) || null : null;
  const pickups = pickupsOf(rows.filter((r) => !r.loaded_at));
  const driver = db.prepare('SELECT id, name, phone FROM drivers WHERE id=?').get(did);
  const openTasks = db.prepare("SELECT COUNT(*) n FROM driver_tasks WHERE driver_id=? AND status='OPEN'").get(did).n;
  return { today: t, driver, pickups, stops, open_tasks: openTasks };
}

// "Loaded" at the warehouse or factory: every section in his car from that source on that day is loaded.
function driverPickup(db, user, { source, date }) {
  const did = myDriver(user);
  const wh = sourceId(db, source);
  reqDate(date);
  return db.tx(() => {
    const rows = db.prepare(`SELECT s.id, s.order_id FROM order_sections s JOIN orders o ON o.id=s.order_id
      WHERE s.driver_id=? AND o.warehouse_id=? AND o.order_date=? AND s.loaded_at IS NULL AND o.status IN ('ACCEPTED','ASSIGNED')`).all(did, wh, date);
    if (!rows.length) throw conflict('Nothing to load here — it may already be loaded or moved to another car');
    const t = now();
    const up = db.prepare('UPDATE order_sections SET loaded_at=?, loaded_by=? WHERE id=?');
    for (const r of rows) up.run(t, user.id, r.id);
    const orders = [...new Set(rows.map((r) => r.order_id))];
    for (const oid of orders) refreshOrderStatus(db, user, oid);
    return { loaded: orders.length, sections: rows.length };
  });
}

// "Delivered" at the branch: the sections in his car for that order (or, with branch_id and date, for that whole stop).
// The order stays DISPATCHED until the branch confirms quantities.
function driverDeliver(db, user, orderId, { branch_id, date } = {}) {
  const did = myDriver(user);
  return db.tx(() => {
    const rows = orderId
      ? db.prepare(`SELECT s.id, s.order_id, s.loaded_at, s.delivered_at, o.status FROM order_sections s JOIN orders o ON o.id=s.order_id
          WHERE s.order_id=? AND s.driver_id=?`).all(id(orderId), did)
      : db.prepare(`SELECT s.id, s.order_id, s.loaded_at, s.delivered_at, o.status FROM order_sections s JOIN orders o ON o.id=s.order_id
          WHERE o.branch_id=? AND o.order_date=? AND s.driver_id=? AND ${LIVE_ORDER}`).all(id(branch_id, 'branch'), reqDate(date), did);
    if (!rows.length) throw notFound('Stop not found');
    const todo = rows.filter((r) => !r.delivered_at);
    if (!todo.length) throw conflict('Already marked delivered');
    const ready = todo.filter((r) => r.loaded_at);
    if (!ready.length) throw conflict('Load this order at the pickup first');
    const t = now();
    const up = db.prepare('UPDATE order_sections SET delivered_at=?, delivered_by=? WHERE id=?');
    for (const r of ready) up.run(t, user.id, r.id);
    for (const oid of new Set(ready.map((r) => r.order_id))) refreshOrderStatus(db, user, oid);
    return { ok: true, delivered: ready.length, still_to_load: todo.length - ready.length };
  });
}

function listTasks(db, user, { driver_id, status } = {}) {
  const did = user.role === 'DRIVER' ? myDriver(user) : (driver_id ? id(driver_id, 'driver') : null);
  const where = []; const p = [];
  if (did) { where.push('t.driver_id=?'); p.push(did); }
  if (status) { const st = String(status).split(','); where.push(`t.status IN (${IN(st)})`); p.push(...st); }
  return db.prepare(`SELECT t.*, d.name AS driver_name, u.name AS created_by_name,
      CASE WHEN t.status='OPEN' AND t.due_date IS NOT NULL AND t.due_date < ? THEN 1 ELSE 0 END AS overdue
    FROM driver_tasks t JOIN drivers d ON d.id=t.driver_id JOIN users u ON u.id=t.created_by
    ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
    ORDER BY CASE t.status WHEN 'OPEN' THEN 0 ELSE 1 END, COALESCE(t.due_date, '9999'), t.id DESC LIMIT 300`).all(today(), ...p);
}

function createTask(db, user, { driver_id, title, details, due_date }) {
  if (!isWarehouseMgr(user)) throw new AppError(403, 'Only the warehouse manager can assign driver tasks');
  const did = id(driver_id, 'driver');
  if (!db.prepare('SELECT 1 FROM drivers WHERE id=? AND active=1').get(did)) throw bad('Unknown driver');
  const tt = String(title || '').trim();
  if (!tt) throw bad('Task title is required');
  if (due_date) reqDate(due_date, 'due date');
  const r = db.prepare('INSERT INTO driver_tasks (driver_id, title, details, due_date, created_by, created_at) VALUES (?,?,?,?,?,?)')
    .run(did, tt.slice(0, 120), details ? String(details).slice(0, 1000) : null, due_date || null, user.id, now());
  audit(db, user, 'TASK_CREATED', 'driver_task', Number(r.lastInsertRowid), `Task for driver #${did}: ${tt.slice(0, 120)}`);
  return { id: Number(r.lastInsertRowid) };
}

function cancelTask(db, user, taskId) {
  if (!isWarehouseMgr(user)) throw new AppError(403, 'Only the warehouse manager can cancel driver tasks');
  const r = db.prepare("UPDATE driver_tasks SET status='CANCELLED', cancelled_at=? WHERE id=? AND status='OPEN'").run(now(), id(taskId));
  if (!r.changes) throw conflict('Only open tasks can be cancelled');
  audit(db, user, 'TASK_CANCELLED', 'driver_task', Number(taskId), `Cancelled task #${taskId}`);
  return { ok: true };
}

function completeTask(db, user, taskId, { note } = {}) {
  const did = myDriver(user);
  const t = db.prepare('SELECT * FROM driver_tasks WHERE id=?').get(id(taskId));
  if (!t || t.driver_id !== did) throw notFound('Task not found');
  if (t.status !== 'OPEN') throw conflict(`Task is already ${t.status.toLowerCase()}`);
  const done = db.prepare("UPDATE driver_tasks SET status='DONE', done_at=?, done_note=? WHERE id=? AND status='OPEN'").run(now(), note ? String(note).slice(0, 500) : null, t.id);
  if (!Number(done.changes)) throw conflict(`Task is already ${db.prepare('SELECT status FROM driver_tasks WHERE id=?').get(t.id).status.toLowerCase()}`);
  return { ok: true };
}

// Tracking for the warehouse manager: receiving differences and task completion per driver.
function driverStats(db, user, { from, to } = {}) {
  const t = today();
  const f = from ? reqDate(from, 'from') : addDays(t, -30);
  const e = to ? reqDate(to, 'to') : t;
  const drivers = db.prepare('SELECT id, name, phone, active FROM drivers ORDER BY name').all();
  const login = db.prepare("SELECT email FROM users WHERE role='DRIVER' AND driver_id=? AND active=1");
  // Counted per order the driver carried (some or all of its sections); differences only on the items in his sections.
  const mineShort = `FROM receivings r JOIN receiving_items ri ON ri.receiving_id=r.id JOIN items i ON i.id=ri.item_id
        WHERE r.order_id=o.id AND i.category IN (SELECT section FROM order_sections s2 WHERE s2.order_id=o.id AND s2.driver_id=?)`;
  const deliv = db.prepare(`SELECT COUNT(*) stops, SUM(delivered) delivered, SUM(diff) diff_orders, SUM(received) received, COALESCE(SUM(short), 0) units_short FROM (
      SELECT o.id, MIN(CASE WHEN s.delivered_at IS NOT NULL THEN 1 ELSE 0 END) delivered,
        CASE WHEN o.status='RECEIVED' THEN 1 ELSE 0 END received,
        CASE WHEN o.status='RECEIVED' AND EXISTS (SELECT 1 ${mineShort} AND ri.received_quantity<>ri.accepted_quantity) THEN 1 ELSE 0 END diff,
        (SELECT SUM(ri.accepted_quantity - ri.received_quantity) ${mineShort} AND ri.received_quantity < ri.accepted_quantity) short
      FROM order_sections s JOIN orders o ON o.id=s.order_id
      WHERE s.driver_id=? AND o.order_date BETWEEN ? AND ? AND s.loaded_at IS NOT NULL AND o.status IN ('ACCEPTED','ASSIGNED','DISPATCHED','RECEIVED')
      GROUP BY o.id)`);
  const tasks = db.prepare(`SELECT
      SUM(CASE WHEN status<>'CANCELLED' THEN 1 ELSE 0 END) assigned,
      SUM(CASE WHEN status='DONE' THEN 1 ELSE 0 END) done,
      SUM(CASE WHEN status='OPEN' THEN 1 ELSE 0 END) open,
      SUM(CASE WHEN status='OPEN' AND due_date IS NOT NULL AND due_date < ? THEN 1 ELSE 0 END) overdue,
      SUM(CASE WHEN status='DONE' AND due_date IS NOT NULL AND date(done_at, '+3 hours') > due_date THEN 1 ELSE 0 END) done_late,
      AVG(CASE WHEN status='DONE' THEN (julianday(done_at) - julianday(created_at)) * 24 END) avg_hours
    FROM driver_tasks WHERE driver_id=? AND date(created_at, '+3 hours') BETWEEN ? AND ?`);
  return {
    from: f, to: e,
    drivers: drivers.map((d) => {
      const dl = deliv.get(d.id, d.id, d.id, f, e);
      const tk = tasks.get(t, d.id, f, e);
      return { ...d, login: login.get(d.id)?.email || null,
        stops: dl.stops || 0, delivered: dl.delivered || 0, received: dl.received || 0, diff_orders: dl.diff_orders || 0, units_short: dl.units_short || 0,
        tasks_assigned: tk.assigned || 0, tasks_done: tk.done || 0, tasks_open: tk.open || 0, tasks_overdue: tk.overdue || 0, tasks_done_late: tk.done_late || 0,
        avg_task_hours: tk.avg_hours == null ? null : Math.round(tk.avg_hours * 10) / 10 };
    }),
  };
}

function driverProfile(db, user, driverId, range = {}) {
  driverId = id(driverId);
  const stats = driverStats(db, user, range);
  const d = stats.drivers.find((x) => x.id === driverId);
  if (!d) throw notFound('Driver not found');
  const deliveries = db.prepare(`
    SELECT o.id, o.order_date, o.status, MAX(s.loaded_at) AS dispatched_at, CASE WHEN COUNT(s.delivered_at)=COUNT(*) THEN MAX(s.delivered_at) END AS delivered_at,
      b.branch_name, w.name AS source_name, w.code AS source_code, MIN(s.sequence) AS sequence, GROUP_CONCAT(s.section, ' · ') AS sections,
      (SELECT COUNT(*) FROM receivings r JOIN receiving_items ri ON ri.receiving_id=r.id JOIN items i ON i.id=ri.item_id
        WHERE r.order_id=o.id AND ri.received_quantity<>ri.accepted_quantity AND i.category IN (SELECT section FROM order_sections s2 WHERE s2.order_id=o.id AND s2.driver_id=?)) AS discrepancies,
      (SELECT COALESCE(SUM(ri.accepted_quantity - ri.received_quantity),0) FROM receivings r JOIN receiving_items ri ON ri.receiving_id=r.id JOIN items i ON i.id=ri.item_id
        WHERE r.order_id=o.id AND i.category IN (SELECT section FROM order_sections s2 WHERE s2.order_id=o.id AND s2.driver_id=?)) AS net_short
    FROM order_sections s JOIN orders o ON o.id=s.order_id JOIN branches b ON b.id=o.branch_id JOIN warehouses w ON w.id=o.warehouse_id
    WHERE s.driver_id=? AND o.order_date BETWEEN ? AND ? AND o.status IN ('ACCEPTED','ASSIGNED','DISPATCHED','RECEIVED')
    GROUP BY o.id, b.branch_name, w.name, w.code ORDER BY o.order_date DESC, MIN(s.sequence) LIMIT 300`).all(driverId, driverId, driverId, stats.from, stats.to);
  return { from: stats.from, to: stats.to, driver: d, deliveries, tasks: listTasks(db, user, { driver_id: driverId }) };
}

module.exports = {
  money, grams, audit, hearAudit, assertOpen, expiringStock, countSuggestions, lotsOnHand, expiredOnHand, lotAlerts, post, itemsById, arr, cutoffSettings, orderDeadline, orderingClosed, isLocked, id, qty, reqDate, isDate, bad, notFound, conflict, IN, COMMITTED, whOf, addDays, dueFrom, now,
  driverRoute, driverPickup, driverDeliver, listTasks, createTask, cancelTask, completeTask, driverStats, driverProfile, updateDriver,
  AppError, today, stockOf, setReorderLevel, stockMap, listItems, itemNames, listSources, recordProduction, listProduction, setItemUnit, setItemPhoto, removeItemPhoto, getItemPhoto, inventory, itemLedger,
  getOrder, branchOrderForDate, saveBranchOrder, newOrderInfo, branchDayOrder, dayOrderDates, saveDayOrder, saveUrgentOrder, tellOrderBranch,
  listSections, setSectionDriver, assignSections, setStopSequence, listOrders, acceptOrder, rejectOrder,
  listDrivers, addDriver, listBranches, setBranchRoute, picking, moveItemSection, assignOrder, applyDefaultRoutes, dispatch,
  confirmReceiving, cancelLateOrder, awaitingDispatch, listSuppliers, supplierReceipt, listReceipts, confirmStockCount, listStockCounts,
  acceptedReport, branchHome, managerHome,
};
