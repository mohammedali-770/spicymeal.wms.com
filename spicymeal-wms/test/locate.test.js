'use strict';
// Locate invoices: reading the PDF, the percentages, and every check that says Locate charged too much. All figures are made up.
const test = require('node:test');
const assert = require('node:assert/strict');
const { createServer } = require('../src/server');
const { openDb } = require('../src/db');
const PDF = require('../src/locatepdf');
const L = require('../src/locate');
const { locatePdf, usual } = require('./locatefake');

function setup() {
  const { db } = openDb(':memory:');
  if (!db.isPostgres) db.uploadsDir = require('node:fs').mkdtempSync(require('node:path').join(require('node:os').tmpdir(), 'loc-test-'));
  const by = (r) => db.prepare('SELECT * FROM users WHERE role=?').get(r);
  const branches = db.prepare('SELECT id, branch_name FROM branches WHERE active=1 ORDER BY id LIMIT 3').all();
  return { db, cfo: by('CFO'), acc: by('ACCOUNTANT'), branch: by('BRANCH'), branches };
}
const b64 = (buf) => ({ data: `data:application/pdf;base64,${buf.toString('base64')}`, file_name: 'TEST invoice.pdf' });
const add = (db, user, branchId, o) => L.create(db, user, { ...b64(usual({ branch: 'TEST', ...o })), branch_id: branchId }).id;
const codes = (inv, level) => inv.checks.filter((c) => !level || c.level === level).map((c) => c.code);

test('locate: the PDF is read: number, month, charges, rates, balance and transfers', () => {
  const r = PDF.read(usual({ no: 'R900001', branch: 'سبايسي ميل - الناصرة', other: 3000 }));
  assert.deepEqual(r.missing, []);
  assert.equal(r.locate_no, 'R900001'); assert.equal(r.period, '2026-11'); assert.equal(r.issue_date, '2026-11-30'); assert.equal(r.locate_branch, 'سبايسي ميل - الناصرة');
  assert.deepEqual(r.lines.map((l) => [l.kind, l.base_h, l.rate_bp, l.amount_h]), [['SALES', 1000000, 600, 60000], ['PAID', 1150000, 250, 28750], ['DELIVERY', 100000, null, 100000], ['OTHER', 3000, null, 3000]]);
  assert.equal(r.subtotal_h, 191750); assert.equal(r.vat_h, 28763); assert.equal(r.total_h, 220513); assert.equal(r.orders_h, 1150000); assert.equal(r.online_h, 1150000);
  assert.equal(r.statement.transferred_h, 1150000 - 220513); assert.equal(r.statement.payable_h, 0);
  assert.deepEqual(r.charges, [{ label: 'Charges - Deduct', count: 2, amount_h: 3000 }]);
  assert.deepEqual(r.transactions, [{ type: 'transfer', amount_h: 1150000 - 220513, ref: '9001' }]);
});

test('locate: a PDF that is not a Locate invoice is not guessed at, and can be typed in', () => {
  const { db, acc, branches } = setup();
  const scan = Buffer.from('%PDF-1.4\n1 0 obj\n<</Filter /DCTDecode>>\nstream\nxx\nendstream\n%%EOF');
  assert.equal(L.readPdf(db, acc, b64(scan)).readable, false);
  assert.throws(() => L.create(db, acc, { ...b64(scan), branch_id: branches[0].id }), /could not be read/);
  assert.throws(() => L.readPdf(db, acc, { data: Buffer.from('hello').toString('base64') }), /invoice PDF from Locate/);
  const body = { typed: true, branch_id: branches[0].id, period: '2026-11', locate_no: '#r900002', orders: '11500', sales_amount: '600', sales_rate: '6', paid_amount: '287.5', paid_rate: '2.5', delivery_amount: '1000', subtotal: '1887.50', vat: '283.13', total: '2170.63' };
  assert.throws(() => L.create(db, acc, { ...body, period: 'x' }), /Invalid month/);
  assert.throws(() => L.create(db, acc, { ...body, sales_amount: '' }), /sales commission/);
  const v = L.get(db, acc, L.create(db, acc, { ...body, ...b64(scan) }).id);
  assert.equal(v.locate_no, 'R900002'); assert.equal(v.read_from, 'TYPED'); assert.equal(v.has_file, true);
  assert.equal(v.figures.all_in_bp, 1888); assert.deepEqual(v.checks, []);
});

test('locate: every share is of the orders before VAT', () => {
  const { db, acc, branches } = setup();
  const v = L.get(db, acc, add(db, acc, branches[0].id, { no: 'R900003' }));
  assert.equal(v.figures.net_h, 1000000);
  assert.equal(v.figures.commission_bp, 888); // 6% of 10,000 + 2.5% of 11,500 = 887.50
  assert.equal(v.figures.delivery_bp, 1000);
  assert.equal(v.figures.all_in_bp, 1888);
  const o = L.overview(db, acc, {});
  assert.equal(o.month, '2026-11'); assert.equal(o.totals.all_in_bp, 1888); assert.equal(o.trend.length, 1);
  assert.ok(!o.missing.includes(branches[0].branch_name) && o.missing.includes(branches[1].branch_name));
});

test('locate: charges above the agreed deal are overcharged, by exactly the difference', () => {
  const { db, cfo, acc, branches } = setup();
  assert.throws(() => L.saveDeal(db, acc, { from_month: '2026-10', sales: '6', paid: '2.5' }), /CFO or the administrator/);
  assert.throws(() => L.saveDeal(db, cfo, { from_month: '2026-10', sales: '600', paid: '2.5' }), /percentage/);
  L.saveDeal(db, cfo, { from_month: '2026-10', sales: '6', paid: '2.5', delivery_max: '8' });
  const v = L.get(db, cfo, add(db, acc, branches[0].id, { no: 'R900004', sales: 8, paid: 3 }));
  const by = Object.fromEntries(v.checks.map((c) => [c.code, c.amount_h]));
  assert.equal(by.SALES_RATE, 20000); assert.equal(by.PAID_RATE, 5750); assert.equal(by.DELIVERY_OVER, 20000);
  assert.equal(v.over_h, 45750);
  // at the deal: nothing; before the deal started: no deal
  const fine = L.get(db, cfo, add(db, acc, branches[1].id, { no: 'R900005', delivery: 80000 }));
  assert.equal(fine.over_h, 0); assert.deepEqual(codes(fine), []);
  assert.equal(L.get(db, cfo, add(db, acc, branches[0].id, { no: 'R900006', month: 'September 2026', sales: 9 })).deal, null);
  // the same month again replaces the deal; withdrawing it leaves none
  L.saveDeal(db, cfo, { from_month: '2026-10', sales: '8', paid: '3' });
  assert.equal(L.overview(db, cfo, {}).deals.length, 1);
  assert.equal(L.get(db, cfo, v.id).over_h, 0);
  L.withdrawDeal(db, cfo, L.overview(db, cfo, {}).deals[0].id);
  assert.equal(L.overview(db, cfo, {}).deal, null);
});

test('locate: without a deal, a rate that went up or is lower at another branch is asked about, not called overcharged', () => {
  const { db, acc, branches } = setup();
  add(db, acc, branches[0].id, { no: 'R900010', month: 'October 2026', delivery: 50000 });
  const up = add(db, acc, branches[0].id, { no: 'R900011', sales: 7, other: 2000 });
  add(db, acc, branches[1].id, { no: 'R900012', paid: 2 });
  const v = L.get(db, acc, up);
  assert.deepEqual(codes(v, 'OVER'), []);
  assert.deepEqual(codes(v, 'ASK').sort(), ['DELIVERY_UP', 'OTHER_CHARGES', 'PAID_BRANCH', 'SALES_UP']);
  assert.equal(v.checks.find((c) => c.code === 'SALES_UP').amount_h, 10000);
  assert.equal(v.checks.find((c) => c.code === 'DELIVERY_UP').amount_h, 50000);
  assert.equal(v.prev.period, '2026-10');
});

test('locate: mistakes in the invoice itself are found', () => {
  const { db, acc, branches } = setup();
  const lines = (sales, base = 1000000) => [['Sales commission', base, '6.00', sales], ['Paid orders commission', 1150000, '2.50', 28750]];
  const one = (o) => L.get(db, acc, L.create(db, acc, { ...b64(locatePdf({ branch: 'TEST', month: 'November 2026', date: '2026-11-30', orders: 1150000, ...o })), branch_id: branches[0].id }).id);
  const math = one({ no: 'R900020', lines: lines(65000) });
  assert.deepEqual(codes(math), ['LINE_MATH']); assert.equal(math.over_h, 5000);
  const base = one({ no: 'R900021', lines: lines(69000, 1150000) }); // commission on the price with VAT
  assert.deepEqual(codes(base), ['SALES_BASE']); assert.equal(base.over_h, 9000);
  const sub = one({ no: 'R900022', lines: lines(60000), subtotal: 98750 });
  assert.deepEqual(codes(sub), ['SUBTOTAL']); assert.equal(sub.over_h, 10000);
  assert.deepEqual(codes(one({ no: 'R900023', lines: lines(60000), vat: 20000 })), ['VAT']);
  const odd = one({ no: 'R900024', lines: [...lines(60000), ['Loyalty fee', 7000, null, 7000]], transactions: [['transfer', 100, '1']] });
  assert.deepEqual(codes(odd), ['NEW_CHARGE', 'TRANSFERS']); assert.equal(odd.figures.other_h, 7000);
});

test('locate: orders are compared with our tills only when the month is complete, and only for the CFO and administrator', () => {
  const { db, cfo, acc, branches } = setup();
  const B = branches[0].id, id = add(db, acc, B, { no: 'R900030' });
  db.prepare("INSERT INTO lw_branches (lw_id, name_en, name_ar, branch_id, seen_at) VALUES ('TEST-LW', 'TEST', '', ?, '2026-11-01')").run(B);
  const row = (ref, day, total, channel = 'Locate') => db.prepare(`INSERT INTO lw_orders (order_ref, lw_branch, created_utc, local_ts, cal_date, local_hour, weekday, biz_date, channel_group, channel, order_type_class, status, total_h, origin, first_seen, updated_at)
    VALUES (?, 'TEST-LW', '2026-11-01T12:00:00.000Z', '2026-11-01 15:00:00', ?, 15, 0, ?, 'Delivery apps', ?, 'Delivery', 'PAID', ?, 'SYNC', 'x', 'x')`).run(ref, day, day, channel, total);
  row('t1', '2026-11-05', 1000000); row('t2', '2026-11-05', 999, 'Keeta'); row('t3', '2026-12-01', 5000);
  const LS = require('../src/lwstore');
  LS.rebuildDaily(db, {});
  assert.equal(L.get(db, cfo, id).till, null, 'one day read: not compared');
  for (let d = 1; d <= 30; d += 1) if (d !== 5) row(`d${d}`, `2026-11-${String(d).padStart(2, '0')}`, 100, 'In-store POS');
  LS.rebuildDaily(db, {});
  const v = L.get(db, cfo, id);
  assert.deepEqual(v.till, { orders: 1, total_h: 1000000 });
  assert.equal(v.checks.find((c) => c.code === 'TILLS').amount_h, 150000); assert.equal(v.over_h, 0);
  const a = L.get(db, acc, id);
  assert.equal(a.till, null); assert.ok(!codes(a).includes('TILLS'));
});

test('locate: an invoice is saved once, followed up, and cancelled with a reason; the branch is remembered', () => {
  const { db, cfo, acc, branches } = setup();
  const name = 'سبايسي ميل - فرع تجريبي', pdf = usual({ no: 'R900040', branch: name });
  assert.equal(L.readPdf(db, acc, b64(pdf)).branch_id, null);
  const { id } = L.create(db, acc, { ...b64(pdf), branch_id: branches[1].id });
  assert.equal(L.readPdf(db, acc, b64(pdf)).saved_id, id);
  assert.equal(L.readPdf(db, acc, b64(usual({ no: 'R900041', branch: name }))).branch_id, branches[1].id);
  assert.throws(() => L.create(db, acc, { ...b64(pdf), branch_id: branches[0].id }), /already saved/);
  L.followUp(db, acc, id, { followup: 'ASKED', note: 'TEST note' });
  assert.equal(L.get(db, acc, id).followup, 'ASKED');
  assert.throws(() => L.cancel(db, acc, id, { reason: 'x' }), /CFO or the administrator/);
  assert.throws(() => L.cancel(db, cfo, id, {}), /Say why/);
  L.cancel(db, cfo, id, { reason: 'TEST wrong branch' });
  assert.equal(L.overview(db, cfo, {}).rows.length, 0);
  assert.ok(L.create(db, acc, { ...b64(pdf), branch_id: branches[0].id }).id, 'can be added again');
  // the Arabic LazyWait name finds the branch, with the letters the PDF font loses left out
  db.prepare("INSERT INTO lw_branches (lw_id, name_en, name_ar, branch_id, seen_at) VALUES ('TEST-N', 'TESTN', 'سبايسي ميل - الشبيلي (حي الزهراء)', ?, 'x')").run(branches[2].id);
  db.prepare("INSERT INTO lw_branches (lw_id, name_en, name_ar, branch_id, seen_at) VALUES ('TEST-M', 'TESTM', 'الناصرة', ?, 'x')").run(branches[1].id);
  assert.equal(L.guessBranch(db, 'سبايس ميل ‐ الناصرة'), branches[1].id);
  assert.equal(L.guessBranch(db, 'سبايس ميل ‐ مكان آخر'), null);
});

test('locate: only accounts, the CFO and the administrator reach it; the PDF opens as it was sent', async () => {
  const { server: srv, db } = createServer({ dbFile: ':memory:', timers: false });
  const { hashPassword } = require('../src/crypto');
  const cfo = db.prepare("SELECT * FROM users WHERE role='CFO'").get(), branches = db.prepare('SELECT id FROM branches WHERE active=1 ORDER BY id LIMIT 1').all();
  db.prepare('UPDATE users SET password_hash=?, must_change_password=0').run(hashPassword('1234'));
  await new Promise((r) => srv.listen(0, r));
  const base = `http://127.0.0.1:${srv.address().port}`;
  const login = async (u) => (await fetch(`${base}/api/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: u.email, password: '1234' }) })).headers.get('set-cookie').split(';')[0];
  const call = (cookie, method, path, body) => fetch(base + path, { method, headers: { cookie, 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) });
  try {
    const br = await login(db.prepare("SELECT * FROM users WHERE role='BRANCH'").get());
    assert.equal((await call(br, 'GET', '/api/locate')).status, 403);
    assert.equal((await call(br, 'POST', '/api/locate/read', {})).status, 403);
    const c = await login(cfo), pdf = usual({ no: 'R900050', branch: 'TEST' });
    const r = await call(c, 'POST', '/api/locate/invoices', { ...b64(pdf), branch_id: branches[0].id });
    assert.equal(r.status, 200);
    const { id } = await r.json(), f = await call(c, 'GET', `/api/locate/invoices/${id}/file`);
    assert.equal(f.headers.get('content-type'), 'application/pdf');
    assert.ok(Buffer.from(await f.arrayBuffer()).equals(pdf));
    assert.ok(!('stored_name' in await (await call(c, 'GET', `/api/locate/invoices/${id}`)).json()));
  } finally { srv.close(); }
});
