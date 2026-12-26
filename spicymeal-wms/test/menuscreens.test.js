'use strict';
// Menu screens: screen logins made by marketing, pictures and videos sent in parts, playlists, time slots,
// what a screen plays when, and that a screen login reaches nothing else.
const test = require('node:test');
const assert = require('node:assert/strict');
const { createServer } = require('../src/server');
const { openDb } = require('../src/db');
const { hashPassword } = require('../src/crypto');
const MS = require('../src/menuscreens');

const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(200, 7)]);
const mp4 = (size) => { const b = Buffer.alloc(size, 1); b.write('ftyp', 4, 'latin1'); return b; };

function setup() {
  const { db } = openDb(':memory:');
  if (!db.isPostgres) db.uploadsDir = require('node:fs').mkdtempSync(require('node:path').join(require('node:os').tmpdir(), 'ms-test-'));
  const email = `mkt-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  db.prepare("INSERT INTO users (name, email, password_hash, role) VALUES ('TEST Marketing', ?, 'x', 'MARKETING')").run(email);
  const mkt = db.prepare('SELECT * FROM users WHERE email=?').get(email);
  const cfo = db.prepare("SELECT * FROM users WHERE role='CFO'").get();
  const branches = db.prepare('SELECT id, branch_name FROM branches WHERE active=1 ORDER BY id LIMIT 2').all();
  return { db, mkt, cfo, branches };
}
async function upload(db, user, title, mime, buf) {
  const u = MS.startUpload(db, user, { title, mime, size: buf.length });
  let r;
  for (let n = 0; n < u.parts; n += 1) r = await MS.addPart(db, user, u.id, n, { data: buf.subarray(n * u.part_size, (n + 1) * u.part_size).toString('base64') });
  assert.equal(r.status, 'READY');
  return u.id;
}

test('menu screens: only the administrator and marketing manage them', () => {
  const { db, cfo, branches } = setup();
  assert.throws(() => MS.overview(db, cfo), /administrator or marketing/);
  assert.throws(() => MS.addScreens(db, cfo, { branch_ids: [branches[0].id] }), /administrator or marketing/);
});

test('menu screens: two screen logins per branch, made once, with their own passwords', () => {
  const { db, mkt, branches } = setup();
  const r = MS.addScreens(db, mkt, { branch_ids: branches.map((b) => b.id), slots: [1, 2] });
  assert.equal(r.made.length, 4);
  for (const m of r.made) {
    assert.match(m.username, /^screen-[a-z0-9-]+-[12]$/);
    assert.match(m.password, /^.{4}-.{4}$/);
    const u = db.prepare('SELECT * FROM users WHERE email=?').get(m.username);
    assert.equal(u.role, 'SCREEN');
    assert.equal(u.must_change_password, 0);
  }
  assert.equal(MS.addScreens(db, mkt, { branch_ids: [branches[0].id], slots: [1, 2] }).made.length, 0, 'not made twice');
  const o = MS.overview(db, mkt);
  assert.equal(o.totals.screens, 4);
  assert.equal(o.totals.empty, 4);
});

test('menu screens: a video is sent in parts, checked, and played back part by part', async () => {
  const { db, mkt } = setup();
  assert.throws(() => MS.startUpload(db, mkt, { title: 'x', mime: 'application/pdf', size: 10 }), /JPEG, PNG or WebP/);
  assert.throws(() => MS.startUpload(db, mkt, { title: 'x', mime: 'video/mp4', size: 61 * 1024 * 1024 }), /at most 60 MB/);
  const bad = MS.startUpload(db, mkt, { title: 'x', mime: 'image/png', size: 10 });
  await assert.rejects(MS.addPart(db, mkt, bad.id, 0, { data: Buffer.alloc(10).toString('base64') }), /not a JPEG, PNG or WebP/);
  const vid = mp4(MS.PART + 1000);
  const u = MS.startUpload(db, mkt, { title: 'TEST video', mime: 'video/mp4', size: vid.length });
  assert.equal(u.parts, 2);
  await assert.rejects(MS.addPart(db, mkt, u.id, 1, { data: vid.subarray(MS.PART).toString('base64') }), /in order/);
  await MS.addPart(db, mkt, u.id, 0, { data: vid.subarray(0, MS.PART).toString('base64') });
  assert.equal((await MS.addPart(db, mkt, u.id, 0, { data: vid.subarray(0, MS.PART).toString('base64') })).status, 'UPLOADING', 'a retry of a part is fine');
  assert.equal((await MS.addPart(db, mkt, u.id, 1, { data: vid.subarray(MS.PART).toString('base64') })).status, 'READY');
  const m = (await MS.listMedia(db, mkt)).media.find((x) => x.id === u.id);
  const back = Buffer.concat(await Promise.all([0, 1].map(async (n) => { const f = await MS.getPart(db, mkt, m.file_key, n); return f.data || require('node:fs').readFileSync(f.file); })));
  assert.ok(back.equals(vid));
});

test('menu screens: playlists, the usual playlist and time slots decide what plays', async () => {
  const { db, mkt, branches } = setup();
  const [scr] = MS.addScreens(db, mkt, { branch_ids: [branches[0].id], slots: [1] }).made;
  const pic = await upload(db, mkt, 'TEST menu', 'image/png', PNG);
  const vid = await upload(db, mkt, 'TEST promo', 'video/mp4', mp4(5000));
  assert.throws(() => MS.savePlaylist(db, mkt, null, { name: 'x', items: [{ media_id: pic, seconds: 1 }] }), /3 to 3600/);
  const day = MS.savePlaylist(db, mkt, null, { name: 'TEST all day', items: [{ media_id: pic, seconds: 15 }, { media_id: vid }] }).id;
  const night = MS.savePlaylist(db, mkt, null, { name: 'TEST late night', items: [{ media_id: pic, seconds: 20 }] }).id;
  MS.updateScreen(db, mkt, scr.id, { playlist_id: day, rotate: 90 });
  MS.addSlots(db, mkt, { screen_ids: [scr.id], playlist_id: night, days: '45', start_time: '22:00', end_time: '02:00' });
  const slots = MS.listSlots(db, mkt, scr.id).slots;
  const s = db.prepare('SELECT * FROM ms_screens WHERE id=?').get(scr.id);
  // Thursday 23:00 → late night; Friday 01:00 (after Thursday night) → late night; Sunday 01:00 → all day; Thursday 12:00 → all day
  assert.equal(MS.playlistAt(s, slots, { day: '2026-12-24', dow: 4, time: '23:00' }), night);
  assert.equal(MS.playlistAt(s, slots, { day: '2026-12-25', dow: 5, time: '01:00' }), night);
  assert.equal(MS.playlistAt(s, slots, { day: '2026-12-27', dow: 0, time: '01:00' }), day);
  assert.equal(MS.playlistAt(s, slots, { day: '2026-12-24', dow: 4, time: '12:00' }), day);
  // a slot with dates only counts on those dates
  MS.addSlots(db, mkt, { screen_ids: [scr.id], playlist_id: night, days: '0123456', start_time: '00:00', end_time: '23:59', from_day: '2027-01-01', to_day: '2027-01-02' });
  const slots2 = MS.listSlots(db, mkt, scr.id).slots;
  assert.equal(MS.playlistAt(s, slots2, { day: '2027-01-01', dow: 5, time: '12:00' }), night);
  assert.equal(MS.playlistAt(s, slots2, { day: '2027-01-03', dow: 0, time: '12:00' }), day);
  // the feed carries everything a screen needs to play alone
  const f = MS.feed(db, mkt, { screen_id: scr.id });
  assert.equal(f.screen.rotate, 90);
  assert.equal(f.playlists[day].items.length, 2);
  assert.equal(f.media[vid].kind, 'VIDEO');
  assert.equal(f.slots.length, 2);
  // a used playlist cannot be switched off, a used file cannot be removed
  assert.throws(() => MS.savePlaylist(db, mkt, night, { active: false }), /still use this playlist/);
  await assert.rejects(MS.removeMedia(db, mkt, vid), /playlist uses this/);
  MS.savePlaylist(db, mkt, day, { items: [{ media_id: pic, seconds: 15 }] });
  await MS.removeMedia(db, mkt, vid);
  assert.equal((await MS.listMedia(db, mkt)).media.some((m) => m.id === vid), false);
  await assert.rejects(MS.getPart(db, mkt, f.media[vid].key, 0), /Not found/);
  // many screens at once
  const more = MS.addScreens(db, mkt, { branch_ids: [branches[1].id], slots: [1, 2] }).made;
  assert.equal(MS.setPlaylistMany(db, mkt, { screen_ids: more.map((x) => x.id), playlist_id: day }).changed, 2);
  assert.equal(MS.overview(db, mkt).totals.empty, 0);
});

test('menu screens: a screen login only plays, stays signed in, and is signed out by a new password', async () => {
  const { server, db } = createServer({ dbFile: ':memory:' });
  await new Promise((r) => server.listen(0, r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const json = { 'Content-Type': 'application/json' };
  const login = async (email, password) => {
    const r = await fetch(base + '/api/app/login', { method: 'POST', headers: json, body: JSON.stringify({ email, password }) });
    return { status: r.status, ...(await r.json()) };
  };
  const call = (token, method, p, body) => fetch(base + p, { method, headers: { ...json, Authorization: `Bearer ${token}` }, body: body ? JSON.stringify(body) : undefined });
  try {
    db.prepare("INSERT INTO users (name, email, password_hash, role) VALUES ('TEST Marketing', 'test.mkt', ?, 'MARKETING')").run(hashPassword('TEST-pass-1'));
    const mkt = await login('test.mkt', 'TEST-pass-1');
    const branch = db.prepare('SELECT id FROM branches WHERE active=1 ORDER BY id').get();
    const made = (await (await call(mkt.token, 'POST', '/api/menu-screens/screens', { branch_ids: [branch.id], slots: [1] })).json()).made[0];
    const scr = await login(made.username, made.password);
    assert.equal(scr.status, 200);
    assert.equal(scr.user.role, 'SCREEN');
    assert.ok((Date.parse(scr.expires_at) - Date.now()) / 86400e3 > 360, 'a screen stays signed in for a year');
    const feed = await call(scr.token, 'GET', '/api/screen/feed?playing=TEST');
    assert.equal(feed.status, 200);
    assert.equal((await feed.json()).screen.slot, 1);
    assert.ok(db.prepare('SELECT last_seen_at FROM ms_screens WHERE id=?').get(made.id).last_seen_at, 'marked as seen');
    // nothing else: not the routes open to every signed-in person, not marketing's own
    for (const p of ['/api/inbox', '/api/calendar?from=2026-01-01&to=2026-01-31', '/api/people', '/api/counts', '/api/menu-screens', '/api/orders']) {
      assert.equal((await call(scr.token, 'GET', p)).status, 403, p);
    }
    assert.equal((await call(scr.token, 'GET', '/api/me')).status, 200);
    // a new password signs the TV out
    const fresh = (await (await call(mkt.token, 'POST', `/api/menu-screens/screens/${made.id}/password`)).json()).made[0];
    assert.equal((await call(scr.token, 'GET', '/api/screen/feed')).status, 401);
    assert.equal((await login(made.username, fresh.password)).status, 200);
    // switched off: cannot sign in
    await call(mkt.token, 'PUT', `/api/menu-screens/screens/${made.id}`, { active: false });
    assert.equal((await login(made.username, fresh.password)).status, 401);
  } finally { server.close(); }
});

test('menu screens: an offer past midnight keeps to its first and last evening', () => {
  const slot = { days: '0123456', start_time: '22:00', end_time: '02:00', from_day: '2026-12-09', to_day: '2026-12-10' };
  const at = (day, time) => MS.slotMatches(slot, { day, time, dow: new Date(`${day}T00:00:00Z`).getUTCDay() });
  assert.equal(at('2026-12-09', '01:00'), false, 'the night before the first evening');
  assert.equal(at('2026-12-09', '22:30'), true);
  assert.equal(at('2026-12-11', '01:59'), true, 'the last evening plays to its end');
  assert.equal(at('2026-12-11', '02:00'), false);
  assert.equal(at('2026-12-11', '22:30'), false);
});

test('menu screens: the screen applies the same time slot rule as the server', () => {
  const src = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'public', 'screen.js'), 'utf8');
  const body = /function slotMatches\(s, at\) \{[\s\S]*?\n\}/.exec(src)[0];
  const onScreen = new Function(`${body}; return slotMatches;`)();
  for (const [start_time, end_time] of [['22:00', '02:00'], ['11:00', '15:00']]) {
    for (const days of ['0123456', '4', '56']) {
      const slot = { days, start_time, end_time, from_day: '2026-12-09', to_day: '2026-12-11' };
      for (let d = 7; d <= 14; d += 1) for (const time of ['00:30', '02:00', '11:00', '14:59', '15:00', '21:59', '22:00', '23:59']) {
        const day = `2026-12-${String(d).padStart(2, '0')}`, now = { day, time, dow: new Date(`${day}T00:00:00Z`).getUTCDay() };
        assert.equal(onScreen(slot, now), MS.slotMatches(slot, now), `${start_time} ${days} ${day} ${time}`);
      }
    }
  }
});
