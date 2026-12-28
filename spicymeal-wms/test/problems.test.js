'use strict';
// Failed jobs, failed requests and stopped screens are written down, without personal data, and told once a day. Data marked TEST.
const test = require('node:test');
const assert = require('node:assert/strict');
const { createServer, internal } = require('../src/server');
const P = require('../src/problems');
const RC = require('../src/recurring'), N = require('../src/notify');

async function start(t) {
  const { server, db, jobs } = createServer({ dbFile: ':memory:', timers: false });
  await new Promise((r) => server.listen(0, r));
  t.after(() => server.close());
  db.prepare('UPDATE users SET must_change_password=0').run();
  const base = `http://127.0.0.1:${server.address().port}`;
  const login = async (email) => (await fetch(`${base}/api/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: '1234' }) })).headers.get('set-cookie').split(';')[0];
  return { db, jobs, base, login };
}
const quiet = async (fn) => { const was = console.error; console.error = () => {}; try { return await fn(); } finally { console.error = was; } };
const bell = (db) => db.prepare("SELECT COUNT(*) n FROM notifications WHERE link='#/settings'").get().n;

test('an hourly job that fails is written down and the administrators hear once a day', async (t) => {
  const { db, jobs } = await start(t), was = RC.generateAll;
  RC.generateAll = () => { throw new Error('TEST broken'); };
  try { await quiet(() => { jobs.tick(); jobs.tick(); }); } finally { RC.generateAll = was; }
  const p = db.prepare('SELECT * FROM problems').all();
  assert.deepEqual(p.map((x) => [x.kind, x.place, x.error, x.count]), [['JOB', 'Recurring payments check', 'TEST broken', 2]]);
  assert.equal(bell(db), N.roleUsers(db, 'ADMIN').length);
});

test('a job of every minute is told after five times in a row; a pause starts again', async (t) => {
  const { db } = await start(t), t0 = Date.now() - 48 * 3600e3, one = (min) => P.report(db, 'JOB', 'TEST job', new Error('busy'), { after: 5, nowMs: t0 + min * 60e3 });
  await quiet(() => { for (let i = 0; i < 4; i += 1) one(i); });
  assert.equal(bell(db), 0);
  await quiet(() => { one(600); for (let i = 601; i < 604; i += 1) one(i); });
  assert.equal(bell(db), 0, 'after a pause the count starts again');
  await quiet(() => { for (let i = 0; i < 6; i += 1) one(700 + i * 30); });
  assert.equal(bell(db), 0, 'once every half hour, working in between, is not a broken job');
  await quiet(() => { for (let i = 0; i < 5; i += 1) one(1000 + i); });
  assert.ok(bell(db) > 0);
});

test('the every-minute job comes to its end when the database fails while looking up the customer profiles', async (t) => {
  const { db, jobs } = await start(t), C = require('../src/crmdata'), was = C.getSetting;
  C.getSetting = (d, key, ...rest) => { if (key === 'after_night') throw new Error('TEST gone'); return was(d, key, ...rest); };
  try { await quiet(() => jobs.minute()); } finally { C.getSetting = was; }
  assert.ok(db.prepare("SELECT at FROM job_beats WHERE job='minute'").get(), 'the job came to its end');
  assert.equal(db.prepare("SELECT COUNT(*) n FROM problems WHERE place='Customer insights after-night job'").get().n, 1);
});

test('nothing personal is kept', () => {
  assert.equal(P.clean(new Error('duplicate key (phone)=(0551234567) for "Ahmed Test" a.b@example.com محمد 12.50')), 'duplicate key (phone)=(value) for (text) (e-mail) (text) #.#');
});

test('a request the server cannot finish: plain answer to the person, one row for the administrator', async (t) => {
  const { db, base, login } = await start(t), cookie = await login('warehouse');
  const r = internal.routes.find((x) => x.method === 'GET' && x.pattern === '/api/inbox'), was = r.handler;
  r.handler = () => { throw new Error('TEST secret "Ahmed"'); };
  try {
    const res = await quiet(() => fetch(`${base}/api/inbox`, { headers: { Cookie: cookie } }));
    assert.equal(res.status, 500);
    assert.deepEqual(await res.json(), { error: 'Unexpected server error' });
  } finally { r.handler = was; }
  const p = db.prepare('SELECT * FROM problems').get();
  assert.equal(p.place, 'GET /api/inbox'); assert.match(p.error, /^TEST secret \(text\)/); assert.doesNotMatch(p.error, /Ahmed/);
});

test('the monitor address: yes or no only, 503 when a job is late', async (t) => {
  const { db, base } = await start(t), ask = async () => { const r = await fetch(`${base}/api/health`); return [r.status, await r.json()]; };
  assert.deepEqual(await ask(), [503, { ok: false, database: true, hourly_jobs: false, minute_jobs: false, lazywait: null }]);
  P.beat(db, 'hourly'); P.beat(db, 'minute');
  assert.deepEqual(await ask(), [200, { ok: true, database: true, hourly_jobs: true, minute_jobs: true, lazywait: null }]);
  P.beat(db, 'minute', Date.now() - 11 * 60e3);
  assert.equal((await ask())[0], 503);
});

test('a screen that stopped is told after three times; only administrators read the list', async (t) => {
  const { db, base, login } = await start(t), cookie = await login('warehouse');
  const send = () => fetch(`${base}/api/problem`, { method: 'POST', headers: { Cookie: cookie, 'Content-Type': 'application/json' }, body: JSON.stringify({ message: 'TypeError: x is null', at: 'app.js:12' }) });
  await quiet(async () => { await send(); await send(); });
  assert.equal(bell(db), 0);
  await quiet(send);
  assert.ok(bell(db) > 0);
  assert.equal(db.prepare('SELECT place FROM problems').get().place, 'Website app.js:12');
  assert.equal((await fetch(`${base}/api/admin/health`, { headers: { Cookie: cookie } })).status, 403);
  assert.equal(P.view(db).problems.length, 1);
});

test('website files: a copy the browser already has is not sent again', async (t) => {
  const { base } = await start(t);
  const a = await fetch(`${base}/app.js`), tag = a.headers.get('etag');
  assert.ok(tag); await a.arrayBuffer();
  const b = await fetch(`${base}/app.js`, { headers: { 'If-None-Match': `W/${tag}`, 'Cache-Control': 'no-cache' } });
  assert.equal(b.status, 304); assert.equal((await b.arrayBuffer()).byteLength, 0);
  assert.equal((await fetch(`${base}/app.js`, { headers: { 'If-None-Match': '"old"' } })).status, 200);
});
