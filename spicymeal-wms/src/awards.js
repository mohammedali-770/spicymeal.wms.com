'use strict';
// Staff awards: the best branch and the best employee of a finished month. The ERP puts the candidates in order from
// numbers it already has, HR chooses, and only then does everyone see the result on the first screen.
//
//   branches   the Branch Scorecard of the month (src/dashboard.js), best score first.
//   employees  70 % their own attendance of the month (it starts at 100 and loses points, see LOSES) and 30 % the score of
//              their branch; a person who works outside a branch counts the average of all branches. People who worked
//              fewer than MIN_DAYS days, or have a written warning about that month, are left out. People with the same
//              score are put in order by their last performance review, then by the days they worked.
//
// The numbers behind a choice are kept with it. An award can be withdrawn, with a reason, and is never removed.
const S = require('./services');
const N = require('./notify');
const H = require('./hr');
const T = require('./hrtime');
const { AppError, bad, notFound, conflict, now, id, today, addDays, audit } = S;
const { ADM, isHr, hrOnly, reqMonth, monthStart, monthEnd, prevMonth, J, staffRow, staffOf, loginsOf, hrUsers, lastId } = H.internal;

const MIN_DAYS = 15;                                              // days worked in the month
const LOSES = { late: 5, early: 3, absent: 20, missing: 2 };      // points for each such day
const OWN = 0.7;                                                  // the part of the score that is the person's own attendance
const SHOW = 5, SHOW_TIED = 20;                                   // candidates in each list, or everyone who shares the first score
const REVIEW_DAYS = 200;                                          // a performance review older than this no longer counts
const BACK = 3;                                                   // finished months HR can still choose for
const KINDS = { BRANCH: 'Best branch', EMPLOYEE: 'Best employee' };

const top = (rows) => rows.slice(0, Math.min(SHOW_TIED, Math.max(SHOW, rows.filter((r) => r.score === rows[0].score).length)));
const text = (v, field, max, need = false) => {
  const s = v == null ? '' : String(v).trim();
  if (need && !s) throw bad(`${field} is required`);
  if (s.length > max) throw bad(`${field} is too long (at most ${max} characters)`);
  return s || null;
};
const see = (user) => { if (!isHr(user) && user.role !== ADM) throw new AppError(403, 'Only HR and the administrator can open this'); };
const my = (m) => `${m.slice(5)}/${m.slice(0, 4)}`;
const lastMonth = () => prevMonth(today().slice(0, 7));
function monthsOpen() { const out = [lastMonth()]; while (out.length < BACK) out.push(prevMonth(out[out.length - 1])); return out; }
function theMonth(v) {
  if (v == null || v === '') return lastMonth();
  const m = reqMonth(v);
  if (!monthsOpen().includes(m)) throw bad(m > lastMonth() ? 'This month is not over yet' : 'This month is too long ago for an award');
  return m;
}

// ───────────────────────── the candidates ─────────────────────────
function branchList(db, user, month) {
  const card = require('./dashboard').branchScorecard(db, { ...user, role: 'CFO' }, { from: monthStart(month), to: monthEnd(month) });
  // one stock count is asked for in a month; the scorecard asks for two in a period of 31 days
  const rows = card.branches.filter((b) => b.score != null).map((b) => (b.counts && b.lost.no_count ? { ...b, score: Math.min(100, b.score + b.lost.no_count), lost: { ...b.lost, no_count: 0 } } : b)).sort((a, b) => b.score - a.score || b.value_h - a.value_h);
  return { average: rows.length ? Math.round(rows.reduce((a, b) => a + b.score, 0) / rows.length) : null, rows: rows.map((b, i) => ({ place: i + 1, branch_id: b.branch_id, name: b.branch_name, score: b.score, lost: b.lost })) };
}
const warnedIn = (db, month) => new Set(db.prepare("SELECT DISTINCT staff_id FROM hr_warnings WHERE status='ISSUED' AND incident_date>=? AND incident_date<=?").all(monthStart(month), monthEnd(month)).map((r) => r.staff_id));
function peopleList(db, user, month, branches) {
  const from = monthStart(month), to = monthEnd(month), bulk = T.loadDays(db, from, to);
  const ofBranch = new Map(branches.rows.map((b) => [b.branch_id, b.score]));
  const warned = warnedIn(db, month);
  const review = new Map(db.prepare('SELECT staff_id, overall_x10 FROM hr_reviews WHERE period_to>=? AND period_to<=? ORDER BY period_to, id').all(addDays(to, -REVIEW_DAYS), to).map((r) => [r.staff_id, r.overall_x10]));
  const rows = [], out = { few_days: 0, warned: 0 };
  for (const s of bulk.staff.values()) {
    if (s.status !== 'ACTIVE') continue;
    const v = T.monthView(db, s.id, month, bulk), days = v.days.filter((d) => d.punches).length;
    if (!days) continue;                                          // nobody who never clocked in that month
    if (warned.has(s.id)) { out.warned += 1; continue; }
    if (days < MIN_DAYS) { out.few_days += 1; continue; }
    const t = v.totals;
    const own = Math.max(0, 100 - t.late_days * LOSES.late - t.early_days * LOSES.early - t.absent_days * LOSES.absent - t.missing_punch * LOSES.missing);
    const team = ofBranch.get(s.branch_id) ?? branches.average;
    rows.push({ staff_id: s.id, staff_no: s.staff_no, name: s.name, job_title: s.job_title || null, place_name: s.branch_name || s.workplace || null, score: team == null ? own : Math.round(own * OWN + team * (1 - OWN)),
      own, team, days, late_days: t.late_days, early_days: t.early_days, absent_days: t.absent_days, missing_punch: t.missing_punch, review: review.get(s.id) ?? null });
  }
  rows.sort((a, b) => b.score - a.score || (b.review ?? 0) - (a.review ?? 0) || b.days - a.days || a.name.localeCompare(b.name));
  rows.forEach((r, i) => { r.place = i + 1; });
  return { rows, out };
}
const before = (db, month) => db.prepare("SELECT kind, branch_id, staff_id, month FROM hr_awards WHERE status='GIVEN' AND month<? ORDER BY month").all(month);

const row = (db, a) => ({ id: a.id, month: a.month, kind: a.kind, branch_id: a.branch_id, staff_id: a.staff_id, name: a.kind === 'BRANCH' ? a.branch_name : a.staff_name, staff_no: a.staff_no || null, job_title: a.job_title || null,
  place_name: a.kind === 'BRANCH' ? null : a.staff_place, score: a.score, place: a.place, message: a.message, why: a.why, status: a.status, given_by_name: a.given_name, given_at: a.given_at, withdrawn_by_name: a.withdrawn_name, withdrawn_at: a.withdrawn_at, withdrawn_reason: a.withdrawn_reason });
const SQL = `SELECT a.*, b.branch_name, s.name AS staff_name, s.name_en AS staff_name_en, s.staff_no, s.job_title, s.status AS staff_status, COALESCE(sb.branch_name, s.workplace) AS staff_place, g.name AS given_name, t.name AS withdrawn_name
  FROM hr_awards a LEFT JOIN branches b ON b.id=a.branch_id LEFT JOIN staff s ON s.id=a.staff_id LEFT JOIN branches sb ON sb.id=s.branch_id JOIN users g ON g.id=a.given_by LEFT JOIN users t ON t.id=a.withdrawn_by`;

/** The page of HR: the candidates of a month, what was chosen for it, and the earlier awards. */
function page(db, user, { month } = {}) {
  see(user);
  const m = theMonth(month), hr = isHr(user), me = staffOf(db, user);
  const branches = branchList(db, user, m), people = peopleList(db, user, m, branches), won = before(db, m);
  const wonIn = (k, v) => won.filter((w) => w[k] === v).map((w) => w.month).slice(-3);
  const given = db.prepare(`${SQL} WHERE a.month=? AND a.status='GIVEN'`).all(m).map((a) => row(db, a));
  const warned = warnedIn(db, m), later = new Set(db.prepare("SELECT DISTINCT kind FROM hr_awards WHERE status='GIVEN' AND month>?").all(m).map((a) => a.kind));
  return {
    month: m, months: monthsOpen(), closed: !!db.prepare('SELECT 1 FROM hr_months WHERE month=? AND closed=1').get(m), min_days: MIN_DAYS, loses: LOSES,
    // later: a newer month already has this award, so everyone's first screen keeps showing that one
    branch: { given: given.find((a) => a.kind === 'BRANCH') || null, later: later.has('BRANCH'), rows: top(branches.rows).map((b) => ({ ...b, won: wonIn('branch_id', b.branch_id) })) },
    employee: { given: given.find((a) => a.kind === 'EMPLOYEE') || null, later: later.has('EMPLOYEE'), left_out: people.out,
      rows: top(people.rows).map(({ review, ...p }) => ({ ...p, ...(hr ? { review: review == null || p.staff_id === me ? null : review / 10 } : {}), won: wonIn('staff_id', p.staff_id), me: p.staff_id === me })) },
    others: hr ? { branches: db.prepare('SELECT id, branch_name AS name FROM branches WHERE active=1 ORDER BY branch_name').all(),
      people: db.prepare("SELECT id, staff_no, name FROM staff WHERE status='ACTIVE' ORDER BY staff_no").all().filter((s) => s.id !== me && !warned.has(s.id)) } : null,
    history: db.prepare(`${SQL} ORDER BY a.month DESC, a.id DESC LIMIT 60`).all().map((a) => row(db, a)),
    can: { give: hr },
  };
}

// ───────────────────────── choosing ─────────────────────────
/** HR gives an award. Choosing somebody who does not share the first score needs a reason, which only HR and the administrator read. */
function give(db, user, body = {}) {
  hrOnly(user);
  if (!Object.hasOwn(KINDS, body.kind)) throw bad('Choose the award');
  const m = theMonth(body.month), kind = body.kind, message = text(body.message, 'Words for everyone', 300);
  return db.tx(() => {
    if (db.prepare("SELECT 1 FROM hr_awards WHERE month=? AND kind=? AND status='GIVEN'").get(m, kind)) throw conflict('This award is already given. Withdraw it first.');
    const branches = branchList(db, user, m);
    let pick, best, label, bid = null, sid = null;
    if (kind === 'BRANCH') {
      const b = db.prepare('SELECT id, branch_name FROM branches WHERE id=? AND active=1').get(id(body.branch_id, 'branch'));
      if (!b) throw notFound('Branch not found');
      bid = b.id; label = b.branch_name; best = branches.rows[0]; pick = branches.rows.find((r) => r.branch_id === b.id);
    } else {
      const s = staffRow(db, id(body.staff_id, 'employee'));
      if (!s || s.status !== 'ACTIVE') throw notFound('Employee not found');
      if (staffOf(db, user) === s.id) throw bad('You cannot choose yourself');
      if (warnedIn(db, m).has(s.id)) throw bad('This employee has a written warning about that month');
      sid = s.id; label = `${s.staff_no} ${s.name}`;
      const list = peopleList(db, user, m, branches).rows; best = list[0]; pick = list.find((r) => r.staff_id === s.id);
    }
    const why = text(body.why, 'Reason', 300, !pick || pick.score < best.score);
    const { review, ...facts } = pick || {};                      // the review score is not copied out of the review
    let aid;
    try { aid = lastId(db.prepare('INSERT INTO hr_awards (month, kind, branch_id, staff_id, score, place, facts, message, why, given_by, given_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)')
      .run(m, kind, bid, sid, pick?.score ?? null, pick?.place ?? null, JSON.stringify(facts), message, why, user.id, now())); } catch (e) { if (/unique/i.test(e.message)) throw conflict('This award is already given. Withdraw it first.'); throw e; }
    audit(db, user, 'HR_AWARD_GIVEN', 'hr_award', aid, `${KINDS[kind]} of ${m}: ${label}`);
    const to = kind === 'EMPLOYEE' ? loginsOf(db, sid) : db.prepare("SELECT id FROM users WHERE branch_id=? AND active=1").all(bid).map((u) => u.id);
    if (to.length) N.notify(db, to, { kind: 'MESSAGE', title: kind === 'EMPLOYEE' ? `You are the best employee of ${my(m)}` : `Your branch is the best branch of ${my(m)}`, body: message || '' }, user);
    return { id: aid };
  });
}
/** Withdrawn: /api/awards no longer returns it (each first screen keeps its answer for ten minutes), and HR can choose again. */
function withdraw(db, user, aidRaw, body = {}) {
  hrOnly(user);
  return db.tx(() => {
    const a = db.prepare(`${SQL} WHERE a.id=?`).get(id(aidRaw, 'award'));
    if (!a) throw notFound('Award not found');
    if (a.status !== 'GIVEN') throw conflict('This award was already withdrawn');
    const why = text(body.reason, 'Reason', 300, true);
    db.prepare("UPDATE hr_awards SET status='WITHDRAWN', withdrawn_by=?, withdrawn_at=?, withdrawn_reason=? WHERE id=?").run(user.id, now(), why, a.id);
    audit(db, user, 'HR_AWARD_WITHDRAWN', 'hr_award', a.id, `${KINDS[a.kind]} of ${a.month}: ${a.kind === 'BRANCH' ? a.branch_name : `${a.staff_no} ${a.staff_name}`} withdrawn`);
    return { ok: true };
  });
}

// ───────────────────────── what everyone sees ─────────────────────────
/** The last award of each kind, for the first screen: a name, a workplace and HR's words, and none of the numbers. */
function latest(db) {
  const since = monthsOpen().at(-1), out = [];
  for (const kind of ['EMPLOYEE', 'BRANCH']) {
    const a = db.prepare(`${SQL} WHERE a.kind=? AND a.status='GIVEN' AND a.month>=? ORDER BY a.month DESC LIMIT 1`).get(kind, since);
    if (!a || (kind === 'EMPLOYEE' && a.staff_status !== 'ACTIVE')) continue;
    out.push({ kind, month: a.month, name: kind === 'BRANCH' ? a.branch_name : a.staff_name, name_en: kind === 'BRANCH' ? null : a.staff_name_en || null, job_title: kind === 'BRANCH' ? null : a.job_title || null,
      place_name: kind === 'BRANCH' ? null : a.staff_place || null, message: a.message });
  }
  return { awards: out };
}

/** Once a month, from 09:00 on its third day (late fixes to the attendance are usually in by then): HR is told that the awards of last month wait for a choice. */
function reminder(db, at = new Date()) {
  const r = new Date(at.getTime() + 3 * 3600e3).toISOString(), m = prevMonth(r.slice(0, 7)), key = 'hr.awards.told';
  if (Number(r.slice(8, 10)) < 3 || Number(r.slice(11, 13)) < 9) return 0;
  if (db.prepare('SELECT value FROM app_meta WHERE key=?').get(key)?.value === m) return 0;
  return db.tx(() => {
    const kinds = db.prepare("SELECT COUNT(*) n FROM hr_awards WHERE month=? AND status='GIVEN'").get(m).n;
    const worked = db.prepare('SELECT 1 FROM hr_punches WHERE day>=? AND day<=? AND void_at IS NULL LIMIT 1').get(monthStart(m), monthEnd(m));
    db.prepare('INSERT INTO app_meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run(key, m);
    const to = hrUsers(db);
    if (kinds >= 2 || !worked || !to.length) return 0;
    N.notify(db, to, { kind: 'REQUEST', title: `Choose the best branch and the best employee of ${my(m)}`, body: '', link: '#/hr/awards' });
    return 1;
  });
}

module.exports = { page, give, withdraw, latest, reminder, KINDS, internal: { peopleList } };
