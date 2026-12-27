'use strict';
// Branch POS, stage 4: ZATCA e-invoicing. The tax details, linking a till to ZATCA (with ZATCA's API faked here), the
// signed invoices the till sends, and reporting them. No request reaches ZATCA. All test data is made up and marked TEST.
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { openDb } = require('../src/db');
const POS = require('../src/pos');
const PZ = require('../src/poszatca');
const LA = require('../src/lwauth');
const { tillInvoice, chain } = require('./zatcafake');

const TAX = { env: 'sandbox', vat_number: '399999999900003', crn: '1010010000', name: 'شركة تجريبية TEST', street: 'شارع تجريبي', building: '1234', district: 'حي تجريبي', city: 'الرياض', postal_code: '12345' };
const CSR = '-----BEGIN CERTIFICATE REQUEST-----\nTESTCSR\n-----END CERTIFICATE REQUEST-----\n';
const tok = (text) => Buffer.from(text).toString('base64');

function setup() {
  const { db } = openDb(':memory:');
  const user = (email) => db.prepare('SELECT * FROM users WHERE email=?').get(email);
  const b1 = db.prepare("SELECT b.id, u.email FROM branches b JOIN users u ON u.branch_id=b.id AND u.role='BRANCH' ORDER BY b.id").get();
  const admin = user('admin'), br = user(b1.email);
  const { id, code } = POS.createTerminal(db, admin, { branch_id: b1.id, letter: 'A', name: 'TEST iPad A' });
  const { key } = POS.pair(db, br, { code });
  return { db, admin, br, acc: user('accounts'), id, key, req: { headers: { 'x-pos-terminal': key } } };
}
// a fake ZATCA: answers by path, and remembers what was asked
function fakeZatca(answers) {
  const calls = [];
  const before = global.fetch;
  global.fetch = async (url, init) => {
    const path = url.replace(/^https:\/\/gw-fatoora\.zatca\.gov\.sa\/e-invoicing\/developer-portal/, '');
    calls.push({ path, headers: init.headers, body: JSON.parse(init.body) });
    const a = typeof answers[path] === 'function' ? answers[path](calls.length) : answers[path];
    return { status: a.status, text: async () => JSON.stringify(a.data) };
  };
  return { calls, restore: () => { global.fetch = before; } };
}
const invoice = (icv, over = {}) => tillInvoice(icv, over);
const linkTill = (db, id = 1, env = 'sandbox') => db.prepare("INSERT INTO pos_zatca_units (terminal_id, env, status, token, secret, cert, onboarded_at, updated_at) VALUES (?,?,'READY','TESTtok',?, 'TESTPRODCERT', '2026-12-20T00:00:00.000Z', 'x')").run(id, env, LA._seal(LA._keyOf(db), 'TESTsec'));
const OK = { status: 200, data: { reportingStatus: 'REPORTED', validationResults: { status: 'PASS' } } };
const REFUSED = { status: 400, data: { validationResults: { status: 'ERROR', errorMessages: [{ code: 'X', message: 'TEST refused' }] } } };

test('zatca: the tax details are checked, and only the office sets them', () => {
  const { db, admin } = setup();
  assert.throws(() => PZ.saveSettings(db, admin, { ...TAX, vat_number: '123' }), /15 digits/);
  assert.throws(() => PZ.saveSettings(db, admin, { ...TAX, env: 'core' }), /environment from the list/);
  assert.throws(() => PZ.saveSettings(db, admin, { ...TAX, building: '12' }), /4 digits/);
  assert.throws(() => PZ.saveSettings(db, admin, { ...TAX, crn: '12' }), /10 digits/);
  assert.throws(() => PZ.saveSettings(db, admin, { ...TAX, name: 'TEST First Taste' }), /in Arabic/);
  assert.throws(() => PZ.saveSettings(db, admin, { ...TAX, env: 'production' }), /environment from the list/, 'the real system is not offered');
  const o = PZ.saveSettings(db, admin, TAX);
  assert.ok(o.complete);
  assert.deepEqual(o.envs, ['sandbox', 'simulation']);
  assert.equal(o.units[0].status, 'NONE');
});

test('zatca: a till links to ZATCA (compliance checks, then its certificate); the login stays on the server', async () => {
  const { db, admin, br, id, req } = setup();
  const t = POS.terminalOf(db, br, req);
  await assert.rejects(PZ.onboard(db, br, t, { csr: CSR, otp: '123345' }), /tax details/, 'needs the tax details first');
  PZ.saveSettings(db, admin, TAX);
  await assert.rejects(PZ.onboard(db, br, t, { csr: CSR, otp: '12' }), /6 digits/);
  const z = fakeZatca({
    '/compliance': { status: 200, data: { requestID: 1234567, binarySecurityToken: tok('TESTCOMPLIANCECERT'), secret: 'TESTcsecret' } },
    '/compliance/invoices': { status: 200, data: { validationResults: { status: 'PASS' } } },
    '/production/csids': { status: 200, data: { requestID: 99, binarySecurityToken: tok('TESTPRODCERT'), secret: 'TESTpsecret' } },
  });
  try {
    const a = await PZ.onboard(db, br, t, { csr: CSR, otp: '123345' });
    assert.deepEqual(a, { status: 'COMPLIANCE', cert: 'TESTCOMPLIANCECERT' });
    assert.equal(z.calls[0].headers.OTP, '123345');
    assert.equal(Buffer.from(z.calls[0].body.csr, 'base64').toString(), CSR);
    const row = db.prepare('SELECT * FROM pos_zatca_units WHERE terminal_id=?').get(id);
    assert.ok(!row.compliance_secret.includes('TESTcsecret'), 'the secret is sealed');
    const b = await PZ.checks(db, br, t, { invoices: [invoice(1), invoice(2, { kind: 'credit' })] });
    assert.equal(b.status, 'READY');
    assert.equal(b.cert, 'TESTPRODCERT');
    assert.equal(z.calls[1].headers.Authorization, `Basic ${Buffer.from(`${tok('TESTCOMPLIANCECERT')}:TESTcsecret`).toString('base64')}`);
    assert.deepEqual(z.calls[3].body, { compliance_request_id: '1234567' });
    const boot = POS.bootstrap(db, br, req);
    assert.equal(boot.zatca.unit.status, 'READY');
    assert.equal(boot.zatca.unit.cert, 'TESTPRODCERT');
    assert.equal(boot.zatca.seller.vatNumber, TAX.vat_number);
    assert.ok(!JSON.stringify(boot).includes('secret'), 'ZATCA’s login never goes to the iPad');
  } finally { z.restore(); }
});

test('zatca: a failed compliance check keeps the till waiting and says why', async () => {
  const { db, admin, br, req } = setup();
  PZ.saveSettings(db, admin, TAX);
  const t = POS.terminalOf(db, br, req);
  const z = fakeZatca({
    '/compliance': { status: 200, data: { requestID: 1, binarySecurityToken: tok('C'), secret: 's' } },
    '/compliance/invoices': { status: 400, data: { validationResults: { status: 'ERROR', errorMessages: [{ code: 'BR-KSA-TEST', message: 'TEST wrong total' }] } } },
  });
  try {
    await PZ.onboard(db, br, t, { csr: CSR, otp: '123345' });
    const r = await PZ.checks(db, br, t, { invoices: [invoice(1)] });
    assert.equal(r.status, 'COMPLIANCE');
    assert.deepEqual(r.results[0].messages, ['BR-KSA-TEST TEST wrong total']);
  } finally { z.restore(); }
});

test('zatca: signed invoices come with the sync, are stored once, and are reported in counter order', async () => {
  const { db, admin, br, req } = setup();
  PZ.saveSettings(db, admin, TAX);
  const inv = chain(3);
  const r1 = POS.sync(db, br, req, { invoices: inv });
  assert.deepEqual(r1.accepted.map((x) => x.result), ['added', 'added', 'added']);
  const r2 = POS.sync(db, br, req, { invoices: [inv[0], invoice(2)] });
  assert.equal(r2.accepted[0].result, 'duplicate');
  assert.match(r2.rejected[0].error, /counter 2 is already used/);
  assert.equal(await PZ.reportPending(db), 0, 'nothing is reported before the till is linked');
  linkTill(db);
  let n = 0;
  const z = fakeZatca({ '/invoices/reporting/single': () => (++n === 2 ? REFUSED : OK) });
  try {
    assert.equal(await PZ.reportPending(db), 3);
    assert.deepEqual(z.calls.map((c) => c.body.uuid), inv.map((x) => x.uuid), 'oldest first');
    assert.equal(z.calls[0].headers['Clearance-Status'], '0');
    const rows = PZ.invoices(db);
    assert.deepEqual(rows.map((x) => [x.number, x.status]), [['A3', 'REPORTED'], ['A2', 'REJECTED'], ['A1', 'REPORTED']]);
    assert.equal(await PZ.reportPending(db), 0, 'a refused invoice is not sent again by itself');
    assert.throws(() => PZ.retry(db, admin, rows[1].id), /not sent/, 'the same invoice would be refused again');
  } finally { z.restore(); }
});

test('zatca: a ZATCA outage keeps invoices waiting and tries again later', async () => {
  const { db, admin, br, req } = setup();
  PZ.saveSettings(db, admin, TAX);
  POS.sync(db, br, req, { invoices: [invoice(1)] });
  linkTill(db);
  const z = fakeZatca({ '/invoices/reporting/single': { status: 503, data: {} } });
  try {
    await PZ.reportPending(db);
    const row = db.prepare('SELECT status, tries, next_try_at FROM pos_invoices').get();
    assert.equal(row.status, 'PENDING');
    assert.equal(row.tries, 1);
    assert.ok(Date.parse(row.next_try_at) > Date.now());
    assert.equal(await PZ.reportPending(db), 0, 'not before its time');
  } finally { z.restore(); }
});

test('zatca: a training till’s invoices are kept but never reported', () => {
  const { db, admin, br } = setup();
  PZ.saveSettings(db, admin, TAX);
  const b = db.prepare("SELECT id FROM branches ORDER BY id").get();
  const { code } = POS.createTerminal(db, admin, { branch_id: b.id, letter: 'T', name: 'TEST training', training: true });
  const { key } = POS.pair(db, br, { code });
  POS.sync(db, br, { headers: { 'x-pos-terminal': key } }, { invoices: [invoice(1)] });
  assert.equal(db.prepare('SELECT status FROM pos_invoices').get().status, 'TRAINING');
});

test('zatca: an invoice is reported only to the environment it was signed for, and Send again gives a fresh retry budget', async () => {
  const { db, admin, br, req } = setup();
  PZ.saveSettings(db, admin, TAX);
  const t = POS.terminalOf(db, br, req);
  db.prepare("INSERT INTO pos_zatca_units (terminal_id, env, status, token, secret, cert, updated_at) VALUES (?, 'simulation', 'READY', 'TESTtok', NULL, 'TESTcert', '2026-12-20T00:00:00Z')").run(t.id);
  const inv = invoice(1);
  PZ.saveInvoice(db, br, t, inv);
  db.prepare("UPDATE pos_invoices SET env='sandbox'").run();
  const z = fakeZatca({ '/invoices/reporting/single': { status: 200, data: { reportingStatus: 'REPORTED' } } });
  try {
    assert.equal(await PZ.reportPending(db), 0, 'a sandbox invoice is not sent with the simulation link');
    assert.equal(db.prepare('SELECT status FROM pos_invoices').get().status, 'PENDING');
  } finally { z.restore(); }
  db.prepare("UPDATE pos_invoices SET status='FAILED', tries=20").run();
  const id = db.prepare('SELECT id FROM pos_invoices').get().id;
  PZ.retry(db, admin, id);
  assert.equal(db.prepare('SELECT tries FROM pos_invoices').get().tries, 0);
});

test('zatca: an invoice ZATCA has already counts as reported, and an outage never gives up', async () => {
  const { db, admin, br, req } = setup();
  PZ.saveSettings(db, admin, TAX);
  linkTill(db);
  POS.sync(db, br, req, { invoices: chain(2) });
  db.prepare('UPDATE pos_invoices SET tries=60').run();
  let n = 0;
  const z = fakeZatca({ '/invoices/reporting/single': () => (++n === 1 ? { status: 409, data: {} } : { status: 401, data: {} }) });
  try {
    assert.equal(await PZ.reportPending(db), 2);
    assert.deepEqual(db.prepare('SELECT status FROM pos_invoices ORDER BY icv').all().map((r) => r.status), ['REPORTED', 'PENDING']);
  } finally { z.restore(); }
});

test('zatca: what arrives is checked: a changed invoice, one that does not follow the one before, and one that never came', () => {
  const { db, admin, br, req } = setup();
  PZ.saveSettings(db, admin, TAX);
  const good = chain(2);
  const changed = { ...invoice(3, { pih: good[1].hash }) }; changed.xml = changed.xml.replace('11.50', '1.50');
  POS.sync(db, br, req, { invoices: [good[1], good[0], changed, invoice(4), invoice(7)] }); // 5 and 6 are missing, and the first two came in the wrong order
  assert.deepEqual(db.prepare('SELECT icv, problem FROM pos_invoices ORDER BY icv').all().map((r) => [r.icv, r.problem]), [[1, null], [2, null], [3, 'HASH'], [4, 'CHAIN'], [7, null]]);
  assert.deepEqual(PZ.overview(db).missing.map((m) => [m.letter, m.n]), [['A', 2]]);
  assert.equal(db.prepare('SELECT issued_at FROM pos_invoices WHERE icv=1').get().issued_at, '2026-12-24T10:00:00.000Z');
  assert.throws(() => db.prepare("UPDATE pos_invoices SET xml='x' WHERE icv=1").run(), /never changed/);
  assert.throws(() => db.prepare('DELETE FROM pos_invoices WHERE icv=1').run(), /never deleted/);
  const last = PZ.forTill(db, POS.terminalOf(db, br, req)).last;
  assert.deepEqual([last.icv, last.hash.length], [7, 44], 'a till linked again goes on from here');
});

test('zatca: the till issues a refused invoice again, with a new number, and the refused one is closed', async () => {
  const { db, admin, br, req } = setup();
  PZ.saveSettings(db, admin, TAX);
  linkTill(db);
  const sale = invoice(1, { lines: [['TEST Burger', 2, 1150], ['TEST Fries', 1, 700]], discountH: 300 });
  POS.sync(db, br, req, { invoices: [sale] });
  const z = fakeZatca({ '/invoices/reporting/single': (n) => (n === 1 ? REFUSED : OK) });
  try {
    await PZ.reportPending(db);
    const row = PZ.invoices(db)[0];
    assert.equal(POS.bootstrap(db, br, req).zatca.reissue.length, 0, 'only when the office asks');
    PZ.reissue(db, admin, row.id);
    const [d] = POS.bootstrap(db, br, req).zatca.reissue;
    assert.deepEqual([d.uuid, d.number, d.kind, d.discountH, d.paymentCode, d.issuedAt], [sale.uuid, 'A1-C', 'invoice', 300, '10', '2026-12-24T10:00:00.000Z']);
    assert.deepEqual(d.lines, [{ name: 'TEST Burger', qty: 2, unitPriceH: 1150 }, { name: 'TEST Fries', qty: 1, unitPriceH: 700 }]);
    POS.sync(db, br, req, { invoices: [invoice(2, { pih: sale.hash, number: 'A1-C', replaces: sale.uuid })] });
    assert.equal(POS.bootstrap(db, br, req).zatca.reissue.length, 0);
    await PZ.reportPending(db);
    assert.deepEqual(PZ.overview(db).counts, { REPORTED: 1 });
    assert.equal(PZ.invoices(db)[1].replaced_by_number, 'A1-C');
    assert.throws(() => PZ.reissue(db, admin, row.id), /refused/);
  } finally { z.restore(); }
});

test('zatca: the archive gives a period’s invoices under ZATCA’s file names', () => {
  const { db, admin, br, req } = setup();
  PZ.saveSettings(db, admin, TAX);
  const [a, b] = chain(2), other = invoice(3, { pih: b.hash, at: '2026-12-25T22:30:00.000Z' }); // 01:30 on the 26th in Riyadh
  POS.sync(db, br, req, { invoices: [a, b, other] });
  assert.deepEqual(PZ.archive(db, { from: '2026-12-24', to: '2026-12-24' }), { from: '2026-12-24', to: '2026-12-24', count: 2, parts: 1 });
  assert.equal(PZ.archive(db, { from: '2026-12-25', to: '2026-12-25' }).count, 0);
  const f = PZ.archive(db, { from: '2026-12-24', to: '2026-12-26', part: '1' });
  assert.equal(f.name, 'e-invoices_2026-12-24_2026-12-26.zip');
  const names = [], texts = []; // read the zip back
  for (let p = 0; f.download.readUInt32LE(p) === 0x04034b50;) {
    const size = f.download.readUInt32LE(p + 18), len = f.download.readUInt16LE(p + 26), at = p + 30 + len;
    names.push(f.download.toString('utf8', p + 30, at)); texts.push(require('node:zlib').inflateRawSync(f.download.subarray(at, at + size)).toString());
    p = at + size;
  }
  assert.deepEqual(names, ['399999999900003_20261224T130000_A1.xml', '399999999900003_20261224T130000_A2.xml', '399999999900003_20261226T013000_A3.xml']);
  assert.equal(texts[2], other.xml);
  assert.throws(() => PZ.archive(db, { from: '2026-12-24', to: '2026-12-24', part: '2' }), /No invoices/);
});

test('zatca: the real system is offered only when the server is told so, and is not left while real invoices wait', () => {
  const { db, admin, br, req } = setup();
  process.env.ZATCA_LIVE = '1';
  try {
    assert.deepEqual(PZ.saveSettings(db, admin, { ...TAX, env: 'production' }).envs, ['sandbox', 'simulation', 'production']);
    linkTill(db, 1, 'production');
    POS.sync(db, br, req, { invoices: [invoice(1)] });
    assert.throws(() => PZ.saveSettings(db, admin, TAX), /waiting to be reported/);
  } finally { delete process.env.ZATCA_LIVE; }
});

test('zatca: items the tills sell with no Arabic name are listed', () => {
  const { db } = setup();
  const put = db.prepare("INSERT INTO lw_menu_items (menu_item_id, name_en, name_ar, prices, seen_at) VALUES (?,?,?,?, 'x')");
  put.run('1', 'TEST Burger', 'برجر', '[{"price":10}]'); put.run('2', 'TEST Fries', 'Fries', '[{"price":5}]'); put.run('3', 'TEST not sold', null, '[]');
  assert.deepEqual(PZ.overview(db).names, { count: 1, first: ['TEST Fries'] });
});

test('zatca: an invoice from another environment is left alone: a test sale never becomes a real one', () => {
  const { db, admin, br, req } = setup();
  PZ.saveSettings(db, admin, TAX);
  linkTill(db);
  POS.sync(db, br, req, { invoices: chain(2) });
  const [a, b] = db.prepare('SELECT id FROM pos_invoices ORDER BY icv').all();
  db.prepare("UPDATE pos_invoices SET status='REJECTED', reissue_at='x' WHERE id=?").run(a.id);
  db.prepare("UPDATE pos_invoices SET status='REJECTED' WHERE id=?").run(b.id);
  process.env.ZATCA_LIVE = '1';
  try {
    PZ.saveSettings(db, admin, { ...TAX, env: 'production' });
    db.prepare("UPDATE pos_zatca_units SET env='production', status='READY'").run();
    assert.equal(POS.bootstrap(db, br, req).zatca.reissue.length, 0, 'one asked for before the change is not issued after it');
    assert.throws(() => PZ.reissue(db, admin, b.id), /another ZATCA environment/);
    assert.deepEqual(PZ.invoices(db).map((r) => r.old_env), [true, true]);
    assert.equal(require('../src/tillwatch').einvoices(db).stuck.length, 0, 'and it is not listed as something to do');
    // numbers go on from the test invoices: only what is missing after them is missed, and an invoice says itself where it was signed
    const last = db.prepare('SELECT hash FROM pos_invoices WHERE icv=2').get().hash;
    POS.sync(db, br, req, { invoices: [{ ...invoice(4, { pih: last }), env: 'production' }, { ...invoice(3, { pih: last }), env: 'sandbox' }] });
    assert.deepEqual(db.prepare('SELECT icv, env FROM pos_invoices WHERE icv>2 ORDER BY icv').all().map((r) => [r.icv, r.env]), [[3, 'sandbox'], [4, 'production']]);
    assert.equal(PZ.missing(db).length, 0);
    POS.sync(db, br, req, { invoices: [{ ...invoice(7), env: 'production' }] });
    assert.equal(PZ.missing(db)[0].n, 2);
    // a real one ZATCA refused has to be finished before the office leaves the real system
    db.prepare("UPDATE pos_invoices SET status='REPORTED' WHERE icv>2").run();
    db.prepare("UPDATE pos_invoices SET env='production' WHERE id=?").run(b.id);
    assert.throws(() => PZ.saveSettings(db, admin, TAX), /Finish them first/);
    PZ.saveSettings(db, admin, { ...TAX, env: 'production', vat_number: '399999999800003' }); // but a wrong VAT number can be corrected
  } finally { delete process.env.ZATCA_LIVE; }
});

test('zatca: a linked till goes on signing when the details were saved before they had to be in Arabic', () => {
  const { db, admin, br, req } = setup();
  PZ.saveSettings(db, admin, TAX);
  db.prepare("UPDATE pos_zatca_settings SET name='TEST First Taste'").run();
  assert.equal(POS.bootstrap(db, br, req).zatca.ready, false, 'a new till waits for the details');
  linkTill(db);
  assert.equal(POS.bootstrap(db, br, req).zatca.ready, true);
  assert.equal(PZ.overview(db).complete, false, 'and the office is told');
});
