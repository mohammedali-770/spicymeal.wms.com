'use strict';
// Supplier Accounts: one page per supplier for accounts — what we owe them in the books, their invoices (deliveries) and
// where each one is, payment requests and payments, recurring bills, and a statement with a running balance.
// Read only: every change is still made on its own screen (Supplier Invoices, Payment Requests, Bank Statement…).
// All money is integer halalas.
const S = require('./services');
const F = require('./finance');
const GL = require('./ledger');
const GR = require('./glreports');
const OW = require('./supplierowed');

const { AppError, bad, notFound, id, reqDate, today, addDays } = S;
const canSee = (u) => { if (!['ACCOUNTANT', 'CFO', 'ADMIN'].includes(u.role)) throw new AppError(403, 'Accounts access only'); };
const ACTIVE = "('SUBMITTED','APPROVED','PAID')";

// what the books say each supplier is owed (credit balances are negative in the books)
function bookBalances(db, date) {
  const m = new Map();
  for (const r of db.prepare("SELECT party, SUM(amount_h) s FROM gl_lines WHERE party LIKE 'S:%' AND d<=? GROUP BY party").all(date)) m.set(Number(r.party.slice(2)), -r.s);
  return m;
}
// supplier invoices not yet in a live payment request, by supplier: checked (ready to request) and not checked yet
function unrequested(db) {
  const m = new Map();
  for (const r of db.prepare(`SELECT r.supplier_id, r.matched_at IS NOT NULL AS checked, COUNT(*) n, COALESCE(SUM((SELECT SUM(ri.quantity * ri.unit_cost_h) FROM supplier_receipt_items ri WHERE ri.receipt_id=r.id)),0) h
      FROM supplier_receipts r WHERE r.cancelled_at IS NULL AND NOT EXISTS (SELECT 1 FROM payment_request_receipts x JOIN payment_requests pr ON pr.id=x.request_id WHERE x.receipt_id=r.id AND pr.status IN ${ACTIVE})
      GROUP BY r.supplier_id, checked`).all()) {
    if (!m.has(r.supplier_id)) m.set(r.supplier_id, { ready_count: 0, ready_h: 0, to_check_count: 0, to_check_h: 0 });
    const x = m.get(r.supplier_id);
    if (r.checked) { x.ready_count += r.n; x.ready_h += r.h; } else { x.to_check_count += r.n; x.to_check_h += r.h; }
  }
  // still owed from before the books started: ready to request, amounts with VAT
  const SPL = require('./supplierload');
  for (const o of SPL.openInvoices(db)) {
    if (!SPL.STILL_OPEN.includes(o.state)) continue;
    if (!m.has(o.supplier_id)) m.set(o.supplier_id, { ready_count: 0, ready_h: 0, to_check_count: 0, to_check_h: 0 });
    m.get(o.supplier_id).ready_count++; m.get(o.supplier_id).ready_h += o.left_h;
  }
  // equipment bought on credit is ready to request too; goods returned come off
  const at = (sid) => { if (!m.has(sid)) m.set(sid, { ready_count: 0, ready_h: 0, to_check_count: 0, to_check_h: 0 }); return m.get(sid); };
  for (const a of OW.openAssets(db)) { const x = at(a.supplier_id); if (a.ready) { x.ready_count++; x.ready_h += a.amount_h; } else { x.to_check_count++; x.to_check_h += a.amount_h; } }
  for (const r of OW.openReturns(db)) at(r.supplier_id).ready_h -= r.amount_h || 0;
  return m;
}

// money that left for a supplier: payment requests paid, and payments of the supplier's recurring bills (the books take both off what we owe)
const PAID_SQL = `SELECT supplier_id, paid_date AS d, total_h AS h FROM payment_requests WHERE status='PAID'
  UNION ALL SELECT rp.supplier_id, p.paid_date, p.amount_h FROM occurrence_payments p JOIN payment_occurrences o ON o.id=p.occurrence_id
    JOIN recurring_payments rp ON rp.id=o.recurring_payment_id WHERE p.reversed_at IS NULL AND rp.supplier_id IS NOT NULL`;

function listSupplierAccounts(db, user, { search, show } = {}) {
  canSee(user);
  GL.sync(db);
  const t = today(), yearStart = `${t.slice(0, 4)}-01-01`;
  const owed = bookBalances(db, t), open = unrequested(db);
  const waiting = new Map(db.prepare("SELECT supplier_id, COUNT(*) n, SUM(total_h) h FROM payment_requests WHERE status IN ('SUBMITTED','APPROVED') GROUP BY supplier_id").all().map((r) => [r.supplier_id, r]));
  const paid = new Map(db.prepare(`SELECT supplier_id, MAX(d) last, SUM(CASE WHEN d>=? THEN h ELSE 0 END) year_h FROM (${PAID_SQL}) x GROUP BY supplier_id`).all(yearStart).map((r) => [r.supplier_id, r]));
  const bought = new Map(db.prepare(`SELECT r.supplier_id, COUNT(*) n, MAX(r.received_date) last FROM supplier_receipts r WHERE r.cancelled_at IS NULL GROUP BY r.supplier_id`).all().map((r) => [r.supplier_id, r]));
  const scores = require('./supplierscore').scoreMap(db, user);
  const q = String(search || '').trim().toLowerCase().slice(0, 80);
  let rows = db.prepare('SELECT id, supplier_name, active, payment_terms_days, payment_terms_day, iban FROM suppliers ORDER BY supplier_name').all().map((s) => {
    const o = open.get(s.id) || { ready_count: 0, ready_h: 0, to_check_count: 0, to_check_h: 0 };
    const w = waiting.get(s.id), p = paid.get(s.id), b = bought.get(s.id);
    return { id: s.id, supplier_name: s.supplier_name, active: s.active, payment_terms_days: s.payment_terms_days, payment_terms_day: s.payment_terms_day, has_iban: !!s.iban,
      owed_h: owed.get(s.id) || 0, ...o, waiting_count: w?.n || 0, waiting_h: w?.h || 0, paid_year_h: p?.year_h || 0, last_paid: p?.last || null,
      invoices: b?.n || 0, last_delivery: b?.last || null, score: scores[s.id] ?? null };
  });
  if (q) rows = rows.filter((r) => r.supplier_name.toLowerCase().includes(q));
  if (show !== 'ALL') rows = rows.filter((r) => r.owed_h || r.invoices || r.ready_count || r.ready_h || r.to_check_h || r.waiting_count || r.paid_year_h);
  rows.sort((a, b) => b.owed_h - a.owed_h || a.supplier_name.localeCompare(b.supplier_name));
  const sum = (k) => rows.reduce((a, r) => a + r[k], 0);
  return { today: t, score_days: require('./supplierscore').RULES.days, rows, totals: { owed_h: sum('owed_h'), ready_h: sum('ready_h'), to_check_h: sum('to_check_h'), waiting_h: sum('waiting_h'), paid_year_h: sum('paid_year_h') } };
}

const STATE = (r) => (r.request_status === 'PAID' ? 'PAID' : r.request_status ? 'IN_REQUEST' : r.matched_at ? 'MATCHED' : r.unpriced || !r.invoice_no ? 'INCOMPLETE' : 'TO_CHECK');
function getSupplierAccount(db, user, supplierId, q = {}) {
  canSee(user);
  const s = db.prepare('SELECT * FROM suppliers WHERE id=?').get(id(supplierId, 'supplier'));
  if (!s) throw notFound('Supplier not found');
  const t = today();
  const from = q.from ? reqDate(q.from, 'from') : addDays(t, -90), to = q.to ? reqDate(q.to, 'to') : t;
  if (from > to) throw bad('"From" date must be on or before "To" date');
  GL.sync(db);
  const owed = bookBalances(db, t).get(s.id) || 0;
  // every invoice still open, whatever its date, and the rest within the dates
  const invoices = db.prepare(`SELECT r.id, r.received_date, r.invoice_no, r.matched_at, w.name AS source_name, ${F.receiptTotalsSql()}
    FROM supplier_receipts r JOIN warehouses w ON w.id=r.warehouse_id WHERE r.supplier_id=? AND r.cancelled_at IS NULL ORDER BY r.received_date DESC, r.id DESC LIMIT 2000`).all(s.id)
    .map((r) => ({ ...r, state: STATE(r), total_h: r.total_h || 0 }))
    .filter((r) => r.state !== 'PAID' || (r.received_date >= from && r.received_date <= to));
  const requests = db.prepare(`SELECT pr.id, pr.number, pr.status, pr.subtotal_h, pr.vat_h, pr.total_h, pr.due_date, pr.created_at, pr.approved_at, pr.paid_date, pr.payment_ref, pr.paid_from, pr.needs_owner, pr.owner_approved_at,
      (SELECT l.code FROM gl_bank_posts g JOIN bank_lines l ON l.id=g.line_id WHERE g.pr_id=pr.id AND g.kind='REQUEST') AS bank_line_code,
      (SELECT g.line_id FROM gl_bank_posts g WHERE g.pr_id=pr.id AND g.kind='REQUEST') AS bank_line_id
    FROM payment_requests pr WHERE pr.supplier_id=? AND (pr.status IN ('SUBMITTED','APPROVED') OR substr(COALESCE(pr.paid_date, pr.created_at),1,10) BETWEEN ? AND ?) ORDER BY pr.id DESC LIMIT 500`).all(s.id, from, to);
  const RC = require('./recurring');
  const bills = db.prepare(`${RC.internal.OCC_SELECT} WHERE rp.supplier_id=? AND o.cancelled=0 AND o.due_date<=? ORDER BY o.due_date DESC LIMIT 300`).all(s.id, addDays(t, 60))
    .map((o) => RC.internal.decorate(o, t)).filter((o) => o.status !== 'PAID' || (o.due_date >= from && o.due_date <= to))
    .map((o) => ({ id: o.id, code: o.code, name: o.name, period_key: o.period_key, due_date: o.due_date, status: o.status, amount_h: o.estimated ? o.expected_amount_h : o.payable_h, outstanding_h: o.outstanding_h, estimated: !!o.estimated, invoice_no: o.invoice_no }));
  const statement = GR.partyLedger(db, user, { party: `S:${s.id}`, from, to });
  const openInv = invoices.filter((r) => r.state !== 'PAID');
  const opening = require('./supplierload').openInvoices(db, s.id);
  const returns = OW.openReturns(db, s.id), assets = OW.openAssets(db, s.id);
  const sum = (list, k) => list.reduce((a, r) => a + (r[k] || 0), 0);
  const overdue = requests.filter((r) => ['SUBMITTED', 'APPROVED'].includes(r.status) && r.due_date && r.due_date < t);
  return {
    supplier: { id: s.id, supplier_name: s.supplier_name, active: s.active, vat_number: s.vat_number, cr_number: s.cr_number, contact_name: s.contact_name, phone: s.phone, email: s.email,
      address: s.address, bank_name: s.bank_name, iban: s.iban, payment_terms_days: s.payment_terms_days, payment_terms_day: s.payment_terms_day },
    today: t, from, to,
    summary: { owed_h: owed, open_invoices: openInv.length, to_check_h: sum(openInv.filter((r) => ['TO_CHECK', 'INCOMPLETE'].includes(r.state)), 'total_h') + sum(assets.filter((a) => !a.ready), 'amount_h'),
      ready_h: sum(openInv.filter((r) => r.state === 'MATCHED'), 'total_h') + sum(assets.filter((a) => a.ready), 'amount_h') - sum(returns, 'amount_h') + sum(opening.filter((o) => require('./supplierload').STILL_OPEN.includes(o.state)), 'left_h'), waiting_h: sum(requests.filter((r) => ['SUBMITTED', 'APPROVED'].includes(r.status)), 'total_h'),
      overdue_h: sum(overdue, 'total_h'), paid_in_range_h: db.prepare(`SELECT COALESCE(SUM(h),0) s FROM (${PAID_SQL}) x WHERE supplier_id=? AND d BETWEEN ? AND ?`).get(s.id, from, to).s,
      bills_due_h: sum(bills.filter((b) => b.status !== 'PAID'), 'outstanding_h') },
    invoices, opening, returns, assets, requests, bills,
    statement: { opening_h: -statement.opening_h, closing_h: -statement.closing_h, rows: statement.rows.map((r) => ({ d: r.d, ref: r.ref, memo: r.memo, entry_id: r.entry_id, code: r.code,
      charged_h: r.amount_h < 0 ? -r.amount_h : 0, paid_h: r.amount_h > 0 ? r.amount_h : 0, balance_h: -r.balance_h })) },
  };
}

module.exports = { listSupplierAccounts, getSupplierAccount };
