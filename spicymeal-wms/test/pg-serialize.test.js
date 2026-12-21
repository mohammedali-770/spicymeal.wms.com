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
