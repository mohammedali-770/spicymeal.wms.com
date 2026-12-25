'use strict';
// Menu profit: what each menu item leaves after its ingredients and Locate's commission, and the four groups.
// Orders, recipes, costs and invoices are made up and marked TEST.
const test = require('node:test');
const assert = require('node:assert/strict');
const { openDb } = require('../src/db');
const S = require('../src/lwstore');
const LY = require('../src/lwsync');
const MR = require('../src/menurecipes');
const MP = require('../src/menuprofit');
const LOC = require('../src/locate');

const B = 'TEST-BRANCH-1', B2 = 'TEST-BRANCH-2', D = '2026-11-29';
const NOW = Date.parse('2026-12-01T09:00:00Z');
const Q = { preset: 'p_custom', from: '2026-11-20', to: D, compare: 'c_none' };

function setup() {
  const { db } = openDb(':memory:');
  const admin = db.prepare("SELECT * FROM users WHERE email='admin'").get();
  for (const b of [B, B2]) S.touchBranch(db, b, b, null, '2026-09-01T00:00:00Z');
  const menu = db.prepare('INSERT INTO lw_menu_items (menu_item_id, name_en, name_ar, category_en, prices, seen_at) VALUES (?,?,?,?,?,?)');
  const item = (id, cat, ...prices) => menu.run(id, `TEST ${id}`, null, cat, JSON.stringify(prices.map(([price_id, size, price]) => ({ price_id, size, price }))), '2026-11-01T01:00:00.000Z');
  item('BURGER', 'TEST Meals', ['P1', 'Regular', 20], ['P2', 'Large', 30]);
  item('WRAP', 'TEST Meals', ['P3', null, 16]);
  item('STEAK', 'TEST Meals', ['P4', null, 60]);
  item('TEA', 'TEST Drinks', ['P5', null, 2]);
  item('SOUP', 'TEST Sides', ['P6', null, 9]);
  const stock = db.prepare('SELECT id, item_code, item_name FROM items WHERE active=1 ORDER BY id LIMIT 3').all();
  const cost = (i, h, from = '2026-11-01') => db.prepare('INSERT INTO item_costs (item_id, unit_cost_h, effective_from, created_by, created_at) VALUES (?,?,?,?,?)').run(stock[i].id, h, from, admin.id, `${from}T08:00:00.000Z`);
  const recipe = (id, size, lines) => MR.save(db, admin, id, { size_key: size, lines: lines.map(([i, q]) => ({ item_id: stock[i].id, quantity: q })) });
  const rules = S.loadRules(db), cutoffOf = S.cutoffs(db), w = S.writer(db);
  let n = 0;
  // one paid order; lines are [menu item, portions, unit price before VAT, refunded]
  const order = (lines, { day = D, branch = B, source = 'LAZYWAITPOS' } = {}) => {
    const total = lines.reduce((t, [, q, p]) => t + q * p, 0);
    const o = { order_ref: `TEST-${++n}`, order_number: `#${n}`, branch_id: branch, date: `${day}T09:00:00Z`, status: 'paid', order_type: 'pickup', source, total: total * 1.15, subtotal: total, vat: total * 0.15, discount: 0 };
    const items = lines.map(([id, q, p, refunded]) => ({ menu_item_id: id, name: `TEST ${id}`, quantity: q, unit_price: p, total: q * p, is_refunded: !!refunded }));
    const m = LY.mapOrder(o, { rules, cutoffOf, secret: null, nowIso: '2026-11-30T00:00:00Z', detail: { cashier: 'TEST', payments: [], items } });
    w.write(m.row, m.payments, m.items, '2026-11-30T00:00:00Z');
  };
  return { db, admin, stock, cost, recipe, order, done: () => S.rebuildDaily(db) };
}
const by = (r, id, size = null) => r.rows.find((x) => x.menu_item_id === id && x.size === size);

test('menu profit: sales less ingredients per portion and size; what cannot be worked out is listed with the reason', () => {
  const x = setup();
  x.cost(0, 1000); x.cost(1, 100); x.cost(0, 5000, '2026-11-30');     // the cost after the period's last day does not count
  x.recipe('BURGER', 'P1', [[0, '0.2'], [1, '1']]);                   // 2.00 + 1.00 = SAR 3.00
  x.recipe('BURGER', 'P2', [[0, '0.4'], [1, '1']]);                   // SAR 5.00
  x.recipe('SOUP', 'P6', [[2, '1'], [1, '1']]);                       // stock item 2 has no cost
  x.order([['BURGER', 3, 20], ['BURGER', 1, 30], ['BURGER', 5, 20, true], ['TEA', 2, 2], ['SOUP', 1, 9], ['GONE', 1, 7]]);
  x.order([['BURGER', 1, 20]], { day: '2026-11-19' });                // before the period
  x.done();
  const r = MP.menuProfit(x.db, Q, NOW);
  const s = by(r, 'BURGER', 'Regular'), l = by(r, 'BURGER', 'Large');
  assert.deepEqual([s.portions, s.sales_h, s.cost_h, s.commission_h, s.profit_h], [3, 6000, 900, 0, 5100], 'the refunded portions are left out');
  assert.deepEqual([s.unit_price_h, s.unit_cost_h, s.unit_profit_h, s.cost_share, s.margin], [2000, 300, 1700, 0.15, 0.85]);
  assert.deepEqual([l.portions, l.cost_h, l.profit_h], [1, 500, 2500]);
  assert.deepEqual(r.left.map((i) => [i.name, i.reason, i.uncosted.map((u) => u.item_code)]),
    [['TEST SOUP', 'NO_COST', [x.stock[2].item_code]], ['TEST GONE', 'NOT_ON_MENU', []], ['TEST TEA', 'NO_RECIPE', []]], 'the most sold first');
  assert.deepEqual([r.total.items, r.total.sales_h, r.total.cost_h, r.total.profit_h, r.all_sales_h], [2, 9000, 1400, 7600, 11000]);
  assert.ok(Math.abs(r.sales_share - 9 / 11) < 1e-9);
  assert.deepEqual(r.rows.map((i) => i.group), [null, null], 'two items are too few to compare');

  x.cost(2, 200, '2026-11-30');
  assert.equal(by(MP.menuProfit(x.db, Q, NOW), 'SOUP').cost_h, 300, 'a cost first entered later explains the time before it');
});

test('menu profit: the four groups, inside the category, or against the whole menu when the category is small', () => {
  const x = setup();
  x.cost(1, 100);
  x.recipe('BURGER', 'P1', [[1, '10']]);   // sells a lot, leaves 10.00
  x.recipe('BURGER', 'P2', [[1, '4']]);    // sells little, leaves 26.00
  x.recipe('WRAP', 'P3', [[1, '12']]);     // sells a lot, leaves 4.00
  x.recipe('STEAK', 'P4', [[1, '58']]);    // sells little, leaves 2.00
  x.recipe('TEA', 'P5', [[1, '1']]);       // alone in its category: 1.00
  x.order([['BURGER', 50, 20], ['BURGER', 5, 30], ['WRAP', 40, 16], ['STEAK', 4, 60], ['TEA', 60, 2]]);
  x.done();
  const r = MP.menuProfit(x.db, Q, NOW);
  assert.deepEqual([by(r, 'BURGER', 'Regular'), by(r, 'BURGER', 'Large'), by(r, 'WRAP'), by(r, 'STEAK'), by(r, 'TEA')].map((i) => i.group), ['BOTH', 'PROFITABLE', 'POPULAR', 'NEITHER', 'POPULAR']);
  assert.deepEqual(r.groups.map((g) => [g.group, g.items, g.profit_h]), [['BOTH', 1, 50000], ['POPULAR', 2, 22000], ['PROFITABLE', 1, 13000], ['NEITHER', 1, 800]]);
  assert.equal(r.groups.reduce((t, g) => t + g.profit_h, 0), r.total.profit_h);

  const loss = [[10, -500], [10, -300], [10, -100]].map(([portions, u]) => ({ category_en: 'TEST', portions, unit_profit_h: u, profit_h: u * portions }));
  MP.internal.place(loss);
  assert.deepEqual(loss.map((i) => i.group), ['POPULAR', 'POPULAR', 'POPULAR'], 'an item that loses money is never called profitable');
});

test("menu profit: Locate's commission comes from its invoices, else the newest one before, else the deal; only on its own orders and the chosen branches", () => {
  const x = setup();
  x.cost(1, 100);
  x.recipe('WRAP', 'P3', [[1, '4']]);
  x.order([['WRAP', 10, 16]]);
  x.order([['WRAP', 5, 16]], { source: 'Locate' });
  x.order([['WRAP', 5, 16]], { source: 'Locate', branch: B2 });
  x.done();
  const run = (q = {}) => { const r = MP.menuProfit(x.db, { ...Q, ...q }, NOW); return [r.commission.from, r.commission.month_to, r.commission.rate, r.rows[0].commission_h, r.rows[0].profit_h]; };
  assert.deepEqual(run(), [null, null, null, null, 24000], 'an unknown commission is not a zero');
  assert.equal(MP.menuProfit(x.db, Q, NOW).total.commission_h, null);
  LOC.saveDeal(x.db, x.admin, { from_month: '2026-01', sales: '10', paid: '2', delivery_max: '' });
  const deal = MP.internal.locateRate(x.db, '2026-11-20', D);
  assert.deepEqual([deal.rate, deal.from], [0.1, 'DEAL']);
  const branch = x.db.prepare('SELECT id FROM branches ORDER BY id LIMIT 1').get().id;
  const invoice = (no, month, status = 'SAVED') => {
    const id = Number(x.db.prepare(`INSERT INTO loc_invoices (locate_no, branch_id, period, orders_h, subtotal_h, vat_h, total_h, read_from, status, created_by, created_at) VALUES (?,?,?,?,?,?,?,'TYPED',?,?,?)`)
      .run(no, branch, month, 115000, 40000, 6000, 46000, status, x.admin.id, '2026-12-01T08:00:00.000Z').lastInsertRowid);
    [['SALES', 12000], ['PAID', 3000], ['DELIVERY', 25000]].forEach(([k, h], i) => x.db.prepare('INSERT INTO loc_lines (invoice_id, seq, kind, label, amount_h) VALUES (?,?,?,?,?)').run(id, i, k, k, h));
  };
  invoice('TEST-R1', '2026-09');
  assert.deepEqual(run(), ['INVOICES', '2026-09', 0.15, 2400, 21600], '15% of the 160.00 sold through Locate; delivery offers are not commission');
  invoice('TEST-R2', '2026-12');
  assert.equal(run()[1], '2026-09', 'an invoice of a later month is not used');
  assert.deepEqual(run({ branches: B2 }).slice(3), [1200, 4800]);
});
