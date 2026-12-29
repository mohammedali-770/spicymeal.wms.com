'use strict';
// The demo loader (npm run demo) must run through on a fresh database: the DEMO starters on a Mac or Windows run it.
const test = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

test('demo: the sample data loads on a new database', { timeout: 240_000 }, () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wms-demo-'));
  const r = spawnSync(process.execPath, ['--disable-warning=ExperimentalWarning', path.join(__dirname, '..', 'scripts', 'demo.js')],
    { env: { ...process.env, DB_FILE: path.join(dir, 'demo.db'), TEST_DATABASE_URL: '', DATABASE_URL: '' }, encoding: 'utf8', timeout: 230_000 });
  assert.equal(r.status, 0, `demo.js failed:\n${r.stderr}\n${r.stdout}`);
  assert.match(r.stdout, /Demo data loaded/);
  fs.rmSync(dir, { recursive: true, force: true });
});
