'use strict';
// The website's contact form: what a visitor writes lands in the Customer Inbox. Names and numbers are made up, marked TEST.
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { createServer } = require('../src/server');
const { openDb } = require('../src/db');
const IG = require('../src/instagram');
const SA = require('../src/socialai');
const SOC = require('../src/social');
const WEBC = require('../src/webcontact');

const form = (more = {}) => ({ id: crypto.randomUUID(), name: 'TEST Visitor', phone: '0500000001', email: 'test@example.com', type: 'GENERAL', message: 'TEST message', ...more });
function setup() {
  const { db } = openDb(':memory:');
  const admin = db.prepare("SELECT * FROM users WHERE role='ADMIN' AND active=1").get();
  db.prepare("INSERT INTO users (name, email, password_hash, role) VALUES ('TEST Marketing', 'web-test-mkt', 'x', 'MARKETING')").run();
  return { db, admin, mkt: db.prepare("SELECT * FROM users WHERE email='web-test-mkt'").get() };
}
const T = (db) => db.prepare("SELECT * FROM social_threads WHERE platform='WEBSITE' ORDER BY id DESC LIMIT 1").get();
const count = (db) => Number(db.prepare("SELECT COUNT(*) n FROM social_threads WHERE platform='WEBSITE'").get().n);

test('website form: a message becomes one conversation, Marketing is told, and the phone and e-mail are shown to call or write', () => {
  const { db, mkt } = setup(), f = form({ phone: '٠٥٠٠٠٠٠٠٠١', branch: { ar: 'الناصرة', en: 'Nasrah' } });
  assert.deepEqual(WEBC.receive(db, f, 'net'), { ok: true });
  assert.deepEqual(WEBC.receive(db, f, 'net'), { ok: true }); // pressed twice
  assert.equal(count(db), 1);
  const d = SOC.thread(db, mkt, T(db).id);
  assert.equal(d.thread.phone, '+966500000001');
  assert.equal(d.thread.email, 'test@example.com');
  assert.equal(d.thread.about, 'GENERAL');
  assert.equal(d.branches.find((b) => b.id === d.thread.branch_id).branch_name, 'Nasserah');
  assert.deepEqual(d.messages.map((m) => m.body), ['TEST message']);
  assert.deepEqual(d.answer, { ok: false, why: 'WEBSITE' });
  const told = db.prepare("SELECT title FROM notifications WHERE user_id=? AND link LIKE '#/social/%'").all(mkt.id);
  assert.deepEqual(told.map((x) => x.title), ['A customer on the website is waiting for a reply']);
  assert.equal(SOC.list(db, mkt, { platform: 'WEBSITE' }).threads.length, 1);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM ig_comments').get().n, 0); // a question is not a complaint
});

test('website form: nothing is answered from the inbox or by the AI; Answered is pressed by the person who called', async () => {
  const { db, mkt } = setup();
  WEBC.receive(db, form({ type: 'COMPLAINT', problem: 'QUALITY' }));
  const t = T(db);
  assert.equal(SOC.modeOf(db, t), 'OFF');
  assert.equal(t.ai_state, null);
  await assert.rejects(SOC.reply(db, mkt, t.id, { text: 'hello' }), /by phone or e-mail/);
  await assert.rejects(SA.draftNow(db, mkt, t.id));
  const row = () => db.prepare('SELECT * FROM ig_comments WHERE id=?').get(T(db).comment_row_id);
  assert.deepEqual([row().channel, row().topic, row().status], ['OTHER', 'QUALITY', 'OPEN']);
  assert.equal(IG.complaintsSummary(db, mkt).total, 1);
  SOC.update(db, mkt, t.id, { status: 'ANSWERED' });
  assert.deepEqual([T(db).status, T(db).handled_by, row().status], ['ANSWERED', mkt.id, 'REPLIED']);
  SOC.update(db, mkt, t.id, { status: 'OPEN' });
  assert.equal(row().status, 'OPEN');
});

test('website form: wrong fields are refused by name, a robot is not told, and too many messages are stopped', () => {
  const { db } = setup();
  const field = (more, want) => assert.throws(() => WEBC.receive(db, form(more)), (e) => e.status === 400 && e.data.field === want, want);
  field({ name: ' ' }, 'name'); field({ phone: '12' }, 'phone'); field({ phone: '' }, 'phone'); field({ email: 'a@b' }, 'email'); field({ email: 'a@b.com?cc=x@y.com' }, 'email');
  field({ message: '' }, 'message'); field({ message: 'x'.repeat(3001) }, 'message'); field({ type: 'X' }, 'type'); field({ id: 'x' }, 'message');
  assert.deepEqual(WEBC.receive(db, form({ website: 'http://spam' })), { ok: true });
  assert.equal(count(db), 0);
  WEBC.receive(db, form({ email: '' }));
  assert.equal(T(db).contact_email, null);
  const many = (k, n, f) => { for (let i = 0; i < n; i += 1) WEBC.receive(db, form(f(i)), k); };
  many('a', WEBC.internal.PER_NETWORK_HOUR, (i) => ({ phone: `05100000${10 + i}` }));
  assert.throws(() => WEBC.receive(db, form({ phone: '0520000000' }), 'a'), (e) => e.status === 429);
  many('b', WEBC.internal.PER_PHONE_DAY, () => ({ phone: '0530000000' }));
  assert.throws(() => WEBC.receive(db, form({ phone: '+966530000000' }), 'c'), (e) => e.status === 429);
  // the network's hash goes after a day
  db.prepare('UPDATE social_threads SET created_at=?').run(new Date(Date.now() - 2 * 864e5).toISOString());
  WEBC.receive(db, form(), 'a');
  assert.equal(Number(db.prepare('SELECT COUNT(from_hash) n FROM social_threads').get().n), 1);
});

test('website form: the branch is found although the website spells it differently, and never guessed', () => {
  const { db } = setup(), name = (en) => db.prepare('SELECT branch_name FROM branches WHERE id=?').get(WEBC.internal.branchOf(db, en))?.branch_name ?? null;
  const want = { Safwa: 'Safwa', Awamiyah: 'Awamiyah', Awjam: 'Awjam', Nasrah: 'Nasserah', Qudaih: 'Qudaih', Murooj: 'Murooj', 'City Mall': 'CityMall', Jarodiyah: 'Jaroodiyah', Majediyah: 'Majediyah', Dahiyah: 'Dhahiyah',
    Zohor: 'Zuhoor', Malath: 'Malath', Qurtoba: 'Qurtuba', 'Al Jish': 'Jish', 'Al Shubaily': 'Shubailiy', Rabiyah: null, 'Ayah': null };
  assert.deepEqual(Object.fromEntries(Object.keys(want).map((k) => [k, name(k)])), want);
});

test('website form: only the website’s pages may send it from a browser; every other route stays closed to them', async (t) => {
  const { server, db } = createServer({ dbFile: ':memory:' });
  await new Promise((r) => { server.listen(0, '127.0.0.1', r); }); t.after(() => server.close());
  const at = `http://127.0.0.1:${server.address().port}`, site = 'https://www.spicymeal.com.sa';
  const go = (path, method, origin, body) => fetch(at + path, { method, headers: { Origin: origin, 'Sec-Fetch-Site': 'same-site', ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body && JSON.stringify(body) });
  const asked = await go('/api/public/contact', 'OPTIONS', site);
  assert.equal(asked.status, 204);
  assert.equal(asked.headers.get('access-control-allow-origin'), site);
  assert.equal(asked.headers.get('access-control-allow-credentials'), null);
  const sent = await go('/api/public/contact', 'POST', site, form());
  assert.equal(sent.status, 200);
  assert.equal(sent.headers.get('access-control-allow-origin'), site);
  assert.equal(count(db), 1);
  const wrong = await go('/api/public/contact', 'POST', site, form({ phone: '1' }));
  assert.deepEqual([wrong.status, (await wrong.json()).field], [400, 'phone']);
  const other = await go('/api/public/contact', 'POST', 'https://evil.example', form());
  assert.equal(other.status, 403);
  assert.equal(other.headers.get('access-control-allow-origin'), null);
  assert.equal((await go('/api/public/contact', 'OPTIONS', 'https://evil.example')).headers.get('access-control-allow-origin'), null);
  const login = await go('/api/login', 'POST', site, { email: 'x', password: 'x' });
  assert.equal(login.status, 403);
  assert.equal(login.headers.get('access-control-allow-origin'), null);
  assert.equal(count(db), 1);
});
