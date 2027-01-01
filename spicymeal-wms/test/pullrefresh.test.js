'use strict';
// Pull to refresh on phones: how far is far enough, and the words in both languages.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const PUB = path.join(__dirname, '..', 'public');
const src = fs.readFileSync(path.join(PUB, 'app.js'), 'utf8');
const cut = (from, to) => src.slice(src.indexOf(from), src.indexOf(to));
const ctx = vm.createContext({});
vm.runInContext(`${cut('const PULL = {', '(function pullToRefresh()')}\n;globalThis.pullState = pullState;`, ctx);

test('pull to refresh: a short drag is nothing, a long one is ready', () => {
  assert.equal(ctx.pullState(5), null, 'a tap or a wobble');
  assert.deepEqual({ ...ctx.pullState(36) }, { pull: 0.5, ready: false });
  assert.deepEqual({ ...ctx.pullState(72) }, { pull: 1, ready: true });
  assert.deepEqual({ ...ctx.pullState(200) }, { pull: 1, ready: true }, 'the pill stops at the mark');
});

test('pull to refresh: only on touch screens, never over a half-typed form, with Arabic words', () => {
  const fn = cut('(function pullToRefresh()', 'addEventListener(\'touchcancel\'');
  assert.match(fn, /matchMedia\('\(pointer: coarse\)'\)\.matches\) return;/);
  assert.match(fn, /state\.dirty \|\| formTouched\(main\)/);
  const i18n = fs.readFileSync(path.join(PUB, 'i18n.js'), 'utf8');
  for (const w of ['Pull to refresh', 'Let go to refresh', 'Refreshing…']) assert.match(i18n, new RegExp(`'${w}': '[\\u0600-\\u06FF]`), w);
});
