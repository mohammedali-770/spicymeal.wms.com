'use strict';
// Locate invoices: Locate is the delivery app the branches sell through. It sends one invoice per branch and month with its commission on
// sales, its commission on orders paid in the app, the delivery offers and other charges. This screen keeps those invoices, shows what
// each charge costs as a share of sales, and points out where Locate charged more than the agreed deal, more than the month before,
// more than at the other branches, or for more orders than our own tills recorded.
//
// - Every percentage is of the same base: the orders' value before VAT. The rates Locate prints are shown next to it.
// - "Overcharged" counts only what the invoice itself or the agreed deal proves. Everything else is a question to ask Locate.
// - The invoice PDF is read by the server (locatepdf.js); what was read is not edited by hand. A PDF that cannot be read is typed in.
// - Nothing here is booked to the books, and nothing is deleted.
//
// Who: accounts, the CFO and the administrator add and read invoices. The CFO and the administrator keep the deal and cancel an invoice.
// The comparison with till sales is shown to the CFO and the administrator only, like all till sales.
const crypto = require('node:crypto');
const S = require('./services');
const PDF = require('./locatepdf');
const { putFile, readFile } = require('./filestore');

const { AppError, bad, notFound, conflict, id, money, reqDate, audit, now } = S;
const READERS = ['ACCOUNTANT', 'CFO', 'ADMIN'], KEEPERS = ['CFO', 'ADMIN'];
const MAX_FILE = 3_000_000;
const VAT_BP = 1500;
const can = (user, roles) => { if (!roles.includes(user.role)) throw new AppError(403, roles === KEEPERS ? 'Only the CFO or the administrator can do this' : 'Accounts access only'); };
const str = (v, max) => (v === undefined || v === null ? null : String(v).trim().replace(/\s+/g, ' ').slice(0, max) || null);
const month = (v, field = 'month') => { if (!/^20\d{2}-(0[1-9]|1[0-2])$/.test(String(v || ''))) throw bad(`Invalid ${field}`); return String(v); };
const need = (v, field) => { const h = money(v, field); if (h === null) throw bad(`Enter the ${field}`); return h; };
const bp = (v, field, required = true) => {
  const s = String(v ?? '').trim().replace('%', '');
  if (!s) { if (required) throw bad(`Enter the ${field}`); return null; }
  if (!/^\d{1,3}(\.\d{1,2})?$/.test(s) || Number(s) > 100) throw bad(`Invalid ${field}: use a percentage such as 6 or 2.5`);
  return Math.round(Number(s) * 100);
};
const share = (h, base) => (base > 0 ? Math.round((h * 10000) / base) : null);
const exVat = (h) => Math.round((h * 10000) / (10000 + VAT_BP));
const pct = (h, rate) => Math.round((h * rate) / 10000);

// ───────────────────────── the deal ─────────────────────────
const deals = (db) => db.prepare(`SELECT d.*, u.name AS created_by_name FROM loc_deals d JOIN users u ON u.id=d.created_by WHERE d.active=1 ORDER BY d.from_month DESC, d.id DESC`).all();
const dealFor = (list, period) => list.find((d) => d.from_month <= period) || null;
function saveDeal(db, user, body) {
  can(user, KEEPERS);
  const from = month(body.from_month, 'first month');
  const row = [from, bp(body.sales, 'sales commission'), bp(body.paid, 'commission on paid orders'), bp(body.delivery_max, 'limit for delivery offers', false), str(body.note, 500)];
  return db.tx(() => {
    db.prepare('UPDATE loc_deals SET active=0, withdrawn_by=?, withdrawn_at=? WHERE active=1 AND from_month=?').run(user.id, now(), from); // the same month again replaces it
    const did = Number(db.prepare('INSERT INTO loc_deals (from_month, sales_bp, paid_bp, delivery_max_bp, note, created_by, created_at) VALUES (?,?,?,?,?,?,?)').run(...row, user.id, now()).lastInsertRowid);
    audit(db, user, 'LOCATE_DEAL', 'loc_deal', did, `Locate deal from ${from}: ${row[1] / 100}% of sales, ${row[2] / 100}% of paid orders${row[3] === null ? '' : `, delivery offers up to ${row[3] / 100}%`}`);
    return { id: did };
  });
}
function withdrawDeal(db, user, dealId) {
  can(user, KEEPERS);
  return db.tx(() => {
    const d = db.prepare('SELECT * FROM loc_deals WHERE id=? AND active=1').get(id(dealId, 'deal'));
    if (!d) throw notFound('Deal not found');
    db.prepare('UPDATE loc_deals SET active=0, withdrawn_by=?, withdrawn_at=? WHERE id=?').run(user.id, now(), d.id);
    audit(db, user, 'LOCATE_DEAL_WITHDRAWN', 'loc_deal', d.id, `Locate deal from ${d.from_month} withdrawn`);
    return { ok: true };
  });
}

// ───────────────────────── reading what is stored ─────────────────────────
const SELECT = `SELECT i.*, b.branch_name, u.name AS created_by_name FROM loc_invoices i JOIN branches b ON b.id=i.branch_id JOIN users u ON u.id=i.created_by`;
function load(db, where = '', ...args) {
  const list = db.prepare(`${SELECT} ${where} ORDER BY i.period DESC, b.branch_name, i.id`).all(...args);
  if (!list.length) return [];
  const lines = new Map();
  for (const l of db.prepare(`SELECT * FROM loc_lines WHERE invoice_id IN (${S.IN(list)}) ORDER BY invoice_id, seq`).all(...list.map((i) => i.id))) {
    if (!lines.has(l.invoice_id)) lines.set(l.invoice_id, []);
    lines.get(l.invoice_id).push(l);
  }
  const json = (v, none) => (v ? JSON.parse(v) : none);
  return list.map((i) => ({ ...i, lines: lines.get(i.id) || [], statement: json(i.statement, null), charges: json(i.charges, []), transactions: json(i.transactions, []) }));
}
/** What an invoice's charges come to, all as a share of its orders before VAT. */
function figures(inv) {
  const net = exVat(inv.orders_h);
  const sum = (k) => inv.lines.filter((l) => (k === 'OTHER' ? ['OTHER', 'UNKNOWN'].includes(l.kind) : l.kind === k)).reduce((a, l) => a + l.amount_h, 0);
  const rate = (k) => inv.lines.find((l) => l.kind === k)?.rate_bp ?? null;
  const f = { net_h: net, sales_h: sum('SALES'), paid_h: sum('PAID'), delivery_h: sum('DELIVERY'), other_h: sum('OTHER'), fees_h: inv.subtotal_h, sales_bp: rate('SALES'), paid_bp: rate('PAID') };
  return { ...f, all_in_bp: share(f.fees_h, net), commission_bp: share(f.sales_h + f.paid_h, net), delivery_bp: share(f.delivery_h, net), other_bp: share(f.other_h, net) };
}

/** Locate's commission (on sales and on orders paid in the app) as a share of its orders before VAT, over the saved invoices of
 *  these months: { share, from, to } with the months that have an invoice; null without one. Used by the menu profit map. */
function commissionShare(db, fromMonth, toMonth) {
  const list = load(db, "WHERE i.status='SAVED' AND i.period BETWEEN ? AND ?", fromMonth, toMonth);   // the newest month first
  const t = list.map(figures).reduce((a, f) => ({ fee: a.fee + f.sales_h + f.paid_h, net: a.net + f.net_h }), { fee: 0, net: 0 });
  return t.net > 0 ? { share: t.fee / t.net, from: list[list.length - 1].period, to: list[0].period } : null;
}
/** The commission on sales agreed with Locate for a month, as a share; null without a deal. */
const dealRate = (db, month) => { const d = dealFor(deals(db), month); return d ? d.sales_bp / 10000 : null; };

// Our own tills: the Locate orders LazyWait recorded, by branch, for one month. A branch whose month is not fully read is left out.
function tillOrders(db, period) {
  const end = new Date(Date.UTC(Number(period.slice(0, 4)), Number(period.slice(5)), 0)).toISOString().slice(0, 10);
  const range = [`${period}-01`, end], out = new Map();
  const days = new Map(db.prepare(`SELECT b.branch_id, COUNT(DISTINCT d.biz_date) n FROM si_daily d JOIN lw_branches b ON b.lw_id=d.lw_branch
    WHERE b.branch_id IS NOT NULL AND d.biz_date BETWEEN ? AND ? GROUP BY b.branch_id`).all(...range).map((r) => [r.branch_id, r.n]));
  for (const r of db.prepare(`SELECT b.branch_id, COUNT(*) n, SUM(o.total_h) h FROM lw_orders o JOIN lw_branches b ON b.lw_id=o.lw_branch
    WHERE b.branch_id IS NOT NULL AND o.channel='Locate' AND o.status='PAID' AND o.cal_date BETWEEN ? AND ? GROUP BY b.branch_id`).all(...range)) {
    if ((days.get(r.branch_id) || 0) >= Number(end.slice(8)) - 1) out.set(r.branch_id, { orders: r.n, total_h: r.h });
  }
  return out;
}

// ───────────────────────── the checks ─────────────────────────
/** What is wrong or worth asking about. level OVER: proved by the invoice or the deal, amount_h is what was charged too much (before VAT);
 *  ASK: a question for Locate. ctx: {deal, prev (the branch's invoice before), peers (same month, other branches), till}. */
function check(inv, { deal = null, prev = null, peers = [], till = null } = {}) {
  const out = [], f = figures(inv), TOL = 5;
  const add = (level, code, amount_h, more = {}) => out.push({ level, code, amount_h, ...more });
  const online = inv.online_h ?? inv.orders_h;
  for (const [kind, agreed, right] of [['SALES', deal?.sales_bp, f.net_h], ['PAID', deal?.paid_bp, online]]) {
    const l = inv.lines.find((x) => x.kind === kind);
    if (!l) continue;
    const rate = agreed ?? l.rate_bp;
    if (l.base_h !== null && rate !== null && rate !== undefined) {
      const over = l.amount_h - pct(l.base_h, rate);
      if (over > TOL) add('OVER', agreed === undefined || l.rate_bp === agreed ? 'LINE_MATH' : `${kind}_RATE`, over, { charged_bp: l.rate_bp ?? share(l.amount_h, l.base_h), agreed_bp: rate, line: l.label });
      if (l.base_h - right > 100) add('OVER', `${kind}_BASE`, pct(l.base_h - right, rate), { charged_h: l.base_h, right_h: right });
    }
    if (agreed === undefined && l.rate_bp !== null) {
      const was = prev?.lines.find((x) => x.kind === kind)?.rate_bp ?? null;
      const low = Math.min(...peers.map((p) => p.lines.find((x) => x.kind === kind)?.rate_bp ?? Infinity));
      const more = (r) => (l.base_h === null ? null : pct(l.base_h, l.rate_bp - r));
      if (was !== null && l.rate_bp > was) add('ASK', `${kind}_UP`, more(was), { charged_bp: l.rate_bp, was_bp: was, was_period: prev.period });
      else if (l.rate_bp > low) add('ASK', `${kind}_BRANCH`, more(low), { charged_bp: l.rate_bp, was_bp: low });
    }
  }
  if (deal && deal.delivery_max_bp !== null && f.delivery_h - pct(f.net_h, deal.delivery_max_bp) > TOL) {
    add('OVER', 'DELIVERY_OVER', f.delivery_h - pct(f.net_h, deal.delivery_max_bp), { charged_bp: f.delivery_bp, agreed_bp: deal.delivery_max_bp });
  } else if (prev) {
    const was = figures(prev).delivery_bp;
    if (was !== null && f.delivery_bp !== null && f.delivery_bp - was >= 100) add('ASK', 'DELIVERY_UP', pct(f.net_h, f.delivery_bp - was), { charged_bp: f.delivery_bp, was_bp: was, was_period: prev.period });
  }
  for (const l of inv.lines.filter((x) => x.kind === 'UNKNOWN' && x.amount_h > 0)) add('ASK', 'NEW_CHARGE', l.amount_h, { line: l.label });
  const other = inv.lines.filter((l) => l.kind === 'OTHER').reduce((a, l) => a + l.amount_h, 0);
  if (other > 0) add('ASK', 'OTHER_CHARGES', other, { names: inv.charges.map((c) => c.label) });
  const sum = inv.lines.reduce((a, l) => a + l.amount_h, 0);
  if (inv.subtotal_h - sum > TOL) add('OVER', 'SUBTOTAL', inv.subtotal_h - sum, { charged_h: inv.subtotal_h, right_h: sum });
  else if (sum - inv.subtotal_h > TOL) add('ASK', 'SUBTOTAL_LESS', sum - inv.subtotal_h, { charged_h: inv.subtotal_h, right_h: sum });
  if (Math.abs(inv.vat_h - pct(inv.subtotal_h, VAT_BP)) > TOL) add('ASK', 'VAT', Math.abs(inv.vat_h - pct(inv.subtotal_h, VAT_BP)), { charged_h: inv.vat_h, right_h: pct(inv.subtotal_h, VAT_BP) });
  if (Math.abs(inv.total_h - inv.subtotal_h - inv.vat_h) > TOL) add('ASK', 'TOTAL', Math.abs(inv.total_h - inv.subtotal_h - inv.vat_h), { charged_h: inv.total_h, right_h: inv.subtotal_h + inv.vat_h });
  const st = inv.statement;
  if (st) {
    // what the statement should leave open. Codes and offers are left out: which way they count has not been seen on an invoice yet.
    const open = st.previous_h + inv.total_h - st.paid_orders_h + st.transferred_h;
    if (!st.codes_h && !st.offers_h && Math.abs(open - st.payable_h) > TOL) add('ASK', 'STATEMENT', Math.abs(open - st.payable_h), { charged_h: st.payable_h, right_h: open });
    const sent = inv.transactions.filter((t) => t.type === 'transfer').reduce((a, t) => a + t.amount_h, 0);
    if (inv.transactions.length && Math.abs(sent - st.transferred_h) > TOL) add('ASK', 'TRANSFERS', Math.abs(sent - st.transferred_h), { charged_h: st.transferred_h, right_h: sent });
  }
  // more orders than our tills recorded: at least 1% and 50 riyals, so a late order or two does not raise it
  if (till && inv.orders_h - till.total_h > Math.max(5000, Math.round(till.total_h / 100))) add('ASK', 'TILLS', inv.orders_h - till.total_h, { charged_h: inv.orders_h, right_h: till.total_h });
  return out;
}
/** Invoices with their figures and checks. all: every saved invoice, to find the one before and the other branches. */
function judge(db, user, list, all) {
  const dl = deals(db), tills = new Map(), sees = KEEPERS.includes(user.role);
  return list.map((inv) => {
    if (sees && !tills.has(inv.period)) tills.set(inv.period, tillOrders(db, inv.period));
    // two invoices of one branch in a month cannot each be compared with the whole month at the tills
    const single = all.filter((x) => x.branch_id === inv.branch_id && x.period === inv.period && x.id !== inv.id).length === 0;
    const till = sees && single ? tills.get(inv.period).get(inv.branch_id) || null : null;
    const prev = all.find((x) => x.branch_id === inv.branch_id && x.period < inv.period) || null; // newest first
    const deal = dealFor(dl, inv.period);
    const checks = check(inv, { deal, prev, peers: all.filter((x) => x.period === inv.period && x.branch_id !== inv.branch_id), till });
    const { stored_name, ...rest } = inv;
    return { ...rest, has_file: !!stored_name, figures: figures(inv), checks, over_h: checks.filter((c) => c.level === 'OVER').reduce((a, c) => a + c.amount_h, 0), till, deal, prev: prev && { id: prev.id, period: prev.period, figures: figures(prev) } };
  });
}

// ───────────────────────── the screens ─────────────────────────
const total = (list) => {
  const t = { invoices: list.length, orders_h: 0, net_h: 0, sales_h: 0, paid_h: 0, delivery_h: 0, other_h: 0, fees_h: 0 };
  for (const i of list) { const f = figures(i); t.orders_h += i.orders_h; for (const k of ['net_h', 'sales_h', 'paid_h', 'delivery_h', 'other_h', 'fees_h']) t[k] += f[k]; }
  return { ...t, all_in_bp: share(t.fees_h, t.net_h), commission_bp: share(t.sales_h + t.paid_h, t.net_h), delivery_bp: share(t.delivery_h, t.net_h), other_bp: share(t.other_h, t.net_h) };
};
const branchList = (db) => db.prepare('SELECT id, branch_name FROM branches WHERE active=1 ORDER BY branch_name').all();
/** One month, branch by branch, and every month in total. */
function overview(db, user, q = {}) {
  can(user, READERS);
  const all = load(db, "WHERE i.status='SAVED'");
  const months = [...new Set(all.map((i) => i.period))];
  const period = q.month ? month(q.month) : months[0] || S.today().slice(0, 7);
  const rows = judge(db, user, all.filter((i) => i.period === period), all);
  const branches = branchList(db);
  return {
    month: period, months, rows, branches, deals: deals(db), deal: dealFor(deals(db), period), can: { keep: KEEPERS.includes(user.role) },
    totals: { ...total(rows), over_h: rows.reduce((a, r) => a + r.over_h, 0), asks: rows.reduce((a, r) => a + r.checks.filter((c) => c.level === 'ASK').length, 0) },
    missing: rows.length ? branches.filter((b) => !rows.some((r) => r.branch_id === b.id)).map((b) => b.branch_name) : [],
    trend: months.map((m) => ({ month: m, ...total(all.filter((i) => i.period === m)) })),
  };
}
function get(db, user, invoiceId) {
  can(user, READERS);
  const [inv] = load(db, 'WHERE i.id=?', id(invoiceId, 'invoice'));
  if (!inv) throw notFound('Invoice not found');
  const out = judge(db, user, [inv], load(db, "WHERE i.status='SAVED' AND i.id<>?", inv.id))[0];
  out.history = db.prepare("SELECT a.at, a.summary, u.name AS by_name FROM audit_log a LEFT JOIN users u ON u.id=a.user_id WHERE a.entity='loc_invoice' AND a.entity_id=? ORDER BY a.id").all(inv.id);
  return { ...out, can: { keep: KEEPERS.includes(user.role) } };
}

// ───────────────────────── adding an invoice ─────────────────────────
// Which of our branches an invoice is for: the one chosen last time for the same name, else the LazyWait or ERP name found inside it.
// Letters that Locate's PDF font loses (a final ي) or that are written two ways are left out on both sides.
const plain = (s) => String(s || '').normalize('NFKC').toLowerCase().replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/[^a-z0-9\u0621-\u064a]/g, '').replace(/[يىـ]/g, '');
function guessBranch(db, name) {
  if (!name) return null;
  const before = db.prepare("SELECT i.branch_id FROM loc_invoices i JOIN branches b ON b.id=i.branch_id WHERE i.locate_branch=? AND i.status='SAVED' AND b.active=1 ORDER BY i.id DESC LIMIT 1").get(name);
  if (before) return before.branch_id;
  const brand = /^(سباسمل|spicymeal)/, text = plain(name).replace(brand, '');
  const names = [...db.prepare('SELECT id, branch_name AS n FROM branches WHERE active=1').all(),
    ...db.prepare('SELECT b.id, l.name_ar AS n FROM lw_branches l JOIN branches b ON b.id=l.branch_id WHERE b.active=1 AND l.ignored=0').all(),
    ...db.prepare('SELECT b.id, l.name_en AS n FROM lw_branches l JOIN branches b ON b.id=l.branch_id WHERE b.active=1 AND l.ignored=0').all()]
    .map((x) => ({ id: x.id, n: plain(x.n).replace(brand, '') })).filter((x) => x.n.length >= 3 && text.includes(x.n)).sort((a, b) => b.n.length - a.n.length);
  return names.length && !names.some((x) => x.n.length === names[0].n.length && x.id !== names[0].id) ? names[0].id : null;
}
function fileOf(body) {
  if (typeof body.data !== 'string' || !body.data) return null;
  const buf = Buffer.from(body.data.replace(/^data:[^,]*,/, ''), 'base64');
  if (!buf.length) throw bad('Choose a file');
  if (buf.length > MAX_FILE) throw new AppError(413, 'The file is too large (at most 3 MB)');
  if (buf.subarray(0, 5).toString('latin1') !== '%PDF-') throw bad('Choose the invoice PDF from Locate');
  return { buf, name: str(String(body.file_name ?? '').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_'), 150) || 'invoice.pdf' };
}
const already = (db, no) => db.prepare("SELECT id FROM loc_invoices WHERE locate_no=? AND status='SAVED'").get(no)?.id ?? null;
/** Reads a PDF without saving anything. */
function readPdf(db, user, body) {
  can(user, READERS);
  const file = fileOf(body);
  if (!file) throw bad('Choose a file');
  const r = PDF.read(file.buf);
  return { ...r, readable: !r.missing.length, branch_id: guessBranch(db, r.locate_branch), saved_id: r.locate_no ? already(db, r.locate_no) : null,
    figures: r.missing.length ? null : figures(r) };
}
// The invoice typed by hand, for a PDF that cannot be read.
function typed(body) {
  const line = (kind, label, amount, base, rate) => ({ kind, label, base_h: base, rate_bp: rate, amount_h: amount });
  const orders = need(body.orders, 'value of the orders'), online = body.online === undefined || body.online === '' ? orders : money(body.online, 'orders paid in the app');
  if (!orders) throw bad('Enter the value of the orders');
  const lines = [line('SALES', 'Sales commission', need(body.sales_amount, 'sales commission'), exVat(orders), bp(body.sales_rate, 'sales commission rate', false)),
    line('PAID', 'Paid orders commission', need(body.paid_amount, 'commission on paid orders'), online, bp(body.paid_rate, 'rate on paid orders', false)),
    line('DELIVERY', 'Delivery Offers', need(body.delivery_amount || '0', 'delivery offers'), null, null), line('OTHER', 'Other charges', need(body.other_amount || '0', 'other charges'), null, null)];
  const no = str(body.locate_no, 30)?.replace(/^#|#$/g, '').toUpperCase();
  if (!no) throw bad('Enter the invoice number');
  return { locate_no: no, locate_branch: null, period: month(body.period), issue_date: body.issue_date ? reqDate(body.issue_date, 'invoice date') : null, orders_h: orders, online_h: online,
    lines, subtotal_h: need(body.subtotal, 'total before VAT'), vat_h: need(body.vat, 'VAT'), total_h: need(body.total, 'total with VAT'), statement: null, charges: [], transactions: [] };
}
function create(db, user, body) {
  can(user, READERS);
  const file = fileOf(body);
  let inv, from = 'PDF';
  if (body.typed) { inv = typed(body); from = 'TYPED'; } else {
    if (!file) throw bad('Choose a file');
    inv = PDF.read(file.buf);
    if (inv.missing.length) throw bad('This PDF could not be read. Type the invoice instead.');
  }
  const branch = db.prepare('SELECT id, branch_name FROM branches WHERE id=?').get(id(body.branch_id, 'branch'));
  if (!branch) throw bad('Branch not found');
  return db.tx(() => {
    if (already(db, inv.locate_no)) throw conflict(`Invoice ${inv.locate_no} is already saved`);
    let stored = null;
    if (file) { stored = `locate-${crypto.randomBytes(12).toString('hex')}.pdf`; putFile(db, stored, file.buf); }
    const iid = Number(db.prepare(`INSERT INTO loc_invoices (locate_no, branch_id, locate_branch, period, issue_date, orders_h, online_h, subtotal_h, vat_h, total_h, statement, charges, transactions, read_from, file_name, stored_name, created_by, created_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(inv.locate_no, branch.id, inv.locate_branch, inv.period, inv.issue_date, inv.orders_h, inv.online_h ?? null, inv.subtotal_h, inv.vat_h, inv.total_h,
      inv.statement ? JSON.stringify(inv.statement) : null, JSON.stringify(inv.charges), JSON.stringify(inv.transactions), from, file?.name ?? null, stored, user.id, now()).lastInsertRowid);
    const ins = db.prepare('INSERT INTO loc_lines (invoice_id, seq, kind, label, base_h, rate_bp, amount_h) VALUES (?,?,?,?,?,?,?)');
    inv.lines.forEach((l, i) => ins.run(iid, i, l.kind, l.label || '—', l.base_h, l.rate_bp, l.amount_h));
    audit(db, user, 'LOCATE_INVOICE', 'loc_invoice', iid, `Locate invoice ${inv.locate_no}, ${branch.branch_name} ${inv.period}, ${from === 'PDF' ? 'read from the PDF' : 'typed'}`);
    return { id: iid };
  });
}
function followUp(db, user, invoiceId, body) {
  can(user, READERS);
  const st = body.followup || null;
  if (st && !['ASKED', 'SETTLED'].includes(st)) throw bad('Invalid status');
  return db.tx(() => {
    const i = db.prepare("SELECT * FROM loc_invoices WHERE id=? AND status='SAVED'").get(id(invoiceId, 'invoice'));
    if (!i) throw notFound('Invoice not found');
    const note = str(body.note, 500);
    db.prepare('UPDATE loc_invoices SET followup=?, followup_note=? WHERE id=?').run(st, note, i.id);
    audit(db, user, 'LOCATE_FOLLOWUP', 'loc_invoice', i.id, `${{ ASKED: 'Locate was asked', SETTLED: 'Settled with Locate' }[st] || 'Back to not asked'}${note ? `: ${note}` : ''}`);
    return { ok: true };
  });
}
function cancel(db, user, invoiceId, { reason } = {}) {
  can(user, KEEPERS);
  const why = str(reason, 300);
  if (!why) throw bad('Say why it is cancelled');
  return db.tx(() => {
    const i = db.prepare("SELECT * FROM loc_invoices WHERE id=? AND status='SAVED'").get(id(invoiceId, 'invoice'));
    if (!i) throw notFound('Invoice not found');
    db.prepare("UPDATE loc_invoices SET status='CANCELLED', cancelled_by=?, cancelled_at=?, cancel_reason=? WHERE id=?").run(user.id, now(), why, i.id);
    audit(db, user, 'LOCATE_CANCELLED', 'loc_invoice', i.id, `Locate invoice ${i.locate_no} cancelled: ${why}`);
    return { ok: true };
  });
}
function getFile(db, user, invoiceId) {
  can(user, READERS);
  const i = db.prepare('SELECT stored_name, file_name FROM loc_invoices WHERE id=?').get(id(invoiceId, 'invoice'));
  const got = i?.stored_name && readFile(db, i.stored_name);
  if (!got) throw notFound('Not found');
  return { ...got, mime: 'application/pdf', name: i.file_name };
}

module.exports = { overview, get, readPdf, create, followUp, cancel, getFile, saveDeal, withdrawDeal, check, figures, guessBranch, commissionShare, dealRate };
