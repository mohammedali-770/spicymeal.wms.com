'use strict';
// The app's WhatsApp sign-in codes and email server in the ERP: secrets are write-only, switches need a confirm,
// the test sends go through the app's own functions and are logged without secrets.
const test = require('node:test');
const assert = require('node:assert/strict');
const { openDb } = require('../src/db');
const M = require('../src/smamessaging');

const rows = {
  whatsapp: { provider_name: 'meta_cloud', enabled: true, updated_at: '2026-12-01T10:00:00Z',
    public_config: { graph_api_version: 'v21.0', phone_number_id: '1234567', otp_template_name_en: 'login_code', otp_template_language_en: 'en_US', whatsapp_login_enabled: true, other_key: 'kept' },
    secret_config: { access_token: 'EAATOKENSECRET1', app_secret: '' } },
  email: { provider_name: 'smtp', enabled: false, updated_at: '2026-12-02T10:00:00Z',
    public_config: { host: 'smtp.example.com', port: '587', from_email: 'app@example.com' }, secret_config: { password: 'MAILPASSWORD9' } },
};
const fakeC = () => ({ select: async (t, p) => [rows[p.provider_type.slice(3)]] });
const admin = (db) => db.prepare("SELECT * FROM users WHERE email='admin'").get();

test('messaging: the overview never carries a secret value', async () => {
  const s = { fn: async (n) => (n === 'whatsapp-test-config' ? { ready: true } : Promise.reject(new Error('down'))) };
  const d = await M.overview(s, fakeC());
  const j = JSON.stringify(d);
  assert.equal(j.includes('EAATOKENSECRET1') || j.includes('MAILPASSWORD9'), false);
  assert.deepEqual(d.whatsapp.secrets_set, { access_token: true, app_secret: false, webhook_verify_token: false, send_sms_hook_secret: false });
  assert.deepEqual(d.email.secrets_set, { password: true });
  assert.equal(d.whatsapp.config.phone_number_id, '1234567');
  assert.equal(d.email.status_error, 'down');
});

test('messaging: fields are checked, switches need a confirm, other settings are kept, secrets are not logged', async () => {
  const { db } = openDb(':memory:');
  const calls = [];
  const s = { rpc: async (n, a) => { calls.push([n, a]); return null; }, fn: async (n, a) => { calls.push([n, a]); return { ok: true, message: 'Sent' }; } };
  const wa = { enabled: true, whatsapp_login_enabled: true, graph_api_version: 'v21.0', phone_number_id: '1234567', otp_template_name_en: 'login_code', otp_template_language_en: 'en_US', updated_at: '2026-12-01T10:00:00Z' };
  await assert.rejects(M.save(db, admin(db), 'sms', wa, s, fakeC()), (e) => e.status === 404);
  await assert.rejects(M.save(db, admin(db), 'whatsapp', { ...wa, phone_number_id: '12ab' }, s, fakeC()), (e) => e.status === 400);
  await assert.rejects(M.save(db, admin(db), 'whatsapp', { ...wa, updated_at: 'old' }, s, fakeC()), (e) => e.status === 409);
  await assert.rejects(M.save(db, admin(db), 'whatsapp', { ...wa, whatsapp_login_enabled: false }, s, fakeC()), (e) => e.status === 409);
  const em = { enabled: true, host: 'smtp.example.com', port: '587', from_email: 'app@example.com', from_name: 'Spicy\r\nBcc: x', updated_at: '2026-12-02T10:00:00Z' };
  await assert.rejects(M.save(db, admin(db), 'email', em, s, fakeC()), (e) => e.status === 400);
  await assert.rejects(M.save(db, admin(db), 'email', { ...em, from_name: 'Spicy Meal' }, s, fakeC()), (e) => e.status === 409);
  assert.equal(calls.length, 0);
  await M.save(db, admin(db), 'whatsapp', { ...wa, app_secret: 'NEWAPPSECRET2' }, s, fakeC());
  assert.equal(calls[0][1].p_provider_name, 'meta_cloud');
  assert.deepEqual(calls[0][1].p_secret_config, { app_secret: 'NEWAPPSECRET2' });
  assert.equal(calls[0][1].p_public_config.other_key, 'kept');
  await M.save(db, admin(db), 'email', { ...em, from_name: 'Spicy Meal', confirm_switch: true }, s, fakeC());
  assert.equal(calls[1][1].p_secret_config, null);
  assert.equal(calls[1][1].p_enabled, true);
  await assert.rejects(M.testSend(db, admin(db), 'whatsapp', { phone: '12' }, s), (e) => e.status === 400);
  const t = await M.testSend(db, admin(db), 'whatsapp', { phone: '0551234567', language: 'ar' }, s);
  assert.equal(t.ok, true);
  assert.deepEqual(calls[2], ['whatsapp-test-config', { action: 'test_send', phone: '+966551234567', language: 'ar' }]);
  await M.testSend(db, admin(db), 'email', { to: 'Me@Example.com' }, s);
  assert.deepEqual(calls[3], ['email-test-config', { action: 'test_send', to: 'me@example.com' }]);
  const log = db.prepare("SELECT action, details FROM audit_log WHERE entity='sma' ORDER BY id").all();
  assert.deepEqual(log.map((l) => l.action), ['sma.whatsapp_settings', 'sma.email_settings', 'sma.whatsapp_test', 'sma.email_test']);
  assert.equal(log.some((l) => String(l.details).includes('NEWAPPSECRET2')), false);
});

test('messaging: the email password is saved exactly as typed', async () => {
  const { db } = openDb(':memory:');
  const calls = [];
  const s = { rpc: async (n, a) => { calls.push(a); return null; } };
  const em = { enabled: false, host: 'smtp.example.com', port: '587', from_email: 'app@example.com', updated_at: '2026-12-02T10:00:00Z' };
  await M.save(db, admin(db), 'email', { ...em, password: ' pass word ' }, s, fakeC());
  assert.deepEqual(calls[0].p_secret_config, { password: ' pass word ' });
  await M.save(db, admin(db), 'email', { ...em, password: '' }, s, fakeC());
  assert.equal(calls[1].p_secret_config, null);
});
