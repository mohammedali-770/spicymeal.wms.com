'use strict';
// Claude (AI) reading receipts and supplier invoices, with a made-up Claude client (no real API call is made).
const test = require('node:test');
const assert = require('node:assert/strict');
const { openDb } = require('../src/db');
const AI = require('../src/ai');
const AIR = require('../src/aireceipt');

const ENV = { ANTHROPIC_API_KEY: 'test-key-not-real' };
const role = (db, r) => db.prepare('SELECT * FROM users WHERE role=? AND active=1').get(r);
// a tiny real JPEG header is enough: the server checks the first bytes only
const JPEG = 'data:image/jpeg;base64,' + Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4, 5, 6]).toString('base64');
const PDF = 'data:application/pdf;base64,' + Buffer.from('%PDF-1.4 test').toString('base64');

function fakeClient(answer) {
  const calls = [];
  const create = async (req) => { calls.push(req); return { model: req.model, stop_reason: 'end_turn', usage: { input_tokens: 1500, output_tokens: 300 }, content: [{ type: 'text', text: JSON.stringify(answer) }] }; };
  return { calls, messages: { create }, beta: { messages: { create } } };
}
function setup() {
  const { db } = openDb(':memory:');
  AI.setSettings(db, role(db, 'ADMIN'), { enabled: true });
  return db;
}
test.afterEach(() => AI.setClient(null));

test('receipts: petty cash receipt fills the spending form; only accounts; checks the file and the switch', async () => {
  const db = setup();
  const acc = role(db, 'ACCOUNTANT');
  const cat = db.prepare('SELECT id, name_en FROM expense_categories WHERE active=1 ORDER BY id LIMIT 1').get();
  const fc = fakeClient({ is_receipt: true, shop_name: 'TEST Shop', shop_vat_number: '300000000000003', receipt_number: 'R-9', date: '2026-12-20', currency: 'SAR',
    total_with_vat: 115, vat: 15, what_was_bought: 'Cleaning supplies', category_id: cat ? cat.id : 0, doubts: ['The date is faint'] });
  AI.setClient(fc);
  const r = await AIR.readPetty(db, acc, { data: JPEG }, ENV);
  assert.equal(r.fields.amount, '115.00');
  assert.equal(r.fields.vat, '15.00');
  assert.equal(r.fields.date, '2026-12-20');
  assert.equal(r.fields.receipt_no, 'R-9');
  assert.equal(r.fields.supplier_vat_no, '300000000000003');
  assert.equal(r.fields.description, 'TEST Shop: Cleaning supplies');
  if (cat) assert.equal(r.fields.category_id, String(cat.id));
  assert.deepEqual(r.doubts, ['The date is faint']);
  const req = fc.calls[0];
  assert.equal(req.messages[0].content[0].type, 'image');
  assert.equal(req.messages[0].content[0].source.media_type, 'image/jpeg');
  assert.equal(db.prepare("SELECT COUNT(*) n FROM ai_usage WHERE feature='receipts' AND status='OK'").get().n, 1);

  await assert.rejects(AIR.readPetty(db, role(db, 'CFO'), { data: JPEG }, ENV), /Only accounts/);
  await assert.rejects(AIR.readPetty(db, acc, { data: 'data:text/plain;base64,aGVsbG8=' }, ENV), /photo .* or a PDF/);
  // a PDF goes as a document
  await AIR.readPetty(db, acc, { data: PDF }, ENV);
  assert.equal(fc.calls[1].messages[0].content[0].type, 'document');
  // the feature has its own switch
  AI.setSettings(db, role(db, 'ADMIN'), { receipts_enabled: false });
  await assert.rejects(AIR.readPetty(db, acc, { data: JPEG }, ENV), /feature is switched off/);
  assert.equal(AI.available(db, acc, ENV).receipts, false);
  AI.setSettings(db, role(db, 'ADMIN'), { receipts_enabled: true });
  assert.equal(AI.available(db, acc, ENV).receipts, true);
  assert.equal(AI.available(db, role(db, 'CFO'), ENV).receipts, false);
});

test('receipts: a foreign currency, VAT above the total and a non-receipt are flagged', async () => {
  const db = setup();
  AI.setClient(fakeClient({ is_receipt: true, shop_name: '', shop_vat_number: '12', receipt_number: '', date: 'yesterday', currency: 'AED',
    total_with_vat: 10, vat: 20, what_was_bought: 'Water', category_id: 999999, doubts: [] }));
  const r = await AIR.readPetty(db, role(db, 'ACCOUNTANT'), { data: JPEG }, ENV);
  assert.equal(r.fields.date, '');
  assert.equal(r.fields.supplier_vat_no, '');
  assert.equal(r.fields.category_id, '');
  assert.match(r.doubts[0], /AED/);
  assert.ok(r.doubts.some((d) => /VAT read is more/.test(d)));
  AI.setClient(fakeClient({ is_receipt: false, shop_name: '', shop_vat_number: '', receipt_number: '', date: '', currency: '', total_with_vat: 0, vat: 0, what_was_bought: '', category_id: 0, doubts: [] }));
  await assert.rejects(AIR.readPetty(db, role(db, 'ACCOUNTANT'), { data: JPEG }, ENV), /does not look like a receipt/);
});

test('receipts: a supplier invoice is matched to the goods received, with differences listed', async () => {
  const db = setup();
  const acc = role(db, 'ACCOUNTANT');
  const [a, b, c] = db.prepare('SELECT id, item_code, item_name FROM items WHERE active=1 ORDER BY id LIMIT 3').all();
  const sup = Number(db.prepare("INSERT INTO suppliers (supplier_name) VALUES ('TEST Supplier')").run().lastInsertRowid);
  const wh = db.prepare('SELECT id FROM warehouses ORDER BY id LIMIT 1').get().id;
  const rid = Number(db.prepare('INSERT INTO supplier_receipts (supplier_id, received_date, received_by, created_at, warehouse_id) VALUES (?,?,?,?,?)')
    .run(sup, '2026-12-20', acc.id, '2026-12-20T08:00:00Z', wh).lastInsertRowid);
  const line = db.prepare('INSERT INTO supplier_receipt_items (receipt_id, item_id, quantity) VALUES (?,?,?)');
  line.run(rid, a.id, 10); line.run(rid, b.id, 4); line.run(rid, c.id, 2);
  const fc = fakeClient({ is_invoice: true, supplier_name: 'TEST Supplier Co.', invoice_number: 'INV-77', date: '2026-12-19', currency: 'SAR',
    lines: [{ item_id: a.id, description: 'first', quantity: 10, unit_price_before_vat: 12.5 },
      { item_id: b.id, description: 'second', quantity: 5, unit_price_before_vat: 3 },
      { item_id: 0, description: 'Delivery charge', quantity: 1, unit_price_before_vat: 20 }],
    total_before_vat: 160, vat: 24, total_with_vat: 184, doubts: [] });
  AI.setClient(fc);
  const r = await AIR.readInvoice(db, acc, rid, { data: JPEG }, ENV);
  assert.equal(r.invoice_no, 'INV-77');
  assert.deepEqual(r.prices.map((p) => [p.item_id, p.unit_price, p.quantity_differs]), [[a.id, '12.50', false], [b.id, '3.00', true]]);
  assert.deepEqual(r.missing.map((m) => m.item_id), [c.id]);
  assert.equal(r.extra[0].description, 'Delivery charge');
  assert.match(fc.calls[0].messages[0].content[1].text, new RegExp(`${a.id} \\| ${a.item_code}`));
  // nothing was saved
  assert.equal(db.prepare('SELECT invoice_no FROM supplier_receipts WHERE id=?').get(rid).invoice_no, null);
  await assert.rejects(AIR.readInvoice(db, role(db, 'CFO'), rid, { data: JPEG }, ENV), /Only accounts/);
});

test('branch invoices: a branch reads a supplier invoice photo; number and total prefilled, odd supplier or branch doubted; branch only', async () => {
  const db = setup();
  const br = db.prepare("SELECT * FROM users WHERE role='BRANCH' AND active=1 AND branch_id IS NOT NULL ORDER BY id LIMIT 1").get();
  const sup = db.prepare('SELECT id, supplier_name FROM suppliers WHERE active=1 ORDER BY id LIMIT 1').get();
  const fc = fakeClient({ is_invoice: true, supplier_name: sup.supplier_name, invoice_number: '94 621', date: '2026-12-01', buyer_branch: 'NASRA', total_with_vat: 102.81, vat: 13.41, doubts: ['The 6 may be an 8'] });
  AI.setClient(fc);
  const r = await AIR.readBranchInvoice(db, br, { data: JPEG, supplier_id: sup.id }, ENV);
  assert.equal(r.fields.total, '102.81');
  assert.equal(r.fields.invoice_no, '94621');
  assert.equal(r.date, '2026-12-01');
  assert.equal(r.vat, '13.41');
  assert.ok(r.doubts.includes('The 6 may be an 8'));
  assert.ok(r.doubts.some((x) => x.includes('NASRA')), 'a branch name that is not this branch is doubted');
  assert.match(fc.calls[0].messages[0].content[1].text, new RegExp(sup.supplier_name));
  assert.equal(db.prepare("SELECT feature FROM ai_usage ORDER BY id DESC LIMIT 1").get().feature, 'branch_invoices');
  // another supplier's name on the paper is pointed out
  AI.setClient(fakeClient({ is_invoice: true, supplier_name: 'Some Other Bakery', invoice_number: '1', date: '2026-12-01', buyer_branch: '', total_with_vat: 10, vat: 1.3, doubts: [] }));
  const r2 = await AIR.readBranchInvoice(db, br, { data: JPEG, supplier_id: sup.id }, ENV);
  assert.match(r2.doubts[0], /Some Other Bakery/);
  // not an invoice; only a branch; the feature switch; the button is offered to branches only
  AI.setClient(fakeClient({ is_invoice: false, supplier_name: '', invoice_number: '', date: '', buyer_branch: '', total_with_vat: 0, vat: 0, doubts: [] }));
  await assert.rejects(AIR.readBranchInvoice(db, br, { data: JPEG }, ENV), /does not look like an invoice/);
  await assert.rejects(AIR.readBranchInvoice(db, role(db, 'ACCOUNTANT'), { data: JPEG }, ENV), /Only a branch/);
  assert.equal(AI.available(db, br, ENV).branch_invoices, true);
  assert.equal(AI.available(db, role(db, 'ACCOUNTANT'), ENV).branch_invoices, false);
  AI.setSettings(db, role(db, 'ADMIN'), { branch_invoices_enabled: false });
  assert.equal(AI.available(db, br, ENV).branch_invoices, false);
  await assert.rejects(AIR.readBranchInvoice(db, br, { data: JPEG }, ENV), /switched off/);
});
