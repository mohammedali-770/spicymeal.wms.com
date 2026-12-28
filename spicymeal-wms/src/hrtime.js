'use strict';
// HR time: clocking in and out, each day judged against the person's scheduled shift, fixes, overtime, leave,
// public holidays and closing a month of attendance before payroll.
const crypto = require('node:crypto');
const S = require('./services');
const H = require('./hr');
const N = require('./notify');
const { putFile, readFile } = require('./filestore');
const { AppError, bad, notFound, conflict, id, audit, now, today, addDays } = S;
const {
  HR, isHr, hrOnly, txt, isDate, reqDay, reqMonth, monthStart, monthEnd, daysBetween, eachDay, weekday, riyadhDay, riyadhTime, at, J,
  staffRow, staffOf, myStaff, loginsOf, managerOf, teamOf, hrUsers, canSeePerson, assertSee, lastId, optTime,
} = H.internal;

const MAX_SELFIE = 1.5e6;
const DAY_MS = 864e5;

// ───────────────────────── the shift a person should work on a day ─────────────────────────
const KIND_TIMES = (rules) => ({ D: [rules.day_start, rules.day_end], N: [rules.eve_start, rules.eve_end], DN: [rules.full_start, rules.full_end], SP: [rules.eve_start, rules.eve_end] });
const KIND_SAY = { D: 'Day', N: 'Evening', DN: 'Full day', SP: 'Support', FIXED: 'Usual hours' };
function rules(db) { return require('./stafffacts').internal.rulesOf(db); }
const profileOf = (db, sid) => db.prepare('SELECT * FROM hr_profiles WHERE staff_id=?').get(sid) || {};
function onSchedule(db, sid, day) {
  return !!db.prepare(`SELECT 1 FROM schedule_people p JOIN schedules s ON s.id=p.schedule_id
    WHERE p.staff_id=? AND s.status='ACTIVE' AND s.draft=0 AND s.start_date<=? AND s.end_date>=?`).get(sid, day, day);
}
/** What the day views of many people need, read once: on Postgres every query is a trip to the database, and a month for the
    whole company used to make tens of thousands of them. Hand it on as pre.bulk (and cache.bulk). */
function loadDays(db, from, to) {
  const group = (rows, key) => { const m = new Map(); for (const r of rows) { const k = key(r); if (m.has(k)) m.get(k).push(r); else m.set(k, [r]); } return m; };
  const reqs = db.prepare("SELECT id, staff_id, kind, data, status FROM hr_requests WHERE kind IN ('LEAVE','OVERTIME') AND status='APPROVED'").all().map((r) => ({ id: r.id, staff_id: r.staff_id, kind: r.kind, ...J(r.data, {}) }));
  return {
    settings: H.settings(db), rules: rules(db),
    staff: new Map(db.prepare('SELECT s.*, b.branch_name FROM staff s LEFT JOIN branches b ON b.id=s.branch_id').all().map((s) => [s.id, s])),
    profiles: new Map(db.prepare('SELECT * FROM hr_profiles').all().map((p) => [p.staff_id, p])),
    holidays: new Map(db.prepare('SELECT day, name FROM hr_holidays WHERE day>=? AND day<=?').all(from, to).map((h) => [h.day, h.name])),
    shifts: group(db.prepare(`SELECT sh.staff_id, sh.day, sh.kind, sh.time_from, sh.time_to, sh.branch_id, sh.workplace, b.branch_name FROM schedule_shifts sh JOIN schedules s ON s.id=sh.schedule_id
      LEFT JOIN branches b ON b.id=sh.branch_id WHERE sh.day>=? AND sh.day<=? AND s.status='ACTIVE' AND s.draft=0 AND sh.kind<>'SB' AND sh.staff_id IS NOT NULL ORDER BY sh.seq`).all(from, to), (r) => `${r.staff_id}|${r.day}`),
    schedules: group(db.prepare(`SELECT p.staff_id, s.start_date, s.end_date FROM schedule_people p JOIN schedules s ON s.id=p.schedule_id
      WHERE p.staff_id IS NOT NULL AND s.status='ACTIVE' AND s.draft=0 AND s.start_date<=? AND s.end_date>=?`).all(to, from), (r) => r.staff_id),
    punches: group(db.prepare('SELECT * FROM hr_punches WHERE day>=? AND day<=? AND void_at IS NULL ORDER BY at, id').all(from, to), (r) => r.staff_id),
    leaves: group(reqs.filter((r) => r.kind === 'LEAVE' && r.start_date <= to && r.end_date >= from), (r) => r.staff_id),
    overtime: group(reqs.filter((r) => r.kind === 'OVERTIME' && r.day >= from && r.day <= to), (r) => r.staff_id),
  };
}
/** [{ kind, from, to, start, end, branch_id, workplace, place }] — start/end are epoch ms; none means a day off or not scheduled. */
function shiftsOf(db, sid, day, cache = {}) {
  const bulk = cache.bulk, r = bulk?.rules || cache.rules || (cache.rules = rules(db)), times = KIND_TIMES(r);
  const rows = bulk ? bulk.shifts.get(`${sid}|${day}`) || [] : db.prepare(`SELECT sh.kind, sh.time_from, sh.time_to, sh.branch_id, sh.workplace, b.branch_name FROM schedule_shifts sh JOIN schedules s ON s.id=sh.schedule_id
    LEFT JOIN branches b ON b.id=sh.branch_id WHERE sh.staff_id=? AND sh.day=? AND s.status='ACTIVE' AND s.draft=0 AND sh.kind<>'SB' ORDER BY sh.seq`).all(sid, day);
  const mk = (kind, from, to, branch_id, workplace, place) => {
    if (!from || !to) return { kind, from: null, to: null, start: null, end: null, branch_id, workplace, place };
    const start = at(day, from); let end = at(day, to);
    if (end <= start) end += DAY_MS; // a night shift ends the next day
    return { kind, from, to, start, end, branch_id, workplace, place };
  };
  if (rows.length) return { scheduled: true, shifts: rows.map((x) => mk(x.kind, x.time_from || times[x.kind]?.[0], x.time_to || times[x.kind]?.[1], x.branch_id, x.workplace, x.branch_name || x.workplace)) };
  if (bulk ? (bulk.schedules.get(sid) || []).some((s) => s.start_date <= day && s.end_date >= day) : onSchedule(db, sid, day)) return { scheduled: true, shifts: [] }; // on a schedule, no shift that day: a day off
  const p = bulk ? bulk.profiles.get(sid) || {} : cache.profile || profileOf(db, sid);
  if (p.work_start && p.work_end) {
    const days = (p.work_days || '0,1,2,3,4,6').split(',').map(Number); // default: Friday off
    if (!days.includes(weekday(day))) return { scheduled: true, shifts: [] };
    const s = bulk?.staff.get(sid) || cache.staff || staffRow(db, sid);
    return { scheduled: true, shifts: [mk('FIXED', p.work_start, p.work_end, s.branch_id, s.branch_id ? null : s.workplace, s.branch_name || s.workplace)] };
  }
  return { scheduled: false, shifts: [] };
}
/** A day's shifts as one: a cashier can work the day at their own branch and the evening at another. */
function daySpan(shifts) {
  const timed = shifts.filter((x) => x.start).sort((a, b) => a.start - b.start);
  if (!timed.length) return shifts[0] ? { ...shifts[0], label: KIND_SAY[shifts[0].kind] || shifts[0].kind, parts: 1 } : null;
  const first = timed[0], last = timed.reduce((a, x) => (x.end > a.end ? x : a));
  const uniq = (l) => [...new Set(l.filter(Boolean))];
  return { ...first, to: last.to, end: last.end, label: uniq(timed.map((x) => KIND_SAY[x.kind] || x.kind)).join(' + '), place: uniq(timed.map((x) => x.place)).join(' + ') || null,
    parts: timed.length, first_end: first.end, last_start: timed[timed.length - 1].start };
}
const shiftOut = (x) => (x ? { kind: x.kind, label: x.label, from: x.from, to: x.to, place: x.place } : null);
// The person's weekly day off, for counting leave in working days.
function isDayOff(db, sid, day, cache = {}) {
  const sh = shiftsOf(db, sid, day, cache);
  if (sh.scheduled) return sh.shifts.length === 0;
  const p = cache.profile || profileOf(db, sid);
  if (p.work_days) return !p.work_days.split(',').map(Number).includes(weekday(day));
  const f = db.prepare('SELECT day_off FROM staff_facts WHERE staff_id=?').get(sid)?.day_off;
  const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  if (f && DAYS.includes(f)) return DAYS[weekday(day)] === f;
  return weekday(day) === 5; // Friday
}
const isHoliday = (db, day) => db.prepare('SELECT name FROM hr_holidays WHERE day=?').get(day)?.name ?? null;

// ───────────────────────── months closed by HR ─────────────────────────
const monthClosed = (db, m) => !!db.prepare('SELECT 1 FROM hr_months WHERE month=? AND closed=1').get(m);
function assertMonthOpen(db, day) {
  const m = String(day).slice(0, 7);
  if (monthClosed(db, m)) throw conflict(`Attendance for ${m} is closed by HR. Ask HR to reopen it first.`);
}

// ───────────────────────── clocking in and out ─────────────────────────
function distanceM(a, b) {
  const R = 6371000, rad = (x) => (x * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat), dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
function sitesFor(db, sid, day) {
  const s = staffRow(db, sid);
  const refs = new Set();
  if (s.branch_id) refs.add(`b${s.branch_id}`); else if (s.workplace) refs.add(`w:${s.workplace}`);
  for (const sh of shiftsOf(db, sid, day).shifts) { if (sh.branch_id) refs.add(`b${sh.branch_id}`); else if (sh.workplace) refs.add(`w:${sh.workplace}`); }
  const out = [];
  for (const ref of refs) {
    const x = ref.startsWith('b') ? db.prepare('SELECT * FROM hr_sites WHERE branch_id=?').get(Number(ref.slice(1))) : db.prepare('SELECT * FROM hr_sites WHERE workplace=?').get(ref.slice(2));
    if (x) out.push(x);
  }
  return { refs: [...refs], sites: out, driver: /driver|سائق/i.test(s.job_title || '') };
}
function openIn(db, sid, beforeMs) {
  const last = db.prepare('SELECT * FROM hr_punches WHERE staff_id=? AND void_at IS NULL AND at<=? ORDER BY at DESC, id DESC LIMIT 1').get(sid, new Date(beforeMs).toISOString());
  return last && last.kind === 'IN' && beforeMs - Date.parse(last.at) < 20 * 3600e3 ? last : null;
}
// The day a clock in belongs to: the Riyadh date, or yesterday when yesterday's night shift is still running.
function dayForIn(db, sid, ms) {
  const d = riyadhDay(new Date(ms).toISOString()), y = addDays(d, -1);
  const ys = shiftsOf(db, sid, y).shifts.find((x) => x.end && x.end > ms && x.end - ms < 12 * 3600e3 && x.start < ms + 3 * 3600e3);
  const ts = shiftsOf(db, sid, d).shifts.find((x) => x.start && Math.abs(x.start - ms) < 6 * 3600e3);
  return ys && !ts ? y : d;
}
function deviceCheck(db, sid, user, body) {
  const key = String(body.device_key || '');
  if (!/^[A-Za-z0-9_-]{16,64}$/.test(key)) throw bad('This phone could not be recognised. Reload the page and try again.');
  const hash = crypto.createHash('sha256').update(key).digest('hex');
  const mine = db.prepare('SELECT * FROM hr_devices WHERE staff_id=? AND device_key=?').get(sid, hash);
  if (mine?.status === 'APPROVED') return mine.id;
  const any = db.prepare("SELECT 1 FROM hr_devices WHERE staff_id=? AND status IN ('APPROVED','REPLACED')").get(sid);
  const label = txt(body.device_label, 'Phone', 80);
  if (user.demo && mine && mine.status !== 'REFUSED') { // a demo login is tried on several devices, with nobody at HR waiting to approve them
    db.prepare("UPDATE hr_devices SET status='APPROVED', decided_at=? WHERE id=?").run(now(), mine.id);
    return mine.id;
  }
  if ((!any || user.demo) && !mine) { // the first phone is approved at once
    return lastId(db.prepare("INSERT INTO hr_devices (staff_id, device_key, label, status, created_at, decided_at) VALUES (?,?,?,'APPROVED',?,?)").run(sid, hash, label, now(), now()));
  }
  if (!mine) {
    db.prepare("INSERT INTO hr_devices (staff_id, device_key, label, status, created_at) VALUES (?,?,?,'PENDING',?)").run(sid, hash, label, now());
    N.notify(db, hrUsers(db), { kind: 'REQUEST', title: `New phone to approve: ${staffRow(db, sid).name}`, link: '#/hr/phones' }, user);
  }
  throw new AppError(403, mine?.status === 'REFUSED' ? 'HR did not approve this phone for clocking in. Use your approved phone or ask HR.' : 'This is a new phone. HR must approve it before you can clock in with it. HR has been told.', { device: 'PENDING' });
}
function selfieFrom(data) {
  if (typeof data !== 'string' || !data) throw bad('Take a selfie to clock in');
  const buf = Buffer.from(data.replace(/^data:[^,]*,/, ''), 'base64');
  const isJpeg = buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  const isPng = buf.length > 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  if (!isJpeg && !isPng) throw bad('The selfie must be a photo from the camera');
  if (buf.length > MAX_SELFIE) throw new AppError(413, 'The selfie is too large');
  return { buf, ext: isJpeg ? 'jpg' : 'png' };
}

/** Clock in or out. body: kind IN|OUT, lat, lng, accuracy, selfie (base64), device_key, device_label, device_time, offline, waited_ms, mocked. */
function punch(db, user, body) {
  const sid = myStaff(db, user);
  const s = staffRow(db, sid);
  if (s.status !== 'ACTIVE') throw new AppError(403, 'Only current staff can clock in');
  const kind = body.kind === 'OUT' ? 'OUT' : body.kind === 'IN' ? 'IN' : null;
  if (!kind) throw bad('Clock in or clock out?');
  const devId = deviceCheck(db, sid, user, body);
  // time: always the server's. The phone's clock (device_time) can be changed by anyone, so it is only kept to look at.
  // A punch pressed with no internet says how long it waited, measured by a counter that changing the clock does not move.
  let ms = Date.now(), late = 0;
  if (body.offline) {
    const waited = body.waited_ms;
    if (typeof waited !== 'number' || !(waited >= 0 && waited <= 72 * 3600e3)) throw bad('The real time of this punch could not be confirmed, so it was not saved. Ask for a fix in My attendance.');
    ms -= Math.round(waited); late = 1;
  }
  const iso = new Date(ms).toISOString();
  const newest = () => db.prepare('SELECT MAX(id) AS n FROM hr_punches WHERE staff_id=?').get(sid).n, seen = newest();
  const open = openIn(db, sid, ms);
  if (kind === 'IN' && open) throw conflict(`You are already clocked in since ${riyadhTime(open.at)}. Clock out first.`);
  if (kind === 'OUT' && !open) throw conflict('You are not clocked in. If you forgot to clock in, ask for a fix.');
  const day = kind === 'IN' ? dayForIn(db, sid, ms) : open.day;
  assertMonthOpen(db, day);
  // location
  const lat = Number(body.lat), lng = Number(body.lng), acc = Number(body.accuracy) || null;
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) throw bad('Your location is needed to clock in. Allow location for this app and try again.');
  const p = profileOf(db, sid), here = { lat, lng };
  const { sites, driver } = sitesFor(db, sid, day);
  const pool = kind === 'OUT' && driver ? db.prepare('SELECT * FROM hr_sites').all() : sites;
  const flags = [];
  let best = null;
  for (const x of pool) { const d = distanceM(here, x); if (!best || d - x.radius_m < best.d - best.site.radius_m) best = { site: x, d }; }
  if (!pool.length) flags.push('NO_PIN');
  else if (best.d - Math.min(acc || 0, 50) > best.site.radius_m) {
    if (p.geo_free) flags.push('AWAY');
    else throw new AppError(403, `You are about ${Math.round(best.d)} m from your workplace. Clock in within ${best.site.radius_m} m, or ask your manager for a manual punch with the reason.`, { distance_m: Math.round(best.d), radius_m: best.site.radius_m });
  }
  if (acc && acc > 100) flags.push('LOW_ACCURACY');
  if (body.mocked === true) flags.push('MOCK_LOCATION');
  if (late) flags.push('SENT_LATE');
  const selfie = selfieFrom(body.selfie);
  const name = `hr-selfie-${sid}-${crypto.randomBytes(8).toString('hex')}.${selfie.ext}`;
  putFile(db, name, selfie.buf);
  const pid = db.tx(() => {
    if (newest() !== seen) { // another press was saved while this one was being checked: two at the same moment make one punch
      const still = openIn(db, sid, Date.now());
      if (kind === 'IN' && still) throw conflict(`You are already clocked in since ${riyadhTime(still.at)}. Clock out first.`);
      if (kind === 'OUT' && !still) throw conflict('You are not clocked in. If you forgot to clock in, ask for a fix.');
    }
    assertMonthOpen(db, day);
    const x = lastId(db.prepare(`INSERT INTO hr_punches (staff_id, kind, at, day, source, device_time, sent_late, lat, lng, accuracy_m, distance_m, site_id, selfie, flags, created_by, created_at)
      VALUES (?,?,?,?,'APP',?,?,?,?,?,?,?,?,?,?,?)`).run(sid, kind, iso, day, body.device_time ? String(body.device_time).slice(0, 40) : null, late, lat, lng, acc, best ? Math.round(best.d) : null, best?.site.id ?? null, name, flags.join(',') || null, user.id, now()));
    if (kind === 'OUT') autoOvertime(db, user, sid, day);
    return x;
  });
  void devId;
  return { id: pid, kind, at: iso, day, flags, distance_m: best ? Math.round(best.d) : null, today: dayView(db, sid, day) };
}

// Extra time over the setting after the shift, or work on a day off, asks the manager for overtime by itself.
function autoOvertime(db, user, sid, day) {
  const st = H.settings(db), v = dayView(db, sid, day);
  const minutes = v.shift ? v.extra_min : v.worked_min;
  if (!minutes || (v.shift && minutes < st.extra_min)) return null;
  const has = db.prepare("SELECT 1 FROM hr_requests WHERE kind='OVERTIME' AND staff_id=? AND status NOT IN ('CANCELLED','REFUSED') AND data LIKE ?").get(sid, `%"day":"${day}"%`);
  if (has) return null;
  return H.newRequest(db, user, 'OVERTIME', sid, { day, minutes, auto: true, why: v.shift ? 'EXTRA' : v.holiday ? 'HOLIDAY' : 'DAY_OFF' },
    v.shift ? `Worked ${minutes} minutes after the shift` : `Worked ${minutes} minutes on a ${v.holiday ? 'public holiday' : 'day off'}`);
}

// ───────────────────────── one day of one person ─────────────────────────
function punchesOf(db, sid, from, to) {
  return db.prepare('SELECT * FROM hr_punches WHERE staff_id=? AND day>=? AND day<=? AND void_at IS NULL ORDER BY at, id').all(sid, from, to);
}
function leavesOf(db, sid, from, to) {
  return db.prepare("SELECT r.id, r.data, r.status FROM hr_requests r WHERE r.kind='LEAVE' AND r.staff_id=? AND r.status='APPROVED'").all(sid)
    .map((r) => ({ id: r.id, ...J(r.data, {}) })).filter((l) => l.start_date <= to && l.end_date >= from);
}
/** How a day went: { day, shift, in, out, worked_min, late_min, early_min, extra_min, status: [...], leave, holiday } */
function dayView(db, sid, day, pre = {}) {
  const st = pre.settings || H.settings(db);
  const t = pre.now || Date.now();
  const sh = shiftsOf(db, sid, day, pre.cache || {});
  const shift = daySpan(sh.shifts);
  const ps = pre.punches ? pre.punches.filter((x) => x.day === day) : punchesOf(db, sid, day, day);
  const ins = ps.filter((x) => x.kind === 'IN'), outs = ps.filter((x) => x.kind === 'OUT');
  const first = ins[0] || null, last = outs[outs.length - 1] || null;
  // worked time: each IN up to the next OUT
  let worked = 0, openSince = null;
  for (const x of ps) {
    if (x.kind === 'IN') { if (openSince === null) openSince = Date.parse(x.at); }
    else if (openSince !== null) { worked += Date.parse(x.at) - openSince; openSince = null; }
  }
  const leave = (pre.leaves || leavesOf(db, sid, day, day)).find((l) => l.start_date <= day && l.end_date >= day) || null;
  const holiday = pre.holidays ? pre.holidays.get(day) ?? null : isHoliday(db, day);
  const out = { day, scheduled: sh.scheduled, shift: shiftOut(shift),
    in: first ? riyadhTime(first.at) : null, out: last ? riyadhTime(last.at) : null, worked_min: Math.round(worked / 60e3), late_min: 0, early_min: 0, extra_min: 0,
    status: [], leave: leave ? { id: leave.id, type: leave.type_name || leave.type_code, code: leave.type_code } : null, holiday, flags: [...new Set(ps.flatMap((x) => (x.flags ? x.flags.split(',') : [])))], punches: ps.length };
  if (leave) out.status.push('LEAVE');
  else if (holiday && !ps.length) out.status.push('HOLIDAY');
  if (shift && shift.start && !leave && !(holiday && !ps.length)) {
    if (first) {
      const lateMs = Date.parse(first.at) - shift.start;
      if (lateMs > st.grace_min * 60e3) { out.late_min = Math.round(lateMs / 60e3); out.status.push('LATE'); } else out.status.push('ON_TIME');
      const lastMs = last ? Date.parse(last.at) : 0;
      if (last && lastMs > Date.parse(first.at)) {
        // two shifts: between them the day is judged by the end of the first one, and someone clocked in has not left
        const between = shift.parts > 1 && lastMs <= shift.last_start + st.grace_min * 60e3 && (openSince !== null || t < shift.last_start + st.grace_min * 60e3);
        const early = (between ? shift.first_end : shift.end) - lastMs;
        if (early > st.early_min * 60e3 && !(shift.parts > 1 && openSince !== null)) { out.early_min = Math.round(early / 60e3); out.status.push('LEFT_EARLY'); }
        // the hours of a second shift are extra time too: they reach the manager as overtime, as before
        const extra = shift.parts > 1 ? ps.reduce((a, x, i) => (x.kind === 'OUT' && i && ps[i - 1].kind === 'IN' ? a + Math.max(0, Date.parse(x.at) - Math.max(Date.parse(ps[i - 1].at), shift.first_end)) : a), 0) : lastMs - shift.end;
        if (extra > st.extra_min * 60e3) { out.extra_min = Math.round(extra / 60e3); out.status.push('EXTRA'); }
      }
      if (openSince !== null && t > shift.end + st.missing_after_h * 3600e3) out.status.push('MISSING_PUNCH');
      if (openSince !== null && !out.status.includes('MISSING_PUNCH')) out.status.push('IN_NOW');
    } else if (t > shift.start + st.grace_min * 60e3) {
      out.status.push(t > shift.end ? 'ABSENT' : 'NOT_IN_YET');
    } else out.status.push('UPCOMING');
  } else if (!shift && ps.length && !leave) out.status.push(holiday ? 'HOLIDAY_WORKED' : 'DAY_OFF_WORKED');
  else if (!shift && !leave && !holiday) out.status.push(sh.scheduled ? 'DAY_OFF' : 'NOT_SCHEDULED');
  if (shift && !shift.start && !leave) out.status.push('NO_TIMES');
  if (out.flags.includes('SENT_LATE')) out.status.push('SENT_LATE');
  return out;
}

const preOf = (bulk, sid) => ({ settings: bulk.settings, holidays: bulk.holidays, punches: bulk.punches.get(sid) || [], leaves: bulk.leaves.get(sid) || [], cache: { bulk } });
function overtimeOf(db, sid, from, to, bulk = null) {
  if (bulk) return (bulk.overtime.get(sid) || []).filter((d) => d.day >= from && d.day <= to);
  return db.prepare("SELECT data FROM hr_requests WHERE kind='OVERTIME' AND staff_id=? AND status='APPROVED'").all(sid).map((r) => J(r.data, {})).filter((d) => d.day >= from && d.day <= to);
}
function monthView(db, sid, month, bulk = null, until = null) {
  const from = monthStart(month), end = monthEnd(month), to = until && until < end ? until : end;
  const pre = bulk ? preOf(bulk, sid) : { settings: H.settings(db), punches: punchesOf(db, sid, from, to), leaves: leavesOf(db, sid, from, to),
    holidays: new Map(db.prepare('SELECT day, name FROM hr_holidays WHERE day>=? AND day<=?').all(from, to).map((h) => [h.day, h.name])), cache: {} };
  const t = today();
  const days = eachDay(from, to).filter((d) => d <= t).map((d) => dayView(db, sid, d, pre));
  const ot = overtimeOf(db, sid, from, to, bulk);
  const has = (d, k) => d.status.includes(k);
  return {
    month, days,
    totals: {
      worked_min: days.reduce((a, d) => a + d.worked_min, 0),
      late_min: days.reduce((a, d) => a + d.late_min, 0),
      late_days: days.filter((d) => has(d, 'LATE')).length,
      early_days: days.filter((d) => has(d, 'LEFT_EARLY')).length,
      absent_days: days.filter((d) => has(d, 'ABSENT')).length,
      missing_punch: days.filter((d) => has(d, 'MISSING_PUNCH')).length,
      leave_days: days.filter((d) => has(d, 'LEAVE')).length,
      overtime_min: ot.reduce((a, d) => a + (d.minutes_ok || 0), 0),
    },
    closed: bulk ? undefined : monthClosed(db, month),
  };
}
function myAttendance(db, user, { month, staff_id } = {}) {
  const sid = staff_id ? id(staff_id, 'person') : myStaff(db, user);
  assertSee(db, user, sid);
  const m = month ? reqMonth(month) : today().slice(0, 7);
  const photo = H.internal.maySeePhoto(db, user, sid) ? H.internal.hasPhoto(db, sid) : null;
  return { staff: { id: sid, name: staffRow(db, sid).name, staff_no: staffRow(db, sid).staff_no, photo_at: photo }, ...monthView(db, sid, m) };
}
// Today: the person's shift, whether they are in, and the place they can clock in at.
function myToday(db, user) {
  const sid = myStaff(db, user), d = today();
  const v = dayView(db, sid, d);
  const open = openIn(db, sid, Date.now());
  const { sites } = sitesFor(db, sid, open ? open.day : d);
  const devs = db.prepare("SELECT status FROM hr_devices WHERE staff_id=? ORDER BY id DESC LIMIT 1").get(sid);
  return { staff: { id: sid, name: staffRow(db, sid).name }, today: v, clocked_in: open ? { since: riyadhTime(open.at), day: open.day } : null,
    sites: sites.map((x) => ({ lat: x.lat, lng: x.lng, radius_m: x.radius_m })), geo_free: !!profileOf(db, sid).geo_free, device: devs?.status ?? null,
    next: eachDay(d, addDays(d, 13)).map((x) => { const sh = shiftsOf(db, sid, x); const f = daySpan(sh.shifts); return { day: x, shift: shiftOut(f), off: sh.scheduled && !f, holiday: isHoliday(db, x) }; }) };
}
// Who is in, late, absent or on leave today: HR sees everyone, a manager their team.
function board(db, user, { day, place } = {}) {
  const d = day ? reqDay(day, 'day') : today();
  let ids;
  if (H.internal.canReadFiles(user)) ids = db.prepare("SELECT id FROM staff WHERE status='ACTIVE'").all().map((r) => r.id);
  else { const me = myStaff(db, user); ids = teamOf(db, me); }
  const rows = [];
  const bulk = loadDays(db, d, d);
  for (const sid of ids) {
    const s = bulk.staff.get(sid);
    const pl = s.branch_id ? `b${s.branch_id}` : s.workplace ? `w:${s.workplace}` : '';
    if (place && pl !== place) continue;
    const v = dayView(db, sid, d, preOf(bulk, sid));
    rows.push({ staff_id: sid, staff_no: s.staff_no, name: s.name, job_title: s.job_title, place: s.branch_name || s.workplace, ...v });
  }
  const count = (k) => rows.filter((r) => r.status.includes(k)).length;
  return { day: d, rows, totals: { scheduled: rows.filter((r) => r.shift).length, in: rows.filter((r) => r.in).length, late: count('LATE'), absent: count('ABSENT'), not_in_yet: count('NOT_IN_YET'), leave: count('LEAVE'), missing: count('MISSING_PUNCH') } };
}
function getSelfie(db, user, punchId) {
  const p = db.prepare('SELECT * FROM hr_punches WHERE id=?').get(id(punchId, 'punch'));
  if (!p || !p.selfie) throw notFound('Not found');
  // the selfie is for HR and the person's manager only
  if (!isHr(user) && !H.internal.isManagerOf(db, user, p.staff_id) && staffOf(db, user) !== p.staff_id) throw notFound('Not found');
  const f = readFile(db, p.selfie);
  if (!f) throw notFound('Not found');
  return { ...f, mime: p.selfie.endsWith('.png') ? 'image/png' : 'image/jpeg' };
}
function dayPunches(db, user, { staff_id, day }) {
  const sid = id(staff_id, 'person');
  assertSee(db, user, sid);
  const d = reqDay(day, 'day');
  return db.prepare('SELECT p.id, p.kind, p.at, p.source, p.sent_late, p.distance_m, p.accuracy_m, p.flags, p.void_at, p.void_reason, p.selfie IS NOT NULL AS has_selfie FROM hr_punches p WHERE p.staff_id=? AND p.day=? ORDER BY p.at, p.id').all(sid, d)
    .map((x) => ({ ...x, time: riyadhTime(x.at), has_selfie: !!x.has_selfie }));
}

// ───────────────────────── fixes ─────────────────────────
// The employee (within the set days) or their manager asks; manager then HR approve; the approved times become punches.
function askFix(db, user, body) {
  const me = staffOf(db, user);
  const sid = body.staff_id ? id(body.staff_id, 'person') : myStaff(db, user);
  const self = sid === me;
  if (!self && !H.internal.isManagerOf(db, user, sid) && !isHr(user)) throw notFound('Not found');
  const day = reqDay(body.day, 'day'), t = today();
  if (day > t) throw bad('A fix is for a day that has passed or today');
  if (self && daysBetween(day, t) > H.settings(db).fix_days) throw bad(`A fix can be asked for within ${H.settings(db).fix_days} days. Ask your manager.`);
  assertMonthOpen(db, day);
  const inT = optTime(body.in_time, 'clock in time'), outT = optTime(body.out_time, 'clock out time');
  const voidId = body.void_punch_id ? id(body.void_punch_id, 'punch') : null;
  if (!inT && !outT && !voidId) throw bad('Give the right clock in or clock out time');
  if (voidId && !db.prepare('SELECT 1 FROM hr_punches WHERE id=? AND staff_id=? AND day=? AND void_at IS NULL').get(voidId, sid, day)) throw bad('That punch is not on this day');
  const reason = txt(body.reason, 'Reason', 300, true);
  if (db.prepare("SELECT 1 FROM hr_requests WHERE kind='FIX' AND staff_id=? AND status IN ('MANAGER','HR') AND data LIKE ?").get(sid, `%"day":"${day}"%`)) throw conflict('A fix for this day is already waiting');
  const rid = H.newRequest(db, user, 'FIX', sid, { day, in_time: inT, out_time: outT, void_punch_id: voidId }, reason);
  return { id: rid };
}
function applyFix(db, user, r, data) {
  assertMonthOpen(db, data.day);
  const sid = r.staff_id;
  if (data.void_punch_id) db.prepare('UPDATE hr_punches SET void_at=?, void_by=?, void_reason=? WHERE id=? AND staff_id=? AND void_at IS NULL').run(now(), user.id, `Fix #${r.id}: ${r.reason}`, data.void_punch_id, sid);
  const ins = db.prepare("INSERT INTO hr_punches (staff_id, kind, at, day, source, fix_id, created_by, created_at) VALUES (?,?,?,?,'FIX',?,?,?)");
  let inMs = null;
  if (data.in_time) { inMs = at(data.day, data.in_time); ins.run(sid, 'IN', new Date(inMs).toISOString(), data.day, r.id, user.id, now()); }
  if (data.out_time) {
    let outMs = at(data.day, data.out_time);
    const ref = inMs ?? Date.parse(db.prepare("SELECT at FROM hr_punches WHERE staff_id=? AND day=? AND kind='IN' AND void_at IS NULL ORDER BY at LIMIT 1").get(sid, data.day)?.at || '');
    if (Number.isFinite(ref) && outMs <= ref) outMs += DAY_MS; // out after midnight
    ins.run(sid, 'OUT', new Date(outMs).toISOString(), data.day, r.id, user.id, now());
  }
}

// ───────────────────────── overtime planned by a manager ─────────────────────────
function planOvertime(db, user, body) {
  const sid = id(body.staff_id, 'person');
  if (!H.internal.isManagerOf(db, user, sid) && !isHr(user)) throw new AppError(403, 'Only the person’s manager or HR can plan overtime');
  const day = reqDay(body.day, 'day');
  assertMonthOpen(db, day);
  const minutes = Number(body.minutes);
  if (!Number.isInteger(minutes) || minutes < 15 || minutes > 12 * 60) throw bad('Overtime: 15 minutes to 12 hours');
  const reason = txt(body.reason, 'Reason', 300, true);
  const rid = H.newRequest(db, user, 'OVERTIME', sid, { day, minutes, planned: true }, reason);
  return { id: rid, warning: otWarning(db, sid, day.slice(0, 7), minutes) };
}
function otWarning(db, sid, month, adding = 0) {
  const cap = H.settings(db).ot_cap_h * 60;
  const used = db.prepare("SELECT data FROM hr_requests WHERE kind='OVERTIME' AND staff_id=? AND status IN ('MANAGER','HR','APPROVED')").all(sid).map((r) => J(r.data, {}))
    .filter((d) => String(d.day).slice(0, 7) === month).reduce((a, d) => a + (d.minutes_ok ?? d.minutes ?? 0), 0);
  return used + adding > cap ? `This takes ${month} to ${Math.round((used + adding) / 6) / 10} hours of overtime, over the ${cap / 60}-hour limit` : null;
}

// ───────────────────────── leave ─────────────────────────
function leaveTypes(db, user) {
  void user;
  return db.prepare('SELECT * FROM hr_leave_types ORDER BY sort, id').all().map((t) => ({ ...t, needs_doc: !!t.needs_doc, active: !!t.active }));
}
function saveLeaveType(db, user, tidRaw, b) {
  hrOnly(user);
  const cur = tidRaw ? db.prepare('SELECT * FROM hr_leave_types WHERE id=?').get(id(tidRaw, 'leave type')) : null;
  if (tidRaw && !cur) throw notFound('Not found');
  const int = (v, f, lo, hi, def = null) => { if (v === undefined) return def; if (v === '' || v === null) return null; const n = Number(v); if (!Number.isInteger(n) || n < lo || n > hi) throw bad(`${f}: ${lo} to ${hi}`); return n; };
  const o = {
    code: cur ? cur.code : (txt(b.code, 'Code', 20, true).toUpperCase().replace(/[^A-Z0-9_]/g, '_')),
    name: b.name !== undefined ? txt(b.name, 'Name', 60, true) : cur.name,
    name_ar: b.name_ar !== undefined ? txt(b.name_ar, 'Arabic name', 60) : cur?.name_ar ?? null,
    days: int(b.days, 'Days', 0, 366, cur?.days ?? 0) ?? 0,
    days_after5: int(b.days_after5, 'Days after 5 years', 0, 366, cur?.days_after5 ?? null),
    per: b.per !== undefined ? (['YEAR', 'EVENT', 'ONCE'].includes(b.per) ? b.per : (() => { throw bad('Invalid period'); })()) : cur?.per ?? 'YEAR',
    pay: b.pay !== undefined ? (['FULL', 'UNPAID', 'SICK'].includes(b.pay) ? b.pay : (() => { throw bad('Invalid pay'); })()) : cur?.pay ?? 'FULL',
    counts: b.counts !== undefined ? (['WORK', 'CAL'].includes(b.counts) ? b.counts : (() => { throw bad('Invalid counting'); })()) : cur?.counts ?? 'WORK',
    needs_doc: b.needs_doc !== undefined ? (b.needs_doc ? 1 : 0) : cur?.needs_doc ?? 0,
    min_service_months: int(b.min_service_months, 'Months of service', 0, 600, cur?.min_service_months ?? 0) ?? 0,
    gender: b.gender !== undefined ? (b.gender === 'M' || b.gender === 'F' ? b.gender : null) : cur?.gender ?? null,
    carry_max: int(b.carry_max, 'Days carried over', 0, 366, cur?.carry_max ?? null),
    active: b.active !== undefined ? (b.active ? 1 : 0) : cur?.active ?? 1,
  };
  if (!cur && db.prepare('SELECT 1 FROM hr_leave_types WHERE code=?').get(o.code)) throw conflict('That code is used');
  if (cur) db.prepare('UPDATE hr_leave_types SET name=?, name_ar=?, days=?, days_after5=?, per=?, pay=?, counts=?, needs_doc=?, min_service_months=?, gender=?, carry_max=?, active=?, updated_by=?, updated_at=? WHERE id=?')
    .run(o.name, o.name_ar, o.days, o.days_after5, o.per, o.pay, o.counts, o.needs_doc, o.min_service_months, o.gender, o.carry_max, o.active, user.id, now(), cur.id);
  else db.prepare('INSERT INTO hr_leave_types (code, name, name_ar, days, days_after5, per, pay, counts, needs_doc, min_service_months, gender, carry_max, active, sort, updated_by, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
    .run(o.code, o.name, o.name_ar, o.days, o.days_after5, o.per, o.pay, o.counts, o.needs_doc, o.min_service_months, o.gender, o.carry_max, o.active, 100, user.id, now());
  audit(db, user, 'HR_LEAVE_TYPE', 'hr', null, `Leave type ${o.code} ${cur ? 'changed' : 'added'}`);
  return { ok: true };
}
function countDays(db, sid, type, from, to) {
  if (type.counts === 'CAL') return daysBetween(from, to) + 1;
  const cache = {}; let n = 0;
  for (const d of eachDay(from, to)) if (!isHoliday(db, d) && !isDayOff(db, sid, d, cache)) n++;
  return n;
}
const serviceStart = (db, sid) => profileOf(db, sid).start_date || null;
function yearsOn(start, day) { return start ? daysBetween(start, day) / 365 : 0; }
// The service year a day falls in: [anniversary, next anniversary)
function serviceYear(start, day) {
  let y = Number(day.slice(0, 4)), a = `${y}${start.slice(4)}`;
  if (!isDate(a)) a = `${y}-02-28`;
  if (a > day) { y--; a = `${y}${start.slice(4)}`; if (!isDate(a)) a = `${y}-02-28`; }
  return [a, addDays(`${y + 1}${start.slice(4)}`.replace(/-02-29$/, '-02-28'), -1)];
}
function leaveRequests(db, sid, typeId, statuses = ['APPROVED']) {
  return db.prepare(`SELECT id, status, data FROM hr_requests WHERE kind='LEAVE' AND staff_id=? AND status IN (${statuses.map(() => '?').join(',')})`).all(sid, ...statuses)
    .map((r) => ({ id: r.id, status: r.status, ...J(r.data, {}) })).filter((l) => l.type_id === typeId);
}
/** The most unused days of a leave type that go on into the next service year (null: no limit). */
const carryMax = (db, type) => type.carry_max ?? (type.code === 'ANNUAL' ? H.settings(db).carry_max_days : null);
/** What the person has of one leave type on a day.
 *  At each new service year only carryMax days go on. The days above it are not lost: the law keeps earned leave due until it is
 *  taken or paid when the person leaves. They are kept apart (over_carry), out of what the person can ask for by themselves; HR can
 *  still grant them, and the final settlement pays them. balance = everything still due; available = what can be asked for. */
function balanceOf(db, sid, type, day, exclude = null) {
  const start = serviceStart(db, sid);
  const taken = leaveRequests(db, sid, type.id, ['APPROVED']).filter((l) => l.id !== exclude);
  const pending = leaveRequests(db, sid, type.id, ['MANAGER', 'HR']).filter((l) => l.id !== exclude);
  const sum = (a) => a.reduce((x, l) => x + (l.days || 0), 0);
  if (type.per === 'YEAR' && type.pay !== 'SICK') {
    const op = db.prepare('SELECT * FROM hr_leave_opening WHERE staff_id=? AND type_id=?').get(sid, type.id);
    const base = op ? op.as_of : start;
    if (!base) return { known: false, note: 'The start date is not in the file yet' };
    // earned a little every day: the yearly days ÷ 365, at the higher rate after 5 years
    const five = start ? addDays(start, Math.round(5 * 365.25)) : null;
    const hi = type.days_after5 ?? type.days;
    const earnedIn = (from, to) => {
      if (to <= from) return 0;
      const lowEnd = five && five < to ? (five > from ? five : from) : to;
      return (daysBetween(from, lowEnd) * type.days + daysBetween(lowEnd, to) * hi) / 365;
    };
    const earned = earnedIn(base, day);
    const used = sum(taken.filter((l) => l.start_date >= base)), wait = sum(pending.filter((l) => l.start_date >= base));
    const balance = (op ? op.days : 0) + earned - used;
    // year by year: what is above the limit at the end of a service year is set apart; leave granted beyond the rest uses it up
    const cap = carryMax(db, type);
    let usable = op ? op.days : 0, apart = 0, at = base;
    const step = (to, last) => {
      usable += earnedIn(at, to) - sum(taken.filter((l) => l.start_date >= at && (last || l.start_date < to)));
      if (usable < 0 && apart > 0) { const n = Math.min(apart, -usable); apart -= n; usable += n; }
      at = to;
    };
    if (start && cap != null) {
      for (let y = addDays(serviceYear(start, base)[1], 1); y <= day; y = addDays(serviceYear(start, y)[1], 1)) {
        step(y, false);
        if (usable > cap) { apart += usable - cap; usable = cap; }
      }
    }
    step(day, true);
    return { known: true, per: 'YEAR', yearly: yearsOn(start, day) >= 5 ? type.days_after5 ?? type.days : type.days, opening: op ? op.days : 0, since: base, earned: Math.round(earned * 100) / 100, used, pending: wait, balance: Math.round(balance * 100) / 100, available: Math.round((usable - wait) * 100) / 100,
      over_carry: Math.round(apart * 100) / 100, carry_max: cap };
  }
  if (type.pay === 'SICK') {
    if (!start) return { known: false, note: 'The start date is not in the file yet' };
    const [a, b] = serviceYear(start, day);
    const used = sum(taken.filter((l) => l.start_date >= a && l.start_date <= b));
    return { known: true, per: 'YEAR', year_from: a, year_to: b, used, pending: sum(pending.filter((l) => l.start_date >= a && l.start_date <= b)), limit: type.days, available: Math.max(0, type.days - used) };
  }
  if (type.per === 'ONCE') return { known: true, per: 'ONCE', used_before: taken.length > 0, max_days: type.days };
  return { known: true, per: 'EVENT', max_days: type.days || null };
}
// The sick-leave days of a request at full pay, 75% and unpaid, by the Labor Law tiers (30 / 60 / 30 in a service year).
function sickTiers(db, sid, req) {
  const type = db.prepare('SELECT * FROM hr_leave_types WHERE id=?').get(req.type_id);
  const start = serviceStart(db, sid);
  const [a, b] = start ? serviceYear(start, req.start_date) : [req.start_date, req.start_date];
  const before = leaveRequests(db, sid, type.id, ['APPROVED']).filter((l) => l.id !== req.id && l.start_date >= a && l.start_date <= b && l.start_date < req.start_date).reduce((x, l) => x + l.days, 0);
  const out = {};
  eachDay(req.start_date, req.end_date).forEach((d, i) => { const n = before + i + 1; out[d] = n <= 30 ? 'FULL' : n <= 90 ? 'P75' : 'UNPAID'; });
  return out;
}
function validateLeave(db, sid, data, excludeId, byHr = false) {
  const type = db.prepare('SELECT * FROM hr_leave_types WHERE id=?').get(data.type_id);
  if (!type || !type.active) throw bad('Choose a leave type');
  const p = profileOf(db, sid);
  if (type.gender && p.gender && p.gender !== type.gender) throw bad(`${type.name} is not for this person`);
  const start = serviceStart(db, sid);
  if (type.min_service_months && (!start || daysBetween(start, data.start_date) < type.min_service_months * 30.4)) throw bad(`${type.name} needs ${type.min_service_months} months of service`);
  const clash = db.prepare("SELECT id, data FROM hr_requests WHERE kind='LEAVE' AND staff_id=? AND status IN ('MANAGER','HR','APPROVED')").all(sid)
    .map((r) => ({ id: r.id, ...J(r.data, {}) })).find((l) => l.id !== excludeId && l.start_date <= data.end_date && l.end_date >= data.start_date);
  if (clash) throw conflict(`These dates overlap leave already asked for (#${clash.id}, ${clash.start_date} to ${clash.end_date})`);
  const bal = balanceOf(db, sid, type, data.start_date, excludeId);
  if (type.per === 'YEAR' && type.pay !== 'SICK' && bal.known) {
    const most = byHr ? Math.round((bal.available + bal.over_carry) * 100) / 100 : bal.available; // HR can grant the days above the carry-over limit
    if (data.days > most + 0.0001) throw bad(`Only ${most} days of ${type.name.toLowerCase()} are available on ${data.start_date}${!byHr && bal.over_carry ? `. ${bal.over_carry} more are above the carry-over limit: ask HR` : ''}`);
  }
  if (type.pay === 'SICK' && bal.known && data.days > bal.available) throw bad(`Only ${bal.available} days of sick leave are left in this service year`);
  if (type.per === 'ONCE' && bal.used_before) throw bad(`${type.name} can be taken once`);
  if ((type.per === 'EVENT' || type.per === 'ONCE') && type.days && data.days > type.days) throw bad(`${type.name} is at most ${type.days} days`);
  return { type, balance: bal };
}
function askLeave(db, user, body) {
  const sid = body.staff_id ? id(body.staff_id, 'person') : myStaff(db, user);
  if (staffOf(db, user) !== sid && !isHr(user)) throw notFound('Not found');
  const from = reqDay(body.start_date, 'first day'), to = reqDay(body.end_date, 'last day');
  if (to < from) throw bad('The last day is before the first day');
  if (daysBetween(from, to) > 366) throw bad('Leave is at most a year at a time');
  const type = db.prepare('SELECT * FROM hr_leave_types WHERE id=?').get(id(body.type_id, 'leave type'));
  if (!type) throw bad('Choose a leave type');
  const days = countDays(db, sid, type, from, to);
  if (!days) throw bad('These dates are all days off or public holidays');
  let doc = null;
  if (body.data) {
    const f = require('./hr').addDocument; void f;
    const buf = Buffer.from(String(body.data).replace(/^data:[^,]*,/, ''), 'base64');
    const type2 = buf.subarray(0, 5).toString('latin1') === '%PDF-' ? 'pdf' : buf[0] === 0xff && buf[1] === 0xd8 ? 'jpg' : buf.length > 8 && buf[0] === 0x89 && buf[1] === 0x50 ? 'png' : null;
    if (!type2) throw bad('Attach a PDF, JPEG or PNG');
    if (buf.length > 3e6) throw new AppError(413, 'The file is too large (at most 3 MB)'); // under Vercel's 4.5 MB request limit once base64
    doc = `hr-leave-${sid}-${crypto.randomBytes(8).toString('hex')}.${type2}`;
    putFile(db, doc, buf);
  }
  if (type.needs_doc && !doc && type.pay === 'SICK') throw bad('Attach the medical report');
  const data = { type_id: type.id, type_code: type.code, type_name: type.name, start_date: from, end_date: to, days, doc, doc_needed: !!type.needs_doc };
  validateLeave(db, sid, data, null, isHr(user) && staffOf(db, user) !== sid);
  if (from < today()) assertMonthOpen(db, from);
  const reason = txt(body.reason, 'Note', 300);
  const rid = H.newRequest(db, user, 'LEAVE', sid, data, reason);
  return { id: rid, days, warning: staffingWarning(db, sid, from, to) };
}
// at HR's approval
function checkLeave(db, sid, data, rid) { validateLeave(db, sid, data, rid, true); }
// Is the branch left with fewer people than it needs on any of these days?
function staffingWarning(db, sid, from, to) {
  const s = staffRow(db, sid);
  if (!s.branch_id) return null;
  const pf = db.prepare('SELECT needs FROM place_facts WHERE branch_id=?').get(s.branch_id);
  const needs = J(pf?.needs, {});
  const need = Object.values(needs).reduce((a, v) => a + (Number(typeof v === 'object' ? v?.day ?? 0 : v) || 0), 0);
  if (!need) return null;
  const people = db.prepare("SELECT id FROM staff WHERE branch_id=? AND status='ACTIVE'").all(s.branch_id).map((r) => r.id);
  for (const d of eachDay(from, to > addDays(from, 30) ? addDays(from, 30) : to)) {
    const away = people.filter((x) => x !== sid && leavesOf(db, x, d, d).length).length + 1;
    if (people.length - away < need) return `On ${d}, ${s.branch_name} would have ${people.length - away} people for ${need} needed`;
  }
  return null;
}
function myLeave(db, user, { staff_id } = {}) {
  const sid = staff_id ? id(staff_id, 'person') : myStaff(db, user);
  assertSee(db, user, sid);
  const d = today();
  const p = profileOf(db, sid);
  const types = leaveTypes(db, user).filter((t) => t.active && (!t.gender || !p.gender || t.gender === p.gender));
  return {
    staff: { id: sid, name: staffRow(db, sid).name },
    balances: types.map((t) => ({ type: t, ...balanceOf(db, sid, t, d) })),
    requests: db.prepare("SELECT * FROM hr_requests WHERE kind='LEAVE' AND staff_id=? ORDER BY id DESC LIMIT 200").all(sid).map((r) => ({ id: r.id, status: r.status, ...J(r.data, {}), reason: r.reason, created_at: r.created_at })),
  };
}
function leaveContext(db, r) {
  const data = J(r.data, {});
  const type = db.prepare('SELECT * FROM hr_leave_types WHERE id=?').get(data.type_id);
  const bal = type ? balanceOf(db, r.staff_id, type, data.start_date, r.id) : null;
  const team = managerOf(db, r.staff_id) ? teamOf(db, managerOf(db, r.staff_id)).filter((x) => x !== r.staff_id) : [];
  const overlap = team.flatMap((x) => leavesOf(db, x, data.start_date, data.end_date).map((l) => ({ name: staffRow(db, x).name, start_date: l.start_date, end_date: l.end_date })));
  return { balance: bal, after: bal && bal.available !== undefined ? Math.round((bal.available - data.days) * 100) / 100 : null, team_away: overlap, warning: staffingWarning(db, r.staff_id, data.start_date, data.end_date) };
}
function getLeaveDoc(db, user, ridRaw) {
  const r = db.prepare("SELECT * FROM hr_requests WHERE id=? AND kind='LEAVE'").get(id(ridRaw, 'request'));
  if (!r || !canSeePerson(db, user, r.staff_id) || !H.internal.canOpenLeaveDoc(db, user, r.staff_id)) throw notFound('Not found');
  const d = J(r.data, {});
  if (!d.doc) throw notFound('Not found');
  const f = readFile(db, d.doc);
  if (!f) throw notFound('Not found');
  return { ...f, mime: d.doc.endsWith('.pdf') ? 'application/pdf' : d.doc.endsWith('.png') ? 'image/png' : 'image/jpeg', name: `leave-${r.id}.${d.doc.split('.').pop()}` };
}
function setOpening(db, user, body) {
  hrOnly(user);
  const sid = id(body.staff_id, 'person'), tid = id(body.type_id, 'leave type');
  const asOf = reqDay(body.as_of, 'date');
  const days = Number(body.days);
  if (!Number.isFinite(days) || Math.abs(days) > 400) throw bad('Days: a number up to 400');
  db.prepare('INSERT INTO hr_leave_opening (staff_id, type_id, as_of, days, set_by, set_at) VALUES (?,?,?,?,?,?) ON CONFLICT(staff_id, type_id) DO UPDATE SET as_of=excluded.as_of, days=excluded.days, set_by=excluded.set_by, set_at=excluded.set_at')
    .run(sid, tid, asOf, days, user.id, now());
  audit(db, user, 'HR_LEAVE_OPENING', 'hr_person', sid, `Opening leave balance set: ${days} days on ${asOf}`);
  return { ok: true };
}

// ───────────────────────── public holidays ─────────────────────────
function listHolidays(db, user, { year } = {}) {
  void user;
  const y = /^\d{4}$/.test(String(year || '')) ? String(year) : today().slice(0, 4);
  return { year: y, holidays: db.prepare('SELECT day, name FROM hr_holidays WHERE day>=? AND day<=? ORDER BY day').all(`${y}-01-01`, `${y}-12-31`) };
}
function saveHolidays(db, user, body) {
  hrOnly(user);
  const from = reqDay(body.from, 'first day'), to = body.to ? reqDay(body.to, 'last day') : from;
  if (to < from || daysBetween(from, to) > 14) throw bad('A holiday is 1 to 15 days');
  const name = txt(body.name, 'Name', 60, true);
  for (const d of eachDay(from, to)) {
    assertMonthOpen(db, d);
    db.prepare('INSERT INTO hr_holidays (day, name, set_by, set_at) VALUES (?,?,?,?) ON CONFLICT(day) DO UPDATE SET name=excluded.name, set_by=excluded.set_by, set_at=excluded.set_at').run(d, name, user.id, now());
  }
  audit(db, user, 'HR_HOLIDAY', 'hr', null, `Public holiday ${name}: ${from}${to !== from ? ` to ${to}` : ''}`);
  return { ok: true };
}
function removeHoliday(db, user, day) {
  hrOnly(user);
  const d = reqDay(day, 'day');
  assertMonthOpen(db, d);
  const h = db.prepare('SELECT name FROM hr_holidays WHERE day=?').get(d);
  if (!h) throw notFound('Not found');
  db.prepare('DELETE FROM hr_holidays WHERE day=?').run(d);
  audit(db, user, 'HR_HOLIDAY', 'hr', null, `Public holiday removed: ${h.name} on ${d}`);
  return { ok: true };
}

// ───────────────────────── closing a month ─────────────────────────
function monthStatus(db, user, { month }) {
  if (!H.internal.canReadFiles(user)) throw new AppError(403, 'HR access only');
  const m = reqMonth(month), from = monthStart(m), to = monthEnd(m);
  const waiting = db.prepare("SELECT id, kind, staff_id, data FROM hr_requests WHERE kind IN ('FIX','OVERTIME','LEAVE') AND status IN ('MANAGER','HR')").all()
    .map((r) => ({ ...r, data: J(r.data, {}) })).filter((r) => (r.data.day && r.data.day >= from && r.data.day <= to) || (r.data.start_date && r.data.start_date <= to && r.data.end_date >= from))
    .map((r) => ({ id: r.id, kind: r.kind, name: staffRow(db, r.staff_id)?.name }));
  const row = db.prepare('SELECT m.*, u.name AS closed_by_name FROM hr_months m LEFT JOIN users u ON u.id=m.closed_by WHERE month=?').get(m) || null;
  return { month: m, closed: !!row?.closed, record: row, waiting, ended: to < today() };
}
function closeMonth(db, user, body) {
  hrOnly(user);
  const st = monthStatus(db, user, body);
  if (st.closed) throw conflict('This month is already closed');
  if (!st.ended) throw conflict('A month can be closed after its last day');
  if (st.waiting.length && body.confirm !== true) throw new AppError(409, `${st.waiting.length} request(s) for this month are still waiting. Decide them first, or close anyway.`, { waiting: st.waiting });
  db.prepare('INSERT INTO hr_months (month, closed, closed_by, closed_at) VALUES (?,1,?,?) ON CONFLICT(month) DO UPDATE SET closed=1, closed_by=excluded.closed_by, closed_at=excluded.closed_at').run(st.month, user.id, now());
  audit(db, user, 'HR_MONTH_CLOSED', 'hr', null, `Attendance for ${st.month} closed`);
  return { ok: true };
}
function reopenMonth(db, user, body) {
  hrOnly(user);
  const m = reqMonth(body.month);
  if (!monthClosed(db, m)) throw conflict('This month is not closed');
  const run = db.prepare("SELECT status FROM hr_payruns WHERE month=? AND status IN ('APPROVED','PAID')").get(m);
  if (db.prepare("SELECT 1 FROM hr_payruns WHERE month=? AND status='CHECKED'").get(m)) throw conflict(`The payroll for ${m} is with the CFO. Take it back first.`);
  if (run) throw conflict(`The payroll for ${m} is ${run.status.toLowerCase()}; attendance can no longer be reopened`);
  const reason = txt(body.reason, 'Reason', 300, true);
  db.prepare('UPDATE hr_months SET closed=0, reopened_by=?, reopened_at=?, reopen_reason=? WHERE month=?').run(user.id, now(), reason, m);
  audit(db, user, 'HR_MONTH_REOPENED', 'hr', null, `Attendance for ${m} reopened: ${reason}`);
  return { ok: true };
}

// what checks first and then saves runs under the write lock from start to end (locked.js)
const { locked } = require('./locked');
module.exports = {
  shiftsOf, dayView, monthView, loadDays, overtimeOf, myAttendance, myToday, board, punch, getSelfie, dayPunches, askFix: locked(askFix), applyFix, planOvertime: locked(planOvertime), otWarning,
  leaveTypes, saveLeaveType: locked(saveLeaveType), countDays, balanceOf, sickTiers, askLeave: locked(askLeave), checkLeave, myLeave, leaveContext, getLeaveDoc, setOpening: locked(setOpening), leavesOf,
  listHolidays, saveHolidays: locked(saveHolidays), removeHoliday: locked(removeHoliday), monthStatus, closeMonth: locked(closeMonth), reopenMonth: locked(reopenMonth), monthClosed, assertMonthOpen, isDayOff, isHoliday,
  internal: { distanceM, serviceYear, profileOf, KIND_SAY },
};
