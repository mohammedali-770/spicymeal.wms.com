'use strict';
// Driver pay (driverpay.js): what a driver earns for the month's paid deliveries, who each name on the till is, and what the
// CFO's approval does: a payroll addition for employees, one due payment for everyone else, and nothing twice. All made up (TEST).
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { openDb } = require('../src/db');
const S = require('../src/services');
const LS = require('../src/lwstore');
const LY = require('../src/lwsync');
const ST = require('../src/staff');
const H = require('../src/hr');
const P = require('../src/hrpay');
const RC = require('../src/recurring');
const DP = require('../src/driverpay');
const { createServer } = require('../src/server');

const B1 = 'TEST-B1', B2 = 'TEST-B2', T = S.today();
const M = S.addDays(`${T.slice(0, 7)}-01`, -1).slice(0, 7), BEFORE = S.addDays(`${M}-01`, -1).slice(0, 7);
const status = (n, re) => (e) => { assert.equal(e.status, n, e.message); if (re) assert.match(e.message, re); return true; };

function setup(db = openDb(':memory:').db) {
  const user = (role) => db.prepare('SELECT * FROM users WHERE role=? ORDER BY id LIMIT 1').get(role);
  db.prepare("INSERT INTO users (name, email, password_hash, role) VALUES ('TEST HR', 'test.hr', 'x', 'HR_MANAGER')").run();
  const c = { db, admin: user('ADMIN'), cfo: user('CFO'), acc: user('ACCOUNTANT'), hr: user('HR_MANAGER') };
  LS.touchBranch(db, B1, 'TEST One', 'فرع أول', '2026-01-01T00:00:00Z');
  LS.touchBranch(db, B2, 'TEST Two', 'فرع ثان', '2026-01-01T00:00:00Z');
  const rules = LS.loadRules(db), cutoffOf = LS.cutoffs(db), w = LS.writer(db);
  let k = 0;
  c.order = (branch, name, n, { day = `${M}-10`, st = 'paid', source = 'LAZYWAITPOS', payments } = {}) => {
    for (let i = 0; i < n; i++) {
      const m = LY.mapOrder({ order_ref: `TEST-${++k}`, order_number: `#${k}`, branch_id: branch, date: `${day}T15:00:00Z`, status: st, order_type: name, source, total: 50, subtotal: 50, vat: 0, discount: 0 }, { rules, cutoffOf, secret: null, nowIso: S.now(), detail: payments ? { payments } : null });
      w.write(m.row, m.payments, m.items, S.now());
    }
  };
  c.person = (no) => {
    const sid = ST.createStaff(db, c.admin, { staff_no: no, name: `TEST ${no}`, job_title: 'Driver', department: 'Restaurants', branch_id: db.prepare('SELECT id FROM branches ORDER BY id LIMIT 1').get().id }).id;
    H.saveProfile(db, c.hr, sid, { start_date: '2022-01-01', id_number: '2123456789', iban: 'SA0380000000608010167519', gosi_no: 'G' });
    H.addSalary(db, c.hr, sid, { effective_from: '2022-01-01', basic: '3000', reason: 'TEST' });
    return sid;
  };
  c.sheet = (by = c.cfo, month = M) => DP.sheet(db, by, { month });
  c.line = (name) => c.sheet().lines.find((l) => l.name === name);
  c.due = (over = {}) => ({ month: M, amount_h: c.sheet().totals.amount_h, due_date: S.addDays(T, 3), category_id: c.sheet().payment?.categories[0].id, payment_method: 'CASH', ...over });
  return c;
}
/** Two drivers: Ali is an employee with two names, Omar is not. 12 + 3 and 7 deliveries. */
function ready(on) {
  const c = setup(on), { db, cfo } = c;
  c.order(B1, 'علي', 12); c.order(B2, 'علي ', 3); c.order(B1, 'عمر', 7);
  const sid = c.person('T1');
  const ali = DP.savePayee(db, cfo, null, { lw_branch: B1, driver_name: 'علي', name: 'TEST Ali', rate: '5', staff_id: sid }).id;
  DP.linkName(db, cfo, { lw_branch: B2, driver_name: c.sheet().open_names.find((x) => x.lw_branch === B2).driver_name, payee_id: ali });
  const omar = DP.savePayee(db, cfo, null, { lw_branch: B1, driver_name: 'عمر', name: 'TEST Omar', rate: '6.50' }).id;
  return Object.assign(c, { sid, ali, omar });
}

test('driver pay: paid deliveries of the month are counted by exact name and branch, and nothing is paid until a name is known', () => {
  const c = setup(), { db, cfo } = c;
  c.order(B1, 'علي', 4); c.order(B2, 'علي', 2);
  c.order(B1, 'علي', 5, { day: `${BEFORE}-10` }); c.order(B1, 'علي', 3, { st: 'refunded' }); c.order(B1, 'علي', 3, { st: 'cancelled' });
  c.order(B1, 'pickup', 9);
  // delivered by the app's own driver, whatever name the order carries
  c.order(B1, 'علي', 6, { source: 'DELIVERECT' }); c.order(B1, 'علي', 5, { source: 'Locate' });
  c.order(B1, 'علي', 2, { payments: [{ method: 'Online - Locate', amount: 50 }] });
  assert.equal(db.prepare("SELECT count(*) n FROM lw_order_payments WHERE method='Online - Locate'").get().n, 2);
  let s = c.sheet();
  assert.deepEqual([s.month, s.lines.length, s.totals.amount_h], [M, 0, 0], 'the month before is the usual one, and no driver is set up');
  assert.deepEqual(s.open_names.map((x) => [x.lw_branch, x.driver_name, x.n]), [[B1, 'علي', 4], [B2, 'علي', 2]], 'the same name at two branches is two names');
  assert.equal(s.empty_days.length, Number(S.addDays(`${T.slice(0, 7)}-01`, -1).slice(8)) - 1, 'days without any order are named');
  const { id } = DP.savePayee(db, cfo, null, { lw_branch: B1, driver_name: 'علي', name: 'TEST Ali', rate: '5' });
  s = c.sheet();
  assert.deepEqual([s.lines[0].deliveries, s.lines[0].amount_h, s.open_names.length], [4, 2000, 1]);
  DP.linkName(db, cfo, { lw_branch: B2, driver_name: 'علي', payee_id: id });
  assert.deepEqual([c.sheet().lines[0].deliveries, c.sheet().lines[0].names.length], [6, 2], 'one driver with two names');
  DP.linkName(db, cfo, { lw_branch: B2, driver_name: 'علي', leave_out: true });
  assert.deepEqual([c.sheet().lines[0].deliveries, c.sheet().left_out.length, c.sheet().open_names.length], [4, 1, 0]);
  DP.linkName(db, cfo, { lw_branch: B2, driver_name: 'علي' });
  assert.equal(c.sheet().open_names.length, 1, 'taken back');
  assert.throws(() => DP.linkName(db, cfo, { lw_branch: B2, driver_name: 'nobody', payee_id: id }), status(404));
  assert.throws(() => DP.savePayee(db, cfo, id, { name: 'TEST Ali', rate: '-1' }), status(400));
  assert.throws(() => DP.savePayee(db, cfo, id, { name: 'TEST Ali', rate: '500' }), status(400, /too high/));
});

test('driver pay: an amount can be added or taken with a reason, never more than was earned', () => {
  const c = ready(), { db, cfo, omar } = c;
  assert.throws(() => DP.adjust(db, cfo, { month: M, payee_id: omar, amount: '10' }), status(400, /Reason/));
  DP.adjust(db, cfo, { month: M, payee_id: omar, amount: '10', reason: 'TEST fuel' });
  assert.deepEqual([c.line('TEST Omar').adjust_h, c.line('TEST Omar').amount_h], [1000, 7 * 650 + 1000]);
  assert.throws(() => DP.adjust(db, cfo, { month: M, payee_id: omar, amount: '-45.51', reason: 'TEST' }), status(400, /more than/));
  assert.equal(c.line('TEST Omar').adjust_h, 1000, 'a refused change leaves the old amount');
  DP.adjust(db, cfo, { month: M, payee_id: omar, amount: '0' });
  assert.equal(c.line('TEST Omar').amount_h, 7 * 650);
  assert.equal(DP.sheet(db, cfo, { month: BEFORE }).lines.length, 0, 'only that month');
});

test('driver pay: approving makes one due payment for those who are not employees; the employee goes into the payroll once', () => {
  const c = ready(), { db, cfo, hr } = c;
  assert.throws(() => DP.approve(db, c.admin, c.due()), status(403));
  assert.throws(() => DP.approve(db, cfo, { ...c.due(), month: T.slice(0, 7) }), status(409, /not over yet/));
  assert.throws(() => DP.approve(db, cfo, c.due({ amount_h: 1 })), status(409, /figures changed/));
  assert.throws(() => DP.approve(db, cfo, c.due({ due_date: S.addDays(T, -1) })), status(400, /31 days/));
  assert.equal(db.prepare('SELECT count(*) n FROM driver_pay_sheets').get().n, 0, 'a refused approval leaves nothing');
  const r = DP.approve(db, cfo, c.due());
  assert.deepEqual([r.deliveries, r.payroll_h, r.payment_h], [22, 7500, 4550]);
  const o = RC.getOccurrence(db, c.acc, r.due.id);
  assert.deepEqual([o.name, o.payee ?? o.beneficiary, o.expected_amount_h, o.due_date, o.cancelled], ['Delivery drivers’ pay', 'Delivery drivers', 4550, S.addDays(T, 3), 0]);
  assert.throws(() => DP.approve(db, cfo, c.due()), status(409, /approved/));
  assert.throws(() => DP.adjust(db, cfo, { month: M, payee_id: c.omar, amount: '1', reason: 'x' }), status(409));
  // later orders and rates do not touch what was approved
  c.order(B1, 'عمر', 5); DP.savePayee(db, cfo, c.omar, { name: 'TEST Omar', rate: '9' });
  assert.equal(c.line('TEST Omar').amount_h, 4550);
  assert.equal(c.line('TEST Ali').pay.state, 'WAITING');
  const run = P.createRun(db, hr, { month: M, close: true, confirm: true });
  assert.deepEqual(run.items.map((i) => [i.staff_id, i.kind, i.amount_h]), [[c.sid, 'ADD', 7500]]);
  assert.match(run.items[0].reason, /15 × SAR 5\.00/);
  assert.equal(run.redo, false, 'the payroll was worked out with it');
  assert.equal(P.recalcRun(db, hr, run.run.id).items.length, 1, 'never twice');
  assert.equal(c.line('TEST Ali').pay.state, 'IN_PAYROLL');
  // a cancelled payroll gives it back to the next one
  P.stepRun(db, hr, run.run.id, { action: 'cancel', reason: 'TEST' });
  assert.equal(c.line('TEST Ali').pay.state, 'WAITING');
  const again = P.createRun(db, hr, { month: M, close: true, confirm: true });
  assert.equal(again.items.length, 1);
  // once the payroll has left HR the month is closed for good
  P.stepRun(db, hr, again.run.id, { action: 'check' });
  assert.equal(c.sheet().can.reopen, false);
  assert.throws(() => DP.reopen(db, cfo, { month: M, reason: 'TEST' }), status(409, /left HR/));
});

test('driver pay: a payroll already being worked on takes it at once, and HR taking it off keeps it off', () => {
  const c = ready(), { db, cfo, hr } = c;
  const run = P.createRun(db, hr, { month: M, close: true, confirm: true }).run.id;
  DP.approve(db, cfo, c.due());
  const open = P.getPayrun(db, hr, run);
  assert.deepEqual([open.items.length, open.redo], [1, true], 'it asks HR to work the payroll out again');
  P.recalcRun(db, hr, run);
  P.removeItem(db, hr, run, open.items[0].id);
  assert.equal(c.line('TEST Ali').pay.state, 'REMOVED');
  assert.equal(P.recalcRun(db, hr, run).items.length, 0);
  // the CFO opens the month again and approves again: it comes back, once, on the same due payment
  const first = c.sheet().sheet.due.id;
  DP.reopen(db, cfo, { month: M, reason: 'TEST wrong rate' });
  assert.equal(RC.getOccurrence(db, cfo, first).cancelled, 1);
  DP.savePayee(db, cfo, c.omar, { name: 'TEST Omar', rate: '7' });
  const r = DP.approve(db, cfo, c.due({ due_date: S.addDays(T, 5) }));
  assert.deepEqual([r.due.id, r.due.cancelled, r.due.due_date], [first, false, S.addDays(T, 5)]);
  assert.equal(RC.getOccurrence(db, cfo, first).expected_amount_h, 4900);
  assert.equal(P.getPayrun(db, hr, run).items.length, 1);
  // opened again while HR still has the payroll: it is taken out of it
  DP.reopen(db, cfo, { month: M, reason: 'TEST once more' });
  assert.equal(P.getPayrun(db, hr, run).items.length, 0);
  assert.equal(db.prepare("SELECT count(*) n FROM driver_pay_sheets WHERE status='REOPENED'").get().n, 2, 'what was approved before is kept');
});

test('driver pay: paid money locks the month; the next month is a second due payment', () => {
  const c = ready(), { db, cfo, acc } = c;
  c.order(B1, 'عمر', 2, { day: `${BEFORE}-12` });
  const a = DP.approve(db, cfo, c.due());
  RC.recordPayment(db, acc, a.due.id, { paid_date: T, amount: '45.50', method: 'CASH' });
  assert.throws(() => DP.reopen(db, cfo, { month: M, reason: 'TEST' }), status(409, /already paid/));
  const s = DP.sheet(db, cfo, { month: BEFORE });
  assert.equal(s.payment, null, 'the category is asked for once only');
  assert.throws(() => DP.approve(db, cfo, { month: BEFORE, amount_h: 1300, due_date: S.addDays(T, 3) }), status(409, /already has a due payment/));
  const b = DP.approve(db, cfo, { month: BEFORE, amount_h: 1300, due_date: S.addDays(T, 4) });
  assert.notEqual(b.due.id, a.due.id);
  assert.equal(db.prepare('SELECT count(*) n FROM recurring_payments').get().n, 1);
  RC.generateAll(db);
  assert.equal(db.prepare('SELECT count(*) n FROM payment_occurrences WHERE cancelled=0').get().n, 2, 'no due payment appears by itself');
});

test('driver pay: one employee is one driver, and someone who has left is not sent to a payroll', () => {
  const c = ready(), { db, cfo, admin } = c;
  assert.throws(() => DP.savePayee(db, cfo, c.omar, { name: 'TEST Omar', rate: '5', staff_id: c.sid }), status(409, /already linked/));
  db.prepare("UPDATE staff SET status='LEFT', left_on=? WHERE id=?").run(T, c.sid);
  assert.throws(() => DP.approve(db, cfo, c.due()), status(409, /has left/));
  DP.savePayee(db, cfo, c.ali, { name: 'TEST Ali', rate: '5', staff_id: '' });
  assert.equal(DP.approve(db, cfo, c.due()).payment_h, 7500 + 4550);
  assert.equal(c.sheet(admin).can.reopen, false, 'the administrator only looks');
});

test('driver pay: the page answers the CFO and the administrator; only the CFO changes anything', async () => {
  const { server, db } = createServer({ dbFile: ':memory:', timers: false }), c = ready(db);
  await new Promise((r) => server.listen(0, r));
  try {
    const base = `http://localhost:${server.address().port}/api/drivers/pay`;
    const as = (u) => {
      const token = crypto.randomBytes(32).toString('hex');
      db.prepare('UPDATE users SET must_change_password=0 WHERE id=?').run(u.id);
      db.prepare('INSERT INTO sessions (token, user_id, expires_at) VALUES (?,?,?)').run(crypto.createHash('sha256').update(token).digest('hex'), u.id, new Date(Date.now() + 3600e3).toISOString());
      return (method, path, body) => fetch(base + path, { method, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) });
    };
    const cfo = as(c.cfo), admin = as(c.admin), acc = as(c.acc), hr = as(c.hr);
    assert.deepEqual([(await cfo('GET', '')).status, (await admin('GET', '')).status, (await acc('GET', '')).status, (await hr('GET', '')).status], [200, 200, 403, 403]);
    const seen = await (await admin('GET', `?month=${M}`)).json();
    assert.equal(seen.staff, undefined, 'the list of employees goes to the CFO only');
    assert.deepEqual(seen.can, { edit: false, approve: false, reopen: false });
    assert.equal((await admin('PUT', '/adjust', { month: M, payee_id: c.omar, amount: '5', reason: 'x' })).status, 403);
    assert.equal((await cfo('PUT', `/drivers/${c.omar}`, { name: 'TEST Omar', rate: '7' })).status, 200);
    assert.equal((await cfo('POST', '/approve', c.due())).status, 200);
    assert.equal((await cfo('POST', '/reopen', { month: M, reason: 'TEST' })).status, 200);
    assert.equal((await cfo('GET', '?month=2026-13')).status, 400);
  } finally { server.close(); }
});

test('driver pay: an approved month keeps the names that were not in it, and the page says what stops an approval', () => {
  const c = setup(), { db, cfo } = c;
  c.order(B1, 'علي', 12); c.order(B1, 'سعد', 4); c.order(B2, 'خالد', 2);
  const x = c.sheet().open_names[0];
  const ali = DP.savePayee(db, cfo, null, { name: 'Ali', rate: '5', lw_branch: x.lw_branch, driver_name: x.driver_name }).id;
  assert.ok(c.sheet().payment.categories.every((k) => k.name_en && !('name' in k)), 'the list of categories carries both languages');
  assert.equal(c.sheet().stop, null);
  DP.adjust(db, cfo, { month: M, payee_id: ali, amount: '-1', reason: 'Late' });
  DP.savePayee(db, cfo, ali, { name: 'Ali', rate: '0.05' });
  assert.match(c.sheet().stop, /below zero/); assert.equal(c.sheet().can.approve, false);
  DP.savePayee(db, cfo, ali, { name: 'Ali', rate: '5' });
  const missed = c.sheet().open_names; assert.ok(missed.length);
  DP.approve(db, cfo, c.due());
  DP.linkName(db, cfo, { lw_branch: missed[0].lw_branch, driver_name: missed[0].driver_name, payee_id: ali });
  const s = c.sheet();
  assert.deepEqual([s.sheet.open_names, s.open_names.length, s.stop], [missed, missed.length - 1, null], 'set up later, still known as not paid');
  RC.cancelOccurrence(db, cfo, s.sheet.due.id, { reason: 'Test' });
  assert.equal(c.sheet().sheet.due.cancelled, true);
});
