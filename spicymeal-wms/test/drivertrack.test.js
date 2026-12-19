'use strict';
// Delivery drivers (LazyWait): storage, snapshots, gaps, hourly maths, privacy, read-only. Brief section 8, tests 5 to 9.
// Synthetic data only (branch ids start with TEST-, names are made up).
const test = require('node:test');
const assert = require('node:assert/strict');
const { openDb } = require('../src/db');
const DT = require('../src/drivertrack');
const LW = require('../src/lwsource');
const R = require('../src/dtrules');

const D = '2026-11-05';
const A = 'TEST-BR-A', B = 'TEST-BR-B';
function setup() {
  const { db } = openDb(':memory:');
  const cfo = db.prepare("SELECT * FROM users WHERE email='cfo'").get();
  const acc = db.prepare("SELECT * FROM users WHERE email='accounts'").get();
  return { db, cfo, acc };
}
// Riyadh local time "HH:MM" on day D (or the next day for 00:xx / 01:xx) as UTC ISO.
const at = (hm, day = D) => { const [h, m] = hm.split(':').map(Number); return new Date(R.dayStart(day) + (h * 60 + m) * 60e3).toISOString(); };
let refN = 0;
const ord = (branch, hm, type, status = 'paid', extra = {}) => ({ order_ref: `TESTREF${++refN}`, order_number: `T${refN}`, date: at(hm), branch_id: branch,
  status, fulfillment_status: 'confirmed', order_type: type, source: 'LAZYWAITPOS', total: 40, subtotal: 34.78, vat: 5.22, discount: 0, tip: 0, ...extra });
const retrieval = (slot, retrievedHm, orders, { failed = [], trigger = 'schedule', day = D } = {}) => {
  const h = Number(slot.slice(0, 2));
  const retrieved = new Date(R.slotAt(day, slot) + (retrievedHm ?? 2) * 60e3).toISOString();
  void h;
  return { op_date: day, slot, trigger, started_at: retrieved, retrieved_at: retrieved, requests: 3, expected_branches: [A, B],
    branches: [A, B].map((id) => (failed.includes(id) ? { id, ok: false, error: 'timeout' } : { id, name_en: id, ok: true, orders: orders.filter((o) => o.branch_id === id) })) };
};

test('Read-only: the LazyWait source refuses any tool that is not on the allow-list', async () => {
  const calls = [];
  const src = LW.readOnly({ call: async (tool, args) => { calls.push(tool); return { tool, args }; } });
  for (const t of LW.ALLOWED) assert.equal((await src.call(t, {})).tool, t);
  for (const t of ['update_menu_item_price', 'create_discount', 'snooze_item', 'list_ordersX', '', null, undefined, 'LIST_ORDERS']) {
    await assert.rejects(src.call(t, {}), LW.RefusedTool, String(t));
  }
  assert.deepEqual(calls, LW.ALLOWED);                 // nothing refused ever reached the transport
  await assert.rejects(LW.withRetry(() => src.call('change_price'), { sleep: async () => {} }), LW.RefusedTool);
  let n = 0;
  assert.equal(await LW.withRetry(async () => { if (++n < 3) throw new Error('LazyWait could not read this data right now'); return 'ok'; }, { sleep: async () => {} }), 'ok');
});

test('No personal data: customer name, phone and cashier are never stored or logged', () => {
  const { db, cfo } = setup();
  const SECRET = ['SYNTH CUSTOMER NAME', '0559998877', 'SYNTH CASHIER NAME', 'SYNTH NOTE TEXT', 'SYNTH STREET 1'];
  const o = ord(A, '12:30', 'delivery', 'paid', { source: 'LWAPI', customer_name: SECRET[0], customer_phone: SECRET[1], cashier: SECRET[2], notes: SECRET[3], address: SECRET[4],
    payments: [{ method: 'CASH', amount: 40, is_cash: true }] });
  const logs = [];
  const orig = [console.log, console.error, console.warn];
  console.log = console.error = console.warn = (...a) => logs.push(a.join(' '));
  try { DT.importFile(db, cfo, { format: DT.FORMAT, retrievals: [retrieval('13:00', 2, [o])] }); } finally { [console.log, console.error, console.warn] = orig; }
  // schema: no customer or staff columns
  for (const t of db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name LIKE 'dt_%'").all()) {
    for (const c of db.prepare(`PRAGMA table_info(${t.name})`).all()) assert.doesNotMatch(c.name, /customer|phone|cashier|address|note|staff_name|user_name/i, `${t.name}.${c.name}`);
  }
  // data: nothing anywhere in the database or the logs
  const dump = [];
  for (const t of db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all()) dump.push(JSON.stringify(db.prepare(`SELECT * FROM "${t.name}"`).all()));
  const all = dump.join('\n') + logs.join('\n');
  for (const s of SECRET) assert.ok(!all.includes(s), s);
  const row = db.prepare('SELECT staff_present, class FROM dt_orders').get();
  assert.deepEqual({ ...row }, { staff_present: 1, class: 'UNK' });    // only "staff present: yes" is kept
});

test('Append-only: snapshots, their rows, runs, events, reconciliations and the audit cannot be changed or deleted', () => {
  const { db, cfo } = setup();
  DT.importFile(db, cfo, { format: DT.FORMAT, retrievals: [retrieval('13:00', 2, [ord(A, '12:00', 'محمد علي')])] });
  db.prepare("INSERT INTO dt_recon (op_date, against, ok, detail, checked_at) VALUES (?, 'legacy', 1, '[]', ?)").run(D, D);
  db.prepare("INSERT INTO dt_audit (at, what) VALUES (?, 'TEST')").run(D);
  for (const t of ['dt_snapshots', 'dt_snap_branch', 'dt_snap_driver', 'dt_runs', 'dt_order_events', 'dt_recon', 'dt_audit']) {
    assert.ok(db.prepare(`SELECT COUNT(*) n FROM ${t}`).get().n > 0, t);
    assert.throws(() => db.prepare(`DELETE FROM ${t}`).run(), /append-only/, t);
    const col = db.prepare(`PRAGMA table_info(${t})`).all().find((c) => !c.pk).name;
    assert.throws(() => db.prepare(`UPDATE ${t} SET ${col}=${col}`).run(), /append-only/, t);
  }
  // rows cannot be slipped into an older snapshot later
  DT.ingest(db, cfo, retrieval('14:00', 2, [ord(A, '12:00', 'محمد علي')]));
  const first = db.prepare('SELECT MIN(id) id FROM dt_snapshots').get().id;
  assert.throws(() => db.prepare("INSERT INTO dt_snap_driver (snapshot_id, lw_branch, driver, p, o, v, r) VALUES (?, ?, 'X', 9, 0, 0, 0)").run(first, A), /append-only/);
});

test('Gaps: a missing slot shows as missing, a later run rebuilds it as recovered; a failed branch makes the snapshot partial', () => {
  const { db, cfo } = setup();
  const orders = [ord(A, '12:10', 'محمد علي'), ord(B, '12:20', 'جماهير'), ord(A, '13:30', 'محمد علي'), ord(B, '14:40', 'جماهير', 'unpaid')];
  DT.ingest(db, cfo, retrieval('13:00', 2, orders.filter((o) => o.date <= at('13:02'))));
  let d = DT.day(db, cfo, { date: D });
  assert.equal(d.slots[0].state, 'live');
  assert.equal(d.slots[1].state, 'missing');
  // 14:00 never ran; 15:00 runs with branch B failing
  DT.ingest(db, cfo, retrieval('15:00', 5, orders, { failed: [B] }));
  d = DT.day(db, cfo, { date: D });
  assert.deepEqual(d.slots.slice(0, 3).map((s) => [s.state, s.status]), [['live', 'success'], ['recovered', 'partial'], ['live', 'partial']]);
  assert.deepEqual(d.slots[2].branches_failed, [B]);
  assert.equal(d.slots[3].state, 'missing');
  // the failed branch is not zero-filled: it is simply absent from the partial snapshot's branches
  assert.deepEqual(d.branches.map((b) => b.lw_branch), [A]);
  // a later complete run repairs the partial 14:00 and 15:00 with recovered success snapshots; the old ones stay
  DT.ingest(db, cfo, retrieval('16:00', 3, orders));
  d = DT.day(db, cfo, { date: D });
  assert.deepEqual(d.slots.slice(0, 4).map((s) => [s.state, s.status]), [['live', 'success'], ['recovered', 'success'], ['recovered', 'success'], ['live', 'success']]);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM dt_snapshots WHERE slot='15:00'").get().n, 2);
  // the 14:00 rebuild uses creation times: only orders made by 14:00
  assert.equal(d.slots[1].total.assigned, 3);
  assert.equal(d.slots[3].total.assigned, 4);
  // a run whose branches all fail writes a failed run record and nothing else
  const before = db.prepare('SELECT COUNT(*) n FROM dt_snapshots').get().n;
  const r = DT.ingest(db, cfo, retrieval('17:00', 2, orders, { failed: [A, B] }));
  assert.equal(r.outcome, 'failed');
  assert.equal(db.prepare('SELECT COUNT(*) n FROM dt_snapshots').get().n, before);
  assert.equal(db.prepare("SELECT outcome FROM dt_runs ORDER BY id DESC LIMIT 1").get().outcome, 'failed');
});

test('Hourly maths: new per hour is a difference of canonical snapshots; the day total is the latest snapshot, never a sum', () => {
  const { db, cfo } = setup();
  const o1 = ord(A, '12:00', 'محمد علي'), o2 = ord(A, '13:20', 'محمد علي'), o3 = ord(B, '13:40', 'جماهير', 'unpaid'), o4 = ord(B, '14:30', 'جماهير');
  DT.ingest(db, cfo, retrieval('13:00', 1, [o1]));
  DT.ingest(db, cfo, retrieval('14:00', 1, [o1, o2, o3]));
  // by 15:00, o1 was voided (a real negative) and o3 got paid
  DT.ingest(db, cfo, retrieval('15:00', 1, [{ ...o1, status: 'void' }, o2, { ...o3, status: 'paid' }, o4]));
  const d = DT.day(db, cfo, { date: D });
  assert.deepEqual(d.slots.slice(0, 3).map((s) => s.total.assigned), [1, 3, 3]);
  assert.deepEqual(d.slots.slice(1, 3).map((s) => s.new.assigned), [2, 0]);      // +2, then +1 new and -1 void
  assert.equal(d.slots[2].new.paid, 1);
  assert.equal(d.total.assigned, 3);                                              // not 1 + 3 + 3
  assert.equal(d.total.void, 1);
  // events: o1 status change, o3 status change
  assert.equal(db.prepare("SELECT COUNT(*) n FROM dt_order_events WHERE kind='status'").get().n, 2);
  // a run retried for the same slot is a second snapshot (_r2) and the canonical chooser picks one
  DT.ingest(db, cfo, retrieval('15:00', 30, [{ ...o1, status: 'void' }, o2, { ...o3, status: 'paid' }, o4]));
  assert.deepEqual(db.prepare("SELECT snap_key, kind FROM dt_snapshots WHERE slot='15:00' ORDER BY id").all().map((x) => [x.snap_key, x.kind]),
    [[`${D}/1500`, 'live'], [`${D}/1500_r2`, 'late']]);
  assert.equal(DT.canonicalBySlot(db, D)['15:00'].kind, 'live');
});

test('Late arrivals, reassignment, class change, gone', () => {
  const { db, cfo } = setup();
  const o1 = ord(A, '12:00', 'محمد علي'), o2 = ord(A, '12:30', 'pickup');
  DT.ingest(db, cfo, retrieval('13:00', 1, [o1]));
  DT.ingest(db, cfo, retrieval('14:00', 1, [{ ...o1, order_type: 'محمد العلي' }, { ...o2, order_type: 'delivery' }]));
  const kinds = db.prepare('SELECT kind FROM dt_order_events ORDER BY id').all().map((x) => x.kind);
  assert.deepEqual(kinds, ['new', 'reassigned', 'late']);
  DT.ingest(db, cfo, retrieval('15:00', 1, [{ ...o1, order_type: 'pickup' }]));
  const k2 = db.prepare('SELECT kind FROM dt_order_events ORDER BY id').all().map((x) => x.kind);
  assert.deepEqual(k2.slice(3).sort(), ['class', 'gone', 'reassigned']);
  // exact names: the reassignment is between two different drivers, never merged
  const reg = DT.registry(db, cfo);
  assert.equal(reg.length, 0);   // o1 is now a pickup; no driver has orders
});

test('Final snapshot, 01:00 next-day slot, orders after the cutoff are counted but never mixed in', () => {
  const { db, cfo } = setup();
  const late = { ...ord(A, '23:50', 'محمد علي') };
  const nextDay = { ...ord(A, '00:00', 'محمد علي'), date: at('00:30', R.addDays(D, 1)) };
  const r = DT.ingest(db, cfo, retrieval('01:00', 5, [ord(A, '12:00', 'محمد علي'), late, nextDay], { trigger: 'history' }));
  assert.equal(r.snapshots.length, 13);                     // 01:00 plus the 12 earlier slots, all recovered
  const d = DT.day(db, cfo, { date: D });
  assert.ok(d.complete);
  assert.equal(d.as_of.slot, '01:00');
  assert.equal(d.total.assigned, 2);                       // the next day's order is not in this day
  assert.equal(d.slots[10].total.assigned, 1);             // 23:00: the 23:50 order is not yet in
  assert.ok(d.slots.every((s) => s.state === 'recovered'));
});

test('Range report: per branch, per exact driver, incomplete days labelled and left out of averages; access', () => {
  const { db, cfo, acc } = setup();
  const D2 = R.addDays(D, 1);
  DT.ingest(db, cfo, retrieval('01:00', 5, [ord(A, '12:00', 'محمد علي'), ord(A, '13:00', 'محمد علي 1'), ord(B, '13:00', 'محمد علي')], { trigger: 'history' }));
  const o = ord(A, '12:00', 'محمد علي'); o.date = new Date(R.dayStart(D2) + 12 * 3600e3).toISOString();
  DT.ingest(db, cfo, retrieval('15:00', 5, [o], { day: D2, trigger: 'history' }));
  const r = DT.range(db, cfo, { from: D, to: R.addDays(D, 2) });
  assert.deepEqual(r.days.map((d) => d.state), ['complete', 'incomplete', 'missing']);
  assert.equal(r.total.assigned, 4);
  assert.equal(r.average_per_complete_day.assigned, 3);
  const drv = Object.fromEntries(r.drivers.map((x) => [`${x.lw_branch}|${x.driver}`, x]));
  assert.equal(drv[`${A}|محمد علي`].assigned, 2);
  assert.equal(drv[`${A}|محمد علي`].days_active, 2);
  assert.equal(drv[`${A}|محمد علي 1`].assigned, 1);
  assert.equal(drv[`${B}|محمد علي`].assigned, 1);           // same name at another branch: another driver
  assert.equal(r.drivers.length, 3);
  const only = DT.range(db, cfo, { from: D, to: D, driver: 'محمد علي' });
  assert.equal(only.drivers.length, 2);                    // exact match only: not "محمد علي 1"
  assert.throws(() => DT.range(db, acc, {}), /CFO/);
  assert.throws(() => DT.day(db, acc, {}), /CFO/);
});

test('Reconciliation against channel sales records differences without stopping', () => {
  const { db, cfo } = setup();
  const r = retrieval('01:00', 5, [ord(A, '12:00', 'محمد علي'), ord(A, '12:10', 'محمد علي', 'void'), ord(B, '12:00', 'pickup')], { trigger: 'history' });
  r.channel_sales = {
    [A]: { by_order_type: [{ order_type: 'محمد علي', orders: 1, voids: 1, refunds: 0 }] },
    [B]: { by_order_type: [{ order_type: 'pickup', orders: 2, voids: 0, refunds: 0 }] },
  };
  const out = DT.ingest(db, cfo, r);
  assert.deepEqual(out.reconciliation.map((x) => [x.lw_branch, x.ok]), [[A, true], [B, false]]);
  const q = DT.quality(db, cfo, { from: D, to: D });
  assert.equal(q.reconciliation.length, 2);
  assert.deepEqual(q.reconciliation.find((x) => x.lw_branch === B).detail[0].lazywait.P, 2);
});

test('5 Nov 2026 (brief 8.2): the 29 exact names LazyWait reported that day all classify as drivers and add up to 674 paid', () => {
  // Per-name paid counts as get_channel_sales returned them for 2026-11-05 (checked 19 Dec 2026). Driver names only, no personal data.
  const NOV5 = { 'جماهير': 40, 'مهدي سمير': 36, 'عبدالراضي': 41, 'علي النشمي': 32, 'محمد إبراهيم': 32, 'السيد حسين': 34, 'خضر  الزاير': 39, 'عمرو ياسين': 29,
    'احمد انصيف': 29, 'حسن ال رمضان': 26, 'ممدوح النشمي': 32, 'احمد الساده': 21, 'علي الطويل': 30, 'عزووز': 21, 'حسام': 22, 'أحمد': 21, 'محمد': 22, 'محمد كريم': 21,
    'حسن العوى': 20, 'حسن النطار': 15, 'جواد': 18, 'محمد فايق': 17, 'محمد فريش': 14, 'حسن الداوود': 14, 'بدر': 12, 'سجاد': 18, 'احمد': 15, 'سجاد الفرج': 2, 'عبد العزي': 1 };
  const { db, cfo } = setup();
  const orders = [];
  for (const [name, k] of Object.entries(NOV5)) for (let i = 0; i < k; i++) orders.push(ord(A, '15:00', name));
  orders.push(ord(A, '15:10', 'pickup'), ord(A, '15:20', 'delivery'));
  DT.ingest(db, cfo, retrieval('01:00', 5, orders, { trigger: 'history' }));
  const d = DT.day(db, cfo, { date: D });
  assert.equal(d.total.paid, 674);
  assert.equal(d.drivers.length, 29);                                            // أحمد and احمد stay two drivers
  assert.equal(d.drivers.find((x) => x.driver === 'خضر  الزاير').P, 39);         // two inner spaces kept
});

test('Old tracker day files (D3): imported as legacy snapshots, live figures beat a LazyWait rebuild, 17 Dec refused, never twice', () => {
  const { db, cfo } = setup();
  const snap = (slot, kind, drv) => ({ slot, kind, status: 'success', final: slot === '01:00', retrieved_at: new Date(R.slotAt(D, slot) + 120e3).toISOString(),
    branches_ok: [A], branches_missing: [], rules_version: '2026-11-prior-project-v1',
    branches: [{ id: A, name: 'Test A', classes: { DRV: { P: drv, O: 1 }, PCK: { P: 10 } }, drivers: [{ name: 'محمد علي', p: drv, o: 1, v: 0, r: 0 }, { name: ' خضر  الزاير ', p: 0, o: 0, v: 0, r: 0 }],
      customer_name: 'SYNTH CUSTOMER' }] });
  const file = { schema: 2, op_date: D, snapshots: { s1300: snap('13:00', 'live', 3), s0100: snap('01:00', 'live', 9) }, orders: { x: { customer_phone: '0550001111' } } };
  const r = DT.importFile(db, cfo, file);
  assert.equal(r.results[0].snapshots, 2);
  // a LazyWait rebuild of the same day afterwards: the old live 01:00 stays canonical
  DT.ingest(db, cfo, retrieval('01:00', 300, [ord(A, '12:00', 'محمد علي')], { trigger: 'history' }));
  const d = DT.day(db, cfo, { date: D });
  assert.equal(d.total.assigned, 10);
  assert.equal(d.slots[0].state, 'live');
  assert.equal(d.slots[1].state, 'recovered');                                // 14:00 came only from the rebuild
  assert.deepEqual(d.drivers.map((x) => x.driver).sort(), ['خضر  الزاير', 'محمد علي']);
  assert.equal(DT.importFile(db, cfo, file).results[0].outcome, 'already here');
  assert.match(DT.importFile(db, cfo, { ...file, op_date: '2026-12-17' }).results[0].error, /not valid/);
  const dump = db.prepare('SELECT * FROM dt_snapshots').all().concat(db.prepare('SELECT * FROM dt_snap_branch').all()).map((x) => JSON.stringify(x)).join();
  assert.ok(!dump.includes('SYNTH CUSTOMER') && !dump.includes('0550001111'));
  assert.ok(DT.quality(db, cfo, { from: D, to: D }).legacy_vs_lazywait.length > 0);   // the two finals differ and the difference is shown
});
