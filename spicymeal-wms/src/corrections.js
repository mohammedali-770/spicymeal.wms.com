'use strict';
// Putting right what was entered by mistake. Nothing is deleted: the delivery, batch or waste entry stays on file,
// marked as cancelled with who, when and why, and the stock it moved is moved back.
//   • a supplier delivery nobody has asked to pay yet: accounts or the CFO correct a quantity, or cancel it
//   • a production batch: the factory manager cancels it and records it again
//   • branch waste: the branch cancels its own entry for a week, accounts and the CFO at any time
// Every report, the purchase order and the books leave cancelled entries out. A closed month is never touched.
// When an item was counted after the entry was made, the count already set the stock to what was on the shelf: the
// stock then stays as counted, and the shortage or surplus the count booked is reversed.
const S = require('./services');
const C = require('./costing');

const { AppError, bad, conflict, notFound, id, qty, arr, audit, now, today, post, stockOf, awaitingDispatch } = S;
const BR = 'BRANCH', MGR = 'WAREHOUSE_MANAGER', ACC = 'ACCOUNTANT', CFO = 'CFO';
const accounts = (u) => { if (![ACC, CFO].includes(u.role)) throw new AppError(403, 'Only accounts or the CFO can do this'); };
const why = (v) => { const r = String(v ?? '').trim().slice(0, 300); if (!r) throw bad('Say why it is corrected'); return r; };
const BRANCH_DAYS = 7;

// Moves stock back. moves: [{ itemId, code, delta }]; since: when the entry being corrected was made.
function moveBack(db, user, { moves, since, type, refType, refId, note }) {
  const counted = db.prepare('SELECT 1 FROM stock_counts WHERE item_id=? AND created_at>=? LIMIT 1');
  const waiting = new Map();
  for (const m of moves) {
    if (!m.delta) continue;
    const before = stockOf(db, m.itemId);
    const wasCounted = !!counted.get(m.itemId, since);
    if (!wasCounted && m.delta < 0 && before + m.delta < 0) {
      throw conflict(`${m.code}: ${-m.delta} would come off, but only ${before} is in stock. Count this item first, then correct the entry: the count is kept.`);
    }
    post(db, user, { itemId: m.itemId, type: m.type || type, delta: m.delta, refType, refId, note });
    if (!wasCounted) continue;
    S.assertOpen(db, today());
    const wh = db.prepare('SELECT warehouse_id FROM items WHERE id=?').get(m.itemId).warehouse_id;
    if (!waiting.has(wh)) waiting.set(wh, awaitingDispatch(db, wh));
    const away = waiting.get(wh).get(m.itemId) || 0, system = before + m.delta + away;
    const cid = Number(db.prepare(`INSERT INTO stock_counts (count_date, item_id, system_quantity, physical_quantity, variance, reason, created_by, status, created_at, awaiting_dispatch)
      VALUES (?,?,?,?,?,?,?,'CONFIRMED',?,?)`).run(today(), m.itemId, system, Math.max(0, before + away), -m.delta, note, user.id, now(), away).lastInsertRowid);
    post(db, user, { itemId: m.itemId, type: 'STOCK_ADJUSTMENT', delta: -m.delta, refType: 'STOCK_COUNT', refId: cid, note });
  }
}

// ───────────────────────── supplier deliveries ─────────────────────────
function openDelivery(db, user, receiptId) {
  accounts(user);
  const r = require('./finance').getSupplierInvoice(db, user, receiptId);
  if (r.cancelled_at) throw conflict('This delivery is already cancelled');
  if (r.request_status) throw conflict(`This receipt is in payment request ${r.request_number} — cancel or reject that request first`);
  if (r.matched_at) throw conflict('Un-check this invoice before changing it');
  S.assertOpen(db, r.received_date);
  return r;
}
// The purchase order goes back to what has really arrived (an order that was closed or cancelled stays so).
function poStatus(db, poId) {
  if (!poId) return;
  const po = db.prepare('SELECT status FROM purchase_orders WHERE id=?').get(poId);
  if (!['APPROVED', 'PARTIALLY_RECEIVED', 'RECEIVED'].includes(po?.status)) return;
  const l = db.prepare(`SELECT pi.quantity, COALESCE((SELECT SUM(ri.quantity) FROM supplier_receipt_items ri JOIN supplier_receipts r ON r.id=ri.receipt_id AND r.cancelled_at IS NULL
    WHERE r.po_id=pi.po_id AND ri.item_id=pi.item_id),0) AS got FROM purchase_order_items pi WHERE pi.po_id=?`).all(poId);
  const next = l.every((x) => x.got >= x.quantity) ? 'RECEIVED' : l.some((x) => x.got > 0) ? 'PARTIALLY_RECEIVED' : 'APPROVED';
  if (next !== po.status) db.prepare('UPDATE purchase_orders SET status=? WHERE id=?').run(next, poId);
}

// lines: [{ item_id, quantity }], only the ones that change. A line that never arrived: cancel the delivery and enter it again.
function correctDelivery(db, user, receiptId, { lines, reason }) {
  const note = why(reason);
  return db.tx(() => {
    const r = openDelivery(db, user, receiptId);
    const changes = [];
    for (const l of arr(lines)) {
      const cur = r.lines.find((x) => x.item_id === id(l.item_id, 'item'));
      if (!cur) throw bad('Item is not on this receipt');
      const q = qty(l.quantity);
      if (q <= 0) throw bad(`${cur.item_code}: enter at least 1. If the item never arrived, cancel the delivery and enter it again without it.`);
      if (q !== cur.quantity && !changes.some((c) => c.itemId === cur.item_id)) changes.push({ itemId: cur.item_id, code: cur.item_code, delta: q - cur.quantity, from: cur.quantity, to: q, unitH: cur.unit_cost_h });
    }
    if (!changes.length) throw bad('Nothing was changed');
    const text = `Delivery #${r.id} corrected: ${note}`.slice(0, 200);
    C.averageAfterQuantity(db, user, { lines: changes.map((c) => ({ itemId: c.itemId, delta: c.delta, unitH: c.unitH })), what: `delivery #${r.id} corrected` });
    moveBack(db, user, { moves: changes, since: r.created_at, type: 'SUPPLIER_RECEIPT', refType: 'SUPPLIER_RECEIPT', refId: r.id, note: text });
    for (const c of changes) {
      db.prepare('UPDATE supplier_receipt_items SET quantity=? WHERE receipt_id=? AND item_id=?').run(c.to, r.id, c.itemId);
      db.prepare("UPDATE stock_lots SET quantity=? WHERE source_type='SUPPLIER_RECEIPT' AND source_id=? AND item_id=?").run(c.to, r.id, c.itemId);
    }
    poStatus(db, r.po_id);
    audit(db, user, 'RECEIPT_CORRECTED', 'supplier_receipt', r.id, `Receipt #${r.id} (${r.supplier_name}) quantities corrected: ${changes.map((c) => `${c.code} ${c.from}→${c.to}`).join(', ')} — ${note}`, changes);
    return require('./finance').getSupplierInvoice(db, user, r.id);
  });
}
function cancelDelivery(db, user, receiptId, { reason }) {
  const note = why(reason);
  return db.tx(() => {
    const r = openDelivery(db, user, receiptId);
    const text = `Delivery #${r.id} cancelled: ${note}`.slice(0, 200);
    C.averageAfterQuantity(db, user, { lines: r.lines.map((l) => ({ itemId: l.item_id, delta: -l.quantity, unitH: l.unit_cost_h })), what: `delivery #${r.id} cancelled` });
    moveBack(db, user, { moves: r.lines.map((l) => ({ itemId: l.item_id, code: l.item_code, delta: -l.quantity })), since: r.created_at, type: 'SUPPLIER_RECEIPT', refType: 'SUPPLIER_RECEIPT', refId: r.id, note: text });
    db.prepare('UPDATE supplier_receipts SET cancelled_at=?, cancelled_by=?, cancel_reason=? WHERE id=?').run(now(), user.id, note, r.id);
    poStatus(db, r.po_id);
    audit(db, user, 'RECEIPT_CANCELLED', 'supplier_receipt', r.id, `Receipt #${r.id} (${r.supplier_name}) cancelled — ${note}`);
    return require('./finance').getSupplierInvoice(db, user, r.id);
  });
}

// ───────────────────────── factory production ─────────────────────────
function cancelProduction(db, user, batchId, { reason }) {
  if (user.role !== MGR) throw new AppError(403, 'Only the factory manager records production');
  const note = why(reason);
  return db.tx(() => {
    const b = db.prepare('SELECT * FROM production_batches WHERE id=? AND warehouse_id=?').get(id(batchId, 'batch'), S.whOf(user));
    if (!b) throw notFound('Batch not found');
    if (b.cancelled_at) throw conflict('This batch is already cancelled');
    S.assertOpen(db, b.production_date);
    const lines = db.prepare('SELECT l.item_id, l.direction, l.quantity, i.item_code FROM production_lines l JOIN items i ON i.id=l.item_id WHERE l.batch_id=? ORDER BY l.id').all(b.id);
    const side = (d) => new Map(lines.filter((l) => l.direction === d).map((l) => [l.item_id, l.quantity]));
    const unitH = C.batchUnitCost(db, b.production_date, side(-1), side(1));
    C.averageAfterQuantity(db, user, { lines: lines.filter((l) => l.direction > 0).map((l) => ({ itemId: l.item_id, delta: -l.quantity, unitH })), what: `production #${b.id} cancelled` });
    moveBack(db, user, { moves: lines.map((l) => ({ itemId: l.item_id, code: l.item_code, delta: -l.direction * l.quantity, type: l.direction > 0 ? 'PRODUCTION_OUTPUT' : 'PRODUCTION_INPUT' })),
      since: b.created_at, refType: 'PRODUCTION', refId: b.id, note: `Production #${b.id} cancelled: ${note}`.slice(0, 200) });
    db.prepare('UPDATE production_batches SET cancelled_at=?, cancelled_by=?, cancel_reason=? WHERE id=?').run(now(), user.id, note, b.id);
    audit(db, user, 'PRODUCTION_CANCELLED', 'production', b.id, `Production #${b.id} cancelled — ${note}`);
    return { id: b.id, cancelled: true };
  });
}

// ───────────────────────── branch waste ─────────────────────────
function cancelWaste(db, user, wasteId, { reason }) {
  if (user.role !== BR) accounts(user);
  const note = why(reason);
  return db.tx(() => {
    const w = db.prepare('SELECT w.*, i.item_code FROM branch_waste w JOIN items i ON i.id=w.item_id WHERE w.id=?').get(id(wasteId, 'waste record'));
    if (!w || (user.role === BR && w.branch_id !== user.branch_id)) throw notFound('Waste record not found');
    if (db.prepare('SELECT 1 FROM branch_waste_cancelled WHERE waste_id=?').get(w.id)) throw conflict('This waste record is already cancelled');
    if (user.role === BR && w.waste_date < S.addDays(today(), -BRANCH_DAYS)) throw conflict(`This was more than ${BRANCH_DAYS} days ago. Ask accounts to cancel it.`);
    S.assertOpen(db, w.waste_date);
    db.prepare('INSERT INTO branch_waste_cancelled (waste_id, reason, cancelled_by, cancelled_at) VALUES (?,?,?,?)').run(w.id, note, user.id, now());
    audit(db, user, 'BRANCH_WASTE_CANCELLED', 'branch_waste', w.id, `Branch waste cancelled: ${w.item_code} ${w.quantity} (${w.waste_date}) — ${note}`);
    return { id: w.id, cancelled: true };
  });
}

module.exports = { correctDelivery, cancelDelivery, cancelProduction, cancelWaste };
