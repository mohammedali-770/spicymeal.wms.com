'use strict';
// GR (Government Relations): one place for the GR officer to see every government paper that expires,
// a to-do list of government work (Iqama renewals, exit re-entry visas, licence renewals...) and the
// government fees paid.
//
// The papers stay where they already were and are not copied:
//   • employee papers (Iqama, ID, passport, health certificate, driving licence) in HR (hr_documents);
//   • licences, certificates and vehicle papers (Balady, Civil Defence, CR, Istimara...) in Maintenance (maint_documents).
// GOSI is left out on purpose.
//
// Who sees what (checked here, whatever the screen shows):
//   • GR officer: everything here; keeps the tasks, the fees and the government documents of Maintenance.
//     Sees employees' names, numbers and document numbers and dates, never pay.
//   • Administrator and HR manager: read only.
//   • Accounts and the CFO: the fees; accounts post them to the books (bank or cash account it was paid from).
// Nothing is deleted: a task or a fee is cancelled with a reason and stays on record.
const S = require('./services');
const N = require('./notify');
const M = require('./maintenance');
const H = require('./hr');

const { AppError, bad, notFound, conflict, id, money, reqDate, audit, now, today, addDays } = S;
const GRO = 'GR_OFFICER', ADM = 'ADMIN', HR = 'HR_MANAGER', ACC = 'ACCOUNTANT', CFO = 'CFO';
const READERS = [GRO, ADM, HR];
const FEE_READERS = [GRO, ADM, HR, ACC, CFO];

const KINDS = [
  ['IQAMA_RENEWAL', 'Iqama renewal'], ['WORK_PERMIT', 'Work permit'], ['EXIT_REENTRY', 'Exit re-entry visa'], ['FINAL_EXIT', 'Final exit'],
  ['PASSPORT', 'Passport'], ['HEALTH_CERT', 'Health certificate'], ['DRIVING_LICENCE', 'Driving licence'],
  ['LICENCE_RENEWAL', 'Licence or certificate renewal'], ['VEHICLE', 'Vehicle papers'], ['OTHER', 'Other'],
];
const KIND_LABEL = Object.fromEntries(KINDS);
// the employee papers that are government papers (contracts and qualifications are HR's alone)
const HR_KINDS = ['IQAMA', 'ID', 'PASSPORT', 'HEALTH', 'LICENCE'];
// the task that renews each kind of employee paper
const TASK_FOR_HR = { IQAMA: 'IQAMA_RENEWAL', ID: 'OTHER', PASSPORT: 'PASSPORT', HEALTH: 'HEALTH_CERT', LICENCE: 'DRIVING_LICENCE' };
const OPEN = ['OPEN', 'WAITING'];
const STATUSES = ['OPEN', 'WAITING', 'DONE', 'CANCELLED'];

const can = (user, roles, what = 'GR') => { if (!roles.includes(user.role)) throw new AppError(403, `No access to ${what}`); };
const groOnly = (user) => { if (user.role !== GRO) throw new AppError(403, 'Only the GR officer can do this'); };
const str = (v, max) => (v === undefined || v === null ? null : String(v).trim().replace(/\s+/g, ' ').slice(0, max) || null);
const optDate = (v, field) => (v === undefined || v === null || v === '' ? null : reqDate(v, field));
const daysLeft = (t, d) => Math.round((Date.parse(d + 'T00:00:00Z') - Date.parse(t + 'T00:00:00Z')) / 864e5);
const sar = (h) => (h / 100).toFixed(2);
const grUsers = (db) => N.roleUsers(db, GRO);

// ───────────────────────── the expiry board ─────────────────────────
// Every government paper with an expiry date, soonest first. `days` limits it to what expires within that many days.
function board(db, user, { days } = {}) {
  can(user, READERS);
  const t = today();
  const limit = days === undefined || days === '' || days === null ? null : Math.min(Math.max(Number(days) || 0, 0), 3650);
  const until = limit === null ? null : addDays(t, limit);
  const tasks = new Map(); // the open task of each paper, read once
  for (const k of db.prepare("SELECT id, number, hr_document_id AS hr, maint_document_id AS mt FROM gr_tasks WHERE status IN ('OPEN','WAITING') ORDER BY id").all()) { if (k.hr) tasks.set(`HR:${k.hr}`, k); if (k.mt) tasks.set(`MAINT:${k.mt}`, k); }
  const rows = [];
  for (const d of db.prepare(`SELECT d.id, d.kind, d.number, d.expiry_date, s.id AS staff_id, s.staff_no, s.name, COALESCE(b.branch_name, s.workplace) AS place
      FROM hr_documents d JOIN staff s ON s.id=d.staff_id LEFT JOIN branches b ON b.id=s.branch_id
      WHERE d.status='ACTIVE' AND d.expiry_date IS NOT NULL AND s.status='ACTIVE' AND d.kind IN (${S.IN(HR_KINDS)})`).all(...HR_KINDS)) {
    const task = tasks.get(`HR:${d.id}`);
    rows.push({ source: 'HR', id: d.id, label: H.DOC_LABEL[d.kind], kind: d.kind, reference: d.number, expires_on: d.expiry_date, remind_days: 60,
      who: d.name, staff_no: d.staff_no, staff_id: d.staff_id, place: d.place, task_id: task?.id ?? null, task_number: task?.number ?? null });
  }
  for (const d of M.listDocuments(db, { role: GRO }).filter((x) => x.active)) {
    const task = tasks.get(`MAINT:${d.id}`);
    rows.push({ source: 'MAINT', id: d.id, label: d.doc_type, kind: d.doc_type, title: d.title, reference: d.reference_no, expires_on: d.expires_on, remind_days: d.remind_days,
      who: d.asset_name ? `${d.asset_name}${d.asset_tag ? ` · ${d.asset_tag}` : ''}` : null, place: d.location_name, branch_id: d.branch_id,
      task_id: task?.id ?? null, task_number: task?.number ?? null, issued_on: d.issued_on, notes: d.notes, location_type: d.location_type, asset_id: d.asset_id });
  }
  return rows
    .map((r) => {
      const left = daysLeft(t, r.expires_on);
      return { ...r, days_left: left, status: left < 0 ? 'EXPIRED' : left <= r.remind_days ? 'EXPIRING' : 'VALID' };
    })
    .filter((r) => until === null || r.expires_on <= until)
    .sort((a, b) => (a.expires_on < b.expires_on ? -1 : a.expires_on > b.expires_on ? 1 : 0));
}

// ───────────────────────── reference data for the screens ─────────────────────────
// The government expense categories (GOSI left out): the sub-categories of the top category "Government".
function feeCategories(db) {
  const top = db.prepare("SELECT id FROM expense_categories WHERE parent_id IS NULL AND name_en='Government' AND active=1").get();
  if (!top) return [];
  return db.prepare("SELECT id, name_en, name_ar FROM expense_categories WHERE parent_id=? AND active=1 AND UPPER(name_en)<>'GOSI' ORDER BY sort_order, name_en").all(top.id);
}
function meta(db, user) {
  can(user, FEE_READERS);
  const out = {
    kinds: KINDS.map(([code, label]) => ({ code, label })), statuses: STATUSES, categories: feeCategories(db),
    branches: db.prepare('SELECT id, branch_name FROM branches WHERE active=1 ORDER BY branch_name').all(),
  };
  if (READERS.includes(user.role)) {
    out.staff = db.prepare(`SELECT s.id, s.staff_no, s.name, COALESCE(b.branch_name, s.workplace) AS place FROM staff s LEFT JOIN branches b ON b.id=s.branch_id
      WHERE s.status='ACTIVE' ORDER BY s.name`).all();
  }
  if (user.role === GRO) {
    const m = M.meta(db, { role: GRO });
    out.doc_types = m.doc_types;
    out.assets = m.assets.map((a) => ({ id: a.id, name: a.name, tag: a.tag, kind: a.kind }));
  }
  if (user.role === ACC) out.pay_accounts = db.prepare("SELECT id, code, name_en, name_ar FROM gl_accounts WHERE grp='CASH' AND active=1 ORDER BY code").all();
  return out;
}

// ───────────────────────── tasks ─────────────────────────
const TASK_SELECT = `SELECT t.*, s.staff_no, s.name AS staff_name, b.branch_name, uc.name AS created_by_name, ux.name AS closed_by_name,
    (SELECT COALESCE(SUM(f.amount_h), 0) FROM gr_fees f WHERE f.task_id=t.id AND f.status<>'CANCELLED') AS fees_h
  FROM gr_tasks t LEFT JOIN staff s ON s.id=t.staff_id LEFT JOIN branches b ON b.id=t.branch_id
  LEFT JOIN users uc ON uc.id=t.created_by LEFT JOIN users ux ON ux.id=t.closed_by`;
const shapeTask = (t, today_) => ({ ...t, kind_label: KIND_LABEL[t.kind] || t.kind, overdue: OPEN.includes(t.status) && t.due_date < today_, days_left: daysLeft(today_, t.due_date),
  late_return: t.kind === 'EXIT_REENTRY' && t.return_by && t.return_by < today_ && OPEN.includes(t.status) }); // a finished task: the person is back

function listTasks(db, user, { status } = {}) {
  can(user, READERS);
  const t = today();
  const where = status === 'ALL' ? '1=1' : STATUSES.includes(status) ? 't.status=?' : "t.status IN ('OPEN','WAITING')";
  const p = STATUSES.includes(status) ? [status] : [];
  return db.prepare(`${TASK_SELECT} WHERE ${where} ORDER BY t.status IN ('DONE','CANCELLED'), t.due_date, t.id`).all(...p).map((r) => shapeTask(r, t));
}
function getTask(db, user, taskId) {
  can(user, READERS);
  const t = db.prepare(`${TASK_SELECT} WHERE t.id=?`).get(id(taskId, 'task'));
  if (!t) throw notFound('Task not found');
  const fees = db.prepare('SELECT f.*, c.name_en AS category, c.name_ar AS category_ar FROM gr_fees f JOIN expense_categories c ON c.id=f.category_id WHERE f.task_id=? ORDER BY f.id').all(t.id);
  const history = db.prepare("SELECT a.at, a.summary, u.name AS by_name FROM audit_log a LEFT JOIN users u ON u.id=a.user_id WHERE a.entity='gr_task' AND a.entity_id=? ORDER BY a.id").all(t.id);
  return { ...shapeTask(t, today()), fees, history };
}
function nextNumber(db, table, col, prefix) {
  const y = today().slice(0, 4);
  const last = db.prepare(`SELECT ${col} AS n FROM ${table} WHERE ${col} LIKE ? ORDER BY id DESC LIMIT 1`).get(`${prefix}-${y}-%`);
  return `${prefix}-${y}-${String(last ? Number(last.n.split('-')[2]) + 1 : 1).padStart(4, '0')}`;
}
// What a task is for: an employee, an employee's paper, a licence or vehicle paper, a branch.
function taskLinks(db, body, cur = {}) {
  const v = { ...cur, ...body };
  let staffId = v.staff_id ? id(v.staff_id, 'employee') : null;
  let hrDoc = v.hr_document_id ? id(v.hr_document_id, 'document') : null;
  const mDoc = v.maint_document_id ? id(v.maint_document_id, 'document') : null;
  let branchId = v.branch_id ? id(v.branch_id, 'branch') : null;
  if (hrDoc) {
    const d = db.prepare('SELECT staff_id, kind FROM hr_documents WHERE id=?').get(hrDoc);
    if (!d || !HR_KINDS.includes(d.kind)) throw bad('Document not found');
    staffId = d.staff_id;
  }
  if (staffId && !db.prepare('SELECT 1 FROM staff WHERE id=?').get(staffId)) throw bad('Employee not found');
  if (mDoc) {
    const d = db.prepare('SELECT branch_id FROM maint_documents WHERE id=?').get(mDoc);
    if (!d) throw bad('Document not found');
    branchId = branchId || d.branch_id;
  }
  if (branchId && !db.prepare('SELECT 1 FROM branches WHERE id=?').get(branchId)) throw bad('Branch not found');
  if (['IQAMA_RENEWAL', 'WORK_PERMIT', 'EXIT_REENTRY', 'FINAL_EXIT', 'PASSPORT', 'HEALTH_CERT', 'DRIVING_LICENCE'].includes(v.kind) && !staffId) throw bad('Choose the employee');
  return { staff_id: staffId, hr_document_id: hrDoc, maint_document_id: mDoc, branch_id: branchId };
}
function taskTitle(db, kind, links, given) {
  const t = str(given, 150);
  if (t) return t;
  if (links.maint_document_id) return `Renew ${db.prepare('SELECT title FROM maint_documents WHERE id=?').get(links.maint_document_id).title}`;
  const who = links.staff_id ? db.prepare('SELECT name FROM staff WHERE id=?').get(links.staff_id).name : null;
  return `${KIND_LABEL[kind]}${who ? `: ${who}` : ''}`;
}
function createTask(db, user, body = {}) {
  groOnly(user);
  return db.tx(() => {
    // started from a paper on the board: the kind and the due date come from the paper
    let kind = body.kind, due = body.due_date;
    if (body.hr_document_id && !kind) kind = TASK_FOR_HR[db.prepare('SELECT kind FROM hr_documents WHERE id=?').get(id(body.hr_document_id, 'document'))?.kind];
    if (body.maint_document_id && !kind) kind = /istimara|vehicle|fahas/i.test(db.prepare('SELECT doc_type FROM maint_documents WHERE id=?').get(id(body.maint_document_id, 'document'))?.doc_type || '') ? 'VEHICLE' : 'LICENCE_RENEWAL';
    if (!KIND_LABEL[kind]) throw bad('Choose what the task is');
    const links = taskLinks(db, { ...body, kind });
    if (!due) {
      const exp = links.hr_document_id ? db.prepare('SELECT expiry_date e FROM hr_documents WHERE id=?').get(links.hr_document_id).e
        : links.maint_document_id ? db.prepare('SELECT expires_on e FROM maint_documents WHERE id=?').get(links.maint_document_id).e : null;
      due = exp && exp > today() ? exp : today();
    }
    due = reqDate(due, 'due date');
    const openSame = links.hr_document_id || links.maint_document_id
      ? db.prepare("SELECT number FROM gr_tasks WHERE status IN ('OPEN','WAITING') AND (hr_document_id=? OR maint_document_id=?)").get(links.hr_document_id || -1, links.maint_document_id || -1) : null;
    if (openSame) throw conflict(`A GR task is already open for this document (${openSame.number})`);
    const number = nextNumber(db, 'gr_tasks', 'number', 'GR');
    const title = taskTitle(db, kind, links, body.title);
    const tid = Number(db.prepare(`INSERT INTO gr_tasks (number, kind, title, staff_id, hr_document_id, maint_document_id, branch_id, due_date, return_by, gov_ref, status, notes, created_by, created_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(number, kind, title, links.staff_id, links.hr_document_id, links.maint_document_id, links.branch_id, due,
      optDate(body.return_by, 'return date'), str(body.gov_ref, 60), 'OPEN', str(body.notes, 1000), user.id, now()).lastInsertRowid);
    audit(db, user, 'GR_TASK_ADDED', 'gr_task', tid, `${number} ${title}, due ${due}`);
    return getTask(db, user, tid);
  });
}
function updateTask(db, user, taskId, body = {}) {
  groOnly(user);
  return db.tx(() => {
    const cur = db.prepare('SELECT * FROM gr_tasks WHERE id=?').get(id(taskId, 'task'));
    if (!cur) throw notFound('Task not found');
    if (!OPEN.includes(cur.status)) throw conflict('This task is closed');
    const kind = body.kind ?? cur.kind;
    if (!KIND_LABEL[kind]) throw bad('Choose what the task is');
    const status = body.status ?? cur.status;
    if (!OPEN.includes(status)) throw bad('Use Done or Cancel to close a task');
    const links = taskLinks(db, { ...body, kind }, cur);
    const row = {
      kind, title: str(body.title, 150) || cur.title, due_date: body.due_date !== undefined ? reqDate(body.due_date, 'due date') : cur.due_date,
      return_by: body.return_by !== undefined ? optDate(body.return_by, 'return date') : cur.return_by,
      gov_ref: body.gov_ref !== undefined ? str(body.gov_ref, 60) : cur.gov_ref, notes: body.notes !== undefined ? str(body.notes, 1000) : cur.notes, status, ...links,
    };
    db.prepare(`UPDATE gr_tasks SET kind=?, title=?, due_date=?, return_by=?, gov_ref=?, notes=?, status=?, staff_id=?, hr_document_id=?, maint_document_id=?, branch_id=?, updated_by=?, updated_at=? WHERE id=?`)
      .run(row.kind, row.title, row.due_date, row.return_by, row.gov_ref, row.notes, row.status, row.staff_id, row.hr_document_id, row.maint_document_id, row.branch_id, user.id, now(), cur.id);
    const changed = ['title', 'due_date', 'return_by', 'gov_ref', 'status'].filter((k) => row[k] !== cur[k]).map((k) => `${k.replace('_', ' ')} ${row[k] ?? '—'}`);
    audit(db, user, 'GR_TASK_UPDATED', 'gr_task', cur.id, `${cur.number} changed${changed.length ? `: ${changed.join(', ')}` : ''}`);
    return getTask(db, user, cur.id);
  });
}
// Done. A licence or vehicle paper gets its new expiry date here; an employee paper is renewed by HR in the person's file
// (with the new copy), so HR is told.
function finishTask(db, user, taskId, { note, new_expiry, new_reference } = {}) {
  groOnly(user);
  return db.tx(() => {
    const t = db.prepare('SELECT * FROM gr_tasks WHERE id=?').get(id(taskId, 'task'));
    if (!t) throw notFound('Task not found');
    if (!OPEN.includes(t.status)) throw conflict('This task is already closed');
    if (t.maint_document_id && new_expiry) M.renewDocument(db, user, t.maint_document_id, { expires_on: new_expiry, reference_no: new_reference, note: `${t.number}` });
    db.prepare("UPDATE gr_tasks SET status='DONE', closed_by=?, closed_at=?, close_note=? WHERE id=?").run(user.id, now(), str(note, 500), t.id);
    audit(db, user, 'GR_TASK_DONE', 'gr_task', t.id, `${t.number} done${new_expiry && t.maint_document_id ? `, new expiry ${new_expiry}` : ''}${str(note, 200) ? `: ${str(note, 200)}` : ''}`);
    if (t.hr_document_id || (t.staff_id && ['IQAMA_RENEWAL', 'WORK_PERMIT', 'PASSPORT', 'HEALTH_CERT', 'DRIVING_LICENCE'].includes(t.kind))) {
      N.notify(db, H.internal.hrUsers(db), { kind: 'REQUEST', title: `GR finished ${t.title}`, body: 'Add the new document to the employee file.', link: `#/hr/people/${t.staff_id}` }, user);
    }
    return getTask(db, user, t.id);
  });
}
function cancelTask(db, user, taskId, { reason } = {}) {
  groOnly(user);
  const why = str(reason, 300);
  if (!why) throw bad('Say why the task is cancelled');
  return db.tx(() => {
    const t = db.prepare('SELECT * FROM gr_tasks WHERE id=?').get(id(taskId, 'task'));
    if (!t) throw notFound('Task not found');
    if (!OPEN.includes(t.status)) throw conflict('This task is already closed');
    db.prepare("UPDATE gr_tasks SET status='CANCELLED', closed_by=?, closed_at=?, close_note=? WHERE id=?").run(user.id, now(), why, t.id);
    audit(db, user, 'GR_TASK_CANCELLED', 'gr_task', t.id, `${t.number} cancelled: ${why}`);
    return getTask(db, user, t.id);
  });
}

// ───────────────────────── fees ─────────────────────────
const FEE_SELECT = `SELECT f.*, c.name_en AS category, c.name_ar AS category_ar, t.number AS task_number, b.branch_name, a.name_en AS account_name, a.name_ar AS account_name_ar,
    uc.name AS created_by_name, up.name AS posted_by_name
  FROM gr_fees f JOIN expense_categories c ON c.id=f.category_id LEFT JOIN gr_tasks t ON t.id=f.task_id LEFT JOIN branches b ON b.id=f.branch_id
  LEFT JOIN gl_accounts a ON a.id=f.account_id LEFT JOIN users uc ON uc.id=f.created_by LEFT JOIN users up ON up.id=f.posted_by`;
function listFees(db, user, { status, from, to } = {}) {
  can(user, FEE_READERS, 'government fees');
  const w = [], p = [];
  if (['RECORDED', 'POSTED', 'CANCELLED'].includes(status)) { w.push('f.status=?'); p.push(status); }
  if (from) { w.push('f.fee_date>=?'); p.push(reqDate(from, 'from date')); }
  if (to) { w.push('f.fee_date<=?'); p.push(reqDate(to, 'to date')); }
  const rows = db.prepare(`${FEE_SELECT}${w.length ? ` WHERE ${w.join(' AND ')}` : ''} ORDER BY f.fee_date DESC, f.id DESC`).all(...p);
  const totals = {};
  for (const r of rows) if (r.status !== 'CANCELLED') (totals[r.category] ||= { category: r.category, category_ar: r.category_ar, amount_h: 0 }).amount_h += r.amount_h;
  return { rows, totals: Object.values(totals).sort((a, b) => b.amount_h - a.amount_h) };
}
function addFee(db, user, body = {}) {
  groOnly(user);
  const amount = money(body.amount, 'amount');
  if (!amount || amount <= 0) throw bad('Enter the amount');
  const cat = id(body.category_id, 'fee type');
  if (!feeCategories(db).some((c) => c.id === cat)) throw bad('Choose a government fee type');
  const date = reqDate(body.fee_date || today(), 'date');
  if (date > today()) throw bad('The date cannot be in the future');
  const description = str(body.description, 200);
  if (!description) throw bad('Say what the fee was for');
  const taskId = body.task_id ? id(body.task_id, 'task') : null;
  const task = taskId ? db.prepare('SELECT id, branch_id FROM gr_tasks WHERE id=?').get(taskId) : null;
  if (taskId && !task) throw bad('Task not found');
  const branchId = body.branch_id ? id(body.branch_id, 'branch') : task?.branch_id ?? null;
  if (branchId && !db.prepare('SELECT 1 FROM branches WHERE id=?').get(branchId)) throw bad('Branch not found');
  return db.tx(() => {
    const code = nextNumber(db, 'gr_fees', 'code', 'GRF');
    const fid = Number(db.prepare(`INSERT INTO gr_fees (code, task_id, category_id, amount_h, fee_date, branch_id, receipt_no, description, status, created_by, created_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?)`).run(code, taskId, cat, amount, date, branchId, str(body.receipt_no, 60), description, 'RECORDED', user.id, now()).lastInsertRowid);
    audit(db, user, 'GR_FEE_RECORDED', 'gr_fee', fid, `${code} SAR ${sar(amount)}: ${description}`);
    if (taskId) audit(db, user, 'GR_FEE_RECORDED', 'gr_task', taskId, `Fee ${code} SAR ${sar(amount)}: ${description}`);
    N.notify(db, N.roleUsers(db, ACC), { kind: 'REQUEST', title: `Government fee ${code} to post: SAR ${sar(amount)}`, body: description, link: '#/gr/fees' }, user);
    return db.prepare(`${FEE_SELECT} WHERE f.id=?`).get(fid);
  });
}
// Accounts post a fee: the government expense against the bank or cash account it was paid from.
function postFee(db, user, feeId, { account_id } = {}) {
  if (user.role !== ACC) throw new AppError(403, 'Only accounts can post a fee to the books');
  return db.tx(() => {
    const f = db.prepare('SELECT * FROM gr_fees WHERE id=?').get(id(feeId, 'fee'));
    if (!f) throw notFound('Fee not found');
    if (f.status !== 'RECORDED') throw conflict('This fee is not waiting to be posted');
    S.notOwn(user, f.created_by);
    // no month-end check: a fee paid in a month that is closed by now is booked on an open day (ledger.js), else it would never be in the books
    const acc = id(account_id, 'bank or cash account');
    const a = db.prepare('SELECT grp, active FROM gl_accounts WHERE id=?').get(acc);
    if (!a || !a.active || a.grp !== 'CASH') throw bad('Choose the bank or cash account the fee was paid from');
    db.prepare("UPDATE gr_fees SET status='POSTED', account_id=?, posted_by=?, posted_at=? WHERE id=?").run(acc, user.id, now(), f.id);
    audit(db, user, 'GR_FEE_POSTED', 'gr_fee', f.id, `${f.code} SAR ${sar(f.amount_h)} posted to the books`);
    return db.prepare(`${FEE_SELECT} WHERE f.id=?`).get(f.id);
  });
}
// A fee recorded by mistake: GR or accounts cancel it before it is posted. A posted fee is corrected in the books by accounts.
function cancelFee(db, user, feeId, { reason } = {}) {
  if (![GRO, ACC].includes(user.role)) throw new AppError(403, 'Only the GR officer or accounts can cancel a fee');
  const why = str(reason, 300);
  if (!why) throw bad('Say why the fee is cancelled');
  return db.tx(() => {
    const f = db.prepare('SELECT * FROM gr_fees WHERE id=?').get(id(feeId, 'fee'));
    if (!f) throw notFound('Fee not found');
    if (f.status !== 'RECORDED') throw conflict(f.status === 'POSTED' ? 'This fee is in the books already; accounts correct it with a journal' : 'This fee is already cancelled');
    db.prepare("UPDATE gr_fees SET status='CANCELLED', cancelled_by=?, cancelled_at=?, cancel_reason=? WHERE id=?").run(user.id, now(), why, f.id);
    audit(db, user, 'GR_FEE_CANCELLED', 'gr_fee', f.id, `${f.code} cancelled: ${why}`);
    return db.prepare(`${FEE_SELECT} WHERE f.id=?`).get(f.id);
  });
}
// The books (ledger.js): each posted fee is a government expense, paid from the account accounts chose.
function glEntries(ctx) {
  for (const f of ctx.db.prepare(`SELECT f.*, c.name_en AS category FROM gr_fees f JOIN expense_categories c ON c.id=f.category_id WHERE f.status='POSTED'`).all()) {
    ctx.add({ source: `GRF:${f.id}`, date: f.fee_date, ref: f.code, memo: `Government fee (${f.category}): ${f.description}${f.receipt_no ? ` · receipt ${f.receipt_no}` : ''}`,
      lines: [{ a: ctx.expAccount(f.category_id), v: f.amount_h, b: f.branch_id }, { a: f.account_id, v: -f.amount_h }] });
  }
}

// ───────────────────────── home and reminders ─────────────────────────
function home(db, user) {
  can(user, READERS);
  const all = board(db, user);
  const tasks = listTasks(db, user, {});
  const fees = db.prepare("SELECT COUNT(*) n, COALESCE(SUM(amount_h), 0) h FROM gr_fees WHERE status='RECORDED'").get();
  const month = today().slice(0, 7);
  const spent = db.prepare("SELECT COALESCE(SUM(amount_h), 0) h FROM gr_fees WHERE status<>'CANCELLED' AND fee_date LIKE ?").get(`${month}-%`).h;
  return {
    today: today(),
    expired: all.filter((r) => r.status === 'EXPIRED').length,
    expiring_30: all.filter((r) => r.days_left >= 0 && r.days_left <= 30).length,
    open_tasks: tasks.length, overdue_tasks: tasks.filter((t) => t.overdue).length,
    abroad: tasks.filter((t) => t.kind === 'EXIT_REENTRY' && t.status !== 'CANCELLED').length,
    fees_to_post: fees.n, fees_to_post_h: fees.h, fees_month_h: spent,
    soon: all.filter((r) => r.days_left <= 60).slice(0, 15),
  };
}
// Once a day: tells the GR officer when a government paper reaches its reminder steps, and when a task falls due. A step
// missed because the job did not run that day, or a paper added between two steps, is told the next time (once a step).
function reminders(db) {
  const to = grUsers(db);
  if (!to.length) return [];
  const t = today(), sent = [];
  const once = (key) => { if (db.prepare('SELECT 1 FROM app_meta WHERE key=?').get(key)) return false; db.prepare('INSERT INTO app_meta (key, value) VALUES (?, ?)').run(key, now()); return true; };
  const steps = H.settings(db).doc_alert_days || [60, 30, 7];
  for (const r of board(db, { role: GRO })) {
    if (r.task_id) continue; // someone is on it already
    const left = r.days_left;
    const step = H.reachedStep(r.source === 'HR' ? steps : [r.remind_days, 7], left);
    if (step === null || !once(`gr.doc.${r.source}.${r.id}.${r.expires_on}.${step}`)) continue;
    const what = `${r.label}${r.who ? `: ${r.who}` : ''}${r.place ? ` (${r.place})` : ''}`;
    N.notify(db, to, { kind: 'REQUEST', title: left < 0 ? `Expired: ${what}` : left === 0 ? `Expires today: ${what}` : `Expires in ${left} days: ${what}`, link: '#/gr' });
    sent.push(`${r.source}:${r.id}`);
  }
  for (const k of db.prepare("SELECT id, number, title, due_date, created_at FROM gr_tasks WHERE status IN ('OPEN','WAITING') AND due_date<=?").all(addDays(t, 3))) {
    const left = daysLeft(t, k.due_date);
    if (left > 0 && left < 3 && String(k.created_at).slice(0, 10) >= t) continue; // written down today: they know
    if (!once(`gr.task.${k.id}.${k.due_date}.${left < 0 ? 'late' : left === 0 ? '0' : '3'}`)) continue;
    N.notify(db, to, { kind: 'REQUEST', title: left < 0 ? `GR task overdue: ${k.number} ${k.title}` : left === 0 ? `GR task due today: ${k.number} ${k.title}` : `GR task due in ${left} ${left === 1 ? 'day' : 'days'}: ${k.number} ${k.title}`, link: '#/gr/tasks' });
    sent.push(k.number);
  }
  // exit re-entry: the day the person must be back
  for (const k of db.prepare("SELECT id, number, title, return_by FROM gr_tasks WHERE kind='EXIT_REENTRY' AND status IN ('OPEN','WAITING') AND return_by<=?").all(t)) {
    if (!once(`gr.back.${k.id}.${k.return_by}`)) continue;
    N.notify(db, to, { kind: 'REQUEST', title: `Must be back by now: ${k.number} ${k.title}`, body: `Exit re-entry return date ${k.return_by}`, link: `#/gr/tasks/${k.id}` });
    sent.push(k.number);
  }
  return sent;
}

module.exports = { KINDS, HR_KINDS, board, meta, home, listTasks, getTask, createTask, updateTask, finishTask, cancelTask, listFees, addFee, postFee, cancelFee, glEntries, reminders, feeCategories };
