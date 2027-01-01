'use strict';
// Finance planning: what is owed and when (payables calendar), monthly budgets against actual
// spending, the second-approval limit for large payments, and checking a supplier's statement
// against our own records. All money is integer halalas (1 SAR = 100).
const S = require('./services');
const F = require('./finance');
const OW = require('./supplierowed');

const { AppError, money, audit, id, reqDate, bad, notFound, now, today, addDays, dueFrom } = S;
const ACC = 'ACCOUNTANT', CFO = 'CFO', ADM = 'ADMIN';
const finOnly = (u) => { if (![ACC, CFO].includes(u.role)) throw new AppError(403, 'Accounts access only'); };
const sar = (h) => (h / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const isMonth = (m) => typeof m === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(m);
const monthEnd = (m) => { const [y, mo] = m.split('-').map(Number); return new Date(Date.UTC(y, mo, 0)).toISOString().slice(0, 10); };
const RIYADH = (col) => `date(${col}, '+3 hours')`;
const setMeta = (db, key, value) => db.prepare('INSERT INTO app_meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run(key, String(value));
const withVat = (h, bp) => h + Math.round((h * bp) / 10000);

// ───────────────────────── second approval for large payments ─────────────────────────
const paymentSettings = (db) => ({ owner_approval_above_h: F.ownerLimit(db) });
function setPaymentSettings(db, admin, body) {
  if (admin.role !== ADM) throw new AppError(403, 'Only the administrator can do this');
  const limit = money(body.owner_approval_above, 'limit'); // empty = switched off
  const before = F.ownerLimit(db);
  setMeta(db, 'pay.owner_approval_above_h', limit === null ? '' : limit);
  if (before !== limit) audit(db, admin, 'SETTINGS_CHANGED', 'settings', null, limit === null ? 'Payments: second approval switched off' : `Payments: administrator approval needed above SAR ${sar(limit)}`);
  return paymentSettings(db);
}
const waitingOwnerCount = (db) => db.prepare("SELECT COUNT(*) n FROM payment_requests WHERE status='APPROVED' AND needs_owner=1 AND owner_approved_at IS NULL").get().n;

// ───────────────────────── payables calendar ─────────────────────────
// Everything owed to suppliers and contractors that is not paid yet, with the day it falls due:
// payment requests in progress, supplier invoices not yet in a request, and contractor bills.
function payables(db, user) {
  finOnly(user);
  const t = today();
  const bp = F.getCompany(db).vat_rate_bp;
  const rows = [];
  for (const p of db.prepare(`SELECT pr.id, pr.number, pr.status, pr.total_h, pr.due_date, pr.needs_owner, pr.owner_approved_at, pr.supplier_id, s.supplier_name
      FROM payment_requests pr JOIN suppliers s ON s.id=pr.supplier_id WHERE pr.status IN ('SUBMITTED','APPROVED')`).all()) {
    rows.push({ kind: 'REQUEST', ref: p.number, href: `requests/${p.id}`, supplier_id: p.supplier_id, supplier_name: p.supplier_name, due_date: p.due_date, amount_h: p.total_h,
      stage: p.status === 'SUBMITTED' ? 'WAITING_CFO' : p.needs_owner && !p.owner_approved_at ? 'WAITING_OWNER' : 'TO_PAY' });
  }
  for (const r of db.prepare(`SELECT r.id, r.received_date, r.invoice_no, r.matched_at, r.supplier_id, s.supplier_name, s.payment_terms_days, s.payment_terms_day, ${F.receiptTotalsSql()}
      FROM supplier_receipts r JOIN suppliers s ON s.id=r.supplier_id
      WHERE r.cancelled_at IS NULL AND NOT EXISTS (SELECT 1 FROM payment_request_receipts x JOIN payment_requests pr ON pr.id=x.request_id WHERE x.receipt_id=r.id AND pr.status IN ${F.ACTIVE_PR})`).all()) {
    rows.push({ kind: 'INVOICE', ref: r.invoice_no || `#${r.id}`, href: `invoices/${r.id}`, supplier_id: r.supplier_id, supplier_name: r.supplier_name, date: r.received_date,
      due_date: dueFrom(r.received_date, r),
      amount_h: r.unpriced || r.total_h == null ? null : withVat(r.total_h, bp), estimated: true,
      stage: r.matched_at ? 'CHECKED' : r.unpriced || !r.invoice_no ? 'NEEDS_DETAILS' : 'TO_CHECK' });
  }
  for (const j of db.prepare(`SELECT j.id, j.number, j.invoice_no, j.cost_h, j.matched_at, ${RIYADH('j.done_at')} AS done_date, j.contractor_id, s.supplier_name, s.payment_terms_days, s.payment_terms_day
      FROM maint_jobs j JOIN suppliers s ON s.id=j.contractor_id
      WHERE j.cost_h IS NOT NULL AND j.status IN ('DONE','CLOSED')
        AND NOT EXISTS (SELECT 1 FROM payment_request_jobs x JOIN payment_requests pr ON pr.id=x.request_id WHERE x.job_id=j.id AND pr.status IN ${F.ACTIVE_PR})`).all()) {
    rows.push({ kind: 'MAINTENANCE', ref: j.number, href: `maintenance/${j.id}`, supplier_id: j.contractor_id, supplier_name: j.supplier_name, date: j.done_date,
      due_date: dueFrom(j.done_date, j),
      amount_h: withVat(j.cost_h, bp), estimated: true, stage: j.matched_at ? 'CHECKED' : !j.invoice_no ? 'NEEDS_DETAILS' : 'TO_CHECK' });
  }
  // still owed from before the books started: the amount is known, VAT included
  const SPL = require('./supplierload');
  for (const o of SPL.openInvoices(db).filter((x) => SPL.STILL_OPEN.includes(x.state))) {
    rows.push({ kind: 'OPENING', ref: o.invoice_no, href: `supplier-accounts/${o.supplier_id}`, supplier_id: o.supplier_id, supplier_name: o.supplier_name, date: o.invoice_date, due_date: o.due_date, amount_h: o.left_h, estimated: false, stage: 'CHECKED' });
  }
  // equipment bought on credit (its amount has its VAT already), and goods returned, which come off what we pay
  for (const a of OW.openAssets(db)) {
    rows.push({ kind: 'ASSET', ref: a.invoice_no || a.code, title: a.name, href: `fixed-assets/${a.id}`, supplier_id: a.supplier_id, supplier_name: a.supplier_name, date: a.acquired_date,
      due_date: dueFrom(a.acquired_date, a), amount_h: a.amount_h, estimated: false, stage: a.ready ? 'CHECKED' : 'NEEDS_DETAILS' });
  }
  for (const r of OW.openReturns(db)) {
    rows.push({ kind: 'RETURN', ref: r.item_code, title: r.item_name, href: `supplier-accounts/${r.supplier_id}`, supplier_id: r.supplier_id, supplier_name: r.supplier_name, date: r.adj_date, due_date: null,
      amount_h: r.amount_h === null ? null : -withVat(r.amount_h, bp), estimated: true, stage: 'TO_TAKE_OFF' });
  }
  // recurring payments (rent, salaries, bills…): everything overdue and what falls due in the next 30 days
  // a variable bill with no estimate and no invoice yet: its amount is not known (null), never shown as 0
  for (const o of require('./recurring').openForPayables(db, t)) {
    rows.push({ kind: 'RECURRING', ref: o.code, href: `due-payments/${o.id}`, supplier_id: o.supplier_id, supplier_name: o.payee, title: o.name, due_date: o.due_date, amount_h: o.estimated && !o.payable_h ? null : o.outstanding_h,
      estimated: o.estimated, stage: o.estimated ? 'ESTIMATE' : o.paid_h > 0 ? 'PART_PAID' : 'TO_PAY' });
  }
  const week = addDays(t, 6), next = addDays(t, 13);
  for (const r of rows) r.bucket = !r.due_date ? 'NO_DATE' : r.due_date < t ? 'OVERDUE' : r.due_date <= week ? 'THIS_WEEK' : r.due_date <= next ? 'NEXT_WEEK' : 'LATER';
  rows.sort((a, b) => (a.due_date || '9999').localeCompare(b.due_date || '9999') || a.supplier_name.localeCompare(b.supplier_name));
  const buckets = {};
  for (const k of ['OVERDUE', 'THIS_WEEK', 'NEXT_WEEK', 'LATER', 'NO_DATE']) buckets[k] = { count: 0, amount_h: 0 };
  const sup = new Map();
  let total = 0, unpriced = 0, unknown = 0;
  for (const r of rows) {
    buckets[r.bucket].count++; buckets[r.bucket].amount_h += r.amount_h || 0; total += r.amount_h || 0;
    if (r.amount_h == null) { if (r.kind === 'RECURRING') unknown++; else unpriced++; }
    const key = r.supplier_id ?? `x:${r.supplier_name}`;
    const g = sup.get(key) || { supplier_id: r.supplier_id, supplier_name: r.supplier_name, count: 0, amount_h: 0, overdue_h: 0, next_due: null };
    g.count++; g.amount_h += r.amount_h || 0; if (r.bucket === 'OVERDUE') g.overdue_h += r.amount_h || 0;
    if (r.due_date && (!g.next_due || r.due_date < g.next_due)) g.next_due = r.due_date;
    sup.set(key, g);
  }
  return { today: t, vat_rate_bp: bp, rows, buckets, total_h: total, unpriced, amount_unknown: unknown, recurring_h: rows.filter((r) => r.kind === 'RECURRING').reduce((a, r) => a + (r.amount_h || 0), 0), by_supplier: [...sup.values()].sort((a, b) => b.amount_h - a.amount_h),
    no_terms: db.prepare('SELECT COUNT(*) n FROM suppliers WHERE active=1 AND payment_terms_days IS NULL AND payment_terms_day IS NULL').get().n };
}

// ───────────────────────── budgets ─────────────────────────
const AREAS = [['WAREHOUSE', 'Warehouse purchases'], ['FACTORY', 'Factory purchases'], ['MAINTENANCE', 'Maintenance']];
const budgetFor = (db, month, area) => db.prepare('SELECT month, amount_h FROM budgets WHERE area=? AND month<=? ORDER BY month DESC LIMIT 1').get(area, month);

// Spending is before VAT: priced supplier deliveries received in the month, and maintenance jobs finished in it.
// "On order" (current month only) is what approved purchase orders still have to deliver.
function budgetReport(db, user, { month } = {}) {
  finOnly(user);
  const m = month || today().slice(0, 7);
  if (!isMonth(m)) throw bad('Invalid month');
  const from = `${m}-01`, to = monthEnd(m);
  const current = m === today().slice(0, 7);
  const bought = (wh) => db.prepare(`SELECT COALESCE(SUM(ri.quantity * ri.unit_cost_h),0) AS h, COALESCE(SUM(ri.unit_cost_h IS NULL),0) AS unpriced
    FROM supplier_receipt_items ri JOIN supplier_receipts r ON r.id=ri.receipt_id AND r.cancelled_at IS NULL WHERE r.warehouse_id=? AND r.received_date BETWEEN ? AND ?`).get(wh, from, to);
  const onOrder = (wh) => (current ? db.prepare(`SELECT COALESCE(SUM(MAX(pi.quantity - COALESCE((SELECT SUM(ri.quantity) FROM supplier_receipt_items ri JOIN supplier_receipts r ON r.id=ri.receipt_id AND r.cancelled_at IS NULL
      WHERE r.po_id=pi.po_id AND ri.item_id=pi.item_id),0), 0) * pi.unit_price_h),0) AS h
    FROM purchase_order_items pi JOIN purchase_orders po ON po.id=pi.po_id WHERE po.warehouse_id=? AND po.status IN ('APPROVED','PARTIALLY_RECEIVED')`).get(wh).h : 0);
  const maint = db.prepare(`SELECT COALESCE(SUM(cost_h),0) AS h FROM maint_jobs WHERE status IN ('DONE','CLOSED') AND cost_h IS NOT NULL AND ${RIYADH('done_at')} BETWEEN ? AND ?`).get(from, to).h;
  const spent = { WAREHOUSE: bought(1), FACTORY: bought(2), MAINTENANCE: { h: maint, unpriced: 0 } };
  const order = { WAREHOUSE: onOrder(1), FACTORY: onOrder(2), MAINTENANCE: 0 };
  const areas = AREAS.map(([area, label]) => {
    const b = budgetFor(db, m, area);
    const used = spent[area].h + order[area];
    return { area, label, budget_h: b ? b.amount_h : null, carried_from: b && b.month !== m ? b.month : null, spent_h: spent[area].h, on_order_h: order[area], unpriced: spent[area].unpriced,
      remaining_h: b ? b.amount_h - used : null, used_pct: b && b.amount_h ? Math.round((used / b.amount_h) * 100) : null, over: !!b && used > b.amount_h };
  });
  const sum = (k) => areas.reduce((a, x) => a + (x[k] || 0), 0);
  return { month: m, current, areas, can_edit: user.role === CFO,
    totals: { budget_h: areas.some((a) => a.budget_h != null) ? sum('budget_h') : null, spent_h: sum('spent_h'), on_order_h: sum('on_order_h') } };
}

function setBudgets(db, user, { month, lines }) {
  if (user.role !== CFO) throw new AppError(403, 'Only the CFO can set budgets');
  if (!isMonth(month)) throw bad('Invalid month');
  if (!Array.isArray(lines) || !lines.length) throw bad('Nothing to save');
  return db.tx(() => {
    const parts = [];
    for (const l of lines) {
      const area = AREAS.find(([a]) => a === l.area);
      if (!area) throw bad('Unknown budget area');
      const amount = money(l.amount, 'budget');
      if (amount === null) { db.prepare('DELETE FROM budgets WHERE month=? AND area=?').run(month, area[0]); continue; }
      db.prepare(`INSERT INTO budgets (month, area, amount_h, set_by, set_at) VALUES (?,?,?,?,?)
        ON CONFLICT(month, area) DO UPDATE SET amount_h=excluded.amount_h, set_by=excluded.set_by, set_at=excluded.set_at`).run(month, area[0], amount, user.id, now());
      parts.push(`${area[1]} SAR ${sar(amount)}`);
    }
    audit(db, user, 'BUDGET_SET', 'budget', null, `Budget for ${month}: ${parts.join(', ') || 'cleared'}`);
    return budgetReport(db, user, { month });
  });
}
const overBudget = (db, user) => budgetReport(db, user, {}).areas.filter((a) => a.over).length;

// ───────────────────────── supplier statement check ─────────────────────────
// The accountant types (or pastes) the lines of a supplier's statement; each is compared with our
// records for the same supplier and dates. Nothing is stored.
const norm = (s) => String(s || '').toUpperCase().replace(/[\s\-_/.]/g, '').replace(/^0+(?=\d)/, '');
const TOLERANCE_H = 10; // 0.10 SAR — rounding of VAT
const NEAR_DAYS = 3;    // a line matched by its amount: how far its date may be from ours

function statementCheck(db, user, { supplier_id, from, to, lines, includes_vat = true }) {
  finOnly(user);
  const sid = id(supplier_id, 'supplier');
  const f = reqDate(from, 'from'), t = reqDate(to, 'to');
  if (f > t) throw bad('The first date is after the last date');
  const sup = db.prepare('SELECT id, supplier_name FROM suppliers WHERE id=?').get(sid);
  if (!sup) throw notFound('Supplier not found');
  if (!Array.isArray(lines) || !lines.length) throw bad('Enter at least one line from the statement');
  if (lines.length > 500) throw bad('Too many lines (500 at most)');
  const bp = includes_vat ? F.getCompany(db).vat_rate_bp : 0;
  const ours = [];
  for (const r of db.prepare(`SELECT r.id, r.received_date, r.invoice_no, ${F.receiptTotalsSql()} FROM supplier_receipts r WHERE r.cancelled_at IS NULL AND r.supplier_id=? AND r.received_date BETWEEN ? AND ?`).all(sid, f, t)) {
    ours.push({ kind: 'INVOICE', href: `invoices/${r.id}`, ref: `#${r.id}`, date: r.received_date, invoice_no: r.invoice_no, amount_h: r.unpriced || r.total_h == null ? null : withVat(r.total_h, bp),
      paid: r.request_status === 'PAID', request_number: r.request_number });
  }
  for (const j of db.prepare(`SELECT j.id, j.number, j.invoice_no, j.cost_h, ${RIYADH('j.done_at')} AS d,
      (SELECT pr.status FROM payment_request_jobs x JOIN payment_requests pr ON pr.id=x.request_id WHERE x.job_id=j.id AND pr.status IN ${F.ACTIVE_PR} ORDER BY pr.id DESC LIMIT 1) AS request_status,
      (SELECT pr.number FROM payment_request_jobs x JOIN payment_requests pr ON pr.id=x.request_id WHERE x.job_id=j.id AND pr.status IN ${F.ACTIVE_PR} ORDER BY pr.id DESC LIMIT 1) AS request_number
      FROM maint_jobs j WHERE j.contractor_id=? AND j.cost_h IS NOT NULL AND j.status IN ('DONE','CLOSED') AND ${RIYADH('j.done_at')} BETWEEN ? AND ?`).all(sid, f, t)) {
    ours.push({ kind: 'MAINTENANCE', href: `maintenance/${j.id}`, ref: j.number, date: j.d, invoice_no: j.invoice_no, amount_h: withVat(j.cost_h, bp), paid: j.request_status === 'PAID', request_number: j.request_number });
  }
  for (const o of require('./supplierload').openInvoices(db, sid).filter((x) => x.invoice_date >= f && x.invoice_date <= t)) {
    const vat = F.getCompany(db).vat_rate_bp; // its amount includes VAT; a statement without VAT is compared without it
    ours.push({ kind: 'OPENING', href: `supplier-accounts/${sid}`, ref: o.invoice_no, date: o.invoice_date, invoice_no: o.invoice_no, amount_h: includes_vat ? o.amount_h : Math.round((o.amount_h * 10000) / (10000 + vat)), paid: o.state === 'PAID', request_number: o.request_number });
  }
  for (const a of db.prepare(`SELECT f.id, f.code, f.invoice_no, f.acquired_date, f.cost_h, f.vat_h, f.paid_elsewhere_at FROM fa_assets f
      WHERE f.supplier_id=? AND f.funding='SUPPLIER' AND f.status<>'CANCELLED' AND f.acquired_date BETWEEN ? AND ?`).all(sid, f, t)) {
    const pr = OW.assetRequest(db, a.id);
    ours.push({ kind: 'ASSET', href: `fixed-assets/${a.id}`, ref: a.code, date: a.acquired_date, invoice_no: a.invoice_no, amount_h: a.cost_h + (includes_vat ? a.vat_h : 0), paid: !!a.paid_elsewhere_at || pr?.status === 'PAID', request_number: pr?.number || null });
  }
  const byNo = new Map();
  for (const o of ours) if (o.invoice_no) { const k = norm(o.invoice_no); if (!byNo.has(k)) byNo.set(k, []); byNo.get(k).push(o); }
  const used = new Set();
  const out = []; const seen = new Set();
  const take = (row, mine, by) => {
    used.add(mine);
    const diff = mine.amount_h == null ? null : row.statement_h - mine.amount_h;
    Object.assign(row, { ours_h: mine.amount_h, diff_h: diff, our_invoice_no: mine.invoice_no || null, our_date: mine.date, href: mine.href, ref: mine.ref, paid: mine.paid, request_number: mine.request_number,
      result: by || (mine.amount_h == null ? 'NOT_PRICED' : Math.abs(diff) <= TOLERANCE_H ? 'MATCH' : 'AMOUNT_DIFFERS') });
  };
  // first by invoice number
  for (const l of lines) {
    const no = String(l.invoice_no ?? '').trim().slice(0, 60), on = l.date ? reqDate(l.date, 'date on the statement') : null;
    const amount = money(l.amount, `amount for ${no || on || 'a line'}`);
    if ((!no && !on) || amount === null) throw bad('Every statement line needs an invoice number and an amount (or a date and an amount)');
    const row = { invoice_no: no, statement_date: on, statement_h: amount };
    out.push(row);
    if (!no) continue;
    const k = norm(no);
    if (seen.has(k)) { row.result = 'DUPLICATE'; continue; }
    seen.add(k);
    const mine = (byNo.get(k) || []).find((o) => !used.has(o));
    if (mine) take(row, mine);
  }
  // then what is left, by amount: a line with a date takes the nearest record within a few days; a line with a number that we do not
  // have takes only a record of ours without a number, and without a date only when a single one has that amount
  const apart = (x, y) => Math.abs(Date.parse(x) - Date.parse(y)) / 864e5;
  for (const row of out) {
    if (row.result) continue;
    let fits = ours.filter((o) => !used.has(o) && o.amount_h != null && Math.abs(o.amount_h - row.statement_h) <= TOLERANCE_H && (!row.invoice_no || !o.invoice_no));
    if (row.statement_date) fits = fits.filter((o) => apart(o.date, row.statement_date) <= NEAR_DAYS).sort((x, y) => apart(x.date, row.statement_date) - apart(y.date, row.statement_date));
    else if (fits.length > 1) fits = [];
    if (fits.length) take(row, fits[0], 'MATCH_AMOUNT'); else row.result = 'NOT_IN_OUR_RECORDS';
  }
  for (const row of out) row.date = row.our_date || null;
  const missing = ours.filter((o) => !used.has(o)).map((o) => ({ ...o, result: o.invoice_no ? 'NOT_ON_STATEMENT' : 'NO_INVOICE_NUMBER' }));
  const payments = db.prepare(`SELECT number, paid_date, payment_ref, total_h FROM payment_requests WHERE supplier_id=? AND status='PAID' AND paid_date BETWEEN ? AND ? ORDER BY paid_date`).all(sid, f, t);
  const count = (r) => out.filter((x) => x.result === r).length;
  return { supplier: sup, from: f, to: t, includes_vat: !!includes_vat, vat_rate_bp: bp, lines: out, missing, payments,
    totals: { statement_h: out.reduce((a, x) => a + x.statement_h, 0), ours_h: ours.reduce((a, o) => a + (o.amount_h || 0), 0),
      paid_h: payments.reduce((a, p) => a + p.total_h, 0), unpaid_h: ours.filter((o) => !o.paid).reduce((a, o) => a + (o.amount_h || 0), 0) },
    counts: { match: count('MATCH'), by_amount: count('MATCH_AMOUNT'), differs: count('AMOUNT_DIFFERS'), not_ours: count('NOT_IN_OUR_RECORDS'), duplicate: count('DUPLICATE'), not_priced: count('NOT_PRICED'), missing: missing.length },
    clean: out.every((x) => x.result === 'MATCH' || x.result === 'MATCH_AMOUNT') && !missing.length };
}

module.exports = { paymentSettings, setPaymentSettings, waitingOwnerCount, payables, budgetReport, setBudgets, overBudget, statementCheck, AREAS };
