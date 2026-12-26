'use strict';
// Driver pay: what the restaurants' own delivery drivers earn per delivery, month by month (the Pay tab of Delivery Drivers).
//
//   • A delivery here is a paid order in the ERP's order store (lw_orders) that carries the driver's name, counted by business
//     day. The name typed on the till is kept exactly as typed: the same name at two branches is two names.
//   • The CFO says who each name is: a new driver, a driver already on the list (one person can have many names), or not a driver
//     to pay. A driver has a rate per delivery, and may be linked to an employee.
//   • Each month has one sheet. Until it is approved it is worked out afresh every time it is opened; the CFO may add or take
//     an amount with a reason. Once approved, its lines are kept as they were.
//   • Approving pays nothing by itself. Employees get an addition in the next draft payroll (hrpay.js calls carry()), which HR
//     checks and the CFO approves as always. All the other drivers together become one due payment. So a driver who is an
//     employee is never in the due payment, and a line enters a payroll once.
//   • A sheet can be opened again while none of it has been paid or is in a payroll that has left HR.
//
// The CFO sets and approves; the administrator sees. Nobody else sees any of it.
const S = require('./services');
const RC = require('./recurring');
const N = require('./notify');
const { AppError, bad, notFound, conflict, id, audit, now, today, addDays } = S;
const { text, sar } = RC.internal;

const CFO = 'CFO', ADM = 'ADMIN';
const see = (u) => { if (!u || ![CFO, ADM].includes(u.role)) throw new AppError(403, 'Only the CFO and the administrator can see driver pay'); };
const cfoOnly = (u) => { if (!u || u.role !== CFO) throw new AppError(403, 'Only the CFO can change driver pay'); };
const lastId = (r) => Number(r.lastInsertRowid);
const MAX_RATE = 100_00, MAX_ADJUST = 20_000_00;
const KEY = 'driverpay.recurring_id';

function monthOf(v, def) {
  const m = v === undefined || v === '' ? def : v;
  if (typeof m !== 'string' || !/^20\d{2}-(0[1-9]|1[0-2])$/.test(m)) throw bad('Choose a month');
  return m;
}
const firstDay = (m) => `${m}-01`;
const lastDay = (m) => new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5)), 0)).toISOString().slice(0, 10);
const prevMonth = (m) => addDays(firstDay(m), -1).slice(0, 7);
function halalas(v, field, { max, negative = false } = {}) {
  const s = String(v ?? '').trim();
  if (!/^-?\d{1,7}(\.\d{1,2})?$/.test(s)) throw bad(`Enter the ${field} as a number, for example 5 or 5.50`);
  const h = Math.round(Number(s) * 100);
  if (h < 0 && !negative) throw bad(`The ${field} cannot be below zero`);
  if (Math.abs(h) > max) throw bad(`The ${field} is too high`);
  return h;
}

// ───────────────────────── reading ─────────────────────────
/** Paid orders of the month per branch and exact name. An order from Deliverect or Locate is delivered by their own driver,
 *  whatever name it carries, so it is never counted (the same rule as Delivery Drivers, see dtrules.js). */
const countsOf = (db, m) => db.prepare(`SELECT o.lw_branch, o.driver_name, count(*) n FROM lw_orders o
  WHERE o.status='PAID' AND o.order_type_class='Driver-named' AND o.driver_name IS NOT NULL AND o.biz_date BETWEEN ? AND ?
    AND coalesce(o.source, '') NOT IN ('DELIVERECT','Locate')
    AND NOT EXISTS (SELECT 1 FROM lw_order_payments p WHERE p.order_ref=o.order_ref AND lower(p.method) LIKE '%locate%')
  GROUP BY o.lw_branch, o.driver_name`).all(firstDay(m), lastDay(m));
const sheetOf = (db, m) => db.prepare("SELECT * FROM driver_pay_sheets WHERE month=? AND status='APPROVED'").get(m);
const branchNames = (db) => Object.fromEntries(db.prepare('SELECT lw_id, name_en, name_ar, ignored FROM lw_branches').all().map((b) => [b.lw_id, { name_en: b.name_en, name_ar: b.name_ar, ignored: !!b.ignored }]));
const payees = (db) => db.prepare(`SELECT p.id, p.name, p.staff_id, p.rate_h, s.staff_no, s.name AS staff_name, s.status AS staff_status
  FROM driver_payees p LEFT JOIN staff s ON s.id=p.staff_id ORDER BY lower(p.name), p.id`).all();

/** The month worked out now: the drivers with their deliveries, the names nobody has said anything about, and those left out. */
function work(db, m) {
  const who = new Map(db.prepare('SELECT lw_branch, driver_name, payee_id FROM driver_payee_names').all().map((r) => [`${r.lw_branch}\u0000${r.driver_name}`, r.payee_id]));
  const adj = new Map(db.prepare('SELECT payee_id, amount_h, reason FROM driver_pay_adjust WHERE month=?').all(m).map((a) => [a.payee_id, a]));
  const lines = new Map(payees(db).map((p) => [p.id, { payee_id: p.id, name: p.name, staff_id: p.staff_id, staff_no: p.staff_no, staff_name: p.staff_name, staff_status: p.staff_status, rate_h: p.rate_h, deliveries: 0, names: [] }]));
  const open = [], left_out = [];
  for (const c of countsOf(db, m)) {
    const k = `${c.lw_branch}\u0000${c.driver_name}`, row = { lw_branch: c.lw_branch, driver_name: c.driver_name, n: Number(c.n) };
    if (!who.has(k)) { open.push(row); continue; }
    const l = lines.get(who.get(k));
    if (!l) { left_out.push(row); continue; }
    l.deliveries += row.n; l.names.push(row);
  }
  const most = (a, b) => b.n - a.n || a.driver_name.localeCompare(b.driver_name);
  const out = [...lines.values()].filter((l) => l.deliveries || adj.has(l.payee_id)).map((l) => {
    const a = adj.get(l.payee_id);
    return { ...l, names: l.names.sort(most), adjust_h: a?.amount_h || 0, adjust_reason: a?.reason || null, amount_h: l.deliveries * l.rate_h + (a?.amount_h || 0) };
  }).sort((a, b) => b.amount_h - a.amount_h || b.deliveries - a.deliveries || a.name.localeCompare(b.name));
  return { lines: out, open: open.sort(most), left_out: left_out.sort(most) };
}
/** Days of the month (up to yesterday) with no order at all in the store: the count would be short. */
function emptyDays(db, m) {
  const last = lastDay(m) < today() ? lastDay(m) : addDays(today(), -1), got = new Set(db.prepare('SELECT DISTINCT biz_date d FROM lw_orders WHERE biz_date BETWEEN ? AND ?').all(firstDay(m), lastDay(m)).map((r) => r.d));
  const out = [];
  for (let d = firstDay(m); d <= last; d = addDays(d, 1)) if (!got.has(d)) out.push(d);
  return out;
}
/** Where an approved line stands. Employees: waiting for a payroll, in one, paid, or taken off by HR. */
function payrollState(db, l) {
  if (!l.payrun_item_id) return { state: 'WAITING' };
  const r = db.prepare('SELECT i.removed_at, r.id, r.month, r.status FROM hr_payrun_items i JOIN hr_payruns r ON r.id=i.run_id WHERE i.id=?').get(l.payrun_item_id);
  if (!r || r.status === 'CANCELLED') return { state: 'WAITING' };
  return { state: r.removed_at ? 'REMOVED' : r.status === 'PAID' ? 'PAID' : 'IN_PAYROLL', run_id: r.id, month: r.month, run_status: r.status };
}
const linesOf = (db, sheetId) => db.prepare(`SELECT l.*, s.staff_no, s.name AS staff_name FROM driver_pay_lines l LEFT JOIN staff s ON s.id=l.staff_id WHERE l.sheet_id=? ORDER BY l.amount_h DESC, l.deliveries DESC, l.id`).all(sheetId)
  .map((l) => ({ ...l, names: JSON.parse(l.names) }));
function dueOf(db, occId) {
  const o = occId ? RC.internal.getOcc(db, occId) : null;
  return o ? { id: o.id, code: o.code, due_date: o.due_date, status: o.status, paid_h: o.paid_h, cancelled: !!o.cancelled } : null;
}
const totalsOf = (lines) => ({ drivers: lines.length, deliveries: lines.reduce((a, l) => a + l.deliveries, 0), amount_h: lines.reduce((a, l) => a + l.amount_h, 0),
  payroll_h: lines.filter((l) => l.staff_id).reduce((a, l) => a + l.amount_h, 0), payment_h: lines.filter((l) => !l.staff_id).reduce((a, l) => a + l.amount_h, 0) });
/** What stops the figures being approved, or null. */
const stopOf = (lines, t) => (lines.some((l) => l.amount_h < 0) ? 'One driver’s amount is below zero. Change the amount taken off first.' : t.amount_h ? null : 'There is nothing to pay for this month');
/** What stops the month being opened again, or null. */
function lockedBy(db, lines, due) {
  const p = lines.find((l) => l.pay && ['IN_PAYROLL', 'PAID'].includes(l.pay.state) && l.pay.run_status !== 'DRAFT');
  if (p) return `The payroll of ${p.pay.month} already holds part of this driver pay, and it has left HR.`;
  return due && due.paid_h > 0 ? `Money is already paid against ${due.code}. Reverse the payment first.` : null;
}

function sheet(db, user, q = {}) {
  see(user);
  const t = today(), month = monthOf(q.month, prevMonth(t.slice(0, 7)));
  const s = sheetOf(db, month), w = work(db, month), can = user.role === CFO;
  const lines = s ? linesOf(db, s.id).map((l) => (l.staff_id && l.amount_h > 0 ? { ...l, pay: payrollState(db, l) } : l)) : w.lines;
  const due = s ? dueOf(db, s.occurrence_id) : null, over = lastDay(month) < t;
  const locked = s ? lockedBy(db, lines, due) : null, amounts = totalsOf(lines);
  const rec = recurringId(db), left = s ? JSON.parse(s.open_names) : null;
  return {
    month, today: t, over, names: branchNames(db), lines, totals: amounts, open_names: w.open, left_out: w.left_out, empty_days: emptyDays(db, month),
    sheet: s ? { id: s.id, approved_at: s.approved_at, approved_by_name: db.prepare('SELECT name FROM users WHERE id=?').get(s.approved_by)?.name, due, locked, open_names: left } : null,
    payees: payees(db), stop: can && !s && over && lines.length ? stopOf(lines, amounts) : null,
    can: { edit: can && !s, approve: can && !s && over && lines.length > 0 && !stopOf(lines, amounts), reopen: can && !!s && !locked },
    ...(can ? { usual_rate_h: db.prepare('SELECT rate_h FROM driver_payees WHERE rate_h>0 ORDER BY updated_at DESC, id DESC LIMIT 1').get()?.rate_h ?? null,
      staff: db.prepare("SELECT id, staff_no, name, job_title FROM staff WHERE status='ACTIVE' ORDER BY staff_no").all(),
      payment: rec ? null : { categories: RC.listCategories(db, user).categories.filter((c) => c.active).map((c) => ({ id: c.id, name_en: c.name_en, name_ar: c.name_ar })), methods: RC.METHODS } } : {}),
  };
}

// ───────────────────────── who each name is ─────────────────────────
function notApproved(db, m) { if (sheetOf(db, m)) throw conflict('This month is approved. Open it again first.'); }
function readName(db, body) {
  const b = text(body.lw_branch, 'Branch', 64, true);
  if (typeof body.driver_name !== 'string' || !body.driver_name || body.driver_name.length > 200) throw bad('Choose a name from the list');
  if (!db.prepare('SELECT 1 FROM lw_orders WHERE lw_branch=? AND driver_name=? LIMIT 1').get(b, body.driver_name)) throw notFound('No order carries this name at this branch');
  return [b, body.driver_name];
}
const getPayee = (db, pid) => { const p = db.prepare('SELECT * FROM driver_payees WHERE id=?').get(id(pid, 'driver')); if (!p) throw notFound('Driver not found'); return p; };
function setName(db, user, b, name, payeeId) {
  db.prepare(`INSERT INTO driver_payee_names (lw_branch, driver_name, payee_id, set_by, set_at) VALUES (?,?,?,?,?)
    ON CONFLICT(lw_branch, driver_name) DO UPDATE SET payee_id=excluded.payee_id, set_by=excluded.set_by, set_at=excluded.set_at`).run(b, name, payeeId, user.id, now());
}
/** One name on the till: { payee_id } a driver on the list, { leave_out: true } not a driver to pay, neither: not decided again. */
function linkName(db, user, body = {}) {
  cfoOnly(user);
  return db.tx(() => {
    const [b, name] = readName(db, body);
    if (body.leave_out === true) {
      setName(db, user, b, name, null);
      audit(db, user, 'DRIVER_PAY_NAME', 'driver_payee_name', null, `“${name}” left out of driver pay`);
    } else if (body.payee_id) {
      const p = getPayee(db, body.payee_id);
      setName(db, user, b, name, p.id);
      audit(db, user, 'DRIVER_PAY_NAME', 'driver_payee', p.id, `“${name}” is ${p.name}`);
    } else {
      db.prepare('DELETE FROM driver_payee_names WHERE lw_branch=? AND driver_name=?').run(b, name);
      audit(db, user, 'DRIVER_PAY_NAME', 'driver_payee_name', null, `“${name}” is not decided any more`);
    }
    return { ok: true };
  });
}
/** Adds a driver (with the first name on the till) or changes one. */
function savePayee(db, user, pid, body = {}) {
  cfoOnly(user);
  return db.tx(() => {
    const old = pid == null ? null : getPayee(db, pid);
    const name = text(body.name, 'Driver', 120, true), rate_h = halalas(body.rate, 'rate for each delivery', { max: MAX_RATE });
    let staff = null;
    if (body.staff_id !== undefined && body.staff_id !== null && body.staff_id !== '') {
      staff = db.prepare('SELECT id, staff_no, name, status FROM staff WHERE id=?').get(id(body.staff_id, 'employee'));
      if (!staff || (staff.status !== 'ACTIVE' && staff.id !== old?.staff_id)) throw bad('Choose an employee from the list');
      const other = db.prepare('SELECT name FROM driver_payees WHERE staff_id=? AND id<>?').get(staff.id, old?.id || 0);
      if (other) throw conflict(`${staff.name} is already linked to the driver ${other.name}. Give this name to that driver instead.`);
    }
    const said = `${name}: SAR ${sar(rate_h)} for each delivery, ${staff ? `paid with the salary of ${staff.staff_no}` : 'not an employee'}`;
    if (old) {
      db.prepare('UPDATE driver_payees SET name=?, staff_id=?, rate_h=?, updated_at=? WHERE id=?').run(name, staff?.id ?? null, rate_h, now(), old.id);
      audit(db, user, 'DRIVER_PAY_DRIVER', 'driver_payee', old.id, `Driver changed: ${said}`, { before: { name: old.name, staff_id: old.staff_id, rate_h: old.rate_h } });
      return { id: old.id };
    }
    const [b, till] = readName(db, body);
    const nid = lastId(db.prepare('INSERT INTO driver_payees (name, staff_id, rate_h, created_by, created_at, updated_at) VALUES (?,?,?,?,?,?)').run(name, staff?.id ?? null, rate_h, user.id, now(), now()));
    setName(db, user, b, till, nid);
    audit(db, user, 'DRIVER_PAY_DRIVER', 'driver_payee', nid, `Driver added: ${said}`);
    return { id: nid };
  });
}
/** An amount added to (or, below zero, taken from) one driver's month, with a reason. Zero takes it away. */
function adjust(db, user, body = {}) {
  cfoOnly(user);
  return db.tx(() => {
    const m = monthOf(body.month), p = getPayee(db, body.payee_id);
    notApproved(db, m);
    const h = halalas(body.amount, 'amount', { max: MAX_ADJUST, negative: true });
    db.prepare('DELETE FROM driver_pay_adjust WHERE month=? AND payee_id=?').run(m, p.id);
    const reason = h ? text(body.reason, 'Reason', 200, true) : null;
    if (h) {
      db.prepare('INSERT INTO driver_pay_adjust (month, payee_id, amount_h, reason, set_by, set_at) VALUES (?,?,?,?,?,?)').run(m, p.id, h, reason, user.id, now());
      const l = work(db, m).lines.find((x) => x.payee_id === p.id);
      if (l.amount_h < 0) throw bad(`That takes more than ${p.name} earned this month`);
    }
    audit(db, user, 'DRIVER_PAY_ADJUST', 'driver_payee', p.id, h ? `${p.name}, ${m}: SAR ${sar(h)} ${h > 0 ? 'added' : 'taken off'}. ${reason}` : `${p.name}, ${m}: the added or taken amount was removed`);
    return { ok: true };
  });
}

// ───────────────────────── approving ─────────────────────────
function recurringId(db) {
  const n = Number(db.prepare('SELECT value FROM app_meta WHERE key=?').get(KEY)?.value);
  return n && db.prepare('SELECT 1 FROM recurring_payments WHERE id=?').get(n) ? n : null;
}
/** The one due payment of a month for the drivers who are not employees. A month opened again keeps its due payment's number. */
function makeDue(db, user, m, amount_h, body) {
  const t = today(), due = body.due_date;
  if (typeof due !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(due) || due < t || due > addDays(t, 31)) throw bad('Choose a day to pay within the next 31 days');
  const amount = (amount_h / 100).toFixed(2), notes = `Driver pay for ${m}, from Delivery Drivers`;
  let rid = recurringId(db), occ;
  if (!rid) {
    rid = RC.createRecurring(db, user, { name: 'Delivery drivers’ pay', beneficiary: 'Delivery drivers', category_id: body.category_id, payment_method: body.payment_method, payment_type: 'FIXED', frequency: 'MONTHLY',
      expected_amount: amount, start_date: due, end_date: due, description: 'Made by Driver pay: one due payment for each approved month' }).id;
    db.prepare('INSERT INTO app_meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run(KEY, String(rid));
    occ = db.prepare('SELECT id FROM payment_occurrences WHERE recurring_payment_id=? AND scheduled_date=?').get(rid, due).id;
    db.prepare('UPDATE payment_occurrences SET user_modified=1, notes=? WHERE id=?').run(notes, occ);
    return occ;
  }
  const was = db.prepare("SELECT occurrence_id FROM driver_pay_sheets WHERE month=? AND status='REOPENED' AND occurrence_id IS NOT NULL ORDER BY id DESC LIMIT 1").get(m)?.occurrence_id;
  if (was) {
    if (RC.internal.getOcc(db, was).cancelled) RC.cancelOccurrence(db, user, was, { restore: true });
    RC.updateOccurrence(db, user, was, { due_date: due, expected_amount: amount, notes });
    return was;
  }
  return RC.addOccurrence(db, user, rid, { due_date: due, expected_amount: amount, notes }).id;
}
function approve(db, user, body = {}) {
  cfoOnly(user);
  const out = db.tx(() => {
    const m = monthOf(body.month);
    notApproved(db, m);
    if (lastDay(m) >= today()) throw conflict('The month is not over yet. It can be approved from the first day of the next month.');
    const { lines, open } = work(db, m), t = totalsOf(lines), stop = stopOf(lines, t);
    if (stop) throw conflict(stop);
    const gone = lines.find((l) => l.staff_id && l.staff_status !== 'ACTIVE' && l.amount_h > 0);
    if (gone) throw conflict(`${gone.staff_name} has left, so no payroll will include this pay. Take the employee off the driver ${gone.name} first: it then goes into the due payment.`);
    if (body.amount_h !== t.amount_h) throw conflict('The figures changed while this page was open. Look at them again, then approve.');
    const occ = t.payment_h ? makeDue(db, user, m, t.payment_h, body) : null;
    const sid = lastId(db.prepare("INSERT INTO driver_pay_sheets (month, status, deliveries, amount_h, occurrence_id, open_names, approved_by, approved_at) VALUES (?, 'APPROVED', ?,?,?,?,?,?)").run(m, t.deliveries, t.amount_h, occ, JSON.stringify(open), user.id, now()));
    const ins = db.prepare('INSERT INTO driver_pay_lines (sheet_id, payee_id, name, staff_id, deliveries, rate_h, adjust_h, adjust_reason, amount_h, names) VALUES (?,?,?,?,?,?,?,?,?,?)');
    for (const l of lines) ins.run(sid, l.payee_id, l.name, l.staff_id, l.deliveries, l.rate_h, l.adjust_h, l.adjust_reason, l.amount_h, JSON.stringify(l.names));
    audit(db, user, 'DRIVER_PAY_APPROVED', 'driver_pay_sheet', sid, `Driver pay for ${m} approved: ${t.deliveries} deliveries, SAR ${sar(t.amount_h)} (SAR ${sar(t.payroll_h)} with the salaries, SAR ${sar(t.payment_h)} as a due payment)`);
    // a payroll HR is still working on takes the employees' part at once; it then asks HR to work it out again
    const run = db.prepare("SELECT id, month FROM hr_payruns WHERE status='DRAFT' ORDER BY month LIMIT 1").get();
    if (run) carry(db, user, run);
    return { id: sid, month: m, ...t, due: dueOf(db, occ) };
  });
  if (out.payroll_h) N.notify(db, require('./hr').internal.hrUsers(db), { kind: 'REQUEST_UPDATE', title: `Driver pay for ${out.month} approved`, body: 'It is added to the next draft payroll.', link: '#/hr/payroll' }, user);
  if (out.due) N.notify(db, N.roleUsers(db, 'ACCOUNTANT'), { kind: 'REQUEST', title: `Driver pay for ${out.month} approved: ${out.due.code} is to be paid`, link: `#/due-payments/${out.due.id}` }, user);
  return out;
}
function reopen(db, user, body = {}) {
  cfoOnly(user);
  return db.tx(() => {
    const m = monthOf(body.month), s = sheetOf(db, m);
    if (!s) throw conflict('This month is not approved');
    const reason = text(body.reason, 'Reason', 200, true);
    const lines = linesOf(db, s.id).map((l) => ({ ...l, pay: payrollState(db, l) })), due = dueOf(db, s.occurrence_id), stop = lockedBy(db, lines, due);
    if (stop) throw conflict(stop);
    for (const l of lines) if (l.pay.state === 'IN_PAYROLL') db.prepare('UPDATE hr_payrun_items SET removed_at=?, removed_by=? WHERE id=? AND removed_at IS NULL').run(now(), user.id, l.payrun_item_id);
    if (due && !due.cancelled) RC.cancelOccurrence(db, user, due.id, { reason: `Driver pay for ${m} opened again: ${reason}`.slice(0, 300) });
    db.prepare("UPDATE driver_pay_sheets SET status='REOPENED', reopened_by=?, reopened_at=?, reopen_reason=? WHERE id=?").run(user.id, now(), reason, s.id);
    audit(db, user, 'DRIVER_PAY_REOPENED', 'driver_pay_sheet', s.id, `Driver pay for ${m} opened again: ${reason}`);
    return { ok: true };
  });
}

/** Puts the approved driver pay that no payroll holds yet into this draft payroll, for the people who are in it. Runs inside the
 *  caller's transaction; a line HR took off stays off until the CFO opens the month again. Returns how many were added. */
function carry(db, user, run) {
  const rows = db.prepare(`SELECT l.*, s.month FROM driver_pay_lines l JOIN driver_pay_sheets s ON s.id=l.sheet_id
    WHERE s.status='APPROVED' AND l.staff_id IS NOT NULL AND l.amount_h>0 AND s.month<=? AND EXISTS (SELECT 1 FROM hr_payrun_lines p WHERE p.run_id=? AND p.staff_id=l.staff_id) ORDER BY s.month, l.id`).all(run.month, run.id)
    .filter((l) => payrollState(db, l).state === 'WAITING');
  for (const l of rows) {
    const reason = `Deliveries in ${l.month}: ${l.deliveries} × SAR ${sar(l.rate_h)}${l.adjust_h ? `, SAR ${sar(l.adjust_h)} ${l.adjust_reason}` : ''}`.slice(0, 200);
    const item = lastId(db.prepare("INSERT INTO hr_payrun_items (run_id, staff_id, kind, amount_h, reason, created_by, created_at) VALUES (?,?,'ADD',?,?,?,?)").run(run.id, l.staff_id, l.amount_h, reason, user.id, now()));
    db.prepare('UPDATE driver_pay_lines SET payrun_item_id=? WHERE id=?').run(item, l.id);
  }
  if (rows.length) audit(db, user, 'HR_PAYROLL', 'hr_payrun', run.id, `Driver pay added for ${rows.length} employees`);
  return rows.length;
}

module.exports = { sheet, linkName, savePayee, adjust, approve, reopen, carry };
