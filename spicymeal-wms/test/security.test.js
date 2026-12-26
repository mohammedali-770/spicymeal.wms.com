'use strict';
// Sign-in limits, the database certificate, mail server names, answers for private files and exported files.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { X509Certificate } = require('node:crypto');
const { createServer } = require('../src/server');
const { openDb } = require('../src/db');
const TLS = require('../src/pgtls');
const MFA = require('../src/mfa');
const ML = require('../src/mail');
const { sameText } = require('../src/crypto');
const { fakeHost } = require('./fakemail');

async function start() {
  const { server, db } = createServer({ dbFile: ':memory:' });
  await new Promise((r) => server.listen(0, r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = (method, p, body, token) => fetch(base + p, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { server, db, call };
}

test('changing the password: wrong tries of the current one count and lock the username', async () => {
  const { server, db, call } = await start();
  try {
    const { token } = await (await call('POST', '/api/app/login', { email: 'accounts', password: '1234' })).json();
    const change = (current_password) => call('POST', '/api/me/password', { current_password, new_password: 'A-long-new-word-77' }, token);
    for (let i = 0; i < 20; i++) assert.equal((await change('wrong')).status, 400);
    assert.equal((await change('1234')).status, 429, 'even the right one waits');
    assert.ok(db.prepare("SELECT locked_until FROM users WHERE email='accounts'").get().locked_until);
    db.prepare("UPDATE users SET locked_until=NULL WHERE email='accounts'").run();
    assert.equal((await change('1234')).status, 200);
  } finally { server.close(); }
});

test('sign-in: an unknown username gets the same answer as a wrong password', async () => {
  const { server, call } = await start();
  try {
    const a = await call('POST', '/api/login', { email: 'accounts', password: 'wrong' }), b = await call('POST', '/api/login', { email: 'nobody-here', password: 'wrong' });
    assert.equal(a.status, b.status);
    assert.deepEqual(await a.json(), await b.json());
  } finally { server.close(); }
});

test('authenticator: two sign-ins that read the same record cannot both use one code', () => {
  const { db } = openDb(':memory:');
  const secret = MFA.newSecret(), now = Date.now();
  db.prepare("UPDATE users SET totp_secret=?, totp_enabled_at='2026-01-01', totp_last_step=NULL WHERE email='admin'").run(secret);
  const seen = db.prepare("SELECT * FROM users WHERE email='admin'").get(), code = MFA.totp(secret, now);
  assert.equal(MFA.verifySignIn(db, seen, code, now), true);
  assert.equal(MFA.verifySignIn(db, seen, code, now), false);
});

test('database certificate: checked first, and only a failed check may go on without it', async () => {
  const url = 'postgresql://wms_app@db.example.com:5432/x';
  assert.equal(new X509Certificate(fs.readFileSync(TLS.CA_FILE)).fingerprint256, '80:70:25:AD:50:D4:ED:21:9D:2C:9C:7D:29:9C:00:4F:82:4E:B0:0C:F7:F6:5A:FE:F6:07:D0:7B:72:E6:CA:FA');
  assert.deepEqual(TLS.attempts('postgresql://wms_app@localhost/x', {}), [false]);
  assert.deepEqual(TLS.attempts(url, {}).map((x) => x.rejectUnauthorized), [true, false]);
  assert.deepEqual(TLS.attempts(url, { DATABASE_SSL: 'verify' }).map((x) => x.rejectUnauthorized), [true]);
  assert.deepEqual(TLS.attempts(url, { DATABASE_SSL: 'no-verify' }).map((x) => x.rejectUnauthorized), [false]);
  const fails = (code) => async (ssl) => { if (ssl.rejectUnauthorized) throw Object.assign(new Error('x'), { code }); return 'open'; };
  const said = [];
  assert.equal(await TLS.connectWith(url, fails('SELF_SIGNED_CERT_IN_CHAIN'), { env: {}, warn: (m) => said.push(m) }), 'open');
  assert.equal(said.length, 1, 'it is said in the log');
  await assert.rejects(TLS.connectWith(url, fails('SELF_SIGNED_CERT_IN_CHAIN'), { env: { DATABASE_SSL: 'verify' } }));
  await assert.rejects(TLS.connectWith(url, fails('28P01'), { env: {}, warn: () => assert.fail() }), 'a wrong password is not tried again');
});

test('mailbox: another server needs the password again, and a server name inside a private network is refused', async () => {
  const { db } = openDb(':memory:');
  const host = fakeHost();
  const real = { ...ML.internal.drivers };
  Object.assign(ML.internal.drivers, host.drivers);
  try {
    const acc = db.prepare("SELECT * FROM users WHERE email='accounts'").get();
    const S = { email: 'test@example.com', imap_host: 'imap.example.com', imap_port: 993, smtp_host: 'smtp.example.com', smtp_port: 465, password: 'secret' };
    const a = await ML.saveAccount(db, acc, S), keep = { ...S, password: '' };
    for (const other of [{ imap_host: 'imap.example.net' }, { smtp_host: 'smtp.example.net' }, { imap_port: 143 }, { username: 'other' }, { smtp_tls: false }]) {
      await assert.rejects(ML.testSettings(db, acc, { ...keep, ...other }, a.id), /Type the mailbox password again/);
      await assert.rejects(ML.saveAccount(db, acc, { ...keep, ...other, check: false }, a.id), /Type the mailbox password again/);
    }
    await ML.saveAccount(db, acc, { ...keep, label: 'TEST' }, a.id);
    await ML.saveAccount(db, acc, { ...S, imap_host: 'imap.example.net' }, a.id);
    for (const address of ['127.0.0.1', '10.1.2.3', '169.254.169.254', '192.168.1.1', '::1', 'fd00::1', '::ffff:127.0.0.1']) {
      ML.internal.drivers.lookup = async () => [{ address: '203.0.113.10' }, { address }];
      const before = host.log.length;
      await assert.rejects(ML.testSettings(db, acc, S), /server name was not found/, address);
      await assert.rejects(ML.listMessages(db, acc, a.id, {}), /server name was not found/, address);
      assert.equal(host.log.length, before, 'no connection was opened');
    }
  } finally { Object.assign(ML.internal.drivers, real); }
});

test('webhook check words are compared whole', () => {
  assert.equal(sameText('abc', 'abc'), true);
  assert.equal(sameText('abc', 'abcd'), false);
  assert.equal(sameText(undefined, 'abc'), false);
});

test('answers carry the browser rules, the same on the server and in vercel.json', async () => {
  const { server, call } = await start();
  try {
    const r = await call('GET', '/api/me');
    const own = Object.fromEntries(JSON.parse(fs.readFileSync(path.join(__dirname, '../vercel.json'), 'utf8')).headers[0].headers.map((h) => [h.key, h.value]));
    for (const k of ['Permissions-Policy', 'Content-Security-Policy', 'X-Frame-Options', 'Referrer-Policy']) assert.equal(r.headers.get(k), own[k], k);
    assert.match(own['Strict-Transport-Security'], /max-age=\d{8}/);
  } finally { server.close(); }
});

test('an exported table: text that looks like a formula stays text, numbers stay numbers', () => {
  const src = fs.readFileSync(path.join(__dirname, '../public/salesintel.js'), 'utf8');
  const q = vm.runInNewContext(`(${/const q = (\(v\) => \{.*\});/.exec(src)[1]})`);
  assert.equal(q('=1+1'), "'=1+1");
  assert.equal(q('@SUM(A1)'), "'@SUM(A1)");
  assert.equal(q('=HYPERLINK("x","y")'), `"'=HYPERLINK(""x"",""y"")"`);
  assert.equal(q('-12.50'), '-12.50');
  assert.equal(q(-3), '-3');
  assert.equal(q('Riyadh - Olaya'), 'Riyadh - Olaya');
});
