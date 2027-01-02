'use strict';
// Customer Inbox: messages in from Instagram, Google and WhatsApp, answers out, and the AI. No real platform and no real Claude
// call is ever made: both are made up here. Customers and their words are made-up data marked TEST.
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { openDb } = require('../src/db');
const AI = require('../src/ai');
const IG = require('../src/instagram');
const NET = require('../src/socialnet');
const SOC = require('../src/social');
const SA = require('../src/socialai');
const WA = require('../src/whatsapp');

const ENV = { INSTAGRAM_APP_ID: 'app', INSTAGRAM_APP_SECRET: 'ig-secret', INSTAGRAM_LOGIN_CONFIG_ID: 'cfg', INSTAGRAM_VERIFY_TOKEN: 'verify-me', GOOGLE_BUSINESS_CLIENT_ID: 'gid', GOOGLE_BUSINESS_CLIENT_SECRET: 'gsecret',
  SOCIAL_TOKEN_KEY: 'ab'.repeat(32), WHATSAPP_TOKEN: 'wa-token', WHATSAPP_PHONE_NUMBER_ID: '111', WHATSAPP_APP_SECRET: 'wa-secret', WHATSAPP_VERIFY_TOKEN: 'v', ANTHROPIC_API_KEY: 'test' };
const ago = (ms) => new Date(Date.now() - ms).toISOString();
const MIN = 60e3, HOUR = 3600e3, DAY = 864e5;

function setup() {
  const { db } = openDb(':memory:');
  const admin = db.prepare("SELECT * FROM users WHERE role='ADMIN' AND active=1").get();
  const cfo = db.prepare("SELECT * FROM users WHERE role='CFO' AND active=1").get();
  db.prepare("INSERT INTO users (name, email, password_hash, role) VALUES ('TEST Marketing', 'social-test-mkt', 'x', 'MARKETING')").run();
  const mkt = db.prepare("SELECT * FROM users WHERE email='social-test-mkt'").get();
  const branch = db.prepare('SELECT id, branch_name FROM branches WHERE active=1 ORDER BY id').get();
  const acc = (p, ext, name) => db.prepare('INSERT INTO social_accounts (platform, external_id, name, token_enc, refresh_enc, expires_at, active, connected_by, connected_at) VALUES (?,?,?,?,?,?,1,?,?)')
    .run(p, ext, name, NET.seal(db, `${p}-token`, ENV), NET.seal(db, 'refresh', ENV), new Date(Date.now() + 40 * DAY).toISOString(), admin.id, ago(0)).lastInsertRowid;
  const ig = Number(acc('INSTAGRAM', '900', 'spicymeal')), gg = Number(acc('GOOGLE', 'accounts/1', 'TEST Google'));
  const place = Number(db.prepare("INSERT INTO social_places (account_id, external_id, title, branch_id, active) VALUES (?, 'accounts/1/locations/2', 'TEST Place', ?, 1)").run(gg, branch.id).lastInsertRowid);
  return { db, admin, cfo, mkt, branch, ig, gg, place };
}
/** A made-up platform: answers by the part of the address it finds first, and keeps every request. */
function net(answers = {}) {
  const calls = [];
  const f = async (url, o = {}) => {
    calls.push({ url, method: o.method || 'GET', body: o.body, headers: o.headers });
    const k = Object.keys(answers).find((x) => url.includes(x));
    const a = k ? (typeof answers[k] === 'function' ? answers[k](url, o) : answers[k]) : { data: [] };
    if (a instanceof Error) throw a;
    return { ok: (a.status || 200) < 400, status: a.status || 200, json: async () => a.body || a };
  };
  f.calls = calls;
  return f;
}
const dm = (id, text, { from = '555', at = Date.now(), echo = false, ...more } = {}) => ({ object: 'instagram', entry: [{ id: '900', time: at, messaging: [{ sender: { id: echo ? '900' : from }, recipient: { id: echo ? from : '900' }, timestamp: at, message: { mid: id, text, is_echo: echo || undefined, ...more } }] }] });
const push = (db, data) => { const raw = Buffer.from(JSON.stringify(data)); return SOC.receiveInstagram(db, raw, 'sha256=' + crypto.createHmac('sha256', ENV.INSTAGRAM_APP_SECRET).update(raw).digest('hex'), ENV); };
const T = (db, w = '1=1') => db.prepare(`SELECT * FROM social_threads WHERE ${w} ORDER BY id DESC LIMIT 1`).get();
const msgs = (db, id) => db.prepare('SELECT * FROM social_messages WHERE thread_id=? ORDER BY id').all(id);
const noted = (db, u) => Number(db.prepare("SELECT COUNT(*) n FROM notifications WHERE user_id=? AND link LIKE '#/social/%'").get(u.id).n);

function claude(answer) {
  const calls = [];
  const create = async (req) => {
    calls.push(req);
    const a = typeof answer === 'function' ? answer(req) : answer;
    if (a instanceof Error) throw a;
    return { model: req.model, stop_reason: 'end_turn', usage: { input_tokens: 100, output_tokens: 20 }, content: [{ type: 'text', text: JSON.stringify({ action: 'reply', reply: 'أهلًا بك', topic: 'QUESTION', branch: '', reason: 'NOT_NEEDED', ...a }) }] };
  };
  AI.setClient({ messages: { create }, beta: { messages: { create } } });
  return calls;
}
function aiOn(db, admin, mode) { AI.setSettings(db, admin, { enabled: true }, ENV); SOC.saveSettings(db, admin, { ai_mode: mode }); }
test.afterEach(() => AI.setClient(null));

test('social: only the administrator and marketing; the switches are the administrator’s', () => {
  const { db, admin, cfo, mkt, place } = setup();
  assert.throws(() => SOC.list(db, cfo), /administrator or marketing/);
  assert.throws(() => SOC.connections(db, cfo), /administrator or marketing/);
  assert.throws(() => SOC.saveSettings(db, mkt, { ai_mode: 'AUTO' }), /Only the administrator/);
  assert.throws(() => SOC.savePlace(db, mkt, place, {}), /Only the administrator/);
  assert.equal(SOC.saveSettings(db, mkt, { ai_facts: 'TEST parking behind the branch' }).settings.ai_facts, 'TEST parking behind the branch');
  assert.equal(SOC.saveSettings(db, admin, { ai_mode: 'AUTO' }).settings.ai_mode, 'AUTO');
  assert.equal(SOC.aiMode(db), 'OFF', 'the AI does nothing while AI itself is off');
  assert.ok(!JSON.stringify(SOC.connections(db, admin)).includes('token_enc'));
});

test('social: Instagram sign-in keeps the token encrypted and the state works once', async () => {
  const { db, admin } = setup();
  assert.throws(() => NET.start(db, admin, 'INSTAGRAM', 'https://x/cb', {}), /not on the server/);
  const u = new URL(NET.start(db, admin, 'INSTAGRAM', 'https://x/cb', ENV).url), state = u.searchParams.get('state');
  assert.equal(u.hostname, 'www.facebook.com'); assert.equal(u.searchParams.get('config_id'), 'cfg'); assert.equal(u.searchParams.get('override_default_response_type'), 'true');
  assert.throws(() => NET.start(db, admin, 'INSTAGRAM', 'https://x/cb', { ...ENV, INSTAGRAM_LOGIN_CONFIG_ID: '' }), /not on the server/);
  const f = net({ 'oauth/access_token': { access_token: 'long-secret' }, assigned_instagram_accounts: { data: [{ id: '901', username: 'test.shop' }, { id: '902', username: 'test.shop2' }] }, subscribed_apps: { success: true } });
  assert.equal((await NET.finish(db, 'instagram', { code: 'c', state: 'wrong' }, { fetchImpl: f, env: ENV })).reason, 'state');
  const r = await NET.finish(db, 'instagram', { code: 'c#_', state }, { fetchImpl: f, env: ENV });
  assert.equal(r.ok, true); assert.equal(Number(r.user_id), Number(admin.id));
  const a = db.prepare("SELECT * FROM social_accounts WHERE external_id='901'").get();
  assert.ok(!a.token_enc.includes('long-secret'));
  assert.equal(a.expires_at, null, 'the access has no end date');
  assert.equal(await NET.tokenOf(db, a, { fetchImpl: f, env: ENV }), 'long-secret');
  assert.equal(await NET.tokenOf(db, { ...a, expires_at: ago(MIN) }, { fetchImpl: f, env: ENV }), null, 'an end date that has passed asks for a new sign-in');
  assert.ok(db.prepare("SELECT 1 FROM social_accounts WHERE external_id='902' AND active=1").get(), 'every account that was shared is kept');
  assert.deepEqual(f.calls.filter((c) => c.url.includes('subscribed_apps')).map((c) => new URL(c.url).pathname), ['/v27.0/901/subscribed_apps', '/v27.0/902/subscribed_apps']);
  assert.equal((await NET.finish(db, 'instagram', { code: 'c', state }, { fetchImpl: f, env: ENV })).reason, 'state', 'used once');
  await NET.disconnect(db, a.id, { fetchImpl: f, env: ENV });
  assert.equal(db.prepare('SELECT token_enc FROM social_accounts WHERE id=?').get(a.id).token_enc, null);
});

test('social: when Meta ends the access, the administrator is told once to connect again', async () => {
  const { db, admin, ig } = setup();
  const f = net({ '/900/media?': { status: 400, body: { error: { code: 190, message: 'Error validating access token' } } } });
  const told = () => db.prepare("SELECT COUNT(*) n FROM notifications WHERE user_id=? AND title='Instagram must be connected again'").get(admin.id).n;
  await SOC.minute(db, { fetchImpl: f, env: ENV });
  assert.match(db.prepare('SELECT last_error FROM social_accounts WHERE id=?').get(ig).last_error, /Connect again/);
  assert.equal(Number(told()), 1);
  db.prepare('UPDATE social_accounts SET last_sync_at=NULL WHERE id=?').run(ig);
  await SOC.minute(db, { fetchImpl: f, env: ENV });
  assert.equal(Number(told()), 1);
});

test('social: a comment pushed by Unified login (comment_id) comes in, with its reply', () => {
  const { db } = setup();
  const hook = (value) => push(db, { object: 'instagram', entry: [{ id: '900', time: Math.floor(Date.now() / 1000), changes: [{ field: 'comments', value }] }] });
  const one = { from: { id: '7', username: 'cust' }, comment_id: 'c9', text: 'TEST open today?', media: { id: 'p' } };
  assert.equal(hook(one).added, 1); assert.equal(hook(one).added, 0, 'once');
  assert.equal(hook({ from: { id: '900', username: 'spicymeal' }, comment_id: 'r9', parent_id: 'c9', text: 'TEST yes', media: { id: 'p' } }).added, 1);
  const t = db.prepare("SELECT id, status FROM social_threads WHERE external_id='c9'").get();
  assert.equal(t.status, 'ANSWERED');
});

test('social: Google sign-in lists the places, and says when Google has not approved access', async () => {
  const { db, admin } = setup();
  const go = (f) => NET.finish(db, 'google', { code: 'c', state: new URL(NET.start(db, admin, 'GOOGLE', 'https://x/cb', ENV).url).searchParams.get('state') }, { fetchImpl: f, env: ENV });
  const token = { access_token: 'a', refresh_token: 'r', expires_in: 3600 };
  assert.equal((await go(net({ 'oauth2.googleapis.com/token': token, 'v1/accounts?': { status: 429, body: { error: { message: 'quota' } } } }))).reason, 'not_approved');
  assert.equal((await go(net({ 'oauth2.googleapis.com/token': token, '/locations?': { locations: [{ name: 'locations/77', title: 'TEST New place', storefrontAddress: { addressLines: ['TEST street'], locality: 'Riyadh' } }] }, 'v1/accounts?': { accounts: [{ name: 'accounts/5', accountName: 'TEST' }] } }))).ok, true);
  assert.equal(db.prepare("SELECT address FROM social_places WHERE external_id='accounts/5/locations/77'").get().address, 'TEST street, Riyadh');
});

test('social: the Instagram webhook checks the signature and stores a message once', () => {
  const { db, mkt } = setup();
  assert.throws(() => SOC.receiveInstagram(db, Buffer.from('{}'), 'sha256=00', ENV), /Not allowed/);
  assert.deepEqual(SOC.verifyInstagram({ 'hub.mode': 'subscribe', 'hub.verify_token': 'verify-me', 'hub.challenge': '42' }, ENV), { text: '42' });
  assert.throws(() => SOC.verifyInstagram({ 'hub.mode': 'subscribe', 'hub.verify_token': 'no', 'hub.challenge': '42' }, ENV), /Not allowed/);
  assert.equal(push(db, dm('m1', 'TEST hello')).added, 1);
  assert.equal(push(db, dm('m1', 'TEST hello')).added, 0);
  const t = T(db);
  assert.equal(t.status, 'OPEN'); assert.equal(noted(db, mkt), 1);
  push(db, dm('m2', 'TEST again'));
  assert.equal(noted(db, mkt), 1, 'one notification until it is answered');
  push(db, dm('m3', 'TEST answered on the phone', { echo: true, at: Date.now() + 5 }));
  assert.equal(T(db).status, 'ANSWERED');
  push(db, dm('m2', undefined, { is_deleted: true }));
  assert.equal(msgs(db, t.id).find((m) => m.external_id === 'm2').body, null);
  assert.equal(SOC.list(db, mkt, { view: 'all', search: 'hello' }).total, 1);
  assert.equal(SOC.list(db, mkt, { view: 'all', search: '%' }).total, 0);
});

test('social: a person answers a chat; the echo of the answer is not a second message; 24 hours', async () => {
  const { db, mkt } = setup();
  push(db, dm('m1', 'TEST where are you?'));
  const t = T(db), f = net({ '/900/messages': { message_id: 'out1' } });
  const r = await SOC.reply(db, mkt, t.id, { text: 'TEST in Riyadh' }, { fetchImpl: f, env: ENV });
  assert.equal(r.thread.status, 'ANSWERED');
  assert.deepEqual(JSON.parse(f.calls[0].body), { recipient: { id: '555' }, message: { text: 'TEST in Riyadh' } });
  push(db, dm('out1', 'TEST in Riyadh', { echo: true }));
  assert.equal(msgs(db, t.id).length, 2);
  await assert.rejects(SOC.reply(db, mkt, t.id, { text: 'ا'.repeat(600) }, { fetchImpl: f, env: ENV }), /too long for Instagram/);
  db.prepare('UPDATE social_threads SET last_in_at=? WHERE id=?').run(ago(25 * HOUR), t.id);
  await assert.rejects(SOC.reply(db, mkt, t.id, { text: 'late' }, { fetchImpl: f, env: ENV }), /24 hours/);
  assert.equal(f.calls.length, 1);
});

test('social: an answer without a clear result is kept as not confirmed and the chat stays open', async () => {
  const { db, mkt } = setup();
  push(db, dm('m1', 'TEST hi'));
  const t = T(db);
  await assert.rejects(SOC.reply(db, mkt, t.id, { text: 'TEST yes' }, { fetchImpl: net({ '/900/messages': new Error('timeout') }), env: ENV }), /Could not confirm/);
  assert.equal(T(db).status, 'OPEN');
  const m = msgs(db, t.id).at(-1);
  assert.equal(m.status, 'FAILED');
  push(db, dm('out9', 'TEST yes', { echo: true, at: Date.now() + 5 })); // it did arrive
  assert.equal(msgs(db, t.id).length, 2);
  assert.equal(msgs(db, t.id).at(-1).status, 'SENT');
  assert.equal(T(db).status, 'ANSWERED');
});

test('social: the regular check reads comments with their replies and chats; old ones do not ask for an answer', async () => {
  const { db, mkt, ig } = setup();
  const media = { data: [{ id: 'p1', caption: 'TEST post', permalink: 'https://www.instagram.com/p/x/', comments: { data: [
    { id: 'c1', text: 'TEST price?', username: 'cust', timestamp: ago(HOUR), replies: { data: [] } },
    { id: 'c2', text: 'TEST nice', username: 'cust2', timestamp: ago(2 * HOUR), replies: { data: [{ id: 'r1', text: 'شكرًا', username: 'spicymeal', timestamp: ago(HOUR) }] } },
    { id: 'c3', text: 'TEST old', username: 'cust3', timestamp: ago(30 * DAY) }, { id: 'c4', text: 'ours', username: 'spicymeal', timestamp: ago(HOUR) }] } }] };
  const chats = { data: [{ id: 'cv', messages: { data: [{ id: 'd2', from: { id: '555', username: 'cust' }, to: { data: [{ id: '900' }] }, message: 'TEST two', created_time: ago(5 * MIN) }, { id: 'd1', from: { id: '900', username: 'spicymeal' }, to: { data: [{ id: '555', username: 'cust' }] }, message: 'one', created_time: ago(9 * MIN) }] } }] };
  const f = net({ '/900/media': media, '/900/conversations': chats, '/reviews?': { reviews: [] } });
  await SOC.minute(db, { fetchImpl: f, env: ENV });
  const st = Object.fromEntries(db.prepare('SELECT external_id, status FROM social_threads').all().map((r) => [r.external_id, r.status]));
  assert.deepEqual(st, { c1: 'OPEN', c2: 'ANSWERED', c3: 'CLOSED', '900:555': 'OPEN' });
  const n = f.calls.length;
  await SOC.minute(db, { fetchImpl: f, env: ENV });
  assert.equal(f.calls.length, n, 'read again only after a few minutes');
  db.prepare('UPDATE social_accounts SET last_sync_at=? WHERE id=?').run(ago(10 * MIN), ig);
  await SOC.minute(db, { fetchImpl: f, env: ENV });
  assert.equal(Number(db.prepare('SELECT COUNT(*) n FROM social_messages').get().n), 6, 'nothing twice');
  assert.equal(SOC.list(db, mkt, { platform: 'INSTAGRAM' }).total, 2);
});

test('social: comments: public answer, one private reply, hiding, and the complaints list', async () => {
  const { db, mkt, branch } = setup();
  push(db, { entry: [{ id: '900', time: Math.floor(Date.now() / 1000), changes: [{ field: 'comments', value: { id: 'c1', text: 'TEST cold food', from: { id: '7', username: 'cust' }, media: { id: 'p' } } }] }] });
  const t = T(db), f = net({ '/replies': { id: 'r1' }, '/900/messages': { message_id: 'pm1' }, 'hide=': { success: true } });
  SOC.update(db, mkt, t.id, { topic: 'QUALITY', branch_id: branch.id });
  const row = () => db.prepare('SELECT * FROM ig_comments WHERE source=?').get(`SOCIAL:${t.id}`);
  assert.equal(row().status, 'OPEN'); assert.equal(row().comment_text, 'TEST cold food');
  assert.throws(() => IG.updateComment(db, mkt, row().id, { status: 'REPLIED' }), /Customer Inbox/);
  await SOC.reply(db, mkt, t.id, { text: 'TEST write to us', private: true }, { fetchImpl: f, env: ENV });
  assert.deepEqual(JSON.parse(f.calls[0].body).recipient, { comment_id: 'c1' });
  assert.equal(row().status, 'DM');
  await assert.rejects(SOC.reply(db, mkt, t.id, { text: 'again', private: true }, { fetchImpl: f, env: ENV }), /no longer possible/);
  await SOC.reply(db, mkt, t.id, { text: 'TEST sorry' }, { fetchImpl: f, env: ENV });
  assert.ok(f.calls[1].url.includes('/c1/replies'));
  await SOC.hide(db, mkt, t.id, { hidden: true }, { fetchImpl: f, env: ENV });
  assert.equal(row().status, 'HIDDEN'); assert.equal(T(db).status, 'CLOSED');
});

test('social: Google reviews: stars only are closed, low ratings are announced, an edited review opens again', async () => {
  const { db, mkt, place, branch } = setup();
  const p = () => db.prepare('SELECT * FROM social_places WHERE id=?').get(place), N = 'accounts/1/locations/2/reviews/';
  const rv = (id, starRating, comment, more) => ({ name: N + id, starRating, comment, reviewer: { displayName: 'TEST Person' }, createTime: ago(HOUR), updateTime: ago(HOUR), ...more });
  SOC.takeReviews(db, p(), [rv('a', 'FIVE'), rv('b', 'ONE', '(Translated by Google) TEST bad\n\n(Original)\nسيئ')]);
  assert.equal(T(db, `external_id='${N}a'`).status, 'CLOSED');
  const b = T(db, `external_id='${N}b'`);
  assert.equal(b.status, 'OPEN'); assert.equal(Number(b.branch_id), Number(branch.id)); assert.equal(msgs(db, b.id)[0].body, 'سيئ'); assert.equal(noted(db, mkt), 1);
  const f = net({ '/reply': { comment: 'ok' } });
  await SOC.reply(db, mkt, b.id, { text: 'نعتذر' }, { fetchImpl: f, env: ENV });
  assert.equal(f.calls[0].method, 'PUT'); assert.equal(f.calls[0].url, `https://mybusiness.googleapis.com/v4/${N}b/reply`);
  SOC.takeReviews(db, p(), [rv('b', 'ONE', 'سيئ', { reviewReply: { comment: 'نعتذر', updateTime: ago(0) } })]);
  assert.equal(msgs(db, b.id).length, 2);
  SOC.takeReviews(db, p(), [rv('b', 'TWO', 'TEST a bit better', { updateTime: ago(5 * MIN), reviewReply: { comment: 'نعتذر', updateTime: ago(0) } })]); // changed before our reply, but read only after it
  assert.equal(T(db, `id=${b.id}`).status, 'OPEN'); assert.equal(Number(T(db, `id=${b.id}`).rating), 2);
  SOC.takeReviews(db, p(), [rv('c', 'THREE', 'TEST ok', { createTime: ago(90 * DAY), updateTime: ago(90 * DAY) })]);
  assert.equal(T(db, `external_id='${N}c'`).status, 'CLOSED', 'old');
  // the customer changes only the stars: a closed five-star review comes back as a one-star one, once
  const before = noted(db, mkt), now1 = [rv('a', 'ONE', undefined, { updateTime: ago(0) })];
  assert.equal(SOC.takeReviews(db, p(), now1), 1);
  const a = T(db, `external_id='${N}a'`);
  assert.equal(a.status, 'OPEN'); assert.equal(Number(a.rating), 1); assert.equal(a.last_at, now1[0].updateTime); assert.equal(msgs(db, a.id).length, 1); assert.equal(noted(db, mkt), before + 1);
  assert.equal(SOC.takeReviews(db, p(), now1), 0, 'the same check again changes nothing'); assert.equal(noted(db, mkt), before + 1);
});

const waHook = (db, value) => { const raw = Buffer.from(JSON.stringify({ entry: [{ changes: [{ field: 'messages', value }] }] })); return WA.receiveHook(db, raw, 'sha256=' + crypto.createHmac('sha256', 'wa-secret').update(raw).digest('hex'), WA.internal.env(ENV)); };
test('social: WhatsApp customers reach the inbox only when it is switched on; the number is masked', async () => {
  const { db, admin, mkt } = setup();
  const v = (id, more) => ({ metadata: { phone_number_id: '111' }, contacts: [{ wa_id: '966500000001', profile: { name: 'TEST Cust' } }], messages: [{ id, from: '966500000001', timestamp: String(Math.floor(Date.now() / 1000)), type: 'text', text: { body: 'TEST salam' }, ...more }] });
  waHook(db, v('w0'));
  assert.equal(T(db), undefined);
  SOC.saveSettings(db, admin, { wa_on: true });
  waHook(db, v('w1')); waHook(db, v('w1')); waHook(db, v('w2', { type: 'image', text: undefined, image: { id: 'media1', mime_type: 'image/jpeg' } })); waHook(db, v('w3', { type: 'reaction', text: undefined }));
  const t = T(db);
  assert.equal(msgs(db, t.id).length, 2); assert.equal(t.customer_name, 'TEST Cust');
  assert.ok(!JSON.stringify([SOC.thread(db, mkt, t.id), SOC.list(db, mkt)]).includes('966500000001'));
  const f = net({ '/111/messages': { messages: [{ id: 'wo1' }] } });
  await SOC.reply(db, mkt, t.id, { text: 'TEST hello' }, { fetchImpl: f, env: ENV });
  assert.equal(JSON.parse(f.calls[0].body).to, '966500000001');
  waHook(db, { statuses: [{ id: 'wo1', status: 'read' }] });
  assert.equal(msgs(db, t.id).at(-1).delivery, 'read');
  waHook(db, v('w4')); await SOC.reply(db, mkt, t.id, { text: 'TEST two' }, { fetchImpl: net({ '/111/messages': { messages: [{ id: 'wo2' }] } }), env: ENV });
  waHook(db, { statuses: [{ id: 'wo2', status: 'failed', errors: [{ title: 'TEST not delivered' }] }] });
  assert.equal(T(db).status, 'OPEN');
});

test('social: a photo is read from the platform only, and only as a photo', async () => {
  const { db, mkt, cfo } = setup();
  push(db, dm('m1', undefined, { attachments: [{ type: 'image', payload: { url: 'https://lookaside.fbsbx.com/x' } }] }));
  const m = msgs(db, T(db).id)[0];
  const f = (type) => async (url) => ({ ok: true, url, headers: { get: (k) => (k === 'content-type' ? type : null) }, arrayBuffer: async () => new Uint8Array([1, 2]).buffer });
  assert.equal((await SOC.file(db, mkt, m.id, { fetchImpl: f('image/jpeg'), env: ENV })).mime, 'image/jpeg');
  await assert.rejects(SOC.file(db, mkt, m.id, { fetchImpl: f('text/html'), env: ENV }), /cannot be opened/);
  await assert.rejects(SOC.file(db, cfo, m.id, { fetchImpl: f('image/jpeg'), env: ENV }), /administrator or marketing/);
  db.prepare("UPDATE social_messages SET file_ref='https://127.0.0.1/x' WHERE id=?").run(m.id);
  await assert.rejects(SOC.file(db, mkt, m.id, { fetchImpl: f('image/jpeg'), env: ENV }), /no longer available/);
});

test('social AI: trial: a draft waits for Send and nothing is sent; no name or number goes to Claude', async () => {
  const { db, admin, mkt } = setup();
  aiOn(db, admin, 'DRAFT');
  const calls = claude({ reply: 'أهلًا، نعم نفتح اليوم' });
  push(db, dm('m1', 'TEST open today? call me 0555 123 4567'));
  db.prepare("UPDATE social_threads SET customer_name='SECRETNAME'").run();
  const f = net();
  await SA.run(db, { fetchImpl: f, env: ENV });
  const t = T(db);
  assert.equal(t.ai_state, 'DRAFT'); assert.equal(t.ai_draft, 'أهلًا، نعم نفتح اليوم'); assert.equal(t.status, 'OPEN'); assert.equal(f.calls.length, 0);
  const sent = JSON.stringify(calls[0]);
  assert.ok(!sent.includes('SECRETNAME') && !sent.includes('4567') && sent.includes('[number]'));
  await SOC.reply(db, mkt, t.id, { text: t.ai_draft }, { fetchImpl: net({ '/900/messages': { message_id: 'o' } }), env: ENV });
  assert.equal(T(db).ai_state, null); assert.equal(Number(msgs(db, t.id).at(-1).by_ai), 0);
  await SA.run(db, { env: ENV });
  assert.equal(calls.length, 1);
});

test('social AI: automatic: a simple question is answered, a complaint goes to a person who is told once', async () => {
  const { db, admin, mkt } = setup();
  aiOn(db, admin, 'AUTO');
  claude({ reply: 'أهلًا بك' });
  const f = net({ '/900/messages': { message_id: 'o1' } });
  push(db, dm('m1', 'TEST hello'));
  assert.equal(noted(db, mkt), 0);
  await SA.run(db, { fetchImpl: f, env: ENV });
  let t = T(db);
  assert.equal(t.status, 'ANSWERED'); assert.equal(t.ai_state, 'SENT'); assert.equal(Number(msgs(db, t.id).at(-1).by_ai), 1); assert.equal(noted(db, mkt), 0);
  // Claude itself says "reply", but the subject is a complaint: the rule wins
  const calls = claude({ reply: 'نعتذر منك', topic: 'QUALITY' });
  const f2 = net({ '/900/messages': { message_id: 'o2' } });
  push(db, dm('m2', 'TEST the food was bad', { from: '777' }));
  await SA.run(db, { fetchImpl: f2, env: ENV });
  t = T(db);
  assert.equal(t.ai_state, 'PERSON'); assert.equal(t.ai_reason, 'COMPLAINT'); assert.equal(t.status, 'OPEN'); assert.equal(Number(t.ai_hold), 1); assert.equal(t.ai_draft, 'نعتذر منك'); assert.equal(noted(db, mkt), 1);
  assert.equal(JSON.parse(f2.calls[0].body).message.text, SA.HANDOVER.en, 'the customer hears that a person will answer');
  push(db, dm('o2', SA.HANDOVER.en, { from: '777', echo: true }));
  assert.equal(T(db).status, 'OPEN');
  push(db, dm('m3', 'TEST hello?', { from: '777' }));
  await SA.run(db, { fetchImpl: f2, env: ENV });
  assert.equal(calls.length, 1, 'the AI stays out of this chat'); assert.equal(f2.calls.length, 1); assert.equal(T(db).ai_state, 'PERSON');
  SOC.update(db, mkt, t.id, { ai_hold: false });
  assert.equal(T(db).ai_state, 'PENDING');
});

test('social AI: a made-up price, a photo, a low rating and a failure all go to a person', async () => {
  const { db, admin, place } = setup();
  aiOn(db, admin, 'AUTO');
  let calls = claude({ reply: 'السعر 987 ريال' });
  const f = net({ '/900/messages': { message_id: 'x' }, '/reply': {} });
  push(db, dm('m1', 'TEST price', { from: '1' }));
  await SA.run(db, { fetchImpl: f, env: ENV });
  assert.equal(T(db).ai_reason, 'NUMBER');
  push(db, dm('m2', undefined, { from: '2', attachments: [{ type: 'audio', payload: { url: 'https://lookaside.fbsbx.com/x' } }] }));
  await SA.run(db, { fetchImpl: f, env: ENV });
  assert.equal(T(db).ai_reason, 'FILE'); assert.equal(calls.length, 1);
  calls = claude({ topic: 'PRAISE' });
  SOC.takeReviews(db, db.prepare('SELECT * FROM social_places WHERE id=?').get(place), [{ name: 'accounts/1/locations/2/reviews/z', starRating: 'TWO', comment: 'TEST', updateTime: ago(MIN) }]);
  await SA.run(db, { fetchImpl: f, env: ENV });
  assert.equal(T(db).ai_reason, 'COMPLAINT');
  assert.ok(!f.calls.some((c) => c.url.includes('/reply')), 'nothing was published on Google');
  claude(new Error('down'));
  push(db, dm('m4', 'TEST hi', { from: '4' }));
  for (let i = 0; i < 3; i++) { await SA.run(db, { fetchImpl: f, env: ENV }); db.prepare("UPDATE social_threads SET ai_at=? WHERE ai_state='PENDING'").run(ago(5 * MIN)); }
  assert.equal(T(db).ai_state, 'PERSON'); assert.equal(T(db).ai_reason, 'FAILED');
});

test('social AI: nothing is sent when a person answered or the customer wrote again while Claude was writing', async () => {
  const { db, admin } = setup();
  aiOn(db, admin, 'AUTO');
  claude(() => { push(db, dm('late', 'TEST and one more thing')); return {}; });
  push(db, dm('m1', 'TEST hi'));
  const f = net({ '/900/messages': { message_id: 'x' } });
  await SA.run(db, { fetchImpl: f, env: ENV });
  assert.equal(f.calls.length, 0); assert.equal(T(db).ai_state, 'PENDING');
  claude(() => { SOC.saveSettings(db, admin, { ai_mode: 'DRAFT' }); return {}; });
  await SA.run(db, { fetchImpl: f, env: ENV });
  assert.equal(f.calls.length, 0, 'switched back to drafts'); assert.equal(T(db).ai_state, 'DRAFT');
});

test('social AI: numbers and links must be in the facts', () => {
  const src = 'Burger: 23 SAR, 1,250 cal https://maps.app/x phone 920031495';
  assert.equal(SA.grounded('السعر ٢٣ ريال', src), true);
  assert.equal(SA.grounded('23.00 SAR', src), true);
  assert.equal(SA.grounded('24 SAR', src), false);
  assert.equal(SA.grounded('https://maps.app/x.', src), true);
  assert.equal(SA.grounded('see https://evil.example', src), false);
});

const K = require('../src/socialknow');
test('social knowledge: marketing keeps the answers, the AI reads only the ones switched on, every change is logged', async () => {
  const { db, admin, cfo, mkt } = setup();
  assert.throws(() => K.knowledge(db, cfo), /administrator or marketing/);
  assert.throws(() => K.saveEntry(db, mkt, null, { subject: 'NOPE', question: 'q', answer: 'a' }), /Choose a subject/);
  assert.throws(() => K.saveEntry(db, mkt, null, { subject: 'DELIVERY', question: 'q', answer: ' ' }), /Write the answer/);
  let d = K.saveEntry(db, mkt, null, { subject: 'DELIVERY', question: 'TEST do you deliver to Dammam?', answer: 'TEST yes, within 15 km of each branch' });
  d = K.saveEntry(db, admin, null, { subject: 'JOBS', question: 'TEST how do I apply?', answer: 'TEST send your CV to jobs@example.test', active: false });
  assert.equal(d.entries.length, 2);
  const [del, job] = d.entries;
  assert.match(SA.facts(db), /QUESTIONS AND ANSWERS\nDelivery\nQ: TEST do you deliver to Dammam\?\nA: TEST yes, within 15 km/);
  assert.ok(!SA.facts(db).includes('jobs@example.test'), 'an entry that is switched off is not given to the AI');
  assert.ok(SA.grounded('نعم ضمن 15 كم', SA.facts(db)), 'a number from the knowledge may be used in an answer');
  d = K.saveEntry(db, mkt, del.id, { subject: 'DELIVERY', question: del.question, answer: 'TEST yes, within 20 km' });
  assert.equal(d.entries[0].updated_by, 'TEST Marketing');
  const said = db.prepare("SELECT summary details FROM audit_log WHERE action='SOCIAL_KNOWLEDGE' ORDER BY id").all().map((x) => x.details);
  assert.equal(said.length, 3); assert.match(said[2], /answer before: TEST yes, within 15 km/);
  // a long answer is kept whole in the log when it is changed or removed
  const long = `TEST ${'long answer '.repeat(110)}end-of-answer`;
  const big = K.saveEntry(db, mkt, null, { subject: 'OTHER', question: 'TEST long?', answer: long }).entries.find((e) => e.question === 'TEST long?');
  K.saveEntry(db, mkt, big.id, { subject: 'OTHER', question: 'TEST long?', answer: 'TEST short' });
  assert.equal(JSON.parse(db.prepare("SELECT details FROM audit_log WHERE action='SOCIAL_KNOWLEDGE' ORDER BY id DESC").get().details).before.answer, long);
  K.removeEntry(db, mkt, big.id);
  assert.equal(JSON.parse(db.prepare("SELECT details FROM audit_log WHERE action='SOCIAL_KNOWLEDGE' ORDER BY id DESC").get().details).removed.answer, 'TEST short');
  db.prepare("UPDATE social_knowledge SET checked_at='2026-01-01T00:00:00.000Z' WHERE id=?").run(job.id);
  assert.ok(K.checkEntry(db, mkt, job.id).entries[1].checked_at > '2026-06-01');
  assert.equal(K.removeEntry(db, mkt, job.id).entries.length, 1);
  assert.match(db.prepare("SELECT summary details FROM audit_log WHERE action='SOCIAL_KNOWLEDGE' ORDER BY id DESC").get().details, /removed.*jobs@example\.test/);
  assert.throws(() => K.removeEntry(db, mkt, job.id), /not found/);
  // the answer reaches Claude with the facts
  aiOn(db, admin, 'DRAFT');
  const calls = claude({ reply: 'نعم' });
  push(db, dm('m1', 'TEST do you deliver?'));
  await SA.run(db, { env: ENV });
  assert.ok(JSON.stringify(calls[0].system).includes('within 20 km'));
});

test('social results: answered alone, handed over, and what became of the trial answers', async () => {
  const { db, admin, cfo, mkt } = setup();
  assert.throws(() => K.results(db, cfo), /administrator or marketing/);
  assert.equal(K.results(db, mkt).total.total, 0);
  const out = () => db.prepare('SELECT outcome, reason, draft, final FROM social_ai_log ORDER BY id').all();
  const send = net({ '/900/messages': { message_id: 'o' } });
  // trial: sent as written, changed first, and not used
  aiOn(db, admin, 'DRAFT');
  claude({ reply: 'أهلًا بك' });
  for (const [i, from] of ['1', '2', '3'].entries()) push(db, dm(`m${i}`, 'TEST hello', { from }));
  await SA.run(db, { env: ENV });
  const [a, b, c] = db.prepare("SELECT * FROM social_threads WHERE ai_state='DRAFT' ORDER BY id").all();
  await SOC.reply(db, mkt, a.id, { text: ' أهلًا  بك ' }, { fetchImpl: send, env: ENV });
  await SOC.reply(db, mkt, b.id, { text: 'أهلًا بك، كيف نخدمك؟' }, { fetchImpl: net({ '/900/messages': { message_id: 'o2' } }), env: ENV });
  SOC.update(db, mkt, c.id, { status: 'CLOSED' });
  assert.deepEqual(out().map((x) => x.outcome), ['DRAFT_SAME', 'DRAFT_EDITED', 'DRAFT_DROPPED']);
  assert.equal(out()[1].draft, 'أهلًا بك'); assert.equal(out()[1].final, 'أهلًا بك، كيف نخدمك؟');
  // automatic: one answered alone, one complaint to a person, one that the AI was not sure of
  SOC.saveSettings(db, admin, { ai_mode: 'AUTO' });
  push(db, dm('m4', 'TEST hello', { from: '4' }));
  await SA.run(db, { fetchImpl: net({ '/900/messages': { message_id: 'o4' } }), env: ENV });
  claude({ reply: 'نعتذر', topic: 'QUALITY' });
  push(db, dm('m5', 'TEST bad food', { from: '5' }));
  await SA.run(db, { fetchImpl: net({ '/900/messages': { message_id: 'o5' } }), env: ENV });
  claude({ action: 'person', reason: 'UNSURE', reply: '' });
  push(db, dm('m6', 'TEST do you have a kids menu?', { from: '6' }));
  await SA.run(db, { fetchImpl: net({ '/900/messages': { message_id: 'o6' } }), env: ENV });
  assert.deepEqual(out().slice(3).map((x) => [x.outcome, x.reason]), [['AUTO_SENT', null], ['PERSON', 'COMPLAINT'], ['PERSON', 'UNSURE']]);
  let r = K.results(db, mkt, { days: '7' });
  assert.equal(r.days, 7);
  assert.deepEqual(r.total, { alone: 1, person: 2, same: 1, edited: 1, dropped: 1, total: 6 });
  assert.deepEqual(r.platforms.map((p) => [p.platform, p.total]), [['INSTAGRAM', 6]]);
  assert.deepEqual(r.reasons.map((x) => [x.reason, x.n]).sort(), [['COMPLAINT', 1], ['UNSURE', 1]]);
  assert.equal(r.weeks.length, 1); assert.equal(r.weeks[0].total, 6);
  assert.ok(r.wait.ai != null && r.wait.people != null);
  assert.ok(r.cost.period_micro > 0 && r.cost.month_micro >= r.cost.period_micro && r.cost.cap_usd > 0);
  assert.equal(r.edits.length, 1); assert.equal(r.missing.length, 1); assert.match(r.missing[0].preview, /kids menu/);
  // a person answers the handed-over question: the line still shows what the customer wrote, and the wait counts for the people
  const six = T(db, "customer_ref='6'");
  assert.equal(msgs(db, six.id).filter((m) => m.handover).length, 1, 'the "a colleague will answer" message is marked');
  db.prepare("UPDATE social_messages SET at=? WHERE thread_id=? AND direction='IN'").run(ago(10 * MIN), six.id);
  await SOC.reply(db, mkt, six.id, { text: 'نعم لدينا وجبة أطفال' }, { fetchImpl: net({ '/900/messages': { message_id: 'o7' } }), env: ENV });
  r = K.results(db, mkt, { days: '7' });
  assert.match(r.missing[0].preview, /kids menu/); assert.ok(r.wait.people >= 3, 'the person’s answer is timed from the customer’s message');
  // read once, then gone from the lists
  r = K.reviewed(db, mkt, r.edits[0].id, { days: '7' });
  r = K.reviewed(db, mkt, r.missing[0].id, { days: '7' });
  assert.equal(r.edits.length + r.missing.length, 0); assert.equal(r.total.total, 6);
  assert.equal(K.results(db, mkt, { days: 'x' }).days, 28);
});

const LOOK = require('../src/sociallookup');
const SMA = require('../src/smaclient');
/** A made-up Spicy Meal app: answers a table's rows and keeps every address asked for. */
function app(tables) {
  const asked = [];
  const fetchImpl = async (url) => { asked.push(decodeURIComponent(url)); const t = /\/rest\/v1\/(\w+)/.exec(url)[1]; return { ok: true, status: 200, headers: { get: () => null }, json: async () => tables[t] || [] }; };
  return { client: SMA.client({ url: 'https://testref.supabase.co', key: 'test-key', fetchImpl }), asked };
}
test('social look-ups: on WhatsApp only, switched on by the administrator, and Claude is given the result only', async () => {
  const { db, admin, mkt } = setup();
  const APP_ENV = { ...ENV, SMA_SUPABASE_URL: 'https://testref.supabase.co', SMA_SERVICE_ROLE_KEY: 'test-key' };
  assert.throws(() => SOC.saveSettings(db, mkt, { ai_lookups: true }), /Only the administrator/);
  SOC.saveSettings(db, admin, { wa_on: true });
  aiOn(db, admin, 'AUTO');
  const v = (id, body) => ({ metadata: { phone_number_id: '111' }, contacts: [{ wa_id: '966500000001', profile: { name: 'TEST Cust' } }], messages: [{ id, from: '966500000001', timestamp: String(Math.floor(Date.now() / 1000)), type: 'text', text: { body } }] });
  const placed = ago(40 * MIN);
  const a = app({ profiles: [{ id: '11111111-2222-3333-4444-555555555555', loyalty_points: 340 }], branches: [{ id: 'b1', name_en: 'TEST Branch', name_ar: 'فرع تجريبي' }],
    orders: [{ order_number: 'SM-2026-000777', status: 'out_for_delivery', order_type: 'delivery', created_at: placed, branch_id: 'b1' }] });
  // switched off: Claude is not offered the look-up and nothing is read
  let calls = claude({ action: 'person', reason: 'ORDER', reply: '' });
  waHook(db, v('w1', 'TEST where is my order?'));
  await SA.run(db, { fetchImpl: net({ '/111/messages': { messages: [{ id: 'wo0' }] } }), env: APP_ENV, lookClient: a.client });
  assert.equal(a.asked.length, 0); assert.ok(!JSON.stringify(calls[0]).includes('lookup')); assert.equal(T(db).ai_state, 'PERSON');
  // switched on: the look-up, then the answer from the record
  SOC.saveSettings(db, admin, { ai_lookups: true });
  SOC.update(db, mkt, T(db).id, { ai_hold: false });
  calls = claude((req) => (JSON.stringify(req).includes('CUSTOMER RECORD') ? { reply: 'طلبك SM-2026-000777 في الطريق مع المندوب، ورصيدك 340 نقطة' } : { action: 'lookup', reply: '' }));
  const f = net({ '/111/messages': { messages: [{ id: 'wo1' }] } });
  await SA.run(db, { fetchImpl: f, env: APP_ENV, lookClient: a.client });
  assert.equal(calls.length, 2);
  assert.ok(a.asked[0].includes('phone_number=in.(966500000001,+966500000001,0500000001,500000001,00966500000001)'));
  assert.ok(a.asked[1].includes('customer_id=eq.11111111-2222-3333-4444-555555555555'));
  const second = JSON.stringify(calls[1]);
  assert.ok(second.includes('Order SM-2026-000777: on the way with the driver') && second.includes('Loyalty points now: 340') && second.includes('TEST Branch'));
  assert.ok(!second.includes('966500000001') && !second.includes('TEST Cust') && !second.includes('11111111-2222'), 'no number, name or account id goes to Claude');
  assert.ok(!JSON.stringify(calls[1].output_config || calls[1]).includes('"lookup"'), 'the second question cannot ask for another look-up');
  assert.equal(JSON.parse(f.calls[0].body).text.body, 'طلبك SM-2026-000777 في الطريق مع المندوب، ورصيدك 340 نقطة');
  assert.equal(T(db).ai_state, 'SENT');
  // a number that is not in the record is not sent
  claude((req) => (JSON.stringify(req).includes('CUSTOMER RECORD') ? { reply: 'رصيدك 900 نقطة' } : { action: 'lookup', reply: '' }));
  db.prepare('UPDATE social_threads SET last_out_at=?, last_at=?').run(ago(MIN), ago(MIN)); db.prepare("UPDATE social_messages SET at=? WHERE direction='OUT'").run(ago(MIN));
  waHook(db, v('w2', 'TEST my points?'));
  await SA.run(db, { fetchImpl: net(), env: APP_ENV, lookClient: a.client });
  assert.equal(T(db).ai_reason, 'NUMBER');
  // the app cannot be read: a person answers
  SOC.update(db, mkt, T(db).id, { ai_hold: false });
  claude({ action: 'lookup', reply: '' });
  await SA.run(db, { fetchImpl: net(), env: APP_ENV, lookClient: { select: async () => { throw new Error('down'); } } });
  assert.equal(T(db).ai_state, 'PERSON'); assert.equal(T(db).ai_reason, 'ORDER');
  // never on Instagram, and never without the app connection
  const ig = { platform: 'INSTAGRAM', kind: 'DM', customer_ref: '966500000001' }, wa = { platform: 'WHATSAPP', kind: 'DM', customer_ref: '966500000001' };
  assert.equal(LOOK.usable(ig, true, APP_ENV), false); assert.equal(LOOK.usable(wa, true, ENV), false); assert.equal(LOOK.usable(wa, false, APP_ENV), false); assert.equal(LOOK.usable(wa, true, APP_ENV), true);
  // two app accounts on one number, or none: nothing is told
  assert.match(await LOOK.find('966500000001', { client: app({ profiles: [{ id: 'a' }, { id: 'b' }] }).client }), /More than one app account/);
  assert.match(await LOOK.find('966500000001', { client: app({}).client }), /No Spicy Meal app account/);
  assert.match(await LOOK.find('966500000001', { client: app({ profiles: [{ id: 'a', loyalty_points: 5 }] }).client }), /Loyalty points now: 5\nNo order in the app in the last 48 hours/);
});

test('social complaints: in a private chat the AI asks for the details, twice at most, then a person takes it with what was told', async () => {
  const { db, admin, mkt } = setup();
  assert.throws(() => SOC.saveSettings(db, mkt, { ai_intake: false }), /Only the administrator/);
  SOC.saveSettings(db, admin, { wa_on: true });
  aiOn(db, admin, 'AUTO');
  const v = (id, body) => ({ metadata: { phone_number_id: '111' }, contacts: [{ wa_id: '966500000001', profile: { name: 'TEST Cust' } }], messages: [{ id, from: '966500000001', timestamp: String(Math.floor(Date.now() / 1000)), type: 'text', text: { body } }] });
  const back = () => { db.prepare('UPDATE social_threads SET last_out_at=?, last_at=?').run(ago(MIN), ago(MIN)); db.prepare("UPDATE social_messages SET at=? WHERE direction='OUT'").run(ago(MIN)); };
  // the first complaint: the question goes out, the conversation stays open, nobody is called yet
  let calls = claude({ action: 'ask', topic: 'QUALITY', reply: 'نعتذر منك جدًا. أي فرع، ومتى كان الطلب؟', complaint: { when: '', what: 'الأكل بارد' } });
  waHook(db, v('c1', 'TEST الأكل وصل بارد'));
  let f = net({ '/111/messages': { messages: [{ id: 'co1' }] } });
  await SA.run(db, { fetchImpl: f, env: ENV });
  assert.ok(JSON.stringify(calls[0]).includes('"ask"') && JSON.stringify(calls[0]).includes('complaint'));
  assert.equal(JSON.parse(f.calls[0].body).text.body, 'نعتذر منك جدًا. أي فرع، ومتى كان الطلب؟');
  let t = T(db);
  assert.equal(t.status, 'OPEN'); assert.equal(t.ai_state, 'ASKED'); assert.equal(t.intake_asks, 1); assert.equal(t.topic, 'QUALITY'); assert.equal(t.notified_at, null);
  assert.deepEqual(SOC.thread(db, mkt, t.id).thread.intake, { when: null, what: 'الأكل بارد' });
  assert.ok(db.prepare("SELECT 1 FROM ig_comments WHERE source=? AND topic='QUALITY'").get(`SOCIAL:${t.id}`), 'the complaint is in Marketing’s list from the start');
  // the customer answers: a person takes it, with what was told and the branch
  back();
  claude({ action: 'person', reason: 'COMPLAINT', topic: 'QUALITY', branch: 'TEST Branch', reply: '', complaint: { when: 'أمس الساعة ٩ مساءً', what: 'الأكل بارد والبطاطس ناقصة' } });
  waHook(db, v('c2', 'TEST فرع تجريبي أمس الساعة ٩'));
  f = net({ '/111/messages': { messages: [{ id: 'co2' }] } });
  await SA.run(db, { fetchImpl: f, env: ENV });
  t = T(db);
  assert.equal(t.ai_state, 'PERSON'); assert.equal(t.ai_reason, 'COMPLAINT'); assert.equal(t.ai_hold, 1); assert.ok(t.notified_at);
  assert.deepEqual(SOC.thread(db, mkt, t.id).thread.intake, { when: 'أمس الساعة ٩ مساءً', what: 'الأكل بارد والبطاطس ناقصة' });
  assert.equal(JSON.parse(f.calls[0].body).text.body, SA.HANDOVER.ar);
  // closing clears it; after two questions Claude is no longer offered a third
  SOC.update(db, mkt, t.id, { status: 'CLOSED' });
  assert.equal(T(db).intake_asks, 0); assert.equal(T(db).intake_note, null);
  db.prepare('UPDATE social_threads SET intake_asks=2').run();
  calls = claude({ action: 'ask', topic: 'SLOW', reply: 'نعتذر. أي فرع؟', complaint: { when: '', what: 'تأخير' } });
  back();
  waHook(db, v('c3', 'TEST تأخرتوا'));
  await SA.run(db, { fetchImpl: net({ '/111/messages': { messages: [{ id: 'co3' }] } }), env: ENV });
  assert.ok(!JSON.stringify(calls[0]).includes('"ask"')); assert.equal(T(db).ai_state, 'PERSON'); assert.equal(T(db).ai_reason, 'COMPLAINT');
  // a question nobody answered for half an hour: a person is told
  db.prepare("UPDATE social_threads SET ai_state='ASKED', ai_at=?, notified_at=NULL, ai_hold=0").run(ago(31 * MIN));
  await SA.run(db, { fetchImpl: net(), env: ENV });
  assert.equal(T(db).ai_state, 'PERSON'); assert.ok(T(db).notified_at);
  // in the trial the question waits for a person's Send; switched off, a complaint goes straight to a person
  SOC.update(db, mkt, T(db).id, { status: 'CLOSED' });
  SOC.saveSettings(db, admin, { ai_mode: 'DRAFT' });
  claude({ action: 'ask', topic: 'STAFF', reply: 'نعتذر منك. أي فرع ومتى؟', complaint: { when: '', what: 'موظف غير مهذب' } });
  back();
  waHook(db, v('c4', 'TEST الموظف غير مهذب'));
  f = net();
  await SA.run(db, { fetchImpl: f, env: ENV });
  assert.equal(T(db).ai_state, 'DRAFT'); assert.equal(T(db).ai_draft, 'نعتذر منك. أي فرع ومتى؟'); assert.equal(f.calls.length, 0);
  SOC.update(db, mkt, T(db).id, { status: 'CLOSED' });
  SOC.saveSettings(db, admin, { ai_intake: false });
  calls = claude({ action: 'person', reason: 'COMPLAINT', topic: 'STAFF', reply: '' });
  back();
  waHook(db, v('c5', 'TEST الموظف غير مهذب'));
  await SA.run(db, { fetchImpl: net(), env: ENV });
  assert.ok(!JSON.stringify(calls[0]).includes('"ask"') && !JSON.stringify(calls[0]).includes('"complaint"')); assert.equal(T(db).ai_state, 'PERSON');
});

test('social answering hours: outside them the customer is told the hours, in their language', () => {
  const { db, admin } = setup();
  assert.throws(() => SOC.saveSettings(db, admin, { duty_from: '09:00', duty_to: '' }), /both hours/);
  assert.throws(() => SOC.saveSettings(db, admin, { duty_from: '9', duty_to: '23:00' }), /09:00 and 23:00/);
  assert.throws(() => SOC.saveSettings(db, admin, { duty_from: '09:00', duty_to: '09:00' }), /same/);
  const at = (hhmm) => Date.parse(`2026-12-24T${hhmm}:00+03:00`);
  assert.equal(SA.onDuty(SOC.settings(db), at('03:00')), true, 'no hours set: always');
  SOC.saveSettings(db, admin, { duty_from: '09:00', duty_to: '23:30' });
  const s = SOC.settings(db);
  assert.equal(SA.onDuty(s, at('09:00')), true); assert.equal(SA.onDuty(s, at('23:29')), true); assert.equal(SA.onDuty(s, at('23:30')), false); assert.equal(SA.onDuty(s, at('08:59')), false);
  assert.equal(SA.handover(s, 'مرحبا', at('12:00')), SA.HANDOVER.ar);
  assert.equal(SA.handover(s, 'hello', at('02:00')), 'Thank you for writing to us. Our colleagues answer every day from 9:00 AM to 11:30 PM, and one of them will answer you then.');
  assert.match(SA.handover(s, 'مرحبا', at('02:00')), /من 9:00 ص إلى 11:30 م/);
  // hours that pass midnight
  const night = { duty_from: '16:00', duty_to: '02:00' };
  assert.equal(SA.onDuty(night, at('01:30')), true); assert.equal(SA.onDuty(night, at('03:00')), false); assert.equal(SA.onDuty(night, at('17:00')), true);
  assert.ok(db.prepare("SELECT 1 FROM audit_log WHERE action='SOCIAL_SETTINGS' AND summary LIKE '%from 09:00 to 23:30%'").get());
  SOC.saveSettings(db, admin, { duty_from: '', duty_to: '' });
  assert.equal(SOC.settings(db).duty_from, '');
});

test('social AI: a Google review always gets a draft that Marketing approves, never an automatic answer', async () => {
  const { db, admin, mkt, place } = setup();
  const p = () => db.prepare('SELECT * FROM social_places WHERE id=?').get(place), N = 'accounts/1/locations/2/reviews/';
  const rv = (id, starRating, comment) => ({ name: N + id, starRating, comment, reviewer: { displayName: 'TEST Person' }, createTime: ago(HOUR), updateTime: ago(HOUR) });
  const t = (id) => T(db, `external_id='${N}${id}'`);
  SOC.takeReviews(db, p(), [rv('old', 'FIVE', 'TEST great food')]);
  assert.equal(t('old').ai_state, null, 'AI is off');
  claude({ reply: 'شكرًا لك', topic: 'PRAISE' });
  const f = net({ '/reply': { comment: 'ok' }, '/900/messages': { message_id: 'x' } });
  // chats are switched off: only the review is written for, also one that was waiting before
  aiOn(db, admin, 'OFF');
  push(db, dm('m1', 'TEST hi'));
  await SA.run(db, { fetchImpl: f, env: ENV });
  assert.equal(t('old').ai_state, 'DRAFT'); assert.equal(t('old').ai_draft, 'شكرًا لك'); assert.equal(T(db, "kind='DM'").ai_state, null);
  // chats answered automatically: the review still waits for a person
  SOC.saveSettings(db, admin, { ai_mode: 'AUTO' });
  SOC.takeReviews(db, p(), [rv('new', 'FOUR', 'TEST tasty')]);
  await SA.run(db, { fetchImpl: f, env: ENV });
  assert.equal(t('new').ai_state, 'DRAFT'); assert.equal(t('new').status, 'OPEN'); assert.ok(!f.calls.some((c) => c.url.includes('/reply')));
  // the morning notice: once a day, not before the hour
  const said = () => db.prepare("SELECT title, body FROM notifications WHERE user_id=? AND title LIKE 'Google reviews waiting%'").all(mkt.id);
  assert.equal(SOC.tellReviews(db, new Date('2026-12-24T03:30:00Z')), 0);
  assert.equal(SOC.tellReviews(db, new Date('2026-12-24T04:30:00Z')), 1);
  assert.equal(SOC.tellReviews(db, new Date('2026-12-24T09:00:00Z')), 0);
  assert.deepEqual({ ...said()[0] }, { title: 'Google reviews waiting for a reply: 2', body: 'Answers written by the AI, ready to check and send: 2' });
  // approved by Marketing: published
  await SOC.reply(db, mkt, t('new').id, { text: t('new').ai_draft }, { fetchImpl: f, env: ENV });
  assert.equal(t('new').status, 'ANSWERED'); assert.equal(f.calls.filter((c) => c.url.includes('/reply')).length, 1);
  // switched off
  assert.throws(() => SOC.saveSettings(db, mkt, { ai_reviews: false }), /Only the administrator/);
  SOC.saveSettings(db, admin, { ai_reviews: false });
  SOC.takeReviews(db, p(), [rv('off', 'TWO', 'TEST cold')]);
  await SA.run(db, { fetchImpl: f, env: ENV });
  assert.equal(t('off').ai_state, null);
});

const P = require('../src/socialpages');
const S = require('../src/services');
test('social pages: marketing writes a public page once, customers read it at /info and the AI reads the same text', async () => {
  const { db, admin, cfo, mkt } = setup();
  assert.throws(() => P.list(db, cfo), /administrator or marketing/);
  assert.throws(() => P.save(db, mkt, 'nope', {}), /not found/);
  assert.throws(() => P.save(db, mkt, 'order', { published: true }), /Write the text/);
  assert.deepEqual(P.list(db, mkt).pages.map((p) => p.slug), ['offers', 'branches', 'hours', 'order', 'menu', 'sources']);
  // nothing is public until a page is shown
  assert.equal(P.page(db, 'order').status, 404);
  assert.equal(P.forAi(db), '');
  let d = P.save(db, mkt, 'order', { body_ar: 'TEST اطلب من الرابط\n\n- توصيل\n- استلام\nhttps://order.example.test/store', body_en: 'TEST order from the link <b>now</b>', published: false });
  assert.equal(P.page(db, 'order').status, 404, 'a hidden page cannot be opened');
  assert.ok(!SA.facts(db).includes('TEST order from the link'));
  d = P.save(db, mkt, 'order', { ...d.pages[3], published: true });
  assert.equal(d.pages[3].published, true); assert.equal(d.pages[3].updated_by, 'TEST Marketing');
  const out = P.page(db, 'order');
  assert.equal(out.status, 200);
  assert.match(out.html, /<section id="ar" lang="ar" dir="rtl">\s*<h1>للطلب<\/h1>/);
  assert.match(out.html, /<ul><li>توصيل<\/li><li>استلام<\/li><\/ul>/);
  assert.match(out.html, /<a href="https:\/\/order\.example\.test\/store" rel="noopener">/);
  assert.ok(out.html.includes('TEST order from the link &lt;b&gt;now&lt;/b&gt;'), 'what Marketing types is shown as text, never as HTML');
  assert.equal(P.page(db, 'menu').status, 404);
  assert.equal(P.page(db, null).status, 200); assert.match(P.page(db, null).html, /href="\/info\/order#ar"/);
  // the AI is given the same text, with the link when the server knows its address
  process.env.PUBLIC_URL = 'https://erp.example.test/';
  try {
    const f = SA.facts(db);
    assert.match(f, /PUBLIC INFORMATION PAGES[^\n]*\nHow to order \(customers can read this page at https:\/\/erp\.example\.test\/info\/order\)\nTEST اطلب من الرابط/);
    assert.ok(SA.grounded('https://erp.example.test/info/order', f), 'the AI may give the link of a page');
  } finally { delete process.env.PUBLIC_URL; }
  // a page can show the list the ERP keeps
  const today = S.today();
  db.prepare('INSERT INTO mkt_offers (name, start_day, end_day, created_at, web_show, title_ar, title_en, text_en) VALUES (?,?,?,?,?,?,?,?)').run('TEST staff name', today, today, S.now(), 1, 'TEST اثنان بسعر واحد', 'TEST two for one', 'TEST big sandwiches');
  db.prepare('INSERT INTO mkt_offers (name, start_day, end_day, created_at) VALUES (?,?,?,?)').run('TEST not for customers', today, today, S.now());
  P.save(db, admin, 'offers', { auto_list: true, published: true });
  const shownPage = P.page(db, 'offers').html;
  assert.match(shownPage, /<li><b>TEST اثنان بسعر واحد<\/b><br>حتى /);
  assert.match(shownPage, /<li><b>TEST two for one<\/b><br>TEST big sandwiches<br>Until /);
  const af = SA.facts(db);
  assert.match(af, /OFFERS RUNNING NOW\n- TEST اثنان بسعر واحد \/ TEST two for one \(until [\d-]+; every branch\)\n  TEST big sandwiches/);
  assert.match(af, /Offers\n- TEST two for one \| TEST big sandwiches \| Until /);
  assert.doesNotMatch(shownPage + af, /TEST staff name|TEST not for customers/, 'an offer not shown to customers stays inside');
  // when the ERP list is empty the page still has its title and says so, in both languages
  db.prepare('DELETE FROM mkt_offers').run();
  const empty = P.page(db, 'offers').html;
  assert.match(empty, /<h1>العروض<\/h1>[\s\S]*لا يوجد ما يُعرض حاليًا[\s\S]*<h1>Offers<\/h1>[\s\S]*Nothing to show at the moment/);
  assert.equal(P.save(db, admin, 'sources', { auto_list: true, body_en: 'TEST local farms' }).pages[5].auto_list, false, 'only subjects the ERP keeps a list for');
  // every change is logged with the text as it was
  P.save(db, mkt, 'order', { body_en: 'TEST new text', published: true });
  const last = db.prepare("SELECT summary, details FROM audit_log WHERE action='SOCIAL_PAGE' ORDER BY id DESC").get();
  assert.match(last.summary, /How to order.*text changed/);
  assert.equal(JSON.parse(last.details).before.body_en, 'TEST order from the link <b>now</b>');
});

const B = require('../src/socialbranches');
const APP = { SMA_SUPABASE_URL: 'https://testref.supabase.co', SMA_PUBLIC_KEY: 'test-public' };
const week = (id, from, to) => [0, 1, 2, 3, 4, 5, 6].map((d) => ({ branch_id: id, day_of_week: d, is_closed: false, opens_at: from, closes_at: to }));
const appFetch = (data) => { const calls = []; const f = async (u, o) => { calls.push({ u: String(u), o }); const t = /rest\/v1\/([a-z_]+)/.exec(u)[1]; return { ok: data.status === undefined, status: data.status || 200, json: async () => data[t] }; }; f.calls = calls; return f; };
const APP_ROWS = [
  { id: 'a1', name_ar: 'سبايسي ميل - الجش', name_en: 'TEST Jish', address_ar: 'الجش، القطيف', address_en: 'Jish, Qatif', latitude: 26.5, longitude: 50.01, lazywait_branch_id: 'LW-TEST-1' },
  { id: 'a2', name_ar: 'صفوى', name_en: 'TEST Safwa', address_ar: 'صفوى', address_en: 'Safwa', latitude: null, longitude: null, lazywait_branch_id: null }];
test('social pages: branches and hours come from the ordering app, the same for customers and the AI', async () => {
  const { db, mkt, branch } = setup();
  // not connected: nothing is asked, Marketing's own details are used
  const f = appFetch({ branches: APP_ROWS, branch_working_hours: [...week('a1', '12:00:00', '00:30:00'), ...week('a2', '12:00:00', '03:00:00').slice(0, 6), { branch_id: 'a2', day_of_week: 6, is_closed: true, opens_at: null, closes_at: null }] });
  assert.equal(await B.refresh(db, { fetchImpl: f, env: {} }), false); assert.equal(f.calls.length, 0);
  assert.ok(SA.facts(db).includes(`- ${branch.branch_name} | hours: not known`));
  // the first name in the AI's list is our own name, so a complaint is filed at the right branch
  db.prepare("INSERT INTO lw_branches (lw_id, name_en, branch_id, seen_at) VALUES ('LW-TEST-1', 'x', ?, ?)").run(branch.id, S.now());
  assert.equal(await B.refresh(db, { fetchImpl: f, env: APP }), true);
  assert.ok(f.calls.every((c) => c.o.method === 'GET' && c.u.startsWith('https://testref.supabase.co/rest/v1/')));
  assert.equal(await B.refresh(db, { fetchImpl: f, env: APP }), false, 'not again within ten minutes'); assert.equal(f.calls.length, 2);
  assert.equal(await B.refresh(db, { fetchImpl: f, env: APP, force: true }), false, 'nothing changed');
  const facts = SA.facts(db);
  assert.ok(facts.includes(`- ${branch.branch_name} | TEST Jish | الجش | area: Jish, Qatif | area: الجش، القطيف | hours: Daily 12:00 PM to 12:30 AM | map: https://www.google.com/maps/search/?api=1&query=26.5,50.01`), facts.slice(0, 600));
  assert.ok(facts.includes('hours: Sunday to Friday: 12:00 PM to 3:00 AM, Saturday: closed'));
  // the public pages
  P.fill(db, mkt);
  const br = P.page(db, 'branches').html, hr = P.page(db, 'hours').html;
  assert.match(br, /<b>الجش<\/b><br>الجش، القطيف<br>يوميًا من 12:00 ظهرًا إلى 12:30 ليلًا<br><a href="https:\/\/www\.google\.com\/maps\/search\/\?api=1&amp;query=26\.5,50\.01" rel="noopener">الموقع على الخريطة<\/a>/);
  assert.match(hr, /<li>صفوى: الأحد إلى الجمعة: من 12:00 ظهرًا إلى 3:00 فجرًا، السبت: مغلق<\/li>/);
  assert.match(hr, /<li>TEST Jish: Daily 12:00 PM to 12:30 AM<\/li>/);
  // a broken or empty answer never empties the pages
  await assert.rejects(B.refresh(db, { fetchImpl: appFetch({ status: 500 }), env: APP, force: true }));
  await assert.rejects(B.refresh(db, { fetchImpl: appFetch({ branches: [], branch_working_hours: [] }), env: APP, force: true }), /no branches/);
  assert.equal(P.page(db, 'branches').html, br);
});
test('social pages: the agreed text fills only pages nobody wrote, and Marketing can add a page for another highlight', () => {
  const { db, cfo, mkt } = setup();
  P.save(db, mkt, 'order', { body_en: 'TEST mine', published: false });
  assert.equal(P.list(db, mkt).to_fill, 5);
  assert.throws(() => P.fill(db, cfo), /administrator or marketing/);
  let d = P.fill(db, mkt);
  assert.equal(d.to_fill, 0);
  assert.equal(d.pages.find((p) => p.slug === 'order').body_en, 'TEST mine', 'what Marketing wrote stays');
  assert.deepEqual(d.pages.filter((p) => p.published).map((p) => p.slug), ['offers', 'branches', 'hours', 'menu', 'sources']);
  assert.match(P.page(db, 'branches').html, /<a href="tel:920031495">920031495<\/a>/);
  assert.match(P.page(db, 'sources').html, /<h3>Chicken<\/h3>/);
  // another highlight
  assert.throws(() => P.add(db, cfo, { title_ar: 'x', title_en: 'x' }), /administrator or marketing/);
  assert.throws(() => P.add(db, mkt, { title_ar: 'وظائف' }), /Arabic and in English/);
  assert.throws(() => P.add(db, mkt, { title_ar: 'وظائف', title_en: 'وظائف' }), /English letters/);
  assert.throws(() => P.add(db, mkt, { title_ar: 'قائمة', title_en: 'Menu' }), /already a page/);
  d = P.add(db, mkt, { title_ar: 'وظائف <b>', title_en: 'Jobs & careers' });
  assert.equal(d.added, 'jobs-careers');
  assert.equal(P.page(db, 'jobs-careers').status, 404, 'hidden until it is written and shown');
  P.save(db, mkt, 'jobs-careers', { body_ar: 'TEST أرسل السيرة', published: true });
  assert.match(P.page(db, 'jobs-careers').html, /<h1>وظائف &lt;b&gt;<\/h1>/);
  assert.match(P.page(db, 'menu').html, /href="\/info\/jobs-careers#ar"/);
  assert.match(SA.facts(db), /Jobs & careers\nTEST أرسل السيرة/);
  assert.throws(() => P.remove(db, mkt, 'menu'), /not found/);
  d = P.remove(db, mkt, 'jobs-careers');
  assert.equal(d.pages.length, 6); assert.equal(P.page(db, 'jobs-careers').status, 404);
});
