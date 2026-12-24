'use strict';
// A picture for each stock item: who may set it, what is accepted, and where it shows.
const test = require('node:test');
const assert = require('node:assert/strict');
const { createServer } = require('../src/server');
const { openDb } = require('../src/db');
const S = require('../src/services');
const AD = require('../src/admin');
const { hashPassword } = require('../src/crypto');
const { readFile } = require('../src/filestore');

const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(200, 7)]);
const JPG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(200, 9)]);
const b64 = (b, mime = 'image/jpeg') => `data:${mime};base64,${b.toString('base64')}`;

function setup(db = openDb(':memory:').db) {
  if (!db.isPostgres) db.uploadsDir = require('node:fs').mkdtempSync(require('node:path').join(require('node:os').tmpdir(), 'item-photo-'));
  const role = (r, wh) => db.prepare(`SELECT * FROM users WHERE role=? ${wh ? 'AND COALESCE(warehouse_id,1)=?' : ''} ORDER BY id LIMIT 1`).get(...(wh ? [r, wh] : [r]));
  const item = (wh) => db.prepare('SELECT * FROM items WHERE warehouse_id=? AND active=1 AND orderable=1 ORDER BY id LIMIT 1').get(wh);
  return { db, admin: role('ADMIN'), wm: role('WAREHOUSE_MANAGER', 1), branch: role('BRANCH'), wItem: item(1), fItem: item(2) };
}

test('item picture: added, replaced (the old file goes) and removed, each written in the audit log', () => {
  const { db, admin, wItem } = setup();
  const one = S.setItemPhoto(db, admin, wItem.id, { photo: b64(JPG) }).photo;
  assert.deepEqual([S.getItemPhoto(db, wItem.id).mime, !!readFile(db, one)], ['image/jpeg', true]);
  const two = S.setItemPhoto(db, admin, wItem.id, { photo: b64(PNG, 'image/png') }).photo;
  assert.notEqual(one, two, 'a new name, so phones fetch the new picture');
  assert.equal(readFile(db, one), null);
  assert.equal(S.getItemPhoto(db, wItem.id).mime, 'image/png');
  S.removeItemPhoto(db, admin, wItem.id);
  assert.equal(readFile(db, two), null);
  assert.throws(() => S.getItemPhoto(db, wItem.id), /no picture/);
  assert.throws(() => S.removeItemPhoto(db, admin, wItem.id), /no picture/);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM audit_log WHERE action='ITEM_PHOTO'").get().n, 3);
});

test('item picture: only real pictures of a sensible size', () => {
  const { db, admin, wItem } = setup();
  assert.throws(() => S.setItemPhoto(db, admin, wItem.id, {}), /Choose a picture/);
  assert.throws(() => S.setItemPhoto(db, admin, wItem.id, { photo: b64(Buffer.from('<svg onload="x()"/>')) }), /JPEG or PNG/);
  assert.throws(() => S.setItemPhoto(db, admin, wItem.id, { photo: b64(Buffer.concat([JPG, Buffer.alloc(1.5e6)])) }), /too large/);
  assert.throws(() => S.setItemPhoto(db, admin, 999999, { photo: b64(JPG) }), /Item not found/);
});

test('item picture: a manager sets it only for the items of their own place', () => {
  const { db, wm, wItem, fItem } = setup();
  S.setItemPhoto(db, wm, wItem.id, { photo: b64(JPG) });
  assert.throws(() => S.setItemPhoto(db, wm, fItem.id, { photo: b64(JPG) }), /Item not found/);
  assert.throws(() => S.removeItemPhoto(db, wm, fItem.id), /Item not found/);
});

test('item picture: shows in the lists, and editing the item keeps it', () => {
  const { db, admin, wm, branch, wItem } = setup();
  const { photo } = S.setItemPhoto(db, admin, wItem.id, { photo: b64(JPG) });
  AD.updateItem(db, admin, wItem.id, { item_name: 'TEST renamed' });
  const of = (list) => list.find((i) => (i.item_id ?? i.id) === wItem.id).photo;
  assert.equal(of(S.listItems(db, { warehouse_id: 1, orderableOnly: true })), photo);
  assert.equal(of(AD.listItems(db)), photo);
  assert.equal(of(S.inventory(db, wm)), photo);
  assert.equal(S.itemLedger(db, wm, wItem.id).item.photo, photo);
  const o = S.saveBranchOrder(db, branch, { date: S.addDays(S.today(), 1), source: 1, lines: [{ item_id: wItem.id, quantity: 2 }] });
  assert.equal(of(S.getOrder(db, branch, o.id ?? o.order_id).lines), photo);
});

test('item picture over the web: a branch can see it but not change it, and it is kept by the browser', async (t) => {
  const { server, db } = createServer({ dbFile: ':memory:' });
  const { branch, admin, wItem } = setup(db);
  db.prepare('UPDATE users SET password_hash=?, must_change_password=0 WHERE id IN (?,?)').run(hashPassword('Test-1234-x'), branch.id, admin.id);
  await new Promise((r) => server.listen(0, r));
  t.after(() => server.close());
  const base = `http://127.0.0.1:${server.address().port}`;
  const login = async (u) => (await fetch(`${base}/api/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: u.email, username: u.email, password: 'Test-1234-x' }) })).headers.get('set-cookie').split(';')[0];
  const url = `${base}/api/items/${wItem.id}/photo`;
  const put = (cookie) => fetch(url, { method: 'PUT', headers: { 'content-type': 'application/json', cookie }, body: JSON.stringify({ photo: b64(JPG) }) });
  const br = await login(branch), ad = await login(admin);
  assert.equal((await put(br)).status, 403);
  assert.equal((await fetch(url, { headers: { cookie: br } })).status, 404);
  assert.equal((await put(ad)).status, 200);
  const got = await fetch(url, { headers: { cookie: br } });
  assert.equal(got.status, 200);
  assert.equal(got.headers.get('content-type'), 'image/jpeg');
  assert.match(got.headers.get('cache-control'), /immutable/);
  assert.deepEqual(Buffer.from(await got.arrayBuffer()), JPG);
  assert.equal((await fetch(url)).status, 401);
  assert.equal((await fetch(url, { method: 'DELETE', headers: { cookie: br, 'content-type': 'application/json' } })).status, 403);
});
