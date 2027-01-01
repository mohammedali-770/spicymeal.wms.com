'use strict';
// Sales Intelligence: the shared LazyWait orders store and the archive import. Made-up data is marked TEST.
//
// The full control-number test needs the real archive (not in this repository: it holds staff names). Point SI_ARCHIVE_DIR at
// spicymeal-intelligence/history/orders (and SI_GOLDEN at docs/erp-handover/golden_checks.json) to run it; it takes about 4 minutes.
// SI_REF_ALERTS (docs/erp-handover/reference_alerts_2026-11-29.json) adds the night-alert comparison.
// It is skipped otherwise. CUSTOMER_KEY_SECRET, when set, is checked against the archive's customer-key test vector.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const zlib = require('node:zlib');
const crypto = require('node:crypto');
const { openDb } = require('../src/db');
const S = require('../src/lwstore');
const A = require('../src/siarchive');
const G = require('../src/sigolden');

test('exact money: float noise and exponents become whole units, half away from zero', () => {
  assert.equal(S.toH('20.0'), 2000);
  assert.equal(S.toH(-14), -1400);
  assert.equal(S.toH('0.005'), 1);
  assert.equal(S.toH('-0.005'), -1);
  assert.equal(S.toN('3.6782999999999997'), 3678300000);
  assert.equal(S.toP('0.21739130434782608'), 217391304348n);
  assert.equal(S.toN('1e-05'), 10000);
  assert.equal(S.toP('12345.6789'), 12345678900000000n);
  assert.throws(() => S.toH('abc'));
  assert.equal(G.money(-1060n, 2), '-10.60');
  assert.equal(G.money(5000000n, 9), '0.01');
  assert.equal(G.ratio(1n, 3n), '0.333333');
  assert.equal(G.ratio(1n, 0n), null);
});

test('phones: normalised to 9 digits starting with 5, keyed with HMAC-SHA256, first 12 hex', () => {
  for (const p of ['0551973133', '+966 55 197 3133', '00966551973133', '551973133']) assert.equal(S.normPhone(p), '551973133');
  for (const p of ['0138123456', '12345', '', null, '5519731330']) assert.equal(S.normPhone(p), null);
  const expect = crypto.createHmac('sha256', 'TEST-secret').update('551973133').digest('hex').slice(0, 12);
  assert.equal(S.customerKey('+966551973133', 'TEST-secret'), expect);
  assert.equal(S.customerKey('+966551973133', null), null);
  assert.deepEqual(S.DUMMY_CUSTOMER_KEYS, ['0be70b200813']);
});

test('customer-key secret on this server gives the archive test vector', { skip: !process.env.CUSTOMER_KEY_SECRET && 'CUSTOMER_KEY_SECRET not set' }, () => {
  assert.equal(S.customerKey('500000000', process.env.CUSTOMER_KEY_SECRET), '0be70b200813');
});

test('classification: order types exact, channels from one rule table, statuses from LazyWait', () => {
  const { db } = openDb(':memory:');
  const rules = S.loadRules(db);
  assert.equal(S.orderTypeClass('pickup'), 'Pickup');
  assert.equal(S.orderTypeClass('توصيل'), 'Delivery');
  assert.equal(S.orderTypeClass('Pickup'), 'Driver-named');           // only the archive's exact spellings are standard
  assert.equal(S.orderTypeClass(' محمد '), 'Driver-named');
  assert.equal(S.orderTypeClass(''), 'Unspecified');
  assert.deepEqual(S.channelOf({ source: 'LAZYWAITPOS' }, rules), ['In-store POS', 'In-store POS']);
  assert.deepEqual(S.channelOf({ source: 'LWAPI', orderId: 'CC103569' }, rules), ['Call center', 'Call center']);
  assert.deepEqual(S.channelOf({ source: 'LWAPI', orderNumber: '#55' }, rules), ['LazyWait API (other)', 'LazyWait API (other)']);
  assert.deepEqual(S.channelOf({ source: 'Spicy Meal App', orderNumber: '#55' }, rules), ['LazyWait API (other)', 'Spicy Meal App']);
  assert.deepEqual(S.channelOf({ source: 'LW_CC' }, rules), ['Call center', 'Call center']);
  assert.deepEqual(S.channelOf({ source: 'Locate' }, rules), ['Delivery apps', 'Locate']);
  assert.deepEqual(S.channelOf({ source: 'DELIVERECT', payLabels: ['Online - HungerStation'] }, rules), ['Delivery apps', 'HungerStation']);
  assert.deepEqual(S.channelOf({ source: 'DELIVERECT', payLabels: ['Online - HungerStation'] }, rules, { archive: true }), ['Delivery apps (Deliverect)', 'HungerStation']);
  assert.deepEqual(S.channelOf({ source: 'DELIVERECT', payLabels: [] }, rules), ['Delivery apps', 'Deliverect (unidentified)']);
  assert.deepEqual(S.channelOf({ source: 'Keeta' }, rules), ['Delivery apps', 'Keeta']);
  assert.deepEqual(S.channelOf({ source: 'NEWTHING' }, rules), ['Other: NEWTHING', 'Other: NEWTHING']);
  // a new delivery app is a row in the rule table
  db.prepare("INSERT INTO lw_channel_rules (kind, pattern, channel_group, channel, priority) VALUES ('APP_LABEL','Zappy','Delivery apps','TEST Zappy',200)").run();
  assert.deepEqual(S.channelOf({ source: 'DELIVERECT', payLabels: ['Online Zappy'] }, S.loadRules(db)), ['Delivery apps', 'TEST Zappy']);
  assert.equal(S.payClass({ method: 'CASH', is_cash: true }), 'Cash');
  assert.equal(S.payClass({ method: 'Online - Locate' }), 'Online');
  assert.equal(S.payClass({ method: 'كوبونات' }), 'Coupon');
  assert.equal(S.payClass({ method: 'جهاز جيديا' }), 'Card / terminal');
  assert.equal(S.statusOf('paid', 100), 'PAID');
  assert.equal(S.statusOf('refunded', -100), 'REFUND');
  assert.equal(S.statusOf('void', -100), 'VOID_REVERSAL');
  assert.equal(S.statusOf('void', 100), 'CANCELLED');
  assert.equal(S.statusOf('unpaid', 100), 'UNPAID');
});

test('business day: Riyadh clock minus the branch cut-off; changing the cut-off recomputes days and summaries', () => {
  const lp = S.localParts('2026-11-30T21:30:00.000Z');
  assert.deepEqual(lp, { local_ts: '2026-12-01 00:30:00', cal_date: '2026-12-01', local_hour: 0, weekday: 1 });
  assert.equal(S.bizDate('2026-12-01 03:59:59', 4), '2026-11-30');
  assert.equal(S.bizDate('2026-12-01 04:00:00', 4), '2026-12-01');
  assert.equal(S.bizDate('2026-12-01 01:30:00', 1), '2026-12-01');
  const { db } = openDb(':memory:');
  const now = new Date().toISOString();
  S.touchBranch(db, 'TEST-B1', 'TEST One', 'تجربة', now);
  const w = S.writer(db);
  const mk = (ref, utc, total, status = 'PAID') => {
    const p = S.localParts(utc);
    w.write({ order_ref: ref, lw_branch: 'TEST-B1', created_utc: utc, ...p, biz_date: S.bizDate(p.local_ts, 4), channel_group: 'In-store POS', channel: 'In-store POS',
      order_type_raw: 'pickup', order_type_class: 'Pickup', status, total_h: total, tax_n: 0, discount_p: 0n, origin: 'SYNC' },
    [{ method: 'CASH', amount_h: total, pay_class: 'Cash' }], undefined, now);
  };
  mk('TEST-1', '2026-11-30T23:30:00.000Z', 1000);   // 02:30 local on 1 Dec → business day 30 Nov at 04:00
  mk('TEST-2', '2026-12-01T10:00:00.000Z', 2500);
  mk('TEST-3', '2026-12-01T11:00:00.000Z', -500, 'REFUND');
  S.rebuildDaily(db);
  const day = (d) => db.prepare("SELECT * FROM si_daily WHERE lw_branch='TEST-B1' AND biz_date=?").get(d);
  assert.equal(day('2026-11-30').gross_h, 1000);
  assert.equal(day('2026-12-01').gross_h, 2500);
  assert.equal(day('2026-12-01').refund_h, -500);
  assert.equal(day('2026-12-01').pay_cash_h, 2000);
  S.setCutoff(db, 'TEST-B1', 2);
  assert.equal(day('2026-11-30'), undefined);
  assert.equal(day('2026-12-01').gross_h, 3500);
  assert.throws(() => S.setCutoff(db, 'TEST-B1', 9), /0 to 6/);
  // re-writing an order updates it (upsert on order_ref), payments replaced
  mk('TEST-2', '2026-12-01T10:00:00.000Z', 2600);
  assert.equal(db.prepare("SELECT count(*) n FROM lw_orders").get().n, 3);
  assert.equal(db.prepare("SELECT amount_h FROM lw_order_payments WHERE order_ref='TEST-2'").get().amount_h, 2600);
  // a name change is kept as history
  S.touchBranch(db, 'TEST-B1', 'TEST One renamed', '', now);
  assert.equal(db.prepare("SELECT count(*) n FROM lw_branch_names WHERE lw_id='TEST-B1'").get().n, 2);
  assert.equal(db.prepare("SELECT name_ar FROM lw_branches WHERE lw_id='TEST-B1'").get().name_ar, 'تجربة');
});

// A tiny archive in the real format, with its manifest, to test the import path end to end.
function tinyArchive(dir, { tamper = false } = {}) {
  const head = A.COLUMNS.join(',');
  const rows = [
    ['TESTREF0000000000001', 'A1', 'A1', 'TEST-BR-1', '2026-11-30T20:51:17.000Z', '2026-11-30 23:51:17', '23', '0', '2026-11-30', 'LWAPI', 'Call center', 'Call center', 'pickup', 'Pickup', '', 'PAID', '20.0', '2.6086999999999998', '0.0', '0.0', '0.0', 'TEST cashier', 'T1', 'abcdefabcdef', 'True', 'Cash', '[["CASH", 20.0, "Cash"]]', '17.7'],
    ['TESTREF0000000000002', 'D2', 'D2', 'TEST-BR-1', '2026-11-30T22:10:00.000Z', '2026-12-01 01:10:00', '1', '1', '2026-11-30', 'DELIVERECT', 'Delivery apps (Deliverect)', 'Locate', ' TEST Driver ', 'Driver-named', ' TEST Driver ', 'PAID', '43.5', '5.67', '2.1739130434782608', '0.0', '0.0', '', '', '', 'False', 'Online', '[["Online, Locate", 43.5, "Online"]]', ''],
    ['TESTREF0000000000003', 'A3', 'A3', 'TEST-BR-1', '2026-11-30T12:00:00.000Z', '2026-11-30 15:00:00', '15', '0', '2026-11-30', 'LAZYWAITPOS', 'In-store POS', 'In-store POS', 'pickup', 'Pickup', '', 'CANCELLED', '10.0', '1.3', '0.0', '0.0', '0.0', 'TEST cashier', 'T1', '', 'False', 'None', '[]', ''],
  ];
  const q = (f) => (/[",\n]/.test(f) ? `"${f.replace(/"/g, '""')}"` : f);
  const csv = `${head}\r\n${rows.map((r) => r.map(q).join(',')).join('\r\n')}\r\n`;
  const gz = zlib.gzipSync(Buffer.from(csv, 'utf8'));
  fs.writeFileSync(path.join(dir, 'orders_2026-11.csv.gz'), gz);
  let hash = 0n; for (const r of rows) hash = (hash + A.rowHash(r)) % (1n << 256n);
  const entry = { file: 'orders_2026-11.csv.gz', sha256: crypto.createHash('sha256').update(gz).digest('hex'), rows: 3, unique_order_refs: 3,
    total: tamper ? '74.0' : '73.5', row_hash: hash.toString(16).padStart(64, '0'),
    by_status: { PAID: { rows: 2, total: '63.5' }, CANCELLED: { rows: 1, total: '10.0' } } };
  fs.writeFileSync(path.join(dir, 'MANIFEST.json'), JSON.stringify({ all_checks_passed: true, archived: { first_business_day: '2026-11-30', last_business_day: '2026-11-30' }, files: [entry] }));
}

test('archive import: checks the manifest first, keeps text exact, is idempotent', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'si-arch-'));
  tinyArchive(dir);
  const { db } = openDb(':memory:');
  const r = A.importArchive(db, dir);
  assert.equal(r.rows, 3);
  assert.equal(r.biz_date_mismatch_vs_archive_cutoff, 0);
  const o2 = db.prepare("SELECT * FROM lw_orders WHERE order_ref='TESTREF0000000000002'").get();
  assert.equal(o2.order_type_raw, ' TEST Driver ');        // never trimmed
  assert.equal(o2.driver_name, ' TEST Driver ');
  assert.equal(o2.biz_date, '2026-11-30');                  // 01:10 local, ERP cut-off 04:00
  assert.equal(o2.discount_p, 2173913043478);
  assert.equal(o2.cashier, null);
  assert.equal(db.prepare("SELECT method FROM lw_order_payments WHERE order_ref='TESTREF0000000000002'").get().method, 'Online, Locate');
  const g = G.compute(db);
  assert.equal(g.archive.rows, 3);
  assert.equal(g.business_month_all_branches['2026-11'].gross, '63.50');
  assert.equal(g.business_month_all_branches['2026-11'].vat, '8.28');
  assert.equal(g.business_month_all_branches['2026-11'].discount_incl_vat, '2.50');
  assert.equal(g.business_month_all_branches['2026-11'].cancel_rate, '0.333333');
  A.importArchive(db, dir);                                 // again: nothing doubles
  assert.equal(db.prepare('SELECT count(*) n FROM lw_orders').get().n, 3);
  assert.equal(db.prepare('SELECT count(*) n FROM lw_order_payments').get().n, 2);
  // a manifest that does not match stops before anything is written
  const bad = fs.mkdtempSync(path.join(os.tmpdir(), 'si-arch-bad-'));
  tinyArchive(bad, { tamper: true });
  const fresh = openDb(':memory:').db;
  assert.throws(() => A.importArchive(fresh, bad), /total differs/);
  assert.equal(fresh.prepare('SELECT count(*) n FROM lw_orders').get().n, 0);
  assert.equal(fresh.prepare("SELECT status FROM lw_sync_runs WHERE kind='ARCHIVE'").get().status, 'FAILED');
});

test('CSV reader: quotes, doubled quotes, commas and line breaks inside fields', () => {
  assert.deepEqual(A.parseCsv('a,b\r\n"x,y","he said ""hi"""\r\n"multi\nline",\r\n'), [['a', 'b'], ['x,y', 'he said "hi"'], ['multi\nline', '']]);
});

const ARCH = process.env.SI_ARCHIVE_DIR, GOLD = process.env.SI_GOLDEN;
test('the real archive reproduces golden_checks.json exactly (02:00 archive cut-off and 04:00)', { skip: !(ARCH && GOLD) && 'SI_ARCHIVE_DIR / SI_GOLDEN not set', timeout: 900e3 }, () => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'si-golden-')), 'golden.db');
  const { db } = openDb(file);
  const branches = path.join(ARCH, '..', '..', 'data', 'branches.json');
  const r = A.importArchive(db, ARCH, { branchesJson: fs.existsSync(branches) ? branches : null });
  const gold = JSON.parse(fs.readFileSync(GOLD, 'utf8'));
  assert.equal(r.rows, gold.archive.rows);
  assert.equal(r.biz_date_mismatch_vs_archive_cutoff, 0);
  // the ERP's own cut-off (04:00) against the 04:00 control numbers
  const alt = G.compute(db, { alt0400: true });
  assert.deepEqual(G.diff({ business_month_all_branches: gold.alt_cutoff_0400.business_month_all_branches }, alt.alt_cutoff_0400), []);
  // the night alerts for 29 Nov 2026 against the old dashboard's alerts (SI_REF_ALERTS = reference_alerts_2026-11-29.json).
  // Till closings and menu lines are not in the archive, so those two rules cannot fire here and are left out of the comparison.
  if (process.env.SI_REF_ALERTS) {
    const ref = JSON.parse(fs.readFileSync(process.env.SI_REF_ALERTS, 'utf8'));
    const skip = new Set(['Cash closing', 'Products']);
    const want = ref.alerts.filter((a) => !skip.has(a.category)).map((a) => `${a.severity}|${a.metric}|${a.branch_id}|${a.title_en}`).sort();
    const got0 = require('../src/sialerts').evaluate(db, ref.target_biz_date).map((a) => `${a.severity}|${a.rule}|${a.lw_branch}|${a.title_en}`).sort();
    assert.deepEqual(got0, want);
  }
  // the archive's cut-offs (02:00, Al Jesh 01:00) against everything else
  for (const b of db.prepare('SELECT lw_id FROM lw_branches').all()) {
    db.prepare('UPDATE lw_branches SET cutoff_hour = ? WHERE lw_id = ?').run(S.ARCHIVE_CUTOFF(b.lw_id), b.lw_id);
    db.prepare("UPDATE lw_orders SET biz_date = CASE WHEN local_hour < ? THEN date(cal_date,'-1 day') ELSE cal_date END WHERE lw_branch = ?").run(S.ARCHIVE_CUTOFF(b.lw_id), b.lw_id);
  }
  const got = G.compute(db);
  const exp = { ...gold, archive: { ...gold.archive } };
  for (const k of ['about', 'alt_cutoff_0400', 'customer_key_test_vector']) delete exp[k];
  delete exp.archive.files;
  assert.deepEqual(G.diff(exp, got), []);
  db.close();
  fs.rmSync(path.dirname(file), { recursive: true, force: true });
});
