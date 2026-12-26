'use strict';
// Shift swaps. A person on a schedule asks a colleague of the same schedule and job to exchange what they have on a
// day (a shift for a shift, or a shift for a day off), and may offer a second day in return. The colleague says yes
// or no. Then a manager approves: the direct manager of either person, HR or the administrator. Only then the
// schedule changes, through the schedule's own change log, and both are told. Nothing changes on a "yes" alone.
const S = require('./services');
const N = require('./notify');
const H = require('./hr');
const SC = require('./schedules');
const { AppError, bad, notFound, conflict, now, id, reqDate, addDays, audit } = S;
const { staffOf, myStaff, loginsOf, managerOf, isManagerOf, staffRow, J } = H.internal;
const { dayRows, exchangeDay, leaveIn, isAway, KIND_SAY, JOB_SAY } = SC.internal;

const WINDOW = 30;                       // a swap is for one of the next 30 days, never today or the past
const OPEN = ['ASKED', 'ACCEPTED'];
const LINK = '#/me/swaps';
const text = (v, field, max) => { const s = v == null ? '' : String(v).trim(); if (s.length > max) throw bad(`${field} is too long (at most ${max} characters)`); return s || null; };
const flat = (rows) => JSON.stringify(rows.map((x) => [x.kind, x.branch_id ?? null, x.workplace ?? null, x.from ?? null, x.to ?? null]));
const out = (rows) => ({ off: !rows.length, shifts: rows.map((x) => ({ kind: x.kind, label: KIND_SAY[x.kind] || x.kind, place: x.place_label || null, from: x.from || null, to: x.to || null })) });
const mayApproveAll = (user) => user.role === H.internal.HR || user.role === H.internal.ADM;

/** The schedules in use that hold this person on this day, with the job they have there. */
function memberships(db, sid, day) {
  return db.prepare(`SELECT s.*, sp.job FROM schedule_people sp JOIN schedules s ON s.id=sp.schedule_id
    WHERE sp.staff_id=? AND s.status='ACTIVE' AND s.draft=0 AND s.start_date<=? AND s.end_date>=? ORDER BY s.id, sp.job`).all(sid, day, day);
}
/** The schedule and job two people share on a day (and on the second day too, when there is one). */
function shared(db, a, b, day, day2) {
  for (const m of memberships(db, a, day)) {
    if (day2 && (day2 < m.start_date || day2 > m.end_date)) continue;
    if (db.prepare('SELECT 1 FROM schedule_people WHERE schedule_id=? AND job=? AND staff_id=?').get(m.id, m.job, b)) return m;
  }
  return null;
}
function window_() { const t = S.today(); return { today: t, from: addDays(t, 1), to: addDays(t, WINDOW) }; }
function dayIn(v, field) {
  const d = reqDate(v, field), w = window_();
  if (d < w.from) throw bad('A swap is for a coming day, from tomorrow on');
  if (d > w.to) throw bad(`A swap can be asked for the next ${WINDOW} days only`);
  return d;
}
const person = (db, sid) => { const r = staffRow(db, sid); return r ? { staff_id: r.id, staff_no: r.staff_no, name: r.name } : null; };
// A swap is over once the earlier of its days has come: it can no longer be answered or approved, and it holds no day.
const firstDay = (w) => (w.day2 && w.day2 < w.day ? w.day2 : w.day);
const COMING = '(day>? AND (day2 IS NULL OR day2>?))';   // both of its days are still ahead (bind today twice)
/** A swap still waiting that holds this day for this person. An expired one holds nothing. */
function openOn(db, sid, day, notId = 0) {
  const t = S.today();
  return db.prepare(`SELECT id FROM shift_swaps WHERE status IN ('ASKED','ACCEPTED') AND id<>? AND (staff_id=? OR with_staff_id=?) AND (day=? OR day2=?) AND ${COMING}`).get(notId, sid, sid, day, day, t, t);
}
/** Would this exchange put someone to work on a day of approved leave? */
function leaveClash(db, s, job, a, b, days) {
  const leave = leaveIn(db, days[0], days[days.length - 1] > days[0] ? days[days.length - 1] : days[0]);
  for (const d of days) {
    const ra = dayRows(db, s, job, a, d), rb = dayRows(db, s, job, b, d);
    if (rb.some((x) => x.kind !== 'SB') && isAway(leave, a, d)) return a;
    if (ra.some((x) => x.kind !== 'SB') && isAway(leave, b, d)) return b;
  }
  return null;
}

function canDecide(db, user, w) {
  const me = staffOf(db, user);
  if (me && (me === w.staff_id || me === w.with_staff_id)) return false;   // nobody approves their own swap
  return mayApproveAll(user) || isManagerOf(db, user, w.staff_id) || isManagerOf(db, user, w.with_staff_id);
}
/** Who is asked to approve: the direct managers of the two; when neither has one with a login, HR and the administrators. */
function approvers(db, w) {
  const own = new Set([...loginsOf(db, w.staff_id), ...loginsOf(db, w.with_staff_id)]);
  const mgr = [managerOf(db, w.staff_id), managerOf(db, w.with_staff_id)].filter((m) => m && m !== w.staff_id && m !== w.with_staff_id).flatMap((m) => loginsOf(db, m)).filter((u) => !own.has(u));
  return mgr.length ? [...new Set(mgr)] : [...N.roleUsers(db, H.internal.HR), ...N.roleUsers(db, H.internal.ADM)].filter((u) => !own.has(u));
}

function view(db, user, w, me) {
  const t = S.today();
  const snap = J(w.snapshot, {});
  const days = [w.day, ...(w.day2 ? [w.day2] : [])].map((d) => ({ day: d, mine: snap[d]?.a || { off: true, shifts: [] }, theirs: snap[d]?.b || { off: true, shifts: [] } }));
  const open = OPEN.includes(w.status), expired = open && firstDay(w) <= t;
  return {
    id: w.id, status: expired ? 'EXPIRED' : w.status, schedule_name: w.schedule_name, job: w.job, job_label: JOB_SAY[w.job] || w.job,
    asker: { staff_id: w.staff_id, staff_no: w.a_no, name: w.a_name }, other: { staff_id: w.with_staff_id, staff_no: w.b_no, name: w.b_name },
    days, reason: w.reason || null, answer_note: w.answer_note || null, decide_note: w.decide_note || null, decided_by_name: w.decided_by_name || null,
    created_at: w.created_at, answered_at: w.answered_at || null, decided_at: w.decided_at || null,
    side: me === w.staff_id ? 'ASKER' : me === w.with_staff_id ? 'OTHER' : 'MANAGER',
    can: { answer: !expired && w.status === 'ASKED' && me === w.with_staff_id, cancel: !expired && open && me === w.staff_id, decide: !expired && w.status === 'ACCEPTED' && canDecide(db, user, w) },
  };
}
const SELECT = `SELECT w.*, s.name AS schedule_name, a.staff_no AS a_no, a.name AS a_name, b.staff_no AS b_no, b.name AS b_name, u.name AS decided_by_name
  FROM shift_swaps w JOIN schedules s ON s.id=w.schedule_id JOIN staff a ON a.id=w.staff_id JOIN staff b ON b.id=w.with_staff_id LEFT JOIN users u ON u.id=w.decided_by`;
const row = (db, wid) => { const w = db.prepare(`${SELECT} WHERE w.id=?`).get(id(wid, 'swap')); if (!w) throw notFound('Swap not found'); return w; };

/** My coming days on a schedule, my swaps, and the swaps waiting for my approval. */
function mine(db, user) {
  const me = staffOf(db, user), w = window_();
  const days = [];
  if (me) {
    for (let d = w.from; d <= w.to; d = addDays(d, 1)) {
      const m = memberships(db, me, d)[0];
      if (!m) continue;
      const rows = dayRows(db, m, m.job, me, d);
      days.push({ day: d, ...out(rows), busy: !!openOn(db, me, d) });
    }
  }
  const mineRows = me ? db.prepare(`${SELECT} WHERE w.staff_id=? OR w.with_staff_id=? ORDER BY w.id DESC LIMIT 60`).all(me, me).map((x) => view(db, user, x, me)) : [];
  const waiting = db.prepare(`${SELECT} WHERE w.status='ACCEPTED' AND w.day>? AND (w.day2 IS NULL OR w.day2>?) ORDER BY w.day, w.id`).all(w.today, w.today).filter((x) => canDecide(db, user, x)).map((x) => view(db, user, x, me));
  const decided = (mayApproveAll(user) || (me && H.internal.teamOf(db, me).length))
    ? db.prepare(`${SELECT} WHERE w.status IN ('APPROVED','REJECTED') AND w.decided_by=? ORDER BY w.decided_at DESC LIMIT 20`).all(user.id).map((x) => view(db, user, x, me)) : [];
  return { today: w.today, window_days: WINDOW, linked: !!me, my_days: days, swaps: mineRows, to_approve: waiting, decided,
    to_answer: mineRows.filter((x) => x.can.answer).length, approver: mayApproveAll(user) || !!(me && H.internal.teamOf(db, me).length) };
}

/** Who I can swap a day with, and (once a colleague is chosen) which other days could be given in return. */
function options(db, user, q = {}) {
  const me = myStaff(db, user), day = dayIn(q.day, 'day');
  const res = { day, colleagues: [], second_days: [] };
  for (const m of memberships(db, me, day)) {
    const mineRows = dayRows(db, m, m.job, me, day);
    const people = db.prepare(`SELECT st.id, st.staff_no, st.name FROM schedule_people sp JOIN staff st ON st.id=sp.staff_id WHERE sp.schedule_id=? AND sp.job=? AND sp.staff_id<>? AND st.status='ACTIVE' ORDER BY st.name`).all(m.id, m.job, me);
    for (const p of people) {
      const theirs = dayRows(db, m, m.job, p.id, day);
      if (flat(theirs) === flat(mineRows)) continue;                        // the same thing on both sides: nothing to exchange
      res.colleagues.push({ staff_id: p.id, staff_no: p.staff_no, name: p.name, job_label: JOB_SAY[m.job] || m.job, ...out(theirs) });
    }
    if (q.with) {
      const other = id(q.with, 'colleague'), w = window_();
      if (!db.prepare('SELECT 1 FROM schedule_people WHERE schedule_id=? AND job=? AND staff_id=?').get(m.id, m.job, other)) continue;
      for (let d = w.from; d <= w.to && d <= m.end_date; d = addDays(d, 1)) {
        if (d === day || d < m.start_date) continue;
        const a = dayRows(db, m, m.job, me, d), b = dayRows(db, m, m.job, other, d);
        if (flat(a) !== flat(b)) res.second_days.push({ day: d, mine: out(a), theirs: out(b) });
      }
    }
  }
  return res;
}

function ask(db, user, body = {}) {
  const me = myStaff(db, user);
  return db.tx(() => {
    const day = dayIn(body.day, 'day');
    const day2 = body.day2 == null || body.day2 === '' ? null : dayIn(body.day2, 'second day');
    if (day2 === day) throw bad('Choose a different day to give in return');
    const other = id(body.with_staff_id, 'colleague');
    if (other === me) throw bad('Choose a colleague');
    const o = staffRow(db, other);
    if (!o || o.status !== 'ACTIVE') throw bad('Choose a colleague');
    const m = shared(db, me, other, day, day2);
    if (!m) throw bad('You can only swap with someone who has the same job on the same schedule');
    const days = [day, ...(day2 ? [day2] : [])].sort();
    const snap = {};
    for (const d of days) {
      const a = dayRows(db, m, m.job, me, d), b = dayRows(db, m, m.job, other, d);
      if (flat(a) === flat(b)) throw bad(`You both have the same on ${d}: there is nothing to swap`);
      if (openOn(db, me, d) || openOn(db, other, d)) throw conflict(`There is already a swap waiting for ${d}`);
      snap[d] = { a: out(a), b: out(b), fa: flat(a), fb: flat(b) };
    }
    const away = leaveClash(db, m, m.job, me, other, days);
    if (away) throw bad(away === me ? 'You are on approved leave on a day you would work after this swap' : `${o.name} is on approved leave on a day they would work after this swap`);
    const reason = text(body.reason, 'Reason', 300);
    const t = now();
    const r = db.prepare(`INSERT INTO shift_swaps (schedule_id, job, staff_id, with_staff_id, day, day2, snapshot, reason, status, created_by, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,'ASKED',?,?,?)`)
      .run(m.id, m.job, me, other, day, day2, JSON.stringify(snap), reason, user.id, t, t);
    const wid = Number(r.lastInsertRowid);
    const meRow = staffRow(db, me);
    N.notify(db, loginsOf(db, other), { kind: 'REQUEST', title: `${meRow.name} asks to swap shifts with you on ${day}`, body: reason || '', link: LINK }, user);
    return view(db, user, row(db, wid), me);
  });
}

/** Is the schedule still what it was when the swap was asked? */
function unchanged(db, w, s) {
  const snap = J(w.snapshot, {});
  return Object.keys(snap).every((d) => flat(dayRows(db, s, w.job, w.staff_id, d)) === snap[d].fa && flat(dayRows(db, s, w.job, w.with_staff_id, d)) === snap[d].fb);
}
const live = (w) => { if (firstDay(w) <= S.today()) throw conflict('The day of this swap has come: it can no longer be changed'); };

/** The colleague says yes or no. A yes sends it to the managers; the schedule does not change yet. */
function answer(db, user, wid, body = {}) {
  const me = myStaff(db, user);
  return db.tx(() => {
    const w = row(db, wid);
    if (w.with_staff_id !== me) throw notFound('Swap not found');
    if (w.status !== 'ASKED') throw conflict('This swap was already answered');
    live(w);
    const yes = body.accept === true || body.accept === '1' || body.accept === 1;
    const note = text(body.note, 'Note', 300), t = now();
    if (!yes && !note) throw bad('Write the reason for refusing the swap');
    db.prepare('UPDATE shift_swaps SET status=?, answer_note=?, answered_at=?, updated_at=? WHERE id=?').run(yes ? 'ACCEPTED' : 'REFUSED', note, t, t, w.id);
    N.notify(db, loginsOf(db, w.staff_id), { kind: 'REQUEST', title: yes ? `${w.b_name} agreed to swap on ${w.day}. A manager approves next.` : `${w.b_name} refused the swap on ${w.day}`, body: note || '', link: LINK }, user);
    if (yes) N.notify(db, approvers(db, w), { kind: 'REQUEST', title: `Shift swap to approve: ${w.a_name} and ${w.b_name} on ${w.day}`, body: w.reason || '', link: LINK }, user);
    return view(db, user, row(db, w.id), me);
  });
}

/** A manager approves or rejects. On approval the schedule changes, through its own change log. */
function decide(db, user, wid, body = {}) {
  return db.tx(() => {
    const w = row(db, wid);
    if (!canDecide(db, user, w)) throw new AppError(403, 'Only the manager of one of the two, HR or the administrator can approve a swap');
    if (w.status !== 'ACCEPTED') throw conflict(w.status === 'ASKED' ? 'The colleague has not answered yet' : 'This swap was already decided');
    live(w);
    const yes = body.approve === true || body.approve === '1' || body.approve === 1;
    const note = text(body.note, 'Note', 300), t = now();
    if (!yes && !note) throw bad('Write the reason for refusing the swap');
    if (yes) {
      const s = db.prepare('SELECT * FROM schedules WHERE id=?').get(w.schedule_id);
      if (!s || s.status !== 'ACTIVE' || s.draft) throw conflict('This schedule is no longer in use');
      if (!unchanged(db, w, s)) throw conflict('The schedule changed since this swap was asked. Refuse it and ask them to send a new one.');
      const days = [w.day, ...(w.day2 ? [w.day2] : [])].sort();
      const away = leaveClash(db, s, w.job, w.staff_id, w.with_staff_id, days);
      if (away) throw conflict(`${away === w.staff_id ? w.a_name : w.b_name} is on approved leave on a day they would work after this swap`);
      let cur = s;
      for (const d of days) {
        const version = exchangeDay(db, user, cur, w.job, w.staff_id, w.with_staff_id, d, `Shift swap ${w.id}: ${w.a_no} and ${w.b_no}`);
        cur = { ...cur, version };
      }
    }
    db.prepare('UPDATE shift_swaps SET status=?, decided_by=?, decided_at=?, decide_note=?, updated_at=? WHERE id=?').run(yes ? 'APPROVED' : 'REJECTED', user.id, t, note, t, w.id);
    audit(db, user, yes ? 'SHIFT_SWAP_APPROVED' : 'SHIFT_SWAP_REJECTED', 'shift_swaps', w.id, `Shift swap ${w.id}: ${w.a_no} and ${w.b_no} on ${w.day}${w.day2 ? ' and ' + w.day2 : ''} ${yes ? 'approved' : 'rejected'}`, note ? { note } : undefined);
    N.notify(db, [...loginsOf(db, w.staff_id), ...loginsOf(db, w.with_staff_id)], { kind: 'REQUEST',
      title: yes ? `Your shift swap on ${w.day} is approved. The schedule is changed.` : `Your shift swap on ${w.day} was refused by the manager`, body: note || '', link: LINK }, user);
    return view(db, user, row(db, w.id), staffOf(db, user));
  });
}

/** The person who asked takes it back, as long as nothing was decided. */
function cancel(db, user, wid) {
  const me = myStaff(db, user);
  return db.tx(() => {
    const w = row(db, wid);
    if (w.staff_id !== me) throw notFound('Swap not found');
    if (!OPEN.includes(w.status)) throw conflict('This swap was already decided');
    const t = now();
    db.prepare("UPDATE shift_swaps SET status='CANCELLED', updated_at=? WHERE id=?").run(t, w.id);
    N.notify(db, loginsOf(db, w.with_staff_id), { kind: 'REQUEST', title: `${w.a_name} took back the swap on ${w.day}`, body: '', link: LINK }, user);
    return view(db, user, row(db, w.id), me);
  });
}

module.exports = { mine, options, ask, answer, decide, cancel, WINDOW, internal: { canDecide, approvers, memberships } };
