'use strict';
// The history of one record: who created it, who changed what, who cancelled it, and when. The lines come from the
// change log (audit_log) of that record; where a step was never written there (an order being sent, dispatched or
// delivered), it is read from the record's own columns. Who may see a record's history is exactly who may open the
// record: the record's own getter runs first and its refusal is kept.

const S = require('./services');
const { AppError, id } = S;

const ADM = 'ADMIN', GM = 'GENERAL_MANAGER', ACC = 'ACCOUNTANT', CFO = 'CFO', MGR = 'WAREHOUSE_MANAGER', BR = 'BRANCH', DRV = 'DRIVER', SUP = 'MAINT_SUPERVISOR', TEC = 'TECHNICIAN';
const HEAD = [ADM, GM];
const lazy = (m) => require(`./${m}`);
const exists = (table) => (db, _u, rid) => { if (!db.prepare(`SELECT 1 FROM ${table} WHERE id=?`).get(rid)) throw new AppError(404, 'Not found'); };

// entity (as written in audit_log) → who may read it, the getter that checks the record, the table and its "who/when" columns.
// steps: [column prefix, action, English text]: a step the record remembers in its columns but the change log does not.
const RECORDS = {
  order: { roles: [BR, MGR, ACC, CFO], get: (db, u, r) => S.getOrder(db, u, r), table: 'orders', created: ['created_at', 'created_by'],
    steps: [['submitted', 'ORDER_SENT', 'Order sent to the department', 'created_by'], ['dispatched', 'ORDER_DISPATCHED', 'Order loaded on the car'], ['delivered', 'ORDER_DELIVERED', 'Order delivered to the branch']] },
  purchase_order: { roles: [MGR, ACC, CFO], get: (db, u, r) => lazy('purchasing').getPO(db, u, r), table: 'purchase_orders', created: ['created_at', 'created_by'] },
  supplier_receipt: { roles: [ACC, CFO], get: (db, u, r) => lazy('finance').getSupplierInvoice(db, u, r), table: 'supplier_receipts', created: ['created_at', 'received_by'] },
  payment_request: { roles: [ACC, CFO], get: (db, u, r) => lazy('finance').getPaymentRequest(db, u, r), table: 'payment_requests', created: ['created_at', 'created_by'] },
  recurring_payment: { roles: [ACC, CFO], get: (db, u, r) => lazy('recurring').getRecurring(db, u, r), table: 'recurring_payments', created: ['created_at', 'created_by'] },
  payment_occurrence: { roles: [ACC, CFO], get: (db, u, r) => lazy('recurring').getOccurrence(db, u, r), table: 'payment_occurrences', created: ['created_at'] },
  bank_line: { roles: [ACC, CFO], get: (db, u, r) => lazy('bank').getLine(db, u, r), table: 'bank_lines', created: ['created_at', 'created_by'] },
  direct_sale: { roles: [MGR, ACC, CFO], get: (db, u, r) => lazy('directsales').getSale(db, u, r), table: 'direct_sales', created: ['created_at', 'created_by'] },
  cust_invoice: { roles: [ACC, CFO], get: (db, u, r) => lazy('receivables').getInvoice(db, u, r), table: 'cust_invoices', created: ['created_at', 'created_by'] },
  customer: { roles: [ACC, CFO], get: exists('customers'), table: 'customers', created: ['created_at', 'created_by'] },
  fa_asset: { roles: [ACC, CFO], get: (db, u, r) => lazy('fixedassets').getAsset(db, u, r), table: 'fa_assets', created: ['created_at', 'created_by'] },
  maint_asset: { roles: [BR, MGR, DRV, SUP, TEC, ACC, CFO], get: (db, u, r) => lazy('assets').getAsset(db, u, r), table: 'maint_assets' },
  maint_job: { roles: [BR, MGR, DRV, SUP, TEC, ACC, CFO], get: (db, u, r) => lazy('maintenance').getJob(db, u, r), table: 'maint_jobs', created: ['requested_at', 'requested_by'] },
  item: { roles: [MGR, ACC, CFO], get: (db, u, r) => (u.role === MGR ? S.itemLedger(db, u, r) : exists('items')(db, u, r)), table: 'items' },
  quote_request: { roles: [MGR], get: (db, u, r) => lazy('quotes').getQuote(db, u, r), table: 'quote_requests', created: ['created_at', 'created_by'] },
  gl_journal: { roles: [ACC, CFO], get: (db, u, r) => lazy('ledger').getJournal(db, u, r), table: 'gl_journals', created: ['created_at', 'created_by'] },
  supplier: { roles: [ACC, CFO], get: exists('suppliers'), table: 'suppliers' },
  driver: { roles: [MGR], get: (db, u, r) => S.driverProfile(db, u, r), table: 'drivers' },
  production: { roles: [MGR, ACC, CFO], get: exists('production_batches'), table: 'production_batches', created: ['created_at', 'created_by'], steps: [['cancelled', 'PRODUCTION_CANCELLED', 'Production cancelled']] },
  gr_task: { roles: ['GR_OFFICER'], get: (db, u, r) => lazy('gov').getTask(db, u, r), table: 'gr_tasks', created: ['created_at', 'created_by'] },
  loc_invoice: { roles: [ACC, CFO], get: exists('loc_invoices'), table: 'loc_invoices', created: ['created_at', 'created_by'] },
  // a head-office employee's purchase and its settlement: the buyer reads their own, accounts and the CFO all of them
  ec_claim: { roles: ['ACCOUNTANT', 'CFO', 'ADMIN', 'HR_MANAGER', 'MARKETING', 'GR_OFFICER', 'CALL_CENTER', 'MAINT_SUPERVISOR', 'EMPLOYEE'], get: (db, u, r) => lazy('expenseclaims').getClaim(db, u, r), table: 'ec_claims', created: ['created_at', 'created_by'] },
  ec_settlement: { roles: [ACC, CFO], get: (db, u, r) => lazy('expenseclaims').getSettlement(db, u, r), table: 'ec_settlements', created: ['created_at', 'created_by'] },
};
// The same rule as the Change Log (finance.js NOT_SHOWN): performance reviews and written warnings are for HR and the
// direct manager only, and staff records (staff, staff_item, staff_schedule, ...) are the administrator's. Head office
// may read any other kind that has no page of its own; the General Manager, who only looks, not HR, users or settings.
const NOBODY = (e) => e === 'hr_reviews' || e === 'hr_warnings';
const ADMIN_ONLY = (e) => e.startsWith('staff') || ['hr_person', 'hr_payrun', 'hr', 'user', 'settings'].includes(e);

function recordHistory(db, user, entity, entityId) {
  const e = String(entity || '');
  const rid = id(entityId, 'record');
  const rec = RECORDS[e];
  if (!rec && !/^[a-z_]{1,40}$/.test(e)) throw new AppError(400, 'Unknown record');
  if (NOBODY(e)) throw new AppError(403, 'You do not have access to this');
  if (HEAD.includes(user.role)) { if (ADMIN_ONLY(e) && user.role !== ADM) throw new AppError(403, 'You do not have access to this'); }
  else {
    if (!rec || !rec.roles.includes(user.role)) throw new AppError(403, 'You do not have access to this');
    rec.get(db, user, rid); // the record's own rules decide: a 404 or 403 from here is the answer
  }
  const lines = db.prepare(`SELECT a.id, a.at, a.action, a.summary, a.details, u.name AS by_name, u.role AS by_role
    FROM audit_log a LEFT JOIN users u ON u.id=a.user_id WHERE a.entity=? AND a.entity_id=? ORDER BY a.id`).all(e, rid)
    .map((l) => ({ ...l, details: parseDetails(l.details) }));
  // steps the record remembers itself and the change log does not
  if (rec?.table) {
    const row = db.prepare(`SELECT * FROM ${rec.table} WHERE id=?`).get(rid);
    const who = (uid) => (uid ? db.prepare('SELECT name, role FROM users WHERE id=?').get(uid) : null);
    const stepActions = new Set((rec.steps || []).map((s) => s[1]));
    const add = (at, uid, action, summary) => {
      if (!at) return;
      const u = who(uid);
      lines.push({ id: null, at, action, summary, details: null, by_name: u?.name || null, by_role: u?.role || null, implied: true });
    };
    // "Created" is implied unless the change log already has a line written as the record was made (its first line, within
    // seconds of created_at, and not one of the later steps); a step is implied only when the change log never wrote it
    const first = lines[0];
    const createdLogged = first && !stepActions.has(first.action) && row && rec.created && Math.abs(Date.parse(first.at) - Date.parse(row[rec.created[0]])) < 10_000;
    if (row && rec.created && !createdLogged) add(row[rec.created[0]], rec.created[1] ? row[rec.created[1]] : null, 'CREATED', 'Created');
    for (const [col, action, text, byCol] of rec.steps || []) if (row && !lines.some((l) => l.action === action)) add(row[`${col}_at`], row[byCol || `${col}_by`], action, text);
    lines.sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : (a.id || 0) - (b.id || 0)));
  }
  return { entity: e, id: rid, lines };
}

function parseDetails(d) {
  if (!d) return null;
  try { return JSON.parse(d); } catch { return null; }
}

module.exports = { recordHistory, RECORDS };
