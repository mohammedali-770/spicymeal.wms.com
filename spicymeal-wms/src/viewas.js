'use strict';
// View as: the administrator opens the ERP exactly as another login sees it, and can change nothing.
//   • The view belongs to one sign-in (sessions.view_user_id); the administrator's other sign-ins are not touched.
//   • Every change is refused (only leaving the view, the language and signing out answer), and whatever a screen writes
//     while it opens (messages marked as read, a day prepared…) is taken back.
//   • Private parts are served to the administrator as themselves, never as the other person: messages, notifications and
//     the calendar are the administrator's own; HR shows only what the administrator may read; email stays closed.
//   • Customer numbers stay masked: showing one is a change (it is logged), so it is refused; the complaints list masks its own.
//   • Starting and leaving a view are written in the change log, and so is anything a screen itself writes there.
const S = require('./services');
const { AppError, bad, notFound, id, audit } = S;

const NEVER = ['ADMIN', 'SCREEN'];                      // an administrator already sees everything; a menu screen has no pages
const ALLOWED = new Set(['POST /api/view-as/stop', 'POST /api/logout', 'PUT /api/me/lang']);
const OWN = /^\/api\/(me|hr|inbox|notifications|calendar|counts|changes|view-as|app|logout)(\/|$)/;
const CLOSED = /^\/api\/mail(\/|$)/;
const REFUSED = 'You are viewing the ERP as another user, so nothing can be changed. Stop viewing first.';
const label = (db, u) => {
  const b = u.branch_id ? db.prepare('SELECT branch_name FROM branches WHERE id=?').get(u.branch_id)?.branch_name : null;
  return b || u.name;
};

function start(db, admin, token, { user_id } = {}) {
  const u = db.prepare('SELECT * FROM users WHERE id=?').get(id(user_id, 'user'));
  if (!u) throw notFound('User not found');
  if (!u.active) throw bad('This user is switched off');
  if (NEVER.includes(u.role)) throw bad(u.role === 'ADMIN' ? 'An administrator already sees everything you see' : 'A menu screen has no pages to view');
  db.tx(() => {
    db.prepare('UPDATE sessions SET view_user_id=? WHERE token=?').run(u.id, token);
    audit(db, admin, 'VIEW_AS_STARTED', 'user', u.id, `Started viewing the ERP as ${u.name} (${u.role})`);
  });
  return { ok: true };
}
function stop(db, admin, token, viewed) {
  if (!viewed) return { ok: true };
  db.tx(() => {
    db.prepare('UPDATE sessions SET view_user_id=NULL WHERE token=?').run(token);
    audit(db, admin, 'VIEW_AS_ENDED', 'user', viewed.id, `Stopped viewing the ERP as ${viewed.name} (${viewed.role})`);
  });
  return { ok: true };
}
/** The login this sign-in is viewing the ERP as, or null. Only an administrator's sign-in can have one. */
function viewedBy(db, session) {
  if (!session.view_user_id || session.role !== 'ADMIN') return null;
  const u = db.prepare('SELECT * FROM users WHERE id=? AND active=1').get(session.view_user_id);
  return u && !NEVER.includes(u.role) ? u : null;
}
/** Who a route is answered for while viewing: the administrator (own parts) or the login viewed. Throws when the route is not open. */
function answerFor(admin, viewed, r) {
  if (r.method !== 'GET' && !ALLOWED.has(`${r.method} ${r.pattern}`)) throw new AppError(403, REFUSED);
  if (CLOSED.test(r.pattern)) throw new AppError(403, 'Email is private, so it stays closed while you view the ERP as another user.');
  return OWN.test(r.pattern) ? admin : viewed;
}
/** Runs a reading route and takes back what it wrote, keeping only its lines in the change log, under the administrator's name. */
function readOnly(db, admin, viewed, fn) {
  const undo = {}; let out, lines = [];
  try {
    db.tx(() => {
      // only the lines this read wrote: other servers write to the same log at the same moment
      const mine = S.hearAudit(() => { out = fn(); }), one = db.prepare('SELECT * FROM audit_log WHERE id=?');
      lines = mine.map((n) => one.get(n)).filter(Boolean);
      throw undo;
    });
  } catch (e) { if (e !== undo) throw e; }
  for (const l of lines) audit(db, admin, l.action, l.entity, l.entity_id, `${l.summary} · while viewing as ${viewed.name}`, l.details ? JSON.parse(l.details) : undefined);
  return out;
}
/** For /api/me: whom the ERP is shown as. */
const banner = (db, viewed) => ({ id: viewed.id, name: viewed.name, place: label(db, viewed), role: viewed.role });

module.exports = { start, stop, viewedBy, answerFor, readOnly, banner, internal: { OWN, CLOSED, ALLOWED } };
