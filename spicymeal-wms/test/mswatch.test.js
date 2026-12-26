'use strict';
// Menu screens monitoring (src/mswatch.js): each screen's state, what a linked TV says about itself, the offline alert
// in the bell (once per outage), and the branch account's own, look-only list.
const test = require('node:test');
const assert = require('node:assert/strict');
const { openDb } = require('../src/db');
const { createServer } = require('../src/server');
const { hashPassword, hashToken } = require('../src/crypto');
const MS = require('../src/menuscreens');
const TV = require('../src/mstv');
const W = require('../src/mswatch');

const mp4 = (size) => { const b = Buffer.alloc(size, 1); b.write('ftyp', 4, 'latin1'); return b; };
const MIN = 60e3;

function setup() {
  const { db } = openDb(':memory:');
  if (!db.isPostgres) db.uploadsDir = require('node:fs').mkdtempSync(require('node:path').join(require('node:os').tmpdir(), 'mswatch-test-'));
  const tag = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const branches = db.prepare('SELECT id, branch_name FROM branches WHERE active=1 ORDER BY id LIMIT 2').all();
  const add = (role, name, branch_id = null) => {
    db.prepare('INSERT INTO users (name, email, password_hash, role, branch_id) VALUES (?,?,?,?,?)').run(`TEST ${name}`, `${name}-${tag}`, 'x', role, branch_id);
    return db.prepare('SELECT * FROM users WHERE email=?').get(`${name}-${tag}`);
  };
  const mkt = add('MARKETING', 'mkt'), adm = add('ADMIN', 'adm'), own = add('BRANCH', 'own', branches[0].id), other = add('BRANCH', 'other', branches[1].id), cfo = add('CFO', 'cfo');
  const freeSlot = (b) => { const used = new Set(db.prepare('SELECT slot FROM ms_screens WHERE branch_id=?').all(b.id).map((r) => r.slot)); return [1, 2, 3, 4, 5, 6, 7, 8, 9].find((n) => !used.has(n)); };
  const screen = (b) => MS.addScreens(db, mkt, { branch_ids: [b.id], slots: [freeSlot(b)] }).made[0];
  return { db, mkt, adm, own, other, cfo, branches, screen, tag };
}
async function linked(db, mkt, sc) {
  const start = TV.pairStart(db, { model: 'TCL 55P635', os: 'Android 12' }, `net-${sc.id}`);
  await TV.linkTv(db, mkt, sc.id, { code: start.code }, null);
  return hashToken(TV.pairCheck(db, hashToken(start.key)).token);
}
const row = (db, mkt, id) => MS.overview(db, mkt).screens.find((s) => s.id === id);
const bell = (db, u) => db.prepare("SELECT title, body, link, kind FROM notifications WHERE user_id=? AND link='#/menu-screens' ORDER BY id").all(u.id);
const seenAgo = (db, id, ms) => db.prepare('UPDATE ms_screens SET last_seen_at=? WHERE id=?').run(new Date(Date.now() - ms).toISOString(), id);

test('Screens watch: the state of a screen, from nobody yet to online, offline and switched off', async () => {
  const { db, mkt, branches, screen } = setup();
  const sc = screen(branches[0]);
  assert.equal(row(db, mkt, sc.id).state, 'never');
  const th = await linked(db, mkt, sc);
  let r = row(db, mkt, sc.id);
  assert.equal(r.state, 'waiting', 'a TV is linked and has not reported yet');
  assert.equal(r.in_sync, null);

  const b = await TV.beat(db, th, { playing: '', version: '', app_version: '1.3.0' }, null);
  r = row(db, mkt, sc.id);
  assert.equal(r.state, 'online');
  assert.equal(r.in_sync, null, 'the TV has not said which version it has');
  await TV.beat(db, th, { playing: '', version: b.version, app_version: '1.3.0' }, null);
  r = row(db, mkt, sc.id);
  assert.equal(r.in_sync, true);
  assert.deepEqual(r.warnings, []);
  assert.ok(r.tv.synced_at);

  seenAgo(db, sc.id, 11 * MIN);
  assert.equal(row(db, mkt, sc.id).state, 'online', 'two missed reports are needed');
  seenAgo(db, sc.id, 13 * MIN);
  r = row(db, mkt, sc.id);
  assert.equal(r.state, 'offline');
  assert.equal(r.online, false);
  assert.deepEqual(r.warnings, [], 'an offline TV shows as offline, not as a list of warnings');
  const t = MS.overview(db, mkt).totals;
  assert.ok(t.offline >= 1 && t.screens >= t.online + t.warning + t.offline, 'online, need a look and offline are counted apart');

  MS.updateScreen(db, mkt, sc.id, { active: false });
  assert.equal(row(db, mkt, sc.id).state, 'off');
});

test('Screens watch: a screen in a browser (no TV) is offline after three silent minutes', () => {
  const { db, mkt, branches, screen } = setup();
  const sc = screen(branches[0]);
  seenAgo(db, sc.id, 2 * MIN);
  assert.equal(row(db, mkt, sc.id).state, 'online');
  seenAgo(db, sc.id, 4 * MIN);
  const r = row(db, mkt, sc.id);
  assert.equal(r.state, 'offline');
  assert.equal(r.in_sync, null);
  assert.equal(r.tv, null);
});

test('Screens watch: the TV says how it is doing, and what needs a look becomes a warning', async () => {
  const { db, mkt, branches, screen } = setup();
  const sc = screen(branches[0]);
  const th = await linked(db, mkt, sc);
  const b = await TV.beat(db, th, { playing: 'Menu', version: '', app_version: '1.3.0', up: '7200', free: '5120', ready: '3', total: '4', problem: '' }, null);
  let r = row(db, mkt, sc.id);
  assert.equal(r.tv.free_mb, 5120);
  assert.equal(r.tv.files_ready, 3);
  assert.equal(r.tv.files_total, 4);
  assert.equal(r.tv.problem, null);
  assert.ok(Math.abs(Date.now() - Date.parse(r.tv.up_since) - 7200e3) < 5000, 'running for two hours');
  assert.equal(r.state, 'online');

  // little room, and a file that did not arrive whole
  await TV.beat(db, th, { playing: 'Menu', version: b.version, up: '7500', free: '120', ready: '3', total: '4', problem: 'DAMAGED' }, null);
  r = row(db, mkt, sc.id);
  assert.equal(r.state, 'warning');
  assert.deepEqual(r.warnings, ['PROBLEM', 'STORAGE']);
  assert.equal(r.tv.problem, 'DAMAGED');
  const since = r.tv.problem_at;
  assert.ok(since);
  // the same problem again keeps the time it started; words the ERP does not know are not kept
  await TV.beat(db, th, { playing: 'Menu', version: b.version, up: '7800', free: '120', ready: '3', total: '4', problem: 'DAMAGED' }, null);
  assert.equal(row(db, mkt, sc.id).tv.problem_at, since);
  await TV.beat(db, th, { playing: 'Menu', version: b.version, up: '8100', free: '9000', ready: '4', total: '4', problem: '<script>alert(1)</script>' }, null);
  r = row(db, mkt, sc.id);
  assert.equal(r.tv.problem, null);
  assert.equal(r.tv.problem_at, null);
  assert.equal(r.state, 'online');

  // an older app says nothing about itself: what is kept stays
  await TV.beat(db, th, { playing: 'Menu', version: b.version, app_version: '1.2.0' }, null);
  r = row(db, mkt, sc.id);
  assert.equal(r.tv.free_mb, 9000);
  assert.equal(r.tv.files_ready, 4);
  // figures that are not figures are not kept
  await TV.beat(db, th, { playing: 'Menu', version: b.version, up: 'x', free: '-4', ready: 'NaN', total: '', problem: '' }, null);
  r = row(db, mkt, sc.id);
  assert.equal(r.tv.free_mb, null);
  assert.equal(r.tv.files_ready, null);
  assert.equal(r.tv.up_since, null);
});

test('Screens watch: a change the TV has not taken is "update pending", and a warning after a quarter of an hour', async () => {
  const { db, mkt, branches, screen } = setup();
  const sc = screen(branches[0]);
  const th = await linked(db, mkt, sc);
  const b = await TV.beat(db, th, { playing: '', version: '' }, null);
  await TV.beat(db, th, { playing: '', version: b.version }, null);
  assert.equal(row(db, mkt, sc.id).in_sync, true);

  const u = MS.startUpload(db, mkt, { title: 'Lunch', mime: 'video/mp4', size: 4096 }, null);
  await MS.addPart(db, mkt, u.id, 0, { data: mp4(4096).toString('base64') }, null);
  const pl = MS.savePlaylist(db, mkt, null, { name: `Watch list ${Date.now()}`, items: [{ media_id: u.id, seconds: 10 }] });
  MS.updateScreen(db, mkt, sc.id, { playlist_id: pl.id });
  let r = row(db, mkt, sc.id);
  assert.equal(r.in_sync, false, 'the TV still has the old version');
  assert.equal(r.state, 'online', 'a change just made is not a warning yet');
  assert.deepEqual(r.warnings, []);

  // the TV goes on reporting the old version
  await TV.beat(db, th, { playing: '', version: b.version }, null);
  db.prepare('UPDATE ms_devices SET synced_at=? WHERE screen_id=?').run(new Date(Date.now() - 16 * MIN).toISOString(), sc.id);
  r = row(db, mkt, sc.id);
  assert.equal(r.state, 'warning');
  assert.deepEqual(r.warnings, ['PENDING']);

  const now = await TV.beat(db, th, { playing: 'Watch list', version: 'whatever' }, null);
  await TV.beat(db, th, { playing: 'Watch list', version: now.version }, null);
  r = row(db, mkt, sc.id);
  assert.equal(r.in_sync, true);
  assert.equal(r.state, 'online');
});

test('Screens watch: a silent screen is told once, to marketing, the administrators and its own branch', async () => {
  const { db, mkt, adm, own, other, cfo, branches, screen } = setup();
  const a = screen(branches[0]), b = screen(branches[1]), quiet = screen(branches[0]);
  const ta = await linked(db, mkt, a);
  await TV.beat(db, ta, { playing: '', version: '' }, null);
  seenAgo(db, b.id, 1 * MIN);
  assert.deepEqual(W.watch(db), { offline: 0, back: 0 }, 'everything was heard of just now');
  assert.equal(bell(db, mkt).length, 0);

  // 19 minutes: not yet; 21 minutes: told
  seenAgo(db, a.id, 19 * MIN);
  assert.equal(W.watch(db).offline, 0);
  seenAgo(db, a.id, 21 * MIN);
  assert.deepEqual(W.watch(db), { offline: 1, back: 0 });
  for (const u of [mkt, adm, own]) {
    const n = bell(db, u);
    assert.equal(n.length, 1, `${u.role} is told`);
    assert.equal(n[0].title, 'Menu Screens: a screen is offline');
    assert.ok(n[0].body.includes(branches[0].branch_name) && n[0].body.includes(`Screen ${a.slot}`));
    assert.equal(n[0].kind, 'DIGEST');
  }
  assert.equal(bell(db, other).length, 0, 'another branch is not told');
  assert.equal(bell(db, cfo).length, 0);
  assert.equal(bell(db, mkt).length, 1);

  // the same outage is not told again, however long it lasts
  seenAgo(db, a.id, 300 * MIN);
  assert.deepEqual(W.watch(db), { offline: 0, back: 0 });
  assert.equal(bell(db, mkt).length, 1);

  // back, then gone again together with a screen of the other branch: one notification names both for the office
  await TV.beat(db, ta, { playing: '', version: '' }, null);
  assert.deepEqual(W.watch(db), { offline: 0, back: 1 });
  assert.equal(db.prepare('SELECT offline_alert_at FROM ms_screens WHERE id=?').get(a.id).offline_alert_at, null);
  seenAgo(db, a.id, 25 * MIN); seenAgo(db, b.id, 25 * MIN);
  assert.equal(W.watch(db).offline, 2);
  const office = bell(db, mkt);
  assert.equal(office.length, 2);
  assert.equal(office[1].title, 'Menu Screens: several screens are offline');
  assert.ok(office[1].body.includes(branches[0].branch_name) && office[1].body.includes(branches[1].branch_name));
  assert.equal(bell(db, own).length, 2);
  assert.equal(bell(db, own)[1].title, 'Menu Screens: a screen is offline', 'a branch hears only about its own screen');
  assert.ok(!bell(db, own)[1].body.includes(`${branches[1].branch_name} · Screen ${b.slot}`));
  assert.equal(bell(db, other).length, 1);

  // a screen nobody ever used, a screen switched off, and a screen whose TV was unlinked are not "offline"
  assert.equal(db.prepare('SELECT last_seen_at FROM ms_screens WHERE id=?').get(quiet.id).last_seen_at, null);
  MS.updateScreen(db, mkt, b.id, { active: false });
  await TV.beat(db, ta, { playing: '', version: '' }, null);
  W.watch(db);
  await TV.unlinkTv(db, mkt, a.id, null);
  seenAgo(db, b.id, 500 * MIN);
  const before = bell(db, mkt).length;
  assert.equal(W.watch(db, { nowMs: Date.now() + 60 * MIN }).offline, 0);
  assert.equal(bell(db, mkt).length, before);
  assert.equal(row(db, mkt, a.id).state, 'never', 'no TV any more');
});

test('Screens watch: a branch account sees its own screens, to look at only', async () => {
  const { db, mkt, own, other, cfo, branches, screen } = setup();
  const a = screen(branches[0]), b = screen(branches[1]), offScreen = screen(branches[0]);
  MS.updateScreen(db, mkt, offScreen.id, { active: false });
  const th = await linked(db, mkt, a);
  const beat = await TV.beat(db, th, { playing: 'Menu', version: '' }, null);
  await TV.beat(db, th, { playing: 'Menu', version: beat.version, up: '60', free: '100', ready: '1', total: '1', problem: '' }, null);

  const mine = MS.mine(db, own);
  assert.deepEqual(mine.screens.map((s) => s.id), [a.id], 'its own screens that are switched on');
  const s = mine.screens[0];
  assert.equal(s.state, 'warning');
  assert.deepEqual(s.warnings, ['STORAGE']);
  assert.deepEqual(s.tv, { problem: null });
  assert.deepEqual(Object.keys(s).sort(), ['branch_name', 'closed_from', 'closed_now', 'closed_to', 'id', 'in_sync', 'last_playing', 'last_seen_at', 'name', 'now_playlist_name', 'now_urgent', 'online', 'slot', 'state', 'tv', 'warnings'],
    'no login name and no TV details');
  assert.deepEqual(MS.mine(db, other).screens.map((x) => x.id), [b.id]);
  assert.throws(() => MS.mine(db, cfo), (e) => e.status === 403);
  assert.throws(() => MS.mine(db, mkt), (e) => e.status === 403);
  assert.throws(() => MS.overview(db, own), (e) => e.status === 403);
});

test('Screens watch over the real server: a branch account reads its own list and cannot reach the office routes', async (t) => {
  const { server, db } = createServer({ dbFile: ':memory:', timers: false });
  await new Promise((r) => { server.listen(0, '127.0.0.1', r); });
  t.after(() => server.close());
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (method, p, { token, body } = {}) => {
    const x = await fetch(base + p, { method, headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) });
    return { status: x.status, json: await x.json().catch(() => null) };
  };
  const tag = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const branch = db.prepare('SELECT id FROM branches WHERE active=1 ORDER BY id LIMIT 1').get();
  db.prepare("INSERT INTO users (name, email, password_hash, role, branch_id, must_change_password) VALUES ('TEST Branch', ?, ?, 'BRANCH', ?, 0)").run(`br-${tag}`, hashPassword('Branch-Pass-91x'), branch.id);
  const mkt = db.prepare("SELECT * FROM users WHERE role='ADMIN' AND active=1 ORDER BY id LIMIT 1").get();
  const used = new Set(db.prepare('SELECT slot FROM ms_screens WHERE branch_id=?').all(branch.id).map((r) => r.slot));
  const sc = MS.addScreens(db, mkt, { branch_ids: [branch.id], slots: [[1, 2, 3, 4, 5, 6, 7, 8, 9].find((n) => !used.has(n))] }).made[0];
  const login = await call('POST', '/api/app/login', { body: { email: `br-${tag}`, password: 'Branch-Pass-91x' } });
  assert.equal(login.status, 200, JSON.stringify(login.json));
  const token = login.json.token;
  const r = await call('GET', '/api/menu-screens/mine', { token });
  assert.equal(r.status, 200);
  assert.ok(r.json.screens.some((x) => x.id === sc.id));
  assert.ok(r.json.screens.every((x) => !('username' in x)));
  assert.equal((await call('GET', '/api/menu-screens', { token })).status, 403);
  assert.equal((await call('GET', '/api/menu-screens/playlists', { token })).status, 403);
  assert.equal((await call('POST', `/api/menu-screens/screens/${sc.id}/unlink`, { token, body: {} })).status, 403);
  assert.equal((await call('GET', '/api/menu-screens/mine')).status, 401);
});
