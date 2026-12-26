'use strict';
// Menu recipes: who reads and who changes them, one recipe per menu item and size, the checks on a line,
// and the versions kept. The menu items and stock items are made up and marked TEST.
const test = require('node:test');
const assert = require('node:assert/strict');
const { openDb } = require('../src/db');
const MR = require('../src/menurecipes');
const { hashPassword } = require('../src/crypto');

function setup() {
  const { db } = openDb(':memory:');
  const user = (email) => db.prepare('SELECT * FROM users WHERE email=?').get(email);
  const mk = (role, email) => { db.prepare('INSERT INTO users (name, email, password_hash, role) VALUES (?,?,?,?)').run(`TEST ${email}`, email, hashPassword('x'), role); return user(email); };
  const menu = db.prepare('INSERT INTO lw_menu_items (menu_item_id, name_en, name_ar, category_en, prices, seen_at) VALUES (?,?,?,?,?,?)');
  menu.run('TEST-M1', 'TEST Burger', 'برجر تجربة', 'TEST Meals', JSON.stringify([{ price_id: 'P1', size: 'Regular', price: 20 }, { price_id: 'P2', size: 'Large', price: 26.09 }]), '2026-12-20T01:00:00.000Z');
  menu.run('TEST-M2', 'TEST Fries', null, 'TEST Sides', JSON.stringify([{ price_id: 'P3', size: null, price: 6.09 }]), '2026-12-20T01:00:00.000Z');
  menu.run('TEST-M3', 'TEST no price', null, null, '[]', '2026-12-20T01:00:00.000Z');
  const items = db.prepare('SELECT id, item_code FROM items WHERE active=1 ORDER BY id LIMIT 3').all();
  return { db, admin: user('admin'), cfo: mk('CFO', 'test.cfo'), acc: mk('ACCOUNTANT', 'test.acc'), mgr: mk('WAREHOUSE_MANAGER', 'test.mgr'), branch: mk('MARKETING', 'test.mkt'), items };
}
const item = (r, id) => r.items.find((m) => m.menu_item_id === id);

test('menu recipes: the list has every menu item with its sizes; only the administrator and the CFO change them', () => {
  const x = setup();
  const r = MR.list(x.db, x.acc);
  assert.equal(r.can_edit, false);
  assert.equal(MR.list(x.db, x.cfo).can_edit, true);
  assert.equal(MR.list(x.db, x.mgr).can_edit, false, 'a manager reads');
  assert.throws(() => MR.list(x.db, x.branch), /do not have access/);
  assert.deepEqual(item(r, 'TEST-M1').sizes.map((z) => [z.size_key, z.size, z.price_h]), [['P1', 'Regular', 2300], ['P2', 'Large', 3000]], 'two sizes, prices with VAT');
  assert.deepEqual(item(r, 'TEST-M2').sizes.map((z) => [z.size_key, z.price_h]), [['P3', 700]], 'one size keeps the till\'s own key');
  assert.deepEqual(item(r, 'TEST-M3').sizes.map((z) => [z.size_key, z.price_h]), [['', null]]);
  assert.equal(r.without_recipe, 4);
  assert.ok(r.inputs.length >= 3 && r.inputs.every((i) => i.item_code && i.unit));

  const [a, b] = x.items;
  assert.throws(() => MR.save(x.db, x.acc, 'TEST-M1', { size_key: 'P1', lines: [{ item_id: a.id, quantity: '0.2' }] }), /Only the administrator and the CFO/);
  assert.throws(() => MR.save(x.db, x.mgr, 'TEST-M1', { size_key: 'P1', lines: [] }), /Only the administrator and the CFO/);
  assert.deepEqual(MR.save(x.db, x.cfo, 'TEST-M1', { size_key: 'P1', lines: [{ item_id: a.id, quantity: '0.2' }, { item_id: b.id, quantity: '0.0125' }, { item_id: '', quantity: '' }] }), { ok: true, lines: 2 });
  assert.deepEqual(MR.save(x.db, x.admin, 'TEST-M2', { size_key: 'P3', lines: [{ item_id: b.id, quantity: 1 }] }), { ok: true, lines: 1 });
  const after = MR.list(x.db, x.admin);
  assert.deepEqual(item(after, 'TEST-M1').sizes[0].lines.map((l) => [l.item_id, l.quantity, l.item_code]), [[a.id, 0.2, a.item_code], [b.id, 0.0125, b.item_code]]);
  assert.equal(item(after, 'TEST-M1').sizes[0].version, 1);
  assert.deepEqual(item(after, 'TEST-M1').sizes[1].lines, [], 'the other size keeps its own recipe');
  assert.equal(after.without_recipe, 2);
  const log = x.db.prepare("SELECT summary FROM audit_log WHERE action='MENU_RECIPE_CHANGED' ORDER BY id").all().map((l) => l.summary);
  assert.deepEqual(log, [`Menu recipe for TEST Burger (Regular): 0.2 × ${a.item_code}, 0.0125 × ${b.item_code}`, `Menu recipe for TEST Fries: 1 × ${b.item_code}`]);
});

test('menu recipes: a line is checked, and every change is kept as a version', () => {
  const x = setup();
  const [a, b, c] = x.items;
  const save = (lines, size = 'P1', id = 'TEST-M1') => MR.save(x.db, x.admin, id, { size_key: size, lines });
  assert.throws(() => save([{ item_id: a.id, quantity: '0' }]), /above 0, with up to 4 decimals/);
  assert.throws(() => save([{ item_id: a.id, quantity: '0.12345' }]), /up to 4 decimals/);
  assert.throws(() => save([{ item_id: a.id, quantity: 'two' }]), /up to 4 decimals/);
  assert.throws(() => save([{ item_id: a.id, quantity: '1' }, { item_id: a.id, quantity: '2' }]), /listed twice/);
  assert.throws(() => save([{ item_id: 999999, quantity: '1' }]), /Unknown or inactive item/);
  x.db.prepare('UPDATE items SET active=0 WHERE id=?').run(c.id);
  assert.throws(() => save([{ item_id: c.id, quantity: '1' }]), /Unknown or inactive item/);
  assert.throws(() => save([{ item_id: a.id, quantity: '1' }], 'P9'), /Menu item not found/, 'a size the item does not have');
  assert.throws(() => save([{ item_id: a.id, quantity: '1' }], '', 'TEST-M1'), /Menu item not found/, 'an item with sizes has no recipe for the whole item');
  assert.throws(() => save([{ item_id: a.id, quantity: '1' }], '', 'TEST-NONE'), /Menu item not found/);
  assert.throws(() => MR.save(x.db, x.admin, 'TEST-M1', { size_key: 'P1', lines: 'x' }), /must be a list/);
  assert.equal(save([], 'P1').lines, 0, 'saving nothing where nothing was is not a version');
  assert.deepEqual(MR.versions(x.db, x.acc, 'TEST-M1', { size: 'P1' }), []);

  save([{ item_id: a.id, quantity: '0.2' }]);
  save([{ item_id: a.id, quantity: '0.2' }]); // the same again: no new version
  save([{ item_id: b.id, quantity: '2' }, { item_id: a.id, quantity: '0.25' }]);
  save([]); // the recipe is removed; the versions stay
  const v = MR.versions(x.db, x.acc, 'TEST-M1', { size: 'P1' });
  assert.deepEqual(v.map((r) => [r.version, r.lines.map((l) => `${l.quantity}x${l.item_code}`).join('+'), r.created_by_name]),
    [[3, '', x.admin.name], [2, `0.25x${a.item_code}+2x${b.item_code}`, x.admin.name], [1, `0.2x${a.item_code}`, x.admin.name]]);
  assert.deepEqual(MR.versions(x.db, x.acc, 'TEST-M1', { size: 'P2' }), []);
  assert.throws(() => MR.versions(x.db, x.branch, 'TEST-M1', { size: 'P1' }), /do not have access/);
  assert.throws(() => x.db.prepare('UPDATE menu_recipe_versions SET version=9').run(), /never changed/);
  assert.throws(() => x.db.prepare('DELETE FROM menu_recipe_versions').run(), /never deleted/);

  // the recipe in force at a time, for expected stock use and cost
  const K = MR.internal.keyOf('TEST-M1', 'P1');
  assert.deepEqual(MR.internal.recipeOn(x.db)(K, '9999-01-01T00:00:00.000Z'), [], 'removed since');
  assert.deepEqual(MR.internal.recipeOn(x.db)(K, '2000-01-01T00:00:00.000Z').map((l) => l.quantity), [0.2], 'before the first version, the first one');
  assert.equal(MR.internal.recipeOn(x.db)(MR.internal.keyOf('TEST-M1', 'P2'), '9999-01-01T00:00:00.000Z'), null, 'never had one');
});

test('menu recipes: a recipe stays with its size when the till adds or removes a size', () => {
  const x = setup();
  const [a, b] = x.items;
  const prices = (list) => x.db.prepare("UPDATE lw_menu_items SET prices=? WHERE menu_item_id='TEST-M2'").run(JSON.stringify(list));
  const seen = () => item(MR.list(x.db, x.admin), 'TEST-M2').sizes.map((z) => [z.size_key, z.size, z.lines.map((l) => l.quantity), z.version]);
  const R = { price_id: 'P3', size: 'Regular', price: 6.09 }, L = { price_id: 'P4', size: 'Large', price: 9 };
  MR.save(x.db, x.admin, 'TEST-M2', { size_key: 'P3', lines: [{ item_id: a.id, quantity: '0.1' }] });
  assert.deepEqual(seen(), [['P3', null, [0.1], 1]]);
  prices([R, L]);
  assert.deepEqual(seen(), [['P3', 'Regular', [0.1], 1], ['P4', 'Large', [], null]], 'the first size keeps its recipe; the new one has none');
  assert.equal(MR.versions(x.db, x.admin, 'TEST-M2', { size: 'P3' }).length, 1, 'and its history');
  MR.save(x.db, x.admin, 'TEST-M2', { size_key: 'P4', lines: [{ item_id: b.id, quantity: '0.3' }] });
  prices([L]);
  assert.deepEqual(seen(), [['P4', null, [0.3], 1]], 'the size that is left keeps its own recipe, not the removed one\'s');
  prices([L, R]);
  assert.deepEqual(seen(), [['P4', 'Large', [0.3], 1], ['P3', 'Regular', [0.1], 1]], 'a size that comes back has its recipe again');
});

test('menu recipes: the pages answer through the server, a text id with a space included', async () => {
  const crypto = require('node:crypto');
  const { createServer } = require('../src/server');
  const { server, db } = createServer({ dbFile: ':memory:', timers: false });
  await new Promise((r) => server.listen(0, r));
  try {
    const base = `http://localhost:${server.address().port}/api/menu-recipes`;
    assert.equal((await fetch(base)).status, 401);
    db.prepare('INSERT INTO lw_menu_items (menu_item_id, name_en, prices, seen_at) VALUES (?,?,?,?)').run('TEST M 1', 'TEST Wrap', JSON.stringify([{ price_id: 'P1', size: 'Regular', price: 10 }, { price_id: 'P2', size: 'Large', price: 14 }]), '2026-12-20T01:00:00.000Z');
    const as = (role) => {
      const token = crypto.randomBytes(32).toString('hex');
      let u = db.prepare('SELECT id FROM users WHERE role=?').get(role);
      if (!u) { db.prepare('INSERT INTO users (name, email, password_hash, role) VALUES (?,?,?,?)').run(`TEST ${role}`, `test.${role.toLowerCase()}@example.test`, hashPassword('x'), role); u = db.prepare('SELECT id FROM users WHERE role=?').get(role); }
      db.prepare('UPDATE users SET must_change_password=0 WHERE id=?').run(u.id);
      db.prepare('INSERT INTO sessions (token, user_id, expires_at) VALUES (?,?,?)').run(crypto.createHash('sha256').update(token).digest('hex'), u.id, new Date(Date.now() + 3600e3).toISOString());
      return (method, path = '', body) => fetch(base + path, { method, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) });
    };
    const cfo = as('CFO'), acc = as('ACCOUNTANT'), mkt = as('MARKETING');
    assert.equal((await mkt('GET')).status, 403);
    const seen = await (await acc('GET')).json();
    assert.equal(seen.can_edit, false);
    assert.deepEqual(seen.items.map((m) => m.menu_item_id), ['TEST M 1']);
    const [a] = seen.inputs;
    const id = encodeURIComponent('TEST M 1');
    assert.equal((await acc('PUT', `/${id}`, { size_key: 'P1', lines: [{ item_id: a.id, quantity: '0.5' }] })).status, 403);
    assert.equal((await cfo('PUT', `/${id}`, { size_key: 'P1', lines: [{ item_id: a.id, quantity: '0.00001' }] })).status, 400);
    assert.deepEqual(await (await cfo('PUT', `/${id}`, { size_key: 'P1', lines: [{ item_id: a.id, quantity: '0.5' }] })).json(), { ok: true, lines: 1 });
    const v = await (await acc('GET', `/${id}/versions?size=P1`)).json();
    assert.deepEqual(v.map((r) => [r.version, r.lines.map((l) => l.quantity)]), [[1, [0.5]]]);
    assert.equal((await cfo('PUT', '/TEST-NONE', { lines: [] })).status, 404);
  } finally { server.close(); }
});
