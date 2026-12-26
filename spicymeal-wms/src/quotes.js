'use strict';
// Quotation requests: which supplier sells each item and on which WhatsApp number, a request for a price
// that goes out when the warehouse or factory manager presses Send, what the supplier answered, and the
// price that then fills a purchase order. Sending and replies on WhatsApp are in src/whatsapp.js; until the
// company's WhatsApp is connected, the manager sends the same text from their own phone (a wa.me link).
const S = require('./services');

const { bad, notFound, conflict, id, qty, money, audit, whOf, AppError } = S;
const MGR = 'WAREHOUSE_MANAGER', ADM = 'ADMIN';
const STATUSES = ['OPEN', 'QUOTED', 'ORDERED', 'CLOSED'];
const REPEAT_HOURS = 24;       // asking the same supplier for the same item again within a day needs a second yes
const REPLY_HOURS = 24;        // WhatsApp only allows a free answer within a day of the supplier's last message
const MAX_ITEMS_TEXT = 700;    // the item list goes in one slot of the WhatsApp template
const text = (v, max) => (v === undefined || v === null ? null : String(v).trim().slice(0, max) || null);
const mgrOnly = (u) => { if (u.role !== MGR) throw new AppError(403, 'Only the warehouse or factory manager can do this'); };
const canSee = (u) => { if (![MGR, ADM].includes(u.role)) throw new AppError(403, 'You do not have access to this'); };
const WA = () => require('./whatsapp');
const N = () => require('./notify');
const phoneOf = (v) => N().internal.normPhone(v);
// The number a supplier is asked on: its WhatsApp number, or else the Saudi mobile Accounts saved for it (05…),
// since a Saudi mobile is almost always on WhatsApp. A landline or a foreign number is not assumed to be.
const mobileOf = (phone) => { try { const d = phoneOf(phone); return d && /^9665\d{8}$/.test(d) ? d : null; } catch { return null; } };
const waOf = (s) => s.whatsapp || mobileOf(s.phone);

// ───────────────────────── who sells what ─────────────────────────
function listItemSuppliers(db, user) {
  canSee(user);
  const mine = user.role === MGR;
  const items = db.prepare(`SELECT i.id, i.item_code, i.item_name, i.item_name_ar, i.unit, i.category, i.orderable, w.code AS source_code, w.name AS source_name,
      (SELECT s.supplier_name FROM supplier_receipt_items ri JOIN supplier_receipts r ON r.id=ri.receipt_id AND r.cancelled_at IS NULL JOIN suppliers s ON s.id=r.supplier_id
        WHERE ri.item_id=i.id ORDER BY r.received_date DESC, r.id DESC LIMIT 1) AS last_bought_from
    FROM items i JOIN warehouses w ON w.id=i.warehouse_id WHERE i.active=1 ${mine ? 'AND i.warehouse_id=?' : ''} ORDER BY i.warehouse_id, i.sort_order`).all(...(mine ? [whOf(user)] : []));
  const links = db.prepare(`SELECT l.item_id, l.supplier_id, l.position, s.supplier_name, s.whatsapp, s.phone, s.contact_name FROM item_suppliers l JOIN suppliers s ON s.id=l.supplier_id
    WHERE s.active=1 ORDER BY l.item_id, l.position, l.supplier_id`).all();
  const by = new Map(items.map((i) => [i.id, i]));
  for (const i of items) i.suppliers = [];
  for (const l of links) by.get(l.item_id)?.suppliers.push({ supplier_id: l.supplier_id, supplier_name: l.supplier_name, whatsapp: waOf(l), contact_name: l.contact_name });
  const suppliers = db.prepare(`SELECT s.id, s.supplier_name, s.contact_name, s.whatsapp, s.phone, (SELECT COUNT(*) FROM item_suppliers l WHERE l.supplier_id=s.id) AS items
    FROM suppliers s WHERE s.active=1 ORDER BY s.supplier_name`).all().map((s) => ({ ...s, whatsapp: waOf(s) }));
  return { items, suppliers, scores: require('./supplierscore').scoreMap(db, user) };
}

// Finds the supplier by name, or adds it, and keeps the number and contact person when they are given.
function supplierByName(db, user, { supplier_name, whatsapp, contact_name }) {
  const name = String(supplier_name || '').trim().replace(/\s+/g, ' ').slice(0, 120);
  if (!name) throw bad('Supplier name is required');
  let s = db.prepare('SELECT id, active FROM suppliers WHERE supplier_name=?').get(name);
  if (s && !s.active) throw bad(`${name} is switched off as a supplier. Accounts can switch it on again.`);
  if (!s) {
    s = { id: Number(db.prepare('INSERT INTO suppliers (supplier_name) VALUES (?)').run(name).lastInsertRowid) };
    audit(db, user, 'SUPPLIER_ADDED', 'supplier', s.id, `Supplier ${name} added`);
  }
  setContact(db, user, s.id, { whatsapp: text(whatsapp, 40) ?? undefined, contact_name: text(contact_name, 120) ?? undefined });
  return s.id;
}
// undefined leaves a field as it is; an empty value clears it
function setContact(db, user, supplierId, { whatsapp, contact_name }) {
  const before = db.prepare('SELECT supplier_name, whatsapp, contact_name FROM suppliers WHERE id=?').get(supplierId);
  if (!before) throw notFound('Supplier not found');
  const next = { whatsapp: whatsapp === undefined ? before.whatsapp : phoneOf(whatsapp), contact_name: contact_name === undefined ? before.contact_name : text(contact_name, 120) };
  if (next.whatsapp === before.whatsapp && next.contact_name === before.contact_name) return;
  db.prepare('UPDATE suppliers SET whatsapp=?, contact_name=? WHERE id=?').run(next.whatsapp, next.contact_name, supplierId);
  audit(db, user, 'SUPPLIER_CONTACT', 'supplier', supplierId, `Supplier ${before.supplier_name}: ${[next.whatsapp !== before.whatsapp ? `WhatsApp ${before.whatsapp || 'none'} → ${next.whatsapp || 'none'}` : '', next.contact_name !== before.contact_name ? 'contact person' : ''].filter(Boolean).join(', ')}`);
}
function saveSupplierContact(db, user, supplierId, body) {
  canSee(user);
  return db.tx(() => { setContact(db, user, id(supplierId, 'supplier'), { whatsapp: body.whatsapp ?? '', contact_name: body.contact_name ?? '' }); return listItemSuppliers(db, user); });
}

function ownItem(db, user, itemId) {
  const it = db.prepare('SELECT id, item_code, item_name, warehouse_id, active FROM items WHERE id=?').get(id(itemId, 'item'));
  if (!it || !it.active || (user.role === MGR && it.warehouse_id !== whOf(user))) throw bad('Unknown or inactive item');
  return it;
}
// The whole list for one item, the first one being the usual supplier.
function setItemSuppliers(db, user, itemId, { suppliers }) {
  canSee(user);
  const list = S.arr(suppliers, 'suppliers');
  if (list.length > 10) throw bad('At most 10 suppliers for one item');
  return db.tx(() => {
    const it = ownItem(db, user, itemId);
    const names = () => db.prepare('SELECT s.supplier_name FROM item_suppliers l JOIN suppliers s ON s.id=l.supplier_id WHERE l.item_id=? ORDER BY l.position, l.supplier_id').all(it.id).map((r) => r.supplier_name).join(', ');
    const before = names();
    const ids = [...new Set(list.map((s) => supplierByName(db, user, s)))];
    // a switched-off supplier is not shown on the screen, so its link is kept (after the others) for when it is switched on again
    const hidden = db.prepare('SELECT l.supplier_id FROM item_suppliers l JOIN suppliers s ON s.id=l.supplier_id WHERE l.item_id=? AND s.active=0 ORDER BY l.position, l.supplier_id').all(it.id).map((r) => r.supplier_id);
    db.prepare('DELETE FROM item_suppliers WHERE item_id=?').run(it.id);
    [...ids, ...hidden].forEach((sid, i) => link(db, user, it.id, sid, i));
    const after = names();
    if (before !== after) audit(db, user, 'ITEM_SUPPLIERS', 'item', it.id, `${it.item_code} suppliers: ${before || 'none'} → ${after || 'none'}`);
    return listItemSuppliers(db, user);
  });
}
const link = (db, user, itemId, sid, position) => db.prepare('INSERT INTO item_suppliers (item_id, supplier_id, position, created_by, created_at) VALUES (?,?,?,?,?)').run(itemId, sid, position, user.id, S.now());
// Adds a supplier after the ones the item already has. False when it was there.
function addLink(db, user, itemId, sid) {
  if (db.prepare('SELECT 1 FROM item_suppliers WHERE item_id=? AND supplier_id=?').get(itemId, sid)) return false;
  link(db, user, itemId, sid, db.prepare('SELECT COALESCE(MAX(position)+1, 0) n FROM item_suppliers WHERE item_id=?').get(itemId).n);
  return true;
}
// Rows from an Excel file: one per item and supplier. Rows with a mistake are reported and skipped; nothing is removed.
function importItemSuppliers(db, user, { rows }) {
  canSee(user);
  const list = S.arr(rows, 'rows');
  if (list.length > 3000) throw bad('At most 3,000 rows at a time');
  const out = { added: 0, unchanged: 0, problems: [] };
  db.tx(() => {
    const byCode = new Map(db.prepare('SELECT id, item_code FROM items WHERE active=1').all().map((i) => [i.item_code.toUpperCase(), i.id]));
    list.forEach((r, i) => {
      if (!text(r?.supplier_name, 120)) return; // an item left blank
      try {
        const itemId = byCode.get(String(r.item_code || '').trim().toUpperCase());
        if (!itemId) throw bad('Unknown item code');
        ownItem(db, user, itemId);
        phoneOf(r.whatsapp); // checked first, so a wrong number does not leave half a row
        if (addLink(db, user, itemId, supplierByName(db, user, r))) out.added += 1; else out.unchanged += 1;
      } catch (e) {
        if (!(e instanceof AppError)) throw e;
        out.problems.push({ row: Number(r.row) || i + 1, item_code: String(r.item_code || '').slice(0, 40), error: e.message });
      }
    });
    if (out.added) audit(db, user, 'ITEM_SUPPLIERS', 'item', null, `Item suppliers from a file: ${out.added} added`);
  });
  return out;
}
// Items without a supplier get the one they were last bought from.
function linkFromHistory(db, user) {
  canSee(user);
  return db.tx(() => {
    let n = 0;
    for (const i of listItemSuppliers(db, user).items) {
      if (i.suppliers.length || !i.last_bought_from) continue;
      const s = db.prepare('SELECT id FROM suppliers WHERE supplier_name=? AND active=1').get(i.last_bought_from);
      if (s && addLink(db, user, i.id, s.id)) n += 1;
    }
    if (n) audit(db, user, 'ITEM_SUPPLIERS', 'item', null, `Item suppliers from past deliveries: ${n} added`);
    return { added: n };
  });
}

// ───────────────────────── the message ─────────────────────────
const SITE = { WH: { en: 'SpicyMeal Warehouse', ar: 'مستودع سبايسي ميل' }, FAC: { en: 'SpicyMeal Factory', ar: 'مصنع سبايسي ميل' } };
const UNIT_AR = { unit: 'وحدة', carton: 'كرتون', box: 'علبة', pack: 'عبوة', bag: 'كيس', bottle: 'زجاجة', can: 'علبة', roll: 'رول', piece: 'حبة', kg: 'كجم', liter: 'لتر' };
// The three slots of the WhatsApp template: who is asking, the items, the request number.
function messageParts(lang, source, number, lines, note) {
  const ar = lang === 'ar';
  const items = lines.map((l) => {
    const name = (ar && l.item_name_ar) || l.item_name, unit = ar ? UNIT_AR[String(l.unit).toLowerCase()] || l.unit : l.unit;
    return l.quantity ? `${name} (${l.quantity} ${unit})` : name;
  });
  if (note) items.push(`${ar ? 'ملاحظة' : 'Note'}: ${note}`);
  return [SITE[source.code]?.[lang] || (ar ? 'سبايسي ميل' : 'SpicyMeal'), items.join(ar ? '، ' : ', '), number];
}
function render(lang, [who, items, number]) {
  return lang === 'ar'
    ? `السلام عليكم، معكم ${who}.\nنحتاج عرض سعر بشكل عاجل للأصناف التالية: ${items}.\nيرجى الرد على هذه الرسالة بالسعر وموعد التوريد. رقم الطلب ${number}، وشكرًا لكم.`
    : `Hello, this is ${who}.\nWe urgently need a quotation for these items: ${items}.\nPlease reply to this message with your price and delivery time. Request number ${number}, thank you.`;
}

// ───────────────────────── asking ─────────────────────────
function nextNumber(db) {
  const y = S.today().slice(0, 4);
  const last = db.prepare('SELECT number FROM quote_requests WHERE number LIKE ? ORDER BY id DESC LIMIT 1').get(`RFQ-${y}-%`)?.number;
  return `RFQ-${y}-${String((last ? Number(last.split('-')[2]) : 0) + 1).padStart(4, '0')}`;
}
// One request per chosen supplier, holding only the items that supplier sells. Sent at once.
async function askSuppliers(db, user, { lines, supplier_ids, note, again }, opts = {}) {
  mgrOnly(user);
  const wh = whOf(user), clean = new Map();
  for (const l of S.arr(lines)) {
    const it = ownItem(db, user, l.item_id);
    if (clean.has(it.id)) throw bad('The same item is listed twice — combine it into one line');
    clean.set(it.id, qty(l.quantity) || null);
  }
  if (!clean.size) throw bad('Add at least one item');
  const sids = [...new Set(S.arr(supplier_ids, 'suppliers').map((x) => id(x, 'supplier')))];
  if (!sids.length) throw bad('Choose at least one supplier');
  const why = text(note, 200), itemIds = [...clean.keys()];
  const { lang } = WA().quoteSettings(db);
  const made = db.tx(() => {
    const source = db.prepare('SELECT id, code, name FROM warehouses WHERE id=?').get(wh);
    const items = new Map(db.prepare(`SELECT id, item_code, item_name, item_name_ar, unit FROM items WHERE id IN (${S.IN(itemIds)})`).all(...itemIds).map((i) => [i.id, i]));
    const plan = sids.map((sid) => {
      const s = db.prepare('SELECT id, supplier_name, whatsapp, phone FROM suppliers WHERE id=? AND active=1').get(sid);
      if (!s) throw bad('Unknown supplier');
      s.whatsapp = waOf(s);
      if (!s.whatsapp) throw bad(`Add a WhatsApp number for ${s.supplier_name} first`);
      const sells = new Set(db.prepare('SELECT item_id FROM item_suppliers WHERE supplier_id=?').all(sid).map((r) => r.item_id));
      const mine = itemIds.filter((i) => sells.has(i));
      if (!mine.length) throw bad(`${s.supplier_name} is not a supplier of any of these items`);
      return { s, items: mine };
    });
    const missed = itemIds.find((i) => !plan.some((p) => p.items.includes(i)));
    if (missed) throw bad(`None of the chosen suppliers sells ${items.get(missed).item_name}`);
    if (!again) {
      const since = new Date(Date.now() - REPEAT_HOURS * 3600e3).toISOString();
      const repeats = plan.flatMap((p) => db.prepare(`SELECT DISTINCT q.id, q.number FROM quote_requests q JOIN quote_request_items i ON i.quote_id=q.id
        WHERE q.supplier_id=? AND q.warehouse_id=? AND q.status IN ('OPEN','QUOTED') AND q.created_at>=? AND i.item_id IN (${S.IN(p.items)})`).all(p.s.id, wh, since, ...p.items).map((r) => ({ number: r.number, supplier_name: p.s.supplier_name })));
      if (repeats.length) throw new AppError(409, 'You already asked for some of these items today', { repeats });
    }
    return plan.map((p) => {
      const number = nextNumber(db), t = S.now();
      const rows = p.items.map((i) => ({ ...items.get(i), quantity: clean.get(i) }));
      const parts = messageParts(lang, source, number, rows, why);
      if (parts[1].length > MAX_ITEMS_TEXT) throw bad('This is too long for one WhatsApp message. Send fewer items at a time.');
      const qid = Number(db.prepare("INSERT INTO quote_requests (number, warehouse_id, supplier_id, status, note, created_by, created_at) VALUES (?,?,?,'OPEN',?,?,?)").run(number, wh, p.s.id, why, user.id, t).lastInsertRowid);
      const ins = db.prepare('INSERT INTO quote_request_items (quote_id, item_id, quantity) VALUES (?,?,?)');
      for (const r of rows) ins.run(qid, r.id, r.quantity);
      const auto = WA().quoteReady(db, source.code, opts.env);
      // next_try_at a little ahead: the every-minute job leaves it alone while this call is sending it
      const mid = Number(db.prepare('INSERT INTO quote_messages (quote_id, direction, status, phone, body, params, tries, next_try_at, user_id, created_at) VALUES (?,?,?,?,?,?,0,?,?,?)')
        .run(qid, 'OUT', auto ? 'QUEUED' : 'BY_HAND', p.s.whatsapp, render(lang, parts), JSON.stringify(parts), auto ? new Date(Date.now() + 120e3).toISOString() : null, user.id, t).lastInsertRowid);
      audit(db, user, 'QUOTE_REQUESTED', 'quote_request', qid, `${number} to ${p.s.supplier_name}: ${rows.length} item(s)`);
      return { qid, mid: auto ? mid : null };
    });
  });
  await WA().sendQuotes(db, { ...opts, ids: made.map((m) => m.mid).filter(Boolean) });
  return { requests: made.map((m) => getQuote(db, user, m.qid)) };
}

// ───────────────────────── reading ─────────────────────────
function listQuotes(db, user, { status } = {}) {
  canSee(user);
  const where = [], p = [];
  if (user.role === MGR) { where.push('q.warehouse_id=?'); p.push(whOf(user)); }
  if (status) { const st = String(status).split(',').filter((x) => STATUSES.includes(x)); if (!st.length) throw bad('Invalid status'); where.push(`q.status IN (${S.IN(st)})`); p.push(...st); }
  const rows = db.prepare(`SELECT q.id, q.number, q.status, q.created_at, q.quoted_at, q.po_id, s.supplier_name, w.code AS source_code, w.name AS source_name, u.name AS created_by_name,
      (SELECT m.status FROM quote_messages m WHERE m.quote_id=q.id AND m.direction='OUT' ORDER BY m.id LIMIT 1) AS send_status,
      (SELECT m.delivery FROM quote_messages m WHERE m.quote_id=q.id AND m.direction='OUT' ORDER BY m.id LIMIT 1) AS delivery,
      (SELECT COUNT(*) FROM quote_messages m WHERE m.quote_id=q.id AND m.direction='IN') AS replies
    FROM quote_requests q JOIN suppliers s ON s.id=q.supplier_id JOIN warehouses w ON w.id=q.warehouse_id JOIN users u ON u.id=q.created_by
    ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY q.id DESC LIMIT 300`).all(...p);
  if (rows.length) {
    const by = new Map(rows.map((r) => [r.id, Object.assign(r, { items: [] })]));
    for (const l of db.prepare(`SELECT x.quote_id, i.item_name FROM quote_request_items x JOIN items i ON i.id=x.item_id WHERE x.quote_id IN (${S.IN(rows)}) ORDER BY x.id`).all(...rows.map((r) => r.id))) by.get(l.quote_id).items.push(l.item_name);
  }
  return rows;
}
function getQuote(db, user, quoteId) {
  canSee(user);
  const q = db.prepare(`SELECT q.*, s.supplier_name, s.contact_name, s.whatsapp, s.phone, w.code AS source_code, w.name AS source_name, u.name AS created_by_name, po.number AS po_number
    FROM quote_requests q JOIN suppliers s ON s.id=q.supplier_id JOIN warehouses w ON w.id=q.warehouse_id JOIN users u ON u.id=q.created_by
    LEFT JOIN purchase_orders po ON po.id=q.po_id WHERE q.id=?`).get(id(quoteId, 'request'));
  if (!q || (user.role === MGR && q.warehouse_id !== whOf(user))) throw notFound('Quotation request not found');
  q.whatsapp = waOf(q); delete q.phone;
  q.lines = db.prepare(`SELECT x.item_id, i.item_code, i.item_name, i.item_name_ar, i.unit, x.quantity, x.unit_price_h,
      (SELECT ri.unit_cost_h FROM supplier_receipt_items ri JOIN supplier_receipts r ON r.id=ri.receipt_id AND r.cancelled_at IS NULL WHERE ri.item_id=x.item_id AND ri.unit_cost_h IS NOT NULL ORDER BY r.received_date DESC, r.id DESC LIMIT 1) AS last_price_h
    FROM quote_request_items x JOIN items i ON i.id=x.item_id WHERE x.quote_id=? ORDER BY x.id`).all(q.id);
  // what other suppliers quoted for the same item in the last 90 days, cheapest first
  const since = new Date(Date.now() - 90 * 864e5).toISOString();
  for (const l of q.lines) {
    l.others = db.prepare(`SELECT q.id, q.quoted_at, q.supplier_id, s.supplier_name, x.unit_price_h FROM quote_request_items x JOIN quote_requests q ON q.id=x.quote_id JOIN suppliers s ON s.id=q.supplier_id
      WHERE x.item_id=? AND x.unit_price_h IS NOT NULL AND q.supplier_id<>? AND q.quoted_at>=? ORDER BY x.unit_price_h, q.id DESC LIMIT 3`).all(l.item_id, q.supplier_id, since);
  }
  const scores = require('./supplierscore').scoreMap(db, user);   // a mark beside each supplier whose deliveries can be judged
  q.score = scores[q.supplier_id] ?? null;
  for (const l of q.lines) for (const o of l.others) o.score = scores[o.supplier_id] ?? null;
  q.messages = db.prepare(`SELECT m.id, m.direction, m.status, m.delivery, m.phone, m.body, m.last_error, m.media_mime, m.media_name, m.file_name, m.media_error, m.created_at, m.sent_at, u.name AS user_name
    FROM quote_messages m LEFT JOIN users u ON u.id=m.user_id WHERE m.quote_id=? ORDER BY m.id`).all(q.id).map(({ file_name, ...m }) => ({ ...m, has_file: !!file_name,
    link: m.direction === 'OUT' && ['BY_HAND', 'FAILED'].includes(m.status) ? `https://wa.me/${m.phone}?text=${encodeURIComponent(m.body)}` : null }));
  q.can_reply = WA().quoteReady(db, q.source_code) && !!lastIn(db, q.id);
  return q;
}
const lastIn = (db, qid) => db.prepare("SELECT id, phone FROM quote_messages WHERE quote_id=? AND direction='IN' AND created_at>=? ORDER BY id DESC LIMIT 1").get(qid, new Date(Date.now() - REPLY_HOURS * 3600e3).toISOString());
function getFile(db, user, messageId) {
  canSee(user);
  const m = db.prepare('SELECT quote_id, file_name, media_mime, media_name FROM quote_messages WHERE id=?').get(id(messageId, 'message'));
  if (!m || !m.file_name) throw notFound('File not found');
  getQuote(db, user, m.quote_id); // only the manager it belongs to, and the administrator
  const f = require('./filestore').readFile(db, m.file_name);
  if (!f) throw notFound('File not found');
  return { ...f, mime: m.media_mime, name: m.media_name || m.file_name };
}

// ───────────────────────── after asking ─────────────────────────
function mine(db, user, quoteId, states) {
  mgrOnly(user);
  const q = getQuote(db, user, quoteId);
  if (!states.includes(q.status)) throw conflict('This quotation request is already finished');
  return q;
}
// The manager sent the text from their own phone.
function markSent(db, user, quoteId) {
  return db.tx(() => {
    const q = mine(db, user, quoteId, ['OPEN', 'QUOTED']);
    const n = db.prepare("UPDATE quote_messages SET status='SENT_BY_HAND', sent_at=?, last_error=NULL WHERE quote_id=? AND direction='OUT' AND status IN ('BY_HAND','FAILED')").run(S.now(), q.id).changes;
    if (n) audit(db, user, 'QUOTE_SENT', 'quote_request', q.id, `${q.number} sent to ${q.supplier_name} from a phone`);
    return getQuote(db, user, q.id);
  });
}
async function reply(db, user, quoteId, body, opts = {}) {
  const q = mine(db, user, quoteId, ['OPEN', 'QUOTED', 'ORDERED']);
  const t = text(body.text, 1000), last = lastIn(db, q.id);
  if (!t) throw bad('Write a message');
  if (!WA().quoteReady(db, q.source_code, opts.env)) throw conflict('WhatsApp is not connected yet');
  if (!last) throw conflict('WhatsApp only allows an answer within 24 hours of the supplier’s last message');
  const mid = Number(db.prepare("INSERT INTO quote_messages (quote_id, direction, status, phone, body, tries, next_try_at, user_id, created_at) VALUES (?,'OUT','QUEUED',?,?,0,?,?,?)")
    .run(q.id, last.phone, t, new Date(Date.now() + 120e3).toISOString(), user.id, S.now()).lastInsertRowid);
  await WA().sendQuotes(db, { ...opts, ids: [mid] });
  return getQuote(db, user, q.id);
}
// The price the supplier gave, typed in by the manager from the reply.
function savePrices(db, user, quoteId, body) {
  return db.tx(() => {
    const q = mine(db, user, quoteId, ['OPEN', 'QUOTED']);
    const on = new Set(q.lines.map((l) => l.item_id)), prices = new Map();
    for (const l of S.arr(body.lines)) {
      const item = id(l.item_id, 'item');
      if (!on.has(item)) throw bad('That item is not on this request');
      prices.set(item, money(l.unit_price, 'unit price'));
    }
    if (![...prices.values()].some((v) => v !== null)) throw bad('Enter at least one price');
    const lead = body.lead_days === '' || body.lead_days == null ? null : qty(body.lead_days, 'delivery days');
    if (lead !== null && lead > 365) throw bad('Delivery days must be between 0 and 365');
    const until = body.valid_until ? S.reqDate(body.valid_until, 'valid until') : null;
    const up = db.prepare('UPDATE quote_request_items SET unit_price_h=? WHERE quote_id=? AND item_id=?');
    for (const [item, h] of prices) up.run(h, q.id, item);
    db.prepare("UPDATE quote_requests SET status='QUOTED', quoted_at=?, quoted_by=?, lead_days=?, valid_until=?, quote_note=? WHERE id=?").run(S.now(), user.id, lead, until, text(body.quote_note, 300), q.id);
    audit(db, user, 'QUOTE_PRICED', 'quote_request', q.id, `${q.number}: price from ${q.supplier_name} saved`);
    return getQuote(db, user, q.id);
  });
}
function closeQuote(db, user, quoteId, { reason } = {}) {
  return db.tx(() => {
    const q = mine(db, user, quoteId, ['OPEN', 'QUOTED']), why = text(reason, 300);
    db.prepare("UPDATE quote_requests SET status='CLOSED', closed_at=?, closed_by=?, close_reason=? WHERE id=?").run(S.now(), user.id, why, q.id);
    db.prepare("UPDATE quote_messages SET status='SKIPPED' WHERE quote_id=? AND status='QUEUED'").run(q.id);
    audit(db, user, 'QUOTE_CLOSED', 'quote_request', q.id, `${q.number} closed${why ? ': ' + why : ''}`);
    return getQuote(db, user, q.id);
  });
}
// Called while a purchase order made from a quotation is saved (same transaction).
function linkOrder(db, user, quoteId, po) {
  const q = mine(db, user, quoteId, ['OPEN', 'QUOTED', 'ORDERED']);
  if (q.supplier_id !== po.supplier_id) throw bad('The quotation is from another supplier. Keep its supplier, or start a new purchase order.');
  if (q.po_id && q.po_id !== po.id) throw conflict(`This quotation already has a purchase order (${q.po_number})`);
  db.prepare("UPDATE quote_requests SET status='ORDERED', po_id=? WHERE id=?").run(po.id, q.id);
  audit(db, user, 'QUOTE_ORDERED', 'quote_request', q.id, `${q.number} became ${po.number}`);
}

// ───────────────────────── a message from a supplier (called by the WhatsApp webhook) ─────────────────────────
// It joins the request it answers, or else the newest request sent to that number. False when the number was never asked.
function receive(db, { from, wamid, contextId, body, media }) {
  if (wamid && db.prepare("SELECT 1 FROM quote_messages WHERE wamid=? AND direction='IN'").get(wamid)) return true; // Meta may deliver twice
  const hit = (contextId && db.prepare("SELECT quote_id FROM quote_messages WHERE wamid=? AND phone=? AND direction='OUT'").get(contextId, from))
    || db.prepare("SELECT quote_id FROM quote_messages WHERE phone=? AND direction='OUT' ORDER BY id DESC LIMIT 1").get(from);
  if (!hit) return false;
  const q = db.prepare('SELECT id, number, warehouse_id, created_by FROM quote_requests WHERE id=?').get(hit.quote_id);
  db.prepare("INSERT INTO quote_messages (quote_id, direction, status, phone, body, wamid, media_id, media_mime, media_name, tries, created_at) VALUES (?,'IN','RECEIVED',?,?,?,?,?,?,0,?)")
    .run(q.id, from, String(body || '').slice(0, 4000), wamid || null, media?.id ?? null, media?.mime ?? null, media?.name ?? null, S.now());
  // like purchase orders, the notification names only the number, never the supplier or a price
  N().notify(db, [q.created_by, ...N().roleUsers(db, MGR, { warehouse_id: q.warehouse_id })], { kind: 'REQUEST_UPDATE', title: `A supplier answered ${q.number}`, body: 'Open it to read the answer and save the price.', link: `#/quotes/${q.id}` });
  return true;
}
const answersQuote = (db, contextId, from) => !!contextId && !!db.prepare("SELECT 1 FROM quote_messages WHERE wamid=? AND phone=? AND direction='OUT'").get(contextId, from);

module.exports = { listItemSuppliers, saveSupplierContact, setItemSuppliers, importItemSuppliers, linkFromHistory, askSuppliers, listQuotes, getQuote, getFile, markSent, reply, savePrices, closeQuote, linkOrder, receive, answersQuote };
