'use strict';
// Menu screens, urgent message (src/msurgent.js and the rule in src/menuscreens.js): a text, a picture or a playlist on
// chosen screens until an end time, ahead of everything but the closed hours.
const test = require('node:test');
const assert = require('node:assert/strict');
const { openDb } = require('../src/db');
const { createServer } = require('../src/server');
const { hashPassword } = require('../src/crypto');
const MS = require('../src/menuscreens');
const P = require('../src/msplan');
const U = require('../src/msurgent');

const MIN = 60e3, HOUR = 3600e3;
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(200, 7)]);
const MP4 = (() => { const b = Buffer.alloc(300, 1); b.write('ftyp', 4, 'latin1'); return b; })();
const at = (day, time) => ({ day, dow: new Date(`${day}T00:00:00Z`).getUTCDay(), time });

function setup() {
  const { db } = openDb(':memory:');
  if (!db.isPostgres) db.uploadsDir = require('node:fs').mkdtempSync(require('node:path').join(require('node:os').tmpdir(), 'ms-urgent-'));
  const tag = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const branches = db.prepare('SELECT id, branch_name FROM branches WHERE active=1 ORDER BY id LIMIT 2').all();
  const add = (role, name, branch_id = null) => {
    db.prepare('INSERT INTO users (name, email, password_hash, role, branch_id) VALUES (?,?,?,?,?)').run(`TEST ${name}`, `${name}-${tag}`, 'x', role, branch_id);
    return db.prepare('SELECT * FROM users WHERE email=?').get(`${name}-${tag}`);
  };
  const mkt = add('MARKETING', 'mkt'), adm = add('ADMIN', 'adm'), own = add('BRANCH', 'own', branches[0].id), cfo = add('CFO', 'cfo');
  const freeSlot = (b) => { const used = new Set(db.prepare('SELECT slot FROM ms_screens WHERE branch_id=?').all(b.id).map((r) => r.slot)); return [1, 2, 3, 4, 5, 6, 7, 8, 9].find((n) => !used.has(n)); };
  const screen = (b, playlist_id = null) => MS.addScreens(db, mkt, { branch_ids: [b.id], slots: [freeSlot(b)], playlist_id }).made[0];
  const playlist = (name, items = []) => MS.savePlaylist(db, mkt, null, { name: `${name} ${tag}`, items }).id;
  const row = (id) => db.prepare('SELECT * FROM ms_screens WHERE id=?').get(id);
  const upload = async (title, mime, buf) => {
    const u = MS.startUpload(db, mkt, { title, mime, size: buf.length });
    for (let n = 0; n < u.parts; n += 1) await MS.addPart(db, mkt, u.id, n, { data: buf.subarray(n * u.part_size, (n + 1) * u.part_size).toString('base64') });
    return u.id;
  };
  const listed = (id) => MS.screenList(db).find((s) => s.id === id);
  return { db, mkt, adm, own, cfo, branches, screen, playlist, row, upload, listed, tag };
}

test('Urgent message: only the office sends one, and what is sent is checked', async () => {
  const { db, mkt, adm, own, cfo, branches, screen, playlist, upload } = setup();
  const s = screen(branches[0]);
  for (const u of [own, cfo]) {
    assert.throws(() => U.send(db, u, { kind: 'TEXT', body: 'x', minutes: 15, everywhere: true }), (e) => e.status === 403);
    assert.throws(() => U.list(db, u), (e) => e.status === 403);
    assert.throws(() => U.stop(db, u, 1), (e) => e.status === 403);
  }
  const ok = { kind: 'TEXT', title: 'Closed today', body: 'We open again tomorrow at 1 pm', minutes: 60, screen_ids: [s.id] };
  assert.throws(() => U.send(db, mkt, { ...ok, kind: 'VIDEO' }), /a text, a picture or a playlist/);
  assert.throws(() => U.send(db, mkt, { ...ok, title: '', body: '  ' }), /Write the message/);
  assert.throws(() => U.send(db, mkt, { ...ok, title: 'x'.repeat(81) }), /Title is too long/);
  assert.throws(() => U.send(db, mkt, { ...ok, body: 'x'.repeat(401) }), /The message is too long/);
  assert.throws(() => U.send(db, mkt, { ...ok, minutes: 7 }), /how long/);
  assert.throws(() => U.send(db, mkt, { ...ok, minutes: undefined }), /how long/);
  assert.throws(() => U.send(db, mkt, { ...ok, screen_ids: [] }), /at least one screen/);
  assert.throws(() => U.send(db, mkt, { ...ok, screen_ids: [987654] }), (e) => e.status === 404);

  const pic = await upload('TEST notice', 'image/png', PNG), vid = await upload('TEST clip', 'video/mp4', MP4);
  assert.throws(() => U.send(db, mkt, { kind: 'MEDIA', media_id: vid, minutes: 15, everywhere: true }), /put it in a playlist/);
  assert.throws(() => U.send(db, mkt, { kind: 'MEDIA', media_id: 987654, minutes: 15, everywhere: true }), (e) => e.status === 404);
  const off = playlist('Off');
  MS.savePlaylist(db, mkt, off, { name: 'Off now', items: [], active: false });
  assert.throws(() => U.send(db, mkt, { kind: 'PLAYLIST', playlist_id: off, minutes: 15, everywhere: true }), /Choose a playlist/);

  const t0 = Date.parse('2099-01-05T09:00:00Z');
  const a = U.send(db, mkt, ok, { nowMs: t0 });
  assert.equal(a.ends_at, new Date(t0 + HOUR).toISOString());
  const b = U.send(db, adm, { kind: 'MEDIA', media_id: pic, minutes: 15, everywhere: true }, { nowMs: t0 });
  const l = U.list(db, mkt, { nowMs: t0 + MIN });
  assert.deepEqual(l.showing.map((x) => [x.id, x.kind, x.everywhere, x.state]), [[b.id, 'MEDIA', 1, 'showing'], [a.id, 'TEXT', 0, 'showing']]);
  assert.equal(l.showing[0].media_title, 'TEST notice');
  assert.equal(l.showing[1].screens, 1);
  assert.deepEqual(l.showing[1].screen_ids, [s.id]);
  assert.deepEqual(l.minutes, U.MINUTES);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM audit_log WHERE action='MS_URGENT_SEND'").get().n, 2);
});

test('Urgent message: it plays ahead of a campaign and a time slot, the one sent last first, and closed hours stay black', () => {
  const { db, mkt, branches, screen, playlist, row, listed } = setup();
  const usual = playlist('Usual'), offer = playlist('Offer'), notice = playlist('Notice');
  const s = screen(branches[0], usual), other = screen(branches[1], usual);
  P.saveCampaign(db, mkt, null, { name: 'Offer', playlist_id: offer, everywhere: true, priority: 3 });
  const now = Date.now(), when = at('2099-01-05', '12:00');
  const plays = (id) => MS.playsAt(MS.planData(db, now), row(id), when);
  assert.equal(plays(s.id).from, 'campaign');

  const a = U.send(db, mkt, { kind: 'PLAYLIST', playlist_id: notice, minutes: 30, screen_ids: [s.id] }, { nowMs: now });
  assert.deepEqual([plays(s.id).from, plays(s.id).playlist_id], ['urgent', notice]);
  assert.equal(plays(other.id).from, 'campaign', 'a screen the message was not sent to plays on');
  const b = U.send(db, mkt, { kind: 'TEXT', title: 'Closed today', minutes: 15, everywhere: true }, { nowMs: now });
  assert.deepEqual([plays(s.id).from, plays(s.id).playlist_id, plays(s.id).urgent.id], ['urgent', null, b.id], 'the one sent last');
  assert.equal(plays(other.id).urgent.id, b.id);

  const mine = listed(s.id);
  assert.deepEqual(mine.now_urgent, { id: b.id, kind: 'TEXT', label: 'Closed today', ends_at: b.ends_at });
  assert.equal(mine.now_from, 'urgent');
  assert.equal(MS.overview(db, mkt).totals.empty, 0, 'a text is something to show');

  // a screen in its closed hours stays black
  MS.setClosedMany(db, mkt, { screen_ids: [s.id], closed_from: '01:00', closed_to: '06:00' });
  const night = MS.playsAt(MS.planData(db, now), row(s.id), at('2099-01-05', '02:00'));
  assert.deepEqual([night.closed, night.from, night.urgent], [true, null, undefined]);

  // stopped by hand: the one before it shows again
  U.stop(db, mkt, b.id);
  assert.equal(plays(s.id).urgent.id, a.id);
  assert.equal(plays(other.id).from, 'campaign');
  assert.equal(U.list(db, mkt, { nowMs: now }).ended[0].state, 'stopped');
  U.stop(db, mkt, b.id); // again: nothing happens
  assert.throws(() => U.stop(db, mkt, 987654), (e) => e.status === 404);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM audit_log WHERE action='MS_URGENT_STOP'").get().n, 1);
});

test('Urgent message: it ends by itself, and the screens are told only when one ended', () => {
  const { db, mkt, branches, screen, playlist, row } = setup();
  const usual = playlist('Usual');
  const s = screen(branches[0], usual);
  const t0 = Date.now();
  const stamp = () => Number(db.prepare('SELECT feed_dirty FROM ms_screens WHERE id=?').get(s.id).feed_dirty);
  const a = U.send(db, mkt, { kind: 'TEXT', body: 'Back in ten minutes', minutes: 15, screen_ids: [s.id] }, { nowMs: t0 });
  const when = at('2099-01-05', '12:00');
  assert.equal(MS.playsAt(MS.planData(db, t0 + 14 * MIN), row(s.id), when).from, 'urgent');
  assert.equal(MS.playsAt(MS.planData(db, t0 + 15 * MIN), row(s.id), when).from, 'usual', 'over at its end time, before the minute job marks it');
  assert.equal(U.list(db, mkt, { nowMs: t0 + 16 * MIN }).ended[0].state, 'ended');

  const before = stamp();
  assert.deepEqual(U.expire(db, { nowMs: t0 + 14 * MIN }), { ended: 0 });
  assert.equal(stamp(), before, 'nothing ended, nothing told');
  assert.deepEqual(U.expire(db, { nowMs: t0 + 15 * MIN }), { ended: 1 });
  assert.notEqual(stamp(), before);
  assert.ok(db.prepare('SELECT ended_at FROM ms_urgent WHERE id=?').get(a.id).ended_at);
  assert.deepEqual(U.expire(db, { nowMs: t0 + 20 * MIN }), { ended: 0 });

  // no more than the limit at the same time; an ended one frees its place
  for (let n = 0; n < U.MAX_ACTIVE; n += 1) U.send(db, mkt, { kind: 'TEXT', body: `Message ${n}`, minutes: 15, everywhere: true }, { nowMs: t0 });
  assert.throws(() => U.send(db, mkt, { kind: 'TEXT', body: 'One more', minutes: 15, everywhere: true }, { nowMs: t0 }), (e) => e.status === 409);
  U.send(db, mkt, { kind: 'TEXT', body: 'One more', minutes: 15, everywhere: true }, { nowMs: t0 + 16 * MIN });
});

test('Urgent message: one that still shows stays in the list, however many newer ones have ended', () => {
  const { db, mkt, branches, screen } = setup();
  const s = screen(branches[0]);
  const long = U.send(db, mkt, { kind: 'TEXT', title: 'All day', minutes: 1440, screen_ids: [s.id] });
  for (let n = 0; n < 61; n += 1) U.stop(db, mkt, U.send(db, mkt, { kind: 'TEXT', title: `Short ${n}`, minutes: 15, screen_ids: [s.id] }).id);
  const l = U.list(db, mkt);
  assert.ok(l.showing.some((u) => u.id === long.id));
  assert.equal(l.ended[0].title, 'Short 60', 'the ended ones are listed newest first');
});

test('Urgent message: what the players get (a text, a picture as a playlist of one, a playlist), and files in use are kept', async () => {
  const { db, mkt, branches, screen, playlist, row, upload } = setup();
  const pic = await upload('TEST notice', 'image/png', PNG), menu = await upload('TEST menu', 'image/png', PNG);
  const usual = playlist('Usual', [{ media_id: menu, seconds: 10 }]), notice = playlist('Notice', [{ media_id: menu, seconds: 5 }]);
  const s = screen(branches[0], usual);
  const now = Date.now();
  const feed = () => MS.feedBody(db, row(s.id), MS.planData(db, now));
  const plain = feed();
  assert.equal(plain.urgent, undefined);

  const a = U.send(db, mkt, { kind: 'TEXT', title: 'Closed today', body: 'We open tomorrow', minutes: 30, screen_ids: [s.id] }, { nowMs: now });
  const f1 = feed();
  assert.deepEqual(f1.urgent, { id: a.id, until: a.ends_at, title: 'Closed today', body: 'We open tomorrow' });
  assert.notEqual(f1.version, plain.version, 'the players see that something changed');
  assert.equal(f1.playlist_id, usual, 'what plays after the message is still there');

  const b = U.send(db, mkt, { kind: 'MEDIA', media_id: pic, minutes: 30, everywhere: true }, { nowMs: now });
  const f2 = feed();
  assert.deepEqual(f2.urgent, { id: b.id, until: b.ends_at, playlist: `u${b.id}` });
  assert.deepEqual(f2.playlists[`u${b.id}`], { name: 'Urgent message', items: [{ media_id: pic, seconds: 3600 }] });
  assert.equal(f2.media[pic].kind, 'IMAGE');
  assert.equal(f2.media[pic].parts, 1);
  assert.equal(MS.screenList(db).find((x) => x.id === s.id).now_urgent.label, 'TEST notice', 'a picture is listed by its name');
  await assert.rejects(async () => MS.removeMedia(db, mkt, pic), /urgent message is showing this picture/);

  const c = U.send(db, mkt, { kind: 'PLAYLIST', playlist_id: notice, minutes: 30, screen_ids: [s.id] }, { nowMs: now });
  const f3 = feed();
  assert.deepEqual(f3.urgent, { id: c.id, until: c.ends_at, playlist: String(notice) });
  assert.equal(f3.playlists[notice].items.length, 1);
  assert.throws(() => MS.savePlaylist(db, mkt, notice, { name: 'Notice off', items: [{ media_id: menu, seconds: 5 }], active: false }), /urgent message is showing this playlist/);

  // once they are stopped the picture and the playlist are free again
  U.stop(db, mkt, c.id); U.stop(db, mkt, b.id); U.stop(db, mkt, a.id);
  assert.equal(feed().version, plain.version, 'back to what it was');
  MS.savePlaylist(db, mkt, notice, { name: 'Notice off', items: [{ media_id: menu, seconds: 5 }], active: false });
  await MS.removeMedia(db, mkt, pic);
});

test('Urgent message over the real server: send, list, stop; a branch account is kept out and reads it on its own screens', async (t) => {
  const { server, db } = createServer({ dbFile: ':memory:', timers: false });
  await new Promise((r) => { server.listen(0, '127.0.0.1', r); });
  t.after(() => new Promise((r) => { server.close(() => { db.close(); r(); }); }));
  const base = `http://127.0.0.1:${server.address().port}`;
  const tag = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const branch = db.prepare('SELECT id FROM branches WHERE active=1 ORDER BY id LIMIT 1').get();
  const hash = hashPassword('Urgent-Pass-73k');
  for (const [role, name, bid] of [['MARKETING', 'mkt', null], ['BRANCH', 'br', branch.id]]) {
    db.prepare('INSERT INTO users (name, email, password_hash, role, branch_id, must_change_password) VALUES (?,?,?,?,?,0)').run(`TEST ${name}`, `${name}-${tag}`, hash, role, bid);
  }
  const login = async (name) => (await (await fetch(`${base}/api/app/login`, { method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: `${name}-${tag}`, password: 'Urgent-Pass-73k' }) })).json()).token;
  const call = async (token, method, path, body) => {
    const r = await fetch(base + path, { method, headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
    return { status: r.status, json: await r.json().catch(() => null) };
  };
  const mkt = await login('mkt'), br = await login('br');
  const used = new Set(db.prepare('SELECT slot FROM ms_screens WHERE branch_id=?').all(branch.id).map((r) => r.slot));
  const made = (await call(mkt, 'POST', '/api/menu-screens/screens', { branch_ids: [branch.id], slots: [[1, 2, 3, 4, 5, 6, 7, 8, 9].find((n) => !used.has(n))] })).json.made[0];

  const sent = await call(mkt, 'POST', '/api/menu-screens/urgent', { kind: 'TEXT', title: 'Closed today', body: 'We open tomorrow', minutes: 60, screen_ids: [made.id] });
  assert.equal(sent.status, 200);
  const list = (await call(mkt, 'GET', '/api/menu-screens/urgent')).json;
  assert.equal(list.showing.find((x) => x.id === sent.json.id).title, 'Closed today');
  const seen = (await call(mkt, 'GET', '/api/menu-screens')).json.screens.find((s) => s.id === made.id);
  assert.equal(seen.now_urgent.label, 'Closed today');
  const own = (await call(br, 'GET', '/api/menu-screens/mine')).json.screens.find((s) => s.id === made.id);
  assert.equal(own.now_urgent.label, 'Closed today', 'the branch reads it on its own screens');
  assert.equal((await call(mkt, 'POST', `/api/menu-screens/urgent/${sent.json.id}/stop`)).status, 200);
  assert.equal((await call(mkt, 'GET', '/api/menu-screens/urgent')).json.showing.length, 0);
  assert.equal((await call(mkt, 'GET', '/api/menu-screens')).json.screens.find((s) => s.id === made.id).now_urgent, null);

  for (const [method, path] of [['GET', '/api/menu-screens/urgent'], ['POST', '/api/menu-screens/urgent'], ['POST', `/api/menu-screens/urgent/${sent.json.id}/stop`]]) {
    assert.equal((await call(br, method, path, method === 'GET' ? undefined : {})).status, 403, `${method} ${path}`);
  }
});
