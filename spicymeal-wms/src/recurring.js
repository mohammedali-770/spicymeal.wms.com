'use strict';
// Recurring payments: rent, salaries, electricity, government fees and the like.
//   • cost centers come only from an imported file (codes kept exactly as written, nothing ever deleted);
//   • a recurring payment is the definition; every due period is its own row (an "occurrence");
//   • each payment made against a period is kept, and a mistake is reversed, never deleted.
// All money is integer halalas (1 SAR = 100). Dates are Riyadh business dates (YYYY-MM-DD).
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const S = require('./services');
const { putFile, readFile } = require('./filestore');

const { AppError, money, audit, id, reqDate, bad, notFound, conflict, now, today, addDays } = S;
const ACC = 'ACCOUNTANT', CFO = 'CFO', ADM = 'ADMIN';
const canSee = (u) => { if (![ACC, CFO, ADM].includes(u.role)) throw new AppError(403, 'You do not have access to this'); };
const finOnly = (u) => { if (![ACC, CFO].includes(u.role)) throw new AppError(403, 'Accounts access only'); };
const admOnly = (u) => { if (u.role !== ADM) throw new AppError(403, 'Only the administrator can do this'); };
const sar = (h) => (h / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const text = (v, field, max, required = false) => {
  if (v !== undefined && v !== null && typeof v !== 'string' && typeof v !== 'number') throw bad(`Invalid ${field}`);
  const s = String(v ?? '').trim().replace(/\s+/g, ' ');
  if (!s) { if (required) throw bad(`${field} is required`); return null; }
  if (s.length > max) throw bad(`${field} is too long (at most ${max} characters)`);
  return s;
};
const oneOf = (v, list, field) => { if (!list.includes(v)) throw bad(`Invalid ${field}`); return v; };
const meta = (db, k) => db.prepare('SELECT value FROM app_meta WHERE key=?').get(k)?.value;
const lastId = (r) => Number(r.lastInsertRowid);

// ───────────────────────── expense categories ─────────────────────────
function listCategories(db, user) {
  canSee(user);
  const all = db.prepare(`SELECT c.*, (SELECT COUNT(*) FROM recurring_payments r WHERE r.category_id=c.id OR r.subcategory_id=c.id) AS used
    FROM expense_categories c ORDER BY c.sort_order, c.id`).all();
  return { can_edit: user.role === ADM,
    categories: all.filter((c) => !c.parent_id).map((c) => ({ ...c, subs: all.filter((x) => x.parent_id === c.id) })) };
}
function saveCategory(db, user, catId, body) {
  admOnly(user);
  const cur = catId == null ? null : db.prepare('SELECT * FROM expense_categories WHERE id=?').get(id(catId, 'category'));
  if (catId != null && !cur) throw notFound('Category not found');
  const name_en = text(body.name_en, 'English name', 80, true), name_ar = text(body.name_ar, 'Arabic name', 80);
  let parent = cur ? cur.parent_id : null;
  if (!cur && body.parent_id !== undefined && body.parent_id !== '' && body.parent_id !== null) {
    const p = db.prepare('SELECT * FROM expense_categories WHERE id=?').get(id(body.parent_id, 'category'));
    if (!p || p.parent_id) throw bad('Choose a main category');
    parent = p.id;
  }
  if (db.prepare('SELECT 1 FROM expense_categories WHERE COALESCE(parent_id,0)=? AND name_en=? AND id<>?').get(parent || 0, name_en, cur?.id || 0)) throw conflict(`"${name_en}" already exists`);
  if (cur) {
    const active = body.active === undefined ? cur.active : body.active ? 1 : 0;
    db.prepare('UPDATE expense_categories SET name_en=?, name_ar=?, active=? WHERE id=?').run(name_en, name_ar, active, cur.id);
    audit(db, user, 'CATEGORY_CHANGED', 'expense_category', cur.id, `Expense category ${cur.name_en}${cur.name_en !== name_en ? ` → ${name_en}` : ''}${active !== cur.active ? (active ? ' (switched on)' : ' (switched off)') : ''}`);
    return { id: cur.id };
  }
  const order = db.prepare('SELECT COALESCE(MAX(sort_order),0)+1 n FROM expense_categories WHERE COALESCE(parent_id,0)=?').get(parent || 0).n;
  const nid = lastId(db.prepare('INSERT INTO expense_categories (parent_id, name_en, name_ar, sort_order) VALUES (?,?,?,?)').run(parent, name_en, name_ar, order));
  audit(db, user, 'CATEGORY_ADDED', 'expense_category', nid, `Expense category added: ${name_en}`);
  return { id: nid };
}

// ───────────────────────── cost centers ─────────────────────────
function listCostCenters(db, user, { search, status } = {}) {
  canSee(user);
  const q = String(search || '').trim().slice(0, 100);
  const rows = db.prepare(`SELECT c.*, (SELECT COUNT(*) FROM recurring_payments r WHERE r.cost_center_id=c.id) AS used FROM cost_centers c
    WHERE (?1='' OR c.code LIKE '%'||?1||'%' OR c.name LIKE '%'||?1||'%' OR c.department LIKE '%'||?1||'%' OR c.branch LIKE '%'||?1||'%')
      AND (?2='all' OR c.active = CASE ?2 WHEN 'active' THEN 1 ELSE 0 END) ORDER BY c.code COLLATE NOCASE`).all(q, ['active', 'inactive'].includes(status) ? status : 'all');
  const counts = db.prepare('SELECT COUNT(*) AS total, COALESCE(SUM(active),0) AS active FROM cost_centers').get();
  return { cost_centers: rows, can_edit: user.role === ADM,
    summary: { ...counts, setup_pending: counts.total === 0, last_import: db.prepare('SELECT i.id, i.file_name, i.imported_at, u.name AS by_name FROM cost_center_imports i JOIN users u ON u.id=i.imported_by ORDER BY i.id DESC LIMIT 1').get() || null } };
}
// Codes come from the file and are never edited here; nothing is deleted.
function saveCostCenter(db, user, ccId, body) {
  admOnly(user);
  const cur = db.prepare('SELECT * FROM cost_centers WHERE id=?').get(id(ccId, 'cost center'));
  if (!cur) throw notFound('Cost center not found');
  if (body.code !== undefined && String(body.code) !== cur.code) throw bad('Cost center codes come from the imported file and cannot be changed');
  const next = { name: text(body.name ?? cur.name, 'Name', 200, true),
    department: body.department === undefined ? cur.department : text(body.department, 'Department', 200),
    branch: body.branch === undefined ? cur.branch : text(body.branch, 'Branch', 200),
    description: body.description === undefined ? cur.description : text(body.description, 'Description', 1000),
    active: body.active === undefined ? cur.active : body.active ? 1 : 0 };
  db.prepare('UPDATE cost_centers SET name=?, department=?, branch=?, description=?, active=?, updated_at=? WHERE id=?').run(next.name, next.department, next.branch, next.description, next.active, now(), cur.id);
  const changed = Object.keys(next).filter((k) => next[k] !== cur[k]);
  if (changed.length) audit(db, user, 'COST_CENTER_CHANGED', 'cost_center', cur.id, `Cost center ${cur.code}: ${changed.map((k) => (k === 'active' ? (next.active ? 'switched on' : 'switched off') : `${k} "${cur[k] ?? ''}" → "${next[k] ?? ''}"`)).join('; ')}`);
  return { ok: true };
}

const CC_FIELDS = ['name', 'department', 'branch', 'description'];
const STATUS_WORDS = { active: 1, yes: 1, y: 1, 1: 1, true: 1, 'نشط': 1, 'فعال': 1, 'نعم': 1, inactive: 0, no: 0, n: 0, 0: 0, false: 0, 'غير نشط': 0, 'غير فعال': 0, 'لا': 0 };
const MAX_IMPORT_ROWS = 3000;
// Checks every row of an uploaded file against the directory. Saves nothing.
function evaluateImport(db, rows) {
  if (!Array.isArray(rows) || !rows.length) throw bad('The file has no rows to import');
  if (rows.length > MAX_IMPORT_ROWS) throw bad(`The file has too many rows (at most ${MAX_IMPORT_ROWS})`);
  const existing = new Map(db.prepare('SELECT * FROM cost_centers').all().map((c) => [c.code.toLowerCase(), c]));
  const cell = (v) => (v === undefined || v === null ? undefined : typeof v === 'string' || typeof v === 'number' ? String(v).trim() : '');
  const seen = new Map();
  const out = rows.map((r, i) => {
    if (!r || typeof r !== 'object') throw bad('Invalid data');
    const o = { row_number: Number.isInteger(r.row_number) && r.row_number > 0 ? r.row_number : i + 1, code: cell(r.code) ?? '', name: (cell(r.name) ?? '').replace(/\s+/g, ' '), errors: [], changes: [], skip: r.skip === true };
    for (const f of ['department', 'branch', 'description']) { const v = cell(r[f]); o[f] = v === undefined ? undefined : v.replace(/\s+/g, ' '); }
    const st = cell(r.status);
    o.status = st === undefined || st === '' ? undefined : STATUS_WORDS[st.toLowerCase()];
    if (st && o.status === undefined) o.errors.push(`Status "${st.slice(0, 30)}" is not understood (use Active or Inactive)`);
    if (!o.code) o.errors.push('The code is missing');
    else if (o.code.length > 50) o.errors.push('The code is longer than 50 characters');
    if (!o.name) o.errors.push('The name is missing');
    else if (o.name.length > 200) o.errors.push('The name is longer than 200 characters');
    for (const [f, max] of [['department', 200], ['branch', 200], ['description', 1000]]) if (o[f] && o[f].length > max) o.errors.push(`The ${f} is too long`);
    if (o.code && !o.skip) { const k = o.code.toLowerCase(); (seen.get(k) || seen.set(k, []).get(k)).push(o); }
    return o;
  });
  for (const list of seen.values()) if (list.length > 1) for (const o of list) o.errors.push(`This code appears more than once in the file (rows ${list.map((x) => x.row_number).join(', ')})`);
  const summary = { total: out.length, created: 0, updated: 0, unchanged: 0, skipped: 0, rejected: 0 };
  for (const o of out) {
    const cur = o.code ? existing.get(o.code.toLowerCase()) : null;
    o.cost_center_id = cur?.id ?? null;
    if (o.skip) o.outcome = 'SKIPPED';
    else if (o.errors.length) o.outcome = 'REJECTED';
    else if (!cur) o.outcome = 'CREATED';
    else {
      // a column that was not in the file keeps what is on record; an empty cell clears it
      o.next = { name: o.name, active: o.status === undefined ? cur.active : o.status };
      for (const f of ['department', 'branch', 'description']) o.next[f] = o[f] === undefined ? cur[f] : o[f] || null;
      for (const f of [...CC_FIELDS, 'active']) if ((o.next[f] ?? null) !== (cur[f] ?? null)) o.changes.push({ field: f, from: cur[f], to: o.next[f] });
      o.outcome = o.changes.length ? 'UPDATED' : 'UNCHANGED';
    }
    summary[o.outcome.toLowerCase()]++;
  }
  return { rows: out, summary, not_in_file: [...existing.values()].filter((c) => !seen.has(c.code.toLowerCase())).length };
}
function importCostCenters(db, user, body) {
  admOnly(user);
  const file = text(body.file_name, 'File name', 200, true), sheet = text(body.sheet_name, 'Sheet', 100);
  const ev = evaluateImport(db, body.rows);
  if (body.confirm !== true) return { saved: false, ...ev };
  if (ev.summary.created + ev.summary.updated + ev.summary.unchanged === 0) throw bad('There are no valid rows to import');
  return db.tx(() => {
    const t = now(), s = ev.summary;
    const impId = lastId(db.prepare(`INSERT INTO cost_center_imports (file_name, sheet_name, total_rows, created_count, updated_count, unchanged_count, skipped_count, rejected_count, imported_by, imported_at)
      VALUES (?,?,?,?,?,?,?,?,?,?)`).run(file, sheet, s.total, s.created, s.updated, s.unchanged, s.skipped, s.rejected, user.id, t));
    const log = db.prepare('INSERT INTO cost_center_import_rows (import_id, row_number, code, name, outcome, message, cost_center_id) VALUES (?,?,?,?,?,?,?)');
    for (const r of ev.rows) {
      let cc = r.cost_center_id;
      if (r.outcome === 'CREATED') cc = lastId(db.prepare('INSERT INTO cost_centers (code, name, department, branch, description, active, created_import_id, updated_import_id, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?)')
        .run(r.code, r.name, r.department || null, r.branch || null, r.description || null, r.status ?? 1, impId, impId, t, t));
      else if (r.outcome === 'UPDATED') db.prepare('UPDATE cost_centers SET name=?, department=?, branch=?, description=?, active=?, updated_import_id=?, updated_at=? WHERE id=?')
        .run(r.next.name, r.next.department, r.next.branch, r.next.description, r.next.active, impId, t, cc);
      const msg = r.errors.length ? r.errors.join('; ') : r.changes.length ? r.changes.map((c) => `${c.field}: "${c.from ?? ''}" → "${c.to ?? ''}"`).join('; ') : null;
      log.run(impId, r.row_number, r.code ? r.code.slice(0, 60) : null, r.name ? r.name.slice(0, 200) : null, r.outcome, msg ? msg.slice(0, 500) : null, cc);
    }
    audit(db, user, 'COST_CENTERS_IMPORTED', 'cost_center_import', impId, `Cost centers imported from ${file}: ${s.created} new, ${s.updated} updated, ${s.unchanged} unchanged, ${s.skipped} skipped, ${s.rejected} rejected`);
    return { saved: true, import_id: impId, summary: s };
  });
}
function listImports(db, user) {
  canSee(user);
  return db.prepare('SELECT i.*, u.name AS by_name FROM cost_center_imports i JOIN users u ON u.id=i.imported_by ORDER BY i.id DESC LIMIT 200').all();
}
function getImport(db, user, impId) {
  canSee(user);
  const imp = db.prepare('SELECT i.*, u.name AS by_name FROM cost_center_imports i JOIN users u ON u.id=i.imported_by WHERE i.id=?').get(id(impId, 'import'));
  if (!imp) throw notFound('Import not found');
  return { ...imp, rows: db.prepare('SELECT * FROM cost_center_import_rows WHERE import_id=? ORDER BY row_number, id').all(imp.id) };
}

// ───────────────────────── schedule arithmetic ─────────────────────────
const FREQ = { WEEKLY: ['day', 7], BIWEEKLY: ['day', 14], MONTHLY: ['month', 1], QUARTERLY: ['month', 3], SEMIANNUAL: ['month', 6], ANNUAL: ['month', 12] };
const METHODS = ['BANK_TRANSFER', 'SADAD', 'DIRECT_DEBIT', 'CHEQUE', 'CARD', 'CASH', 'OTHER'];
const step = (d) => (d.frequency !== 'CUSTOM' ? FREQ[d.frequency] : d.interval_unit === 'month' ? ['month', d.interval_count] : ['day', d.interval_count * (d.interval_unit === 'week' ? 7 : 1)]);
const iso = (y, m, day) => `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
// Months are always counted from the start date, so the 31st stays the 31st wherever the month has one
// (31 Jan → 28 Feb → 31 Mar), instead of drifting to the 28th for good.
function addMonths(d, n) {
  const [y, m, day] = d.split('-').map(Number);
  const t = y * 12 + (m - 1) + n, yy = Math.floor(t / 12), mm = t % 12;
  return iso(yy, mm + 1, Math.min(day, new Date(Date.UTC(yy, mm + 1, 0)).getUTCDate()));
}
const daysBetween = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000);
const kth = (d, k) => { const [u, n] = step(d); return u === 'day' ? addDays(d.start_date, k * n) : addMonths(d.start_date, k * n); };
function scheduleBetween(d, from, to, max = 3000) {
  const end = d.end_date && d.end_date < to ? d.end_date : to;
  const [u, n] = step(d);
  let k = 0;
  if (from > d.start_date) {
    if (u === 'day') k = Math.ceil(daysBetween(d.start_date, from) / n);
    else { const [sy, sm] = d.start_date.split('-').map(Number), [fy, fm] = from.split('-').map(Number); k = Math.max(0, Math.floor(((fy - sy) * 12 + fm - sm) / n) - 1); }
  }
  const out = [];
  for (; out.length < max; k++) { const x = kth(d, k); if (x > end) break; if (x >= from) out.push(x); }
  return out;
}
function periodKey(d, date) {
  const [u, n] = step(d), y = date.slice(0, 4), m = Number(date.slice(5, 7));
  if (u === 'month' && n === 1) return date.slice(0, 7);
  if (u === 'month' && n === 3) return `${y}-Q${Math.ceil(m / 3)}`;
  if (u === 'month' && n === 6) return `${y}-H${m <= 6 ? 1 : 2}`;
  if (u === 'month' && n === 12) return y;
  return date;
}
// What one payment costs per month, before rounding; totals add these up and round once (rounding each one loses halalas).
const monthlyExact = (d) => { const [u, n] = step(d); return u === 'month' ? d.expected_amount_h / n : (d.expected_amount_h * 30.4375) / n; };
const monthlyCommitment = (d) => Math.round(monthlyExact(d));

// ───────────────────────── settings ─────────────────────────
const horizonDays = (db) => { const n = Number(meta(db, 'recurring.horizon_days')); return Number.isInteger(n) && n >= 35 && n <= 400 ? n : 60; };
// Week start for the weekly report (0 = Sunday … 6 = Saturday; Saturday by default) and which reminders are shown.
const REMINDER_KEYS = ['d7', 'd3', 'd1', 'd0', 'overdue'];
const weekStart = (db) => { const n = Number(meta(db, 'recurring.week_start') ?? 6); return Number.isInteger(n) && n >= 0 && n <= 6 ? n : 6; };
function reminderSettings(db) {
  let saved = {}; try { saved = JSON.parse(meta(db, 'recurring.reminders') || '{}') || {}; } catch { saved = {}; }
  return Object.fromEntries(REMINDER_KEYS.map((k) => [k, saved[k] === undefined ? true : !!saved[k]]));
}
function setHorizon(db, user, body) {
  admOnly(user);
  const put = db.prepare('INSERT INTO app_meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value');
  const said = [];
  return db.tx(() => {
    if (body.horizon_days !== undefined) {
      const n = Number(body.horizon_days);
      if (!Number.isInteger(n) || n < 35 || n > 400) throw bad('Choose between 35 and 400 days');
      put.run('recurring.horizon_days', String(n)); said.push(`due periods are created ${n} days ahead`);
    }
    if (body.week_start !== undefined) {
      const w = Number(body.week_start);
      if (!Number.isInteger(w) || w < 0 || w > 6) throw bad('Invalid first day of the week');
      put.run('recurring.week_start', String(w)); said.push(`the week starts on ${['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][w]}`);
    }
    if (body.reminders !== undefined) {
      if (!body.reminders || typeof body.reminders !== 'object' || Array.isArray(body.reminders)) throw bad('Invalid reminders');
      const r = Object.fromEntries(REMINDER_KEYS.map((k) => [k, !!body.reminders[k]]));
      put.run('recurring.reminders', JSON.stringify(r)); said.push(`reminders: ${REMINDER_KEYS.filter((k) => r[k]).join(', ') || 'none'}`);
    }
    if (body.escalation !== undefined) {
      if (!body.escalation || typeof body.escalation !== 'object') throw bad('Invalid reminder steps');
      said.push(...require('./payremind').saveSettings(db, body.escalation));
    }
    if (!said.length) throw bad('Nothing to save');
    audit(db, user, 'SETTINGS_CHANGED', 'settings', null, `Recurring payments: ${said.join('; ')}`);
    if (body.horizon_days !== undefined) generateAll(db);
    return { horizon_days: horizonDays(db), week_start: weekStart(db), reminders: reminderSettings(db) };
  });
}

// ───────────────────────── occurrences: creation ─────────────────────────
function insertOccurrence(db, d, date, origin, amount_h = d.expected_amount_h, notes = null, modified = 0) {
  const r = db.prepare(`INSERT OR IGNORE INTO payment_occurrences (recurring_payment_id, origin, scheduled_date, period_key, due_date, expected_amount_h, notes, user_modified, created_at)
    VALUES (?,?,?,?,?,?,?,?,?)`).run(d.id, origin, date, periodKey(d, date), date, amount_h, notes, modified, now());
  if (!r.changes) return null;
  const oid = lastId(r);
  db.prepare('UPDATE payment_occurrences SET code=? WHERE id=?').run(`DUE-${String(oid).padStart(6, '0')}`, oid);
  return oid;
}
// Creates the due periods that are missing up to the planning horizon. Safe to run again and again.
function generateFor(db, d) {
  if (!d.active) return 0;
  let n = 0;
  for (const date of scheduleBetween(d, d.generate_from, addDays(today(), horizonDays(db)))) if (insertOccurrence(db, d, date, 'SCHEDULE')) n++;
  return n;
}
// Runs when the server starts and every hour. It is also the upgrade step for periods paid before their split was kept.
function generateAll(db) {
  let n = 0;
  for (const d of db.prepare('SELECT * FROM recurring_payments WHERE active=1').all()) n += generateFor(db, d);
  keepPaidSplits(db);
  return n;
}
// Periods nobody has touched: no payment, no bill amount, not edited, not cancelled, no split of its own.
// (A reminder someone has read does not count: it is only a note that they saw it.)
const UNTOUCHED = `o.origin='SCHEDULE' AND o.user_modified=0 AND o.cancelled=0 AND o.actual_amount_h IS NULL AND o.alloc_mode IS NULL AND NOT EXISTS (SELECT 1 FROM occurrence_payments p WHERE p.occurrence_id=o.id)
  AND NOT EXISTS (SELECT 1 FROM finance_files f WHERE f.occurrence_id=o.id) AND NOT EXISTS (SELECT 1 FROM change_requests q WHERE q.occurrence_id=o.id) AND NOT EXISTS (SELECT 1 FROM occurrence_adjustments a WHERE a.occurrence_id=o.id)`;
const dropOccurrence = (db, occId) => {
  db.prepare('DELETE FROM reminder_reads WHERE occurrence_id=?').run(occId);
  db.prepare('DELETE FROM payment_occurrences WHERE id=?').run(occId);
};
// Brings the untouched periods from `from` onward in line with the definition: those that still fit take its amount,
// those that no longer fit are removed, and the missing ones are created. Touched periods are never changed here.
function refreshFuture(db, d, from = today()) {
  const t = today(), start = d.generate_from > from ? d.generate_from : from;
  const keep = new Set(d.active ? scheduleBetween(d, start, addDays(t, horizonDays(db))) : []);
  for (const o of db.prepare(`SELECT o.id, o.scheduled_date, o.expected_amount_h FROM payment_occurrences o WHERE o.recurring_payment_id=? AND o.scheduled_date>=? AND ${UNTOUCHED}`).all(d.id, from)) {
    // a new amount applies from today on; a past period keeps the amount it had
    if (keep.has(o.scheduled_date)) db.prepare('UPDATE payment_occurrences SET expected_amount_h=?, period_key=? WHERE id=?').run(o.scheduled_date >= t ? d.expected_amount_h : o.expected_amount_h, periodKey(d, o.scheduled_date), o.id);
    else dropOccurrence(db, o.id);
  }
  return generateFor(db, d);
}
// A due period that has been paid keeps the cost-center split it had when it was first paid, so a later change to the
// recurring payment (its cost center or standing split) does not move spending that is already paid. Periods with a split
// of their own keep that instead. occId = null does every paid period that has none yet: periods paid before this was kept
// get the split as it is when this first runs — the only split on record; nothing older is known and nothing is invented.
function keepPaidSplits(db, occId = null) {
  const list = db.prepare(`SELECT o.id, o.recurring_payment_id, rp.cost_center_id FROM payment_occurrences o JOIN recurring_payments rp ON rp.id=o.recurring_payment_id
    WHERE (?1 IS NULL OR o.id=?1) AND o.alloc_mode IS NULL AND o.alloc_snapshot IS NULL AND EXISTS (SELECT 1 FROM occurrence_payments p WHERE p.occurrence_id=o.id AND p.reversed_at IS NULL)`).all(occId);
  const tpl = db.prepare('SELECT cost_center_id, percent_bp FROM recurring_allocations WHERE recurring_payment_id=? ORDER BY id');
  const put = db.prepare('UPDATE payment_occurrences SET alloc_snapshot=?, alloc_snapshot_at=? WHERE id=?');
  for (const o of list) {
    const rows = tpl.all(o.recurring_payment_id).map((r) => ({ cost_center_id: r.cost_center_id, percent_bp: r.percent_bp }));
    put.run(JSON.stringify(rows.length ? rows : o.cost_center_id ? [{ cost_center_id: o.cost_center_id, percent_bp: 10000 }] : []), now(), o.id);
  }
  return list.length;
}
const hasHistory = (db, rid) => !!db.prepare(`SELECT 1 FROM payment_occurrences o WHERE o.recurring_payment_id=? AND (o.actual_amount_h IS NOT NULL OR EXISTS (SELECT 1 FROM occurrence_payments p WHERE p.occurrence_id=o.id)) LIMIT 1`).get(rid);

// ───────────────────────── occurrences: reading ─────────────────────────
const OCC_SELECT = `SELECT o.*, rp.code AS rp_code, rp.name, rp.payment_type, rp.payment_method, rp.frequency, rp.supplier_id, rp.active AS rp_active, rp.cost_center_id, rp.category_id, rp.vat_included,
    COALESCE(s.supplier_name, rp.beneficiary) AS payee, c.name_en AS category_en, c.name_ar AS category_ar, cc.code AS cc_code, cc.name AS cc_name,
    COALESCE((SELECT SUM(p.amount_h) FROM occurrence_payments p WHERE p.occurrence_id=o.id AND p.reversed_at IS NULL),0) AS paid_h,
    (SELECT MAX(p.paid_date) FROM occurrence_payments p WHERE p.occurrence_id=o.id AND p.reversed_at IS NULL) AS last_paid,
    COALESCE((SELECT SUM(p.amount_h) FROM occurrence_payments p WHERE p.occurrence_id=o.id AND p.reversed_at IS NULL AND p.confirm_state='WAITING'),0) AS waiting_h,
    COALESCE((SELECT SUM(a.amount_h) FROM occurrence_adjustments a WHERE a.occurrence_id=o.id),0) AS adjust_h
  FROM payment_occurrences o JOIN recurring_payments rp ON rp.id=o.recurring_payment_id
  JOIN expense_categories c ON c.id=rp.category_id LEFT JOIN suppliers s ON s.id=rp.supplier_id LEFT JOIN cost_centers cc ON cc.id=rp.cost_center_id`;
const DUE_SOON_DAYS = 7;
// What is payable is this period's real bill once it is entered; until then the expected amount.
// For a variable payment the expected amount is only an estimate.
function decorate(o, t = today()) {
  o.base_h = o.actual_amount_h ?? o.expected_amount_h;   // the invoice amount once recorded, else the expected amount
  o.payable_h = o.base_h + (o.adjust_h || 0);            // plus approved adjustments (credit notes, discounts, penalties)
  o.has_invoice = o.invoice_at != null;
  // VAT is claimed only from a recorded tax invoice; a credit note afterwards takes its part of the VAT back
  o.vat_claimed_h = !o.invoice_vat_h || o.cancelled ? 0 : o.adjust_h < 0 ? Math.round((o.invoice_vat_h * Math.max(0, o.payable_h)) / o.base_h) : o.invoice_vat_h;
  o.estimated = o.payment_type === 'VARIABLE' && o.actual_amount_h == null;
  o.outstanding_h = o.cancelled ? 0 : Math.max(0, o.payable_h - o.paid_h);
  // nothing left to pay (an approved credit note brought a real bill to 0) is settled, not overdue; an estimate is never settled
  o.status = o.cancelled ? 'CANCELLED' : (o.paid_h > 0 || !o.estimated) && o.paid_h >= o.payable_h ? 'PAID' : o.paid_h > 0 ? 'PARTIALLY_PAID'
    : o.due_date < t ? 'OVERDUE' : o.has_invoice ? 'INVOICE_RECEIVED' : o.due_date <= addDays(t, DUE_SOON_DAYS) ? 'DUE' : 'UPCOMING';
  o.overdue = !o.cancelled && o.status !== 'PAID' && o.due_date < t;
  o.days_overdue = o.overdue ? daysBetween(o.due_date, t) : 0;
  return o;
}
const getOcc = (db, occId) => { const o = db.prepare(`${OCC_SELECT} WHERE o.id=?`).get(id(occId, 'due payment')); if (!o) throw notFound('Due payment not found'); return decorate(o); };

function listOccurrences(db, user, { view = 'OPEN', from, to, recurring_id, category_id } = {}) {
  canSee(user);
  const where = [], p = [];
  if (from) { where.push('o.due_date>=?'); p.push(reqDate(from, 'from')); }
  if (to) { where.push('o.due_date<=?'); p.push(reqDate(to, 'to')); }
  if (from && to && from > to) throw bad('"From" date must be on or before "To" date');
  if (recurring_id) { where.push('o.recurring_payment_id=?'); p.push(id(recurring_id, 'recurring payment')); }
  if (category_id) { where.push('rp.category_id=?'); p.push(id(category_id, 'category')); }
  const t = today();
  const all = db.prepare(`${OCC_SELECT} ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY o.due_date, o.id`).all(...p).map((o) => decorate(o, t));
  const v = ['OPEN', 'OVERDUE', 'PAID', 'CANCELLED', 'ALL'].includes(view) ? view : 'OPEN';
  const rows = all.filter((o) => (v === 'ALL' ? true : v === 'OPEN' ? !o.cancelled && o.status !== 'PAID' : v === 'OVERDUE' ? o.overdue : o.status === v));
  const open = all.filter((o) => !o.cancelled && o.status !== 'PAID');
  const sum = (list) => list.reduce((a, o) => a + o.outstanding_h, 0);
  const week = addDays(t, 6), month = addDays(t, 29);
  return { today: t, view: v, rows: rows.slice(0, 1000), can_edit: [ACC, CFO].includes(user.role), can_reverse: user.role === CFO,
    totals: { overdue_h: sum(open.filter((o) => o.overdue)), overdue: open.filter((o) => o.overdue).length,
      week_h: sum(open.filter((o) => !o.overdue && o.due_date <= week)), month_h: sum(open.filter((o) => !o.overdue && o.due_date <= month)), open_h: sum(open),
      estimates: open.filter((o) => o.estimated).length, requests: pendingChanges(db) } };
}
function getOccurrence(db, user, occId) {
  canSee(user);
  const o = getOcc(db, occId);
  o.payments = db.prepare(`SELECT p.*, u.name AS by_name, r.name AS reversed_by_name FROM occurrence_payments p JOIN users u ON u.id=p.recorded_by LEFT JOIN users r ON r.id=p.reversed_by
    WHERE p.occurrence_id=? ORDER BY p.paid_date, p.id`).all(o.id);
  const bank = db.prepare('SELECT l.id, l.code FROM bank_matches m JOIN bank_lines l ON l.id=m.line_id WHERE m.payment_id=? AND m.undone_at IS NULL');
  for (const p of o.payments) { const b = bank.get(p.id); p.bank_line_id = b?.id || null; p.bank_code = b?.code || null; }
  o.adjustments = db.prepare(`SELECT a.*, r.name AS requested_by_name, u.name AS approved_by_name FROM occurrence_adjustments a JOIN users r ON r.id=a.requested_by JOIN users u ON u.id=a.approved_by
    WHERE a.occurrence_id=? ORDER BY a.id`).all(o.id);
  o.requests = db.prepare(`${CR_SELECT} WHERE q.occurrence_id=? ORDER BY q.id DESC`).all(o.id);
  o.files = filesOf(db, 'occurrence_id', o.id);
  o.same_number = o.supplier_id ? require('./supplierowed').usesOf(db, o.supplier_id)(o.invoice_no, 'RECURRING', o.id) : [];
  o.invoice_by_name = o.invoice_by ? db.prepare('SELECT name FROM users WHERE id=?').get(o.invoice_by)?.name : null;
  o.vat_rate_bp = vatRate(db);
  o.vat_inside_h = o.vat_included && !o.cancelled ? vatInside(o.base_h, o.vat_rate_bp) : 0;
  // the seller's VAT number is the same every time: offered from the supplier's file or this payment's last tax invoice
  o.seller_vat_no = o.invoice_vat_no || (o.supplier_id && db.prepare('SELECT vat_number v FROM suppliers WHERE id=?').get(o.supplier_id)?.v)
    || db.prepare('SELECT invoice_vat_no v FROM payment_occurrences WHERE recurring_payment_id=? AND invoice_vat_no IS NOT NULL ORDER BY invoice_date DESC, id DESC LIMIT 1').get(o.recurring_payment_id)?.v || null;
  o.can_edit = [ACC, CFO].includes(user.role); o.can_reverse = user.role === CFO; o.can_decide = user.role === CFO; o.can_request = user.role === ACC; o.can_confirm = user.role === CFO;
  o.today = today();
  return o;
}
// Open recurring payments for the payables calendar: everything overdue, and what falls due in the next 30 days.
// A variable bill still waiting for its invoice is included even when there is no estimate (its amount is not known yet).
function openForPayables(db, t = today()) {
  return db.prepare(`${OCC_SELECT} WHERE o.cancelled=0 AND o.due_date<=? ORDER BY o.due_date, o.id`).all(addDays(t, 30)).map((o) => decorate(o, t)).filter((o) => o.status !== 'PAID' && (o.outstanding_h > 0 || o.estimated));
}

// ───────────────────────── recurring payments register ─────────────────────────
const RP_SELECT = `SELECT rp.*, COALESCE(s.supplier_name, rp.beneficiary) AS payee, c.name_en AS category_en, c.name_ar AS category_ar, sc.name_en AS subcategory_en, sc.name_ar AS subcategory_ar,
    cc.code AS cc_code, cc.name AS cc_name, cc.active AS cc_active
  FROM recurring_payments rp JOIN expense_categories c ON c.id=rp.category_id LEFT JOIN expense_categories sc ON sc.id=rp.subcategory_id
  LEFT JOIN suppliers s ON s.id=rp.supplier_id LEFT JOIN cost_centers cc ON cc.id=rp.cost_center_id`;

function readDefinition(db, body, cur) {
  const f = {};
  f.name = text(body.name, 'Payment name', 120, true);
  const cat = db.prepare('SELECT * FROM expense_categories WHERE id=?').get(id(body.category_id, 'category'));
  if (!cat || cat.parent_id) throw bad('Choose a category');
  if (!cat.active && cat.id !== cur?.category_id) throw bad('This category is switched off');
  f.category_id = cat.id;
  f.subcategory_id = null;
  if (body.subcategory_id !== undefined && body.subcategory_id !== '' && body.subcategory_id !== null) {
    const sub = db.prepare('SELECT * FROM expense_categories WHERE id=?').get(id(body.subcategory_id, 'subcategory'));
    if (!sub || sub.parent_id !== cat.id) throw bad('The subcategory does not belong to this category');
    if (!sub.active && sub.id !== cur?.subcategory_id) throw bad('This subcategory is switched off');
    f.subcategory_id = sub.id;
  }
  f.supplier_id = null;
  if (body.supplier_id !== undefined && body.supplier_id !== '' && body.supplier_id !== null) {
    const sup = db.prepare('SELECT id, active FROM suppliers WHERE id=?').get(id(body.supplier_id, 'supplier'));
    if (!sup) throw bad('Choose a supplier from the list');
    if (!sup.active && sup.id !== cur?.supplier_id) throw bad('This supplier is switched off');
    f.supplier_id = sup.id;
  }
  f.beneficiary = f.supplier_id ? null : text(body.beneficiary, 'Paid to', 200);
  if (!f.supplier_id && !f.beneficiary) throw bad('Choose a supplier, or type who is paid');
  f.supplier_reference = text(body.supplier_reference, 'Reference', 100);
  f.description = text(body.description, 'Description', 500);
  f.payment_type = oneOf(body.payment_type, ['FIXED', 'VARIABLE'], 'payment type');
  f.frequency = oneOf(body.frequency, [...Object.keys(FREQ), 'CUSTOM'], 'frequency');
  f.interval_count = null; f.interval_unit = null;
  if (f.frequency === 'CUSTOM') {
    const n = Number(body.interval_count);
    if (!Number.isInteger(n) || n < 1 || n > 3650) throw bad('Enter how often it repeats (a whole number)');
    f.interval_count = n; f.interval_unit = oneOf(body.interval_unit, ['day', 'week', 'month'], 'interval');
  }
  const amount = money(body.expected_amount, 'expected amount');
  if (f.payment_type === 'FIXED' && !amount) throw bad('Enter the amount of this fixed payment');
  f.expected_amount_h = amount ?? 0;
  f.start_date = reqDate(body.start_date, 'start date');
  if (f.start_date < '2000-01-01' || f.start_date > addDays(today(), 3660)) throw bad('The start date is out of range');
  f.end_date = body.end_date ? reqDate(body.end_date, 'end date') : null;
  if (f.end_date && f.end_date < f.start_date) throw bad('The end date is before the start date');
  f.cost_center_id = null;
  if (body.cost_center_id !== undefined && body.cost_center_id !== '' && body.cost_center_id !== null) {
    const cc = db.prepare('SELECT id, code, active FROM cost_centers WHERE id=?').get(id(body.cost_center_id, 'cost center'));
    if (!cc) throw bad('Choose a cost center from the imported list');
    if (!cc.active && cc.id !== cur?.cost_center_id) throw bad(`Cost center ${cc.code} is switched off`);
    f.cost_center_id = cc.id;
  }
  f.payment_method = oneOf(body.payment_method, METHODS, 'payment method');
  f.notes = text(body.notes, 'Notes', 1000);
  // sharing the cost over the months only means something when a bill covers more than one month
  f.spread = (body.spread === undefined ? cur?.spread : yes(body.spread)) && longPeriod(f) ? 1 : 0;
  Object.assign(f, readPrepaid(body, cur));
  f.vat_included = (body.vat_included === undefined ? cur?.vat_included : yes(body.vat_included)) ? 1 : 0;
  return f;
}
const yes = (v) => v === true || v === 1 || v === '1' || v === 'on';
const longPeriod = (d) => { const [u, n] = step(d); return u === 'month' ? n > 1 : n > 31; };
// What was already paid when the books started and is not used up yet. A client that does not know these fields leaves them as they are.
function readPrepaid(body, cur) {
  if (['prepaid_amount', 'prepaid_from', 'prepaid_until'].every((k) => body[k] === undefined)) return { prepaid_h: cur?.prepaid_h ?? null, prepaid_from: cur?.prepaid_from ?? null, prepaid_until: cur?.prepaid_until ?? null };
  const h = money(body.prepaid_amount, 'amount already paid') || null;
  if (!h) {
    if (body.prepaid_until) throw bad('Enter the amount already paid and not used yet, or leave its dates empty');
    return { prepaid_h: null, prepaid_from: null, prepaid_until: null };
  }
  const from = reqDate(body.prepaid_from, 'date the books start from'), until = reqDate(body.prepaid_until, 'date it is paid up to');
  if (until <= from) throw bad('The date it is paid up to must be after the day before the books start');
  if (until > addDays(from, 366 * 5)) throw bad('The date it is paid up to is out of range');
  return { prepaid_h: h, prepaid_from: from, prepaid_until: until };
}
const asBody = (d) => ({ ...d, expected_amount: (d.expected_amount_h / 100).toFixed(2), prepaid_amount: d.prepaid_h ? (d.prepaid_h / 100).toFixed(2) : '' });
// The months a stretch of days covers, a part month counting as its share of days: [{ month, weight }]
function monthsCovered(from, to) {
  const out = [];
  for (let a = from; a <= to;) {
    const [y, m] = a.split('-').map(Number), days = new Date(Date.UTC(y, m, 0)).getUTCDate(), end = iso(y, m, days), b = end < to ? end : to;
    out.push({ month: a.slice(0, 7), end, weight: (daysBetween(a, b) + 1) / days });
    a = addDays(end, 1);
  }
  return out;
}
/** The days one due period pays for: from its date to the day before the next one. */
const periodCovered = (d, date) => [date, addDays(scheduleBetween({ ...d, end_date: null }, addDays(date, 1), '9999-12-31', 1)[0], -1)];
const DEF_FIELDS = ['name', 'category_id', 'subcategory_id', 'supplier_id', 'beneficiary', 'supplier_reference', 'description', 'payment_type', 'frequency', 'interval_count', 'interval_unit',
  'expected_amount_h', 'start_date', 'end_date', 'cost_center_id', 'payment_method', 'notes', 'spread', 'prepaid_h', 'prepaid_from', 'prepaid_until', 'vat_included'];
const SCHEDULE_FIELDS = ['frequency', 'interval_count', 'interval_unit', 'start_date'];

function listRecurring(db, user, { status = 'active', category_id, search } = {}) {
  canSee(user);
  const where = [], p = [];
  if (status === 'active') where.push('rp.active=1');
  else if (status === 'inactive') where.push('rp.active=0 AND rp.approval IS NULL');
  else if (status === 'approval') where.push('rp.approval IS NOT NULL');
  if (category_id) { where.push('rp.category_id=?'); p.push(id(category_id, 'category')); }
  const q = String(search || '').trim().slice(0, 100);
  if (q) { where.push("(rp.name LIKE '%'||?||'%' OR rp.code LIKE '%'||?||'%' OR COALESCE(s.supplier_name, rp.beneficiary) LIKE '%'||?||'%')"); p.push(q, q, q); }
  const t = today();
  const occ = new Map();
  for (const o of db.prepare(OCC_SELECT).all().map((x) => decorate(x, t))) (occ.get(o.recurring_payment_id) || occ.set(o.recurring_payment_id, []).get(o.recurring_payment_id)).push(o);
  const rows = db.prepare(`${RP_SELECT} ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY rp.active DESC, rp.name COLLATE NOCASE`).all(...p).map((d) => {
    const list = occ.get(d.id) || [], open = list.filter((o) => !o.cancelled && o.status !== 'PAID');
    return { ...d, monthly_h: monthlyCommitment(d), next_due: open.length ? open.reduce((a, o) => (o.due_date < a ? o.due_date : a), '9999') : null,
      last_paid: list.reduce((a, o) => (o.last_paid && (!a || o.last_paid > a) ? o.last_paid : a), null),
      overdue: open.filter((o) => o.overdue).length, overdue_h: open.filter((o) => o.overdue).reduce((a, o) => a + o.outstanding_h, 0) };
  });
  const active = db.prepare('SELECT * FROM recurring_payments WHERE active=1').all();
  return { today: t, rows, can_edit: [ACC, CFO].includes(user.role),
    summary: { active: active.length, inactive: db.prepare('SELECT COUNT(*) n FROM recurring_payments WHERE active=0 AND approval IS NULL').get().n,
      waiting: db.prepare("SELECT COUNT(*) n FROM recurring_payments WHERE approval='PENDING'").get().n,
      not_approved: db.prepare("SELECT COUNT(*) n FROM recurring_payments WHERE approval='NOT_APPROVED'").get().n,
      monthly_h: Math.round(active.reduce((a, d) => a + monthlyExact(d), 0)), annual_h: Math.round(active.reduce((a, d) => a + monthlyExact(d), 0) * 12),
      variable: active.filter((d) => d.payment_type === 'VARIABLE').length, cost_centers: db.prepare('SELECT COUNT(*) n FROM cost_centers WHERE active=1').get().n } };
}
function recurringOptions(db, user) {
  canSee(user);
  return { suppliers: db.prepare('SELECT id, supplier_name FROM suppliers WHERE active=1 ORDER BY supplier_name').all(),
    categories: listCategories(db, user).categories,
    cost_centers: db.prepare('SELECT id, code, name, department, branch FROM cost_centers WHERE active=1 ORDER BY code COLLATE NOCASE').all(),
    methods: METHODS, horizon_days: horizonDays(db), week_start: weekStart(db), reminders: reminderSettings(db),
    // the three reminder steps (src/payremind.js); the mailboxes to pick from are for the administrator's settings screen
    escalation: require('./payremind').settings(db), ...(user.role === 'ADMIN' ? { mailboxes: require('./payremind').mailboxes(db) } : {}) };
}
function getRecurring(db, user, rid) {
  canSee(user);
  const d = db.prepare(`${RP_SELECT} WHERE rp.id=?`).get(id(rid, 'recurring payment'));
  if (!d) throw notFound('Recurring payment not found');
  const t = today();
  d.monthly_h = monthlyCommitment(d);
  d.occurrences = db.prepare(`${OCC_SELECT} WHERE o.recurring_payment_id=? ORDER BY o.due_date DESC, o.id DESC`).all(d.id).map((o) => decorate(o, t));
  d.schedule_locked = hasHistory(db, d.id);
  d.upcoming_dates = d.active ? scheduleBetween(d, t, addDays(t, 366 * 3), 6) : [];
  d.can_edit = [ACC, CFO].includes(user.role); d.can_reverse = user.role === CFO;
  // changes to the whole payment that accounts asked for (the requests of one due period are on that period)
  d.requests = crRows(db, 'WHERE q.recurring_payment_id=? AND q.occurrence_id IS NULL ORDER BY q.id DESC', d.id);
  d.can_decide = user.role === CFO; d.me = user.id;
  // accounts ask the CFO for changes to a live payment; one that was never approved is still theirs to change
  d.needs_approval = user.role === ACC && !d.approval;
  d.can_submit = user.role === ACC && d.approval === 'NOT_APPROVED';
  d.files = filesOf(db, 'recurring_payment_id', d.id);
  d.today = t;
  return d;
}
// A new payment added by accounts is kept switched off, with no due periods, until the CFO approves it; the CFO's own is live at once.
// quiet: many are added together (an Excel file), and the CFO is told once by the caller.
function createRecurring(db, user, body, { quiet = false } = {}) {
  finOnly(user);
  return db.tx(() => {
    const f = readDefinition(db, body, null);
    const asks = user.role === ACC;
    const reason = asks ? text(body.reason, 'Reason', 300, true) : null;
    const t = today(), ts = now();
    // Past periods are created only when asked for (to enter history); otherwise it starts from today.
    const generate_from = body.backfill === true || body.backfill === 'on' || f.start_date >= t ? f.start_date : t;
    if (generate_from < addDays(t, -366 * 3)) throw bad('Past periods can be created for at most 3 years back');
    const rid = lastId(db.prepare(`INSERT INTO recurring_payments (${DEF_FIELDS.join(', ')}, generate_from, active, approval, created_by, created_at, updated_at) VALUES (${DEF_FIELDS.map(() => '?').join(',')},?,?,?,?,?,?)`)
      .run(...DEF_FIELDS.map((k) => f[k]), generate_from, asks ? 0 : 1, asks ? 'PENDING' : null, user.id, ts, ts));
    const code = `RP-${String(rid).padStart(4, '0')}`;
    db.prepare('UPDATE recurring_payments SET code=? WHERE id=?').run(code, rid);
    if (asks) {
      audit(db, user, 'RECURRING_ADDED', 'recurring_payment', rid, `Recurring payment ${code} ${f.name}: ${f.payment_type === 'FIXED' ? 'fixed' : 'variable'}, ${f.frequency.toLowerCase()}, SAR ${sar(f.expected_amount_h)} from ${f.start_date}; waiting for the CFO's approval, no due period created yet`);
      const request_id = askCfo(db, user, { id: rid, code, name: f.name }, 'RECURRING_NEW', reason, null, null, quiet);
      return { id: rid, code, occurrences_created: 0, request_id };
    }
    const made = generateFor(db, { ...f, id: rid, active: 1, generate_from });
    audit(db, user, 'RECURRING_ADDED', 'recurring_payment', rid, `Recurring payment ${code} ${f.name}: ${f.payment_type === 'FIXED' ? 'fixed' : 'variable'}, ${f.frequency.toLowerCase()}, SAR ${sar(f.expected_amount_h)} from ${f.start_date}; ${made} due period(s) created`);
    return { id: rid, code, occurrences_created: made };
  });
}
const getRp = (db, rid) => { const d = db.prepare('SELECT * FROM recurring_payments WHERE id=?').get(id(rid, 'recurring payment')); if (!d) throw notFound('Recurring payment not found'); return d; };
const differs = (f, cur) => DEF_FIELDS.filter((k) => (f[k] ?? null) !== (cur[k] ?? null));
// Accounts send changes to a recurring payment to the CFO; the CFO's own changes are made straight away.
function updateRecurring(db, user, rid, body) {
  finOnly(user);
  return db.tx(() => {
    const cur = getRp(db, rid);
    if (user.role === ACC && cur.approval === 'PENDING') throw conflict(WAITING);
    const f = readDefinition(db, body, cur);
    const changed = differs(f, cur);
    if (!changed.length) return { id: cur.id, changed: 0 };
    if (user.role === ACC && !cur.approval) {
      planEdit(db, cur, f, changed); // says now if the new dates cannot work, instead of when the CFO approves
      const pick = (o) => Object.fromEntries(changed.map((k) => [k, o[k] ?? null]));
      return { id: cur.id, changed: changed.length, request_id: askCfo(db, user, cur, 'RECURRING_EDIT', body.reason, { before: pick(cur), after: pick(f) }, changed) };
    }
    applyEdit(db, user, cur, f, changed);
    return { id: cur.id, changed: changed.length };
  });
}
// The new values, checked against the periods already worked on: checked when accounts ask, and again when the CFO approves.
function planEdit(db, cur, f, changed) {
  const t = today();
  let generate_from = cur.generate_from;
  // past periods only where they were asked for: from the new start when history was entered, else from when it was set up
  if (changed.includes('start_date')) generate_from = f.start_date >= t || cur.generate_from === cur.start_date || f.start_date > cur.generate_from ? f.start_date : cur.generate_from;
  const d = { ...cur, ...f, generate_from };
  // New dates re-plan every untouched period of an active payment, past ones included, so no period is ever there twice.
  const newDates = changed.some((k) => SCHEDULE_FIELDS.includes(k));
  const from = cur.active && (newDates || changed.includes('end_date')) && cur.start_date < t ? cur.start_date : t;
  if (newDates) {
    // a period that already has a payment, an invoice or another change is never removed, so it must still fit the new dates
    const touched = db.prepare(`SELECT o.code, o.scheduled_date, o.cancelled, o.user_modified, o.actual_amount_h IS NOT NULL AS invoice, o.alloc_mode IS NOT NULL AS split,
        EXISTS (SELECT 1 FROM occurrence_payments p WHERE p.occurrence_id=o.id) AS paid, EXISTS (SELECT 1 FROM occurrence_adjustments a WHERE a.occurrence_id=o.id) AS adjusted
      FROM payment_occurrences o WHERE o.recurring_payment_id=? AND o.origin='SCHEDULE' AND o.scheduled_date>=? AND NOT (${UNTOUCHED}) ORDER BY o.scheduled_date`).all(cur.id, from);
    const fits = touched.length ? new Set(scheduleBetween({ ...d, end_date: null }, from, touched.at(-1).scheduled_date)) : new Set();
    const out = touched.filter((o) => !fits.has(o.scheduled_date));
    if (out.length) {
      const why = (o) => (o.paid ? 'a payment is recorded' : o.invoice ? 'its invoice is recorded' : o.adjusted ? 'its amount was adjusted' : o.cancelled ? 'it was cancelled' : o.split ? 'it has its own cost-center split' : o.user_modified ? 'it was changed by hand' : 'a document or a request is attached to it');
      throw conflict(`The start date and frequency cannot change this way. These due periods would no longer fit the new dates: ${out.slice(0, 5).map((o) => `${o.code} (${o.scheduled_date}: ${why(o)})`).join('; ')}${out.length > 5 ? ` and ${out.length - 5} more` : ''}. Keep the old dates, or switch this payment off and add a new recurring payment.`);
    }
  }
  return { d, from, generate_from };
}
const askedBy = (name) => (name ? ` (asked by ${name})` : '');
function applyEdit(db, user, cur, f, changed, asker = null) {
  const { d, from, generate_from } = planEdit(db, cur, f, changed);
  db.prepare(`UPDATE recurring_payments SET ${DEF_FIELDS.map((k) => `${k}=?`).join(', ')}, generate_from=?, updated_at=? WHERE id=?`).run(...DEF_FIELDS.map((k) => f[k]), generate_from, now(), cur.id);
  refreshFuture(db, d, from);
  const show = (k, v) => (k === 'expected_amount_h' ? `SAR ${sar(v)}` : v ?? '—');
  audit(db, user, 'RECURRING_CHANGED', 'recurring_payment', cur.id, `Recurring payment ${cur.code}: ${changed.map((k) => `${k.replace(/_h$|_id$/, '').replace(/_/g, ' ')} ${show(k, cur[k])} → ${show(k, f[k])}`).join('; ')}${askedBy(asker)}`,
    { before: Object.fromEntries(changed.map((k) => [k, cur[k]])), after: Object.fromEntries(changed.map((k) => [k, f[k]])) });
}
// Switching off keeps every past period and payment; only future periods nobody touched are removed.
function setRecurringActive(db, user, rid, body) {
  finOnly(user);
  return db.tx(() => {
    const cur = getRp(db, rid);
    const active = body.active ? 1 : 0;
    if (active === cur.active) return { id: cur.id, active };
    if (cur.approval === 'PENDING') throw conflict(user.role === CFO ? 'Approve or reject the waiting request for this new payment instead.' : 'This new recurring payment is already waiting for the CFO\'s approval.');
    if (cur.approval) { // never approved: accounts send it to the CFO; the CFO switching it on approves it
      if (user.role === ACC) throw conflict('This new recurring payment is not approved yet. Send it to the CFO for approval instead.');
      activateNew(db, user, cur);
      return { id: cur.id, active: 1 };
    }
    const reason = text(body.reason, 'Reason', 300, !active || user.role === ACC);
    if (user.role === ACC) return { id: cur.id, active: cur.active, request_id: askCfo(db, user, cur, active ? 'RECURRING_ON' : 'RECURRING_OFF', reason) };
    switchActive(db, user, cur, active, reason);
    return { id: cur.id, active };
  });
}
// A new recurring payment the CFO approved goes live: its due periods are created from the date chosen when it was
// added (past periods only if they were asked for then). Its details are checked again: something may have been switched off since.
function activateNew(db, user, rp, asker = null) {
  readDefinition(db, asBody(rp), null);
  if (rp.generate_from < addDays(today(), -366 * 3)) throw conflict('Past periods can be created for at most 3 years back. Change the start date first.');
  db.prepare('UPDATE recurring_payments SET active=1, approval=NULL, updated_at=? WHERE id=?').run(now(), rp.id);
  const made = generateFor(db, { ...rp, active: 1 });
  audit(db, user, 'RECURRING_APPROVED', 'recurring_payment', rp.id, `Recurring payment ${rp.code} ${rp.name} approved and switched on${askedBy(asker)}; ${made} due period(s) created`);
}
// Accounts send a payment the CFO did not approve (or that they withdrew) again, after changing it if needed.
function submitRecurring(db, user, rid, body) {
  if (user.role !== ACC) throw new AppError(403, 'Only accounts send a new recurring payment for approval');
  return db.tx(() => {
    const rp = getRp(db, rid);
    if (rp.approval === 'PENDING') throw conflict('This new recurring payment is already waiting for the CFO\'s approval.');
    if (rp.approval !== 'NOT_APPROVED') throw conflict('This recurring payment is already approved');
    db.prepare("UPDATE recurring_payments SET approval='PENDING', updated_at=? WHERE id=?").run(now(), rp.id);
    return { id: rp.id, request_id: askCfo(db, user, rp, 'RECURRING_NEW', body.reason) };
  });
}
// Rejected or withdrawn: the payment stays on record, switched off, and accounts can change it and send it again.
const notApproved = (db, q) => { if (q.type === 'RECURRING_NEW') db.prepare("UPDATE recurring_payments SET approval='NOT_APPROVED', updated_at=? WHERE id=? AND approval='PENDING'").run(now(), q.recurring_payment_id); };

function switchActive(db, user, cur, active, reason, asker = null) {
  if (!active) {
    db.prepare('UPDATE recurring_payments SET active=0, deactivated_at=?, deactivated_by=?, deactivate_reason=?, updated_at=? WHERE id=?').run(now(), user.id, reason, now(), cur.id);
    refreshFuture(db, { ...cur, active: 0 });
    audit(db, user, 'RECURRING_OFF', 'recurring_payment', cur.id, `Recurring payment ${cur.code} ${cur.name} switched off: ${reason}${askedBy(asker)}`);
  } else {
    const t = today();
    const generate_from = cur.generate_from > t ? cur.generate_from : t;
    db.prepare('UPDATE recurring_payments SET active=1, deactivated_at=NULL, deactivated_by=NULL, deactivate_reason=NULL, generate_from=?, updated_at=? WHERE id=?').run(generate_from, now(), cur.id);
    generateFor(db, { ...cur, active: 1, generate_from });
    audit(db, user, 'RECURRING_ON', 'recurring_payment', cur.id, `Recurring payment ${cur.code} ${cur.name} switched on again${askedBy(asker)}`);
  }
}

// ───────────────────────── occurrences: changes ─────────────────────────
function addOccurrence(db, user, rid, body) {
  finOnly(user);
  return db.tx(() => {
    const d = db.prepare('SELECT * FROM recurring_payments WHERE id=?').get(id(rid, 'recurring payment'));
    if (!d) throw notFound('Recurring payment not found');
    if (d.approval) throw conflict(NOT_LIVE);
    const due = reqDate(body.due_date, 'due date');
    const t = today();
    if (due < addDays(t, -366 * 3) || due > addDays(t, 366 * 2)) throw bad('The due date is out of range');
    const amount = money(body.expected_amount, 'amount') ?? d.expected_amount_h;
    if (d.payment_type === 'FIXED' && amount <= 0) throw bad('Enter the amount of this fixed payment');
    const oid = insertOccurrence(db, d, due, 'MANUAL', amount, text(body.notes, 'Notes', 500), 1);
    if (!oid) throw conflict('This recurring payment already has a due payment on that date');
    const o = getOcc(db, oid);
    audit(db, user, 'DUE_PAYMENT_ADDED', 'payment_occurrence', oid, `${o.code} added by hand for ${d.code} ${d.name}: due ${due}, SAR ${sar(amount)}`);
    return { id: oid, code: o.code };
  });
}
function updateOccurrence(db, user, occId, body) {
  finOnly(user);
  return db.tx(() => {
    const o = getOcc(db, occId);
    if (o.cancelled) throw conflict('This due payment is cancelled');
    const next = { due_date: body.due_date === undefined ? o.due_date : reqDate(body.due_date, 'due date'),
      expected_amount_h: body.expected_amount === undefined ? o.expected_amount_h : money(body.expected_amount, 'expected amount') ?? 0,
      notes: body.notes === undefined ? o.notes : text(body.notes, 'Notes', 500) };
    const t = today();
    if (next.due_date !== o.due_date && (next.due_date < addDays(t, -366 * 3) || next.due_date > addDays(t, 366 * 2))) throw bad('The due date is out of range');
    if (o.has_invoice && next.expected_amount_h !== o.expected_amount_h) throw conflict('An invoice is recorded for this period — change the invoice instead');
    // a fixed amount of 0 would make the period disappear from what is owed: that is a cancellation, which the CFO decides
    if (o.payment_type === 'FIXED' && next.expected_amount_h !== o.expected_amount_h && next.expected_amount_h <= 0)
      throw bad(user.role === CFO ? 'A fixed payment cannot be 0. If nothing is owed for this period, cancel it instead.' : 'A fixed payment cannot be 0. If nothing is owed for this period, ask the CFO to cancel it instead.');
    const payable = (o.actual_amount_h ?? next.expected_amount_h) + o.adjust_h;
    if (payable < 0) throw conflict('The amount cannot be lower than the adjustments already approved');
    if (o.paid_h > payable) throw conflict(`SAR ${sar(o.paid_h)} is already paid against this period, so the amount cannot be lower than that`);
    const changed = Object.keys(next).filter((k) => (next[k] ?? null) !== (o[k] ?? null));
    if (!changed.length) return { id: o.id, changed: 0 };
    // once money is paid against a period, accounts cannot move its amount or due date; the CFO can, or adjusts the amount on request
    if (o.paid_h > 0 && user.role !== CFO && (changed.includes('expected_amount_h') || changed.includes('due_date')))
      throw new AppError(403, changed.includes('expected_amount_h') ? `SAR ${sar(o.paid_h)} is already paid against this period, so only the CFO can change its amount. Ask the CFO for an adjustment instead.`
        : `SAR ${sar(o.paid_h)} is already paid against this period, so only the CFO can change its due date.`);
    db.prepare('UPDATE payment_occurrences SET due_date=?, expected_amount_h=?, notes=?, user_modified=1 WHERE id=?').run(next.due_date, next.expected_amount_h, next.notes, o.id);
    const show = (k, v) => (v == null ? '—' : k.endsWith('_h') ? `SAR ${sar(v)}` : v);
    audit(db, user, 'DUE_PAYMENT_CHANGED', 'payment_occurrence', o.id, `${o.code} (${o.name}): ${changed.map((k) => `${{ due_date: 'due date', expected_amount_h: 'expected amount', notes: 'notes' }[k]} ${show(k, o[k])} → ${show(k, next[k])}`).join('; ')}`);
    return { id: o.id, changed: changed.length };
  });
}
function cancelOccurrence(db, user, occId, body) {
  if (user.role !== CFO) throw new AppError(403, 'Only the CFO can cancel or restore a due payment. Accounts can ask for it.');
  return db.tx(() => {
    const o = getOcc(db, occId);
    if (body.restore === true) {
      if (!o.cancelled) return { id: o.id };
      db.prepare('UPDATE payment_occurrences SET cancelled=0, cancel_reason=NULL, cancelled_by=NULL, cancelled_at=NULL, user_modified=1 WHERE id=?').run(o.id);
      audit(db, user, 'DUE_PAYMENT_RESTORED', 'payment_occurrence', o.id, `${o.code} (${o.name}) restored`);
      return { id: o.id };
    }
    if (o.cancelled) throw conflict('This due payment is already cancelled');
    if (o.paid_h > 0) throw conflict('Money is already paid against this period. Reverse the payment first.');
    doCancel(db, user, o, text(body.reason, 'Reason', 300, true));
    return { id: o.id };
  });
}
function doCancel(db, user, o, reason) {
  db.prepare('UPDATE payment_occurrences SET cancelled=1, cancel_reason=?, cancelled_by=?, cancelled_at=?, user_modified=1 WHERE id=?').run(reason, user.id, now(), o.id);
  audit(db, user, 'DUE_PAYMENT_CANCELLED', 'payment_occurrence', o.id, `${o.code} (${o.name}, due ${o.due_date}) cancelled: ${reason}`);
}
// A period is paid only when the money recorded equals what is payable. Part payments add up.
function recordPayment(db, user, occId, body) {
  finOnly(user);
  return db.tx(() => payInto(db, user, getOcc(db, occId), body));
}
// amountH is given only by the bank matching, which has already worked the amount out in halalas; proved says whether that
// bank line stands as proof (a line of an imported statement, not one typed in by hand).
function payInto(db, user, o, body, amountH = null, proved = false) {
  {
    if (o.cancelled) throw conflict('This due payment is cancelled');
    if (o.estimated) throw conflict('Record the invoice first — the expected amount of a variable payment is only an estimate');
    const amount = amountH ?? money(body.amount, 'amount');
    if (!amount) throw bad('Enter the amount paid');
    if (o.outstanding_h <= 0) throw conflict('This due payment is already paid in full');
    if (amount > o.outstanding_h) throw conflict(`Only SAR ${sar(o.outstanding_h)} is still to pay for this period`);
    const paid = reqDate(body.paid_date, 'payment date');
    if (paid > today()) throw bad('The payment date cannot be in the future');
    if (paid < addDays(today(), -366 * 3)) throw bad('The payment date is too far back');
    const method = oneOf(body.method || o.payment_method, METHODS, 'payment method');
    const reference = text(body.reference, 'Reference', 100), refNorm = norm(reference);
    // the same amount on the same day for the same period, or a bank reference already used anywhere
    const dups = db.prepare(`SELECT p.id, p.paid_date, p.amount_h, p.reference, o.code, rp.name FROM occurrence_payments p JOIN payment_occurrences o ON o.id=p.occurrence_id JOIN recurring_payments rp ON rp.id=o.recurring_payment_id
      WHERE p.reversed_at IS NULL AND ((p.occurrence_id=? AND p.amount_h=? AND p.paid_date=?) OR (? IS NOT NULL AND p.reference_norm=?)) ORDER BY p.id LIMIT 10`).all(o.id, amount, paid, refNorm, refNorm)
      .map((p) => ({ what: `${p.code} · ${p.name}`, detail: `SAR ${sar(p.amount_h)} · ${p.paid_date}${p.reference ? ` · ${p.reference}` : ''}` }));
    const override = resolveDuplicate(user, 'This looks like a payment that is already recorded', dups, body.override_reason);
    // Typed in by hand by anyone but the CFO: the payment waits for the CFO (or a matched bank line) before the books
    // post it. A payment the imported bank statement proves is confirmed at once. (audit MO-3)
    const waiting = !proved && user.role !== CFO;
    const pid = lastId(db.prepare('INSERT INTO occurrence_payments (occurrence_id, paid_date, amount_h, method, reference, reference_norm, note, dup_reason, dup_by, recorded_by, recorded_at, confirm_state, confirmed_by, confirmed_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
      .run(o.id, paid, amount, method, reference, refNorm, text(body.note, 'Note', 300), override, override ? user.id : null, user.id, now(), waiting ? 'WAITING' : null, waiting ? null : user.id, waiting ? null : now()));
    if (override) audit(db, user, 'DUPLICATE_OVERRIDDEN', 'payment_occurrence', o.id, `${o.code}: duplicate payment warning overridden: ${override}`);
    keepPaidSplits(db, o.id);   // the first payment fixes which cost centers this period is charged to
    const left = o.outstanding_h - amount;
    audit(db, user, 'DUE_PAYMENT_PAID', 'payment_occurrence', o.id, `${o.code} (${o.name}): SAR ${sar(amount)} paid on ${paid}${left ? `, SAR ${sar(left)} still to pay` : ' — paid in full'}${waiting ? '; waits for the CFO to confirm it' : ''}`);
    if (waiting) {
      askConfirm(db, user, o, `${user.name} recorded a payment to confirm: ${o.code}`);
    }
    return { id: pid, outstanding_h: left, status: left ? 'PARTIALLY_PAID' : 'PAID', waiting };
  }
}
function askConfirm(db, user, o, title) {
  const to = db.prepare('SELECT id FROM users WHERE role=? AND active=1').all(CFO).map((u) => u.id);
  require('./notify').notify(db, to, { kind: 'REQUEST', title, body: 'Open it to confirm the payment, or match it to a line of an imported bank statement.', link: `#/due-payments/${o.id}` }, user);
}
const getPayment = (db, payId) => { const p = db.prepare('SELECT * FROM occurrence_payments WHERE id=?').get(id(payId, 'payment')); if (!p) throw notFound('Payment not found'); if (p.reversed_at) throw conflict('This payment is already reversed'); return p; };
function doReverse(db, user, p, reason) {
  // a payment matched to a bank line: the match goes with it, unless that month of the statement is closed
  const m = db.prepare(`SELECT m.id, l.code, l.txn_date, l.account_id FROM bank_matches m JOIN bank_lines l ON l.id=m.line_id WHERE m.payment_id=? AND m.undone_at IS NULL`).get(p.id);
  if (m) {
    if (db.prepare('SELECT 1 FROM bank_closings WHERE account_id=? AND month=? AND reopened_at IS NULL').get(m.account_id, m.txn_date.slice(0, 7)))
      throw conflict('This payment is matched to a bank line in a month that is closed. The CFO must reopen the month first.');
    db.prepare('UPDATE bank_matches SET undone_at=?, undone_by=?, undo_reason=? WHERE id=?').run(now(), user.id, `Payment reversed: ${reason}`.slice(0, 300), m.id);
  }
  db.prepare('UPDATE occurrence_payments SET reversed_at=?, reversed_by=?, reverse_reason=? WHERE id=?').run(now(), user.id, reason, p.id);
  // nothing paid any more: the period follows the recurring payment's cost centers again until it is paid
  db.prepare('UPDATE payment_occurrences SET alloc_snapshot=NULL, alloc_snapshot_at=NULL WHERE id=? AND NOT EXISTS (SELECT 1 FROM occurrence_payments p WHERE p.occurrence_id=? AND p.reversed_at IS NULL)').run(p.occurrence_id, p.occurrence_id);
  const o = getOcc(db, p.occurrence_id);
  audit(db, user, 'DUE_PAYMENT_REVERSED', 'payment_occurrence', o.id, `${o.code} (${o.name}): payment of SAR ${sar(p.amount_h)} on ${p.paid_date} reversed: ${reason}`);
}
function reversePayment(db, user, payId, body) {
  if (user.role !== CFO) throw new AppError(403, 'Only the CFO can reverse a payment');
  return db.tx(() => {
    const p = getPayment(db, payId);
    doReverse(db, user, p, text(body.reason, 'Reason', 300, true));
    return { id: p.id };
  });
}
// A payment typed in by an accountant enters the books only once the CFO confirms it, or a line of an imported bank
// statement is matched to it (the statement proves it). The person who recorded it hears the answer.
function doConfirm(db, user, p, how) {
  if (p.confirm_state !== 'WAITING') return false;
  db.prepare("UPDATE occurrence_payments SET confirm_state=NULL, confirmed_by=?, confirmed_at=? WHERE id=?").run(user.id, now(), p.id);
  const o = getOcc(db, p.occurrence_id);
  audit(db, user, 'DUE_PAYMENT_CONFIRMED', 'payment_occurrence', o.id, `${o.code} (${o.name}): payment of SAR ${sar(p.amount_h)} on ${p.paid_date} confirmed ${how}`);
  if (p.recorded_by !== user.id) require('./notify').notify(db, [p.recorded_by], { kind: 'REQUEST_UPDATE', title: `${user.name} confirmed your payment: ${o.code}`, link: `#/due-payments/${o.id}` }, user);
  return true;
}
// The bank line that proved a payment is taken off it by accounts: the payment waits for the CFO again.
function waitAgain(db, user, payId, how) {
  const p = db.prepare('SELECT * FROM occurrence_payments WHERE id=?').get(payId);
  if (p.reversed_at || p.confirm_state === 'WAITING') return false;
  db.prepare("UPDATE occurrence_payments SET confirm_state='WAITING', confirmed_by=NULL, confirmed_at=NULL WHERE id=?").run(p.id);
  const o = getOcc(db, p.occurrence_id);
  audit(db, user, 'DUE_PAYMENT_UNCONFIRMED', 'payment_occurrence', o.id, `${o.code} (${o.name}): payment of SAR ${sar(p.amount_h)} on ${p.paid_date} waits for the CFO again: ${how}`);
  askConfirm(db, user, o, `A payment lost its bank line and waits for you: ${o.code}`);
  return true;
}
function confirmPayment(db, user, payId) {
  if (user.role !== CFO) throw new AppError(403, 'Only the CFO can confirm a payment');
  return db.tx(() => {
    const p = getPayment(db, payId);
    if (p.confirm_state !== 'WAITING') throw conflict('This payment is already confirmed');
    doConfirm(db, user, p, 'by the CFO');
    return { id: p.id };
  });
}

// ───────────────────────── duplicates ─────────────────────────
// A suspected duplicate stops the entry and lists what it looks like. Only the CFO may go ahead,
// and only with a written explanation, which is kept.
const norm = (v) => { const k = String(v || '').toUpperCase().replace(/[\s\-_/.]/g, '').replace(/^0+(?=\d)/, ''); return k || null; };
function resolveDuplicate(user, message, duplicates, overrideReason) {
  if (!duplicates.length) return null;
  const allowed = user.role === CFO;
  const reason = allowed ? text(overrideReason, 'Explanation', 300) : null;
  if (!reason) throw new AppError(409, message, { duplicate: true, duplicates, can_override: allowed });
  if (reason.length < 5) throw bad('Explain why this is not a duplicate');
  return reason;
}

// ───────────────────────── invoice of a period ─────────────────────────
const vatRate = (db) => require('./finance').getCompany(db).vat_rate_bp;
const vatInside = (gross_h, rate_bp) => Math.round((gross_h * rate_bp) / (10000 + rate_bp));
// The VAT inside a bill, from its tax invoice. A client that does not know these fields leaves them as they are.
function readInvoiceVat(db, o, body, amount, number, date) {
  const vat = body.vat_amount === undefined ? o.invoice_vat_h || 0 : money(body.vat_amount, 'VAT') || 0;
  if (!vat) return { vat: null, seller: null };
  const seller = body.seller_vat_no === undefined ? o.invoice_vat_no : text(body.seller_vat_no, 'VAT number', 20);
  if (!number || !date) throw bad('To claim the VAT, enter the number and date of the tax invoice');
  if (!/^3\d{13}3$/.test(seller || '')) throw bad('To claim the VAT, enter the seller’s VAT number: 15 digits, starting and ending with 3');
  if (vat > vatInside(amount, vatRate(db)) + 5) throw bad('The VAT is more than the VAT rate allows inside this amount'); // a few halalas for rounding
  return { vat, seller };
}
function saveInvoice(db, user, occId, body) {
  finOnly(user);
  return db.tx(() => {
    const o = getOcc(db, occId);
    if (o.cancelled) throw conflict('This due payment is cancelled');
    const amount = money(body.amount, 'invoice amount');
    if (!amount) throw bad('Enter the invoice amount');
    if (amount + o.adjust_h < 0) throw conflict('The invoice amount cannot be lower than the adjustments already approved');
    if (amount + o.adjust_h < o.paid_h) throw conflict(`SAR ${sar(o.paid_h)} is already paid against this period, so the amount cannot be lower than that`);
    // once money is paid against a period, what is payable changes only by the CFO (directly, or by approving an adjustment)
    if (o.paid_h > 0 && amount !== o.base_h && user.role !== CFO)
      throw new AppError(403, `SAR ${sar(o.paid_h)} is already paid against this period, so only the CFO can change its invoice amount. Ask the CFO for an adjustment instead.`);
    const number = text(body.invoice_no, 'Invoice number', 60), numNorm = norm(number);
    const date = body.invoice_date ? reqDate(body.invoice_date, 'invoice date') : null;
    if (date && date > today()) throw bad('The invoice date cannot be in the future');
    if (date && date < addDays(today(), -366 * 5)) throw bad('The invoice date is too far back');
    const { vat, seller } = readInvoiceVat(db, o, body, amount, number, date);
    const notes = text(body.invoice_notes, 'Notes', 500);
    let override = null;
    if (numNorm && numNorm !== o.invoice_no_norm) {
      const rp = db.prepare('SELECT supplier_id, beneficiary FROM recurring_payments WHERE id=?').get(o.recurring_payment_id);
      const dups = db.prepare(`SELECT x.code, x.due_date, x.invoice_no, r.name FROM payment_occurrences x JOIN recurring_payments r ON r.id=x.recurring_payment_id
        WHERE x.id<>? AND x.cancelled=0 AND x.invoice_no_norm=? AND (r.id=? OR (? IS NOT NULL AND r.supplier_id=?) OR (? IS NOT NULL AND r.beneficiary=? COLLATE NOCASE)) LIMIT 10`)
        .all(o.id, numNorm, o.recurring_payment_id, rp.supplier_id, rp.supplier_id, rp.beneficiary, rp.beneficiary)
        .map((x) => ({ what: `${x.code} · ${x.name}`, detail: `${x.invoice_no} · ${x.due_date}` }));
      if (rp.supplier_id) for (const x of db.prepare('SELECT id, invoice_no, received_date FROM supplier_receipts WHERE cancelled_at IS NULL AND supplier_id=? AND invoice_no IS NOT NULL').all(rp.supplier_id)) {
        if (norm(x.invoice_no) === numNorm) dups.push({ what: `Supplier invoice #${x.id}`, detail: `${x.invoice_no} · ${x.received_date}` });
      }
      override = resolveDuplicate(user, 'This invoice number is already recorded for the same payee', dups.slice(0, 10), body.override_reason);
    }
    const first = !o.has_invoice;
    db.prepare(`UPDATE payment_occurrences SET actual_amount_h=?, invoice_no=?, invoice_no_norm=?, invoice_date=?, invoice_notes=?, invoice_by=?, invoice_at=COALESCE(invoice_at, ?), invoice_vat_h=?, invoice_vat_no=?,
      invoice_dup_reason=COALESCE(?, invoice_dup_reason), invoice_dup_by=COALESCE(?, invoice_dup_by), user_modified=1 WHERE id=?`)
      .run(amount, number, numNorm, date, notes, user.id, now(), vat, seller, override, override ? user.id : null, o.id);
    const diff = [];
    if (o.actual_amount_h !== amount) diff.push(`amount ${o.actual_amount_h == null ? `(expected SAR ${sar(o.expected_amount_h)})` : `SAR ${sar(o.actual_amount_h)}`} → SAR ${sar(amount)}`);
    if ((o.invoice_no ?? null) !== number) diff.push(`number ${o.invoice_no ?? '—'} → ${number ?? '—'}`);
    if ((o.invoice_date ?? null) !== date) diff.push(`date ${o.invoice_date ?? '—'} → ${date ?? '—'}`);
    if ((o.invoice_vat_h ?? null) !== vat) diff.push(`VAT SAR ${sar(o.invoice_vat_h || 0)} → SAR ${sar(vat || 0)}`);
    if ((o.invoice_vat_no ?? null) !== seller) diff.push(`seller's VAT number ${o.invoice_vat_no ?? '—'} → ${seller ?? '—'}`);
    if (first || diff.length) audit(db, user, first ? 'INVOICE_RECORDED' : 'INVOICE_CHANGED', 'payment_occurrence', o.id, `${o.code} (${o.name}): invoice ${first ? 'recorded' : 'changed'}${diff.length ? ` — ${diff.join('; ')}` : ''}`);
    if (override) audit(db, user, 'DUPLICATE_OVERRIDDEN', 'payment_occurrence', o.id, `${o.code}: duplicate invoice number ${number} overridden: ${override}`);
    return { id: o.id };
  });
}
// Taking the invoice off puts the period back to its expected amount. Nothing paid may hang on it.
function voidInvoice(db, user, occId, body) {
  finOnly(user);
  return db.tx(() => {
    const o = getOcc(db, occId);
    if (!o.has_invoice) throw conflict('No invoice is recorded for this period');
    if (o.paid_h > 0) throw conflict('Payments are recorded against this invoice. Reverse them before removing it.');
    if (o.adjust_h) throw conflict('This invoice has approved adjustments, so it cannot be removed. Change it instead.');
    const reason = text(body.reason, 'Reason', 300, true);
    db.prepare('UPDATE payment_occurrences SET actual_amount_h=NULL, invoice_no=NULL, invoice_no_norm=NULL, invoice_date=NULL, invoice_notes=NULL, invoice_by=NULL, invoice_at=NULL, invoice_dup_reason=NULL, invoice_dup_by=NULL, invoice_vat_h=NULL, invoice_vat_no=NULL WHERE id=?').run(o.id);
    audit(db, user, 'INVOICE_REMOVED', 'payment_occurrence', o.id, `${o.code} (${o.name}): invoice ${o.invoice_no ?? ''} of SAR ${sar(o.actual_amount_h)} removed: ${reason}`);
    return { id: o.id };
  });
}

// ───────────────────────── adjustments (credit notes, discounts, penalties) ─────────────────────────
function readAdjustment(o, body) {
  if (o.cancelled) throw conflict('This due payment is cancelled');
  if (o.estimated) throw conflict('Record the invoice before adjusting the amount');
  const amount = money(body.amount, 'amount');
  if (!amount) throw bad('Enter the amount of the adjustment');
  const signed = oneOf(body.direction, ['DOWN', 'UP'], 'adjustment') === 'DOWN' ? -amount : amount;
  if (o.payable_h + signed < 0 || o.payable_h + signed < o.paid_h) throw conflict('The adjusted amount cannot be lower than what is already paid');
  return signed;
}
function applyAdjustment(db, approver, o, signed, reason, requestedBy) {
  const aid = lastId(db.prepare('INSERT INTO occurrence_adjustments (occurrence_id, amount_h, reason, requested_by, approved_by, approved_at) VALUES (?,?,?,?,?,?)').run(o.id, signed, reason, requestedBy, approver.id, now()));
  audit(db, approver, 'AMOUNT_ADJUSTED', 'payment_occurrence', o.id, `${o.code} (${o.name}): amount ${signed < 0 ? 'reduced' : 'increased'} by SAR ${sar(Math.abs(signed))} to SAR ${sar(o.payable_h + signed)}: ${reason}`);
  return aid;
}
function addAdjustment(db, user, occId, body) {
  if (user.role !== CFO) throw new AppError(403, 'Only the CFO can adjust an amount. Accounts can ask for it.');
  return db.tx(() => {
    const o = getOcc(db, occId);
    const signed = readAdjustment(o, body);
    return { id: applyAdjustment(db, user, o, signed, text(body.reason, 'Reason', 300, true), user.id) };
  });
}

// ───────────────────────── change requests: accounts ask, the CFO decides ─────────────────────────
// A request is for one due period (adjust its amount, reverse a payment, cancel it) or for a whole recurring payment
// (change its details, switch it off or on, change its cost-center split). Nothing changes until the CFO approves,
// and everything is checked again at that moment, because things may have changed since accounts asked.
const CR_SELECT = `SELECT q.*, r.name AS requested_by_name, u.name AS decided_by_name, o.code AS occ_code, o.due_date, rp.id AS rp_id, rp.code AS rp_code, rp.name AS payment_name,
    p.amount_h AS payment_amount_h, p.paid_date AS payment_date
  FROM change_requests q JOIN users r ON r.id=q.requested_by LEFT JOIN users u ON u.id=q.decided_by LEFT JOIN payment_occurrences o ON o.id=q.occurrence_id
  JOIN recurring_payments rp ON rp.id=COALESCE(q.recurring_payment_id, o.recurring_payment_id) LEFT JOIN occurrence_payments p ON p.id=q.payment_id`;
const CR_ASK = { ADJUSTMENT: 'adjust the amount of', PAYMENT_REVERSAL: 'reverse a payment on', CANCEL: 'cancel', RECURRING_EDIT: 'change the details of',
  RECURRING_OFF: 'switch off', RECURRING_ON: 'switch on again', RECURRING_SPLIT: 'change the cost-center split of', RECURRING_NEW: 'add the new recurring payment' };
const CR_SAY = { RECURRING_EDIT: 'change its details', RECURRING_OFF: 'switch it off', RECURRING_ON: 'switch it on again', RECURRING_SPLIT: 'change its cost-center split', RECURRING_NEW: 'add it' };
// A new recurring payment added by accounts is not live until the CFO approves it (see createRecurring).
const WAITING = 'This new recurring payment is waiting for the CFO\'s approval. Withdraw the request first to change it.';
const NOT_LIVE = 'This recurring payment is not approved yet. Its due payments are created once the CFO approves it.';
const fieldName = (k) => k.replace(/_h$|_id$/, '').replace(/_/g, ' ');
const parseJson = (s) => { try { return s ? JSON.parse(s) : null; } catch { return null; } };
// What a request for a whole recurring payment would change — with names instead of ids, for the screens.
function crShow(db) {
  const cat = db.prepare('SELECT name_en, name_ar FROM expense_categories WHERE id=?'), sup = db.prepare('SELECT supplier_name FROM suppliers WHERE id=?'), cc = db.prepare('SELECT code, name FROM cost_centers WHERE id=?');
  const val = (k, v) => {
    if (v == null || v === '') return null;
    if (k === 'category_id' || k === 'subcategory_id') { const c = cat.get(v); return c ? { en: c.name_en, ar: c.name_ar } : String(v); }
    if (k === 'supplier_id') return sup.get(v)?.supplier_name ?? String(v);
    if (k === 'cost_center_id') { const c = cc.get(v); return c ? `${c.code} · ${c.name}` : String(v); }
    return v;
  };
  const split = (rows) => (Array.isArray(rows) ? rows : []).map((r) => ({ code: cc.get(r.cost_center_id)?.code || '?', percent_bp: r.percent_bp }));
  const proposed = db.prepare('SELECT payment_type, frequency, interval_count, interval_unit, expected_amount_h, start_date FROM recurring_payments WHERE id=?');
  return (q) => {
    const det = parseJson(q.details);
    delete q.details;
    // a new payment still waiting: what the CFO is asked to approve (it cannot change while the request waits)
    if (q.type === 'RECURRING_NEW' && q.status === 'PENDING') q.proposal = { ...proposed.get(q.recurring_payment_id) };
    if (q.type === 'RECURRING_EDIT' && det?.after) q.changes = DEF_FIELDS.filter((k) => k in det.after).map((k) => ({ k, before: val(k, det.before?.[k]), after: val(k, det.after[k]) }));
    if (q.type === 'RECURRING_SPLIT' && det) q.split = { before: split(det.before), after: split(det.after) };
    return q;
  };
}
const crRows = (db, tail, ...p) => db.prepare(`${CR_SELECT} ${tail}`).all(...p).map(crShow(db));
const pendingChanges = (db) => db.prepare("SELECT COUNT(*) n FROM change_requests WHERE status='PENDING'").get().n;
function listChanges(db, user, { status = 'PENDING' } = {}) {
  canSee(user);
  const st = ['PENDING', 'APPROVED', 'REJECTED', 'WITHDRAWN'].includes(status) ? status : null;
  return { status: st || 'ALL', rows: crRows(db, `${st ? 'WHERE q.status=?' : ''} ORDER BY q.id DESC LIMIT 300`, ...(st ? [st] : [])),
    pending: pendingChanges(db), can_decide: user.role === CFO, me: user.id };
}
// The CFO hears about every request and the person who asked hears the answer — in the app, and on WhatsApp for whoever
// switched that on. The notification names the payment's reference only: never an amount or a reason.
const crLink = (q) => (q.occurrence_id ? `#/due-payments/${q.occurrence_id}` : `#/recurring/${q.recurring_payment_id}`);
function tellCfo(db, user, q, code) {
  const to = db.prepare("SELECT id FROM users WHERE role=? AND active=1").all(CFO).map((u) => u.id);
  require('./notify').notify(db, to, { kind: 'REQUEST', title: `${user.name} asks for your approval: ${CR_ASK[q.type]} ${code}`, body: 'Open it to approve or reject.', link: crLink(q) }, user);
}
function askCfo(db, user, rp, type, reasonIn, details = null, fields = null, quiet = false) {
  const reason = text(reasonIn, 'Reason', 300, true);
  if (db.prepare("SELECT 1 FROM change_requests WHERE status='PENDING' AND type=? AND recurring_payment_id=? AND occurrence_id IS NULL").get(type, rp.id)) throw conflict('A request for this is already waiting for the CFO. Withdraw it first to send a different one.');
  const qid = lastId(db.prepare('INSERT INTO change_requests (type, recurring_payment_id, details, reason, requested_by, requested_at) VALUES (?,?,?,?,?,?)')
    .run(type, rp.id, details ? JSON.stringify(details) : null, reason, user.id, now()));
  audit(db, user, 'CHANGE_REQUESTED', 'recurring_payment', rp.id, `Recurring payment ${rp.code} ${rp.name}: asked the CFO to ${CR_SAY[type]}${fields ? ` (${fields.map(fieldName).join(', ')})` : ''}: ${reason}`, details);
  if (!quiet) tellCfo(db, user, { type, recurring_payment_id: rp.id }, rp.code);
  return qid;
}
function requestChange(db, user, body) {
  if (user.role !== ACC) throw new AppError(403, 'Requests are raised by accounts. The CFO makes the change directly.');
  return db.tx(() => {
    const type = oneOf(body.type, ['ADJUSTMENT', 'PAYMENT_REVERSAL', 'CANCEL'], 'request');
    const reason = text(body.reason, 'Reason', 300, true);
    let o, amount = null, payment = null;
    if (type === 'PAYMENT_REVERSAL') { payment = getPayment(db, body.payment_id); o = getOcc(db, payment.occurrence_id); }
    else o = getOcc(db, body.occurrence_id);
    if (type === 'ADJUSTMENT') amount = readAdjustment(o, body);
    if (type === 'CANCEL') {
      if (o.cancelled) throw conflict('This due payment is already cancelled');
      if (o.paid_h > 0) throw conflict('Money is already paid against this period. Ask for the payment to be reversed first.');
    }
    if (type !== 'ADJUSTMENT' && db.prepare("SELECT 1 FROM change_requests WHERE status='PENDING' AND type=? AND occurrence_id=? AND COALESCE(payment_id,0)=?").get(type, o.id, payment?.id || 0)) throw conflict('A request for this is already waiting for the CFO');
    const qid = lastId(db.prepare('INSERT INTO change_requests (type, occurrence_id, recurring_payment_id, payment_id, amount_h, reason, requested_by, requested_at) VALUES (?,?,?,?,?,?,?,?)')
      .run(type, o.id, o.recurring_payment_id, payment?.id ?? null, amount, reason, user.id, now()));
    audit(db, user, 'CHANGE_REQUESTED', 'payment_occurrence', o.id, `${o.code} (${o.name}): ${{ ADJUSTMENT: `asked to ${amount < 0 ? 'reduce' : 'increase'} the amount by SAR ${sar(Math.abs(amount || 0))}`, PAYMENT_REVERSAL: `asked to reverse the payment of SAR ${sar(payment?.amount_h || 0)}`, CANCEL: 'asked to cancel this due payment' }[type]}: ${reason}`);
    tellCfo(db, user, { type, occurrence_id: o.id }, o.code);
    return { id: qid };
  });
}
// A change to the details, approved: only if the fields it changes are still what they were when accounts asked,
// and only if the new values still pass every check (a category or cost center may have been switched off since).
function approveEdit(db, user, cur, det, asker) {
  if (!det?.after || !det.before) throw conflict('This request cannot be read. Reject it; accounts can send it again.');
  const keys = DEF_FIELDS.filter((k) => k in det.after);
  const moved = keys.filter((k) => (cur[k] ?? null) !== (det.before[k] ?? null));
  if (moved.length) throw conflict(`This recurring payment was changed after the request was sent (${moved.map(fieldName).join(', ')}). Reject this request; accounts can send a new one.`);
  const merged = { ...Object.fromEntries(DEF_FIELDS.map((k) => [k, cur[k]])), ...Object.fromEntries(keys.map((k) => [k, det.after[k]])) };
  const f = readDefinition(db, asBody(merged), cur);
  const changed = differs(f, cur);
  if (!changed.length) throw conflict('The payment already has these details. Reject this request.');
  applyEdit(db, user, cur, f, changed, asker);
}
function decideChange(db, user, reqId, body) {
  if (user.role !== CFO) throw new AppError(403, 'Only the CFO decides these requests');
  return db.tx(() => {
    const q = db.prepare('SELECT * FROM change_requests WHERE id=?').get(id(reqId, 'request'));
    if (!q) throw notFound('Request not found');
    if (q.status !== 'PENDING') throw conflict('This request has already been decided');
    if (q.requested_by === user.id) throw new AppError(403, 'A request must be decided by someone other than the person who raised it');
    const approve = oneOf(body.decision, ['APPROVE', 'REJECT'], 'decision') === 'APPROVE';
    const note = text(body.note, 'Note', 300);
    if (!approve && !note) throw bad('Give a reason for rejecting the request');
    const whole = q.type.startsWith('RECURRING_');
    const o = whole ? null : getOcc(db, q.occurrence_id);
    const rp = getRp(db, whole ? q.recurring_payment_id : o.recurring_payment_id);
    if (approve) { // checked again now: things may have changed since it was asked
      const asker = db.prepare('SELECT name FROM users WHERE id=?').get(q.requested_by)?.name;
      if (q.type === 'RECURRING_NEW') {
        if (rp.approval !== 'PENDING') throw conflict('This recurring payment is no longer waiting for approval');
        activateNew(db, user, rp, asker);
      } else if (rp.approval) throw conflict(NOT_LIVE);
      else if (q.type === 'RECURRING_EDIT') approveEdit(db, user, rp, parseJson(q.details), asker);
      else if (q.type === 'RECURRING_OFF' || q.type === 'RECURRING_ON') {
        const on = q.type === 'RECURRING_ON' ? 1 : 0;
        if (rp.active === on) throw conflict(on ? 'This recurring payment is already switched on' : 'This recurring payment is already switched off');
        switchActive(db, user, rp, on, q.reason, asker);
      } else if (q.type === 'RECURRING_SPLIT') require('./allocation').approveSplit(db, user, rp, parseJson(q.details), asker);
      else if (q.type === 'ADJUSTMENT') {
        if (o.cancelled) throw conflict('This due payment is cancelled');
        if (o.estimated) throw conflict('Record the invoice first — this period has no invoice any more, so its amount is only an estimate and cannot be adjusted');
        if (o.payable_h + q.amount_h < 0 || o.payable_h + q.amount_h < o.paid_h) throw conflict('The adjusted amount cannot be lower than what is already paid');
        applyAdjustment(db, user, o, q.amount_h, q.reason, q.requested_by);
      } else if (q.type === 'PAYMENT_REVERSAL') doReverse(db, user, getPayment(db, q.payment_id), q.reason);
      else {
        if (o.cancelled) throw conflict('This due payment is already cancelled');
        if (o.paid_h > 0) throw conflict('Money is already paid against this period. Reverse the payment first.');
        doCancel(db, user, o, q.reason);
      }
    }
    if (!approve) notApproved(db, q);
    db.prepare('UPDATE change_requests SET status=?, decided_by=?, decided_at=?, decision_note=? WHERE id=?').run(approve ? 'APPROVED' : 'REJECTED', user.id, now(), note, q.id);
    audit(db, user, approve ? 'CHANGE_APPROVED' : 'CHANGE_REJECTED', whole ? 'recurring_payment' : 'payment_occurrence', whole ? rp.id : o.id,
      `${whole ? rp.code : o.code} (${rp.name}): request to ${whole ? CR_SAY[q.type] : CR_ASK[q.type].replace(/ (of|on)$/, '')} ${approve ? 'approved' : 'rejected'}${note ? `: ${note}` : ''}`);
    require('./notify').notify(db, [q.requested_by], { kind: 'REQUEST_UPDATE', title: `${user.name} ${approve ? 'approved' : 'rejected'} your request: ${CR_ASK[q.type]} ${whole ? rp.code : o.code}`, link: crLink(q) }, user);
    return { id: q.id, status: approve ? 'APPROVED' : 'REJECTED' };
  });
}
function withdrawChange(db, user, reqId) {
  finOnly(user);
  return db.tx(() => {
    const q = db.prepare('SELECT * FROM change_requests WHERE id=?').get(id(reqId, 'request'));
    if (!q) throw notFound('Request not found');
    if (q.status !== 'PENDING') throw conflict('This request has already been decided');
    if (q.requested_by !== user.id) throw new AppError(403, 'Only the person who raised a request can withdraw it');
    notApproved(db, q);
    db.prepare("UPDATE change_requests SET status='WITHDRAWN', decided_at=? WHERE id=?").run(now(), q.id);
    audit(db, user, 'CHANGE_WITHDRAWN', q.occurrence_id ? 'payment_occurrence' : 'recurring_payment', q.occurrence_id || q.recurring_payment_id, `Request withdrawn: ${q.reason}`);
    return { id: q.id };
  });
}

// ───────────────────────── documents: contracts, invoices, payment proofs ─────────────────────────
const FILE_KINDS = ['CONTRACT', 'INVOICE', 'PAYMENT_PROOF', 'OTHER'];
const MAX_FILE_BYTES = 5e6, MAX_FILES = 20;
const filesOf = (db, col, ownerId) => db.prepare(`SELECT f.id, f.kind, f.original_name, f.mime, f.size, f.uploaded_at, f.removed, f.removed_at, f.remove_reason, u.name AS by_name
  FROM finance_files f JOIN users u ON u.id=f.uploaded_by WHERE f.${col}=? ORDER BY f.id`).all(ownerId);
function addFile(db, user, body) {
  finOnly(user);
  const kind = oneOf(body.kind, FILE_KINDS, 'document type');
  const toOcc = body.occurrence_id !== undefined && body.occurrence_id !== null && body.occurrence_id !== '';
  const ownerId = toOcc ? getOcc(db, body.occurrence_id).id : id(body.recurring_id, 'recurring payment');
  const col = toOcc ? 'occurrence_id' : 'recurring_payment_id';
  if (!toOcc && !db.prepare('SELECT 1 FROM recurring_payments WHERE id=?').get(ownerId)) throw notFound('Recurring payment not found');
  if (db.prepare(`SELECT COUNT(*) n FROM finance_files WHERE ${col}=? AND removed=0`).get(ownerId).n >= MAX_FILES) throw conflict(`At most ${MAX_FILES} documents`);
  if (typeof body.data !== 'string') throw bad('Choose a file');
  const buf = Buffer.from(body.data.replace(/^data:[^,]*,/, ''), 'base64');
  if (!buf.length) throw bad('Choose a file');
  if (buf.length > MAX_FILE_BYTES) throw new AppError(413, 'The file is too large (at most 5 MB)');
  const type = buf.subarray(0, 5).toString('latin1') === '%PDF-' ? ['pdf', 'application/pdf'] : buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff ? ['jpg', 'image/jpeg']
    : buf.length > 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) ? ['png', 'image/png'] : null;
  if (!type) throw bad('Only PDF, JPEG and PNG files can be attached');
  const original = (text(String(body.file_name ?? '').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_'), 'File name', 150) || `document.${type[0]}`);
  const stored = `fin-${toOcc ? 'due' : 'rp'}-${ownerId}-${crypto.randomBytes(10).toString('hex')}.${type[0]}`;
  putFile(db, stored, buf);
  const fid = lastId(db.prepare(`INSERT INTO finance_files (${col}, kind, original_name, stored_name, mime, size, sha256, uploaded_by, uploaded_at) VALUES (?,?,?,?,?,?,?,?,?)`)
    .run(ownerId, kind, original, stored, type[1], buf.length, crypto.createHash('sha256').update(buf).digest('hex'), user.id, now()));
  audit(db, user, 'DOCUMENT_ADDED', toOcc ? 'payment_occurrence' : 'recurring_payment', ownerId, `Document attached (${kind.toLowerCase().replace('_', ' ')}): ${original}`);
  return { id: fid };
}
function getFile(db, user, fileId) {
  canSee(user);
  const f = db.prepare('SELECT * FROM finance_files WHERE id=?').get(id(fileId, 'document'));
  if (!f || f.removed) throw notFound('Not found');
  const got = readFile(db, f.stored_name);
  if (!got) throw notFound('Not found');
  return { ...got, mime: f.mime, name: f.original_name };
}
// Removed documents stay on record (and on disk) but can no longer be opened.
function removeFile(db, user, fileId, body) {
  finOnly(user);
  const f = db.prepare('SELECT * FROM finance_files WHERE id=?').get(id(fileId, 'document'));
  if (!f || f.removed) throw notFound('Not found');
  const reason = text(body.reason, 'Reason', 300, true);
  db.prepare('UPDATE finance_files SET removed=1, removed_by=?, removed_at=?, remove_reason=? WHERE id=?').run(user.id, now(), reason, f.id);
  audit(db, user, 'DOCUMENT_REMOVED', f.occurrence_id ? 'payment_occurrence' : 'recurring_payment', f.occurrence_id || f.recurring_payment_id, `Document removed: ${f.original_name}: ${reason}`);
  return { id: f.id };
}

module.exports = {
  listCategories, saveCategory, listCostCenters, saveCostCenter, importCostCenters, listImports, getImport,
  listRecurring, recurringOptions, getRecurring, createRecurring, updateRecurring, setRecurringActive, submitRecurring,
  listOccurrences, getOccurrence, addOccurrence, updateOccurrence, cancelOccurrence, recordPayment, reversePayment, confirmPayment,
  saveInvoice, voidInvoice, addAdjustment, listChanges, requestChange, decideChange, withdrawChange, pendingChanges, addFile, getFile, removeFile,
  generateAll, openForPayables, horizonDays, setHorizon, scheduleBetween, periodKey, addMonths, METHODS,
  internal: { getOcc, payInto, doConfirm, waitAgain, norm, resolveDuplicate, sar, text, oneOf, canSee, finOnly, decorate, OCC_SELECT, monthlyCommitment, weekStart, reminderSettings, REMINDER_KEYS, RP_SELECT, keepPaidSplits, askCfo, getRp, readDefinition, monthsCovered, periodCovered, longPeriod, FREQ },
};
