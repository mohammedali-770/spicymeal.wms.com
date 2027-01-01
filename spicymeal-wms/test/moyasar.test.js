'use strict';
// The LazyWait app's online payments through Moyasar. All data is made up and marked TEST.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const zlib = require('node:zlib');
const { openDb } = require('../src/db');
const M = require('../src/moyasar');
const PDF = require('../src/moyasarpdf');
const { createServer } = require('../src/server');

const HEAD = ['payment_id', 'type', 'amount', 'net_amount', 'entity_fee', 'entity_tax', 'transaction_date', 'settlement_reference', 'currency', 'scheme', 'source', 'lw_basket_minor', 'lw_branch_id', 'vendorName', 'customerName'];
const REF = '2026122100000001', UID = '00000000-1111-2222-3333-444444444444';
// a payment of an order of `basket` riyals: 1.15 is added for the customer, the fee is 1 riyal + 1% (mada) or 2.35%, plus VAT
function pay(pid, at, basket, { branch = 'TEST-A', scheme = 'mada', ref = REF, fee } = {}) {
  const h = basket * 100 + 115, f = fee ?? 100 + Math.round(h * (scheme === 'mada' ? 0.01 : 0.0235)), v = Math.round(f * 0.15);
  return [pid, 'pay', h / 100, (h - 115 - f - v) / 100, f / 100, v / 100, at, ref, 'SAR', scheme, 'Apple Pay', basket * 100, branch, `Vendor ${branch}`, 'TEST Customer Name'].map(String);
}
const refund = (pid, at, basket) => [pid, 'refund', `-${basket}.15`, `-${basket}.15`, '1.00', '0.15', at, REF, 'SAR', 'mada', 'Apple Pay', String(basket * 100), 'TEST-A', 'Vendor TEST-A', 'TEST Customer Name'];

// A PDF as a browser prints it: glyph numbers with a table back to letters. Here glyph = letter + 1.
function pdf(lines) {
  const glyph = (t) => [...t].map((c) => (c.charCodeAt(0) + 1).toString(16).padStart(4, '0')).join('');
  const body = lines.map((t, i) => `/P <</MCID ${i} >>BDC\nBT\n/F7 10 Tf\n<${glyph(t)}> Tj\nET\nEMC`).join('\n');
  const cmap = '1 begincodespacerange\n<0000> <FFFF>\nendcodespacerange\n1 beginbfchar\n<0021> <0020>\nendbfchar\n1 beginbfrange\n<0022> <007F> <0021>\nendbfrange';
  const parts = [Buffer.from('%PDF-1.4\n')];
  const obj = (n, dict, stream) => { const z = stream && zlib.deflateSync(Buffer.from(stream)); parts.push(Buffer.from(`${n} 0 obj\n<<${dict}${z ? `/Filter /FlateDecode /Length ${z.length}` : ''}>>`), ...(z ? [Buffer.from('\nstream\n'), z, Buffer.from('\nendstream')] : []), Buffer.from('\nendobj\n')); };
  obj(1, '/Type /Page /Resources <</Font <</F7 3 0 R>>>> /Contents 2 0 R'); obj(2, '', body); obj(3, '/Type /Font /ToUnicode 4 0 R'); obj(4, '', cmap);
  return Buffer.concat(parts);
}
const h2 = (h) => (h / 100).toFixed(2);
const invoice = (net, vat, { buyer = '', id = UID } = {}) => pdf(['INV-TEST'.replace('TEST', '900001') + ' :', '21-12-2026 :', 'VAT No. - 310098049100003', `${buyer} - .VAT No`, '(19-12-2026 16-12-2026)', `SAR ${h2(net)}`, `SAR ${h2(vat)}`, `SAR ${h2(net + vat)}`, `SAR ${h2(net)}`, `SAR ${h2(vat)}`, `SAR ${h2(net + vat)}`, `For transfer ${id}`]);
const file = (buf, name = `invoice_${UID}.pdf`) => ({ data: buf.toString('base64'), file_name: name });

function setup() {
  const { db } = openDb(':memory:');
  db.uploadsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'moy-'));
  const user = (email) => db.prepare('SELECT * FROM users WHERE email=?').get(email);
  for (const b of ['TEST-A', 'TEST-B']) db.prepare("INSERT INTO lw_branches (lw_id, name_en, seen_at) VALUES (?,?,'2026-12-01')").run(b, b);
  const bring = (rows, more = {}) => M.importFiles(db, user('accounts'), { rows: [HEAD, ...rows], file_name: `list_${UID}.csv`, confirm: true, ...more });
  const order = (ref, at, total, { branch = 'TEST-A', status = 'PAID', method = 'ONLINE CREDIT CARD', source = 'LWAPI', detail = true } = {}) => {
    db.prepare(`INSERT INTO lw_orders (order_ref, lw_branch, order_number, created_utc, local_ts, cal_date, local_hour, weekday, biz_date, source, channel_group, channel, order_type_class, status, total_h, origin, detail_at, first_seen, updated_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,'x','x')`).run(ref, branch, `#${ref}`, `${at.replace(' ', 'T')}:00.000Z`, `${at}:30`, at.slice(0, 10), 1, 1, at.slice(0, 10), source, 'X', 'X', 'Pickup', status, total * 100, 'SYNC', detail ? 'x' : null);
    if (detail) db.prepare("INSERT INTO lw_order_payments (order_ref, seq, method, amount_h, pay_class) VALUES (?,1,?,?,'Online')").run(ref, method, total * 100);
  };
  return { db, acc: user('accounts'), cfo: user('cfo'), bring, order };
}

test('moyasar: a transfer adds up from the customer to the bank, and no customer details are kept', () => {
  const { db, acc, bring } = setup();
  const rows = [pay('P1', '2026-12-16 01:35 PM', 34), pay('P2', '2026-12-17 12:10 AM', 100, { scheme: 'visa', branch: 'TEST-B' }), pay('P3', '2026-12-17 10:00 PM', 33), refund('P3', '2026-12-17 11:00 PM', 33),
    ['V1', 'vat_correction', '0.00', '0.01', '', '', '2026-12-21 08:56 AM', REF, 'SAR']];
  const seen = M.importFiles(db, acc, { rows: [HEAD, ...rows] });
  assert.equal(seen.saved, false);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM moy_transfers').get().n, 0, 'looking saves nothing');
  const { id } = bring(rows), r = M.get(db, acc, id), t = r.totals;
  assert.deepEqual([r.settled_on, r.first_at, r.last_at], ['2026-12-21', '2026-12-16 13:35', '2026-12-17 23:00']);
  assert.deepEqual([t.n, t.paid_h, t.sales_h, t.refunds, t.refunds_h, t.service_h], [3, 17045, 16700, 1, -3315, 230]);
  assert.equal(t.paid_h + t.refunds_h - t.service_h - t.fees_h, t.net_h);
  assert.equal(t.net_h, Math.round(rows.reduce((a, x) => a + Number(x[3]), 0) * 100));
  assert.deepEqual(r.schemes.map((s) => [s.scheme, s.n, s.rate_bp, s.odd]), [['visa', 1, 235, 0], ['mada', 2, 100, 0]]);
  assert.deepEqual(r.checks.map((c) => c.code), ['NO_INVOICE']);
  assert.deepEqual(r.refunds.map((x) => [x.payment_id, x.amount_h, x.fees_h]), [['P3', -3315, 115]]);
  assert.ok(!JSON.stringify(db.prepare('SELECT * FROM moy_payments').all()).includes('Customer'));
  assert.throws(() => bring(rows), /already here/);
});

test('moyasar: the invoice PDF is read and compared; it can come later', () => {
  const { db, acc, bring } = setup();
  const rows = [pay('P1', '2026-12-16 01:35 PM', 34), pay('P2', '2026-12-16 02:35 PM', 50)];
  const net = rows.reduce((a, r) => a + Math.round(r[4] * 100), 0), vat = rows.reduce((a, r) => a + Math.round(r[5] * 100), 0);
  const read = PDF.read(invoice(net, vat));
  assert.deepEqual([read.invoice_no, read.invoice_date, read.net_h, read.vat_h, read.total_h, read.period_from, read.period_to, read.buyer_vat, read.transfer_id, read.missing],
    ['INV-900001', '2026-12-21', net, vat, net + vat, '2026-12-16', '2026-12-19', false, UID, []]);
  assert.throws(() => M.importFiles(db, acc, { pdf: file(invoice(net, vat)), confirm: true }), /not here yet/);
  const { id } = bring(rows);
  assert.equal(M.importFiles(db, acc, { pdf: file(invoice(net, vat)), confirm: true }).id, id);
  let r = M.get(db, acc, id);
  assert.deepEqual([r.invoice_no, r.has_invoice, r.checks.map((c) => c.code)], ['INV-900001', true, ['NO_VAT_NUMBER']]);
  assert.equal(M.getFile(db, acc, id).mime, 'application/pdf');
  assert.throws(() => M.importFiles(db, acc, { pdf: file(invoice(net, vat)), confirm: true }), /already here/);
  // a dearer invoice that carries our VAT number
  const other = '55555555-1111-2222-3333-444444444444';
  const b = bring([pay('P9', '2026-12-20 01:35 PM', 34, { ref: '2026122500000001' })], { file_name: `list_${other}.csv`, pdf: file(invoice(1000, 150, { buyer: '399999999900003', id: other })) });
  r = M.get(db, acc, b.id);
  assert.deepEqual(r.checks.map((c) => [c.level, c.code]), [['WRONG', 'INVOICE']]);
  assert.throws(() => bring([pay('P8', '2026-12-26 01:35 PM', 34, { ref: '2026122800000001' })], { pdf: file(invoice(1, 1, { id: other })) }), /another transfer/);
  // a PDF that is something else is kept, not guessed at
  const c = bring([pay('P7', '2026-12-26 01:35 PM', 34, { ref: '2026122900000001' })], { file_name: 'list.csv', pdf: file(Buffer.from('%PDF-1.4 nothing'), 'x.pdf') });
  assert.deepEqual(M.get(db, acc, c.id).checks.map((x) => x.code), ['INVOICE_UNREAD']);
});

test('moyasar: fees that rise or differ, wrong deductions, payments twice and the bank', () => {
  const { db, acc, cfo, bring } = setup();
  const many = (p, ref, day, more = {}) => [20, 30, 40, 50, 60, 70].map((b, i) => pay(`${p}${i}`, `2026-12-${day} 0${i + 1}:00 PM`, b, { ref, ...more }));
  bring(many('A', REF, 16));
  const next = many('B', '2026122500000001', 22).map((r, i) => pay(r[0], r[6], [20, 30, 40, 50, 60, 70][i], { ref: r[7], fee: i === 5 ? 500 : 100 + Math.round(([20, 30, 40, 50, 60, 70][i] * 100 + 115) * 0.015) }));
  next.push(pay('A0', '2026-12-16 01:00 PM', 20, { ref: '2026122500000001' }));
  next[0][11] = '1900';       // the order was 19, yet only 1.15 was taken out
  const { id } = bring(next, { file_name: 'list.csv' }), codes = () => M.get(db, acc, id).checks.map((c) => c.code);
  assert.deepEqual(codes(), ['NO_INVOICE', 'DEDUCTED', 'TWICE', 'ODD_FEE', 'RATE_UP']);
  const net = M.get(db, acc, id).totals.net_h;
  db.prepare("INSERT INTO bank_accounts (id, name, created_by, created_at) VALUES (1,'TEST bank',?,'x')").run(cfo.id);
  const line = (code, date, h) => db.prepare("INSERT INTO bank_lines (code, account_id, txn_date, description, amount_h, direction, source, fingerprint, created_by, created_at) VALUES (?,1,?,'TEST',?,'CREDIT','MANUAL',?,?,'x')").run(code, date, h, code, cfo.id);
  assert.equal(M.get(db, acc, id).bank.state, 'NO_STATEMENT');
  line('T1', '2026-12-30', 5);
  assert.ok(codes().includes('NOT_AT_BANK'));
  line('T2', '2026-12-26', net);
  assert.deepEqual(M.get(db, acc, id).bank, { state: 'FOUND', date: '2026-12-26', account: 'TEST bank' });
  assert.throws(() => M.cancel(db, acc, id, { reason: 'x' }), /CFO/);
  M.cancel(db, cfo, id, { reason: 'TEST' });
  assert.equal(M.list(db, acc).transfers.length, 1);
  bring(next, { file_name: 'list.csv' });
});

test('moyasar: payments are matched with the app’s orders, also over midnight', () => {
  const { db, acc, cfo, bring, order } = setup();
  bring([pay('P1', '2026-12-16 08:00 PM', 34), pay('P2', '2026-12-16 11:59 PM', 50), pay('P3', '2026-12-17 08:00 PM', 60), pay('P4', '2026-12-17 09:00 PM', 70), pay('P5', '2026-12-17 09:05 PM', 80), refund('P5', '2026-12-17 09:30 PM', 80),
    pay('B1', '2026-12-17 09:05 PM', 25, { branch: 'TEST-B' }), pay('P6', '2026-12-18 08:00 PM', 10)]);
  order('O1', '2026-12-16 20:01', 34); order('O2', '2026-12-17 00:00', 50);
  order('O4', '2026-12-17 21:01', 70, { status: 'CANCELLED' });                    // P4: cancelled, not given back
  order('O5', '2026-12-17 21:06', 80, { status: 'REFUND' });                       // P5: given back
  order('O6', '2026-12-17 22:00', 143);                                            // no payment
  order('O7', '2026-12-17 22:00', 99, { method: 'Online - Locate', source: 'Locate' });
  order('O8', '2026-12-17 22:00', 98, { method: 'Mada' });                         // an API order paid at the branch
  order('O10', '2026-12-18 20:02', 10, { detail: false, source: 'Spicy Meal App' }); order('O9', '2026-12-18 23:00', 97);                                             // after the end of the list
  db.prepare("INSERT INTO lw_days (lw_branch, business_date, net_h, vat_h, gross_h, payments, updated_at) VALUES ('TEST-B','2026-12-17',0,0,0,?,'x')").run(JSON.stringify([{ name: 'ONLINE CREDIT CARD', kind: 'other', amount_h: 2500 }, { name: 'CASH', kind: 'cash', amount_h: 900 }]));
  const o = M.compare(db, cfo, {});
  assert.deepEqual(o.odd.map((x) => [x.kind, x.payment_id, x.order_number, x.amount_h]).sort(), [['KEPT', 'P4', '#O4', 7000], ['NO_ORDER', 'P3', null, 6000], ['NO_PAYMENT', null, '#O6', 14300]]);
  assert.deepEqual(Object.fromEntries(o.rows.map((r) => [`${r.branch_name.slice(-1)}${r.date.slice(8)}`, r.state])), { A16: 'SAME', A17: 'LESS', B17: 'SAME', A18: 'OPEN' });
  assert.equal(o.by_day, true);
  assert.throws(() => M.compare(db, acc, {}), /CFO/);
  assert.equal(M.compare(db, cfo, { branch: 'TEST-B' }).rows.length, 1);
});

test('moyasar: other files and broken rows are refused', () => {
  const { db, acc, bring } = setup();
  const go = (rows) => () => M.importFiles(db, acc, { rows, confirm: true });
  assert.throws(go([['a', 'b']]), /not Moyasar/);
  assert.throws(go([HEAD]), /nothing to import/);
  assert.throws(() => bring([pay('P1', '2026-12-16 01:35 PM', 34), pay('P2', '2026-12-16 01:35 PM', 34, { ref: '2026129900000001' })]), /one transfer/);
  assert.throws(() => bring([pay('P1', '16/12/2026', 34)]), /1 problem/);
  assert.throws(() => M.importFiles(db, acc, { pdf: { data: Buffer.from('hello').toString('base64') } }), /invoice PDF/);
});

test('moyasar: who can open it', async () => {
  const { server } = createServer({ dbFile: ':memory:' });
  await new Promise((r) => server.listen(0, r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const login = async (email) => (await fetch(base + '/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: '1234' }) })).headers.get('set-cookie').split(';')[0];
  const call = async (c, p, body) => (await fetch(base + p, { method: body ? 'POST' : 'GET', headers: { cookie: c, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined })).status;
  try {
    const [br, acc, cfo] = [await login('jish'), await login('accounts'), await login('cfo')];
    assert.deepEqual([await call(br, '/api/app-payments'), await call(acc, '/api/app-payments'), await call(acc, '/api/app-payments/orders'), await call(cfo, '/api/app-payments/orders')], [403, 200, 403, 200]);
    const body = { rows: [HEAD, pay('P1', '2026-12-16 01:35 PM', 34)], confirm: true };
    assert.deepEqual([await call(br, '/api/app-payments/import', body), await call(acc, '/api/app-payments/import', body), await call(acc, '/api/app-payments/1/cancel', { reason: 'x' })], [403, 200, 403]);
  } finally { server.close(); }
});

test('moyasar: the fixed text of the tab is translated', () => {
  const read = (f) => fs.readFileSync(path.join(__dirname, '..', 'public', f), 'utf8');
  const ctx = vm.createContext({ localStorage: { getItem: () => 'ar' }, document: { documentElement: {}, addEventListener() {} }, window: {}, navigator: {} });
  vm.runInContext(`${read('i18n.js').split('function translateNode(')[0]}\n${read('i18n-people.js').replace("'use strict';", '')}\n;globalThis.__look = look;`, ctx);
  const src = read('apppayments.js').replace(/<[^<>]*data-noi18n[^<>]*>[^<]*/g, ''), missing = [];
  const texts = [...src.matchAll(/>([^<>{}$`'"=;|\n]*[A-Za-z]{3}[^<>{}$`'"=;|\n]*)</g)].map((m) => m[1]);
  for (const m of src.split('async function AppPayments')[0].matchAll(/^  [A-Z_]+: \['([^']+)', '([^']+)'\]/gm)) texts.push(m[1], m[2]);
  for (const m of src.matchAll(/(?:\[|toast\(|Error\(|apTile\([^,]+(?:\([^)]*\))?, |step\()'([A-Z][^']*[a-z][^']*)'/g)) texts.push(m[1]);
  for (const t of texts) if (t.trim() && ctx.__look(t.trim()) == null) missing.push(t.trim());
  assert.deepEqual([...new Set(missing)], []);
});
