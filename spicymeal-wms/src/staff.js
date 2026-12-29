'use strict';
// Staff: the list of people who work for the company (stage 1 of the staff module).
// The administrator keeps it and HR reads it for the schedules. People are never deleted: someone who leaves is marked as
// left and keeps their record. Nothing here is invented — every person comes from the owner's own
// file or is typed in by the administrator. No pay information is stored.
const S = require('./services');
const { AppError, audit, id, reqDate, bad, notFound, conflict, now, today } = S;

const admOnly = (u) => { if (u.role !== 'ADMIN') throw new AppError(403, 'Only the administrator can do this'); };
// HR makes the schedules too: it reads the staff list and keeps the scheduling facts. Adding, changing and importing people stays with the administrator.
const schedOnly = (u) => { if (u.role !== 'ADMIN' && u.role !== 'HR_MANAGER') throw new AppError(403, 'Only the administrator or HR can do this'); };
const lastId = (r) => Number(r.lastInsertRowid);
const text = (v, field, max, required = false) => {
  if (v !== undefined && v !== null && typeof v !== 'string' && typeof v !== 'number') throw bad(`Invalid ${field}`);
  const s = String(v ?? '').trim().replace(/\s+/g, ' ');
  if (!s) { if (required) throw bad(`${field} is required`); return null; }
  if (s.length > max) throw bad(`${field} is too long (at most ${max} characters)`);
  return s;
};
const MAX_ROWS = 2000;
const NO_RE = /^[A-Za-z0-9][A-Za-z0-9._/-]{0,19}$/;
const key = (s) => String(s ?? '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
const FIELDS = [['name', 'Name'], ['name_en', 'Name in English'], ['job_title', 'Job'], ['department', 'Department'], ['branch_id', 'Branch'], ['workplace', 'Workplace'], ['note', 'Note']];

const SELECT = `SELECT s.*, b.branch_name, b.branch_code FROM staff s LEFT JOIN branches b ON b.id=s.branch_id`;
const place = (r) => (r.branch_id ? r.branch_name : r.workplace) || null;
const view = (r) => ({ ...r, place: place(r) });

// Where someone works is either one of the system's branches or another place (head office, call
// center…). Names in a file are matched to branches by name; the ones that do not match are
// decided once by the administrator and remembered.
function placeMap(db) { try { return JSON.parse(db.prepare("SELECT value FROM app_meta WHERE key='staff.place_map'").get()?.value || '{}'); } catch { return {}; } }
function branches(db) { return db.prepare('SELECT id, branch_code, branch_name, active FROM branches ORDER BY branch_name').all(); }

function clean(db, b, cur) {
  const o = {
    staff_no: text(b.staff_no, 'Staff number', 20, true),
    name: text(b.name, 'Name', 120, true),
    name_en: text(b.name_en, 'Name in English', 120),
    job_title: text(b.job_title, 'Job', 80),
    department: text(b.department, 'Department', 80),
    workplace: text(b.workplace, 'Workplace', 80),
    note: text(b.note, 'Note', 500),
    branch_id: b.branch_id === '' || b.branch_id == null ? null : id(b.branch_id, 'branch'),
  };
  if (!NO_RE.test(o.staff_no)) throw bad('The staff number may only have letters, numbers and - . / (at most 20 characters)');
  if (o.branch_id) { if (!db.prepare('SELECT 1 FROM branches WHERE id=?').get(o.branch_id)) throw bad('Invalid branch'); o.workplace = null; }
  const dup = db.prepare('SELECT id FROM staff WHERE staff_no=? COLLATE NOCASE AND id<>?').get(o.staff_no, cur?.id ?? 0);
  if (dup) throw conflict(`Staff number ${o.staff_no} is already used`);
  return o;
}

function listStaff(db, user, f = {}) {
  schedOnly(user);
  const where = [], p = [];
  const status = f.status === 'left' ? 'LEFT' : f.status === 'all' ? null : 'ACTIVE';
  if (status) { where.push('s.status=?'); p.push(status); }
  if (f.job) { where.push('s.job_title=?'); p.push(String(f.job).slice(0, 80)); }
  if (f.department) { where.push('s.department=?'); p.push(String(f.department).slice(0, 80)); }
  if (f.place) { const v = String(f.place); if (/^b\d+$/.test(v)) { where.push('s.branch_id=?'); p.push(Number(v.slice(1))); } else if (v === 'none') where.push('s.branch_id IS NULL AND s.workplace IS NULL'); else { where.push('s.branch_id IS NULL AND s.workplace=?'); p.push(v.slice(2, 82)); } }
  if (f.search) { const q = `%${String(f.search).trim().slice(0, 60).replace(/[%_\\]/g, (c) => '\\' + c)}%`; where.push("(s.staff_no LIKE ? ESCAPE '\\' OR s.name LIKE ? ESCAPE '\\' OR s.name_en LIKE ? ESCAPE '\\')"); p.push(q, q, q); }
  const rows = db.prepare(`${SELECT} ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY s.staff_no COLLATE NOCASE LIMIT 5000`).all(...p).map(view);
  const all = db.prepare(`${SELECT}`).all();
  const count = (list, fn) => { const m = new Map(); for (const r of list) { const k = fn(r) || ''; m.set(k, (m.get(k) || 0) + 1); } return [...m].map(([name, n]) => ({ name, n })).sort((a, b) => b.n - a.n || a.name.localeCompare(b.name)); };
  const active = all.filter((r) => r.status === 'ACTIVE');
  const places = new Map();
  for (const r of all) { const k = r.branch_id ? `b${r.branch_id}` : r.workplace ? `w:${r.workplace}` : null; if (k) places.set(k, place(r)); }
  return {
    staff: rows,
    summary: { total: all.length, active: active.length, left: all.length - active.length, by_department: count(active, (r) => r.department), by_job: count(active, (r) => r.job_title), by_place: count(active, place),
      last_import: db.prepare('SELECT i.file_name, i.imported_at, u.name AS by_name FROM staff_imports i JOIN users u ON u.id=i.imported_by ORDER BY i.id DESC LIMIT 1').get() || null },
    options: { jobs: [...new Set(all.map((r) => r.job_title).filter(Boolean))].sort(), departments: [...new Set(all.map((r) => r.department).filter(Boolean))].sort(),
      places: [...places].map(([value, label]) => ({ value, label })).sort((a, b) => a.label.localeCompare(b.label)) },
  };
}
function staffOptions(db, user) {
  schedOnly(user);
  const d = (col) => db.prepare(`SELECT DISTINCT ${col} AS v FROM staff WHERE ${col} IS NOT NULL ORDER BY 1`).all().map((r) => r.v);
  return { branches: branches(db), jobs: d('job_title'), departments: d('department'), workplaces: d('workplace') };
}
function getStaff(db, user, sid) {
  schedOnly(user);
  const r = db.prepare(`${SELECT} WHERE s.id=?`).get(id(sid, 'person'));
  if (!r) throw notFound('Person not found');
  const history = db.prepare(`SELECT a.at, a.action, a.summary, a.details, u.name AS by_name FROM audit_log a LEFT JOIN users u ON u.id=a.user_id WHERE a.entity='staff' AND a.entity_id=? ORDER BY a.id DESC LIMIT 200`).all(r.id)
    .map((h) => ({ ...h, details: h.details ? JSON.parse(h.details) : null }));
  return { ...view(r), history, facts: require('./stafffacts').internal.factsOf(db, r.id) };
}
const shown = (db, f, v) => (f === 'branch_id' ? (v ? db.prepare('SELECT branch_name FROM branches WHERE id=?').get(v)?.branch_name ?? null : null) : v ?? null);
function diff(db, cur, next) {
  return FIELDS.filter(([f]) => (cur[f] ?? null) !== (next[f] ?? null)).map(([f, label]) => ({ field: label, from: shown(db, f, cur[f]), to: shown(db, f, next[f]) }));
}
function createStaff(db, user, body) {
  admOnly(user);
  return db.tx(() => {
    const o = clean(db, body), t = now();
    const sid = lastId(db.prepare('INSERT INTO staff (staff_no, name, name_en, job_title, department, branch_id, workplace, note, status, created_by, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)')
      .run(o.staff_no, o.name, o.name_en, o.job_title, o.department, o.branch_id, o.workplace, o.note, 'ACTIVE', user.id, t, t));
    audit(db, user, 'STAFF_ADDED', 'staff', sid, `Staff ${o.staff_no} added`);
    return { id: sid };
  });
}
function updateStaff(db, user, sid, body) {
  admOnly(user);
  return db.tx(() => {
    const cur = db.prepare('SELECT * FROM staff WHERE id=?').get(id(sid, 'person'));
    if (!cur) throw notFound('Person not found');
    const o = clean(db, body, cur);
    const changes = diff(db, cur, o);
    if (o.staff_no !== cur.staff_no) changes.unshift({ field: 'Staff number', from: cur.staff_no, to: o.staff_no });
    if (!changes.length) return { id: cur.id, changed: false };
    db.prepare('UPDATE staff SET staff_no=?, name=?, name_en=?, job_title=?, department=?, branch_id=?, workplace=?, note=?, updated_at=? WHERE id=?')
      .run(o.staff_no, o.name, o.name_en, o.job_title, o.department, o.branch_id, o.workplace, o.note, now(), cur.id);
    audit(db, user, 'STAFF_CHANGED', 'staff', cur.id, `Staff ${o.staff_no} changed: ${changes.map((c) => c.field).join(', ')}`, { changes });
    return { id: cur.id, changed: true };
  });
}
// Someone leaves: the record stays, marked LEFT with the last day, and an employee login (self-service on their own phone) is
// switched off and signed out. Head-office logins linked to the person are left to the administrator.
function endEmployment(db, user, cur, on, reason, how) {
  db.prepare("UPDATE staff SET status='LEFT', left_on=?, left_reason=?, updated_at=? WHERE id=?").run(on, reason, now(), cur.id);
  for (const u of db.prepare("SELECT u.id FROM hr_logins l JOIN users u ON u.id=l.user_id WHERE l.staff_id=? AND u.role='EMPLOYEE' AND u.active=1").all(cur.id)) {
    db.prepare('UPDATE users SET active=0 WHERE id=?').run(u.id);
    db.prepare('DELETE FROM sessions WHERE user_id=?').run(u.id);
  }
  audit(db, user, 'STAFF_LEFT', 'staff', cur.id, `Staff ${cur.staff_no} marked as left on ${on}${how ? ` (${how})` : ''}`, { left_on: on, reason });
}
function markLeft(db, user, sid, body) {
  admOnly(user);
  return db.tx(() => {
    const cur = db.prepare('SELECT * FROM staff WHERE id=?').get(id(sid, 'person'));
    if (!cur) throw notFound('Person not found');
    if (cur.status === 'LEFT') throw conflict('This person is already marked as left');
    const on = reqDate(body.left_on, 'date');
    if (on > today()) throw bad('The leaving date cannot be in the future');
    const reason = text(body.reason, 'Reason', 300);
    endEmployment(db, user, cur, on, reason, null);
    return { id: cur.id };
  });
}
// A final settlement approved or paid (hrpay.js): the person is marked as left on the settlement's last day, once that day has
// come. Someone already marked as left keeps their own date; the caller shows the difference.
function leftBySettlement(db, user, sid, lastDay, reason) {
  const cur = db.prepare('SELECT * FROM staff WHERE id=?').get(sid);
  if (!cur || cur.status === 'LEFT' || lastDay > today()) return cur ? { marked: cur.status === 'LEFT', left_on: cur.left_on } : null;
  endEmployment(db, user, cur, lastDay, reason, 'final settlement');
  return { marked: true, left_on: lastDay };
}
function returnStaff(db, user, sid, body) {
  admOnly(user);
  return db.tx(() => {
    const cur = db.prepare('SELECT * FROM staff WHERE id=?').get(id(sid, 'person'));
    if (!cur) throw notFound('Person not found');
    if (cur.status !== 'LEFT') throw conflict('This person is not marked as left');
    const reason = text(body.reason, 'Reason', 300, true);
    db.prepare("UPDATE staff SET status='ACTIVE', left_on=NULL, left_reason=NULL, updated_at=? WHERE id=?").run(now(), cur.id);
    audit(db, user, 'STAFF_RETURNED', 'staff', cur.id, `Staff ${cur.staff_no} is active again`, { was_left_on: cur.left_on, was_reason: cur.left_reason, reason });
    return { id: cur.id };
  });
}

// ───────────────────────── import from the owner's file ─────────────────────────
// Adds new people and updates the ones whose details changed. It never removes anyone, never
// changes who has left, and never touches people who are not in the file.
function evaluate(db, rows, choices) {
  if (!Array.isArray(rows) || !rows.length) throw bad('The file has no rows');
  if (rows.length > MAX_ROWS) throw bad(`The file has too many rows (at most ${MAX_ROWS})`);
  const br = branches(db), byKey = new Map(br.map((b) => [key(b.branch_name), b])), byId = new Map(br.map((b) => [b.id, b]));
  const saved = placeMap(db), picked = choices && typeof choices === 'object' && !Array.isArray(choices) ? choices : {};
  const have = new Map(db.prepare('SELECT * FROM staff').all().map((r) => [r.staff_no.toLowerCase(), r]));
  const seen = new Map(), unknown = new Map(), out = [];
  const resolve = (name) => {
    const k = key(name);
    if (byKey.has(k)) return { branch_id: byKey.get(k).id, workplace: null };
    const c = Object.prototype.hasOwnProperty.call(picked, k) ? picked[k] : Object.prototype.hasOwnProperty.call(saved, k) ? saved[k] : undefined;
    if (c === 0 || c === '0') return { branch_id: null, workplace: name };
    if (c != null && byId.has(Number(c))) return { branch_id: Number(c), workplace: null };
    return null;
  };
  rows.forEach((raw, i) => {
    const r = { row_number: i + 1, staff_no: null, name: null, errors: [], changes: [], outcome: 'REJECTED' };
    out.push(r);
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) { r.errors.push('Could not read this row'); return; }
    const get = (f, label, max, req) => { try { return text(raw[f], label, max, req); } catch (e) { r.errors.push(e.message); return null; } };
    r.staff_no = get('staff_no', 'Staff number', 20, true); r.name = get('name', 'Name', 120, true);
    const next = { name: r.name, name_en: get('name_en', 'Name in English', 120), job_title: get('job_title', 'Job', 80), department: get('department', 'Department', 80), branch_id: null, workplace: null };
    const loc = get('location', 'Workplace', 80);
    if (r.staff_no && !NO_RE.test(r.staff_no)) r.errors.push('The staff number may only have letters, numbers and - . / (at most 20 characters)');
    if (r.staff_no) { const k = r.staff_no.toLowerCase(); if (seen.has(k)) r.errors.push(`This staff number appears more than once in the file (rows ${seen.get(k)} and ${r.row_number})`); else seen.set(k, r.row_number); }
    if (loc) { const hit = resolve(loc); if (hit) Object.assign(next, hit); else { const k = key(loc); unknown.set(k, { key: k, name: loc, rows: (unknown.get(k)?.rows || 0) + 1 }); r.pending = true; } }
    r.place = next.branch_id ? byId.get(next.branch_id).branch_name : loc;
    r.job_title = next.job_title; r.department = next.department;
    if (r.errors.length) return;
    const cur = have.get(r.staff_no.toLowerCase());
    r.next = next;
    if (!cur) { r.outcome = 'CREATED'; return; }
    r.staff_id = cur.id;
    // an empty value in the file never wipes what is already recorded
    for (const f of ['name_en', 'job_title', 'department']) if (next[f] == null) next[f] = cur[f];
    if (!loc) { next.branch_id = cur.branch_id; next.workplace = cur.workplace; }
    r.changes = r.pending ? [] : diff(db, cur, { ...next, note: cur.note });
    r.outcome = r.changes.length ? 'UPDATED' : 'UNCHANGED';
    if (cur.status === 'LEFT') r.left = true;
  });
  const n = (o) => out.filter((r) => r.outcome === o).length;
  const inFile = new Set(seen.keys());
  return { rows: out, unknown_places: [...unknown.values()], branches: br.filter((b) => b.active),
    summary: { total: out.length, created: n('CREATED'), updated: n('UPDATED'), unchanged: n('UNCHANGED'), rejected: n('REJECTED'), not_in_file: [...have.keys()].filter((k) => !inFile.has(k)).length } };
}
function importStaff(db, user, body) {
  admOnly(user);
  const file = text(body.file_name, 'File name', 200, true);
  const ev = evaluate(db, body.rows, body.places);
  if (body.confirm !== true) return { saved: false, ...ev };
  if (ev.unknown_places.length) throw bad('Choose where each workplace belongs before importing');
  if (ev.summary.created + ev.summary.updated + ev.summary.unchanged === 0) throw bad('There are no valid rows to import');
  return db.tx(() => {
    const t = now(), s = ev.summary;
    const impId = lastId(db.prepare('INSERT INTO staff_imports (file_name, total_rows, created_count, updated_count, unchanged_count, rejected_count, imported_by, imported_at) VALUES (?,?,?,?,?,?,?,?)')
      .run(file, s.total, s.created, s.updated, s.unchanged, s.rejected, user.id, t));
    for (const r of ev.rows) {
      if (r.outcome === 'CREATED') {
        const sid = lastId(db.prepare('INSERT INTO staff (staff_no, name, name_en, job_title, department, branch_id, workplace, status, created_by, created_import_id, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)')
          .run(r.staff_no, r.next.name, r.next.name_en, r.next.job_title, r.next.department, r.next.branch_id, r.next.workplace, 'ACTIVE', user.id, impId, t, t));
        audit(db, user, 'STAFF_ADDED', 'staff', sid, `Staff ${r.staff_no} added from ${file}`);
      } else if (r.outcome === 'UPDATED') {
        db.prepare('UPDATE staff SET name=?, name_en=?, job_title=?, department=?, branch_id=?, workplace=?, updated_at=? WHERE id=?').run(r.next.name, r.next.name_en, r.next.job_title, r.next.department, r.next.branch_id, r.next.workplace, t, r.staff_id);
        audit(db, user, 'STAFF_CHANGED', 'staff', r.staff_id, `Staff ${r.staff_no} changed from ${file}: ${r.changes.map((c) => c.field).join(', ')}`, { changes: r.changes });
      }
    }
    // remember the choices so the next file does not ask again
    const map = placeMap(db), valid = new Set(branches(db).map((b) => b.id));
    for (const [k, v] of Object.entries(body.places && typeof body.places === 'object' ? body.places : {})) if (/^[\p{L}\p{N}]{1,80}$/u.test(k) && (Number(v) === 0 || valid.has(Number(v)))) map[k] = Number(v);
    db.prepare("INSERT INTO app_meta (key, value) VALUES ('staff.place_map', ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").run(JSON.stringify(map));
    audit(db, user, 'STAFF_IMPORTED', 'staff_import', impId, `Staff imported from ${file}: ${s.created} new, ${s.updated} updated, ${s.unchanged} unchanged, ${s.rejected} rejected`);
    return { saved: true, import_id: impId, summary: s };
  });
}
function listImports(db, user) {
  admOnly(user);
  return { imports: db.prepare('SELECT i.*, u.name AS by_name FROM staff_imports i JOIN users u ON u.id=i.imported_by ORDER BY i.id DESC LIMIT 200').all() };
}

// Shared with the staffing facts (stage 2): turns a place name from a file into a branch or another workplace.
function placeResolver(db, choices) {
  const br = branches(db), byKey = new Map(br.map((b) => [key(b.branch_name), b])), byId = new Map(br.map((b) => [b.id, b]));
  const saved = placeMap(db), picked = choices && typeof choices === 'object' && !Array.isArray(choices) ? choices : {}, unknown = new Map();
  const resolve = (name) => {
    const k = key(name);
    if (!k) return null;
    if (byKey.has(k)) return { branch_id: byKey.get(k).id, workplace: null };
    const c = Object.prototype.hasOwnProperty.call(picked, k) ? picked[k] : Object.prototype.hasOwnProperty.call(saved, k) ? saved[k] : undefined;
    if (c === 0 || c === '0') return { branch_id: null, workplace: String(name).trim().replace(/\s+/g, ' ').slice(0, 80) };
    if (c != null && c !== '' && byId.has(Number(c))) return { branch_id: Number(c), workplace: null };
    unknown.set(k, { key: k, name: String(name).slice(0, 80), rows: (unknown.get(k)?.rows || 0) + 1 });
    return null;
  };
  const remember = () => {
    const map = placeMap(db);
    for (const [k, v] of Object.entries(picked)) if (/^[\p{L}\p{N}]{1,80}$/u.test(k) && (Number(v) === 0 || byId.has(Number(v)))) map[k] = Number(v);
    db.prepare("INSERT INTO app_meta (key, value) VALUES ('staff.place_map', ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").run(JSON.stringify(map));
  };
  return { resolve, remember, unknown: () => [...unknown.values()], branches: br, byId };
}

module.exports = { internal: { admOnly, schedOnly, text, lastId, branches, placeResolver, key, NO_RE, SELECT, view }, listStaff, staffOptions, getStaff, createStaff, updateStaff, markLeft, leftBySettlement, returnStaff, importStaff, listImports };
