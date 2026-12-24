'use strict';
// What changes the amount owed to a supplier besides deliveries and maintenance bills:
//   • goods returned to the supplier: a credit, taken off the next payment request (before VAT)
//   • equipment bought on credit (Fixed Assets): paid through a payment request too. Its amount already has its VAT, which
//     was booked when the asset was entered, so no VAT is added to it again
// and the check that finds one invoice number used in more than one section for the same supplier.
// All money is integer halalas.
const S = require('./services');

const { AppError, bad, notFound, conflict, id, money, audit, now } = S;
const LIVE_PR = "('SUBMITTED','APPROVED','PAID')";
const FIN = ['ACCOUNTANT', 'CFO'];

/** Goods returned that no live payment request has taken off yet. The amount is the last price this supplier charged for the
 *  item up to that day, else the item's cost price that day (null when neither is known: accounts type it). */
function openReturns(db, supplierId = null) {
  return db.prepare(`SELECT a.id, a.supplier_id, a.adj_date, a.quantity, a.reason, a.note, i.item_code, i.item_name, i.item_name_ar, i.unit, s.supplier_name,
      COALESCE((SELECT ri.unit_cost_h FROM supplier_receipt_items ri JOIN supplier_receipts r ON r.id=ri.receipt_id
          WHERE r.cancelled_at IS NULL AND r.supplier_id=a.supplier_id AND ri.item_id=a.item_id AND ri.unit_cost_h IS NOT NULL AND r.received_date<=a.adj_date ORDER BY r.received_date DESC, r.id DESC LIMIT 1), a.unit_cost_h) AS price_h
    FROM stock_adjustments a JOIN items i ON i.id=a.item_id JOIN suppliers s ON s.id=a.supplier_id
    WHERE a.kind='SUPPLIER_RETURN' ${supplierId ? 'AND a.supplier_id=?' : ''}
      AND NOT EXISTS (SELECT 1 FROM payment_request_returns x JOIN payment_requests pr ON pr.id=x.request_id WHERE x.adjustment_id=a.id AND pr.status IN ${LIVE_PR})
    ORDER BY a.adj_date, a.id`).all(...(supplierId ? [supplierId] : []))
    .map((r) => ({ ...r, amount_h: r.price_h === null ? null : r.price_h * r.quantity }));
}

/** Equipment bought on credit that no live payment request covers yet (amounts with VAT). */
function openAssets(db, supplierId = null) {
  return db.prepare(`SELECT f.id, f.code, f.name, f.supplier_id, f.acquired_date, f.invoice_no, f.cost_h + f.vat_h AS amount_h, s.supplier_name, s.payment_terms_days, s.payment_terms_day
    FROM fa_assets f JOIN suppliers s ON s.id=f.supplier_id
    WHERE f.funding='SUPPLIER' AND f.status<>'CANCELLED' AND f.paid_elsewhere_at IS NULL AND f.cost_h + f.vat_h > 0 ${supplierId ? 'AND f.supplier_id=?' : ''}
      AND NOT EXISTS (SELECT 1 FROM payment_request_assets x JOIN payment_requests pr ON pr.id=x.request_id WHERE x.asset_id=f.id AND pr.status IN ${LIVE_PR})
    ORDER BY f.acquired_date, f.id`).all(...(supplierId ? [supplierId] : []))
    .map((a) => ({ ...a, due_date: S.dueFrom(a.acquired_date, a), ready: !!a.invoice_no }));
}

function payableMore(db, user, { supplier_id }) {
  if (!FIN.includes(user.role)) throw new AppError(403, 'Accounts access only');
  const sid = id(supplier_id, 'supplier');
  const uses = usesOf(db, sid);
  return { returns: openReturns(db, sid), assets: openAssets(db, sid).map((a) => ({ ...a, same_number: uses(a.invoice_no, 'ASSET', a.id) })) };
}

/** The returns a new request takes off: those accounts chose (each with the amount the supplier credits), or, when the
 *  caller says nothing about returns, every priced one that fits, oldest first. `goods_h` is what they can come off. */
function chooseReturns(db, supplierId, chosen, goods_h) {
  const open = new Map(openReturns(db, supplierId).map((r) => [r.id, r]));
  if (!Array.isArray(chosen)) {
    const out = []; let left = goods_h;
    for (const r of open.values()) if (r.amount_h && r.amount_h < left) { out.push({ id: r.id, amount_h: r.amount_h }); left -= r.amount_h; }
    return out;
  }
  const out = [], seen = new Set();
  for (const c of chosen) {
    const rid = id(c && c.id, 'return'), r = open.get(rid);
    if (!r || seen.has(rid)) throw conflict('Goods returned to this supplier changed. Open the page again.');
    seen.add(rid);
    const amount = c.amount === undefined || c.amount === null || c.amount === '' ? r.amount_h : money(c.amount, 'amount credited');
    if (!amount) throw bad(`Enter the amount the supplier credits for ${r.item_code} returned on ${r.adj_date}`);
    out.push({ id: rid, amount_h: amount });
  }
  if (out.reduce((a, x) => a + x.amount_h, 0) > goods_h) throw bad('The goods returned are worth more than the invoices chosen. Add another invoice, or leave a return for the next request.');
  return out;
}
function chooseAssets(db, supplierId, ids) {
  const want = [...new Set((Array.isArray(ids) ? ids : []).map((x) => id(x, 'asset')))];
  const open = new Map(want.length ? openAssets(db, supplierId).map((a) => [a.id, a]) : []);
  return want.map((aid) => {
    const a = open.get(aid);
    if (!a) throw conflict('That equipment is no longer waiting to be paid for this supplier');
    if (!a.ready) throw bad(`${a.code} must have an invoice number before it can be requested`);
    return a;
  });
}
const requestReturns = (db, prId) => db.prepare(`SELECT a.id, a.adj_date, a.quantity, a.reason, i.item_code, i.item_name, i.item_name_ar, i.unit, x.amount_h
  FROM payment_request_returns x JOIN stock_adjustments a ON a.id=x.adjustment_id JOIN items i ON i.id=a.item_id WHERE x.request_id=? ORDER BY a.adj_date, a.id`).all(prId);
const requestAssets = (db, prId) => db.prepare(`SELECT f.id, f.code, f.name, f.acquired_date, f.invoice_no, x.amount_h
  FROM payment_request_assets x JOIN fa_assets f ON f.id=x.asset_id WHERE x.request_id=? ORDER BY f.acquired_date, f.id`).all(prId);
/** The live payment request an asset is in, or null. */
const assetRequest = (db, assetId) => db.prepare(`SELECT pr.id, pr.number, pr.status FROM payment_request_assets x JOIN payment_requests pr ON pr.id=x.request_id
  WHERE x.asset_id=? AND pr.status IN ${LIVE_PR} ORDER BY pr.id DESC LIMIT 1`).get(assetId) || null;

/** Equipment on credit that was paid outside payment requests (for example a bank line booked by hand): not asked for again. */
function assetPaidElsewhere(db, user, assetId, { note }) {
  if (user.role !== 'ACCOUNTANT') throw new AppError(403, 'Only accounts can do this');
  return db.tx(() => {
    const a = db.prepare('SELECT * FROM fa_assets WHERE id=?').get(id(assetId, 'asset'));
    if (!a) throw notFound('Asset not found');
    if (a.funding !== 'SUPPLIER' || a.status === 'CANCELLED') throw conflict('This asset is not owed to a supplier');
    if (a.paid_elsewhere_at) throw conflict('Already recorded as paid');
    const pr = assetRequest(db, a.id);
    if (pr) throw conflict(`This asset is in payment request ${pr.number}`);
    const why = String(note ?? '').trim().slice(0, 300);
    if (!why) throw bad('Say how and when it was paid');
    db.prepare('UPDATE fa_assets SET paid_elsewhere_at=?, paid_elsewhere_by=?, paid_elsewhere_note=?, updated_at=? WHERE id=?').run(now(), user.id, why, now(), a.id);
    audit(db, user, 'ASSET_PAID_ELSEWHERE', 'fa_asset', a.id, `${a.code} was paid outside payment requests: ${why}`);
    return { ok: true };
  });
}

/** In the books: a request that takes returned goods off settles them against what we owe. The goods left stock at cost
 *  price; the difference to what the supplier credits is a price difference. */
function glReturns(ctx) {
  const by = new Map();
  for (const r of ctx.db.prepare(`SELECT pr.id, pr.number, pr.supplier_id, pr.created_at, pr.pay_supplier_name, x.amount_h, a.item_id, a.quantity, a.adj_date, a.warehouse_id
      FROM payment_request_returns x JOIN payment_requests pr ON pr.id=x.request_id JOIN stock_adjustments a ON a.id=x.adjustment_id WHERE pr.status IN ${LIVE_PR} ORDER BY x.id`).all()) {
    if (!by.has(r.id)) by.set(r.id, { ...r, lines: [] });
    const v = r.quantity * ctx.cost.at(r.item_id, r.adj_date), p = `S:${r.supplier_id}`;
    by.get(r.id).lines.push({ a: ctx.acc('AP'), v: r.amount_h, p }, { a: ctx.acc('SUPPLIER_CLAIMS'), v: -v, p }, { a: ctx.acc('PPV'), v: v - r.amount_h, w: r.warehouse_id });
  }
  for (const e of by.values()) {
    ctx.add({ source: `PRR:${e.id}`, date: new Date(Date.parse(e.created_at) + 3 * 3600e3).toISOString().slice(0, 10), ref: e.number, memo: `Goods returned, taken off ${e.number} — ${e.pay_supplier_name || ''}`, lines: e.lines });
  }
}

// ───────────────────────── one invoice number, used twice ─────────────────────────
const norm = (s) => String(s || '').toUpperCase().replace(/[\s\-_/.]/g, '').replace(/^0+(?=\d)/, '');
/** The other suppliers on the list that share this supplier's VAT number: one company entered twice (two bank accounts,
 *  two branches). An invoice of one of them may be entered under the other. */
const siblings = (db, supplierId) => db.prepare(`SELECT id, supplier_name FROM suppliers WHERE id<>? AND vat_number IS NOT NULL AND TRIM(vat_number)<>''
  AND TRIM(vat_number)=(SELECT TRIM(vat_number) FROM suppliers WHERE id=?) ORDER BY id`).all(supplierId, supplierId);
/** For one supplier: (invoice number, kind, id) → where else that number is recorded, under this supplier or under another supplier
 *  with the same VAT number. It warns and never blocks: one invoice can rightly cover two maintenance jobs. */
function usesOf(db, supplierId) {
  const m = new Map();
  const put = (r) => {
    const k = norm(r.invoice_no);
    if (!k) return;
    if (!m.has(k)) m.set(k, []);
    m.get(k).push({ kind: r.kind, id: r.id, date: r.d, supplier_name: r.supplier_name || null, href: `${{ INVOICE: 'invoices', MAINTENANCE: 'maintenance', RECURRING: 'due-payments', ASSET: 'fixed-assets' }[r.kind]}/${r.id}` });
  };
  for (const r of db.prepare(`SELECT 'INVOICE' AS kind, id, received_date AS d, invoice_no FROM supplier_receipts WHERE cancelled_at IS NULL AND supplier_id=? AND invoice_no IS NOT NULL
      UNION ALL SELECT 'MAINTENANCE', id, substr(COALESCE(done_at, requested_at),1,10), invoice_no FROM maint_jobs WHERE contractor_id=? AND invoice_no IS NOT NULL AND status NOT IN ('CANCELLED','REJECTED')
      UNION ALL SELECT 'RECURRING', o.id, o.due_date, o.invoice_no FROM payment_occurrences o JOIN recurring_payments rp ON rp.id=o.recurring_payment_id WHERE rp.supplier_id=? AND o.invoice_no IS NOT NULL AND o.cancelled=0
      UNION ALL SELECT 'ASSET', id, acquired_date, invoice_no FROM fa_assets WHERE supplier_id=? AND invoice_no IS NOT NULL AND status<>'CANCELLED'`).all(supplierId, supplierId, supplierId, supplierId)) put(r);
  for (const s of siblings(db, supplierId)) {
    for (const r of db.prepare("SELECT 'INVOICE' AS kind, id, received_date AS d, invoice_no FROM supplier_receipts WHERE cancelled_at IS NULL AND supplier_id=? AND invoice_no IS NOT NULL").all(s.id)) put({ ...r, supplier_name: s.supplier_name });
  }
  return (no, kind, recId) => (m.get(norm(no)) || []).filter((x) => x.kind !== kind || x.id !== recId);
}

module.exports = { openReturns, openAssets, payableMore, chooseReturns, chooseAssets, requestReturns, requestAssets, assetRequest, assetPaidElsewhere, glReturns, usesOf, siblings };
