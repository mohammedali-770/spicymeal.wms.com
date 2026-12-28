'use strict';
// A phone keeps an older app for days or weeks after the server changes. Every address the phone app asks for must exist
// on the server: the app in this repository, and the one people have now (test/fixtures/phone-app-paths.txt).
// After a new app version is out to everyone:  WRITE_PATHS=1 node --test test/app-contract.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createServer, internal } = require('../src/server');

const APP = path.join(__dirname, '..', '..', 'mobile', 'src'), KEPT = path.join(__dirname, 'fixtures', 'phone-app-paths.txt');
// Taken away on purpose; the older app shows the server's answer, which says to update.
const GONE = { '/api/finance/periods/unlock': 'a closed month is reopened by a request the CFO decides', '/api/sma/menu/close': 'items are closed on the app’s own menu screen',
  '/api/sma/menu/reopen': 'as above' };

const files = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(path.join(d, e.name)) : /\.tsx?$/.test(e.name) ? [path.join(d, e.name)] : []));
/** '/api/x/${id}/y?z' becomes '/api/x/1/y'; what is glued on without a slash is a question mark part. */
const clean = (s) => s.replace(/([^/])\$\{.*$/, '$1').replace(/\$\{[^}]*\}?/g, '1').split('?')[0].replace(/\/$/, '');
const used = () => [...new Set(files(APP).flatMap((f) => [...fs.readFileSync(f, 'utf8').matchAll(/[`'"](\/api\/[^`'"\s]*)/g)].map((m) => clean(m[1]))))].filter((p) => p !== '/api').sort();
// The app puts the last word together itself ('/api/po/${id}/${action}'): here at least one address below it must exist.
const OPEN_ENDED = new Set(['/api/change-requests/1/1', '/api/crm/campaigns/1/levels', '/api/finance/requests/1/1', '/api/inbox/1/1', '/api/maint/jobs/1/1', '/api/po/1/1', '/api/si/1',
  '/api/supplier-contacts', '/api/checklists/photos', '/api/crm/come-back/1/1', '/api/hr/swaps/1/1', '/api/ratings/1', '/api/sign/marks']);
const known = (p, routes = internal.routes) => routes.some((r) => r.re.test(p))
  || (OPEN_ENDED.has(p) && routes.some((r) => r.pattern.replace(/:\w+/g, '1').startsWith(`${p.replace(/\/1$/, '')}/`)));

test('every address the phone app asks for exists on the server', () => {
  const now = used();
  assert.ok(now.length > 300, `found ${now.length} addresses`);
  assert.deepEqual(now.filter((p) => !known(p)), []);
  if (process.env.WRITE_PATHS) fs.writeFileSync(KEPT, now.join('\n') + '\n');
});

test('every address the app people have now asks for still exists, or was taken away on purpose', () => {
  const kept = fs.readFileSync(KEPT, 'utf8').split('\n').filter(Boolean);
  assert.ok(kept.length > 300);
  assert.deepEqual(kept.filter((p) => !known(p) && !GONE[p]), []);
});

test('an address that is gone is found, also when longer addresses below it are still there', () => {
  const left = internal.routes.filter((r) => !['/api/orders', '/api/orders/:id'].includes(r.pattern));
  assert.ok(left.some((r) => r.pattern.startsWith('/api/orders/:id/')));
  assert.equal(known('/api/orders', left), false);
  assert.equal(known('/api/orders/1', left), false);
});

test('an address that is gone tells the person to update', async () => {
  const { server } = createServer({ dbFile: ':memory:' });
  await new Promise((r) => server.listen(0, r));
  try {
    const r = await fetch(`http://127.0.0.1:${server.address().port}/api/sma/menu/close`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    assert.equal(r.status, 404);
    assert.match((await r.json()).error, /update the app/i);
  } finally { server.close(); }
});
