'use strict';
// Expected against actual stock use: what a branch's sales should have taken (portions sold × the menu recipes),
// set beside what the two counts say was used. The menu items, orders and counts are made up and marked TEST.
const test = require('node:test');
const assert = require('node:assert/strict');
const { openDb } = require('../src/db');
const MR = require('../src/menurecipes');
const BS = require('../src/branchstock');
const DB = require('../src/dashboard');
const SA = require('../src/sialerts');
const S = require('../src/services');
const { hashPassword } = require('../src/crypto');

function setup() {
  const { db } = openDb(':memory:');
  const user = (email) => db.prepare('SELECT * FROM users WHERE email=?').get(email);
  const mk = (role, email) => { db.prepare('INSERT INTO users (name, email, password_hash, role) VALUES (?,?,?,?)').run(`TEST ${email}`, email, hashPassword('x'), role); return user(email); };
  const [b1, b2] = db.prepare("SELECT b.id, u.email FROM branches b JOIN users u ON u.branch_id=b.id AND u.role='BRANCH' ORDER BY b.id").all();
  const admin = user('admin');
  const menu = db.prepare('INSERT INTO lw_menu_items (menu_item_id, name_en, name_ar, category_en, prices, seen_at) VALUES (?,?,?,?,?,?)');
  menu.run('TEST-M1', 'TEST Burger', 'برجر تجربة', 'TEST Meals', JSON.stringify([{ price_id: 'P1', size: 'Regular', price: 20 }, { price_id: 'P2', size: 'Large', price: 26.09 }]), '2026-12-01T01:00:00.000Z');
  menu.run('TEST-M2', 'TEST Fries', null, 'TEST Sides', JSON.stringify([{ price_id: 'P3', size: null, price: 6.09 }]), '2026-12-01T01:00:00.000Z');
  menu.run('TEST-M3', 'TEST Tea', null, 'TEST Drinks', JSON.stringify([{ price_id: 'P4', size: null, price: 1 }]), '2026-12-01T01:00:00.000Z');
  db.prepare("INSERT INTO lw_branches (lw_id, name_en, branch_id, ignored, seen_at) VALUES ('TEST-T1', 'TEST till 1', ?, 0, '2026-12-01T01:00:00Z')").run(b1.id);
  db.prepare("INSERT INTO lw_branches (lw_id, name_en, branch_id, ignored, seen_at) VALUES ('TEST-T2', 'TEST till 2', ?, 0, '2026-12-01T01:00:00Z')").run(b2.id);
  const insOrder = db.prepare(`INSERT INTO lw_orders (order_ref, lw_branch, created_utc, local_ts, cal_date, local_hour, weekday, biz_date, channel_group, channel,
    order_type_class, status, total_h, origin, first_seen, updated_at) VALUES (?, ?, ?, ?, ?, 12, 4, ?, 'Till', 'Till', 'Pickup', ?, 0, 'SYNC', ?, ?)`);
  const insLine = db.prepare('INSERT INTO lw_order_items (order_ref, seq, menu_item_id, name, quantity_m, unit_price_n, is_refunded) VALUES (?,?,?,?,?,?,?)');
  let n = 0;
  // one order: lines are [menu item, quantity, unit price before VAT in riyals, refunded]
  const order = (till, utc, lines, status = 'PAID') => {
    const ref = `TEST-O${++n}`, day = utc.slice(0, 10);
    insOrder.run(ref, till, utc, utc.replace('T', ' ').slice(0, 19), day, day, status, utc, utc);
    lines.forEach(([id, q, price, refunded], i) => insLine.run(ref, i + 1, id, `TEST line ${id}`, Math.round(q * 1000), price == null ? null : Math.round(price * 1e9), refunded ? 1 : 0));
  };
  const items = db.prepare('SELECT id, item_code FROM items WHERE active=1 ORDER BY id LIMIT 3').all();
  const count = (branchId, date, qtys) => {
    const id = Number(db.prepare('INSERT INTO branch_counts (branch_id, count_date, created_by, created_at) VALUES (?,?,?,?)').run(branchId, date, admin.id, `${date}T20:00:00.000Z`).lastInsertRowid);
    qtys.forEach((q, i) => { if (q != null) db.prepare('INSERT INTO branch_count_items (count_id, item_id, quantity) VALUES (?,?,?)').run(id, items[i].id, q); });
    return id;
  };
  // with a time: a version written straight into the history as if it was saved then (versions are never changed afterwards)
  const recipe = (id, size, lines, at) => {
    if (!at) return MR.save(db, admin, id, { size_key: size, lines: lines.map(([i, q]) => ({ item_id: items[i].id, quantity: q })) });
    const v = db.prepare('SELECT COALESCE(MAX(version), 0) + 1 v FROM menu_recipe_versions WHERE menu_item_id=? AND size_key=?').get(id, size).v;
    return db.prepare('INSERT INTO menu_recipe_versions (menu_item_id, size_key, version, lines, created_by, created_at) VALUES (?,?,?,?,?,?)')
      .run(id, size, v, JSON.stringify(lines.map(([i, q]) => ({ item_id: items[i].id, quantity: Number(q) }))), admin.id, at);
  };
  return { db, admin, b1, b2, items, order, count, recipe, branchUser: user(b1.email), acc: mk('ACCOUNTANT', 'test.acc'), mkt: mk('MARKETING', 'test.mkt') };
}
const AFTER = '2026-12-10T21:00:00.000Z', UPTO = '2026-12-17T21:00:00.000Z';

test('expected stock use: portions sold × the recipe of the size sold, paid and not refunded, in the window, at this branch', () => {
  const x = setup();
  const [a, b] = x.items;
  x.recipe('TEST-M1', 'P1', [[0, '0.2'], [1, '1']]);       // regular burger: 0.2 of a + 1 of b
  x.recipe('TEST-M1', 'P2', [[0, '0.3'], [1, '1']]);       // large burger
  x.recipe('TEST-M2', 'P3', [[0, '0.15']]);                  // fries
  x.order('TEST-T1', '2026-12-11T10:00:00.000Z', [['TEST-M1', 2, 20], ['TEST-M1', 1, 26.09], ['TEST-M2', 4, 6.09]]);
  x.order('TEST-T1', '2026-12-12T10:00:00.000Z', [['TEST-M1', 1, 25], ['TEST-M3', 3, 1]]);          // 25 is nearest to the large size; tea has no recipe
  x.order('TEST-T1', '2026-12-13T10:00:00.000Z', [['TEST-M1', 5, 20, true], [null, 1, 3]]);          // refunded line; a line the menu does not know
  x.order('TEST-T1', '2026-12-13T11:00:00.000Z', [['TEST-M1', 7, 20]], 'CANCELLED');
  x.order('TEST-T1', '2026-12-10T20:59:00.000Z', [['TEST-M1', 9, 20]]);                              // before the window
  x.order('TEST-T1', '2026-12-17T21:00:00.000Z', [['TEST-M2', 2, 6.09]]);                            // the last moment of the window
  x.order('TEST-T1', '2026-12-17T21:00:01.000Z', [['TEST-M2', 9, 6.09]]);                            // after it
  x.order('TEST-T2', '2026-12-12T10:00:00.000Z', [['TEST-M1', 50, 20]]);                             // another branch
  const e = MR.expectedUse(x.db, x.b1.id, AFTER, UPTO);
  assert.equal(e.linked, true);
  // a: 2×0.2 + 1×0.3 + 4×0.15 + 1×0.3 + 2×0.15 = 1.9 ; b: 2 + 1 + 1 = 4
  assert.ok(Math.abs(e.items.get(a.id) - 1.9) < 1e-9, String(e.items.get(a.id)));
  assert.equal(e.items.get(b.id), 4);
  assert.equal(e.portions, 14);                 // 2 + 1 + 4 + 1 + 3 + 1 + 2
  assert.equal(e.without_recipe, 4);            // 3 tea + 1 unknown line
  assert.deepEqual(e.missing.map((m) => [m.menu_item_id, m.name, m.portions]), [['TEST-M3', 'TEST Tea', 3], [null, 'TEST line null', 1]]);

  // a branch with no till linked to it has nothing to compare with
  const none = MR.expectedUse(x.db, 999999, AFTER, UPTO);
  assert.deepEqual([none.linked, none.portions, none.items.size], [false, 0, 0]);
  // a till marked as not ours is left out
  x.db.prepare("UPDATE lw_branches SET ignored=1 WHERE lw_id='TEST-T1'").run();
  assert.equal(MR.expectedUse(x.db, x.b1.id, AFTER, UPTO).linked, false);
});

test('expected stock use: the recipe in force when the order was made; an order older than the first recipe uses the first', () => {
  const x = setup();
  const [a] = x.items;
  x.recipe('TEST-M2', 'P3', [[0, '0.1']], '2026-12-12T00:00:00.000Z');
  x.recipe('TEST-M2', 'P3', [[0, '0.2']], '2026-12-14T00:00:00.000Z');
  x.order('TEST-T1', '2026-12-11T10:00:00.000Z', [['TEST-M2', 10, 6.09]]);   // before any recipe: the first one, 0.1
  x.order('TEST-T1', '2026-12-13T10:00:00.000Z', [['TEST-M2', 10, 6.09]]);   // 0.1
  x.order('TEST-T1', '2026-12-15T10:00:00.000Z', [['TEST-M2', 10, 6.09]]);   // 0.2
  const e = MR.expectedUse(x.db, x.b1.id, AFTER, UPTO);
  assert.ok(Math.abs(e.items.get(a.id) - 4) < 1e-9, String(e.items.get(a.id)));
  // a recipe emptied later: sales after that have no recipe
  x.recipe('TEST-M2', 'P3', [], '2026-12-16T00:00:00.000Z');
  x.order('TEST-T1', '2026-12-16T10:00:00.000Z', [['TEST-M2', 5, 6.09]]);
  const e2 = MR.expectedUse(x.db, x.b1.id, AFTER, UPTO);
  assert.ok(Math.abs(e2.items.get(a.id) - 4) < 1e-9);
  assert.equal(e2.without_recipe, 5);
});

test('usage report: what the sales should have taken is set beside what was used; a branch sees no money', () => {
  const x = setup();
  const [a, b, c] = x.items;
  x.count(x.b1.id, '2026-12-10', [50, 40, 9]);
  const close = x.count(x.b1.id, '2026-12-17', [20, 30, 9]);
  x.db.prepare('INSERT INTO item_costs (item_id, unit_cost_h, effective_from, created_by, created_at) VALUES (?,?,?,?,?)').run(a.id, 250, '2026-01-01', x.admin.id, '2026-01-01T00:00:00Z');
  x.recipe('TEST-M1', 'P1', [[0, '2.5'], [1, '1']]);
  x.recipe('TEST-M1', 'P2', [[0, '3'], [1, '1']]);
  x.order('TEST-T1', '2026-12-12T10:00:00.000Z', [['TEST-M1', 10, 20], ['TEST-M3', 2, 1]]);
  const u = BS.usage(x.db, x.acc, { branch_id: x.b1.id, count_id: close });
  const line = (id) => u.lines.find((l) => l.item_id === id);
  // a: used 30, the sales explain 25: 5 more than expected, at SAR 2.50 = SAR 12.50
  assert.deepEqual([line(a.id).used, line(a.id).expected, line(a.id).gap, line(a.id).gap_value_h], [30, 25, 5, 1250]);
  // b: used 10, the sales explain 10; no cost on file, so no money
  assert.deepEqual([line(b.id).used, line(b.id).expected, line(b.id).gap, line(b.id).gap_value_h], [10, 10, 0, null]);
  // c: no recipe that was sold takes it: nothing to compare with
  assert.deepEqual([line(c.id).used, line(c.id).expected, line(c.id).gap], [0, null, null]);
  assert.deepEqual(u.sales, { linked: true, orders: 1, orders_unread: 0, portions: 12, without_recipe: 2, missing: [{ menu_item_id: 'TEST-M3', name: 'TEST Tea', name_ar: null, size: null, size_key: 'P4', portions: 2 }], compared: 2, enough: false });
  assert.deepEqual([u.over_value_h, u.under_value_h], [1250, 0]);

  const mine = BS.usage(x.db, x.branchUser, {});
  const ml = mine.lines.find((l) => l.item_id === a.id);
  assert.deepEqual([ml.expected, ml.gap], [25, 5]);
  assert.equal('gap_value_h' in ml, false);
  assert.equal('over_value_h' in mine, false);
  assert.equal(mine.sales.portions, 12);
  assert.throws(() => BS.usage(x.db, x.mkt, { branch_id: x.b1.id }), /do not have access/);

  // less used than the sales explain
  x.order('TEST-T1', '2026-12-13T10:00:00.000Z', [['TEST-M1', 4, 26.09]]);
  const u2 = BS.usage(x.db, x.acc, { branch_id: x.b1.id });
  const l2 = u2.lines.find((l) => l.item_id === a.id);
  assert.deepEqual([l2.expected, l2.gap, l2.gap_value_h], [37, -7, -1750]);
  assert.deepEqual([u2.over_value_h, u2.under_value_h], [0, 1750]);
});

test('usage report: receipts, transfers, waste and returns after the count belong to the next one, like the sales', () => {
  const x = setup();
  const [a] = x.items, t = (id) => { const l = BS.usage(x.db, x.acc, { branch_id: x.b1.id, count_id: id }).lines.find((r) => r.item_id === a.id); return [l.transfers_in, l.transfers_out, l.waste, l.returned, l.used, l.expected, l.gap]; };
  x.count(x.b1.id, '2026-12-10', [100]);                       // counts are saved at 20:00 UTC, 23:00 in Riyadh
  const c1 = x.count(x.b1.id, '2026-12-17', [50]);
  x.recipe('TEST-M2', 'P3', [[0, '1']]);
  x.order('TEST-T1', '2026-12-12T10:00:00.000Z', [['TEST-M2', 50, 6.09]]);
  const move = (from, to, q, at) => { const id = Number(x.db.prepare("INSERT INTO branch_transfers (from_branch_id, to_branch_id, status, created_by, created_at, decided_by, decided_at) VALUES (?,?,'RECEIVED',?,?,?,?)").run(from, to, x.admin.id, at, x.admin.id, at).lastInsertRowid);
    x.db.prepare('INSERT INTO branch_transfer_items (transfer_id, item_id, quantity) VALUES (?,?,?)').run(id, a.id, q); };
  const waste = (day, q, at) => x.db.prepare("INSERT INTO branch_waste (branch_id, waste_date, item_id, quantity, reason, created_by, created_at) VALUES (?,?,?,?,'OTHER',?,?)").run(x.b1.id, day, a.id, q, x.admin.id, at);
  const back = (day, q, at) => x.db.prepare("INSERT INTO stock_adjustments (kind, warehouse_id, adj_date, item_id, quantity, reason, branch_id, created_by, created_at) VALUES ('BRANCH_RETURN',(SELECT MIN(id) FROM warehouses),?,?,?,'TEST',?,?,?)").run(day, a.id, q, x.b1.id, x.admin.id, at);
  assert.deepEqual(t(c1), [0, 0, 0, 0, 50, 50, 0]);
  move(x.b2.id, x.b1.id, 50, '2026-12-17T20:30:00.000Z');       // half an hour after the count
  waste('2026-12-17', 3, '2026-12-17T20:40:00.000Z');
  back('2026-12-17', 4, '2026-12-17T20:50:00.000Z');
  assert.deepEqual(t(c1), [0, 0, 0, 0, 50, 50, 0], 'nothing after the count is in it');
  const c2 = x.count(x.b1.id, '2026-12-24', [93]);
  assert.deepEqual(t(c2), [50, 0, 3, 4, 0, null, null], 'the next count has them all');
  // before the count on its own day, and written down days later: they go with their day
  move(x.b1.id, x.b2.id, 5, '2026-12-17T19:00:00.000Z');
  waste('2026-12-17', 2, '2026-12-17T10:00:00.000Z');
  waste('2026-12-15', 1, '2026-12-19T10:00:00.000Z');
  back('2026-12-17', 1, '2026-12-19T10:00:00.000Z');
  assert.deepEqual(t(c1), [0, 5, 3, 1, 41, 50, -9]);
  assert.deepEqual(t(c2).slice(0, 4), [50, 0, 3, 4]);
});

// b1 used 60 of the first item (SAR 100 each) where its sales explain 50: 20% above, SAR 1,000
function useCase({ closing = 40, tea = 0 } = {}) {
  const x = setup();
  const D = S.today(), open = S.addDays(D, -8), close = S.addDays(D, -1);
  x.count(x.b1.id, open, [100]);
  x.count(x.b1.id, close, [closing]);
  x.db.prepare('INSERT INTO item_costs (item_id, unit_cost_h, effective_from, created_by, created_at) VALUES (?,?,?,?,?)').run(x.items[0].id, 10000, '2026-01-01', x.admin.id, '2026-01-01T00:00:00Z');
  x.recipe('TEST-M2', 'P3', [[0, '1']]);
  x.order('TEST-T1', `${S.addDays(D, -4)}T10:00:00.000Z`, [['TEST-M2', 50, 6.09], ...(tea ? [['TEST-M3', tea, 1]] : [])]);
  return { ...x, D, open, close };
}
const score = (x) => DB.branchScorecard(x.db, x.acc, { from: S.addDays(x.D, -9), to: x.D });

test('Branch Scorecard: stock used above what the sales explain costs points, only when nearly all sales have a recipe', () => {
  const x = useCase();
  const s = score(x), me = s.branches.find((b) => b.branch_id === x.b1.id), other = s.branches.find((b) => b.branch_id === x.b2.id);
  assert.deepEqual([me.use_pct, me.use_gap_h, me.lost.stock_use], [20, 100000, 5], '20% above, 10% is free, one point for every 2%');
  assert.equal(me.score, 100 - me.lost.waste - me.lost.differences - me.lost.no_count - 5);
  assert.deepEqual([other.use_pct, other.lost.stock_use], [null, 0], 'a branch with no counts is not judged');
  assert.deepEqual([s.use_points, s.use_free_pct], [15, 10]);
  assert.equal(score(useCase({ closing: 45 })).branches.find((b) => b.branch_id === x.b1.id).lost.stock_use, 0, '10% above is free');
  assert.equal(score(useCase({ closing: 0 })).branches.find((b) => b.branch_id === x.b1.id).lost.stock_use, 15, 'never more than 15');
  assert.equal(score(useCase({ closing: 90 })).branches.find((b) => b.branch_id === x.b1.id).lost.stock_use, 0, 'less than expected costs nothing');
  // orders whose items were not read from the till yet: most of the sales are missing from the expected figure
  const z = useCase(); for (let i = 0; i < 9; i++) z.order('TEST-T1', `${S.addDays(z.D, -4)}T11:00:00.000Z`, []);
  const zs = score(z).branches.find((b) => b.branch_id === z.b1.id);
  assert.deepEqual([zs.use_pct, zs.lost.stock_use], [null, 0]);
  assert.equal(SA.evaluate(z.db, z.D).filter((q) => q.rule === 'stock_use').length, 0);
  const zu = BS.usage(z.db, z.acc, { branch_id: z.b1.id });
  assert.deepEqual([zu.sales.orders, zu.sales.orders_unread, zu.sales.enough], [10, 9, false]);
  z.db.prepare("UPDATE lw_orders SET detail_at='2026-12-20T00:00:00Z'").run();   // read, and truly without items
  assert.equal(BS.usage(z.db, z.acc, { branch_id: z.b1.id }).sales.enough, true);
  // 10 of 60 portions have no recipe: the expected figure is too low to judge the branch by
  const y = score(useCase({ tea: 10 }));
  assert.deepEqual([y.branches.find((b) => b.branch_id === x.b1.id).use_pct, y.branches.find((b) => b.branch_id === x.b1.id).lost.stock_use, y.use_points], [null, 0, 0]);
});

test('alerts: a branch that used clearly more than its sales explain; not when recipes are missing or the count is old', () => {
  const find = (x, day = x.D) => SA.evaluate(x.db, day).filter((a) => a.rule === 'stock_use');
  const x = useCase();
  const [a, ...rest] = find(x);
  assert.equal(rest.length, 0);
  assert.equal(a.lw_branch, 'TEST-T1');
  assert.equal(a.severity, 'Medium');
  assert.match(a.title_en, /stock used 20% above what the sales explain \(SAR 1,000\)$/);
  assert.match(a.title_ar, /20%.*1,000 ريال/);
  assert.deepEqual(a.period.from + ' ' + a.period.to, `${x.open} ${x.close}`);
  assert.deepEqual([a.observed.value, a.expected.value, a.variance.abs], [6000, 5000, 1000]);
  assert.match(a.facts[1], /used 60, expected 50, SAR 1,000 above/);
  assert.equal(find(x, S.addDays(x.D, 8)).length, 0, 'the last count is more than a week old');
  assert.equal(find(useCase({ closing: 46 })).length, 0, '8% above is not an alert');
  assert.equal(find(useCase({ closing: 90 })).length, 0);
  assert.equal(find(useCase({ tea: 10 })).length, 0, 'too many sales without a recipe to judge');
  SA.run(x.db, x.D);
  assert.ok(SA.list(x.db, {}).alerts.some((r) => r.rule === 'stock_use'));
});

test('sales are taken from the minute one count was saved to the minute the other was, not to midnight', () => {
  const x = setup();
  x.recipe('TEST-M2', 'P3', [[0, '1']]);
  x.count(x.b1.id, '2026-12-10', [100]); x.count(x.b1.id, '2026-12-17', [80]);           // both saved at 20:00 UTC
  x.order('TEST-T1', '2026-12-10T19:59:00.000Z', [['TEST-M2', 1, 6.09]]);                  // before the first count
  x.order('TEST-T1', '2026-12-10T20:30:00.000Z', [['TEST-M2', 2, 6.09]]);                  // the same evening, after it
  x.order('TEST-T1', '2026-12-17T20:30:00.000Z', [['TEST-M2', 4, 6.09]]);                  // after the second count
  assert.equal(BS.usage(x.db, x.acc, { branch_id: x.b1.id }).lines[0].expected, 2);
  // the first count corrected three days later: its hour is not known any more, so the end of its day counts
  x.db.prepare("UPDATE branch_counts SET created_at='2026-12-13T09:00:00.000Z' WHERE count_date='2026-12-10'").run();
  x.order('TEST-T1', '2026-12-11T10:00:00.000Z', [['TEST-M2', 8, 6.09]]);
  assert.equal(BS.usage(x.db, x.acc, { branch_id: x.b1.id }).lines[0].expected, 8);
});

test('alerts: when only single items stand out, the figures are of those items', () => {
  const x = useCase({ closing: 45 });
  // a second item used 100 below what the sales explain hides the first one in the branch total
  const D = x.D;
  x.db.prepare('INSERT INTO item_costs (item_id, unit_cost_h, effective_from, created_by, created_at) VALUES (?,?,?,?,?)').run(x.items[1].id, 1000, '2026-01-01', x.admin.id, '2026-01-01T00:00:00Z');
  const ids = x.db.prepare('SELECT id FROM branch_counts WHERE branch_id=? ORDER BY count_date').all(x.b1.id).map((c) => c.id);
  x.db.prepare('INSERT INTO branch_count_items (count_id, item_id, quantity) VALUES (?,?,?)').run(ids[0], x.items[1].id, 100);
  x.db.prepare('INSERT INTO branch_count_items (count_id, item_id, quantity) VALUES (?,?,?)').run(ids[1], x.items[1].id, 100);
  x.db.prepare('UPDATE branch_count_items SET quantity=30 WHERE count_id=? AND item_id=?').run(ids[1], x.items[0].id);  // 70 used, 50 expected
  x.recipe('TEST-M3', 'P4', [[1, '4']]);
  x.order('TEST-T1', `${S.addDays(D, -3)}T10:00:00.000Z`, [['TEST-M3', 50, 1]]);                                         // 200 expected, 0 used
  const [a] = SA.evaluate(x.db, D).filter((r) => r.rule === 'stock_use');
  assert.match(a.title_en, /1 item\(s\) used well above what the sales explain \(SAR 2,000\)$/);
  assert.deepEqual([a.observed.value, a.expected.value, a.variance.abs, a.variance.pct], [7000, 5000, 2000, 40]);
  assert.equal(a.facts.length, 2);
});

test('Branch Scorecard: stock use and complaints each take their own points, together', () => {
  const x = useCase();
  const c = x.db.prepare("INSERT INTO ig_comments (comment_text, comment_day, channel, topic, branch_id, created_at) VALUES ('TEST cold meal', ?, 'GOOGLE', 'QUALITY', ?, '2026-12-01T01:00:00Z')").run(x.D, x.b1.id).lastInsertRowid;
  x.db.prepare("INSERT INTO complaint_cases (comment_id, fault, created_at, updated_at) VALUES (?, 'BRANCH', '2026-12-01T01:00:00Z', '2026-12-01T01:00:00Z')").run(c);
  const me = score(x).branches.find((b) => b.branch_id === x.b1.id);
  assert.deepEqual([me.lost.stock_use, me.lost.complaints], [5, 2]);
  assert.equal(me.score, 100 - Object.values(me.lost).reduce((a, n) => a + n, 0));
});
