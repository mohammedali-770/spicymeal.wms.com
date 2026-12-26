'use strict';
// Staff awards: the order of the candidates, who may choose, what everyone sees. All people and branches are made up and marked TEST.
const test = require('node:test');
const assert = require('node:assert/strict');
const { openDb } = require('../src/db');
const S = require('../src/services');
const ST = require('../src/staff');
const H = require('../src/hr');
const RV = require('../src/hrreview');
const AW = require('../src/awards');
const { hashPassword } = require('../src/crypto');

const { prevMonth, monthStart, monthEnd } = H.internal;
const M = prevMonth(S.today().slice(0, 7)), day = (n) => S.addDays(monthStart(M), n);
const status = (n, re) => (e) => { assert.equal(e.status, n, e.message); if (re) assert.match(e.message, re); return true; };

function setup() {
  const { db } = openDb(':memory:');
  const user = (email) => db.prepare('SELECT * FROM users WHERE email=?').get(email), admin = user('admin');
  const mk = (role, email) => { db.prepare('INSERT INTO users (name, email, password_hash, role) VALUES (?,?,?,?)').run(`TEST ${email}`, email, hashPassword('x'), role); return user(email); };
  const hr = mk('HR_MANAGER', 'test.hr'), [b1, b2] = db.prepare('SELECT id, branch_name FROM branches WHERE active=1 ORDER BY id LIMIT 2').all();
  const person = (no, b = b1) => ST.createStaff(db, admin, { staff_no: no, name: `TEST ${no}`, job_title: 'Cashier', department: 'Restaurants', branch_id: b.id }).id;
  const put = db.prepare('INSERT INTO hr_punches (staff_id, day, kind, at, source, created_by, created_at) VALUES (?,?,?,?,?,?,?)');
  /** n days at work, eight hours each; without a shift on the schedule no day is late. */
  const works = (sid, n) => { for (let i = 0; i < n; i++) for (const [k, h] of [['IN', '09:00'], ['OUT', '17:00']]) put.run(sid, day(i), k, `${day(i)}T${h}:00.000Z`, 'APP', admin.id, S.now()); };
  const count = (b) => db.prepare('INSERT INTO branch_counts (branch_id, count_date, created_by, created_at) VALUES (?,?,?,?)').run(b.id, day(5), admin.id, S.now());
  const login = (sid) => db.prepare('SELECT * FROM users WHERE id=?').get(H.linkLogin(db, hr, sid, {}).user_id);
  return { db, admin, hr, b1, b2, person, works, count, login, mk, notes: (u) => db.prepare('SELECT title FROM notifications WHERE user_id=? ORDER BY id').all(u.id).map((n) => n.title) };
}

test('awards: the candidates come from the clock, the branch score and the last review; few days or a warning leave a person out', () => {
  const x = setup(), { db, hr } = x;
  const a = x.person('T901'), b = x.person('T902'), few = x.person('T903'), warned = x.person('T904'), idle = x.person('T905');
  x.works(a, 20); x.works(b, 22); x.works(few, 5); x.works(warned, 25); x.count(x.b1);
  RV.issueWarning(db, hr, { staff_id: warned, level: 'FIRST', reason_kind: 'CONDUCT', incident_date: day(3), details: 'TEST', expected: 'TEST', lang: 'en' });
  let p = AW.page(db, hr, {});
  assert.equal(p.month, M); assert.deepEqual(p.branch.rows.map((r) => [r.branch_id, r.score]), [[x.b1.id, 100]], 'one count in the month is enough, also in a month of 31 days');
  assert.deepEqual(p.employee.rows.map((r) => [r.staff_id, r.place, r.days, r.score]), [[b, 1, 22, 100], [a, 2, 20, 100]], 'the same score: more days first');
  assert.deepEqual(p.employee.left_out, { few_days: 1, warned: 1 }); assert.ok(!p.employee.rows.some((r) => r.staff_id === idle));
  RV.addReview(db, hr, { staff_id: a, period_from: day(0), period_to: monthEnd(M), scores: { ATTENDANCE: 5, QUALITY: 5, SPEED: 5, TEAMWORK: 5, SERVICE: 5, RULES: 5 } });
  p = AW.page(db, hr, {}); assert.deepEqual(p.employee.rows.map((r) => [r.staff_id, r.review]), [[a, 5], [b, null]], 'then the better review');
  const adm = AW.page(db, x.admin, {}); assert.equal(adm.can.give, false); assert.ok(!('review' in adm.employee.rows[0]), 'only HR and the direct manager see a review');
  db.prepare("UPDATE hr_punches SET void_at=? WHERE staff_id=? AND kind='OUT' AND day<?").run(S.now(), a, day(3));
  assert.equal(AW.page(db, hr, {}).employee.rows.length, 2);
  for (const role of ['CFO', 'EMPLOYEE', 'BRANCH']) assert.throws(() => AW.page(db, { id: 1, role }, {}), status(403));
  assert.throws(() => AW.page(db, hr, { month: S.today().slice(0, 7) }), status(400, /not over yet/)); assert.throws(() => AW.page(db, hr, { month: '2020-01' }), status(400, /too long ago/));
});

test('awards: late, early, absent and missing punches lower the own part, and the branch the rest; everyone who shares the first score is listed', () => {
  const x = setup(), { db, hr } = x, a = x.person('T931'), good = [1, 2, 3, 4, 5, 6].map((i) => x.person('T94' + i, x.b1));
  const sch = Number(db.prepare("INSERT INTO schedules (name, kind, start_date, end_date, version, status, draft, created_by, created_at, updated_at) VALUES ('TEST','BRANCH',?,?,1,'ACTIVE',0,?,?,?)").run(day(0), monthEnd(M), x.admin.id, S.now(), S.now()).lastInsertRowid);
  db.prepare("INSERT INTO schedule_people (schedule_id, job, staff_id, position, hide_off) VALUES (?,'CASHIER',?,1,0)").run(sch, a);
  const sh = db.prepare("INSERT INTO schedule_shifts (schedule_id, job, staff_id, day, seq, kind, branch_id, time_from, time_to) VALUES (?,'CASHIER',?,?,1,?,?,?,?)");
  const put = (d, k, h) => db.prepare("INSERT INTO hr_punches (staff_id, day, kind, at, source, created_by, created_at) VALUES (?,?,?,?,'APP',?,?)").run(a, day(d), k, `${day(d)}T${h}:00.000Z`, x.admin.id, S.now());
  // 09:00 to 17:00 in Riyadh = 06:00 to 14:00: 16 good days, 2 late, 1 early, 1 absent, 1 without the punch out
  for (let d = 0; d < 21; d++) sh.run(sch, a, day(d), 'D', x.b1.id, '09:00', '17:00');
  for (let d = 0; d < 21; d++) { if (d === 19) continue; put(d, 'IN', d === 16 || d === 17 ? '07:00' : '06:00'); if (d !== 20) put(d, 'OUT', d === 18 ? '12:00' : '14:00'); }
  good.forEach((id) => x.works(id, 20)); x.count(x.b1);
  const p = AW.page(db, hr, {}), r = AW.internal.peopleList(db, hr, M, { rows: p.branch.rows, average: 80 }).rows.at(-1);
  assert.deepEqual([r.staff_id, r.late_days, r.early_days, r.absent_days, r.missing_punch, r.days], [a, 2, 1, 1, 1, 20]);
  assert.equal(r.own, 100 - 2 * 5 - 3 - 20 - 2); assert.equal(r.score, Math.round(65 * 0.7 + 100 * 0.3));
  assert.deepEqual(p.employee.rows.map((z) => z.staff_id), good, 'six people share the first score: all six, not five');
  db.prepare('UPDATE staff SET branch_id=NULL, workplace=? WHERE id=?').run('TEST Office', a);
  assert.equal(AW.internal.peopleList(db, hr, M, { rows: p.branch.rows, average: 80 }).rows.at(-1).score, Math.round(65 * 0.7 + 80 * 0.3), 'outside a branch: the average of all branches');
});

test('awards: HR chooses once, everyone sees a name and a few words, and it can be withdrawn with a reason', () => {
  const x = setup(), { db, hr } = x;
  const a = x.person('T911'), b = x.person('T912', x.b2), low = x.person('T913'), me = x.person('T914');
  x.works(a, 25); x.works(b, 24); x.works(low, 3); x.works(me, 26); x.count(x.b1);
  db.prepare('INSERT INTO hr_logins (user_id, staff_id, linked_by, linked_at) VALUES (?,?,?,?)').run(hr.id, me, x.admin.id, S.now());
  RV.addReview(db, x.mk('HR_MANAGER', 'test.hr2'), { staff_id: me, period_from: day(0), period_to: monthEnd(M), scores: { ATTENDANCE: 2, QUALITY: 2, SPEED: 2, TEAMWORK: 2, SERVICE: 2, RULES: 2 } });
  assert.equal(AW.page(db, hr, {}).employee.rows.find((r) => r.me).review, null, 'nobody sees their own review, HR neither');
  RV.issueWarning(db, hr, { staff_id: low, level: 'FIRST', reason_kind: 'CONDUCT', incident_date: day(1), details: 'TEST', expected: 'TEST', lang: 'en' });
  assert.ok(!AW.page(db, hr, {}).others.people.some((p) => p.id === low || p.id === me), 'the list to choose from has nobody the server refuses');
  assert.throws(() => AW.give(db, hr, { month: M, kind: 'EMPLOYEE', staff_id: low, why: 'x' }), status(400, /written warning/));
  db.prepare("UPDATE hr_warnings SET status='WITHDRAWN' WHERE staff_id=?").run(low);
  const ua = x.login(a), G = (body, u = hr) => AW.give(db, u, { month: M, ...body });
  assert.deepEqual(AW.latest(db).awards, [], 'nothing before HR has chosen');
  assert.throws(() => G({ kind: 'EMPLOYEE', staff_id: a }, x.admin), status(403)); assert.throws(() => G({ kind: 'X' }), status(400));
  assert.throws(() => G({ kind: 'EMPLOYEE', staff_id: me }), status(400, /yourself/));
  assert.throws(() => G({ kind: 'EMPLOYEE', staff_id: low }), status(400, /Reason is required/), 'not first on the list: say why');
  const { id } = G({ kind: 'EMPLOYEE', staff_id: a, message: 'Thank you for a perfect month', why: 'First after me' });
  assert.throws(() => G({ kind: 'EMPLOYEE', staff_id: b, why: 'x' }), status(409, /already given/));
  assert.match(x.notes(ua).at(-1), /You are the best employee of \d\d\/\d{4}/);
  G({ kind: 'BRANCH', branch_id: x.b1.id });
  assert.throws(() => G({ kind: 'BRANCH', branch_id: x.b2.id, why: 'x' }), status(409));
  const old = prevMonth(prevMonth(M)), op = AW.page(db, hr, { month: old }); assert.ok(op.branch.later && op.employee.later, 'a newer award stays on the first screen');
  AW.give(db, hr, { month: old, kind: 'BRANCH', branch_id: x.b2.id, why: 'x' });
  const seen = AW.latest(db).awards;
  assert.deepEqual(seen.map((z) => [z.kind, z.name, z.message]), [['EMPLOYEE', 'TEST T911', 'Thank you for a perfect month'], ['BRANCH', x.b1.branch_name, null]]);
  assert.ok(!/score|why|late|First after me/.test(JSON.stringify(seen)), 'none of the numbers and not the reason');
  assert.throws(() => AW.withdraw(db, x.admin, id, { reason: 'x' }), status(403)); assert.throws(() => AW.withdraw(db, hr, id, {}), status(400, /Reason/));
  AW.withdraw(db, hr, id, { reason: 'Wrong person' }); assert.throws(() => AW.withdraw(db, hr, id, { reason: 'again' }), status(409));
  assert.deepEqual(AW.latest(db).awards.map((z) => z.kind), ['BRANCH']);
  G({ kind: 'EMPLOYEE', staff_id: a, why: 'x' }); const h = AW.page(db, hr, {}).history;
  assert.deepEqual(h.map((z) => [z.kind, z.status]), [['EMPLOYEE', 'GIVEN'], ['BRANCH', 'GIVEN'], ['EMPLOYEE', 'WITHDRAWN'], ['BRANCH', 'GIVEN']]);
  db.prepare("UPDATE staff SET status='LEFT' WHERE id=?").run(a); assert.deepEqual(AW.latest(db).awards.map((z) => z.kind), ['BRANCH'], 'someone who left is not shown');
});

test('awards: HR is told once a month, from the third day at 09:00, and only when there is something to choose', () => {
  const x = setup(), { db, hr } = x, cur = S.today().slice(0, 7), at = (d, h) => new Date(`${cur}-${d}T${h}:00+03:00`);
  assert.equal(AW.reminder(db, at('02', '10:00')), 0); assert.equal(AW.reminder(db, at('03', '08:59')), 0);
  x.works(x.person('T921'), 16);
  assert.equal(AW.reminder(db, at('03', '09:05')), 1); assert.equal(AW.reminder(db, at('03', '10:05')), 0);
  assert.match(x.notes(hr).at(-1), /Choose the best branch and the best employee of \d\d\/\d{4}/);
});
