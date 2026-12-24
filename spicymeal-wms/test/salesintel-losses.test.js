'use strict';
// Sales Intelligence, Losses: voided orders, refunds and free orders, on made-up data (all marked TEST).
const test = require('node:test');
const assert = require('node:assert/strict');
const { openDb } = require('../src/db');
const S = require('../src/lwstore');
const LY = require('../src/lwsync');
const SIM = require('../src/simetrics');
const A = require('../src/sialerts');

const B = 'TEST-BRANCH-1';
const D = '2026-11-29';
const NOW = Date.parse('2026-12-01T09:00:00Z');
const UA = 'TEST cashier A', UB = 'TEST cashier B';

function fixture(fill) {
  const { db } = openDb(':memory:');
  S.touchBranch(db, B, 'TEST Branch', 'فرع تجريبي', '2026-09-01T00:00:00Z');
  const rules = S.loadRules(db), cutoffOf = S.cutoffs(db), w = S.writer(db);
  let n = 0;
  const order = (day, user, { total = 50, status = 'paid', discount = 0 } = {}) => {
    const o = { order_ref: `TEST-${++n}`, order_number: `#${n}`, branch_id: B, date: `${day}T09:00:00Z`, status, order_type: 'pickup', source: 'LAZYWAITPOS', total, subtotal: total, vat: 0, discount };
    const m = LY.mapOrder(o, { rules, cutoffOf, secret: null, nowIso: '2026-11-30T00:00:00Z', detail: { cashier: user, payments: [], items: [] } });
    w.write(m.row, m.payments, m.items, '2026-11-30T00:00:00Z');
  };
  if (fill) { fill(order); S.rebuildDaily(db); return db; }
  for (let d = S.addDays(D, -63); d < D; d = S.addDays(d, 1)) for (let i = 0; i < 40; i++) order(d, i < 30 ? UA : UB);
  for (let i = 0; i < 40; i++) order(D, UA);
  for (let i = 0; i < 10; i++) order(D, UB);
  order(D, UA, { status: 'void', total: 30 });
  for (let i = 0; i < 4; i++) order(D, UB, { status: 'void', total: 30 });
  for (let i = 0; i < 2; i++) order(D, UB, { status: 'refunded', total: -25 });
  for (let i = 0; i < 4; i++) order(D, UB, { total: 0, discount: 43.48 });   // free: SAR 50.00 each with VAT
  S.rebuildDaily(db);
  return db;
}

test('losses: totals per branch and per user and the list of free orders, from the orders the ERP already keeps', () => {
  const db = fixture();
  const r = SIM.losses(db, { preset: 'p_custom', from: D, to: D, compare: 'c_none' }, NOW);
  const c = r.kpis.cur;
  assert.deepEqual([c.cancel_n, c.cancel_h, c.refund_n, c.refund_h, c.free_n, c.free_h, c.loss_n, c.loss_h], [5, 15000, 2, 5000, 4, 20000, 11, 40000]);
  assert.equal(r.kpis.prev, null);
  assert.equal(r.by_branch.length, 1);
  assert.equal(r.by_branch[0].free_h, 20000);
  // the user with most of the branch's voids, refunds and free orders comes first and is marked; the other is not
  assert.deepEqual(r.by_user.map((u) => [u.cashier, u.orders, u.cancel_n, u.refund_n, u.free_n, u.loss_n, u.stands_out]), [[UB, 20, 4, 2, 4, 10, true], [UA, 41, 1, 0, 0, 1, false]]);
  assert.ok(Math.abs(r.by_user[0].loss_share - 10 / 11) < 1e-9 && Math.abs(r.by_user[0].order_share - 20 / 61) < 1e-9);
  assert.equal(r.free_total, 4);
  assert.deepEqual(r.free_orders.map((o) => [o.cashier, o.disc_incl_h, o.lw_branch, o.biz_date]), Array(4).fill([UB, 5000, B, D]));
  assert.equal(r.lazywait, undefined);                                 // nothing more is read from LazyWait for this page
  assert.equal(r.trend.at(-1).lost_h, 20000);                          // voided and refunded value of the day
  // a quiet period has no losses and marks nobody
  const q = SIM.losses(db, { preset: 'p_custom', from: S.addDays(D, -9), to: S.addDays(D, -3) }, NOW);
  assert.equal(q.kpis.cur.loss_n, 0);
  assert.deepEqual(q.by_user, []);
  // the day's free orders can be opened on their own
  assert.equal(SIM.dayOrders(db, { branch: B, date: D, free: '1' }).records, 4);
});

test('losses alerts: free orders and one user standing out, never naming staff', () => {
  const db = fixture();
  const al = A.evaluate(db, D);
  const by = (rule, subject) => al.find((a) => a.rule === rule && (subject === undefined || a.subject === subject));
  assert.ok(by('free_orders'), 'free orders');
  assert.equal(by('free_orders').observed.value, 4);
  assert.equal(by('free_orders').severity, 'Medium');                 // SAR 200 given away
  assert.match(by('free_orders').title_en, /^TEST Branch: 4 zero-total orders, menu value SAR 200 \(usual 0\)$/);
  assert.ok(by('loss_user'), 'one user stands out');
  assert.equal(by('loss_user').severity, 'Medium');
  assert.match(by('loss_user').title_en, /^TEST Branch: 10 of 11 cancelled, refunded and zero-total orders were on one user$/);
  for (const a of al) {
    assert.ok(!JSON.stringify(a).includes('TEST cashier'), 'staff names stay out of alerts');
    assert.ok(a.title_ar && a.hypotheses.length && a.facts.length && a.recommended.length);
  }
  // a normal day raises neither
  const quiet = A.evaluate(db, S.addDays(D, -1));
  assert.deepEqual(quiet.filter((a) => ['free_orders', 'loss_user'].includes(a.rule)), []);
  // kept and listed like every other alert
  A.run(db, D, { nowIso: '2026-11-30T03:00:00Z', backtest: false });
  const listed = A.list(db, { status: 'all' });
  assert.ok(listed.alerts.some((a) => a.rule === 'free_orders'));
  assert.ok(listed.categories.includes('Losses'));
});

test('losses: a share is of the whole branch, also the orders with no user name, and refund records count as orders', () => {
  const db = fixture((order) => {
    for (let i = 0; i < 10; i++) order(D, UA);
    for (let i = 0; i < 5; i++) order(D, UA, { status: 'void', total: 30 });
    for (let i = 0; i < 2; i++) order(D, UB);
    for (let i = 0; i < 2; i++) order(D, UB, { status: 'refunded', total: -25 });
    for (let i = 0; i < 20; i++) order(D, null);
    for (let i = 0; i < 100; i++) order(D, null, { status: 'void', total: 30 });   // cancelled with no user on the order
  });
  const r = SIM.losses(db, { preset: 'p_custom', from: D, to: D, compare: 'c_none' }, NOW);
  assert.equal(r.orders_without_user, 100);
  const a = r.by_user.find((u) => u.cashier === UA);
  // five of the branch's 107 voided and refunded orders, 15 of its 139 orders: nowhere near standing out
  assert.ok(Math.abs(a.loss_share - 5 / 107) < 1e-9 && Math.abs(a.order_share - 15 / 139) < 1e-9, `${a.loss_share} ${a.order_share}`);
  assert.equal(a.stands_out, false);
  assert.deepEqual([r.kpis.cur.loss_n, r.kpis.cur.paid_n, r.kpis.cur.cancel_n, r.kpis.cur.refund_n], [107, 32, 105, 2]);
  assert.ok(Math.abs(r.kpis.cur.loss_rate - 107 / 139) < 1e-9 && Math.abs(r.by_branch[0].loss_rate - 107 / 139) < 1e-9);
  assert.deepEqual(A.evaluate(db, D).filter((x) => x.rule === 'loss_user'), [], 'no alert about one user when most losses have no user name');
  // a free order and a refund record: two of two records, never more than all of them
  const two = fixture((order) => { order(D, UA, { total: 0, discount: 43.48 }); order(D, UA, { status: 'refunded', total: -25 }); });
  assert.equal(SIM.losses(two, { preset: 'p_custom', from: D, to: D, compare: 'c_none' }, NOW).kpis.cur.loss_rate, 1);
});

test('losses: the page adds no reading from LazyWait (the read-only tool list is the one main has)', () => {
  const LW = require('../src/lwsource');
  assert.ok(!LW.ALLOWED.includes('get_cancellation_reasons') && !LW.ALLOWED.includes('get_discount_usage'));
  const { db } = openDb(':memory:');
  for (const t of ['lw_loss_days', 'lw_void_reasons', 'lw_void_people', 'lw_discount_days']) assert.throws(() => db.prepare(`SELECT count(*) n FROM ${t}`).get(), `no table ${t}`);
});
