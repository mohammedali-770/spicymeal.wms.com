'use strict';
// Recurring payments: dashboard, weekly / monthly / comparison reports, calendar, reminders and expense alerts.
// Every figure here is added up from the stored records at the moment it is asked for — nothing is kept, nothing is estimated.
//   expense  = what a due period costs (its invoice plus adjustments, else its expected amount), dated by its due date,
//              and shared between cost centers exactly as allocated — a split expense is counted once, in parts;
//   paid     = payments recorded and not reversed, dated by the payment date, shared between cost centers the same way.
const S = require('./services');
const RC = require('./recurring');
const AL = require('./allocation');

const { id, reqDate, bad, today, addDays, now } = S;
const { canSee, decorate, OCC_SELECT, monthlyCommitment, weekStart, reminderSettings, RP_SELECT } = RC.internal;
const isMonth = (m) => typeof m === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(m);
const monthEnd = (m) => { const [y, mo] = m.split('-').map(Number); return `${m}-${String(new Date(Date.UTC(y, mo, 0)).getUTCDate()).padStart(2, '0')}`; };
const prevMonth = (m) => addDays(`${m}-01`, -1).slice(0, 7);
const daysBetween = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000);
/** The week that holds `date`, starting on weekday `ws` (0 = Sunday … 6 = Saturday). */
function weekRange(date, ws) {
  const dow = new Date(`${date}T00:00:00Z`).getUTCDay(), from = addDays(date, -((dow - ws + 7) % 7));
  return { from, to: addDays(from, 6) };
}
const payeeKey = (o) => (o.supplier_id ? `s${o.supplier_id}` : `b:${String(o.payee || '').toLowerCase()}`);

// ───────────────────────── the facts ─────────────────────────
function readFilters(db, q = {}) {
  const f = { category_id: null, cost_center_id: null, payee: null };
  if (q.category_id) f.category_id = id(q.category_id, 'category');
  if (q.cost_center_id === 'none') f.cost_center_id = 0; else if (q.cost_center_id) f.cost_center_id = id(q.cost_center_id, 'cost center');
  if (q.payee) { if (typeof q.payee !== 'string' || q.payee.length > 220) throw bad('Invalid payee'); f.payee = q.payee; }
  return f;
}
/**
 * Every live due period cut into its cost-center slices (E), and every live payment cut the same way (P).
 * Filters are applied here once, so every total built from E and P agrees with every other.
 */
function facts(db, f = {}) {
  const t = today(), m = AL.maps(db);
  const occs = db.prepare(`${OCC_SELECT} WHERE o.cancelled=0 ORDER BY o.due_date, o.id`).all().map((o) => decorate(o, t));
  const E = [], byId = new Map(), keep = (o) => (!f.category_id || o.category_id === f.category_id) && (!f.payee || payeeKey(o) === f.payee);
  const ccOk = (x) => f.cost_center_id == null || (x.cost_center_id || 0) === f.cost_center_id;
  for (const o of occs) {
    if (!keep(o)) continue;
    o.alloc = AL.resolve(o, m); byId.set(o.id, o);
    for (const x of o.alloc.slices) if (ccOk(x)) E.push({ o, cc: x.cost_center_id || 0, cc_code: x.code, cc_name: x.name, expense_h: x.expense_h, expected_h: x.expected_h, paid_h: x.paid_h, outstanding_h: x.outstanding_h, share: x.share });
  }
  // Each payment is shared out as the difference between the period's running total paid before and after it, each split
  // the same way as on the period page — so the payments of a period add up, per cost center, to exactly what that page shows.
  const P = [], before = new Map();
  for (const p of db.prepare('SELECT id, occurrence_id, paid_date, amount_h, method, reference FROM occurrence_payments WHERE reversed_at IS NULL ORDER BY paid_date, id').all()) {
    const o = byId.get(p.occurrence_id);
    if (!o) continue;
    const w = o.alloc.slices.map((x) => x.expense_h), even = w.some((v) => v > 0) ? w : w.map(() => 1);
    const was = before.get(o.id) || 0, a = AL.distribute(was, even), b = AL.distribute(was + p.amount_h, even);
    before.set(o.id, was + p.amount_h);
    o.alloc.slices.forEach((x, i) => { const part = b[i] - a[i]; if (ccOk(x) && part) P.push({ p, o, cc: x.cost_center_id || 0, cc_code: x.code, cc_name: x.name, amount_h: part }); });
  }
  return { t, E, P, occs: [...byId.values()], whole: f.cost_center_id == null };
}
const inRange = (d, from, to) => d >= from && d <= to;
function totals(F, from, to) {
  const z = { expense_h: 0, expected_h: 0, invoiced_h: 0, estimate_h: 0, paid_h: 0, outstanding_h: 0, overdue_h: 0, periods: 0, estimates: 0, payments: 0 };
  const seen = new Set(), pays = new Set();
  for (const e of F.E) if (inRange(e.o.due_date, from, to)) {
    z.expense_h += e.expense_h; z.expected_h += e.expected_h; z.outstanding_h += e.outstanding_h;
    if (e.o.estimated) z.estimate_h += e.expense_h; else z.invoiced_h += e.expense_h;
    if (e.o.overdue) z.overdue_h += e.outstanding_h;
    if (!seen.has(e.o.id)) { seen.add(e.o.id); z.periods++; if (e.o.estimated) z.estimates++; }
  }
  for (const x of F.P) if (inRange(x.p.paid_date, from, to)) { z.paid_h += x.amount_h; if (!pays.has(x.p.id)) { pays.add(x.p.id); z.payments++; } }
  return z;
}
const DIMS = {
  category: (o) => ({ key: `c${o.category_id}`, label: o.category_en, label_ar: o.category_ar }),
  cc: (o, x) => (x.cc ? { key: `k${x.cc}`, label: `${x.cc_code} · ${x.cc_name}`, cost_center_id: x.cc } : { key: 'k0', label: null, cost_center_id: 0 }),
  payee: (o) => ({ key: payeeKey(o), label: o.payee }),
  type: (o) => ({ key: o.payment_type, label: o.payment_type }),
  month: (o, x, d) => ({ key: d.slice(0, 7), label: d.slice(0, 7) }),
};
/** Expense (by due date) and paid (by payment date) in a range, grouped by one dimension. */
function breakdown(F, from, to, dim, weekOf) {
  const g = dim === 'week' ? (o, x, d) => { const w = weekOf(d); return { key: w.from, label: w.from, to: w.to }; } : DIMS[dim];
  const out = new Map(), row = (k) => { if (!out.has(k.key)) out.set(k.key, { ...k, expense_h: 0, paid_h: 0, outstanding_h: 0 }); return out.get(k.key); };
  for (const e of F.E) if (inRange(e.o.due_date, from, to)) { const r = row(g(e.o, e, e.o.due_date)); r.expense_h += e.expense_h; r.outstanding_h += e.outstanding_h; }
  for (const x of F.P) if (inRange(x.p.paid_date, from, to)) row(g(x.o, x, x.p.paid_date)).paid_h += x.amount_h;
  const rows = [...out.values()];
  return dim === 'month' || dim === 'week' ? rows.sort((a, b) => (a.key < b.key ? -1 : 1)) : rows.sort((a, b) => b.expense_h + b.paid_h - (a.expense_h + a.paid_h) || String(a.label).localeCompare(String(b.label)));
}
/** Two breakdowns side by side: A is "this", B is "the one it is compared with". */
function sideBySide(a, b) {
  const m = new Map();
  for (const r of a) m.set(r.key, { ...r, b_expense_h: 0, b_paid_h: 0 });
  for (const r of b) { const x = m.get(r.key) || { ...r, expense_h: 0, paid_h: 0, outstanding_h: 0 }; x.b_expense_h = r.expense_h; x.b_paid_h = r.paid_h; m.set(r.key, x); }
  return [...m.values()].map((r) => ({ ...r, change_h: r.expense_h - r.b_expense_h })).sort((x, y) => y.expense_h + y.b_expense_h - (x.expense_h + x.b_expense_h));
}
const occRow = (o) => ({ id: o.id, code: o.code, name: o.name, payee: o.payee, due_date: o.due_date, period_key: o.period_key, status: o.status, overdue: o.overdue, days_overdue: o.days_overdue, estimated: o.estimated,
  payable_h: o.payable_h, paid_h: o.paid_h, outstanding_h: o.outstanding_h, category_en: o.category_en, category_ar: o.category_ar, payment_type: o.payment_type, last_paid: o.last_paid, split: o.alloc?.split || false });
// a due period that still needs attention: money to pay, or an invoice still awaited
const isOpen = (o) => o.status !== 'PAID' && (o.outstanding_h > 0 || o.estimated);
function options(db) {
  const payees = new Map();
  for (const r of db.prepare(`SELECT rp.supplier_id, COALESCE(s.supplier_name, rp.beneficiary) AS payee FROM recurring_payments rp LEFT JOIN suppliers s ON s.id=rp.supplier_id`).all()) payees.set(payeeKey(r), r.payee);
  return { categories: db.prepare('SELECT id, name_en, name_ar FROM expense_categories WHERE parent_id IS NULL ORDER BY sort_order, name_en').all(),
    cost_centers: db.prepare('SELECT id, code, name FROM cost_centers ORDER BY code COLLATE NOCASE').all(),
    payees: [...payees].map(([key, label]) => ({ key, label })).sort((a, b) => String(a.label).localeCompare(String(b.label))) };
}
function bankToMatch(db, from, to) {
  return db.prepare(`SELECT COUNT(*) AS count, COALESCE(SUM(rest),0) AS amount_h FROM (SELECT l.amount_h - COALESCE((SELECT SUM(m.amount_h) FROM bank_matches m WHERE m.line_id=l.id AND m.undone_at IS NULL),0) AS rest
    FROM bank_lines l WHERE l.direction='DEBIT' AND l.void_at IS NULL AND l.aside_at IS NULL
      AND NOT EXISTS (SELECT 1 FROM gl_bank_posts g WHERE g.line_id=l.id) AND l.txn_date BETWEEN ? AND ?) WHERE rest > 0`).get(from || '0000-01-01', to || '9999-12-31');
}
function commitments(db, f) {
  const m = AL.maps(db); let total = 0, count = 0;
  for (const d of db.prepare(`${RP_SELECT} WHERE rp.active=1`).all()) {
    if (f.category_id && d.category_id !== f.category_id) continue;
    if (f.payee && payeeKey(d) !== f.payee) continue;
    let share = 1;
    if (f.cost_center_id != null) {
      const tpl = m.tpl.get(d.id);
      share = tpl?.length ? (tpl.find((r) => r.cost_center_id === f.cost_center_id)?.percent_bp || 0) / 10000 : (d.cost_center_id || 0) === f.cost_center_id ? 1 : 0;
    }
    if (!share) continue;
    total += Math.round(monthlyCommitment(d) * share); count++;
  }
  return { monthly_h: total, count };
}

// ───────────────────────── dashboard ─────────────────────────
function dashboard(db, user, q = {}) {
  canSee(user);
  const f = readFilters(db, q), F = facts(db, f), t = F.t, ws = weekStart(db);
  const month = t.slice(0, 7), from = q.from ? reqDate(q.from, 'from') : `${month}-01`, to = q.to ? reqDate(q.to, 'to') : monthEnd(month);
  if (from > to) throw bad('"From" date must be on or before "To" date');
  if (daysBetween(from, to) > 366 * 3) throw bad('Choose a period of at most 3 years');
  const wk = weekRange(t, ws), mo = { from: `${month}-01`, to: monthEnd(month) };
  const all = totals(F, '0000-01-01', '9999-12-31'), wT = totals(F, wk.from, wk.to), mT = totals(F, mo.from, mo.to);
  const withInvoice = new Set(), overdue = new Set(); let invH = 0, ovH = 0;
  for (const e of F.E) {
    if (e.o.has_invoice && e.outstanding_h > 0) { invH += e.outstanding_h; withInvoice.add(e.o.id); }
    if (e.o.overdue && e.outstanding_h > 0) { ovH += e.outstanding_h; overdue.add(e.o.id); }
  }
  const len = daysBetween(from, to) + 1, pFrom = addDays(from, -len), pTo = addDays(from, -1);
  const cur = totals(F, from, to), prev = totals(F, pFrom, pTo);
  const open = F.occs.filter(isOpen), amountOf = (o) => F.E.filter((e) => e.o === o).reduce((a, e) => a + (o.estimated ? e.expense_h : e.outstanding_h), 0);
  const upcoming = [7, 15, 30].map((n) => { const list = open.filter((o) => !o.overdue && inRange(o.due_date, t, addDays(t, n - 1))).filter((o) => F.whole || amountOf(o) > 0); return { days: n, count: list.length, amount_h: list.reduce((a, o) => a + amountOf(o), 0) }; });
  const list = (rows) => rows.filter((o) => F.whole || amountOf(o) > 0).slice(0, 200).map((o) => ({ ...occRow(o), amount_h: amountOf(o) }));
  return { today: t, from, to, filters: { category_id: f.category_id || '', cost_center_id: f.cost_center_id === 0 ? 'none' : f.cost_center_id || '', payee: f.payee || '' }, options: options(db),
    overview: { week: { ...wk, expected_h: wT.expense_h, paid_h: wT.paid_h }, month: { ...mo, expected_h: mT.expense_h, paid_h: mT.paid_h },
      outstanding_invoices: { count: withInvoice.size, amount_h: invH }, overdue: { count: overdue.size, amount_h: ovH }, outstanding_h: all.outstanding_h,
      unmatched_bank: bankToMatch(db), commitments: commitments(db, f) },
    range: cur, previous: { from: pFrom, to: pTo, ...prev },
    by_category: breakdown(F, from, to, 'category'), by_cost_center: breakdown(F, from, to, 'cc'), by_payee: breakdown(F, from, to, 'payee').slice(0, 50), by_type: breakdown(F, from, to, 'type'),
    by_month: breakdown(F, from, to, 'month'), by_week: breakdown(F, from, to, 'week', (d) => weekRange(d, ws)).slice(-60),
    upcoming, upcoming_list: list(open.filter((o) => !o.overdue && inRange(o.due_date, t, addDays(t, 29)))), overdue_list: list(open.filter((o) => o.overdue)) };
}

// ───────────────────────── weekly and monthly reports ─────────────────────────
function weekly(db, user, q = {}) {
  canSee(user);
  const f = readFilters(db, q), F = facts(db, f), ws = weekStart(db);
  const wk = weekRange(q.date ? reqDate(q.date, 'date') : F.t, ws), pw = { from: addDays(wk.from, -7), to: addDays(wk.from, -1) };
  const share = (o) => F.E.filter((e) => e.o === o);
  const due = F.occs.filter((o) => inRange(o.due_date, wk.from, wk.to)).map((o) => ({ ...occRow(o), amount_h: share(o).reduce((a, e) => a + e.expense_h, 0), still_h: share(o).reduce((a, e) => a + e.outstanding_h, 0) })).filter((r) => F.whole || r.amount_h > 0);
  const paid = new Map();
  for (const x of F.P) if (inRange(x.p.paid_date, wk.from, wk.to)) { const r = paid.get(x.p.id) || { id: x.p.id, occurrence_id: x.o.id, code: x.o.code, name: x.o.name, payee: x.o.payee, paid_date: x.p.paid_date, method: x.p.method, reference: x.p.reference, amount_h: 0 }; r.amount_h += x.amount_h; paid.set(x.p.id, r); }
  const overdue = F.occs.filter((o) => isOpen(o) && o.overdue && o.due_date <= wk.to).map((o) => ({ ...occRow(o), still_h: share(o).reduce((a, e) => a + e.outstanding_h, 0) })).filter((r) => F.whole || r.still_h > 0);
  return { today: F.t, week: wk, week_start: ws, previous: { ...pw, ...totals(F, pw.from, pw.to) }, totals: totals(F, wk.from, wk.to), options: options(db),
    filters: { category_id: f.category_id || '', cost_center_id: f.cost_center_id === 0 ? 'none' : f.cost_center_id || '', payee: f.payee || '' },
    due, settled: [...paid.values()], outstanding: due.filter((r) => r.still_h > 0 || (r.estimated && r.status !== 'PAID')), overdue: overdue.slice(0, 300), overdue_h: overdue.reduce((a, r) => a + r.still_h, 0),
    by_category: breakdown(F, wk.from, wk.to, 'category'), by_cost_center: breakdown(F, wk.from, wk.to, 'cc'), unmatched_bank: bankToMatch(db, wk.from, wk.to) };
}
function monthly(db, user, q = {}) {
  canSee(user);
  const f = readFilters(db, q), F = facts(db, f);
  const m = q.month === undefined || q.month === '' ? F.t.slice(0, 7) : q.month;
  if (!isMonth(m)) throw bad('Invalid month');
  const pm = prevMonth(m), A = [`${m}-01`, monthEnd(m)], B = [`${pm}-01`, monthEnd(pm)];
  const both = (dim) => sideBySide(breakdown(F, ...A, dim), breakdown(F, ...B, dim));
  const hist = new Map();
  for (const x of F.P) if (inRange(x.p.paid_date, ...A)) { const k = payeeKey(x.o), r = hist.get(k) || { key: k, payee: x.o.payee, payments: new Set(), paid_h: 0, last_paid: null }; r.payments.add(x.p.id); r.paid_h += x.amount_h; if (!r.last_paid || x.p.paid_date > r.last_paid) r.last_paid = x.p.paid_date; hist.set(k, r); }
  const exp = new Map(breakdown(F, ...A, 'payee').map((r) => [r.key, r]));
  const payees = [...new Set([...hist.keys(), ...exp.keys()])].map((k) => ({ key: k, payee: hist.get(k)?.payee ?? exp.get(k).label, payments: hist.get(k)?.payments.size || 0, paid_h: hist.get(k)?.paid_h || 0, last_paid: hist.get(k)?.last_paid || null,
    expense_h: exp.get(k)?.expense_h || 0, outstanding_h: exp.get(k)?.outstanding_h || 0 })).sort((a, b) => b.expense_h + b.paid_h - (a.expense_h + a.paid_h));
  return { today: F.t, month: m, previous_month: pm, totals: totals(F, ...A), previous: totals(F, ...B), options: options(db),
    filters: { category_id: f.category_id || '', cost_center_id: f.cost_center_id === 0 ? 'none' : f.cost_center_id || '', payee: f.payee || '' },
    by_category: both('category'), by_cost_center: both('cc'), by_type: both('type'), payees };
}
/** Two periods of the caller's choosing, side by side, grouped by category, cost center or payee. */
function compare(db, user, q = {}) {
  canSee(user);
  const f = readFilters(db, q), F = facts(db, f);
  const d = (k) => reqDate(q[k], 'date'), A = [d('a_from'), d('a_to')], B = [d('b_from'), d('b_to')];
  if (A[0] > A[1] || B[0] > B[1]) throw bad('"From" date must be on or before "To" date');
  for (const r of [A, B]) if (daysBetween(r[0], r[1]) > 366 * 3) throw bad('Choose a period of at most 3 years');
  const group = ['category', 'cc', 'payee', 'type'].includes(q.group) ? q.group : 'category';
  let rows = sideBySide(breakdown(F, ...A, group), breakdown(F, ...B, group));
  // "selected cost centers against each other": only the chosen ones
  const pick = String(q.cc_ids || '').split(',').filter(Boolean).slice(0, 40).map((v) => id(v, 'cost center'));
  if (group === 'cc' && pick.length) rows = rows.filter((r) => pick.includes(r.cost_center_id));
  return { today: F.t, a: { from: A[0], to: A[1], ...totals(F, ...A) }, b: { from: B[0], to: B[1], ...totals(F, ...B) }, group, rows, cc_ids: pick, options: options(db),
    filters: { category_id: f.category_id || '', cost_center_id: f.cost_center_id === 0 ? 'none' : f.cost_center_id || '', payee: f.payee || '' } };
}

// ───────────────────────── calendar ─────────────────────────
function calendar(db, user, q = {}) {
  canSee(user);
  const t = today();
  let from, to;
  if (q.from || q.to) { from = reqDate(q.from, 'from'); to = reqDate(q.to, 'to'); if (from > to) throw bad('"From" date must be on or before "To" date'); if (daysBetween(from, to) > 400) throw bad('Choose a period of at most 400 days'); }
  else { const m = q.month === undefined || q.month === '' ? t.slice(0, 7) : q.month; if (!isMonth(m)) throw bad('Invalid month'); from = `${m}-01`; to = monthEnd(m); }
  const rows = db.prepare(`${OCC_SELECT} WHERE o.cancelled=0 AND o.due_date BETWEEN ? AND ? ORDER BY o.due_date, o.id`).all(from, to).map((o) => occRow(decorate(o, t)));
  const overdue = db.prepare(`${OCC_SELECT} WHERE o.cancelled=0 AND o.due_date < ? ORDER BY o.due_date, o.id`).all(t).map((o) => decorate(o, t)).filter(isOpen).map(occRow);
  return { today: t, from, to, month: from.slice(0, 7), week_start: weekStart(db), rows, overdue: overdue.slice(0, 300), reminders: reminders(db, user) };
}

// ───────────────────────── reminders ─────────────────────────
// Shown inside the system only. Nothing is sent by e-mail, SMS or WhatsApp, and no background job is needed:
// what is due is worked out whenever a screen asks, so a reminder can never be "missed" by a stopped scheduler.
const STAGE_DAYS = [['d0', 0], ['d1', 1], ['d3', 3], ['d7', 7]];
function reminders(db, user) {
  canSee(user);
  const t = today(), s = reminderSettings(db), on = STAGE_DAYS.filter(([k]) => s[k]);
  const far = on.length ? on[on.length - 1][1] : -1;
  const seen = new Set(db.prepare('SELECT occurrence_id, stage FROM reminder_reads WHERE user_id=?').all(user.id).map((r) => `${r.occurrence_id}:${r.stage}`));
  const items = [];
  for (const o of db.prepare(`${OCC_SELECT} WHERE o.cancelled=0 AND o.due_date<=? ORDER BY o.due_date, o.id`).all(addDays(t, Math.max(far, 0))).map((x) => decorate(x, t))) {
    if (!isOpen(o)) continue;
    const days = daysBetween(t, o.due_date);
    const stage = days < 0 ? (s.overdue ? 'overdue' : null) : on.find(([, n]) => days <= n)?.[0] || null;   // the nearest reminder that is switched on
    if (!stage) continue;
    items.push({ ...occRow(o), stage, days, read: seen.has(`${o.id}:${stage}`) });
  }
  return { settings: s, items: items.slice(0, 400), unread: items.filter((i) => !i.read).length };
}
function markReminders(db, user, body) {
  canSee(user);
  return db.tx(() => {
    const put = db.prepare('INSERT OR IGNORE INTO reminder_reads (user_id, occurrence_id, stage, seen_at) VALUES (?,?,?,?)');
    const list = body.all === true ? reminders(db, user).items.filter((i) => !i.read) : [{ id: id(body.occurrence_id, 'due payment'), stage: body.stage }];
    for (const i of list) {
      if (!['d0', 'd1', 'd3', 'd7', 'overdue'].includes(i.stage)) throw bad('Invalid reminder');
      if (!db.prepare('SELECT 1 FROM payment_occurrences WHERE id=?').get(i.id)) throw bad('Due payment not found');
      put.run(user.id, i.id, i.stage, now());
    }
    return { marked: list.length };
  });
}
const unreadReminders = (db, user) => reminders(db, user).unread;

// ───────────────────────── expense alerts ─────────────────────────
// FACT     = something the records state (an invoice number used twice, an invoice that has not arrived).
// POSSIBLE = an amount that is unusual next to its own history. Unusual is not wrong: it is something to look at.
const JUMP_PCT = 25, JUMP_MIN_H = 100_00, CC_PCT = 50, CC_MIN_H = 500_00, RECENT_DAYS = 90;
function alerts(db, user) {
  canSee(user);
  const F = facts(db, {}), t = F.t, since = addDays(t, -RECENT_DAYS), out = [];
  const ccOf = (o) => (o.alloc.rows.length ? o.alloc.rows.map((r) => r.code).join(', ') : null);
  const base = (o, kind, certainty, extra) => ({ kind, certainty, occurrence_id: o.id, code: o.code, name: o.name, payee: o.payee, cost_centers: ccOf(o), date: o.due_date, period_key: o.period_key, amount_h: o.payable_h, ...extra });
  const byRp = new Map();
  for (const o of F.occs) { if (!byRp.has(o.recurring_payment_id)) byRp.set(o.recurring_payment_id, []); byRp.get(o.recurring_payment_id).push(o); }
  for (const list of byRp.values()) list.forEach((o, i) => {
    // a split by amount that no longer adds up to the amount (the amount changed after the split was entered)
    if (o.alloc.problem) out.push(base(o, 'SPLIT_MISMATCH', 'FACT', { compare_h: o.alloc.allocated_h, diff_h: o.alloc.allocated_h - o.payable_h }));
    if (o.estimated && o.due_date <= t) out.push(base(o, 'MISSING_INVOICE', 'FACT', { compare_h: o.expected_amount_h, days: daysBetween(o.due_date, t) }));
    if (!o.estimated && o.overdue && o.outstanding_h > 0) out.push(base(o, 'NOT_SETTLED', 'FACT', { compare_h: o.paid_h, diff_h: o.outstanding_h, days: o.days_overdue }));
    if (o.estimated || o.due_date < since) return;
    if (o.payment_type === 'FIXED' && o.has_invoice && o.base_h !== o.expected_amount_h) out.push(base(o, 'DIFFERS_FROM_FIXED', 'FACT', { amount_h: o.base_h, compare_h: o.expected_amount_h, diff_h: o.base_h - o.expected_amount_h }));
    const hist = list.slice(0, i).filter((x) => !x.estimated).slice(-6);
    if (hist.length >= 2) {
      const avg = Math.round(hist.reduce((a, x) => a + x.base_h, 0) / hist.length);
      if (avg > 0 && o.base_h - avg >= JUMP_MIN_H && (o.base_h - avg) * 100 >= avg * JUMP_PCT)
        out.push(base(o, 'ABOVE_AVERAGE', 'POSSIBLE', { amount_h: o.base_h, compare_h: avg, diff_h: o.base_h - avg, pct: Math.round(((o.base_h - avg) * 100) / avg), periods: hist.length }));
    }
  });
  const byInv = new Map();
  for (const o of F.occs) if (o.invoice_no_norm) { const k = `${payeeKey(o)}|${o.invoice_no_norm}`; if (!byInv.has(k)) byInv.set(k, []); byInv.get(k).push(o); }
  for (const list of byInv.values()) if (list.length > 1) for (const o of list)
    out.push(base(o, 'REPEATED_INVOICE', 'FACT', { invoice_no: o.invoice_no, others: list.filter((x) => x !== o).map((x) => x.code).join(', '), accepted: o.invoice_dup_reason || null }));
  // a cost center whose month so far is well above its own last three months
  const m0 = t.slice(0, 7), months = [prevMonth(m0), prevMonth(prevMonth(m0)), prevMonth(prevMonth(prevMonth(m0)))];
  const cur = breakdown(F, `${m0}-01`, monthEnd(m0), 'cc'), past = months.map((m) => new Map(breakdown(F, `${m}-01`, monthEnd(m), 'cc').map((r) => [r.key, r.expense_h])));
  for (const r of cur) {
    if (!r.cost_center_id) continue;
    const h = past.map((p) => p.get(r.key) || 0).filter((v) => v > 0);
    if (h.length < 2) continue;
    const avg = Math.round(h.reduce((a, b) => a + b, 0) / h.length);
    if (r.expense_h - avg >= CC_MIN_H && (r.expense_h - avg) * 100 >= avg * CC_PCT)
      out.push({ kind: 'COST_CENTER_HIGH', certainty: 'POSSIBLE', cost_center_id: r.cost_center_id, cost_centers: r.label, date: `${m0}-01`, month: m0, amount_h: r.expense_h, compare_h: avg, diff_h: r.expense_h - avg, pct: Math.round(((r.expense_h - avg) * 100) / avg), periods: h.length });
  }
  const rank = { NOT_SETTLED: 0, MISSING_INVOICE: 1, REPEATED_INVOICE: 2, SPLIT_MISMATCH: 3, DIFFERS_FROM_FIXED: 4, ABOVE_AVERAGE: 5, COST_CENTER_HIGH: 6 };
  out.sort((a, b) => rank[a.kind] - rank[b.kind] || (a.date < b.date ? 1 : -1));
  return { today: t, alerts: out.slice(0, 500), facts: out.filter((a) => a.certainty === 'FACT').length, possible: out.filter((a) => a.certainty === 'POSSIBLE').length,
    rules: { jump_pct: JUMP_PCT, jump_min_h: JUMP_MIN_H, cc_pct: CC_PCT, cc_min_h: CC_MIN_H, recent_days: RECENT_DAYS } };
}

module.exports = { dashboard, weekly, monthly, compare, calendar, reminders, markReminders, unreadReminders, alerts, weekRange, facts, totals, breakdown, internal: { isOpen } };
