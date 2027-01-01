'use strict';
// Financial statements, worked out from the ledger each time they are opened (the ledger is brought up to date first).
//   trial balance · profit and loss (by month, by branch, against an earlier period) · balance sheet on any date ·
//   cash flow · an account's statement · the journal · supplier and customer balances · branch results · budgets ·
//   the books check before closing a month · the finance dashboard · the export for an outside accounting program.
// Profit of earlier financial years is carried into equity by itself: there is no year-end closing entry to make.
const S = require('./services');
const GL = require('./ledger');

const { bad, notFound, id, reqDate, today, addDays, audit, now } = S;
const { readOnly, isMonth, monthEnd, nextMonth, prevMonth, fyStartMonth, partyNames, sar } = GL.internal;
const DEBIT = GL.DEBIT_NORMAL;
const PL_TYPES = new Set(['INCOME', 'COST', 'EXPENSE']);

const accounts = (db) => new Map(db.prepare('SELECT * FROM gl_accounts').all().map((a) => [a.id, a]));
function fyStart(db, d) {
  const sm = fyStartMonth(db), y = Number(d.slice(0, 4)), m = Number(d.slice(5, 7));
  const yy = m >= sm ? y : y - 1;
  return `${yy}-${String(sm).padStart(2, '0')}-01`;
}
function range(q, def = 'month') {
  const t = today();
  let from = q.from ? reqDate(q.from, 'from') : null, to = q.to ? reqDate(q.to, 'to') : null;
  if (!from || !to) {
    if (isMonth(q.month)) { from = `${q.month}-01`; to = monthEnd(q.month); }
    else if (def === 'month') { from = `${t.slice(0, 7)}-01`; to = t; }
  }
  if (to < from) throw bad('The end date is before the start date');
  return { from, to };
}
function sums(db, { from = null, to, branch_id, where = '', params = [] }) {
  const w = ['d<=?'], p = [to];
  if (from) { w.push('d>=?'); p.push(from); }
  if (branch_id !== undefined && branch_id !== null && branch_id !== '') {
    if (branch_id === 'none') w.push('branch_id IS NULL'); else { w.push('branch_id=?'); p.push(id(branch_id, 'branch')); }
  }
  if (where) { w.push(where); p.push(...params); }
  return new Map(db.prepare(`SELECT account_id, SUM(amount_h) s FROM gl_lines WHERE ${w.join(' AND ')} GROUP BY account_id`).all(...p).map((r) => [r.account_id, r.s]));
}
const nat = (a, v) => (DEBIT.has(a.type) ? v : -v); // shown the usual way round: assets/costs as debits, the rest as credits

// ───────────────────────── trial balance ─────────────────────────
function trialBalance(db, user, q = {}) {
  readOnly(user);
  GL.sync(db);
  const { from, to } = range(q);
  const acc = accounts(db), fy = fyStart(db, from);
  const before = sums(db, { to: addDays(from, -1) });
  const plBeforeFy = sums(db, { to: addDays(fy, -1) });
  const moves = db.prepare('SELECT account_id, SUM(CASE WHEN amount_h>0 THEN amount_h ELSE 0 END) dr, SUM(CASE WHEN amount_h<0 THEN -amount_h ELSE 0 END) cr FROM gl_lines WHERE d BETWEEN ? AND ? GROUP BY account_id').all(from, to);
  const mv = new Map(moves.map((r) => [r.account_id, r]));
  const rows = [];
  let earlier = 0;
  for (const a of [...acc.values()].sort((x, y) => (x.code < y.code ? -1 : 1))) {
    let open = before.get(a.id) || 0;
    if (PL_TYPES.has(a.type)) { const b = plBeforeFy.get(a.id) || 0; earlier += b; open -= b; }
    const m = mv.get(a.id) || { dr: 0, cr: 0 };
    if (!open && !m.dr && !m.cr) continue;
    rows.push({ account_id: a.id, code: a.code, name_en: a.name_en, name_ar: a.name_ar, type: a.type, grp: a.grp, opening_h: open, debit_h: m.dr, credit_h: m.cr, closing_h: open + m.dr - m.cr });
  }
  if (earlier) rows.push({ account_id: null, code: '', name_en: 'Profit and loss of earlier financial years', name_ar: 'أرباح وخسائر السنوات المالية السابقة', type: 'EQUITY', grp: 'RETAINED', opening_h: earlier, debit_h: 0, credit_h: 0, closing_h: earlier, virtual: true });
  const tot = (k) => rows.reduce((s, r) => s + r[k], 0);
  const sumDr = (k) => rows.reduce((s, r) => s + Math.max(0, r[k]), 0), sumCr = (k) => rows.reduce((s, r) => s + Math.max(0, -r[k]), 0);
  return { from, to, fy_start: fy, rows, totals: { opening_dr_h: sumDr('opening_h'), opening_cr_h: sumCr('opening_h'), debit_h: tot('debit_h'), credit_h: tot('credit_h'), closing_dr_h: sumDr('closing_h'), closing_cr_h: sumCr('closing_h') },
    balanced: tot('closing_h') === 0 };
}

// ───────────────────────── profit and loss ─────────────────────────
const PL_SECTIONS = [
  { key: 'SALES', label: 'Sales', test: (a) => a.type === 'INCOME' && a.grp === 'SALES', sign: 1 },
  { key: 'COGS', label: 'Cost of sales', test: (a) => a.type === 'COST', sign: -1 },
  { key: 'OPEX', label: 'Operating expenses', test: (a) => a.type === 'EXPENSE' && a.grp === 'OPEX', sign: -1 },
  { key: 'DEPRECIATION', label: 'Depreciation', test: (a) => a.type === 'EXPENSE' && a.grp === 'DEPRECIATION', sign: -1 },
  { key: 'OTHER_INCOME', label: 'Other income', test: (a) => a.type === 'INCOME' && a.grp !== 'SALES', sign: 1 },
  { key: 'FINANCE', label: 'Finance costs', test: (a) => a.type === 'EXPENSE' && a.grp === 'FINANCE', sign: -1 },
  { key: 'ZAKAT', label: 'Zakat', test: (a) => a.type === 'EXPENSE' && a.grp === 'ZAKAT', sign: -1 },
];
function columnsFor(db, q, from, to) {
  if (q.by === 'month') {
    const cols = [];
    for (let m = from.slice(0, 7); m <= to.slice(0, 7) && cols.length < 24; m = nextMonth(m)) cols.push({ key: m, label: m, from: m === from.slice(0, 7) ? from : `${m}-01`, to: m === to.slice(0, 7) ? to : monthEnd(m) });
    return cols;
  }
  if (q.by === 'branch') {
    const cols = db.prepare('SELECT id, branch_name FROM branches ORDER BY branch_name').all().map((b) => ({ key: `b${b.id}`, label: b.branch_name, from, to, branch_id: b.id, data: true }));
    cols.push({ key: 'none', label: 'Head office and not by branch', from, to, branch_id: 'none' });
    return cols;
  }
  const cols = [{ key: 'cur', label: `${from} – ${to}`, from, to, branch_id: q.branch_id }];
  if (q.compare === 'previous' || q.compare === 'last_year') {
    const days = Math.round((Date.parse(to) - Date.parse(from)) / 86400000);
    const shift = (d, y) => `${Number(d.slice(0, 4)) - y}${d.slice(4)}`;
    const f2 = q.compare === 'last_year' ? shift(from, 1) : addDays(from, -days - 1), t2 = q.compare === 'last_year' ? shift(to, 1) : addDays(from, -1);
    cols.push({ key: 'cmp', label: `${f2} – ${t2}`, from: f2, to: t2.endsWith('-02-29') ? t2 : t2, branch_id: q.branch_id, compare: true });
  }
  return cols;
}
function profitLoss(db, user, q = {}) {
  readOnly(user);
  GL.sync(db);
  const { from, to } = range(q);
  const acc = accounts(db);
  const cols = columnsFor(db, q, from, to);
  const data = cols.map((c) => sums(db, { from: c.from, to: c.to, branch_id: c.branch_id }));
  const sections = PL_SECTIONS.map((s) => {
    const rows = [...acc.values()].filter(s.test).sort((x, y) => (x.code < y.code ? -1 : 1))
      .map((a) => ({ account_id: a.id, code: a.code, name_en: a.name_en, name_ar: a.name_ar, values: data.map((m) => -(m.get(a.id) || 0) * s.sign) }))
      .filter((r) => r.values.some((v) => v));
    return { key: s.key, label: s.label, rows, totals: cols.map((_, i) => rows.reduce((t, r) => t + r.values[i], 0)) };
  });
  const sec = Object.fromEntries(sections.map((s) => [s.key, s.totals]));
  const at = (k, i) => sec[k][i];
  const lines = {
    gross_profit: cols.map((_, i) => at('SALES', i) - at('COGS', i)),
    operating_profit: cols.map((_, i) => at('SALES', i) - at('COGS', i) - at('OPEX', i) - at('DEPRECIATION', i)),
    before_zakat: cols.map((_, i) => at('SALES', i) - at('COGS', i) - at('OPEX', i) - at('DEPRECIATION', i) + at('OTHER_INCOME', i) - at('FINANCE', i)),
  };
  lines.net_profit = cols.map((_, i) => lines.before_zakat[i] - at('ZAKAT', i));
  if (q.by === 'branch') { // leave out branches with nothing in the period
    const keep = cols.map((c, i) => !c.data || sections.some((s) => s.rows.some((r) => r.values[i])));
    const pick = (arr) => arr.filter((_, i) => keep[i]);
    for (const s of sections) { s.rows.forEach((r) => { r.values = pick(r.values); }); s.totals = pick(s.totals); }
    for (const k of Object.keys(lines)) lines[k] = pick(lines[k]);
    return { from, to, by: q.by, columns: pick(cols), sections, lines, sales_link: require('./sales').linked(db) };
  }
  return { from, to, by: q.by || null, compare: q.compare || null, branch_id: q.branch_id || null, columns: cols, sections, lines, sales_link: require('./sales').linked(db) };
}

// ───────────────────────── balance sheet ─────────────────────────
const BS = [
  { key: 'CURRENT_ASSETS', label: 'Current assets', side: 'A', grps: ['CASH', 'RECEIVABLE', 'INVENTORY', 'OTHER_CURRENT_ASSET'] },
  { key: 'NON_CURRENT_ASSETS', label: 'Non-current assets', side: 'A', grps: ['FIXED_ASSET', 'ACC_DEPR', 'OTHER_ASSET'] },
  { key: 'CURRENT_LIABILITIES', label: 'Current liabilities', side: 'L', grps: ['PAYABLE', 'TAX', 'OTHER_CURRENT_LIABILITY'] },
  { key: 'NON_CURRENT_LIABILITIES', label: 'Non-current liabilities', side: 'L', grps: ['LONG_TERM_LIABILITY'] },
  { key: 'EQUITY', label: 'Equity', side: 'E', grps: ['CAPITAL', 'RESERVES', 'RETAINED', 'OWNER', 'OPENING'] },
];
function bsAt(db, acc, date) {
  const fy = fyStart(db, date);
  const all = sums(db, { to: date }), fyPl = sums(db, { from: fy, to: date });
  let earlier = 0, year = 0;
  for (const a of acc.values()) if (PL_TYPES.has(a.type)) { earlier += (all.get(a.id) || 0) - (fyPl.get(a.id) || 0); year += fyPl.get(a.id) || 0; }
  return { all, earlier: -earlier, year: -year, fy };
}
function balanceSheet(db, user, q = {}) {
  readOnly(user);
  GL.sync(db);
  const date = q.date ? reqDate(q.date, 'date') : today();
  const dates = [date, ...(q.compare_date ? [reqDate(q.compare_date, 'compare date')] : [])];
  const acc = accounts(db);
  const at = dates.map((d) => bsAt(db, acc, d));
  const sections = BS.map((s) => {
    const rows = [...acc.values()].filter((a) => s.grps.includes(a.grp) && !PL_TYPES.has(a.type)).sort((x, y) => (x.code < y.code ? -1 : 1))
      .map((a) => ({ account_id: a.id, code: a.code, name_en: a.name_en, name_ar: a.name_ar, grp: a.grp, values: at.map((x) => (s.side === 'A' ? 1 : -1) * (x.all.get(a.id) || 0)) }))
      .filter((r) => r.values.some((v) => v));
    if (s.key === 'EQUITY') {
      rows.push({ account_id: null, code: '', name_en: 'Profit of earlier financial years', name_ar: 'أرباح السنوات المالية السابقة', grp: 'RETAINED', values: at.map((x) => x.earlier), virtual: true });
      rows.push({ account_id: null, code: '', name_en: 'Profit for this financial year so far', name_ar: 'ربح السنة المالية الحالية حتى تاريخه', grp: 'RETAINED', values: at.map((x) => x.year), virtual: true });
    }
    return { key: s.key, label: s.label, side: s.side, rows, totals: dates.map((_, i) => rows.reduce((t, r) => t + r.values[i], 0)) };
  });
  const tot = (side) => dates.map((_, i) => sections.filter((s) => s.side === side).reduce((t, s) => t + s.totals[i], 0));
  const assets = tot('A'), liab = tot('L'), equity = tot('E');
  return { dates, fy_start: at[0].fy, sections, totals: { assets_h: assets, liabilities_h: liab, equity_h: equity, difference_h: dates.map((_, i) => assets[i] - liab[i] - equity[i]) } };
}

// ───────────────────────── cash flow ─────────────────────────
const CF = {
  CUSTOMERS: ['OPERATING', 'Received from customers'], SALES: ['OPERATING', 'Cash sales and other income'], SUPPLIERS: ['OPERATING', 'Paid to suppliers and for bills'],
  EXPENSES: ['OPERATING', 'Expenses paid straight from cash'], TAX: ['OPERATING', 'VAT and zakat'], ADVANCES: ['OPERATING', 'Advances and prepaid'], STOCK: ['OPERATING', 'Stock bought for cash'],
  OTHER_OP: ['OPERATING', 'Other operating'], ASSETS: ['INVESTING', 'Equipment bought and sold'], LOANS: ['FINANCING', 'Loans'], OWNERS: ['FINANCING', 'Owners and capital'],
};
function cfKey(a) {
  if (a.sys_key === 'VAT_INPUT' || a.grp === 'TAX' || a.grp === 'ZAKAT') return 'TAX';
  if (a.sys_key === 'ASSET_GAIN' || a.sys_key === 'ASSET_LOSS' || ['FIXED_ASSET', 'ACC_DEPR', 'OTHER_ASSET'].includes(a.grp)) return 'ASSETS';
  if (a.grp === 'RECEIVABLE') return 'CUSTOMERS';
  if (a.type === 'INCOME') return 'SALES';
  if (a.grp === 'PAYABLE') return 'SUPPLIERS';
  if (['COGS', 'OPEX', 'FINANCE', 'DEPRECIATION'].includes(a.grp)) return 'EXPENSES';
  if (a.grp === 'OTHER_CURRENT_ASSET') return 'ADVANCES';
  if (a.grp === 'INVENTORY') return 'STOCK';
  if (a.grp === 'LONG_TERM_LIABILITY') return 'LOANS';
  if (a.type === 'EQUITY') return 'OWNERS';
  return 'OTHER_OP';
}
function cashFlow(db, user, q = {}) {
  readOnly(user);
  GL.sync(db);
  const { from, to } = range(q);
  const acc = accounts(db);
  const cashIds = new Set([...acc.values()].filter((a) => a.grp === 'CASH').map((a) => a.id));
  const ids = [...cashIds];
  const inCash = ids.length ? `account_id IN (${ids.join(',')})` : '0';
  const cashAt = (d) => (ids.length ? db.prepare(`SELECT COALESCE(SUM(amount_h),0) s FROM gl_lines WHERE ${inCash} AND d<=?`).get(d).s : 0);
  const flows = Object.fromEntries(Object.keys(CF).map((k) => [k, 0]));
  let openingMoves = 0;
  const entries = db.prepare(`SELECT DISTINCT e.id, e.kind FROM gl_entries e JOIN gl_lines l ON l.entry_id=e.id WHERE l.d BETWEEN ? AND ? AND l.${inCash}`).all(from, to);
  const lines = db.prepare('SELECT account_id, amount_h FROM gl_lines WHERE entry_id=?');
  for (const e of entries) {
    const ls = lines.all(e.id), cash = ls.filter((l) => cashIds.has(l.account_id)), other = ls.filter((l) => !cashIds.has(l.account_id));
    const delta = cash.reduce((s, l) => s + l.amount_h, 0);
    if (e.kind === 'OPENING') { openingMoves += delta; continue; }
    for (const l of other) flows[cfKey(acc.get(l.account_id))] -= l.amount_h;
  }
  const opening = cashAt(addDays(from, -1)), closing = cashAt(to);
  const groups = ['OPERATING', 'INVESTING', 'FINANCING'].map((g) => {
    const rows = Object.entries(CF).filter(([, [gg]]) => gg === g).map(([k, [, label]]) => ({ key: k, label, amount_h: flows[k] })).filter((r) => r.amount_h);
    return { key: g, rows, total_h: rows.reduce((s, r) => s + r.amount_h, 0) };
  });
  const net = groups.reduce((s, g) => s + g.total_h, 0);
  const byAccount = ids.map((i) => ({ account_id: i, code: acc.get(i).code, name_en: acc.get(i).name_en, name_ar: acc.get(i).name_ar, sys_key: acc.get(i).sys_key,
    opening_h: db.prepare('SELECT COALESCE(SUM(amount_h),0) s FROM gl_lines WHERE account_id=? AND d<?').get(i, from).s,
    closing_h: db.prepare('SELECT COALESCE(SUM(amount_h),0) s FROM gl_lines WHERE account_id=? AND d<=?').get(i, to).s })).filter((r) => r.opening_h || r.closing_h);
  return { from, to, opening_h: opening, opening_entries_h: openingMoves, groups, net_h: net, closing_h: closing, check_h: opening + openingMoves + net - closing, accounts: byAccount };
}

// ───────────────────────── an account's statement, the journal ─────────────────────────
function accountLedger(db, user, q = {}) {
  readOnly(user);
  GL.sync(db);
  const a = db.prepare('SELECT * FROM gl_accounts WHERE id=?').get(id(q.account_id, 'account'));
  if (!a) throw notFound('Account not found');
  const { from, to } = range(q);
  const w = ['l.account_id=?'], p = [a.id];
  if (q.branch_id) { w.push(q.branch_id === 'none' ? 'l.branch_id IS NULL' : 'l.branch_id=?'); if (q.branch_id !== 'none') p.push(id(q.branch_id, 'branch')); }
  if (q.party) { w.push('l.party=?'); p.push(String(q.party)); }
  const startFrom = PL_TYPES.has(a.type) ? fyStart(db, from) : null;
  const opening = db.prepare(`SELECT COALESCE(SUM(l.amount_h),0) s FROM gl_lines l WHERE ${w.join(' AND ')} AND l.d<? ${startFrom ? 'AND l.d>=?' : ''}`).get(...p, from, ...(startFrom ? [startFrom] : [])).s;
  const names = partyNames(db);
  let bal = opening;
  const rows = db.prepare(`SELECT l.id, l.d, l.amount_h, l.branch_id, l.party, l.cost_center_id, l.memo AS line_memo, e.id AS entry_id, e.ref, e.memo, e.source, e.kind, b.branch_name, cc.code AS cc_code
      FROM gl_lines l JOIN gl_entries e ON e.id=l.entry_id LEFT JOIN branches b ON b.id=l.branch_id LEFT JOIN cost_centers cc ON cc.id=l.cost_center_id
      WHERE ${w.join(' AND ')} AND l.d BETWEEN ? AND ? ORDER BY l.d, e.id, l.id LIMIT 5001`).all(...p, from, to)
    .map((r) => { bal += r.amount_h; return { ...r, party_name: r.party ? names(r.party) : null, balance_h: bal }; });
  const more = rows.length > 5000;
  return { account: a, from, to, opening_h: opening, closing_h: bal, rows: rows.slice(0, 5000), more, debit_normal: DEBIT.has(a.type), totals: { debit_h: rows.reduce((s, r) => s + Math.max(0, r.amount_h), 0), credit_h: rows.reduce((s, r) => s + Math.max(0, -r.amount_h), 0) } };
}
function journal(db, user, q = {}) {
  readOnly(user);
  GL.sync(db);
  const { from, to } = range(q);
  const w = ['e.entry_date BETWEEN ? AND ?'], p = [from, to];
  if (q.kind) { w.push('e.kind=?'); p.push(String(q.kind)); }
  if (q.source) { w.push('e.source LIKE ?'); p.push(`${String(q.source).replace(/[%_]/g, '')}:%`); }
  if (q.q) { w.push('(e.memo LIKE ? OR e.ref LIKE ?)'); const s = `%${String(q.q).slice(0, 60).replace(/[%_]/g, '')}%`; p.push(s, s); }
  const offset = Math.max(0, Number(q.offset) || 0);
  const rows = db.prepare(`SELECT e.id, e.entry_date, e.kind, e.source, e.seq, e.ref, e.memo, e.journal_id, (SELECT SUM(CASE WHEN amount_h>0 THEN amount_h ELSE 0 END) FROM gl_lines WHERE entry_id=e.id) AS total_h,
      (SELECT COUNT(*) FROM gl_lines WHERE entry_id=e.id) AS line_count FROM gl_entries e WHERE ${w.join(' AND ')} ORDER BY e.entry_date DESC, e.id DESC LIMIT 301 OFFSET ?`).all(...p, offset);
  return { from, to, rows: rows.slice(0, 300), more: rows.length > 300, offset };
}
function getEntry(db, user, entryId) {
  readOnly(user);
  GL.sync(db);
  const e = db.prepare('SELECT * FROM gl_entries WHERE id=?').get(id(entryId, 'entry'));
  if (!e) throw notFound('Entry not found — it may have been rebuilt; open it again from the list');
  const names = partyNames(db);
  e.lines = db.prepare(`SELECT l.*, a.code, a.name_en, a.name_ar, b.branch_name, w.name AS warehouse_name, cc.code AS cc_code, cc.name AS cc_name FROM gl_lines l JOIN gl_accounts a ON a.id=l.account_id
    LEFT JOIN branches b ON b.id=l.branch_id LEFT JOIN warehouses w ON w.id=l.warehouse_id LEFT JOIN cost_centers cc ON cc.id=l.cost_center_id WHERE l.entry_id=? ORDER BY l.amount_h DESC, l.id`).all(e.id)
    .map((l) => ({ ...l, party_name: l.party ? names(l.party) : null }));
  e.journal_number = e.journal_id ? db.prepare('SELECT number FROM gl_journals WHERE id=?').get(e.journal_id)?.number : null;
  e.locked = S.isLocked(db, e.entry_date);
  return e;
}

// ───────────────────────── suppliers and customers in the books ─────────────────────────
function partyBalances(db, user, q = {}) {
  readOnly(user);
  GL.sync(db);
  const date = q.date ? reqDate(q.date, 'date') : today();
  const names = partyNames(db);
  const rows = db.prepare(`SELECT l.party, a.sys_key, a.code, SUM(l.amount_h) s FROM gl_lines l JOIN gl_accounts a ON a.id=l.account_id WHERE l.party IS NOT NULL AND l.d<=? GROUP BY l.party, a.id`).all(date);
  const m = new Map();
  for (const r of rows) {
    if (!m.has(r.party)) m.set(r.party, { party: r.party, kind: r.party[0], name: names(r.party), owed_by_us_h: 0, owed_to_us_h: 0, net_h: 0 });
    const x = m.get(r.party);
    x.net_h += r.s;
    if (r.s < 0) x.owed_by_us_h -= r.s; else x.owed_to_us_h += r.s;
  }
  const list = [...m.values()].filter((x) => x.net_h).sort((a, b) => Math.abs(b.net_h) - Math.abs(a.net_h));
  return { date, suppliers: list.filter((x) => x.kind !== 'C'), customers: list.filter((x) => x.kind === 'C') };
}
function partyLedger(db, user, q = {}) {
  readOnly(user);
  GL.sync(db);
  const party = String(q.party || '');
  if (!/^(S|C|R):\d+$/.test(party)) throw bad('Choose a supplier or customer');
  const { from, to } = range({ from: q.from || '2000-01-01', to: q.to || today() });
  const opening = db.prepare('SELECT COALESCE(SUM(amount_h),0) s FROM gl_lines WHERE party=? AND d<?').get(party, from).s;
  let bal = opening;
  const rows = db.prepare(`SELECT l.d, l.amount_h, e.id AS entry_id, e.ref, e.memo, e.source, a.code, a.name_en, a.name_ar FROM gl_lines l JOIN gl_entries e ON e.id=l.entry_id JOIN gl_accounts a ON a.id=l.account_id
    WHERE l.party=? AND l.d BETWEEN ? AND ? ORDER BY l.d, e.id, l.id LIMIT 5000`).all(party, from, to).map((r) => { bal += r.amount_h; return { ...r, balance_h: bal }; });
  return { party, name: partyNames(db)(party), from, to, opening_h: opening, closing_h: bal, rows };
}

// ───────────────────────── results by branch ─────────────────────────
const BRANCH_COLS = [
  ['sales_h', (a) => a.type === 'INCOME' && a.grp === 'SALES', -1], ['food_h', (a) => a.sys_key === 'COGS_FOOD', 1], ['stock_change_h', (a) => a.sys_key === 'BRANCH_STOCK_CHANGE', 1],
  ['waste_h', (a) => a.sys_key === 'WASTE', 1], ['short_h', (a) => a.sys_key === 'TRANSIT_LOSS', 1], ['maintenance_h', (a) => a.sys_key === 'MAINTENANCE', 1],
  ['depreciation_h', (a) => a.grp === 'DEPRECIATION', 1], ['other_h', (a) => (a.type === 'EXPENSE' || a.type === 'COST') && !['COGS_FOOD', 'BRANCH_STOCK_CHANGE', 'WASTE', 'TRANSIT_LOSS', 'MAINTENANCE'].includes(a.sys_key) && a.grp !== 'DEPRECIATION', 1],
];
function branchResults(db, user, q = {}) {
  readOnly(user);
  GL.sync(db);
  const { from, to } = range(q);
  const acc = accounts(db);
  const rows = db.prepare('SELECT branch_id, account_id, SUM(amount_h) s FROM gl_lines WHERE d BETWEEN ? AND ? GROUP BY branch_id, account_id').all(from, to);
  const br = new Map(db.prepare('SELECT id, branch_code, branch_name FROM branches').all().map((b) => [b.id, b]));
  const m = new Map();
  for (const r of rows) {
    const a = acc.get(r.account_id);
    if (!PL_TYPES.has(a.type)) continue;
    const k = r.branch_id ?? 0;
    if (!m.has(k)) m.set(k, { branch_id: r.branch_id, branch_name: r.branch_id ? br.get(r.branch_id)?.branch_name : null, ...Object.fromEntries(BRANCH_COLS.map(([c]) => [c, 0])) });
    const x = m.get(k);
    for (const [c, test, sign] of BRANCH_COLS) if (test(a)) { x[c] += sign * r.s; break; }
  }
  const list = [...m.values()].map((x) => {
    const cost = x.food_h + x.stock_change_h + x.waste_h + x.short_h + x.maintenance_h + x.depreciation_h + x.other_h;
    return { ...x, food_cost_h: x.food_h + x.stock_change_h + x.waste_h + x.short_h, total_cost_h: cost, result_h: x.sales_h - cost, food_cost_pct: x.sales_h ? Math.round(((x.food_h + x.stock_change_h + x.waste_h + x.short_h) * 1000) / x.sales_h) / 10 : null };
  }).sort((a, b) => (a.branch_id == null) - (b.branch_id == null) || b.total_cost_h - a.total_cost_h);
  return { from, to, rows: list, sales_link: require('./sales').linked(db) };
}

// ───────────────────────── budgets ─────────────────────────
function budgets(db, user, q = {}) {
  readOnly(user);
  GL.sync(db);
  const year = Number(q.year) || Number(today().slice(0, 4));
  if (year < 2000 || year > 2100) throw bad('Invalid year');
  const branch = q.branch_id ? id(q.branch_id, 'branch') : null;
  const months = Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, '0')}`);
  const acc = [...accounts(db).values()].filter((a) => PL_TYPES.has(a.type) && a.active).sort((x, y) => (x.code < y.code ? -1 : 1));
  const set = db.prepare(`SELECT month, account_id, amount_h FROM gl_budgets WHERE month BETWEEN ? AND ? AND ${branch ? 'branch_id=?' : 'branch_id IS NULL'}`).all(months[0], months[11], ...(branch ? [branch] : []));
  const bm = new Map(set.map((r) => [`${r.account_id}|${r.month}`, r.amount_h]));
  const actual = db.prepare(`SELECT account_id, substr(d,1,7) m, SUM(amount_h) s FROM gl_lines WHERE d BETWEEN ? AND ? ${branch ? 'AND branch_id=?' : ''} GROUP BY account_id, m`).all(`${year}-01-01`, `${year}-12-31`, ...(branch ? [branch] : []));
  const am = new Map(actual.map((r) => [`${r.account_id}|${r.m}`, r.s]));
  const rows = acc.map((a) => {
    const sign = a.type === 'INCOME' ? -1 : 1;
    const budget = months.map((m) => bm.get(`${a.id}|${m}`) ?? null), act = months.map((m) => sign * (am.get(`${a.id}|${m}`) || 0));
    return { account_id: a.id, code: a.code, name_en: a.name_en, name_ar: a.name_ar, type: a.type, budget, actual: act, budget_total_h: budget.reduce((s, v) => s + (v || 0), 0), actual_total_h: act.reduce((s, v) => s + v, 0) };
  });
  return { year, branch_id: branch, months, rows: rows.filter((r) => r.budget.some((v) => v != null) || r.actual.some((v) => v) || q.all), can_edit: user.role === 'CFO' };
}
function setBudgets(db, user, body) {
  if (user.role !== 'CFO') throw new S.AppError(403, 'Only the CFO sets budgets');
  const year = Number(body.year);
  if (!Number.isInteger(year) || year < 2000 || year > 2100) throw bad('Invalid year');
  const branch = body.branch_id ? id(body.branch_id, 'branch') : null;
  if (branch && !db.prepare('SELECT 1 FROM branches WHERE id=?').get(branch)) throw bad('Branch not found');
  const rows = S.arr(body.rows, 'rows');
  return db.tx(() => {
    const del = db.prepare(`DELETE FROM gl_budgets WHERE month=? AND account_id=? AND ${branch ? 'branch_id=?' : 'branch_id IS NULL'}`);
    const ins = db.prepare('INSERT INTO gl_budgets (month, account_id, branch_id, amount_h, set_by, set_at) VALUES (?,?,?,?,?,?)');
    let n = 0;
    for (const r of rows) {
      const a = db.prepare('SELECT id, type FROM gl_accounts WHERE id=?').get(id(r.account_id, 'account'));
      if (!a || !PL_TYPES.has(a.type)) throw bad('Budgets are set on income and expense accounts');
      const vals = S.arr(r.months, 'months');
      if (vals.length !== 12) throw bad('Give twelve months');
      vals.forEach((v, i) => {
        const m = `${year}-${String(i + 1).padStart(2, '0')}`;
        del.run(m, a.id, ...(branch ? [branch] : []));
        const h = S.money(v, 'budget');
        if (h != null) { ins.run(m, a.id, branch, h, user.id, now()); n++; }
      });
    }
    audit(db, user, 'BUDGET_SET', 'gl_budget', null, `Budgets for ${year}${branch ? ` (branch #${branch})` : ''} saved: ${n} month(s) with an amount`);
    return budgets(db, user, { year, branch_id: branch, all: 1 });
  });
}

// ───────────────────────── the books check (before closing a month) ─────────────────────────
function health(db, user, q = {}) {
  readOnly(user);
  const s = GL.sync(db);
  const t = today();
  const month = isMonth(q.month) ? q.month : prevMonth(t.slice(0, 7));
  const f = `${month}-01`, e = monthEnd(month);
  const acc = (k) => db.prepare('SELECT id FROM gl_accounts WHERE sys_key=?').get(k)?.id;
  const bal = (k, d = e) => (acc(k) ? db.prepare('SELECT COALESCE(SUM(amount_h),0) s FROM gl_lines WHERE account_id=? AND d<=?').get(acc(k), d).s : 0);
  const checks = [];
  const add = (key, ok, text, extra = {}) => checks.push({ key, ok, text, ...extra });
  const bad = s.notes.entries_set_aside || [];
  add('set_aside', !bad.length, bad.length ? `${bad.length} automatic entr${bad.length === 1 ? 'y' : 'ies'} could not be booked and ${bad.length === 1 ? 'is' : 'are'} set aside: ${bad.slice(0, 5).map((b) => b.source).join(', ')}` : 'Every automatic entry is booked', { count: bad.length, detail: bad, link: '#/books-check' });
  const pj = db.prepare("SELECT COUNT(*) n FROM gl_journals WHERE status='PENDING'").get().n;
  add('journals', !pj, pj ? `${pj} journal(s) waiting for the CFO` : 'No journals waiting for the CFO', { count: pj, link: '#/journals' });
  const pc = db.prepare("SELECT COUNT(*) n FROM pc_moves WHERE status='PENDING'").get().n;
  add('petty', !pc, pc ? `${pc} petty cash record(s) waiting for accounts` : 'No petty cash waiting', { count: pc, link: '#/petty' });
  const gf = db.prepare("SELECT COUNT(*) n, COALESCE(SUM(amount_h),0) s FROM gr_fees WHERE status='RECORDED' AND fee_date<=?").get(e);
  add('gov_fees', !gf.n, gf.n ? `${gf.n} government fee(s) waiting to be posted to the books` : 'No government fees waiting to be posted', { count: gf.n, amount_h: gf.s, link: '#/gr/fees' });
  const bl = db.prepare(`SELECT COUNT(*) n, COALESCE(SUM(l.amount_h - ${GL.TIED_SQL}),0) s FROM bank_lines l WHERE l.void_at IS NULL AND l.txn_date<=?
    AND NOT EXISTS (SELECT 1 FROM gl_bank_posts g WHERE g.line_id=l.id) AND l.amount_h > ${GL.TIED_SQL}`).get(e);
  add('bank', !bl.n, bl.n ? `${bl.n} bank line(s) not yet in the books` : 'Every bank line is in the books', { count: bl.n, amount_h: bl.s, link: '#/bank-book' });
  const clr = bal('CLEARING');
  add('clearing', !clr, clr ? 'Payments recorded without a known bank account' : 'Every payment is tied to a bank or cash account', { amount_h: -clr, link: '#/gl-mappings' });
  const unpriced = db.prepare(`SELECT COUNT(DISTINCT r.id) n FROM supplier_receipts r JOIN supplier_receipt_items i ON i.receipt_id=r.id WHERE r.cancelled_at IS NULL AND i.unit_cost_h IS NULL AND r.received_date BETWEEN ? AND ?`).get(f, e).n;
  add('unpriced', !unpriced, unpriced ? `${unpriced} delivery(ies) in ${month} without prices (booked at cost price until priced)` : `Every delivery in ${month} has prices`, { count: unpriced, link: '#/invoices' });
  const nocost = s.notes.items_without_cost + s.notes.items_on_purchase_price;
  add('costs', !nocost, nocost ? `${nocost} item(s) moved without a cost price` : 'Every item that moved has a cost price', { count: nocost, link: '#/costs' });
  const unchecked = db.prepare('SELECT COUNT(*) n FROM supplier_receipts WHERE cancelled_at IS NULL AND received_date BETWEEN ? AND ? AND (invoice_no IS NULL OR matched_at IS NULL)').get(f, e).n;
  add('invoices', !unchecked, unchecked ? `${unchecked} supplier invoice(s) in ${month} not checked yet` : `Supplier invoices in ${month} are checked`, { count: unchecked, link: '#/invoices' });
  const branchesWithOrders = db.prepare("SELECT DISTINCT branch_id FROM orders WHERE order_date BETWEEN ? AND ? AND status IN ('ACCEPTED','ASSIGNED','DISPATCHED','RECEIVED')").all(f, e).map((r) => r.branch_id);
  const counted = new Set(db.prepare('SELECT DISTINCT branch_id FROM branch_counts WHERE count_date BETWEEN ? AND ?').all(f, e).map((r) => r.branch_id));
  const missing = branchesWithOrders.filter((b) => !counted.has(b));
  add('branch_counts', !missing.length, missing.length ? `${missing.length} branch(es) with no stock count in ${month}: their shelf stock keeps the earlier figure` : `Every branch that received stock counted it in ${month}`, { count: missing.length, link: '#/branch-stock' });
  const est = db.prepare(`SELECT COUNT(*) n FROM payment_occurrences o JOIN recurring_payments rp ON rp.id=o.recurring_payment_id WHERE o.cancelled=0 AND rp.payment_type='VARIABLE' AND o.actual_amount_h IS NULL AND COALESCE(o.invoice_date, o.due_date) BETWEEN ? AND ?`).get(f, e).n;
  add('estimates', !est, est ? `${est} recurring bill(s) in ${month} booked at the estimate: enter the real bill` : `Recurring bills in ${month} have their real amounts`, { count: est, link: '#/due-payments' });
  const ccNoBranch = db.prepare(`SELECT COUNT(DISTINCT l.cost_center_id) n FROM gl_lines l WHERE l.cost_center_id IS NOT NULL AND l.branch_id IS NULL AND l.d BETWEEN ? AND ?`).get(f, e).n;
  add('cc_branch', !ccNoBranch, ccNoBranch ? `${ccNoBranch} cost center(s) not tied to a branch (their costs show under head office)` : 'Cost centers are tied to branches', { count: ccNoBranch, link: '#/gl-mappings' });
  // the stock accounts against the Stock Value report, both as of today (the report goes by when things were entered, the books by their dates)
  const sv = require('./finance').stockValue(db, { role: 'ACCOUNTANT' }, { date: t });
  const inv = db.prepare(`SELECT COALESCE(SUM(l.amount_h),0) s FROM gl_lines l JOIN gl_accounts a ON a.id=l.account_id WHERE a.sys_key LIKE 'INV:%' AND l.d<=?`).get(t).s;
  // accepted orders for a later day: out of the Stock Value report since they were accepted, in the books on the order's day
  const book = GL.internal.costBook(db);
  const ahead = db.prepare(`SELECT oi.item_id, SUM(oi.accepted_quantity) q FROM orders o JOIN order_items oi ON oi.order_id=o.id
    WHERE o.status IN ('ACCEPTED','ASSIGNED','DISPATCHED','RECEIVED') AND o.order_date>? AND oi.accepted_quantity>0 GROUP BY oi.item_id`).all(t).reduce((a, r) => a + r.q * book.at(r.item_id, t), 0);
  const diff = inv - sv.total_value_h - ahead;
  add('stock_value', Math.abs(diff) < 100, Math.abs(diff) < 100 ? 'Stock in the books agrees with the Stock Value report' : 'Stock in the books differs from the Stock Value report (stock dated back, or items without a cost price)', { amount_h: diff, link: '#/stock-value' });
  const ob = bal('OPENING', t);
  add('opening', !ob, ob ? 'Opening balances are waiting to be moved to capital and retained earnings' : 'Opening balances are cleared', { amount_h: -ob, link: '#/journals', info: true });
  const vk = require('./vat').periodKind(db), vp = require('./vat').periodOf(addDays(require('./vat').periodOf(t, vk).from, -1), vk);
  const filed = db.prepare("SELECT 1 FROM vat_returns WHERE status IN ('FILED','PAID') AND period_from<=? AND period_to>=?").get(vp.to, vp.from);
  const anyVat = db.prepare('SELECT 1 FROM gl_lines WHERE vat_box IS NOT NULL AND d BETWEEN ? AND ? LIMIT 1').get(vp.from, vp.to);
  add('vat', !!filed || !anyVat, filed ? `VAT return for ${vp.from} to ${vp.to} is recorded` : !anyVat ? `No VAT in ${vp.from} to ${vp.to}` : `VAT return for ${vp.from} to ${vp.to} is not recorded yet (due ${require('./vat').dueDate(vp.to)})`, { link: '#/vat' });
  const SL = require('./sales');
  if (SL.linked(db)) {
    const gone = SL.missingDays(db).filter((x) => x.date >= f && x.date <= e);
    add('till_sales', !gone.length, gone.length ? `${gone.length} branch day(s) in ${month} with no till sales from LazyWait yet (the CFO brings them in)` : `Till sales from LazyWait are in for every branch day of ${month}`, { count: gone.length, link: SL.canSee(user) ? '#/lazywait' : null });
  }
  const locked = S.isLocked(db, f);
  return { month, locked, checks, open: checks.filter((c) => !c.ok && !c.info).length, sync: s };
}

// ───────────────────────── finance dashboard ─────────────────────────
function dashboard(db, user) {
  readOnly(user);
  const s = GL.sync(db);
  const t = today(), m = t.slice(0, 7);
  const acc = accounts(db);
  const all = sums(db, { to: t });
  const grp = (g, pred = () => true) => [...acc.values()].filter((a) => a.grp === g && pred(a)).reduce((x, a) => x + (all.get(a.id) || 0), 0);
  const key = (k) => { const a = [...acc.values()].find((x) => x.sys_key === k); return a ? all.get(a.id) || 0 : 0; };
  const months = [];
  for (let k = 11, mm = m; k >= 0; k--) months.unshift(mm), mm = prevMonth(mm);
  const trend = db.prepare(`SELECT substr(l.d,1,7) m, a.type, a.grp, SUM(l.amount_h) s FROM gl_lines l JOIN gl_accounts a ON a.id=l.account_id WHERE l.d BETWEEN ? AND ? AND a.type IN ('INCOME','COST','EXPENSE') GROUP BY m, a.type, a.grp`).all(`${months[0]}-01`, t);
  const tm = months.map((mm) => { const r = trend.filter((x) => x.m === mm); const g = (f) => r.filter(f).reduce((x, y) => x + y.s, 0);
    const sales = 0 - g((x) => x.type === 'INCOME' && x.grp === 'SALES'), other = 0 - g((x) => x.type === 'INCOME' && x.grp !== 'SALES'), cost = g((x) => x.type === 'COST'), exp = g((x) => x.type === 'EXPENSE');
    return { month: mm, sales_h: sales, other_income_h: other, cost_h: cost, expenses_h: exp, profit_h: sales + other - cost - exp }; });
  const top = db.prepare(`SELECT a.id, a.code, a.name_en, a.name_ar, SUM(l.amount_h) s FROM gl_lines l JOIN gl_accounts a ON a.id=l.account_id WHERE l.d BETWEEN ? AND ? AND a.type IN ('COST','EXPENSE') GROUP BY a.id ORDER BY s DESC LIMIT 8`).all(`${m}-01`, t);
  const cash = [...acc.values()].filter((a) => a.grp === 'CASH').map((a) => ({ account_id: a.id, code: a.code, name_en: a.name_en, name_ar: a.name_ar, sys_key: a.sys_key, balance_h: all.get(a.id) || 0 })).filter((x) => x.balance_h);
  let h = null;
  try { h = health(db, user, { month: prevMonth(m) }); } catch { h = null; }
  return {
    today: t, month: m,
    kpi: {
      cash_h: grp('CASH', (a) => a.sys_key !== 'CLEARING'), clearing_h: key('CLEARING'), receivables_h: grp('RECEIVABLE'), payables_h: -grp('PAYABLE'),
      vat_h: -(key('VAT_OUTPUT') + key('VAT_INPUT') + key('VAT_DUE')), stock_h: grp('INVENTORY'), fixed_assets_h: grp('FIXED_ASSET') + grp('ACC_DEPR'),
      equity_h: -[...acc.values()].filter((a) => a.type === 'EQUITY').reduce((x, a) => x + (all.get(a.id) || 0), 0) - [...acc.values()].filter((a) => PL_TYPES.has(a.type)).reduce((x, a) => x + (all.get(a.id) || 0), 0),
    },
    this_month: tm[tm.length - 1], last_month: tm[tm.length - 2], trend: tm, top_costs: top, cash,
    pending: { journals: db.prepare("SELECT COUNT(*) n FROM gl_journals WHERE status='PENDING'").get().n, petty: db.prepare("SELECT COUNT(*) n FROM pc_moves WHERE status='PENDING'").get().n },
    health: h ? { month: h.month, open: h.open, locked: h.locked } : null, sync: s, sales_link: require('./sales').linked(db),
  };
}

// ───────────────────────── export for an outside accounting program ─────────────────────────
function exportLines(db, user, q = {}) {
  readOnly(user);
  GL.sync(db);
  const { from, to } = range(q);
  const names = partyNames(db);
  const rows = db.prepare(`SELECT e.id AS entry_id, e.entry_date, e.kind, e.ref, e.memo, a.code, a.name_en, a.name_ar, l.amount_h, b.branch_code, b.branch_name, cc.code AS cc_code, l.party, l.vat_box, l.base_h
    FROM gl_lines l JOIN gl_entries e ON e.id=l.entry_id JOIN gl_accounts a ON a.id=l.account_id LEFT JOIN branches b ON b.id=l.branch_id LEFT JOIN cost_centers cc ON cc.id=l.cost_center_id
    WHERE l.d BETWEEN ? AND ? ORDER BY e.entry_date, e.id, l.id`).all(from, to).map((r) => ({ ...r, party_name: r.party ? names(r.party) : null }));
  audit(db, user, 'GL_EXPORTED', 'gl', null, `Books exported ${from} to ${to} (${rows.length} lines)`);
  return { from, to, rows, accounts: db.prepare('SELECT code, name_en, name_ar, type, grp, active FROM gl_accounts ORDER BY code').all() };
}

// ───────────────────────── daily reminders (run by the server once a day) ─────────────────────────
// Reference codes and counts only — no amounts or names of people in the messages.
function reminders(db) {
  const { meta, setMeta } = GL.internal;
  const t = today();
  if (meta(db, 'gl.remind_day') === t) return { sent: 0 };
  setMeta(db, 'gl.remind_day', t);
  const N = require('./notify'), VAT = require('./vat');
  const acc = N.roleUsers(db, 'ACCOUNTANT'), cfo = N.roleUsers(db, 'CFO');
  let sent = 0;
  const send = (to, title, link) => { if (to.length) { N.notify(db, to, { kind: 'REQUEST', title, body: 'Open it in the books.', link }, null); sent++; } };
  // VAT: the return for the last ended period, from 10 days before it is due
  const kind = VAT.periodKind(db), last = VAT.periodOf(addDays(VAT.periodOf(t, kind).from, -1), kind), due = VAT.dueDate(last.to);
  const filed = db.prepare("SELECT 1 FROM vat_returns WHERE status='FILED' AND period_from<=? AND period_to>=?").get(last.to, last.from);
  const anyVat = db.prepare('SELECT 1 FROM gl_lines WHERE vat_box IS NOT NULL AND d BETWEEN ? AND ? LIMIT 1').get(last.from, last.to);
  if (!filed && anyVat && addDays(due, -10) <= t) send([...cfo, ...acc], due < t ? `VAT return ${last.from} to ${last.to} is late (was due ${due})` : `VAT return ${last.from} to ${last.to} is due on ${due}`, '#/vat');
  // customer invoices past their due date (each reminded on the day after it falls due, then every 7 days)
  const open = require('./receivables').invoiceOpen(db);
  const late = db.prepare("SELECT * FROM cust_invoices WHERE kind='INVOICE' AND status='ISSUED' AND due_date IS NOT NULL AND due_date<?").all(t)
    .filter((i) => open(i).open_h > 0 && Math.round((Date.parse(t) - Date.parse(i.due_date)) / 86400000) % 7 === 1);
  if (late.length) send(acc, `${late.length} customer invoice(s) overdue: ${late.slice(0, 6).map((i) => i.number).join(', ')}${late.length > 6 ? ' …' : ''}`, '#/receivables');
  // petty cash boxes below their reminder level
  const low = require('./pettycash').listBoxes(db, { role: 'ACCOUNTANT' }).filter((b) => b.low);
  if (low.length) send(acc, `${low.length} petty cash box(es) below their reminder level: ${low.map((b) => b.name).join(', ')}`, '#/petty');
  // month-end: from the 3rd, while last month is still open
  const pm = prevMonth(t.slice(0, 7));
  if (Number(t.slice(8)) >= 3 && Number(t.slice(8)) <= 10 && !S.isLocked(db, `${pm}-01`) && db.prepare('SELECT 1 FROM gl_lines WHERE d BETWEEN ? AND ? LIMIT 1').get(`${pm}-01`, monthEnd(pm))) {
    let open2 = 0;
    try { open2 = health(db, { role: 'ACCOUNTANT' }, { month: pm }).open; } catch { open2 = 0; }
    send(acc, `Month ${pm} is not closed yet${open2 ? ` (${open2} check(s) open)` : ' — the books check is clear'}`, '#/books-check');
  }
  // journals waiting for the CFO for more than two days
  const twoDays = new Date(Date.now() - 2 * 86400e3).toISOString();
  const old = db.prepare("SELECT number FROM gl_journals WHERE status='PENDING' AND created_at<?").all(twoDays);
  if (old.length) send(cfo, `${old.length} journal(s) waiting for you: ${old.slice(0, 6).map((j) => j.number).join(', ')}`, '#/journals');
  // the queues that stall between people (audit 28 Dec 2026, MO-7): reference numbers only, once a day
  const few = (rows) => `${rows.slice(0, 6).map((r) => r.number).join(', ')}${rows.length > 6 ? ' …' : ''}`;
  const waiting = db.prepare("SELECT number FROM payment_requests WHERE status='SUBMITTED' AND created_at<? ORDER BY id").all(twoDays);
  if (waiting.length) send(cfo, `${waiting.length} payment request(s) waiting for your approval for more than two days: ${few(waiting)}`, '#/requests');
  const unpaid = db.prepare("SELECT number FROM payment_requests WHERE status='APPROVED' AND due_date<? AND (needs_owner=0 OR owner_approved_at IS NOT NULL) ORDER BY due_date").all(t);
  if (unpaid.length) send(cfo, `${unpaid.length} approved payment request(s) past their due date and not paid: ${few(unpaid)}`, '#/requests');
  const owner = db.prepare("SELECT number FROM payment_requests WHERE status='APPROVED' AND needs_owner=1 AND owner_approved_at IS NULL ORDER BY id").all();
  if (owner.length) send(N.roleUsers(db, 'ADMIN'), `${owner.length} payment request(s) waiting for your second approval: ${few(owner)}`, '#/requests');
  const reopen = db.prepare("SELECT month FROM period_reopen_requests WHERE status='PENDING' ORDER BY month").all();
  if (reopen.length) send(cfo, `${reopen.length} request(s) to reopen a month waiting for you: ${reopen.map((r) => r.month).join(', ')}`, '#/periods');
  const changes = db.prepare("SELECT COUNT(*) n FROM change_requests WHERE status='PENDING'").get().n;
  if (changes) send(cfo, `${changes} change request(s) on recurring payments waiting for you`, '#/change-requests');
  return { sent };
}

// The lists the books screens choose from.
function options(db, user) {
  const categories = db.prepare('SELECT id, parent_id, name_en, name_ar FROM expense_categories WHERE active=1 ORDER BY COALESCE(parent_id, id), parent_id IS NOT NULL, sort_order').all();
  readOnly(user);
  GL.sync(db);
  return {
    categories,
    branches: db.prepare('SELECT id, branch_code, branch_name FROM branches ORDER BY branch_name').all(),
    accounts: db.prepare('SELECT id, code, name_en, name_ar, type, grp, active, sys_key FROM gl_accounts ORDER BY code').all(),
    cost_centers: db.prepare('SELECT id, code, name FROM cost_centers WHERE active=1 ORDER BY code').all(),
    suppliers: db.prepare('SELECT id, supplier_name AS name FROM suppliers ORDER BY supplier_name').all(),
    customers: db.prepare('SELECT id, name FROM customers ORDER BY name').all(),
    zatca: require('./einvoice').mode(db), // invoices to companies: 'off', 'test' or 'real' (einvoice.js)
    types: GL.TYPES, groups: GL.GROUPS, fy_start_month: fyStartMonth(db), today: today(),
  };
}

module.exports = { options, reminders, trialBalance, profitLoss, balanceSheet, cashFlow, accountLedger, journal, getEntry, partyBalances, partyLedger, branchResults, budgets, setBudgets, health, dashboard, exportLines, fyStart };
