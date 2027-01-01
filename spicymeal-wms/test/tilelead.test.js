'use strict';
// The lead tile (onyx, gold figure) is the tile that matters most, not the first by position (Ahmed, 29 Dec 2026).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const src = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
const cut = (from, to) => src.slice(src.indexOf(from), src.indexOf(to));
const ctx = vm.createContext({});
vm.runInContext(`${cut('const NUM_RE =', 'function tileNumbers(')}\n${cut('function tileLead(', 'function tileKey(')}\n;globalThis.tileLead = tileLead;`, ctx);

// just enough of a page for tileLead: a group of tiles, each with a value
const tile = (v, hot) => ({ cls: new Set(['tile', ...(hot ? ['hot'] : [])]), v, get classList() { const c = this.cls; return { contains: (k) => c.has(k), toggle: (k, on) => (on ? c.add(k) : c.delete(k)) }; }, querySelector: () => ({ children: [], textContent: v }) });
const group = (tiles, inCard = false) => ({ children: tiles, matches: (sel) => inCard && sel.includes('.card .tiles') });
const page = (...groups) => ({ querySelectorAll: () => groups });
const leadOf = (tiles) => tiles.findIndex((t) => t.cls.has('lead'));

test('lead tile: the first tile that needs attention, else the first tile', () => {
  const quiet = [tile('12'), tile('3'), tile('0')];
  ctx.tileLead(page(group(quiet)));
  assert.equal(leadOf(quiet), 0);
  const busy = [tile('12'), tile('0', true), tile('3', true), tile('1,250.50', true)];
  ctx.tileLead(page(group(busy)));
  assert.equal(leadOf(busy), 2, 'a hot tile at zero is skipped');
  assert.equal(busy.filter((t) => t.cls.has('lead')).length, 1);
});

test('lead tile: a refresh moves it, tiles inside a card have none', () => {
  const t = [tile('5'), tile('2', true)];
  ctx.tileLead(page(group(t)));
  assert.equal(leadOf(t), 1);
  t[1].cls.delete('hot');
  ctx.tileLead(page(group(t)));
  assert.equal(leadOf(t), 0, 'back to the first tile once nothing needs attention');
  const inCard = [tile('5'), tile('2', true)];
  ctx.tileLead(page(group(inCard, true)));
  assert.equal(leadOf(inCard), -1);
});
