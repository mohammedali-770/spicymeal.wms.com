'use strict';
// Till sales and till closings from LazyWait (the restaurant tills), and how they go into the books.
//
//   • What comes in: one file (or one push) in the "spicymeal.lazywait.v1" format below, with each branch's sales for each
//     business day (net, VAT, gross…) and each till closing (cash, cards, other payments, counted cash, the difference).
//     A day or closing brought in again replaces what was there, so a file can be loaded twice without counting twice.
//   • Who sees it: the CFO and the administrator only. Only the CFO maps payment types to accounts and switches booking on.
//   • The books (only once the CFO switches booking on, and from the day the CFO chooses):
//       a day's sales:   Dr Till sales not yet closed (gross) · Cr Restaurant sales (net) · Cr VAT on sales · Cr the part of
//                        gross that is neither net nor VAT (kept on an account of its own so it can be looked into)
//       a till closing:  Dr Till cash of the branch (cash taken + any over/short) · Dr each card or other payment type
//                        · Cr Till sales not yet closed (the closing's sales) · Dr/Cr Cash shortages and overs
//     "Till sales not yet closed" is left with what was sold on shifts that are still open, so it shows what to chase.
//
// File format (amounts in SAR, as LazyWait shows them):
//   { format: 'spicymeal.lazywait.v1', currency: 'SAR', from, to,
//     branches: [{ id, name_en, name_ar }],
//     days: [{ branch_id, date, net_sales, vat, gross_sales, discounts, tips, refunds: {count, amount}, voids: {count, amount}, order_count,
//              payments: [{method, kind, amount, orders}],            (optional) how the day's orders were paid: cash, Geidea, Locate…
//              sources: [{source, orders, gross_sales, net_sales}],     (optional) where the orders came from: the till, call centre, apps…
//              order_types: [{order_type, orders, gross_sales, net_sales}],  (optional) pickup, delivery…
//              items: [{name, units, net_sales, refunded_units}] }],     (optional) the day's best-selling menu items
//       A day sent again without payments, sources or order types keeps the ones already here.
//     closings: [{ branch_id, business_date, closing_id, terminal_name, opened_at, closed_at, opened_by, closed_by, opening_cash, sales_total,
//                  cash: {system, counted}, cards: {system, counted}, other: {system, counted}, card_brands: [{brand, amount}],
//                  other_by_type: [{name, amount}], cash_added, cash_removed, cash_end, total_difference, difference_reason }] }
const crypto = require('node:crypto');
const S = require('./services');
const GL = require('./ledger');

const { AppError, bad, conflict, audit, now, today, reqDate, addDays } = S;
const { meta, setMeta, str, sar } = GL.internal;
const CFO = 'CFO', ADM = 'ADMIN';
const FORMAT = 'spicymeal.lazywait.v1';

const ACC = 'ACCOUNTANT';
// Reading the till sales: the CFO, the administrator and (since 27 Dec 2026) the accountants. Bringing in files, matching
// branches and payment types and making push keys stay with the CFO and the administrator.
const canSee = (u) => u && (u.role === CFO || u.role === ADM || u.role === ACC);
const seeOnly = (u) => { if (!canSee(u)) throw new AppError(403, 'Only the accountants, the CFO and the administrator can see till sales'); };
const canKeep = (u) => u && (u.role === CFO || u.role === ADM);
const keepOnly = (u) => { if (!canKeep(u)) throw new AppError(403, 'Only the CFO and the administrator can do this'); };
// Till closings are open to the same people; the accountants review each one.
const canSeeClosings = (u) => canSee(u);
const closingsOnly = (u) => { if (!canSeeClosings(u)) throw new AppError(403, 'Only the accountants, the CFO and the administrator can see till closings'); };
const cfoOnly = (u) => { if (!u || u.role !== CFO) throw new AppError(403, 'Only the CFO can do this'); };

/** Booking into the books is on (switched by the CFO). The statements use this to drop their "no sales yet" note. */
const linked = (db) => meta(db, 'lw.book') === '1';
const bookFrom = (db) => meta(db, 'lw.book_from') || null;

// ───────────────────────── reading a file ─────────────────────────
const isDay = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`));
function money(v, where, { nullable = false } = {}) {
  if (v === undefined || v === null || v === '') { if (nullable) return null; return 0; }
  const n = typeof v === 'number' ? v : Number(String(v).replace(/,/g, ''));
  if (!Number.isFinite(n) || Math.abs(n) > 1e9) throw bad(`${where}: “${String(v).slice(0, 20)}” is not an amount`);
  return Math.round(n * 100);
}
const count = (v) => { const n = Number(v); return Number.isFinite(n) && n >= 0 ? Math.round(n) : 0; };
const text = (v, max = 200) => str(v, max);
// The business day a closing belongs to when the file does not say: LazyWait's day runs to 04:00 (closed_at is local time).
function closedDay(closedAt) {
  const m = /^(\d{4}-\d{2}-\d{2})[ T](\d{2})/.exec(String(closedAt || ''));
  if (!m) return null;
  return Number(m[2]) < 4 ? addDays(m[1], -1) : m[1];
}

// An optional list on a day (payments, sources, order types): null when the file leaves it out, so what is here is kept.
function detail(v, where, k, f) {
  if (v === undefined || v === null) return null;
  if (!Array.isArray(v)) throw bad(`${where}: “${k}” must be a list`);
  return JSON.stringify(v.map(f).filter((x) => x.name));
}

/** Checks a file and turns it into rows in halalas. Throws on a file that is not ours; problems in a row are listed. */
function readFile(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw bad('This is not a LazyWait sales file');
  if (data.format !== FORMAT) throw bad(`This is not a LazyWait sales file (expected format “${FORMAT}”)`);
  if (data.currency && data.currency !== 'SAR') throw bad(`The file is in ${String(data.currency).slice(0, 5)}; only SAR is taken`);
  const list = (k) => { const v = data[k] ?? []; if (!Array.isArray(v)) throw bad(`“${k}” must be a list`); return v; };
  const branches = new Map();
  for (const b of list('branches')) {
    const id = text(b?.id, 64);
    if (!id) throw bad('A branch in the file has no id');
    branches.set(id, { lw_id: id, name_en: text(b.name_en, 120), name_ar: text(b.name_ar, 120) });
  }
  const problems = [];
  const days = [], seenDay = new Set();
  list('days').forEach((d, i) => {
    const where = `Day ${i + 1}`;
    try {
      const lw = text(d?.branch_id, 64);
      if (!lw || !branches.has(lw)) throw bad(`${where}: branch “${lw || ''}” is not in the file's branch list`);
      if (!isDay(d.date)) throw bad(`${where}: “${String(d.date).slice(0, 20)}” is not a date`);
      const k = `${lw}|${d.date}`;
      if (seenDay.has(k)) throw bad(`${where}: the same branch and day are in the file twice`);
      seenDay.add(k);
      days.push({ lw_branch: lw, business_date: d.date, net_h: money(d.net_sales, where), vat_h: money(d.vat, where), gross_h: money(d.gross_sales, where),
        discounts_h: money(d.discounts, where), tips_h: money(d.tips, where), refunds_h: money(d.refunds?.amount, where), refund_count: count(d.refunds?.count),
        voids_h: money(d.voids?.amount, where), void_count: count(d.voids?.count), order_count: count(d.order_count),
        payments: detail(d.payments, where, 'payments', (p) => ({ name: text(p?.method, 80), kind: (text(p?.kind, 10) || 'other').toLowerCase(), amount_h: money(p?.amount, where), orders: count(p?.orders) })),
        sources: detail(d.sources, where, 'sources', (x) => ({ name: text(x?.source, 80), orders: count(x?.orders), gross_h: money(x?.gross_sales, where), net_h: money(x?.net_sales, where) })),
        order_types: detail(d.order_types, where, 'order_types', (x) => ({ name: text(x?.order_type, 80), orders: count(x?.orders), gross_h: money(x?.gross_sales, where), net_h: money(x?.net_sales, where) })),
        items: detail(d.items, where, 'items', (x) => ({ name: text(x?.name, 120), units: count(x?.units), net_h: money(x?.net_sales, where), refunded: count(x?.refunded_units) })) });
    } catch (e) { if (e instanceof AppError) problems.push(e.message); else throw e; }
  });
  const closings = [], seenClosing = new Set();
  list('closings').forEach((c, i) => {
    const where = `Closing ${i + 1}`;
    try {
      const lw = text(c?.branch_id, 64), cid = text(c?.closing_id, 64);
      if (!lw || !branches.has(lw)) throw bad(`${where}: branch “${lw || ''}” is not in the file's branch list`);
      if (!cid) throw bad(`${where}: no closing id`);
      if (seenClosing.has(cid)) throw bad(`${where}: closing ${cid} is in the file twice`);
      seenClosing.add(cid);
      const day = isDay(c.business_date) ? c.business_date : closedDay(c.closed_at);
      if (!day) throw bad(`${where}: no business day and no closing time`);
      const m = (v) => money(v, where, { nullable: true });
      const tenders = [
        ...(Array.isArray(c.card_brands) ? c.card_brands : []).map((t) => ({ kind: 'CARD', name: text(t?.brand, 80), amount_h: money(t?.amount, where) })),
        ...(Array.isArray(c.other_by_type) ? c.other_by_type : []).map((t) => ({ kind: 'OTHER', name: text(t?.name, 80), amount_h: money(t?.amount, where) })),
      ].filter((t) => t.name && t.amount_h);
      closings.push({ closing_id: cid, lw_branch: lw, business_date: day, terminal: text(c.terminal_name, 80), opened_at: text(c.opened_at, 30), closed_at: text(c.closed_at, 30),
        opened_by: text(c.opened_by, 120), closed_by: text(c.closed_by, 120), opening_cash_h: m(c.opening_cash), sales_h: m(c.sales_total),
        cash_system_h: m(c.cash?.system), cash_counted_h: m(c.cash?.counted), cards_system_h: m(c.cards?.system), cards_counted_h: m(c.cards?.counted),
        other_system_h: m(c.other?.system), other_counted_h: m(c.other?.counted), cash_added_h: m(c.cash_added), cash_removed_h: m(c.cash_removed), cash_end_h: m(c.cash_end),
        difference_h: m(c.total_difference), reason: text(c.difference_reason, 500), tenders: JSON.stringify(tenders) });
    } catch (e) { if (e instanceof AppError) problems.push(e.message); else throw e; }
  });
  if (!days.length && !closings.length && !problems.length) throw bad('There is nothing to import in this file');
  return { branches: [...branches.values()], days, closings, problems };
}

// ───────────────────────── matching LazyWait branches to ours ─────────────────────────
// Names are spelt differently (Al-Zuhur / Zuhoor, Al Jesh / Jish): compare their consonants, without a leading "al".
const skeleton = (s) => String(s || '').toLowerCase().replace(/\(.*?\)/g, ' ').split(/[^a-z]+/).filter((w) => w && w !== 'al').map((w) => w.replace(/^al(?=.{3})/, ''))
  .join('').replace(/[aeiouy]/g, '').replace(/(.)\1+/g, '$1');
function suggestBranch(db, name) {
  const k = skeleton(name);
  if (k.length < 2) return null;
  const ours = db.prepare('SELECT id, branch_name, branch_code FROM branches WHERE active=1').all();
  const exact = ours.filter((b) => skeleton(b.branch_name) === k || skeleton(b.branch_code) === k);
  if (exact.length === 1) return exact[0].id;
  if (exact.length) return null;
  const near = ours.filter((b) => { const o = skeleton(b.branch_name); return o.length >= 3 && (k.startsWith(o) || o.startsWith(k)); });
  return near.length === 1 ? near[0].id : null;
}
function rememberBranches(db, list) {
  const get = db.prepare('SELECT * FROM lw_branches WHERE lw_id=?');
  const ins = db.prepare('INSERT INTO lw_branches (lw_id, name_en, name_ar, branch_id, seen_at) VALUES (?,?,?,?,?)');
  const upd = db.prepare('UPDATE lw_branches SET name_en=COALESCE(?, name_en), name_ar=COALESCE(?, name_ar), seen_at=? WHERE lw_id=?');
  for (const b of list) {
    if (get.get(b.lw_id)) upd.run(b.name_en, b.name_ar, now(), b.lw_id);
    else {
      const taken = new Set(db.prepare('SELECT branch_id FROM lw_branches WHERE branch_id IS NOT NULL').all().map((r) => r.branch_id));
      const s = suggestBranch(db, b.name_en);
      ins.run(b.lw_id, b.name_en, b.name_ar, s && !taken.has(s) ? s : null, now());
    }
  }
}

// ───────────────────────── import ─────────────────────────
const DAY_COLS = ['net_h', 'vat_h', 'gross_h', 'discounts_h', 'tips_h', 'refunds_h', 'refund_count', 'voids_h', 'void_count', 'order_count'];
const CLOSING_COLS = ['lw_branch', 'business_date', 'terminal', 'opened_at', 'closed_at', 'opened_by', 'closed_by', 'opening_cash_h', 'sales_h', 'cash_system_h', 'cash_counted_h',
  'cards_system_h', 'cards_counted_h', 'other_system_h', 'other_counted_h', 'cash_added_h', 'cash_removed_h', 'cash_end_h', 'difference_h', 'reason', 'tenders'];
const CLOSING_MONEY = ['sales_h', 'cash_system_h', 'cash_counted_h', 'cards_system_h', 'cards_counted_h', 'other_system_h', 'other_counted_h', 'cash_added_h', 'cash_removed_h', 'cash_end_h', 'difference_h'];
const DETAIL_COLS = ['payments', 'sources', 'order_types', 'items'];
const same = (a, b, cols) => cols.every((c) => (a[c] ?? null) === (b[c] ?? null));
const sameDay = (a, b) => same(a, b, DAY_COLS) && DETAIL_COLS.every((c) => b[c] == null || b[c] === a[c]);

function evaluate(db, f) {
  const dayOf = db.prepare('SELECT * FROM lw_days WHERE lw_branch=? AND business_date=?');
  const closingOf = db.prepare('SELECT * FROM lw_closings WHERE closing_id=?');
  let added = 0, changed = 0, unchanged = 0;
  const mark = (old, row, cols) => { const o = !old ? 'NEW' : (cols === DAY_COLS ? sameDay(old, row) : same(old, row, cols)) ? 'SAME' : 'CHANGED'; if (o === 'NEW') added++; else if (o === 'SAME') unchanged++; else changed++; return o; };
  const days = f.days.map((d) => ({ ...d, outcome: mark(dayOf.get(d.lw_branch, d.business_date), d, DAY_COLS) }));
  const closings = f.closings.map((c) => ({ ...c, outcome: mark(closingOf.get(c.closing_id), c, CLOSING_COLS) }));
  const dates = [...days.map((d) => d.business_date), ...closings.map((c) => c.business_date)].sort();
  const known = new Map(db.prepare('SELECT l.lw_id, l.branch_id, l.ignored, b.branch_name FROM lw_branches l LEFT JOIN branches b ON b.id=l.branch_id').all().map((r) => [r.lw_id, r]));
  const branches = f.branches.map((b) => {
    const k = known.get(b.lw_id), s = k ? null : suggestBranch(db, b.name_en);
    const ds = days.filter((d) => d.lw_branch === b.lw_id), cs = closings.filter((c) => c.lw_branch === b.lw_id);
    return { ...b, branch_id: k ? k.branch_id : s, branch_name: k ? k.branch_name : s ? db.prepare('SELECT branch_name FROM branches WHERE id=?').get(s).branch_name : null,
      ignored: !!k?.ignored, new: !k, days: ds.length, closings: cs.length, gross_h: ds.reduce((x, d) => x + d.gross_h, 0), net_h: ds.reduce((x, d) => x + d.net_h, 0),
      vat_h: ds.reduce((x, d) => x + d.vat_h, 0), closed_sales_h: cs.reduce((x, c) => x + (c.sales_h || 0), 0), cash_diff_h: cs.reduce((x, c) => x + cashDiff(c), 0) };
  }).filter((b) => b.days || b.closings || b.new);
  return { days, closings, branches, summary: { days: days.length, closings: closings.length, added, changed, unchanged, problems: f.problems, date_from: dates[0] || null, date_to: dates[dates.length - 1] || null } };
}

function save(db, user, f, ev, source, fileName) {
  rememberBranches(db, f.branches);
  const impId = Number(db.prepare(`INSERT INTO lw_imports (source, file_name, date_from, date_to, day_count, closing_count, added_count, changed_count, same_count, imported_by, imported_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?)`).run(source, fileName, ev.summary.date_from, ev.summary.date_to, ev.days.length, ev.closings.length, ev.summary.added, ev.summary.changed, ev.summary.unchanged, user?.id ?? null, now()).lastInsertRowid);
  const cols = [...DAY_COLS, ...DETAIL_COLS];
  const upDay = db.prepare(`INSERT INTO lw_days (lw_branch, business_date, ${cols.join(', ')}, import_id, updated_at) VALUES (?,?,${cols.map(() => '?').join(',')},?,?)
    ON CONFLICT(lw_branch, business_date) DO UPDATE SET ${DAY_COLS.map((c) => `${c}=excluded.${c}`).join(', ')}, ${DETAIL_COLS.map((c) => `${c}=COALESCE(excluded.${c}, lw_days.${c})`).join(', ')},
    import_id=excluded.import_id, updated_at=excluded.updated_at`);
  for (const d of ev.days) if (d.outcome !== 'SAME') upDay.run(d.lw_branch, d.business_date, ...cols.map((c) => d[c] ?? null), impId, now());
  const upClosing = db.prepare(`INSERT INTO lw_closings (closing_id, ${CLOSING_COLS.join(', ')}, import_id, updated_at) VALUES (?,${CLOSING_COLS.map(() => '?').join(',')},?,?)
    ON CONFLICT(closing_id) DO UPDATE SET ${CLOSING_COLS.map((c) => `${c}=excluded.${c}`).join(', ')}, import_id=excluded.import_id, updated_at=excluded.updated_at`);
  // "Fine" was said about the old figures: when the money changes, the closing waits for a review again. What went to HR stays there.
  const before = db.prepare(`SELECT c.* FROM lw_closings c JOIN lw_closing_reviews r ON r.closing_id=c.closing_id WHERE c.closing_id=? AND r.status='OK' AND r.hr_action IS NULL`);
  const unreview = db.prepare('DELETE FROM lw_closing_reviews WHERE closing_id=?');
  for (const c of ev.closings) {
    if (c.outcome === 'SAME') continue;
    const old = before.get(c.closing_id);
    upClosing.run(c.closing_id, ...CLOSING_COLS.map((k) => c[k]), impId, now());
    if (!old || same(old, c, CLOSING_MONEY)) continue;
    unreview.run(c.closing_id);
    audit(db, user, 'LW_CLOSING_REVIEW', 'lw_closing', old.id, `Till closing ${old.terminal || ''} ${old.business_date} (${cashierOf(old)}): the figures changed in LazyWait, so it is to be reviewed again`);
  }
  audit(db, user, 'LW_IMPORTED', 'lw_import', impId, `Till sales brought in from LazyWait${source === 'PUSH' ? ' (automatic)' : ''}: ${ev.days.length} day(s), ${ev.closings.length} closing(s), ${ev.summary.date_from || ''} to ${ev.summary.date_to || ''}`,
    { added: ev.summary.added, changed: ev.summary.changed, same: ev.summary.unchanged });
  return impId;
}

/** Upload: without confirm, a preview of what the file holds and what it would change; with confirm: true, saved. */
function importSales(db, user, body) {
  keepOnly(user);
  return db.tx(() => {
    const f = readFile(body.data);
    const ev = evaluate(db, f);
    const view = { summary: ev.summary, branches: ev.branches };
    if (body.confirm !== true) return { saved: false, ...view };
    if (f.problems.length) throw bad(`The file has ${f.problems.length} problem(s). Fix the file and try again: ${f.problems.slice(0, 3).join('; ')}`);
    const id = save(db, user, f, ev, 'UPLOAD', text(body.file_name, 200) || 'LazyWait file');
    return { saved: true, import_id: id, ...view };
  });
}

/** The automatic daily push (a scheduled job sends the day with the key the CFO or administrator made). */
function push(db, authHeader, body) {
  const m = /^Bearer\s+([A-Za-z0-9_-]{20,200})$/.exec(String(authHeader || ''));
  const want = meta(db, 'lw.push_key');
  const got = m ? crypto.createHash('sha256').update(m[1]).digest('hex') : '';
  if (!want || !m || got.length !== want.length || !crypto.timingSafeEqual(Buffer.from(got), Buffer.from(want))) throw new AppError(401, 'Wrong or missing key');
  return db.tx(() => {
    const f = readFile(body);
    if (f.problems.length) throw bad(`The data has ${f.problems.length} problem(s): ${f.problems.slice(0, 3).join('; ')}`);
    const ev = evaluate(db, f);
    const id = save(db, null, f, ev, 'PUSH', text(body.file_name, 200) || 'Automatic');
    return { saved: true, import_id: id, summary: ev.summary };
  });
}
/** A day read by the server itself over the LazyWait connection (lwdays.js), in the file's format and with the file's checks. */
function saveAutomatic(db, data) {
  return db.tx(() => {
    const f = readFile(data);
    if (f.problems.length) throw bad(`The data has ${f.problems.length} problem(s): ${f.problems.slice(0, 3).join('; ')}`);
    return save(db, null, f, evaluate(db, f), 'PUSH', 'LazyWait connection');
  });
}
function newPushKey(db, user) {
  keepOnly(user);
  const key = crypto.randomBytes(24).toString('base64url');
  setMeta(db, 'lw.push_key', crypto.createHash('sha256').update(key).digest('hex'));
  setMeta(db, 'lw.push_key_at', now());
  audit(db, user, 'LW_PUSH_KEY', 'lw', null, 'New key made for the automatic LazyWait sales push (the old key no longer works)');
  return { key, note: 'Copy this key now: it is not shown again.' };
}

// ───────────────────────── what the screens show ─────────────────────────
const cashDiff = (c) => (c.cash_counted_h == null || c.cash_system_h == null ? 0 : c.cash_counted_h - c.cash_system_h);
const branchRows = (db) => db.prepare(`SELECT l.*, b.branch_name FROM lw_branches l LEFT JOIN branches b ON b.id=l.branch_id ORDER BY l.ignored, COALESCE(b.branch_name, l.name_en)`).all();
function period(q) {
  const to = q.to ? reqDate(q.to, 'to') : addDays(today(), -1);
  const from = q.from ? reqDate(q.from, 'from') : `${to.slice(0, 7)}-01`;
  if (from > to) throw bad('The period ends before it starts');
  return { from, to };
}

/** Sales per branch and day for a period, with the closings' totals beside them. */
function overview(db, user, q = {}) {
  seeOnly(user);
  const { from, to } = period(q);
  const lw = q.branch ? text(q.branch, 64) : null;
  const branches = branchRows(db);
  const days = db.prepare(`SELECT * FROM lw_days WHERE business_date BETWEEN ? AND ? ${lw ? 'AND lw_branch=?' : ''} ORDER BY business_date DESC, lw_branch`).all(...[from, to, ...(lw ? [lw] : [])]);
  const cl = db.prepare(`SELECT lw_branch, business_date, COUNT(*) n, SUM(COALESCE(sales_h,0)) sales_h, SUM(COALESCE(cash_counted_h - cash_system_h, 0)) cash_diff_h,
      SUM(COALESCE(difference_h,0)) diff_h FROM lw_closings WHERE business_date BETWEEN ? AND ? GROUP BY lw_branch, business_date`).all(from, to);
  const clKey = new Map(cl.map((r) => [`${r.lw_branch}|${r.business_date}`, r]));
  const byId = new Map(branches.map((b) => [b.lw_id, b]));
  // tills closed on a day LazyWait gave no sales for: shown with no sales, so a shortage is never left out of the totals
  const haveDay = new Set(days.map((d) => `${d.lw_branch}|${d.business_date}`));
  const noSales = cl.filter((c) => (!lw || c.lw_branch === lw) && !haveDay.has(`${c.lw_branch}|${c.business_date}`))
    .map((c) => ({ lw_branch: c.lw_branch, business_date: c.business_date, ...Object.fromEntries(DAY_COLS.map((k) => [k, 0])), no_sales: true }));
  if (noSales.length) days.push(...noSales), days.sort((a, b) => b.business_date.localeCompare(a.business_date) || (a.lw_branch < b.lw_branch ? -1 : 1));
  const rows = days.filter((d) => !byId.get(d.lw_branch)?.ignored).map((d) => {
    const c = clKey.get(`${d.lw_branch}|${d.business_date}`), b = byId.get(d.lw_branch);
    return { ...d, branch_name: b?.branch_name || null, lw_name: b?.name_en || d.lw_branch, matched: !!b?.branch_id, gap_h: d.gross_h - d.net_h - d.vat_h,
      closings: c?.n || 0, closed_sales_h: c?.sales_h || 0, cash_diff_h: c?.cash_diff_h || 0, diff_h: c?.diff_h || 0 };
  });
  const sum = (k) => rows.reduce((s, r) => s + (r[k] || 0), 0);
  const perBranch = new Map();
  for (const r of rows) {
    const k = r.lw_branch, p = perBranch.get(k) || { lw_branch: k, branch_name: r.branch_name, lw_name: r.lw_name, matched: r.matched, days: 0, net_h: 0, vat_h: 0, gross_h: 0, orders: 0, cash_diff_h: 0 };
    if (!r.no_sales) p.days++;
    p.net_h += r.net_h; p.vat_h += r.vat_h; p.gross_h += r.gross_h; p.orders += r.order_count; p.cash_diff_h += r.cash_diff_h;
    perBranch.set(k, p);
  }
  const warnings = [];
  const unmatched = branches.filter((b) => !b.branch_id && !b.ignored);
  if (unmatched.length) warnings.push({ kind: 'UNMATCHED', text: `${unmatched.length} LazyWait branch(es) are not matched to a branch here`, names: unmatched.map((b) => b.name_en || b.lw_id) });
  const gaps = rows.filter((r) => Math.abs(r.gap_h) >= 100);
  if (gaps.length) warnings.push({ kind: 'GAP', text: `${gaps.length} branch day(s) where gross sales are not net sales plus VAT` });
  const missing = rows.filter((r) => r.no_sales).length;
  if (missing) warnings.push({ kind: 'NO_SALES', text: `${missing} branch day(s) have till closings but no sales from LazyWait` });
  const last = db.prepare('SELECT * FROM lw_imports ORDER BY id DESC LIMIT 1').get() || null;
  return { from, to, branch: lw, settings: settingsView(db), rows, branches: [...perBranch.values()].sort((a, b) => b.gross_h - a.gross_h), all_branches: branches,
    totals: { net_h: sum('net_h'), vat_h: sum('vat_h'), gross_h: sum('gross_h'), gap_h: sum('gap_h'), orders: sum('order_count'), cash_diff_h: sum('cash_diff_h'), closed_sales_h: sum('closed_sales_h') },
    warnings, last_import: last, can: { settings: user.role === CFO, branches: canKeep(user) } };
}

// ───────────────────────── the branch report: how each branch sold and was paid ─────────────────────────
// LazyWait's names differ from branch to branch ("جهاز جيديا", "Gedia POS"…), so each name is put in a group for the report.
// The groups below are the starting point; the CFO or administrator can move any name to another group (or a new one).
// Paid in our own customer app. LazyWait writes these in capitals ("MADA", "APPLE PAY - VISA"); "Mada" is the branch's card machine.
const isOwnAppPay = (name) => /^(APPLE PAY\b.*|STC PAY|MADA|VISA|MASTER ?CARD|AMEX|AMERICAN EXPRESS)$/.test(String(name || '').trim());
const GROUP_KINDS = { pay: 'payments', source: 'sources', type: 'order_types' };
const DEFAULT_GROUPS = {
  pay: [[/^cash$|نقد|كاش/i, 'Cash'], [/جيد|جيديا|gedia|geidea|mada|مدى/i, 'Geidea'], [/locate|لوكيت/i, 'Locate'], [/online/i, 'Online card'],
    [/coupon|voucher|كوبون|قسيم/i, 'Coupons'], [/debit|credit|visa|master|span|card/i, 'Card terminal']],
  source: [[/^lazywaitpos$/i, 'Till (walk-in)'], [/^lw_cc$/i, 'Call centre'], [/locate|لوكيت/i, 'Locate app'], [/^lwapi$/i, 'Online ordering']],
  type: [[/^pickup$/i, 'Pickup'], [/^delivery$/i, 'Delivery'], [/dine|محلي|صالة/i, 'Dine in']],
};
const savedGroups = (db) => { try { return JSON.parse(meta(db, 'lw.groups') || '{}'); } catch { return {}; } };
function defaultGroup(kind, name, payKind) {
  if (kind === 'pay' && isOwnAppPay(name)) return 'Online card';
  for (const [re, g] of DEFAULT_GROUPS[kind]) if (re.test(name)) return g;
  if (kind === 'pay' && payKind === 'cash') return 'Cash';
  if (kind === 'pay' && payKind === 'card') return 'Card terminal';
  // the branches add an order type per in-house driver (named after the driver): those are delivery orders
  if (kind === 'type') return 'Delivery (own drivers)';
  return name;
}
const grouper = (db) => { const saved = savedGroups(db); return (kind, name, payKind) => saved[kind]?.[name] || defaultGroup(kind, name, payKind); };

/** Every name seen on LazyWait so far, with the group it is put in (for the setup screen). */
function groupsView(db) {
  const g = grouper(db), saved = savedGroups(db), seen = { pay: new Map(), source: new Map(), type: new Map() };
  for (const r of db.prepare('SELECT payments, sources, order_types FROM lw_days WHERE payments IS NOT NULL OR sources IS NOT NULL OR order_types IS NOT NULL').all()) {
    for (const [kind, col] of Object.entries(GROUP_KINDS)) for (const x of JSON.parse(r[col] || '[]')) {
      const s = seen[kind].get(x.name) || { name: x.name, pay_kind: x.kind || null, amount_h: 0, orders: 0 };
      s.amount_h += x.amount_h ?? x.gross_h ?? 0; s.orders += x.orders || 0; seen[kind].set(x.name, s);
    }
  }
  const out = {};
  for (const kind of Object.keys(GROUP_KINDS)) out[kind] = [...seen[kind].values()].sort((a, b) => b.amount_h - a.amount_h)
    .map((s) => ({ ...s, group: g(kind, s.name, s.pay_kind), default_group: defaultGroup(kind, s.name, s.pay_kind), changed: !!saved[kind]?.[s.name] }));
  return out;
}
/** CFO or administrator: move LazyWait names into report groups. body: {pay: {name: group}, source: {…}, type: {…}}; an empty group puts it back. */
function saveGroups(db, user, body) {
  keepOnly(user);
  return db.tx(() => {
    const saved = savedGroups(db), view = groupsView(db);
    for (const kind of Object.keys(GROUP_KINDS)) {
      const usual = new Map(view[kind].map((x) => [x.name, x.default_group]));   // knows the payment's kind, which the name alone does not tell
      const m = body?.[kind];
      if (m == null) continue;
      if (typeof m !== 'object' || Array.isArray(m)) throw bad('Nothing to save');
      saved[kind] = saved[kind] || {};
      for (const [name, group] of Object.entries(m)) {
        const n = text(name, 80), gname = text(group, 40);
        if (!n) continue;
        if (!gname || gname === (usual.get(n) ?? defaultGroup(kind, n))) delete saved[kind][n]; else saved[kind][n] = gname;
      }
    }
    setMeta(db, 'lw.groups', JSON.stringify(saved));
    audit(db, user, 'LW_GROUPS', 'lw', null, 'Names in the LazyWait branch report regrouped');
    return groupsView(db);
  });
}

/** Each branch's sales for a period: orders, net, VAT, gross, and how much was paid in cash, Geidea, Locate…, where the orders came from and
 *  how much was delivery, pickup… (from the days that have that detail). */
function report(db, user, q = {}) {
  seeOnly(user);
  const { from, to } = period(q);
  const g = grouper(db);
  const lw = q.branch ? text(q.branch, 64) : null;
  const all = branchRows(db), byId = new Map(all.map((b) => [b.lw_id, b]));
  const days = db.prepare(`SELECT * FROM lw_days WHERE business_date BETWEEN ? AND ? ${lw ? 'AND lw_branch=?' : ''}`).all(...[from, to, ...(lw ? [lw] : [])])
    .filter((d) => !byId.get(d.lw_branch)?.ignored);
  const blank = () => ({ days: 0, detail_days: 0, orders: 0, net_h: 0, vat_h: 0, gross_h: 0, refunds_h: 0, voids_h: 0, discounts_h: 0, pay: {}, source: {}, type: {} });
  const add = (t, d) => {
    t.days++; t.orders += d.order_count; t.net_h += d.net_h; t.vat_h += d.vat_h; t.gross_h += d.gross_h; t.refunds_h += d.refunds_h; t.voids_h += d.voids_h; t.discounts_h += d.discounts_h;
    if (d.payments != null || d.sources != null || d.order_types != null) t.detail_days++;
    for (const [kind, col] of Object.entries(GROUP_KINDS)) for (const x of JSON.parse(d[col] || '[]')) {
      const k = g(kind, x.name, x.kind), c = t[kind][k] || (t[kind][k] = { amount_h: 0, orders: 0, net_h: 0 });
      c.amount_h += x.amount_h ?? x.gross_h ?? 0; c.orders += x.orders || 0; c.net_h += x.net_h || 0;
    }
  };
  const per = new Map(), total = blank();
  for (const d of days) {
    if (!per.has(d.lw_branch)) { const b = byId.get(d.lw_branch); per.set(d.lw_branch, { lw_branch: d.lw_branch, branch_name: b?.branch_name || null, lw_name: b?.name_en || d.lw_branch, matched: !!b?.branch_id, ...blank() }); }
    add(per.get(d.lw_branch), d); add(total, d);
  }
  const cols = (kind) => Object.entries(total[kind]).sort((a, b) => b[1].amount_h - a[1].amount_h).map(([k]) => k);
  // day by day (all branches, or the one chosen), so a trend can be read
  const byDay = new Map();
  for (const d of days) { if (!byDay.has(d.business_date)) byDay.set(d.business_date, { date: d.business_date, ...blank() }); add(byDay.get(d.business_date), d); }
  return { from, to, branch: lw, all_branches: all, columns: { pay: cols('pay'), source: cols('source'), type: cols('type') },
    branches: [...per.values()].sort((a, b) => b.gross_h - a.gross_h), totals: total, days: [...byDay.values()].sort((a, b) => (a.date < b.date ? 1 : -1)) };
}

// ───────────────────────── paid in our own app, on a till closing ─────────────────────────
// An order paid in our app counts in the till's expected total, but the cashier has no line to enter it on, so the closing looks
// short by that much. The day's payments say how much it was per branch; it is laid on the day's closings, first where the cashier's
// own lines leave something unexplained, never more than the closing's other payments.
/** closing_id → [{name, amount_h}] for closings (rows of lw_closings; every closing of a branch and day is needed for the split). */
function appPaid(db, from, to, lw = null) {
  const out = new Map(), args = [from, to, ...(lw ? [lw] : [])], only = lw ? 'AND lw_branch=?' : '';
  const pays = new Map();
  for (const d of db.prepare(`SELECT lw_branch, business_date, payments FROM lw_days WHERE payments IS NOT NULL AND business_date BETWEEN ? AND ? ${only}`).all(...args)) {
    const own = JSON.parse(d.payments).filter((p) => isOwnAppPay(p.name) && p.amount_h > 0);
    if (own.length) pays.set(`${d.lw_branch}|${d.business_date}`, own);
  }
  if (!pays.size) return out;
  const shifts = new Map();
  for (const c of db.prepare(`SELECT closing_id, lw_branch, business_date, other_system_h, tenders FROM lw_closings WHERE sales_h IS NOT NULL AND business_date BETWEEN ? AND ? ${only} ORDER BY opened_at, id`).all(...args)) {
    const k = `${c.lw_branch}|${c.business_date}`;
    if (!pays.has(k)) continue;
    if (!shifts.has(k)) shifts.set(k, []);
    shifts.get(k).push({ id: c.closing_id, other: Math.max(0, c.other_system_h || 0), tenders: JSON.parse(c.tenders || '[]').filter((t) => t.kind === 'OTHER'), got: 0 });
  }
  for (const [k, list] of shifts) {
    const entered = new Set(list.flatMap((c) => c.tenders.map((t) => t.name)));   // a name the cashiers do enter needs no help
    const own = pays.get(k).filter((p) => !entered.has(p.name)).map((p) => ({ name: p.name, left: p.amount_h }));
    let left = own.reduce((s, p) => s + p.left, 0);
    const take = (c, room) => { const v = Math.min(left, Math.max(0, room)); c.got += v; left -= v; };
    for (const c of list) take(c, c.other - c.tenders.reduce((s, t) => s + t.amount_h, 0));
    for (const c of list) take(c, c.other - c.got);
    for (const c of list) {
      const parts = [];
      for (const p of own) { const v = Math.min(p.left, c.got); if (v > 0) { parts.push({ name: p.name, amount_h: v }); p.left -= v; c.got -= v; } }
      if (parts.length) out.set(c.id, parts);
    }
  }
  return out;
}

// The cashier of a closing: whoever closed the shift (counted the cash), else whoever opened it.
const cashierOf = (c) => c.closed_by || c.opened_by || '';
const BIG_SHORT_H = 1000;   // a shortage of SAR 10 or more is worth a look
function closingRows(db, from, to, lw) {
  const app = appPaid(db, from, to, lw);
  return db.prepare(`SELECT c.*, l.name_en AS lw_name, b.branch_name, r.status AS review, r.note AS review_note, r.reviewed_at, u.name AS reviewed_by_name, r.hr_action, r.hr_at
    FROM lw_closings c JOIN lw_branches l ON l.lw_id=c.lw_branch LEFT JOIN branches b ON b.id=l.branch_id
    LEFT JOIN lw_closing_reviews r ON r.closing_id=c.closing_id LEFT JOIN users u ON u.id=r.reviewed_by
    WHERE l.ignored=0 AND c.business_date BETWEEN ? AND ? ${lw ? 'AND c.lw_branch=?' : ''} ORDER BY c.business_date DESC, c.closed_at DESC`).all(...[from, to, ...(lw ? [lw] : [])])
    .map((c) => ({ ...c, tenders: JSON.parse(c.tenders || '[]'), cash_diff_h: cashDiff(c), cashier: cashierOf(c), app_h: (app.get(c.closing_id) || []).reduce((s, p) => s + p.amount_h, 0) }));
}
const branchChoices = (db) => branchRows(db).filter((b) => !b.ignored).map((b) => ({ lw_id: b.lw_id, branch_name: b.branch_name, name_en: b.name_en }));

/** Till closings for a period. Filters: short=1 (cash short only), review=todo|OK|HR, cashier=name. */
// ───────────────────────── menu items: what sells ─────────────────────────
/** The menu items sold in a period (all branches or one): units, net sales, share, average price, how many branches sell it, the change
 *  against the period just before, and each branch's best seller. From LazyWait's daily top list per branch. */
function items(db, user, q = {}) {
  seeOnly(user);
  const { from, to } = period(q);
  const lw = q.branch ? text(q.branch, 64) : null;
  const all = branchRows(db), byId = new Map(all.map((b) => [b.lw_id, b]));
  const days = Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 864e5) + 1;
  const pFrom = addDays(from, -days), pTo = addDays(from, -1);
  const rows = db.prepare(`SELECT lw_branch, business_date, net_h, items FROM lw_days WHERE business_date BETWEEN ? AND ? ${lw ? 'AND lw_branch=?' : ''}`).all(...[pFrom, to, ...(lw ? [lw] : [])])
    .filter((d) => !byId.get(d.lw_branch)?.ignored);
  const now_ = new Map(), before = new Map(), perBranch = new Map();
  let netAll = 0, netCovered = 0, daysWith = 0, daysAll = 0;
  for (const d of rows) {
    const cur = d.business_date >= from;
    if (cur) { daysAll++; netAll += d.net_h; }
    if (d.items == null) continue;
    if (cur) { daysWith++; }
    for (const x of JSON.parse(d.items)) {
      const m = cur ? now_ : before;
      const it = m.get(x.name) || { name: x.name, units: 0, net_h: 0, refunded: 0, branches: new Set(), days: new Set() };
      it.units += x.units; it.net_h += x.net_h; it.refunded += x.refunded || 0; it.branches.add(d.lw_branch); it.days.add(d.business_date);
      m.set(x.name, it);
      if (cur) {
        netCovered += x.net_h;
        const pb = perBranch.get(d.lw_branch) || new Map();
        const bi = pb.get(x.name) || { name: x.name, units: 0, net_h: 0 };
        bi.units += x.units; bi.net_h += x.net_h; pb.set(x.name, bi); perBranch.set(d.lw_branch, pb);
      }
    }
  }
  const list = [...now_.values()].map((it) => {
    const p = before.get(it.name);
    return { name: it.name, units: it.units, net_h: it.net_h, refunded: it.refunded, branches: it.branches.size, days: it.days.size,
      avg_h: it.units ? Math.round(it.net_h / it.units) : 0, share: netCovered ? it.net_h / netCovered : 0,
      prev_net_h: p ? p.net_h : null, change: p && p.net_h ? (it.net_h - p.net_h) / p.net_h : null };
  }).sort((a, b) => b.net_h - a.net_h);
  let run = 0;
  for (const it of list) { run += it.net_h; it.cum_share = netCovered ? run / netCovered : 0; }
  const branches = [...perBranch.entries()].map(([k, m]) => {
    const its = [...m.values()].sort((a, b) => b.net_h - a.net_h), tot = its.reduce((s, x) => s + x.net_h, 0), b = byId.get(k);
    return { lw_branch: k, branch_name: b?.branch_name || null, lw_name: b?.name_en || k, top: its.slice(0, 3).map((x) => ({ ...x, share: tot ? x.net_h / tot : 0 })), net_h: tot, units: its.reduce((s, x) => s + x.units, 0) };
  }).sort((a, b) => b.net_h - a.net_h);
  const hadBefore = before.size > 0;
  return { from, to, prev: { from: pFrom, to: pTo, has: hadBefore }, branch: lw, all_branches: all, items: list, branches,
    totals: { units: list.reduce((s, x) => s + x.units, 0), net_h: netCovered, sales_net_h: netAll, days_with: daysWith, days: daysAll, count: list.length,
      top_share: list.slice(0, Math.min(5, list.length)).reduce((s, x) => s + x.share, 0), items_for_80: list.findIndex((x) => x.cum_share >= 0.8) + 1 } };
}

function listClosings(db, user, q = {}) {
  closingsOnly(user);
  const { from, to } = period(q);
  const lw = q.branch ? text(q.branch, 64) : null;
  let list = closingRows(db, from, to, lw);
  if (q.short === '1') list = list.filter((c) => c.cash_diff_h < 0);
  if (q.review === 'todo') list = list.filter((c) => !c.review && c.sales_h != null);
  else if (q.review === 'OK' || q.review === 'HR') list = list.filter((c) => c.review === q.review);
  if (q.cashier) { const n = text(q.cashier, 120); list = list.filter((c) => c.cashier === n); }
  return { from, to, branch: lw, all_branches: branchChoices(db), rows: list, can: { review: true },
    totals: { sales_h: list.reduce((s, c) => s + (c.sales_h || 0), 0), cash_diff_h: list.reduce((s, c) => s + c.cash_diff_h, 0),
      short_h: list.reduce((s, c) => s + Math.min(0, c.cash_diff_h), 0), over_h: list.reduce((s, c) => s + Math.max(0, c.cash_diff_h), 0),
      todo: list.filter((c) => !c.review && c.sales_h != null).length, hr: list.filter((c) => c.review === 'HR').length } };
}

/** Each cashier's record over a period: how many closings, how often and how much short or over, and how many went to HR. */
function cashiers(db, user, q = {}) {
  closingsOnly(user);
  const { from, to } = period(q);
  const lw = q.branch ? text(q.branch, 64) : null;
  const per = new Map();
  for (const c of closingRows(db, from, to, lw)) {
    if (c.sales_h == null) continue;
    const k = c.cashier || '?';
    const p = per.get(k) || { cashier: k, branches: new Set(), closings: 0, sales_h: 0, short_n: 0, short_h: 0, over_n: 0, over_h: 0, big_short_n: 0, worst_h: 0, no_reason_n: 0, hr_n: 0, ok_n: 0, last: null };
    p.branches.add(c.branch_name || c.lw_name); p.closings++; p.sales_h += c.sales_h;
    if (c.cash_diff_h < 0) { p.short_n++; p.short_h += c.cash_diff_h; p.worst_h = Math.min(p.worst_h, c.cash_diff_h); if (-c.cash_diff_h >= BIG_SHORT_H) p.big_short_n++; if (!c.reason) p.no_reason_n++; }
    if (c.cash_diff_h > 0) { p.over_n++; p.over_h += c.cash_diff_h; if (!c.reason) p.no_reason_n++; }
    if (c.review === 'HR') p.hr_n++; if (c.review === 'OK') p.ok_n++;
    if (!p.last || c.business_date > p.last) p.last = c.business_date;
    per.set(k, p);
  }
  // a cashier is "watch" when cash is short on a third or more of the closings, or short by SAR 10+ more than once
  const rows = [...per.values()].map((p) => ({ ...p, branches: [...p.branches].filter(Boolean), short_share: p.closings ? p.short_n / p.closings : 0,
    watch: p.closings >= 2 && (p.short_n / p.closings >= 1 / 3 || p.big_short_n >= 2) })).sort((a, b) => a.short_h - b.short_h || b.short_n - a.short_n);
  return { from, to, branch: lw, all_branches: branchChoices(db), rows, big_short_h: BIG_SHORT_H };
}

/** An accountant (or the CFO or administrator) marks a closing as fine, or sends it to HR with a note saying why. Can be changed until HR acts on it. */
function reviewClosing(db, user, body) {
  closingsOnly(user);
  const cid = text(body?.closing_id, 64);
  const status = body?.status === 'OK' ? 'OK' : body?.status === 'HR' ? 'HR' : body?.status === '' || body?.status === null ? null : undefined;
  if (status === undefined) throw bad('Choose OK or Send to HR');
  const note = text(body.note, 1000);
  if (status === 'HR' && !note) throw bad('Say why this closing goes to HR');
  return db.tx(() => {
    const c = cid && db.prepare('SELECT * FROM lw_closings WHERE closing_id=?').get(cid);
    if (!c) throw bad('Unknown till closing');
    const old = db.prepare('SELECT * FROM lw_closing_reviews WHERE closing_id=?').get(cid);
    if (old?.hr_action) throw conflict('HR has already acted on this closing');
    if (status === null) db.prepare('DELETE FROM lw_closing_reviews WHERE closing_id=?').run(cid);
    else db.prepare(`INSERT INTO lw_closing_reviews (closing_id, status, note, reviewed_by, reviewed_at) VALUES (?,?,?,?,?)
      ON CONFLICT(closing_id) DO UPDATE SET status=excluded.status, note=excluded.note, reviewed_by=excluded.reviewed_by, reviewed_at=excluded.reviewed_at`).run(cid, status, note || null, user.id, now());
    audit(db, user, 'LW_CLOSING_REVIEW', 'lw_closing', c.id, `Till closing ${c.terminal || ''} ${c.business_date} (${cashierOf(c)}): ${status === 'HR' ? `sent to HR — ${note}` : status === 'OK' ? 'reviewed, fine' : 'review taken back'}`);
    return db.prepare('SELECT * FROM lw_closing_reviews WHERE closing_id=?').get(cid) || { closing_id: cid, status: null };
  });
}

function listImports(db, user) {
  seeOnly(user);
  return db.prepare('SELECT i.*, u.name AS by_name FROM lw_imports i LEFT JOIN users u ON u.id=i.imported_by ORDER BY i.id DESC LIMIT 100').all();
}

// ───────────────────────── settings ─────────────────────────
const tenderKey = (kind, name) => `${kind}:${name}`;
function tendersSeen(db) {
  const seen = new Map();
  for (const r of db.prepare('SELECT tenders FROM lw_closings').all()) for (const t of JSON.parse(r.tenders || '[]')) {
    const k = tenderKey(t.kind, t.name), s = seen.get(k) || { kind: t.kind, name: t.name, amount_h: 0 };
    s.amount_h += t.amount_h; seen.set(k, s);
  }
  // paid in our app: never on a closing's own lines, but the CFO chooses its account like the others
  for (const r of db.prepare('SELECT payments FROM lw_days WHERE payments IS NOT NULL').all()) for (const p of JSON.parse(r.payments)) {
    if (!isOwnAppPay(p.name)) continue;
    const k = tenderKey('OTHER', p.name), s = seen.get(k) || { kind: 'OTHER', name: p.name, amount_h: 0 };
    s.amount_h += p.amount_h; seen.set(k, s);
  }
  return seen;
}
function settingsView(db) {
  const map = new Map(db.prepare("SELECT ref, value FROM gl_maps WHERE kind='LW_TENDER'").all().map((r) => [r.ref, r.value]));
  const seen = tendersSeen(db);
  for (const ref of map.keys()) if (!seen.has(ref)) { const [kind, ...n] = ref.split(':'); seen.set(ref, { kind, name: n.join(':'), amount_h: 0 }); }
  const acc = (key) => db.prepare('SELECT id, code, name_en, name_ar FROM gl_accounts WHERE sys_key=?').get(key) || null;
  return { book: linked(db), book_from: bookFrom(db), first_day: db.prepare('SELECT MIN(business_date) d FROM lw_days').get().d, push_key_at: meta(db, 'lw.push_key_at'),
    tenders: [...seen.entries()].map(([ref, t]) => ({ ref, ...t, account_id: map.get(ref) ?? null })).sort((a, b) => b.amount_h - a.amount_h),
    defaults: { CARD: acc('LW_CARDS'), OTHER: acc('LW_OTHER') } };
}
function getSettings(db, user) {
  seeOnly(user);
  // every bank account kept here can be chosen (its account in the books is made when first needed)
  db.tx(() => { for (const b of db.prepare('SELECT id FROM bank_accounts WHERE active=1').all()) GL.accountFor(db, `BANK:${b.id}`); });
  const accounts = db.prepare("SELECT id, code, name_en, name_ar, type, grp, sys_key FROM gl_accounts WHERE active=1 AND type='ASSET' ORDER BY code").all();
  return { ...settingsView(db), groups: groupsView(db), branches: branchRows(db), our_branches: db.prepare('SELECT id, branch_name FROM branches WHERE active=1 ORDER BY branch_name').all(), accounts, can: { settings: user.role === CFO } };
}
/** Which of our branches each LazyWait branch is (or that it is not one of ours). CFO or administrator. */
function saveBranches(db, user, body) {
  keepOnly(user);
  if (!Array.isArray(body.rows)) throw bad('Nothing to save');
  return db.tx(() => {
    const used = new Map();
    for (const r of body.rows) {
      const lw = text(r.lw_id, 64);
      const row = lw && db.prepare('SELECT * FROM lw_branches WHERE lw_id=?').get(lw);
      if (!row) throw bad(`LazyWait branch ${lw || ''} is not known here`);
      const ignored = r.ignored === true;
      const bid = ignored || r.branch_id === '' || r.branch_id == null ? null : S.id(r.branch_id, 'branch');
      if (bid && !db.prepare('SELECT 1 FROM branches WHERE id=?').get(bid)) throw bad('Unknown branch');
      if (bid && used.has(bid)) throw bad(`${row.name_en || lw} and ${used.get(bid)} are matched to the same branch`);
      if (bid) used.set(bid, row.name_en || lw);
      if (row.branch_id !== bid || !!row.ignored !== ignored) {
        db.prepare('UPDATE lw_branches SET branch_id=?, ignored=? WHERE lw_id=?').run(bid, ignored ? 1 : 0, lw);
        audit(db, user, 'LW_BRANCH', 'lw_branch', null, `LazyWait branch ${row.name_en || lw}: ${ignored ? 'not one of ours' : bid ? `matched to branch #${bid}` : 'not matched'}`);
      }
    }
    const clash = db.prepare('SELECT branch_id FROM lw_branches WHERE branch_id IS NOT NULL GROUP BY branch_id HAVING COUNT(*)>1').get();
    if (clash) throw bad('Two LazyWait branches are matched to the same branch');
    return { rows: branchRows(db) };
  });
}
/** CFO: the account each payment type goes to, and whether (and from which day) till sales are booked. */
function saveSettings(db, user, body) {
  cfoOnly(user);
  return db.tx(() => {
    if (Array.isArray(body.tenders)) {
      for (const t of body.tenders) {
        const ref = text(t.ref, 200);
        if (!ref || !/^(CARD|OTHER):./.test(ref)) throw bad('Unknown payment type');
        const acc = t.account_id === '' || t.account_id == null ? null : S.id(t.account_id, 'account');
        if (acc && !db.prepare("SELECT 1 FROM gl_accounts WHERE id=? AND active=1 AND type='ASSET'").get(acc)) throw bad('Choose an asset account (a bank, or money to receive)');
        if (acc) db.prepare("INSERT INTO gl_maps (kind, ref, value) VALUES ('LW_TENDER', ?, ?) ON CONFLICT(kind, ref) DO UPDATE SET value=excluded.value").run(ref, acc);
        else db.prepare("DELETE FROM gl_maps WHERE kind='LW_TENDER' AND ref=?").run(ref);
      }
    }
    if (body.book !== undefined) {
      const on = body.book === true;
      const from = on ? reqDate(body.book_from, 'first day to book') : bookFrom(db);
      if (on && S.isLocked(db, from)) throw conflict('That month is closed. Choose a first day in an open month.');
      if (on !== linked(db) || from !== bookFrom(db)) {
        setMeta(db, 'lw.book', on ? '1' : '0');
        if (from) setMeta(db, 'lw.book_from', from);
        audit(db, user, 'LW_BOOKING', 'lw', null, on ? `Till sales from LazyWait are booked from ${from}` : 'Till sales from LazyWait are no longer booked');
      }
    }
    audit(db, user, 'LW_SETTINGS', 'lw', null, 'LazyWait payment types saved');
    return getSettings(db, user);
  });
}

// ───────────────────────── the books ─────────────────────────
// Splits a total over the payment types the cashier entered, in proportion (what LazyWait counted on the orders is the total;
// the cashier's split by type is not always the same total). Whatever cannot be placed goes to the default account.
function splitOver(total, parts) {
  const pos = parts.filter((p) => p.amount_h > 0), sum = pos.reduce((s, p) => s + p.amount_h, 0);
  if (!total) return [];
  if (!sum) return [{ name: null, v: total }];
  let left = total;
  return pos.map((p, i) => { const v = i === pos.length - 1 ? left : Math.round((total * p.amount_h) / sum); left -= v; return { name: p.name, v }; });
}
function glEntries(ctx) {
  const { db } = ctx;
  if (!linked(db)) return;
  const from = bookFrom(db) || '0000-00-00';
  const ours = new Map(db.prepare('SELECT l.lw_id, l.branch_id, b.branch_name FROM lw_branches l JOIN branches b ON b.id=l.branch_id WHERE l.ignored=0').all().map((r) => [r.lw_id, r]));
  const tmap = new Map(db.prepare("SELECT g.ref, g.value FROM gl_maps g JOIN gl_accounts a ON a.id=g.value WHERE g.kind='LW_TENDER' AND a.active=1").all().map((r) => [r.ref, r.value]));
  const tenderAcc = (kind, name) => (name && tmap.get(tenderKey(kind, name))) || ctx.acc(kind === 'CARD' ? 'LW_CARDS' : 'LW_OTHER');
  for (const d of db.prepare('SELECT * FROM lw_days WHERE business_date>=? ORDER BY id').all(from)) {
    const br = ours.get(d.lw_branch);
    if (!br) continue;
    const b = br.branch_id, gap = d.gross_h - d.net_h - d.vat_h;
    ctx.add({ source: `LWD:${d.id}`, date: d.business_date, ref: `LW ${d.business_date}`, memo: `Till sales ${br.branch_name} ${d.business_date} (LazyWait, ${d.order_count} orders)`, lines: [
      { a: ctx.acc('LW_UNCLOSED'), v: d.gross_h, b }, { a: ctx.acc('SALES_FOOD'), v: -d.net_h, b },
      { a: ctx.acc('VAT_OUTPUT'), v: -d.vat_h, b, vb: 'SALES', base: d.net_h }, { a: ctx.acc('LW_SALES_GAP'), v: -gap, b }] });
  }
  const app = appPaid(db, from, '9999-12-31');
  for (const c of db.prepare('SELECT * FROM lw_closings WHERE business_date>=? AND sales_h IS NOT NULL ORDER BY id').all(from)) {
    const br = ours.get(c.lw_branch);
    if (!br) continue;
    const b = br.branch_id, tenders = JSON.parse(c.tenders || '[]');
    const cards = c.cards_system_h || 0, other = c.other_system_h || 0, diff = cashDiff(c);
    const lines = [{ a: ctx.acc(`TILL:${b}`), v: c.sales_h - cards - other + diff, b }, { a: ctx.acc('LW_UNCLOSED'), v: -c.sales_h, b }, { a: ctx.acc('CASH_DIFF'), v: -diff, b }];
    const own = app.get(c.closing_id) || [], own_h = own.reduce((s, p) => s + p.amount_h, 0);   // what was paid in our app is not split over the cashier's lines
    for (const p of own) lines.push({ a: tenderAcc('OTHER', p.name), v: p.amount_h, b });
    for (const [kind, total] of [['CARD', cards], ['OTHER', other - own_h]]) for (const s of splitOver(total, tenders.filter((t) => t.kind === kind))) lines.push({ a: tenderAcc(kind, s.name), v: s.v, b });
    ctx.add({ source: `LWC:${c.id}`, date: c.business_date, ref: `LW ${c.terminal || 'till'}`, memo: `Till closed ${br.branch_name} ${c.business_date}${c.closed_by ? ` by ${c.closed_by}` : ''}${diff ? ` — cash ${diff < 0 ? 'short' : 'over'} ${sar(Math.abs(diff))}` : ''}`, lines });
  }
}

/** For the books check: matched branches with no sales on a day since booking started (up to yesterday). */
function missingDays(db) {
  if (!linked(db)) return [];
  const from = bookFrom(db), to = addDays(today(), -1);
  if (!from || from > to) return [];
  const out = [];
  const have = new Set(db.prepare('SELECT lw_branch || \'|\' || business_date k FROM lw_days WHERE business_date BETWEEN ? AND ?').all(from, to).map((r) => r.k));
  // each branch from its own first day on LazyWait (branches went live on different days)
  const brs = db.prepare(`SELECT l.lw_id, b.branch_name, (SELECT MIN(business_date) FROM lw_days d WHERE d.lw_branch=l.lw_id) first FROM lw_branches l
    JOIN branches b ON b.id=l.branch_id WHERE l.ignored=0`).all().filter((b) => b.first);
  for (let d = from; d <= to && out.length < 200; d = addDays(d, 1)) for (const b of brs) if (d >= b.first && !have.has(`${b.lw_id}|${d}`)) out.push({ date: d, branch_name: b.branch_name });
  return out;
}

module.exports = { importSales, push, saveAutomatic, newPushKey, overview, report, items, saveGroups, cashiers, reviewClosing, listClosings, listImports, getSettings, saveBranches, saveSettings, glEntries, linked, missingDays, canSee, appPaid,
  internal: { readFile, skeleton, suggestBranch, splitOver, closedDay, defaultGroup, isOwnAppPay, FORMAT } };
