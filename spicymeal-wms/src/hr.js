'use strict';
// HR: employee files and documents, logins, workplaces on the map, phones, settings, and the request flow
// (direct manager first, then HR) used by leave, attendance fixes, overtime, advances and letters.
//
// Who sees what (checked here, whatever the screen shows):
//   • HR Manager: everything in HR.
//   • CFO and Accountant: pay, payroll and reports; they change nothing in people's files.
//   • Administrator: people's files without pay, logins and managers; never salaries.
//   • A direct manager: their own team's attendance and requests, never pay.
//   • Everyone with a link to the staff list: their own file, attendance, leave, payslips and requests.
const crypto = require('node:crypto');
const S = require('./services');
const { putFile, readFile, removeFile } = require('./filestore');
const { hashPassword } = require('./crypto');
const N = require('./notify');

const { AppError, bad, notFound, conflict, id, audit, now, today, addDays } = S;
const HR = 'HR_MANAGER', CFO = 'CFO', ACC = 'ACCOUNTANT', ADM = 'ADMIN', EMP = 'EMPLOYEE';
const PAY_READERS = [HR, CFO, ACC];
const FILE_READERS = [HR, CFO, ACC, ADM];

const isHr = (u) => u.role === HR;
const hrOnly = (u) => { if (!isHr(u)) throw new AppError(403, 'Only HR can do this'); };
const canReadFiles = (u) => FILE_READERS.includes(u.role);
const canReadPay = (u) => PAY_READERS.includes(u.role);
const lastId = (r) => Number(r.lastInsertRowid);

// ───────────────────────── small helpers ─────────────────────────
function txt(v, field, max, required = false) {
  if (v !== undefined && v !== null && typeof v !== 'string' && typeof v !== 'number') throw bad(`Invalid ${field}`);
  const s = String(v ?? '').trim().replace(/\s+/g, ' ');
  if (!s) { if (required) throw bad(`${field} is required`); return null; }
  if (s.length > max) throw bad(`${field} is too long (at most ${max} characters)`);
  return s;
}
const isDate = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s + 'T00:00:00Z')) && new Date(s + 'T00:00:00Z').toISOString().slice(0, 10) === s;
function optDate(v, field) {
  if (v === undefined || v === null || v === '') return null;
  if (!isDate(v)) throw bad(`Invalid ${field}`);
  return v;
}
function reqDay(v, field) { if (!isDate(v)) throw bad(`Invalid ${field}`); return v; }
const isMonth = (m) => typeof m === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(m);
function reqMonth(m) { if (!isMonth(m)) throw bad('Invalid month'); return m; }
const monthStart = (m) => `${m}-01`;
const monthEnd = (m) => { const [y, mo] = m.split('-').map(Number); return new Date(Date.UTC(y, mo, 0)).toISOString().slice(0, 10); };
const nextMonth = (m) => { const [y, mo] = m.split('-').map(Number); return new Date(Date.UTC(y, mo, 1)).toISOString().slice(0, 7); };
const prevMonth = (m) => { const [y, mo] = m.split('-').map(Number); return new Date(Date.UTC(y, mo - 2, 1)).toISOString().slice(0, 7); };
const daysBetween = (a, b) => Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 864e5); // b − a
function eachDay(from, to) { const out = []; for (let d = from; d <= to; d = addDays(d, 1)) out.push(d); return out; }
const weekday = (d) => new Date(d + 'T00:00:00Z').getUTCDay(); // 0 Sunday … 6 Saturday
// Riyadh is UTC+3 all year.
const riyadhDay = (iso) => new Date(Date.parse(iso) + 3 * 3600e3).toISOString().slice(0, 10);
const riyadhTime = (iso) => new Date(Date.parse(iso) + 3 * 3600e3).toISOString().slice(11, 16);
const at = (day, hhmm) => Date.parse(`${day}T${hhmm}:00+03:00`);
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
function optTime(v, field) { if (v === undefined || v === null || v === '') return null; if (!HHMM.test(String(v))) throw bad(`Invalid ${field} (HH:MM)`); return String(v); }
function sarToH(v, field, { required = false } = {}) {
  const h = S.money(v, field);
  if (h === null && required) throw bad(`${field} is required`);
  return h;
}
const J = (s, d) => { try { return s ? JSON.parse(s) : d; } catch { return d; } };
const IBAN = /^SA\d{22}$/;

// ───────────────────────── settings ─────────────────────────
// Defaults are the decisions in the requirements; HR can change each one. GOSI rates are kept here so they can be
// put right when the law changes; HR must confirm them before the first payroll.
const SETTING_DEFAULTS = {
  grace_min: 10,                 // late only after this many minutes
  early_min: 10,                 // left early when out this many minutes before the end
  missing_after_h: 4,            // no clock out this many hours after the shift ends: missing punch
  extra_min: 30,                 // clock out this many minutes after the end: extra time (overtime only if approved)
  radius_m: 100,                 // default distance from the workplace pin
  fix_days: 3,                   // a fix can be asked for within this many days
  ot_cap_h: 20,                  // overtime hours a month before a warning
  ot_rate_pct: 150,              // hourly wage + 50% of the basic hourly wage
  late_deduct: false,            // lateness is not taken from pay unless HR switches it on
  late_free_min: 60,             // minutes of lateness a month that are not deducted
  day_hours: 8,                  // working hours a day, for the hourly wage
  doc_alert_days: [60, 30, 7],
  gosi_saudi_emp_pct: 9.75,      // employee share for Saudis (annuities 9% + unemployment 0.75%)
  gosi_saudi_er_pct: 11.75,      // company share for Saudis (annuities 9% + hazards 2% + unemployment 0.75%)
  gosi_other_er_pct: 2,          // company share for non-Saudis (occupational hazards)
  gosi_other_emp_pct: 0,
  gosi_min_wage: 1500,           // SAR, contributable wage floor
  gosi_max_wage: 45000,          // SAR, contributable wage ceiling
  advance_cfo_over: 5000,        // SAR: advances above this need the CFO as well
  advance_max_months: 12,
  carry_max_days: 30,            // unused annual leave a person can carry into the next service year; days above it stay due, but only HR can grant them
  company_name: 'First Taste Company',
  company_name_ar: 'شركة الطعم الأول',
  letter_signatory: '',
};
function settings(db) {
  const saved = J(db.prepare("SELECT value FROM app_meta WHERE key='hr.settings'").get()?.value, {});
  return { ...SETTING_DEFAULTS, ...saved };
}
function getSettings(db, user) {
  if (![HR, CFO, ACC, ADM].includes(user.role)) throw new AppError(403, 'HR access only');
  return { settings: settings(db), defaults: SETTING_DEFAULTS };
}
function saveSettings(db, user, body) {
  hrOnly(user);
  const cur = settings(db), next = { ...cur };
  for (const [k, def] of Object.entries(SETTING_DEFAULTS)) {
    if (body[k] === undefined) continue;
    if (typeof def === 'boolean') next[k] = body[k] === true || body[k] === 1 || body[k] === '1' || body[k] === 'true';
    else if (typeof def === 'number') {
      const n = Number(body[k]);
      if (!Number.isFinite(n) || n < 0 || n > 1e6) throw bad(`Invalid value for ${k}`);
      next[k] = n;
    } else if (Array.isArray(def)) {
      const a = (Array.isArray(body[k]) ? body[k] : String(body[k]).split(',')).map(Number).filter((n) => Number.isInteger(n) && n > 0 && n <= 365);
      next[k] = [...new Set(a)].sort((x, y) => y - x).slice(0, 5);
    } else next[k] = txt(body[k], k, 200) ?? '';
  }
  db.prepare("INSERT INTO app_meta (key, value) VALUES ('hr.settings', ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").run(JSON.stringify(next));
  const changed = Object.keys(next).filter((k) => JSON.stringify(next[k]) !== JSON.stringify(cur[k]));
  if (changed.length) audit(db, user, 'HR_SETTINGS', 'hr', null, `HR settings changed: ${changed.join(', ')}`, Object.fromEntries(changed.map((k) => [k, { from: cur[k], to: next[k] }])));
  return { settings: next };
}

// ───────────────────────── leave types: Saudi Labor Law defaults ─────────────────────────
// These figures are the starting point agreed in the requirements; HR confirms or changes them before go-live.
const LEAVE_DEFAULTS = [
  // code, name, Arabic, days, days after 5 years, per, pay, counts, needs a document, min service months, gender
  ['ANNUAL', 'Annual leave', 'إجازة سنوية', 21, 30, 'YEAR', 'FULL', 'WORK', 0, 0, null],
  ['SICK', 'Sick leave', 'إجازة مرضية', 120, null, 'YEAR', 'SICK', 'CAL', 1, 0, null],
  ['MATERNITY', 'Maternity leave', 'إجازة وضع', 84, null, 'EVENT', 'FULL', 'CAL', 1, 0, 'F'],
  ['PATERNITY', 'Birth of a child', 'إجازة مولود', 3, null, 'EVENT', 'FULL', 'WORK', 1, 0, 'M'],
  ['MARRIAGE', 'Marriage', 'إجازة زواج', 5, null, 'EVENT', 'FULL', 'WORK', 1, 0, null],
  ['BEREAVEMENT', 'Bereavement', 'إجازة وفاة', 5, null, 'EVENT', 'FULL', 'WORK', 0, 0, null],
  ['HAJJ', 'Hajj', 'إجازة حج', 15, null, 'ONCE', 'FULL', 'CAL', 1, 24, null],
  ['EXAM', 'Exam leave', 'إجازة امتحان', 0, null, 'EVENT', 'FULL', 'WORK', 1, 0, null],
  ['UNPAID', 'Unpaid leave', 'إجازة بدون راتب', 0, null, 'EVENT', 'UNPAID', 'CAL', 0, 0, null],
];
function ensureHr(db) {
  if (db.prepare('SELECT COUNT(*) n FROM hr_leave_types').get().n) return false;
  const ins = db.prepare('INSERT INTO hr_leave_types (code, name, name_ar, days, days_after5, per, pay, counts, needs_doc, min_service_months, gender, sort, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)');
  LEAVE_DEFAULTS.forEach((r, i) => ins.run(...r, i + 1, now()));
  return true;
}

// ───────────────────────── who is who ─────────────────────────
const staffRow = (db, sid) => db.prepare(`SELECT s.*, b.branch_name FROM staff s LEFT JOIN branches b ON b.id=s.branch_id WHERE s.id=?`).get(sid);
function staffOf(db, user) {
  const r = db.prepare('SELECT staff_id FROM hr_logins WHERE user_id=?').get(user.id);
  return r ? r.staff_id : null;
}
function myStaff(db, user) {
  const sid = staffOf(db, user);
  if (!sid) throw new AppError(403, 'Your login is not linked to a person in the staff list. Ask HR to link it.');
  return sid;
}
const loginsOf = (db, sid) => db.prepare('SELECT u.id FROM hr_logins l JOIN users u ON u.id=l.user_id WHERE l.staff_id=? AND u.active=1').all(sid).map((r) => r.id);
const managerOf = (db, sid) => db.prepare('SELECT manager_staff_id FROM hr_profiles WHERE staff_id=?').get(sid)?.manager_staff_id ?? null;
// A manager sees their team's files and requests, so a demo login (src/inbox.js) never manages, or reports to, a real person.
// `demo` is the side this person is on, or is about to be on; someone without a login counts as real.
const isDemo = (db, sid) => (db.prepare('SELECT 1 FROM hr_logins l JOIN users u ON u.id=l.user_id WHERE l.staff_id=? AND u.demo=1').get(sid) ? 1 : 0);
function assertSameSide(db, sid, demo, manager = managerOf(db, sid)) {
  const reports = db.prepare('SELECT staff_id FROM hr_profiles WHERE manager_staff_id=?').all(sid).map((r) => r.staff_id);
  if ([manager, ...reports].some((x) => x && isDemo(db, x) !== demo)) throw bad('A demo account and real staff cannot manage each other. Change the direct manager in HR first.');
}
// the people who report to this person (directly)
const teamOf = (db, sid) => db.prepare("SELECT p.staff_id FROM hr_profiles p JOIN staff s ON s.id=p.staff_id WHERE p.manager_staff_id=? AND s.status='ACTIVE'").all(sid).map((r) => r.staff_id);
const isManagerOf = (db, user, sid) => { const me = staffOf(db, user); return !!me && managerOf(db, sid) === me; };
const hrUsers = (db) => N.roleUsers(db, HR);
// May this login see this person's attendance and requests (not pay)?
function canSeePerson(db, user, sid) {
  if (isHr(user) || canReadFiles(user)) return true;
  const me = staffOf(db, user);
  return !!me && (me === sid || managerOf(db, sid) === me);
}
function assertSee(db, user, sid) { if (!canSeePerson(db, user, sid)) throw notFound('Not found'); }
// Leave papers (medical reports) are health data: HR, the CFO and the person, never the direct manager.
const canOpenLeaveDoc = (db, user, sid) => isHr(user) || user.role === CFO || staffOf(db, user) === sid;

// Pay seen by anyone but the person themself is written down.
function logPayView(db, user, sid, what) {
  if (staffOf(db, user) === sid) return;
  db.prepare('INSERT INTO hr_pay_views (staff_id, what, by_user, at) VALUES (?,?,?,?)').run(sid, what, user.id, now());
}

// ───────────────────────── reference photo ─────────────────────────
// Same people as the clock-in selfies: HR, the person's direct manager and the person. Only HR sets or removes it.
const MAX_PHOTO = 1.5e6;
const maySeePhoto = (db, user, sid) => isHr(user) || isManagerOf(db, user, sid) || staffOf(db, user) === sid;
/** When the reference photo was set (also used to make its address change when it is replaced), or null. */
const hasPhoto = (db, sid) => db.prepare('SELECT set_at FROM hr_photos WHERE staff_id=?').get(sid)?.set_at || null;
function setPhoto(db, user, sidRaw, body) {
  hrOnly(user);
  const sid = id(sidRaw, 'person');
  if (!staffRow(db, sid)) throw notFound('Not found');
  const data = body && body.photo;
  if (typeof data !== 'string' || !data) throw bad('Choose a photo');
  const buf = Buffer.from(data.replace(/^data:[^,]*,/, ''), 'base64');
  const isJpeg = buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  const isPng = buf.length > 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  if (!isJpeg && !isPng) throw bad('The photo must be a JPEG or PNG picture');
  if (buf.length > MAX_PHOTO) throw new AppError(413, 'The photo is too large (at most 1.5 MB)');
  const name = `hr-photo-${sid}-${crypto.randomBytes(8).toString('hex')}.${isJpeg ? 'jpg' : 'png'}`;
  db.tx(() => {
    putFile(db, name, buf);
    const old = db.prepare('SELECT file_name FROM hr_photos WHERE staff_id=?').get(sid)?.file_name;
    db.prepare('INSERT INTO hr_photos (staff_id, file_name, set_by, set_at) VALUES (?,?,?,?) ON CONFLICT(staff_id) DO UPDATE SET file_name=excluded.file_name, set_by=excluded.set_by, set_at=excluded.set_at').run(sid, name, user.id, now());
    audit(db, user, 'HR_PHOTO', 'hr_person', sid, old ? 'Reference photo replaced' : 'Reference photo added');
    if (old) removeFile(db, old); // a face photo is personal data: the old picture is not kept
  });
  return { ok: true };
}
function removePhoto(db, user, sidRaw) {
  hrOnly(user);
  const sid = id(sidRaw, 'person');
  const old = db.prepare('SELECT file_name FROM hr_photos WHERE staff_id=?').get(sid)?.file_name;
  if (!old) throw notFound('Not found');
  db.tx(() => {
    db.prepare('DELETE FROM hr_photos WHERE staff_id=?').run(sid);
    audit(db, user, 'HR_PHOTO', 'hr_person', sid, 'Reference photo removed');
    removeFile(db, old);
  });
  return { ok: true };
}
function getPhoto(db, user, sidRaw) {
  const sid = id(sidRaw, 'person');
  const r = db.prepare('SELECT file_name FROM hr_photos WHERE staff_id=?').get(sid);
  if (!r || !maySeePhoto(db, user, sid)) throw notFound('Not found');
  const f = readFile(db, r.file_name);
  if (!f) throw notFound('Not found');
  return { ...f, mime: r.file_name.endsWith('.png') ? 'image/png' : 'image/jpeg' };
}

// ───────────────────────── employee files ─────────────────────────
const PROFILE_FIELDS = ['name_ar', 'nationality', 'saudi', 'birth_date', 'gender', 'mobile', 'emergency_name', 'emergency_phone', 'id_number', 'passport_no', 'border_no',
  'manager_staff_id', 'start_date', 'probation_end', 'contract_type', 'contract_start', 'contract_end', 'weekly_hours', 'work_start', 'work_end', 'work_days', 'bank_name', 'iban', 'gosi_no', 'gosi_date', 'geo_free'];
const PROFILE_LABEL = { name_ar: 'Name in Arabic', nationality: 'Nationality', saudi: 'Saudi', birth_date: 'Date of birth', gender: 'Gender', mobile: 'Mobile', emergency_name: 'Emergency contact',
  emergency_phone: 'Emergency phone', id_number: 'ID / Iqama number', passport_no: 'Passport number', border_no: 'Border number', manager_staff_id: 'Direct manager', start_date: 'Start date',
  probation_end: 'Probation ends', contract_type: 'Contract type', contract_start: 'Contract start', contract_end: 'Contract end', weekly_hours: 'Hours a week', work_start: 'Usual start',
  work_end: 'Usual end', work_days: 'Working days', bank_name: 'Bank', iban: 'IBAN', gosi_no: 'GOSI number', gosi_date: 'GOSI registration date', geo_free: 'Can clock in anywhere' };
function cleanProfile(db, sid, b, cur) {
  const o = { ...(cur || {}) };
  const set = (k, v) => { if (b[k] !== undefined) o[k] = v(b[k]); };
  set('name_ar', (v) => txt(v, 'Name in Arabic', 120));
  set('nationality', (v) => txt(v, 'Nationality', 60));
  set('saudi', (v) => (v === true || v === 1 || v === '1' || v === 'true' ? 1 : 0));
  set('birth_date', (v) => optDate(v, 'date of birth'));
  set('gender', (v) => { if (v === '' || v == null) return null; if (!['M', 'F'].includes(v)) throw bad('Invalid gender'); return v; });
  set('mobile', (v) => txt(v, 'Mobile', 30));
  set('emergency_name', (v) => txt(v, 'Emergency contact', 120));
  set('emergency_phone', (v) => txt(v, 'Emergency phone', 30));
  set('id_number', (v) => { const s = txt(v, 'ID / Iqama number', 20); if (s && !/^[12]\d{9}$/.test(s)) throw bad('The ID or Iqama number has 10 digits and starts with 1 (Saudi) or 2 (resident)'); return s; });
  set('passport_no', (v) => txt(v, 'Passport number', 30));
  set('border_no', (v) => txt(v, 'Border number', 30));
  set('manager_staff_id', (v) => {
    if (v === '' || v == null) return null;
    const m = id(v, 'manager');
    if (m === sid) throw bad('A person cannot be their own manager');
    if (!db.prepare("SELECT 1 FROM staff WHERE id=? AND status='ACTIVE'").get(m)) throw bad('Choose a current member of staff as the manager');
    // no circles: the chosen manager must not report (at any level) to this person
    for (let x = m, n = 0; x && n < 50; n++) { x = managerOf(db, x); if (x === sid) throw bad('That would make a circle: the chosen manager reports to this person'); }
    if (m !== managerOf(db, sid)) assertSameSide(db, sid, isDemo(db, sid), m);
    return m;
  });
  for (const k of ['start_date', 'probation_end', 'contract_start', 'contract_end', 'gosi_date']) set(k, (v) => optDate(v, PROFILE_LABEL[k].toLowerCase()));
  set('contract_type', (v) => { if (v === '' || v == null) return null; if (!['FIXED', 'OPEN'].includes(v)) throw bad('Invalid contract type'); return v; });
  set('weekly_hours', (v) => { if (v === '' || v == null) return null; const n = Number(v); if (!(n > 0 && n <= 84)) throw bad('Hours a week: 1 to 84'); return n; });
  set('work_start', (v) => optTime(v, 'usual start'));
  set('work_end', (v) => optTime(v, 'usual end'));
  set('work_days', (v) => {
    if (v === '' || v == null) return null;
    const a = (Array.isArray(v) ? v : String(v).split(',')).map(Number);
    if (!a.every((n) => Number.isInteger(n) && n >= 0 && n <= 6)) throw bad('Invalid working days');
    return [...new Set(a)].sort().join(',') || null;
  });
  set('bank_name', (v) => txt(v, 'Bank', 60));
  set('iban', (v) => { const s = txt(v, 'IBAN', 34); if (!s) return null; const c = s.replace(/\s+/g, '').toUpperCase(); if (!IBAN.test(c)) throw bad('A Saudi IBAN is SA followed by 22 digits'); return c; });
  set('gosi_no', (v) => txt(v, 'GOSI number', 30));
  set('geo_free', (v) => (v === true || v === 1 || v === '1' || v === 'true' ? 1 : 0));
  if (o.contract_type === 'FIXED' && o.contract_start && o.contract_end && o.contract_end < o.contract_start) throw bad('The contract ends before it starts');
  if (o.start_date && o.probation_end && o.probation_end < o.start_date) throw bad('Probation ends before the start date');
  if ((o.work_start && !o.work_end) || (!o.work_start && o.work_end)) throw bad('Give both the usual start and end, or neither');
  return o;
}

function salaryOn(db, sid, day) {
  return db.prepare('SELECT * FROM hr_salaries WHERE staff_id=? AND effective_from<=? ORDER BY effective_from DESC, id DESC LIMIT 1').get(sid, day) || null;
}
const totalOf = (s) => (s ? s.basic_h + s.housing_h + s.transport_h + s.food_h + s.other_h : 0);

function listEmployees(db, user, f = {}) {
  if (!canReadFiles(user)) {
    // a manager sees their own team (names and places only)
    const me = myStaff(db, user);
    const ids = [me, ...teamOf(db, me)];
    return { employees: ids.map((x) => staffRow(db, x)).filter(Boolean).map((s) => ({ id: s.id, staff_no: s.staff_no, name: s.name, job_title: s.job_title, place: s.branch_name || s.workplace })), team_only: true };
  }
  const status = f.status === 'left' ? "s.status='LEFT'" : f.status === 'all' ? '1=1' : "s.status='ACTIVE'";
  const rows = db.prepare(`SELECT s.id, s.staff_no, s.name, s.name_en, s.job_title, s.department, s.branch_id, b.branch_name, s.workplace, s.status, s.left_on,
      p.nationality, p.saudi, p.start_date, p.manager_staff_id, m.name AS manager_name, p.contract_end, p.iban, p.id_number, EXISTS (SELECT 1 FROM hr_salaries x WHERE x.staff_id=s.id) AS has_pay,
      (SELECT COUNT(*) FROM hr_logins l WHERE l.staff_id=s.id) AS has_login
    FROM staff s LEFT JOIN branches b ON b.id=s.branch_id LEFT JOIN hr_profiles p ON p.staff_id=s.id LEFT JOIN staff m ON m.id=p.manager_staff_id
    WHERE ${status} ORDER BY s.staff_no LIMIT 5000`).all();
  const t = today(), soon = addDays(t, 60);
  const docs = new Map();
  for (const d of db.prepare("SELECT staff_id, MIN(expiry_date) e FROM hr_documents WHERE status='ACTIVE' AND expiry_date IS NOT NULL GROUP BY staff_id").all()) docs.set(d.staff_id, d.e);
  const pay = canReadPay(user);
  const out = rows.map(({ iban, id_number, has_pay, ...r }) => { // the numbers themselves stay in the person's file
    const next = docs.get(r.id) || null;
    const missing = [!r.start_date && 'start date', !id_number && 'ID / Iqama', !iban && 'IBAN', !r.manager_staff_id && 'manager', pay && !has_pay && 'salary'].filter(Boolean);
    return { ...r, place: r.branch_name || r.workplace, has_login: !!r.has_login, saudi: !!r.saudi, next_expiry: next, doc_alert: next ? (next < t ? 'EXPIRED' : next <= soon ? 'SOON' : null) : null, missing };
  });
  const active = out.filter((r) => r.status === 'ACTIVE');
  return { employees: out, summary: { active: active.length, saudi: active.filter((r) => r.saudi).length, without_login: active.filter((r) => !r.has_login).length, incomplete: active.filter((r) => r.missing.length).length } };
}

function getEmployee(db, user, sidRaw) {
  const sid = id(sidRaw, 'person');
  const s = staffRow(db, sid);
  if (!s) throw notFound('Not found');
  const self = staffOf(db, user) === sid;
  if (!self && !canReadFiles(user)) {
    if (!isManagerOf(db, user, sid)) throw notFound('Not found');
    return { staff: { id: s.id, staff_no: s.staff_no, name: s.name, job_title: s.job_title, place: s.branch_name || s.workplace }, photo_at: hasPhoto(db, sid), team_view: true };
  }
  const p = db.prepare('SELECT * FROM hr_profiles WHERE staff_id=?').get(sid) || null;
  const out = {
    staff: { ...s, place: s.branch_name || s.workplace },
    profile: p ? { ...p, saudi: !!p.saudi, geo_free: !!p.geo_free, manager_name: p.manager_staff_id ? staffRow(db, p.manager_staff_id)?.name : null } : null,
    logins: db.prepare('SELECT u.id, u.name, u.email AS username, u.role, u.active FROM hr_logins l JOIN users u ON u.id=l.user_id WHERE l.staff_id=?').all(sid),
    documents: listDocs(db, sid),
    custody: require('./hrcustody').custodyOf(db, sid),
    team: teamOf(db, sid).map((x) => ({ id: x, name: staffRow(db, x)?.name })),
    devices: (isHr(user) || self) ? db.prepare('SELECT id, label, status, created_at, decided_at FROM hr_devices WHERE staff_id=? ORDER BY id DESC').all(sid) : undefined,
    can: { edit: isHr(user) || user.role === ADM, pay: isHr(user), see_pay: canReadPay(user) || self, photo: isHr(user) },
  };
  if (maySeePhoto(db, user, sid)) out.photo_at = hasPhoto(db, sid);
  if (canReadPay(user) || self) {
    out.salaries = db.prepare('SELECT s.*, u.name AS by_name FROM hr_salaries s JOIN users u ON u.id=s.created_by WHERE s.staff_id=? ORDER BY s.effective_from DESC, s.id DESC').all(sid)
      .map((r) => ({ ...r, total_h: totalOf(r) }));
    if (!self) logPayView(db, user, sid, 'file');
  }
  out.history = db.prepare("SELECT a.at, a.action, a.summary, u.name AS by_name FROM audit_log a LEFT JOIN users u ON u.id=a.user_id WHERE a.entity='hr_person' AND a.entity_id=? ORDER BY a.id DESC LIMIT 200").all(sid);
  return out;
}

function saveProfile(db, user, sidRaw, body) {
  if (!isHr(user) && user.role !== ADM) throw new AppError(403, 'Only HR or the administrator can change a file');
  const sid = id(sidRaw, 'person');
  if (!staffRow(db, sid)) throw notFound('Not found');
  const cur = db.prepare('SELECT * FROM hr_profiles WHERE staff_id=?').get(sid);
  // the administrator sets the manager and the basic facts, never bank details
  if (user.role === ADM && (body.iban !== undefined || body.bank_name !== undefined)) throw new AppError(403, 'Only HR can change bank details');
  const o = cleanProfile(db, sid, body, cur);
  const changes = PROFILE_FIELDS.filter((k) => String(o[k] ?? '') !== String(cur?.[k] ?? '')).map((k) => PROFILE_LABEL[k]);
  if (!changes.length) return { id: sid, changed: [] };
  db.tx(() => {
    const cols = PROFILE_FIELDS;
    const vals = cols.map((k) => (o[k] === undefined ? null : o[k]));
    if (cur) db.prepare(`UPDATE hr_profiles SET ${cols.map((c) => `${c}=?`).join(', ')}, updated_at=?, updated_by=? WHERE staff_id=?`).run(...vals.map((v, i) => (cols[i] === 'saudi' || cols[i] === 'geo_free' ? v ?? 0 : v)), now(), user.id, sid);
    else db.prepare(`INSERT INTO hr_profiles (staff_id, ${cols.join(', ')}, updated_at, updated_by) VALUES (?, ${cols.map(() => '?').join(', ')}, ?, ?)`).run(sid, ...vals.map((v, i) => (cols[i] === 'saudi' || cols[i] === 'geo_free' ? v ?? 0 : v)), now(), user.id);
    audit(db, user, 'HR_PROFILE', 'hr_person', sid, `File changed: ${changes.join(', ')}`);
  });
  return { id: sid, changed: changes };
}

function addSalary(db, user, sidRaw, body) {
  hrOnly(user);
  const sid = id(sidRaw, 'person');
  if (!staffRow(db, sid)) throw notFound('Not found');
  const from = reqDay(body.effective_from, 'date it starts from');
  const basic = sarToH(body.basic, 'Basic salary', { required: true });
  if (!basic) throw bad('The basic salary must be more than zero');
  const v = { basic_h: basic, housing_h: sarToH(body.housing, 'Housing') || 0, transport_h: sarToH(body.transport, 'Transport') || 0, food_h: sarToH(body.food, 'Food') || 0, other_h: sarToH(body.other, 'Other allowances') || 0 };
  const reason = txt(body.reason, 'Reason', 300, true);
  const run = db.prepare("SELECT month FROM hr_payruns WHERE status IN ('APPROVED','PAID') AND month>=? ORDER BY month LIMIT 1").get(from.slice(0, 7));
  if (run) throw conflict(`The payroll for ${run.month} is already approved. A pay change can start from ${nextMonth(run.month)}-01 at the earliest.`);
  const sidNew = lastId(db.prepare('INSERT INTO hr_salaries (staff_id, effective_from, basic_h, housing_h, transport_h, food_h, other_h, reason, created_by, created_at) VALUES (?,?,?,?,?,?,?,?,?,?)')
    .run(sid, from, v.basic_h, v.housing_h, v.transport_h, v.food_h, v.other_h, reason, user.id, now()));
  audit(db, user, 'HR_SALARY', 'hr_person', sid, `Pay set from ${from}: ${reason}`); // amounts are not written to the shared change log
  return { id: sidNew };
}

// A login for a person: their own EMPLOYEE login, or an existing login (a manager's) linked to them.
function linkLogin(db, user, sidRaw, body) {
  if (!isHr(user) && user.role !== ADM) throw new AppError(403, 'Only HR or the administrator can do this');
  const sid = id(sidRaw, 'person');
  const s = staffRow(db, sid);
  if (!s || s.status !== 'ACTIVE') throw notFound('Not found');
  if (body.user_id) {
    const uid = id(body.user_id, 'login');
    const u = db.prepare('SELECT * FROM users WHERE id=?').get(uid);
    if (!u || !u.active) throw bad('Choose an active login');
    if (u.role === 'BRANCH') throw bad('A branch login is shared by the branch; give the person their own login instead');
    const other = db.prepare('SELECT staff_id FROM hr_logins WHERE user_id=?').get(uid);
    if (other && other.staff_id !== sid) throw conflict('That login is already linked to another person');
    if (!other && db.prepare('SELECT 1 FROM hr_logins WHERE staff_id=?').get(sid)) throw conflict('This person already has a login. Unlink it first.');
    assertSameSide(db, sid, u.demo);
    db.prepare('INSERT INTO hr_logins (user_id, staff_id, linked_by, linked_at) VALUES (?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET staff_id=excluded.staff_id').run(uid, sid, user.id, now());
    audit(db, user, 'HR_LOGIN_LINKED', 'hr_person', sid, `Login ${u.email} linked to ${s.staff_no}`);
    return { user_id: uid };
  }
  if (db.prepare('SELECT 1 FROM hr_logins WHERE staff_id=?').get(sid)) throw conflict('This person already has a login. Unlink it first.');
  assertSameSide(db, sid, 0);
  let uname = txt(body.username, 'Username', 60);
  if (!uname) { // e + the staff number; a second login after an unlinked one gets -2, -3…
    const base = `e${String(s.staff_no).toLowerCase().replace(/[^a-z0-9]/g, '')}`;
    uname = base;
    for (let n = 2; db.prepare('SELECT 1 FROM users WHERE email=?').get(uname) && n < 100; n++) uname = `${base}-${n}`;
  }
  if (!/^[a-z0-9._-]{3,60}$/i.test(uname)) throw bad('Username: 3 to 60 letters, numbers, dots, dashes');
  if (db.prepare('SELECT 1 FROM users WHERE email=?').get(uname)) throw conflict(`The username ${uname} is taken`);
  const A = require('./accounts');
  const password = A.tempPassword ? A.tempPassword() : crypto.randomBytes(6).toString('base64url');
  const uid = db.tx(() => {
    const u = lastId(db.prepare("INSERT INTO users (name, email, password_hash, role, must_change_password) VALUES (?,?,?,'EMPLOYEE',1)").run(s.name, uname, hashPassword(password)));
    db.prepare('INSERT INTO hr_logins (user_id, staff_id, linked_by, linked_at) VALUES (?,?,?,?)').run(u, sid, user.id, now());
    audit(db, user, 'USER_ADDED', 'user', u, `Employee login ${uname} added for ${s.staff_no}`);
    audit(db, user, 'HR_LOGIN_LINKED', 'hr_person', sid, `Employee login ${uname} made`);
    return u;
  });
  return { user_id: uid, username: uname, temporary_password: password };
}
function unlinkLogin(db, user, sidRaw, uidRaw) {
  if (!isHr(user) && user.role !== ADM) throw new AppError(403, 'Only HR or the administrator can do this');
  const sid = id(sidRaw, 'person'), uid = id(uidRaw, 'login');
  const l = db.prepare('SELECT * FROM hr_logins WHERE user_id=? AND staff_id=?').get(uid, sid);
  if (!l) throw notFound('Not found');
  db.prepare('DELETE FROM hr_logins WHERE user_id=?').run(uid);
  const u = db.prepare('SELECT email, role FROM users WHERE id=?').get(uid);
  if (u.role === EMP) db.prepare('UPDATE users SET active=0 WHERE id=?').run(uid);
  audit(db, user, 'HR_LOGIN_UNLINKED', 'hr_person', sid, `Login ${u.email} unlinked${u.role === EMP ? ' and switched off' : ''}`);
  return { ok: true };
}
// Logins that could be linked to a person (not branch logins, not linked yet).
function linkableLogins(db, user) {
  if (!isHr(user) && user.role !== ADM) throw new AppError(403, 'Only HR or the administrator can do this');
  return db.prepare("SELECT u.id, u.name, u.email AS username, u.role FROM users u WHERE u.active=1 AND u.role NOT IN ('BRANCH','SCREEN') AND NOT EXISTS (SELECT 1 FROM hr_logins l WHERE l.user_id=u.id) ORDER BY u.name").all();
}

// ───────────────────────── documents ─────────────────────────
const DOC_KINDS = ['ID', 'IQAMA', 'PASSPORT', 'CONTRACT', 'HEALTH', 'LICENCE', 'QUALIFICATION', 'OTHER'];
const DOC_LABEL = { ID: 'National ID', IQAMA: 'Iqama', PASSPORT: 'Passport', CONTRACT: 'Contract', HEALTH: 'Health certificate', LICENCE: 'Driving licence', QUALIFICATION: 'Qualification', OTHER: 'Other' };
const MAX_DOC_BYTES = 3e6; // 3 MB decoded = 4 MB as base64, under Vercel's 4.5 MB request limit
function listDocs(db, sid) {
  const t = today(), soon = addDays(t, 60);
  return db.prepare(`SELECT d.id, d.kind, d.number, d.issue_date, d.expiry_date, d.original_name, d.mime, d.size, d.status, d.note, d.uploaded_at, u.name AS by_name, d.file_name IS NOT NULL AS has_file
    FROM hr_documents d JOIN users u ON u.id=d.uploaded_by WHERE d.staff_id=? ORDER BY d.status='ACTIVE' DESC, d.kind, d.id DESC`).all(sid)
    .map(({ has_file, ...d }) => ({ ...d, has_file: !!has_file, label: DOC_LABEL[d.kind], alert: d.status === 'ACTIVE' && d.expiry_date ? (d.expiry_date < t ? 'EXPIRED' : d.expiry_date <= soon ? 'SOON' : null) : null }));
}
function fileFrom(body) {
  if (body.data === undefined || body.data === null || body.data === '') return null;
  if (typeof body.data !== 'string') throw bad('Choose a file');
  const buf = Buffer.from(body.data.replace(/^data:[^,]*,/, ''), 'base64');
  if (!buf.length) throw bad('Choose a file');
  if (buf.length > MAX_DOC_BYTES) throw new AppError(413, 'The file is too large (at most 3 MB)');
  const type = buf.subarray(0, 5).toString('latin1') === '%PDF-' ? ['pdf', 'application/pdf'] : buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff ? ['jpg', 'image/jpeg']
    : buf.length > 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) ? ['png', 'image/png'] : null;
  if (!type) throw bad('Only PDF, JPEG and PNG files can be attached');
  return { buf, ext: type[0], mime: type[1] };
}
// HR adds a document straight into the file; an employee's own upload waits for HR to accept it.
function addDocument(db, user, sidRaw, body) {
  const sid = id(sidRaw, 'person');
  if (!staffRow(db, sid)) throw notFound('Not found');
  const self = staffOf(db, user) === sid;
  if (!isHr(user) && !self) throw new AppError(403, 'Only HR can add documents to a file');
  if (!DOC_KINDS.includes(body.kind)) throw bad('Choose the kind of document');
  const expiry = optDate(body.expiry_date, 'expiry date'), issue = optDate(body.issue_date, 'issue date');
  if (issue && expiry && expiry < issue) throw bad('The document expires before it was issued');
  const f = fileFrom(body);
  if (!f && !isHr(user)) throw bad('Choose a file');
  const stored = f ? `hr-doc-${sid}-${crypto.randomBytes(10).toString('hex')}.${f.ext}` : null;
  if (f) putFile(db, stored, f.buf);
  const original = f ? (txt(String(body.file_name ?? '').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_'), 'File name', 150) || `document.${f.ext}`) : null;
  const status = isHr(user) ? 'ACTIVE' : 'PENDING';
  const did = db.tx(() => {
    if (status === 'ACTIVE' && body.replaces !== false) db.prepare("UPDATE hr_documents SET status='REPLACED' WHERE staff_id=? AND kind=? AND status='ACTIVE' AND kind<>'OTHER' AND kind<>'QUALIFICATION'").run(sid, body.kind);
    const x = lastId(db.prepare('INSERT INTO hr_documents (staff_id, kind, number, issue_date, expiry_date, file_name, original_name, mime, size, status, note, uploaded_by, uploaded_at, decided_by, decided_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
      .run(sid, body.kind, txt(body.number, 'Document number', 40), issue, expiry, stored, original, f?.mime ?? null, f?.buf.length ?? null, status, txt(body.note, 'Note', 300), user.id, now(), status === 'ACTIVE' ? user.id : null, status === 'ACTIVE' ? now() : null));
    audit(db, user, 'HR_DOCUMENT', 'hr_person', sid, `${DOC_LABEL[body.kind]} ${status === 'ACTIVE' ? 'added' : 'sent for HR to check'}${expiry ? `, expires ${expiry}` : ''}`);
    return x;
  });
  if (status === 'PENDING') N.notify(db, hrUsers(db), { kind: 'REQUEST', title: `New document to check: ${DOC_LABEL[body.kind]}`, body: staffRow(db, sid).name, link: `#/hr/people/${sid}` }, user);
  return { id: did, status };
}
function decideDocument(db, user, docId, body) {
  hrOnly(user);
  const d = db.prepare('SELECT * FROM hr_documents WHERE id=?').get(id(docId, 'document'));
  if (!d) throw notFound('Not found');
  const action = body.action;
  db.tx(() => {
    if (action === 'accept') {
      if (d.status !== 'PENDING') throw conflict('This document is not waiting for a check');
      db.prepare("UPDATE hr_documents SET status='REPLACED' WHERE staff_id=? AND kind=? AND status='ACTIVE' AND kind<>'OTHER' AND kind<>'QUALIFICATION'").run(d.staff_id, d.kind);
      db.prepare("UPDATE hr_documents SET status='ACTIVE', decided_by=?, decided_at=?, expiry_date=COALESCE(?, expiry_date), number=COALESCE(?, number) WHERE id=?")
        .run(user.id, now(), optDate(body.expiry_date, 'expiry date'), txt(body.number, 'Document number', 40), d.id);
    } else if (action === 'refuse') {
      if (d.status !== 'PENDING') throw conflict('This document is not waiting for a check');
      db.prepare("UPDATE hr_documents SET status='REFUSED', decided_by=?, decided_at=?, note=? WHERE id=?").run(user.id, now(), txt(body.note, 'Reason', 300, true), d.id);
    } else if (action === 'remove') {
      if (!['ACTIVE', 'REPLACED'].includes(d.status)) throw conflict('Only a document in the file can be removed');
      db.prepare("UPDATE hr_documents SET status='REMOVED', decided_by=?, decided_at=?, note=? WHERE id=?").run(user.id, now(), txt(body.note, 'Reason', 300, true), d.id);
    } else throw bad('Invalid action');
    audit(db, user, 'HR_DOCUMENT', 'hr_person', d.staff_id, `${DOC_LABEL[d.kind]} ${action === 'accept' ? 'accepted' : action === 'refuse' ? 'refused' : 'removed'}`);
  });
  if (action !== 'remove') N.notify(db, loginsOf(db, d.staff_id), { kind: 'REQUEST_UPDATE', title: `Your ${DOC_LABEL[d.kind].toLowerCase()} was ${action === 'accept' ? 'accepted' : 'refused'}`, link: '#/me/requests' }, user);
  return { ok: true };
}
function getDocument(db, user, docId) {
  const d = db.prepare('SELECT * FROM hr_documents WHERE id=?').get(id(docId, 'document'));
  if (!d || !d.file_name) throw notFound('Not found');
  const self = staffOf(db, user) === d.staff_id;
  if (!self && !canReadFiles(user)) throw notFound('Not found');
  const f = readFile(db, d.file_name);
  if (!f) throw notFound('Not found');
  return { ...f, mime: d.mime, name: d.original_name };
}
// Documents that expire soon or have expired, for HR's list and the alerts.
function expiringDocuments(db, user, { days } = {}) {
  if (!canReadFiles(user)) throw new AppError(403, 'HR access only');
  const t = today(), until = addDays(t, Math.min(Math.max(Number(days) || 60, 1), 365));
  return db.prepare(`SELECT d.id, d.staff_id, d.kind, d.number, d.expiry_date, s.staff_no, s.name, s.job_title, COALESCE(b.branch_name, s.workplace) AS place
    FROM hr_documents d JOIN staff s ON s.id=d.staff_id LEFT JOIN branches b ON b.id=s.branch_id
    WHERE d.status='ACTIVE' AND d.expiry_date IS NOT NULL AND d.expiry_date<=? AND s.status='ACTIVE' ORDER BY d.expiry_date`).all(until)
    .map((r) => ({ ...r, label: DOC_LABEL[r.kind], expired: r.expiry_date < t, days_left: daysBetween(t, r.expiry_date) }));
}
/** The reminder step a paper has reached: the smallest step at or above the days left, 0 from the expiry day until a week after, null when none.
    Reached, not hit exactly: a day without a run, or a paper added between two steps, still gets its reminder. */
function reachedStep(steps, left) {
  if (left <= 0) return left >= -7 ? 0 : null;
  const s = steps.filter((x) => x >= left);
  return s.length ? Math.min(...s) : null;
}
// Run once a day: tells HR (and the person) at each alert step before a document expires.
function documentAlerts(db) {
  const st = settings(db), t = today(), sent = [];
  for (const d of db.prepare("SELECT d.*, s.name FROM hr_documents d JOIN staff s ON s.id=d.staff_id WHERE d.status='ACTIVE' AND d.expiry_date IS NOT NULL AND s.status='ACTIVE'").all()) {
    const left = daysBetween(t, d.expiry_date);
    const step = reachedStep(st.doc_alert_days, left);
    if (step === null) continue;
    const key = `hr.docalert.${d.id}.${step}`;
    if (db.prepare('SELECT 1 FROM app_meta WHERE key=?').get(key)) continue;
    db.prepare('INSERT INTO app_meta (key, value) VALUES (?, ?)').run(key, now());
    const title = left < 0 ? `${DOC_LABEL[d.kind]} expired: ${d.name}` : left === 0 ? `${DOC_LABEL[d.kind]} expires today: ${d.name}` : `${DOC_LABEL[d.kind]} expires in ${left} days: ${d.name}`;
    N.notify(db, hrUsers(db), { kind: 'REQUEST', title, link: `#/hr/people/${d.staff_id}` });
    N.notify(db, loginsOf(db, d.staff_id), { kind: 'REQUEST', title: left < 0 ? `Your ${DOC_LABEL[d.kind].toLowerCase()} has expired` : left === 0 ? `Your ${DOC_LABEL[d.kind].toLowerCase()} expires today` : `Your ${DOC_LABEL[d.kind].toLowerCase()} expires in ${left} days`, link: '#/me/requests' });
    // drivers' licences and food handlers' health certificates: their manager is told too
    if (['LICENCE', 'HEALTH'].includes(d.kind)) { const m = managerOf(db, d.staff_id); if (m) N.notify(db, loginsOf(db, m), { kind: 'REQUEST', title, link: '#/hr/board' }); }
    sent.push(d.id);
  }
  return sent;
}

// ───────────────────────── workplaces on the map ─────────────────────────
function listSites(db, user) {
  if (!isHr(user) && user.role !== ADM) throw new AppError(403, 'HR access only');
  const sites = db.prepare('SELECT * FROM hr_sites').all();
  const byRef = new Map(sites.map((x) => [x.branch_id ? `b${x.branch_id}` : `w:${x.workplace}`, x]));
  const places = [
    ...db.prepare('SELECT id, branch_name FROM branches WHERE active=1 ORDER BY branch_name').all().map((b) => ({ ref: `b${b.id}`, label: b.branch_name })),
    ...db.prepare("SELECT DISTINCT workplace FROM staff WHERE workplace IS NOT NULL AND status='ACTIVE' ORDER BY workplace").all().map((w) => ({ ref: `w:${w.workplace}`, label: w.workplace })),
  ];
  return { places: places.map((p) => ({ ...p, site: byRef.get(p.ref) || null })), default_radius: settings(db).radius_m };
}
function saveSite(db, user, body) {
  if (!isHr(user) && user.role !== ADM) throw new AppError(403, 'HR access only');
  const ref = String(body.ref || '');
  const lat = Number(body.lat), lng = Number(body.lng), radius = body.radius_m === undefined || body.radius_m === '' ? settings(db).radius_m : Number(body.radius_m);
  if (!(lat >= 15 && lat <= 33 && lng >= 34 && lng <= 56)) throw bad('That point is not in Saudi Arabia. Check the latitude and longitude.');
  if (!(Number.isInteger(radius) && radius >= 20 && radius <= 2000)) throw bad('Distance: 20 to 2000 metres');
  let branch = null, wp = null;
  if (/^b\d+$/.test(ref)) { branch = Number(ref.slice(1)); if (!db.prepare('SELECT 1 FROM branches WHERE id=?').get(branch)) throw bad('Invalid branch'); }
  else if (ref.startsWith('w:')) wp = txt(ref.slice(2), 'Workplace', 80, true);
  else throw bad('Choose a workplace');
  const cur = db.prepare(`SELECT id FROM hr_sites WHERE ${branch ? 'branch_id=?' : 'workplace=?'}`).get(branch ?? wp);
  if (cur) db.prepare('UPDATE hr_sites SET lat=?, lng=?, radius_m=?, updated_by=?, updated_at=? WHERE id=?').run(lat, lng, radius, user.id, now(), cur.id);
  else db.prepare('INSERT INTO hr_sites (branch_id, workplace, lat, lng, radius_m, updated_by, updated_at) VALUES (?,?,?,?,?,?,?)').run(branch, wp, lat, lng, radius, user.id, now());
  audit(db, user, 'HR_SITE', 'hr', null, `Map pin set for ${branch ? db.prepare('SELECT branch_name FROM branches WHERE id=?').get(branch).branch_name : wp} (${radius} m)`);
  return { ok: true };
}

// ───────────────────────── phones ─────────────────────────
function decideDevice(db, user, devId, body) {
  hrOnly(user);
  const d = db.prepare('SELECT * FROM hr_devices WHERE id=?').get(id(devId, 'phone'));
  if (!d) throw notFound('Not found');
  if (d.status !== 'PENDING') throw conflict('This phone is not waiting for a decision');
  const ok = body.approve === true;
  db.tx(() => {
    if (ok) db.prepare("UPDATE hr_devices SET status='REPLACED' WHERE staff_id=? AND status='APPROVED'").run(d.staff_id);
    db.prepare('UPDATE hr_devices SET status=?, decided_by=?, decided_at=? WHERE id=?').run(ok ? 'APPROVED' : 'REFUSED', user.id, now(), d.id);
    audit(db, user, 'HR_DEVICE', 'hr_person', d.staff_id, `New phone ${ok ? 'approved' : 'refused'}${d.label ? ` (${d.label})` : ''}`);
  });
  N.notify(db, loginsOf(db, d.staff_id), { kind: 'REQUEST_UPDATE', title: ok ? 'Your new phone was approved for clocking in' : 'Your new phone was not approved for clocking in', link: '#/me/requests' }, user);
  return { ok: true };
}
function pendingDevices(db, user) {
  hrOnly(user);
  return db.prepare("SELECT d.id, d.staff_id, d.label, d.created_at, s.staff_no, s.name, (SELECT COUNT(*) FROM hr_devices x WHERE x.staff_id=d.staff_id AND x.status IN ('APPROVED','REPLACED')) AS earlier FROM hr_devices d JOIN staff s ON s.id=d.staff_id WHERE d.status='PENDING' ORDER BY d.id").all();
}

// ───────────────────────── the request flow: manager, then HR (then the CFO for big advances) ─────────────────────────
const KIND_LABEL = { LEAVE: 'Leave', FIX: 'Attendance fix', OVERTIME: 'Overtime', ADVANCE: 'Salary advance', LETTER: 'Letter' };
// The logins of someone's manager, when the manager still works here.
function managerLogins(db, sid) {
  const mgr = managerOf(db, sid);
  return mgr && staffRow(db, mgr)?.status === 'ACTIVE' ? loginsOf(db, mgr) : [];
}
// Nobody decides their own request, so one can be left with no one to decide it. Then the next step may:
//   • the manager has left or has no login any more → HR decides it at the manager step;
//   • the only HR login made the request, or it is their own → the CFO decides it at the HR step.
const NO_MANAGER = `NOT EXISTS (SELECT 1 FROM hr_profiles mp JOIN staff ms ON ms.id=mp.manager_staff_id AND ms.status='ACTIVE' JOIN hr_logins ml ON ml.staff_id=ms.id
  JOIN users mu ON mu.id=ml.user_id AND mu.active=1 WHERE mp.staff_id=r.staff_id AND mu.id<>r.created_by)`;
// HR decides the requests it entered for others (staff without a phone); only a request for the HR person themself goes to the CFO.
const NO_HR = `NOT EXISTS (SELECT 1 FROM users hu WHERE hu.role='${HR}' AND hu.active=1 AND NOT EXISTS (SELECT 1 FROM hr_logins hl WHERE hl.user_id=hu.id AND hl.staff_id=r.staff_id))`;
const AT_HR = `(r.status='HR' OR (r.status='MANAGER' AND ${NO_MANAGER}))`;
const isAtHr = (db, r) => !!db.prepare(`SELECT 1 FROM hr_requests r WHERE r.id=? AND ${AT_HR}`).get(r.id);
const hrStuck = (db, r) => !!db.prepare(`SELECT 1 FROM hr_requests r WHERE r.id=? AND ${NO_HR}`).get(r.id);
function firstStep(db, sid, byUser) {
  const mgrLogins = managerLogins(db, sid);
  // no manager with a login, or the manager is the one asking: it goes straight to HR
  if (!mgrLogins.length || mgrLogins.includes(byUser.id)) return 'HR';
  return 'MANAGER';
}
function newRequest(db, user, kind, sid, data, reason, { startAt } = {}) {
  if (kind !== 'LETTER' && staffOf(db, user) === sid && staffRow(db, sid)?.status !== 'ACTIVE') throw new AppError(403, 'Only current staff can ask for this. Ask HR.');
  const status = startAt || firstStep(db, sid, user);
  const rid = lastId(db.prepare('INSERT INTO hr_requests (kind, staff_id, status, data, reason, created_by, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?)')
    .run(kind, sid, status, JSON.stringify(data), reason, user.id, now(), now()));
  db.prepare('INSERT INTO hr_request_steps (request_id, step, decision, note, by_user, at) VALUES (?,?,?,?,?,?)').run(rid, 'ASK', 'ASKED', reason, user.id, now());
  if (status === 'HR' && managerOf(db, sid) && loginsOf(db, managerOf(db, sid)).includes(user.id)) {
    db.prepare('INSERT INTO hr_request_steps (request_id, step, decision, note, by_user, at) VALUES (?,?,?,?,?,?)').run(rid, 'MANAGER', 'APPROVED', 'Asked by the manager', user.id, now());
  }
  tellNext(db, rid, user);
  return rid;
}
function tellNext(db, rid, author) {
  const r = db.prepare('SELECT * FROM hr_requests WHERE id=?').get(rid);
  const who = staffRow(db, r.staff_id)?.name || '';
  const title = `${KIND_LABEL[r.kind]} to approve: ${who}`;
  if (r.status === 'MANAGER') N.notify(db, loginsOf(db, managerOf(db, r.staff_id)), { kind: 'REQUEST', title, link: `#/hr/requests/${rid}` }, author);
  else if (r.status === 'HR') N.notify(db, hrStuck(db, r) ? N.roleUsers(db, CFO) : hrUsers(db), { kind: 'REQUEST', title, link: `#/hr/requests/${rid}` }, author);
  else if (r.status === 'CFO') N.notify(db, N.roleUsers(db, CFO), { kind: 'REQUEST', title, link: `#/hr/requests/${rid}` }, author);
  else if (['APPROVED', 'REFUSED'].includes(r.status)) N.notify(db, loginsOf(db, r.staff_id), { kind: 'REQUEST_UPDATE', title: `Your ${KIND_LABEL[r.kind].toLowerCase()} request was ${r.status === 'APPROVED' ? 'approved' : 'refused'}`, link: `#/hr/requests/${rid}` }, author);
}
function requestView(db, r) {
  const s = staffRow(db, r.staff_id);
  return { ...r, data: J(r.data, {}), label: KIND_LABEL[r.kind], staff_no: s?.staff_no, name: s?.name, place: s?.branch_name || s?.workplace,
    created_by_name: db.prepare('SELECT name FROM users WHERE id=?').get(r.created_by)?.name };
}
// The requests a login may act on now, and their own.
function listRequests(db, user, f = {}) {
  const me = staffOf(db, user);
  const where = [], p = [];
  if (f.kind && KIND_LABEL[f.kind]) { where.push('r.kind=?'); p.push(f.kind); }
  if (f.box === 'mine') { if (!me) return { requests: [] }; where.push('r.staff_id=?'); p.push(me); }
  else if (f.box === 'team') { if (!me) return { requests: [] }; where.push('r.staff_id IN (SELECT staff_id FROM hr_profiles WHERE manager_staff_id=?)'); p.push(me); }
  else if (f.box === 'all') { if (!isHr(user) && user.role !== CFO) throw new AppError(403, 'HR access only'); }
  else {
    // waiting for me
    const parts = [];
    if (me) { parts.push("(r.status='MANAGER' AND r.staff_id IN (SELECT staff_id FROM hr_profiles WHERE manager_staff_id=?))"); p.push(me); }
    if (isHr(user)) parts.push(AT_HR);
    if (user.role === CFO) parts.push(`r.status='CFO' OR (${AT_HR} AND ${NO_HR})`);
    if (!parts.length) return { requests: [] };
    where.push(`(${parts.join(' OR ')})`);
  }
  if (f.status) { where.push('r.status=?'); p.push(String(f.status)); }
  const rows = db.prepare(`SELECT r.* FROM hr_requests r ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY r.id DESC LIMIT 1000`).all(...p);
  return { requests: rows.map((r) => requestView(db, r)) };
}
function getRequest(db, user, ridRaw) {
  const r = db.prepare('SELECT * FROM hr_requests WHERE id=?').get(id(ridRaw, 'request'));
  if (!r) throw notFound('Not found');
  const cfoSees = user.role === CFO && r.kind === 'ADVANCE';
  if (!canSeePerson(db, user, r.staff_id) && !cfoSees) throw notFound('Not found');
  const out = requestView(db, r);
  out.steps = db.prepare('SELECT st.*, u.name AS by_name FROM hr_request_steps st JOIN users u ON u.id=st.by_user WHERE st.request_id=? ORDER BY st.id').all(r.id).map((x) => ({ ...x, data: J(x.data, null) }));
  out.can = { decide: canDecide(db, user, r), cancel: canCancel(db, user, r) };
  if (r.kind === 'LEAVE') {
    out.leave = require('./hrtime').leaveContext(db, r);
    // a medical report or other leave paper opens only for HR, the CFO and the person; a manager sees that there is one
    if (out.data.doc && !canOpenLeaveDoc(db, user, r.staff_id)) out.data = { ...out.data, doc: null, doc_private: true };
  }
  if (r.kind === 'LETTER' && r.status === 'APPROVED') out.letter = db.prepare('SELECT id, ref_no FROM hr_letters WHERE request_id=?').get(r.id) || null;
  return out;
}
function canDecide(db, user, r) {
  if (staffOf(db, user) === r.staff_id) return false; // nobody approves their own request
  // ...nor one they asked for, except HR deciding a request it typed in for someone else (staff without a phone)
  if (r.created_by === user.id && r.status !== 'CFO' && !isHr(user)) return false;
  if (r.status === 'MANAGER' && isManagerOf(db, user, r.staff_id)) return true;
  if (['MANAGER', 'HR'].includes(r.status) && isAtHr(db, r)) return isHr(user) || (user.role === CFO && hrStuck(db, r));
  if (r.status === 'CFO') return user.role === CFO;
  return false;
}
function canCancel(db, user, r) {
  if (!['MANAGER', 'HR', 'CFO', 'APPROVED'].includes(r.status)) return false;
  if (r.status === 'APPROVED') {
    if (r.kind !== 'LEAVE') return false;
    const d = J(r.data, {});
    if (d.start_date <= today()) return false; // leave that has started is changed by HR with a fix
    return staffOf(db, user) === r.staff_id || isHr(user);
  }
  return r.created_by === user.id || staffOf(db, user) === r.staff_id || isHr(user);
}
function decideRequest(db, user, ridRaw, body) {
  const r = db.prepare('SELECT * FROM hr_requests WHERE id=?').get(id(ridRaw, 'request'));
  if (!r) throw notFound('Not found');
  if (!canDecide(db, user, r)) throw new AppError(403, 'This request is not waiting for you');
  if (typeof body.approve !== 'boolean') throw bad('Say whether the request is approved (approve: true or false)');
  const approve = body.approve;
  const note = txt(body.note, 'Note', 500, !approve);
  const T = require('./hrtime');
  const P = require('./hrpay');
  const step = r.status === 'MANAGER' && !isManagerOf(db, user, r.staff_id) ? 'HR' : r.status;
  db.tx(() => {
    let data = J(r.data, {});
    // a manager or HR may approve part of the overtime asked for
    if (approve && r.kind === 'OVERTIME' && body.minutes !== undefined) {
      const m = Number(body.minutes);
      if (!Number.isInteger(m) || m < 0 || m > (data.minutes || 0)) throw bad(`Approve between 0 and ${data.minutes} minutes`);
      if (m < data.minutes && !note) throw bad('Say why part of the time is not approved');
      data = { ...data, minutes_ok: m };
    }
    db.prepare('INSERT INTO hr_request_steps (request_id, step, decision, note, data, by_user, at) VALUES (?,?,?,?,?,?,?)')
      .run(r.id, step, approve ? 'APPROVED' : 'REFUSED', note, data.minutes_ok !== undefined ? JSON.stringify({ minutes_ok: data.minutes_ok }) : null, user.id, now());
    let next = !approve ? 'REFUSED' : step === 'MANAGER' ? 'HR' : step === 'HR' && r.kind === 'ADVANCE' && data.amount_h > settings(db).advance_cfo_over * 100 ? 'CFO' : 'APPROVED';
    if (next === 'APPROVED') {
      // the last check before it takes effect
      if (r.kind === 'LEAVE') T.checkLeave(db, r.staff_id, data, r.id);
      if (r.kind === 'FIX') T.applyFix(db, user, r, data);
      if (r.kind === 'ADVANCE') P.startAdvance(db, user, r, data);
      if (r.kind === 'LETTER') P.issueLetter(db, user, r, data);
      if (r.kind === 'OVERTIME' && data.minutes_ok === undefined) data = { ...data, minutes_ok: data.minutes };
    }
    db.prepare('UPDATE hr_requests SET status=?, data=?, updated_at=? WHERE id=?').run(next, JSON.stringify(data), now(), r.id);
    audit(db, user, 'HR_REQUEST', 'hr_person', r.staff_id, `${KIND_LABEL[r.kind]} #${r.id} ${approve ? (next === 'APPROVED' ? 'approved' : 'passed on') : 'refused'}`);
  });
  tellNext(db, r.id, user);
  return getRequest(db, user, r.id);
}
function cancelRequest(db, user, ridRaw, body) {
  const r = db.prepare('SELECT * FROM hr_requests WHERE id=?').get(id(ridRaw, 'request'));
  if (!r || !canSeePerson(db, user, r.staff_id)) throw notFound('Not found');
  if (!canCancel(db, user, r)) throw conflict('This request can no longer be cancelled');
  const reason = txt(body.reason, 'Reason', 300, r.status === 'APPROVED');
  db.tx(() => {
    db.prepare('INSERT INTO hr_request_steps (request_id, step, decision, note, by_user, at) VALUES (?,?,?,?,?,?)').run(r.id, r.status, 'CANCELLED', reason, user.id, now());
    db.prepare("UPDATE hr_requests SET status='CANCELLED', updated_at=? WHERE id=?").run(now(), r.id);
    audit(db, user, 'HR_REQUEST', 'hr_person', r.staff_id, `${KIND_LABEL[r.kind]} #${r.id} cancelled`);
  });
  return { ok: true };
}

// what checks first and then saves runs under the write lock from start to end (locked.js)
const { locked } = require('./locked');
module.exports = {
  ensureHr, settings, getSettings, saveSettings, SETTING_DEFAULTS, LEAVE_DEFAULTS,
  listEmployees, getEmployee, saveProfile, addSalary: locked(addSalary), linkLogin: locked(linkLogin), unlinkLogin: locked(unlinkLogin), linkableLogins,
  addDocument, decideDocument: locked(decideDocument), getDocument, expiringDocuments, documentAlerts, reachedStep, DOC_KINDS, DOC_LABEL,
  listSites, saveSite, decideDevice: locked(decideDevice), pendingDevices, setPhoto, removePhoto, getPhoto,
  newRequest, listRequests, getRequest, decideRequest: locked(decideRequest), cancelRequest: locked(cancelRequest), KIND_LABEL,
  internal: { HR, CFO, ACC, ADM, EMP, isHr, hrOnly, canReadFiles, maySeePhoto, hasPhoto, canReadPay, txt, isDate, optDate, reqDay, isMonth, reqMonth, monthStart, monthEnd, nextMonth, prevMonth, daysBetween, eachDay, weekday,
    riyadhDay, riyadhTime, at, J, staffRow, staffOf, myStaff, loginsOf, managerOf, teamOf, isManagerOf, assertSameSide, hrUsers, canSeePerson, assertSee, canOpenLeaveDoc, AT_HR, logPayView, salaryOn, totalOf, sarToH, lastId, optTime },
};
