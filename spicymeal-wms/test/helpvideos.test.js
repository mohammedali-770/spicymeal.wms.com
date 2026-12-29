'use strict';
// Teaching videos in the Help panel: the administrator uploads them, the head office sees them, nobody else does. All TEST data.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { openDb } = require('../src/db');
const { createServer } = require('../src/server');
const HV = require('../src/helpvideos');

// an MP4 starts with its size and 'ftyp'; this one is only a header plus padding
const MP4 = (size = 2000) => { const b = Buffer.alloc(size, 3); b.writeUInt32BE(24, 0); b.write('ftypisom', 4, 'latin1'); return b; };
const dataUrl = (buf, mime = 'video/mp4') => `data:${mime};base64,${buf.toString('base64')}`;
const bytes = (f) => (f.data ? Buffer.from(f.data) : fs.readFileSync(f.file));

function setup() {
  const { db } = openDb(':memory:');
  if (!db.isPostgres) db.uploadsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'wms-hv-'));
  const add = (role, name) => { db.prepare("INSERT INTO users (name, email, password_hash, role, must_change_password) VALUES (?,?,'x',?,0)").run(name, `hv.${name}`.toLowerCase().replace(/ /g, '.'), role); return db.prepare('SELECT * FROM users WHERE name=?').get(name); };
  const u = (email) => db.prepare('SELECT * FROM users WHERE email=?').get(email);
  return { db, admin: u('admin'), cfo: u('cfo'), acc: u('accounts'), wh: u('warehouse'), br: db.prepare("SELECT * FROM users WHERE role='BRANCH' ORDER BY id").get(),
    hr: add('HR_MANAGER', 'TEST hr'), gm: add('GENERAL_MANAGER', 'TEST gm'), drv: db.prepare("SELECT * FROM users WHERE role='DRIVER' ORDER BY id").get() };
}

test('video key: the same name on the server and in the browser for every guide', () => {
  assert.equal(HV.videoKey('po/:id', 'ADMIN'), 'po-id--ADMIN');
  assert.equal(HV.videoKey('po/:id', ['ADMIN']), 'po-id--ADMIN');
  assert.equal(HV.videoKey('inbox', '*'), 'inbox--all');
  assert.equal(HV.videoKey('inbox', ['*']), 'inbox--all');
  assert.equal(HV.videoKey('staff/schedules/:id/print', 'ADMIN HR_MANAGER'), 'staff-schedules-id-print--ADMIN-HR_MANAGER');
  assert.equal(HV.videoKey('gl-entry/:id', 'ACCOUNTANT CFO ADMIN'), 'gl-entry-id--ACCOUNTANT-CFO-ADMIN');
  // help.js carries the same function: keep the two in step
  const js = fs.readFileSync(path.join(__dirname, '..', 'public', 'help.js'), 'utf8');
  const fn = /function helpVideoKey\(pattern, roles\) \{([\s\S]*?)\n\}/.exec(js);
  assert.ok(fn, 'help.js has helpVideoKey');
  const browser = new Function('pattern', 'roles', fn[1]);
  for (const [p, r] of [['po/:id', ['ADMIN']], ['inbox', ['*']], ['staff/schedules/:id/print', ['ADMIN', 'HR_MANAGER']], ['hr/people/:id', ['HR_MANAGER']], ['company-sales/:id/quote', ['MARKETING', 'FACTORY', 'WAREHOUSE_MANAGER', 'CFO', 'ADMIN']]]) {
    assert.equal(browser(p, r), HV.videoKey(p, r), p);
  }
  // every guide of a head-office role has a key that the server accepts
  const seen = new Set();
  global.H = (p, r) => seen.add(HV.videoKey(p, r));
  for (const role of HV.HQ_ROLES) { const f = path.join(__dirname, '..', 'public', 'help', role + '.js'); if (fs.existsSync(f)) { delete require.cache[f]; require(f); } }
  delete global.H;
  assert.ok(seen.size > 200, `${seen.size} guides`);
  for (const k of seen) assert.match(k, /^[A-Za-z0-9_][A-Za-z0-9_-]{0,159}$/, k);
});

test('upload: only a video, under 3 MB, with a safe name; a second upload replaces the first and frees the old file', () => {
  const c = setup();
  assert.throws(() => HV.upload(c.db, c.admin, { key: 'po/:id', data: dataUrl(MP4()) }), /not valid/);
  assert.throws(() => HV.upload(c.db, c.admin, { key: 'po-id--ADMIN', data: '' }), /Choose a video/);
  assert.throws(() => HV.upload(c.db, c.admin, { key: 'po-id--ADMIN', data: dataUrl(Buffer.from('%PDF-1.4 not a video'), 'application/pdf') }), /must be a video/);
  assert.throws(() => HV.upload(c.db, c.admin, { key: 'po-id--ADMIN', data: dataUrl(MP4(HV.MAX_VIDEO + 1)) }), (e) => e.status === 413);
  const first = HV.upload(c.db, c.admin, { key: 'po-id--ADMIN', title: 'TEST أمر الشراء', seconds: '41.6', data: dataUrl(MP4(2000)) });
  assert.deepEqual(first, { key: 'po-id--ADMIN', size: 2000, replaced: false });
  const row = c.db.prepare('SELECT * FROM help_videos WHERE key=?').get('po-id--ADMIN');
  assert.equal(row.title, 'TEST أمر الشراء'); assert.equal(row.seconds, 42); assert.equal(row.mime, 'video/mp4');
  const oldName = row.file_name;
  const second = HV.upload(c.db, c.admin, { key: 'po-id--ADMIN', title: 'TEST v2', data: dataUrl(MP4(3000)) });
  assert.equal(second.replaced, true);
  assert.equal(c.db.prepare('SELECT COUNT(*) n FROM help_videos').get().n, 1, 'one row per guide');
  const f = HV.file(c.db, c.cfo, 'po-id--ADMIN');
  assert.equal(bytes(f).length, 3000, 'the new file is served');
  assert.equal(f.range, true, 'served in pieces for the player');
  const gone = c.db.isPostgres ? !c.db.prepare('SELECT 1 FROM file_store WHERE name=?').get(oldName) : !fs.existsSync(path.join(c.db.uploadsDir, oldName));
  assert.ok(gone, 'the replaced file is removed from the store');
  // a WebM is accepted too
  HV.upload(c.db, c.admin, { key: 'inbox--all', data: dataUrl(Buffer.concat([Buffer.from([0x1a, 0x45, 0xdf, 0xa3]), Buffer.alloc(100)]), 'video/webm') });
  assert.equal(c.db.prepare('SELECT mime FROM help_videos WHERE key=?').get('inbox--all').mime, 'video/webm');
  const a = HV.adminList(c.db);
  assert.equal(a.videos.length, 2); assert.equal(a.total_size, 3104); assert.deepEqual(a.roles, HV.HQ_ROLES);
  assert.ok(c.db.prepare("SELECT 1 FROM audit_log WHERE action='HELP_VIDEO_UPLOAD'").get(), 'recorded');
});

test('who sees the videos: the head office, including HR and the General Manager; not a branch, the warehouse or a driver', () => {
  const c = setup();
  HV.upload(c.db, c.admin, { key: 'inbox--all', title: 'TEST', seconds: 30, data: dataUrl(MP4()) });
  for (const who of [c.admin, c.cfo, c.acc, c.hr, c.gm]) {
    const l = HV.list(c.db, who);
    assert.equal(l.hq, true, who.role); assert.equal(l.videos['inbox--all'].seconds, 30, who.role);
    assert.equal(bytes(HV.file(c.db, who, 'inbox--all')).length, 2000, who.role);
  }
  for (const who of [c.br, c.wh, c.drv]) {
    assert.deepEqual(HV.list(c.db, who), { videos: {}, hq: false }, who.role);
    assert.throws(() => HV.file(c.db, who, 'inbox--all'), (e) => e.status === 403, who.role);
  }
  assert.throws(() => HV.file(c.db, c.cfo, 'nothing-here--ADMIN'), (e) => e.status === 404);
  assert.throws(() => HV.file(c.db, c.cfo, '../../etc/passwd'), (e) => e.status === 404);
  HV.remove(c.db, c.admin, 'inbox--all');
  assert.deepEqual(HV.list(c.db, c.cfo).videos, {});
  assert.throws(() => HV.remove(c.db, c.admin, 'inbox--all'), (e) => e.status === 404);
});

test('over HTTP: the administrator uploads, an accountant plays it in pieces, a branch is refused, the General Manager may only look', async () => {
  const { server, db } = createServer({ dbFile: ':memory:' });
  if (!db.isPostgres) db.uploadsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'wms-hv-http-'));
  db.prepare("INSERT INTO users (name, email, password_hash, role, must_change_password) VALUES ('TEST gm','hv.gm',?, 'GENERAL_MANAGER',0)").run(db.prepare("SELECT password_hash FROM users WHERE email='admin'").get().password_hash);
  await new Promise((r) => server.listen(0, r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const signIn = async (email) => {
    const res = await fetch(`${base}/api/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: '1234' }) });
    assert.equal(res.status, 200, email);
    const cookie = res.headers.get('set-cookie').split(';')[0];
    return (method, p, body, headers = {}) => fetch(base + p, { method, headers: { 'Content-Type': 'application/json', Cookie: cookie, Origin: base, ...headers }, body: body ? JSON.stringify(body) : undefined });
  };
  try {
    const admin = await signIn('admin'), acc = await signIn('accounts'), branch = await signIn('jish'), gm = await signIn('hv.gm');
    const clip = MP4(5000);
    assert.equal((await acc('POST', '/api/help/videos', { key: 'po-id--ADMIN', data: dataUrl(clip) })).status, 403, 'only the administrator uploads');
    const up = await admin('POST', '/api/help/videos', { key: 'po-id--ADMIN', title: 'TEST', seconds: 40, data: dataUrl(clip) });
    assert.equal(up.status, 200);
    const list = await (await acc('GET', '/api/help/videos')).json();
    assert.equal(list.videos['po-id--ADMIN'].seconds, 40);
    assert.equal((await branch('GET', '/api/help/videos')).status, 403, 'a branch has no videos');
    assert.equal((await branch('GET', '/api/help/videos/po-id--ADMIN/file')).status, 403);
    const whole = await acc('GET', '/api/help/videos/po-id--ADMIN/file');
    assert.equal(whole.status, 200);
    assert.equal(whole.headers.get('content-type'), 'video/mp4');
    assert.equal(whole.headers.get('accept-ranges'), 'bytes');
    assert.ok(Buffer.from(await whole.arrayBuffer()).equals(clip));
    const part = await acc('GET', '/api/help/videos/po-id--ADMIN/file', null, { Range: 'bytes=100-199' });
    assert.equal(part.status, 206);
    assert.equal(part.headers.get('content-range'), 'bytes 100-199/5000');
    assert.equal(part.headers.get('content-length'), '100');
    assert.ok(Buffer.from(await part.arrayBuffer()).equals(clip.subarray(100, 200)));
    const tail = await acc('GET', '/api/help/videos/po-id--ADMIN/file', null, { Range: 'bytes=4900-' });
    assert.equal(tail.status, 206); assert.equal(tail.headers.get('content-range'), 'bytes 4900-4999/5000');
    assert.equal((await acc('GET', '/api/help/videos/po-id--ADMIN/file', null, { Range: 'bytes=9000-' })).status, 416);
    assert.equal((await fetch(`${base}/api/help/videos/po-id--ADMIN/file`)).status, 401, 'not without signing in');
    // the General Manager watches and reads the administrator's list, but cannot upload or remove
    assert.equal((await gm('GET', '/api/help/videos/po-id--ADMIN/file')).status, 200);
    assert.equal((await gm('GET', '/api/help/videos/admin')).status, 200);
    assert.equal((await gm('DELETE', '/api/help/videos/po-id--ADMIN')).status, 403);
    assert.equal((await gm('POST', '/api/help/videos', { key: 'x', data: dataUrl(clip) })).status, 403);
    assert.equal((await admin('DELETE', '/api/help/videos/po-id--ADMIN')).status, 200);
    assert.equal((await acc('GET', '/api/help/videos/po-id--ADMIN/file')).status, 404);
  } finally { server.close(); }
});
