'use strict';
// Every link a bell notification carries (src/*.js `link: '#/...'`) must open a screen the website knows, or the person who
// taps it lands on the home page with nothing to look at (public/app.js sends an unknown hash home).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = (dir) => fs.readdirSync(dir).filter((f) => f.endsWith('.js')).map((f) => fs.readFileSync(path.join(dir, f), 'utf8'));
// Screen names: the keys of every route table in the website (`'hr/requests/:id': HrRequest`, `home: BranchHome`,
// `ROUTES.CFO.lazywait = TillSales`), the screen lists (`HR_SCREENS = [...]`) and every `#/...` the website itself links to.
function screens() {
  const out = new Set();
  for (const src of read(path.join(__dirname, '..', 'public'))) {
    for (const m of src.matchAll(/'([a-z][a-z0-9-]*(?:\/[a-z0-9:_-]+)*)'\s*:\s*[A-Z]\w*/g)) out.add(m[1]);
    for (const m of src.matchAll(/[{,]\s*([a-z][a-z0-9-]*)\s*:\s*[A-Z]\w*[,} ]/g)) out.add(m[1]);
    for (const m of src.matchAll(/\.([a-z][a-z0-9-]*)\s*=\s*[A-Z]\w*;/g)) out.add(m[1]);
    for (const m of src.matchAll(/'#\/([a-z][a-z0-9-]*(?:\/[a-z0-9-]+)*)[?'`]/g)) out.add(m[1]);
  }
  return [...out];
}
const matches = (link, keys) => {
  const parts = link.split('/');
  return keys.some((k) => { const kp = k.split('/'); return kp.length === parts.length && kp.every((x, i) => x.startsWith(':') || x === parts[i]); });
};

test('every notification link in the server points at a screen the website has', () => {
  const keys = screens();
  assert.ok(keys.includes('hr/requests/:id') && keys.includes('home') && keys.includes('me/requests'), 'the screen list is the real one');
  const links = new Set();
  for (const src of read(path.join(__dirname, '..', 'src'))) {
    for (const m of src.matchAll(/link:\s*(?:'#\/([^'?]+)|`#\/([^`?$]+)(\$)?)/g)) {
      let p = (m[1] || m[2]).replace(/\/$/, '');
      // a template whose path ends in `${...}` carries an id: the screen has a `:param` there (a `${}` in the query part does not)
      if (m[3]) p = p + '/:id';
      links.add(p);
    }
  }
  const dead = [...links].filter((l) => !matches(l, keys));
  assert.deepEqual(dead, [], 'notification links with no screen');
});
