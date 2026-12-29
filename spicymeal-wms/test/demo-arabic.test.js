'use strict';
// The demo seed loads in both languages; with DEMO_LANG=ar the made-up names are Arabic.
const test = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { openDb } = require('../src/db');

const seed = (env) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'demo-'));
  const file = path.join(dir, 'wms.db');
  execFileSync(process.execPath, ['--disable-warning=ExperimentalWarning', path.join(__dirname, '..', 'scripts', 'demo.js')], { env: { ...process.env, DB_FILE: file, DATABASE_URL: '', ...env }, stdio: 'pipe', timeout: 180000 });
  return openDb(file).db;
};
const AR = /[\u0600-\u06FF]/;

test('demo seed: Arabic sample data', { skip: !!process.env.TEST_DATABASE_URL }, () => {
  const db = seed({ DEMO_LANG: 'ar' });
  const sups = db.prepare('SELECT supplier_name FROM suppliers').all().map((r) => r.supplier_name);
  assert.ok(sups.length >= 4 && sups.filter((n) => n !== 'ABC Food').every((n) => AR.test(n)), sups.join(', '));
  assert.ok(AR.test(db.prepare('SELECT title FROM maint_jobs ORDER BY id LIMIT 1').get().title));
  assert.ok(AR.test(db.prepare('SELECT name FROM recurring_payments ORDER BY id LIMIT 1').get().name));
  assert.ok(AR.test(db.prepare("SELECT name FROM staff WHERE staff_no='TC-1'").get().name));
  assert.equal(db.prepare('SELECT branch_name FROM branches ORDER BY id LIMIT 1').get().branch_name.match(AR), null, 'branch names stay as they are');
});

test('demo seed: English sample data, as before', { skip: !!process.env.TEST_DATABASE_URL }, () => {
  const db = seed({ DEMO_LANG: '' });
  assert.ok(db.prepare('SELECT supplier_name FROM suppliers').all().every((r) => !AR.test(r.supplier_name)));
  assert.equal(db.prepare('SELECT COUNT(*) n FROM branch_transfers').get().n, 2, 'the transfers between branches load');
});
