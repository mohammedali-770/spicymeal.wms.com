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

test('lots: first expiry first out — picking sheet names the lots, expired stock is reported and the bell warns once', () => {
  const { db, mgr, user, item } = setup();
  const FF = item('W0001');
  const old = S.addDays(D, -2), soon = S.addDays(D, 2), later = S.addDays(D, 20);
  // an expired lot of 5 can only be entered for an earlier delivery: write it the way an older delivery would have
  const r0 = S.supplierReceipt(db, mgr, { supplier_name: 'ABC Food', date: S.addDays(D, -10), lines: [{ item_id: FF, quantity: 5 }] });
  db.prepare("INSERT INTO stock_lots (item_id, warehouse_id, source_type, source_id, lot_date, expiry_date, quantity, created_at) VALUES (?,1,'SUPPLIER_RECEIPT',?,?,?,5,?)").run(FF, r0.id, S.addDays(D, -10), old, S.now());
  S.supplierReceipt(db, mgr, { supplier_name: 'ABC Food', date: D, lines: [{ item_id: FF, quantity: 10, expiry_date: soon, supplier_lot: 'ABC-778' }] });
  S.supplierReceipt(db, mgr, { supplier_name: 'ABC Food', date: D, lines: [{ item_id: FF, quantity: 10, expiry_date: later }] });
  assert.throws(() => S.supplierReceipt(db, mgr, { supplier_name: 'ABC Food', date: D, lines: [{ item_id: FF, quantity: 1, supplier_lot: 'X' }] }), /expiry date with the supplier/);
  assert.equal(S.stockOf(db, FF), 25);
  const exp = S.expiringStock(db, mgr, { days: 7 });
  assert.deepEqual(exp.map((x) => [x.expired, x.quantity, x.supplier_lot]), [[true, 5, null], [false, 10, 'ABC-778']]);

  // an order of 8: accepting reports the expired stock still on the shelf (stock may still go out: nothing is blocked)
  const jish = user('jish');
  const o = S.saveBranchOrder(db, jish, { date: D, submit: true, lines: [{ item_id: FF, quantity: 8 }] });
  const acc = S.acceptOrder(db, mgr, o.id, { version: o.version, lines: [{ item_id: FF, accepted_quantity: 8 }] });
  assert.deepEqual(acc.expired_stock.map((x) => [x.item_code, x.expired]), [['W0001', 5]]);
  S.assignOrder(db, mgr, o.id, { driver_id: db.prepare("SELECT id FROM drivers WHERE name='Driver 1'").get().id, sequence: 1 });
  const load = S.picking(db, mgr, D).drivers.find((d) => d.name === 'Driver 1').item_totals.find((t) => t.item_id === FF);
  // earliest expiry first: the 5 expired (flagged) then 3 from the lot that expires soon
  assert.deepEqual(load.lots.map((l) => [l.expired, l.quantity, l.supplier_lot]), [[true, 5, null], [false, 3, 'ABC-778']]);

  // the bell: one alert per lot and stage, to the warehouse manager
  const n1 = S.lotAlerts(db);
  assert.equal(n1, 2, 'the expired lot and the one that expires within 3 days');
  assert.equal(S.lotAlerts(db), 0, 'never twice for the same lot and stage');
  const bell = db.prepare("SELECT title FROM notifications WHERE user_id=? AND kind='STOCK' ORDER BY id").all(mgr.id).map((r) => r.title);
  assert.equal(bell.length, 2);
  assert.ok(bell.some((t) => /expired on/.test(t)) && bell.some((t) => /expire on/.test(t)));
  // written off: nothing expired is left on the shelf, no more alerts
  require('../src/purchasing').addAdjustment(db, mgr, { kind: 'WRITE_OFF', date: D, reason: 'EXPIRED', lines: [{ item_id: FF, quantity: 5 }] });
  assert.equal(S.expiredOnHand(db, 1).get(FF), undefined);
});

test('recipe versions: a batch is checked against the recipe in force when it was recorded', async () => {
  const { db, fmgr, cfo } = setup();
  const FA = require('../src/factory');
  const raw = db.prepare('SELECT id FROM items WHERE warehouse_id=2 AND orderable=0').get().id;
  const prod = db.prepare('SELECT id FROM items WHERE warehouse_id=2 AND orderable=1 ORDER BY sort_order LIMIT 1').get().id;
  FA.saveRecipe(db, fmgr, prod, { lines: [{ item_id: raw, quantity: '0.25' }] });
  FA.saveRecipe(db, fmgr, prod, { lines: [{ item_id: raw, quantity: '0.25' }] }); // unchanged: no new version
  S.supplierReceipt(db, fmgr, { supplier_name: 'Farm', date: D, lines: [{ item_id: raw, quantity: 10 }] });
  const b1 = S.recordProduction(db, fmgr, { date: D, inputs: [{ item_id: raw, quantity: 2 }], outputs: [{ item_id: prod, quantity: 8 }] });
  await new Promise((r) => setTimeout(r, 5)); // the next version is saved after the batch
  FA.saveRecipe(db, fmgr, prod, { lines: [{ item_id: raw, quantity: '0.2' }] });
  const v = FA.recipeVersions(db, cfo, prod);
  assert.deepEqual(v.map((x) => [x.version, x.lines[0].quantity]), [[2, 0.2], [1, 0.25]]);
  const batch = FA.getBatch(db, cfo, b1.id);
  assert.equal(batch.recipe_versions[prod], 1);
  assert.equal(batch.inputs[0].expected, 2, '8 × 0.25 under version 1, not 8 × 0.2');
  assert.equal(batch.over, false);
  assert.equal(FA.listRecipes(db, cfo).products.find((p) => p.id === prod).version, 2);
  assert.throws(() => db.prepare('UPDATE recipe_versions SET lines=?').run('[]'), /never changed/);
});

test('recipe versions: recipes saved before versions were kept become version 1 for every earlier batch', () => {
  const { db, fmgr, cfo } = setup();
  const FA = require('../src/factory');
  const raw = db.prepare('SELECT id FROM items WHERE warehouse_id=2 AND orderable=0').get().id;
  const prod = db.prepare('SELECT id FROM items WHERE warehouse_id=2 AND orderable=1 ORDER BY sort_order LIMIT 1').get().id;
  // an older database: a recipe row with no version
  db.prepare('INSERT INTO recipes (output_item_id, input_item_id, quantity, updated_by, updated_at) VALUES (?,?,0.5,?,?)').run(prod, raw, fmgr.id, S.now());
  require('../src/db').seedRecipeVersions(db); // what every start-up does
  require('../src/db').seedRecipeVersions(db); // and only once
  assert.equal(db.prepare('SELECT COUNT(*) n FROM recipe_versions WHERE output_item_id=?').get(prod).n, 1);
  S.supplierReceipt(db, fmgr, { supplier_name: 'Farm', date: D, lines: [{ item_id: raw, quantity: 10 }] });
  const b = S.recordProduction(db, fmgr, { date: D, inputs: [{ item_id: raw, quantity: 2 }], outputs: [{ item_id: prod, quantity: 4 }] });
  assert.equal(FA.getBatch(db, cfo, b.id).inputs[0].expected, 2);
  assert.equal(FA.recipeVersions(db, cfo, prod)[0].created_at, null, 'shown as "before versions were kept"');
});

test('spare parts: the supervisor takes parts from stock for a job; stock, books and the costs report follow', () => {
  const { db, mgr, sup, cfo, user, item } = setup();
  const M = require('../src/maintenance');
  const GL = require('../src/ledger');
  const FF = item('W0001');
  S.confirmStockCount(db, mgr, { date: D, reason: 'Opening balance', lines: [{ item_id: FF, physical_quantity: 10 }] });
  db.prepare('INSERT INTO item_costs (item_id, unit_cost_h, effective_from, created_by, created_at) VALUES (?,250,?,?,?)').run(FF, '2000-01-01', mgr.id, S.now());
  const jish = user('jish'), tech = user('tech1');
  const j = M.createJob(db, jish, { category: 'PLUMBING', title: 'Sink leaking' });
  assert.throws(() => M.issueParts(db, sup, j.id, { lines: [{ item_id: FF, quantity: 1 }] }), /being worked on/, 'not before it is assigned');
  M.updateJob(db, sup, j.id, { tech_id: tech.id });
  assert.throws(() => M.issueParts(db, tech, j.id, { lines: [{ item_id: FF, quantity: 1 }] }), /supervisor/);
  assert.throws(() => M.issueParts(db, sup, j.id, { lines: [{ item_id: FF, quantity: 1.5 }] }), /whole numbers/);
  const after = M.issueParts(db, sup, j.id, { date: D, lines: [{ item_id: FF, quantity: 4 }] });
  assert.equal(after.parts.length, 1);
  assert.equal(after.parts_h, 1000);
  assert.equal(S.stockOf(db, FF), 6, 'the parts left stock');
  assert.throws(() => db.prepare('DELETE FROM maint_job_parts').run(), /never deleted/);
  // the branch sees which parts were used, but not what they cost
  const seen = M.getJob(db, jish, j.id);
  assert.equal(seen.parts.length, 1);
  assert.equal(seen.parts[0].unit_cost_h, undefined);
  assert.equal(seen.parts_h, undefined);
  // books: maintenance expense at the branch, warehouse stock down
  GL.sync(db, { force: true });
  const lines = db.prepare("SELECT l.amount_h, a.sys_key FROM gl_lines l JOIN gl_entries e ON e.id=l.entry_id JOIN gl_accounts a ON a.id=l.account_id WHERE e.source LIKE 'MP:%'").all();
  assert.deepEqual(lines.map((l) => [l.sys_key, l.amount_h]).sort(), [['INV:1', -1000], ['MAINTENANCE', 1000]].sort());
  // costs report: counted in the month the parts were taken, even though the job is not finished
  const r = M.costReport(db, cfo, { from: D, to: D });
  assert.equal(r.parts_h, 1000);
  assert.equal(r.total_h, 1000);
  assert.equal(r.jobs.find((x) => x.id === j.id).total_h, 1000);
});

test('petty cash: receipt photos on spending — accounts add them (head office boxes only); never deleted', () => {
  const { db, acc, user } = setup();
  db.uploadsDir = require('node:fs').mkdtempSync(require('node:path').join(require('node:os').tmpdir(), 'wms-test-'));
  const PC = require('../src/pettycash');
  const GL = require('../src/ledger');
  const jish = user('jish');
  const box = PC.saveBox(db, acc, null, { name: 'HQ box', float: '500' });
  PC.addMove(db, acc, { box_id: box.id, kind: 'TOPUP', date: D, amount: '500', account_id: GL.accountFor(db, 'CASH_HQ') });
  const cat = db.prepare('SELECT id FROM expense_categories WHERE parent_id IS NULL AND active=1 ORDER BY id LIMIT 1').get().id;
  const e = PC.addMove(db, acc, { box_id: box.id, kind: 'EXPENSE', date: D, amount: '20', description: 'Soap', category_id: cat });
  const jpeg = 'data:image/jpeg;base64,' + Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]).toString('base64');
  assert.throws(() => PC.addPhoto(db, acc, e.id, { data: Buffer.from('hello').toString('base64') }), /not a photo/);
  assert.throws(() => PC.addPhoto(db, jish, e.id, { data: jpeg }), /Only accounts/, 'a branch cannot');
  const p1 = PC.addPhoto(db, acc, e.id, { data: jpeg });
  assert.equal(PC.listMoves(db, acc).find((m) => m.id === e.id).photos, 1);
  assert.equal(PC.getPhoto(db, acc, p1.id).mime, 'image/jpeg');
  assert.throws(() => PC.getPhoto(db, jish, p1.id));
  PC.addPhoto(db, acc, e.id, { data: jpeg });
  PC.addPhoto(db, acc, e.id, { data: jpeg });
  assert.throws(() => PC.addPhoto(db, acc, e.id, { data: jpeg }), /At most 3/);
  assert.equal(PC.listPhotos(db, acc, e.id).length, 3);
  assert.throws(() => db.prepare('DELETE FROM pc_photos').run(), /never deleted/);
});
  PC.addMove(db, acc, { box_id: box.id, kind: 'TOPUP', date: D, amount: '500', account_id: GL.accountFor(db, 'CASH_HQ') });
  const cat = db.prepare('SELECT id FROM expense_categories WHERE parent_id IS NULL AND active=1 ORDER BY id LIMIT 1').get().id;
  const e = PC.addMove(db, jish, { box_id: box.id, kind: 'EXPENSE', date: D, amount: '20', description: 'Soap', category_id: cat });
  const jpeg = 'data:image/jpeg;base64,' + Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]).toString('base64');
  assert.throws(() => PC.addPhoto(db, jish, e.id, { data: Buffer.from('hello').toString('base64') }), /not a photo/);
  assert.throws(() => PC.addPhoto(db, awjam, e.id, { data: jpeg }), /not found/, 'another branch cannot');
  const p1 = PC.addPhoto(db, jish, e.id, { data: jpeg });
  assert.equal(PC.listMoves(db, acc).find((m) => m.id === e.id).photos, 1);
  assert.equal(PC.getPhoto(db, acc, p1.id).mime, 'image/jpeg');
  assert.throws(() => PC.getPhoto(db, awjam, p1.id), /not found/);
  PC.decideMove(db, acc, e.id, { approve: true });
  assert.throws(() => PC.addPhoto(db, jish, e.id, { data: jpeg }), /posted/);
  PC.addPhoto(db, acc, e.id, { data: jpeg });
  PC.addPhoto(db, acc, e.id, { data: jpeg });
  assert.throws(() => PC.addPhoto(db, acc, e.id, { data: jpeg }), /At most 3/);
  assert.equal(PC.listPhotos(db, jish, e.id).length, 3);
  assert.throws(() => db.prepare('DELETE FROM pc_photos').run(), /never deleted/);
});
