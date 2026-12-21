'use strict';
// Branch POS, stage 5: add-on groups and the discount list, filled from LazyWait, and what the till receives.
// All test data is made up and marked TEST.
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { openDb } = require('../src/db');
const POS = require('../src/pos');
const PM = require('../src/posmenu');
const LWS = require('../src/lwsync');
const LW = require('../src/lwsource');

function setup() {
  const { db } = openDb(':memory:');
  const user = (email) => db.prepare('SELECT * FROM users WHERE email=?').get(email);
  const branches = db.prepare("SELECT b.id, b.branch_name, u.email FROM branches b JOIN users u ON u.branch_id=b.id AND u.role='BRANCH' ORDER BY b.id").all();
  const [b1, b2] = branches;
  // each item needs its order (Postgres checks the link; SQLite here does not)
  const order = db.prepare(`INSERT INTO lw_orders (order_ref, lw_branch, created_utc, local_ts, cal_date, local_hour, weekday, biz_date, channel_group, channel,
    order_type_class, status, total_h, origin, first_seen, updated_at) VALUES (?, 'TEST-BR', '2026-12-19T09:00:00.000Z', '2026-12-19 12:00:00', '2026-12-19', 12, 4,
    '2026-12-19', 'Till', 'Till', 'Pickup', 'PAID', 0, 'SYNC', '2026-12-19T09:00:00Z', '2026-12-19T09:00:00Z')`);
  for (const ref of ['TEST-O1', 'TEST-O2', 'TEST-O3', 'TEST-O4', 'TEST-O5']) order.run(ref);
  const menu = db.prepare('INSERT INTO lw_menu_items (menu_item_id, name_en, name_ar, category_en, prices, seen_at) VALUES (?,?,?,?,?,?)');
  menu.run('TEST-BURGER', 'TEST Burger', 'TEST برجر', 'TEST', JSON.stringify([{ price_id: 'P1', size: null, price: 21.74 }]), '2026-12-19T01:00:00Z');
  menu.run('TEST-WRAP', 'TEST Wrap', null, 'TEST', JSON.stringify([{ price_id: 'P2', size: null, price: 13.04 }]), '2026-12-19T01:00:00Z');
  menu.run('TEST-TEA', 'TEST Tea', null, 'TEST', JSON.stringify([{ price_id: 'P3', size: null, price: 1 }]), '2026-12-19T01:00:00Z');
  const item = db.prepare('INSERT INTO lw_order_items (order_ref, seq, menu_item_id, name, quantity_m, addons) VALUES (?,?,?,?,1000,?)');
  const adds = (...a) => JSON.stringify(a.map(([name, price]) => ({ name, quantity: 1, price })));
  item.run('TEST-O1', 1, 'TEST-BURGER', 'TEST Burger', adds(['Cheese', 0], ['Extra patty', 4.35]));
  item.run('TEST-O2', 1, 'TEST-BURGER', 'TEST Burger', adds(['Cheese', 0]));
  item.run('TEST-O3', 1, 'TEST-WRAP', 'TEST Wrap', adds(['Cheese', 0], ['Extra patty', 4.35]));
  item.run('TEST-O4', 1, 'TEST-WRAP', 'TEST Wrap', adds(['Extra patty', 3.48]));   // a one-off price: the usual one wins
  item.run('TEST-O5', 1, 'TEST-TEA', 'TEST Tea', null);
  return { db, admin: user('admin'), cfo: user('cfo'), acc: user('accounts'), br1: user(b1.email), b1, b2 };
}

test('posmenu: add-ons are filled from LazyWait orders once, items with the same extras share a group, prices get VAT', () => {
  const { db, admin, acc } = setup();
  assert.throws(() => PM.fillAddonsFromLazyWait(db, acc), /administrator and the CFO/);
  const r = PM.fillAddonsFromLazyWait(db, admin);
  assert.deepEqual(r, { groups_added: 1, addons_added: 2, items_linked: 2 });
  const { groups } = PM.listAddons(db, acc);
  assert.equal(groups.length, 1);
  const g = groups[0];
  assert.ok(g.name_en.startsWith('Extras: TEST'));
  assert.deepEqual(g.items.sort(), ['TEST-BURGER', 'TEST-WRAP']);
  assert.deepEqual(g.addons.map((a) => [a.name_en, a.price_h]), [['Cheese', 0], ['Extra patty', 500]], 'most sold first, then by name; the usual 4.35 + VAT = 5.00');
  assert.deepEqual(PM.fillAddonsFromLazyWait(db, admin), { groups_added: 0, addons_added: 0, items_linked: 0 }, 'a second fill adds nothing');
});

test('posmenu: the office edits a group; left-out add-ons are switched off; the till gets only active groups', () => {
  const { db, admin, cfo, br1, b1 } = setup();
  assert.throws(() => PM.saveGroup(db, admin, { name_en: '' }), /group’s name/);
  assert.throws(() => PM.saveGroup(db, admin, { name_en: 'TEST Sauce', min_pick: 2, max_pick: 1 }), /more than the most/);
  assert.throws(() => PM.saveGroup(db, admin, { name_en: 'TEST Sauce', addons: [{ name_en: 'Garlic', price_h: 0 }, { name_en: 'garlic', price_h: 0 }] }), /same name/);
  assert.throws(() => PM.saveGroup(db, admin, { name_en: 'TEST Sauce', min_pick: 2, addons: [{ name_en: 'Garlic', price_h: 0 }] }), /fewer add-ons/);
  const { id } = PM.saveGroup(db, cfo, { name_en: 'TEST Sauce', name_ar: 'TEST صوص', min_pick: 1, max_pick: 1, items: ['TEST-WRAP'],
    addons: [{ name_en: 'Garlic', name_ar: 'ثوم', price_h: 0 }, { name_en: 'Spicy', price_h: 100 }] });
  PM.saveGroup(db, cfo, { name_en: 'TEST Sauce', min_pick: 1, max_pick: 1, items: ['TEST-WRAP', 'TEST-TEA'], addons: [{ name_en: 'Garlic', price_h: 50 }] }, id);
  const g = PM.listAddons(db, admin).groups.find((x) => x.id === id);
  assert.deepEqual(g.addons.map((a) => [a.name_en, a.price_h, a.active]), [['Garlic', 50, true], ['Spicy', 100, false]]);
  // renaming Garlic to Chili and Spicy to Garlic in one save keeps both, each by its id
  const [ga, sp] = g.addons;
  PM.saveGroup(db, cfo, { name_en: 'TEST Sauce', min_pick: 1, max_pick: 1, items: ['TEST-WRAP', 'TEST-TEA'],
    addons: [{ id: ga.id, name_en: 'Chili', price_h: 50 }, { id: sp.id, name_en: 'Garlic', price_h: 100 }] }, id);
  const g2 = PM.listAddons(db, admin).groups.find((x) => x.id === id);
  assert.deepEqual(g2.addons.map((a) => [a.id, a.name_en, a.active]), [[ga.id, 'Chili', true], [sp.id, 'Garlic', true]]);
  PM.saveGroup(db, cfo, { name_en: 'TEST Sauce', min_pick: 1, max_pick: 1, items: ['TEST-WRAP', 'TEST-TEA'], addons: [{ name_en: 'Garlic', price_h: 50 }] }, id);
  PM.saveGroup(db, cfo, { name_en: 'TEST Off', active: false, items: ['TEST-TEA'], addons: [{ name_en: 'X', price_h: 1 }] });
  const { key } = (() => { const t = POS.createTerminal(db, admin, { branch_id: b1.id, letter: 'A' }); return POS.pair(db, br1, { code: t.code }); })();
  const boot = POS.bootstrap(db, br1, { headers: { 'x-pos-terminal': key } });
  assert.deepEqual(boot.addon_groups.map((x) => x.name_en), ['TEST Sauce'], 'switched-off groups are not sent');
  assert.deepEqual(boot.addon_groups[0].addons.map((a) => a.name_en), ['Garlic'], 'switched-off add-ons are not sent');
  assert.deepEqual(boot.item_addons, { 'TEST-WRAP': [id], 'TEST-TEA': [id] });
  assert.deepEqual(boot.menu.items.find((m) => m.menu_item_id === 'TEST-BURGER').sizes.map((s) => s.price_h), [2500], 'LazyWait 21.74 + VAT = 25.00');
});

test('posmenu: discounts are filled from LazyWait with VAT added to fixed amounts; the till gets its branch’s discounts', async () => {
  const { db, admin, br1, b1, b2 } = setup();
  db.prepare("INSERT INTO lw_branches (lw_id, name_en, branch_id, seen_at) VALUES ('LW-B1', 'TEST One', ?, '2026-12-19'), ('LW-B2', 'TEST Two', ?, '2026-12-19')").run(b1.id, b2.id);
  const pages = [
    { discounts: [{ discount_id: 'D1', name: 'TEST 20 Riyal', is_percentage: false, amount: 17.39130434782609, active: true, branch_ids: ['LW-B1', 'LW-B2'] },
      { discount_id: 'D2', name: 'TEST comp', is_percentage: true, amount: 100, active: true, is_promo_code: true, promo_code: 'A1', valid_from: '2026-12-17T21:00:00.000Z', branch_ids: ['LW-B2'] }], next_cursor: 'c2' },
    { discounts: [{ discount_id: 'D3', name: 'TEST 15%', is_percentage: true, amount: 15, active: true, minimum_spend: 43.48, branch_ids: [] },
      { discount_id: 'D4', name: 'TEST old', is_percentage: true, amount: 10, active: false },
      { discount_id: 'D5', name: 'TEST elsewhere', is_percentage: true, amount: 5, active: true, branch_ids: ['LW-B9'] }] },
  ];
  const asked = [];
  const source = LW.readOnly({ call: async (tool, args) => { asked.push([tool, args.cursor || null]); return pages[args.cursor ? 1 : 0]; } });
  assert.deepEqual(await LWS.syncDiscounts(db, source, { nowMs: Date.parse('2026-12-20T03:00:00Z') }), { discounts: 5 });
  assert.deepEqual(asked, [['list_discounts', null], ['list_discounts', 'c2']]);
  assert.deepEqual(PM.fillDiscountsFromLazyWait(db, admin), { added: 3, skipped: 1 }, 'only active ones; one for unmapped branches only is left out');
  assert.equal(PM.fillDiscountsFromLazyWait(db, admin).added, 0, 'a second fill adds nothing');
  const { discounts } = PM.listDiscounts(db, admin);
  const by = Object.fromEntries(discounts.map((d) => [d.name_en, d]));
  assert.equal(by['TEST 20 Riyal'].amount_h, 2000);
  assert.deepEqual(by['TEST 20 Riyal'].branch_ids, [b1.id, b2.id].sort((a, b) => a - b), 'only the branches it names, not every branch');
  assert.deepEqual(by['TEST 15%'].branch_ids, [], 'no branches in LazyWait = every branch');
  assert.equal(by['TEST elsewhere'], undefined);
  assert.equal(by['TEST comp (A1)'].percent_bp, 10000);
  assert.equal(by['TEST comp (A1)'].valid_from, '2026-12-18', 'Riyadh day');
  assert.deepEqual(by['TEST comp (A1)'].branch_ids, [b2.id]);
  assert.equal(by['TEST 15%'].min_spend_h, 5000);
  const t = POS.createTerminal(db, admin, { branch_id: b1.id, letter: 'A' });
  const { key } = POS.pair(db, br1, { code: t.code });
  const boot = POS.bootstrap(db, br1, { headers: { 'x-pos-terminal': key } });
  assert.deepEqual(boot.discounts.map((d) => d.name_en).sort(), ['TEST 15%', 'TEST 20 Riyal'], 'the comp is branch two’s only');
  assert.equal(PM.discountAmount(by['TEST 15%'], 2333), 350);
  assert.equal(PM.discountAmount(by['TEST 20 Riyal'], 1500), 1500, 'never more than the order');
  assert.equal(PM.discountAmount(by['TEST comp (A1)'], 2500), 2500);
});

test('posmenu: an order’s discount must be one of the list, and the sale keeps its name', () => {
  const { db, admin, br1, b1 } = setup();
  const c = POS.createCashier(db, admin, { branch_id: b1.id, name: 'TEST Cashier' });
  const cid = db.prepare('SELECT id FROM pos_cashiers WHERE name=?').get(c.name).id;
  const d = PM.saveDiscount(db, admin, { name_en: 'TEST 15%', kind: 'PERCENT', percent_bp: 1500 });
  assert.throws(() => PM.saveDiscount(db, admin, { name_en: 'TEST', kind: 'PERCENT', percent_bp: 10001 }), /more than 100%/);
  assert.throws(() => PM.saveDiscount(db, admin, { name_en: 'TEST', kind: 'AMOUNT', amount_h: 0 }), /Invalid amount/);
  const t = POS.createTerminal(db, admin, { branch_id: b1.id, letter: 'A' });
  const { key } = POS.pair(db, br1, { code: t.code });
  const order = (seq, over) => ({ uuid: crypto.randomUUID(), seq, cashier_id: cid, order_type: 'PICKUP', status: 'PAID', created_at: '2026-12-20T09:00:00.000Z',
    lines: [{ name_en: 'TEST Wrap', qty: 1, unit_price_h: 1500, addons: [{ name: 'Garlic', name_ar: 'ثوم', price_h: 500 }], total_h: 2000 }],
    subtotal_h: 2000, discount_h: 300, total_h: 1700, vat_h: 222, payments: [{ method: 'CASH', amount_h: 1700 }], ...over });
  const r = POS.sync(db, br1, { headers: { 'x-pos-terminal': key } }, { orders: [order(1, {}), order(2, { discount_id: 999 }), order(3, { discount_id: d.id })] });
  assert.deepEqual(r.rejected.map((x) => x.error), ['Invalid discount', 'Unknown discount']);
  const row = db.prepare('SELECT discount_id, discount_name FROM pos_orders WHERE seq=3').get();
  assert.deepEqual({ ...row }, { discount_id: d.id, discount_name: 'TEST 15%' });
  const line = db.prepare('SELECT addons FROM pos_order_lines').get();
  assert.deepEqual(JSON.parse(line.addons), [{ name: 'Garlic', price_h: 500, name_ar: 'ثوم' }]);
});

test('posmenu: a sale with add-ons and a discount goes through the real sync route (deep enough for add-ons)', async () => {
  const { createServer } = require('../src/server');
  const { server, db } = createServer({ dbFile: ':memory:' });
  await new Promise((r) => server.listen(0, r));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const admin = db.prepare("SELECT * FROM users WHERE email='admin'").get();
    const br = db.prepare("SELECT u.* FROM users u WHERE u.role='BRANCH' ORDER BY u.branch_id LIMIT 1").get();
    const POS = require('../src/pos');
    const PM = require('../src/posmenu');
    POS.createCashier(db, admin, { branch_id: br.branch_id, name: 'TEST Cashier' });
    const disc = PM.saveDiscount(db, admin, { name_en: 'TEST 10%', kind: 'PERCENT', percent_bp: 1000 });
    const { code } = POS.createTerminal(db, admin, { branch_id: br.branch_id, letter: 'A' });
    const json = { 'Content-Type': 'application/json' };
    const { token } = await (await fetch(base + '/api/app/login', { method: 'POST', headers: json, body: JSON.stringify({ email: br.email, password: '1234' }) })).json();
    const auth = { ...json, Authorization: `Bearer ${token}` };
    const { key } = await (await fetch(base + '/api/pos/pair', { method: 'POST', headers: auth, body: JSON.stringify({ code }) })).json();
    const lines = [{ menu_item_id: 'TEST-M1', price_id: null, name_en: 'TEST Burger', size: null, qty: 1, unit_price_h: 2500,
      addons: [{ name: 'TEST Extra patty', price_h: 500 }, { name: 'TEST Cheese', price_h: 0 }], total_h: 3000 }];
    const o = { uuid: crypto.randomUUID(), seq: 1, cashier_id: 1, order_type: 'PICKUP', status: 'PAID', created_at: '2026-12-20T09:15:00.000Z', lines,
      subtotal_h: 3000, discount_h: 300, discount_id: disc.id, discount_name: 'TEST 10%', total_h: 2700, vat_h: 352, payments: [{ method: 'CASH', amount_h: 2700 }] };
    const r = await fetch(base + '/api/pos/sync', { method: 'POST', headers: { ...auth, 'X-POS-Terminal': key }, body: JSON.stringify({ shifts: [], orders: [o] }) });
    assert.equal(r.status, 200, await r.clone().text());
    const out = await r.json();
    assert.deepEqual(out.rejected, []);
    const row = db.prepare('SELECT discount_id, discount_name FROM pos_orders WHERE uuid=?').get(o.uuid);
    assert.equal(row.discount_id, disc.id);
  } finally { server.close(); }
});

test('pos: the VAT of a total is worked out as the till’s ZATCA invoice states it', () => {
  const { vatOf } = POS.internal;
  assert.equal(vatOf(15000), 1956, '150.00: taxable 130.43, VAT 19.56 (130.43 x 15%), not 19.57');
  assert.equal(vatOf(2500), 326);
  assert.equal(vatOf(0), 0);
});
