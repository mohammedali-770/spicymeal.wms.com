'use strict';
// A campaign level sent by the ERP itself, on made-up customers. WhatsApp is a fake: nothing leaves this computer.
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { openDb } = require('../src/db');
const C = require('../src/crmcore');
const CC = require('../src/crmdata');
const CM = require('../src/crmcampaigns');
const CS = require('../src/crmsend');
const WA = require('../src/whatsapp');

process.env.CUSTOMER_KEY_SECRET = 'TEST-secret-not-real';
process.env.CRM_PHONE_ENC_KEY = 'cd'.repeat(32);
const keys = C.keysFromEnv();
const env = { WHATSAPP_TOKEN: 'TEST-token', WHATSAPP_PHONE_NUMBER_ID: '111', WHATSAPP_PHONE_NUMBER_ID_MARKETING: '222', WHATSAPP_APP_SECRET: 'TEST-app-secret', WHATSAPP_VERIFY_TOKEN: 'v' };
const TODAY = C.riyadhDay(new Date().toISOString());
const NOON = new Date(`${TODAY}T12:30:00+03:00`);
const later = (min) => new Date(NOON.getTime() + min * 60e3);
const phone = (i) => `+9665${String(72345678 + i * 1371).padStart(8, '0')}`;

/** A campaign of `n` people in two levels, as build() leaves it. */
function setup(n = 12, { vars = ['code', 'valid_until'], code = 'BACK10' } = {}) {
  const { db } = openDb(':memory:');
  const user = (role) => db.prepare('SELECT * FROM users WHERE role=? LIMIT 1').get(role);
  db.prepare("INSERT INTO users (name, email, password_hash, role) VALUES ('TEST Marketing','mkt','x','MARKETING')").run();
  const mkt = user('MARKETING');
  db.prepare("INSERT INTO user_contact (user_id, phone, wa_on, updated_at) VALUES (?, '966500000009', 1, ?)").run(mkt.id, NOON.toISOString());
  const id = Number(db.prepare(`INSERT INTO crm_campaigns (code, version, name, rule_key, params, split, freeze_day, template_ar, template_en, discount_code, file_vars, created_by, created_at)
    VALUES ('C1',1,'TEST','second_visit','{}','{}',?,?,?,?,?,?,?)`).run(C.addDays(TODAY, -2), 'رمز {{1}} حتى {{2}}', 'Code {{1}} until {{2}}', code, JSON.stringify(vars), mkt.id, NOON.toISOString()).lastInsertRowid);
  const hash = [];
  for (let i = 0; i < n; i++) {
    const h = C.phoneHash(keys, phone(i)); hash.push(h);
    db.prepare('INSERT INTO crm_phones (phone_hash, phone_enc, first_seen) VALUES (?,?,?)').run(h, C.encryptPhone(keys, phone(i)), NOON.toISOString());
    db.prepare('INSERT INTO crm_members (campaign_id, phone_hash, level) VALUES (?,?,?)').run(id, h, i < n / 2 ? 1 : 2);
  }
  for (const l of [1, 2]) db.prepare('INSERT INTO crm_levels (campaign_id, level, status, drawn) VALUES (?,?,?,?)').run(id, l, l === 1 ? 'next' : 'waiting', n / 2);
  return { db, id, hash, mkt, admin: user('ADMIN'), cfo: user('CFO') };
}
/** A fake Meta: `answer(to)` may return { status, error } for one number. */
function meta(answer = () => null) {
  const got = [];
  let seq = 0;
  const fetchImpl = async (url, o) => {
    const b = JSON.parse(o.body), a = answer(b.to, got.length);
    got.push({ url, to: b.to, body: b });
    if (a instanceof Error) throw a;
    return a ? { ok: false, status: a.status || 400, json: async () => ({ error: { code: a.code, message: 'TEST refusal' } }) } : { ok: true, status: 200, json: async () => ({ messages: [{ id: `wamid.T${++seq}` }] }) };
  };
  return { got, fetchImpl };
}
async function readyToSend(x, m = meta()) {
  CS.saveSettings(x.db, x.admin, { on: true, agreed: true, daily: 1000, from: '10:00', to: '21:00' }, env);
  CS.saveMessage(x.db, x.mkt, { id: x.id, template: 'c1_ar', lang: 'ar' });
  await CS.sendTest(x.db, x.mkt, { id: x.id }, { fetchImpl: m.fetchImpl, env });
  return m;
}
const level = (x, l = 1) => CM.get(x.db, x.mkt, { id: x.id }).levels[l - 1];
const hook = (x, value) => {
  const raw = Buffer.from(JSON.stringify({ entry: [{ changes: [{ value }] }] }));
  return WA.receiveHook(x.db, raw, 'sha256=' + crypto.createHmac('sha256', env.WHATSAPP_APP_SECRET).update(raw).digest('hex'), WA.internal.env(env));
};

test('a level is only sent when it is switched on, tested and pressed by the right person', async () => {
  const x = setup();
  assert.throws(() => CS.saveSettings(x.db, x.mkt, { on: true, agreed: true }, env), /administrator/);
  assert.throws(() => CS.saveSettings(x.db, x.admin, { on: true }, env), /agreed/);
  assert.throws(() => CS.saveSettings(x.db, x.admin, { on: true, agreed: true }, { WHATSAPP_TOKEN: 't' }), /Missing on the server: WHATSAPP_PHONE_NUMBER_ID/);
  assert.throws(() => CS.saveSettings(x.db, x.admin, { from: '21:00', to: '12:00' }, env), /start hour/);
  assert.throws(() => CS.start(x.db, x.mkt, keys, { id: x.id, level: 1 }, { env, at: NOON }), /not switched on/);
  CS.saveSettings(x.db, x.admin, { on: true, agreed: true, from: '10:00' }, env);
  assert.throws(() => CS.start(x.db, x.mkt, keys, { id: x.id, level: 1 }, { env, at: NOON }), /test of the message/);
  assert.throws(() => CS.saveMessage(x.db, x.cfo, { id: x.id, template: 'c1_ar', lang: 'ar' }), /marketing/);
  assert.throws(() => CS.saveMessage(x.db, x.mkt, { id: x.id, template: 'C1 ar', lang: 'ar' }), /small letters/);
  assert.throws(() => CS.saveMessage(x.db, x.mkt, { id: x.id, template: 'c1_ar', lang: 'ar', text: 'Only {{1}}' }), /\{\{1\}\} \{\{2\}\}/);
  const no = meta(() => ({ code: 132001 }));
  CS.saveMessage(x.db, x.mkt, { id: x.id, template: 'c1_ar', lang: 'ar' });
  await assert.rejects(CS.sendTest(x.db, x.mkt, { id: x.id }, { fetchImpl: no.fetchImpl, env }), /TEST refusal/);
  assert.throws(() => CS.start(x.db, x.mkt, keys, { id: x.id, level: 1 }, { env, at: NOON }), /test of the message/);
  const m = await readyToSend(x);
  assert.equal(m.got[0].to, '966500000009');
  assert.match(m.got[0].url, /\/222\/messages$/, 'campaigns go out from their own number when there is one');
  assert.throws(() => CS.start(x.db, x.cfo, keys, { id: x.id, level: 1 }, { env, at: NOON }), /marketing/);
  assert.throws(() => CS.start(x.db, x.mkt, keys, { id: x.id, level: 2 }, { env, at: NOON }), /in order/);
  // the same template again keeps the test; another one needs a new test
  assert.ok(CS.saveMessage(x.db, x.mkt, { id: x.id, template: 'c1_ar', lang: 'ar' }).message.tested_at);
  assert.equal(CS.saveMessage(x.db, x.mkt, { id: x.id, template: 'c1_new', lang: 'ar' }).message.tested_at, null);
});

test('each person gets it once, with their own words, inside the hours; opted out people do not', async () => {
  const x = setup();
  const m = await readyToSend(x);
  CM.addOptOuts(x.db, x.mkt, keys, { numbers: phone(0) });
  CS.start(x.db, x.mkt, keys, { id: x.id, level: 1 }, { env, at: NOON });
  assert.equal(level(x).status, 'sending'); assert.equal(level(x).dropped.opted_out, 1);
  assert.equal(level(x).send.waiting, 5);
  assert.throws(() => CS.start(x.db, x.mkt, keys, { id: x.id, level: 1 }, { env, at: NOON }), /already gone out/);
  assert.throws(() => CM.levelFile(x.db, x.mkt, keys, { id: x.id, level: 1, send_day: TODAY }), /no file/);
  assert.throws(() => CM.measure(x.db, x.mkt, { id: x.id, level: 1 }), /still being sent/);
  assert.throws(() => CS.saveMessage(x.db, x.mkt, { id: x.id, template: 'other', lang: 'ar' }), /being sent/);
  // nobody is stored with a number, and someone who opts out while waiting is left out
  assert.ok(!/9665|0572|5723/.test(JSON.stringify(x.db.prepare('SELECT * FROM crm_sends').all())));
  CM.addOptOuts(x.db, x.mkt, keys, { numbers: phone(1) });
  await CS.minute(x.db, { fetchImpl: m.fetchImpl, env, at: new Date(`${TODAY}T22:00:00+03:00`) });
  assert.equal(m.got.length, 1, 'nothing outside the hours');
  const r = await CS.minute(x.db, { fetchImpl: m.fetchImpl, env, at: NOON });
  assert.deepEqual([r.sent, r.finished], [4, 1]);
  await CS.minute(x.db, { fetchImpl: m.fetchImpl, env, at: later(1) });
  assert.equal(m.got.length, 5);
  assert.equal(new Set(m.got.slice(1).map((g) => g.to)).size, 4);
  assert.deepEqual(m.got[1].body.template.components[0].parameters.map((p) => p.text), ['BACK10', C.validUntil(TODAY).ar]);
  const l = level(x);
  assert.equal(l.status, 'sent'); assert.equal(l.send_day, TODAY); assert.equal(l.send.state, 'done');
  assert.deepEqual(l.send.reasons, [{ reason: 'opted_out', n: 1 }]);
  assert.equal(x.db.prepare("SELECT COUNT(*) n FROM notifications WHERE title LIKE 'SM-C1-L01 is sent'").get().n, 1);
  assert.ok(!JSON.stringify(CM.get(x.db, x.cfo, { id: x.id })).includes('9665'));
});

test('the limit of 24 hours, and the last day of an offer that needs several days', async () => {
  const x = setup();
  const m = await readyToSend(x);
  CS.saveSettings(x.db, x.admin, { daily: 4 }, env);
  CS.start(x.db, x.mkt, keys, { id: x.id, level: 1 }, { env, at: NOON });
  await CS.minute(x.db, { fetchImpl: m.fetchImpl, env, at: NOON });
  await CS.minute(x.db, { fetchImpl: m.fetchImpl, env, at: later(5) });
  assert.equal(m.got.length, 1 + 4);
  assert.equal(level(x).status, 'sending');
  assert.equal(m.got[1].body.template.components[0].parameters[1].text, C.validUntil(C.addDays(TODAY, 1)).ar);
  await CS.minute(x.db, { fetchImpl: m.fetchImpl, env, at: later(24 * 60 + 1) });
  assert.equal(m.got.length, 1 + 6);
  assert.equal(level(x).status, 'sent');
});

test('refusals: a wrong template pauses the level, a busy WhatsApp is tried again, an unclear answer is not', async () => {
  const x = setup();
  const m = await readyToSend(x);
  CS.start(x.db, x.mkt, keys, { id: x.id, level: 1 }, { env, at: NOON });
  const bad = meta(() => ({ code: 132015 }));
  await CS.minute(x.db, { fetchImpl: bad.fetchImpl, env, at: NOON });
  let s = level(x).send;
  assert.deepEqual([s.state, s.pause_reason, s.waiting, s.failed], ['paused', 'template', 6, 0]);
  await CS.minute(x.db, { fetchImpl: m.fetchImpl, env, at: later(1) });
  assert.equal(level(x).send.sent, 0, 'paused: nothing goes out');
  assert.deepEqual([CS.progress(x.db, x.id, later(12 * 60)).get(1).next_day, CS.progress(x.db, x.id, NOON).get(1).next_day], [C.addDays(TODAY, 1), null], 'after the hours: tomorrow');
  assert.equal(CM.list(x.db, x.mkt).campaigns[0].levels[0].sending, 'paused', 'the list of campaigns says so too');
  // what the screen asks for: another template (same language), a test of it, then continue
  const go = () => CS.control(x.db, x.mkt, { id: x.id, level: 1, action: 'continue' });
  assert.throws(go, /Send yourself a test/, 'WhatsApp refused the template: tested again first');
  assert.throws(() => CS.saveMessage(x.db, x.mkt, { id: x.id, template: 'c1_new', lang: 'en' }), /Keep the language/);
  CS.saveMessage(x.db, x.mkt, { id: x.id, template: 'c1_new', lang: 'ar' });
  await CS.sendTest(x.db, x.mkt, { id: x.id }, { fetchImpl: m.fetchImpl, env });
  go();
  assert.throws(() => CS.saveMessage(x.db, x.mkt, { id: x.id, template: 'c1_ar', lang: 'ar' }), /Pause it first/);
  const p = (i) => phone(i).slice(1), lost = new Error('timeout'), offline = Object.assign(new Error('fetch failed'), { cause: { code: 'ENOTFOUND' } });
  const mixed = meta((to) => ({ [p(0)]: { code: 131026 }, [p(1)]: { code: 130429, status: 429 }, [p(2)]: lost, [p(3)]: { code: 131050 }, [p(4)]: offline })[to]);
  await CS.minute(x.db, { fetchImpl: mixed.fetchImpl, env, at: later(2) });
  s = level(x).send;
  assert.deepEqual([s.sent, s.waiting, s.failed], [1, 2, 3]);
  assert.equal(mixed.got[0].body.template.name, 'c1_new', 'the new template is the one that goes out');
  assert.deepEqual(s.reasons.map((r) => r.reason).sort(), ['no_whatsapp', 'stopped', 'unsure']);
  assert.ok(x.db.prepare('SELECT opted_out_at FROM crm_phones WHERE phone_hash=?').get(x.hash[3]).opted_out_at, 'switched offers off in WhatsApp: opted out');
  await CS.minute(x.db, { fetchImpl: m.fetchImpl, env, at: later(20) });
  assert.equal(level(x).send.sent, 3);
  assert.equal(level(x).status, 'sent');
  // a server that ended in the middle: marked as unclear, never sent a second time
  x.db.prepare("UPDATE crm_sends SET status='SENDING', tried_at=? WHERE phone_hash=?").run(later(20).toISOString(), x.hash[5]);
  const n = m.got.length;
  await CS.minute(x.db, { fetchImpl: m.fetchImpl, env, at: later(30) });
  assert.equal(m.got.length, n);
  assert.equal(x.db.prepare('SELECT reason FROM crm_sends WHERE phone_hash=?').get(x.hash[5]).reason, 'unsure');
});

test('stopping: before the first message it is as if never pressed; later the rest is left out and free for another campaign', async () => {
  const x = setup();
  const m = await readyToSend(x);
  CS.start(x.db, x.mkt, keys, { id: x.id, level: 1 }, { env, at: NOON });
  CS.control(x.db, x.mkt, { id: x.id, level: 1, action: 'stop' });
  assert.equal(level(x).status, 'next'); assert.equal(level(x).send, null);
  assert.equal(x.db.prepare('SELECT COUNT(*) n FROM crm_released').get().n, 0);
  CS.saveSettings(x.db, x.admin, { daily: 2 }, env);
  CS.start(x.db, x.mkt, keys, { id: x.id, level: 1 }, { env, at: NOON });
  await CS.minute(x.db, { fetchImpl: m.fetchImpl, env, at: NOON });
  CS.control(x.db, x.mkt, { id: x.id, level: 1, action: 'pause' });
  assert.throws(() => CS.control(x.db, x.mkt, { id: x.id, level: 1, action: 'pause' }), /moved on/);
  CS.control(x.db, x.mkt, { id: x.id, level: 1, action: 'stop' });
  const l = level(x);
  assert.equal(l.status, 'sent'); assert.deepEqual(l.send.reasons, [{ reason: 'cancelled', n: 4 }]);
  assert.equal(x.db.prepare('SELECT COUNT(*) n FROM crm_released').get().n, 2, 'only the people messaged stay in the register');
  assert.throws(() => CS.control(x.db, x.cfo, { id: x.id, level: 1, action: 'stop' }), /marketing/);
});

test('pause, stop, the switch and an opt-out count for every message that was not handed over yet, also in the middle of a run', async () => {
  const during = async (act) => {
    const x = setup(), m = await readyToSend(x);
    CS.start(x.db, x.mkt, keys, { id: x.id, level: 1 }, { env, at: NOON });
    let n = 0;
    const f = async (...a) => { if (++n === 1) act(x); return m.fetchImpl(...a); };
    await CS.minute(x.db, { fetchImpl: f, env, at: NOON });
    return { x, n, m, s: level(x).send };
  };
  const ctl = (action) => (x) => CS.control(x.db, x.mkt, { id: x.id, level: 1, action });
  const p = await during(ctl('pause'));
  assert.deepEqual([p.n, p.s.state, p.s.sent, p.s.waiting], [1, 'paused', 1, 5]);
  CS.control(p.x.db, p.x.mkt, { id: p.x.id, level: 1, action: 'continue' });
  await CS.minute(p.x.db, { fetchImpl: p.m.fetchImpl, env, at: later(1) });
  assert.deepEqual([level(p.x).send.sent, level(p.x).status], [6, 'sent'], 'nobody lost, nobody twice');
  assert.equal(new Set(p.m.got.slice(1).map((g) => g.to)).size, 6);

  const st = await during(ctl('stop'));
  assert.deepEqual([st.n, st.s.state, st.s.sent, st.s.reasons], [1, 'done', 1, [{ reason: 'cancelled', n: 5 }]]);
  assert.equal(st.x.db.prepare('SELECT COUNT(*) n FROM crm_released').get().n, 1);

  const off = await during((x) => CS.saveSettings(x.db, x.admin, { on: false }, env));
  assert.deepEqual([off.n, off.s.sent, off.s.waiting], [1, 1, 5]);

  const o = await during((x) => { const last = x.db.prepare("SELECT phone_hash FROM crm_sends ORDER BY id DESC LIMIT 1").get().phone_hash; x.db.prepare('UPDATE crm_phones SET opted_out_at=? WHERE phone_hash=?').run('2026-12-24T00:00:00Z', last); });
  assert.deepEqual([o.n, o.s.sent, o.s.reasons], [5, 5, [{ reason: 'opted_out', n: 1 }]]);

  // a server that ended after taking them but before handing them over: they go out in the next run
  const y = setup(), m = await readyToSend(y);
  CS.start(y.db, y.mkt, keys, { id: y.id, level: 1 }, { env, at: NOON });
  y.db.prepare("UPDATE crm_sends SET status='SENDING', claim='gone', tries=1, tried_at=?").run(NOON.toISOString());
  const r = await CS.minute(y.db, { fetchImpl: m.fetchImpl, env, at: later(4) });
  assert.deepEqual([r.failed, r.sent], [0, 6]);
});

test('two runs at the same time share the daily limit', async () => {
  const x = setup(), m = await readyToSend(x);
  CS.saveSettings(x.db, x.admin, { daily: 4 }, env);
  CS.start(x.db, x.mkt, keys, { id: x.id, level: 1 }, { env, at: NOON });
  // the test message counts too: three are left of the four
  const left = 4 - CS.internal.used(x.db, NOON);
  const [a, b] = await Promise.all([1, 2].map(() => CS.minute(x.db, { fetchImpl: m.fetchImpl, env, at: NOON })));
  assert.equal(a.sent + b.sent, left);
  assert.equal(Number(x.db.prepare("SELECT COUNT(*) n FROM crm_sends WHERE status='QUEUED'").get().n), 6 - left);
});

test('messages that wait longer than planned say a new last day, and the sender is told', async () => {
  const x = setup(), m = await readyToSend(x);
  CS.saveSettings(x.db, x.admin, { daily: 4 }, env);
  CS.start(x.db, x.mkt, keys, { id: x.id, level: 1 }, { env, at: NOON });
  CS.control(x.db, x.mkt, { id: x.id, level: 1, action: 'pause' });
  const at = later(20 * 24 * 60), day = C.addDays(TODAY, 20);
  CS.control(x.db, x.mkt, { id: x.id, level: 1, action: 'continue' });
  await CS.minute(x.db, { fetchImpl: m.fetchImpl, env, at });
  const words = m.got.slice(1).map((g) => g.body.template.components[0].parameters.map((q) => q.text));
  assert.equal(words.length, 4);
  for (const w of words) assert.deepEqual(w, ['BACK10', C.validUntil(C.addDays(day, 1)).ar], 'six people, four a day: the last one goes tomorrow');
  const told = x.db.prepare("SELECT title, body FROM notifications WHERE title LIKE '%new last day' AND user_id=?").all(x.mkt.id);
  assert.equal(told.length, 1);
  assert.match(told[0].body, new RegExp(`valid until ${C.validUntil(C.addDays(day, 1)).date}\\. Check the last day of the code`));
  await CS.minute(x.db, { fetchImpl: m.fetchImpl, env, at: later(21 * 24 * 60 + 1) });
  assert.equal(x.db.prepare("SELECT COUNT(*) n FROM notifications WHERE title LIKE '%new last day' AND user_id=?").get(x.mkt.id).n, 1, 'on time now: the date stays');
  assert.equal(level(x).status, 'sent');
});

test('from WhatsApp: delivered, read, failed later, an answer, and the word stop', async () => {
  const x = setup();
  const m = await readyToSend(x);
  CS.start(x.db, x.mkt, keys, { id: x.id, level: 1 }, { env, at: NOON });
  await CS.minute(x.db, { fetchImpl: m.fetchImpl, env, at: NOON });
  const ids = x.db.prepare('SELECT wamid FROM crm_sends ORDER BY id').all().map((r) => r.wamid);
  hook(x, { statuses: [{ id: ids[0], status: 'read' }, { id: ids[0], status: 'delivered' }, { id: ids[1], status: 'delivered' }, { id: ids[2], status: 'failed', errors: [{ code: 131049, title: 'TEST' }] }] });
  let s = level(x).send;
  assert.deepEqual([s.sent, s.delivered, s.read, s.failed], [5, 2, 1, 1]);
  assert.deepEqual(s.reasons, [{ reason: 'meta_limit', n: 1 }]);
  hook(x, { messages: [{ id: 'in1', from: phone(1).slice(1), type: 'text', text: { body: 'شكرا' }, context: { id: ids[1] } }] });
  assert.equal(level(x).send.replied, 1);
  // someone who works here and is a customer too: "stop" counts for them, but not as an answer to a message from the ERP
  const works = x.admin.id, own = phone(3).slice(1);
  x.db.prepare('INSERT INTO user_contact (user_id, phone, wa_on, wa_kinds, updated_at) VALUES (?,?,1,?,?)').run(works, own, '[]', NOON.toISOString());
  x.db.prepare("INSERT INTO wa_outbox (user_id, phone, text, status, tries, wamid, created_at) VALUES (?,?,'TEST','SENT',1,'TEST-erp',?)").run(works, own, NOON.toISOString());
  assert.equal(hook(x, { messages: [{ id: 'st1', from: own, type: 'text', text: { body: 'stop' }, context: { id: 'TEST-erp' } }] }).stopped, undefined);
  assert.equal(hook(x, { messages: [{ id: 'st2', from: own, type: 'text', text: { body: 'stop' } }] }).stopped, 1);
  const out = hook(x, { messages: [{ id: 'in2', from: phone(4).slice(1), type: 'text', text: { body: ' إيقاف. ' } }, { id: 'in3', from: phone(5).slice(1), type: 'text', text: { body: 'stop the delay please' } }, { id: 'in4', from: '966572000001', type: 'button', button: { text: 'Stop promotions' } }] });
  assert.equal(out.stopped, 2);
  const opted = (h) => !!x.db.prepare('SELECT opted_out_at FROM crm_phones WHERE phone_hash=?').get(h)?.opted_out_at;
  assert.deepEqual([opted(x.hash[4]), opted(x.hash[5]), opted(C.phoneHash(keys, '+966572000001'))], [true, false, true]);
});

test('a level whose file was made can still be sent from here, and LazyWait campaign records leave it alone', async () => {
  const x = setup();
  const m = await readyToSend(x);
  CM.levelFile(x.db, x.mkt, keys, { id: x.id, level: 1, send_day: TODAY });
  CM.addOptOuts(x.db, x.mkt, keys, { numbers: phone(2) });
  CS.start(x.db, x.mkt, keys, { id: x.id, level: 1 }, { env, at: NOON });
  await CS.minute(x.db, { fetchImpl: m.fetchImpl, env, at: NOON });
  assert.equal(level(x).send.sent, 5); assert.equal(level(x).file_rows, 5);
  assert.equal(await CM.matchSends(x.db, { whatsappCampaigns: async () => ({ campaigns: [{ name: 'SM-C1-L01', sent_at: new Date().toISOString() }] }) }, { today: TODAY }), 0);
  assert.throws(() => CM.markSent(x.db, x.mkt, { id: x.id, level: 1, send_day: TODAY }), /file was released/);
  CC.setSetting(x.db, 'history_from', TODAY);
  assert.throws(() => CM.measure(x.db, x.mkt, { id: x.id, level: 1 }), /of the 14 days/);
});
