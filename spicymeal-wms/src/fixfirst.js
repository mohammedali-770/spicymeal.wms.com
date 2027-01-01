'use strict';
// Fix First: one ranked list at the top of the home page for the administrator and the CFO, of what needs action today.
// It keeps nothing of its own: each line is counted now from the screen it opens, and is gone when the work is done there.
//
// The order is always the same, so two people never see two different "first" things:
//   NOW    something is already late or broken
//   TODAY  something waits for a decision of this person, or happened yesterday
//   SOON   something falls due in the coming days
// and inside each group the order of SOURCES below.
//
// A new feature joins by adding one entry to SOURCES. An entry says who sees it (roles), its group (level), the screen it is
// about (at) and find(), which returns null when there is nothing, or { n, amount_h?, no_amount?, names?, labels?, title_en?,
// title_ar?, date?, href?, level? }. The count follows the same rule as the screen the line opens.

const S = require('./services');
const CC = require('./cashcollect');
const { AppError, today, addDays } = S;
const ADM = 'ADMIN', CFO = 'CFO', ACC = 'ACCOUNTANT';

const CASH_DAYS = 3;          // cash still at a branch this many days after the day it was taken is late
const DIFF_DAYS = 14;         // how far back a till closing that nobody reviewed is still listed
const DIFF_H = 10000;         // SAR 100 of cash, short or over
const PAPER_DAYS = 7;         // a paper that ends within this many days and that nobody is working on
const LEVELS = ['NOW', 'TODAY', 'SOON'];

const uniq = (l) => [...new Set(l.filter(Boolean))];
const oldest = (l) => l.filter(Boolean).sort()[0] || null;
const sum = (l, k) => l.reduce((a, r) => a + (r[k] || 0), 0);
const some = (rows, more) => (rows.length ? { n: rows.length, ...more } : null);

/** What several lines need is read once: the payables calendar, cash collection, the papers. */
function reader(db, user) {
  const kept = {};
  const once = (k, f) => () => (k in kept ? kept[k] : (kept[k] = f()));
  return {
    t: today(),
    payables: once('pay', () => require('./payables').payables(db, { ...user, role: CFO }).rows),   // read only, as on the dashboard
    papers: once('papers', () => require('./gov').board(db, user)),
    watch: once('watch', () => require('./tillwatch').openIssues(db)),
    lists: once('lists', () => {
      const CK = require('./checklists'), day = addDays(CK.businessDay(), -1);
      return CK.results(db, user, { from: day, to: day });
    }),
  };
}
// a request that waits for the reader's own approval is on that line only, never counted a second time as a bill
const mine = (user) => (user.role === ADM ? 'WAITING_OWNER' : 'WAITING_CFO');
const bills = (r, bucket, user) => r.payables().filter((x) => x.bucket === bucket && x.kind !== 'RECURRING' && x.kind !== 'RETURN' && x.stage !== mine(user));
const owed = (rows) => ({ amount_h: sum(rows, 'amount_h'), no_amount: rows.filter((x) => x.amount_h === null).length, date: rows[0]?.due_date });
// the payables calendar is the CFO's; the administrator has the suppliers' accounts
const billLine = (rows, user) => {
  const ids = uniq(rows.map((x) => x.supplier_id));
  return some(rows, { ...owed(rows), names: uniq(rows.map((x) => x.supplier_name)), href: user.role !== ADM ? '#/payables' : `#/supplier-accounts${ids.length === 1 ? `/${ids[0]}` : ''}` });
};
const recurringLine = (rows, view) => some(rows, { ...owed(rows), names: uniq(rows.map((x) => x.title || x.supplier_name)), href: `#/due-payments${view}` });
const watchLine = (rows) => some(rows, { title_en: rows[0]?.title_en, title_ar: rows[0]?.title_ar });

const SOURCES = [
  // ───────── already late or broken ─────────
  { key: 'TILLS', level: 'NOW', roles: [ADM, CFO], at: '#/till-watch', find: (db, user, r) => watchLine(r.watch().filter((x) => x.severity === 'HIGH')) },
  { key: 'EINVOICES', level: 'NOW', roles: [ADM, CFO], at: '#/receivables', find: (db) => {
    // refused by ZATCA, or no answer for an hour: the customer cannot have the invoice yet
    const rows = require('./einvoice').stuck(db);
    return some(rows, { names: rows.map((x) => x.number), date: rows[0] ? require('./zatcaxml').riyadh(rows[0].issued_at).date : null, href: rows.length === 1 ? `#/cust-invoices/${rows[0].source_id}` : '#/receivables?tab=invoices' });
  } },
  { key: 'EINVOICES_TILL', level: 'NOW', roles: [ADM, CFO], at: '#/pos', find: (db) => {
    const rows = require('./tilltax').stuck(db);
    return some(rows, { names: rows.map((x) => x.number), date: rows[0] ? require('./zatcaxml').riyadh(rows[0].created_at).date : null, href: '#/pos?tab=zatca' });
  } },
  { key: 'ORDERS_LATE', level: 'NOW', roles: [ADM, CFO], at: '#/dashboard', find: (db, user, r) => {
    // an order for today is late once branches can no longer change it; with no cut-off time, once its day is over
    const rows = db.prepare("SELECT o.order_date, b.branch_name FROM orders o JOIN branches b ON b.id=o.branch_id WHERE o.status='SUBMITTED' AND o.order_date<=? ORDER BY o.order_date, b.branch_name").all(r.t).filter((x) => x.order_date < r.t || S.orderingClosed(db, r.t));
    return some(rows, { names: uniq(rows.map((x) => x.branch_name)), date: rows[0]?.order_date });
  } },
  { key: 'RECURRING_LATE', level: 'NOW', roles: [ADM, CFO], at: '#/due-payments', find: (db, user, r) => recurringLine(r.payables().filter((x) => x.bucket === 'OVERDUE' && x.kind === 'RECURRING'), '?view=OVERDUE') },
  { key: 'BILLS_LATE', level: 'NOW', roles: [ADM, CFO], at: '#/supplier-accounts', find: (db, user, r) => billLine(bills(r, 'OVERDUE', user), user) },
  { key: 'CASH_LATE', level: 'NOW', roles: [ADM, CFO], at: '#/cash', find: (db, user, r) => {
    // only once cash collection is in use: before the first handover every closing would look late
    const first = db.prepare('SELECT MIN(received_on) d FROM cash_handovers').get().d;
    if (!first) return null;
    const rows = db.prepare(`SELECT c.business_date, c.cash_counted_h, c.cash_system_h, COALESCE(b.branch_name, l.name_en) AS branch_name FROM lw_closings c JOIN lw_branches l ON l.lw_id=c.lw_branch LEFT JOIN branches b ON b.id=l.branch_id
      WHERE l.ignored=0 AND c.sales_h IS NOT NULL AND c.business_date>=? AND c.business_date<? AND NOT EXISTS (SELECT 1 FROM cash_handover_closings h WHERE h.closing_id=c.closing_id)
      ORDER BY c.business_date, c.id`).all(addDays(first, -CASH_DAYS), addDays(r.t, -CASH_DAYS)).map((c) => ({ ...c, cash_h: CC.internal.closingCash(c) })).filter((c) => c.cash_h > 0);
    const names = uniq(rows.map((x) => x.branch_name));   // one line per branch: its cash is collected in one visit
    return names.length ? { n: names.length, names, amount_h: sum(rows, 'cash_h'), date: rows[0].business_date } : null;
  } },
  { key: 'TILL_DIFF', level: 'NOW', roles: [ADM, CFO], at: '#/lazywait', find: (db, user, r) => {
    // as on the Till closings tab: counted cash against expected cash, until someone marks the closing Fine or sends it to HR
    const from = addDays(r.t, -DIFF_DAYS);
    const rows = db.prepare(`SELECT c.business_date, c.cash_counted_h - c.cash_system_h AS diff_h, COALESCE(b.branch_name, l.name_en) AS branch_name FROM lw_closings c JOIN lw_branches l ON l.lw_id=c.lw_branch LEFT JOIN branches b ON b.id=l.branch_id
      WHERE l.ignored=0 AND c.sales_h IS NOT NULL AND c.business_date>=? AND ABS(c.cash_counted_h - c.cash_system_h)>=?
      AND NOT EXISTS (SELECT 1 FROM lw_closing_reviews v WHERE v.closing_id=c.closing_id) ORDER BY ABS(c.cash_counted_h - c.cash_system_h) DESC, c.id`).all(from, DIFF_H);
    return some(rows, { amount_h: rows.reduce((a, x) => a + Math.abs(x.diff_h), 0), names: uniq(rows.map((x) => x.branch_name)), date: oldest(rows.map((x) => x.business_date)), href: `#/lazywait?tab=closings&from=${from}&to=${r.t}&review=todo` });
  } },
  { key: 'COMPLAINTS_LATE', level: 'NOW', roles: [ADM], at: require('./complaints').LINK, find: (db) => {
    const rows = require('./complaints').late(db);
    return some(rows, { names: uniq(rows.map((x) => x.branch_name)), date: rows[0]?.due_day });
  } },
  { key: 'PAPERS_ENDED', level: 'NOW', roles: [ADM], at: '#/gr', find: (db, user, r) => paperLine(r.papers().filter((x) => x.days_left < 0), 'EXPIRED') },
  { key: 'MY_REQUESTS_LATE', level: 'NOW', roles: [ADM, CFO], at: '#/inbox', find: (db, user, r) => {
    // the same requests as To do in the inbox: given to the reader, or to a group the reader is in and nobody took it yet
    const rows = db.prepare(`SELECT t.id, t.subject, t.due_date FROM msg_threads t JOIN msg_members m ON m.thread_id=t.id AND m.user_id=? AND m.archived=0
      WHERE t.kind='REQUEST' AND t.status='OPEN' AND (t.assignee_id=? OR (t.assignee_id IS NULL AND t.created_by<>?)) AND t.due_date<? ORDER BY t.due_date, t.id`).all(user.id, user.id, user.id, r.t);
    return some(rows, { names: rows.map((x) => x.subject), date: rows[0]?.due_date, href: rows.length === 1 ? `#/inbox/${rows[0].id}` : '#/inbox' });
  } },
  // ───────── waits for you, or happened yesterday ─────────
  { key: 'PAY_APPROVE', level: 'TODAY', roles: [ADM, CFO], at: '#/requests', find: (db, user, r) => {
    const where = user.role === ADM ? "pr.status='APPROVED' AND pr.needs_owner=1 AND pr.owner_approved_at IS NULL" : "pr.status='SUBMITTED'";
    const rows = db.prepare(`SELECT pr.id, pr.total_h, pr.due_date, s.supplier_name FROM payment_requests pr JOIN suppliers s ON s.id=pr.supplier_id WHERE ${where} ORDER BY pr.id`).all();
    // one that is already past its due date moves the line up, and its date says why
    const late = oldest(rows.map((x) => (x.due_date && x.due_date < r.t ? x.due_date : null)));
    return some(rows, { level: late ? 'NOW' : undefined, date: late, amount_h: sum(rows, 'total_h'), names: uniq(rows.map((x) => x.supplier_name)), href: `#/requests?status=${user.role === ADM ? 'APPROVED' : 'SUBMITTED'}` });
  } },
  { key: 'PO_APPROVE', level: 'TODAY', roles: [CFO, ADM], at: '#/po', find: (db) => {
    const rows = db.prepare("SELECT s.supplier_name FROM purchase_orders p JOIN suppliers s ON s.id=p.supplier_id WHERE p.status='PENDING_APPROVAL' ORDER BY p.id").all();
    return some(rows, { names: uniq(rows.map((x) => x.supplier_name)) });
  } },
  { key: 'QUOTE_PRICES', level: 'TODAY', roles: [CFO], at: '#/company-sales?stage=PRICE', find: (db) => {
    const rows = db.prepare("SELECT q.subtotal_h, l.company FROM b2b_quotes q JOIN b2b_leads l ON l.id=q.lead_id WHERE q.status='PRICE_APPROVAL' ORDER BY q.id").all();
    return some(rows, { amount_h: sum(rows, 'subtotal_h'), names: uniq(rows.map((x) => x.company)) });
  } },
  { key: 'HANDBOOK', level: 'TODAY', roles: [ADM], at: '#/handbook', find: (db) => {
    const rows = db.prepare("SELECT v.title_en, v.title_ar FROM handbook_versions v JOIN handbook_pages p ON p.id=v.page_id WHERE v.status='WAITING' AND p.archived=0 ORDER BY v.updated_at, v.id").all();
    return some(rows, { title_en: rows[0]?.title_en || rows[0]?.title_ar, title_ar: rows[0]?.title_ar });
  } },
  { key: 'CHANGES', level: 'TODAY', roles: [CFO], at: '#/change-requests', find: (db) => some(db.prepare("SELECT id FROM change_requests WHERE status='PENDING'").all(), {}) },
  { key: 'CASH_CHANGED', level: 'TODAY', roles: [ADM, CFO], at: '#/cash', find: (db) => {
    const rows = CC.internal.changedClosings(db);
    return some(rows, { names: uniq(rows.map((x) => x.branch_name)) });
  } },
  { key: 'SALES_ALERTS', level: 'TODAY', roles: [ADM, CFO, ACC], at: '#/sales-intel', find: (db) => {
    const rows = require('./sialerts').list(db, { severity: 'High' }).alerts;
    return some(rows, { title_en: rows[0]?.title_en, title_ar: rows[0]?.title_ar, date: rows[0]?.first_target, href: '#/sales-intel?tab=alerts&severity=High' });
  } },
  { key: 'LISTS_MISSED', level: 'TODAY', roles: [ADM, CFO], at: '#/checklists', find: (db, user, r) => {
    const l = r.lists();
    return l.totals.missed ? { n: l.totals.missed, names: l.branches.filter((b) => b.missed).map((b) => b.branch_name), href: `#/checklists?from=${l.from}&to=${l.to}` } : null;
  } },
  { key: 'LISTS_PROBLEMS', level: 'TODAY', roles: [ADM, CFO], at: '#/checklists', find: (db, user, r) => {
    const l = r.lists(), rows = l.problems.filter((p) => !p.maint_job_id);   // one with a maintenance job is being worked on
    return some(rows, { names: uniq(rows.map((p) => p.branch_name)), href: `#/checklists?from=${l.from}&to=${l.to}` });
  } },
  // ───────── coming up ─────────
  { key: 'PAPERS_SOON', level: 'SOON', roles: [ADM], at: '#/gr', find: (db, user, r) => paperLine(r.papers().filter((x) => x.days_left >= 0 && x.days_left <= PAPER_DAYS && !x.task_id), 'EXPIRING') },
  { key: 'TILLS_WATCH', level: 'SOON', roles: [ADM, CFO], at: '#/till-watch', find: (db, user, r) => watchLine(r.watch().filter((x) => x.severity !== 'HIGH')) },
  { key: 'BILLS_WEEK', level: 'SOON', roles: [ADM, CFO], at: '#/supplier-accounts', find: (db, user, r) => billLine(bills(r, 'THIS_WEEK', user), user) },
  { key: 'RECURRING_WEEK', level: 'SOON', roles: [ADM, CFO], at: '#/due-payments', find: (db, user, r) => recurringLine(r.payables().filter((x) => x.bucket === 'THIS_WEEK' && x.kind === 'RECURRING'), '') },
];
// a paper without a title of its own is named by its kind (Iqama, …), which the screens put in the reader's language
function paperLine(rows, status) {
  return some(rows, { names: rows.map((x) => [x.title, x.who || x.place].filter(Boolean).join(': ')), labels: rows.map((x) => (x.title ? null : x.label)), date: rows[0]?.expires_on, href: `#/gr?status=${status}` });
}

/** The list of the person signed in. A source that cannot be read is named, and never hides the others. */
function list(db, user) {
  if (![ADM, CFO].includes(user.role)) throw new AppError(403, 'Only the administrator and the CFO can see this');
  const r = reader(db, user), lines = [], failed = [];
  for (const s of SOURCES) {
    if (!s.roles.includes(user.role)) continue;
    try {
      const f = s.find(db, user, r);
      if (!f) continue;
      const names = f.names || [];
      lines.push({ key: s.key, level: f.level || s.level, n: f.n, amount_h: f.amount_h ?? null, no_amount: f.no_amount || 0, names: names.slice(0, 3), labels: (f.labels || []).slice(0, 3),
        more: f.title_en ? f.n - 1 : Math.max(0, names.length - 3), title_en: f.title_en || null, title_ar: f.title_ar || null, date: f.date || null, href: f.href || s.at });
    } catch (e) {
      console.error(`fix first: ${s.key}:`, e.message);
      failed.push({ key: s.key, href: s.at });
    }
  }
  lines.sort((a, b) => LEVELS.indexOf(a.level) - LEVELS.indexOf(b.level));   // a steady sort: the order of SOURCES stays inside a group
  return { today: r.t, lines, failed };
}

module.exports = { list, internal: { SOURCES, LEVELS, CASH_DAYS, DIFF_DAYS, DIFF_H, PAPER_DAYS } };
