'use strict';
// Branch POS, stage 4: ZATCA e-invoicing. The tax details, linking a till to ZATCA (with ZATCA's API faked here), the
// signed invoices the till sends, and reporting them. No request reaches ZATCA. All test data is made up and marked TEST.
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { openDb } = require('../src/db');
const POS = require('../src/pos');
const PZ = require('../src/poszatca');

const TAX = { env: 'sandbox', vat_number: '399999999900003', crn: '1010010000', name: 'TEST First Taste', street: 'TEST Street', building: '1234', district: 'TEST District', city: 'Riyadh', postal_code: '12345' };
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
const invoice = (icv, over = {}) => ({ uuid: crypto.randomUUID(), kind: 'invoice', number: `A${icv}`, icv, hash: crypto.createHash('sha256').update(`TEST${icv}`).digest('base64'),
  xml: `<?xml version="1.0" encoding="UTF-8"?>\n<Invoice>TEST ${icv}</Invoice>`, ...over });

test('zatca: the tax details are checked, and only the office sets them', () => {
  const { db, admin } = setup();
  assert.throws(() => PZ.saveSettings(db, admin, { ...TAX, vat_number: '123' }), /15 digits/);
  assert.throws(() => PZ.saveSettings(db, admin, { ...TAX, env: 'core' }), /sandbox or the simulation/);
  assert.throws(() => PZ.saveSettings(db, admin, { ...TAX, building: '12' }), /4 digits/);
  const o = PZ.saveSettings(db, admin, TAX);
  assert.ok(o.complete);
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
  const inv = [invoice(1), invoice(2), invoice(3)];
  const r1 = POS.sync(db, br, req, { invoices: inv });
  assert.deepEqual(r1.accepted.map((x) => x.result), ['added', 'added', 'added']);
  const r2 = POS.sync(db, br, req, { invoices: [inv[0], invoice(2)] });
  assert.equal(r2.accepted[0].result, 'duplicate');
  assert.match(r2.rejected[0].error, /counter 2 is already used/);
  assert.equal(await PZ.reportPending(db), 0, 'nothing is reported before the till is linked');
  db.prepare("INSERT INTO pos_zatca_units (terminal_id, env, status, token, secret, cert, updated_at) VALUES (1,'sandbox','READY','TESTtok',?, 'TESTPRODCERT', 'x')").run(require('../src/lwauth')._seal(require('../src/lwauth')._keyOf(db), 'TESTsec'));
  let n = 0;
  const z = fakeZatca({ '/invoices/reporting/single': () => (++n === 2 ? { status: 400, data: { validationResults: { status: 'ERROR', errorMessages: [{ code: 'X', message: 'TEST refused' }] } } } : { status: 200, data: { reportingStatus: 'REPORTED', validationResults: { status: 'PASS' } } }) });
  try {
    assert.equal(await PZ.reportPending(db), 3);
    assert.deepEqual(z.calls.map((c) => c.body.uuid), inv.map((x) => x.uuid), 'oldest first');
    assert.equal(z.calls[0].headers['Clearance-Status'], '0');
    const rows = PZ.invoices(db);
    assert.deepEqual(rows.map((x) => [x.number, x.status]), [['A3', 'REPORTED'], ['A2', 'REJECTED'], ['A1', 'REPORTED']]);
    assert.equal(await PZ.reportPending(db), 0, 'a refused invoice is not sent again by itself');
    PZ.retry(db, admin, rows[1].id);
    assert.equal(await PZ.reportPending(db), 1);
  } finally { z.restore(); }
});

test('zatca: a ZATCA outage keeps invoices waiting and tries again later', async () => {
  const { db, admin, br, req } = setup();
  PZ.saveSettings(db, admin, TAX);
  POS.sync(db, br, req, { invoices: [invoice(1)] });
  db.prepare("INSERT INTO pos_zatca_units (terminal_id, env, status, token, secret, updated_at) VALUES (1,'sandbox','READY','t',?, 'x')").run(require('../src/lwauth')._seal(require('../src/lwauth')._keyOf(db), 's'));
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
