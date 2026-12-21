'use strict';
// Add a user. The password is temporary: the person must choose their own at first sign-in.
// Leave out --password to have one generated.
//   npm run add-user -- --name "Ali" --email ali --role WAREHOUSE_MANAGER
//   npm run add-user -- --name "Omar" --email omar --role WAREHOUSE_MANAGER --source factory
//   npm run add-user -- --name "Jish 2" --email jish2 --role BRANCH --branch Jish
// Forgotten password: npm run reset-password -- jish
const path = require('node:path');
const { openDb } = require('../src/db');
const { hashPassword } = require('../src/crypto');
const { tempPassword } = require('../src/accounts');

const args = {};
for (let i = 2; i < process.argv.length; i += 2) args[process.argv[i].replace(/^--/, '')] = process.argv[i + 1];
const { db } = openDb(process.env.DATABASE_URL || process.env.DB_FILE || path.join(__dirname, '..', 'data', 'wms.db'));

if (!args.email) { console.error('Required: --email (the username)'); process.exit(1); }
if (db.prepare('SELECT id FROM users WHERE email=?').get(args.email)) {
  console.error('That username already exists. To give it a new password: npm run reset-password -- ' + args.email);
  process.exit(1);
}
if (!['BRANCH', 'WAREHOUSE_MANAGER', 'ACCOUNTANT', 'CFO', 'MAINT_SUPERVISOR', 'TECHNICIAN', 'HR_MANAGER'].includes(args.role) || !args.name) {
  console.error('Required for new users: --name and --role (BRANCH | WAREHOUSE_MANAGER | ACCOUNTANT | CFO | MAINT_SUPERVISOR | TECHNICIAN | HR_MANAGER)');
  process.exit(1);
}
let branchId = null;
if (args.role === 'BRANCH') {
  const b = db.prepare('SELECT id FROM branches WHERE branch_name=? OR branch_code=?').get(args.branch, args.branch);
  if (!b) { console.error('BRANCH users need --branch <name or code>'); process.exit(1); }
  branchId = b.id;
}
// Managers: --source warehouse (default) or --source factory
const whId = args.role === 'WAREHOUSE_MANAGER' ? (String(args.source || 'warehouse').toLowerCase().startsWith('f') ? 2 : 1) : null;
const password = args.password || tempPassword();
db.prepare('INSERT INTO users (name, email, password_hash, role, branch_id, warehouse_id, must_change_password) VALUES (?,?,?,?,?,?,1)')
  .run(args.name, args.email, hashPassword(password), args.role, branchId, whId);
console.log(`User created. Username: ${args.email}   Temporary password: ${password}`);
console.log('They will be asked to choose their own password at first sign-in.');
