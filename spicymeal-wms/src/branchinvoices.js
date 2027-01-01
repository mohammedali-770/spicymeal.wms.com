'use strict';
// Supplier invoices collected at the branches by photo (Ahmed, 29 Dec 2026).
// Bread, burger buns and drinks (Almarai and the like) are delivered straight to each branch with an invoice every
// day: about 90 invoices a month per branch, 17 branches, typed one by one into a VAT schedule until now. Instead:
//   1. the branch photographs each invoice and enters the supplier and the total (the invoice number when it is easy to read);
//   2. a branch cannot send its order to the warehouse or factory until the day's expected invoices are photographed,
//      or it has said "no delivery today" for that supplier;
//   3. at month end the accountant imports the supplier's statement (Excel, CSV or pasted) and every line is matched
//      to a photo: agrees, amount differs, no photo, listed twice; our photos the statement lacks are listed too;
//   4. every morning the branches that uploaded fewer or more invoices than expected the day before are reported to
//      accounts and HR, so a missing invoice is chased while it is still fresh.
// Who expects what is set by the accountants in rules: supplier → every branch (or one branch), invoices per
// delivery day, delivery weekdays. No rules = nothing expected = nothing blocked (safe on a live system before set-up).
//
// Assumptions made while Ahmed's examples are awaited (marked ASSUMPTION): see FEATURES.md "Branch supplier invoices".
const crypto = require('node:crypto');
const S = require('./services');
const { putFile, readFile, removeFile } = require('./filestore');
const { AppError, bad, notFound, conflict, id, money, reqDate, audit, now, today, addDays, IN } = S;

const SQL = `
CREATE TABLE IF NOT EXISTS branch_supplier_rules (
  id INTEGER PRIMARY KEY,
  supplier_id INTEGER NOT NULL REFERENCES suppliers(id),
  branch_id INTEGER REFERENCES branches(id),       -- empty = every branch; a branch's own row wins over the general one
  per_day INTEGER NOT NULL DEFAULT 1 CHECK (per_day >= 0 AND per_day <= 20),  -- invoices expected on a delivery day; 0 = this branch is not served
  days TEXT NOT NULL DEFAULT '0123456',            -- delivery weekdays, 0 = Sunday … 6 = Saturday
  active INTEGER NOT NULL DEFAULT 1,
  created_by INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL,
  updated_at TEXT
);
CREATE INDEX IF NOT EXISTS ix_bsr_supplier ON branch_supplier_rules(supplier_id);
CREATE TABLE IF NOT EXISTS branch_invoices (
  id INTEGER PRIMARY KEY,
  branch_id INTEGER NOT NULL REFERENCES branches(id),
  supplier_id INTEGER NOT NULL REFERENCES suppliers(id),
  invoice_date TEXT NOT NULL,
  invoice_no TEXT,                                 -- typed by the branch when readable, else filled in by the accountant or the statement
  total_h INTEGER NOT NULL CHECK (total_h >= 0),   -- what the invoice asks for, VAT included (halalas)
  note TEXT,
  file_name TEXT NOT NULL,                         -- the photo, in the file store
  mime TEXT NOT NULL,
  size INTEGER NOT NULL,
  created_by INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL,
  checked_by INTEGER REFERENCES users(id),         -- an accountant read the photo and confirmed the number and the total
  checked_at TEXT,
  cancelled_by INTEGER REFERENCES users(id),
  cancelled_at TEXT,
  cancel_reason TEXT
);
CREATE INDEX IF NOT EXISTS ix_binv_branch_day ON branch_invoices(branch_id, invoice_date);
CREATE INDEX IF NOT EXISTS ix_binv_supplier_day ON branch_invoices(supplier_id, invoice_date);
CREATE TABLE IF NOT EXISTS branch_no_delivery (
  id INTEGER PRIMARY KEY,
  branch_id INTEGER NOT NULL REFERENCES branches(id),
  supplier_id INTEGER NOT NULL REFERENCES suppliers(id),
  day TEXT NOT NULL,
  created_by INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL,
  UNIQUE (branch_id, supplier_id, day)
);
CREATE TABLE IF NOT EXISTS branch_statements (
  id INTEGER PRIMARY KEY,
  supplier_id INTEGER NOT NULL REFERENCES suppliers(id),
  from_date TEXT NOT NULL,
  to_date TEXT NOT NULL,
  file_name TEXT,                                  -- the name of the file the accountant uploaded (the file itself is not kept)
  includes_vat INTEGER NOT NULL DEFAULT 1,
  line_count INTEGER NOT NULL,
  problem_count INTEGER NOT NULL,
  created_by INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS branch_statement_lines (
  id INTEGER PRIMARY KEY,
  statement_id INTEGER NOT NULL REFERENCES branch_statements(id),
  row_no INTEGER NOT NULL,
  line_date TEXT,
  branch_text TEXT,                                -- the branch as the supplier wrote it
  branch_id INTEGER REFERENCES branches(id),       -- the branch we recognised from it
  invoice_no TEXT,
  amount_h INTEGER NOT NULL,                       -- as on the statement, VAT included
  invoice_id INTEGER REFERENCES branch_invoices(id),
  result TEXT NOT NULL CHECK (result IN ('MATCH','AMOUNT_DIFFERS','NO_PHOTO','DUPLICATE','CREDIT')),
  diff_h INTEGER,
  resolved_by INTEGER REFERENCES users(id),
  resolved_at TEXT,
  resolve_note TEXT
);
CREATE INDEX IF NOT EXISTS ix_bsl_statement ON branch_statement_lines(statement_id);
CREATE INDEX IF NOT EXISTS ix_bsl_invoice ON branch_statement_lines(invoice_id);
CREATE TABLE IF NOT EXISTS branch_invoice_alerts (
  id INTEGER PRIMARY KEY,
  day TEXT NOT NULL,
  branch_id INTEGER NOT NULL REFERENCES branches(id),
  supplier_id INTEGER NOT NULL REFERENCES suppliers(id),
  expected INTEGER NOT NULL,
  uploaded INTEGER NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('FEWER','MORE')),
  created_at TEXT NOT NULL,
  resolved_by INTEGER REFERENCES users(id),
  resolved_at TEXT,
  resolve_note TEXT,
  UNIQUE (day, branch_id, supplier_id)
);
`;

const FIN = ['ACCOUNTANT', 'CFO'];
const SEE = ['ACCOUNTANT', 'CFO', 'ADMIN', 'HR_MANAGER'];        // who reads the photos and the results
const WORK = ['ACCOUNTANT', 'CFO', 'HR_MANAGER'];                 // who settles a problem (Ahmed: accounts and HR together)
const TOLERANCE_H = 10;            // 0.10 SAR: rounding of VAT
const MAX_PHOTO_BYTES = 3_000_000; // the website shrinks the photo to 1600 px first
const BACK_DAYS = 7;               // a branch may add or cancel an invoice up to a week back
// ASSUMPTION: the order is sent at the end of the day, after the deliveries. Until this hour (Riyadh) the day being
// checked is yesterday, so a branch that skipped yesterday's photos cannot order this morning either, and a branch
// ordering early today is not blocked by bread that has not arrived yet.
const GATE_FROM = '15:00';
const LINK_BRANCH = '#/supplier-invoices', LINK_OFFICE = '#/branch-invoices?tab=problems';

const branchOnly = (u) => { if (u.role !== 'BRANCH') throw new AppError(403, 'Only a branch can do this'); };
const only = (u, roles, msg) => { if (!roles.includes(u.role)) throw new AppError(403, msg); };
const text = (v, n) => { const t = String(v ?? '').replace(/\s+/g, ' ').trim(); return t ? t.slice(0, n) : null; };
const norm = (s) => String(s || '').toUpperCase().replace(/[\s\-_/.#]/g, '').replace(/^0+(?=\d)/, '');
const riyadh = (at = new Date()) => new Date(at.getTime() + 3 * 3600e3).toISOString();
const weekday = (day) => new Date(day + 'T00:00:00Z').getUTCDay();
const branchName = (db, bid) => db.prepare('SELECT branch_name FROM branches WHERE id=?').get(bid)?.branch_name || `#${bid}`;
const supplierOf = (db, sid) => { const s = db.prepare('SELECT id, supplier_name, active FROM suppliers WHERE id=?').get(id(sid, 'supplier')); if (!s) throw notFound('Supplier not found'); return s; };
/** An invoice of this supplier already uploaded under the same number (spaces, dashes and case ignored). */
const sameNumber = (db, supplierId, no, exceptId = 0) => !!no && db.prepare('SELECT id, invoice_no FROM branch_invoices WHERE supplier_id=? AND cancelled_at IS NULL AND invoice_no IS NOT NULL AND id<>?').all(supplierId, exceptId).some((r) => norm(r.invoice_no) === norm(no));
const branchDate = (d) => { const t = today(); if (!d) return t; reqDate(d); if (d > t) throw bad('The date cannot be in the future'); if (d < addDays(t, -BACK_DAYS)) throw bad(`An invoice can be added up to ${BACK_DAYS} days back`); return d; };

// ───────────────────────── rules: who delivers to the branches ─────────────────────────
function listRules(db, user) {
  only(user, SEE, 'You do not have access to this');
  return db.prepare(`SELECT r.*, s.supplier_name, b.branch_name FROM branch_supplier_rules r JOIN suppliers s ON s.id=r.supplier_id
    LEFT JOIN branches b ON b.id=r.branch_id WHERE r.active=1 ORDER BY s.supplier_name, b.branch_name`).all();
}
function saveRule(db, user, { supplier_id, branch_id, per_day, days }) {
  only(user, FIN, 'Only the accountant or the CFO sets which suppliers deliver to the branches');
  const sup = supplierOf(db, supplier_id);
  const bid = branch_id === '' || branch_id == null ? null : id(branch_id, 'branch');
  if (bid && !db.prepare('SELECT 1 FROM branches WHERE id=?').get(bid)) throw notFound('Branch not found');
  const n = per_day === '' || per_day == null ? 1 : Number(per_day);
  if (!Number.isInteger(n) || n < 0 || n > 20) throw bad('Invoices per day: a whole number from 0 to 20');
  const ds = [...new Set(String(days ?? '0123456').replace(/[^0-6]/g, '').split(''))].sort().join('');
  if (!ds) throw bad('Choose at least one delivery day');
  return db.tx(() => {
    const cur = db.prepare(`SELECT id FROM branch_supplier_rules WHERE supplier_id=? AND active=1 AND ${bid ? 'branch_id=?' : 'branch_id IS NULL'}`).get(...(bid ? [sup.id, bid] : [sup.id]));
    let rid;
    if (cur) { db.prepare('UPDATE branch_supplier_rules SET per_day=?, days=?, updated_at=? WHERE id=?').run(n, ds, now(), cur.id); rid = cur.id; }
    else rid = Number(db.prepare('INSERT INTO branch_supplier_rules (supplier_id, branch_id, per_day, days, created_by, created_at) VALUES (?,?,?,?,?,?)').run(sup.id, bid, n, ds, user.id, now()).lastInsertRowid);
    audit(db, user, 'BRANCH_SUPPLIER_RULE', 'branch_supplier_rule', rid, `Branch deliveries: ${sup.supplier_name} → ${bid ? branchName(db, bid) : 'every branch'}, ${n} invoice(s) a day, days ${ds}`);
    return { id: rid };
  });
}
function removeRule(db, user, ruleId) {
  only(user, FIN, 'Only the accountant or the CFO sets which suppliers deliver to the branches');
  const r = db.prepare('SELECT r.*, s.supplier_name FROM branch_supplier_rules r JOIN suppliers s ON s.id=r.supplier_id WHERE r.id=? AND r.active=1').get(id(ruleId, 'rule'));
  if (!r) throw notFound('Rule not found');
  db.prepare('UPDATE branch_supplier_rules SET active=0, updated_at=? WHERE id=?').run(now(), r.id);
  audit(db, user, 'BRANCH_SUPPLIER_RULE', 'branch_supplier_rule', r.id, `Branch deliveries removed: ${r.supplier_name} → ${r.branch_id ? branchName(db, r.branch_id) : 'every branch'}`);
  return { ok: true };
}
/** What a branch expects on a day: [{ supplier_id, supplier_name, expected }] (expected > 0 only). */
function expectedFor(db, branchId, day) {
  const wd = String(weekday(day));
  const out = new Map();
  for (const r of db.prepare(`SELECT r.supplier_id, r.branch_id, r.per_day, r.days, s.supplier_name FROM branch_supplier_rules r JOIN suppliers s ON s.id=r.supplier_id
      WHERE r.active=1 AND s.active=1 AND (r.branch_id IS NULL OR r.branch_id=?) ORDER BY r.branch_id IS NULL DESC`).all(branchId)) {
    // general rows come first; a branch's own row replaces them
    out.set(r.supplier_id, { supplier_id: r.supplier_id, supplier_name: r.supplier_name, expected: r.days.includes(wd) ? r.per_day : 0 });
  }
  return [...out.values()].filter((x) => x.expected > 0).sort((a, b) => a.supplier_name.localeCompare(b.supplier_name));
}
const uploadedCount = (db, branchId, supplierId, day) => db.prepare('SELECT COUNT(*) n FROM branch_invoices WHERE branch_id=? AND supplier_id=? AND invoice_date=? AND cancelled_at IS NULL').get(branchId, supplierId, day).n;
const noDelivery = (db, branchId, supplierId, day) => !!db.prepare('SELECT 1 FROM branch_no_delivery WHERE branch_id=? AND supplier_id=? AND day=?').get(branchId, supplierId, day);

/** The branch's day at a glance: each expected supplier with what was uploaded, plus the day the order gate looks at. */
function dayStatus(db, branchId, day) {
  const rows = expectedFor(db, branchId, day).map((x) => ({ ...x, uploaded: uploadedCount(db, branchId, x.supplier_id, day), none: noDelivery(db, branchId, x.supplier_id, day) }));
  for (const r of rows) r.state = r.none ? 'NONE' : r.uploaded === 0 ? 'MISSING' : r.uploaded < r.expected ? 'FEWER' : r.uploaded > r.expected ? 'MORE' : 'OK';
  return rows;
}
/** The day whose invoices must be in before an order goes: today after GATE_FROM, else yesterday. */
const gateDay = (at = new Date()) => { const t = riyadh(at); return t.slice(11, 16) >= GATE_FROM ? t.slice(0, 10) : addDays(t.slice(0, 10), -1); };
/** Suppliers whose invoices still hold up the order: expected, nothing uploaded, no "no delivery" mark.
    ASSUMPTION: one photo per supplier opens the gate; fewer than expected is reported next morning, not blocked. */
function gateMissing(db, branchId, at = new Date()) {
  const day = gateDay(at);
  return { day, missing: dayStatus(db, branchId, day).filter((r) => r.state === 'MISSING') };
}
/** Called before a branch order is sent (src/services.js saveDayOrder). Throws a 409 that names the suppliers. */
function assertGate(db, user, at = new Date()) {
  if (user.role !== 'BRANCH') return;
  const { day, missing } = gateMissing(db, user.branch_id, at);
  if (!missing.length) return;
  const names = missing.map((m) => m.supplier_name).join(', ');
  throw new AppError(409, `Add the photos of ${day === today() ? "today's" : "yesterday's"} supplier invoices first: ${names}. If nothing came from a supplier, mark "No delivery".`, { gate: 'BRANCH_INVOICES', day, suppliers: missing.map((m) => m.supplier_id), link: LINK_BRANCH });
}

// ───────────────────────── the branch: photos ─────────────────────────
function branchToday(db, user, { date } = {}) {
  branchOnly(user);
  const day = branchDate(date || undefined);
  const gate = gateMissing(db, user.branch_id);
  const suppliers = db.prepare('SELECT id, supplier_name FROM suppliers WHERE active=1 ORDER BY supplier_name').all();
  return { day, today: today(), rows: dayStatus(db, user.branch_id, day), gate: { day: gate.day, missing: gate.missing.map((m) => m.supplier_name) }, suppliers, back_days: BACK_DAYS,
    invoices: listInvoices(db, user, { from: addDays(today(), -30), to: today() }).rows };
}
const isJpeg = (b) => b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
const isPng = (b) => b.length > 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
function addInvoice(db, user, { supplier_id, date, invoice_no, total, note, photo }) {
  branchOnly(user);
  const sup = supplierOf(db, supplier_id);
  if (!sup.active) throw bad('This supplier was switched off');
  const day = branchDate(date);
  const total_h = money(total, 'total');
  if (total_h === null) throw bad('Enter the invoice total (SAR, VAT included)');
  const no = text(invoice_no, 60);
  const buf = Buffer.from(String(photo || '').replace(/^data:[^,]*,/, ''), 'base64');
  if (!isJpeg(buf) && !isPng(buf)) throw bad('Add a photo of the invoice (JPEG or PNG)');
  if (buf.length > MAX_PHOTO_BYTES) throw new AppError(413, 'The photo is too large');
  if (sameNumber(db, sup.id, no)) throw conflict(`Invoice ${no} of ${sup.supplier_name} is already uploaded`);
  const name = `binv-${user.branch_id}-${crypto.randomBytes(8).toString('hex')}.${isJpeg(buf) ? 'jpg' : 'png'}`;
  return db.tx(() => {
    putFile(db, name, buf);
    const iid = Number(db.prepare(`INSERT INTO branch_invoices (branch_id, supplier_id, invoice_date, invoice_no, total_h, note, file_name, mime, size, created_by, created_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?)`).run(user.branch_id, sup.id, day, no, total_h, text(note, 200), name, isJpeg(buf) ? 'image/jpeg' : 'image/png', buf.length, user.id, now()).lastInsertRowid);
    db.prepare('DELETE FROM branch_no_delivery WHERE branch_id=? AND supplier_id=? AND day=?').run(user.branch_id, sup.id, day); // a photo beats "no delivery"
    audit(db, user, 'BRANCH_INVOICE', 'branch_invoice', iid, `Branch invoice photo: ${sup.supplier_name} ${day} SAR ${(total_h / 100).toFixed(2)}${no ? ` (${no})` : ''}`);
    return { id: iid, day: gateMissing(db, user.branch_id) };
  });
}
function markNoDelivery(db, user, { supplier_id, date, undo }) {
  branchOnly(user);
  const sup = supplierOf(db, supplier_id);
  const day = branchDate(date);
  if (undo) { db.prepare('DELETE FROM branch_no_delivery WHERE branch_id=? AND supplier_id=? AND day=?').run(user.branch_id, sup.id, day); return { ok: true }; }
  if (uploadedCount(db, user.branch_id, sup.id, day)) throw conflict(`You already uploaded an invoice of ${sup.supplier_name} for this day`);
  db.prepare('INSERT INTO branch_no_delivery (branch_id, supplier_id, day, created_by, created_at) VALUES (?,?,?,?,?) ON CONFLICT(branch_id, supplier_id, day) DO NOTHING').run(user.branch_id, sup.id, day, user.id, now());
  audit(db, user, 'BRANCH_INVOICE', 'branch_no_delivery', null, `No delivery from ${sup.supplier_name} on ${day}`);
  return { ok: true };
}
function cancelInvoice(db, user, invoiceId, { reason } = {}) {
  const inv = db.prepare('SELECT i.*, s.supplier_name FROM branch_invoices i JOIN suppliers s ON s.id=i.supplier_id WHERE i.id=?').get(id(invoiceId, 'invoice'));
  if (!inv || (user.role === 'BRANCH' && inv.branch_id !== user.branch_id)) throw notFound('Invoice not found');
  if (user.role !== 'BRANCH') only(user, FIN, 'Only the branch or the accountant can cancel an invoice');
  if (inv.cancelled_at) throw conflict('This invoice is already cancelled');
  if (user.role === 'BRANCH' && inv.invoice_date < addDays(today(), -BACK_DAYS)) throw conflict(`Older than ${BACK_DAYS} days: ask the accountant to cancel it`);
  const onLine = db.prepare('SELECT id, statement_id, row_no, result FROM branch_statement_lines WHERE invoice_id=?').get(inv.id);
  if (onLine && user.role === 'BRANCH') throw conflict('This invoice is on a supplier statement already: ask the accountant to cancel it');
  const why = text(reason, 200);
  if (!why) throw bad('Say why (for example: wrong photo, uploaded twice)');
  db.tx(() => {
    db.prepare('UPDATE branch_invoices SET cancelled_by=?, cancelled_at=?, cancel_reason=? WHERE id=?').run(user.id, now(), why, inv.id);
    audit(db, user, 'BRANCH_INVOICE', 'branch_invoice', inv.id, `Branch invoice cancelled: ${inv.supplier_name} ${inv.invoice_date} — ${why}`);
    if (onLine) { // the statement line has no photo any more and is open again
      db.prepare("UPDATE branch_statement_lines SET invoice_id=NULL, diff_h=NULL, result='NO_PHOTO', resolved_by=NULL, resolved_at=NULL, resolve_note=NULL WHERE id=?").run(onLine.id);
      if (onLine.result === 'MATCH') db.prepare('UPDATE branch_statements SET problem_count=problem_count+1 WHERE id=?').run(onLine.statement_id);
      audit(db, user, 'BRANCH_STATEMENT', 'branch_statement', onLine.statement_id, `Statement line ${onLine.row_no} has no photo any more: its invoice was cancelled`);
    }
  });
  return { ok: true };
}
/** The accountant corrects what the branch typed, or confirms it after reading the photo. */
function updateInvoice(db, user, invoiceId, { invoice_no, total, note, checked }) {
  only(user, FIN, 'Only the accountant or the CFO can change an invoice');
  const inv = db.prepare('SELECT i.*, s.supplier_name FROM branch_invoices i JOIN suppliers s ON s.id=i.supplier_id WHERE i.id=? AND i.cancelled_at IS NULL').get(id(invoiceId, 'invoice'));
  if (!inv) throw notFound('Invoice not found');
  const no = invoice_no === undefined ? inv.invoice_no : text(invoice_no, 60);
  const total_h = total === undefined ? inv.total_h : money(total, 'total');
  if (total_h === null) throw bad('Enter the invoice total (SAR, VAT included)');
  if (no && no !== inv.invoice_no && sameNumber(db, inv.supplier_id, no, inv.id)) throw conflict(`Invoice ${no} of ${inv.supplier_name} is already uploaded`);
  const changes = [];
  if (no !== inv.invoice_no) changes.push(`number ${inv.invoice_no || '—'} → ${no || '—'}`);
  if (total_h !== inv.total_h) changes.push(`total ${(inv.total_h / 100).toFixed(2)} → ${(total_h / 100).toFixed(2)}`);
  const ck = checked ? [user.id, now()] : [inv.checked_by, inv.checked_at];
  db.prepare('UPDATE branch_invoices SET invoice_no=?, total_h=?, note=?, checked_by=?, checked_at=? WHERE id=?').run(no, total_h, note === undefined ? inv.note : text(note, 200), ck[0], ck[1], inv.id);
  if (changes.length || (checked && !inv.checked_at)) audit(db, user, 'BRANCH_INVOICE', 'branch_invoice', inv.id, `Branch invoice ${checked ? 'checked' : 'changed'}: ${inv.supplier_name} ${inv.invoice_date}${changes.length ? ' — ' + changes.join(', ') : ''}`);
  return getInvoice(db, user, inv.id);
}
function getInvoice(db, user, invoiceId) {
  const inv = db.prepare(`SELECT i.*, s.supplier_name, b.branch_name, u.name AS created_by_name, c.name AS checked_by_name,
      (SELECT l.result FROM branch_statement_lines l WHERE l.invoice_id=i.id ORDER BY l.id DESC LIMIT 1) AS statement_result,
      (SELECT l.statement_id FROM branch_statement_lines l WHERE l.invoice_id=i.id ORDER BY l.id DESC LIMIT 1) AS statement_id
    FROM branch_invoices i JOIN suppliers s ON s.id=i.supplier_id JOIN branches b ON b.id=i.branch_id JOIN users u ON u.id=i.created_by LEFT JOIN users c ON c.id=i.checked_by WHERE i.id=?`).get(id(invoiceId, 'invoice'));
  if (!inv || (user.role === 'BRANCH' ? inv.branch_id !== user.branch_id : !SEE.includes(user.role) && user.role !== 'GENERAL_MANAGER')) throw notFound('Invoice not found');
  return inv;
}
function photo(db, user, invoiceId) {
  const inv = getInvoice(db, user, invoiceId);
  const f = readFile(db, inv.file_name);
  if (!f) throw notFound('Not found');
  return { ...f, mime: inv.mime };
}
/** The list: a branch sees its own; the head office filters by branch, supplier, dates and state. */
function listInvoices(db, user, { from, to, branch_id, supplier_id, state, limit } = {}) {
  const where = ['1=1'], p = [];
  if (user.role === 'BRANCH') { where.push('i.branch_id=?'); p.push(user.branch_id); }
  else if (!SEE.includes(user.role) && user.role !== 'GENERAL_MANAGER') throw new AppError(403, 'You do not have access to this');
  else if (branch_id) { where.push('i.branch_id=?'); p.push(id(branch_id, 'branch')); }
  if (supplier_id) { where.push('i.supplier_id=?'); p.push(id(supplier_id, 'supplier')); }
  if (from) { where.push('i.invoice_date>=?'); p.push(reqDate(from, 'from')); }
  if (to) { where.push('i.invoice_date<=?'); p.push(reqDate(to, 'to')); }
  if (state === 'CANCELLED') where.push('i.cancelled_at IS NOT NULL'); else where.push('i.cancelled_at IS NULL');
  if (state === 'UNCHECKED') where.push('i.checked_at IS NULL');
  if (state === 'NO_NUMBER') where.push("(i.invoice_no IS NULL OR i.invoice_no='')");
  if (state === 'UNMATCHED') where.push('NOT EXISTS (SELECT 1 FROM branch_statement_lines l WHERE l.invoice_id=i.id)');
  const n = Math.min(Math.max(Number(limit) || 500, 1), 2000);
  const rows = db.prepare(`SELECT i.id, i.branch_id, i.supplier_id, i.invoice_date, i.invoice_no, i.total_h, i.note, i.created_at, i.checked_at, i.cancelled_at, i.cancel_reason,
      s.supplier_name, b.branch_name, u.name AS created_by_name,
      (SELECT l.result FROM branch_statement_lines l WHERE l.invoice_id=i.id ORDER BY l.id DESC LIMIT 1) AS statement_result
    FROM branch_invoices i JOIN suppliers s ON s.id=i.supplier_id JOIN branches b ON b.id=i.branch_id JOIN users u ON u.id=i.created_by
    WHERE ${where.join(' AND ')} ORDER BY i.invoice_date DESC, i.id DESC LIMIT ${n}`).all(...p);
  return { rows, total_h: rows.reduce((a, r) => a + (r.cancelled_at ? 0 : r.total_h), 0) };
}

// ───────────────────────── the head office: the month's picture ─────────────────────────
/** Every branch × expected supplier for each day of a period: expected, uploaded, state. Heavy on 17 × 31 × n but all in memory. */
function monthBoard(db, user, { from, to, branch_id } = {}) {
  only(user, [...SEE, 'GENERAL_MANAGER'], 'You do not have access to this');
  const t = today();
  const f = from ? reqDate(from, 'from') : t.slice(0, 8) + '01', e = to ? reqDate(to, 'to') : t;
  if (f > e) throw bad('The first date is after the last date');
  if (addDays(f, 62) < e) throw bad('Choose at most two months');
  const branches = db.prepare(`SELECT id, branch_name FROM branches WHERE active=1${branch_id ? ' AND id=?' : ''} ORDER BY branch_name`).all(...(branch_id ? [id(branch_id, 'branch')] : []));
  const counts = new Map(); // `${b}|${s}|${d}` → uploaded
  for (const r of db.prepare('SELECT branch_id, supplier_id, invoice_date d, COUNT(*) n FROM branch_invoices WHERE invoice_date BETWEEN ? AND ? AND cancelled_at IS NULL GROUP BY 1,2,3').all(f, e)) counts.set(`${r.branch_id}|${r.supplier_id}|${r.d}`, r.n);
  const none = new Set(db.prepare('SELECT branch_id, supplier_id, day FROM branch_no_delivery WHERE day BETWEEN ? AND ?').all(f, e).map((r) => `${r.branch_id}|${r.supplier_id}|${r.day}`));
  const out = [];
  for (const b of branches) {
    const row = { branch_id: b.id, branch_name: b.branch_name, expected: 0, uploaded: 0, missing_days: 0, fewer: 0, more: 0, none: 0 };
    for (let d = f; d <= e && d < t; d = addDays(d, 1)) { // today is not judged until it is over
      for (const x of expectedFor(db, b.id, d)) {
        const k = `${b.id}|${x.supplier_id}|${d}`, n = counts.get(k) || 0;
        row.expected += x.expected; row.uploaded += n;
        if (none.has(k)) row.none++; else if (!n) row.missing_days++; else if (n < x.expected) row.fewer++; else if (n > x.expected) row.more++;
      }
    }
    out.push(row);
  }
  return { from: f, to: e, rows: out };
}

// ───────────────────────── the supplier's statement ─────────────────────────
const withVat = (h, bp) => Math.round((h * (10000 + bp)) / 10000);
/** The branch a statement names, by code or name (whole or the start of it), else null. */
function findBranch(db, textv, cache) {
  const t = norm(textv); if (!t) return null;
  if (!cache.list) cache.list = db.prepare('SELECT id, branch_code, branch_name FROM branches').all().map((b) => ({ id: b.id, code: norm(b.branch_code), name: norm(b.branch_name) }));
  const exact = cache.list.find((b) => b.code === t || b.name === t);
  if (exact) return exact.id;
  const part = cache.list.filter((b) => (b.name.length >= 3 && t.includes(b.name)) || (t.length >= 3 && b.name.includes(t)));
  return part.length === 1 ? part[0].id : null;
}
/** Import a statement and match every line. lines: [{ date, branch, invoice_no, amount }]. Saved, so accounts and HR work on the results. */
const FINE = ['MATCH', 'CREDIT'];   // statement lines nobody has to look at
function importStatement(db, user, { supplier_id, from, to, lines, includes_vat = true, file_name }) {
  only(user, FIN, 'Only the accountant or the CFO imports a supplier statement');
  const sup = supplierOf(db, supplier_id);
  const f = reqDate(from, 'from'), t = reqDate(to, 'to');
  if (f > t) throw bad('The first date is after the last date');
  if (!Array.isArray(lines) || !lines.length) throw bad('The statement has no lines');
  if (lines.length > 3000) throw bad('Too many lines (3,000 at most)');
  const F = require('./finance');
  const bp = includes_vat ? 0 : F.getCompany(db).vat_rate_bp; // a statement without VAT is lifted to compare with our totals (VAT included)
  const cache = {};
  const clean = lines.map((l, i) => {
    // a credit note comes as −20, 20- or (20)
    const raw = String(l.amount ?? '').replace(/[\s,]/g, '').replace(/−/g, '-'), credit = /^(-.+|.+-|\(.+\))$/.test(raw);
    const size = money(credit ? raw.replace(/[-()]/g, '') : l.amount, `amount on row ${i + 1}`), amount = credit && size !== null ? -size : size;
    if (amount === null) throw bad(`Row ${i + 1} has no amount`);
    const date = l.date && S.isDate(String(l.date).slice(0, 10)) ? String(l.date).slice(0, 10) : null;
    return { row_no: i + 1, line_date: date, branch_text: text(l.branch, 80), branch_id: findBranch(db, l.branch, cache), invoice_no: text(l.invoice_no, 60), amount_h: withVat(amount, bp) };
  });
  return db.tx(() => {
    // our photos of this supplier not yet on any statement, dated inside the period (3 days' grace either side: a branch may date the photo a day off)
    const pool = db.prepare(`SELECT i.* FROM branch_invoices i WHERE i.supplier_id=? AND i.cancelled_at IS NULL AND i.invoice_date BETWEEN ? AND ?
      AND NOT EXISTS (SELECT 1 FROM branch_statement_lines l WHERE l.invoice_id=i.id)`).all(sup.id, addDays(f, -3), addDays(t, 3));
    const used = new Set(), seen = new Set();
    // the same file again would find no free photo and call every good invoice a missing one
    const key = (l) => [l.line_date || '', norm(l.invoice_no || ''), l.amount_h].join('|'), all = clean.map(key).sort().join('\n');
    const past = db.prepare(`SELECT l.statement_id, l.line_date, l.invoice_no, l.amount_h, l.result, st.from_date, st.to_date FROM branch_statement_lines l JOIN branch_statements st ON st.id=l.statement_id WHERE st.supplier_id=?`).all(sup.id);
    const byStatement = new Map(); for (const p of past) byStatement.set(p.statement_id, [...(byStatement.get(p.statement_id) || []), p]);
    for (const ls of byStatement.values()) if (ls.length === clean.length && ls.map(key).sort().join('\n') === all) throw conflict(`This statement is already imported (${ls[0].from_date} to ${ls[0].to_date}). Remove that one first to import it again.`);
    const billed = new Set(past.filter((p) => p.invoice_no && p.result !== 'CREDIT').map((p) => norm(p.invoice_no)));   // invoice numbers on an earlier statement
    const near = (a, b) => Math.abs(a - b) <= TOLERANCE_H;
    const dayDiff = (a, b) => Math.abs((Date.parse(a) - Date.parse(b)) / 86400e3);
    const results = clean.map((l) => {
      if (l.amount_h < 0) return { ...l, result: 'CREDIT', invoice_id: null, diff_h: null };   // money back from the supplier: no photo to look for
      const k = l.invoice_no ? norm(l.invoice_no) : null;
      if (k) { if (seen.has(k) || billed.has(k)) return { ...l, result: 'DUPLICATE', invoice_id: null, diff_h: null }; seen.add(k); }
      let mine = k ? pool.find((i) => !used.has(i.id) && norm(i.invoice_no) === k) : null;
      if (!mine) { // no number, or a number we never typed: the same amount in the same branch on the same day (or a day off)
        const cands = pool.filter((i) => !used.has(i.id) && !(k && i.invoice_no && norm(i.invoice_no) !== k) && near(i.total_h, l.amount_h)
          && (!l.branch_id || i.branch_id === l.branch_id) && (!l.line_date || dayDiff(i.invoice_date, l.line_date) <= 1));
        if (cands.length === 1 || (cands.length > 1 && l.branch_id && l.line_date)) mine = cands.sort((a, b) => (a.invoice_date === l.line_date ? -1 : 1) - (b.invoice_date === l.line_date ? -1 : 1))[0];
      }
      if (!mine) return { ...l, result: 'NO_PHOTO', invoice_id: null, diff_h: null };
      used.add(mine.id);
      if (l.invoice_no && !mine.invoice_no) db.prepare('UPDATE branch_invoices SET invoice_no=? WHERE id=?').run(l.invoice_no, mine.id); // the statement tells us the number the branch could not read
      const diff = l.amount_h - mine.total_h;
      return { ...l, invoice_id: mine.id, diff_h: diff, result: near(diff, 0) ? 'MATCH' : 'AMOUNT_DIFFERS', branch_id: l.branch_id || mine.branch_id };
    });
    const problems = results.filter((r) => !FINE.includes(r.result)).length;
    const sid = Number(db.prepare(`INSERT INTO branch_statements (supplier_id, from_date, to_date, file_name, includes_vat, line_count, problem_count, created_by, created_at) VALUES (?,?,?,?,?,?,?,?,?)`)
      .run(sup.id, f, t, text(file_name, 120), includes_vat ? 1 : 0, results.length, problems, user.id, now()).lastInsertRowid);
    const ins = db.prepare(`INSERT INTO branch_statement_lines (statement_id, row_no, line_date, branch_text, branch_id, invoice_no, amount_h, invoice_id, result, diff_h) VALUES (?,?,?,?,?,?,?,?,?,?)`);
    for (const r of results) ins.run(sid, r.row_no, r.line_date, r.branch_text, r.branch_id, r.invoice_no, r.amount_h, r.invoice_id, r.result, r.diff_h);
    const notOn = pool.filter((i) => !used.has(i.id) && i.invoice_date >= f && i.invoice_date <= t).length;
    audit(db, user, 'BRANCH_STATEMENT', 'branch_statement', sid, `Supplier statement imported: ${sup.supplier_name} ${f} to ${t}, ${results.length} line(s), ${problems} to look at, ${notOn} photo(s) not on it`);
    // accounts and HR work on the problems together (Ahmed): HR is told; the importer sees them on screen
    if (problems || notOn) {
      const N = require('./notify');
      N.notify(db, [...N.roleUsers(db, 'HR_MANAGER'), ...N.roleUsers(db, 'ACCOUNTANT')], { kind: 'REQUEST', title: `Statement of ${sup.supplier_name}: ${problems + notOn} line(s) need a look`,
        body: `${f} to ${t}: ${problems} statement line(s) do not agree with the branch photos and ${notOn} photo(s) are not on the statement.`, link: `#/branch-invoices?tab=statements&id=${sid}` }, user);
    }
    return getStatement(db, user, sid);
  });
}
function listStatements(db, user, { supplier_id } = {}) {
  only(user, [...SEE, 'GENERAL_MANAGER'], 'You do not have access to this');
  return db.prepare(`SELECT st.*, s.supplier_name, u.name AS created_by_name,
      (SELECT COUNT(*) FROM branch_statement_lines l WHERE l.statement_id=st.id AND l.result NOT IN ('MATCH','CREDIT') AND l.resolved_at IS NULL) AS open_count
    FROM branch_statements st JOIN suppliers s ON s.id=st.supplier_id JOIN users u ON u.id=st.created_by ${supplier_id ? 'WHERE st.supplier_id=?' : ''} ORDER BY st.id DESC LIMIT 200`).all(...(supplier_id ? [id(supplier_id, 'supplier')] : []));
}
function getStatement(db, user, statementId) {
  only(user, [...SEE, 'GENERAL_MANAGER'], 'You do not have access to this');
  const st = db.prepare('SELECT st.*, s.supplier_name, u.name AS created_by_name FROM branch_statements st JOIN suppliers s ON s.id=st.supplier_id JOIN users u ON u.id=st.created_by WHERE st.id=?').get(id(statementId, 'statement'));
  if (!st) throw notFound('Statement not found');
  const lines = db.prepare(`SELECT l.*, b.branch_name, i.invoice_date, i.total_h AS ours_h, i.invoice_no AS our_invoice_no, i.branch_id AS our_branch_id, ob.branch_name AS our_branch_name, r.name AS resolved_by_name
    FROM branch_statement_lines l LEFT JOIN branches b ON b.id=l.branch_id LEFT JOIN branch_invoices i ON i.id=l.invoice_id LEFT JOIN branches ob ON ob.id=i.branch_id LEFT JOIN users r ON r.id=l.resolved_by
    WHERE l.statement_id=? ORDER BY l.row_no`).all(st.id);
  const notOn = db.prepare(`SELECT i.id, i.branch_id, i.invoice_date, i.invoice_no, i.total_h, b.branch_name FROM branch_invoices i JOIN branches b ON b.id=i.branch_id
    WHERE i.supplier_id=? AND i.cancelled_at IS NULL AND i.invoice_date BETWEEN ? AND ? AND NOT EXISTS (SELECT 1 FROM branch_statement_lines l WHERE l.invoice_id=i.id) ORDER BY i.invoice_date, b.branch_name`).all(st.supplier_id, st.from_date, st.to_date);
  const count = (r) => lines.filter((x) => x.result === r).length;
  return { ...st, lines, not_on_statement: notOn,
    totals: { statement_h: lines.reduce((a, l) => a + l.amount_h, 0), matched_h: lines.filter((l) => l.invoice_id).reduce((a, l) => a + (l.ours_h || 0), 0), not_on_h: notOn.reduce((a, i) => a + i.total_h, 0) },
    counts: { match: count('MATCH'), differs: count('AMOUNT_DIFFERS'), no_photo: count('NO_PHOTO'), duplicate: count('DUPLICATE'), credit: count('CREDIT'), not_on: notOn.length, open: lines.filter((l) => !FINE.includes(l.result) && !l.resolved_at).length } };
}
/** A wrong import (wrong file, wrong period) is taken out whole; the photos it matched are free to match again. */
function removeStatement(db, user, statementId) {
  only(user, FIN, 'Only the accountant or the CFO can remove a statement');
  const st = db.prepare('SELECT st.*, s.supplier_name FROM branch_statements st JOIN suppliers s ON s.id=st.supplier_id WHERE st.id=?').get(id(statementId, 'statement'));
  if (!st) throw notFound('Statement not found');
  db.tx(() => {
    db.prepare('DELETE FROM branch_statement_lines WHERE statement_id=?').run(st.id);
    db.prepare('DELETE FROM branch_statements WHERE id=?').run(st.id);
    audit(db, user, 'BRANCH_STATEMENT', 'branch_statement', st.id, `Supplier statement removed: ${st.supplier_name} ${st.from_date} to ${st.to_date}`);
  });
  return { ok: true };
}
/** Accounts or HR settle a statement line that does not agree (the supplier was told, the branch found the paper, …). */
function resolveLine(db, user, lineId, { note, undo }) {
  only(user, WORK, 'Only accounts or HR can settle this');
  const l = db.prepare('SELECT * FROM branch_statement_lines WHERE id=?').get(id(lineId, 'line'));
  if (!l) throw notFound('Line not found');
  if (undo) { db.prepare('UPDATE branch_statement_lines SET resolved_by=NULL, resolved_at=NULL, resolve_note=NULL WHERE id=?').run(l.id); return { ok: true }; }
  const why = text(note, 300);
  if (!why) throw bad('Write what was done about it');
  db.prepare('UPDATE branch_statement_lines SET resolved_by=?, resolved_at=?, resolve_note=? WHERE id=?').run(user.id, now(), why, l.id);
  audit(db, user, 'BRANCH_STATEMENT', 'branch_statement', l.statement_id, `Statement line ${l.row_no} settled: ${why}`);
  return { ok: true };
}

// ───────────────────────── the morning check: fewer or more photos than expected ─────────────────────────
/** Runs from the hourly job. From 09:00 Riyadh, once a day, it judges yesterday for every branch: a branch that uploaded
    fewer invoices than expected (and did not say "no delivery") or more is written down, the branch is told, and accounts
    and HR get one summary. Returns how many alerts were made. */
function morningCheck(db, at = new Date()) {
  const local = riyadh(at);
  if (local.slice(11, 16) < '09:00') return 0;
  const day = addDays(local.slice(0, 10), -1);
  const KEY = 'branch_invoices.checked';
  if (db.prepare('SELECT value FROM app_meta WHERE key=?').get(KEY)?.value === day) return 0;
  const N = require('./notify');
  let made = 0; const byBranch = new Map();
  db.tx(() => {
    db.prepare('INSERT INTO app_meta (key, value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run(KEY, day);
    for (const b of db.prepare('SELECT id, branch_name FROM branches WHERE active=1').all()) {
      for (const r of dayStatus(db, b.id, day)) {
        if (!['MISSING', 'FEWER', 'MORE'].includes(r.state)) continue;
        const kind = r.state === 'MORE' ? 'MORE' : 'FEWER';
        const ins = db.prepare('INSERT INTO branch_invoice_alerts (day, branch_id, supplier_id, expected, uploaded, kind, created_at) VALUES (?,?,?,?,?,?,?) ON CONFLICT(day, branch_id, supplier_id) DO NOTHING').run(day, b.id, r.supplier_id, r.expected, r.uploaded, kind, now());
        if (!ins.changes) continue;
        made++;
        if (!byBranch.has(b.id)) byBranch.set(b.id, { name: b.branch_name, lines: [] });
        byBranch.get(b.id).lines.push(`${r.supplier_name}: ${r.uploaded} of ${r.expected}`);
      }
    }
    for (const [bid, x] of byBranch) {
      N.notify(db, N.roleUsers(db, 'BRANCH', { branch_id: bid }), { kind: 'REQUEST', title: `Supplier invoices of ${day}: ${x.lines.length} supplier(s) do not add up`,
        body: `${x.lines.join(' · ')}. Add the missing photos today, or mark "No delivery" if nothing came.`, link: `${LINK_BRANCH}?date=${day}` }, null);
    }
    if (byBranch.size) {
      N.notify(db, [...N.roleUsers(db, 'ACCOUNTANT'), ...N.roleUsers(db, 'HR_MANAGER')], { kind: 'REQUEST', title: `Supplier invoices of ${day}: ${byBranch.size} branch(es) to check`,
        body: [...byBranch.values()].map((x) => `${x.name} (${x.lines.join(', ')})`).join(' · '), link: LINK_OFFICE }, null);
    }
  });
  return made;
}
function listAlerts(db, user, { open = '1', from, to, branch_id } = {}) {
  only(user, [...SEE, 'GENERAL_MANAGER'], 'You do not have access to this');
  const where = ['1=1'], p = [];
  if (String(open) === '1') where.push('a.resolved_at IS NULL');
  if (from) { where.push('a.day>=?'); p.push(reqDate(from, 'from')); }
  if (to) { where.push('a.day<=?'); p.push(reqDate(to, 'to')); }
  if (branch_id) { where.push('a.branch_id=?'); p.push(id(branch_id, 'branch')); }
  return db.prepare(`SELECT a.*, b.branch_name, s.supplier_name, u.name AS resolved_by_name,
      (SELECT COUNT(*) FROM branch_invoices i WHERE i.branch_id=a.branch_id AND i.supplier_id=a.supplier_id AND i.invoice_date=a.day AND i.cancelled_at IS NULL) AS uploaded_now,
      (SELECT 1 FROM branch_no_delivery n WHERE n.branch_id=a.branch_id AND n.supplier_id=a.supplier_id AND n.day=a.day) AS none_now
    FROM branch_invoice_alerts a JOIN branches b ON b.id=a.branch_id JOIN suppliers s ON s.id=a.supplier_id LEFT JOIN users u ON u.id=a.resolved_by
    WHERE ${where.join(' AND ')} ORDER BY a.day DESC, b.branch_name LIMIT 1000`).all(...p);
}
function resolveAlert(db, user, alertId, { note, undo }) {
  only(user, WORK, 'Only accounts or HR can settle this');
  const a = db.prepare('SELECT a.*, b.branch_name, s.supplier_name FROM branch_invoice_alerts a JOIN branches b ON b.id=a.branch_id JOIN suppliers s ON s.id=a.supplier_id WHERE a.id=?').get(id(alertId, 'alert'));
  if (!a) throw notFound('Not found');
  if (undo) { db.prepare('UPDATE branch_invoice_alerts SET resolved_by=NULL, resolved_at=NULL, resolve_note=NULL WHERE id=?').run(a.id); return { ok: true }; }
  const why = text(note, 300);
  if (!why) throw bad('Write what was done about it');
  db.prepare('UPDATE branch_invoice_alerts SET resolved_by=?, resolved_at=?, resolve_note=? WHERE id=?').run(user.id, now(), why, a.id);
  audit(db, user, 'BRANCH_INVOICE', 'branch_invoice_alert', a.id, `Invoice count settled: ${a.branch_name} / ${a.supplier_name} ${a.day} — ${why}`);
  return { ok: true };
}
/** The branches and the active suppliers, for the office screen's filters and forms (HR has no other list of them). */
function lists(db, user) {
  only(user, [...SEE, 'GENERAL_MANAGER'], 'You do not have access to this');
  return { branches: db.prepare('SELECT id, branch_name FROM branches WHERE active=1 ORDER BY branch_name').all(), suppliers: db.prepare('SELECT id, supplier_name FROM suppliers WHERE active=1 ORDER BY supplier_name').all() };
}
/** For the office home tiles: open problems. */
function openCounts(db) {
  return { alerts: db.prepare('SELECT COUNT(*) n FROM branch_invoice_alerts WHERE resolved_at IS NULL').get().n,
    lines: db.prepare("SELECT COUNT(*) n FROM branch_statement_lines WHERE result NOT IN ('MATCH','CREDIT') AND resolved_at IS NULL").get().n };
}

module.exports = { SQL, FIN, SEE, WORK, GATE_FROM, BACK_DAYS, TOLERANCE_H, listRules, saveRule, removeRule, expectedFor, dayStatus, gateDay, gateMissing, assertGate,
  branchToday, addInvoice, markNoDelivery, cancelInvoice, updateInvoice, getInvoice, photo, listInvoices, monthBoard,
  importStatement, listStatements, getStatement, removeStatement, resolveLine, morningCheck, listAlerts, resolveAlert, openCounts, lists, internal: { norm, findBranch, weekday } };
