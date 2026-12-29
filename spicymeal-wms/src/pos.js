'use strict';
// Branch POS, stage 1: the server side of the iPad tills.
//
//   • Terminals: the administrator (or the CFO) adds a till for a branch with its till letter, and gets a one-time code.
//     On the iPad, a branch login (or the administrator) types the code once; the iPad gets its own secret key, which it
//     sends with every request in the "X-POS-Terminal" header. Only the key's hash is kept. A till can be switched off,
//     and a new code links a replacement iPad (the old key stops working).
//   • Selling offline: the iPad keeps its shifts and orders and sends them in batches (POST /api/pos/sync). Each carries the
//     uuid the iPad gave it, so a batch sent twice is stored once. Every order is checked line by line (VAT-inclusive
//     prices, VAT = 15/115 of the total, payments add up to the total) and refused on its own if wrong; the rest of the
//     batch is kept. An order already stored can only move from PAID to VOIDED or REFUNDED.
//   • Shifts belong to the cashier, not the iPad: a cashier may sell on several tills of the branch and the cash stays on
//     one shift, closed with a blind count (the iPad never shows the expected cash; the office screen works it out).
//   • Cashiers: each cashier has a name and a 4-digit PIN, made by the server and shown once to the office. On the iPad the
//     cashier taps their name and types the PIN; the iPad checks it itself, so it works offline. Every shift and order
//     carries the cashier, so sales and cash are tied to a person even though the iPad uses the branch login.
//   • Training: a training till, or any till switched into training mode (stage 7), marks its shifts, sales and refunds; they are kept out of the sales figures and ZATCA, so staff can practise.
//   • Refunds (stage 6): any cashier gives back the whole sale or chosen items, on the sale's business day (04:00 cut-off),
//     the money going back the way it was paid. Each refund is its own record; cash refunds come out of the shift's drawer.
//     The office reports (posreport.js) show sales less refunds by day, payment, order type, cashier and item.
//   • Add-ons and discounts (stage 5, posmenu.js): the till gets the office's add-on groups and discount list; an order's
//     discount must name one of the list.
//   • Menu: while LazyWait is still the branches' POS, the menu and prices are the ones read from LazyWait every night
//     (lw_menu_items, see lwsync.js), so both tills sell at the same prices.
//   • Who: the administrator and the CFO manage tills and see every sale; the accountants see the sales; a branch login
//     sells on its own branch's tills only.
const crypto = require('node:crypto');
const S = require('./services');
const { hashToken, newToken } = require('./crypto');
const Z = require('./poszatca');
const TX = require('./tilltax'); // the full tax invoice of a sale to a company
const PM = require('./posmenu');

const { AppError, bad, conflict, notFound, audit, now } = S;
const ADM = 'ADMIN', CFO = 'CFO', ACC = 'ACCOUNTANT', BR = 'BRANCH';
const ORDER_TYPES = ['PICKUP', 'DINE_IN', 'DELIVERY', 'CALL_CENTER', 'APP', 'AGGREGATOR'];
const STATUSES = ['PAID', 'VOIDED', 'REFUNDED'];
const METHODS = ['CASH', 'CARD', 'OTHER'];
const PAIR_HOURS = 24;
const MAX_BATCH = 500;
const MAX_AMOUNT_H = 10_000_000; // 100,000 SAR

const canManage = (u) => [ADM, CFO].includes(u?.role);
const canSee = (u) => [ADM, CFO, ACC].includes(u?.role);
const manageOnly = (u) => { if (!canManage(u)) throw new AppError(403, 'Only the administrator and the CFO can manage POS tills and cashiers'); };
const seeOnly = (u) => { if (!canSee(u)) throw new AppError(403, 'Only the administrator, the CFO and the accountants can see POS sales'); };

// ───────────────────────── small checks ─────────────────────────
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isoTime = (v, what) => {
  const s = String(v ?? '');
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})$/.test(s) || Number.isNaN(Date.parse(s))) throw bad(`Invalid ${what}`);
  return new Date(s).toISOString();
};
const int = (v, what, min, max) => {
  if (!Number.isInteger(v) || v < min || v > max) throw bad(`Invalid ${what}`);
  return v;
};
const text = (v, max) => (v == null || v === '' ? null : String(v).trim().slice(0, max) || null);
// VAT inside a total, as the till's ZATCA invoice states it: taxable = total / 1.15 rounded, VAT = taxable x 15% rounded.
const vatOf = (totalH) => Math.round((Math.round((totalH * 100) / 115) * 15) / 100);
// one-time code: 8 letters and digits without the ones that look alike (0/O, 1/I/L)
const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const newCode = () => Array.from(crypto.randomBytes(8), (b) => CODE_CHARS[b % CODE_CHARS.length]).join('');
const normCode = (c) => String(c ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');

// ───────────────────────── terminals ─────────────────────────
function terminalRow(t) {
  return { id: t.id, branch_id: t.branch_id, branch_name: t.branch_name, name: t.name, letter: t.letter, training: !!t.training, active: !!t.active,
    paired: !!t.key_hash, paired_at: t.paired_at, last_seen_at: t.last_seen_at, code_waiting: !!(t.pair_code_hash && t.pair_expires_at > now()) };
}

function listTerminals(db, user) {
  seeOnly(user);
  const rows = db.prepare(`SELECT t.*, b.branch_name FROM pos_terminals t JOIN branches b ON b.id=t.branch_id ORDER BY b.branch_name, t.letter`).all();
  const branches = db.prepare('SELECT id, branch_name FROM branches WHERE active=1 ORDER BY branch_name').all();
  return { terminals: rows.map(terminalRow), branches, can: { manage: canManage(user) } };
}

function issueCode(db, id) {
  const code = newCode();
  const expires = new Date(Date.now() + PAIR_HOURS * 3600e3).toISOString();
  db.prepare('UPDATE pos_terminals SET pair_code_hash=?, pair_expires_at=? WHERE id=?').run(hashToken(code), expires, id);
  return { code, expires_at: expires };
}

function createTerminal(db, user, body = {}) {
  manageOnly(user);
  const branchId = Number(body.branch_id);
  const branch = Number.isInteger(branchId) && db.prepare('SELECT id, branch_name FROM branches WHERE id=? AND active=1').get(branchId);
  if (!branch) throw bad('Choose the branch');
  const letter = String(body.letter ?? '').trim().toUpperCase();
  if (!/^[A-Z]$/.test(letter)) throw bad('The till letter is one letter, A to Z');
  const name = text(body.name, 60) || `Till ${letter}`;
  const training = body.training === true || body.training === '1' || body.training === 'on' ? 1 : 0;
  if (db.prepare('SELECT 1 FROM pos_terminals WHERE branch_id=? AND letter=?').get(branch.id, letter)) throw conflict(`This branch already has a till ${letter}`);
  return db.tx(() => {
    const id = Number(db.prepare('INSERT INTO pos_terminals (branch_id, name, letter, training, created_by, created_at) VALUES (?,?,?,?,?,?)')
      .run(branch.id, name, letter, training, user.id, now()).lastInsertRowid);
    const c = issueCode(db, id);
    audit(db, user, 'POS_TILL_ADD', 'pos_terminal', id, `Added POS ${training ? 'training ' : ''}till ${letter} (${name}) for ${branch.branch_name}`);
    return { id, ...c };
  });
}

/** A new one-time code for a till: links a new or replacement iPad. The iPad linked before stops working once the code is used. */
function newPairCode(db, user, id) {
  manageOnly(user);
  const t = db.prepare('SELECT * FROM pos_terminals WHERE id=?').get(Number(id));
  if (!t) throw notFound('Till not found');
  if (!t.active) throw conflict('Switch the till on first');
  return db.tx(() => {
    const c = issueCode(db, t.id);
    audit(db, user, 'POS_TILL_CODE', 'pos_terminal', t.id, `New linking code for POS till ${t.letter}`);
    return c;
  });
}

function setTerminalActive(db, user, id, body = {}) {
  manageOnly(user);
  const t = db.prepare('SELECT * FROM pos_terminals WHERE id=?').get(Number(id));
  if (!t) throw notFound('Till not found');
  const on = !!body.active;
  db.tx(() => {
    // switching a till off also unlinks its iPad and cancels any code, so a lost iPad cannot send anything
    if (on) db.prepare('UPDATE pos_terminals SET active=1 WHERE id=?').run(t.id);
    else db.prepare('UPDATE pos_terminals SET active=0, key_hash=NULL, pair_code_hash=NULL, pair_expires_at=NULL WHERE id=?').run(t.id);
    audit(db, user, on ? 'POS_TILL_ON' : 'POS_TILL_OFF', 'pos_terminal', t.id, `POS till ${t.letter} switched ${on ? 'on' : 'off'}`);
  });
  return { ok: true };
}

// ───────────────────────── cashiers ─────────────────────────
const pinHash = (salt, pin) => crypto.createHash('sha256').update(`${salt}:${pin}`).digest('hex');
// PINs nobody should get: four of the same digit, and straight runs up or down
const weakPin = (p) => /^(\d)\1{3}$/.test(p) || '0123456789'.includes(p) || '9876543210'.includes(p);

/** A new PIN for a cashier of a branch: random, not weak, and not the PIN of another active cashier of the same branch. */
function makePin(db, branchId, exceptId) {
  const others = db.prepare('SELECT pin_salt, pin_hash FROM pos_cashiers WHERE branch_id=? AND active=1 AND id<>?').all(branchId, exceptId || 0);
  for (let i = 0; i < 200; i++) {
    const pin = String(crypto.randomInt(0, 10000)).padStart(4, '0');
    if (weakPin(pin) || others.some((o) => pinHash(o.pin_salt, pin) === o.pin_hash)) continue;
    const salt = crypto.randomBytes(16).toString('hex');
    return { pin, salt, hash: pinHash(salt, pin) };
  }
  throw conflict('Could not make a free PIN for this branch');
}

function listCashiers(db, user) {
  seeOnly(user);
  const rows = db.prepare(`SELECT c.id, c.branch_id, b.branch_name, c.name, c.active, c.pin_set_at, c.created_at
      FROM pos_cashiers c JOIN branches b ON b.id=c.branch_id ORDER BY b.branch_name, c.name`).all();
  const branches = db.prepare('SELECT id, branch_name FROM branches WHERE active=1 ORDER BY branch_name').all();
  return { cashiers: rows.map((c) => ({ ...c, active: !!c.active })), branches, can: { manage: canManage(user) } };
}

function createCashier(db, user, body = {}) {
  manageOnly(user);
  const branchId = Number(body.branch_id);
  const branch = Number.isInteger(branchId) && db.prepare('SELECT id, branch_name FROM branches WHERE id=? AND active=1').get(branchId);
  if (!branch) throw bad('Choose the branch');
  const name = text(body.name, 60);
  if (!name) throw bad('Write the cashier’s name');
  if (db.prepare('SELECT 1 FROM pos_cashiers WHERE branch_id=? AND name=?').get(branch.id, name)) throw conflict('This branch already has a cashier with this name');
  return db.tx(() => {
    const p = makePin(db, branch.id);
    const t = now();
    const id = Number(db.prepare('INSERT INTO pos_cashiers (branch_id, name, pin_salt, pin_hash, pin_set_at, pin_set_by, created_by, created_at) VALUES (?,?,?,?,?,?,?,?)')
      .run(branch.id, name, p.salt, p.hash, t, user.id, user.id, t).lastInsertRowid);
    audit(db, user, 'POS_CASHIER_ADD', 'pos_cashier', id, `Added POS cashier ${name} for ${branch.branch_name}`);
    return { id, name, pin: p.pin };
  });
}

/** A new PIN for a cashier (forgotten, or seen by someone else). The old PIN stops working once the iPad refreshes. */
function newCashierPin(db, user, id) {
  manageOnly(user);
  const c = db.prepare('SELECT * FROM pos_cashiers WHERE id=?').get(Number(id));
  if (!c) throw notFound('Cashier not found');
  if (!c.active) throw conflict('Switch the cashier on first');
  return db.tx(() => {
    const p = makePin(db, c.branch_id, c.id);
    db.prepare('UPDATE pos_cashiers SET pin_salt=?, pin_hash=?, pin_set_at=?, pin_set_by=? WHERE id=?').run(p.salt, p.hash, now(), user.id, c.id);
    audit(db, user, 'POS_CASHIER_PIN', 'pos_cashier', c.id, `New PIN for POS cashier ${c.name}`);
    return { id: c.id, name: c.name, pin: p.pin };
  });
}

function setCashierActive(db, user, id, body = {}) {
  manageOnly(user);
  const c = db.prepare('SELECT * FROM pos_cashiers WHERE id=?').get(Number(id));
  if (!c) throw notFound('Cashier not found');
  const on = !!body.active;
  if (on === !!c.active) return { ok: true };
  // switching a cashier back on gives a new PIN: the old one may have been handed to another cashier meanwhile
  return db.tx(() => {
    let pin = null;
    if (on) {
      const p = makePin(db, c.branch_id, c.id);
      db.prepare('UPDATE pos_cashiers SET active=1, pin_salt=?, pin_hash=?, pin_set_at=?, pin_set_by=? WHERE id=?').run(p.salt, p.hash, now(), user.id, c.id);
      pin = p.pin;
    } else db.prepare('UPDATE pos_cashiers SET active=0 WHERE id=?').run(c.id);
    audit(db, user, on ? 'POS_CASHIER_ON' : 'POS_CASHIER_OFF', 'pos_cashier', c.id, `POS cashier ${c.name} switched ${on ? 'on' : 'off'}`);
    return { ok: true, id: c.id, name: c.name, pin };
  });
}

/** The cashier named in a shift or order from a till: must be a cashier of the till's branch. A cashier switched off
 *  later is still accepted, because the iPad may have sold offline before it heard about it. */
function cashierOf(db, t, id) {
  const c = db.prepare('SELECT id, branch_id, name FROM pos_cashiers WHERE id=?').get(id);
  if (!c || c.branch_id !== t.branch_id) throw bad('Unknown cashier for this branch');
  return c;
}

const mayUseBranch = (user, branchId) => user?.role === ADM || (user?.role === BR && user.branch_id === branchId);

/** On the iPad: the one-time code links it to its till. Returns the iPad's secret key (shown once, kept by the app). */
function pair(db, user, body = {}) {
  const code = normCode(body.code);
  if (code.length !== 8) throw bad('Type the 8-character code from the POS tills screen');
  const t = db.prepare(`SELECT t.*, b.branch_name FROM pos_terminals t JOIN branches b ON b.id=t.branch_id WHERE t.pair_code_hash=?`).get(hashToken(code));
  if (!t || !t.active || !(t.pair_expires_at > now())) throw bad('This code is wrong or has expired. Ask for a new one.');
  if (!mayUseBranch(user, t.branch_id)) throw new AppError(403, 'Sign in with the login of this till’s branch');
  const key = newToken();
  db.tx(() => {
    db.prepare('UPDATE pos_terminals SET key_hash=?, pair_code_hash=NULL, pair_expires_at=NULL, paired_at=?, paired_by=? WHERE id=?')
      .run(hashToken(key), now(), user.id, t.id);
    audit(db, user, 'POS_TILL_LINK', 'pos_terminal', t.id, `iPad linked to POS till ${t.letter} of ${t.branch_name}`);
  });
  return { key, terminal: { id: t.id, name: t.name, letter: t.letter, branch_id: t.branch_id, branch_name: t.branch_name } };
}

/** The till a request comes from (header X-POS-Terminal), checked against the signed-in person. */
function terminalOf(db, user, req) {
  const key = String(req?.headers?.['x-pos-terminal'] || '');
  if (!/^[0-9a-f]{64}$/i.test(key)) throw new AppError(401, 'This iPad is not linked to a till');
  const t = db.prepare(`SELECT t.*, b.branch_name FROM pos_terminals t JOIN branches b ON b.id=t.branch_id WHERE t.key_hash=?`).get(hashToken(key));
  if (!t || !t.active) throw new AppError(401, 'This iPad is not linked to a till');
  if (!mayUseBranch(user, t.branch_id)) throw new AppError(403, 'Sign in with the login of this till’s branch');
  db.prepare('UPDATE pos_terminals SET last_seen_at=? WHERE id=?').run(now(), t.id);
  return t;
}

// ───────────────────────── menu ─────────────────────────
/** The menu the tills sell from: LazyWait's menu as read every night, prices in halalas, VAT included.
 *  LazyWait keeps prices WITHOUT VAT (Hummus 6.09 there is 7.00 at its till), so the till price is price x 1.15, rounded to the halala. */
function menu(db) {
  const rows = db.prepare('SELECT * FROM lw_menu_items ORDER BY category_en, name_en').all();
  let version = '';
  const items = [];
  for (const r of rows) {
    if (r.seen_at > version) version = r.seen_at;
    let prices = [];
    try { prices = JSON.parse(r.prices || '[]'); } catch { prices = []; }
    const sizes = prices.filter((p) => p && p.price != null && Number.isFinite(Number(p.price)))
      .map((p) => ({ price_id: p.price_id == null ? null : String(p.price_id), size: p.size || null, price_h: Math.round(Number(p.price) * 115) }));
    if (!sizes.length) continue; // an item with no price cannot be sold
    items.push({ menu_item_id: r.menu_item_id, name_en: r.name_en, name_ar: r.name_ar, category_en: r.category_en, category_ar: r.category_ar, sizes });
  }
  return { version, items };
}

/** What the iPad needs when it starts: its till, the last receipt number the server holds, the cashiers, open shifts and the menu. */
function bootstrap(db, user, req) {
  const t = terminalOf(db, user, req);
  const last = db.prepare('SELECT MAX(seq) m FROM pos_orders WHERE terminal_id=?').get(t.id).m || 0;
  // the branch's cashiers (the iPad checks their PINs itself) and their open shifts, from whichever till they were opened on
  const cashiers = db.prepare('SELECT id, name, pin_salt, pin_hash FROM pos_cashiers WHERE branch_id=? AND active=1 ORDER BY name').all(t.branch_id);
  // a training till sees only training shifts; any other till sees both kinds, marked (training mode, stage 7)
  const openShifts = db.prepare(`SELECT uuid, cashier_id, terminal_id, opened_at, opening_cash_h, training FROM pos_shifts WHERE branch_id=? AND closed_at IS NULL${t.training ? ' AND training=1' : ''} ORDER BY opened_at`)
    .all(t.branch_id).map((x) => ({ ...x, training: !!x.training }));
  return { terminal: { id: t.id, name: t.name, letter: t.letter, training: !!t.training, branch_id: t.branch_id, branch_name: t.branch_name }, last_seq: last,
    cashiers, open_shifts: openShifts, pin: { length: 4, hash: 'sha256(salt:pin)' }, vat_rate_bp: 1500, server_time: now(), menu: menu(db), zatca: Z.forTill(db, t), ...PM.forTill(db, t) };
}

// ───────────────────────── sync ─────────────────────────
function checkOrder(o) {
  if (!o || typeof o !== 'object') throw bad('Invalid order');
  const uuid = String(o.uuid || '');
  if (!UUID.test(uuid)) throw bad('Invalid order id');
  const seq = int(o.seq, 'receipt number', 1, 1e9);
  if (!ORDER_TYPES.includes(o.order_type)) throw bad('Invalid order type');
  if (!STATUSES.includes(o.status)) throw bad('Invalid order status');
  const createdAt = isoTime(o.created_at, 'order time');
  const cashierId = int(o.cashier_id, 'cashier', 1, 1e12);
  const statusCashierId = o.status !== 'PAID' ? int(o.status_cashier_id, 'cashier who voided or refunded it', 1, 1e12) : null;
  if (o.shift_uuid != null && !UUID.test(String(o.shift_uuid))) throw bad('Invalid shift id');
  if (!Array.isArray(o.lines) || !o.lines.length || o.lines.length > 200) throw bad('An order needs 1 to 200 lines');
  const lines = o.lines.map((l, i) => {
    const qty = int(l?.qty, `quantity on line ${i + 1}`, 1, 999);
    const unit = int(l?.unit_price_h, `price on line ${i + 1}`, 0, MAX_AMOUNT_H);
    const addons = Array.isArray(l.addons) ? l.addons : [];
    if (addons.length > 30) throw bad(`Too many add-ons on line ${i + 1}`);
    const adds = addons.map((a) => {
      const add = { name: text(a?.name, 80) || '', price_h: int(a?.price_h, `add-on price on line ${i + 1}`, 0, MAX_AMOUNT_H) };
      const ar = text(a?.name_ar, 80);
      if (ar) add.name_ar = ar;
      if (!add.name && !ar) throw bad(`An add-on on line ${i + 1} has no name`);
      return add;
    });
    const total = qty * (unit + adds.reduce((s, a) => s + a.price_h, 0));
    if (l.total_h !== total) throw bad(`Line ${i + 1} does not add up`);
    if (!text(l.name_en, 200) && !text(l.name_ar, 200)) throw bad(`Line ${i + 1} has no name`);
    return { seq: i + 1, menu_item_id: text(l.menu_item_id, 64), price_id: text(l.price_id, 64), name_en: text(l.name_en, 200), name_ar: text(l.name_ar, 200),
      size: text(l.size, 60), qty, unit_price_h: unit, addons: adds.length ? JSON.stringify(adds) : null, total_h: total };
  });
  const subtotal = lines.reduce((s, l) => s + l.total_h, 0);
  if (o.subtotal_h !== subtotal) throw bad('The order lines do not add up to the subtotal');
  const discount = int(o.discount_h ?? 0, 'discount', 0, subtotal);
  const total = subtotal - discount;
  if (o.total_h !== total) throw bad('The total is not the subtotal less the discount');
  // a discount is always one from the office list (stage 5): the till sends which one
  const discountId = discount ? int(o.discount_id, 'discount', 1, 1e12) : null;
  if (o.vat_h !== vatOf(total)) throw bad('The VAT is not 15% of the total');
  if (!Array.isArray(o.payments) || o.payments.length > 10) throw bad('Invalid payments');
  const payments = o.payments.map((p, i) => {
    if (!METHODS.includes(p?.method)) throw bad(`Invalid payment method on payment ${i + 1}`);
    return { seq: i + 1, method: p.method, brand: text(p.brand, 40), amount_h: int(p.amount_h, `amount of payment ${i + 1}`, 1, MAX_AMOUNT_H), reference: text(p.reference, 80) };
  });
  if (payments.reduce((s, p) => s + p.amount_h, 0) !== total) throw bad('The payments do not add up to the total');
  return { uuid: uuid.toLowerCase(), seq, order_type: o.order_type, status: o.status, created_at: createdAt, cashier_id: cashierId, status_cashier_id: statusCashierId, shift_uuid: o.shift_uuid ? String(o.shift_uuid).toLowerCase() : null,
    customer_name: text(o.customer_name, 120), customer_phone: text(o.customer_phone, 30), note: text(o.note, 500),
    subtotal_h: subtotal, discount_h: discount, discount_id: discountId, discount_name: discount ? text(o.discount_name, 120) : null, total_h: total, vat_h: vatOf(total), lines, payments,
    status_reason: text(o.status_reason, 300), status_at: o.status !== 'PAID' && o.status_at ? isoTime(o.status_at, 'void or refund time') : null, training: flag(o.training), buyer: o.buyer };
}

// The till may undo (void or refund) a sale only on the sale's business day, like a refund of chosen items; older sales go
// to the office. The moment that counts is when the till did it (status_at), not when the batch arrived, so a till that was
// offline is not punished.
function sameDayOnly(status, at, saleAt) {
  if (businessDay(at) !== businessDay(saleAt)) throw bad(`The till ${status === 'VOIDED' ? 'voids' : 'refunds'} only sales of the same business day: ask the office`);
}

// The discount is checked the way the till checks it before giving it (posmenu.discountAmount, and the app's discountProblem):
// never more than its rule gives on this subtotal, the minimum spend reached, valid on the sale's Riyadh day, and open to
// this branch. Less than the rule gives is accepted (the cashier may give less). An unknown or inactive discount is still
// refused above / accepted here, because an iPad may have sold offline before it heard that the list changed.
function checkDiscount(d, o, t) {
  const most = PM.discountAmount(d, o.subtotal_h);
  if (o.discount_h > most) throw bad(`The discount is more than ${d.name_en} gives on this order`);
  if (o.subtotal_h < (d.min_spend_h || 0)) throw bad(`${d.name_en} needs an order of at least ${(d.min_spend_h / 100).toFixed(2)} SAR`);
  const day = riyadhDay(o.created_at);
  if ((d.valid_from && day < d.valid_from) || (d.valid_to && day > d.valid_to)) throw bad(`${d.name_en} is not valid on ${day}`);
  let branches = [];
  try { branches = JSON.parse(d.branch_ids || '[]'); } catch { branches = []; }
  if (branches.length && !branches.includes(t.branch_id)) throw bad(`${d.name_en} is not for this branch`);
}

// Training (stage 7): a training till is always in training; any other till can switch into training mode for a
// practice session. The till marks each shift, sale and refund it makes in that mode, and they stay apart from real ones.
const kindOf = (t, x) => (t.training || x.training ? 1 : 0);
const flag = (v) => v === true || v === 1 || v === '1';

// Takes the sale's row lock for the rest of the transaction (Postgres: concurrent refunds or a void of the same sale wait
// here and then read what the other committed; SQLite's BEGIN IMMEDIATE already runs one writer at a time).
const lockSale = (db, uuid) => db.prepare('UPDATE pos_orders SET status=status WHERE uuid=?').run(uuid);

function saveOrder(db, user, t, o) {
  lockSale(db, o.uuid);
  const have = db.prepare('SELECT * FROM pos_orders WHERE uuid=?').get(o.uuid);
  if (have) {
    if (have.terminal_id !== t.id) throw conflict('This order belongs to another till');
    if (have.training !== kindOf(t, o)) throw conflict('Void a training sale in training mode, and a real sale out of it');
    if (have.status === o.status) return 'duplicate';
    if (have.status !== 'PAID') throw conflict(`This order is already ${have.status.toLowerCase()}`);
    if (!o.status_reason) throw bad('Write why the order was voided or refunded');
    if (db.prepare('SELECT 1 FROM pos_refunds WHERE order_id=?').get(have.id)) throw conflict('This sale has refunds and can no longer be voided');
    sameDayOnly(o.status, o.status_at || now(), have.created_at);
    cashierOf(db, t, o.status_cashier_id);
    db.prepare('UPDATE pos_orders SET status=?, status_at=?, status_by=?, status_cashier_id=?, status_reason=? WHERE id=?').run(o.status, o.status_at || now(), user.id, o.status_cashier_id, o.status_reason, have.id);
    TX.due(db, have.id); // a sale with a tax invoice needs a credit note
    audit(db, user, o.status === 'VOIDED' ? 'POS_VOID' : 'POS_REFUND', 'pos_order', have.id, `${have.order_no} ${o.status.toLowerCase()}: ${o.status_reason}`);
    return 'updated';
  }
  if (db.prepare('SELECT 1 FROM pos_orders WHERE terminal_id=? AND seq=?').get(t.id, o.seq)) throw conflict(`Receipt number ${t.letter}${o.seq} is already used on this till`);
  if (o.status !== 'PAID' && !o.status_reason) throw bad('Write why the order was voided or refunded');
  if (o.status !== 'PAID' && o.status_at) sameDayOnly(o.status, o.status_at, o.created_at);
  cashierOf(db, t, o.cashier_id);
  if (o.status_cashier_id) cashierOf(db, t, o.status_cashier_id);
  if (o.shift_uuid) {
    // the shift must be this cashier's, in this branch, and of the same kind (a training sale never lands on a real shift)
    const sh = db.prepare('SELECT branch_id, cashier_id, training FROM pos_shifts WHERE uuid=?').get(o.shift_uuid);
    if (!sh) throw bad('Unknown shift: send the shift before its orders');
    if (sh.branch_id !== t.branch_id || sh.cashier_id !== o.cashier_id || sh.training !== kindOf(t, o)) throw bad('This order does not belong to that shift');
  }
  if (o.discount_id) {
    const d = db.prepare('SELECT * FROM pos_discounts WHERE id=?').get(o.discount_id);
    if (!d) throw bad('Unknown discount');
    checkDiscount(d, o, t);
    if (!o.discount_name) o.discount_name = d.name_en;
  }
  const orderNo = `${t.letter}${o.seq}`;
  const id = Number(db.prepare(`INSERT INTO pos_orders (uuid, terminal_id, branch_id, shift_uuid, seq, order_no, order_type, status, training, created_at, created_by, cashier_id, status_cashier_id,
      customer_name, customer_phone, note, subtotal_h, discount_h, total_h, vat_h, status_at, status_by, status_reason, received_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
    .run(o.uuid, t.id, t.branch_id, o.shift_uuid, o.seq, orderNo, o.order_type, o.status, kindOf(t, o), o.created_at, user.id, o.cashier_id, o.status_cashier_id,
      o.customer_name, o.customer_phone, o.note, o.subtotal_h, o.discount_h, o.total_h, o.vat_h,
      o.status === 'PAID' ? null : (o.status_at || o.created_at), o.status === 'PAID' ? null : user.id, o.status_reason, now()).lastInsertRowid);
  if (o.discount_id) db.prepare('UPDATE pos_orders SET discount_id=?, discount_name=? WHERE id=?').run(o.discount_id, o.discount_name, id);
  const insL = db.prepare(`INSERT INTO pos_order_lines (order_id, seq, menu_item_id, price_id, name_en, name_ar, size, qty, unit_price_h, addons, total_h) VALUES (?,?,?,?,?,?,?,?,?,?,?)`);
  for (const l of o.lines) insL.run(id, l.seq, l.menu_item_id, l.price_id, l.name_en, l.name_ar, l.size, l.qty, l.unit_price_h, l.addons, l.total_h);
  const insP = db.prepare('INSERT INTO pos_payments (order_id, seq, method, brand, amount_h, reference) VALUES (?,?,?,?,?,?)');
  for (const p of o.payments) insP.run(id, p.seq, p.method, p.brand, p.amount_h, p.reference);
  if (o.buyer) {
    db.prepare('UPDATE pos_orders SET buyer=? WHERE id=?').run(TX.buyerFrom(o.buyer, Z.settings(db).env), id);
    TX.due(db, id);
  }
  return 'added';
}

function checkShift(s) {
  if (!s || typeof s !== 'object') throw bad('Invalid shift');
  const uuid = String(s.uuid || '');
  if (!UUID.test(uuid)) throw bad('Invalid shift id');
  const openedAt = isoTime(s.opened_at, 'shift start');
  const closedAt = s.closed_at ? isoTime(s.closed_at, 'shift end') : null;
  if (closedAt && closedAt < openedAt) throw bad('The shift ends before it starts');
  const cashierId = int(s.cashier_id, 'cashier', 1, 1e12);
  const closedCashierId = closedAt ? int(s.closed_cashier_id, 'cashier who closed the shift', 1, 1e12) : null;
  return { uuid: uuid.toLowerCase(), cashier_id: cashierId, closed_cashier_id: closedCashierId, opened_at: openedAt, opening_cash_h: int(s.opening_cash_h ?? 0, 'opening cash', 0, MAX_AMOUNT_H), closed_at: closedAt,
    cash_counted_h: closedAt ? int(s.cash_counted_h, 'cash counted', 0, MAX_AMOUNT_H) : null, note: text(s.note, 500), training: flag(s.training) };
}

function saveShift(db, user, t, s) {
  const have = db.prepare('SELECT * FROM pos_shifts WHERE uuid=?').get(s.uuid);
  if (have) {
    if (have.branch_id !== t.branch_id) throw conflict('This shift belongs to another branch');
    if (have.closed_at || !s.closed_at) return 'duplicate';
    if (s.closed_cashier_id !== have.cashier_id) throw new AppError(403, 'Only the cashier who opened this shift can close it');
    if (have.training !== kindOf(t, s)) throw conflict('Close a training shift in training mode, and a real shift out of it');
    if (s.closed_at < have.opened_at) throw bad('The shift ends before it starts');
    db.prepare('UPDATE pos_shifts SET closed_at=?, closed_by=?, closed_cashier_id=?, cash_counted_h=?, note=? WHERE id=?').run(s.closed_at, user.id, s.closed_cashier_id, s.cash_counted_h, s.note, have.id);
    return 'updated';
  }
  cashierOf(db, t, s.cashier_id);
  if (s.closed_at && s.closed_cashier_id !== s.cashier_id) throw new AppError(403, 'Only the cashier who opened this shift can close it');
  if (db.prepare('SELECT 1 FROM pos_shifts WHERE branch_id=? AND cashier_id=? AND training=? AND closed_at IS NULL').get(t.branch_id, s.cashier_id, kindOf(t, s)) && !s.closed_at)
    throw conflict('This cashier already has an open shift in this branch');
  db.prepare(`INSERT INTO pos_shifts (uuid, terminal_id, branch_id, cashier_id, training, closed_cashier_id, opened_by, opened_at, opening_cash_h, closed_by, closed_at, cash_counted_h, note, received_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(s.uuid, t.id, t.branch_id, s.cashier_id, kindOf(t, s), s.closed_cashier_id, user.id, s.opened_at, s.opening_cash_h, s.closed_at ? user.id : null, s.closed_at, s.cash_counted_h, s.note, now());
  return 'added';
}

// ───────────────────────── refunds (stage 6) ─────────────────────────
// Any cashier may give back the whole sale or chosen items (and quantities), on the same business day as the sale; older
// sales go to the office. The money goes back the way it was paid. A refund is its own record (and its own ZATCA credit
// note on the till); the sale stays PAID, and a sale with refunds can no longer be voided.

/** The business day of a moment: it runs from 04:00 to 04:00 Riyadh time (LazyWait's cut-off), i.e. from 01:00 UTC. */
const businessDay = (iso) => new Date(Date.parse(iso) - 3600e3).toISOString().slice(0, 10);
/** The money for items worth `gross` (prices, VAT included) of a sale: the same share of the sale's discount comes off.
 *  Worked out on the running sum of everything given back so far, so refunds in parts add up exactly to the sale's total. */
const refundShare = (gross, subtotal, total) => (gross >= subtotal ? total : subtotal > 0 ? Math.round((gross * total) / subtotal) : 0);

function checkRefund(r) {
  if (!r || typeof r !== 'object') throw bad('Invalid refund');
  const uuid = String(r.uuid || ''), orderUuid = String(r.order_uuid || '');
  if (!UUID.test(uuid)) throw bad('Invalid refund id');
  if (!UUID.test(orderUuid)) throw bad('Invalid sale id');
  const number = text(r.number, 40);
  if (!number) throw bad('Invalid refund number');
  const reason = text(r.reason, 300);
  if (!reason) throw bad('Write why the money is given back');
  if (r.shift_uuid != null && !UUID.test(String(r.shift_uuid))) throw bad('Invalid shift id');
  if (!Array.isArray(r.lines) || !r.lines.length || r.lines.length > 200) throw bad('A refund needs 1 to 200 lines');
  const seen = new Set();
  const lines = r.lines.map((l, i) => {
    const seq = int(l?.line_seq, `line of refund line ${i + 1}`, 1, 200);
    if (seen.has(seq)) throw bad(`Line ${seq} is in the refund twice`);
    seen.add(seq);
    return { line_seq: seq, qty: int(l?.qty, `quantity on refund line ${i + 1}`, 1, 999) };
  });
  if (!Array.isArray(r.payments) || r.payments.length > METHODS.length) throw bad('Invalid refund payments');
  const methods = new Set();
  const payments = r.payments.map((p, i) => {
    if (!METHODS.includes(p?.method) || methods.has(p.method)) throw bad(`Invalid payment method on refund payment ${i + 1}`);
    methods.add(p.method);
    return { method: p.method, amount_h: int(p.amount_h, `amount of refund payment ${i + 1}`, 1, MAX_AMOUNT_H) };
  });
  return { uuid: uuid.toLowerCase(), order_uuid: orderUuid.toLowerCase(), number, reason, cashier_id: int(r.cashier_id, 'cashier', 1, 1e12),
    shift_uuid: r.shift_uuid ? String(r.shift_uuid).toLowerCase() : null, created_at: isoTime(r.created_at, 'refund time'),
    amount_h: int(r.amount_h, 'refund amount', 0, MAX_AMOUNT_H), vat_h: int(r.vat_h, 'refund VAT', 0, MAX_AMOUNT_H), lines, payments, training: flag(r.training) };
}

function saveRefund(db, user, t, r) {
  lockSale(db, r.order_uuid); // before reading what was already given back, so two tills cannot both give the same items back
  const have = db.prepare('SELECT terminal_id FROM pos_refunds WHERE uuid=?').get(r.uuid);
  if (have) { if (have.terminal_id !== t.id) throw conflict('This refund belongs to another till'); return 'duplicate'; }
  const o = db.prepare('SELECT * FROM pos_orders WHERE uuid=?').get(r.order_uuid);
  if (!o) throw bad('Unknown sale: send the sale before its refund');
  if (o.branch_id !== t.branch_id) throw conflict('This sale belongs to another branch');
  if (o.training !== kindOf(t, r)) throw conflict('Refund a training sale in training mode, and a real sale out of it');
  if (o.status !== 'PAID') throw conflict(`This sale is ${o.status.toLowerCase()} and cannot be refunded`);
  if (r.created_at < o.created_at) throw bad('The refund is before the sale');
  if (Date.parse(r.created_at) > Date.now() + 15 * 60e3) throw bad('The refund time is in the future');
  if (businessDay(r.created_at) !== businessDay(o.created_at)) throw bad('The till refunds only sales of the same business day: ask the office');
  cashierOf(db, t, r.cashier_id);
  if (r.shift_uuid) {
    const sh = db.prepare('SELECT branch_id, cashier_id, training FROM pos_shifts WHERE uuid=?').get(r.shift_uuid);
    if (!sh) throw bad('Unknown shift: send the shift before its refunds');
    if (sh.branch_id !== t.branch_id || sh.cashier_id !== r.cashier_id || sh.training !== kindOf(t, r)) throw bad('This refund does not belong to that shift');
  }
  const lines = db.prepare('SELECT id, seq, qty, total_h FROM pos_order_lines WHERE order_id=?').all(o.id);
  const back = new Map(db.prepare(`SELECT rl.order_line_id id, SUM(rl.qty) q FROM pos_refund_lines rl JOIN pos_refunds f ON f.id=rl.refund_id
      WHERE f.order_id=? GROUP BY rl.order_line_id`).all(o.id).map((x) => [x.id, Number(x.q)]));
  const unit = (l) => l.total_h / l.qty; // a line's total is qty x (price + add-ons), so this is a whole number of halalas
  const before = lines.reduce((s, l) => s + (back.get(l.id) || 0) * unit(l), 0);
  let gross = 0;
  const rows = r.lines.map((x) => {
    const l = lines.find((y) => y.seq === x.line_seq);
    if (!l) throw bad(`The sale has no line ${x.line_seq}`);
    const left = l.qty - (back.get(l.id) || 0);
    if (x.qty > left) throw bad(left ? `Only ${left} of line ${x.line_seq} can still be given back` : `Line ${x.line_seq} has already been given back`);
    gross += x.qty * unit(l);
    return { order_line_id: l.id, qty: x.qty };
  });
  const amount = refundShare(before + gross, o.subtotal_h, o.total_h) - refundShare(before, o.subtotal_h, o.total_h);
  if (r.amount_h !== amount) throw bad('The refund amount does not match the items given back');
  if (r.vat_h !== vatOf(amount)) throw bad('The VAT is not 15% of the refund');
  // the money goes back the way it was paid: never more of a kind than the sale took of it, less what earlier refunds gave back
  const paid = Object.fromEntries(db.prepare('SELECT method, SUM(amount_h) h FROM pos_payments WHERE order_id=? GROUP BY method').all(o.id).map((x) => [x.method, Number(x.h)]));
  const given = Object.fromEntries(db.prepare(`SELECT p.method, SUM(p.amount_h) h FROM pos_refund_payments p JOIN pos_refunds f ON f.id=p.refund_id WHERE f.order_id=? GROUP BY p.method`)
    .all(o.id).map((x) => [x.method, Number(x.h)]));
  for (const p of r.payments) {
    if (!paid[p.method]) throw bad(`This sale was not paid by ${p.method.toLowerCase()}: give the money back the way it was paid`);
    if (p.amount_h > paid[p.method] - (given[p.method] || 0)) throw bad(`More ${p.method.toLowerCase()} would go back than the sale took`);
  }
  if (r.payments.reduce((s, p) => s + p.amount_h, 0) !== amount) throw bad('The money given back does not add up to the refund');
  const id = Number(db.prepare(`INSERT INTO pos_refunds (uuid, order_id, terminal_id, branch_id, shift_uuid, number, cashier_id, training, created_at, reason, gross_h, amount_h, vat_h, created_by, received_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
    .run(r.uuid, o.id, t.id, t.branch_id, r.shift_uuid, r.number, r.cashier_id, kindOf(t, r), r.created_at, r.reason, gross, amount, r.vat_h, user.id, now()).lastInsertRowid);
  const insL = db.prepare('INSERT INTO pos_refund_lines (refund_id, order_line_id, qty) VALUES (?,?,?)');
  for (const x of rows) insL.run(id, x.order_line_id, x.qty);
  const insP = db.prepare('INSERT INTO pos_refund_payments (refund_id, method, amount_h) VALUES (?,?,?)');
  for (const p of r.payments) insP.run(id, p.method, p.amount_h);
  TX.due(db, o.id, id);
  audit(db, user, 'POS_REFUND', 'pos_order', o.id, `${o.order_no} refund ${r.number}: ${(amount / 100).toFixed(2)} SAR, ${r.reason}`);
  return 'added';
}

/** A batch from an iPad: shifts first, then orders. Each item is kept or refused on its own; the answer says which. */
function sync(db, user, req, body = {}) {
  const t = terminalOf(db, user, req);
  const shifts = Array.isArray(body.shifts) ? body.shifts : [];
  const orders = Array.isArray(body.orders) ? body.orders : [];
  const invoices = Array.isArray(body.invoices) ? body.invoices : []; // signed ZATCA invoices and credit notes (stage 4)
  const refunds = Array.isArray(body.refunds) ? body.refunds : []; // stage 6
  if (shifts.length + orders.length + refunds.length + invoices.length > MAX_BATCH) throw bad(`Send at most ${MAX_BATCH} shifts and orders at a time`);
  const accepted = [], rejected = [];
  const one = (kind, raw, check, save) => {
    const id = raw && typeof raw === 'object' ? String(raw.uuid || '') : '';
    try {
      const v = check(raw);
      const result = db.tx(() => save(db, user, t, v));
      accepted.push({ kind, uuid: v.uuid, result });
    } catch (e) {
      if (!(e instanceof AppError)) throw e;
      rejected.push({ kind, uuid: id, error: e.message });
    }
  };
  for (const s of shifts) one('shift', s, checkShift, saveShift);
  for (const o of orders) one('order', o, checkOrder, saveOrder);
  for (const r of refunds) one('refund', r, checkRefund, saveRefund);
  for (const i of invoices) one('invoice', i, (x) => x, Z.saveInvoice);
  const last = db.prepare('SELECT MAX(seq) m FROM pos_orders WHERE terminal_id=?').get(t.id).m || 0;
  return { accepted, rejected, last_seq: last };
}

// ───────────────────────── the screens on the website ─────────────────────────
function riyadhDay(iso) { return new Date(Date.parse(iso) + 3 * 3600e3).toISOString().slice(0, 10); }

/** Sales of a period (Riyadh days), by till: orders, totals by payment method, and the order list. */
function sales(db, user, q = {}) {
  seeOnly(user);
  const to = q.to ? S.reqDate(q.to, 'to') : S.today();
  const from = q.from ? S.reqDate(q.from, 'from') : to;
  if (from > to) throw bad('The period ends before it starts');
  // Riyadh day D runs from D 00:00 +03:00, i.e. the day before at 21:00 UTC
  const start = new Date(Date.parse(`${from}T00:00:00+03:00`)).toISOString();
  const end = new Date(Date.parse(`${S.addDays(to, 1)}T00:00:00+03:00`)).toISOString();
  const args = [start, end];
  let where = `o.created_at >= ? AND o.created_at < ? AND o.training=${q.training === '1' ? 1 : 0}`;
  if (q.branch_id) { where += ' AND o.branch_id=?'; args.push(Number(q.branch_id)); }
  const orders = db.prepare(`SELECT o.*, t.name AS till_name, b.branch_name, c.name AS cashier FROM pos_orders o JOIN pos_terminals t ON t.id=o.terminal_id
      JOIN branches b ON b.id=o.branch_id LEFT JOIN pos_cashiers c ON c.id=o.cashier_id WHERE ${where} ORDER BY o.created_at DESC LIMIT 1000`).all(...args);
  const pays = db.prepare(`SELECT p.method, SUM(p.amount_h) h FROM pos_payments p JOIN pos_orders o ON o.id=p.order_id WHERE ${where} AND o.status='PAID' GROUP BY p.method`).all(...args);
  // totals over every order of the period, not only the 1,000 listed
  const sum = db.prepare(`SELECT COUNT(CASE WHEN o.status='PAID' THEN 1 END) n, COALESCE(SUM(CASE WHEN o.status='PAID' THEN o.total_h END),0) total_h,
      COALESCE(SUM(CASE WHEN o.status='PAID' THEN o.vat_h END),0) vat_h, COALESCE(SUM(CASE WHEN o.status='PAID' THEN o.discount_h END),0) discount_h,
      COUNT(CASE WHEN o.status<>'PAID' THEN 1 END) voided FROM pos_orders o WHERE ${where}`).get(...args);
  const totals = { orders: Number(sum.n), total_h: Number(sum.total_h), vat_h: Number(sum.vat_h), discount_h: Number(sum.discount_h), voided: Number(sum.voided),
    by_method: Object.fromEntries(METHODS.map((m) => [m, Number(pays.find((p) => p.method === m)?.h || 0)])) };
  const branches = db.prepare('SELECT DISTINCT b.id, b.branch_name FROM pos_terminals t JOIN branches b ON b.id=t.branch_id ORDER BY b.branch_name').all();
  return { from, to, training: q.training === '1', totals, branches, orders: orders.map((o) => ({ id: o.id, order_no: o.order_no, branch_name: o.branch_name, till_name: o.till_name, order_type: o.order_type,
    status: o.status, created_at: o.created_at, day: riyadhDay(o.created_at), cashier: o.cashier, total_h: o.total_h, vat_h: o.vat_h, discount_h: o.discount_h })) };
}

function orderDetail(db, user, id) {
  seeOnly(user);
  const o = db.prepare(`SELECT o.*, t.name AS till_name, b.branch_name, c.name AS cashier, s.name AS status_by_name FROM pos_orders o JOIN pos_terminals t ON t.id=o.terminal_id
      JOIN branches b ON b.id=o.branch_id LEFT JOIN pos_cashiers c ON c.id=o.cashier_id LEFT JOIN pos_cashiers s ON s.id=o.status_cashier_id WHERE o.id=?`).get(Number(id));
  if (!o) throw notFound('Order not found');
  const lines = db.prepare('SELECT * FROM pos_order_lines WHERE order_id=? ORDER BY seq').all(o.id)
    .map((l) => ({ ...l, addons: l.addons ? JSON.parse(l.addons) : [] }));
  const payments = db.prepare('SELECT method, brand, amount_h, reference FROM pos_payments WHERE order_id=? ORDER BY seq').all(o.id);
  const refunds = db.prepare(`SELECT f.id, f.number, f.created_at, f.reason, f.amount_h, f.vat_h, c.name AS cashier FROM pos_refunds f LEFT JOIN pos_cashiers c ON c.id=f.cashier_id
      WHERE f.order_id=? ORDER BY f.created_at`).all(o.id).map((f) => ({ ...f,
    lines: db.prepare('SELECT l.seq AS line_seq, l.name_en, l.name_ar, rl.qty FROM pos_refund_lines rl JOIN pos_order_lines l ON l.id=rl.order_line_id WHERE rl.refund_id=? ORDER BY l.seq').all(f.id),
    payments: db.prepare('SELECT method, amount_h FROM pos_refund_payments WHERE refund_id=? ORDER BY method').all(f.id) }));
  return { order: { ...o, buyer: undefined }, lines, payments, refunds, tax: TX.forSale(db, o) };
}

/** Shifts of a period with the cash expected (opening cash + cash taken on paid orders) against what was counted. */
function shifts(db, user, q = {}) {
  seeOnly(user);
  const to = q.to ? S.reqDate(q.to, 'to') : S.today();
  const from = q.from ? S.reqDate(q.from, 'from') : S.addDays(to, -6);
  if (from > to) throw bad('The period ends before it starts');
  const start = new Date(Date.parse(`${from}T00:00:00+03:00`)).toISOString();
  const end = new Date(Date.parse(`${S.addDays(to, 1)}T00:00:00+03:00`)).toISOString();
  const rows = db.prepare(`SELECT s.*, t.name AS till_name, t.letter, b.branch_name, uo.name AS opened_name, uc.name AS closed_name,
      (SELECT COALESCE(SUM(p.amount_h),0) FROM pos_payments p JOIN pos_orders o ON o.id=p.order_id WHERE o.shift_uuid=s.uuid AND o.branch_id=s.branch_id AND o.training=s.training AND o.status='PAID' AND p.method='CASH') cash_h,
      (SELECT COUNT(*) FROM pos_orders o WHERE o.shift_uuid=s.uuid AND o.branch_id=s.branch_id AND o.training=s.training AND o.status='PAID') orders,
      (SELECT COALESCE(SUM(p.amount_h),0) FROM pos_refund_payments p JOIN pos_refunds f ON f.id=p.refund_id WHERE f.shift_uuid=s.uuid AND f.branch_id=s.branch_id AND p.method='CASH') cash_back_h
    FROM pos_shifts s JOIN pos_terminals t ON t.id=s.terminal_id JOIN branches b ON b.id=s.branch_id
    LEFT JOIN pos_cashiers uo ON uo.id=s.cashier_id LEFT JOIN pos_cashiers uc ON uc.id=s.closed_cashier_id
    WHERE s.opened_at >= ? AND s.opened_at < ? AND s.training=? ORDER BY s.opened_at DESC`).all(start, end, q.training === '1' ? 1 : 0);
  return { from, to, training: q.training === '1', shifts: rows.map((s) => {
    const expected = Number(s.opening_cash_h) + Number(s.cash_h) - Number(s.cash_back_h); // cash refunds came out of this shift's drawer
    return { id: s.id, branch_id: s.branch_id, branch_name: s.branch_name, till_name: s.till_name, letter: s.letter, opened_at: s.opened_at, closed_at: s.closed_at,
      opened_by: s.opened_name, closed_by: s.closed_name, orders: s.orders, opening_cash_h: s.opening_cash_h, cash_sales_h: Number(s.cash_h), cash_refunds_h: Number(s.cash_back_h), cash_expected_h: expected,
      cash_counted_h: s.cash_counted_h, diff_h: s.closed_at && s.cash_counted_h != null ? s.cash_counted_h - expected : null, note: s.note };
  }) };
}

module.exports = { terminalOf, listTerminals, createTerminal, newPairCode, setTerminalActive, listCashiers, createCashier, newCashierPin, setCashierActive, pair, bootstrap, menu, sync, sales, orderDetail, shifts,
  internal: { checkOrder, checkRefund, vatOf, businessDay, refundShare, newCode, pinHash, weakPin, ORDER_TYPES } };
