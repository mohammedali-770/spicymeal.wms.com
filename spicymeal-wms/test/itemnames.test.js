'use strict';
// Item names in the reader's language: the list of both names that the Arabic site loads once, and the
// screen code that puts the Arabic name first.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { openDb } = require('../src/db');
const S = require('../src/services');

const PUB = path.join(__dirname, '..', 'public');
const read = (f) => fs.readFileSync(path.join(PUB, f), 'utf8');

test('item names: every item is listed with both names, inactive ones too', () => {
  const { db } = openDb(':memory:');
  const it = db.prepare('SELECT id FROM items ORDER BY id LIMIT 1').get();
  db.prepare("UPDATE items SET active=0, item_name_ar='دجاج' WHERE id=?").run(it.id);
  const rows = S.itemNames(db);
  assert.equal(rows.length, db.prepare('SELECT COUNT(*) n FROM items').get().n);
  const r = rows.find((x) => x.id === it.id);
  assert.deepEqual(Object.keys(r).sort(), ['id', 'item_code', 'item_name', 'item_name_ar']);
  assert.equal(r.item_name_ar, 'دجاج');
});

test('item names: the route is open to every signed-in role', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'server.js'), 'utf8');
  const line = src.split('\n').find((l) => l.includes("'/api/items/names'"));
  for (const role of ['BR', 'MGR', 'ACC', 'CFO', 'ADM', 'DRV', 'SUP', 'TEC', "'CASH_COLLECTOR'", "'MARKETING'", "'GR_OFFICER'", "'HR_MANAGER'", "'EMPLOYEE'", "'CALL_CENTER'"]) assert.ok(line.includes(role), role);
});

// the screen helpers, run with the language fixed
function helpers(lang) {
  const ctx = vm.createContext({ LANG: lang, GET: async () => [], withPic: (l, name) => name });
  const src = read('app.js');
  const from = src.indexOf('const NAMES = {'), to = src.indexOf('const itemCell =');
  vm.runInContext(`const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));\n${src.slice(from, to)}\nglobalThis.out = { iName, iBlock, NAMES };`, ctx);
  return ctx.out;
}

test('item names: Arabic first with English small in Arabic, English first in English', () => {
  const ar = helpers('ar');
  const line = ar.iName({ item_name: 'Chicken <Whole>', item_name_ar: 'دجاج كامل' });
  assert.match(line, /^<span class="in-ar"[^>]*>دجاج كامل<\/span> <span class="in-en"[^>]*>Chicken &lt;Whole&gt;<\/span>$/);
  assert.equal(ar.iName({ item_name: 'Oil' }), 'Oil', 'no Arabic name: the English one, nothing else');
  const en = helpers('en');
  assert.equal(en.iName({ item_name: 'Chicken', item_name_ar: 'دجاج' }), 'Chicken <span class="ar" data-noi18n>دجاج</span>');
  assert.equal(en.iName({ item_name: 'Oil' }), 'Oil');
  // two lines: the main name on the first
  assert.match(ar.iBlock({ item_name: 'Chicken', item_name_ar: 'دجاج' }, ' <i>x</i>'), /^<div class="iname"[^>]*>دجاج <i>x<\/i><\/div><div class="ar"[^>]*>Chicken<\/div>$/);
  assert.match(en.iBlock({ item_name: 'Chicken', item_name_ar: 'دجاج' }), /^<div class="iname"[^>]*>Chicken<\/div><div class="ar"[^>]*>دجاج<\/div>$/);
});

test('item names: lines without an Arabic name look it up by item id, then by code', () => {
  const ar = helpers('ar');
  ar.NAMES.id.set(7, 'زيت'); ar.NAMES.code.set('W0002', 'ملح');
  assert.match(ar.iName({ item_id: 7, item_name: 'Oil' }), /^<span class="in-ar"[^>]*>زيت</);
  assert.match(ar.iName({ item_code: 'W0002', item_name: 'Salt' }), /^<span class="in-ar"[^>]*>ملح</);
  assert.equal(ar.iName({ item_id: 9, item_code: 'W0009', item_name: 'Flour' }), 'Flour');
});
