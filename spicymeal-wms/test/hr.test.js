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
  assert.throws(() => P.stepRun(c.db, c.cfo, run.run.id, { action: 'approve' }), /check the payroll before/);
  P.stepRun(c.db, c.acc, run.run.id, { action: 'check' });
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
