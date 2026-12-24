'use strict';
// Performance reviews and written warnings: who may write and open them, the scores, the letter, the person's
// confirmation, the withdrawal and the log of who opened what. All people are made up and marked TEST.
const test = require('node:test');
const assert = require('node:assert/strict');
const { openDb } = require('../src/db');
const S = require('../src/services');
const ST = require('../src/staff');
const H = require('../src/hr');
const RV = require('../src/hrreview');
const { hashPassword } = require('../src/crypto');

const D = S.today(), day = (n) => S.addDays(D, n);
const SCORES = { ATTENDANCE: 4, QUALITY: 5, SPEED: 3, TEAMWORK: 4, SERVICE: 4, RULES: 5 };

function setup() {
  const { db } = openDb(':memory:');
  const user = (email) => db.prepare('SELECT * FROM users WHERE email=?').get(email);
  const admin = user('admin');
  const mk = (role, email) => { db.prepare('INSERT INTO users (name, email, password_hash, role) VALUES (?,?,?,?)').run(`TEST ${email}`, email, hashPassword('x'), role); return user(email); };
  const hr = mk('HR_MANAGER', 'test.hr');
  const b1 = db.prepare('SELECT id FROM branches ORDER BY id LIMIT 1').get();
  const person = (no) => ST.createStaff(db, admin, { staff_no: no, name: `TEST ${no}`, job_title: 'Cashier', department: 'Restaurants', branch_id: b1.id }).id;
  const login = (sid) => { const r = H.linkLogin(db, hr, sid, {}); return db.prepare('SELECT * FROM users WHERE id=?').get(r.user_id); };
  const boss = person('T800'), a = person('T801'), b = person('T802'), other = person('T803');
  H.saveProfile(db, hr, a, { manager_staff_id: boss, name_ar: 'تجربة أحمد' });
  H.saveProfile(db, hr, b, { manager_staff_id: boss });
  const notes = (uid) => db.prepare('SELECT title FROM notifications WHERE user_id=? ORDER BY id').all(uid).map((n) => n.title);
  const views = (sid) => db.prepare('SELECT what, record_id, by_user FROM hr_record_views WHERE staff_id=? ORDER BY id').all(sid);
  return { db, admin, hr, boss, a, b, other, uboss: login(boss), ua: login(a), ub: login(b), uother: login(other), notes, views };
}
const review = (sid, extra = {}) => ({ staff_id: sid, period_from: day(-90), period_to: day(-1), scores: SCORES, strengths: 'TEST careful with cash', improve: 'TEST speed at rush hour', goals: 'TEST learn the grill', ...extra });
const warning = (sid, extra = {}) => ({ staff_id: sid, level: 'FIRST', reason_kind: 'LATE', incident_date: day(-2), details: 'TEST came 40 minutes late without telling anyone', expected: 'TEST be on time', lang: 'en', ...extra });

test('reviews: HR and the direct manager write them; the person and everyone else see nothing', () => {
  const x = setup();
  // who sees the list
  assert.deepEqual(RV.list(x.db, x.uboss).people.map((p) => p.id).sort(), [x.a, x.b].sort(), 'a manager sees the team');
  assert.ok(RV.list(x.db, x.hr).people.length >= 4 && RV.list(x.db, x.hr).hr);
  assert.throws(() => RV.list(x.db, x.ua), /Only HR and direct managers/);
  assert.throws(() => RV.list(x.db, x.admin), /Only HR and direct managers/, 'the administrator is not HR');
  // who writes
  assert.throws(() => RV.addReview(x.db, x.ua, review(x.a)), /Not found/, 'nobody reviews themself');
  assert.throws(() => RV.addReview(x.db, x.uother, review(x.a)), /Not found/);
  assert.throws(() => RV.addReview(x.db, x.uboss, review(x.other)), /Not found/, 'not their manager');
  assert.throws(() => RV.addReview(x.db, x.admin, review(x.a)), /Not found/);
  // what is refused
  assert.throws(() => RV.addReview(x.db, x.uboss, review(x.a, { scores: { ...SCORES, SPEED: 6 } })), /score from 1 to 5/);
  assert.throws(() => RV.addReview(x.db, x.uboss, review(x.a, { scores: { ATTENDANCE: 3 } })), /score from 1 to 5/);
  assert.throws(() => RV.addReview(x.db, x.uboss, review(x.a, { period_to: day(3) })), /period that has ended/);
  assert.throws(() => RV.addReview(x.db, x.uboss, review(x.a, { period_from: day(-1), period_to: day(-5) })), /end on or after/);
  assert.throws(() => RV.addReview(x.db, x.uboss, review(x.a, { period_from: day(-500) })), /at most one year/);
  // the manager writes one, HR another
  const r1 = RV.addReview(x.db, x.uboss, review(x.a)).id;
  assert.throws(() => RV.addReview(x.db, x.hr, review(x.a)), /already exists/);
  const r2 = RV.addReview(x.db, x.hr, review(x.a, { period_from: day(-200), period_to: day(-100), scores: { ATTENDANCE: 2, QUALITY: 2, SPEED: 2, TEAMWORK: 3, SERVICE: 2, RULES: 2 } })).id;
  const got = RV.getReview(x.db, x.uboss, r1);
  assert.equal(got.overall, 4.2, 'the average of the six scores, to one decimal');
  assert.equal(got.lines.length, 6);
  assert.equal(got.lines[1].word, 'Excellent');
  assert.equal(got.strengths, 'TEST careful with cash');
  assert.deepEqual(Object.keys(got.facts).sort(), ['absent_days', 'late_days', 'leave_days', 'warnings']);
  assert.throws(() => RV.getReview(x.db, x.ua, r1), /Not found/, 'the person does not see their review');
  assert.throws(() => RV.getReview(x.db, x.uother, r1), /Not found/);
  // only the writer or HR changes it
  assert.throws(() => RV.saveReview(x.db, x.uboss, r2, review(x.a, { period_from: day(-200), period_to: day(-100) })), /wrote this review or HR/);
  RV.saveReview(x.db, x.hr, r1, review(x.a, { scores: { ...SCORES, SPEED: 5 } }));
  assert.equal(RV.getReview(x.db, x.hr, r1).overall, 4.5);
  // the person page and the list
  const p = RV.getPerson(x.db, x.uboss, x.a);
  assert.equal(p.reviews.length, 2);
  assert.equal(p.reviews[0].id, r1, 'the latest period first');
  assert.equal(p.reviews[0].can_edit, true);
  assert.equal(p.reviews[1].can_edit, false, 'written by HR');
  assert.equal(p.views, null, 'only HR sees who opened');
  assert.throws(() => RV.getPerson(x.db, x.ua, x.a), /Not found/);
  const row = RV.list(x.db, x.uboss).people.find((q) => q.id === x.a);
  assert.equal(row.reviews, 2);
  assert.equal(row.last_review.overall, 4.5);
  // every opening by someone else is written down
  const v = x.views(x.a);
  assert.ok(v.some((r) => r.what === 'REVIEW' && r.record_id === r1 && r.by_user === x.uboss.id));
  assert.ok(v.some((r) => r.what === 'FILE' && r.by_user === x.uboss.id));
  assert.ok(RV.getPerson(x.db, x.hr, x.a).views.length >= 3);
  assert.throws(() => x.db.prepare('DELETE FROM hr_record_views').run(), /never deleted/);
});

test('warnings: the letter, the person reads and confirms, HR withdraws, the next warning is suggested', () => {
  const x = setup();
  assert.throws(() => RV.issueWarning(x.db, x.ua, warning(x.a)), /Not found/);
  assert.throws(() => RV.issueWarning(x.db, x.uother, warning(x.a)), /Not found/);
  assert.throws(() => RV.issueWarning(x.db, x.uboss, warning(x.a, { details: ' ' })), /What happened is required/);
  assert.throws(() => RV.issueWarning(x.db, x.uboss, warning(x.a, { incident_date: day(1) })), /cannot be in the future/);
  assert.throws(() => RV.issueWarning(x.db, x.uboss, warning(x.a, { level: 'X' })), /Choose the written warning/);
  assert.throws(() => RV.issueWarning(x.db, x.uboss, warning(x.a, { reason_kind: 'X' })), /Choose the reason/);
  assert.equal(RV.getPerson(x.db, x.uboss, x.a).next_level, 'FIRST');

  const w1 = RV.issueWarning(x.db, x.uboss, warning(x.a));
  assert.match(w1.ref_no, /^HRW-\d{4}-0001$/);
  assert.match(x.notes(x.ua.id).at(-1), /You have received a written warning: HRW-/);
  assert.match(x.notes(x.hr.id).at(-1), /issued a written warning to TEST T801/, 'HR is told when a manager issues one');
  assert.equal(RV.getPerson(x.db, x.uboss, x.a).next_level, 'SECOND');
  assert.equal(RV.list(x.db, x.uboss).people.find((q) => q.id === x.a).warnings_year, 1);

  // the manager opens the letter: logged, not marked as seen
  const m = RV.getWarning(x.db, x.uboss, w1.id);
  assert.match(m.body, /First written warning/);
  assert.match(m.body, /TEST came 40 minutes late/);
  assert.match(m.body, /Lateness/);
  assert.equal(m.seen_at, null);
  assert.equal(m.can.read, false);
  assert.equal(m.can.withdraw, false, 'only HR withdraws');
  assert.ok(x.views(x.a).some((r) => r.what === 'WARNING' && r.record_id === w1.id));
  // other people cannot open it
  assert.throws(() => RV.getWarning(x.db, x.uother, w1.id), /Not found/);
  assert.throws(() => RV.getWarning(x.db, x.ub, w1.id), /Not found/);
  assert.throws(() => RV.confirmRead(x.db, x.uboss, w1.id), /Not found/);
  // the person opens it and confirms
  const before = x.views(x.a).length;
  const mine = RV.getWarning(x.db, x.ua, w1.id);
  assert.ok(mine.seen_at && mine.mine && mine.can.read);
  assert.equal(x.views(x.a).length, before, 'the person opening their own letter is not logged');
  assert.equal(RV.myWarnings(x.db, x.ua).warnings.length, 1);
  assert.equal(RV.myWarnings(x.db, x.ub).warnings.length, 0);
  RV.confirmRead(x.db, x.ua, w1.id);
  assert.ok(RV.getWarning(x.db, x.ua, w1.id).read_at);
  assert.equal(RV.getWarning(x.db, x.ua, w1.id).can.read, false);
  assert.match(x.notes(x.uboss.id).at(-1), /confirmed reading the written warning HRW-/);

  // a letter in Arabic, issued by HR
  const w2 = RV.issueWarning(x.db, x.hr, warning(x.a, { level: 'SECOND', reason_kind: 'HYGIENE', lang: 'ar', expected: '' }));
  const ar = RV.getWarning(x.db, x.hr, w2.id);
  assert.match(ar.body, /إنذار كتابي ثانٍ/);
  assert.match(ar.body, /تجربة أحمد/);
  assert.equal(ar.title, 'إنذار كتابي ثانٍ');
  assert.equal(RV.getPerson(x.db, x.hr, x.a).next_level, 'FINAL');

  // HR withdraws with a reason; it stays on file and no longer counts
  assert.throws(() => RV.withdrawWarning(x.db, x.uboss, w2.id, { reason: 'TEST' }), /Only HR/);
  assert.throws(() => RV.withdrawWarning(x.db, x.hr, w2.id, {}), /Reason is required/);
  RV.withdrawWarning(x.db, x.hr, w2.id, { reason: 'TEST issued to the wrong person' });
  assert.throws(() => RV.withdrawWarning(x.db, x.hr, w2.id, { reason: 'TEST' }), /already withdrawn/);
  assert.equal(RV.getWarning(x.db, x.hr, w2.id).status, 'WITHDRAWN');
  assert.match(x.notes(x.ua.id).at(-1), /The written warning HRW-\d{4}-0002 was withdrawn/);
  assert.throws(() => RV.confirmRead(x.db, x.ua, w2.id), /was withdrawn/);
  assert.equal(RV.getPerson(x.db, x.hr, x.a).next_level, 'SECOND');
  assert.equal(RV.getPerson(x.db, x.hr, x.a).warnings.length, 2, 'a withdrawn warning stays on the file');
  // a review written afterwards counts the warning that still stands
  const rid = RV.addReview(x.db, x.hr, review(x.a)).id;
  assert.equal(RV.getReview(x.db, x.hr, rid).facts.warnings, 1);

  // the Change Log (accountants, CFO) shows nothing of reviews or warnings; the entries themselves are kept
  assert.ok(x.db.prepare("SELECT COUNT(*) n FROM audit_log WHERE entity IN ('hr_reviews', 'hr_warnings')").get().n >= 4);
  for (const role of ['ACCOUNTANT', 'CFO']) {
    const log = require('../src/finance').listAudit(x.db, { id: x.hr.id, role });
    assert.equal(log.entries.filter((e) => /^hr_(reviews|warnings)$/.test(e.entity)).length, 0);
    assert.equal(log.actions.filter((a) => /^HR_(REVIEW|WARNING)_/.test(a)).length, 0);
  }
});
