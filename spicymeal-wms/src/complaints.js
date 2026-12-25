'use strict';
// Complaint follow-up: who owns a complaint, the day it must be settled by, the order it is about, what the customer was
// given and what that cost, and whether the branch was at fault.
// The complaint itself stays a row of the one complaints list (ig_comments with a complaint subject, src/instagram.js);
// the follow-up sits beside it in complaint_cases. The administrator and marketing manage it. A branch sees the
// complaints about itself and writes its answer. Nothing here talks to a customer or reads another system.
const S = require('./services');
const N = require('./notify');
const { normalizePhone, maskPhone } = require('./crmcore');
const { AppError, bad, notFound, now } = S;

const ADM = 'ADMIN', MKT = 'MARKETING', BR = 'BRANCH';
const COMPLAINTS = ['DELIVERY', 'QUALITY', 'SLOW', 'PHONE', 'STAFF'];
const COMPLAINT_SQL = `(${COMPLAINTS.map((t) => `'${t}'`).join(',')})`;
const FAULT = ['UNKNOWN', 'BRANCH', 'NOT_BRANCH'];
const COMP = ['NONE', 'REFUND', 'REPLACEMENT', 'FREE_ITEM', 'VOUCHER', 'OTHER'];
const DUE_DAYS = 3;          // a complaint is to be settled within three days unless another day is set
const SCORE_EACH = 2;        // Branch Scorecard: points a branch loses for each complaint it was at fault for
const SCORE_MAX = 10;        // ... and the most it can lose
const MINE_MAX = 500;        // rows in a branch's list, open ones first
const KEEP_DAYS = 90;        // a branch still sees a settled complaint for this long
const LINK = '#/instagram?tab=complaints&status=FOLLOW';

const manage = (u) => { if (!u || ![ADM, MKT].includes(u.role)) throw new AppError(403, 'Only the administrator or marketing can do this'); };
const riyadhDay = (ts) => (ts ? new Date(Date.parse(ts) + 3 * 3600e3).toISOString().slice(0, 10) : null);
const dayOf = (c) => c.comment_day || String(c.created_at).slice(0, 10);
function text(v, field, max, required = false) {
  if (v != null && typeof v !== 'string' && typeof v !== 'number') throw bad(`Invalid ${field}`);
  const s = String(v ?? '').replace(/\r\n?/g, '\n').trim();
  if (!s) { if (required) throw bad(`${field} is required`); return null; }
  if (s.length > max) throw bad(`${field} is too long (at most ${max} characters)`);
  return s;
}

const SELECT = `SELECT c.id, c.comment_day, c.created_at, c.channel, c.topic, c.branch_id, b.branch_name, c.author, c.comment_text, c.status, c.source,
    k.id AS case_id, k.owner_id, ou.name AS owner_name, k.due_day, k.order_ref, k.customer_phone, k.fault, k.comp_kind, k.comp_cost_h, k.comp_note,
    k.branch_note, k.branch_note_at, bu.name AS branch_note_by_name, k.state, k.outcome, k.settled_at, su.name AS settled_by_name
  FROM ig_comments c LEFT JOIN branches b ON b.id=c.branch_id LEFT JOIN complaint_cases k ON k.comment_id=c.id
    LEFT JOIN users ou ON ou.id=k.owner_id LEFT JOIN users bu ON bu.id=k.branch_note_by LEFT JOIN users su ON su.id=k.settled_by
  WHERE c.topic IN ${COMPLAINT_SQL}`;

/** The follow-up of one complaint as the screens read it. A complaint nobody has followed up yet still has a deadline. */
function follow(r, today, { phone = true } = {}) {
  const day = dayOf(r);
  const due = r.due_day || S.addDays(day, DUE_DAYS);
  const settled = r.state === 'SETTLED';
  const done = settled ? riyadhDay(r.settled_at) : null;
  return {
    started: r.case_id != null, state: settled ? 'SETTLED' : 'OPEN', owner_id: r.owner_id ?? null, owner_name: r.owner_name || null,
    due_day: due, late: settled ? done > due : today > due, days_left: settled ? null : Math.round((Date.parse(due) - Date.parse(today)) / 864e5),
    order_ref: r.order_ref || null, ...(phone ? { customer_phone: r.customer_phone || null } : {}),
    fault: r.fault || 'UNKNOWN', comp_kind: r.comp_kind || 'NONE', comp_cost_h: Number(r.comp_cost_h || 0), comp_note: r.comp_note || null,
    branch_note: r.branch_note || null, branch_note_by_name: r.branch_note_by_name || null, branch_note_at: r.branch_note_at || null,
    outcome: r.outcome || null, settled_day: done, settled_by_name: r.settled_by_name || null,
  };
}

/** Adds the follow-up to the complaint rows of the marketing list (the other rows are left as they are). */
function attach(db, user, comments) {
  manage(user);
  const ids = comments.filter((c) => COMPLAINTS.includes(c.topic)).map((c) => c.id);
  if (!ids.length) return comments;
  const today = S.today(), by = new Map();
  for (let i = 0; i < ids.length; i += 200) {
    const part = ids.slice(i, i + 200);
    for (const r of db.prepare(`${SELECT} AND c.id IN (${S.IN(part)})`).all(...part)) by.set(r.id, follow(r, today));
  }
  for (const c of comments) if (by.has(c.id)) c.follow = by.get(c.id);
  return comments;
}

/** The marketing comments list. With complaints=1 each complaint carries its follow-up; status=FOLLOW keeps the complaints
 *  that are not settled yet. That choice is made in the query itself, before its row limit: settling a complaint does not
 *  change the comment's own status, so many settled complaints could otherwise fill the list and hide an open one.
 *  masked: the customer numbers typed on the complaints are shown masked (the administrator is viewing as marketing). */
function list(db, user, query = {}, { masked = false } = {}) {
  const IG = require('./instagram');
  const all = query.complaints === '1', open = all && query.status === 'FOLLOW';
  const r = IG.listComments(db, user, open ? { ...query, status: null, follow: 'OPEN' } : { ...query, follow: null });
  if (all) attach(db, user, r.comments);
  if (open) r.comments = r.comments.filter((c) => c.follow && c.follow.state === 'OPEN');
  if (masked) for (const c of r.comments) if (c.follow?.customer_phone) c.follow.customer_phone = maskPhone(normalizePhone(c.follow.customer_phone).e164);
  return r;
}

/** The people a complaint can be given to: the administrator and marketing. */
function owners(db, user) {
  manage(user);
  return { owners: db.prepare(`SELECT id, name, role FROM users WHERE active=1 AND role IN ('${ADM}','${MKT}') ORDER BY name`).all() };
}

/** A branch's own complaints: the ones not settled yet, and the settled ones of the last 90 days. No customer phone number. */
function mine(db, user) {
  if (!user || user.role !== BR) throw new AppError(403, 'You do not have access to this');
  const today = S.today(), since = S.addDays(today, -KEEP_DAYS);
  // the choice and the order are made in the query, before its row limit: an old open complaint is never pushed out by newer ones
  const DAY = 'COALESCE(c.comment_day, substr(c.created_at,1,10))', DUE = `COALESCE(k.due_day, date(${DAY}, '+${DUE_DAYS} days'))`, OPEN = "COALESCE(k.state,'OPEN')<>'SETTLED'";
  const rows = db.prepare(`${SELECT} AND c.branch_id=? AND (${OPEN} OR ${DAY}>=?)
      ORDER BY CASE WHEN ${OPEN} THEN 0 ELSE 1 END, CASE WHEN ${OPEN} THEN ${DUE} END, ${DAY} DESC, c.id DESC LIMIT ${MINE_MAX}`).all(user.branch_id, since)
    .map((r) => ({ id: r.id, day: dayOf(r), channel: r.channel, topic: r.topic, author: r.author || null, comment_text: r.comment_text, follow: follow(r, today, { phone: false }) }));
  const n = db.prepare(`SELECT COUNT(*) open, SUM(CASE WHEN ${DUE}<? THEN 1 ELSE 0 END) late FROM ig_comments c LEFT JOIN complaint_cases k ON k.comment_id=c.id
    WHERE c.topic IN ${COMPLAINT_SQL} AND c.branch_id=? AND ${OPEN}`).get(today, user.branch_id);
  return { today, keep_days: KEEP_DAYS, complaints: rows, open: Number(n.open), late: Number(n.late || 0) };
}

function complaintRow(db, cid) {
  const c = db.prepare('SELECT * FROM ig_comments WHERE id=?').get(S.id(cid, 'complaint'));
  if (!c || !COMPLAINTS.includes(c.topic)) throw notFound('Complaint not found');
  return c;
}
const caseOf = (db, commentId) => db.prepare('SELECT * FROM complaint_cases WHERE comment_id=?').get(commentId) || null;
function newCase(db, user, c) {
  const t = now();
  db.prepare('INSERT INTO complaint_cases (comment_id, created_by, created_at, updated_at) VALUES (?,?,?,?)').run(c.id, user.id, t, t);
  // the branch hears about a complaint the first time somebody follows it up
  if (c.branch_id && user.role !== BR) {
    N.notify(db, N.roleUsers(db, BR, { branch_id: c.branch_id }), { kind: 'REQUEST', title: 'A customer complaint about your branch was recorded', body: clip(c.comment_text), link: '#/complaints' }, user);
  }
  return caseOf(db, c.id);
}
const clip = (s) => { const t = String(s || '').replace(/\s+/g, ' ').trim(); return t.length > 160 ? t.slice(0, 159) + '…' : t; };
const one = (db, id) => follow(db.prepare(`${SELECT} AND c.id=?`).get(id), S.today());

/** Saves the follow-up of a complaint: owner, deadline, order, compensation, fault, and settles or re-opens it. */
function save(db, user, cid, body = {}) {
  manage(user);
  return db.tx(() => {
    const c = complaintRow(db, cid);
    const old = caseOf(db, c.id) || newCase(db, user, c);
    const v = (k) => (body[k] === undefined ? old[k] : body[k]);
    const owner = v('owner_id') === '' || v('owner_id') == null ? null : S.id(v('owner_id'), 'owner');
    if (owner && owner !== old.owner_id && !db.prepare(`SELECT 1 FROM users WHERE id=? AND active=1 AND role IN ('${ADM}','${MKT}')`).get(owner)) throw bad('Choose the person responsible from the list');
    const day = dayOf(c);
    const due = v('due_day') ? S.reqDate(v('due_day'), 'deadline') : null;
    if (due && due < day) throw bad('The deadline cannot be before the day of the complaint');
    const fault = FAULT.includes(v('fault')) ? v('fault') : (() => { throw bad('Say whether the branch was at fault'); })();
    if (fault === 'BRANCH' && !c.branch_id) throw bad('Name the branch on the complaint first');
    const kind = COMP.includes(v('comp_kind')) ? v('comp_kind') : (() => { throw bad('Choose the compensation'); })();
    let cost = 0;
    if (kind !== 'NONE') {
      const typed = body.comp_cost === undefined ? (old.comp_kind === 'NONE' ? null : old.comp_cost_h) : S.money(body.comp_cost, 'cost');
      if (typed == null) throw bad('Enter the compensation cost (0 if it cost nothing)');
      cost = typed;
    }
    const f = { owner, due, order_ref: text(v('order_ref'), 'Order number', 40), customer_phone: text(v('customer_phone'), 'Phone number', 30), fault, kind, cost,
      comp_note: kind === 'NONE' ? null : text(v('comp_note'), 'Compensation details', 200), outcome: text(v('outcome'), 'What was done', 600) };
    const settle = body.settle === undefined ? old.state === 'SETTLED' : body.settle === true;
    if (settle) {
      if (!f.outcome) throw bad('Write what was done before settling the complaint');
      if (c.branch_id && fault === 'UNKNOWN') throw bad('Say whether the branch was at fault before settling the complaint');
    }
    const was = old.state === 'SETTLED';
    db.prepare(`UPDATE complaint_cases SET owner_id=?, due_day=?, order_ref=?, customer_phone=?, fault=?, comp_kind=?, comp_cost_h=?, comp_note=?, outcome=?, state=?, settled_by=?, settled_at=?, updated_at=? WHERE id=?`)
      .run(f.owner, f.due, f.order_ref, f.customer_phone, f.fault, f.kind, f.cost, f.comp_note, f.outcome, settle ? 'SETTLED' : 'OPEN',
        settle ? (was ? old.settled_by : user.id) : null, settle ? (was ? old.settled_at : now()) : null, now(), old.id);
    if (settle !== was) S.audit(db, user, settle ? 'COMPLAINT_SETTLED' : 'COMPLAINT_REOPENED', 'complaint_cases', old.id, `Complaint ${c.id} ${settle ? 'settled' : 're-opened'}${f.kind !== 'NONE' ? `, ${f.kind} ${(f.cost / 100).toFixed(2)} SAR` : ''}`);
    else if (f.kind !== old.comp_kind || f.cost !== Number(old.comp_cost_h || 0)) S.audit(db, user, 'COMPLAINT_COMPENSATION', 'complaint_cases', old.id, `Complaint ${c.id}: ${f.kind} ${(f.cost / 100).toFixed(2)} SAR`);
    if (f.owner && f.owner !== old.owner_id && !settle) {
      N.notify(db, [f.owner], { kind: 'REQUEST', title: `A complaint is yours to settle by ${f.due || S.addDays(day, DUE_DAYS)}`, body: clip(c.comment_text), link: LINK }, user);
    }
    return one(db, c.id);
  });
}

/** The branch's own answer to a complaint about it. It tells the owner; a settled complaint is closed to it. */
function branchNote(db, user, cid, body = {}) {
  if (!user || user.role !== BR) throw new AppError(403, 'Only the branch can write its answer');
  return db.tx(() => {
    const c = db.prepare('SELECT * FROM ig_comments WHERE id=?').get(S.id(cid, 'complaint'));
    if (!c || !COMPLAINTS.includes(c.topic) || c.branch_id !== user.branch_id) throw notFound('Complaint not found');
    const k = caseOf(db, c.id) || newCase(db, user, c);
    if (k.state === 'SETTLED') throw new AppError(409, 'This complaint is settled and cannot be changed');
    const note = text(body.note, 'Your answer', 600, true);
    db.prepare('UPDATE complaint_cases SET branch_note=?, branch_note_by=?, branch_note_at=?, updated_at=? WHERE id=?').run(note, user.id, now(), now(), k.id);
    const to = k.owner_id ? [k.owner_id] : [...N.roleUsers(db, MKT), ...N.roleUsers(db, ADM)];
    N.notify(db, to, { kind: 'REQUEST', title: 'A branch answered a complaint', body: clip(note), link: LINK }, user);
    const r = db.prepare(`${SELECT} AND c.id=?`).get(c.id);
    return follow(r, S.today(), { phone: false });
  });
}

function range(q) {
  const to = q.to ? S.reqDate(q.to, 'to') : S.today();
  const from = q.from ? S.reqDate(q.from, 'from') : S.addDays(to, -29);
  if (from > to) throw bad('"From" date must be on or before "To" date');
  if (Math.round((Date.parse(to) - Date.parse(from)) / 864e5) > 366) throw bad('Choose a period of at most one year');
  return { from, to };
}
const inPeriod = "COALESCE(c.comment_day, substr(c.created_at,1,10)) BETWEEN ? AND ?";

/** Complaints and compensation by branch for a period (by the day of the complaint). */
function report(db, user, q = {}) {
  manage(user);
  const { from, to } = range(q);
  const today = S.today();
  const branches = new Map(), kinds = new Map(COMP.filter((k) => k !== 'NONE').map((k) => [k, { kind: k, n: 0, cost_h: 0 }]));
  const totals = { complaints: 0, open: 0, late: 0, fault: 0, no_owner: 0, compensated: 0, cost_h: 0 };
  for (const r of db.prepare(`${SELECT} AND ${inPeriod}`).all(from, to)) {
    const f = follow(r, today);
    const key = r.branch_id == null ? 0 : r.branch_id;
    if (!branches.has(key)) branches.set(key, { branch_id: r.branch_id ?? null, branch_name: r.branch_name || null, complaints: 0, open: 0, late: 0, fault: 0, compensated: 0, cost_h: 0 });
    const b = branches.get(key);
    for (const t of [b, totals]) {
      t.complaints += 1;
      if (f.state === 'OPEN') t.open += 1;
      if (f.state === 'OPEN' && f.late) t.late += 1;   // still open after its deadline (one settled late is not counted)
      if (f.fault === 'BRANCH') t.fault += 1;
      if (f.comp_kind !== 'NONE') { t.compensated += 1; t.cost_h += f.comp_cost_h; }
    }
    if (f.state === 'OPEN' && !f.owner_id) totals.no_owner += 1;
    if (f.comp_kind !== 'NONE') { const k = kinds.get(f.comp_kind); k.n += 1; k.cost_h += f.comp_cost_h; }
  }
  const list = [...branches.values()].sort((a, b) => b.complaints - a.complaints || b.cost_h - a.cost_h || String(a.branch_name || '').localeCompare(String(b.branch_name || '')));
  return { from, to, due_days: DUE_DAYS, score_each: SCORE_EACH, score_max: SCORE_MAX, totals, branches: list, kinds: [...kinds.values()].filter((k) => k.n) };
}

/** Branch Scorecard: complaints of the period per branch, and the points lost for the ones the branch was at fault for. */
function scorePart(db, from, to) {
  const out = new Map();
  for (const r of db.prepare(`SELECT c.branch_id, COUNT(*) AS n, SUM(CASE WHEN k.fault='BRANCH' THEN 1 ELSE 0 END) AS fault
      FROM ig_comments c LEFT JOIN complaint_cases k ON k.comment_id=c.id
      WHERE c.branch_id IS NOT NULL AND c.topic IN ${COMPLAINT_SQL} AND ${inPeriod} GROUP BY c.branch_id`).all(from, to)) {
    const fault = Number(r.fault || 0);
    out.set(r.branch_id, { complaints: Number(r.n), fault, points: Math.min(SCORE_MAX, fault * SCORE_EACH) });
  }
  return out;
}

/** The complaints past their deadline that are not settled yet, the longest wait first: the ones the complaints list marks late. */
function late(db) {
  const today = S.today();
  return db.prepare(`${SELECT} AND (k.state IS NULL OR k.state<>'SETTLED')`).all().map((r) => ({ branch_name: r.branch_name, due_day: follow(r, today).due_day }))
    .filter((r) => r.due_day < today).sort((a, b) => (a.due_day < b.due_day ? -1 : 1));
}

/** Hourly: tells the owner the day before the deadline, on the day, and once when it has passed (then the administrators too). */
function reminders(db) {
  const today = S.today(), sent = [];
  const once = (key) => { if (db.prepare('SELECT 1 FROM app_meta WHERE key=?').get(key)) return false; db.prepare('INSERT INTO app_meta (key, value) VALUES (?, ?)').run(key, now()); return true; };
  const rows = db.prepare(`SELECT k.id, k.owner_id, k.due_day, k.created_at, c.comment_text, c.comment_day, c.created_at AS recorded_at, b.branch_name
    FROM complaint_cases k JOIN ig_comments c ON c.id=k.comment_id LEFT JOIN branches b ON b.id=c.branch_id WHERE k.state='OPEN' AND k.owner_id IS NOT NULL`).all();
  for (const k of rows) {
    const due = k.due_day || S.addDays(k.comment_day || String(k.recorded_at).slice(0, 10), DUE_DAYS);
    const left = Math.round((Date.parse(due) - Date.parse(today)) / 864e5);
    if (left > 1) continue;
    const step = left < 0 ? 'late' : String(left);
    if (!once(`complaint.${k.id}.${due}.${step}`)) continue;
    const where = k.branch_name ? ` (${k.branch_name})` : '';
    const title = left < 0 ? `Complaint past its deadline${where}` : left === 0 ? `Complaint to settle today${where}` : `Complaint to settle by tomorrow${where}`;
    const to = left < 0 ? [k.owner_id, ...N.roleUsers(db, ADM)] : [k.owner_id];
    N.notify(db, to, { kind: 'REQUEST', title, body: clip(k.comment_text), link: LINK });
    sent.push(k.id);
  }
  return sent;
}

module.exports = { attach, list, owners, mine, save, branchNote, report, scorePart, late, LINK, reminders, COMPLAINTS, FAULT, COMP, DUE_DAYS, SCORE_EACH, SCORE_MAX };
