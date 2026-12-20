'use strict';
// Give one or more people a new temporary password (they choose their own at next sign-in).
//   npm run reset-password -- jish              one person
//   npm run reset-password -- jish awjam cfo    several
//   npm run reset-password -- --all             everyone
// The passwords are shown here and added to data/new-passwords.txt (never stored in Git).
const path = require('node:path');
const { openDb } = require('../src/db');
const { issueTempPasswords, writePasswordSheet } = require('../src/accounts');

const names = process.argv.slice(2);
if (!names.length) { console.error('Give the username(s), or --all'); process.exit(1); }
const dbFile = process.env.DATABASE_URL || process.env.DB_FILE || path.join(__dirname, '..', 'data', 'wms.db');
const { db } = openDb(dbFile);
const list = issueTempPasswords(db, names.includes('--all') ? ['*'] : names);
const missing = names.filter((n) => n !== '--all' && !list.some((x) => x.username === n));
if (missing.length) console.error(`Not found or inactive: ${missing.join(', ')}`);
if (!list.length) process.exit(1);
for (const x of list) console.log(`${x.username.padEnd(14)} ${x.password}   ${x.name}`);
console.log(`\nAlso saved in ${writePasswordSheet(dbFile.includes('://') ? path.join(__dirname, '..', 'data') : path.dirname(dbFile), list)}`);
