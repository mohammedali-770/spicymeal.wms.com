'use strict';
// Menu screens, text slides: a slide is a picture drawn in the office's browser with its words kept beside it; changing one
// puts the new picture in its place everywhere (src/menuscreens.js).
const test = require('node:test');
const assert = require('node:assert/strict');
const { openDb } = require('../src/db');
const { createServer } = require('../src/server');
const { hashPassword } = require('../src/crypto');
const MS = require('../src/menuscreens');
const U = require('../src/msurgent');

const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(200, 7)]);
const MP4 = (() => { const b = Buffer.alloc(300, 1); b.write('ftyp', 4, 'latin1'); return b; })();
const WORDS = { title: 'Family box', body: 'Every Friday\nكل جمعة', look: 'RED', shape: 'WIDE', logo: true };

function setup() {
  const { db } = openDb(':memory:');
  if (!db.isPostgres) db.uploadsDir = require('node:fs').mkdtempSync(require('node:path').join(require('node:os').tmpdir(), 'ms-slides-'));
  const tag = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const branch = db.prepare('SELECT id FROM branches WHERE active=1 ORDER BY id LIMIT 1').get();
  const add = (role, name) => {
    db.prepare('INSERT INTO users (name, email, password_hash, role, branch_id) VALUES (?,?,?,?,?)').run(`TEST ${name}`, `${name}-${tag}`, 'x', role, role === 'BRANCH' ? branch.id : null);
    return db.prepare('SELECT * FROM users WHERE email=?').get(`${name}-${tag}`);
  };
  const mkt = add('MARKETING', 'mkt'), own = add('BRANCH', 'own');
  const upload = async (title, slide, mime = 'image/png', buf = PNG) => {
    const u = MS.startUpload(db, mkt, { title, mime, size: buf.length, ...(slide ? { slide } : {}) }, null);
    await MS.addPart(db, mkt, u.id, 0, { data: buf.toString('base64') }, null);
    return u.id;
  };
  const media = async (id) => (await MS.listMedia(db, mkt, null)).media.find((m) => m.id === id);
  return { db, mkt, own, branch, upload, media, tag };
}

test('Text slide: the words are checked and kept with the picture', async () => {
  const { db, mkt, upload, media } = setup();
  const start = (slide, mime = 'image/png') => MS.startUpload(db, mkt, { title: 'x', mime, size: 10, slide }, null);
  assert.throws(() => start({ ...WORDS, title: ' ', body: '' }), /Write a title or a text/);
  assert.throws(() => start({ ...WORDS, title: 'x'.repeat(81) }), /Title is too long/);
  assert.throws(() => start({ ...WORDS, body: 'x'.repeat(601) }), /The text is too long/);
  assert.throws(() => start({ ...WORDS, look: 'PINK' }), /Choose the colours/);
  assert.throws(() => start({ ...WORDS, shape: 'ROUND' }), /Choose a shape/);
  assert.throws(() => start('words'), /not complete/);
  assert.throws(() => start(WORDS, 'video/mp4'), /not complete/);
  const id = await upload('Family box', { ...WORDS, extra: 'dropped' });
  assert.deepEqual((await media(id)).slide, WORDS);
  assert.equal((await media(await upload('A picture'))).slide, null);
});

test('Text slide: a changed one takes the place of the old in playlists and in a running urgent message', async () => {
  const { db, mkt, own, branch, upload, media, tag } = setup();
  const old = await upload('Family box', WORDS), pic = await upload('A picture');
  const vid = await upload('A clip', null, 'video/mp4', MP4);
  const pl = MS.savePlaylist(db, mkt, null, { name: `TEST slides ${tag}`, items: [{ media_id: pic, seconds: 8 }, { media_id: old, seconds: 12 }, { media_id: old, seconds: 20 }] }).id;
  const used = new Set(db.prepare('SELECT slot FROM ms_screens WHERE branch_id=?').all(branch.id).map((r) => r.slot));
  const slot = [1, 2, 3, 4, 5, 6, 7, 8, 9].find((n) => !used.has(n));
  const s = MS.addScreens(db, mkt, { branch_ids: [branch.id], slots: [slot], playlist_id: pl }).made[0];
  const msg = U.send(db, mkt, { kind: 'MEDIA', media_id: old, minutes: 60, screen_ids: [s.id] }).id;
  const dirty = () => Number(db.prepare('SELECT feed_dirty FROM ms_screens WHERE id=?').get(s.id).feed_dirty);

  const next = await upload('Family box', { ...WORDS, body: 'Every Saturday' });
  await assert.rejects(MS.swapMedia(db, own, old, { with: next }, null), (e) => e.status === 403);
  await assert.rejects(MS.swapMedia(db, mkt, old, { with: old }, null), /Choose another picture/);
  await assert.rejects(MS.swapMedia(db, mkt, old, { with: pic }, null), /Only a text slide/);
  await assert.rejects(MS.swapMedia(db, mkt, old, { with: vid }, null), (e) => e.status === 404);
  await assert.rejects(MS.swapMedia(db, mkt, old, { with: 987654 }, null), (e) => e.status === 404);

  const before = dirty();
  await MS.swapMedia(db, mkt, old, { with: next }, null);
  assert.ok(dirty() > before, 'the TVs are told');
  const items = db.prepare('SELECT media_id, seconds FROM ms_playlist_items WHERE playlist_id=? ORDER BY position').all(pl).map((i) => [i.media_id, i.seconds]);
  assert.deepEqual(items, [[pic, 8], [next, 12], [next, 20]]);
  assert.equal(db.prepare('SELECT media_id FROM ms_urgent WHERE id=?').get(msg).media_id, next);
  assert.equal(await media(old), undefined);
  assert.equal(db.prepare('SELECT status FROM ms_media WHERE id=?').get(old).status, 'REMOVED');
  assert.equal((await media(next)).slide.body, 'Every Saturday');

  // sent again because the answer was lost: fine. A change to the old one by someone else: told so, and nothing moves
  assert.deepEqual(await MS.swapMedia(db, mkt, old, { with: next }, null), { ok: true });
  const late = await upload('Family box', { ...WORDS, body: 'Every Sunday' });
  await assert.rejects(MS.swapMedia(db, mkt, old, { with: late }, null), (e) => e.status === 409 && /Someone changed/.test(e.message));
  assert.equal(db.prepare('SELECT COUNT(*) n FROM ms_playlist_items WHERE media_id=?').get(next).n, 2);
});

test('Text slide and PDF pages: the address answers, and the PDF reader is served as a script', async () => {
  const { server, db } = createServer({ dbFile: ':memory:', timers: false });
  if (!db.isPostgres) db.uploadsDir = require('node:fs').mkdtempSync(require('node:path').join(require('node:os').tmpdir(), 'ms-slides-'));
  await new Promise((r) => server.listen(0, r));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const email = `mkt-${Date.now()}`;
    db.prepare("INSERT INTO users (name, email, password_hash, role, must_change_password) VALUES ('TEST mkt', ?, ?, 'MARKETING', 0)").run(email, hashPassword('Test-Pass-91x'));
    const post = (url, body, token) => fetch(base + url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) });
    const { token } = await (await post('/api/app/login', { email, password: 'Test-Pass-91x' })).json();
    const up = async (slide) => {
      const u = await (await post('/api/menu-screens/media', { title: 'Slide', mime: 'image/png', size: PNG.length, slide }, token)).json();
      assert.equal((await post(`/api/menu-screens/media/${u.id}/parts/0`, { data: PNG.toString('base64') }, token)).status, 200);
      return u.id;
    };
    const a = await up(WORDS), b = await up({ ...WORDS, look: 'GOLD' });
    assert.equal((await post(`/api/menu-screens/media/${a}/swap`, { with: b })).status, 401);
    assert.equal((await post(`/api/menu-screens/media/${a}/swap`, { with: b }, token)).status, 200);
    for (const f of ['pdf.min.mjs', 'pdf.worker.min.mjs']) {
      const r = await fetch(`${base}/vendor/pdfjs/${f}`);
      assert.equal(r.status, 200);
      assert.match(r.headers.get('content-type'), /^text\/javascript/);
      await r.arrayBuffer();
    }
  } finally { await new Promise((r) => server.close(r)); }
});
