'use strict';
// People who hear the screen: a field without its own words gets a name from its table or the text before it.
// Also the size of the pictures every phone downloads before the sign-in page can show.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const PUB = path.join(__dirname, '..', 'public');

const src = fs.readFileSync(path.join(PUB, 'ui.js'), 'utf8');
const from = src.indexOf('const FIELD_NAMED'), to = src.indexOf('\n{\n  let raf', from);
const nameFields = vm.runInNewContext(`const tr = (s) => 'ar:' + s;\n${src.slice(from, to)}\nnameFields`, {});
const text = (t) => ({ innerText: t, matches: () => false, querySelector: () => null });
const field = (o = {}) => ({
  tagName: 'INPUT', type: 'text', labels: [], attrs: {}, dataset: {}, previousElementSibling: null, options: [],
  matches() { return !!this.named || !!this.attrs['aria-label']; }, closest: () => null, setAttribute(k, v) { this.attrs[k] = v; }, ...o,
});
const run = (fields, lists = [], wraps = []) => nameFields({ querySelectorAll: (q) => (q.startsWith(':is(input') ? fields : q.includes('listbox') ? lists : wraps) });

test('a field in a table is named by its column and its row', () => {
  const td = {}, item = text('Chicken 1000 g');
  td.parentElement = { cells: [item, td] };
  td.closest = () => ({ tHead: { rows: [{ cells: [text('Item'), text('Counted')] }] } });
  const f = field({ closest: () => td });
  run([f]);
  assert.equal(f.attrs['aria-label'], 'Counted, Chicken 1000 g');
});

test('other fields: the text before, the kind of field or the first choice; a field that has a name keeps it', () => {
  const after = field({ previousElementSibling: text('Paid from') }), day = field({ type: 'date' });
  const list = field({ tagName: 'SELECT', type: 'select-one', options: [text('All categories')] });
  const labelled = field({ labels: [{}] }), named = field({ named: true });
  run([after, day, list, labelled, named]);
  assert.deepEqual([after, day, list, labelled, named].map((f) => f.attrs['aria-label']), ['Paid from', 'ar:Date', 'All categories', undefined, undefined]);
});

test('a list under a field gets a name; a table that scrolls sideways can be reached with the keyboard', () => {
  const l = field(), wide = { scrollWidth: 900, clientWidth: 300, querySelector: () => null }, fits = { scrollWidth: 300, clientWidth: 300, querySelector: () => null };
  run([], [l], [wide, fits]);
  assert.equal(l.attrs['aria-label'], 'ar:Choose');
  assert.equal(wide.tabIndex, 0);
  assert.equal(fits.tabIndex, undefined);
});

test('the logo on the sign-in page stays small', () => {
  assert.ok(fs.statSync(path.join(PUB, 'logo.png')).size < 60e3, 'at most 60 KB: every phone downloads it before signing in');
});
