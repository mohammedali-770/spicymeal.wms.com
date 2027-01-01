'use strict';
// Authenticator codes (TOTP, RFC 6238) for the logins that reach settings, money and pay (ROLES below).
//
// Such a person signs in with their password AND the 6-digit code from an authenticator app (Google Authenticator,
// Microsoft Authenticator, ...). The first time, the ERP shows a QR code to scan; until the person has scanned it and
// typed one code back, their session can do nothing but finish that setup (see MFA_SETUP_ROUTES in
// server.js). Each code works once. An administrator (for an administrator: another one) can reset someone's authenticator (a lost phone).
//
// Break-glass: ADMIN_MFA=off in the server's environment turns the requirement off for everyone. Only for a lock-out;
// the tests also run with it off, except the tests of this feature.

const crypto = require('node:crypto');
const qrcode = require('./vendor/qrcode-generator');
const { AppError } = require('./services');

const ISSUER = 'SpicyMeal ERP';
const A32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const STEP = 30;

/** Is the authenticator required on this server? */
const required = (env = process.env) => env.ADMIN_MFA !== 'off';
/** Does this user's role need an authenticator? */
const ROLES = ['ADMIN', 'CFO', 'HR_MANAGER', 'ACCOUNTANT', 'GENERAL_MANAGER']; // the General Manager reads pay and the books too
// ...and people given a feature of one of those roles on the permissions tree (src/permtree.js), which the server marks
// as admin_level when it loads them (the name is older than the CFO, HR and accounts needing the code).
const appliesTo = (u) => ROLES.includes(u?.role) || !!u?.admin_level;

function toBase32(buf) {
  let bits = 0, value = 0, out = '';
  for (const b of buf) {
    value = (value << 8) | b; bits += 8;
    while (bits >= 5) { out += A32[(value >>> (bits - 5)) & 31]; bits -= 5; }
  }
  if (bits > 0) out += A32[(value << (5 - bits)) & 31];
  return out;
}
function fromBase32(text) {
  const s = String(text || '').toUpperCase().replace(/[\s=-]/g, '');
  let bits = 0, value = 0;
  const out = [];
  for (const ch of s) {
    const i = A32.indexOf(ch);
    if (i < 0) throw new Error('not base32');
    value = (value << 5) | i; bits += 5;
    if (bits >= 8) { out.push((value >>> (bits - 8)) & 255); bits -= 8; }
  }
  return Buffer.from(out);
}
const newSecret = () => toBase32(crypto.randomBytes(20));

function codeAt(secret, stepNo) {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(stepNo));
  const h = crypto.createHmac('sha1', fromBase32(secret)).update(counter).digest();
  const o = h[h.length - 1] & 15;
  const n = ((h[o] & 127) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3];
  return String(n % 1e6).padStart(6, '0');
}
const stepOf = (now) => Math.floor(now / 1000 / STEP);
/** The code for a moment (for tests and the ERP's own account in the app). */
const totp = (secret, now = Date.now()) => codeAt(secret, stepOf(now));

/**
 * Checks a typed code against the secret, allowing one step either side for a phone clock that is a little off.
 * Returns the step that matched (to be remembered so the same code cannot be used twice), or null.
 */
function check(secret, code, { now = Date.now(), lastStep = null } = {}) {
  const c = String(code || '').replace(/\s/g, '');
  if (!/^\d{6}$/.test(c) || !secret) return null;
  const s = stepOf(now);
  for (const st of [s, s - 1, s + 1]) {
    if (lastStep != null && st <= Number(lastStep)) continue;
    const want = codeAt(secret, st);
    if (want.length === c.length && crypto.timingSafeEqual(Buffer.from(want), Buffer.from(c))) return st;
  }
  return null;
}

function otpauth(secret, account) {
  const label = encodeURIComponent(`${ISSUER}:${account}`);
  return `otpauth://totp/${label}?secret=${secret}&issuer=${encodeURIComponent(ISSUER)}&algorithm=SHA1&digits=6&period=${STEP}`;
}
function qrSvg(text) {
  const q = qrcode(0, 'M');
  q.addData(text);
  q.make();
  return q.createSvgTag({ cellSize: 4, margin: 4, scalable: true });
}

const enabled = (u) => !!u?.totp_enabled_at;
/** Someone who needs an authenticator and has not set up the authenticator yet (their session can only do the setup). */
const needsSetup = (u, env = process.env) => required(env) && appliesTo(u) && !enabled(u);
/** At sign-in: the password was right; this user must also give a code. */
const needsCode = (u, env = process.env) => required(env) && appliesTo(u) && enabled(u);

/** Sign-in: checks the code and remembers its step. Throws 401 with need_code when it is missing or wrong. */
function verifySignIn(db, u, code, now = Date.now()) {
  if (!String(code || '').trim()) throw new AppError(401, 'Enter the 6-digit code from your authenticator app', { need_code: true });
  const st = check(u.totp_secret, code, { now, lastStep: u.totp_last_step });
  if (st == null) return false;
  // the same code sent twice at the same moment opens one session only
  return Number(db.prepare('UPDATE users SET totp_last_step=? WHERE id=? AND (totp_last_step IS NULL OR totp_last_step < ?)').run(st, u.id, st).changes) === 1;
}

/** Setup step 1: a new secret (kept as pending until confirmed) and its QR code. */
function startSetup(db, user) {
  if (!appliesTo(user)) throw new AppError(403, 'Your login does not use an authenticator');
  if (enabled(user)) throw new AppError(409, 'Your authenticator is already set up');
  const secret = newSecret();
  db.prepare('UPDATE users SET totp_pending=? WHERE id=?').run(secret, user.id);
  const uri = otpauth(secret, user.email);
  return { secret: secret.replace(/(.{4})/g, '$1 ').trim(), qr: `data:image/svg+xml;base64,${Buffer.from(qrSvg(uri)).toString('base64')}`, issuer: ISSUER };
}

/** Setup step 2: the first code from the app turns the authenticator on. */
function confirmSetup(db, user, code, now = Date.now()) {
  if (!appliesTo(user)) throw new AppError(403, 'Your login does not use an authenticator');
  const u = db.prepare('SELECT totp_pending, totp_enabled_at FROM users WHERE id=?').get(user.id);
  if (u.totp_enabled_at) throw new AppError(409, 'Your authenticator is already set up');
  if (!u.totp_pending) throw new AppError(400, 'Start the setup again: no QR code is waiting');
  const st = check(u.totp_pending, code, { now });
  if (st == null) throw new AppError(400, 'That code is not right. Check the time on your phone and type the newest code.');
  db.prepare('UPDATE users SET totp_secret=totp_pending, totp_pending=NULL, totp_enabled_at=?, totp_last_step=? WHERE id=?')
    .run(new Date(now).toISOString(), st, user.id);
  return { ok: true };
}

/** An administrator clears another person's authenticator (lost phone); they set it up again at the next sign-in. */
function reset(db, by, userId) {
  const id = Number(userId);
  const u = Number.isInteger(id) && db.prepare('SELECT id, name, role FROM users WHERE id=?').get(id);
  if (!u) throw new AppError(404, 'User not found');
  if (u.id === by.id) throw new AppError(400, 'Ask another administrator to reset your own authenticator');
  db.prepare('UPDATE users SET totp_secret=NULL, totp_pending=NULL, totp_enabled_at=NULL, totp_last_step=NULL WHERE id=?').run(u.id);
  db.prepare('DELETE FROM sessions WHERE user_id=?').run(u.id); // signed out everywhere
  return u;
}

module.exports = { ROLES, required, appliesTo, enabled, needsSetup, needsCode, verifySignIn, startSetup, confirmSetup, reset, check, totp, newSecret, toBase32, fromBase32, otpauth, ISSUER };
