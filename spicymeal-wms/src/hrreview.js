'use strict';
// Performance reviews and written warnings. Both are written by HR or by the person's direct manager, and only
// they see them: a review is never shown to the person, a warning is a letter addressed to the person, who reads
// it and confirms it. Every opening by anyone else is written down. A warning is withdrawn by HR, never removed.
const S = require('./services');
const N = require('./notify');
const H = require('./hr');
const T = require('./hrtime');
const { AppError, bad, notFound, conflict, now, id, today, addDays, audit } = S;
const { isHr, hrOnly, reqDay, daysBetween, monthStart, J, staffRow, staffOf, myStaff, loginsOf, teamOf, isManagerOf, hrUsers, lastId } = H.internal;

// what a review scores, each from 1 to 5
const CRITERIA = { ATTENDANCE: 'Attendance and punctuality', QUALITY: 'Quality of work', SPEED: 'Speed and productivity', TEAMWORK: 'Teamwork', SERVICE: 'Customer service', RULES: 'Following rules and hygiene' };
const SCORE_WORDS = { 1: 'Poor', 2: 'Below expectations', 3: 'Meets expectations', 4: 'Good', 5: 'Excellent' };
const LEVELS = { FIRST: 'First written warning', SECOND: 'Second written warning', FINAL: 'Final written warning' };
const LEVELS_AR = { FIRST: 'إنذار كتابي أول', SECOND: 'إنذار كتابي ثانٍ', FINAL: 'إنذار كتابي نهائي' };
const REASONS = { LATE: 'Lateness', ABSENCE: 'Absence without permission', CONDUCT: 'Conduct', PERFORMANCE: 'Work performance', HYGIENE: 'Hygiene and food safety', CASH: 'Cash handling', RULES: 'Not following instructions', OTHER: 'Other' };
const REASONS_AR = { LATE: 'التأخر عن العمل', ABSENCE: 'الغياب بدون إذن', CONDUCT: 'السلوك', PERFORMANCE: 'أداء العمل', HYGIENE: 'النظافة وسلامة الغذاء', CASH: 'التعامل مع النقد', RULES: 'عدم اتباع التعليمات', OTHER: 'أخرى' };
const MAX_PERIOD = 366;      // a review covers at most a year
const COUNT_DAYS = 365;      // warnings of the last year decide which warning comes next

const text = (v, field, max, need = false) => {
  const s = v == null ? '' : String(v).trim();
  if (need && !s) throw bad(`${field} is required`);
  if (s.length > max) throw bad(`${field} is too long (at most ${max} characters)`);
  return s || null;
};
const userName = (db, uid) => db.prepare('SELECT name FROM users WHERE id=?').get(uid)?.name || null;
const place = (s) => s.branch_name || s.workplace || null;
const person = (s) => ({ id: s.id, staff_no: s.staff_no, name: s.name, name_en: s.name_en || null, job_title: s.job_title || null, place: place(s), status: s.status });

/** HR, or the direct manager of this person. Nobody writes about themself. */
function mayManage(db, user, sid) {
  if (staffOf(db, user) === sid) return false;
  return isHr(user) || isManagerOf(db, user, sid);
}
function assertManage(db, user, sid) { if (!mayManage(db, user, sid)) throw notFound('Not found'); }
function logView(db, user, sid, what, recordId = null) {
  if (staffOf(db, user) === sid) return;
  db.prepare('INSERT INTO hr_record_views (staff_id, what, record_id, by_user, at) VALUES (?,?,?,?,?)').run(sid, what, recordId, user.id, now());
}
function staffOr404(db, raw) {
  const s = staffRow(db, id(raw, 'employee'));
  if (!s) throw notFound('Not found');
  return s;
}

// ───────────────────────── the list ─────────────────────────
/** The people this login may review: everyone working now for HR, the team for a manager. */
function list(db, user) {
  const me = staffOf(db, user);
  const hr = isHr(user);
  const ids = hr ? db.prepare("SELECT id FROM staff WHERE status='ACTIVE' ORDER BY staff_no LIMIT 5000").all().map((r) => r.id).filter((x) => x !== me) : (me ? teamOf(db, me) : []);
  if (!hr && !ids.length) throw new AppError(403, 'Only HR and direct managers can open reviews and warnings');
  const since = addDays(today(), -COUNT_DAYS);
  const last = new Map(), count = new Map(), warn = new Map(), lastWarn = new Map();
  for (const r of db.prepare('SELECT staff_id, period_from, period_to, overall_x10 FROM hr_reviews ORDER BY period_to, id').all()) { last.set(r.staff_id, r); count.set(r.staff_id, (count.get(r.staff_id) || 0) + 1); }
  for (const w of db.prepare("SELECT staff_id, level, issued_at FROM hr_warnings WHERE status='ISSUED' ORDER BY issued_at, id").all()) {
    if (w.issued_at.slice(0, 10) >= since) warn.set(w.staff_id, (warn.get(w.staff_id) || 0) + 1);
    lastWarn.set(w.staff_id, w);
  }
  const people = ids.map((x) => staffRow(db, x)).filter(Boolean).map((s) => {
    const r = last.get(s.id), w = lastWarn.get(s.id);
    return { ...person(s), reviews: count.get(s.id) || 0, last_review: r ? { period_from: r.period_from, period_to: r.period_to, overall: r.overall_x10 / 10 } : null,
      warnings_year: warn.get(s.id) || 0, last_warning: w ? { level: w.level, issued_at: w.issued_at } : null };
  });
  return { hr, people, summary: { people: people.length, not_reviewed: people.filter((p) => !p.reviews).length, with_warnings: people.filter((p) => p.warnings_year).length } };
}

// ───────────────────────── one person ─────────────────────────
function nextLevel(db, sid) {
  const n = db.prepare("SELECT COUNT(*) n FROM hr_warnings WHERE staff_id=? AND status='ISSUED' AND issued_at>=?").get(sid, addDays(today(), -COUNT_DAYS)).n;
  return n === 0 ? 'FIRST' : n === 1 ? 'SECOND' : 'FINAL';
}
const reviewRow = (db, user, r) => ({ id: r.id, period_from: r.period_from, period_to: r.period_to, overall: r.overall_x10 / 10, by_name: userName(db, r.by_user), created_at: r.created_at, updated_at: r.updated_at,
  can_edit: isHr(user) || r.by_user === user.id });
const warningRow = (db, w) => ({ id: w.id, ref_no: w.ref_no, level: w.level, level_label: LEVELS[w.level], reason_kind: w.reason_kind, reason_label: REASONS[w.reason_kind], incident_date: w.incident_date, lang: w.lang,
  status: w.status, issued_by_name: userName(db, w.issued_by), issued_at: w.issued_at, seen_at: w.seen_at, read_at: w.read_at, withdrawn_at: w.withdrawn_at, withdraw_reason: w.withdraw_reason });
function getPerson(db, user, sidRaw) {
  const s = staffOr404(db, sidRaw);
  assertManage(db, user, s.id);
  logView(db, user, s.id, 'FILE');
  const hr = isHr(user);
  const t = today(), q = quarterBefore(t);
  return {
    staff: person(s),
    reviews: db.prepare('SELECT * FROM hr_reviews WHERE staff_id=? ORDER BY period_to DESC, id DESC').all(s.id).map((r) => reviewRow(db, user, r)),
    warnings: db.prepare('SELECT * FROM hr_warnings WHERE staff_id=? ORDER BY id DESC').all(s.id).map((w) => warningRow(db, w)),
    criteria: Object.entries(CRITERIA), score_words: SCORE_WORDS, levels: Object.entries(LEVELS), reasons: Object.entries(REASONS),
    next_level: nextLevel(db, s.id), default_period: q, today: t,
    can: { write: s.status === 'ACTIVE', withdraw: hr },
    views: hr ? db.prepare(`SELECT v.what, v.record_id, v.at, u.name AS by_name FROM hr_record_views v JOIN users u ON u.id=v.by_user WHERE v.staff_id=? ORDER BY v.id DESC LIMIT 30`).all(s.id) : null,
  };
}
// the three months that ended with the last finished month
function quarterBefore(t) {
  const to = addDays(monthStart(t.slice(0, 7)), -1);
  let m = to.slice(0, 7);
  for (let i = 0; i < 2; i++) m = addDays(monthStart(m), -1).slice(0, 7);
  return { from: monthStart(m), to };
}

// ───────────────────────── reviews ─────────────────────────
/** What the ERP already knows about the period: attendance from the clock, and the warnings issued in it. */
function factsOf(db, sid, from, to) {
  const out = { late_days: 0, absent_days: 0, leave_days: 0, warnings: 0 };
  let m = from.slice(0, 7);
  const end = to.slice(0, 7);
  for (let guard = 0; m <= end && guard < 14; guard++) {
    const v = T.monthView(db, sid, m);
    for (const d of v.days) {
      if (d.day < from || d.day > to) continue;
      if (d.status.includes('LATE')) out.late_days++;
      if (d.status.includes('ABSENT')) out.absent_days++;
      if (d.status.includes('LEAVE')) out.leave_days++;
    }
    m = addDays(H.internal.monthEnd(m), 1).slice(0, 7);
  }
  out.warnings = db.prepare("SELECT COUNT(*) n FROM hr_warnings WHERE staff_id=? AND status='ISSUED' AND incident_date>=? AND incident_date<=?").get(sid, from, to).n;
  return out;
}
function readReview(db, sid, body, notId = 0) {
  const from = reqDay(body.period_from, 'Period from'), to = reqDay(body.period_to, 'Period to');
  if (to < from) throw bad('The period must end on or after its first day');
  if (to > today()) throw bad('A review is for a period that has ended');
  if (daysBetween(from, to) > MAX_PERIOD) throw bad('A review covers at most one year');
  if (db.prepare('SELECT 1 FROM hr_reviews WHERE staff_id=? AND period_from=? AND period_to=? AND id<>?').get(sid, from, to, notId)) throw conflict('A review for this period already exists');
  const scores = {};
  for (const k of Object.keys(CRITERIA)) {
    const v = Number(body.scores?.[k]);
    if (!Number.isInteger(v) || v < 1 || v > 5) throw bad(`Give a score from 1 to 5 for: ${CRITERIA[k]}`);
    scores[k] = v;
  }
  const vals = Object.values(scores);
  const overall = Math.round((vals.reduce((a, b) => a + b, 0) / vals.length) * 10);
  return { from, to, scores, overall, strengths: text(body.strengths, 'Strengths', 1000), improve: text(body.improve, 'To improve', 1000), goals: text(body.goals, 'Goals for the next period', 1000) };
}
function addReview(db, user, body = {}) {
  const s = staffOr404(db, body.staff_id);
  assertManage(db, user, s.id);
  if (s.status !== 'ACTIVE') throw conflict('This person has left');
  return db.tx(() => {
    const r = readReview(db, s.id, body), t = now();
    const rid = lastId(db.prepare('INSERT INTO hr_reviews (staff_id, period_from, period_to, scores, overall_x10, facts, strengths, improve, goals, by_user, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)')
      .run(s.id, r.from, r.to, JSON.stringify(r.scores), r.overall, JSON.stringify(factsOf(db, s.id, r.from, r.to)), r.strengths, r.improve, r.goals, user.id, t, t));
    audit(db, user, 'HR_REVIEW_ADDED', 'hr_reviews', rid, `Review of ${s.staff_no} for ${r.from} to ${r.to}`);
    return { id: rid };
  });
}
function reviewOr404(db, user, ridRaw) {
  const r = db.prepare('SELECT * FROM hr_reviews WHERE id=?').get(id(ridRaw, 'review'));
  if (!r) throw notFound('Not found');
  assertManage(db, user, r.staff_id);
  return r;
}
function saveReview(db, user, ridRaw, body = {}) {
  return db.tx(() => {
    const cur = reviewOr404(db, user, ridRaw);
    if (!isHr(user) && cur.by_user !== user.id) throw new AppError(403, 'Only the person who wrote this review or HR can change it');
    const r = readReview(db, cur.staff_id, body, cur.id);
    db.prepare('UPDATE hr_reviews SET period_from=?, period_to=?, scores=?, overall_x10=?, facts=?, strengths=?, improve=?, goals=?, updated_at=? WHERE id=?')
      .run(r.from, r.to, JSON.stringify(r.scores), r.overall, JSON.stringify(factsOf(db, cur.staff_id, r.from, r.to)), r.strengths, r.improve, r.goals, now(), cur.id);
    audit(db, user, 'HR_REVIEW_CHANGED', 'hr_reviews', cur.id, `Review ${cur.id} changed`, { before: { scores: J(cur.scores, {}), overall: cur.overall_x10 / 10 } });
    return { id: cur.id };
  });
}
function getReview(db, user, ridRaw) {
  const r = reviewOr404(db, user, ridRaw);
  logView(db, user, r.staff_id, 'REVIEW', r.id);
  const scores = J(r.scores, {});
  return { ...reviewRow(db, user, r), staff: person(staffRow(db, r.staff_id)), scores, lines: Object.entries(CRITERIA).map(([k, label]) => ({ key: k, label, score: scores[k] || null, word: SCORE_WORDS[scores[k]] || null })),
    facts: J(r.facts, {}), strengths: r.strengths, improve: r.improve, goals: r.goals };
}

// ───────────────────────── warnings ─────────────────────────
const dmy = (d) => d.split('-').reverse().join('/');   // the way the screens write a day
function letter(db, s, w) {
  const p = T.internal.profileOf(db, s.id), st = H.settings(db);
  if (w.lang === 'ar') {
    const name = p.name_ar || s.name, company = st.company_name_ar;
    return [`إلى: ${name} (الرقم الوظيفي ${s.staff_no})${s.job_title ? `، ${s.job_title}` : ''}`,
      `الموضوع: ${LEVELS_AR[w.level]}`,
      `سُجّل عليك بتاريخ ${dmy(w.incident_date)} ما يلي:\n${w.details}`,
      `سبب الإنذار الكتابي: ${REASONS_AR[w.reason_kind]}.`,
      ...(w.expected ? [`المطلوب منك من الآن:\n${w.expected}`] : []),
      w.level === 'FINAL' ? `هذا ${LEVELS_AR.FINAL} من ${company}. تكرار المخالفة قد يؤدي إلى تطبيق الجزاءات الواردة في لائحة الشركة ونظام العمل.` : `هذا ${LEVELS_AR[w.level]} من ${company}. تكرار المخالفة قد يؤدي إلى إنذار كتابي آخر.`,
      'نرجو قراءة هذا الخطاب وتأكيد استلامه.'].join('\n\n');
  }
  const name = s.name_en || s.name, company = st.company_name;
  return [`To: ${name} (staff number ${s.staff_no})${s.job_title ? `, ${s.job_title}` : ''}`,
    `Subject: ${LEVELS[w.level]}`,
    `On ${dmy(w.incident_date)} the following was recorded:\n${w.details}`,
    `Reason for the written warning: ${REASONS[w.reason_kind]}.`,
    ...(w.expected ? [`What is expected of you from now on:\n${w.expected}`] : []),
    w.level === 'FINAL' ? `This is a final written warning from ${company}. If it happens again, the penalties in the company's rules and the Labour Law may be applied.` : `This is a ${LEVELS[w.level].toLowerCase()} from ${company}. If it happens again, a further written warning may follow.`,
    'Please read this letter and confirm that you have received it.'].join('\n\n');
}
function issueWarning(db, user, body = {}) {
  const s = staffOr404(db, body.staff_id);
  assertManage(db, user, s.id);
  if (s.status !== 'ACTIVE') throw conflict('This person has left');
  if (!LEVELS[body.level]) throw bad('Choose the written warning');
  if (!REASONS[body.reason_kind]) throw bad('Choose the reason');
  const day = reqDay(body.incident_date, 'Date of the incident');
  if (day > today()) throw bad('The date of the incident cannot be in the future');
  const w = { level: body.level, reason_kind: body.reason_kind, incident_date: day, details: text(body.details, 'What happened', 1500, true), expected: text(body.expected, 'What is expected from now on', 1000), lang: body.lang === 'ar' ? 'ar' : 'en' };
  return db.tx(() => {
    const y = today().slice(0, 4), t = now();
    const n = db.prepare('SELECT COUNT(*) n FROM hr_warnings WHERE ref_no LIKE ?').get(`HRW-${y}-%`).n + 1;
    const ref = `HRW-${y}-${String(n).padStart(4, '0')}`;
    const wid = lastId(db.prepare('INSERT INTO hr_warnings (staff_id, level, reason_kind, incident_date, details, expected, lang, ref_no, body, status, issued_by, issued_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)')
      .run(s.id, w.level, w.reason_kind, w.incident_date, w.details, w.expected, w.lang, ref, letter(db, s, w), 'ISSUED', user.id, t));
    audit(db, user, 'HR_WARNING_ISSUED', 'hr_warnings', wid, `${LEVELS[w.level]} ${ref} issued to ${s.staff_no}`);
    N.notify(db, loginsOf(db, s.id), { kind: 'REQUEST', title: `You have received a written warning: ${ref}`, body: '', link: `#/me/warnings/${wid}` }, user);
    if (!isHr(user)) N.notify(db, hrUsers(db), { kind: 'REQUEST', title: `${user.name} issued a written warning to ${s.name}: ${ref}`, body: '', link: `#/hr/reviews/${s.id}` }, user);
    return { id: wid, ref_no: ref };
  });
}
function warningOr404(db, ridRaw) {
  const w = db.prepare('SELECT * FROM hr_warnings WHERE id=?').get(id(ridRaw, 'warning'));
  if (!w) throw notFound('Not found');
  return w;
}
/** The letter. The person it is addressed to opens it (that is written on it); HR and the direct manager open it too. */
function getWarning(db, user, ridRaw) {
  let w = warningOr404(db, ridRaw);
  const mine = staffOf(db, user) === w.staff_id;
  if (!mine) assertManage(db, user, w.staff_id);
  if (mine && !w.seen_at) { db.prepare('UPDATE hr_warnings SET seen_at=? WHERE id=?').run(now(), w.id); w = warningOr404(db, w.id); }
  if (!mine) logView(db, user, w.staff_id, 'WARNING', w.id);
  const st = H.settings(db), s = staffRow(db, w.staff_id);
  return { ...warningRow(db, w), title: w.lang === 'ar' ? LEVELS_AR[w.level] : LEVELS[w.level], body: w.body, details: w.details, expected: w.expected, staff: person(s), company: w.lang === 'ar' ? st.company_name_ar : st.company_name,
    signatory: st.letter_signatory, date: w.issued_at.slice(0, 10), mine, can: { read: mine && w.status === 'ISSUED' && !w.read_at, withdraw: !mine && isHr(user) && w.status === 'ISSUED' } };
}
/** The person confirms they have read the letter. */
function confirmRead(db, user, ridRaw) {
  return db.tx(() => {
    const w = warningOr404(db, ridRaw);
    if (myStaff(db, user) !== w.staff_id) throw notFound('Not found');
    if (w.status !== 'ISSUED') throw conflict('This written warning was withdrawn');
    if (w.read_at) return { ok: true };
    const t = now();
    db.prepare('UPDATE hr_warnings SET read_at=?, seen_at=COALESCE(seen_at, ?) WHERE id=?').run(t, t, w.id);
    audit(db, user, 'HR_WARNING_READ', 'hr_warnings', w.id, `Warning ${w.ref_no} confirmed as read`);
    N.notify(db, [w.issued_by], { kind: 'REQUEST', title: `${staffRow(db, w.staff_id).name} confirmed reading the written warning ${w.ref_no}`, body: '', link: `#/hr/reviews/${w.staff_id}` }, user);
    return { ok: true };
  });
}
function withdrawWarning(db, user, ridRaw, body = {}) {
  hrOnly(user);
  return db.tx(() => {
    const w = warningOr404(db, ridRaw);
    if (staffOf(db, user) === w.staff_id) throw notFound('Not found');
    if (w.status !== 'ISSUED') throw conflict('This written warning was already withdrawn');
    const why = text(body.reason, 'Reason', 300, true), t = now();
    db.prepare("UPDATE hr_warnings SET status='WITHDRAWN', withdrawn_by=?, withdrawn_at=?, withdraw_reason=? WHERE id=?").run(user.id, t, why, w.id);
    audit(db, user, 'HR_WARNING_WITHDRAWN', 'hr_warnings', w.id, `Warning ${w.ref_no} withdrawn`, { reason: why });
    const told = { kind: 'REQUEST', title: `The written warning ${w.ref_no} was withdrawn`, body: why };
    N.notify(db, loginsOf(db, w.staff_id), { ...told, link: `#/me/warnings/${w.id}` }, user);
    N.notify(db, [w.issued_by], { ...told, link: `#/hr/warnings/${w.id}` }, user);
    return { ok: true };
  });
}
/** The warnings addressed to me. */
function myWarnings(db, user) {
  const sid = staffOf(db, user);
  if (!sid) return { warnings: [] };
  return { warnings: db.prepare('SELECT * FROM hr_warnings WHERE staff_id=? ORDER BY id DESC').all(sid).map((w) => { const r = warningRow(db, w); return { id: r.id, ref_no: r.ref_no, level: r.level, level_label: r.level_label, status: r.status, issued_at: r.issued_at, seen_at: r.seen_at, read_at: r.read_at }; }) };
}

module.exports = { list, getPerson, addReview, saveReview, getReview, issueWarning, getWarning, confirmRead, withdrawWarning, myWarnings, CRITERIA, LEVELS, REASONS,
  internal: { mayManage, factsOf, nextLevel, quarterBefore } };
