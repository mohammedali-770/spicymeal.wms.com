'use strict';
// Customers who buy on credit (catering, companies): their invoices, credit notes, the money received, what is still owed.
//   • The official tax invoice (e-invoice): once the ERP is linked to ZATCA (Branch POS → ZATCA), each invoice and credit note
//     is sent there and cleared before it is given to the customer (einvoice.js). Until then it comes from the other
//     e-invoicing system, and accounts record its number here.
//   • Money received is set against the oldest open invoices automatically, unless accounts choose the invoices.
//   • Nothing is deleted. A wrong invoice is cancelled by the CFO with a reason while nothing was received against it;
//     after that it is corrected with a credit note.
const S = require('./services');

const { AppError, bad, notFound, conflict, id, money, reqDate, audit, now, today, addDays } = S;
const ACC = 'ACCOUNTANT', CFO = 'CFO', ADM = 'ADMIN';
const str = (v, max) => (v === undefined || v === null ? null : String(v).trim().slice(0, max) || null);
const sar = (h) => (h / 100).toFixed(2);
const readOnly = (u) => { if (![ACC, CFO, ADM].includes(u.role)) throw new AppError(403, 'Accounts access only'); };
const accOnly = (u) => { if (u.role !== ACC) throw new AppError(403, 'Only accounts can do this'); };
const cfoOnly = (u) => { if (u.role !== CFO) throw new AppError(403, 'Only the CFO can do this'); };

const EI = () => require('./einvoice');
const DS = () => require('./directsales'); // goods sold from the warehouse or factory

// ───────────────────────── customers ─────────────────────────
const CFIELDS = ['name', 'vat_number', 'cr_number', 'contact_name', 'phone', 'email', 'address', 'name_ar', 'id_type', 'id_no', 'street', 'building', 'district', 'city', 'postal_code'];
function listCustomers(db, user) {
  readOnly(user);
  const open = openByCustomer(db), m = EI().mode(db), linked = m !== 'off';
  return db.prepare('SELECT * FROM customers ORDER BY active DESC, name').all().map((c) => ({ ...c, zatca_missing: linked ? EI().missingOf(c) : null, zatca_mode: m, ...(open.get(c.id) || { owed_h: 0, overdue_h: 0, open_invoices: 0 }) }));
}
function saveCustomer(db, user, custId, body) {
  accOnly(user);
  const v = {};
  for (const k of CFIELDS.slice(0, 7)) v[k] = str(body[k], k === 'address' ? 300 : 120);
  // the tax details; an older phone app that does not send them leaves them as they are
  const had = custId ? db.prepare('SELECT * FROM customers WHERE id=?').get(id(custId, 'customer')) || {} : {}, tax = {};
  for (const k of CFIELDS.slice(7)) tax[k] = body[k] === undefined ? had[k] : body[k];
  Object.assign(v, EI().customerFields(tax, str));
  if (!v.name) throw bad('Enter the customer name');
  if (v.vat_number && !/^\d{15}$/.test(v.vat_number)) throw bad('A Saudi VAT number has 15 digits');
  const days = body.credit_days === '' || body.credit_days == null ? null : Number(body.credit_days);
  if (days != null && (!Number.isInteger(days) || days < 0 || days > 365)) throw bad('Credit days must be between 0 and 365');
  const limit = money(body.credit_limit, 'credit limit');
  return db.tx(() => {
    if (custId) {
      const c = db.prepare('SELECT * FROM customers WHERE id=?').get(id(custId, 'customer'));
      if (!c) throw notFound('Customer not found');
      if (db.prepare('SELECT 1 FROM customers WHERE name=? AND id<>?').get(v.name, c.id)) throw conflict('Another customer has this name');
      const active = body.active === undefined ? c.active : body.active ? 1 : 0;
      db.prepare(`UPDATE customers SET ${CFIELDS.map((k) => `${k}=?`).join(', ')}, credit_days=?, credit_limit_h=?, active=? WHERE id=?`).run(...CFIELDS.map((k) => v[k]), days, limit, active, c.id);
      audit(db, user, 'CUSTOMER_UPDATED', 'customer', c.id, `Customer ${v.name} updated`);
      return { id: c.id };
    }
    if (db.prepare('SELECT 1 FROM customers WHERE name=?').get(v.name)) throw conflict('Another customer has this name');
    const nid = Number(db.prepare(`INSERT INTO customers (${CFIELDS.join(', ')}, credit_days, credit_limit_h, created_by, created_at) VALUES (${CFIELDS.map(() => '?').join(',')},?,?,?,?)`)
      .run(...CFIELDS.map((k) => v[k]), days, limit, user.id, now()).lastInsertRowid);
    audit(db, user, 'CUSTOMER_CREATED', 'customer', nid, `Customer ${v.name} added`);
    return { id: nid };
  });
}

// ───────────────────────── what is still owed ─────────────────────────
// open = total − credit notes against it − money set against it (cancelled receipts no longer count)
function invoiceOpen(db) {
  const credits = new Map(db.prepare("SELECT credit_of, SUM(total_h) s FROM cust_invoices WHERE kind='CREDIT' AND status='ISSUED' GROUP BY credit_of").all().map((r) => [r.credit_of, r.s]));
  const paid = new Map(db.prepare("SELECT a.invoice_id, SUM(a.amount_h) s FROM cust_allocations a JOIN cust_receipts r ON r.id=a.receipt_id WHERE r.status='POSTED' GROUP BY a.invoice_id").all().map((r) => [r.invoice_id, r.s]));
  return (inv) => ({ credited_h: credits.get(inv.id) || 0, received_h: paid.get(inv.id) || 0, open_h: inv.status === 'ISSUED' ? inv.total_h - (credits.get(inv.id) || 0) - (paid.get(inv.id) || 0) : 0 });
}
// What is left of a receipt (r): not set against an invoice and not paid back.
const REFUNDED = "COALESCE((SELECT SUM(x.amount_h) FROM cust_refund_lines x JOIN cust_refunds f ON f.id=x.refund_id WHERE x.receipt_id=r.id AND f.status='POSTED'),0)";
const LEFT = `r.amount_h - COALESCE((SELECT SUM(a.amount_h) FROM cust_allocations a WHERE a.receipt_id=r.id),0) - ${REFUNDED}`;
const unapplied = (db, customerId) => db.prepare(`SELECT r.id, r.number, ${LEFT} AS u FROM cust_receipts r WHERE r.customer_id=? AND r.status='POSTED' ORDER BY r.receipt_date, r.id`).all(customerId).filter((r) => r.u > 0);
function openByCustomer(db) {
  const t = today(), open = invoiceOpen(db), m = new Map();
  for (const i of db.prepare("SELECT * FROM cust_invoices WHERE kind='INVOICE' AND status='ISSUED'").all()) {
    const o = open(i).open_h;
    if (!m.has(i.customer_id)) m.set(i.customer_id, { owed_h: 0, overdue_h: 0, open_invoices: 0 });
    const x = m.get(i.customer_id);
    if (o > 0) { x.owed_h += o; x.open_invoices++; if ((i.due_date || i.invoice_date) < t) x.overdue_h += o; }
  }
  for (const r of db.prepare(`SELECT r.customer_id, ${LEFT} u FROM cust_receipts r WHERE r.status='POSTED'`).all()) {
    if (!r.u) continue;
    if (!m.has(r.customer_id)) m.set(r.customer_id, { owed_h: 0, overdue_h: 0, open_invoices: 0 });
    m.get(r.customer_id).owed_h -= r.u; // money received and not yet set against an invoice
  }
  return m;
}

// ───────────────────────── invoices and credit notes ─────────────────────────
function nextNumber(db, table, prefix) {
  const y = today().slice(0, 4);
  const last = db.prepare(`SELECT number FROM ${table} WHERE number LIKE ? ORDER BY id DESC LIMIT 1`).get(`${prefix}-${y}-%`);
  return `${prefix}-${y}-${String(last ? Number(last.number.split('-')[2]) + 1 : 1).padStart(4, '0')}`;
}
function readLines(db, list) {
  const lines = S.arr(list, 'lines');
  if (!lines.length) throw bad('Add at least one line');
  if (lines.length > 100) throw bad('At most 100 lines');
  const rate = require('./finance').getCompany(db).vat_rate_bp;
  return lines.map((l, i) => {
    const description = str(l?.description, 200);
    if (!description) throw bad(`Line ${i + 1}: describe what was sold`);
    const q = Number(String(l.quantity ?? '1').replace(/,/g, ''));
    if (!(q > 0) || q > 1e6 || Math.round(q * 1000) !== q * 1000) throw bad(`Line ${i + 1}: invalid quantity`);
    const price = money(l.unit_price, 'price');
    if (price == null) throw bad(`Line ${i + 1}: enter the price`);
    const vr = l.vat_rate === undefined || l.vat_rate === '' || l.vat_rate === null ? rate : Math.round(Number(l.vat_rate) * 100);
    if (!(vr >= 0 && vr <= 10000)) throw bad(`Line ${i + 1}: invalid VAT rate`);
    const amount = Math.round(q * price), vat = Math.round((amount * vr) / 10000);
    return { description, ...(l.name_ar ? { name_ar: str(l.name_ar, 200) } : {}), quantity: q, unit_price_h: price, vat_rate_bp: vr, amount_h: amount, vat_h: vat };
  });
}
// VAT of an invoice as ZATCA works it out: on the sum of the lines at each rate, not line by line (the two can differ by a halala).
function vatTotal(lines) {
  const by = new Map();
  for (const l of lines) by.set(l.vat_rate_bp, (by.get(l.vat_rate_bp) || 0) + l.amount_h);
  return [...by].reduce((s, [bp, h]) => s + Math.round((h * bp) / 10000), 0);
}
const INV_SELECT = `SELECT i.*, c.name AS customer_name, c.vat_number AS customer_vat, br.branch_name, a.code AS account_code, a.name_en AS account_en, a.name_ar AS account_ar,
    o.number AS credit_of_number, uc.name AS created_by_name FROM cust_invoices i JOIN customers c ON c.id=i.customer_id LEFT JOIN branches br ON br.id=i.branch_id
    LEFT JOIN gl_accounts a ON a.id=i.account_id LEFT JOIN cust_invoices o ON o.id=i.credit_of LEFT JOIN users uc ON uc.id=i.created_by`;
function listInvoices(db, user, { customer_id, status, from, to, open: onlyOpen } = {}) {
  readOnly(user);
  const w = [], p = [];
  if (customer_id) { w.push('i.customer_id=?'); p.push(id(customer_id, 'customer')); }
  if (status) { w.push('i.status=?'); p.push(String(status)); }
  if (from) { w.push('i.invoice_date>=?'); p.push(reqDate(from, 'from')); }
  if (to) { w.push('i.invoice_date<=?'); p.push(reqDate(to, 'to')); }
  const open = invoiceOpen(db), t = today(), zatca = EI().states(db);
  return db.prepare(`${INV_SELECT} ${w.length ? `WHERE ${w.join(' AND ')}` : ''} ORDER BY i.invoice_date DESC, i.id DESC LIMIT 1000`).all(...p)
    .map((i) => { const o = open(i); return { ...i, lines: undefined, ...o, zatca: zatca.get(i.id) || null, overdue: i.kind === 'INVOICE' && o.open_h > 0 && (i.due_date || i.invoice_date) < t }; })
    .filter((i) => !onlyOpen || (i.kind === 'INVOICE' && i.open_h > 0));
}
function getInvoice(db, user, invId) {
  readOnly(user);
  const i = db.prepare(`${INV_SELECT} WHERE i.id=?`).get(id(invId, 'invoice'));
  if (!i) throw notFound('Invoice not found');
  i.lines = JSON.parse(i.lines);
  Object.assign(i, invoiceOpen(db)(i));
  i.receipts = db.prepare(`SELECT r.id, r.number, r.receipt_date, r.status, a.amount_h FROM cust_allocations a JOIN cust_receipts r ON r.id=a.receipt_id WHERE a.invoice_id=? ORDER BY r.receipt_date`).all(i.id);
  i.credits = db.prepare(`SELECT id, number, invoice_date, total_h, status FROM cust_invoices WHERE credit_of=? ORDER BY id`).all(i.id);
  i.creditable_h = i.kind === 'INVOICE' && i.status === 'ISSUED' ? i.total_h - i.credited_h : 0; // a paid invoice can be credited too
  i.company = require('./finance').getCompany(db);
  i.customer = db.prepare('SELECT * FROM customers WHERE id=?').get(i.customer_id);
  i.sale = i.kind === 'INVOICE' ? DS().ofInvoice(db, i.id) : null;
  i.zatca = EI().view(db, i);
  i.zatca.can_send &&= user.role === ACC;
  i.can = { cancel: user.role === CFO && i.status === 'ISSUED' && !EI().issued(db, i.id) && !i.receipts.some((r) => r.status === 'POSTED') && !i.credits.some((c) => c.status === 'ISSUED'),
    credit: user.role === ACC && i.kind === 'INVOICE' && i.status === 'ISSUED' && i.creditable_h > 0 && !(i.zatca.mode === 'real' && ['PENDING', 'REJECTED'].includes(i.zatca.status)) }; // credited only once ZATCA has it
  i.can.return_goods = i.can.credit && !!i.sale && i.sale.lines.some((l) => l.quantity > l.returned);
  return i;
}
function incomeAccount(db, v) {
  if (v === undefined || v === null || v === '') return require('./ledger').accountFor(db, 'SALES_CATERING');
  const a = db.prepare('SELECT id, type, active FROM gl_accounts WHERE id=?').get(id(v, 'account'));
  if (!a || !a.active || a.type !== 'INCOME') throw bad('Choose an income account');
  return a.id;
}
// Over the credit limit: what the customer would owe with this invoice, against the limit set on the customer (audit MO-6).
// No limit (empty) means no check; a limit of 0 means cash only.
function overLimit(db, c, totalH) {
  if (c.credit_limit_h == null) return null;
  const owed = openByCustomer(db).get(c.id)?.owed_h || 0;
  return owed + totalH > c.credit_limit_h ? { owed_h: owed, limit_h: c.credit_limit_h, total_h: totalH } : null;
}
// Only the CFO issues an invoice that takes the customer over their credit limit. Accounts are stopped and the CFO is told.
function limitGate(db, user, c, totalH, link) {
  const over = overLimit(db, c, totalH);
  if (!over || user.role === CFO) return over;
  require('./notify').notify(db, require('./notify').roleUsers(db, CFO), { kind: 'REQUEST', title: `${c.name} is over their credit limit: an invoice of SAR ${sar(totalH)} waits for you`, body: 'Only the CFO can issue it. Open the customer to see what they owe.', link }, user);
  throw conflict(`This invoice takes ${c.name} over their credit limit of SAR ${sar(over.limit_h)} (they owe SAR ${sar(over.owed_h)} now). Only the CFO can issue it.`);
}
// limitChecked comes only from code that has already looked at the credit limit (directsales.js), never from the request body.
function createInvoice(db, user, body, { limitChecked = false } = {}) {
  if (![ACC, CFO].includes(user.role)) throw new AppError(403, 'Only accounts or the CFO can do this');
  const c = db.prepare('SELECT * FROM customers WHERE id=?').get(id(body.customer_id, 'customer'));
  if (!c || !c.active) throw bad('Customer not found');
  const date = reqDate(body.date || today(), 'invoice date');
  S.assertOpen(db, date);
  const due = body.due_date ? reqDate(body.due_date, 'due date') : addDays(date, c.credit_days ?? 0);
  if (due < date) throw bad('The due date cannot be before the invoice date');
  const branch = body.branch_id ? id(body.branch_id, 'branch') : null;
  if (branch && !db.prepare('SELECT 1 FROM branches WHERE id=?').get(branch)) throw bad('Branch not found');
  const lines = readLines(db, body.lines);
  const subtotal = lines.reduce((s, l) => s + l.amount_h, 0), vat = vatTotal(lines);
  if (subtotal <= 0) throw bad('The invoice total must be more than zero');
  EI().checkNew(db, c, lines, date);
  if (!limitChecked) limitGate(db, user, c, subtotal + vat, `#/customers/${c.id}`);
  return db.tx(() => {
    const ein = EI().typedNo(db, str(body.einvoice_no, 60));
    const acc = incomeAccount(db, body.account_id);
    if (ein && db.prepare("SELECT 1 FROM cust_invoices WHERE einvoice_no=? AND status='ISSUED'").get(ein)) throw conflict(`E-invoice ${ein} is already recorded`);
    const number = nextNumber(db, 'cust_invoices', 'CI');
    const nid = Number(db.prepare(`INSERT INTO cust_invoices (number, kind, einvoice_no, customer_id, invoice_date, due_date, branch_id, account_id, lines, subtotal_h, vat_h, total_h, notes, status, created_by, created_at)
      VALUES (?, 'INVOICE', ?,?,?,?,?,?,?,?,?,?,?, 'ISSUED', ?,?)`).run(number, ein, c.id, date, due, branch, acc, JSON.stringify(lines), subtotal, vat, subtotal + vat, str(body.notes, 500), user.id, now()).lastInsertRowid);
    audit(db, user, 'CUSTOMER_INVOICE', 'cust_invoice', nid, `${number} for ${c.name}: SAR ${sar(subtotal + vat)}`);
    applyUnallocated(db, user, c.id);
    EI().addInvoice(db, user, nid);
    return getInvoice(db, user, nid);
  });
}
// Money already paid that a credit note makes free again: it goes to the customer's other open invoices, and the rest can be paid back.
function freeMoney(db, invId, amount) {
  let left = amount;
  for (const a of db.prepare(`SELECT a.id, a.amount_h FROM cust_allocations a JOIN cust_receipts r ON r.id=a.receipt_id WHERE a.invoice_id=? AND r.status='POSTED' ORDER BY r.receipt_date DESC, r.id DESC`).all(invId)) {
    if (left <= 0) break;
    const n = Math.min(left, a.amount_h);
    if (n === a.amount_h) db.prepare('DELETE FROM cust_allocations WHERE id=?').run(a.id);
    else db.prepare('UPDATE cust_allocations SET amount_h=amount_h-? WHERE id=?').run(n, a.id);
    left -= n;
  }
}
// A credit note lowers what an invoice is owed (returned food, a discount after the fact, a mistake). For goods sold from the
// warehouse or factory, `returns` lists what came back: it is credited at the price it was sold for and put back in stock.
function createCredit(db, user, invId, body) {
  accOnly(user);
  return db.tx(() => {
    const inv = getInvoice(db, user, invId);
    if (inv.kind !== 'INVOICE' || inv.status !== 'ISSUED') throw conflict('A credit note is made against an issued invoice');
    const date = reqDate(body.date || today(), 'date');
    if (date < inv.invoice_date) throw bad('The credit note cannot be dated before the invoice');
    if (date > today()) throw bad('The date cannot be in the future');
    S.assertOpen(db, date);
    const ret = body.returns ? DS().returnLines(db, inv, body.returns) : null;
    const lines = ret ? ret.lines : readLines(db, body.lines);
    EI().checkCredit(db, inv, lines, str(body.einvoice_no, 60));
    const subtotal = lines.reduce((s, l) => s + l.amount_h, 0);
    // VAT on everything credited so far less what was credited before, so an invoice credited in parts adds up to it exactly: a few
    // halalas of rounding are never left behind, nor asked back twice. The part that ends its amount before VAT takes the rest.
    const before = db.prepare("SELECT lines, subtotal_h, vat_h FROM cust_invoices WHERE credit_of=? AND status='ISSUED'").all(inv.id), sum = (k) => before.reduce((n, c) => n + c[k], 0);
    const last = subtotal === inv.subtotal_h - sum('subtotal_h') && lines.every((l) => l.vat_rate_bp);
    const vat = Math.max(0, (last ? inv.vat_h : vatTotal([...before.flatMap((c) => JSON.parse(c.lines)), ...lines])) - sum('vat_h'));
    if (subtotal + vat > inv.creditable_h) throw conflict(`The credit note is more than what is left of ${inv.number} (SAR ${sar(inv.creditable_h)})`);
    const reason = str(body.reason, 300);
    if (!reason) throw bad('Say why the credit note is given');
    const number = nextNumber(db, 'cust_invoices', 'CN');
    const nid = Number(db.prepare(`INSERT INTO cust_invoices (number, kind, credit_of, einvoice_no, customer_id, invoice_date, due_date, branch_id, account_id, lines, subtotal_h, vat_h, total_h, notes, status, created_by, created_at)
      VALUES (?, 'CREDIT', ?,?,?,?,?,?,?,?,?,?,?,?, 'ISSUED', ?,?)`).run(number, inv.id, EI().typedNo(db, str(body.einvoice_no, 60), inv), inv.customer_id, date, date, inv.branch_id, inv.account_id, JSON.stringify(lines), subtotal, vat, subtotal + vat, reason, user.id, now()).lastInsertRowid);
    if (ret) DS().postReturn(db, user, ret, { id: nid, number });
    audit(db, user, 'CUSTOMER_CREDIT', 'cust_invoice', nid, `${number} against ${inv.number}: SAR ${sar(subtotal + vat)} — ${reason}`);
    if (subtotal + vat > inv.open_h) { freeMoney(db, inv.id, subtotal + vat - inv.open_h); applyUnallocated(db, user, inv.customer_id); }
    EI().addInvoice(db, user, nid);
    return getInvoice(db, user, nid);
  });
}
function cancelInvoice(db, user, invId, { reason }) {
  cfoOnly(user);
  return db.tx(() => {
    const i = getInvoice(db, user, invId);
    if (EI().issued(db, i.id)) throw conflict(i.kind === 'CREDIT' ? 'ZATCA has this credit note: it cannot be cancelled' : 'ZATCA has this invoice: it cannot be cancelled. Give a credit note instead.');
    if (!i.can.cancel) throw conflict('Only an issued invoice with no money received and no credit notes can be cancelled — give a credit note instead');
    const why = str(reason, 300);
    if (!why) throw bad('Say why it is cancelled');
    S.assertOpen(db, i.invoice_date);
    db.prepare("UPDATE cust_invoices SET status='CANCELLED', cancelled_by=?, cancelled_at=?, cancel_reason=? WHERE id=?").run(user.id, now(), why, i.id);
    DS().afterCancel(db, user, i, why);
    audit(db, user, 'CUSTOMER_INVOICE_CANCELLED', 'cust_invoice', i.id, `${i.number} cancelled: ${why}`);
    return getInvoice(db, user, i.id);
  });
}

// ───────────────────────── money received ─────────────────────────
function cashAccount(db, v) {
  const a = db.prepare('SELECT id, grp, active FROM gl_accounts WHERE id=?').get(id(v, 'bank or cash account'));
  if (!a || !a.active || a.grp !== 'CASH') throw bad('Choose the bank or cash account the money went into');
  return a.id;
}
function listReceipts(db, user, { customer_id } = {}) {
  readOnly(user);
  return db.prepare(`SELECT r.*, c.name AS customer_name, a.code AS account_code, a.name_en AS account_en, a.name_ar AS account_ar,
      COALESCE((SELECT SUM(x.amount_h) FROM cust_allocations x WHERE x.receipt_id=r.id),0) AS allocated_h, ${REFUNDED} AS refunded_h
    FROM cust_receipts r JOIN customers c ON c.id=r.customer_id JOIN gl_accounts a ON a.id=r.account_id ${customer_id ? 'WHERE r.customer_id=?' : ''} ORDER BY r.receipt_date DESC, r.id DESC LIMIT 1000`)
    .all(...(customer_id ? [id(customer_id, 'customer')] : []));
}
function addReceipt(db, user, body) {
  accOnly(user);
  const c = db.prepare('SELECT * FROM customers WHERE id=?').get(id(body.customer_id, 'customer'));
  if (!c) throw bad('Customer not found');
  const date = reqDate(body.date || today(), 'date');
  if (date > today()) throw bad('The date cannot be in the future');
  S.assertOpen(db, date);
  const amount = money(body.amount, 'amount');
  if (!amount) throw bad('Enter the amount received');
  return db.tx(() => {
    const acc = cashAccount(db, body.account_id);
    const number = nextNumber(db, 'cust_receipts', 'RV');
    const rid = Number(db.prepare(`INSERT INTO cust_receipts (number, customer_id, receipt_date, amount_h, account_id, reference, notes, status, created_by, created_at) VALUES (?,?,?,?,?,?,?, 'POSTED', ?,?)`)
      .run(number, c.id, date, amount, acc, str(body.reference, 80), str(body.notes, 300), user.id, now()).lastInsertRowid);
    const open = invoiceOpen(db);
    let left = amount;
    const ins = db.prepare('INSERT INTO cust_allocations (receipt_id, invoice_id, amount_h) VALUES (?,?,?)');
    if (Array.isArray(body.allocations) && body.allocations.length) {
      const seen = new Set();
      for (const x of body.allocations) {
        const inv = db.prepare("SELECT * FROM cust_invoices WHERE id=? AND customer_id=? AND kind='INVOICE' AND status='ISSUED'").get(id(x.invoice_id, 'invoice'), c.id);
        if (!inv) throw bad('Invoice not found for this customer');
        if (seen.has(inv.id)) throw bad('The same invoice is listed twice — enter one amount for each invoice');
        seen.add(inv.id);
        const a = money(x.amount, 'amount');
        if (!a) continue;
        if (a > open(inv).open_h) throw conflict(`More than is owed on ${inv.number}`);
        if (a > left) throw conflict('The amounts set against invoices are more than the money received');
        ins.run(rid, inv.id, a); left -= a;
      }
    }
    audit(db, user, 'CUSTOMER_RECEIPT', 'cust_receipt', rid, `${number} from ${c.name}: SAR ${sar(amount)}`);
    applyUnallocated(db, user, c.id);
    return { id: rid, number };
  });
}
// ───────────────────────── money received, from the bank statement ─────────────────────────
// Called by the bank statement (bank.js) inside its own transaction, after it has checked the line and who may match it.
// The receipt goes into the bank's own account in the books, so the line needs no other booking.
// invoice_ids: the invoices this money pays first, in order; anything left goes to the oldest open invoices.
function receiptFromBank(db, user, { customer_id, amount_h, date, bank_gl_id, reference, line_id, line_code, invoice_ids }) {
  const c = db.prepare('SELECT * FROM customers WHERE id=?').get(id(customer_id, 'customer'));
  if (!c) throw bad('Customer not found');
  S.assertOpen(db, date);
  const number = nextNumber(db, 'cust_receipts', 'RV');
  const rid = Number(db.prepare(`INSERT INTO cust_receipts (number, customer_id, receipt_date, amount_h, account_id, reference, notes, status, created_by, created_at, bank_line_id, bank_made)
    VALUES (?,?,?,?,?,?,?, 'POSTED', ?,?,?,1)`).run(number, c.id, date, amount_h, bank_gl_id, reference ? String(reference).slice(0, 80) : null, `From bank line ${line_code}`, user.id, now(), line_id).lastInsertRowid);
  const open = invoiceOpen(db);
  const ins = db.prepare('INSERT INTO cust_allocations (receipt_id, invoice_id, amount_h) VALUES (?,?,?)');
  let left = amount_h;
  const seen = new Set();
  for (const raw of Array.isArray(invoice_ids) ? invoice_ids : []) {
    const inv = db.prepare("SELECT * FROM cust_invoices WHERE id=? AND customer_id=? AND kind='INVOICE' AND status='ISSUED'").get(id(raw, 'invoice'), c.id);
    if (!inv) throw bad('Invoice not found for this customer');
    if (seen.has(inv.id)) continue;
    seen.add(inv.id);
    const a = Math.min(open(inv).open_h, left);
    if (a > 0) { ins.run(rid, inv.id, a); left -= a; }
  }
  audit(db, user, 'CUSTOMER_RECEIPT', 'cust_receipt', rid, `${number} from ${c.name}: SAR ${sar(amount_h)} — from bank line ${line_code}`);
  applyUnallocated(db, user, c.id);
  return { id: rid, number, customer_name: c.name };
}
// A receipt typed in by hand, now seen on the bank statement: it moves into that bank's account in the books.
function linkReceiptToBank(db, user, receiptId, { bank_gl_id, line_id, line_code }) {
  const r = db.prepare('SELECT * FROM cust_receipts WHERE id=?').get(id(receiptId, 'receipt'));
  if (!r || r.status !== 'POSTED') throw notFound('Receipt not found');
  if (r.bank_line_id) throw conflict(`${r.number} is already matched to a bank line`);
  if (r.account_id !== bank_gl_id) S.assertOpen(db, r.receipt_date);
  db.prepare('UPDATE cust_receipts SET bank_line_id=?, bank_made=0, pre_bank_account_id=?, account_id=? WHERE id=?').run(line_id, r.account_id, bank_gl_id, r.id);
  audit(db, user, 'CUSTOMER_RECEIPT_BANKED', 'cust_receipt', r.id, `${r.number} matched to bank line ${line_code}`);
  return r;
}
// Undoing the match: a receipt made from the line is cancelled (its invoices are open again); one typed in by hand goes back
// to the account it had, still recorded.
function unlinkBankReceipt(db, user, receiptId, reason) {
  const r = db.prepare('SELECT * FROM cust_receipts WHERE id=?').get(id(receiptId, 'receipt'));
  if (!r || !r.bank_line_id || r.status !== 'POSTED') throw notFound('This receipt is not matched to a bank line');
  if (r.bank_made) notRefunded(db, r);
  S.assertOpen(db, r.receipt_date);
  if (r.bank_made) {
    db.prepare("UPDATE cust_receipts SET status='CANCELLED', cancelled_by=?, cancelled_at=?, cancel_reason=? WHERE id=?").run(user.id, now(), `Bank match undone: ${reason}`, r.id);
    audit(db, user, 'CUSTOMER_RECEIPT_CANCELLED', 'cust_receipt', r.id, `${r.number} cancelled — its bank match was undone: ${reason}`);
  } else {
    db.prepare('UPDATE cust_receipts SET bank_line_id=NULL, account_id=COALESCE(pre_bank_account_id, account_id), pre_bank_account_id=NULL WHERE id=?').run(r.id);
    audit(db, user, 'CUSTOMER_RECEIPT_UNBANKED', 'cust_receipt', r.id, `${r.number} no longer matched to a bank line: ${reason}`);
  }
  return { cancelled: !!r.bank_made, number: r.number };
}

// ───────────────────────── money paid back ─────────────────────────
// Money that leaves the company is recorded by the CFO, like the payments to suppliers. At most what the customer has paid
// and is not owed on an invoice.
function notRefunded(db, r) {
  const f = db.prepare("SELECT f.number FROM cust_refund_lines x JOIN cust_refunds f ON f.id=x.refund_id WHERE x.receipt_id=? AND f.status='POSTED' LIMIT 1").get(r.id);
  if (f) throw conflict(`Some of this money was paid back (${f.number}). Cancel that refund first.`);
}
function listRefunds(db, user, { customer_id } = {}) {
  readOnly(user);
  return db.prepare(`SELECT f.*, c.name AS customer_name, a.code AS account_code, a.name_en AS account_en, a.name_ar AS account_ar, u.name AS created_by_name
    FROM cust_refunds f JOIN customers c ON c.id=f.customer_id JOIN gl_accounts a ON a.id=f.account_id LEFT JOIN users u ON u.id=f.created_by ${customer_id ? 'WHERE f.customer_id=?' : ''} ORDER BY f.refund_date DESC, f.id DESC LIMIT 1000`)
    .all(...(customer_id ? [id(customer_id, 'customer')] : []));
}
function addRefund(db, user, body) {
  cfoOnly(user);
  const c = db.prepare('SELECT * FROM customers WHERE id=?').get(id(body.customer_id, 'customer'));
  if (!c) throw bad('Customer not found');
  const date = reqDate(body.date || today(), 'date');
  if (date > today()) throw bad('The date cannot be in the future');
  S.assertOpen(db, date);
  const amount = money(body.amount, 'amount');
  if (!amount) throw bad('Enter the amount paid back');
  const reason = str(body.reason, 300);
  if (!reason) throw bad('Say why the money is paid back');
  return db.tx(() => {
    const free = unapplied(db, c.id), most = free.reduce((s, r) => s + r.u, 0);
    if (amount > most) throw conflict(`At most SAR ${sar(most)} can be paid back: money received that no invoice needs. For a paid invoice, make a credit note first.`);
    const acc = cashAccount(db, body.account_id);
    const number = nextNumber(db, 'cust_refunds', 'RF');
    const fid = Number(db.prepare(`INSERT INTO cust_refunds (number, customer_id, refund_date, amount_h, account_id, reference, reason, status, created_by, created_at) VALUES (?,?,?,?,?,?,?, 'POSTED', ?,?)`)
      .run(number, c.id, date, amount, acc, str(body.reference, 80), reason, user.id, now()).lastInsertRowid);
    const ins = db.prepare('INSERT INTO cust_refund_lines (refund_id, receipt_id, amount_h) VALUES (?,?,?)');
    let left = amount;
    for (const r of free.reverse()) { const n = Math.min(left, r.u); if (n > 0) { ins.run(fid, r.id, n); left -= n; } }
    audit(db, user, 'CUSTOMER_REFUND', 'cust_refund', fid, `${number} paid back to ${c.name}: SAR ${sar(amount)} — ${reason}`);
    return { id: fid, number };
  });
}
function cancelRefund(db, user, refundId, { reason }) {
  cfoOnly(user);
  return db.tx(() => {
    const f = db.prepare('SELECT * FROM cust_refunds WHERE id=?').get(id(refundId, 'refund'));
    if (!f) throw notFound('Refund not found');
    if (f.status !== 'POSTED') throw conflict('Already cancelled');
    const why = str(reason, 300);
    if (!why) throw bad('Say why it is cancelled');
    S.assertOpen(db, f.refund_date);
    db.prepare("UPDATE cust_refunds SET status='CANCELLED', cancelled_by=?, cancelled_at=?, cancel_reason=? WHERE id=?").run(user.id, now(), why, f.id);
    audit(db, user, 'CUSTOMER_REFUND_CANCELLED', 'cust_refund', f.id, `${f.number} cancelled: ${why}`);
    applyUnallocated(db, user, f.customer_id);
    return { ok: true };
  });
}

// Money received and not yet set against an invoice goes to the oldest open invoices of that customer.
function applyUnallocated(db, user, customerId) {
  const receipts = unapplied(db, customerId);
  if (!receipts.length) return 0;
  const open = invoiceOpen(db);
  const invs = db.prepare("SELECT * FROM cust_invoices WHERE customer_id=? AND kind='INVOICE' AND status='ISSUED' ORDER BY COALESCE(due_date, invoice_date), id").all(customerId)
    .map((i) => ({ ...i, left: open(i).open_h })).filter((i) => i.left > 0);
  const ins = db.prepare('INSERT INTO cust_allocations (receipt_id, invoice_id, amount_h) VALUES (?,?,?) ON CONFLICT(receipt_id, invoice_id) DO UPDATE SET amount_h=cust_allocations.amount_h+excluded.amount_h');
  let n = 0;
  for (const r of receipts) {
    for (const i of invs) {
      if (r.u <= 0) break;
      if (i.left <= 0) continue;
      const a = Math.min(r.u, i.left);
      ins.run(r.id, i.id, a); r.u -= a; i.left -= a; n++;
    }
  }
  return n;
}
function cancelReceipt(db, user, recId, { reason }) {
  cfoOnly(user);
  return db.tx(() => {
    const r = db.prepare('SELECT * FROM cust_receipts WHERE id=?').get(id(recId, 'receipt'));
    if (!r) throw notFound('Receipt not found');
    if (r.status !== 'POSTED') throw conflict('Already cancelled');
    notRefunded(db, r);
    const why = str(reason, 300);
    if (!why) throw bad('Say why it is cancelled');
    S.assertOpen(db, r.receipt_date);
    if (r.bank_line_id && db.prepare("SELECT 1 FROM gl_bank_posts WHERE line_id=? AND kind<>'REQUEST'").get(r.bank_line_id)) throw conflict('The rest of this bank line is booked in the books (Bank Lines to Book). Take it back out there first.');
    db.prepare("UPDATE cust_receipts SET status='CANCELLED', cancelled_by=?, cancelled_at=?, cancel_reason=? WHERE id=?").run(user.id, now(), why, r.id);
    audit(db, user, 'CUSTOMER_RECEIPT_CANCELLED', 'cust_receipt', r.id, `${r.number} cancelled: ${why}`);
    return { ok: true };
  });
}

// ───────────────────────── reports ─────────────────────────
// What each customer owes, by how late it is.
function aging(db, user, { date } = {}) {
  readOnly(user);
  const t = date ? reqDate(date, 'date') : today();
  const open = invoiceOpen(db);
  const rows = new Map();
  const B = ['current', 'd30', 'd60', 'd90', 'older'];
  for (const i of db.prepare(`SELECT i.*, c.name AS customer_name FROM cust_invoices i JOIN customers c ON c.id=i.customer_id WHERE i.kind='INVOICE' AND i.status='ISSUED' AND i.invoice_date<=?`).all(t)) {
    const o = open(i).open_h;
    if (o <= 0) continue;
    const late = Math.round((Date.parse(t) - Date.parse(i.due_date || i.invoice_date)) / 86400000);
    const b = late <= 0 ? 'current' : late <= 30 ? 'd30' : late <= 60 ? 'd60' : late <= 90 ? 'd90' : 'older';
    if (!rows.has(i.customer_id)) rows.set(i.customer_id, { customer_id: i.customer_id, customer_name: i.customer_name, total_h: 0, unapplied_h: 0, invoices: [], ...Object.fromEntries(B.map((k) => [k, 0])) });
    const r = rows.get(i.customer_id);
    r[b] += o; r.total_h += o; r.invoices.push({ id: i.id, number: i.number, invoice_date: i.invoice_date, due_date: i.due_date, open_h: o, days_late: Math.max(0, late) });
  }
  for (const [cid, x] of openByCustomer(db)) {
    const u = x.owed_h - (rows.get(cid)?.total_h || 0);
    if (u < 0 && rows.has(cid)) rows.get(cid).unapplied_h = -u;
  }
  const list = [...rows.values()].sort((a, b) => b.total_h - a.total_h);
  const totals = Object.fromEntries([...B, 'total_h'].map((k) => [k, list.reduce((s, r) => s + r[k], 0)]));
  return { date: t, buckets: B, rows: list, totals };
}
// A customer's account: invoices, credit notes and money received, with the running balance.
function statement(db, user, custId, { from, to } = {}) {
  readOnly(user);
  const c = db.prepare('SELECT * FROM customers WHERE id=?').get(id(custId, 'customer'));
  if (!c) throw notFound('Customer not found');
  const f = from ? reqDate(from, 'from') : '0000-01-01', t = to ? reqDate(to, 'to') : today();
  const moves = [];
  for (const i of db.prepare("SELECT * FROM cust_invoices WHERE customer_id=? AND status='ISSUED'").all(c.id)) moves.push({ date: i.invoice_date, ref: i.number, kind: i.kind, id: i.id, amount_h: i.kind === 'INVOICE' ? i.total_h : -i.total_h, einvoice_no: i.einvoice_no });
  for (const r of db.prepare("SELECT * FROM cust_receipts WHERE customer_id=? AND status='POSTED'").all(c.id)) moves.push({ date: r.receipt_date, ref: r.number, kind: 'RECEIPT', id: r.id, amount_h: -r.amount_h, reference: r.reference });
  for (const f of db.prepare("SELECT * FROM cust_refunds WHERE customer_id=? AND status='POSTED'").all(c.id)) moves.push({ date: f.refund_date, ref: f.number, kind: 'REFUND', id: f.id, amount_h: f.amount_h, reference: f.reference });
  moves.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.ref < b.ref ? -1 : 1));
  let bal = 0, opening = 0;
  const out = [];
  for (const m of moves) {
    if (m.date < f) { opening += m.amount_h; bal += m.amount_h; continue; }
    if (m.date > t) continue;
    bal += m.amount_h; out.push({ ...m, balance_h: bal });
  }
  return { customer: c, unapplied_h: unapplied(db, c.id).reduce((s, r) => s + r.u, 0), from: f === '0000-01-01' ? null : f, to: t, opening_h: opening, closing_h: bal, moves: out, company: require('./finance').getCompany(db) };
}

function glEntries(ctx) {
  const { db } = ctx;
  for (const i of db.prepare("SELECT i.*, c.name AS customer_name FROM cust_invoices i JOIN customers c ON c.id=i.customer_id WHERE i.status='ISSUED'").all()) {
    const s = i.kind === 'INVOICE' ? 1 : -1;
    // Lines at 0% are zero-rated sales. On an invoice that also has lines with VAT they get a VAT-return line of their own
    // (SALES_ZERO), so the VAT return does not count them as standard-rated; an invoice wholly at 0% keeps one line with no VAT.
    const zero = JSON.parse(i.lines || '[]').filter((l) => !l.vat_rate_bp).reduce((t, l) => t + (l.amount_h || 0), 0);
    const mixed = zero > 0 && zero < i.subtotal_h;
    ctx.add({ source: `CI:${i.id}`, date: i.invoice_date, ref: i.number, memo: `${i.kind === 'INVOICE' ? 'Invoice' : 'Credit note'} ${i.number} — ${i.customer_name}${i.einvoice_no ? ` (e-invoice ${i.einvoice_no})` : ''}`,
      lines: [{ a: ctx.acc('AR'), v: s * i.total_h, p: `C:${i.customer_id}` }, { a: i.account_id, v: -s * i.subtotal_h, b: i.branch_id },
        { a: ctx.acc('VAT_OUTPUT'), v: -s * i.vat_h, vb: 'SALES', base: s * (mixed ? i.subtotal_h - zero : i.subtotal_h) },
        ...(mixed ? [{ a: ctx.acc('VAT_OUTPUT'), v: 0, vb: 'SALES_ZERO', base: s * zero }] : [])] });
  }
  for (const r of db.prepare("SELECT r.*, c.name AS customer_name FROM cust_receipts r JOIN customers c ON c.id=r.customer_id WHERE r.status='POSTED'").all()) {
    ctx.add({ source: `CR:${r.id}`, date: r.receipt_date, ref: r.number, memo: `Money received from ${r.customer_name}${r.reference ? ` (ref ${r.reference})` : ''}`,
      lines: [{ a: r.account_id, v: r.amount_h }, { a: ctx.acc('AR'), v: -r.amount_h, p: `C:${r.customer_id}` }] });
  }
  for (const f of db.prepare("SELECT f.*, c.name AS customer_name FROM cust_refunds f JOIN customers c ON c.id=f.customer_id WHERE f.status='POSTED'").all()) {
    ctx.add({ source: `CF:${f.id}`, date: f.refund_date, ref: f.number, memo: `Money paid back to ${f.customer_name}${f.reference ? ` (ref ${f.reference})` : ''}`,
      lines: [{ a: ctx.acc('AR'), v: f.amount_h, p: `C:${f.customer_id}` }, { a: f.account_id, v: -f.amount_h }] });
  }
}

// what checks first and then saves runs under the write lock from start to end (locked.js)
const { locked } = require('./locked');
module.exports = { overLimit, limitGate, nextNumber, listRefunds, addRefund, cancelRefund, listCustomers, saveCustomer, listInvoices, getInvoice, createInvoice, createCredit, cancelInvoice, listReceipts, addReceipt, cancelReceipt, receiptFromBank, linkReceiptToBank, unlinkBankReceipt, aging, statement, applyUnallocated: locked(applyUnallocated), invoiceOpen, glEntries };
