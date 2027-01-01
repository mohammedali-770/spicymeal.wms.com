'use strict';
// Staffing facts and rules (stage 2 of the staff module): what a schedule needs to know about each
// person (jobs, shifts, day off, where they can go), about each workplace (one or two shifts, shift
// times, how many people it needs, how busy each day is) and the rules that apply to everyone.
// HR and the administrator only. Whatever is not known stays empty; nothing here is worked out or guessed.
const S = require('./services');
const { AppError, audit, id, bad, notFound, conflict, now, today } = S;
const { admOnly, schedOnly, text, lastId, placeResolver, key, NO_RE } = require('./staff').internal;

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const ROLES = ['CASHIER', 'SUPPORT', 'KITCHEN', 'DRIVER', 'AGENT', 'SUPERVISOR', 'OFFICE'];
const SHIFTS = ['DAY', 'EVENING', 'FULL'];
const SCHED = ['SCHEDULED', 'OFFICE', 'LEAVE'], RELIEF = ['NO', 'YES', 'ONLY'];
const NEED_ROLES = ['cashier', 'support', 'kitchen', 'driver', 'agent'], NEED_SHIFTS = ['day', 'eve'];
const SAY = { SCHEDULED: 'On the schedule', OFFICE: 'Not on branch schedules', LEAVE: 'On leave', CASHIER: 'Cashier', SUPPORT: 'Support services', KITCHEN: 'Kitchen', DRIVER: 'Delivery driver', AGENT: 'Call center agent',
  SUPERVISOR: 'Supervisor', OFFICE_ROLE: 'Office', DAY: 'Day', EVENING: 'Evening', FULL: 'Full day', ROTATING: 'Rotating', NO: 'No', YES: 'Yes', ONLY: 'Relief only', TWO: 'Day and evening', NEED_SS: 'Yes, and the branch then needs support', SAME: 'Only at the same branch',
  STRICT: 'Yes, and never the same weekday twice or two in a row' };
const say = (v, role) => (v == null || v === '' ? null : Array.isArray(v) ? (v.length ? v.map((x) => say(x, role)).join(', ') : null) : (role && v === 'OFFICE' ? SAY.OFFICE_ROLE : SAY[v]) ?? String(v));

const subset = (v, list, field, max = list.length) => {
  if (v == null || v === '') return [];
  if (!Array.isArray(v) || v.length > 60) throw bad(`Invalid ${field}`);
  for (const x of v) if (!list.includes(x)) throw bad(`Invalid ${field}`);
  return list.filter((x) => v.includes(x)).slice(0, max);
};
const pick = (v, list, field) => { if (v == null || v === '') return null; if (!list.includes(v)) throw bad(`Invalid ${field}`); return v; };
const whole = (v, field, min, max) => { if (v == null || v === '') return null; const n = Number(v); if (!Number.isInteger(n) || n < min || n > max) throw bad(`${field} must be a whole number from ${min} to ${max}`); return n; };
const hhmm = (v, field) => { if (v == null || v === '') return null; if (typeof v !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(v)) throw bad(`Invalid time for ${field} (use HH:MM)`); return v; };
const hoursOf = (v) => { if (v == null || v === '') return null; const n = Number(v); if (!Number.isFinite(n) || n < 1 || n > 24 || Math.round(n * 2) !== n * 2) throw bad('Daily hours must be between 1 and 24 (halves allowed)'); return n; };
const J = (s, d) => { try { const v = JSON.parse(s); return v ?? d; } catch { return d; } };

// ───────────────────────── places (a branch, or another workplace such as the call center) ─────────────────────────
const refOf = (p) => (p.branch_id ? `b${p.branch_id}` : `w:${p.workplace}`);
function parseRef(db, v) {
  const s = String(v ?? '');
  if (/^b\d{1,9}$/.test(s)) { const b = db.prepare('SELECT id, branch_name FROM branches WHERE id=?').get(Number(s.slice(1))); if (!b) throw bad('Invalid branch'); return { branch_id: b.id, workplace: null, label: b.branch_name }; }
  if (s.startsWith('w:')) { const w = text(s.slice(2), 'Workplace', 80, true); return { branch_id: null, workplace: w, label: w }; }
  throw bad('Invalid workplace');
}
const refList = (db, v, field, max) => {
  if (v == null || v === '') return [];
  if (!Array.isArray(v) || v.length > max) throw bad(`${field}: at most ${max}`);
  const seen = new Set(), out = [];
  for (const x of v) { const r = parseRef(db, x), k = refOf(r).toLowerCase(); if (!seen.has(k)) { seen.add(k); out.push(r); } }
  return out;
};
const placesOf = (db, sid, kind) => db.prepare(`SELECT sp.branch_id, sp.workplace, b.branch_name FROM staff_places sp LEFT JOIN branches b ON b.id=sp.branch_id WHERE sp.staff_id=? AND sp.kind=? ORDER BY sp.position`).all(sid, kind)
  .map((r) => ({ branch_id: r.branch_id, workplace: r.workplace, label: r.branch_id ? r.branch_name : r.workplace, ref: refOf(r) }));

// a branch and shift a person never works, such as one branch's day shift: stored as "b12|D" or "b12|N"
const NEVER_SHIFT = { D: 'day', N: 'evening' };
function neverOf(db, raw) {
  return J(raw, []).map((x) => { const [ref, shift] = String(x).split('|'); const b = /^b\d{1,9}$/.test(ref) ? db.prepare('SELECT id, branch_name FROM branches WHERE id=?').get(Number(ref.slice(1))) : null;
    return b && NEVER_SHIFT[shift] ? { ref, branch_id: b.id, label: b.branch_name, shift } : null; }).filter(Boolean);
}
function neverList(db, v) {
  if (v == null || v === '') return [];
  if (!Array.isArray(v) || v.length > 60) throw bad('Branch shifts they never work: at most 60');
  const out = [];
  for (const x of v) {
    const [ref, shift] = String(x ?? '').split('|');
    if (!NEVER_SHIFT[shift]) throw bad('Invalid shift');
    const p = parseRef(db, ref); if (!p.branch_id) throw bad('Only a branch can be chosen here');
    if (!out.some((o) => o.ref === `b${p.branch_id}` && o.shift === shift)) out.push({ ref: `b${p.branch_id}`, branch_id: p.branch_id, label: p.label, shift });
  }
  return out;
}

// ───────────────────────── facts about one person ─────────────────────────
const EMPTY = { scheduling: null, status_note: null, roles: [], shifts: [], daily_hours: null, day_off: null, cannot_days: [], relief: null, cover_rank: null, never: [], note: null, checked: 0 };
function factsOf(db, sid) {
  const r = db.prepare('SELECT f.*, u.name AS checked_by_name FROM staff_facts f LEFT JOIN users u ON u.id=f.checked_by WHERE f.staff_id=?').get(sid);
  const f = r ? { scheduling: r.scheduling, status_note: r.status_note, roles: J(r.roles, []), shifts: J(r.shifts, []), daily_hours: r.daily_hours, day_off: r.day_off, cannot_days: J(r.cannot_days, []), relief: r.relief, cover_rank: r.cover_rank ?? null, never: neverOf(db, r.never_shifts), note: r.note,
    checked: r.checked, checked_at: r.checked_at, checked_by_name: r.checked_by_name, updated_at: r.updated_at } : { ...EMPTY };
  return { ...f, recorded: !!r, pref: placesOf(db, sid, 'PREF'), cover: placesOf(db, sid, 'COVER') };
}
const FACT_FIELDS = [['scheduling', 'Scheduling'], ['status_note', 'Status note'], ['roles', 'Jobs they can do'], ['shifts', 'Shifts allowed'], ['daily_hours', 'Daily hours'], ['day_off', 'Day off'], ['cannot_days', 'Days they cannot work'],
  ['relief', 'Covers others'], ['cover_rank', 'Cover order'], ['never', 'Branch shifts they never work'], ['pref', 'Preferred branches'], ['cover', 'Branches they can cover'], ['note', 'Scheduling note'], ['checked', 'Confirmed']];
const shownFact = (f, v) => (f === 'pref' || f === 'cover' ? (v.length ? v.map((p) => p.label).join(', ') : null) : f === 'never' ? (v.length ? v.map((p) => `${p.label} ${NEVER_SHIFT[p.shift]}`).join(', ') : null) : f === 'cover_rank' ? (v == null ? null : String(v)) : f === 'checked' ? (v ? 'Yes' : 'No') : say(v, f === 'roles'));
const sameFact = (f, a, b) => (f === 'never' ? a.map((p) => `${p.ref}|${p.shift}`).sort().join(',') === b.map((p) => `${p.ref}|${p.shift}`).sort().join(',') : f === 'pref' || f === 'cover' ? a.map(refOf).join('|').toLowerCase() === b.map(refOf).join('|').toLowerCase() : f === 'checked' ? !!a === !!b : JSON.stringify(a ?? null) === JSON.stringify(b ?? null));
const factDiff = (cur, next) => FACT_FIELDS.filter(([f]) => !sameFact(f, cur[f], next[f])).map(([f, label]) => ({ field: label, from: shownFact(f, cur[f]), to: shownFact(f, next[f]) }));
function cleanFacts(db, b) {
  return {
    scheduling: pick(b.scheduling, SCHED, 'scheduling'), status_note: text(b.status_note, 'Status note', 300), roles: subset(b.roles, ROLES, 'jobs'), shifts: subset(b.shifts, SHIFTS, 'shifts'),
    daily_hours: hoursOf(b.daily_hours), day_off: pick(b.day_off, ['ROTATING', ...DAYS], 'day off'), cannot_days: subset(b.cannot_days, DAYS, 'days'), relief: pick(b.relief, RELIEF, 'relief'), cover_rank: whole(b.cover_rank, 'Cover order', 1, 99), never: neverList(db, b.never),
    note: text(b.note, 'Note', 1000), checked: b.checked === true || b.checked === 1 || b.checked === '1' ? 1 : 0, pref: refList(db, b.pref, 'Preferred branches', 5), cover: refList(db, b.cover, 'Branches they can cover', 60),
  };
}
function writeFacts(db, user, sid, cur, n, t) {
  const stamp = n.checked ? (cur.checked ? null : [t, user.id]) : [null, null];
  db.prepare(`INSERT INTO staff_facts (staff_id, scheduling, status_note, roles, shifts, daily_hours, day_off, cannot_days, relief, cover_rank, never_shifts, note, checked, checked_at, checked_by, updated_at, updated_by) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
    ON CONFLICT(staff_id) DO UPDATE SET scheduling=excluded.scheduling, status_note=excluded.status_note, roles=excluded.roles, shifts=excluded.shifts, daily_hours=excluded.daily_hours, day_off=excluded.day_off, cannot_days=excluded.cannot_days,
      relief=excluded.relief, cover_rank=excluded.cover_rank, never_shifts=excluded.never_shifts, note=excluded.note, checked=excluded.checked, ${stamp ? 'checked_at=excluded.checked_at, checked_by=excluded.checked_by,' : ''} updated_at=excluded.updated_at, updated_by=excluded.updated_by`)
    .run(sid, n.scheduling, n.status_note, JSON.stringify(n.roles), JSON.stringify(n.shifts), n.daily_hours, n.day_off, JSON.stringify(n.cannot_days), n.relief, n.cover_rank ?? null, JSON.stringify((n.never || []).map((p) => `${p.ref}|${p.shift}`)), n.note, n.checked, stamp ? stamp[0] : null, stamp ? stamp[1] : null, t, user.id);
  db.prepare('DELETE FROM staff_places WHERE staff_id=?').run(sid);
  const ins = db.prepare('INSERT INTO staff_places (staff_id, kind, position, branch_id, workplace) VALUES (?,?,?,?,?)');
  n.pref.forEach((p, i) => ins.run(sid, 'PREF', i + 1, p.branch_id, p.workplace)); n.cover.forEach((p, i) => ins.run(sid, 'COVER', i + 1, p.branch_id, p.workplace));
}
function getFacts(db, user, sid) {
  schedOnly(user);
  const st = db.prepare('SELECT id, staff_no, name, status FROM staff WHERE id=?').get(id(sid, 'person'));
  if (!st) throw notFound('Person not found');
  return { staff: st, facts: factsOf(db, st.id), options: placeOptions(db) };
}
function saveFacts(db, user, sid, body) {
  schedOnly(user);
  return db.tx(() => {
    const st = db.prepare('SELECT id, staff_no FROM staff WHERE id=?').get(id(sid, 'person'));
    if (!st) throw notFound('Person not found');
    const cur = factsOf(db, st.id), next = cleanFacts(db, body), changes = factDiff(cur, next);
    if (!changes.length && cur.recorded) return { id: st.id, changed: false };
    writeFacts(db, user, st.id, cur, next, now());
    if (changes.length) audit(db, user, 'STAFF_FACTS_CHANGED', 'staff', st.id, `Staff ${st.staff_no} scheduling facts changed: ${changes.map((c) => c.field).join(', ')}`, { changes });
    return { id: st.id, changed: changes.length > 0 };
  });
}
function placeOptions(db) {
  const br = db.prepare('SELECT id, branch_name, active FROM branches ORDER BY branch_name').all().map((b) => ({ ref: `b${b.id}`, label: b.branch_name, branch: true, active: !!b.active }));
  const wp = db.prepare(`SELECT workplace AS w FROM staff WHERE workplace IS NOT NULL UNION SELECT workplace FROM place_facts WHERE workplace IS NOT NULL UNION SELECT workplace FROM staff_places WHERE workplace IS NOT NULL`).all()
    .map((r) => r.w).filter((w, i, a) => a.findIndex((x) => x.toLowerCase() === w.toLowerCase()) === i).sort().map((w) => ({ ref: `w:${w}`, label: w, branch: false, active: true }));
  return { places: [...br, ...wp], days: DAYS, roles: ROLES, shifts: SHIFTS };
}

// ───────────────────────── facts about a workplace ─────────────────────────
const PLACE_EMPTY = { shift_pattern: null, day_start: null, day_end: null, eve_start: null, eve_end: null, hours: {}, needs: {}, busy: {}, ss_rank: null, note: null };
function placeRow(db, p) {
  const r = p.branch_id ? db.prepare('SELECT * FROM place_facts WHERE branch_id=?').get(p.branch_id) : db.prepare('SELECT * FROM place_facts WHERE workplace=?').get(p.workplace);
  return r ? { shift_pattern: r.shift_pattern, day_start: r.day_start, day_end: r.day_end, eve_start: r.eve_start, eve_end: r.eve_end, hours: J(r.hours, {}), needs: J(r.needs, {}), busy: J(r.busy, {}), ss_rank: r.ss_rank, note: r.note, recorded: true, updated_at: r.updated_at } : { ...PLACE_EMPTY, recorded: false };
}
function cleanPlace(b) {
  const hours = {}, needs = {}, busy = {};
  const h = b.hours && typeof b.hours === 'object' ? b.hours : {}, n = b.needs && typeof b.needs === 'object' ? b.needs : {}, z = b.busy && typeof b.busy === 'object' ? b.busy : {};
  for (const d of DAYS) {
    const x = h[d] && typeof h[d] === 'object' ? h[d] : {};
    const o = { open: hhmm(x.open, 'opening hours'), close: hhmm(x.close, 'opening hours'), closed: x.closed === true };
    if (o.closed) hours[d] = { closed: true }; else if (o.open || o.close) { if (!o.open || !o.close) throw bad('Opening hours need both an opening and a closing time'); hours[d] = { open: o.open, close: o.close }; }
    const r = whole(z[d], 'Busy rank', 1, 7); if (r) busy[d] = r;
  }
  for (const r of NEED_ROLES) for (const s of NEED_SHIFTS) { const v = whole(n[`${r}_${s}`], 'People needed', 0, 40); if (v != null) needs[`${r}_${s}`] = v; }
  const o = { shift_pattern: pick(b.shift_pattern, ['TWO', 'EVENING'], 'shifts'), day_start: hhmm(b.day_start, 'day shift'), day_end: hhmm(b.day_end, 'day shift'), eve_start: hhmm(b.eve_start, 'evening shift'), eve_end: hhmm(b.eve_end, 'evening shift'),
    hours, needs, busy, ss_rank: whole(b.ss_rank, 'Support priority', 1, 99), note: text(b.note, 'Note', 1000) };
  if (!o.day_start !== !o.day_end || !o.eve_start !== !o.eve_end) throw bad('A shift needs both a start and an end time');
  return o;
}
const PLACE_FIELDS = [['shift_pattern', 'Shifts'], ['day_start', 'Day shift from'], ['day_end', 'Day shift to'], ['eve_start', 'Evening shift from'], ['eve_end', 'Evening shift to'], ['hours', 'Opening hours'], ['needs', 'People needed'], ['busy', 'Busy days'], ['ss_rank', 'Support priority'], ['note', 'Note']];
const canon = (v) => (v && typeof v === 'object' ? JSON.stringify(Object.keys(v).sort().map((k) => [k, v[k]])) : JSON.stringify(v ?? null));
const shownPlace = (f, v) => (f === 'hours' ? (Object.keys(v).length ? DAYS.filter((d) => v[d]).map((d) => `${d} ${v[d].closed ? 'closed' : `${v[d].open}-${v[d].close}`}`).join(', ') : null)
  : f === 'needs' || f === 'busy' ? (Object.keys(v).length ? Object.keys(v).sort().map((k) => `${k} ${v[k]}`).join(', ') : null) : say(v));
const placeDiff = (cur, next) => PLACE_FIELDS.filter(([f]) => canon(cur[f]) !== canon(next[f])).map(([f, label]) => ({ field: label, from: shownPlace(f, cur[f]), to: shownPlace(f, next[f]) }));
function writePlace(db, user, p, n, t) {
  const args = [n.shift_pattern, n.day_start, n.day_end, n.eve_start, n.eve_end, JSON.stringify(n.hours), JSON.stringify(n.needs), JSON.stringify(n.busy), n.ss_rank, n.note, t, user.id];
  const have = p.branch_id ? db.prepare('SELECT id FROM place_facts WHERE branch_id=?').get(p.branch_id) : db.prepare('SELECT id FROM place_facts WHERE workplace=?').get(p.workplace);
  if (have) db.prepare('UPDATE place_facts SET shift_pattern=?, day_start=?, day_end=?, eve_start=?, eve_end=?, hours=?, needs=?, busy=?, ss_rank=?, note=?, updated_at=?, updated_by=? WHERE id=?').run(...args, have.id);
  else db.prepare('INSERT INTO place_facts (shift_pattern, day_start, day_end, eve_start, eve_end, hours, needs, busy, ss_rank, note, updated_at, updated_by, branch_id, workplace) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)').run(...args, p.branch_id, p.workplace);
}
function listPlaces(db, user) {
  schedOnly(user);
  const count = new Map(db.prepare("SELECT branch_id, MIN(workplace) AS workplace, COUNT(*) n FROM staff WHERE status='ACTIVE' GROUP BY branch_id, lower(workplace)").all().map((r) => [(r.branch_id ? `b${r.branch_id}` : `w:${r.workplace}`).toLowerCase(), r.n]));
  const rules = rulesOf(db);
  // a shift without times (neither here nor in the rules) is never judged absent in attendance or payroll: say so
  const noTimes = (f) => !!f.shift_pattern && ((f.shift_pattern === 'TWO' && !(f.day_start || rules.day_start)) || !(f.eve_start || rules.eve_start));
  const rows = placeOptions(db).places.map((o) => { const p = parseRef(db, o.ref), f = placeRow(db, p); return { ref: o.ref, label: o.label, branch: o.branch, active: o.active, staff: count.get(o.ref.toLowerCase()) || 0, ...f, no_times: noTimes(f) }; })
    .filter((r) => r.active || r.recorded || r.staff);
  return { places: rows, rules };
}
function getPlace(db, user, ref) { schedOnly(user); const p = parseRef(db, ref); return { ref: refOf(p), label: p.label, branch: !!p.branch_id, ...placeRow(db, p), days: DAYS, need_roles: NEED_ROLES }; }
function savePlace(db, user, ref, body) {
  schedOnly(user);
  return db.tx(() => {
    const p = parseRef(db, ref), cur = placeRow(db, p), next = cleanPlace(body), changes = placeDiff(cur, next);
    if (!changes.length) return { changed: false };
    writePlace(db, user, p, next, now());
    audit(db, user, 'STAFF_PLACE_CHANGED', 'staff_place', p.branch_id ?? null, `Workplace facts changed for ${p.label}: ${changes.map((c) => c.field).join(', ')}`, { changes });
    return { changed: true };
  });
}

// ───────────────────────── rules for everyone ─────────────────────────
const RULE_TEXT = ['cover_order', 'ramadan', 'other'], RULE_TIMES = ['day_start', 'day_end', 'eve_start', 'eve_end', 'full_start', 'full_end'];
const RULE_FIELDS = [['off_per_week', 'Days off per week'], ['no_off_days', 'No days off on'], ['min_rest_hours', 'Minimum rest between shifts'], ['max_days_in_row', 'Most days in a row'], ['day_before_off', 'Day shift the day before a day off'],
  ['fair_day', 'Share the day shift fairly'], ['double', 'Two shifts in one day'], ['kw_cashier', 'Kitchen workers as cashier'], ['day_start', 'Day shift from'], ['day_end', 'Day shift to'], ['eve_start', 'Evening shift from'], ['eve_end', 'Evening shift to'],
  ['full_start', 'Full day from'], ['full_end', 'Full day to'], ['cover_order', 'Who covers a day off'], ['ramadan', 'Ramadan and holidays'], ['other', 'Other rules']];
const RULES_EMPTY = Object.fromEntries(RULE_FIELDS.map(([f]) => [f, f === 'no_off_days' ? [] : null]));
function rulesOf(db) { return { ...RULES_EMPTY, ...J(db.prepare("SELECT value FROM app_meta WHERE key='staff.rules'").get()?.value, {}) }; }
function cleanRules(b) {
  const o = { off_per_week: whole(b.off_per_week, 'Days off per week', 0, 7), no_off_days: subset(b.no_off_days, DAYS, 'days'), min_rest_hours: whole(b.min_rest_hours, 'Minimum rest', 0, 24), max_days_in_row: whole(b.max_days_in_row, 'Most days in a row', 1, 31),
    day_before_off: pick(b.day_before_off, ['NO', 'YES'], 'rule'), fair_day: pick(b.fair_day, ['NO', 'YES', 'STRICT'], 'rule'), double: pick(b.double, ['NO', 'SAME', 'YES'], 'rule'), kw_cashier: pick(b.kw_cashier, ['NO', 'NEED_SS', 'YES'], 'rule') };
  for (const f of RULE_TIMES) o[f] = hhmm(b[f], 'shift times');
  for (const f of RULE_TEXT) { const v = b[f]; if (v != null && typeof v !== 'string') throw bad('Invalid text'); const s = String(v ?? '').trim(); if (s.length > 3000) throw bad('The text is too long (at most 3000 characters)'); o[f] = s || null; }
  return o;
}
const ruleDiff = (cur, next) => RULE_FIELDS.filter(([f]) => JSON.stringify(cur[f] ?? null) !== JSON.stringify(next[f] ?? null)).map(([f, label]) => ({ field: label, from: RULE_TEXT.includes(f) ? cur[f] : say(cur[f]), to: RULE_TEXT.includes(f) ? next[f] : say(next[f]) }));
const writeRules = (db, r) => db.prepare("INSERT INTO app_meta (key, value) VALUES ('staff.rules', ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").run(JSON.stringify(r));
function getRules(db, user) { schedOnly(user); return { rules: rulesOf(db), days: DAYS, items: listItems(db) }; }
function saveRules(db, user, body) {
  schedOnly(user);
  return db.tx(() => {
    const cur = rulesOf(db), next = cleanRules(body), changes = ruleDiff(cur, next);
    if (!changes.length) return { changed: false };
    writeRules(db, next);
    audit(db, user, 'STAFF_RULES_CHANGED', 'staff_rules', null, `Scheduling rules changed: ${changes.map((c) => c.field).join(', ')}`, { changes });
    return { changed: true };
  });
}

// ───────────────────────── questions waiting for the owner ─────────────────────────
const listItems = (db) => db.prepare(`SELECT i.*, u.name AS created_by_name, c.name AS closed_by_name FROM staff_open_items i LEFT JOIN users u ON u.id=i.created_by LEFT JOIN users c ON c.id=i.closed_by ORDER BY (i.status='DONE'), i.id`).all();
const itemText = (v) => { if (typeof v !== 'string') throw bad('Invalid text'); const s = v.trim(); if (!s) throw bad('Write the question'); if (s.length > 1000) throw bad('The text is too long (at most 1000 characters)'); return s; };
function addItem(db, user, body) { schedOnly(user); return db.tx(() => { const iid = lastId(db.prepare('INSERT INTO staff_open_items (text, created_by, created_at) VALUES (?,?,?)').run(itemText(body.text), user.id, now())); audit(db, user, 'STAFF_QUESTION_ADDED', 'staff_item', iid, 'Open staffing question added'); return { id: iid }; }); }
function closeItem(db, user, iid, body) {
  schedOnly(user);
  return db.tx(() => {
    const it = db.prepare('SELECT * FROM staff_open_items WHERE id=?').get(id(iid, 'question'));
    if (!it) throw notFound('Question not found');
    if (body.reopen === true) { if (it.status !== 'DONE') throw conflict('This question is still open'); db.prepare("UPDATE staff_open_items SET status='OPEN', closed_by=NULL, closed_at=NULL WHERE id=?").run(it.id); audit(db, user, 'STAFF_QUESTION_REOPENED', 'staff_item', it.id, 'Staffing question reopened', { answer_was: it.answer }); return { id: it.id }; }
    if (it.status === 'DONE') throw conflict('This question is already answered');
    const ans = text(body.answer, 'Decision', 1000, true);
    db.prepare("UPDATE staff_open_items SET status='DONE', answer=?, closed_by=?, closed_at=? WHERE id=?").run(ans, user.id, now(), it.id);
    audit(db, user, 'STAFF_QUESTION_ANSWERED', 'staff_item', it.id, 'Staffing question answered');
    return { id: it.id };
  });
}

// ───────────────────────── facts check: things that do not fit together ─────────────────────────
// These are pointers for the owner, never corrections: the system changes nothing by itself.
function factsCheck(db, user) {
  schedOnly(user);
  const rules = rulesOf(db), items = [];
  const staff = db.prepare("SELECT s.id, s.staff_no, s.name, s.job_title, s.branch_id, s.workplace, b.branch_name FROM staff s LEFT JOIN branches b ON b.id=s.branch_id WHERE s.status='ACTIVE' ORDER BY s.staff_no COLLATE NOCASE").all();
  const pattern = new Map(db.prepare('SELECT branch_id, shift_pattern FROM place_facts WHERE branch_id IS NOT NULL').all().map((r) => [r.branch_id, r.shift_pattern]));
  let recorded = 0, confirmed = 0, scheduled = 0;
  for (const s of staff) {
    const f = factsOf(db, s.id), who = { staff_id: s.id, staff_no: s.staff_no, name: s.name, place: s.branch_id ? s.branch_name : s.workplace };
    if (f.recorded) recorded += 1; if (f.checked) confirmed += 1;
    if (f.scheduling !== 'SCHEDULED') continue;
    scheduled += 1;
    const missing = [!f.roles.length && 'Jobs they can do', !f.shifts.length && 'Shifts allowed', !f.day_off && 'Day off', !who.place && 'Workplace', f.daily_hours == null && 'Daily hours'].filter(Boolean);
    if (missing.length) items.push({ ...who, kind: 'MISSING', missing });
    if (f.day_off && f.day_off !== 'ROTATING' && rules.no_off_days.includes(f.day_off)) items.push({ ...who, kind: 'OFF_ON_BLOCKED_DAY', day: f.day_off });
    if (f.day_off && f.cannot_days.includes(f.day_off)) items.push({ ...who, kind: 'OFF_ALSO_CANNOT', day: f.day_off });
    if (s.branch_id && pattern.get(s.branch_id) === 'EVENING' && (f.shifts.includes('DAY') || f.shifts.includes('FULL')) && !f.pref.length && !f.cover.length && f.relief !== 'ONLY') items.push({ ...who, kind: 'DAY_AT_EVENING_BRANCH', shifts: f.shifts });
    if (f.roles.includes('SUPPORT') && !f.pref.length && !f.cover.length) items.push({ ...who, kind: 'SUPPORT_NO_BRANCHES' });
    if (f.relief === 'ONLY' && !f.pref.length && !f.cover.length) items.push({ ...who, kind: 'RELIEF_NO_BRANCHES' });
  }
  const places = [];
  const br = db.prepare('SELECT b.id, b.branch_name, f.shift_pattern, f.ss_rank, f.hours, f.needs FROM branches b LEFT JOIN place_facts f ON f.branch_id=b.id WHERE b.active=1 ORDER BY b.branch_name').all();
  for (const b of br) {
    const miss = [!b.shift_pattern && 'Shifts', !Object.keys(J(b.hours, {})).length && 'Opening hours', !Object.keys(J(b.needs, {})).length && 'People needed'].filter(Boolean);
    if (miss.length) places.push({ ref: `b${b.id}`, label: b.branch_name, kind: 'PLACE_MISSING', missing: miss });
  }
  const ranks = new Map(); for (const b of br) if (b.ss_rank) ranks.set(b.ss_rank, [...(ranks.get(b.ss_rank) || []), b.branch_name]);
  for (const [rank, names] of ranks) if (names.length > 1) places.push({ kind: 'SAME_RANK', rank, names });
  return { summary: { active: staff.length, recorded, confirmed, scheduled, not_recorded: staff.length - recorded, open_questions: db.prepare("SELECT COUNT(*) n FROM staff_open_items WHERE status='OPEN'").get().n }, items, places };
}

// ───────────────────────── import from the staffing facts sheet ─────────────────────────
// Reads the facts collected elsewhere. Only what a file actually contains is applied; a field the
// file does not mention is left as it is. Shown first, saved only on confirmation.
const ROLE_IN = { cashier: 'CASHIER', supportservices: 'SUPPORT', kitchen: 'KITCHEN', deliverydriver: 'DRIVER', callcenteragent: 'AGENT', supervisor: 'SUPERVISOR', office: 'OFFICE' };
const SHIFT_IN = { day: 'DAY', evening: 'EVENING', full: 'FULL' }, SCHED_IN = { active: 'SCHEDULED', office: 'OFFICE', leave: 'LEAVE' }, RELIEF_IN = { no: 'NO', yes: 'YES', only: 'ONLY' };
const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const str = (v, max = 200) => (typeof v === 'string' || typeof v === 'number' ? String(v).trim().slice(0, max) : '');
function importFacts(db, user, body) {
  admOnly(user);
  const arr = (v, max, what) => { if (v == null) return []; if (!Array.isArray(v)) throw bad(`Invalid ${what}`); if (v.length > max) throw bad(`Too many ${what} (at most ${max})`); return v.filter((x) => x && typeof x === 'object' && !Array.isArray(x)); };
  const people = arr(body.people, 3000, 'people'), extras = arr(body.extras, 200, 'people'), places = arr(body.places, 300, 'workplaces'), patterns = arr(body.patterns, 300, 'workplaces');
  const newItems = (Array.isArray(body.open_items) ? body.open_items : []).slice(0, 100).filter((x) => typeof x === 'string' && x.trim()).map((x) => x.trim().slice(0, 1000));
  const rulesIn = body.rules && typeof body.rules === 'object' && !Array.isArray(body.rules) ? body.rules : null;
  if (!people.length && !extras.length && !places.length && !patterns.length && !rulesIn && !newItems.length) throw bad('There is nothing to import in these files');
  const R = placeResolver(db, body.choices);
  const out = { people: [], extras: [], places: [], rules: [], items: [] };
  const staffBy = new Map(db.prepare('SELECT * FROM staff').all().map((s) => [s.staff_no.toLowerCase(), s]));

  // people named in the sheet who are not in the staff list yet
  const adding = new Map();
  for (const e of extras) {
    const no = str(e.no ?? e.staff_no, 30), name = str(e.n ?? e.name, 120), row = { staff_no: no, name, errors: [], outcome: 'REJECTED' };
    out.extras.push(row);
    if (!no || !NO_RE.test(no)) { row.errors.push('The staff number may only have letters, numbers and - . / (at most 20 characters)'); continue; }
    if (!name) { row.errors.push('Name is required'); continue; }
    if (staffBy.has(no.toLowerCase()) || adding.has(no.toLowerCase())) { row.outcome = 'UNCHANGED'; continue; }
    const loc = str(e.l ?? e.location, 80), hit = loc ? R.resolve(loc) : { branch_id: null, workplace: null };
    row.next = { job_title: str(e.j ?? e.job_title, 80) || null, note: str(e.note, 500) || null, ...(hit || {}) }; row.pending = !hit; row.place = hit ? (hit.branch_id ? R.byId.get(hit.branch_id).branch_name : hit.workplace) : loc; row.outcome = 'CREATED';
    adding.set(no.toLowerCase(), row);
  }
  const placeOf = (name) => { const h = R.resolve(name); return h ? { ...h, label: h.branch_id ? R.byId.get(h.branch_id).branch_name : h.workplace } : null; };
  const seen = new Set();
  for (const p of people) {
    const no = str(p.staff_no, 30), d = p.data && typeof p.data === 'object' ? p.data : {}, row = { staff_no: no, name: null, errors: [], notes: [], changes: [], outcome: 'REJECTED' };
    out.people.push(row);
    const st = staffBy.get(no.toLowerCase()), isNew = adding.get(no.toLowerCase());
    if (!st && !isNew) { row.errors.push('This number is not in the staff list'); continue; }
    if (seen.has(no.toLowerCase())) { row.errors.push('This staff number appears more than once in the files'); continue; }
    seen.add(no.toLowerCase()); row.name = st ? st.name : isNew.name; row.staff_id = st?.id ?? null;
    const cur = st ? factsOf(db, st.id) : { ...EMPTY, recorded: false, pref: [], cover: [] }, next = { ...cur, pref: [...cur.pref], cover: [...cur.cover] };
    const list = (v) => (Array.isArray(v) ? v.map((x) => str(x, 80)).filter(Boolean) : []);
    try {
      if (has(d, 'status')) { const v = key(d.status); if (SCHED_IN[v]) next.scheduling = SCHED_IN[v]; else if (v === 'left') row.left = { on: /^\d{4}-\d{2}-\d{2}$/.test(str(d.status_date)) ? str(d.status_date) : null, reason: str(d.status_note, 300) || null }; else if (v === 'moved') row.notes.push('Marked as promoted or moved in the sheet'); else if (v) row.errors.push(`Status "${str(d.status, 30)}" is not understood`); }
      if (has(d, 'status_note') && !row.left) next.status_note = text(d.status_note, 'Status note', 300);
      if (has(d, 'roles')) { const bad1 = list(d.roles).filter((x) => !ROLE_IN[key(x)]); if (bad1.length) row.errors.push(`Job "${bad1[0]}" is not understood`); next.roles = ROLES.filter((r) => list(d.roles).some((x) => ROLE_IN[key(x)] === r)); }
      if (has(d, 'shifts')) { const bad1 = list(d.shifts).filter((x) => !SHIFT_IN[key(x)]); if (bad1.length) row.errors.push(`Shift "${bad1[0]}" is not understood`); next.shifts = SHIFTS.filter((r) => list(d.shifts).some((x) => SHIFT_IN[key(x)] === r)); }
      if (has(d, 'hours')) { const v = str(d.hours, 10); if (v === '' || key(v) === 'other') { next.daily_hours = null; if (v) row.notes.push('Daily hours are "other" in the sheet — left empty'); } else next.daily_hours = hoursOf(v); }
      if (has(d, 'dayoff')) { const v = str(d.dayoff, 12); const day = DAYS.find((x) => x.toLowerCase() === v.toLowerCase()); if (!v) next.day_off = null; else if (key(v) === 'rotating') next.day_off = 'ROTATING'; else if (day) next.day_off = day; else row.errors.push(`Day off "${v}" is not understood`); }
      if (has(d, 'cannot')) { const l = list(d.cannot); next.cannot_days = DAYS.filter((x) => l.some((y) => y.toLowerCase() === x.toLowerCase())); }
      if (has(d, 'relief')) { const v = key(d.relief); if (!v) next.relief = null; else if (RELIEF_IN[v]) next.relief = RELIEF_IN[v]; else row.errors.push(`Relief "${str(d.relief, 20)}" is not understood`); }
      if (has(d, 'notes')) next.note = text(d.notes, 'Note', 1000);
      if (has(d, 'checked')) next.checked = d.checked === true ? 1 : 0;
      for (const [k, max] of [['pref', 5], ['cover', 60]]) if (has(d, k)) { const refs = []; for (const nm of list(d[k]).slice(0, max)) { const h = placeOf(nm); if (!h) row.pending = true; else if (!refs.some((x) => refOf(x).toLowerCase() === refOf(h).toLowerCase())) refs.push(h); } next[k] = refs; }
      if (has(d, 'home') && str(d.home, 80)) { const h = placeOf(str(d.home, 80)); if (!h) row.pending = true; else if (st ? (st.branch_id ?? null) !== h.branch_id || (st.workplace ?? null) !== h.workplace : true) row.home = h; }
    } catch (e) { if (!(e instanceof AppError)) throw e; row.errors.push(e.message); }
    if (row.errors.length) continue;
    row.next = next;
    row.changes = factDiff(cur, next);
    if (row.home && st) row.changes.unshift({ field: 'Workplace', from: st.branch_id ? R.byId.get(st.branch_id)?.branch_name ?? null : st.workplace, to: row.home.label });
    if (row.left) { if (st?.status === 'LEFT') row.left = null; else if (!row.left.on) { row.notes.push('Marked as left in the sheet but without a date — not changed'); row.left = null; } else if (row.left.on > today()) { row.notes.push('The leaving date is in the future — not changed'); row.left = null; } else row.changes.unshift({ field: 'Status', from: 'Active', to: `Left on ${row.left.on}` }); }
    row.outcome = isNew ? 'CREATED' : row.changes.length ? 'UPDATED' : 'UNCHANGED';
  }
  // workplaces
  const placeNext = new Map();
  const placeFor = (name, errRow) => { const h = placeOf(name); if (!h) { errRow.pending = true; return null; } const k = refOf(h).toLowerCase(); if (!placeNext.has(k)) { const cur = placeRow(db, h); placeNext.set(k, { p: h, cur, next: { ...cur, hours: { ...cur.hours }, needs: { ...cur.needs }, busy: { ...cur.busy } } }); } return placeNext.get(k); };
  for (const p of places) {
    const name = str(p.name, 80).replace(/_/g, ' '), d = p.data && typeof p.data === 'object' ? p.data : {}, row = { name, errors: [] };
    out.places.push(row);
    if (!name) { row.errors.push('Workplace is required'); continue; }
    const slot = placeFor(name, row); if (!slot) continue;
    try {
      const n = slot.next;
      if (has(d, 'ss_rank')) n.ss_rank = whole(d.ss_rank, 'Support priority', 1, 99);
      for (const f of ['day_start', 'day_end', 'eve_start', 'eve_end']) if (has(d, f)) n[f] = hhmm(d[f], 'shift times');
      if (has(d, 'notes')) n.note = text(d.notes, 'Note', 1000);
      for (const day of DAYS) {
        if (has(d, `busy_${day}`)) { const v = whole(d[`busy_${day}`], 'Busy rank', 1, 7); if (v) n.busy[day] = v; else delete n.busy[day]; }
        if (d[`closed_${day}`] === true) n.hours[day] = { closed: true };
        else if (has(d, `open_${day}`) || has(d, `close_${day}`)) { const o = hhmm(d[`open_${day}`], 'opening hours'), c = hhmm(d[`close_${day}`], 'opening hours'); if (o && c) n.hours[day] = { open: o, close: c }; else if (!o && !c) delete n.hours[day]; else row.errors.push(`Opening hours for ${day} need both times`); }
      }
      for (const r of NEED_ROLES) for (const s of NEED_SHIFTS) if (has(d, `need_${r}_${s}`)) { const v = whole(d[`need_${r}_${s}`], 'People needed', 0, 40); if (v == null) delete n.needs[`${r}_${s}`]; else n.needs[`${r}_${s}`] = v; }
    } catch (e) { if (!(e instanceof AppError)) throw e; row.errors.push(e.message); }
  }
  for (const p of patterns) { const name = str(p.name, 80), row = { name, errors: [], pattern: true }; if (!name || typeof p.two !== 'boolean') continue; const slot = placeFor(name, row); if (slot) slot.next.shift_pattern = p.two ? 'TWO' : 'EVENING'; else out.places.push(row); }
  out.places = [...out.places.filter((r) => r.errors.length), ...[...placeNext.values()].map((s) => ({ name: s.p.label, ref: refOf(s.p), errors: [], changes: placeDiff(s.cur, s.next), slot: s }))];
  // rules
  let rulesNext = null;
  if (rulesIn) {
    const cur = rulesOf(db), n = { ...cur }, U = (v) => str(v, 20).toUpperCase(), errs = [];
    try {
      if (has(rulesIn, 'off_per_week')) n.off_per_week = whole(rulesIn.off_per_week, 'Days off per week', 0, 7);
      if (has(rulesIn, 'no_off_days')) n.no_off_days = DAYS.filter((x) => (Array.isArray(rulesIn.no_off_days) ? rulesIn.no_off_days : []).some((y) => str(y, 5).toLowerCase() === x.toLowerCase()));
      if (has(rulesIn, 'min_rest')) n.min_rest_hours = whole(rulesIn.min_rest, 'Minimum rest', 0, 24);
      if (has(rulesIn, 'max_in_row')) n.max_days_in_row = whole(rulesIn.max_in_row, 'Most days in a row', 1, 31);
      for (const [f, ok] of [['day_before_off', ['NO', 'YES']], ['fair_day', ['NO', 'YES', 'STRICT']], ['double', ['NO', 'SAME', 'YES']], ['kw_cashier', ['NO', 'NEED_SS', 'YES']]]) if (has(rulesIn, f)) { const v = U(rulesIn[f]); if (!v) n[f] = null; else if (ok.includes(v)) n[f] = v; else errs.push(`Rule "${f}" is not understood`); }
      for (const f of RULE_TEXT) if (has(rulesIn, f)) n[f] = str(rulesIn[f], 3000) || null;
    } catch (e) { if (!(e instanceof AppError)) throw e; errs.push(e.message); }
    out.rules = errs.length ? [{ errors: errs }] : ruleDiff(cur, n); if (!errs.length) rulesNext = n; out.rules_error = errs.length ? errs : null;
  }
  const haveItems = new Set(listItems(db).map((i) => i.text));
  out.items = [...new Set(newItems)].filter((t) => !haveItems.has(t));

  const unknown = R.unknown(), cnt = (l, o) => l.filter((r) => r.outcome === o).length;
  const summary = { people: out.people.length, people_changed: cnt(out.people, 'UPDATED') + cnt(out.people, 'CREATED'), people_same: cnt(out.people, 'UNCHANGED'), people_rejected: cnt(out.people, 'REJECTED'), added: cnt(out.extras, 'CREATED'),
    places_changed: out.places.filter((r) => r.changes?.length).length, rules_changed: rulesNext ? out.rules.length : 0, questions: out.items.length };
  const preview = { saved: false, summary, unknown_places: unknown, branches: R.branches.filter((b) => b.active),
    people: out.people.map(({ next, ...r }) => r), extras: out.extras.map(({ next, ...r }) => r), places: out.places.map(({ slot, ...r }) => r), rules: out.rules, rules_error: out.rules_error || null, items: out.items };
  if (body.confirm !== true) return preview;
  if (unknown.length) throw bad('Choose where each workplace belongs before importing');
  if (summary.people_changed + summary.added + summary.places_changed + summary.rules_changed + summary.questions === 0) throw bad('Nothing would change');
  const file = text(body.file_name, 'File name', 200, true);
  return db.tx(() => {
    const t = now();
    const impId = lastId(db.prepare('INSERT INTO staff_imports (file_name, total_rows, created_count, updated_count, unchanged_count, rejected_count, imported_by, imported_at) VALUES (?,?,?,?,?,?,?,?)')
      .run(file, summary.people + out.extras.length, summary.added, cnt(out.people, 'UPDATED'), summary.people_same, summary.people_rejected, user.id, t));
    for (const e of out.extras) if (e.outcome === 'CREATED') {
      e.staff_id = lastId(db.prepare('INSERT INTO staff (staff_no, name, job_title, branch_id, workplace, note, status, created_by, created_import_id, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)').run(e.staff_no, e.name, e.next.job_title, e.next.branch_id ?? null, e.next.workplace ?? null, e.next.note, 'ACTIVE', user.id, impId, t, t));
      audit(db, user, 'STAFF_ADDED', 'staff', e.staff_id, `Staff ${e.staff_no} added from ${file}`);
    }
    for (const r of out.people) {
      if (r.outcome !== 'UPDATED' && r.outcome !== 'CREATED') continue;
      const sid = r.staff_id ?? adding.get(r.staff_no.toLowerCase()).staff_id, cur = factsOf(db, sid);
      writeFacts(db, user, sid, cur, r.next, t);
      if (r.home) db.prepare('UPDATE staff SET branch_id=?, workplace=?, updated_at=? WHERE id=?').run(r.home.branch_id, r.home.workplace, t, sid);
      if (r.left) db.prepare("UPDATE staff SET status='LEFT', left_on=?, left_reason=?, updated_at=? WHERE id=?").run(r.left.on, r.left.reason, t, sid);
      if (r.changes.length) audit(db, user, r.left ? 'STAFF_LEFT' : 'STAFF_FACTS_CHANGED', 'staff', sid, `Staff ${r.staff_no} scheduling facts changed from ${file}: ${r.changes.map((c) => c.field).join(', ')}`, { changes: r.changes });
    }
    for (const r of out.places) if (r.changes?.length) { writePlace(db, user, r.slot.p, r.slot.next, t); audit(db, user, 'STAFF_PLACE_CHANGED', 'staff_place', r.slot.p.branch_id ?? null, `Workplace facts changed for ${r.name} from ${file}: ${r.changes.map((c) => c.field).join(', ')}`, { changes: r.changes }); }
    if (rulesNext && out.rules.length) { writeRules(db, rulesNext); audit(db, user, 'STAFF_RULES_CHANGED', 'staff_rules', null, `Scheduling rules changed from ${file}: ${out.rules.map((c) => c.field).join(', ')}`, { changes: out.rules }); }
    for (const x of out.items) db.prepare('INSERT INTO staff_open_items (text, created_by, created_at) VALUES (?,?,?)').run(x, user.id, t);
    R.remember();
    audit(db, user, 'STAFF_IMPORTED', 'staff_import', impId, `Staffing facts imported from ${file}: ${summary.people_changed} people, ${summary.added} added, ${summary.places_changed} workplaces, ${summary.rules_changed} rules, ${summary.questions} questions`);
    return { saved: true, import_id: impId, summary };
  });
}

module.exports = { getFacts, saveFacts, listPlaces, getPlace, savePlace, getRules, saveRules, addItem, closeItem, factsCheck, importFacts, internal: { factsOf, rulesOf, placeRow, DAYS, ROLES, SHIFTS } };
