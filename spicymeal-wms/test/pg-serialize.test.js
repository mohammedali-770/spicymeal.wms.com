'use strict';
// On Postgres, the app's write transactions (BEGIN IMMEDIATE) must take one shared lock, as SQLite allows one writer at a time.
// Without it two servers could read the same stock at once and both deduct it.
const test = require('node:test');
const assert = require('node:assert');
const { translate } = require('../src/pgsync');

test('Postgres: BEGIN IMMEDIATE takes the shared write lock; plain BEGIN does not', () => {
  assert.match(translate('BEGIN IMMEDIATE').sql, /^BEGIN; SELECT pg_advisory_xact_lock\(727002\)$/);
  assert.match(translate('BEGIN EXCLUSIVE').sql, /pg_advisory_xact_lock\(727002\)/);
  assert.equal(translate('BEGIN DEFERRED').sql, 'BEGIN');
  assert.equal(translate('BEGIN').sql, 'BEGIN');
});

test('Postgres: a second connection cannot write while a transaction is open, and can after it ends', { skip: !process.env.TEST_DATABASE_URL && 'needs TEST_DATABASE_URL' }, async () => {
  const { openDb } = require('../src/db');
  const { Client } = require('pg');
  const { db } = openDb(':memory:');
  const other = new Client({ connectionString: process.env.TEST_DATABASE_URL });
  await other.connect();
  const tryLock = async () => {
    await other.query('BEGIN');
    const r = await other.query('SELECT pg_try_advisory_xact_lock(727002) AS ok');
    await other.query('ROLLBACK');
    return r.rows[0].ok;
  };
  try {
    db.exec('BEGIN IMMEDIATE');
    assert.equal(await tryLock(), false, 'held while the app transaction is open');
    db.exec('COMMIT');
    assert.equal(await tryLock(), true, 'free once it is committed');
  } finally { await other.end(); }
});

test('Postgres: a connection lost in the middle of a transaction saves nothing, and the next action works', { skip: !process.env.TEST_DATABASE_URL && 'needs TEST_DATABASE_URL' }, async () => {
  const { openDb } = require('../src/db');
  const { Client } = require('pg');
  const { db } = openDb(':memory:');
  const other = new Client({ connectionString: process.env.TEST_DATABASE_URL });
  await other.connect();
  const add = (k) => db.prepare('INSERT INTO app_meta (key, value) VALUES (?,?)').run(k, 'x');
  const saved = () => db.prepare("SELECT key FROM app_meta WHERE key LIKE 'test.drop%' ORDER BY key").all().map((r) => r.key);
  try {
    // this app's own connection is the one holding the write lock
    db.exec('BEGIN IMMEDIATE');
    add('test.drop1');
    const pid = db.prepare('SELECT pg_backend_pid() AS pid').get().pid;
    await other.query('SELECT pg_terminate_backend($1)', [pid]);
    await new Promise((r) => { setTimeout(r, 300); });
    assert.throws(() => add('test.drop2'), /nothing was saved/);
    assert.throws(() => add('test.drop3'), /nothing was saved/, 'still refused, whatever the code tries next');
    assert.throws(() => db.exec('COMMIT'), /nothing was saved/);
    db.exec('ROLLBACK');
    assert.deepEqual(saved(), [], 'neither half was saved');
    db.tx(() => { add('test.drop4'); add('test.drop5'); });
    assert.deepEqual(saved(), ['test.drop4', 'test.drop5'], 'a new connection is opened for the next action');
  } finally { await other.end(); }
});

test('Postgres: a stray wake-up or a late answer never gives a question the answer of another', { skip: !process.env.TEST_DATABASE_URL && 'needs TEST_DATABASE_URL' }, () => {
  const { PgDatabase } = require('../src/pgsync');
  const db = new PgDatabase(process.env.TEST_DATABASE_URL);
  try {
    // an answer nobody waits for any more (its question timed out): asked behind the app's back, never collected
    db.worker.postMessage({ op: 'query', sql: "SELECT 'late' AS n", id: 'old' });
    assert.equal(db.prepare('SELECT 1 AS n').get().n, 1);
    // the wake-up of an earlier answer arriving while this question is being answered
    const { Worker } = require('node:worker_threads');
    const noise = new Worker(`const { workerData: b } = require('node:worker_threads'); const f = new Int32Array(b); for (;;) Atomics.notify(f, 0);`, { eval: true, workerData: db.flag.buffer });
    try { for (let i = 0; i < 2000; i++) assert.equal(db.prepare('SELECT CAST(? AS INTEGER) AS n').get(i).n, i); } finally { noise.terminate(); }
  } finally { db.close(); }
});

test('Postgres: a server that stops in the middle of saving does not keep the write lock', { skip: !process.env.TEST_DATABASE_URL && 'needs TEST_DATABASE_URL' }, async () => {
  const { openDb } = require('../src/db');
  const { Client } = require('pg');
  const was = process.env.DATABASE_IDLE_TX_MS;
  const { db: normal } = openDb(':memory:');
  assert.equal(normal.prepare("SELECT setting FROM pg_settings WHERE name='idle_in_transaction_session_timeout'").get().setting, '30000', '30 seconds unless set otherwise');
  normal.close();
  process.env.DATABASE_IDLE_TX_MS = '400';
  const { db } = openDb(':memory:');
  if (was === undefined) delete process.env.DATABASE_IDLE_TX_MS; else process.env.DATABASE_IDLE_TX_MS = was;
  const other = new Client({ connectionString: process.env.TEST_DATABASE_URL });
  await other.connect();
  try {
    db.exec('BEGIN IMMEDIATE');
    db.prepare("INSERT INTO app_meta (key, value) VALUES ('half_saved', '1')").run();
    let free = false;
    for (let i = 0; i < 20 && !free; i++) { // this server says nothing more
      await new Promise((r) => setTimeout(r, 200));
      free = (await other.query('SELECT pg_try_advisory_lock(727002) AS ok')).rows[0].ok;
    }
    assert.equal(free, true, 'another server can save');
    await other.query('SELECT pg_advisory_unlock(727002)');
    assert.throws(() => db.exec('COMMIT'), 'the stopped one is told it was not saved');
    try { db.exec('ROLLBACK'); } catch { /* already undone */ }
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM app_meta WHERE key='half_saved'").get().n, 0, 'nothing half saved');
    db.tx(() => db.prepare("INSERT INTO app_meta (key, value) VALUES ('half_saved', '2')").run());
    assert.equal(db.prepare("SELECT value FROM app_meta WHERE key='half_saved'").get().value, '2', 'and it can save again');
  } finally { await other.end(); db.close(); }
});
