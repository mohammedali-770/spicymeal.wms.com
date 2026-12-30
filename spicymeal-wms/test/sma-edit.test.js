'use strict';
// Changes in the Spicy Meal App from the ERP: the ERP account's sign-in (password + authenticator code), the app's own
// actions called as that account, the shape checks before a call, and the ERP's change log. Fake app, no network.
const test = require('node:test');
const assert = require('node:assert/strict');
const { openDb } = require('../src/db');
const A = require('../src/smaadmin');
const E = require('../src/smaedit');

const URL_OK = 'https://abcdefghijklmnopqrst.supabase.co';
const SECRET = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ'; // "12345678901234567890", the RFC 6238 test key
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

/** A fake app: its sign-in, authenticator step and database actions. `answer(name, args)` decides each action's reply. */
function fakeApp({ answer = () => ({ status: 200, body: null }), factors = [{ id: 'f1', factor_type: 'totp', status: 'verified' }], now = () => 59e3 } = {}) {
  const calls = [];
  let signIns = 0;
  const fetchImpl = async (url, init) => {
    const u = new URL(url), body = JSON.parse(init.body || '{}');
    calls.push({ path: u.pathname + u.search, body, auth: init.headers.Authorization, apikey: init.headers.apikey });
    const reply = (status, b) => ({ ok: status < 300, status, text: async () => (b == null ? '' : JSON.stringify(b)) });
    if (u.pathname === '/auth/v1/token') { signIns++; return body.password === 'pw' ? reply(200, { access_token: 'aal1', user: { factors } }) : reply(400, { error: 'invalid_grant' }); }
    if (u.pathname.endsWith('/challenge')) return reply(200, { id: 'ch1' });
    if (u.pathname.endsWith('/verify')) return body.code === A.totp(SECRET, 59e3) ? reply(200, { access_token: 'aal2', expires_in: 3600 }) : reply(422, { msg: 'bad code' });
    if (u.pathname.startsWith('/rest/v1/rpc/')) {
      if (init.headers.Authorization !== 'Bearer aal2') return reply(401, { message: 'JWT expired' });
      const r = answer(u.pathname.slice('/rest/v1/rpc/'.length), body);
      return reply(r.status, r.body);
    }
    if (u.pathname.startsWith('/functions/v1/')) { const r = answer(u.pathname.slice('/functions/v1/'.length), body); return reply(r.status, r.body); }
    return reply(404, null);
  };
  const s = A.session({ url: URL_OK, apikey: 'svc', email: 'erp@app', password: 'pw', secret: SECRET, fetchImpl, now });
  return { s, calls, signIns: () => signIns };
}
function setup() {
  const { db } = openDb(':memory:');
  return { db, admin: db.prepare("SELECT * FROM users WHERE email='admin'").get() };
}

test('authenticator codes match the RFC 6238 test vectors', () => {
  assert.equal(A.totp(SECRET, 59e3), '287082');
  assert.equal(A.totp(SECRET, 1111111109e3), '081804');
  assert.equal(A.totp(SECRET, 1234567890e3), '005924');
  assert.throws(() => A.base32('not base32!'), (e) => e.status === 503);
  assert.equal(A.configured({ SMA_SUPABASE_URL: URL_OK, SMA_SERVICE_ROLE_KEY: 'k', SMA_ERP_EMAIL: 'e', SMA_ERP_PASSWORD: 'p' }), false);
  assert.throws(() => A.session({}), (e) => e.status === 503);
});

test('the ERP account signs in with password then authenticator code, once, and calls actions with that session', async () => {
  const { s, calls, signIns } = fakeApp({ answer: () => ({ status: 200, body: { ok: true } }) });
  assert.deepEqual(await s.rpc('set_branch_delivery_pause', { p_branch_id: id(1) }), { ok: true });
  await s.rpc('clear_branch_delivery_pause', { p_branch_id: id(1) });
  assert.equal(signIns(), 1, 'the session is kept');
  assert.deepEqual(calls.map((c) => c.path), ['/auth/v1/token?grant_type=password', '/auth/v1/factors/f1/challenge', '/auth/v1/factors/f1/verify',
    '/rest/v1/rpc/set_branch_delivery_pause', '/rest/v1/rpc/clear_branch_delivery_pause']);
  assert.ok(calls.slice(3).every((c) => c.auth === 'Bearer aal2'), 'actions run as the signed-in account, not with the service key');
  await assert.rejects(s.rpc('drop table', {}), (e) => e.status === 400);
});

test('sign-in problems are told plainly', async () => {
  const wrongPw = A.session({ url: URL_OK, apikey: 'svc', email: 'e', password: 'nope', secret: SECRET, fetchImpl: fakeApp().s && (async (url, init) => {
    const u = new URL(url); void init; return { ok: false, status: 400, text: async () => '{}', u };
  }) });
  await assert.rejects(wrongPw.rpc('x', {}), (e) => /SMA_ERP_PASSWORD/.test(e.message));
  const two = fakeApp({ factors: [{ id: 'a', factor_type: 'totp', status: 'verified' }, { id: 'b', factor_type: 'totp', status: 'verified' }] });
  await assert.rejects(two.s.rpc('x', {}), (e) => /exactly one confirmed authenticator/.test(e.message));
  const late = fakeApp({ now: () => 200e3 }); // a code from another 30-second window
  await assert.rejects(late.s.rpc('x', {}), (e) => /SMA_ERP_TOTP_SECRET/.test(e.message));
});

test('the app\'s own refusal reaches the screen as it is', async () => {
  const { s } = fakeApp({ answer: () => ({ status: 400, body: { message: 'Invalid order status transition: delivered -> preparing' } }) });
  await assert.rejects(s.rpc('admin_set_order_status', {}), (e) => e.status === 409 && /delivered -> preparing/.test(e.message));
  const denied = fakeApp({ answer: () => ({ status: 403, body: { message: 'Only admins may change order status' } }) });
  await assert.rejects(denied.s.rpc('admin_set_order_status', {}), (e) => e.status === 403);
});

test('each change checks its request first, calls the app\'s own action, and is written to the ERP change log', async () => {
  const { db, admin } = setup();
  const seen = [];
  const { s, calls } = fakeApp({ answer: (name, args) => { seen.push([name, args]); return { status: 200, body: null }; } });
  // refused before anything reaches the app
  await assert.rejects(E.setOrderStatus(db, admin, 'x', { status: 'ready' }, s), (e) => e.status === 400);
  await assert.rejects(E.setOrderStatus(db, admin, id(1), { status: 'teleported' }, s), (e) => e.status === 400);
  await assert.rejects(E.pauseDelivery(db, admin, id(2), { minutes: 7, reason: 'weather' }, s), (e) => e.status === 400);
  await assert.rejects(E.pauseDelivery(db, admin, id(2), { minutes: 60, reason: 'bored' }, s), (e) => e.status === 400);
  await assert.rejects(E.posHandled(db, admin, id(1), { note: '  ' }, s), (e) => e.status === 400);
  await assert.rejects(E.setComp(db, admin, { phone: 'abc' }, s), (e) => e.status === 400);
  assert.equal(calls.length, 0, 'nothing reached the app');

  await E.setOrderStatus(db, admin, id(1), { status: 'cancelled', order_number: 'SM-TEST-1' }, s);
  await E.retryPos(db, admin, id(1), s);
  await E.posHandled(db, admin, id(1), { note: 'Entered at the till' }, s);
  await E.pauseDelivery(db, admin, id(2), { minutes: '60', reason: 'no_driver' }, s);
  await E.resumeDelivery(db, admin, id(2), s);
  await E.setComp(db, admin, { phone: '+966 500 000 099', note: 'Family' }, s);
  await E.setComp(db, admin, { profile_id: id(5), active: false }, s);
  assert.deepEqual(seen.map(([n]) => n), ['admin_set_order_status', 'requeue_lazywait_order', 'admin_mark_pos_handled_manually', 'set_branch_delivery_pause',
    'clear_branch_delivery_pause', 'admin_set_comp_member', 'admin_set_comp_member']);
  assert.deepEqual(seen[0][1], { p_order_id: id(1), p_status: 'cancelled' });
  assert.deepEqual(seen[3][1], { p_branch_id: id(2), p_minutes: 60, p_reason_code: 'no_driver', p_note: null });
  assert.deepEqual(seen[5][1], { p_active: true, p_reason: 'Family', p_phone: '+966500000099' });
  assert.deepEqual(seen[6][1], { p_active: false, p_reason: null, p_user_id: id(5) });

  const log = db.prepare("SELECT action, user_id, details FROM audit_log WHERE entity='sma' ORDER BY id").all();
  assert.equal(log.length, 7);
  assert.ok(log.every((r) => r.user_id === admin.id), 'each entry names the ERP person who asked');
  assert.equal(log[0].action, 'sma.order_status');
  assert.equal(JSON.parse(log[0].details).order_id, id(1));
  assert.doesNotMatch(log.map((r) => r.details).join(' '), /500000099/, 'the full phone number is not kept in the ERP log');
});

test('a failed change writes nothing to the ERP change log', async () => {
  const { db, admin } = setup();
  const { s } = fakeApp({ answer: () => ({ status: 400, body: { message: 'Order not found' } }) });
  await assert.rejects(E.setOrderStatus(db, admin, id(9), { status: 'ready' }, s), /Order not found/);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM audit_log WHERE entity='sma'").get().n, 0);
});

test('card payment check: the app asks Moyasar itself; the answer is shown and logged, and bare keys are not shown as words', async () => {
  const { db, admin } = setup();
  const body = { status: 'paid', message: 'Order SM-1 was paid.' };
  const { s, calls } = fakeApp({ answer: () => ({ status: 200, body }) });
  assert.deepEqual(await E.checkPayment(db, admin, id(1), s), { status: 'paid', message: 'Order SM-1 was paid.' });
  assert.equal(calls.at(-1).path, '/functions/v1/payment-test-config');
  assert.deepEqual(calls.at(-1).body, { action: 'verify_order', orderId: id(1) });
  Object.assign(body, { status: 'pending', message: 'payPending' });
  assert.deepEqual(await E.checkPayment(db, admin, id(1), s), { status: 'pending', message: null });
  Object.assign(body, { status: 'something new', message: null });
  assert.equal((await E.checkPayment(db, admin, id(1), s)).status, 'error');
  await assert.rejects(E.checkPayment(db, admin, 'x', s), (e) => e.status === 400);
  assert.equal(db.prepare("SELECT count(*) n FROM audit_log WHERE action='sma.payment_check'").get().n, 3);
});
