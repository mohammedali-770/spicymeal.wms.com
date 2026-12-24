'use strict';
// Sales Intelligence, Losses: voided orders, refunds and free orders, on made-up data (all marked TEST).
const test = require('node:test');
const assert = require('node:assert/strict');
const { openDb } = require('../src/db');
const S = require('../src/lwstore');
const LW = require('../src/lwsource');
const LY = require('../src/lwsync');
const SIM = require('../src/simetrics');
const A = require('../src/sialerts');

const B = 'TEST-BRANCH-1';
const D = '2026-11-29';
const NOW = Date.parse('2026-12-01T09:00:00Z');
const UA = 'TEST cashier A', UB = 'TEST cashier B';

function fixture() {
  const { db } = openDb(':memory:');
  S.touchBranch(db, B, 'TEST Branch', 'فرع تجريبي', '2026-09-01T00:00:00Z');
  const rules = S.loadRules(db), cutoffOf = S.cutoffs(db), w = S.writer(db);
  let n = 0;
  const order = (day, user, { total = 50, status = 'paid', discount = 0 } = {}) => {
    const o = { order_ref: `TEST-${++n}`, order_number: `#${n}`, branch_id: B, date: `${day}T09:00:00Z`, status, order_type: 'pickup', source: 'LAZYWAITPOS', total, subtotal: total, vat: 0, discount };
    const m = LY.mapOrder(o, { rules, cutoffOf, secret: null, nowIso: '2026-11-30T00:00:00Z', detail: { cashier: user, payments: [], items: [] } });
    w.write(m.row, m.payments, m.items, '2026-11-30T00:00:00Z');
  };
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

// LazyWait's two daily answers, in the shapes seen on 24 Dec 2026
function fakeLazyWait(byDay = {}) {
  const calls = [];
  const transport = {
    async call(tool, args) {
      calls.push([tool, args.from, args.to]);
      const d = byDay[args.from] || {};
      if (tool === 'get_cancellation_reasons') return d.reasons || { by_kind: {}, reasons: [], by_person: [], more_reasons: 0 };
      if (tool === 'get_discount_usage') return d.discounts || { discounts: [], total_discount_amount: 0 };
      throw new Error(`unexpected ${tool}`);
    },
  };
  return { source: LW.readOnly(transport), calls };
}

test('losses: the night read keeps each day’s reasons, people and discounts, one calendar day at a time, with read tools only', async () => {
  const { db } = openDb(':memory:');
  const day = '2026-11-30';
  const { source, calls } = fakeLazyWait({ [day]: {
    reasons: { by_kind: { void_before_payment: { count: 3, amount: 90 }, void_after_payment: { count: 1, amount: 40 }, refund: { count: 2, amount: -50 } }, more_reasons: 4,
      reasons: [{ kind: 'void_before_payment', reason: '  TEST  customer   left ', count: 2, amount: 60 }, { kind: 'void_before_payment', reason: 'TEST customer left', count: 1, amount: 30 },
        { kind: 'refund', reason: 'TEST call 0551234567 back', count: 2, amount: -50 }, { kind: 'something_else', reason: 'TEST ignored', count: 9, amount: 9 }],
      by_person: [{ name: ' TEST  supervisor ', count: 6, amount: 180 }] },
    discounts: { total_discount_amount: 120.5, discounts: [{ discount_key: 'TEST-K1', name: 'TEST staff meal', orders_using_it: 4, applications: 5, discount_amount: 120.5, orders_total: 0 }] } } });
  const r = await LY.syncLosses(db, source, { nowMs: NOW, keep: 5 });
  assert.deepEqual(r, { losses_days: 5, done: true });                 // yesterday and the two days before, then the two older days
  assert.ok(calls.every(([tool, from, to]) => /^get_/.test(tool) && from === to));
  assert.equal(calls.length, 10);
  const d = db.prepare('SELECT * FROM lw_loss_days WHERE day = ?').get(day);
  assert.deepEqual([d.void_before_n, d.void_before_h, d.void_after_n, d.void_after_h, d.refund_n, d.refund_h, d.reasons_more, d.discount_h], [3, 9000, 1, 4000, 2, 5000, 4, 12050]);
  const reasons = db.prepare('SELECT kind, reason, n, amount_h FROM lw_void_reasons WHERE day = ? ORDER BY kind, reason').all(day);
  assert.deepEqual(reasons.map((x) => ({ ...x })), [{ kind: 'refund', reason: 'TEST call … back', n: 2, amount_h: 5000 },          // a phone number typed into a reason is masked
    { kind: 'void_before_payment', reason: 'TEST customer left', n: 3, amount_h: 9000 }]);                      // the same reason, spaced differently, is one reason
  assert.deepEqual({ ...db.prepare('SELECT name, n, amount_h FROM lw_void_people WHERE day = ?').get(day) }, { name: 'TEST supervisor', n: 6, amount_h: 18000 });
  assert.deepEqual({ ...db.prepare('SELECT discount_key, name, orders, applications, amount_h, orders_total_h FROM lw_discount_days WHERE day = ?').get(day) },
    { discount_key: 'TEST-K1', name: 'TEST staff meal', orders: 4, applications: 5, amount_h: 12050, orders_total_h: 0 });
  // the same night again: nothing is read twice
  assert.deepEqual(await LY.syncLosses(db, source, { nowMs: NOW + 60e3, keep: 5 }), { losses_days: 0, done: true });
  assert.equal(calls.length, 10);
  // the next night reads the last three days again (late voids) and replaces them whole
  await LY.syncLosses(db, source, { nowMs: NOW + 86400e3, keep: 5 });
  assert.equal(db.prepare('SELECT count(*) n FROM lw_void_reasons WHERE day = ?').get(day).n, 2);
  assert.equal(db.prepare('SELECT count(*) n FROM lw_loss_days').get().n, 6);
  // out of time: it stops and says so, and the next call goes on
  const fresh = openDb(':memory:').db;
  assert.deepEqual(await LY.syncLosses(fresh, source, { nowMs: NOW, keep: 5, deadline: 0 }), { losses_days: 0, done: false });
});

test('losses: totals per branch and per user, the list of free orders, and LazyWait’s own reasons and discount cost', async () => {
  const db = fixture();
  const { source } = fakeLazyWait({ [D]: {
    reasons: { by_kind: { void_before_payment: { count: 5, amount: 150 }, refund: { count: 2, amount: 50 } }, more_reasons: 0, reasons: [{ kind: 'void_before_payment', reason: 'TEST wrong order', count: 5, amount: 150 }], by_person: [{ name: 'TEST supervisor', count: 7, amount: 200 }] },
    discounts: { total_discount_amount: 200, discounts: [{ discount_key: 'TEST-K1', name: 'TEST staff meal', orders_using_it: 4, applications: 4, discount_amount: 200, orders_total: 0 }] } } });
  await LY.syncLosses(db, source, { nowMs: NOW, keep: 3 });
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
  assert.equal(r.lazywait.days_read, 1);
  assert.deepEqual(r.lazywait.kinds.map((k) => [k.kind, k.n, k.amount_h]), [['void_before_payment', 5, 15000], ['void_after_payment', 0, 0], ['refund', 2, 5000]]);
  assert.deepEqual(r.lazywait.reasons.map((x) => ({ ...x })), [{ kind: 'void_before_payment', reason: 'TEST wrong order', n: 5, amount_h: 15000 }]);
  assert.deepEqual(r.lazywait.people.map((x) => ({ ...x })), [{ name: 'TEST supervisor', n: 7, amount_h: 20000 }]);
  assert.deepEqual(r.lazywait.codes.map((x) => [x.discount_key, x.name, x.orders, x.amount_h, x.days]), [['TEST-K1', 'TEST staff meal', 4, 20000, 1]]);
  assert.equal(r.trend.at(-1).lost_h, 20000);                          // voided and refunded value of the day
  // a quiet period has no losses and marks nobody
  const q = SIM.losses(db, { preset: 'p_custom', from: S.addDays(D, -9), to: S.addDays(D, -3) }, NOW);
  assert.equal(q.kpis.cur.loss_n, 0);
  assert.deepEqual(q.by_user, []);
  assert.equal(q.lazywait.days_read, 0);
  // the day's free orders can be opened on their own
  assert.equal(SIM.dayOrders(db, { branch: B, date: D, free: '1' }).records, 4);
});

test('losses alerts: free orders, one user standing out and a discount costing far more than usual, never naming staff', () => {
  const db = fixture();
  const day = db.prepare('INSERT INTO lw_loss_days (day, read_at) VALUES (?, ?)');
  const code = db.prepare('INSERT INTO lw_discount_days (day, discount_key, name, orders, applications, amount_h) VALUES (?,?,?,?,?,?)');
  for (let k = 10; k >= 0; k--) day.run(S.addDays(D, -k), '2026-11-30T03:00:00Z');
  for (let k = 10; k >= 1; k--) code.run(S.addDays(D, -k), 'TEST-K1', 'TEST staff meal', 1, 1, 5000);   // SAR 50 a day
  code.run(D, 'TEST-K1', 'TEST staff meal', 6, 6, 30000);            // SAR 300: six times the daily average
  code.run(D, 'TEST-K2', 'TEST new code', 5, 5, 25000);              // not used before
  code.run(D, 'TEST-K3', 'TEST small code', 1, 1, 10000);            // under SAR 200: left alone
  const al = A.evaluate(db, D);
  const by = (rule, subject) => al.find((a) => a.rule === rule && (subject === undefined || a.subject === subject));
  assert.ok(by('free_orders'), 'free orders');
  assert.equal(by('free_orders').observed.value, 4);
  assert.equal(by('free_orders').severity, 'Medium');                 // SAR 200 given away
  assert.match(by('free_orders').title_en, /^TEST Branch: 4 zero-total orders, menu value SAR 200 \(usual 0\)$/);
  assert.ok(by('loss_user'), 'one user stands out');
  assert.equal(by('loss_user').severity, 'Medium');
  assert.match(by('loss_user').title_en, /^TEST Branch: 10 of 11 cancelled, refunded and zero-total orders were on one user$/);
  assert.equal(by('discount_code', 'TEST-K1').observed.value, 300);
  assert.equal(by('discount_code', 'TEST-K1').expected.value, 50);
  assert.equal(by('discount_code', 'TEST-K1').lw_branch, null);
  assert.match(by('discount_code', 'TEST-K2').title_en, /not used in the previous 28 days$/);
  assert.equal(by('discount_code', 'TEST-K3'), undefined);
  for (const a of al) {
    assert.ok(!JSON.stringify(a).includes('TEST cashier'), 'staff names stay out of alerts');
    assert.ok(a.title_ar && a.hypotheses.length && a.facts.length && a.recommended.length);
  }
  assert.notEqual(by('discount_code', 'TEST-K1').alert_key, by('discount_code', 'TEST-K2').alert_key);
  // a normal day raises none of the three
  const quiet = A.evaluate(db, S.addDays(D, -1));
  assert.deepEqual(quiet.filter((a) => ['free_orders', 'loss_user', 'discount_code'].includes(a.rule)), []);
  // kept and listed like every other alert, the company-wide one included
  A.run(db, D, { nowIso: '2026-11-30T03:00:00Z', backtest: false });
  const listed = A.list(db, { status: 'all' });
  assert.ok(listed.alerts.some((a) => a.rule === 'discount_code' && a.lw_branch == null));
  assert.ok(listed.categories.includes('Losses'));
});
