'use strict';
// How the connection to Postgres is encrypted, and whether the server's certificate is checked.
// Supabase signs its database certificates with its own authority (pg/supabase-root-2021.crt, the file Supabase
// publishes for this, valid to April 2031), so the certificate can be checked against that file.
//
// DATABASE_SSL=verify     only a server with a valid certificate is accepted
// DATABASE_SSL=no-verify  encrypted, the certificate is not checked
// not set                 the certificate is checked; if that check fails the server connects as before and says so in
//                         the log, so a certificate change at the host cannot stop the system. Once the log stays
//                         clean, set DATABASE_SSL=verify.
const fs = require('node:fs');
const path = require('node:path');

const CA_FILE = path.join(__dirname, '..', 'pg', 'supabase-root-2021.crt');

/** 'off' | 'verify' | 'no-verify' | 'prefer' */
function modeFor(url, env = process.env) {
  if (/sslmode=disable/.test(url) || /@(localhost|127\.0\.0\.1)[:/]/.test(url) || /host=\/|@\/|%2F/.test(url)) return 'off';
  const m = String(env.DATABASE_SSL || '').trim().toLowerCase();
  return m === 'verify' || m === 'no-verify' ? m : 'prefer';
}

/** The authorities to trust: DATABASE_CA (PEM text) when set, else Supabase's own and the ones every computer knows. */
function authorities(env = process.env) {
  if (env.DATABASE_CA) return [String(env.DATABASE_CA).replace(/\\n/g, '\n')];
  return [...require('node:tls').rootCertificates, fs.readFileSync(CA_FILE, 'utf8')];
}

/** The ways to try, in order. */
function attempts(url, env = process.env) {
  const mode = modeFor(url, env);
  if (mode === 'off') return [false];
  if (mode === 'no-verify') return [{ rejectUnauthorized: false }];
  const strict = { rejectUnauthorized: true, ca: authorities(env) };
  return mode === 'verify' ? [strict] : [strict, { rejectUnauthorized: false }];
}

const CERT_CODES = new Set(['UNABLE_TO_VERIFY_LEAF_SIGNATURE', 'UNABLE_TO_GET_ISSUER_CERT', 'UNABLE_TO_GET_ISSUER_CERT_LOCALLY', 'SELF_SIGNED_CERT_IN_CHAIN',
  'DEPTH_ZERO_SELF_SIGNED_CERT', 'CERT_HAS_EXPIRED', 'CERT_NOT_YET_VALID', 'CERT_SIGNATURE_FAILURE', 'CERT_UNTRUSTED', 'CERT_REJECTED', 'INVALID_CA', 'INVALID_PURPOSE',
  'ERR_TLS_CERT_ALTNAME_INVALID']);
/** Only a failed certificate check may lead to the second way; a wrong password or a lost network never does. */
const isCertError = (e) => CERT_CODES.has(e && e.code);

/** Opens a connection with the first way that works. `open(ssl)` makes one attempt. */
async function connectWith(url, open, { env = process.env, warn = console.error } = {}) {
  const ways = attempts(url, env);
  for (let i = 0; ; i++) {
    try { return await open(ways[i]); } catch (e) {
      if (i + 1 >= ways.length || !isCertError(e)) throw e;
      warn(`The database server's certificate could not be checked (${e.code}). Connected without the check. See DATABASE_SSL in deploy/VERCEL-SUPABASE.md.`);
    }
  }
}

module.exports = { modeFor, attempts, isCertError, connectWith, CA_FILE };
