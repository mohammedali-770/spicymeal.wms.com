'use strict';
// The every-minute job shares one deadline (Vercel gives a call 60 seconds), and failures of the LazyWait jobs reach System health.
const test = require('node:test');
const assert = require('node:assert/strict');
const { createServer } = require('../src/server');
const { openDb } = require('../src/db');
const WA = require('../src/whatsapp');
const DC = require('../src/dtcollect');
const Y = require('../src/lwsync');
const R = require('../src/dtrules');

const quiet = async (fn) => { const was = console.error; console.error = () => {}; try { return await fn(); } finally { console.error = was; } };

test('minute job: when the time is up the later jobs wait for the next minute, and the end of the run is still written down', async (t) => {
  const { server, db, jobs } = createServer({ dbFile: ':memory:', timers: false });
  t.after(() => server.close());
  const was = WA.processOutbox, env = process.env.MINUTE_BUDGET_MS;
  let outbox = 0;
  WA.processOutbox = async () => { outbox += 1; return { sent: 0, failed: 0 }; };
  process.env.MINUTE_BUDGET_MS = '1';                       // the first job alone fits
  try { await quiet(() => jobs.minute()); } finally { WA.processOutbox = was; if (env === undefined) delete process.env.MINUTE_BUDGET_MS; else process.env.MINUTE_BUDGET_MS = env; }
  assert.equal(outbox, 0, 'WhatsApp sending did not start: no time left');
  assert.ok(db.prepare("SELECT at FROM job_beats WHERE job='minute'").get(), 'the run still came to its end');
  assert.equal(db.prepare("SELECT COUNT(*) n FROM problems").get().n, 0, 'a job that waits for the next minute is not a failure');
  // with the usual budget every job runs
  await quiet(() => jobs.minute());
});

test('minute job: WhatsApp sending stops at the deadline and leaves the rest queued', async () => {
  const { db } = openDb(':memory:');
  const cols = db.prepare('SELECT * FROM wa_outbox LIMIT 0').columns().map((c) => c.name);
  db.prepare(`INSERT INTO wa_outbox (${['phone', 'text', 'status', 'created_at'].filter((c) => cols.includes(c)).join(',')}) VALUES (?,?,?,?)`).run('966500000000', 'TEST', 'QUEUED', new Date().toISOString());
  const out = await WA.processOutbox(db, { deadline: Date.now() - 1, fetchImpl: async () => { throw new Error('TEST must not be called'); } });
  assert.deepEqual([out.sent, out.failed], [0, 0]);
  assert.equal(db.prepare("SELECT status FROM wa_outbox").get().status, 'QUEUED');
});

test('LazyWait jobs: a failure is handed to System health instead of only the console', async () => {
  const { db } = openDb(':memory:');
  const broken = { async call() { throw new Error('LazyWait could not read this data right now {"secret":1}'); } };
  const errors = [];
  const dt = DC.scheduler(db, broken, { onError: (e) => errors.push(e.message) });
  const D = R.opDate(new Date(Date.now() - 864e5).toISOString());
  await dt(R.slotAt(D, '13:00') + 20 * 60e3);
  const sy = Y.scheduler(db, broken, { env: { SI_SYNC_FROM: D }, onError: (e) => errors.push(e.message) });
  await sy(Date.parse(`${D}T00:10:00Z`) + 864e5);
  assert.ok(errors.length >= 1, `nothing was reported: ${JSON.stringify(errors)}`);
  for (const m of errors) { assert.match(m, /failed: /); assert.equal(m.includes('secret'), false, 'the answer itself is never written down'); }
});
