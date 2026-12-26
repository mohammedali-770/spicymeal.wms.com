'use strict';
// Two people pressing at the same moment, on two copies of the server: the second must see what the first one saved.
// `race(db, mine, other)` lets another person's action finish at the worst moment there is for this one: just before it gets the
// write lock, or, in code that takes no lock, just before its first write. Whatever was checked earlier is out of date by then.
// All people and amounts are made up and marked TEST.
const test = require('node:test');
const assert = require('node:assert/strict');
const { openDb } = require('../src/db');
const S = require('../src/services');
const ST = require('../src/staff');
const H = require('../src/hr');
const T = require('../src/hrtime');
const P = require('../src/hrpay');
const AR = require('../src/receivables');
const { hashPassword } = require('../src/crypto');

function race(db, mine, other) {
  const { exec, prepare } = db;
  let ran = false;
  const go = () => { if (ran) return; ran = true; db.exec = exec; db.prepare = prepare; other(); };
  db.exec = function (sql) { if (/^BEGIN IMMEDIATE/.test(sql)) go(); return exec.call(this, sql); };
  db.prepare = function (sql) { if (/^\s*(INSERT|UPDATE|DELETE)/i.test(sql)) go(); return prepare.call(this, sql); };
  try { return { out: mine() }; } catch (e) { return { e }; } finally { db.exec = exec; db.prepare = prepare; assert.ok(ran, 'the other action ran'); }
}
const D = S.today();
const lastMonth = () => { const [y, m] = D.split('-').map(Number); return new Date(Date.UTC(y, m - 2, 1)).toISOString().slice(0, 7); };
function setup() {
  const { db } = openDb(':memory:');
  const user = (email) => db.prepare('SELECT * FROM users WHERE email=?').get(email);
  db.prepare("INSERT INTO users (name, email, password_hash, role) VALUES ('TEST hr','test.hr',?,'HR_MANAGER')").run(hashPassword('x'));
  const branch = db.prepare('SELECT id FROM branches ORDER BY id LIMIT 1').get().id;
  const c = { db, admin: user('admin'), hr: user('test.hr'), acc: user('accounts'), cfo: user('cfo') };
  c.person = (no, start = '2020-01-01') => {
    const sid = ST.createStaff(db, c.admin, { staff_no: no, name: `TEST ${no}`, job_title: 'Cashier', department: 'Restaurants', branch_id: branch }).id;
    H.saveProfile(db, c.hr, sid, { start_date: start });
    H.addSalary(db, c.hr, sid, { effective_from: start, basic: '4000', reason: 'TEST' });
    return sid;
  };
  c.login = (sid) => db.prepare('SELECT * FROM users WHERE id=?').get(H.linkLogin(db, c.hr, sid, {}).user_id);
  c.count = (sql, ...a) => Number(db.prepare(`SELECT COUNT(*) n FROM ${sql}`).get(...a).n);
  return c;
}

test('at the same moment: one final settlement, and it is approved or cancelled, not both', () => {
  const c = setup(), sid = c.person('T1'), ask = { last_day: D, reason: 'RESIGNED' };
  const r = race(c.db, () => P.createSettlement(c.db, c.hr, sid, ask), () => P.createSettlement(c.db, c.hr, sid, ask));
  assert.equal(r.e?.status, 409);
  assert.equal(c.count("hr_settlements WHERE staff_id=? AND status<>'CANCELLED'", sid), 1);
  const x = c.db.prepare('SELECT id FROM hr_settlements').get().id;
  const s = race(c.db, () => P.stepSettlement(c.db, c.cfo, x, { action: 'approve' }), () => P.stepSettlement(c.db, c.hr, x, { action: 'cancel' }));
  assert.equal(s.e?.status, 409);
  assert.equal(c.db.prepare('SELECT status FROM hr_settlements WHERE id=?').get(x).status, 'CANCELLED');
});

test('at the same moment: one advance request, one leave request for the same days, one payout', () => {
  const c = setup(), sid = c.person('T2'), u = c.login(sid);
  const adv = { amount: '1000', months: 2, reason: 'TEST' };
  assert.equal(race(c.db, () => P.askAdvance(c.db, u, adv), () => P.askAdvance(c.db, u, adv)).e?.status, 409);
  assert.equal(c.count("hr_requests WHERE kind='ADVANCE'"), 1);
  const type = c.db.prepare("SELECT id FROM hr_leave_types WHERE code='UNPAID'").get() || c.db.prepare("SELECT id FROM hr_leave_types WHERE code='ANNUAL'").get();
  const leave = { type_id: type.id, start_date: S.addDays(D, 10), end_date: S.addDays(D, 12) };
  assert.ok(race(c.db, () => T.askLeave(c.db, u, leave), () => T.askLeave(c.db, u, leave)).e, 'the second is refused');
  assert.equal(c.count("hr_requests WHERE kind='LEAVE'"), 1);
  const rid = c.db.prepare("SELECT id FROM hr_requests WHERE kind='ADVANCE'").get().id;
  // decided twice at once: the second person is told it is no longer waiting
  assert.equal(race(c.db, () => H.decideRequest(c.db, c.hr, rid, { approve: false, note: 'TEST no' }), () => H.decideRequest(c.db, c.hr, rid, { approve: true })).e?.status, 403);
  assert.equal(c.db.prepare('SELECT status FROM hr_requests WHERE id=?').get(rid).status, 'APPROVED');
  const a = c.db.prepare('SELECT id FROM hr_advances').get().id;
  assert.equal(race(c.db, () => P.payAdvance(c.db, c.acc, a, { paid_date: S.addDays(D, -1), method: 'CASH' }), () => P.payAdvance(c.db, c.hr, a, { paid_date: D })).e?.status, 409);
  assert.equal(c.db.prepare('SELECT method FROM hr_advances').get().method, 'BANK', 'what was saved first stays');
});

test('at the same moment: a payroll that has just gone to the CFO is not changed, and pay is not changed under an approved one', () => {
  const c = setup(), sid = c.person('T3'), m = lastMonth();
  const run = P.createRun(c.db, c.hr, { month: m, close: true, confirm: true }).run?.id ?? c.db.prepare('SELECT id FROM hr_payruns').get().id;
  const r = race(c.db, () => P.addItem(c.db, c.hr, run, { staff_id: sid, kind: 'ADD', amount: '500', reason: 'TEST' }),
    () => c.db.prepare("UPDATE hr_payruns SET status='CHECKED' WHERE id=?").run(run));
  assert.equal(r.e?.status, 409);
  assert.equal(c.count('hr_payrun_items'), 0);
  const p = race(c.db, () => H.addSalary(c.db, c.hr, sid, { effective_from: `${m}-01`, basic: '9000', reason: 'TEST' }),
    () => c.db.prepare("UPDATE hr_payruns SET status='APPROVED' WHERE id=?").run(run));
  assert.equal(p.e?.status, 409);
  assert.equal(c.count('hr_salaries WHERE staff_id=?', sid), 1);
  assert.throws(() => c.db.prepare('DELETE FROM hr_payrun_lines').run(), /never deleted/, 'its lines cannot be erased either');
});

test('at the same moment: money received is set against an invoice once', () => {
  const c = setup();
  const cust = AR.saveCustomer(c.db, c.acc, null, { name: 'TEST customer' }).id;
  AR.createInvoice(c.db, c.acc, { customer_id: cust, lines: [{ description: 'TEST', quantity: 1, unit_price: '100' }] });
  AR.addReceipt(c.db, c.acc, { customer_id: cust, amount: '60', account_id: c.db.prepare("SELECT id FROM gl_accounts WHERE grp='CASH' AND active=1").get().id });
  c.db.prepare('DELETE FROM cust_allocations').run(); // money that is not set against anything yet
  race(c.db, () => AR.applyUnallocated(c.db, c.acc, cust), () => AR.applyUnallocated(c.db, c.acc, cust));
  assert.equal(Number(c.db.prepare('SELECT SUM(amount_h) s FROM cust_allocations').get().s), 6000);
});

test('money, pay and approval records cannot be deleted from the database', () => {
  const c = setup(), { KEEP } = require('../src/keepschema');
  const names = c.db.isPostgres
    ? c.db.prepare("SELECT DISTINCT event_object_table AS t FROM information_schema.triggers WHERE trigger_schema=current_schema() AND event_manipulation='DELETE'").all()
    : c.db.prepare("SELECT tbl_name AS t FROM sqlite_master WHERE type='trigger' AND sql LIKE '%BEFORE DELETE%'").all();
  const has = new Set(names.map((x) => x.t));
  for (const t of [...Object.keys(KEEP), 'hr_payrun_lines', 'cash_deposits', 'cash_handovers', 'gl_journals', 'bank_lines', 'audit_log']) assert.ok(has.has(t), `${t} can be deleted`);
  const sid = c.person('T9');
  P.createSettlement(c.db, c.hr, sid, { last_day: D, reason: 'ENDED' });
  assert.throws(() => c.db.prepare('DELETE FROM hr_settlements').run(), /never deleted/);
});

test('at the same moment: a phone that sends one clock in twice makes one punch', () => {
  const c = setup(), sid = c.person('T4'), u = c.login(sid);
  const jpeg = 'data:image/jpeg;base64,' + Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16, 74, 70, 73, 70, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0, 0xff, 0xd9]).toString('base64');
  c.db.uploadsDir = require('node:fs').mkdtempSync(require('node:path').join(require('node:os').tmpdir(), 'once-'));
  const branch = c.db.prepare('SELECT branch_id FROM staff WHERE id=?').get(sid).branch_id;
  H.saveSite(c.db, c.hr, { ref: `b${branch}`, lat: 24.7136, lng: 46.6753, radius_m: 100 });
  const body = { kind: 'IN', device_key: 'phone-one-0000000001', device_label: 'TEST', lat: 24.7136, lng: 46.6753, accuracy: 10, selfie: jpeg };
  T.punch(c.db, u, body);
  const out = { ...body, kind: 'OUT' };
  const { exec } = c.db;
  let ran = false;
  c.db.exec = function (sql) { if (!ran && /^BEGIN IMMEDIATE/.test(sql)) { ran = true; c.db.exec = exec; T.punch(c.db, u, out); } return exec.call(this, sql); };
  assert.throws(() => T.punch(c.db, u, out), (e) => e.status === 409);
  c.db.exec = exec;
  assert.ok(ran);
  assert.equal(c.count("hr_punches WHERE staff_id=? AND kind='OUT'", sid), 1);
});
