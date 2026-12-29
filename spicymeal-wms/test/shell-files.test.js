'use strict';
// The offline shell (public/sw.js) lists every script and stylesheet index.html loads, so the website still starts from the cache.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const PUB = path.join(__dirname, '..', 'public');
test('service worker: the shell list covers every file index.html loads', () => {
  const html = fs.readFileSync(path.join(PUB, 'index.html'), 'utf8'), sw = fs.readFileSync(path.join(PUB, 'sw.js'), 'utf8');
  const shell = new Set(JSON.parse(/const SHELL = (\[[^\]]*\])/.exec(sw)[1].replace(/'/g, '"')));
  const loaded = [...html.matchAll(/<script src="(\/[^"]+)"/g), ...html.matchAll(/<link[^>]+href="(\/css\/[^"]+)"/g)].map((m) => m[1]);
  assert.ok(loaded.length > 20);
  assert.deepEqual(loaded.filter((f) => !shell.has(f)), []);
  for (const f of shell) if (!f.includes('?') && f !== '/') assert.ok(fs.existsSync(path.join(PUB, f)), `${f} is in the shell list but not in public/`);
});
