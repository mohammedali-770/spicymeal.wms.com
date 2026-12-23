'use strict';
// Marketing: one complaints list across channels, the offer check and phone orders (from the shared LazyWait store).
const test = require('node:test');
const assert = require('node:assert/strict');
const { openDb } = require('../src/db');
const S = require('../src/services');
const LW = require('../src/lwstore');
const IG = require('../src/instagram');
const MR = require('../src/mktresults');

function setup() {
  const { db } = openDb(':memory:');
  const email = `mkt-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  db.prepare("INSERT INTO users (name, email, password_hash, role) VALUES ('TEST Marketing', ?, 'x', 'MARKETING')").run(email);
  const mkt = db.prepare('SELECT * FROM users WHERE email=?').get(email);
  const cfo = db.prepare("SELECT * FROM users WHERE role='CFO'").get();
  const branches = db.prepare('SELECT id, branch_name FROM branches WHERE active=1 ORDER BY id LIMIT 2').all();
  return { db, mkt, cfo, branches };
}

// One paid order: utc is the Riyadh time minus 3 hours; channel 'Call center' or 'In-store POS'.
function order(w, ref, branch, localTs, total, channel = 'In-store POS', discounted = false) {
  const utc = new Date(Date.parse(localTs.replace(' ', 'T') + 'Z') - 3 * 3600e3).toISOString();
  const p = LW.localParts(utc);
  w.write({ order_ref: ref, lw_branch: branch, created_utc: utc, ...p, biz_date: LW.bizDate(p.local_ts, 4), channel_group: channel, channel,
    source: channel === 'Call center' ? 'LW_CC' : 'LAZYWAITPOS', order_type_raw: 'pickup', order_type_class: 'Pickup', status: 'PAID', total_h: total, tax_n: 0,
    discount_p: discounted ? 1000000000000n : 0n, origin: 'SYNC' }, [{ method: 'CASH', amount_h: total, pay_class: 'Cash' }], undefined, new Date().toISOString());
}

test('complaints: every channel in one list, counted per branch; Instagram links stay Instagram-only', () => {
  const { db, mkt, cfo, branches: [b1, b2] } = setup();
  assert.throws(() => IG.complaintsSummary(db, cfo), /administrator or marketing/);
  IG.addComment(db, mkt, { channel: 'GOOGLE', comment_text: 'TEST cold food', topic: 'QUALITY', branch_id: b1.id, post_url: 'https://maps.app.goo.gl/TEST' });
  IG.addComment(db, mkt, { channel: 'CALL', comment_text: 'TEST nobody answered', topic: 'PHONE', branch_id: b1.id });
  IG.addComment(db, mkt, { channel: 'DELIVERY_APP', comment_text: 'TEST 90 minutes', topic: 'SLOW', branch_id: b2.id, status: 'REPLIED' });
  IG.addComment(db, mkt, { comment_text: 'TEST love it', topic: 'PRAISE', branch_id: b2.id });
  assert.throws(() => IG.addComment(db, mkt, { channel: 'INSTAGRAM', comment_text: 'x', topic: 'OTHER', post_url: 'https://maps.app.goo.gl/x' }), /instagram\.com/);
  assert.throws(() => IG.addComment(db, mkt, { channel: 'GOOGLE', comment_text: 'x', topic: 'OTHER', post_url: 'http://x' }), /https/);
  assert.throws(() => IG.addComment(db, mkt, { channel: 'FAX', comment_text: 'x', topic: 'OTHER' }), /channel/);
  const s = IG.complaintsSummary(db, mkt, {});
  assert.equal(s.total, 3);
  assert.equal(s.open, 2);
  const r1 = s.branches.find((b) => b.branch_id === b1.id);
  assert.deepEqual(r1.channels, { GOOGLE: 1, CALL: 1 });
  assert.equal(r1.open, 2);
  assert.equal(IG.listComments(db, mkt, { complaints: '1' }).comments.length, 3);
  assert.equal(IG.listComments(db, mkt, { channel: 'INSTAGRAM' }).comments.length, 1);
  assert.equal(IG.overview(db, mkt).open_complaints, 2);
});

test('offer check: before and during per branch, against the branches without the offer', () => {
  const { db, mkt, cfo } = setup();
  const now = new Date().toISOString();
  LW.touchBranch(db, 'TEST-A', 'TEST Offer', 'عرض', now);
  LW.touchBranch(db, 'TEST-B', 'TEST Other', 'أخرى', now);
  const w = LW.writer(db);
  let k = 0;
  // 3 days before (1–3 Dec): A 2 orders × 100 a day, B 2 × 100. During (4–6 Dec): A 3 × 100 (one discounted), B 2 × 110.
  for (const d of ['01', '02', '03']) { for (let i = 0; i < 2; i++) { order(w, `T${k++}`, 'TEST-A', `2026-12-${d} 13:00:00`, 10000); order(w, `T${k++}`, 'TEST-B', `2026-12-${d} 13:00:00`, 10000); } }
  for (const d of ['04', '05', '06']) {
    for (let i = 0; i < 3; i++) order(w, `T${k++}`, 'TEST-A', `2026-12-${d} 13:00:00`, 10000, 'In-store POS', i === 0);
    for (let i = 0; i < 2; i++) order(w, `T${k++}`, 'TEST-B', `2026-12-${d} 13:00:00`, 11000);
  }
  LW.rebuildDaily(db);
  assert.throws(() => MR.saveOffer(db, cfo, null, { name: 'x', start_day: '2026-12-04', end_day: '2026-12-06' }), /administrator or marketing/);
  assert.throws(() => MR.saveOffer(db, mkt, null, { name: 'x', start_day: '2026-12-06', end_day: '2026-12-04' }), /on or after/);
  assert.throws(() => MR.saveOffer(db, mkt, null, { name: 'x', start_day: '2026-12-04', end_day: '2026-12-06', lw_branches: ['NOPE'] }), /Unknown branch/);
  const o = MR.saveOffer(db, mkt, null, { name: 'TEST 3 pieces', start_day: '2026-12-04', end_day: '2026-12-06', lw_branches: ['TEST-A'] });
  const c = MR.offerCheck(db, mkt, o.id);
  assert.equal(c.days, 3);
  assert.deepEqual(c.before, { from: '2026-12-01', to: '2026-12-03' });
  assert.equal(c.during_complete, true);
  assert.equal(c.after_ready, false);
  assert.equal(c.branches.length, 1);
  const a = c.branches[0];
  assert.equal(a.lw_branch, 'TEST-A');
  assert.equal(a.before.orders_per_day, 2);
  assert.equal(a.during.orders_per_day, 3);
  assert.equal(a.sales_change, 0.5);
  assert.equal(Math.round(a.during.discounted_share * 1000), 333);
  assert.equal(Math.round(c.others.sales_change * 100), 10);
  assert.equal(Math.round(c.lift * 100), 40);
  // still running: sales are in up to 6 Dec, so 3 of its 6 days count, against 3 days before it (not 6)
  const run = MR.offerCheck(db, mkt, MR.saveOffer(db, mkt, null, { name: 'TEST running', start_day: '2026-12-04', end_day: '2026-12-09', lw_branches: ['TEST-A'] }).id);
  assert.equal(run.during_complete, false);
  assert.deepEqual([run.days, run.days_in], [6, 3]);
  assert.deepEqual([run.before, run.during], [{ from: '2026-12-01', to: '2026-12-03' }, { from: '2026-12-04', to: '2026-12-06' }]);
  assert.equal(run.branches[0].during.orders_per_day, 3);
  assert.equal(run.total.sales_change, 0.5);
  // not started: no change to show, not a fall of 100%
  const soon = MR.offerCheck(db, mkt, MR.saveOffer(db, mkt, null, { name: 'TEST soon', start_day: '2026-12-07', end_day: '2026-12-09', lw_branches: ['TEST-A'] }).id);
  assert.equal(soon.days_in, 0);
  assert.deepEqual([soon.total.sales_change, soon.others.sales_change, soon.lift, soon.branches[0].sales_change], [null, null, null, null]);
  // every branch: no comparison group
  const all = MR.saveOffer(db, mkt, null, { name: 'TEST all', start_day: '2026-12-04', end_day: '2026-12-06' });
  const ca = MR.offerCheck(db, mkt, all.id);
  assert.equal(ca.all_branches, true);
  assert.equal(ca.others, null);
  assert.equal(ca.branches.length, 2);
  assert.equal(MR.listOffers(db, mkt).offers.length, 4);
});

test('phone orders: call-centre orders by weekday and hour and by branch, with their share of sales', () => {
  const { db, mkt, cfo } = setup();
  assert.throws(() => MR.phoneOrders(db, cfo), /administrator or marketing/);
  assert.equal(MR.phoneOrders(db, mkt).last_day, null);
  const now = new Date().toISOString();
  LW.touchBranch(db, 'TEST-P', 'TEST Phone', 'هاتف', now);
  const w = LW.writer(db);
  order(w, 'P1', 'TEST-P', '2026-12-10 21:15:00', 5000, 'Call center');
  order(w, 'P2', 'TEST-P', '2026-12-10 21:40:00', 5000, 'Call center');
  order(w, 'P3', 'TEST-P', '2026-12-10 14:00:00', 10000);
  LW.rebuildDaily(db);
  const r = MR.phoneOrders(db, mkt);
  assert.equal(r.last_day, '2026-12-10');
  assert.equal(r.orders, 2);
  assert.equal(r.share, 0.5);
  assert.deepEqual(r.busiest[0], { weekday: 3, hour: 21, avg_n: 0.5 });   // a Thursday (Monday = 0), 9 PM; 2 orders over 4 weeks
  assert.equal(r.branches[0].orders, 2);
  assert.equal(r.branches[0].sales_h, 10000);
});
