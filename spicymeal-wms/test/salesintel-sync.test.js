'use strict';
// Sales Intelligence: the one LazyWait sync, against a made-up LazyWait (all data marked TEST).
const test = require('node:test');
const assert = require('node:assert/strict');
const { openDb } = require('../src/db');
const S = require('../src/lwstore');
const LW = require('../src/lwsource');
const Y = require('../src/lwsync');

const DAY = '2026-12-10';
// LazyWait answers in the shapes seen on 19 Dec 2026 (list_orders, get_order, get_sales_summary)
function fakeLazyWait() {
  const orders = [
    { order_ref: 'TEST-POS-1', order_number: 'C60', date: `${DAY}T20:59:14.876+00:00`, branch_id: 'TEST-B1', status: 'paid', fulfillment_status: 'ready', order_type: 'pickup', source: 'LAZYWAITPOS', total: 20, subtotal: 17.39, vat: 2.61, discount: 0, tip: 0, customer_name: null },
    { order_ref: 'cc1563ee-a572-4f14-acca-a69f38df8b09', order_number: 'CC109', date: `${DAY}T20:57:07.685+00:00`, branch_id: 'TEST-B1', status: 'paid', fulfillment_status: 'ready', order_type: 'delivery', source: 'LW_CC', total: 43, subtotal: 37.39, vat: 5.61, discount: 0, tip: 0, customer_name: 'TEST Customer' },
    { order_ref: 'TEST-APP-1', order_number: '#77', date: `${DAY}T22:30:00.000+00:00`, branch_id: 'TEST-B1', status: 'paid', order_type: 'delivery', source: 'DELIVERECT', total: 50, subtotal: 43.48, vat: 6.52, discount: 0, tip: 0, customer_name: 'TEST Someone' },
    { order_ref: 'TEST-VOID-1', order_number: 'A9', date: `${DAY}T12:00:00.000+00:00`, branch_id: 'TEST-B1', status: 'void', order_type: ' TEST Driver ', source: 'LAZYWAITPOS', total: 15, vat: 1.96, discount: 0 },
    { order_ref: 'TEST-UNPAID-1', order_number: 'A10', date: `${DAY}T13:00:00.000+00:00`, branch_id: 'TEST-B1', status: 'unpaid', order_type: 'pickup', source: 'LAZYWAITPOS', total: 9, vat: 1.17, discount: 0 },
    { order_ref: 'TEST-SPARE-1', order_number: 'A1', date: `${DAY}T13:00:00.000+00:00`, branch_id: 'TEST-SPARE', status: 'paid', order_type: 'pickup', source: 'LAZYWAITPOS', total: 1, vat: 0.13, discount: 0 },
  ];
  const detail = {
    'cc1563ee-a572-4f14-acca-a69f38df8b09': { customer_phone: '0551973133', cashier: 'TEST cashier', payments: [{ method: 'CASH', amount: 43, is_cash: true }],
      items: [{ menu_item_id: 'TEST-M1', name: 'Dinner', quantity: 1, unit_price: 20, total: 20, addons: [{ name: 'Kinza Cola', quantity: 1, price: 0 }], is_refunded: false, note: 'TEST free text' }] },
    'TEST-APP-1': { customer_phone: null, cashier: null, payments: [{ method: 'Online - HungerStation', amount: 50, is_cash: false }], items: [] },
    'TEST-POS-1': { cashier: 'TEST cashier', payments: [{ method: 'جهاز جيديا', amount: 20, is_cash: false }], items: [] },
  };
  const calls = [];
  const transport = {
    async call(tool, args) {
      calls.push(tool);
      if (tool === 'list_branches') return { branches: [{ branch_id: 'TEST-B1', name: 'TEST One', name_ar: 'تجربة' }, { branch_id: 'TEST-SPARE', name: '###' }] };
      if (tool === 'list_orders') {
        const mine = orders.filter((o) => o.branch_id === args.branch_id && S.localParts(o.date).cal_date >= args.from && S.localParts(o.date).cal_date <= args.to);
        const start = args.cursor ? Number(args.cursor) : 0;
        const page = mine.slice(start, start + 2);   // small pages to exercise the cursor
        return { orders: page, next_cursor: start + 2 < mine.length ? String(start + 2) : null };
      }
      if (tool === 'get_order') { const o = orders.find((x) => x.order_ref === args.order_ref); return o ? { ...o, ...(detail[o.order_ref] || { payments: [], items: [] }) } : null; }
      if (tool === 'get_sales_summary') {
        // LazyWait counts the three paid orders by calendar day; the 01:30 one (22:30 UTC) falls on the next calendar day
        return { daily: [{ date: DAY, order_count: 2, gross_sales: 63, vat: 8.22 }, { date: S.addDays(DAY, 1), order_count: 1, gross_sales: 50, vat: 6.52 }] };
      }
      if (tool === 'search_menu_items') {
        const items = [{ menu_item_id: 'TEST-M1', name: 'Dinner', names: { ar: 'عشاء', en: 'Dinner' }, category_id: 'C1', category: 'Meals', prices: [{ price_id: 'P1', size: 'Regular', price: 20 }] },
          { menu_item_id: 'TEST-M2', name: 'Sandwich', names: { ar: 'ساندويتش', en: 'Sandwich' }, category_id: 'C2', category: 'sandwich', prices: [] },
          { menu_item_id: 'TEST-M3', name: 'Wrap', names: { ar: 'راب', en: 'Wrap' }, category_id: 'C2', category: 'sandwich', prices: [] }];
        if (args.category_id) return { items: items.filter((i) => i.category_id === args.category_id), has_more: false };
        return { items: items.slice(0, 2), has_more: true };   // first page does not cover the menu
      }
      throw new Error(`unexpected ${tool}`);
    },
  };
  return { source: LW.readOnly(transport), calls };
}

test('sync: list pass, then night detail pass, then the day check against LazyWait', async () => {
  const { db } = openDb(':memory:');
  db.prepare("INSERT INTO lw_branches (lw_id, name_en, ignored, seen_at) VALUES ('TEST-SPARE','###',1,'2026-12-01')").run();
  const { source, calls } = fakeLazyWait();
  const nowMs = Date.parse('2026-12-12T03:00:00Z');
  const l = await Y.listPass(db, source, DAY, S.addDays(DAY, 1), { kind: 'BACKFILL', nowMs });
  assert.equal(l.failed.length, 0);
  assert.equal(l.orders, 5);                                         // the spare licence is ignored
  const o = (ref) => db.prepare('SELECT * FROM lw_orders WHERE order_ref = ?').get(ref);
  assert.equal(o('TEST-SPARE-1'), undefined);
  assert.equal(o('cc1563ee-a572-4f14-acca-a69f38df8b09').channel, 'Call center');
  assert.equal(o('cc1563ee-a572-4f14-acca-a69f38df8b09').has_customer_name, 1);
  assert.equal(o('TEST-APP-1').channel, 'Deliverect (unidentified)');   // the app is only known from the payment label
  assert.equal(o('TEST-APP-1').biz_date, DAY);                        // 01:30 next calendar day → same business day at 04:00
  assert.equal(o('TEST-APP-1').cal_date, S.addDays(DAY, 1));
  assert.equal(o('TEST-VOID-1').status, 'CANCELLED');
  assert.equal(o('TEST-VOID-1').order_type_raw, ' TEST Driver ');
  assert.equal(o('TEST-UNPAID-1').status, 'UNPAID');
  // no customer names or phones anywhere in the store
  const dump = JSON.stringify(db.prepare('SELECT * FROM lw_orders').all());
  assert.ok(!dump.includes('TEST Customer') && !dump.includes('TEST Someone'));

  const phones = [];
  Y.onPhone((_db, ref, phone) => phones.push([ref, phone]));
  const d = await Y.detailPass(db, source, { detailFrom: DAY, nowMs, secret: 'TEST-secret', limit: 100 });
  Y.phoneHooks.length = 0;
  assert.equal(d.details, 5);
  assert.equal(d.remaining, 0);
  const cc = o('cc1563ee-a572-4f14-acca-a69f38df8b09');
  assert.equal(cc.customer_key, S.customerKey('551973133', 'TEST-secret'));
  assert.equal(cc.cashier, 'TEST cashier');
  assert.equal(cc.staff_present, 1);
  assert.ok(cc.detail_at);
  assert.deepEqual(phones.find((p) => p[0] === cc.order_ref), [cc.order_ref, '0551973133']);   // handed to the hook, not stored
  assert.ok(!JSON.stringify(db.prepare('SELECT * FROM lw_orders').all()).includes('551973133'));
  const item = db.prepare('SELECT * FROM lw_order_items WHERE order_ref = ?').get(cc.order_ref);
  assert.equal(item.total_n, 20e9);
  assert.equal(item.quantity_m, 1000);
  assert.ok(!JSON.stringify(item).includes('TEST free text'));     // item notes are not kept
  assert.equal(o('TEST-APP-1').channel, 'HungerStation');
  assert.equal(db.prepare("SELECT pay_class FROM lw_order_payments WHERE order_ref='TEST-APP-1'").get().pay_class, 'Online');
  assert.equal(db.prepare("SELECT pay_class FROM lw_order_payments WHERE order_ref='TEST-POS-1'").get().pay_class, 'Card / terminal');
  // a later list pass keeps what the detail pass learned
  await Y.listPass(db, source, DAY, S.addDays(DAY, 1), { nowMs });
  assert.equal(o('TEST-APP-1').channel, 'HungerStation');
  assert.equal(o('cc1563ee-a572-4f14-acca-a69f38df8b09').customer_key, cc.customer_key);
  assert.equal(db.prepare("SELECT count(*) n FROM lw_order_payments WHERE order_ref='TEST-APP-1'").get().n, 1);

  const day = db.prepare("SELECT * FROM si_daily WHERE lw_branch='TEST-B1' AND biz_date=?").get(DAY);
  assert.equal(day.paid_n, 3);
  assert.equal(day.gross_h, 11300);
  assert.equal(day.cancel_n, 1);
  assert.equal(day.apps_h, 5000);
  assert.equal(day.cc_h, 4300);
  assert.equal(day.pay_online_h, 5000);

  const r = await Y.reconcile(db, source, DAY, S.addDays(DAY, 1), { nowMs });
  assert.equal(r.checked, 2);
  assert.deepEqual(r.mismatched, []);
  assert.equal(db.prepare('SELECT min(ok) m FROM lw_reconcile').get().m, 1);

  const mn = await Y.syncMenu(db, source, { nowMs });
  assert.deepEqual(mn, { items: 3, incomplete: false });
  assert.equal(db.prepare("SELECT name_en FROM lw_menu_items WHERE menu_item_id='TEST-M1'").get().name_en, 'Dinner');
  assert.equal(db.prepare("SELECT name_ar FROM lw_menu_items WHERE menu_item_id='TEST-M3'").get().name_ar, 'راب');
  for (const t of calls) assert.ok(LW.ALLOWED.includes(t), t);
});

test('sync: archive orders keep their verified figures; only their gaps are added', async () => {
  const { db } = openDb(':memory:');
  const now = new Date().toISOString();
  const p = S.localParts(`${DAY}T20:59:14.876Z`);
  S.writer(db).write({ order_ref: 'TEST-POS-1', lw_branch: 'TEST-B1', created_utc: `${DAY}T20:59:14.876Z`, ...p, biz_date: DAY, channel_group: 'In-store POS', channel: 'In-store POS',
    order_type_raw: 'pickup', order_type_class: 'Pickup', status: 'PAID', total_h: 2000, tax_n: 2608700000, discount_p: 0n, cashier: 'TEST archive cashier', origin: 'ARCHIVE' },
  [{ method: 'جهاز جيديا', amount_h: 2000, pay_class: 'Card / terminal' }], undefined, now);
  const { source } = fakeLazyWait();
  const l = await Y.listPass(db, source, DAY, DAY, { nowMs: Date.parse('2026-12-12T03:00:00Z') });
  assert.equal(l.kept_archive, 1);
  const o = db.prepare("SELECT * FROM lw_orders WHERE order_ref='TEST-POS-1'").get();
  assert.equal(o.origin, 'ARCHIVE');
  assert.equal(o.tax_n, 2608700000);
  assert.ok(db.prepare("SELECT 1 FROM lw_orders WHERE order_ref='cc1563ee-a572-4f14-acca-a69f38df8b09' AND origin='SYNC'").get());
});

test('sync: a tool that changes LazyWait data can never be called', async () => {
  const asked = [];
  const src = LW.readOnly({ call: async (t) => { asked.push(t); return {}; } });
  await assert.rejects(() => src.call('update_menu_item_price', {}), /read-only list/);
  await assert.rejects(() => src.call('create_order', {}), /read-only list/);
  assert.deepEqual(asked, []);
  for (const t of LW.ALLOWED) assert.match(t, /^(get|list|search)_/);
});

test('sync scheduler: the hourly pass first, then the backfill, then the night pass after 05:30 Riyadh, one piece per call', async () => {
  const { db } = openDb(':memory:');
  const { source } = fakeLazyWait();
  let after = 0;
  const tick = Y.scheduler(db, source, { env: { SI_SYNC_FROM: '2026-12-01' }, log: { error() {} }, afterNight: () => { after++; } });
  let t = Date.parse('2026-12-12T00:10:00Z');                         // 03:10 Riyadh
  for (let i = 0; i < 4; i++) { await tick(t); t += 60e3; }            // hourly, backfill 1-7 Dec, backfill 8-10 Dec, nothing
  const kinds = db.prepare('SELECT kind, date_from, date_to, status FROM lw_sync_runs ORDER BY id').all();
  assert.deepEqual(kinds.map((k) => k.kind), ['HOURLY', 'BACKFILL', 'BACKFILL']);
  assert.equal(kinds[2].date_to, '2026-12-10');
  assert.ok(kinds.every((k) => k.status === 'OK'));
  t = Date.parse('2026-12-12T02:35:00Z');                             // 05:35 Riyadh
  await tick(t);                                                       // the hourly pass of 05:00
  await tick(t + 60e3);                                                // the night detail pass
  assert.ok(db.prepare("SELECT 1 FROM lw_sync_runs WHERE kind='NIGHT' AND status='OK'").get());
  await tick(t + 120e3);                                               // the day check (the made-up LazyWait gives every branch the same totals, so the spare branch differs)
  assert.ok(db.prepare('SELECT 1 FROM lw_reconcile').get());
  assert.equal(after, 0);
  await tick(t + 180e3);                                               // the days that differ are listed again
  assert.ok(db.prepare("SELECT 1 FROM lw_sync_runs WHERE kind='MANUAL' AND status='OK'").get());
  assert.equal(after, 0);
  await tick(t + 240e3);                                               // the menu and the alerts
  assert.equal(after, 1);
  assert.equal(await tick(t + 300e3), null);                          // nothing more
});

test('sync: a pass stops at its deadline and the next call goes on from where it stopped (Vercel: 60 s a call)', async () => {
  const whole = openDb(':memory:').db, cut = openDb(':memory:').db;
  const { source } = fakeLazyWait();
  const nowMs = Date.parse('2026-12-12T03:00:00Z');
  await Y.listPass(whole, source, DAY, S.addDays(DAY, 1), { kind: 'BACKFILL', nowMs });
  // the deadline has already passed: one branch-day is read (every call moves on), the run is kept with where to go on
  const r1 = await Y.listPass(cut, source, DAY, S.addDays(DAY, 1), { kind: 'BACKFILL', nowMs, deadline: 0 });
  assert.equal(r1.stopped, true);
  let run = cut.prepare('SELECT * FROM lw_sync_runs WHERE id = ?').get(r1.run);
  assert.equal(run.status, 'RUNNING');
  assert.equal(run.heartbeat_at, null, 'paused on purpose: free to go on at once');
  // one branch-day per call (the deadline passes during each one), until done
  let calls = 0, r = r1;
  while (r.stopped && calls < 20) { calls++; r = await Y.listPass(cut, source, null, null, { runId: r1.run, deadline: 0 }); }
  run = cut.prepare('SELECT * FROM lw_sync_runs WHERE id = ?').get(r1.run);
  assert.equal(run.status, 'OK');
  assert.equal(run.resume, null);
  assert.ok(calls > 1);
  const q = 'SELECT order_ref, status, total_h, last_listed_at FROM lw_orders ORDER BY order_ref';
  assert.deepEqual(cut.prepare(q).all(), whole.prepare(q).all(), 'the same orders as one uninterrupted pass, listed at the run start');
  const d = 'SELECT lw_branch, biz_date, rows_n, paid_n, gross_h, vat_n FROM si_daily ORDER BY 1, 2';
  assert.deepEqual(cut.prepare(d).all(), whole.prepare(d).all(), 'the daily figures are rebuilt for every day touched');
});

test('sync scheduler: a run cut off without a goodbye (heartbeat gone quiet) is continued, a fresh one is left alone', async () => {
  const { db } = openDb(':memory:');
  const { source } = fakeLazyWait();
  const nowMs = Date.parse('2026-12-12T00:10:00Z');
  const tick = Y.scheduler(db, source, { env: { SI_SYNC_FROM: '2026-12-10' }, log: { error() {} } });
  // a run left RUNNING by a call that was killed, as on the first day live (no resume kept)
  db.prepare("INSERT INTO lw_sync_runs (kind, started_at, status, date_from, date_to, heartbeat_at) VALUES ('BACKFILL', ?, 'RUNNING', ?, ?, ?)")
    .run(new Date(Date.now() - 60e3).toISOString(), DAY, DAY, new Date(Date.now() - 5e3).toISOString());
  const id = db.prepare('SELECT max(id) id FROM lw_sync_runs').get().id;
  await tick(nowMs);                                                   // still alive: the hourly pass runs instead
  assert.equal(db.prepare('SELECT status FROM lw_sync_runs WHERE id = ?').get(id).status, 'RUNNING');
  db.prepare('UPDATE lw_sync_runs SET heartbeat_at = ? WHERE id = ?').run(new Date(Date.now() - Y.STALE_MS - 1e3).toISOString(), id);
  await tick(nowMs + 60e3);
  assert.equal(db.prepare('SELECT status FROM lw_sync_runs WHERE id = ?').get(id).status, 'OK');
  assert.equal(db.prepare("SELECT count(*) n FROM lw_sync_runs WHERE kind='BACKFILL'").get().n, 1, 'no second backfill while one is open');
});

test('sync: the night pass is continued across calls and stops at the nightly limit', async () => {
  const { db } = openDb(':memory:');
  const { source } = fakeLazyWait();
  const nowMs = Date.parse('2026-12-12T03:00:00Z');
  await Y.listPass(db, source, DAY, S.addDays(DAY, 1), { kind: 'BACKFILL', nowMs });
  const todo = db.prepare("SELECT count(*) n FROM lw_orders WHERE detail_at IS NULL AND cal_date >= ?").get(DAY).n;
  assert.ok(todo >= 2);
  const r1 = await Y.detailPass(db, source, { detailFrom: DAY, nowMs, secret: 'TEST-secret', deadline: 0 });
  assert.equal(r1.stopped, true);
  assert.equal(r1.details, 1);                                         // one order per call at least
  const r2 = await Y.detailPass(db, source, { detailFrom: DAY, nowMs, secret: 'TEST-secret', runId: r1.run, limit: 1 });
  assert.equal(r2.details, 1);                                         // the night's limit (1) was reached by the first call
  assert.equal(db.prepare('SELECT status FROM lw_sync_runs WHERE id = ?').get(r1.run).status, 'OK');
});

test('sync: an order the night pass cannot read is not tried again when the pass goes on, so the others are reached', async () => {
  const { db } = openDb(':memory:');
  const { source } = fakeLazyWait();
  const nowMs = Date.parse('2026-12-12T03:00:00Z');
  await Y.listPass(db, source, DAY, S.addDays(DAY, 1), { kind: 'BACKFILL', nowMs, urgent: false });
  const todo = db.prepare("SELECT count(*) n FROM lw_orders WHERE detail_at IS NULL AND cal_date >= ? AND cal_date < '2026-12-12'").get(DAY).n;
  assert.ok(todo >= 2);
  let bad = null;
  const asked = [];
  const flaky = LW.readOnly({ call: async (t, a) => {
    if (t === 'get_order') { asked.push(a.order_ref); bad ||= a.order_ref; if (a.order_ref === bad) throw new Error('TEST unreadable'); }
    return source.call(t, a);
  } });
  const opts = { detailFrom: DAY, nowMs, secret: 'TEST-secret', sleep: async () => {} };
  const r1 = await Y.detailPass(db, flaky, { ...opts, deadline: 0 });
  assert.equal(r1.stopped, true);
  assert.equal(r1.details, 0);                                         // the first order failed (after its retries)
  const badAsks = asked.filter((x) => x === bad).length;
  let r = r1, calls = 0;
  while (r.stopped && calls < 20) { calls++; r = await Y.detailPass(db, flaky, { ...opts, runId: r1.run, deadline: 0 }); }
  assert.equal(asked.filter((x) => x === bad).length, badAsks, 'the unreadable order is not asked for again');
  assert.equal(r.details, todo - 1);                                   // every other order was read
  assert.equal(db.prepare('SELECT status FROM lw_sync_runs WHERE id = ?').get(r1.run).status, 'PARTIAL');
});

test('sync: the same-day detail cap counts the whole hourly run, continuations included', async () => {
  for (const [before, expected] of [[Y.MAX_URGENT_DETAIL, 0], [Y.MAX_URGENT_DETAIL - 1, 1]]) {
    const { db } = openDb(':memory:');
    const { source, calls } = fakeLazyWait();
    const nowMs = Date.parse('2026-12-11T10:00:00Z');
    await Y.listPass(db, source, DAY, S.addDays(DAY, 1), { kind: 'HOURLY', nowMs, urgent: false });
    // an hourly run that stopped in its detail step after `before` detail reads (or failed reads) in earlier calls
    const st = { phase: 'detail', day: S.addDays(DAY, 2), done: [], counts: { orders: 0, requests: 0, kept_archive: 0, details: before - 1 },
      failed: [], failedBranches: [], touched: [], tried: ['TEST-GONE'] };
    db.prepare("INSERT INTO lw_sync_runs (kind, started_at, status, date_from, date_to, resume) VALUES ('HOURLY', ?, 'RUNNING', ?, ?, ?)")
      .run(new Date(nowMs).toISOString(), DAY, S.addDays(DAY, 1), JSON.stringify(st));
    const id = db.prepare('SELECT max(id) id FROM lw_sync_runs').get().id;
    const n = calls.filter((t) => t === 'get_order').length;
    await Y.listPass(db, source, null, null, { runId: id });
    assert.equal(calls.filter((t) => t === 'get_order').length - n, expected);
    assert.equal(Boolean(db.prepare("SELECT detail_at FROM lw_orders WHERE order_ref='TEST-APP-1'").get().detail_at), expected === 1);
  }
});

test('sync: the hourly pass reads generic deliveries in detail the same day (Delivery drivers needs payments and staff yes/no)', async () => {
  const { db } = openDb(':memory:');
  const { source, calls } = fakeLazyWait();
  const r = await Y.listPass(db, source, DAY, S.addDays(DAY, 1), { kind: 'HOURLY', nowMs: Date.parse('2026-12-11T10:00:00Z') });
  assert.equal(r.details, 1);                                         // only the DELIVERECT "delivery"; LW_CC and POS orders wait for the night
  assert.equal(calls.filter((t) => t === 'get_order').length, 1);
  const o = db.prepare("SELECT * FROM lw_orders WHERE order_ref='TEST-APP-1'").get();
  assert.ok(o.detail_at);
  assert.equal(o.staff_present, 0);
  assert.equal(o.channel, 'HungerStation');
  assert.equal(db.prepare("SELECT detail_at FROM lw_orders WHERE order_ref='cc1563ee-a572-4f14-acca-a69f38df8b09'").get().detail_at, null);
});

test('sync: a branch-day that fails is recorded by branch; listed orders carry the time they were last listed', async () => {
  const { db } = openDb(':memory:');
  const { source } = fakeLazyWait();
  const flaky = LW.readOnly({ call: async (t, a) => { if (t === 'list_orders' && a.branch_id === 'TEST-B1' && a.from === S.addDays(DAY, 1)) throw new Error('TEST down'); return source.call(t, a); } });
  const r = await Y.listPass(db, flaky, DAY, S.addDays(DAY, 1), { kind: 'BACKFILL', nowMs: Date.parse('2026-12-12T03:00:00Z'), sleep: async () => {} });
  const run = db.prepare('SELECT status, failed_branches FROM lw_sync_runs WHERE id = ?').get(r.run);
  assert.equal(run.status, 'PARTIAL');
  assert.deepEqual(JSON.parse(run.failed_branches), [{ lw_branch: 'TEST-B1', day: S.addDays(DAY, 1) }]);
  assert.equal(db.prepare("SELECT last_listed_at FROM lw_orders WHERE order_ref='TEST-POS-1'").get().last_listed_at, '2026-12-12T03:00:00.000Z');
});

test('sync scheduler: a branch-day that stopped matching LazyWait (a refund recorded days later) is listed again after the night check', async () => {
  const { db } = openDb(':memory:');
  const { source } = fakeLazyWait();
  // LazyWait's totals for 10 Dec no longer agree with what the list pass stored
  const src = Object.freeze({ ...source, salesSummary: async (from, to, branchId) => ({ daily: [{ date: DAY, order_count: 1, gross_sales: 20, vat: 2.61 }] }) });
  const tick = Y.scheduler(db, src, { env: { SI_SYNC_FROM: '2026-12-10' }, log: { error() {} } });
  let t = Date.parse('2026-12-12T00:10:00Z');
  for (let i = 0; i < 3; i++) { await tick(t); t += 60e3; }            // hourly, backfill (10 Dec), nothing
  t = Date.parse('2026-12-12T02:35:00Z');
  await tick(t);                                                       // the hourly pass of 05:00
  await tick(t + 60e3);                                                // the night detail pass
  const r = await tick(t + 120e3);                                     // the day check: 10 Dec differs
  assert.ok(r.mismatched.some((m) => m.cal_date === DAY));
  const again = await tick(t + 180e3);                                 // the mismatched days are listed again
  assert.equal(db.prepare("SELECT kind, date_from, date_to, status FROM lw_sync_runs WHERE id=?").get(again.run).kind, 'MANUAL');
  const run = db.prepare('SELECT date_from, date_to, status FROM lw_sync_runs WHERE id=?').get(again.run);
  assert.equal(run.date_from, DAY);
  assert.ok(run.date_to >= DAY && run.date_to <= '2026-12-11', 'only the days that differed, never the whole history');
  assert.equal(run.status, 'OK');
  assert.equal((await tick(t + 240e3)).night_done, true, 'then the menu, as before');
  assert.equal(await tick(t + 300e3), null);
});
