'use strict';
// The play log (src/msplays.js): players send a day's totals so far, the ERP keeps the highest and shows what played
// where, how many times and for how long.
const test = require('node:test');
const assert = require('node:assert/strict');
const { openDb } = require('../src/db');
const { createServer } = require('../src/server');
const { hashPassword, hashToken } = require('../src/crypto');
const MS = require('../src/menuscreens');
const MSP = require('../src/msplan');
const MSU = require('../src/msurgent');
const TV = require('../src/mstv');
const MSL = require('../src/msplays');

const NOON = Date.parse('2027-01-03T09:00:00Z');   // Sunday 3 January 2027, 12:00 in Riyadh
const at = { nowMs: NOON };
const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...new Array(60).fill(1)]);

async function setup() {
  const { db } = openDb(':memory:');
  if (!db.isPostgres) db.uploadsDir = require('node:fs').mkdtempSync(require('node:path').join(require('node:os').tmpdir(), 'msplays-test-'));
  const tag = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const person = (role) => { db.prepare('INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)').run(`TEST ${role}`, `${role}-${tag}`, 'x', role); return db.prepare('SELECT * FROM users WHERE email=?').get(`${role}-${tag}`); };
  const mkt = person('MARKETING'), cfo = person('CFO');
  const branches = db.prepare('SELECT id, branch_name FROM branches WHERE active=1 ORDER BY id LIMIT 2').all();
  const made = MS.addScreens(db, mkt, { branch_ids: branches.map((b) => b.id), slots: [8] }).made;
  const file = async (title) => {
    const m = await MS.startUpload(db, mkt, { title, mime: 'image/png', size: png.length }, null);
    await MS.addPart(db, mkt, m.id, 0, { data: `data:image/png;base64,${png.toString('base64')}` }, null);
    return m.id;
  };
  const a = await file('Burger'), b = await file('Drinks');
  const list = MS.savePlaylist(db, mkt, null, { name: 'Menu', items: [{ media_id: a, seconds: 10 }, { media_id: b, seconds: 10 }] }).id;
  return { db, mkt, cfo, branches, made, a, b, list, tag };
}
const line = (over) => ({ d: '2027-01-03', p: 0, m: 0, c: 0, u: 0, n: 1, s: 10, a: '2027-01-03T06:00:00.000Z', z: '2027-01-03T08:00:00.000Z', ...over });

test('Play log: totals grow and never count twice; what cannot be right is left out', async () => {
  const { db, mkt, cfo, made, a, b, list } = await setup();
  const sc = made[0].id;
  assert.equal(MSL.record(db, sc, 'd1', [line({ p: list, m: a, n: 5, s: 50 }), line({ p: list, m: b, n: 4, s: 40 })], at), 2);
  MSL.record(db, sc, 'd1', [line({ p: list, m: a, n: 5, s: 50 })], at);                                       // sent twice
  MSL.record(db, sc, 'd1', [line({ p: list, m: a, n: 9, s: 90, a: '2027-01-03T07:00:00.000Z', z: '2027-01-03T08:30:00.000Z' })], at); // grown
  MSL.record(db, sc, 'd1', [line({ p: list, m: a, n: 6, s: 60 })], at);                                       // an older one arrives late
  MSL.record(db, sc, 'd2', [line({ p: list, m: a, n: 1, s: 10 })], at);                                       // another TV on the same screen counts from zero
  const r = MSL.report(db, mkt, { from: '2027-01-03', to: '2027-01-03' }, at);
  assert.deepEqual(r.rows.map((x) => [x.name, x.kind, x.plays, x.seconds, x.screens]), [['Burger', 'IMAGE', 10, 100, 1], ['Drinks', 'IMAGE', 4, 40, 1]]);
  assert.equal(r.rows[0].first_at, '2027-01-03T06:00:00.000Z');
  assert.equal(r.rows[0].last_at, '2027-01-03T08:30:00.000Z');
  assert.deepEqual([r.total.plays, r.total.seconds, r.total.screens, r.total.days], [14, 140, 1, 1]);
  const count = () => db.prepare('SELECT COUNT(*) n FROM ms_plays WHERE screen_id=?').get(sc).n;
  const had = count();
  for (const wrong of [{ d: '2027-02-31' }, { d: 'x' }, { d: '2027-01-06' }, { d: '2026-10-01' }, { m: 99999999 }, { p: 99999999 }, { u: 99999999, m: 0 }, { m: 0 }, { n: -1 }, { n: 1.5 }, { s: 999999 }, { s: 'x' }, { c: 'y' }]) {
    MSL.record(db, sc, 'd1', [line({ p: list, m: b, d: '2027-01-02', ...wrong })], at);
  }
  MSL.record(db, sc, 'd1', [null, 7, 'x'], at); MSL.record(db, sc, 'd1', 'x', at);
  assert.equal(count(), had);
  // a moment that does not belong to the day is not kept, the line is
  MSL.record(db, sc, 'd1', [line({ p: list, m: b, d: '2027-01-02', a: '1970-01-01T00:00:00Z', z: 'x' })], at);
  assert.deepEqual({ ...db.prepare("SELECT first_at, last_at FROM ms_plays WHERE day='2027-01-02' AND screen_id=?").get(sc) }, { first_at: null, last_at: null });
  assert.throws(() => MSL.report(db, cfo, {}, at), /administrator or marketing/);
  assert.throws(() => MSL.detail(db, cfo, {}, at), /administrator or marketing/);
  assert.throws(() => MSL.report(db, mkt, { from: '2027-01-04', to: '2027-01-03' }, at), /after the last day/);
  assert.throws(() => MSL.report(db, mkt, { from: '2026-01-04', to: '2027-01-03' }, at), /at most 92 days/);
  assert.throws(() => MSL.report(db, mkt, { from: 'x' }, at), /Invalid date/);
  // kept a little over a year
  assert.equal(MSL.prune(db, { nowMs: NOON + 100 * 864e5 }), 0);
  assert.ok(MSL.prune(db, { nowMs: NOON + 401 * 864e5 }) >= had);
  assert.equal(count(), 0);
  db.close();
});

test('Play log: by reason, by screen and by day, one branch, and every line for Excel; names outlive a deleted campaign', async () => {
  const { db, mkt, branches, made, a, b, list } = await setup();
  const [s1, s2] = made.map((m) => m.id);
  const camp = MSP.saveCampaign(db, mkt, null, { name: 'Ramadan', playlist_id: list, everywhere: true, priority: 2, days: '0123456' }).id;
  const gone = MSP.saveCampaign(db, mkt, null, { name: 'Old offer', playlist_id: list, everywhere: true, priority: 1, days: '0123456' }).id;
  MSU.send(db, mkt, { kind: 'TEXT', title: 'Closed today', body: '', minutes: 60, everywhere: true });
  const urgent = db.prepare('SELECT MAX(id) id FROM ms_urgent').get().id;
  MSL.record(db, s1, 'd1', [line({ p: list, m: a, n: 5, s: 50 }), line({ p: list, m: a, c: camp, n: 3, s: 30 }), line({ p: list, m: b, c: gone, n: 2, s: 20 }), line({ u: urgent, n: 1, s: 600 })], at);
  MSL.record(db, s2, 'd2', [line({ d: '2027-01-02', p: list, m: a, n: 7, s: 70 })], at);
  MSP.removeCampaign(db, mkt, gone);
  const week = (q) => MSL.report(db, mkt, q, at);
  assert.deepEqual([week({}).from, week({}).to], ['2026-12-28', '2027-01-03']);
  assert.deepEqual(week({ by: 'why' }).rows.map((r) => [r.kind, r.name, r.plays, r.seconds]), [['URGENT', 'Closed today', 1, 600], ['USUAL', '', 12, 120], ['CAMPAIGN', 'Ramadan', 3, 30], ['CAMPAIGN', 'Old offer', 2, 20]]);
  assert.deepEqual(week({ by: 'file' }).rows.map((r) => [r.kind, r.name, r.plays, r.screens]), [['TEXT', 'Closed today', 1, 1], ['IMAGE', 'Burger', 15, 2], ['IMAGE', 'Drinks', 2, 1]]);
  assert.deepEqual(week({ by: 'day' }).rows.map((r) => [r.day, r.plays]), [['2027-01-03', 11], ['2027-01-02', 7]]);
  const screens = week({ by: 'screen' }).rows;
  assert.deepEqual([s1, s2].map((id) => screens.find((r) => r.screen_id === id).plays), [11, 7]);
  // one campaign, one file, one branch; a screen that reported nothing is listed with zeros
  const only = week({ by: 'screen', campaign_id: String(camp) }).rows;
  assert.equal(only.find((r) => r.screen_id === s1).seconds, 30);
  assert.equal(only.find((r) => r.screen_id === s2).plays, 0);
  assert.equal(week({ media_id: String(a), usual: '1' }).total.plays, 12);
  assert.equal(week({ urgent_id: String(urgent) }).total.seconds, 600);
  assert.equal(week({ branch_id: String(branches[1].id) }).total.plays, 7);
  const d = MSL.detail(db, mkt, {}, at).rows;
  assert.equal(d.length, 5);
  assert.deepEqual([d[0].day, d[0].branch_name, d[0].file, d[0].playlist, d[0].plays], ['2027-01-02', branches[1].branch_name, 'Burger', 'Menu', 7]);
  assert.ok(d.some((r) => r.campaign === 'Old offer') && d.some((r) => r.urgent === 'Closed today' && !r.file));
  db.close();
});

test('Play log: a linked TV sends it with its report, a website player on its own; nobody else can', async () => {
  const { db, mkt, made, a, list, tag } = await setup();
  const today = MS.riyadhNow().day;
  const start = TV.pairStart(db, { model: 'TCL' }, 'net-1');
  await TV.linkTv(db, mkt, made[0].id, { code: start.code }, null);
  const token = hashToken(TV.pairCheck(db, hashToken(start.key)).token);
  const mine = [line({ d: today, p: list, m: a, n: 3, s: 30, a: null, z: null })];
  assert.equal((await TV.beat(db, token, {}, null)).plays_ok, undefined);
  assert.equal((await TV.beat(db, token, {}, null, { plays: mine })).plays_ok, true);
  await assert.rejects(() => TV.beat(db, 'wrong', {}, null, { plays: mine }), /not linked/);
  // a screen that was switched off meanwhile did play this
  db.prepare('UPDATE ms_screens SET active=0 WHERE id=?').run(made[0].id);
  await assert.rejects(() => TV.beat(db, token, {}, null, { plays: [{ ...mine[0], n: 4 }] }), /switched off/);
  assert.equal(MSL.report(db, mkt, {}).total.plays, 4);
  db.prepare('UPDATE ms_screens SET active=1 WHERE id=?').run(made[0].id);
  // the website player
  const user = db.prepare('SELECT u.* FROM users u JOIN ms_screens s ON s.user_id=u.id WHERE s.id=?').get(made[1].id);
  assert.deepEqual(MSL.fromBrowser(db, user, { source: 'abcdef0123456789', screen: made[1].id, plays: mine }), { plays_ok: true });
  // a browser that played another screen before still holds that one's totals: they are not taken for this one
  const before = db.prepare('SELECT COUNT(*) n FROM ms_plays').get().n;
  assert.deepEqual(MSL.fromBrowser(db, user, { source: 'fedcba9876543210', screen: made[0].id, plays: mine }), { plays_ok: false });
  assert.deepEqual(MSL.fromBrowser(db, user, { source: 'fedcba9876543210', plays: mine }), { plays_ok: false });
  assert.equal(db.prepare('SELECT COUNT(*) n FROM ms_plays').get().n, before);
  assert.throws(() => MSL.fromBrowser(db, user, { source: '<x>', plays: mine }), /Invalid report/);
  assert.throws(() => MSL.fromBrowser(db, mkt, { source: 'abcdef0123456789', plays: mine }), /not a menu screen/);
  assert.equal(MSL.report(db, mkt, {}).total.screens, 2);
  db.close();

  // over the network: the routes and who may use them
  const { server, db: d2 } = createServer({ dbFile: ':memory:', timers: false });
  await new Promise((ok) => server.listen(0, ok));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const call = async (method, path, key, body) => { const r = await fetch(base + path, { method, headers: { 'Content-Type': 'application/json', ...(key ? { Authorization: `Bearer ${key}` } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) }); return { status: r.status, body: await r.json() }; };
    d2.prepare("INSERT INTO users (name, email, password_hash, role) VALUES ('TEST Marketing', ?, ?, 'MARKETING')").run(`net-${tag}`, hashPassword('Plays-Pass-91x'));
    const key = (await call('POST', '/api/app/login', null, { email: `net-${tag}`, password: 'Plays-Pass-91x' })).body.token;
    const got = await call('GET', '/api/menu-screens/plays?by=screen', key);
    assert.equal(got.status, 200); assert.equal(got.body.by, 'screen');
    assert.equal((await call('GET', '/api/menu-screens/plays/detail', key)).status, 200);
    assert.equal((await call('GET', '/api/menu-screens/plays')).status, 401);
    assert.equal((await call('POST', '/api/screen/plays', key, { source: 'abcdef0123456789', plays: [] })).status, 403);
    assert.equal((await call('POST', '/api/tv/beat', 'a'.repeat(64), { plays: [] })).status, 401);
  } finally { await new Promise((ok) => server.close(ok)); }
});
