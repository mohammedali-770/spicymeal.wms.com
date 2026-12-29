'use strict';
// HR: files, clocking in, attendance against the schedule, leave, overtime, payroll, advances, end of service, letters
// and the books. All people and amounts are made up and marked TEST.
const test = require('node:test');
const assert = require('node:assert/strict');
const { openDb } = require('../src/db');
const S = require('../src/services');
const ST = require('../src/staff');
const H = require('../src/hr');
const T = require('../src/hrtime');
const P = require('../src/hrpay');
const GL = require('../src/ledger');
const { hashPassword } = require('../src/crypto');
const { readFile } = require('../src/filestore');

const JPEG = 'data:image/jpeg;base64,' + Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16, 74, 70, 73, 70, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0, 0xff, 0xd9]).toString('base64');
const RIYADH = { lat: 24.7136, lng: 46.6753 };

function setup() {
  const { db } = openDb(':memory:');
  db.uploadsDir = require('node:fs').mkdtempSync(require('node:path').join(require('node:os').tmpdir(), 'hr-test-'));
  const user = (email) => db.prepare('SELECT * FROM users WHERE email=?').get(email);
  const admin = user('admin');
  const mk = (role, email) => { db.prepare('INSERT INTO users (name, email, password_hash, role) VALUES (?,?,?,?)').run(`TEST ${email}`, email, hashPassword('x'), role); return user(email); };
  const hr = mk('HR_MANAGER', 'test.hr');
  const branch = db.prepare('SELECT id FROM branches ORDER BY id LIMIT 1').get().id;
  const person = (no, extra = {}) => ST.createStaff(db, admin, { staff_no: no, name: `TEST ${no}`, job_title: extra.job || 'Cashier', department: 'Restaurants', branch_id: branch, ...extra.staff }).id;
  return { db, admin, hr, acc: user('accounts'), cfo: user('cfo'), user, branch, person, mk };
}
const login = (ctx, sid) => { const r = H.linkLogin(ctx.db, ctx.hr, sid, {}); return ctx.db.prepare('SELECT * FROM users WHERE id=?').get(r.user_id); };
const D = S.today();
const lastMonth = () => { const [y, m] = D.split('-').map(Number); return new Date(Date.UTC(y, m - 2, 1)).toISOString().slice(0, 7); };

test('file: HR keeps the file and pay; the administrator cannot see pay; changes are in the history', () => {
  const c = setup();
  const sid = c.person('T100');
  H.saveProfile(c.db, c.hr, sid, { start_date: '2020-01-01', id_number: '2123456789', iban: 'SA0380000000608010167519', saudi: false, gender: 'M', nationality: 'Indian' });
  assert.throws(() => H.saveProfile(c.db, c.hr, sid, { iban: 'GB123' }), /Saudi IBAN/);
  assert.throws(() => H.saveProfile(c.db, c.admin, sid, { iban: 'SA0380000000608010167519' }), (e) => e.status === 403);
  H.addSalary(c.db, c.hr, sid, { effective_from: '2020-01-01', basic: '4000', housing: '1000', transport: '500', reason: 'TEST hired' });
  assert.throws(() => H.addSalary(c.db, c.admin, sid, { effective_from: '2020-01-01', basic: '1' }), (e) => e.status === 403);
  const asAdmin = H.getEmployee(c.db, c.admin, sid);
  assert.equal(asAdmin.salaries, undefined, 'the administrator never sees pay');
  const asHr = H.getEmployee(c.db, c.hr, sid);
  assert.equal(asHr.salaries[0].total_h, 550000);
  assert.ok(asHr.history.some((h) => /File changed/.test(h.summary)));
  assert.equal(c.db.prepare('SELECT COUNT(*) n FROM hr_pay_views WHERE staff_id=?').get(sid).n, 1, 'HR looking at pay is written down');
  assert.throws(() => c.db.prepare('UPDATE hr_salaries SET basic_h=1').run(), /never changed/);
});

test('logins: an employee sees only their own file; a manager sees their team without pay', () => {
  const c = setup();
  const boss = c.person('T200'), a = c.person('T201'), b = c.person('T202');
  H.saveProfile(c.db, c.hr, a, { manager_staff_id: boss });
  assert.throws(() => H.saveProfile(c.db, c.hr, boss, { manager_staff_id: a }), /circle/);
  const ua = login(c, a), ub = login(c, b), uboss = login(c, boss);
  assert.equal(ua.role, 'EMPLOYEE');
  assert.equal(ua.must_change_password, 1);
  assert.ok(H.getEmployee(c.db, ua, a).staff);
  assert.throws(() => H.getEmployee(c.db, ua, b), (e) => e.status === 404);
  const team = H.getEmployee(c.db, uboss, a);
  assert.equal(team.team_view, true);
  assert.equal(team.salaries, undefined);
  assert.throws(() => H.getEmployee(c.db, uboss, b), (e) => e.status === 404, 'not in their team');
  void ub;
});

test('documents: HR adds, the employee uploads for HR to accept, expiring ones are listed', () => {
  const c = setup();
  const sid = c.person('T300');
  const u = login(c, sid);
  H.addDocument(c.db, c.hr, sid, { kind: 'IQAMA', number: '2000000001', expiry_date: S.addDays(D, 20), data: JPEG, file_name: 'iqama.jpg' });
  const exp = H.expiringDocuments(c.db, c.hr, {});
  assert.equal(exp.length, 1);
  assert.equal(exp[0].days_left, 20);
  const mine = H.addDocument(c.db, u, sid, { kind: 'IQAMA', expiry_date: S.addDays(D, 400), data: JPEG });
  assert.equal(mine.status, 'PENDING');
  H.decideDocument(c.db, c.hr, mine.id, { action: 'accept' });
  const docs = H.getEmployee(c.db, c.hr, sid).documents;
  assert.deepEqual(docs.map((d) => d.status).sort(), ['ACTIVE', 'REPLACED']);
  assert.equal(H.expiringDocuments(c.db, c.hr, {}).length, 0, 'the renewed one is not expiring');
  assert.throws(() => c.db.prepare('DELETE FROM hr_documents').run(), /never deleted/);
});

test('clock in: needs the approved phone, the selfie and being within the distance of the pin', () => {
  const c = setup();
  const sid = c.person('T400');
  const u = login(c, sid);
  H.saveSite(c.db, c.hr, { ref: `b${c.branch}`, ...RIYADH, radius_m: 100 });
  const base = { kind: 'IN', lat: RIYADH.lat, lng: RIYADH.lng, accuracy: 10, selfie: JPEG, device_key: 'phone-one-0000000001' };
  assert.throws(() => T.punch(c.db, u, { ...base, selfie: undefined }), /selfie/);
  assert.throws(() => T.punch(c.db, u, { ...base, lat: RIYADH.lat + 0.01 }), (e) => e.status === 403 && /m from your workplace/.test(e.message));
  const p = T.punch(c.db, u, base);
  assert.equal(p.kind, 'IN');
  assert.throws(() => T.punch(c.db, u, base), /already clocked in/);
  // another phone waits for HR
  assert.throws(() => T.punch(c.db, u, { ...base, kind: 'OUT', device_key: 'phone-two-0000000002' }), (e) => e.status === 403 && /new phone/.test(e.message));
  const dev = H.pendingDevices(c.db, c.hr)[0];
  H.decideDevice(c.db, c.hr, dev.id, { approve: true });
  const out = T.punch(c.db, u, { ...base, kind: 'OUT', device_key: 'phone-two-0000000002' });
  assert.equal(out.kind, 'OUT');
  assert.throws(() => T.punch(c.db, u, { ...base, device_key: 'phone-one-0000000001' }), /new phone|did not approve/, 'the old phone was replaced');
});

test('clock in: the time is the real time, never the one on the phone', () => {
  const c = setup();
  const sid = c.person('T410');
  const u = login(c, sid);
  H.saveSite(c.db, c.hr, { ref: `b${c.branch}`, ...RIYADH, radius_m: 100 });
  const base = { kind: 'IN', lat: RIYADH.lat, lng: RIYADH.lng, accuracy: 10, selfie: JPEG, device_key: 'phone-one-0000000001' };
  const near = (iso, ms) => assert.ok(Math.abs(Date.parse(iso) - ms) < 5000, `${iso} should be about ${new Date(ms).toISOString()}`);
  const wrong = new Date(Date.now() - 3 * 3600e3).toISOString(); // the phone's clock was put 3 hours back
  // no internet at the press and no measured wait: the phone's clock is not believed
  for (const waited_ms of [undefined, null, '60000', -1, 73 * 3600e3, NaN]) {
    assert.throws(() => T.punch(c.db, u, { ...base, device_time: wrong, offline: true, waited_ms }), (e) => e.status === 400 && /real time/.test(e.message));
  }
  // no internet: the server's time less the measured wait
  const p = T.punch(c.db, u, { ...base, device_time: wrong, offline: true, waited_ms: 40 * 60e3 });
  near(p.at, Date.now() - 40 * 60e3);
  assert.ok(p.flags.includes('SENT_LATE'));
  // with internet: the server's time
  const out = T.punch(c.db, u, { ...base, kind: 'OUT', device_time: wrong });
  near(out.at, Date.now());
});

test('attendance: late, left early, absent and extra time are judged against the usual hours', () => {
  const c = setup();
  const sid = c.person('T500');
  H.saveProfile(c.db, c.hr, sid, { work_start: '09:00', work_end: '17:00', work_days: [0, 1, 2, 3, 4, 5, 6] });
  const day = S.addDays(D, -2), day2 = S.addDays(D, -1);
  const put = (kind, d, hhmm) => c.db.prepare("INSERT INTO hr_punches (staff_id, kind, at, day, source, created_by, created_at) VALUES (?,?,?,?,'APP',?,?)").run(sid, kind, new Date(Date.parse(`${d}T${hhmm}:00+03:00`)).toISOString(), d, c.hr.id, S.now());
  put('IN', day, '09:25'); put('OUT', day, '18:10');
  const v = T.dayView(c.db, sid, day);
  assert.deepEqual([v.late_min, v.extra_min], [25, 70]);
  assert.ok(v.status.includes('LATE') && v.status.includes('EXTRA'));
  const v2 = T.dayView(c.db, sid, day2);
  assert.ok(v2.status.includes('ABSENT'));
});

test('fix: the employee asks, the manager then HR approve, and the punches appear', () => {
  const c = setup();
  const boss = c.person('T600'), sid = c.person('T601');
  H.saveProfile(c.db, c.hr, sid, { manager_staff_id: boss, work_start: '09:00', work_end: '17:00', work_days: [0, 1, 2, 3, 4, 5, 6] });
  const u = login(c, sid), m = login(c, boss);
  const day = S.addDays(D, -1);
  const r = T.askFix(c.db, u, { day, in_time: '09:00', out_time: '17:00', reason: 'TEST phone was dead' });
  assert.throws(() => H.decideRequest(c.db, c.hr, r.id, { approve: true }), (e) => e.status === 403, 'HR waits for the manager');
  assert.throws(() => H.decideRequest(c.db, u, r.id, { approve: true }), (e) => e.status === 403, 'nobody approves their own');
  H.decideRequest(c.db, m, r.id, { approve: true });
  const done = H.decideRequest(c.db, c.hr, r.id, { approve: true });
  assert.equal(done.status, 'APPROVED');
  const v = T.dayView(c.db, sid, day);
  assert.equal(v.in, '09:00');
  assert.ok(v.status.includes('ON_TIME'));
});

test('leave: annual balance builds up, overlapping and too-long leave is refused, approval needs manager and HR', () => {
  const c = setup();
  const boss = c.person('T700'), sid = c.person('T701');
  H.saveProfile(c.db, c.hr, sid, { manager_staff_id: boss, start_date: S.addDays(D, -365), gender: 'M' });
  const u = login(c, sid), m = login(c, boss);
  const annual = c.db.prepare("SELECT * FROM hr_leave_types WHERE code='ANNUAL'").get();
  const bal = T.balanceOf(c.db, sid, annual, D);
  assert.ok(Math.abs(bal.balance - 21) < 0.1, `about 21 days after a year (${bal.balance})`);
  const start = S.addDays(D, 10);
  const r = T.askLeave(c.db, u, { type_id: annual.id, start_date: start, end_date: S.addDays(start, 4), reason: 'TEST trip' });
  assert.ok(r.days >= 4 && r.days <= 5, 'working days, not counting the day off');
  // a working day inside the leave (start itself may be the Friday off)
  const inside = [0, 1, 2].map((i) => S.addDays(start, i)).find((d) => !T.isDayOff(c.db, sid, d));
  assert.throws(() => T.askLeave(c.db, u, { type_id: annual.id, start_date: inside, end_date: inside }), /overlap/);
  assert.throws(() => T.askLeave(c.db, u, { type_id: annual.id, start_date: S.addDays(D, 40), end_date: S.addDays(D, 80) }), /available/);
  const mat = c.db.prepare("SELECT id FROM hr_leave_types WHERE code='MATERNITY'").get().id;
  assert.throws(() => T.askLeave(c.db, u, { type_id: mat, start_date: S.addDays(D, 60), end_date: S.addDays(D, 61) }), /not for this person/);
  H.decideRequest(c.db, m, r.id, { approve: true });
  H.decideRequest(c.db, c.hr, r.id, { approve: true });
  const after = T.balanceOf(c.db, sid, annual, D);
  assert.ok(Math.abs(after.balance - (bal.balance - r.days)) < 0.01);
  assert.ok(T.dayView(c.db, sid, start).status.includes('LEAVE'));
});

test('sick leave tiers: 30 days full, 60 at 75%, then unpaid', () => {
  const c = setup();
  const sid = c.person('T750');
  H.saveProfile(c.db, c.hr, sid, { start_date: '2020-01-01' });
  const sick = c.db.prepare("SELECT * FROM hr_leave_types WHERE code='SICK'").get();
  const tiers = T.sickTiers(c.db, sid, { id: 0, type_id: sick.id, start_date: '2026-03-01', end_date: S.addDays('2026-03-01', 99) });
  const v = Object.values(tiers);
  assert.deepEqual([v.filter((x) => x === 'FULL').length, v.filter((x) => x === 'P75').length, v.filter((x) => x === 'UNPAID').length], [30, 60, 10]);
});

test('end of service: half a month a year for 5 years, a full month after, less on resignation', () => {
  const w = 1000000; // 10,000 SAR
  assert.equal(P.gratuity(w, '2016-01-01', '2025-12-31').amount_h, 2500000 + 5000000, '10 years');
  assert.equal(P.gratuity(w, '2023-01-01', '2024-06-30', 'RESIGNED').amount_h, 0, 'under 2 years');
  const r3 = P.gratuity(w, '2021-01-01', '2023-12-31', 'RESIGNED');
  assert.equal(r3.amount_h, Math.round((w * 1.5) / 3), 'a third after 3 years');
  assert.equal(P.gratuity(w, '2010-01-01', '2025-12-31', 'DISMISSED_ART80').amount_h, 0);
});

test('payroll: attendance and leave, overtime, GOSI, advance, approval steps, bank file and the books', () => {
  const c = setup();
  const m = lastMonth();
  const sid = c.person('T800'), saudiSid = c.person('T801');
  const boss = c.person('T802');
  H.saveProfile(c.db, c.hr, sid, { manager_staff_id: boss, start_date: '2022-01-01', id_number: '2123456780', iban: 'SA0380000000608010167519', gosi_no: 'G1', work_start: '09:00', work_end: '17:00', work_days: [0, 1, 2, 3, 4, 5, 6] });
  H.saveProfile(c.db, c.hr, saudiSid, { start_date: '2022-01-01', saudi: true, id_number: '1123456789', iban: 'SA0380000000608010167520', gosi_no: 'G2' });
  H.addSalary(c.db, c.hr, sid, { effective_from: '2022-01-01', basic: '3000', housing: '750', reason: 'TEST' });
  H.addSalary(c.db, c.hr, saudiSid, { effective_from: '2022-01-01', basic: '6000', housing: '1500', transport: '500', reason: 'TEST' });
  // the non-Saudi worked every day of the month, 09:00–17:00, except one absence, with 2 hours of approved overtime
  const days = [];
  for (let d = `${m}-01`; d.slice(0, 7) === m; d = S.addDays(d, 1)) days.push(d);
  const put = (kind, d, hhmm) => c.db.prepare("INSERT INTO hr_punches (staff_id, kind, at, day, source, created_by, created_at) VALUES (?,?,?,?,'APP',?,?)").run(sid, kind, new Date(Date.parse(`${d}T${hhmm}:00+03:00`)).toISOString(), d, c.hr.id, S.now());
  days.slice(1).forEach((d) => { put('IN', d, '09:00'); put('OUT', d, '17:00'); });
  const um = login(c, boss);
  const ot = T.planOvertime(c.db, um, { staff_id: sid, day: days[5], minutes: 120, reason: 'TEST stock count' });
  H.decideRequest(c.db, c.hr, ot.id, { approve: true });
  assert.throws(() => P.createRun(c.db, c.hr, { month: m }), /Close the attendance/);
  T.closeMonth(c.db, c.hr, { month: m });
  const run = P.createRun(c.db, c.hr, { month: m });
  const line = run.lines.find((l) => l.staff_id === sid), sl = run.lines.find((l) => l.staff_id === saudiSid);
  assert.equal(line.basic_h, 300000);
  assert.equal(line.detail.absent_days, 1);
  assert.equal(line.absence_h, Math.round(375000 / 30), 'one day of the full wage');
  // overtime: 2 h × (full hourly 3750/240 + 50% of basic hourly 3000/240)
  assert.equal(line.overtime_h, Math.round(120 * (375000 / 30 / 8 / 60 + 0.5 * 300000 / 30 / 8 / 60)));
  assert.equal(line.gosi_emp_h, 0, 'non-Saudis pay no GOSI');
  assert.equal(line.gosi_er_h, Math.round(375000 * 0.02));
  assert.equal(sl.gosi_emp_h, Math.round(750000 * 0.0975), 'Saudi share on basic + housing');
  // a one-off bonus, then accounts check and the CFO approves
  P.addItem(c.db, c.hr, run.run.id, { staff_id: saudiSid, kind: 'ADD', amount: '200', reason: 'TEST bonus' });
  assert.throws(() => P.stepRun(c.db, c.cfo, run.run.id, { action: 'approve' }), /sends the payroll to the CFO before/);
  assert.throws(() => P.stepRun(c.db, c.acc, run.run.id, { action: 'check' }), (e) => e.status === 403);
  P.stepRun(c.db, c.hr, run.run.id, { action: 'check' });
  const ok = P.stepRun(c.db, c.cfo, run.run.id, { action: 'approve' });
  assert.equal(ok.run.status, 'APPROVED');
  assert.throws(() => P.addItem(c.db, c.hr, run.run.id, { staff_id: saudiSid, kind: 'ADD', amount: '1', reason: 'x' }), /draft/);
  const file = P.bankFile(c.db, c.hr, run.run.id).text;
  assert.match(file, /SA0380000000608010167519/);
  // the employee sees their own payslip, not someone else's
  const ue = login(c, sid);
  assert.equal(P.payslip(c.db, ue, { run_id: run.run.id }).line.net_h, line.net_h);
  assert.throws(() => P.payslip(c.db, ue, { run_id: run.run.id, staff_id: saudiSid }), (e) => e.status === 404);
  // the books balance and show salaries
  P.stepRun(c.db, c.hr, run.run.id, { action: 'paid', paid_date: D });
  GL.sync(c.db, { force: true });
  const e = c.db.prepare("SELECT id FROM gl_entries WHERE source=?").get(`HRP:${run.run.id}`);
  assert.ok(e, 'payroll is in the books');
  const sal = c.db.prepare("SELECT SUM(l.amount_h) v FROM gl_lines l JOIN gl_accounts a ON a.id=l.account_id WHERE a.sys_key='SALARIES' AND l.entry_id=?").get(e.id).v;
  const all = ok.lines.reduce((a, l) => a + l.net_h + l.gosi_emp_h + l.advance_h, 0);
  assert.equal(sal, all);
  const payable = c.db.prepare("SELECT SUM(l.amount_h) v FROM gl_lines l JOIN gl_accounts a ON a.id=l.account_id WHERE a.sys_key='SALARIES_PAYABLE'").get().v;
  assert.equal(payable, 0, 'paid salaries leave nothing owed');
});

test('advance: asked by the employee, approved, paid out, repaid from the next payroll', () => {
  const c = setup();
  const sid = c.person('T900');
  H.saveProfile(c.db, c.hr, sid, { start_date: '2022-01-01', iban: 'SA0380000000608010167519', id_number: '2123456781' });
  H.addSalary(c.db, c.hr, sid, { effective_from: '2022-01-01', basic: '4000', reason: 'TEST' });
  const u = login(c, sid);
  assert.throws(() => P.askAdvance(c.db, u, { amount: '20000', months: 4, reason: 'TEST' }), /three months/);
  const r = P.askAdvance(c.db, u, { amount: '2000', months: 4, reason: 'TEST rent' });
  H.decideRequest(c.db, c.hr, r.id, { approve: true });
  const adv = P.listAdvances(c.db, c.hr).advances[0];
  assert.equal(adv.amount_h, 200000);
  P.payAdvance(c.db, c.acc, adv.id, { paid_date: D, first_month: lastMonth() });
  const due = P.computeLine(c.db, sid, lastMonth(), null);
  assert.equal(due.advance_h, 50000);
});

test('letters: asked for in the app, issued by HR with a reference number', () => {
  const c = setup();
  const sid = c.person('T950');
  H.saveProfile(c.db, c.hr, sid, { start_date: '2021-05-01', id_number: '2123456782', nationality: 'Egyptian' });
  H.addSalary(c.db, c.hr, sid, { effective_from: '2021-05-01', basic: '5000', housing: '1250', reason: 'TEST' });
  const u = login(c, sid);
  const r = P.askLetter(c.db, u, { kind: 'SALARY', lang: 'en' });
  H.decideRequest(c.db, c.hr, r.id, { approve: true });
  const l = P.myLetters(c.db, u).letters[0];
  const full = P.getLetter(c.db, u, l.id);
  assert.match(full.ref_no, /^HR-\d{4}-0001$/);
  assert.match(full.body, /SAR 6250\.00/);
});

// ───────────────────────── December 2026 review ─────────────────────────
const monthDays = (m) => { const out = []; for (let d = `${m}-01`; d.slice(0, 7) === m; d = S.addDays(d, 1)) out.push(d); return out; };
const leaveRow = (c, sid, code, from, to, status = 'APPROVED') => { const t = c.db.prepare('SELECT * FROM hr_leave_types WHERE code=?').get(code);
  c.db.prepare("INSERT INTO hr_requests (kind, staff_id, status, data, created_by, created_at, updated_at) VALUES ('LEAVE',?,?,?,?,?,?)")
    .run(sid, status, JSON.stringify({ type_id: t.id, type_code: code, type_name: t.name, start_date: from, end_date: to, days: 1 + Math.round((Date.parse(to) - Date.parse(from)) / 864e5) }), c.hr.id, S.now(), S.now()); };

test('payroll: a pay change during the month counts from its own day', () => {
  const c = setup();
  const sid = c.person('T1000'), whole = c.person('T1001'), m = '2026-04';
  for (const s of [sid, whole]) H.saveProfile(c.db, c.hr, s, { start_date: '2022-01-01' });
  H.addSalary(c.db, c.hr, sid, { effective_from: '2022-01-01', basic: '3000', housing: '600', reason: 'TEST' });
  H.addSalary(c.db, c.hr, sid, { effective_from: `${m}-16`, basic: '6000', housing: '600', reason: 'TEST raise' });
  H.addSalary(c.db, c.hr, whole, { effective_from: '2022-01-01', basic: '3000', reason: 'TEST' });
  H.addSalary(c.db, c.hr, whole, { effective_from: `${m}-01`, basic: '6000', reason: 'TEST raise from the 1st' });
  const l = P.computeLine(c.db, sid, m, null);
  assert.equal(l.basic_h, 450000, '15 days at 3,000 and 15 at 6,000');
  assert.equal(l.allowances_h, 60000);
  assert.equal(l.detail.housing_h, 60000);
  assert.deepEqual(l.detail.pay_parts.map((x) => [x.from, x.days]), [[`${m}-01`, 15], [`${m}-16`, 15]]);
  assert.equal(P.computeLine(c.db, sid, '2026-05', null).basic_h, 600000);
  assert.equal(P.computeLine(c.db, whole, m, null).basic_h, 600000);
  assert.equal(P.computeLine(c.db, whole, m, null).detail.pay_parts, undefined);
});

test('payroll: a month without any paid day pays nothing, and unpaid days never take more than the pay', () => {
  const c = setup();
  const sid = c.person('T1010');
  H.saveProfile(c.db, c.hr, sid, { start_date: '2022-01-01', saudi: false });
  H.addSalary(c.db, c.hr, sid, { effective_from: '2022-01-01', basic: '3000', reason: 'TEST' });
  leaveRow(c, sid, 'UNPAID', '2026-01-01', '2026-02-28');
  for (const m of ['2026-01', '2026-02']) { const l = P.computeLine(c.db, sid, m, null); assert.deepEqual([l.basic_h, l.absence_h, l.net_h], [300000, 300000, 0], m); }
  leaveRow(c, sid, 'UNPAID', '2026-03-02', '2026-03-31');
  const l = P.computeLine(c.db, sid, '2026-03', null);
  assert.deepEqual([l.absence_h, l.net_h], [300000, 0], '30 unpaid days of a 31-day month');
});

test('requests: they never wait for a manager who has left, or for an HR login that may not decide', () => {
  const c = setup();
  const boss = c.person('T1020'), a = c.person('T1021');
  H.saveProfile(c.db, c.hr, a, { manager_staff_id: boss, start_date: '2022-01-01' });
  const uboss = login(c, boss), ua = login(c, a), annual = c.db.prepare("SELECT id FROM hr_leave_types WHERE code='ANNUAL'").get().id;
  const ask = (from) => T.askLeave(c.db, ua, { type_id: annual, start_date: S.addDays(D, from), end_date: S.addDays(D, from + 2) }).id;
  const r1 = ask(10);
  assert.equal(H.getRequest(c.db, uboss, r1).status, 'MANAGER');
  assert.equal(H.getRequest(c.db, c.hr, r1).can.decide, false, 'the manager comes first');
  ST.markLeft(c.db, c.admin, boss, { left_on: D });
  assert.equal(H.getRequest(c.db, c.hr, r1).can.decide, true, 'HR decides for a manager who has left');
  assert.ok(H.listRequests(c.db, c.hr).requests.some((r) => r.id === r1));
  assert.equal(P.hrHome(c.db, c.hr).waiting.find((w) => w.kind === 'LEAVE').n, 1);
  assert.equal(H.decideRequest(c.db, c.hr, r1, { approve: true }).status, 'APPROVED', 'in one step');
  assert.equal(H.getRequest(c.db, c.hr, ask(20)).status, 'HR');
  // HR asks for someone else (staff without a phone): HR decides it; the CFO is not involved
  const r3 = T.askLeave(c.db, c.hr, { staff_id: a, type_id: annual, start_date: S.addDays(D, 30), end_date: S.addDays(D, 31) }).id;
  assert.equal(H.getRequest(c.db, c.hr, r3).can.decide, true, 'HR decides the request it entered for someone else');
  assert.equal(H.getRequest(c.db, c.cfo, r3).can.decide, false);
  assert.ok(!H.listRequests(c.db, c.cfo).requests.some((r) => r.id === r3));
  assert.ok(H.listRequests(c.db, c.hr).requests.some((r) => r.id === r3));
  // the HR person's own request: only the CFO, until a second HR login exists
  const hrStaff = c.person('T1022');
  H.linkLogin(c.db, c.admin, hrStaff, { user_id: c.hr.id });
  H.saveProfile(c.db, c.hr, hrStaff, { start_date: '2022-01-01' });
  const r4 = T.askLeave(c.db, c.hr, { staff_id: hrStaff, type_id: annual, start_date: S.addDays(D, 50), end_date: S.addDays(D, 51) }).id;
  assert.equal(H.getRequest(c.db, c.hr, r4).can.decide, false, 'nobody approves their own');
  assert.equal(H.getRequest(c.db, c.cfo, r4).can.decide, true);
  assert.ok(H.listRequests(c.db, c.cfo).requests.some((r) => r.id === r4));
  const hr2 = c.mk('HR_MANAGER', 'test.hr2');
  assert.equal(H.getRequest(c.db, c.cfo, r4).can.decide, false);
  assert.equal(H.getRequest(c.db, hr2, r4).can.decide, true);
  // the decision must say approve or refuse
  assert.throws(() => H.decideRequest(c.db, hr2, r4, { decision: 'APPROVE' }), /approve: true or false/);
  // someone who has left asks for nothing new, except letters
  ST.markLeft(c.db, c.admin, a, { left_on: D });
  assert.throws(() => ask(40), (e) => e.status === 403);
});

test('logins: one login a person, said clearly; a new one can be made after unlinking', () => {
  const c = setup();
  const sid = c.person('T1030');
  const first = H.linkLogin(c.db, c.hr, sid, {});
  assert.throws(() => H.linkLogin(c.db, c.hr, sid, { user_id: c.acc.id }), (e) => e.status === 409 && /already has a login/.test(e.message));
  H.unlinkLogin(c.db, c.hr, sid, first.user_id);
  const second = H.linkLogin(c.db, c.hr, sid, {});
  assert.deepEqual([first.username, second.username], ['et1030', 'et1030-2']);
  const row = H.listEmployees(c.db, c.admin).employees.find((e) => e.id === sid);
  assert.ok(!('iban' in row) && !('id_number' in row) && row.missing.includes('IBAN'));
});

test('attendance: two shifts in one day are judged as one day', () => {
  const c = setup();
  const sid = c.person('T1040'), day = S.addDays(D, -3), [b1, b2] = c.db.prepare('SELECT id, branch_name FROM branches ORDER BY id LIMIT 2').all();
  const s = Number(c.db.prepare("INSERT INTO schedules (name, kind, start_date, end_date, version, status, draft, created_by, created_at, updated_at) VALUES ('TEST','BRANCH',?,?,1,'ACTIVE',0,?,?,?)").run(day, S.addDays(day, 2), c.admin.id, S.now(), S.now()).lastInsertRowid);
  c.db.prepare("INSERT INTO schedule_people (schedule_id, job, staff_id, position, hide_off) VALUES (?,'CASHIER',?,1,0)").run(s, sid);
  const sh = (d, seq, kind, b, from, to) => c.db.prepare("INSERT INTO schedule_shifts (schedule_id, job, staff_id, day, seq, kind, branch_id, time_from, time_to) VALUES (?,'CASHIER',?,?,?,?,?,?,?)").run(s, sid, d, seq, kind, b, from, to);
  for (const d of [day, S.addDays(day, 1)]) { sh(d, 1, 'D', b1.id, '12:00', '17:00'); sh(d, 2, 'N', b2.id, '17:00', '23:00'); }
  const put = (kind, d, t) => c.db.prepare("INSERT INTO hr_punches (staff_id, kind, at, day, source, created_by, created_at) VALUES (?,?,?,?,'APP',?,?)").run(sid, kind, new Date(Date.parse(`${d}T${t}:00+03:00`)).toISOString(), d, c.hr.id, S.now());
  put('IN', day, '12:00'); put('OUT', day, '17:00'); put('IN', day, '17:20'); put('OUT', day, '23:00');
  const v = T.dayView(c.db, sid, day);
  assert.deepEqual([v.shift.label, v.shift.from, v.shift.to, v.shift.place], ['Day + Evening', '12:00', '23:00', `${b1.branch_name} + ${b2.branch_name}`]);
  assert.deepEqual(v.status, ['ON_TIME', 'EXTRA']);
  assert.equal(v.extra_min, 340, 'the hours of the second shift reach the manager as overtime');
  // still at the second branch: not a missing punch, and not gone early
  const nowAt = (d, t) => Date.parse(`${d}T${t}:00+03:00`), d2 = S.addDays(day, 1);
  put('IN', d2, '12:00');
  assert.deepEqual(T.dayView(c.db, sid, d2, { now: nowAt(d2, '22:30') }).status, ['ON_TIME', 'IN_NOW']);
  put('OUT', d2, '17:00');
  assert.deepEqual(T.dayView(c.db, sid, d2, { now: nowAt(d2, '17:05') }).status, ['ON_TIME']);
  assert.deepEqual(T.dayView(c.db, sid, d2, { now: nowAt(d2, '23:30') }).status, ['ON_TIME', 'LEFT_EARLY'], 'the second shift was not worked');
});

test('attendance and payroll for everyone read the database a fixed number of times', () => {
  const count = (people) => {
    const c = setup(), m = lastMonth();
    for (let i = 0; i < people; i++) {
      const sid = c.person(`T2${i}`);
      H.saveProfile(c.db, c.hr, sid, { start_date: '2022-01-01', work_start: '09:00', work_end: '17:00' });
      H.addSalary(c.db, c.hr, sid, { effective_from: '2022-01-01', basic: '3000', reason: 'TEST' });
      const put = (k, t) => c.db.prepare("INSERT INTO hr_punches (staff_id, kind, at, day, source, created_by, created_at) VALUES (?,?,?,?,'APP',?,?)").run(sid, k, `${monthDays(m)[3]}T${t}:00.000Z`, monthDays(m)[3], c.hr.id, S.now());
      put('IN', '06:30'); put('OUT', '14:00');
    }
    // the same figures as one person at a time
    const rep = P.attendanceReport(c.db, c.hr, { month: m });
    for (const r of rep.rows.slice(0, 2)) { const one = T.monthView(c.db, r.staff_id, m).totals; for (const k of Object.keys(one)) assert.equal(r[k], one[k], k); }
    let n = 0; const prep = c.db.prepare.bind(c.db);
    c.db.prepare = (q) => { n++; return prep(q); };
    P.attendanceReport(c.db, c.hr, { month: m }); const a = n; n = 0;
    T.board(c.db, c.hr, {}); const b = n;
    delete c.db.prepare;
    return [a, b];
  };
  assert.deepEqual(count(2), count(6));
});

test('website: a request opens as a page of facts, not as a file (its own data field is not a stored file)', async () => {
  const { createServer } = require('../src/server');
  const { server, db } = createServer({ dbFile: ':memory:' });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    db.prepare("INSERT INTO users (name, email, password_hash, role) VALUES ('TEST hr','test.hr',?,'HR_MANAGER')").run(hashPassword('Test-Pass-12345'));
    const hr = db.prepare("SELECT * FROM users WHERE email='test.hr'").get(), admin = db.prepare("SELECT * FROM users WHERE email='admin'").get();
    const sid = ST.createStaff(db, admin, { staff_no: 'T900', name: 'TEST T900', job_title: 'Cashier', department: 'Restaurants' }).id;
    const ot = T.planOvertime(db, hr, { staff_id: sid, day: D, minutes: 60, reason: 'TEST' });
    const { token } = await (await fetch(`${base}/api/app/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'test.hr', password: 'Test-Pass-12345' }) })).json();
    const r = await fetch(`${base}/api/hr/requests/${ot.id}`, { headers: { Authorization: `Bearer ${token}` } });
    assert.equal(r.status, 200);
    assert.equal((await r.json()).data.minutes, 60);
  } finally { server.close(); }
});

// ───────────────────────── payroll made easy for one person ─────────────────────────
const IBANS = ['SA0380000000608010167519', 'SA4420000001234567891234']; // made-up accounts with right check digits
const paid = (c, no, basic, extra = {}) => { const sid = c.person(no); H.saveProfile(c.db, c.hr, sid, { start_date: '2022-01-01', id_number: '2123456789', iban: IBANS[0], gosi_no: 'G', ...extra }); if (basic) H.addSalary(c.db, c.hr, sid, { effective_from: '2022-01-01', basic, reason: 'TEST' }); return sid; };
const before = (m) => { const [y, mo] = m.split('-').map(Number); return new Date(Date.UTC(y, mo - 2, 1)).toISOString().slice(0, 7); };
const whole = (c, m) => { const r = P.createRun(c.db, c.hr, { month: m, close: true }).run.id; P.stepRun(c.db, c.hr, r, { action: 'check' }); P.stepRun(c.db, c.cfo, r, { action: 'approve' }); return r; };
const codes = (r) => r.checks.map((x) => x.code);

test('payroll: what is wrong is shown before it is made, and one step closes the month and makes it', () => {
  const c = setup(), m = lastMonth();
  const ok = paid(c, 'T1', '4000'), none = paid(c, 'T2', null), noBank = paid(c, 'T3', '3000', { iban: '', id_number: '' });
  const typo = paid(c, 'T4', '3000', { iban: 'SA0380000000608010167520' }), saudi = paid(c, 'T5', '5000', { saudi: true, id_number: '1123456789' });
  paid(c, 'T6', null, { start_date: S.addDays(D, 1) }); // joins later: not this month's problem
  const v = P.payMonth(c.db, c.hr);
  assert.deepEqual([v.month, v.run, v.closed, v.people], [m, null, false, 4]);
  const of = (code) => v.checks.find((x) => x.code === code)?.people.map((p) => p.staff_id);
  assert.deepEqual(of('NO_PAY'), [none]);
  assert.deepEqual(of('NO_BANK'), [noBank]);
  assert.deepEqual(of('BAD_IBAN'), [typo]);
  assert.deepEqual(of('SAME_IBAN'), [ok, saudi]);
  assert.deepEqual(of('GOSI_DATE'), [saudi]);
  assert.equal(c.db.prepare('SELECT COUNT(*) n FROM hr_payruns').get().n, 0, 'looking saves nothing');
  assert.throws(() => P.payMonth(c.db, c.admin), (e) => e.status === 403, 'the administrator never sees pay');
  // a request still waiting is said, not skipped
  const ot = T.planOvertime(c.db, c.hr, { staff_id: ok, day: `${m}-05`, minutes: 60, reason: 'TEST' });
  assert.throws(() => P.createRun(c.db, c.hr, { month: m, close: true }), /still waiting/);
  assert.equal(T.monthClosed(c.db, m), false);
  const r = P.createRun(c.db, c.hr, { month: m, close: true, confirm: true });
  assert.equal(T.monthClosed(c.db, m), true);
  assert.equal(r.net_h ?? r.run.net_h, v.net_h, 'the same figures as shown before');
  assert.equal(P.payMonth(c.db, c.hr).run.id, r.run.id);
  void ot;
});

test('payroll: figures that changed are never sent or approved', () => {
  const c = setup(), m = lastMonth(), sid = paid(c, 'T1', '4000');
  const id = P.createRun(c.db, c.hr, { month: m, close: true }).run.id;
  H.addSalary(c.db, c.hr, sid, { effective_from: `${m}-01`, basic: '5000', reason: 'TEST raise' });
  assert.equal(P.getPayrun(c.db, c.hr, id).redo, true);
  assert.throws(() => P.stepRun(c.db, c.hr, id, { action: 'check' }), /works it out again/);
  P.recalcRun(c.db, c.hr, id);
  P.stepRun(c.db, c.hr, id, { action: 'check' });
  assert.throws(() => T.reopenMonth(c.db, c.hr, { month: m, reason: 'TEST' }), /with the CFO/);
  H.addSalary(c.db, c.hr, sid, { effective_from: `${m}-01`, basic: '9000', reason: 'TEST behind the CFO’s back' });
  assert.equal(P.getPayrun(c.db, c.cfo, id).can.approve, false);
  assert.throws(() => P.stepRun(c.db, c.cfo, id, { action: 'approve' }), /works it out again/);
  // accounts can still send it back; attendance is opened, closed and worked out in one step
  P.stepRun(c.db, c.acc, id, { action: 'send_back', note: 'TEST' });
  T.reopenMonth(c.db, c.hr, { month: m, reason: 'TEST' });
  assert.throws(() => P.stepRun(c.db, c.hr, id, { action: 'check' }), /opened again/);
  P.recalcRun(c.db, c.hr, id, { close: true });
  P.stepRun(c.db, c.hr, id, { action: 'check' });
  assert.equal(P.stepRun(c.db, c.cfo, id, { action: 'approve' }).run.status, 'APPROVED');
  assert.ok(c.db.prepare("SELECT 1 FROM notifications WHERE user_id=? AND title LIKE '%approved: download the bank file%'").get(c.hr.id), 'HR hears that it can be paid');
});

test('payroll: compared with last month, and a changed bank account is shown', () => {
  const c = setup(), m = lastMonth(), m0 = before(m);
  const same = paid(c, 'T1', '4000'), raise = paid(c, 'T2', '3000', { iban: IBANS[1] }), gone = paid(c, 'T3', '3000', { iban: '' });
  whole(c, m0);
  H.addSalary(c.db, c.hr, raise, { effective_from: `${m}-01`, basic: '3100', reason: 'TEST' });
  ST.markLeft(c.db, c.admin, gone, { left_on: `${m0}-28` });
  const fresh = paid(c, 'T4', null, { iban: '', start_date: `${m}-01` });
  H.addSalary(c.db, c.hr, fresh, { effective_from: `${m}-01`, basic: '2000', reason: 'TEST' });
  H.saveProfile(c.db, c.hr, same, { iban: 'SA4420000001234567891234' });
  const r = P.createRun(c.db, c.hr, { month: m, close: true }), k = r.compare;
  assert.deepEqual([k.month, k.joined.map((x) => x.staff_id), k.gone.map((x) => x.staff_id)], [m0, [fresh], [gone]]);
  assert.deepEqual(k.changed.map((x) => [x.staff_id, x.before_h, x.net_h, x.why]), [[raise, 300000, 310000, [{ k: 'basic_h', h: 10000 }]]], 'a new salary shows even when small');
  assert.deepEqual(r.checks.find((x) => x.code === 'BANK_CHANGED').people.map((p) => p.staff_id), [same]);
  // the account of the approved payroll is remembered: a change after it shows as well
  P.stepRun(c.db, c.hr, r.run.id, { action: 'check' });
  assert.ok(!codes(P.stepRun(c.db, c.cfo, r.run.id, { action: 'approve' })).includes('BANK_CHANGED'));
  H.saveProfile(c.db, c.hr, same, { iban: IBANS[0] });
  assert.match(P.getPayrun(c.db, c.cfo, r.run.id).checks.find((x) => x.code === 'BANK_CHANGED').title, /after the CFO approved/);
  // one person without an account does not hold up the others
  assert.throws(() => P.bankFile(c.db, c.hr, r.run.id), /missing for: T4/);
  const file = P.bankFile(c.db, c.hr, r.run.id, { without_missing: '1' }).text;
  assert.ok(file.includes('T1,') && !file.includes('T4,'));
});

test('payroll: an advance never takes more than the pay left, and pay below zero stops the payroll', () => {
  const c = setup(), m = lastMonth(), sid = paid(c, 'T1', '3000');
  const adv = (h, months) => c.db.prepare("INSERT INTO hr_advances (staff_id, amount_h, months, first_month, paid_date, created_at) VALUES (?,?,?,?,?,?)").run(sid, h, months, m, `${m}-01`, S.now());
  adv(200000, 1);
  const run = P.createRun(c.db, c.hr, { month: m, close: true }).run.id;
  const r = P.addItem(c.db, c.hr, run, { staff_id: sid, kind: 'DEDUCT', amount: '1500', reason: 'TEST' });
  assert.deepEqual([r.lines[0].advance_h, r.lines[0].net_h, r.lines[0].detail.advance_cut_h], [150000, 0, 50000]);
  assert.ok(codes(r).includes('ADVANCE_CUT') && codes(r).includes('OVER_HALF'));
  const bad = P.addItem(c.db, c.hr, run, { staff_id: sid, kind: 'DEDUCT', amount: '2000', reason: 'TEST more' });
  assert.equal(bad.can.check, false);
  assert.throws(() => P.stepRun(c.db, c.hr, run, { action: 'check' }), /more than the pay: T1/);
  P.removeItem(c.db, c.hr, run, bad.items[1].id);
  P.stepRun(c.db, c.hr, run, { action: 'check' }); P.stepRun(c.db, c.cfo, run, { action: 'approve' });
  assert.equal(P.listAdvances(c.db, c.hr).advances[0].left_h, 50000, 'the rest is still owed');
  assert.equal(P.computeLine(c.db, sid, D.slice(0, 7), null).advance_h, 50000, 'and taken in the next month');
});

test('payroll: a settlement made before the payroll took an instalment is made again', () => {
  const c = setup(), m = lastMonth(), sid = paid(c, 'T1', '3000');
  c.db.prepare("INSERT INTO hr_advances (staff_id, amount_h, months, first_month, paid_date, created_at) VALUES (?,?,?,?,?,?)").run(sid, 100000, 2, m, `${m}-01`, S.now());
  const x = P.createSettlement(c.db, c.hr, sid, { last_day: D, reason: 'ENDED' });
  assert.equal(x.advances_h, 100000);
  whole(c, m);
  assert.throws(() => P.stepSettlement(c.db, c.cfo, x.id, { action: 'approve' }), /has changed/);
});

test('payroll: many bonuses and deductions pasted from Excel, all or none', () => {
  const c = setup(), m = lastMonth(); paid(c, 'T1', '3000'); paid(c, 'T2', '3000');
  const id = P.createRun(c.db, c.hr, { month: m, close: true }).run.id, go = (text, more = {}) => P.addItems(c.db, c.hr, id, { text, ...more });
  const text = 'Number\tAmount\tReason\nT1\t1,200.50\tTEST bonus\nt2\t-٥٠\t\n';
  assert.throws(() => go(text), /Line 3: needs a reason/);
  assert.throws(() => go('T1\t100\tTEST\nT9\t5\tTEST'), /T9 is not in this payroll/);
  assert.throws(() => go('T1,1,200'), /needs a reason/, 'a thousands comma is not read as a column');
  assert.throws(() => P.addItems(c.db, c.cfo, id, { text }), (e) => e.status === 403);
  const dry = go(text, { reason: 'TEST uniform', dry: true });
  assert.deepEqual([dry.rows.length, dry.add_h, dry.deduct_h], [2, 120050, 5000]);
  assert.equal(P.getPayrun(c.db, c.hr, id).items.length, 0);
  assert.deepEqual(go(text, { reason: 'TEST uniform' }).lines.map((l) => l.net_h), [420050, 295000]);
  assert.throws(() => go(text, { reason: 'TEST uniform' }), /already has this amount/, 'pasting twice adds nothing');
});

test('payroll: GOSI for Saudis first registered from 3 July 2024 rises each July; lateness and demo logins', () => {
  const c = setup(), st = H.settings(c.db), g = (registered, month) => P.internal.gosiOf(st, true, { basic_h: 1000000, housing_h: 0 }, { registered, month });
  assert.deepEqual([g('2020-01-01', '2026-12').emp_h, g(null, '2026-12').emp_h], [97500, 97500]);
  assert.deepEqual(['2025-06', '2025-07', '2026-06', '2026-12', '2027-07', '2028-07', '2031-01'].map((x) => g('2024-07-03', x).emp_h), [97500, 102500, 102500, 107500, 112500, 117500, 117500]);
  assert.equal(g('2025-01-01', '2026-12').er_h, 127500);
  assert.equal(P.internal.gosiOf(st, false, { basic_h: 1000000, housing_h: 0 }, { registered: '2025-01-01', month: '2026-12' }).emp_h, 0);
  assert.equal(st.late_deduct, false, 'lateness is not taken from pay unless HR switches it on');
  const sid = paid(c, 'T1', '3000'), u = login(c, sid);
  c.db.prepare('UPDATE users SET demo=1 WHERE id=?').run(u.id);
  assert.equal(P.payMonth(c.db, c.hr).people, 0, 'an app store reviewer is never paid');
});

test('payroll: making and opening it reads the database a fixed number of times, however many people', () => {
  const count = (people) => {
    const c = setup(), m = lastMonth();
    for (let i = 0; i < people; i++) paid(c, `T${i}`, '3000');
    let n = 0; const prep = c.db.prepare.bind(c.db);
    c.db.prepare = (q) => { n++; return prep(q); };
    P.payMonth(c.db, c.hr); const a = n; n = 0;
    P.createRun(c.db, c.hr, { month: m, close: true }); const b = n;
    delete c.db.prepare;
    return [a, b];
  };
  assert.deepEqual(count(2), count(30));
});

test('reference photo: only HR sets it; seen only by HR, the direct manager and the person, like the clock-in selfies', () => {
  const c = setup();
  const boss = c.person('T950'), a = c.person('T951'), b = c.person('T952');
  H.saveProfile(c.db, c.hr, a, { manager_staff_id: boss });
  const ua = login(c, a), ub = login(c, b), uboss = login(c, boss);
  const PNG = 'data:image/png;base64,' + Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]).toString('base64');
  // nobody but HR can set it, and it must be a real JPEG or PNG
  for (const u of [c.admin, c.cfo, c.acc, ua, uboss]) assert.throws(() => H.setPhoto(c.db, u, a, { photo: JPEG }), (e) => e.status === 403);
  assert.throws(() => H.setPhoto(c.db, c.hr, a, {}), /Choose a photo/);
  assert.throws(() => H.setPhoto(c.db, c.hr, a, { photo: 'data:image/gif;base64,' + Buffer.from('GIF89a').toString('base64') }), /JPEG or PNG/);
  assert.throws(() => H.setPhoto(c.db, c.hr, a, { photo: 'data:image/jpeg;base64,' + Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(1.6e6)]).toString('base64') }), (e) => e.status === 413);
  assert.throws(() => H.getPhoto(c.db, c.hr, a), (e) => e.status === 404, 'no photo yet');
  assert.equal(H.getEmployee(c.db, c.hr, a).photo_at, null);
  H.setPhoto(c.db, c.hr, a, { photo: JPEG });
  // HR, the direct manager and the person see it
  for (const u of [c.hr, uboss, ua]) assert.equal(H.getPhoto(c.db, u, a).mime, 'image/jpeg');
  // everyone else gets "not found", including roles that may read employee files
  for (const u of [c.admin, c.cfo, c.acc, ub]) assert.throws(() => H.getPhoto(c.db, u, a), (e) => e.status === 404);
  const first = H.getEmployee(c.db, c.hr, a).photo_at;
  assert.ok(first);
  assert.ok(H.getEmployee(c.db, uboss, a).photo_at, 'the manager team view says there is a photo');
  assert.ok(H.getEmployee(c.db, ua, a).photo_at);
  assert.equal(H.getEmployee(c.db, c.admin, a).photo_at, undefined, 'the administrator is not told about it');
  assert.ok(T.myAttendance(c.db, uboss, { staff_id: a }).staff.photo_at, 'shown beside the selfies in the punches list');
  assert.ok(T.myAttendance(c.db, ua, {}).staff.photo_at);
  // replacing keeps one photo per person; removing is HR only and written in the history
  const firstFile = c.db.prepare('SELECT file_name FROM hr_photos WHERE staff_id=?').get(a).file_name;
  H.setPhoto(c.db, c.hr, a, { photo: PNG });
  assert.equal(H.getPhoto(c.db, ua, a).mime, 'image/png');
  assert.equal(readFile(c.db, firstFile), null, 'the replaced picture is deleted from the file store');
  const secondFile = c.db.prepare('SELECT file_name FROM hr_photos WHERE staff_id=?').get(a).file_name;
  assert.equal(c.db.prepare('SELECT COUNT(*) n FROM hr_photos WHERE staff_id=?').get(a).n, 1);
  assert.throws(() => H.removePhoto(c.db, c.admin, a), (e) => e.status === 403);
  H.removePhoto(c.db, c.hr, a);
  assert.throws(() => H.getPhoto(c.db, c.hr, a), (e) => e.status === 404);
  assert.equal(readFile(c.db, secondFile), null, 'the removed picture is deleted from the file store');
  const hist = H.getEmployee(c.db, c.hr, a).history.map((h) => h.summary);
  for (const w of ['Reference photo added', 'Reference photo replaced', 'Reference photo removed']) assert.ok(hist.includes(w), w);
});

test('annual leave: only so many unused days go into the next service year; the rest stays due, HR can grant it', () => {
  const c = setup();
  const sid = c.person('T760');
  const start = `${Number(D.slice(0, 4)) - 4}${D.slice(4)}`.replace('-02-29', '-02-28');
  H.saveProfile(c.db, c.hr, sid, { start_date: start, gender: 'M' });
  const u = login(c, sid), annual = c.db.prepare("SELECT * FROM hr_leave_types WHERE code='ANNUAL'").get();
  const near = (a, b, why) => assert.ok(Math.abs(a - b) < 0.2, `${why}: ${a} is not about ${b}`);
  // four full years at 21 days with nothing taken: 84 days due, of which 30 can be asked for
  let b = T.balanceOf(c.db, sid, annual, D);
  near(b.balance, 84, 'all that is due'); near(b.available, 30, 'the limit'); near(b.over_carry, 54, 'set apart');
  // the day before the new service year the year's own days are still there
  near(T.balanceOf(c.db, sid, annual, S.addDays(D, -1)).available, 51, 'the last day of the year');
  const first = S.addDays(D, 1), last = S.addDays(D, 45);
  const ask = (user) => T.askLeave(c.db, user, { staff_id: sid, type_id: annual.id, start_date: first, end_date: last });
  assert.throws(() => ask(u), /above the carry-over limit: ask HR/);
  const r = ask(c.hr);
  assert.ok(r.days > 31, 'HR can grant them');
  H.decideRequest(c.db, c.hr, r.id, { approve: true });   // HR entered it for the person, so HR decides
  b = T.balanceOf(c.db, sid, annual, last);
  near(b.balance, 84 + (45 * 21) / 365 - r.days, 'due after the leave');
  near(b.available + b.over_carry, b.balance, 'what can be asked for and what is set apart make up the balance');
  // a higher limit sets less apart
  H.saveSettings(c.db, c.hr, { carry_max_days: 366 });
  assert.equal(T.balanceOf(c.db, sid, annual, D).over_carry, 0);
  assert.equal(T.balanceOf(c.db, sid, annual, last).available, T.balanceOf(c.db, sid, annual, last).balance);
});

test('lateness: HR chooses per person in the payroll; the setting is only the starting choice', () => {
  const c = setup(), m = lastMonth();
  const a = paid(c, 'T1300', '3000', { work_start: '09:00', work_end: '17:00', work_days: [0, 1, 2, 3, 4, 5, 6] }), b = paid(c, 'T1301', '3000', { iban: IBANS[1], work_start: '09:00', work_end: '17:00', work_days: [0, 1, 2, 3, 4, 5, 6] });
  const put = (sid, kind, d, hhmm) => c.db.prepare("INSERT INTO hr_punches (staff_id, kind, at, day, source, created_by, created_at) VALUES (?,?,?,?,'APP',?,?)").run(sid, kind, new Date(Date.parse(`${d}T${hhmm}:00+03:00`)).toISOString(), d, c.hr.id, S.now());
  for (let d = `${m}-01`; d.slice(0, 7) === m; d = S.addDays(d, 1)) for (const sid of [a, b]) { put(sid, 'IN', d, '09:25'); put(sid, 'OUT', d, '17:00'); } // 25 minutes late every day (grace 10), well over the free hour
  const run = P.createRun(c.db, c.hr, { month: m, close: true });
  const la = () => P.getPayrun(c.db, c.hr, run.run.id).lines.find((l) => l.staff_id === a), lb = () => P.getPayrun(c.db, c.hr, run.run.id).lines.find((l) => l.staff_id === b);
  assert.ok(la().detail.late_worth_h > 0 && la().late_h === 0, 'the setting is off: lateness is counted but not taken');
  assert.equal(la().detail.late_choice, null);
  assert.ok(codes(P.getPayrun(c.db, c.hr, run.run.id)).includes('LATE_CHOOSE'), 'late people not yet decided are listed');
  assert.throws(() => P.setLate(c.db, c.cfo, run.run.id, { staff_ids: [a], deduct: true }), (e) => e.status === 403);
  assert.throws(() => P.setLate(c.db, c.hr, run.run.id, { staff_ids: [a], deduct: 'yes' }), /or not/);
  P.setLate(c.db, c.hr, run.run.id, { staff_ids: [a], deduct: true });
  assert.equal(la().late_h, la().detail.late_worth_h, 'deducted for the one HR chose');
  assert.equal(la().detail.late_choice, true);
  assert.equal(lb().late_h, 0, 'not for the other');
  // the setting switched on: whoever HR has not decided follows it, whoever HR decided keeps the choice
  H.saveSettings(c.db, c.hr, { late_deduct: true });
  P.setLate(c.db, c.hr, run.run.id, { staff_ids: [a], deduct: false });
  P.recalcRun(c.db, c.hr, run.run.id, { close: true });
  assert.equal(la().late_h, 0, 'HR said no for this person, whatever the setting');
  assert.equal(lb().late_h, lb().detail.late_worth_h, 'the setting decides for the person HR did not choose');
  P.stepRun(c.db, c.hr, run.run.id, { action: 'check' });
  assert.throws(() => P.setLate(c.db, c.hr, run.run.id, { staff_ids: [a], deduct: true }), /draft/);
  assert.ok(c.db.prepare("SELECT 1 FROM audit_log WHERE action='HR_PAYROLL' AND summary LIKE 'Lateness%'").get(), 'each choice is in the change log');
});

test('bank file try-out: two or three people, SAR 1 each, the real layout, nothing saved', () => {
  const c = setup();
  const a = paid(c, 'T1400', '3000'), b = paid(c, 'T1401', '3000', { iban: IBANS[1] }), d = c.person('T1402');
  assert.throws(() => P.bankTest(c.db, c.hr, { staff: `${a}` }), /two or three/);
  assert.throws(() => P.bankTest(c.db, c.acc, { staff: `${a},${b}` }), (e) => e.status === 403);
  assert.throws(() => P.bankTest(c.db, c.hr, { staff: `${a},${d}` }), /IBAN is missing for: T1402/);
  const lines = P.bankTest(c.db, c.hr, { staff: `${a},${b}` }).text.replace(/^\ufeff/, '').trim().split('\r\n');
  assert.equal(lines[0], 'Employee Number,Employee Name,National ID / Iqama,IBAN,Bank,Basic Salary,Housing Allowance,Other Earnings,Deductions,Net Salary,Payment Month');
  assert.equal(lines.length, 3);
  assert.match(lines[1], /^T1400,TEST T1400,2123456789,SA0380000000608010167519,,1\.00,0\.00,0\.00,0\.00,1\.00,\d{4}-\d{2}$/);
  assert.equal(c.db.prepare('SELECT COUNT(*) n FROM hr_payruns').get().n, 0, 'it is not a payroll');
  assert.ok(c.db.prepare("SELECT 1 FROM audit_log WHERE summary LIKE 'Test bank file made for T1400, T1401%'").get(), 'it is written down');
});

test('pay from Excel: checked row by row, empty cells keep what is saved, problems are left out, saved through the file rules', () => {
  const c = setup();
  const U = require('../src/hrpayload');
  const a = paid(c, 'T1500', '3000'), b = c.person('T1501'), gone = c.person('T1502');
  ST.markLeft(c.db, c.admin, gone, { left_on: D, reason: 'TEST' });
  assert.throws(() => U.payForm(c.db, c.acc), (e) => e.status === 403);
  const form = U.payForm(c.db, c.hr);
  assert.deepEqual(form.people.map((p) => [p.staff_no, p.basic, p.iban]), [['T1500', '3000.00', IBANS[0]], ['T1501', '', null]], 'everyone working now, with what is saved');
  assert.equal(c.db.prepare("SELECT COUNT(*) n FROM hr_pay_views WHERE what='upload-form'").get().n, 2, 'the form is a look at pay');
  const rows = [
    { row: 2, staff_no: 'T1500', name: 'TEST T1500', housing: '500' }, // only housing changes; basic stays 3000
    { row: 3, staff_no: 't1501', name: 'Someone Else', basic: '٤٬٥٠٠', iban: IBANS[0], id_number: '2123456781', start_date: '01/03/2026', bank_name: 'TEST Bank' },
    { row: 4, staff_no: 'T1502', basic: '1000' }, { row: 5, staff_no: 'T9999', basic: '1000' }, { row: 6, staff_no: 'T1500', basic: '1' }, { row: 7, staff_no: 'T1501', iban: 'SA0380000000608010167518' },
  ];
  const seen = U.importPay(c.db, c.hr, { rows, effective_from: `${D.slice(0, 7)}-01`, commit: false });
  assert.deepEqual(seen.counts, { UPDATE: 2, SAME: 0, PROBLEM: 4 });
  const r2 = seen.rows.find((x) => x.row === 2), r3 = seen.rows.find((x) => x.row === 3);
  assert.deepEqual(r2.changes.map((x) => [x.field, x.from, x.to]), [['Housing', '0.00', '500.00']]);
  assert.ok(r3.changes.some((x) => x.field === 'Basic salary' && x.to === '4500.00'), 'Arabic digits are read');
  assert.ok(r3.warnings.some((w) => /name in the file is different/.test(w)) && r3.warnings.some((w) => /same IBAN is on T1500/.test(w)));
  assert.deepEqual(seen.rows.filter((x) => x.action === 'PROBLEM').map((x) => x.error), ['This person has left', 'Not in the staff list. Add the person in Staff first.', 'The same person is twice in the file', 'The same person is twice in the file']);
  assert.equal(c.db.prepare('SELECT COUNT(*) n FROM hr_salaries').get().n, 1, 'nothing saved on a check');
  const out = U.importPay(c.db, c.hr, { rows, effective_from: `${D.slice(0, 7)}-01`, commit: true });
  assert.equal(out.saved, 2);
  const fa = H.getEmployee(c.db, c.hr, a), fb = H.getEmployee(c.db, c.hr, b);
  assert.deepEqual([fa.salaries[0].basic_h, fa.salaries[0].housing_h, fa.salaries.length], [300000, 50000, 2], 'a new pay record; the old one stays');
  assert.deepEqual([fb.salaries[0].basic_h, fb.profile.iban, fb.profile.id_number, fb.profile.start_date, fb.profile.bank_name], [450000, IBANS[0], '2123456781', '2026-03-01', 'TEST Bank']);
  assert.equal(U.importPay(c.db, c.hr, { rows: [rows[0]], effective_from: `${D.slice(0, 7)}-01`, commit: false }).rows[0].action, 'SAME', 'uploading the same file again changes nothing');
  // a later pay change on record, a month already approved, and no start date, are refused
  const later = U.importPay(c.db, c.hr, { rows: [{ row: 2, staff_no: 'T1500', basic: '3100' }], effective_from: '2022-06-01', commit: false }).rows[0];
  assert.match(later.error, /later pay change/);
  const m = lastMonth();
  whole(c, m);
  const blocked = U.importPay(c.db, c.hr, { rows: [{ row: 2, staff_no: 'T1500', basic: '3100' }], effective_from: `${m}-01`, commit: false }).rows[0];
  assert.equal(blocked.action, 'PROBLEM'); assert.match(blocked.error, /already approved/);
  assert.match(U.importPay(c.db, c.hr, { rows: [{ row: 2, staff_no: 'T1500', basic: '3100' }], commit: false }).rows[0].error, /date the new pay starts/);
});

test('schedules: HR reads the staff list, keeps the facts and makes schedules; only the administrator adds or imports people', () => {
  const c = setup();
  const SF = require('../src/stafffacts'), SC = require('../src/schedules');
  const sid = c.person('T1600');
  assert.equal(ST.listStaff(c.db, c.hr).staff.length, 1);
  assert.equal(ST.getStaff(c.db, c.hr, sid).staff_no, 'T1600');
  assert.ok(SF.listPlaces(c.db, c.hr).places.length >= 1);
  SF.saveFacts(c.db, c.hr, sid, { scheduling: 'SCHEDULED', roles: ['CASHIER'], shifts: ['DAY'], day_off: 'Fri', daily_hours: 8 });
  assert.equal(SF.getFacts(c.db, c.hr, sid).facts.day_off, 'Fri');
  assert.equal(SC.listSchedules(c.db, c.hr, {}).schedules.length, 0);
  for (const u of [c.acc, c.cfo]) assert.throws(() => ST.listStaff(c.db, u), (e) => e.status === 403);
  assert.throws(() => ST.createStaff(c.db, c.hr, { staff_no: 'T1601', name: 'TEST', job_title: 'Cashier' }), (e) => e.status === 403 && /administrator/.test(e.message));
  assert.throws(() => ST.updateStaff(c.db, c.hr, sid, { staff_no: 'T1600', name: 'TEST x' }), (e) => e.status === 403);
  assert.throws(() => ST.markLeft(c.db, c.hr, sid, { left_on: D, reason: 'TEST' }), (e) => e.status === 403);
  assert.throws(() => SF.importFacts(c.db, c.hr, { people: [] }), (e) => e.status === 403);
});

test('final settlement: approving it marks the person as left and nothing is paid after the last day', () => {
  const c = setup(), m = lastMonth(), m2 = before(m);
  const sid = paid(c, 'T1050', '5000'), u = login(c, sid);
  const lastDay = `${m2}-15`;
  const x = P.createSettlement(c.db, c.hr, sid, { last_day: lastDay, reason: 'RESIGNED' });
  P.stepSettlement(c.db, c.cfo, x.id, { action: 'approve' });
  const s = c.db.prepare('SELECT status, left_on FROM staff WHERE id=?').get(sid);
  assert.deepEqual([s.status, s.left_on], ['LEFT', lastDay], 'marked as left on the settlement day');
  assert.equal(c.db.prepare('SELECT active FROM users WHERE id=?').get(u.id).active, 0, 'the employee login is switched off');
  assert.equal(c.db.prepare('SELECT COUNT(*) n FROM sessions WHERE user_id=?').get(u.id).n, 0);
  assert.ok(c.db.prepare("SELECT 1 FROM audit_log WHERE action='STAFF_LEFT' AND entity_id=?").get(sid));
  const list = P.listSettlements(c.db, c.hr).settlements.find((r) => r.id === x.id);
  assert.deepEqual([list.left, list.left_differs], [true, false]);
  // the payroll of the next month has no line for them, even if someone put them back to ACTIVE
  c.db.prepare("UPDATE staff SET status='ACTIVE', left_on=NULL WHERE id=?").run(sid);
  // a settlement whose last day falls inside the month: paid up to it, and the check points it out
  const sid2 = paid(c, 'T1051', '3000');
  const x2 = P.createSettlement(c.db, c.hr, sid2, { last_day: `${m}-10`, reason: 'ENDED' });
  P.stepSettlement(c.db, c.cfo, x2.id, { action: 'approve' });
  const v = P.payMonth(c.db, c.hr);
  assert.ok(!v.checks.find((x) => x.code === 'SETTLED')?.people.some((p) => p.staff_id === sid), 'no line for a last day before the month');
  assert.deepEqual(v.checks.find((x) => x.code === 'SETTLED').people.map((p) => p.staff_id), [sid2]);
  const run = P.createRun(c.db, c.hr, { month: m, close: true }).run;
  assert.ok(!c.db.prepare('SELECT 1 FROM hr_payrun_lines WHERE run_id=? AND staff_id=?').get(run.id, sid), 'no pay after a settled last day');
  const line = c.db.prepare('SELECT * FROM hr_payrun_lines WHERE run_id=? AND staff_id=?').get(run.id, sid2);
  assert.ok(line && line.gross_h < 300000 && line.gross_h > 0, 'paid only up to the 10th');
  // someone the administrator already marked as left on another day keeps that day; the answer says so
  const sid3 = paid(c, 'T1052', '3000');
  ST.markLeft(c.db, c.admin, sid3, { left_on: S.addDays(D, -2) });
  const x3 = P.createSettlement(c.db, c.hr, sid3, { last_day: S.addDays(D, -5), reason: 'ENDED' });
  const out = P.stepSettlement(c.db, c.cfo, x3.id, { action: 'approve' });
  assert.match(out.warning, /Already marked as left/);
  assert.equal(c.db.prepare('SELECT left_on FROM staff WHERE id=?').get(sid3).left_on, S.addDays(D, -2));
});

test('final settlement: a person who comes back is paid again from the new start date, and until then the payroll check names them (review of PR 231)', () => {
  const c = setup(), m = lastMonth(), m2 = before(m);
  const sid = paid(c, 'T1055', '4000');
  const x = P.createSettlement(c.db, c.hr, sid, { last_day: `${m2}-10`, reason: 'RESIGNED' });
  P.stepSettlement(c.db, c.cfo, x.id, { action: 'approve' });
  P.stepSettlement(c.db, c.hr, x.id, { action: 'paid', paid_date: D });
  // back at work, but nobody set a new start date: not paid, and the check says so
  ST.returnStaff(c.db, c.admin, sid, { reason: 'TEST came back' });
  let v = P.payMonth(c.db, c.hr, { month: m });
  assert.equal(v.people, 0, 'not in the payroll until a new start date is set');
  assert.deepEqual(v.checks.find((k) => k.code === 'SETTLED_ACTIVE').people.map((p) => p.staff_id), [sid]);
  // with the new start date the old settlement is history: paid for the month, and a second settlement is possible
  H.saveProfile(c.db, c.hr, sid, { start_date: `${m}-01` });
  v = P.payMonth(c.db, c.hr, { month: m });
  assert.equal(v.people, 1, 'paid again');
  assert.ok(!v.checks.find((k) => k.code === 'SETTLED_ACTIVE'));
  const run = P.createRun(c.db, c.hr, { month: m, close: true }).run.id;
  const line = c.db.prepare('SELECT gross_h FROM hr_payrun_lines WHERE run_id=? AND staff_id=?').get(run, sid);
  assert.equal(line?.gross_h, 400000, 'paid the full month again');
  assert.ok(P.createSettlement(c.db, c.hr, sid, { last_day: S.addDays(D, 3), reason: 'ENDED' }).id);
});

test('payroll: a schedule whose shifts have no times is pointed out, since those days are never counted absent', () => {
  const c = setup(), m = lastMonth();
  const sid = paid(c, 'T1060', '4000'), b1 = c.db.prepare('SELECT id FROM branches ORDER BY id LIMIT 1').get().id;
  const s = Number(c.db.prepare("INSERT INTO schedules (name, kind, start_date, end_date, version, status, draft, created_by, created_at, updated_at) VALUES ('TEST','BRANCH',?,?,1,'ACTIVE',0,?,?,?)").run(`${m}-01`, `${m}-28`, c.admin.id, S.now(), S.now()).lastInsertRowid);
  c.db.prepare("INSERT INTO schedule_people (schedule_id, job, staff_id, position, hide_off) VALUES (?,'CASHIER',?,1,0)").run(s, sid);
  for (let i = 1; i <= 20; i++) c.db.prepare("INSERT INTO schedule_shifts (schedule_id, job, staff_id, day, seq, kind, branch_id) VALUES (?,'CASHIER',?,?,1,'D',?)").run(s, sid, `${m}-${String(i).padStart(2, '0')}`, b1);
  const r = P.payMonth(c.db, c.hr);
  assert.ok(codes(r).includes('NO_TIMES'), codes(r).join());
  assert.match(r.checks.find((x) => x.code === 'NO_TIMES').people[0].note, /20 days/);
  // the Workplaces page says which places have shifts without times
  const SF = require('../src/stafffacts');
  SF.savePlace(c.db, c.hr, `b${b1}`, { shift_pattern: 'TWO' });
  assert.equal(SF.listPlaces(c.db, c.hr).places.find((p) => p.ref.toLowerCase() === `b${b1}`).no_times, true);
  SF.savePlace(c.db, c.hr, `b${b1}`, { shift_pattern: 'TWO', day_start: '09:00', day_end: '17:00', eve_start: '17:00', eve_end: '23:00' });
  assert.equal(SF.listPlaces(c.db, c.hr).places.find((p) => p.ref.toLowerCase() === `b${b1}`).no_times, false);
});

test('leave papers: the medical report opens for HR, the CFO and the person; the manager only sees that there is one', () => {
  const c = setup();
  const boss = c.person('T1070'), a = c.person('T1071');
  H.saveProfile(c.db, c.hr, a, { manager_staff_id: boss, start_date: '2022-01-01' });
  const uboss = login(c, boss), ua = login(c, a), sick = c.db.prepare("SELECT id FROM hr_leave_types WHERE code='SICK'").get().id;
  const r = T.askLeave(c.db, ua, { type_id: sick, start_date: S.addDays(D, 1), end_date: S.addDays(D, 2), data: JPEG }).id;
  assert.ok(T.getLeaveDoc(c.db, c.hr, r).mime);
  assert.ok(T.getLeaveDoc(c.db, c.cfo, r).mime);
  assert.ok(T.getLeaveDoc(c.db, ua, r).mime);
  assert.throws(() => T.getLeaveDoc(c.db, uboss, r), (e) => e.status === 404);
  const seen = H.getRequest(c.db, uboss, r);
  assert.deepEqual([seen.data.doc, seen.data.doc_private], [null, true]);
  assert.ok(H.getRequest(c.db, c.hr, r).data.doc);
});
