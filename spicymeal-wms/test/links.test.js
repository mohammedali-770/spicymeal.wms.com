'use strict';
// Marketing's short links: adding and changing them, where a visitor is sent, the link page, the counts and the QR code.
const test = require('node:test');
const assert = require('node:assert/strict');
const { openDb } = require('../src/db');
const { createServer } = require('../src/server');
const S = require('../src/services');
const LK = require('../src/links');
const MR = require('../src/mktresults');

const PHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Instagram 350.0';
function setup() {
  const { db } = openDb(':memory:');
  const u = (role) => db.prepare('SELECT * FROM users WHERE id=?').get(Number(db.prepare("INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, 'x', ?)").run(`TEST ${role}`, `test-links-${role}-${Date.now()}-${Math.random()}`, role).lastInsertRowid));
  return { db, mkt: u('MARKETING'), acc: u('ACCOUNTANT') };
}
const find = (db, u, id) => LK.list(db, u, 'https://x.test').links.find((l) => l.id === id);

test('links: only marketing and the administrator; the address and the short name are checked; the short name never changes', () => {
  const { db, mkt, acc } = setup();
  assert.throws(() => LK.list(db, acc), /Only the administrator or marketing/);
  assert.throws(() => LK.save(db, acc, null, { name: 'TEST', target: 'https://a.example' }), /Only the administrator or marketing/);
  for (const t of ['', 'http://a.example', 'javascript:alert(1)', 'https://localhost', 'https://u:p@a.example', '/api/admin', '//a.example']) assert.throws(() => LK.save(db, mkt, null, { name: 'TEST', target: t }), /address/, t);
  for (const c of ['a', '-ab', 'ab-', 'a b', 'عرض', 'x'.repeat(31)]) assert.throws(() => LK.save(db, mkt, null, { name: 'TEST', target: 'https://a.example', code: c }), /short name is 2 to 30/, c);
  const a = LK.save(db, mkt, null, { name: 'TEST Menu', target: 'https://a.example/menu?x=1', code: 'Menu' });
  assert.deepEqual([a.code, a.target, a.active, a.on_page], ['menu', 'https://a.example/menu?x=1', 1, 0]);
  assert.throws(() => LK.save(db, mkt, null, { name: 'TEST', target: 'https://b.example', code: 'menu' }), /already has this short name/);
  assert.throws(() => LK.save(db, mkt, a.id, { code: 'other' }), /cannot be changed/);
  const b = LK.save(db, mkt, null, { name: 'TEST made up', target: '/info/offers' });
  assert.match(b.code, /^[a-z2-9]{5}$/);
  assert.throws(() => LK.save(db, mkt, b.id, { on_page: true }), /Arabic title is required/);
  LK.save(db, mkt, a.id, { target: 'https://b.example/' });
  assert.match(db.prepare("SELECT summary FROM audit_log WHERE action='MKT_LINK_EDIT' ORDER BY id DESC LIMIT 1").get().summary, /now opens https:\/\/b\.example\/ \(before: https:\/\/a\.example\/menu\?x=1\)/, 'the earlier address stays readable');
});

test('links: visits are counted per day, the QR code apart, previews and the ERP’s own checks not at all; an ended link opens the link page', () => {
  const { db, mkt } = setup();
  const today = S.today();
  const a = LK.save(db, mkt, null, { name: 'TEST Offer', target: 'https://a.example/', code: 'offer', on_page: true, title_ar: 'عرض تجربة', title_en: 'TEST <offer>' });
  assert.deepEqual(LK.go(db, 'OFFER', { agent: PHONE }), { status: 302, location: 'https://a.example/' });
  LK.go(db, 'offer', { agent: PHONE, scan: true });
  LK.go(db, 'offer', { agent: 'WhatsApp/2.24' }); LK.go(db, 'offer', { agent: 'facebookexternalhit/1.1' }); LK.go(db, 'offer', { agent: '' }); LK.go(db, 'offer', { agent: PHONE, head: true });
  db.prepare('INSERT INTO mkt_link_days (link_id, day, visits, scans) VALUES (?,?,10,4)').run(a.id, S.addDays(today, -10));
  db.prepare('INSERT INTO mkt_link_days (link_id, day, visits, scans) VALUES (?,?,100,0)').run(a.id, S.addDays(today, -60));
  const x = find(db, mkt, a.id);
  assert.deepEqual([x.week, x.month, x.all], [{ visits: 2, scans: 1 }, { visits: 12, scans: 5 }, { visits: 112, scans: 5 }]);
  const d = LK.days(db, mkt, a.id).days;
  assert.deepEqual([d.length, d[29], d[19]], [30, { day: today, visits: 2, scans: 1 }, { day: S.addDays(today, -10), visits: 10, scans: 4 }]);

  const page = LK.page(db, { agent: PHONE });
  assert.equal(page.status, 200);
  assert.match(page.html, /href="\/go\/offer">عرض تجربة</); assert.match(page.html, /TEST &lt;offer&gt;/);
  assert.equal(LK.list(db, mkt, '').page.week.visits, 1);
  assert.equal(LK.days(db, mkt, 0).days[29].visits, 1);

  const b = LK.save(db, mkt, null, { name: 'TEST Old', target: 'https://b.example/', code: 'old', last_day: S.addDays(today, -1), on_page: true, title_ar: 'قديم', title_en: 'TEST old' });
  const ended = LK.go(db, 'old', { agent: PHONE });
  assert.equal(ended.status, 404); assert.match(ended.html, /This link has ended/); assert.doesNotMatch(ended.html, /\/go\/old/);
  assert.equal(find(db, mkt, b.id).state, 'ENDED'); assert.equal(find(db, mkt, b.id).week.visits, 1, 'people who still scan an old code are counted');
  LK.save(db, mkt, b.id, { last_day: '' }); assert.equal(LK.go(db, 'old', { agent: PHONE }).status, 302);
  LK.save(db, mkt, a.id, { active: false });
  assert.match(LK.go(db, 'offer', {}).html, /This link is not in use/);
  assert.equal(LK.go(db, 'never-was', {}).status, 404);
});

test('links: the visits of an offer’s links during its days show in the Offer check', () => {
  const { db, mkt } = setup();
  const o = MR.saveOffer(db, mkt, null, { name: 'TEST Offer', start_day: '2026-11-01', end_day: '2026-11-10', lw_branches: [] });
  const a = LK.save(db, mkt, null, { name: 'TEST Banner', target: 'https://a.example/', code: 'banner', offer_id: o.id });
  LK.save(db, mkt, null, { name: 'TEST Other', target: 'https://a.example/', code: 'other' });
  for (const [day, v, s] of [['2026-10-31', 50, 0], ['2026-11-01', 5, 2], ['2026-11-10', 7, 7], ['2026-11-11', 90, 0]]) db.prepare('INSERT INTO mkt_link_days (link_id, day, visits, scans) VALUES (?,?,?,?)').run(a.id, day, v, s);
  assert.deepEqual(MR.offerCheck(db, mkt, o.id).links, [{ id: a.id, name: 'TEST Banner', code: 'banner', visits: 12, scans: 9 }]);
});

test('links: through the server a visitor is sent on without signing in, and the QR code carries the short address', async (t) => {
  const { server, db } = createServer({ dbFile: ':memory:' });
  const mkt = db.prepare("SELECT * FROM users WHERE email='admin'").get();
  const a = LK.save(db, mkt, null, { name: 'TEST Menu', target: 'https://a.example/menu', code: 'menu' });
  await new Promise((r) => { server.listen(0, '127.0.0.1', r); }); t.after(() => server.close());
  const at = `http://127.0.0.1:${server.address().port}`;
  const get = (p, headers = { 'User-Agent': PHONE }) => fetch(at + p, { redirect: 'manual', headers });
  const r = await get('/go/menu?q');
  assert.deepEqual([r.status, r.headers.get('location'), r.headers.get('cache-control'), r.headers.get('set-cookie')], [302, 'https://a.example/menu', 'no-store', null]);
  assert.equal(find(db, mkt, a.id).week.scans, 1);
  assert.equal((await get('/links')).status, 200); assert.equal((await get('/go/nothing')).status, 404);
  assert.equal((await get('/api/marketing/links')).status, 401);
  const q = LK.qr(db, mkt, a.id, 'https://erp.example.test');
  assert.equal(q.url, 'https://erp.example.test/go/menu'); assert.equal(q.rows.length, q.rows[0].length); assert.match(q.rows[0], /^1111111/); assert.match(q.svg, /^<svg/);
});
