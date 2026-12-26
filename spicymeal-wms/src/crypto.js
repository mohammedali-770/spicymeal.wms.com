'use strict';
const crypto = require('node:crypto');

function hashPassword(pw) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(pw, salt, 64);
  return `scrypt$${salt.toString('hex')}$${hash.toString('hex')}`;
}

function verifyPassword(pw, stored) {
  const [alg, saltHex, hashHex] = String(stored).split('$');
  if (alg !== 'scrypt' || !saltHex || !hashHex) return false;
  const expected = Buffer.from(hashHex, 'hex');
  const actual = crypto.scryptSync(String(pw), Buffer.from(saltHex, 'hex'), expected.length);
  return crypto.timingSafeEqual(expected, actual);
}

// Compared with when the username does not exist, so a sign-in takes the same time either way.
let nobody = null;
function verifyNobody(pw) {
  nobody ||= hashPassword(crypto.randomBytes(16).toString('hex'));
  verifyPassword(pw, nobody);
  return false;
}

/** Two short texts compared without the time telling how much of them is the same. */
function sameText(a, b) {
  const h = (x) => crypto.createHash('sha256').update(String(x ?? '')).digest();
  return crypto.timingSafeEqual(h(a), h(b));
}

const newToken = () => crypto.randomBytes(32).toString('hex');
// The sessions table keeps only this hash of each sign-in token; the browser's cookie keeps the token itself.
const hashToken = (token) => crypto.createHash('sha256').update(String(token)).digest('hex');

module.exports = { hashPassword, verifyPassword, verifyNobody, sameText, newToken, hashToken };
