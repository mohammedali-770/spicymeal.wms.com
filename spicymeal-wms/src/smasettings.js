'use strict';
// Spicy Meal App: the app's general settings in the ERP (feature 15). How customers pay (card and cash on or off, the
// default, outage mode), the support contacts shown in the app, the order limits per customer, and VAT.
// Brand colours and the admin browser bell are left out on purpose (Mohammed, 24 Dec).
// Reads use the service key; every change runs as the app's ERP account, so the app's own checks apply:
//  - payment choices go through set_payment_settings (admin only);
//  - the rest is a direct update of the single app_settings row, which only an app admin may change.

const S = require('./services');
const A = require('./smaadmin');
const SC = require('./smaclient');
const { SmaError } = SC;

const PAY = 'online_payment_enabled,cash_payment_enabled,default_payment_method,payment_outage_mode_enabled';
const SUPPORT = ['support_phone', 'support_whatsapp', 'support_email', 'support_hours_en', 'support_hours_ar', 'support_desc_en', 'support_desc_ar',
  'support_phone_enabled', 'support_whatsapp_enabled', 'support_email_enabled'];
const OTHER = ['order_limit_open', 'order_limit_per_hour', 'vat_percentage'];
const SETTINGS = [PAY, ...SUPPORT, ...OTHER].join(',');

const yes = (v) => v === true || v === 'true' || v === 'on' || v === '1' || v === 1;
const one = (rows) => { if (!Array.isArray(rows) || !rows.length) throw new SmaError(404, 'Settings not found in the app'); return rows[0]; };

/** Card payment can be switched on only when the app's Moyasar connection is switched on, in live or test mode. */
function cardReady(row) {
  if (!row || row.enabled !== true) return false;
  if (String(row.provider_name || '').toLowerCase() !== 'moyasar') return false;
  const mode = String(row.public_config?.mode || '').toLowerCase();
  return mode === 'live' || mode === 'test';
}

async function overview(c = SC.fromEnv()) {
  const [settings, pay] = await Promise.all([
    c.select('app_settings', { select: SETTINGS, id: 'eq.true' }).then(one),
    c.select('integration_settings', { select: 'provider_name,enabled,public_config', provider_type: 'eq.payment' }).then((r) => r[0] || null),
  ]);
  return { settings, card_ready: cardReady(pay), card_mode: pay ? String(pay.public_config?.mode || '') || null : null };
}

function log(db, user, action, summary, details) {
  S.audit(db, user, action, 'sma', null, summary, details);
}

/** How customers pay. Switching card payment on needs a ready Moyasar connection; switching it off always works. */
async function savePayments(db, user, body, s = A.fromEnv(), c = SC.fromEnv()) {
  const b = body || {};
  const card = yes(b.online_payment_enabled), cash = yes(b.cash_payment_enabled), outage = yes(b.payment_outage_mode_enabled);
  const def = b.default_payment_method === 'online' || b.default_payment_method === 'cash' ? b.default_payment_method : null;
  if (!card && !cash) throw new SmaError(400, 'Keep at least one way to pay switched on');
  if (def === 'online' && !card) throw new SmaError(400, 'Card cannot be the default while card payment is off');
  if (def === 'cash' && !cash) throw new SmaError(400, 'Cash cannot be the default while cash payment is off');
  const now = await overview(c);
  if (card && !now.settings.online_payment_enabled && !now.card_ready) {
    throw new SmaError(409, 'Switch on the card payment connection (Moyasar) first, in live or test mode');
  }
  const row = await s.rpc('set_payment_settings', { p_online_enabled: card, p_cash_enabled: cash, p_default_method: def, p_outage_mode: outage });
  const before = Object.fromEntries(PAY.split(',').map((k) => [k, now.settings[k]]));
  const after = { online_payment_enabled: card, cash_payment_enabled: cash, default_payment_method: def, payment_outage_mode_enabled: outage };
  log(db, user, 'sma.payments', 'App payment choices changed', { before, after });
  return row ?? after;
}

const text = (v, max, what) => { // what: hours, description
  const t = String(v ?? '').trim();
  if (t.length > max) throw new SmaError(400, `The ${what} is too long (${max} characters at most)`);
  return t || null;
};
/** A Saudi mobile number in any common form, kept as +9665XXXXXXXX (the app builds its wa.me link from it). */
function saudiMobile(v) {
  let d = String(v ?? '').replace(/[\s()-]/g, '');
  if (!d) return null;
  d = d.replace(/^\+/, '').replace(/^00/, '');
  if (/^05\d{8}$/.test(d)) d = '966' + d.slice(1);
  else if (/^5\d{8}$/.test(d)) d = '966' + d;
  if (!/^9665\d{8}$/.test(d)) throw new SmaError(400, 'Enter a Saudi mobile number for WhatsApp (05XXXXXXXX)');
  return '+' + d;
}
function phone(v) {
  const t = String(v ?? '').replace(/[\s()-]/g, '');
  if (!t) return null;
  if (!/^\+?\d{7,15}$/.test(t)) throw new SmaError(400, 'Enter a valid support phone number');
  return t;
}
function email(v) {
  const t = String(v ?? '').trim().toLowerCase();
  if (!t) return null;
  if (t.length > 200 || !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(t)) throw new SmaError(400, 'Enter a valid support email');
  return t;
}
function whole(v, min, max, what) { // what: open orders, orders per hour
  const n = Number(v);
  if (!Number.isInteger(n) || n < min || n > max) throw new SmaError(400, `Enter ${what} as a whole number from ${min} to ${max}`);
  return n;
}

function generalFields(body) {
  const b = body || {};
  const out = {
    support_phone: phone(b.support_phone), support_whatsapp: saudiMobile(b.support_whatsapp), support_email: email(b.support_email),
    support_hours_en: text(b.support_hours_en, 120, 'hours'), support_hours_ar: text(b.support_hours_ar, 120, 'hours'),
    support_desc_en: text(b.support_desc_en, 300, 'description'), support_desc_ar: text(b.support_desc_ar, 300, 'description'),
    support_phone_enabled: yes(b.support_phone_enabled), support_whatsapp_enabled: yes(b.support_whatsapp_enabled), support_email_enabled: yes(b.support_email_enabled),
    order_limit_open: whole(b.order_limit_open, 1, 100, 'open orders'),
    order_limit_per_hour: whole(b.order_limit_per_hour, 1, 100, 'orders per hour'),
  };
  for (const k of ['phone', 'whatsapp', 'email']) {
    if (out[`support_${k}_enabled`] && !out[`support_${k}`]) throw new SmaError(400, `Enter the support ${k === 'whatsapp' ? 'WhatsApp number' : k} before showing it`);
  }
  const vatText = String(b.vat_percentage ?? '').trim(), vat = Number(vatText);
  // the typed text decides the decimals: in floating point 8.2 * 100 is 819.9999999999999
  if (!/^\d+(\.\d{1,2})?$/.test(vatText) || vat > 100) throw new SmaError(400, 'Enter VAT as a percentage from 0 to 100');
  out.vat_percentage = vat;
  return out;
}

/** Support contacts, order limits and VAT. Only what changed is sent, and a VAT change must be confirmed. */
async function saveGeneral(db, user, body, s = A.fromEnv()) {
  const patch = generalFields(body);
  const before = one(await s.rest('GET', 'app_settings', { query: { select: SETTINGS, id: 'eq.true' } }));
  const changed = Object.fromEntries(Object.entries(patch).filter(([k, v]) => String(v ?? '') !== String(before[k] ?? '')));
  if (!Object.keys(changed).length) return before;
  if ('vat_percentage' in changed && Number(changed.vat_percentage) === Number(before.vat_percentage)) delete changed.vat_percentage;
  if ('vat_percentage' in changed && !yes(body?.confirm_vat)) {
    throw new SmaError(409, 'Changing VAT changes the price of every new order in the app. Confirm it first.');
  }
  if (!Object.keys(changed).length) return before;
  const row = one(await s.rest('PATCH', 'app_settings', { query: { id: 'eq.true', select: SETTINGS }, body: changed }));
  log(db, user, 'sma.settings', `App settings changed: ${Object.keys(changed).join(', ')}`,
    { before: Object.fromEntries(Object.keys(changed).map((k) => [k, before[k] ?? null])), after: changed });
  return row;
}

module.exports = { overview, savePayments, saveGeneral, cardReady, saudiMobile };
