'use strict';
// Pay and bank accounts for many people at once, from an Excel file (HR only). HR downloads the form with everyone
// on it, fills in what changed, uploads it and sees row by row what would change before anything is saved.
//
//   • An empty cell never erases what is saved. A row that changes nothing is "No change".
//   • A pay change starts from the date HR gives, as a new pay record (the old one stays). It is refused for a month
//     whose payroll is already approved, and for a person with a later pay change already on record.
//   • Rows with a problem are left out; the rest is saved in one go, through the same checks as the file page.
const S = require('./services');
const H = require('./hr');
const SL = require('./supplierload');

const { bad, audit, now, today, reqDate } = S;
const { hrOnly, salaryOn, nextMonth, txt } = H.internal;
const { readDate, readAmount, ibanOk, plain } = SL.internal;

const MAX_ROWS = 2000;
const PAY = ['basic', 'housing', 'transport', 'food', 'other'];
const PROFILE_LABEL = { id_number: 'ID / Iqama number', start_date: 'Start date', bank_name: 'Bank', iban: 'IBAN' };
const PAY_LABEL = { basic: 'Basic salary', housing: 'Housing', transport: 'Transport', food: 'Food', other: 'Other allowances' };
const sar = (h) => (h / 100).toFixed(2);
const same = (name) => plain(name).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');

/** Everyone working now, with their pay and bank details, for the Excel form. Looking at pay is written down. */
function payForm(db, user) {
  hrOnly(user);
  const rows = db.prepare(`SELECT s.id, s.staff_no, s.name, s.name_en, p.id_number, p.start_date, p.bank_name, p.iban FROM staff s LEFT JOIN hr_profiles p ON p.staff_id=s.id
    WHERE s.status='ACTIVE' ORDER BY s.staff_no`).all();
  const log = db.prepare('INSERT INTO hr_pay_views (staff_id, what, by_user, at) VALUES (?,?,?,?)'), t = now();
  db.tx(() => { for (const r of rows) log.run(r.id, 'upload-form', user.id, t); });
  const approved = db.prepare("SELECT MAX(month) m FROM hr_payruns WHERE status IN ('APPROVED','PAID')").get()?.m || null;
  return {
    people: rows.map((r) => { const sal = salaryOn(db, r.id, today()); return { id: r.id, staff_no: r.staff_no, name: r.name, name_en: r.name_en, id_number: r.id_number, start_date: r.start_date, bank_name: r.bank_name, iban: r.iban,
      basic: sal ? sar(sal.basic_h) : '', housing: sal ? sar(sal.housing_h) : '', transport: sal ? sar(sal.transport_h) : '', food: sal ? sar(sal.food_h) : '', other: sal ? sar(sal.other_h) : '' }; }),
    approved_to: approved, from_default: approved ? `${nextMonth(approved)}-01` : `${today().slice(0, 7)}-01`,
  };
}

const money = (v, field) => { const s = plain(v); return s === '' ? null : readAmount(s, field); };
function readRow(db, r, st, from, ibans) {
  const out = { row: r.row, staff_no: st.staff_no, name: st.name, staff_id: st.id, changes: [], warnings: [] };
  const typed = plain(r.name);
  if (typed && same(typed) !== same(st.name) && same(typed) !== same(st.name_en || '')) out.warnings.push(`The name in the file is different: ${typed.slice(0, 60)}`);
  // the file
  const cur = db.prepare('SELECT id_number, start_date, bank_name, iban FROM hr_profiles WHERE staff_id=?').get(st.id) || {};
  const prof = {};
  const idn = plain(r.id_number).replace(/\s/g, '');
  if (idn) { if (!/^[12]\d{9}$/.test(idn)) throw bad('The ID or Iqama number has 10 digits and starts with 1 (Saudi) or 2 (resident)'); prof.id_number = idn; }
  const iban = plain(r.iban).replace(/\s/g, '').toUpperCase();
  if (iban) {
    if (!/^SA\d{22}$/.test(iban)) throw bad('A Saudi IBAN is SA followed by 22 digits');
    if (!ibanOk(iban)) throw bad('The IBAN is mistyped: its check digits do not add up');
    prof.iban = iban;
    const other = ibans.get(iban);
    if (other && other !== st.id) out.warnings.push(`The same IBAN is on ${db.prepare('SELECT staff_no FROM staff WHERE id=?').get(other)?.staff_no ?? 'another person'}`);
    ibans.set(iban, st.id);
  }
  const bank = txt(r.bank_name, 'Bank', 60); if (bank) prof.bank_name = bank;
  const start = readDate(r.start_date, 'start date'); if (start) prof.start_date = start;
  for (const k of Object.keys(prof)) if (String(prof[k]) !== String(cur[k] ?? '')) out.changes.push({ field: PROFILE_LABEL[k], from: cur[k] ?? null, to: prof[k] });
  out.profile = Object.fromEntries(Object.keys(prof).filter((k) => String(prof[k]) !== String(cur[k] ?? '')).map((k) => [k, prof[k]]));
  // the pay: only when a pay cell is filled in
  const given = Object.fromEntries(PAY.map((k) => [k, money(r[k], PAY_LABEL[k])]));
  if (PAY.some((k) => given[k] !== null)) {
    const sal = salaryOn(db, st.id, from || today());
    const next = Object.fromEntries(PAY.map((k) => [k, given[k] ?? (sal ? sal[`${k}_h`] : 0)]));
    if (!next.basic) throw bad('The basic salary must be more than zero');
    const changed = PAY.filter((k) => next[k] !== (sal ? sal[`${k}_h`] : 0)); // a first pay: only what is not zero is new
    if (changed.length) {
      if (!from) throw bad('Give the date the new pay starts from');
      const run = db.prepare("SELECT month FROM hr_payruns WHERE status IN ('APPROVED','PAID') AND month>=? ORDER BY month LIMIT 1").get(from.slice(0, 7));
      if (run) throw bad(`The payroll for ${run.month} is already approved. A pay change can start from ${nextMonth(run.month)}-01 at the earliest.`);
      const later = db.prepare('SELECT effective_from FROM hr_salaries WHERE staff_id=? AND effective_from>? ORDER BY effective_from LIMIT 1').get(st.id, from);
      if (later) throw bad(`A later pay change is already on record from ${later.effective_from}. Change it in the person's file.`);
      for (const k of changed) out.changes.push({ field: PAY_LABEL[k], from: sal ? sar(sal[`${k}_h`]) : null, to: sar(next[k]) });
      out.pay = Object.fromEntries(PAY.map((k) => [k, sar(next[k])]));
    }
  }
  out.action = out.changes.length ? 'UPDATE' : 'SAME';
  return out;
}

/** Checks the rows, and saves them when `commit` is true. Nothing is saved unless every saved row went through. */
function importPay(db, user, body) {
  hrOnly(user);
  const rows = S.arr(body.rows, 'rows');
  if (!rows.length) throw bad('The file has no rows');
  if (rows.length > MAX_ROWS) throw bad(`At most ${MAX_ROWS} rows at a time`);
  const from = plain(body.effective_from) ? reqDate(plain(body.effective_from), 'date the pay starts from') : null;
  const reason = txt(body.reason, 'Reason', 300) || 'Pay loaded from Excel';
  const staff = new Map(db.prepare('SELECT id, staff_no, name, name_en, status FROM staff').all().map((s) => [s.staff_no.toLowerCase(), s]));
  const ibans = new Map(db.prepare('SELECT staff_id, iban FROM hr_profiles WHERE iban IS NOT NULL').all().map((p) => [p.iban, p.staff_id]));
  const seen = new Set(), out = [];
  rows.forEach((r, i) => {
    const row = r && typeof r === 'object' ? { ...r, row: Number(r.row) || i + 1 } : { row: i + 1 };
    const no = plain(row.staff_no);
    const problem = (error) => out.push({ row: row.row, staff_no: no || null, name: plain(row.name) || null, action: 'PROBLEM', error, changes: [], warnings: [] });
    if (!no) return problem('No staff number');
    const st = staff.get(no.toLowerCase());
    if (!st) return problem('Not in the staff list. Add the person in Staff first.');
    if (st.status !== 'ACTIVE') return problem('This person has left');
    if (seen.has(st.id)) return problem('The same person is twice in the file');
    seen.add(st.id);
    try { out.push(readRow(db, row, st, from, ibans)); } catch (e) { if (!e.status || e.status >= 500) throw e; problem(e.message); }
  });
  const counts = { UPDATE: 0, SAME: 0, PROBLEM: 0 };
  for (const x of out) counts[x.action] += 1;
  const result = { rows: out.map(({ profile, pay, ...x }) => ({ ...x, pay_change: !!pay })), counts, from };
  if (!body.commit) return result;
  const todo = out.filter((x) => x.action === 'UPDATE');
  if (!todo.length) throw bad('Nothing to save: no row changes anything');
  db.tx(() => {
    for (const x of todo) {
      if (Object.keys(x.profile).length) H.saveProfile(db, user, x.staff_id, x.profile);
      if (x.pay) H.addSalary(db, user, x.staff_id, { effective_from: from, ...x.pay, reason });
    }
    audit(db, user, 'HR_PAY_UPLOAD', 'hr', null, `Pay and bank details loaded from Excel for ${todo.length} people${from ? ` (pay from ${from})` : ''}`);
  });
  return { ...result, saved: todo.length };
}

module.exports = { payForm, importPay, internal: { readRow } };
