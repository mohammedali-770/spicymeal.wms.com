'use strict';
// The packaging words (Spicy, Fresh, Crispy…) lie faintly under the page, the top bar, the sign-in screen and the
// greeting card, as they do under the boxes (Ahmed, 29 Dec 2026). The pictures must exist and be kept by the phone shell.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const pub = (f) => path.join(__dirname, '..', 'public', f);
const read = (f) => fs.readFileSync(pub(f), 'utf8');

test('the two word pictures exist, are small, and are PNGs', () => {
  for (const [f, max] of [['words.png', 220_000], ['words-bar.png', 40_000]]) {
    const b = fs.readFileSync(pub(f));
    assert.equal(b.subarray(1, 4).toString(), 'PNG', `${f} is a PNG`);
    assert.ok(b.length < max, `${f} is ${b.length} bytes, under ${max}`);
  }
});

test('the words are used where they belong, never printed, and kept by the service worker', () => {
  assert.match(read('css/base.css'), /body::after \{[^}]*mask: url\(\.\.\/words\.png\)/, 'under the page');
  assert.match(read('css/base.css'), /@media print \{ body::after \{ display: none; \} \}/, 'not on paper');
  assert.match(read('css/shell.css'), /\.hud \{[^}]*url\(\.\.\/words-bar\.png\)[^}]*, var\(--onyx\)/, 'in the top bar, under the onyx glows');
  assert.match(read('css/screens.css'), /\.login::after \{[^}]*mask: url\(\.\.\/words\.png\)/, 'on the sign-in screen');
  assert.match(read('css/screens.css'), /\.lx-words \{[^}]*mask: url\(\.\.\/words\.png\)/, 'on the greeting card');
  assert.match(read('launcher.js'), /<header class="lx-hero">\s*<i class="lx-words" aria-hidden="true"><\/i>/, 'the card carries the layer');
  const sw = read('sw.js');
  assert.match(sw, /'\/words\.png', '\/words-bar\.png'/, 'both pictures in the phone shell');
  assert.doesNotMatch(sw, /wms-shell-v110'/, 'the shell cache was bumped');
});
