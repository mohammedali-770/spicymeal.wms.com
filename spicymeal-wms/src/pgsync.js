'use strict';
// A Postgres database with the same calls the app makes on its SQLite database:
//   db.prepare(sql).get(...) / .all(...) / .run(...), db.exec(sql), db.close()
// Each call waits for its answer (a worker thread talks to Postgres), so the rest of the app is unchanged.
// The app's SQLite-style SQL is turned into Postgres SQL here, once per statement.
const path = require('node:path');
const { Worker, MessageChannel, receiveMessageOnPort } = require('node:worker_threads');

const TIMEOUT_MS = Number(process.env.PG_TIMEOUT_MS || 60000);

// ---------- SQL translation ----------

// Split SQL into code and quoted parts, so changes only touch code.
function mask(sql) {
  const quoted = [];
  let out = '', i = 0;
  while (i < sql.length) {
    const c = sql[i];
    if (c === "'" || c === '"') {
      let j = i + 1;
      for (;;) {
        if (j >= sql.length) break;
        if (sql[j] === c) { if (sql[j + 1] === c) { j += 2; continue; } break; }
        j++;
      }
      quoted.push(sql.slice(i, j + 1));
      out += `\u0000${quoted.length - 1}\u0000`;
      i = j + 1;
    } else if (c === '-' && sql[i + 1] === '-') {
      const j = sql.indexOf('\n', i); i = j < 0 ? sql.length : j;
    } else if (c === '/' && sql[i + 1] === '*') {
      const j = sql.indexOf('*/', i + 2); i = j < 0 ? sql.length : j + 2;
    } else { out += c; i++; }
  }
  return { code: out, quoted };
}
const unmask = (code, quoted) => code.replace(/\u0000(\d+)\u0000/g, (_, n) => quoted[Number(n)]);

// Find the arguments of each call to fn( ... ) at the top level of its own parentheses.
function rewriteCalls(code, fnRe, rewrite) {
  let out = '', last = 0, m;
  const re = new RegExp(`\\b(${fnRe})\\s*\\(`, 'gi');
  while ((m = re.exec(code))) {
    if (m.index < last) continue;
    if (/[\w.$]$/.test(code.slice(0, m.index))) continue;
    let depth = 0, j = m.index + m[0].length - 1, start = j + 1;
    const args = [];
    for (; j < code.length; j++) {
      const ch = code[j];
      if (ch === '(') depth++;
      else if (ch === ')') { depth--; if (depth === 0) { args.push(code.slice(start, j)); break; } }
      else if (ch === ',' && depth === 1) { args.push(code.slice(start, j)); start = j + 1; }
    }
    if (j >= code.length) break;
    const inner = args.map((a) => rewriteCalls(a, fnRe, rewrite));
    const replaced = rewrite(m[1], inner);
    out += code.slice(last, m.index) + (replaced ?? `${m[1]}(${inner.join(',')})`);
    last = j + 1;
    re.lastIndex = j + 1;
  }
  return out + code.slice(last);
}

const globToRegex = (lit) => {
  const body = lit.slice(1, -1).replace(/''/g, "'");
  let rx = '^';
  for (let i = 0; i < body.length; i++) {
    const c = body[i];
    if (c === '*') rx += '.*';
    else if (c === '?') rx += '.';
    else if (c === '[') { const j = body.indexOf(']', i); rx += body.slice(i, j + 1); i = j; }
    else rx += c.replace(/[.^$+(){}|\\]/g, '\\$&');
  }
  return `'${(rx + '$').replace(/'/g, "''")}'`;
};

const cache = new Map();
function translate(sql) {
  const hit = cache.get(sql);
  if (hit) return hit;
  const { code: masked, quoted } = mask(sql);
  let code = masked;
  const head = code.trim().toUpperCase();
  if (/^PRAGMA\b/.test(head)) { const r = { skip: true }; cache.set(sql, r); return r; }
  code = code.replace(/\bBEGIN\s+(IMMEDIATE|EXCLUSIVE)\b/gi, 'BEGIN; SELECT pg_advisory_xact_lock(727002)').replace(/\bBEGIN\s+DEFERRED\b/gi, 'BEGIN');

  // INSERT OR IGNORE → INSERT ... ON CONFLICT DO NOTHING
  let ignore = false;
  code = code.replace(/\bINSERT\s+OR\s+IGNORE\s+INTO\b/gi, () => { ignore = true; return 'INSERT INTO'; });
  if (ignore) code = code.replace(/\s*;?\s*$/, ' ON CONFLICT DO NOTHING');

  // GLOB 'pattern' → ~ 'regex'
  code = code.replace(/\bGLOB\s+(\u0000\d+\u0000)/gi, (_, q) => { const i = Number(q.slice(1, -1)); quoted[i] = globToRegex(quoted[i]); return `~ ${q}`; });
  // LIKE is case-insensitive in SQLite
  code = code.replace(/\bLIKE\b/gi, 'ILIKE');

  // functions that differ
  code = rewriteCalls(code, 'GROUP_CONCAT|MAX|MIN|SUM', (fn, args) => {
    const f = fn.toUpperCase();
    if (f === 'GROUP_CONCAT') return `string_agg(CAST(${args[0]} AS TEXT), ${args[1] ?? "','"})`;
    if ((f === 'MAX' || f === 'MIN') && args.length > 1) return `${f === 'MAX' ? 'GREATEST' : 'LEAST'}(${args.join(',')})`;
    if (f === 'SUM') return `xsum(${args.join(',')})`; // a sum of whole numbers stays a whole number, as in SQLite
    return null;
  });

  // named parameters (:name, @name, $name) → $n, the values then come from one object, as in node:sqlite
  const named = [];
  code = code.replace(/(^|[^:\w$@])[:@$]([A-Za-z_]\w*)/g, (_, pre, name) => {
    let i = named.indexOf(name);
    if (i < 0) { named.push(name); i = named.length - 1; }
    return `${pre}$${i + 1}`;
  });
  // parameters: ?, ?NNN → $n (a bare ? takes the next number after the largest used so far, as in SQLite)
  // A parameter only tested for "IS NULL" has no type Postgres can work out: that test gets its own copy of the value, as text.
  let maxN = 0;
  const nullTests = [];
  code = code.replace(/\?(\d*)(\s+IS\s+(?:NOT\s+)?NULL\b)?/gi, (_, num, isNull) => {
    let n;
    if (num) { n = Number(num); maxN = Math.max(maxN, n); } else { maxN += 1; n = maxN; }
    if (!isNull) return `$${n}`;
    if (!num) return `$${n}::text${isNull}`;
    nullTests.push(n);
    return `\u0001${nullTests.length - 1}\u0001${isNull}`;
  });
  const params = Array.from({ length: maxN }, (_, i) => i);
  code = code.replace(/\u0001(\d+)\u0001/g, (_, k) => { params.push(nullTests[Number(k)] - 1); return `$${params.length}::text`; });

  // names given with AS keep their capitals (Postgres folds unquoted names to lower case)
  const aliases = new Set();
  code = code.replace(/\bAS\s+([A-Za-z_]\w*)\b/g, (all, name) => {
    if (/[A-Z]/.test(name) && /[a-z]/.test(name)) { aliases.add(name); return `AS "${name}"`; }
    return all;
  });
  for (const a of aliases) code = code.replace(new RegExp(`(^|[^\\w."$])${a}\\b(?!")`, 'g'), `$1"${a}"`);

  const out = { sql: unmask(code, quoted), params: nullTests.length ? params : null, named: named.length ? named : null, insert: /^INSERT\b/.test(head), returning: /\bRETURNING\b/i.test(code) };
  cache.set(sql, out);
  return out;
}

// ---------- errors: worded as SQLite words them, which the app looks for ----------
function sqliteError(e) {
  const kinds = { 23505: 'UNIQUE constraint failed', 23514: 'CHECK constraint failed', 23503: 'FOREIGN KEY constraint failed', 23502: 'NOT NULL constraint failed' };
  const err = new Error(kinds[e.code] ? `${kinds[e.code]}: ${e.constraint || e.column || ''} (${e.message})` : e.message);
  err.code = e.code; err.pg = e;
  return err;
}

// ---------- the database ----------
class PgDatabase {
  constructor(url) {
    this.flag = new Int32Array(new SharedArrayBuffer(4));
    const { port1, port2 } = new MessageChannel();
    this.port = port1;
    this.worker = new Worker(path.join(__dirname, 'pgworker.js'), { workerData: { url, flag: this.flag.buffer, port: port2 }, transferList: [port2] });
    this.worker.unref();
    this.isPostgres = true;
    this.asked = 0;
    this.call({ op: 'connect' });
  }
  call(msg) {
    // Every question has a number and only the answer with that number is taken. Being woken is not enough: the wake-up
    // of the previous answer can arrive after this question was asked, and an answer that came after its question timed
    // out is still waiting here. Taking either for this answer would give every later question the wrong one.
    const id = ++this.asked;
    this.worker.postMessage({ ...msg, id });
    const until = Date.now() + TIMEOUT_MS;
    let got;
    for (;;) {
      Atomics.store(this.flag, 0, 0); // before looking, so an answer that arrives after the look ends the wait at once
      while ((got = receiveMessageOnPort(this.port)) && got.message.id !== id) { /* an old answer nobody waits for */ }
      if (got) break;
      const left = until - Date.now();
      if (left <= 0) throw new Error('The database did not answer in time');
      Atomics.wait(this.flag, 0, 0, left);
    }
    if (got.message.error) {
      const err = sqliteError(got.message.error);
      if (process.env.PG_DEBUG && msg.sql) err.message += `\n  SQL: ${msg.sql.replace(/\s+/g, ' ').slice(0, 600)}`;
      throw err;
    }
    return got.message;
  }
  query(sql, params) {
    const p = params.map((v) => (v === undefined ? null : typeof v === 'boolean' ? (v ? 1 : 0) : typeof v === 'bigint' ? Number(v) : v));
    return this.call({ op: 'query', sql, params: p });
  }
  prepare(sql) {
    const t = translate(sql);
    const db = this;
    const pick = (a) => (t.params ? t.params.map((i) => a[i]) : a);
    const isObj = (a) => a.length === 1 && a[0] && typeof a[0] === 'object' && !Array.isArray(a[0]) && !(a[0] instanceof Uint8Array);
    const args = (a) => {
      if (t.named) {
        if (!isObj(a)) throw new Error('This statement takes named parameters: pass one object');
        const o = a[0];
        return t.named.map((n) => (n in o ? o[n] : o[`:${n}`] ?? o[`@${n}`] ?? o[`$${n}`]));
      }
      if (isObj(a)) throw new Error('Named parameters are not supported in a statement written with ?');
      return pick(a);
    };
    return {
      get(...a) { if (t.skip) return undefined; return db.query(t.sql, args(a)).rows[0]; },
      all(...a) { if (t.skip) return []; return db.query(t.sql, args(a)).rows; },
      run(...a) {
        if (t.skip) return { changes: 0, lastInsertRowid: 0 };
        const sql = t.insert && !t.returning ? `${t.sql} RETURNING *` : t.sql;
        const r = db.query(sql, args(a));
        return { changes: r.rowCount, lastInsertRowid: r.rows[0]?.id ?? 0 };
      },
    };
  }
  exec(sql) {
    const parts = sql.split(/;\s*(?=(?:[^']*'[^']*')*[^']*$)/).map((s) => s.trim()).filter(Boolean);
    for (const s of parts) { const t = translate(s); if (!t.skip) this.call({ op: 'query', sql: t.sql }); }
  }
  useSchema(schema) { this.call({ op: 'schema', schema }); }
  close() { try { this.call({ op: 'close' }); } finally { this.worker.terminate(); } }
}

module.exports = { PgDatabase, translate };
