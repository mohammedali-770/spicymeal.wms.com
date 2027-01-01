'use strict';
// HR money: the monthly payroll (with GOSI, attendance and leave deductions, overtime, one-off items and advance
// instalments), payslips, the bank (WPS) file, salary advances, end-of-service gratuity and final settlements,
// letters, the HR reports, and the entries payroll puts in the books.
//
// Payroll steps, made for one person: HR closes attendance and makes the run (DRAFT) → HR checks it and sends it to
// the CFO (CHECKED) → the CFO approves it (APPROVED, locked) → HR or accounts mark it paid when the bank confirms
// (PAID). What a second pair of eyes would catch is looked for by checksOf(), and nothing is sent or approved on
// figures that have changed since they were worked out. Wages are worked out on a 30-day month, as is usual in Saudi
// payroll. Every amount is whole halalas.
const S = require('./services');
const H = require('./hr');
const T = require('./hrtime');
const N = require('./notify');
const C = require('./hrcustody');
const ST = require('./staff');
const { AppError, bad, notFound, conflict, id, audit, now, today, addDays } = S;
const { HR, CFO, ACC, isHr, hrOnly, canReadPay, txt, reqDay, reqMonth, monthStart, monthEnd, nextMonth, prevMonth, daysBetween, eachDay, J,
  staffRow, staffOf, myStaff, logPayView, salaryOn, totalOf, sarToH, lastId } = H.internal;

const payOnly = (u) => { if (!canReadPay(u)) throw new AppError(403, 'Payroll access only'); };
const round = (x) => Math.round(x);
const sar = (h) => (h / 100).toFixed(2);

// ───────────────────────── one person's month ─────────────────────────
// Saudis first registered with GOSI on or after 3 July 2024 are in the newer scheme. Its pension share, for the employee
// and for the company, is higher by half a percent from each 1 July from 2025 to 2028.
const GOSI_NEW_FROM = '2024-07-03';
const gosiStep = (month) => (month < '2025-07' ? 0 : Math.min(4, Number(month.slice(0, 4)) - 2025 + (month.slice(5) >= '07' ? 1 : 0)) * 0.5);
function gosiOf(st, saudi, sal, { registered = null, month = today().slice(0, 7) } = {}) {
  const more = saudi && registered && registered >= GOSI_NEW_FROM ? gosiStep(month) : 0;
  const wage = Math.min(Math.max(sal.basic_h + sal.housing_h, st.gosi_min_wage * 100), st.gosi_max_wage * 100);
  const emp = round((wage * (saudi ? st.gosi_saudi_emp_pct + more : st.gosi_other_emp_pct)) / 100);
  const er = round((wage * (saudi ? st.gosi_saudi_er_pct + more : st.gosi_other_er_pct)) / 100);
  return { wage_h: wage, emp_h: emp, er_h: er, ...(more ? { new_scheme: true } : {}) };
}
function advancesDue(pay, sid, month) {
  const out = [];
  for (const a of pay.advances.get(sid) || []) {
    if (a.first_month > month || pay.pauses.has(a.id)) continue;
    const left = a.amount_h - (pay.repaid.get(a.id) || 0);
    if (left > 0) out.push({ id: a.id, h: Math.min(Math.ceil(a.amount_h / a.months), left) });
  }
  return out;
}
// what has been taken back from pay for an advance, in approved or paid runs 
function repaidOf(db, advId) {
  let n = 0;
  const sid = db.prepare('SELECT staff_id FROM hr_advances WHERE id=?').get(advId)?.staff_id ?? 0;
  for (const l of db.prepare("SELECT l.detail FROM hr_payrun_lines l JOIN hr_payruns r ON r.id=l.run_id WHERE l.staff_id=? AND l.advance_h>0 AND r.status IN ('APPROVED','PAID')").all(sid)) {
    for (const a of J(l.detail, {}).advances || []) if (a.id === advId) n += a.h;
  }
  for (const s of db.prepare("SELECT detail FROM hr_settlements WHERE staff_id=? AND status IN ('APPROVED','PAID')").all(sid)) for (const a of J(s.detail, {}).advances || []) if (a.id === advId) n += a.h;
  return n;
}
/** What a month of pay needs for everyone, read once (on Postgres every query is a trip to the database): attendance
    (T.loadDays), pay records, advances with what is already repaid, and the run's one-off items. */
function loadPay(db, month, runId = null) {
  const me = monthEnd(month), bulk = T.loadDays(db, monthStart(month), me);
  const group = (rows) => { const m = new Map(); for (const r of rows) { if (m.has(r.staff_id)) m.get(r.staff_id).push(r); else m.set(r.staff_id, [r]); } return m; };
  const repaid = new Map();
  const took = (rows) => { for (const r of rows) for (const a of J(r.detail, {}).advances || []) repaid.set(a.id, (repaid.get(a.id) || 0) + a.h); };
  took(db.prepare("SELECT l.detail FROM hr_payrun_lines l JOIN hr_payruns r ON r.id=l.run_id WHERE l.advance_h>0 AND r.status IN ('APPROVED','PAID') AND r.id<>?").all(runId ?? 0));
  took(db.prepare("SELECT detail FROM hr_settlements WHERE status IN ('APPROVED','PAID')").all());
  bulk.pay = {
    salaries: group(db.prepare('SELECT * FROM hr_salaries WHERE effective_from<=? ORDER BY effective_from, id').all(me)),
    advances: group(db.prepare('SELECT * FROM hr_advances WHERE paid_date IS NOT NULL ORDER BY id').all()), repaid,
    pauses: new Set(db.prepare('SELECT advance_id FROM hr_advance_pauses WHERE month=?').all(month).map((r) => r.advance_id)),
    items: group(runId ? db.prepare('SELECT * FROM hr_payrun_items WHERE run_id=? AND removed_at IS NULL ORDER BY id').all(runId) : []),
    late: new Map(runId ? db.prepare('SELECT staff_id, deduct FROM hr_payrun_late WHERE run_id=?').all(runId).map((r) => [r.staff_id, !!r.deduct]) : []),
    types: new Map(db.prepare('SELECT * FROM hr_leave_types').all().map((t) => [t.id, t])),
    // an app store reviewer's demo login is never paid
    demo: new Set(db.prepare('SELECT l.staff_id FROM hr_logins l JOIN users u ON u.id=l.user_id WHERE u.demo=1').all().map((r) => r.staff_id)),
    // a final settlement approved or paid: nothing is paid after its last day, whatever the staff list says
    // (a settlement whose last day is before the person's current start date belongs to an earlier employment: they came back)
    settled: new Map(db.prepare("SELECT staff_id, last_day, status FROM hr_settlements WHERE status IN ('APPROVED','PAID') ORDER BY last_day").all()
      .filter((r) => !(bulk.profiles.get(r.staff_id)?.start_date > r.last_day)).map((r) => [r.staff_id, r])),
  };
  return bulk;
}
// Enough of an IBAN to notice that it changed, without keeping the number itself: its two check digits and last four.
const bankMark = (iban) => (iban ? `${iban.slice(0, 4)}…${iban.slice(-4)}` : null);
const ibanOk = (iban) => { let n = 0; for (const c of `${iban.slice(4)}2810${iban.slice(2, 4)}`) n = (n * 10 + Number(c)) % 97; return n === 1; }; // S=28 A=10

/** The pay records that cover a part of a month, oldest first: [{ from, days, sal }]. The days add up to paidDays. */
function payParts(records, from, to, paidDays, last) {
  const rows = records.filter((r) => r.effective_from <= to);
  const parts = [];
  for (const r of rows) {
    const start = r.effective_from > from ? r.effective_from : from;
    if (parts.length && parts[parts.length - 1].from === start) parts[parts.length - 1].sal = r; // a later record for the same day replaces it
    else parts.push({ from: parts.length ? start : from, sal: r }); // days before the first pay record use that record
  }
  if (!parts.length) return [{ from, days: paidDays, sal: last }];
  let used = 0;
  parts.forEach((x, i) => { x.days = i === parts.length - 1 ? paidDays - used : Math.min(daysBetween(x.from, parts[i + 1].from), paidDays - used); used += x.days; });
  return parts;
}
/** Works out one person's pay for a month. null when they have no pay for it. bulk: loadPay for the month and run. */
function computeLine(db, sid, month, runId, bulk = loadPay(db, month, runId)) {
  const ms = monthStart(month), me = monthEnd(month);
  const st = bulk.settings, pay = bulk.pay, s = bulk.staff.get(sid), p = bulk.profiles.get(sid) || {};
  const records = pay.salaries.get(sid);
  if (!records) return null;
  const sal = records[records.length - 1];
  const from = p.start_date && p.start_date > ms ? p.start_date : ms;
  const settled = bulk.pay.settled?.get(sid);
  let to = s.status === 'LEFT' && s.left_on && s.left_on < me ? s.left_on : me;
  if (settled && settled.last_day < to) to = settled.last_day;
  if (from > to) return null;
  const notes = [];
  const fullMonth = from === ms && to === me;
  const paidDays = fullMonth ? 30 : Math.min(30, daysBetween(from, to) + 1);
  // a pay change during the month counts from its own day
  const parts = payParts(records, from, to, paidDays, sal);
  const partOn = (day) => parts.reduce((a, x) => (x.from <= day ? x : a), parts[0]).sal;
  const over = (f) => parts.reduce((a, x) => a + f(x.sal) * x.days, 0) / 30;
  const dailyOn = (day) => totalOf(partOn(day)) / 30, dayHours = st.day_hours || 8;
  const basic = round(over((x) => x.basic_h)), allowances = round(over((x) => totalOf(x) - x.basic_h)), housing = round(over((x) => x.housing_h));
  if (parts.length > 1) notes.push(`Pay changed on ${parts.slice(1).map((x) => x.from).join(', ')}: each part of the month is paid at its own rate`);
  // attendance
  const mv = T.monthView(db, sid, month, bulk);
  const inRange = (d) => d.day >= from && d.day <= to;
  const absent = mv.days.filter((d) => inRange(d) && d.status.includes('ABSENT')).map((d) => d.day), absentDays = absent.length;
  const noPunch = absentDays > 0 && !mv.days.some((d) => inRange(d) && d.punches), noSchedule = !mv.days.some((d) => inRange(d) && (d.scheduled || d.punches || d.leave));
  // scheduled days whose shift has no times are never judged absent; the payroll check NO_TIMES points them out
  const noTimesDays = mv.days.filter((d) => inRange(d) && d.status.includes('NO_TIMES')).length;
  if (noPunch) notes.push('No clock-ins at all this month: check the absences before approving');
  // leave without pay and sick leave tiers
  let sickH = 0, sick75 = 0, sickUnpaid = 0;
  const unpaid = [];
  for (const l of (bulk.leaves.get(sid) || []).filter((x) => x.start_date <= to && x.end_date >= from)) {
    const type = pay.types.get(l.type_id);
    if (!type) continue;
    const days = eachDay(l.start_date > from ? l.start_date : from, l.end_date < to ? l.end_date : to);
    if (type.pay === 'UNPAID') unpaid.push(...days);
    if (type.pay === 'SICK') {
      const tiers = T.sickTiers(db, sid, l);
      for (const d of days) { if (tiers[d] === 'P75') { sick75++; sickH += dailyOn(d) * 0.25; } else if (tiers[d] === 'UNPAID') { sickUnpaid++; sickH += dailyOn(d); } }
    }
  }
  // Days not paid are taken off at a thirtieth each, never more than the pay itself; when no day of the period is paid, nothing is.
  const unpaidDays = unpaid.length, base = basic + allowances;
  sickH = Math.min(round(sickH), base);
  const nonePaid = absentDays + unpaidDays + sickUnpaid >= daysBetween(from, to) + 1;
  const absence = nonePaid ? base - sickH : Math.min(round([...absent, ...unpaid].reduce((a, d) => a + dailyOn(d), 0)), base - sickH);
  // lateness: what it is worth, and whether it is taken. HR chooses for each person in the payroll; until then the setting decides
  const lateDays = mv.days.filter((d) => inRange(d) && d.late_min), lateMin = lateDays.reduce((a, d) => a + d.late_min, 0);
  const lateWorth = round((Math.max(0, lateMin - st.late_free_min) * base) / paidDays / dayHours / 60);
  const lateChoice = pay.late.has(sid) ? pay.late.get(sid) : null;
  const late = (lateChoice ?? !!st.late_deduct) ? lateWorth : 0;
  // approved overtime
  const ot = T.overtimeOf(db, sid, from, to, bulk), otMin = ot.reduce((a, d) => a + (d.minutes_ok || 0), 0);
  const overtime = round(ot.reduce((a, d) => a + (d.minutes_ok || 0) * (totalOf(partOn(d.day)) + ((st.ot_rate_pct - 100) / 100) * partOn(d.day).basic_h), 0) / 30 / dayHours / 60);
  if (otMin > st.ot_cap_h * 60) notes.push(`Overtime ${Math.round(otMin / 6) / 10} h is over the ${st.ot_cap_h} h limit`);
  // one-off items
  const items = pay.items.get(sid) || [];
  const additions = items.filter((i) => i.kind === 'ADD').reduce((a, i) => a + i.amount_h, 0);
  const otherDed = items.filter((i) => i.kind === 'DEDUCT').reduce((a, i) => a + i.amount_h, 0);
  // GOSI on the month's full contributable wage (pro-rated for part months)
  const g = gosiOf(st, !!p.saudi, sal, { registered: p.gosi_date, month });
  const gosiEmp = round((g.emp_h * paidDays) / 30), gosiEr = round((g.er_h * paidDays) / 30);
  if (!p.gosi_no) notes.push('No GOSI number in the file');
  if (!p.iban) notes.push('No IBAN in the file');
  // advances
  const gross = basic + allowances + overtime + additions, before = absence + late + sickH + otherDed + gosiEmp;
  // never more than the pay that is left; what is not taken now stays owed and is taken in a later month
  const due = advancesDue(pay, sid, month), adv = [];
  let room = Math.max(0, gross - before);
  for (const x of due) { const h = Math.min(x.h, room); room -= h; if (h) adv.push({ id: x.id, h }); }
  const advance = adv.reduce((a, x) => a + x.h, 0), advanceCut = due.reduce((a, x) => a + x.h, 0) - advance;
  if (advanceCut) notes.push('The advance instalment is more than the pay left: the rest is taken in a later month');
  const deductions = before + advance;
  const net = gross - deductions;
  if (net < 0) notes.push('Deductions are more than the pay this month');
  return {
    staff_id: sid, branch_id: s.branch_id, department: s.department, basic_h: basic, allowances_h: allowances, overtime_h: overtime, additions_h: additions, absence_h: absence, late_h: late, sick_h: sickH,
    other_ded_h: otherDed, gosi_emp_h: gosiEmp, gosi_er_h: gosiEr, advance_h: advance, gross_h: gross, net_h: net,
    detail: { paid_days: paidDays, from, to, salary: { basic_h: sal.basic_h, housing_h: sal.housing_h, transport_h: sal.transport_h, food_h: sal.food_h, other_h: sal.other_h },
      housing_h: housing, ...(parts.length > 1 ? { pay_parts: parts.map((x) => ({ from: x.from, days: x.days, total_h: totalOf(x.sal) })) } : {}),
      absent_days: absentDays, unpaid_days: unpaidDays, sick_75_days: sick75, sick_unpaid_days: sickUnpaid, late_min: lateMin, late_days: lateDays.length, late_worth_h: lateWorth, late_choice: lateChoice, late_free_min: st.late_free_min, overtime_min: otMin, ot_cap_h: st.ot_cap_h, ...(noPunch ? { no_punch: true } : {}), ...(noSchedule ? { no_schedule: true } : {}), ...(noTimesDays ? { no_times_days: noTimesDays } : {}), ...(advanceCut ? { advance_cut_h: advanceCut } : {}), bank: bankMark(p.iban),
      gosi: { ...g, saudi: !!p.saudi }, advances: adv, items: items.map((i) => ({ id: i.id, kind: i.kind, amount_h: i.amount_h, reason: i.reason })), notes },
  };
}

// ───────────────────────── payroll runs ─────────────────────────
const COUNTED = ['basic_h', 'allowances_h', 'overtime_h', 'additions_h', 'absence_h', 'late_h', 'sick_h', 'other_ded_h', 'gosi_emp_h', 'gosi_er_h', 'advance_h', 'gross_h', 'net_h'];
// who worked in the month: current staff, and those who left during or after it
const inMonth = (bulk, month) => [...bulk.staff.values()].filter((s) => !bulk.pay.demo.has(s.id) && (s.status === 'ACTIVE' || (s.status === 'LEFT' && s.left_on >= monthStart(month)))
  && !(bulk.pay.settled?.get(s.id)?.last_day < monthStart(month)))
  .sort((a, b) => (a.staff_no < b.staff_no ? -1 : a.staff_no > b.staff_no ? 1 : 0));
const computeAll = (db, month, runId, bulk) => inMonth(bulk, month).map((s) => computeLine(db, s.id, month, runId, bulk)).filter(Boolean);
const total = (lines, k) => lines.reduce((a, l) => a + l[k], 0);
function writeLines(db, run) {
  const lines = computeAll(db, run.month, run.id, loadPay(db, run.month, run.id));
  db.prepare('DELETE FROM hr_payrun_lines WHERE run_id=?').run(run.id);
  const cols = ['run_id', 'staff_id', 'branch_id', 'department', ...COUNTED, 'detail'];
  for (let i = 0; i < lines.length; i += 50) {
    const part = lines.slice(i, i + 50);
    db.prepare(`INSERT INTO hr_payrun_lines (${cols.join(', ')}) VALUES ${part.map(() => `(${cols.map(() => '?').join(',')})`).join(',')}`)
      .run(...part.flatMap((l) => [run.id, l.staff_id, l.branch_id, l.department, ...COUNTED.map((k) => l[k]), JSON.stringify(l.detail)]));
  }
  const net = total(lines, 'net_h'), gross = total(lines, 'gross_h');
  db.prepare('UPDATE hr_payruns SET gross_h=?, deductions_h=?, net_h=?, gosi_er_h=?, people=? WHERE id=?').run(gross, gross - net, net, total(lines, 'gosi_er_h'), lines.length, run.id);
}
const savedLines = (db, rid) => db.prepare('SELECT * FROM hr_payrun_lines WHERE run_id=?').all(rid).map((l) => ({ ...l, detail: J(l.detail, {}) }));
/** Has anything that changes the pay (attendance, leave, pay, advances, settings) changed since the run was worked out? */
function isStale(saved, fresh) {
  const was = new Map(saved.map((l) => [l.staff_id, l]));
  return saved.length !== fresh.length || fresh.some((l) => { const w = was.get(l.staff_id); return !w || COUNTED.some((k) => w[k] !== l[k]); });
}
// The last payroll that was approved before a month, to compare with.
function lastRun(db, month) {
  const r = db.prepare("SELECT * FROM hr_payruns WHERE status IN ('APPROVED','PAID') AND month<? ORDER BY month DESC LIMIT 1").get(month);
  return r ? { ...r, lines: savedLines(db, r.id) } : null;
}
/** What needs a look, one entry for each kind with the people in it. level STOP: it cannot go to the CFO like this.
    open: where to put it right. */
function checksOf(bulk, month, lines, prev, run = null) {
  const out = [], done = run && ['APPROVED', 'PAID'].includes(run.status);
  const file = (l) => bulk.profiles.get(l.staff_id) || {};
  const add = (code, level, open, title, help, rows) => { if (rows.length) out.push({ code, level, open, title, help, people: rows.map((l) => { const s = bulk.staff.get(l.staff_id); return { staff_id: l.staff_id, staff_no: s.staff_no, name: s.name, note: l.note || null }; }) }); };
  const is = (f) => lines.filter(f), paid = new Set(lines.map((l) => l.staff_id));
  add('BELOW_ZERO', 'STOP', 'payslip', 'Deductions are more than the pay', 'Take off a deduction, or add an addition with the reason.', is((l) => l.net_h < 0).map((l) => ({ ...l, note: sar(l.net_h) })));
  if (!done) add('NO_PAY', 'LOOK', 'file', 'No pay in the file: not in this payroll', 'Add their pay in the file, or they will not be paid.',
    inMonth(bulk, month).filter((s) => !paid.has(s.id) && !bulk.pay.salaries.has(s.id) && !(bulk.profiles.get(s.id)?.start_date > monthEnd(month))).map((s) => ({ staff_id: s.id })));
  add('NO_BANK', 'LOOK', 'file', 'No IBAN or ID number: the bank cannot pay them', 'Add it in the file before you make the bank file.', is((l) => l.net_h > 0 && (!file(l).iban || !file(l).id_number)));
  add('BAD_IBAN', 'LOOK', 'file', 'The IBAN is mistyped', 'Its check digits do not add up. Copy it again from the bank.', is((l) => file(l).iban && !ibanOk(file(l).iban)));
  const byIban = new Map();
  for (const l of lines) if (file(l).iban) byIban.set(file(l).iban, [...(byIban.get(file(l).iban) || []), l]);
  add('SAME_IBAN', 'LOOK', 'file', 'More than one person with the same IBAN', 'Each salary should go to the person’s own account.', [...byIban.values()].filter((x) => x.length > 1).flat().map((l) => ({ ...l, note: bankMark(file(l).iban) })));
  const old = new Map((done ? lines : prev?.lines || []).map((l) => [l.staff_id, l.detail.bank]));
  add('BANK_CHANGED', 'LOOK', 'file', done ? 'Bank account changed after the CFO approved' : 'Bank account changed since the last payroll', 'Make sure the person asked for this change themselves.',
    is((l) => old.get(l.staff_id) && bankMark(file(l).iban) !== old.get(l.staff_id)).map((l) => ({ ...l, note: `${old.get(l.staff_id)} → ${bankMark(file(l).iban) || '—'}` })));
  add('NO_PUNCH', 'LOOK', 'attendance', 'On the schedule, but never clocked in all month', 'They are counted as absent and lose that pay. Check that it is true.', is((l) => l.detail.no_punch));
  add('NO_SCHEDULE', 'LOOK', 'attendance', 'No schedule or usual hours: absences cannot be seen', 'They are paid the full month. Put them on a schedule, or set the usual hours in the file.', is((l) => l.detail.no_schedule));
  add('NO_TIMES', 'LOOK', 'attendance', 'On a schedule whose shifts have no times: absences cannot be seen', 'Those days are paid even without a clock-in. Give the shifts their times on Staff > Workplaces, or set the usual hours in the file.', is((l) => l.detail.no_times_days).map((l) => ({ ...l, note: `${l.detail.no_times_days} days` })));
  // settled before this month and still active: not paid, and nobody would notice. Came back? A new start date in the file brings them back to the payroll.
  if (!done) add('SETTLED_ACTIVE', 'LOOK', 'file', 'Final settlement paid, but still active: not in this payroll', 'If they came back to work, put the new start date in the file and they are paid again. If not, mark them as left.',
    [...bulk.staff.values()].filter((s) => s.status === 'ACTIVE' && !paid.has(s.id) && bulk.pay.settled?.get(s.id)?.last_day < monthStart(month)).map((s) => ({ staff_id: s.id, note: bulk.pay.settled.get(s.id).last_day })));
  add('SETTLED', 'LOOK', 'file', 'Final settlement made: paid only up to the last day', 'Nothing is paid after the last day of the settlement. Check that the last day is right and that the person is marked as left.',
    is((l) => bulk.pay.settled?.has(l.staff_id)).map((l) => ({ ...l, note: `${bulk.pay.settled.get(l.staff_id).last_day}${bulk.staff.get(l.staff_id)?.status === 'LEFT' ? '' : ' · not yet marked as left'}` })));
  if (run?.status === 'DRAFT') add('LATE_CHOOSE', 'LOOK', 'attendance', 'Late this month: choose whether to deduct', 'Choose for each person under Lateness below. Until you choose, the HR setting decides.',
    is((l) => l.detail.late_worth_h > 0 && l.detail.late_choice == null).map((l) => ({ ...l, note: sar(l.detail.late_worth_h) })));
  add('NO_START', 'LOOK', 'file', 'No start date in the file', 'They are paid the full month, even if they joined during it.', is((l) => !file(l).start_date));
  add('PAY_CHANGED', 'LOOK', 'payslip', 'Pay changed during the month', 'Each part of the month is paid at its own rate.', is((l) => l.detail.pay_parts).map((l) => ({ ...l, note: l.detail.pay_parts.slice(1).map((x) => x.from).join(', ') })));
  add('OVER_HALF', 'LOOK', 'payslip', 'Deductions take more than half of the pay', 'The Labor Law (Article 93) allows at most half, unless the labor court decides otherwise.',
    is((l) => l.net_h >= 0 && (l.late_h + l.other_ded_h + l.gosi_emp_h + l.advance_h) * 2 > l.gross_h - l.absence_h - l.sick_h));
  add('ADVANCE_CUT', 'LOOK', 'payslip', 'Not enough pay left for the whole advance instalment', 'The rest is taken in a later month.', is((l) => l.detail.advance_cut_h).map((l) => ({ ...l, note: sar(l.detail.advance_cut_h) })));
  add('OVERTIME', 'LOOK', 'attendance', 'Overtime over the monthly limit', 'It is paid in full because it was approved.', is((l) => l.detail.overtime_min > l.detail.ot_cap_h * 60).map((l) => ({ ...l, note: `${Math.round(l.detail.overtime_min / 6) / 10} h` })));
  add('GOSI_DATE', 'LOOK', 'file', 'Saudi without a GOSI registration date', 'Those first registered from 3 July 2024 pay a higher rate. Without the date the older rate is used.', is((l) => file(l).saudi && !file(l).gosi_date));
  return out;
}
const PARTS = ['basic_h', 'allowances_h', 'overtime_h', 'additions_h', 'absence_h', 'late_h', 'sick_h', 'other_ded_h', 'gosi_emp_h', 'advance_h'];
/** This payroll against the last one: who is new, who is gone, and whose pay moved by a tenth or more (or whose salary changed), and why. */
function compareRuns(bulk, lines, prev) {
  if (!prev) return null;
  const was = new Map(prev.lines.map((l) => [l.staff_id, l])), now2 = new Set(lines.map((l) => l.staff_id));
  const who = (sid) => { const s = bulk.staff.get(sid); return { staff_id: sid, staff_no: s?.staff_no, name: s?.name }; };
  const wage = (l) => totalOf({ basic_h: 0, housing_h: 0, transport_h: 0, food_h: 0, other_h: 0, ...l.detail.salary });
  const changed = [];
  for (const l of lines) {
    const w = was.get(l.staff_id);
    if (!w) continue;
    const d = l.net_h - w.net_h;
    if (Math.abs(d) * 10 < Math.max(1, Math.abs(w.net_h)) && wage(l) === wage(w)) continue;
    const why = PARTS.map((k) => ({ k, h: l[k] - w[k] })).filter((x) => x.h).sort((a, b) => Math.abs(b.h) - Math.abs(a.h)).slice(0, 3);
    changed.push({ ...who(l.staff_id), before_h: w.net_h, net_h: l.net_h, why });
  }
  changed.sort((a, b) => Math.abs(b.net_h - b.before_h) - Math.abs(a.net_h - a.before_h));
  return { month: prev.month, net_h: prev.net_h, people: prev.people, changed,
    joined: lines.filter((l) => !was.has(l.staff_id)).map((l) => ({ ...who(l.staff_id), net_h: l.net_h })),
    gone: prev.lines.filter((l) => !now2.has(l.staff_id)).map((l) => ({ ...who(l.staff_id), before_h: l.net_h })) };
}
/** The payroll HR is on: the month, how far it is, and before it is made, what to put right first. Nothing is saved. */
function payMonth(db, user, { month } = {}) {
  payOnly(user);
  const open = db.prepare("SELECT month FROM hr_payruns WHERE status IN ('DRAFT','CHECKED','APPROVED') ORDER BY month LIMIT 1").get();
  const m = month ? reqMonth(month) : open?.month || prevMonth(today().slice(0, 7));
  const st = T.monthStatus(db, user, { month: m }), run = db.prepare("SELECT id, month, status, people, net_h, paid_date FROM hr_payruns WHERE month=? AND status<>'CANCELLED'").get(m) || null;
  const out = { month: m, ended: st.ended, closed: st.closed, waiting: st.waiting, run };
  if (run) return out;
  const bulk = loadPay(db, m), lines = computeAll(db, m, null, bulk), prev = lastRun(db, m);
  audit(db, user, 'HR_PAY_VIEW', 'hr', null, `Payroll ${m} looked at before it is made`);
  return { ...out, people: lines.length, net_h: total(lines, 'net_h'), prev: prev && { month: prev.month, net_h: prev.net_h, people: prev.people }, checks: checksOf(bulk, m, lines, prev), late: { on: !!bulk.settings.late_deduct, free_min: bulk.settings.late_free_min } };
}
const getRun = (db, rid) => { const r = db.prepare('SELECT * FROM hr_payruns WHERE id=?').get(id(rid, 'payroll')); if (!r) throw notFound('Not found'); return r; };
// Driver pay the CFO approved (driverpay.js) comes in by itself as an addition, for the drivers who are employees in this payroll.
const withDriverPay = (db, user, r) => { if (require('./driverpay').carry(db, user, r)) writeLines(db, r); };
function createRun(db, user, body) {
  hrOnly(user);
  const m = reqMonth(body.month);
  if (!T.monthClosed(db, m) && body.close !== true) throw conflict(`Close the attendance for ${m} first (HR › Attendance › Close month)`);
  if (db.prepare("SELECT 1 FROM hr_payruns WHERE month=? AND status<>'CANCELLED'").get(m)) throw conflict(`There is already a payroll for ${m}`);
  const prev = db.prepare("SELECT month FROM hr_payruns WHERE status IN ('DRAFT','CHECKED') AND month<?").get(m);
  if (prev) throw conflict(`Finish the payroll for ${prev.month} first`);
  const payDate = body.pay_date ? reqDay(body.pay_date, 'pay day') : null;
  const rid = db.tx(() => {
    if (!T.monthClosed(db, m)) T.closeMonth(db, user, { month: m, confirm: body.confirm }); // both in one step
    const x = lastId(db.prepare("INSERT INTO hr_payruns (month, status, pay_date, created_by, created_at) VALUES (?, 'DRAFT', ?, ?, ?)").run(m, payDate, user.id, now()));
    writeLines(db, getRun(db, x));
    withDriverPay(db, user, getRun(db, x));
    audit(db, user, 'HR_PAYROLL', 'hr_payrun', x, `Payroll for ${m} made`);
    return x;
  });
  return getPayrun(db, user, rid);
}
function recalcRun(db, user, rid, body = {}) {
  hrOnly(user);
  const r = getRun(db, rid);
  if (r.status !== 'DRAFT') throw conflict('Only a draft payroll can be worked out again');
  if (!T.monthClosed(db, r.month) && body.close !== true) throw conflict(`Close the attendance for ${r.month} first (HR › Attendance › Close month)`);
  db.tx(() => {
    if (!T.monthClosed(db, r.month)) T.closeMonth(db, user, { month: r.month, confirm: body.confirm });
    writeLines(db, r);
    withDriverPay(db, user, r);
    audit(db, user, 'HR_PAYROLL', 'hr_payrun', r.id, `Payroll for ${r.month} worked out again`);
  });
  return getPayrun(db, user, r.id);
}
function addItem(db, user, rid, body) {
  hrOnly(user);
  const r = getRun(db, rid);
  if (r.status !== 'DRAFT') throw conflict('Items can be added to a draft payroll only');
  const sid = id(body.staff_id, 'person');
  if (!db.prepare('SELECT 1 FROM hr_payrun_lines WHERE run_id=? AND staff_id=?').get(r.id, sid)) throw bad('This person is not in this payroll');
  const kind = body.kind === 'DEDUCT' ? 'DEDUCT' : body.kind === 'ADD' ? 'ADD' : null;
  if (!kind) throw bad('Addition or deduction?');
  const amount = sarToH(body.amount, 'Amount', { required: true });
  if (!amount) throw bad('The amount must be more than zero');
  const reason = txt(body.reason, 'Reason', 200, true);
  db.tx(() => {
    db.prepare('INSERT INTO hr_payrun_items (run_id, staff_id, kind, amount_h, reason, created_by, created_at) VALUES (?,?,?,?,?,?,?)').run(r.id, sid, kind, amount, reason, user.id, now());
    writeLines(db, r);
    audit(db, user, 'HR_PAYROLL', 'hr_payrun', r.id, `${kind === 'ADD' ? 'Addition' : 'Deduction'} for ${staffRow(db, sid).staff_no}: ${reason}`);
  });
  return getPayrun(db, user, r.id);
}
// Take lateness from someone's pay or not, for one person or several at once.
function setLate(db, user, rid, body) {
  hrOnly(user);
  const r = getRun(db, rid);
  if (r.status !== 'DRAFT') throw conflict('Lateness can be changed on a draft payroll only');
  if (typeof body.deduct !== 'boolean') throw bad('Deduct the lateness or not?');
  const ids = [...new Set(S.arr(body.staff_ids, 'people').map((x) => id(x, 'person')))];
  if (!ids.length) throw bad('Choose at least one person');
  const lines = new Map(savedLines(db, r.id).map((l) => [l.staff_id, l]));
  if (ids.some((x) => !lines.has(x))) throw bad('This person is not in this payroll');
  if (ids.some((x) => !(lines.get(x).detail.late_worth_h > 0))) throw bad('This person has no lateness to deduct');
  db.tx(() => {
    const set = db.prepare('INSERT INTO hr_payrun_late (run_id, staff_id, deduct, set_by, set_at) VALUES (?,?,?,?,?) ON CONFLICT(run_id, staff_id) DO UPDATE SET deduct=excluded.deduct, set_by=excluded.set_by, set_at=excluded.set_at');
    for (const x of ids) set.run(r.id, x, body.deduct ? 1 : 0, user.id, now());
    writeLines(db, r);
    const nos = db.prepare(`SELECT staff_no FROM staff WHERE id IN (${ids.map(() => '?').join(',')}) ORDER BY staff_no`).all(...ids).map((x) => x.staff_no);
    audit(db, user, 'HR_PAYROLL', 'hr_payrun', r.id, `Lateness ${body.deduct ? 'deducted' : 'not deducted'} for ${nos.join(', ')}`);
  });
  return getPayrun(db, user, r.id);
}
// Many bonuses and deductions at once, pasted from Excel: staff number, amount (minus for a deduction), reason.
// Every line must be right or none is added. dry: only say what would be added.
function addItems(db, user, rid, body) {
  hrOnly(user);
  const r = getRun(db, rid);
  if (r.status !== 'DRAFT') throw conflict('Items can be added to a draft payroll only');
  if (typeof body.text !== 'string' || !body.text.trim()) throw bad('Paste the lines first');
  if (body.text.length > 100_000) throw bad('That is too much at once: paste at most 1,000 lines');
  const common = txt(body.reason, 'Reason', 200);
  const people = new Map(db.prepare('SELECT s.id, s.staff_no, s.name FROM hr_payrun_lines l JOIN staff s ON s.id=l.staff_id WHERE l.run_id=?').all(r.id).map((s) => [String(s.staff_no).toLowerCase(), s]));
  const key = (x) => `${x.staff_id}|${x.kind}|${x.amount_h}|${x.reason.toLowerCase()}`;
  const seen = new Set(db.prepare('SELECT staff_id, kind, amount_h, reason FROM hr_payrun_items WHERE run_id=? AND removed_at IS NULL').all(r.id).map(key));
  const rows = [], wrong = [];
  body.text.replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/٫/g, '.').replace(/٬/g, ',').split(/\r?\n/).forEach((raw, i) => {
    if (!raw.trim()) return;
    const no = (why) => wrong.push(`${i + 1}: ${why}`);
    const c = raw.split(/\t|;/.test(raw) ? /\t|;/ : ',').map((x) => x.trim());
    while (c.length > 2 && !c[c.length - 1]) c.pop();
    if (c.length < 2 || c.length > 3) return void no('needs a staff number, an amount and a reason');
    const who = people.get(c[0].toLowerCase());
    if (!who) { if (i === 0 && !/\d/.test(c[1])) return; return void no(`${c[0]} is not in this payroll`); } // the first line may be the column titles
    const m = /^([-−+]?)(\d[\d,]*(?:\.\d{1,2})?)$/.exec(c[1].replace(/\s/g, '')) || /^(\()(\d[\d,]*(?:\.\d{1,2})?)\)$/.exec(c[1]);
    const h = m ? sarToH(m[2], 'Amount') : 0;
    if (!h) return void no(`${c[1] || '—'} is not an amount`);
    const reason = c[2] || common;
    if (!reason || /^[\d.,]+$/.test(reason) || reason.length > 200) return void no('needs a reason');
    const x = { staff_id: who.id, staff_no: who.staff_no, name: who.name, kind: m[1] && m[1] !== '+' ? 'DEDUCT' : 'ADD', amount_h: h, reason };
    if (seen.has(key(x))) return void no(`${who.staff_no} already has this amount for this reason`);
    seen.add(key(x)); rows.push(x);
  });
  if (rows.length > 1000) throw bad('That is too much at once: paste at most 1,000 lines');
  if (wrong.length) throw new AppError(400, `Nothing was added. Line ${wrong.slice(0, 5).join('; line ')}${wrong.length > 5 ? `; and ${wrong.length - 5} more` : ''}`, { wrong });
  if (!rows.length) throw bad('Paste the lines first');
  const sum = (k) => rows.filter((x) => x.kind === k).reduce((a, x) => a + x.amount_h, 0);
  if (body.dry === true) return { rows, add_h: sum('ADD'), deduct_h: sum('DEDUCT') };
  db.tx(() => {
    const ins = db.prepare('INSERT INTO hr_payrun_items (run_id, staff_id, kind, amount_h, reason, created_by, created_at) VALUES (?,?,?,?,?,?,?)');
    for (const x of rows) ins.run(r.id, x.staff_id, x.kind, x.amount_h, x.reason, user.id, now());
    writeLines(db, r);
    audit(db, user, 'HR_PAYROLL', 'hr_payrun', r.id, `${rows.length} bonuses and deductions added together`);
  });
  return getPayrun(db, user, r.id);
}
function removeItem(db, user, rid, itemId) {
  hrOnly(user);
  const r = getRun(db, rid);
  if (r.status !== 'DRAFT') throw conflict('Items can be changed on a draft payroll only');
  const it = db.prepare('SELECT * FROM hr_payrun_items WHERE id=? AND run_id=? AND removed_at IS NULL').get(id(itemId, 'item'), r.id);
  if (!it) throw notFound('Not found');
  db.tx(() => {
    db.prepare('UPDATE hr_payrun_items SET removed_at=?, removed_by=? WHERE id=?').run(now(), user.id, it.id);
    writeLines(db, r);
    audit(db, user, 'HR_PAYROLL', 'hr_payrun', r.id, `Item removed: ${it.reason}`);
  });
  return getPayrun(db, user, r.id);
}
// Before it goes to the CFO, and again before the CFO approves it.
function assertReady(db, r) {
  if (!T.monthClosed(db, r.month)) throw conflict(`The attendance for ${r.month} was opened again. HR closes it and works the payroll out again first.`);
  const saved = savedLines(db, r.id), bulk = loadPay(db, r.month, r.id);
  if (!saved.length) throw conflict('Nobody is in this payroll yet: add pay to the files first');
  if (isStale(saved, computeAll(db, r.month, r.id, bulk))) throw conflict('Something changed since this payroll was worked out. HR works it out again first.');
  const stop = checksOf(bulk, r.month, saved, null, r).find((c) => c.level === 'STOP');
  if (stop) throw conflict(`${stop.title}: ${stop.people.slice(0, 10).map((p) => p.staff_no).join(', ')}`);
  return { saved, bulk };
}
function stepRun(db, user, rid, body) {
  const r = getRun(db, rid);
  const action = body.action;
  const note = txt(body.note, 'Note', 300);
  const set = (status, extra = '', args = []) => { // only from the status this person saw: two presses at once take one step
    if (!Number(db.prepare(`UPDATE hr_payruns SET status=?${extra} WHERE id=? AND status=?`).run(status, ...args, r.id, r.status).changes)) throw conflict('Someone else has just changed this payroll. Open it again.');
  };
  db.tx(() => {
    if (action === 'check') {
      if (!isHr(user)) throw new AppError(403, 'HR sends the payroll to the CFO');
      if (r.status !== 'DRAFT') throw conflict('Only a draft payroll can be sent to the CFO');
      assertReady(db, r);
      set('CHECKED', ', checked_by=?, checked_at=?', [user.id, now()]);
    } else if (action === 'send_back') {
      if (![ACC, CFO, HR].includes(user.role)) throw new AppError(403, 'Not allowed');
      if (r.status !== 'CHECKED') throw conflict('Only a payroll that is with the CFO can be sent back');
      if (!note) throw bad('Say what needs changing');
      set('DRAFT', ', checked_by=NULL, checked_at=NULL');
      N.notify(db, H.internal.hrUsers(db), { kind: 'REQUEST', title: `Payroll ${r.month} sent back`, body: note, link: `#/hr/payroll/${r.id}` }, user);
    } else if (action === 'approve') {
      if (user.role !== CFO) throw new AppError(403, 'The CFO approves the payroll');
      if (r.status !== 'CHECKED') throw conflict('HR sends the payroll to the CFO before it is approved');
      const { saved, bulk } = assertReady(db, r);
      set('APPROVED', ', approved_by=?, approved_at=?', [user.id, now()]);
      // payslips are ready
      // the account each person has now is the one that was approved: a later change is shown
      const mark = db.prepare('UPDATE hr_payrun_lines SET detail=? WHERE run_id=? AND staff_id=?');
      for (const l of saved) { const b = bankMark(bulk.profiles.get(l.staff_id)?.iban); if (b !== (l.detail.bank ?? null)) mark.run(JSON.stringify({ ...l.detail, bank: b }), r.id, l.staff_id); }
      N.notify(db, H.internal.hrUsers(db), { kind: 'REQUEST', title: `Payroll ${r.month} approved: download the bank file and pay it`, link: `#/hr/payroll/${r.id}` }, user);
      N.notify(db, db.prepare('SELECT u.id FROM hr_payrun_lines l JOIN hr_logins g ON g.staff_id=l.staff_id JOIN users u ON u.id=g.user_id WHERE l.run_id=? AND u.active=1').all(r.id).map((u) => u.id), { kind: 'REQUEST_UPDATE', title: `Your payslip for ${r.month} is ready`, link: '#/me/payslips' }, user);
    } else if (action === 'paid') {
      if (![HR, ACC].includes(user.role)) throw new AppError(403, 'HR or accounts mark the payroll paid');
      if (r.status !== 'APPROVED') throw conflict('Only an approved payroll can be marked paid');
      const d = reqDay(body.paid_date, 'date paid');
      if (d < monthStart(r.month)) throw bad('The payroll cannot be paid before its month');
      S.assertOpen(db, d);
      const from = require('./paysource').paidFrom(db, body, 'BANK');   // which bank account paid it (audit MO-11)
      set('PAID', ', paid_by=?, paid_at=?, paid_date=?, paid_account_id=?', [user.id, now(), d, from.bank_account_id]);
    } else if (action === 'cancel') {
      hrOnly(user);
      if (!['DRAFT', 'CHECKED'].includes(r.status)) throw conflict('An approved payroll cannot be cancelled');
      const reason = txt(body.reason ?? body.note, 'Reason', 300, true);
      set('CANCELLED', ', cancelled_by=?, cancelled_at=?, cancel_reason=?', [user.id, now(), reason]);
    } else throw bad('Invalid action');
    audit(db, user, 'HR_PAYROLL', 'hr_payrun', r.id, `Payroll ${r.month}: ${action.replace('_', ' ')}${note ? ` — ${note}` : ''}`);
  });
  if (action === 'check') N.notify(db, N.roleUsers(db, ACC), { kind: 'REQUEST', title: `Payroll ${r.month} was sent to the CFO`, body: 'You can look at it, and send it back if something is wrong.', link: `#/hr/payroll/${r.id}` }, user);
  if (action === 'check') N.notify(db, N.roleUsers(db, CFO), { kind: 'REQUEST', title: `Payroll ${r.month} to approve`, link: `#/hr/payroll/${r.id}` }, user);
  return getPayrun(db, user, r.id);
}
function listPayruns(db, user) {
  payOnly(user);
  return { runs: db.prepare('SELECT r.*, u.name AS created_by_name FROM hr_payruns r JOIN users u ON u.id=r.created_by ORDER BY r.month DESC, r.id DESC').all() };
}
function getPayrun(db, user, rid) {
  payOnly(user);
  const r = getRun(db, rid);
  const names = (k) => (r[k] ? db.prepare('SELECT name FROM users WHERE id=?').get(r[k])?.name : null);
  const lines = db.prepare(`SELECT l.*, s.staff_no, s.name, s.job_title, COALESCE(b.branch_name, s.workplace) AS place FROM hr_payrun_lines l JOIN staff s ON s.id=l.staff_id
    LEFT JOIN branches b ON b.id=l.branch_id WHERE l.run_id=? ORDER BY s.staff_no`).all(r.id).map((l) => ({ ...l, detail: J(l.detail, {}) }));
  const items = db.prepare('SELECT i.*, s.staff_no, s.name FROM hr_payrun_items i JOIN staff s ON s.id=i.staff_id WHERE i.run_id=? AND i.removed_at IS NULL ORDER BY i.id').all(r.id);
  const bulk = loadPay(db, r.month, r.id), prev = lastRun(db, r.month), was = new Map((prev?.lines || []).map((l) => [l.staff_id, l.net_h]));
  for (const l of lines) l.before_h = was.get(l.staff_id) ?? null;
  const working = ['DRAFT', 'CHECKED'].includes(r.status), closed = T.monthClosed(db, r.month);
  const redo = working && (!closed || isStale(lines, computeAll(db, r.month, r.id, bulk)));
  const checks = checksOf(bulk, r.month, lines, prev, r);
  audit(db, user, 'HR_PAY_VIEW', 'hr_payrun', r.id, `Payroll ${r.month} opened`);
  return {
    run: { ...r, created_by_name: names('created_by'), checked_by_name: names('checked_by'), approved_by_name: names('approved_by'), paid_by_name: names('paid_by') },
    lines, items,
    totals: Object.fromEntries(COUNTED.map((k) => [k, total(lines, k)])),
    checks, compare: compareRuns(bulk, lines, prev), closed, redo, late: { on: !!bulk.settings.late_deduct, free_min: bulk.settings.late_free_min },
    notes: lines.filter((l) => l.detail.notes?.length).map((l) => ({ staff_no: l.staff_no, name: l.name, notes: l.detail.notes })),
    can: { edit: isHr(user) && r.status === 'DRAFT', check: isHr(user) && r.status === 'DRAFT' && !redo && !checks.some((c) => c.level === 'STOP'), approve: user.role === CFO && r.status === 'CHECKED' && !redo,
      paid: [HR, ACC].includes(user.role) && r.status === 'APPROVED', cancel: isHr(user) && ['DRAFT', 'CHECKED'].includes(r.status), send_back: r.status === 'CHECKED', bank_file: ['APPROVED', 'PAID'].includes(r.status) },
  };
}
// The bank file (WPS, uploaded through Mudad or the bank). The columns follow the usual WPS layout; HR checks them
// against the bank's own template before the first upload.
const WPS_HEAD = ['Employee Number', 'Employee Name', 'National ID / Iqama', 'IBAN', 'Bank', 'Basic Salary', 'Housing Allowance', 'Other Earnings', 'Deductions', 'Net Salary', 'Payment Month'];
const wpsText = (rows) => {
  const q = (v) => { const s = String(v ?? ''); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  return '\ufeff' + [WPS_HEAD, ...rows].map((r) => r.map(q).join(',')).join('\r\n') + '\r\n';
};
// Someone without an IBAN or ID number does not hold up everyone else: without_missing leaves them out, on record.
function bankFile(db, user, rid, { without_missing } = {}) {
  payOnly(user);
  const r = getRun(db, rid);
  if (!['APPROVED', 'PAID'].includes(r.status)) throw conflict('The bank file is made after the CFO approves the payroll');
  const all = db.prepare(`SELECT l.*, s.staff_no, s.name, s.name_en, p.id_number, p.iban, p.bank_name FROM hr_payrun_lines l JOIN staff s ON s.id=l.staff_id
    LEFT JOIN hr_profiles p ON p.staff_id=l.staff_id WHERE l.run_id=? AND l.net_h>0 ORDER BY s.staff_no`).all(r.id);
  const missing = all.filter((x) => !x.iban || !x.id_number), rows = all.filter((x) => x.iban && x.id_number);
  if (missing.length && without_missing !== '1') throw conflict(`IBAN or ID number missing for: ${missing.slice(0, 10).map((x) => x.staff_no).join(', ')}${missing.length > 10 ? '…' : ''}`);
  const lines = rows.map((x) => {
    const d = J(x.detail, {}), housing = d.housing_h ?? round((d.salary.housing_h * d.paid_days) / 30);
    return [x.staff_no, x.name_en || x.name, x.id_number, x.iban, x.bank_name || '', sar(x.basic_h), sar(housing), sar(x.allowances_h - housing + x.overtime_h + x.additions_h), sar(x.gross_h - x.net_h), sar(x.net_h), r.month];
  });
  audit(db, user, 'HR_PAY_VIEW', 'hr_payrun', r.id, `Bank file for ${r.month} made${missing.length ? `, without ${missing.map((x) => x.staff_no).join(', ')} (no IBAN or ID number)` : ''}`);
  return { text: wpsText(lines) };
}
// A try-out of the bank file before the first payroll: two or three people, SAR 1 each, in exactly the same columns.
// It is not a payroll: nothing is saved but the note of who made it.
function bankTest(db, user, query = {}) {
  hrOnly(user);
  const ids = [...new Set(String(query.staff || '').split(',').filter(Boolean).map((x) => id(x, 'person')))];
  if (ids.length < 2 || ids.length > 3) throw bad('Choose two or three people');
  const rows = db.prepare(`SELECT s.id, s.staff_no, s.name, s.name_en, p.id_number, p.iban, p.bank_name FROM staff s LEFT JOIN hr_profiles p ON p.staff_id=s.id
    WHERE s.status='ACTIVE' AND s.id IN (${ids.map(() => '?').join(',')}) ORDER BY s.staff_no`).all(...ids);
  if (rows.length !== ids.length) throw bad('Choose people who work here now');
  const poor = rows.filter((x) => !x.id_number || !x.iban || !ibanOk(x.iban));
  if (poor.length) throw conflict(`The ID number or a correct IBAN is missing for: ${poor.map((x) => x.staff_no).join(', ')}`);
  audit(db, user, 'HR_PAY_VIEW', 'hr', null, `Test bank file made for ${rows.map((x) => x.staff_no).join(', ')} (SAR 1 each)`);
  return { text: wpsText(rows.map((x) => [x.staff_no, x.name_en || x.name, x.id_number, x.iban, x.bank_name || '', '1.00', '0.00', '0.00', '0.00', '1.00', today().slice(0, 7)])) };
}
// A payslip: the person's own (once approved), or for payroll readers.
function payslip(db, user, { run_id, staff_id }) {
  const r = getRun(db, run_id);
  const sid = staff_id ? id(staff_id, 'person') : myStaff(db, user);
  const self = staffOf(db, user) === sid;
  if (!self && !canReadPay(user)) throw notFound('Not found');
  if (self && !['APPROVED', 'PAID'].includes(r.status)) throw notFound('Not found');
  const l = db.prepare('SELECT * FROM hr_payrun_lines WHERE run_id=? AND staff_id=?').get(r.id, sid);
  if (!l) throw notFound('Not found');
  logPayView(db, user, sid, `payslip ${r.month}`);
  const s = staffRow(db, sid), p = T.internal.profileOf(db, sid), st = H.settings(db);
  return { company: st.company_name, company_ar: st.company_name_ar, month: r.month, status: r.status, paid_date: r.paid_date,
    person: { staff_no: s.staff_no, name: s.name, name_en: s.name_en, job_title: s.job_title, department: s.department, place: s.branch_name || s.workplace, id_number: p.id_number, iban: p.iban ? `${p.iban.slice(0, 4)}…${p.iban.slice(-4)}` : null },
    line: { ...l, detail: J(l.detail, {}) } };
}
function myPayslips(db, user) {
  const sid = myStaff(db, user);
  return { payslips: db.prepare("SELECT r.id AS run_id, r.month, r.status, r.paid_date, l.net_h FROM hr_payrun_lines l JOIN hr_payruns r ON r.id=l.run_id WHERE l.staff_id=? AND r.status IN ('APPROVED','PAID') ORDER BY r.month DESC").all(sid) };
}

// ───────────────────────── salary advances ─────────────────────────
function askAdvance(db, user, body) {
  const sid = myStaff(db, user);
  const st = H.settings(db);
  const amount = sarToH(body.amount, 'Amount', { required: true });
  if (!amount) throw bad('The amount must be more than zero');
  const months = Number(body.months);
  if (!Number.isInteger(months) || months < 1 || months > st.advance_max_months) throw bad(`Repay in 1 to ${st.advance_max_months} months`);
  const sal = salaryOn(db, sid, today());
  if (!sal) throw conflict('Your pay is not in the system yet. Ask HR.');
  if (amount > totalOf(sal) * 3) throw bad('An advance is at most three months of pay');
  const open = db.prepare('SELECT a.* FROM hr_advances a WHERE a.staff_id=?').all(sid).find((a) => repaidOf(db, a.id) < a.amount_h);
  if (open) throw conflict('You still have an advance being repaid');
  if (db.prepare("SELECT 1 FROM hr_requests WHERE kind='ADVANCE' AND staff_id=? AND status IN ('MANAGER','HR','CFO')").get(sid)) throw conflict('An advance request is already waiting');
  const reason = txt(body.reason, 'Reason', 300, true);
  return { id: H.newRequest(db, user, 'ADVANCE', sid, { amount_h: amount, months, monthly_h: Math.ceil(amount / months) }, reason) };
}
function startAdvance(db, user, r, data) {
  const first = nextMonth(today().slice(0, 7));
  db.prepare('INSERT INTO hr_advances (request_id, staff_id, amount_h, months, first_month, created_at) VALUES (?,?,?,?,?,?)').run(r.id, r.staff_id, data.amount_h, data.months, first, now());
  N.notify(db, [...H.internal.hrUsers(db), ...N.roleUsers(db, ACC)], { kind: 'REQUEST', title: `Advance #${r.id} approved: pay it out`, link: '#/hr/advances' }, user);
}
function listAdvances(db, user) {
  payOnly(user);
  return { advances: db.prepare('SELECT a.*, s.staff_no, s.name FROM hr_advances a JOIN staff s ON s.id=a.staff_id ORDER BY a.id DESC').all().map((a) => {
    const repaid = repaidOf(db, a.id);
    return { ...a, repaid_h: repaid, left_h: a.amount_h - repaid, pauses: db.prepare('SELECT month, reason FROM hr_advance_pauses WHERE advance_id=? ORDER BY month').all(a.id) };
  }) };
}
function payAdvance(db, user, advId, body) {
  if (![HR, ACC].includes(user.role)) throw new AppError(403, 'HR or accounts pay advances out');
  const a = db.prepare('SELECT * FROM hr_advances WHERE id=?').get(id(advId, 'advance'));
  if (!a) throw notFound('Not found');
  if (a.paid_date) throw conflict('Already paid out');
  const d = reqDay(body.paid_date, 'date paid');
  S.assertOpen(db, d);
  const method = body.method === 'CASH' ? 'CASH' : 'BANK';
  const first = body.first_month ? reqMonth(body.first_month) : (d.slice(0, 7) < a.first_month ? a.first_month : nextMonth(d.slice(0, 7)));
  if (db.prepare("SELECT 1 FROM hr_payruns WHERE month>=? AND status IN ('APPROVED','PAID')").get(first)) throw conflict('Repayment must start after the last approved payroll');
  // where the money came from: the bank account, or for cash the petty cash box, which records the cash going out (audit MO-11, PA-5)
  const from = require('./paysource').paidFrom(db, body, method);
  return db.tx(() => {
    db.prepare('UPDATE hr_advances SET paid_date=?, paid_by=?, method=?, first_month=?, bank_account_id=?, box_id=? WHERE id=?').run(d, user.id, method, first, from.bank_account_id, from.box_id, a.id);
    if (from.box_id) {
      const s = db.prepare('SELECT staff_no FROM staff WHERE id=?').get(a.staff_id);
      require('./pettycash').hrMove(db, user, { box_id: from.box_id, kind: 'EXPENSE', date: d, amount_h: a.amount_h, account_id: require('./ledger').accountFor(db, 'EMP_ADVANCES'), description: `Salary advance #${a.id} to ${s.staff_no}`, hr_ref: `HRA:${a.id}` });
    }
    audit(db, user, 'HR_ADVANCE', 'hr_person', a.staff_id, `Advance #${a.id} paid out on ${d}${from.box_id ? ' in cash from petty cash' : from.bank_account_id ? ' by bank transfer' : ''}; repaid from ${first}`);
    return { ok: true };
  });
}
function pauseAdvance(db, user, advId, body) {
  hrOnly(user);
  const a = db.prepare('SELECT * FROM hr_advances WHERE id=?').get(id(advId, 'advance'));
  if (!a) throw notFound('Not found');
  const m = reqMonth(body.month);
  if (db.prepare("SELECT 1 FROM hr_payruns WHERE month=? AND status IN ('APPROVED','PAID')").get(m)) throw conflict('That month’s payroll is already approved');
  if (db.prepare('SELECT 1 FROM hr_advance_pauses WHERE advance_id=? AND month=?').get(a.id, m)) throw conflict('This advance is already paused for that month');
  db.prepare('INSERT INTO hr_advance_pauses (advance_id, month, reason, set_by, set_at) VALUES (?,?,?,?,?)').run(a.id, m, txt(body.reason, 'Reason', 300, true), user.id, now());
  audit(db, user, 'HR_ADVANCE', 'hr_person', a.staff_id, `Advance #${a.id} paused for ${m}`);
  return { ok: true };
}
function myAdvances(db, user) {
  const sid = myStaff(db, user);
  return { advances: db.prepare('SELECT * FROM hr_advances WHERE staff_id=? ORDER BY id DESC').all(sid).map((a) => ({ ...a, left_h: a.amount_h - repaidOf(db, a.id) })),
    requests: db.prepare("SELECT id, status, data, reason, created_at FROM hr_requests WHERE kind='ADVANCE' AND staff_id=? ORDER BY id DESC").all(sid).map((r) => ({ ...r, data: J(r.data, {}) })) };
}

// ───────────────────────── end of service ─────────────────────────
const LEAVE_REASONS = ['RESIGNED', 'ENDED', 'DISMISSED_ART80', 'CONTRACT_END', 'OTHER'];
/** Gratuity by the Labor Law: half a month's wage a year for the first five years, a full month after; on resignation a third
    (2–5 years), two thirds (5–10 years) or all (10 years or more), nothing under 2 years; nothing on dismissal under Article 80. */
function gratuity(wageH, start, end, reason = 'ENDED') {
  if (!start || end < start) return { years: 0, full_h: 0, share: 0, amount_h: 0 };
  // whole years by anniversary, then the days left as a part of a year
  const stop = addDays(end, 1);
  let whole = Number(stop.slice(0, 4)) - Number(start.slice(0, 4));
  const anniv = (n) => { const y = Number(start.slice(0, 4)) + n; const d = `${y}${start.slice(4)}`; return d.endsWith('-02-29') && !H.internal.isDate(d) ? `${y}-02-28` : d; };
  if (anniv(whole) > stop) whole--;
  const years = whole + daysBetween(anniv(whole), stop) / 365;
  const full = wageH * (Math.min(years, 5) * 0.5 + Math.max(0, years - 5));
  let share = 1;
  if (reason === 'DISMISSED_ART80') share = 0;
  else if (reason === 'RESIGNED') share = years < 2 ? 0 : years < 5 ? 1 / 3 : years < 10 ? 2 / 3 : 1;
  return { years: Math.round(years * 100) / 100, full_h: round(full), share, amount_h: round(full * share) };
}
function liabilityOn(db, day) {
  const out = [], pay = new Map();
  for (const r of db.prepare('SELECT * FROM hr_salaries WHERE effective_from<=? ORDER BY effective_from, id').all(day)) pay.set(r.staff_id, r); // the last one counts
  for (const s of db.prepare("SELECT s.id, s.branch_id, p.start_date FROM staff s JOIN hr_profiles p ON p.staff_id=s.id WHERE s.status='ACTIVE' OR s.left_on>?").all(day)) {
    if (!s.start_date || s.start_date > day) continue;
    const sal = pay.get(s.id);
    if (!sal) continue;
    const g = gratuity(totalOf(sal), s.start_date, day);
    out.push({ staff_id: s.id, branch_id: s.branch_id, ...g });
  }
  return out;
}
function eosbReport(db, user) {
  payOnly(user);
  const t = today();
  const rows = liabilityOn(db, t).map((r) => { const s = staffRow(db, r.staff_id); return { ...r, staff_no: s.staff_no, name: s.name, place: s.branch_name || s.workplace, start_date: T.internal.profileOf(db, r.staff_id).start_date }; });
  return { as_of: t, rows, total_h: rows.reduce((a, r) => a + r.full_h, 0) };
}
function settlementPreview(db, user, sidRaw, body) {
  hrOnly(user);
  const sid = id(sidRaw, 'person');
  const last = reqDay(body.last_day, 'last day');
  const reason = LEAVE_REASONS.includes(body.reason) ? body.reason : null;
  if (!reason) throw bad('Choose why the person is leaving');
  const p = T.internal.profileOf(db, sid);
  if (!p.start_date) throw conflict('The start date is not in the file');
  const sal = salaryOn(db, sid, last);
  if (!sal) throw conflict('The pay is not in the file');
  const wage = totalOf(sal);
  const g = gratuity(wage, p.start_date, last, reason);
  const annual = db.prepare("SELECT * FROM hr_leave_types WHERE code='ANNUAL'").get();
  const bal = annual ? T.balanceOf(db, sid, annual, last) : { known: false };
  const leaveDays = bal.known ? Math.max(0, bal.balance) : 0;
  const leavePay = round((leaveDays * wage) / 30);
  const advances = db.prepare('SELECT * FROM hr_advances WHERE staff_id=? AND paid_date IS NOT NULL').all(sid).map((a) => ({ id: a.id, h: a.amount_h - repaidOf(db, a.id) })).filter((a) => a.h > 0);
  const advH = advances.reduce((a, x) => a + x.h, 0);
  return { staff_id: sid, last_day: last, reason, wage_h: wage, gratuity: g, leave_days: leaveDays, leave_pay_h: leavePay, advances, advances_h: advH, custody_h: C.heldOf(db, sid), total_h: g.amount_h + leavePay - advH,
    note: 'The last month’s salary is paid in that month’s payroll.' };
}
function createSettlement(db, user, sidRaw, body) {
  const pv = settlementPreview(db, user, sidRaw, body);
  // one settlement per employment: a person who came back (new start date after the old last day) can be settled again
  const startDate = db.prepare('SELECT start_date FROM hr_profiles WHERE staff_id=?').get(pv.staff_id)?.start_date || null;
  if (db.prepare("SELECT 1 FROM hr_settlements WHERE staff_id=? AND status IN ('DRAFT','APPROVED','PAID') AND NOT (? IS NOT NULL AND last_day < ?)").get(pv.staff_id, startDate, startDate)) throw conflict('A settlement for this person already exists');
  const sidNew = lastId(db.prepare("INSERT INTO hr_settlements (staff_id, last_day, reason, detail, gratuity_h, leave_pay_h, advances_h, total_h, status, created_by, created_at) VALUES (?,?,?,?,?,?,?,?,'DRAFT',?,?)")
    .run(pv.staff_id, pv.last_day, pv.reason, JSON.stringify(pv), pv.gratuity.amount_h, pv.leave_pay_h, pv.advances_h, pv.total_h, user.id, now()));
  audit(db, user, 'HR_SETTLEMENT', 'hr_person', pv.staff_id, `Final settlement drafted (last day ${pv.last_day})`);
  N.notify(db, N.roleUsers(db, CFO), { kind: 'REQUEST', title: `Final settlement to approve: ${staffRow(db, pv.staff_id).name}`, link: '#/hr/eosb' }, user);
  return { id: sidNew, ...pv };
}
function listSettlements(db, user) {
  payOnly(user);
  return { settlements: db.prepare('SELECT x.*, s.staff_no, s.name, s.status AS staff_status, s.left_on FROM hr_settlements x JOIN staff s ON s.id=x.staff_id ORDER BY x.id DESC').all()
    .map((x) => ({ ...x, detail: J(x.detail, {}), custody_h: C.heldOf(db, x.staff_id), left: x.staff_status === 'LEFT', left_differs: x.staff_status === 'LEFT' && x.left_on !== x.last_day })) };
}
function stepSettlement(db, user, xId, body) {
  const x = db.prepare('SELECT * FROM hr_settlements WHERE id=?').get(id(xId, 'settlement'));
  if (!x) throw notFound('Not found');
  let left = null; // { marked, left_on } once the person is marked as left (staff.js)
  if (body.action === 'approve') {
    if (user.role !== CFO) throw new AppError(403, 'The CFO approves settlements');
    if (x.status !== 'DRAFT') throw conflict('Not waiting for approval');
    // a payroll approved in between may have taken an instalment already
    const owed = db.prepare('SELECT id, amount_h FROM hr_advances WHERE staff_id=? AND paid_date IS NOT NULL').all(x.staff_id).reduce((a, d) => a + Math.max(0, d.amount_h - repaidOf(db, d.id)), 0);
    if (owed !== x.advances_h) throw conflict('The advance left to repay has changed since this settlement was made. HR cancels it and makes it again.');
    db.tx(() => { db.prepare("UPDATE hr_settlements SET status='APPROVED', approved_by=?, approved_at=? WHERE id=?").run(user.id, now(), x.id); left = ST.leftBySettlement(db, user, x.staff_id, x.last_day, x.reason); });
  } else if (body.action === 'paid') {
    if (![HR, ACC].includes(user.role)) throw new AppError(403, 'HR or accounts mark it paid');
    if (x.status !== 'APPROVED') throw conflict('Only an approved settlement can be paid');
    const d = reqDay(body.paid_date, 'date paid');
    S.assertOpen(db, d);
    // where the money came from (audit MO-11, PA-5): cash comes out of a petty cash box, which records it
    const method = body.method === 'CASH' ? 'CASH' : 'BANK', from = require('./paysource').paidFrom(db, body, method);
    db.tx(() => {
      db.prepare("UPDATE hr_settlements SET status='PAID', paid_date=?, paid_method=?, bank_account_id=?, box_id=? WHERE id=?").run(d, method, from.bank_account_id, from.box_id, x.id);
      left = ST.leftBySettlement(db, user, x.staff_id, x.last_day, x.reason);
      if (from.box_id && x.total_h > 0) {   // nothing to pay: nothing leaves the box
        const s = db.prepare('SELECT staff_no FROM staff WHERE id=?').get(x.staff_id);
        require('./pettycash').hrMove(db, user, { box_id: from.box_id, kind: 'EXPENSE', date: d, amount_h: x.total_h, account_id: require('./ledger').accountFor(db, 'SALARIES_PAYABLE'), description: `Final settlement #${x.id} of ${s.staff_no}`, hr_ref: `HRS:${x.id}` });
      }
    });
  } else if (body.action === 'cancel') {
    hrOnly(user);
    if (x.status !== 'DRAFT') throw conflict('Only a draft can be cancelled');
    db.prepare("UPDATE hr_settlements SET status='CANCELLED' WHERE id=?").run(x.id);
  } else throw bad('Invalid action');
  audit(db, user, 'HR_SETTLEMENT', 'hr_person', x.staff_id, `Final settlement ${body.action}`);
  // the person's own leaving date wins when the administrator marked them as left on another day; the screen shows both
  const warning = left && left.marked && left.left_on !== x.last_day ? `Already marked as left on ${left.left_on}, not on the settlement's last day ${x.last_day}` : null;
  return { ok: true, left: left?.marked || false, ...(warning ? { warning } : {}) };
}

// ───────────────────────── letters ─────────────────────────
const LETTER_KINDS = { SALARY: 'Salary certificate', EMPLOYMENT: 'Employment letter', EXPERIENCE: 'Experience letter' };
function askLetter(db, user, body) {
  const sid = myStaff(db, user);
  if (!LETTER_KINDS[body.kind]) throw bad('Choose the letter');
  const lang = body.lang === 'ar' ? 'ar' : 'en';
  const addressee = txt(body.addressee, 'Addressed to', 120) || (lang === 'ar' ? 'إلى من يهمه الأمر' : 'To whom it may concern');
  // letters go straight to HR
  return { id: H.newRequest(db, user, 'LETTER', sid, { kind: body.kind, lang, addressee }, txt(body.reason, 'Purpose', 200), { startAt: 'HR' }) };
}
function letterBody(db, sid, kind, lang, addressee) {
  const s = staffRow(db, sid), p = T.internal.profileOf(db, sid), st = H.settings(db), t = today();
  const sal = salaryOn(db, sid, t);
  const name = lang === 'ar' ? (p.name_ar || s.name) : (s.name_en || s.name);
  const idn = p.id_number || '—', job = s.job_title || '—', since = p.start_date || '—', nat = p.nationality || '—';
  const company = lang === 'ar' ? st.company_name_ar : st.company_name;
  const leftTo = s.status === 'LEFT' && s.left_on ? s.left_on : null;
  if (lang === 'ar') {
    const base = `${addressee}\n\nتشهد ${company} بأن السيد/ة ${name}، ${nat} الجنسية، ويحمل هوية/إقامة رقم ${idn}، ${leftTo ? `عمل لديها من ${since} إلى ${leftTo}` : `يعمل لديها منذ ${since}`} بوظيفة ${job}.`;
    const pay = kind === 'SALARY' && sal ? `\n\nويتقاضى راتباً شهرياً إجمالياً قدره ${sar(totalOf(sal))} ريال سعودي (الأساسي ${sar(sal.basic_h)} ريال، وبدل السكن ${sar(sal.housing_h)} ريال، وبدلات أخرى ${sar(sal.transport_h + sal.food_h + sal.other_h)} ريال).` : '';
    return `${base}${pay}\n\nوقد أُعطيت له/لها هذه الشهادة بناءً على طلبه/طلبها دون أدنى مسؤولية على الشركة.`;
  }
  const base = `${addressee}\n\nThis is to certify that ${name}, ${nat} national, holder of ID/Iqama number ${idn}, ${leftTo ? `worked for ${company} from ${since} to ${leftTo}` : `has been working for ${company} since ${since}`} as ${job}.`;
  const pay = kind === 'SALARY' && sal ? `\n\nTheir total monthly salary is SAR ${sar(totalOf(sal))} (basic SAR ${sar(sal.basic_h)}, housing SAR ${sar(sal.housing_h)}, other allowances SAR ${sar(sal.transport_h + sal.food_h + sal.other_h)}).` : '';
  const exp = kind === 'EXPERIENCE' ? '\n\nDuring this time they carried out their duties well. We wish them every success.' : '';
  return `${base}${pay}${exp}\n\nThis letter is issued at their request and carries no liability for the company.`;
}
function issueLetter(db, user, r, data) {
  const y = today().slice(0, 4);
  const n = db.prepare('SELECT COUNT(*) n FROM hr_letters WHERE ref_no LIKE ?').get(`HR-${y}-%`).n + 1;
  const ref = `HR-${y}-${String(n).padStart(4, '0')}`;
  db.prepare('INSERT INTO hr_letters (request_id, staff_id, kind, addressee, lang, ref_no, body, issued_by, issued_at) VALUES (?,?,?,?,?,?,?,?,?)')
    .run(r.id, r.staff_id, data.kind, data.addressee, data.lang, ref, letterBody(db, r.staff_id, data.kind, data.lang, data.addressee), user.id, now());
}
function getLetter(db, user, lid) {
  const l = db.prepare('SELECT * FROM hr_letters WHERE id=?').get(id(lid, 'letter'));
  if (!l) throw notFound('Not found');
  if (staffOf(db, user) !== l.staff_id && !isHr(user)) throw notFound('Not found');
  const st = H.settings(db);
  return { ...l, title: LETTER_KINDS[l.kind], company: l.lang === 'ar' ? st.company_name_ar : st.company_name, signatory: st.letter_signatory, issued_by_name: db.prepare('SELECT name FROM users WHERE id=?').get(l.issued_by)?.name, date: l.issued_at.slice(0, 10) };
}
function myLetters(db, user) {
  const sid = myStaff(db, user);
  return { letters: db.prepare('SELECT id, kind, ref_no, lang, issued_at FROM hr_letters WHERE staff_id=? ORDER BY id DESC').all(sid).map((l) => ({ ...l, title: LETTER_KINDS[l.kind] })),
    requests: db.prepare("SELECT id, status, data, created_at FROM hr_requests WHERE kind='LETTER' AND staff_id=? AND status IN ('HR','REFUSED') ORDER BY id DESC").all(sid).map((r) => ({ ...r, data: J(r.data, {}) })) };
}

// ───────────────────────── reports ─────────────────────────
function headcount(db, user, { from, to } = {}) {
  if (!H.internal.canReadFiles(user)) throw new AppError(403, 'HR access only');
  const t = today(), f = from ? reqDay(from, 'from') : `${t.slice(0, 7)}-01`, e = to ? reqDay(to, 'to') : t;
  const rows = db.prepare(`SELECT s.id, s.department, COALESCE(b.branch_name, s.workplace) AS place, s.status, s.left_on, p.saudi, p.start_date FROM staff s LEFT JOIN branches b ON b.id=s.branch_id LEFT JOIN hr_profiles p ON p.staff_id=s.id`).all();
  const active = rows.filter((r) => r.status === 'ACTIVE');
  const group = (k) => { const m = new Map(); for (const r of active) { const g = r[k] || '—'; const x = m.get(g) || { name: g, people: 0, saudi: 0 }; x.people++; if (r.saudi) x.saudi++; m.set(g, x); } return [...m.values()].sort((a, b) => b.people - a.people); };
  return { from: f, to: e, active: active.length, saudi: active.filter((r) => r.saudi).length, saudization_pct: active.length ? Math.round((1000 * active.filter((r) => r.saudi).length) / active.length) / 10 : 0,
    joiners: rows.filter((r) => r.start_date && r.start_date >= f && r.start_date <= e).length, leavers: rows.filter((r) => r.left_on && r.left_on >= f && r.left_on <= e).length,
    by_department: group('department'), by_place: group('place') };
}
function payrollCost(db, user, { from, to } = {}) {
  payOnly(user);
  const f = from && H.internal.isMonth(from) ? from : prevMonth(today().slice(0, 7)).slice(0, 4) + '-01', e = to && H.internal.isMonth(to) ? to : today().slice(0, 7);
  const rows = db.prepare(`SELECT r.month, l.department, COALESCE(b.branch_name, s.workplace) AS place, SUM(l.gross_h) gross_h, SUM(l.net_h) net_h, SUM(l.gosi_er_h) gosi_er_h, SUM(l.overtime_h) overtime_h, COUNT(*) people
    FROM hr_payrun_lines l JOIN hr_payruns r ON r.id=l.run_id JOIN staff s ON s.id=l.staff_id LEFT JOIN branches b ON b.id=l.branch_id
    WHERE r.status IN ('APPROVED','PAID') AND r.month>=? AND r.month<=? GROUP BY r.month, l.department, COALESCE(b.branch_name, s.workplace) ORDER BY r.month`).all(f, e);
  const byMonth = new Map();
  for (const r of rows) { const x = byMonth.get(r.month) || { month: r.month, gross_h: 0, net_h: 0, gosi_er_h: 0, overtime_h: 0, cost_h: 0 }; x.gross_h += r.gross_h; x.net_h += r.net_h; x.gosi_er_h += r.gosi_er_h; x.overtime_h += r.overtime_h; x.cost_h += r.gross_h + r.gosi_er_h; byMonth.set(r.month, x); }
  return { from: f, to: e, rows, months: [...byMonth.values()] };
}
/** until: count the days up to this one only (a report sent by email covers finished days). */
function attendanceReport(db, user, { month } = {}, until = null) {
  const m = month ? reqMonth(month) : today().slice(0, 7);
  let ids;
  if (H.internal.canReadFiles(user)) ids = db.prepare("SELECT id FROM staff WHERE status='ACTIVE' ORDER BY staff_no").all().map((r) => r.id);
  else ids = H.internal.teamOf(db, myStaff(db, user));
  const bulk = T.loadDays(db, monthStart(m), monthEnd(m));
  const rows = ids.map((sid) => { const s = bulk.staff.get(sid); const v = T.monthView(db, sid, m, bulk, until); return { staff_id: sid, staff_no: s.staff_no, name: s.name, place: s.branch_name || s.workplace, ...v.totals, worked_h: Math.round(v.totals.worked_min / 6) / 10 }; });
  // best first: fewest absences, then least lateness
  rows.sort((a, b) => a.absent_days - b.absent_days || a.late_min - b.late_min || a.missing_punch - b.missing_punch || a.name.localeCompare(b.name));
  return { month: m, rows };
}
function leaveReport(db, user) {
  if (!H.internal.canReadFiles(user)) throw new AppError(403, 'HR access only');
  const t = today(), annual = db.prepare("SELECT * FROM hr_leave_types WHERE code='ANNUAL'").get();
  return { as_of: t, rows: db.prepare("SELECT id, staff_no, name FROM staff WHERE status='ACTIVE' ORDER BY staff_no").all().map((s) => ({ ...s, annual: annual ? T.balanceOf(db, s.id, annual, t) : null })) };
}
function hrHome(db, user) {
  const t = today();
  const out = { today: t };
  if (H.internal.canReadFiles(user)) {
    const b = T.board(db, user, {});
    out.board = b.totals;
    out.expiring = H.expiringDocuments(db, user, { days: 30 }).length;
    out.custody_left = C.leftHolding(db);
    out.waiting = isHr(user) ? db.prepare(`SELECT r.kind, COUNT(*) n FROM hr_requests r WHERE ${H.internal.AT_HR} GROUP BY r.kind`).all() : [];
    out.phones = isHr(user) ? db.prepare("SELECT COUNT(*) n FROM hr_devices WHERE status='PENDING'").get().n : 0;
    out.docs_to_check = isHr(user) ? db.prepare("SELECT COUNT(*) n FROM hr_documents WHERE status='PENDING'").get().n : 0;
    out.last_run = canReadPay(user) ? db.prepare("SELECT id, month, status, net_h FROM hr_payruns WHERE status<>'CANCELLED' ORDER BY month DESC LIMIT 1").get() || null : undefined;
    const last = prevMonth(t.slice(0, 7)); // last month's payroll is not made yet
    out.payroll_due = isHr(user) && !db.prepare("SELECT 1 FROM hr_payruns WHERE month=? AND status<>'CANCELLED'").get(last) && db.prepare('SELECT 1 FROM hr_salaries LIMIT 1').get() ? last : null;
    out.headcount = headcount(db, user, {});
  }
  const me = staffOf(db, user);
  if (me) out.team_waiting = db.prepare("SELECT COUNT(*) n FROM hr_requests WHERE status='MANAGER' AND staff_id IN (SELECT staff_id FROM hr_profiles WHERE manager_staff_id=?)").get(me).n;
  return out;
}

// ───────────────────────── the books ─────────────────────────
// Payroll (approved or paid) is booked at its month end; paying it, advances, the end-of-service provision (each month
// that has ended, from the month of the first approved payroll) and paid settlements are booked too.
function glEntries(ctx) {
  const { db } = ctx;
  const runs = db.prepare("SELECT * FROM hr_payruns WHERE status IN ('APPROVED','PAID') ORDER BY month").all();
  for (const r of runs) {
    const lines = [];
    let net = 0;
    for (const l of db.prepare('SELECT * FROM hr_payrun_lines WHERE run_id=?').all(r.id)) {
      const cost = l.net_h + l.gosi_emp_h + l.advance_h; // what the month's work cost after absences and other deductions
      lines.push({ a: ctx.acc('SALARIES'), v: cost, b: l.branch_id });
      if (l.gosi_er_h) lines.push({ a: ctx.acc('GOSI_EXP'), v: l.gosi_er_h, b: l.branch_id });
      lines.push({ a: ctx.acc('GOSI_PAYABLE'), v: -(l.gosi_emp_h + l.gosi_er_h) });
      if (l.advance_h) lines.push({ a: ctx.acc('EMP_ADVANCES'), v: -l.advance_h });
      net += l.net_h;
    }
    lines.push({ a: ctx.acc('SALARIES_PAYABLE'), v: -net });
    ctx.add({ source: `HRP:${r.id}`, date: monthEnd(r.month), ref: `Payroll ${r.month}`, memo: `Salaries for ${r.month} (${r.people} people)`, lines });
    if (r.status === 'PAID' && r.paid_date) {
      ctx.add({ source: `HRPP:${r.id}`, date: r.paid_date, ref: `Payroll ${r.month}`, memo: `Salaries for ${r.month} paid`, lines: [{ a: ctx.acc('SALARIES_PAYABLE'), v: net }, { a: r.paid_account_id ? ctx.acc(`BANK:${r.paid_account_id}`) : ctx.acc('CLEARING'), v: -net }] });
    }
  }
  // paid from a petty cash box: the box's own record carries the entry (src/pettycash.js), so nothing is booked twice
  for (const a of db.prepare('SELECT a.*, s.staff_no FROM hr_advances a JOIN staff s ON s.id=a.staff_id WHERE a.paid_date IS NOT NULL AND a.box_id IS NULL').all()) {
    const from = a.bank_account_id ? ctx.acc(`BANK:${a.bank_account_id}`) : ctx.acc(a.method === 'CASH' ? 'CASH_HQ' : 'CLEARING');
    ctx.add({ source: `HRA:${a.id}`, date: a.paid_date, ref: `Advance #${a.id}`, memo: `Salary advance to ${a.staff_no}`, lines: [{ a: ctx.acc('EMP_ADVANCES'), v: a.amount_h }, { a: from, v: -a.amount_h }] });
  }
  for (const x of db.prepare("SELECT x.*, s.staff_no, s.branch_id FROM hr_settlements x JOIN staff s ON s.id=x.staff_id WHERE x.status='PAID'").all()) {
    // paid in cash from a box: owed to the person until the box's record pays it (that record debits salaries payable)
    const from = x.box_id ? ctx.acc('SALARIES_PAYABLE') : x.bank_account_id ? ctx.acc(`BANK:${x.bank_account_id}`) : ctx.acc('CLEARING');
    const lines = [{ a: ctx.acc('EOSB_EXP'), v: x.gratuity_h, b: x.branch_id }, { a: ctx.acc('SALARIES'), v: x.leave_pay_h, b: x.branch_id }, { a: from, v: -x.total_h }];
    if (x.advances_h) lines.push({ a: ctx.acc('EMP_ADVANCES'), v: -x.advances_h });
    ctx.add({ source: `HRS:${x.id}`, date: x.paid_date, ref: `Settlement #${x.id}`, memo: `Final settlement of ${x.staff_no}`, lines });
  }
  // end-of-service provision: the change in what is owed, month by month
  if (runs.length) {
    const first = runs[0].month, last = prevMonth(ctx.today.slice(0, 7));
    let prev = liabilityOn(db, monthEnd(prevMonth(first))).reduce((a, r) => a + r.full_h, 0);
    if (prev) ctx.add({ source: 'HREO', date: monthEnd(prevMonth(first)), ref: 'End of service', memo: 'End-of-service owed when payroll started in the system', lines: [{ a: ctx.acc('OPENING'), v: prev }, { a: ctx.acc('EOSB_PROVISION'), v: -prev }] });
    for (let m = first; m <= last; m = nextMonth(m)) {
      const cur = liabilityOn(db, monthEnd(m)).reduce((a, r) => a + r.full_h, 0);
      const delta = cur - prev;
      if (delta) ctx.add({ source: `HRE:${m}`, date: monthEnd(m), ref: 'End of service', memo: `End-of-service provision for ${m}`, lines: [{ a: ctx.acc('EOSB_EXP'), v: delta }, { a: ctx.acc('EOSB_PROVISION'), v: -delta }] });
      prev = cur;
    }
  }
}

// what checks first and then saves runs under the write lock from start to end (locked.js)
const { locked } = require('./locked');
module.exports = {
  computeLine, payMonth, createRun: locked(createRun), recalcRun: locked(recalcRun), addItem: locked(addItem), addItems: locked(addItems), removeItem: locked(removeItem), setLate: locked(setLate), stepRun: locked(stepRun), listPayruns, getPayrun, bankFile, bankTest, payslip, myPayslips,
  askAdvance: locked(askAdvance), startAdvance, listAdvances, payAdvance: locked(payAdvance), pauseAdvance: locked(pauseAdvance), myAdvances,
  gratuity, eosbReport, settlementPreview, createSettlement: locked(createSettlement), listSettlements, stepSettlement: locked(stepSettlement),
  askLetter: locked(askLetter), issueLetter, getLetter, myLetters, LETTER_KINDS,
  headcount, payrollCost, attendanceReport, leaveReport, hrHome, glEntries,
  internal: { gosiOf, repaidOf, liabilityOn },
};
