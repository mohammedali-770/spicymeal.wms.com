'use strict';
// Menu screens planning (src/msplan.js and the rule in src/menuscreens.js): groups of screens, campaigns with priorities,
// the default playlist, and closed hours (black screen, no offline alert).
const test = require('node:test');
const assert = require('node:assert/strict');
const { openDb } = require('../src/db');
const { createServer } = require('../src/server');
const { hashPassword } = require('../src/crypto');
const MS = require('../src/menuscreens');
const P = require('../src/msplan');
const W = require('../src/mswatch');
const T = require('../src/mstime');

const MIN = 60e3, HOUR = 3600e3;
// a moment as the players see it. The days are far ahead, so nothing here has ended by today: Monday 5 January 2099 is dow 1
const at = (day, time) => ({ day, dow: new Date(`${day}T00:00:00Z`).getUTCDay(), time });
const riyadhMs = (day, time) => Date.parse(`${day}T${time}:00Z`) - 3 * HOUR;

function setup() {
  const { db } = openDb(':memory:');
  const tag = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const branches = db.prepare('SELECT id, branch_name FROM branches WHERE active=1 ORDER BY id LIMIT 2').all();
  const add = (role, name, branch_id = null) => {
    db.prepare('INSERT INTO users (name, email, password_hash, role, branch_id) VALUES (?,?,?,?,?)').run(`TEST ${name}`, `${name}-${tag}`, 'x', role, branch_id);
    return db.prepare('SELECT * FROM users WHERE email=?').get(`${name}-${tag}`);
  };
  const mkt = add('MARKETING', 'mkt'), adm = add('ADMIN', 'adm'), own = add('BRANCH', 'own', branches[0].id), cfo = add('CFO', 'cfo');
  const freeSlot = (b) => { const used = new Set(db.prepare('SELECT slot FROM ms_screens WHERE branch_id=?').all(b.id).map((r) => r.slot)); return [1, 2, 3, 4, 5, 6, 7, 8, 9].find((n) => !used.has(n)); };
  const screen = (b, playlist_id = null) => MS.addScreens(db, mkt, { branch_ids: [b.id], slots: [freeSlot(b)], playlist_id }).made[0];
  const playlist = (name) => MS.savePlaylist(db, mkt, null, { name: `${name} ${tag}`, items: [] }).id;
  const row = (id) => db.prepare('SELECT * FROM ms_screens WHERE id=?').get(id);
  const plays = (id, when) => MS.playsAt(MS.planData(db), row(id), when);
  return { db, mkt, adm, own, cfo, branches, screen, playlist, row, plays, tag };
}

test('Screen groups: marketing and the administrator make them, names are not used twice, the plan lists them', () => {
  const { db, mkt, adm, own, cfo, branches, screen } = setup();
  const a = screen(branches[0]), b = screen(branches[1]);
  for (const u of [own, cfo]) assert.throws(() => P.saveGroup(db, u, null, { name: 'X', screen_ids: [a.id] }), (e) => e.status === 403);
  assert.throws(() => P.plan(db, own), (e) => e.status === 403);
  assert.throws(() => P.saveGroup(db, mkt, null, { name: '', screen_ids: [a.id] }), /Name is required/);
  assert.throws(() => P.saveGroup(db, mkt, null, { name: 'East', screen_ids: [] }), /at least one screen/);
  assert.throws(() => P.saveGroup(db, mkt, null, { name: 'East', screen_ids: [987654] }), (e) => e.status === 404);

  const g = P.saveGroup(db, mkt, null, { name: 'East', screen_ids: [a.id, b.id, a.id] });
  assert.throws(() => P.saveGroup(db, adm, null, { name: 'east', screen_ids: [a.id] }), (e) => e.status === 409, 'the same name in other letters');
  P.saveGroup(db, adm, g.id, { name: 'East side', screen_ids: [b.id] });
  const plan = P.plan(db, mkt);
  assert.deepEqual(plan.groups.map((x) => ({ ...x })), [{ id: g.id, name: 'East side', screen_ids: [b.id] }]);
  assert.throws(() => P.saveGroup(db, mkt, 987654, { name: 'Y', screen_ids: [a.id] }), (e) => e.status === 404);

  P.removeGroup(db, mkt, g.id);
  assert.deepEqual(P.plan(db, mkt).groups, []);
});

test('Campaigns: ahead of a time slot and the usual playlist, the higher priority first, then the one made last', () => {
  const { db, mkt, branches, screen, playlist, plays } = setup();
  const usual = playlist('Usual'), breakfast = playlist('Breakfast'), offer = playlist('Offer'), big = playlist('Big offer'), late = playlist('Late');
  const s = screen(branches[0], usual), other = screen(branches[1], usual);
  MS.addSlots(db, mkt, { screen_ids: [s.id], playlist_id: breakfast, days: '0123456', start_time: '06:00', end_time: '11:00' });
  const day = '2099-01-05';
  assert.deepEqual(plays(s.id, at(day, '07:00')), { playlist_id: breakfast, from: 'slot', name: null, closed: false });
  assert.equal(plays(s.id, at(day, '12:00')).from, 'usual');

  // a campaign on this screen only, all day, for one week
  const c1 = P.saveCampaign(db, mkt, null, { name: 'January offer', playlist_id: offer, screen_ids: [s.id], from_day: '2099-01-04', to_day: '2099-01-10' });
  assert.deepEqual(plays(s.id, at(day, '07:00')), { playlist_id: offer, from: 'campaign', name: 'January offer', closed: false }, 'ahead of the time slot');
  assert.equal(plays(s.id, at(day, '23:59')).playlist_id, offer, 'all day');
  assert.equal(plays(other.id, at(day, '07:00')).playlist_id, usual, 'the other screen is not reached');
  assert.equal(plays(s.id, at('2099-01-11', '07:00')).playlist_id, breakfast, 'after its last day the time slot is back');
  assert.equal(plays(s.id, at('2099-01-03', '12:00')).playlist_id, usual, 'not before its first day');

  // a high priority campaign in the evening wins in its hours only
  P.saveCampaign(db, mkt, null, { name: 'Evening', playlist_id: big, priority: 3, everywhere: true, start_time: '18:00', end_time: '22:00' });
  assert.equal(plays(s.id, at(day, '19:00')).playlist_id, big);
  assert.equal(plays(s.id, at(day, '17:59')).playlist_id, offer);
  assert.equal(plays(other.id, at(day, '19:00')).playlist_id, big, 'everywhere reaches every screen');
  // a low priority campaign never wins against the two
  P.saveCampaign(db, mkt, null, { name: 'Filler', playlist_id: late, priority: 1, everywhere: true });
  assert.equal(plays(s.id, at(day, '19:00')).playlist_id, big);
  assert.equal(plays(s.id, at(day, '12:00')).playlist_id, offer);
  assert.equal(plays(other.id, at(day, '12:00')).playlist_id, late, 'where nothing higher plays, the low one does, still ahead of the usual playlist');
  // two of the same priority: the one made last
  const c4 = P.saveCampaign(db, mkt, null, { name: 'Newer', playlist_id: late, priority: 2, screen_ids: [s.id] });
  assert.equal(plays(s.id, at(day, '12:00')).playlist_id, late);
  // switched off, it steps aside; deleted, it is gone
  P.switchCampaign(db, mkt, c4.id, { active: false });
  assert.equal(plays(s.id, at(day, '12:00')).playlist_id, offer);
  P.removeCampaign(db, mkt, c1.id);
  assert.equal(plays(s.id, at(day, '12:00')).playlist_id, late, 'the low one is what is left');

  // the screen's content carries the same entries, the winner first, and a rank on each
  const feed = MS.feedBody(db, db.prepare('SELECT * FROM ms_screens WHERE id=?').get(s.id));
  assert.deepEqual(feed.slots.map((e) => [e.rank, e.playlist_id, e.start_time, e.end_time]),
    [[3, big, '18:00', '22:00'], [1, late, '00:00', '24:00'], [0, breakfast, '06:00', '11:00']]);
  assert.ok(feed.playlists[big] && feed.playlists[late] && feed.playlists[breakfast] && feed.playlists[usual]);
  assert.equal(feed.playlists[offer], undefined, 'a deleted campaign leaves nothing behind');
});

test('Campaigns: aimed at a group they follow the group, and what is asked is checked', () => {
  const { db, mkt, own, branches, screen, playlist, plays } = setup();
  const usual = playlist('Usual'), offer = playlist('Offer');
  const a = screen(branches[0], usual), b = screen(branches[1], usual);
  const g = P.saveGroup(db, mkt, null, { name: 'Group', screen_ids: [a.id] });
  const day = at('2099-01-05', '12:00');
  assert.throws(() => P.saveCampaign(db, own, null, { name: 'X', playlist_id: offer, everywhere: true }), (e) => e.status === 403);
  assert.throws(() => P.saveCampaign(db, mkt, null, { name: 'X', playlist_id: offer }), /Choose where the campaign plays/);
  assert.throws(() => P.saveCampaign(db, mkt, null, { name: '', playlist_id: offer, everywhere: true }), /Name is required/);
  assert.throws(() => P.saveCampaign(db, mkt, null, { name: 'X', playlist_id: 987654, everywhere: true }), /Choose a playlist/);
  assert.throws(() => P.saveCampaign(db, mkt, null, { name: 'X', playlist_id: offer, everywhere: true, priority: 9 }), /priority/);
  assert.throws(() => P.saveCampaign(db, mkt, null, { name: 'X', playlist_id: offer, everywhere: true, start_time: '10:00' }), /Times are written/);
  assert.throws(() => P.saveCampaign(db, mkt, null, { name: 'X', playlist_id: offer, everywhere: true, start_time: '10:00', end_time: '10:00' }), /must be different/);
  assert.throws(() => P.saveCampaign(db, mkt, null, { name: 'X', playlist_id: offer, everywhere: true, from_day: '2099-02-01', to_day: '2099-01-01' }), /before the first day/);
  assert.throws(() => P.saveCampaign(db, mkt, null, { name: 'X', playlist_id: offer, everywhere: true, days: '' }), /at least one day/);
  assert.throws(() => P.saveCampaign(db, mkt, null, { name: 'X', playlist_id: offer, group_ids: [987654] }), (e) => e.status === 404);

  const c = P.saveCampaign(db, mkt, null, { name: 'Group offer', playlist_id: offer, group_ids: [g.id], days: '1' });
  assert.equal(plays(a.id, day).playlist_id, offer);
  assert.equal(plays(b.id, day).playlist_id, usual);
  assert.equal(plays(a.id, at('2099-01-06', '12:00')).playlist_id, usual, 'Monday only');
  P.saveGroup(db, mkt, g.id, { name: 'Group', screen_ids: [b.id] });
  assert.equal(plays(a.id, day).playlist_id, usual, 'out of the group, out of the campaign');
  assert.equal(plays(b.id, day).playlist_id, offer);

  const listed = P.plan(db, mkt).campaigns.find((x) => x.id === c.id);
  assert.deepEqual({ group_ids: listed.group_ids, screen_ids: listed.screen_ids, screens: listed.screens, everywhere: listed.everywhere, priority: listed.priority },
    { group_ids: [g.id], screen_ids: [], screens: 1, everywhere: 0, priority: 2 });
  assert.throws(() => P.removeGroup(db, mkt, g.id), (e) => e.status === 409 && /plays only on this group/.test(e.message));
  // a playlist a campaign uses cannot be switched off
  assert.throws(() => MS.savePlaylist(db, mkt, offer, { active: false }), (e) => e.status === 409 && /campaign/.test(e.message));
  P.saveCampaign(db, mkt, c.id, { name: 'Group offer', playlist_id: offer, group_ids: [g.id], screen_ids: [a.id] });
  P.removeGroup(db, mkt, g.id);
  assert.equal(plays(a.id, day).playlist_id, offer, 'the single screen is still reached');
  assert.equal(plays(b.id, day).playlist_id, usual);
});

test('Campaigns: one whose last day is over is marked as ended, and a later last day brings it back', () => {
  const { db, mkt, branches, screen, playlist } = setup();
  const usual = playlist('Usual'), offer = playlist('Offer');
  const s = screen(branches[0], usual);
  const c = P.saveCampaign(db, mkt, null, { name: 'Night offer', playlist_id: offer, screen_ids: [s.id], start_time: '22:00', end_time: '02:00', from_day: '2099-01-01', to_day: '2099-01-10' });
  const feedOf = () => MS.feedBody(db, db.prepare('SELECT * FROM ms_screens WHERE id=?').get(s.id));
  const dirty = () => Number(db.prepare('SELECT feed_dirty FROM ms_screens WHERE id=?').get(s.id).feed_dirty);

  // 01:00 on the 11th still belongs to the evening of the 10th: nothing is marked on the 11th
  let before = dirty();
  assert.deepEqual(P.expire(db, { nowMs: riyadhMs('2099-01-11', '01:00') }), { ended: 0 });
  assert.deepEqual(P.expire(db, { nowMs: riyadhMs('2099-01-11', '23:59') }), { ended: 0 });
  assert.equal(dirty(), before, 'nothing ended, so the screens are left alone');
  assert.equal(feedOf().slots.length, 1);
  assert.deepEqual(P.expire(db, { nowMs: riyadhMs('2099-01-12', '00:01') }), { ended: 1 });
  assert.ok(dirty() > before, 'the screens read their content again');
  assert.equal(feedOf().slots.length, 0, 'the screens stop keeping its files');
  assert.deepEqual(P.expire(db, { nowMs: riyadhMs('2099-01-12', '00:02') }), { ended: 0 }, 'marked once');
  assert.equal(P.plan(db, mkt).campaigns.find((x) => x.id === c.id).state, 'ended');

  P.saveCampaign(db, mkt, c.id, { name: 'Night offer', playlist_id: offer, screen_ids: [s.id], to_day: '2099-01-01' });
  assert.equal(feedOf().slots.length, 1);
  assert.notEqual(P.plan(db, mkt).campaigns.find((x) => x.id === c.id).state, 'ended');
  // saved with dates that are over, it ends at once
  P.saveCampaign(db, mkt, c.id, { name: 'Night offer', playlist_id: offer, screen_ids: [s.id], to_day: '2020-01-01' });
  assert.equal(feedOf().slots.length, 0);
});

test('Default playlist: what a screen without a usual playlist plays; one at most', () => {
  const { db, mkt, own, branches, screen, playlist, plays } = setup();
  const usual = playlist('Usual'), def = playlist('Default'), other = playlist('Other');
  const bare = screen(branches[0]), full = screen(branches[1], usual);
  const day = at('2099-01-05', '12:00');
  assert.deepEqual(plays(bare.id, day), { playlist_id: null, from: null, name: null, closed: false });
  assert.throws(() => MS.setDefaultPlaylist(db, own, { playlist_id: def }), (e) => e.status === 403);
  MS.setDefaultPlaylist(db, mkt, { playlist_id: def });
  assert.deepEqual(plays(bare.id, day), { playlist_id: def, from: 'default', name: null, closed: false });
  assert.equal(plays(full.id, day).playlist_id, usual, 'a screen with a usual playlist keeps it');
  const feed = MS.feedBody(db, db.prepare('SELECT * FROM ms_screens WHERE id=?').get(bare.id));
  assert.equal(feed.playlist_id, def);
  assert.ok(feed.playlists[def]);
  const r = MS.overview(db, mkt).screens.find((x) => x.id === bare.id);
  assert.equal(r.now_playlist_id, def);
  assert.equal(r.now_from, 'default');
  assert.equal(r.playlist_id, null, 'its own choice is still empty');

  MS.setDefaultPlaylist(db, mkt, { playlist_id: other });
  assert.deepEqual(MS.listPlaylists(db, mkt).playlists.filter((p) => p.is_default).map((p) => p.id), [other]);
  assert.throws(() => MS.savePlaylist(db, mkt, other, { active: false }), (e) => e.status === 409 && /default/.test(e.message));
  MS.setDefaultPlaylist(db, mkt, { playlist_id: null });
  assert.equal(plays(bare.id, day).playlist_id, null);
  MS.savePlaylist(db, mkt, other, { active: false });
});

test('Closed hours: the screen is black, shows as closed when silent, and no offline alert goes out', () => {
  const { db, mkt, adm, own, branches, screen, playlist, row, plays } = setup();
  const usual = playlist('Usual');
  const s = screen(branches[0], usual), t = screen(branches[1], usual);
  assert.throws(() => MS.updateScreen(db, mkt, s.id, { closed_from: '01:00' }), /Times are written/);
  assert.throws(() => MS.updateScreen(db, mkt, s.id, { closed_from: '01:00', closed_to: '01:00' }), /must be different/);
  assert.throws(() => MS.setClosedMany(db, own, { screen_ids: [s.id], closed_from: '01:00', closed_to: '06:00' }), (e) => e.status === 403);
  assert.throws(() => MS.setClosedMany(db, mkt, { screen_ids: [], closed_from: '01:00', closed_to: '06:00' }), /at least one screen/);
  MS.setClosedMany(db, mkt, { screen_ids: [s.id, t.id], closed_from: '01:00', closed_to: '06:00' });
  MS.updateScreen(db, mkt, t.id, { closed_from: '', closed_to: '' });
  assert.equal(row(t.id).closed_from, null, 'taken away again on one of them');
  MS.updateScreen(db, mkt, s.id, { name: 'Counter' });
  assert.equal(row(s.id).closed_from, '01:00', 'another edit leaves the closed hours alone');

  assert.deepEqual(plays(s.id, at('2099-01-05', '03:00')), { playlist_id: null, from: null, name: null, closed: true });
  assert.equal(plays(s.id, at('2099-01-05', '06:00')).playlist_id, usual, 'open again at the end time');
  assert.equal(plays(t.id, at('2099-01-05', '03:00')).playlist_id, usual);
  const feed = MS.feedBody(db, row(s.id));
  assert.deepEqual(feed.closed, { start_time: '01:00', end_time: '06:00' });
  assert.equal(MS.feedBody(db, row(t.id)).closed, undefined);

  // the moment the last closed hours ended
  assert.equal(T.openSince(row(t.id), riyadhMs('2099-01-05', '12:00')), 0);
  assert.equal(T.openSince(row(s.id), riyadhMs('2099-01-05', '03:00')), null);
  assert.equal(T.openSince(row(s.id), riyadhMs('2099-01-05', '12:00')), riyadhMs('2099-01-05', '06:00'));
  assert.equal(T.openSince(row(s.id), riyadhMs('2099-01-05', '00:30')), riyadhMs('2099-01-04', '06:00'), 'before closing, the opening of the day before');
  MS.updateScreen(db, mkt, t.id, { closed_from: '23:00', closed_to: '05:00' });
  assert.equal(T.openSince(row(t.id), riyadhMs('2099-01-05', '02:00')), null, 'past midnight');
  assert.equal(T.openSince(row(t.id), riyadhMs('2099-01-05', '22:00')), riyadhMs('2099-01-05', '05:00'));
  MS.updateScreen(db, mkt, t.id, { closed_from: '', closed_to: '' });

  // both screens were last heard at 00:50; s closes at 01:00
  const heard = riyadhMs('2099-01-05', '00:50');
  for (const x of [s, t]) db.prepare('UPDATE ms_screens SET last_seen_at=? WHERE id=?').run(new Date(heard).toISOString(), x.id);
  assert.equal(W.stateOf(row(s.id), null, null, riyadhMs('2099-01-05', '03:00')).state, 'closed');
  assert.equal(W.stateOf(row(t.id), null, null, riyadhMs('2099-01-05', '03:00')).state, 'offline');
  assert.equal(W.stateOf(row(s.id), null, null, riyadhMs('2099-01-05', '06:05')).state, 'offline', 'after opening it is offline like any other');
  const bell = (u) => db.prepare("SELECT body FROM notifications WHERE user_id=? AND link='#/menu-screens' ORDER BY id").all(u.id).map((n) => n.body);
  assert.deepEqual(W.watch(db, { nowMs: riyadhMs('2099-01-05', '03:00') }), { offline: 1, back: 0 }, 'only the screen without closed hours');
  assert.equal(bell(adm).length, 1);
  assert.ok(!bell(adm)[0].includes(`Screen ${s.slot} (Counter)`));
  assert.deepEqual(W.watch(db, { nowMs: riyadhMs('2099-01-05', '06:19') }), { offline: 0, back: 0 }, 'twenty minutes from opening, not from the last word');
  assert.deepEqual(W.watch(db, { nowMs: riyadhMs('2099-01-05', '06:20') }), { offline: 1, back: 0 });
  assert.ok(bell(adm)[1].includes('(Counter)'));
  // the next night the alert is taken back while it is closed, and comes again the morning after if it is still silent
  assert.deepEqual(W.watch(db, { nowMs: riyadhMs('2099-01-06', '01:00') }), { offline: 0, back: 1 });
  assert.deepEqual(W.watch(db, { nowMs: riyadhMs('2099-01-06', '06:20') }), { offline: 1, back: 0 });
});

test('Planning over the real server: the office routes work, a branch account is kept out', async (t) => {
  const { server, db } = createServer({ dbFile: ':memory:', timers: false });
  await new Promise((r) => { server.listen(0, '127.0.0.1', r); });
  t.after(() => new Promise((r) => { server.close(() => { db.close(); r(); }); }));
  const base = `http://127.0.0.1:${server.address().port}`;
  const tag = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const branch = db.prepare('SELECT id FROM branches WHERE active=1 ORDER BY id LIMIT 1').get();
  const hash = hashPassword('Plan-Pass-73k');
  for (const [role, name, bid] of [['MARKETING', 'mkt', null], ['BRANCH', 'br', branch.id]]) {
    db.prepare('INSERT INTO users (name, email, password_hash, role, branch_id, must_change_password) VALUES (?,?,?,?,?,0)').run(`TEST ${name}`, `${name}-${tag}`, hash, role, bid);
  }
  const login = async (name) => (await (await fetch(`${base}/api/app/login`, { method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: `${name}-${tag}`, password: 'Plan-Pass-73k' }) })).json()).token;
  const call = async (token, method, path, body) => {
    const r = await fetch(base + path, { method, headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
    return { status: r.status, json: await r.json().catch(() => null) };
  };
  const mkt = await login('mkt'), br = await login('br');
  const used = new Set(db.prepare('SELECT slot FROM ms_screens WHERE branch_id=?').all(branch.id).map((r) => r.slot));
  const made = (await call(mkt, 'POST', '/api/menu-screens/screens', { branch_ids: [branch.id], slots: [[1, 2, 3, 4, 5, 6, 7, 8, 9].find((n) => !used.has(n))] })).json.made[0];
  const pl = (await call(mkt, 'POST', '/api/menu-screens/playlists', { name: `Offer ${tag}`, items: [] })).json.id;

  const g = await call(mkt, 'POST', '/api/menu-screens/groups', { name: `Group ${tag}`, screen_ids: [made.id] });
  assert.equal(g.status, 200);
  assert.equal((await call(mkt, 'PUT', `/api/menu-screens/groups/${g.json.id}`, { name: `Group B ${tag}`, screen_ids: [made.id] })).status, 200);
  const c = await call(mkt, 'POST', '/api/menu-screens/campaigns', { name: 'Offer', playlist_id: pl, group_ids: [g.json.id], priority: 3 });
  assert.equal(c.status, 200);
  assert.equal((await call(mkt, 'POST', '/api/menu-screens/closed-many', { screen_ids: [made.id], closed_from: '01:00', closed_to: '06:00' })).json.changed, 1);
  assert.equal((await call(mkt, 'POST', '/api/menu-screens/default-playlist', { playlist_id: pl })).status, 200);
  const plan = (await call(mkt, 'GET', '/api/menu-screens/plan')).json;
  assert.equal(plan.campaigns.find((x) => x.id === c.json.id).screens, 1);
  assert.equal(plan.groups.find((x) => x.id === g.json.id).name, `Group B ${tag}`);
  const list = (await call(mkt, 'GET', '/api/menu-screens')).json.screens.find((s) => s.id === made.id);
  assert.equal(list.closed_from, '01:00');
  assert.equal(list.campaigns, 1);
  assert.equal((await call(mkt, 'POST', `/api/menu-screens/campaigns/${c.json.id}/switch`, { active: false })).status, 200);
  assert.equal((await call(mkt, 'POST', `/api/menu-screens/campaigns/${c.json.id}/remove`)).status, 200);
  assert.equal((await call(mkt, 'POST', `/api/menu-screens/groups/${g.json.id}/remove`)).status, 200);

  for (const [method, path] of [['GET', '/api/menu-screens/plan'], ['POST', '/api/menu-screens/groups'], ['POST', '/api/menu-screens/campaigns'],
    ['POST', '/api/menu-screens/closed-many'], ['POST', '/api/menu-screens/default-playlist']]) {
    assert.equal((await call(br, method, path, method === 'GET' ? undefined : {})).status, 403, `${method} ${path}`);
  }
});
