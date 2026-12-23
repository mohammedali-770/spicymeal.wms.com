'use strict';
// A demo account (an app store reviewer's login) and the real staff never see or reach each other.
const test = require('node:test');
const assert = require('node:assert/strict');
const os = require('node:os');
const path = require('node:path');
const fs = require('node:fs');
const { openDb } = require('../src/db');
const AD = require('../src/admin');
const CA = require('../src/calendar');
const H = require('../src/hr');
const HT = require('../src/hrtime');
const IB = require('../src/inbox');
const ML = require('../src/mail');
const N = require('../src/notify');
const S = require('../src/services');
const ST = require('../src/staff');
const { hashPassword } = require('../src/crypto');

const JPEG = 'data:image/jpeg;base64,' + Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16, 74, 70, 73, 70, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0, 0xff, 0xd9]).toString('base64');
const status = (n) => (e) => e.status === n;

function setup() {
  const { db } = openDb(':memory:');
  db.uploadsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'demo-test-'));
  const byEmail = (email) => db.prepare('SELECT * FROM users WHERE email=?').get(email);
  const byId = (uid) => db.prepare('SELECT * FROM users WHERE id=?').get(uid);
  const admin = byEmail('admin');
  db.prepare("INSERT INTO users (name, email, password_hash, role) VALUES ('TEST hr','test.hr',?,'HR_MANAGER')").run(hashPassword('x'));
  const hr = byEmail('test.hr');
  const employee = (no) => {
    const sid = ST.createStaff(db, admin, { staff_no: no, name: `TEST ${no}`, job_title: 'Cashier', department: 'Restaurants', workplace: 'Head office' }).id;
    return { sid, uid: H.linkLogin(db, hr, sid, {}).user_id };
  };
  const demo = (no) => { const e = employee(no); AD.updateUser(db, admin, e.uid, { demo: '1' }); return { sid: e.sid, user: byId(e.uid) }; };
  return { db, admin, hr, byId, byEmail, employee, demo };
}

test('demo account: only an employee login, and only one that has not met the real staff', () => {
  const c = setup();
  assert.throws(() => AD.updateUser(c.db, c.admin, c.byEmail('cfo').id, { demo: '1' }), /employee login/);
  const e = c.employee('E1');
  assert.equal(c.byId(e.uid).demo, 0);
  IB.createThread(c.db, c.hr, { subject: 'Hello', body: 'Welcome', to: [{ user: e.uid }] });
  assert.throws(() => AD.updateUser(c.db, c.admin, e.uid, { demo: '1' }), /real staff/);
  const d = c.demo('D1');
  assert.equal(AD.listUsers(c.db).find((u) => u.id === d.user.id).demo, 1);
  AD.updateUser(c.db, c.admin, d.user.id, { name: 'App Review' });
  assert.equal(c.byId(d.user.id).demo, 1, 'another change keeps it');
  AD.updateUser(c.db, c.admin, d.user.id, { demo: '0' });
  assert.equal(c.byId(d.user.id).demo, 0);
});

test('demo account: messages stay between demo accounts', () => {
  const c = setup();
  const a = c.demo('D1'), b = c.demo('D2'), real = c.byId(c.employee('E1').uid);
  IB.saveTeam(c.db, c.admin, null, { name: 'Procurement', members: [c.hr.id] });
  const seen = IB.people(c.db, a.user);
  assert.deepEqual(seen.people.map((p) => p.id).sort(), [a.user.id, b.user.id].sort());
  assert.deepEqual([seen.teams, seen.roles], [[], []]);
  for (const u of [real, c.hr, c.admin]) assert.ok(!IB.people(c.db, u).people.some((p) => p.id === a.user.id || p.id === b.user.id));

  const team = c.db.prepare('SELECT id FROM teams').get().id;
  const send = (from, to) => IB.createThread(c.db, from, { subject: 'Hi', body: 'Text', to: [to] });
  for (const to of [{ user: c.hr.id }, { role: 'CFO' }, { role: 'ADMIN' }, { team }]) assert.throws(() => send(a.user, to), status(400));
  assert.throws(() => send(c.hr, { user: a.user.id }), status(400));
  const t = send(a.user, { user: b.user.id });
  assert.throws(() => IB.forward(c.db, a.user, t.id, { to: [{ user: c.hr.id }] }), status(400));
  assert.equal(IB.getThread(c.db, b.user, t.id).posts.length, 1);
  assert.throws(() => IB.saveTeam(c.db, c.admin, null, { name: 'Mixed', members: [a.user.id] }), status(400));
});

test('demo account: the calendar for everyone is separate', () => {
  const c = setup();
  const a = c.demo('D1'), b = c.demo('D2'), day = S.today();
  const add = (u, title) => CA.createEvent(c.db, u, { title, starts_at: `${day}T10:00`, visibility: 'EVERYONE' }).id;
  const real = add(c.hr, 'Real meeting'), demo = add(a.user, 'Demo meeting');
  const titles = (u) => CA.listRange(c.db, u, { from: day, to: day }).items.map((x) => x.title);
  assert.deepEqual(titles(b.user), ['Demo meeting']);
  assert.deepEqual(titles(c.admin), ['Real meeting']);
  assert.throws(() => CA.getEvent(c.db, a.user, real), status(404));
  assert.throws(() => CA.getEvent(c.db, c.admin, demo), status(404));
  assert.deepEqual(CA.listRange(c.db, a.user, { from: day, to: day }).people.map((p) => p.id).sort(), [a.user.id, b.user.id].sort());
  assert.throws(() => CA.createEvent(c.db, a.user, { title: 'x', starts_at: `${day}T10:00`, visibility: 'PEOPLE', share: [{ role: 'CFO' }] }), status(400));
});

test('demo account: what it does notifies no real person, and its answers still arrive', () => {
  const c = setup();
  const a = c.demo('D1');
  assert.equal(N.notify(c.db, [c.hr.id], { kind: 'REQUEST', title: 'x' }, a.user).length, 0);
  assert.equal(N.notify(c.db, [c.hr.id], { kind: 'REQUEST', title: 'x' }, a.user.id).length, 0);
  assert.equal(N.notify(c.db, [a.user.id], { kind: 'REQUEST_UPDATE', title: 'x' }, c.hr).length, 1);
  assert.equal(N.notify(c.db, [c.hr.id], { kind: 'REQUEST', title: 'x' }).length, 1);
});

test('demo account: every device can clock in; a real employee still waits for HR', () => {
  const c = setup();
  const a = c.demo('D1'), e = c.employee('E1');
  const punch = (u, kind, key) => HT.punch(c.db, u, { kind, lat: 37.33, lng: -122.01, accuracy: 10, selfie: JPEG, device_key: key.repeat(20) });
  assert.equal(punch(a.user, 'IN', 'a').kind, 'IN');
  assert.equal(punch(a.user, 'OUT', 'b').kind, 'OUT', 'a second device');
  c.db.prepare("UPDATE hr_devices SET status='REFUSED' WHERE staff_id=?").run(a.sid);
  assert.throws(() => punch(a.user, 'IN', 'a'), status(403), 'a phone HR refused stays refused');
  const real = c.byId(e.uid);
  punch(real, 'IN', 'c');
  assert.throws(() => punch(real, 'OUT', 'd'), status(403));
});

test('demo account: a mailbox shared with all employees is not shared with it', () => {
  const c = setup();
  const a = c.demo('D1'), real = c.byId(c.employee('E1').uid);
  const acc = Number(c.db.prepare(`INSERT INTO mail_accounts (kind, label, email, imap_host, imap_port, smtp_host, smtp_port, username, secret, created_by, created_at, updated_at)
    VALUES ('SHARED','Staff','staff@example.test','imap.example.test',993,'smtp.example.test',465,'staff','x',?,?,?)`).run(c.admin.id, S.now(), S.now()).lastInsertRowid);
  c.db.prepare("INSERT INTO mail_access (account_id, user_id, role) VALUES (?,NULL,'EMPLOYEE')").run(acc);
  assert.equal(ML.myAccounts(c.db, real).accounts.length, 1);
  assert.equal(ML.myAccounts(c.db, a.user).accounts.length, 0);
});

test('demo account: it neither manages real staff nor reports to them', () => {
  const c = setup();
  const boss = c.employee('E1'), real = c.employee('E2'), a = c.demo('D1'), b = c.demo('D2');
  const manager = (sid, m) => H.saveProfile(c.db, c.hr, sid, { manager_staff_id: m });
  const SIDE = /cannot manage each other/;
  manager(real.sid, boss.sid);
  assert.throws(() => AD.updateUser(c.db, c.admin, boss.uid, { demo: '1' }), SIDE, 'it has a real team');
  assert.throws(() => AD.updateUser(c.db, c.admin, real.uid, { demo: '1' }), SIDE, 'it has a real manager');
  assert.throws(() => manager(real.sid, a.sid), SIDE);
  assert.throws(() => manager(a.sid, boss.sid), SIDE);
  manager(b.sid, a.sid);
  assert.throws(() => AD.updateUser(c.db, c.admin, a.user.id, { demo: '0' }), SIDE);
  // a new login does not get around it
  H.unlinkLogin(c.db, c.hr, b.sid, b.user.id);
  assert.throws(() => H.linkLogin(c.db, c.hr, b.sid, {}), SIDE);
  assert.throws(() => H.linkLogin(c.db, c.hr, b.sid, { user_id: c.byEmail('accounts').id }), SIDE);
  AD.updateUser(c.db, c.admin, b.user.id, { active: '1' }); // unlinking switched it off
  H.linkLogin(c.db, c.hr, b.sid, { user_id: b.user.id });
});

test('demo account: one that has met other demo accounts cannot become a real login', () => {
  const c = setup();
  const a = c.demo('D1'), b = c.demo('D2');
  IB.createThread(c.db, a.user, { subject: 'Hi', body: 'Text', to: [{ user: b.user.id }] });
  assert.throws(() => AD.updateUser(c.db, c.admin, b.user.id, { demo: '0' }), /with demo accounts/);
  AD.updateUser(c.db, c.admin, b.user.id, { active: '0' });
  assert.equal(c.byId(b.user.id).active, 0, 'it can still be switched off');
});
