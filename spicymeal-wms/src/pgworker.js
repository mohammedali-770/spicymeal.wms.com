'use strict';
// Runs in a worker thread: holds the one Postgres connection and answers queries from src/pgsync.js,
// which waits for each answer before the app goes on (so the app's code can stay synchronous).
const { workerData, parentPort } = require('node:worker_threads');
const pg = require('pg');

// numbers come back as numbers (as SQLite gives them), true/false as 1/0
pg.types.setTypeParser(20, Number);                       // bigint
pg.types.setTypeParser(1700, (v) => Number(v));           // numeric (SUM, AVG)
pg.types.setTypeParser(16, (v) => (v === 't' ? 1 : 0));   // boolean

const flag = new Int32Array(workerData.flag);
const port = workerData.port;
let client = null, schema = null;
let inTx = false; // between BEGIN and COMMIT/ROLLBACK


function sslFor(url) {
  if (/sslmode=disable/.test(url) || /@(localhost|127\.0\.0\.1)[:/]/.test(url) || /host=\/|@\/|%2F/.test(url)) return false;
  return { rejectUnauthorized: false }; // Supabase serves its own certificate; the connection is still encrypted
}

async function connect() {
  const url = workerData.url;
  const c = new pg.Client({ connectionString: url.replace(/[?&]sslmode=[^&]*/, ''), ssl: sslFor(url), application_name: 'spicymeal-wms' });
  c.on('error', () => { if (client === c) client = null; }); // a dropped connection is opened again on the next query (never in the middle of a transaction, see handle)
  await c.connect();
  if (schema) await c.query(`SET search_path TO ${schema}, public`);
  client = c;
}

async function handle(m) {
  if (m.op === 'schema') { schema = m.schema; if (client) await client.query(`SET search_path TO ${schema}, public`); return {}; }
  if (m.op === 'close') { if (client) await client.end().catch(() => {}); client = null; return {}; }
  const word = m.op === 'query' ? (/^\s*(BEGIN|COMMIT|ROLLBACK)\b(?!\s+TO\b)/i.exec(m.sql)?.[1] || '').toUpperCase() : '';
  // The connection was lost in the middle of a transaction: Postgres has already undone what it did so far. Going on
  // with a new connection would save only the rest of it, so every step fails until the app ends the transaction.
  if (inTx && !client) {
    if (word === 'ROLLBACK') { inTx = false; return { rows: [], rowCount: 0 }; }
    throw new Error('The connection to the database was lost in the middle of saving, so nothing was saved. Try again.');
  }
  if (!client) await connect();
  if (m.op === 'connect') return {};
  if (word === 'BEGIN') inTx = true;
  try {
    return await run(m);
  } catch (e) {
    if (word === 'BEGIN') inTx = false; // it never started
    throw e;
  } finally {
    if (word === 'ROLLBACK' || (word === 'COMMIT' && client)) inTx = false;
  }
}

async function run(m) {
  const params = (m.params || []).map((p) => (p instanceof Uint8Array && !Buffer.isBuffer(p) ? Buffer.from(p) : p));
  const r = m.params ? await client.query(m.sql, params) : await client.query(m.sql);
  const last = Array.isArray(r) ? r[r.length - 1] : r;
  return { rows: last.rows || [], rowCount: last.rowCount ?? 0 };
}

parentPort.on('message', async (m) => {
  let out;
  try { out = await handle(m); } catch (e) {
    out = { error: { message: e.message, code: e.code, detail: e.detail, constraint: e.constraint, table: e.table, column: e.column } };
  }
  out.id = m.id; // src/pgsync.js takes only the answer to the question it asked
  try { port.postMessage(out); } catch (e) { port.postMessage({ id: m.id, error: { message: `Could not send the result: ${e.message}` } }); }
  Atomics.store(flag, 0, 1);
  Atomics.notify(flag, 0);
});
