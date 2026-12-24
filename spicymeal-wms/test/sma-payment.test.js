'use strict';
// The app's card payment connection (Moyasar) in the ERP: secrets are write-only, going live and changes while card payment is on need a confirm.
const test = require('node:test');
const assert = require('node:assert/strict');
const { openDb } = require('../src/db');
const P = require('../src/smapayment');

const row = (over = {}) => ({ provider_name: 'moyasar', enabled: false, updated_at: '2026-12-01T10:00:00Z',
  public_config: { mode: 'test', currency: 'SAR', invoice_expiry_minutes: '30', moyasar_test_publishable_key: 'pk_test_abcdefgh12' },
  secret_config: { moyasar_test_secret_key: 'sk_test_SECRETVALUE1' }, ...over });
const fakeC = (r, cardOn = false) => ({ select: async (t) => (t === 'app_settings' ? [{ online_payment_enabled: cardOn }] : [r]) });
const admin = (db) => db.prepare("SELECT * FROM users WHERE email='admin'").get();

test('payment: the overview never carries a secret value', async () => {
  const s = { fn: async () => ({ status: 'ok', config_ok: true }) };
  const d = await P.overview(s, fakeC(row()));
  assert.equal(JSON.stringify(d).includes('SECRETVALUE'), false);
  assert.deepEqual(d.secrets_set, { moyasar_test_secret_key: true, moyasar_live_secret_key: false, moyasar_test_webhook_secret_token: false, moyasar_live_webhook_secret_token: false });
  assert.equal(d.mode, 'test');
});

test('payment: keys are checked, live and changes while customers pay by card need a confirm, secrets are not logged', async () => {
  const { db } = openDb(':memory:');
  const calls = [];
  const s = { rpc: async (n, a) => { calls.push([n, a]); return null; }, fn: async () => ({ ok: true, message: 'Connection OK' }) };
  const base = { mode: 'test', invoice_expiry_minutes: '30', moyasar_test_publishable_key: 'pk_test_abcdefgh12', updated_at: '2026-12-01T10:00:00Z' };
  await assert.rejects(P.save(db, admin(db), { ...base, moyasar_test_secret_key: 'sk_live_wrong12345' }, s, fakeC(row())), (e) => e.status === 400);
  await assert.rejects(P.save(db, admin(db), { ...base, enabled: true }, s, fakeC(row())), (e) => e.status === 400 && /webhook/.test(e.message));
  await assert.rejects(P.save(db, admin(db), { ...base, updated_at: 'old' }, s, fakeC(row())), (e) => e.status === 409);
  await assert.rejects(P.save(db, admin(db), { ...base, mode: 'live' }, s, fakeC(row())), (e) => e.status === 409 && /Live/.test(e.message));
  await assert.rejects(P.save(db, admin(db), { ...base, enabled: true, moyasar_test_webhook_secret_token: 'whtoken123' }, s, fakeC(row({ enabled: false }), true)), (e) => e.status === 409);
  assert.equal(calls.length, 0);
  await P.save(db, admin(db), { ...base, enabled: true, moyasar_test_webhook_secret_token: 'whtoken123' }, s, fakeC(row()));
  assert.equal(calls[0][0], 'upsert_integration_settings');
  assert.equal(calls[0][1].p_provider_name, 'moyasar');
  assert.deepEqual(calls[0][1].p_secret_config, { moyasar_test_webhook_secret_token: 'whtoken123' });
  assert.equal(calls[0][1].p_public_config.mode, 'test');
  const t = await P.testConnection(db, admin(db), s);
  assert.equal(t.ok, true);
  const log = db.prepare("SELECT action, details FROM audit_log WHERE entity='sma' ORDER BY id").all();
  assert.deepEqual(log.map((l) => l.action), ['sma.payment_connection', 'sma.payment_test']);
  assert.equal(log.some((l) => String(l.details).includes('whtoken123')), false);
});
