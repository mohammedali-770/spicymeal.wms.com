'use strict';
// Publishing planned Instagram posts by themselves (src/igpublish.js), against a stand-in for Meta and for the file storage.
const test = require('node:test');
const assert = require('node:assert/strict');
const { openDb } = require('../src/db');
const S = require('../src/services');
const IG = require('../src/instagram');
const P = require('../src/igpublish');
const NET = require('../src/socialnet');
const MSS = require('../src/msstore');
const { fakeStorage, BASE, KEY } = require('./msfake');

const ENV = { CRON_SECRET: 'test-cron', INSTAGRAM_APP_ID: '1', INSTAGRAM_APP_SECRET: 's', INSTAGRAM_LOGIN_CONFIG_ID: 'c' };
/** A JPEG as far as its size goes. */
const jpeg = (w, h, extra = 100) => { const b = Buffer.alloc(extra + 21); b.set([0xff, 0xd8, 0xff, 0xc0, 0, 17, 8, h >> 8, h & 255, w >> 8, w & 255]); return b; };
const box = (type, ...body) => { const d = Buffer.concat(body.map((x) => (Buffer.isBuffer(x) ? x : Buffer.from(x)))); const h = Buffer.alloc(8); h.writeUInt32BE(d.length + 8, 0); h.write(type, 4, 'latin1'); return Buffer.concat([h, d]); };
const u32 = (...v) => { const b = Buffer.alloc(v.length * 4); v.forEach((x, i) => b.writeUInt32BE(x, i * 4)); return b; };
/** An MP4 with its index at the end, the way phones write it; the one piece of picture starts with "PIECE". */
function phoneVideo(fill = 50) {
  const ftyp = box('ftyp', 'isom0000'), mdat = box('mdat', 'PIECE', Buffer.alloc(fill, 7));
  return Buffer.concat([ftyp, mdat, box('moov', box('trak', box('mdia', box('minf', box('stbl', box('stco', u32(0, 1, ftyp.length + 8)))))))]);
}

/** Meta: containers become FINISHED at once unless `state` says otherwise; `on(name, call)` can answer instead. */
function meta() {
  const m = { calls: [], posted: [], state: 'FINISHED', states: {}, n: 100, on: () => null, permission: true };
  const json = (status, b) => new Response(JSON.stringify(b), { status, headers: { 'Content-Type': 'application/json' } });
  m.fetch = async (url, init = {}) => {
    const u = new URL(url), path = u.pathname.replace('/v27.0', ''), body = init.body ? JSON.parse(init.body) : null;
    assert.equal(init.headers.Authorization, 'Bearer tok');
    const name = path.endsWith('/media_publish') ? 'publish' : path.endsWith('/media') ? 'container' : path.endsWith('/content_publishing_limit') ? 'quota' : u.searchParams.get('fields') === 'permalink' ? 'permalink' : 'state';
    const c = { name, path, body }; m.calls.push(c);
    const own = m.on(name, c, json); if (own) return own;
    if (name === 'quota') return m.permission ? json(200, { data: [{ quota_usage: 0 }] }) : json(400, { error: { code: 10, message: 'Application does not have permission for this action' } });
    if (name === 'container') return json(200, { id: String(m.n += 1) });
    if (name === 'state') return json(200, { status_code: m.states[path.slice(1)] || m.state });
    if (name === 'publish') { m.posted.push(body.creation_id); m.states[body.creation_id] = 'PUBLISHED'; return json(200, { id: `m${body.creation_id}` }); }
    return json(200, { permalink: `https://www.instagram.com/p/TEST${path.slice(2)}/` });
  };
  m.names = () => m.calls.map((c) => c.name);
  return m;
}
function setup() {
  const { db } = openDb(':memory:');
  const email = `mkt-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  db.prepare("INSERT INTO users (name, email, password_hash, role) VALUES ('TEST Marketing', ?, 'x', 'MARKETING')").run(email);
  const mkt = db.prepare('SELECT * FROM users WHERE email=?').get(email), cfo = db.prepare("SELECT * FROM users WHERE role='CFO'").get();
  db.prepare("INSERT INTO social_accounts (platform, external_id, name, token_enc, active, connected_by, connected_at) VALUES ('INSTAGRAM', '900', 'test', ?, 1, ?, ?)").run(NET.seal(db, 'tok', ENV), mkt.id, S.now());
  const fake = fakeStorage(), store = MSS.client({ url: BASE, key: KEY, fetchImpl: fake.fetchImpl }), m = meta();
  const o = { fetchImpl: m.fetch, env: ENV, store };
  const post = (kind, more = {}) => IG.savePost(db, mkt, null, { plan_day: S.today(), kind, theme: 'PRODUCT', title: `TEST ${kind}`, caption_ar: 'تجربة', caption_en: 'TEST caption', hashtags: '#تجربة', ...more });
  const add = async (p, buf, mime = 'image/jpeg', more = {}) => {
    const u = await P.startFile(db, mkt, p.id, { mime, size: buf.length, ...more }, store);
    for (let n = 0; n < u.parts; n += 1) await P.addPart(db, mkt, u.id, n, { data: buf.subarray(n * u.part_size, (n + 1) * u.part_size).toString('base64') }, store);
    await P.finish(db, mkt, u.id, store);
    return u.id;
  };
  const row = (p) => P.planOf(db, p.id), get = (p) => db.prepare('SELECT * FROM ig_posts WHERE id=?').get(p.id);
  // time passes: what was due in `ms` is due now
  const later = (p, ms) => { const r = row(p), back = (t) => (t ? new Date(Date.parse(t) - ms).toISOString() : t); db.prepare('UPDATE ig_publish SET publish_at=?, next_at=?, made_at=?, sent_at=? WHERE post_id=?').run(back(r.publish_at), back(r.next_at), back(r.made_at), back(r.sent_at), p.id); };
  const said = () => db.prepare('SELECT title, body FROM notifications WHERE user_id=? ORDER BY id').all(mkt.id).map((x) => ({ ...x }));
  return { db, mkt, cfo, fake, store, m, o, post, add, row, get, later, said, run: () => P.minute(db, o), at: (h) => new Date(Date.now() + h * 3600e3).toISOString() };
}

test('instagram publishing: a photo is handed over in the hour before its time and published at its time, once', async () => {
  const { db, mkt, m, o, post, add, row, get, later, said, run, at } = setup();
  const p = post('PHOTO');
  await add(p, jpeg(1080, 1350));
  const when = at(5);
  const s = await P.schedule(db, mkt, p.id, { at: when }, o);
  assert.equal(s.publish.state, 'SCHEDULED'); assert.equal(get(p).status, 'READY');
  assert.equal(get(p).plan_day, new Date(Date.parse(when) + 3 * 3600e3).toISOString().slice(0, 10), 'the plan shows the Riyadh day it goes out');
  assert.equal(await run(), 0); assert.deepEqual(m.names(), ['quota'], 'nothing is sent hours before');
  later(p, 4.5 * 3600e3); await run();
  assert.equal(row(p).state, 'READY'); assert.deepEqual(m.posted, []);
  const c = m.calls.find((x) => x.name === 'container').body;
  assert.equal(c.caption, 'تجربة\n\n#تجربة'); assert.match(c.image_url, /^https:\/\/erp-test\.supabase\.co\/storage\/v1\/object\/sign\/.+file\.jpg\?token=/);
  await run(); assert.deepEqual(m.posted, [], 'ready, and still waiting for its time');
  later(p, 3600e3); await run();
  assert.equal(m.posted.length, 1); assert.equal(row(p).state, 'DONE');
  assert.deepEqual([get(p).status, get(p).posted_at, get(p).post_url], ['POSTED', S.today(), `https://www.instagram.com/p/TEST${`m${m.posted[0]}`.slice(1)}/`]);
  assert.deepEqual(said(), [{ title: 'An Instagram post was published', body: 'TEST PHOTO' }]);
  later(p, 3600e3); await run(); assert.equal(m.posted.length, 1);
  await assert.rejects(P.schedule(db, mkt, p.id, { now: true }, o), /already published/);
  assert.equal(IG.savePost(db, mkt, p.id, { likes: 5 }).likes, 5, 'its numbers are still recorded by hand');
});

test('instagram publishing: carousel, reel and story are asked for the way Instagram wants them', async () => {
  const { db, mkt, m, o, post, add, row, run } = setup();
  const c = post('CAROUSEL');
  const a = await add(c, jpeg(1080, 1080)), b = await add(c, phoneVideo(), 'video/mp4', { seconds: 10 });
  P.orderFiles(db, mkt, c.id, { order: [b, a] });
  await P.schedule(db, mkt, c.id, { now: true, english: true }, o);
  await run(); await run();
  const made = m.calls.filter((x) => x.name === 'container').map((x) => x.body);
  assert.equal(made.length, 3);
  assert.equal(made[0].media_type, 'VIDEO'); assert.equal(made[0].is_carousel_item, true); assert.equal(made[0].caption, undefined); assert.ok(made[1].image_url);
  assert.deepEqual(made[2], { media_type: 'CAROUSEL', children: '101,102', caption: 'تجربة\n\nTEST caption\n\n#تجربة' });
  assert.deepEqual(m.posted, ['103']); assert.equal(row(c).state, 'DONE');
  m.calls.length = 0;
  const r = post('REEL'), s = post('STORY');
  await add(r, phoneVideo(), 'video/quicktime', { seconds: 20 }); await add(s, jpeg(1080, 1920));
  await P.schedule(db, mkt, r.id, { now: true }, o); await P.schedule(db, mkt, s.id, { now: true }, o);
  await run();
  const two = m.calls.filter((x) => x.name === 'container').map((x) => x.body);
  assert.equal(two[0].media_type, 'REELS'); assert.match(two[0].video_url, /file\.mov/);
  assert.equal(two[1].media_type, 'STORIES'); assert.equal(two[1].caption, undefined);
  assert.equal(m.posted.length, 3);
});

test('instagram publishing: an answer that got lost never makes a second post', async () => {
  const { db, mkt, m, o, post, add, row, get, later, run, said } = setup();
  const lost = async (arrives) => {
    const p = post('PHOTO'); await add(p, jpeg(1000, 1000)); await P.schedule(db, mkt, p.id, { now: true }, o);
    m.on = (name, c) => { if (name !== 'publish') return null; if (arrives) { m.posted.push(c.body.creation_id); m.states[c.body.creation_id] = 'PUBLISHED'; } throw new TypeError('timeout'); };
    await run(); assert.equal(row(p).state, 'PUBLISHING');
    m.on = () => null;
    return p;
  };
  const one = await lost(true);
  later(one, 61e3); await run();
  assert.equal(row(one).state, 'DONE'); assert.equal(get(one).status, 'POSTED'); assert.equal(get(one).post_url, null); assert.equal(m.posted.length, 1);
  // it never reached Instagram: sent again, but only after some minutes
  const two = await lost(false);
  later(two, 61e3); await run(); assert.equal(row(two).state, 'PUBLISHING');
  later(two, 180e3); await run(); await run();
  assert.equal(row(two).state, 'DONE'); assert.equal(m.posted.length, 2);
  // nobody can say: a person looks
  const three = await lost(false);
  m.on = () => { throw new TypeError('timeout'); };
  later(three, 21 * 60e3); await run();
  assert.equal(row(three).state, 'FAILED'); assert.match(row(three).error, /Look at Instagram/);
  assert.equal(said().at(-1).title, 'An Instagram post was not published');
  assert.throws(() => IG.savePost(db, { role: 'CFO' }, three.id, {}), /administrator or marketing/);
});

test('instagram publishing: two servers at the same minute publish once; a post taken off the schedule stays off', async () => {
  const { db, mkt, m, o, post, add, row, later, run, at } = setup();
  const p = post('PHOTO'); await add(p, jpeg(1000, 1000)); await P.schedule(db, mkt, p.id, { now: true }, o);
  await Promise.all([run(), run(), run()]);
  assert.equal(m.posted.length, 1);
  const q = post('PHOTO'); const file = await add(q, jpeg(1000, 1000)); await P.schedule(db, mkt, q.id, { at: at(2) }, o);
  assert.throws(() => IG.savePost(db, mkt, q.id, { caption_ar: 'TEST other' }), /Take it off the schedule/);
  assert.equal(IG.savePost(db, mkt, q.id, { notes: 'TEST note' }).notes, 'TEST note');
  await assert.rejects(P.removeFile(db, mkt, file, o.store), /Take it off the schedule/);
  later(q, 1.5 * 3600e3);
  m.on = (name) => { if (name === 'container') P.unschedule(db, mkt, q.id); return null; };   // while the file is being handed over
  await run(); m.on = () => null; await run();
  assert.equal(row(q), undefined); assert.equal(m.posted.length, 1);
  assert.equal(IG.savePost(db, mkt, q.id, { caption_ar: 'TEST other' }).caption_ar, 'TEST other');
});

test('instagram publishing: refusals are told, busy answers are tried again, a post that is far too late waits for a person', async () => {
  const { db, mkt, m, o, post, add, row, later, run, at } = setup();
  const go = async (h) => { const p = post('PHOTO'); await add(p, jpeg(1000, 1000)); await P.schedule(db, mkt, p.id, h ? { at: at(h) } : { now: true }, o); return p; };
  const bad = await go(); m.state = 'ERROR'; await run();
  assert.equal(row(bad).state, 'FAILED'); assert.match(row(bad).error, /could not use the file/); m.state = 'FINISHED';
  await P.schedule(db, mkt, bad.id, { now: true }, o); await run(); assert.equal(row(bad).state, 'DONE', 'it can be scheduled again');
  const wait = await go(); m.on = (n, c, json) => (n === 'container' ? json(400, { error: { code: 4, message: 'limit' } }) : null);
  await run(); assert.equal(row(wait).state, 'SCHEDULED'); m.on = () => null; later(wait, 61e3); await run(); assert.equal(row(wait).state, 'DONE');
  const old = await go(1); later(old, 5 * 3600e3); const before = m.posted.length; await run();
  assert.equal(row(old).state, 'FAILED'); assert.match(row(old).error, /3 hours ago/); assert.equal(m.posted.length, before);
  const slow = await go(); m.on = (n, c, json) => (n === 'state' ? json(200, { status_code: 'EXPIRED' }) : null); await run();
  assert.equal(row(slow).state, 'SCHEDULED', 'a container that ran out is made again'); m.on = () => null; await run(); assert.equal(row(slow).state, 'DONE');
  m.permission = false;
  const p = post('PHOTO'); await add(p, jpeg(1000, 1000));
  await assert.rejects(P.schedule(db, mkt, p.id, { now: true }, o), /not allowed the ERP to publish/);
  assert.equal(row(p), undefined);
  db.prepare('UPDATE social_accounts SET active=0').run();
  await assert.rejects(P.schedule(db, mkt, p.id, { now: true }, o), /not connected/);
});

test('instagram publishing: what does not fit is refused before anything is scheduled', async () => {
  const { db, mkt, cfo, fake, store, o, post, add, at } = setup();
  const p = post('PHOTO');
  await assert.rejects(P.startFile(db, cfo, p.id, {}, store), /administrator or marketing/);
  await assert.rejects(P.schedule(db, cfo, p.id, { now: true }, o), /administrator or marketing/);
  await assert.rejects(P.startFile(db, mkt, p.id, { mime: 'image/jpeg', size: 5 }, null), /file storage is not set up/);
  await assert.rejects(P.startFile(db, mkt, p.id, { mime: 'image/png', size: 5 }, store), /Choose a picture/);
  await assert.rejects(P.startFile(db, mkt, p.id, { mime: 'video/mp4', size: 5 }, store), /change its type to Reel/);
  await assert.rejects(P.startFile(db, mkt, post('REEL').id, { mime: 'video/mp4', size: 51 * 1048576 }, store), /50 MB/);
  await assert.rejects(P.startFile(db, mkt, post('STORY').id, { mime: 'video/mp4', size: 5, seconds: 61 }, store), /60 seconds/);
  await assert.rejects(add(p, jpeg(1000, 2000)), /4:5/);
  await assert.rejects(add(p, Buffer.from('not a picture at all')), /Choose a picture/);
  await assert.rejects(P.schedule(db, mkt, p.id, { now: true }, o), /Add the picture/);
  await add(p, jpeg(1000, 1000)); assert.equal(P.forPost(db, mkt, p.id).files.length, 1, 'a refused file does not stand in the way of the next one');
  await P.removeFile(db, mkt, P.forPost(db, mkt, p.id).files[0].id, store);
  const p2 = post('PHOTO', { caption_ar: 'TEST price [..] SAR' }); await add(p2, jpeg(1000, 1000));
  await assert.rejects(add(p2, jpeg(1000, 1000)), /already has its file/);
  await assert.rejects(P.schedule(db, mkt, p2.id, { now: true }, o), /to fill in/);
  IG.savePost(db, mkt, p2.id, { caption_ar: 'TEST', hashtags: '#a '.repeat(31) });
  await assert.rejects(P.schedule(db, mkt, p2.id, { now: true }, o), /30 hashtags/);
  IG.savePost(db, mkt, p2.id, { hashtags: '' });
  await assert.rejects(P.schedule(db, mkt, p2.id, { at: at(-1) }, o), /still to come/);
  await assert.rejects(P.schedule(db, mkt, p2.id, { at: '2027-01-01T10:00' }, o), /day and time/, 'a time without its zone is not guessed');
  const f = P.forPost(db, mkt, p2.id).files[0];
  assert.equal((await P.getFile(db, mkt, f.id, store)).mime, 'image/jpeg');
  await P.removeFile(db, mkt, f.id, store);
  assert.equal(fake.objects.size, 0, 'what was removed or refused is gone from the storage');
});

test('instagram publishing: a big video arrives in parts, and its index is moved to the front', async () => {
  const { db, mkt, fake, store, post, add } = setup();
  const r = post('REEL'), v = phoneVideo(P.PART + 1000);
  const id = await add(r, v, 'video/mp4', { seconds: 12 });
  const [name, kept] = [...fake.objects.entries()][0];
  assert.equal(fake.objects.size, 1, 'the parts are gone'); assert.match(name, /file\.mp4$/); assert.equal(kept.length, v.length);
  const at = kept.indexOf('stco'), start = kept.readUInt32BE(at + 12);
  assert.ok(kept.indexOf('moov') < kept.indexOf('mdat')); assert.equal(kept.toString('latin1', start, start + 5), 'PIECE');
  assert.equal(P.indexFirst(kept), kept, 'already in front: left alone');
  assert.match((await P.getFile(db, mkt, id, store)).redirect, /^https:\/\/erp-test\.supabase\.co\//);
});

test('instagram publishing: a carousel that runs out of time goes on where it stopped', async () => {
  const { db, mkt, m, o, post, add, row, run } = setup();
  const p = post('CAROUSEL');
  for (let i = 0; i < 3; i += 1) await add(p, jpeg(1080, 1080));
  await P.schedule(db, mkt, p.id, { now: true }, o);
  // Instagram takes the first picture, then does not answer for the second
  let asked = 0;
  m.on = (name) => { if (name !== 'container') return null; asked += 1; if (asked === 2) throw new Error('TEST timeout'); return null; };
  await run();
  assert.equal(row(p).state, 'SCHEDULED'); assert.equal(JSON.parse(row(p).children).length, 1);
  db.prepare('UPDATE ig_publish SET next_at=? WHERE post_id=?').run(new Date(Date.now() - 1000).toISOString(), p.id);
  // almost no time left: nothing new is started
  const before = m.calls.length;
  await P.minute(db, { ...o, deadline: Date.now() + 10e3 });
  assert.equal(m.calls.length, before); assert.equal(row(p).state, 'SCHEDULED');
  for (let i = 0; i < 3; i += 1) { db.prepare("UPDATE ig_publish SET next_at=? WHERE post_id=? AND state<>'DONE'").run(new Date(Date.now() - 1000).toISOString(), p.id); await run(); }
  assert.equal(row(p).state, 'DONE'); assert.equal(m.posted.length, 1);
  const kids = m.calls.filter((c) => c.name === 'container' && c.body.is_carousel_item);
  assert.equal(kids.length, 4, 'three pictures and the one that got no answer');
  assert.equal(m.calls.find((c) => c.body?.media_type === 'CAROUSEL').body.children.split(',').length, 3);
});

test('instagram publishing: an upload that ends after the post was scheduled does not join it', async () => {
  const { db, mkt, m, o, store, post, add, row, run } = setup();
  const p = post('CAROUSEL'), late = jpeg(1080, 1080);
  await add(p, jpeg(1080, 1080)); await add(p, jpeg(1080, 1080));
  const u = await P.startFile(db, mkt, p.id, { mime: 'image/jpeg', size: late.length }, store);
  await P.addPart(db, mkt, u.id, 0, { data: late.toString('base64') }, store);
  await P.schedule(db, mkt, p.id, { now: true }, o);
  await assert.rejects(P.finish(db, mkt, u.id, store), /This post is scheduled/);
  for (let i = 0; i < 3; i += 1) { db.prepare("UPDATE ig_publish SET next_at=? WHERE post_id=? AND state<>'DONE'").run(new Date(Date.now() - 1000).toISOString(), p.id); await run(); }
  assert.equal(row(p).state, 'DONE');
  assert.equal(m.calls.find((c) => c.body?.media_type === 'CAROUSEL').body.children.split(',').length, 2);
});
