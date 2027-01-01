'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { openDb } = require('../src/db');
const S = require('../src/services');
const { createServer } = require('../src/server');
const F = require('../src/finance');
const M = require('../src/maintenance');

function setup() {
  const { db } = openDb(':memory:');
  const user = (email) => db.prepare('SELECT * FROM users WHERE email=?').get(email);
  const item = (code) => db.prepare('SELECT id FROM items WHERE item_code=?').get(code).id;
  const branch = (name) => db.prepare('SELECT id FROM branches WHERE branch_name=?').get(name).id;
  const driver = (name) => db.prepare('SELECT id FROM drivers WHERE name=?').get(name).id;
  return { db, mgr: user('warehouse'), fmgr: user('factory'), acc: user('accounts'), cfo: user('cfo'), sup: user('maintenance'), tech: user('tech1'), tech2: user('tech2'), user, item, branch, driver };
}
const D = S.today(); // tests run on the current business date

test('master data: 87 warehouse items, 33 factory items + raw, 17 branches', () => {
  const { db } = setup();
  assert.equal(db.prepare('SELECT COUNT(*) n FROM items WHERE warehouse_id=1 AND active=1').get().n, 87);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM items WHERE warehouse_id=2 AND orderable=1 AND active=1').get().n, 33);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM items WHERE warehouse_id=2 AND orderable=0').get().n, 1);
  assert.equal(db.prepare("SELECT item_name_ar FROM items WHERE item_code='F0035'").get().item_name_ar, 'صوص ساموراي');
  assert.equal(db.prepare("SELECT item_code FROM items WHERE warehouse_id=1 ORDER BY sort_order DESC LIMIT 1").get().item_code, 'W0084');
  assert.equal(db.prepare('SELECT COUNT(*) n FROM branches').get().n, 17);
  assert.equal(db.prepare("SELECT category FROM items WHERE item_code='W0057'").get().category, 'Cleaning');
  assert.equal(db.prepare("SELECT item_name FROM items WHERE item_code='W0088'").get().item_name, 'Macaroni order bag');
  assert.equal(db.prepare("SELECT warehouse_id FROM items WHERE item_code='W0087'").get().warehouse_id, 1, 'mayonnaise is a warehouse item');
});

test('Section 24 — complete day', () => {
  const { db, mgr, acc, user, item, branch, driver } = setup();
  const FF = item('W0001');
  S.confirmStockCount(db, mgr, { date: D, reason: 'Opening balance', lines: [{ item_id: FF, physical_quantity: 100 }] });
  assert.equal(S.stockOf(db, FF), 100);

  const jish = user('jish'), awjam = user('awjam'), dha = user('dhahiyah');
  const o1 = S.saveBranchOrder(db, jish, { date: D, submit: true, lines: [{ item_id: FF, quantity: 20 }] });
  const o2 = S.saveBranchOrder(db, awjam, { date: D, submit: true, lines: [{ item_id: FF, quantity: 15 }] });
  const o3 = S.saveBranchOrder(db, dha, { date: D, submit: true, lines: [{ item_id: FF, quantity: 30 }] });
  assert.equal(S.stockOf(db, FF), 100, 'Rule 1: requested does not reduce stock');

  S.acceptOrder(db, mgr, o1.id, { version: o1.version, lines: [{ item_id: FF, accepted_quantity: 20 }] });
  S.acceptOrder(db, mgr, o2.id, { version: o2.version, lines: [{ item_id: FF, accepted_quantity: 15 }] });
  S.acceptOrder(db, mgr, o3.id, { version: o3.version, lines: [{ item_id: FF, accepted_quantity: 25 }] });
  assert.equal(S.stockOf(db, FF), 40);

  S.assignOrder(db, mgr, o1.id, { driver_id: driver('Driver 1'), sequence: 1 });
  S.assignOrder(db, mgr, o2.id, { driver_id: driver('Driver 1'), sequence: 2 });
  S.assignOrder(db, mgr, o3.id, { driver_id: driver('Driver 2'), sequence: 1 });
  const pk = S.picking(db, mgr, D);
  const d1 = pk.drivers.find((d) => d.name === 'Driver 1');
  assert.deepEqual(d1.stops.map((o) => o.branch_name), ['Jish', 'Awjam']);
  assert.equal(d1.item_totals[0].quantity, 35);

  S.dispatch(db, mgr, { order_ids: [o1.id, o2.id, o3.id] });
  assert.equal(S.stockOf(db, FF), 40, 'dispatch posts nothing');

  S.confirmReceiving(db, jish, o1.id, { lines: [{ item_id: FF, received_quantity: 20 }] });
  S.confirmReceiving(db, awjam, o2.id, { lines: [{ item_id: FF, received_quantity: 14 }] });
  S.confirmReceiving(db, dha, o3.id, { lines: [{ item_id: FF, received_quantity: 25 }] });
  assert.equal(S.stockOf(db, FF), 40, 'Rule 4: receiving does not deduct again');

  const a = S.getOrder(db, mgr, o2.id).lines[0];
  assert.deepEqual([a.requested_quantity, a.accepted_quantity, a.received_quantity], [15, 15, 14]);
  const d = S.getOrder(db, mgr, o3.id).lines[0];
  assert.deepEqual([d.requested_quantity, d.accepted_quantity, d.received_quantity], [30, 25, 25]);
  assert.equal(S.managerHome(db, mgr).discrepancies.length, 1);
  assert.equal(S.managerHome(db, mgr).counts.receiving_differences, 1);
  assert.deepEqual(S.listOrders(db, mgr, { status: 'RECEIVED', diff: '1' }).map((o) => o.branch_name), ['Awjam']);
  assert.equal(S.listOrders(db, awjam, {})[0].discrepancies, 1, 'branch sees its own difference');

  const rep = S.acceptedReport(db, acc, { branch_id: branch('Awjam'), from: D, to: D });
  assert.equal(rep.items.length, 1);
  assert.equal(rep.items[0].item_code, 'W0001');
  assert.equal(rep.items[0].accepted_quantity, 15, 'Rule 10: accepted, not received');
});

test('Rule 6 — revising an accepted order posts only the delta', () => {
  const { db, mgr, user, item } = setup();
  const FF = item('W0001');
  S.confirmStockCount(db, mgr, { date: D, reason: 'Opening', lines: [{ item_id: FF, physical_quantity: 100 }] });
  const o = S.saveBranchOrder(db, user('jish'), { date: D, submit: true, lines: [{ item_id: FF, quantity: 20 }] });
  S.acceptOrder(db, mgr, o.id, { version: o.version, lines: [{ item_id: FF, accepted_quantity: 20 }] });
  assert.equal(S.stockOf(db, FF), 80);
  S.acceptOrder(db, mgr, o.id, { lines: [{ item_id: FF, accepted_quantity: 15 }] });
  assert.equal(S.stockOf(db, FF), 85);
  S.acceptOrder(db, mgr, o.id, { lines: [{ item_id: FF, accepted_quantity: 18 }] });
  assert.equal(S.stockOf(db, FF), 82);
  const led = S.itemLedger(db, mgr, FF);
  assert.equal(led.transactions.length, 4, 'opening + accept + 2 revisions, nothing overwritten');
  assert.equal(led.stock, 82);
});

test('Rule 5 / drafts, stock guard, supplier receipt, stock count variance', () => {
  const { db, mgr, user, item } = setup();
  const FF = item('W0001'), OIL = item('W0009');
  const jish = user('jish');
  S.saveBranchOrder(db, jish, { date: D, submit: false, lines: [{ item_id: FF, quantity: 5 }] });
  const draft = S.saveBranchOrder(db, jish, { date: D, submit: false, lines: [{ item_id: FF, quantity: 7 }, { item_id: OIL, quantity: 2 }] });
  assert.equal(draft.status, 'DRAFT');
  assert.equal(db.prepare('SELECT COUNT(*) n FROM inventory_transactions').get().n, 0);
  assert.equal(S.listOrders(db, mgr, { date: D }).length, 0, 'manager does not see drafts');
  const sub = S.saveBranchOrder(db, jish, { date: D, submit: true, lines: [{ item_id: FF, quantity: 7 }, { item_id: OIL, quantity: 2 }] });

  // no stock yet → acceptance allowed, stock goes negative and is reported
  S.supplierReceipt(db, mgr, { supplier_name: 'ABC Food', date: D, lines: [{ item_id: OIL, quantity: 10 }] });
  const acc = S.acceptOrder(db, mgr, sub.id, { version: sub.version, lines: [{ item_id: FF, accepted_quantity: 7 }, { item_id: OIL, accepted_quantity: 0 }] });
  assert.equal(S.stockOf(db, FF), -7);
  assert.deepEqual(acc.negative_stock.map((x) => x.item_code), ['W0001']);
  assert.equal(S.stockOf(db, OIL), 10, 'removed line posts nothing');
  S.supplierReceipt(db, mgr, { supplier_name: 'ABC Food', date: D, lines: [{ item_id: FF, quantity: 100 }] });
  assert.equal(S.stockOf(db, FF), 93);
  S.supplierReceipt(db, mgr, { supplier_name: 'abc food', date: D, lines: [{ item_id: FF, quantity: 87 }] });
  assert.equal(S.stockOf(db, FF), 180);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM suppliers').get().n, 1, 'supplier matched case-insensitively');

  // the 7 accepted for Jish are not dispatched yet, so they are still on the shelf: 180 + 7 = 187 expected there
  const c = S.confirmStockCount(db, mgr, { date: D, reason: 'Monthly count', lines: [{ item_id: FF, physical_quantity: 174 }] });
  assert.deepEqual([c.results[0].system_quantity, c.results[0].awaiting_dispatch, c.results[0].variance], [187, 7, -13]);
  assert.equal(S.stockOf(db, FF), 167);

  assert.equal(S.setItemUnit(db, mgr, FF, { unit: 'carton' }).unit, 'carton');
  assert.throws(() => S.setItemUnit(db, mgr, FF, { unit: '' }), /Unit is required/);
  assert.throws(() => db.prepare('UPDATE inventory_transactions SET quantity=1').run(), /append-only/);
  assert.throws(() => db.prepare('DELETE FROM inventory_transactions').run(), /append-only/);
});

test('factory: separate orders, isolation between managers, production, accountant filter', () => {
  const { db, mgr, fmgr, acc, user, item, branch, driver } = setup();
  const jish = user('jish');
  const FF = item('W0001'), WINGS = item('F0006'), NUG = item('F0010'), RAW = item('FR001');

  // Branch: one order per source on the same day; items must match the source; raw is not orderable
  const wo = S.saveBranchOrder(db, jish, { date: D, source: 1, submit: true, lines: [{ item_id: FF, quantity: 5 }] });
  assert.throws(() => S.saveBranchOrder(db, jish, { date: D, source: 2, submit: true, lines: [{ item_id: FF, quantity: 5 }] }), /not supplied by this source/);
  assert.throws(() => S.saveBranchOrder(db, jish, { date: D, source: 2, submit: true, lines: [{ item_id: RAW, quantity: 5 }] }), /Unknown or inactive/);
  const fo = S.saveBranchOrder(db, jish, { date: D, source: 2, submit: true, lines: [{ item_id: WINGS, quantity: 30 }, { item_id: NUG, quantity: 10 }] });
  assert.notEqual(wo.id, fo.id);
  assert.equal(fo.source_name, 'Factory');
  assert.equal(S.listItems(db, { warehouse_id: 2, orderableOnly: true }).length, 33);

  // Isolation: each manager sees and touches only his own source
  assert.deepEqual(S.listOrders(db, mgr, { date: D }).map((o) => o.id), [wo.id]);
  assert.deepEqual(S.listOrders(db, fmgr, { date: D }).map((o) => o.id), [fo.id]);
  assert.throws(() => S.getOrder(db, mgr, fo.id), /not found/i);
  assert.throws(() => S.acceptOrder(db, mgr, fo.id, { lines: [] }), /not found/i);
  assert.throws(() => S.rejectOrder(db, fmgr, wo.id, { reason: 'x' }), /not found/i);
  assert.throws(() => S.itemLedger(db, mgr, WINGS), /not found/i);
  assert.throws(() => S.supplierReceipt(db, mgr, { supplier_name: 'X', date: D, lines: [{ item_id: RAW, quantity: 1 }] }), /Unknown/);
  assert.throws(() => S.confirmStockCount(db, fmgr, { date: D, reason: 'r', lines: [{ item_id: FF, physical_quantity: 1 }] }), /Unknown/);

  // Factory buys raw chicken, cuts it, stock updates
  S.supplierReceipt(db, fmgr, { supplier_name: 'Al Watania Poultry', date: D, lines: [{ item_id: RAW, quantity: 100 }] });
  assert.equal(S.stockOf(db, RAW), 100);
  const p = S.recordProduction(db, fmgr, { date: D, notes: 'Morning cut', inputs: [{ item_id: RAW, quantity: 40 }], outputs: [{ item_id: WINGS, quantity: 160 }, { item_id: NUG, quantity: 50 }] });
  assert.deepEqual([p.used, p.produced], [1, 2]);
  assert.equal(S.stockOf(db, RAW), 60);
  assert.equal(S.stockOf(db, WINGS), 160);
  assert.throws(() => S.recordProduction(db, fmgr, { date: D, inputs: [{ item_id: RAW, quantity: 1 }], outputs: [] }), /at least one produced/);
  assert.throws(() => S.recordProduction(db, mgr, { date: D, outputs: [{ item_id: WINGS, quantity: 1 }] }), /Only the factory manager/);
  assert.equal(S.listProduction(db, fmgr).length, 1);
  assert.equal(S.listProduction(db, mgr).length, 0);
  assert.equal(S.inventory(db, fmgr).length, 34);
  assert.equal(S.inventory(db, mgr).length, 87);

  // Factory flow to the branch — the warehouse manager chooses the cars for factory orders too
  S.acceptOrder(db, fmgr, fo.id, { version: fo.version, lines: [{ item_id: WINGS, accepted_quantity: 25 }] });
  assert.equal(S.stockOf(db, WINGS), 135);
  assert.equal(S.stockOf(db, NUG), 40, 'untouched line accepted at requested qty');
  const l = S.itemLedger(db, fmgr, WINGS);
  assert.equal(l.transactions[0].warehouse_id ?? 2, 2);
  assert.equal(db.prepare('SELECT DISTINCT warehouse_id w FROM inventory_transactions WHERE item_id=?').get(WINGS).w, 2);
  assert.throws(() => S.applyDefaultRoutes(db, fmgr, D), /warehouse manager/);
  S.applyDefaultRoutes(db, mgr, D);
  assert.equal(S.getOrder(db, fmgr, fo.id).driver_id, driver('Driver 1'));
  assert.equal(S.getOrder(db, mgr, wo.id).status, 'SUBMITTED', 'routes did not touch the warehouse order still waiting');
  assert.deepEqual(S.picking(db, mgr, D).drivers.find((d) => d.name === 'Driver 1').sections, ['Chicken']);
  assert.equal(S.picking(db, fmgr, D).can_assign, false);
  assert.throws(() => S.dispatch(db, fmgr, { order_ids: [wo.id] }), /not found/i);
  S.dispatch(db, fmgr, { order_ids: [fo.id] });
  S.confirmReceiving(db, jish, fo.id, { lines: [{ item_id: WINGS, received_quantity: 24 }, { item_id: NUG, received_quantity: 0 }] });
  assert.equal(S.managerHome(db, fmgr).counts.receiving_differences, 1);
  assert.equal(S.managerHome(db, mgr).counts.receiving_differences, 0);

  // Accountant: both sources or one
  S.acceptOrder(db, mgr, wo.id, { lines: [] });
  const all = S.acceptedReport(db, acc, { branch_id: branch('Jish'), from: D, to: D });
  assert.deepEqual(all.items.map((i) => [i.item_code, i.accepted_quantity]), [['W0001', 5], ['F0006', 25], ['F0010', 10]]);
  const fac = S.acceptedReport(db, acc, { branch_id: branch('Jish'), from: D, to: D, source: 2 });
  assert.deepEqual(fac.items.map((i) => i.item_code), ['F0006', 'F0010']);
  assert.equal(fac.orders.length, 1);
  const home = S.branchHome(db, jish);
  assert.deepEqual(home.today_orders.map((t) => t.order?.status), ['ACCEPTED', 'RECEIVED']);
});

test('migration from the warehouse-only database keeps data', () => {
  const fs = require('node:fs');
  const os = require('node:os');
  const path = require('node:path');
  const { DatabaseSync } = require('node:sqlite');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wms-mig-'));
  const file = path.join(dir, 'v1.db');
  // Build a minimal v1 database: old orders table (unique branch+date), old ledger CHECK, no warehouse columns.
  const v1 = new DatabaseSync(file);
  v1.exec(`
    CREATE TABLE warehouses (id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE, active INTEGER NOT NULL DEFAULT 1);
    CREATE TABLE drivers (id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE, phone TEXT, active INTEGER NOT NULL DEFAULT 1);
    CREATE TABLE branches (id INTEGER PRIMARY KEY, branch_code TEXT NOT NULL UNIQUE, branch_name TEXT NOT NULL UNIQUE, default_driver_id INTEGER, default_sequence INTEGER, active INTEGER NOT NULL DEFAULT 1);
    CREATE TABLE users (id INTEGER PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL UNIQUE COLLATE NOCASE, password_hash TEXT NOT NULL, role TEXT NOT NULL, branch_id INTEGER, active INTEGER NOT NULL DEFAULT 1);
    CREATE TABLE items (id INTEGER PRIMARY KEY, item_code TEXT NOT NULL UNIQUE, item_name TEXT NOT NULL, item_name_ar TEXT, category TEXT NOT NULL, unit TEXT NOT NULL DEFAULT 'unit', sort_order INTEGER NOT NULL DEFAULT 0, active INTEGER NOT NULL DEFAULT 1);
    CREATE TABLE suppliers (id INTEGER PRIMARY KEY, supplier_name TEXT NOT NULL UNIQUE COLLATE NOCASE, active INTEGER NOT NULL DEFAULT 1);
    CREATE TABLE orders (id INTEGER PRIMARY KEY, branch_id INTEGER NOT NULL REFERENCES branches(id), order_date TEXT NOT NULL, status TEXT NOT NULL, created_by INTEGER NOT NULL, created_at TEXT NOT NULL, submitted_at TEXT, accepted_by INTEGER, accepted_at TEXT, dispatched_at TEXT, reject_reason TEXT, UNIQUE (branch_id, order_date));
    CREATE TABLE order_items (id INTEGER PRIMARY KEY, order_id INTEGER NOT NULL REFERENCES orders(id), item_id INTEGER NOT NULL, requested_quantity INTEGER NOT NULL, accepted_quantity INTEGER, UNIQUE (order_id, item_id));
    CREATE TABLE supplier_receipts (id INTEGER PRIMARY KEY, supplier_id INTEGER NOT NULL, received_date TEXT NOT NULL, received_by INTEGER NOT NULL, created_at TEXT NOT NULL, notes TEXT);
    CREATE TABLE inventory_transactions (id INTEGER PRIMARY KEY, item_id INTEGER NOT NULL, transaction_type TEXT NOT NULL CHECK (transaction_type IN ('SUPPLIER_RECEIPT','BRANCH_ORDER_ACCEPTED','BRANCH_ORDER_REVISION','STOCK_ADJUSTMENT')), quantity INTEGER NOT NULL, direction INTEGER NOT NULL, reference_type TEXT NOT NULL, reference_id INTEGER NOT NULL, warehouse_id INTEGER NOT NULL, branch_id INTEGER, note TEXT, created_by INTEGER NOT NULL, created_at TEXT NOT NULL);
    CREATE TRIGGER tx_no_delete BEFORE DELETE ON inventory_transactions BEGIN SELECT RAISE(ABORT, 'inventory_transactions is append-only'); END;
    INSERT INTO warehouses VALUES (1, 'Central Warehouse', 1);
    INSERT INTO branches (id, branch_code, branch_name) VALUES (1, 'B16', 'Jish');
    INSERT INTO users VALUES (1, 'Warehouse Manager', 'warehouse', 'x', 'WAREHOUSE_MANAGER', NULL, 1), (2, 'Jish Branch', 'jish', 'x', 'BRANCH', 1, 1);
    INSERT INTO items (id, item_code, item_name, category) VALUES (1, 'W0001', 'French fries', 'Frozen Items');
    INSERT INTO orders VALUES (7, 1, '${D}', 'ACCEPTED', 2, 'now', 'now', 1, 'now', NULL, NULL);
    INSERT INTO order_items VALUES (1, 7, 1, 20, 15);
    INSERT INTO inventory_transactions VALUES (1, 1, 'STOCK_ADJUSTMENT', 100, 1, 'STOCK_COUNT', 1, 1, NULL, 'Opening', 1, 'now'), (2, 1, 'BRANCH_ORDER_ACCEPTED', 15, -1, 'ORDER', 7, 1, 1, NULL, 1, 'now');`);
  v1.close();
  const { db, migrated } = openDb(file);
  assert.equal(migrated, true);
  const mgr = db.prepare("SELECT * FROM users WHERE email='warehouse'").get();
  assert.equal(mgr.warehouse_id, 1);
  assert.equal(S.stockOf(db, 1), 85);
  assert.equal(S.getOrder(db, mgr, 7).lines[0].accepted_quantity, 15);
  assert.equal(S.getOrder(db, mgr, 7).source_name, 'Central Warehouse');
  assert.equal(db.prepare('SELECT COUNT(*) n FROM items WHERE warehouse_id=2 AND active=1').get().n, 34);
  assert.throws(() => db.prepare('DELETE FROM inventory_transactions').run(), /append-only/);
  // Jish can now also order from the factory on the same date
  const jish = db.prepare("SELECT * FROM users WHERE email='jish'").get();
  const wings = db.prepare("SELECT id FROM items WHERE item_code='F0006'").get().id;
  S.saveBranchOrder(db, jish, { date: D, source: 2, submit: true, lines: [{ item_id: wings, quantity: 3 }] });
  assert.equal(db.prepare('SELECT COUNT(*) n FROM orders').get().n, 2);
  db.close();
  assert.equal(openDb(file).migrated, false, 'second start does not migrate again');
});

test('branch open-order rules: edit until accepted, one order per day per source', () => {
  const { db, mgr, fmgr, user, item } = setup();
  const jish = user('jish');
  const FF = item('W0001'), OIL = item('W0009'), WINGS = item('F0006');
  const T = S.today();
  const next = (n) => { const x = new Date(T + 'T00:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };

  let info = S.newOrderInfo(db, jish, 1);
  assert.equal(info.open_order, null);
  assert.equal(info.suggested_date, T);

  const o = S.saveBranchOrder(db, jish, { date: T, source: 1, submit: true, lines: [{ item_id: FF, quantity: 10 }] });
  assert.equal(o.status, 'SUBMITTED');
  // Edit a submitted order: stays submitted, lines replaced, no stock movement
  const e = S.saveBranchOrder(db, jish, { order_id: o.id, lines: [{ item_id: FF, quantity: 12 }, { item_id: OIL, quantity: 3 }] });
  assert.equal(e.status, 'SUBMITTED');
  assert.deepEqual(e.lines.map((l) => l.requested_quantity), [12, 3]);
  assert.throws(() => S.saveBranchOrder(db, jish, { order_id: o.id, lines: [] }), /at least one/);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM inventory_transactions').get().n, 0);
  // Cannot add items from the other source to it
  assert.throws(() => S.saveBranchOrder(db, jish, { order_id: o.id, lines: [{ item_id: WINGS, quantity: 1 }] }), /not supplied/);

  // Tomorrow's warehouse order can be started while this one still waits (one order per day per source, audit SC-9)…
  info = S.newOrderInfo(db, jish, 1);
  assert.equal(info.open_order.id, o.id, 'the waiting order is still shown');
  assert.ok(S.dayOrderDates(db, jish).free_dates.includes(next(1)), 'tomorrow is free');
  const tmrw = S.saveBranchOrder(db, jish, { date: next(1), source: 1, submit: false, lines: [{ item_id: FF, quantity: 1 }] });
  assert.equal(tmrw.status, 'DRAFT');
  assert.ok(S.branchDayOrder(db, jish, next(1)).parts.find((p) => p.source.id === 1).editable, 'tomorrow stays editable');
  db.prepare('DELETE FROM order_items WHERE order_id=?').run(tmrw.id); db.prepare('DELETE FROM orders WHERE id=?').run(tmrw.id);
  // …and the factory is free too
  assert.equal(S.newOrderInfo(db, jish, 2).open_order, null);
  const f = S.saveBranchOrder(db, jish, { date: T, source: 2, submit: false, lines: [{ item_id: WINGS, quantity: 4 }] });
  assert.equal(f.status, 'DRAFT');
  assert.equal(S.newOrderInfo(db, jish, 2).open_order.id, f.id, 'a draft also counts as open');

  // Another branch's order cannot be edited
  assert.throws(() => S.saveBranchOrder(db, user('awjam'), { order_id: o.id, lines: [{ item_id: FF, quantity: 1 }] }), /not found/i);

  // After acceptance: locked, and a new warehouse order is allowed — today is taken, so tomorrow is suggested
  S.confirmStockCount(db, mgr, { date: T, reason: 'Opening', lines: [{ item_id: FF, physical_quantity: 50 }, { item_id: OIL, physical_quantity: 50 }] });
  S.acceptOrder(db, mgr, o.id, { lines: [] });
  assert.throws(() => S.saveBranchOrder(db, jish, { order_id: o.id, lines: [{ item_id: FF, quantity: 1 }] }), /already accepted/);
  info = S.newOrderInfo(db, jish, 1);
  assert.equal(info.open_order, null);
  assert.equal(info.suggested_date, next(1));
  assert.throws(() => S.saveBranchOrder(db, jish, { date: T, source: 1, lines: [{ item_id: FF, quantity: 1 }] }), /choose another date/);
  const o2 = S.saveBranchOrder(db, jish, { date: next(1), source: 1, submit: true, lines: [{ item_id: FF, quantity: 2 }] });
  assert.equal(o2.status, 'SUBMITTED');

  // Manager accepting while the branch changed the lines gets a clear message
  S.saveBranchOrder(db, jish, { order_id: o2.id, lines: [{ item_id: OIL, quantity: 2 }] });
  assert.throws(() => S.acceptOrder(db, mgr, o2.id, { lines: [{ item_id: FF, accepted_quantity: 2 }] }), /branch changed this order/);
  assert.ok(fmgr);
});

test('branch orders both sources in one go; each manager gets its own part', () => {
  const { db, mgr, fmgr, user, item } = setup();
  const T = S.today(), jish = user('jish');
  const FF = item('W0001'), JUICE = item('W0014'), WINGS = item('F0006');
  assert.equal(S.dayOrderDates(db, jish).suggested_date, T);
  // a draft for both, then sent
  let day = S.saveDayOrder(db, jish, { date: T, lines: [{ item_id: FF, quantity: 5 }, { item_id: WINGS, quantity: 8 }] });
  assert.deepEqual(day.parts.map((p) => [p.source.code, p.order.status]), [['WH', 'DRAFT'], ['FAC', 'DRAFT']]);
  day = S.saveDayOrder(db, jish, { date: T, submit: true, lines: [{ item_id: FF, quantity: 5 }, { item_id: JUICE, quantity: 2 }, { item_id: WINGS, quantity: 8 }] });
  assert.deepEqual(day.parts.map((p) => [p.source.code, p.order.status, p.order.lines.length]), [['WH', 'SUBMITTED', 2], ['FAC', 'SUBMITTED', 1]]);
  const wo = day.parts[0].order, fo = day.parts[1].order;
  assert.deepEqual(S.listOrders(db, mgr, { date: T }).map((o) => o.id), [wo.id], 'warehouse manager gets the warehouse part');
  assert.deepEqual(S.listOrders(db, fmgr, { date: T }).map((o) => o.id), [fo.id], 'factory manager gets the factory part');
  assert.equal(S.dayOrderDates(db, jish).free_dates.includes(T), false);
  // the factory accepts its part; the branch can still change the warehouse part, not the factory one
  S.acceptOrder(db, fmgr, fo.id, { lines: [] });
  day = S.branchDayOrder(db, jish, T);
  assert.deepEqual(day.parts.map((p) => p.editable), [true, false]);
  assert.throws(() => S.saveDayOrder(db, jish, { date: T, submit: true, lines: [{ item_id: FF, quantity: 6 }, { item_id: WINGS, quantity: 9 }] }), /Factory: Already accepted/);
  day = S.saveDayOrder(db, jish, { date: T, submit: true, lines: [{ item_id: FF, quantity: 6 }, { item_id: WINGS, quantity: 8 }] });
  assert.equal(day.parts[0].order.lines.find((l) => l.item_id === FF).requested_quantity, 6);
  assert.throws(() => S.saveDayOrder(db, jish, { date: T, submit: true, lines: [{ item_id: WINGS, quantity: 8 }] }), /already sent/);
  // a draft part left empty is removed
  const T1 = S.addDays(T, 1), awjam = user('awjam');
  S.saveDayOrder(db, awjam, { date: T1, lines: [{ item_id: FF, quantity: 1 }, { item_id: WINGS, quantity: 1 }] });
  day = S.saveDayOrder(db, awjam, { date: T1, submit: true, lines: [{ item_id: FF, quantity: 1 }] });
  assert.deepEqual(day.parts.map((p) => p.order?.status ?? null), ['SUBMITTED', null]);
  assert.throws(() => S.saveDayOrder(db, awjam, { date: T1, submit: true, lines: [] }), /at least one/);
});

test('cars by section: frozen and chicken in one car, dry and drinks in another', () => {
  const { db, mgr, fmgr, user, item, driver } = setup();
  const T = S.today(), jish = user('jish'), awjam = user('awjam');
  const FF = item('W0001'), OIL = item('W0009'), JUICE = item('W0014'), WINGS = item('F0006');
  const d1 = driver('Driver 1'), d2 = driver('Driver 2');
  const orderOf = (u, lines) => {
    const day = S.saveDayOrder(db, u, { date: T, submit: true, lines });
    const [w, f] = day.parts.map((p) => p.order);
    S.acceptOrder(db, mgr, w.id, { lines: [] });
    S.acceptOrder(db, fmgr, f.id, { lines: [] });
    return [w.id, f.id];
  };
  const [jw, jf] = orderOf(jish, [{ item_id: FF, quantity: 10 }, { item_id: OIL, quantity: 2 }, { item_id: JUICE, quantity: 6 }, { item_id: WINGS, quantity: 20 }]);
  const [aw, af] = orderOf(awjam, [{ item_id: FF, quantity: 4 }, { item_id: JUICE, quantity: 3 }, { item_id: WINGS, quantity: 5 }]);
  assert.deepEqual(S.getOrder(db, mgr, jw).sections.map((x) => x.section), ['Beverages', 'Dry Items & Cheese', 'Frozen Items']);

  // only the warehouse manager chooses cars
  assert.throws(() => S.setSectionDriver(db, fmgr, { section: 'Chicken', driver_id: d1 }), /warehouse manager/);
  assert.throws(() => S.assignSections(db, fmgr, { date: T, section: 'Chicken', driver_id: d1 }), /warehouse manager/);
  assert.throws(() => S.setSectionDriver(db, mgr, { section: 'Nope', driver_id: d1 }), /Unknown section/);
  for (const sec of ['Frozen Items', 'Chicken']) S.setSectionDriver(db, mgr, { section: sec, driver_id: d1 });
  S.assignSections(db, mgr, { date: T, section: 'Dry Items & Cheese', driver_id: d2 });
  assert.equal(S.getOrder(db, mgr, jw).status, 'ACCEPTED', 'drinks still have no car');
  // usual cars: frozen + chicken → Driver 1; drinks have no usual car, so the branch's driver (Driver 1)
  S.applyDefaultRoutes(db, mgr, T);
  S.assignSections(db, mgr, { date: T, section: 'Beverages', driver_id: d2 });
  assert.equal(S.getOrder(db, mgr, jw).status, 'ASSIGNED');
  assert.equal(S.getOrder(db, mgr, jw).driver_name, 'Driver 1 · Driver 2');

  const pk = S.picking(db, mgr, T);
  const car1 = pk.drivers.find((d) => d.id === d1), car2 = pk.drivers.find((d) => d.id === d2);
  assert.deepEqual(car1.sections.sort(), ['Chicken', 'Frozen Items']);
  assert.deepEqual(car2.sections.sort(), ['Beverages', 'Dry Items & Cheese']);
  assert.deepEqual(car1.stops.map((x) => x.branch_name), ['Jish', 'Awjam'], 'branch stop order kept');
  assert.equal(car1.item_totals.find((i) => i.item_code === 'W0001').quantity, 14);
  assert.equal(car1.item_totals.find((i) => i.item_code === 'F0006').quantity, 25);
  assert.equal(car2.item_totals.find((i) => i.item_code === 'W0014').quantity, 9);
  assert.deepEqual(car1.pickups.map((p) => p.source_code), ['WH', 'FAC']);
  assert.equal(pk.unassigned.length, 0);
  assert.equal(S.picking(db, fmgr, T).drivers.find((d) => d.id === d1).item_totals.map((i) => i.item_code).join(), 'F0006', 'factory sees only its part');

  // Driver 1 loads at the warehouse: frozen goes, the order waits for the drinks car and the factory
  const drv1 = db.prepare('SELECT * FROM users WHERE role=? AND driver_id=?').get('DRIVER', d1);
  const drv2 = db.prepare('SELECT * FROM users WHERE role=? AND driver_id=?').get('DRIVER', d2);
  let r = S.driverRoute(db, drv1);
  assert.deepEqual(r.pickups.map((p) => [p.source_code, p.sections.join('+')]), [['WH', 'Frozen Items'], ['FAC', 'Chicken']]);
  S.driverPickup(db, drv1, { source: 1, date: T });
  assert.equal(S.getOrder(db, mgr, jw).status, 'ASSIGNED');
  // frozen is loaded: its quantities are locked, the drinks can still change
  assert.throws(() => S.acceptOrder(db, mgr, jw, { lines: [{ item_id: FF, accepted_quantity: 9 }] }), /already loaded/);
  S.acceptOrder(db, mgr, jw, { lines: [{ item_id: JUICE, accepted_quantity: 5 }] });
  assert.throws(() => S.assignSections(db, mgr, { order_id: jw, section: 'Frozen Items', driver_id: d2 }), /already loaded/);
  S.dispatch(db, mgr, { driver_id: d2, date: T });
  assert.equal(S.getOrder(db, mgr, jw).status, 'DISPATCHED', 'every section of the warehouse part is loaded');
  assert.equal(S.getOrder(db, fmgr, jf).status, 'ASSIGNED');
  S.dispatch(db, fmgr, { driver_id: d1, date: T });
  assert.equal(S.getOrder(db, fmgr, jf).status, 'DISPATCHED');
  assert.equal(S.getOrder(db, fmgr, af).status, 'DISPATCHED');

  // one stop per branch: Driver 1 delivers frozen + chicken to Jish together
  r = S.driverRoute(db, drv1);
  const jishStop = r.stops.find((x) => x.branch_name === 'Jish');
  assert.deepEqual(jishStop.order_ids.sort(), [jw, jf].sort());
  S.driverDeliver(db, drv1, null, { branch_id: jish.branch_id, date: T });
  assert.ok(S.getOrder(db, fmgr, jf).delivered_at, 'factory part: its only section delivered');
  assert.equal(S.getOrder(db, mgr, jw).delivered_at, null, 'the drinks car has not been yet');
  S.driverDeliver(db, drv2, null, { branch_id: jish.branch_id, date: T });
  assert.ok(S.getOrder(db, mgr, jw).delivered_at);
  assert.throws(() => S.driverDeliver(db, drv2, null, { branch_id: jish.branch_id, date: T }), /Already/);

  // a shortage on frozen counts against Driver 1, not Driver 2
  S.confirmReceiving(db, jish, jw, { lines: [{ item_id: FF, received_quantity: 8 }, { item_id: OIL, received_quantity: 2 }, { item_id: JUICE, received_quantity: 5 }] });
  const st = S.driverStats(db, mgr, {}).drivers;
  assert.equal(st.find((x) => x.id === d1).units_short, 2);
  assert.equal(st.find((x) => x.id === d2).units_short, 0);
  assert.equal(st.find((x) => x.id === d1).stops, 4);
  assert.equal(S.driverProfile(db, mgr, d2).deliveries.length, 2);
  assert.ok(aw);
});

test('orders from before sections get one section row per category, with their driver', () => {
  const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'swms-')), 'old.db');
  let { db } = openDb(file);
  const u = (e) => db.prepare('SELECT * FROM users WHERE email=?').get(e);
  const it = (c) => db.prepare('SELECT id FROM items WHERE item_code=?').get(c).id;
  const mgr = u('warehouse'), jish = u('jish');
  const o = S.saveBranchOrder(db, jish, { date: D, submit: true, lines: [{ item_id: it('W0001'), quantity: 3 }, { item_id: it('W0014'), quantity: 2 }] });
  S.acceptOrder(db, mgr, o.id, { lines: [] });
  // as an older version left it: one driver for the whole order, dispatched, no section rows
  db.exec(`DELETE FROM order_sections; DELETE FROM app_meta WHERE key='orders.sections';
    INSERT INTO driver_assignments (order_id, driver_id, sequence) VALUES (${o.id}, 2, 4);
    UPDATE orders SET status='DISPATCHED', dispatched_at='2026-01-01T05:00:00.000Z' WHERE id=${o.id};`);
  db.close();
  ({ db } = openDb(file));
  const rows = db.prepare('SELECT section, driver_id, sequence, loaded_at FROM order_sections WHERE order_id=? ORDER BY section').all(o.id);
  assert.deepEqual(rows.map((r) => [r.section, r.driver_id, r.sequence, !!r.loaded_at]), [['Beverages', 2, 4, true], ['Frozen Items', 2, 4, true]]);
  db.close();
});

test('drivers: route, pickup, delivery, tasks, tracking', () => {
  const { db, mgr, fmgr, user, item, driver } = setup();
  const T = S.today();
  const d1 = user('driver1'), d2 = user('driver2');
  assert.equal(d1.driver_id, driver('Driver 1'));
  const jish = user('jish'), awjam = user('awjam');
  const FF = item('W0001'), WINGS = item('F0006');
  S.confirmStockCount(db, mgr, { date: T, reason: 'Opening', lines: [{ item_id: FF, physical_quantity: 100 }] });
  const a = S.saveBranchOrder(db, jish, { date: T, source: 1, submit: true, lines: [{ item_id: FF, quantity: 10 }] });
  const b = S.saveBranchOrder(db, awjam, { date: T, source: 1, submit: true, lines: [{ item_id: FF, quantity: 5 }] });
  const f = S.saveBranchOrder(db, jish, { date: T, source: 2, submit: true, lines: [{ item_id: WINGS, quantity: 8 }] });
  [a, b].forEach((o) => S.acceptOrder(db, mgr, o.id, { lines: [] }));
  S.acceptOrder(db, fmgr, f.id, { lines: [] });
  S.applyDefaultRoutes(db, mgr, T);   // Jish + Awjam, warehouse and factory → Driver 1

  let r = S.driverRoute(db, d1);
  assert.equal(r.stops.length, 2, 'one stop per branch: Jish gets its warehouse and factory parts together');
  assert.deepEqual(r.stops.find((x) => x.branch_name === 'Jish').parts.map((p) => p.section), ['Chicken', 'Frozen Items']);
  assert.deepEqual(r.pickups.map((p) => p.source_code).sort(), ['FAC', 'WH']);
  const whPick = r.pickups.find((p) => p.source_code === 'WH');
  assert.equal(whPick.totals.find((x) => x.item_code === 'W0001').quantity, 15);
  assert.equal(S.driverRoute(db, d2).stops.length, 0, 'other driver sees nothing');

  // cannot deliver before loading; cannot touch another driver's stop
  assert.throws(() => S.driverDeliver(db, d1, a.id), /Load this order/);
  assert.throws(() => S.driverDeliver(db, d2, a.id), /not found/i);
  assert.throws(() => S.driverPickup(db, d2, { source: 1, date: T }), /Nothing to load/);
  assert.equal(S.driverPickup(db, d1, { source: 1, date: T }).loaded, 2);
  assert.equal(S.getOrder(db, mgr, a.id).status, 'DISPATCHED');
  assert.equal(S.getOrder(db, mgr, a.id).dispatched_by_name, 'Driver 1');
  assert.equal(S.getOrder(db, fmgr, f.id).status, 'ASSIGNED', 'factory not loaded yet');
  S.driverDeliver(db, d1, a.id);
  assert.throws(() => S.driverDeliver(db, d1, a.id), /Already/);
  assert.ok(S.getOrder(db, mgr, a.id).delivered_at);
  assert.equal(S.getOrder(db, mgr, a.id).status, 'DISPATCHED', 'branch still has to confirm');
  r = S.driverRoute(db, d1);
  assert.deepEqual(r.stops.map((x) => [x.branch_name, x.stage]), [['Jish', 'TO_LOAD'], ['Awjam', 'ON_THE_WAY']], 'Jish still waits for its factory part');
  assert.equal(db.prepare('SELECT COUNT(*) n FROM inventory_transactions').get().n, 4, 'driver actions post no stock (opening + 3 acceptances)');

  // branch receives with a shortage → counted against the driver
  S.confirmReceiving(db, jish, a.id, { lines: [{ item_id: FF, received_quantity: 8 }] });
  S.driverDeliver(db, d1, b.id);
  S.confirmReceiving(db, awjam, b.id, { lines: [{ item_id: FF, received_quantity: 5 }] });

  // tasks: warehouse manager only
  assert.throws(() => S.createTask(db, fmgr, { driver_id: d1.driver_id, title: 'x' }), /warehouse manager/);
  assert.throws(() => S.createTask(db, mgr, { driver_id: d1.driver_id, title: '' }), /title/);
  const yesterday = (() => { const x = new Date(T + 'T00:00:00Z'); x.setUTCDate(x.getUTCDate() - 1); return x.toISOString().slice(0, 10); })();
  const t1 = S.createTask(db, mgr, { driver_id: d1.driver_id, title: 'Pick up cups from ABC Food', due_date: T });
  const t2 = S.createTask(db, mgr, { driver_id: d1.driver_id, title: 'Car wash', due_date: yesterday });
  const t3 = S.createTask(db, mgr, { driver_id: d1.driver_id, title: 'Fuel' });
  assert.equal(S.listTasks(db, d1).length, 3);
  assert.equal(S.listTasks(db, d2).length, 0);
  assert.throws(() => S.completeTask(db, d2, t1.id), /not found/i);
  S.completeTask(db, d1, t1.id, { note: '2 cartons' });
  assert.throws(() => S.completeTask(db, d1, t1.id), /already done/);
  S.cancelTask(db, mgr, t3.id);
  assert.throws(() => S.cancelTask(db, mgr, t3.id), /Only open/);

  const st = S.driverStats(db, mgr, {}).drivers.find((x) => x.id === d1.driver_id);
  assert.equal(st.stops, 2);
  assert.equal(st.delivered, 2);
  assert.equal(st.diff_orders, 1);
  assert.equal(st.units_short, 2);
  assert.deepEqual([st.tasks_assigned, st.tasks_done, st.tasks_open, st.tasks_overdue], [2, 1, 1, 1]);
  assert.equal(st.login, 'driver1');
  const prof = S.driverProfile(db, mgr, d1.driver_id, {});
  assert.equal(prof.deliveries.find((x) => x.id === a.id).net_short, 2);
  assert.equal(prof.tasks.find((x) => x.id === t2.id).overdue, 1);
  assert.throws(() => S.driverRoute(db, mgr), /Driver login required/);

  // add a driver with a login; rename keeps login in sync
  const nd = S.addDriver(db, mgr, { name: 'Driver 4', phone: '0550000000', email: 'driver4', password: 'Secret123' });
  assert.equal(user('driver4').driver_id, nd.id);
  assert.throws(() => S.addDriver(db, mgr, { name: 'Driver 5', email: 'driver4', password: 'Secret123' }), /already used/);
  assert.throws(() => S.addDriver(db, mgr, { name: 'Driver 6', email: 'driver6', password: 'abc12' }), /at least 8/); // the same minimum as every other password
  S.updateDriver(db, mgr, nd.id, { name: 'Faisal', phone: '0551111111' });
  assert.equal(user('driver4').name, 'Faisal');
});

test('item master sync: renames by code, deactivates removed codes, keeps units and history', () => {
  const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path');
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'wms-items-')), 'x.db');
  let { db } = openDb(file);
  const mgr = db.prepare("SELECT * FROM users WHERE email='warehouse'").get();
  // simulate an older list: an extra code that no longer exists, an old name, a manager-set unit
  db.prepare("INSERT INTO items (item_code, item_name, category, warehouse_id) VALUES ('W0016','Mixed fruit juice','Beverages',1)").run();
  const oldId = db.prepare("SELECT id FROM items WHERE item_code='W0016'").get().id;
  S.confirmStockCount(db, mgr, { date: D, reason: 'Opening', lines: [{ item_id: oldId, physical_quantity: 5 }] });
  db.prepare("UPDATE items SET item_name='Clorox OLD', unit='carton' WHERE item_code='W0057'").run();
  db.prepare("UPDATE app_meta SET value='old' WHERE key='items_version'").run();
  db.close();
  ({ db } = openDb(file));
  const w16 = db.prepare("SELECT * FROM items WHERE item_code='W0016'").get();
  assert.equal(w16.active, 0);
  assert.equal(S.stockOf(db, w16.id), 5, 'history kept');
  assert.ok(!S.listItems(db, { warehouse_id: 1 }).some((i) => i.item_code === 'W0016'));
  const clorox = db.prepare("SELECT * FROM items WHERE item_code='W0057'").get();
  assert.equal(clorox.item_name, 'Clorox');
  assert.equal(clorox.unit, 'carton', 'unit kept');
  db.close();
});

test('reorder level alerts', () => {
  const { db, mgr, fmgr, user, item } = setup();
  const FF = item('W0001'), OIL = item('W0009'), SALT = item('W0011'), WINGS = item('F0011');
  S.confirmStockCount(db, mgr, { date: D, reason: 'Opening', lines: [{ item_id: FF, physical_quantity: 100 }, { item_id: OIL, physical_quantity: 50 }, { item_id: SALT, physical_quantity: 0 }] });
  assert.equal(S.setReorderLevel(db, mgr, FF, { reorder_level: 30 }).reorder_level, 30);
  S.setReorderLevel(db, mgr, OIL, { reorder_level: 10 });
  S.setReorderLevel(db, mgr, SALT, { reorder_level: 5 });
  assert.throws(() => S.setReorderLevel(db, fmgr, FF, { reorder_level: 5 }), /not found/i, 'factory manager cannot set warehouse levels');
  assert.throws(() => S.setReorderLevel(db, mgr, FF, { reorder_level: -1 }), /Invalid/);
  let h = S.managerHome(db, mgr);
  assert.deepEqual(h.alerts.map((a) => [a.item_code, a.kind]), [['W0011', 'OUT']]);
  assert.equal(h.counts.to_reorder, 1);

  // accepting an order takes fries from 100 to 25 → at/below 30 → REORDER
  const o = S.saveBranchOrder(db, user('jish'), { date: D, source: 1, submit: true, lines: [{ item_id: FF, quantity: 75 }] });
  S.acceptOrder(db, mgr, o.id, { lines: [] });
  h = S.managerHome(db, mgr);
  assert.deepEqual(h.alerts.map((a) => [a.item_code, a.kind]), [['W0011', 'OUT'], ['W0001', 'REORDER']]);
  assert.equal(h.alerts[1].reorder_level, 30);
  assert.equal(h.counts.to_reorder, 2);
  const inv = S.inventory(db, mgr);
  assert.equal(inv.find((i) => i.id === FF).needs_reorder, true);
  assert.equal(inv.find((i) => i.id === OIL).needs_reorder, false);
  // exactly at the level also alerts
  S.confirmStockCount(db, mgr, { date: D, reason: 'Count', lines: [{ item_id: OIL, physical_quantity: 10 }] });
  assert.ok(S.managerHome(db, mgr).alerts.some((a) => a.item_code === 'W0009' && a.kind === 'REORDER'));
  // receiving stock clears it; clearing the level removes the alert
  S.supplierReceipt(db, mgr, { supplier_name: 'ABC Food', date: D, lines: [{ item_id: FF, quantity: 100 }] });
  S.setReorderLevel(db, mgr, OIL, { reorder_level: '' });
  assert.deepEqual(S.managerHome(db, mgr).alerts.map((a) => a.item_code), ['W0011']);
  assert.equal(S.managerHome(db, mgr).counts.to_reorder, 1);
  // factory alerts are separate
  S.setReorderLevel(db, fmgr, WINGS, { reorder_level: 20 });
  S.confirmStockCount(db, fmgr, { date: D, reason: 'Opening', lines: [{ item_id: WINGS, physical_quantity: 12 }] });
  assert.deepEqual(S.managerHome(db, fmgr).alerts.map((a) => [a.item_code, a.kind]), [['F0011', 'REORDER']]);
  assert.ok(!S.managerHome(db, mgr).alerts.some((a) => a.item_code === 'F0011'));
});

test('finance: costs, valued reports, statement, stock value, history of prices', () => {
  const { db, mgr, fmgr, acc, cfo, user, item, branch } = setup();
  const FF = item('W0001'), OIL = item('W0009'), WINGS = item('F0011');
  const jish = user('jish');
  const prev = S.addDays(D, -1);
  assert.equal(S.money('12.5'), 1250);
  assert.equal(S.money('1,234.05'), 123405);
  assert.throws(() => S.money('1.234'), /Invalid/);
  // only the accountant sets costs
  assert.throws(() => F.setItemCosts(db, cfo, { lines: [{ item_id: FF, unit_cost: '1' }] }), /Only the accountant/);
  assert.throws(() => F.listItemCosts(db, mgr, {}), /Accounts access/);
  F.setItemCosts(db, acc, { effective_from: prev, lines: [{ item_id: FF, unit_cost: '40' }, { item_id: OIL, unit_cost: '12.50' }, { item_id: WINGS, unit_cost: '18' }] });
  F.setItemCosts(db, acc, { effective_from: D, lines: [{ item_id: FF, unit_cost: '45' }] });
  assert.equal(F.setItemCosts(db, acc, { effective_from: D, lines: [{ item_id: FF, unit_cost: '45' }] }).saved, 0, 'unchanged cost not duplicated');
  const costs = F.listItemCosts(db, acc, {});
  assert.equal(costs.find((c) => c.id === FF).unit_cost_h, 4500);
  assert.equal(F.listItemCosts(db, acc, { date: prev }).find((c) => c.id === FF).unit_cost_h, 4000, 'old cost kept by date');
  assert.equal(F.costHistory(db, acc, FF).length, 2);

  S.confirmStockCount(db, mgr, { date: prev, reason: 'Opening', lines: [{ item_id: FF, physical_quantity: 100 }, { item_id: OIL, physical_quantity: 50 }] });
  S.confirmStockCount(db, fmgr, { date: prev, reason: 'Opening', lines: [{ item_id: WINGS, physical_quantity: 80 }] });
  // yesterday: 10 fries at 40; today: 5 fries at 45 + 2 oil at 12.50; factory 4 wings at 18
  const o1 = S.saveBranchOrder(db, jish, { date: prev, source: 1, submit: true, lines: [{ item_id: FF, quantity: 10 }] });
  S.acceptOrder(db, mgr, o1.id, { lines: [] });
  const o2 = S.saveBranchOrder(db, jish, { date: D, source: 1, submit: true, lines: [{ item_id: FF, quantity: 5 }, { item_id: OIL, quantity: 2 }] });
  S.acceptOrder(db, mgr, o2.id, { lines: [] });
  const o3 = S.saveBranchOrder(db, jish, { date: D, source: 2, submit: true, lines: [{ item_id: WINGS, quantity: 4 }] });
  S.acceptOrder(db, fmgr, o3.id, { lines: [] });

  const rep = F.valueAcceptedReport(db, acc, S.acceptedReport(db, acc, { branch_id: branch('Jish'), from: prev, to: D }));
  assert.equal(rep.items.find((i) => i.item_code === 'W0001').value_h, 10 * 4000 + 5 * 4500);
  assert.equal(rep.total_value_h, 62500 + 2 * 1250 + 4 * 1800);
  const mrep = F.valueAcceptedReport(db, mgr, S.acceptedReport(db, mgr, { branch_id: branch('Jish'), from: prev, to: D }));
  assert.equal(mrep.total_value_h, undefined, 'managers do not see values');

  const sum = F.branchesSummary(db, cfo, { from: prev, to: D });
  const j = sum.branches.find((b) => b.branch_name === 'Jish');
  assert.deepEqual([j.wh_value_h, j.fac_value_h, j.total_value_h, j.wh_orders, j.fac_orders], [65000, 7200, 72200, 2, 1]);
  assert.equal(sum.totals.total_value_h, 72200);

  const st = F.branchStatement(db, acc, { branch_id: branch('Jish'), month: D.slice(0, 7) });
  assert.equal(st.company.company_name, 'SpicyMeal');
  assert.ok(st.orders.length >= 2);

  const sv = F.stockValue(db, acc, { date: D, source: 1 });
  assert.equal(sv.items.find((i) => i.id === FF).quantity, 85);
  assert.equal(sv.items.find((i) => i.id === FF).value_h, 85 * 4500);
  const svPrev = F.stockValue(db, acc, { date: S.addDays(D, -2), source: 1 });
  assert.equal(svPrev.items.find((i) => i.id === FF).quantity, 0, 'stock before the opening count');
  assert.throws(() => F.stockValue(db, mgr, {}), /Accounts access/);
});

test('finance: supplier invoices, payment requests and CFO workflow', () => {
  const { db, mgr, fmgr, acc, cfo, item } = setup();
  const FF = item('W0001'), RAW = item('FR001');
  F.saveSupplier(db, acc, null, { supplier_name: 'Al Watania Poultry', vat_number: '300000000000003', iban: 'SA03 8000 0000 6080 1016 7519', payment_terms_days: 30 });
  assert.throws(() => F.saveSupplier(db, acc, null, { supplier_name: 'X', iban: '123' }), /IBAN/);
  assert.throws(() => F.saveSupplier(db, mgr, null, { supplier_name: 'Y' }), /Only the accountant/);
  // manager receives with invoice + prices; another without prices
  const r1 = S.supplierReceipt(db, mgr, { supplier_name: 'ABC Food', invoice_no: 'INV-100', date: D, lines: [{ item_id: FF, quantity: 10, unit_price: '40' }] });
  const r2 = S.supplierReceipt(db, mgr, { supplier_name: 'ABC Food', date: D, lines: [{ item_id: FF, quantity: 5 }] });
  const r3 = S.supplierReceipt(db, fmgr, { supplier_name: 'Al Watania Poultry', invoice_no: 'W-9', date: D, lines: [{ item_id: RAW, quantity: 100, unit_price: '9.75' }] });
  assert.throws(() => S.supplierReceipt(db, mgr, { supplier_name: 'ABC Food', date: D, lines: [{ item_id: FF, quantity: 1, unit_price: 'abc' }] }), /Invalid unit price/);
  const inv = F.listSupplierInvoices(db, acc, { from: D, to: D });
  assert.deepEqual(inv.receipts.map((r) => [r.id, r.state]).sort(), [[r1.id, 'TO_CHECK'], [r2.id, 'INCOMPLETE'], [r3.id, 'TO_CHECK']].sort());
  assert.equal(inv.receipts.find((r) => r.id === r1.id).total_h, 40000);

  // cannot check an incomplete invoice; accountant completes it
  assert.throws(() => F.setInvoiceMatched(db, acc, r2.id, { matched: true }), /invoice number/);
  F.updateSupplierInvoice(db, acc, r2.id, { invoice_no: 'INV-101', lines: [{ item_id: FF, unit_price: '41.50' }] });
  F.setInvoiceMatched(db, acc, r1.id, { matched: true });
  F.setInvoiceMatched(db, acc, r2.id, { matched: true, note: 'Price per invoice' });
  assert.throws(() => F.updateSupplierInvoice(db, acc, r2.id, { invoice_no: 'X' }), /Un-check/);

  const abc = db.prepare("SELECT id FROM suppliers WHERE supplier_name='ABC Food'").get().id;
  const wat = db.prepare("SELECT id FROM suppliers WHERE supplier_name='Al Watania Poultry'").get().id;
  assert.equal(F.payableReceipts(db, acc, { supplier_id: abc }).filter((r) => r.ready).length, 2);
  assert.throws(() => F.createPaymentRequest(db, acc, { supplier_id: abc, receipt_ids: [r3.id] }), /not available/);
  assert.throws(() => F.createPaymentRequest(db, acc, { supplier_id: wat, receipt_ids: [r3.id] }), /checked/);
  assert.throws(() => F.createPaymentRequest(db, cfo, { supplier_id: abc, receipt_ids: [r1.id] }), /Only the accountant/);

  const pr = F.createPaymentRequest(db, acc, { supplier_id: abc, receipt_ids: [r1.id, r2.id], add_vat: true, notes: 'September' });
  assert.match(pr.number, /^PR-\d{4}-0001$/);
  assert.equal(pr.subtotal_h, 40000 + 5 * 4150);
  assert.equal(pr.vat_h, Math.round(pr.subtotal_h * 0.15));
  assert.equal(pr.total_h, pr.subtotal_h + pr.vat_h);
  assert.equal(pr.receipts.length, 2);
  assert.equal(pr.receipts[0].lines[0].item_code, 'W0001');
  assert.equal(pr.company.company_name, 'SpicyMeal');
  // receipts are locked into the request
  assert.throws(() => F.createPaymentRequest(db, acc, { supplier_id: abc, receipt_ids: [r1.id] }), /not available/);
  assert.throws(() => F.updateSupplierInvoice(db, acc, r1.id, { invoice_no: 'Z' }), /payment request/);
  assert.equal(F.listSupplierInvoices(db, acc, { from: D, to: D }).receipts.find((r) => r.id === r1.id).state, 'IN_REQUEST');

  // CFO: approve → paid; accountant cannot approve; paid needs a reference
  assert.throws(() => F.approveRequest(db, acc, pr.id), /Only the CFO/);
  assert.throws(() => F.markPaid(db, cfo, pr.id, { payment_ref: 'T1', paid_from: 'X' }), /submitted/);
  F.approveRequest(db, cfo, pr.id);
  assert.throws(() => F.cancelRequest(db, acc, pr.id), /approved/);
  assert.throws(() => F.markPaid(db, cfo, pr.id, { paid_from: 'X' }), /reference/);
  assert.throws(() => F.markPaid(db, cfo, pr.id, { payment_ref: 'TRF-555' }), /bank account/);
  const paid = F.markPaid(db, cfo, pr.id, { payment_ref: 'TRF-555', paid_date: D, paid_from: 'Al Rajhi Bank · SA12' });
  assert.equal(paid.paid_from, 'Al Rajhi Bank · SA12');
  assert.equal(paid.status, 'PAID');
  assert.deepEqual(paid.history.map((h) => h.action), ['PAYMENT_REQUESTED', 'PAYMENT_APPROVED', 'PAYMENT_PAID']);
  assert.equal(F.listSupplierInvoices(db, acc, { from: D, to: D }).receipts.find((r) => r.id === r1.id).state, 'PAID');

  // rejection releases receipts
  F.setInvoiceMatched(db, acc, r3.id, { matched: true });
  const pr2 = F.createPaymentRequest(db, acc, { supplier_id: wat, receipt_ids: [r3.id], add_vat: false });
  assert.equal(pr2.vat_h, 0);
  assert.equal(pr2.number.endsWith('0002'), true);
  assert.equal(pr2.due_date, S.addDays(S.today(), 30), 'due date from supplier payment terms');
  assert.throws(() => F.rejectRequest(db, cfo, pr2.id, {}), /reason/);
  F.rejectRequest(db, cfo, pr2.id, { reason: 'Wrong invoice amount' });
  assert.equal(F.payableReceipts(db, acc, { supplier_id: wat }).length, 1, 'receipt available again');
  const home = F.financeHome(db, cfo);
  assert.equal(home.paid_this_month_h > 0 || D.slice(0, 7) !== S.today().slice(0, 7), true);
});

test('finance: factory yield, month-end lock, change log', () => {
  const { db, mgr, fmgr, acc, cfo, user, item } = setup();
  const RAW = item('FR001'), WINGS = item('F0011'), DRUM = item('F0013'), FF = item('W0001');
  S.recordProduction(db, fmgr, { date: D, inputs: [{ item_id: RAW, quantity: 50 }], outputs: [{ item_id: WINGS, quantity: 200 }, { item_id: DRUM, quantity: 100 }] });
  const y = F.factoryYield(db, acc, { from: D, to: D });
  assert.equal(y.totals.used, 50);
  assert.equal(y.totals.produced, 300);
  assert.equal(y.totals.per_raw_unit, 6);
  assert.equal(y.outputs.find((o) => o.item_code === 'F0011').per_raw_unit, 4);

  // lock a past month
  const lastMonth = (() => { const d = new Date(D + 'T00:00:00Z'); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() - 1); return d.toISOString().slice(0, 7); })();
  const inLast = `${lastMonth}-15`;
  S.confirmStockCount(db, mgr, { date: inLast, reason: 'Opening', lines: [{ item_id: FF, physical_quantity: 10 }] });
  assert.throws(() => F.lockPeriod(db, mgr, { month: lastMonth }), /Only the accountant/);
  assert.throws(() => F.lockPeriod(db, acc, { month: '2999-01' }), /future/);
  F.lockPeriod(db, acc, { month: lastMonth });
  assert.throws(() => F.lockPeriod(db, acc, { month: lastMonth }), /already closed/);
  assert.ok(F.listPeriods(db, cfo).find((p) => p.month === lastMonth).locked);
  // every quantity/stock/price change dated in that month is refused
  assert.throws(() => S.confirmStockCount(db, mgr, { date: inLast, reason: 'x', lines: [{ item_id: FF, physical_quantity: 1 }] }), /closed/);
  assert.throws(() => S.supplierReceipt(db, mgr, { supplier_name: 'ABC Food', date: inLast, lines: [{ item_id: FF, quantity: 1 }] }), /closed/);
  assert.throws(() => S.saveBranchOrder(db, user('jish'), { date: inLast, source: 1, submit: true, lines: [{ item_id: FF, quantity: 1 }] }), /closed/);
  assert.throws(() => S.recordProduction(db, fmgr, { date: inLast, outputs: [{ item_id: WINGS, quantity: 1 }] }), /closed/);
  assert.throws(() => F.setItemCosts(db, acc, { effective_from: inLast, lines: [{ item_id: FF, unit_cost: '1' }] }), /closed/);
  assert.throws(() => F.setItemCosts(db, acc, { effective_from: `${lastMonth}-01`, lines: [{ item_id: FF, unit_cost: '1' }] }), /closed/);
  // today still works
  S.confirmStockCount(db, mgr, { date: D, reason: 'ok', lines: [{ item_id: FF, physical_quantity: 12 }] });
  // reopen needs a reason
  assert.throws(() => F.askReopen(db, acc, { month: lastMonth }), /reason/);
  F.decideReopen(db, cfo, F.askReopen(db, acc, { month: lastMonth, reason: 'Late supplier invoice' }).id, { approve: true }); // the accountant asks, the CFO reopens
  S.confirmStockCount(db, mgr, { date: inLast, reason: 'late', lines: [{ item_id: FF, physical_quantity: 11 }] });

  const log = F.listAudit(db, cfo, { from: S.addDays(D, -60), to: D });
  const acts = log.entries.map((e) => e.action);
  for (const a of ['PRODUCTION', 'STOCK_COUNT', 'PERIOD_LOCKED', 'PERIOD_UNLOCKED']) assert.ok(acts.includes(a), a);
  assert.ok(log.entries.find((e) => e.action === 'PERIOD_UNLOCKED').summary.includes('Late supplier invoice'));
  assert.throws(() => db.prepare('DELETE FROM audit_log').run(), /append-only/);
  assert.throws(() => F.listAudit(db, mgr, {}), /Accounts access/);
  // order revision is logged with before/after
  const o = S.saveBranchOrder(db, user('jish'), { date: D, source: 1, submit: true, lines: [{ item_id: FF, quantity: 5 }] });
  S.acceptOrder(db, mgr, o.id, { lines: [] });
  S.acceptOrder(db, mgr, o.id, { lines: [{ item_id: FF, accepted_quantity: 3 }] });
  const rev = F.listAudit(db, acc, { action: 'ORDER_REVISED' }).entries[0];
  assert.match(rev.summary, /W0001 5→3/);
});

test('maintenance: requests, scoping, assignment, technician work, close', () => {
  const { db, mgr, fmgr, sup, tech, tech2, acc, user, branch, driver } = setup();
  const jish = user('jish'), awjam = user('awjam'), drv1 = user('driver1');
  // branch request is pinned to its own branch whatever it sends
  const j1 = M.createJob(db, jish, { category: 'LIGHTING', priority: 'HIGH', title: 'Kitchen light flickering', location_type: 'WAREHOUSE', branch_id: branch('Awjam'), kind: 'MANDATORY' });
  assert.equal(j1.location_type, 'BRANCH');
  assert.equal(j1.branch_id, branch('Jish'));
  assert.equal(j1.kind, 'REQUEST', 'only the supervisor creates mandatory jobs');
  assert.equal(j1.status, 'OPEN');
  assert.match(j1.number, /^MJ-\d{4}-0001$/);
  assert.throws(() => M.createJob(db, jish, { category: 'NOPE', title: 'x' }), /category/);
  assert.throws(() => M.createJob(db, tech, { category: 'OTHER', title: 'x' }), /Technicians/);
  assert.throws(() => M.createJob(db, acc, { category: 'OTHER', title: 'x' }), /Accounts/);
  // factory manager request goes to factory; driver needs a vehicle
  const fj = M.createJob(db, fmgr, { category: 'ELECTRICAL', title: 'Cutting machine breaker trips' });
  assert.equal(fj.location_type, 'FACTORY');
  assert.throws(() => M.createJob(db, drv1, { category: 'VEHICLE', title: 'Brakes noisy' }), /vehicle/);
  const van = M.saveAsset(db, sup, null, { name: 'Van 1', kind: 'VEHICLE', tag: 'ABC 1234', location_type: 'COMPANY', driver_id: driver('Driver 1') });
  const dj = M.createJob(db, drv1, { category: 'VEHICLE', title: 'Brakes noisy', asset_id: van.id, priority: 'URGENT' });
  assert.equal(dj.asset_id, van.id);
  // visibility
  assert.equal(M.listJobs(db, jish).length, 1);
  assert.equal(M.listJobs(db, awjam).length, 0);
  assert.throws(() => M.getJob(db, awjam, j1.id), /not found/i);
  assert.equal(M.listJobs(db, mgr).length, 0, 'warehouse manager does not see factory jobs');
  assert.equal(M.listJobs(db, fmgr).length, 1);
  assert.equal(M.listJobs(db, drv1).length, 1);
  assert.equal(M.listJobs(db, sup).length, 3);
  assert.equal(M.listJobs(db, tech).length, 0);
  // requester cannot assign; supervisor assigns → ASSIGNED
  assert.throws(() => M.updateJob(db, jish, j1.id, { tech_id: tech.id }), /supervisor/);
  let j = M.updateJob(db, sup, j1.id, { tech_id: tech.id, due_date: S.addDays(D, -1) });
  assert.equal(j.status, 'ASSIGNED');
  assert.equal(j.overdue, true);
  assert.equal(M.listJobs(db, tech).length, 1);
  assert.throws(() => M.startJob(db, tech2, j1.id), /not found/i, 'other technician cannot see it');
  // requester can no longer cancel once assigned
  assert.throws(() => M.cancelJob(db, jish, j1.id), /cannot cancel/);
  j = M.startJob(db, tech, j1.id);
  assert.equal(j.status, 'IN_PROGRESS');
  M.addNote(db, tech, j1.id, { note: 'Starter replaced, need a new tube' });
  assert.throws(() => M.finishJob(db, tech, j1.id, {}), /what was done/);
  j = M.finishJob(db, tech, j1.id, { work_note: 'Replaced starter and tube' });
  assert.equal(j.status, 'DONE');
  assert.ok(db.prepare("SELECT 1 FROM notifications WHERE user_id=? AND title LIKE 'Work done on your request%'").get(jish.id), 'the branch that reported it hears that the work is done');
  assert.equal(j.can.close, false, 'technician cannot close');
  j = M.sendBack(db, sup, j1.id, { reason: 'Second light still off' });
  assert.equal(j.status, 'IN_PROGRESS');
  M.finishJob(db, tech, j1.id, { work_note: 'Both lights fixed' });
  j = M.closeJob(db, sup, j1.id, { note: 'Checked with branch' });
  assert.equal(j.status, 'CLOSED');
  assert.ok(j.notes.length >= 3);
  assert.ok(j.history.some((h) => /closed/.test(h.summary)));
  // own technician cost (no contractor) is not a bill
  j = M.setJobCost(db, sup, j1.id, { cost: '35.50' });
  assert.equal(j.cost_h, 3550);
  assert.equal(j.bill_state, null);
  // reject / cancel rules
  const j3 = M.createJob(db, jish, { category: 'OTHER', title: 'Paint the wall' });
  assert.throws(() => M.rejectJob(db, sup, j3.id, {}), /reason/);
  assert.equal(M.rejectJob(db, sup, j3.id, { reason: 'Not maintenance' }).status, 'REJECTED');
  const j4 = M.createJob(db, jish, { category: 'PLUMBING', title: 'Sink leak' });
  assert.equal(M.cancelJob(db, jish, j4.id).status, 'CANCELLED');
  const h = M.supervisorHome(db, sup);
  assert.equal(h.counts.new, 2, 'factory + driver requests are new');
  assert.ok(h.attention.some((x) => x.priority === 'URGENT'));
});

test('maintenance: schedules, documents, contractor bills into payment requests', () => {
  const { db, sup, tech, acc, cfo, branch } = setup();
  assert.equal(M.addInterval('2026-01-31', 1, 'MONTH'), '2026-02-28');
  assert.equal(M.addInterval('2026-01-01', 2, 'WEEK'), '2026-01-15');
  // schedule due within lead days creates one job and advances
  const sch = M.saveSchedule(db, sup, null, { title: 'Fire extinguisher check', category: 'GOVERNMENT', location_type: 'BRANCH', branch_id: branch('Jish'),
    every_n: 6, every_unit: 'MONTH', next_due: S.addDays(D, 3), lead_days: 7, tech_id: tech.id });
  assert.equal(sch.jobs, 1);
  assert.equal(sch.next_due, M.addInterval(S.addDays(D, 3), 6, 'MONTH'));
  const sj = M.listJobs(db, sup, { kind: 'MANDATORY' });
  assert.equal(sj.length, 1);
  assert.equal(sj[0].status, 'ASSIGNED');
  assert.equal(sj[0].due_date, S.addDays(D, 3));
  // not duplicated while open, even if the next period is due
  db.prepare('UPDATE maint_schedules SET next_due=? WHERE id=?').run(D, sch.id);
  assert.equal(M.generateDue(db), 0);
  M.finishJob(db, tech, sj[0].id, { work_note: 'All 4 extinguishers OK' });
  M.closeJob(db, sup, sj[0].id, {});
  assert.equal(M.generateDue(db), 1);
  assert.throws(() => M.saveSchedule(db, tech, null, {}), /supervisor/);
  // documents
  const doc = M.saveDocument(db, sup, null, { doc_type: 'Municipality license (Baladiya)', title: 'Jish Baladiya', reference_no: 'B-1', location_type: 'BRANCH', branch_id: branch('Jish'), expires_on: S.addDays(D, 10) });
  assert.equal(doc.status, 'EXPIRING');
  const old = M.saveDocument(db, sup, null, { doc_type: 'Civil Defense certificate', location_type: 'WAREHOUSE', expires_on: S.addDays(D, -1) });
  assert.equal(old.status, 'EXPIRED');
  assert.equal(M.supervisorHome(db, sup).counts.docs_expired, 1);
  const rj = M.renewalJob(db, sup, doc.id, { contractor_name: 'Tasheel Services' });
  assert.equal(rj.category, 'GOVERNMENT');
  assert.equal(rj.status, 'ASSIGNED');
  assert.throws(() => M.renewalJob(db, sup, doc.id), /already open/);
  M.finishJob(db, sup, rj.id, { work_note: 'Renewed at Balady' });
  assert.throws(() => M.closeJob(db, sup, rj.id, { new_expires_on: S.addDays(D, 5) }), /after the current/);
  M.closeJob(db, sup, rj.id, { new_expires_on: S.addDays(D, 365), new_reference_no: 'B-2' });
  const renewed = M.listDocuments(db, sup).find((d) => d.id === doc.id);
  assert.equal(renewed.status, 'VALID');
  assert.equal(renewed.reference_no, 'B-2');
  // contractor bill → accounts check → payment request → CFO paid
  let j = M.getJob(db, sup, rj.id);
  assert.equal(j.bill_state, null, 'no cost yet');
  j = M.setJobCost(db, sup, rj.id, { cost: '1200', invoice_no: 'TS-77' });
  assert.equal(j.bill_state, 'TO_CHECK');
  assert.throws(() => M.checkJobBill(db, sup, rj.id, { matched: true }), /accountant/);
  const contractor = j.contractor_id;
  assert.equal(F.payableJobs(db, acc, { supplier_id: contractor })[0].ready, false);
  assert.throws(() => F.createPaymentRequest(db, acc, { supplier_id: contractor, job_ids: [rj.id] }), /checked/);
  j = M.checkJobBill(db, acc, rj.id, { matched: true });
  assert.equal(j.bill_state, 'MATCHED');
  assert.throws(() => M.setJobCost(db, sup, rj.id, { cost: '1300' }), /check/);
  assert.equal(F.financeHome(db, acc).maint_bills_ready, 1);
  const pr = F.createPaymentRequest(db, acc, { supplier_id: contractor, job_ids: [rj.id], add_vat: true });
  assert.equal(pr.subtotal_h, 120000);
  assert.equal(pr.total_h, 138000);
  assert.equal(pr.jobs.length, 1);
  assert.equal(pr.jobs[0].invoice_no, 'TS-77');
  assert.equal(M.getJob(db, sup, rj.id).bill_state, 'IN_REQUEST');
  assert.throws(() => F.createPaymentRequest(db, acc, { supplier_id: contractor, job_ids: [rj.id] }), /not available/);
  F.approveRequest(db, cfo, pr.id);
  F.markPaid(db, cfo, pr.id, { payment_ref: 'T-1', paid_from: 'Bank' });
  assert.equal(M.getJob(db, acc, rj.id).bill_state, 'PAID');
  assert.equal(M.getJob(db, acc, rj.id).can.cost, false);
  const rep = M.costReport(db, acc, { from: S.addDays(D, -1), to: S.addDays(D, 1) });
  assert.equal(rep.total_h, 120000);
  assert.equal(rep.by_category.find((g) => g.key === 'GOVERNMENT').cost_h, 120000);
  // month lock blocks cost changes
  const j5 = M.createJob(db, sup, { category: 'OTHER', title: 'x', location_type: 'COMPANY' });
  db.prepare('INSERT INTO periods (month, locked, locked_by, locked_at) VALUES (?,1,?,?)').run(D.slice(0, 7), acc.id, new Date().toISOString());
  assert.throws(() => M.setJobCost(db, sup, j5.id, { cost: '5' }), /closed/);
});

test('status guards', () => {
  const { db, mgr, user, item, driver } = setup();
  const FF = item('W0001');
  S.confirmStockCount(db, mgr, { date: D, reason: 'Opening', lines: [{ item_id: FF, physical_quantity: 50 }] });
  const jish = user('jish'), awjam = user('awjam');
  const o = S.saveBranchOrder(db, jish, { date: D, submit: true, lines: [{ item_id: FF, quantity: 10 }] });
  assert.throws(() => S.dispatch(db, mgr, { order_ids: [o.id] }), /assigned/);
  assert.throws(() => S.confirmReceiving(db, jish, o.id, { lines: [{ item_id: FF, received_quantity: 10 }] }), /not been dispatched/);
  S.acceptOrder(db, mgr, o.id, { lines: [] });
  assert.throws(() => S.acceptOrder(db, mgr, o.id, { lines: [{ item_id: FF, accepted_quantity: 0 }] }), /reject/);
  S.applyDefaultRoutes(db, mgr, D);
  assert.equal(S.getOrder(db, mgr, o.id).driver_id, driver('Driver 1'));
  S.dispatch(db, mgr, { order_ids: [o.id] });
  assert.throws(() => S.acceptOrder(db, mgr, o.id, { lines: [{ item_id: FF, accepted_quantity: 5 }] }), /before dispatch/);
  assert.throws(() => S.getOrder(db, awjam, o.id), /not found/i, 'other branch cannot see it');
  assert.throws(() => S.confirmReceiving(db, awjam, o.id, { lines: [] }), /not found/i);
  assert.throws(() => S.confirmReceiving(db, jish, o.id, { lines: [] }), /every item/);
  S.confirmReceiving(db, jish, o.id, { lines: [{ item_id: FF, received_quantity: 9 }] });
  assert.throws(() => S.confirmReceiving(db, jish, o.id, { lines: [{ item_id: FF, received_quantity: 9 }] }), /already/);
  const o2 = S.saveBranchOrder(db, awjam, { date: D, submit: true, lines: [{ item_id: FF, quantity: 10 }] });
  assert.throws(() => S.rejectOrder(db, mgr, o2.id, {}), /reason/);
  assert.equal(S.rejectOrder(db, mgr, o2.id, { reason: 'Duplicate' }).status, 'REJECTED');
});

test('a rejected order is the responsibility of the department that rejected it', () => {
  const { db, mgr, fmgr, user, item } = setup();
  const DBD = require('../src/dashboard');
  const FF = item('W0001'), T = S.today(), jish = user('jish');
  S.confirmStockCount(db, mgr, { date: T, reason: 'Opening', lines: [{ item_id: FF, physical_quantity: 50 }] });
  const stock = () => S.getOrder(db, mgr, o.id).lines[0].stock;
  const o = S.saveBranchOrder(db, jish, { date: T, submit: true, lines: [{ item_id: FF, quantity: 5 }] });
  S.rejectOrder(db, mgr, o.id, { reason: 'Not enough' });
  // the branch loses no points; the warehouse carries it, with the name of who rejected
  const sc = DBD.branchScorecard(db, user('admin'), {});
  const wh = sc.departments.find((d) => d.id === o.warehouse_id), other = sc.departments.find((d) => d.id !== o.warehouse_id);
  assert.deepEqual([wh.orders, wh.rejected, wh.rejected_by.map((x) => [x.name, x.n])], [1, 1, [[mgr.name, 1]]]);
  assert.deepEqual([other.orders, other.rejected, other.rejected_by], [0, 0, []]);
  assert.equal(sc.branches.find((b) => b.branch_name === 'Jish').lost.rejected, undefined);
  // the branch cannot order again for that day, and another department cannot touch it
  assert.throws(() => S.saveBranchOrder(db, jish, { date: T, submit: true, lines: [{ item_id: FF, quantity: 3 }] }), /already an order/);
  assert.throws(() => S.acceptOrder(db, fmgr, o.id, { lines: [] }), /not found/i);
  // the department puts it right with a lower quantity: stock leaves once, and it no longer counts as rejected
  assert.equal(stock(), 50);
  const a = S.acceptOrder(db, mgr, o.id, { lines: [{ item_id: FF, accepted_quantity: 3 }], version: S.getOrder(db, mgr, o.id).version });
  assert.deepEqual([a.status, a.reject_reason, a.totals.accepted, stock()], ['ACCEPTED', null, 3, 47]);
  assert.equal(DBD.branchScorecard(db, user('admin'), {}).departments.find((d) => d.id === o.warehouse_id).rejected, 0);
  // once the day has passed it stays rejected
  const old = S.saveBranchOrder(db, user('awjam'), { date: T, submit: true, lines: [{ item_id: FF, quantity: 5 }] });
  S.rejectOrder(db, mgr, old.id, { reason: 'No stock' });
  db.prepare('UPDATE orders SET order_date=? WHERE id=?').run(S.addDays(T, -1), old.id);
  assert.throws(() => S.acceptOrder(db, mgr, old.id, { lines: [] }), /has passed/);
});

test('an order on the road when its month is closed can still be received, and the closed month does not change', () => {
  const { db, mgr, acc, user, item } = setup();
  const L = require('../src/ledger');
  const FF = item('W0001'), T = S.today(), jish = user('jish');
  F.setItemCosts(db, acc, { effective_from: S.addDays(T, -70), lines: [{ item_id: FF, unit_cost: '10' }] });
  const o = S.saveBranchOrder(db, jish, { date: T, submit: true, lines: [{ item_id: FF, quantity: 10 }] });
  S.acceptOrder(db, mgr, o.id, { lines: [] }); S.assignOrder(db, mgr, o.id, { driver_id: 1, sequence: 1 }); S.dispatch(db, mgr, { order_ids: [o.id] });
  const d = S.addDays(T.slice(0, 8) + '01', -1), month = d.slice(0, 7); // the last day of last month
  db.prepare('UPDATE orders SET order_date=? WHERE id=?').run(d, o.id);
  F.lockPeriod(db, acc, { month });
  const closed = () => JSON.stringify(db.prepare('SELECT l.account_id, l.amount_h FROM gl_lines l JOIN gl_entries e ON e.id=l.entry_id WHERE e.entry_date<=? ORDER BY l.id').all(d));
  const before = closed();
  assert.equal(S.confirmReceiving(db, jish, o.id, { lines: [{ item_id: FF, received_quantity: 8 }] }).status, 'RECEIVED');
  L.sync(db, { force: true });
  assert.equal(closed(), before, 'the closed month is unchanged');
  const fix = db.prepare("SELECT e.entry_date AS d, SUM(CASE WHEN l.amount_h>0 THEN l.amount_h ELSE 0 END) AS h FROM gl_entries e JOIN gl_lines l ON l.entry_id=e.id WHERE e.source LIKE ? AND e.entry_date>? GROUP BY e.id, e.entry_date").all('RS:%', d);
  assert.deepEqual(fix.map((x) => x.h), [2000], 'the SAR 20 difference is booked in the open month');
});

test('HTTP role permissions', async () => {
  const { server } = createServer({ dbFile: ':memory:' });
  await new Promise((r) => server.listen(0, r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const login = async (email) => {
    const r = await fetch(base + '/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: '1234' }) });
    assert.equal(r.status, 200);
    return r.headers.get('set-cookie').split(';')[0];
  };
  const call = (c, method, p, body) => fetch(base + p, { method, headers: { cookie: c || '', 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }).then((r) => r.status);
  try {
    const br = await login('jish');
    const acc = await login('accounts');
    const mgr = await login('warehouse');
    assert.equal(await call(null, 'GET', '/api/me'), 401);
    assert.equal((await fetch(base + '/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"email":"jish","password":"x"}' })).status, 401);
    assert.equal(await call(br, 'GET', '/api/inventory'), 403);
    assert.equal(await call(br, 'GET', '/api/reports/accepted?branch_id=1&from=2026-09-01&to=2026-09-15'), 403);
    assert.equal(await call(br, 'POST', '/api/supplier-receipts', {}), 403);
    assert.equal(await call(br, 'POST', '/api/orders/1/accept', { lines: [] }), 403);
    assert.equal(await call(acc, 'GET', '/api/inventory'), 403);
    assert.equal(await call(acc, 'POST', '/api/stock-counts', {}), 403);
    assert.equal(await call(acc, 'POST', '/api/orders/1/accept', {}), 403);
    assert.equal(await call(acc, 'GET', '/api/reports/accepted?branch_id=1&from=2026-09-01&to=2026-09-15'), 200);
    assert.equal(await call(mgr, 'GET', '/api/inventory'), 200);
    const fac = await login('factory');
    assert.equal(await call(fac, 'GET', '/api/production'), 200);
    assert.equal(await call(br, 'GET', '/api/production'), 403);
    assert.equal(await call(acc, 'POST', '/api/production', { date: '2026-09-15', outputs: [] }), 403);
    const items = await fetch(base + '/api/items?source=2', { headers: { cookie: br } }).then((r) => r.json());
    assert.equal(items.length, 33);
    assert.ok(items.every((i) => i.item_code.startsWith('F')));
    assert.equal(await call(mgr, 'PUT', '/api/branch/order', { lines: [] }), 403);
    assert.equal(await call(br, 'PUT', '/api/items/1/unit', { unit: 'box' }), 403);
    assert.equal(await call(acc, 'PUT', '/api/items/1/unit', { unit: 'box' }), 403);
    assert.equal(await call(mgr, 'PUT', '/api/items/1/unit', { unit: 'carton' }), 200);
    // screen language is saved per user
    assert.equal((await fetch(base + '/api/me', { headers: { cookie: br } }).then((r) => r.json())).lang, null);
    assert.equal(await call(br, 'PUT', '/api/me/lang', { lang: 'ar' }), 200);
    assert.equal((await fetch(base + '/api/me', { headers: { cookie: br } }).then((r) => r.json())).lang, 'ar');
    assert.equal((await fetch(base + '/api/me', { headers: { cookie: mgr } }).then((r) => r.json())).lang, null);
    assert.equal(await call(null, 'PUT', '/api/me/lang', { lang: 'ar' }), 401);
    const drv = await login('driver1');
    assert.equal(await call(drv, 'GET', '/api/driver/route'), 200);
    assert.equal(await call(drv, 'GET', '/api/orders'), 403);
    assert.equal(await call(drv, 'GET', '/api/inventory'), 403);
    assert.equal(await call(drv, 'POST', '/api/tasks', { driver_id: 1, title: 'x' }), 403);
    assert.equal(await call(br, 'GET', '/api/driver/route'), 403);
    assert.equal(await call(mgr, 'GET', '/api/driver/route'), 403);
    assert.equal(await call(mgr, 'GET', '/api/drivers/stats'), 200);
    assert.equal(await call(fac, 'GET', '/api/drivers/stats'), 403);
    assert.equal(await call(acc, 'GET', '/api/drivers/stats'), 403);
    const cfo = await login('cfo');
    assert.equal(await call(cfo, 'GET', '/api/finance/home'), 200);
    assert.equal(await call(cfo, 'GET', '/api/finance/requests'), 200);
    assert.equal(await call(cfo, 'POST', '/api/finance/costs', { lines: [] }), 403);
    assert.equal(await call(cfo, 'POST', '/api/finance/periods/lock', { month: '2026-01' }), 403);
    assert.equal(await call(cfo, 'GET', '/api/inventory'), 403);
    assert.equal(await call(acc, 'GET', '/api/finance/costs'), 200);
    assert.equal(await call(acc, 'POST', '/api/finance/requests/1/approve', {}), 403);
    assert.equal(await call(mgr, 'GET', '/api/finance/costs'), 403);
    assert.equal(await call(mgr, 'GET', '/api/finance/company'), 200);
    assert.equal(await call(br, 'GET', '/api/finance/summary?from=2026-09-01&to=2026-09-10'), 403);
    assert.equal(await call(drv, 'GET', '/api/finance/audit'), 403);
    // maintenance
    const sup = await login('maintenance');
    const tec = await login('tech1');
    assert.equal(await call(br, 'POST', '/api/maint/jobs', { category: 'PLUMBING', title: 'Leak' }), 200);
    assert.equal(await call(br, 'GET', '/api/maint/jobs'), 200);
    assert.equal(await call(br, 'GET', '/api/maint/home'), 403);
    assert.equal(await call(br, 'PUT', '/api/maint/jobs/1', { priority: 'LOW' }), 403);
    assert.equal(await call(tec, 'POST', '/api/maint/jobs', { category: 'PLUMBING', title: 'x' }), 403);
    assert.equal(await call(tec, 'GET', '/api/maint/jobs/1'), 404);
    assert.equal(await call(sup, 'PUT', '/api/maint/jobs/1', { tech_id: 999 }), 400);
    assert.equal(await call(sup, 'GET', '/api/maint/home'), 200);
    assert.equal(await call(sup, 'GET', '/api/drivers'), 200);
    assert.equal(await call(sup, 'GET', '/api/inventory'), 403);
    assert.equal(await call(sup, 'GET', '/api/finance/home'), 403);
    assert.equal(await call(acc, 'GET', '/api/maint/costs'), 200);
    assert.equal(await call(acc, 'POST', '/api/maint/schedules', {}), 403);
    assert.equal(await call(cfo, 'POST', '/api/maint/jobs/1/check', { matched: true }), 403);
    assert.equal(await call(drv, 'GET', '/api/maint/documents'), 403);
    assert.equal(await call(tec, 'GET', '/api/maint/technicians'), 403);
    // branch order date window
    assert.equal(await call(br, 'PUT', '/api/branch/order', { date: '2020-01-01', lines: [] }), 400);
    assert.equal(await call(br, 'PUT', '/api/branch/order', { date: '2999-01-01', lines: [] }), 400);
    // content-type guard
    const r = await fetch(base + '/api/stock-counts', { method: 'POST', headers: { cookie: mgr, 'Content-Type': 'text/plain' }, body: '{}' });
    assert.equal(r.status, 415);
  } finally { server.close(); }
});

test('HTTP hardening: bad addresses, folder escape, password guessing', async () => {
  const { server } = createServer({ dbFile: ':memory:' });
  await new Promise((r) => server.listen(0, r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const try_ = (email, password) => fetch(base + '/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }) }).then((r) => r.status);
  try {
    assert.equal((await fetch(base + '/%E0%A4%A')).status, 400, 'malformed %-escape answers 400');
    assert.equal((await fetch(base + '/api/orders/%E0%A4%A')).status, 400);
    assert.equal((await fetch(base + '/')).status, 200, 'server still up after a malformed address');
    assert.equal((await fetch(base + '/..%2f..%2fsrc%2fserver.js')).status, 403, 'cannot read files outside public/');
    assert.match((await fetch(base + '/')).headers.get('content-security-policy'), /script-src 'self'/);
    for (let i = 0; i < 10; i++) assert.equal(await try_('cfo', 'wrong'), 401);
    assert.equal(await try_('cfo', '1234'), 429, 'locked after 10 wrong passwords, even with the right one');
    assert.equal(await try_('accounts', '1234'), 200, 'other usernames are not affected');
  } finally { server.close(); }
});

test('temporary passwords: issued once, must be changed before anything else', async () => {
  const A = require('../src/accounts');
  const { server, db } = createServer({ dbFile: ':memory:' });
  const issued = A.issueTempPasswords(db);
  assert.equal(issued.length, db.prepare('SELECT COUNT(*) n FROM users WHERE active=1').get().n, 'every default-password account gets one');
  assert.equal(new Set(issued.map((x) => x.password)).size, issued.length, 'all different');
  assert.equal(A.issueTempPasswords(db).length, 0, 'second start issues nothing');
  await new Promise((r) => server.listen(0, r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const post = (p, body, cookie) => fetch(base + p, { method: 'POST', headers: { 'Content-Type': 'application/json', cookie: cookie || '' }, body: JSON.stringify(body) });
  try {
    const temp = issued.find((x) => x.username === 'cfo').password;
    assert.equal((await post('/api/login', { email: 'cfo', password: '1234' })).status, 401, 'old shared password no longer works');
    const r = await post('/api/login', { email: 'cfo', password: temp });
    assert.equal(r.status, 200);
    assert.equal((await r.json()).must_change_password, true);
    const c = r.headers.get('set-cookie').split(';')[0];
    assert.equal((await fetch(base + '/api/finance/requests', { headers: { cookie: c } })).status, 403, 'blocked until the password is changed');
    assert.equal((await post('/api/me/password', { current_password: temp, new_password: 'short' }, c)).status, 400);
    assert.equal((await post('/api/me/password', { current_password: temp, new_password: temp }, c)).status, 400, 'must differ');
    assert.equal((await post('/api/me/password', { current_password: temp, new_password: 'Riyadh-2027' }, c)).status, 200);
    assert.equal((await fetch(base + '/api/finance/requests', { headers: { cookie: c } })).status, 200, 'works after the change');
    assert.equal((await post('/api/login', { email: 'cfo', password: 'Riyadh-2027' })).status, 200);
  } finally { server.close(); }
});

// SQLite only: on Postgres (Supabase) the database keeps its own backups
test('daily backup: one complete copy per day, old ones pruned', { skip: !!process.env.TEST_DATABASE_URL && 'Postgres keeps its own backups' }, () => {
  const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path');
  const { backupNow, KEEP } = require('../src/backup');
  const { db } = setup();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wms-bak-'));
  try {
    for (let i = 0; i < KEEP + 3; i++) fs.writeFileSync(path.join(dir, `wms-2020-01-${String(i + 1).padStart(2, '0')}.db`), '');
    const f = backupNow(db, dir);
    assert.ok(f && fs.statSync(f).size > 0);
    assert.equal(backupNow(db, dir), null, 'only one per day');
    const copy = new (require('node:sqlite').DatabaseSync)(f);
    assert.equal(copy.prepare('SELECT COUNT(*) n FROM items').get().n, db.prepare('SELECT COUNT(*) n FROM items').get().n, 'copy is complete');
    copy.close();
    assert.equal(fs.readdirSync(dir).length, KEEP, `keeps the newest ${KEEP}`);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('administrator: users, branches and items are managed in the app', () => {
  const AD = require('../src/admin');
  const { db, user, mgr } = setup();
  const admin = user('admin');
  assert.equal(admin.role, 'ADMIN');

  // users
  const u = AD.addUser(db, admin, { name: 'Sara', username: 'Sara', role: 'ACCOUNTANT' });
  assert.equal(u.username, 'sara');
  assert.match(u.temp_password, /^.{4}-.{4}$/);
  assert.equal(user('sara').must_change_password, 1);
  assert.throws(() => AD.addUser(db, admin, { name: 'Sara 2', username: 'sara', role: 'CFO' }), /already used/);
  assert.throws(() => AD.addUser(db, admin, { name: 'X', username: 'x y', role: 'CFO' }), /Username/);
  assert.throws(() => AD.addUser(db, admin, { name: 'B', username: 'nobranch', role: 'BRANCH' }), /branch/i);
  // HR Manager logins are made from Users; employee logins only from HR (tied to a staff file)
  const hrU = AD.addUser(db, admin, { name: 'TEST HR', username: 'test.hrm', role: 'HR_MANAGER' });
  assert.equal(user('test.hrm').role, 'HR_MANAGER');
  assert.equal(user('test.hrm').must_change_password, 1);
  assert.ok(hrU.temp_password);
  assert.throws(() => AD.addUser(db, admin, { name: 'E', username: 'test.emp1', role: 'EMPLOYEE' }), /HR gives employee logins/);
  AD.updateUser(db, admin, user('sara').id, { active: 0 });
  assert.equal(user('sara').active, 0);
  assert.throws(() => AD.updateUser(db, admin, admin.id, { active: 0 }), /own account/);
  assert.throws(() => AD.resetUserPassword(db, admin, user('sara').id), /Switch the user on/);
  const r = AD.resetUserPassword(db, admin, user('cfo').id);
  assert.equal(r.username, 'cfo');
  assert.equal(user('cfo').must_change_password, 1);

  // branches: a new branch gets a code and its own login
  const b = AD.addBranch(db, admin, { branch_name: 'Khobar' });
  assert.equal(b.branch_code, 'B18');
  assert.equal(user('khobar').branch_id, b.id);
  assert.throws(() => AD.addBranch(db, admin, { branch_name: 'khobar' }), /already exists/);
  const D = S.today();
  const o = S.saveBranchOrder(db, user('khobar'), { date: D, source: 1, submit: true, lines: [{ item_id: db.prepare("SELECT id FROM items WHERE item_code='W0001'").get().id, quantity: 3 }] });
  assert.throws(() => AD.updateBranch(db, admin, b.id, { active: 0 }), /in progress/);
  S.rejectOrder(db, mgr, o.id, { reason: 'test' });
  AD.updateBranch(db, admin, b.id, { active: 0 });
  assert.equal(user('khobar').active, 0, 'closing a branch switches off its login');

  // items: added in the app, and the built-in list no longer overrides them
  const it = AD.addItem(db, admin, { item_code: 'w0090', item_name: 'Paper cups', item_name_ar: 'أكواب ورق', category: 'Paper Products', unit: 'carton', warehouse_id: 1 });
  assert.equal(it.item_code, 'W0090');
  assert.ok(S.listItems(db, { warehouse_id: 1, orderableOnly: true }).some((i) => i.item_code === 'W0090'), 'branches can order it');
  assert.throws(() => AD.addItem(db, admin, { item_code: 'W0090', item_name: 'x', category: 'y', warehouse_id: 1 }), /already exists/);
  AD.updateItem(db, admin, it.id, { item_name: 'Paper cups 8oz', active: 0 });
  assert.ok(!S.listItems(db, { warehouse_id: 1 }).some((i) => i.item_code === 'W0090'), 'switched-off items disappear from lists');
  assert.equal(db.prepare("SELECT value FROM app_meta WHERE key='items.managed_in_app'").get().value, '1');
  assert.ok(db.prepare("SELECT COUNT(*) n FROM audit_log WHERE action IN ('USER_ADDED','BRANCH_ADDED','ITEM_ADDED','ITEM_CHANGED')").get().n >= 4, 'admin actions are in the change log');
});

test('order cut-off: branches cannot send or change orders after the deadline', () => {
  const AD = require('../src/admin');
  const { db, user, item, mgr } = setup();
  const admin = user('admin'), jish = user('jish'), FF = item('W0001');
  const T = S.today(), tomorrow = S.addDays(T, 1), dayAfter = S.addDays(T, 2);
  // no cut-off: everything as before
  assert.equal(S.orderDeadline(db, tomorrow), null);
  // a cut-off that has already passed for tomorrow: 00:00 the day before delivery (= start of today)
  AD.setSettings(db, admin, { cutoff_time: '00:00', cutoff_days: 1 });
  assert.equal(S.orderingClosed(db, tomorrow), true);
  assert.equal(S.orderingClosed(db, dayAfter), false);
  assert.throws(() => S.saveBranchOrder(db, jish, { date: tomorrow, source: 1, submit: true, lines: [{ item_id: FF, quantity: 5 }] }), /closed at 00:00/);
  const info = S.newOrderInfo(db, jish, 1);
  assert.equal(info.suggested_date, dayAfter, 'first free date skips closed days');
  assert.ok(info.deadlines[dayAfter]);
  const o = S.saveBranchOrder(db, jish, { date: dayAfter, source: 1, submit: true, lines: [{ item_id: FF, quantity: 5 }] });
  // the deadline for that order passes → the branch can no longer change it, the manager still can
  AD.setSettings(db, admin, { cutoff_time: '00:00', cutoff_days: 2 });
  assert.throws(() => S.saveBranchOrder(db, jish, { order_id: o.id, submit: true, lines: [{ item_id: FF, quantity: 9 }] }), /call the warehouse/);
  S.acceptOrder(db, mgr, o.id, { version: o.version, lines: [{ item_id: FF, accepted_quantity: 4 }] });
  assert.equal(S.getOrder(db, mgr, o.id).status, 'ACCEPTED');
  assert.throws(() => AD.setSettings(db, admin, { cutoff_time: '25:00' }), /Time must look like/);
  // a draft that missed its deadline does not block the next order
  AD.setSettings(db, admin, { cutoff_time: '', cutoff_days: 1 });
  const awjam = user('awjam');
  S.saveBranchOrder(db, awjam, { date: tomorrow, source: 1, submit: false, lines: [{ item_id: FF, quantity: 2 }] });
  AD.setSettings(db, admin, { cutoff_time: '00:00', cutoff_days: 1 });
  assert.equal(S.newOrderInfo(db, awjam, 1).open_order, null);
  // the branch's screen is told the same, so it does not count that draft as open either
  const dead = S.listOrders(db, awjam, { status: 'DRAFT,SUBMITTED' });
  assert.deepEqual(dead.map((x) => [x.order_date, x.too_late]), [[tomorrow, 1]]);
  assert.equal(S.getOrder(db, awjam, dead[0].id).too_late, 1);
  const next = S.saveBranchOrder(db, awjam, { date: dayAfter, source: 1, submit: true, lines: [{ item_id: FF, quantity: 2 }] });
  assert.equal(S.getOrder(db, awjam, next.id).too_late, 0);
});

test('order suggestions: last order and the usual order for that weekday', () => {
  const AD = require('../src/admin');
  const { db, user, item, mgr } = setup();
  const jish = user('jish'), FF = item('W0001'), PW = item('W0002');
  const T = S.today();
  assert.deepEqual(AD.orderSuggestions(db, jish, { source: 1, date: T }), { last: null, usual: null });
  // three earlier orders on the same weekday: 10, 20, 30 fries; wedges only once (4)
  const past = db.prepare("INSERT INTO orders (branch_id, warehouse_id, order_date, status, created_by, created_at) VALUES (?, 1, ?, 'RECEIVED', ?, ?)");
  const line = db.prepare('INSERT INTO order_items (order_id, item_id, requested_quantity, accepted_quantity) VALUES (?,?,?,?)');
  [[7, 10, 0], [14, 20, 4], [21, 30, 0]].forEach(([back, ff, pw]) => {
    const oid = Number(past.run(jish.branch_id, S.addDays(T, -back), jish.id, S.now()).lastInsertRowid);
    line.run(oid, FF, ff, ff); if (pw) line.run(oid, PW, pw, pw);
  });
  const s = AD.orderSuggestions(db, jish, { source: 1, date: T });
  assert.equal(s.last.order_date, S.addDays(T, -7));
  assert.deepEqual(s.last.lines, [{ item_id: FF, quantity: 10 }]);
  assert.equal(s.usual.orders, 3);
  assert.deepEqual(s.usual.lines.sort((a, b) => a.item_id - b.item_id), [{ item_id: FF, quantity: 20 }, { item_id: PW, quantity: 1 }]);
  // another branch's history is not used
  assert.equal(AD.orderSuggestions(db, user('awjam'), { source: 1, date: T }).last, null);
});

test('purchase orders: approval above the limit, receiving, order/delivery/invoice comparison', () => {
  const P = require('../src/purchasing');
  const { db, mgr, fmgr, acc, user, item } = setup();
  const admin = user('admin'), FF = item('W0001'), PW = item('W0002'), D = S.today();
  assert.equal(P.settings(db).approval_limit_h, 500000, 'SAR 5,000 by default');

  // small order → approved automatically
  const small = P.savePO(db, mgr, { supplier_name: 'ABC Food', place: true, lines: [{ item_id: FF, quantity: 50, unit_price: '52.00' }] });
  assert.equal(small.number, `PO-${D.slice(0, 4)}-0001`);
  assert.equal(small.status, 'APPROVED');
  assert.equal(small.total_h, 260000);

  // draft, edited, then placed above the limit → waits for the administrator
  const d = P.savePO(db, mgr, { supplier_name: 'ABC Food', lines: [{ item_id: FF, quantity: 10, unit_price: '52' }] });
  assert.equal(d.status, 'DRAFT');
  assert.throws(() => P.getPO(db, acc, d.id), /not found/i, 'drafts are private to the manager');
  const big = P.savePO(db, mgr, { po_id: d.id, supplier_name: 'ABC Food', place: true, lines: [{ item_id: FF, quantity: 100, unit_price: '52' }, { item_id: PW, quantity: 40, unit_price: '48.75' }] });
  assert.equal(big.status, 'PENDING_APPROVAL');
  assert.equal(big.total_h, 100 * 5200 + 40 * 4875);
  assert.throws(() => P.savePO(db, mgr, { po_id: big.id, supplier_name: 'ABC Food', lines: [{ item_id: FF, quantity: 1, unit_price: '1' }] }), /already been placed/);
  assert.throws(() => P.receivePO(db, mgr, big.id, { date: D, lines: [{ item_id: FF, quantity: 1 }] }), /waiting for approval/);
  assert.throws(() => P.approvePO(db, mgr, big.id), /CFO or the administrator/);
  assert.ok(db.prepare("SELECT 1 FROM notifications n JOIN users u ON u.id=n.user_id WHERE u.role='CFO' AND n.link=?").get(`#/po/${big.id}`), 'the CFO is asked (audit SC-10)');
  assert.throws(() => P.getPO(db, fmgr, big.id), /not found/i, 'the factory manager cannot see warehouse orders');
  assert.equal(P.approvePO(db, admin, big.id).status, 'APPROVED');
  assert.throws(() => P.approvePO(db, admin, big.id), /not waiting/);

  // validation
  assert.throws(() => P.savePO(db, mgr, { supplier_name: 'ABC Food', lines: [{ item_id: FF, quantity: 5 }] }), /unit price/);
  assert.throws(() => P.savePO(db, mgr, { supplier_name: 'ABC Food', lines: [{ item_id: item('F0006'), quantity: 5, unit_price: '1' }] }), /Unknown or inactive/);
  assert.throws(() => P.savePO(db, mgr, { lines: [{ item_id: FF, quantity: 5, unit_price: '1' }] }), /supplier/i);

  // first delivery: part of the fries at the order price → partly received, stock up
  const before = S.stockOf(db, FF);
  const r1 = P.receivePO(db, mgr, big.id, { date: D, invoice_no: 'ABC-1', lines: [{ item_id: FF, quantity: 60 }] });
  assert.equal(r1.status, 'PARTIALLY_RECEIVED');
  assert.equal(S.stockOf(db, FF), before + 60);
  assert.throws(() => P.receivePO(db, mgr, big.id, { date: D, lines: [{ item_id: item('W0003'), quantity: 1 }] }), /not on this purchase order/);
  let inv = F.getSupplierInvoice(db, acc, r1.receipt_id);
  assert.equal(inv.po_match.po_number, big.number);
  assert.equal(inv.po_match.issues, 0, 'matches the order');
  F.setInvoiceMatched(db, acc, r1.receipt_id, { matched: true });

  // second delivery: the rest, 5 extra fries, and wedges at a higher price → fully received with two issues
  const r2 = P.receivePO(db, mgr, big.id, { date: D, invoice_no: 'ABC-2', lines: [{ item_id: FF, quantity: 45 }, { item_id: PW, quantity: 40, unit_price: '50.00' }] });
  assert.equal(r2.status, 'RECEIVED');
  inv = F.getSupplierInvoice(db, acc, r2.receipt_id);
  const byCode = Object.fromEntries(inv.po_match.lines.map((l) => [l.item_code, l.issues]));
  assert.deepEqual(byCode, { W0001: ['MORE_THAN_ORDERED'], W0002: ['PRICE_HIGHER'] });
  assert.equal(inv.po_match.extra_cost_h, 40 * 125, 'SAR 1.25 more on 40 cartons');
  assert.throws(() => F.setInvoiceMatched(db, acc, r2.receipt_id, { matched: true }), /differs from the purchase order/);
  F.setInvoiceMatched(db, acc, r2.receipt_id, { matched: true, note: 'Price increase agreed with supplier' });
  assert.throws(() => P.receivePO(db, mgr, big.id, { date: D, lines: [{ item_id: FF, quantity: 1 }] }), /not open for receiving/);

  // reject needs a reason; cancel before delivery; close a partly delivered order
  const p3 = P.savePO(db, mgr, { supplier_name: 'ABC Food', place: true, lines: [{ item_id: FF, quantity: 200, unit_price: '52' }] });
  assert.throws(() => P.rejectPO(db, admin, p3.id, {}), /reason/);
  assert.equal(P.rejectPO(db, admin, p3.id, { reason: 'Too much stock already' }).status, 'REJECTED');
  assert.equal(P.closePO(db, mgr, small.id, {}).status, 'CANCELLED');
  const p4 = P.savePO(db, mgr, { supplier_name: 'ABC Food', place: true, lines: [{ item_id: FF, quantity: 20, unit_price: '52' }] });
  P.receivePO(db, mgr, p4.id, { date: D, lines: [{ item_id: FF, quantity: 5 }] });
  assert.throws(() => P.closePO(db, mgr, p4.id, {}), /why the rest/);
  assert.equal(P.closePO(db, mgr, p4.id, { reason: 'Supplier out of stock' }).status, 'CLOSED');

  // the limit is the administrator's setting
  P.setSettings(db, admin, { approval_limit: '0', lead_days: 3, cover_days: 7 });
  assert.equal(P.savePO(db, mgr, { supplier_name: 'ABC Food', place: true, lines: [{ item_id: FF, quantity: 1, unit_price: '1' }] }).status, 'PENDING_APPROVAL');
  assert.throws(() => P.setSettings(db, mgr, { approval_limit: '1', lead_days: 3, cover_days: 7 }), /administrator/);
});

test('reorder suggestions: based on real usage, stock and what is already on order', () => {
  const P = require('../src/purchasing');
  const { db, mgr, user, item } = setup();
  const FF = item('W0001'), PW = item('W0002'), D = S.today();
  // fries: bought from ABC, 60 in stock, branches took 280 in the last days (10 a day over 28 days)
  S.supplierReceipt(db, mgr, { supplier_name: 'ABC Food', date: D, lines: [{ item_id: FF, quantity: 340, unit_price: '52' }] });
  const o = S.saveBranchOrder(db, user('jish'), { date: D, source: 1, submit: true, lines: [{ item_id: FF, quantity: 280 }] });
  S.acceptOrder(db, mgr, o.id, { lines: [] });
  assert.equal(S.stockOf(db, FF), 60);
  // wedges: plenty in stock and no usage → not suggested
  S.confirmStockCount(db, mgr, { date: D, reason: 'Opening', lines: [{ item_id: PW, physical_quantity: 500 }] });
  let s = P.reorderSuggestions(db, mgr);
  assert.equal(s.groups.length, 1);
  assert.equal(s.groups[0].supplier_name, 'ABC Food');
  const line = s.groups[0].lines[0];
  // 10 a day: 60 in stock lasts 6 days = delivery time (3) + safety (3) → suggest; bring it up to 3 + 7 days = 100
  assert.equal(s.groups[0].lines.length, 1);
  assert.equal(line.item_code, 'W0001');
  assert.equal(line.daily, 10);
  assert.equal(line.days_left, 6);
  assert.equal(line.suggested, 40, 'target 100 − 60 in stock');
  assert.equal(line.price_h, 5200, 'last purchase price');
  // an order already on its way covers it → no suggestion
  P.savePO(db, mgr, { supplier_name: 'ABC Food', place: true, lines: [{ item_id: FF, quantity: 80, unit_price: '52' }] });
  s = P.reorderSuggestions(db, mgr);
  assert.equal(s.groups.length, 0);
});

test('write-offs and returns move stock and feed the losses report', () => {
  const P = require('../src/purchasing');
  const { db, mgr, acc, user, item, branch } = setup();
  const admin = user('admin'), FF = item('W0001'), D = S.today();
  S.confirmStockCount(db, mgr, { date: D, reason: 'Opening', lines: [{ item_id: FF, physical_quantity: 100 }] });
  F.setItemCosts(db, acc, { effective_from: D, lines: [{ item_id: FF, unit_cost: '50.00' }] });
  P.addAdjustment(db, mgr, { kind: 'WRITE_OFF', date: D, reason: 'EXPIRED', lines: [{ item_id: FF, quantity: 4 }] });
  assert.equal(S.stockOf(db, FF), 96);
  P.addAdjustment(db, mgr, { kind: 'BRANCH_RETURN', date: D, reason: 'NOT_NEEDED', branch_id: branch('Jish'), lines: [{ item_id: FF, quantity: 3 }] });
  assert.equal(S.stockOf(db, FF), 99);
  const sup = Number(db.prepare("INSERT INTO suppliers (supplier_name) VALUES ('Test Supplier')").run().lastInsertRowid);
  P.addAdjustment(db, mgr, { kind: 'SUPPLIER_RETURN', date: D, reason: 'DAMAGED', supplier_id: sup, lines: [{ item_id: FF, quantity: 10 }] });
  assert.equal(S.stockOf(db, FF), 89);
  assert.throws(() => P.addAdjustment(db, mgr, { kind: 'WRITE_OFF', date: D, reason: 'OTHER', lines: [{ item_id: FF, quantity: 1 }] }), /short note/);
  assert.throws(() => P.addAdjustment(db, mgr, { kind: 'SUPPLIER_RETURN', date: D, reason: 'DAMAGED', lines: [{ item_id: FF, quantity: 1 }] }), /supplier/i);
  assert.throws(() => P.addAdjustment(db, mgr, { kind: 'WRITE_OFF', date: S.addDays(D, 1), reason: 'LOST', lines: [{ item_id: FF, quantity: 1 }] }), /future/);
  assert.throws(() => P.addAdjustment(db, acc, { kind: 'WRITE_OFF', date: D, reason: 'LOST', lines: [{ item_id: FF, quantity: 1 }] }), /manager/);
  const rep = P.lossesReport(db, admin, { from: D, to: D });
  assert.equal(rep.written_off.quantity, 4);
  assert.equal(rep.written_off.value_h, 4 * 5000);
  assert.equal(rep.returned_to_suppliers_h, 10 * 5000);
  assert.deepEqual(rep.by_reason.map((r) => [r.key, r.quantity]), [['EXPIRED', 4]]);
  assert.throws(() => P.lossesReport(db, user('jish'), {}), /access/);
});

// a branch asks to send stock, the administrator approves, the branch sends it
function sentTransfer(db, sender, body) {
  const SQ = require('../src/stockrequests'), admin = db.prepare("SELECT * FROM users WHERE role='ADMIN' AND active=1 LIMIT 1").get();
  const r = SQ.askToSend(db, sender, body);
  SQ.actOnRequest(db, admin, r.id, { action: 'approve' });
  return { id: SQ.actOnRequest(db, sender, r.id, { action: 'send' }).transfer_id };
}
test('branch stock: counts, waste, transfers and the usage between two counts', () => {
  const BS = require('../src/branchstock');
  const { db, mgr, acc, user, item, branch } = setup();
  const jish = user('jish'), awjam = user('awjam'), FF = item('W0001'), PW = item('W0002'), T = S.today();
  const d2 = S.addDays(T, -2);
  F.setItemCosts(db, acc, { effective_from: d2, lines: [{ item_id: FF, unit_cost: '50.00' }] });
  // opening count two days ago: 10 fries, 4 wedges
  BS.saveCount(db, jish, { date: d2, lines: [{ item_id: FF, quantity: 10 }, { item_id: PW, quantity: 4 }, { item_id: item('W0003'), quantity: '' }] });
  assert.equal(BS.usage(db, jish, {}).ready, false, 'needs two counts');
  // an order is delivered and received: +20 fries
  S.confirmStockCount(db, mgr, { date: T, reason: 'Opening', lines: [{ item_id: FF, physical_quantity: 100 }] });
  const o = S.saveBranchOrder(db, jish, { date: T, source: 1, submit: true, lines: [{ item_id: FF, quantity: 20 }] });
  S.acceptOrder(db, mgr, o.id, { lines: [] });
  S.assignOrder(db, mgr, o.id, { driver_id: 1, sequence: 1 });
  S.dispatch(db, mgr, { order_ids: [o.id] });
  S.confirmReceiving(db, jish, o.id, { lines: [{ item_id: FF, received_quantity: 20 }] });
  // waste 2, send 3 to Awjam (who confirms)
  const w = BS.addWaste(db, jish, { date: T, item_id: FF, quantity: 2, reason: 'SPILLED' });
  assert.throws(() => BS.addWaste(db, jish, { date: T, item_id: FF, quantity: 1, reason: 'OTHER' }), /short note/);
  assert.throws(() => BS.addWaste(db, jish, { date: S.addDays(T, -30), item_id: FF, quantity: 1, reason: 'EXPIRED' }), /more than 7 days/);
  assert.throws(() => BS.addWaste(db, mgr, { date: T, item_id: FF, quantity: 1, reason: 'EXPIRED' }), /branch/);
  const tr = sentTransfer(db, jish, { to_branch_id: branch('Awjam'), lines: [{ item_id: FF, quantity: 3 }] });
  assert.throws(() => require('../src/stockrequests').askToSend(db, jish, { to_branch_id: branch('Jish'), lines: [{ item_id: FF, quantity: 1 }] }), /another branch/);
  assert.throws(() => BS.decideTransfer(db, jish, tr.id, { action: 'receive' }), /receiving branch/);
  assert.throws(() => BS.decideTransfer(db, user('safwa'), tr.id, { action: 'receive' }), /not found/i);
  assert.equal(BS.decideTransfer(db, awjam, tr.id, { action: 'receive' }).status, 'RECEIVED');
  assert.throws(() => BS.decideTransfer(db, awjam, tr.id, { action: 'refuse', note: 'x' }), /already closed/);
  // closing count today: 9 fries left; wedges not counted this time
  BS.saveCount(db, jish, { date: T, lines: [{ item_id: FF, quantity: 7 }] });
  BS.saveCount(db, jish, { date: T, lines: [{ item_id: FF, quantity: 9 }] });
  assert.equal(BS.listCounts(db, jish).length, 2, 'saving again for the same day replaces the count');
  // used = 10 opening + 20 received − 3 sent out − 2 waste − 9 closing = 16
  const u = BS.usage(db, acc, { branch_id: jish.branch_id });
  assert.equal(u.lines.length, 1);
  assert.deepEqual([u.lines[0].opening, u.lines[0].received, u.lines[0].transfers_out, u.lines[0].waste, u.lines[0].closing, u.lines[0].used], [10, 20, 3, 2, 9, 16]);
  assert.equal(u.used_value_h, 16 * 5000);
  assert.equal(u.waste_value_h, 2 * 5000);
  // the branch sees quantities but never costs; other branches see nothing of it
  const mine = BS.usage(db, jish, {});
  assert.equal(mine.lines[0].used, 16);
  assert.equal(mine.used_value_h, undefined);
  assert.equal(BS.listWaste(db, jish)[0].unit_cost_h, undefined);
  assert.equal(BS.listWaste(db, awjam).length, 0);
  assert.equal(BS.listWaste(db, acc)[0].unit_cost_h, 5000);
  const rep = BS.wasteReport(db, acc, { from: T, to: T });
  assert.equal(rep.total_h, 2 * 5000);
  assert.deepEqual(rep.by_branch.map((b) => [b.label, b.quantity]), [['Jish', 2]]);
  assert.throws(() => BS.wasteReport(db, jish, {}), /access/);
  assert.ok(w.id);
});

test('photos: only the owning branch can add them, and only real images', async () => {
  const BS = require('../src/branchstock');
  const { server, db } = createServer({ dbFile: ':memory:' });
  const u = (e) => db.prepare('SELECT * FROM users WHERE email=?').get(e);
  const jish = u('jish'), awjam = u('awjam'), acc = u('accounts');
  const FF = db.prepare("SELECT id FROM items WHERE item_code='W0001'").get().id;
  const w = BS.addWaste(db, jish, { date: S.today(), item_id: FF, quantity: 1, reason: 'DAMAGED', note: 'TEST' });
  const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(40, 1)]).toString('base64');
  try {
    assert.throws(() => BS.addPhoto(db, jish, { kind: 'WASTE', ref_id: w.id, data: Buffer.from('<script>alert(1)</script>').toString('base64') }), /not a photo/);
    assert.throws(() => BS.addPhoto(db, awjam, { kind: 'WASTE', ref_id: w.id, data: png }), /not found/i);
    const p = BS.addPhoto(db, jish, { kind: 'WASTE', ref_id: w.id, data: 'data:image/png;base64,' + png });
    assert.equal(BS.getPhoto(db, jish, p.id).mime, 'image/png');
    assert.equal(BS.getPhoto(db, acc, p.id).mime, 'image/png', 'accounts can see it');
    assert.throws(() => BS.getPhoto(db, awjam, p.id), /not found/i, 'another branch cannot');
    assert.throws(() => BS.getPhoto(db, u('driver1'), p.id), /not found/i);
    BS.addPhoto(db, jish, { kind: 'WASTE', ref_id: w.id, data: png }); BS.addPhoto(db, jish, { kind: 'WASTE', ref_id: w.id, data: png });
    assert.throws(() => BS.addPhoto(db, jish, { kind: 'WASTE', ref_id: w.id, data: png }), /At most 3/);
    assert.equal(BS.listWaste(db, jish)[0].photo_ids.length, 3);
    // served over HTTP as an image, only when signed in
    await new Promise((r) => server.listen(0, r));
    const base = `http://127.0.0.1:${server.address().port}`;
    assert.equal((await fetch(`${base}/api/photos/${p.id}`)).status, 401);
    const login = await fetch(base + '/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'jish', password: '1234' }) });
    const res = await fetch(`${base}/api/photos/${p.id}`, { headers: { cookie: login.headers.get('set-cookie').split(';')[0] } });
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('content-type'), 'image/png');
  } finally { server.close(); if (db.uploadsDir) require('node:fs').rmSync(db.uploadsDir, { recursive: true, force: true }); }
});

test('expiry dates: what is on the shelf is estimated oldest-first; daily count list', () => {
  const { db, mgr, user, item } = setup();
  const FF = item('W0001'), PW = item('W0002'), T = S.today();
  // two deliveries of fries: 50 expiring in 3 days, then 50 expiring in 60 days
  S.supplierReceipt(db, mgr, { supplier_name: 'ABC Food', date: T, lines: [{ item_id: FF, quantity: 50, expiry_date: S.addDays(T, 3) }] });
  S.supplierReceipt(db, mgr, { supplier_name: 'ABC Food', date: T, lines: [{ item_id: FF, quantity: 50, expiry_date: S.addDays(T, 60) }, { item_id: PW, quantity: 10 }] });
  assert.throws(() => S.supplierReceipt(db, mgr, { supplier_name: 'ABC Food', date: T, lines: [{ item_id: FF, quantity: 1, expiry_date: S.addDays(T, -1) }] }), /before the date received/);
  let e = S.expiringStock(db, mgr);
  assert.deepEqual(e.map((x) => [x.item_code, x.quantity, x.days_left, x.expired]), [['W0001', 50, 3, false]]);
  // branches take 70 → the oldest 50 are assumed gone, nothing is expiring any more
  const o = S.saveBranchOrder(db, user('jish'), { date: T, source: 1, submit: true, lines: [{ item_id: FF, quantity: 70 }] });
  S.acceptOrder(db, mgr, o.id, { lines: [] });
  assert.equal(S.expiringStock(db, mgr).length, 0);
  assert.equal(S.expiringStock(db, mgr, { days: 90 })[0].quantity, 30, '30 of the later delivery are left');
  assert.equal(S.managerHome(db, mgr).counts.expiring, 0);
  // daily count list: never-counted items first; a counted item drops to the end
  let list = S.countSuggestions(db, mgr, { n: 10 });
  assert.deepEqual(list.map((x) => x.item_code).sort(), ['W0001', 'W0002']);
  S.confirmStockCount(db, mgr, { date: T, reason: 'Daily count', lines: [{ item_id: FF, physical_quantity: 30 }] });
  list = S.countSuggestions(db, mgr, { n: 10 });
  assert.deepEqual(list.map((x) => x.item_code), ['W0002', 'W0001']);
});

test('factory: recipes, batch check against the recipe, yield by weight', () => {
  const FA = require('../src/factory');
  const { db, mgr, fmgr, acc, item } = setup();
  const RAW = item('FR001'), DIN = item('F0001'), NUG = item('F0006'), FLOUR = item('F0025'), T = S.today();
  // recipes: a dinner bag takes 1 chicken; a nuggets bag takes half a chicken and 0.2 flour
  FA.saveRecipe(db, fmgr, DIN, { lines: [{ item_id: RAW, quantity: '1' }] });
  FA.saveRecipe(db, fmgr, NUG, { lines: [{ item_id: RAW, quantity: '0.5' }, { item_id: FLOUR, quantity: '0.2' }, { item_id: item('F0002'), quantity: '' }] });
  assert.throws(() => FA.saveRecipe(db, mgr, DIN, { lines: [] }), /factory manager/);
  assert.throws(() => FA.saveRecipe(db, fmgr, DIN, { lines: [{ item_id: DIN, quantity: 1 }] }), /ingredient of itself/);
  assert.throws(() => FA.saveRecipe(db, fmgr, DIN, { lines: [{ item_id: RAW, quantity: '-1' }] }), /above 0/);
  assert.throws(() => FA.saveRecipe(db, fmgr, DIN, { lines: [{ item_id: item('W0001'), quantity: 1 }] }), /Unknown or inactive/);
  const rec = FA.listRecipes(db, acc);
  assert.deepEqual(rec.products.find((p) => p.id === NUG).lines.map((l) => [l.item_code, l.quantity]).sort(), [['F0025', 0.2], ['FR001', 0.5]]);

  // raw chicken bought by weight
  S.supplierReceipt(db, fmgr, { supplier_name: 'Al Watania Poultry', date: T, lines: [{ item_id: RAW, quantity: 300, unit_price: '11.40', weight_kg: '360.5' }] });
  assert.equal(db.prepare('SELECT weight_g FROM supplier_receipt_items WHERE item_id=?').get(RAW).weight_g, 360500);
  S.confirmStockCount(db, fmgr, { date: T, reason: 'Opening', lines: [{ item_id: FLOUR, physical_quantity: 50 }] });

  // batch 1 follows the recipe: 40 dinner + 60 nuggets → 40 + 30 = 70 chickens, 12 flour
  const b1 = S.recordProduction(db, fmgr, { date: T, inputs: [{ item_id: RAW, quantity: 70, weight_kg: '84' }, { item_id: FLOUR, quantity: 12 }],
    outputs: [{ item_id: DIN, quantity: 40, weight_kg: '44' }, { item_id: NUG, quantity: 60, weight_kg: '19' }] });
  // batch 2 wastes chicken: 20 dinner bags from 26 chickens (30% over)
  const b2 = S.recordProduction(db, fmgr, { date: T, inputs: [{ item_id: RAW, quantity: 26 }], outputs: [{ item_id: DIN, quantity: 20 }] });
  assert.throws(() => S.recordProduction(db, fmgr, { date: T, inputs: [{ item_id: RAW, quantity: 1, weight_kg: 'heavy' }], outputs: [{ item_id: DIN, quantity: 1 }] }), /Invalid weight/);

  const y = FA.yieldCheck(db, acc, { from: T, to: T });
  const one = y.batches.find((b) => b.id === b1.id), two = y.batches.find((b) => b.id === b2.id);
  assert.deepEqual(one.inputs.map((x) => [x.item_code, x.used, x.expected, x.difference]), [['F0025', 12, 12, 0], ['FR001', 70, 70, 0]]);
  assert.equal(one.over, false);
  assert.equal(one.input_kg, 84); assert.equal(one.output_kg, 63);
  assert.equal(one.yield_pct, 75, '63 kg out of 84 kg');
  assert.deepEqual([two.inputs[0].used, two.inputs[0].expected, two.inputs[0].difference, two.inputs[0].difference_pct], [26, 20, 6, 30]);
  assert.equal(two.over, true, 'more than 5% over the recipe is flagged');
  assert.equal(y.flagged, 1);
  const raw = y.totals.find((x) => x.item_code === 'FR001');
  assert.deepEqual([raw.used, raw.expected, raw.difference], [96, 90, 6]);
  // label data: batch with outputs and their expiry
  const b3 = S.recordProduction(db, fmgr, { date: T, inputs: [{ item_id: RAW, quantity: 5 }], outputs: [{ item_id: DIN, quantity: 5, expiry_date: S.addDays(T, 3) }] });
  const lab = FA.getBatch(db, fmgr, b3.id);
  assert.equal(lab.outputs[0].expiry_date, S.addDays(T, 3));
  assert.throws(() => FA.getBatch(db, mgr, b3.id), /access/, 'the warehouse manager has no factory screens');
});

test('production plan: demand from orders and the usual day, less stock, with the raw material needed', () => {
  const FA = require('../src/factory');
  const { db, fmgr, mgr, user, item } = setup();
  const RAW = item('FR001'), DIN = item('F0001'), NUG = item('F0006'), T = S.today(), D = S.addDays(T, 1);
  FA.saveRecipe(db, fmgr, DIN, { lines: [{ item_id: RAW, quantity: '1' }] });
  FA.saveRecipe(db, fmgr, NUG, { lines: [{ item_id: RAW, quantity: '0.5' }] });
  S.confirmStockCount(db, fmgr, { date: T, reason: 'Opening', lines: [{ item_id: RAW, physical_quantity: 30 }, { item_id: DIN, physical_quantity: 10 }] });
  // tomorrow: Jish and Awjam have asked for 25 + 15 dinner bags and 20 nuggets bags, not accepted yet
  S.saveBranchOrder(db, user('jish'), { date: D, source: 2, submit: true, lines: [{ item_id: DIN, quantity: 25 }, { item_id: NUG, quantity: 20 }] });
  S.saveBranchOrder(db, user('awjam'), { date: D, source: 2, submit: true, lines: [{ item_id: DIN, quantity: 15 }] });
  const p = FA.productionPlan(db, fmgr, { date: D });
  const din = p.lines.find((l) => l.item_code === 'F0001'), nug = p.lines.find((l) => l.item_code === 'F0006');
  assert.deepEqual([din.ordered, din.stock, din.produce], [40, 10, 30]);
  assert.deepEqual([nug.ordered, nug.stock, nug.produce], [20, 0, 20]);
  // raw: 30 × 1 + 20 × 0.5 = 40 chickens, 30 in stock → 10 short
  assert.deepEqual(p.raw.map((r) => [r.item_code, r.needed, r.stock, r.short]), [['FR001', 40, 30, 10]]);
  assert.equal(p.to_produce, 50);
  assert.throws(() => FA.productionPlan(db, mgr, {}), /factory manager/);
  assert.throws(() => FA.productionPlan(db, fmgr, { date: S.addDays(T, -1) }), /today or a later day/);
});

test('payables calendar, second approval above a limit, budgets and the supplier statement check', () => {
  const PY = require('../src/payables');
  const { db, mgr, fmgr, acc, cfo, user, item } = setup();
  const adm = user('admin'), FF = item('W0001'), RAW = item('FR001'), T = S.today();
  const abc = db.prepare("SELECT id FROM suppliers WHERE supplier_name='ABC Food'").get().id;
  F.saveSupplier(db, acc, abc, { supplier_name: 'ABC Food', payment_terms_days: 30 });
  // one delivery 40 days ago (overdue on 30-day terms), one today, one unpriced; a factory supplier with no terms
  const old = S.supplierReceipt(db, mgr, { supplier_name: 'ABC Food', invoice_no: 'INV-1', date: S.addDays(T, -40), lines: [{ item_id: FF, quantity: 10, unit_price: '100' }] });
  const cur = S.supplierReceipt(db, mgr, { supplier_name: 'ABC Food', invoice_no: 'INV-2', date: T, lines: [{ item_id: FF, quantity: 20, unit_price: '100' }] });
  S.supplierReceipt(db, mgr, { supplier_name: 'ABC Food', date: T, lines: [{ item_id: FF, quantity: 1 }] });
  S.supplierReceipt(db, fmgr, { supplier_name: 'Farm Co', invoice_no: 'F-1', date: T, lines: [{ item_id: RAW, quantity: 10, unit_price: '10' }] });
  let p = PY.payables(db, acc);
  assert.equal(p.buckets.OVERDUE.amount_h, 115000, '1,000 + 15% VAT, due 10 days ago');
  assert.equal(p.buckets.LATER.amount_h, 230000);
  assert.equal(p.buckets.NO_DATE.count, 1, 'Farm Co has no payment terms');
  assert.equal(p.unpriced, 1);
  assert.equal(p.by_supplier[0].supplier_name, 'ABC Food');
  assert.throws(() => PY.payables(db, mgr), /Accounts/);

  // second approval: off by default; the administrator switches it on at SAR 2,000
  assert.equal(PY.paymentSettings(db).owner_approval_above_h, null);
  assert.throws(() => PY.setPaymentSettings(db, cfo, { owner_approval_above: '2000' }), /administrator/);
  PY.setPaymentSettings(db, adm, { owner_approval_above: '2000' });
  F.setInvoiceMatched(db, acc, old.id, { matched: true }); F.setInvoiceMatched(db, acc, cur.id, { matched: true });
  const small = F.createPaymentRequest(db, acc, { supplier_id: abc, receipt_ids: [old.id] });   // 1,150
  assert.equal(F.approveRequest(db, cfo, small.id).needs_owner, 0, 'approved before the big one was requested');
  const big = F.createPaymentRequest(db, acc, { supplier_id: abc, receipt_ids: [cur.id] });     // 2,300
  assert.equal(F.approveRequest(db, cfo, big.id).needs_owner, 1);
  assert.throws(() => F.markPaid(db, cfo, big.id, { payment_ref: 'T', paid_from: 'Bank' }), /waiting for the administrator/);
  assert.throws(() => F.ownerApprove(db, cfo, big.id), /administrator/);
  assert.throws(() => F.ownerApprove(db, adm, small.id), /not waiting/);
  assert.equal(PY.payables(db, cfo).rows.find((r) => r.ref === big.number).stage, 'WAITING_OWNER');
  assert.equal(F.ownerApprove(db, adm, big.id).owner_approved_by_name, adm.name);
  assert.equal(F.markPaid(db, cfo, big.id, { payment_ref: 'TRF-1', paid_from: 'Bank', paid_date: T }).status, 'PAID');
  p = PY.payables(db, acc);
  assert.ok(!p.rows.some((r) => r.ref === big.number), 'paid requests leave the calendar');
  assert.equal(p.rows.find((r) => r.ref === small.number).stage, 'TO_PAY');
  // the administrator can also send a large one back
  const far = S.supplierReceipt(db, mgr, { supplier_name: 'ABC Food', invoice_no: 'INV-3', date: T, lines: [{ item_id: FF, quantity: 30, unit_price: '100' }] });
  F.setInvoiceMatched(db, acc, far.id, { matched: true });
  const big2 = F.createPaymentRequest(db, acc, { supplier_id: abc, receipt_ids: [far.id] });
  assert.throws(() => F.rejectRequest(db, adm, big2.id, { reason: 'x' }), /not waiting/, 'not before the CFO');
  F.approveRequest(db, cfo, big2.id);
  assert.equal(F.rejectRequest(db, adm, big2.id, { reason: 'Too much this month' }).status, 'REJECTED');

  // budgets: CFO sets, later months carry it forward, spending is before VAT
  const m = T.slice(0, 7);
  assert.throws(() => PY.setBudgets(db, acc, { month: m, lines: [{ area: 'WAREHOUSE', amount: '4000' }] }), /Only the CFO/);
  const thisMonth = [cur, far].length * 0 + db.prepare("SELECT COALESCE(SUM(ri.quantity*ri.unit_cost_h),0) h FROM supplier_receipt_items ri JOIN supplier_receipts r ON r.id=ri.receipt_id WHERE r.warehouse_id=1 AND substr(r.received_date,1,7)=?").get(m).h;
  const b = PY.setBudgets(db, cfo, { month: m, lines: [{ area: 'WAREHOUSE', amount: '4000' }, { area: 'FACTORY', amount: '50' }] });
  const wh = b.areas.find((a) => a.area === 'WAREHOUSE'), fac = b.areas.find((a) => a.area === 'FACTORY');
  assert.equal(wh.spent_h, thisMonth);
  assert.equal(wh.over, thisMonth > 400000);
  assert.deepEqual([fac.spent_h, fac.over, fac.used_pct], [10000, true, 200]);
  assert.equal(wh.unpriced, 1);
  assert.equal(b.areas.find((a) => a.area === 'MAINTENANCE').budget_h, null);
  const next = new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5)), 1)).toISOString().slice(0, 7);
  assert.equal(PY.budgetReport(db, acc, { month: next }).areas.find((a) => a.area === 'FACTORY').carried_from, m);
  assert.ok(F.financeHome(db, cfo).over_budget >= 1);

  // statement check: one right, one with a different amount, one we never received, one of ours they left out
  const from = S.addDays(T, -60);
  const st = PY.statementCheck(db, acc, { supplier_id: abc, from, to: T, includes_vat: true, lines: [
    { invoice_no: 'inv 1', amount: '1,150.00' }, { invoice_no: 'INV-2', amount: '2400' }, { invoice_no: 'INV-99', amount: '500' }, { invoice_no: 'INV-1', amount: '1150' }] });
  assert.deepEqual(st.lines.map((l) => l.result), ['MATCH', 'AMOUNT_DIFFERS', 'NOT_IN_OUR_RECORDS', 'DUPLICATE']);
  assert.equal(st.lines[1].diff_h, 10000);
  assert.deepEqual(st.missing.map((x) => x.result).sort(), ['NOT_ON_STATEMENT', 'NO_INVOICE_NUMBER'].sort());
  assert.equal(st.payments.length, 1);
  assert.equal(st.clean, false);
  // by amount: a line without a number finds our record by its date; a number we do not have finds only our record without a number
  const bare = { date: T, ref: `#${S.supplierReceipt(db, mgr, { supplier_name: 'ABC Food', date: T, lines: [{ item_id: FF, quantity: 7, unit_price: '10' }] }).id}` }, sum = '80.50';
  const check = (line) => PY.statementCheck(db, acc, { supplier_id: abc, from, to: T, lines: [line] }).lines[0];
  const near = check({ date: S.addDays(bare.date, -2), amount: sum });
  assert.deepEqual([near.result, near.ref, near.diff_h], ['MATCH_AMOUNT', bare.ref, 0]);
  assert.equal(check({ date: S.addDays(bare.date, -4), amount: sum }).result, 'NOT_IN_OUR_RECORDS', 'too far from our date');
  assert.deepEqual([check({ invoice_no: 'INV-77', amount: sum }).result, check({ invoice_no: 'INV-77', amount: '1150' }).result], ['MATCH_AMOUNT', 'NOT_IN_OUR_RECORDS'], 'INV-1 has its own number');
  const twice = PY.statementCheck(db, acc, { supplier_id: abc, from, to: T, lines: [{ date: bare.date, amount: sum }, { date: bare.date, amount: sum }] });
  assert.deepEqual([twice.lines.map((l) => l.result), twice.counts.by_amount], [['MATCH_AMOUNT', 'NOT_IN_OUR_RECORDS'], 1], 'one record answers one line');
  assert.throws(() => PY.statementCheck(db, acc, { supplier_id: abc, from, to: T, lines: [{ invoice_no: '', amount: '5' }] }), /invoice number and an amount/);
  assert.throws(() => PY.statementCheck(db, mgr, { supplier_id: abc, from, to: T, lines: [{ invoice_no: 'A', amount: '5' }] }), /Accounts/);
});

test('owner dashboard, branch scorecard and barcode lookup', () => {
  const DBD = require('../src/dashboard'), AD = require('../src/admin'), BS = require('../src/branchstock');
  const { db, mgr, acc, cfo, user, item } = setup();
  const adm = user('admin'), FF = item('W0001'), T = S.today();
  F.setItemCosts(db, acc, { effective_from: S.addDays(T, -40), lines: [{ item_id: FF, unit_cost: '50' }] });
  S.confirmStockCount(db, mgr, { date: T, reason: 'Opening', lines: [{ item_id: FF, physical_quantity: 500 }] });
  const jish = user('jish'), awjam = user('awjam');
  // Jish: receives in full, counts its stock. Awjam: reports a shortage, wastes a lot, never counts.
  const deliver = (b, q, got) => {
    const o = S.saveBranchOrder(db, b, { date: T, submit: true, lines: [{ item_id: FF, quantity: q }] });
    S.acceptOrder(db, mgr, o.id, { lines: [] }); S.assignOrder(db, mgr, o.id, { driver_id: 1, sequence: 1 }); S.dispatch(db, mgr, { order_ids: [o.id] });
    S.confirmReceiving(db, b, o.id, { lines: [{ item_id: FF, received_quantity: got }], notes: got === q ? '' : 'short' });
  };
  deliver(jish, 20, 20); deliver(awjam, 20, 18);
  BS.saveCount(db, jish, { date: T, lines: [{ item_id: FF, quantity: 15 }] });
  BS.addWaste(db, awjam, { date: T, item_id: FF, quantity: 2, reason: 'SPILLED', note: 'dropped' });
  const sc = DBD.branchScorecard(db, adm, {});
  const j = sc.branches.find((b) => b.branch_name === 'Jish'), a = sc.branches.find((b) => b.branch_name === 'Awjam');
  assert.deepEqual([j.value_h, j.deliveries_with_diff, j.counts, j.score], [100000, 0, 1, 100]);
  // Awjam: waste 100 of 1,000 = 10% → (10−2)×5 = 30 (capped); every delivery had a difference → 30; no count → 20
  assert.deepEqual([a.waste_pct, a.lost.waste, a.lost.differences, a.lost.no_count, a.score], [10, 30, 30, 20, 20]);
  assert.equal(sc.branches[0].branch_name, 'Jish', 'best first');
  assert.equal(sc.branches.find((b) => b.branch_name === 'Safwa').score, null, 'a branch with no activity is not scored');
  assert.throws(() => DBD.branchScorecard(db, mgr, {}), /access/);

  const d = DBD.ownerDashboard(db, adm);
  assert.equal(d.now.issued_h, 200000);
  assert.equal(d.now.branch_waste_h, 10000);
  assert.equal(d.now.orders, 2);
  assert.equal(d.trend.length, 14);
  assert.equal(d.trend[13].value_h, 200000);
  assert.equal(d.top_branches.length, 2);
  assert.equal(d.stock_value_h, (500 - 40) * 5000);
  assert.ok(DBD.ownerDashboard(db, cfo).waiting);
  assert.throws(() => DBD.ownerDashboard(db, acc), /administrator and the CFO/);

  // barcodes: the supplier's carton code, our own item code, or a batch label
  AD.updateItem(db, adm, FF, { barcode: '6281234567890' });
  assert.throws(() => AD.updateItem(db, adm, item('W0002'), { barcode: '6281234567890' }), /already has that barcode/);
  assert.throws(() => AD.updateItem(db, adm, item('W0002'), { barcode: 'a b' }), /Barcode/);
  assert.equal(DBD.scanLookup(db, jish, { code: '6281234567890' }).item_code, 'W0001');
  assert.equal(DBD.scanLookup(db, jish, { code: 'w0002' }).item_code, 'W0002');
  assert.deepEqual([DBD.scanLookup(db, mgr, { code: 'F0001-12' }).item_code, DBD.scanLookup(db, mgr, { code: 'F0001-12' }).batch], ['F0001', 12]);
  assert.throws(() => DBD.scanLookup(db, jish, { code: '999' }), /No item has the barcode 999/);
  AD.updateItem(db, adm, FF, { barcode: '' });
  assert.throws(() => DBD.scanLookup(db, jish, { code: '6281234567890' }), /No item/);
});

test('audit fixes: malformed request bodies, production is factory-only, photos are backed up, waste respects a closed month', async () => {
  const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
  const { backupNow } = require('../src/backup');
  const BS = require('../src/branchstock');
  const { server, db } = createServer({ dbFile: ':memory:' });
  await new Promise((r) => server.listen(0, r));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const login = await fetch(base + '/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'warehouse', password: '1234' }) });
    const cookie = login.headers.get('set-cookie').split(';')[0];
    const post = (p, raw) => fetch(base + p, { method: 'POST', headers: { cookie, 'Content-Type': 'application/json' }, body: raw }).then((r) => r.status);
    // a body that is not a form, or a list with an empty entry, is refused cleanly instead of crashing
    for (const raw of ['null', '[]', '5', '"x"', '{"lines":[null]}', '{"lines":[{"a":[null]}]}']) {
      assert.equal(await post('/api/supplier-receipts', raw), 400, raw);
      assert.equal(await post('/api/dispatch', raw), 400, raw);
    }
    assert.equal(await post('/api/supplier-receipts', '{bad'), 400);
    const u = (e) => db.prepare('SELECT * FROM users WHERE email=?').get(e);
    const FF = db.prepare("SELECT id FROM items WHERE item_code='W0001'").get().id, W2 = db.prepare("SELECT id FROM items WHERE item_code='W0002'").get().id;
    assert.throws(() => S.recordProduction(db, u('warehouse'), { date: D, inputs: [{ item_id: FF, quantity: 1 }], outputs: [{ item_id: W2, quantity: 1 }] }), /Only the factory manager/);

    // photos are copied with the backup, once (SQLite only: on Postgres photos are in the database)
    if (!process.env.TEST_DATABASE_URL) {
    const up = fs.mkdtempSync(path.join(os.tmpdir(), 'wms-up-')), bk = fs.mkdtempSync(path.join(os.tmpdir(), 'wms-bk-'));
    fs.writeFileSync(path.join(up, 'waste-1-abc.jpg'), 'photo');
    backupNow(db, bk, { uploadsDir: up });
    assert.equal(fs.readFileSync(path.join(bk, 'uploads', 'waste-1-abc.jpg'), 'utf8'), 'photo');
    fs.writeFileSync(path.join(up, 'waste-2-def.jpg'), 'second');
    backupNow(db, bk, { uploadsDir: up, force: true });
    assert.deepEqual(fs.readdirSync(path.join(bk, 'uploads')).sort(), ['waste-1-abc.jpg', 'waste-2-def.jpg']);
    }

    // a closed month takes no new branch waste
    const last = S.addDays(`${D.slice(0, 8)}01`, -1);
    if (S.addDays(D, -5) <= last) { // only when yesterday's month is still inside the days a branch may enter
      F.lockPeriod(db, u('accounts'), { month: last.slice(0, 7) });
      assert.throws(() => BS.addWaste(db, u('jish'), { date: last, item_id: FF, quantity: 1, reason: 'SPILLED' }), /closed|locked/i);
    }
  } finally { server.close(); }
});

test('Recurring payments — cost centers, schedule, due periods, part payments, payables calendar', () => {
  const RC = require('../src/recurring'), PY = require('../src/payables');
  const { db, acc, cfo, user } = setup();
  const admin = user('admin');

  // categories are seeded once and stay editable by the administrator only
  const cats = RC.listCategories(db, acc).categories;
  assert.equal(cats.length, 5);
  assert.equal(cats.reduce((a, c) => a + c.subs.length, 0), 31);
  assert.equal(cats.find((c) => c.name_en === 'Utilities').name_ar, 'المرافق والخدمات');
  assert.throws(() => RC.saveCategory(db, acc, null, { name_en: 'Marketing' }), /administrator/);
  const mk = RC.saveCategory(db, admin, null, { name_en: 'Marketing', name_ar: 'التسويق' });
  assert.throws(() => RC.saveCategory(db, admin, null, { name_en: 'marketing' }), /already exists/);
  RC.saveCategory(db, admin, null, { parent_id: mk.id, name_en: 'Social media' });

  // no cost centers until a file is imported; codes are kept exactly, leading zeros included
  assert.equal(RC.listCostCenters(db, acc).summary.setup_pending, true);
  const file = { file_name: 'cc.xlsx', sheet_name: 'Sheet1', rows: [
    { row_number: 2, code: '0010', name: 'Factory', department: 'Production', branch: 'Qatif' },
    { row_number: 3, code: '0020', name: 'Jish branch', status: 'Active' },
    { row_number: 4, code: '0020', name: 'Jish again' },
    { row_number: 5, code: '', name: 'No code' },
    { row_number: 6, code: 'HQ-01', name: 'Head office', status: 'maybe' },
    { row_number: 7, code: 'WH', name: 'Warehouse', status: 'Inactive' }] };
  assert.throws(() => RC.importCostCenters(db, acc, file), /administrator/);
  const prev = RC.importCostCenters(db, admin, file);
  assert.equal(prev.saved, false);
  assert.deepEqual(prev.summary, { total: 6, created: 2, updated: 0, unchanged: 0, skipped: 0, rejected: 4 });
  assert.match(prev.rows[1].errors[0], /more than once/);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM cost_centers').get().n, 0, 'a preview saves nothing');
  file.rows[2].skip = true; file.rows[3].skip = true; file.rows[4].status = '';
  const done = RC.importCostCenters(db, admin, { ...file, confirm: true });
  assert.deepEqual(done.summary, { total: 6, created: 4, updated: 0, unchanged: 0, skipped: 2, rejected: 0 });
  const ccs = RC.listCostCenters(db, acc).cost_centers;
  assert.deepEqual(ccs.map((c) => c.code), ['0010', '0020', 'HQ-01', 'WH']);
  assert.equal(ccs[3].active, 0);
  // importing again updates, never duplicates and never deletes what is missing from the new file
  const again = RC.importCostCenters(db, admin, { file_name: 'cc2.csv', confirm: true, rows: [{ code: '0010', name: 'Factory', department: 'Production', branch: 'Qatif' }, { code: '0020', name: 'Jish Branch (new name)' }, { code: 'NEW', name: 'New one' }] });
  assert.deepEqual(again.summary, { total: 3, created: 1, updated: 1, unchanged: 1, skipped: 0, rejected: 0 });
  assert.equal(db.prepare('SELECT COUNT(*) n FROM cost_centers').get().n, 5);
  assert.equal(RC.getImport(db, acc, again.import_id).rows.find((r) => r.outcome === 'UPDATED').message, 'name: "Jish branch" → "Jish Branch (new name)"');
  assert.equal(RC.listImports(db, acc).length, 2);
  const cc = (code) => db.prepare('SELECT id FROM cost_centers WHERE code=?').get(code).id;
  assert.throws(() => RC.saveCostCenter(db, admin, cc('0010'), { code: '10', name: 'x' }), /cannot be changed/);

  // schedule arithmetic: the 31st does not drift
  const d31 = { frequency: 'MONTHLY', start_date: '2026-01-31', end_date: null };
  assert.deepEqual(RC.scheduleBetween(d31, '2026-01-01', '2026-05-31'), ['2026-01-31', '2026-02-28', '2026-03-31', '2026-04-30', '2026-05-31']);
  assert.deepEqual(RC.scheduleBetween({ frequency: 'QUARTERLY', start_date: '2025-11-15', end_date: '2026-06-01' }, '2026-01-01', '2027-01-01'), ['2026-02-15', '2026-05-15']);
  assert.deepEqual(RC.scheduleBetween({ frequency: 'CUSTOM', interval_count: 10, interval_unit: 'day', start_date: '2026-01-01' }, '2026-01-15', '2026-02-05'), ['2026-01-21', '2026-01-31']);
  assert.equal(RC.periodKey({ frequency: 'QUARTERLY' }, '2026-05-15'), '2026-Q2');

  // a fixed monthly payment creates its own due periods up to the horizon (60 days)
  const cat = (n) => cats.find((c) => c.name_en === n), sub = (c, n) => cat(c).subs.find((s) => s.name_en === n).id;
  const base = { payment_method: 'BANK_TRANSFER', frequency: 'MONTHLY', start_date: D };
  assert.throws(() => RC.createRecurring(db, cfo, { ...base, name: 'Rent', category_id: cat('Administrative').id, payment_type: 'FIXED', expected_amount: '15000' }), /who is paid/);
  assert.throws(() => RC.createRecurring(db, cfo, { ...base, name: 'Rent', category_id: cat('Administrative').id, payment_type: 'FIXED', beneficiary: 'Landlord', cost_center_id: cc('WH'), expected_amount: '15000' }), /switched off/);
  assert.throws(() => RC.createRecurring(db, admin, { ...base, name: 'Rent' }), /Accounts access/);
  const rent = RC.createRecurring(db, cfo, { ...base, name: 'Rent – Jish', category_id: cat('Administrative').id, subcategory_id: sub('Administrative', 'Rent'), payment_type: 'FIXED', beneficiary: 'Landlord Co', cost_center_id: cc('0020'), expected_amount: '15000' });
  assert.equal(rent.code, 'RP-0001');
  assert.ok(rent.occurrences_created >= 2 && rent.occurrences_created <= 3);
  assert.equal(RC.generateAll(db), 0, 'running the generator again creates nothing');
  let r = RC.getRecurring(db, acc, rent.id);
  const first = r.occurrences.at(-1);
  assert.equal(first.due_date, D); assert.equal(first.status, 'DUE'); assert.equal(first.payable_h, 1500000);

  // part payment, then the rest; never more than is owed
  assert.throws(() => RC.recordPayment(db, acc, first.id, { amount: '16000', paid_date: D }), /still to pay/);
  assert.throws(() => RC.recordPayment(db, acc, first.id, { amount: '100', paid_date: S.addDays(D, 1) }), /future/);
  assert.equal(RC.recordPayment(db, acc, first.id, { amount: '5000', paid_date: D, reference: 'TRF-1' }).status, 'PARTIALLY_PAID');
  assert.equal(RC.getOccurrence(db, acc, first.id).outstanding_h, 1000000);
  assert.throws(() => RC.cancelOccurrence(db, cfo, first.id, { reason: 'x' }), /Reverse the payment/);
  const p2 = RC.recordPayment(db, cfo, first.id, { amount: '10000', paid_date: D });
  assert.equal(p2.status, 'PAID');
  assert.throws(() => RC.recordPayment(db, acc, first.id, { amount: '1', paid_date: D }), /paid in full/);
  assert.throws(() => RC.reversePayment(db, acc, p2.id, { reason: 'typo' }), /Only the CFO/);
  RC.reversePayment(db, cfo, p2.id, { reason: 'Entered twice' });
  assert.equal(RC.getOccurrence(db, acc, first.id).status, 'PARTIALLY_PAID');
  assert.throws(() => db.prepare('DELETE FROM occurrence_payments').run(), /never deleted/);
  // with a payment on record the schedule is frozen, the amount is not
  assert.throws(() => RC.updateRecurring(db, acc, rent.id, { ...base, start_date: S.addDays(D, 1), name: 'Rent – Jish', category_id: cat('Administrative').id, payment_type: 'FIXED', beneficiary: 'Landlord Co', expected_amount: '15000' }), /cannot change/);
  RC.updateRecurring(db, cfo, rent.id, { ...base, name: 'Rent – Jish', category_id: cat('Administrative').id, subcategory_id: sub('Administrative', 'Rent'), payment_type: 'FIXED', beneficiary: 'Landlord Co', cost_center_id: cc('0020'), expected_amount: '16000' });
  r = RC.getRecurring(db, acc, rent.id);
  assert.equal(r.occurrences.at(-1).expected_amount_h, 1500000, 'the period with a payment keeps its amount');
  assert.equal(r.occurrences[0].expected_amount_h, 1600000, 'untouched future periods follow the new amount');

  // a variable payment: three months, three different bills; the expected amount is only an estimate
  const start = RC.addMonths(D, -2);
  const elec = RC.createRecurring(db, cfo, { payment_method: 'SADAD', frequency: 'MONTHLY', start_date: start, backfill: true, name: 'Electricity – Factory', category_id: cat('Utilities').id, subcategory_id: sub('Utilities', 'Electricity'), payment_type: 'VARIABLE', beneficiary: 'SEC', cost_center_id: cc('0010'), expected_amount: '8000' });
  const eo = RC.getRecurring(db, acc, elec.id).occurrences.filter((o) => o.due_date <= D).reverse();
  assert.equal(eo.length, 3);
  assert.equal(eo[0].status, 'OVERDUE'); assert.equal(eo[0].estimated, true);
  assert.throws(() => RC.recordPayment(db, acc, eo[0].id, { amount: '8000', paid_date: D }), /Record the invoice first/);
  ['7800', '8350', '9100'].forEach((a, i) => RC.saveInvoice(db, acc, eo[i].id, { amount: a }));
  RC.recordPayment(db, acc, eo[0].id, { amount: '7800', paid_date: D });
  assert.deepEqual(RC.getRecurring(db, acc, elec.id).occurrences.filter((o) => o.due_date <= D).reverse().map((o) => [o.payable_h, o.status]), [[780000, 'PAID'], [835000, 'OVERDUE'], [910000, eo[2].due_date < D ? 'OVERDUE' : 'INVOICE_RECEIVED']]);
  assert.throws(() => RC.saveInvoice(db, acc, eo[0].id, { amount: '7000' }), /already paid/);

  // the payables calendar shows them with everything else that is owed
  const pay = PY.payables(db, acc);
  const rec = pay.rows.filter((x) => x.kind === 'RECURRING');
  assert.ok(rec.some((x) => x.bucket === 'OVERDUE' && x.amount_h === 835000 && x.supplier_name === 'SEC'));
  assert.ok(rec.some((x) => x.stage === 'PART_PAID' && x.amount_h === 1000000));
  assert.equal(pay.recurring_h, rec.reduce((a, x) => a + x.amount_h, 0));
  const lst = RC.listOccurrences(db, cfo, {});
  assert.equal(lst.totals.overdue_h, 835000 + (eo[2].due_date < D ? 910000 : 0));
  assert.equal(RC.listOccurrences(db, cfo, { view: 'PAID' }).rows.length, 1);

  // switching off keeps the history and removes only untouched future periods
  const before = RC.getRecurring(db, acc, elec.id).occurrences.length;
  assert.throws(() => RC.setRecurringActive(db, acc, elec.id, { active: false }), /Reason is required/);
  RC.setRecurringActive(db, cfo, elec.id, { active: false, reason: 'Meter closed' });
  const off = RC.getRecurring(db, acc, elec.id);
  assert.equal(off.active, 0);
  assert.equal(off.occurrences.length, 3); assert.ok(before > 3);
  assert.equal(off.occurrences.filter((o) => o.paid_h > 0).length, 1);
  RC.setRecurringActive(db, cfo, elec.id, { active: true });
  assert.ok(RC.getRecurring(db, acc, elec.id).occurrences.length > 3);
  // by hand: one extra due payment, then cancelled with a reason
  const extra = RC.addOccurrence(db, acc, rent.id, { due_date: S.addDays(D, 10), expected_amount: '500', notes: 'Maintenance fee' });
  assert.throws(() => RC.addOccurrence(db, acc, rent.id, { due_date: S.addDays(D, 10) }), /already has/);
  assert.throws(() => RC.cancelOccurrence(db, acc, extra.id, { reason: 'Waived' }), /Only the CFO/);
  RC.cancelOccurrence(db, cfo, extra.id, { reason: 'Waived' });
  assert.equal(RC.getOccurrence(db, acc, extra.id).status, 'CANCELLED');
  assert.ok(db.prepare("SELECT COUNT(*) n FROM audit_log WHERE action LIKE 'DUE_PAYMENT%' OR action LIKE 'RECURRING%' OR action LIKE 'COST_CENTER%'").get().n >= 12);
});

test('Recurring payments stage 2 — invoices, duplicate warnings, adjustments, change requests, documents', () => {
  const RC = require('../src/recurring'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
  const { db, acc, cfo, user } = setup();
  db.uploadsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'wms-fin-'));
  const admin = user('admin');
  const cat = RC.listCategories(db, acc).categories.find((c) => c.name_en === 'Utilities').id;
  const mk = (name, extra = {}) => RC.createRecurring(db, cfo, { name, category_id: cat, payment_type: 'VARIABLE', frequency: 'MONTHLY', start_date: RC.addMonths(D, -1), backfill: true, beneficiary: 'SEC', expected_amount: '8000', payment_method: 'SADAD', ...extra });
  const a = mk('Electricity – Factory'), b = mk('Electricity – Warehouse');
  const occ = (rid) => RC.getRecurring(db, acc, rid).occurrences.filter((o) => o.due_date <= D).reverse();
  const [a1, a2] = occ(a.id), [b1] = occ(b.id);
  const get = (o) => RC.getOccurrence(db, acc, o.id);

  // invoice: number, date and amount; the status says an invoice is in
  assert.throws(() => RC.saveInvoice(db, admin, a2.id, { amount: '100' }), /Accounts access/);
  assert.throws(() => RC.saveInvoice(db, acc, a2.id, { amount: '' }), /Enter the invoice amount/);
  assert.throws(() => RC.saveInvoice(db, acc, a2.id, { amount: '100', invoice_date: S.addDays(D, 1) }), /future/);
  RC.saveInvoice(db, acc, a2.id, { amount: '8350', invoice_no: 'INV-0042', invoice_date: D });
  let o = get(a2);
  assert.equal(o.payable_h, 835000); assert.equal(o.invoice_no, 'INV-0042'); assert.equal(o.estimated, false);
  assert.equal(o.status, a2.due_date < D ? 'OVERDUE' : 'INVOICE_RECEIVED');
  // the same invoice number for the same payee is stopped; only the CFO may go ahead, with an explanation
  let dup;
  try { RC.saveInvoice(db, acc, b1.id, { amount: '500', invoice_no: 'inv 0042' }); } catch (e) { dup = e; }
  assert.equal(dup.status, 409); assert.equal(dup.data.duplicate, true); assert.equal(dup.data.can_override, false); assert.match(dup.data.duplicates[0].what, /Electricity – Factory/);
  assert.throws(() => RC.saveInvoice(db, acc, b1.id, { amount: '500', invoice_no: 'inv 0042', override_reason: 'I am sure' }), /already recorded/);
  try { RC.saveInvoice(db, cfo, b1.id, { amount: '500', invoice_no: 'inv 0042' }); } catch (e) { dup = e; }
  assert.equal(dup.data.can_override, true);
  RC.saveInvoice(db, cfo, b1.id, { amount: '500', invoice_no: 'inv 0042', override_reason: 'Two meters share one bill number' });
  assert.equal(get(b1).invoice_dup_reason, 'Two meters share one bill number');
  RC.saveInvoice(db, acc, b1.id, { amount: '550', invoice_no: 'inv 0042' }); // unchanged number: no new warning
  assert.equal(get(b1).payable_h, 55000);

  // payments: a second identical entry, or a bank reference used before, is stopped the same way
  RC.recordPayment(db, acc, a2.id, { amount: '1000', paid_date: D, reference: 'TRF 100' });
  try { RC.recordPayment(db, acc, a2.id, { amount: '1000', paid_date: D }); assert.fail('no warning'); } catch (e) { assert.equal(e.data?.duplicate, true); }
  try { RC.recordPayment(db, acc, b1.id, { amount: '50', paid_date: D, reference: 'trf-100' }); assert.fail('no warning'); } catch (e) { assert.equal(e.data?.duplicate, true); }
  const p2 = RC.recordPayment(db, cfo, a2.id, { amount: '1000', paid_date: D, override_reason: 'Two separate transfers' });
  assert.equal(get(a2).paid_h, 200000);

  // adjustment: accounts ask, the CFO decides; the CFO can also adjust directly
  assert.throws(() => RC.addAdjustment(db, acc, a2.id, { direction: 'DOWN', amount: '350', reason: 'Credit note' }), /Only the CFO/);
  assert.throws(() => RC.requestChange(db, cfo, { type: 'ADJUSTMENT', occurrence_id: a2.id, direction: 'DOWN', amount: '350', reason: 'x' }), /raised by accounts/);
  assert.throws(() => RC.requestChange(db, acc, { type: 'ADJUSTMENT', occurrence_id: a1.id, direction: 'DOWN', amount: '1', reason: 'x' }), /Record the invoice/);
  assert.throws(() => RC.requestChange(db, acc, { type: 'ADJUSTMENT', occurrence_id: a2.id, direction: 'DOWN', amount: '7000', reason: 'x' }), /already paid/);
  const rq = RC.requestChange(db, acc, { type: 'ADJUSTMENT', occurrence_id: a2.id, direction: 'DOWN', amount: '350', reason: 'Credit note CN-7' });
  assert.equal(get(a2).payable_h, 835000, 'a request changes nothing until it is approved');
  assert.equal(RC.listChanges(db, cfo, {}).pending, 1);
  assert.throws(() => RC.decideChange(db, acc, rq.id, { decision: 'APPROVE' }), /Only the CFO/);
  assert.throws(() => RC.decideChange(db, cfo, rq.id, { decision: 'REJECT' }), /Give a reason/);
  RC.decideChange(db, cfo, rq.id, { decision: 'APPROVE' });
  assert.throws(() => RC.decideChange(db, cfo, rq.id, { decision: 'APPROVE' }), /already been decided/);
  o = get(a2);
  assert.equal(o.payable_h, 800000); assert.equal(o.outstanding_h, 600000); assert.equal(o.adjustments.length, 1); assert.equal(o.adjustments[0].requested_by_name, acc.name);
  RC.addAdjustment(db, cfo, a2.id, { direction: 'UP', amount: '50', reason: 'Late fee' });
  assert.equal(get(a2).payable_h, 805000);
  assert.throws(() => db.prepare('DELETE FROM occurrence_adjustments').run(), /never deleted/);
  assert.throws(() => RC.voidInvoice(db, acc, a2.id, { reason: 'x' }), /Reverse them/);

  // reversal and cancel go the same way; a rejected request changes nothing; own requests can be withdrawn
  const rv = RC.requestChange(db, acc, { type: 'PAYMENT_REVERSAL', payment_id: p2.id, reason: 'Entered twice' });
  assert.throws(() => RC.requestChange(db, acc, { type: 'PAYMENT_REVERSAL', payment_id: p2.id, reason: 'again' }), /already waiting/);
  RC.decideChange(db, cfo, rv.id, { decision: 'REJECT', note: 'It is on the bank statement' });
  assert.equal(get(a2).paid_h, 200000);
  const rv2 = RC.requestChange(db, acc, { type: 'PAYMENT_REVERSAL', payment_id: p2.id, reason: 'Bank returned it' });
  RC.decideChange(db, cfo, rv2.id, { decision: 'APPROVE' });
  assert.equal(get(a2).paid_h, 100000);
  assert.throws(() => RC.requestChange(db, acc, { type: 'CANCEL', occurrence_id: a2.id, reason: 'x' }), /reversed first/);
  const cx = RC.requestChange(db, acc, { type: 'CANCEL', occurrence_id: a1.id, reason: 'Meter was not ours yet' });
  assert.throws(() => RC.withdrawChange(db, cfo, cx.id), /Only the person/);
  RC.withdrawChange(db, acc, cx.id);
  const cx2 = RC.requestChange(db, acc, { type: 'CANCEL', occurrence_id: a1.id, reason: 'Meter was not ours yet' });
  RC.decideChange(db, cfo, cx2.id, { decision: 'APPROVE' });
  assert.equal(get(a1).status, 'CANCELLED');
  assert.deepEqual(RC.listChanges(db, admin, { status: 'ALL' }).rows.map((r) => r.status).sort(), ['APPROVED', 'APPROVED', 'APPROVED', 'REJECTED', 'WITHDRAWN']);

  // removing an invoice puts the period back to an estimate
  RC.voidInvoice(db, acc, b1.id, { reason: 'Wrong meter' });
  assert.equal(get(b1).estimated, true); assert.equal(get(b1).invoice_no, null);

  // documents: PDF, JPEG or PNG only; removed ones stay on record but cannot be opened
  const pdf = Buffer.from('%PDF-1.4\n%test').toString('base64');
  assert.throws(() => RC.addFile(db, acc, { occurrence_id: a2.id, kind: 'INVOICE', file_name: 'x.exe', data: Buffer.from('MZ....').toString('base64') }), /Only PDF/);
  assert.throws(() => RC.addFile(db, admin, { occurrence_id: a2.id, kind: 'INVOICE', file_name: 'x.pdf', data: pdf }), /Accounts access/);
  const f1 = RC.addFile(db, acc, { occurrence_id: a2.id, kind: 'INVOICE', file_name: '../../bill:nov.pdf', data: 'data:application/pdf;base64,' + pdf });
  const f2 = RC.addFile(db, acc, { recurring_id: a.id, kind: 'CONTRACT', file_name: 'عقد.pdf', data: pdf });
  const got = RC.getFile(db, admin, f1.id);
  assert.equal(got.mime, 'application/pdf'); assert.equal(got.name, '.._.._bill_nov.pdf'); if (db.isPostgres) assert.equal(got.data.subarray(0, 5).toString('latin1'), '%PDF-'); else { assert.ok(got.file.startsWith(db.uploadsDir)); assert.ok(fs.existsSync(got.file)); }
  assert.equal(RC.getRecurring(db, acc, a.id).files[0].original_name, 'عقد.pdf');
  assert.throws(() => RC.getFile(db, user('jish'), f1.id), /access/);
  RC.removeFile(db, acc, f2.id, { reason: 'Old contract' });
  assert.throws(() => RC.getFile(db, acc, f2.id), /Not found/);
  assert.equal(RC.getRecurring(db, acc, a.id).files[0].removed, 1);
  assert.ok(db.prepare("SELECT COUNT(*) n FROM audit_log WHERE action IN ('INVOICE_RECORDED','DUPLICATE_OVERRIDDEN','AMOUNT_ADJUSTED','CHANGE_REQUESTED','CHANGE_APPROVED','CHANGE_REJECTED','DOCUMENT_ADDED','DOCUMENT_REMOVED','INVOICE_REMOVED')").get().n >= 14);
});

test('Recurring payments stage 3 — bank statement import, duplicates, matching, set aside, reconciliation', () => {
  const RC = require('../src/recurring'), BK = require('../src/bank');
  const { db, acc, cfo, user } = setup();
  const admin = user('admin');
  const cat = RC.listCategories(db, acc).categories.find((c) => c.name_en === 'Utilities').id;
  const M0 = RC.addMonths(D.slice(0, 8) + '01', -2), M = M0.slice(0, 7);      // a whole month that has ended
  const day = (n) => `${M}-${String(n).padStart(2, '0')}`;
  const rent = RC.createRecurring(db, cfo, { name: 'Head office rent', category_id: cat, payment_type: 'FIXED', frequency: 'MONTHLY', start_date: day(5), backfill: true, beneficiary: 'Al Noor Real Estate', expected_amount: '12000', payment_method: 'BANK_TRANSFER' });
  const power = RC.createRecurring(db, cfo, { name: 'Electricity', category_id: cat, payment_type: 'VARIABLE', frequency: 'MONTHLY', start_date: day(10), backfill: true, beneficiary: 'Saudi Electricity', expected_amount: '3000', payment_method: 'SADAD' });
  const first = (rid) => RC.getRecurring(db, acc, rid).occurrences.find((o) => o.due_date.startsWith(M));
  const rentOcc = first(rent.id), powerOcc = first(power.id);

  // accounts: only the CFO; last 4 digits only
  assert.throws(() => BK.saveAccount(db, acc, null, { name: 'Main' }), /Only the CFO/);
  assert.throws(() => BK.saveAccount(db, cfo, null, { name: 'Main', last4: 'SA12' }), /last 4 digits/);
  const account = BK.saveAccount(db, cfo, null, { name: 'Main account', bank_name: 'Al Rajhi', last4: '4321' });
  assert.throws(() => BK.saveAccount(db, cfo, null, { name: 'main ACCOUNT' }), /already exists/);

  // import: preview first, nothing saved
  const rows = [
    { row_number: 2, date: `05/${M.slice(5)}/${M.slice(0, 4)}`, description: 'TRF AL NOOR REAL ESTATE RENT', debit: '12,000.00', credit: '', reference: 'FT-1001', balance: '88,000.00' },
    { row_number: 3, date: `11/${M.slice(5)}/${M.slice(0, 4)}`, description: 'SADAD SAUDI ELECTRICITY 001', debit: '2,875.50', credit: '', reference: 'SD-2002', balance: '85,124.50' },
    { row_number: 4, date: `12/${M.slice(5)}/${M.slice(0, 4)}`, description: 'Bank charges', debit: '25', credit: '', reference: '', balance: '85,099.50' },
    { row_number: 5, date: `13/${M.slice(5)}/${M.slice(0, 4)}`, description: 'POS settlement', debit: '', credit: '5,000', reference: 'PS-1', balance: '90,099.50' },
    { row_number: 6, date: 'soon', description: 'Bad row', debit: '10', credit: '' },
    { row_number: 7, date: `14/${M.slice(5)}/${M.slice(0, 4)}`, description: 'Both', debit: '10', credit: '10' },
    { row_number: 8, date: `05/${M.slice(5)}/${M.slice(0, 4)}`, description: 'TRF AL NOOR REAL ESTATE RENT', debit: '12000', credit: '', reference: 'FT 1001' },
  ];
  const body = { account_id: account.id, file_name: 'statement.xlsx', options: { amount_mode: 'SEPARATE' }, rows };
  assert.throws(() => BK.importStatement(db, admin, body), /Accounts access/);
  let r = BK.importStatement(db, acc, body);
  assert.equal(r.saved, false);
  assert.deepEqual([r.summary.imported, r.summary.duplicate, r.summary.rejected], [4, 1, 2]);
  assert.equal(r.summary.balance_check.ok, true);
  assert.equal(r.rows[6].duplicate.kind, 'IN_FILE');
  assert.equal(BK.listLines(db, acc, {}).rows.length, 0);
  r = BK.importStatement(db, acc, { ...body, confirm: true });
  assert.equal(r.saved, true);
  // the same file again: everything is a duplicate, nothing to import
  assert.throws(() => BK.importStatement(db, acc, { ...body, confirm: true }), /nothing to import/);
  assert.equal(BK.importStatement(db, acc, body).summary.duplicate, 5);
  const imp = BK.getImport(db, admin, r.import_id);
  assert.equal(imp.rows.length, 7); assert.equal(imp.imported_count, 4);

  let list = BK.listLines(db, acc, {});
  assert.equal(list.totals.to_match, 3); assert.equal(list.totals.credit_h, 500000);
  const byRef = (ref) => BK.listLines(db, acc, { view: 'ALL' }).rows.find((l) => l.reference === ref || l.description === ref);
  const rentLine = byRef('FT-1001'), powerLine = byRef('SD-2002'), feeLine = byRef('Bank charges'), inLine = byRef('PS-1');

  // suggestions: the rent period is found by amount, date and name; the electricity period still needs its invoice
  let line = BK.getLine(db, acc, rentLine.id, {});
  assert.equal(line.suggestions[0].kind, 'DUE'); assert.equal(line.suggestions[0].occurrence_id, rentOcc.id); assert.ok(line.suggestions[0].reasons.includes('Same amount'));
  assert.equal(BK.getLine(db, admin, rentLine.id, {}).suggestions.length, 0);
  line = BK.getLine(db, acc, powerLine.id, {});
  assert.equal(line.suggestions.find((s) => s.occurrence_id === powerOcc.id).kind, 'NEEDS_INVOICE');
  assert.throws(() => BK.matchLine(db, acc, powerLine.id, { occurrence_id: powerOcc.id }), /Record the invoice first/);

  // matching to a due period records the payment, dated as the bank says
  assert.throws(() => BK.matchLine(db, admin, rentLine.id, { occurrence_id: rentOcc.id }), /Accounts access/);
  assert.throws(() => BK.matchLine(db, acc, inLine.id, { occurrence_id: rentOcc.id }), /Only money going out/);
  assert.throws(() => BK.matchLine(db, acc, rentLine.id, { occurrence_id: rentOcc.id, amount: '12000.01' }), /left on this bank line/);
  BK.matchLine(db, acc, rentLine.id, { occurrence_id: rentOcc.id });
  let occ = RC.getOccurrence(db, acc, rentOcc.id);
  assert.equal(occ.status, 'PAID'); assert.equal(occ.payments[0].paid_date, day(5)); assert.equal(occ.payments[0].bank_code, rentLine.code); assert.equal(occ.payments[0].reference, 'FT-1001');
  assert.equal(BK.getLine(db, acc, rentLine.id, {}).status, 'MATCHED');
  assert.throws(() => BK.matchLine(db, acc, rentLine.id, { occurrence_id: rentOcc.id }), /already fully matched/);

  // a payment already typed in by hand is linked, not recorded twice
  RC.saveInvoice(db, acc, powerOcc.id, { amount: '2875.50', invoice_no: 'SEC-77', invoice_date: day(9) });
  const paid = RC.recordPayment(db, acc, powerOcc.id, { amount: '2875.50', paid_date: day(11), reference: 'SD-2002' });
  line = BK.getLine(db, acc, powerLine.id, {});
  assert.equal(line.suggestions[0].kind, 'PAYMENT'); assert.equal(line.suggestions[0].payment_id, paid.id); assert.ok(line.suggestions[0].score >= 100);
  assert.throws(() => BK.matchLine(db, acc, feeLine.id, { payment_id: paid.id }), /more than what is left/);
  const m = BK.matchLine(db, acc, powerLine.id, { payment_id: paid.id });
  assert.throws(() => BK.matchLine(db, acc, feeLine.id, { payment_id: paid.id }), /already matched/);
  // undoing keeps the payment; matching again works
  assert.throws(() => BK.undoMatch(db, acc, m.id, {}), /Reason is required/);
  BK.undoMatch(db, acc, m.id, { reason: 'Wrong line' });
  assert.equal(RC.getOccurrence(db, acc, powerOcc.id).status, 'PAID');
  assert.equal(BK.getLine(db, acc, powerLine.id, {}).status, 'UNMATCHED');
  BK.matchLine(db, acc, powerLine.id, { payment_id: paid.id });

  // the month cannot be closed while a debit is still open; bank charges are set aside with a reason
  assert.throws(() => BK.closeMonth(db, acc, { account_id: account.id, month: M }), /Only the CFO/);
  assert.throws(() => BK.closeMonth(db, cfo, { account_id: account.id, month: M }), /still to match or set aside/);
  assert.throws(() => BK.setAside(db, acc, feeLine.id, {}), /Reason is required/);
  BK.setAside(db, acc, feeLine.id, { reason: 'Bank charges' });
  assert.equal(BK.getLine(db, acc, feeLine.id, {}).status, 'ASIDE');
  let rec = BK.reconciliation(db, acc, { account_id: account.id, month: M });
  assert.deepEqual([rec.figures.debit_h, rec.figures.matched_h, rec.figures.aside_h, rec.figures.open_count], [1490050, 1487550, 2500, 0]);
  assert.equal(rec.can_close, false);
  // the POS settlement that came in is in nobody's books yet: the month waits for it too (audit MO-2)
  assert.deepEqual([rec.figures.open_in_count, rec.figures.open_in_h], [1, 500000]);
  assert.equal(BK.reconciliation(db, cfo, { account_id: account.id, month: M }).can_close, false);
  assert.throws(() => BK.closeMonth(db, cfo, { account_id: account.id, month: M }), /money-in line\(s\) of this month are not in the books yet/);
  const GLX = require('../src/ledger');
  GLX.bookLine(db, acc, inLine.id, { kind: 'ACCOUNT', account_id: GLX.accountFor(db, 'CASH_TRANSIT') });
  assert.equal(BK.reconciliation(db, cfo, { account_id: account.id, month: M }).can_close, true);
  assert.throws(() => BK.closeMonth(db, cfo, { account_id: account.id, month: D.slice(0, 7) }), /only after it has ended/);
  BK.closeMonth(db, cfo, { account_id: account.id, month: M });

  // a closed month is locked: no matching, no voiding, no importing into it, no reversing a matched payment
  assert.throws(() => BK.setAside(db, acc, feeLine.id, { restore: true }), /month of the bank statement is closed/);
  assert.throws(() => BK.voidLine(db, cfo, feeLine.id, { reason: 'x' }), /closed/);
  assert.throws(() => BK.addLine(db, acc, { account_id: account.id, txn_date: day(20), amount: '10', description: 'Late' }), /closed/);
  assert.equal(BK.importStatement(db, acc, { ...body, rows: [{ row_number: 2, date: day(21), description: 'Late', debit: '10' }] }).rows[0].errors[0], 'This month of the bank statement is closed');
  assert.throws(() => RC.reversePayment(db, cfo, paid.id, { reason: 'Wrong' }), /month that is closed/);
  assert.throws(() => BK.reopenMonth(db, cfo, { account_id: account.id, month: M }), /Reason is required/);
  BK.reopenMonth(db, cfo, { account_id: account.id, month: M, reason: 'One line was missed' });

  // reversing a matched payment frees the bank line again
  RC.reversePayment(db, cfo, paid.id, { reason: 'Paid from another account' });
  assert.equal(BK.getLine(db, acc, powerLine.id, {}).status, 'UNMATCHED');
  rec = BK.reconciliation(db, acc, { account_id: account.id, month: M });
  assert.equal(rec.figures.open_count, 1); assert.equal(rec.open[0].code, powerLine.code);

  // a payment recorded but never seen at the bank shows up on the reconciliation
  const p2 = RC.recordPayment(db, acc, powerOcc.id, { amount: '1000', paid_date: day(15), reference: 'XX-9' });
  rec = BK.reconciliation(db, acc, { account_id: account.id, month: M });
  assert.equal(rec.not_at_bank.length, 1); assert.equal(rec.not_at_bank[0].payment_id, p2.id);

  // typed lines: duplicates are stopped, only the CFO may keep one; voiding needs the CFO and no matches
  let dup;
  try { BK.addLine(db, acc, { account_id: account.id, txn_date: day(12), amount: '25', description: 'bank  CHARGES' }); } catch (e) { dup = e; }
  assert.equal(dup.status, 409); assert.equal(dup.data.duplicate, true);
  const typed = BK.addLine(db, acc, { account_id: account.id, txn_date: day(16), amount: '1000', description: 'SADAD electricity part', reference: 'XX-9' });
  assert.throws(() => BK.voidLine(db, acc, typed.id, { reason: 'Typed twice' }), /Only the CFO/);
  BK.matchLine(db, acc, typed.id, { payment_id: p2.id });
  assert.throws(() => BK.voidLine(db, cfo, typed.id, { reason: 'Typed twice' }), /Undo the matches/);
  assert.throws(() => db.prepare('DELETE FROM bank_lines WHERE id=?').run(typed.id), /never deleted/);
  assert.equal(BK.toMatchCount(db), 1);

  // amounts and dates the way banks write them
  assert.deepEqual(BK.parseAmount('(1,234.50)'), { h: 123450, negative: true });
  assert.deepEqual(BK.parseAmount('1.234,50'), { h: 123450, negative: false });
  assert.equal(BK.parseAmount('1.2345').error, 'decimals');
  assert.equal(BK.parseDate('01-Feb-2026'), '2026-02-01'); assert.equal(BK.parseDate('03/04/2026', 'MDY'), '2026-03-04'); assert.equal(BK.parseDate('31/02/2026'), null);
  assert.equal(BK.guessOrder(['01/25/2026', '02/03/2026']), 'MDY');
});

test('Recurring payments stage 4 — cost center split, dashboard and reports that reconcile, reminders, alerts', () => {
  const RC = require('../src/recurring'), AL = require('../src/allocation'), PR = require('../src/payreports');
  const { db, acc, cfo, user } = setup();
  const admin = user('admin');
  RC.importCostCenters(db, admin, { file_name: 'cc.xlsx', confirm: true, rows: ['A', 'B', 'C', 'D', 'E'].map((c, i) => ({ row_number: i + 2, code: `00${i + 1}`, name: `Center ${c}` })) });
  const cc = Object.fromEntries(RC.listCostCenters(db, acc, {}).cost_centers.map((c) => [c.name.slice(-1), c.id]));
  const cats = RC.listCategories(db, acc).categories, util = cats.find((c) => c.name_en === 'Utilities').id, other = cats.find((c) => c.name_en !== 'Utilities').id;
  const M0 = D.slice(0, 7), start = RC.addMonths(`${M0}-01`, -4);
  const power = RC.createRecurring(db, cfo, { name: 'Electricity', category_id: util, payment_type: 'VARIABLE', frequency: 'MONTHLY', start_date: start, backfill: true, beneficiary: 'Saudi Electricity', expected_amount: '20000', payment_method: 'SADAD' });
  const rent = RC.createRecurring(db, cfo, { name: 'Rent', category_id: other, payment_type: 'FIXED', frequency: 'MONTHLY', start_date: start, backfill: true, beneficiary: 'Al Noor', expected_amount: '9000', cost_center_id: cc.E, payment_method: 'BANK_TRANSFER' });
  const occs = (rid) => RC.getRecurring(db, acc, rid).occurrences.filter((o) => o.due_date <= `${M0}-01`).reverse();
  const P = occs(power.id), R = occs(rent.id);
  const alloc = (o) => AL.ofOccurrence(db, RC.getOccurrence(db, acc, o.id));

  // one cost center: the whole expense; none: everything is "not allocated"
  assert.equal(alloc(R[0]).source, 'SINGLE'); assert.equal(alloc(R[0]).rows[0].amount_h, 900000);
  assert.equal(alloc(P[0]).source, 'NONE'); assert.equal(alloc(P[0]).unallocated_h, 2000000);

  // split across four by percentage: 20 / 15 / 40 / 25 of 20,000
  RC.saveInvoice(db, acc, P[0].id, { amount: '20000', invoice_no: 'E-1', invoice_date: P[0].due_date });
  const four = [['A', '20'], ['B', '15'], ['C', '40'], ['D', '25']].map(([k, p]) => ({ cost_center_id: cc[k], percent: p }));
  assert.throws(() => AL.setOccurrence(db, admin, P[0].id, { mode: 'PERCENT', rows: four }), /Accounts access/);
  assert.throws(() => AL.setOccurrence(db, acc, P[0].id, { mode: 'PERCENT', rows: four.slice(0, 3) }), /add up to 75% — they must add up to exactly 100%/);
  assert.throws(() => AL.setOccurrence(db, acc, P[0].id, { mode: 'PERCENT', rows: [...four, four[0]] }), /listed twice/);
  AL.setOccurrence(db, acc, P[0].id, { mode: 'PERCENT', rows: four });
  let a = alloc(P[0]);
  assert.deepEqual(a.rows.map((r) => r.amount_h), [400000, 300000, 800000, 500000]); assert.equal(a.unallocated_h, 0); assert.equal(a.source, 'OWN');
  // by amount: never more, never less than the invoice
  const amt = (list) => list.map(([k, v]) => ({ cost_center_id: cc[k], amount: v }));
  assert.throws(() => AL.setOccurrence(db, acc, P[0].id, { mode: 'AMOUNT', rows: amt([['A', '12000'], ['B', '9000']]) }), /SAR 1,000.00 too much/);
  assert.throws(() => AL.setOccurrence(db, acc, P[0].id, { mode: 'AMOUNT', rows: amt([['A', '12000'], ['B', '7000']]) }), /SAR 1,000.00 is not allocated yet/);
  assert.throws(() => AL.setOccurrence(db, acc, P[1].id, { mode: 'AMOUNT', rows: amt([['A', '20000']]) }), /Record the invoice first/);
  AL.setOccurrence(db, acc, P[0].id, { mode: 'AMOUNT', rows: amt([['A', '12000'], ['B', '8000']]) });
  // the invoice goes down afterwards: the split no longer fits and says so — reports still add up to the real amount
  RC.saveInvoice(db, acc, P[0].id, { amount: '18000', invoice_no: 'E-1', invoice_date: P[0].due_date });
  a = alloc(P[0]);
  assert.equal(a.problem, true); assert.equal(a.unallocated_h, -200000);
  const keep = AL.setOccurrence(db, acc, P[0].id, { mode: 'PERCENT', rows: four, save_as_template: true });
  // the period's own split is saved now; keeping it for the coming periods changes the recurring payment, so the CFO approves it
  assert.equal(alloc(P[0]).source, 'OWN'); assert.equal(AL.templateOf(db, power.id).length, 0); assert.ok(keep.template_request_id);
  RC.decideChange(db, cfo, keep.template_request_id, { decision: 'APPROVE' });
  // the standing split now applies to periods without their own; a period can go back to it
  assert.equal(alloc(P[1]).source, 'TEMPLATE'); assert.equal(AL.templateOf(db, power.id).length, 4);
  AL.resetOccurrence(db, acc, P[0].id);
  assert.equal(alloc(P[0]).source, 'TEMPLATE'); assert.deepEqual(alloc(P[0]).rows.map((r) => r.amount_h), [360000, 270000, 720000, 450000]);
  assert.equal(alloc(P[1]).previous, null);
  AL.setOccurrence(db, acc, P[0].id, { mode: 'PERCENT', rows: four });
  assert.equal(alloc(P[1]).previous.rows.length, 4);
  // odd halalas are never lost: 100.01 in three thirds
  assert.deepEqual(AL.distribute(10001, [1, 1, 1]), [3334, 3334, 3333]);

  // part payment, then the rest: paid is shared between the centers in the same proportions, never counted twice
  RC.recordPayment(db, acc, P[0].id, { amount: '10000', paid_date: D, reference: 'P-1' });
  a = alloc(P[0]);
  assert.deepEqual(a.rows.map((r) => r.paid_h), [200000, 150000, 400000, 250000]);
  RC.recordPayment(db, acc, P[0].id, { amount: '8000', paid_date: D, reference: 'P-2' });
  assert.equal(RC.getOccurrence(db, acc, P[0].id).status, 'PAID');
  RC.recordPayment(db, acc, R[0].id, { amount: '9000', paid_date: D, reference: 'R-1' });

  // dashboard: every breakdown adds up to the same totals, and those equal the records
  const wide = { from: start, to: S.addDays(D, 400) };
  const d = PR.dashboard(db, cfo, wide), sum = (list, k) => list.reduce((x, r) => x + r[k], 0);
  const raw = db.prepare('SELECT COALESCE(SUM(amount_h),0) n FROM occurrence_payments WHERE reversed_at IS NULL').get().n;
  assert.equal(raw, 2700000);
  for (const k of ['by_category', 'by_cost_center', 'by_payee', 'by_type', 'by_month']) { assert.equal(sum(d[k], 'expense_h'), d.range.expense_h, k); assert.equal(sum(d[k], 'paid_h'), raw, k); }
  assert.equal(d.range.paid_h, raw);
  const live = RC.listOccurrences(db, acc, { view: 'ALL' }).rows.filter((o) => !o.cancelled);
  assert.equal(d.range.expense_h, live.reduce((x, o) => x + o.payable_h, 0));
  assert.equal(d.overview.outstanding_h, live.reduce((x, o) => x + o.outstanding_h, 0));
  assert.equal(d.overview.commitments.monthly_h, 2900000);
  // filtered by one cost center: only its share
  const dA = PR.dashboard(db, cfo, { ...wide, cost_center_id: cc.A });
  assert.equal(dA.range.paid_h, 360000); assert.equal(dA.overview.commitments.monthly_h, 400000);
  assert.equal(PR.dashboard(db, cfo, { ...wide, cost_center_id: cc.E }).range.paid_h, 900000);
  const parts = ['A', 'B', 'C', 'D', 'E'].reduce((x, k) => x + PR.dashboard(db, cfo, { ...wide, cost_center_id: cc[k] }).range.expense_h, 0) + PR.dashboard(db, cfo, { ...wide, cost_center_id: 'none' }).range.expense_h;
  assert.equal(parts, d.range.expense_h);
  assert.equal(PR.dashboard(db, cfo, { ...wide, category_id: util }).range.paid_h, 1800000);
  assert.throws(() => PR.dashboard(db, user('warehouse'), {}), /do not have access/);

  // weekly report: Saturday to Friday unless changed; what is due and what was settled in that week
  assert.deepEqual(PR.weekRange('2026-12-08', 6), { from: '2026-12-05', to: '2026-12-11' });
  assert.deepEqual(PR.weekRange('2026-12-08', 0), { from: '2026-12-06', to: '2026-12-12' });
  const w = PR.weekly(db, acc, { date: D });
  assert.equal(w.totals.paid_h, raw); assert.equal(w.settled.length, 3);
  assert.equal(sum(w.by_cost_center, 'paid_h'), raw);
  assert.throws(() => RC.setHorizon(db, acc, { week_start: 0 }), /Only the administrator/);
  RC.setHorizon(db, admin, { week_start: 0 });
  assert.equal(PR.weekly(db, acc, { date: D }).week_start, 0);
  // monthly report and month-on-month
  const mo = PR.monthly(db, acc, { month: M0 }), pm = PR.monthly(db, acc, { month: mo.previous_month });
  assert.equal(mo.previous.expense_h, pm.totals.expense_h);
  assert.equal(sum(mo.by_category, 'expense_h'), mo.totals.expense_h); assert.equal(sum(mo.by_category, 'b_expense_h'), mo.previous.expense_h);
  assert.equal(sum(mo.payees, 'paid_h'), mo.totals.paid_h);
  const cmp = PR.compare(db, acc, { a_from: `${M0}-01`, a_to: S.addDays(RC.addMonths(`${M0}-01`, 1), -1), b_from: `${mo.previous_month}-01`, b_to: S.addDays(`${M0}-01`, -1), group: 'cc', cc_ids: `${cc.A},${cc.E}` });
  assert.equal(cmp.rows.length, 2); assert.equal(cmp.a.expense_h, mo.totals.expense_h);

  // overdue: an unpaid past period is overdue by the right number of days and appears in the alerts as a fact
  const late = R[1], al = PR.alerts(db, acc);
  const ns = al.alerts.find((x) => x.kind === 'NOT_SETTLED' && x.occurrence_id === late.id);
  assert.equal(ns.days, Math.round((Date.parse(D) - Date.parse(late.due_date)) / 86400000)); assert.equal(ns.certainty, 'FACT'); assert.equal(ns.diff_h, 900000);
  assert.ok(al.alerts.some((x) => x.kind === 'MISSING_INVOICE' && x.occurrence_id === P[1].id));
  // an invoice well above this payment's own history is "possible", never a fact
  RC.saveInvoice(db, acc, P[1].id, { amount: '18000', invoice_no: 'E-2', invoice_date: P[1].due_date });
  RC.saveInvoice(db, acc, P[2].id, { amount: '30000', invoice_no: 'E-3', invoice_date: P[2].due_date });
  const jump = PR.alerts(db, acc).alerts.find((x) => x.kind === 'ABOVE_AVERAGE' && x.occurrence_id === P[2].id);
  assert.equal(jump.certainty, 'POSSIBLE'); assert.equal(jump.compare_h, 1800000); assert.equal(jump.pct, 67);

  // reminders: shown until read, per person; switching a reminder off removes it
  let rm = PR.reminders(db, acc);
  const mine = rm.items.find((i) => i.id === late.id);
  assert.equal(mine.stage, 'overdue'); assert.equal(mine.read, false);
  PR.markReminders(db, acc, { occurrence_id: late.id, stage: 'overdue' });
  assert.equal(PR.reminders(db, acc).items.find((i) => i.id === late.id).read, true);
  assert.equal(PR.reminders(db, cfo).items.find((i) => i.id === late.id).read, false);
  PR.markReminders(db, cfo, { all: true }); assert.equal(PR.unreadReminders(db, cfo), 0);
  RC.setHorizon(db, admin, { reminders: { d7: true, d3: false, d1: false, d0: false, overdue: false } });
  rm = PR.reminders(db, acc);
  assert.ok(!rm.items.some((i) => i.stage === 'overdue')); assert.ok(rm.items.every((i) => i.stage === 'd7'));
  // calendar: every due period of the month, paid ones included
  const cal = PR.calendar(db, admin, { month: M0 });
  assert.ok(cal.rows.length >= 2); assert.ok(cal.rows.every((r) => r.due_date.startsWith(M0)));
});

test('Staff stage 1 — list for the administrator only, import that never removes anyone, leavers kept, history', () => {
  const ST = require('../src/staff');
  const { db, acc, cfo, user } = setup();
  const admin = user('admin');
  for (const u of [acc, cfo, user('warehouse'), user('jish')]) {
    assert.throws(() => ST.listStaff(db, u, {}), /Only the administrator/);
    assert.throws(() => ST.importStaff(db, u, { file_name: 'x.json', rows: [{ staff_no: 'T-1', name: 'x' }] }), /Only the administrator/);
  }
  assert.equal(ST.listStaff(db, admin, {}).summary.total, 0);
  const br = db.prepare('SELECT id, branch_name FROM branches ORDER BY id').all(), b0 = br[0], b1 = br[1];
  // TEST DATA — not real people
  const rows = [
    { staff_no: 'TS-001', name: 'TEST Person One', job_title: 'Cashier', department: 'POS Operations', location: b0.branch_name.toUpperCase() },
    { staff_no: 'TS-002', name: 'TEST Person Two', job_title: 'Cashier', department: 'POS Operations', location: 'Branch Spelled Differently' },
    { staff_no: 'TS-003', name: 'TEST Person Three', job_title: 'Call Center Agent', department: 'Call Center', location: 'Call Center' },
    { staff_no: 'TS-003', name: 'TEST Duplicate', location: 'Call Center' },
    { staff_no: '', name: 'TEST No Number' },
    { staff_no: 'TS-004', name: '' },
    { staff_no: 'TS 005!', name: 'TEST Bad Number' },
    { staff_no: 'TS-006', name: 'TEST Person Six' },
  ];
  const pv = ST.importStaff(db, admin, { file_name: 'TEST staff.json', rows });
  assert.equal(pv.saved, false); assert.equal(ST.listStaff(db, admin, {}).summary.total, 0); // a preview saves nothing
  assert.deepEqual([pv.summary.created, pv.summary.rejected], [4, 4]);
  assert.deepEqual(pv.unknown_places.map((u) => u.name).sort(), ['Branch Spelled Differently', 'Call Center']);
  assert.throws(() => ST.importStaff(db, admin, { file_name: 'TEST staff.json', rows, confirm: true }), /Choose where each workplace belongs/);
  const places = Object.fromEntries(pv.unknown_places.map((u) => [u.key, u.name === 'Call Center' ? 0 : b1.id]));
  const done = ST.importStaff(db, admin, { file_name: 'TEST staff.json', rows, places, confirm: true });
  assert.equal(done.saved, true);
  let l = ST.listStaff(db, admin, { status: 'all' });
  assert.equal(l.summary.total, 4);
  const by = (no) => ST.listStaff(db, admin, { status: 'all', search: no }).staff[0];
  assert.equal(by('TS-001').branch_id, b0.id); assert.equal(by('TS-002').branch_id, b1.id);
  assert.equal(by('TS-003').branch_id, null); assert.equal(by('TS-003').place, 'Call Center');
  assert.equal(by('TS-006').place, null); assert.equal(by('TS-006').job_title, null); // nothing invented
  // the choices are remembered: the same file again asks nothing and changes nothing
  const again = ST.importStaff(db, admin, { file_name: 'TEST staff.json', rows });
  assert.equal(again.unknown_places.length, 0); assert.deepEqual([again.summary.created, again.summary.updated, again.summary.unchanged], [0, 0, 4]);
  // someone leaves: kept, and a later file neither brings them back nor removes anybody
  const two = by('TS-002');
  assert.throws(() => ST.markLeft(db, admin, two.id, { left_on: S.addDays(D, 400) }), /future/);
  ST.markLeft(db, admin, two.id, { left_on: D, reason: 'TEST resigned' });
  assert.throws(() => ST.markLeft(db, admin, two.id, { left_on: D }), /already marked as left/);
  assert.equal(ST.listStaff(db, admin, {}).staff.length, 3); assert.equal(ST.listStaff(db, admin, { status: 'left' }).staff.length, 1);
  const next = ST.importStaff(db, admin, { file_name: 'TEST staff 2.json', confirm: true, rows: [
    { staff_no: 'ts-001', name: 'TEST Person One', job_title: 'Supervisor', department: 'POS Operations', location: b0.branch_name },
    { staff_no: 'TS-002', name: 'TEST Person Two', job_title: '', department: '', location: '' },
    { staff_no: 'TS-007', name: 'TEST Person Seven', location: 'Call Center' }] });
  assert.deepEqual([next.summary.created, next.summary.updated, next.summary.unchanged, next.summary.not_in_file], [1, 1, 1, 2]);
  assert.equal(by('TS-001').job_title, 'Supervisor');
  assert.equal(by('TS-002').status, 'LEFT'); assert.equal(by('TS-002').job_title, 'Cashier'); // empty cells never wipe a record
  assert.equal(ST.listStaff(db, admin, { status: 'all' }).summary.total, 5);
  // by hand
  const made = ST.createStaff(db, admin, { staff_no: 'TS-100', name: 'TEST By Hand', workplace: 'Head Office' });
  assert.throws(() => ST.createStaff(db, admin, { staff_no: 'ts-100', name: 'TEST Same Number' }), /already used/);
  assert.throws(() => ST.createStaff(db, admin, { staff_no: 'TS-101', name: 'x', branch_id: 99999 }), /Invalid branch/);
  ST.updateStaff(db, admin, made.id, { staff_no: 'TS-100', name: 'TEST By Hand', branch_id: b0.id, workplace: 'Head Office', job_title: 'Accountant' });
  const d = ST.getStaff(db, admin, made.id);
  assert.equal(d.branch_id, b0.id); assert.equal(d.workplace, null); assert.equal(d.place, b0.branch_name);
  assert.deepEqual(d.history[0].details.changes.map((c) => c.field).sort(), ['Branch', 'Job', 'Workplace']);
  assert.equal(ST.updateStaff(db, admin, made.id, { staff_no: 'TS-100', name: 'TEST By Hand', branch_id: b0.id, job_title: 'Accountant' }).changed, false);
  ST.returnStaff(db, admin, two.id, { reason: 'TEST came back' });
  assert.equal(by('TS-002').status, 'ACTIVE'); assert.equal(ST.getStaff(db, admin, two.id).history.length, 3);
  // there is no way to delete a person, and nobody but the administrator sees staff entries in the change log
  assert.equal(Object.keys(ST).some((k) => /delete|remove/i.test(k)), false);
  assert.throws(() => db.prepare("INSERT INTO staff (staff_no, name, branch_id, workplace, created_at, updated_at) VALUES ('X','x',?,'y','t','t')").run(b0.id), /CHECK/);
  const log = F.listAudit(db, acc, {});
  assert.ok(!log.entries.some((e) => /^staff/.test(e.entity))); assert.ok(!log.actions.some((a) => /^STAFF/.test(a)));
  assert.ok(!db.prepare("SELECT summary FROM audit_log WHERE entity LIKE 'staff%'").all().some((a) => /TEST Person|TEST By Hand/.test(a.summary))); // numbers only, no names
});

test('Staff stage 2 — scheduling facts, workplaces, rules, open questions, facts check and the facts import', () => {
  const ST = require('../src/staff'), SF = require('../src/stafffacts');
  const { db, acc, user } = setup();
  const admin = user('admin');
  const br = db.prepare('SELECT id, branch_name FROM branches ORDER BY id').all(), [b0, b1, b2] = br;
  for (const fn of [() => SF.factsCheck(db, acc), () => SF.getRules(db, acc), () => SF.listPlaces(db, acc), () => SF.importFacts(db, acc, { people: [] }), () => SF.saveRules(db, acc, {})]) assert.throws(fn, /Only the administrator/);
  // TEST DATA — not real people
  ST.importStaff(db, admin, { file_name: 'TEST.json', confirm: true, places: { callcenter: 0 }, rows: [
    { staff_no: 'TC-1', name: 'TEST Cashier One', job_title: 'Cashier', location: b0.branch_name }, { staff_no: 'TC-2', name: 'TEST Cashier Two', job_title: 'Cashier', location: b1.branch_name },
    { staff_no: 'TS-1', name: 'TEST Support One', job_title: 'Support Services', location: b0.branch_name }, { staff_no: 'TA-1', name: 'TEST Agent One', job_title: 'Call Center Agent', location: 'Call Center' }] });
  const sid = (no) => db.prepare('SELECT id FROM staff WHERE staff_no=?').get(no).id;
  // nothing recorded is nothing guessed
  let f = SF.getFacts(db, admin, sid('TC-1')).facts;
  assert.equal(f.recorded, false); assert.deepEqual([f.scheduling, f.day_off, f.daily_hours, f.roles, f.pref], [null, null, null, [], []]);
  // by hand
  assert.throws(() => SF.saveFacts(db, admin, sid('TC-1'), { roles: ['PILOT'] }), /Invalid jobs/);
  assert.throws(() => SF.saveFacts(db, admin, sid('TC-1'), { day_off: 'Someday' }), /Invalid day off/);
  assert.throws(() => SF.saveFacts(db, admin, sid('TC-1'), { daily_hours: '30' }), /between 1 and 24/);
  assert.throws(() => SF.saveFacts(db, admin, sid('TC-1'), { pref: ['b999999'] }), /Invalid branch/);
  assert.throws(() => SF.saveFacts(db, admin, sid('TC-1'), { pref: [1, 2, 3, 4, 5, 6].map(() => `b${b0.id}`) }), /at most 5/);
  SF.saveFacts(db, admin, sid('TC-1'), { scheduling: 'SCHEDULED', roles: ['CASHIER'], shifts: ['EVENING', 'DAY'], daily_hours: '8', day_off: 'Fri', relief: 'YES', pref: [`b${b1.id}`, `b${b0.id}`, `b${b1.id}`], cover: [`b${b2.id}`, 'w:Call Center'], checked: true });
  f = ST.getStaff(db, admin, sid('TC-1')).facts;
  assert.deepEqual(f.shifts, ['DAY', 'EVENING']); assert.deepEqual(f.pref.map((p) => p.label), [b1.branch_name, b0.branch_name]); assert.deepEqual(f.cover.map((p) => p.label), [b2.branch_name, 'Call Center']);
  assert.equal(f.checked, 1); assert.ok(f.checked_at);
  assert.equal(SF.saveFacts(db, admin, sid('TC-1'), { scheduling: 'SCHEDULED', roles: ['CASHIER'], shifts: ['DAY', 'EVENING'], daily_hours: 8, day_off: 'Fri', relief: 'YES', pref: [`b${b1.id}`, `b${b0.id}`], cover: [`b${b2.id}`, 'w:Call Center'], checked: true }).changed, false);
  assert.ok(ST.getStaff(db, admin, sid('TC-1')).history[0].details.changes.some((c) => c.field === 'Preferred branches'));
  // workplaces
  assert.throws(() => SF.savePlace(db, admin, `b${b0.id}`, { day_start: '12:00' }), /both a start and an end/);
  assert.throws(() => SF.savePlace(db, admin, `b${b0.id}`, { hours: { Sun: { open: '12:00' } } }), /both an opening and a closing/);
  assert.throws(() => SF.savePlace(db, admin, `b${b0.id}`, { needs: { cashier_day: 99 } }), /0 to 40/);
  SF.savePlace(db, admin, `b${b1.id}`, { shift_pattern: 'EVENING', ss_rank: 1, hours: { Sun: { open: '12:00', close: '01:00' }, Mon: { closed: true } }, needs: { cashier_eve: 1, cashier_day: 0 }, busy: { Thu: 1 } });
  SF.savePlace(db, admin, 'w:Call Center', { needs: { agent_day: 2 } });
  const pl = SF.listPlaces(db, admin).places;
  assert.deepEqual(pl.find((p) => p.label === b1.branch_name).needs, { cashier_day: 0, cashier_eve: 1 }); assert.equal(pl.find((p) => p.label === 'Call Center').branch, false);
  // rules and open questions
  SF.saveRules(db, admin, { off_per_week: 1, no_off_days: ['Fri', 'Thu'], day_before_off: 'NO', kw_cashier: 'NEED_SS', day_start: '12:00', day_end: '17:00', cover_order: 'TEST order' });
  assert.deepEqual(SF.getRules(db, admin).rules.no_off_days, ['Thu', 'Fri']);
  assert.throws(() => SF.saveRules(db, admin, { off_per_week: 9 }), /0 to 7/);
  const q = SF.addItem(db, admin, { text: 'TEST question?' });
  assert.throws(() => SF.closeItem(db, admin, q.id, {}), /Decision is required/);
  SF.closeItem(db, admin, q.id, { answer: 'TEST decided' }); assert.throws(() => SF.closeItem(db, admin, q.id, { answer: 'x' }), /already answered/);
  SF.closeItem(db, admin, q.id, { reopen: true }); assert.equal(SF.getRules(db, admin).items[0].status, 'OPEN');
  // facts check only points
  SF.saveFacts(db, admin, sid('TC-2'), { scheduling: 'SCHEDULED', roles: ['CASHIER'], shifts: ['FULL'], daily_hours: 9 });
  SF.saveFacts(db, admin, sid('TS-1'), { scheduling: 'SCHEDULED', roles: ['SUPPORT'], shifts: ['EVENING'], daily_hours: 8, day_off: 'Wed' });
  let ck = SF.factsCheck(db, admin);
  const kinds = (no) => ck.items.filter((i) => i.staff_no === no).map((i) => i.kind).sort();
  assert.deepEqual(kinds('TC-1'), ['OFF_ON_BLOCKED_DAY']); assert.deepEqual(kinds('TC-2'), ['DAY_AT_EVENING_BRANCH', 'MISSING']); assert.deepEqual(kinds('TS-1'), ['SUPPORT_NO_BRANCHES']); assert.deepEqual(kinds('TA-1'), []);
  assert.deepEqual([ck.summary.active, ck.summary.recorded, ck.summary.scheduled, ck.summary.open_questions], [4, 3, 3, 1]);
  assert.equal(SF.getFacts(db, admin, sid('TC-1')).facts.day_off, 'Fri'); // unchanged by the check
  // import from the facts sheet: preview first, only what the file says, nothing else touched
  const body = { file_name: 'TEST facts', people: [
    { staff_no: 'tc-1', data: { dayoff: 'Mon', seeded: true } },                                   // only the day off changes
    { staff_no: 'TA-1', data: { status: 'active', roles: ['Call center agent'], shifts: ['day', 'evening'], dayoff: 'rotating', home: 'Call Center', hours: 'other' } },
    { staff_no: 'TS-1', data: { status: 'left', status_date: D, status_note: 'TEST resigned' } },
    { staff_no: 'TC-2', data: { status: 'left' } },                                                // no date → not changed
    { staff_no: 'NEW-1', data: { status: 'active', roles: ['Cashier'], home: 'Somewhere Else', pref: ['Somewhere Else', b0.branch_name] } },
    { staff_no: 'GHOST', data: { dayoff: 'Sun' } }, { staff_no: 'TA-1', data: {} }, { staff_no: 'TC-1x', data: {} }],
    extras: [{ no: 'NEW-1', n: 'TEST New Person', j: 'Cashier', l: b2.branch_name, note: 'TEST added' }],
    places: [{ name: b0.branch_name.replace(/ /g, '_'), data: { ss_rank: '2', busy_Thu: '1', need_cashier_eve: 1, open_Sun: '12:00', close_Sun: '01:00' } }, { name: 'Call_Center', data: { need_agent_day: 2, busy_Mon: '7' } }],
    patterns: [{ name: b0.branch_name, two: true }, { name: b2.branch_name, two: false }], rules: { off_per_week: 1, kw_cashier: 'need_ss', min_rest: 8, other: 'TEST other' }, open_items: ['TEST question?', 'TEST second question'] };
  const pv = SF.importFacts(db, admin, body);
  assert.equal(pv.saved, false); assert.deepEqual(pv.unknown_places.map((u) => u.name), ['Somewhere Else']);
  assert.throws(() => SF.importFacts(db, admin, { ...body, confirm: true }), /Choose where each workplace belongs/);
  assert.equal(SF.getFacts(db, admin, sid('TC-1')).facts.day_off, 'Fri');
  const done = SF.importFacts(db, admin, { ...body, choices: { somewhereelse: b1.id }, confirm: true });
  assert.deepEqual([done.summary.added, done.summary.people_rejected, done.summary.questions], [1, 3, 1]);
  f = SF.getFacts(db, admin, sid('TC-1')).facts;
  assert.equal(f.day_off, 'Mon'); assert.deepEqual(f.roles, ['CASHIER']); assert.equal(f.pref.length, 2); assert.equal(f.checked, 1); // the rest is untouched
  f = SF.getFacts(db, admin, sid('TA-1')).facts; assert.deepEqual([f.scheduling, f.day_off, f.daily_hours], ['SCHEDULED', 'ROTATING', null]);
  assert.equal(db.prepare('SELECT status, left_on FROM staff WHERE id=?').get(sid('TS-1')).left_on, D);
  assert.equal(db.prepare('SELECT status FROM staff WHERE id=?').get(sid('TC-2')).status, 'ACTIVE');
  const nw = ST.getStaff(db, admin, sid('NEW-1')); assert.equal(nw.branch_id, b1.id); assert.deepEqual(nw.facts.pref.map((p) => p.branch_id), [b1.id, b0.id]); assert.equal(nw.note, 'TEST added');
  const p0 = SF.getPlace(db, admin, `b${b0.id}`); assert.deepEqual([p0.shift_pattern, p0.ss_rank, p0.busy.Thu, p0.needs.cashier_eve, p0.hours.Sun.close], ['TWO', 2, 1, 1, '01:00']);
  assert.equal(SF.getPlace(db, admin, `b${b1.id}`).shift_pattern, 'EVENING'); // not in the files → as it was
  const rl = SF.getRules(db, admin); assert.deepEqual([rl.rules.min_rest_hours, rl.rules.cover_order, rl.rules.day_start, rl.items.length], [8, 'TEST order', '12:00', 2]);
  const again = SF.importFacts(db, admin, { ...body, choices: {} });
  assert.deepEqual([again.summary.people_changed, again.summary.added, again.summary.places_changed, again.summary.rules_changed, again.summary.questions, again.unknown_places.length], [0, 0, 0, 0, 0, 0]);
  assert.throws(() => SF.importFacts(db, admin, { ...body, confirm: true }), /Nothing would change/);
  // private: nothing of this reaches the accountant's change log
  assert.ok(!F.listAudit(db, acc, {}).entries.some((e) => /^staff/.test(e.entity)));
  assert.ok(!db.prepare("SELECT summary FROM audit_log WHERE entity LIKE 'staff%'").all().some((a) => /TEST (Cashier|Support|Agent|New)/.test(a.summary)));
});

test('Staff stage 3 — schedules: loaded exactly as in the file, seen, changed one day at a time with a change log, never deleted', () => {
  const ST = require('../src/staff'), SF = require('../src/stafffacts'), SC = require('../src/schedules');
  const { db, acc, user } = setup();
  const admin = user('admin');
  const [b0, b1, b2] = db.prepare('SELECT id, branch_name FROM branches ORDER BY id').all();
  for (const fn of [() => SC.listSchedules(db, acc), () => SC.importSchedule(db, acc, { plan: {} }), () => SC.getSchedule(db, acc, 1), () => SC.saveDay(db, acc, 1, {}), () => SC.setArchived(db, acc, 1, {})]) assert.throws(fn, /Only the administrator/);
  // TEST DATA — not real people
  ST.importStaff(db, admin, { file_name: 'TEST.json', confirm: true, places: { callcenter: 0 }, rows: [
    { staff_no: 'TC-1', name: 'TEST Cashier One', job_title: 'Cashier', location: b0.branch_name }, { staff_no: 'TC-2', name: 'TEST Cashier Two', job_title: 'Cashier', location: b1.branch_name },
    { staff_no: 'TK-1', name: 'TEST Kitchen One', job_title: 'Kitchen Worker', location: b1.branch_name }, { staff_no: 'TS-1', name: 'TEST Support One', job_title: 'Support Services', location: b0.branch_name },
    { staff_no: 'TA-1', name: 'Testa Agent One', job_title: 'Call Center Agent', location: 'Call Center' }, { staff_no: 'TA-2', name: 'Testb Agent Two', job_title: 'Call Center Agent', location: 'Call Center' }, { staff_no: 'TA-3', name: 'Testb Agent Three', job_title: 'Call Center Agent', location: 'Call Center' }] });
  const sid = (no) => db.prepare('SELECT id FROM staff WHERE staff_no=?').get(no).id;
  SF.saveFacts(db, admin, sid('TC-1'), { roles: ['CASHIER'] }); SF.saveFacts(db, admin, sid('TK-1'), { roles: ['KITCHEN', 'CASHIER'] });
  const days = ['2030-01-06', '2030-01-07', '2030-01-08', '2030-01-09'], E = '17:00-01:00';
  const plan = { days, version: 7, updated: 'TEST', branches: [{ name: b0.branch_name, two: true }, { name: b1.branch_name, two: false }], changes: [{ v: 7, when: '01 Jan 2030 10:00', text: 'TEST change seven', cells: 3 }, { v: 6, when: '01 Jan 2030 09:00', text: 'TEST change six', cells: 1 }],
    jobs: { Cashier: { people: [{ no: 'TC-1', name: 'x', hours: 12, branch: 'TEST label', home: b0.branch_name, free: false }, { no: 'TC-2', name: 'x', hours: 8, branch: b1.branch_name }, { no: 'TK-1', name: 'x', hours: 8, branch: 'TEST relief' }],
        cells: { 'TC-1': { [days[0]]: [['DN', b0.branch_name, '12:00-00:00', '']], [days[1]]: [['DN', b0.branch_name, '12:00-00:00', '']], [days[2]]: [['D', b0.branch_name, '12:00-17:00', ''], ['N', b0.branch_name, E, 'TEST two shifts']], [days[3]]: [['SB', 'Standby', '', 'TEST standby']] },
          'TC-2': { [days[0]]: [['N', b1.branch_name, E, '']], [days[1]]: [['N', b1.branch_name, E, '']], [days[2]]: [['SP', b0.branch_name, E, 'TEST as support']] },
          'TK-1': { [days[2]]: [['N', b1.branch_name, E, "covers TC-2's day off"]], [days[3]]: [['DN', b0.branch_name, '12:00-00:00', '']] } } },
      'Support Services': { people: [{ no: 'TS-1', name: 'x', hours: 8, branch: 'TEST support' }], needed: [b1.branch_name, b0.branch_name], cells: { 'TS-1': { [days[0]]: [['N', b1.branch_name, E, '']], [days[1]]: [['N', b0.branch_name, E, '']] } } } } };
  // a file that does not fit is refused whole, with the reasons
  const J = (o) => JSON.parse(JSON.stringify(o));
  let bad1 = J(plan); bad1.jobs.Cashier.people[0].no = 'NOPE-1'; delete bad1.jobs.Cashier.cells['TC-1'];
  assert.ok(SC.importSchedule(db, admin, { plan: bad1 }).errors.some((e) => /NOPE-1 is not in the staff list/.test(e)));
  assert.throws(() => SC.importSchedule(db, admin, { plan: bad1, confirm: true }), /cannot be loaded yet/);
  bad1 = J(plan); bad1.jobs.Cashier.cells['TC-2'][days[0]] = [['X', b1.branch_name, E, '']]; assert.ok(SC.importSchedule(db, admin, { plan: bad1 }).errors.some((e) => /shift "X" is not understood/.test(e)));
  bad1 = J(plan); bad1.jobs.Cashier.cells['TC-2'][days[0]] = [['N', b1.branch_name, '5pm', '']]; assert.ok(SC.importSchedule(db, admin, { plan: bad1 }).errors.some((e) => /time "5pm" is not understood/.test(e)));
  bad1 = J(plan); bad1.days = [days[0], days[2]]; assert.ok(SC.importSchedule(db, admin, { plan: bad1 }).errors.some((e) => /not one after the other/.test(e)));
  bad1 = J(plan); bad1.jobs.Cashier.cells['TC-2']['2031-01-01'] = [['N', b1.branch_name, E, '']]; assert.ok(SC.importSchedule(db, admin, { plan: bad1 }).errors.some((e) => /outside the days/.test(e)));
  bad1 = J(plan); bad1.branches.push({ name: 'TEST Nowhere', two: false }); let pv = SC.importSchedule(db, admin, { plan: bad1 });
  assert.deepEqual([pv.ready, pv.unknown_places.map((u) => u.name)], [false, ['TEST Nowhere']]);
  assert.throws(() => SC.importSchedule(db, admin, { plan: { hello: 1 } }), /not a schedule/);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM schedules').get().n, 0);
  // preview, then load: what is stored is what the file says, cell for cell
  pv = SC.importSchedule(db, admin, { plan, file_name: 'TEST plan.json' });
  assert.deepEqual([pv.ready, pv.saved, pv.summary.version, pv.summary.days, pv.summary.by_kind], [true, false, 7, 4, { DN: 3, D: 1, N: 6, SB: 1, SP: 1 }]);
  const one = SC.importSchedule(db, admin, { plan, file_name: 'TEST plan.json', name: 'TEST schedule', confirm: true }).id;
  const ex = SC.internal.exportCells(db, one);
  assert.deepEqual(ex.days, days); assert.equal(ex.version, 7);
  for (const [jn, code] of [['Cashier', 'CASHIER'], ['Support Services', 'SUPPORT']]) assert.deepEqual(ex.cells[code], Object.fromEntries(Object.entries(plan.jobs[jn].cells).map(([no, d]) => [no, Object.fromEntries(Object.entries(d).map(([day, l]) => [day, l.map((g) => [g[0], g[0] === 'SB' ? '' : g[1], g[2], g[3]])]))])));
  let g = SC.getSchedule(db, admin, one);
  assert.deepEqual([g.schedule.version, g.schedule.status, g.days.length, g.people.length, g.shifts.length, g.changes], [7, 'ACTIVE', 4, 4, 12, 2]);
  assert.deepEqual(g.places.map((p) => [p.label, p.two_shifts, p.support_rank]), [[b0.branch_name, true, 2], [b1.branch_name, false, 1]]);
  assert.deepEqual(g.usual.CASHIER.N, ['17:00', '01:00']);
  // what deserves a look, straight from what is stored
  const look = (l) => l.map((x) => `${x.day.slice(8)} ${x.label}${x.shift ? ' ' + x.shift : ''}`).sort();
  assert.deepEqual(look(g.look.gaps), [`09 ${b1.branch_name} N`]);
  assert.deepEqual(look(g.look.support_open), [`06 ${b0.branch_name}`, `07 ${b1.branch_name}`, `08 ${b1.branch_name}`, `09 ${b0.branch_name}`, `09 ${b1.branch_name}`].sort());
  assert.deepEqual(look(g.look.kitchen_nights), [`08 ${b1.branch_name}`, `09 ${b0.branch_name}`].sort());
  assert.deepEqual([g.look.roles_unknown, g.look.left.length], [1, 0]);
  // the same days cannot be loaded twice while the first is in use
  assert.ok(SC.importSchedule(db, admin, { plan }).errors.some((e) => /already loaded/.test(e)));
  // change one day: version goes up, the log keeps before and after
  const tc2 = sid('TC-2');
  assert.throws(() => SC.saveDay(db, admin, one, { job: 'CASHIER', staff_id: sid('TS-1'), day: days[0], shifts: [] }), /not in this schedule/);
  assert.throws(() => SC.saveDay(db, admin, one, { job: 'CASHIER', staff_id: tc2, day: '2030-02-01', shifts: [] }), /outside the schedule/);
  assert.throws(() => SC.saveDay(db, admin, one, { job: 'CASHIER', staff_id: tc2, day: days[3], shifts: [{ kind: 'N' }] }), /Choose the branch/);
  assert.throws(() => SC.saveDay(db, admin, one, { job: 'SUPPORT', staff_id: sid('TS-1'), day: days[3], shifts: [{ kind: 'SB' }] }), /Choose the shift/);
  assert.throws(() => SC.saveDay(db, admin, one, { job: 'CASHIER', staff_id: tc2, day: days[3], shifts: [{ kind: 'N', place: `b${b1.id}`, from: '17:00' }] }), /both a start and an end/);
  assert.throws(() => SC.saveDay(db, admin, one, { job: 'CASHIER', staff_id: tc2, day: days[3], shifts: [1, 2, 3].map(() => ({ kind: 'N', place: `b${b1.id}` })) }), /At most 2/);
  let r = SC.saveDay(db, admin, one, { job: 'CASHIER', staff_id: tc2, day: days[3], shifts: [{ kind: 'N', place: `b${b1.id}`, from: '17:00', to: '01:00', note: 'TEST edit' }], reason: 'TEST reason' });
  assert.deepEqual([r.changed, r.version, r.warnings], [true, 8, []]);
  assert.equal(SC.saveDay(db, admin, one, { job: 'CASHIER', staff_id: tc2, day: days[3], shifts: [{ kind: 'N', place: `b${b1.id}`, from: '17:00', to: '01:00', note: 'TEST edit' }] }).changed, false);
  g = SC.getSchedule(db, admin, one); assert.equal(g.look.gaps.length, 0); assert.equal(g.schedule.version, 8);
  r = SC.saveDay(db, admin, one, { job: 'CASHIER', staff_id: tc2, day: days[1], shifts: [{ kind: 'D', place: `b${b1.id}` }, { kind: 'N', place: `b${b0.id}`, from: '17:00', to: '01:00' }] });
  assert.equal(r.version, 9); assert.ok(r.warnings.some((w) => /has no day shift/.test(w))); assert.ok(r.warnings.some((w) => /TC-1 is already the cashier/.test(w)));
  let log = SC.listChanges(db, admin, one).changes;
  assert.deepEqual(log.map((c) => [c.version, c.from_file]), [[9, false], [8, false], [7, true], [6, true]]);
  assert.deepEqual([log[1].details.before, log[1].details.after.map((a) => a.kind), log[1].details.reason, log[1].by_name != null, log[2].text, log[2].cells], [[], ['N'], 'TEST reason', true, 'TEST change seven', 3]);
  // putting a day back is one more change, never an erasure
  SC.saveDay(db, admin, one, { job: 'CASHIER', staff_id: tc2, day: days[1], shifts: log[0].details.before.map((b) => ({ kind: b.kind, place: b.place, from: b.from, to: b.to, note: b.note })), reason: 'Put back version 9' });
  assert.equal(SC.listChanges(db, admin, one).changes.length, 5);
  assert.deepEqual(SC.internal.exportCells(db, one).cells.CASHIER['TC-2'][days[1]], [['N', b1.branch_name, E, '']]);
  // people on the schedule
  assert.throws(() => SC.addPerson(db, admin, one, { job: 'AGENT', staff_id: sid('TA-1') }), /Choose the job/);
  assert.throws(() => SC.addPerson(db, admin, one, { job: 'CASHIER', staff_id: tc2 }), /already in the schedule/);
  SC.addPerson(db, admin, one, { job: 'SUPPORT', staff_id: tc2 });
  assert.throws(() => SC.removePerson(db, admin, one, { job: 'CASHIER', staff_id: tc2 }), /has shifts in this schedule/);
  SC.removePerson(db, admin, one, { job: 'SUPPORT', staff_id: tc2 });
  ST.markLeft(db, admin, sid('TS-1'), { left_on: D, reason: 'TEST' });
  assert.throws(() => SC.addPerson(db, admin, one, { job: 'CASHIER', staff_id: sid('TS-1') }), /marked as left/);
  g = SC.getSchedule(db, admin, one); assert.deepEqual(g.look.left.map((x) => [x.staff_no, x.day]), [['TS-1', days[0]], ['TS-1', days[1]]]);
  // settings: the branches that need support, and whose days off stay off the printed sheet
  assert.throws(() => SC.saveSettings(db, admin, one, { support: ['w:Somewhere'] }), /Choose branches only/);
  SC.saveSettings(db, admin, one, { name: 'TEST schedule renamed', support: [`b${b2.id}`], hide_off: [sid('TC-1')] });
  g = SC.getSchedule(db, admin, one);
  assert.deepEqual([g.schedule.name, g.schedule.version, g.look.support_places, g.look.support_open.length, g.people.filter((p) => p.hide_off).map((p) => p.staff_no)], ['TEST schedule renamed', g.schedule.version, 1, 4, ['TC-1']]);
  assert.equal(SC.listSchedules(db, admin, { staff: tc2 }).schedules.length, 1); assert.equal(SC.listSchedules(db, admin, { staff: sid('TA-1') }).schedules.length, 0);
  // call center: first names in the file are matched by the administrator, suggested only when one person fits
  const cc = { agents: ['Testa', 'Testb'], days, plan: { Testa: { [days[0]]: 'D', [days[1]]: 'N' }, Testb: { [days[0]]: 'N', [days[3]]: 'D' } } };
  pv = SC.importSchedule(db, admin, { plan: cc });
  assert.deepEqual([pv.ready, pv.agents.map((a) => a.suggested), pv.summary.by_kind], [false, [sid('TA-1'), null], { D: 2, N: 2 }]);
  assert.throws(() => SC.importSchedule(db, admin, { plan: cc, confirm: true }), /cannot be loaded yet/);
  assert.ok(SC.importSchedule(db, admin, { plan: cc, agents: { Testa: sid('TA-1'), Testb: sid('TA-1') } }).errors.some((e) => /chosen for two names/.test(e)));
  const two = SC.importSchedule(db, admin, { plan: cc, agents: { Testa: sid('TA-1'), Testb: sid('TA-3') }, confirm: true }).id;
  assert.deepEqual(SC.internal.exportCells(db, two).cells.AGENT, { 'TA-1': { [days[0]]: [['D', '', '', '']], [days[1]]: [['N', '', '', '']] }, 'TA-3': { [days[0]]: [['N', '', '', '']], [days[3]]: [['D', '', '', '']] } });
  assert.throws(() => SC.saveDay(db, admin, two, { job: 'AGENT', staff_id: sid('TA-1'), day: days[2], shifts: [{ kind: 'DN' }] }), /Choose the shift/);
  assert.equal(SC.saveDay(db, admin, two, { job: 'AGENT', staff_id: sid('TA-1'), day: days[2], shifts: [{ kind: 'D' }] }).version, 2);
  assert.throws(() => SC.saveSettings(db, admin, two, { support: [] }), /no support services/);
  // put away: kept whole, closed to changes, and the days are free for another file; nothing is ever deleted
  SC.setArchived(db, admin, one, { archived: true, reason: 'TEST' });
  assert.throws(() => SC.saveDay(db, admin, one, { job: 'CASHIER', staff_id: tc2, day: days[0], shifts: [] }), /put away/);
  assert.equal(SC.getSchedule(db, admin, one).shifts.length, 13);
  const three = SC.importSchedule(db, admin, { plan, confirm: true }).id;
  assert.throws(() => SC.setArchived(db, admin, one, { archived: false }), /Another schedule for these days is in use/);
  SC.setArchived(db, admin, three, { archived: true }); SC.setArchived(db, admin, one, { archived: false });
  assert.deepEqual(SC.listSchedules(db, admin).schedules.map((s) => [s.id, s.status]).sort(), [[one, 'ACTIVE'], [two, 'ACTIVE'], [three, 'ARCHIVED']]);
  assert.equal(Object.keys(SC).some((k) => /delete/i.test(k)), false);
  // private: nothing reaches the accountant's change log, and no names are written to the log at all
  assert.ok(db.prepare("SELECT COUNT(*) n FROM audit_log WHERE entity='staff_schedule'").get().n >= 8);
  assert.ok(!F.listAudit(db, acc, {}).entries.some((e) => /^staff/.test(e.entity)));
  assert.ok(!db.prepare("SELECT summary FROM audit_log WHERE entity LIKE 'staff%'").all().some((a) => /TEST (Cashier|Support|Kitchen)|Agent (One|Two|Three)/.test(a.summary)));
});

test('Messages and requests — to a person, a role or a team; passed on; done; private to the people in them', () => {
  const IB = require('../src/inbox'), N = require('../src/notify');
  const { db, acc, user } = setup();
  const admin = user('admin'), cfo = user('cfo'), wh = user('warehouse'), fac = user('factory'), safwa = user('safwa');
  // teams are set up by the administrator only
  assert.throws(() => IB.saveTeam(db, cfo, null, { name: 'TEST Procurement', members: [acc.id] }), /Only the administrator/);
  const proc = IB.saveTeam(db, admin, null, { name: 'TEST Procurement', members: [acc.id, fac.id] }).id;
  assert.throws(() => IB.saveTeam(db, admin, null, { name: 'test procurement', members: [] }), /already exists/);
  const ppl = IB.people(db, safwa);
  assert.ok(ppl.people.some((p) => p.id === wh.id && p.job === 'Warehouse manager')); assert.ok(ppl.teams.some((t) => t.name === 'TEST Procurement' && t.members.length === 2));
  // the CFO asks the warehouse manager directly
  assert.throws(() => IB.createThread(db, cfo, { kind: 'REQUEST', subject: 'x', body: 'y', to: [] }), /Choose who/);
  assert.throws(() => IB.createThread(db, cfo, { kind: 'REQUEST', subject: 'x', body: 'y', to: [{ user: cfo.id }] }), /other than yourself/);
  assert.throws(() => IB.createThread(db, cfo, { kind: 'REQUEST', subject: 'x', body: 'y', to: [{ user: wh.id }], link: 'javascript:alert(1)' }), /Invalid link/);
  const r1 = IB.createThread(db, cfo, { kind: 'REQUEST', subject: 'TEST stock count for oil', body: 'Please count the oil today', to: [{ user: wh.id }], due_date: '2030-01-01', priority: 'URGENT', link: '#/inventory' }).id;
  let t = IB.getThread(db, wh, r1);
  assert.deepEqual([t.thread.assignee_id, t.thread.status, t.thread.priority, t.posts.length, t.can.done, t.can.cancel, t.can.pass], [wh.id, 'OPEN', 'URGENT', 1, true, false, true]);
  assert.equal(N.counts(db, wh).unread_threads, 0); // opened it
  assert.equal(N.listNotifications(db, wh).notifications[0].title, 'URGENT — Request from CFO: TEST stock count for oil');
  // nobody else can read it — not even the administrator
  for (const u of [admin, safwa, acc]) assert.throws(() => IB.getThread(db, u, r1), /not found/);
  assert.equal(IB.listThreads(db, admin).threads.length, 0);
  // the warehouse manager passes it to the procurement team, with a note
  assert.throws(() => IB.forward(db, safwa, r1, { to: [{ team: proc }] }), /not found/);
  IB.forward(db, wh, r1, { to: [{ team: proc }], note: 'TEST procurement please order more' });
  t = IB.getThread(db, acc, r1);
  assert.deepEqual([t.thread.assignee_id, t.members.length, t.posts.map((p) => p.kind)], [null, 4, ['TEXT', 'FORWARD']]);
  assert.equal(t.thread.to_label, 'TEST Procurement');
  assert.equal(IB.listThreads(db, acc, { box: 'todo' }).threads.length, 1);
  assert.equal(N.counts(db, cfo).unread_threads, 1); // the CFO sees it moved
  IB.take(db, fac, r1);
  assert.throws(() => IB.take(db, acc, r1), /already on it/);
  assert.throws(() => IB.setStatus(db, acc, r1, { status: 'DONE' }), /Only the person it is with/);
  assert.throws(() => IB.setStatus(db, fac, r1, { status: 'CANCELLED' }), /Only the one who asked/);
  IB.reply(db, fac, r1, { body: 'TEST ordered' });
  IB.setStatus(db, fac, r1, { status: 'DONE', note: 'TEST arrives tomorrow' });
  assert.equal(IB.listThreads(db, cfo, { box: 'done' }).threads.length, 1);
  assert.throws(() => IB.reply(db, safwa, r1, { body: 'x' }), /not found/);
  assert.throws(() => IB.setStatus(db, acc, r1, { status: 'OPEN' }), /Only the one who asked/);
  IB.setStatus(db, cfo, r1, { status: 'OPEN' }); IB.setStatus(db, cfo, r1, { status: 'CANCELLED' });
  // a message to everyone with a role; archive, and it comes back when someone writes
  const m1 = IB.createThread(db, safwa, { subject: 'TEST hello drivers', body: 'TEST', to: [{ role: 'DRIVER' }] }).id;
  const d1 = user('driver1');
  assert.equal(IB.listThreads(db, d1).threads[0].unread, 1);
  IB.setArchived(db, d1, m1, { archived: true }); assert.equal(IB.listThreads(db, d1).threads.length, 0);
  IB.reply(db, safwa, m1, { body: 'TEST again' }); assert.equal(IB.listThreads(db, d1).threads.length, 1);
  assert.throws(() => IB.setStatus(db, safwa, m1, { status: 'DONE' }), /Only a request/);
  // the request reminder goes once a day, from 08:00 Riyadh time, to the person it is with
  const r2 = IB.createThread(db, cfo, { kind: 'REQUEST', subject: 'TEST due report', body: 'x', to: [{ user: acc.id }], due_date: '2030-03-10' }).id;
  const before = N.listNotifications(db, acc).notifications.length;
  assert.equal(N.runReminders(db, new Date('2030-03-10T04:30:00Z')).requests, 0); // 07:30 Riyadh
  assert.equal(N.runReminders(db, new Date('2030-03-10T05:00:00Z')).requests, 1);
  assert.equal(N.runReminders(db, new Date('2030-03-10T09:00:00Z')).requests, 0);
  assert.equal(N.runReminders(db, new Date('2030-03-11T06:00:00Z')).requests, 1);
  assert.equal(N.listNotifications(db, acc).notifications[0].title, 'Late request: TEST due report');
  assert.equal(N.listNotifications(db, acc).notifications.length, before + 2);
  IB.setStatus(db, acc, r2, { status: 'DONE' }); assert.equal(N.runReminders(db, new Date('2030-03-12T06:00:00Z')).requests, 0);
  // the bell
  assert.ok(N.counts(db, acc).unread_notifications > 0); N.markRead(db, acc, { all: true }); assert.equal(N.counts(db, acc).unread_notifications, 0);
  // nothing typed in a conversation goes to the system's change log
  assert.ok(!db.prepare('SELECT summary FROM audit_log').all().some((a) => /TEST (stock count|ordered|hello)/.test(a.summary)));
});

test('Calendar — private, shared with people, for everyone; repeats; answers; reminders once', () => {
  const CA = require('../src/calendar'), N = require('../src/notify'), IB = require('../src/inbox');
  const { db, acc, user } = setup();
  const admin = user('admin'), cfo = user('cfo'), wh = user('warehouse'), safwa = user('safwa');
  assert.throws(() => CA.createEvent(db, cfo, { title: 'x', starts_at: '2030-05-01 10:00' }), /when it starts/);
  assert.throws(() => CA.createEvent(db, cfo, { title: 'x', starts_at: '2030-05-01T10:00', ends_at: '2030-05-01T09:00' }), /end is before/);
  assert.throws(() => CA.createEvent(db, cfo, { title: 'x', starts_at: '2030-05-01T10:00', visibility: 'PEOPLE', share: [] }), /Choose who/);
  const priv = CA.createEvent(db, cfo, { title: 'TEST dentist', starts_at: '2030-05-01T09:00', ends_at: '2030-05-01T10:00' }).id;
  const meet = CA.createEvent(db, cfo, { title: 'TEST stock meeting', starts_at: '2030-05-01T11:00', visibility: 'PEOPLE', share: [{ user: wh.id }, { role: 'ACCOUNTANT' }], location: 'HQ', remind_minutes: 15 }).id;
  const all = CA.createEvent(db, admin, { title: 'TEST national day', all_day: true, starts_at: '2030-05-02', visibility: 'EVERYONE' }).id;
  const weekly = CA.createEvent(db, wh, { title: 'TEST weekly count', starts_at: '2030-05-03T08:00', ends_at: '2030-05-03T09:00', repeat: 'WEEKLY', repeat_until: '2030-05-31', visibility: 'EVERYONE' }).id;
  const titles = (u, q) => CA.listRange(db, u, q).items.map((i) => `${i.start} ${i.title}`);
  const may = { from: '2030-05-01', to: '2030-05-31' };
  assert.deepEqual(titles(cfo, may).slice(0, 4), ['2030-05-01T09:00 TEST dentist', '2030-05-01T11:00 TEST stock meeting', '2030-05-02T00:00 TEST national day', '2030-05-03T08:00 TEST weekly count']);
  assert.ok(!titles(wh, may).some((x) => /dentist/.test(x))); assert.ok(titles(wh, may).some((x) => /stock meeting/.test(x)));
  assert.ok(!titles(safwa, may).some((x) => /dentist|stock meeting/.test(x))); assert.ok(titles(safwa, may).some((x) => /national day/.test(x)));
  assert.equal(titles(safwa, may).filter((x) => /weekly count/.test(x)).length, 5); // 3, 10, 17, 24, 31 May
  assert.throws(() => CA.getEvent(db, safwa, priv), /not found/); assert.throws(() => CA.getEvent(db, admin, priv), /not found/);
  // someone else's calendar: only what is shared with me
  assert.deepEqual(titles(safwa, { ...may, who: String(cfo.id) }), []);
  assert.deepEqual(titles(acc, { ...may, who: String(cfo.id) }), ['2030-05-01T11:00 TEST stock meeting']);
  // invitations and answers
  assert.equal(N.listNotifications(db, wh).notifications[0].title, 'CFO invited you: TEST stock meeting');
  assert.throws(() => CA.respond(db, safwa, meet, { response: 'YES' }), /not found/);
  CA.respond(db, wh, meet, { response: 'NO' });
  assert.equal(CA.getEvent(db, cfo, meet).invites.find((i) => i.user_id === wh.id).response, 'NO');
  assert.ok(!titles(wh, { ...may, who: 'mine' }).some((x) => /stock meeting/.test(x)));
  // only the owner changes it; moving it asks again and tells the people invited
  assert.throws(() => CA.updateEvent(db, wh, meet, { title: 'x', starts_at: '2030-05-01T11:00' }), /Only the person who made it/);
  CA.updateEvent(db, cfo, meet, { title: 'TEST stock meeting', starts_at: '2030-05-01T12:00', visibility: 'PEOPLE', share: [{ user: wh.id }, { role: 'ACCOUNTANT' }], location: 'HQ', remind_minutes: 15 });
  assert.equal(CA.getEvent(db, cfo, meet).invites.find((i) => i.user_id === wh.id).response, 'INVITED');
  assert.equal(N.listNotifications(db, acc).notifications[0].title, 'Changed: TEST stock meeting');
  // the reminder: once, 15 minutes before (Riyadh 11:45 = 08:45 UTC)
  assert.equal(N.runReminders(db, new Date('2030-05-01T08:40:00Z')).events, 0);
  assert.equal(N.runReminders(db, new Date('2030-05-01T08:45:00Z')).events, 1);
  assert.equal(N.runReminders(db, new Date('2030-05-01T08:50:00Z')).events, 0);
  assert.match(N.listNotifications(db, acc).notifications[0].title, /^Reminder: TEST stock meeting at 12:00/);
  // monthly on the 31st only in months that have one
  const m31 = CA.createEvent(db, acc, { title: 'TEST month end', all_day: true, starts_at: '2030-01-31', repeat: 'MONTHLY' }).id;
  assert.deepEqual(CA.listRange(db, acc, { from: '2030-01-01', to: '2030-04-30' }).items.filter((i) => i.id === m31).map((i) => i.start.slice(0, 10)), ['2030-01-31', '2030-03-31']);
  const y = CA.createEvent(db, acc, { title: 'TEST licence renewal', all_day: true, starts_at: '2028-02-29', repeat: 'YEARLY' }).id;
  assert.deepEqual(CA.listRange(db, acc, { from: '2032-01-01', to: '2032-04-30' }).items.filter((i) => i.id === y).map((i) => i.start.slice(0, 10)), ['2032-02-29']);
  assert.equal(CA.listRange(db, acc, { from: '2029-01-01', to: '2029-04-30' }).items.filter((i) => i.id === y).length, 0);
  // requests with a due date appear for the people they concern
  IB.createThread(db, cfo, { kind: 'REQUEST', subject: 'TEST due thing', body: 'x', to: [{ user: wh.id }], due_date: '2030-05-20' });
  assert.ok(CA.listRange(db, wh, may).items.some((i) => i.request_id && i.title === 'TEST due thing'));
  assert.ok(!CA.listRange(db, safwa, may).items.some((i) => i.request_id));
  // removing tells the people invited
  assert.throws(() => CA.removeEvent(db, wh, meet), /Only the person who made it/);
  CA.removeEvent(db, cfo, meet); assert.throws(() => CA.getEvent(db, cfo, meet), /not found/);
  assert.equal(N.listNotifications(db, wh).notifications[0].title, 'Cancelled: TEST stock meeting');
  assert.throws(() => CA.listRange(db, cfo, { from: '2030-01-01', to: '2030-12-31' }), /four months/);
});

test('WhatsApp — only for people who switched it on; sent through a template; replies join the conversation; off without keys', async () => {
  const crypto = require('node:crypto');
  const IB = require('../src/inbox'), N = require('../src/notify'), WA = require('../src/whatsapp');
  const { db, acc, user } = setup();
  const admin = user('admin'), cfo = user('cfo'), wh = user('warehouse');
  const ENV = { WHATSAPP_TOKEN: 'TEST-token', WHATSAPP_PHONE_NUMBER_ID: '1234567890', WHATSAPP_APP_SECRET: 'TEST-secret', WHATSAPP_VERIFY_TOKEN: 'TEST-verify' };
  // each person's own number and choice
  assert.throws(() => N.saveMyContact(db, wh, { phone: 'abc', wa_on: true }), /digits only/);
  assert.throws(() => N.saveMyContact(db, wh, { phone: '', wa_on: true }), /Add your phone number/);
  assert.equal(N.saveMyContact(db, wh, { phone: '050 123 4567', wa_on: true }).phone, '966501234567');
  assert.equal(N.saveMyContact(db, acc, { phone: '+44 7700 900123', wa_on: true, kinds: ['REQUEST'] }).phone, '447700900123');
  N.saveMyContact(db, cfo, { phone: '0551112222', wa_on: false });
  // without the keys nothing is queued or sent, and the settings page says what is missing
  assert.throws(() => WA.getStatus(db, cfo), /Only the administrator/);
  WA.saveSettings(db, admin, { enabled: true, template: 'spicymeal_notice', lang: 'ar', digest_hour: '07:00' });
  assert.throws(() => WA.saveSettings(db, admin, { template: 'Bad Name!' }), /Template name/);
  assert.deepEqual(WA.getStatus(db, admin).keys, { token: false, phone_id: false, app_secret: false, verify_token: false });
  IB.createThread(db, cfo, { subject: 'TEST before keys', body: 'x', to: [{ user: wh.id }] });
  assert.equal(db.prepare('SELECT COUNT(*) n FROM wa_outbox').get().n, 0);
  // with the keys (in the server's environment only)
  const saved = { ...process.env }; Object.assign(process.env, ENV);
  try {
    const r1 = IB.createThread(db, cfo, { kind: 'REQUEST', subject: 'TEST count the oil', body: 'Line one\n\nLine two', to: [{ user: wh.id }, { user: acc.id }, { user: admin.id }] }).id;
    IB.reply(db, cfo, r1, { body: 'TEST and the rice' }); // joins the waiting message instead of a second one
    IB.createThread(db, cfo, { subject: 'TEST plain message', body: 'x', to: [{ user: acc.id }] }); // the accountant chose requests only
    const q = db.prepare("SELECT user_id, phone, text, status FROM wa_outbox WHERE status='QUEUED' ORDER BY id").all();
    assert.deepEqual(q.map((x) => [x.user_id, x.phone]), [[wh.id, '966501234567'], [acc.id, '447700900123']]);
    assert.match(q[0].text, /TEST count the oil.*\| .*TEST and the rice/);
    const calls = [];
    const fake = (status, j) => async (url, o) => { calls.push({ url, body: JSON.parse(o.body), auth: o.headers.Authorization }); return { ok: status < 300, status, json: async () => j }; };
    let out = await WA.processOutbox(db, { fetchImpl: fake(200, { messages: [{ id: 'wamid.TEST1' }] }) });
    assert.equal(out.sent, 2);
    assert.equal(calls[0].url, 'https://graph.facebook.com/v21.0/1234567890/messages'); assert.equal(calls[0].auth, 'Bearer TEST-token');
    assert.deepEqual([calls[0].body.type, calls[0].body.template.name, calls[0].body.template.language.code], ['template', 'spicymeal_notice', 'ar']);
    assert.ok(!/[\n\t]/.test(calls[0].body.template.components[0].parameters[0].text));
    // a refused number fails at once; a busy server is tried again later
    IB.reply(db, cfo, r1, { body: 'TEST again' });
    out = await WA.processOutbox(db, { fetchImpl: fake(400, { error: { message: 'TEST invalid number' } }) });
    assert.equal(out.failed, 2);
    IB.reply(db, cfo, r1, { body: 'TEST once more' });
    out = await WA.processOutbox(db, { fetchImpl: fake(503, {}) });
    assert.equal(db.prepare("SELECT COUNT(*) n FROM wa_outbox WHERE status='QUEUED' AND tries=1").get().n, 2);
    // Meta checks the address once
    assert.deepEqual(WA.verifyHook({ 'hub.mode': 'subscribe', 'hub.verify_token': 'TEST-verify', 'hub.challenge': '12345' }), { text: '12345' });
    assert.throws(() => WA.verifyHook({ 'hub.mode': 'subscribe', 'hub.verify_token': 'wrong', 'hub.challenge': '1' }), /Not allowed/);
    // a reply on WhatsApp — only accepted when signed with the app secret — joins the conversation it answers
    const hook = (payload, secret = 'TEST-secret') => { const raw = Buffer.from(JSON.stringify(payload)); return WA.receiveHook(db, raw, 'sha256=' + crypto.createHmac('sha256', secret).update(raw).digest('hex')); };
    const msg = (from, text, ctx) => ({ entry: [{ changes: [{ value: { messages: [{ from, type: 'text', text: { body: text }, ...(ctx ? { context: { id: ctx } } : {}) }], statuses: [{ id: 'wamid.TEST1', status: 'read' }] } }] }] });
    assert.throws(() => hook(msg('966501234567', 'TEST hacked', 'wamid.TEST1'), 'wrong-secret'), /Not allowed/);
    assert.deepEqual(hook(msg('966501234567', 'TEST counted: 12 tins', 'wamid.TEST1')), { replies: 1, unmatched: 0, statuses: 2 });
    const posts = IB.getThread(db, cfo, r1).posts;
    assert.deepEqual([posts[posts.length - 1].kind, posts[posts.length - 1].name, posts[posts.length - 1].body], ['WHATSAPP', wh.name, 'TEST counted: 12 tins']);
    // a message that answers nothing is kept as a private note; an unknown number is ignored
    assert.deepEqual(hook(msg('966501234567', 'TEST loose note')), { replies: 0, unmatched: 1, statuses: 2 });
    assert.equal(IB.listThreads(db, wh).threads[0].subject, 'Sent from WhatsApp');
    assert.equal(IB.listThreads(db, cfo).threads.filter((x) => x.subject === 'Sent from WhatsApp').length, 0);
    assert.deepEqual(hook(msg('966599999999', 'TEST stranger', 'wamid.TEST1')), { replies: 0, unmatched: 0, statuses: 2 });
    // the admin page never shows message text or full numbers
    const st = WA.getStatus(db, admin);
    assert.ok(st.ready); assert.ok(!JSON.stringify(st).includes('TEST count the oil')); assert.ok(!JSON.stringify(st).includes('966501234567'));
    assert.ok(!JSON.stringify(st).includes('TEST-token'));
    // switched off by its owner: nothing more goes to them
    N.saveMyContact(db, wh, { phone: '0501234567', wa_on: false });
    const n0 = db.prepare('SELECT COUNT(*) n FROM wa_outbox WHERE user_id=?').get(wh.id).n;
    IB.reply(db, cfo, r1, { body: 'TEST after off' });
    assert.equal(db.prepare('SELECT COUNT(*) n FROM wa_outbox WHERE user_id=?').get(wh.id).n, n0);
    // the morning summary at 07:00 Riyadh for people who asked for it
    N.saveMyContact(db, wh, { phone: '0501234567', wa_on: true });
    assert.equal(N.runReminders(db, new Date('2030-06-01T03:30:00Z')).digests, 0);
    assert.equal(N.runReminders(db, new Date('2030-06-01T04:00:00Z')).digests, 1);
    assert.equal(N.runReminders(db, new Date('2030-06-01T05:00:00Z')).digests, 0);
    assert.match(N.listNotifications(db, wh).notifications[0].body, /request\(s\) waiting for you/);
  } finally { for (const k of Object.keys(ENV)) delete process.env[k]; Object.assign(process.env, saved); }
});

test('Security audit fixes — bank details frozen on payment requests, split approvals, hidden maintenance bills, sign-in limits, sessions, cross-site requests', async () => {
  const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path');
  const A = require('../src/accounts'), P = require('../src/purchasing'), PY = require('../src/payables');
  const { backupNow } = require('../src/backup');
  const { hashToken } = require('../src/crypto');
  const { db, acc, user } = setup();
  const mgr = user('warehouse'), cfo = user('cfo'), adm = user('admin'), sup = user('maintenance'), jish = user('jish'), tech = user('tech1');
  const FF = db.prepare("SELECT id FROM items WHERE item_code='W0001'").get().id, T = S.today();
  const IBAN1 = 'SA0380000000608010167519', IBAN2 = 'SA4420000001234567891234';

  // 1. the supplier's name and bank details are copied onto the payment request; the CFO approves and pays those
  const r1 = S.supplierReceipt(db, mgr, { supplier_name: 'TEST Bank Co', invoice_no: 'B-1', date: T, lines: [{ item_id: FF, quantity: 10, unit_price: '100' }] });
  const sid = db.prepare("SELECT id FROM suppliers WHERE supplier_name='TEST Bank Co'").get().id;
  F.saveSupplier(db, acc, sid, { bank_name: 'Real Bank', iban: IBAN1 });
  let log = db.prepare("SELECT summary, details FROM audit_log WHERE action='SUPPLIER_UPDATED' AND entity_id=? ORDER BY id DESC").get(sid);
  assert.match(log.summary, /IBAN none → ending 7519/);
  assert.ok(!log.summary.includes(IBAN1), 'the summary shows only the last 4 digits');
  assert.deepEqual(JSON.parse(log.details).changes.find((c) => c.field === 'iban'), { field: 'iban', label: 'IBAN', from: null, to: IBAN1 });
  F.setInvoiceMatched(db, acc, r1.id, { matched: true });
  const pr = F.createPaymentRequest(db, acc, { supplier_id: sid, receipt_ids: [r1.id] });
  assert.deepEqual([pr.pay_supplier_name, pr.pay_bank_name, pr.pay_iban], ['TEST Bank Co', 'Real Bank', IBAN1]);
  F.approveRequest(db, cfo, pr.id);
  assert.throws(() => F.saveSupplier(db, acc, sid, { bank_name: 'Other Bank', iban: IBAN2 }),
    new RegExp(`This supplier has a payment request waiting \\(${pr.number}\\)\\. Change the bank details after it is paid or cancelled\\.`));
  assert.equal(db.prepare('SELECT iban FROM suppliers WHERE id=?').get(sid).iban, IBAN1, 'refused: nothing changed');
  assert.equal(F.saveSupplier(db, acc, sid, { phone: '0501112222', iban: IBAN1, bank_name: 'Real Bank' }).phone, '0501112222', 'other details and the same bank details can still be saved');
  db.prepare('UPDATE suppliers SET supplier_name=?, iban=? WHERE id=?').run('TEST Renamed Co', IBAN2, sid); // even if the card changed some other way
  const view = F.getPaymentRequest(db, cfo, pr.id);
  assert.deepEqual([view.supplier.supplier_name, view.supplier.bank_name, view.supplier.iban], ['TEST Bank Co', 'Real Bank', IBAN1], 'shown and paid from the copy');
  const paid = F.markPaid(db, cfo, pr.id, { payment_ref: 'TRF-1', paid_from: 'Main' });
  assert.match(paid.history[paid.history.length - 1].summary, /to Real Bank IBAN ending 7519 \(ref TRF-1\)/);
  db.prepare('UPDATE suppliers SET supplier_name=?, iban=? WHERE id=?').run('TEST Bank Co', IBAN1, sid);
  F.saveSupplier(db, acc, sid, { bank_name: 'Other Bank', iban: IBAN2 }); // allowed once paid
  log = db.prepare("SELECT summary, details FROM audit_log WHERE action='SUPPLIER_UPDATED' AND entity_id=? ORDER BY id DESC").get(sid);
  assert.equal(log.summary, 'Supplier TEST Bank Co updated: bank Real Bank → Other Bank, IBAN ending 7519 → ending 1234');
  assert.deepEqual(JSON.parse(log.details).changes.map((c) => [c.field, c.from, c.to]), [['bank_name', 'Real Bank', 'Other Bank'], ['iban', IBAN1, IBAN2]]);
  F.setCompany(db, acc, { phone: '0110000000', bank_accounts: [{ bank: 'Al Rajhi', iban: IBAN1 }] });
  log = db.prepare("SELECT summary, details FROM audit_log WHERE action='COMPANY_UPDATED' ORDER BY id DESC").get();
  assert.equal(log.summary, 'Company details updated: phone, bank accounts none → Al Rajhi IBAN ending 7519');
  assert.deepEqual(JSON.parse(log.details).changes.find((c) => c.field === 'bank_accounts').to, [{ bank: 'Al Rajhi', iban: IBAN1 }]);

  // 3. splitting a payment does not avoid the administrator's second approval (this supplier, last 7 days)
  PY.setPaymentSettings(db, adm, { owner_approval_above: '1500' });
  const parts = [1, 2].map((n) => {
    const r = S.supplierReceipt(db, mgr, { supplier_name: 'TEST Split Co', invoice_no: `S-${n}`, date: T, lines: [{ item_id: FF, quantity: 10, unit_price: '100' }] });
    F.setInvoiceMatched(db, acc, r.id, { matched: true });
    return r.id;
  });
  const split = db.prepare("SELECT id FROM suppliers WHERE supplier_name='TEST Split Co'").get().id;
  const p1 = F.createPaymentRequest(db, acc, { supplier_id: split, receipt_ids: [parts[0]], add_vat: false });
  assert.equal(F.approveRequest(db, cfo, p1.id).needs_owner, 0, 'SAR 1,000 alone is within the limit');
  F.markPaid(db, cfo, p1.id, { payment_ref: 'T1', paid_from: 'Main' });
  const p2 = F.createPaymentRequest(db, acc, { supplier_id: split, receipt_ids: [parts[1]], add_vat: false });
  const a2 = F.approveRequest(db, cfo, p2.id);
  assert.equal(a2.needs_owner, 1, 'SAR 1,000 + 1,000 this week is above SAR 1,500');
  assert.match(a2.history[a2.history.length - 1].summary, new RegExp(`together with ${p1.number} this week the supplier gets SAR 2000\\.00, above the limit of SAR 1500\\.00`));
  assert.throws(() => F.markPaid(db, cfo, p2.id, { payment_ref: 'T2', paid_from: 'Main' }), /waiting for the administrator/);

  // 7. the same for purchase orders: this supplier's orders placed today that are still on order
  const po1 = P.savePO(db, mgr, { supplier_name: 'TEST PO Co', place: true, lines: [{ item_id: FF, quantity: 45, unit_price: '100' }] });
  assert.equal(po1.status, 'APPROVED');
  const po2 = P.savePO(db, mgr, { supplier_name: 'TEST PO Co', place: true, lines: [{ item_id: FF, quantity: 45, unit_price: '100' }] });
  assert.equal(po2.status, 'PENDING_APPROVAL', 'SAR 4,500 + 4,500 today is above SAR 5,000');
  assert.match(db.prepare("SELECT summary FROM audit_log WHERE action='PO_PLACED' AND entity_id=?").get(po2.id).summary,
    new RegExp(`waiting for approval \\(together with ${po1.number} today, SAR 9,000\\.00 to this supplier is above SAR 5,000\\.00\\)`));
  P.closePO(db, mgr, po2.id, { reason: 'TEST' });
  assert.equal(P.savePO(db, mgr, { supplier_name: 'TEST PO Co', place: true, lines: [{ item_id: FF, quantity: 4, unit_price: '100' }] }).status, 'APPROVED', 'cancelled orders do not count');

  // 4. maintenance costs and contractor bills only for the supervisor, accounts, CFO and administrator
  const job = M.createJob(db, sup, { category: 'PLUMBING', title: 'TEST leak', location_type: 'BRANCH', branch_id: jish.branch_id, contractor_name: 'TEST Pipes', tech_id: tech.id });
  M.finishJob(db, sup, job.id, { work_note: 'fixed' });
  M.setJobCost(db, sup, job.id, { cost: '1850', invoice_no: 'PM-1' });
  const BILL = ['cost_h', 'invoice_no', 'matched_at', 'matched_by_name', 'request_number', 'request_status', 'request_id', 'bill_state'];
  for (const u of [jish, tech]) {
    const j = M.getJob(db, u, job.id);
    assert.deepEqual(BILL.filter((f) => f in j), [], `${u.email} does not get the bill`);
    assert.ok(!JSON.stringify(j.history).includes('1850'), `${u.email} does not see the cost in the history`);
    assert.equal(j.contractor_name, 'TEST Pipes');
    assert.deepEqual(BILL.filter((f) => M.listJobs(db, u, {}).some((x) => f in x)), []);
  }
  for (const u of [sup, acc]) assert.equal(M.getJob(db, u, job.id).cost_h, 185000);
  assert.equal(M.listJobs(db, sup, {}).find((x) => x.id === job.id).bill_state, 'TO_CHECK');

  // 6. switching a driver off also switches off their login and signs them out
  const drv = S.addDriver(db, mgr, { name: 'TEST Driver', email: 'testdrv', password: 'abcd1234' });
  const du = db.prepare("SELECT id FROM users WHERE email='testdrv'").get().id;
  db.prepare('INSERT INTO sessions (token, user_id, expires_at) VALUES (?,?,?)').run('TESTSESSION', du, '2999-01-01T00:00:00.000Z');
  S.updateDriver(db, mgr, drv.id, { active: false });
  assert.deepEqual([db.prepare('SELECT active FROM users WHERE id=?').get(du).active, db.prepare('SELECT COUNT(*) n FROM sessions WHERE user_id=?').get(du).n], [0, 0]);
  S.updateDriver(db, mgr, drv.id, { active: true });
  assert.equal(db.prepare('SELECT active FROM users WHERE id=?').get(du).active, 1);

  // 5. easy passwords are refused
  for (const pw of ['12345678', 'Password', 'password1', 'QWERTY123', '11111111', '123456789', 'iloveyou', 'admin123', 'SpicyMeal', 'spicy meal 2027', 'SPICYMEAL1', 'SpicyMeal@2026', 'aaaaaaaa'])
    assert.equal(A.weakPassword(pw, 'accounts'), 'That password is too easy to guess', pw);
  for (const pw of ['accounts', 'Accounts2027', 'accounts!!']) assert.equal(A.weakPassword(pw, 'accounts'), 'Do not use your username as your password', pw);
  assert.equal(A.weakPassword('Riyadh-2027', 'accounts'), null);

  // over HTTP: sign-in limits, sessions stored as hashes, cross-site requests, backups
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wms-sec-'));
  const file = path.join(dir, 'wms.db');
  { // an older database: a session row that still holds the token itself
    const old = openDb(file).db;
    old.prepare("DELETE FROM app_meta WHERE key='sessions.hashed'").run();
    old.prepare('INSERT INTO sessions (token, user_id, expires_at) VALUES (?,?,?)').run('ab'.repeat(32), old.prepare("SELECT id FROM users WHERE email='cfo'").get().id, '2999-01-01T00:00:00.000Z');
    old.close();
  }
  const saved = process.env.TRUST_PROXY;
  process.env.TRUST_PROXY = '1';
  const { server, db: sdb } = createServer({ dbFile: file });
  await new Promise((r) => server.listen(0, r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const send = (p, { method = 'POST', body, cookie, headers = {} } = {}) => fetch(base + p, { method, headers: { 'Content-Type': 'application/json', cookie: cookie || '', ...headers }, body: body === undefined ? undefined : JSON.stringify(body) })
    .then(async (r) => ({ status: r.status, json: await r.json().catch(() => null), cookie: (r.headers.get('set-cookie') || '').split(';')[0] }));
  const login = (email, password, ip = '10.0.0.9', first = '1.2.3.4') => send('/api/login', { body: { email, password }, headers: { 'X-Forwarded-For': `${first}, ${ip}` } });
  try {
    // 8. the upgraded session still works with its cookie, but the table holds only the hash
    assert.equal((await send('/api/me', { method: 'GET', cookie: `wms_session=${'ab'.repeat(32)}` })).status, 200, 'nobody is signed out by the upgrade');
    assert.equal(sdb.prepare('SELECT COUNT(*) n FROM sessions WHERE token=?').get('ab'.repeat(32)).n, 0);
    const a = await login('accounts', '1234');
    assert.equal(a.status, 200);
    const raw = a.cookie.split('=')[1];
    assert.equal(sdb.prepare('SELECT COUNT(*) n FROM sessions WHERE token=?').get(raw).n, 0, 'the raw token is not stored');
    assert.equal(sdb.prepare('SELECT COUNT(*) n FROM sessions WHERE token=?').get(hashToken(raw)).n, 1);
    const bk = backupNow(sdb, path.join(dir, 'bk'), { force: true, uploadsDir: null });
    const copy = new (require('node:sqlite').DatabaseSync)(bk);
    assert.equal(copy.prepare('SELECT COUNT(*) n FROM sessions').get().n, 0, 'backups hold no sessions');
    copy.close();
    assert.ok(sdb.prepare('SELECT COUNT(*) n FROM sessions').get().n >= 2, 'the live database keeps them');

    // 9. cross-site requests are refused; the app's own screens still work
    assert.equal((await send('/api/me/lang', { method: 'PUT', body: { lang: 'en' }, cookie: a.cookie, headers: { 'Content-Type': 'text/plain; x=application/json' } })).status, 415);
    assert.equal((await send('/api/me/lang', { method: 'PUT', body: { lang: 'en' }, cookie: a.cookie, headers: { 'Content-Type': 'Application/JSON; charset=utf-8' } })).status, 200);
    const host = new URL(base).host;
    const evil = await send('/api/me/lang', { method: 'PUT', body: { lang: 'en' }, cookie: a.cookie, headers: { Origin: 'https://evil.example' } });
    assert.deepEqual([evil.status, evil.json.error], [403, 'This request did not come from the SpicyMeal ERP screens. Open the system from its own address and try again.']);
    assert.equal((await send('/api/me/lang', { method: 'PUT', body: { lang: 'en' }, cookie: a.cookie, headers: { Origin: 'null' } })).status, 403);
    assert.equal((await send('/api/me/lang', { method: 'PUT', body: { lang: 'en' }, cookie: a.cookie, headers: { 'Sec-Fetch-Site': 'cross-site' } })).status, 403);
    assert.equal((await send('/api/me/lang', { method: 'PUT', body: { lang: 'en' }, cookie: a.cookie, headers: { 'Sec-Fetch-Site': 'same-site' } })).status, 403);
    assert.equal((await send('/api/me/lang', { method: 'PUT', body: { lang: 'en' }, cookie: a.cookie, headers: { Origin: `http://${host}`, 'Sec-Fetch-Site': 'same-origin' } })).status, 200);
    assert.equal((await send('/api/login', { body: { email: 'cfo', password: '1234' }, headers: { Origin: `http://${host}`, 'Sec-Fetch-Site': 'same-origin' } })).status, 200, 'sign-in from the screens');
    const hook = await send('/api/whatsapp/webhook', { body: {}, headers: { 'Content-Type': 'text/plain', Origin: 'https://graph.facebook.com', 'Sec-Fetch-Site': 'cross-site' } });
    assert.deepEqual([hook.status, hook.json.error], [403, 'Not allowed'], 'the webhook is not blocked by these checks (it checks its own signature)');

    // 10. only the warehouse manager adds drivers
    const fac = (await login('factory', '1234')).cookie, wh = (await login('warehouse', '1234')).cookie;
    assert.equal((await send('/api/drivers', { body: { name: 'TEST Fac Driver', email: 'facdrv', password: 'abcd1234' }, cookie: fac })).status, 403);
    assert.equal((await send('/api/drivers', { body: { name: 'TEST Wh Driver' }, cookie: wh })).status, 200);

    // 5. easy passwords are refused over HTTP too
    assert.equal((await send('/api/me/password', { body: { current_password: '1234', new_password: 'Password1' }, cookie: a.cookie })).json.error, 'That password is too easy to guess');
    assert.equal((await send('/api/me/password', { body: { current_password: '1234', new_password: 'accounts2027' }, cookie: a.cookie })).json.error, 'Do not use your username as your password');
    assert.equal((await send('/api/me/password', { body: { current_password: '1234', new_password: 'Riyadh-2027' }, cookie: a.cookie })).status, 200);

    // 5. sign-in limits: behind the proxy the address is the LAST X-Forwarded-For entry (the first can be made up)
    for (let i = 0; i < 10; i++) assert.equal((await login('cfo', 'wrong', '10.0.0.1', `9.9.9.${i}`)).status, 401);
    assert.equal((await login('cfo', '1234', '10.0.0.1', '9.9.9.99')).status, 429, 'a made-up first entry does not give a fresh address');
    // ...and 20 wrong passwords for one username from any addresses lock it, even with the right password
    for (let i = 0; i < 10; i++) assert.equal((await login('cfo', 'wrong', '10.0.0.2')).status, 401);
    const locked = await login('cfo', '1234', '10.0.0.3');
    assert.deepEqual([locked.status, locked.json.error], [429, 'Too many wrong passwords for this username. Try again in 15 minutes, or ask the administrator to reset your password.']);
    assert.equal((await login('accounts', 'Riyadh-2027', '10.0.0.3')).status, 200, 'other usernames are not affected');
    // a password reset by the administrator unlocks it
    const admc = (await login('admin', '1234')).cookie;
    const reset = await send(`/api/admin/users/${sdb.prepare("SELECT id FROM users WHERE email='cfo'").get().id}/reset-password`, { body: {}, cookie: admc });
    assert.equal(reset.status, 200);
    assert.equal((await login('cfo', reset.json.temp_password, '10.0.0.1')).status, 200, 'unlocked, also at the address with 10 wrong passwords');
    // the README says what happens
    const readme = fs.readFileSync(path.join(__dirname, '..', 'README.md'), 'utf8');
    assert.match(readme, /After 10 wrong passwords from the same address/);
    assert.match(readme, /After 20 wrong passwords for a username from any addresses within 15 minutes/);
  } finally {
    server.close(); sdb.close();
    if (saved === undefined) delete process.env.TRUST_PROXY; else process.env.TRUST_PROXY = saved;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('stock count between accept and dispatch: accepted goods still on the shelf are expected there', () => {
  const { db, mgr, user, item, driver } = setup();
  const FF = item('W0001');
  S.confirmStockCount(db, mgr, { date: D, reason: 'Opening', lines: [{ item_id: FF, physical_quantity: 100 }] });
  const o = S.saveBranchOrder(db, user('jish'), { date: D, submit: true, lines: [{ item_id: FF, quantity: 20 }] });
  S.acceptOrder(db, mgr, o.id, { version: o.version, lines: [{ item_id: FF, accepted_quantity: 20 }] });
  S.assignOrder(db, mgr, o.id, { driver_id: driver('Driver 1'), sequence: 1 });
  assert.equal(S.stockOf(db, FF), 80);
  assert.equal(S.inventory(db, mgr).find((i) => i.id === FF).awaiting_dispatch, 20, 'the count screen shows what is still waiting to go');
  // the shelf still holds all 100: no difference, nothing posted
  const c = S.confirmStockCount(db, mgr, { date: D, reason: 'TEST daily count', lines: [{ item_id: FF, physical_quantity: 100 }] });
  assert.deepEqual([c.results[0].system_quantity, c.results[0].awaiting_dispatch, c.results[0].variance], [100, 20, 0]);
  assert.equal(S.stockOf(db, FF), 80);
  assert.equal(S.listStockCounts(db, mgr)[0].awaiting_dispatch, 20);
  // once the van leaves, 80 are on the shelf and the ledger agrees
  S.dispatch(db, mgr, { order_ids: [o.id] });
  assert.equal(S.stockOf(db, FF), 80);
  assert.equal(S.inventory(db, mgr).find((i) => i.id === FF).awaiting_dispatch, 0);
});

test('accepting an order the branch changed while it was being reviewed is refused', () => {
  const { db, mgr, user, item } = setup();
  const A = item('W0001'), B = item('W0002'), C = item('W0003'), jish = user('jish');
  S.confirmStockCount(db, mgr, { date: D, reason: 'Opening', lines: [{ item_id: A, physical_quantity: 100 }, { item_id: B, physical_quantity: 100 }, { item_id: C, physical_quantity: 100 }] });
  const o = S.saveBranchOrder(db, jish, { date: D, submit: true, lines: [{ item_id: A, quantity: 10 }, { item_id: B, quantity: 5 }] });
  // the manager opens the order (A 10, B 5) ...
  const page = S.getOrder(db, mgr, o.id);
  const shown = page.lines.map((l) => ({ item_id: l.item_id, requested_quantity: l.requested_quantity, accepted_quantity: l.requested_quantity }));
  // ... and meanwhile the branch changes it: A 10 → 2 and 40 of C added
  S.saveBranchOrder(db, jish, { order_id: o.id, lines: [{ item_id: A, quantity: 2 }, { item_id: B, quantity: 5 }, { item_id: C, quantity: 40 }] });
  assert.throws(() => S.acceptOrder(db, mgr, o.id, { version: page.version, lines: shown }), /changed this order.*reload/);
  // an older screen that sends no version: the lines it showed are compared instead
  assert.throws(() => S.acceptOrder(db, mgr, o.id, { lines: shown }), /reload/);
  // a change of quantity only is caught too
  const page2 = S.getOrder(db, mgr, o.id);
  S.saveBranchOrder(db, jish, { order_id: o.id, lines: [{ item_id: A, quantity: 3 }, { item_id: B, quantity: 5 }, { item_id: C, quantity: 40 }] });
  assert.throws(() => S.acceptOrder(db, mgr, o.id, { version: page2.version, lines: [] }), /reload/);
  assert.throws(() => S.acceptOrder(db, mgr, o.id, { lines: page2.lines.map((l) => ({ item_id: l.item_id, requested_quantity: l.requested_quantity, accepted_quantity: l.requested_quantity })) }), /reload/);
  assert.equal(S.getOrder(db, mgr, o.id).status, 'SUBMITTED');
  assert.deepEqual([S.stockOf(db, A), S.stockOf(db, B), S.stockOf(db, C)], [100, 100, 100], 'nothing taken from stock');
  // after reloading, the order as it is now is accepted
  const fresh = S.getOrder(db, mgr, o.id);
  const r = S.acceptOrder(db, mgr, o.id, { version: fresh.version, lines: fresh.lines.map((l) => ({ item_id: l.item_id, accepted_quantity: l.requested_quantity })) });
  assert.equal(r.status, 'ACCEPTED');
  assert.deepEqual([S.stockOf(db, A), S.stockOf(db, B), S.stockOf(db, C)], [97, 95, 60]);
});

test('supplier receipt: the same invoice number from the same supplier again needs a reason', () => {
  const { db, mgr, acc, item } = setup();
  const FF = item('W0001');
  const body = { supplier_name: 'TEST Supplier', date: D, invoice_no: 'TEST-INV-555', lines: [{ item_id: FF, quantity: 50, unit_price: '10' }] };
  const r1 = S.supplierReceipt(db, mgr, body);
  // entered a second time (spaces and capitals do not matter): refused, nothing saved
  assert.throws(() => S.supplierReceipt(db, mgr, { ...body, invoice_no: ' test-inv-555 ' }), (e) => {
    assert.equal(e.status, 409);
    assert.match(e.message, /already recorded for this supplier/);
    assert.equal(e.data.duplicate, true);
    assert.equal(e.data.duplicates.length, 1);
    assert.match(e.data.duplicates[0].what, new RegExp(`#${r1.id} `));
    return true;
  });
  assert.throws(() => S.supplierReceipt(db, mgr, { ...body, override_reason: '   ' }), /already recorded/);
  assert.equal(S.stockOf(db, FF), 50);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM supplier_receipts').get().n, 1);
  // another supplier may use the same number; a receipt without a number is compared only with others
  // without one: the same goods on the same day need a reason too
  S.supplierReceipt(db, mgr, { ...body, supplier_name: 'TEST Other Supplier' });
  S.supplierReceipt(db, mgr, { ...body, invoice_no: '' });
  assert.throws(() => S.supplierReceipt(db, mgr, { ...body, invoice_no: '' }), /same goods from this supplier/);
  S.supplierReceipt(db, mgr, { ...body, invoice_no: '', override_reason: 'TEST a second truck' });
  assert.equal(S.stockOf(db, FF), 200);
  // a real second delivery under the same number is saved with the reason, which goes into the change log
  const r2 = S.supplierReceipt(db, mgr, { ...body, override_reason: 'Supplier used the same number for a second delivery' });
  assert.ok(r2.id > r1.id);
  assert.equal(S.stockOf(db, FF), 250);
  const log = F.listAudit(db, acc, { action: 'DUPLICATE_OVERRIDDEN' }).entries;
  assert.equal(log.length, 2, 'this one and the second truck above');
  assert.equal(log[0].entity_id, r2.id);
  assert.match(log[0].summary, /TEST-INV-555.*because: Supplier used the same number/);
  // accounts cannot change a receipt's invoice number to one this supplier already has on another receipt
  const blank = db.prepare("SELECT id FROM supplier_receipts WHERE invoice_no IS NULL OR invoice_no='' ORDER BY id LIMIT 1").get().id;
  assert.throws(() => F.updateSupplierInvoice(db, acc, blank, { invoice_no: 'test-inv-555' }), new RegExp(`already on receipt #${r1.id} from this supplier`));
  assert.equal(F.updateSupplierInvoice(db, acc, blank, { invoice_no: 'TEST-INV-556' }).invoice_no, 'TEST-INV-556');
});

test('purchase order receiving books to the order\'s own supplier, whatever its name looks like', () => {
  const P = require('../src/purchasing');
  const { db, mgr, acc, item } = setup();
  const FF = item('W0001');
  const sup = F.saveSupplier(db, acc, null, { supplier_name: 'TEST  Double Space Foods', payment_terms_days: 30 });
  const before = db.prepare('SELECT COUNT(*) n FROM suppliers').get().n;
  const po = P.savePO(db, mgr, { supplier_id: sup.id, place: true, lines: [{ item_id: FF, quantity: 10, unit_price: '5' }] });
  const r = P.receivePO(db, mgr, po.id, { date: D, invoice_no: 'TEST-AW-1', lines: [{ item_id: FF, quantity: 5 }] });
  assert.equal(db.prepare('SELECT supplier_id FROM supplier_receipts WHERE id=?').get(r.receipt_id).supplier_id, sup.id);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM suppliers').get().n, before, 'no new supplier is made');
  assert.equal(F.payableReceipts(db, acc, { supplier_id: sup.id }).length, 1);
  // the same invoice number on the next delivery of the order needs a reason too
  assert.throws(() => P.receivePO(db, mgr, po.id, { date: D, invoice_no: 'TEST-AW-1', lines: [{ item_id: FF, quantity: 5 }] }), /already recorded/);
  assert.equal(P.receivePO(db, mgr, po.id, { date: D, invoice_no: 'TEST-AW-1', override_reason: 'One invoice for both deliveries', lines: [{ item_id: FF, quantity: 5 }] }).status, 'RECEIVED');
  assert.equal(S.stockOf(db, FF), 10);
});

test('production plan: earlier orders not yet accepted are added to the day\'s demand', () => {
  const FA = require('../src/factory');
  const { db, fmgr, user, branch, item } = setup();
  const DIN = item('F0001'), T = S.today(), TM = S.addDays(T, 1), jish = user('jish');
  S.confirmStockCount(db, fmgr, { date: T, reason: 'Opening', lines: [{ item_id: DIN, physical_quantity: 100 }] });
  // tomorrow's weekday usually takes 80
  const past = db.prepare("INSERT INTO orders (branch_id, warehouse_id, order_date, status, created_by, created_at) VALUES (?, 2, ?, 'RECEIVED', ?, ?)");
  for (const back of [7, 14]) {
    const oid = Number(past.run(branch('Safwa'), S.addDays(TM, -back), jish.id, S.now()).lastInsertRowid);
    db.prepare('INSERT INTO order_items (order_id, item_id, requested_quantity, accepted_quantity) VALUES (?,?,80,80)').run(oid, DIN);
  }
  // today's 100 are ordered but not accepted yet: they will take all 100 in stock
  S.saveBranchOrder(db, jish, { date: T, source: 2, submit: true, lines: [{ item_id: DIN, quantity: 100 }] });
  let l = FA.productionPlan(db, fmgr, { date: TM }).lines.find((x) => x.id === DIN);
  assert.deepEqual([l.stock, l.ordered_earlier, l.usual, l.demand, l.produce], [100, 100, 80, 180, 80]);
  // tomorrow's own orders still count against the usual day, not on top of it
  S.saveBranchOrder(db, user('awjam'), { date: TM, source: 2, submit: true, lines: [{ item_id: DIN, quantity: 30 }] });
  l = FA.productionPlan(db, fmgr, { date: TM }).lines.find((x) => x.id === DIN);
  assert.deepEqual([l.ordered, l.demand, l.produce], [130, 180, 80]);
});

test('maintenance: a job whose bill accounts have checked, put in a payment request or paid cannot be sent back or cancelled', () => {
  const { db, sup, acc, cfo } = setup();
  let j = M.createJob(db, sup, { category: 'PLUMBING', title: 'TEST pipe repair', location_type: 'COMPANY', contractor_name: 'TEST Pipe Co' });
  M.finishJob(db, sup, j.id, { work_note: 'Pipe replaced' });
  j = M.setJobCost(db, sup, j.id, { cost: '1000', invoice_no: 'TEST-P-1' });
  assert.equal(j.can.send_back, true, 'not checked yet');
  M.checkJobBill(db, acc, j.id, { matched: true });
  j = M.getJob(db, sup, j.id);
  assert.deepEqual([j.can.send_back, j.can.cancel], [false, false]);
  assert.throws(() => M.sendBack(db, sup, j.id, { reason: 'Not really done' }), /Accounts have checked.*cannot be sent back/);
  const pr = F.createPaymentRequest(db, acc, { supplier_id: j.contractor_id, job_ids: [j.id], add_vat: false });
  assert.throws(() => M.sendBack(db, sup, j.id, { reason: 'Not really done' }), /in payment request/);
  F.approveRequest(db, cfo, pr.id);
  F.markPaid(db, cfo, pr.id, { payment_ref: 'TEST-T-9', paid_from: 'Bank' });
  j = M.getJob(db, sup, j.id);
  assert.deepEqual([j.status, j.can.send_back, j.can.cancel], ['DONE', false, false]);
  assert.throws(() => M.sendBack(db, sup, j.id, { reason: 'Not really done' }), /has been paid/);
  assert.equal(M.costReport(db, acc, { from: S.addDays(D, -1), to: S.addDays(D, 1) }).total_h, 100000, 'the paid cost stays in the cost report');
  // a paid job that was sent back before this rule existed still cannot be cancelled
  db.prepare("UPDATE maint_jobs SET status='IN_PROGRESS' WHERE id=?").run(j.id);
  assert.equal(M.getJob(db, sup, j.id).can.cancel, false);
  assert.throws(() => M.cancelJob(db, sup, j.id, { reason: 'Gave up' }), /has been paid.*cannot be cancelled/);
  assert.equal(M.getJob(db, sup, j.id).status, 'IN_PROGRESS');
  assert.equal(F.getPaymentRequest(db, acc, pr.id).jobs.length, 1);
});

test('branch returns: taken off branch usage, the branch statement and the all-branches summary', () => {
  const P = require('../src/purchasing'), BS = require('../src/branchstock');
  const { db, mgr, acc, user, item, driver } = setup();
  const T = S.today(), FF = item('W0001'), jish = user('jish');
  F.setItemCosts(db, acc, { effective_from: S.addDays(T, -30), lines: [{ item_id: FF, unit_cost: '10.00' }] });
  S.confirmStockCount(db, mgr, { date: T, reason: 'Opening', lines: [{ item_id: FF, physical_quantity: 100 }] });
  BS.saveCount(db, jish, { date: S.addDays(T, -1), lines: [{ item_id: FF, quantity: 10 }] });
  // 20 delivered, 10 given back to the warehouse unused, 15 counted
  const o = S.saveBranchOrder(db, jish, { date: T, submit: true, lines: [{ item_id: FF, quantity: 20 }] });
  S.acceptOrder(db, mgr, o.id, { version: o.version, lines: [{ item_id: FF, accepted_quantity: 20 }] });
  S.assignOrder(db, mgr, o.id, { driver_id: driver('Driver 1'), sequence: 1 });
  S.dispatch(db, mgr, { order_ids: [o.id] });
  S.confirmReceiving(db, jish, o.id, { lines: [{ item_id: FF, received_quantity: 20 }] });
  P.addAdjustment(db, mgr, { kind: 'BRANCH_RETURN', date: T, reason: 'NOT_NEEDED', branch_id: jish.branch_id, lines: [{ item_id: FF, quantity: 10 }] });
  assert.equal(S.stockOf(db, FF), 90);
  BS.saveCount(db, jish, { date: T, lines: [{ item_id: FF, quantity: 15 }] });
  // used = 10 opening + 20 received − 10 returned − 15 closing = 5
  const u = BS.usage(db, acc, { branch_id: jish.branch_id });
  assert.deepEqual([u.lines[0].returned, u.lines[0].used], [10, 5]);
  assert.equal(u.used_value_h, 5 * 1000);
  // the branch is charged for 20 and credited for the 10 it gave back
  const st = F.branchStatement(db, acc, { branch_id: jish.branch_id, month: T.slice(0, 7) });
  assert.deepEqual([st.totals.wh_h, st.totals.returns_h, st.totals.total_h], [20000, 10000, 10000]);
  assert.deepEqual(st.returns.map((r) => [r.item_code, r.quantity, r.value_h]), [['W0001', 10, 10000]]);
  const sum = F.branchesSummary(db, acc, { from: T, to: T });
  const row = sum.branches.find((b) => b.branch_id === jish.branch_id);
  assert.deepEqual([row.wh_value_h, row.returned_qty, row.returned_value_h, row.total_value_h], [20000, 10, 10000, 10000]);
  assert.deepEqual([sum.totals.returned_value_h, sum.totals.total_value_h], [10000, 10000]);
});

test('maintenance schedules: monthly due dates keep their day of the month', () => {
  const { db, sup, tech } = setup();
  const monthLen = (d) => new Date(Date.UTC(Number(d.slice(0, 4)), Number(d.slice(5, 7)), 0)).getUTCDate();
  const keepsDay = (d, day) => Number(d.slice(8, 10)) === Math.min(day, monthLen(d));
  assert.equal(M.addInterval('2027-01-31', 1, 'MONTH', 31), '2027-02-28');
  assert.equal(M.addInterval('2027-02-28', 1, 'MONTH', 31), '2027-03-31', 'back to the 31st after February');
  assert.equal(M.addInterval('2027-04-30', 3, 'MONTH', 31), '2027-07-31');
  // a schedule on the 31st keeps the 31st (or the month's last day)
  const sch = M.saveSchedule(db, sup, null, { title: 'TEST month-end check', category: 'HARDWARE', location_type: 'WAREHOUSE', every_n: 1, every_unit: 'MONTH', next_due: '2025-01-31', lead_days: 0, tech_id: tech.id });
  const row = () => db.prepare('SELECT next_due, anchor_day FROM maint_schedules WHERE id=?').get(sch.id);
  assert.equal(row().anchor_day, 31);
  assert.ok(row().next_due >= D && keepsDay(row().next_due, 31), row().next_due);
  // editing it without changing the date keeps the day
  M.saveSchedule(db, sup, sch.id, { title: 'TEST month-end check (renamed)' });
  assert.equal(row().anchor_day, 31);
  // a schedule saved before the day was kept (and already slipped to the 28th) takes it from its first job
  const job = M.listJobs(db, sup, { kind: 'MANDATORY' })[0];
  M.finishJob(db, tech, job.id, { work_note: 'Checked' });
  M.closeJob(db, sup, job.id, {});
  db.prepare("UPDATE maint_schedules SET anchor_day=NULL, next_due='2025-02-28' WHERE id=?").run(sch.id);
  assert.equal(M.generateDue(db), 1);
  assert.equal(row().anchor_day, 31);
  assert.ok(keepsDay(row().next_due, 31), row().next_due);
});

test('maintenance schedules: a schedule that fell behind moves on to today, not one period at a time', () => {
  const { db, sup, tech } = setup();
  const sch = M.saveSchedule(db, sup, null, { title: 'TEST freezer check', category: 'HARDWARE', location_type: 'WAREHOUSE', every_n: 1, every_unit: 'WEEK', next_due: S.addDays(D, -35), lead_days: 0, tech_id: tech.id });
  // one job for the missed date, and the next one is due today — not five more overdue jobs in a row
  let jobs = M.listJobs(db, sup, { kind: 'MANDATORY' });
  assert.deepEqual(jobs.map((j) => [j.due_date, j.overdue]), [[S.addDays(D, -35), true]]);
  const next = () => db.prepare('SELECT next_due FROM maint_schedules WHERE id=?').get(sch.id).next_due;
  assert.equal(next(), D);
  M.finishJob(db, tech, jobs[0].id, { work_note: 'Done late' });
  M.closeJob(db, sup, jobs[0].id, {});
  assert.equal(M.generateDue(db), 1);
  jobs = M.listJobs(db, sup, { kind: 'MANDATORY', status: 'ASSIGNED' });
  assert.deepEqual(jobs.map((j) => [j.due_date, j.overdue]), [[D, false]]);
  assert.equal(next(), S.addDays(D, 7));
});

test('branch stock counts are refused in a month closed by accounts', () => {
  const BS = require('../src/branchstock');
  const { db, acc, user, item } = setup();
  const jish = user('jish'), FF = item('W0001'), month = D.slice(0, 7);
  F.lockPeriod(db, acc, { month });
  assert.throws(() => BS.saveCount(db, jish, { date: D, lines: [{ item_id: FF, quantity: 7 }] }), /closed by accounts/);
  assert.equal(BS.listCounts(db, jish).length, 0);
  F.decideReopen(db, user('cfo'), F.askReopen(db, acc, { month, reason: 'TEST late branch count' }).id, { approve: true });
  assert.ok(BS.saveCount(db, jish, { date: D, lines: [{ item_id: FF, quantity: 7 }] }).id);
});

test('Money audit fixes — paid periods, schedules, cost-center history, bank import, dates, reports', () => {
  const RC = require('../src/recurring'), AL = require('../src/allocation'), PR = require('../src/payreports'), PY = require('../src/payables'), BK = require('../src/bank');
  const { db, acc, user } = setup();
  const cfo = user('cfo'), admin = user('admin');
  RC.importCostCenters(db, admin, { file_name: 'TEST cc.xlsx', confirm: true, rows: [{ code: 'JISH', name: 'TEST Jish' }, { code: 'HQ', name: 'TEST Head office' }, { code: 'WH', name: 'TEST Warehouse' }] });
  const [jish, hq, wh] = ['JISH', 'HQ', 'WH'].map((c) => db.prepare('SELECT id FROM cost_centers WHERE code=?').get(c).id);
  const cats = RC.listCategories(db, acc).categories, cat = cats[0].id;
  const periods = (rid) => db.prepare('SELECT id, scheduled_date, due_date, period_key FROM payment_occurrences WHERE recurring_payment_id=? ORDER BY scheduled_date').all(rid);
  const get = (oid) => RC.getOccurrence(db, acc, oid);
  const forbidden = (re) => (e) => e.status === 403 && re.test(e.message);
  const base = { category_id: cat, frequency: 'MONTHLY', start_date: RC.addMonths(D, -2), backfill: true, payment_method: 'BANK_TRANSFER' };

  // #2 once money is paid against a period, only the CFO changes what is payable or when it is due; a fixed payment is never 0
  const rent = RC.createRecurring(db, cfo, { ...base, name: 'TEST Rent', payment_type: 'FIXED', beneficiary: 'TEST Landlord', expected_amount: '15000' });
  const [r0, r1] = periods(rent.id);
  RC.recordPayment(db, acc, r0.id, { amount: '15000', paid_date: D, reference: 'TEST-TRF-1' });
  assert.throws(() => RC.updateOccurrence(db, acc, r0.id, { expected_amount: '30000' }), forbidden(/only the CFO can change its amount/));
  assert.throws(() => RC.updateOccurrence(db, acc, r0.id, { due_date: S.addDays(D, 700) }), forbidden(/only the CFO can change its due date/));
  assert.deepEqual([get(r0.id).status, get(r0.id).payable_h, get(r0.id).due_date], ['PAID', 1500000, r0.due_date]);
  RC.updateOccurrence(db, cfo, r0.id, { due_date: S.addDays(r0.due_date, 1) });
  assert.throws(() => RC.updateOccurrence(db, acc, r1.id, { expected_amount: '0' }), /cannot be 0\. If nothing is owed for this period, ask the CFO to cancel it/);
  assert.throws(() => RC.updateOccurrence(db, cfo, r1.id, { expected_amount: '0' }), /cannot be 0\. If nothing is owed for this period, cancel it/);
  assert.equal(get(r1.id).status, 'OVERDUE');
  const elec = RC.createRecurring(db, cfo, { ...base, name: 'TEST Electricity', payment_type: 'VARIABLE', beneficiary: 'TEST SEC', expected_amount: '8000' });
  const [e0, e1] = periods(elec.id);
  RC.saveInvoice(db, acc, e0.id, { amount: '9000', invoice_no: 'TEST-E-1' });
  RC.recordPayment(db, acc, e0.id, { amount: '9000', paid_date: D, reference: 'TEST-SADAD-9' });
  assert.throws(() => RC.saveInvoice(db, acc, e0.id, { amount: '18000', invoice_no: 'TEST-E-1' }), forbidden(/only the CFO can change its invoice amount/));
  RC.saveInvoice(db, acc, e0.id, { amount: '9000', invoice_no: 'TEST-E-1', invoice_notes: 'TEST checked against the meter' }); // the same amount is not a change
  assert.equal(get(e0.id).status, 'PAID');
  RC.saveInvoice(db, cfo, e0.id, { amount: '18000', invoice_no: 'TEST-E-1' });
  assert.deepEqual([get(e0.id).status, get(e0.id).outstanding_h], ['PARTIALLY_PAID', 900000]);
  // a credit note that covers the whole bill: nothing is left to pay, so it is settled, not overdue
  RC.saveInvoice(db, acc, e1.id, { amount: '500', invoice_no: 'TEST-E-2' });
  RC.addAdjustment(db, cfo, e1.id, { direction: 'DOWN', amount: '500', reason: 'TEST credit note covers the whole bill' });
  const z = get(e1.id);
  assert.deepEqual([z.payable_h, z.outstanding_h, z.status, z.overdue], [0, 0, 'PAID', false]);
  assert.ok(!RC.listOccurrences(db, acc, {}).rows.some((o) => o.id === e1.id));

  // #3 new dates re-plan every untouched period, past ones included: no month is there twice, and nothing paid is moved
  const s1 = RC.addMonths(D.slice(0, 8) + '01', -3);
  const clean = { ...base, name: 'TEST Cleaning', payment_type: 'FIXED', beneficiary: 'TEST CleanCo', expected_amount: '1000', start_date: RC.addMonths(D.slice(0, 8) + '05', -3) };
  const cl = RC.createRecurring(db, cfo, clean);
  RC.updateRecurring(db, cfo, cl.id, { ...clean, start_date: s1 });
  let p = periods(cl.id);
  assert.equal(new Set(p.map((o) => o.period_key)).size, p.length, 'no month is there twice');
  assert.ok(p.every((o) => o.scheduled_date.endsWith('-01')));
  assert.equal(RC.listOccurrences(db, acc, { recurring_id: cl.id }).totals.overdue_h, 100000 * p.filter((o) => o.due_date < D).length);
  RC.updateRecurring(db, cfo, cl.id, { ...clean, start_date: s1, frequency: 'QUARTERLY' });
  p = periods(cl.id);
  assert.ok(p.every((o) => /^\d{4}-Q[1-4]$/.test(o.period_key)), 'the monthly periods nobody touched are gone');
  assert.deepEqual(p.map((o) => o.scheduled_date), RC.scheduleBetween({ frequency: 'QUARTERLY', start_date: s1 }, s1, p.at(-1).scheduled_date));
  RC.updateRecurring(db, cfo, cl.id, { ...clean, start_date: s1 });
  const paidMonth = periods(cl.id)[1];
  RC.recordPayment(db, acc, paidMonth.id, { amount: '1000', paid_date: D });
  assert.throws(() => RC.updateRecurring(db, acc, cl.id, { ...clean, start_date: s1, frequency: 'QUARTERLY' }), /cannot change this way.*a payment is recorded/);
  RC.updateRecurring(db, cfo, cl.id, { ...clean, start_date: RC.addMonths(s1, -1) }); // the paid month still fits: allowed
  p = periods(cl.id);
  assert.equal(new Set(p.map((o) => o.period_key)).size, p.length);
  assert.equal(p[0].scheduled_date, RC.addMonths(s1, -1)); assert.ok(p.some((o) => o.id === paidMonth.id));

  // #4 a reminder someone read does not stop switching off; an upcoming period with its own split is kept
  const net = RC.createRecurring(db, cfo, { ...base, start_date: S.addDays(D, 3), backfill: false, name: 'TEST Internet', payment_type: 'FIXED', beneficiary: 'TEST STC', expected_amount: '500' });
  const [n0, n1] = periods(net.id);
  PR.markReminders(db, cfo, { occurrence_id: n0.id, stage: 'd3' });
  AL.setOccurrence(db, acc, n1.id, { mode: 'PERCENT', rows: [{ cost_center_id: jish, percent: '50' }, { cost_center_id: hq, percent: '50' }] });
  RC.setRecurringActive(db, cfo, net.id, { active: false, reason: 'TEST contract ended' });
  assert.deepEqual(periods(net.id).map((o) => o.id), [n1.id], 'the untouched period goes; the one with its own split stays');
  assert.equal(AL.ofOccurrence(db, get(n1.id)).source, 'OWN');

  // #5 impossible calendar dates are refused
  assert.throws(() => S.reqDate('2026-02-30'), /Invalid date/);
  assert.equal(S.reqDate('2028-02-29'), '2028-02-29');
  assert.throws(() => RC.recordPayment(db, acc, r1.id, { amount: '1', paid_date: '2026-11-31' }), /Invalid payment date/);

  // #6 a bank line that is already in the account is imported again only by the CFO, with a reason
  const account = BK.saveAccount(db, cfo, null, { name: 'TEST Main' });
  const M = RC.addMonths(D.slice(0, 8) + '01', -1).slice(0, 7);
  const line = [{ row_number: 2, date: `${M}-05`, description: 'TEST TRF AL NOOR RENT', debit: '12000.00', reference: 'TEST-FT-1' }];
  BK.importStatement(db, acc, { account_id: account.id, rows: line, confirm: true });
  const again = { account_id: account.id, rows: line.map((r) => ({ ...r, decision: 'keep' })), confirm: true };
  const look = BK.importStatement(db, acc, { ...again, confirm: false });
  assert.deepEqual([look.rows[0].outcome, look.summary.cfo_only], ['DUPLICATE', 1]);
  assert.throws(() => BK.importStatement(db, acc, again), forbidden(/Only the CFO can import a line that is already in this account \(row 2\)/));
  assert.equal(BK.importStatement(db, cfo, { ...again, confirm: false }).summary.kept_existing, 1);
  assert.throws(() => BK.importStatement(db, cfo, again), /Row 2 is already in this account\. Give the reason/);
  BK.importStatement(db, cfo, { ...again, override_reason: 'TEST the bank really debited the rent twice' });
  assert.deepEqual(db.prepare('SELECT kept_duplicate k, dup_reason r FROM bank_lines WHERE account_id=? ORDER BY id').all(account.id).map((l) => [l.k, l.r]), [[0, null], [1, 'TEST the bank really debited the rent twice']]);
  assert.ok(db.prepare("SELECT 1 FROM audit_log WHERE action='DUPLICATE_OVERRIDDEN' AND summary LIKE '%imported again%'").get());

  // #7 "1.250" is 1.25 in one bank's file and 1,250 in another's: it is read only when the file shows its decimal mark
  assert.equal(BK.parseAmount('1.250').error, 'ambiguous');
  assert.deepEqual([BK.parseAmount('1.250', '.').h, BK.parseAmount('1.250', ',').h, BK.parseAmount('1,250', '.').h], [125, 125000, 125000]);
  const preview = (rows) => BK.importStatement(db, acc, { account_id: account.id, options: { amount_mode: 'SEPARATE' }, rows }).rows;
  assert.deepEqual(preview([{ row_number: 2, date: `${M}-10`, description: 'TEST SADAD SEC', debit: '2,875.50' }, { row_number: 3, date: `${M}-11`, description: 'TEST POS', credit: '5,000' }]).map((r) => [r.outcome, r.amount_h]),
    [['IMPORT', 287550], ['IMPORT', 500000]]);
  const unsure = preview([{ row_number: 4, date: `${M}-12`, description: 'TEST transfer', debit: '1.250' }])[0];
  assert.equal(unsure.outcome, 'REJECTED'); assert.match(unsure.errors[0], /^Row 4: the amount "1\.250" could mean 1\.25 or 1,250/);

  // #8 a paid period keeps the cost centers it was paid under; later changes to the recurring payment do not move it
  const office = { ...base, start_date: RC.addMonths(D, -3), name: 'TEST Office rent', payment_type: 'FIXED', beneficiary: 'TEST Al Noor', expected_amount: '10000', cost_center_id: jish };
  const of = RC.createRecurring(db, cfo, office);
  const [o0] = periods(of.id);
  RC.recordPayment(db, acc, o0.id, { amount: '10000', paid_date: o0.due_date, reference: 'TEST-R1' });
  const shot = () => PR.monthly(db, cfo, { month: o0.due_date.slice(0, 7) }).by_cost_center.map((r) => [r.cost_center_id, r.expense_h, r.paid_h]).sort((a, b) => a[0] - b[0]);
  const was = shot();
  assert.ok(was.some(([c, , paid]) => c === jish && paid === 1000000));
  RC.updateRecurring(db, cfo, of.id, { ...office, cost_center_id: hq });
  AL.setTemplate(db, cfo, of.id, { rows: [{ cost_center_id: hq, percent: '50' }, { cost_center_id: wh, percent: '50' }] });
  assert.deepEqual(shot(), was, 'paid spending stays where it was');
  assert.equal(AL.ofOccurrence(db, get(o0.id)).source, 'KEPT');
  assert.equal(AL.ofOccurrence(db, get(periods(of.id).at(-1).id)).source, 'TEMPLATE', 'periods not paid yet follow the new split');
  // the upgrade: a period paid before splits were kept gets the split on record when the generator runs (nothing older is known)
  db.prepare('UPDATE payment_occurrences SET alloc_snapshot=NULL, alloc_snapshot_at=NULL WHERE id=?').run(o0.id);
  RC.generateAll(db);
  assert.deepEqual(JSON.parse(db.prepare('SELECT alloc_snapshot s FROM payment_occurrences WHERE id=?').get(o0.id).s), [{ cost_center_id: hq, percent_bp: 5000 }, { cost_center_id: wh, percent_bp: 5000 }]);

  // #9 a period with its own split keeps its amount when the recurring payment changes; a split that no longer fits is an alert
  const water = { ...base, start_date: S.addDays(D, 20), backfill: false, name: 'TEST Water', payment_type: 'FIXED', beneficiary: 'TEST NWC', expected_amount: '300' };
  const wa = RC.createRecurring(db, cfo, water);
  const [w0] = periods(wa.id);
  AL.setOccurrence(db, acc, w0.id, { mode: 'AMOUNT', rows: [{ cost_center_id: jish, amount: '200' }, { cost_center_id: hq, amount: '100' }] });
  RC.updateRecurring(db, cfo, wa.id, { ...water, expected_amount: '200' });
  assert.deepEqual([get(w0.id).payable_h, AL.ofOccurrence(db, get(w0.id)).problem], [30000, false]);
  const gas = RC.createRecurring(db, cfo, { ...base, name: 'TEST Gas', payment_type: 'VARIABLE', beneficiary: 'TEST Gas Co', expected_amount: '1000' });
  const [g0] = periods(gas.id);
  RC.saveInvoice(db, acc, g0.id, { amount: '1000', invoice_no: 'TEST-G-1' });
  AL.setOccurrence(db, acc, g0.id, { mode: 'AMOUNT', rows: [{ cost_center_id: jish, amount: '600' }, { cost_center_id: hq, amount: '400' }] });
  RC.saveInvoice(db, acc, g0.id, { amount: '1200', invoice_no: 'TEST-G-1' });
  const sm = PR.alerts(db, acc).alerts.find((x) => x.kind === 'SPLIT_MISMATCH' && x.occurrence_id === g0.id);
  assert.deepEqual([sm.certainty, sm.compare_h, sm.diff_h], ['FACT', 100000, -20000]);

  // #10 a variable bill with no amount yet is still on the payables calendar, as "not known", never as 0
  RC.createRecurring(db, cfo, { ...base, start_date: RC.addMonths(D, -1), name: 'TEST Sewage', payment_type: 'VARIABLE', beneficiary: 'TEST NWC Sewage' });
  const pay = PY.payables(db, acc), unknown = pay.rows.filter((r) => r.kind === 'RECURRING' && r.title === 'TEST Sewage');
  assert.ok(unknown.length >= 2); assert.ok(unknown.every((r) => r.amount_h === null && r.stage === 'ESTIMATE'));
  assert.equal(pay.amount_unknown, unknown.length);
  assert.equal(pay.recurring_h, pay.rows.filter((r) => r.kind === 'RECURRING').reduce((a, r) => a + (r.amount_h || 0), 0));

  // #11 an adjustment asked for on an invoice that was later removed is not approved on the estimate
  const tel = RC.createRecurring(db, cfo, { ...base, start_date: RC.addMonths(D, -1), name: 'TEST Telephone', payment_type: 'VARIABLE', beneficiary: 'TEST Mobily', expected_amount: '800' });
  const [t0] = periods(tel.id);
  RC.saveInvoice(db, acc, t0.id, { amount: '1000', invoice_no: 'TEST-T-1' });
  const q = RC.requestChange(db, acc, { type: 'ADJUSTMENT', occurrence_id: t0.id, direction: 'DOWN', amount: '200', reason: 'TEST credit note' });
  RC.voidInvoice(db, acc, t0.id, { reason: 'TEST wrong line' });
  assert.throws(() => RC.decideChange(db, cfo, q.id, { decision: 'APPROVE' }), /Record the invoice first/);
  assert.equal(get(t0.id).adjust_h, 0);

  // #12 the dashboard shares each payment between cost centers exactly as the period page does
  const pest = RC.createRecurring(db, cfo, { ...base, category_id: cats[1].id, start_date: D, backfill: false, name: 'TEST Pest control', payment_type: 'FIXED', beneficiary: 'TEST PestCo', expected_amount: '100', payment_method: 'CASH' });
  const [c0] = periods(pest.id);
  AL.setOccurrence(db, acc, c0.id, { mode: 'PERCENT', rows: [{ cost_center_id: jish, percent: '33.34' }, { cost_center_id: hq, percent: '33.33' }, { cost_center_id: wh, percent: '33.33' }] });
  RC.recordPayment(db, acc, c0.id, { amount: '50', paid_date: D, reference: 'TEST-PC-1' });
  RC.recordPayment(db, acc, c0.id, { amount: '50', paid_date: S.addDays(D, -1), reference: 'TEST-PC-2' });
  const page = AL.ofOccurrence(db, get(c0.id)).rows.map((r) => [r.cost_center_id, r.paid_h]).sort((a, b) => a[0] - b[0]);
  assert.deepEqual(page.map((r) => r[1]), [3334, 3333, 3333]);
  const dash = PR.dashboard(db, cfo, { from: S.addDays(D, -1), to: D, category_id: cats[1].id }).by_cost_center.map((r) => [r.cost_center_id, r.paid_h]).sort((a, b) => a[0] - b[0]);
  assert.deepEqual(dash, page);

  // #13 commitments: a year is the exact sum of what each payment costs in a year
  const two = setup();
  const year = { ...base, start_date: S.addDays(D, 10), backfill: false, payment_type: 'FIXED', expected_amount: '1000' };
  RC.createRecurring(two.db, two.cfo, { ...year, frequency: 'ANNUAL', name: 'TEST Licence', beneficiary: 'TEST Gov' });
  RC.createRecurring(two.db, two.cfo, { ...year, frequency: 'QUARTERLY', name: 'TEST Insurance', beneficiary: 'TEST Ins' });
  const sum2 = RC.listRecurring(two.db, two.acc, {}).summary;
  assert.deepEqual([sum2.annual_h, sum2.monthly_h], [500000, 41667]);
});

test('Recurring payment changes by accounts wait for the CFO — details, switching off and on, the cost-center split', () => {
  const RC = require('../src/recurring'), AL = require('../src/allocation');
  const { db, acc, cfo, user } = setup();
  const admin = user('admin');
  RC.importCostCenters(db, admin, { file_name: 'TEST cc.xlsx', confirm: true, rows: [{ code: 'JISH', name: 'TEST Jish' }, { code: 'HQ', name: 'TEST Head office' }, { code: 'WH', name: 'TEST Warehouse' }] });
  const [jish, hq, wh] = ['JISH', 'HQ', 'WH'].map((c) => db.prepare('SELECT id FROM cost_centers WHERE code=?').get(c).id);
  const cat = RC.listCategories(db, acc).categories[0].id;
  const rent = { category_id: cat, frequency: 'MONTHLY', start_date: S.addDays(D, 5), payment_method: 'BANK_TRANSFER', name: 'TEST Rent', payment_type: 'FIXED', beneficiary: 'TEST Landlord', expected_amount: '1000', cost_center_id: jish };
  const rp = RC.createRecurring(db, cfo, rent); // the CFO adds it here (accounts adding one is tested on its own)
  const row = () => db.prepare('SELECT * FROM recurring_payments WHERE id=?').get(rp.id);
  const amounts = () => db.prepare('SELECT DISTINCT expected_amount_h a FROM payment_occurrences WHERE recurring_payment_id=? AND cancelled=0').all(rp.id).map((r) => r.a);
  const lastNote = (u) => db.prepare('SELECT * FROM notifications WHERE user_id=? ORDER BY id DESC LIMIT 1').get(u.id);

  // 1. accounts change the amount: a reason is needed, nothing changes until the CFO approves, and the CFO is told
  assert.throws(() => RC.updateRecurring(db, acc, rp.id, { ...rent, expected_amount: '1200' }), /Reason is required/);
  const ask = RC.updateRecurring(db, acc, rp.id, { ...rent, expected_amount: '1200', reason: 'TEST new contract' });
  assert.ok(ask.request_id);
  assert.deepEqual([row().expected_amount_h, amounts()], [100000, [100000]]);
  assert.throws(() => RC.updateRecurring(db, acc, rp.id, { ...rent, expected_amount: '1300', reason: 'TEST again' }), /already waiting for the CFO/);
  const told = lastNote(cfo);
  assert.match(told.title, /asks for your approval: change the details of RP-\d+$/);
  assert.doesNotMatch(`${told.title} ${told.body}`, /1,?[23]00|contract/, 'no amount and no reason in the notification');
  const shown = RC.getRecurring(db, cfo, rp.id).requests[0];
  assert.deepEqual(shown.changes, [{ k: 'expected_amount_h', before: 100000, after: 120000 }]);
  assert.equal(shown.details, undefined);
  assert.throws(() => RC.decideChange(db, acc, ask.request_id, { decision: 'APPROVE' }), /Only the CFO/);
  RC.decideChange(db, cfo, ask.request_id, { decision: 'APPROVE' });
  assert.deepEqual([row().expected_amount_h, amounts()], [120000, [120000]]);
  assert.match(db.prepare("SELECT summary FROM audit_log WHERE action='RECURRING_CHANGED' ORDER BY id DESC LIMIT 1").get().summary, /SAR 1,000.00 → SAR 1,200.00 \(asked by /);
  assert.match(lastNote(acc).title, /approved your request: change the details of RP-/);

  // 2. checked again when approved: the CFO changed the amount meanwhile, so the request is stale and can only be rejected
  const stale = RC.updateRecurring(db, acc, rp.id, { ...rent, expected_amount: '1500', reason: 'TEST increase' });
  RC.updateRecurring(db, cfo, rp.id, { ...rent, expected_amount: '1400' }); // the CFO's own change is made straight away
  assert.equal(row().expected_amount_h, 140000);
  assert.throws(() => RC.decideChange(db, cfo, stale.request_id, { decision: 'APPROVE' }), /changed after the request was sent \(expected amount\)/);
  assert.throws(() => RC.decideChange(db, cfo, stale.request_id, { decision: 'REJECT' }), /Give a reason/);
  RC.decideChange(db, cfo, stale.request_id, { decision: 'REJECT', note: 'TEST already done' });
  assert.equal(row().expected_amount_h, 140000);
  assert.match(lastNote(acc).title, /rejected your request/);
  // a cost center switched off after the request was sent stops it too
  const move = RC.updateRecurring(db, acc, rp.id, { ...rent, expected_amount: '1400', cost_center_id: wh, reason: 'TEST moved' });
  RC.saveCostCenter(db, admin, wh, { active: false });
  assert.throws(() => RC.decideChange(db, cfo, move.request_id, { decision: 'APPROVE' }), /Cost center WH is switched off/);
  assert.equal(row().cost_center_id, jish);
  RC.withdrawChange(db, acc, move.request_id); // the person who asked can take it back
  assert.throws(() => RC.decideChange(db, cfo, move.request_id, { decision: 'REJECT', note: 'x' }), /already been decided/);

  // 3. switching off and on again
  assert.throws(() => RC.setRecurringActive(db, acc, rp.id, { active: false }), /Reason is required/);
  const off = RC.setRecurringActive(db, acc, rp.id, { active: false, reason: 'TEST moved out' });
  assert.ok(off.request_id); assert.equal(row().active, 1);
  RC.decideChange(db, cfo, off.request_id, { decision: 'APPROVE' });
  assert.deepEqual([row().active, row().deactivate_reason], [0, 'TEST moved out']);
  assert.throws(() => RC.setRecurringActive(db, acc, rp.id, { active: true }), /Reason is required/);
  const on = RC.setRecurringActive(db, acc, rp.id, { active: true, reason: 'TEST moved back' });
  assert.equal(row().active, 0);
  RC.setRecurringActive(db, cfo, rp.id, { active: true }); // the CFO switched it on in the meantime
  assert.throws(() => RC.decideChange(db, cfo, on.request_id, { decision: 'APPROVE' }), /already switched on/);
  RC.decideChange(db, cfo, on.request_id, { decision: 'REJECT', note: 'TEST done already' });

  // 4. the standing split across cost centers
  const split = [{ cost_center_id: jish, percent: '60' }, { cost_center_id: hq, percent: '40' }];
  assert.throws(() => AL.setTemplate(db, acc, rp.id, { rows: split }), /Reason is required/);
  const sp = AL.setTemplate(db, acc, rp.id, { rows: split, reason: 'TEST shared office' });
  assert.equal(AL.templateOf(db, rp.id).length, 0);
  assert.deepEqual(RC.listChanges(db, cfo, {}).rows.find((q) => q.id === sp.request_id).split, { before: [], after: [{ code: 'JISH', percent_bp: 6000 }, { code: 'HQ', percent_bp: 4000 }] });
  RC.decideChange(db, cfo, sp.request_id, { decision: 'APPROVE' });
  assert.deepEqual(AL.templateOf(db, rp.id).map((r) => [r.code, r.percent_bp]), [['JISH', 6000], ['HQ', 4000]]);
  assert.throws(() => AL.setTemplate(db, acc, rp.id, { rows: split, reason: 'TEST same' }), /already the split/);
  const rm = AL.setTemplate(db, acc, rp.id, { rows: [], reason: 'TEST one cost center again' });
  RC.decideChange(db, cfo, rm.request_id, { decision: 'APPROVE' });
  assert.equal(AL.templateOf(db, rp.id).length, 0);

  // 5. the administrator sees the requests but cannot change or decide anything
  assert.throws(() => RC.updateRecurring(db, admin, rp.id, { ...rent, reason: 'x' }), /Accounts access only/);
  assert.throws(() => RC.decideChange(db, admin, sp.request_id, { decision: 'APPROVE' }), /Only the CFO/);
  assert.equal(RC.getRecurring(db, admin, rp.id).can_decide, false);
  const all = RC.listChanges(db, admin, { status: 'ALL' }).rows;
  assert.equal(all.length, 7);
  assert.ok(all.every((q) => q.rp_id === rp.id && q.payment_name === 'TEST Rent' && q.occurrence_id === null));
});

test('upgrade: change requests made before whole-payment requests are kept and linked to their recurring payment', () => {
  const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
  const RC = require('../src/recurring');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wms-cr-')), file = path.join(dir, 'wms.db');
  try {
    let { db } = openDb(file);
    const acc = db.prepare("SELECT * FROM users WHERE email='accounts'").get(), cfo = db.prepare("SELECT * FROM users WHERE email='cfo'").get();
    const cat = RC.listCategories(db, acc).categories[0].id;
    const rp = RC.createRecurring(db, cfo, { category_id: cat, frequency: 'MONTHLY', start_date: S.addDays(D, 3), payment_method: 'CASH', name: 'TEST Old', payment_type: 'FIXED', beneficiary: 'TEST Co', expected_amount: '100' });
    const occ = db.prepare('SELECT id FROM payment_occurrences WHERE recurring_payment_id=? ORDER BY due_date LIMIT 1').get(rp.id).id;
    RC.requestChange(db, acc, { type: 'CANCEL', occurrence_id: occ, reason: 'TEST not needed' });
    // put the table back the way older installations have it
    db.exec(`PRAGMA foreign_keys = OFF;
      CREATE TABLE cr_old (id INTEGER PRIMARY KEY, type TEXT NOT NULL CHECK (type IN ('ADJUSTMENT','PAYMENT_REVERSAL','CANCEL')), occurrence_id INTEGER NOT NULL REFERENCES payment_occurrences(id),
        payment_id INTEGER REFERENCES occurrence_payments(id), amount_h INTEGER, reason TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'PENDING', requested_by INTEGER NOT NULL REFERENCES users(id),
        requested_at TEXT NOT NULL, decided_by INTEGER REFERENCES users(id), decided_at TEXT, decision_note TEXT);
      INSERT INTO cr_old SELECT id, type, occurrence_id, payment_id, amount_h, reason, status, requested_by, requested_at, decided_by, decided_at, decision_note FROM change_requests;
      DROP TABLE change_requests; ALTER TABLE cr_old RENAME TO change_requests; PRAGMA foreign_keys = ON;`);
    db.close();
    ({ db } = openDb(file));
    assert.match(db.prepare("SELECT sql FROM sqlite_master WHERE name='change_requests'").get().sql, /RECURRING_EDIT/);
    const rows = RC.listChanges(db, cfo, {}).rows;
    assert.deepEqual(rows.map((q) => [q.type, q.occurrence_id, q.recurring_payment_id, q.reason]), [['CANCEL', occ, rp.id, 'TEST not needed']]);
    RC.decideChange(db, cfo, rows[0].id, { decision: 'APPROVE' });
    assert.equal(db.prepare('SELECT cancelled FROM payment_occurrences WHERE id=?').get(occ).cancelled, 1);
    db.close();
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('notifications: every approval reaches the right people, and finance ones name only the reference', () => {
  const P = require('../src/purchasing'), PY = require('../src/payables'), BS = require('../src/branchstock');
  const { db, mgr, acc, cfo, sup, tech, user, item, branch } = setup();
  const adm = user('admin'), jish = user('jish'), awjam = user('awjam'), FF = item('W0001');
  let seen = 0;
  // what each person got since the last look
  const fresh = () => { const rows = db.prepare('SELECT n.*, u.email FROM notifications n JOIN users u ON u.id=n.user_id WHERE n.id>? ORDER BY n.id').all(seen); seen = rows.length ? rows[rows.length - 1].id : seen; return rows; };
  const to = (rows) => rows.map((r) => r.email).sort();
  const noMoney = (rows) => { for (const r of rows) assert.doesNotMatch(`${r.title} ${r.body || ''}`, /SAR|ABC Food|\d+\.\d\d|Price/i, r.title); };

  // payment request: accounts → CFO → administrator (above the limit) → paid
  PY.setPaymentSettings(db, adm, { owner_approval_above: '2000' });
  const abc = db.prepare("SELECT id FROM suppliers WHERE supplier_name='ABC Food'").get().id;
  const r1 = S.supplierReceipt(db, mgr, { supplier_name: 'ABC Food', invoice_no: 'INV-1', date: D, lines: [{ item_id: FF, quantity: 50, unit_price: '100' }] });
  F.setInvoiceMatched(db, acc, r1.id, { matched: true });
  fresh();
  const pr = F.createPaymentRequest(db, acc, { supplier_id: abc, receipt_ids: [r1.id] });
  let n = fresh();
  assert.deepEqual(to(n), ['cfo']);
  assert.equal(n[0].title, `${acc.name} asks for your approval: payment request ${pr.number}`);
  assert.equal(n[0].link, `#/requests/${pr.id}`);
  F.approveRequest(db, cfo, pr.id);
  n = fresh(); noMoney(n);
  assert.deepEqual(to(n), ['accounts', 'admin']);
  assert.match(n.find((x) => x.email === 'accounts').body, /administrator/);
  assert.equal(n.find((x) => x.email === 'admin').title, `${cfo.name} asks for your second approval: payment request ${pr.number}`);
  F.ownerApprove(db, adm, pr.id);
  n = fresh(); noMoney(n);
  assert.deepEqual(to(n), ['accounts', 'cfo']);
  F.markPaid(db, cfo, pr.id, { payment_ref: 'TR-1', paid_from: 'TEST bank' });
  n = fresh(); noMoney(n);
  assert.deepEqual(to(n), ['accounts']);
  assert.equal(n[0].title, `Payment request ${pr.number} was paid`);
  // returned by the CFO, and withdrawn by accounts
  const r2 = S.supplierReceipt(db, mgr, { supplier_name: 'ABC Food', invoice_no: 'INV-2', date: D, lines: [{ item_id: FF, quantity: 1, unit_price: '10' }] });
  const r3 = S.supplierReceipt(db, mgr, { supplier_name: 'ABC Food', invoice_no: 'INV-3', date: D, lines: [{ item_id: FF, quantity: 1, unit_price: '10' }] });
  F.setInvoiceMatched(db, acc, r2.id, { matched: true }); F.setInvoiceMatched(db, acc, r3.id, { matched: true });
  const pr2 = F.createPaymentRequest(db, acc, { supplier_id: abc, receipt_ids: [r2.id] });
  const pr3 = F.createPaymentRequest(db, acc, { supplier_id: abc, receipt_ids: [r3.id] });
  fresh();
  F.rejectRequest(db, cfo, pr2.id, { reason: 'Wrong price SAR 99.00' });
  n = fresh(); noMoney(n);
  assert.deepEqual(to(n), ['accounts'], 'the reason stays on the request, not in the notification');
  F.cancelRequest(db, acc, pr3.id);
  assert.deepEqual(to(fresh()), ['cfo']);

  // purchase order above the limit: manager → CFO (and administrator) → manager
  const po = P.savePO(db, mgr, { supplier_name: 'ABC Food', place: true, lines: [{ item_id: FF, quantity: 200, unit_price: '52' }] });
  n = fresh(); noMoney(n);
  assert.deepEqual(to(n), ['admin', 'cfo']);
  assert.equal(n[0].link, `#/po/${po.id}`);
  P.approvePO(db, adm, po.id);
  n = fresh(); noMoney(n);
  assert.deepEqual(to(n), ['warehouse']);
  const po2 = P.savePO(db, mgr, { supplier_name: 'ABC Food', place: true, lines: [{ item_id: FF, quantity: 200, unit_price: '52' }] });
  fresh();
  P.rejectPO(db, adm, po2.id, { reason: 'Too much' });
  assert.deepEqual(to(fresh()), ['warehouse']);

  // maintenance: branch request → supervisor → technician → supervisor → branch; contractor bill → accounts
  const j = M.createJob(db, jish, { category: 'LIGHTING', title: 'Kitchen light flickering' });
  n = fresh();
  assert.deepEqual(to(n), ['maintenance']);
  assert.equal(n[0].title, `New maintenance request ${j.number}: Kitchen light flickering`);
  assert.equal(n[0].link, `#/maintenance/${j.id}`);
  M.updateJob(db, sup, j.id, { tech_id: tech.id });
  assert.deepEqual(to(fresh()), ['tech1']);
  M.finishJob(db, tech, j.id, { work_note: 'New starter' });
  n = fresh();
  const reporter = db.prepare('SELECT u.email FROM maint_jobs mj JOIN users u ON u.id=mj.requested_by WHERE mj.id=?').get(j.id).email;
  assert.deepEqual(to(n), [...new Set(['maintenance', reporter])].sort(), 'the supervisor, and the place that reported it');
  assert.ok(n.some((x) => x.email === reporter && /^Work done on your request/.test(x.title)));
  M.sendBack(db, sup, j.id, { reason: 'Still flickering' });
  n = fresh();
  assert.deepEqual(to(n), ['tech1']);
  assert.equal(n[0].body, 'Still flickering');
  M.finishJob(db, tech, j.id, { work_note: 'New tube' });
  fresh();
  M.updateJob(db, sup, j.id, { contractor_name: 'TEST Electric Co' });
  assert.deepEqual(to(fresh()), [], 'nothing until the job is finished with a cost and an invoice number');
  M.setJobCost(db, sup, j.id, { cost: '350' });
  assert.deepEqual(to(fresh()), [], 'no invoice number yet');
  M.setJobCost(db, sup, j.id, { invoice_no: 'TE-5' });
  n = fresh(); noMoney(n);
  assert.deepEqual(to(n), ['accounts']);
  assert.equal(n[0].link, '#/maint-bills');
  M.setJobCost(db, sup, j.id, { cost: '360' });
  assert.deepEqual(to(fresh()), [], 'told once');
  M.closeJob(db, sup, j.id, {});
  assert.deepEqual(to(fresh()), ['jish']);
  const j2 = M.createJob(db, jish, { category: 'OTHER', title: 'Door handle' });
  fresh();
  M.rejectJob(db, sup, j2.id, { reason: 'Not ours — landlord' });
  assert.deepEqual(to(fresh()), ['jish']);

  // transfers between branches, and the warehouse's answer to an order
  const SQ = require('../src/stockrequests');
  const rq = SQ.askToSend(db, jish, { to_branch_id: branch('Awjam'), lines: [{ item_id: FF, quantity: 3 }] });
  n = fresh();
  assert.deepEqual(to(n), ['admin', 'cfo'], 'management approves every transfer');
  assert.equal(n[0].link, '#/branch-stock?tab=transfers');
  SQ.actOnRequest(db, adm, rq.id, { action: 'approve' });
  n = fresh();
  assert.deepEqual(to(n), ['jish'], 'the sending branch is told to send it');
  const tr = { id: SQ.actOnRequest(db, jish, rq.id, { action: 'send' }).transfer_id };
  n = fresh();
  assert.deepEqual(to(n), ['awjam']);
  assert.equal(n[0].link, '#/stock?tab=transfers');
  BS.decideTransfer(db, awjam, tr.id, { action: 'refuse', note: 'Not needed' });
  assert.deepEqual(to(fresh()), ['jish']);
  const o1 = S.saveBranchOrder(db, jish, { date: D, submit: true, lines: [{ item_id: FF, quantity: 5 }] });
  const o2 = S.saveBranchOrder(db, awjam, { date: D, submit: true, lines: [{ item_id: FF, quantity: 5 }] });
  fresh();
  S.rejectOrder(db, mgr, o1.id, { reason: 'Duplicate' });
  n = fresh();
  assert.deepEqual(to(n), ['jish']);
  assert.equal(n[0].link, `#/orders/${o1.id}`);
  S.acceptOrder(db, mgr, o2.id, { version: o2.version, lines: [{ item_id: FF, accepted_quantity: 4 }] });
  n = fresh();
  assert.deepEqual(to(n), ['awjam']);
  assert.match(n[0].body, /quantities were changed/);
  S.acceptOrder(db, mgr, o2.id, { lines: [{ item_id: FF, accepted_quantity: 3 }] });
  assert.deepEqual(to(fresh()), [], 'only the first answer is announced');
});

test('A new recurring payment added by accounts waits for the CFO before any due payment is created', () => {
  const RC = require('../src/recurring'), AL = require('../src/allocation');
  const { db, acc, cfo, user } = setup();
  const admin = user('admin');
  RC.importCostCenters(db, admin, { file_name: 'TEST cc.xlsx', confirm: true, rows: [{ code: 'JISH', name: 'TEST Jish' }, { code: 'HQ', name: 'TEST Head office' }] });
  const [jish, hq] = ['JISH', 'HQ'].map((c) => db.prepare('SELECT id FROM cost_centers WHERE code=?').get(c).id);
  const cat = RC.listCategories(db, acc).categories[0].id;
  const rent = { category_id: cat, frequency: 'MONTHLY', start_date: S.addDays(D, 5), payment_method: 'BANK_TRANSFER', name: 'TEST Rent', payment_type: 'FIXED', beneficiary: 'TEST Landlord', expected_amount: '1000', cost_center_id: jish };
  const row = (id) => db.prepare('SELECT active, approval, expected_amount_h FROM recurring_payments WHERE id=?').get(id);
  const periods = (id) => db.prepare('SELECT COUNT(*) n FROM payment_occurrences WHERE recurring_payment_id=?').get(id).n;
  const lastNote = (u) => db.prepare('SELECT * FROM notifications WHERE user_id=? ORDER BY id DESC LIMIT 1').get(u.id);
  const pendingNew = (id) => db.prepare("SELECT id FROM change_requests WHERE recurring_payment_id=? AND type='RECURRING_NEW' AND status='PENDING'").get(id)?.id;

  // 1. a reason is needed; then it is kept switched off, with no due periods, and the CFO is told
  assert.throws(() => RC.createRecurring(db, acc, rent), /Reason is required/);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM recurring_payments').get().n, 0, 'nothing is saved without the reason');
  const rp = RC.createRecurring(db, acc, { ...rent, reason: 'TEST new branch lease' });
  assert.deepEqual([rp.occurrences_created, !!rp.request_id], [0, true]);
  assert.deepEqual({ ...row(rp.id) }, { active: 0, approval: 'PENDING', expected_amount_h: 100000 });
  assert.equal(periods(rp.id), 0);
  const note = lastNote(cfo);
  assert.equal(note.title, `${acc.name} asks for your approval: add the new recurring payment ${rp.code}`);
  assert.equal(note.link, `#/recurring/${rp.id}`);
  assert.doesNotMatch(`${note.title} ${note.body}`, /1,000|1000|lease/i, 'no amount and no reason in the notification');
  // not counted anywhere until approved
  let list = RC.listRecurring(db, acc, {});
  assert.deepEqual([list.rows.length, list.summary.active, list.summary.inactive, list.summary.waiting, list.summary.monthly_h], [0, 0, 0, 1, 0]);
  assert.deepEqual(RC.listRecurring(db, acc, { status: 'approval' }).rows.map((r) => [r.code, r.approval]), [[rp.code, 'PENDING']]);

  // 2. while it waits nothing can be done to it: accounts withdraw first; the CFO decides the request
  assert.throws(() => RC.updateRecurring(db, acc, rp.id, { ...rent, expected_amount: '1100', reason: 'x' }), /waiting for the CFO/);
  assert.throws(() => AL.setTemplate(db, acc, rp.id, { rows: [{ cost_center_id: hq, percent: '100' }], reason: 'x' }), /waiting for the CFO/);
  assert.throws(() => RC.setRecurringActive(db, acc, rp.id, { active: true, reason: 'x' }), /already waiting/);
  assert.throws(() => RC.setRecurringActive(db, cfo, rp.id, { active: true }), /Approve or reject the waiting request/);
  assert.throws(() => RC.addOccurrence(db, acc, rp.id, { due_date: D }), /not approved yet/);
  assert.throws(() => RC.submitRecurring(db, acc, rp.id, { reason: 'x' }), /already waiting/);

  // 3. withdrawn: still on record, switched off; accounts change it directly (it is not live) and send it again
  RC.withdrawChange(db, acc, pendingNew(rp.id));
  assert.deepEqual({ ...row(rp.id) }, { active: 0, approval: 'NOT_APPROVED', expected_amount_h: 100000 });
  let page = RC.getRecurring(db, acc, rp.id);
  assert.deepEqual([page.needs_approval, page.can_submit], [false, true]);
  assert.equal(RC.updateRecurring(db, acc, rp.id, { ...rent, expected_amount: '1100' }).request_id, undefined, 'no request: the change is made');
  assert.equal(row(rp.id).expected_amount_h, 110000);
  assert.equal(AL.setTemplate(db, acc, rp.id, { rows: [{ cost_center_id: jish, percent: '60' }, { cost_center_id: hq, percent: '40' }] }).request_id, undefined);
  assert.equal(AL.templateOf(db, rp.id).length, 2);
  assert.equal(periods(rp.id), 0, 'still nothing due');
  assert.throws(() => RC.submitRecurring(db, acc, rp.id, {}), /Reason is required/);
  assert.throws(() => RC.submitRecurring(db, cfo, rp.id, { reason: 'x' }), /Only accounts/);
  RC.submitRecurring(db, acc, rp.id, { reason: 'TEST amount corrected' });
  assert.equal(row(rp.id).approval, 'PENDING');

  // 4. rejected: back to accounts with the CFO's reason, still nothing due
  assert.throws(() => RC.decideChange(db, cfo, pendingNew(rp.id), { decision: 'REJECT' }), /reason/);
  RC.decideChange(db, cfo, pendingNew(rp.id), { decision: 'REJECT', note: 'TEST wait for the signed lease' });
  assert.deepEqual([row(rp.id).approval, row(rp.id).active, periods(rp.id)], ['NOT_APPROVED', 0, 0]);
  assert.equal(lastNote(acc).title, `${cfo.name} rejected your request: add the new recurring payment ${rp.code}`);

  // 5. sent again and approved: switched on, its due periods are created with the amount and split it has now
  RC.submitRecurring(db, acc, rp.id, { reason: 'TEST lease signed' });
  RC.decideChange(db, cfo, pendingNew(rp.id), { decision: 'APPROVE' });
  assert.deepEqual({ ...row(rp.id) }, { active: 1, approval: null, expected_amount_h: 110000 });
  assert.ok(periods(rp.id) > 0);
  assert.deepEqual(db.prepare('SELECT DISTINCT expected_amount_h a FROM payment_occurrences WHERE recurring_payment_id=?').all(rp.id).map((r) => r.a), [110000]);
  assert.equal(lastNote(acc).title, `${cfo.name} approved your request: add the new recurring payment ${rp.code}`);
  assert.match(db.prepare("SELECT summary FROM audit_log WHERE action='RECURRING_APPROVED' AND entity_id=?").get(rp.id).summary, new RegExp(`approved and switched on \\(asked by ${acc.name}\\)`));
  list = RC.listRecurring(db, acc, {});
  assert.deepEqual([list.summary.active, list.summary.waiting], [1, 0]);
  // from now on a change by accounts is a request again
  assert.ok(RC.updateRecurring(db, acc, rp.id, { ...rent, expected_amount: '1200', reason: 'TEST increase' }).request_id);
  assert.equal(row(rp.id).expected_amount_h, 110000);

  // 6. past periods: only when accounts asked for them, created from the start date on approval
  const old = RC.createRecurring(db, acc, { ...rent, name: 'TEST Water', start_date: RC.addMonths(D, -2), backfill: true, reason: 'TEST history' });
  const fresh = RC.createRecurring(db, acc, { ...rent, name: 'TEST Gas', start_date: RC.addMonths(D, -2), backfill: false, reason: 'TEST from now' });
  RC.decideChange(db, cfo, pendingNew(old.id), { decision: 'APPROVE' });
  RC.decideChange(db, cfo, pendingNew(fresh.id), { decision: 'APPROVE' });
  const first = (id) => db.prepare('SELECT MIN(scheduled_date) d FROM payment_occurrences WHERE recurring_payment_id=?').get(id).d;
  assert.equal(first(old.id), RC.addMonths(D, -2));
  assert.ok(first(fresh.id) >= D, 'no past period that was not asked for');

  // 7. the CFO can switch on one that was not approved (that is the approval); one added by the CFO is live at once
  const third = RC.createRecurring(db, acc, { ...rent, name: 'TEST Internet', reason: 'TEST' });
  RC.withdrawChange(db, acc, pendingNew(third.id));
  assert.throws(() => RC.setRecurringActive(db, acc, third.id, { active: true, reason: 'x' }), /Send it to the CFO/);
  RC.setRecurringActive(db, cfo, third.id, { active: true });
  assert.deepEqual([row(third.id).active, row(third.id).approval], [1, null]);
  assert.ok(periods(third.id) > 0);
  const own = RC.createRecurring(db, cfo, { ...rent, name: 'TEST Phone' });
  assert.deepEqual([row(own.id).active, row(own.id).approval, own.occurrences_created > 0], [1, null, true]);
  // nobody decides their own request, and a request is never decided twice
  const fourth = RC.createRecurring(db, acc, { ...rent, name: 'TEST Cleaning', reason: 'TEST' });
  const q4 = pendingNew(fourth.id);
  RC.decideChange(db, cfo, q4, { decision: 'APPROVE' });
  assert.throws(() => RC.decideChange(db, cfo, q4, { decision: 'APPROVE' }), /already been decided/);
});

test('upgrade: requests kept by the previous version get the new kind of request without losing their details', () => {
  const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
  const RC = require('../src/recurring');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wms-cr2-')), file = path.join(dir, 'wms.db');
  try {
    let { db } = openDb(file);
    const acc = db.prepare("SELECT * FROM users WHERE email='accounts'").get(), cfo = db.prepare("SELECT * FROM users WHERE email='cfo'").get();
    const cat = RC.listCategories(db, acc).categories[0].id;
    const base = { category_id: cat, frequency: 'MONTHLY', start_date: S.addDays(D, 3), payment_method: 'CASH', name: 'TEST Old', payment_type: 'FIXED', beneficiary: 'TEST Co', expected_amount: '100' };
    const rp = RC.createRecurring(db, cfo, base);
    RC.updateRecurring(db, acc, rp.id, { ...base, expected_amount: '150', reason: 'TEST price' });
    // put the table back the way the previous version had it: whole-payment requests, but no RECURRING_NEW
    db.exec(`PRAGMA foreign_keys = OFF;
      CREATE TABLE cr_old (id INTEGER PRIMARY KEY, type TEXT NOT NULL CHECK (type IN ('ADJUSTMENT','PAYMENT_REVERSAL','CANCEL','RECURRING_EDIT','RECURRING_OFF','RECURRING_ON','RECURRING_SPLIT')),
        occurrence_id INTEGER REFERENCES payment_occurrences(id), payment_id INTEGER REFERENCES occurrence_payments(id), amount_h INTEGER, reason TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','APPROVED','REJECTED','WITHDRAWN')), requested_by INTEGER NOT NULL REFERENCES users(id), requested_at TEXT NOT NULL,
        decided_by INTEGER REFERENCES users(id), decided_at TEXT, decision_note TEXT, recurring_payment_id INTEGER REFERENCES recurring_payments(id), details TEXT,
        CHECK (type LIKE 'RECURRING_%' OR occurrence_id IS NOT NULL), CHECK (type NOT LIKE 'RECURRING_%' OR (recurring_payment_id IS NOT NULL AND occurrence_id IS NULL)));
      INSERT INTO cr_old SELECT * FROM change_requests;
      DROP TABLE change_requests; ALTER TABLE cr_old RENAME TO change_requests; PRAGMA foreign_keys = ON;`);
    db.close();
    ({ db } = openDb(file));
    assert.match(db.prepare("SELECT sql FROM sqlite_master WHERE name='change_requests'").get().sql, /RECURRING_NEW/);
    const rows = RC.listChanges(db, cfo, {}).rows;
    assert.deepEqual(rows.map((q) => [q.type, q.recurring_payment_id, q.changes.map((c) => [c.k, c.before, c.after])]), [['RECURRING_EDIT', rp.id, [['expected_amount_h', 10000, 15000]]]]);
    RC.decideChange(db, cfo, rows[0].id, { decision: 'APPROVE' });
    assert.equal(db.prepare('SELECT expected_amount_h a FROM recurring_payments WHERE id=?').get(rp.id).a, 15000);
    // and the new kind works on the upgraded table
    const nw = RC.createRecurring(db, acc, { ...base, name: 'TEST New', reason: 'TEST' });
    assert.ok(nw.request_id);
    db.close();
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('Staff stage 4 — schedule builder, call center: days off and the day shift shared out under the rules, a draft until taken into use', () => {
  const ST = require('../src/staff'), SF = require('../src/stafffacts'), SC = require('../src/schedules'), SB = require('../src/schedbuild');
  const { db, acc, user } = setup();
  const admin = user('admin');
  for (const fn of [() => SB.buildOptions(db, acc, { kind: 'CALLCENTER' }), () => SB.buildSchedule(db, acc, { kind: 'CALLCENTER' }), () => SC.startUsing(db, acc, 1)]) assert.throws(fn, /Only the administrator/);
  // TEST DATA — not real people
  ST.importStaff(db, admin, { file_name: 'TEST.json', confirm: true, places: { callcenter: 0 }, rows: [1, 2, 3, 4, 5, 6, 7].map((n) => ({ staff_no: `TA-${n}`, name: `TEST Agent ${'ABCDEFG'[n - 1]}`, job_title: 'Call Center Agent', location: 'Call Center' })) });
  const sid = (no) => db.prepare('SELECT id FROM staff WHERE staff_no=?').get(no).id;
  for (const n of [1, 2, 3, 4, 5, 6, 7]) SF.saveFacts(db, admin, sid(`TA-${n}`), { scheduling: 'SCHEDULED', roles: ['AGENT'], shifts: ['DAY', 'EVENING'], day_off: n === 3 ? 'Sat' : 'ROTATING' });
  // the last schedule: one week, each agent with one day off
  const days = Array.from({ length: 7 }, (_, i) => S.addDays('2026-01-04', i)); // Sunday to Saturday
  const row = (off, ds) => Object.fromEntries(days.map((d, i) => [i, d]).filter(([i]) => i !== off).map(([i, d]) => [d, ds.includes(i) ? 'D' : 'N']));
  const cc = { agents: ['A1', 'A2', 'A3', 'A4', 'A6'], days, plan: { A1: row(1, [2, 6]), A2: row(2, [0, 3]), A3: row(6, [1]), A4: row(3, [4, 6]), A6: row(0, [1, 5]) } };
  const base = SC.importSchedule(db, admin, { plan: cc, agents: { A1: sid('TA-1'), A2: sid('TA-2'), A3: sid('TA-3'), A4: sid('TA-4'), A6: sid('TA-6') }, name: 'TEST call center', confirm: true }).id;
  ST.markLeft(db, admin, sid('TA-6'), { left_on: '2026-01-08' });
  const baseVersion = SC.getSchedule(db, admin, base).schedule.version;
  // what is missing is said, never guessed
  let r = SB.buildSchedule(db, admin, { kind: 'CALLCENTER', base_id: base, start: '2026-01-11', weeks: 2 });
  assert.equal(r.ready, false);
  assert.deepEqual(r.errors, ['Choose the agents for this schedule', 'Write how many agents work the day shift each day', 'Days off per week is not recorded in the rules. Record it under Staff → Rules first.']);
  assert.throws(() => SB.buildSchedule(db, admin, {}), /Choose what to build/);
  assert.throws(() => SB.buildSchedule(db, admin, { kind: 'BRANCH', base_id: base, start: '2026-01-11', weeks: 1 }), /same kind/);
  assert.throws(() => SB.buildSchedule(db, admin, { kind: 'CALLCENTER', start: '2026-01-11', weeks: 9 }), /Weeks must be a whole number from 1 to 8/);
  let o = SB.buildOptions(db, admin, { kind: 'CALLCENTER' });
  assert.deepEqual([o.base_id, o.start, o.weeks, o.day_need, o.day_need_from], [base, '2026-01-11', 1, 1, 'last']); // nothing recorded: what the last schedule did most days
  SF.saveRules(db, admin, { off_per_week: 1, no_off_days: ['Thu', 'Fri'], day_before_off: 'NO', fair_day: 'YES', max_days_in_row: 10 });
  SF.savePlace(db, admin, 'w:Call Center', { needs: { agent_day: 2 }, busy: { Sun: 3, Mon: 4, Tue: 3, Wed: 2, Sat: 1 } });
  o = SB.buildOptions(db, admin, { kind: 'CALLCENTER' });
  assert.deepEqual([o.day_need, o.day_need_from, o.busy.Mon], [2, 'facts', 4]);
  // who had fewer day shifts last time gets one more this time; leavers and new agents are not ticked
  assert.deepEqual(o.agents.map((a) => [a.staff_no, a.in_base, a.ticked, a.left, a.day_shifts_last, a.min_day]), [
    ['TA-1', true, true, false, 2, null], ['TA-2', true, true, false, 2, null], ['TA-3', true, true, false, 1, 2], ['TA-4', true, true, false, 2, null], ['TA-6', true, false, true, 2, null], ['TA-5', false, false, false, null, null], ['TA-7', false, false, false, null, null]]);
  const body = (extra = {}) => ({ kind: 'CALLCENTER', base_id: base, start: '2026-01-11', weeks: 2, day_need: 2, agents: ['TA-1', 'TA-2', 'TA-3', 'TA-4', 'TA-5', 'TA-7'].map((no) => ({ staff_id: sid(no), min_day: no === 'TA-3' ? 5 : null })), ...extra });
  assert.ok(SB.buildSchedule(db, admin, body({ agents: [{ staff_id: sid('TA-6') }] })).errors.includes('TA-6 is marked as left'));
  assert.ok(SB.buildSchedule(db, admin, body({ agents: [{ staff_id: sid('TA-1') }, { staff_id: sid('TA-1') }] })).errors.includes('TA-1 is chosen twice'));
  assert.ok(SB.buildSchedule(db, admin, body({ day_need: 9 })).errors.includes('More agents on the day shift than agents chosen'));
  r = SB.buildSchedule(db, admin, body());
  assert.deepEqual([r.ready, r.saved, r.days, r.end, r.summary.people.AGENT, r.summary.shifts, r.errors], [true, false, 14, '2026-01-24', 6, 72, []]);
  const rc = r.report.cc;
  assert.deepEqual(r.report.notes_cc, []);
  for (const a of rc.agents) {
    assert.ok(a.days_off.every((w) => w.length === 1 && !['Thu', 'Fri'].includes(w[0])), a.staff_no); // one day off a week, never Thursday or Friday
    assert.deepEqual([a.before_off, a.back_to_back, a.same_weekday, a.min_met], [0, 0, 0, true], a.staff_no);
    assert.ok(a.longest_run <= 10, a.staff_no);
  }
  const ag = (no) => rc.agents.find((a) => a.staff_no === no);
  assert.deepEqual(ag('TA-3').days_off, [['Sat'], ['Sat']]); assert.ok(ag('TA-3').day_shifts >= 5); // the carry-over: more than the others' share
  assert.notDeepEqual(ag('TA-1').days_off[0], ['Mon']); assert.notDeepEqual(ag('TA-2').days_off[0], ['Tue']); assert.notDeepEqual(ag('TA-4').days_off[0], ['Wed']); // not the same weekday as last week
  assert.equal(rc.agents.reduce((s, a) => s + a.day_shifts, 0), 28);
  assert.deepEqual(SB.buildSchedule(db, admin, body()).report, r.report); // the same choices give the same draft
  // the strict rule: never the same weekday twice and never two day shifts in a row
  SF.saveRules(db, admin, { off_per_week: 1, no_off_days: ['Thu', 'Fri'], day_before_off: 'NO', fair_day: 'STRICT', max_days_in_row: 10 });
  for (const a of SB.buildSchedule(db, admin, body()).report.cc.agents) assert.deepEqual([a.back_to_back, a.same_weekday, a.min_met], [0, 0, true], a.staff_no);
  assert.throws(() => SF.saveRules(db, admin, { fair_day: 'MAYBE' }), /Invalid rule/);
  SF.saveRules(db, admin, { off_per_week: 1, no_off_days: ['Thu', 'Fri'], day_before_off: 'NO', fair_day: 'YES', max_days_in_row: 10 });
  // saved as a draft: seen and changed like any schedule, not in use yet
  const one = SB.buildSchedule(db, admin, body({ confirm: true, name: 'TEST next call center' }));
  assert.equal(one.saved, true);
  let g = SC.getSchedule(db, admin, one.id);
  assert.deepEqual([g.schedule.name, g.schedule.draft, g.schedule.version, g.schedule.status, g.days.length, g.people.length, g.build.weeks, g.build.base.id, g.build.report.cc.agents.length], ['TEST next call center', true, 1, 'ACTIVE', 14, 6, 2, base, 6]);
  const perDay = new Map(); for (const s of g.shifts) if (s.kind === 'D') perDay.set(s.day, (perDay.get(s.day) || 0) + 1);
  assert.deepEqual([perDay.size, [...new Set(perDay.values())]], [14, [2]]);
  assert.ok(!g.shifts.some((s) => s.staff_id === sid('TA-1') && s.day === '2026-01-11' && s.kind === 'D')); // a day shift on the last day before: not again the next day
  assert.ok(!g.shifts.some((s) => s.staff_id === sid('TA-3') && ['2026-01-17', '2026-01-24'].includes(s.day)));
  assert.match(SC.listChanges(db, admin, one.id).changes[0].text, /^Draft made by the schedule builder from "TEST call center"/);
  assert.equal(SC.listSchedules(db, admin).schedules.find((s) => s.id === one.id).draft, true);
  assert.throws(() => SB.buildSchedule(db, admin, body({ confirm: true, day_need: 9 })), /cannot be saved yet/);
  // drafts never block each other; only one schedule for the same days can be in use
  const two = SB.buildSchedule(db, admin, body({ confirm: true })).id;
  assert.equal(SC.startUsing(db, admin, one.id).version, 2);
  g = SC.getSchedule(db, admin, one.id); assert.deepEqual([g.schedule.draft, g.schedule.version], [false, 2]);
  assert.match(SC.listChanges(db, admin, one.id).changes[0].text, /Taken into use/);
  assert.throws(() => SC.startUsing(db, admin, one.id), /already in use/);
  assert.throws(() => SC.startUsing(db, admin, two), /Another schedule for these days is in use/);
  SC.setArchived(db, admin, two, { archived: true });
  assert.equal(SC.getSchedule(db, admin, base).schedule.version, baseVersion); // the last schedule is not touched
  const au = db.prepare("SELECT action, summary FROM audit_log WHERE entity='staff_schedule'").all();
  assert.ok(au.some((a) => a.action === 'SCHEDULE_BUILT') && au.some((a) => a.action === 'SCHEDULE_STARTED'));
  assert.ok(!au.some((a) => /TEST Agent/.test(a.summary)));
  // an agent on approved leave gets no shifts on those days, and they are not shown as the week's days off
  db.prepare("INSERT INTO hr_requests (kind, staff_id, status, data, created_by, created_at, updated_at) VALUES ('LEAVE',?,'APPROVED',?,?,?,?)").run(sid('TA-1'), JSON.stringify({ start_date: '2026-01-11', end_date: '2026-01-17', days: 7 }), admin.id, S.now(), S.now());
  const lv = SB.buildSchedule(db, admin, body({ confirm: true, name: 'TEST leave' })), lg = SC.getSchedule(db, admin, lv.id);
  assert.deepEqual(lg.shifts.filter((x) => x.staff_id === sid('TA-1') && x.day <= '2026-01-17'), []);
  assert.ok(lg.shifts.some((x) => x.staff_id === sid('TA-1')));
  assert.ok(lv.report.cc.agents.find((a) => a.staff_no === 'TA-1').days_off[0].length <= 1);
  assert.equal(lv.report.on_leave.length, 1);
});

test('Staff stage 4 — schedule builder, branches: own shifts carried on, day off moved, leavers dropped, covers, support services, Thursday and Friday support', () => {
  const ST = require('../src/staff'), SF = require('../src/stafffacts'), SC = require('../src/schedules'), SB = require('../src/schedbuild');
  const { db, user } = setup();
  const admin = user('admin');
  const [b0, b1, b2] = db.prepare('SELECT id, branch_name FROM branches ORDER BY id').all();
  // TEST DATA — not real people
  const C = 'Cashier', SS = 'Support Services';
  ST.importStaff(db, admin, { file_name: 'TEST.json', confirm: true, rows: [['TC-1', C, b0], ['TC-2', C, b1], ['TC-3', C, b0], ['TL-1', C, b2], ['TR-1', C, b0], ['TN-1', C, b1], ['TK-1', 'Kitchen Worker', b2], ['TS-1', SS, b0], ['TS-2', SS, b1]]
    .map(([no, j, b], n) => ({ staff_no: no, name: `TEST Person ${n + 1}`, job_title: j, location: b.branch_name })) });
  const sid = (no) => db.prepare('SELECT id FROM staff WHERE staff_no=?').get(no).id;
  const fx = (no, f) => SF.saveFacts(db, admin, sid(no), { scheduling: 'SCHEDULED', ...f });
  fx('TC-1', { roles: ['CASHIER'], shifts: ['DAY'], day_off: 'Sat' });
  fx('TC-2', { roles: ['CASHIER'], shifts: ['EVENING'], day_off: 'Mon' });
  fx('TC-3', { roles: ['CASHIER'], shifts: ['EVENING'], day_off: 'Tue' }); // was Wednesday in the last schedule
  fx('TR-1', { roles: ['CASHIER'], shifts: ['DAY', 'EVENING'], day_off: 'Sun', relief: 'YES', pref: [`b${b0.id}`, `b${b1.id}`], cover: [`b${b0.id}`, `b${b1.id}`] });
  fx('TN-1', { roles: ['CASHIER'], shifts: ['EVENING'] }); // no day off recorded
  SF.saveFacts(db, admin, sid('TK-1'), { roles: ['KITCHEN', 'CASHIER'] }); // shifts and branches not recorded
  fx('TS-1', { roles: ['SUPPORT'], shifts: ['EVENING'], day_off: 'Sat', pref: [`b${b0.id}`, `b${b1.id}`] });
  fx('TS-2', { scheduling: 'LEAVE', roles: ['SUPPORT'], shifts: ['EVENING'], day_off: 'Sun', pref: [`b${b1.id}`] });
  // the last schedule: one week
  const days = Array.from({ length: 7 }, (_, i) => S.addDays('2026-01-04', i)), Dt = '12:00-17:00', E = '17:00-01:00';
  const all = (off, kind, b, t) => Object.fromEntries(days.filter((_, i) => i !== off).map((d) => [d, [[kind, b.branch_name, t, '']]]));
  const plan = { days, version: 3, branches: [{ name: b0.branch_name, two: true }, { name: b1.branch_name, two: false }, { name: b2.branch_name, two: false }],
    jobs: { Cashier: { people: ['TC-1', 'TC-2', 'TC-3', 'TL-1', 'TK-1'].map((no) => ({ no, name: 'x', hours: 8 })),
      cells: { 'TC-1': all(6, 'D', b0, Dt), 'TC-2': all(1, 'N', b1, E), 'TC-3': all(3, 'N', b0, E), 'TL-1': all(0, 'N', b2, E), 'TK-1': { [days[0]]: [['N', b2.branch_name, E, "covers TL-1's day off"]] } } },
    'Support Services': { people: ['TS-1', 'TS-2'].map((no) => ({ no, name: 'x', hours: 8 })), needed: [b0.branch_name, b1.branch_name], cells: { 'TS-1': all(6, 'N', b0, E), 'TS-2': all(0, 'N', b1, E) } } } };
  const base = SC.importSchedule(db, admin, { plan, file_name: 'TEST plan.json', name: 'TEST branches', confirm: true }).id;
  ST.markLeft(db, admin, sid('TL-1'), { left_on: '2026-01-08' });
  assert.ok(SB.buildSchedule(db, admin, { kind: 'BRANCH', start: '2026-01-11', weeks: 1 }).errors.some((e) => /There are no branches to plan for/.test(e)));
  SF.savePlace(db, admin, `b${b0.id}`, { shift_pattern: 'TWO', ss_rank: 1 });
  SF.savePlace(db, admin, `b${b1.id}`, { shift_pattern: 'EVENING', ss_rank: 2 });
  SF.saveRules(db, admin, { off_per_week: 1, no_off_days: ['Thu', 'Fri'], min_rest_hours: 8, max_days_in_row: 6, kw_cashier: 'NEED_SS', day_start: '12:00', day_end: '17:00', eve_start: '17:00', eve_end: '01:00' });
  const o = SB.buildOptions(db, admin, {});
  assert.deepEqual([o.kind, o.base_id, o.start, o.weeks, o.standby_days], ['BRANCH', base, '2026-01-11', 1, ['Thu', 'Fri']]);
  const body = { kind: 'BRANCH', base_id: base, start: '2026-01-11', weeks: 2 };
  const r = SB.buildSchedule(db, admin, body), rp = r.report;
  assert.deepEqual([r.ready, r.days, r.summary.people, r.summary.places], [true, 14, { CASHIER: 5, SUPPORT: 1, AGENT: 0 }, 3]);
  assert.deepEqual(rp.dropped.map((x) => [x.staff_no, x.why]), [['TL-1', 'LEFT'], ['TS-2', 'LEAVE']]);
  assert.deepEqual(rp.moved.map((x) => [x.staff_no, x.from, x.to]), [['TC-3', ['Wed'], 'Tue']]);
  assert.deepEqual(rp.not_placed.map((x) => [x.staff_no, x.missing]), [['TN-1', ['DAY_OFF']]]);
  assert.deepEqual(rp.fallback.map((x) => [x.staff_no, x.what]), [['TK-1', ['SHIFTS', 'BRANCHES']]]);
  assert.deepEqual([rp.rule_gaps, rp.open, rp.few_offs, rp.long_runs, rp.as_support], [['DOUBLE'], [], [], [], 4]);
  assert.deepEqual(rp.covers.map((c) => [c.staff_no, c.covers, c.kitchen]), [['TK-1', 14, true], ['TR-1', 6, false]]);
  assert.deepEqual([r.summary.gaps, r.summary.support_open, r.summary.support_total, r.summary.kitchen_nights], [0, 12, 28, 14]);
  assert.deepEqual(SB.buildSchedule(db, admin, body).report, rp); // the same choices give the same draft
  assert.equal(SB.buildSchedule(db, admin, { ...body, standby_days: [] }).report.as_support, 0);
  assert.throws(() => SB.buildSchedule(db, admin, { ...body, standby_days: ['Someday'] }), /Invalid days/);
  // saved: every shift as worked out
  const one = SB.buildSchedule(db, admin, { ...body, confirm: true });
  const g = SC.getSchedule(db, admin, one.id);
  const at = (no, day) => g.shifts.filter((s) => s.staff_id === sid(no) && s.day === day).map((s) => [s.job, s.kind, s.place_label, s.from, s.note]);
  assert.deepEqual(g.people.map((p) => [p.job, p.staff_no]), [['CASHIER', 'TC-1'], ['CASHIER', 'TC-2'], ['CASHIER', 'TC-3'], ['CASHIER', 'TK-1'], ['CASHIER', 'TR-1'], ['SUPPORT', 'TS-1']]);
  assert.deepEqual([at('TC-3', '2026-01-13'), at('TC-3', '2026-01-14')], [[], [['CASHIER', 'N', b0.branch_name, '17:00', null]]]); // the day off moved to Tuesday
  assert.deepEqual([at('TC-1', '2026-01-17'), at('TC-1', '2026-01-18')], [[], [['CASHIER', 'D', b0.branch_name, '12:00', null]]]);
  assert.deepEqual(['2026-01-11', '2026-01-12', '2026-01-13', '2026-01-14', '2026-01-15', '2026-01-16', '2026-01-17'].map((d) => at('TR-1', d)), [[],
    [['CASHIER', 'N', b1.branch_name, '17:00', "covers TC-2's day off"]], [['CASHIER', 'N', b0.branch_name, '17:00', "covers TC-3's day off"]], [['CASHIER', 'SB', null, null, null]],
    [['CASHIER', 'SP', b1.branch_name, '17:00', null]], [['CASHIER', 'SP', b1.branch_name, '17:00', null]], [['CASHIER', 'D', b0.branch_name, '12:00', "covers TC-1's day off"]]]);
  assert.deepEqual(at('TK-1', '2026-01-20'), [['CASHIER', 'N', b2.branch_name, '17:00', 'covers an open shift (the branch needs support services)']]);
  assert.deepEqual([at('TS-1', '2026-01-15'), at('TS-1', '2026-01-17')], [[['SUPPORT', 'N', b0.branch_name, '17:00', null]], []]);
  assert.deepEqual([g.look.gaps.length, g.look.support_open.length, g.look.kitchen_nights.length, g.schedule.draft], [0, 12, 14, true]);
  // a branch's evening a person never works: no support shift there, no stand-by support shift there, and a
  // regular cashier whose own shift it would be is not placed (said why)
  fx('TS-1', { roles: ['SUPPORT'], shifts: ['EVENING'], day_off: 'Sat', pref: [`b${b0.id}`, `b${b1.id}`], never: [`b${b0.id}|N`] });
  fx('TR-1', { roles: ['CASHIER'], shifts: ['DAY', 'EVENING'], day_off: 'Sun', relief: 'YES', pref: [`b${b0.id}`, `b${b1.id}`], cover: [`b${b0.id}`, `b${b1.id}`], never: [`b${b1.id}|N`] });
  fx('TN-1', { roles: ['CASHIER'], shifts: ['EVENING'], day_off: 'Mon', never: [`b${b1.id}|N`] });
  const nv = SC.getSchedule(db, admin, SB.buildSchedule(db, admin, { ...body, confirm: true }).id);
  const nvAt = (no, b, kinds) => nv.shifts.filter((s) => s.staff_id === sid(no) && s.place_label === b.branch_name && kinds.includes(s.kind)).length;
  assert.deepEqual([nvAt('TS-1', b0, ['N']), nvAt('TR-1', b1, ['N', 'SP', 'DN'])], [0, 0]);
  assert.ok(nvAt('TS-1', b1, ['N']) > 0);
  assert.deepEqual(SB.buildSchedule(db, admin, body).report.not_placed.map((x) => [x.staff_no, x.missing]), [['TN-1', ['NEVER_HOME']]]);
  fx('TS-1', { roles: ['SUPPORT'], shifts: ['EVENING'], day_off: 'Sat', pref: [`b${b0.id}`, `b${b1.id}`] });
  fx('TR-1', { roles: ['CASHIER'], shifts: ['DAY', 'EVENING'], day_off: 'Sun', relief: 'YES', pref: [`b${b0.id}`, `b${b1.id}`], cover: [`b${b0.id}`, `b${b1.id}`] });
  fx('TN-1', { roles: ['CASHIER'], shifts: ['EVENING'] });
  // approved leave: no shifts on those days, someone covers, and the draft says so; the next draft brings them back
  const onLeave = (no, from, to) => Number(db.prepare("INSERT INTO hr_requests (kind, staff_id, status, data, created_by, created_at, updated_at) VALUES ('LEAVE',?,'APPROVED',?,?,?,?)").run(sid(no), JSON.stringify({ start_date: from, end_date: to, days: 7 }), admin.id, S.now(), S.now()).lastInsertRowid);
  const lv = onLeave('TC-3', '2026-01-11', '2026-01-17');
  assert.equal(SC.getSchedule(db, admin, one.id).look.on_leave.length, 6, 'the draft made before the leave points at the shifts');
  const lvDraft = SB.buildSchedule(db, admin, { ...body, weeks: 1, confirm: true });
  assert.deepEqual(lvDraft.report.on_leave.map((x) => [x.staff_no, x.from, x.to]), [['TC-3', '2026-01-11', '2026-01-17']]);
  const lg = SC.getSchedule(db, admin, lvDraft.id);
  assert.equal(lg.shifts.filter((x) => x.staff_id === sid('TC-3')).length, 0);
  assert.equal(lg.look.on_leave.length, 0);
  assert.ok(SC.saveDay(db, admin, lvDraft.id, { job: 'CASHIER', staff_id: sid('TC-1'), day: '2026-01-12', shifts: [] }).changed);
  const back = SB.buildSchedule(db, admin, { kind: 'BRANCH', base_id: lvDraft.id, start: '2026-01-18', weeks: 1 });
  assert.ok(back.report.added.some((x) => x.staff_no === 'TC-3') && !back.report.on_leave.length, 'back from leave: placed again from the facts');
  db.prepare("UPDATE hr_requests SET status='CANCELLED' WHERE id=?").run(lv);
  // a closed branch is left out and said
  db.prepare('UPDATE branches SET active=0 WHERE id=?').run(b2.id);
  const r2 = SB.buildSchedule(db, admin, body);
  assert.deepEqual([r2.report.closed, r2.summary.places], [[b2.branch_name], 2]);
});

test('Staff stage 4 — schedule builder: a recorded cover order decides who fills a gap, and a branch shift a person never works is never given', () => {
  const ST = require('../src/staff'), SF = require('../src/stafffacts'), SB = require('../src/schedbuild'), SC = require('../src/schedules');
  const { db, user } = setup();
  const admin = user('admin');
  const [b0, b1, b2] = db.prepare('SELECT id, branch_name FROM branches ORDER BY id').all();
  // TEST DATA — not real people
  ST.importStaff(db, admin, { file_name: 'TEST.json', confirm: true, rows: [['TC-1', b0], ['TC-2', b1], ['TC-3', b2], ['TC-4', b0], ['TR-1', b1], ['TR-2', b2]]
    .map(([no, b], n) => ({ staff_no: no, name: `TEST Person ${n + 1}`, job_title: 'Cashier', location: b.branch_name })) });
  const sid = (no) => db.prepare('SELECT id FROM staff WHERE staff_no=?').get(no).id;
  const fx = (no, f) => SF.saveFacts(db, admin, sid(no), { scheduling: 'SCHEDULED', roles: ['CASHIER'], ...f });
  fx('TC-1', { shifts: ['DAY'], day_off: 'Sat' });
  fx('TC-2', { shifts: ['EVENING'], day_off: 'Mon' });
  fx('TC-3', { shifts: ['EVENING'], day_off: 'Tue' });
  fx('TC-4', { shifts: ['EVENING'], day_off: 'Wed' });
  fx('TR-1', { shifts: ['DAY', 'EVENING'], day_off: 'Sun', relief: 'ONLY', pref: [`b${b1.id}`], cover: [`b${b0.id}`, `b${b1.id}`, `b${b2.id}`] });
  fx('TR-2', { shifts: ['EVENING'], day_off: 'Wed', relief: 'ONLY', pref: [`b${b2.id}`, `b${b1.id}`], cover: [`b${b0.id}`, `b${b1.id}`, `b${b2.id}`] });
  SF.savePlace(db, admin, `b${b0.id}`, { shift_pattern: 'TWO' });
  SF.savePlace(db, admin, `b${b1.id}`, { shift_pattern: 'EVENING' });
  SF.savePlace(db, admin, `b${b2.id}`, { shift_pattern: 'EVENING' });
  SF.saveRules(db, admin, { off_per_week: 1, no_off_days: ['Thu', 'Fri'], kw_cashier: 'NO', double: 'NO', day_start: '12:00', day_end: '17:00', eve_start: '17:00', eve_end: '01:00' });
  const body = { kind: 'BRANCH', start: '2026-01-11', weeks: 1 };
  const coverOf = (day, b, kind) => { const g = SC.getSchedule(db, admin, SB.buildSchedule(db, admin, { ...body, confirm: true }).id); return g.shifts.filter((s) => s.day === day && s.place_label === b.branch_name && s.kind === kind && s.note).map((s) => g.people.find((p) => p.staff_id === s.staff_id).staff_no); };
  // no cover order: the relief whose first preferred branch it is
  assert.deepEqual(coverOf('2026-01-12', b1, 'N'), ['TR-1']);
  assert.deepEqual(coverOf('2026-01-17', b0, 'D'), ['TR-1']);
  // a cover order: the first in that order among those who prefer the branch
  fx('TR-2', { shifts: ['EVENING'], day_off: 'Wed', relief: 'ONLY', cover_rank: 1, pref: [`b${b2.id}`, `b${b1.id}`], cover: [`b${b0.id}`, `b${b1.id}`, `b${b2.id}`] });
  fx('TR-1', { shifts: ['DAY', 'EVENING'], day_off: 'Sun', relief: 'ONLY', cover_rank: 2, never: [`b${b0.id}|D`], pref: [`b${b1.id}`], cover: [`b${b0.id}`, `b${b1.id}`, `b${b2.id}`] });
  const f = SF.getFacts(db, admin, sid('TR-1')).facts;
  assert.deepEqual([f.cover_rank, f.never.map((x) => [x.branch_id, x.shift])], [2, [[b0.id, 'D']]]);
  assert.deepEqual(coverOf('2026-01-12', b1, 'N'), ['TR-2']);
  // the branch shift TR-1 never works stays open rather than given to TR-1
  assert.deepEqual(coverOf('2026-01-17', b0, 'D'), []);
  assert.ok(SB.buildSchedule(db, admin, body).look.gaps.some((x) => x.day === '2026-01-17' && x.label === b0.branch_name));
  assert.throws(() => fx('TR-1', { never: [`b${b0.id}|X`] }), /Invalid shift/);
  assert.throws(() => fx('TR-1', { never: ['w:Call Center|D'] }), /Only a branch/);
  assert.throws(() => fx('TR-1', { cover_rank: 0 }), /Cover order must be a whole number/);
  const au = db.prepare("SELECT details FROM audit_log WHERE action='STAFF_FACTS_CHANGED' ORDER BY id DESC LIMIT 1").get();
  assert.match(au.details, /Branch shifts they never work/);
});

test('cars by section: switched-off drivers are not used, the stop number stays, a category change keeps the pick sheet whole', () => {
  const { db, mgr, user } = setup();
  const admin = user('admin'), jish = user('jish');
  const T = S.addDays(S.today(), 1);
  const items = db.prepare("SELECT id, category FROM items WHERE warehouse_id=1 AND active=1 AND orderable=1 AND category IN ('Frozen Items','Beverages') ORDER BY category, sort_order").all();
  const bev = items.find((i) => i.category === 'Beverages'), frozen = items.filter((i) => i.category === 'Frozen Items').slice(0, 2);
  const o = S.saveDayOrder(db, jish, { date: T, submit: true, lines: [bev, ...frozen].map((i) => ({ item_id: i.id, quantity: 2 })) }).parts.find((p) => p.order).order.id;
  S.acceptOrder(db, mgr, o, { lines: [] });
  const secs = () => Object.fromEntries(S.getOrder(db, mgr, o).sections.map((x) => [x.section, x]));
  // the usual car of Frozen is a driver who has left; the branch's usual driver takes over
  S.setSectionDriver(db, mgr, { section: 'Frozen Items', driver_id: 1 });
  db.prepare('UPDATE drivers SET active=0 WHERE id=1').run();
  db.prepare('UPDATE branches SET default_driver_id=2, default_sequence=NULL WHERE id=?').run(jish.branch_id);
  S.applyDefaultRoutes(db, mgr, T);
  assert.deepEqual(Object.values(secs()).map((x) => x.driver_id), [2, 2]);
  S.assignSections(db, mgr, { order_id: o, driver_id: null });
  db.prepare('UPDATE branches SET default_driver_id=1 WHERE id=?').run(jish.branch_id);
  assert.equal(S.applyDefaultRoutes(db, mgr, T).assigned, 0);
  // the same car chosen again keeps its stop number
  S.assignSections(db, mgr, { order_id: o, section: 'Frozen Items', driver_id: 2, sequence: 1 });
  S.assignSections(db, mgr, { order_id: o, section: 'Beverages', driver_id: 3 });
  S.assignSections(db, mgr, { order_id: o, section: 'Frozen Items', driver_id: 2 });
  assert.equal(secs()['Frozen Items'].sequence, 1);
  // one frozen item moves to another category: it stays in the same car, and every line is on a pick sheet
  require('../src/admin').updateItem(db, admin, frozen[0].id, { category: 'TEST Section' });
  assert.equal(secs()['TEST Section'].driver_id, 2);
  assert.equal(secs()['Frozen Items'].driver_id, 2);
  assert.equal(S.getOrder(db, mgr, o).status, 'ASSIGNED');
  const onSheet = () => S.picking(db, mgr, T).drivers.flatMap((d) => d.item_totals.map((x) => x.item_id));
  assert.deepEqual(onSheet().sort((a, b) => a - b), [bev, ...frozen].map((i) => i.id).sort((a, b) => a - b));
  // a loaded section is left as it is
  S.dispatch(db, mgr, { driver_id: 3, date: T });
  require('../src/admin').updateItem(db, admin, bev.id, { category: 'TEST Section 2' });
  assert.ok(secs().Beverages.loaded_at);
  assert.equal(secs()['TEST Section 2'], undefined);
  // half loaded: moving an item into a loaded section, or out of one into a waiting one, is refused and changes nothing
  const upd = require('../src/admin').updateItem;
  db.prepare("UPDATE items SET category='Beverages' WHERE id=?").run(bev.id);
  assert.throws(() => upd(db, admin, frozen[1].id, { category: 'Beverages' }), /being loaded/);
  assert.throws(() => upd(db, admin, bev.id, { category: 'Frozen Items' }), /being loaded/);
  assert.equal(db.prepare('SELECT category FROM items WHERE id=?').get(frozen[1].id).category, 'Frozen Items');
  assert.equal(secs()['Frozen Items'].loaded_at, null);
  assert.equal(S.getOrder(db, mgr, o).status, 'ASSIGNED');
});
