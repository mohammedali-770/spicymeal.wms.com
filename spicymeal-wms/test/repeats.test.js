'use strict';
// A save pressed again after its answer was lost happens once. All data is made up and marked TEST.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const { createServer, internal } = require('../src/server');
const RPT = require('../src/repeats');

async function start(t) {
  const { server, db } = createServer({ dbFile: ':memory:', timers: false });
  await new Promise((r) => server.listen(0, r));
  t.after(() => server.close());
  db.prepare('UPDATE users SET must_change_password=0').run();
  const base = `http://127.0.0.1:${server.address().port}`;
  const send = async (cookie, method, p, body, key) => {
    const r = await fetch(base + p, { method, headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}), ...(key ? { 'X-Request-Key': key } : {}) }, body: JSON.stringify(body || {}) });
    return { status: r.status, body: await r.json(), cookie: r.headers.get('set-cookie')?.split(';')[0] };
  };
  const login = async (email) => (await send(null, 'POST', '/api/login', { email, password: '1234' })).cookie;
  return { db, send, login };
}
const threads = (db) => db.prepare("SELECT COUNT(*) n FROM msg_threads WHERE subject='TEST once'").get().n;

test('the same press sent twice is done once; a new press is a new record', async (t) => {
  const { db, send, login } = await start(t), wh = await login('warehouse'), fac = await login('factory');
  const to = [{ user: db.prepare("SELECT id FROM users WHERE role='ACCOUNTANT'").get().id }], msg = { subject: 'TEST once', body: 'TEST', to };
  const key = 'a1'.repeat(16);
  assert.equal((await send(wh, 'POST', '/api/inbox', msg, key)).status, 200);
  const again = await send(wh, 'POST', '/api/inbox', msg, key);
  assert.deepEqual([again.status, again.body.repeat], [409, 'SAVED']);
  assert.equal(threads(db), 1);
  assert.equal((await send(fac, 'POST', '/api/inbox', msg, key)).status, 200, "another person's key is their own");
  assert.equal((await send(wh, 'POST', '/api/inbox', msg, 'b2'.repeat(16))).status, 200);
  assert.equal((await send(wh, 'POST', '/api/inbox', msg)).status, 200, 'an older phone app sends no key');
  assert.equal(threads(db), 4);
});

test('a refused save can be pressed again with the same key', async (t) => {
  const { db, send, login } = await start(t), wh = await login('warehouse'), key = 'c3'.repeat(16);
  assert.equal((await send(wh, 'POST', '/api/inbox', { subject: '', body: 'TEST', to: [] }, key)).status, 400);
  const to = [{ user: db.prepare("SELECT id FROM users WHERE role='ACCOUNTANT'").get().id }];
  assert.equal((await send(wh, 'POST', '/api/inbox', { subject: 'TEST once', body: 'TEST', to }, key)).status, 200);
  assert.equal(threads(db), 1);
});

test('a first try that was cut off is not called saved: the person is told to check', async (t) => {
  const { db, send, login } = await start(t), wh = await login('warehouse'), key = 'd4'.repeat(16);
  const u = db.prepare("SELECT id FROM users WHERE email='warehouse'").get();
  RPT.claim(db, u, internal.routes.find((r) => r.method === 'POST' && r.pattern === '/api/inbox'), key); // the server stopped here
  const r = await send(wh, 'POST', '/api/inbox', { subject: 'TEST once', body: 'TEST', to: [] }, key);
  assert.deepEqual([r.status, r.body.repeat], [409, 'UNKNOWN']);
  assert.equal(RPT.prune(db, Date.now() + 3 * 864e5) > 0, true);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM request_keys').get().n, 0);
});

test('addresses that answer a repeat by themselves are left to it', () => {
  const never = { prepare() { throw new Error('must not be asked'); } }, key = 'e5'.repeat(16);
  for (const p of ['/api/driver/pickup', '/api/pos/sync', '/api/hr/me/punch', '/api/phone-orders', '/api/maint/media/:id/parts/:n', '/api/menu-screens/media/:id/parts/:n', '/api/screen/plays']) {
    const r = internal.routes.find((x) => x.method === 'POST' && x.pattern === p);
    assert.ok(r, p);
    assert.equal(RPT.claim(never, { id: 1 }, r, key), null, p);
  }
});

function website() {
  const src = fs.readFileSync(path.join(__dirname, '../public/ui.js'), 'utf8');
  const box = { crypto: require('node:crypto').webcrypto, Map, Date, JSON, Array, Uint8Array };
  vm.runInNewContext(src.slice(src.indexOf('const pressKeys'), src.indexOf('// A fault in our own code')) + ';this.k = pressKey;', box);
  return box;
}
test('website: no answer keeps the key, an answer or another text gives a new one', () => {
  const box = website();
  const a = box.k('POST', '/x', { n: 1 }), b = box.k('POST', '/x', { n: 1 });
  assert.equal(a.key, b.key); assert.match(a.key, /^[0-9a-f]{32}$/);
  assert.notEqual(box.k('POST', '/x', { n: 2 }).key, a.key);
  b.answered();
  assert.notEqual(box.k('POST', '/x', { n: 1 }).key, a.key);
  assert.notEqual(box.k('POST', '/y', {}, 0).key, box.k('POST', '/y', {}, 16 * 60e3).key, 'after 15 minutes it is a new save');
  assert.notEqual(box.k('POST', '/api/login', { p: 1 }).key, box.k('POST', '/api/login', { p: 1 }).key, 'a password is not kept');
});

test('website, already saved: the same key however often it is pressed; may be saved: a new save only after the minute to wait', () => {
  const k = website().k, p = (now) => k('POST', '/z', { n: 1 }, now), first = p(0);
  p(1000).answered('SAVED', 1000);
  assert.equal(p(2000).key, first.key, 'a third press is not a new save');
  p(3000).answered(undefined, 3000);
  const cut = p(4000);
  assert.notEqual(cut.key, first.key);
  p(5000).answered('UNKNOWN', 5000); p(50e3).answered('UNKNOWN', 50e3);
  assert.equal(p(64e3).key, cut.key);
  assert.notEqual(p(66e3).key, cut.key);
  const slow = p(70e3); // the first try was only slow: the next press hears that it was saved
  slow.answered('UNKNOWN', 70e3); p(80e3).answered('SAVED', 80e3);
  assert.equal(p(200e3).key, slow.key);
});
