'use strict';
// Invoices to companies, cleared by ZATCA before they are given to the customer. ZATCA's API is faked here: no request
// reaches it. All test data is made up and marked TEST.
const test = require('node:test');
const assert = require('node:assert/strict');
const { openDb } = require('../src/db');
const S = require('../src/services');
const AR = require('../src/receivables');
const DS = require('../src/directsales');
const EI = require('../src/einvoice');
const PZ = require('../src/poszatca');
const X = require('../src/zatcaxml');

const TAX = { env: 'sandbox', vat_number: '399999999900003', crn: '1010010000', name: 'شركة تجريبية TEST', street: 'شارع تجريبي', building: '1234', district: 'حي تجريبي', city: 'الرياض', postal_code: '12345' };
const BUYER = { name: 'TEST Company', name_ar: 'شركة المشتري TEST', vat_number: '311111111100003', cr_number: '1010123456', street: 'طريق الملك', building: '4321', district: 'العليا', city: 'الرياض', postal_code: '54321', credit_days: 30 };
// a certificate made for this test (not ZATCA's), only for its form
const CERT = 'MIIBzDCCAXKgAwIBAgIUHlTMdsJ3kC6paAKUPkSeH5TlzjkwCgYIKoZIzj0EAwIwPTELMAkGA1UEBhMCU0ExFTATBgNVBAoMDFRFU1QgbWFkZSB1cDEXMBUGA1UEAwwOVEVTVC1OT1QtWkFUQ0EwHhcNMjYxMjI3MDUzODU3WhcNMzYxMjI0MDUzODU3WjA9MQswCQYDVQQGEwJTQTEVMBMGA1UECgwMVEVTVCBtYWRlIHVwMRcwFQYDVQQDDA5URVNULU5PVC1aQVRDQTBWMBAGByqGSM49AgEGBSuBBAAKA0IABFHcJfmDT2f+u0woukWaEkrWdO1uxqOUSL1pqafoCdt3yuJHQxwKzCCQMaGJLNFK8K/ivxEDyCGvnCjJDYucjrujUzBRMB0GA1UdDgQWBBS2S0bd31fngdCLlfUztDSlIpfSUjAfBgNVHSMEGDAWgBS2S0bd31fngdCLlfUztDSlIpfSUjAPBgNVHRMBAf8EBTADAQH/MAoGCCqGSM49BAMCA0gAMEUCIQCWQY1u8O5TfKREG6FYUowTDfU7I+dgfy6qp1pheFxKVQIgWRrBJGNp+2CWLms8Cz3FKMpXH8LpohjDMSVDzltIwh0=';
const b64 = (t) => Buffer.from(t).toString('base64'), xmlOf = (call) => Buffer.from(call.body.invoice, 'base64').toString('utf8');

const REFUSED = { status: 400, data: { validationResults: { status: 'ERROR', errorMessages: [{ code: 'BR-TEST', message: 'TEST refused' }] } } };
/** A fake ZATCA: clears what it gets (its stamp is a new QR code), unless `answer` says otherwise for that invoice. */
function fakeZatca() {
  const calls = [], before = global.fetch, z = { calls, answer: null, restore: () => { global.fetch = before; } };
  global.fetch = async (url, init) => {
    const u = new URL(url), path = u.pathname.replace(/^\/e-invoicing\/[a-z-]+/, ''), call = { path, env: u.pathname.split('/')[2], headers: init.headers, body: JSON.parse(init.body) };
    calls.push(call);
    // as the real one: a seller may not invoice itself
    const vats = call.body.invoice ? [...xmlOf(call).matchAll(/<cbc:CompanyID>(\d{15})</g)].map((m) => m[1]) : [];
    const a = z.answer?.(call) || (vats.length > 1 && vats[0] === vats[1] ? REFUSED : null) || (path === '/compliance' || path === '/production/csids' ? { status: 200, data: { requestID: 12, binarySecurityToken: b64(CERT), secret: 'TESTsecret' } }
      : path === '/compliance/invoices' ? { status: 200, data: { validationResults: { status: 'PASS' } } }
        : { status: 200, data: { clearanceStatus: 'CLEARED', clearedInvoice: b64(xmlOf(call).replace(/(<cbc:ID>QR<\/cbc:ID>[\s\S]*?<cbc:EmbeddedDocumentBinaryObject[^>]*>)[^<]*/, `$1${b64('TEST stamped by ZATCA')}`)), validationResults: { status: 'PASS' } } });
    if (a instanceof Error) throw a;
    return { status: a.status, text: async () => JSON.stringify(a.data ?? null) };
  };
  z.sent = () => calls.filter((c) => c.path === '/invoices/clearance/single' || c.path === '/invoices/reporting/single');
  return z;
}
async function setup(t, { env = 'production', link = true } = {}) {
  const { db } = openDb(':memory:'), z = fakeZatca();
  process.env.ZATCA_LIVE = '1';
  t.after(() => { delete process.env.ZATCA_LIVE; z.restore(); db.close(); });
  const user = (email) => db.prepare('SELECT * FROM users WHERE email=?').get(email);
  const x = { db, z, admin: user('admin'), acc: user('accounts'), cfo: user('cfo'), mgr: user('warehouse') };
  PZ.saveSettings(db, x.admin, { ...TAX, env });
  if (link) { await EI.link(db, x.admin, { otp: '123345' }); z.calls.length = 0; }
  x.buyer = AR.saveCustomer(db, x.acc, null, BUYER);
  x.sell = (over = {}) => AR.createInvoice(db, x.acc, { customer_id: x.buyer.id, date: S.today(), lines: [{ description: 'TEST catering', quantity: 2, unit_price: '100' }], ...over });
  x.look = (id, u = x.acc) => AR.getInvoice(db, u, id);
  return x;
}

const line = (db, u) => require('../src/fixfirst').list(db, u).lines.find((l) => l.key === 'EINVOICES');

test('company invoices: linking makes the key and request here, passes the three checks and keeps the secrets sealed', async (t) => {
  const { db, z, admin } = await setup(t, { link: false });
  assert.equal(EI.mode(db), 'off');
  await assert.rejects(EI.link(db, admin, { otp: '12' }), /6 digits/);
  const o = await EI.link(db, admin, { otp: '123345' });
  assert.equal(o.company.status, 'READY');
  assert.equal(o.company.cert_ends_at.slice(0, 4), '2036');
  assert.deepEqual(z.calls.map((c) => c.path), ['/compliance', '/compliance/invoices', '/compliance/invoices', '/compliance/invoices', '/production/csids']);
  assert.match(Buffer.from(z.calls[0].body.csr, 'base64').toString(), /BEGIN CERTIFICATE REQUEST/);
  for (const c of z.calls.slice(1, 4)) assert.match(xmlOf(c), /name="0100000"/, 'a full tax invoice');
  const u = db.prepare('SELECT * FROM zatca_company_unit').get();
  assert.ok(!u.private_key.includes('PRIVATE KEY') && !u.secret.includes('TESTsecret'), 'sealed');
  assert.ok(!JSON.stringify(o).includes('TESTsecret') && !JSON.stringify(o).includes('PRIVATE'));
  assert.equal(EI.mode(db), 'real');
  const W = require('../src/tillwatch'), warned = (at) => W.findings(db, { nowMs: Date.parse(at) }).filter((x) => x.rule === 'EINV_CERT').map((x) => [x.subject ?? x.issue_key, x.severity]);
  assert.deepEqual(warned('2036-10-01'), []);
  assert.deepEqual(warned('2036-12-04'), [['EINV_CERT:office', 'WARN']], 'told a month before its certificate ends');
  assert.deepEqual(warned('2036-12-23'), [['EINV_CERT:office', 'HIGH']]);
  z.answer = (c) => (c.path === '/compliance/invoices' ? REFUSED : null);
  await assert.rejects(EI.link(db, admin, { otp: '123345' }), /did not accept the test invoice: BR-TEST TEST refused/);
  assert.equal(EI.mode(db), 'real', 'a failed attempt leaves the present link as it is');
});

test('company invoices: each one is signed in order when it is saved, cleared by ZATCA, and never changed or deleted', async (t) => {
  const { db, z, sell, look, acc, cfo } = await setup(t);
  const a = sell({ einvoice_no: 'TYPED-1', lines: [{ description: 'TEST catering', quantity: 2, unit_price: '100' }] }), b = sell({ lines: [{ description: 'وجبات', quantity: 3, unit_price: '0.33' }, { description: 'خدمة', quantity: 1, unit_price: '0.34' }] });
  assert.equal(a.einvoice_no, null, 'ZATCA clears it under its own number');
  assert.equal(look(a.id).zatca.status, 'PENDING');
  assert.equal(look(a.id).zatca.html, null, 'not given to the customer before ZATCA clears it');
  assert.equal([a.id, b.id].every((id) => !look(id, cfo).can.cancel), true, 'sent: credited, never cancelled');
  assert.throws(() => AR.cancelInvoice(db, cfo, a.id, { reason: 'x' }), /credit note instead/);
  assert.equal(b.vat_h, 20, 'VAT on the sum (1.33 x 15%), as ZATCA works it out');
  assert.equal(await EI.clearPending(db), 2);
  const docs = db.prepare('SELECT * FROM zatca_docs ORDER BY id').all(), sent = z.sent();
  assert.deepEqual(docs.map((d) => [d.icv, d.number, d.status]), [[1, a.number, 'CLEARED'], [2, b.number, 'CLEARED']]);
  assert.equal(sent[0].headers['Clearance-Status'], '1');
  assert.equal(sent[0].env, 'core');
  assert.ok(xmlOf(sent[0]).includes(X.FIRST_PIH) && xmlOf(sent[1]).includes(docs[0].hash), 'each holds the hash of the one before it');
  assert.match(xmlOf(sent[0]), /صنف TEST catering/, 'the name of what was sold is in Arabic too');
  const v = look(a.id).zatca;
  assert.equal(v.status, 'CLEARED');
  for (const w of ['فاتورة ضريبية', 'Tax invoice', 'شركة المشتري TEST', '311111111100003', '230.00', '<svg']) assert.ok(v.html.includes(w), w);
  assert.ok(!v.html.includes('Test only'));
  assert.equal(docs[0].qr, b64('TEST stamped by ZATCA'), 'the QR code is of the file ZATCA stamped');
  assert.match(EI.xmlFile(db, a.id).name, /^399999999900003_\d{8}T\d{6}_CI-/);
  assert.throws(() => db.prepare('UPDATE zatca_docs SET xml=? WHERE id=1').run('x'), /never changed/);
  assert.throws(() => db.prepare('DELETE FROM zatca_docs').run(), /delete/i);
  assert.equal(AR.listInvoices(db, acc, {}).find((i) => i.id === a.id).zatca.status, 'CLEARED');
  const all = PZ.archive(db, {});
  assert.equal(all.count, 2, 'in the archive of the period');
  assert.ok(PZ.archive(db, { part: 1 }).download.length > 500);
  assert.equal(await EI.clearPending(db), 0);
});

test('company invoices: what ZATCA would refuse is said before the invoice is saved', async (t) => {
  const { db, acc, sell } = await setup(t);
  assert.throws(() => sell({ lines: [{ description: 'x', quantity: 1, unit_price: '10', vat_rate: '0' }] }), /15% VAT/);
  assert.throws(() => sell({ date: S.addDays(S.today(), 1) }), /future/);
  const self = AR.saveCustomer(db, acc, null, { ...BUYER, name: 'TEST ourselves', vat_number: TAX.vat_number });
  assert.throws(() => sell({ customer_id: self.id }), /our own VAT number/);
  const bare = AR.saveCustomer(db, acc, null, { name: 'TEST bare', vat_number: '311111111100004' });
  assert.throws(() => sell({ customer_id: bare.id }), /Arabic name, a VAT number that starts and ends with 3, street, building number, district, city, postal code/);
  for (const [k, v, re] of [['building', '12', /4 digits/], ['postal_code', '1', /5 digits/], ['name_ar', 'Latin', /in Arabic/], ['id_type', 'XX', /from the list/], ['id_type', 'NAT', /both/]]) assert.throws(() => AR.saveCustomer(db, acc, bare.id, { ...BUYER, [k]: v }), re, k);
  assert.throws(() => AR.saveCustomer(db, acc, bare.id, { ...BUYER, id_type: 'NAT', id_no: '12' }), /10 digits/);
  // without a VAT number: another ID
  const noVat = { ...BUYER, name: 'TEST no VAT', vat_number: '', cr_number: '' };
  const row = (r) => db.prepare('SELECT * FROM customers WHERE id=?').get(r.id);
  assert.deepEqual(EI.missingOf(row(AR.saveCustomer(db, acc, null, noVat))), ['VAT number, or another ID number']);
  const p = AR.saveCustomer(db, acc, null, { ...noVat, name: 'TEST person', id_type: 'NAT', id_no: '1012345678' });
  assert.equal(EI.missingOf(row(p)), null);
  // an older phone app does not send the new details: they stay
  const kept = row(AR.saveCustomer(db, acc, p.id, { name: 'TEST renamed', credit_days: 5 }));
  assert.deepEqual([kept.name, kept.name_ar, kept.id_no, kept.city], ['TEST renamed', BUYER.name_ar, '1012345678', BUYER.city]);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM cust_invoices').get().n, 0);
});

test('company invoices: refused by ZATCA, the details are put right and a new document is sent under the same number', async (t) => {
  const { db, z, acc, cfo, buyer, sell, look } = await setup(t);
  z.answer = () => REFUSED;
  const i = sell();
  await EI.clearPending(db);
  let v = look(i.id).zatca;
  assert.deepEqual([v.status, v.can_send, v.messages[0], v.html], ['REJECTED', true, 'BR-TEST TEST refused', null]);
  assert.equal(look(i.id, cfo).zatca.can_send, false, 'accounts send it');
  assert.equal(look(i.id, cfo).can.cancel, true, 'a refused invoice was not issued');
  assert.deepEqual(EI.stuck(db).map((s) => s.number), [i.number]);
  assert.equal(line(db, cfo)?.names[0], i.number, 'on top of the home page');
  assert.deepEqual([look(i.id).can.credit, look(i.id, cfo).can.cancel], [false, true], 'not issued: cancelled, not credited');
  assert.ok(db.prepare("SELECT 1 FROM notifications WHERE user_id=? AND title=?").get(acc.id, `ZATCA refused ${i.number}`));
  assert.throws(() => AR.createCredit(db, acc, i.id, { reason: 'x', lines: [{ description: 'x', quantity: 1, unit_price: '10' }] }), /refused/);
  z.answer = null;
  AR.saveCustomer(db, acc, buyer.id, { ...BUYER, street: 'شارع جديد' });
  EI.sendAgain(db, acc, i.id);
  await EI.clearPending(db);
  const docs = db.prepare('SELECT * FROM zatca_docs ORDER BY id').all();
  assert.deepEqual(docs.map((d) => [d.icv, d.number, d.status, d.replaced_by]), [[1, i.number, 'REJECTED', docs[1].uuid], [2, i.number, 'CLEARED', null]]);
  assert.match(xmlOf(z.sent().at(-1)), /شارع جديد/);
  assert.deepEqual(EI.stuck(db), []);
  assert.throws(() => EI.sendAgain(db, acc, i.id), /cannot be sent/);
});

test('company invoices: no answer is asked again later, once; already accepted, a warning and clearance switched off are all fine', async (t) => {
  const { db, z, sell, look } = await setup(t);
  const i = sell(), due = () => db.prepare("UPDATE zatca_docs SET next_try_at=NULL WHERE status='PENDING'").run();
  z.answer = () => new Error('TEST offline');
  // two runs at the same moment (the minute job and a person): only one sends it
  assert.deepEqual((await Promise.all([EI.clearPending(db), EI.clearPending(db)])).sort(), [0, 1]);
  assert.equal(z.sent().length, 1);
  assert.equal(look(i.id).zatca.status, 'PENDING');
  assert.match(look(i.id).zatca.messages[0], /could not be reached/);
  assert.equal(await EI.clearPending(db), 0, 'not before its next try');
  z.answer = () => ({ status: 409, data: null }); due();
  await EI.clearPending(db);
  assert.equal(look(i.id).zatca.status, 'CLEARED', 'ZATCA has it already');
  assert.ok(look(i.id).zatca.html.includes('<svg'), 'printed with our own signed QR code');
  const j = sell(); z.answer = () => ({ status: 202, data: { validationResults: { status: 'WARNING', warningMessages: [{ code: 'W', message: 'TEST warning' }] } } });
  await EI.clearPending(db);
  assert.equal(look(j.id).zatca.status, 'WARNING');
  const k = sell(); z.answer = (c) => (c.path === '/invoices/clearance/single' ? { status: 303, data: null } : { status: 200, data: { reportingStatus: 'REPORTED', validationResults: { status: 'PASS' } } });
  await EI.clearPending(db);
  assert.equal(look(k.id).zatca.status, 'CLEARED');
  assert.deepEqual(z.sent().slice(-2).map((c) => [c.path, c.headers['Clearance-Status']]), [['/invoices/clearance/single', '1'], ['/invoices/reporting/single', '0']]);
});

test('company invoices: a credit note names its invoice, waits for its clearance, and the last part closes the invoice exactly', async (t) => {
  const { db, z, acc, sell, look } = await setup(t);
  const i = sell({ lines: [{ description: 'TEST', quantity: 3, unit_price: '0.33' }] }); // 0.99 + 0.15
  const part = (over = {}) => AR.createCredit(db, acc, i.id, { reason: 'مرتجع TEST', lines: [{ description: 'TEST', quantity: 1, unit_price: '0.33', ...over }] });
  assert.throws(() => part(), /has not cleared/);
  await EI.clearPending(db);
  assert.throws(() => part({ vat_rate: '0' }), /15% VAT/);
  const c = [part(), part(), part()];
  assert.deepEqual(c.map((x) => x.vat_h), [5, 5, 5]);
  assert.equal(look(i.id).open_h, 0);
  await EI.clearPending(db);
  const x = xmlOf(z.sent()[1]);
  for (const w of ['name="0100000">381<', `<cbc:ID>${i.number}</cbc:ID>`, 'مرتجع TEST']) assert.ok(x.includes(w), w);
  assert.ok(look(c[0].id).zatca.html.includes('إشعار دائن'));
  // 0.04 has no VAT to show on its own: what is left over goes into the last credit note, as rounding on ZATCA's document
  const j = sell({ lines: [{ description: 'TEST', quantity: 1, unit_price: '0.07' }] });
  await EI.clearPending(db);
  AR.createCredit(db, acc, j.id, { reason: 'TEST', lines: [{ description: 'TEST', quantity: 1, unit_price: '0.03' }] });
  const last = AR.createCredit(db, acc, j.id, { reason: 'TEST', lines: [{ description: 'TEST', quantity: 1, unit_price: '0.04' }] });
  assert.equal(look(j.id).open_h, 0);
  await EI.clearPending(db);
  assert.equal(look(last.id).zatca.status, 'CLEARED');
});

test('company invoices: credited in many small parts, ZATCA’s documents add up to the invoice exactly', async (t) => {
  const { db, z, acc, sell, look } = await setup(t);
  for (const price of ['0.03', '0.04']) { // VAT of one part alone rounds to nothing, or up to a halala
    const i = sell({ lines: [{ description: 'TEST', quantity: 20, unit_price: price }] });
    await EI.clearPending(db);
    const from = z.sent().length;
    for (let n = 0; n < 20; n++) AR.createCredit(db, acc, i.id, { reason: 'TEST', lines: [{ description: 'TEST', quantity: 1, unit_price: price }] });
    assert.equal(look(i.id).open_h, 0);
    while (await EI.clearPending(db));
    const xmls = z.sent().slice(from).map(xmlOf), of = (x, tag) => Math.round(Number(x.match(new RegExp(`<cbc:${tag} currencyID="SAR">([^<]+)`))?.[1] || 0) * 100);
    assert.equal(xmls.length, 20);
    assert.equal(xmls.reduce((n, x) => n + of(x, 'PayableAmount'), 0), i.total_h);
    for (const x of xmls) assert.equal(of(x, 'TaxInclusiveAmount') + of(x, 'PayableRoundingAmount'), of(x, 'PayableAmount'));
  }
});

test('company invoices: an invoice from before the link is credited from here against its number in the other system', async (t) => {
  const { db, z, admin, acc, sell, look } = await setup(t, { link: false });
  const old = sell({ einvoice_no: 'OLD-7' }), bare = sell();
  assert.equal(db.prepare('SELECT COUNT(*) n FROM zatca_docs').get().n, 0);
  await EI.link(db, admin, { otp: '123345' });
  assert.equal(look(old.id).zatca.can_send, false, 'already issued elsewhere');
  assert.equal(look(bare.id).zatca.can_send, true);
  AR.createCredit(db, acc, old.id, { reason: 'TEST', lines: [{ description: 'TEST', quantity: 1, unit_price: '10' }] });
  EI.sendAgain(db, acc, bare.id);
  await EI.clearPending(db);
  assert.match(xmlOf(z.sent()[0]), /<cbc:ID>OLD-7<\/cbc:ID>/);
  assert.equal(look(bare.id).zatca.status, 'CLEARED');
});

test('company invoices: one from before the link with a line not at 15% VAT stays with the other system, and so does its credit note', async (t) => {
  const { db, admin, acc, sell, look } = await setup(t, { link: false });
  const old = sell({ lines: [{ description: 'TEST meals', quantity: 1, unit_price: '100' }, { description: 'TEST exempt', quantity: 1, unit_price: '50', vat_rate: '0' }] });
  await EI.link(db, admin, { otp: '123345' });
  const v = look(old.id).zatca;
  assert.deepEqual([v.elsewhere, v.can_send], [true, false]);
  assert.throws(() => EI.sendAgain(db, acc, old.id), /cannot be sent/);
  const cn = (no) => AR.createCredit(db, acc, old.id, { reason: 'TEST', einvoice_no: no, lines: [{ description: 'TEST', quantity: 1, unit_price: '10' }] });
  assert.throws(() => cn(''), /type its number here/);
  const c = cn('CN-OTHER-1');
  assert.equal(c.einvoice_no, 'CN-OTHER-1');
  assert.equal(look(c.id).zatca.can_send, false);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM zatca_docs').get().n, 0, 'nothing goes to ZATCA from here');
});

test('company invoices: linked to a test system nothing changes for accounts, and a test never counts as real', async (t) => {
  const { db, z, admin, acc, cfo, sell, look } = await setup(t, { env: 'simulation' });
  assert.equal(EI.mode(db), 'test');
  const i = sell({ einvoice_no: 'OTHER-1' });
  assert.equal(i.einvoice_no, 'OTHER-1');
  await EI.clearPending(db);
  assert.equal(z.sent()[0].env, 'simulation');
  const v = look(i.id).zatca;
  assert.ok(v.test && v.status === 'CLEARED' && v.html.includes('Test only: not a tax invoice'));
  assert.equal(look(i.id, cfo).can.cancel, true, 'a test binds nobody');
  const bare = AR.saveCustomer(db, acc, null, { name: 'TEST bare' });
  const j = sell({ customer_id: bare.id });
  assert.deepEqual([look(j.id).zatca.status, look(j.id).zatca.missing[0]], [null, 'Arabic name'], 'saved, without a test document');
  assert.deepEqual(EI.stuck(db), []);
  // the real system: linked again; the counter of the test system does not carry over
  const o = PZ.saveSettings(db, admin, { ...TAX, env: 'production' });
  assert.equal(o.company.status, 'NONE');
  await EI.link(db, admin, { otp: '123345' });
  assert.equal(look(i.id).zatca.status, null, 'the test no longer shows');
  const k = sell();
  assert.throws(() => PZ.saveSettings(db, admin, { ...TAX, env: 'simulation' }), /waiting for ZATCA/);
  await EI.clearPending(db);
  assert.equal(db.prepare("SELECT icv FROM zatca_docs WHERE env='production'").get().icv, 1);
  assert.equal(look(k.id).zatca.test, false);
});

test('company invoices: the day after the 15th of the next month is too late', () => {
  assert.equal(EI.lastDay('2026-12-27'), '2027-01-15');
  assert.equal(EI.lastDay('2026-01-31'), '2026-02-15');
});
