'use strict';
// Menu screens files in the file storage (src/msstore.js): the parts of a picture or video go to a private bucket
// instead of the database, are read back, signed for the TVs and deleted; without a storage nothing changes.
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { openDb } = require('../src/db');
const MS = require('../src/menuscreens');
const MSS = require('../src/msstore');
const { readFile } = require('../src/filestore');
const { fakeStorage, BASE, KEY } = require('./msfake');

const mp4 = (size) => { const b = Buffer.alloc(size, 1); b.write('ftyp', 4, 'latin1'); for (let i = 8; i < size; i += 4096) b[i] = i % 251; return b; };
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');

function setup(opts) {
  const { db } = openDb(':memory:');
  if (!db.isPostgres) db.uploadsDir = require('node:fs').mkdtempSync(require('node:path').join(require('node:os').tmpdir(), 'mss-test-'));
  const email = `mkt-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  db.prepare("INSERT INTO users (name, email, password_hash, role) VALUES ('TEST Marketing', ?, 'x', 'MARKETING')").run(email);
  const mkt = db.prepare('SELECT * FROM users WHERE email=?').get(email);
  const fake = fakeStorage(opts);
  const store = MSS.client({ url: BASE, key: KEY, fetchImpl: fake.fetchImpl });
  return { db, mkt, fake, store };
}
async function upload(db, user, title, buf, store) {
  const u = MS.startUpload(db, user, { title, mime: 'video/mp4', size: buf.length }, store);
  for (let n = 0; n < u.parts; n += 1) await MS.addPart(db, user, u.id, n, { data: buf.subarray(n * u.part_size, (n + 1) * u.part_size).toString('base64') }, store);
  return db.prepare('SELECT * FROM ms_media WHERE id=?').get(u.id);
}

test('file storage: the server needs both settings, and a proper address', () => {
  assert.equal(MSS.configured({}), false);
  assert.equal(MSS.configured({ MS_STORAGE_URL: BASE }), false);
  assert.equal(MSS.configured({ MS_STORAGE_URL: BASE, MS_STORAGE_KEY: KEY }), true);
  assert.equal(MSS.fromEnv({}), null);
  assert.throws(() => MSS.client({ url: 'http://example.com', key: KEY }), /supabase\.co address/);
  assert.throws(() => MSS.client({ url: BASE, key: '' }), /MS_STORAGE_KEY/);
  assert.throws(() => MSS.client({ url: BASE, key: KEY, bucket: 'Bad Name' }), /MS_STORAGE_BUCKET/);
  assert.equal(MSS.fromEnv({ MS_STORAGE_URL: BASE, MS_STORAGE_KEY: KEY }).bucket, 'menu-screens');
});

test('file storage: the bucket is made private on first use; files are kept, read, signed and deleted', async () => {
  const { fake, store } = setup();
  await store.put('media/abc/0', Buffer.from('hello'));
  assert.equal(fake.bucket, 'menu-screens');
  assert.equal(fake.public, false, 'nobody reads the bucket without a signed link');
  assert.deepEqual(fake.calls.map((c) => `${c.method} ${c.path}`), ['POST /object/menu-screens/media/abc/0', 'POST /bucket', 'POST /object/menu-screens/media/abc/0']);
  assert.equal((await store.get('media/abc/0')).toString(), 'hello');
  assert.equal(await store.get('media/abc/9'), null);
  const links = await store.sign(['media/abc/0', 'media/abc/9'], 3600);
  assert.deepEqual(links, { 'media/abc/0': `${BASE}/storage/v1/object/sign/menu-screens/media/abc/0?token=t3600` }, 'a missing file has no link');
  await store.remove(['media/abc/0', 'media/abc/9']);
  assert.equal(fake.objects.size, 0);
  await assert.rejects(store.put('../x', Buffer.from('a')), /Invalid file name/);
});

test('file storage: a refused key or a dead line is told plainly, and the key is never in the message', async () => {
  const { fake, store } = setup({ bucket: 'menu-screens' });
  fake.refuse = true;
  await assert.rejects(store.put('media/a/0', Buffer.from('x')), (e) => e.status === 503 && /MS_STORAGE_KEY/.test(e.message) && !e.message.includes(KEY));
  fake.refuse = false; fake.down = true;
  await assert.rejects(store.get('media/a/0'), (e) => e.status === 502 && /did not answer/.test(e.message) && !e.message.includes(KEY));
});

test('menu screens: with a file storage the parts of a video go there, not into the database', async () => {
  const { db, mkt, fake, store } = setup();
  const vid = mp4(MS.PART + 5000);
  const m = await upload(db, mkt, 'TEST stored video', vid, store);
  assert.equal(m.status, 'READY');
  assert.equal(m.store, 'STORAGE');
  assert.deepEqual([...fake.objects.keys()].sort(), [`media/${m.file_key}/0`, `media/${m.file_key}/1`]);
  assert.equal(readFile(db, `ms-${m.file_key}-0`), null, 'nothing is kept with the other uploads');
  assert.deepEqual(JSON.parse(m.sums), [sha(vid.subarray(0, MS.PART)), sha(vid.subarray(MS.PART))], 'each part has its SHA-256');
  assert.equal((await MS.listMedia(db, mkt, store)).kept_in, 'STORAGE');
  // marketing (and the web page player) still read a part through the ERP
  const back = Buffer.concat([(await MS.getPart(db, mkt, m.file_key, 0, store)).data, (await MS.getPart(db, mkt, m.file_key, 1, store)).data]);
  assert.ok(back.equals(vid));
  // a part sent twice is not counted twice
  assert.equal((await MS.addPart(db, mkt, m.id, 1, { data: vid.subarray(MS.PART).toString('base64') }, store)).parts_done, 2);
  // a screen's feed says the checksums
  const pl = MS.savePlaylist(db, mkt, null, { name: 'TEST stored', items: [{ media_id: m.id, seconds: 10 }] });
  const branch = db.prepare('SELECT id FROM branches WHERE active=1 ORDER BY id LIMIT 1').get();
  const sc = MS.addScreens(db, mkt, { branch_ids: [branch.id], slots: [1], playlist_id: pl.id }).made[0];
  assert.deepEqual(MS.feed(db, mkt, { screen_id: sc.id }).media[m.id].sums, JSON.parse(m.sums));
});

test('menu screens: a part that the storage did not take is not counted, and can be sent again', async () => {
  const { db, mkt, fake, store } = setup({ bucket: 'menu-screens' });
  const vid = mp4(5000);
  const u = MS.startUpload(db, mkt, { title: 'TEST retry', mime: 'video/mp4', size: vid.length }, store);
  fake.down = true;
  await assert.rejects(MS.addPart(db, mkt, u.id, 0, { data: vid.toString('base64') }, store), /did not answer/);
  assert.equal(db.prepare('SELECT parts_done FROM ms_media WHERE id=?').get(u.id).parts_done, 0);
  fake.down = false;
  assert.equal((await MS.addPart(db, mkt, u.id, 0, { data: vid.toString('base64') }, store)).status, 'READY');
});

test('menu screens: removing a stored file deletes its parts; if the storage is away nothing changes', async () => {
  const { db, mkt, fake, store } = setup();
  const m = await upload(db, mkt, 'TEST to remove', mp4(MS.PART + 10), store);
  fake.down = true;
  await assert.rejects(MS.removeMedia(db, mkt, m.id, store), /did not answer/);
  assert.equal(db.prepare('SELECT status FROM ms_media WHERE id=?').get(m.id).status, 'READY');
  assert.equal(fake.objects.size, 2);
  fake.down = false;
  await MS.removeMedia(db, mkt, m.id, store);
  assert.equal(fake.objects.size, 0);
  assert.equal(db.prepare('SELECT status FROM ms_media WHERE id=?').get(m.id).status, 'REMOVED');
  await assert.rejects(MS.getPart(db, mkt, m.file_key, 0, store), /Not found/);
});

test('menu screens: an upload left half-way in the storage is cleared after a day', async () => {
  const { db, mkt, fake, store } = setup();
  const vid = mp4(MS.PART + 10);
  const u = MS.startUpload(db, mkt, { title: 'TEST stale', mime: 'video/mp4', size: vid.length }, store);
  await MS.addPart(db, mkt, u.id, 0, { data: vid.subarray(0, MS.PART).toString('base64') }, store);
  assert.equal(fake.objects.size, 1);
  db.prepare('UPDATE ms_media SET created_at=? WHERE id=?').run(new Date(Date.now() - 2 * 86400e3).toISOString(), u.id);
  await MS.listMedia(db, mkt, store);
  assert.equal(fake.objects.size, 0);
  assert.equal(db.prepare('SELECT status FROM ms_media WHERE id=?').get(u.id).status, 'REMOVED');
});

test('menu screens: files from before the storage stay readable, and a stored file needs the storage', async () => {
  const { db, mkt, store } = setup();
  const vid = mp4(4000);
  const old = await upload(db, mkt, 'TEST old file', vid, null);      // no storage yet
  assert.equal(old.store, 'FILES');
  assert.equal((await MS.listMedia(db, mkt, null)).kept_in, 'FILES');
  const f = await MS.getPart(db, mkt, old.file_key, 0, store);        // the storage came later: the old file is still read
  assert.ok((f.data || require('node:fs').readFileSync(f.file)).equals(vid));
  const kept = await upload(db, mkt, 'TEST new file', vid, store);
  await assert.rejects(MS.getPart(db, mkt, kept.file_key, 0, null), (e) => e.status === 503 && /not set up/.test(e.message));
  await MS.removeMedia(db, mkt, old.id, store);
  assert.equal(db.prepare('SELECT status FROM ms_media WHERE id=?').get(old.id).status, 'REMOVED');
});

test('menu screens: a file that is being removed cannot be put into a playlist meanwhile', async () => {
  const { db, mkt, store } = setup();
  const m = await upload(db, mkt, 'TEST going away', mp4(4096), store);
  // the storage answers slowly: the delete has asked it and is still waiting
  let go; const wait = new Promise((r) => { go = r; });
  const slow = { ...store, remove: async (names) => { await wait; return store.remove(names); } };
  const removing = MS.removeMedia(db, mkt, m.id, slow);
  assert.throws(() => MS.savePlaylist(db, mkt, null, { name: `Late list ${Date.now()}`, items: [{ media_id: m.id, seconds: 10 }] }), /not ready or was removed/);
  go();
  await removing;
  assert.equal(db.prepare('SELECT status FROM ms_media WHERE id=?').get(m.id).status, 'REMOVED');
  assert.equal(db.prepare('SELECT COUNT(*) n FROM ms_playlist_items WHERE media_id=?').get(m.id).n, 0);
});
