'use strict';
// Maintenance: requests (anyone) and mandatory jobs (supervisor), technicians / contractors,
// repeating schedules, government documents with expiry dates, and costs that feed payment requests.
// The GR officer (government relations, src/gov.js) also keeps the government documents.

const S = require('./services');
const A = require('./assets');
const { AppError, money, audit, assertOpen, id, reqDate, bad, notFound, conflict, IN, now, today, addDays, whOf } = S;

const SUP = 'MAINT_SUPERVISOR';
const TECH = 'TECHNICIAN';
const ACC = 'ACCOUNTANT';
const CFO = 'CFO';
const GRO = 'GR_OFFICER';

const CATEGORIES = [
  ['VEHICLE', 'Cars & vehicles'], ['HARDWARE', 'Hardware & equipment'], ['SOFTWARE', 'Software & systems'],
  ['LIGHTING', 'Lights'], ['SWITCHES', 'Switches & sockets'], ['ELECTRICAL', 'Electricity'],
  ['PLUMBING', 'Plumbing'], ['GOVERNMENT', 'Government requirements'], ['OTHER', 'Other'],
];
const CAT = new Map(CATEGORIES);
const PRIORITIES = ['URGENT', 'HIGH', 'NORMAL', 'LOW'];
const DOC_TYPES = ['Municipality license (Baladiya)', 'Civil Defense certificate', 'Commercial Registration (CR)', 'Chamber of Commerce',
  'Health certificates', 'Vehicle registration (Istimara)', 'Vehicle insurance', 'Periodic vehicle inspection (Fahas)', 'Operating card',
  'Signboard license', 'Zakat certificate', 'VAT registration certificate', 'Qiwa establishment file', 'Muqeem subscription', 'Other'];
const LOCS = ['BRANCH', 'WAREHOUSE', 'FACTORY', 'COMPANY'];
const OPEN_STATES = ['OPEN', 'ASSIGNED', 'IN_PROGRESS', 'DONE'];
const ACTIVE_PR = "('SUBMITTED','APPROVED','PAID')";

const str = (v, max) => (v === undefined || v === null ? null : String(v).trim().slice(0, max) || null);
const isSup = (u) => u.role === SUP;
const canSeeAll = (u) => [SUP, ACC, CFO].includes(u.role);
const supOnly = (u) => { if (!isSup(u)) throw new AppError(403, 'Only the maintenance supervisor can do this'); };
// government documents: the maintenance supervisor and the GR officer keep them
const docKeeper = (u) => isSup(u) || u.role === GRO;
const docOnly = (u) => { if (!docKeeper(u)) throw new AppError(403, 'Only the maintenance supervisor or the GR officer can do this'); };
const riyadhDate = (col) => `date(${col}, '+3 hours')`;

const LOC_NAME = `CASE j.location_type WHEN 'BRANCH' THEN b.branch_name WHEN 'WAREHOUSE' THEN 'Warehouse' WHEN 'FACTORY' THEN 'Factory' ELSE 'Company' END`;
const JOB_SELECT = `
  SELECT j.*, ${LOC_NAME} AS location_name, a.name AS asset_name, a.tag AS asset_tag,
    ur.name AS requested_by_name, ur.role AS requested_by_role, ut.name AS tech_name, s.supplier_name AS contractor_name,
    ud.name AS done_by_name, uc.name AS closed_by_name, um.name AS matched_by_name,
    (SELECT pr.number FROM payment_request_jobs x JOIN payment_requests pr ON pr.id=x.request_id WHERE x.job_id=j.id AND pr.status IN ${ACTIVE_PR} ORDER BY pr.id DESC LIMIT 1) AS request_number,
    (SELECT pr.status FROM payment_request_jobs x JOIN payment_requests pr ON pr.id=x.request_id WHERE x.job_id=j.id AND pr.status IN ${ACTIVE_PR} ORDER BY pr.id DESC LIMIT 1) AS request_status,
    (SELECT pr.id FROM payment_request_jobs x JOIN payment_requests pr ON pr.id=x.request_id WHERE x.job_id=j.id AND pr.status IN ${ACTIVE_PR} ORDER BY pr.id DESC LIMIT 1) AS request_id
  FROM maint_jobs j
  LEFT JOIN branches b ON b.id=j.branch_id
  LEFT JOIN maint_assets a ON a.id=j.asset_id
  JOIN users ur ON ur.id=j.requested_by
  LEFT JOIN users ut ON ut.id=j.tech_id
  LEFT JOIN suppliers s ON s.id=j.contractor_id
  LEFT JOIN users ud ON ud.id=j.done_by
  LEFT JOIN users uc ON uc.id=j.closed_by
  LEFT JOIN users um ON um.id=j.matched_by`;

// Which jobs a user may see.
function scope(user) {
  if (canSeeAll(user)) return { sql: '1=1', p: [] };
  if (user.role === TECH) return { sql: 'j.tech_id=?', p: [user.id] };
  if (user.role === 'BRANCH') return { sql: "(j.location_type='BRANCH' AND j.branch_id=?)", p: [user.branch_id] };
  if (user.role === 'WAREHOUSE_MANAGER') return { sql: '(j.location_type=? OR j.requested_by=?)', p: [whOf(user) === 2 ? 'FACTORY' : 'WAREHOUSE', user.id] };
  if (user.role === 'DRIVER') return { sql: '(j.requested_by=? OR a.driver_id=?)', p: [user.id, user.driver_id || -1] };
  throw new AppError(403, 'No access to maintenance');
}

function billState(j) {
  if (!j.contractor_id || j.cost_h == null) return null;
  if (j.request_status === 'PAID') return 'PAID';
  if (j.request_status) return 'IN_REQUEST';
  if (j.matched_at) return 'MATCHED';
  if (!j.invoice_no || !['DONE', 'CLOSED'].includes(j.status)) return 'INCOMPLETE';
  return 'TO_CHECK';
}
// A contractor bill that accounts have checked, or that is in a payment request (or paid), holds the job as it is.
function billLock(j) {
  if (j.request_status === 'PAID') return `This job's bill has been paid (payment request ${j.request_number})`;
  if (j.request_status) return `This job's bill is in payment request ${j.request_number}`;
  if (j.matched_at) return 'Accounts have checked this job\'s bill';
  return null;
}
const lockedMsg = (j, what) => `${billLock(j)}, so the job cannot be ${what}${j.request_status ? '' : '. Ask accounts to remove the check first'}`;
const decorate = (j, t = today()) => {
  j.category_label = CAT.get(j.category) || j.category;
  j.overdue = !!(j.due_date && j.due_date < t && ['OPEN', 'ASSIGNED', 'IN_PROGRESS'].includes(j.status));
  j.bill_state = billState(j);
  return j;
};
// Costs and contractor bills are for the supervisor, accounts, CFO and administrator only. Branches, drivers,
// managers and technicians get the job without them (applied to what leaves getJob / listJobs).
const BILL_FIELDS = ['paid_how', 'receipts', 'receipts_h', 'parts_h', 'cost_h', 'invoice_no', 'matched_at', 'matched_by', 'matched_by_name', 'request_number', 'request_status', 'request_id', 'bill_state'];
const BILL_ACTIONS = ['MAINT_PAID_HOW', 'MAINT_COST', 'MAINT_BILL_CHECKED', 'MAINT_BILL_UNCHECKED'];
const seesBills = (u) => [SUP, ACC, CFO, 'ADMIN'].includes(u.role);
const hideBills = (j, user) => { if (!seesBills(user)) { for (const f of BILL_FIELDS) delete j[f]; for (const p of j.parts || []) delete p.unit_cost_h; } return j; };

// ───────────────────────── reference data ─────────────────────────
function assetsFor(db, user) {
  const rows = db.prepare(`SELECT a.*, b.branch_name, d.name AS driver_name FROM maint_assets a
    LEFT JOIN branches b ON b.id=a.branch_id LEFT JOIN drivers d ON d.id=a.driver_id
    WHERE a.active=1 ORDER BY a.kind DESC, a.name`).all();
  if (canSeeAll(user) || user.role === TECH || user.role === GRO) return rows;
  if (user.role === 'BRANCH') return rows.filter((a) => a.location_type === 'BRANCH' && a.branch_id === user.branch_id);
  if (user.role === 'WAREHOUSE_MANAGER') return rows.filter((a) => a.kind === 'VEHICLE' || a.location_type === (whOf(user) === 2 ? 'FACTORY' : 'WAREHOUSE'));
  if (user.role === 'DRIVER') return rows.filter((a) => a.kind === 'VEHICLE').sort((x, y) => (y.driver_id === user.driver_id) - (x.driver_id === user.driver_id));
  return [];
}

function meta(db, user) {
  const out = { categories: CATEGORIES.map(([code, label]) => ({ code, label })), priorities: PRIORITIES, doc_types: DOC_TYPES, assets: assetsFor(db, user),
    asset_types: A.TYPES.map(([code, label]) => ({ code, label })) };
  if (canSeeAll(user)) {
    out.branches = db.prepare('SELECT id, branch_name FROM branches WHERE active=1 ORDER BY branch_name').all();
    out.technicians = db.prepare(`SELECT id, name, email, active FROM users WHERE role='TECHNICIAN' ORDER BY active DESC, name`).all();
    out.contractors = db.prepare('SELECT id, supplier_name, phone, active FROM suppliers ORDER BY active DESC, supplier_name').all();
  }
  return out;
}

// Location: requesters are pinned to their own place; the supervisor chooses.
// keep: the vehicle or equipment a schedule or document already has. It stays allowed after it is retired, so the record can still be changed or switched off.
function resolveLocation(db, user, body, keep = null) {
  let asset = null;
  if (body.asset_id) {
    asset = db.prepare('SELECT * FROM maint_assets WHERE id=?').get(id(body.asset_id, 'asset'));
    if (!asset || (!asset.active && asset.id !== keep)) throw bad('Unknown vehicle / equipment');
    if (!docKeeper(user) && !assetsFor(db, user).some((a) => a.id === asset.id)) throw bad('You cannot report on that vehicle / equipment');
  }
  let loc, branchId = null;
  if (user.role === 'BRANCH') { loc = 'BRANCH'; branchId = user.branch_id; }
  else if (user.role === 'WAREHOUSE_MANAGER') {
    if (asset && asset.kind === 'VEHICLE') { loc = asset.location_type; branchId = asset.branch_id; }
    else loc = whOf(user) === 2 ? 'FACTORY' : 'WAREHOUSE';
  } else if (user.role === 'DRIVER') {
    if (!asset) throw bad('Choose the vehicle');
    loc = asset.location_type; branchId = asset.branch_id;
  } else {
    loc = body.location_type || asset?.location_type;
    if (!LOCS.includes(loc)) throw bad('Choose where the work is');
    if (loc === 'BRANCH') {
      branchId = body.branch_id ? id(body.branch_id, 'branch') : asset?.branch_id;
      if (!branchId || !db.prepare('SELECT 1 FROM branches WHERE id=?').get(branchId)) throw bad('Choose the branch');
    }
  }
  return { location_type: loc, branch_id: loc === 'BRANCH' ? branchId : null, asset_id: asset?.id ?? null };
}

function contractorId(db, user, { contractor_id, contractor_name }) {
  if (contractor_id) {
    const cid = id(contractor_id, 'contractor');
    if (!db.prepare('SELECT 1 FROM suppliers WHERE id=?').get(cid)) throw bad('Unknown contractor');
    return cid;
  }
  const n = str(contractor_name, 120);
  if (!n) return null;
  const ex = db.prepare('SELECT id FROM suppliers WHERE supplier_name=?').get(n);
  if (ex) return ex.id;
  const cid = Number(db.prepare('INSERT INTO suppliers (supplier_name) VALUES (?)').run(n).lastInsertRowid);
  audit(db, user, 'SUPPLIER_ADDED', 'supplier', cid, `Contractor ${n} added from maintenance`);
  return cid;
}
function techId(db, v) {
  if (!v) return null;
  const t = db.prepare("SELECT id FROM users WHERE id=? AND role='TECHNICIAN' AND active=1").get(id(v, 'technician'));
  if (!t) throw bad('Unknown technician');
  return t.id;
}

function nextNumber(db) {
  const y = today().slice(0, 4);
  const last = db.prepare('SELECT number FROM maint_jobs WHERE number LIKE ? ORDER BY id DESC LIMIT 1').get(`MJ-${y}-%`);
  return `MJ-${y}-${String(last ? Number(last.number.split('-')[2]) + 1 : 1).padStart(4, '0')}`;
}
const note = (db, user, jobId, text) => db.prepare('INSERT INTO maint_job_notes (job_id, user_id, at, note) VALUES (?,?,?,?)').run(jobId, user?.id ?? null, now(), String(text).slice(0, 1000));

// ───────────────────────── notifications ─────────────────────────
// Job notifications carry the job number and its short title (what the requester typed) — never a cost.
const N = () => require('./notify');
const MM = () => require('./maintmedia');
const sups = (db) => N().roleUsers(db, SUP);
// Roles that open maintenance jobs on the website. Anyone else (an employee who reported a problem by scanning an
// equipment label) is sent to the equipment's own page instead, where their report and its progress show.
const JOB_PAGE_ROLES = new Set(['BRANCH', 'WAREHOUSE_MANAGER', 'DRIVER', SUP, TECH, ACC, CFO, 'ADMIN']);
function tellJob(db, user, to, kind, title, body, jobId) {
  const ids = [...new Set(to.filter(Boolean).map(Number))];
  if (!ids.length) return;
  const roles = new Map(db.prepare(`SELECT id, role FROM users WHERE id IN (${IN(ids)})`).all(...ids).map((u) => [u.id, u.role]));
  const own = ids.filter((u) => JOB_PAGE_ROLES.has(roles.get(u)));
  const others = ids.filter((u) => !JOB_PAGE_ROLES.has(roles.get(u)));
  if (own.length) N().notify(db, own, { kind, title, body, link: `#/maintenance/${jobId}` }, user);
  if (others.length) {
    const a = db.prepare('SELECT asset_id FROM maint_jobs WHERE id=?').get(jobId)?.asset_id;
    N().notify(db, others, { kind, title, body, link: a ? `#/assets/${a}` : null }, user);
  }
}
// A contractor bill is ready for accounts once the work is finished and the cost and invoice number are in.
/** The place a job's cost is booked at (branch or warehouse). */
const bookLoc = (j) => (j.location_type === 'BRANCH' ? { b: j.branch_id } : j.location_type === 'WAREHOUSE' ? { w: 1 } : j.location_type === 'FACTORY' ? { w: 2 } : {});
const RECEIPT_SELECT = `SELECT m.id, m.code, m.move_date, m.description, m.receipt_no, m.amount_h, m.vat_h, m.amount_h - m.vat_h AS net_h, m.maint_job_id, b.name AS box_name
  FROM pc_moves m JOIN pc_boxes b ON b.id=m.box_id LEFT JOIN gl_accounts a ON a.id=m.account_id WHERE m.kind='EXPENSE' AND m.status='POSTED' AND (a.id IS NULL OR a.type<>'ASSET')`;
const jobReceipts = (db, jid) => db.prepare(`${RECEIPT_SELECT} AND m.maint_job_id=? ORDER BY m.move_date, m.id`).all(jid);
const billRow = (db, jid) => db.prepare('SELECT id, number, status, contractor_id, cost_h, invoice_no, matched_at FROM maint_jobs WHERE id=?').get(jid);
const billReady = (r) => !!(r && r.contractor_id && r.cost_h != null && r.invoice_no && ['DONE', 'CLOSED'].includes(r.status) && !r.matched_at);
function tellBillReady(db, user, jid, wasReady) {
  const r = billRow(db, jid);
  if (wasReady || !billReady(r)) return;
  N().notify(db, N().roleUsers(db, ACC), { kind: 'REQUEST', title: `Contractor bill ready to check: ${r.number}`, body: 'Open Maintenance Bills to check it against the invoice.', link: '#/maint-bills' }, user);
}

// ───────────────────────── jobs ─────────────────────────
function insertJob(db, user, f) {
  const number = nextNumber(db);
  const assigned = f.tech_id || f.contractor_id;
  const jid = Number(db.prepare(`INSERT INTO maint_jobs (number, kind, category, priority, title, description, location_type, branch_id, asset_id,
      schedule_id, document_id, status, requested_by, requested_at, due_date, tech_id, contractor_id, assigned_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(number, f.kind, f.category, f.priority, f.title, f.description, f.location_type, f.branch_id,
    f.asset_id, f.schedule_id ?? null, f.document_id ?? null, assigned ? 'ASSIGNED' : 'OPEN', f.requested_by, now(), f.due_date,
    f.tech_id, f.contractor_id, assigned ? now() : null).lastInsertRowid);
  audit(db, user, f.kind === 'MANDATORY' ? 'MAINT_SCHEDULED' : 'MAINT_REQUESTED', 'maint_job', jid, `${number} ${f.kind === 'MANDATORY' ? 'mandatory job' : 'request'}: ${f.title}`);
  return jid;
}

// A voice note can stand in for the typed description, for staff who cannot type it (they speak, the supervisor
// listens). Recorded in the browser: WebM or Ogg (Chrome, Android, Firefox) or MP4 (iPhone), at most 2 minutes.
const VOICE_MAX_BYTES = 2_000_000;
const VOICE_TITLE = 'Voice note';
function readVoice(v) {
  if (!v) return null;
  const buf = Buffer.from(String(v).replace(/^data:[^,]*,/, ''), 'base64');
  if (!buf.length) return null;
  if (buf.length > VOICE_MAX_BYTES) throw new AppError(413, 'The voice note is too long: keep it under 2 minutes');
  const at = (i, hex) => buf.length > i + hex.length / 2 && buf.subarray(i, i + hex.length / 2).equals(Buffer.from(hex, 'hex'));
  if (at(0, '1a45dfa3')) return { buf, mime: 'audio/webm', ext: 'webm' };
  if (at(0, '4f676753')) return { buf, mime: 'audio/ogg', ext: 'ogg' };
  if (at(4, '66747970')) return { buf, mime: 'audio/mp4', ext: 'm4a' };
  throw bad('That is not a voice note');
}
function saveVoice(db, jid, voice, seconds) {
  if (!voice) return;
  const name = `voice-${jid}-${require('node:crypto').randomBytes(8).toString('hex')}.${voice.ext}`;
  require('./filestore').putFile(db, name, voice.buf);
  const s = Math.round(Number(seconds));
  db.prepare('UPDATE maint_jobs SET voice_file=?, voice_mime=?, voice_seconds=? WHERE id=?').run(name, voice.mime, s > 0 && s < 600 ? s : null, jid);
}
// the problem in words, or "Voice note" when it was only spoken
function titleOf(body, voice) {
  const t = str(body.title, 150);
  if (t) return t;
  if (voice) return VOICE_TITLE;
  throw bad('Describe the problem in a few words, or record a voice note');
}
function getVoice(db, user, jobId) {
  const j = loadJob(db, user, jobId);
  if (!j.voice_file) throw notFound('No voice note on this job');
  const f = require('./filestore').readFile(db, j.voice_file);
  if (!f) throw notFound('The voice note is missing');
  return { ...f, mime: j.voice_mime || 'audio/webm' };
}

function createJob(db, user, body) {
  scope(user);
  if (user.role === TECH) throw new AppError(403, 'Technicians cannot open jobs — ask the supervisor');
  if ([ACC, CFO].includes(user.role)) throw new AppError(403, 'Accounts cannot open maintenance jobs');
  const category = String(body.category || '');
  if (!CAT.has(category)) throw bad('Choose a category');
  const priority = PRIORITIES.includes(body.priority) ? body.priority : 'NORMAL';
  const voice = readVoice(body.voice);
  const title = titleOf(body, voice);
  const kind = isSup(user) && body.kind === 'MANDATORY' ? 'MANDATORY' : 'REQUEST';
  return db.tx(() => {
    const loc = resolveLocation(db, user, body);
    const f = { kind, category, priority, title, description: str(body.description, 2000), ...loc, requested_by: user.id,
      due_date: body.due_date ? reqDate(body.due_date, 'due date') : null, tech_id: null, contractor_id: null };
    if (isSup(user)) { f.tech_id = techId(db, body.tech_id); f.contractor_id = contractorId(db, user, body); }
    if (body.document_id && isSup(user)) f.document_id = id(body.document_id, 'document');
    const jid = insertJob(db, user, f);
    saveVoice(db, jid, voice, body.voice_seconds);
    const number = db.prepare('SELECT number FROM maint_jobs WHERE id=?').get(jid).number;
    if (body.asset_down && f.asset_id) A.jobEvent(db, user, { id: jid, number, asset_id: f.asset_id }, 'DOWN');   // reported as stopped working
    if (kind === 'REQUEST' && !isSup(user)) tellJob(db, user, sups(db), 'REQUEST', `New maintenance request ${number}: ${title}`, `From ${user.name}`, jid);
    if (f.tech_id) tellJob(db, user, [f.tech_id], 'REQUEST', `Job assigned to you: ${number}: ${title}`, null, jid);
    return getJob(db, user, jid);
  });
}

// A problem reported from an equipment label (QR) by anyone who signs in, an employee's own login included: the
// label proves they stand next to it, so the request is made where the register keeps it. The supervisor gets it
// like any other request.
function reportScanned(db, user, asset, body) {
  if (asset.status === 'RETIRED' || !asset.active) throw bad('This has been retired and is no longer looked after');
  const voice = readVoice(body.voice);
  const title = titleOf(body, voice);
  return db.tx(() => {
    const f = { kind: 'REQUEST', category: asset.kind === 'VEHICLE' ? 'VEHICLE' : 'HARDWARE', priority: body.asset_down ? 'HIGH' : 'NORMAL', title,
      description: str(body.description, 2000), location_type: asset.location_type, branch_id: asset.location_type === 'BRANCH' ? asset.branch_id : null,
      asset_id: asset.id, requested_by: user.id, due_date: null, tech_id: null, contractor_id: null };
    const jid = insertJob(db, user, f);
    saveVoice(db, jid, voice, body.voice_seconds);
    const number = db.prepare('SELECT number FROM maint_jobs WHERE id=?').get(jid).number;
    if (body.asset_down) A.jobEvent(db, user, { id: jid, number, asset_id: asset.id }, 'DOWN');
    tellJob(db, user, sups(db), 'REQUEST', `New maintenance request ${number}: ${title}`, `From ${user.name} (scanned the label of ${asset.code || asset.name})`, jid);
    return { id: jid, number };
  });
}

function listJobs(db, user, q = {}) {
  const sc = scope(user);
  if (isSup(user)) generateDue(db);
  const where = [sc.sql]; const p = [...sc.p];
  if (q.status) { const st = String(q.status).split(','); where.push(`j.status IN (${IN(st)})`); p.push(...st); }
  if (q.category) { where.push('j.category=?'); p.push(q.category); }
  if (q.kind) { where.push('j.kind=?'); p.push(q.kind); }
  if (q.location) {
    const [t, bid] = String(q.location).split(':');
    where.push('j.location_type=?'); p.push(t);
    if (bid) { where.push('j.branch_id=?'); p.push(Number(bid)); }
  }
  if (q.tech_id) { where.push('j.tech_id=?'); p.push(Number(q.tech_id)); }
  if (q.asset_id) { where.push('j.asset_id=?'); p.push(Number(q.asset_id)); }
  if (q.q) { where.push('(j.title LIKE ? OR j.number LIKE ? OR j.description LIKE ?)'); const s = `%${String(q.q).slice(0, 60)}%`; p.push(s, s, s); }
  if (q.overdue === '1') { where.push("j.due_date < ? AND j.status IN ('OPEN','ASSIGNED','IN_PROGRESS')"); p.push(today()); }
  if (q.from) { where.push(`${riyadhDate('j.requested_at')} >= ?`); p.push(reqDate(q.from, 'from')); }
  if (q.to) { where.push(`${riyadhDate('j.requested_at')} <= ?`); p.push(reqDate(q.to, 'to')); }
  const order = user.role === TECH || q.sort === 'work'
    ? `CASE j.status WHEN 'IN_PROGRESS' THEN 0 WHEN 'ASSIGNED' THEN 1 WHEN 'OPEN' THEN 2 WHEN 'DONE' THEN 3 ELSE 4 END,
       CASE j.priority WHEN 'URGENT' THEN 0 WHEN 'HIGH' THEN 1 WHEN 'NORMAL' THEN 2 ELSE 3 END, COALESCE(j.due_date,'9999'), j.id`
    : 'j.id DESC';
  const t = today();
  return db.prepare(`${JOB_SELECT} WHERE ${where.join(' AND ')} ORDER BY ${order} LIMIT 500`).all(...p).map((j) => hideBills(decorate(j, t), user));
}

function loadJob(db, user, jobId) {
  const sc = scope(user);
  const j = db.prepare(`${JOB_SELECT} WHERE j.id=? AND ${sc.sql}`).get(id(jobId), ...sc.p);
  if (!j) throw notFound('Job not found');
  return decorate(j);
}

function getJob(db, user, jobId) {
  const j = loadJob(db, user, jobId);
  j.notes = db.prepare(`SELECT n.at, n.note, u.name AS user_name, u.role AS user_role FROM maint_job_notes n LEFT JOIN users u ON u.id=n.user_id WHERE n.job_id=? ORDER BY n.id`).all(j.id);
  j.history = db.prepare(`SELECT a.at, a.summary, u.name AS user_name FROM audit_log a LEFT JOIN users u ON u.id=a.user_id
    WHERE a.entity='maint_job' AND a.entity_id=?${seesBills(user) ? '' : ` AND a.action NOT IN (${IN(BILL_ACTIONS)})`} ORDER BY a.id`).all(j.id, ...(seesBills(user) ? [] : BILL_ACTIONS));
  if (j.document_id) j.document = db.prepare('SELECT id, doc_type, title, reference_no, expires_on FROM maint_documents WHERE id=?').get(j.document_id);
  j.media = MM().listFor(db, user, j);
  j.parts = jobParts(db, j.id);
  j.parts_h = j.parts.reduce((a, p) => a + p.quantity * (p.unit_cost_h || 0), 0);
  j.receipts = jobReceipts(db, j.id);
  j.receipts_h = j.receipts.reduce((a, r) => a + r.net_h, 0);
  const sup = isSup(user);
  const mineTech = user.role === TECH && j.tech_id === user.id;
  const locked = !!billLock(j);
  j.can = {
    edit: sup && OPEN_STATES.includes(j.status),
    start: (sup || mineTech) && j.status === 'ASSIGNED',
    finish: (sup || mineTech) && ['ASSIGNED', 'IN_PROGRESS'].includes(j.status),
    close: sup && j.status === 'DONE',
    send_back: sup && j.status === 'DONE' && !locked,
    reject: sup && ['OPEN', 'ASSIGNED'].includes(j.status),
    cancel: !locked && ((sup && ['OPEN', 'ASSIGNED', 'IN_PROGRESS'].includes(j.status)) || (j.requested_by === user.id && j.status === 'OPEN')),
    note: !['REJECTED', 'CANCELLED'].includes(j.status) && ![ACC, CFO].includes(user.role),
    media: MM().canAdd(user, j),
    parts: sup && ['ASSIGNED', 'IN_PROGRESS', 'DONE'].includes(j.status),
    cost: (sup || user.role === ACC) && !['REJECTED', 'CANCELLED'].includes(j.status) && !locked,
    paid: user.role === ACC && !j.contractor_id && j.cost_h != null && !['REJECTED', 'CANCELLED'].includes(j.status),
    check: user.role === ACC && !!j.contractor_id && j.cost_h != null && ['DONE', 'CLOSED'].includes(j.status) && !j.request_status,
  };
  return hideBills(j, user);
}

function transition(db, user, jobId, from, to, fields, action, summary, noteText) {
  return db.tx(() => {
    const j = loadJob(db, user, jobId);
    if (!from.includes(j.status)) throw conflict(`This job is ${j.status.toLowerCase().replace('_', ' ')}`);
    const keys = Object.keys(fields);
    db.prepare(`UPDATE maint_jobs SET status=?${keys.map((k) => `, ${k}=?`).join('')} WHERE id=?`).run(to, ...keys.map((k) => fields[k]), j.id);
    if (noteText) note(db, user, j.id, noteText);
    audit(db, user, action, 'maint_job', j.id, `${j.number} ${summary}`);
    return j;
  });
}

function updateJob(db, user, jobId, body) {
  supOnly(user);
  return db.tx(() => {
    const j = loadJob(db, user, jobId);
    if (!OPEN_STATES.includes(j.status)) throw conflict('This job is finished');
    const set = {}; const changes = [];
    if (body.priority !== undefined) { if (!PRIORITIES.includes(body.priority)) throw bad('Invalid priority'); if (body.priority !== j.priority) { set.priority = body.priority; changes.push(`priority ${j.priority}→${body.priority}`); } }
    if (body.category !== undefined) { if (!CAT.has(body.category)) throw bad('Invalid category'); if (body.category !== j.category) { set.category = body.category; changes.push(`category → ${CAT.get(body.category)}`); } }
    if (body.title !== undefined) { const t = str(body.title, 150); if (!t) throw bad('Title is required'); if (t !== j.title) set.title = t; }
    if (body.description !== undefined) set.description = str(body.description, 2000);
    if (body.due_date !== undefined) { const d = body.due_date ? reqDate(body.due_date, 'due date') : null; if (d !== j.due_date) { set.due_date = d; changes.push(`due ${d || 'none'}`); } }
    if (body.tech_id !== undefined) { const t = techId(db, body.tech_id); if (t !== j.tech_id) { set.tech_id = t; changes.push(`technician → ${t ? db.prepare('SELECT name FROM users WHERE id=?').get(t).name : 'none'}`); } }
    if (body.contractor_id !== undefined || body.contractor_name !== undefined) {
      const c = contractorId(db, user, body);
      if (c !== j.contractor_id) {
        if (j.request_status || j.matched_at) throw conflict('The contractor bill is already checked / requested — cannot change the contractor');
        if (c && jobReceipts(db, j.id).length) throw conflict('Petty cash receipts are linked to this job. Ask accounts to remove them first.');
        set.contractor_id = c; changes.push(`contractor → ${c ? db.prepare('SELECT supplier_name n FROM suppliers WHERE id=?').get(c).n : 'none'}`);
      }
    }
    const tech = 'tech_id' in set ? set.tech_id : j.tech_id;
    const con = 'contractor_id' in set ? set.contractor_id : j.contractor_id;
    if (j.status === 'OPEN' && (tech || con)) { set.status = 'ASSIGNED'; set.assigned_at = now(); }
    if (j.status === 'ASSIGNED' && !tech && !con) { set.status = 'OPEN'; set.assigned_at = null; }
    const keys = Object.keys(set);
    if (keys.length) db.prepare(`UPDATE maint_jobs SET ${keys.map((k) => `${k}=?`).join(', ')} WHERE id=?`).run(...keys.map((k) => set[k]), j.id);
    if (changes.length) audit(db, user, set.status === 'ASSIGNED' ? 'MAINT_ASSIGNED' : 'MAINT_UPDATED', 'maint_job', j.id, `${j.number}: ${changes.join(', ')}`);
    if (set.tech_id) tellJob(db, user, [set.tech_id], 'REQUEST', `Job assigned to you: ${j.number}: ${set.title || j.title}`, null, j.id);
    return getJob(db, user, j.id);
  });
}

function addNote(db, user, jobId, { note: text }) {
  const t = str(text, 1000);
  if (!t) throw bad('Write a note');
  const j = getJob(db, user, jobId);
  if (!j.can.note) throw conflict('Notes cannot be added to this job');
  note(db, user, j.id, t);
  return getJob(db, user, j.id);
}

const startJob = (db, user, jobId) => {
  const j = getJob(db, user, jobId);
  if (!j.can.start) throw new AppError(403, 'You cannot start this job');
  db.tx(() => {
    transition(db, user, j.id, ['ASSIGNED'], 'IN_PROGRESS', { started_at: now() }, 'MAINT_STARTED', 'work started');
    A.jobEvent(db, user, j, 'START');
  });
  return getJob(db, user, j.id);
};

function finishJob(db, user, jobId, { work_note }) {
  return db.tx(() => {
    const j = getJob(db, user, jobId);
    if (!j.can.finish) throw new AppError(403, 'You cannot finish this job');
    const w = str(work_note, 1000);
    if (!w) throw bad('Write what was done');
    const was = billReady(billRow(db, j.id));
    transition(db, user, j.id, ['ASSIGNED', 'IN_PROGRESS'], 'DONE', { done_at: now(), done_by: user.id, work_note: w, started_at: j.started_at || now() }, 'MAINT_DONE', 'work done', `Work done: ${w}`);
    tellJob(db, user, sups(db), 'REQUEST', `Work done, waiting for your check: ${j.number}: ${j.title}`, null, j.id);
    // the place that reported it hears now, not only when the supervisor closes the request
    tellJob(db, user, [j.requested_by], 'REQUEST_UPDATE', `Work done on your request ${j.number}: ${j.title}`, 'The supervisor checks the work and closes the request.', j.id);
    tellBillReady(db, user, j.id, was);
    return getJob(db, user, j.id);
  });
}

function closeJob(db, user, jobId, { note: text, new_expires_on, new_reference_no }) {
  supOnly(user);
  return db.tx(() => {
    const j = loadJob(db, user, jobId);
    if (j.document_id && new_expires_on) renewDocument(db, user, j.document_id, { expires_on: new_expires_on, reference_no: new_reference_no, note: `Renewed by ${j.number}` });
    const was = billReady(billRow(db, j.id));
    transition(db, user, j.id, ['DONE'], 'CLOSED', { closed_at: now(), closed_by: user.id }, 'MAINT_CLOSED', 'checked and closed', str(text, 500) && `Closed: ${str(text, 500)}`);
    A.jobEvent(db, user, j, 'CLOSED');
    if (j.kind === 'REQUEST') tellJob(db, user, [j.requested_by], 'REQUEST_DONE', `Your maintenance request is done: ${j.number}: ${j.title}`, null, j.id);
    tellBillReady(db, user, j.id, was);
    return getJob(db, user, j.id);
  });
}
function sendBack(db, user, jobId, { reason }) {
  supOnly(user);
  const r = str(reason, 500);
  if (!r) throw bad('Say what still needs doing');
  return db.tx(() => {
    const j = loadJob(db, user, jobId);
    if (billLock(j)) throw conflict(lockedMsg(j, 'sent back'));
    transition(db, user, jobId, ['DONE'], 'IN_PROGRESS', { done_at: null, done_by: null }, 'MAINT_SENT_BACK', `sent back: ${r}`, `Sent back: ${r}`);
    if (j.tech_id) tellJob(db, user, [j.tech_id], 'REQUEST', `Sent back to you: ${j.number}: ${j.title}`, r, j.id);
    return getJob(db, user, jobId);
  });
}
function rejectJob(db, user, jobId, { reason }) {
  supOnly(user);
  const r = str(reason, 500);
  if (!r) throw bad('A reason is required');
  return db.tx(() => {
    const j = transition(db, user, jobId, ['OPEN', 'ASSIGNED'], 'REJECTED', { reject_reason: r, closed_at: now(), closed_by: user.id }, 'MAINT_REJECTED', `rejected: ${r}`);
    A.jobEvent(db, user, j, 'DROPPED');
    tellJob(db, user, [j.requested_by, j.tech_id], 'REQUEST_UPDATE', `Maintenance request rejected: ${j.number}: ${j.title}`, r, j.id);
    return getJob(db, user, jobId);
  });
}
function cancelJob(db, user, jobId, { reason } = {}) {
  const j = getJob(db, user, jobId);
  if (isSup(user) && billLock(j)) throw conflict(lockedMsg(j, 'cancelled'));
  if (!j.can.cancel) throw new AppError(403, 'You cannot cancel this job');
  return db.tx(() => {
    transition(db, user, j.id, ['OPEN', 'ASSIGNED', 'IN_PROGRESS'], 'CANCELLED', { closed_at: now(), closed_by: user.id }, 'MAINT_CANCELLED', `cancelled${str(reason, 300) ? `: ${str(reason, 300)}` : ''}`);
    A.jobEvent(db, user, j, 'DROPPED');
    tellJob(db, user, [j.requested_by, j.tech_id, ...(isSup(user) ? [] : sups(db))], 'REQUEST_UPDATE', `Maintenance job cancelled: ${j.number}: ${j.title}`, str(reason, 300), j.id);
    return getJob(db, user, j.id);
  });
}

function setJobCost(db, user, jobId, { cost, invoice_no }) {
  if (![SUP, ACC].includes(user.role)) throw new AppError(403, 'Only the supervisor or accounts can enter costs');
  return db.tx(() => {
    const j = getJob(db, user, jobId);
    if (!j.can.cost) throw conflict(j.request_status ? `This bill is in payment request ${j.request_number}` : j.matched_at ? 'Remove the accounts check first' : 'Costs cannot be changed on this job');
    assertOpen(db, (j.done_at ? new Date(Date.parse(j.done_at) + 3 * 3600e3).toISOString() : today()).slice(0, 10));
    const c = cost === undefined ? j.cost_h : money(cost, 'cost');
    const inv = invoice_no === undefined ? j.invoice_no : str(invoice_no, 60);
    if (c === j.cost_h && inv === j.invoice_no) return j;
    const was = billReady(billRow(db, j.id));
    db.prepare('UPDATE maint_jobs SET cost_h=?, invoice_no=? WHERE id=?').run(c, inv, j.id);
    tellBillReady(db, user, j.id, was);
    audit(db, user, 'MAINT_COST', 'maint_job', j.id, `${j.number} cost ${j.cost_h == null ? '—' : (j.cost_h / 100).toFixed(2)}→${c == null ? '—' : (c / 100).toFixed(2)}${inv ? ` (invoice ${inv})` : ''}`);
    return getJob(db, user, j.id);
  });
}

/** Petty cash spending accounts can link to a job of our own staff: what is linked already, and what no job has yet. */
function paidChoices(db, user, jobId) {
  if (user.role !== ACC) throw new AppError(403, 'Only accounts can say how a job was paid');
  const j = getJob(db, user, jobId);
  return db.prepare(`${RECEIPT_SELECT} AND (m.maint_job_id=? OR m.maint_job_id IS NULL) ORDER BY CASE WHEN m.maint_job_id IS NULL THEN 1 ELSE 0 END, m.move_date DESC, m.id DESC LIMIT 200`).all(j.id);
}
/** How the cost of a job with no contractor was paid: OWED (not yet, or from the bank), PETTY (petty cash receipts) or NONE (no money was paid). */
function setJobPaid(db, user, jobId, { how, move_ids }) {
  if (user.role !== ACC) throw new AppError(403, 'Only accounts can say how a job was paid');
  if (!['OWED', 'PETTY', 'NONE'].includes(how)) throw bad('Choose how it was paid');
  return db.tx(() => {
    const j = getJob(db, user, jobId);
    if (j.contractor_id) throw conflict('A contractor bill is paid through a payment request');
    if (!j.can.paid) throw conflict('Enter the cost first');
    const ids = how === 'PETTY' ? [...new Set((Array.isArray(move_ids) ? move_ids : []).map((x) => id(x, 'receipt')))] : [];
    if (how === 'PETTY' && !ids.length) throw bad('Choose the petty cash receipts that paid for this job');
    const rows = ids.map((x) => db.prepare(`${RECEIPT_SELECT} AND m.id=?`).get(x));
    if (rows.some((r) => !r)) throw bad('Petty cash receipt not found');
    const taken = rows.find((r) => r.maint_job_id && r.maint_job_id !== j.id);
    if (taken) throw conflict(`Receipt ${taken.code} already pays for another job`);
    db.prepare('UPDATE pc_moves SET maint_job_id=NULL WHERE maint_job_id=?').run(j.id);
    for (const x of ids) db.prepare('UPDATE pc_moves SET maint_job_id=? WHERE id=?').run(j.id, x);
    db.prepare('UPDATE maint_jobs SET paid_how=? WHERE id=?').run(how === 'OWED' ? null : how, j.id);
    audit(db, user, 'MAINT_PAID_HOW', 'maint_job', j.id, `${j.number} ${how === 'PETTY' ? `paid from petty cash: ${rows.map((r) => r.code).join(', ')}` : how === 'NONE' ? 'no money was paid for this cost' : 'still to be paid, or paid from the bank'}`);
    return getJob(db, user, j.id);
  });
}

function checkJobBill(db, user, jobId, { matched }) {
  if (user.role !== ACC) throw new AppError(403, 'Only the accountant can do this');
  return db.tx(() => {
    const j = getJob(db, user, jobId);
    if (j.request_status) throw conflict(`This bill is in payment request ${j.request_number}`);
    if (matched) {
      if (!j.contractor_id) throw bad('No contractor on this job');
      if (j.cost_h == null) throw bad('Enter the cost first');
      if (!j.invoice_no) throw bad('Enter the contractor invoice number first');
      if (!['DONE', 'CLOSED'].includes(j.status)) throw bad('The work is not finished yet');
      db.prepare('UPDATE maint_jobs SET matched_at=?, matched_by=? WHERE id=?').run(now(), user.id, j.id);
      audit(db, user, 'MAINT_BILL_CHECKED', 'maint_job', j.id, `${j.number} contractor bill ${j.invoice_no} checked: SAR ${(j.cost_h / 100).toFixed(2)}`);
    } else {
      db.prepare('UPDATE maint_jobs SET matched_at=NULL, matched_by=NULL WHERE id=?').run(j.id);
      audit(db, user, 'MAINT_BILL_UNCHECKED', 'maint_job', j.id, `${j.number} bill check removed`);
    }
    return getJob(db, user, j.id);
  });
}

// ───────────────────────── spare parts from stock ─────────────────────────
// The supervisor takes parts for a job out of a warehouse or the factory. The stock leaves at its cost price on that
// day, and that value is a maintenance cost of the job's location (in the books and in the costs report).
function jobParts(db, jobId) {
  return db.prepare(`SELECT p.id, p.item_id, p.warehouse_id, p.quantity, p.issue_date, p.unit_cost_h, p.issued_at, i.item_code, i.item_name, i.item_name_ar, i.unit,
      w.name AS warehouse_name, u.name AS issued_by_name
    FROM maint_job_parts p JOIN items i ON i.id=p.item_id JOIN warehouses w ON w.id=p.warehouse_id JOIN users u ON u.id=p.issued_by
    WHERE p.job_id=? ORDER BY p.id`).all(jobId);
}
function partItems(db, user) {
  supOnly(user);
  return db.prepare(`SELECT i.id, i.item_code, i.item_name, i.item_name_ar, i.unit, i.warehouse_id, w.name AS warehouse_name FROM items i JOIN warehouses w ON w.id=i.warehouse_id
    WHERE i.active=1 ORDER BY i.warehouse_id, i.sort_order, i.item_code`).all();
}
function issueParts(db, user, jobId, { date, lines }) {
  supOnly(user);
  const d = date ? reqDate(date, 'date') : today();
  if (d > today()) throw bad('The date cannot be in the future');
  const items = S.itemsById(db);
  const clean = new Map();
  for (const l of S.arr(lines)) {
    const q = Number(l.quantity);
    if (!q) continue;
    if (!Number.isInteger(q) || q < 0 || q > 1e6) throw bad('Quantities must be whole numbers above zero');
    const itemId = id(l.item_id, 'item');
    const it = items.get(itemId);
    if (!it || !it.active) throw bad('Unknown or inactive item');
    if (clean.has(itemId)) throw bad('The same item is listed twice — combine it into one line');
    clean.set(itemId, q);
  }
  if (!clean.size) throw bad('Add at least one part with a quantity');
  return db.tx(() => {
    const j = getJob(db, user, jobId);
    if (!['ASSIGNED', 'IN_PROGRESS', 'DONE'].includes(j.status)) throw conflict('Parts can only be added while the job is being worked on');
    assertOpen(db, d);
    const cost = db.prepare('SELECT unit_cost_h FROM item_costs WHERE item_id=? AND effective_from<=? ORDER BY effective_from DESC, id DESC LIMIT 1');
    const ins = db.prepare('INSERT INTO maint_job_parts (job_id, item_id, warehouse_id, quantity, issue_date, unit_cost_h, issued_by, issued_at) VALUES (?,?,?,?,?,?,?,?)');
    let value = 0; const parts = [];
    for (const [itemId, q] of clean) {
      const it = items.get(itemId);
      const c = cost.get(itemId, d)?.unit_cost_h ?? null;
      const pid = Number(ins.run(j.id, itemId, it.warehouse_id, q, d, c, user.id, now()).lastInsertRowid);
      S.post(db, user, { itemId, type: 'STOCK_ADJUSTMENT', delta: -q, refType: 'MAINT_PART', refId: pid, note: `Maintenance ${j.number}` });
      value += q * (c || 0); parts.push(`${it.item_code} ${q}`);
    }
    audit(db, user, 'MAINT_PARTS', 'maint_job', j.id, `${j.number} parts from stock: ${parts.slice(0, 8).join(', ')}${value ? ` — SAR ${(value / 100).toFixed(2)} at cost` : ''}`);
    return getJob(db, user, j.id);
  });
}

// ───────────────────────── schedules (mandatory, repeating) ─────────────────────────
// anchorDay: for months, the day of the month the schedule keeps to (31 → 28 Feb → 31 Mar), so it does not drift.
function addInterval(d, n, unit, anchorDay) {
  const x = new Date(d + 'T00:00:00Z');
  if (unit === 'DAY') x.setUTCDate(x.getUTCDate() + n);
  else if (unit === 'WEEK') x.setUTCDate(x.getUTCDate() + 7 * n);
  else { const day = anchorDay || x.getUTCDate(); x.setUTCDate(1); x.setUTCMonth(x.getUTCMonth() + n); x.setUTCDate(Math.min(day, new Date(Date.UTC(x.getUTCFullYear(), x.getUTCMonth() + 1, 0)).getUTCDate())); }
  return x.toISOString().slice(0, 10);
}
// A schedule saved before the anchor day was kept takes it from its first due date.
function anchorOf(db, s) {
  if (s.anchor_day) return s.anchor_day;
  const first = db.prepare('SELECT due_date FROM maint_jobs WHERE schedule_id=? AND due_date IS NOT NULL ORDER BY id LIMIT 1').get(s.id)?.due_date || s.next_due;
  return Number(first.slice(8, 10));
}

// Creates the next job for every schedule that is due (one open job per schedule at a time).
// A schedule of a retired vehicle or piece of equipment makes no jobs (it goes on if the asset comes back into use).
// A schedule that fell behind gets one job for the date it was due; the next due date then moves on to today or later.
function generateDue(db) {
  const t = today();
  let created = 0;
  const due = db.prepare('SELECT * FROM maint_schedules WHERE active=1 AND date(next_due, \'-\' || lead_days || \' days\') <= ? AND NOT EXISTS (SELECT 1 FROM maint_assets a WHERE a.id=maint_schedules.asset_id AND a.active=0)').all(t);
  if (!due.length) return 0;
  db.tx(() => {
    for (const s of due) {
      if (db.prepare(`SELECT 1 FROM maint_jobs WHERE schedule_id=? AND status IN (${IN(OPEN_STATES)})`).get(s.id, ...OPEN_STATES)) continue;
      const anchor = anchorOf(db, s);
      const creator = { id: s.created_by };
      insertJob(db, creator, { kind: 'MANDATORY', category: s.category, priority: s.priority, title: s.title, description: s.details,
        location_type: s.location_type, branch_id: s.branch_id, asset_id: s.asset_id, schedule_id: s.id, due_date: s.next_due,
        requested_by: s.created_by, tech_id: s.tech_id, contractor_id: s.contractor_id });
      let next = addInterval(s.next_due, s.every_n, s.every_unit, anchor);
      while (next < t) next = addInterval(next, s.every_n, s.every_unit, anchor);
      db.prepare('UPDATE maint_schedules SET next_due=?, anchor_day=? WHERE id=?').run(next, anchor, s.id);
      created++;
    }
  });
  return created;
}

function listSchedules(db, user) {
  if (!canSeeAll(user)) throw new AppError(403, 'Supervisor only');
  return db.prepare(`SELECT s.*, ${LOC_NAME.replace(/j\./g, 's.')} AS location_name, a.name AS asset_name, CASE WHEN a.active=0 THEN 1 ELSE 0 END AS asset_retired, ut.name AS tech_name, sp.supplier_name AS contractor_name,
      (SELECT COUNT(*) FROM maint_jobs j WHERE j.schedule_id=s.id) AS jobs,
      (SELECT j.id FROM maint_jobs j WHERE j.schedule_id=s.id AND j.status IN (${IN(OPEN_STATES)}) ORDER BY j.id DESC LIMIT 1) AS open_job_id,
      (SELECT MAX(j.closed_at) FROM maint_jobs j WHERE j.schedule_id=s.id AND j.status='CLOSED') AS last_done
    FROM maint_schedules s LEFT JOIN branches b ON b.id=s.branch_id LEFT JOIN maint_assets a ON a.id=s.asset_id
    LEFT JOIN users ut ON ut.id=s.tech_id LEFT JOIN suppliers sp ON sp.id=s.contractor_id
    ORDER BY s.active DESC, s.next_due`).all(...OPEN_STATES).map((s) => ({ ...s, category_label: CAT.get(s.category) || s.category }));
}

function saveSchedule(db, user, scheduleId, body) {
  supOnly(user);
  return db.tx(() => {
    const cur = scheduleId ? db.prepare('SELECT * FROM maint_schedules WHERE id=?').get(id(scheduleId)) : null;
    if (scheduleId && !cur) throw notFound('Schedule not found');
    const v = { ...(cur || {}), ...body };
    const title = str(v.title, 150);
    if (!title) throw bad('Title is required');
    if (!CAT.has(v.category)) throw bad('Choose a category');
    const n = Number(v.every_n);
    if (!Number.isInteger(n) || n < 1 || n > 365) throw bad('Repeat every: 1–365');
    if (!['DAY', 'WEEK', 'MONTH'].includes(v.every_unit)) throw bad('Choose days, weeks or months');
    const lead = Number(v.lead_days ?? 7);
    if (!Number.isInteger(lead) || lead < 0 || lead > 90) throw bad('Create-ahead days: 0–90');
    const loc = resolveLocation(db, user, { location_type: v.location_type, branch_id: v.branch_id, asset_id: v.asset_id }, cur?.asset_id);
    const row = [title, v.category, loc.location_type, loc.branch_id, loc.asset_id, n, v.every_unit, reqDate(v.next_due, 'next due date'), lead,
      PRIORITIES.includes(v.priority) ? v.priority : 'NORMAL', techId(db, v.tech_id), contractorId(db, user, v), str(v.details, 1000), v.active === false || v.active === 0 ? 0 : 1];
    // the day of the month it keeps to: taken from the due date typed in; kept when that date is not changed
    const anchor = cur && row[7] === cur.next_due ? anchorOf(db, cur) : Number(row[7].slice(8, 10));
    let sid = cur?.id;
    if (cur) {
      db.prepare(`UPDATE maint_schedules SET title=?, category=?, location_type=?, branch_id=?, asset_id=?, every_n=?, every_unit=?, next_due=?, lead_days=?,
        priority=?, tech_id=?, contractor_id=?, details=?, active=?, anchor_day=? WHERE id=?`).run(...row, anchor, sid);
    } else {
      sid = Number(db.prepare(`INSERT INTO maint_schedules (title, category, location_type, branch_id, asset_id, every_n, every_unit, next_due, lead_days,
        priority, tech_id, contractor_id, details, active, anchor_day, created_by, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(...row, anchor, user.id, now()).lastInsertRowid);
    }
    audit(db, user, cur ? 'MAINT_SCHEDULE_UPDATED' : 'MAINT_SCHEDULE_ADDED', 'maint_schedule', sid, `Schedule "${title}" every ${n} ${v.every_unit.toLowerCase()}(s), next ${row[7]}${row[13] ? '' : ' (paused)'}`);
    generateDue(db);
    return listSchedules(db, user).find((s) => s.id === sid);
  });
}

// ───────────────────────── documents (licenses, certificates) ─────────────────────────
function docStatus(d, t = today()) {
  if (d.expires_on < t) return 'EXPIRED';
  if (d.expires_on <= addDays(t, d.remind_days)) return 'EXPIRING';
  return 'VALID';
}
function listDocuments(db, user) {
  if (!canSeeAll(user) && user.role !== GRO) throw new AppError(403, 'Supervisor only');
  const t = today();
  return db.prepare(`SELECT d.*, ${LOC_NAME.replace(/j\./g, 'd.')} AS location_name, a.name AS asset_name, a.tag AS asset_tag, u.name AS updated_by_name,
      (SELECT j.id FROM maint_jobs j WHERE j.document_id=d.id AND j.status IN (${IN(OPEN_STATES)}) ORDER BY j.id DESC LIMIT 1) AS open_job_id,
      (SELECT j.number FROM maint_jobs j WHERE j.document_id=d.id AND j.status IN (${IN(OPEN_STATES)}) ORDER BY j.id DESC LIMIT 1) AS open_job_number
    FROM maint_documents d LEFT JOIN branches b ON b.id=d.branch_id LEFT JOIN maint_assets a ON a.id=d.asset_id LEFT JOIN users u ON u.id=d.updated_by
    ORDER BY d.active DESC, d.expires_on`).all(...OPEN_STATES, ...OPEN_STATES)
    .map((d) => ({ ...d, status: d.active ? docStatus(d, t) : 'INACTIVE', days_left: Math.round((Date.parse(d.expires_on) - Date.parse(t)) / 864e5) }));
}

function saveDocument(db, user, docId, body) {
  docOnly(user);
  return db.tx(() => {
    const cur = docId ? db.prepare('SELECT * FROM maint_documents WHERE id=?').get(id(docId)) : null;
    if (docId && !cur) throw notFound('Document not found');
    const v = { ...(cur || {}), ...body };
    const type = str(v.doc_type, 80);
    if (!type) throw bad('Choose the document type');
    const title = str(v.title, 150) || type;
    const loc = resolveLocation(db, user, { location_type: v.location_type, branch_id: v.branch_id, asset_id: v.asset_id }, cur?.asset_id);
    const remind = Number(v.remind_days ?? 30);
    if (!Number.isInteger(remind) || remind < 0 || remind > 365) throw bad('Remind days: 0–365');
    const row = [type, title, str(v.reference_no, 80), loc.location_type, loc.branch_id, loc.asset_id, v.issued_on ? reqDate(v.issued_on, 'issue date') : null,
      reqDate(v.expires_on, 'expiry date'), remind, str(v.notes, 1000), v.active === false || v.active === 0 ? 0 : 1, user.id, now()];
    let did = cur?.id;
    if (cur) {
      db.prepare(`UPDATE maint_documents SET doc_type=?, title=?, reference_no=?, location_type=?, branch_id=?, asset_id=?, issued_on=?, expires_on=?,
        remind_days=?, notes=?, active=?, updated_by=?, updated_at=? WHERE id=?`).run(...row, did);
    } else {
      did = Number(db.prepare(`INSERT INTO maint_documents (doc_type, title, reference_no, location_type, branch_id, asset_id, issued_on, expires_on,
        remind_days, notes, active, updated_by, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(...row).lastInsertRowid);
    }
    audit(db, user, cur ? 'MAINT_DOC_UPDATED' : 'MAINT_DOC_ADDED', 'maint_document', did, `${title} (${type}) expires ${row[7]}`);
    return listDocuments(db, user).find((d) => d.id === did);
  });
}

function renewDocument(db, user, docId, { expires_on, reference_no, issued_on, note: text }) {
  docOnly(user);
  return db.tx(() => {
    const d = db.prepare('SELECT * FROM maint_documents WHERE id=?').get(id(docId));
    if (!d) throw notFound('Document not found');
    const exp = reqDate(expires_on, 'new expiry date');
    if (exp <= d.expires_on) throw bad('The new expiry date must be after the current one');
    const ref = reference_no === undefined || reference_no === '' ? d.reference_no : str(reference_no, 80);
    db.prepare('UPDATE maint_documents SET expires_on=?, reference_no=?, issued_on=?, updated_by=?, updated_at=? WHERE id=?')
      .run(exp, ref, issued_on ? reqDate(issued_on, 'issue date') : today(), user.id, now(), d.id);
    audit(db, user, 'MAINT_DOC_RENEWED', 'maint_document', d.id, `${d.title} renewed: ${d.expires_on} → ${exp}${ref !== d.reference_no ? ` (ref ${ref})` : ''}${str(text, 200) ? ` — ${str(text, 200)}` : ''}`);
    return { ok: true };
  });
}

function renewalJob(db, user, docId, body = {}) {
  supOnly(user);
  return db.tx(() => {
    const d = db.prepare('SELECT * FROM maint_documents WHERE id=?').get(id(docId));
    if (!d) throw notFound('Document not found');
    if (db.prepare(`SELECT 1 FROM maint_jobs WHERE document_id=? AND status IN (${IN(OPEN_STATES)})`).get(d.id, ...OPEN_STATES)) throw conflict('A renewal job is already open for this document');
    const jid = insertJob(db, user, { kind: 'MANDATORY', category: d.asset_id && /vehicle|istimara|fahas/i.test(d.doc_type) ? 'VEHICLE' : 'GOVERNMENT',
      priority: d.expires_on < today() ? 'URGENT' : 'HIGH', title: `Renew ${d.title}`, description: `${d.doc_type}${d.reference_no ? ` · ref ${d.reference_no}` : ''} · expires ${d.expires_on}`,
      location_type: d.location_type, branch_id: d.branch_id, asset_id: d.asset_id, document_id: d.id, requested_by: user.id,
      due_date: d.expires_on < today() ? today() : d.expires_on, tech_id: techId(db, body.tech_id), contractor_id: contractorId(db, user, body) });
    return getJob(db, user, jid);
  });
}

// ───────────────────────── assets & technicians ─────────────────────────
// The equipment register itself is in assets.js; these names stay for the screens and scripts that use them.
function listAssets(db, user) {
  if (!canSeeAll(user)) throw new AppError(403, 'Supervisor only');
  return A.listAssets(db, user);
}
const saveAsset = (db, user, assetId, body) => A.saveAsset(db, user, assetId, body);

function listTechnicians(db, user) {
  if (!canSeeAll(user)) throw new AppError(403, 'Supervisor only');
  return db.prepare(`SELECT u.id, u.name, u.email, u.active,
      (SELECT COUNT(*) FROM maint_jobs j WHERE j.tech_id=u.id AND j.status IN ('ASSIGNED','IN_PROGRESS')) AS open_jobs,
      (SELECT COUNT(*) FROM maint_jobs j WHERE j.tech_id=u.id AND j.status IN ('ASSIGNED','IN_PROGRESS') AND j.due_date < ?) AS overdue,
      (SELECT COUNT(*) FROM maint_jobs j WHERE j.tech_id=u.id AND j.status IN ('DONE','CLOSED') AND j.done_at >= ?) AS done_30d
    FROM users u WHERE u.role='TECHNICIAN' ORDER BY u.active DESC, u.name`).all(today(), new Date(Date.now() - 30 * 864e5).toISOString());
}
function addTechnician(db, user, { name, email, password }) {
  supOnly(user);
  const n = str(name, 80);
  const em = String(email || '').trim().toLowerCase();
  if (!n) throw bad('Name is required');
  if (!em) throw bad('Username is required');
  if (String(password || '').length < require('./accounts').MIN_PASSWORD) throw bad(`Password must be at least ${require('./accounts').MIN_PASSWORD} characters`);
  return db.tx(() => {
    if (db.prepare('SELECT 1 FROM users WHERE email=?').get(em)) throw conflict('That username is already used');
    const { hashPassword } = require('./crypto');
    const uid = Number(db.prepare("INSERT INTO users (name, email, password_hash, role, must_change_password) VALUES (?,?,?,'TECHNICIAN',1)").run(n, em, hashPassword(String(password))).lastInsertRowid);
    audit(db, user, 'TECHNICIAN_ADDED', 'user', uid, `Technician ${n} added (login ${em})`);
    return { id: uid };
  });
}
function setTechnicianActive(db, user, techUserId, { active }) {
  supOnly(user);
  const t = db.prepare("SELECT * FROM users WHERE id=? AND role='TECHNICIAN'").get(id(techUserId));
  if (!t) throw notFound('Technician not found');
  db.prepare('UPDATE users SET active=? WHERE id=?').run(active ? 1 : 0, t.id);
  if (!active) db.prepare('DELETE FROM sessions WHERE user_id=?').run(t.id);
  audit(db, user, 'TECHNICIAN_UPDATED', 'user', t.id, `Technician ${t.name} ${active ? 'activated' : 'deactivated'}`);
  return { ok: true };
}

// ───────────────────────── dashboards & reports ─────────────────────────
function supervisorHome(db, user) {
  if (!canSeeAll(user)) throw new AppError(403, 'Supervisor only');
  if (isSup(user)) generateDue(db);
  const t = today();
  const c = (sql, ...p) => db.prepare(sql).get(...p).n;
  const docs = listDocuments(db, user).filter((d) => d.active && d.status !== 'VALID');
  return {
    today: t,
    counts: {
      new: c("SELECT COUNT(*) n FROM maint_jobs WHERE status='OPEN'"),
      assigned: c("SELECT COUNT(*) n FROM maint_jobs WHERE status='ASSIGNED'"),
      in_progress: c("SELECT COUNT(*) n FROM maint_jobs WHERE status='IN_PROGRESS'"),
      to_close: c("SELECT COUNT(*) n FROM maint_jobs WHERE status='DONE'"),
      overdue: c("SELECT COUNT(*) n FROM maint_jobs WHERE status IN ('OPEN','ASSIGNED','IN_PROGRESS') AND due_date < ?", t),
      urgent: c("SELECT COUNT(*) n FROM maint_jobs WHERE status IN ('OPEN','ASSIGNED','IN_PROGRESS') AND priority='URGENT'"),
      docs_expired: docs.filter((d) => d.status === 'EXPIRED').length,
      docs_expiring: docs.filter((d) => d.status === 'EXPIRING').length,
      closed_30d: c("SELECT COUNT(*) n FROM maint_jobs WHERE status='CLOSED' AND closed_at >= ?", new Date(Date.now() - 30 * 864e5).toISOString()),
    },
    by_category: db.prepare("SELECT category, COUNT(*) n FROM maint_jobs WHERE status IN ('OPEN','ASSIGNED','IN_PROGRESS','DONE') GROUP BY category ORDER BY n DESC").all()
      .map((r) => ({ ...r, label: CAT.get(r.category) || r.category })),
    attention: listJobs(db, user, { status: 'OPEN,ASSIGNED,IN_PROGRESS,DONE', sort: 'work' })
      .filter((j) => j.status === 'OPEN' || j.status === 'DONE' || j.overdue || j.priority === 'URGENT').slice(0, 12),
    documents: docs.slice(0, 10),
    upcoming: listSchedules(db, user).filter((s) => s.active && !s.asset_retired && s.next_due <= addDays(t, 30)).slice(0, 10),
    warranties: A.warranties(db, t),
    assets_down: db.prepare(`SELECT a.id, a.code, a.name, a.status, a.location_type, b.branch_name FROM maint_assets a LEFT JOIN branches b ON b.id=a.branch_id
      WHERE a.status IN ('OUT_OF_ORDER','UNDER_REPAIR') ORDER BY a.status, a.name`).all()
      .map((a) => ({ ...a, place: a.location_type === 'BRANCH' ? a.branch_name : { WAREHOUSE: 'Warehouse', FACTORY: 'Factory', COMPANY: 'Company / head office' }[a.location_type] })),
  };
}

function costReport(db, user, { from, to }) {
  if (!canSeeAll(user)) throw new AppError(403, 'Supervisor and accounts only');
  const f = from ? reqDate(from, 'from') : `${today().slice(0, 7)}-01`;
  const tt = to ? reqDate(to, 'to') : today();
  const jobs = db.prepare(`${JOB_SELECT} WHERE j.status IN ('DONE','CLOSED') AND ${riyadhDate('j.done_at')} BETWEEN ? AND ? ORDER BY j.done_at`).all(f, tt).map((j) => decorate(j));
  // parts from stock count in the period they were taken, on the job they were taken for
  const partRows = db.prepare(`SELECT p.job_id, SUM(p.quantity * COALESCE(p.unit_cost_h, 0)) v FROM maint_job_parts p WHERE p.issue_date BETWEEN ? AND ? GROUP BY p.job_id`).all(f, tt);
  const partsBy = new Map(partRows.map((r) => [r.job_id, Number(r.v) || 0]));
  const seen = new Set(jobs.map((j) => j.id));
  const extra = partRows.filter((r) => !seen.has(r.job_id)).map((r) => r.job_id);
  if (extra.length) jobs.push(...db.prepare(`${JOB_SELECT} WHERE j.id IN (${IN(extra)})`).all(...extra).map((j) => decorate(j)));
  for (const j of jobs) {
    j.parts_h = partsBy.get(j.id) || 0;
    if (!seen.has(j.id)) j.cost_h = null;  // its contractor bill falls in another period
    j.total_h = (j.cost_h || 0) + j.parts_h;
  }
  const group = (key, label) => {
    const m = new Map();
    for (const j of jobs) {
      const k = key(j);
      const g = m.get(k) || { key: k, label: label(j), jobs: 0, cost_h: 0 };
      g.jobs++; g.cost_h += j.total_h; m.set(k, g);
    }
    return [...m.values()].sort((a, b) => b.cost_h - a.cost_h);
  };
  return {
    from: f, to: tt, jobs,
    total_h: jobs.reduce((a, j) => a + j.total_h, 0),
    parts_h: jobs.reduce((a, j) => a + j.parts_h, 0),
    contractor_h: jobs.filter((j) => j.contractor_id).reduce((a, j) => a + (j.cost_h || 0), 0),
    no_cost: jobs.filter((j) => seen.has(j.id) && j.cost_h == null && !j.parts_h).length,
    by_category: group((j) => j.category, (j) => j.category_label),
    by_location: group((j) => `${j.location_type}:${j.branch_id || ''}`, (j) => j.location_name),
    by_contractor: group((j) => j.contractor_id || 0, (j) => j.contractor_name || 'Own technicians'),
    by_asset: group((j) => j.asset_id || 0, (j) => (j.asset_name ? `${j.asset_name}${j.asset_tag ? ` (${j.asset_tag})` : ''}` : '—')).filter((g) => g.key),
  };
}

// Contractor bills for accounts (payment requests)
function contractorBills(db, user, { status, from, to } = {}) {
  if (![ACC, CFO, SUP].includes(user.role)) throw new AppError(403, 'Accounts only');
  const where = ['j.contractor_id IS NOT NULL', 'j.cost_h IS NOT NULL', "j.status NOT IN ('REJECTED','CANCELLED')"]; const p = [];
  if (from) { where.push(`COALESCE(${riyadhDate('j.done_at')}, ${riyadhDate('j.requested_at')}) >= ?`); p.push(reqDate(from, 'from')); }
  if (to) { where.push(`COALESCE(${riyadhDate('j.done_at')}, ${riyadhDate('j.requested_at')}) <= ?`); p.push(reqDate(to, 'to')); }
  let rows = db.prepare(`${JOB_SELECT} WHERE ${where.join(' AND ')} ORDER BY j.id DESC LIMIT 500`).all(...p).map((j) => decorate(j));
  if (status) rows = rows.filter((j) => String(status).split(',').includes(j.bill_state));
  return rows;
}
function payableJobs(db, supplierId) {
  return db.prepare(`${JOB_SELECT} WHERE j.contractor_id=? AND j.cost_h IS NOT NULL AND j.status IN ('DONE','CLOSED')
    AND NOT EXISTS (SELECT 1 FROM payment_request_jobs x JOIN payment_requests pr ON pr.id=x.request_id WHERE x.job_id=j.id AND pr.status IN ${ACTIVE_PR})
    ORDER BY j.done_at`).all(supplierId).map((j) => ({ ...decorate(j), ready: !!(j.matched_at && j.invoice_no) }));
}

module.exports = {
  bookLoc, paidChoices, setJobPaid, CATEGORIES, DOC_TYPES, meta, createJob, reportScanned, getVoice, listJobs, loadJob, getJob, updateJob, addNote, startJob, finishJob, closeJob, sendBack, rejectJob, cancelJob,
  setJobCost, checkJobBill, generateDue, listSchedules, saveSchedule, listDocuments, saveDocument, renewDocument, renewalJob,
  listAssets, saveAsset, assetsFor, listTechnicians, addTechnician, setTechnicianActive, supervisorHome, costReport, issueParts, partItems, contractorBills, payableJobs, addInterval,
};
