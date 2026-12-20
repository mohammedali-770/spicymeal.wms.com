'use strict';
// Ideas taken over from the ERP project: database guards, a sign-in limit per address, a secret scan, average cost,
// transfer prices and food cost %, lots that go out first-expiry-first, recipe versions, spare parts on maintenance
// jobs and petty cash receipt photos.
const test = require('node:test');
const assert = require('node:assert/strict');
const { openDb } = require('../src/db');
const S = require('../src/services');
const CO = require('../src/costing');
const { createServer } = require('../src/server');

function setup() {
  const { db } = openDb(':memory:');
  const user = (email) => db.prepare('SELECT * FROM users WHERE email=?').get(email);
  const item = (code) => db.prepare('SELECT id FROM items WHERE item_code=?').get(code).id;
  return { db, mgr: user('warehouse'), fmgr: user('factory'), acc: user('accounts'), cfo: user('cfo'), sup: user('maintenance'), user, item };
}
const D = S.today();
const cost = (db, itemId) => CO.costAt(db, itemId, D);

test('guards: the records the books are built from can never be changed or deleted', () => {
  const { db, mgr, item } = setup();
  const FF = item('W0001');
  S.confirmStockCount(db, mgr, { date: D, reason: 'Opening balance', lines: [{ item_id: FF, physical_quantity: 10 }] });
  S.supplierReceipt(db, mgr, { supplier_name: 'ABC Food', date: D, lines: [{ item_id: FF, quantity: 5, unit_price: '10.00', expiry_date: S.addDays(D, 30) }] });
  const refused = (sql, re) => assert.throws(() => db.prepare(sql).run(), re);
  refused('UPDATE stock_counts SET physical_quantity=1', /never changed/);
  refused('DELETE FROM stock_counts', /never deleted/);
  refused('DELETE FROM supplier_receipt_items', /never deleted/);
  refused('DELETE FROM stock_lots', /never deleted/);
  refused('UPDATE inventory_transactions SET quantity=1', /append-only/);
  db.prepare("INSERT INTO item_costs (item_id, unit_cost_h, effective_from, created_by, created_at) VALUES (?,100,?,?,?)").run(FF, D, mgr.id, S.now());
  refused('UPDATE item_costs SET unit_cost_h=1', /never changed/);
  refused('DELETE FROM item_costs', /never deleted/);
});

test('sign-in: 30 wrong passwords from one address, for any usernames, block that address for 15 minutes', async () => {
  const { server, db } = createServer({ dbFile: ':memory:', timers: false });
  await new Promise((r) => server.listen(0, r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const login = (email, password) => fetch(base + '/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }) });
  try {
    // spread over many usernames so neither the per-username nor the per-username-and-address limit is reached
    for (let i = 0; i < 30; i++) assert.equal((await login(`nobody${i}`, 'wrong')).status, 401);
    const r = await login('warehouse', '1234');
    assert.equal(r.status, 429, 'even the right password is refused from that address');
    assert.match((await r.json()).error, /from this network/);
    const kept = db.prepare('SELECT ip_hash FROM login_ip_failures LIMIT 1').get().ip_hash;
    assert.match(kept, /^[0-9a-f]{64}$/, 'only a keyed hash of the address is kept');
    assert.ok(!kept.includes('127.0.0.1'));
    // after the window the address may try again
    db.prepare('UPDATE login_ip_failures SET at=?').run(new Date(Date.now() - 16 * 60e3).toISOString());
    assert.equal((await login('warehouse', '1234')).status, 200);
  } finally { server.close(); db.close?.(); }
});

test('secret scan: real-looking credentials are found, placeholders are not', () => {
  const { RULES, PLACEHOLDER } = require('../scripts/secret-scan');
  const hit = (s) => RULES.some(([, re]) => re.test(s));
  // built from pieces so this file does not trip the scan itself
  assert.ok(hit('token = "' + 'ghp_' + 'a'.repeat(36) + '"'));
  assert.ok(hit('-----BEGIN ' + 'PRIVATE KEY-----'));
  assert.ok(hit('AKIA' + 'ABCDEFGHIJKLMNOP'));
  const url = 'postgresql://wms_app:' + 'S3cr3tPw' + '@aws-0-eu-central-1.pooler.supabase.com:5432/postgres';
  const m = url.match(RULES.find(([n]) => n.startsWith('database'))[1]);
  assert.ok(m && !PLACEHOLDER.test(m[1]));
  for (const p of ['PASSWORD', '[YOUR-PASSWORD]', '...', '<password>', '${PGPASSWORD}']) assert.ok(PLACEHOLDER.test(p), p);
  assert.ok(!hit('const DEFAULT_PASSWORD = "1234";'));
});

test('average cost: off by default; when on, priced deliveries set the moving average from the delivery date', () => {
  const { db, mgr, acc, cfo, item } = setup();
  const FF = item('W0001');
  assert.equal(CO.settings(db, acc).auto_average, false);
  S.supplierReceipt(db, mgr, { supplier_name: 'ABC Food', date: D, lines: [{ item_id: FF, quantity: 10, unit_price: '10.00' }] });
  assert.equal(cost(db, FF), null, 'off: nothing is set by itself');
  assert.throws(() => CO.setSettings(db, mgr, { auto_average: true }), /accounts or the CFO/);
  CO.setSettings(db, acc, { auto_average: true });
  // 10 on the shelf with no cost price: the first priced delivery sets the cost to its price
  S.supplierReceipt(db, mgr, { supplier_name: 'ABC Food', date: D, lines: [{ item_id: FF, quantity: 10, unit_price: '12.00' }] });
  assert.equal(cost(db, FF), 1200);
  // 20 at 12.00 + 20 at 15.00 → 13.50
  S.supplierReceipt(db, mgr, { supplier_name: 'ABC Food', date: D, lines: [{ item_id: FF, quantity: 20, unit_price: '15.00' }] });
  assert.equal(cost(db, FF), 1350);
  // an unpriced delivery changes nothing
  S.supplierReceipt(db, mgr, { supplier_name: 'ABC Food', date: D, lines: [{ item_id: FF, quantity: 5 }] });
  assert.equal(cost(db, FF), 1350);
  const h = db.prepare('SELECT note FROM item_costs WHERE item_id=? ORDER BY id DESC LIMIT 1').get(FF);
  assert.match(h.note, /Average after delivery #\d+/);
  assert.ok(db.prepare("SELECT 1 FROM audit_log WHERE action='COSTING_CHANGED'").get());
  CO.setSettings(db, cfo, { auto_average: false });
  S.supplierReceipt(db, mgr, { supplier_name: 'ABC Food', date: D, lines: [{ item_id: FF, quantity: 10, unit_price: '20.00' }] });
  assert.equal(cost(db, FF), 1350, 'switched off again: hand-set only');
});

test('average cost: a batch that makes one product brings it in at what went into it', () => {
  const { db, fmgr, acc, item } = setup();
  const raw = db.prepare('SELECT id FROM items WHERE warehouse_id=2 AND orderable=0').get().id;
  const prod = db.prepare('SELECT id FROM items WHERE warehouse_id=2 AND orderable=1 ORDER BY sort_order LIMIT 1').get().id;
  F_setCost(db, acc, raw, '20.00');
  CO.setSettings(db, acc, { auto_average: true });
  S.supplierReceipt(db, fmgr, { supplier_name: 'Farm', date: D, lines: [{ item_id: raw, quantity: 10 }] });
  // 2 chickens (40.00) make 8 bags → 5.00 a bag
  S.recordProduction(db, fmgr, { date: D, inputs: [{ item_id: raw, quantity: 2 }], outputs: [{ item_id: prod, quantity: 8 }] });
  assert.equal(cost(db, prod), 500);
  void item;
});
function F_setCost(db, acc, itemId, price) { require('../src/finance').setItemCosts(db, acc, { effective_from: D, lines: [{ item_id: itemId, unit_cost: price }] }); }

test('transfer prices and food cost %: recipe cost at today\'s cost prices against what branches are charged', () => {
  const { db, acc, fmgr, mgr, cfo } = setup();
  const raw = db.prepare('SELECT id FROM items WHERE warehouse_id=2 AND orderable=0').get().id;
  const prod = db.prepare('SELECT id FROM items WHERE warehouse_id=2 AND orderable=1 ORDER BY sort_order LIMIT 1').get().id;
  require('../src/factory').saveRecipe(db, fmgr, prod, { lines: [{ item_id: raw, quantity: '0.25' }] });
  F_setCost(db, acc, raw, '20.00');
  assert.throws(() => CO.setTransferPrices(db, mgr, { lines: [{ item_id: prod, price: '10.00' }] }), /accounts or the CFO/);
  assert.throws(() => CO.setTransferPrices(db, acc, { lines: [{ item_id: raw, price: '10.00' }] }), /cannot order/);
  CO.setTransferPrices(db, acc, { effective_from: D, lines: [{ item_id: prod, price: '10.00' }], note: 'Price list' });
  const fc = CO.foodCost(db, cfo).rows.find((r) => r.id === prod);
  assert.equal(fc.recipe_cost_h, 500, '0.25 × 20.00');
  assert.equal(fc.price_h, 1000);
  assert.equal(fc.food_cost_pct, 50);
  // a later price never changes the earlier one
  CO.setTransferPrices(db, cfo, { effective_from: S.addDays(D, 1), lines: [{ item_id: prod, price: '12.50' }] });
  assert.equal(CO.priceAt(db, prod, D), 1000);
  assert.equal(CO.priceAt(db, prod, S.addDays(D, 1)), 1250);
  assert.equal(CO.transferPriceHistory(db, acc, prod).length, 2);
  const tp = CO.listTransferPrices(db, acc).find((r) => r.id === prod);
  assert.equal(tp.next_price_h, 1250);
  assert.throws(() => db.prepare('DELETE FROM transfer_prices').run(), /never deleted/);
});
