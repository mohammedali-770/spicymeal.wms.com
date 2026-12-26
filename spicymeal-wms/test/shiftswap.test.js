'use strict';
// Shift swaps: asking, the colleague's answer, the manager's approval, the schedule change and its log.
// All people are made up and marked TEST.
const test = require('node:test');
const assert = require('node:assert/strict');
const { openDb } = require('../src/db');
const S = require('../src/services');
const ST = require('../src/staff');
const H = require('../src/hr');
const SW = require('../src/shiftswap');
const { hashPassword } = require('../src/crypto');

const D = S.today(), day = (n) => S.addDays(D, n);

function setup() {
  const { db } = openDb(':memory:');
  const user = (email) => db.prepare('SELECT * FROM users WHERE email=?').get(email);
  const admin = user('admin');
  const mk = (role, email) => { db.prepare('INSERT INTO users (name, email, password_hash, role) VALUES (?,?,?,?)').run(`TEST ${email}`, email, hashPassword('x'), role); return user(email); };
  const hr = mk('HR_MANAGER', 'test.hr');
  const [b1, b2] = db.prepare('SELECT id, branch_name FROM branches ORDER BY id LIMIT 2').all();
  const person = (no) => ST.createStaff(db, admin, { staff_no: no, name: `TEST ${no}`, job_title: 'Cashier', department: 'Restaurants', branch_id: b1.id }).id;
  const login = (sid) => { const r = H.linkLogin(db, hr, sid, {}); return db.prepare('SELECT * FROM users WHERE id=?').get(r.user_id); };
  const boss = person('T900'), a = person('T901'), b = person('T902'), c = person('T903'), sup = person('T904');
  H.saveProfile(db, hr, a, { manager_staff_id: boss });
  const sched = Number(db.prepare("INSERT INTO schedules (name, kind, start_date, end_date, version, status, draft, created_by, created_at, updated_at) VALUES ('TEST plan','BRANCH',?,?,1,'ACTIVE',0,?,?,?)").run(day(-2), day(20), admin.id, S.now(), S.now()).lastInsertRowid);
  const join = (sid, job, pos) => db.prepare('INSERT INTO schedule_people (schedule_id, job, staff_id, position, hide_off) VALUES (?,?,?,?,0)').run(sched, job, sid, pos);
  join(a, 'CASHIER', 1); join(b, 'CASHIER', 2); join(c, 'CASHIER', 3); join(sup, 'SUPPORT', 1);
  const sh = (sid, d, kind, branch, from = null, to = null, job = 'CASHIER', seq = 1) =>
    db.prepare('INSERT INTO schedule_shifts (schedule_id, job, staff_id, day, seq, kind, branch_id, time_from, time_to) VALUES (?,?,?,?,?,?,?,?,?)').run(sched, job, sid, d, seq, kind, branch, from, to);
  // day 3: A works the day at branch 1, B the evening at branch 2, C the same as A. day 5: A is off, B works. day 7: both off.
  sh(a, day(3), 'D', b1.id, '10:00', '17:00'); sh(b, day(3), 'N', b2.id, '17:00', '23:30'); sh(c, day(3), 'D', b1.id, '10:00', '17:00');
  sh(b, day(5), 'DN', b2.id); sh(sup, day(3), 'D', b1.id, null, null, 'SUPPORT');
  const rows = (sid, d) => db.prepare('SELECT kind, branch_id, time_from, time_to FROM schedule_shifts WHERE schedule_id=? AND staff_id=? AND day=? ORDER BY seq').all(sched, sid, d).map((r) => `${r.kind}@${r.branch_id}${r.time_from ? ' ' + r.time_from : ''}`);
  const notes = (uid) => db.prepare('SELECT title FROM notifications WHERE user_id=? ORDER BY id').all(uid).map((n) => n.title);
  return { db, admin, hr, b1, b2, sched, boss, a, b, c, sup, ua: login(a), ub: login(b), uc: login(c), uboss: login(boss), usup: login(sup), rows, notes, sh, login, person };
}

test('shift swap: who can be asked, and what is refused', () => {
  const x = setup();
  const m = SW.mine(x.db, x.ua);
  assert.equal(m.linked, true);
  assert.equal(m.my_days.length, 20, 'every coming day of the schedule, from tomorrow');
  assert.deepEqual(m.my_days.find((d) => d.day === day(3)).shifts.map((s) => [s.label, s.place, s.from]), [['Day', x.b1.branch_name, '10:00']]);
  assert.equal(m.my_days.find((d) => d.day === day(5)).off, true);
  // colleagues of the same job whose day differs: B, not C (same shift), not the support worker
  const o = SW.options(x.db, x.ua, { day: day(3), with: x.b });
  assert.deepEqual(o.colleagues.map((p) => p.staff_no), ['T902']);
  assert.deepEqual(o.second_days.map((d) => d.day), [day(5)]);
  assert.throws(() => SW.options(x.db, x.ua, { day: D }), /from tomorrow/);
  assert.throws(() => SW.options(x.db, x.ua, { day: day(SW.WINDOW + 1) }), /next 30 days/);
  assert.throws(() => SW.ask(x.db, x.ua, { day: day(3), with_staff_id: x.a }), /Choose a colleague/);
  assert.throws(() => SW.ask(x.db, x.ua, { day: day(3), with_staff_id: x.sup }), /same job on the same schedule/);
  assert.throws(() => SW.ask(x.db, x.ua, { day: day(3), with_staff_id: x.c }), /nothing to swap/);
  assert.throws(() => SW.ask(x.db, x.ua, { day: day(7), with_staff_id: x.b }), /nothing to swap/);
  assert.throws(() => SW.ask(x.db, x.ua, { day: day(3), day2: day(3), with_staff_id: x.b }), /different day/);
  assert.throws(() => SW.ask(x.db, x.ua, { day: day(25), with_staff_id: x.b }), /same job on the same schedule/, 'a day after the schedule ends');
  // a login that is not a person in the staff list
  assert.throws(() => SW.ask(x.db, x.admin, { day: day(3), with_staff_id: x.b }), (e) => e.status === 403);
  assert.equal(SW.mine(x.db, x.admin).linked, false);
});

test('shift swap: asked, agreed, approved by the manager; the schedule changes and it is in the log', () => {
  const x = setup();
  const w = SW.ask(x.db, x.ua, { day: day(3), day2: day(5), with_staff_id: x.b, reason: 'TEST a family visit' });
  assert.equal(w.status, 'ASKED');
  assert.equal(w.side, 'ASKER');
  assert.deepEqual(w.days.map((d) => [d.day, d.mine.off, d.theirs.off]), [[day(3), false, false], [day(5), true, false]]);
  assert.deepEqual(w.can, { answer: false, cancel: true, decide: false });
  assert.match(x.notes(x.ub.id)[0], /asks to swap shifts with you/);
  // one open swap per person and day
  assert.throws(() => SW.ask(x.db, x.uc, { day: day(5), with_staff_id: x.b }), /already a swap waiting/);
  // only the colleague answers; nothing changes on a yes
  assert.throws(() => SW.answer(x.db, x.uc, w.id, { accept: true }), (e) => e.status === 404);
  assert.throws(() => SW.decide(x.db, x.uboss, w.id, { approve: true }), /has not answered yet/);
  assert.equal(SW.mine(x.db, x.ub).to_answer, 1);
  const yes = SW.answer(x.db, x.ub, w.id, { accept: true, note: 'TEST fine' });
  assert.equal(yes.status, 'ACCEPTED');
  assert.deepEqual(x.rows(x.a, day(3)), [`D@${x.b1.id} 10:00`], 'the schedule has not changed yet');
  assert.throws(() => SW.answer(x.db, x.ub, w.id, { accept: false }), /already answered/);
  assert.match(x.notes(x.ua.id).at(-1), /agreed to swap/);
  assert.match(x.notes(x.uboss.id).at(-1), /Shift swap to approve/);
  assert.equal(x.notes(x.hr.id).length, 0, 'A has a manager with a login, so HR is not asked');
  // who approves: the manager of one of the two, HR or the administrator; never one of the two
  assert.throws(() => SW.decide(x.db, x.ua, w.id, { approve: true }), (e) => e.status === 403);
  assert.throws(() => SW.decide(x.db, x.ub, w.id, { approve: true }), (e) => e.status === 403);
  assert.throws(() => SW.decide(x.db, x.uc, w.id, { approve: true }), (e) => e.status === 403);
  assert.equal(SW.mine(x.db, x.uboss).to_approve.length, 1);
  assert.equal(SW.mine(x.db, x.hr).to_approve.length, 1);
  assert.equal(SW.mine(x.db, x.uc).to_approve.length, 0);
  const before = x.db.prepare('SELECT version FROM schedules WHERE id=?').get(x.sched).version;
  const ok = SW.decide(x.db, x.uboss, w.id, { approve: true });
  assert.equal(ok.status, 'APPROVED');
  assert.deepEqual(x.rows(x.a, day(3)), [`N@${x.b2.id} 17:00`]);
  assert.deepEqual(x.rows(x.b, day(3)), [`D@${x.b1.id} 10:00`]);
  assert.deepEqual(x.rows(x.a, day(5)), [`DN@${x.b2.id}`]);
  assert.deepEqual(x.rows(x.b, day(5)), []);
  assert.deepEqual(x.rows(x.c, day(3)), [`D@${x.b1.id} 10:00`], 'nobody else moved');
  const after = x.db.prepare('SELECT version FROM schedules WHERE id=?').get(x.sched).version;
  assert.equal(after, before + 4, 'two people on two days: four lines in the change log');
  const log = x.db.prepare('SELECT text, details FROM schedule_changes WHERE schedule_id=? ORDER BY id').all(x.sched);
  assert.equal(log.length, 4);
  assert.match(log[0].text, /T901 \(Cashier\) on .*: Day at .* 10:00-17:00 → Evening at .* 17:00-23:30/);
  assert.match(JSON.parse(log[0].details).reason, /Shift swap \d+: T901 and T902/);
  assert.ok(x.db.prepare("SELECT 1 FROM audit_log WHERE action='SHIFT_SWAP_APPROVED' AND entity_id=?").get(w.id));
  assert.match(x.notes(x.ua.id).at(-1), /is approved/);
  assert.match(x.notes(x.ub.id).at(-1), /is approved/);
  assert.throws(() => SW.decide(x.db, x.uboss, w.id, { approve: false, note: 'TEST' }), /already decided/);
  assert.throws(() => SW.cancel(x.db, x.ua, w.id), /already decided/);
  // the days are free again for a new swap
  assert.equal(SW.ask(x.db, x.ua, { day: day(3), with_staff_id: x.b }).status, 'ASKED');
});

test('shift swap: no, taken back, rejected with a reason, and a schedule that moved', () => {
  const x = setup();
  // the colleague says no
  const w1 = SW.ask(x.db, x.ua, { day: day(3), with_staff_id: x.b });
  assert.throws(() => SW.answer(x.db, x.ub, w1.id, { accept: false }), /reason for refusing/);
  assert.equal(SW.answer(x.db, x.ub, w1.id, { accept: false, note: 'TEST cannot' }).status, 'REFUSED');
  assert.match(x.notes(x.ua.id).at(-1), /refused the swap/);
  // taken back by the one who asked, only by them
  const w2 = SW.ask(x.db, x.ua, { day: day(3), with_staff_id: x.b });
  assert.throws(() => SW.cancel(x.db, x.ub, w2.id), (e) => e.status === 404);
  assert.equal(SW.cancel(x.db, x.ua, w2.id).status, 'CANCELLED');
  // rejected: a reason is needed, the schedule stays
  const w3 = SW.ask(x.db, x.ub, { day: day(3), with_staff_id: x.a });
  SW.answer(x.db, x.ua, w3.id, { accept: true });
  assert.throws(() => SW.decide(x.db, x.hr, w3.id, { approve: false }), /reason for refusing/);
  assert.equal(SW.decide(x.db, x.hr, w3.id, { approve: false, note: 'TEST the branch is short that day' }).status, 'REJECTED');
  assert.deepEqual(x.rows(x.a, day(3)), [`D@${x.b1.id} 10:00`]);
  assert.match(x.notes(x.ub.id).at(-1), /refused by the manager/);
  // the schedule changed after the swap was asked: the approval is refused
  const w4 = SW.ask(x.db, x.ua, { day: day(3), with_staff_id: x.b });
  SW.answer(x.db, x.ub, w4.id, { accept: true });
  x.db.prepare("UPDATE schedule_shifts SET time_from='18:00' WHERE schedule_id=? AND staff_id=? AND day=?").run(x.sched, x.b, day(3));
  assert.throws(() => SW.decide(x.db, x.admin, w4.id, { approve: true }), /schedule changed since/);
  SW.decide(x.db, x.admin, w4.id, { approve: false, note: 'TEST ask again' });
  // approved leave on a day the person would work
  x.db.prepare("INSERT INTO hr_requests (kind, staff_id, status, data, created_by, created_at, updated_at) VALUES ('LEAVE',?,'APPROVED',?,?,?,?)").run(x.a, JSON.stringify({ start_date: day(5), end_date: day(6) }), x.hr.id, S.now(), S.now());
  assert.throws(() => SW.ask(x.db, x.ua, { day: day(3), day2: day(5), with_staff_id: x.b }), /You are on approved leave/);
  assert.throws(() => SW.ask(x.db, x.ub, { day: day(5), with_staff_id: x.a }), /is on approved leave/);
  // a swap whose day has come can no longer be answered, and reads as expired
  const w5 = SW.ask(x.db, x.ua, { day: day(3), with_staff_id: x.b });
  x.db.prepare('UPDATE shift_swaps SET day=? WHERE id=?').run(D, w5.id);
  assert.throws(() => SW.answer(x.db, x.ub, w5.id, { accept: true }), /day of this swap has come/);
  assert.equal(SW.mine(x.db, x.ua).swaps.find((s) => s.id === w5.id).status, 'EXPIRED');
});

test('shift swap: with no manager login, HR and the administrators are asked', () => {
  const x = setup();
  const w = SW.ask(x.db, x.ub, { day: day(3), with_staff_id: x.c });
  SW.answer(x.db, x.uc, w.id, { accept: true });
  assert.match(x.notes(x.hr.id).at(-1), /Shift swap to approve/);
  assert.match(x.notes(x.admin.id).at(-1), /Shift swap to approve/);
  assert.equal(SW.mine(x.db, x.uboss).to_approve.length, 0, 'the manager of somebody else is not asked');
  assert.throws(() => SW.decide(x.db, x.uboss, w.id, { approve: true }), (e) => e.status === 403);
  assert.equal(SW.decide(x.db, x.admin, w.id, { approve: true }).status, 'APPROVED');
});

test('shift swap: when the day given in return comes first, the swap is over on that day', () => {
  const x = setup();
  // A asks for day 5 and gives day 3 in return: the earlier of the two days is day 3
  const w = SW.ask(x.db, x.ua, { day: day(5), day2: day(3), with_staff_id: x.b });
  SW.answer(x.db, x.ub, w.id, { accept: true });
  assert.deepEqual(SW.mine(x.db, x.uboss).to_approve.map((s) => s.id), [w.id]);
  const before = [x.rows(x.a, day(3)), x.rows(x.b, day(3)), x.rows(x.a, day(5)), x.rows(x.b, day(5))];
  // the day given in return has come, the asked day is still ahead
  x.db.prepare('UPDATE shift_swaps SET day2=? WHERE id=?').run(D, w.id);
  assert.throws(() => SW.decide(x.db, x.uboss, w.id, { approve: true }), /day of this swap has come/);
  assert.throws(() => SW.decide(x.db, x.hr, w.id, { approve: false, note: 'TEST late' }), /day of this swap has come/);
  assert.deepEqual([x.rows(x.a, day(3)), x.rows(x.b, day(3)), x.rows(x.a, day(5)), x.rows(x.b, day(5))], before, 'the schedule is not touched');
  assert.deepEqual(SW.mine(x.db, x.uboss).to_approve, [], 'it left the approval list');
  const seen = SW.mine(x.db, x.ua).swaps.find((s) => s.id === w.id);
  assert.deepEqual([seen.status, seen.can.cancel], ['EXPIRED', false]);
  // the same before the colleague answered
  const x2 = setup();
  const w2 = SW.ask(x2.db, x2.ua, { day: day(5), day2: day(3), with_staff_id: x2.b });
  x2.db.prepare('UPDATE shift_swaps SET day2=? WHERE id=?').run(D, w2.id);
  assert.throws(() => SW.answer(x2.db, x2.ub, w2.id, { accept: true }), /day of this swap has come/);
  assert.equal(SW.mine(x2.db, x2.ub).to_answer, 0);
});

test('shift swap: an expired swap that nobody answered holds no day', () => {
  const x = setup();
  // A asked for day 3 with day 5 in return; nobody answered and day 3 came
  const w = SW.ask(x.db, x.ua, { day: day(3), day2: day(5), with_staff_id: x.b });
  assert.equal(SW.mine(x.db, x.ua).my_days.find((d) => d.day === day(5)).busy, true);
  assert.throws(() => SW.ask(x.db, x.ua, { day: day(5), with_staff_id: x.b }), /already a swap waiting/);
  x.db.prepare('UPDATE shift_swaps SET day=? WHERE id=?').run(D, w.id);
  assert.equal(SW.mine(x.db, x.ua).swaps.find((s) => s.id === w.id).status, 'EXPIRED');
  assert.equal(SW.mine(x.db, x.ua).my_days.find((d) => d.day === day(5)).busy, false, 'day 5 is free again');
  assert.equal(SW.mine(x.db, x.ub).my_days.find((d) => d.day === day(5)).busy, false);
  const again = SW.ask(x.db, x.ua, { day: day(5), with_staff_id: x.b });
  assert.equal(again.status, 'ASKED');
  // the same for one the colleague had agreed to and no manager decided in time
  const y = setup();
  const w2 = SW.ask(y.db, y.ua, { day: day(3), day2: day(5), with_staff_id: y.b });
  SW.answer(y.db, y.ub, w2.id, { accept: true });
  y.db.prepare('UPDATE shift_swaps SET day=? WHERE id=?').run(D, w2.id);
  assert.equal(SW.ask(y.db, y.ub, { day: day(5), with_staff_id: y.a }).status, 'ASKED');
});
