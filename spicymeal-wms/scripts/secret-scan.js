'use strict';
// Fails when a file in the repository holds something that looks like a real credential: a private key, a cloud or
// GitHub token, a Supabase or Stripe secret, a signed token, or a database address with a password in it.
// Run from anywhere inside the repository:  npm run secret-scan
// A line that must stay as it is (an example in a guide) can end with the comment  secret-scan: ignore
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const RULES = [
  ['private key', /-----BEGIN (?:RSA |EC |DSA |OPENSSH |PGP |ENCRYPTED )?PRIVATE KEY( BLOCK)?-----/],
  ['AWS access key', /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/],
  ['GitHub token', /\b(?:gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{40,})\b/],
  ['Slack token', /\bxox[abprs]-[A-Za-z0-9-]{10,}\b/],
  ['Stripe secret key', /\b(?:sk|rk)_live_[A-Za-z0-9]{16,}\b/],
  ['Anthropic or OpenAI key', /\bsk-(?:ant-)?[A-Za-z0-9_-]{32,}\b/],
  ['Supabase secret key', /\bsb_secret_[A-Za-z0-9_-]{20,}\b/],
  ['signed token (JWT)', /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{20,}\b/],
  ['database address with a password', /\bpostgres(?:ql)?:\/\/[^:@\s/'"`]+:([^@\s'"`]+)@/],
];
// placeholders that are clearly not a real password
const PLACEHOLDER = /^(?:\[?[A-Z_-]*PASSWORD[A-Z_-]*\]?|\*+|\.{3}|<[^>]*>|\$\{?[A-Za-z_][\w]*\}?|password|secret|x+)$/i;

function scan(root) {
  const files = execFileSync('git', ['ls-files', '-z'], { cwd: root }).toString().split('\0').filter(Boolean);
  const found = [];
  for (const f of files) {
    const full = path.join(root, f);
    let buf;
    try { if (!fs.statSync(full).isFile()) continue; buf = fs.readFileSync(full); } catch { continue; }
    if (buf.length > 5e6 || buf.includes(0)) continue; // large or binary
    buf.toString('utf8').split('\n').forEach((line, i) => {
      if (line.includes('secret-scan: ignore')) return;
      for (const [name, re] of RULES) {
        const m = line.match(re);
        if (!m) continue;
        if (name.startsWith('database') && PLACEHOLDER.test(m[1])) continue;
        found.push(`${f}:${i + 1}: looks like a ${name}`);
      }
    });
  }
  return found;
}

if (require.main === module) {
  const root = execFileSync('git', ['rev-parse', '--show-toplevel']).toString().trim();
  const found = scan(root);
  if (found.length) {
    console.error(`Possible secrets found (${found.length}). Remove them, rotate them, and keep them in environment settings instead:`);
    for (const x of found) console.error('  ' + x);
    process.exit(1);
  }
  console.log('No secrets found.');
}
module.exports = { scan, RULES, PLACEHOLDER };
