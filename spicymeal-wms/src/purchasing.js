'use strict';
// Purchasing: orders to suppliers (with approval above a limit), receiving against them, the
// order / delivery / invoice comparison for accounts, reorder suggestions, and stock that leaves
// or returns outside normal orders (write-offs, returns to suppliers, returns from branches).
const S = require('./services');

const { bad, notFound, conflict, id, qty, money, audit, whOf, AppError } = S;
const MGR = 'WAREHOUSE_MANAGER', ADM = 'ADMIN', ACC = 'ACCOUNTANT', CFO = 'CFO';
const OPEN_FOR_RECEIVING = ['APPROVED', 'PARTIALLY_RECEIVED'];
const ON_ORDER = ['PENDING_APPROVAL', 'APPROVED', 'PARTIALLY_RECEIVED'];
const sar = (h) => (h / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const text = (v, max) => (v === undefined || v === null ? null : String(v).trim().slice(0, max) || null);
const mgrOnly = (u) => { if (u.role !== MGR) throw new AppError(403, 'Only the warehouse or factory manager can do this'); };
const admOnly = (u) => { if (u.role !== ADM) throw new AppError(403, 'Only the administrator can do this'); };
// Orders above the limit are money going out to a supplier, so the CFO approves them like every other spend (28 Dec 2026
// audit, SC-10); the administrator keeps the power too, so nothing that worked before stops.
const APPROVERS = [CFO, ADM];
const approverOnly = (u) => { if (!APPROVERS.includes(u.role)) throw new AppError(403, 'Only the CFO or the administrator can approve a purchase order'); };
const canSee = (u) => [MGR, ADM, ACC, CFO].includes(u.role);
const meta = (db, key) => db.prepare('SELECT value FROM app_meta WHERE key=?').get(key)?.value;
const setMeta = (db, key, value) => db.prepare('INSERT INTO app_meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run(key, String(value));

// ───────────────────────── settings ─────────────────────────
function settings(db) {
  return { approval_limit_h: Number(meta(db, 'po.approval_limit_h') ?? 500000), lead_days: Number(meta(db, 'po.lead_days') ?? 3), cover_days: Number(meta(db, 'po.cover_days') ?? 7) };
}
function setSettings(db, admin, body) {
  admOnly(admin);
  const limit = money(body.approval_limit, 'approval limit');
  if (limit === null) throw bad('Enter the approval limit in SAR (0 = every order needs approval)');
  const lead = Number(body.lead_days), cover = Number(body.cover_days);
  if (!Number.isInteger(lead) || lead < 0 || lead > 60) throw bad('Delivery days must be between 0 and 60');
  if (!Number.isInteger(cover) || cover < 1 || cover > 90) throw bad('Days of stock to keep must be between 1 and 90');
  const before = settings(db);
  setMeta(db, 'po.approval_limit_h', limit); setMeta(db, 'po.lead_days', lead); setMeta(db, 'po.cover_days', cover);
  if (before.approval_limit_h !== limit || before.lead_days !== lead || before.cover_days !== cover) {
    audit(db, admin, 'SETTINGS_CHANGED', 'settings', null, `Purchasing: approval above SAR ${sar(limit)}, delivery ${lead} day(s), keep ${cover} day(s) of stock`);
  }
  return settings(db);
}

// ───────────────────────── reading ─────────────────────────
const receivedSql = `COALESCE((SELECT SUM(ri.quantity) FROM supplier_receipt_items ri JOIN supplier_receipts r ON r.id=ri.receipt_id AND r.cancelled_at IS NULL
  WHERE r.po_id=pi.po_id AND ri.item_id=pi.item_id), 0)`;

function listPOs(db, user, { status, supplier_id } = {}) {
  if (!canSee(user)) throw new AppError(403, 'You do not have access to this');
  const where = [], p = [];
  if (user.role === MGR) { where.push('po.warehouse_id=?'); p.push(whOf(user)); }
  if (user.role !== MGR) where.push("po.status <> 'DRAFT'");
  if (status) { const st = String(status).split(','); where.push(`po.status IN (${S.IN(st)})`); p.push(...st); }
  if (supplier_id) { where.push('po.supplier_id=?'); p.push(id(supplier_id, 'supplier')); }
  return db.prepare(`SELECT po.id, po.number, po.status, po.order_date, po.expected_date, po.total_h, po.placed_at, po.sent_at, s.supplier_name,
      w.name AS source_name, w.code AS source_code, u.name AS created_by_name,
      (SELECT COUNT(*) FROM purchase_order_items pi WHERE pi.po_id=po.id) AS lines,
      (SELECT COALESCE(SUM(pi.quantity),0) FROM purchase_order_items pi WHERE pi.po_id=po.id) AS ordered_qty,
      (SELECT COALESCE(SUM(ri.quantity),0) FROM supplier_receipt_items ri JOIN supplier_receipts r ON r.id=ri.receipt_id AND r.cancelled_at IS NULL WHERE r.po_id=po.id) AS received_qty
    FROM purchase_orders po JOIN suppliers s ON s.id=po.supplier_id JOIN warehouses w ON w.id=po.warehouse_id JOIN users u ON u.id=po.created_by
    ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY po.id DESC LIMIT 300`).all(...p);
}

function getPO(db, user, poId) {
  if (!canSee(user)) throw new AppError(403, 'You do not have access to this');
  const po = db.prepare(`SELECT po.*, s.supplier_name, s.phone AS supplier_phone, s.contact_name AS supplier_contact, s.vat_number AS supplier_vat,
      w.name AS source_name, w.code AS source_code, uc.name AS created_by_name, ua.name AS approved_by_name, ur.name AS rejected_by_name
    FROM purchase_orders po JOIN suppliers s ON s.id=po.supplier_id JOIN warehouses w ON w.id=po.warehouse_id JOIN users uc ON uc.id=po.created_by
    LEFT JOIN users ua ON ua.id=po.approved_by LEFT JOIN users ur ON ur.id=po.rejected_by WHERE po.id=?`).get(id(poId, 'purchase order'));
  if (!po || (user.role === MGR && po.warehouse_id !== whOf(user)) || (user.role !== MGR && po.status === 'DRAFT')) throw notFound('Purchase order not found');
  po.lines = db.prepare(`SELECT pi.item_id, i.item_code, i.item_name, i.item_name_ar, i.unit, pi.quantity, pi.unit_price_h, ${receivedSql} AS received
    FROM purchase_order_items pi JOIN items i ON i.id=pi.item_id WHERE pi.po_id=? ORDER BY i.sort_order`).all(po.id);
  po.receipts = db.prepare(`SELECT r.id, r.received_date, r.invoice_no, u.name AS received_by_name,
      (SELECT SUM(quantity) FROM supplier_receipt_items WHERE receipt_id=r.id) AS units
    FROM supplier_receipts r JOIN users u ON u.id=r.received_by WHERE r.po_id=? AND r.cancelled_at IS NULL ORDER BY r.id`).all(po.id);
  po.approval_limit_h = settings(db).approval_limit_h;
  po.company = Object.fromEntries(db.prepare("SELECT key, value FROM app_meta WHERE key LIKE 'company.%'").all().map((r) => [r.key.slice(8), r.value]));
  return po;
}

// For the order form: each item's last purchase price (else its cost price) and the supplier it last came from.
function hints(db, user) {
  mgrOnly(user);
  const wh = whOf(user);
  const items = db.prepare(`SELECT i.id, i.item_code, i.item_name, i.item_name_ar, i.unit, i.category,
      (SELECT ri.unit_cost_h FROM supplier_receipt_items ri JOIN supplier_receipts r ON r.id=ri.receipt_id AND r.cancelled_at IS NULL
        WHERE ri.item_id=i.id AND ri.unit_cost_h IS NOT NULL ORDER BY r.received_date DESC, r.id DESC LIMIT 1) AS last_price_h,
      (SELECT l.supplier_id FROM item_suppliers l JOIN suppliers s ON s.id=l.supplier_id WHERE l.item_id=i.id AND s.active=1 ORDER BY l.position, l.supplier_id LIMIT 1) AS usual_supplier_id,
      (SELECT c.unit_cost_h FROM item_costs c WHERE c.item_id=i.id AND c.effective_from<=? ORDER BY c.effective_from DESC, c.id DESC LIMIT 1) AS cost_h,
      (SELECT r.supplier_id FROM supplier_receipt_items ri JOIN supplier_receipts r ON r.id=ri.receipt_id AND r.cancelled_at IS NULL
        WHERE ri.item_id=i.id ORDER BY r.received_date DESC, r.id DESC LIMIT 1) AS last_supplier_id
    FROM items i WHERE i.warehouse_id=? AND i.active=1 ORDER BY i.sort_order`).all(S.today(), wh);
  return { items, suppliers: db.prepare('SELECT id, supplier_name FROM suppliers WHERE active=1 ORDER BY supplier_name').all(), settings: settings(db) };
}

// ───────────────────────── creating and placing ─────────────────────────
function nextNumber(db, date) {
  const y = date.slice(0, 4);
  const last = db.prepare("SELECT number FROM purchase_orders WHERE number LIKE ? ORDER BY number DESC LIMIT 1").get(`PO-${y}-%`)?.number;
  return `PO-${y}-${String((last ? Number(last.slice(-4)) : 0) + 1).padStart(4, '0')}`;
}

// Save a draft, or (place = true) send it for approval / approve it automatically under the limit.
function savePO(db, user, { po_id, supplier_id, supplier_name, expected_date, notes, lines, place, quote_id }) {
  mgrOnly(user);
  const wh = whOf(user);
  const items = S.itemsById(db);
  const clean = new Map();
  for (const l of S.arr(lines)) {
    const q = qty(l.quantity);
    if (q <= 0) continue;
    const itemId = id(l.item_id, 'item');
    if (clean.has(itemId)) throw bad('The same item is listed twice — combine it into one line');
    const it = items.get(itemId);
    if (!it?.active || it.warehouse_id !== wh) throw bad('Unknown or inactive item');
    const price = money(l.unit_price, 'unit price');
    if (price === null) throw bad(`Enter a unit price for ${it.item_code}`);
    clean.set(itemId, { q, price });
  }
  if (!clean.size) throw bad('Add at least one item with a quantity');
  const exp = expected_date ? S.reqDate(expected_date, 'expected date') : null;
  const total = [...clean.values()].reduce((a, l) => a + l.q * l.price, 0);

  return db.tx(() => {
    let po = null;
    if (po_id) {
      po = db.prepare('SELECT * FROM purchase_orders WHERE id=?').get(id(po_id, 'purchase order'));
      if (!po || po.warehouse_id !== wh) throw notFound('Purchase order not found');
      if (po.status !== 'DRAFT') throw conflict('This purchase order has already been placed and can no longer be changed');
    }
    let sid;
    if (supplier_id) {
      sid = id(supplier_id, 'supplier');
      if (!db.prepare('SELECT 1 FROM suppliers WHERE id=?').get(sid)) throw bad('Unknown supplier');
    } else {
      const name = String(supplier_name || '').trim().replace(/\s+/g, ' ');
      if (!name) throw bad('Choose the supplier');
      sid = db.prepare('SELECT id FROM suppliers WHERE supplier_name=?').get(name)?.id
        ?? Number(db.prepare('INSERT INTO suppliers (supplier_name) VALUES (?)').run(name.slice(0, 120)).lastInsertRowid);
    }
    const today = S.today();
    if (!po) {
      const number = nextNumber(db, today);
      const pid = Number(db.prepare(`INSERT INTO purchase_orders (number, supplier_id, warehouse_id, status, order_date, expected_date, notes, total_h, created_by, created_at)
        VALUES (?,?,?,'DRAFT',?,?,?,?,?,?)`).run(number, sid, wh, today, exp, text(notes, 500), total, user.id, S.now()).lastInsertRowid);
      po = { id: pid, number, status: 'DRAFT' };
    } else {
      db.prepare('UPDATE purchase_orders SET supplier_id=?, expected_date=?, notes=?, total_h=? WHERE id=?').run(sid, exp, text(notes, 500), total, po.id);
      db.prepare('DELETE FROM purchase_order_items WHERE po_id=?').run(po.id);
    }
    const ins = db.prepare('INSERT INTO purchase_order_items (po_id, item_id, quantity, unit_price_h) VALUES (?,?,?,?)');
    for (const [itemId, l] of clean) ins.run(po.id, itemId, l.q, l.price);
    if (quote_id) require('./quotes').linkOrder(db, user, quote_id, { id: po.id, number: po.number, supplier_id: sid });
    if (place) {
      const limit = settings(db).approval_limit_h;
      const supplier = db.prepare('SELECT supplier_name FROM suppliers WHERE id=?').get(sid).supplier_name;
      // Splitting an order does not avoid approval: the limit is checked against everything placed with this supplier
      // today (Riyadh) that is still on order — not yet fully received, closed, rejected or cancelled — this order included.
      const others = db.prepare(`SELECT number, total_h FROM purchase_orders WHERE supplier_id=? AND id<>? AND order_date=? AND status IN (${S.IN(ON_ORDER)}) ORDER BY id`)
        .all(sid, po.id, today, ...ON_ORDER);
      const dayTotal = others.reduce((a, o) => a + o.total_h, total);
      if (dayTotal > limit) {
        db.prepare("UPDATE purchase_orders SET status='PENDING_APPROVAL', order_date=?, placed_at=? WHERE id=?").run(today, S.now(), po.id);
        const why = total > limit ? `above SAR ${sar(limit)}` : `together with ${others.map((o) => o.number).join(', ')} today, SAR ${sar(dayTotal)} to this supplier is above SAR ${sar(limit)}`;
        audit(db, user, 'PO_PLACED', 'purchase_order', po.id, `${po.number} to ${supplier}: SAR ${sar(total)} — waiting for approval (${why})`);
        tellPo(db, user, [...N().roleUsers(db, CFO), ...N().roleUsers(db, ADM)], 'REQUEST', `${user.name} asks for your approval: purchase order ${po.number}`, 'Open it to approve or reject it.', po.id);
      } else {
        db.prepare("UPDATE purchase_orders SET status='APPROVED', order_date=?, placed_at=?, approved_at=? WHERE id=?").run(today, S.now(), S.now(), po.id);
        audit(db, user, 'PO_PLACED', 'purchase_order', po.id, `${po.number} to ${supplier}: SAR ${sar(total)} — approved automatically (within SAR ${sar(limit)})`);
      }
    }
    return getPO(db, user, po.id);
  });
}

// Notifications about a purchase order name only its number — never the supplier or an amount.
const N = () => require('./notify');
function tellPo(db, user, to, kind, title, body, poId) { N().notify(db, to, { kind, title, body, link: `#/po/${poId}` }, user); }

function decide(db, admin, poId, approve, reason) {
  approverOnly(admin);
  return db.tx(() => {
    const po = getPO(db, admin, poId);
    if (po.status !== 'PENDING_APPROVAL') throw conflict('This purchase order is not waiting for approval');
    if (approve) {
      db.prepare("UPDATE purchase_orders SET status='APPROVED', approved_by=?, approved_at=? WHERE id=?").run(admin.id, S.now(), po.id);
      audit(db, admin, 'PO_APPROVED', 'purchase_order', po.id, `${po.number} approved: SAR ${sar(po.total_h)} to ${po.supplier_name}`);
      tellPo(db, admin, [po.created_by], 'REQUEST_DONE', `${admin.name} approved your purchase order: ${po.number}`, 'You can send it to the supplier now.', po.id);
    } else {
      const why = text(reason, 300);
      if (!why) throw bad('A reason is required');
      db.prepare("UPDATE purchase_orders SET status='REJECTED', rejected_by=?, rejected_at=?, reject_reason=? WHERE id=?").run(admin.id, S.now(), why, po.id);
      audit(db, admin, 'PO_REJECTED', 'purchase_order', po.id, `${po.number} rejected: ${why}`);
      tellPo(db, admin, [po.created_by], 'REQUEST_UPDATE', `${admin.name} rejected your purchase order: ${po.number}`, 'Open it to see why.', po.id);
    }
    return getPO(db, admin, po.id);
  });
}
const approvePO = (db, admin, poId) => decide(db, admin, poId, true);
const rejectPO = (db, admin, poId, { reason } = {}) => decide(db, admin, poId, false, reason);

function markSent(db, user, poId) {
  mgrOnly(user);
  const po = getPO(db, user, poId);
  if (!OPEN_FOR_RECEIVING.includes(po.status)) throw conflict('Only an approved purchase order can be sent to the supplier');
  db.prepare('UPDATE purchase_orders SET sent_at=? WHERE id=?').run(S.now(), po.id);
  audit(db, user, 'PO_SENT', 'purchase_order', po.id, `${po.number} sent to ${po.supplier_name}`);
  return getPO(db, user, po.id);
}

// Cancel before anything arrived; close a partly delivered order when the rest will not come.
function closePO(db, user, poId, { reason } = {}) {
  mgrOnly(user);
  return db.tx(() => {
    const po = getPO(db, user, poId);
    const why = text(reason, 300);
    if (['DRAFT', 'PENDING_APPROVAL', 'APPROVED'].includes(po.status) && !po.receipts.length) {
      db.prepare("UPDATE purchase_orders SET status='CANCELLED', closed_at=?, closed_by=?, close_reason=? WHERE id=?").run(S.now(), user.id, why, po.id);
      if (po.status !== 'DRAFT') audit(db, user, 'PO_CANCELLED', 'purchase_order', po.id, `${po.number} cancelled${why ? ': ' + why : ''}`);
      if (po.status === 'PENDING_APPROVAL') tellPo(db, user, N().roleUsers(db, 'ADMIN'), 'REQUEST_UPDATE', `${user.name} cancelled purchase order ${po.number}`, 'It no longer needs your approval.', po.id);
    } else if (po.status === 'PARTIALLY_RECEIVED') {
      if (!why) throw bad('Say why the rest will not be delivered');
      db.prepare("UPDATE purchase_orders SET status='CLOSED', closed_at=?, closed_by=?, close_reason=? WHERE id=?").run(S.now(), user.id, why, po.id);
      audit(db, user, 'PO_CLOSED', 'purchase_order', po.id, `${po.number} closed with items not delivered: ${why}`);
    } else throw conflict('This purchase order can no longer be cancelled');
    return getPO(db, user, po.id);
  });
}

// ───────────────────────── receiving against an order ─────────────────────────
function receivePO(db, user, poId, { date, invoice_no, notes, lines, override_reason }) {
  mgrOnly(user);
  return db.tx(() => {
    const po = getPO(db, user, poId);
    if (!OPEN_FOR_RECEIVING.includes(po.status)) throw conflict(po.status === 'PENDING_APPROVAL' ? 'This purchase order is still waiting for approval' : 'This purchase order is not open for receiving');
    if (!db.prepare('SELECT active FROM suppliers WHERE id=?').get(po.supplier_id)?.active) throw conflict('This supplier was switched off: switch it on again before receiving goods from it');
    const onPo = new Map(po.lines.map((l) => [l.item_id, l]));
    const out = [];
    for (const l of S.arr(lines)) {
      const q = qty(l.quantity);
      if (q <= 0) continue;
      const pl = onPo.get(id(l.item_id, 'item'));
      if (!pl) throw bad('That item is not on this purchase order — receive it separately');
      // price on the delivery/invoice; the order price when none is given
      const price = l.unit_price === undefined || l.unit_price === null || l.unit_price === '' ? (pl.unit_price_h / 100).toFixed(2) : l.unit_price;
      out.push({ item_id: pl.item_id, quantity: q, unit_price: price, expiry_date: l.expiry_date || null, supplier_lot: l.supplier_lot ?? null, weight_kg: l.weight_kg ?? null });
    }
    const r = S.supplierReceipt(db, user, { supplier_id: po.supplier_id, date, invoice_no, notes, lines: out, override_reason });
    db.prepare('UPDATE supplier_receipts SET po_id=? WHERE id=?').run(po.id, r.id);
    const after = getPO(db, user, po.id);
    const done = after.lines.every((l) => l.received >= l.quantity);
    db.prepare('UPDATE purchase_orders SET status=? WHERE id=?').run(done ? 'RECEIVED' : 'PARTIALLY_RECEIVED', po.id);
    audit(db, user, 'PO_RECEIVED', 'purchase_order', po.id, `${po.number}: receipt #${r.id} — ${done ? 'fully delivered' : 'partly delivered'}`);
    return { receipt_id: r.id, status: done ? 'RECEIVED' : 'PARTIALLY_RECEIVED' };
  });
}

// Goods that arrived without a purchase order (Supplier Receiving): allowed, with a reason, and the CFO is told each time.
function receiveWithoutOrder(db, user, body) {
  mgrOnly(user);
  const why = text(body.no_po_reason, 300);
  if (!why) throw bad('Say why there is no purchase order for these goods');
  return db.tx(() => {
    const r = S.supplierReceipt(db, user, body);
    db.prepare('UPDATE supplier_receipts SET no_po_reason=? WHERE id=?').run(why, r.id);
    audit(db, user, 'RECEIVED_WITHOUT_PO', 'supplier_receipt', r.id, `Receipt #${r.id} was received without a purchase order: ${why}`);
    N().notify(db, N().roleUsers(db, 'CFO'), { kind: 'REQUEST_UPDATE', title: `Goods received without a purchase order: receipt #${r.id}`, body: `Reason: ${why}`, link: `#/invoices/${r.id}` }, user);
    return r;
  });
}

// ───────────────────────── order / delivery / invoice comparison ─────────────────────────
// For a receipt made against a purchase order: what differs between what was ordered, what
// arrived and what the supplier is charging. null when the receipt has no purchase order.
function poMatch(db, receiptId) {
  const r = db.prepare('SELECT id, po_id FROM supplier_receipts WHERE id=?').get(receiptId);
  if (!r?.po_id) return null;
  const po = db.prepare('SELECT id, number, status, total_h FROM purchase_orders WHERE id=?').get(r.po_id);
  const lines = db.prepare(`SELECT ri.item_id, i.item_code, i.item_name, ri.quantity AS received_here, ri.unit_cost_h AS invoice_price_h,
      pi.quantity AS ordered, pi.unit_price_h AS po_price_h,
      (SELECT COALESCE(SUM(x.quantity),0) FROM supplier_receipt_items x JOIN supplier_receipts xr ON xr.id=x.receipt_id AND xr.cancelled_at IS NULL WHERE xr.po_id=? AND x.item_id=ri.item_id) AS received_total
    FROM supplier_receipt_items ri JOIN items i ON i.id=ri.item_id
    LEFT JOIN purchase_order_items pi ON pi.po_id=? AND pi.item_id=ri.item_id WHERE ri.receipt_id=? ORDER BY i.sort_order`).all(po.id, po.id, r.id);
  let extra = 0;
  for (const l of lines) {
    l.issues = [];
    if (l.ordered === null) l.issues.push('NOT_ORDERED');
    else {
      if (l.received_total > l.ordered) l.issues.push('MORE_THAN_ORDERED');
      if (l.invoice_price_h !== null && l.invoice_price_h > l.po_price_h) { l.issues.push('PRICE_HIGHER'); extra += (l.invoice_price_h - l.po_price_h) * l.received_here; }
    }
  }
  return { po_id: po.id, po_number: po.number, po_status: po.status, lines, issues: lines.reduce((a, l) => a + l.issues.length, 0), extra_cost_h: extra };
}

// ───────────────────────── reorder suggestions ─────────────────────────
// Usage = what left stock for branches, customers and production over the last 28 days. An item is suggested when
// stock + what is already on order lasts no longer than the delivery time plus a safety margin (or is at/below
// its reorder level). The suggested quantity brings it up to delivery time + the days of stock to keep.
const SAFETY_DAYS = 3;
function reorderSuggestions(db, user) {
  mgrOnly(user);
  const wh = whOf(user);
  const { lead_days: lead, cover_days: cover } = settings(db);
  const since = new Date(Date.now() - 28 * 864e5).toISOString();
  const stock = S.stockMap(db, wh);
  const used = new Map(db.prepare(`SELECT item_id, -SUM(direction*quantity) n FROM inventory_transactions
    WHERE warehouse_id=? AND created_at>=? AND (transaction_type IN ('BRANCH_ORDER_ACCEPTED','BRANCH_ORDER_REVISION','PRODUCTION_INPUT')
      OR reference_type IN ('DIRECT_SALE','DIRECT_SALE_RETURN','DIRECT_SALE_CANCEL')) GROUP BY item_id`).all(wh, since).map((r) => [r.item_id, r.n]));
  const onOrder = new Map(db.prepare(`SELECT pi.item_id, SUM(MAX(pi.quantity - ${receivedSql}, 0)) n FROM purchase_order_items pi JOIN purchase_orders po ON po.id=pi.po_id
    WHERE po.warehouse_id=? AND po.status IN (${S.IN(ON_ORDER)}) GROUP BY pi.item_id`).all(wh, ...ON_ORDER).map((r) => [r.item_id, r.n]));
  const h = hints(db, user);
  const supplierName = new Map(h.suppliers.map((s) => [s.id, s.supplier_name]));
  const levels = new Map(db.prepare('SELECT id, reorder_level, orderable FROM items WHERE warehouse_id=?').all(wh).map((r) => [r.id, r]));
  const groups = new Map();
  for (const it of h.items) {
    const lv = levels.get(it.id);
    // the factory makes its own products: only suggest what it buys (raw materials or anything bought before)
    const supplier = it.usual_supplier_id || it.last_supplier_id || null; // the one set under Item Suppliers, else the last one
    if (wh !== 1 && lv.orderable && !supplier) continue;
    const have = stock.get(it.id) || 0, coming = onOrder.get(it.id) || 0;
    const daily = Math.max(0, used.get(it.id) || 0) / 28;
    const level = lv.reorder_level;
    if (!daily && level === null) continue;
    const trigger = Math.max(level ?? 0, Math.ceil(daily * (lead + SAFETY_DAYS)));
    if (have + coming > trigger) continue;
    const target = Math.max(Math.ceil(daily * (lead + cover)), (level ?? 0) + Math.ceil(daily * cover), (level ?? 0) + 1);
    const suggested = target - (have + coming);
    if (suggested <= 0) continue;
    const key = supplier || 0;
    if (!groups.has(key)) groups.set(key, { supplier_id: supplier, supplier_name: supplierName.get(supplier) || null, lines: [], total_h: 0 });
    const g = groups.get(key);
    const price = it.last_price_h ?? it.cost_h ?? null;
    g.lines.push({ item_id: it.id, item_code: it.item_code, item_name: it.item_name, item_name_ar: it.item_name_ar, unit: it.unit, stock: have, on_order: coming,
      daily: Math.round(daily * 10) / 10, days_left: daily ? Math.floor(Math.max(0, have) / daily) : null, reorder_level: level, suggested, price_h: price });
    g.total_h += suggested * (price || 0);
  }
  return { lead_days: lead, cover_days: cover, groups: [...groups.values()].sort((a, b) => (a.supplier_name === null) - (b.supplier_name === null) || b.lines.length - a.lines.length) };
}

// ───────────────────────── write-offs and returns ─────────────────────────
const KINDS = { WRITE_OFF: -1, SUPPLIER_RETURN: -1, BRANCH_RETURN: 1 };
const REASONS = {
  WRITE_OFF: ['EXPIRED', 'DAMAGED', 'LOST', 'QUALITY', 'OTHER'],
  SUPPLIER_RETURN: ['DAMAGED', 'WRONG_ITEM', 'QUALITY', 'OVER_DELIVERY', 'OTHER'],
  BRANCH_RETURN: ['NOT_NEEDED', 'WRONG_ITEM', 'DAMAGED', 'OTHER'],
};

function addAdjustment(db, user, { kind, date, reason, note, supplier_id, branch_id, lines }) {
  mgrOnly(user);
  if (!(kind in KINDS)) throw bad('Choose what happened');
  S.reqDate(date);
  if (date > S.today()) throw bad('The date cannot be in the future');
  if (!REASONS[kind].includes(reason)) throw bad('Choose a reason');
  const why = text(note, 300);
  if (reason === 'OTHER' && !why) throw bad('Write a short note explaining the reason');
  const wh = whOf(user);
  let sid = null, bid = null;
  if (kind === 'SUPPLIER_RETURN') { sid = id(supplier_id, 'supplier'); if (!db.prepare('SELECT 1 FROM suppliers WHERE id=?').get(sid)) throw bad('Choose the supplier'); }
  if (kind === 'BRANCH_RETURN') { bid = id(branch_id, 'branch'); if (!db.prepare('SELECT 1 FROM branches WHERE id=?').get(bid)) throw bad('Choose the branch'); }
  const items = S.itemsById(db);
  const clean = new Map();
  for (const l of S.arr(lines)) {
    const q = qty(l.quantity);
    if (q <= 0) continue;
    const itemId = id(l.item_id, 'item');
    if (clean.has(itemId)) throw bad('The same item is listed twice — combine it into one line');
    const it = items.get(itemId);
    if (!it || it.warehouse_id !== wh) throw bad('Unknown or inactive item');
    clean.set(itemId, q);
  }
  if (!clean.size) throw bad('Add at least one item with a quantity');
  return db.tx(() => {
    S.assertOpen(db, date);
    const cost = db.prepare('SELECT unit_cost_h FROM item_costs WHERE item_id=? AND effective_from<=? ORDER BY effective_from DESC, id DESC LIMIT 1');
    const ins = db.prepare(`INSERT INTO stock_adjustments (kind, warehouse_id, adj_date, item_id, quantity, reason, note, supplier_id, branch_id, unit_cost_h, created_by, created_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`);
    let value = 0; const parts = [];
    for (const [itemId, q] of clean) {
      const c = cost.get(itemId, date)?.unit_cost_h ?? null;
      const aid = Number(ins.run(kind, wh, date, itemId, q, reason, why, sid, bid, c, user.id, S.now()).lastInsertRowid);
      S.post(db, user, { itemId, type: 'STOCK_ADJUSTMENT', delta: KINDS[kind] * q, refType: kind, refId: aid, branchId: bid, note: `${reason}${why ? ': ' + why : ''}` });
      value += q * (c || 0); parts.push(`${items.get(itemId).item_code} ${q}`);
    }
    const label = { WRITE_OFF: 'Written off', SUPPLIER_RETURN: 'Returned to supplier', BRANCH_RETURN: 'Returned from branch' }[kind];
    audit(db, user, kind, 'stock_adjustment', null, `${label} (${reason.toLowerCase().replace(/_/g, ' ')}): ${parts.slice(0, 8).join(', ')}${value ? ` — SAR ${sar(value)} at cost` : ''}`);
    return { ok: true, lines: clean.size, value_h: value };
  });
}

// The list shows the newest 500; `all` is for the reports, whose totals must count every entry.
function listAdjustments(db, user, { from, to, kind } = {}, { all = false } = {}) {
  const f = from ? S.reqDate(from, 'from') : '0000-01-01', t = to ? S.reqDate(to, 'to') : '9999-12-31';
  const where = ['a.adj_date BETWEEN ? AND ?'], p = [f, t];
  if (user.role === MGR) { where.push('a.warehouse_id=?'); p.push(whOf(user)); }
  else if (![ADM, ACC, CFO].includes(user.role)) throw new AppError(403, 'You do not have access to this');
  if (kind) { where.push('a.kind=?'); p.push(String(kind)); }
  return db.prepare(`SELECT a.id, a.kind, a.adj_date, a.quantity, a.reason, a.note, a.unit_cost_h, a.item_id, i.item_code, i.item_name, i.item_name_ar, i.unit,
      s.supplier_name, b.branch_name, w.code AS source_code, w.name AS source_name, u.name AS created_by_name
    FROM stock_adjustments a JOIN items i ON i.id=a.item_id JOIN warehouses w ON w.id=a.warehouse_id JOIN users u ON u.id=a.created_by
    LEFT JOIN suppliers s ON s.id=a.supplier_id LEFT JOIN branches b ON b.id=a.branch_id
    WHERE ${where.join(' AND ')} ORDER BY a.adj_date DESC, a.id DESC${all ? '' : ' LIMIT 500'}`).all(...p);
}

// Losses: what was written off, valued at cost — by reason and by item.
function lossesReport(db, user, { from, to } = {}) {
  const t = to ? S.reqDate(to, 'to') : S.today();
  const f = from ? S.reqDate(from, 'from') : t.slice(0, 8) + '01';
  if (f > t) throw bad('"From" date must be on or before "To" date');
  const rows = listAdjustments(db, user, { from: f, to: t }, { all: true });
  // at the cost the books use, so this report and the profit and loss agree when a cost price was entered or changed later
  const cost = require('./ledger').internal.bookCost(db);
  for (const r of rows) r.unit_cost_h = cost(r.item_id, r.adj_date);
  const off = rows.filter((r) => r.kind === 'WRITE_OFF');
  const group = (key, label) => {
    const m = new Map();
    for (const r of off) {
      const k = key(r); const g = m.get(k) || { key: k, label: label(r), quantity: 0, value_h: 0, unpriced: 0 };
      g.quantity += r.quantity; g.value_h += r.quantity * (r.unit_cost_h || 0); if (r.unit_cost_h === null) g.unpriced++;
      m.set(k, g);
    }
    return [...m.values()].sort((a, b) => b.value_h - a.value_h || b.quantity - a.quantity);
  };
  const value = (list) => list.reduce((a, r) => a + r.quantity * (r.unit_cost_h || 0), 0);
  return { from: f, to: t,
    written_off: { quantity: off.reduce((a, r) => a + r.quantity, 0), value_h: value(off), unpriced: off.filter((r) => r.unit_cost_h === null).length },
    returned_to_suppliers_h: value(rows.filter((r) => r.kind === 'SUPPLIER_RETURN')),
    returned_from_branches_h: value(rows.filter((r) => r.kind === 'BRANCH_RETURN')),
    by_reason: group((r) => r.reason, (r) => r.reason), by_item: group((r) => r.item_code, (r) => `${r.item_code} ${r.item_name}`), rows,
    short: require('./shortages').costs(db, user, { from: f, to: t }, cost) };
}

// what checks first and then saves runs under the write lock from start to end (locked.js)
const { locked } = require('./locked');
module.exports = { APPROVERS, settings, setSettings, listPOs, getPO, hints, savePO, approvePO, rejectPO, markSent: locked(markSent), closePO, receivePO, receiveWithoutOrder, poMatch,
  reorderSuggestions, addAdjustment, listAdjustments, lossesReport, REASONS };
