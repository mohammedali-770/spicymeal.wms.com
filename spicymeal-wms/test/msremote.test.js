'use strict';
// Remote control of a linked TV (src/msremote.js): marketing asks, the TV picks the request up with its report,
// does it and says how it went. A picture of the screen comes back as a JPEG.
const test = require('node:test');
const assert = require('node:assert/strict');
const { openDb } = require('../src/db');
const { createServer } = require('../src/server');
const { hashPassword, hashToken } = require('../src/crypto');
const MS = require('../src/menuscreens');
const TV = require('../src/mstv');
const MSR = require('../src/msremote');
const MSS = require('../src/msstore');
const { fakeStorage, BASE, KEY } = require('./msfake');

const jpeg = (size = 4000) => { const b = Buffer.alloc(size, 7); b[0] = 0xff; b[1] = 0xd8; b[2] = 0xff; return b; };

function setup() {
  const { db } = openDb(':memory:');
  if (!db.isPostgres) db.uploadsDir = require('node:fs').mkdtempSync(require('node:path').join(require('node:os').tmpdir(), 'msremote-test-'));
  const tag = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  db.prepare("INSERT INTO users (name, email, password_hash, role) VALUES ('TEST Marketing', ?, 'x', 'MARKETING')").run(`mkt-${tag}`);
  db.prepare("INSERT INTO users (name, email, password_hash, role) VALUES ('TEST CFO', ?, 'x', 'CFO')").run(`cfo-${tag}`);
  const mkt = db.prepare('SELECT * FROM users WHERE email=?').get(`mkt-${tag}`), cfo = db.prepare('SELECT * FROM users WHERE email=?').get(`cfo-${tag}`);
  const branch = db.prepare('SELECT id, branch_name FROM branches WHERE active=1 ORDER BY id LIMIT 1').get();
  const used = new Set(db.prepare('SELECT slot FROM ms_screens WHERE branch_id=?').all(branch.id).map((r) => r.slot));
  const free = [1, 2, 3, 4, 5, 6, 7, 8, 9].filter((n) => !used.has(n));
  const fake = fakeStorage();
  const store = MSS.client({ url: BASE, key: KEY, fetchImpl: fake.fetchImpl });
  return { db, mkt, cfo, branch, free, fake, store };
}
// a screen with a linked TV; answers the screen and the TV's key (as the server keeps it: hashed)
async function linked(db, mkt, branch, slot, store = null) {
  const sc = MS.addScreens(db, mkt, { branch_ids: [branch.id], slots: [slot] }).made[0];
  const start = TV.pairStart(db, { model: 'TCL 55P635', os: 'Android 11', app_version: '1.1.0' }, `net-${slot}`);
  await TV.linkTv(db, mkt, sc.id, { code: start.code }, store);
  const token = hashToken(TV.pairCheck(db, hashToken(start.key)).token);
  return { sc, token };
}
const cmd = (db, id) => db.prepare('SELECT * FROM ms_commands WHERE id=?').get(id);

test('Remote control: only marketing and administrators ask, only of a linked screen that is on, and never twice at once', async () => {
  const { db, mkt, cfo, branch, free } = setup();
  const { sc } = await linked(db, mkt, branch, free[0]);
  const bare = MS.addScreens(db, mkt, { branch_ids: [branch.id], slots: [free[1]] }).made[0];
  await assert.rejects(() => MSR.ask(db, cfo, sc.id, { kind: 'SYNC' }, null), /administrator or marketing/);
  assert.throws(() => MSR.remote(db, cfo, sc.id), /administrator or marketing/);
  await assert.rejects(() => MSR.ask(db, mkt, sc.id, { kind: 'REBOOT' }, null), /Choose what the TV should do/);
  await assert.rejects(() => MSR.ask(db, mkt, bare.id, { kind: 'SYNC' }, null), /No TV is linked/);

  const before = db.prepare('SELECT cmd_seq FROM ms_screens WHERE id=?').get(sc.id).cmd_seq;
  const a = await MSR.ask(db, mkt, sc.id, { kind: 'sync' }, null);
  assert.equal(a.command.kind, 'SYNC');
  assert.equal(a.command.status, 'WAITING');
  assert.equal(db.prepare('SELECT cmd_seq FROM ms_screens WHERE id=?').get(sc.id).cmd_seq, before + 1);
  // pressed again while the first still waits: the same request, not a second one
  const again = await MSR.ask(db, mkt, sc.id, { kind: 'SYNC' }, null);
  assert.equal(again.command.id, a.command.id);
  assert.equal(again.again, true);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM ms_commands WHERE screen_id=?').get(sc.id).n, 1);
  // another kind is its own request
  await MSR.ask(db, mkt, sc.id, { kind: 'SHOT' }, null);
  const r = MSR.remote(db, mkt, sc.id);
  assert.deepEqual(r.commands.map((c) => c.kind), ['SHOT', 'SYNC'], 'newest first');
  assert.equal(r.commands[0].by_name, 'TEST Marketing');
  assert.equal(r.linked, true);
  assert.equal(r.shot_at, null);
  assert.ok(db.prepare("SELECT 1 FROM audit_log WHERE action='MS_TV_COMMAND' AND entity_id=?").get(sc.id), 'each request is in the audit log');

  MS.updateScreen(db, mkt, sc.id, { active: false });
  await assert.rejects(() => MSR.ask(db, mkt, sc.id, { kind: 'RESTART' }, null), /switched off/);
});

test('Remote control: the TV is handed each request once with its report, and says how it went', async () => {
  const { db, mkt, branch, free } = setup();
  const { sc, token } = await linked(db, mkt, branch, free[0]);
  const other = await linked(db, mkt, branch, free[1]);
  let b = await TV.beat(db, token, {}, null);
  assert.deepEqual(b.commands, []);
  const seq = b.cmd_seq;
  const a = (await MSR.ask(db, mkt, sc.id, { kind: 'CLEAR' }, null)).command;
  const c = (await MSR.ask(db, mkt, sc.id, { kind: 'RESTART' }, null)).command;
  // the other screen's TV is not handed it, and cannot answer it
  assert.deepEqual((await TV.beat(db, other.token, {}, null)).commands, []);
  await assert.rejects(() => MSR.report(db, other.token, a.id, { ok: true }, null), (e) => e.status === 404);

  b = await TV.beat(db, token, {}, null);
  assert.equal(b.cmd_seq, seq + 2);
  assert.deepEqual(b.commands, [{ id: a.id, kind: 'CLEAR' }, { id: c.id, kind: 'RESTART' }], 'in the order they were asked');
  assert.equal(cmd(db, a.id).status, 'SENT');
  assert.deepEqual((await TV.beat(db, token, {}, null)).commands, [], 'handed over once');
  // a TV without a file storage learns of it with the feed it reads every minute
  const d = (await MSR.ask(db, mkt, sc.id, { kind: 'SYNC' }, null)).command;
  assert.deepEqual(TV.feed(db, token, {}).commands, [{ id: d.id, kind: 'SYNC' }]);

  await MSR.report(db, token, a.id, { ok: true }, null);
  await MSR.report(db, token, c.id, { ok: false, note: 'NOT_SUPPORTED' }, null);
  await MSR.report(db, token, d.id, { ok: false, note: 'something the server does not know <b>' }, null);
  assert.equal(cmd(db, a.id).status, 'DONE');
  assert.ok(cmd(db, a.id).done_at);
  assert.deepEqual([cmd(db, c.id).status, cmd(db, c.id).note], ['FAILED', 'NOT_SUPPORTED']);
  assert.deepEqual([cmd(db, d.id).status, cmd(db, d.id).note], ['FAILED', 'ERROR'], 'only known words are kept');
  // an answer comes once; a key that is not a TV's is refused
  await assert.rejects(() => MSR.report(db, token, a.id, { ok: false }, null), (e) => e.status === 404);
  await assert.rejects(() => MSR.report(db, hashToken('f'.repeat(64)), a.id, { ok: true }, null), (e) => e.status === 401);
  assert.equal(cmd(db, a.id).status, 'DONE');
});

test('Remote control: a request nobody picks up or answers is given up, and unlinking ends what is open', async () => {
  const { db, mkt, branch, free } = setup();
  const { sc, token } = await linked(db, mkt, branch, free[0]);
  const a = (await MSR.ask(db, mkt, sc.id, { kind: 'SYNC' }, null)).command;
  const b = (await MSR.ask(db, mkt, sc.id, { kind: 'SHOT' }, null)).command;
  db.prepare("UPDATE ms_commands SET status='SENT', sent_at=? WHERE id=?").run(new Date(Date.now() - (TV.ANSWER_MINUTES + 1) * 60e3).toISOString(), b.id);
  db.prepare('UPDATE ms_commands SET created_at=? WHERE id=?').run(new Date(Date.now() - (TV.PICKUP_MINUTES + 1) * 60e3).toISOString(), a.id);
  const r = MSR.remote(db, mkt, sc.id);
  assert.deepEqual(r.commands.map((c) => [c.kind, c.status, c.note]), [['SHOT', 'FAILED', 'NO_ANSWER'], ['SYNC', 'FAILED', 'NOT_PICKED_UP']]);
  assert.deepEqual((await TV.beat(db, token, {}, null)).commands, [], 'a request given up is not handed over late');
  // asked again after that: a new request
  const again = (await MSR.ask(db, mkt, sc.id, { kind: 'SYNC' }, null)).command;
  assert.notEqual(again.id, a.id);
  await TV.unlinkTv(db, mkt, sc.id, null);
  assert.deepEqual([cmd(db, again.id).status, cmd(db, again.id).note], ['FAILED', 'UNLINKED']);
  assert.equal(MSR.remote(db, mkt, sc.id).linked, false);
  // only the newest requests of a screen are kept
  const two = await linked(db, mkt, branch, free[1]);
  for (let i = 0; i < 34; i += 1) {
    const x = (await MSR.ask(db, mkt, two.sc.id, { kind: 'SYNC' }, null)).command;
    await TV.beat(db, two.token, {}, null);
    await MSR.report(db, two.token, x.id, { ok: true }, null);
  }
  assert.equal(db.prepare('SELECT COUNT(*) n FROM ms_commands WHERE screen_id=?').get(two.sc.id).n, 30);
});

test('Remote control: a picture of the screen is kept (one per screen), shown to marketing only, and gone with the TV', async () => {
  const { db, mkt, cfo, branch, free } = setup();
  const { sc, token } = await linked(db, mkt, branch, free[0]);
  await assert.rejects(() => MSR.shot(db, mkt, sc.id, null), (e) => e.status === 404);
  const ask = async () => { const c = (await MSR.ask(db, mkt, sc.id, { kind: 'SHOT' }, null)).command; await TV.beat(db, token, {}, null); return c; };

  // not a picture, or too big: the request fails and nothing is kept
  let c = await ask();
  await MSR.report(db, token, c.id, { ok: true, shot: Buffer.from('<html>not a picture</html>'.repeat(60)).toString('base64') }, null);
  assert.deepEqual([cmd(db, c.id).status, cmd(db, c.id).note], ['FAILED', 'BAD_PICTURE']);
  c = await ask();
  await MSR.report(db, token, c.id, { ok: true, shot: jpeg(MSR.SHOT_MAX + 10).toString('base64') }, null);
  assert.equal(cmd(db, c.id).note, 'BAD_PICTURE');
  c = await ask();
  await MSR.report(db, token, c.id, { ok: true }, null);
  assert.equal(cmd(db, c.id).note, 'BAD_PICTURE');
  assert.equal(MSR.remote(db, mkt, sc.id).shot_at, null);

  c = await ask();
  const first = jpeg(5000);
  await MSR.report(db, token, c.id, { ok: true, shot: first.toString('base64') }, null);
  assert.equal(cmd(db, c.id).status, 'DONE');
  assert.ok(MSR.remote(db, mkt, sc.id).shot_at);
  const read = async () => { const f = await MSR.shot(db, mkt, sc.id, null); return f.data ?? require('node:fs').readFileSync(f.file); };
  assert.ok(first.equals(await read()));
  assert.equal((await MSR.shot(db, mkt, sc.id, null)).mime, 'image/jpeg');
  await assert.rejects(() => MSR.shot(db, cfo, sc.id, null), /administrator or marketing/);
  // a newer picture takes the place of the older one
  const name1 = db.prepare('SELECT shot_name FROM ms_screens WHERE id=?').get(sc.id).shot_name;
  c = await ask();
  const second = jpeg(7000);
  await MSR.report(db, token, c.id, { ok: true, shot: second.toString('base64') }, null);
  assert.ok(second.equals(await read()));
  assert.equal(require('../src/filestore').readFile(db, name1), null, 'the older file is removed');
  // the TV is unlinked: its picture is not shown for the next TV
  await TV.unlinkTv(db, mkt, sc.id, null);
  await assert.rejects(() => MSR.shot(db, mkt, sc.id, null), (e) => e.status === 404);
});

test('Remote control with a file storage: the number in the version file moves, and the picture is kept in the storage', async () => {
  const { db, mkt, branch, free, fake, store } = setup();
  const { sc, token } = await linked(db, mkt, branch, free[0], store);
  const key = db.prepare('SELECT feed_key FROM ms_screens WHERE id=?').get(sc.id).feed_key;
  const file = () => fake.objects.get(TV.versionFile(key)).toString();
  const feedWrites = () => fake.calls.filter((x) => x.method === 'POST' && x.path.endsWith(`/${TV.feedFile(key)}`)).length;
  const [v0, n0] = file().split(' ');
  const wrote = feedWrites();
  const c = (await MSR.ask(db, mkt, sc.id, { kind: 'SHOT' }, store)).command;
  const [v1, n1] = file().split(' ');
  assert.equal(v1, v0, 'the content did not change');
  assert.equal(Number(n1), Number(n0) + 1, 'the number the TV watches moved');
  assert.equal(feedWrites(), wrote, 'the feed itself is not written again for a request');
  const b = await TV.beat(db, token, { version: v1 }, store);
  assert.equal(b.cmd_seq, Number(n1));
  assert.deepEqual(b.commands, [{ id: c.id, kind: 'SHOT' }]);
  const pic = jpeg(9000);
  await MSR.report(db, token, c.id, { ok: true, shot: pic.toString('base64') }, store);
  const row = db.prepare('SELECT shot_name, shot_store FROM ms_screens WHERE id=?').get(sc.id);
  assert.equal(row.shot_store, 'STORAGE');
  assert.ok(pic.equals(fake.objects.get(`shots/${row.shot_name}`)));
  assert.ok(pic.equals((await MSR.shot(db, mkt, sc.id, store)).data));
  // the storage is away when marketing asks: the request waits, and the minute job writes the file later
  fake.down = true;
  const d = (await MSR.ask(db, mkt, sc.id, { kind: 'SYNC' }, store)).command;
  assert.equal(d.status, 'WAITING');
  assert.equal(file().split(' ')[1], n1);
  fake.down = false;
  await TV.publishFeeds(db, store);
  assert.equal(Number(file().split(' ')[1]), Number(n1) + 1);
  await TV.unlinkTv(db, mkt, sc.id, store);
  assert.equal(fake.objects.has(`shots/${row.shot_name}`), false, 'the picture goes with the TV');
});

test('Remote control over the real server: marketing asks and looks, the TV answers with its own key', async (t) => {
  const { server, db } = createServer({ dbFile: ':memory:', timers: false });
  await new Promise((r) => server.listen(0, r));
  t.after(() => new Promise((r) => server.close(r)));
  const base = `http://127.0.0.1:${server.address().port}`;
  const tag = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const branch = db.prepare('SELECT id, branch_name FROM branches WHERE active=1 ORDER BY id LIMIT 1').get();
  for (const [role, bid] of [['MARKETING', null], ['BRANCH', branch.id]]) {
    db.prepare('INSERT INTO users (name, email, password_hash, role, branch_id) VALUES (?,?,?,?,?)').run(`TEST ${role}`, `${role.toLowerCase()}-${tag}`, hashPassword('Remote-Pass-55x'), role, bid);
  }
  const signIn = async (role) => (await (await fetch(`${base}/api/app/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: `${role.toLowerCase()}-${tag}`, password: 'Remote-Pass-55x' }) })).json()).token;
  const mktToken = await signIn('MARKETING'), brToken = await signIn('BRANCH');
  assert.ok(mktToken && brToken);
  const call = async (method, path, token, body) => {
    const res = await fetch(base + path, { method, headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
    return { status: res.status, type: res.headers.get('content-type'), res };
  };
  const mkt = db.prepare('SELECT * FROM users WHERE email=?').get(`marketing-${tag}`);
  const used = new Set(db.prepare('SELECT slot FROM ms_screens WHERE branch_id=?').all(branch.id).map((r) => r.slot));
  const sc = MS.addScreens(db, mkt, { branch_ids: [branch.id], slots: [[1, 2, 3, 4, 5, 6, 7, 8, 9].find((n) => !used.has(n))] }).made[0];
  const start = TV.pairStart(db, { model: 'TV' }, 'net-x');
  await TV.linkTv(db, mkt, sc.id, { code: start.code }, null);
  const tvKey = TV.pairCheck(db, hashToken(start.key)).token;

  assert.equal((await call('POST', `/api/menu-screens/screens/${sc.id}/commands`, brToken, { kind: 'SHOT' })).status, 403, 'a branch only looks');
  assert.equal((await call('GET', `/api/menu-screens/screens/${sc.id}/remote`, brToken)).status, 403);
  assert.equal((await call('GET', `/api/menu-screens/screens/${sc.id}/shot`, brToken)).status, 403);
  assert.equal((await call('POST', `/api/menu-screens/screens/${sc.id}/commands`, null, { kind: 'SHOT' })).status, 401);
  const asked = await (await call('POST', `/api/menu-screens/screens/${sc.id}/commands`, mktToken, { kind: 'SHOT' })).res.json();
  assert.equal(asked.command.status, 'WAITING');
  const beat = await (await call('GET', '/api/tv/beat?playing=&version=', tvKey)).res.json();
  assert.deepEqual(beat.commands, [{ id: asked.command.id, kind: 'SHOT' }]);
  assert.equal((await call('POST', `/api/tv/commands/${asked.command.id}`, null, { ok: true })).status, 401, 'no key, no answer');
  assert.equal((await call('POST', `/api/tv/commands/${asked.command.id}`, mktToken, { ok: true })).status, 401, 'a person\'s sign-in is not a TV\'s key');
  const pic = jpeg(300e3);
  assert.equal((await call('POST', `/api/tv/commands/${asked.command.id}`, tvKey, { ok: true, shot: pic.toString('base64') })).status, 200);
  const list = await (await call('GET', `/api/menu-screens/screens/${sc.id}/remote`, mktToken)).res.json();
  assert.equal(list.commands[0].status, 'DONE');
  assert.ok(list.shot_at);
  const got = await call('GET', `/api/menu-screens/screens/${sc.id}/shot`, mktToken);
  assert.equal(got.status, 200);
  assert.equal(got.type, 'image/jpeg');
  assert.ok(pic.equals(Buffer.from(await got.res.arrayBuffer())));
  assert.equal((await call('GET', `/api/menu-screens/screens/${sc.id}/shot`, tvKey)).status, 401, 'the TV\'s key opens only the TV\'s own calls');
});
