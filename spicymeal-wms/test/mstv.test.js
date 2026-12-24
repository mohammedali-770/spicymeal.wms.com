'use strict';
// A TV that runs the ERP app (src/mstv.js): it shows a code, marketing links it to a screen, and it then plays that
// screen's feed with a key of its own. With a file storage the feed is also kept there as a small file per screen.
const test = require('node:test');
const assert = require('node:assert/strict');
const { openDb } = require('../src/db');
const { createServer } = require('../src/server');
const { hashPassword, hashToken } = require('../src/crypto');
const MS = require('../src/menuscreens');
const TV = require('../src/mstv');
const MSS = require('../src/msstore');
const { fakeStorage, BASE, KEY } = require('./msfake');

const mp4 = (size) => { const b = Buffer.alloc(size, 1); b.write('ftyp', 4, 'latin1'); return b; };

function setup() {
  const { db } = openDb(':memory:');
  if (!db.isPostgres) db.uploadsDir = require('node:fs').mkdtempSync(require('node:path').join(require('node:os').tmpdir(), 'mstv-test-'));
  const tag = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  db.prepare("INSERT INTO users (name, email, password_hash, role) VALUES ('TEST Marketing', ?, 'x', 'MARKETING')").run(`mkt-${tag}`);
  db.prepare("INSERT INTO users (name, email, password_hash, role) VALUES ('TEST CFO', ?, 'x', 'CFO')").run(`cfo-${tag}`);
  const mkt = db.prepare('SELECT * FROM users WHERE email=?').get(`mkt-${tag}`), cfo = db.prepare('SELECT * FROM users WHERE email=?').get(`cfo-${tag}`);
  const branch = db.prepare('SELECT id, branch_name FROM branches WHERE active=1 ORDER BY id LIMIT 1').get();
  // other tests in the same database may have left screens for this branch: take a free screen number
  const used = new Set(db.prepare('SELECT slot FROM ms_screens WHERE branch_id=?').all(branch.id).map((r) => r.slot));
  const slot = [1, 2, 3, 4, 5, 6, 7, 8, 9].find((n) => !used.has(n));
  const fake = fakeStorage();
  const store = MSS.client({ url: BASE, key: KEY, fetchImpl: fake.fetchImpl });
  return { db, mkt, cfo, branch, slot, fake, store };
}
async function upload(db, user, title, buf, store) {
  const u = MS.startUpload(db, user, { title, mime: 'video/mp4', size: buf.length }, store);
  for (let n = 0; n < u.parts; n += 1) await MS.addPart(db, user, u.id, n, { data: buf.subarray(n * u.part_size, (n + 1) * u.part_size).toString('base64') }, store);
  return db.prepare('SELECT * FROM ms_media WHERE id=?').get(u.id);
}
const screenOf = (db, mkt, branch, slot) => MS.addScreens(db, mkt, { branch_ids: [branch.id], slots: [slot] }).made[0];
const rejectsWith = (fn, status, code) => assert.rejects(fn, (e) => e.status === status && (!code || e.data?.code === code));
const throwsWith = (fn, status, code) => assert.throws(fn, (e) => e.status === status && (!code || e.data?.code === code));

test('TV link: a code on the TV, typed by marketing, gives the TV its own key once', async () => {
  const { db, mkt, cfo, branch, slot } = setup();
  const sc = screenOf(db, mkt, branch, slot);
  const start = TV.pairStart(db, { model: 'Sony KD-55X80J', os: 'Android 12', app_version: '1.2.0' }, 'net-a');
  assert.match(start.code, /^\d{8}$/);
  assert.match(start.key, /^[0-9a-f]{64}$/);
  assert.equal(start.expires_in, 15 * 60);
  const row = db.prepare('SELECT * FROM ms_devices WHERE poll_hash=?').get(hashToken(start.key));
  assert.equal(row.code_hash, hashToken(start.code), 'only hashes are kept');
  assert.ok(!JSON.stringify(row).includes(start.code) && !JSON.stringify(row).includes(start.key));
  assert.equal(TV.pairCheck(db, hashToken(start.key)).waiting, true);
  throwsWith(() => TV.pairCheck(db, hashToken('f'.repeat(64))), 404, 'GONE');
  throwsWith(() => TV.pairCheck(db, null), 404, 'GONE');

  await assert.rejects(() => TV.linkTv(db, cfo, sc.id, { code: start.code }, null), /administrator or marketing/);
  await assert.rejects(() => TV.linkTv(db, mkt, sc.id, { code: '123' }, null), /8 digits/);
  const wrong = String((Number(start.code) + 1) % 1e8).padStart(8, '0');
  await assert.rejects(() => TV.linkTv(db, mkt, sc.id, { code: wrong }, null), /wrong or has expired/);
  // typed with a space in the middle, as the TV shows it
  const linked = await TV.linkTv(db, mkt, sc.id, { code: `${start.code.slice(0, 4)} ${start.code.slice(4)}` }, null);
  assert.equal(linked.tv.model, 'Sony KD-55X80J');
  await assert.rejects(() => TV.linkTv(db, mkt, sc.id, { code: start.code }, null), /wrong or has expired/, 'a code works once');

  const got = TV.pairCheck(db, hashToken(start.key));
  assert.equal(got.linked, true);
  assert.match(got.token, /^[0-9a-f]{64}$/);
  assert.equal(got.screen.id, sc.id);
  assert.equal(got.screen.branch_name, branch.branch_name);
  throwsWith(() => TV.pairCheck(db, hashToken(start.key)), 404, 'GONE'); // the key is given once
  const after = db.prepare('SELECT * FROM ms_devices WHERE id=?').get(row.id);
  assert.equal(after.token_hash, hashToken(got.token));
  assert.equal(after.poll_hash, null);
  assert.equal(after.code_hash, null);

  const ov = MS.overview(db, mkt).screens.find((s) => s.id === sc.id);
  assert.equal(ov.tv.model, 'Sony KD-55X80J');
  assert.equal(ov.tv.app_version, '1.2.0');
  assert.equal(ov.tv.linked_by_name, 'TEST Marketing');
  assert.equal(ov.online, false, 'not seen yet');
  assert.ok(db.prepare("SELECT 1 FROM audit_log WHERE action='MS_TV_LINK' AND entity_id=?").get(sc.id));
});

test('TV link: an expired code does not link, and the waiting TV is told to start again', async () => {
  const { db, mkt, branch, slot } = setup();
  const sc = screenOf(db, mkt, branch, slot);
  const start = TV.pairStart(db, {}, 'net-b');
  db.prepare('UPDATE ms_devices SET code_expires_at=? WHERE poll_hash=?').run(new Date(Date.now() - 1000).toISOString(), hashToken(start.key));
  await assert.rejects(() => TV.linkTv(db, mkt, sc.id, { code: start.code }, null), /wrong or has expired/);
  throwsWith(() => TV.pairCheck(db, hashToken(start.key)), 410, 'EXPIRED');
  // a code nobody used for a day is dropped the next time a TV asks for one
  db.prepare('UPDATE ms_devices SET created_at=? WHERE poll_hash=?').run(new Date(Date.now() - 2 * 86400e3).toISOString(), hashToken(start.key));
  TV.pairStart(db, {}, 'net-b');
  assert.equal(db.prepare('SELECT 1 FROM ms_devices WHERE poll_hash=?').get(hashToken(start.key)), undefined);
});

test('TV link: one network cannot ask for codes without end', () => {
  const { db } = setup();
  const net = `net-${Math.random()}`;
  for (let i = 0; i < 120; i += 1) TV.pairStart(db, {}, net);
  throwsWith(() => TV.pairStart(db, {}, net), 429);
  assert.match(TV.pairStart(db, {}, `${net}-other`).code, /^\d{8}$/);
});

test('TV link: the TV reports, plays its screen\'s feed and downloads only its own files (no file storage)', async () => {
  const { db, mkt, branch, slot } = setup();
  const sc = screenOf(db, mkt, branch, slot);
  const mine = await upload(db, mkt, 'Breakfast', mp4(4096), null), other = await upload(db, mkt, 'Not on this screen', mp4(4096), null);
  const pl = MS.savePlaylist(db, mkt, null, { name: `TV list ${Date.now()}`, items: [{ media_id: mine.id, seconds: 10 }] });
  MS.updateScreen(db, mkt, sc.id, { playlist_id: pl.id });
  const start = TV.pairStart(db, { model: 'TCL 55P635' }, 'net-c');
  await TV.linkTv(db, mkt, sc.id, { code: start.code }, null);
  const { token } = TV.pairCheck(db, hashToken(start.key));
  const th = hashToken(token);

  await rejectsWith(() => TV.beat(db, hashToken('0'.repeat(64)), {}, null), 401, 'UNLINKED');
  const b = await TV.beat(db, th, { playing: 'Breakfast', version: 'abc', app_version: '1.3.0' }, null);
  assert.equal(b.screen.id, sc.id);
  assert.equal(b.feed_url, null, 'no file storage: the TV reads its feed from the ERP');
  assert.equal(b.poll_seconds, 60);
  assert.equal(b.beat_seconds, 300);
  const f = TV.feed(db, th, {});
  assert.equal(f.version, b.version);
  assert.equal(f.playlist_id, pl.id);
  assert.deepEqual(Object.values(f.media).map((m) => m.key), [mine.file_key]);

  const ov = MS.overview(db, mkt).screens.find((s) => s.id === sc.id);
  assert.equal(ov.online, true);
  assert.equal(ov.last_playing, 'Breakfast');
  assert.equal(ov.tv.app_version, '1.3.0', 'the TV says which version of the app it runs');

  const l = await TV.links(db, th, { keys: `${mine.file_key},${other.file_key},nope` }, null);
  assert.deepEqual(l.links, { [mine.file_key]: [`/api/tv/media/${mine.file_key}/0`] }, 'only files this screen plays');
  const part = await TV.mediaPart(db, th, mine.file_key, 0, null);
  assert.equal(part.mime, 'video/mp4');
  await rejectsWith(() => TV.mediaPart(db, th, other.file_key, 0, null), 404);
  await rejectsWith(() => TV.mediaPart(db, th, mine.file_key, 5, null), 404);

  // a screen that is switched off: the TV is told so, and is still seen
  MS.updateScreen(db, mkt, sc.id, { active: false });
  await rejectsWith(() => TV.beat(db, th, {}, null), 403, 'OFF');
  throwsWith(() => TV.feed(db, th, {}), 403, 'OFF');
  await assert.rejects(() => TV.linkTv(db, mkt, sc.id, { code: TV.pairStart(db, {}, 'net-c').code }, null), /switched off/);
  MS.updateScreen(db, mkt, sc.id, { active: true });

  // unlinking: the key stops working at once
  await TV.unlinkTv(db, mkt, sc.id, null);
  await rejectsWith(() => TV.beat(db, th, {}, null), 401, 'UNLINKED');
  throwsWith(() => TV.feed(db, th, {}), 401, 'UNLINKED');
  await assert.rejects(() => TV.unlinkTv(db, mkt, sc.id, null), /No TV is linked/);
  assert.equal(MS.overview(db, mkt).screens.find((s) => s.id === sc.id).tv, null);
});

test('TV link: linking another TV to the same screen unlinks the first', async () => {
  const { db, mkt, branch, slot } = setup();
  const sc = screenOf(db, mkt, branch, slot);
  const a = TV.pairStart(db, { model: 'Old TV' }, 'net-d');
  await TV.linkTv(db, mkt, sc.id, { code: a.code }, null);
  const ta = hashToken(TV.pairCheck(db, hashToken(a.key)).token);
  await TV.beat(db, ta, {}, null);
  const b = TV.pairStart(db, { model: 'New TV' }, 'net-d');
  await TV.linkTv(db, mkt, sc.id, { code: b.code }, null);
  const tb = hashToken(TV.pairCheck(db, hashToken(b.key)).token);
  await rejectsWith(() => TV.beat(db, ta, {}, null), 401, 'UNLINKED');
  assert.equal((await TV.beat(db, tb, {}, null)).screen.id, sc.id);
  const ov = MS.overview(db, mkt).screens.find((s) => s.id === sc.id);
  assert.equal(ov.tv.model, 'New TV');
  assert.equal(db.prepare("SELECT COUNT(*) n FROM ms_devices WHERE screen_id=? AND status='LINKED'").get(sc.id).n, 1);
});

test('TV link with a file storage: the feed is a small file per screen, written again on every change', async () => {
  const { db, mkt, branch, slot, fake, store } = setup();
  const sc = screenOf(db, mkt, branch, slot);
  const video = await upload(db, mkt, 'Offer', mp4(3 * 1024 * 1024 + 10), store);
  const old = await upload(db, mkt, 'Kept in the database', mp4(4096), null);
  const pl = MS.savePlaylist(db, mkt, null, { name: `Storage list ${Date.now()}`, items: [{ media_id: video.id, seconds: 10 }, { media_id: old.id, seconds: 10 }] });
  MS.updateScreen(db, mkt, sc.id, { playlist_id: pl.id });
  assert.equal(await TV.publishFeeds(db, store), 0, 'no TV linked: nothing is written');
  assert.equal([...fake.objects.keys()].filter((k) => k.startsWith('feeds/')).length, 0);

  const start = TV.pairStart(db, {}, 'net-e');
  await TV.linkTv(db, mkt, sc.id, { code: start.code }, store);
  const th = hashToken(TV.pairCheck(db, hashToken(start.key)).token);
  const key = db.prepare('SELECT feed_key FROM ms_screens WHERE id=?').get(sc.id).feed_key;
  assert.match(key, /^[0-9a-f]{32}$/);
  const file = () => JSON.parse(fake.objects.get(TV.feedFile(key)).toString());
  const version = () => fake.objects.get(TV.versionFile(key)).toString().split(' ')[0]; // the content's version; the number after it moves with requests to the TV (test/msremote.test.js)
  assert.equal(file().version, version());
  assert.equal(file().playlist_id, pl.id);
  assert.equal(fake.cache.get(TV.feedFile(key)), 'no-cache', 'a feed file is never served from an old copy');
  assert.equal(fake.cache.get(TV.versionFile(key)), 'no-cache');
  assert.ok(!JSON.stringify(file()).includes('token='), 'no download links inside the feed file: it changes only when the content does');

  const b = await TV.beat(db, th, {}, store);
  assert.equal(b.version, version());
  assert.ok(b.feed_url.startsWith(`${BASE}/storage/v1/object/sign/menu-screens/feeds/${key}.json?token=`));
  assert.ok(b.version_url.startsWith(`${BASE}/storage/v1/object/sign/menu-screens/feeds/${key}.v?token=`));

  // a change to what the screen plays: marked inside the save, written by the next pass
  const v1 = version();
  MS.updateScreen(db, mkt, sc.id, { rotate: 90 });
  assert.equal(version(), v1);
  assert.equal(await TV.publishFeeds(db, store), 1);
  assert.notEqual(version(), v1);
  assert.equal(file().screen.rotate, 90);
  assert.equal(await TV.publishFeeds(db, store), 0, 'nothing changed: nothing is written');
  const puts = fake.calls.filter((c) => c.method === 'POST' && c.path.includes('/feeds/')).length;
  MS.renameMedia(db, mkt, video.id, { title: 'Offer 2' });
  await TV.publishFeeds(db, store);
  assert.equal(fake.calls.filter((c) => c.method === 'POST' && c.path.includes('/feeds/')).length, puts, 'a title is not part of the feed');

  // the storage is away during a change: the change is saved, and the file is written when the storage is back
  fake.down = true;
  MS.updateScreen(db, mkt, sc.id, { rotate: 180 });
  await assert.rejects(() => TV.publishFeeds(db, store), /did not answer/);
  const away = await TV.beat(db, th, {}, store);
  assert.equal(away.feed_url, null, 'the TV then reads its feed from the ERP');
  assert.equal(TV.feed(db, th, {}).screen.rotate, 180);
  fake.down = false;
  assert.equal(await TV.publishFeeds(db, store), 1);
  assert.equal(file().screen.rotate, 180);

  // a feed file that went missing is written again when the TV reports
  fake.objects.delete(TV.versionFile(key));
  const again = await TV.beat(db, th, {}, store);
  assert.ok(again.version_url);
  assert.equal(version(), again.version);

  // download links: straight from the storage for files kept there, through the ERP for the others
  const l = await TV.links(db, th, { keys: `${video.file_key},${old.file_key}` }, store);
  assert.equal(l.links[video.file_key].length, 2);
  assert.ok(l.links[video.file_key].every((u, n) => u.startsWith(`${BASE}/storage/v1/object/sign/menu-screens/media/${video.file_key}/${n}?token=`)));
  assert.deepEqual(l.links[old.file_key], [`/api/tv/media/${old.file_key}/0`]);
  assert.equal((await TV.mediaPart(db, th, video.file_key, 1, store)).data.length, 10);

  // linking another TV gives the screen new files; the old addresses stop working
  const next = TV.pairStart(db, {}, 'net-e');
  await TV.linkTv(db, mkt, sc.id, { code: next.code }, store);
  const key2 = db.prepare('SELECT feed_key FROM ms_screens WHERE id=?').get(sc.id).feed_key;
  assert.notEqual(key2, key);
  assert.equal(fake.objects.has(TV.feedFile(key)), false);
  assert.equal(fake.objects.has(TV.versionFile(key)), false);
  assert.ok(fake.objects.has(TV.feedFile(key2)));
  await TV.unlinkTv(db, mkt, sc.id, store);
  assert.equal(fake.objects.has(TV.feedFile(key2)), false);
  assert.equal(await TV.publishFeeds(db, store), 0);
});

test('TV link over the real server: the TV sends its key in the Authorization header, and nothing else opens', async (t) => {
  const { server, db } = createServer({ dbFile: ':memory:', timers: false });
  await new Promise((r) => { server.listen(0, '127.0.0.1', r); });
  t.after(() => server.close());
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (method, p, { token, body } = {}) => {
    const x = await fetch(base + p, { method, headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) });
    return { status: x.status, json: await x.json().catch(() => null) };
  };
  const admin = db.prepare("SELECT id, email FROM users WHERE role='ADMIN' AND active=1 ORDER BY id LIMIT 1").get();
  db.prepare('UPDATE users SET password_hash=?, must_change_password=0 WHERE id=?').run(hashPassword('Test-Pass-91x'), admin.id);
  const office = (await call('POST', '/api/app/login', { body: { email: admin.email, password: 'Test-Pass-91x' } })).json.token;
  const branch = db.prepare('SELECT id FROM branches WHERE active=1 ORDER BY id LIMIT 1').get();
  const used = new Set(db.prepare('SELECT slot FROM ms_screens WHERE branch_id=?').all(branch.id).map((r) => r.slot));
  const slot = [1, 2, 3, 4, 5, 6, 7, 8, 9].find((n) => !used.has(n));
  const sc = (await call('POST', '/api/menu-screens/screens', { token: office, body: { branch_ids: [branch.id], slots: [slot] } })).json.made[0];

  const start = (await call('POST', '/api/tv/pair/start', { body: { model: 'Test TV', app_version: '1.0.0' } })).json;
  assert.match(start.code, /^\d{8}$/);
  assert.equal((await call('GET', '/api/tv/pair/check')).status, 404, 'no key: nothing to wait for');
  assert.equal((await call('GET', '/api/tv/pair/check', { token: start.key })).json.waiting, true);
  assert.equal((await call('POST', `/api/menu-screens/screens/${sc.id}/link`, { body: { code: start.code } })).status, 401, 'linking needs a signed-in person');
  assert.equal((await call('POST', `/api/menu-screens/screens/${sc.id}/link`, { token: office, body: { code: start.code } })).status, 200);
  const tv = (await call('GET', '/api/tv/pair/check', { token: start.key })).json.token;

  for (const p of ['/api/tv/beat', '/api/tv/feed', '/api/tv/links?keys=x', '/api/tv/media/x/0']) {
    assert.equal((await call('GET', p)).status, 401, `${p} without a key`);
    assert.equal((await call('GET', p, { token: office })).status, 401, `${p} with a person's sign-in`);
  }
  const beat = await call('GET', '/api/tv/beat?playing=Lunch&app_version=1.0.1', { token: tv });
  assert.equal(beat.status, 200);
  assert.equal(beat.json.screen.id, sc.id);
  assert.equal((await call('GET', '/api/tv/feed', { token: tv })).json.version, beat.json.version);
  // the TV's key is not a sign-in: the rest of the ERP stays closed to it
  assert.equal((await call('GET', '/api/me', { token: tv })).status, 401);
  assert.equal((await call('GET', '/api/menu-screens', { token: tv })).status, 401);
  assert.equal((await call('GET', '/api/screen/feed', { token: tv })).status, 401);

  const row = (await call('GET', '/api/menu-screens', { token: office })).json.screens.find((s) => s.id === sc.id);
  assert.equal(row.online, true);
  assert.equal(row.last_playing, 'Lunch');
  assert.equal(row.tv.app_version, '1.0.1');
  assert.equal((await call('POST', `/api/menu-screens/screens/${sc.id}/unlink`, { token: office, body: {} })).status, 200);
  const gone = await call('GET', '/api/tv/beat', { token: tv });
  assert.equal(gone.status, 401);
  assert.equal(gone.json.code, 'UNLINKED');
});

test('TV link with a file storage: a feed that was going up while the TV was unlinked leaves nothing at the old address', async () => {
  const { db, mkt, branch, slot, fake, store } = setup();
  const sc = screenOf(db, mkt, branch, slot);
  const video = await upload(db, mkt, 'Offer', mp4(4096), store);
  const pl = MS.savePlaylist(db, mkt, null, { name: `Race list ${Date.now()}`, items: [{ media_id: video.id, seconds: 10 }] });
  const start = TV.pairStart(db, {}, 'net-race');
  await TV.linkTv(db, mkt, sc.id, { code: start.code }, store);
  const feeds = () => [...fake.objects.keys()].filter((k) => k.startsWith('feeds/'));
  assert.equal(feeds().length, 2);
  MS.updateScreen(db, mkt, sc.id, { playlist_id: pl.id });
  // the first upload of the new feed hangs; meanwhile marketing unlinks the TV, which deletes the files and ends the address
  let go; const wait = new Promise((r) => { go = r; });
  let held = false;
  const slow = { ...store, put: async (...a) => { if (!held) { held = true; await wait; } return store.put(...a); } };
  const publishing = TV.publishFeeds(db, slow);
  await TV.unlinkTv(db, mkt, sc.id, store);
  assert.equal(feeds().length, 0);
  go();
  assert.equal(await publishing, 0, 'the pass does not count a feed it had to take back');
  assert.equal(feeds().length, 0, 'nothing is left at the address of the link that ended');
  assert.equal(db.prepare('SELECT feed_key FROM ms_screens WHERE id=?').get(sc.id).feed_key, null);
});
