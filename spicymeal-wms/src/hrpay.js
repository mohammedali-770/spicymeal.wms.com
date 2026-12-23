'use strict';
// HR money: the monthly payroll (with GOSI, attendance and leave deductions, overtime, one-off items and advance
// instalments), payslips, the bank (WPS) file, salary advances, end-of-service gratuity and final settlements,
// letters, the HR reports, and the entries payroll puts in the books.
//
// Payroll steps: HR closes attendance → HR makes the run (DRAFT) → accounts check it (CHECKED) → the CFO approves
// it (APPROVED, locked) → HR or accounts mark it paid when the bank confirms (PAID). Wages are worked out on a
// 30-day month, as is usual in Saudi payroll. Every amount is whole halalas.
const S = require('./services');
const H = require('./hr');
const T = require('./hrtime');
const N = require('./notify');
const C = require('./hrcustody');
const { AppError, bad, notFound, conflict, id, audit, now, today, addDays } = S;
const { HR, CFO, ACC, isHr, hrOnly, canReadPay, txt, reqDay, reqMonth, monthStart, monthEnd, nextMonth, prevMonth, daysBetween, eachDay, J,
  staffRow, staffOf, myStaff, loginsOf, logPayView, salaryOn, totalOf, sarToH, lastId } = H.internal;

const payOnly = (u) => { if (!canReadPay(u)) throw new AppError(403, 'Payroll access only'); };
const round = (x) => Math.round(x);
const sar = (h) => (h / 100).toFixed(2);

// ───────────────────────── one person's month ─────────────────────────
function gosiOf(st, saudi, sal) {
  const wage = Math.min(Math.max(sal.basic_h + sal.housing_h, st.gosi_min_wage * 100), st.gosi_max_wage * 100);
  const emp = round((wage * (saudi ? st.gosi_saudi_emp_pct : st.gosi_other_emp_pct)) / 100);
  const er = round((wage * (saudi ? st.gosi_saudi_er_pct : st.gosi_other_er_pct)) / 100);
  return { wage_h: wage, emp_h: emp, er_h: er };
}
function advancesDue(db, sid, month, runId = null) {
  const out = [];
  for (const a of db.prepare('SELECT * FROM hr_advances WHERE staff_id=? AND paid_date IS NOT NULL AND first_month<=? ORDER BY id').all(sid, month)) {
    const repaid = repaidOf(db, a.id, runId);
    const left = a.amount_h - repaid;
    if (left <= 0) continue;
    if (db.prepare('SELECT 1 FROM hr_advance_pauses WHERE advance_id=? AND month=?').get(a.id, month)) continue;
    out.push({ id: a.id, h: Math.min(Math.ceil(a.amount_h / a.months), left) });
  }
  return out;
}
// what has been taken back from pay for an advance, in approved or paid runs (and in the run being worked on)
function repaidOf(db, advId, exceptRun = null) {
  let n = 0;
  const sid = db.prepare('SELECT staff_id FROM hr_advances WHERE id=?').get(advId)?.staff_id ?? 0;
  for (const l of db.prepare("SELECT l.detail, l.run_id FROM hr_payrun_lines l JOIN hr_payruns r ON r.id=l.run_id WHERE l.staff_id=? AND l.advance_h>0 AND r.status IN ('APPROVED','PAID')").all(sid)) {
    if (l.run_id === exceptRun) continue;
    for (const a of J(l.detail, {}).advances || []) if (a.id === advId) n += a.h;
  }
  for (const s of db.prepare("SELECT detail FROM hr_settlements WHERE staff_id=? AND status IN ('APPROVED','PAID')").all(sid)) for (const a of J(s.detail, {}).advances || []) if (a.id === advId) n += a.h;
  return n;
}
/** The pay records that cover a part of a month, oldest first: [{ from, days, sal }]. The days add up to paidDays. */
function payParts(db, sid, from, to, paidDays, last) {
  const rows = db.prepare('SELECT * FROM hr_salaries WHERE staff_id=? AND effective_from<=? ORDER BY effective_from, id').all(sid, to);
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
/** Works out one person's pay for a month. null when they have no pay for it. bulk: T.loadDays for the month, when many are worked out. */
function computeLine(db, sid, month, runId, st = H.settings(db), bulk = null) {
  const ms = monthStart(month), me = monthEnd(month);
  const s = bulk?.staff.get(sid) || staffRow(db, sid), p = bulk ? bulk.profiles.get(sid) || {} : T.internal.profileOf(db, sid);
  const sal = salaryOn(db, sid, me);
  if (!sal) return null;
  const from = p.start_date && p.start_date > ms ? p.start_date : ms;
  const to = s.status === 'LEFT' && s.left_on && s.left_on < me ? s.left_on : me;
  if (from > to) return null;
  const notes = [];
  const fullMonth = from === ms && to === me;
  const paidDays = fullMonth ? 30 : Math.min(30, daysBetween(from, to) + 1);
  // a pay change during the month counts from its own day
  const parts = payParts(db, sid, from, to, paidDays, sal);
  const partOn = (day) => parts.reduce((a, x) => (x.from <= day ? x : a), parts[0]).sal;
  const over = (f) => parts.reduce((a, x) => a + f(x.sal) * x.days, 0) / 30;
  const dailyOn = (day) => totalOf(partOn(day)) / 30, dayHours = st.day_hours || 8;
  const basic = round(over((x) => x.basic_h)), allowances = round(over((x) => totalOf(x) - x.basic_h)), housing = round(over((x) => x.housing_h));
  if (parts.length > 1) notes.push(`Pay changed on ${parts.slice(1).map((x) => x.from).join(', ')}: each part of the month is paid at its own rate`);
  // attendance
  const mv = T.monthView(db, sid, month, bulk);
  const inRange = (d) => d.day >= from && d.day <= to;
  const absent = mv.days.filter((d) => inRange(d) && d.status.includes('ABSENT')).map((d) => d.day), absentDays = absent.length;
  if (absentDays && !mv.days.some((d) => inRange(d) && d.punches)) notes.push('No clock-ins at all this month: check the absences before approving');
  // leave without pay and sick leave tiers
  let sickH = 0, sick75 = 0, sickUnpaid = 0;
  const unpaid = [];
  for (const l of bulk ? (bulk.leaves.get(sid) || []).filter((x) => x.start_date <= to && x.end_date >= from) : T.leavesOf(db, sid, from, to)) {
    const type = db.prepare('SELECT * FROM hr_leave_types WHERE id=?').get(l.type_id);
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
  const lateMin = mv.days.filter(inRange).reduce((a, d) => a + d.late_min, 0);
  const late = st.late_deduct ? round((Math.max(0, lateMin - st.late_free_min) * base) / paidDays / dayHours / 60) : 0;
  // approved overtime
  const ot = T.overtimeOf(db, sid, from, to, bulk), otMin = ot.reduce((a, d) => a + (d.minutes_ok || 0), 0);
  const overtime = round(ot.reduce((a, d) => a + (d.minutes_ok || 0) * (totalOf(partOn(d.day)) + ((st.ot_rate_pct - 100) / 100) * partOn(d.day).basic_h), 0) / 30 / dayHours / 60);
  if (otMin > st.ot_cap_h * 60) notes.push(`Overtime ${Math.round(otMin / 6) / 10} h is over the ${st.ot_cap_h} h limit`);
  // one-off items
  const items = runId ? db.prepare('SELECT * FROM hr_payrun_items WHERE run_id=? AND staff_id=? AND removed_at IS NULL').all(runId, sid) : [];
  const additions = items.filter((i) => i.kind === 'ADD').reduce((a, i) => a + i.amount_h, 0);
  const otherDed = items.filter((i) => i.kind === 'DEDUCT').reduce((a, i) => a + i.amount_h, 0);
  // GOSI on the month's full contributable wage (pro-rated for part months)
  const g = gosiOf(st, !!p.saudi, sal);
  const gosiEmp = round((g.emp_h * paidDays) / 30), gosiEr = round((g.er_h * paidDays) / 30);
  if (!p.gosi_no) notes.push('No GOSI number in the file');
  if (!p.iban) notes.push('No IBAN in the file');
  // advances
  const adv = advancesDue(db, sid, month, runId);
  const advance = adv.reduce((a, x) => a + x.h, 0);
  const gross = basic + allowances + overtime + additions;
  const deductions = absence + late + sickH + otherDed + gosiEmp + advance;
  const net = gross - deductions;
  if (net < 0) notes.push('Deductions are more than the pay this month');
  return {
    staff_id: sid, branch_id: s.branch_id, department: s.department, basic_h: basic, allowances_h: allowances, overtime_h: overtime, additions_h: additions, absence_h: absence, late_h: late, sick_h: sickH,
    other_ded_h: otherDed, gosi_emp_h: gosiEmp, gosi_er_h: gosiEr, advance_h: advance, gross_h: gross, net_h: net,
    detail: { paid_days: paidDays, from, to, salary: { basic_h: sal.basic_h, housing_h: sal.housing_h, transport_h: sal.transport_h, food_h: sal.food_h, other_h: sal.other_h },
      housing_h: housing, ...(parts.length > 1 ? { pay_parts: parts.map((x) => ({ from: x.from, days: x.days, total_h: totalOf(x.sal) })) } : {}),
      absent_days: absentDays, unpaid_days: unpaidDays, sick_75_days: sick75, sick_unpaid_days: sickUnpaid, late_min: lateMin, late_free_min: st.late_free_min, overtime_min: otMin,
      gosi: { ...g, saudi: !!p.saudi }, advances: adv, items: items.map((i) => ({ id: i.id, kind: i.kind, amount_h: i.amount_h, reason: i.reason })), notes },
  };
}

// ───────────────────────── payroll runs ─────────────────────────
function eligible(db, month) {
  const ms = monthStart(month), me = monthEnd(month);
  return db.prepare(`SELECT s.id FROM staff s WHERE (s.status='ACTIVE' OR (s.status='LEFT' AND s.left_on>=?))
    AND EXISTS (SELECT 1 FROM hr_salaries x WHERE x.staff_id=s.id AND x.effective_from<=?) ORDER BY s.staff_no`).all(ms, me).map((r) => r.id);
}
function writeLines(db, run) {
  const st = H.settings(db);
  db.prepare('DELETE FROM hr_payrun_lines WHERE run_id=?').run(run.id);
  const ins = db.prepare(`INSERT INTO hr_payrun_lines (run_id, staff_id, branch_id, department, basic_h, allowances_h, overtime_h, additions_h, absence_h, late_h, sick_h, other_ded_h, gosi_emp_h, gosi_er_h, advance_h, gross_h, net_h, detail)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`);
  let gross = 0, ded = 0, net = 0, er = 0, n = 0;
  const bulk = T.loadDays(db, monthStart(run.month), monthEnd(run.month));
  for (const sid of eligible(db, run.month)) {
    const l = computeLine(db, sid, run.month, run.id, st, bulk);
    if (!l) continue;
    ins.run(run.id, sid, l.branch_id, l.department, l.basic_h, l.allowances_h, l.overtime_h, l.additions_h, l.absence_h, l.late_h, l.sick_h, l.other_ded_h, l.gosi_emp_h, l.gosi_er_h, l.advance_h, l.gross_h, l.net_h, JSON.stringify(l.detail));
    gross += l.gross_h; ded += l.gross_h - l.net_h; net += l.net_h; er += l.gosi_er_h; n++;
  }
  db.prepare('UPDATE hr_payruns SET gross_h=?, deductions_h=?, net_h=?, gosi_er_h=?, people=? WHERE id=?').run(gross, ded, net, er, n, run.id);
}
const getRun = (db, rid) => { const r = db.prepare('SELECT * FROM hr_payruns WHERE id=?').get(id(rid, 'payroll')); if (!r) throw notFound('Not found'); return r; };
function createRun(db, user, body) {
  hrOnly(user);
  const m = reqMonth(body.month);
  if (!T.monthClosed(db, m)) throw conflict(`Close the attendance for ${m} first (HR › Attendance › Close month)`);
  if (db.prepare("SELECT 1 FROM hr_payruns WHERE month=? AND status<>'CANCELLED'").get(m)) throw conflict(`There is already a payroll for ${m}`);
  const prev = db.prepare("SELECT month FROM hr_payruns WHERE status IN ('DRAFT','CHECKED') AND month<?").get(m);
  if (prev) throw conflict(`Finish the payroll for ${prev.month} first`);
  const payDate = body.pay_date ? reqDay(body.pay_date, 'pay day') : null;
  const rid = db.tx(() => {
    const x = lastId(db.prepare("INSERT INTO hr_payruns (month, status, pay_date, created_by, created_at) VALUES (?, 'DRAFT', ?, ?, ?)").run(m, payDate, user.id, now()));
    writeLines(db, getRun(db, x));
    audit(db, user, 'HR_PAYROLL', 'hr_payrun', x, `Payroll for ${m} made`);
    return x;
  });
  return getPayrun(db, user, rid);
}
function recalcRun(db, user, rid) {
  hrOnly(user);
  const r = getRun(db, rid);
  if (r.status !== 'DRAFT') throw conflict('Only a draft payroll can be worked out again');
  db.tx(() => { writeLines(db, r); audit(db, user, 'HR_PAYROLL', 'hr_payrun', r.id, `Payroll for ${r.month} worked out again`); });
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
function stepRun(db, user, rid, body) {
  const r = getRun(db, rid);
  const action = body.action;
  const note = txt(body.note, 'Note', 300);
  const set = (status, extra = '', args = []) => db.prepare(`UPDATE hr_payruns SET status=?${extra} WHERE id=?`).run(status, ...args, r.id);
  db.tx(() => {
    if (action === 'check') {
      if (user.role !== ACC && user.role !== CFO) throw new AppError(403, 'Accounts check the payroll');
      if (r.status !== 'DRAFT') throw conflict('Only a draft payroll can be checked');
      set('CHECKED', ', checked_by=?, checked_at=?', [user.id, now()]);
    } else if (action === 'send_back') {
      if (![ACC, CFO, HR].includes(user.role)) throw new AppError(403, 'Not allowed');
      if (r.status !== 'CHECKED') throw conflict('Only a checked payroll can be sent back');
      if (!note) throw bad('Say what needs changing');
      set('DRAFT', ', checked_by=NULL, checked_at=NULL');
      N.notify(db, H.internal.hrUsers(db), { kind: 'REQUEST', title: `Payroll ${r.month} sent back`, body: note, link: `#/hr/payroll/${r.id}` }, user);
    } else if (action === 'approve') {
      if (user.role !== CFO) throw new AppError(403, 'The CFO approves the payroll');
      if (r.status !== 'CHECKED') throw conflict('Accounts check the payroll before it is approved');
      set('APPROVED', ', approved_by=?, approved_at=?', [user.id, now()]);
      // payslips are ready
      for (const l of db.prepare('SELECT staff_id FROM hr_payrun_lines WHERE run_id=?').all(r.id)) N.notify(db, loginsOf(db, l.staff_id), { kind: 'REQUEST_UPDATE', title: `Your payslip for ${r.month} is ready`, link: '#/me/payslips' }, user);
    } else if (action === 'paid') {
      if (![HR, ACC].includes(user.role)) throw new AppError(403, 'HR or accounts mark the payroll paid');
      if (r.status !== 'APPROVED') throw conflict('Only an approved payroll can be marked paid');
      const d = reqDay(body.paid_date, 'date paid');
      if (d < monthStart(r.month)) throw bad('The payroll cannot be paid before its month');
      S.assertOpen(db, d);
      set('PAID', ', paid_by=?, paid_at=?, paid_date=?', [user.id, now(), d]);
    } else if (action === 'cancel') {
      hrOnly(user);
      if (!['DRAFT', 'CHECKED'].includes(r.status)) throw conflict('An approved payroll cannot be cancelled');
      const reason = txt(body.reason ?? body.note, 'Reason', 300, true);
      set('CANCELLED', ', cancelled_by=?, cancelled_at=?, cancel_reason=?', [user.id, now(), reason]);
    } else throw bad('Invalid action');
    audit(db, user, 'HR_PAYROLL', 'hr_payrun', r.id, `Payroll ${r.month}: ${action.replace('_', ' ')}${note ? ` — ${note}` : ''}`);
  });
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
  const sum = (k) => lines.reduce((a, l) => a + l[k], 0);
  audit(db, user, 'HR_PAY_VIEW', 'hr_payrun', r.id, `Payroll ${r.month} opened`);
  return {
    run: { ...r, created_by_name: names('created_by'), checked_by_name: names('checked_by'), approved_by_name: names('approved_by'), paid_by_name: names('paid_by') },
    lines, items,
    totals: Object.fromEntries(['basic_h', 'allowances_h', 'overtime_h', 'additions_h', 'absence_h', 'late_h', 'sick_h', 'other_ded_h', 'gosi_emp_h', 'gosi_er_h', 'advance_h', 'gross_h', 'net_h'].map((k) => [k, sum(k)])),
    notes: lines.filter((l) => l.detail.notes?.length).map((l) => ({ staff_no: l.staff_no, name: l.name, notes: l.detail.notes })),
    can: { edit: isHr(user) && r.status === 'DRAFT', check: [ACC, CFO].includes(user.role) && r.status === 'DRAFT', approve: user.role === CFO && r.status === 'CHECKED',
      paid: [HR, ACC].includes(user.role) && r.status === 'APPROVED', cancel: isHr(user) && ['DRAFT', 'CHECKED'].includes(r.status), send_back: r.status === 'CHECKED', bank_file: ['APPROVED', 'PAID'].includes(r.status) },
  };
}
// The bank file (WPS, uploaded through Mudad or the bank). The columns follow the usual WPS layout; HR checks them
// against the bank's own template before the first upload.
function bankFile(db, user, rid) {
  payOnly(user);
  const r = getRun(db, rid);
  if (!['APPROVED', 'PAID'].includes(r.status)) throw conflict('The bank file is made after the CFO approves the payroll');
  const rows = db.prepare(`SELECT l.*, s.staff_no, s.name, s.name_en, p.id_number, p.iban, p.bank_name FROM hr_payrun_lines l JOIN staff s ON s.id=l.staff_id
    LEFT JOIN hr_profiles p ON p.staff_id=l.staff_id WHERE l.run_id=? AND l.net_h>0 ORDER BY s.staff_no`).all(r.id);
  const missing = rows.filter((x) => !x.iban || !x.id_number);
  if (missing.length) throw conflict(`IBAN or ID number missing for: ${missing.slice(0, 10).map((x) => x.staff_no).join(', ')}${missing.length > 10 ? '…' : ''}`);
  const q = (v) => { const s = String(v ?? ''); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const head = ['Employee Number', 'Employee Name', 'National ID / Iqama', 'IBAN', 'Bank', 'Basic Salary', 'Housing Allowance', 'Other Earnings', 'Deductions', 'Net Salary', 'Payment Month'];
  const lines = rows.map((x) => {
    const d = J(x.detail, {}), housing = d.housing_h ?? round((d.salary.housing_h * d.paid_days) / 30);
    return [x.staff_no, x.name_en || x.name, x.id_number, x.iban, x.bank_name || '', sar(x.basic_h), sar(housing), sar(x.allowances_h - housing + x.overtime_h + x.additions_h), sar(x.gross_h - x.net_h), sar(x.net_h), r.month].map(q).join(',');
  });
  audit(db, user, 'HR_PAY_VIEW', 'hr_payrun', r.id, `Bank file for ${r.month} made`);
  return { text: '\ufeff' + [head.join(','), ...lines].join('\r\n') + '\r\n' };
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
  db.prepare('UPDATE hr_advances SET paid_date=?, paid_by=?, method=?, first_month=? WHERE id=?').run(d, user.id, method, first, a.id);
  audit(db, user, 'HR_ADVANCE', 'hr_person', a.staff_id, `Advance #${a.id} paid out on ${d}; repaid from ${first}`);
  return { ok: true };
}
function pauseAdvance(db, user, advId, body) {
  hrOnly(user);
  const a = db.prepare('SELECT * FROM hr_advances WHERE id=?').get(id(advId, 'advance'));
  if (!a) throw notFound('Not found');
  const m = reqMonth(body.month);
  if (db.prepare("SELECT 1 FROM hr_payruns WHERE month=? AND status IN ('APPROVED','PAID')").get(m)) throw conflict('That month’s payroll is already approved');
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
  if (db.prepare("SELECT 1 FROM hr_settlements WHERE staff_id=? AND status IN ('DRAFT','APPROVED','PAID')").get(pv.staff_id)) throw conflict('A settlement for this person already exists');
  const sidNew = lastId(db.prepare("INSERT INTO hr_settlements (staff_id, last_day, reason, detail, gratuity_h, leave_pay_h, advances_h, total_h, status, created_by, created_at) VALUES (?,?,?,?,?,?,?,?,'DRAFT',?,?)")
    .run(pv.staff_id, pv.last_day, pv.reason, JSON.stringify(pv), pv.gratuity.amount_h, pv.leave_pay_h, pv.advances_h, pv.total_h, user.id, now()));
  audit(db, user, 'HR_SETTLEMENT', 'hr_person', pv.staff_id, `Final settlement drafted (last day ${pv.last_day})`);
  N.notify(db, N.roleUsers(db, CFO), { kind: 'REQUEST', title: `Final settlement to approve: ${staffRow(db, pv.staff_id).name}`, link: '#/hr/settlements' }, user);
  return { id: sidNew, ...pv };
}
function listSettlements(db, user) {
  payOnly(user);
  return { settlements: db.prepare('SELECT x.*, s.staff_no, s.name FROM hr_settlements x JOIN staff s ON s.id=x.staff_id ORDER BY x.id DESC').all().map((x) => ({ ...x, detail: J(x.detail, {}), custody_h: C.heldOf(db, x.staff_id) })) };
}
function stepSettlement(db, user, xId, body) {
  const x = db.prepare('SELECT * FROM hr_settlements WHERE id=?').get(id(xId, 'settlement'));
  if (!x) throw notFound('Not found');
  if (body.action === 'approve') {
    if (user.role !== CFO) throw new AppError(403, 'The CFO approves settlements');
    if (x.status !== 'DRAFT') throw conflict('Not waiting for approval');
    db.prepare("UPDATE hr_settlements SET status='APPROVED', approved_by=?, approved_at=? WHERE id=?").run(user.id, now(), x.id);
  } else if (body.action === 'paid') {
    if (![HR, ACC].includes(user.role)) throw new AppError(403, 'HR or accounts mark it paid');
    if (x.status !== 'APPROVED') throw conflict('Only an approved settlement can be paid');
    const d = reqDay(body.paid_date, 'date paid');
    S.assertOpen(db, d);
    db.prepare("UPDATE hr_settlements SET status='PAID', paid_date=? WHERE id=?").run(d, x.id);
  } else if (body.action === 'cancel') {
    hrOnly(user);
    if (x.status !== 'DRAFT') throw conflict('Only a draft can be cancelled');
    db.prepare("UPDATE hr_settlements SET status='CANCELLED' WHERE id=?").run(x.id);
  } else throw bad('Invalid action');
  audit(db, user, 'HR_SETTLEMENT', 'hr_person', x.staff_id, `Final settlement ${body.action}`);
  return { ok: true };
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
function attendanceReport(db, user, { month } = {}) {
  const m = month ? reqMonth(month) : today().slice(0, 7);
  let ids;
  if (H.internal.canReadFiles(user)) ids = db.prepare("SELECT id FROM staff WHERE status='ACTIVE' ORDER BY staff_no").all().map((r) => r.id);
  else ids = H.internal.teamOf(db, myStaff(db, user));
  const bulk = T.loadDays(db, monthStart(m), monthEnd(m));
  const rows = ids.map((sid) => { const s = bulk.staff.get(sid); const v = T.monthView(db, sid, m, bulk); return { staff_id: sid, staff_no: s.staff_no, name: s.name, place: s.branch_name || s.workplace, ...v.totals, worked_h: Math.round(v.totals.worked_min / 6) / 10 }; });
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
      ctx.add({ source: `HRPP:${r.id}`, date: r.paid_date, ref: `Payroll ${r.month}`, memo: `Salaries for ${r.month} paid`, lines: [{ a: ctx.acc('SALARIES_PAYABLE'), v: net }, { a: ctx.acc('CLEARING'), v: -net }] });
    }
  }
  for (const a of db.prepare('SELECT a.*, s.staff_no FROM hr_advances a JOIN staff s ON s.id=a.staff_id WHERE a.paid_date IS NOT NULL').all()) {
    ctx.add({ source: `HRA:${a.id}`, date: a.paid_date, ref: `Advance #${a.id}`, memo: `Salary advance to ${a.staff_no}`, lines: [{ a: ctx.acc('EMP_ADVANCES'), v: a.amount_h }, { a: ctx.acc(a.method === 'CASH' ? 'CASH_HQ' : 'CLEARING'), v: -a.amount_h }] });
  }
  for (const x of db.prepare("SELECT x.*, s.staff_no, s.branch_id FROM hr_settlements x JOIN staff s ON s.id=x.staff_id WHERE x.status='PAID'").all()) {
    const lines = [{ a: ctx.acc('EOSB_EXP'), v: x.gratuity_h, b: x.branch_id }, { a: ctx.acc('SALARIES'), v: x.leave_pay_h, b: x.branch_id }, { a: ctx.acc('CLEARING'), v: -x.total_h }];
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

module.exports = {
  computeLine, createRun, recalcRun, addItem, removeItem, stepRun, listPayruns, getPayrun, bankFile, payslip, myPayslips,
  askAdvance, startAdvance, listAdvances, payAdvance, pauseAdvance, myAdvances,
  gratuity, eosbReport, settlementPreview, createSettlement, listSettlements, stepSettlement,
  askLetter, issueLetter, getLetter, myLetters, LETTER_KINDS,
  headcount, payrollCost, attendanceReport, leaveReport, hrHome, glEntries,
  internal: { gosiOf, repaidOf, liabilityOn },
};
