'use strict';
// Signatures: upload a document, place a signature, ask others, finish. All documents and people here are TEST data.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { openDb } = require('../src/db');
const { createServer } = require('../src/server');
const { hashPassword } = require('../src/crypto');
const E = require('../src/esign');

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64'); // 1×1
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(20)]);
const PDF = Buffer.from('%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\ntrailer << /Root 1 0 R >>\n%%EOF\n');
const dataUrl = (buf, mime = 'application/octet-stream') => `data:${mime};base64,${buf.toString('base64')}`;
// The file store answers {file} from disk (SQLite) and {data} from the file_store table (Postgres).
const bytes = (f) => (f.data ? Buffer.from(f.data) : fs.readFileSync(f.file));
const gone = (db, name) => (db.isPostgres ? !db.prepare('SELECT 1 FROM file_store WHERE name=?').get(name) : !fs.existsSync(path.join(db.uploadsDir, name)));
const plain = (v) => JSON.parse(JSON.stringify(v)); // database rows have no prototype
const mark = (over = {}) => ({ kind: 'SIGNATURE', page: 1, x: 0.5, y: 0.7, w: 0.3, h: 0.1, image: dataUrl(PNG, 'image/png'), ...over });

function setup() {
  const { db } = openDb(':memory:');
  db.uploadsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'wms-sign-'));
  const user = (email) => db.prepare('SELECT * FROM users WHERE email=?').get(email);
  db.prepare("INSERT INTO users (name, email, password_hash, role) VALUES ('TEST HR','test.hr',?,'HR_MANAGER')").run(hashPassword('x'));
  const notes = (uid) => db.prepare('SELECT * FROM notifications WHERE user_id=? ORDER BY id').all(uid);
  return { db, admin: user('admin'), hr: user('test.hr'), cfo: user('cfo'), acc: user('accounts'), wh: user('warehouse'), notes };
}

test('signatures: upload a PDF or a picture, not anything else; the file comes back unchanged with its fingerprint', () => {
  const c = setup();
  assert.throws(() => E.upload(c.db, c.hr, { title: 'TEST', data: dataUrl(Buffer.from('hello')) }), /PDF or a picture/);
  assert.throws(() => E.upload(c.db, c.hr, { title: '', data: dataUrl(PDF) }), /Title is required/);
  assert.throws(() => E.upload(c.db, c.hr, { title: 'TEST', data: '' }), /Choose a file/);
  assert.throws(() => E.upload(c.db, c.hr, { title: 'TEST', data: dataUrl(Buffer.concat([PDF, Buffer.alloc(E.MAX_DOC)])) }), (e) => e.status === 413);
  const pdf = E.upload(c.db, c.hr, { title: ' TEST  contract ', note: 'please sign', data: dataUrl(PDF, 'application/pdf') });
  const jpg = E.upload(c.db, c.hr, { title: 'TEST photo', data: dataUrl(JPEG) });
  const png = E.upload(c.db, c.hr, { title: 'TEST png', data: dataUrl(PNG) });
  const d = E.get(c.db, c.hr, pdf.id);
  assert.equal(d.title, 'TEST contract');
  assert.equal(d.mime, 'application/pdf');
  assert.equal(d.pages, null, 'the browser counts the pages of a PDF');
  assert.equal(d.sha256, crypto.createHash('sha256').update(PDF).digest('hex'));
  assert.equal(d.status, 'OPEN');
  assert.ok(d.can_sign && d.can_manage && d.mine);
  assert.equal(d.file_name, undefined, 'the stored name stays on the server');
  assert.equal(E.get(c.db, c.hr, jpg.id).mime, 'image/jpeg');
  assert.equal(E.get(c.db, c.hr, png.id).pages, 1, 'a picture is one page');
  const f = E.file(c.db, c.hr, pdf.id);
  assert.equal(f.mime, 'application/pdf');
  assert.ok(bytes(f).equals(PDF));
  E.setPages(c.db, c.hr, pdf.id, { pages: 3 });
  E.setPages(c.db, c.hr, pdf.id, { pages: 9 });
  assert.equal(E.get(c.db, c.hr, pdf.id).pages, 3, 'counted once');
  assert.throws(() => E.setPages(c.db, c.hr, jpg.id, { pages: 0 }), /Invalid page count/);
  // only the uploader and the people asked can see it: not the CFO, and not the administrator either (audit PA-12)
  assert.throws(() => E.get(c.db, c.cfo, pdf.id), (e) => e.status === 404);
  assert.throws(() => E.file(c.db, c.cfo, pdf.id), (e) => e.status === 404);
  assert.throws(() => E.get(c.db, c.admin, pdf.id), (e) => e.status === 404, 'the administrator is not on the document');
  assert.throws(() => E.file(c.db, c.admin, pdf.id), (e) => e.status === 404);
  assert.equal(E.list(c.db, c.hr).docs.length, 3);
  assert.equal(E.list(c.db, c.cfo).docs.length, 0);
  assert.equal(E.list(c.db, c.admin).docs.length, 0, 'the administrator sees only documents of their own or that they were asked to sign');
  // the General Manager login (PR 179) is an ADMIN that only looks: the same, and it cannot cancel either
  const gm = { ...c.admin, look_only: 1 };
  assert.equal(E.list(c.db, gm).docs.length, 0, 'the look-only login sees no one else\'s documents');
  assert.throws(() => E.get(c.db, gm, pdf.id), (e) => e.status === 404);
  assert.throws(() => E.file(c.db, gm, pdf.id), (e) => e.status === 404);
  assert.throws(() => E.cancel(c.db, gm, pdf.id, { reason: 'TEST' }), (e) => e.status === 404);
  assert.ok(c.db.prepare("SELECT 1 FROM audit_log WHERE action='SIGN_UPLOAD' AND entity_id=?").get(pdf.id));
});

test('signatures: ask people, they are told, they sign (or decline), the uploader hears, and finishing locks the document', () => {
  const c = setup();
  const { id } = E.upload(c.db, c.hr, { title: 'TEST warning letter', note: 'read it first', data: dataUrl(PDF) });
  assert.throws(() => E.ask(c.db, c.cfo, id, { users: [c.wh.id] }), (e) => e.status === 404, 'a stranger cannot even see it');
  assert.throws(() => E.ask(c.db, c.hr, id, { users: [] }), /Choose who should sign/);
  assert.throws(() => E.ask(c.db, c.hr, id, { users: [999999] }), /cannot be reached/);
  let d = E.ask(c.db, c.hr, id, { users: [c.cfo.id, c.wh.id, c.hr.id] });
  assert.deepEqual(d.parties.map((p) => p.user_id).sort(), [c.cfo.id, c.wh.id].sort(), 'the uploader is not a party: they can always sign');
  E.ask(c.db, c.hr, id, { users: [c.cfo.id] });
  assert.equal(E.get(c.db, c.hr, id).parties.length, 2, 'asking twice adds nobody');
  const told = c.notes(c.cfo.id);
  assert.equal(told.length, 1);
  assert.match(told[0].title, /Please sign: TEST warning letter/);
  assert.match(told[0].body, /TEST HR asks for your signature\. read it first/);
  assert.equal(told[0].link, `#/sign/${id}`);
  assert.equal(E.list(c.db, c.cfo).to_sign, 1);
  assert.equal(E.get(c.db, c.cfo, id).can_sign, true);
  assert.equal(E.get(c.db, c.cfo, id).can_manage, false);

  // the CFO signs: two marks at once, checked for shape
  assert.throws(() => E.sign(c.db, c.cfo, id, { marks: [] }), /Place a signature first/);
  assert.throws(() => E.sign(c.db, c.cfo, id, { marks: [mark({ x: 1.2 })] }), /Invalid position/);
  assert.throws(() => E.sign(c.db, c.cfo, id, { marks: [mark({ w: 0 })] }), /Invalid size/);
  assert.throws(() => E.sign(c.db, c.cfo, id, { marks: [mark({ x: 0.9, w: 0.3 })] }), /inside the page/);
  assert.throws(() => E.sign(c.db, c.cfo, id, { marks: [mark({ page: 0 })] }), /Invalid page/);
  assert.throws(() => E.sign(c.db, c.cfo, id, { marks: [mark({ image: dataUrl(JPEG) })] }), /PNG/);
  assert.throws(() => E.sign(c.db, c.cfo, id, { marks: [mark({ kind: 'TEXT', text: '' })] }), /Text is required/);
  assert.throws(() => E.sign(c.db, c.admin, id, { marks: [mark()] }), (e) => e.status === 404, 'the administrator was not asked and cannot see it');
  d = E.sign(c.db, c.cfo, id, { marks: [mark(), mark({ kind: 'TEXT', text: '24/12/2026', y: 0.85, h: 0.03 })] }, { ip: '10.0.0.7', agent: 'TEST browser' });
  assert.equal(d.marks.length, 2);
  assert.equal(d.marks[0].kind, 'SIGNATURE');
  assert.equal(d.marks[0].sha256, crypto.createHash('sha256').update(PNG).digest('hex'));
  assert.equal(d.marks[0].ip, '10.0.0.7');
  assert.equal(d.marks[1].text, '24/12/2026');
  assert.ok(d.parties.find((p) => p.user_id === c.cfo.id).signed_at);
  assert.ok(bytes(E.markImage(c.db, c.hr, d.marks[0].id)).equals(PNG), 'the uploader sees the signature picture');
  assert.throws(() => E.markImage(c.db, c.acc, d.marks[0].id), (e) => e.status === 404);
  assert.throws(() => E.markImage(c.db, c.hr, d.marks[1].id), (e) => e.status === 404, 'a text stamp has no picture');
  let heard = c.notes(c.hr.id);
  assert.equal(heard.length, 1);
  assert.match(heard[0].title, /cfo signed "TEST warning letter"/i);
  assert.match(heard[0].body, /1 still to sign/);
  assert.equal(E.list(c.db, c.cfo).to_sign, 0);

  // the warehouse manager declines
  assert.throws(() => E.decline(c.db, c.wh, id, {}), /Reason is required/);
  assert.throws(() => E.decline(c.db, c.cfo, id, { reason: 'TEST' }), /already signed/);
  d = E.decline(c.db, c.wh, id, { reason: 'TEST wrong person' });
  assert.equal(d.parties.find((p) => p.user_id === c.wh.id).decline_reason, 'TEST wrong person');
  assert.throws(() => E.sign(c.db, c.wh, id, { marks: [mark()] }), /You declined/);
  assert.throws(() => E.decline(c.db, c.wh, id, { reason: 'TEST' }), /Already declined/);
  heard = c.notes(c.hr.id);
  assert.match(heard[1].title, /declined to sign/);

  // a signature is a record: never changed, never deleted
  assert.throws(() => c.db.prepare('UPDATE sign_marks SET x=0.1 WHERE id=?').run(d.marks[0].id), /never changed/);
  assert.throws(() => c.db.prepare('DELETE FROM sign_marks WHERE id=?').run(d.marks[0].id), /never deleted/);

  // the uploader signs too, then finishes
  assert.throws(() => E.finish(c.db, c.cfo, id), (e) => e.status === 403);
  d = E.sign(c.db, c.hr, id, { marks: [mark({ x: 0.1 })] });
  assert.equal(d.marks.length, 3);
  assert.equal(c.notes(c.hr.id).length, 2, 'nobody is told about their own signature');
  d = E.finish(c.db, c.hr, id);
  assert.equal(d.status, 'DONE');
  assert.ok(d.done_at && !d.can_sign && !d.can_manage);
  assert.throws(() => E.sign(c.db, c.hr, id, { marks: [mark()] }), /finished/);
  assert.throws(() => E.ask(c.db, c.hr, id, { users: [c.acc.id] }), /closed/);
  assert.throws(() => E.finish(c.db, c.hr, id), /closed/);
  assert.match(c.notes(c.cfo.id).at(-1).title, /Signed and finished/);
  assert.match(c.notes(c.wh.id).at(-1).title, /Signed and finished/);
  assert.equal(E.list(c.db, c.hr).done, 1);
});

test('signatures: finishing needs a signature; cancelling keeps the record and tells the people asked', () => {
  const c = setup();
  const { id } = E.upload(c.db, c.wh, { title: 'TEST delivery note', data: dataUrl(JPEG) });
  assert.throws(() => E.finish(c.db, c.wh, id), /Nobody has signed yet/);
  E.ask(c.db, c.wh, id, { users: [c.acc.id] });
  assert.throws(() => E.cancel(c.db, c.acc, id, { reason: 'TEST' }), (e) => e.status === 403);
  assert.throws(() => E.cancel(c.db, c.wh, id, {}), /Reason is required/);
  const d = E.cancel(c.db, c.wh, id, { reason: 'TEST uploaded twice' });
  assert.equal(d.status, 'CANCELLED');
  assert.equal(d.cancel_reason, 'TEST uploaded twice');
  assert.throws(() => E.sign(c.db, c.acc, id, { marks: [mark()] }), /cancelled/);
  assert.match(c.notes(c.acc.id).at(-1).title, /No longer needs your signature/);
  assert.equal(E.list(c.db, c.acc).to_sign, 0);
  assert.ok(E.file(c.db, c.acc, id), 'the file stays on record');
  // the administrator cannot read or finish someone else's document, but can still cancel it by its id when asked (audit PA-12)
  const other = E.upload(c.db, c.wh, { title: 'TEST two', data: dataUrl(PNG) });
  assert.throws(() => E.get(c.db, c.admin, other.id), (e) => e.status === 404);
  assert.throws(() => E.finish(c.db, c.admin, other.id), (e) => e.status === 404);
  assert.equal(E.cancel(c.db, c.admin, other.id, { reason: 'TEST admin' }).status, 'CANCELLED');
});

test('signatures: my saved signature is mine alone; replacing it removes the old picture but not the copies on documents', () => {
  const c = setup();
  assert.throws(() => E.savedImage(c.db, c.hr), (e) => e.status === 404);
  assert.equal(E.list(c.db, c.hr).has_signature, false);
  assert.throws(() => E.saveSignature(c.db, c.hr, { image: dataUrl(JPEG) }), /PNG/);
  assert.throws(() => E.saveSignature(c.db, c.hr, { image: dataUrl(Buffer.concat([PNG, Buffer.alloc(E.MAX_SIGNATURE)])) }), (e) => e.status === 413);
  E.saveSignature(c.db, c.hr, { image: dataUrl(PNG, 'image/png') });
  const first = c.db.prepare('SELECT image_name FROM sign_saved WHERE user_id=?').get(c.hr.id).image_name;
  assert.ok(bytes(E.savedImage(c.db, c.hr)).equals(PNG));
  assert.equal(E.list(c.db, c.hr).has_signature, true);
  assert.throws(() => E.savedImage(c.db, c.cfo), (e) => e.status === 404, 'nobody else gets it');
  const { id } = E.upload(c.db, c.hr, { title: 'TEST', data: dataUrl(PDF) });
  const d = E.sign(c.db, c.hr, id, { marks: [mark()] });
  E.saveSignature(c.db, c.hr, { image: dataUrl(PNG) });
  assert.ok(gone(c.db, first), 'the old saved picture is gone');
  assert.ok(bytes(E.markImage(c.db, c.hr, d.marks[0].id)).equals(PNG), 'the copy on the document stays');
  E.removeSignature(c.db, c.hr);
  assert.throws(() => E.savedImage(c.db, c.hr), (e) => e.status === 404);
  assert.throws(() => E.removeSignature(c.db, c.hr), (e) => e.status === 404);
});

test('signatures over HTTP: the file and the pdf.js module are served with the right types, and the address is recorded', async () => {
  const { server, db } = createServer({ dbFile: ':memory:' });
  await new Promise((r) => server.listen(0, r));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const login = await fetch(`${base}/api/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'warehouse', password: '1234' }) });
    assert.equal(login.status, 200);
    const cookie = login.headers.get('set-cookie').split(';')[0];
    const call = (method, p, body) => fetch(base + p, { method, headers: { 'Content-Type': 'application/json', Cookie: cookie, Origin: base }, body: body ? JSON.stringify(body) : undefined });
    const up = await call('POST', '/api/sign/docs', { title: 'TEST http', data: dataUrl(PDF) });
    assert.equal(up.status, 200);
    const { id } = await up.json();
    const f = await fetch(`${base}/api/sign/docs/${id}/file`, { headers: { Cookie: cookie } });
    assert.equal(f.status, 200);
    assert.equal(f.headers.get('content-type'), 'application/pdf');
    assert.ok(Buffer.from(await f.arrayBuffer()).equals(PDF));
    assert.equal((await fetch(`${base}/api/sign/docs/${id}/file`)).status, 401, 'not without signing in');
    const s = await call('POST', `/api/sign/docs/${id}/sign`, { marks: [mark()] });
    assert.equal(s.status, 200);
    const d = await s.json();
    assert.equal(d.marks.length, 1);
    assert.ok(d.marks[0].ip, 'the address the signature came from is kept');
    const img = await fetch(`${base}/api/sign/marks/${d.marks[0].id}/image`, { headers: { Cookie: cookie } });
    assert.equal(img.headers.get('content-type'), 'image/png');
    // pdf.js is a module script: the browser refuses it unless it is served as JavaScript
    const mod = await fetch(`${base}/vendor/pdfjs/pdf.min.mjs`);
    assert.equal(mod.status, 200);
    assert.match(mod.headers.get('content-type'), /^text\/javascript/);
    assert.equal((await fetch(`${base}/vendor/pdfjs/pdf.worker.min.mjs`, { method: 'HEAD' })).status, 200);
    assert.equal(db.prepare("SELECT COUNT(*) n FROM audit_log WHERE action='SIGN'").get().n, 1);
  } finally { server.close(); }
});

test('company stamps: the administrator keeps them, the people chosen place them, each placing is recorded with its own copy', () => {
  const c = setup();
  // only the administrator adds a stamp; a PNG with a name
  assert.throws(() => E.addStamp(c.db, c.cfo, { name: 'TEST', image: dataUrl(PNG, 'image/png') }), (e) => e.status === 403);
  assert.throws(() => E.addStamp(c.db, c.admin, { name: 'TEST', image: dataUrl(JPEG) }), /PNG/);
  assert.throws(() => E.addStamp(c.db, c.admin, { name: '', image: dataUrl(PNG) }), /Name is required/);
  assert.throws(() => E.addStamp(c.db, c.admin, { name: 'TEST', image: dataUrl(Buffer.concat([PNG, Buffer.alloc(E.MAX_STAMP)])) }), (e) => e.status === 413);
  const { id: sid } = E.addStamp(c.db, c.admin, { name: ' TEST company stamp ', image: dataUrl(PNG, 'image/png'), users: [c.cfo.id] });
  // who sees what
  const mine = E.stamps(c.db, c.admin);
  assert.equal(mine.manage, true);
  assert.deepEqual(mine.stamps.map((s) => [s.name, s.users.map((u) => u.id), s.used]), [['TEST company stamp', [c.cfo.id], 0]]);
  assert.deepEqual(plain(E.stamps(c.db, c.cfo)), { stamps: [{ id: sid, name: 'TEST company stamp' }], manage: false });
  assert.deepEqual(E.stamps(c.db, c.hr).stamps, [], 'HR was not given the stamp');
  assert.equal(E.list(c.db, c.cfo).stamps, 1);
  assert.equal(E.list(c.db, c.hr).stamps, 0);
  assert.equal(E.list(c.db, c.admin).keeps_stamps, true);
  assert.equal(E.list(c.db, { ...c.admin, look_only: 1 }).keeps_stamps, false, 'the look-only login keeps nothing');
  assert.ok(bytes(E.stampImage(c.db, c.cfo, sid)).equals(PNG));
  assert.throws(() => E.stampImage(c.db, c.hr, sid), (e) => e.status === 403);
  // the CFO places it on a document they were asked to sign; the picture is sent by the server, not the browser
  const { id } = E.upload(c.db, c.hr, { title: 'TEST contract', data: dataUrl(PDF) });
  E.ask(c.db, c.hr, id, { users: [c.cfo.id] });
  assert.throws(() => E.sign(c.db, c.hr, id, { marks: [{ ...mark(), image: undefined, stamp_id: sid }] }), (e) => e.status === 403, 'HR may not place the stamp');
  assert.throws(() => E.sign(c.db, c.cfo, id, { marks: [{ ...mark(), image: undefined, stamp_id: 999 }] }), (e) => e.status === 404);
  const d = E.sign(c.db, c.cfo, id, { marks: [{ ...mark(), image: undefined, stamp_id: sid }, mark({ x: 0.1 })] });
  assert.deepEqual(d.marks.map((m) => [m.kind, m.stamp_id, m.stamp_name]), [['SIGNATURE', sid, 'TEST company stamp'], ['SIGNATURE', null, null]]);
  assert.equal(d.stamps.length, 1, 'the document tells the CFO which stamps they may place');
  assert.equal(E.get(c.db, c.hr, id).stamps.length, 0);
  assert.ok(bytes(E.markImage(c.db, c.hr, d.marks[0].id)).equals(PNG), 'the uploader sees the stamp placed on the document');
  assert.equal(E.stamps(c.db, c.admin).stamps[0].used, 1);
  assert.match(c.db.prepare("SELECT summary FROM audit_log WHERE action='SIGN' ORDER BY id DESC LIMIT 1").get().summary, /1 signature and 1 company stamp/);
  // who may use it is changed by the administrator only; the name too
  assert.throws(() => E.setStamp(c.db, c.cfo, sid, { users: [] }), (e) => e.status === 403);
  E.setStamp(c.db, c.admin, sid, { name: 'TEST stamp 2', users: [c.hr.id] });
  assert.deepEqual(plain(E.stamps(c.db, c.hr).stamps), [{ id: sid, name: 'TEST stamp 2' }]);
  assert.deepEqual(E.stamps(c.db, c.cfo).stamps, []);
  assert.throws(() => E.sign(c.db, c.cfo, id, { marks: [{ ...mark(), image: undefined, stamp_id: sid }] }), (e) => e.status === 403, 'taken off the list');
  // taken out of use: gone from the lists, the documents keep their copy
  assert.throws(() => E.removeStamp(c.db, c.hr, sid), (e) => e.status === 403);
  E.removeStamp(c.db, c.admin, sid);
  assert.deepEqual(E.stamps(c.db, c.admin).stamps, []);
  assert.throws(() => E.stampImage(c.db, c.admin, sid), (e) => e.status === 404);
  assert.ok(bytes(E.markImage(c.db, c.hr, d.marks[0].id)).equals(PNG), 'the copy on the document stays');
  assert.equal(E.get(c.db, c.hr, id).marks[0].stamp_name, 'TEST stamp 2', 'the record still names the stamp');
});
