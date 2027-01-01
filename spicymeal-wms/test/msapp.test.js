'use strict';
// The app of the branch TVs (src/msapp.js): the administrator uploads a version, every linked TV hears of it with its
// next report and gets links to download it, and Menu Screens says which TV has it. Also the reader of install files
// the browser uses (public/apkinfo.js).
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const zlib = require('node:zlib');
const { openDb } = require('../src/db');
const { hashToken } = require('../src/crypto');
const MS = require('../src/menuscreens');
const MSA = require('../src/msapp');
const TV = require('../src/mstv');
const MSS = require('../src/msstore');
const { fakeStorage, BASE, KEY } = require('./msfake');

function setup() {
  const { db } = openDb(':memory:');
  db.prepare('DELETE FROM ms_apps').run();
  const tag = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, user = {};
  for (const role of ['MARKETING', 'ADMIN', 'CFO']) {
    db.prepare("INSERT INTO users (name, email, password_hash, role) VALUES ('TEST', ?, 'x', ?)").run(`${role}-${tag}`, role);
    user[role] = db.prepare('SELECT * FROM users WHERE email=?').get(`${role}-${tag}`);
  }
  const branch = db.prepare('SELECT id FROM branches WHERE active=1 ORDER BY id LIMIT 1').get();
  const used = new Set(db.prepare('SELECT slot FROM ms_screens WHERE branch_id=?').all(branch.id).map((r) => r.slot));
  const slot = [1, 2, 3, 4, 5, 6, 7, 8, 9].find((n) => !used.has(n));
  const screen = MS.addScreens(db, user.MARKETING, { branch_ids: [branch.id], slots: [slot] }).made[0];
  const fake = fakeStorage(), store = MSS.client({ url: BASE, key: KEY, fetchImpl: fake.fetchImpl });
  return { db, user, screen, fake, store };
}
const apk = (size, fill = 7) => { const b = Buffer.alloc(size, fill); b.writeUInt32LE(0x04034b50, 0); return b; };
const says = (code, version = '1.0.0') => ({ package: MSA.PACKAGE, version, code, updates: true });
async function upload(db, user, buf, code, store) {
  const u = await MSA.start(db, user, { ...says(code), size: buf.length }, store);
  for (let n = 0; n < u.parts; n += 1) await MSA.part(db, user, u.id, n, { data: buf.subarray(n * u.part_size, (n + 1) * u.part_size).toString('base64') }, store);
  return u;
}
async function linked(db, user, screen, store) {
  const s = TV.pairStart(db, { model: 'TCL', os: 'Android 12', app_version: '1.0.0' }, `net-${Math.random()}`);
  await TV.linkTv(db, user, screen.id, { code: s.code }, store);
  return hashToken(TV.pairCheck(db, hashToken(s.key)).token);
}
const refused = (fn, status, re) => assert.rejects(fn, (e) => e.status === status && (!re || re.test(e.message)));

test('TV app: only the administrator uploads a version; marketing looks; nobody else', async () => {
  const { db, user, store } = setup();
  const body = { ...says(5), size: 100 };
  await refused(() => MSA.start(db, user.MARKETING, body, store), 403);
  await refused(() => MSA.start(db, user.CFO, body, store), 403);
  assert.throws(() => MSA.overview(db, user.CFO, store), (e) => e.status === 403);
  assert.equal(MSA.overview(db, user.MARKETING, store).may_change, false);
  assert.equal(MSA.overview(db, user.ADMIN, store).may_change, true);
  await refused(() => MSA.start(db, user.ADMIN, body, null), 503, /file storage/);
  await refused(() => MSA.start(db, user.ADMIN, { ...body, package: 'com.other' }, store), 400, /not the First Taste/);
  await refused(() => MSA.start(db, user.ADMIN, { ...body, code: 0 }, store), 400);
  await refused(() => MSA.start(db, user.ADMIN, { ...body, version: '<b>' }, store), 400);
  await refused(() => MSA.start(db, user.ADMIN, { ...body, updates: false }, store), 400, /cannot update itself/);
  await refused(() => MSA.start(db, user.ADMIN, { ...body, size: 500 * 1048576 }, store), 413);
});

test('TV app: a version is out only when the whole file is there, and an older one is never put over it', async () => {
  const { db, user, fake, store } = setup();
  const buf = apk(MSA.PART + 1000), send = (id, n, b) => MSA.part(db, user.ADMIN, id, n, { data: b.toString('base64') }, store);
  const u = await MSA.start(db, user.ADMIN, { ...says(5), size: buf.length }, store);
  assert.equal(u.parts, 2);
  await refused(() => send(u.id, 0, Buffer.alloc(MSA.PART, 1)), 400, /not an Android/);
  await refused(() => send(u.id, 1, buf.subarray(MSA.PART)), 409);
  await send(u.id, 0, buf.subarray(0, MSA.PART));
  assert.equal(MSA.heard(db), null, 'half a file is not told to the TVs');
  await refused(() => send(u.id, 1, buf.subarray(MSA.PART, MSA.PART + 10)), 400, /whole/);
  assert.equal((await send(u.id, 0, buf.subarray(0, MSA.PART))).parts_done, 1, 'a part sent twice counts once');
  assert.equal((await send(u.id, 1, buf.subarray(MSA.PART))).status, 'READY');
  assert.deepEqual({ ...MSA.heard(db) }, { code: 5, version: '1.0.0' });
  await refused(() => MSA.start(db, user.ADMIN, { ...says(5), size: 100 }, store), 409, /as new as/);
  await refused(() => MSA.start(db, user.ADMIN, { ...says(4), size: 100 }, store), 409, /as new as/);
  // the next version takes its place, and the old file goes
  await upload(db, user.ADMIN, apk(500), 6, store);
  assert.equal(MSA.heard(db).code, 6);
  assert.equal([...fake.objects.keys()].filter((k) => k.startsWith('app/')).length, 1);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM ms_apps WHERE status='REMOVED'").get().n, 1);
});

test('TV app: two uploads at once cannot leave the older one as the newest', async () => {
  const { db, user, store } = setup();
  const b = apk(200), one = await MSA.start(db, user.ADMIN, { ...says(5), size: 200 }, store);
  await upload(db, user.ADMIN, b, 6, store);
  await refused(() => MSA.part(db, user.ADMIN, one.id, 0, { data: b.toString('base64') }, store), 409, /as new as/);
  assert.equal(MSA.heard(db).code, 6);
});

test('TV app: a linked TV hears of the version, downloads it, and says how it updates', async () => {
  const { db, user, screen, fake, store } = setup();
  const tv = await linked(db, user.MARKETING, screen, store);
  assert.equal((await TV.beat(db, tv, {}, store)).app, null);
  assert.deepEqual(await TV.appFor(db, tv, store), { app: null });
  const buf = apk(MSA.PART + 9);
  await upload(db, user.ADMIN, buf, 5, store);
  const state = () => MSA.overview(db, user.MARKETING, store).tvs.find((t) => t.screen_id === screen.id).state;
  const beat = (app_version, app) => TV.beat(db, tv, { app_version, ...(app ? { app } : {}) }, store);
  assert.deepEqual((await beat('1.0.0')).app, { code: 5, version: '1.0.0' });
  assert.equal(state(), 'OLD', 'an app from before it could update itself');
  await beat('1.0.0 (4)', 'AUTO'); assert.equal(state(), 'AUTO');
  await beat('1.0.0 (4)', 'HAND'); assert.equal(state(), 'HAND');
  await beat('1.0.0 (4)', 'nonsense'); assert.equal(state(), 'HAND');
  await beat('1.0.0 (4)', 'FAILED'); assert.equal(state(), 'FAILED');
  await beat('1.0.0 (5)', 'AUTO'); assert.equal(state(), 'NEWEST');
  await beat('1.0.0 (3)', 'PLAY'); assert.equal(state(), 'PLAY');
  const s = MS.screenList(db).find((x) => x.id === screen.id);
  assert.equal(s.tv.app_state, 'PLAY');

  const got = await TV.appFor(db, tv, store);
  assert.equal(got.app.code, 5); assert.equal(got.urls.length, 2); assert.equal(got.app.size, buf.length);
  assert.equal(got.app.parts, Math.ceil(got.app.size / got.app.part_size));
  const kept = [...fake.objects.entries()].filter(([k]) => k.startsWith(`app/${got.app.key}/`)).map(([, v]) => v);
  assert.deepEqual(kept.map((b) => crypto.createHash('sha256').update(b).digest('hex')), got.app.sums);
  await assert.rejects(TV.appFor.bind(null, db, tv, MSS.client({ url: BASE, key: KEY, fetchImpl: fakeStorage({ bucket: 'x' }).fetchImpl })));
  assert.throws(() => TV.appFor(db, hashToken('0'.repeat(64)), store), (e) => e.status === 401 || e.status === 404);
});

test('TV app: a version taken back is not offered any more', async () => {
  const { db, user, fake, store } = setup();
  await upload(db, user.ADMIN, apk(100), 5, store);
  const { app } = MSA.overview(db, user.ADMIN, store);
  assert.equal(app.code, 5);
  await refused(() => MSA.withdraw(db, user.MARKETING, app.id, store), 403);
  await MSA.withdraw(db, user.ADMIN, app.id, store);
  assert.equal(MSA.heard(db), null);
  assert.equal([...fake.objects.keys()].filter((k) => k.startsWith('app/')).length, 0);
  await refused(() => MSA.withdraw(db, user.ADMIN, app.id, store), 404);
  await upload(db, user.ADMIN, apk(100), 5, store); // the same number may come again after that
  assert.equal(MSA.heard(db).code, 5);
});

test('TV app: a file the storage could not delete is deleted with the next upload', async () => {
  const { db, user, fake, store } = setup();
  await upload(db, user.ADMIN, apk(100), 5, store);
  fake.down = true;
  await MSA.withdraw(db, user.ADMIN, MSA.newest(db).id, store);
  fake.down = false;
  assert.equal([...fake.objects.keys()].filter((k) => k.startsWith('app/')).length, 1);
  await upload(db, user.ADMIN, apk(100), 6, store);
  assert.equal([...fake.objects.keys()].filter((k) => k.startsWith('app/')).length, 1);
});

// ── the reader of install files ──
function binaryXml({ pkg, code, name, perms, utf8 }) {
  const words = ['versionCode', 'versionName', 'name', 'manifest', 'package', 'uses-permission', pkg, name, ...perms];
  const u16 = (n) => { const b = Buffer.alloc(2); b.writeUInt16LE(n); return b; }, u32 = (n) => { const b = Buffer.alloc(4); b.writeUInt32LE(n >>> 0); return b; };
  const at = [], data = [];
  let len = 0;
  for (const w of words) {
    const t = Buffer.from(w, utf8 ? 'utf8' : 'utf16le');
    const b = utf8 ? Buffer.concat([Buffer.from([w.length, t.length]), t, Buffer.from([0])]) : Buffer.concat([u16(w.length), t, u16(0)]);
    at.push(u32(len)); data.push(b); len += b.length;
  }
  while (len % 4) { data.push(Buffer.from([0])); len += 1; }
  const pool = Buffer.concat([u16(1), u16(28), u32(28 + words.length * 4 + len), u32(words.length), u32(0), u32(utf8 ? 0x100 : 0), u32(28 + words.length * 4), u32(0), ...at, ...data]);
  const ids = [0x0101021b, 0x0101021c, 0x01010003], map = Buffer.concat([u16(0x180), u16(8), u32(8 + ids.length * 4), ...ids.map(u32)]);
  const attr = (n, kind, v) => Buffer.concat([u32(0xffffffff), u32(n), u32(kind === 3 ? v : 0xffffffff), u16(8), Buffer.from([0, kind]), u32(v)]);
  const tag = (n, attrs) => Buffer.concat([u16(0x102), u16(16), u32(36 + attrs.length * 20), u32(1), u32(0xffffffff), u32(0xffffffff), u32(n), u16(20), u16(20), u16(attrs.length), u16(0), u16(0), u16(0), ...attrs]);
  const body = Buffer.concat([pool, map, tag(3, [attr(0, 0x10, code), attr(1, 3, 7), attr(4, 3, 6)]), ...perms.map((_, i) => tag(5, [attr(2, 3, 8 + i)]))]);
  return Buffer.concat([u16(3), u16(8), u32(8 + body.length), body]);
}
function zip(files) {
  const out = [], dir = [];
  let at = 0;
  for (const [name, buf, packed] of files) {
    const data = packed ? zlib.deflateRawSync(buf) : buf, n = Buffer.from(name), head = Buffer.alloc(30), d = Buffer.alloc(46);
    head.writeUInt32LE(0x04034b50, 0); head.writeUInt16LE(packed ? 8 : 0, 8); head.writeUInt32LE(data.length, 18); head.writeUInt32LE(buf.length, 22); head.writeUInt16LE(n.length, 26);
    d.writeUInt32LE(0x02014b50, 0); d.writeUInt16LE(packed ? 8 : 0, 10); d.writeUInt32LE(data.length, 20); d.writeUInt32LE(buf.length, 24); d.writeUInt16LE(n.length, 28); d.writeUInt32LE(at, 42);
    out.push(head, n, data); dir.push(d, n); at += 30 + n.length + data.length;
  }
  const end = Buffer.alloc(22), size = dir.reduce((a, b) => a + b.length, 0);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 10); end.writeUInt32LE(size, 12); end.writeUInt32LE(at, 16);
  return Buffer.concat([...out, ...dir, end]);
}
const ApkInfo = vm.runInNewContext(`${fs.readFileSync(path.join(__dirname, '../public/apkinfo.js'), 'utf8')};ApkInfo`, { TextDecoder, Response, DecompressionStream, Uint8Array, DataView, Error, RangeError });

test('TV app: the browser reads the package, version and build number out of an install file', async () => {
  const more = ['android.permission.INTERNET', 'android.permission.REQUEST_INSTALL_PACKAGES'];
  for (const utf8 of [true, false]) {
    for (const packed of [true, false]) {
      const xml = binaryXml({ pkg: MSA.PACKAGE, code: 12, name: '1.2.0', perms: more, utf8 });
      const file = new Blob([zip([['classes.dex', Buffer.alloc(5000, 3), true], ['AndroidManifest.xml', xml, packed]])]);
      assert.deepEqual({ ...await ApkInfo.read(file) }, { package: MSA.PACKAGE, version: '1.2.0', code: 12, updates: true });
    }
  }
  const play = binaryXml({ pkg: MSA.PACKAGE, code: 3, name: '1.0.0', perms: [more[0]], utf8: true });
  assert.equal((await ApkInfo.read(new Blob([zip([['AndroidManifest.xml', play, true]])]))).updates, false);
  await assert.rejects(ApkInfo.read(new Blob([zip([['word/document.xml', Buffer.from('x'), false]])])), /not an Android/);
  await assert.rejects(ApkInfo.read(new Blob([Buffer.from('hello')])), /not an Android/);
  await assert.rejects(ApkInfo.read(new Blob([zip([['AndroidManifest.xml', Buffer.from('<manifest/>'), false]])])), /not an Android/);
});
