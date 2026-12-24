'use strict';
// Supplier score: worked out from purchase orders, deliveries, quotations and goods returned. Nothing is typed for it.
// All suppliers, items and prices are made up and marked TEST.
const test = require('node:test');
const assert = require('node:assert/strict');
const { openDb } = require('../src/db');
const S = require('../src/services');
const P = require('../src/purchasing');
const Q = require('../src/quotes');
const SS = require('../src/supplierscore');
const SA = require('../src/supplieraccounts');

const day = (n) => new Date(Date.parse(`${S.today()}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
function setup() {
  const { db } = openDb(':memory:');
  const user = (email) => db.prepare('SELECT * FROM users WHERE email=?').get(email);
  const items = (wh) => db.prepare('SELECT * FROM items WHERE warehouse_id=? AND active=1 ORDER BY sort_order LIMIT 4').all(wh);
  return { db, wh: user('warehouse'), fac: user('factory'), admin: user('admin'), acc: user('accounts'), branch: user('branch1') || db.prepare("SELECT * FROM users WHERE role='BRANCH' LIMIT 1").get(), W: items(1), F: items(2) };
}
// An approved purchase order that was due `due` days from today (negative = in the past).
function order(c, user, name, due, lines, quote) {
  const po = P.savePO(c.db, user, { supplier_name: name, expected_date: S.today(), lines: lines.map(([it, q, price]) => ({ item_id: it.id, quantity: q, unit_price: price })), place: true, quote_id: quote });
  assert.equal(po.status, 'APPROVED');
  c.db.prepare('UPDATE purchase_orders SET expected_date=? WHERE id=?').run(day(due), po.id);
  return po;
}
// A delivery against it, `at` days from today, with the price the supplier charged.
function deliver(c, user, po, at, lines) {
  const r = P.receivePO(c.db, user, po.id, { date: S.today(), lines: lines.map(([it, q, price]) => ({ item_id: it.id, quantity: q, unit_price: price })) });
  c.db.prepare('UPDATE supplier_receipts SET received_date=? WHERE id=?').run(day(at), r.receipt_id);
  return r;
}
const sup = (c, name) => c.db.prepare('SELECT * FROM suppliers WHERE supplier_name=?').get(name);
const row = (c, user, name) => SS.listScores(c.db, user).suppliers.find((s) => s.supplier_name === name);

test('supplier score: late orders, short lines, prices above the agreed price and returns each take points', () => {
  const c = setup(), [a, b, x] = c.W;
  // TEST Good: three orders, all on time, in full, at the agreed price
  for (const due of [-30, -20, -10]) { const po = order(c, c.wh, 'TEST Good', due, [[a, 10, '5.00'], [b, 4, '2.00']]); deliver(c, c.wh, po, due - 1, [[a, 10, '5.00'], [b, 4, '2.00']]); }
  let g = row(c, c.wh, 'TEST Good');
  assert.deepEqual([g.score, g.orders_due, g.orders_late, g.lines, g.lines_short, g.priced_lines, g.lines_over, g.deliveries], [100, 3, 0, 6, 0, 6, 0, 3]);
  assert.deepEqual(g.lost, { late: 0, short: 0, price: 0, returned: 0 });

  // TEST Slow: four orders. One late, one never delivered, one short and charged more, one fine.
  const p1 = order(c, c.wh, 'TEST Slow', -40, [[a, 10, '5.00']]); deliver(c, c.wh, p1, -37, [[a, 10, '5.00']]);           // 3 days late
  order(c, c.wh, 'TEST Slow', -5, [[a, 10, '5.00']]);                                                                     // nothing came
  const p3 = order(c, c.wh, 'TEST Slow', -15, [[a, 10, '5.00'], [b, 10, '2.00']]); deliver(c, c.wh, p3, -15, [[a, 10, '5.50'], [b, 6, '2.00']]);   // on the day; b short; a charged 0.50 more
  const p4 = order(c, c.wh, 'TEST Slow', -8, [[x, 5, '1.00']]); deliver(c, c.wh, p4, -9, [[x, 5, '1.00']]);
  order(c, c.wh, 'TEST Slow', 4, [[x, 5, '1.00']]);                                                                       // not due yet: not counted
  let s = row(c, c.wh, 'TEST Slow');
  assert.deepEqual([s.orders_due, s.orders_late, s.lines, s.lines_short, s.priced_lines, s.lines_over, s.extra_h, s.deliveries], [4, 2, 4, 1, 4, 1, 500, 3]);
  assert.deepEqual(s.lost, { late: 20, short: 6, price: 5, returned: 0 });
  assert.equal(s.score, 69);

  // goods sent back: 2 of the 31 units received is 6.5%, above the 5% that takes all 15 points
  P.addAdjustment(c.db, c.wh, { kind: 'SUPPLIER_RETURN', date: S.today(), reason: 'QUALITY', supplier_id: sup(c, 'TEST Slow').id, lines: [{ item_id: a.id, quantity: 2 }] });
  s = row(c, c.wh, 'TEST Slow');
  assert.deepEqual([s.units_received, s.units_returned, s.returned_pct, s.lost.returned, s.score], [31, 2, 6.5, 15, 54]);

  // best first; a supplier with too little to judge has no score and comes after the scored ones
  order(c, c.wh, 'TEST New', -3, [[a, 1, '5.00']]);
  const list = SS.listScores(c.db, c.admin);
  const named = list.suppliers.filter((r) => r.supplier_name.startsWith('TEST ')).map((r) => [r.supplier_name, r.score]);
  assert.deepEqual(named, [['TEST Good', 100], ['TEST Slow', 54], ['TEST New', null]]);
  assert.equal(row(c, c.admin, 'TEST New').orders_late, 1, 'the figures are still shown');
  assert.deepEqual([list.rules.days, list.rules.min_base, list.rules.max.late, list.own_department], [180, 3, 40, false]);
  assert.equal(list.from, day(-179));

  // the detail: what is behind the score
  const d = SS.getScore(c.db, c.acc, sup(c, 'TEST Slow').id);
  assert.equal(d.supplier.score, 54);
  assert.deepEqual(d.orders.map((o) => [o.expected_date, o.late, o.days_late, o.lines_short]), [[day(-5), true, 5, 0], [day(-8), false, 0, 0], [day(-15), false, 0, 1], [day(-40), true, 3, 0]]);
  assert.deepEqual(d.price_differences.map((p) => [p.item_code, p.quantity, p.agreed_h, p.charged_h, p.extra_h]), [[a.item_code, 10, 500, 550, 500]]);
  assert.deepEqual(d.returns.map((r) => [r.item_code, r.quantity, r.reason]), [[a.item_code, 2, 'QUALITY']]);
  assert.throws(() => SS.getScore(c.db, c.admin, 999999), /Supplier not found/);
});

test('supplier score: the quotation price is the agreed price, old orders drop out, and who sees what', () => {
  const c = setup(), [a] = c.W, [f] = c.F;
  // the supplier quoted 4.00; the order was written at 4.50 and charged at 4.50: above what was agreed
  Q.setItemSuppliers(c.db, c.wh, a.id, { suppliers: [{ supplier_name: 'TEST Quote', whatsapp: '0501112222' }] });
  for (const due of [-12, -11, -10]) {
    const quote = c.db.prepare("INSERT INTO quote_requests (number, warehouse_id, supplier_id, status, created_by, created_at, quoted_at) VALUES (?, 1, ?, 'QUOTED', ?, ?, ?) RETURNING id")
      .get(`RFQ-TEST-${due}`, sup(c, 'TEST Quote').id, c.wh.id, S.now(), S.now()).id;
    c.db.prepare('INSERT INTO quote_request_items (quote_id, item_id, quantity, unit_price_h) VALUES (?, ?, 10, 400)').run(quote, a.id);
    const po = order(c, c.wh, 'TEST Quote', due, [[a, 10, '4.50']], quote);
    assert.equal(c.db.prepare('SELECT po_id FROM quote_requests WHERE id=?').get(quote).po_id, po.id);
    deliver(c, c.wh, po, due, [[a, 10, '4.50']]);
  }
  const q = row(c, c.wh, 'TEST Quote');
  assert.deepEqual([q.priced_lines, q.lines_over, q.extra_h, q.lost.price, q.score], [3, 3, 1500, 20, 80]);
  assert.equal(SS.getScore(c.db, c.wh, sup(c, 'TEST Quote').id).orders.every((o) => o.from_quotation), true);

  // an order due more than 180 days ago is no longer counted
  const old = order(c, c.wh, 'TEST Quote', -200, [[a, 1, '4.00']]);
  assert.equal(row(c, c.wh, 'TEST Quote').orders_due, 3);
  assert.ok(old.id);

  // the factory's orders with the same supplier: the warehouse manager does not see them, the administrator sees both
  for (const due of [-9, -8, -7]) order(c, c.fac, 'TEST Quote', due, [[f, 2, '3.00']]);
  assert.equal(row(c, c.wh, 'TEST Quote').orders_due, 3);
  assert.deepEqual([row(c, c.fac, 'TEST Quote').orders_due, row(c, c.fac, 'TEST Quote').orders_late, row(c, c.fac, 'TEST Quote').score], [3, 3, 60]);
  assert.equal(SS.listScores(c.db, c.fac).own_department, true);
  const all = row(c, c.admin, 'TEST Quote');
  assert.deepEqual([all.orders_due, all.orders_late, all.lost.late, all.lost.price, all.score], [6, 3, 20, 20, 60]);

  // the same score beside the supplier on other screens
  const sid = sup(c, 'TEST Quote').id;
  assert.equal(Q.listItemSuppliers(c.db, c.wh).scores[sid], 80);
  assert.equal(Q.listItemSuppliers(c.db, c.admin).scores[sid], 60);
  assert.equal(SA.listSupplierAccounts(c.db, c.acc, { show: 'ALL' }).rows.find((r) => r.id === sid).score, 60);
  const other = c.db.prepare("INSERT INTO suppliers (supplier_name, active) VALUES ('TEST Other', 1) RETURNING id").get().id;
  const mine = c.db.prepare("INSERT INTO quote_requests (number, warehouse_id, supplier_id, status, created_by, created_at, quoted_at) VALUES ('RFQ-TEST-M', 1, ?, 'QUOTED', ?, ?, ?) RETURNING id").get(other, c.wh.id, S.now(), S.now()).id;
  c.db.prepare('INSERT INTO quote_request_items (quote_id, item_id, quantity, unit_price_h) VALUES (?, ?, 10, 450)').run(mine, a.id);
  const got = Q.getQuote(c.db, c.wh, mine);
  assert.equal(got.score, null, 'a supplier with nothing to judge has no score');
  assert.deepEqual(got.lines[0].others.map((o) => [o.supplier_name, o.score]), [['TEST Quote', 80], ['TEST Quote', 80], ['TEST Quote', 80]]);

  // nobody else may read it
  assert.throws(() => SS.listScores(c.db, c.branch), (e) => e.status === 403);
  assert.throws(() => SS.getScore(c.db, c.branch, sid), (e) => e.status === 403);
});

test('supplier score: an order due today that has not come yet is not judged until the day is over', () => {
  const c = setup(), [a] = c.W;
  // three on-time orders, so the supplier has a score
  for (const d of [-30, -20, -10]) deliver(c, c.wh, order(c, c.wh, 'TEST Today', d, [[a, 10, 5]]), d, [[a, 10, 5]]);
  assert.deepEqual([row(c, c.wh, 'TEST Today').score, row(c, c.wh, 'TEST Today').orders_due], [100, 3]);
  // three more are due today and nothing has come: the morning score does not move
  const due = [0, 0, 0].map(() => order(c, c.wh, 'TEST Today', 0, [[a, 10, 5]]));
  let r = row(c, c.wh, 'TEST Today');
  assert.deepEqual([r.score, r.orders_due, r.orders_late], [100, 3, 0]);
  assert.equal(SS.getScore(c.db, c.wh, sup(c, 'TEST Today').id).orders.length, 3);
  // one of them arrives today: it counts, and on time
  deliver(c, c.wh, due[0], 0, [[a, 10, 5]]);
  r = row(c, c.wh, 'TEST Today');
  assert.deepEqual([r.score, r.orders_due, r.orders_late], [100, 4, 0]);
  // from tomorrow an order that still has not come is late
  c.db.prepare('UPDATE purchase_orders SET expected_date=? WHERE id=?').run(day(-1), due[1].id);
  r = row(c, c.wh, 'TEST Today');
  assert.deepEqual([r.orders_due, r.orders_late], [5, 1]);
});
