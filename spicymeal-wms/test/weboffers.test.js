'use strict';
// Offers customers see: recorded once in Marketing, read by the public website, /info/offers and the AI.
const test = require('node:test');
const assert = require('node:assert/strict');
const { createServer } = require('../src/server');
const S = require('../src/services');
const MR = require('../src/mktresults');
const WO = require('../src/weboffers');

const JPG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.from('TEST picture')]);

test('offers for customers: what the website reads, who may change it, and when an offer shows', async (t) => {
  const { server, db } = createServer({ dbFile: ':memory:' });
  const admin = db.prepare("SELECT * FROM users WHERE email='admin'").get(), branch = db.prepare("SELECT * FROM users WHERE role='BRANCH'").get();
  const day = (n) => S.addDays(S.today(), n);
  db.prepare("INSERT INTO lw_branches (lw_id, name_en, name_ar, seen_at) VALUES ('TEST-1', 'Spicy Meal - TEST Jish', 'سبايسي ميل - TEST الجش', ?)").run(S.now());
  const base = { start_day: day(-1), end_day: day(3), title_ar: 'TEST عرض', title_en: 'TEST offer', text_ar: 'TEST نص', text_en: 'TEST text' };

  // shown only with a title in both languages
  assert.throws(() => MR.saveOffer(db, admin, null, { ...base, name: 'x', title_en: ' ', web_show: true }), /in Arabic and in English/);
  const o = MR.saveOffer(db, admin, null, { ...base, name: 'TEST staff name', code: 'SECRET', notes: 'TEST private note', lw_branches: ['TEST-1'], web_show: true });
  MR.saveOffer(db, admin, null, { ...base, name: 'TEST unticked' });
  MR.saveOffer(db, admin, null, { ...base, name: 'TEST ended', title_en: 'TEST ended', start_day: day(-9), end_day: day(-1), web_show: true });
  MR.saveOffer(db, admin, null, { ...base, name: 'TEST later', title_en: 'TEST later', start_day: day(1), web_show: true });
  // an app that does not know the new fields leaves them as they were
  assert.equal(MR.saveOffer(db, admin, o.id, { name: 'TEST staff name', notes: 'TEST private note' }).web_show, 1);

  await new Promise((r) => { server.listen(0, '127.0.0.1', r); }); t.after(() => server.close());
  const at = `http://127.0.0.1:${server.address().port}`;
  const read = async () => (await (await fetch(`${at}/api/public/offers`)).json()).offers;
  const plain = { title_ar: 'TEST عرض', title_en: 'TEST offer', text_ar: 'TEST نص', text_en: 'TEST text', last_day: day(3), branches_ar: ['TEST الجش'], branches_en: ['TEST Jish'], photo: null };
  assert.deepEqual(await read(), [plain]);

  // the picture
  assert.throws(() => WO.setPhoto(db, branch, o.id, { photo: JPG.toString('base64') }), /administrator or marketing/);
  assert.throws(() => WO.photo(db, branch, o.id), /administrator or marketing/);
  assert.throws(() => WO.setPhoto(db, admin, o.id, { photo: Buffer.from('<svg>').toString('base64') }), /JPEG or PNG/);
  const first = WO.setPhoto(db, admin, o.id, { photo: `data:image/jpeg;base64,${JPG.toString('base64')}` }).photo;
  const url = (await read())[0].photo;
  assert.equal(url, `${at}/api/public/offers/${o.id}/photo?v=${first}`);
  const pic = await fetch(url);
  assert.equal(pic.headers.get('content-type'), 'image/jpeg');
  assert.deepEqual(Buffer.from(await pic.arrayBuffer()), JPG);
  WO.setPhoto(db, admin, o.id, { photo: JPG.toString('base64') });
  assert.equal(require('../src/filestore').readFile(db, first), null, 'the old picture is not kept');
  assert.equal((await fetch(`${at}/api/marketing/offers/${o.id}/photo`)).status, 401, 'the office address needs a sign-in');

  // taken off: gone for everyone outside, picture included
  MR.saveOffer(db, admin, o.id, { web_show: false });
  assert.deepEqual(await read(), []);
  assert.equal((await fetch(url)).status, 404);
  WO.removePhoto(db, admin, o.id);
  assert.throws(() => WO.photo(db, admin, o.id), /no picture/);
  const log = db.prepare("SELECT summary FROM audit_log WHERE action='MKT_OFFER_WEB' AND entity_id=? ORDER BY id").all(String(o.id)).map((r) => r.summary).join('\n');
  assert.match(log, /shown to customers[\s\S]*picture added[\s\S]*picture replaced[\s\S]*no longer shown to customers[\s\S]*picture removed/);
});
