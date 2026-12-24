'use strict';
// Come-back messages on made-up customers: who is picked, who is left out, one a day, off, refused, results. WhatsApp is a fake.
const test = require('node:test');
const assert = require('node:assert/strict');
const { openDb } = require('../src/db');
const C = require('../src/crmcore');
const CC = require('../src/crmdata');
const CP = require('../src/crmprofiles');
const CM = require('../src/crmcampaigns');
const CS = require('../src/crmsend');
const CA = require('../src/crmauto');

process.env.CUSTOMER_KEY_SECRET = 'TEST-secret-not-real';
process.env.CRM_PHONE_ENC_KEY = 'cd'.repeat(32);
const keys = C.keysFromEnv();
const env = { WHATSAPP_TOKEN: 'TEST-token', WHATSAPP_PHONE_NUMBER_ID: '111', WHATSAPP_APP_SECRET: 'TEST-app-secret', WHATSAPP_VERIFY_TOKEN: 'v' };
const TODAY = C.riyadhDay(new Date().toISOString());
const day = (n) => C.addDays(TODAY, n);
const noon = (n = 0, min = 0) => new Date(Date.parse(`${day(n)}T12:30:00+03:00`) + min * 60e3);
const phone = (i) => `+9665${String(72345678 + i * 1371).padStart(8, '0')}`;
const hashOf = (i) => C.phoneHash(keys, phone(i));

function setup() {
  const { db } = openDb(':memory:');
  const user = (role) => db.prepare('SELECT * FROM users WHERE role=? LIMIT 1').get(role), now = new Date().toISOString();
  db.prepare("INSERT INTO users (name, email, password_hash, role) VALUES ('TEST Marketing','mkt','x','MARKETING')").run();
  for (const role of ['MARKETING', 'ADMIN']) db.prepare('INSERT INTO user_contact (user_id, phone, wa_on, updated_at) VALUES (?,?,1,?)').run(user(role).id, `96650000000${role.length}`, now);
  db.prepare("INSERT INTO lw_branches (lw_id, name_en, ignored, seen_at) VALUES ('TB1','TEST One',0,?)").run(now);
  CC.setSetting(db, 'history_from', day(-200));
  let seq = 0;
  const x = { db, mkt: user('MARKETING'), admin: user('ADMIN'), cfo: user('CFO'), seq: () => ++seq };
  return x;
}
/** Every day up to `to` matches LazyWait's own totals, and the profiles are as of that day. */
function complete(x, to) {
  const has = new Set(x.db.prepare('SELECT cal_date FROM lw_reconcile').all().map((r) => r.cal_date));
  for (let d = day(-200); d <= to; d = C.addDays(d, 1)) if (!has.has(d)) x.db.prepare('INSERT INTO lw_reconcile (lw_branch, cal_date, our_orders, our_gross_h, our_vat_h, ok, checked_at) VALUES (?,?,0,0,0,1,?)').run('TB1', d, noon().toISOString());
  CP.rebuild(x.db, to);
}
function order(x, i, n) {
  const d = day(n), h = hashOf(i), t = `${d}T10:00:00.000Z`;
  x.db.prepare('INSERT INTO crm_phones (phone_hash, phone_enc, first_seen) VALUES (?,?,?) ON CONFLICT(phone_hash) DO NOTHING').run(h, C.encryptPhone(keys, phone(i)), t);
  x.db.prepare(`INSERT INTO lw_orders (order_ref, lw_branch, created_utc, local_ts, cal_date, local_hour, weekday, biz_date, channel_group, channel, order_type_class, status, total_h, tax_n, customer_key, origin, detail_at, first_seen, updated_at)
    VALUES (?,'TB1',?,?,?,13,0,?,'Till','Till','Pickup','PAID',4600,6000000000,?,'SYNC',?,?,?)`).run(`TESTREF${x.seq()}`, t, `${d} 13:00:00`, d, d, h, t, t, t);
}
function meta(answer = () => null) {
  const got = [];
  let seq = 0;
  const fetchImpl = async (url, o) => {
    const b = JSON.parse(o.body), a = answer(b);
    got.push({ to: b.to, body: b });
    return a ? { ok: false, status: 400, json: async () => ({ error: { code: a, message: 'TEST refusal' } }) } : { ok: true, status: 200, json: async () => ({ messages: [{ id: `wamid.A${++seq}${Math.random()}` }] }) };
  };
  return { got, fetchImpl };
}
const SECOND = { key: 'second_visit', template: 'second_ar', lang: 'ar', discount_code: 'BACK10', days: 21, max_away: 180, daily: 5 };
async function switchedOn(x, m, set = SECOND) {
  if (!CS.settings(x.db).on) CS.saveSettings(x.db, x.admin, { on: true, agreed: true, daily: 1000, from: '10:00', to: '21:00' }, env);
  CA.save(x.db, x.mkt, set);
  await CA.test(x.db, x.mkt, { key: set.key }, { fetchImpl: m.fetchImpl, env });
  CA.control(x.db, x.admin, { key: set.key, action: 'on' }, { env });
  m.got.length = 0;
}
const run = (x, m, n = 0, min = 0) => CS.minute(x.db, { fetchImpl: m.fetchImpl, env, at: noon(n, min) });
const of = (x, key = 'second_visit', at = new Date()) => CA.list(x.db, x.mkt, env, at).messages.find((m) => m.key === key);
const picks = (x) => x.db.prepare('SELECT * FROM crm_auto_picks ORDER BY id').all();

test('marketing writes and tests it, only the administrator switches it on, and it cannot change while it is on', async () => {
  const x = setup(), m = meta();
  assert.deepEqual(of(x).state, 'off'); assert.match(of(x).text_ar, /\{\{1\}\}/);
  assert.throws(() => CA.save(x.db, x.cfo, SECOND), /marketing/);
  assert.throws(() => CA.save(x.db, x.mkt, { ...SECOND, key: 'constructor' }), /not found/);
  assert.throws(() => CA.save(x.db, x.mkt, { ...SECOND, days: 200 }), /more than/);
  assert.throws(() => CA.save(x.db, x.mkt, { ...SECOND, daily: 0 }), /1 to 1,000/);
  assert.throws(() => CA.save(x.db, x.mkt, { ...SECOND, discount_code: '' }), /code/);
  assert.throws(() => CA.save(x.db, x.mkt, { ...SECOND, text: 'Only {{1}}' }), /\{\{2\}\}/);
  assert.equal(x.db.prepare('SELECT COUNT(*) n FROM crm_auto').get().n, 0, 'a refused message leaves nothing behind');
  CA.save(x.db, x.mkt, SECOND);
  assert.throws(() => CA.control(x.db, x.mkt, { key: 'second_visit', action: 'on' }, { env }), /administrator/);
  assert.throws(() => CA.control(x.db, x.admin, { key: 'second_visit', action: 'on' }, { env }), /not switched on yet/);
  CS.saveSettings(x.db, x.admin, { on: true, agreed: true }, env);
  assert.throws(() => CA.control(x.db, x.admin, { key: 'second_visit', action: 'on' }, { env }), /test of the message/);
  await CA.test(x.db, x.mkt, { key: 'second_visit' }, { fetchImpl: m.fetchImpl, env });
  assert.deepEqual(m.got[0].body.template.components[0].parameters.map((p) => p.text), ['BACK10', C.validUntil(TODAY).ar]);
  CA.control(x.db, x.admin, { key: 'second_visit', action: 'on' }, { env });
  assert.throws(() => CA.control(x.db, x.admin, { key: 'second_visit', action: 'on' }, { env }), /has changed/);
  assert.throws(() => CA.save(x.db, x.mkt, SECOND), /off first/);
  // nor by the ways of an ordinary campaign, which do not know these rules
  const id = x.db.prepare('SELECT campaign_id FROM crm_auto').get().campaign_id, card = /on its own card/;
  assert.throws(() => CS.saveMessage(x.db, x.mkt, { id, template: 'other', lang: 'ar' }), card);
  await assert.rejects(CS.sendTest(x.db, x.mkt, { id }, { fetchImpl: m.fetchImpl, env }), card);
  assert.throws(() => CS.control(x.db, x.mkt, { id, level: 1, action: 'pause' }), card);
  assert.throws(() => CM.setCode(x.db, x.mkt, { id, discount_code: 'OTHER' }), /stopped or replaced/);
  assert.deepEqual(CM.list(x.db, x.cfo).campaigns, [], 'it is not one of the campaigns');
  assert.equal(CM.list(x.db, x.cfo).come_back.messages.length, 3);
});

test('once a day: the right customers, up to the limit, one in ten left out, and nobody twice', async () => {
  const x = setup(), m = meta();
  for (let i = 0; i < 40; i++) order(x, i, -25 - i);        // one visit, 25 to 64 days ago
  order(x, 50, -5);                                         // too soon
  order(x, 51, -190);                                       // too long ago
  order(x, 52, -40); order(x, 52, -30);                     // two visits
  complete(x, day(-1));
  order(x, 0, 0);                                           // came back this morning
  CM.addOptOuts(x.db, x.mkt, keys, { numbers: phone(1) });
  await switchedOn(x, m);
  await run(x, m, 0, -300);
  assert.equal(picks(x).length, 0, 'nothing before the sending hours');
  const r = await run(x, m);
  assert.equal(r.sent, 5);
  await run(x, m, 0, 5);
  assert.equal(m.got.length, 5, 'the day is done');
  assert.deepEqual([-300, 0, 600].map((min) => of(x, 'second_visit', noon(0, min)).next_day), [day(1), day(1), day(1)], 'the page says when the next ones go out');
  assert.deepEqual([-300, 0, 600].map((min) => of(x, 'second_visit', noon(1, min)).next_day), [day(1), null, day(2)]);
  const first = picks(x), held = first.filter((p) => p.held);
  assert.deepEqual(first.filter((p) => !p.held).map((p) => p.phone_hash).sort(), m.got.map((g) => C.phoneHash(keys, C.normalizePhone(g.to).e164)).sort());
  assert.deepEqual(new Set(first.map((p) => p.phone_hash)), new Set(Array.from({ length: first.length }, (_, k) => hashOf(k + 2))), 'the most recent visitors first');
  for (const p of first) assert.equal(!!p.held, CA.internal.leftOut('second_visit', TODAY, p.phone_hash));
  await run(x, m, 1);
  assert.equal(m.got.length, 10);
  for (let n = 2; n < 12; n++) await run(x, m, n);
  const all = picks(x);
  assert.equal(new Set(all.map((p) => p.phone_hash)).size, all.length, 'nobody twice');
  for (const i of [0, 1, 50, 51, 52]) assert.ok(!all.some((p) => p.phone_hash === hashOf(i)));
  assert.ok(held.length < first.length);
  assert.equal(x.db.prepare("SELECT COUNT(*) n FROM notifications WHERE title LIKE '%is sent%'").get().n, 0, 'no message to the staff every day');
  // a campaign built now leaves these people alone, and the other way round
  assert.ok(!/9665|0572|5723/.test(JSON.stringify(all)));
});

test('a campaign that still runs and a come-back message never share a customer', async () => {
  const x = setup(), m = meta();
  for (let i = 0; i < 12; i++) order(x, i, -30);
  complete(x, day(-1));
  const c = CM.build(x.db, x.mkt, { preset: 'C1' });
  assert.equal(c.levels.reduce((a, l) => a + l.drawn, 0), 12);
  await switchedOn(x, m);
  await run(x, m);
  assert.equal(picks(x).length, 0);
  x.db.prepare("UPDATE crm_campaigns SET status='stopped' WHERE id=?").run(c.id);
  await run(x, m, 1);
  const n = picks(x).length;
  assert.ok(n >= 5);
  const d = CM.build(x.db, x.mkt, { preset: 'C1' });
  assert.equal(d.levels.reduce((a, l) => a + l.drawn, 0), 12 - n);
});

test('old profiles pick nobody; off takes the people in line out again', async () => {
  const x = setup(), m = meta();
  for (let i = 0; i < 12; i++) order(x, i, -40);
  complete(x, day(-9));
  await switchedOn(x, m);
  await run(x, m);
  assert.equal(picks(x).length, 0); assert.equal(CA.list(x.db, x.mkt, env).fresh, false);
  complete(x, day(-1));
  CS.saveSettings(x.db, x.admin, { daily: 2 }, env);
  await run(x, m, 0, 1);
  assert.equal(of(x).sent, 2); assert.equal(of(x).waiting, 3);
  CA.control(x.db, x.mkt, { key: 'second_visit', action: 'off' }, { env });
  assert.equal(of(x).waiting, 0); assert.equal(of(x).state, 'off');
  assert.equal(picks(x).filter((p) => !p.held).length, 2);
  assert.equal(x.db.prepare("SELECT COUNT(*) n FROM crm_level_sends WHERE state<>'done'").get().n, 0);
  await run(x, m, 1);
  assert.equal(m.got.length, 2);
});

test('off in the middle of a run: only what was handed over goes out, the others are free again', async () => {
  const x = setup(), m = meta();
  for (let i = 0; i < 12; i++) order(x, i, -40);
  complete(x, day(-1));
  await switchedOn(x, m);
  const before = m.got.length;
  let n = 0;
  await run(x, { ...m, fetchImpl: async (...a) => { if (++n === 1) CA.control(x.db, x.mkt, { key: 'second_visit', action: 'off' }, { env }); return m.fetchImpl(...a); } });
  assert.equal(m.got.length - before, 1);
  assert.deepEqual([of(x).state, of(x).sent, of(x).waiting], ['off', 1, 0]);
  assert.equal(picks(x).filter((p) => !p.held).length, 1);
});

test('people the limit held back yesterday are picked again with a new last day', async () => {
  const x = setup(), m = meta();
  for (let i = 0; i < 30; i++) order(x, i, -40);
  complete(x, day(-1));
  await switchedOn(x, m);
  CS.saveSettings(x.db, x.admin, { daily: 2 }, env);
  await run(x, m); await run(x, m, 1, 10); await run(x, m, 2, 20);
  assert.equal(m.got.length, 6);
  assert.equal(new Set(m.got.map((g) => g.to)).size, 6);
  assert.deepEqual(m.got.map((g) => g.body.template.components[0].parameters[1].text), [0, 0, 1, 1, 2, 2].map((n) => C.validUntil(day(n)).ar));
  // with old data nobody new is picked, and nobody gets yesterday's words either
  await run(x, m, 12, 30);
  assert.equal(m.got.length, 6); assert.equal(x.db.prepare("SELECT COUNT(*) n FROM crm_sends WHERE status='QUEUED'").get().n, 0);
});

test('WhatsApp refuses the message: it pauses, tells people, and goes on after a new test', async () => {
  const x = setup();
  let bad = false;
  const m = meta(() => (bad ? 132001 : null));
  for (let i = 0; i < 12; i++) order(x, i, -40);
  complete(x, day(-1));
  await switchedOn(x, m);
  bad = true;
  await run(x, m);
  assert.equal(of(x).state, 'paused'); assert.equal(of(x).pause_reason, 'template'); assert.equal(of(x).message.tested_at, null);
  assert.ok(x.db.prepare("SELECT COUNT(*) n FROM notifications WHERE title LIKE 'The come-back message%was paused' AND user_id=?").get(x.mkt.id).n === 1);
  await run(x, m, 1);
  assert.equal(of(x).last_day, TODAY, 'no new people while it is paused');
  bad = false;
  assert.throws(() => CA.control(x.db, x.mkt, { key: 'second_visit', action: 'continue' }, { env }), /test of the message/);
  const line = of(x).waiting;
  assert.ok(line > 0);
  assert.throws(() => CA.save(x.db, x.mkt, { ...SECOND, template: 'Wrong Name' }), /Template name/);
  assert.equal(of(x).waiting, line, 'a refused change leaves the people in line');
  CA.save(x.db, x.mkt, { ...SECOND, template: 'second_en', lang: 'en' });
  await CA.test(x.db, x.mkt, { key: 'second_visit' }, { fetchImpl: m.fetchImpl, env });
  CA.control(x.db, x.mkt, { key: 'second_visit', action: 'continue' }, { env });
  m.got.length = 0;
  await run(x, m, 2);
  assert.equal(m.got.length, 5); assert.equal(m.got[0].body.template.name, 'second_en');
  // the refusal may also come in after the day was finished
  const w = x.db.prepare("SELECT wamid FROM crm_sends WHERE status='SENT' LIMIT 1").get().wamid;
  CS.report(x.db, { id: w, status: 'failed', errors: [{ code: 131042 }] });
  assert.equal(of(x).state, 'paused'); assert.equal(of(x).pause_reason, 'billing');
});

test('results: who came back in 14 days, against the people left out', async () => {
  const x = setup(), m = meta();
  for (let i = 0; i < 6; i++) order(x, i, -60);
  complete(x, day(-1));
  await switchedOn(x, m);
  const id = x.db.prepare('SELECT campaign_id FROM crm_auto').get().campaign_id;
  const pick = (i, n, held) => { x.db.prepare('INSERT INTO crm_phones (phone_hash, phone_enc, first_seen) VALUES (?,?,?) ON CONFLICT(phone_hash) DO NOTHING').run(hashOf(i), 'x', day(-60));
    x.db.prepare('INSERT INTO crm_auto_picks (key, campaign_id, level, phone_hash, day, until, held) VALUES (?,?,?,?,?,?,?)').run('second_visit', id, Number(day(n).replaceAll('-', '')), hashOf(i), day(n), day(n + 13), held); };
  for (let i = 100; i < 200; i++) pick(i, -30, 0);
  for (let i = 200; i < 230; i++) pick(i, -30, 1);
  pick(300, -5, 0);                                                   // its 14 days are not over
  for (let i = 100; i < 130; i++) order(x, i, -20);                   // 30 of 100 came back in time
  order(x, 131, -10);                                                 // one too late
  order(x, 200, -30);                                                 // 1 of 30 left out
  const r = of(x).result;
  assert.deepEqual([r.messaged, r.left_out], [{ n: 100, back: 30 }, { n: 30, back: 1 }]);
  assert.equal(r.verdict, 'more');
  x.db.prepare('UPDATE crm_auto_picks SET held=0 WHERE phone_hash=?').run(hashOf(229));
  assert.equal(of(x).result.verdict, null, 'fewer than 30 left out say nothing yet');
});
