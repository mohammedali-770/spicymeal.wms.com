'use strict';
// The app's general settings in the ERP: how customers pay, support contacts, order limits and VAT.
const test = require('node:test');
const assert = require('node:assert/strict');
const { openDb } = require('../src/db');
const T = require('../src/smasettings');

const row = { online_payment_enabled: false, cash_payment_enabled: true, default_payment_method: 'cash', payment_outage_mode_enabled: false,
  support_phone: null, support_whatsapp: null, support_email: null, support_hours_en: null, support_hours_ar: null, support_desc_en: null, support_desc_ar: null,
  support_phone_enabled: false, support_whatsapp_enabled: false, support_email_enabled: false, order_limit_open: 5, order_limit_per_hour: 10, vat_percentage: 15 };
const fakeC = (pay) => ({ select: async (t) => (t === 'app_settings' ? [{ ...row }] : pay ? [pay] : []) });
const admin = (db) => db.prepare("SELECT * FROM users WHERE email='admin'").get();

test('settings: card payment is switched on only with a ready Moyasar connection', async () => {
  const { db } = openDb(':memory:');
  const calls = [];
  const s = { rpc: async (n, a) => { calls.push([n, a]); return { ok: true }; } };
  const off = fakeC({ provider_name: 'moyasar', enabled: false, public_config: { mode: 'live' } });
  await assert.rejects(T.savePayments(db, admin(db), { online_payment_enabled: true, cash_payment_enabled: true }, s, off), (e) => e.status === 409);
  await assert.rejects(T.savePayments(db, admin(db), { online_payment_enabled: false, cash_payment_enabled: false }, s, off), (e) => e.status === 400);
  await assert.rejects(T.savePayments(db, admin(db), { cash_payment_enabled: true, default_payment_method: 'online' }, s, off), (e) => e.status === 400);
  assert.equal(calls.length, 0);
  const ready = fakeC({ provider_name: 'moyasar', enabled: true, public_config: { mode: 'test' } });
  assert.equal((await T.overview(ready)).card_ready, true);
  await T.savePayments(db, admin(db), { online_payment_enabled: true, cash_payment_enabled: true, default_payment_method: 'online', payment_outage_mode_enabled: false }, s, ready);
  assert.deepEqual(calls[0], ['set_payment_settings', { p_online_enabled: true, p_cash_enabled: true, p_default_method: 'online', p_outage_mode: false }]);
  assert.deepEqual(db.prepare("SELECT action FROM audit_log WHERE entity='sma'").all().map((r) => r.action), ['sma.payments']);
});

test('settings: support contacts, limits and VAT are checked, only changes are sent, VAT needs a confirm', async () => {
  const { db } = openDb(':memory:');
  const sent = [];
  const s = { rest: async (m, t, o) => { if (m === 'GET') return [{ ...row }]; sent.push(o.body); return [{ ...row, ...o.body }]; } };
  const base = { order_limit_open: 5, order_limit_per_hour: 10, vat_percentage: 15 };
  assert.equal(T.saudiMobile('055 123 4567'), '+966551234567');
  await assert.rejects(T.saveGeneral(db, admin(db), { ...base, support_whatsapp: '0112345678' }, s), (e) => e.status === 400);
  await assert.rejects(T.saveGeneral(db, admin(db), { ...base, support_email_enabled: true }, s), (e) => e.status === 400 && /email/.test(e.message));
  await assert.rejects(T.saveGeneral(db, admin(db), { ...base, order_limit_open: 0 }, s), (e) => e.status === 400);
  await assert.rejects(T.saveGeneral(db, admin(db), { ...base, vat_percentage: 16 }, s), (e) => e.status === 409);
  await T.saveGeneral(db, admin(db), { ...base, support_whatsapp: '0551234567', support_whatsapp_enabled: true, support_hours_en: ' 9am to 1am ' }, s);
  assert.deepEqual(sent[0], { support_whatsapp: '+966551234567', support_hours_en: '9am to 1am', support_whatsapp_enabled: true });
  await T.saveGeneral(db, admin(db), { ...base, vat_percentage: '15.00' }, s);
  assert.equal(sent.length, 1, 'nothing changed, nothing sent');
  await T.saveGeneral(db, admin(db), { ...base, vat_percentage: 16, confirm_vat: true }, s);
  assert.deepEqual(sent[1], { vat_percentage: 16 });
  await assert.rejects(T.saveGeneral(db, admin(db), { ...base, vat_percentage: '15.125', confirm_vat: true }, s), (e) => e.status === 400);
  await T.saveGeneral(db, admin(db), { ...base, vat_percentage: '8.2', confirm_vat: true }, s); // 8.2 * 100 is not exact in floating point
  assert.deepEqual(sent[2], { vat_percentage: 8.2 });
  assert.deepEqual(db.prepare("SELECT action FROM audit_log WHERE entity='sma'").all().map((r) => r.action), ['sma.settings', 'sma.settings', 'sma.settings']);
});
