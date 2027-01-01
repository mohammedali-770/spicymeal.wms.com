'use strict';
// Empty lists say what to do next, with a button only when the reader's role can open that screen.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const PUB = path.join(__dirname, '..', 'public');
const src = fs.readFileSync(path.join(PUB, 'app.js'), 'utf8');
const cut = (from, to) => src.slice(src.indexOf(from), src.indexOf(to));
const ctx = vm.createContext({ state: { me: { role: 'BRANCH' } }, ROUTES: { BRANCH: { 'maintenance/new': 1, orders: 1 }, CFO: { requests: 1 } }, screensOf: (me) => ctx.ROUTES[me.role] || {} });
vm.runInContext(`${cut('const canOpen =', 'const head =')}\n;globalThis.o = { canOpen, emptyNote, emptyRow };`, ctx);

test('empty lists: the sentence, and a button only for a screen this role has', () => {
  assert.equal(ctx.o.canOpen('maintenance/new'), true);
  assert.equal(ctx.o.canOpen('po/new'), false);
  assert.equal(ctx.o.emptyNote('Nothing here.'), '<div class="empty">Nothing here.</div>');
  assert.equal(ctx.o.emptyNote('Nothing here.', '#/x', 'Do it'), '<div class="empty">Nothing here.<span class="next"><a class="btn sm" href="#/x">Do it</a></span></div>');
  assert.equal(ctx.o.emptyRow(6, 'Nothing here.', '', 'Do it'), '<tr><td colspan="6" class="empty">Nothing here.</td></tr>');
  ctx.state.me.role = 'CFO';
  assert.equal(ctx.o.canOpen('maintenance/new'), false, 'the CFO has no such screen, so no button');
});

test('empty lists: every next-step sentence has its Arabic', () => {
  const i18n = fs.readFileSync(path.join(PUB, 'i18n.js'), 'utf8');
  const texts = new Set();
  for (const f of fs.readdirSync(PUB).filter((x) => x.endsWith('.js') && !x.startsWith('i18n'))) {
    for (const m of fs.readFileSync(path.join(PUB, f), 'utf8').matchAll(/empty(?:Row|Note)\((?:\d+, )?(?:[^'`]*\? )?'([^']+)'(?: : '([^']+)')?/g)) { texts.add(m[1]); if (m[2]) texts.add(m[2]); }
  }
  assert.ok(texts.size >= 9, `found ${texts.size}`);
  const missing = [...texts].filter((t) => !i18n.includes(`'${t}': '`));
  assert.deepEqual(missing, []);
});
