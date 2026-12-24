'use strict';
// Offer notifications sent from the ERP through the app's push-dispatch function as the app's ERP account.
// A fake account session; no network, data made up.
const test = require('node:test');
const assert = require('node:assert/strict');
const { openDb } = require('../src/db');
const P = require('../src/smapush');

function setup() {
  const { db } = openDb(':memory:');
  return { db, admin: db.prepare("SELECT * FROM users WHERE email='admin'").get() };
}
function fakeSession(optIns = 12, reply = { status: 'ok', targeted: 12, sent: 11, failed: 1 }) {
  const calls = [];
  return {
    calls, set: (n) => { optIns = n; },
    async rpc(name) { calls.push(['rpc', name]); return { active_devices: 40, promo_opt_ins: optIns }; },
    async fn(name, body) { calls.push(['fn', name, body]); return reply; },
  };
}
const msg = { title_en: 'Weekend offer', title_ar: 'عرض نهاية الأسبوع', body_en: '20% off burgers', body_ar: 'خصم 20٪ على البرجر' };

test('push: the four texts are required and short; the reach must be checked first and must not have grown', async () => {
  const { db, admin } = setup();
  const s = fakeSession();
  await assert.rejects(P.broadcast(db, admin, { ...msg, title_ar: ' ', reach: 12 }, s), (e) => e.status === 400 && /Arabic title/.test(e.message));
  await assert.rejects(P.broadcast(db, admin, { ...msg, body_en: 'x'.repeat(241), reach: 12 }, s), (e) => e.status === 400 && /240/.test(e.message));
  await assert.rejects(P.broadcast(db, admin, { ...msg }, s), (e) => e.status === 400 && /Check how many/.test(e.message));
  s.set(15);
  await assert.rejects(P.broadcast(db, admin, { ...msg, reach: 12 }, s), (e) => e.status === 409 && /15 phones, not 12/.test(e.message));
  s.set(0);
  await assert.rejects(P.broadcast(db, admin, { ...msg, reach: 0 }, s), (e) => e.status === 409 && /nobody/.test(e.message));
  assert.equal(s.calls.filter((c) => c[0] === 'fn').length, 0, 'nothing was sent');
});

test('push: a confirmed offer goes through push-dispatch with the four texts, and is logged with what it said', async () => {
  const { db, admin } = setup();
  const s = fakeSession(12);
  const r = await P.broadcast(db, admin, { ...msg, reach: 12 }, s);
  assert.deepEqual(r, { status: 'ok', targeted: 12, sent: 11, failed: 1 });
  assert.deepEqual(s.calls.at(-1), ['fn', 'push-dispatch', { action: 'broadcast', titleEn: 'Weekend offer', titleAr: 'عرض نهاية الأسبوع', bodyEn: '20% off burgers', bodyAr: 'خصم 20٪ على البرجر' }]);
  const row = db.prepare("SELECT action, summary, details FROM audit_log WHERE entity='sma'").get();
  assert.equal(row.action, 'sma.push_broadcast');
  assert.match(row.summary, /Weekend offer \(11 of 12 phones\)/);
  assert.match(row.details, /20% off burgers/);
  const t = await P.test(db, admin, fakeSession(12, { status: 'no_devices' }));
  assert.equal(t.status, 'no_devices');
});
