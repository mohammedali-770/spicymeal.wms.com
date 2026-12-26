'use strict';
// Quotation requests: item suppliers and their numbers, asking on WhatsApp when the manager presses Send, by hand while
// WhatsApp is not connected, suppliers' answers (words and files), prices, and the purchase order made from them.
// All suppliers, numbers and prices are made up and marked TEST.
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { openDb } = require('../src/db');
const Q = require('../src/quotes');
const P = require('../src/purchasing');
const N = require('../src/notify');
const WA = require('../src/whatsapp');

const ENV = { WHATSAPP_TOKEN: 'TEST-token', WHATSAPP_PHONE_NUMBER_ID: '111', WHATSAPP_PHONE_NUMBER_ID_FACTORY: '222', WHATSAPP_APP_SECRET: 'TEST-secret' };
function setup() {
  const { db } = openDb(':memory:');
  db.uploadsDir = require('node:fs').mkdtempSync(require('node:path').join(require('node:os').tmpdir(), 'qt-test-'));
  const user = (email) => db.prepare('SELECT * FROM users WHERE email=?').get(email);
  const items = (wh) => db.prepare('SELECT * FROM items WHERE warehouse_id=? AND active=1 ORDER BY sort_order LIMIT 4').all(wh);
  return { db, wh: user('warehouse'), fac: user('factory'), admin: user('admin'), acc: user('accounts'), W: items(1), F: items(2) };
}
const supplier = (c, name) => c.db.prepare('SELECT * FROM suppliers WHERE supplier_name=?').get(name);
async function connected(fn) {
  const saved = Object.fromEntries(Object.keys(ENV).map((k) => [k, process.env[k]]));
  Object.assign(process.env, ENV);
  try { await fn(); } finally { for (const [k, v] of Object.entries(saved)) if (v === undefined) delete process.env[k]; else process.env[k] = v; }
}
function meta(status = 200, answer) {
  const calls = [];
  const fetchImpl = async (url, o) => { calls.push({ url, body: JSON.parse(o.body) }); return { ok: status < 300, status, json: async () => answer || { messages: [{ id: `wamid.TEST${calls.length}` }] } }; };
  return { calls, fetchImpl };
}
const hook = (db, value) => { const raw = Buffer.from(JSON.stringify({ entry: [{ changes: [{ value }] }] })); return WA.receiveHook(db, raw, 'sha256=' + crypto.createHmac('sha256', ENV.WHATSAPP_APP_SECRET).update(raw).digest('hex')); };

test('item suppliers: names and numbers, own items only, the usual supplier first, history and Excel', () => {
  const c = setup(), [a, b] = c.W;
  assert.throws(() => Q.setItemSuppliers(c.db, c.acc, a.id, { suppliers: [] }), (e) => e.status === 403);
  assert.throws(() => Q.setItemSuppliers(c.db, c.wh, c.F[0].id, { suppliers: [] }), /Unknown or inactive item/);
  assert.throws(() => Q.setItemSuppliers(c.db, c.wh, a.id, { suppliers: [{ supplier_name: 'TEST Oil', whatsapp: 'abc' }] }), /digits only/);
  assert.equal(supplier(c, 'TEST Oil'), undefined, 'nothing is kept from a refused save');
  let r = Q.setItemSuppliers(c.db, c.wh, a.id, { suppliers: [{ supplier_name: 'TEST Oil', whatsapp: '0501112222', contact_name: 'TEST Sami' }, { supplier_name: 'TEST Foods' }] });
  assert.deepEqual(r.items.find((i) => i.id === a.id).suppliers.map((s) => [s.supplier_name, s.whatsapp]), [['TEST Oil', '966501112222'], ['TEST Foods', null]]);
  assert.ok(r.items.every((i) => i.source_code === 'WH'), 'a manager sees only their own items');
  assert.equal(Q.listItemSuppliers(c.db, c.admin).items.some((i) => i.source_code === 'FAC'), true);
  // a name alone keeps the number; the contact screen can clear it
  Q.setItemSuppliers(c.db, c.admin, b.id, { suppliers: [{ supplier_name: 'test oil' }] });
  assert.equal(supplier(c, 'TEST Oil').whatsapp, '966501112222');
  Q.saveSupplierContact(c.db, c.admin, supplier(c, 'TEST Foods').id, { whatsapp: '+966 55 333 4444' });
  assert.equal(supplier(c, 'TEST Foods').whatsapp, '966553334444');
  assert.ok(c.db.prepare("SELECT COUNT(*) n FROM audit_log WHERE action='SUPPLIER_CONTACT'").get().n >= 2);
  // a switched-off supplier is hidden, but saving the list does not drop it
  const foods = supplier(c, 'TEST Foods').id, on = (v) => c.db.prepare('UPDATE suppliers SET active=? WHERE id=?').run(v, foods);
  const shown = (r) => r.items.find((i) => i.id === a.id).suppliers.map((s) => s.supplier_name);
  on(0);
  assert.deepEqual(shown(Q.setItemSuppliers(c.db, c.wh, a.id, { suppliers: [{ supplier_name: 'TEST Oil' }] })), ['TEST Oil']);
  on(1);
  assert.deepEqual(shown(Q.listItemSuppliers(c.db, c.wh)), ['TEST Oil', 'TEST Foods']);
  // the mobile Accounts saved for a supplier is its WhatsApp number until a different one is entered; a landline is not
  c.db.prepare("UPDATE suppliers SET phone='0509998888' WHERE id=?").run(foods);
  const foodsIn = (r) => r.items.find((i) => i.id === a.id).suppliers[1].whatsapp;
  assert.equal(foodsIn(Q.listItemSuppliers(c.db, c.wh)), '966553334444', 'a WhatsApp number wins');
  Q.saveSupplierContact(c.db, c.admin, foods, { whatsapp: '' });
  assert.equal(foodsIn(Q.listItemSuppliers(c.db, c.wh)), '966509998888');
  assert.equal(Q.listItemSuppliers(c.db, c.wh).suppliers.find((s) => s.id === foods).whatsapp, '966509998888');
  c.db.prepare("UPDATE suppliers SET phone='013 812 3456' WHERE id=?").run(foods);
  assert.equal(Q.listItemSuppliers(c.db, c.wh).suppliers.find((s) => s.id === foods).whatsapp, null, 'a landline is not a WhatsApp number');
  // past deliveries fill the gaps only
  require('../src/services').supplierReceipt(c.db, c.wh, { supplier_name: 'TEST Past', date: require('../src/services').today(), lines: [{ item_id: a.id, quantity: 1 }, { item_id: c.W[2].id, quantity: 1 }] });
  assert.deepEqual(Q.linkFromHistory(c.db, c.wh), { added: 1 });
  // the file: good rows are added, wrong ones are reported
  const out = Q.importItemSuppliers(c.db, c.wh, { rows: [{ row: 2, item_code: c.W[3].item_code.toLowerCase(), supplier_name: 'TEST File', whatsapp: '501234567' }, { row: 3, item_code: 'NOPE', supplier_name: 'TEST File' },
    { row: 4, item_code: b.item_code, supplier_name: 'TEST Bad', whatsapp: 'x' }, { row: 5, item_code: a.item_code, supplier_name: 'TEST Oil' }, { row: 6, item_code: a.item_code, supplier_name: '' }, { row: 7, item_code: c.F[0].item_code, supplier_name: 'TEST File' }] });
  assert.deepEqual([out.added, out.unchanged, out.problems.map((p) => p.row)], [1, 1, [3, 4, 7]]);
  assert.equal(supplier(c, 'TEST File').whatsapp, '966501234567');
  assert.equal(supplier(c, 'TEST Bad'), undefined);
});

test('asking by hand: nothing leaves the system, one request per supplier with only their items, repeats need a second yes', async () => {
  const c = setup(), [a, b, d] = c.W, m = meta();
  Q.setItemSuppliers(c.db, c.wh, a.id, { suppliers: [{ supplier_name: 'TEST One', whatsapp: '0501112222' }, { supplier_name: 'TEST Two', whatsapp: '0502223333' }] });
  Q.setItemSuppliers(c.db, c.wh, b.id, { suppliers: [{ supplier_name: 'TEST Two' }] });
  Q.setItemSuppliers(c.db, c.wh, d.id, { suppliers: [{ supplier_name: 'TEST NoNumber' }] });
  const one = supplier(c, 'TEST One').id, two = supplier(c, 'TEST Two').id;
  const ask = (body, u = c.wh) => Q.askSuppliers(c.db, u, body, m);
  await assert.rejects(ask({ lines: [{ item_id: a.id }], supplier_ids: [one] }, c.admin), (e) => e.status === 403);
  await assert.rejects(ask({ lines: [{ item_id: a.id }], supplier_ids: [one] }, c.fac), /Unknown or inactive item/);
  await assert.rejects(ask({ lines: [{ item_id: d.id }], supplier_ids: [supplier(c, 'TEST NoNumber').id] }), /Add a WhatsApp number for TEST NoNumber/);
  await assert.rejects(ask({ lines: [{ item_id: a.id }, { item_id: b.id }], supplier_ids: [one] }), /None of the chosen suppliers/);
  const r = await ask({ lines: [{ item_id: a.id, quantity: 20 }, { item_id: b.id }], supplier_ids: [one, two], note: 'TEST before Thursday' });
  assert.equal(m.calls.length, 0);
  assert.deepEqual(r.requests.map((q) => [q.supplier_name, q.lines.length, q.messages[0].status]), [['TEST One', 1, 'BY_HAND'], ['TEST Two', 2, 'BY_HAND']]);
  assert.match(r.requests[0].number, /^RFQ-\d{4}-0001$/); assert.match(r.requests[1].number, /-0002$/);
  assert.match(r.requests[0].messages[0].link, /^https:\/\/wa\.me\/966501112222\?text=/);
  assert.match(r.requests[0].messages[0].body, /مستودع سبايسي ميل[\s\S]*20[\s\S]*TEST before Thursday[\s\S]*RFQ-/);
  assert.equal(Q.markSent(c.db, c.wh, r.requests[0].id).messages[0].status, 'SENT_BY_HAND');
  await assert.rejects(ask({ lines: [{ item_id: a.id }], supplier_ids: [one] }), (e) => e.status === 409 && e.data.repeats[0].number === r.requests[0].number);
  assert.equal((await ask({ lines: [{ item_id: a.id }], supplier_ids: [one], again: true })).requests.length, 1);
  assert.throws(() => Q.getQuote(c.db, c.fac, r.requests[0].id), (e) => e.status === 404);
  assert.throws(() => Q.listQuotes(c.db, c.acc), (e) => e.status === 403);
  assert.equal(Q.listQuotes(c.db, c.admin, { status: 'OPEN' }).length, 3);
  // a supplier with only a mobile from Accounts is asked on it
  c.db.prepare("UPDATE suppliers SET phone='0504445555' WHERE supplier_name='TEST NoNumber'").run();
  const byMobile = (await ask({ lines: [{ item_id: d.id }], supplier_ids: [supplier(c, 'TEST NoNumber').id] })).requests[0];
  assert.equal(byMobile.messages[0].phone, '966504445555');
  assert.equal(Q.getQuote(c.db, c.wh, byMobile.id).whatsapp, '966504445555');
});

test('asking on WhatsApp: sent at once from the right number; answers, files and delivery reports come back', () => connected(async () => {
  const c = setup(), a = c.F[0], m = meta();
  Q.setItemSuppliers(c.db, c.fac, a.id, { suppliers: [{ supplier_name: 'TEST Farm', whatsapp: '0501112222' }] });
  const body = { lines: [{ item_id: a.id, quantity: 5 }], supplier_ids: [supplier(c, 'TEST Farm').id], again: true };
  assert.equal((await Q.askSuppliers(c.db, c.fac, body, m)).requests[0].messages[0].status, 'BY_HAND', 'keys alone are not enough: the administrator switches it on');
  WA.saveSettings(c.db, c.admin, { quotes_on: true });
  assert.equal(WA.settings(c.db).enabled, false, 'staff notifications keep their own switch');
  const q = (await Q.askSuppliers(c.db, c.fac, body, m)).requests[0];
  assert.equal(q.messages[0].status, 'SENT');
  assert.equal(m.calls.length, 1);
  assert.match(m.calls[0].url, /\/222\/messages$/, 'the factory has its own number here');
  const t = m.calls[0].body.template;
  assert.deepEqual([m.calls[0].body.to, t.name, t.language.code, t.components[0].parameters.length], ['966501112222', 'spicymeal_quotation', 'ar', 3]);
  assert.equal(t.components[0].parameters[2].text, q.number);
  // the every-minute job does not send it twice
  assert.deepEqual(await WA.sendQuotes(c.db, m), { sent: 0, failed: 0 });
  await assert.rejects(Q.reply(c.db, c.fac, q.id, { text: 'TEST hi' }, m), /within 24 hours/);
  // delivery reports: "read" stays read
  hook(c.db, { statuses: [{ id: 'wamid.TEST1', status: 'read' }] }); hook(c.db, { statuses: [{ id: 'wamid.TEST1', status: 'delivered' }] });
  assert.equal(Q.getQuote(c.db, c.fac, q.id).messages[0].delivery, 'read');
  // an answer in words joins its request once, however often Meta delivers it, and the notification names no supplier
  const say = { messages: [{ id: 'wamid.IN1', from: '966501112222', type: 'text', text: { body: 'TEST 45 riyals' }, context: { id: 'wamid.TEST1' } }] };
  hook(c.db, say); hook(c.db, say);
  let now = Q.getQuote(c.db, c.fac, q.id);
  assert.deepEqual(now.messages.filter((x) => x.direction === 'IN').map((x) => x.body), ['TEST 45 riyals']);
  const note = c.db.prepare('SELECT title, body, link FROM notifications WHERE user_id=? ORDER BY id DESC LIMIT 1').get(c.fac.id);
  assert.equal(note.title, `A supplier answered ${q.number}`); assert.equal(note.link, `#/quotes/${q.id}`); assert.ok(!JSON.stringify(note).includes('Farm'));
  // a stranger is ignored
  assert.equal(hook(c.db, { messages: [{ id: 'wamid.X', from: '966599999999', type: 'text', text: { body: 'TEST' } }] }).replies, 0);
  // the manager can answer in the ERP now
  assert.equal(now.can_reply, true);
  await Q.reply(c.db, c.fac, q.id, { text: 'TEST thanks' }, m);
  assert.deepEqual(m.calls[1].body.text, { body: 'TEST thanks' });
  // a PDF is copied into the system; the token only goes to Meta
  hook(c.db, { messages: [{ id: 'wamid.IN2', from: '966501112222', type: 'document', document: { id: 'MEDIA1', mime_type: 'application/pdf', filename: 'TEST quote.pdf' } }, { id: 'wamid.IN3', from: '966501112222', type: 'image', image: { id: 'MEDIA2', mime_type: 'image/jpeg' } }] });
  const seen = [];
  await WA.fetchQuoteFiles(c.db, { fetchImpl: async (url) => { seen.push(url); if (url.endsWith('/MEDIA1')) return { ok: true, status: 200, json: async () => ({ url: 'https://lookaside.fbsbx.com/x', file_size: 8 }) };
    if (url.endsWith('/MEDIA2')) return { ok: true, status: 200, json: async () => ({ url: 'https://evil.example/x' }) }; return { ok: true, status: 200, arrayBuffer: async () => Buffer.from('%PDF-1.4') }; } });
  assert.ok(!seen.some((u) => u.includes('evil')));
  now = Q.getQuote(c.db, c.fac, q.id);
  const pdf = now.messages.find((x) => x.media_name === 'TEST quote.pdf');
  assert.equal(pdf.has_file, true);
  assert.equal(Q.getFile(c.db, c.fac, pdf.id).mime, 'application/pdf');
  assert.throws(() => Q.getFile(c.db, c.wh, pdf.id), (e) => e.status === 404);
  assert.match(now.messages.find((x) => x.media_mime === 'image/jpeg').media_error, /could not be read/);
}));

test('sending problems: a wrong number fails at once with the reason, a busy server is tried again', () => connected(async () => {
  const c = setup(), a = c.W[0];
  WA.saveSettings(c.db, c.admin, { quotes_on: true });
  Q.setItemSuppliers(c.db, c.wh, a.id, { suppliers: [{ supplier_name: 'TEST One', whatsapp: '0501112222' }] });
  const body = { lines: [{ item_id: a.id }], supplier_ids: [supplier(c, 'TEST One').id], again: true };
  const bad = (await Q.askSuppliers(c.db, c.wh, body, meta(400, { error: { message: 'TEST not on WhatsApp' } }))).requests[0].messages[0];
  assert.deepEqual([bad.status, bad.last_error], ['FAILED', 'TEST not on WhatsApp']); assert.match(bad.link, /wa\.me/);
  const slow = (await Q.askSuppliers(c.db, c.wh, body, meta(503, {}))).requests[0];
  assert.equal(slow.messages[0].status, 'QUEUED');
  const m = meta();
  assert.equal((await WA.sendQuotes(c.db, { ...m, at: new Date(Date.now() + 5 * 60e3) })).sent, 1);
  assert.match(m.calls[0].url, /\/111\/messages$/, 'the warehouse uses the company number');
  // accepted by WhatsApp, but refused afterwards
  hook(c.db, { statuses: [{ id: 'wamid.TEST1', status: 'failed', errors: [{ title: 'TEST undeliverable' }] }] });
  const after = Q.getQuote(c.db, c.wh, slow.id).messages[0];
  assert.deepEqual([after.status, after.last_error], ['FAILED', 'TEST undeliverable']);
}));

test('prices: saved from the answer, compared with other suppliers, and turned into a linked purchase order', async () => {
  const c = setup(), [a, b] = c.W;
  for (const i of [a, b]) Q.setItemSuppliers(c.db, c.wh, i.id, { suppliers: [{ supplier_name: 'TEST One', whatsapp: '0501112222' }, { supplier_name: 'TEST Two', whatsapp: '0502223333' }] });
  const ids = ['TEST One', 'TEST Two'].map((n) => supplier(c, n).id);
  const [q1, q2] = (await Q.askSuppliers(c.db, c.wh, { lines: [{ item_id: a.id, quantity: 10 }, { item_id: b.id }], supplier_ids: ids })).requests;
  assert.throws(() => Q.savePrices(c.db, c.wh, q1.id, { lines: [{ item_id: a.id, unit_price: '' }] }), /at least one price/);
  assert.throws(() => Q.savePrices(c.db, c.wh, q1.id, { lines: [{ item_id: c.W[2].id, unit_price: '1' }] }), /not on this request/);
  assert.equal(Q.savePrices(c.db, c.wh, q1.id, { lines: [{ item_id: a.id, unit_price: '12.50' }], lead_days: '2' }).status, 'QUOTED');
  Q.savePrices(c.db, c.wh, q2.id, { lines: [{ item_id: a.id, unit_price: '11' }] });
  assert.deepEqual(Q.getQuote(c.db, c.wh, q1.id).lines[0].others.map((o) => [o.supplier_name, o.unit_price_h]), [['TEST Two', 1100]]);
  const order = { lines: [{ item_id: a.id, quantity: 10, unit_price: '11' }], quote_id: q2.id };
  assert.throws(() => P.savePO(c.db, c.wh, { ...order, supplier_name: 'TEST One' }), /from another supplier/);
  assert.equal(P.listPOs(c.db, c.wh).length, 0, 'a refused order leaves nothing behind');
  const po = P.savePO(c.db, c.wh, { ...order, supplier_name: 'TEST Two', place: true });
  const done = Q.getQuote(c.db, c.wh, q2.id);
  assert.deepEqual([done.status, done.po_number], ['ORDERED', po.number]);
  assert.throws(() => P.savePO(c.db, c.wh, { ...order, supplier_name: 'TEST Two' }), /already has a purchase order/);
  assert.throws(() => Q.closeQuote(c.db, c.wh, q2.id), /already finished/);
  assert.equal(Q.closeQuote(c.db, c.wh, q1.id, {}).status, 'CLOSED');
});

test('suggested orders go to the usual supplier of an item', () => {
  const c = setup(), a = c.W[0];
  require('../src/services').setReorderLevel(c.db, c.wh, a.id, { reorder_level: 5 });
  assert.equal(P.reorderSuggestions(c.db, c.wh).groups[0].supplier_id, null);
  Q.setItemSuppliers(c.db, c.wh, a.id, { suppliers: [{ supplier_name: 'TEST One' }] });
  assert.equal(P.reorderSuggestions(c.db, c.wh).groups[0].supplier_name, 'TEST One');
  assert.equal(N.listNotifications(c.db, c.wh).notifications.length, 0, 'low stock alone sends nothing');
  assert.equal(c.db.prepare('SELECT COUNT(*) n FROM quote_messages').get().n, 0);
});
