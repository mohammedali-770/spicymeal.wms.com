'use strict';
// One-tap ratings on made-up customers: who is asked, the page, the complaint a low one opens, the scorecard. WhatsApp is a fake.
const test = require('node:test');
const assert = require('node:assert/strict');
const { openDb } = require('../src/db');
const C = require('../src/crmcore');
const CM = require('../src/crmcampaigns');
const CS = require('../src/crmsend');
const CP = require('../src/complaints');
const D = require('../src/dashboard');
const R = require('../src/ratings');

process.env.CUSTOMER_KEY_SECRET = 'TEST-secret-not-real';
process.env.CRM_PHONE_ENC_KEY = 'cd'.repeat(32);
const keys = C.keysFromEnv();
const env = { WHATSAPP_TOKEN: 'TEST-token', WHATSAPP_PHONE_NUMBER_ID: '111', WHATSAPP_APP_SECRET: 'TEST-app-secret', WHATSAPP_VERIFY_TOKEN: 'v' };
const TODAY = C.riyadhDay(new Date().toISOString());
const day = (n) => C.addDays(TODAY, n);
const noon = (n = 0, min = 0) => new Date(Date.parse(`${day(n)}T12:30:00+03:00`) + min * 60e3);
const phone = (i) => `+9665${String(72345678 + i * 1371).padStart(8, '0')}`;
const hashOf = (i) => C.phoneHash(keys, phone(i));
const BASE = 'https://erp.example';
const ASK = { template: 'rate_ar', lang: 'ar', daily: 6, gap: 30 };

function setup() {
  const { db } = openDb(':memory:');
  const user = (role) => db.prepare('SELECT * FROM users WHERE role=? LIMIT 1').get(role), now = new Date().toISOString();
  db.prepare("INSERT INTO users (name, email, password_hash, role) VALUES ('TEST Marketing','mkt','x','MARKETING')").run();
  for (const role of ['MARKETING', 'ADMIN']) db.prepare('INSERT INTO user_contact (user_id, phone, wa_on, updated_at) VALUES (?,?,1,?)').run(user(role).id, `96650000000${role.length}`, now);
  const br = db.prepare("SELECT id FROM branches WHERE active=1 ORDER BY id LIMIT 2").all().map((b) => b.id);
  db.prepare("INSERT INTO lw_branches (lw_id, name_en, name_ar, branch_id, ignored, seen_at) VALUES ('TB1','TEST One','فرع أول',?,0,?), ('TB2','TEST Two',NULL,?,0,?)").run(br[0], now, br[1], now);
  let seq = 0;
  return { db, br, mkt: user('MARKETING'), admin: user('ADMIN'), cfo: user('CFO'), seq: () => ++seq };
}
function order(x, i, n, { branch = 'TB1', status = 'PAID', type = 'Pickup', total = 4600, group = 'Till', read = true } = {}) {
  const d = day(n), h = hashOf(i), t = `${d}T10:00:00.000Z`, ref = `TESTREF${x.seq()}`;
  x.db.prepare('INSERT INTO crm_phones (phone_hash, phone_enc, first_seen) VALUES (?,?,?) ON CONFLICT(phone_hash) DO NOTHING').run(h, C.encryptPhone(keys, phone(i)), t);
  x.db.prepare(`INSERT INTO lw_orders (order_ref, order_number, lw_branch, created_utc, local_ts, cal_date, local_hour, weekday, biz_date, channel_group, channel, order_type_class, status, total_h, tax_n, customer_key, origin, detail_at, first_seen, updated_at)
    VALUES (?,?,?,?,?,?,13,0,?,?,'Till',?,?,?,6000000000,?,'SYNC',?,?,?)`).run(ref, `A-${i}`, branch, t, `${d} 13:00:00`, d, d, group, type, status, total, read ? h : null, read ? t : null, t, t);
  return ref;
}
function meta(answer = () => null) {
  const got = [];
  let seq = 0;
  const fetchImpl = async (url, o) => {
    const b = JSON.parse(o.body), a = answer(b);
    got.push({ to: b.to, words: b.template.components[0].parameters.map((p) => p.text), who: C.phoneHash(keys, C.normalizePhone(b.to).e164) });
    return a ? { ok: false, status: 400, json: async () => ({ error: { code: a, message: 'TEST refusal' } }) } : { ok: true, status: 200, json: async () => ({ messages: [{ id: `wamid.R${++seq}${Math.random()}` }] }) };
  };
  return { got, fetchImpl };
}
async function switchedOn(x, m, set = ASK) {
  if (!CS.settings(x.db).on) CS.saveSettings(x.db, x.admin, { on: true, agreed: true, daily: 1000, from: '10:00', to: '21:00' }, env);
  R.save(x.db, x.mkt, set, BASE);
  await R.test(x.db, x.mkt, BASE, { fetchImpl: m.fetchImpl, env });
  R.control(x.db, x.admin, { action: 'on' }, { env });
  m.got.length = 0;
}
const run = (x, m, n = 0, min = 0) => CS.minute(x.db, { fetchImpl: m.fetchImpl, env, at: noon(n, min) });
const tokenOf = (g) => g.words[1].slice(`${BASE}/rate/`.length);

test('marketing writes and tests it, only the administrator switches it on', async () => {
  const x = setup(), m = meta(), s = R.list(x.db, x.mkt).setup;
  assert.equal(s.state, 'off'); assert.match(s.text_ar, /\{\{2\}\}/); assert.match(s.text_en, /STOP/);
  assert.throws(() => R.list(x.db, x.cfo), /marketing/);
  assert.throws(() => R.save(x.db, x.cfo, ASK, BASE), /marketing/);
  assert.throws(() => R.save(x.db, x.mkt, { ...ASK, daily: 0 }, BASE), /1 to 1,000/);
  assert.throws(() => R.save(x.db, x.mkt, { ...ASK, gap: 3 }, BASE), /7 to 365/);
  assert.throws(() => R.save(x.db, x.mkt, { ...ASK, text: 'No link {{1}}' }, BASE), /\{\{2\}\}/);
  assert.equal(x.db.prepare('SELECT COUNT(*) n FROM crm_auto').get().n, 0);
  R.save(x.db, x.mkt, ASK, BASE);
  CS.saveSettings(x.db, x.admin, { on: true, agreed: true }, env);
  assert.throws(() => R.control(x.db, x.mkt, { action: 'on' }, { env }), /administrator/);
  assert.throws(() => R.control(x.db, x.admin, { action: 'on' }, { env }), /test of the message/);
  assert.throws(() => R.control(x.db, x.admin, { action: 'jump' }, { env }), /switch on/);
  await R.test(x.db, x.mkt, BASE, { fetchImpl: m.fetchImpl, env });
  assert.deepEqual(m.got[0].words, ['العليا', `${BASE}/rate/example`]);
  assert.match(R.page(x.db, 'example').html, /لا يُحفظ/);
  assert.equal(R.answer(x.db, 'example', { stars: 1 }), false);
  assert.equal(R.control(x.db, x.admin, { action: 'on' }, { env }).state, 'on');
  assert.throws(() => R.save(x.db, x.mkt, ASK, BASE), /off first/);
  const CA = require('../src/crmauto');
  assert.throws(() => CA.control(x.db, x.admin, { key: 'rating', action: 'off' }, { env }), /not found/);
  assert.equal(CM.list(x.db, x.cfo).come_back.messages.length, 3, 'it is not one of the come-back messages');
  assert.deepEqual(CM.list(x.db, x.cfo).campaigns, []);
});

test('the day after: only customers who can be asked, once each, spread over the branches', async () => {
  const x = setup(), m = meta();
  for (let i = 0; i < 20; i++) order(x, i, -1);
  for (let i = 20; i < 24; i++) order(x, i, -1, { branch: 'TB2' });
  order(x, 0, -1);                                          // two orders on the day: asked about one
  order(x, 30, -1, { group: 'Delivery apps' });             // the app's own customer
  order(x, 31, -1, { status: 'CANCELLED' });
  order(x, 32, -1, { status: 'REFUND', total: -4600 });
  order(x, 33, -2);                                         // two days old
  order(x, 34, 0);                                          // today: tomorrow's turn
  order(x, 35, -1); CM.addOptOuts(x.db, x.mkt, keys, { numbers: phone(35) });
  order(x, 36, -1); x.db.prepare('UPDATE crm_phones SET shared_manual=1 WHERE phone_hash=?').run(hashOf(36));
  await switchedOn(x, m, { ...ASK, daily: 40 });
  await run(x, m, 0, -300); assert.equal(m.got.length, 0, 'nothing before the sending hours');
  await run(x, m);
  assert.deepEqual(m.got.map((g) => g.who).sort(), Array.from({ length: 24 }, (_, i) => hashOf(i)).sort());
  assert.equal(new Set(m.got.map((g) => g.words[1])).size, 24);
  assert.ok(m.got.some((g) => g.words[0] === 'فرع أول') && m.got.some((g) => g.words[0] === 'TEST Two'));
  await run(x, m, 0, 5); assert.equal(m.got.length, 24, 'the day is done');
  for (let i = 0; i < 6; i++) order(x, i, 0);
  m.got.length = 0;
  await run(x, m, 1);
  assert.deepEqual(m.got.map((g) => g.who), [hashOf(34)], 'nobody is asked twice within 30 days');
  assert.ok(!/9665|5723/.test(JSON.stringify(x.db.prepare('SELECT * FROM crm_ratings').all())), 'no number beside a rating');
});

test('a small number a day takes from every branch, and waits for yesterday to be read', async () => {
  const x = setup(), m = meta();
  for (let i = 0; i < 20; i++) order(x, i, -1);
  for (let i = 20; i < 23; i++) order(x, i, -1, { branch: 'TB2' });
  const late = order(x, 40, -1, { read: false });
  await switchedOn(x, m);
  await run(x, m); assert.equal(m.got.length, 0, 'an order of yesterday is still to be read');
  await run(x, m, 0, 240); assert.equal(m.got.length, 6, 'from 16:00 it goes ahead without it');
  assert.equal(m.got.filter((g) => g.words[0] === 'TEST Two').length, 3);
  assert.ok(late);
  // switched off while people wait: they are not asked, and nothing of them stays
  const y = setup(), k = meta(() => 130429);
  order(y, 1, -1); await switchedOn(y, meta());
  await run(y, k); assert.equal(R.list(y.db, y.mkt, {}, env).setup.waiting, 1);
  R.control(y.db, y.mkt, { action: 'off' }, { env });
  assert.equal(y.db.prepare('SELECT COUNT(*) n FROM crm_ratings').get().n, 0);
});

test('refused by WhatsApp: it pauses by itself and says why', async () => {
  const x = setup(), m = meta(() => 132001);
  order(x, 1, -1); await switchedOn(x, meta());
  await run(x, m);
  const s = R.list(x.db, x.mkt, {}, env).setup;
  assert.deepEqual([s.state, s.pause_reason], ['paused', 'template']);
  assert.equal(x.db.prepare("SELECT COUNT(*) n FROM notifications WHERE title='Asking customers for a rating was paused' AND link='#/instagram?tab=ratings'").get().n >= 1, true);
});

test('the page: one tap is an answer, another star within 30 minutes, then it is final', async () => {
  const x = setup(), m = meta();
  for (let i = 0; i < 3; i++) order(x, i, -1);
  await switchedOn(x, m); await run(x, m);
  const [a, b, c] = m.got.map(tokenOf), at = noon(0, 60);
  let p = R.page(x.db, a, {}, at);
  assert.equal(p.status, 200); assert.match(p.html, /dir="rtl"/); assert.equal((p.html.match(/name="stars"/g) || []).length, 5); assert.doesNotMatch(p.html, /<script|<textarea/);
  assert.match(R.page(x.db, a, { l: 'en' }, at).html, /How was your order\?/);
  for (const bad of [{ stars: 0 }, { stars: 6 }, { stars: 'x' }, { send: '1', comment: 'first' }, {}]) assert.equal(R.answer(x.db, a, bad, at), false);
  assert.equal(R.answer(x.db, 'A'.repeat(22), { stars: 5 }, at), false); assert.equal(R.page(x.db, 'A'.repeat(22)).status, 404); assert.equal(R.page(x.db, "x' OR 1=1").status, 404);
  assert.equal(R.answer(x.db, a, { stars: '5' }, at), true);
  assert.match(R.page(x.db, a, {}, at).html, /هل تريد إضافة شيء/);
  assert.equal(R.answer(x.db, a, { stars: '2' }, noon(0, 80)), true);
  p = R.page(x.db, a, { l: 'en' }, noon(0, 80)); assert.match(p.html, /<legend>We are sorry\. What went wrong\?/); assert.match(p.html, /value="WRONG"/);
  assert.equal(R.closeDue(x.db, noon(0, 89)), 0);
  assert.equal(R.answer(x.db, a, { send: '1', reason: 'WRONG', comment: ' <b>No sauce</b>\r\n' }, noon(0, 85)), true);
  assert.equal(R.answer(x.db, a, { stars: '5' }, noon(0, 86)), false, 'sent: final');
  p = R.page(x.db, a, {}, noon(0, 86)); assert.doesNotMatch(p.html, /<form/); assert.match(p.html, /★★☆☆☆/);
  // a tap without a comment becomes final after 30 minutes
  R.answer(x.db, b, { stars: 3 }, at); R.answer(x.db, c, { stars: 4 }, at);
  assert.equal(R.answer(x.db, b, { stars: 5 }, noon(0, 91)), false);
  assert.equal(R.closeDue(x.db, noon(0, 91)), 2); assert.equal(R.closeDue(x.db, noon(0, 92)), 0);
  // a comment written slowly still arrives, once, and joins the complaint already open
  const texts = () => x.db.prepare("SELECT comment_text FROM ig_comments WHERE source='RATING' ORDER BY id").all().map((r) => r.comment_text);
  assert.deepEqual(texts(), ['★★☆☆☆ صنف ناقص أو خطأ: <b>No sauce</b>', '★★★☆☆ (لم يختر سببًا)']);
  assert.equal(R.answer(x.db, b, { send: '1', reason: 'SLOW', comment: 'late words' }, noon(0, 95)), true);
  assert.equal(R.answer(x.db, b, { send: '1', comment: 'again' }, noon(0, 96)), false);
  assert.deepEqual(texts()[1], '★★★☆☆ التأخير: late words');
  // complaints: the two low ones, with the order, for marketing and the branch
  const list = CP.list(x.db, x.mkt, { complaints: '1', status: 'FOLLOW' }).comments;
  assert.deepEqual(list.map((k) => [k.comment_text, k.topic, k.channel, k.branch_id, k.follow.state]).sort(), [['★★★☆☆ التأخير: late words', 'SLOW', 'WHATSAPP', x.br[0], 'OPEN'], ['★★☆☆☆ صنف ناقص أو خطأ: <b>No sauce</b>', 'QUALITY', 'WHATSAPP', x.br[0], 'OPEN']].sort());
  assert.ok(list.every((k) => /^A-\d$/.test(k.follow.order_ref)));
  assert.ok(x.db.prepare("SELECT COUNT(*) n FROM notifications WHERE title='A low rating opened a complaint'").get().n >= 4);
  // the link ends after 14 days
  const y = setup(), k = meta(); order(y, 1, -1); await switchedOn(y, k); await run(y, k);
  assert.equal(R.answer(y.db, tokenOf(k.got[0]), { stars: 5 }, noon(15)), false); assert.match(R.page(y.db, tokenOf(k.got[0]), {}, noon(15)).html, /لم يعد يعمل/);
  assert.equal(R.answer(y.db, tokenOf(k.got[0]), { stars: 5 }, noon(14)), true);
});

test('the ERP page: averages by branch, the number on a press, and the Branch Scorecard', async () => {
  const x = setup(), m = meta();
  for (let i = 0; i < 3; i++) order(x, i, -1);
  for (let i = 3; i < 5; i++) order(x, i, -1, { branch: 'TB2' });
  await switchedOn(x, m); await run(x, m);
  const at = noon(0, 60), by = (name) => m.got.filter((g) => g.words[0] === name).map(tokenOf), one = by('فرع أول'), two = by('TEST Two');
  R.answer(x.db, one[0], { stars: 5 }, at); R.answer(x.db, one[1], { stars: 4 }, at); R.answer(x.db, two[0], { stars: 1 }, at);
  R.closeDue(x.db, noon(0, 120));
  const r = R.list(x.db, x.mkt, {}, env, noon(0, 120));
  assert.deepEqual([r.totals.asked, r.totals.rated, r.totals.low, r.totals.average], [5, 3, 1, 3.3]);
  assert.deepEqual(r.branches.map((b) => [b.asked, b.rated, b.average]), [[2, 1, 1], [3, 2, 4.5]], 'the lowest first');
  assert.deepEqual(R.list(x.db, x.mkt, { low: '1' }, env, noon(0, 120)).ratings.map((q) => [q.stars, q.complaint]), [[1, { state: 'OPEN', late: false }]]);
  assert.ok(!/phone|token|9665/.test(JSON.stringify(r.ratings)));
  const id = r.ratings.find((q) => q.stars === 1).id;
  assert.match(R.number(x.db, x.mkt, keys, id).phone, /^\+9665/);
  assert.throws(() => R.number(x.db, x.cfo, keys, id), /marketing/);
  assert.equal(x.db.prepare("SELECT COUNT(*) n FROM crm_access WHERE action='reveal'").get().n, 1);
  const s = D.branchScorecard(x.db, x.admin, { from: day(-1), to: day(1) }).branches, bi = (i) => s.find((b) => b.branch_id === x.br[i]);
  assert.deepEqual([bi(0).rating, bi(0).rated, bi(1).rating, bi(1).lost.complaints], [4.5, 2, 1, 0], 'no points by itself');
});

test('over the web: the form posts without signing in, and nothing else opens', async () => {
  const { createServer } = require('../src/server');
  const { server, db } = createServer({ dbFile: ':memory:', timers: false });
  await new Promise((ok) => server.listen(0, ok));
  const url = `http://127.0.0.1:${server.address().port}`, post = (path, body) => fetch(url + path, { method: 'POST', redirect: 'manual', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body });
  try {
    const now = new Date().toISOString(), adm = db.prepare("SELECT id FROM users WHERE role='ADMIN'").get().id, token = 'abcdefghijklmnopqrstuv';
    db.prepare("INSERT INTO crm_campaigns (id, code, version, name, rule_key, params, split, freeze_day, status, created_by, created_at) VALUES (900,'AUTO-rating',1,'x','rating','{}','{}',?,'auto',?,?)").run(TODAY, adm, now);
    db.prepare("INSERT INTO crm_ratings (token, campaign_id, level, phone_hash, order_ref, lw_branch, order_day, lang, asked_day) VALUES (?,900,1,'aaaaaaaaaaaa','R1','TB9',?,'en',?)").run(token, TODAY, TODAY);
    const g = await fetch(`${url}/rate/${token}`);
    assert.equal(g.status, 200); assert.match(await g.text(), /How was your order\?/);
    const p = await post(`/rate/${token}?l=en`, 'stars=2');
    assert.deepEqual([p.status, p.headers.get('location')], [303, `/rate/${token}?l=en`]);
    assert.equal((await post(`/rate/${token}`, `send=1&reason=SLOW&comment=${encodeURIComponent('Waited 50 minutes')}`)).status, 303);
    assert.equal(db.prepare("SELECT comment_text FROM ig_comments WHERE source='RATING'").get().comment_text, '★★☆☆☆ It took too long: Waited 50 minutes');
    await post(`/rate/${token}`, 'comment=' + 'x'.repeat(2e4)).then((r) => assert.equal(r.status, 413), () => {});   // too large: refused, or cut off
    assert.equal((await fetch(`${url}/rate/${'z'.repeat(22)}`)).status, 404);
    assert.equal((await fetch(`${url}/rate/${token}`, { method: 'DELETE' })).status, 405);
    assert.equal((await fetch(`${url}/api/ratings`)).status, 401);
  } finally { server.close(); }
});
