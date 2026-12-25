'use strict';
// Price check: the till's prices beside the Spicy Meal app's and the delivery apps', size by size. The app's menu is a fake one.
const test = require('node:test');
const assert = require('node:assert/strict');
const { openDb } = require('../src/db');
const { hashPassword } = require('../src/crypto');
const { SmaError } = require('../src/smaclient');
const P = require('../src/pricecheck');

const NOW = '2026-12-20T01:00:00.000Z';
const TILL = [ // prices without VAT, as the till keeps them
  ['T1', 'TEST Burger', 'تجربة برجر', 'Meals', [{ price_id: 'T1R', size: 'Regular', price: 20 }, { price_id: 'T1L', size: 'Large', price: 24 }]], // 23.00, 27.60
  ['T2', 'TEST Hummus', 'تجربة حمص', 'Sides', [{ price_id: 'T2R', size: 'Regular', price: 6.09 }]], // 7.00
  ['T3', 'TEST Fries', 'تجربة بطاطس', 'Sides', [{ price_id: 'T3R', size: 'Regular', price: 8 }]], // 9.20
  ['T4', 'TEST Water', null, 'Drinks', [{ price_id: 'T4R', size: 'Regular', price: 1.74 }]], // 2.00
  ['T5', 'TEST Bag', null, 'Other', [{ price_id: 'T5R', size: 'Regular', price: 0 }]],
  ['T6', 'TEST Cup', null, 'Other', []],
];
const APP_MENU = {
  categories: [{ id: 'c1', is_active: true }, { id: 'c2', is_active: false }],
  products: [
    { id: 'a1', category_id: 'c1', name_en: 'Big burger', name_ar: 'برجر كبير', price: 23, is_active: true, lazywait_item_id: 'T1', lazywait_price_id: null, variants: [
      { id: 'v1', name_en: 'Regular', name_ar: 'عادي', price: 23, is_active: true, lazywait_price_id: 'T1R' }, { id: 'v2', name_en: 'Large', name_ar: 'كبير', price: 29, is_active: true, lazywait_price_id: 'T1L' }] },
    { id: 'a2', category_id: 'c1', name_en: 'test  hummus', name_ar: null, price: 7, is_active: true, lazywait_item_id: 'gone', lazywait_price_id: null, variants: [] }, // its POS link is old: the name says it
    { id: 'a3', category_id: 'c2', name_en: 'TEST Fries', name_ar: null, price: 9.2, is_active: true, lazywait_item_id: 'T3', lazywait_price_id: null, variants: [] }, // its category is hidden
    { id: 'a4', category_id: 'c1', name_en: 'TEST Mineral Water', name_ar: null, price: 2, is_active: true, lazywait_item_id: null, lazywait_price_id: null, variants: [] },
  ],
};
function setup() {
  const { db } = openDb(':memory:');
  db.prepare('DELETE FROM lw_menu_items').run();
  const put = db.prepare('INSERT INTO lw_menu_items (menu_item_id, name_en, name_ar, category_en, prices, seen_at) VALUES (?,?,?,?,?,?)');
  for (const [id, en, ar, cat, prices] of TILL) put.run(id, en, ar, cat, JSON.stringify(prices), NOW);
  put.run('OLD', 'TEST Old wrap', null, 'Meals', JSON.stringify([{ price_id: 'O1', size: 'Regular', price: 10 }]), '2026-11-01T01:00:00.000Z');
  const user = (role) => { let u = db.prepare('SELECT * FROM users WHERE role=?').get(role); if (!u) { db.prepare('INSERT INTO users (name, email, password_hash, role) VALUES (?,?,?,?)').run(`TEST ${role}`, `test.${role.toLowerCase()}@example.test`, hashPassword('x'), role); u = db.prepare('SELECT * FROM users WHERE role=?').get(role); } return u; };
  const menu = structuredClone(APP_MENU);
  const src = { connected: () => true, readMenu: async () => menu };
  return { db, admin: user('ADMIN'), mkt: user('MARKETING'), acc: user('ACCOUNTANT'), src, menu };
}
const place = (v, key) => v.places.find((p) => p.key === String(key));
const cell = (v, id, key) => { const c = v.rows.find((r) => r.id === id).cells[String(key)]; return c && [c.state, c.price_h, c.expected_h, c.note ? c.note.reason : null]; };
const lines = (...l) => l.map(([name_en, price, size]) => ({ name_en, price, size }));

test('price check: the till beside the app, by its POS link and then by name; hidden items count as not sold', async () => {
  const x = setup();
  const v = await P.view(x.db, x.mkt, x.src);
  assert.deepEqual(v.rows.map((r) => [r.id, r.size, r.price_h]), [['T4|T4R', null, 200], ['T1|T1R', 'Regular', 2300], ['T1|T1L', 'Large', 2760], ['T3|T3R', null, 920], ['T2|T2R', null, 700]], 'an item the till dropped is left out');
  assert.equal(v.till.no_price, 2, 'items with no price are counted, not compared');
  assert.deepEqual(cell(v, 'T1|T1R', 'APP'), ['SAME', 2300, 2300, null]);
  assert.deepEqual(cell(v, 'T1|T1L', 'APP'), ['DIFF', 2900, 2760, null]);
  assert.deepEqual(cell(v, 'T2|T2R', 'APP'), ['SAME', 700, 700, null], '6.09 without VAT is 7.00, and an old POS link falls back to the name');
  assert.deepEqual(cell(v, 'T3|T3R', 'APP'), ['MISSING', null, 920, null]);
  assert.equal(v.rows.find((r) => r.id === 'T3|T3R').cells.APP.hidden, true);
  assert.deepEqual(cell(v, 'T4|T4R', 'APP'), ['MISSING', null, 200, null]);
  assert.deepEqual(v.extras.map((e) => [e.place, e.key, e.price_h, e.suggest]), [['APP', 'p:a4', 200, 'T4|T4R']], 'a name that is alike is offered, not taken');
  assert.deepEqual(place(v, 'APP').counts, { same: 2, diff: 1, missing: 2, extra: 1, on_purpose: 0 });
  await assert.rejects(P.view(x.db, x.acc, x.src), /do not have access/);

  // somebody says which item it is; and can take it back
  assert.throws(() => P.match(x.db, x.mkt, { place: 'APP', other_key: 'p:a4', id: 'T9|X' }), /Menu item not found/);
  P.match(x.db, x.mkt, { place: 'APP', other_key: 'p:a4', id: 'T4|T4R' });
  let w = await P.view(x.db, x.mkt, x.src);
  assert.deepEqual(cell(w, 'T4|T4R', 'APP'), ['SAME', 200, 200, null]);
  assert.equal(w.extras.length, 0);
  P.match(x.db, x.mkt, { place: 'APP', other_key: 'p:a2', id: null });
  w = await P.view(x.db, x.mkt, x.src);
  assert.deepEqual([cell(w, 'T2|T2R', 'APP')[0], w.extras.map((e) => [e.key, e.suggest])], ['MISSING', [['p:a2', null]]], '"not the same item" also stops the match by name, and the item is not offered again');

  // the app cannot be read, or is not connected: said so, nothing guessed
  const off = await P.view(x.db, x.mkt, { connected: () => true, readMenu: async () => { throw new SmaError(502, 'Could not reach the Spicy Meal App'); } });
  assert.deepEqual([place(off, 'APP').state, place(off, 'APP').error, off.rows[0].cells], ['NOT_READ', 'Could not reach the Spicy Meal App', {}]);
  assert.equal(place(await P.view(x.db, x.mkt, { connected: () => false }), 'APP').state, 'NOT_CONNECTED');
});

test('price check: a delivery app with its markup, its price file, typed prices', async () => {
  const x = setup();
  const src = { connected: () => false };
  const add = (b) => P.savePlace(x.db, x.mkt, null, { name_en: 'TEST Delivery', name_ar: 'تجربة توصيل', markup: '10', allow: '0.50', ...b });
  assert.throws(() => add({ name_ar: '' }), /name in Arabic/);
  assert.throws(() => add({ markup: '10.555' }), /markup must be a number/);
  assert.throws(() => add({ markup: '-5' }), /markup must be a number/);
  const { id } = add();
  assert.throws(() => add({ name_ar: 'آخر' }), /already a delivery app/);
  let v = await P.view(x.db, x.mkt, src);
  assert.deepEqual([place(v, id).state, v.rows[0].cells], ['NO_LIST', {}], 'no list yet: nothing is called missing');

  // only checked first; bad rows are named and left out
  const file = [...lines(['TEST Burger', '25.50', 'Regular'], ['TEST Burger', '٣٠٫٩٠', 'Large'], ['TEST Hummus', '7.70 SAR'], ['TEST Dip', '3'], ['', '4'], ['TEST Tea', 'free'], ['TEST Tea', ''], ['test hummus', '8'])];
  const seen = P.saveList(x.db, x.mkt, id, { file_name: 'list.csv', lines: file });
  assert.deepEqual([seen.saved, seen.counts], [false, { new: 4, changed: 0, same: 0, gone: 0, no_price: 1, left_out: 3 }]);
  assert.deepEqual(seen.rows.filter((r) => r.problem).map((r) => [r.row, r.problem]), [[5, 'No item name'], [6, 'This is not a price'], [8, 'The same item is in the list twice, with another price']]);
  assert.equal(x.db.prepare('SELECT COUNT(*) n FROM price_lines').get().n, 0);
  assert.equal(P.saveList(x.db, x.mkt, id, { file_name: 'list.csv', lines: file, confirm: true }).lines, 4);
  v = await P.view(x.db, x.mkt, src);
  assert.deepEqual(cell(v, 'T1|T1R', id), ['SAME', 2550, 2530, null], '20 halalas from 25.30 is inside the allowed 0.50');
  assert.deepEqual(cell(v, 'T1|T1L', id), ['SAME', 3090, 3036, null].map((c, i) => (i === 0 ? 'DIFF' : c)));
  assert.deepEqual(cell(v, 'T2|T2R', id), ['SAME', 770, 770, null]);
  assert.deepEqual(cell(v, 'T3|T3R', id)[0], 'MISSING');
  assert.deepEqual(v.extras.map((e) => e.name_en), ['TEST Dip']);
  assert.deepEqual([place(v, id).file_name, place(v, id).list_by_name, place(v, id).lines], ['list.csv', x.mkt.name, 4]);

  // typed by hand: changed, added, and taken off
  P.typePrice(x.db, x.mkt, id, { id: 'T1|T1L', price: '30.36' });
  P.typePrice(x.db, x.mkt, id, { id: 'T3|T3R', price: '10' });
  P.typePrice(x.db, x.mkt, id, { id: 'T2|T2R', price: '' });
  assert.throws(() => P.typePrice(x.db, x.mkt, id, { id: 'T3|T3R', price: 'ten' }), /Enter a price/);
  assert.throws(() => P.typePrice(x.db, x.mkt, 'APP', { id: 'T3|T3R', price: '10' }), /Delivery app not found/);
  v = await P.view(x.db, x.mkt, src);
  assert.deepEqual([cell(v, 'T1|T1L', id), cell(v, 'T3|T3R', id), cell(v, 'T2|T2R', id)], [['SAME', 3036, 3036, null], ['SAME', 1000, 1012, null], ['MISSING', null, 770, null]]);

  assert.throws(() => P.match(x.db, x.mkt, { place: String(id), other_key: 't:T3|T3R', id: null }), /This price was typed/);
  // a typed line somebody gave to another item: its own item can still get a price
  P.match(x.db, x.mkt, { place: String(id), other_key: 't:T3|T3R', id: 'T4|T4R' });
  P.typePrice(x.db, x.mkt, id, { id: 'T3|T3R', price: '10' });
  v = await P.view(x.db, x.mkt, src);
  assert.deepEqual([cell(v, 'T3|T3R', id)[1], cell(v, 'T4|T4R', id)[1]], [1000, 1000]);
  P.typePrice(x.db, x.mkt, id, { id: 'T4|T4R', price: '' });
  v = await P.view(x.db, x.mkt, src);

  // a new file replaces the list; what somebody matched before is remembered
  P.match(x.db, x.mkt, { place: String(id), other_key: v.extras[0].key, id: 'T2|T2R' });
  const again = P.saveList(x.db, x.mkt, id, { file_name: 'new.xlsx', lines: lines(['TEST Dip', '7.70'], ['TEST Fries', '11']), confirm: true });
  assert.deepEqual(again.counts, { new: 0, changed: 2, same: 0, gone: 2, no_price: 0, left_out: 0 });
  v = await P.view(x.db, x.mkt, src);
  assert.deepEqual([cell(v, 'T2|T2R', id)[0], cell(v, 'T3|T3R', id)[0], v.extras.length], ['SAME', 'DIFF', 0]);

  // a typed price does not forget what somebody matched: the line comes back in a later list
  P.saveList(x.db, x.mkt, id, { file_name: 'c.csv', lines: lines(['TEST Fries', '11']), confirm: true });
  P.typePrice(x.db, x.mkt, id, { id: 'T2|T2R', price: '7.70' });
  P.saveList(x.db, x.mkt, id, { file_name: 'd.csv', lines: lines(['TEST Dip', '7.70'], ['TEST Fries', '11']), confirm: true });
  v = await P.view(x.db, x.mkt, src);
  assert.deepEqual([cell(v, 'T2|T2R', id)[0], v.extras.length], ['SAME', 0]);
  // the till made the item again under a new number: the name finds it, whatever was chosen for the old one
  P.match(x.db, x.mkt, { place: String(id), other_key: 'n:test fries|', id: 'T3|T3R' });
  x.db.prepare("UPDATE lw_menu_items SET menu_item_id='T3b' WHERE menu_item_id='T3'").run();
  v = await P.view(x.db, x.mkt, src);
  assert.equal(cell(v, 'T3b|T3R', id)[1], 1100);

  // switched off: kept, but not compared
  P.savePlace(x.db, x.mkt, id, { name_en: 'TEST Delivery', name_ar: 'تجربة توصيل', markup: '10', allow: '0.50', active: false });
  v = await P.view(x.db, x.mkt, src);
  assert.deepEqual([place(v, id).state, v.rows[0].cells], ['OFF', {}]);
  assert.deepEqual(x.db.prepare("SELECT DISTINCT action FROM audit_log WHERE entity='price_check' ORDER BY action").all().map((r) => r.action), ['PRICE_ITEM_MATCHED', 'PRICE_LIST_SAVED', 'PRICE_PLACE_ADDED', 'PRICE_PLACE_CHANGED', 'PRICE_TYPED']);
});

test('price check: a difference on purpose, with a reason, until one of the two prices changes', async () => {
  const x = setup();
  const items = [{ place: 'APP', id: 'T1|T1L' }, { place: 'APP', id: 'T4|T4R' }, { place: 'APP', other_key: 'p:a4' }, { place: 'APP', id: 'T1|T1R' }];
  await assert.rejects(P.mark(x.db, x.mkt, { items, reason: ' ' }, x.src), /Write the reason/);
  await assert.rejects(P.mark(x.db, x.mkt, { items: [], reason: 'x' }, x.src), /Choose at least one line/);
  await assert.rejects(P.mark(x.db, x.mkt, { items: [items[3]], reason: 'x' }, x.src), /prices changed a moment ago/, 'a price that is the same cannot be marked');
  await assert.rejects(P.mark(x.db, x.mkt, { items: [{ ...items[0], till_h: 2760, price_h: 2800 }], reason: 'x' }, x.src), /prices changed a moment ago/, 'the person saw another price');
  assert.deepEqual(await P.mark(x.db, x.mkt, { items: [{ ...items[0], till_h: 2760, price_h: 2900 }, items[1], { ...items[2], price_h: 200 }, items[3]], reason: 'TEST app offer' }, x.src), { ok: true, marked: 3, changed: 1 });
  await assert.rejects(P.mark(x.db, x.mkt, { items: [items[0]], reason: 'x' }, x.src), /already marked/);
  let v = await P.view(x.db, x.mkt, x.src);
  assert.deepEqual([cell(v, 'T1|T1L', 'APP')[3], cell(v, 'T4|T4R', 'APP')[3], v.extras[0].note.reason], ['TEST app offer', 'TEST app offer', 'TEST app offer']);
  assert.deepEqual(place(v, 'APP').counts, { same: 2, diff: 0, missing: 1, extra: 0, on_purpose: 3 });

  // the till's price goes up: a price difference has to be looked at again, "not sold there" stays on purpose
  for (const [id, price] of [['T1', 25], ['T4', 2]]) x.db.prepare('UPDATE lw_menu_items SET prices=? WHERE menu_item_id=?').run(JSON.stringify(TILL.find((t) => t[0] === id)[4].map((p) => (p.size === 'Regular' && id === 'T1' ? p : { ...p, price }))), id);
  v = await P.view(x.db, x.mkt, x.src);
  assert.deepEqual([cell(v, 'T1|T1L', 'APP'), cell(v, 'T4|T4R', 'APP')[3]], [['DIFF', 2900, 2875, null], 'TEST app offer']);

  // the item appears in the app: the mark no longer hides anything
  x.menu.products.push({ id: 'a9', category_id: 'c1', name_en: 'TEST Water', name_ar: null, price: 3, is_active: true, lazywait_item_id: 'T4', lazywait_price_id: 'T4R', variants: [] });
  v = await P.view(x.db, x.mkt, x.src);
  assert.deepEqual(cell(v, 'T4|T4R', 'APP'), ['DIFF', 300, 230, null]);

  P.unmark(x.db, x.mkt, v.extras[0].note.id);
  assert.throws(() => P.unmark(x.db, x.mkt, v.extras[0].note.id), /already gone/);
  assert.equal((await P.view(x.db, x.mkt, x.src)).extras[0].note, undefined);
  assert.throws(() => P.unmark(x.db, x.acc, 1), /do not have access/);
});

test('price check: names two till items share say nothing, and a hidden twin never takes the place of the one on sale', () => {
  const { pair, priceOf, expected } = P.internal;
  const till = [{ id: 'A|1', menu_item_id: 'A', size_key: '1', name_en: 'TEST Rice', size: null }, { id: 'B|1', menu_item_id: 'B', size_key: '1', name_en: 'TEST Rice', size: null }, { id: 'C|1', menu_item_id: 'C', size_key: '1', name_en: 'TEST Soup', size: null }];
  assert.equal(pair(till, [{ key: 'x', name_en: 'TEST Rice', price_h: 1 }], new Map()).how.size, 0);
  const two = pair(till, [{ key: 'h', name_en: 'TEST Soup', price_h: 1, hidden: true }, { key: 's', name_en: 'TEST Soup', price_h: 2, hidden: false }], new Map());
  assert.equal(two.taken.get('C|1').key, 's');
  assert.deepEqual(['25', '25.5', '1,250.00', 'SAR 25.50', '25 ريال', '٢٥٫٥', '25.555', '0', '-3', 'x', ''].map(priceOf), [2500, 2550, 125000, 2550, 2500, 2550, null, null, null, null, null]);
  assert.equal(expected(700, 1500), 805);
});

test('price check: the pages answer through the server; only the administrator and marketing', async () => {
  const crypto = require('node:crypto');
  const { createServer } = require('../src/server');
  const { server, db } = createServer({ dbFile: ':memory:', timers: false });
  await new Promise((r) => server.listen(0, r));
  try {
    const base = `http://localhost:${server.address().port}/api/price-check`;
    assert.equal((await fetch(base)).status, 401);
    db.prepare('INSERT INTO lw_menu_items (menu_item_id, name_en, prices, seen_at) VALUES (?,?,?,?)').run('T 1', 'TEST Wrap', JSON.stringify([{ price_id: 'P1', size: 'Regular', price: 10 }]), NOW);
    const as = (role) => {
      const token = crypto.randomBytes(32).toString('hex');
      let u = db.prepare('SELECT id FROM users WHERE role=?').get(role);
      if (!u) { db.prepare('INSERT INTO users (name, email, password_hash, role) VALUES (?,?,?,?)').run(`TEST ${role}`, `test.${role.toLowerCase()}@example.test`, hashPassword('x'), role); u = db.prepare('SELECT id FROM users WHERE role=?').get(role); }
      db.prepare('UPDATE users SET must_change_password=0 WHERE id=?').run(u.id);
      db.prepare('INSERT INTO sessions (token, user_id, expires_at) VALUES (?,?,?)').run(crypto.createHash('sha256').update(token).digest('hex'), u.id, new Date(Date.now() + 3600e3).toISOString());
      return async (method, path = '', body) => { const r = await fetch(base + path, { method, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) }); return [r.status, await r.json()]; };
    };
    const mkt = as('MARKETING'), cfo = as('CFO');
    assert.equal((await cfo('GET'))[0], 403);
    const [, { id }] = await mkt('POST', '/places', { name_en: 'TEST Delivery', name_ar: 'تجربة توصيل', markup: '0', allow: '0' });
    assert.equal((await mkt('PUT', `/places/${id}/list`, { file_name: 'a.csv', lines: [{ name_en: 'TEST Wrap', price: '12' }], confirm: true }))[1].saved, true);
    let v = (await mkt('GET'))[1];
    assert.deepEqual([v.places[0].state, v.rows[0].cells[id].state], ['NOT_CONNECTED', 'DIFF']);
    assert.equal((await mkt('POST', '/marks', { reason: 'TEST', items: [{ place: String(id), id: 'T 1|P1' }] }))[0], 200);
    v = (await mkt('GET'))[1];
    assert.equal((await mkt('DELETE', `/marks/${v.rows[0].cells[id].note.id}`))[0], 200);
    assert.equal((await mkt('PUT', `/places/${id}/price`, { id: 'T 1|P1', price: '11.50' }))[0], 200);
    assert.equal((await mkt('PUT', `/places/${id}`, { name_en: 'TEST Delivery', name_ar: 'تجربة توصيل', markup: '5', allow: '1', active: true }))[0], 200);
    assert.equal((await mkt('POST', '/matches', { place: String(id), other_key: 'n:test wrap|', id: null }))[0], 200);
    v = (await mkt('GET'))[1];
    assert.deepEqual([v.rows[0].cells[id].state, v.extras.length], ['MISSING', 1]);
  } finally { server.close(); }
});
