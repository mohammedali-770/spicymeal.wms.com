'use strict';
// Photos and videos on maintenance jobs: sent in parts, seen only by people of the job, limits, removing.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { openDb } = require('../src/db');
const M = require('../src/maintenance');
const A = require('../src/assets');
const MM = require('../src/maintmedia');

const JPG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(300, 7)]);
const mov = (size) => { const b = Buffer.alloc(size, 1); b.write('ftypqt  ', 4, 'latin1'); return b; };

function setup() {
  const { db } = openDb(':memory:');
  if (!db.isPostgres) db.uploadsDir = fs.mkdtempSync(require('node:path').join(require('node:os').tmpdir(), 'mm-'));
  const add = (role, name) => { db.prepare("INSERT INTO users (name, email, password_hash, role, must_change_password) VALUES (?,?,'x',?,0)").run(name, `mm.${name}`.toLowerCase().replace(/ /g, '.'), role); return db.prepare('SELECT * FROM users WHERE name=?').get(name); };
  const br = db.prepare("SELECT * FROM users WHERE role='BRANCH' ORDER BY id LIMIT 2").all();
  return { db, sup: add('MAINT_SUPERVISOR', 'TEST sup'), tech: add('TECHNICIAN', 'TEST tech'), emp: add('EMPLOYEE', 'TEST emp'), emp2: add('EMPLOYEE', 'TEST emp two'), acc: db.prepare("SELECT * FROM users WHERE role='ACCOUNTANT'").get(), br: br[0], other: br[1] };
}
function send(db, user, jobId, mime, buf) {
  const u = MM.start(db, user, jobId, { mime, size: buf.length });
  let r;
  for (let n = 0; n < u.parts; n += 1) r = MM.addPart(db, user, u.id, n, { data: buf.subarray(n * u.part_size, (n + 1) * u.part_size).toString('base64') });
  assert.equal(r.status, 'READY');
  return u.id;
}
const bytes = (f) => Buffer.from(f.data || fs.readFileSync(f.file));

test('maintenance media: a branch adds a photo and a video, the job shows them, other branches do not see them', () => {
  const { db, sup, tech, acc, br, other } = setup();
  const j = M.createJob(db, br, { category: 'LIGHTING', title: 'TEST light off' });
  const photo = send(db, br, j.id, 'image/jpeg', JPG);
  const film = mov(MM.PART + 5000);
  const video = send(db, br, j.id, 'video/quicktime', film);
  const seen = M.getJob(db, sup, j.id);
  assert.deepEqual(seen.media.map((m) => [m.id, m.kind, m.parts, m.can_remove]), [[photo, 'IMAGE', 1, true], [video, 'VIDEO', 2, true]]);
  assert.ok(bytes(MM.getPart(db, sup, photo, 0)).equals(JPG));
  assert.ok(Buffer.concat([0, 1].map((n) => bytes(MM.getPart(db, br, video, n)))).equals(film));
  assert.throws(() => MM.getPart(db, other, photo, 0), (e) => e.status === 404);
  assert.throws(() => MM.getPart(db, tech, photo, 0), (e) => e.status === 404, 'not the technician of this job yet');
  assert.throws(() => MM.start(db, other, j.id, { mime: 'image/jpeg', size: 10 }), (e) => e.status === 404);
  M.updateJob(db, sup, j.id, { tech_id: tech.id });
  assert.ok(MM.getPart(db, tech, photo, 0));
  const after = send(db, tech, j.id, 'image/jpeg', JPG);
  assert.equal(M.getJob(db, br, j.id).media.find((m) => m.id === after).can_remove, false, 'the branch cannot remove the technician’s photo');
  assert.ok(MM.getPart(db, acc, photo, 0), 'accounts can look');
  assert.throws(() => MM.start(db, acc, j.id, { mime: 'image/jpeg', size: 10 }), /cannot be added/);
  assert.match(M.getJob(db, sup, j.id).history.map((h) => h.summary).join('|'), /photo added.*video added/);
});

test('maintenance media: an employee adds photos to the problem they reported from a label, and to no other', () => {
  const { db, sup, emp, emp2, br } = setup();
  const a = A.saveAsset(db, sup, null, { name: 'TEST grill', kind: 'EQUIPMENT', category: 'GRILL', location_type: 'BRANCH', branch_id: br.branch_id });
  const r = A.reportProblem(db, emp, a.id, { title: 'TEST not heating' });
  const pid = send(db, emp, r.id, 'image/jpeg', JPG);
  assert.ok(MM.getPart(db, emp, pid, 0));
  assert.equal(M.getJob(db, sup, r.id).media.length, 1);
  assert.throws(() => MM.getPart(db, emp2, pid, 0), (e) => e.status === 403);
  assert.throws(() => MM.start(db, emp2, r.id, { mime: 'image/jpeg', size: 10 }), (e) => e.status === 403);
});

test('maintenance media: only real photos and videos, within the limits', () => {
  const { db, br, other, sup } = setup();
  const j = M.createJob(db, br, { category: 'LIGHTING', title: 'TEST light off' });
  assert.throws(() => MM.start(db, br, j.id, { mime: 'text/html', size: 10 }), /Only photos and videos/);
  assert.throws(() => MM.start(db, br, j.id, { mime: 'constructor', size: 10 }), /Only photos and videos/);
  assert.throws(() => MM.start(db, br, j.id, { mime: 'video/mp4', size: 61 * 1048576 }), (e) => e.status === 413);
  const u = MM.start(db, br, j.id, { mime: 'image/jpeg', size: 20 });
  assert.throws(() => MM.addPart(db, other, u.id, 0, { data: 'x' }), (e) => e.status === 404);
  assert.throws(() => MM.addPart(db, br, u.id, 0, { data: Buffer.alloc(20).toString('base64') }), /not a photo/);
  assert.throws(() => MM.addPart(db, br, u.id, 0, { data: JPG.toString('base64') }), /did not arrive whole/);
  for (let i = 0; i < MM.LIMIT.IMAGE; i += 1) send(db, br, j.id, 'image/jpeg', JPG);
  assert.throws(() => MM.start(db, br, j.id, { mime: 'image/jpeg', size: 20 }), /at most 8 photos/);
  const first = M.getJob(db, br, j.id).media[0];
  MM.remove(db, br, first.id);
  assert.throws(() => MM.getPart(db, br, first.id, 0), (e) => e.status === 404);
  M.cancelJob(db, br, j.id, {});
  assert.throws(() => MM.start(db, sup, j.id, { mime: 'image/jpeg', size: 20 }), /cannot be added/);
  assert.throws(() => MM.remove(db, sup, M.getJob(db, sup, j.id).media[0].id), (e) => e.status === 403);
});
