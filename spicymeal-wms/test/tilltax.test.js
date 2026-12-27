'use strict';
// The full tax invoice of a sale at the till to a company: made when the sale arrives, cleared by ZATCA, and lowered by a credit
// note for a void or a refund. ZATCA's API is faked here: no request reaches it. All test data is made up and marked TEST.
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { openDb } = require('../src/db');
const POS = require('../src/pos');
const AR = require('../src/receivables');
const EI = require('../src/einvoice');
const PZ = require('../src/poszatca');
const TX = require('../src/tilltax');

const TAX = { env: 'production', vat_number: '399999999900003', crn: '1010010000', name: 'شركة تجريبية TEST', street: 'شارع تجريبي', building: '1234', district: 'حي تجريبي', city: 'الرياض', postal_code: '12345' };
const BUYER = { name: 'شركة المشتري TEST', vat_number: '311111111100003', id_type: 'CRN', id_no: '1010123456', street: 'طريق الملك', building: '4321', district: 'العليا', city: 'الرياض', postal_code: '54321' };
const b64 = (t) => Buffer.from(t).toString('base64'), xmlOf = (c) => Buffer.from(c.body.invoice, 'base64').toString('utf8');
const REFUSED = { status: 400, data: { validationResults: { status: 'ERROR', errorMessages: [{ code: 'BR-TEST', message: 'TEST refused' }] } } };

/** A fake ZATCA that clears what it gets, unless `answer` says otherwise. */
function fakeZatca() {
  const before = global.fetch, z = { sent: [], answer: null, restore: () => { global.fetch = before; } };
  global.fetch = async (url, init) => {
    const c = { path: new URL(url).pathname, body: JSON.parse(init.body) };
    z.sent.push(c);
    const a = z.answer?.(c) || { status: 200, data: { clearanceStatus: 'CLEARED', validationResults: { status: 'PASS' },
      clearedInvoice: b64(xmlOf(c).replace(/(<cbc:ID>QR<\/cbc:ID>[\s\S]*?<cbc:EmbeddedDocumentBinaryObject[^>]*>)[^<]*/, `$1${b64('TEST stamped by ZATCA')}`)) } };
    if (a instanceof Error) throw a;
    return { status: a.status, text: async () => JSON.stringify(a.data ?? null) };
  };
  return z;
}
const CERT = require('node:fs').readFileSync(require('node:path').join(__dirname, 'einvoice.test.js'), 'utf8').match(/const CERT = '([^']+)'/)[1];
async function setup(t, { env = 'production', link = true } = {}) {
  const { db } = openDb(':memory:'), z = fakeZatca();
  process.env.ZATCA_LIVE = '1';
  t.after(() => { delete process.env.ZATCA_LIVE; z.restore(); db.close(); });
  const user = (email) => db.prepare('SELECT * FROM users WHERE email=?').get(email);
  const [b1, b2] = db.prepare("SELECT b.id, u.email FROM branches b JOIN users u ON u.branch_id=b.id AND u.role='BRANCH' ORDER BY b.id").all();
  const x = { db, z, admin: user('admin'), acc: user('accounts'), br: user(b1.email), br2: user(b2.email) };
  const till = (b, u, letter) => { const c = POS.createTerminal(db, x.admin, { branch_id: b.id, letter, name: 'TEST iPad' }); return { headers: { 'x-pos-terminal': POS.pair(db, u, { code: c.code }).key } }; };
  x.req = till(b1, x.br, 'A'); x.req2 = till(b2, x.br2, 'A');
  POS.createCashier(db, x.admin, { branch_id: b1.id, name: 'TEST Cashier' });
  require('../src/posmenu').saveDiscount(db, x.admin, { name_en: 'TEST 50 off', kind: 'AMOUNT', amount_h: 5000 });
  PZ.saveSettings(db, x.admin, { ...TAX, env });
  x.link = async () => {
    z.answer = (c) => (/\/compliance$|csids$/.test(c.path) ? { status: 200, data: { requestID: 1, binarySecurityToken: b64(CERT), secret: 'TESTsecret' } } : /compliance\/invoices$/.test(c.path) ? { status: 200, data: { validationResults: { status: 'PASS' } } } : null);
    await EI.link(db, x.admin, { otp: '123345' });
    z.answer = null; z.sent.length = 0;
  };
  if (link) await x.link();
  x.till = PZ.settings; x.terminal = () => POS.terminalOf(db, x.br, x.req);
  x.sync = (body) => { const r = POS.sync(db, x.br, x.req, body); assert.deepEqual(r.rejected, []); return r; };
  x.look = (uuid) => TX.forTill(db, x.terminal(), uuid);
  return x;
}
let seq = 0;
/** 100 meals of SAR 12.50 with SAR 1.00 of cheese each, less SAR 50: SAR 1,300 with VAT. */
const sale = (over = {}) => ({ uuid: crypto.randomUUID(), seq: ++seq, cashier_id: 1, order_type: 'PICKUP', status: 'PAID', created_at: new Date().toISOString(),
  lines: [{ menu_item_id: 'M1', price_id: 'P1', name_en: 'TEST Shawarma', name_ar: 'شاورما TEST', size: 'Large', qty: 100, unit_price_h: 1250, addons: [{ name: 'TEST cheese', name_ar: 'جبن', price_h: 100 }], total_h: 135000 }],
  subtotal_h: 135000, discount_h: 0, total_h: 135000, vat_h: 17609, payments: [{ method: 'CARD', brand: 'Mada', amount_h: 135000 }], buyer: BUYER, ...over });

test('till tax invoice: a sale to a company gets a full tax invoice that ZATCA clears at once, and the till can print it', async (t) => {
  const x = await setup(t), s = sale();
  assert.equal(PZ.forTill(x.db, x.terminal()).company, 'real');
  x.sync({ orders: [s] });
  assert.equal(x.look(s.uuid).docs[0].state, 'PENDING');
  await TX.run(x.db);
  const { docs, buyer } = x.look(s.uuid), d = docs[0];
  assert.equal(docs.length, 1);
  assert.deepEqual([d.kind, d.state, buyer.vat_number], ['INVOICE', 'CLEARED', BUYER.vat_number]);
  assert.match(d.number, /^TI-\d{4}-0001$/);
  assert.equal(d.slip.payable_h, 135000);
  assert.equal(d.slip.taxable_h, 117391, 'the same sum before VAT as the till shows');
  assert.equal(d.slip.vat_h, 17609);
  assert.equal(d.slip.qr, b64('TEST stamped by ZATCA'));
  assert.match(d.slip.lines[0].name, /شاورما TEST.*Large.*جبن/);
  const xml = xmlOf(x.z.sent[0]);
  assert.match(x.z.sent[0].path, /clearance\/single$/);
  assert.match(xml, /name="0100000"/);
  assert.match(xml, /<cbc:PaymentMeansCode>48</);
  assert.match(xml, /311111111100003/);
  x.sync({ orders: [s] });
  await TX.run(x.db);
  assert.equal(x.z.sent.length, 1, 'the same sale sent again makes nothing new');
  const [own, other] = x.db.prepare("SELECT branch_id FROM users WHERE role='BRANCH' ORDER BY branch_id").all().map((u) => u.branch_id);
  assert.deepEqual([{}, { branch_id: own }, { branch_id: other }].map((q) => PZ.archive(x.db, q).count), [1, 1, 0], 'in its own branch’s archive');
  assert.ok(PZ.archive(x.db, { branch_id: own, part: 1 }).download.length > 500);
  assert.throws(() => TX.forTill(x.db, POS.terminalOf(x.db, x.br2, x.req2), s.uuid), /no tax invoice/, 'another branch cannot see it');
  assert.throws(() => TX.fixFromTill(x.db, x.br2, POS.terminalOf(x.db, x.br2, x.req2), s.uuid, BUYER), /no tax invoice/, 'nor change it');
});

test('till tax invoice: a void gives a credit note of the whole sale, a refund one of its lines, each only after the invoice', async (t) => {
  const x = await setup(t), a = sale(), b = sale({ discount_h: 5000, discount_id: 1, total_h: 130000, vat_h: 16956, payments: [{ method: 'CASH', amount_h: 130000 }] });
  x.z.answer = () => new Error('TEST no line');
  x.sync({ orders: [a, b] });
  await TX.run(x.db);
  const at = new Date().toISOString();
  x.sync({ orders: [{ ...a, status: 'VOIDED', status_at: at, status_reason: 'TEST wrong order', status_cashier_id: 1 }],
    refunds: [{ uuid: crypto.randomUUID(), number: 'A1-R1', order_uuid: b.uuid, cashier_id: 1, created_at: at, reason: 'TEST cold', amount_h: 13000, vat_h: 1696, lines: [{ line_seq: 1, qty: 10 }], payments: [{ method: 'CASH', amount_h: 13000 }] }] });
  assert.deepEqual(x.look(a.uuid).docs.map((d) => [d.kind, d.state]), [['INVOICE', 'PENDING'], ['CREDIT', 'PENDING']]);
  await TX.run(x.db);
  assert.ok(x.z.sent.every((c) => xmlOf(c).includes('0100000">388')), 'no credit note before its invoice');
  x.z.answer = null; x.z.sent.length = 0;
  x.db.prepare('UPDATE zatca_docs SET next_try_at=NULL').run();
  await TX.run(x.db);
  const A = x.look(a.uuid).docs, B = x.look(b.uuid).docs;
  assert.deepEqual([...A, ...B].map((d) => [d.kind, d.state, d.slip.payable_h]), [['INVOICE', 'CLEARED', 135000], ['CREDIT', 'CLEARED', 135000], ['INVOICE', 'CLEARED', 130000], ['CREDIT', 'CLEARED', 13000]]);
  assert.equal(A[1].slip.credit_for, A[0].number);
  assert.equal(A[1].slip.reason, 'TEST wrong order');
  assert.equal(B[1].slip.taxable_h, 11304);
  assert.match(xmlOf(x.z.sent.at(-1)), /0100000">381[\s\S]*TI-\d{4}-0002/);
});

test('till tax invoice: a sale voided before its invoice was made needs none, a practice sale never has one', async (t) => {
  const x = await setup(t, { link: false }), a = sale(), p = sale({ training: true });
  x.sync({ orders: [a, p] });
  await TX.run(x.db);
  assert.equal(x.look(a.uuid).docs[0].state, 'NOT_LINKED');
  assert.deepEqual(x.look(p.uuid).docs, []);
  x.sync({ orders: [{ ...a, status: 'VOIDED', status_at: new Date().toISOString(), status_reason: 'TEST', status_cashier_id: 1 }] });
  const b = sale(); x.sync({ orders: [b] });
  await x.link();
  await TX.run(x.db);
  assert.deepEqual(x.look(a.uuid).docs.map((d) => d.state), ['NOT_ISSUED', 'NOT_ISSUED']);
  assert.equal(x.look(b.uuid).docs[0].state, 'CLEARED', 'a sale made before the office linked ZATCA is caught up');
  assert.equal(x.z.sent.length, 1);
});

test('till tax invoice: missing or refused details never stop the sale; the till or the office corrects them and it goes again', async (t) => {
  const x = await setup(t), a = sale({ buyer: { ...BUYER, building: '1' } }), b = sale(), own = sale({ buyer: { ...BUYER, vat_number: TAX.vat_number } });
  x.sync({ orders: [a, own] });
  await TX.run(x.db);
  let d = x.look(a.uuid).docs[0];
  assert.equal(d.state, 'DETAILS');
  assert.match(d.problem, /building/);
  assert.match(x.look(own.uuid).docs[0].problem, /our own VAT number/);
  assert.equal(d.can_fix, true);
  assert.equal(x.z.sent.length, 0);
  assert.throws(() => TX.fixFromTill(x.db, x.br, x.terminal(), a.uuid, { ...BUYER, building: '1' }), /4 digits|building/);
  assert.deepEqual(TX.stuck(x.db).map((r) => r.state), ['DETAILS', 'DETAILS']);
  assert.match(require('../src/fixfirst').list(x.db, x.admin).lines.find((l) => l.key === 'EINVOICES_TILL').href, /pos\?tab=zatca/);
  TX.fixFromTill(x.db, x.br, x.terminal(), a.uuid, BUYER);
  await TX.run(x.db);
  assert.equal(x.look(a.uuid).docs[0].state, 'CLEARED');
  x.z.answer = () => REFUSED;
  x.sync({ orders: [b] });
  await TX.run(x.db);
  d = x.look(b.uuid).docs[0];
  assert.equal(d.state, 'REJECTED');
  assert.match(JSON.stringify(d.messages), /TEST refused/);
  assert.ok(x.db.prepare("SELECT 1 FROM notifications WHERE user_id=? AND link='#/pos?tab=zatca'").get(x.admin.id), 'the administrator is told');
  x.z.answer = null;
  TX.fix(x.db, x.admin, d.id, { ...BUYER, name: 'شركة أخرى TEST' });
  await TX.run(x.db);
  const row = TX.list(x.db).find((r) => r.id === d.id);
  assert.deepEqual([row.state, row.buyer_name, row.number], ['CLEARED', 'شركة أخرى TEST', d.number]);
  assert.match(TX.get(x.db, d.id).html, /TEST Shawarma|شاورما TEST/);
  assert.match(TX.xmlFile(x.db, d.id).name, /\.xml$/);
  assert.throws(() => TX.fix(x.db, x.admin, d.id, BUYER), /cannot be sent/);
});

test('till tax invoice: a credit note ZATCA refused is sent again by the office; a refused invoice of a voided sale stops counting', async (t) => {
  const x = await setup(t), a = sale(), b = sale(), gone = { status: 'VOIDED', status_reason: 'TEST wrong order', status_at: new Date().toISOString(), status_cashier_id: 1 };
  x.sync({ orders: [a] });
  await TX.run(x.db);
  x.z.answer = () => REFUSED;
  x.sync({ orders: [{ ...a, ...gone }, b] });
  await TX.run(x.db);
  let c = x.look(a.uuid).docs[1];
  assert.deepEqual([c.kind, c.state, c.can_fix, c.can_resend], ['CREDIT', 'REJECTED', false, true]);
  assert.throws(() => TX.resend(x.db, x.admin, x.look(b.uuid).docs[0].id), /not found/i, 'an invoice is corrected instead');
  assert.equal(EI.overview(x.db).counts.REJECTED, 2);
  assert.deepEqual(TX.lookup(x.db, BUYER.vat_number).buyer, BUYER, 'the accepted sale');
  x.sync({ orders: [{ ...b, ...gone }] });
  assert.equal(EI.overview(x.db).counts.REJECTED, 1);
  assert.throws(() => PZ.saveSettings(x.db, x.admin, { ...TAX, env: 'simulation' }), /refused and not sent again/);
  x.z.answer = null;
  TX.resend(x.db, x.admin, c.id);
  await TX.run(x.db);
  const again = x.look(a.uuid).docs[1];
  assert.deepEqual([again.state, again.number, again.slip.payable_h], ['CLEARED', c.number, 135000]);
  assert.throws(() => TX.resend(x.db, x.admin, c.id), /cannot be sent/);
  PZ.saveSettings(x.db, x.admin, { ...TAX, env: 'simulation' }); // nothing is left open
});

test('till tax invoice: what rounding takes off is called rounding, a real discount a discount', async (t) => {
  const x = await setup(t), a = sale({ lines: [{ menu_item_id: 'M1', price_id: 'P1', name_en: 'TEST Tea', name_ar: 'شاي TEST', size: null, qty: 100, unit_price_h: 1399, addons: [], total_h: 139900 }], subtotal_h: 139900, total_h: 139900, vat_h: 18248, payments: [{ method: 'CARD', brand: 'Mada', amount_h: 139900 }] });
  x.sync({ orders: [a] });
  await TX.run(x.db);
  const d = x.look(a.uuid).docs[0];
  assert.equal(d.state, 'CLEARED');
  assert.equal(d.slip.payable_h, 139900);
  assert.equal(d.slip.rounding_only, true);
  const html = TX.get(x.db, d.id).html, xml = xmlOf(x.z.sent[0]);
  assert.ok(!/Discount/.test(html) && /Rounding/.test(html));
  assert.ok(!/خصم discount/.test(xml) && /تقريب rounding/.test(xml));
});

test('till tax invoice: a sale made in a test system never becomes a real invoice', async (t) => {
  const x = await setup(t, { env: 'sandbox', link: false }), a = sale();
  x.sync({ orders: [a] });
  PZ.saveSettings(x.db, x.admin, TAX);
  await x.link();
  await TX.run(x.db);
  assert.equal(x.look(a.uuid).docs[0].state, 'OLD_ENV');
  assert.equal(x.z.sent.length, 0);
});

test('till tax invoice: a company is found by its whole VAT number, from the customers or an earlier sale, with tax details only', async (t) => {
  const x = await setup(t);
  assert.throws(() => TX.lookup(x.db, '3111'), /15 digits/);
  assert.deepEqual(TX.lookup(x.db, BUYER.vat_number), { found: false, buyer: null });
  x.sync({ orders: [sale()] });
  assert.equal(TX.lookup(x.db, BUYER.vat_number).found, false, 'details ZATCA has not accepted yet are not offered');
  await TX.run(x.db);
  assert.deepEqual(TX.lookup(x.db, BUYER.vat_number).buyer, BUYER);
  AR.saveCustomer(x.db, x.acc, null, { ...BUYER, id_type: '', id_no: '', name: 'TEST Other', name_ar: 'اسم آخر TEST', cr_number: '1010123456', phone: '0500000000', credit_days: 30 });
  const f = TX.lookup(x.db, BUYER.vat_number);
  assert.equal(f.buyer.name, 'اسم آخر TEST');
  assert.ok(!JSON.stringify(f).includes('0500000000'));
});

const HOUR_AGO = () => new Date(Date.now() - 2 * 3600e3).toISOString();
const states = (x) => TX.stuck(x.db).map((r) => r.state);

test('till tax invoice: the tax details cannot change while a real sale to a company has no finished invoice that can be made now', async (t) => {
  const x = await setup(t), a = sale({ buyer: { ...BUYER, building: '1' } }), other = { ...TAX, vat_number: '399999999800003' };
  x.sync({ orders: [a] });
  assert.throws(() => PZ.saveSettings(x.db, x.admin, other), /no finished tax invoice/, 'due and not made yet');
  await TX.run(x.db);
  assert.equal(x.look(a.uuid).docs[0].state, 'DETAILS');
  assert.throws(() => PZ.saveSettings(x.db, x.admin, other), /no finished tax invoice/);
  assert.throws(() => PZ.saveSettings(x.db, x.admin, { ...TAX, env: 'sandbox' }), /no finished tax invoice/);
  assert.equal(PZ.settings(x.db).vat_number, TAX.vat_number);
  PZ.saveSettings(x.db, x.admin, { ...TAX, street: 'شارع آخر' }); // an address may always change
  TX.fix(x.db, x.admin, x.look(a.uuid).docs[0].id, BUYER);
  await TX.run(x.db);
  PZ.saveSettings(x.db, x.admin, other);
  PZ.saveSettings(x.db, x.admin, { ...other, env: 'sandbox' });
});

test('till tax invoice: after another VAT number a sale without its invoice stays in Fix First, and the number can still be put right', async (t) => {
  const x = await setup(t), a = sale(), bad = sale({ buyer: { ...BUYER, building: '1' } });
  PZ.saveSettings(x.db, x.admin, { ...TAX, vat_number: '399999999800003' });
  x.sync({ orders: [a, bad] });
  await TX.run(x.db);
  assert.equal(x.look(a.uuid).docs[0].state, 'NOT_LINKED');
  assert.throws(() => TX.fix(x.db, x.admin, x.look(bad.uuid).docs[0].id, BUYER), /Link the invoices to companies/);
  assert.deepEqual(states(x), [], 'not in the first hour');
  x.db.prepare('UPDATE pos_tax_docs SET created_at=?').run(HOUR_AGO());
  assert.deepEqual(states(x), ['NOT_LINKED', 'NOT_LINKED']);
  assert.ok(require('../src/fixfirst').list(x.db, x.admin).lines.some((l) => l.key === 'EINVOICES_TILL'));
  assert.throws(() => PZ.saveSettings(x.db, x.admin, { ...TAX, env: 'sandbox' }), /no finished tax invoice/, 'but the real environment is not left');
  PZ.saveSettings(x.db, x.admin, TAX); // a wrong number is why no link could be made: it is not a trap
  await x.link();
  await TX.run(x.db);
  assert.equal(x.look(a.uuid).docs[0].state, 'CLEARED');
  assert.deepEqual(states(x), ['DETAILS']);
  TX.fix(x.db, x.admin, x.look(bad.uuid).docs[0].id, BUYER);
  await TX.run(x.db);
  assert.deepEqual(states(x), []);
});

test('till tax invoice: a real sale that arrives after the real environment was left is told, and made once it is chosen again', async (t) => {
  const x = await setup(t), a = sale({ buyer: { ...BUYER, env: 'production' } });
  PZ.saveSettings(x.db, x.admin, { ...TAX, env: 'sandbox' });
  x.sync({ orders: [a] });
  await TX.run(x.db);
  const d = x.look(a.uuid).docs[0];
  assert.deepEqual([d.state, d.test], ['OLD_ENV', false]);
  assert.match(d.problem, /real sale/);
  x.db.prepare('UPDATE pos_tax_docs SET created_at=?').run(HOUR_AGO());
  assert.deepEqual(states(x), ['OLD_ENV']);
  PZ.saveSettings(x.db, x.admin, TAX);
  await x.link();
  await TX.run(x.db);
  assert.equal(x.look(a.uuid).docs[0].state, 'CLEARED');
  assert.deepEqual(states(x), []);
});

test('till tax invoice: a sale voided before its invoice blocks nothing; a credit note that is still due does', async (t) => {
  const x = await setup(t), a = sale({ buyer: { ...BUYER, building: '1' } }), b = sale(), gone = { status: 'VOIDED', status_reason: 'TEST wrong order', status_at: new Date().toISOString(), status_cashier_id: 1 };
  x.sync({ orders: [a, b] });
  await TX.run(x.db);
  x.sync({ orders: [{ ...a, ...gone }] });
  x.db.prepare('UPDATE pos_tax_docs SET created_at=?').run(HOUR_AGO());
  assert.deepEqual(states(x), []);
  x.sync({ orders: [{ ...b, ...gone }] });
  assert.throws(() => PZ.saveSettings(x.db, x.admin, { ...TAX, env: 'sandbox' }), /no finished tax invoice/);
  x.db.prepare('UPDATE pos_tax_docs SET created_at=?').run(HOUR_AGO());
  assert.deepEqual(TX.stuck(x.db).map((r) => [r.kind, r.state]), [['CREDIT', 'PENDING']]);
  await TX.run(x.db);
  PZ.saveSettings(x.db, x.admin, { ...TAX, env: 'sandbox' });
});

test('till tax invoice: an old real sale without its invoice stays on the office’s list', async (t) => {
  const x = await setup(t), a = sale({ buyer: { ...BUYER, building: '1' } });
  x.sync({ orders: [a] });
  await TX.run(x.db);
  x.sync({ orders: Array.from({ length: 101 }, () => sale()) });
  x.sync({ orders: Array.from({ length: 101 }, () => sale()) });
  const l = TX.list(x.db);
  assert.equal(l.filter((r) => r.state === 'DETAILS').length, 1);
  assert.equal(new Set(l.map((r) => r.id)).size, l.length);
});
