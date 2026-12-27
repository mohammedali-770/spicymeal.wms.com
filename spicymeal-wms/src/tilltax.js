'use strict';
// Branch POS: the full tax invoice of a sale to a company. ZATCA: a sale to a company or to someone registered for VAT needs one
// from SAR 1,000 (without VAT) up, and a company may ask for one below that. A person who is not registered always gets the
// simplified invoice the till signs itself (poszatca.js).
//
//   • The till sends the buyer's details with the sale and signs nothing for it. The ERP's own invoicing unit (einvoice.js) makes
//     the invoice when the sale arrives and ZATCA clears it; the till, or the office, then prints it for the customer.
//   • pos_tax_docs lists what is due: the invoice of the sale, and a credit note for its void and for each refund. The signed
//     documents are in zatca_docs (source TILL). A credit note is made only once ZATCA has taken the invoice it lowers.
//   • Details that are missing, or that ZATCA refused, are corrected at the till or in the office, and it is sent again.
//   • A practice sale gets none. A sale made while a ZATCA test system was chosen is never sent as a real one (env).
const S = require('./services');
const X = require('./zatcaxml');
const PZ = require('./poszatca');
const EI = require('./einvoice');
const { locked } = require('./locked');

const { bad, conflict, notFound, audit, now } = S;
const DONE = ['CLEARED', 'WARNING'];
const FIELDS = { name: 120, vat_number: 20, id_type: 3, id_no: 20, street: 120, building: 4, district: 80, city: 80, postal_code: 5 };

/** The buyer a till sent with a sale, kept as typed: a sale is never refused for it (what is wrong is corrected later). */
function buyerFrom(b, env) {
  if (!b || typeof b !== 'object') return null;
  const v = Object.fromEntries(Object.entries(FIELDS).map(([k, n]) => [k, String(b[k] ?? '').trim().slice(0, n)]));
  return JSON.stringify({ ...v, env: ['sandbox', 'simulation', 'production'].includes(b.env) ? b.env : env });
}
const asCustomer = (b) => ({ ...b, name_ar: b.name });
/** A buyer's details as ZATCA wants them; throws what is wrong. A company's register number is an ID type of its own here. */
function checked(db, body) {
  const crn = body.id_type === 'CRN' && body.id_no, no = String(body.id_no || '').replace(/[\s-]/g, '');
  const v = EI.customerFields({ ...body, name_ar: body.name, ...(crn ? { id_type: '', id_no: '' } : {}) }, (x, n) => String(x ?? '').trim().slice(0, n) || null);
  if (crn && !/^\d{10}$/.test(no)) throw bad('The commercial registration number has 10 digits');
  const { name_ar, ...rest } = v, b = { name: name_ar, ...rest, vat_number: String(body.vat_number || '').replace(/[\s-]/g, ''), ...(crn ? { id_type: 'CRN', id_no: no } : {}) };
  for (const k of Object.keys(FIELDS)) b[k] = b[k] || '';
  const miss = EI.missingOf(asCustomer(b));
  if (miss) throw bad(`ZATCA needs more details of this customer. Add to the customer: ${miss.join(', ')}`);
  if (b.vat_number && b.vat_number === PZ.settings(db).vat_number) throw bad('This is our own VAT number. Enter the customer’s');
  return b;
}
const problemOf = (db, b) => { try { checked(db, b); return null; } catch (e) { if (!e.status) throw e; return e.message; } };

/** Writes down the documents a sale needs, when it arrives, is voided or refunded. Inside the caller's transaction. */
function due(db, orderId, refundId = null) {
  const o = db.prepare('SELECT * FROM pos_orders WHERE id=?').get(orderId);
  if (!o.buyer || o.training || !o.total_h) return;
  const { env } = JSON.parse(o.buyer), has = db.prepare('SELECT 1 FROM pos_tax_docs WHERE order_id=? AND kind=? AND COALESCE(refund_id,0)=?');
  const add = (kind, refund) => {
    if (!has.get(o.id, kind, refund || 0)) db.prepare('INSERT INTO pos_tax_docs (order_id, refund_id, kind, number, env, created_at) VALUES (?,?,?,?,?,?)').run(o.id, refund, kind, require('./receivables').nextNumber(db, 'pos_tax_docs', kind === 'CREDIT' ? 'TC' : 'TI'), env, now());
  };
  add('INVOICE', null);
  if (refundId ? db.prepare('SELECT amount_h FROM pos_refunds WHERE id=?').get(refundId).amount_h : o.status !== 'PAID') add('CREDIT', refundId);
}

/** The lines as ZATCA wants them, from menu prices that have VAT inside: the same sums as the till's own invoices. */
function contentOf(lines, discountH) {
  const rows = lines.map((l) => {
    const adds = l.addons ? JSON.parse(l.addons) : [], gross = l.unit_price_h + adds.reduce((n, a) => n + a.price_h, 0), price = gross - Math.round((gross * 15) / 115), net = price * l.qty;
    const name = `${X.itemName(l.name_en || l.name_ar, l.name_ar)}${l.size ? ` (${l.size})` : ''}${adds.length ? ` + ${adds.map((a) => X.itemName(a.name || a.name_ar, a.name_ar)).join('، ')}` : ''}`.slice(0, 1000);
    return { name, qty: l.qty, price_h: price, net_h: net, vat_h: Math.round((net * X.VAT_BP) / 10000), gross };
  });
  const total = rows.reduce((n, r) => n + r.gross * r.qty, 0) - discountH, gap = rows.reduce((n, r) => n + r.net_h, 0) - Math.round((total * 100) / 115);
  return { lines: rows.map(({ gross, ...r }) => r), allowance_h: Math.max(0, gap), charge_h: Math.max(0, -gap), payable_h: total, ...(discountH ? {} : { rounding_only: true }) };
}
const payCode = (db, orderId) => (db.prepare("SELECT 1 FROM pos_payments WHERE order_id=? AND method='CARD' LIMIT 1").get(orderId) ? '48' : '10');
const invoiceOf = (db, orderId) => db.prepare("SELECT * FROM pos_tax_docs WHERE order_id=? AND kind='INVOICE'").get(orderId);
const latest = (db, t) => db.prepare("SELECT * FROM zatca_docs WHERE source='TILL' AND source_id=? AND env=? ORDER BY id DESC LIMIT 1").get(t.id, t.env);

/** Makes and signs one document that is due. Inside the caller's transaction. */
function write(db, user, t) {
  const o = db.prepare('SELECT * FROM pos_orders WHERE id=?').get(t.order_id), b = JSON.parse(o.buyer);
  const refund = t.refund_id ? db.prepare('SELECT * FROM pos_refunds WHERE id=?').get(t.refund_id) : null;
  const lines = refund ? db.prepare('SELECT l.*, r.qty AS back FROM pos_refund_lines r JOIN pos_order_lines l ON l.id=r.order_line_id WHERE r.refund_id=? ORDER BY l.seq').all(refund.id).map((l) => ({ ...l, qty: l.back }))
    : db.prepare('SELECT * FROM pos_order_lines WHERE order_id=? ORDER BY seq').all(o.id);
  const credit = t.kind === 'CREDIT', at = refund ? refund.created_at : credit ? o.status_at : o.created_at;
  EI.addDoc(db, user, 'TILL', t.id, { kind: t.kind, number: t.number, supplyDate: X.riyadh(at).date, buyer: EI.buyerOf(asCustomer(b)), paymentCode: payCode(db, o.id),
    ...contentOf(lines, refund ? refund.gross_h - refund.amount_h : o.discount_h), ...(credit ? { creditFor: invoiceOf(db, o.id).number, reason: refund ? refund.reason : o.status_reason } : {}) });
}
/** Makes every document that is due and can be made now. A sale voided before its invoice was made needs none. */
function make(db) {
  if (EI.mode(db) === 'off') return 0;
  const rows = db.prepare(`SELECT t.*, o.created_by, o.buyer FROM pos_tax_docs t JOIN pos_orders o ON o.id=t.order_id
      WHERE t.env=? AND t.problem IS NULL AND NOT EXISTS (SELECT 1 FROM zatca_docs d WHERE d.source='TILL' AND d.source_id=t.id)
        AND (CASE WHEN t.kind='INVOICE' THEN o.status='PAID' ELSE EXISTS (SELECT 1 FROM pos_tax_docs i JOIN zatca_docs d ON d.source='TILL' AND d.source_id=i.id WHERE i.order_id=o.id AND i.kind='INVOICE' AND d.status IN ('CLEARED','WARNING')) END)
      ORDER BY t.id LIMIT 50`).all(PZ.settings(db).env);
  let made = 0;
  for (const t of rows) {
    db.tx(() => {
      if (latest(db, t)) return; // another run made it meanwhile
      const problem = t.kind === 'INVOICE' ? problemOf(db, JSON.parse(t.buyer)) : null;
      if (problem) { db.prepare('UPDATE pos_tax_docs SET problem=? WHERE id=?').run(problem, t.id); return; }
      write(db, { id: t.created_by }, t);
      made += 1;
    });
  }
  return made;
}
/** Makes what is due and sends it to ZATCA; once an invoice is cleared, the credit notes that waited for it follow at once. */
async function run(db, opts) {
  make(db);
  let n = await EI.clearPending(db, opts);
  if (make(db)) n += await EI.clearPending(db, opts);
  return n;
}

// ───────────────────────── what the till and the office see ─────────────────────────
/** Where a document stands: PENDING, CLEARED, WARNING, REJECTED, or why there is none yet. */
function stateOf(db, t, o, d = latest(db, t)) {
  if (d && !(d.status === 'REJECTED' && t.kind === 'INVOICE' && o.status !== 'PAID')) return d.status;
  if (o.status !== 'PAID' && !DONE.includes(latest(db, invoiceOf(db, o.id))?.status) && latest(db, invoiceOf(db, o.id))?.status !== 'PENDING') return 'NOT_ISSUED';
  if (t.env !== PZ.settings(db).env) return 'OLD_ENV';
  if (EI.mode(db) === 'off') return 'NOT_LINKED'; // the link comes first: details can only be sent with one
  return t.problem ? 'DETAILS' : 'PENDING';
}
function rowOf(db, t, o) {
  const d = latest(db, t), state = stateOf(db, t, o, d);
  return { id: t.id, kind: t.kind, number: t.number, state, test: t.env !== 'production', problem: state === 'DETAILS' ? t.problem : state === 'OLD_ENV' && t.env === 'production' ? 'This is a real sale. Choose the real ZATCA environment again to send its invoice' : null, messages: d?.result ? JSON.parse(d.result).messages : [],
    issued_at: d?.issued_at || null, can_fix: t.kind === 'INVOICE' && ['DETAILS', 'REJECTED'].includes(state), can_resend: t.kind === 'CREDIT' && state === 'REJECTED', xml: !!d };
}
/** Everything printed on the invoice, for the till's receipt printer. */
function slipOf(d) {
  const x = JSON.parse(d.data), a = X.amounts(x);
  return { kind: d.kind, number: d.number, issued_at: d.issued_at, supply_date: x.supplyDate, seller: x.seller, buyer: x.buyer, lines: x.lines, allowance_h: a.allowance, charge_h: a.charge, taxable_h: a.taxable, vat_h: a.vat,
    rounding_h: a.rounding, payable_h: a.payable, rounding_only: !!x.rounding_only, credit_for: x.creditFor || null, reason: x.reason || null, qr: d.qr, test: d.env !== 'production' };
}
const docsOf = (db, o) => db.prepare('SELECT * FROM pos_tax_docs WHERE order_id=? ORDER BY id').all(o.id).map((t) => ({ ...rowOf(db, t, o), t }));
/** A sale's tax invoice and credit notes, for the till that asks (any till of the same branch). */
function forTill(db, till, uuid) {
  const o = db.prepare('SELECT * FROM pos_orders WHERE uuid=?').get(String(uuid || '').toLowerCase());
  if (!o || o.branch_id !== till.branch_id || !o.buyer) throw notFound('This sale has no tax invoice to a company');
  const { env, ...buyer } = JSON.parse(o.buyer);
  return { buyer, docs: docsOf(db, o).map(({ t, ...r }) => ({ ...r, slip: DONE.includes(r.state) ? slipOf(latest(db, t)) : null })) };
}
/** For the office's view of one sale. */
const forSale = (db, o) => (o.buyer ? { buyer: JSON.parse(o.buyer), docs: docsOf(db, o).map(({ t, ...r }) => r) } : null);

/** A company's details by its VAT number: from our customers, else from an earlier sale ZATCA accepted. Only by the whole number, never as a list. */
function lookup(db, vat) {
  const no = String(vat || '').replace(/\D/g, '');
  if (!/^3\d{13}3$/.test(no)) throw bad('The VAT number has 15 digits and starts and ends with 3');
  const c = db.prepare('SELECT * FROM customers WHERE vat_number=? ORDER BY id DESC LIMIT 1').get(no);
  const from = (x) => ({ found: true, buyer: Object.fromEntries(Object.keys(FIELDS).map((k) => [k, x[k] || ''])) });
  if (c && !EI.missingOf(c)) { const b = EI.buyerOf(c); return from({ ...c, name: b.name, id_type: b.idType, id_no: b.idNo }); }
  const o = db.prepare("SELECT buyer FROM pos_orders o WHERE buyer LIKE ? AND EXISTS (SELECT 1 FROM pos_tax_docs t JOIN zatca_docs d ON d.source='TILL' AND d.source_id=t.id WHERE t.order_id=o.id AND d.status IN ('CLEARED','WARNING')) ORDER BY id DESC LIMIT 1").get(`%"vat_number":"${no}"%`);
  return o ? from(JSON.parse(o.buyer)) : { found: false, buyer: null };
}

const LINK_FIRST = 'Link the invoices to companies to ZATCA first (Branch POS → ZATCA), then send this again';
/** The buyer's details put right after ZATCA refused the invoice, or when some were missing: it is sent (again) with them. */
const fix = locked((db, user, id, body = {}) => {
  const t = db.prepare("SELECT * FROM pos_tax_docs WHERE id=? AND kind='INVOICE'").get(S.id(id, 'invoice'));
  if (!t) throw notFound('Invoice not found');
  const o = db.prepare('SELECT * FROM pos_orders WHERE id=?').get(t.order_id), state = stateOf(db, t, o);
  if (state === 'NOT_LINKED' || (state === 'REJECTED' && t.env === PZ.settings(db).env && EI.mode(db) === 'off')) throw conflict(LINK_FIRST);
  if (!['DETAILS', 'REJECTED'].includes(state) || EI.mode(db) === 'off' || t.env !== PZ.settings(db).env) throw conflict('This invoice cannot be sent to ZATCA now');
  const b = checked(db, body);
  db.prepare('UPDATE pos_orders SET buyer=? WHERE id=?').run(JSON.stringify({ ...b, env: t.env }), o.id);
  db.prepare('UPDATE pos_tax_docs SET problem=NULL WHERE id=?').run(t.id);
  write(db, user, t);
  audit(db, user, 'POS_TAX_INVOICE_FIXED', 'pos_order', o.id, `${t.number} (${o.order_no}): the company’s details corrected, sent to ZATCA`);
  return { ok: true };
});
/** A credit note ZATCA refused goes again, after the office put right what it named (its company is the invoice's, which was accepted). */
const resend = locked((db, user, id) => {
  const t = db.prepare("SELECT * FROM pos_tax_docs WHERE id=? AND kind='CREDIT'").get(S.id(id, 'invoice'));
  if (!t) throw notFound('Invoice not found');
  const o = db.prepare('SELECT * FROM pos_orders WHERE id=?').get(t.order_id);
  if (EI.mode(db) === 'off' && t.env === PZ.settings(db).env) throw conflict(LINK_FIRST);
  if (stateOf(db, t, o) !== 'REJECTED' || EI.mode(db) === 'off' || t.env !== PZ.settings(db).env) throw conflict('This invoice cannot be sent to ZATCA now');
  write(db, user, t);
  audit(db, user, 'POS_CREDIT_NOTE_SENT_AGAIN', 'pos_order', o.id, `${t.number} sent to ZATCA`);
});
/** The same, from the till that has the customer in front of it. */
function fixFromTill(db, user, till, uuid, body) {
  const s = forTill(db, till, uuid), t = s.docs.find((d) => d.kind === 'INVOICE');
  return fix(db, user, t.id, body);
}

const LIST = `SELECT t.*, o.status AS order_status, o.order_no, o.created_at AS sold_at, o.total_h, o.buyer, b.branch_name, r.amount_h AS back_h FROM pos_tax_docs t JOIN pos_orders o ON o.id=t.order_id JOIN branches b ON b.id=o.branch_id LEFT JOIN pos_refunds r ON r.id=t.refund_id`;
const listRow = (db, r) => {
  const b = JSON.parse(r.buyer);
  return { ...rowOf(db, r, { id: r.order_id, status: r.order_status }), order_id: r.order_id, order_no: r.order_no, branch_name: r.branch_name, sold_at: r.sold_at, total_h: r.back_h ?? r.total_h, buyer_name: b.name, buyer_vat: b.vat_number || b.id_no };
};
/** The office's list: the newest 200, and every older real one that is not finished, so it can always be found and finished. */
function list(db) {
  const rows = db.prepare(`${LIST} ORDER BY t.id DESC LIMIT 200`).all(), ids = new Set(rows.map((r) => r.id));
  return [...rows, ...unfinished(db).filter((r) => !ids.has(r.id)).reverse()].map((r) => listRow(db, r));
}
function get(db, id) {
  const r = db.prepare(`${LIST} WHERE t.id=?`).get(S.id(id, 'invoice'));
  if (!r) throw notFound('Invoice not found');
  const { env, ...buyer } = JSON.parse(r.buyer), row = listRow(db, r);
  return { ...row, buyer, html: DONE.includes(row.state) ? EI.taxHtml(latest(db, r)) : null };
}
function xmlFile(db, id) {
  const t = db.prepare('SELECT * FROM pos_tax_docs WHERE id=?').get(S.id(id, 'invoice')), d = t && latest(db, t);
  if (!d) throw notFound('This invoice was not sent to ZATCA');
  return { name: PZ._fileName(d.xml, d.number), mime: 'application/xml', download: Buffer.from(d.cleared_xml || d.xml) };
}
/** Real documents a sale still needs and ZATCA has not taken, whatever is chosen or linked now. Not a sale voided before its invoice was
 *  made, and not a credit note that still waits for its invoice: that one is on the list itself. */
function unfinished(db) {
  const doc = (id, st) => `EXISTS (SELECT 1 FROM zatca_docs d WHERE d.source='TILL' AND d.source_id=${id} AND d.env='production' AND d.replaced_by IS NULL AND d.status IN (${st}))`, done = "'CLEARED','WARNING'";
  return db.prepare(`${LIST} WHERE t.env='production' AND NOT ${doc('t.id', done)} AND (CASE WHEN t.kind='INVOICE' THEN o.status='PAID' OR ${doc('t.id', "'PENDING'")}
      ELSE EXISTS (SELECT 1 FROM pos_tax_docs i WHERE i.order_id=t.order_id AND i.kind='INVOICE' AND ${doc('i.id', done)}) END) ORDER BY t.id`).all();
}
/** The tax details are about to change (einvoice.js). Real sales are finished before the real environment is left. Before another VAT number,
 *  only what can be finished now: without a link nothing can, and a wrong number may be why there is none. */
function detailsMoved(db, envMoves) {
  const open = unfinished(db).filter((r) => envMoves || ['DETAILS', 'PENDING'].includes(listRow(db, r).state));
  if (open.length) throw conflict('Some real sales to companies at the tills have no finished tax invoice yet. Finish them first, then change this. They are on this page under “Tax invoices to companies from the tills”.');
}
/** Real invoices ZATCA refused, that lack details, or that have waited for an hour for any other reason (Fix First). */
function stuck(db) {
  const hour = new Date(Date.now() - 3600e3).toISOString();
  return unfinished(db).map((r) => ({ ...listRow(db, r), created_at: r.created_at })).filter((r) => ['DETAILS', 'REJECTED'].includes(r.state) || r.created_at < hour);
}

module.exports = { buyerFrom, due, run, make, forTill, forSale, fixFromTill, lookup, fix, resend, list, get, xmlFile, detailsMoved, stuck };
