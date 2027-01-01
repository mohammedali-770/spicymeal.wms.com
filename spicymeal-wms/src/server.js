'use strict';
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { openDb } = require('./db');
const { verifyPassword, verifyNobody, hashPassword, newToken, hashToken } = require('./crypto');
const A = require('./accounts');
const { backupNow } = require('./backup');
const S = require('./services');
const HY = require('./history');
const F = require('./finance');
const PY = require('./payables');
const RC = require('./recurring');
const BK = require('./bank');
const CM = require('./cardmachines');
const BL = require('./banklinks');
const MOY = require('./moyasar');
const SA = require('./supplieraccounts');
const AL = require('./allocation');
const PR = require('./payreports');
const ST = require('./staff');
const SF = require('./stafffacts');
const SC = require('./schedules');
const SB = require('./schedbuild');
const N = require('./notify');
const IB = require('./inbox');
const ML = require('./mail');
const CA = require('./calendar');
const WA = require('./whatsapp');
const DB = require('./dashboard');
const M = require('./maintenance');
const MM = require('./maintmedia');
const PRM = require('./payremind');
const AS = require('./assets');
const AD = require('./admin');
const P = require('./purchasing');
const QT = require('./quotes');
const SPL = require('./supplierload');
const SUL = require('./setupload');
const BS = require('./branchstock');
const SQ = require('./stockrequests');
const FA = require('./factory');
const MRC = require('./menurecipes');
const PCK = require('./pricecheck');
const GL = require('./ledger');
const GR = require('./glreports');
const PC = require('./pettycash');
const AR = require('./receivables');
const DS = require('./directsales');
const CS = require('./companysales');
const FX = require('./fixedassets');
const VT = require('./vat');
const CO = require('./costing');
const FIX = require('./corrections');
const HRC = require('./hr');
const HT = require('./hrtime');
const SW = require('./shiftswap');
const HP = require('./hrpay');
const HRV = require('./hrreview');
const HB = require('./handbook');
const AW = require('./awards');
const HCU = require('./hrcustody');
const HPU = require('./hrpayload');
const SL = require('./sales');
const DP = require('./driverpay');
const DT = require('./drivertrack');
const DC = require('./dtcollect');
const LM = require('./lwmcp');
const LY = require('./lwsync');
const LD = require('./lwdays');
const LS = require('./lwstore');
const SIM = require('./simetrics');
const MENUPROFIT = require('./menuprofit');
const SIA = require('./sialerts');
const CC = require('./cashcollect');
const CRM = require('./crmcampaigns');
const CRMSEND = require('./crmsend');
const CRMAUTO = require('./crmauto');
const CRMV = require('./crmview');
const CRMK = require('./crmdata');
const CRMS = require('./crmsource');
const CRMCORE = require('./crmcore');
const IG = require('./instagram');
const CP = require('./complaints');
const RATE = require('./ratings');
const RPT = require('./repeats');
const PROB = require('./problems');
const MR = require('./mktresults');
const LK = require('./links');
const SOC = require('./social');
const IGP = require('./igpublish');
const SOCAI = require('./socialai');
const SOCK = require('./socialknow');
const SOCP = require('./socialpages');
const SOCB = require('./socialbranches');
const SOCNET = require('./socialnet');
const POS = require('./pos');
const PZ = require('./poszatca');
const EI = require('./einvoice');
const TX = require('./tilltax');
const PM = require('./posmenu');
const SMA = require('./sma');
const SMAC = require('./smaclient');
const SMAA = require('./smaadmin');
const SME = require('./smaedit');
const SMM = require('./smamenu');
const SMP = require('./smapos');
const SMK = require('./smamarketing');
const SMU = require('./smapush');
const SML = require('./smaloyalty');
const SMB = require('./smabranch');
const SMD = require('./smadesk');
const SMS = require('./smastaff');
const SMH = require('./smahealth');
const SMT = require('./smasettings');
const SMY = require('./smapayment');
const SMX = require('./smamessaging');
const SML2 = require('./smalegal');
const MFA = require('./mfa');
const AV = require('./appvis');
const POSR = require('./posreport');
const TW = require('./tillwatch');
const VA = require('./viewas');
const STAMP = require('./stamps');
const STAMPP = require('./stamppage');
const STAMPW = require('./stampwallet');
const AI = require('./ai');
const AIB = require('./aibrief');
const AIR = require('./aireceipt');
const AIM = require('./aimail');
const AIA = require('./aiassist');
const MS = require('./menuscreens');
const TV = require('./mstv');
const MSW = require('./mswatch');
const MSP = require('./msplan');
const MSU = require('./msurgent');
const MSL = require('./msplays');
const MSR = require('./msremote');
const MSA = require('./msapp');
const GOV = require('./gov');
const LOC = require('./locate');
const MI = require('./moneyin');
const PT = require('./permtree');
const ES = require('./esign');
const HV = require('./helpvideos');
const BI = require('./branchinvoices');
const CALLS = require('./calls');
const WEBC = require('./webcontact');

const PUBLIC = path.join(__dirname, '..', 'public');
const SESSION_HOURS = 12;
// Employees (self-service only: clocking in, leave, payslips) stay signed in on their own phone for 30 days,
// so clocking in is one tap. Every other login keeps the 12-hour session.
const EMPLOYEE_SESSION_HOURS = 30 * 24;
// A menu screen (a TV in a branch) signs in once and plays for a year; marketing gives it a new password to sign it out.
const SCREEN_SESSION_HOURS = 365 * 24;
const sessionHours = (u) => (u && u.role === 'EMPLOYEE' && !u.admin_level ? EMPLOYEE_SESSION_HOURS : u && u.role === 'SCREEN' ? SCREEN_SESSION_HOURS : SESSION_HOURS);
const MGR = 'WAREHOUSE_MANAGER', BR = 'BRANCH', ACC = 'ACCOUNTANT', DRV = 'DRIVER', CFO = 'CFO', SUP = 'MAINT_SUPERVISOR', TEC = 'TECHNICIAN', ADM = 'ADMIN', GM = 'GENERAL_MANAGER';

// ───── tiny router ─────
const routes = [];
function route(method, pattern, roles, handler, opts = {}) {
  const keys = [];
  const re = new RegExp('^' + pattern.replace(/:(\w+)/g, (_, k) => { keys.push(k); return '([^/]+)'; }) + '$');
  routes.push({ method, pattern, re, keys, roles, handler, maxBody: opts.maxBody || 1e6, raw: !!opts.raw, quiet: !!opts.quiet, cors: opts.cors || null });
}

// Until a temporary password is replaced, only these routes answer.
// A document sent from the browser (HR papers, leave papers) travels as base64 JSON; Vercel refuses request bodies over 4.5 MB before the
// code runs, so the website shrinks photos first and the limit here matches the message it shows (src/hr.js HR_FILE_MAX).
const HR_FILE_BODY = 4.4 * 1024 * 1024;
const FIRST_LOGIN_ROUTES = new Set(['GET /api/me', 'POST /api/me/password', 'PUT /api/me/lang', 'POST /api/logout']);
// Someone who needs an authenticator and has none yet: only these routes answer until it is set up (src/mfa.js).
const MFA_SETUP_ROUTES = new Set([...FIRST_LOGIN_ROUTES, 'POST /api/me/authenticator/start', 'POST /api/me/authenticator/confirm']);
// A menu screen login only plays: it reaches its own routes (those that name SCREEN) and these, nothing open to "everyone".
const SCREEN_ROUTES = new Set(['GET /api/me', 'PUT /api/me/lang', 'POST /api/logout']);
// The General Manager login only looks. It may read what the head office reads (anything open to everyone, the
// administrator, the CFO or the accountants), except the screens that hold keys and passwords, and it may change
// nothing but its own password, language and read marks. Every other request is refused here, whatever the screen shows.
const GM_WRITES = new Set(['POST /api/logout', 'POST /api/me/password', 'PUT /api/me/lang', 'POST /api/notifications/read', 'POST /api/me/authenticator/start', 'POST /api/me/authenticator/confirm']);
const GM_HIDDEN = new Set(['/api/admin/health', '/api/admin/users', '/api/admin/permissions', '/api/admin/settings', '/api/admin/lazywait', '/api/lazywait/settings', '/api/petty/settings', '/api/ai', '/api/mail/shared', '/api/teams', '/api/whatsapp',
  '/api/social/connections', '/api/costing/settings', '/api/hr/settings', '/api/hr/payroll/:id/bank-file', '/api/hr/payroll/bank-test', '/api/sma/settings', '/api/sma/payment', '/api/sma/messaging', '/api/sma/pos', '/api/sma/staff', '/api/sma/staff/search', '/api/hr/logins', '/api/hr/phones', '/api/calls/settings', '/api/report-mail']);
const GM_READS = [ADM, CFO, ACC];
const gmMay = (r) => (r.method === 'GET' ? !GM_HIDDEN.has(r.pattern) && (!r.roles.length || r.roles.some((x) => GM_READS.includes(x))) : GM_WRITES.has(`${r.method} ${r.pattern}`));
const GM_OWN = (pattern) => pattern === '/api/me' || pattern.startsWith('/api/me/') || pattern.startsWith('/api/mail/');
const GM_REFUSED = 'The General Manager login can only look; nothing can be changed from it';

// Public
// Behind a reverse proxy (TRUST_PROXY=1) the visitor's address is the last X-Forwarded-For entry: the one our proxy
// added. Earlier entries come from the visitor and can be made up.
const clientIp = (req) => (process.env.TRUST_PROXY === '1' && String(req.headers['x-forwarded-for'] || '').split(',').map((s) => s.trim()).filter(Boolean).pop()) || req.socket.remoteAddress;

// Failed sign-ins are counted twice:
// - per username + address (in memory): 10 failures lock that pair out for 15 minutes;
// - per username from any address (in the users table): 20 failures within 15 minutes lock the username for
//   15 minutes, even with the right password. A password reset by the administrator unlocks it.
// - per address from any username (in the database, so every server counts the same attempts): 30 failures within
//   15 minutes block that address for the rest of the window. Only a keyed hash of the address is kept.
const LOGIN_MAX = 10, USER_LOGIN_MAX = 20, IP_LOGIN_MAX = 30, LOGIN_WINDOW_MS = 15 * 60e3;
function ipHash(db, ip) {
  let salt = db.prepare("SELECT value FROM app_meta WHERE key='login.ip_salt'").get()?.value;
  if (!salt) {
    db.prepare("INSERT INTO app_meta (key, value) VALUES ('login.ip_salt', ?) ON CONFLICT(key) DO NOTHING").run(require('node:crypto').randomBytes(32).toString('hex'));
    salt = db.prepare("SELECT value FROM app_meta WHERE key='login.ip_salt'").get().value;
  }
  return require('node:crypto').createHmac('sha256', salt).update(String(ip || '')).digest('hex');
}
const minutesLeft = (until, t) => Math.max(1, Math.ceil((until - t) / 60e3));
// One more wrong password for this username; returns true when that locks it.
function countWrongPassword(db, u, t) {
  const fresh = !u.login_failed_since || t - Date.parse(u.login_failed_since) > LOGIN_WINDOW_MS;
  const n = fresh ? 1 : u.login_failures + 1;
  if (n >= USER_LOGIN_MAX) db.prepare('UPDATE users SET login_failures=0, login_failed_since=NULL, locked_until=? WHERE id=?').run(new Date(t + LOGIN_WINDOW_MS).toISOString(), u.id);
  else db.prepare('UPDATE users SET login_failures=?, login_failed_since=? WHERE id=?').run(n, fresh ? new Date(t).toISOString() : u.login_failed_since, u.id);
  return n >= USER_LOGIN_MAX;
}
// Checks the username and password and opens a session; returns the user and the session's token.
function signIn({ db, body, req, failedLogins }) {
  const email = String(body.email || '').trim();
  const key = `${clientIp(req)}|${email.toLowerCase()}`;
  const t = Date.now();
  for (const [k, v] of failedLogins) if (t - v.first > LOGIN_WINDOW_MS) failedLogins.delete(k);
  const f = failedLogins.get(key);
  const ipKey = ipHash(db, clientIp(req)), since = new Date(t - LOGIN_WINDOW_MS).toISOString();
  db.prepare('DELETE FROM login_ip_failures WHERE at < ?').run(since);
  const byIp = db.prepare('SELECT COUNT(*) n, MIN(at) first FROM login_ip_failures WHERE ip_hash=?').get(ipKey);
  if (byIp.n >= IP_LOGIN_MAX) throw new S.AppError(429, `Too many wrong attempts from this network. Try again in ${minutesLeft(Date.parse(byIp.first) + LOGIN_WINDOW_MS, t)} minutes.`);
  if (f && f.count >= LOGIN_MAX) throw new S.AppError(429, `Too many wrong attempts. Try again in ${minutesLeft(f.first + LOGIN_WINDOW_MS, t)} minutes.`);
  const u = db.prepare('SELECT * FROM users WHERE email=? AND active=1').get(email);
  if (u && u.role !== 'ADMIN') u.admin_level = PT.adminLevel(db, u.id); // a task on the tree that opens money, pay or settings needs the code too
  if (u?.locked_until && Date.parse(u.locked_until) > t) {
    throw new S.AppError(429, `Too many wrong passwords for this username. Try again in ${minutesLeft(Date.parse(u.locked_until), t)} minutes, or ask the administrator to reset your password.`);
  }
  const passwordOk = u ? verifyPassword(body.password || '', u.password_hash) : verifyNobody(body.password || '');
  // administrators, finance and HR also give the code from their authenticator (src/mfa.js); a wrong code counts like a wrong password
  const codeOk = !passwordOk || !MFA.needsCode(u) || MFA.verifySignIn(db, u, body.code, t);
  if (!passwordOk || !codeOk) {
    failedLogins.set(key, { first: f?.first ?? t, count: (f?.count ?? 0) + 1 });
    db.prepare('INSERT INTO login_ip_failures (ip_hash, at) VALUES (?,?)').run(ipKey, new Date(t).toISOString());
    if (u) countWrongPassword(db, u, t);
    if (!passwordOk) throw new S.AppError(401, 'Wrong username or password');
    throw new S.AppError(401, 'That code is not right. Type the newest code from your authenticator app.', { need_code: true });
  }
  failedLogins.delete(key);
  if (u.login_failures || u.locked_until) db.prepare('UPDATE users SET login_failures=0, login_failed_since=NULL, locked_until=NULL WHERE id=?').run(u.id);
  const token = newToken();
  const exp = new Date(Date.now() + sessionHours(u) * 3600e3).toISOString();
  db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(new Date().toISOString());
  db.prepare('INSERT INTO sessions (token, user_id, expires_at) VALUES (?,?,?)').run(hashToken(token), u.id, exp);
  return { u, token, exp };
}
route('POST', '/api/login', null, (ctx) => {
  const { u, token } = signIn(ctx);
  ctx.res.setHeader('Set-Cookie', `wms_session=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${sessionHours(u) * 3600}${process.env.COOKIE_SECURE === '1' ? '; Secure' : ''}`);
  return publicUser(ctx.db, u);
});
// The phone app signs in the same way, with the same rules and session length, but gets the token back
// to keep in the phone's secure storage and send as "Authorization: Bearer <token>". No cookie is set.
route('POST', '/api/app/login', null, (ctx) => {
  const { u, token, exp } = signIn(ctx);
  return { token, expires_at: exp, user: publicUser(ctx.db, u) };
});
// The phone app opens screens of the website inside itself. It asks for a one-time link (good for one minute),
// and opening that link starts a normal website session in the app's browser, so the person is not asked to
// sign in again. Only the hash of "link:" + code is kept, so a code never works as a session token itself.
const LINK_SECONDS = 60;
const SAFE_HASH = /^#\/[A-Za-z0-9\-_/?=&.%]*$/;
route('POST', '/api/app/web-link', [], ({ db, user }) => {
  const code = newToken();
  db.prepare('INSERT INTO sessions (token, user_id, expires_at) VALUES (?,?,?)').run(hashToken('link:' + code), user.id, new Date(Date.now() + LINK_SECONDS * 1e3).toISOString());
  return { path: `/api/app/open?code=${code}`, expires_in: LINK_SECONDS };
});
route('GET', '/api/app/open', null, ({ db, query, res }) => {
  const code = /^[0-9a-f]{64}$/.test(String(query.code || '')) ? query.code : null;
  const key = code && hashToken('link:' + code);
  const s = key && db.prepare(`SELECT u.id, u.role, s.expires_at FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token=? AND u.active=1`).get(key);
  if (key) db.prepare('DELETE FROM sessions WHERE token=?').run(key); // one use only, used or not
  const to = SAFE_HASH.test(String(query.to || '')) ? query.to : '#/panel';
  if (!s || Date.parse(s.expires_at) <= Date.now()) return { redirect: '/' }; // the sign-in page
  const token = newToken();
  db.prepare('INSERT INTO sessions (token, user_id, expires_at) VALUES (?,?,?)').run(hashToken(token), s.id, new Date(Date.now() + sessionHours(s) * 3600e3).toISOString());
  res.setHeader('Set-Cookie', `wms_session=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${sessionHours(s) * 3600}${process.env.COOKIE_SECURE === '1' ? '; Secure' : ''}`);
  return { redirect: '/' + to };
});
route('POST', '/api/logout', [], ({ db, token, res }) => {
  db.prepare('DELETE FROM sessions WHERE token=?').run(token);
  res.setHeader('Set-Cookie', 'wms_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0');
  return { ok: true };
});
route('GET', '/api/me', [], ({ db, user, viewed }) => ({ ...publicUser(db, user), ...(viewed ? viewedUser(db, user, viewed) : {}), today: S.today() }));
// The administrator opens the ERP as another login sees it, without being able to change anything (viewas.js)
route('POST', '/api/view-as', [ADM], ({ db, user, token, body }) => VA.start(db, user, token, body));
route('POST', '/api/view-as/stop', [ADM], ({ db, user, token, viewed }) => VA.stop(db, user, token, viewed));
// Setting up one's own authenticator: a QR code to scan, then the first code to confirm it.
// (the roles in mfa.js, and people with a task on the permissions tree that opens the same: checked in mfa.js)
route('POST', '/api/me/authenticator/start', [], ({ db, user }) => MFA.startSetup(db, user));
route('POST', '/api/me/authenticator/confirm', [], ({ db, user, body }) => {
  const out = MFA.confirmSetup(db, user, body.code);
  S.audit(db, user, 'user.authenticator_on', 'user', user.id, `${user.name} set up their authenticator`);
  return out;
});
// Each user's screen language (en / ar), kept in app_meta so the users table is unchanged.
route('PUT', '/api/me/lang', [], ({ db, user, body }) => {
  const lang = body.lang === 'ar' ? 'ar' : 'en';
  db.prepare('INSERT INTO app_meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run(`lang.user.${user.id}`, lang);
  return { lang };
});
route('POST', '/api/me/password', [], ({ db, user, body, token }) => {
  // wrong tries count with the wrong sign-ins of this username, so an open screen is not a way to guess the password
  const u = db.prepare('SELECT id, password_hash, login_failures, login_failed_since, locked_until FROM users WHERE id=?').get(user.id), t = Date.now();
  if (u.locked_until && Date.parse(u.locked_until) > t) throw new S.AppError(429, `Too many wrong attempts. Try again in ${minutesLeft(Date.parse(u.locked_until), t)} minutes.`);
  if (!verifyPassword(body.current_password || '', u.password_hash)) { countWrongPassword(db, u, t); throw new S.AppError(400, 'Current password is wrong'); }
  const pw = String(body.new_password || '');
  if (pw.length < A.MIN_PASSWORD) throw new S.AppError(400, `New password must be at least ${A.MIN_PASSWORD} characters`);
  if (pw === String(body.current_password)) throw new S.AppError(400, 'Choose a password different from the current one');
  const weak = A.weakPassword(pw, user.email);
  if (weak) throw new S.AppError(400, weak);
  db.prepare('UPDATE users SET password_hash=?, must_change_password=0, login_failures=0, login_failed_since=NULL WHERE id=?').run(hashPassword(pw), user.id);
  // sign out this user's other devices
  db.prepare('DELETE FROM sessions WHERE user_id=? AND token<>?').run(user.id, token);
  return { ok: true };
});

// Shared reference data
route('GET', '/api/sources', [BR, MGR, ACC, CFO, ADM], ({ db }) => S.listSources(db));
// the two names of every item, so the Arabic site can put the Arabic name first on each line (any signed-in role)
route('GET', '/api/items/names', [BR, MGR, ACC, CFO, ADM, DRV, SUP, TEC, 'CASH_COLLECTOR', 'MARKETING', 'GR_OFFICER', 'HR_MANAGER', 'EMPLOYEE', 'CALL_CENTER'], ({ db }) => S.itemNames(db));
route('GET', '/api/items', [BR, MGR, ACC, CFO], ({ db, user, query }) => (
  user.role === BR ? S.listItems(db, { warehouse_id: Number(query.source) || 1, orderableOnly: true })
    : user.role === MGR ? S.listItems(db, { warehouse_id: user.warehouse_id || 1 })
      : S.listItems(db)));
// an item's picture: the administrator for every item, a manager for the items of their own place
route('GET', '/api/items/:id/photo', [BR, MGR, ACC, CFO, ADM], ({ db, params }) => S.getItemPhoto(db, params.id));
route('PUT', '/api/items/:id/photo', [MGR, ADM], ({ db, user, params, body }) => S.setItemPhoto(db, user, params.id, body), { maxBody: 2.5e6 });
route('DELETE', '/api/items/:id/photo', [MGR, ADM], ({ db, user, params }) => S.removeItemPhoto(db, user, params.id));
route('GET', '/api/branches', [MGR, ACC, CFO], ({ db, query }) => S.listBranches(db, { withRoutes: query.routes === '1' }));
route('GET', '/api/orders', [BR, MGR, ACC, CFO], ({ db, user, query }) => S.listOrders(db, user, query));
route('GET', '/api/orders/:id', [BR, MGR, ACC, CFO], ({ db, user, params }) => S.getOrder(db, user, params.id));
// The history of one record (who created, changed or cancelled it): who may open the record may read it.
route('GET', '/api/history/:entity/:id', [], ({ db, user, params }) => {
  try { return HY.recordHistory(db, user, params.entity, params.id); } catch (e) {
    // a screen given by the permissions tree answers as that feature's role; the person's own records stay open to them
    if (!user.acting_from || e.status !== 403) throw e;
    return HY.recordHistory(db, { ...user, role: user.acting_from }, params.entity, params.id);
  }
});

// Branch
route('GET', '/api/branch/home', [BR], ({ db, user }) => S.branchHome(db, user));
route('GET', '/api/branch/order', [BR], ({ db, user, query }) => S.branchOrderForDate(db, user, branchDate(query.date), query.source));
route('PUT', '/api/branch/order', [BR], ({ db, user, body }) => S.saveBranchOrder(db, user, body.order_id ? { ...body, date: undefined } : { ...body, date: branchDate(body.date) }));
route('GET', '/api/branch/day-order', [BR], ({ db, user, query }) => S.branchDayOrder(db, user, branchDate(query.date)));
route('PUT', '/api/branch/day-order', [BR], ({ db, user, body }) => S.saveDayOrder(db, user, { ...body, date: branchDate(body.date) }));
route('GET', '/api/branch/day-order-dates', [BR], ({ db, user }) => S.dayOrderDates(db, user));
route('GET', '/api/branch/new-order', [BR], ({ db, user, query }) => S.newOrderInfo(db, user, query.source));
route('GET', '/api/branch/suggest', [BR], ({ db, user, query }) => AD.orderSuggestions(db, user, query));
route('GET', '/api/branch/cutoff', [BR], ({ db, query }) => ({ deadline: S.orderDeadline(db, S.reqDate(query.date)), closed: S.orderingClosed(db, query.date) }));

// Branches may order for today or up to 7 days ahead — never for a past date.
function branchDate(d) {
  const t = S.today();
  if (!d) return t;
  const max = new Date(t + 'T00:00:00Z'); max.setUTCDate(max.getUTCDate() + 7);
  if (typeof d !== 'string' || d < t || d > max.toISOString().slice(0, 10)) throw new S.AppError(400, 'Orders can be placed for today or up to 7 days ahead');
  return d;
}
route('POST', '/api/branch/orders/:id/cancel-late', [BR], ({ db, user, params }) => S.cancelLateOrder(db, user, params.id));
route('POST', '/api/branch/orders/:id/receive', [BR], ({ db, user, params, body }) => S.confirmReceiving(db, user, params.id, body));

// Administrator: users, branches, items and settings
route('GET', '/api/admin/home', [ADM], ({ db }) => AD.adminHome(db));
route('GET', '/api/admin/users', [ADM], ({ db }) => AD.listUsers(db));
route('POST', '/api/admin/users', [ADM], ({ db, user, body }) => AD.addUser(db, user, body));
route('PUT', '/api/admin/users/:id', [ADM], ({ db, user, params, body }) => AD.updateUser(db, user, params.id, body));
route('POST', '/api/admin/users/:id/reset-password', [ADM], ({ db, user, params, failedLogins }) => {
  const out = AD.resetUserPassword(db, user, params.id); // also unlocks the username (see /api/login)
  for (const k of failedLogins.keys()) if (k.endsWith(`|${out.username.toLowerCase()}`)) failedLogins.delete(k);
  return out;
});
route('POST', '/api/admin/users/:id/reset-authenticator', [ADM], ({ db, user, params }) => {
  const u = MFA.reset(db, user, params.id);
  S.audit(db, user, 'user.authenticator_reset', 'user', u.id, `Authenticator reset for ${u.name}`);
  return { ok: true };
});
route('GET', '/api/admin/branches', [ADM], ({ db }) => AD.listBranches(db));
route('POST', '/api/admin/branches', [ADM], ({ db, user, body }) => AD.addBranch(db, user, body));
route('PUT', '/api/admin/branches/:id', [ADM], ({ db, user, params, body }) => AD.updateBranch(db, user, params.id, body));
route('GET', '/api/admin/items', [ADM], ({ db }) => AD.listItems(db));
route('POST', '/api/admin/items', [ADM], ({ db, user, body }) => AD.addItem(db, user, body));
route('PUT', '/api/admin/items/:id', [ADM], ({ db, user, params, body }) => AD.updateItem(db, user, params.id, body));
// which applications the others see (what each person may do is still decided by their role)
route('PUT', '/api/admin/apps/:id', [ADM], ({ db, user, params, body }) => AV.setShown(db, user, params.id, body.shown));
// For an uptime monitor outside the system: no sign-in, only yes or no for each part (503 when something is wrong).
route('GET', '/api/health', null, ({ db, res }) => { const h = PROB.health(db); if (!h.ok) res.statusCode = 503; return h; });
route('GET', '/api/admin/health', [ADM], ({ db }) => PROB.view(db));
route('POST', '/api/problem', [], ({ db, body }) => PROB.fromScreen(db, body), { quiet: true, maxBody: 4e3 });
route('GET', '/api/admin/settings', [ADM], ({ db }) => AD.getSettings(db));
route('PUT', '/api/admin/settings', [ADM], ({ db, user, body }) => AD.setSettings(db, user, body));
// LazyWait: the administrator signs the WMS in to LazyWait once (read-only scope); the server renews the access itself (lwauth.js)
const LWA = require('./lwauth');
const publicBase = (req) => {
  if (process.env.PUBLIC_URL) return String(process.env.PUBLIC_URL).replace(/\/$/, '');
  const host = String(req.headers.host || '');
  if (!/^[a-z0-9.-]+(:\d+)?$/i.test(host)) throw S.bad('Open the system from its own address and try again');
  const fwd = process.env.TRUST_PROXY === '1' ? String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim() : '';
  return `${fwd === 'https' || req.socket.encrypted ? 'https' : 'http'}://${host}`;
};
route('GET', '/api/admin/lazywait', [ADM], ({ db }) => LWA.status(db));
route('POST', '/api/admin/lazywait/connect', [ADM], async ({ db, user, req }) => {
  const out = await LWA.start(db, user, { redirectUri: `${publicBase(req)}/api/lazywait/callback` })
    .catch((e) => { throw new S.AppError(502, `LazyWait sign-in could not start: ${e.message}`); });
  S.audit(db, user, 'LW_CONNECT', 'lw_oauth', null, 'LazyWait: sign-in started');
  return out;
});
route('POST', '/api/admin/lazywait/disconnect', [ADM], async ({ db, user }) => {
  await LWA.disconnect(db);
  S.audit(db, user, 'LW_DISCONNECT', 'lw_oauth', null, 'LazyWait: disconnected');
  return { ok: true };
});
// LazyWait sends the browser back here. The sign-in cookie is not sent on this cross-site return (SameSite=Strict), so the one-time
// state, kept hashed for ten minutes when the administrator pressed Connect, is what proves the request.
route('GET', '/api/lazywait/callback', null, async ({ db, query }) => {
  let r;
  try { r = await LWA.finish(db, query); } catch { r = { ok: false, reason: 'error' }; }
  if (r.ok) {
    const u = r.user_id ? db.prepare('SELECT * FROM users WHERE id=?').get(r.user_id) : null;
    S.audit(db, u, 'LW_CONNECTED', 'lw_oauth', null, `LazyWait: connected (scope ${r.scope})`);
  }
  return { redirect: `/#/settings?lw=${r.ok ? 'ok' : encodeURIComponent(r.reason)}` };
});

// Purchasing: managers order and receive, the administrator approves above the limit, accounts read
const PO_SEE = [MGR, ADM, ACC, CFO];
route('GET', '/api/po', PO_SEE, ({ db, user, query }) => P.listPOs(db, user, query));
route('GET', '/api/po/hints', [MGR], ({ db, user }) => P.hints(db, user));
route('GET', '/api/po/suggestions', [MGR], ({ db, user }) => P.reorderSuggestions(db, user));
route('POST', '/api/po', [MGR], ({ db, user, body }) => P.savePO(db, user, { ...body, po_id: undefined }));
route('GET', '/api/po/:id', PO_SEE, ({ db, user, params }) => P.getPO(db, user, params.id));
route('PUT', '/api/po/:id', [MGR], ({ db, user, params, body }) => P.savePO(db, user, { ...body, po_id: params.id }));
route('POST', '/api/po/:id/approve', [CFO, ADM], ({ db, user, params }) => P.approvePO(db, user, params.id));
route('POST', '/api/po/:id/reject', [CFO, ADM], ({ db, user, params, body }) => P.rejectPO(db, user, params.id, body));
route('POST', '/api/po/:id/sent', [MGR], ({ db, user, params }) => P.markSent(db, user, params.id));
route('POST', '/api/po/:id/close', [MGR], ({ db, user, params, body }) => P.closePO(db, user, params.id, body));
route('POST', '/api/po/:id/receive', [MGR], ({ db, user, params, body }) => P.receivePO(db, user, params.id, body));
// Quotation requests: who sells what, asking on WhatsApp (sent when the manager presses Send), answers and prices
route('GET', '/api/item-suppliers', [MGR, ADM], ({ db, user }) => QT.listItemSuppliers(db, user));
route('PUT', '/api/item-suppliers/:id', [MGR, ADM], ({ db, user, params, body }) => QT.setItemSuppliers(db, user, params.id, body));
route('POST', '/api/item-suppliers/import', [MGR, ADM], ({ db, user, body }) => QT.importItemSuppliers(db, user, body));
route('POST', '/api/item-suppliers/from-history', [MGR, ADM], ({ db, user }) => QT.linkFromHistory(db, user));
route('PUT', '/api/supplier-contacts/:id', [MGR, ADM], ({ db, user, params, body }) => QT.saveSupplierContact(db, user, params.id, body));
// Supplier score: worked out from purchase orders, deliveries, quotations and returns (src/supplierscore.js)
route('GET', '/api/supplier-scores', [MGR, ADM, ACC, CFO], ({ db, user }) => require('./supplierscore').listScores(db, user));
route('GET', '/api/supplier-scores/:id', [MGR, ADM, ACC, CFO], ({ db, user, params }) => require('./supplierscore').getScore(db, user, params.id));
route('GET', '/api/quotes', [MGR, ADM], ({ db, user, query }) => QT.listQuotes(db, user, query));
route('POST', '/api/quotes', [MGR], ({ db, user, body }) => QT.askSuppliers(db, user, body));
route('GET', '/api/quotes/files/:id', [MGR, ADM], ({ db, user, params }) => QT.getFile(db, user, params.id));
route('GET', '/api/quotes/:id', [MGR, ADM], ({ db, user, params }) => QT.getQuote(db, user, params.id));
route('POST', '/api/quotes/:id/sent', [MGR], ({ db, user, params }) => QT.markSent(db, user, params.id));
route('POST', '/api/quotes/:id/reply', [MGR], ({ db, user, params, body }) => QT.reply(db, user, params.id, body));
route('PUT', '/api/quotes/:id/prices', [MGR], ({ db, user, params, body }) => QT.savePrices(db, user, params.id, body));
route('POST', '/api/quotes/:id/close', [MGR], ({ db, user, params, body }) => QT.closeQuote(db, user, params.id, body));
route('GET', '/api/adjustments', [MGR, ADM, ACC, CFO], ({ db, user, query }) => P.listAdjustments(db, user, query));
route('POST', '/api/adjustments', [MGR], ({ db, user, body }) => P.addAdjustment(db, user, body));
route('GET', '/api/reports/losses', [MGR, ADM, ACC, CFO], ({ db, user, query }) => P.lossesReport(db, user, query));
route('GET', '/api/admin/purchasing', [ADM], ({ db }) => P.settings(db));
route('PUT', '/api/admin/purchasing', [ADM], ({ db, user, body }) => P.setSettings(db, user, body));

// Branch stock: counts, waste, transfers, usage, photos (a branch sees its own; managers, accounts, CFO and administrator see all)
const BSEE = [BR, MGR, ACC, CFO, ADM];
route('GET', '/api/branch-stock/counts', BSEE, ({ db, user, query }) => BS.listCounts(db, user, query));
route('GET', '/api/branch-stock/counts/:id', BSEE, ({ db, user, params }) => BS.getCount(db, user, params.id));
route('POST', '/api/branch-stock/counts', [BR], ({ db, user, body }) => BS.saveCount(db, user, body));
route('GET', '/api/branch-stock/waste', BSEE, ({ db, user, query }) => BS.listWaste(db, user, query));
route('POST', '/api/branch-stock/waste/:id/cancel', [BR, ACC, CFO], ({ db, user, params, body }) => FIX.cancelWaste(db, user, params.id, body));
route('POST', '/api/branch-stock/waste', [BR], ({ db, user, body }) => BS.addWaste(db, user, body));
route('GET', '/api/branch-stock/transfers', BSEE, ({ db, user, query }) => BS.listTransfers(db, user, query));
route('POST', '/api/branch-stock/transfers', [BR], ({ db, user, body }) => SQ.askToSend(db, user, body));   // waits for approval, then the branch sends it
route('GET', '/api/branch-stock/requests', BSEE, ({ db, user }) => SQ.listRequests(db, user));
route('POST', '/api/branch-stock/requests', [BR], ({ db, user, body }) => SQ.askForStock(db, user, body));
route('GET', '/api/branch-stock/requests/:id/options', [CFO, ADM], ({ db, user, params }) => SQ.requestOptions(db, user, params.id));
route('POST', '/api/branch-stock/requests/:id', [BR, CFO, ADM], ({ db, user, params, body }) => SQ.actOnRequest(db, user, params.id, body));
route('GET', '/api/branch-stock/most', [BR], ({ db, user }) => SQ.mostHere(db, user));
route('POST', '/api/branch-stock/transfers/:id', [BR], ({ db, user, params, body }) => BS.decideTransfer(db, user, params.id, body));
route('GET', '/api/branch-stock/usage', BSEE, ({ db, user, query }) => BS.usage(db, user, query));
route('GET', '/api/reports/branch-waste', [MGR, ACC, CFO, ADM], ({ db, user, query }) => BS.wasteReport(db, user, query));
route('GET', '/api/branch-list', BSEE, ({ db }) => S.listBranches(db));
route('GET', '/api/photos', BSEE, ({ db, user, query }) => BS.listPhotos(db, user, query));
route('POST', '/api/photos', [BR], ({ db, user, body }) => BS.addPhoto(db, user, body), { maxBody: 2.5e6 });
route('GET', '/api/photos/:id', BSEE, ({ db, user, params }) => BS.getPhoto(db, user, params.id));
// Supplier invoices photographed at the branches (src/branchinvoices.js): the branch uploads, accounts set the rules and import
// the supplier's statement, accounts and HR settle what does not agree. The order gate itself sits in S.saveDayOrder.
const BI_SEE = [...BI.SEE, GM];
route('GET', '/api/branch-invoices/today', [BR], ({ db, user, query }) => BI.branchToday(db, user, query));
route('POST', '/api/branch-invoices', [BR], ({ db, user, body }) => BI.addInvoice(db, user, body), { maxBody: 4.4e6 });
route('POST', '/api/branch-invoices/no-delivery', [BR], ({ db, user, body }) => BI.markNoDelivery(db, user, body));
route('GET', '/api/branch-invoices', [BR, ...BI_SEE], ({ db, user, query }) => BI.listInvoices(db, user, query));
route('GET', '/api/branch-invoices/board', BI_SEE, ({ db, user, query }) => BI.monthBoard(db, user, query));
route('GET', '/api/branch-invoices/lists', BI_SEE, ({ db, user }) => BI.lists(db, user));
route('GET', '/api/branch-invoices/rules', BI_SEE, ({ db, user }) => BI.listRules(db, user));
route('POST', '/api/branch-invoices/rules', BI.FIN, ({ db, user, body }) => BI.saveRule(db, user, body));
route('DELETE', '/api/branch-invoices/rules/:id', BI.FIN, ({ db, user, params }) => BI.removeRule(db, user, params.id));
route('GET', '/api/branch-invoices/alerts', BI_SEE, ({ db, user, query }) => BI.listAlerts(db, user, query));
route('POST', '/api/branch-invoices/alerts/:id/resolve', BI.WORK, ({ db, user, params, body }) => BI.resolveAlert(db, user, params.id, body));
route('GET', '/api/branch-invoices/statements', BI_SEE, ({ db, user, query }) => BI.listStatements(db, user, query));
route('POST', '/api/branch-invoices/statements', BI.FIN, ({ db, user, body }) => BI.importStatement(db, user, body), { maxBody: 2 * 1024 * 1024 });
route('GET', '/api/branch-invoices/statements/:id', BI_SEE, ({ db, user, params }) => BI.getStatement(db, user, params.id));
route('DELETE', '/api/branch-invoices/statements/:id', BI.FIN, ({ db, user, params }) => BI.removeStatement(db, user, params.id));
route('POST', '/api/branch-invoices/statement-lines/:id/resolve', BI.WORK, ({ db, user, params, body }) => BI.resolveLine(db, user, params.id, body));
route('GET', '/api/branch-invoices/:id', [BR, ...BI_SEE], ({ db, user, params }) => BI.getInvoice(db, user, params.id));
route('GET', '/api/branch-invoices/:id/photo', [BR, ...BI_SEE], ({ db, user, params }) => BI.photo(db, user, params.id));
route('PUT', '/api/branch-invoices/:id', BI.FIN, ({ db, user, params, body }) => BI.updateInvoice(db, user, params.id, body));
route('POST', '/api/branch-invoices/:id/cancel', [BR, ...BI.FIN], ({ db, user, params, body }) => BI.cancelInvoice(db, user, params.id, body));
route('GET', '/api/expiring', [MGR], ({ db, user, query }) => S.expiringStock(db, user, query));
route('GET', '/api/stock-counts/suggest', [MGR], ({ db, user, query }) => S.countSuggestions(db, user, query));

// Factory: recipes, batch check against the recipe, production plan, labels (role checks are inside factory.js)
const FAC_SEE = [MGR, ACC, CFO, ADM];
route('GET', '/api/factory/recipes', FAC_SEE, ({ db, user }) => FA.listRecipes(db, user));
route('PUT', '/api/factory/recipes/:id', [MGR], ({ db, user, params, body }) => FA.saveRecipe(db, user, params.id, body));
route('GET', '/api/factory/recipes/:id/versions', FAC_SEE, ({ db, user, params }) => FA.recipeVersions(db, user, params.id));
// Menu recipes: what one portion of each menu item takes from the stock items (the ERP's own; the menu items are the till's)
route('GET', '/api/menu-recipes', FAC_SEE, ({ db, user }) => MRC.list(db, user));
route('PUT', '/api/menu-recipes/:id', [ADM, CFO], ({ db, user, params, body }) => MRC.save(db, user, params.id, body));
route('GET', '/api/menu-recipes/:id/versions', FAC_SEE, ({ db, user, params, query }) => MRC.versions(db, user, params.id, query));
route('GET', '/api/factory/yield-check', FAC_SEE, ({ db, user, query }) => FA.yieldCheck(db, user, query));
route('GET', '/api/factory/batches/:id', FAC_SEE, ({ db, user, params }) => FA.getBatch(db, user, params.id));
route('GET', '/api/factory/plan', [MGR], ({ db, user, query }) => FA.productionPlan(db, user, query));

// Warehouse manager
route('GET', '/api/manager/home', [MGR], ({ db, user }) => S.managerHome(db, user));
route('POST', '/api/orders/:id/accept', [MGR], ({ db, user, params, body }) => S.acceptOrder(db, user, params.id, body));
route('POST', '/api/orders/:id/reject', [MGR], ({ db, user, params, body }) => S.rejectOrder(db, user, params.id, body));
route('POST', '/api/orders/:id/assign', [MGR], ({ db, user, params, body }) => S.assignOrder(db, user, params.id, body));
route('POST', '/api/dispatch', [MGR], ({ db, user, body }) => S.dispatch(db, user, body));
route('GET', '/api/sections', [MGR], ({ db }) => S.listSections(db));
route('PUT', '/api/sections/car', [MGR], ({ db, user, body }) => S.setSectionDriver(db, user, body));
route('POST', '/api/picking/assign', [MGR], ({ db, user, body }) => S.assignSections(db, user, body));
route('POST', '/api/picking/stop', [MGR], ({ db, user, body }) => S.setStopSequence(db, user, body));
route('GET', '/api/picking', [MGR], ({ db, user, query }) => S.picking(db, user, query.date || S.today()));
route('POST', '/api/picking/apply-defaults', [MGR], ({ db, user, body }) => S.applyDefaultRoutes(db, user, body.date || S.today()));
route('GET', '/api/drivers', [MGR, 'MAINT_SUPERVISOR'], ({ db }) => S.listDrivers(db));
route('POST', '/api/drivers', [MGR], ({ db, user, body }) => { whOnly(user); return S.addDriver(db, user, body); });
route('GET', '/api/drivers/:id/tasks', [MGR], ({ db, user, params }) => { whOnly(user); return S.listTasks(db, user, { driver_id: params.id }); });
route('PUT', '/api/branches/:id/route', [MGR], ({ db, user, params, body }) => S.setBranchRoute(db, user, params.id, body));
route('GET', '/api/suppliers', [MGR], ({ db }) => S.listSuppliers(db));
route('GET', '/api/supplier-receipts', [MGR], ({ db, user, query }) => S.listReceipts(db, user, query));
route('POST', '/api/supplier-receipts', [MGR], ({ db, user, body }) => P.receiveWithoutOrder(db, user, body));
route('GET', '/api/inventory', [MGR], ({ db, user }) => S.inventory(db, user));
route('PUT', '/api/items/:id/reorder', [MGR], ({ db, user, params, body }) => S.setReorderLevel(db, user, params.id, body));
route('GET', '/api/reorder-count', [MGR], ({ db, user }) => ({ count: S.managerHome(db, user).counts.to_reorder }));
route('PUT', '/api/items/:id/unit', [MGR], ({ db, user, params, body }) => S.setItemUnit(db, user, params.id, body));
route('GET', '/api/inventory/:id', [MGR], ({ db, user, params }) => S.itemLedger(db, user, params.id));
route('GET', '/api/stock-counts', [MGR], ({ db, user }) => S.listStockCounts(db, user));
route('GET', '/api/production', [MGR], ({ db, user }) => S.listProduction(db, user));
route('POST', '/api/production/:id/cancel', [MGR], ({ db, user, params, body }) => FIX.cancelProduction(db, user, params.id, body));
route('POST', '/api/production', [MGR], ({ db, user, body }) => S.recordProduction(db, user, body));
route('POST', '/api/stock-counts', [MGR], ({ db, user, body }) => S.confirmStockCount(db, user, body));

// Driver
route('GET', '/api/driver/route', [DRV], ({ db, user }) => S.driverRoute(db, user));
route('POST', '/api/driver/pickup', [DRV], ({ db, user, body }) => S.driverPickup(db, user, body));
route('POST', '/api/driver/orders/:id/delivered', [DRV], ({ db, user, params }) => S.driverDeliver(db, user, params.id));
route('POST', '/api/driver/stops/delivered', [DRV], ({ db, user, body }) => S.driverDeliver(db, user, null, body));
route('GET', '/api/driver/tasks', [DRV], ({ db, user }) => S.listTasks(db, user));
route('POST', '/api/driver/tasks/:id/done', [DRV], ({ db, user, params, body }) => S.completeTask(db, user, params.id, body));

// Driver tracking & tasks (warehouse manager)
const whOnly = (user) => { if ((user.warehouse_id || 1) !== 1) throw new S.AppError(403, 'Driver tracking is managed by the warehouse manager'); };
route('GET', '/api/drivers/stats', [MGR], ({ db, user, query }) => { whOnly(user); return S.driverStats(db, user, query); });
route('GET', '/api/drivers/:id/profile', [MGR], ({ db, user, params, query }) => { whOnly(user); return S.driverProfile(db, user, params.id, query); });
route('PUT', '/api/drivers/:id', [MGR], ({ db, user, params, body }) => { whOnly(user); return S.updateDriver(db, user, params.id, body); });
route('POST', '/api/tasks', [MGR], ({ db, user, body }) => S.createTask(db, user, body));
route('POST', '/api/tasks/:id/cancel', [MGR], ({ db, user, params }) => S.cancelTask(db, user, params.id));

// Accountant (manager can view too)
route('GET', '/api/reports/accepted', [ACC, MGR, CFO], ({ db, user, query }) => F.valueAcceptedReport(db, user, S.acceptedReport(db, user, query)));

// Accounts (accountant writes; CFO reads) — role checks are repeated inside finance.js
const FIN = [ACC, CFO];
route('GET', '/api/finance/home', FIN, ({ db, user }) => F.financeHome(db, user));
route('GET', '/api/finance/company', [...FIN, MGR], ({ db }) => F.getCompany(db));
route('PUT', '/api/finance/company', [ACC], ({ db, user, body }) => F.setCompany(db, user, body));
route('GET', '/api/finance/suppliers', FIN, ({ db, user }) => F.listSuppliersFull(db, user));
route('POST', '/api/finance/suppliers', [ACC], ({ db, user, body }) => F.saveSupplier(db, user, null, body));
route('PUT', '/api/finance/suppliers/:id', [ACC], ({ db, user, params, body }) => F.saveSupplier(db, user, params.id, body));
route('GET', '/api/finance/costs', FIN, ({ db, user, query }) => F.listItemCosts(db, user, query));
route('POST', '/api/finance/costs', [ACC], ({ db, user, body }) => F.setItemCosts(db, user, body));
route('GET', '/api/finance/costs/:id', FIN, ({ db, user, params }) => F.costHistory(db, user, params.id));
// costing taken over from the ERP project: average cost (a switch), transfer prices, recipe cost and food cost %
route('GET', '/api/costing/settings', [ACC, CFO, ADM], ({ db, user }) => CO.settings(db, user));
route('PUT', '/api/costing/settings', [ACC, CFO], ({ db, user, body }) => CO.setSettings(db, user, body));
route('GET', '/api/transfer-prices', [ACC, CFO, ADM], ({ db, user, query }) => CO.listTransferPrices(db, user, query));
route('POST', '/api/transfer-prices', [ACC, CFO], ({ db, user, body }) => CO.setTransferPrices(db, user, body));
route('GET', '/api/transfer-prices/:id', [ACC, CFO, ADM], ({ db, user, params }) => CO.transferPriceHistory(db, user, params.id));
route('GET', '/api/food-cost', [ACC, CFO, ADM], ({ db, user, query }) => CO.foodCost(db, user, query));
route('GET', '/api/finance/summary', FIN, ({ db, user, query }) => F.branchesSummary(db, user, query));
route('GET', '/api/finance/statement', FIN, ({ db, user, query }) => F.branchStatement(db, user, query));
route('GET', '/api/finance/stock-value', FIN, ({ db, user, query }) => F.stockValue(db, user, query));
route('GET', '/api/finance/invoices', FIN, ({ db, user, query }) => F.listSupplierInvoices(db, user, query));
route('GET', '/api/finance/invoices/:id', FIN, ({ db, user, params }) => F.getSupplierInvoice(db, user, params.id));
route('PUT', '/api/finance/invoices/:id', [ACC], ({ db, user, params, body }) => F.updateSupplierInvoice(db, user, params.id, body));
route('POST', '/api/finance/invoices/:id/correct', [ACC, CFO], ({ db, user, params, body }) => FIX.correctDelivery(db, user, params.id, body));
route('POST', '/api/finance/invoices/:id/cancel', [ACC, CFO], ({ db, user, params, body }) => FIX.cancelDelivery(db, user, params.id, body));
route('POST', '/api/finance/invoices/:id/check', [ACC], ({ db, user, params, body }) => F.setInvoiceMatched(db, user, params.id, body));
route('GET', '/api/finance/yield', FIN, ({ db, user, query }) => F.factoryYield(db, user, query));
route('GET', '/api/finance/periods', FIN, ({ db, user }) => F.listPeriods(db, user));
route('POST', '/api/finance/periods/lock', [ACC], ({ db, user, body }) => F.lockPeriod(db, user, body));
route('POST', '/api/finance/periods/reopen', [ACC], ({ db, user, body }) => F.askReopen(db, user, body));
route('POST', '/api/finance/periods/reopen/:id/withdraw', [ACC], ({ db, user, params }) => F.withdrawReopen(db, user, params.id));
route('POST', '/api/finance/periods/reopen/:id/decide', [CFO], ({ db, user, params, body }) => F.decideReopen(db, user, params.id, body));
route('GET', '/api/finance/audit', FIN, ({ db, user, query }) => F.listAudit(db, user, query));
route('GET', '/api/finance/payable', [ACC], ({ db, user, query }) => F.payableReceipts(db, user, query));
route('GET', '/api/finance/payable-opening', [ACC], ({ db, user, query }) => F.payableOpening(db, user, query));
route('POST', '/api/finance/suppliers-import', [ACC], ({ db, user, body }) => SPL.importSuppliers(db, user, body), { maxBody: 3 * 1024 * 1024 });
route('GET', '/api/finance/opening-invoices', FIN, ({ db, user }) => SPL.listOpening(db, user));
route('POST', '/api/finance/opening-invoices', [ACC], ({ db, user, body }) => SPL.saveOpening(db, user, null, body));
route('PUT', '/api/finance/opening-date', [ACC], ({ db, user, body }) => SPL.setOpeningDate(db, user, body));
route('POST', '/api/finance/opening-import', [ACC], ({ db, user, body }) => SPL.importOpening(db, user, body), { maxBody: 3 * 1024 * 1024 });
route('PUT', '/api/finance/opening-invoices/:id', [ACC], ({ db, user, params, body }) => SPL.saveOpening(db, user, params.id, body));
route('POST', '/api/finance/opening-invoices/:id/remove', [ACC], ({ db, user, params }) => SPL.removeOpening(db, user, params.id));
route('GET', '/api/finance/payable-jobs', [ACC], ({ db, user, query }) => F.payableJobs(db, user, query));
route('GET', '/api/finance/requests', [...FIN, ADM], ({ db, user, query }) => F.listPaymentRequests(db, user, query));
route('POST', '/api/finance/requests', [ACC], ({ db, user, body }) => F.createPaymentRequest(db, user, body));
route('GET', '/api/finance/requests/:id', [...FIN, ADM], ({ db, user, params }) => F.getPaymentRequest(db, user, params.id));
route('POST', '/api/finance/requests/:id/cancel', [ACC], ({ db, user, params }) => F.cancelRequest(db, user, params.id));
route('POST', '/api/finance/requests/:id/approve', [CFO], ({ db, user, params }) => F.approveRequest(db, user, params.id));
route('POST', '/api/finance/requests/:id/reject', [CFO, ADM], ({ db, user, params, body }) => F.rejectRequest(db, user, params.id, body));
route('POST', '/api/finance/requests/:id/owner-approve', [ADM], ({ db, user, params }) => F.ownerApprove(db, user, params.id));
route('GET', '/api/dashboard', [ADM, CFO], ({ db, user }) => DB.ownerDashboard(db, user));
route('GET', '/api/fix-first', [ADM, CFO], ({ db, user }) => require('./fixfirst').list(db, user));
route('GET', '/api/scorecard', [ADM, CFO, ACC], ({ db, user, query }) => DB.branchScorecard(db, user, query));
// Branch checklists: the office writes the lists and reads the results, the branch fills today's lists.
const CK = require('./checklists');
route('GET', '/api/checklists/templates', [ADM, CFO, ACC], ({ db, user }) => CK.listTemplates(db, user));
route('POST', '/api/checklists/templates', [ADM], ({ db, user, body }) => CK.saveTemplate(db, user, null, body));
route('PUT', '/api/checklists/templates/:id', [ADM], ({ db, user, params, body }) => CK.saveTemplate(db, user, params.id, body));
route('GET', '/api/checklists/results', [ADM, CFO, ACC], ({ db, user, query }) => CK.results(db, user, query));
route('GET', '/api/checklists/runs/:id', [BR, ADM, CFO, ACC], ({ db, user, params }) => CK.runDetail(db, user, params.id));
route('GET', '/api/checklists/today', [BR], ({ db, user }) => CK.today(db, user));
route('GET', '/api/checklists/today/:id', [BR], ({ db, user, params }) => CK.getRun(db, user, params.id));
route('POST', '/api/checklists/today/:id/answer', [BR], ({ db, user, params, body }) => CK.saveAnswer(db, user, params.id, body));
route('POST', '/api/checklists/today/:id/finish', [BR], ({ db, user, params }) => CK.finish(db, user, params.id));
route('POST', '/api/checklists/answers/:id/photos', [BR], ({ db, user, params, body }) => CK.addPhoto(db, user, params.id, body), { maxBody: 2.8e6 });
route('GET', '/api/checklists/photos/:id', [BR, ADM, CFO, ACC], ({ db, user, params }) => CK.getPhoto(db, user, params.id));
route('DELETE', '/api/checklists/photos/:id', [BR], ({ db, user, params }) => CK.removePhoto(db, user, params.id));
route('GET', '/api/scan', [BR, MGR, ACC, CFO, ADM, DRV], ({ db, user, query }) => DB.scanLookup(db, user, query));
route('GET', '/api/admin/payments', [ADM], ({ db }) => PY.paymentSettings(db));
route('PUT', '/api/admin/payments', [ADM], ({ db, user, body }) => PY.setPaymentSettings(db, user, body));
route('GET', '/api/finance/payable-more', [ACC], ({ db, user, query }) => require('./supplierowed').payableMore(db, user, query));
route('GET', '/api/finance/payables', FIN, ({ db, user }) => PY.payables(db, user));
route('GET', '/api/finance/budgets', FIN, ({ db, user, query }) => PY.budgetReport(db, user, query));
route('PUT', '/api/finance/budgets', [CFO], ({ db, user, body }) => PY.setBudgets(db, user, body));
route('POST', '/api/finance/statement-check', FIN, ({ db, user, body }) => PY.statementCheck(db, user, body));

// The books (general ledger): statements are worked out from the automatic entries each time they are opened.
// Role checks are repeated inside ledger.js, glreports.js, pettycash.js, receivables.js, fixedassets.js and vat.js.
const BOOKS = [ACC, CFO, ADM];
route('GET', '/api/gl/options', BOOKS, ({ db, user }) => GR.options(db, user));
route('GET', '/api/gl/dashboard', BOOKS, ({ db, user }) => GR.dashboard(db, user));
route('POST', '/api/gl/refresh', FIN, ({ db, user }) => { GL.internal.finOnly(user); GL.applyRules(db, user); return GL.sync(db, { force: true }); });
route('GET', '/api/gl/trial-balance', BOOKS, ({ db, user, query }) => GR.trialBalance(db, user, query));
route('GET', '/api/gl/profit-loss', BOOKS, ({ db, user, query }) => GR.profitLoss(db, user, query));
route('GET', '/api/gl/balance-sheet', BOOKS, ({ db, user, query }) => GR.balanceSheet(db, user, query));
route('GET', '/api/gl/cash-flow', BOOKS, ({ db, user, query }) => GR.cashFlow(db, user, query));
route('GET', '/api/gl/account', BOOKS, ({ db, user, query }) => GR.accountLedger(db, user, query));
route('GET', '/api/gl/journal', BOOKS, ({ db, user, query }) => GR.journal(db, user, query));
route('GET', '/api/gl/entries/:id', BOOKS, ({ db, user, params }) => GR.getEntry(db, user, params.id));
route('GET', '/api/gl/parties', BOOKS, ({ db, user, query }) => GR.partyBalances(db, user, query));
route('GET', '/api/gl/party', BOOKS, ({ db, user, query }) => GR.partyLedger(db, user, query));
route('GET', '/api/supplier-accounts', BOOKS, ({ db, user, query }) => SA.listSupplierAccounts(db, user, query));
route('GET', '/api/supplier-accounts/:id', BOOKS, ({ db, user, params, query }) => SA.getSupplierAccount(db, user, params.id, query));
route('GET', '/api/gl/branches', BOOKS, ({ db, user, query }) => GR.branchResults(db, user, query));
route('GET', '/api/gl/budgets', BOOKS, ({ db, user, query }) => GR.budgets(db, user, query));
route('PUT', '/api/gl/budgets', [CFO], ({ db, user, body }) => GR.setBudgets(db, user, body));
route('GET', '/api/gl/health', BOOKS, ({ db, user, query }) => GR.health(db, user, query));
route('GET', '/api/gl/export', BOOKS, ({ db, user, query }) => GR.exportLines(db, user, query));
route('GET', '/api/gl/accounts', BOOKS, ({ db, user, query }) => GL.listAccounts(db, user, query));
route('POST', '/api/gl/accounts', FIN, ({ db, user, body }) => GL.saveAccount(db, user, null, body));
route('PUT', '/api/gl/accounts/:id', FIN, ({ db, user, params, body }) => GL.saveAccount(db, user, params.id, body));
route('GET', '/api/gl/mappings', BOOKS, ({ db, user }) => GL.getMappings(db, user));
route('PUT', '/api/gl/mappings', FIN, ({ db, user, body }) => GL.setMapping(db, user, body));
route('GET', '/api/gl/journals', BOOKS, ({ db, user, query }) => GL.listJournals(db, user, query));
route('POST', '/api/gl/journals', FIN, ({ db, user, body }) => GL.createJournal(db, user, body));
route('GET', '/api/gl/journals/:id', BOOKS, ({ db, user, params }) => GL.getJournal(db, user, params.id));
route('POST', '/api/gl/journals/:id/decide', [CFO], ({ db, user, params, body }) => GL.decideJournal(db, user, params.id, { approve: !!body.approve, note: body.note }));
route('POST', '/api/gl/journals/:id/withdraw', [ACC], ({ db, user, params }) => GL.withdrawJournal(db, user, params.id));
route('POST', '/api/gl/journals/:id/reverse', [CFO], ({ db, user, params, body }) => GL.reverseJournal(db, user, params.id, body));
route('GET', '/api/gl/bank', BOOKS, ({ db, user, query }) => GL.unbookedLines(db, user, query));
route('POST', '/api/gl/bank/:id/book', FIN, ({ db, user, params, body }) => GL.bookLine(db, user, params.id, body));
route('POST', '/api/gl/bank/:id/unbook', FIN, ({ db, user, params }) => GL.unbookLine(db, user, params.id));
route('POST', '/api/gl/bank-rules', FIN, ({ db, user, body }) => GL.saveRule(db, user, null, body));
route('PUT', '/api/gl/bank-rules/:id', FIN, ({ db, user, params, body }) => GL.saveRule(db, user, params.id, body));
route('POST', '/api/gl/bank-rules/anb', FIN, ({ db, user }) => GL.addAnbRules(db, user));
// petty cash: head office boxes only; branches have no petty cash
route('GET', '/api/petty/boxes', BOOKS, ({ db, user }) => PC.listBoxes(db, user));
route('POST', '/api/petty/boxes', [ACC], ({ db, user, body }) => PC.saveBox(db, user, null, body));
route('PUT', '/api/petty/boxes/:id', [ACC], ({ db, user, params, body }) => PC.saveBox(db, user, params.id, body));
route('GET', '/api/petty/moves', BOOKS, ({ db, user, query }) => PC.listMoves(db, user, query));
route('POST', '/api/petty/moves', [ACC], ({ db, user, body }) => PC.addMove(db, user, body));
route('POST', '/api/petty/moves/:id/decide', [ACC, CFO], ({ db, user, params, body }) => PC.decideMove(db, user, params.id, { approve: !!body.approve, note: body.note }));
route('GET', '/api/petty/settings', BOOKS, ({ db, user }) => PC.getSettings(db, user));
route('PUT', '/api/petty/settings', [CFO], ({ db, user, body }) => PC.setSettings(db, user, body));
route('GET', '/api/petty/moves/:id/photos', [...BOOKS], ({ db, user, params }) => PC.listPhotos(db, user, params.id));
route('POST', '/api/petty/moves/:id/photos', [ACC], ({ db, user, params, body }) => PC.addPhoto(db, user, params.id, body), { maxBody: 2.5e6 });
route('GET', '/api/petty/photos/:id', [...BOOKS], ({ db, user, params }) => PC.getPhoto(db, user, params.id));
route('POST', '/api/petty/moves/:id/cancel', [ACC, CFO], ({ db, user, params, body }) => PC.cancelMove(db, user, params.id, body));
// staff purchases paid from their own pocket (head office), checked by accounts, settled and paid back by the CFO (src/expenseclaims.js)
const EC = require('./expenseclaims');
const EC_ALL = EC.HQ_ROLES, EC_SEE = [ACC, CFO, ADM];
route('GET', '/api/claims/options', EC_ALL, ({ db, user }) => EC.options(db, user));
route('GET', '/api/claims/mine', EC_ALL, ({ db, user }) => EC.myClaims(db, user));
route('POST', '/api/claims', EC_ALL, ({ db, user, body }) => EC.createClaim(db, user, body), { maxBody: 4.4e6 });
route('GET', '/api/claims/overview', EC_SEE, ({ db, user }) => EC.overview(db, user));
route('GET', '/api/claims/list', EC_SEE, ({ db, user, query }) => EC.listClaims(db, user, query));
route('GET', '/api/claims/settlements', EC_SEE, ({ db, user, query }) => EC.listSettlements(db, user, query));
route('POST', '/api/claims/settlements', [ACC], ({ db, user, body }) => EC.createSettlement(db, user, body));
route('GET', '/api/claims/settlements/:id', [...EC_SEE, ...EC_ALL], ({ db, user, params }) => EC.getSettlement(db, user, params.id));
route('POST', '/api/claims/settlements/:id/approve', [CFO, ADM], ({ db, user, params }) => EC.approveSettlement(db, user, params.id));
route('POST', '/api/claims/settlements/:id/reject', [CFO, ADM], ({ db, user, params, body }) => EC.rejectSettlement(db, user, params.id, body));
route('POST', '/api/claims/settlements/:id/cancel', [ACC], ({ db, user, params, body }) => EC.cancelSettlement(db, user, params.id, body));
route('POST', '/api/claims/settlements/:id/paid', [CFO], ({ db, user, params, body }) => EC.markPaid(db, user, params.id, body));
route('POST', '/api/claims/settlements/:id/match-bank', [ACC, CFO], ({ db, user, params, body }) => EC.matchBankLine(db, user, params.id, body));
route('POST', '/api/claims/settlements/:id/unmatch-bank', [ACC, CFO], ({ db, user, params, body }) => EC.undoBankMatch(db, user, params.id, body));
route('GET', '/api/claims/files/:id', [...EC_SEE, ...EC_ALL], ({ db, user, params }) => EC.getPhoto(db, user, params.id));
route('GET', '/api/claims/:id', [...EC_SEE, ...EC_ALL], ({ db, user, params }) => EC.getClaim(db, user, params.id));
route('PUT', '/api/claims/:id', [...EC_SEE, ...EC_ALL], ({ db, user, params, body }) => EC.updateClaim(db, user, params.id, body));
route('GET', '/api/claims/:id/files', [...EC_SEE, ...EC_ALL], ({ db, user, params }) => EC.listPhotos(db, user, params.id));
route('POST', '/api/claims/:id/files', [...EC_SEE, ...EC_ALL], ({ db, user, params, body }) => EC.addPhoto(db, user, params.id, body), { maxBody: 4.4e6 });
route('POST', '/api/claims/:id/accept', [ACC, CFO], ({ db, user, params, body }) => EC.acceptClaim(db, user, params.id, body));
route('POST', '/api/claims/:id/return', [ACC, CFO], ({ db, user, params, body }) => EC.returnClaim(db, user, params.id, body));
route('POST', '/api/claims/:id/cancel', [...EC_SEE, ...EC_ALL], ({ db, user, params, body }) => EC.cancelClaim(db, user, params.id, body));
// customers, their invoices and the money received (records only: the official e-invoice comes from the e-invoicing system)
route('GET', '/api/ar/customers', BOOKS, ({ db, user }) => AR.listCustomers(db, user));
route('POST', '/api/ar/customers', [ACC], ({ db, user, body }) => AR.saveCustomer(db, user, null, body));
route('PUT', '/api/ar/customers/:id', [ACC], ({ db, user, params, body }) => AR.saveCustomer(db, user, params.id, body));
route('GET', '/api/ar/customers/:id/statement', BOOKS, ({ db, user, params, query }) => AR.statement(db, user, params.id, query));
route('POST', '/api/ar/customers/:id/apply', [ACC], ({ db, user, params }) => AR.applyUnallocated(db, user, params.id));
route('GET', '/api/ar/invoices', BOOKS, ({ db, user, query }) => AR.listInvoices(db, user, query));
// an invoice or credit note goes to ZATCA as soon as it is saved (nothing until the ERP is linked); the minute job sends what is left
const toZatca = async (db) => { try { await EI.clearPending(db, { limit: 5, budget: 8000 }); } catch (e) { console.error('ZATCA clearance:', e.message); } };
const cleared = async (db, user, inv) => { await toZatca(db); return AR.getInvoice(db, user, inv.id); };
route('POST', '/api/ar/invoices', FIN, ({ db, user, body }) => cleared(db, user, AR.createInvoice(db, user, body)));
route('POST', '/api/ar/invoices/:id/zatca', [ACC], ({ db, user, params }) => { EI.sendAgain(db, user, params.id); return cleared(db, user, { id: params.id }); });
route('GET', '/api/ar/invoices/:id/zatca.xml', BOOKS, ({ db, params }) => EI.xmlFile(db, params.id));
route('GET', '/api/ar/invoices/:id', BOOKS, ({ db, user, params }) => AR.getInvoice(db, user, params.id));
route('POST', '/api/ar/invoices/:id/credit', [ACC], ({ db, user, params, body }) => cleared(db, user, AR.createCredit(db, user, params.id, body)));
route('POST', '/api/ar/invoices/:id/cancel', [CFO], ({ db, user, params, body }) => AR.cancelInvoice(db, user, params.id, body));
route('GET', '/api/ar/receipts', BOOKS, ({ db, user, query }) => AR.listReceipts(db, user, query));
route('POST', '/api/ar/receipts', [ACC], ({ db, user, body }) => AR.addReceipt(db, user, body));
route('POST', '/api/ar/receipts/:id/cancel', [CFO], ({ db, user, params, body }) => AR.cancelReceipt(db, user, params.id, body));
route('GET', '/api/ar/refunds', BOOKS, ({ db, user, query }) => AR.listRefunds(db, user, query));
route('POST', '/api/ar/refunds', [CFO], ({ db, user, body }) => AR.addRefund(db, user, body));
route('POST', '/api/ar/refunds/:id/cancel', [CFO], ({ db, user, params, body }) => AR.cancelRefund(db, user, params.id, body));
route('GET', '/api/ar/aging', BOOKS, ({ db, user, query }) => AR.aging(db, user, query));
// goods sold straight from the warehouse or factory: the manager records, the CFO sets and approves prices, accounts invoice
const SELLERS = [MGR, ACC, CFO, ADM];
route('GET', '/api/selling-prices', BOOKS, ({ db, user }) => DS.listPrices(db, user));
route('POST', '/api/selling-prices', [CFO], ({ db, user, body }) => DS.setPrices(db, user, body));
route('GET', '/api/selling-prices/:id', BOOKS, ({ db, user, params }) => DS.priceHistory(db, user, params.id));
route('GET', '/api/direct-sales', SELLERS, ({ db, user, query }) => DS.listSales(db, user, query));
route('POST', '/api/direct-sales', [MGR], ({ db, user, body }) => DS.createSale(db, user, body));
route('GET', '/api/direct-sales/options', [MGR], ({ db, user }) => DS.options(db, user));
route('GET', '/api/direct-sales/:id', SELLERS, ({ db, user, params }) => DS.getSale(db, user, params.id));
route('POST', '/api/direct-sales/:id/price', [CFO], ({ db, user, params, body }) => DS.decidePrice(db, user, params.id, { approve: !!body.approve, note: body.note }));
route('POST', '/api/direct-sales/:id/stop', [MGR, ACC], ({ db, user, params, body }) => DS.stopSale(db, user, params.id, body));
route('POST', '/api/direct-sales/:id/invoice', FIN, async ({ db, user, params, body }) => { const r = DS.invoiceSale(db, user, params.id, body); await toZatca(db); return r; });
// Company Sales: leads, quotes, and the order an accepted quote becomes
const B2B = [...CS.READERS], B2BW = [...CS.WRITERS];
route('GET', '/api/company-sales', B2B, ({ db, user, query }) => CS.list(db, user, query));
route('POST', '/api/company-sales', B2BW, ({ db, user, body }) => CS.create(db, user, body));
route('GET', '/api/company-sales/options', B2BW, ({ db, user }) => CS.options(db, user));
route('GET', '/api/company-sales/:id', B2B, ({ db, user, params }) => CS.get(db, user, params.id));
route('PUT', '/api/company-sales/:id', B2BW, ({ db, user, params, body }) => CS.update(db, user, params.id, body));
route('POST', '/api/company-sales/:id/notes', B2BW, ({ db, user, params, body }) => CS.addNote(db, user, params.id, body));
route('POST', '/api/company-sales/:id/lose', B2BW, ({ db, user, params, body }) => CS.lose(db, user, params.id, body));
route('POST', '/api/company-sales/:id/reopen', B2BW, ({ db, user, params, body }) => CS.reopen(db, user, params.id, body));
route('POST', '/api/company-sales/:id/customer', [ACC], ({ db, user, params, body }) => CS.setCustomer(db, user, params.id, body));
route('POST', '/api/company-sales/:id/quotes', B2BW, ({ db, user, params, body }) => CS.saveQuote(db, user, params.id, body));
route('POST', '/api/company-sales/:id/quotes/:qid/price', [CFO], ({ db, user, params, body }) => CS.decide(db, user, params.id, params.qid, body));
route('POST', '/api/company-sales/:id/quotes/:qid/sent', B2BW, ({ db, user, params, body }) => CS.sent(db, user, params.id, params.qid, body));
route('POST', '/api/company-sales/:id/quotes/:qid/accept', B2BW, ({ db, user, params }) => CS.accept(db, user, params.id, params.qid));
route('POST', '/api/company-sales/:id/quotes/:qid/unaccept', B2BW, ({ db, user, params, body }) => CS.unaccept(db, user, params.id, params.qid, body));
route('POST', '/api/company-sales/:id/quotes/:qid/invoice', [ACC], async ({ db, user, params, body }) => { const r = CS.invoice(db, user, params.id, params.qid, body); await toZatca(db); return r; });
route('POST', '/api/company-sales/:id/quotes/:qid/sale', [MGR], ({ db, user, params }) => CS.recordSale(db, user, params.id, params.qid));
// fixed assets and their monthly depreciation
route('GET', '/api/assets', BOOKS, ({ db, user, query }) => FX.listAssets(db, user, query));
route('POST', '/api/assets', [ACC], ({ db, user, body }) => FX.createAsset(db, user, body));
route('GET', '/api/assets/:id', BOOKS, ({ db, user, params }) => FX.getAsset(db, user, params.id));
route('PUT', '/api/assets/:id', [ACC], ({ db, user, params, body }) => FX.updateAsset(db, user, params.id, body));
route('POST', '/api/assets/:id/dispose', [ACC], ({ db, user, params, body }) => FX.disposeAsset(db, user, params.id, body));
route('POST', '/api/assets/:id/paid-elsewhere', [ACC], ({ db, user, params, body }) => require('./supplierowed').assetPaidElsewhere(db, user, params.id, body));
route('POST', '/api/assets/:id/cancel', [CFO], ({ db, user, params, body }) => FX.cancelAsset(db, user, params.id, body));
// VAT return worked out from the books (recorded here; it is filed with ZATCA outside the system)
route('GET', '/api/vat', BOOKS, ({ db, user, query }) => VT.vatReturn(db, user, query));
route('POST', '/api/vat/returns', [CFO], ({ db, user, body }) => VT.fileReturn(db, user, body));
route('POST', '/api/vat/returns/:id/pay', [CFO], ({ db, user, params, body }) => VT.payReturn(db, user, params.id, body));
route('POST', '/api/vat/returns/:id/cancel', [CFO], ({ db, user, params, body }) => VT.cancelReturn(db, user, params.id, body));
route('PUT', '/api/vat/period', [CFO], ({ db, user, body }) => VT.setPeriodKind(db, user, body));
// Till sales and till closings from LazyWait: the CFO and the administrator only (role checks are repeated inside sales.js)
const TILLS = [CFO, ADM];                 // keep the till sales: files, matching, keys
const TILLS_SEE = [CFO, ADM, ACC];        // read them (accountants too, Ahmed 27 Dec 2026)
route('GET', '/api/lazywait', TILLS_SEE, ({ db, user, query }) => SL.overview(db, user, query));
route('GET', '/api/lazywait/items', TILLS_SEE, ({ db, user, query }) => SL.items(db, user, query));
route('GET', '/api/lazywait/report', TILLS_SEE, ({ db, user, query }) => SL.report(db, user, query));
route('PUT', '/api/lazywait/groups', TILLS, ({ db, user, body }) => SL.saveGroups(db, user, body));
route('GET', '/api/lazywait/closings', [CFO, ADM, ACC], ({ db, user, query }) => SL.listClosings(db, user, query));
route('GET', '/api/lazywait/cashiers', [CFO, ADM, ACC], ({ db, user, query }) => SL.cashiers(db, user, query));
route('PUT', '/api/lazywait/closings/review', [CFO, ADM, ACC], ({ db, user, body }) => SL.reviewClosing(db, user, body));
// the bank's card machine settlements against the cashiers' closings
route('GET', '/api/card-machines', [CFO, ADM, ACC], ({ db, user, query }) => CM.compare(db, user, query));
route('POST', '/api/card-machines/import', [CFO, ADM, ACC], ({ db, user, body }) => CM.importReport(db, user, body), { maxBody: 4e6 });
route('GET', '/api/card-machines/list', [CFO, ADM, ACC], ({ db, user }) => CM.machineList(db, user));
route('PUT', '/api/card-machines/list', [CFO, ADM, ACC], ({ db, user, body }) => CM.saveMachines(db, user, body));
route('GET', '/api/card-machines/bank', [CFO, ADM, ACC], ({ db, user, query }) => BL.cardCheck(db, user, query));
route('PUT', '/api/card-machines/fee-invoice', FIN, ({ db, user, body }) => BL.saveFeeInvoice(db, user, body));
// the LazyWait app's online payments, paid out by Moyasar (roles are checked again in moyasar.js)
route('GET', '/api/app-payments', [CFO, ADM, ACC], ({ db, user }) => MOY.list(db, user));
route('GET', '/api/app-payments/orders', TILLS, ({ db, user, query }) => MOY.compare(db, user, query));
route('POST', '/api/app-payments/import', [CFO, ADM, ACC], ({ db, user, body }) => MOY.importFiles(db, user, body), { maxBody: 4.4e6 });
route('GET', '/api/app-payments/:id', [CFO, ADM, ACC], ({ db, user, params }) => MOY.get(db, user, params.id));
route('GET', '/api/app-payments/:id/invoice', [CFO, ADM, ACC], ({ db, user, params }) => MOY.getFile(db, user, params.id));
route('POST', '/api/app-payments/:id/cancel', TILLS, ({ db, user, params, body }) => MOY.cancel(db, user, params.id, body));
route('GET', '/api/lazywait/imports', TILLS_SEE, ({ db, user }) => SL.listImports(db, user));
route('POST', '/api/lazywait/import', TILLS, ({ db, user, body }) => SL.importSales(db, user, body), { maxBody: 8e6 });
route('GET', '/api/lazywait/automatic', TILLS_SEE, ({ db }) => ({ connected: LM.configured(process.env, db), ...LD.status(db) }));
route('GET', '/api/lazywait/settings', TILLS_SEE, ({ db, user }) => SL.getSettings(db, user));
route('PUT', '/api/lazywait/settings', [CFO], ({ db, user, body }) => SL.saveSettings(db, user, body));
route('PUT', '/api/lazywait/branches', TILLS, ({ db, user, body }) => SL.saveBranches(db, user, body));
route('POST', '/api/lazywait/push-key', TILLS, ({ db, user }) => SL.newPushKey(db, user));
// Locate invoices: what the Locate delivery app charges each branch, checked against the agreed deal (roles are checked again in locate.js)
const LOCATE = [ACC, CFO, ADM];
route('GET', '/api/locate', LOCATE, ({ db, user, query }) => LOC.overview(db, user, query));
route('POST', '/api/locate/read', LOCATE, ({ db, user, body }) => LOC.readPdf(db, user, body), { maxBody: 4.4e6 });
route('POST', '/api/locate/deals', [CFO, ADM], ({ db, user, body }) => LOC.saveDeal(db, user, body));
route('POST', '/api/locate/deals/:id/withdraw', [CFO, ADM], ({ db, user, params }) => LOC.withdrawDeal(db, user, params.id));
route('POST', '/api/locate/invoices', LOCATE, ({ db, user, body }) => LOC.create(db, user, body), { maxBody: 4.4e6 });
route('GET', '/api/locate/invoices/:id', LOCATE, ({ db, user, params }) => LOC.get(db, user, params.id));
route('GET', '/api/locate/invoices/:id/file', LOCATE, ({ db, user, params }) => LOC.getFile(db, user, params.id));
route('PUT', '/api/locate/invoices/:id/followup', LOCATE, ({ db, user, params, body }) => LOC.followUp(db, user, params.id, body));
route('POST', '/api/locate/invoices/:id/cancel', [CFO, ADM], ({ db, user, params, body }) => LOC.cancel(db, user, params.id, body));
// Money Received: each way customers pay, from the sale to the bank (roles are checked again in moneyin.js)
route('GET', '/api/money-received', LOCATE, ({ db, user, query }) => MI.view(db, user, query));
route('PUT', '/api/money-received/lines/:id', LOCATE, ({ db, user, params, body }) => MI.placeLine(db, user, params.id, body));
route('POST', '/api/money-received/words', LOCATE, ({ db, user, body }) => MI.saveRule(db, user, body));
route('POST', '/api/money-received/words/:id/remove', LOCATE, ({ db, user, params }) => MI.removeRule(db, user, params.id));
route('PUT', '/api/money-received/fee', TILLS, ({ db, user, body }) => MI.saveFee(db, user, body));
// the automatic daily push: no sign-in, a key made on the settings screen instead
// cash collection: the branches' till cash to the bank (the cash collector; accountants see it)
const CASHC = 'CASH_COLLECTOR';
// Branch POS (test system, stage 1): tills and their iPads, offline sync from the iPad, and the sales screens.
// The iPad signs in with the app login (Bearer) and sends its own till key in X-POS-Terminal.
const POS_SEE = [ADM, CFO, ACC], POS_MANAGE = [ADM, CFO], POS_SELL = [BR, ADM];
route('GET', '/api/pos/tills', POS_SEE, ({ db, user }) => POS.listTerminals(db, user));
route('POST', '/api/pos/tills', POS_MANAGE, ({ db, user, body }) => POS.createTerminal(db, user, body));
route('POST', '/api/pos/tills/:id/code', POS_MANAGE, ({ db, user, params }) => POS.newPairCode(db, user, params.id));
route('PUT', '/api/pos/tills/:id/active', POS_MANAGE, ({ db, user, params, body }) => POS.setTerminalActive(db, user, params.id, body));
route('GET', '/api/pos/cashiers', POS_SEE, ({ db, user }) => POS.listCashiers(db, user));
route('POST', '/api/pos/cashiers', POS_MANAGE, ({ db, user, body }) => POS.createCashier(db, user, body));
route('POST', '/api/pos/cashiers/:id/pin', POS_MANAGE, ({ db, user, params }) => POS.newCashierPin(db, user, params.id));
route('PUT', '/api/pos/cashiers/:id/active', POS_MANAGE, ({ db, user, params, body }) => POS.setCashierActive(db, user, params.id, body));
route('GET', '/api/pos/sales', POS_SEE, ({ db, user, query }) => POS.sales(db, user, query));
route('GET', '/api/pos/orders/:id', POS_SEE, ({ db, user, params }) => POS.orderDetail(db, user, params.id));
route('GET', '/api/pos/shifts', POS_SEE, ({ db, user, query }) => POS.shifts(db, user, query));
route('GET', '/api/pos/report', POS_SEE, ({ db, user, query }) => POSR.daily(db, user, query));
// Scheduled Reports: a report's own address decides who may receive it by email (reportmail.js)
const RM = require('./reportmail');
RM.setGate((role, path) => routes.some((r) => r.method === 'GET' && r.pattern === path && r.roles !== null && (!r.roles.length || r.roles.includes(role))));
const RMAIL = [ADM, CFO];
route('GET', '/api/report-mail', RMAIL, ({ db, user }) => RM.overview(db, user));
route('POST', '/api/report-mail/schedules', RMAIL, ({ db, user, body }) => RM.save(db, user, null, body));
route('PUT', '/api/report-mail/schedules/:id', RMAIL, ({ db, user, params, body }) => RM.save(db, user, params.id, body));
route('POST', '/api/report-mail/schedules/:id/active', RMAIL, ({ db, user, params, body }) => RM.setActive(db, user, params.id, body.active));
route('POST', '/api/report-mail/schedules/:id/send-me', RMAIL, ({ db, user, params }) => RM.sendMe(db, user, params.id));
route('DELETE', '/api/report-mail/schedules/:id', RMAIL, ({ db, user, params }) => RM.remove(db, user, params.id));
route('PUT', '/api/report-mail/mailbox', [ADM], ({ db, user, body }) => RM.setMailbox(db, user, body));
route('PUT', '/api/report-mail/addresses/:id', [ADM], ({ db, user, params, body }) => RM.setAddress(db, user, params.id, body));
// Tills & Licences (tillwatch.js): the ERP's own tills, the e-invoices they send to ZATCA, and the licences the administrator
// lists with the day each one ends. The administrator and the CFO read it; only the administrator changes the licence list.
route('GET', '/api/till-watch', TILLS, ({ db, user }) => TW.overview(db, user));
route('POST', '/api/till-watch/licences', [ADM], ({ db, user, body }) => TW.saveLicence(db, user, null, body));
route('PUT', '/api/till-watch/licences/:id', [ADM], ({ db, user, params, body }) => TW.saveLicence(db, user, params.id, body));
route('DELETE', '/api/till-watch/licences/:id', [ADM], ({ db, user, params }) => TW.removeLicence(db, user, params.id));
route('POST', '/api/pos/pair', POS_SELL, ({ db, user, body }) => POS.pair(db, user, body));
route('GET', '/api/pos/bootstrap', POS_SELL, ({ db, user, req }) => POS.bootstrap(db, user, req));
route('POST', '/api/pos/sync', POS_SELL, async ({ db, user, req, body }) => {
  const r = POS.sync(db, user, req, body);
  // a sale to a company: its tax invoice goes to ZATCA at once, the customer is waiting for it
  if ([body.orders, body.refunds].some((x) => Array.isArray(x) && x.length)) await tillTax(db);
  return r;
}, { maxBody: 4e6 });
const tillTax = async (db) => { try { if (EI.mode(db) !== 'off') await TX.run(db, { limit: 5, budget: 8000 }); } catch (e) { console.error('ZATCA clearance:', e.message); } };
route('GET', '/api/pos/zatca/buyer', POS_SELL, ({ db, user, req, query }) => { POS.terminalOf(db, user, req); return TX.lookup(db, query.vat); });
route('GET', '/api/pos/zatca/sale/:uuid', POS_SELL, ({ db, user, req, params }) => TX.forTill(db, POS.terminalOf(db, user, req), params.uuid));
route('POST', '/api/pos/zatca/sale/:uuid/buyer', POS_SELL, async ({ db, user, req, params, body }) => {
  const t = POS.terminalOf(db, user, req);
  TX.fixFromTill(db, user, t, params.uuid, body);
  await tillTax(db);
  return TX.forTill(db, t, params.uuid);
});
route('GET', '/api/pos/zatca/companies', POS_MANAGE, ({ db }) => TX.list(db));
route('GET', '/api/pos/zatca/companies/:id', POS_MANAGE, ({ db, params }) => TX.get(db, params.id));
route('GET', '/api/pos/zatca/companies/:id/xml', POS_MANAGE, ({ db, params }) => TX.xmlFile(db, params.id));
route('POST', '/api/pos/zatca/companies/:id/send', POS_MANAGE, async ({ db, user, params }) => { TX.resend(db, user, params.id); await tillTax(db); return TX.get(db, params.id); });
route('POST', '/api/pos/zatca/companies/:id/buyer', POS_MANAGE, async ({ db, user, params, body }) => { TX.fix(db, user, params.id, body); await tillTax(db); return TX.get(db, params.id); });
// ZATCA e-invoicing (stage 4): the office sets the tax details and sees the invoices; the till links itself to ZATCA
route('GET', '/api/pos/addons', POS_SEE, ({ db, user }) => PM.listAddons(db, user));
route('POST', '/api/pos/addons', POS_MANAGE, ({ db, user, body }) => PM.saveGroup(db, user, body));
route('PUT', '/api/pos/addons/:id', POS_MANAGE, ({ db, user, params, body }) => PM.saveGroup(db, user, body, params.id));
route('POST', '/api/pos/addons/fill', POS_MANAGE, ({ db, user }) => PM.fillAddonsFromLazyWait(db, user));
route('GET', '/api/pos/discounts', POS_SEE, ({ db, user }) => PM.listDiscounts(db, user));
route('POST', '/api/pos/discounts', POS_MANAGE, ({ db, user, body }) => PM.saveDiscount(db, user, body));
route('PUT', '/api/pos/discounts/:id', POS_MANAGE, ({ db, user, params, body }) => PM.saveDiscount(db, user, body, params.id));
route('POST', '/api/pos/discounts/fill', POS_MANAGE, ({ db, user }) => PM.fillDiscountsFromLazyWait(db, user));
route('GET', '/api/pos/zatca', POS_MANAGE, ({ db }) => PZ.overview(db));
route('PUT', '/api/pos/zatca/settings', POS_MANAGE, ({ db, user, body }) => PZ.saveSettings(db, user, body));
route('POST', '/api/pos/zatca/company/link', POS_MANAGE, ({ db, user, body }) => EI.link(db, user, body));
route('GET', '/api/pos/zatca/invoices', POS_MANAGE, ({ db, query }) => PZ.invoices(db, query));
route('GET', '/api/pos/zatca/archive', POS_MANAGE, ({ db, query }) => PZ.archive(db, query));
route('POST', '/api/pos/zatca/invoices/:id/reissue', POS_MANAGE, ({ db, user, params }) => PZ.reissue(db, user, params.id));
route('GET', '/api/pos/zatca/invoices/:id/xml', POS_MANAGE, ({ db, params }) => PZ.invoiceXml(db, params.id));
route('POST', '/api/pos/zatca/invoices/:id/retry', POS_MANAGE, ({ db, user, params }) => PZ.retry(db, user, params.id));
route('POST', '/api/pos/zatca/onboard', POS_SELL, async ({ db, user, req, body }) => PZ.onboard(db, user, POS.terminalOf(db, user, req), body));
route('POST', '/api/pos/zatca/checks', POS_SELL, async ({ db, user, req, body }) => PZ.checks(db, user, POS.terminalOf(db, user, req), body), { maxBody: 2e6 });

route('GET', '/api/cash', [CASHC, CFO, ADM, ACC], ({ db, user, query }) => CC.view(db, user, query));
route('GET', '/api/cash/handovers/:id', [CASHC, CFO, ADM, ACC], ({ db, user, params }) => CC.handoverClosings(db, user, params.id));
route('POST', '/api/cash/handovers', [CASHC, CFO, ADM], ({ db, user, body }) => CC.receive(db, user, body));
route('POST', '/api/cash/handovers/:id/undo', [CASHC, CFO, ADM], ({ db, user, params }) => CC.undoReceive(db, user, params.id));
route('POST', '/api/cash/closings/:id/accept', [CFO, ADM, ACC], ({ db, user, params }) => CC.acceptChange(db, user, params.id));
route('POST', '/api/cash/deposits', [CASHC, CFO, ADM], ({ db, user, body }) => CC.deposit(db, user, body));
route('POST', '/api/cash/deposits/:id/undo', [CASHC, CFO, ADM], ({ db, user, params }) => CC.undoDeposit(db, user, params.id));
// The Spicy Meal App (the customer ordering app): its admin console, rebuilt inside the ERP.
const SMA_SEE = [ADM];
route('GET', '/api/sma/status', SMA_SEE, () => ({ connected: SMAC.configured(), can_edit: SMAA.configured() }));
route('GET', '/api/sma/overview', SMA_SEE, ({ query }) => SMA.overview(query));
route('GET', '/api/sma/orders', SMA_SEE, ({ query }) => SMA.orders(query));
route('GET', '/api/sma/live', SMA_SEE, () => SMA.liveMark());
route('GET', '/api/sma/payments-attention', SMA_SEE, () => SME.paymentsAttention());
route('GET', '/api/sma/orders/:id', SMA_SEE, ({ params }) => SMA.order(params.id));
route('GET', '/api/sma/menu', SMA_SEE, ({ query }) => SMA.menu(query));
route('GET', '/api/sma/branches', SMA_SEE, () => SMA.branches());
route('GET', '/api/sma/report', SMA_SEE, ({ query }) => SMA.report(query));
route('GET', '/api/sma/coupons', SMA_SEE, () => SMA.coupons());
route('GET', '/api/sma/comps', SMA_SEE, () => SMA.comps());
route('GET', '/api/sma/banners', SMA_SEE, () => SMA.banners());
route('POST', '/api/sma/banners', SMA_SEE, ({ db, user, body }) => SMK.addBanner(db, user, body), { maxBody: 4.4e6 });
route('PUT', '/api/sma/banners/:id', SMA_SEE, ({ db, user, params, body }) => SMK.editBanner(db, user, params.id, body));
route('POST', '/api/sma/banners/:id/active', SMA_SEE, ({ db, user, params, body }) => SMK.setBannerOn(db, user, params.id, body));
route('POST', '/api/sma/banners/:id/picture', SMA_SEE, ({ db, user, params, body }) => SMK.setBannerPicture(db, user, params.id, body), { maxBody: 4.4e6 });
route('POST', '/api/sma/banners/:id/move', SMA_SEE, ({ db, user, params, body }) => SMK.moveBanner(db, user, params.id, body));
route('DELETE', '/api/sma/banners/:id', SMA_SEE, ({ db, user, params }) => SMK.deleteBanner(db, user, params.id));
route('GET', '/api/sma/push', SMA_SEE, () => SMU.overview());
route('POST', '/api/sma/push/test', SMA_SEE, ({ db, user }) => SMU.test(db, user));
route('POST', '/api/sma/push/broadcast', SMA_SEE, ({ db, user, body }) => SMU.broadcast(db, user, body));
route('GET', '/api/sma/loyalty', SMA_SEE, () => SML.overview());
route('GET', '/api/sma/loyalty/customers', SMA_SEE, ({ query }) => SML.customers(query));
route('GET', '/api/sma/loyalty/customers/:id', SMA_SEE, ({ params }) => SML.history(params.id));
route('POST', '/api/sma/loyalty/customers/:id/adjust', SMA_SEE, ({ db, user, params, body }) => SML.adjust(db, user, params.id, body));
route('PUT', '/api/sma/loyalty/settings', SMA_SEE, ({ db, user, body }) => SML.saveSettings(db, user, body));
route('POST', '/api/sma/loyalty/campaigns', SMA_SEE, ({ db, user, body }) => SML.addCampaign(db, user, body));
route('PUT', '/api/sma/loyalty/campaigns/:id', SMA_SEE, ({ db, user, params, body }) => SML.editCampaign(db, user, params.id, body));
route('POST', '/api/sma/loyalty/campaigns/:id/active', SMA_SEE, ({ db, user, params, body }) => SML.setCampaignOn(db, user, params.id, body));
route('DELETE', '/api/sma/loyalty/campaigns/:id', SMA_SEE, ({ db, user, params }) => SML.deleteCampaign(db, user, params.id));
route('POST', '/api/sma/coupons', SMA_SEE, ({ db, user, body }) => SMK.addCoupon(db, user, body));
route('PUT', '/api/sma/coupons/:id', SMA_SEE, ({ db, user, params, body }) => SMK.editCoupon(db, user, params.id, body));
route('POST', '/api/sma/coupons/:id/active', SMA_SEE, ({ db, user, params, body }) => SMK.setCouponOn(db, user, params.id, body));
// Changes: each is the app's own action, made as the ERP account (src/smaadmin.js); the ERP's change log records who asked.
route('POST', '/api/sma/orders/:id/status', SMA_SEE, ({ db, user, params, body }) => SME.setOrderStatus(db, user, params.id, body));
route('POST', '/api/sma/orders/:id/pos-retry', SMA_SEE, ({ db, user, params }) => SME.retryPos(db, user, params.id));
route('POST', '/api/sma/orders/:id/pos-handled', SMA_SEE, ({ db, user, params, body }) => SME.posHandled(db, user, params.id, body));
route('POST', '/api/sma/orders/:id/payment-check', SMA_SEE, ({ db, user, params }) => SME.checkPayment(db, user, params.id));
route('GET', '/api/sma/delivery-map', SMA_SEE, () => SMA.deliveryMap());
route('GET', '/api/sma/branches/:id', SMA_SEE, ({ params }) => SMB.detail(params.id));
route('PUT', '/api/sma/branches/:id', SMA_SEE, ({ db, user, params, body }) => SMB.editBranch(db, user, params.id, body));
route('DELETE', '/api/sma/branches/:id', SMA_SEE, ({ db, user, params }) => SMB.deleteBranch(db, user, params.id));
route('PUT', '/api/sma/branches/:id/hours', SMA_SEE, ({ db, user, params, body }) => SMB.saveHours(db, user, params.id, body));
route('PUT', '/api/sma/branches/:id/zone', SMA_SEE, ({ db, user, params, body }) => SMB.setZone(db, user, params.id, body), { maxBody: 4e5 });
route('GET', '/api/sma/delivery-requests', SMA_SEE, () => SMD.requests());
route('POST', '/api/sma/delivery-requests/:id/answer', SMA_SEE, ({ db, user, params, body }) => SMD.answerRequest(db, user, params.id, body));
route('GET', '/api/sma/branches/:id/references', SMA_SEE, ({ params }) => SMD.references(params.id));
route('POST', '/api/sma/branches/:id/references', SMA_SEE, ({ db, user, params, body }) => SMD.addReference(db, user, params.id, body));
route('PUT', '/api/sma/references/:id', SMA_SEE, ({ db, user, params, body }) => SMD.editReference(db, user, params.id, body));
route('POST', '/api/sma/references/:id/move', SMA_SEE, ({ db, user, params, body }) => SMD.moveReference(db, user, params.id, body));
route('DELETE', '/api/sma/references/:id', SMA_SEE, ({ db, user, params }) => SMD.deleteReference(db, user, params.id));
route('POST', '/api/sma/references/:id/reveal', SMA_SEE, ({ db, user, params }) => SMD.revealReference(db, user, params.id));
route('GET', '/api/sma/staff', SMA_SEE, () => SMS.overview());
route('GET', '/api/sma/staff/search', SMA_SEE, ({ query }) => SMS.search(query.q));
route('POST', '/api/sma/staff/:id/role', SMA_SEE, ({ db, user, params, body }) => SMS.setRole(db, user, params.id, body));
route('POST', '/api/sma/staff/:id/confirm-authenticator', SMA_SEE, ({ db, user, params, body }) => SMS.confirmAuthenticator(db, user, params.id, body));
route('POST', '/api/sma/staff', SMA_SEE, ({ db, user, body }) => SMS.createOps(db, user, body));
route('POST', '/api/sma/staff/:id/password', SMA_SEE, ({ db, user, params, body }) => SMS.resetPassword(db, user, params.id, body));
route('DELETE', '/api/sma/staff/:id', SMA_SEE, ({ db, user, params }) => SMS.deleteOps(db, user, params.id));
route('GET', '/api/sma/health', SMA_SEE, () => SMH.health());
route('POST', '/api/sma/health/incidents/:id/acknowledge', SMA_SEE, ({ db, user, params, body }) => SMH.acknowledge(db, user, params.id, body));
route('PUT', '/api/sma/health/alert-email', SMA_SEE, ({ db, user, body }) => SMH.saveAlertEmail(db, user, body));
route('POST', '/api/sma/health/deletions/:id', SMA_SEE, ({ db, user, params, body }) => SMH.resolveDeletion(db, user, params.id, body));
// General settings (src/smasettings.js): how customers pay, support contacts, order limits, VAT.
route('GET', '/api/sma/settings', SMA_SEE, () => SMT.overview());
route('PUT', '/api/sma/settings/payments', SMA_SEE, ({ db, user, body }) => SMT.savePayments(db, user, body));
route('PUT', '/api/sma/settings', SMA_SEE, ({ db, user, body }) => SMT.saveGeneral(db, user, body));
// Card payment connection (src/smapayment.js): Moyasar keys, mode and the connection test.
route('GET', '/api/sma/payment', SMA_SEE, () => SMY.overview());
route('PUT', '/api/sma/payment', SMA_SEE, ({ db, user, body }) => SMY.save(db, user, body));
route('POST', '/api/sma/payment/test', SMA_SEE, ({ db, user }) => SMY.testConnection(db, user));
// WhatsApp sign-in codes and the email server (src/smamessaging.js), each with a test send. No SMS.
route('GET', '/api/sma/messaging', SMA_SEE, () => SMX.overview());
route('PUT', '/api/sma/messaging/:kind', SMA_SEE, ({ db, user, params, body }) => SMX.save(db, user, params.kind, body));
route('POST', '/api/sma/messaging/:kind/test', SMA_SEE, ({ db, user, params, body }) => SMX.testSend(db, user, params.kind, body));
// The app's legal pages: English and Arabic, version, effective date, shown or not (src/smalegal.js).
route('GET', '/api/sma/legal', SMA_SEE, () => SML2.list());
route('GET', '/api/sma/legal/:id', SMA_SEE, ({ db, params }) => SML2.get(db, params.id));
route('PUT', '/api/sma/legal/:id', SMA_SEE, ({ db, user, params, body }) => SML2.save(db, user, params.id, body), { maxBody: 1.2e6 });
route('POST', '/api/sma/branches/:id/delivery-pause', SMA_SEE, ({ db, user, params, body }) => SME.pauseDelivery(db, user, params.id, body));
route('POST', '/api/sma/branches/:id/delivery-resume', SMA_SEE, ({ db, user, params }) => SME.resumeDelivery(db, user, params.id));
route('POST', '/api/sma/comps', SMA_SEE, ({ db, user, body }) => SME.setComp(db, user, body));
// The menu itself (src/smamenu.js): categories, items, sizes, prices, pictures and order, as the ERP account.
route('POST', '/api/sma/menu/categories', SMA_SEE, ({ db, user, body }) => SMM.addCategory(db, user, body));
route('PUT', '/api/sma/menu/categories/:id', SMA_SEE, ({ db, user, params, body }) => SMM.editCategory(db, user, params.id, body));
route('DELETE', '/api/sma/menu/categories/:id', SMA_SEE, ({ db, user, params }) => SMM.deleteCategory(db, user, params.id));
route('POST', '/api/sma/menu/items', SMA_SEE, ({ db, user, body }) => SMM.addItem(db, user, body));
route('PUT', '/api/sma/menu/items/:id', SMA_SEE, ({ db, user, params, body }) => SMM.editItem(db, user, params.id, body));
route('DELETE', '/api/sma/menu/items/:id', SMA_SEE, ({ db, user, params }) => SMM.deleteItem(db, user, params.id));
route('POST', '/api/sma/menu/items/:id/picture', SMA_SEE, ({ db, user, params, body }) => SMM.setPicture(db, user, params.id, body), { maxBody: 4.4e6 });
route('DELETE', '/api/sma/menu/items/:id/picture', SMA_SEE, ({ db, user, params }) => SMM.removePicture(db, user, params.id));
route('POST', '/api/sma/menu/items/:id/sizes', SMA_SEE, ({ db, user, params, body }) => SMM.addSize(db, user, params.id, body));
route('PUT', '/api/sma/menu/sizes/:id', SMA_SEE, ({ db, user, params, body }) => SMM.editSize(db, user, params.id, body));
route('DELETE', '/api/sma/menu/sizes/:id', SMA_SEE, ({ db, user, params }) => SMM.deleteSize(db, user, params.id));
route('POST', '/api/sma/menu/move', SMA_SEE, ({ db, user, body }) => SMM.move(db, user, body));
route('PUT', '/api/sma/menu/items/:id/addons', SMA_SEE, ({ db, user, params, body }) => SMM.setItemGroups(db, user, params.id, body));
route('POST', '/api/sma/menu/addon-groups', SMA_SEE, ({ db, user, body }) => SMM.addGroup(db, user, body));
route('PUT', '/api/sma/menu/addon-groups/:id', SMA_SEE, ({ db, user, params, body }) => SMM.editGroup(db, user, params.id, body));
route('DELETE', '/api/sma/menu/addon-groups/:id', SMA_SEE, ({ db, user, params }) => SMM.deleteGroup(db, user, params.id));
route('POST', '/api/sma/menu/addon-groups/:id/addons', SMA_SEE, ({ db, user, params, body }) => SMM.addAddon(db, user, params.id, body));
route('PUT', '/api/sma/menu/addons/:id', SMA_SEE, ({ db, user, params, body }) => SMM.editAddon(db, user, params.id, body));
route('DELETE', '/api/sma/menu/addons/:id', SMA_SEE, ({ db, user, params }) => SMM.deleteAddon(db, user, params.id));
route('GET', '/api/sma/pos', SMA_SEE, () => SMP.overview());
route('PUT', '/api/sma/pos/settings', SMA_SEE, ({ db, user, body }) => SMP.saveSettings(db, user, body));
route('POST', '/api/sma/pos/pull', SMA_SEE, ({ db, user }) => SMP.pull(db, user));
route('POST', '/api/sma/pos/import', SMA_SEE, ({ db, user }) => SMP.importMenu(db, user));
route('POST', '/api/sma/pos/match', SMA_SEE, ({ db, user, body }) => SMP.match(db, user, body));
route('POST', '/api/sma/pos/unmatch', SMA_SEE, ({ db, user, body }) => SMP.unmatch(db, user, body));
// Delivery drivers (LazyWait): restaurant delivery drivers, not the warehouse truck drivers. CFO and administrator (decision D4 open).
const DRIVERS_SEE = [CFO, ADM];
const dtSource = (db) => (LM.configured(process.env, db) ? LM.fromEnv(process.env, db) : null);
route('GET', '/api/drivers/day', DRIVERS_SEE, ({ db, user, query }) => DT.day(db, user, query));
route('GET', '/api/drivers/range', DRIVERS_SEE, ({ db, user, query }) => DT.range(db, user, query));
route('GET', '/api/drivers/registry', DRIVERS_SEE, ({ db, user }) => DT.registry(db, user));
route('GET', '/api/drivers/quality', DRIVERS_SEE, ({ db, user, query }) => DT.quality(db, user, query));
route('GET', '/api/drivers/monitor', DRIVERS_SEE, ({ db, user, query }) => ({ ...DT.monitoring(db, user, query), lazywait_connected: LM.configured(process.env, db), rebuild: DC.rebuildStatus(db) }));
// what the drivers earn per delivery, month by month: the CFO sets and approves, the administrator sees
route('GET', '/api/drivers/pay', DRIVERS_SEE, ({ db, user, query }) => DP.sheet(db, user, query));
route('POST', '/api/drivers/pay/drivers', [CFO], ({ db, user, body }) => DP.savePayee(db, user, null, body));
route('PUT', '/api/drivers/pay/drivers/:id', [CFO], ({ db, user, params, body }) => DP.savePayee(db, user, params.id, body));
route('PUT', '/api/drivers/pay/names', [CFO], ({ db, user, body }) => DP.linkName(db, user, body));
route('PUT', '/api/drivers/pay/adjust', [CFO], ({ db, user, body }) => DP.adjust(db, user, body));
route('POST', '/api/drivers/pay/approve', [CFO], ({ db, user, body }) => DP.approve(db, user, body));
route('POST', '/api/drivers/pay/reopen', [CFO], ({ db, user, body }) => DP.reopen(db, user, body));
route('POST', '/api/drivers/import', DRIVERS_SEE, ({ db, user, body }) => DT.importFile(db, user, body), { maxBody: 40e6 });
route('POST', '/api/drivers/run', DRIVERS_SEE, async ({ db, user, body }) => {
  const src = dtSource(db);
  if (!src) throw new S.AppError(409, 'LazyWait is not connected yet. The administrator connects it in Settings.');
  const date = String(body.date || ''), slot = String(body.slot || '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw S.bad('Choose a day');
  const out = await DC.collect(db, src, { op_date: date, slot, trigger: 'manual', user });
  return { outcome: out.outcome, orders: out.orders, snapshots: out.snapshots.length };
});
route('POST', '/api/drivers/rebuild', [ADM], ({ db, user, body }) => {
  const src = dtSource(db);
  if (!src) throw new S.AppError(409, 'LazyWait is not connected yet. The administrator connects it in Settings.');
  return DC.startRebuild(db, user, body);   // worked through by the every-minute job, one day at a time
});
// Claude (AI): the administrator's settings and usage, and the daily business brief (administrator and CFO)
route('GET', '/api/ai', [ADM], ({ db, user }) => AI.getStatus(db, user));
route('PUT', '/api/ai', [ADM], ({ db, user, body }) => AI.setSettings(db, user, body));
route('GET', '/api/ai/brief', [ADM, CFO], ({ db, user, query }) => AIB.get(db, user, query));
route('POST', '/api/ai/brief/write', [ADM], ({ db, user }) => AIB.writeNow(db, user));
route('GET', '/api/ai/available', [], ({ db, user }) => AI.available(db, user));
route('POST', '/api/ai/read/petty', [ACC], ({ db, user, body }) => AIR.readPetty(db, user, body), { maxBody: 4.2e6 });
route('POST', '/api/ai/read/branch-invoice', [BR], ({ db, user, body }) => AIR.readBranchInvoice(db, user, body), { maxBody: 4.2e6 });
route('POST', '/api/ai/read/claim', EC_ALL, ({ db, user, body }) => AIR.readClaim(db, user, body), { maxBody: 4.2e6 });
route('POST', '/api/ai/mail/:id/summary', [], ({ db, user, params, body }) => AIM.summarize(db, user, params.id, body));
route('POST', '/api/ai/mail/:id/draft', [], ({ db, user, params, body }) => AIM.draft(db, user, params.id, body));
// The staff handbook: everyone who signs in reads it and may ask it; managers write (src/handbook.js checks who), the administrator publishes
route('GET', '/api/handbook', [], ({ db, user, query }) => HB.list(db, user, query));
route('POST', '/api/handbook', [], ({ db, user, body }) => HB.save(db, user, null, body));
route('POST', '/api/handbook/ask', [], ({ db, user, body }) => HB.ask(db, user, body));
route('GET', '/api/handbook/:id', [], ({ db, user, params }) => HB.getPage(db, user, params.id));
route('PUT', '/api/handbook/:id', [], ({ db, user, params, body }) => HB.save(db, user, params.id, body));
route('GET', '/api/handbook/:id/versions/:vid', [], ({ db, user, params }) => HB.getVersion(db, user, params.id, params.vid));
route('POST', '/api/handbook/:id/return', [], ({ db, user, params, body }) => HB.giveBack(db, user, params.id, body));
route('POST', '/api/handbook/:id/archive', [], ({ db, user, params, body }) => HB.setArchived(db, user, params.id, body));
route('DELETE', '/api/handbook/:id/draft', [], ({ db, user, params }) => HB.dropDraft(db, user, params.id));
route('POST', '/api/ai/ask', [ADM, CFO], ({ db, user, body }) => AIA.askErp(db, user, body));
route('POST', '/api/ai/read/invoice/:id', [ACC], ({ db, user, params, body }) => AIR.readInvoice(db, user, params.id, body), { maxBody: 4.2e6 });
// Sales Intelligence (the shared LazyWait orders store): CFO and administrator only (owner's decision 2, 19 Dec 2026: they also see staff names)
const SI_SEE = [CFO, ADM, ACC];   // accountants read Sales Intelligence too (Ahmed, 27 Dec 2026)
const siJob = new WeakMap();   // per database: a manual sync running in the background
const siQ = (fn) => ({ db, query }) => fn(db, query);
route('GET', '/api/si/meta', SI_SEE, ({ db }) => ({ ...SIM.meta(db), lazywait_connected: LM.configured(process.env, db), job: siJob.get(db) || null }));
route('GET', '/api/si/overview', SI_SEE, siQ(SIM.overview));
route('GET', '/api/si/sales', SI_SEE, siQ(SIM.sales));
route('GET', '/api/si/branches', SI_SEE, siQ(SIM.branchesSection));
route('GET', '/api/si/products', SI_SEE, siQ(SIM.products));
route('GET', '/api/si/menu-profit', SI_SEE, siQ(MENUPROFIT.menuProfit));
route('GET', '/api/si/discounts', SI_SEE, siQ(SIM.discounts));
route('GET', '/api/si/losses', SI_SEE, siQ(SIM.losses));
route('GET', '/api/si/delivery', SI_SEE, siQ(SIM.delivery));
route('GET', '/api/si/delivery/driver', SI_SEE, siQ(SIM.driverDays));
route('GET', '/api/si/customers', SI_SEE, siQ(SIM.customers));
route('GET', '/api/si/orders', SI_SEE, siQ(SIM.orders));
route('GET', '/api/si/payments', SI_SEE, siQ(SIM.payments));
route('GET', '/api/si/day-orders', SI_SEE, siQ(SIM.dayOrders));
route('GET', '/api/si/quality', SI_SEE, ({ db }) => SIM.quality(db));
route('GET', '/api/si/alerts', SI_SEE, ({ db, query }) => SIA.list(db, query));
route('PUT', '/api/si/alerts/:key/triage', SI_SEE, ({ db, user, params, body }) => {
  const r = SIA.setTriage(db, params.key, body, user.name || user.username);
  S.audit(db, user, 'SI_ALERT', 'si_alert_triage', null, `Sales Intelligence: alert ${params.key} set to ${body.status}`);
  return r;
});
route('PUT', '/api/si/branches/:id/cutoff', [ADM], ({ db, user, params, body }) => {
  LS.setCutoff(db, params.id, body.hour);
  S.audit(db, user, 'SI_CUTOFF', 'lw_branches', null, `Sales Intelligence: business-day cut-off of ${params.id} set to ${Number(body.hour)}:00`);
  return { ok: true };
});
route('POST', '/api/si/sync', [ADM], ({ db, user, body }) => {
  const src = dtSource(db);
  if (!src) throw new S.AppError(409, 'LazyWait is not connected yet. The administrator connects it in Settings.');
  if (siJob.get(db)?.running) throw new S.AppError(409, 'A LazyWait sync is already running');
  const from = String(body.from || ''), to = String(body.to || '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to) || from > to) throw S.bad('Choose the first and last day');
  const job = { running: true, from, to, started_at: new Date().toISOString() };
  siJob.set(db, job);
  S.audit(db, user, 'SI_SYNC', 'lw_sync_runs', null, `Sales Intelligence: LazyWait sync ${from} to ${to}`);
  (async () => { const r = await LY.listPass(db, src, from, to, { kind: 'MANUAL' }); job.orders = r.orders; job.failed = r.failed.length; await LY.reconcile(db, src, from, to); })()
    .catch((e) => { job.error = String(e.code || e.message).slice(0, 120); })
    .finally(() => { job.running = false; job.finished_at = new Date().toISOString(); });
  return { started: true };
});
route('POST', '/api/lazywait/push', null, ({ db, body, req }) => SL.push(db, req.headers.authorization, body), { maxBody: 8e6 });

// Customer insights and WhatsApp campaign levels (numbers: ADMIN and MARKETING only; the CFO sees masked figures)
const MKT = 'MARKETING';
const CRM_SEE = [ADM, MKT, CFO], CRM_NUM = [ADM, MKT];
const crmKeys = () => {
  if (!CRMCORE.keysConfigured()) throw new S.AppError(503, 'Customer number keys are not set up on the server yet (CUSTOMER_KEY_SECRET, CRM_PHONE_ENC_KEY).');
  return CRMCORE.keysFromEnv();
};
route('GET', '/api/crm/overview', CRM_SEE, ({ db, user }) => CRMV.overview(db, user));
route('GET', '/api/crm/health', CRM_SEE, ({ db, user }) => CRMV.health(db, user));
route('POST', '/api/crm/customer', CRM_SEE, ({ db, user, body }) => CRMV.customer(db, user, crmKeys(), body)); // POST: the number never goes in an address
route('POST', '/api/crm/reveal', CRM_NUM, ({ db, user, body }) => CRMV.reveal(db, user, crmKeys(), body));
route('PUT', '/api/crm/shared', [ADM], ({ db, user, body }) => CRMV.setShared(db, user, crmKeys(), body));
route('POST', '/api/crm/optouts', CRM_NUM, ({ db, user, body }) => CRM.addOptOuts(db, user, crmKeys(), body), { maxBody: 2e6 });
route('PUT', '/api/crm/sending', [ADM], ({ db, user, body }) => CRMSEND.saveSettings(db, user, body));
route('PUT', '/api/crm/come-back/:key', CRM_NUM, ({ db, user, params, body }) => CRMAUTO.save(db, user, { ...body, ...params }));
route('POST', '/api/crm/come-back/:key/test', CRM_NUM, ({ db, user, params }) => CRMAUTO.test(db, user, params));
route('POST', '/api/crm/come-back/:key/switch', CRM_NUM, ({ db, user, params, body }) => CRMAUTO.control(db, user, { ...body, ...params }));
route('GET', '/api/crm/campaigns', CRM_SEE, ({ db, user }) => CRM.list(db, user));
route('POST', '/api/crm/campaigns', CRM_NUM, ({ db, user, body }) => CRM.build(db, user, body));
route('GET', '/api/crm/campaigns/:id', CRM_SEE, ({ db, user, params }) => CRM.get(db, user, params));
route('PUT', '/api/crm/campaigns/:id/code', CRM_NUM, ({ db, user, params, body }) => CRM.setCode(db, user, { ...body, ...params }));
route('PUT', '/api/crm/campaigns/:id/message', CRM_NUM, ({ db, user, params, body }) => CRMSEND.saveMessage(db, user, { ...body, ...params }));
route('POST', '/api/crm/campaigns/:id/test', CRM_NUM, ({ db, user, params }) => CRMSEND.sendTest(db, user, params));
route('POST', '/api/crm/campaigns/:id/levels/:level/send', CRM_NUM, ({ db, user, params }) => CRMSEND.start(db, user, crmKeys(), params));
route('POST', '/api/crm/campaigns/:id/levels/:level/sending', CRM_NUM, ({ db, user, params, body }) => CRMSEND.control(db, user, { ...body, ...params }));
route('POST', '/api/crm/campaigns/:id/levels/:level/file', CRM_NUM, ({ db, user, params, body }) => CRM.levelFile(db, user, crmKeys(), { ...body, ...params }));
route('POST', '/api/crm/campaigns/:id/levels/:level/sent', CRM_NUM, ({ db, user, params, body }) => CRM.markSent(db, user, { ...body, ...params }));
route('POST', '/api/crm/campaigns/:id/levels/:level/measure', CRM_SEE, ({ db, user, params }) => CRM.measure(db, user, params));
route('POST', '/api/crm/campaigns/:id/levels/:level/decide', CRM_NUM, ({ db, user, params, body }) => CRM.decide(db, user, { ...body, ...params }));

// GR (Government Relations): expiry board, GR tasks and government fees (src/gov.js). The GR officer keeps them; the administrator
// and HR read them; accounts post the fees to the books and the CFO reads them.
const GRO = 'GR_OFFICER', GR_SEE = [GRO, ADM, 'HR_MANAGER'], GR_FEES = [GRO, ADM, 'HR_MANAGER', ACC, CFO];
route('GET', '/api/gr/home', GR_SEE, ({ db, user }) => GOV.home(db, user));
route('GET', '/api/gr/meta', GR_FEES, ({ db, user }) => GOV.meta(db, user));
route('GET', '/api/gr/board', GR_SEE, ({ db, user, query }) => GOV.board(db, user, query));
route('GET', '/api/gr/tasks', GR_SEE, ({ db, user, query }) => GOV.listTasks(db, user, query));
route('POST', '/api/gr/tasks', [GRO], ({ db, user, body }) => GOV.createTask(db, user, body));
route('GET', '/api/gr/tasks/:id', GR_SEE, ({ db, user, params }) => GOV.getTask(db, user, params.id));
route('PUT', '/api/gr/tasks/:id', [GRO], ({ db, user, params, body }) => GOV.updateTask(db, user, params.id, body));
route('POST', '/api/gr/tasks/:id/done', [GRO], ({ db, user, params, body }) => GOV.finishTask(db, user, params.id, body));
route('POST', '/api/gr/tasks/:id/cancel', [GRO], ({ db, user, params, body }) => GOV.cancelTask(db, user, params.id, body));
route('GET', '/api/gr/fees', GR_FEES, ({ db, user, query }) => GOV.listFees(db, user, query));
route('POST', '/api/gr/fees', [GRO], ({ db, user, body }) => GOV.addFee(db, user, body));
route('POST', '/api/gr/fees/:id/post', [ACC], ({ db, user, params, body }) => GOV.postFee(db, user, params.id, body));
route('POST', '/api/gr/fees/:id/cancel', [GRO, ACC], ({ db, user, params, body }) => GOV.cancelFee(db, user, params.id, body));
// licences, certificates and vehicle papers are the same records Maintenance keeps
route('POST', '/api/gr/documents', [GRO], ({ db, user, body }) => M.saveDocument(db, user, null, body));
route('PUT', '/api/gr/documents/:id', [GRO], ({ db, user, params, body }) => M.saveDocument(db, user, params.id, body));
route('POST', '/api/gr/documents/:id/renew', [GRO], ({ db, user, params, body }) => M.renewDocument(db, user, params.id, body));

// Loyalty cards (stamps.js): the stamp card of customers without the app. The customer's own pages are /card and /card/<token>, and Apple
// Wallet calls /wallet/v1 (stamppage.js, both below); marketing sets the rules, a branch gives stamps and rewards
const STAMPR = [ADM, MKT];
const cardBase = (req) => (process.env.LINKS_URL ? String(process.env.LINKS_URL).replace(/\/$/, '') : publicBase(req));
const withQr = (req, { path: to, ...o }) => { const url = cardBase(req) + to; return { ...o, url, qr: STAMPP.qr(url), qr_rows: STAMPP.qrRows(url) }; };
route('GET', '/api/stamps', STAMPR, ({ db, user, query }) => STAMP.overview(db, user, query));
route('PUT', '/api/stamps/program', STAMPR, ({ db, user, body, req }) => STAMP.saveProgram(db, user, body, cardBase(req)));
route('POST', '/api/stamps/switch', STAMPR, ({ db, user, body }) => STAMP.switchProgram(db, user, body));
route('GET', '/api/stamps/poster', STAMPR, ({ db, user, query, req }) => withQr(req, STAMP.poster(db, user, query.branch)));
route('POST', '/api/stamps/search', STAMPR, ({ db, user, body }) => STAMP.search(db, user, body)); // POST: the number never goes in an address
route('GET', '/api/stamps/cards/:id', STAMPR, ({ db, user, params }) => STAMP.cardView(db, user, params.id));
route('POST', '/api/stamps/cards/:id/correct', STAMPR, ({ db, user, params, body }) => STAMP.correct(db, user, params.id, body));
route('DELETE', '/api/stamps/cards/:id', STAMPR, ({ db, user, params }) => STAMP.removeCard(db, user, params.id));
route('POST', '/api/stamps/marks/:id/void', STAMPR, ({ db, user, params, body }) => STAMP.voidMark(db, user, params.id, body));
route('GET', '/api/stamps/branch', [BR], ({ db, user }) => STAMP.branchHome(db, user));
route('GET', '/api/stamps/branch/poster', [BR], ({ db, user, req }) => withQr(req, STAMP.poster(db, user)));
route('POST', '/api/stamps/branch/find', [BR], ({ db, user, body }) => STAMP.find(db, user, body));
route('POST', '/api/stamps/branch/open', [BR], ({ db, user, body, req }) => withQr(req, STAMP.openForCustomer(db, user, body)));
route('POST', '/api/stamps/branch/cards/:id/link', [BR], ({ db, user, params, body, req }) => { STAMP.mustHold(db, user, { card: params.id, code: body.code }); return withQr(req, STAMP.link(db, user, params.id, body)); });
route('POST', '/api/stamps/branch/cards/:id/stamp', [BR], ({ db, user, params, body }) => { STAMP.mustHold(db, user, { card: params.id, code: body.code }); return STAMP.give(db, user, params.id, body); });
route('POST', '/api/stamps/branch/rewards/:id/use', [BR], ({ db, user, params, body }) => { STAMP.mustHold(db, user, { reward: params.id, code: body.code }); return STAMP.useReward(db, user, params.id); });
route('POST', '/api/stamps/branch/undo', [BR], ({ db, user, body }) => STAMP.undo(db, user, body));
// Instagram marketing: post plan, comments to answer, weekly check, branches post (ADMIN and MARKETING)
const IGR = [ADM, MKT];
route('GET', '/api/instagram', IGR, ({ db, user }) => IG.overview(db, user));
route('POST', '/api/instagram/starter', IGR, ({ db, user }) => IG.loadStarter(db, user));
route('GET', '/api/instagram/posts', IGR, ({ db, user, query }) => IG.listPosts(db, user, query));
route('POST', '/api/instagram/posts', IGR, ({ db, user, body }) => IG.savePost(db, user, null, body));
route('PUT', '/api/instagram/posts/:id', IGR, ({ db, user, params, body }) => IG.savePost(db, user, params.id, body));
// publishing a post from here: its pictures and videos (sent in parts), their order, and the time it goes out
route('GET', '/api/instagram/posts/:id/publish', IGR, ({ db, user, params }) => IGP.forPost(db, user, params.id));
route('POST', '/api/instagram/posts/:id/publish', IGR, ({ db, user, params, body }) => IGP.schedule(db, user, params.id, body));
route('DELETE', '/api/instagram/posts/:id/publish', IGR, ({ db, user, params }) => IGP.unschedule(db, user, params.id));
route('POST', '/api/instagram/posts/:id/files', IGR, ({ db, user, params, body }) => IGP.startFile(db, user, params.id, body));
route('PUT', '/api/instagram/posts/:id/files', IGR, ({ db, user, params, body }) => IGP.orderFiles(db, user, params.id, body));
route('POST', '/api/instagram/files/:id/parts/:n', IGR, ({ db, user, params, body }) => IGP.addPart(db, user, params.id, params.n, body), { maxBody: 4.4e6 });
route('POST', '/api/instagram/files/:id/finish', IGR, ({ db, user, params }) => IGP.finish(db, user, params.id));
route('GET', '/api/instagram/files/:id', IGR, ({ db, user, params }) => IGP.getFile(db, user, params.id));
route('DELETE', '/api/instagram/files/:id', IGR, ({ db, user, params }) => IGP.removeFile(db, user, params.id));
// the complaints list carries each complaint's follow-up; status=FOLLOW keeps the ones not settled yet
route('GET', '/api/instagram/comments', IGR, ({ db, user, viewed, query }) => CP.list(db, user, query, { masked: !!viewed }));
route('POST', '/api/instagram/comments', IGR, ({ db, user, body }) => IG.addComment(db, user, body));
route('PUT', '/api/instagram/comments/:id', IGR, ({ db, user, params, body }) => IG.updateComment(db, user, params.id, body));
route('GET', '/api/instagram/checks', IGR, ({ db, user, query }) => IG.listChecks(db, user, query));
route('POST', '/api/instagram/checks', IGR, ({ db, user, body }) => IG.saveCheck(db, user, body));
route('GET', '/api/instagram/branches', IGR, ({ db, user }) => IG.branchesPost(db, user));
route('PUT', '/api/instagram/branches/:id', IGR, ({ db, user, params, body }) => IG.saveBranchInfo(db, user, params.id, body));
route('POST', '/api/instagram/branches/plan', IGR, ({ db, user, body }) => IG.planBranchesPost(db, user, body));
route('GET', '/api/marketing/complaints', IGR, ({ db, user, query }) => IG.complaintsSummary(db, user, query));
// Complaint follow-up: owner, deadline, compensation and its cost. The administrator and marketing manage; a branch sees its own.
// one-tap ratings after an order (src/ratings.js); the page the customer opens is /rate/<token>, below
route('GET', '/api/ratings', IGR, ({ db, user, query }) => RATE.list(db, user, query));
route('PUT', '/api/ratings/message', IGR, ({ db, user, body, req }) => RATE.save(db, user, body, publicBase(req)));
route('POST', '/api/ratings/test', IGR, ({ db, user, req }) => RATE.test(db, user, publicBase(req)));
route('POST', '/api/ratings/switch', IGR, ({ db, user, body }) => RATE.control(db, user, body));
route('POST', '/api/ratings/:id/number', IGR, ({ db, user, params }) => RATE.number(db, user, crmKeys(), params.id));
route('GET', '/api/complaints', [BR], ({ db, user }) => CP.mine(db, user));
route('GET', '/api/complaints/owners', IGR, ({ db, user }) => CP.owners(db, user));
route('GET', '/api/complaints/report', IGR, ({ db, user, query }) => CP.report(db, user, query));
route('PUT', '/api/complaints/:id', IGR, ({ db, user, params, body }) => CP.save(db, user, params.id, body));
route('POST', '/api/complaints/:id/answer', [BR], ({ db, user, params, body }) => CP.branchNote(db, user, params.id, body));
route('GET', '/api/marketing/offers', IGR, ({ db, user }) => MR.listOffers(db, user));
route('POST', '/api/marketing/offers', IGR, ({ db, user, body }) => MR.saveOffer(db, user, null, body));
route('PUT', '/api/marketing/offers/:id', IGR, ({ db, user, params, body }) => MR.saveOffer(db, user, params.id, body));
route('GET', '/api/marketing/offers/:id/check', IGR, ({ db, user, params }) => MR.offerCheck(db, user, params.id));
// short links, QR codes and the link page (src/links.js). LINKS_URL: a shorter address for them, when there is one
const linksBase = (req) => (process.env.LINKS_URL ? String(process.env.LINKS_URL).replace(/\/+$/, '') : publicBase(req));
route('GET', '/api/marketing/links', IGR, ({ db, user, req }) => LK.list(db, user, linksBase(req)));
route('POST', '/api/marketing/links', IGR, ({ db, user, body }) => LK.save(db, user, null, body));
route('POST', '/api/marketing/links/starter', IGR, ({ db, user }) => LK.starter(db, user));
route('GET', '/api/public/links', null, ({ db, req }) => LK.publicList(db, linksBase(req)));   // read by the public website
route('PUT', '/api/marketing/links/:id', IGR, ({ db, user, params, body }) => LK.save(db, user, params.id, body));
route('GET', '/api/marketing/links/:id/days', IGR, ({ db, user, params }) => LK.days(db, user, params.id));
route('GET', '/api/marketing/links/:id/qr', IGR, ({ db, user, params, req }) => LK.qr(db, user, params.id, linksBase(req)));
route('GET', '/api/marketing/phone-orders', IGR, ({ db, user }) => MR.phoneOrders(db, user));

// Price check: the till's prices beside the Spicy Meal app's and the delivery apps' (ADMIN and MARKETING)
route('GET', '/api/price-check', [ADM, MKT], ({ db, user }) => PCK.view(db, user));
route('POST', '/api/price-check/marks', [ADM, MKT], ({ db, user, body }) => PCK.mark(db, user, body));
route('DELETE', '/api/price-check/marks/:id', [ADM, MKT], ({ db, user, params }) => PCK.unmark(db, user, params.id));
route('POST', '/api/price-check/matches', [ADM, MKT], ({ db, user, body }) => PCK.match(db, user, body));
route('POST', '/api/price-check/places', [ADM, MKT], ({ db, user, body }) => PCK.savePlace(db, user, null, body));
route('PUT', '/api/price-check/places/:id', [ADM, MKT], ({ db, user, params, body }) => PCK.savePlace(db, user, params.id, body));
route('PUT', '/api/price-check/places/:id/list', [ADM, MKT], ({ db, user, params, body }) => PCK.saveList(db, user, params.id, body));
route('PUT', '/api/price-check/places/:id/price', [ADM, MKT], ({ db, user, params, body }) => PCK.typePrice(db, user, params.id, body));
// Customer Inbox: chats, comments and reviews from Instagram, Google Maps and WhatsApp, answered from here (ADMIN and MARKETING)
// the website's contact form, sent by the visitor's own browser from www.spicymeal.com.sa
route('POST', '/api/public/contact', null, ({ db, body, req }) => WEBC.receive(db, body, ipHash(db, clientIp(req))), { cors: WEBC.allowed, maxBody: 20e3 });
route('GET', '/api/social', IGR, ({ db, user, query }) => SOC.list(db, user, query));
route('GET', '/api/social/connections', IGR, ({ db, user, req }) => SOC.connections(db, user, publicBase(req)));
route('PUT', '/api/social/settings', IGR, ({ db, user, body }) => SOC.saveSettings(db, user, body));
route('PUT', '/api/social/places/:id', [ADM], ({ db, user, params, body }) => SOC.savePlace(db, user, params.id, body));
route('POST', '/api/social/connect/:platform', [ADM], ({ db, user, params, req }) => {
  const out = SOCNET.start(db, user, params.platform, `${publicBase(req)}/api/social/callback/${String(params.platform).toLowerCase()}`);
  S.audit(db, user, 'SOCIAL_CONNECT', 'social_accounts', null, `Customer Inbox: ${params.platform} sign-in started`);
  return out;
});
route('POST', '/api/social/accounts/:id/disconnect', [ADM], async ({ db, user, params }) => {
  const a = await SOCNET.disconnect(db, params.id);
  S.audit(db, user, 'SOCIAL_DISCONNECT', 'social_accounts', a.id, `Customer Inbox: ${a.platform} disconnected`);
  return { ok: true };
});
// the platform sends the browser back here; as with LazyWait above, the one-time state proves the request
route('GET', '/api/social/callback/:platform', null, async ({ db, params, query }) => {
  let r;
  try { r = await SOCNET.finish(db, params.platform, query); } catch { r = { ok: false, reason: 'error' }; }
  if (r.ok) S.audit(db, db.prepare('SELECT * FROM users WHERE id=?').get(r.user_id), 'SOCIAL_CONNECTED', 'social_accounts', null, `Customer Inbox: ${r.platform} connected`);
  return { redirect: `/#/social/connections?result=${r.ok ? 'ok' : encodeURIComponent(r.reason)}` };
});
route('GET', '/api/social/instagram/webhook', null, ({ query }) => SOC.verifyInstagram(query));
route('POST', '/api/social/instagram/webhook', null, ({ db, body, req }) => SOC.receiveInstagram(db, body, req.headers['x-hub-signature-256']), { raw: true, maxBody: 512 * 1024 });
route('GET', '/api/social/messages/:id/file', IGR, ({ db, user, params }) => SOC.file(db, user, params.id));
route('GET', '/api/social/threads/:id', IGR, ({ db, user, params }) => SOC.thread(db, user, params.id));
route('PUT', '/api/social/threads/:id', IGR, ({ db, user, params, body }) => SOC.update(db, user, params.id, body));
route('POST', '/api/social/threads/:id/reply', IGR, ({ db, user, params, body }) => SOC.reply(db, user, params.id, body));
route('POST', '/api/social/threads/:id/hide', IGR, ({ db, user, params, body }) => SOC.hide(db, user, params.id, body));
route('POST', '/api/social/threads/:id/draft', IGR, ({ db, user, params }) => SOCAI.draftNow(db, user, params.id));
route('GET', '/api/social/knowledge', IGR, ({ db, user }) => SOCK.knowledge(db, user));
route('POST', '/api/social/knowledge', IGR, ({ db, user, body }) => SOCK.saveEntry(db, user, null, body));
route('PUT', '/api/social/knowledge/:id', IGR, ({ db, user, params, body }) => SOCK.saveEntry(db, user, params.id, body));
route('POST', '/api/social/knowledge/:id/check', IGR, ({ db, user, params }) => SOCK.checkEntry(db, user, params.id));
// the public information pages (/info/<subject>): written here, read by anyone and by the AI
route('GET', '/api/social/pages', IGR, ({ db, user }) => SOCP.list(db, user));
route('POST', '/api/social/pages', IGR, ({ db, user, body }) => SOCP.add(db, user, body));
route('POST', '/api/social/pages/fill', IGR, ({ db, user }) => SOCP.fill(db, user));
route('DELETE', '/api/social/pages/:slug', IGR, ({ db, user, params }) => SOCP.remove(db, user, params.slug));
route('PUT', '/api/social/pages/:slug', IGR, ({ db, user, params, body }) => SOCP.save(db, user, params.slug, body));
route('DELETE', '/api/social/knowledge/:id', IGR, ({ db, user, params }) => SOCK.removeEntry(db, user, params.id));
route('GET', '/api/social/results', IGR, ({ db, user, query }) => SOCK.results(db, user, query));
route('POST', '/api/social/results/:id/reviewed', IGR, ({ db, user, params, query }) => SOCK.reviewed(db, user, params.id, query));

// Menu screens: the TVs in the branches that show the menu (src/menuscreens.js). Marketing and the administrator manage
// them; each screen signs in with its own SCREEN login and only reads what it plays.
// After a change to what the screens play, the feed files of the linked TVs are written again (src/mstv.js). The change
// itself is already saved: a file storage that is away only delays the TVs until the minute job writes the files.
const tvFeeds = (fn) => async (ctx) => { const out = await fn(ctx); await TV.publishFeeds(ctx.db).catch((e) => console.error('Menu screens feed files failed:', e.message)); return out; };
route('GET', '/api/menu-screens', IGR, ({ db, user }) => MS.overview(db, user));
// a branch account looks at its own screens (nothing to change there)
route('GET', '/api/menu-screens/mine', ['BRANCH'], ({ db, user }) => MS.mine(db, user));
route('POST', '/api/menu-screens/screens', IGR, ({ db, user, body }) => MS.addScreens(db, user, body));
route('PUT', '/api/menu-screens/screens/:id', IGR, tvFeeds(({ db, user, params, body }) => MS.updateScreen(db, user, params.id, body)));
route('POST', '/api/menu-screens/screens/:id/password', IGR, ({ db, user, params }) => MS.newPassword(db, user, params.id));
route('GET', '/api/menu-screens/screens/:id/slots', IGR, ({ db, user, params }) => MS.listSlots(db, user, params.id));
route('POST', '/api/menu-screens/playlist-many', IGR, tvFeeds(({ db, user, body }) => MS.setPlaylistMany(db, user, body)));
route('POST', '/api/menu-screens/closed-many', IGR, tvFeeds(({ db, user, body }) => MS.setClosedMany(db, user, body)));
route('POST', '/api/menu-screens/default-playlist', IGR, tvFeeds(({ db, user, body }) => MS.setDefaultPlaylist(db, user, body)));
// planning: groups of screens and campaigns (src/msplan.js)
route('GET', '/api/menu-screens/plan', IGR, ({ db, user }) => MSP.plan(db, user));
route('POST', '/api/menu-screens/groups', IGR, tvFeeds(({ db, user, body }) => MSP.saveGroup(db, user, null, body)));
route('PUT', '/api/menu-screens/groups/:id', IGR, tvFeeds(({ db, user, params, body }) => MSP.saveGroup(db, user, params.id, body)));
route('POST', '/api/menu-screens/groups/:id/remove', IGR, tvFeeds(({ db, user, params }) => MSP.removeGroup(db, user, params.id)));
route('POST', '/api/menu-screens/campaigns', IGR, tvFeeds(({ db, user, body }) => MSP.saveCampaign(db, user, null, body)));
route('PUT', '/api/menu-screens/campaigns/:id', IGR, tvFeeds(({ db, user, params, body }) => MSP.saveCampaign(db, user, params.id, body)));
route('POST', '/api/menu-screens/campaigns/:id/switch', IGR, tvFeeds(({ db, user, params, body }) => MSP.switchCampaign(db, user, params.id, body)));
route('POST', '/api/menu-screens/campaigns/:id/remove', IGR, tvFeeds(({ db, user, params }) => MSP.removeCampaign(db, user, params.id)));
// urgent message: a text, a picture or a playlist on chosen screens until an end time (src/msurgent.js)
route('GET', '/api/menu-screens/urgent', IGR, ({ db, user }) => MSU.list(db, user));
route('POST', '/api/menu-screens/urgent', IGR, tvFeeds(({ db, user, body }) => MSU.send(db, user, body)));
route('POST', '/api/menu-screens/urgent/:id/stop', IGR, tvFeeds(({ db, user, params }) => MSU.stop(db, user, params.id)));
// the play log: what the screens showed, where, how many times and for how long (src/msplays.js)
route('GET', '/api/menu-screens/plays', IGR, ({ db, user, query }) => MSL.report(db, user, query));
route('GET', '/api/menu-screens/plays/detail', IGR, ({ db, user, query }) => MSL.detail(db, user, query));
route('POST', '/api/menu-screens/slots', IGR, tvFeeds(({ db, user, body }) => MS.addSlots(db, user, body)));
route('POST', '/api/menu-screens/slots/:id/remove', IGR, tvFeeds(({ db, user, params }) => MS.removeSlot(db, user, params.id)));
route('GET', '/api/menu-screens/playlists', IGR, ({ db, user }) => MS.listPlaylists(db, user));
route('POST', '/api/menu-screens/playlists', IGR, tvFeeds(({ db, user, body }) => MS.savePlaylist(db, user, null, body)));
route('PUT', '/api/menu-screens/playlists/:id', IGR, tvFeeds(({ db, user, params, body }) => MS.savePlaylist(db, user, params.id, body)));
route('GET', '/api/menu-screens/media', IGR, ({ db, user }) => MS.listMedia(db, user));
route('POST', '/api/menu-screens/media', IGR, ({ db, user, body }) => MS.startUpload(db, user, body));
route('POST', '/api/menu-screens/media/:id/parts/:n', IGR, ({ db, user, params, body }) => MS.addPart(db, user, params.id, params.n, body), { maxBody: 4.4e6 });
route('PUT', '/api/menu-screens/media/:id', IGR, ({ db, user, params, body }) => MS.renameMedia(db, user, params.id, body));
route('POST', '/api/menu-screens/media/:id/swap', IGR, tvFeeds(({ db, user, params, body }) => MS.swapMedia(db, user, params.id, body)));
route('POST', '/api/menu-screens/media/:id/remove', IGR, ({ db, user, params }) => MS.removeMedia(db, user, params.id));
route('POST', '/api/menu-screens/screens/:id/link', IGR, ({ db, user, params, body }) => TV.linkTv(db, user, params.id, body));
route('POST', '/api/menu-screens/screens/:id/unlink', IGR, ({ db, user, params }) => TV.unlinkTv(db, user, params.id));
// the app of the TVs: the administrator uploads a new version, and the TVs install it by themselves (src/msapp.js)
route('GET', '/api/menu-screens/app', IGR, ({ db, user }) => MSA.overview(db, user));
route('POST', '/api/menu-screens/app', [ADM], ({ db, user, body }) => MSA.start(db, user, body));
route('POST', '/api/menu-screens/app/:id/parts/:n', [ADM], ({ db, user, params, body }) => MSA.part(db, user, params.id, params.n, body), { maxBody: 4.4e6 });
route('POST', '/api/menu-screens/app/:id/withdraw', [ADM], ({ db, user, params }) => MSA.withdraw(db, user, params.id));
// remote control of a linked TV: what was asked and how it went, a new request, and the last picture of the screen
route('GET', '/api/menu-screens/screens/:id/remote', IGR, ({ db, user, params }) => MSR.remote(db, user, params.id));
route('POST', '/api/menu-screens/screens/:id/commands', IGR, ({ db, user, params, body }) => MSR.ask(db, user, params.id, body));
route('GET', '/api/menu-screens/screens/:id/shot', IGR, ({ db, user, params }) => MSR.shot(db, user, params.id));
route('GET', '/api/screen/feed', [ADM, MKT, 'SCREEN'], ({ db, user, query }) => MS.feed(db, user, query));
route('GET', '/api/screen/media/:key/:n', [ADM, MKT, 'SCREEN'], ({ db, user, params }) => MS.getPart(db, user, params.key, params.n));
// what the website player showed; `quiet`, as below: no open office screen has to look again because of it
route('POST', '/api/screen/plays', ['SCREEN'], ({ db, user, body }) => MSL.fromBrowser(db, user, body), { quiet: true });
// A TV that runs the ERP app (src/mstv.js). It is not signed in as a person: it shows a code, marketing links it, and from
// then on it sends its own key in the Authorization header (`token` below is that key's hash). The calls it repeats are
// GETs, or quiet, so they do not make the open office screens re-check.
route('POST', '/api/tv/pair/start', null, ({ db, body, req }) => TV.pairStart(db, body, ipHash(db, clientIp(req))));
route('GET', '/api/tv/pair/check', null, ({ db, token }) => TV.pairCheck(db, token));
route('GET', '/api/tv/beat', null, ({ db, token, query }) => TV.beat(db, token, query));
// the same report with what the TV played since it last said so
route('POST', '/api/tv/beat', null, ({ db, token, query, body }) => TV.beat(db, token, query, undefined, body), { quiet: true });
route('GET', '/api/tv/feed', null, ({ db, token, query }) => TV.feed(db, token, query));
route('GET', '/api/tv/app', null, ({ db, token }) => TV.appFor(db, token));
route('GET', '/api/tv/links', null, ({ db, token, query }) => TV.links(db, token, query));
route('GET', '/api/tv/media/:key/:n', null, ({ db, token, params }) => TV.mediaPart(db, token, params.key, params.n));
// the TV says how a request went; a picture of its screen comes with it
route('POST', '/api/tv/commands/:id', null, ({ db, token, params, body }) => MSR.report(db, token, params.id, body), { maxBody: 1.2e6 });

// ───── Call Centre: who is calling, orders taken on the phone, missed calls to ring back (src/calls.js) ─────
const CALLR = [CALLS.AGENT, ADM];
const telSeen = (viewed, out) => (viewed ? CALLS.forView(out) : out); // viewing as another person: numbers masked, no addresses
route('POST', '/api/calls/webhook', null, ({ db, body, req }) => CALLS.receive(db, body, req.headers['x-signature']), { raw: true, maxBody: 512 * 1024 }); // the phone system, signed
route('GET', '/api/calls/now', CALLR, ({ db, user, viewed }) => telSeen(viewed, CALLS.live(db, user)));
route('GET', '/api/calls/missed', CALLR, ({ db, user, viewed }) => telSeen(viewed, CALLS.missed(db, user)));
route('GET', '/api/calls/log', CALLR, ({ db, user, query, viewed }) => telSeen(viewed, CALLS.callLog(db, user, query)));
route('POST', '/api/calls', CALLR, ({ db, user, body }) => CALLS.addCall(db, user, body));
route('POST', '/api/calls/:id/note', CALLR, ({ db, user, params, body }) => CALLS.noteCall(db, user, params.id, body));
route('POST', '/api/calls/:id/back', CALLR, ({ db, user, params, body }) => CALLS.ringBack(db, user, params.id, body));
route('POST', '/api/callers/find', CALLR, ({ db, user, body }) => CALLS.caller(db, user, body)); // POST: the number never goes in an address
route('PUT', '/api/callers', CALLR, ({ db, user, body }) => CALLS.saveCaller(db, user, body));
route('GET', '/api/calls/results', [ADM, CFO], ({ db, user, query }) => CALLS.results(db, user, query));
route('GET', '/api/calls/settings', [ADM], ({ db, user }) => CALLS.settings(db, user));
route('PUT', '/api/calls/settings', [ADM], ({ db, user, body }) => CALLS.saveSettings(db, user, body));
route('POST', '/api/calls/extensions', [ADM], ({ db, user, body }) => CALLS.saveExtension(db, user, null, body));
route('PUT', '/api/calls/extensions/:id', [ADM], ({ db, user, params, body }) => CALLS.saveExtension(db, user, params.id, body));
route('GET', '/api/phone-orders/menu', CALLR, ({ db, user }) => CALLS.menu(db, user));
route('GET', '/api/phone-orders', CALLR, ({ db, user, query, viewed }) => telSeen(viewed, CALLS.orders(db, user, query)));
route('POST', '/api/phone-orders', CALLR, ({ db, user, body }) => CALLS.takeOrder(db, user, body));
route('POST', '/api/phone-orders/:id/move', CALLR, ({ db, user, params, body }) => CALLS.moveOrder(db, user, params.id, body));
route('POST', '/api/phone-orders/:id/cancel', CALLR, ({ db, user, params, body }) => CALLS.cancelOrder(db, user, params.id, body));
route('GET', '/api/phone-orders/branch', [BR], ({ db, user, viewed }) => telSeen(viewed, CALLS.branchOrders(db, user)));
route('POST', '/api/phone-orders/:id/till', [BR], ({ db, user, params, body }) => CALLS.inTill(db, user, params.id, body));
route('POST', '/api/phone-orders/:id/refuse', [BR], ({ db, user, params, body }) => CALLS.refuse(db, user, params.id, body));

// Recurring payments: cost centers, expense categories, the register and its due periods (role checks are inside recurring.js)
const RSEE = [ACC, CFO, ADM];
route('GET', '/api/expense-categories', RSEE, ({ db, user }) => RC.listCategories(db, user));
route('POST', '/api/expense-categories', [ADM], ({ db, user, body }) => RC.saveCategory(db, user, null, body));
route('PUT', '/api/expense-categories/:id', [ADM], ({ db, user, params, body }) => RC.saveCategory(db, user, params.id, body));
route('POST', '/api/expense-categories/import', [ADM], ({ db, user, body }) => SUL.importCategories(db, user, body), { maxBody: 1024 * 1024 });
route('GET', '/api/cost-centers', RSEE, ({ db, user, query }) => RC.listCostCenters(db, user, query));
route('PUT', '/api/cost-centers/:id', [ADM], ({ db, user, params, body }) => RC.saveCostCenter(db, user, params.id, body));
route('POST', '/api/cost-centers/import', [ADM], ({ db, user, body }) => RC.importCostCenters(db, user, body), { maxBody: 2.5e6 });
route('GET', '/api/cost-centers/imports', RSEE, ({ db, user }) => RC.listImports(db, user));
route('GET', '/api/cost-centers/imports/:id', RSEE, ({ db, user, params }) => RC.getImport(db, user, params.id));
route('GET', '/api/recurring', RSEE, ({ db, user, query }) => RC.listRecurring(db, user, query));
route('GET', '/api/recurring/options', RSEE, ({ db, user }) => RC.recurringOptions(db, user));
route('PUT', '/api/recurring/settings', [ADM], ({ db, user, body }) => RC.setHorizon(db, user, body));
route('POST', '/api/recurring', FIN, ({ db, user, body }) => RC.createRecurring(db, user, body));
route('POST', '/api/recurring/import', FIN, ({ db, user, body }) => SUL.importRecurring(db, user, body), { maxBody: 1024 * 1024 });
route('GET', '/api/recurring/:id', RSEE, ({ db, user, params }) => { const d = RC.getRecurring(db, user, params.id); d.allocation_template = AL.templateOf(db, d.id); return d; });
route('PUT', '/api/recurring/:id/allocation', FIN, ({ db, user, params, body }) => AL.setTemplate(db, user, params.id, body));
route('PUT', '/api/recurring/:id', FIN, ({ db, user, params, body }) => RC.updateRecurring(db, user, params.id, body));
route('POST', '/api/recurring/:id/active', FIN, ({ db, user, params, body }) => RC.setRecurringActive(db, user, params.id, body));
route('POST', '/api/recurring/:id/submit', FIN, ({ db, user, params, body }) => RC.submitRecurring(db, user, params.id, body));
route('POST', '/api/recurring/:id/due-payments', FIN, ({ db, user, params, body }) => RC.addOccurrence(db, user, params.id, body));
route('GET', '/api/due-payments', RSEE, ({ db, user, query }) => RC.listOccurrences(db, user, query));
route('GET', '/api/due-payments/:id', RSEE, ({ db, user, params }) => { const o = RC.getOccurrence(db, user, params.id); o.allocation = AL.ofOccurrence(db, o); return o; });
route('PUT', '/api/due-payments/:id/allocation', FIN, ({ db, user, params, body }) => AL.setOccurrence(db, user, params.id, body));
route('POST', '/api/due-payments/:id/allocation/reset', FIN, ({ db, user, params }) => AL.resetOccurrence(db, user, params.id));
route('PUT', '/api/due-payments/:id', FIN, ({ db, user, params, body }) => RC.updateOccurrence(db, user, params.id, body));
route('POST', '/api/due-payments/:id/cancel', FIN, ({ db, user, params, body }) => RC.cancelOccurrence(db, user, params.id, body));
route('POST', '/api/due-payments/:id/payments', FIN, ({ db, user, params, body }) => RC.recordPayment(db, user, params.id, body));
route('POST', '/api/due-payment-entries/:id/reverse', [CFO], ({ db, user, params, body }) => RC.reversePayment(db, user, params.id, body));
route('POST', '/api/due-payment-entries/:id/confirm', [CFO], ({ db, user, params }) => RC.confirmPayment(db, user, params.id));
route('PUT', '/api/due-payments/:id/invoice', FIN, ({ db, user, params, body }) => RC.saveInvoice(db, user, params.id, body));
route('POST', '/api/due-payments/:id/invoice/void', FIN, ({ db, user, params, body }) => RC.voidInvoice(db, user, params.id, body));
route('POST', '/api/due-payments/:id/adjustments', [CFO], ({ db, user, params, body }) => RC.addAdjustment(db, user, params.id, body));
route('GET', '/api/change-requests', RSEE, ({ db, user, query }) => RC.listChanges(db, user, query));
route('POST', '/api/change-requests', [ACC], ({ db, user, body }) => RC.requestChange(db, user, body));
route('POST', '/api/change-requests/:id/decide', [CFO], ({ db, user, params, body }) => RC.decideChange(db, user, params.id, body));
route('POST', '/api/change-requests/:id/withdraw', [ACC], ({ db, user, params }) => RC.withdrawChange(db, user, params.id));
route('POST', '/api/finance-files', FIN, ({ db, user, body }) => RC.addFile(db, user, body), { maxBody: 7.5e6 });
route('GET', '/api/finance-files/:id', RSEE, ({ db, user, params }) => RC.getFile(db, user, params.id));
route('POST', '/api/finance-files/:id/remove', FIN, ({ db, user, params, body }) => RC.removeFile(db, user, params.id, body));
// Recurring payments: dashboard, reports, calendar, reminders and alerts — read-only figures added up from the records
route('GET', '/api/pay/dashboard', RSEE, ({ db, user, query }) => PR.dashboard(db, user, query));
route('GET', '/api/pay/weekly', RSEE, ({ db, user, query }) => PR.weekly(db, user, query));
route('GET', '/api/pay/monthly', RSEE, ({ db, user, query }) => PR.monthly(db, user, query));
route('GET', '/api/pay/compare', RSEE, ({ db, user, query }) => PR.compare(db, user, query));
route('GET', '/api/pay/calendar', RSEE, ({ db, user, query }) => PR.calendar(db, user, query));
route('GET', '/api/pay/alerts', RSEE, ({ db, user }) => PR.alerts(db, user));
route('GET', '/api/pay/reminders', RSEE, ({ db, user }) => PR.reminders(db, user));
route('POST', '/api/pay/reminders/read', RSEE, ({ db, user, body }) => PR.markReminders(db, user, body));
// Messages, requests, the bell, the calendar — every signed-in person; each only ever sees their own
route('GET', '/api/people', [], ({ db, user }) => IB.people(db, user));
// E-signatures (src/esign.js): anyone who signs in uploads a document, signs it and asks others to sign; only the people on a document see it
route('GET', '/api/sign/docs', [], ({ db, user }) => ES.list(db, user));
route('POST', '/api/sign/docs', [], ({ db, user, body }) => ES.upload(db, user, body), { maxBody: 4.5e6 });
// Teaching videos in the Help panel (src/helpvideos.js): head-office logins watch them, the administrator uploads them
route('GET', '/api/help/videos', HV.HQ_ROLES, ({ db, user }) => HV.list(db, user));
route('GET', '/api/help/videos/admin', [ADM], ({ db }) => HV.adminList(db));
route('GET', '/api/help/videos/:key/file', HV.HQ_ROLES, ({ db, user, params }) => HV.file(db, user, params.key));
route('POST', '/api/help/videos', [ADM], ({ db, user, body }) => HV.upload(db, user, body), { maxBody: 4.5e6 });
route('DELETE', '/api/help/videos/:key', [ADM], ({ db, user, params }) => HV.remove(db, user, params.key));
route('GET', '/api/sign/docs/:id', [], ({ db, user, params }) => ES.get(db, user, params.id));
route('GET', '/api/sign/docs/:id/file', [], ({ db, user, params }) => ES.file(db, user, params.id));
route('PUT', '/api/sign/docs/:id/pages', [], ({ db, user, params, body }) => ES.setPages(db, user, params.id, body));
route('POST', '/api/sign/docs/:id/sign', [], ({ db, user, params, body, req }) => ES.sign(db, user, params.id, body, { ip: clientIp(req), agent: req.headers['user-agent'] }), { maxBody: 4.5e6 });
route('POST', '/api/sign/docs/:id/ask', [], ({ db, user, params, body }) => ES.ask(db, user, params.id, body));
route('POST', '/api/sign/docs/:id/decline', [], ({ db, user, params, body }) => ES.decline(db, user, params.id, body));
route('POST', '/api/sign/docs/:id/finish', [], ({ db, user, params }) => ES.finish(db, user, params.id));
route('POST', '/api/sign/docs/:id/cancel', [], ({ db, user, params, body }) => ES.cancel(db, user, params.id, body));
route('GET', '/api/sign/marks/:id/image', [], ({ db, user, params }) => ES.markImage(db, user, params.id));
route('GET', '/api/sign/me/signature', [], ({ db, user }) => ES.savedImage(db, user));
route('PUT', '/api/sign/me/signature', [], ({ db, user, body }) => ES.saveSignature(db, user, body), { maxBody: 1e6 });
route('DELETE', '/api/sign/me/signature', [], ({ db, user }) => ES.removeSignature(db, user));
// the company's stamps: kept by the administrator, placed by the people allowed
route('GET', '/api/sign/stamps', [], ({ db, user }) => ES.stamps(db, user));
route('POST', '/api/sign/stamps', ['ADMIN'], ({ db, user, body }) => ES.addStamp(db, user, body), { maxBody: 2e6 });
route('PUT', '/api/sign/stamps/:id', ['ADMIN'], ({ db, user, params, body }) => ES.setStamp(db, user, params.id, body));
route('DELETE', '/api/sign/stamps/:id', ['ADMIN'], ({ db, user, params }) => ES.removeStamp(db, user, params.id));
route('GET', '/api/sign/stamps/:id/image', [], ({ db, user, params }) => ES.stampImage(db, user, params.id));
route('GET', '/api/counts', [], ({ db, user }) => N.counts(db, user));
route('GET', '/api/notifications', [], ({ db, user, query }) => N.listNotifications(db, user, query));
route('POST', '/api/notifications/read', [], ({ db, user, body }) => N.markRead(db, user, body));
route('GET', '/api/me/contact', [], ({ db, user }) => N.getMyContact(db, user));
route('PUT', '/api/me/contact', [], ({ db, user, body }) => N.saveMyContact(db, user, body));
route('GET', '/api/inbox', [], ({ db, user, query }) => IB.listThreads(db, user, query));
route('POST', '/api/inbox', [], ({ db, user, body }) => IB.createThread(db, user, body));
route('GET', '/api/inbox/:id', [], ({ db, user, params }) => IB.getThread(db, user, params.id));
route('POST', '/api/inbox/:id/reply', [], ({ db, user, params, body }) => IB.reply(db, user, params.id, body));
route('POST', '/api/inbox/:id/forward', [], ({ db, user, params, body }) => IB.forward(db, user, params.id, body));
route('POST', '/api/inbox/:id/take', [], ({ db, user, params }) => IB.take(db, user, params.id));
route('POST', '/api/inbox/:id/status', [], ({ db, user, params, body }) => IB.setStatus(db, user, params.id, body));
route('POST', '/api/inbox/:id/archive', [], ({ db, user, params, body }) => IB.setArchived(db, user, params.id, body));
// Built-in email (IMAP/SMTP): everyone's own mailbox, and shared mailboxes the administrator assigns.
route('GET', '/api/mail/accounts', [], ({ db, user }) => ML.myAccounts(db, user));
route('GET', '/api/mail/shared', [ADM], ({ db, user }) => ML.sharedAccounts(db, user));
route('POST', '/api/mail/accounts', [], ({ db, user, body }) => ML.saveAccount(db, user, body));
route('POST', '/api/mail/accounts/test', [], ({ db, user, body }) => ML.testSettings(db, user, body));
route('PUT', '/api/mail/accounts/:id', [], ({ db, user, params, body }) => ML.saveAccount(db, user, body, params.id));
route('POST', '/api/mail/accounts/:id/test', [], ({ db, user, params, body }) => ML.testSettings(db, user, body, params.id));
route('POST', '/api/mail/accounts/:id/remove', [], ({ db, user, params }) => ML.removeAccount(db, user, params.id));
route('GET', '/api/mail/:id/messages', [], ({ db, user, params, query }) => ML.listMessages(db, user, params.id, query));
route('GET', '/api/mail/:id/message', [], ({ db, user, params, query }) => ML.getMessage(db, user, params.id, query));
route('GET', '/api/mail/:id/attachment', [], ({ db, user, params, query }) => ML.getAttachment(db, user, params.id, query));
route('POST', '/api/mail/:id/flags', [], ({ db, user, params, body }) => ML.setFlags(db, user, params.id, body));
route('POST', '/api/mail/:id/move', [], ({ db, user, params, body }) => ML.moveMessages(db, user, params.id, body));
route('POST', '/api/mail/:id/send', [], ({ db, user, params, body }) => ML.send(db, user, params.id, body), { maxBody: 4.4e6 });
route('POST', '/api/mail/:id/draft', [], ({ db, user, params, body }) => ML.saveDraft(db, user, params.id, body), { maxBody: 4.4e6 });
// Permissions tree: tasks, sub-tasks and the people on them (src/permtree.js)
route('GET', '/api/admin/permissions', [ADM], ({ db }) => PT.tree(db));
route('POST', '/api/admin/permissions/nodes', [ADM], ({ db, user, body }) => PT.addNode(db, user, body));
route('PUT', '/api/admin/permissions/nodes/:id', [ADM], ({ db, user, params, body }) => PT.updateNode(db, user, params.id, body));
route('PUT', '/api/admin/permissions/nodes/:id/members', [ADM], ({ db, user, params, body }) => PT.setMembers(db, user, params.id, body));
route('GET', '/api/teams', [ADM], ({ db, user }) => IB.listTeams(db, user));
route('POST', '/api/teams', [ADM], ({ db, user, body }) => IB.saveTeam(db, user, null, body));
route('PUT', '/api/teams/:id', [ADM], ({ db, user, params, body }) => IB.saveTeam(db, user, Number(params.id), body));
route('GET', '/api/calendar', [], ({ db, user, query }) => CA.listRange(db, user, query));
route('POST', '/api/calendar', [], ({ db, user, body }) => CA.createEvent(db, user, body));
route('GET', '/api/calendar/:id', [], ({ db, user, params }) => CA.getEvent(db, user, params.id));
route('PUT', '/api/calendar/:id', [], ({ db, user, params, body }) => CA.updateEvent(db, user, params.id, body));
route('POST', '/api/calendar/:id/delete', [], ({ db, user, params }) => CA.removeEvent(db, user, params.id));
route('POST', '/api/calendar/:id/respond', [], ({ db, user, params, body }) => CA.respond(db, user, params.id, body));
// WhatsApp: the administrator's page, and the two addresses Meta calls (no sign-in; the call itself is signed)
route('GET', '/api/whatsapp', [ADM], ({ db, user }) => WA.getStatus(db, user));
route('PUT', '/api/whatsapp', [ADM], ({ db, user, body }) => WA.saveSettings(db, user, body));
route('POST', '/api/whatsapp/test', [ADM], ({ db, user }) => WA.sendTest(db, user));
route('GET', '/api/whatsapp/webhook', null, ({ query }) => WA.verifyHook(query));
route('POST', '/api/whatsapp/webhook', null, ({ db, body, req }) => WA.receiveHook(db, body, req.headers['x-hub-signature-256']), { raw: true, maxBody: 512 * 1024 });

// Schedules (administrator only; checked again inside schedules.js)
const SCHED = [ADM, 'HR_MANAGER']; // who makes the schedules
route('GET', '/api/schedules', SCHED, ({ db, user, query }) => SC.listSchedules(db, user, query));
route('GET', '/api/schedules/build/options', SCHED, ({ db, user, query }) => SB.buildOptions(db, user, query));
route('POST', '/api/schedules/build', SCHED, ({ db, user, body }) => SB.buildSchedule(db, user, body));
route('POST', '/api/schedules/:id/start', SCHED, ({ db, user, params }) => SC.startUsing(db, user, params.id));
route('POST', '/api/schedules/import', SCHED, ({ db, user, body }) => SC.importSchedule(db, user, body), { maxBody: 4 * 1024 * 1024 });
route('GET', '/api/schedules/:id', SCHED, ({ db, user, params }) => SC.getSchedule(db, user, params.id));
route('PUT', '/api/schedules/:id', SCHED, ({ db, user, params, body }) => SC.saveSettings(db, user, params.id, body));
route('GET', '/api/schedules/:id/changes', SCHED, ({ db, user, params }) => SC.listChanges(db, user, params.id));
route('PUT', '/api/schedules/:id/day', SCHED, ({ db, user, params, body }) => SC.saveDay(db, user, params.id, body));
route('POST', '/api/schedules/:id/people', SCHED, ({ db, user, params, body }) => SC.addPerson(db, user, params.id, body));
route('POST', '/api/schedules/:id/people/remove', SCHED, ({ db, user, params, body }) => SC.removePerson(db, user, params.id, body));
route('POST', '/api/schedules/:id/archive', SCHED, ({ db, user, params, body }) => SC.setArchived(db, user, params.id, body));
// Staff list (administrator only; the role is checked again inside staff.js)
route('GET', '/api/staff', SCHED, ({ db, user, query }) => ST.listStaff(db, user, query));
route('GET', '/api/staff/options', SCHED, ({ db, user }) => ST.staffOptions(db, user));
route('GET', '/api/staff/imports', [ADM], ({ db, user }) => ST.listImports(db, user));
route('POST', '/api/staff/import', [ADM], ({ db, user, body }) => ST.importStaff(db, user, body), { maxBody: 2 * 1024 * 1024 });
route('GET', '/api/staff/check', SCHED, ({ db, user }) => SF.factsCheck(db, user));
route('GET', '/api/staff/places', SCHED, ({ db, user }) => SF.listPlaces(db, user));
route('GET', '/api/staff/place', SCHED, ({ db, user, query }) => SF.getPlace(db, user, query.ref));
route('PUT', '/api/staff/place', SCHED, ({ db, user, query, body }) => SF.savePlace(db, user, query.ref, body));
route('GET', '/api/staff/rules', SCHED, ({ db, user }) => SF.getRules(db, user));
route('PUT', '/api/staff/rules', SCHED, ({ db, user, body }) => SF.saveRules(db, user, body));
route('POST', '/api/staff/questions', SCHED, ({ db, user, body }) => SF.addItem(db, user, body));
route('POST', '/api/staff/questions/:id', SCHED, ({ db, user, params, body }) => SF.closeItem(db, user, params.id, body));
route('POST', '/api/staff/facts/import', [ADM], ({ db, user, body }) => SF.importFacts(db, user, body), { maxBody: 3 * 1024 * 1024 });
route('GET', '/api/staff/:id/facts', SCHED, ({ db, user, params }) => SF.getFacts(db, user, params.id));
route('PUT', '/api/staff/:id/facts', SCHED, ({ db, user, params, body }) => SF.saveFacts(db, user, params.id, body));
route('POST', '/api/staff', [ADM], ({ db, user, body }) => ST.createStaff(db, user, body));
route('GET', '/api/staff/:id', SCHED, ({ db, user, params }) => ST.getStaff(db, user, params.id));
route('PUT', '/api/staff/:id', [ADM], ({ db, user, params, body }) => ST.updateStaff(db, user, params.id, body));
route('POST', '/api/staff/:id/leave', [ADM], ({ db, user, params, body }) => ST.markLeft(db, user, params.id, body));
route('POST', '/api/staff/:id/return', [ADM], ({ db, user, params, body }) => ST.returnStaff(db, user, params.id, body));

// HR. Most routes are open to every signed-in person: what each one may see or do is checked inside hr*.js
// (their own file, their team as a direct manager, or everything for HR; pay only for HR, accounts and the CFO).
const EVERYONE = [];
// me: clocking in, my attendance, leave, payslips, advances, letters
route('GET', '/api/hr/me/today', EVERYONE, ({ db, user }) => HT.myToday(db, user));
route('POST', '/api/hr/me/punch', EVERYONE, ({ db, user, body }) => HT.punch(db, user, body), { maxBody: 3 * 1024 * 1024 });
// shift swaps: ask a colleague, the colleague answers, a manager approves; only then the schedule changes
route('GET', '/api/hr/me/swaps', EVERYONE, ({ db, user }) => SW.mine(db, user));
route('GET', '/api/hr/me/swaps/options', EVERYONE, ({ db, user, query }) => SW.options(db, user, query));
route('POST', '/api/hr/me/swaps', EVERYONE, ({ db, user, body }) => SW.ask(db, user, body));
route('POST', '/api/hr/swaps/:id/answer', EVERYONE, ({ db, user, params, body }) => SW.answer(db, user, params.id, body));
route('POST', '/api/hr/swaps/:id/decide', EVERYONE, ({ db, user, params, body }) => SW.decide(db, user, params.id, body));
route('POST', '/api/hr/swaps/:id/cancel', EVERYONE, ({ db, user, params }) => SW.cancel(db, user, params.id));
route('GET', '/api/hr/attendance', EVERYONE, ({ db, user, query }) => HT.myAttendance(db, user, query));
route('GET', '/api/hr/punches', EVERYONE, ({ db, user, query }) => HT.dayPunches(db, user, query));
route('GET', '/api/hr/punches/:id/selfie', EVERYONE, ({ db, user, params }) => HT.getSelfie(db, user, params.id));
route('POST', '/api/hr/fixes', EVERYONE, ({ db, user, body }) => HT.askFix(db, user, body));
route('GET', '/api/hr/leave', EVERYONE, ({ db, user, query }) => HT.myLeave(db, user, query));
route('POST', '/api/hr/leave', EVERYONE, ({ db, user, body }) => HT.askLeave(db, user, body), { maxBody: HR_FILE_BODY });
route('GET', '/api/hr/leave/:id/document', EVERYONE, ({ db, user, params }) => HT.getLeaveDoc(db, user, params.id));
route('GET', '/api/hr/leave-types', EVERYONE, ({ db, user }) => HT.leaveTypes(db, user));
route('GET', '/api/hr/holidays', EVERYONE, ({ db, user, query }) => HT.listHolidays(db, user, query));
route('GET', '/api/hr/me/payslips', EVERYONE, ({ db, user }) => HP.myPayslips(db, user));
route('GET', '/api/hr/payslip', EVERYONE, ({ db, user, query }) => HP.payslip(db, user, query));
route('GET', '/api/hr/me/advances', EVERYONE, ({ db, user }) => HP.myAdvances(db, user));
route('POST', '/api/hr/advances', EVERYONE, ({ db, user, body }) => HP.askAdvance(db, user, body));
route('GET', '/api/hr/me/letters', EVERYONE, ({ db, user }) => HP.myLetters(db, user));
route('POST', '/api/hr/letters', EVERYONE, ({ db, user, body }) => HP.askLetter(db, user, body));
route('GET', '/api/hr/letters/:id', EVERYONE, ({ db, user, params }) => HP.getLetter(db, user, params.id));
// performance reviews and written warnings: HR and the direct manager; the person opens only the warnings addressed to them
route('GET', '/api/hr/reviews', EVERYONE, ({ db, user }) => HRV.list(db, user));
route('GET', '/api/hr/reviews/person/:id', EVERYONE, ({ db, user, params }) => HRV.getPerson(db, user, params.id));
route('POST', '/api/hr/reviews', EVERYONE, ({ db, user, body }) => HRV.addReview(db, user, body));
route('GET', '/api/hr/reviews/:id', EVERYONE, ({ db, user, params }) => HRV.getReview(db, user, params.id));
route('PUT', '/api/hr/reviews/:id', EVERYONE, ({ db, user, params, body }) => HRV.saveReview(db, user, params.id, body));
route('GET', '/api/hr/me/warnings', EVERYONE, ({ db, user }) => HRV.myWarnings(db, user));
route('POST', '/api/hr/warnings', EVERYONE, ({ db, user, body }) => HRV.issueWarning(db, user, body));
route('GET', '/api/hr/warnings/:id', EVERYONE, ({ db, user, params }) => HRV.getWarning(db, user, params.id));
route('POST', '/api/hr/warnings/:id/read', EVERYONE, ({ db, user, params }) => HRV.confirmRead(db, user, params.id));
route('POST', '/api/hr/warnings/:id/withdraw', EVERYONE, ({ db, user, params, body }) => HRV.withdrawWarning(db, user, params.id, body));
// requests: leave, fixes, overtime, advances, letters — manager, then HR (then the CFO for big advances)
// the best branch and the best employee of a month: HR chooses, everyone sees the result on the first screen
route('GET', '/api/hr/awards', ['HR_MANAGER', ADM], ({ db, user, query }) => AW.page(db, user, query));
route('POST', '/api/hr/awards', ['HR_MANAGER'], ({ db, user, body }) => AW.give(db, user, body));
route('POST', '/api/hr/awards/:id/withdraw', ['HR_MANAGER'], ({ db, user, params, body }) => AW.withdraw(db, user, params.id, body));
route('GET', '/api/awards', EVERYONE, ({ db }) => AW.latest(db));
route('GET', '/api/hr/requests', EVERYONE, ({ db, user, query }) => HRC.listRequests(db, user, query));
route('GET', '/api/hr/requests/:id', EVERYONE, ({ db, user, params }) => HRC.getRequest(db, user, params.id));
route('POST', '/api/hr/requests/:id/decide', EVERYONE, ({ db, user, params, body }) => HRC.decideRequest(db, user, params.id, body));
route('POST', '/api/hr/requests/:id/cancel', EVERYONE, ({ db, user, params, body }) => HRC.cancelRequest(db, user, params.id, body));
route('POST', '/api/hr/overtime', EVERYONE, ({ db, user, body }) => HT.planOvertime(db, user, body));
// HR and managers
route('GET', '/api/hr/home', EVERYONE, ({ db, user }) => HP.hrHome(db, user));
route('GET', '/api/hr/board', EVERYONE, ({ db, user, query }) => HT.board(db, user, query));
route('GET', '/api/hr/reports/attendance', EVERYONE, ({ db, user, query }) => HP.attendanceReport(db, user, query));
route('GET', '/api/hr/people', EVERYONE, ({ db, user, query }) => HRC.listEmployees(db, user, query));
route('GET', '/api/hr/people/:id', EVERYONE, ({ db, user, params }) => HRC.getEmployee(db, user, params.id));
route('GET', '/api/hr/people/:id/photo', EVERYONE, ({ db, user, params }) => HRC.getPhoto(db, user, params.id));
route('PUT', '/api/hr/people/:id/photo', ['HR_MANAGER'], ({ db, user, params, body }) => HRC.setPhoto(db, user, params.id, body), { maxBody: 3 * 1024 * 1024 });
route('DELETE', '/api/hr/people/:id/photo', ['HR_MANAGER'], ({ db, user, params }) => HRC.removePhoto(db, user, params.id));
route('PUT', '/api/hr/people/:id', ['HR_MANAGER', ADM], ({ db, user, params, body }) => HRC.saveProfile(db, user, params.id, body));
route('GET', '/api/hr/pay-upload', ['HR_MANAGER'], ({ db, user }) => HPU.payForm(db, user));
route('POST', '/api/hr/pay-upload', ['HR_MANAGER'], ({ db, user, body }) => HPU.importPay(db, user, body), { maxBody: 2 * 1024 * 1024 });
route('POST', '/api/hr/people/:id/salary', ['HR_MANAGER'], ({ db, user, params, body }) => HRC.addSalary(db, user, params.id, body));
route('POST', '/api/hr/people/:id/login', ['HR_MANAGER', ADM], ({ db, user, params, body }) => HRC.linkLogin(db, user, params.id, body));
route('DELETE', '/api/hr/people/:id/login/:uid', ['HR_MANAGER', ADM], ({ db, user, params }) => HRC.unlinkLogin(db, user, params.id, params.uid));
route('GET', '/api/hr/logins', ['HR_MANAGER', ADM], ({ db, user }) => HRC.linkableLogins(db, user));
route('POST', '/api/hr/people/:id/documents', EVERYONE, ({ db, user, params, body }) => HRC.addDocument(db, user, params.id, body), { maxBody: HR_FILE_BODY });
route('GET', '/api/hr/documents/:id', EVERYONE, ({ db, user, params }) => HRC.getDocument(db, user, params.id));
route('POST', '/api/hr/documents/:id', ['HR_MANAGER'], ({ db, user, params, body }) => HRC.decideDocument(db, user, params.id, body));
route('GET', '/api/hr/custody', ['HR_MANAGER', ADM, CFO, ACC], ({ db, user }) => HCU.listCustody(db, user));
route('POST', '/api/hr/people/:id/custody', ['HR_MANAGER'], ({ db, user, params, body }) => HCU.addCustody(db, user, params.id, body));
route('POST', '/api/hr/custody/:id/cancel', ['HR_MANAGER'], ({ db, user, params, body }) => HCU.cancelCustody(db, user, params.id, body));
route('GET', '/api/hr/expiring', ['HR_MANAGER', ADM, CFO, ACC], ({ db, user, query }) => HRC.expiringDocuments(db, user, query));
route('GET', '/api/hr/sites', ['HR_MANAGER', ADM], ({ db, user }) => HRC.listSites(db, user));
route('PUT', '/api/hr/sites', ['HR_MANAGER', ADM], ({ db, user, body }) => HRC.saveSite(db, user, body));
route('GET', '/api/hr/phones', ['HR_MANAGER'], ({ db, user }) => HRC.pendingDevices(db, user));
route('POST', '/api/hr/phones/:id', ['HR_MANAGER'], ({ db, user, params, body }) => HRC.decideDevice(db, user, params.id, body));
route('GET', '/api/hr/settings', ['HR_MANAGER', ADM, CFO, ACC], ({ db, user }) => HRC.getSettings(db, user));
route('PUT', '/api/hr/settings', ['HR_MANAGER'], ({ db, user, body }) => HRC.saveSettings(db, user, body));
route('POST', '/api/hr/leave-types', ['HR_MANAGER'], ({ db, user, body }) => HT.saveLeaveType(db, user, null, body));
route('PUT', '/api/hr/leave-types/:id', ['HR_MANAGER'], ({ db, user, params, body }) => HT.saveLeaveType(db, user, params.id, body));
route('PUT', '/api/hr/leave-opening', ['HR_MANAGER'], ({ db, user, body }) => HT.setOpening(db, user, body));
route('POST', '/api/hr/holidays', ['HR_MANAGER'], ({ db, user, body }) => HT.saveHolidays(db, user, body));
route('DELETE', '/api/hr/holidays/:day', ['HR_MANAGER'], ({ db, user, params }) => HT.removeHoliday(db, user, params.day));
route('GET', '/api/hr/months', ['HR_MANAGER', ADM, CFO, ACC], ({ db, user, query }) => HT.monthStatus(db, user, query));
route('POST', '/api/hr/months/close', ['HR_MANAGER'], ({ db, user, body }) => HT.closeMonth(db, user, body));
route('POST', '/api/hr/months/reopen', ['HR_MANAGER'], ({ db, user, body }) => HT.reopenMonth(db, user, body));
route('GET', '/api/hr/reports/headcount', ['HR_MANAGER', ADM, CFO, ACC], ({ db, user, query }) => HP.headcount(db, user, query));
route('GET', '/api/hr/reports/leave', ['HR_MANAGER', ADM, CFO, ACC], ({ db, user }) => HP.leaveReport(db, user));
// payroll, advances, end of service (HR, accounts and the CFO)
const PAYR = ['HR_MANAGER', ACC, CFO];
route('GET', '/api/hr/payroll', PAYR, ({ db, user }) => HP.listPayruns(db, user));
route('POST', '/api/hr/payroll', ['HR_MANAGER'], ({ db, user, body }) => HP.createRun(db, user, body));
route('GET', '/api/hr/payroll/bank-test', ['HR_MANAGER'], ({ db, user, query }) => HP.bankTest(db, user, query));
route('GET', '/api/hr/payroll/month', PAYR, ({ db, user, query }) => HP.payMonth(db, user, query));
route('GET', '/api/hr/payroll/:id', PAYR, ({ db, user, params }) => HP.getPayrun(db, user, params.id));
route('POST', '/api/hr/payroll/:id/recalc', ['HR_MANAGER'], ({ db, user, params, body }) => HP.recalcRun(db, user, params.id, body));
route('POST', '/api/hr/payroll/:id/items', ['HR_MANAGER'], ({ db, user, params, body }) => HP.addItem(db, user, params.id, body));
route('POST', '/api/hr/payroll/:id/items/paste', ['HR_MANAGER'], ({ db, user, params, body }) => HP.addItems(db, user, params.id, body));
route('POST', '/api/hr/payroll/:id/late', ['HR_MANAGER'], ({ db, user, params, body }) => HP.setLate(db, user, params.id, body));
route('DELETE', '/api/hr/payroll/:id/items/:item', ['HR_MANAGER'], ({ db, user, params }) => HP.removeItem(db, user, params.id, params.item));
route('GET', '/api/hr/pay-sources', PAYR, ({ db }) => require('./paysource').paySources(db));
route('POST', '/api/hr/payroll/:id/step', PAYR, ({ db, user, params, body }) => HP.stepRun(db, user, params.id, body));
route('GET', '/api/hr/payroll/:id/bank-file', PAYR, ({ db, user, params, query }) => HP.bankFile(db, user, params.id, query));
route('GET', '/api/hr/reports/payroll', PAYR, ({ db, user, query }) => HP.payrollCost(db, user, query));
route('GET', '/api/hr/advances', PAYR, ({ db, user }) => HP.listAdvances(db, user));
route('POST', '/api/hr/advances/:id/pay', ['HR_MANAGER', ACC], ({ db, user, params, body }) => HP.payAdvance(db, user, params.id, body));
route('POST', '/api/hr/advances/:id/pause', ['HR_MANAGER'], ({ db, user, params, body }) => HP.pauseAdvance(db, user, params.id, body));
route('GET', '/api/hr/eosb', PAYR, ({ db, user }) => HP.eosbReport(db, user));
route('GET', '/api/hr/settlements', PAYR, ({ db, user }) => HP.listSettlements(db, user));
route('POST', '/api/hr/people/:id/settlement-preview', ['HR_MANAGER'], ({ db, user, params, body }) => HP.settlementPreview(db, user, params.id, body));
route('POST', '/api/hr/people/:id/settlement', ['HR_MANAGER'], ({ db, user, params, body }) => HP.createSettlement(db, user, params.id, body));
route('POST', '/api/hr/settlements/:id', PAYR, ({ db, user, params, body }) => HP.stepSettlement(db, user, params.id, body));
// Bank statement: import, matching and monthly reconciliation (role checks are repeated inside bank.js)
route('GET', '/api/bank/accounts', RSEE, ({ db, user }) => BK.listAccounts(db, user));
route('POST', '/api/bank/accounts', [CFO], ({ db, user, body }) => BK.saveAccount(db, user, null, body));
route('PUT', '/api/bank/accounts/:id', [CFO], ({ db, user, params, body }) => BK.saveAccount(db, user, params.id, body));
route('POST', '/api/bank/import', FIN, ({ db, user, body }) => BK.importStatement(db, user, body), { maxBody: 4e6 });
route('GET', '/api/bank/imports', RSEE, ({ db, user }) => BK.listImports(db, user));
route('GET', '/api/bank/imports/:id', RSEE, ({ db, user, params }) => BK.getImport(db, user, params.id));
route('GET', '/api/bank/lines', RSEE, ({ db, user, query }) => BK.listLines(db, user, query));
route('POST', '/api/bank/lines', FIN, ({ db, user, body }) => BK.addLine(db, user, body));
route('GET', '/api/bank/lines/:id', RSEE, ({ db, user, params, query }) => BK.getLine(db, user, params.id, query));
route('POST', '/api/bank/lines/:id/match', FIN, ({ db, user, params, body }) => BK.matchLine(db, user, params.id, body));
route('POST', '/api/bank/lines/:id/aside', FIN, ({ db, user, params, body }) => BK.setAside(db, user, params.id, body));
route('POST', '/api/bank/lines/:id/void', [CFO], ({ db, user, params, body }) => BK.voidLine(db, user, params.id, body));
route('POST', '/api/bank/matches/:id/undo', FIN, ({ db, user, params, body }) => BK.undoMatch(db, user, params.id, body));
route('POST', '/api/bank/lines/:id/match-request', FIN, ({ db, user, params, body }) => BK.matchRequest(db, user, params.id, body));
route('POST', '/api/bank/lines/:id/unmatch-request', FIN, ({ db, user, params, body }) => BK.undoRequestMatch(db, user, params.id, body));
route('POST', '/api/bank/lines/:id/match-customer', FIN, ({ db, user, params, body }) => BK.matchCustomer(db, user, params.id, body));
route('POST', '/api/bank/receipts/:id/undo', FIN, ({ db, user, params, body }) => BK.undoCustomerMatch(db, user, params.id, body));
route('GET', '/api/bank/transfers', RSEE, ({ db, user, query }) => BL.listTransfers(db, user, query));
route('POST', '/api/bank/transfers/find', FIN, ({ db, user }) => ({ paired: BL.linkTransfers(db, user) }));
route('POST', '/api/bank/transfers', FIN, ({ db, user, body }) => BL.pairByHand(db, user, body));
route('POST', '/api/bank/transfers/:id/undo', FIN, ({ db, user, params, body }) => BL.undoTransfer(db, user, params.id, body));
route('POST', '/api/bank/lines/:id/match-fee', FIN, ({ db, user, params, body }) => BL.matchFee(db, user, params.id, body));
route('GET', '/api/bank/reconciliation', RSEE, ({ db, user, query }) => BK.reconciliation(db, user, query));
route('POST', '/api/bank/reconciliation/close', [CFO], ({ db, user, body }) => BK.closeMonth(db, user, body));
route('POST', '/api/bank/reconciliation/reopen', [CFO], ({ db, user, body }) => BK.reopenMonth(db, user, body));
route('POST', '/api/finance/requests/:id/paid', [CFO], ({ db, user, params, body }) => F.markPaid(db, user, params.id, body));
// Maintenance — role checks are repeated inside maintenance.js (location scoping, supervisor-only actions)
const ANY = [BR, MGR, DRV, SUP, TEC, ACC, CFO];
const REQ = [BR, MGR, DRV, SUP];
const SEE = [SUP, ACC, CFO];
route('GET', '/api/maint/meta', ANY, ({ db, user }) => M.meta(db, user));
route('GET', '/api/maint/home', SEE, ({ db, user }) => M.supervisorHome(db, user));
route('GET', '/api/maint/jobs', ANY, ({ db, user, query }) => M.listJobs(db, user, query));
route('POST', '/api/maint/jobs', REQ, ({ db, user, body }) => M.createJob(db, user, body), { maxBody: 3e6 });   // with a voice note
route('GET', '/api/maint/jobs/:id/voice', ANY, ({ db, user, params }) => M.getVoice(db, user, params.id));
// photos and videos: also open to an employee for the problem they reported from a label (checked in maintmedia.js)
route('POST', '/api/maint/jobs/:id/media', EVERYONE, ({ db, user, params, body }) => MM.start(db, user, params.id, body));
route('POST', '/api/maint/media/:id/parts/:n', EVERYONE, ({ db, user, params, body }) => MM.addPart(db, user, params.id, params.n, body), { maxBody: 4.4e6 });
route('GET', '/api/maint/media/:id/:n', EVERYONE, ({ db, user, params }) => MM.getPart(db, user, params.id, params.n));
route('POST', '/api/maint/media/:id/remove', EVERYONE, ({ db, user, params }) => MM.remove(db, user, params.id));
route('GET', '/api/maint/jobs/:id', ANY, ({ db, user, params }) => M.getJob(db, user, params.id));
route('PUT', '/api/maint/jobs/:id', [SUP], ({ db, user, params, body }) => M.updateJob(db, user, params.id, body));
route('POST', '/api/maint/jobs/:id/note', [BR, MGR, DRV, SUP, TEC], ({ db, user, params, body }) => M.addNote(db, user, params.id, body));
route('POST', '/api/maint/jobs/:id/start', [SUP, TEC], ({ db, user, params }) => M.startJob(db, user, params.id));
route('POST', '/api/maint/jobs/:id/done', [SUP, TEC], ({ db, user, params, body }) => M.finishJob(db, user, params.id, body));
route('POST', '/api/maint/jobs/:id/close', [SUP], ({ db, user, params, body }) => M.closeJob(db, user, params.id, body));
route('POST', '/api/maint/jobs/:id/send-back', [SUP], ({ db, user, params, body }) => M.sendBack(db, user, params.id, body));
route('POST', '/api/maint/jobs/:id/reject', [SUP], ({ db, user, params, body }) => M.rejectJob(db, user, params.id, body));
route('POST', '/api/maint/jobs/:id/cancel', REQ, ({ db, user, params, body }) => M.cancelJob(db, user, params.id, body));
route('GET', '/api/maint/jobs/:id/paid', [ACC], ({ db, user, params }) => M.paidChoices(db, user, params.id));
route('PUT', '/api/maint/jobs/:id/paid', [ACC], ({ db, user, params, body }) => M.setJobPaid(db, user, params.id, body));
route('PUT', '/api/maint/jobs/:id/cost', [SUP, ACC], ({ db, user, params, body }) => M.setJobCost(db, user, params.id, body));
route('GET', '/api/maint/part-items', [SUP], ({ db, user }) => M.partItems(db, user));
route('POST', '/api/maint/jobs/:id/parts', [SUP], ({ db, user, params, body }) => M.issueParts(db, user, params.id, body));
route('POST', '/api/maint/jobs/:id/check', [ACC], ({ db, user, params, body }) => M.checkJobBill(db, user, params.id, body));
route('GET', '/api/maint/schedules', SEE, ({ db, user }) => M.listSchedules(db, user));
route('POST', '/api/maint/schedules', [SUP], ({ db, user, body }) => M.saveSchedule(db, user, null, body));
route('PUT', '/api/maint/schedules/:id', [SUP], ({ db, user, params, body }) => M.saveSchedule(db, user, params.id, body));
route('GET', '/api/maint/documents', SEE, ({ db, user }) => M.listDocuments(db, user));
route('POST', '/api/maint/documents', [SUP], ({ db, user, body }) => M.saveDocument(db, user, null, body));
route('PUT', '/api/maint/documents/:id', [SUP], ({ db, user, params, body }) => M.saveDocument(db, user, params.id, body));
route('POST', '/api/maint/documents/:id/renew', [SUP], ({ db, user, params, body }) => M.renewDocument(db, user, params.id, body));
route('POST', '/api/maint/documents/:id/job', [SUP], ({ db, user, params, body }) => M.renewalJob(db, user, params.id, body));
// the equipment register (src/assets.js): each place sees its own; the supervisor, accounts, CFO and administrator all
route('GET', '/api/maint/assets', [...ANY, ADM], ({ db, user }) => AS.listAssets(db, user));
route('GET', '/api/maint/assets/register', [SUP, ACC, CFO, ADM], ({ db, user }) => AS.register(db, user));
route('GET', '/api/maint/assets/find', [...ANY, ADM], ({ db, user, query }) => AS.findByCode(db, user, query.code, query.any === '1'));
route('POST', '/api/maint/assets/labels', [SUP], ({ db, user, body }) => AS.labels(db, user, body));
route('GET', '/api/maint/assets/:id/scan', EVERYONE, ({ db, user, params }) => AS.scanView(db, user, params.id));
route('POST', '/api/maint/assets/:id/report', EVERYONE, ({ db, user, params, body }) => AS.reportProblem(db, user, params.id, body), { maxBody: 3e6 });
route('GET', '/api/maint/assets/:id', [...ANY, ADM], ({ db, user, params }) => AS.getAsset(db, user, params.id));
route('POST', '/api/maint/assets/:id/move', [SUP], ({ db, user, params, body }) => AS.moveAsset(db, user, params.id, body));
route('POST', '/api/maint/assets/:id/status', [SUP], ({ db, user, params, body }) => AS.changeStatus(db, user, params.id, body));
route('POST', '/api/maint/assets', [SUP], ({ db, user, body }) => M.saveAsset(db, user, null, body));
route('PUT', '/api/maint/assets/:id', [SUP], ({ db, user, params, body }) => M.saveAsset(db, user, params.id, body));
route('GET', '/api/maint/technicians', SEE, ({ db, user }) => M.listTechnicians(db, user));
route('POST', '/api/maint/technicians', [SUP], ({ db, user, body }) => M.addTechnician(db, user, body));
route('PUT', '/api/maint/technicians/:id', [SUP], ({ db, user, params, body }) => M.setTechnicianActive(db, user, params.id, body));
route('GET', '/api/maint/costs', SEE, ({ db, user, query }) => M.costReport(db, user, query));
route('GET', '/api/maint/bills', SEE, ({ db, user, query }) => M.contractorBills(db, user, query));

// Whether the login belongs to a person in the staff list (clocking in, leave, payslips) and has a team to approve for.
function hrFlags(db, u) {
  const l = db.prepare('SELECT staff_id FROM hr_logins WHERE user_id=?').get(u.id);
  const team = l ? db.prepare("SELECT COUNT(*) n FROM hr_profiles p JOIN staff s ON s.id=p.staff_id WHERE p.manager_staff_id=? AND s.status='ACTIVE'").get(l.staff_id).n : 0;
  return { staff_id: l?.staff_id ?? null, team_size: team };
}
function publicUser(db, u) {
  const b = u.branch_id ? db.prepare('SELECT branch_code, branch_name FROM branches WHERE id=?').get(u.branch_id) : null;
  const w = u.role === MGR ? db.prepare('SELECT id, name, code FROM warehouses WHERE id=?').get(u.warehouse_id || 1) : null;
  return { id: u.id, name: u.name, email: u.email, role: u.role, branch_id: u.branch_id, branch_name: b?.branch_name ?? null,
    warehouse_id: w?.id ?? null, warehouse_name: w?.name ?? null, warehouse_code: w?.code ?? null, driver_id: u.driver_id ?? null,
    must_change_password: !!u.must_change_password,
    needs_authenticator: MFA.needsSetup(u), has_authenticator: MFA.enabled(u),
    ...hrFlags(db, u),
    features: PT.userFeatures(db, u.id),
    hidden_apps: AV.hidden(db), // applications the administrator keeps out of the menus
    lang: db.prepare('SELECT value FROM app_meta WHERE key=?').get(`lang.user.${u.id}`)?.value || null };
}

// While viewing as another login: that login's screens, under the administrator's own id and language.
const viewedUser = (db, admin, viewed) => ({ ...publicUser(db, viewed), id: admin.id, lang: publicUser(db, admin).lang, must_change_password: false, needs_authenticator: false, viewing: VA.banner(db, viewed) });

function cookie(req, name) {
  const m = (req.headers.cookie || '').match(new RegExp('(?:^|;\\s*)' + name + '=([^;]+)'));
  return m ? m[1] : null;
}

function readRaw(req, max) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', (c) => { size += c.length; if (size > max) { reject(new S.AppError(413, 'Request too large')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}
// A stored video, served whole or in the piece the player asks for (Range), so that it can start fast and be scrolled.
function sendRange(req, res, out) {
  const size = out.data ? out.data.length : fs.statSync(out.file).size;
  const head = { 'Content-Type': out.mime, 'Accept-Ranges': 'bytes', 'Cache-Control': 'private, max-age=31536000, immutable' };
  const m = /^bytes=(\d*)-(\d*)$/.exec(String(req.headers.range || ''));
  let start = 0, end = size - 1;
  if (m && (m[1] || m[2])) {
    if (m[1]) { start = Number(m[1]); end = m[2] ? Math.min(Number(m[2]), size - 1) : size - 1; } else { start = Math.max(0, size - Number(m[2])); }
    if (!(start <= end && start < size)) { res.writeHead(416, { 'Content-Range': `bytes */${size}` }); return res.end(); }
    res.writeHead(206, { ...head, 'Content-Range': `bytes ${start}-${end}/${size}`, 'Content-Length': end - start + 1 });
  } else res.writeHead(200, { ...head, 'Content-Length': size });
  if (req.method === 'HEAD') return res.end();
  if (out.data) return res.end(Buffer.from(out.data.buffer, out.data.byteOffset + start, end - start + 1));
  return fs.createReadStream(out.file, { start, end }).on('error', () => res.destroy()).pipe(res);
}

function readBody(req, max = 1e6) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', (c) => { size += c.length; if (size > max) { reject(new S.AppError(413, 'Request too large')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => {
      if (!chunks.length) return resolve({});
      let data;
      try { data = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { return reject(new S.AppError(400, 'Invalid JSON')); }
      // Every request body is a form: an object. Lists inside it never hold empty (null) entries, and it nests at most 8 deep
      // (a till sale goes body → orders → order → lines → line → addons → add-on → field = 7).
      const holes = (v, depth = 0) => depth > 8 || (Array.isArray(v) ? v.some((x) => x === null || holes(x, depth + 1)) : !!v && typeof v === 'object' && Object.values(v).some((x) => holes(x, depth + 1)));
      if (data === null || typeof data !== 'object' || Array.isArray(data) || holes(data)) return reject(new S.AppError(400, 'Invalid data'));
      resolve(data);
    });
    req.on('error', reject);
  });
}

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8' };
// pages anyone may open without signing in; the App Store listing and the phone app link to them
const PUBLIC_PAGES = { '/privacy': '/privacy.html', '/support': '/support.html', '/tv': '/tv.html' };
// /tv.apk: the install file for branch TVs, too big for this server, so it sits on its GitHub release (mobile/TV.md).
// For a new version, attach its file to its release and change this line.
const TV_APK = 'https://github.com/mohammedali-770/spicymeal.wms.com/releases/download/tvapk-1.0.0-3/application-a0e106c1-073f-4f7a-aa32-aa316535f4c0.apk';
const TAGS = new Map(); // file → { stamp, tag }: read once, again only when the file changes
function fileTag(file) {
  const st = fs.statSync(file), stamp = `${st.mtimeMs}-${st.size}`, had = TAGS.get(file);
  if (had?.stamp === stamp) return had.tag;
  const tag = `"${require('node:crypto').createHash('sha256').update(fs.readFileSync(file)).digest('base64url').slice(0, 22)}"`;
  TAGS.set(file, { stamp, tag });
  return tag;
}
function serveStatic(req, res, pathname) {
  let decoded;
  try { decoded = decodeURIComponent(pathname); } catch { res.writeHead(400); return res.end(); } // malformed %-escape
  decoded = PUBLIC_PAGES[decoded.replace(/\/$/, '')] || decoded;
  let file = path.normalize(path.join(PUBLIC, decoded));
  if (file !== PUBLIC && !file.startsWith(PUBLIC + path.sep)) { res.writeHead(403); return res.end(); }
  if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(PUBLIC, 'index.html'); // SPA fallback
  // no-cache means: ask each time. The browser sends the mark of the copy it has, and gets a short "not changed" instead of the file.
  const tag = fileTag(file), head = { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache', ETag: tag };
  if (String(req.headers['if-none-match'] || '').split(',').some((t) => t.trim().replace(/^W\//, '') === tag)) { res.writeHead(304, head); return res.end(); }
  res.writeHead(200, head);
  if (req.method === 'HEAD') return res.end();
  fs.createReadStream(file).on('error', () => res.destroy()).pipe(res);
}

// timers: false on Vercel, where the hourly and per-minute jobs are called by a schedule (GET /api/cron/hourly, /api/cron/minute)
// Documents, and any picture from a person's file, are never kept by the browser (a shared branch computer).
const PRIVATE_FILES = /^\/api\/(hr|me)\//;
// What the browser may offer the pages: the camera, the microphone (voice notes) and the location (clock-in) for our own
// pages, nothing for anyone else, and none of the rest. The same line is in vercel.json.
const PERMISSIONS = 'camera=(self), microphone=(self), geolocation=(self), screen-wake-lock=(self), payment=(), usb=(), serial=(), bluetooth=(), hid=(), midi=(), display-capture=(), browsing-topics=()';
function createServer({ dbFile, timers = true }) {
  const { db, seeded, migrated } = openDb(dbFile);
  const failedLogins = new Map(); // per server: see /api/login
  const afterNight = [];          // jobs that run after the LazyWait night pass (Sales Intelligence alerts, Customer insights)
  // Sales Intelligence alerts for the last complete business day, after the night pass has read the day's detail
  afterNight.push((d, nowMs) => { const D = SIM.dataRange(d, nowMs).last_complete_biz_date; if (D) SIA.run(d, D); });
  // photos live in an uploads folder next to the database (a temporary folder for an in-memory test database); on Postgres, in the database
  db.uploadsDir = db.isPostgres ? null : dbFile === ':memory:' ? fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'wms-uploads-')) : path.join(path.dirname(dbFile), 'uploads');
  // a job that fails is written down and the administrators are told: at once for the hourly jobs, after five times in a row for the
  // ones that run every minute and often just meet another server that is busy
  const failHour = (name, e) => PROB.report(db, 'JOB', name, e), failMinute = (name, e) => PROB.report(db, 'JOB', name, e, { after: 5 });
  const tick = () => { try { M.generateDue(db); } catch (e) { failHour('Maintenance schedule check', e); }
    try { RC.generateAll(db); } catch (e) { failHour('Recurring payments check', e); }
    // the books: bank rules, then the automatic entries (so statements open fast), then the daily reminders
    try { GL.applyRules(db); GL.sync(db); } catch (e) { failHour('Books update', e); }
    try { GR.reminders(db); } catch (e) { failHour('Books reminders', e); }
    try { S.lotAlerts(db); } catch (e) { failHour('Expiry alerts', e); }
    try { SQ.reminders(db); } catch (e) { failHour('Transfer reminders', e); }
    try { HRC.documentAlerts(db); } catch (e) { failHour('HR document alerts', e); }
    try { PROB.prune(db); } catch (e) { failHour('Problem list clean-up', e); }
    try { RPT.prune(db); } catch (e) { failHour('Request key clean-up', e); }
    try { MSL.prune(db); } catch (e) { failHour('Menu screens play log clean-up', e); }
    try { CS.reminders(db); } catch (e) { failHour('Company Sales reminders', e); }
    try { AW.reminder(db); } catch (e) { failHour('Staff awards reminder', e); }
    try { GOV.reminders(db); } catch (e) { failHour('GR reminders', e); }
    // Tills & Licences: tills that stopped reaching the ERP, e-invoices ZATCA has not taken, licences about to end
    try { TW.evaluate(db); } catch (e) { failHour('Tills and licences check', e); }
    try { CP.reminders(db); } catch (e) { failHour('Complaint reminders', e); }
    // Loyalty cards: the stamps against the till's receipts, and the stamps of till orders that carry a card's number
    try { STAMP.hourly(db); } catch (e) { failHour('Loyalty card check', e); }
    // Branch supplier invoices: yesterday's photos counted against what each supplier should have delivered
    try { BI.morningCheck(db); } catch (e) { failHour('Branch invoice check', e); } };
  let changes = 0; const boot = Date.now().toString(36);
  // open screens re-check when this moves; on Postgres several servers share the database, so it comes from the database
  route('GET', '/api/changes', [], ({ db: d }) => ({ v: d.isPostgres ? `pg-${d.prepare('SELECT total_changes() n').get().n}` : `${boot}-${changes}`, hidden_apps: AV.hidden(d) }));
  // every minute: reminders (requests due, calendar, morning summary) and WhatsApp messages waiting to go out.
  // On Vercel one call has 60 seconds (vercel.json maxDuration), so the whole run shares ONE deadline: each job is started only
  // while enough time is left (the ones that matter most come first), the jobs that work in pieces are handed the deadline, and
  // the time of the run's end is written down whatever happened, so System health never shows a job as "not running" because a
  // slow one before it took the minute. MINUTE_BUDGET_MS changes the total (tests use a small one).
  const minute = async () => {
    const until = Date.now() + Number(process.env.MINUTE_BUDGET_MS || 50e3);
    const left = () => until - Date.now();
    // run a job if at least `need` ms are left; a job's failure is written down and never stops the next one
    const step = async (name, need, fn) => { if (left() < need) return null; try { const r = await fn(); if (r) changes += 1; return r; } catch (e) { failMinute(name, e); return null; } };
    try {
      await step('Reminder check', 0, () => { const r = N.runReminders(db); return !!(r.requests || r.events || r.digests); });
      // Call Centre: calls that never got an end, and phone orders no branch has answered
      await step('Call centre check', 1e3, () => CALLS.minute(db));
      // told in the bell: LazyWait not answering, the morning's serious sales alerts, and Google review answers waiting for approval
      await step('LazyWait check', 1e3, () => LWA.watch(db));
      await step('Morning sales alerts', 1e3, () => SIA.tellMorning(db));
      await step('WhatsApp sending', 5e3, async () => { await WA.processOutbox(db, { deadline: until - 2e3 }); return false; });
      // Instagram posts whose time has come (or comes within the hour). It mostly waits for Instagram, so it runs beside the rest.
      const posts = left() > 10e3 ? IGP.minute(db, { deadline: until - 5e3 }).then((n) => { if (n) changes += 1; }).catch((e) => failMinute('Instagram posts', e)) : null;
      // Customer Inbox: new comments, chats and reviews, and the AI answers. It mostly waits for other servers, so it runs beside
      // the LazyWait work below instead of before it (the 60 seconds are shared). It does nothing until an account is connected.
      const social = left() > 10e3 ? SOC.minute(db).then((n) => { if (n) changes += 1; }).catch((e) => failMinute('Customer Inbox check', e)) : null;
      // Scheduled Reports: what is due goes out by email. It mostly waits for the mail server, so it also runs beside the rest.
      const mailed = left() > 10e3 ? RM.tick(db).then((n) => { if (n) changes += 1; }).catch((e) => failMinute('Scheduled reports', e)) : null;
      // the branches and their hours from the ordering app, for the public pages and the AI (nothing until its address is set)
      const places = left() > 10e3 ? SOCB.refresh(db).then((r) => { if (r) changes += 1; }).catch((e) => failMinute('Branch hours from the app', e)) : null;
      // LazyWait (read only): the shared orders sync (Sales Intelligence, Customer insights) and the Delivery drivers collection.
      // Both do nothing until LazyWait is connected (Settings, or LW_MCP_URL and LW_MCP_TOKEN). See deploy/VERCEL-SUPABASE.md.
      // The sync works in pieces: it stops at its deadline (LW_BUDGET_MS, default 40 s, never past the run's own) and goes on
      // from there at the next minute. Delivery drivers goes first: once the hourly pass has finished it reads the shared store.
      if (LM.configured(process.env, db) && left() > 5e3) {
        const deadline = Math.min(until - 5e3, Date.now() + Number(process.env.LW_BUDGET_MS || 40e3));
        const took = await step('Delivery drivers collection', 0, () => dtTick());
        // a history rebuild asked for by the administrator: one day every second minute, so the orders sync keeps its turn
        let rebuilt = null;
        if (!took && new Date().getUTCMinutes() % 2 === 0) rebuilt = await step('Delivery drivers rebuild', 2e3, () => DC.rebuildTick(db, LM.fromEnv(process.env, db), { deadline }));
        // Till Sales: the day's sales and till closings, on the other minutes while there is a day to read
        let filled = null;
        if (!took && new Date().getUTCMinutes() % 2 === 1 && LD.due(db)) {
          filled = true;
          await step('Till sales reading', 2e3, async () => { const r = await LD.tick(db, LM.fromEnv(process.env, db), { deadline }); if (!r) filled = false; return r; });
        }
        if (!rebuilt && !filled) await step('LazyWait sync', 2e3, () => siTick(Date.now(), { deadline }));
      }
      // quotation requests that need another try, and the photos and PDFs suppliers answered with
      await step('Quotation requests', 5e3, async () => { const r = await WA.sendQuotes(db); const f = await WA.fetchQuoteFiles(db); return !!(r.sent || r.failed || f); });
      // campaign levels a person pressed Send for: the next customers in line
      await step('Campaign sending', 5e3, async () => { const r = await CRMSEND.minute(db, { deadline: Math.min(until - 2e3, Date.now() + 20e3) }); return !!(r.sent || r.failed || r.finished); });
      await step('Ratings', 1e3, () => RATE.closeDue(db));
      await step('Review reminder', 1e3, () => SOC.tellReviews(db));
      // ZATCA: report the tills' signed invoices (does nothing until a till is linked to ZATCA)
      await step('ZATCA reporting', 5e3, () => PZ.reportPending(db));
      // and the invoices to companies, which ZATCA clears (src/einvoice.js), after making those due from the tills (src/tilltax.js)
      await step('ZATCA clearance', 5e3, () => TX.run(db));
      // menu screens: a campaign whose last day is over is marked as ended, so the screens stop keeping its files (src/msplan.js)
      await step('Menu screens campaigns', 1e3, () => MSP.expire(db).ended);
      // and an urgent message whose time is over (src/msurgent.js)
      await step('Menu screens urgent messages', 1e3, () => MSU.expire(db).ended);
      // menu screens: the feed files of linked TVs that a change did not manage to write (does nothing without a file storage)
      await step('Menu screens feed files', 3e3, async () => { await TV.publishFeeds(db); return false; });
      // menu screens: a screen that went silent is told once, in the bell (src/mswatch.js)
      await step('Menu screens watch', 1e3, () => MSW.watch(db).offline);
      // Loyalty cards in Apple Wallet and Google Wallet hear that their card changed (nothing without their keys)
      await step('Wallet cards', 3e3, async () => { await STAMPW.push(db); return false; });
      if (left() > 2e3) await crmAfterNight();
      if (posts) await posts;
      if (social) await social;
      if (mailed) await mailed;
      if (places) await places;
    } finally { PROB.beat(db, 'minute'); }
  };
  // Delivery drivers: the hourly collection at the 13 slots (13:00 to 01:00 Riyadh), only when LazyWait is connected to this server.
  const dtTick = DC.scheduler(db, LM.fromEnv(process.env, db), { onError: (e) => failMinute('Delivery drivers collection', e) });
  // the shared LazyWait orders sync (Sales Intelligence, Delivery drivers, Customer insights): hourly list pass, night detail pass
  const siTick = LY.scheduler(db, LM.fromEnv(process.env, db), { onError: (e) => failMinute('LazyWait sync', e), afterNight: (d, nowMs) => afterNight.forEach((fn) => fn(d, nowMs)) });
  // Customer insights reads the shared LazyWait store. It keeps an encrypted copy of each customer mobile through the sync's phone
  // hook, and after the sync's night pass it checks history days, rebuilds the profiles and reads LazyWait's campaign records.
  if (CRMCORE.keysConfigured()) require('./lwsync').onPhone(CRMK.phoneHook(CRMCORE.keysFromEnv()));
  let crmBusy = false;
  const crmAfterNight = async () => {
    if (crmBusy) return;
    crmBusy = true;
    // the looking-up is inside the try as well: a database that fails here must not end the minute's other jobs
    try {
      const today = new Date(Date.now() + 3 * 3600e3).toISOString().slice(0, 10);
      if (CRMK.getSetting(db, 'after_night') === today) return;
      const night = db.prepare("SELECT 1 FROM lw_sync_runs WHERE kind='NIGHT' AND status IN ('OK','PARTIAL') AND started_at >= ?").get(new Date(Date.parse(`${today}T00:00:00+03:00`)).toISOString());
      if (!night) return;
      if (!LM.configured(process.env, db)) return;
      const r = await CRMK.afterNight(db, { lwSource: LM.fromEnv(process.env, db), crmSource: CRMS.fromEnv(process.env, db), today });
      console.log(`Customer insights: profiles rebuilt (${r.profiles ? r.profiles.customers : 0} customers)`);
    } catch (e) { failHour('Customer insights after-night job', e.code || 'error'); } finally { crmBusy = false; }
  };
  // the daily business brief (Claude), once the hour set on the AI screen has passed; does nothing while AI is off
  const briefTick = async () => { try { return await AIB.runDue(db); } catch (e) { failHour('Daily brief check', e); return null; } };
  if (timers) {
    tick(); PROB.beat(db, 'hourly');
    const timer = setInterval(() => { tick(); changes += 1; briefTick(); PRM.run(db).catch((e) => failHour('Payment reminders', e)); PROB.beat(db, 'hourly'); }, 3600e3);
    timer.unref();
    const minuteTimer = setInterval(minute, 60e3);
    minuteTimer.unref();
  }
  // the same jobs, called by a schedule (Vercel Cron or Supabase pg_cron) with the CRON_SECRET
  route('GET', '/api/cron/:job', null, async ({ req, params }) => {
    const secret = process.env.CRON_SECRET;
    const given = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '');
    if (!secret || given.length !== secret.length || !require('node:crypto').timingSafeEqual(Buffer.from(given), Buffer.from(secret))) throw new S.AppError(401, 'Not allowed');
    if (params.job === 'hourly') {
      tick(); changes += 1; if (await briefTick()) changes += 1;
      try { const r = await PRM.run(db); if (r.app || r.escalate) changes += 1; } catch (e) { failHour('Payment reminders', e); }
      PROB.beat(db, 'hourly');
      return { ok: true, job: 'hourly' };
    }
    if (params.job === 'minute') { await minute(); return { ok: true, job: 'minute' }; }
    throw new S.AppError(404, 'Not found');
  });
  const handler = async (req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'same-origin');
    res.setHeader('Permissions-Policy', PERMISSIONS);
    if (process.env.COOKIE_SECURE === '1') res.setHeader('Strict-Transport-Security', 'max-age=63072000');
    // Only the app's own files may run; inline style attributes are used by the screens.
    res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self' https://maps.googleapis.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com data:; img-src 'self' data: blob: https://*.googleapis.com https://maps.gstatic.com; media-src 'self' blob: mediastream:; worker-src 'self'; manifest-src 'self'; connect-src 'self' https://maps.googleapis.com https://places.googleapis.com https://maps.gstatic.com; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'");
    let url;
    try { url = new URL(req.url, 'http://x'); } catch { res.writeHead(400); return res.end(); }
    if (!url.pathname.startsWith('/api/')) {
      // the page a customer opens from the WhatsApp message to rate an order: plain forms, no sign-in, no script
      const rate = /^\/rate\/([A-Za-z0-9_-]{1,40})$/.exec(url.pathname);
      if (rate) {
        try {
          const l = url.searchParams.get('l') === 'en' ? 'en' : url.searchParams.get('l') === 'ar' ? 'ar' : null;
          if (req.method === 'POST') {
            const f = new URLSearchParams((await readRaw(req, 1e4)).toString('utf8'));
            if (RATE.answer(db, rate[1], Object.fromEntries(['stars', 'reason', 'comment', 'send'].filter((k) => f.has(k)).map((k) => [k, f.get(k)])))) changes += 1;
            res.writeHead(303, { Location: `/rate/${rate[1]}${l ? `?l=${l}` : ''}`, 'Cache-Control': 'no-store' }); return res.end();
          }
          if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); return res.end(); }
          const out = RATE.page(db, rate[1], { l });
          res.writeHead(out.status, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }); return res.end(req.method === 'HEAD' ? undefined : out.html);
        } catch (e) { if (!e.status) console.error('Rating page failed:', e.message); if (!res.headersSent) res.writeHead(e.status || 500); return res.end(); }
      }
      // the loyalty card: the customer's own pages (plain forms, no sign-in, no script), and what Apple Wallet asks
      if (/^\/(card|wallet)(\/|$)/.test(url.pathname)) {
        try {
          const out = await STAMPP.handle(db, { method: req.method, url, auth: req.headers.authorization, base: () => cardBase(req), ip: () => ipHash(db, clientIp(req)),
            form: async () => new URLSearchParams((await readRaw(req, 1e4)).toString('utf8')), raw: () => readRaw(req, 1e4) });
          if (out.changed) changes += 1;
          res.writeHead(out.status, out.headers); return res.end(req.method === 'HEAD' ? undefined : out.body);
        } catch (e) { if (!e.status) console.error('Loyalty card page failed:', e.message); if (!res.headersSent) res.writeHead(e.status || 500); return res.end(); }
      }
      if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); return res.end(); }
      // the public information pages are written in the ERP (Customer Inbox) and read here by anyone
      const info = /^\/info(?:\/([a-z0-9-]{1,40}))?\/?$/.exec(url.pathname);
      if (info) {
        try { const out = SOCP.page(db, info[1] || null); res.writeHead(out.status, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' }); return res.end(req.method === 'HEAD' ? undefined : out.html); }
        catch (e) { console.error('Public page failed:', e.message); if (!res.headersSent) res.writeHead(500); return res.end(); }
      }
      // short links and the link page (src/links.js), opened by anyone
      const short = /^\/go\/([A-Za-z0-9-]{1,40})\/?$/.exec(url.pathname);
      if (short || /^\/links\/?$/.test(url.pathname)) {
        try {
          const visit = { scan: url.searchParams.has('q'), agent: String(req.headers['user-agent'] || ''), head: req.method === 'HEAD' };
          const out = short ? LK.go(db, short[1], visit) : LK.page(db, visit);
          res.writeHead(out.status, out.location ? { Location: out.location, 'Cache-Control': 'no-store' } : { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
          return res.end(visit.head || out.location ? undefined : out.html);
        } catch (e) { console.error('Short link failed:', e.message); if (!res.headersSent) res.writeHead(500); return res.end(); }
      }
      // typed with a TV remote, whose keyboard may start with a capital letter
      if (/^\/tv\.apk$/i.test(url.pathname)) { res.writeHead(302, { Location: TV_APK, 'Cache-Control': 'no-store' }); return res.end(); }
      try { return serveStatic(req, res, /^\/tv\/?$/i.test(url.pathname) ? '/tv' : url.pathname); } catch (e) { console.error(e); if (!res.headersSent) res.writeHead(500); return res.end(); }
    }
    const send = (status, data) => {
      res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify(data));
    };
    let hit = null;
    try {
      let match, params = {};
      // a route the public website may call from its own pages: the browser asks first (OPTIONS), then sends
      const foreign = req.headers.origin, open = foreign && routes.some((x) => x.cors && x.re.test(url.pathname) && x.cors(foreign));
      if (open) {
        res.setHeader('Access-Control-Allow-Origin', foreign); res.setHeader('Vary', 'Origin');
        if (req.method === 'OPTIONS') { res.writeHead(204, { 'Access-Control-Allow-Methods': 'POST', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Max-Age': '600' }); return res.end(); }
      }
      const r = routes.find((x) => x.method === req.method && (match = x.re.exec(url.pathname)));
      if (!r) return send(404, { error: 'This is no longer available here. Refresh the page or update the app.' }); // an older app asks for something that moved
      hit = r.pattern;
      r.keys.forEach((k, i) => { params[k] = decodeURIComponent(match[i + 1]); });

      // Blocks requests sent from other websites. Raw routes (the WhatsApp webhook) are called by Meta's servers
      // without a sign-in cookie and check their own signature.
      // The phone app sends its session token in the Authorization header. A browser cannot add that header to
      // a request from another website without the token itself, so such requests skip the cookie checks below.
      const bearer = /^Bearer ([0-9a-f]{64})$/i.exec(String(req.headers.authorization || ''))?.[1] ?? null;
      if (req.method !== 'GET' && !r.raw && !bearer) {
        if (String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase() !== 'application/json') {
          throw new S.AppError(415, 'Content-Type must be application/json'); // cross-site forms cannot send this without asking first
        }
        const origin = req.headers.origin, site = req.headers['sec-fetch-site'];
        let originHost = null;
        try { originHost = origin === undefined ? null : new URL(origin).host; } catch { /* "null" or not an address */ }
        if (!(open && r.cors) && ((origin !== undefined && (!originHost || originHost.toLowerCase() !== String(req.headers.host || '').toLowerCase()))
          || (site !== undefined && site !== 'same-origin' && site !== 'none'))) {
          throw new S.AppError(403, 'This request did not come from the SpicyMeal ERP screens. Open the system from its own address and try again.');
        }
      }
      const cookieToken = bearer ?? cookie(req, 'wms_session');
      const token = cookieToken ? hashToken(cookieToken) : null; // sessions are stored by the hash of the cookie's token
      let user = null, admin = null, viewed = null;
      if (r.roles !== null) {
        let s = token && db.prepare(`SELECT u.*, s.view_user_id FROM sessions s JOIN users u ON u.id=s.user_id
          WHERE s.token=? AND s.expires_at > ? AND u.active=1`).get(token, new Date().toISOString());
        if (!s) throw new S.AppError(401, 'Please sign in');
        if (s.role !== 'ADMIN') s.admin_level = PT.adminLevel(db, s.id);
        if (s.must_change_password && !FIRST_LOGIN_ROUTES.has(`${r.method} ${r.pattern}`)) throw new S.AppError(403, 'Please choose a new password first');
        if (MFA.needsSetup(s) && !MFA_SETUP_ROUTES.has(`${r.method} ${r.pattern}`)) throw new S.AppError(403, 'Please set up your authenticator first');
        viewed = VA.viewedBy(db, s);
        if (viewed) { admin = s; s = VA.answerFor(admin, viewed, r); if (s.role !== 'ADMIN') s.admin_level = PT.adminLevel(db, s.id); }
        if (viewed && s === admin && r.roles.length && !r.roles.includes(s.role)) throw new S.AppError(403, 'Pay and other private parts stay closed while you view the ERP as another user.');
        if (s.role === GM && !gmMay(r)) throw new S.AppError(403, r.method === 'GET' ? 'You do not have access to this' : GM_REFUSED);
        if (s.role === 'SCREEN' && !r.roles.includes('SCREEN') && !SCREEN_ROUTES.has(`${r.method} ${r.pattern}`)) throw new S.AppError(403, 'You do not have access to this');
        if (s.role === GM) {
          // reading, the General Manager is served what the administrator (or, where only accounts read, the CFO) is served;
          // e-mail stays its own: only a mailbox shared with it by name or role opens (src/mail.js decides by role)
          user = r.method === 'GET' && !GM_OWN(r.pattern) ? { ...s, role: GM_READS.find((x) => r.roles.includes(x)) || ADM, look_only: true } : s;
        } else {
          // a feature given through the permissions tree (src/permtree.js) opens the route as that feature's role
          const as = s.role === 'SCREEN' ? null : PT.roleFor(db, s, r, req.headers['x-acts-as']);
          if (!as && r.roles.length && !r.roles.includes(s.role)) throw new S.AppError(403, 'You do not have access to this');
          user = as && as !== s.role ? { ...s, role: as, acting_from: s.role } : s;
        }
      }
      const body = req.method === 'GET' ? {} : r.raw ? await readRaw(req, r.maxBody) : await readBody(req, r.maxBody);
      const query = Object.fromEntries(url.searchParams);
      const ctx = { db, user, viewed, body, query, params, token, req, res, failedLogins };
      const press = RPT.claim(db, user, r, req.headers['x-request-key']);
      let out;
      try { out = await (viewed && req.method === 'GET' ? VA.readOnly(db, admin, viewed, () => r.handler(ctx)) : r.handler(ctx)); } catch (e) { RPT.release(db, press); throw e; }
      RPT.done(db, press);
      if (req.method !== 'GET' && r.pattern !== '/api/login' && r.pattern !== '/api/logout' && !r.quiet) changes += 1; // open screens re-check only when this moves
      if (out && typeof out.redirect === 'string' && Object.keys(out).length === 1) { res.writeHead(302, { Location: out.redirect, 'Cache-Control': 'no-store' }); return res.end(); }
      if (out && (out.file || out.data instanceof Uint8Array)) { // an answer may have its own `data` field (a request, a device): that stays JSON
        if (out.range) return sendRange(req, res, out); // a video: the player asks for pieces of it and jumps about
        // a stored photo or document; documents open on their own, sandboxed
        res.writeHead(200, { 'Content-Type': out.mime, 'Cache-Control': out.keep ? 'private, max-age=31536000, immutable' : out.name || PRIVATE_FILES.test(r.pattern) ? 'private, no-store' : 'private, max-age=3600',
          'Content-Disposition': out.name ? `inline; filename*=UTF-8''${encodeURIComponent(out.name)}` : 'inline', ...(out.name ? { 'Content-Security-Policy': "sandbox; default-src 'none'; style-src 'unsafe-inline'; img-src 'self' data:; object-src 'self'" } : {}) });
        if (out.data) return res.end(out.data);
        return fs.createReadStream(out.file).on('error', () => res.destroy()).pipe(res);
      }
      if (out && Buffer.isBuffer(out.download)) { // a contact file: never cached, always saved as a file
        res.writeHead(200, { 'Content-Type': out.mime, 'Cache-Control': 'no-store', 'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(out.name)}` });
        return res.end(out.download);
      }
      if (out && typeof out.text === 'string' && Object.keys(out).length === 1) { res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' }); return res.end(out.text); }
      send(res.statusCode === 503 ? 503 : 200, out ?? { ok: true });
    } catch (e) {
      if (e instanceof S.AppError) return send(e.status, { ...(e.data || {}), error: e.message });
      if (e instanceof URIError || /CHECK constraint|FOREIGN KEY/.test(e.message)) return send(400, { error: 'Invalid data' });
      PROB.report(db, 'SERVER', `${req.method} ${hit || 'unknown'}`, e);
      send(500, { error: 'Unexpected server error' });
    }
  };
  const server = http.createServer(handler);
  return { server, handler, db, seeded, migrated, jobs: { tick, minute } };
}

module.exports = { createServer, routes, internal: { routes, gmMay, GM_OWN } };

if (require.main === module) {
  const port = Number(process.env.PORT || 3000);
  const dbFile = process.env.DATABASE_URL || process.env.DB_FILE || path.join(__dirname, '..', 'data', 'wms.db');
  const { server, db, seeded, migrated } = createServer({ dbFile });
  // Accounts still on a shared default password get their own temporary password. Checking every
  // account takes a few seconds, so it runs only until no default passwords are left (or after an upgrade).
  const checked = db.prepare("SELECT 1 FROM app_meta WHERE key='accounts.defaults_cleared'").get();
  const issued = checked && !seeded && !migrated ? [] : A.issueTempPasswords(db);
  db.prepare("INSERT OR IGNORE INTO app_meta (key, value) VALUES ('accounts.defaults_cleared', ?)").run(new Date().toISOString());
  const sheet = issued.length ? A.writePasswordSheet(dbFile.includes('://') ? path.join(__dirname, '..', 'data') : path.dirname(dbFile), issued) : null;
  // Daily backup: at start, then checked every hour (one copy per day).
  const backupDir = process.env.BACKUP_DIR || path.join(path.dirname(dbFile), 'backups');
  const backup = () => { try { const f = backupNow(db, backupDir); if (f) console.log(`Backup saved: ${f}`); } catch (e) { console.error('Backup failed:', e.message); } };
  backup();
  setInterval(backup, 3600e3).unref();
  server.listen(port, process.env.HOST || undefined, () => { // HOST=127.0.0.1 behind a reverse proxy
    console.log(`SpicyMeal ERP running on http://localhost:${port}`);
    if (seeded) console.log('Database created and master data loaded (warehouse: 87 items, factory: 34 items, 17 branches). See README for logins.');
    if (migrated) console.log('Database upgraded. Existing data kept.');
    if (sheet) console.log(`\n${issued.length} account(s) were given new temporary passwords. Open this file to see them:\n  ${sheet}\nEach person must choose their own password at their first sign-in.\n`);
  });
}
