'use strict';
// Spicy Meal App: how the app sends messages, in the ERP (feature 10). The WhatsApp connection (Meta Cloud API) that
// sends customers their sign-in codes, and the email server (SMTP) the app sends its emails through, each with a test
// send. SMS is left out on purpose (Mohammed, 24 Dec): nothing in the app sends SMS.
// Secrets (tokens, the SMTP password) are write-only: the ERP shows only whether each is set. Every change runs as the
// app's ERP account through the app's own upsert_integration_settings; the test sends go through the app's
// whatsapp-test-config and email-test-config functions.

const S = require('./services');
const A = require('./smaadmin');
const SC = require('./smaclient');
const { SmaError } = SC;

const str = (max, re, msg) => (v) => {
  const t = String(v ?? '').trim();
  if (!t) return '';
  if (t.length > max || (re && !re.test(t))) throw new SmaError(400, msg);
  return t;
};
const bool = (v) => v === true || v === 'true' || v === 'on' || v === '1' || v === 1;
const EMAIL = /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/;

const KINDS = {
  whatsapp: {
    provider: 'meta_cloud', label: 'WhatsApp',
    pub: {
      graph_api_version: str(10, /^v\d{1,3}\.\d$/, 'Enter the Graph API version like v21.0'),
      phone_number_id: str(30, /^\d+$/, 'The phone number ID is digits only'),
      business_account_id: str(30, /^\d+$/, 'The business account ID is digits only'),
      otp_template_name_en: str(100, /^[a-z0-9_]+$/, 'Template names use small letters, digits and _ only'),
      otp_template_language_en: str(10, /^[a-z]{2}(_[A-Z]{2})?$/, 'Enter the template language like en or en_US'),
      otp_template_name_ar: str(100, /^[a-z0-9_]+$/, 'Template names use small letters, digits and _ only'),
      otp_template_language_ar: str(10, /^[a-z]{2}(_[A-Z]{2})?$/, 'Enter the template language like ar'),
      otp_template_has_copy_button: bool,
      whatsapp_login_enabled: bool,
      otp_default_language: (v) => (v === 'ar' ? 'ar' : 'en'),
    },
    secrets: ['access_token', 'app_secret', 'webhook_verify_token', 'send_sms_hook_secret'],
    needs: ['phone_number_id', 'graph_api_version', 'otp_template_name_en', 'otp_template_language_en'],
    needsSecret: ['access_token'],
    fn: 'whatsapp-test-config',
  },
  email: {
    provider: 'smtp', label: 'Email',
    pub: {
      host: str(200, /^[A-Za-z0-9.-]+$/, 'Enter the mail server name like smtp.example.com'),
      port: (v) => { const t = String(v ?? '').trim(); if (!t) return ''; const n = Number(t); if (!Number.isInteger(n) || n < 1 || n > 65535) throw new SmaError(400, 'Enter a port from 1 to 65535'); return String(n); },
      secure: bool,
      username: str(200, /^[^\s<>]+$/, 'The user name cannot have spaces'),
      from_email: str(200, EMAIL, 'Enter a valid sender email'),
      from_name: str(100, /^[^\r\n<>\u0000-\u001f]+$/, 'The sender name cannot have line breaks or < >'),
      reply_to: str(200, EMAIL, 'Enter a valid reply-to email'),
    },
    secrets: ['password'],
    needs: ['host', 'port', 'from_email'],
    needsSecret: [],
    fn: 'email-test-config',
  },
};

const kindOf = (k) => { const K = KINDS[k]; if (!K) throw new SmaError(404, 'Not found'); return K; };

async function readRow(c, k) {
  return (await c.select('integration_settings', { select: 'provider_name,enabled,public_config,secret_config,updated_at', provider_type: `eq.${k}` }))[0] || null;
}

/** Both connections, with which secrets are set (never their values) and the app's own readiness check. */
async function overview(s = A.fromEnv(), c = SC.fromEnv()) {
  const one = async (k) => {
    const K = KINDS[k];
    const [row, status] = await Promise.all([
      readRow(c, k),
      s.fn(K.fn, { action: 'status' }).then((v) => ({ ok: true, v }), (e) => ({ ok: false, error: e?.message || 'Could not read it' })),
    ]);
    const pub = (row && row.public_config) || {};
    const sec = (row && row.secret_config) || {};
    return {
      enabled: !!(row && row.enabled),
      config: Object.fromEntries(Object.keys(K.pub).map((f) => [f, pub[f] ?? ''])),
      secrets_set: Object.fromEntries(K.secrets.map((f) => [f, typeof sec[f] === 'string' && sec[f].length > 0])),
      updated_at: row ? row.updated_at : null,
      status: status.ok ? status.v : null, status_error: status.ok ? null : status.error,
    };
  };
  const [whatsapp, email] = await Promise.all([one('whatsapp'), one('email')]);
  return { whatsapp, email };
}

/** Saves one connection. Empty secret boxes keep what is set. Switching it (or WhatsApp sign-in) on or off must be confirmed. */
async function save(db, user, kind, body, s = A.fromEnv(), c = SC.fromEnv()) {
  const K = kindOf(kind);
  const b = body || {};
  const cfg = Object.fromEntries(Object.entries(K.pub).map(([f, check]) => [f, check(b[f])]));
  const secrets = {};
  for (const f of K.secrets) {
    const raw = String(b[f] ?? '');
    const v = f === 'password' ? raw : raw.trim(); // a password is saved exactly as typed
    if (!v) continue;
    if (v.length > 1000) throw new SmaError(400, 'That secret is too long');
    secrets[f] = v;
  }
  const enabled = bool(b.enabled);
  const now = await readRow(c, kind);
  if (b.updated_at !== undefined && (now ? now.updated_at : null) !== (b.updated_at || null)) {
    throw new SmaError(409, 'Someone changed these settings a moment ago. Open them again to see the new values.');
  }
  if (enabled) {
    if (K.needs.some((f) => !cfg[f]) || K.needsSecret.some((f) => !secrets[f] && !(now && now.secret_config && now.secret_config[f]))) {
      throw new SmaError(400, 'Fill in the required fields before switching it on');
    }
  }
  const wasOn = !!(now && now.enabled);
  const wasLogin = !!(now && now.public_config && now.public_config.whatsapp_login_enabled === true);
  const switched = enabled !== wasOn || (kind === 'whatsapp' && cfg.whatsapp_login_enabled !== wasLogin);
  if (switched && !bool(b.confirm_switch)) throw new SmaError(409, 'This takes effect in the app at once. Confirm it first.');
  const pub = { ...((now && now.public_config) || {}), ...cfg }; // the app replaces the whole public part: keep what we do not edit
  await s.rpc('upsert_integration_settings', { p_provider_type: kind, p_provider_name: K.provider, p_enabled: enabled,
    p_public_config: pub, p_secret_config: Object.keys(secrets).length ? secrets : null }); // the app adds keys to those already set
  S.audit(db, user, `sma.${kind}_settings`, 'sma', null, `App ${K.label.toLowerCase()} connection ${enabled ? 'on' : 'off'}`,
    { enabled, ...(kind === 'whatsapp' ? { sign_in: cfg.whatsapp_login_enabled } : {}), keys_changed: Object.keys(secrets) });
  return { ok: true };
}

/** Sends one test message through the app: a sign-in code to a phone, or an email. */
async function testSend(db, user, kind, body, s = A.fromEnv()) {
  const K = kindOf(kind);
  const b = body || {};
  let args;
  if (kind === 'whatsapp') {
    let p = String(b.phone ?? '').replace(/[\s()-]/g, '').replace(/^\+/, '').replace(/^00/, '');
    if (/^05\d{8}$/.test(p)) p = '966' + p.slice(1);
    if (!/^\d{8,15}$/.test(p)) throw new SmaError(400, 'Enter the phone number to send the test code to');
    args = { action: 'test_send', phone: '+' + p, language: b.language === 'ar' ? 'ar' : 'en' };
  } else {
    const to = String(b.to ?? '').trim().toLowerCase();
    if (!EMAIL.test(to) || to.length > 200) throw new SmaError(400, 'Enter the email address to send the test to');
    args = { action: 'test_send', to };
  }
  const r = await s.fn(K.fn, args);
  const ok = !!(r && r.ok);
  S.audit(db, user, `sma.${kind}_test`, 'sma', null, `App ${K.label.toLowerCase()} test ${ok ? 'sent' : 'failed'}`, { ok, to: args.phone || args.to });
  return { ok, message: String((r && (r.message || r.status)) || '').slice(0, 300) };
}

module.exports = { overview, save, testSend, KINDS };
