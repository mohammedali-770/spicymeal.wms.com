'use strict';
// Schedules (stage 3 of the staff module): who works where on which day.
// A schedule is loaded from the owner's own plan file exactly as it is — nothing is worked out,
// filled in or corrected on the way in. After that HR or the administrator can change one person's day
// at a time; every change raises the version and is written to the change log with what it was
// before. Schedules are never deleted, only put away. HR and the administrator only.
const S = require('./services');
const { AppError, audit, id, bad, notFound, conflict, now, reqDate } = S;
const { schedOnly, text, lastId, placeResolver, key } = require('./staff').internal;
const { rulesOf } = require('./stafffacts').internal;

const JOBS = { BRANCH: ['CASHIER', 'SUPPORT'], CALLCENTER: ['AGENT'] };
const JOB_IN = { cashier: 'CASHIER', supportservices: 'SUPPORT' };
const JOB_SAY = { CASHIER: 'Cashier', SUPPORT: 'Support services', AGENT: 'Call center' };
const KINDS = ['D', 'N', 'DN', 'SB', 'SP'];
const KIND_SAY = { D: 'Day', N: 'Evening', DN: 'Full day', SB: 'Standby', SP: 'Working as support' };
const KINDS_FOR = { CASHIER: KINDS, SUPPORT: ['D', 'N', 'DN'], AGENT: ['D', 'N'] };
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const MAX_DAYS = 120, MAX_PEOPLE = 400, MAX_SEGS = 4, EDIT_SEGS = 2;
const J = (s, d) => { try { const v = JSON.parse(s); return v ?? d; } catch { return d; } };
const str = (v, max = 200) => (typeof v === 'string' || typeof v === 'number' ? String(v).trim().slice(0, max) : '');
const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);
const nextDay = (iso) => { const d = new Date(iso + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + 1); return d.toISOString().slice(0, 10); };
const validDate = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v + 'T00:00:00Z')) && new Date(v + 'T00:00:00Z').toISOString().slice(0, 10) === v;
function daysOf(start, end) { const out = []; for (let d = start; d <= end && out.length <= MAX_DAYS; d = nextDay(d)) out.push(d); return out; }
const refOf = (r) => (r.branch_id ? `b${r.branch_id}` : r.workplace ? `w:${r.workplace}` : null);

function sched(db, sid) { const s = db.prepare('SELECT * FROM schedules WHERE id=?').get(id(sid, 'schedule')); if (!s) throw notFound('Schedule not found'); return s; }
function parsePlace(db, v) {
  const s = String(v ?? '');
  if (/^b\d{1,9}$/.test(s)) { const b = db.prepare('SELECT id, branch_name FROM branches WHERE id=?').get(Number(s.slice(1))); if (!b) throw bad('Invalid branch'); return { branch_id: b.id, workplace: null, label: b.branch_name }; }
  if (s.startsWith('w:')) { const w = text(s.slice(2), 'Workplace', 80, true); return { branch_id: null, workplace: w, label: w }; }
  throw bad('Choose the branch');
}

// ───────────────────────── reading ─────────────────────────
function listSchedules(db, user, q = {}) {
  schedOnly(user);
  const where = [], p = [];
  if (q.staff) { where.push('s.id IN (SELECT schedule_id FROM schedule_people WHERE staff_id=?)'); p.push(id(q.staff, 'person')); }
  const rows = db.prepare(`SELECT s.*, u.name AS created_by_name,
      (SELECT COUNT(DISTINCT staff_id) FROM schedule_people WHERE schedule_id=s.id) AS people,
      (SELECT COUNT(*) FROM schedule_shifts WHERE schedule_id=s.id) AS shifts
    FROM schedules s LEFT JOIN users u ON u.id=s.created_by ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY s.status, s.start_date DESC, s.id DESC LIMIT 500`).all(...p);
  return { schedules: rows.map(({ extra, ...r }) => ({ ...r, draft: !!r.draft })) };
}

function load(db, s) {
  const places = db.prepare('SELECT sp.*, b.branch_name FROM schedule_places sp LEFT JOIN branches b ON b.id=sp.branch_id WHERE sp.schedule_id=? ORDER BY sp.position').all(s.id)
    .map((r) => ({ ref: refOf(r), label: r.branch_id ? r.branch_name : r.workplace, branch: !!r.branch_id, two_shifts: r.two_shifts == null ? null : !!r.two_shifts, support_rank: r.support_rank }));
  const people = db.prepare(`SELECT sp.job, sp.staff_id, sp.position, sp.hours, sp.label, sp.hide_off, st.staff_no, st.name, st.name_en, st.status, st.left_on, f.roles
    FROM schedule_people sp JOIN staff st ON st.id=sp.staff_id LEFT JOIN staff_facts f ON f.staff_id=sp.staff_id WHERE sp.schedule_id=? ORDER BY sp.job, sp.position`).all(s.id)
    .map(({ roles, ...r }) => { const rl = roles == null ? null : J(roles, []); return { ...r, hide_off: !!r.hide_off, roles_known: !!(rl && rl.length), kitchen: !!(rl && rl.includes('KITCHEN')) }; });
  const shifts = db.prepare('SELECT sh.job, sh.staff_id, sh.day, sh.seq, sh.kind, sh.branch_id, sh.workplace, sh.time_from, sh.time_to, sh.note, b.branch_name FROM schedule_shifts sh LEFT JOIN branches b ON b.id=sh.branch_id WHERE sh.schedule_id=? ORDER BY sh.day, sh.job, sh.staff_id, sh.seq').all(s.id)
    .map((r) => ({ job: r.job, staff_id: r.staff_id, day: r.day, seq: r.seq, kind: r.kind, place: refOf(r), place_label: r.branch_id ? r.branch_name : r.workplace, from: r.time_from, to: r.time_to, note: r.note }));
  return { places, people, shifts };
}

// Approved leave (HR) that touches these days: staff_id → [{ start_date, end_date }].
function leaveIn(db, from, to) {
  const out = new Map();
  for (const r of db.prepare("SELECT staff_id, data FROM hr_requests WHERE kind='LEAVE' AND status='APPROVED'").all()) {
    const l = J(r.data, {});
    if (!l.start_date || !l.end_date || l.start_date > to || l.end_date < from) continue;
    if (!out.has(r.staff_id)) out.set(r.staff_id, []);
    out.get(r.staff_id).push({ start_date: l.start_date, end_date: l.end_date });
  }
  return out;
}
const isAway = (leave, sid, day) => (leave.get(sid) || []).some((l) => l.start_date <= day && l.end_date >= day);

// What deserves a look. It only points: nothing is changed and nothing is decided here.
function lookAt(s, d, leave = new Map()) {
  const out = { gaps: [], support_open: [], kitchen_nights: [], left: [], on_leave: [], roles_unknown: 0, support_places: 0 };
  const person = new Map(d.people.map((p) => [`${p.job}|${p.staff_id}`, p]));
  for (const sh of d.shifts) { const p = person.get(`${sh.job}|${sh.staff_id}`); if (p && p.status === 'LEFT' && p.left_on && sh.day > p.left_on) out.left.push({ staff_no: p.staff_no, staff_id: p.staff_id, job: sh.job, day: sh.day });
    else if (p && sh.kind !== 'SB' && isAway(leave, sh.staff_id, sh.day)) out.on_leave.push({ staff_no: p.staff_no, name: p.name, staff_id: p.staff_id, job: sh.job, day: sh.day, label: sh.place_label ?? null }); }
  if (s.kind !== 'BRANCH') return out;
  const days = daysOf(s.start_date, s.end_date), dayCash = new Set(), eveCash = new Set(), support = new Set();
  for (const sh of d.shifts) {
    if (!sh.place) continue;
    const k = `${sh.day}|${sh.place}`;
    if (sh.job === 'SUPPORT' || sh.kind === 'SP') support.add(k);
    else if (sh.job === 'CASHIER') { if (sh.kind === 'D' || sh.kind === 'DN') dayCash.add(k); if (sh.kind === 'N' || sh.kind === 'DN') eveCash.add(k); }
  }
  if (d.people.some((p) => p.job === 'CASHIER')) for (const pl of d.places) for (const day of days) {
    const k = `${day}|${pl.ref}`;
    if (!eveCash.has(k)) out.gaps.push({ day, place: pl.ref, label: pl.label, shift: 'N' });
    if (pl.two_shifts && !dayCash.has(k)) out.gaps.push({ day, place: pl.ref, label: pl.label, shift: 'D' });
  }
  const ranked = d.places.filter((p) => p.support_rank != null).sort((a, b) => a.support_rank - b.support_rank);
  out.support_places = ranked.length;
  for (const pl of ranked) for (const day of days) if (!support.has(`${day}|${pl.ref}`)) out.support_open.push({ day, place: pl.ref, label: pl.label, rank: pl.support_rank });
  for (const sh of d.shifts) {
    if (sh.job !== 'CASHIER' || !sh.place || (sh.kind !== 'N' && sh.kind !== 'DN')) continue;
    const p = person.get(`CASHIER|${sh.staff_id}`);
    if (p && p.kitchen && !support.has(`${sh.day}|${sh.place}`)) out.kitchen_nights.push({ day: sh.day, place: sh.place, label: sh.place_label, staff_no: p.staff_no, staff_id: p.staff_id });
  }
  out.roles_unknown = d.people.filter((p) => p.job === 'CASHIER' && !p.roles_known).length;
  return out;
}

// The usual times for each kind of shift: the ones this schedule already uses most; when it has
// none yet, the times in the rules. Nothing is assumed when neither is recorded.
function usualTimes(db, d) {
  const count = {}, rules = rulesOf(db), out = {};
  for (const sh of d.shifts) if (sh.from && sh.to) { const k = `${sh.job}|${sh.kind}|${sh.from}|${sh.to}`; count[k] = (count[k] || 0) + 1; }
  const fromRules = { D: [rules.day_start, rules.day_end], N: [rules.eve_start, rules.eve_end], DN: [rules.full_start, rules.full_end], SP: [rules.eve_start, rules.eve_end] };
  for (const job of Object.keys(KINDS_FOR)) { out[job] = {}; for (const kind of KINDS_FOR[job]) {
    const best = Object.entries(count).filter(([k]) => k.startsWith(`${job}|${kind}|`)).sort((a, b) => b[1] - a[1])[0];
    if (best) { const [, , f, t] = best[0].split('|'); out[job][kind] = [f, t]; } else if (job !== 'AGENT' && fromRules[kind] && fromRules[kind][0] && fromRules[kind][1]) out[job][kind] = fromRules[kind];
  } }
  return out;
}

function getSchedule(db, user, sid) {
  schedOnly(user);
  const s = sched(db, sid), d = load(db, s);
  const { extra, ...schedule } = s;
  const inIt = new Set(d.people.map((p) => p.staff_id));
  const build = J(extra, {}).build || null;
  return { build, schedule: { ...schedule, draft: !!s.draft, created_by_name: db.prepare('SELECT name FROM users WHERE id=?').get(s.created_by)?.name ?? null }, days: daysOf(s.start_date, s.end_date), ...d, look: lookAt(s, d, leaveIn(db, s.start_date, s.end_date)), usual: usualTimes(db, d),
    jobs: JOBS[s.kind], kinds: KINDS_FOR,
    options: { places: db.prepare('SELECT id, branch_name, active FROM branches ORDER BY branch_name').all().map((b) => ({ ref: `b${b.id}`, label: b.branch_name, active: !!b.active })),
      staff: db.prepare("SELECT id, staff_no, name FROM staff WHERE status='ACTIVE' ORDER BY staff_no COLLATE NOCASE").all().map((x) => ({ ...x, in: inIt.has(x.id) })) },
    changes: db.prepare('SELECT COUNT(*) n FROM schedule_changes WHERE schedule_id=?').get(s.id).n };
}

function listChanges(db, user, sid) {
  schedOnly(user);
  const s = sched(db, sid);
  const rows = db.prepare('SELECT c.*, u.name AS by_name FROM schedule_changes c LEFT JOIN users u ON u.id=c.changed_by WHERE c.schedule_id=? ORDER BY c.version DESC, c.id DESC LIMIT 2000').all(s.id)
    .map((r) => ({ ...r, from_file: !!r.from_file, details: J(r.details, null) }));
  return { schedule: { id: s.id, name: s.name, version: s.version, status: s.status, source_file: s.source_file, source_updated: s.source_updated, created_at: s.created_at }, changes: rows };
}

// The schedule back in the shape of the plan file — used to prove that loading changed nothing.
function exportCells(db, sid) {
  const s = sched(db, sid), d = load(db, s), no = new Map(d.people.map((p) => [p.staff_id, p.staff_no])), out = {};
  for (const sh of d.shifts) { const o = ((out[sh.job] ||= {})[no.get(sh.staff_id)] ||= {}); (o[sh.day] ||= []).push([sh.kind, sh.place_label ?? '', sh.from && sh.to ? `${sh.from}-${sh.to}` : '', sh.note ?? '']); }
  return { days: daysOf(s.start_date, s.end_date), version: s.version, cells: out };
}

// ───────────────────────── loading a plan file ─────────────────────────
// drafts never block: only schedules in use may not overlap
function overlapping(db, kind, start, end, notId = 0) { return db.prepare("SELECT id, name FROM schedules WHERE kind=? AND status='ACTIVE' AND draft=0 AND start_date<=? AND end_date>=? AND id<>?").get(kind, end, start, notId); }
function readDays(plan, errors) {
  const days = Array.isArray(plan.days) ? plan.days : [];
  if (!days.length) { errors.push('The file has no list of days'); return []; }
  if (days.length > MAX_DAYS) { errors.push(`The file covers more than ${MAX_DAYS} days`); return []; }
  for (let i = 0; i < days.length; i++) {
    if (!validDate(days[i])) { errors.push(`"${str(days[i], 20)}" is not a date`); return []; }
    if (i && days[i] !== nextDay(days[i - 1])) { errors.push(`The days are not one after the other (${days[i - 1]} is followed by ${days[i]})`); return []; }
  }
  return days;
}

function readBranchPlan(db, plan, choices) {
  const errors = [], R = placeResolver(db, choices), days = readDays(plan, errors), daySet = new Set(days);
  const staffBy = new Map(db.prepare('SELECT id, staff_no, name, status FROM staff').all().map((x) => [x.staff_no.toLowerCase(), x]));
  const places = [], placeAt = new Map();
  const place = (name) => { const h = R.resolve(name); if (!h) return null; const ref = refOf(h).toLowerCase(); if (!placeAt.has(ref)) { placeAt.set(ref, places.length); places.push({ ...h, two_shifts: null, support_rank: null }); } return places[placeAt.get(ref)]; };
  for (const b of Array.isArray(plan.branches) ? plan.branches.slice(0, 300) : []) { if (!isObj(b) || !str(b.name, 80)) continue; const p = place(str(b.name, 80)); if (p && typeof b.two === 'boolean') p.two_shifts = b.two ? 1 : 0; }
  const jobs = [], counts = {}, extra = { free_branches: {}, people: {} };
  if (!isObj(plan.jobs) || !Object.keys(plan.jobs).length) errors.push('The file has no schedule in it');
  for (const [jname, jv] of Object.entries(isObj(plan.jobs) ? plan.jobs : {})) {
    const job = JOB_IN[key(jname)];
    if (!job) { errors.push(`The job "${str(jname, 40)}" is not understood`); continue; }
    if (jobs.some((x) => x.job === job)) { errors.push(`The job "${str(jname, 40)}" appears twice`); continue; }
    const people = [], seen = new Map(), shifts = [];
    const list = isObj(jv) && Array.isArray(jv.people) ? jv.people : [];
    if (list.length > MAX_PEOPLE) { errors.push('Too many people in the file'); continue; }
    for (const p of list) {
      const no = isObj(p) ? str(p.no, 30) : '', st = staffBy.get(no.toLowerCase());
      if (!st) { errors.push(`${no || 'A person without a number'} is not in the staff list`); continue; }
      if (seen.has(no.toLowerCase())) { errors.push(`${st.staff_no} appears twice under ${JOB_SAY[job]}`); continue; }
      const h = p.hours == null || p.hours === '' ? null : Number(p.hours);
      if (h != null && !(Number.isFinite(h) && h > 0 && h <= 24)) { errors.push(`${st.staff_no}: the daily hours are not understood`); continue; }
      seen.set(no.toLowerCase(), st.id); people.push({ staff_id: st.id, staff_no: st.staff_no, hours: h, label: str(p.branch, 200) || null });
      extra.people[`${job}|${st.staff_no}`] = { home: str(p.home, 80) || null, free: p.free === true };
    }
    for (const [no, byDay] of Object.entries(isObj(jv) && isObj(jv.cells) ? jv.cells : {})) {
      const sidOf = seen.get(String(no).toLowerCase());
      if (!sidOf) { errors.push(`${str(no, 30)} has shifts under ${JOB_SAY[job]} but is not in its list of people`); continue; }
      for (const [day, segs] of Object.entries(isObj(byDay) ? byDay : {})) {
        if (!daySet.has(day)) { errors.push(`${str(no, 30)}: ${str(day, 20)} is outside the days of the file`); continue; }
        if (!Array.isArray(segs) || !segs.length || segs.length > MAX_SEGS) { errors.push(`${str(no, 30)} on ${day}: the shifts are not understood`); continue; }
        segs.forEach((g, i) => {
          const kind = Array.isArray(g) ? str(g[0], 4) : '', where = Array.isArray(g) ? str(g[1], 80) : '', time = Array.isArray(g) ? str(g[2], 20) : '', note = Array.isArray(g) ? str(g[3], 300) : '';
          if (!KINDS.includes(kind)) { errors.push(`${str(no, 30)} on ${day}: the shift "${kind}" is not understood`); return; }
          let from = null, to = null;
          if (time) { const m = time.split('-'); if (m.length !== 2 || !TIME_RE.test(m[0]) || !TIME_RE.test(m[1])) { errors.push(`${str(no, 30)} on ${day}: the time "${time}" is not understood`); return; } [from, to] = m; }
          let pl = null;
          if (kind !== 'SB') { if (!where) { errors.push(`${str(no, 30)} on ${day}: the shift has no branch`); return; } pl = place(where); }
          shifts.push({ staff_id: sidOf, day, seq: i + 1, kind, pending: kind !== 'SB' && !pl, branch_id: pl?.branch_id ?? null, workplace: pl?.workplace ?? null, from, to, note: note || null });
          counts[kind] = (counts[kind] || 0) + 1;
        });
      }
    }
    if (isObj(jv) && Array.isArray(jv.needed)) jv.needed.slice(0, 100).forEach((n, i) => { const p = str(n, 80) ? place(str(n, 80)) : null; if (p && job === 'SUPPORT') p.support_rank = i + 1; });
    if (isObj(jv) && Array.isArray(jv.free_branches)) extra.free_branches[job] = jv.free_branches.slice(0, 100).map((x) => str(x, 80)).filter(Boolean);
    jobs.push({ job, people, shifts });
  }
  const changes = [];
  for (const c of Array.isArray(plan.changes) ? plan.changes.slice(0, 2000) : []) {
    if (!isObj(c)) continue;
    const v = Number(c.v), t = str(c.text, 2000);
    if (!Number.isInteger(v) || v < 0 || v > 1e6 || !t) { errors.push('An entry in the change log of the file is not understood'); continue; }
    changes.push({ version: v, when_text: str(c.when, 60) || null, text: t, cells: Number.isInteger(c.cells) && c.cells >= 0 ? c.cells : null });
  }
  let version = plan.version == null ? Math.max(1, ...changes.map((c) => c.version)) : Number(plan.version);
  if (!Number.isInteger(version) || version < 1 || version > 1e6) { errors.push('The version number of the file is not understood'); version = 1; }
  return { kind: 'BRANCH', errors, days, places, jobs, changes, version, counts, extra, unknown: R.unknown(), R, source_updated: str(plan.updated, 80) || null };
}

function readCallCenterPlan(db, plan, picks) {
  const errors = [], days = readDays(plan, errors), daySet = new Set(days), counts = {};
  const staff = db.prepare('SELECT id, staff_no, name, status FROM staff ORDER BY staff_no COLLATE NOCASE').all(), byId = new Map(staff.map((x) => [x.id, x]));
  const names = (Array.isArray(plan.agents) ? plan.agents : []).map((a) => str(a, 120)).filter(Boolean);
  if (!names.length) errors.push('The file has no list of agents');
  if (names.length > MAX_PEOPLE) errors.push('Too many people in the file');
  if (new Set(names).size !== names.length) errors.push('A name appears twice in the list of agents');
  const chosen = isObj(picks) ? picks : {}, agents = [], people = [], shifts = [], used = new Map();
  const norm = (x) => String(x).trim().replace(/\s+/g, ' ');
  for (const name of names.slice(0, MAX_PEOPLE)) {
    // a suggestion only when exactly one person working now has a name starting with this one; the administrator confirms every match
    const cand = staff.filter((x) => x.status === 'ACTIVE' && (norm(x.name) === norm(name) || norm(x.name).startsWith(norm(name) + ' ')));
    const pick = Object.prototype.hasOwnProperty.call(chosen, name) ? Number(chosen[name]) : null, st = pick ? byId.get(pick) : null;
    agents.push({ name, staff_id: st ? st.id : null, suggested: cand.length === 1 ? cand[0].id : null });
    if (!st) continue;
    if (used.has(st.id)) { errors.push(`${st.staff_no} was chosen for two names`); continue; }
    used.set(st.id, name); people.push({ staff_id: st.id, staff_no: st.staff_no, hours: null, label: name });
    for (const [day, v] of Object.entries(isObj(plan.plan) && isObj(plan.plan[name]) ? plan.plan[name] : {})) {
      if (!daySet.has(day)) { errors.push(`${st.staff_no}: ${str(day, 20)} is outside the days of the file`); continue; }
      if (v !== 'D' && v !== 'N') { errors.push(`${st.staff_no} on ${day}: the shift "${str(v, 6)}" is not understood`); continue; }
      shifts.push({ staff_id: st.id, day, seq: 1, kind: v, pending: false, branch_id: null, workplace: null, from: null, to: null, note: null }); counts[v] = (counts[v] || 0) + 1;
    }
  }
  for (const k of Object.keys(isObj(plan.plan) ? plan.plan : {})) if (!names.includes(str(k, 120))) errors.push('The file has shifts for a name that is not in its list of agents');
  if (!used.size) for (const name of names) for (const v of Object.values(isObj(plan.plan) && isObj(plan.plan[name]) ? plan.plan[name] : {})) if (v === 'D' || v === 'N') counts[v] = (counts[v] || 0) + 1;
  return { kind: 'CALLCENTER', errors, days, places: [], jobs: [{ job: 'AGENT', people, shifts }], changes: [], version: 1, counts, extra: {}, unknown: [], agents, staff: staff.filter((x) => x.status === 'ACTIVE').map((x) => ({ id: x.id, staff_no: x.staff_no, name: x.name })), source_updated: null };
}

function importSchedule(db, user, body) {
  schedOnly(user);
  // the file travels as text: it is nested deeper than an ordinary form, and is read here piece by piece
  let plan = body && body.plan;
  if (body && typeof body.plan_text === 'string') { try { plan = JSON.parse(body.plan_text); } catch { throw bad('This file could not be read. It must be a .json schedule file.'); } }
  if (!isObj(plan)) throw bad('Choose a schedule file');
  const kind = isObj(plan.jobs) ? 'BRANCH' : Array.isArray(plan.agents) && isObj(plan.plan) ? 'CALLCENTER' : null;
  if (!kind) throw bad('This file is not a schedule this system understands');
  const file = text(body.file_name, 'File name', 200) || 'file';
  const r = kind === 'BRANCH' ? readBranchPlan(db, plan, body.choices) : readCallCenterPlan(db, plan, body.agents);
  const start = r.days[0] || null, end = r.days[r.days.length - 1] || null;
  const clash = start ? overlapping(db, kind, start, end) : null;
  if (clash) r.errors.push(`A schedule for these days is already loaded ("${clash.name}"). Put it away first if this file should replace it.`);
  const waiting = kind === 'CALLCENTER' ? r.agents.filter((a) => !a.staff_id).length : 0;
  const name = text(body.name, 'Name', 120) || (kind === 'BRANCH' ? 'Cashiers and support services' : 'Call center');
  const summary = { kind, start, end, days: r.days.length, version: r.version, changes: r.changes.length, by_kind: r.counts,
    jobs: r.jobs.map((j) => ({ job: j.job, people: j.people.length, shifts: j.shifts.length })), places: r.places.length, support_places: r.places.filter((p) => p.support_rank != null).length };
  const out = { saved: false, name, summary, errors: [...new Set(r.errors)].slice(0, 200), unknown_places: r.unknown, branches: kind === 'BRANCH' ? r.R.branches : [], agents: r.agents || [], staff: r.staff || [],
    ready: !r.errors.length && !r.unknown.length && !waiting && r.days.length > 0 };
  if (!body.confirm) return out;
  if (!out.ready) throw new AppError(409, 'This file cannot be loaded yet — see what is listed', { errors: out.errors });
  return db.tx(() => {
    const t = now();
    const sid = lastId(db.prepare('INSERT INTO schedules (name, kind, start_date, end_date, version, source_file, source_updated, extra, created_by, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)')
      .run(name, kind, start, end, r.version, file, r.source_updated, JSON.stringify(r.extra), user.id, t, t));
    const insP = db.prepare('INSERT INTO schedule_places (schedule_id, position, branch_id, workplace, two_shifts, support_rank) VALUES (?,?,?,?,?,?)');
    r.places.forEach((p, i) => insP.run(sid, i + 1, p.branch_id, p.workplace, p.two_shifts, p.support_rank));
    const insM = db.prepare('INSERT INTO schedule_people (schedule_id, job, staff_id, position, hours, label) VALUES (?,?,?,?,?,?)');
    const insS = db.prepare('INSERT INTO schedule_shifts (schedule_id, job, staff_id, day, seq, kind, branch_id, workplace, time_from, time_to, note) VALUES (?,?,?,?,?,?,?,?,?,?,?)');
    for (const j of r.jobs) { j.people.forEach((p, i) => insM.run(sid, j.job, p.staff_id, i + 1, p.hours, p.label)); for (const x of j.shifts) insS.run(sid, j.job, x.staff_id, x.day, x.seq, x.kind, x.branch_id, x.workplace, x.from, x.to, x.note); }
    const insC = db.prepare('INSERT INTO schedule_changes (schedule_id, version, from_file, when_text, text, cells) VALUES (?,?,1,?,?,?)');
    for (const c of r.changes) insC.run(sid, c.version, c.when_text, c.text, c.cells);
    if (kind === 'BRANCH') r.R.remember();
    audit(db, user, 'SCHEDULE_LOADED', 'staff_schedule', sid, `Schedule "${name}" loaded from ${file}: ${start} to ${end}, version ${r.version}, ${summary.jobs.reduce((a, j) => a + j.shifts, 0)} shifts`);
    return { ...out, saved: true, id: sid };
  });
}

// ───────────────────────── changing ─────────────────────────
function bump(db, user, s, textLine, cells, details) {
  const v = s.version + 1, t = now();
  db.prepare('UPDATE schedules SET version=?, updated_at=? WHERE id=?').run(v, t, s.id);
  db.prepare('INSERT INTO schedule_changes (schedule_id, version, changed_at, changed_by, text, cells, details) VALUES (?,?,?,?,?,?,?)').run(s.id, v, t, user.id, textLine, cells, details ? JSON.stringify(details) : null);
  return v;
}
const active = (s) => { if (s.status !== 'ACTIVE') throw conflict('This schedule was put away and can no longer be changed'); };
const sayShifts = (l) => (l.length ? l.map((x) => `${KIND_SAY[x.kind]}${x.place_label ? ' at ' + x.place_label : ''}${x.from && x.to ? ` ${x.from}-${x.to}` : ''}`).join(' + ') : 'Day off');

function saveDay(db, user, sid, body) {
  schedOnly(user);
  return db.tx(() => {
    const s = sched(db, sid); active(s);
    const job = String(body.job ?? ''), staffId = id(body.staff_id, 'person'), day = reqDate(body.day, 'day');
    const member = db.prepare('SELECT sp.*, st.staff_no, st.status, st.left_on FROM schedule_people sp JOIN staff st ON st.id=sp.staff_id WHERE sp.schedule_id=? AND sp.job=? AND sp.staff_id=?').get(s.id, job, staffId);
    if (!member) throw bad('This person is not in this schedule');
    if (day < s.start_date || day > s.end_date) throw bad('This day is outside the schedule');
    if (body.shifts != null && !Array.isArray(body.shifts)) throw bad('Invalid shifts');
    const list = body.shifts || [];
    if (list.length > EDIT_SEGS) throw bad(`At most ${EDIT_SEGS} shifts in one day`);
    const next = list.map((x) => {
      if (!isObj(x)) throw bad('Invalid shifts');
      const kind = String(x.kind ?? '');
      if (!KINDS_FOR[job].includes(kind)) throw bad('Choose the shift');
      const pl = job === 'AGENT' || kind === 'SB' ? null : parsePlace(db, x.place);
      const from = x.from == null || x.from === '' ? null : String(x.from), to = x.to == null || x.to === '' ? null : String(x.to);
      if ((from && !TIME_RE.test(from)) || (to && !TIME_RE.test(to))) throw bad('Invalid time (use HH:MM)');
      if (!from !== !to) throw bad('A shift needs both a start and an end time');
      return { kind, branch_id: pl?.branch_id ?? null, workplace: pl?.workplace ?? null, place_label: pl?.label ?? null, from, to, note: text(x.note, 'Note', 300) };
    });
    if (next.length === 2 && next[0].kind === next[1].kind && refOf(next[0]) === refOf(next[1])) throw bad('The two shifts are the same');
    const reason = text(body.reason, 'Reason', 300);
    const cur = db.prepare('SELECT sh.kind, sh.branch_id, sh.workplace, sh.time_from AS "from", sh.time_to AS "to", sh.note, b.branch_name FROM schedule_shifts sh LEFT JOIN branches b ON b.id=sh.branch_id WHERE sh.schedule_id=? AND sh.job=? AND sh.staff_id=? AND sh.day=? ORDER BY sh.seq').all(s.id, job, staffId, day)
      .map((r) => ({ kind: r.kind, branch_id: r.branch_id, workplace: r.workplace, place_label: r.branch_id ? r.branch_name : r.workplace, from: r.from, to: r.to, note: r.note }));
    const flat = (l) => JSON.stringify(l.map((x) => [x.kind, refOf(x), x.from, x.to, x.note ?? null]));
    if (flat(cur) === flat(next)) return { changed: false, version: s.version, warnings: [] };
    db.prepare('DELETE FROM schedule_shifts WHERE schedule_id=? AND job=? AND staff_id=? AND day=?').run(s.id, job, staffId, day);
    const ins = db.prepare('INSERT INTO schedule_shifts (schedule_id, job, staff_id, day, seq, kind, branch_id, workplace, time_from, time_to, note) VALUES (?,?,?,?,?,?,?,?,?,?,?)');
    next.forEach((x, i) => ins.run(s.id, job, staffId, day, i + 1, x.kind, x.branch_id, x.workplace, x.from, x.to, x.note));
    const slim = (l) => l.map((x) => ({ kind: x.kind, place: refOf(x), place_label: x.place_label, from: x.from, to: x.to, note: x.note ?? null }));
    const line = `${member.staff_no} (${JOB_SAY[job]}) on ${day}: ${sayShifts(cur)} → ${sayShifts(next)}`;
    const version = bump(db, user, s, line, 1, { job, staff_id: staffId, staff_no: member.staff_no, day, before: slim(cur), after: slim(next), reason });
    audit(db, user, 'SCHEDULE_CHANGED', 'staff_schedule', s.id, `Schedule "${s.name}" version ${version}: ${line}`, reason ? { reason } : undefined);
    // things worth a second look — the change is saved either way
    const warnings = [];
    if (member.status === 'LEFT' && member.left_on && day > member.left_on && next.length) warnings.push(`${member.staff_no} is marked as left on ${member.left_on}`);
    if (next.some((x) => x.kind !== 'SB') && isAway(leaveIn(db, day, day), staffId, day)) warnings.push(`${member.staff_no} is on approved leave on ${day}`);
    for (const x of next) {
      if (!x.branch_id) continue;
      const pl = db.prepare('SELECT two_shifts FROM schedule_places WHERE schedule_id=? AND branch_id=?').get(s.id, x.branch_id);
      if (x.kind === 'D' && pl && pl.two_shifts === 0) warnings.push(`${x.place_label} has no day shift in this schedule`);
      if (job === 'CASHIER' && ['D', 'N', 'DN'].includes(x.kind)) {
        const same = x.kind === 'DN' ? ['D', 'N', 'DN'] : [x.kind, 'DN'];
        const other = db.prepare(`SELECT st.staff_no FROM schedule_shifts sh JOIN staff st ON st.id=sh.staff_id WHERE sh.schedule_id=? AND sh.job='CASHIER' AND sh.day=? AND sh.branch_id=? AND sh.staff_id<>? AND sh.kind IN (${same.map(() => '?').join(',')})`).get(s.id, day, x.branch_id, staffId, ...same);
        if (other) warnings.push(`${other.staff_no} is already the cashier at ${x.place_label} for that shift`);
      }
    }
    return { changed: true, version, warnings };
  });
}

/** What one person has on one day of a schedule, in the order of the day (nothing = a day off). */
function dayRows(db, s, job, staffId, day) {
  return db.prepare('SELECT sh.kind, sh.branch_id, sh.workplace, sh.time_from AS "from", sh.time_to AS "to", sh.note, b.branch_name FROM schedule_shifts sh LEFT JOIN branches b ON b.id=sh.branch_id WHERE sh.schedule_id=? AND sh.job=? AND sh.staff_id=? AND sh.day=? ORDER BY sh.seq')
    .all(s.id, job, staffId, day).map((r) => ({ kind: r.kind, branch_id: r.branch_id, workplace: r.workplace, place_label: r.branch_id ? r.branch_name : r.workplace, from: r.from, to: r.to, note: r.note }));
}
/** An approved shift swap: two people of one schedule exchange what they have on one day. Each side is written to the
    change log exactly like a change made by hand (so it can be read, and taken back, the same way). */
function exchangeDay(db, user, s, job, aId, bId, day, reason) {
  active(s);
  if (day < s.start_date || day > s.end_date) throw bad('This day is outside the schedule');
  const no = (sid) => db.prepare('SELECT staff_no FROM staff WHERE id=?').get(sid)?.staff_no;
  const a = dayRows(db, s, job, aId, day), b = dayRows(db, s, job, bId, day);
  db.prepare('DELETE FROM schedule_shifts WHERE schedule_id=? AND job=? AND day=? AND staff_id IN (?,?)').run(s.id, job, day, aId, bId);
  const ins = db.prepare('INSERT INTO schedule_shifts (schedule_id, job, staff_id, day, seq, kind, branch_id, workplace, time_from, time_to, note) VALUES (?,?,?,?,?,?,?,?,?,?,?)');
  const put = (sid, rows) => rows.forEach((x, i) => ins.run(s.id, job, sid, day, i + 1, x.kind, x.branch_id, x.workplace, x.from, x.to, x.note));
  put(aId, b); put(bId, a);
  const slim = (l) => l.map((x) => ({ kind: x.kind, place: refOf(x), place_label: x.place_label, from: x.from, to: x.to, note: x.note ?? null }));
  let version = s.version;
  for (const [sid, before, after] of [[aId, a, b], [bId, b, a]]) {
    const line = `${no(sid)} (${JOB_SAY[job]}) on ${day}: ${sayShifts(before)} → ${sayShifts(after)}`;
    version = bump(db, user, { ...s, version }, line, 1, { job, staff_id: sid, staff_no: no(sid), day, before: slim(before), after: slim(after), reason });
    audit(db, user, 'SCHEDULE_CHANGED', 'staff_schedule', s.id, `Schedule "${s.name}" version ${version}: ${line}`, reason ? { reason } : undefined);
  }
  return version;
}

function addPerson(db, user, sid, body) {
  schedOnly(user);
  return db.tx(() => {
    const s = sched(db, sid); active(s);
    const job = String(body.job ?? '');
    if (!JOBS[s.kind].includes(job)) throw bad('Choose the job');
    const st = db.prepare('SELECT id, staff_no, status FROM staff WHERE id=?').get(id(body.staff_id, 'person'));
    if (!st) throw notFound('Person not found');
    if (st.status !== 'ACTIVE') throw conflict('This person is marked as left');
    if (db.prepare('SELECT 1 FROM schedule_people WHERE schedule_id=? AND job=? AND staff_id=?').get(s.id, job, st.id)) throw conflict('This person is already in the schedule');
    const pos = db.prepare('SELECT COALESCE(MAX(position),0)+1 n FROM schedule_people WHERE schedule_id=? AND job=?').get(s.id, job).n;
    db.prepare('INSERT INTO schedule_people (schedule_id, job, staff_id, position) VALUES (?,?,?,?)').run(s.id, job, st.id, pos);
    const line = `${st.staff_no} added to the schedule (${JOB_SAY[job]})`, version = bump(db, user, s, line, 0, null);
    audit(db, user, 'SCHEDULE_CHANGED', 'staff_schedule', s.id, `Schedule "${s.name}" version ${version}: ${line}`);
    return { version };
  });
}
function removePerson(db, user, sid, body) {
  schedOnly(user);
  return db.tx(() => {
    const s = sched(db, sid); active(s);
    const job = String(body.job ?? ''), staffId = id(body.staff_id, 'person');
    const m = db.prepare('SELECT st.staff_no FROM schedule_people sp JOIN staff st ON st.id=sp.staff_id WHERE sp.schedule_id=? AND sp.job=? AND sp.staff_id=?').get(s.id, job, staffId);
    if (!m) throw notFound('This person is not in this schedule');
    if (db.prepare('SELECT 1 FROM schedule_shifts WHERE schedule_id=? AND job=? AND staff_id=?').get(s.id, job, staffId)) throw conflict('This person has shifts in this schedule, so they stay on it');
    if (db.prepare("SELECT 1 FROM schedule_changes WHERE schedule_id=? AND details LIKE ?").get(s.id, `%"job":"${job}","staff_id":${staffId},%`)) throw conflict('This person has a history in this schedule, so they stay on it');
    db.prepare('DELETE FROM schedule_people WHERE schedule_id=? AND job=? AND staff_id=?').run(s.id, job, staffId);
    const line = `${m.staff_no} taken off the schedule (${JOB_SAY[job]}) — had no shifts`, version = bump(db, user, s, line, 0, null);
    audit(db, user, 'SCHEDULE_CHANGED', 'staff_schedule', s.id, `Schedule "${s.name}" version ${version}: ${line}`);
    return { version };
  });
}

// Name, the branches that should have support every night (in order), and whose days off stay off the printed sheet.
function saveSettings(db, user, sid, body) {
  schedOnly(user);
  return db.tx(() => {
    const s = sched(db, sid); active(s);
    const done = [];
    if (body.name !== undefined) { const name = text(body.name, 'Name', 120, true); if (name !== s.name) { db.prepare('UPDATE schedules SET name=?, updated_at=? WHERE id=?').run(name, now(), s.id); done.push('name'); } }
    if (body.support !== undefined) {
      if (s.kind !== 'BRANCH') throw bad('This schedule has no support services');
      if (!Array.isArray(body.support) || body.support.length > 100) throw bad('Invalid list of branches');
      const want = []; for (const r of body.support) { const p = parsePlace(db, r); if (!p.branch_id) throw bad('Choose branches only'); if (!want.includes(p.branch_id)) want.push(p.branch_id); }
      const cur = db.prepare('SELECT branch_id FROM schedule_places WHERE schedule_id=? AND support_rank IS NOT NULL ORDER BY support_rank').all(s.id).map((r) => r.branch_id);
      if (cur.join(',') !== want.join(',')) {
        db.prepare('UPDATE schedule_places SET support_rank=NULL WHERE schedule_id=?').run(s.id);
        want.forEach((b, i) => {
          if (db.prepare('SELECT 1 FROM schedule_places WHERE schedule_id=? AND branch_id=?').get(s.id, b)) db.prepare('UPDATE schedule_places SET support_rank=? WHERE schedule_id=? AND branch_id=?').run(i + 1, s.id, b);
          else db.prepare('INSERT INTO schedule_places (schedule_id, position, branch_id, support_rank) VALUES (?,(SELECT COALESCE(MAX(position),0)+1 FROM schedule_places WHERE schedule_id=?),?,?)').run(s.id, s.id, b, i + 1);
        });
        done.push('branches that need support');
      }
    }
    if (body.hide_off !== undefined) {
      if (!Array.isArray(body.hide_off) || body.hide_off.length > MAX_PEOPLE) throw bad('Invalid list of people');
      const want = new Set(body.hide_off.map((x) => id(x, 'person')));
      const cur = db.prepare('SELECT DISTINCT staff_id FROM schedule_people WHERE schedule_id=? AND hide_off=1').all(s.id).map((r) => r.staff_id);
      if (cur.length !== want.size || cur.some((x) => !want.has(x))) {
        db.prepare('UPDATE schedule_people SET hide_off=0 WHERE schedule_id=?').run(s.id);
        for (const x of want) db.prepare('UPDATE schedule_people SET hide_off=1 WHERE schedule_id=? AND staff_id=?').run(s.id, x);
        done.push('days off left off the printed sheet');
      }
    }
    if (done.length) audit(db, user, 'SCHEDULE_SETTINGS', 'staff_schedule', s.id, `Schedule "${s.name}" settings changed: ${done.join(', ')}`);
    return { changed: done.length > 0 };
  });
}

function setArchived(db, user, sid, body) {
  schedOnly(user);
  return db.tx(() => {
    const s = sched(db, sid), want = body.archived === true || body.archived === 1 ? 'ARCHIVED' : 'ACTIVE';
    if (s.status === want) return { status: want };
    if (want === 'ACTIVE' && !s.draft) { const c = overlapping(db, s.kind, s.start_date, s.end_date, s.id); if (c) throw conflict(`Another schedule for these days is in use ("${c.name}"). Put that one away first.`); }
    db.prepare('UPDATE schedules SET status=?, updated_at=? WHERE id=?').run(want, now(), s.id);
    audit(db, user, want === 'ARCHIVED' ? 'SCHEDULE_PUT_AWAY' : 'SCHEDULE_BROUGHT_BACK', 'staff_schedule', s.id, `Schedule "${s.name}" ${want === 'ARCHIVED' ? 'put away' : 'brought back into use'}`, text(body.reason, 'Reason', 300) ? { reason: text(body.reason, 'Reason', 300) } : undefined);
    return { status: want };
  });
}

// A draft made by the schedule builder is taken into use once it has been checked.
function startUsing(db, user, sid) {
  schedOnly(user);
  return db.tx(() => {
    const s = sched(db, sid); active(s);
    if (!s.draft) throw conflict('This schedule is already in use');
    const c = overlapping(db, s.kind, s.start_date, s.end_date, s.id);
    if (c) throw conflict(`Another schedule for these days is in use ("${c.name}"). Put that one away first.`);
    db.prepare('UPDATE schedules SET draft=0, updated_at=? WHERE id=?').run(now(), s.id);
    const version = bump(db, user, s, 'Taken into use (it was a draft)', 0, null);
    audit(db, user, 'SCHEDULE_STARTED', 'staff_schedule', s.id, `Draft schedule "${s.name}" taken into use (version ${version})`);
    return { version };
  });
}

module.exports = { startUsing, listSchedules, getSchedule, listChanges, importSchedule, saveDay, addPerson, removePerson, saveSettings, setArchived, internal: { exportCells, lookAt, load, leaveIn, isAway, dayRows, exchangeDay, KIND_SAY, JOB_SAY } };
