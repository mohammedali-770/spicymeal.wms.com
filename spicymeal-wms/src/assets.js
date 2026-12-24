'use strict';
// The equipment register: every vehicle and piece of equipment that maintenance looks after.
//   • Each one has an asset code (EQ-0001, VH-0001), a type, make and model, when and from whom it was bought,
//     its warranty and a status: working, out of order, under repair or retired.
//   • Every move between branches, the warehouse, the factory and head office, and every change of status, is kept
//     (maint_asset_log, never changed or deleted).
//   • Jobs keep the status up to date: a problem reported as "it has stopped working" puts it out of order, starting
//     the job puts it under repair, and closing the last open job on it puts it back to working. A report rejected or
//     cancelled before any work began puts it back to working too.
//   • Accounts, the CFO and the administrator see the asset next to its record in Fixed Assets: cost, depreciation and
//     book value beside what maintenance has spent on it, and where maintenance and the books disagree.
//   • A printable QR label opens the asset's page on any phone.
const S = require('./services');
const FX = require('./fixedassets');
const qrcode = require('./vendor/qrcode-generator');

const { AppError, bad, notFound, conflict, id, reqDate, audit, now, today, addDays } = S;
const SUP = 'MAINT_SUPERVISOR', ACC = 'ACCOUNTANT', CFO = 'CFO', ADM = 'ADMIN';

const TYPES = [
  ['FRYER', 'Fryer'], ['GRILL', 'Grill & broiler'], ['OVEN', 'Oven'], ['STOVE', 'Stove & burners'], ['FRIDGE', 'Fridge & chiller'],
  ['FREEZER', 'Freezer & cold room'], ['ICE', 'Ice machine'], ['DRINKS', 'Drinks machine'], ['PREP', 'Food prep machine'],
  ['HOOD', 'Hood & extraction'], ['AC', 'Air conditioner'], ['POWER', 'Generator & power'], ['WATER', 'Water heater & filter'],
  ['POS', 'POS & computers'], ['CCTV', 'Cameras & security'], ['FURNITURE', 'Furniture & fittings'], ['SIGN', 'Signs & lighting'],
  ['VAN', 'Van & truck'], ['CAR', 'Car'], ['MOTORBIKE', 'Motorbike'], ['OTHER', 'Other'],
];
const TYPE = new Map(TYPES);
const STATUSES = ['IN_SERVICE', 'OUT_OF_ORDER', 'UNDER_REPAIR', 'RETIRED'];
const LOCS = ['BRANCH', 'WAREHOUSE', 'FACTORY', 'COMPANY'];
const LOC_LABEL = { WAREHOUSE: 'Warehouse', FACTORY: 'Factory', COMPANY: 'Company / head office' };
const OPEN_JOB = "('OPEN','ASSIGNED','IN_PROGRESS','DONE')";
const WARRANTY_WARN_DAYS = 30;

const str = (v, max) => (v === undefined || v === null ? null : String(v).trim().slice(0, max) || null);
const seesAll = (u) => [SUP, ACC, CFO, ADM].includes(u.role);
const seesBooks = (u) => [ACC, CFO, ADM].includes(u.role);
const supOnly = (u) => { if (u.role !== SUP) throw new AppError(403, 'Only the maintenance supervisor can do this'); };
const M = () => require('./maintenance');   // maintenance.js uses this file too: loaded when first needed

function warrantyState(a, t = today()) {
  if (!a.warranty_until) return null;
  if (a.warranty_until < t) return 'EXPIRED';
  return a.warranty_until <= addDays(t, WARRANTY_WARN_DAYS) ? 'ENDING' : 'VALID';
}

function nextCode(db, kind) {
  const prefix = kind === 'VEHICLE' ? 'VH' : 'EQ';
  let n = 0;
  for (const r of db.prepare('SELECT code FROM maint_assets WHERE code LIKE ?').all(`${prefix}-%`)) {
    const k = Number(String(r.code).slice(prefix.length + 1));
    if (Number.isInteger(k) && k > n) n = k;
  }
  return `${prefix}-${String(n + 1).padStart(4, '0')}`;
}

/** Runs when the database opens: codes for assets added before the register had them, retired = inactive. */
function ensure(db) {
  for (const a of db.prepare('SELECT id, kind FROM maint_assets WHERE code IS NULL ORDER BY id').all()) {
    db.prepare('UPDATE maint_assets SET code=? WHERE id=?').run(nextCode(db, a.kind), a.id);
  }
  db.prepare("UPDATE maint_assets SET status='RETIRED' WHERE active=0 AND status<>'RETIRED'").run();
}

const placeOf = (db, type, branchId) => (type === 'BRANCH' ? db.prepare('SELECT branch_name FROM branches WHERE id=?').get(branchId)?.branch_name || 'Branch' : LOC_LABEL[type] || type);

function log(db, user, assetId, kind, f = {}) {
  db.prepare(`INSERT INTO maint_asset_log (asset_id, at, user_id, kind, from_location_type, from_branch_id, to_location_type, to_branch_id, from_status, to_status, job_id, note)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`).run(assetId, now(), user?.id ?? null, kind, f.from_location_type ?? null, f.from_branch_id ?? null, f.to_location_type ?? null,
    f.to_branch_id ?? null, f.from_status ?? null, f.to_status ?? null, f.job_id ?? null, str(f.note, 500));
}

const BASE = `SELECT a.*, b.branch_name, d.name AS driver_name, s.supplier_name,
    (SELECT COUNT(*) FROM maint_jobs j WHERE j.asset_id=a.id) AS jobs,
    (SELECT COUNT(*) FROM maint_jobs j WHERE j.asset_id=a.id AND j.status IN ${OPEN_JOB}) AS open_jobs,
    (SELECT MAX(j.requested_at) FROM maint_jobs j WHERE j.asset_id=a.id) AS last_job_at,
    (SELECT COALESCE(SUM(j.cost_h),0) FROM maint_jobs j WHERE j.asset_id=a.id AND j.status NOT IN ('REJECTED','CANCELLED')) AS work_h,
    (SELECT COALESCE(SUM(p.quantity * COALESCE(p.unit_cost_h,0)),0) FROM maint_job_parts p JOIN maint_jobs j ON j.id=p.job_id WHERE j.asset_id=a.id) AS parts_h
  FROM maint_assets a LEFT JOIN branches b ON b.id=a.branch_id LEFT JOIN drivers d ON d.id=a.driver_id LEFT JOIN suppliers s ON s.id=a.supplier_id`;
const COST_FIELDS = ['work_h', 'parts_h', 'cost_h', 'books', 'books_flag'];

// Fixed Assets records linked to each maintenance asset (an asset can have more than one, e.g. a later upgrade).
function booksByAsset(db, t = today()) {
  const out = new Map();
  for (const f of db.prepare("SELECT * FROM fa_assets WHERE maint_asset_id IS NOT NULL AND status<>'CANCELLED' ORDER BY id").all()) {
    const d = FX.dress(f, t);
    const k = Number(f.maint_asset_id);
    if (!out.has(k)) out.set(k, []);
    out.get(k).push({ id: d.id, code: d.code, name: d.name, status: d.status, acquired_date: d.acquired_date, cost_h: d.cost_h, accumulated_h: d.accumulated_h,
      book_value_h: d.book_value_h, monthly_h: d.monthly_h, life_months: d.life_months, months_used: d.months_used, fully_depreciated: d.fully_depreciated, disposed_date: d.disposed_date });
  }
  return out;
}
const sumBooks = (list) => ({ count: list.length, codes: list.map((f) => f.code), cost_h: list.reduce((s, f) => s + f.cost_h, 0),
  // what is still in the books (not sold or written off), for totals where cost less depreciation is the book value
  in_use_cost_h: list.filter((f) => f.status === 'IN_USE').reduce((s, f) => s + f.cost_h, 0), in_use_accumulated_h: list.filter((f) => f.status === 'IN_USE').reduce((s, f) => s + f.accumulated_h, 0),
  accumulated_h: list.reduce((s, f) => s + f.accumulated_h, 0), book_value_h: list.reduce((s, f) => s + f.book_value_h, 0),
  monthly_h: list.filter((f) => f.status === 'IN_USE' && !f.fully_depreciated).reduce((s, f) => s + f.monthly_h, 0) });
// Where maintenance and the books disagree: a retired asset still depreciating, or a working one sold in the books.
function booksFlag(a, list) {
  if (!list.length) return a.status === 'RETIRED' ? null : 'NOT_IN_BOOKS';
  const inUse = list.some((f) => f.status === 'IN_USE');
  if (a.status === 'RETIRED' && inUse) return 'RETIRED_STILL_IN_BOOKS';
  if (a.status !== 'RETIRED' && !inUse) return 'LEFT_BOOKS_STILL_USED';
  return null;
}

function dress(a, user, books, t = today()) {
  a.jobs = Number(a.jobs); a.open_jobs = Number(a.open_jobs);
  a.work_h = Number(a.work_h) || 0; a.parts_h = Number(a.parts_h) || 0; a.cost_h = a.work_h + a.parts_h;
  a.type_label = TYPE.get(a.category) || null;
  a.place = a.location_type === 'BRANCH' ? a.branch_name : LOC_LABEL[a.location_type];
  a.warranty_state = warrantyState(a, t);
  if (books && seesBooks(user)) { const list = books.get(a.id) || []; a.books = sumBooks(list); a.books_flag = booksFlag(a, list); }
  if (!seesAll(user)) for (const f of COST_FIELDS) delete a[f];
  return a;
}

// Who may see which asset: the supervisor, accounts, CFO and administrator all; technicians all working ones;
// a branch its own; a manager their place and the vehicles; a driver the vehicles (as when reporting a problem).
function visibleIds(db, user) {
  if (seesAll(user)) return null;
  return new Set(M().assetsFor(db, user).map((a) => a.id));
}

function listAssets(db, user) {
  const ids = visibleIds(db, user);
  const books = seesBooks(user) ? booksByAsset(db) : null;
  const rows = db.prepare(`${BASE} ORDER BY CASE WHEN a.status='RETIRED' THEN 1 ELSE 0 END, a.kind DESC, a.name`).all();
  return rows.filter((a) => !ids || ids.has(a.id)).map((a) => dress(a, user, books));
}

function loadAsset(db, user, assetId) {
  const a = db.prepare(`${BASE} WHERE a.id=?`).get(id(assetId, 'asset'));
  if (!a) throw notFound('Vehicle / equipment not found');
  const ids = visibleIds(db, user);
  if (ids && !ids.has(a.id)) throw new AppError(403, 'This vehicle / equipment is not at your place');
  return a;
}

function getAsset(db, user, assetId) {
  const a = loadAsset(db, user, assetId);
  const books = seesBooks(user) ? booksByAsset(db) : null;
  dress(a, user, books);
  if (books) a.books_list = books.get(a.id) || [];
  a.history = db.prepare(`SELECT l.*, u.name AS user_name, fb.branch_name AS from_branch_name, tb.branch_name AS to_branch_name, j.number AS job_number
    FROM maint_asset_log l LEFT JOIN users u ON u.id=l.user_id LEFT JOIN branches fb ON fb.id=l.from_branch_id LEFT JOIN branches tb ON tb.id=l.to_branch_id
    LEFT JOIN maint_jobs j ON j.id=l.job_id WHERE l.asset_id=? ORDER BY l.id DESC`).all(a.id)
    .map((l) => ({ ...l, from_place: l.from_location_type ? (l.from_location_type === 'BRANCH' ? l.from_branch_name : LOC_LABEL[l.from_location_type]) : null,
      to_place: l.to_location_type ? (l.to_location_type === 'BRANCH' ? l.to_branch_name : LOC_LABEL[l.to_location_type]) : null }));
  // the administrator has no maintenance login of its own: read the jobs as the CFO does (costs included)
  a.jobs_list = M().listJobs(db, user.role === ADM ? { ...user, role: CFO } : user, { asset_id: a.id, status: '' }).slice(0, 100);
  if (seesAll(user)) {
    a.schedules = db.prepare('SELECT id, title, every_n, every_unit, next_due, active FROM maint_schedules WHERE asset_id=? ORDER BY active DESC, next_due').all(a.id);
    a.documents = db.prepare('SELECT id, doc_type, title, reference_no, expires_on, active FROM maint_documents WHERE asset_id=? ORDER BY active DESC, expires_on').all(a.id);
    // what maintenance has spent on it, year by year (contractor bills and own costs by the day the job was done; parts by the day they were taken)
    const years = new Map();
    const add = (y, k, v) => { if (!y) return; const r = years.get(y) || { year: y, work_h: 0, parts_h: 0, jobs: 0 }; r[k] += Number(v) || 0; years.set(y, r); };
    for (const j of db.prepare("SELECT substr(date(COALESCE(done_at, requested_at), '+3 hours'),1,4) y, COUNT(*) n, COALESCE(SUM(cost_h),0) v FROM maint_jobs WHERE asset_id=? AND status NOT IN ('REJECTED','CANCELLED') GROUP BY substr(date(COALESCE(done_at, requested_at), '+3 hours'),1,4)").all(a.id)) { add(j.y, 'work_h', j.v); add(j.y, 'jobs', j.n); }
    for (const p of db.prepare('SELECT substr(p.issue_date,1,4) y, COALESCE(SUM(p.quantity * COALESCE(p.unit_cost_h,0)),0) v FROM maint_job_parts p JOIN maint_jobs j ON j.id=p.job_id WHERE j.asset_id=? GROUP BY substr(p.issue_date,1,4)').all(a.id)) add(p.y, 'parts_h', p.v);
    a.by_year = [...years.values()].sort((x, y) => (x.year < y.year ? 1 : -1)).map((r) => ({ ...r, total_h: r.work_h + r.parts_h }));
  }
  const sup = user.role === SUP;
  a.can = { edit: sup, move: sup && a.status !== 'RETIRED', status: sup, label: sup, report: ['BRANCH', 'WAREHOUSE_MANAGER', 'DRIVER', SUP].includes(user.role) && a.status !== 'RETIRED' };
  return a;
}

function readLocation(db, v) {
  if (!LOCS.includes(v.location_type)) throw bad('Choose where it is kept');
  const bid = v.location_type === 'BRANCH' ? id(v.branch_id, 'branch') : null;
  if (bid && !db.prepare('SELECT 1 FROM branches WHERE id=?').get(bid)) throw bad('Branch not found');
  return { location_type: v.location_type, branch_id: bid };
}
const optDate = (v, what) => (v ? reqDate(v, what) : null);

function setStatus(db, user, a, status, f = {}) {
  if (status === a.status) return false;
  db.prepare('UPDATE maint_assets SET status=?, active=? WHERE id=?').run(status, status === 'RETIRED' ? 0 : 1, a.id);
  log(db, user, a.id, 'STATUS', { from_status: a.status, to_status: status, job_id: f.job_id, note: f.note });
  audit(db, user, 'MAINT_ASSET_STATUS', 'maint_asset', a.id, `${a.code || a.name} ${a.status} → ${status}${f.job_number ? ` (${f.job_number})` : ''}`);
  return true;
}
function relocate(db, user, a, to, note) {
  if (to.location_type === a.location_type && (to.branch_id ?? null) === (a.branch_id ?? null)) return false;
  db.prepare('UPDATE maint_assets SET location_type=?, branch_id=? WHERE id=?').run(to.location_type, to.branch_id, a.id);
  log(db, user, a.id, 'MOVED', { from_location_type: a.location_type, from_branch_id: a.branch_id, to_location_type: to.location_type, to_branch_id: to.branch_id, note });
  audit(db, user, 'MAINT_ASSET_MOVED', 'maint_asset', a.id, `${a.code || a.name} moved: ${placeOf(db, a.location_type, a.branch_id)} → ${placeOf(db, to.location_type, to.branch_id)}`);
  return true;
}

function saveAsset(db, user, assetId, body = {}) {
  supOnly(user);
  return db.tx(() => {
    const cur = assetId ? db.prepare('SELECT * FROM maint_assets WHERE id=?').get(id(assetId)) : null;
    if (assetId && !cur) throw notFound('Not found');
    const v = { ...(cur || {}), ...body };
    const name = str(v.name, 100);
    if (!name) throw bad('Name is required');
    if (!['VEHICLE', 'EQUIPMENT'].includes(v.kind)) throw bad('Choose vehicle or equipment');
    const loc = readLocation(db, v);
    const did = v.kind === 'VEHICLE' && v.driver_id ? id(v.driver_id, 'driver') : null;
    const category = v.category ? String(v.category) : null;
    if (category && !TYPE.has(category)) throw bad('Choose the type from the list');
    const supplier = v.supplier_id ? id(v.supplier_id, 'supplier') : null;
    if (supplier && !db.prepare('SELECT 1 FROM suppliers WHERE id=?').get(supplier)) throw bad('Supplier not found');
    const purchase = optDate(v.purchase_date, 'purchase date'), warranty = optDate(v.warranty_until, 'warranty end date');
    if (purchase && warranty && warranty < purchase) throw bad('The warranty cannot end before the purchase date');
    // status: given, or the old Active / Inactive switch
    let status = cur?.status || 'IN_SERVICE';
    if (body.status !== undefined) { if (!STATUSES.includes(body.status)) throw bad('Choose the status'); status = body.status; }
    else if (body.active !== undefined) {
      const on = !(body.active === false || body.active === 0 || body.active === '' || body.active === '0');
      if (!on) status = 'RETIRED'; else if (status === 'RETIRED') status = 'IN_SERVICE';
    }
    let code = str(v.code, 20)?.toUpperCase() || null;
    if (cur && !code) code = cur.code;
    if (code && db.prepare('SELECT 1 FROM maint_assets WHERE code=? AND id<>?').get(code, cur?.id ?? 0)) throw conflict(`Asset code ${code} is already used`);
    if (!code) code = nextCode(db, v.kind);
    const fields = { name, kind: v.kind, code, category, tag: str(v.tag, 40), brand: str(v.brand, 60), model: str(v.model, 60), driver_id: did, supplier_id: supplier,
      purchase_date: purchase, warranty_until: warranty, notes: str(v.notes, 500) };
    const keys = Object.keys(fields);
    let aid = cur?.id;
    if (cur) {
      db.prepare(`UPDATE maint_assets SET ${keys.map((k) => `${k}=?`).join(', ')} WHERE id=?`).run(...keys.map((k) => fields[k]), aid);
      const a = db.prepare('SELECT * FROM maint_assets WHERE id=?').get(aid);
      relocate(db, user, a, loc, str(body.move_note, 300));
      setStatus(db, user, db.prepare('SELECT * FROM maint_assets WHERE id=?').get(aid), status, { note: str(body.status_note, 300) });
      const changed = keys.filter((k) => String(fields[k] ?? '') !== String(cur[k] ?? ''));
      if (changed.length) audit(db, user, 'MAINT_ASSET_UPDATED', 'maint_asset', aid, `${code} ${name} updated: ${changed.join(', ')}`,
        { before: Object.fromEntries(changed.map((k) => [k, cur[k]])), after: Object.fromEntries(changed.map((k) => [k, fields[k]])) });
    } else {
      aid = Number(db.prepare(`INSERT INTO maint_assets (${keys.join(', ')}, location_type, branch_id, status, active) VALUES (${keys.map(() => '?').join(',')},?,?,?,?)`)
        .run(...keys.map((k) => fields[k]), loc.location_type, loc.branch_id, status, status === 'RETIRED' ? 0 : 1).lastInsertRowid);
      log(db, user, aid, 'ADDED', { to_location_type: loc.location_type, to_branch_id: loc.branch_id, to_status: status });
      audit(db, user, 'MAINT_ASSET_ADDED', 'maint_asset', aid, `${v.kind === 'VEHICLE' ? 'Vehicle' : 'Equipment'} ${code} ${name}${fields.tag ? ` (${fields.tag})` : ''} added`);
    }
    return { id: aid, code };
  });
}

function moveAsset(db, user, assetId, body = {}) {
  supOnly(user);
  return db.tx(() => {
    const a = db.prepare('SELECT * FROM maint_assets WHERE id=?').get(id(assetId, 'asset'));
    if (!a) throw notFound('Vehicle / equipment not found');
    if (a.status === 'RETIRED') throw conflict('A retired asset cannot be moved');
    if (!relocate(db, user, a, readLocation(db, body), str(body.note, 300))) throw bad('It is already there');
    return getAsset(db, user, a.id);
  });
}

function changeStatus(db, user, assetId, body = {}) {
  supOnly(user);
  if (!STATUSES.includes(body.status)) throw bad('Choose the status');
  return db.tx(() => {
    const a = db.prepare('SELECT * FROM maint_assets WHERE id=?').get(id(assetId, 'asset'));
    if (!a) throw notFound('Vehicle / equipment not found');
    const note = str(body.note, 300);
    if (body.status === 'RETIRED' && !note) throw bad('Say why it is retired (sold, scrapped, stolen…)');
    if (!setStatus(db, user, a, body.status, { note })) throw bad('It already has that status');
    return getAsset(db, user, a.id);
  });
}

/** Called by maintenance jobs: DOWN (reported as stopped working), START (work started), CLOSED (job checked and closed),
    DROPPED (job rejected or cancelled; `job` as it was just before). */
function jobEvent(db, user, job, event) {
  if (!job?.asset_id) return;
  const a = db.prepare('SELECT * FROM maint_assets WHERE id=?').get(job.asset_id);
  if (!a || a.status === 'RETIRED') return;
  const f = { job_id: job.id, job_number: job.number };
  if (event === 'DOWN' && a.status === 'IN_SERVICE') setStatus(db, user, a, 'OUT_OF_ORDER', f);
  else if (event === 'START' && a.status === 'OUT_OF_ORDER') setStatus(db, user, a, 'UNDER_REPAIR', f);
  else if (event === 'CLOSED' && ['OUT_OF_ORDER', 'UNDER_REPAIR'].includes(a.status)
    && !db.prepare(`SELECT 1 FROM maint_jobs WHERE asset_id=? AND id<>? AND status IN ('OPEN','ASSIGNED','IN_PROGRESS')`).get(a.id, job.id)) setStatus(db, user, a, 'IN_SERVICE', f);
  else if (event === 'DROPPED' && ['OUT_OF_ORDER', 'UNDER_REPAIR'].includes(a.status)
    && !db.prepare(`SELECT 1 FROM maint_jobs WHERE asset_id=? AND id<>? AND status IN ${OPEN_JOB}`).get(a.id, job.id)) {
    // Nobody is working on it any more. Back to working when this job was the report itself and no work had begun, or when
    // another job repaired it since it stopped. Otherwise (work begun and given up, or set by hand) the supervisor decides.
    const down = db.prepare("SELECT at, job_id FROM maint_asset_log WHERE asset_id=? AND kind='STATUS' AND to_status='OUT_OF_ORDER' ORDER BY id DESC LIMIT 1").get(a.id);
    if (!down) return;
    const withdrawn = a.status === 'OUT_OF_ORDER' && Number(down.job_id) === job.id && ['OPEN', 'ASSIGNED'].includes(job.status);
    const repaired = db.prepare("SELECT 1 FROM maint_jobs WHERE asset_id=? AND id<>? AND status='CLOSED' AND closed_at>=?").get(a.id, job.id, down.at);
    if (withdrawn || repaired) setStatus(db, user, a, 'IN_SERVICE', f);
  }
}

/** The accounts view: every asset with its maintenance spend next to its Fixed Assets record, and Fixed Assets records not linked to one. */
function register(db, user) {
  if (!seesBooks(user) && user.role !== SUP) throw new AppError(403, 'Accounts and the maintenance supervisor only');
  const assets = listAssets(db, user);
  const out = { assets, can_see_books: seesBooks(user) };
  if (seesBooks(user)) {
    out.books_only = db.prepare("SELECT f.*, b.branch_name FROM fa_assets f LEFT JOIN branches b ON b.id=f.branch_id WHERE f.maint_asset_id IS NULL AND f.status<>'CANCELLED' ORDER BY f.code").all()
      .map((f) => { const d = FX.dress(f); return { id: d.id, code: d.code, name: d.name, category: d.category, status: d.status, place: d.branch_name || d.location, branch_name: d.branch_name, location: d.location, cost_h: d.cost_h, accumulated_h: d.accumulated_h, book_value_h: d.book_value_h }; });
    const live = assets.filter((a) => a.status !== 'RETIRED');
    out.totals = {
      assets: live.length, cost_h: assets.reduce((s, a) => s + a.books.in_use_cost_h, 0), accumulated_h: assets.reduce((s, a) => s + a.books.in_use_accumulated_h, 0),
      book_value_h: assets.reduce((s, a) => s + a.books.book_value_h, 0), maintenance_h: assets.reduce((s, a) => s + a.cost_h, 0),
      not_in_books: assets.filter((a) => a.books_flag === 'NOT_IN_BOOKS').length,
      mismatched: assets.filter((a) => a.books_flag === 'RETIRED_STILL_IN_BOOKS' || a.books_flag === 'LEFT_BOOKS_STILL_USED').length,
    };
  }
  return out;
}

/** Warranties that end within 30 days or ended in the last 30 (for the supervisor's home page). */
function warranties(db, t = today()) {
  return db.prepare(`SELECT a.id, a.code, a.name, a.warranty_until, a.location_type, b.branch_name FROM maint_assets a LEFT JOIN branches b ON b.id=a.branch_id
    WHERE a.status<>'RETIRED' AND a.warranty_until IS NOT NULL AND a.warranty_until BETWEEN ? AND ? ORDER BY a.warranty_until`).all(addDays(t, -WARRANTY_WARN_DAYS), addDays(t, WARRANTY_WARN_DAYS))
    .map((a) => ({ ...a, place: a.location_type === 'BRANCH' ? a.branch_name : LOC_LABEL[a.location_type], warranty_state: warrantyState(a, t) }));
}

/** QR labels: each opens the asset's page. `base` is the address the system is opened at (sent by the browser). */
function labels(db, user, { ids, base } = {}) {
  supOnly(user);
  const root = String(base || '').trim().replace(/\/+$/, '');
  if (!/^https?:\/\/[A-Za-z0-9.\-:[\]]+(\/[A-Za-z0-9._~\-/]*)?$/.test(root)) throw bad('The system address is not valid');
  const list = (Array.isArray(ids) ? ids : String(ids || '').split(',')).filter((x) => String(x).trim()).map((x) => id(x, 'asset'));
  if (!list.length) throw bad('Choose at least one vehicle or piece of equipment');
  if (list.length > 200) throw bad('Print at most 200 labels at a time');
  return list.map((aid) => {
    const a = db.prepare('SELECT a.id, a.code, a.name, a.tag, a.location_type, b.branch_name FROM maint_assets a LEFT JOIN branches b ON b.id=a.branch_id WHERE a.id=?').get(aid);
    if (!a) throw notFound('Vehicle / equipment not found');
    const url = `${root}/#/assets/${a.id}`;
    const q = qrcode(0, 'M'); q.addData(url); q.make();
    return { id: a.id, code: a.code, name: a.name, tag: a.tag, place: a.location_type === 'BRANCH' ? a.branch_name : LOC_LABEL[a.location_type], url,
      qr: `data:image/svg+xml;base64,${Buffer.from(q.createSvgTag({ cellSize: 4, margin: 2, scalable: true })).toString('base64')}` };
  });
}

/** A scanned label or a typed asset code → the asset (within what the user may see). */
// anyPlace: the website opens the simple page (scanView) for a label from any place. The phone app opens the full
// page, which checks the place, so without it the place is checked here, as before.
function findByCode(db, user, code, anyPlace = false) {
  const c = String(code || '').trim();
  const m = c.match(/#\/assets\/(\d+)/);
  const a = m ? db.prepare('SELECT id FROM maint_assets WHERE id=?').get(Number(m[1])) : db.prepare('SELECT id FROM maint_assets WHERE code=? OR tag=?').get(c.toUpperCase(), c);
  if (!a) throw notFound('No vehicle or equipment has that code');
  if (!anyPlace) loadAsset(db, user, a.id);
  return { id: a.id };
}

// What a label shows to everyone below the supervisor, accounts and the administrator: a branch, a driver, the
// warehouse or factory manager, an employee's own login and the other office roles. Only what is needed to say
// "this needs maintenance": no costs, supplier, purchase or warranty details, and no history.
// The label proves the person is next to it, so it opens whatever place the register keeps it at.
function scanView(db, user, assetId) {
  if (user.role === 'SCREEN') throw new AppError(403, 'Not available on a menu screen');
  const a = db.prepare(`SELECT a.id, a.code, a.name, a.kind, a.category, a.tag, a.brand, a.model, a.status, a.active, a.location_type, b.branch_name
    FROM maint_assets a LEFT JOIN branches b ON b.id=a.branch_id WHERE a.id=?`).get(id(assetId, 'asset'));
  if (!a) throw notFound('Vehicle / equipment not found');
  const since = addDays(today(), -30);
  const requests = db.prepare(`SELECT j.id, j.number, j.title, j.status, j.requested_at, j.done_at, j.requested_by FROM maint_jobs j
    WHERE j.asset_id=? AND (j.status IN ${OPEN_JOB} OR (j.requested_by=? AND j.requested_at >= ?)) ORDER BY j.id DESC LIMIT 20`).all(a.id, user.id, since)
    .map(({ requested_by, ...j }) => ({ ...j, mine: requested_by === user.id }));
  return { id: a.id, code: a.code, name: a.name, kind: a.kind, type_label: TYPE.get(a.category) || null, tag: a.tag, brand: a.brand, model: a.model,
    status: a.status, location_type: a.location_type, branch_name: a.branch_name,
    can_report: a.status !== 'RETIRED' && !!a.active, requests };
}

function reportProblem(db, user, assetId, body = {}) {
  if (user.role === 'SCREEN') throw new AppError(403, 'Not available on a menu screen');
  const a = db.prepare('SELECT * FROM maint_assets WHERE id=?').get(id(assetId, 'asset'));
  if (!a) throw notFound('Vehicle / equipment not found');
  return M().reportScanned(db, user, a, body);
}

module.exports = { TYPES, STATUSES, ensure, nextCode, listAssets, getAsset, saveAsset, moveAsset, changeStatus, jobEvent, register, warranties, labels, findByCode, scanView, reportProblem, warrantyState };
