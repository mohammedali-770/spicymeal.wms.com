'use strict';
// Cashier custody: given at signing, handed back on leaving. All people and amounts are made up and marked TEST.
const test = require('node:test');
const assert = require('node:assert/strict');
const { openDb } = require('../src/db');
const S = require('../src/services');
const ST = require('../src/staff');
const H = require('../src/hr');
const P = require('../src/hrpay');
const C = require('../src/hrcustody');
const { hashPassword } = require('../src/crypto');

const D = S.today(), ago = (n) => S.addDays(D, -n);
function setup() {
  const { db } = openDb(':memory:');
  const user = (email) => db.prepare('SELECT * FROM users WHERE email=?').get(email);
  db.prepare("INSERT INTO users (name, email, password_hash, role) VALUES ('TEST HR','test.hr',?,'HR_MANAGER')").run(hashPassword('x'));
  const admin = user('admin');
  const person = (no, job = 'Cashier') => ST.createStaff(db, admin, { staff_no: no, name: `TEST ${no}`, job_title: job, workplace: 'TEST place' }).id;
  const login = (sid) => db.prepare('SELECT * FROM users WHERE id=?').get(H.linkLogin(db, user('test.hr'), sid, {}).user_id);
  return { db, admin, hr: user('test.hr'), acc: user('accounts'), cfo: user('cfo'), branch: db.prepare("SELECT * FROM users WHERE role='BRANCH' LIMIT 1").get(), person, login };
}

test('custody: given, topped up, partly returned, and never more back than was held', () => {
  const c = setup(), sid = c.person('T1');
  const add = (kind, amount, day) => C.addCustody(c.db, c.hr, sid, { kind, amount, day });
  assert.equal(add('GIVEN', '500', ago(10)).held_h, 50000);
  assert.equal(add('GIVEN', '100.50', ago(5)).held_h, 60050);
  assert.equal(add('RETURNED', '200', ago(2)).held_h, 40050);
  assert.throws(() => add('RETURNED', '400.51', D), /more custody/);
  assert.throws(() => add('RETURNED', '100', ago(20)), /more custody/, 'not before it was given');
  assert.throws(() => add('GIVEN', '0', D), /more than zero/);
  assert.throws(() => add('GIVEN', '-5', D), /Amount/);
  assert.throws(() => add('GIVEN', '5', S.addDays(D, 1)), /future/);
  assert.throws(() => add('LOST', '5', D), /given or returned/);
  assert.equal(C.heldOf(c.db, sid), 40050, 'a refused record leaves nothing behind');
  assert.equal(add('RETURNED', '400.50', D).held_h, 0);
});

test('custody: a mistake is cancelled with a reason and stays on record', () => {
  const c = setup(), sid = c.person('T1');
  const g = C.addCustody(c.db, c.hr, sid, { kind: 'GIVEN', amount: '500', day: ago(3) });
  const r = C.addCustody(c.db, c.hr, sid, { kind: 'RETURNED', amount: '500', day: D });
  assert.throws(() => C.cancelCustody(c.db, c.hr, g.id, { reason: 'TEST' }), /more custody/);
  assert.throws(() => C.cancelCustody(c.db, c.hr, r.id, {}), /Reason/);
  assert.equal(C.cancelCustody(c.db, c.hr, r.id, { reason: 'TEST typed twice' }).held_h, 50000);
  assert.throws(() => C.cancelCustody(c.db, c.hr, r.id, { reason: 'TEST' }), /Already cancelled/);
  const file = H.getEmployee(c.db, c.hr, sid);
  assert.equal(file.custody.entries.length, 2);
  assert.ok(file.history.some((h) => /custody record .* cancelled/.test(h.summary)));
  assert.throws(() => c.db.prepare('DELETE FROM hr_custody').run(), /never deleted/);
});

test('custody: only HR records it; accounts, the CFO and the administrator read it; a cashier sees their own', () => {
  const c = setup(), a = c.person('T1'), b = c.person('T2');
  const body = { kind: 'GIVEN', amount: '300', day: D };
  const g = C.addCustody(c.db, c.hr, a, body);
  const ua = c.login(a), ub = c.login(b);
  for (const u of [c.acc, c.cfo, c.admin, ua]) {
    assert.throws(() => C.addCustody(c.db, u, a, body), (e) => e.status === 403);
    assert.throws(() => C.cancelCustody(c.db, u, g.id, { reason: 'x' }), (e) => e.status === 403);
  }
  for (const u of [c.acc, c.cfo, c.admin]) assert.equal(C.listCustody(c.db, u).totals.held_h, 30000);
  for (const u of [ua, c.branch]) assert.throws(() => C.listCustody(c.db, u), (e) => e.status === 403);
  assert.equal(H.getEmployee(c.db, ua, a).custody.held_h, 30000);
  assert.throws(() => H.getEmployee(c.db, ub, a), (e) => e.status === 404);
});

test('custody: the page lists who holds it, cashiers with nothing recorded, and people who left with it', () => {
  const c = setup(), a = c.person('T1'), b = c.person('T2', 'كاشير'), k = c.person('T3', 'Cook'), l = c.person('T4');
  C.addCustody(c.db, c.hr, a, { kind: 'GIVEN', amount: '500', day: ago(9) });
  C.addCustody(c.db, c.hr, l, { kind: 'GIVEN', amount: '200', day: ago(9) });
  assert.equal(P.hrHome(c.db, c.hr).custody_left, 0);
  ST.markLeft(c.db, c.admin, l, { left_on: ago(1) });
  assert.equal(P.hrHome(c.db, c.hr).custody_left, 1);
  let r = C.listCustody(c.db, c.hr);
  assert.deepEqual(r.holding.map((x) => x.id), [l, a], 'the one who left comes first');
  assert.deepEqual(r.not_recorded.map((x) => x.id), [b]);
  assert.deepEqual(r.totals, { held_h: 70000, people: 2, left: 1, left_h: 20000 });
  assert.throws(() => C.addCustody(c.db, c.hr, l, { kind: 'GIVEN', amount: '1', day: D }), /has left/);
  C.addCustody(c.db, c.hr, l, { kind: 'RETURNED', amount: '200', day: D });
  r = C.listCustody(c.db, c.hr);
  assert.deepEqual(r.returned.map((x) => x.id), [l]);
  assert.equal(P.hrHome(c.db, c.hr).custody_left, 0);
  void k;
});

test('custody: the final settlement shows what is still out and does not deduct it', () => {
  const c = setup(), sid = c.person('T1');
  H.saveProfile(c.db, c.hr, sid, { start_date: ago(800) });
  H.addSalary(c.db, c.hr, sid, { effective_from: ago(800), basic: '3000', reason: 'TEST' });
  const ask = { last_day: D, reason: 'ENDED' };
  const before = P.settlementPreview(c.db, c.hr, sid, ask);
  C.addCustody(c.db, c.hr, sid, { kind: 'GIVEN', amount: '500', day: ago(700) });
  const pv = P.createSettlement(c.db, c.hr, sid, ask);
  assert.equal(pv.custody_h, 50000);
  assert.equal(pv.total_h, before.total_h);
  assert.equal(P.listSettlements(c.db, c.cfo).settlements[0].custody_h, 50000);
  C.addCustody(c.db, c.hr, sid, { kind: 'RETURNED', amount: '500', day: D });
  assert.equal(P.listSettlements(c.db, c.cfo).settlements[0].custody_h, 0, 'the warning goes once it is back');
});
