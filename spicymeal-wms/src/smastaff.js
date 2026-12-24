'use strict';
// Spicy Meal App: the app's staff accounts, managed from the ERP.
// Two kinds, as in the app's console:
//  - office roles (admin, accountant) are given to or taken from an EXISTING app account, with a reason, through the
//    app's admin_set_user_role. A new admin or accountant has no authority until another administrator confirms their
//    authenticator (admin_pin_staff_factor); the ERP account can be that other administrator.
//  - branch and call-centre accounts are created, given a new password, or deleted through the app's own
//    "staff-accounts" server function (the same one the console uses).
// Everything runs as the app's ERP account (src/smaadmin.js), so the app's checks apply; every change is in the ERP
// change log. Passwords are never logged or returned.

const S = require('./services');
const A = require('./smaadmin');
const SC = require('./smaclient');
const { SmaError } = SC;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const OFFICE_ROLES = ['customer', 'accountant', 'admin'];
const OPS_ROLES = ['branch_staff', 'call_center'];
const MIN_PASSWORD = 12; // the app's own minimum (staff-accounts/guards.ts)

const id = (v, what) => { if (!UUID.test(String(v || ''))) throw new SmaError(400, `Choose a valid ${what}`); return String(v).toLowerCase(); }; // what: account, branch
function log(db, user, action, summary, details) {
  S.audit(db, user, action, 'sma', null, summary, details);
}
const reason = (v) => {
  const s = String(v ?? '').trim();
  if (s.length < 3 || s.length > 500) throw new SmaError(400, 'Write a reason (3 to 500 characters)');
  return s;
};
const password = (v) => {
  const s = String(v ?? '');
  if (s.length < MIN_PASSWORD) throw new SmaError(400, `The password must be at least ${MIN_PASSWORD} characters`);
  if (s.length > 200) throw new SmaError(400, 'The password is too long');
  return s;
};
const erpEmail = (env = process.env) => String(env.SMA_ERP_EMAIL || '').trim().toLowerCase();
const isErp = (p, me) => !!me && [p.email, p.sign_in_email].some((e) => String(e || '').toLowerCase() === me);

/** Office staff (admins and accountants), branch and call-centre accounts, the branches, and the last role changes. */
async function overview(s = A.fromEnv(), c = SC.fromEnv(), env = process.env) {
  const me = erpEmail(env);
  const [office, ops, audit, branches] = await Promise.all([
    s.rpc('admin_list_staff', {}),
    s.fn('staff-accounts', { action: 'list' }),
    s.rpc('admin_list_role_change_audit', { p_limit: 50 }),
    c.select('branches', { select: 'id,name_en,name_ar', order: 'name_en.asc' }),
  ]);
  return {
    office: (office || []).map((p) => ({ id: p.id, full_name: p.full_name, email: p.email, sign_in_email: p.sign_in_email, phone_number: p.phone_number, role: p.role,
      mfa_confirmed: p.mfa_confirmed, verified_factors: p.verified_factors, erp: isErp(p, me) })),
    ops: (ops?.accounts || []).map((a) => ({ id: a.id, full_name: a.fullName, email: a.email, role: a.role, branch_id: a.branchId })),
    audit: audit || [],
    branches,
    min_password: MIN_PASSWORD,
  };
}

/** Finds existing app accounts by name, email or phone, to give them an office role. */
async function search(q, s = A.fromEnv(), env = process.env) {
  const query = String(q ?? '').trim();
  if (query.length < 2) throw new SmaError(400, 'Type at least 2 characters');
  if (query.length > 100) throw new SmaError(400, 'Too long (100 characters at most)');
  const me = erpEmail(env);
  const rows = await s.rpc('admin_search_role_candidates', { p_query: query, p_limit: 20 });
  return (rows || []).map((p) => ({ id: p.id, full_name: p.full_name, email: p.email, sign_in_email: p.sign_in_email, phone_number: p.phone_number, role: p.role, erp: isErp(p, me) }));
}

/** Gives an existing account the admin or accountant role, or takes it back (customer). */
async function setRole(db, user, userId, body, s = A.fromEnv(), env = process.env) {
  const uid = id(userId, 'account');
  const role = String(body.role || '');
  if (!OFFICE_ROLES.includes(role)) throw new SmaError(400, 'Choose admin, accountant or customer');
  const why = reason(body.reason);
  const me = erpEmail(env);
  if (me) {
    const found = await s.rpc('admin_list_staff', {});
    if ((found || []).some((p) => p.id === uid && isErp(p, me))) throw new SmaError(409, 'The ERP account\'s own role cannot be changed from the ERP');
  }
  const out = await s.rpc('admin_set_user_role', { p_user_id: uid, p_role: role, p_reason: why });
  log(db, user, 'sma.staff_role', `App account role set to ${role}`, { user_id: uid, role, reason: why, changed: out?.changed });
  return out ?? { ok: true };
}

/** Confirms a new admin's or accountant's authenticator, so their role starts to work (another administrator must). */
async function confirmAuthenticator(db, user, userId, body, s = A.fromEnv()) {
  const uid = id(userId, 'account');
  const why = reason(body.reason);
  const out = await s.rpc('admin_pin_staff_factor', { p_user_id: uid, p_reason: why });
  log(db, user, 'sma.staff_mfa_confirm', 'App staff authenticator confirmed', { user_id: uid, reason: why });
  return out ?? { ok: true };
}

/** Creates a branch or call-centre account. A branch account is tied to one branch. */
async function createOps(db, user, body, s = A.fromEnv()) {
  const email = String(body.email || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 200) throw new SmaError(400, 'Enter a valid email address');
  const role = String(body.role || '');
  if (!OPS_ROLES.includes(role)) throw new SmaError(400, 'Choose branch or call centre');
  const branchId = role === 'branch_staff' ? id(body.branch_id, 'branch') : '';
  const fullName = String(body.full_name || '').trim();
  if (fullName.length > 120) throw new SmaError(400, 'Too long (120 characters at most)');
  const pw = password(body.password);
  const out = await s.fn('staff-accounts', { action: 'create', email, password: pw, fullName, role, branchId, reason: 'Created from the ERP' });
  log(db, user, 'sma.staff_create', `App ${role === 'branch_staff' ? 'branch' : 'call-centre'} account created: ${email}`, { user_id: out?.id, email, role, branch_id: branchId || null });
  return { id: out?.id, email, role, branch_id: branchId || null };
}

async function resetPassword(db, user, userId, body, s = A.fromEnv()) {
  const uid = id(userId, 'account');
  const pw = password(body.password);
  await s.fn('staff-accounts', { action: 'reset_password', userId: uid, password: pw });
  log(db, user, 'sma.staff_password', 'App staff password changed', { user_id: uid });
  return { ok: true };
}

async function deleteOps(db, user, userId, s = A.fromEnv()) {
  const uid = id(userId, 'account');
  await s.fn('staff-accounts', { action: 'delete', userId: uid });
  log(db, user, 'sma.staff_delete', 'App staff account deleted', { user_id: uid });
  return { ok: true };
}

module.exports = { overview, search, setRole, confirmAuthenticator, createOps, resetPassword, deleteOps, MIN_PASSWORD, OFFICE_ROLES, OPS_ROLES };
