'use strict';
// Complaint follow-up: owner, deadline, compensation and its cost, the branch's own view and answer, the report,
// the reminders and the Branch Scorecard.
const test = require('node:test');
const assert = require('node:assert/strict');
const { openDb } = require('../src/db');
const S = require('../src/services');
const IG = require('../src/instagram');
const CP = require('../src/complaints');
const DB = require('../src/dashboard');

function setup() {
  const { db } = openDb(':memory:');
  const tag = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const branches = db.prepare('SELECT id, branch_name FROM branches WHERE active=1 ORDER BY id').all();
  const [b1, b2] = branches;
  const add = (name, role, branch) => {
    db.prepare('INSERT INTO users (name, email, password_hash, role, branch_id) VALUES (?,?,?,?,?)').run(`TEST ${name}`, `${name}-${tag}@test.local`, 'x', role, branch ?? null);
    return db.prepare('SELECT * FROM users WHERE email=?').get(`${name}-${tag}@test.local`);
  };
  const mkt = add('mkt', 'MARKETING'), mkt2 = add('mkt2', 'MARKETING'), br1 = add('br1', 'BRANCH', b1.id), br2 = add('br2', 'BRANCH', b2.id);
  const adm = db.prepare("SELECT * FROM users WHERE role='ADMIN'").get();
  const cfo = db.prepare("SELECT * FROM users WHERE role='CFO'").get();
  const complaint = (o = {}) => IG.addComment(db, mkt, { channel: 'GOOGLE', topic: 'QUALITY', comment_text: 'TEST the meal was cold', branch_id: b1.id, comment_day: S.today(), ...o });
  const notes = (uid) => db.prepare('SELECT title, link FROM notifications WHERE user_id=? ORDER BY id').all(uid);
  return { db, mkt, mkt2, br1, br2, adm, cfo, b1, b2, complaint, notes };
}

test('complaints: only the administrator and marketing manage the follow-up; a comment that is no complaint has none', () => {
  const { db, mkt, cfo, br1, complaint } = setup();
  const c = complaint();
  assert.throws(() => CP.save(db, cfo, c.id, {}), /administrator or marketing/);
  assert.throws(() => CP.save(db, br1, c.id, {}), /administrator or marketing/);
  assert.throws(() => CP.report(db, br1, {}), /administrator or marketing/);
  assert.throws(() => CP.mine(db, mkt), /do not have access/);
  const praise = IG.addComment(db, mkt, { channel: 'INSTAGRAM', topic: 'PRAISE', comment_text: 'TEST lovely' });
  assert.throws(() => CP.save(db, mkt, praise.id, {}), /Complaint not found/);
  const rows = CP.attach(db, mkt, IG.listComments(db, mkt, {}).comments);
  assert.equal(rows.find((r) => r.id === praise.id).follow, undefined);
  const f = rows.find((r) => r.id === c.id).follow;
  assert.equal(f.started, false);
  assert.equal(f.state, 'OPEN');
  assert.equal(f.due_day, S.addDays(S.today(), CP.DUE_DAYS));
  assert.equal(f.late, false);
});

test('complaints: owner, deadline, order, compensation with its cost, then settled and re-opened', () => {
  const { db, mkt, mkt2, br1, complaint, notes } = setup();
  const c = complaint();
  assert.throws(() => CP.save(db, mkt, c.id, { owner_id: br1.id }), /person responsible from the list/);
  assert.throws(() => CP.save(db, mkt, c.id, { due_day: S.addDays(S.today(), -1) }), /before the day of the complaint/);
  assert.throws(() => CP.save(db, mkt, c.id, { comp_kind: 'CASH' }), /Choose the compensation/);
  assert.throws(() => CP.save(db, mkt, c.id, { comp_kind: 'REFUND' }), /compensation cost/);
  assert.throws(() => CP.save(db, mkt, c.id, { comp_kind: 'REFUND', comp_cost: '12.345' }), /Invalid cost/);
  let f = CP.save(db, mkt, c.id, { owner_id: mkt2.id, due_day: S.addDays(S.today(), 1), order_ref: 'TEST-1001', customer_phone: '0500000000', comp_kind: 'REFUND', comp_cost: '35.50', comp_note: 'TEST meal refunded' });
  assert.equal(f.started, true);
  assert.equal(f.owner_id, mkt2.id);
  assert.equal(f.owner_name, mkt2.name);
  assert.equal(f.due_day, S.addDays(S.today(), 1));
  assert.equal(f.order_ref, 'TEST-1001');
  assert.equal(f.comp_kind, 'REFUND');
  assert.equal(f.comp_cost_h, 3550);
  assert.equal(f.days_left, 1);
  // the new owner is told, and so is the branch (once)
  assert.equal(notes(mkt2.id).filter((n) => /yours to settle/.test(n.title)).length, 1);
  assert.equal(notes(br1.id).filter((n) => /complaint about your branch/.test(n.title)).length, 1);
  CP.save(db, mkt, c.id, { order_ref: 'TEST-1002' });
  assert.equal(notes(mkt2.id).filter((n) => /yours to settle/.test(n.title)).length, 1);
  assert.equal(notes(br1.id).length, 1);
  // settling needs what was done and whether the branch was at fault
  assert.throws(() => CP.save(db, mkt, c.id, { settle: true }), /what was done/);
  assert.throws(() => CP.save(db, mkt, c.id, { settle: true, outcome: 'TEST called the customer' }), /at fault/);
  f = CP.save(db, mkt, c.id, { settle: true, outcome: 'TEST called the customer', fault: 'BRANCH' });
  assert.equal(f.state, 'SETTLED');
  assert.equal(f.late, false);
  assert.equal(f.settled_day, S.today());
  assert.equal(f.settled_by_name, mkt.name);
  // no compensation means no cost
  f = CP.save(db, mkt, c.id, { comp_kind: 'NONE' });
  assert.equal(f.comp_cost_h, 0);
  assert.equal(f.comp_note, null);
  assert.equal(f.state, 'SETTLED');
  f = CP.save(db, mkt, c.id, { settle: false });
  assert.equal(f.state, 'OPEN');
  assert.equal(f.settled_day, null);
  const log = db.prepare("SELECT action FROM audit_log WHERE entity='complaint_cases' ORDER BY id").all().map((r) => r.action);
  assert.deepEqual(log, ['COMPLAINT_COMPENSATION', 'COMPLAINT_SETTLED', 'COMPLAINT_COMPENSATION', 'COMPLAINT_REOPENED']);
  // a complaint with no branch cannot blame one
  const nb = complaint({ branch_id: '' });
  assert.throws(() => CP.save(db, mkt, nb.id, { fault: 'BRANCH' }), /Name the branch/);
  assert.equal(CP.save(db, mkt, nb.id, { settle: true, outcome: 'TEST answered' }).state, 'SETTLED');
});

test('complaints: a branch sees its own complaints without the phone number and writes its answer', () => {
  const { db, mkt, mkt2, br1, br2, b2, complaint, notes } = setup();
  const c = complaint(), other = complaint({ branch_id: b2.id, comment_text: 'TEST slow', topic: 'SLOW' });
  CP.save(db, mkt, c.id, { owner_id: mkt2.id, customer_phone: '0500000000', order_ref: 'TEST-7' });
  const m = CP.mine(db, br1);
  assert.deepEqual(m.complaints.map((r) => r.id), [c.id]);
  assert.equal(m.open, 1);
  assert.equal('customer_phone' in m.complaints[0].follow, false);
  assert.equal(m.complaints[0].follow.order_ref, 'TEST-7');
  assert.deepEqual(CP.mine(db, br2).complaints.map((r) => r.id), [other.id]);
  assert.throws(() => CP.branchNote(db, br2, c.id, { note: 'TEST' }), /Complaint not found/);
  assert.throws(() => CP.branchNote(db, mkt, c.id, { note: 'TEST' }), /Only the branch/);
  assert.throws(() => CP.branchNote(db, br1, c.id, { note: '  ' }), /Your answer is required/);
  const f = CP.branchNote(db, br1, c.id, { note: 'TEST the driver was late, we called the customer' });
  assert.equal(f.branch_note, 'TEST the driver was late, we called the customer');
  assert.equal(f.branch_note_by_name, br1.name);
  assert.equal('customer_phone' in f, false);
  assert.equal(notes(mkt2.id).filter((n) => /branch answered/.test(n.title)).length, 1);
  // a complaint nobody followed up yet: the answer goes to marketing and the administrators
  CP.branchNote(db, br2, other.id, { note: 'TEST we were busy' });
  assert.equal(notes(mkt.id).filter((n) => /branch answered/.test(n.title)).length, 1);
  // settled: closed to the branch, and still listed
  CP.save(db, mkt, c.id, { settle: true, outcome: 'TEST done', fault: 'NOT_BRANCH' });
  assert.throws(() => CP.branchNote(db, br1, c.id, { note: 'TEST again' }), /settled/);
  assert.equal(CP.mine(db, br1).complaints[0].follow.state, 'SETTLED');
  // an old settled complaint leaves the branch's list; an old open one stays
  const old = complaint({ comment_day: S.addDays(S.today(), -120) }), oldOpen = complaint({ comment_day: S.addDays(S.today(), -100) });
  CP.save(db, mkt, old.id, { settle: true, outcome: 'TEST done', fault: 'NOT_BRANCH' });
  const ids = CP.mine(db, br1).complaints.map((r) => r.id);
  assert.equal(ids.includes(old.id), false);
  assert.equal(ids[0], oldOpen.id);
  assert.equal(CP.mine(db, br1).late, 1);
  // a pile of newer settled complaints pushes neither the open one out of the list nor out of the counts
  const put = db.prepare("INSERT INTO ig_comments (comment_day, channel, topic, branch_id, comment_text, status, created_by, created_at) VALUES (?,'INSTAGRAM','SLOW',?,'TEST pile','OPEN',?,?)");
  const done = db.prepare("INSERT INTO complaint_cases (comment_id, state, settled_at, created_by, created_at, updated_at) VALUES (?,'SETTLED',?,?,?,?)"), t = S.now();
  db.tx(() => { for (let i = 0; i < 510; i++) done.run(Number(put.run(S.today(), br1.branch_id, mkt.id, t).lastInsertRowid), t, mkt.id, t, t); });
  const full = CP.mine(db, br1);
  assert.deepEqual([full.complaints.length, full.complaints[0].id, full.open, full.late], [500, oldOpen.id, 1, 1]);
  // more open ones than the list holds are still all counted, the most overdue first
  db.tx(() => { for (let i = 0; i < 505; i++) put.run(S.addDays(S.today(), -5), br1.branch_id, mkt.id, t); });
  const many = CP.mine(db, br1);
  assert.deepEqual([many.complaints.length, many.complaints[0].id, many.open, many.late], [500, oldOpen.id, 506, 506]);
});

test('complaints: the report by branch, the reminders and the Branch Scorecard', () => {
  const { db, mkt, mkt2, adm, cfo, b1, b2, complaint, notes } = setup();
  const day = (n) => S.addDays(S.today(), n);
  const a = complaint({ comment_day: day(-10) }), b = complaint({ comment_day: day(-2), topic: 'STAFF' }), c = complaint({ comment_day: day(-1), branch_id: b2.id });
  CP.save(db, mkt, a.id, { owner_id: mkt2.id, comp_kind: 'FREE_ITEM', comp_cost: '20', fault: 'BRANCH' });   // deadline passed 7 days ago
  CP.save(db, mkt, b.id, { owner_id: mkt2.id, comp_kind: 'REFUND', comp_cost: '45.25', fault: 'BRANCH', settle: true, outcome: 'TEST refunded' });
  CP.save(db, mkt, c.id, { owner_id: mkt2.id, due_day: day(1) });
  const r = CP.report(db, mkt, {});
  assert.deepEqual(r.totals, { complaints: 3, open: 2, late: 1, fault: 2, no_owner: 0, compensated: 2, cost_h: 6525 });
  const row1 = r.branches.find((x) => x.branch_id === b1.id), row2 = r.branches.find((x) => x.branch_id === b2.id);
  assert.deepEqual({ ...row1, branch_name: undefined }, { branch_id: b1.id, branch_name: undefined, complaints: 2, open: 1, late: 1, fault: 2, compensated: 2, cost_h: 6525 });
  assert.equal(row2.complaints, 1);
  assert.deepEqual(r.kinds.map((k) => [k.kind, k.n, k.cost_h]), [['REFUND', 1, 4525], ['FREE_ITEM', 1, 2000]]);
  assert.equal(CP.report(db, mkt, { from: day(-5), to: day(0) }).totals.complaints, 2);
  // one settled after its deadline is no longer "past the deadline" in the report
  const lateDone = complaint({ comment_day: day(-20) });
  const done = CP.save(db, mkt, lateDone.id, { settle: true, outcome: 'TEST done late', fault: 'NOT_BRANCH' });
  assert.equal(done.late, true);
  assert.equal(CP.report(db, mkt, {}).totals.late, 1);
  db.prepare('DELETE FROM complaint_cases WHERE comment_id=?').run(lateDone.id);
  db.prepare('DELETE FROM ig_comments WHERE id=?').run(lateDone.id);
  assert.throws(() => CP.report(db, mkt, { from: day(0), to: day(-1) }), /on or before/);
  assert.throws(() => CP.report(db, mkt, { from: day(-500), to: day(0) }), /at most one year/);
  // the list of complaints not settled yet
  const open = CP.attach(db, mkt, IG.listComments(db, mkt, { complaints: '1' }).comments).filter((x) => x.follow.state === 'OPEN').map((x) => x.id).sort();
  assert.deepEqual(open, [a.id, c.id].sort());
  // reminders: the late one tells the owner and the administrators, the one due tomorrow tells the owner; never twice
  const before = notes(mkt2.id).length;
  assert.deepEqual(CP.reminders(db).length, 2);
  const got = notes(mkt2.id).slice(before).map((n) => n.title.replace(/ \(.*/, ''));
  assert.deepEqual(got.sort(), ['Complaint past its deadline', 'Complaint to settle by tomorrow']);
  assert.equal(notes(adm.id).filter((n) => /past its deadline/.test(n.title)).length, 1);
  assert.deepEqual(CP.reminders(db), []);
  // scorecard: two points for each complaint the branch was at fault for, ten at most
  const s = DB.branchScorecard(db, cfo, {});
  const sc1 = s.branches.find((x) => x.branch_id === b1.id), sc2 = s.branches.find((x) => x.branch_id === b2.id);
  assert.equal(sc1.complaints, 2);
  assert.equal(sc1.complaints_fault, 2);
  assert.equal(sc1.lost.complaints, 4);
  assert.equal(sc2.complaints, 1);
  assert.equal(sc2.lost.complaints, 0);
  for (let i = 0; i < 6; i++) CP.save(db, mkt, complaint().id, { fault: 'BRANCH' });
  assert.equal(DB.branchScorecard(db, cfo, {}).branches.find((x) => x.branch_id === b1.id).lost.complaints, CP.SCORE_MAX);
});

test('complaints: the "To settle" list finds an open complaint behind 500 newer settled ones', () => {
  const { db, mkt, complaint } = setup();
  const old = complaint({ comment_day: S.addDays(S.today(), -40), comment_text: 'TEST still waiting' });
  for (let i = 0; i < 500; i += 1) CP.save(db, mkt, complaint({ comment_text: `TEST settled ${i}` }).id, { settle: true, fault: 'NOT_BRANCH', outcome: 'TEST answered' });
  // settling leaves the comment's own status as it was, so the 500 newer ones fill the plain list
  const all = CP.list(db, mkt, { complaints: '1' }).comments;
  assert.equal(all.length, 500);
  assert.equal(all.some((c) => c.id === old.id), false);
  const open = CP.list(db, mkt, { complaints: '1', status: 'FOLLOW' }).comments;
  assert.deepEqual(open.map((c) => [c.id, c.follow.state]), [[old.id, 'OPEN']]);
  // a complaint nobody has followed up yet is open too, and a comment that is no complaint is never in this list
  const fresh = complaint({ comment_text: 'TEST new today' });
  IG.addComment(db, mkt, { channel: 'INSTAGRAM', topic: 'PRAISE', comment_text: 'TEST lovely' });
  assert.deepEqual(CP.list(db, mkt, { complaints: '1', status: 'FOLLOW' }).comments.map((c) => c.id).sort((a, b) => a - b), [old.id, fresh.id].sort((a, b) => a - b));
  // the plain comments list is unchanged: no follow-up attached, and "follow" typed into the address changes nothing
  const plain = CP.list(db, mkt, { follow: 'OPEN' }).comments;
  assert.ok(plain.length === 500 && plain.every((c) => c.follow === undefined));
});
