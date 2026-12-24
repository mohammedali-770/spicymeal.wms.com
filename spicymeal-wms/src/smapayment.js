'use strict';
// Spicy Meal App: the card payment connection (Moyasar) in the ERP (feature 9). Mode (test or live), the publishable
// keys, the secret keys and webhook tokens, invoice expiry, on or off, and "Test the connection". The switch that lets
// customers pay by card is on the App Settings page (src/smasettings.js).
// Secret keys are write-only: the ERP never reads them back, it only shows whether each one is set. Every change runs as
// the app's ERP account through the app's own upsert_integration_settings (admin only); the connection test goes
// through the app's payment-test-config function. Nothing here takes a payment.

const S = require('./services');
const A = require('./smaadmin');
const SC = require('./smaclient');
const { SmaError } = SC;

const SECRETS = ['moyasar_test_secret_key', 'moyasar_live_secret_key', 'moyasar_test_webhook_secret_token', 'moyasar_live_webhook_secret_token'];
const SECRET_FORM = { moyasar_test_secret_key: /^sk_test_[A-Za-z0-9]{8,200}$/, moyasar_live_secret_key: /^sk_live_[A-Za-z0-9]{8,200}$/ };

const yes = (v) => v === true || v === 'true' || v === 'on' || v === '1' || v === 1;

async function readRow(c) {
  return (await c.select('integration_settings', { select: 'provider_name,enabled,public_config,secret_config,updated_at', provider_type: 'eq.payment' }))[0] || null;
}

/** The connection as the ERP shows it: settings, which secrets are set (never their values), and the app's own status. */
async function overview(s = A.fromEnv(), c = SC.fromEnv()) {
  const [row, settings, status] = await Promise.all([
    readRow(c),
    c.select('app_settings', { select: 'online_payment_enabled', id: 'eq.true' }).then((r) => r[0] || {}),
    s.fn('payment-test-config', { action: 'status' }).then((v) => ({ ok: true, v }), (e) => ({ ok: false, error: e?.message || 'Could not read it' })),
  ]);
  const pub = (row && row.public_config) || {};
  const sec = (row && row.secret_config) || {};
  return {
    provider: row ? row.provider_name : null,
    enabled: !!(row && row.enabled),
    mode: pub.mode === 'live' ? 'live' : 'test',
    currency: pub.currency || 'SAR',
    invoice_expiry_minutes: Number(pub.invoice_expiry_minutes) || 30,
    moyasar_test_publishable_key: pub.moyasar_test_publishable_key || '',
    moyasar_live_publishable_key: pub.moyasar_live_publishable_key || '',
    secrets_set: Object.fromEntries(SECRETS.map((k) => [k, typeof sec[k] === 'string' && sec[k].length > 0])),
    updated_at: row ? row.updated_at : null,
    card_payment_on: settings.online_payment_enabled === true,
    status: status.ok ? status.v : null, status_error: status.ok ? null : status.error,
  };
}

function log(db, user, action, summary, details) {
  S.audit(db, user, action, 'sma', null, summary, details);
}

/** Saves the connection. Empty secret boxes keep what is already set. Going live, or changing it while customers pay by card, must be confirmed. */
async function save(db, user, body, s = A.fromEnv(), c = SC.fromEnv()) {
  const b = body || {};
  const mode = b.mode === 'live' ? 'live' : b.mode === 'test' ? 'test' : null;
  if (!mode) throw new SmaError(400, 'Choose test or live');
  const expiry = Number(b.invoice_expiry_minutes);
  if (!Number.isInteger(expiry) || expiry < 5 || expiry > 60) throw new SmaError(400, 'Enter the payment page time limit from 5 to 60 minutes');
  const pk = (v, kind) => {
    const t = String(v ?? '').trim();
    if (t && !new RegExp(`^pk_${kind}_[A-Za-z0-9]{8,200}$`).test(t)) throw new SmaError(400, `The ${kind} publishable key must start with pk_${kind}_`);
    return t;
  };
  const testPk = pk(b.moyasar_test_publishable_key, 'test');
  const livePk = pk(b.moyasar_live_publishable_key, 'live');
  const secrets = {};
  for (const k of SECRETS) {
    const v = String(b[k] ?? '').trim();
    if (!v) continue;
    if (SECRET_FORM[k] && !SECRET_FORM[k].test(v)) throw new SmaError(400, `The ${k.includes('_live_') ? 'live' : 'test'} secret key must start with sk_${k.includes('_live_') ? 'live' : 'test'}_`);
    if (!SECRET_FORM[k] && (v.length < 8 || v.length > 500)) throw new SmaError(400, 'The webhook token must be 8 to 500 characters');
    secrets[k] = v;
  }
  const enabled = yes(b.enabled);
  const now = await readRow(c);
  if (b.updated_at !== undefined && (now ? now.updated_at : null) !== (b.updated_at || null)) {
    throw new SmaError(409, 'Someone changed these settings a moment ago. Open them again to see the new values.');
  }
  const has = (k) => !!secrets[k] || !!(now && now.secret_config && now.secret_config[k]);
  if (enabled) {
    const pkNow = mode === 'live' ? livePk : testPk;
    if (!pkNow || !has(`moyasar_${mode}_secret_key`)) throw new SmaError(400, `Enter the ${mode} publishable and secret keys before switching the connection on`);
    if (!has(`moyasar_${mode}_webhook_secret_token`)) throw new SmaError(400, `Enter the ${mode} webhook token before switching the connection on`);
  }
  const before = { enabled: !!(now && now.enabled), mode: now?.public_config?.mode === 'live' ? 'live' : 'test' };
  const cardOn = ((await c.select('app_settings', { select: 'online_payment_enabled', id: 'eq.true' }))[0] || {}).online_payment_enabled === true;
  if (mode === 'live' && before.mode !== 'live' && !yes(b.confirm_live)) throw new SmaError(409, 'Live mode takes real payments. Confirm it first.');
  if (cardOn && (before.enabled !== enabled || before.mode !== mode) && !yes(b.confirm_card_on)) {
    throw new SmaError(409, 'Customers are paying by card now. Confirm that you want to change the connection.');
  }
  const pub = { ...((now && now.public_config) || {}), mode, currency: 'SAR', invoice_expiry_minutes: String(expiry),
    moyasar_test_publishable_key: testPk, moyasar_live_publishable_key: livePk }; // the app replaces the whole public part: keep what we do not edit
  await s.rpc('upsert_integration_settings', { p_provider_type: 'payment', p_provider_name: 'moyasar', p_enabled: enabled,
    p_public_config: pub, p_secret_config: Object.keys(secrets).length ? secrets : null }); // the app adds keys to those already set
  log(db, user, 'sma.payment_connection', `App card payment connection ${enabled ? 'on' : 'off'} (${mode})`,
    { before, after: { enabled, mode }, invoice_expiry_minutes: expiry, keys_changed: Object.keys(secrets) });
  return { ok: true };
}

/** Asks the app to check the saved keys with Moyasar. No payment is made. */
async function testConnection(db, user, s = A.fromEnv()) {
  const r = await s.fn('payment-test-config', { action: 'test_connection' });
  const ok = !!(r && r.ok);
  log(db, user, 'sma.payment_test', ok ? 'App card payment connection test passed' : 'App card payment connection test failed', { ok });
  return { ok, message: String((r && r.message) || '').slice(0, 300) };
}

module.exports = { overview, save, testConnection, SECRETS };
