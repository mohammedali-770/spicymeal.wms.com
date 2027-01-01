'use strict';
// Goods sold straight from the warehouse or factory: price list, CFO approval, invoice, stock and cost. Made-up TEST data.
const test = require('node:test');
const assert = require('node:assert/strict');
const { openDb } = require('../src/db');
const S = require('../src/services');
const F = require('../src/finance');
const GL = require('../src/ledger');
const GR = require('../src/glreports');
const AR = require('../src/receivables');
const DS = require('../src/directsales');
const { createServer } = require('../src/server');

const D = S.today();
function setup() {
  const { db } = openDb(':memory:');
  const user = (n) => db.prepare('SELECT * FROM users WHERE email=?').get(n);
  const item = (code) => db.prepare('SELECT id FROM items WHERE item_code=?').get(code).id;
  const bal = (key) => { GL.sync(db); return db.prepare('SELECT COALESCE(SUM(amount_h),0) s FROM gl_lines WHERE account_id=?').get(GL.accountFor(db, key)).s; };
  const x = { db, mgr: user('warehouse'), fac: user('factory'), acc: user('accounts'), cfo: user('cfo'), admin: user('admin'), jish: user('jish'), A: item('W0001'), B: item('W0002'), bal };
  F.setItemCosts(db, x.acc, { effective_from: D, lines: [{ item_id: x.A, unit_cost: '40' }, { item_id: x.B, unit_cost: '5' }] });
  S.supplierReceipt(db, x.mgr, { supplier_name: 'TEST Supplier', date: D, lines: [{ item_id: x.A, quantity: 20, unit_price: '40' }, { item_id: x.B, quantity: 100, unit_price: '5' }] });
  x.c = AR.saveCustomer(db, x.acc, null, { name: 'TEST Buyer', credit_days: 15, credit_limit: '500' }).id;
  DS.setPrices(db, x.cfo, { lines: [{ item_id: x.A, price: '60' }] });
  return x;
}
const news = (db, u) => db.prepare('SELECT title, link FROM notifications WHERE user_id=? ORDER BY id DESC').all(u.id);
const booksAgree = (db, u) => {
  GL.sync(db);
  assert.equal(GR.trialBalance(db, u, { from: '2000-01-01', to: D }).balanced, true);
  assert.equal(GR.balanceSheet(db, u, { date: D }).totals.difference_h[0], 0);
  const sv = GR.health(db, u, { month: D.slice(0, 7) }).checks.find((c) => c.key === 'stock_value');
  assert.equal(sv.amount_h, 0, 'stock in the books = the Stock Value report');
};

test('direct sale at list price: invoice, stock out and cost happen together', () => {
  const { db, mgr, acc, cfo, A, c, bal } = setup();
  const s = DS.createSale(db, mgr, { customer_id: c, lines: [{ item_id: A, quantity: 5 }], note: 'TEST pick up today' });
  assert.match(s.number, /^DS-\d{4}-0001$/);
  assert.equal(s.status, 'READY');
  assert.deepEqual([s.subtotal_h, s.vat_h, s.total_h], [30000, 4500, 34500]);
  assert.equal(S.stockOf(db, A), 20, 'recording a sale moves no stock');
  assert.equal(s.cost_h, undefined, 'the manager does not see cost');
  assert.equal(s.lines[0].unit_cost_h, undefined);
  assert.equal(news(db, acc)[0].link, `#/direct-sales/${s.id}`);
  const seen = DS.getSale(db, acc, s.id);
  assert.equal(seen.cost_h, 20000);
  assert.equal(seen.over_limit, false);

  const done = DS.invoiceSale(db, acc, s.id, { date: D, einvoice_no: 'TEST-E-1' });
  assert.equal(done.status, 'INVOICED');
  assert.equal(S.stockOf(db, A), 15);
  const inv = AR.getInvoice(db, acc, done.invoice_id);
  assert.deepEqual([inv.subtotal_h, inv.vat_h, inv.total_h, inv.einvoice_no, inv.due_date], [30000, 4500, 34500, 'TEST-E-1', S.addDays(D, 15)]);
  assert.equal(inv.sale.number, s.number);
  assert.equal(bal('SALES_DIRECT'), -30000);
  assert.equal(bal('COGS_DIRECT'), 20000);
  assert.equal(bal('AR'), 34500);
  assert.equal(bal('INV:1'), 15 * 4000 + 100 * 500);
  assert.match(news(db, mgr)[0].title, /hand over the goods/);
  const led = S.itemLedger(db, mgr, A).transactions[0];
  assert.deepEqual([led.reference_type, led.direction, led.quantity], ['DIRECT_SALE', -1, 5]);
  assert.throws(() => DS.invoiceSale(db, acc, s.id, {}), /already closed/);
  assert.throws(() => DS.stopSale(db, mgr, s.id, { reason: 'x' }), /without an invoice/);
  booksAgree(db, cfo);
});

test('direct sale at another price waits for the CFO', () => {
  const { db, mgr, acc, cfo, A, B, c } = setup();
  assert.throws(() => DS.createSale(db, mgr, { customer_id: c, lines: [{ item_id: B, quantity: 1 }] }), /no selling price yet/);
  assert.throws(() => DS.createSale(db, mgr, { customer_id: c, lines: [{ item_id: A, quantity: 1, unit_price: '55' }] }), /not the list price/);
  assert.throws(() => DS.createSale(db, mgr, { customer_id: c, lines: [{ item_id: A, quantity: 1, unit_price: '0' }] }), /more than zero/);
  const s = DS.createSale(db, mgr, { customer_id: c, price_reason: 'TEST large order', lines: [{ item_id: A, quantity: 2, unit_price: '55' }, { item_id: B, quantity: 10, unit_price: '7' }] });
  assert.equal(s.status, 'PRICE_APPROVAL');
  assert.deepEqual(s.lines.map((l) => l.list_price_h), [6000, null]);
  assert.match(news(db, cfo)[0].title, /needs your approval/);
  assert.equal(F.financeHome(db, cfo).sales_price_waiting, 1);
  assert.throws(() => DS.invoiceSale(db, acc, s.id, {}), /not approved the price/);
  assert.throws(() => DS.decidePrice(db, acc, s.id, { approve: true }), /Only the CFO/);
  assert.throws(() => DS.decidePrice(db, cfo, s.id, { approve: false }), /Say why/);
  assert.equal(DS.decidePrice(db, cfo, s.id, { approve: true }).status, 'READY');
  assert.throws(() => DS.decidePrice(db, cfo, s.id, { approve: true }), /not waiting/);
  assert.equal(F.financeHome(db, acc).sales_to_invoice, 1);
  // a price changed later does not change a sale already agreed
  DS.setPrices(db, cfo, { lines: [{ item_id: A, price: '70' }] });
  assert.equal(DS.invoiceSale(db, acc, s.id, {}).subtotal_h, 2 * 5500 + 10 * 700);
  const r = DS.createSale(db, mgr, { customer_id: c, price_reason: 'TEST', lines: [{ item_id: A, quantity: 1, unit_price: '10' }] });
  assert.equal(DS.decidePrice(db, cfo, r.id, { approve: false, note: 'TEST below cost' }).status, 'REJECTED');
  assert.equal(news(db, mgr)[0].title, `The price of sale ${r.number} was rejected`);
  // even a price above the list needs the CFO
  assert.equal(DS.createSale(db, mgr, { customer_id: c, price_reason: 'TEST', lines: [{ item_id: A, quantity: 1, unit_price: '90' }] }).status, 'PRICE_APPROVAL');
});

test('direct sale: never more than the stock, also when several sales wait or the stock left meanwhile', () => {
  const { db, mgr, fac, acc, jish, A, c } = setup();
  assert.throws(() => DS.createSale(db, mgr, { customer_id: c, lines: [{ item_id: A, quantity: 21 }] }), /Only 20 of W0001/);
  const s = DS.createSale(db, mgr, { customer_id: c, lines: [{ item_id: A, quantity: 15 }] });
  assert.equal(DS.options(db, mgr).items.find((i) => i.id === A).available, 5);
  assert.throws(() => DS.createSale(db, mgr, { customer_id: c, lines: [{ item_id: A, quantity: 6 }] }), /Only 5 of W0001/);
  assert.throws(() => DS.createSale(db, mgr, { customer_id: c, lines: [{ item_id: A, quantity: 1 }, { item_id: A, quantity: 1 }] }), /listed twice/);
  assert.throws(() => DS.createSale(db, fac, { customer_id: c, lines: [{ item_id: A, quantity: 1 }] }), /Unknown or inactive item/);
  assert.throws(() => DS.getSale(db, fac, s.id), /not found/);
  assert.equal(DS.listSales(db, fac).length, 0);
  const o = S.saveBranchOrder(db, jish, { date: D, submit: true, lines: [{ item_id: A, quantity: 10 }] });
  S.acceptOrder(db, mgr, o.id, { version: o.version, lines: [{ item_id: A, accepted_quantity: 10 }] });
  assert.equal(DS.getSale(db, acc, s.id).lines[0].short, true);
  assert.throws(() => DS.invoiceSale(db, acc, s.id, {}), /W0001 has 10, the sale needs 15/);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM cust_invoices').get().n, 0, 'nothing half done');
  assert.equal(DS.stopSale(db, mgr, s.id, { reason: 'TEST stock used' }).status, 'CANCELLED');
  assert.equal(DS.options(db, mgr).items.find((i) => i.id === A).available, 10);
});

test('direct sale: goods returned one by one add up to the invoice exactly, whichever way their VAT rounds', () => {
  const { db, mgr, acc, cfo, A, B, c, bal } = setup();
  for (const [item, price, n] of [[A, '0.03', 20], [B, '0.04', 20]]) { // one unit alone: VAT 0.0045 rounds to nothing, 0.0060 to a halala
    DS.setPrices(db, cfo, { lines: [{ item_id: item, price }] });
    const s = DS.createSale(db, mgr, { customer_id: c, lines: [{ item_id: item, quantity: n }] }), inv = DS.invoiceSale(db, acc, s.id, {}).invoice_id, i = AR.getInvoice(db, acc, inv);
    const cns = Array.from({ length: n }, () => AR.createCredit(db, acc, inv, { reason: 'TEST', returns: [{ item_id: item, quantity: 1 }] }));
    assert.equal(cns.reduce((x, k) => x + k.vat_h, 0), i.vat_h);
    assert.equal(AR.getInvoice(db, acc, inv).open_h, 0);
    assert.equal(AR.getInvoice(db, acc, inv).creditable_h, 0);
  }
  assert.equal(bal('AR'), 0);
  booksAgree(db, cfo);
});

test('direct sale: returned goods come back with a credit note, and cancelling puts everything back', () => {
  const { db, mgr, acc, cfo, A, B, c, bal } = setup();
  DS.setPrices(db, cfo, { lines: [{ item_id: B, price: '0.37' }] }); // VAT of one unit does not come out even
  const s = DS.createSale(db, mgr, { customer_id: c, lines: [{ item_id: A, quantity: 4 }, { item_id: B, quantity: 3 }] });
  const inv = DS.invoiceSale(db, acc, s.id, {}).invoice_id;
  assert.throws(() => AR.createCredit(db, acc, inv, { reason: 'x', returns: [{ item_id: A, quantity: 5 }] }), /Only 4 of W0001/);
  assert.throws(() => AR.createCredit(db, acc, inv, { reason: 'x', returns: [{ item_id: A, quantity: 0 }] }), /at least one item/);
  const cn = AR.createCredit(db, acc, inv, { reason: 'TEST wrong item', returns: [{ item_id: A, quantity: 1 }] });
  assert.equal(cn.total_h, 6900);
  assert.equal(S.stockOf(db, A), 17);
  assert.equal(bal('COGS_DIRECT'), 3 * 4000 + 3 * 500);
  assert.equal(AR.getInvoice(db, acc, inv).sale.lines[0].returned, 1);
  booksAgree(db, cfo);
  assert.throws(() => AR.cancelInvoice(db, cfo, inv, { reason: 'x' }), /credit note/);
  AR.cancelInvoice(db, cfo, cn.id, { reason: 'TEST not returned after all' });
  assert.equal(S.stockOf(db, A), 16);
  assert.equal(AR.getInvoice(db, acc, inv).sale.lines[0].returned, 0);
  // everything back in parts adds up to the invoice exactly
  for (const n of [1, 1, 1]) AR.createCredit(db, acc, inv, { reason: 'TEST', returns: [{ item_id: B, quantity: n }] });
  AR.createCredit(db, acc, inv, { reason: 'TEST', returns: [{ item_id: A, quantity: 4 }] });
  assert.equal(AR.getInvoice(db, acc, inv).open_h, 0);
  assert.equal(bal('AR'), 0);
  assert.equal(bal('COGS_DIRECT'), 0);
  // cancelling an invoice brings the goods back and closes the sale
  const s2 = DS.createSale(db, mgr, { customer_id: c, lines: [{ item_id: A, quantity: 2 }] });
  const inv2 = DS.invoiceSale(db, acc, s2.id, {}).invoice_id;
  AR.cancelInvoice(db, cfo, inv2, { reason: 'TEST mistake' });
  assert.equal(S.stockOf(db, A), 20);
  assert.equal(S.stockOf(db, B), 100);
  assert.equal(DS.getSale(db, mgr, s2.id).status, 'CANCELLED');
  assert.equal(bal('SALES_DIRECT'), 0);
  booksAgree(db, cfo);
  // an ordinary invoice has no goods to return
  const plain = AR.createInvoice(db, acc, { customer_id: c, lines: [{ description: 'TEST catering', quantity: 1, unit_price: '10' }] });
  assert.equal(plain.sale, null);
  assert.throws(() => AR.createCredit(db, acc, plain.id, { reason: 'x', returns: [{ item_id: A, quantity: 1 }] }), /Only goods sold/);
});

test('direct sale: goods returned after the invoice is fully paid are credited, and the CFO pays the money back', () => {
  const { db, mgr, acc, cfo, A, c, bal } = setup();
  const sale = DS.createSale(db, mgr, { customer_id: c, lines: [{ item_id: A, quantity: 5 }] });
  const inv = DS.invoiceSale(db, acc, sale.id, {}).invoice_id;
  const cash = GL.accountFor(db, 'CASH_HQ');
  AR.addReceipt(db, acc, { customer_id: c, date: D, amount: '345', account_id: cash });
  let i = AR.getInvoice(db, acc, inv);
  assert.deepEqual([i.open_h, i.can.return_goods], [0, true]);
  assert.throws(() => AR.createCredit(db, acc, inv, { date: S.addDays(D, 1), reason: 'TEST', returns: [{ item_id: A, quantity: 2 }] }), /future/);
  AR.createCredit(db, acc, inv, { reason: 'TEST damaged', returns: [{ item_id: A, quantity: 2 }] });
  assert.equal(S.stockOf(db, A), 17, 'the goods are back in stock');
  assert.deepEqual([bal('AR'), bal('COGS_DIRECT')], [-13800, 12000]);
  AR.addRefund(db, cfo, { customer_id: c, date: D, amount: '138', account_id: cash, reason: 'TEST' });
  i = AR.getInvoice(db, acc, inv);
  assert.deepEqual([bal('AR'), bal('CASH_HQ'), i.open_h], [0, 20700, 0]);
  booksAgree(db, cfo);
});

test('direct sale: who may do what, a closed month, and the price list', async () => {
  const { db, mgr, acc, cfo, admin, jish, A, c } = setup();
  assert.throws(() => DS.createSale(db, acc, { customer_id: c, lines: [{ item_id: A, quantity: 1 }] }), /Only the warehouse or factory manager/);
  assert.throws(() => DS.setPrices(db, acc, { lines: [{ item_id: A, price: '1' }] }), /Only the CFO/);
  assert.throws(() => DS.setPrices(db, cfo, { effective_from: S.addDays(D, -1), lines: [{ item_id: A, price: '1' }] }), /today or later/);
  assert.throws(() => DS.listPrices(db, mgr), /do not have access/);
  assert.throws(() => DS.listSales(db, jish), /do not have access/);
  DS.setPrices(db, cfo, { effective_from: S.addDays(D, 3), lines: [{ item_id: A, price: '65' }] });
  const p = DS.listPrices(db, admin).find((i) => i.id === A);
  assert.deepEqual([p.price_h, p.next_price_h, p.margin_pct], [6000, 6500, 33.3]);
  const s = DS.createSale(db, mgr, { customer_id: c, lines: [{ item_id: A, quantity: 1 }] });
  assert.throws(() => DS.invoiceSale(db, acc, s.id, { date: S.addDays(D, 1) }), /future/);
  db.prepare('INSERT INTO periods (month, locked) VALUES (?,1) ON CONFLICT(month) DO UPDATE SET locked=1').run(D.slice(0, 7));
  assert.throws(() => DS.invoiceSale(db, acc, s.id, {}), /closed by accounts/);
  assert.equal(S.stockOf(db, A), 20);
  assert.equal(DS.stopSale(db, acc, s.id, { reason: 'TEST owes too much' }).status, 'REJECTED');

  const { server } = createServer({ dbFile: ':memory:' });
  await new Promise((r) => server.listen(0, r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const login = async (email) => {
    const r = await fetch(base + '/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: '1234' }) });
    return r.headers.get('set-cookie').split(';')[0];
  };
  const call = (k, method, p, body) => fetch(base + p, { method, headers: { cookie: k || '', 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }).then((r) => r.status);
  try {
    const [br, m, a, cf, ad] = [await login('jish'), await login('warehouse'), await login('accounts'), await login('cfo'), await login('admin')];
    assert.equal(await call('', 'GET', '/api/direct-sales'), 401);
    for (const [k, sales, prices] of [[br, 403, 403], [m, 200, 403], [a, 200, 200], [cf, 200, 200], [ad, 200, 200]]) {
      assert.equal(await call(k, 'GET', '/api/direct-sales'), sales);
      assert.equal(await call(k, 'GET', '/api/selling-prices'), prices);
    }
    assert.equal(await call(m, 'GET', '/api/direct-sales/options'), 200);
    for (const k of [br, a, cf, ad]) assert.equal(await call(k, 'POST', '/api/direct-sales', {}), 403, 'only a manager records a sale');
    for (const k of [br, m, a, ad]) {
      assert.equal(await call(k, 'POST', '/api/selling-prices', {}), 403, 'only the CFO sets prices');
      assert.equal(await call(k, 'POST', '/api/direct-sales/1/price', { approve: true }), 403, 'only the CFO approves a price');
    }
    for (const k of [br, m, ad]) assert.equal(await call(k, 'POST', '/api/direct-sales/1/invoice', {}), 403, 'only accounts or the CFO issue the invoice');
    assert.equal(await call(cf, 'POST', '/api/direct-sales/1/invoice', {}), 404, 'the CFO may (over the credit limit only the CFO does, audit MO-6)');
  } finally { server.close(); if (server.closeAllConnections) server.closeAllConnections(); }
});
