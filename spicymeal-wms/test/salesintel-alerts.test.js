'use strict';
// Sales Intelligence night alerts: the rules on made-up data (marked TEST), and the follow-up kept from one night to the next.
const test = require('node:test');
const assert = require('node:assert/strict');
const { openDb } = require('../src/db');
const S = require('../src/lwstore');
const LY = require('../src/lwsync');
const A = require('../src/sialerts');

const B = 'TEST-BRANCH-1';
const D = '2026-11-29';
function fixture() {
  const { db } = openDb(':memory:');
  S.touchBranch(db, B, 'TEST Branch', 'فرع تجريبي', '2026-09-01T00:00:00Z');
  const rules = S.loadRules(db), cutoffOf = S.cutoffs(db), w = S.writer(db);
  let n = 0;
  const order = (day, total, type = 'pickup') => {
    const o = { order_ref: `TEST-${++n}`, order_number: `#${n}`, branch_id: B, date: `${day}T09:00:00Z`, status: 'paid', order_type: type, source: 'LAZYWAITPOS', total, subtotal: total, vat: 0, discount: 0 };
    const m = LY.mapOrder(o, { rules, cutoffOf, secret: null, nowIso: '2026-11-30T00:00:00Z' });
    w.write(m.row, m.payments, m.items, '2026-11-30T00:00:00Z');
  };
  for (let d = S.addDays(D, -63); d < D; d = S.addDays(d, 1)) for (let i = 0; i < 40; i++) order(d, 50);
  for (let i = 0; i < 10; i++) order(D, 50);                          // the target day: sales 75% below normal
  for (let i = 0; i < 3; i++) order(D, 50, 'TEST  Driver ');             // a driver name new to the branch (exact text, spaces kept)
  S.rebuildDaily(db);
  return db;
}
const closing = (db, id, day, diffSar) => db.prepare(`INSERT INTO lw_closings (closing_id, lw_branch, business_date, closed_at, closed_by, difference_h, updated_at)
  VALUES (?,?,?,?,?,?,?)`).run(id, B, day, `${day}T20:00:00Z`, 'TEST cashier', diffSar * 100, '2026-11-30T00:00:00Z');

test('the night rules: a sales drop, a new driver name and till differences, stated as facts without naming staff', () => {
  const db = fixture();
  closing(db, 'TEST-C1', S.addDays(D, -6), -650);
  const al = A.evaluate(db, D);
  const by = Object.fromEntries(al.map((a) => [a.rule, a]));
  assert.ok(by.net_sales, 'sales drop');
  assert.equal(by.net_sales.severity, 'Medium');
  assert.equal(by.net_sales.observed.value, 650);                         // 13 orders × SAR 50
  assert.equal(by.net_sales.expected.value, 2000);
  assert.match(by.net_sales.title_en, /^TEST Branch: sales 68% below normal on 2026-11-29$/);
  assert.ok(by.new_driver_names);
  assert.deepEqual(by.new_driver_names.extra.driver_names, ['TEST  Driver ']);   // never trimmed or merged
  assert.ok(by.closing_differences);
  assert.equal(by.closing_differences.severity, 'Medium');               // one closing of SAR 500 or more
  for (const a of al) {
    assert.ok(!JSON.stringify(a).includes('TEST cashier'), 'staff names stay out of alerts');
    assert.ok(a.hypotheses.length && a.facts.length);
  }
  // keys are stable: the same rule, branch and subject give the same key on another day
  assert.equal(by.net_sales.alert_key, A.keyOf('net_sales', B));
});

test('follow-up is kept across nights; a resolved alert that fires again after a quiet night opens again', () => {
  const db = fixture();
  closing(db, 'TEST-C1', S.addDays(D, -6), -700);
  closing(db, 'TEST-C2', S.addDays(D, 8), -900);
  A.run(db, D, { nowIso: '2026-11-30T03:00:00Z', backtest: false });
  const key = A.keyOf('closing_differences', B);
  A.setTriage(db, key, { status: 'resolved', note: 'Counted again: TEST' }, 'TEST CFO', '2026-11-30T08:00:00Z');
  A.run(db, D, { nowIso: '2026-11-30T09:00:00Z', backtest: false });     // the same night again: still resolved
  let all = A.list(db, { status: 'all' });
  assert.equal(all.alerts.find((a) => a.alert_key === key).triage.status, 'resolved');
  assert.equal(A.list(db).alerts.some((a) => a.alert_key === key), false);   // "active" hides it
  A.run(db, S.addDays(D, 1), { nowIso: '2026-12-01T03:00:00Z', backtest: false });   // the closing has left the 7-day window: quiet night
  A.run(db, S.addDays(D, 8), { nowIso: '2026-12-08T03:00:00Z', backtest: false });   // a new difference
  all = A.list(db, { status: 'all' });
  const a = all.alerts.find((x) => x.alert_key === key);
  assert.equal(a.triage.status, 'open');
  assert.equal(a.first_target, S.addDays(D, 8));
  assert.deepEqual(a.history.map((h) => h.status), ['resolved', 'open']);
  assert.throws(() => A.setTriage(db, key, { status: 'guilty' }, 'TEST'), /Choose a status/);
});

test('robust z-score: median and MAD with a 5% floor, like the old dashboard', () => {
  const r = A.robust(50, [100, 100, 100, 100, 100]);
  assert.equal(r.median, 100);
  assert.equal(r.n, 5);
  assert.ok(Math.abs(r.z - (-50 / (1.4826 * 5))) < 1e-9);
  assert.equal(A.robust(1, [null, NaN]), null);
});

test('the serious alerts go to the administrator, the CFO and the accountants once each morning', () => {
  const db = fixture();
  A.run(db, D, { nowIso: '2026-11-30T03:00:00Z', backtest: false });
  const told = () => db.prepare("SELECT u.role, n.title, n.body, n.link FROM notifications n JOIN users u ON u.id=n.user_id WHERE n.title LIKE 'Serious sales alerts%' ORDER BY u.role").all().map((r) => ({ ...r }));
  const morning = new Date('2026-11-30T04:30:00Z');   // 07:30 in Riyadh
  assert.equal(A.tellMorning(db, new Date('2026-11-30T03:30:00Z')), 0, 'not before the hour of the morning summary');
  assert.equal(A.tellMorning(db, new Date('2026-12-01T04:30:00Z')), 0, 'the alerts of that day are not ready');
  db.prepare("UPDATE si_alerts SET severity='High' WHERE rule='net_sales'").run();
  const n = A.tellMorning(db, morning);
  assert.deepEqual([...new Set(told().map((r) => r.role))], ['ACCOUNTANT', 'ADMIN', 'CFO']); assert.equal(told().length, n);
  assert.equal(told()[0].title, 'Serious sales alerts for 2026-11-29: 1');
  assert.match(told()[0].body, /^TEST Branch: sales 68% below normal on 2026-11-29$/);
  assert.equal(told()[0].link, '#/sales-intel?tab=alerts&severity=High');
  assert.equal(A.tellMorning(db, new Date('2026-11-30T09:00:00Z')), 0); assert.equal(told().length, n, 'once a day');
});

test('a morning without an open serious alert sends nothing', () => {
  const db = fixture();
  A.run(db, D, { nowIso: '2026-11-30T03:00:00Z', backtest: false });
  db.prepare("UPDATE si_alerts SET severity='High' WHERE rule='net_sales'").run();
  A.setTriage(db, A.keyOf('net_sales', B), { status: 'dismissed' }, 'TEST CFO');
  assert.equal(A.tellMorning(db, new Date('2026-11-30T04:30:00Z')), 0);
  assert.equal(Number(db.prepare("SELECT COUNT(*) n FROM notifications WHERE title LIKE 'Serious%'").get().n), 0);
});
