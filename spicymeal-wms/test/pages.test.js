'use strict';
// The website's page scripts share one global scope: two functions with the same name silently replace each other
// (the equipment form once opened the accounts' fixed asset form this way).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('pages: no two page scripts define the same top-level name', () => {
  const pub = path.join(__dirname, '..', 'public');
  const files = [...fs.readFileSync(path.join(pub, 'index.html'), 'utf8').matchAll(/<script[^>]+src="\/?([^"?]+\.js)/g)].map((m) => m[1]);
  assert.ok(files.length > 10);
  const seen = new Map(), twice = [];
  for (const f of files) for (const m of fs.readFileSync(path.join(pub, f), 'utf8').matchAll(/^(?:async )?function\*? *([\w$]+)|^(?:const|let|var|class) +([\w$]+)/gm)) {
    const name = m[1] || m[2];
    if (seen.has(name)) twice.push(`${name}: ${seen.get(name)} and ${f}`);
    seen.set(name, f);
  }
  assert.deepEqual(twice, []);
});
