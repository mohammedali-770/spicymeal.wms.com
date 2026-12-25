'use strict';
// Messages and requests between people. A message is a conversation; a request is a conversation
// that asks someone to do something: it is open until it is marked done, it can have a due date,
// and it can be passed on to someone else ("the CFO asks the warehouse manager, who passes it to
// procurement"). It can go to a person, to everyone with a role, or to a team the administrator set
// up (for example "Procurement"). Only the people in a conversation can read it — the administrator
// included. Nothing typed here is written to the system's change log.
const S = require('./services');
const { AppError, audit, id, bad, notFound, conflict, now, today } = S;
const N = require('./notify');
const { clip } = N.internal;

const ROLE_SAY = { BRANCH: 'Branches', WAREHOUSE_MANAGER: 'Warehouse managers', ACCOUNTANT: 'Accounts', CFO: 'CFO', DRIVER: 'Drivers', MAINT_SUPERVISOR: 'Maintenance supervisors', CASH_COLLECTOR: 'Cash collectors', MARKETING: 'Marketing', GR_OFFICER: 'GR officers', CALL_CENTER: 'Call centre', TECHNICIAN: 'Technicians', ADMIN: 'Administrators' };
const ROLE_ONE = { BRANCH: 'Branch', WAREHOUSE_MANAGER: 'Warehouse manager', ACCOUNTANT: 'Accounts', CFO: 'CFO', DRIVER: 'Driver', MAINT_SUPERVISOR: 'Maintenance supervisor', CASH_COLLECTOR: 'Cash collector', MARKETING: 'Marketing', GR_OFFICER: 'GR officer', CALL_CENTER: 'Call centre', TECHNICIAN: 'Technician', ADMIN: 'Administrator' };
const LINK_RE = /^#\/[A-Za-z0-9/_\-?=&.%]{0,200}$/;
const text = (v, field, max, required = false) => {
  if (v != null && typeof v !== 'string' && typeof v !== 'number') throw bad(`Invalid ${field}`);
  const s = String(v ?? '').replace(/\r\n?/g, '\n').trim();
  if (!s) { if (required) throw bad(`${field} is required`); return null; }
  if (s.length > max) throw bad(`${field} is too long (at most ${max} characters)`);
  return s;
};
const oneLine = (v, field, max, required) => { const s = text(v, field, max, required); return s && s.replace(/\s+/g, ' '); };

// ───────────────────────── who can be reached ─────────────────────────
function jobOf(u) {
  if (u.role === 'WAREHOUSE_MANAGER') return u.warehouse_code === 'FAC' ? 'Factory manager' : 'Warehouse manager';
  return ROLE_ONE[u.role] || u.role;
}
// Demo logins (an app store's reviewer) and the real staff are two separate worlds: neither sees nor reaches the other.
const worldOf = (user) => (user && user.demo ? 1 : 0);
function directory(db, user) {
  return db.prepare(`SELECT u.id, u.name, u.role, b.branch_name, w.code AS warehouse_code FROM users u LEFT JOIN branches b ON b.id=u.branch_id LEFT JOIN warehouses w ON w.id=u.warehouse_id
    WHERE u.active=1 AND u.role <> 'SCREEN' AND u.demo=? ORDER BY u.name COLLATE NOCASE`).all(worldOf(user)).map((u) => ({ id: u.id, name: u.name, role: u.role, job: jobOf(u), branch_name: u.branch_name || null }));
}
function teamsOf(db, all = false) {
  const teams = db.prepare(`SELECT * FROM teams ${all ? '' : 'WHERE active=1'} ORDER BY name COLLATE NOCASE`).all();
  const mem = db.prepare('SELECT tm.user_id, u.name FROM team_members tm JOIN users u ON u.id=tm.user_id WHERE tm.team_id=? AND u.active=1 ORDER BY u.name COLLATE NOCASE');
  return teams.map((t) => ({ id: t.id, name: t.name, note: t.note, active: !!t.active, members: mem.all(t.id) }));
}
function people(db, user) {
  const dir = directory(db, user), roles = Object.keys(ROLE_SAY).map((r) => ({ role: r, label: ROLE_SAY[r], count: dir.filter((p) => p.role === r).length })).filter((r) => r.count);
  return { people: dir, teams: worldOf(user) ? [] : teamsOf(db), roles, me: user.id };
}
// "to" is a list of {user: id} | {team: id} | {role: 'CFO'}; returns the people it means and a short label.
function resolve(db, to, user) {
  const world = worldOf(user);
  if (!Array.isArray(to) || !to.length) throw bad('Choose who it is for');
  if (to.length > 50) throw bad('Too many people at once');
  const ids = new Set(), labels = [];
  for (const x of to) {
    if (!x || typeof x !== 'object') throw bad('Invalid recipient');
    if (x.user != null) {
      const u = db.prepare('SELECT id, name FROM users WHERE id=? AND active=1 AND demo=?').get(id(x.user, 'person'), world);
      if (!u) throw bad('This person cannot be reached');
      ids.add(u.id); labels.push(u.name);
    } else if (x.team != null) {
      const t = db.prepare('SELECT id, name FROM teams WHERE id=? AND active=1').get(id(x.team, 'team'));
      if (!t || world) throw bad('This team cannot be reached');
      const m = db.prepare('SELECT tm.user_id FROM team_members tm JOIN users u ON u.id=tm.user_id WHERE tm.team_id=? AND u.active=1 AND u.demo=0').all(t.id);
      if (!m.length) throw bad(`The team "${t.name}" has nobody in it yet`);
      m.forEach((r) => ids.add(r.user_id)); labels.push(t.name);
    } else if (x.role != null) {
      if (!ROLE_SAY[x.role]) throw bad('Invalid recipient');
      const m = db.prepare('SELECT id FROM users WHERE role=? AND active=1 AND demo=?').all(x.role, world);
      if (!m.length) throw bad('Nobody has this role');
      m.forEach((r) => ids.add(r.id)); labels.push(ROLE_SAY[x.role]);
    } else throw bad('Invalid recipient');
  }
  return { ids: [...ids], label: labels.join(', '), single: to.length === 1 && to[0].user != null };
}

// ───────────────────────── reading ─────────────────────────
function member(db, user, tid) {
  const t = db.prepare('SELECT * FROM msg_threads WHERE id=?').get(id(tid, 'conversation'));
  const m = t && db.prepare('SELECT * FROM msg_members WHERE thread_id=? AND user_id=?').get(t.id, user.id);
  if (!t || !m) throw notFound('Conversation not found');
  return { t, m };
}
const nameOf = (db, uid) => (uid ? db.prepare('SELECT name FROM users WHERE id=?').get(uid)?.name ?? null : null);

function listThreads(db, user, q = {}) {
  const box = ['all', 'todo', 'sent', 'messages', 'done', 'archived'].includes(q.box) ? q.box : 'all';
  const where = ['m.user_id=?'], p = [user.id];
  where.push(box === 'archived' ? 'm.archived=1' : 'm.archived=0');
  if (box === 'todo') { where.push("t.kind='REQUEST' AND t.status='OPEN' AND (t.assignee_id=? OR (t.assignee_id IS NULL AND t.created_by<>?))"); p.push(user.id, user.id); }
  if (box === 'sent') { where.push("t.kind='REQUEST' AND t.created_by=? AND t.status='OPEN'"); p.push(user.id); }
  if (box === 'messages') where.push("t.kind='MESSAGE'");
  if (box === 'done') where.push("t.kind='REQUEST' AND t.status<>'OPEN'");
  if (q.search) { const s = `%${String(q.search).trim().slice(0, 60).replace(/[%_\\]/g, (c) => '\\' + c)}%`; where.push("(t.subject LIKE ? ESCAPE '\\' OR EXISTS (SELECT 1 FROM msg_posts x WHERE x.thread_id=t.id AND x.body LIKE ? ESCAPE '\\'))"); p.push(s, s); }
  const rows = db.prepare(`SELECT t.*, m.last_read, m.archived,
      (SELECT MAX(id) FROM msg_posts WHERE thread_id=t.id) AS last_post,
      (SELECT COUNT(*) FROM msg_posts x WHERE x.thread_id=t.id AND x.id>m.last_read AND (x.user_id IS NULL OR x.user_id<>?)) AS unread,
      cu.name AS created_by_name, au.name AS assignee_name
    FROM msg_threads t JOIN msg_members m ON m.thread_id=t.id LEFT JOIN users cu ON cu.id=t.created_by LEFT JOIN users au ON au.id=t.assignee_id
    WHERE ${where.join(' AND ')} ORDER BY t.updated_at DESC, t.id DESC LIMIT 300`).all(user.id, ...p);
  const last = db.prepare('SELECT p.body, p.kind, p.created_at, u.name FROM msg_posts p LEFT JOIN users u ON u.id=p.user_id WHERE p.id=?');
  const day = today();
  return { box, threads: rows.map((r) => { const lp = r.last_post ? last.get(r.last_post) : null; return {
    id: r.id, kind: r.kind, subject: r.subject, status: r.status, priority: r.priority, due_date: r.due_date, late: r.kind === 'REQUEST' && r.status === 'OPEN' && r.due_date && r.due_date < day,
    to_label: r.to_label, created_by: r.created_by, created_by_name: r.created_by_name, assignee_id: r.assignee_id, assignee_name: r.assignee_name, updated_at: r.updated_at, unread: r.unread,
    archived: !!r.archived, last: lp ? { by: lp.name, kind: lp.kind, text: clip(lp.body, 140), at: lp.created_at } : null }; }), ...N.counts(db, user) };
}

function getThread(db, user, tid) {
  const { t, m } = member(db, user, tid);
  const members = db.prepare('SELECT m.user_id, m.added_at, u.name, u.role, u.active, w.code AS warehouse_code FROM msg_members m JOIN users u ON u.id=m.user_id LEFT JOIN warehouses w ON w.id=u.warehouse_id WHERE m.thread_id=? ORDER BY m.added_at, u.name').all(t.id)
    .map((x) => ({ id: x.user_id, name: x.name, job: jobOf(x), active: !!x.active }));
  const posts = db.prepare('SELECT p.id, p.user_id, p.kind, p.body, p.created_at, p.details, u.name FROM msg_posts p LEFT JOIN users u ON u.id=p.user_id WHERE p.thread_id=? ORDER BY p.id LIMIT 1000').all(t.id)
    .map((p) => ({ id: p.id, user_id: p.user_id, name: p.name, kind: p.kind, body: p.body, created_at: p.created_at, details: p.details ? JSON.parse(p.details) : null }));
  // opening the conversation reads it
  const top = posts.length ? posts[posts.length - 1].id : 0;
  if (top > m.last_read) db.prepare('UPDATE msg_members SET last_read=? WHERE thread_id=? AND user_id=?').run(top, t.id, user.id);
  db.prepare('UPDATE notifications SET read_at=? WHERE user_id=? AND thread_id=? AND read_at IS NULL').run(now(), user.id, t.id);
  const isReq = t.kind === 'REQUEST', open = t.status === 'OPEN', mine = t.created_by === user.id, assigned = t.assignee_id === user.id;
  return {
    thread: { id: t.id, kind: t.kind, subject: t.subject, status: t.status, priority: t.priority, due_date: t.due_date, link: t.link, to_label: t.to_label, created_by: t.created_by, created_by_name: nameOf(db, t.created_by),
      assignee_id: t.assignee_id, assignee_name: nameOf(db, t.assignee_id), created_at: t.created_at, closed_at: t.closed_at, closed_by_name: nameOf(db, t.closed_by), late: isReq && open && t.due_date && t.due_date < today(), archived: !!m.archived },
    members, posts, last_read: m.last_read,
    can: { reply: true, take: isReq && open && !assigned && !mine && !t.assignee_id, /* someone else already on it: the server would refuse */ pass: isReq && open && (assigned || mine || !t.assignee_id), done: isReq && open && (assigned || mine || !t.assignee_id), reopen: isReq && !open && (mine || t.closed_by === user.id), cancel: isReq && open && mine, add: true },
    ...N.counts(db, user),
  };
}

// ───────────────────────── writing ─────────────────────────
function addPost(db, t, userId, kind, body, details) {
  const pid = Number(db.prepare('INSERT INTO msg_posts (thread_id, user_id, kind, body, created_at, details) VALUES (?,?,?,?,?,?)').run(t.id, userId, kind, body, now(), details ? JSON.stringify(details) : null).lastInsertRowid);
  db.prepare('UPDATE msg_threads SET updated_at=? WHERE id=?').run(now(), t.id);
  if (userId) db.prepare('UPDATE msg_members SET last_read=?, archived=0 WHERE thread_id=? AND user_id=?').run(pid, t.id, userId);
  db.prepare('UPDATE msg_members SET archived=0 WHERE thread_id=?').run(t.id); // something new brings the conversation back for everyone
  return pid;
}
const addMembers = (db, t, ids, by) => { const ins = db.prepare('INSERT OR IGNORE INTO msg_members (thread_id, user_id, added_by, added_at, last_read) VALUES (?,?,?,?,0)'); const added = []; for (const u of ids) if (ins.run(t.id, u, by, now()).changes) added.push(u); return added; };
const others = (db, t, me) => db.prepare('SELECT user_id FROM msg_members WHERE thread_id=? AND user_id<>?').all(t.id, me).map((r) => r.user_id);

function createThread(db, user, b) {
  return db.tx(() => {
    const kind = b.kind === 'REQUEST' ? 'REQUEST' : b.kind === 'MESSAGE' || b.kind == null ? 'MESSAGE' : null;
    if (!kind) throw bad('Choose message or request');
    const subject = oneLine(b.subject, 'Subject', 150, true), body = text(b.body, 'Message', 4000, true);
    const due = kind === 'REQUEST' && b.due_date ? S.reqDate(b.due_date, 'due date') : null;
    const priority = b.priority === 'URGENT' ? 'URGENT' : 'NORMAL';
    const link = b.link ? String(b.link) : null;
    if (link && !LINK_RE.test(link)) throw bad('Invalid link');
    const r = resolve(db, b.to, user);
    const to = r.ids.filter((x) => x !== user.id);
    if (!to.length) throw bad('Choose someone other than yourself');
    const assignee = kind === 'REQUEST' && r.single ? to[0] : null;
    const t0 = now();
    const tid = Number(db.prepare('INSERT INTO msg_threads (subject, kind, status, priority, due_date, assignee_id, link, to_label, created_by, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)')
      .run(subject, kind, 'OPEN', priority, due, assignee, link, clip(r.label, 300), user.id, t0, t0).lastInsertRowid);
    const t = { id: tid };
    addMembers(db, t, [user.id, ...to], user.id);
    addPost(db, t, user.id, 'TEXT', body);
    const urgent = priority === 'URGENT' ? 'URGENT — ' : '';
    N.notify(db, to, { kind: kind === 'REQUEST' ? 'REQUEST' : 'MESSAGE', title: `${urgent}${kind === 'REQUEST' ? 'Request' : 'Message'} from ${user.name}: ${subject}`, body: clip(body, 300) + (due ? ` (due ${due})` : ''), link: `#/inbox/${tid}`, thread_id: tid }, user);
    return { id: tid };
  });
}

function reply(db, user, tid, b, via = 'TEXT') {
  return db.tx(() => {
    const { t } = member(db, user, tid);
    const body = text(b.body, 'Message', 4000, true);
    addPost(db, t, user.id, via, body);
    N.notify(db, others(db, t, user.id), { kind: t.kind === 'REQUEST' ? 'REQUEST_UPDATE' : 'MESSAGE', title: `${user.name} replied: ${t.subject}`, body: clip(body, 300), link: `#/inbox/${t.id}`, thread_id: t.id }, user);
    return { ok: true };
  });
}

// Pass a request (or bring people into a message) — the new people see the whole conversation.
function forward(db, user, tid, b) {
  return db.tx(() => {
    const { t } = member(db, user, tid);
    const r = resolve(db, b.to, user), note = text(b.note, 'Note', 2000);
    const isReq = t.kind === 'REQUEST';
    if (isReq && t.status !== 'OPEN') throw conflict('This request is closed');
    if (isReq && t.assignee_id && t.assignee_id !== user.id && t.created_by !== user.id) throw new AppError(403, 'Only the person it is with, or the one who asked, can pass it on');
    const added = addMembers(db, t, r.ids, user.id);
    const target = r.ids.filter((x) => x !== user.id);
    if (!target.length) throw bad('Choose someone other than yourself');
    let assignee = t.assignee_id;
    // a request passed on is now with the new person or group
    if (isReq) { assignee = r.single ? target[0] : null; db.prepare('UPDATE msg_threads SET assignee_id=?, to_label=? WHERE id=?').run(assignee, clip(r.label, 300), t.id); }
    addPost(db, t, user.id, 'FORWARD', note || '', { to: r.label, assignee: assignee ? nameOf(db, assignee) : null });
    N.notify(db, target, { kind: isReq ? 'REQUEST' : 'MESSAGE', title: isReq ? `${user.name} passed a request to you: ${t.subject}` : `${user.name} added you: ${t.subject}`, body: note ? clip(note, 300) : null, link: `#/inbox/${t.id}`, thread_id: t.id }, user);
    const rest = others(db, t, user.id).filter((x) => !target.includes(x));
    if (isReq) N.notify(db, rest, { kind: 'REQUEST_UPDATE', title: `${t.subject}: passed to ${r.label}`, body: note ? clip(note, 300) : null, link: `#/inbox/${t.id}`, thread_id: t.id }, user);
    return { ok: true, added: added.length };
  });
}

function take(db, user, tid) {
  return db.tx(() => {
    const { t } = member(db, user, tid);
    if (t.kind !== 'REQUEST' || t.status !== 'OPEN') throw conflict('This request is closed');
    if (t.assignee_id === user.id) return { ok: true };
    if (t.assignee_id && t.created_by !== user.id) throw conflict(`${nameOf(db, t.assignee_id)} is already on it`);
    db.prepare('UPDATE msg_threads SET assignee_id=? WHERE id=?').run(user.id, t.id);
    addPost(db, t, user.id, 'STATUS', '', { took: true });
    N.notify(db, [t.created_by], { kind: 'REQUEST_UPDATE', title: `${user.name} is on it: ${t.subject}`, link: `#/inbox/${t.id}`, thread_id: t.id }, user);
    return { ok: true };
  });
}

function setStatus(db, user, tid, b) {
  return db.tx(() => {
    const { t } = member(db, user, tid);
    if (t.kind !== 'REQUEST') throw bad('Only a request can be marked done');
    const to = String(b.status || ''), note = text(b.note, 'Note', 2000);
    if (!['DONE', 'OPEN', 'CANCELLED'].includes(to)) throw bad('Invalid status');
    if (to === t.status) return { ok: true };
    const mine = t.created_by === user.id;
    if (to === 'DONE' && !(t.status === 'OPEN' && (mine || t.assignee_id === user.id || !t.assignee_id))) throw new AppError(403, 'Only the person it is with, or the one who asked, can mark it done');
    if (to === 'CANCELLED' && !(t.status === 'OPEN' && mine)) throw new AppError(403, 'Only the one who asked can cancel it');
    if (to === 'OPEN' && !(mine || t.closed_by === user.id)) throw new AppError(403, 'Only the one who asked can open it again');
    const t0 = now();
    if (to === 'OPEN') db.prepare("UPDATE msg_threads SET status='OPEN', closed_by=NULL, closed_at=NULL, reminded_on=NULL WHERE id=?").run(t.id);
    else db.prepare('UPDATE msg_threads SET status=?, closed_by=?, closed_at=? WHERE id=?').run(to, user.id, t0, t.id);
    addPost(db, t, user.id, 'STATUS', note || '', { status: to });
    const say = { DONE: 'done', OPEN: 'opened again', CANCELLED: 'cancelled' }[to];
    N.notify(db, others(db, t, user.id), { kind: to === 'DONE' ? 'REQUEST_DONE' : 'REQUEST_UPDATE', title: `${user.name} marked it ${say}: ${t.subject}`, body: note ? clip(note, 300) : null, link: `#/inbox/${t.id}`, thread_id: t.id }, user);
    return { ok: true };
  });
}

function setArchived(db, user, tid, b) {
  const { t } = member(db, user, tid);
  db.prepare('UPDATE msg_members SET archived=? WHERE thread_id=? AND user_id=?').run(b.archived ? 1 : 0, t.id, user.id);
  return { ok: true };
}

// A reply that came back on WhatsApp joins the conversation it answers.
function replyFromWhatsApp(db, userId, tid, body) {
  const u = db.prepare('SELECT * FROM users WHERE id=? AND active=1').get(userId);
  if (!u || !db.prepare('SELECT 1 FROM msg_members WHERE thread_id=? AND user_id=?').get(tid, userId)) return false;
  reply(db, u, tid, { body: clip(body, 4000) }, 'WHATSAPP');
  return true;
}

// ───────────────────────── teams (administrator) ─────────────────────────
const admOnly = (u) => { if (u.role !== 'ADMIN') throw new AppError(403, 'Only the administrator can do this'); };
function listTeams(db, user) { admOnly(user); return { teams: teamsOf(db, true), people: directory(db, user) }; }
function saveTeam(db, user, tid, b) {
  admOnly(user);
  return db.tx(() => {
    const name = oneLine(b.name, 'Team name', 80, true), note = oneLine(b.note, 'Note', 300);
    if (!Array.isArray(b.members)) throw bad('Choose the people in the team');
    const ids = [...new Set(b.members.map((x) => id(x, 'person')))];
    for (const u of ids) if (!db.prepare('SELECT 1 FROM users WHERE id=? AND demo=0').get(u)) throw bad('Invalid person');
    const dup = db.prepare('SELECT id FROM teams WHERE name=? COLLATE NOCASE AND id<>?').get(name, tid ?? 0);
    if (dup) throw conflict('A team with this name already exists');
    let teamId = tid;
    if (tid == null) teamId = Number(db.prepare('INSERT INTO teams (name, note, active, created_by, created_at) VALUES (?,?,1,?,?)').run(name, note, user.id, now()).lastInsertRowid);
    else {
      if (!db.prepare('SELECT 1 FROM teams WHERE id=?').get(id(tid, 'team'))) throw notFound('Team not found');
      db.prepare('UPDATE teams SET name=?, note=?, active=? WHERE id=?').run(name, note, b.active === false ? 0 : 1, tid);
    }
    db.prepare('DELETE FROM team_members WHERE team_id=?').run(teamId);
    for (const u of ids) db.prepare('INSERT INTO team_members (team_id, user_id) VALUES (?,?)').run(teamId, u);
    audit(db, user, tid == null ? 'TEAM_ADDED' : 'TEAM_CHANGED', 'team', teamId, `Team "${name}": ${ids.length} member(s)${b.active === false ? ', not in use' : ''}`);
    return { id: teamId };
  });
}

module.exports = { people, listThreads, getThread, createThread, reply, forward, take, setStatus, setArchived, replyFromWhatsApp, listTeams, saveTeam, internal: { resolve, jobOf } };
