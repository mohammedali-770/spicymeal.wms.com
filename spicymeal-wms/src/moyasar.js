'use strict';
// The LazyWait app's online payments. Customers pay in the app; Moyasar, the payment gateway, takes the money, keeps its fee and transfers
// the rest every few days. For each transfer it gives a list of the payments (CSV) and an invoice for its fees (PDF).
//
//   • What comes in: the list, and the invoice with it or later. The customers' names, phones and emails in the list are not kept.
//   • A payment = the order's total + a service amount added for the customer (1.15; who keeps it is not in the file, probably LazyWait). The transfer = payments − service − Moyasar's fee.
//   • The checks: the invoice against the fees in the list, the fee rates, payments counted twice, and the money at the bank.
//   • Against the app's orders (CFO and administrator): each payment is looked for among the orders LazyWait has from its app, by branch,
//     amount and time. Without the orders here, a day's online payments in till sales are compared instead. Days run from midnight to
//     midnight on this screen, because LazyWait's own daily totals do.
//   • Nothing is booked from here, and nothing is deleted.
const crypto = require('node:crypto');
const S = require('./services');
const PDF = require('./moyasarpdf');
const { putFile, readFile } = require('./filestore');
const { fromApi } = require('./dtrules');
const { isOwnAppPay } = require('./sales').internal;

const { AppError, bad, notFound, conflict, id, audit, now, reqDate, addDays } = S;
const READERS = ['ACCOUNTANT', 'CFO', 'ADMIN'], KEEPERS = ['CFO', 'ADMIN'];
const can = (u, roles) => { if (!u || !roles.includes(u.role)) throw new AppError(403, roles === KEEPERS ? 'Only the CFO or the administrator can do this' : 'Accounts access only'); };
const str = (v, max) => String(v ?? '').trim().replace(/\s+/g, ' ').slice(0, max) || null;
const sum = (list, k) => list.reduce((t, x) => t + x[k], 0);
const MAX_PDF = 3_000_000;
const FIXED_H = 100;            // Moyasar's fee: 1 riyal a payment + a share of the amount
const MATCH_MIN = 20;           // the order is made within minutes of the payment
const SAME_H = 100;
const SHOWN = 40;               // transfers on the list: some three to four months

// ───────────────────────── reading the list ─────────────────────────
const NEED = ['payment_id', 'type', 'amount', 'net_amount', 'entity_fee', 'entity_tax', 'transaction_date', 'settlement_reference'];
function paidAt(v) {
  const m = /^(\d{4}-\d{2}-\d{2})[ T](\d{1,2}):(\d{2})(?::\d{2})?(?: ?([AP])M)?$/i.exec(String(v ?? '').trim());
  if (!m || Number.isNaN(Date.parse(`${m[1]}T00:00:00Z`)) || Number(m[3]) > 59) return null;
  let h = Number(m[2]);
  if (m[4]) { if (h < 1 || h > 12) return null; h = (h % 12) + (m[4].toUpperCase() === 'P' ? 12 : 0); }
  return h < 24 ? `${m[1]} ${String(h).padStart(2, '0')}:${m[3]}` : null;
}
/** The list's rows (cells as text, headings first) turned into payments. */
function readList(rows) {
  if (!Array.isArray(rows) || !Array.isArray(rows[0])) throw bad('There is nothing to import in this file');
  const heads = rows[0].map((h) => String(h ?? '').replace(/^\ufeff/, '').trim());
  if (NEED.some((h) => !heads.includes(h))) throw bad('This is not Moyasar’s list of payments. Download the transfer’s list (CSV) from Moyasar.');
  const at = (h) => heads.indexOf(h), problems = [], refs = new Set(), list = [];
  rows.slice(1).forEach((r, i) => {
    if (!Array.isArray(r) || r.every((c) => c === '' || c == null)) return;
    const where = `Row ${i + 2}`, cell = (h) => (at(h) < 0 ? '' : String(r[at(h)] ?? '').trim());
    const h = (k) => { const raw = cell(k).replace(/,/g, ''), n = raw === '' ? 0 : Number(raw); if (!Number.isFinite(n) || Math.abs(n) > 1e8) { problems.push(`${where}: “${raw.slice(0, 20)}” is not an amount`); return 0; } return Math.round(n * 100); };
    const paid_at = paidAt(cell('transaction_date')), pid = str(cell('payment_id'), 64), type = (str(cell('type'), 30) || '').toLowerCase(), ref = cell('settlement_reference');
    if (!pid || !type || !paid_at) return problems.push(`${where}: no payment number, type or date`);
    if (cell('currency') && cell('currency') !== 'SAR') return problems.push(`${where}: the currency is not SAR`);
    if (ref) refs.add(ref);
    const amount_h = h('amount'), net_h = h('net_amount'), basket = Number(cell('lw_basket_minor') || NaN);
    let fee_h = h('entity_fee'), fee_vat_h = h('entity_tax'), service_h = amount_h - net_h - fee_h - fee_vat_h;
    if (type === 'vat_correction') { fee_h = 0; fee_vat_h = amount_h - net_h; service_h = 0; }   // the invoice rounds its VAT once, the list on each payment
    list.push({ payment_id: pid, type, paid_at, scheme: str(cell('scheme'), 30)?.toLowerCase() || null, wallet: str(cell('source'), 30), amount_h,
      basket_h: Number.isFinite(basket) ? Math.round(basket) : null, service_h, fee_h, fee_vat_h, net_h, lw_branch: str(cell('lw_branch_id'), 64), branch_label: str(cell('vendorName'), 80) });
  });
  const pays = list.filter((p) => p.type === 'pay' || p.type === 'refund');
  if (!pays.length && !problems.length) throw bad('There is nothing to import in this file');
  if (refs.size !== 1 && !problems.length) throw bad('The list must be of one transfer that Moyasar has made');
  const ref = [...refs][0] || '', d = /^(\d{4})(\d{2})(\d{2})/.exec(ref), day = d ? `${d[1]}-${d[2]}-${d[3]}` : '';
  const times = pays.map((p) => p.paid_at).sort(), last = times[times.length - 1] || '';
  return { ref, settled_on: /^20\d\d-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(day) ? day : last.slice(0, 10), first_at: times[0] || '', last_at: last, list, problems };
}

// ───────────────────────── what a transfer comes to, and its checks ─────────────────────────
const rateOf = (p) => (p.fee_h - FIXED_H) / p.amount_h;
/** Per card scheme: how many, how much, the fee, and the rate it was charged at (hundredths of a percent, to the nearest 0.05%). */
function schemes(list) {
  const out = new Map();
  for (const p of list) if (p.type === 'pay') { const k = p.scheme || '—'; if (!out.has(k)) out.set(k, []); out.get(k).push(p); }
  return [...out].map(([scheme, l]) => {
    const rates = l.filter((p) => p.amount_h > 0).map(rateOf).sort((a, b) => a - b), mid = rates[Math.floor(rates.length / 2)] ?? 0;
    const rate_bp = Math.round(mid * 2000) * 5;
    const odd = l.filter((p) => Math.abs(p.fee_h - FIXED_H - (p.amount_h * rate_bp) / 10000) > 1.5);
    return { scheme, n: l.length, amount_h: sum(l, 'amount_h'), fee_h: sum(l, 'fee_h'), fee_vat_h: sum(l, 'fee_vat_h'), rate_bp, odd: odd.length };
  }).sort((a, b) => b.amount_h - a.amount_h);
}
function totals(list) {
  const pay = list.filter((p) => p.type === 'pay'), back = list.filter((p) => p.type === 'refund');
  const t = { n: pay.length, paid_h: sum(pay, 'amount_h'), refunds: back.length, refunds_h: sum(back, 'amount_h'), service_h: sum(list, 'service_h'), fee_h: sum(list, 'fee_h'), fee_vat_h: sum(list, 'fee_vat_h'), net_h: sum(list, 'net_h') };
  t.fees_h = t.fee_h + t.fee_vat_h;
  t.sales_h = pay.reduce((a, p) => a + p.amount_h - p.service_h, 0);
  t.fee_bp = t.sales_h > 0 ? Math.round((t.fees_h * 10000) / t.sales_h) : null;
  return t;
}
function byBranch(db, list) {
  const names = branchNames(db), out = new Map();
  for (const p of list) {
    if (p.type !== 'pay' && p.type !== 'refund') continue;
    const k = p.lw_branch || p.branch_label || '';
    if (!out.has(k)) out.set(k, { name: names.get(p.lw_branch) || p.branch_label || null, rows: [] });
    const b = out.get(k); b.name ||= p.branch_label; b.rows.push(p);
  }
  return [...out.values()].map((b) => ({ branch_name: b.name, ...totals(b.rows) })).sort((a, b) => b.net_h - a.net_h);
}
const branchNames = (db) => new Map(db.prepare('SELECT l.lw_id, COALESCE(b.branch_name, l.name_en) AS n FROM lw_branches l LEFT JOIN branches b ON b.id=l.branch_id').all().map((r) => [r.lw_id, r.n]));

/** Is the transfer in the bank statements brought in? { state: FOUND | NOT_FOUND | NO_STATEMENT, date, account } */
function atBank(db, t, net_h) {
  const line = db.prepare(`SELECT l.txn_date, a.name FROM bank_lines l JOIN bank_accounts a ON a.id=l.account_id
    WHERE l.direction='CREDIT' AND l.void_at IS NULL AND l.amount_h=? AND l.txn_date BETWEEN ? AND ? ORDER BY l.txn_date LIMIT 1`).get(net_h, t.settled_on, addDays(t.settled_on, 10));
  if (line) return { state: 'FOUND', date: line.txn_date, account: line.name };
  const last = db.prepare('SELECT MAX(txn_date) AS d FROM bank_lines WHERE void_at IS NULL').get().d;
  return { state: last && last >= addDays(t.settled_on, 4) ? 'NOT_FOUND' : 'NO_STATEMENT' };
}
/** level WRONG: the files themselves show it; ASK: worth a question. ctx: { prev: the schemes of the transfer before, twice, bank } */
function check(t, list, { prev = [], twice = 0, bank = null } = {}) {
  const out = [], add = (level, code, more = {}) => out.push({ level, code, ...more }), f = totals(list);
  if (t.invoice_total_h != null) {
    if (Math.abs(t.invoice_total_h - f.fees_h) > 5) add('WRONG', 'INVOICE', { amount_h: t.invoice_total_h - f.fees_h, was_h: f.fees_h, is_h: t.invoice_total_h });
    if (!t.invoice_buyer_vat) add('ASK', 'NO_VAT_NUMBER', { amount_h: t.invoice_vat_h });
  } else add('ASK', t.invoice_stored ? 'INVOICE_UNREAD' : 'NO_INVOICE');
  const off = list.filter((p) => p.type === 'pay' && p.basket_h !== null && p.amount_h - p.basket_h !== p.service_h);
  if (off.length) add('WRONG', 'DEDUCTED', { n: off.length, amount_h: off.reduce((a, p) => a + p.service_h - (p.amount_h - p.basket_h), 0) });
  if (twice) add('WRONG', 'TWICE', { n: twice });
  for (const s of schemes(list)) {
    if (s.odd) add('ASK', 'ODD_FEE', { n: s.odd, scheme: s.scheme });
    const was = prev.find((x) => x.scheme === s.scheme);
    if (was && s.n >= 5 && was.n >= 5 && s.rate_bp > was.rate_bp) add('ASK', 'RATE_UP', { scheme: s.scheme, was_bp: was.rate_bp, is_bp: s.rate_bp, amount_h: Math.round((s.amount_h * (s.rate_bp - was.rate_bp)) / 10000) });
  }
  const other = list.filter((p) => !['pay', 'refund', 'vat_correction'].includes(p.type));
  if (other.length) add('ASK', 'OTHER_ROWS', { n: other.length, amount_h: sum(other, 'net_h'), names: [...new Set(other.map((p) => p.type))] });
  if (bank?.state === 'NOT_FOUND') add('ASK', 'NOT_AT_BANK', { amount_h: f.net_h });
  return out;
}

// ───────────────────────── the screens ─────────────────────────
function load(db, where = "WHERE t.status='SAVED'", ...args) {
  const list = db.prepare(`SELECT t.*, u.name AS created_by_name FROM moy_transfers t JOIN users u ON u.id=t.created_by ${where} ORDER BY t.settled_on DESC, t.settlement_ref DESC`).all(...args);
  const rows = new Map(list.map((t) => [t.id, []]));
  if (list.length) for (const p of db.prepare(`SELECT * FROM moy_payments WHERE transfer_id IN (${S.IN(list)}) ORDER BY transfer_id, seq`).all(...list.map((t) => t.id))) rows.get(p.transfer_id).push(p);
  return list.map((t) => ({ t, rows: rows.get(t.id) }));
}
/** How many of a transfer's payments are also in another saved transfer. */
const countTwice = (db, tid) => db.prepare(`SELECT COUNT(*) AS n FROM moy_payments a WHERE a.transfer_id=? AND a.type='pay' AND EXISTS
  (SELECT 1 FROM moy_payments b JOIN moy_transfers t ON t.id=b.transfer_id WHERE b.payment_id=a.payment_id AND b.type='pay' AND t.status='SAVED' AND t.id<>a.transfer_id)`).get(tid).n;
function view(db, { t, rows }, prev) {
  const { invoice_stored, ...rest } = t, f = totals(rows), bank = t.status === 'SAVED' ? atBank(db, t, f.net_h) : null;
  return { ...rest, has_invoice: !!invoice_stored, totals: f, bank, checks: t.status === 'SAVED' ? check(t, rows, { prev: prev ? schemes(prev.rows) : [], twice: countTwice(db, t.id), bank }) : [] };
}
function list(db, user) {
  can(user, READERS);
  const refs = db.prepare("SELECT settlement_ref FROM moy_transfers WHERE status='SAVED' ORDER BY settlement_ref DESC LIMIT ?").all(SHOWN + 1).map((r) => r.settlement_ref);
  const all = refs.length ? load(db, "WHERE t.status='SAVED' AND t.settlement_ref>=?", refs[refs.length - 1]) : [];
  const transfers = all.slice(0, SHOWN).map((x, i) => view(db, x, all[i + 1]));
  const t = { n: 0, sales_h: 0, paid_h: 0, service_h: 0, refunds_h: 0, fees_h: 0, net_h: 0 };
  for (const x of transfers) for (const k of Object.keys(t)) t[k] += x.totals[k];
  return { transfers, older: all.length > SHOWN, totals: { ...t, fee_bp: t.sales_h > 0 ? Math.round((t.fees_h * 10000) / t.sales_h) : null }, can: { orders: KEEPERS.includes(user.role) } };
}
function get(db, user, tid) {
  can(user, READERS);
  const [x] = load(db, 'WHERE t.id=?', id(tid, 'transfer'));
  if (!x) throw notFound('Transfer not found');
  const [prev] = load(db, "WHERE t.status='SAVED' AND t.settlement_ref<? AND t.id=(SELECT id FROM moy_transfers p WHERE p.status='SAVED' AND p.settlement_ref<? ORDER BY p.settlement_ref DESC LIMIT 1)", x.t.settlement_ref, x.t.settlement_ref);
  const names = branchNames(db);
  return { ...view(db, x, prev), branches: byBranch(db, x.rows), schemes: schemes(x.rows),
    refunds: x.rows.filter((p) => p.type === 'refund').map((p) => ({ payment_id: p.payment_id, paid_at: p.paid_at, branch_name: names.get(p.lw_branch) || p.branch_label, amount_h: p.amount_h, fees_h: p.fee_h + p.fee_vat_h })),
    can: { cancel: KEEPERS.includes(user.role), orders: KEEPERS.includes(user.role) } };
}

// ───────────────────────── bringing in ─────────────────────────
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;
const uuidIn = (name) => UUID.exec(String(name || ''))?.[0].toLowerCase() || null;
function pdfOf(p) {
  if (!p || typeof p.data !== 'string' || !p.data) return null;
  const buf = Buffer.from(p.data.replace(/^data:[^,]*,/, ''), 'base64');
  if (buf.length > MAX_PDF) throw new AppError(413, 'The file is too large (at most 3 MB)');
  if (buf.subarray(0, 5).toString('latin1') !== '%PDF-') throw bad('Choose the invoice PDF from Moyasar');
  let inv; try { inv = PDF.read(buf); } catch { inv = { missing: ['invoice_no'] }; }
  return { buf, name: str(String(p.file_name ?? '').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_'), 150) || 'invoice.pdf', inv, readable: !inv.missing.length, transfer_id: inv.transfer_id || uuidIn(p.file_name) };
}
function attach(db, user, tid, pdf) {
  const i = pdf.readable ? pdf.inv : {}, stored = `moyasar-${crypto.randomBytes(12).toString('hex')}.pdf`;
  putFile(db, stored, pdf.buf);
  db.prepare('UPDATE moy_transfers SET invoice_no=?, invoice_date=?, invoice_net_h=?, invoice_vat_h=?, invoice_total_h=?, invoice_buyer_vat=?, invoice_file=?, invoice_stored=?, transfer_id=COALESCE(transfer_id,?) WHERE id=?')
    .run(i.invoice_no ?? null, i.invoice_date ?? null, i.net_h ?? null, i.vat_h ?? null, i.total_h ?? null, pdf.readable ? Number(!!i.buyer_vat) : null, pdf.name, stored, pdf.transfer_id, tid);
  audit(db, user, 'MOYASAR_INVOICE', 'moy_transfer', tid, `Moyasar invoice ${i.invoice_no || pdf.name} added`);
}
/** body: { rows, file_name, pdf: { data, file_name }, confirm }. The list, the invoice of a list already here, or both. Without confirm nothing is saved. */
function importFiles(db, user, body = {}) {
  can(user, READERS);
  const pdf = pdfOf(body.pdf);
  if (!body.rows && !pdf) throw bad('Choose a file');
  return db.tx(() => {
    const l = body.rows ? readList(body.rows) : null, fileId = uuidIn(body.file_name);
    if (l && pdf?.transfer_id && fileId && pdf.transfer_id !== fileId) throw bad('The invoice is for another transfer than the list');
    const here = l ? db.prepare("SELECT * FROM moy_transfers WHERE settlement_ref=? AND status='SAVED'").get(l.ref)
      : pdf.transfer_id ? db.prepare("SELECT * FROM moy_transfers WHERE transfer_id=? AND status='SAVED'").get(pdf.transfer_id) : null;
    if (!l && !here) throw bad('The list of this invoice’s transfer is not here yet. Bring in the list (CSV) together with the invoice.');
    const addsPdf = !!pdf && !here?.invoice_stored;
    if (here && !addsPdf) throw conflict('This transfer is already here');
    const inv = addsPdf ? { readable: pdf.readable, ...pdf.inv } : null;
    const summary = { transfer: l && !here ? { settlement_ref: l.ref, settled_on: l.settled_on, first_at: l.first_at, last_at: l.last_at, ...totals(l.list) } : null, here_id: here?.id ?? null, invoice: inv, problems: l ? l.problems : [] };
    if (body.confirm !== true) return { saved: false, summary };
    if (l?.problems.length) throw bad(`The file has ${l.problems.length} problem(s). Fix the file and try again: ${l.problems.slice(0, 3).join('; ')}`);
    let tid = here?.id;
    if (!tid) {
      tid = Number(db.prepare('INSERT INTO moy_transfers (settlement_ref, transfer_id, settled_on, first_at, last_at, file_name, created_by, created_at) VALUES (?,?,?,?,?,?,?,?)')
        .run(l.ref, fileId, l.settled_on, l.first_at, l.last_at, str(body.file_name, 200), user.id, now()).lastInsertRowid);
      const cols = ['payment_id', 'type', 'paid_at', 'scheme', 'wallet', 'amount_h', 'basket_h', 'service_h', 'fee_h', 'fee_vat_h', 'net_h', 'lw_branch', 'branch_label'];
      for (let i = 0; i < l.list.length; i += 100) {
        const part = l.list.slice(i, i + 100);
        db.prepare(`INSERT INTO moy_payments (transfer_id, seq, ${cols.join(', ')}) VALUES ${part.map(() => `(?,?,${cols.map(() => '?').join(',')})`).join(',')}`).run(...part.flatMap((p, k) => [tid, i + k + 1, ...cols.map((c) => p[c])]));
      }
      audit(db, user, 'MOYASAR_TRANSFER', 'moy_transfer', tid, `Moyasar transfer ${l.ref} brought in: ${summary.transfer.n} payments, ${(summary.transfer.net_h / 100).toFixed(2)} transferred`);
    }
    if (addsPdf) attach(db, user, tid, pdf);
    return { saved: true, id: tid, summary };
  });
}
function cancel(db, user, tid, { reason } = {}) {
  can(user, KEEPERS);
  const why = str(reason, 300);
  if (!why) throw bad('Say why it is cancelled');
  return db.tx(() => {
    const t = db.prepare("SELECT * FROM moy_transfers WHERE id=? AND status='SAVED'").get(id(tid, 'transfer'));
    if (!t) throw notFound('Transfer not found');
    db.prepare("UPDATE moy_transfers SET status='CANCELLED', cancelled_by=?, cancelled_at=?, cancel_reason=? WHERE id=?").run(user.id, now(), why, t.id);
    audit(db, user, 'MOYASAR_CANCELLED', 'moy_transfer', t.id, `Moyasar transfer ${t.settlement_ref} cancelled: ${why}`);
    return { ok: true };
  });
}
function getFile(db, user, tid) {
  can(user, READERS);
  const t = db.prepare('SELECT invoice_file, invoice_stored FROM moy_transfers WHERE id=?').get(id(tid, 'transfer'));
  const got = t?.invoice_stored && readFile(db, t.invoice_stored);
  if (!got) throw notFound('Not found');
  return { ...got, mime: 'application/pdf', name: t.invoice_file };
}

// ───────────────────────── the payments against the app's orders ─────────────────────────
// How LazyWait names a payment made in its app. Locate's "Online - Locate" is not one.
// Our own app's payments (MADA, APPLE PAY - VISA…) also go through Moyasar.
const isAppPay = (name) => isOwnAppPay(name) || /^online credit card$|moyasar|ميسر/i.test(String(name || '').trim());
const minutes = (at) => Date.parse(`${at.slice(0, 16).replace(' ', 'T')}:00Z`) / 60000;
/** The app's orders by branch. An order read in detail tells how it was paid; until then an order from the API (not the call centre) counts. */
function appOrders(db, from, to) {
  const pays = new Map();
  for (const p of db.prepare('SELECT p.order_ref, p.method, p.amount_h FROM lw_order_payments p JOIN lw_orders o ON o.order_ref=p.order_ref WHERE o.cal_date BETWEEN ? AND ?').all(from, to)) {
    if (isAppPay(p.method)) pays.set(p.order_ref, (pays.get(p.order_ref) || 0) + p.amount_h);
  }
  return db.prepare("SELECT order_ref, order_number, lw_branch, local_ts, cal_date, source, channel, status, total_h, detail_at FROM lw_orders WHERE cal_date BETWEEN ? AND ? AND status<>'UNPAID' ORDER BY local_ts, order_ref").all(from, to)
    .filter((o) => pays.has(o.order_ref) || (!o.detail_at && fromApi(o.source) && o.channel !== 'Call center'))
    .map((o) => ({ ...o, paid_h: pays.get(o.order_ref) ?? o.total_h }));
}
/** Pairs payments with orders of the same branch and amount made within minutes, the closest pairs first. */
function pair(pays, orders) {
  const by = new Map(), pairs = [];
  for (const o of orders) { const k = `${o.lw_branch}|${o.paid_h}`; if (!by.has(k)) by.set(k, []); by.get(k).push(o); }
  for (const p of pays) for (const o of by.get(`${p.lw_branch}|${p.sale_h}`) || []) { const gap = Math.abs(minutes(o.local_ts) - minutes(p.paid_at)); if (gap <= MATCH_MIN) pairs.push({ p, o, gap }); }
  pairs.sort((a, b) => a.gap - b.gap);
  const orderOf = new Map(), used = new Set();
  for (const { p, o } of pairs) if (!orderOf.has(p) && !used.has(o)) { orderOf.set(p, o); used.add(o); }
  return { orderOf, used };
}
function compare(db, user, q = {}) {
  can(user, KEEPERS);
  const span = db.prepare("SELECT MIN(p.paid_at) AS first, MAX(p.paid_at) AS last FROM moy_payments p JOIN moy_transfers t ON t.id=p.transfer_id WHERE t.status='SAVED' AND p.type='pay'").get();
  const all_branches = db.prepare('SELECT l.lw_id, l.name_en, l.ignored, b.branch_name FROM lw_branches l LEFT JOIN branches b ON b.id=l.branch_id WHERE l.ignored=0 ORDER BY COALESCE(b.branch_name, l.name_en)').all();
  if (!span.last) return { empty: true, all_branches };
  const end = span.last.slice(0, 10), to = q.to ? reqDate(q.to, 'to') : end, from = q.from ? reqDate(q.from, 'from') : addDays(to, -13), lw = str(q.branch, 64);
  if (from > to) throw bad('The period ends before it starts');
  if (addDays(from, 92) < to) throw bad('Choose at most three months');
  const wide = [addDays(from, -1), addDays(to, 1)], names = branchNames(db), inside = (d) => d >= from && d <= to;     // a day around, for pairs over midnight
  const rows = db.prepare(`SELECT p.* FROM moy_payments p JOIN moy_transfers t ON t.id=p.transfer_id WHERE t.status='SAVED' AND p.type IN ('pay','refund') AND p.paid_at BETWEEN ? AND ? ORDER BY p.paid_at, p.payment_id`)
    .all(`${wide[0]} 00:00`, `${addDays(to, 92)} 23:59`).filter((p) => !lw || p.lw_branch === lw);
  const back = new Set(rows.filter((p) => p.type === 'refund').map((p) => p.payment_id)), seen = new Set();
  const pays = rows.filter((p) => p.type === 'pay' && p.paid_at.slice(0, 10) <= wide[1] && !seen.has(p.payment_id) && seen.add(p.payment_id)).map((p) => ({ ...p, day: p.paid_at.slice(0, 10), sale_h: p.amount_h - p.service_h }));
  const orders = appOrders(db, ...wide).filter((o) => !lw || o.lw_branch === lw);
  // the days whose orders are here, branch by branch
  const read = new Set(db.prepare('SELECT DISTINCT lw_branch, cal_date FROM lw_orders WHERE cal_date BETWEEN ? AND ?').all(...wide).map((r) => `${r.lw_branch}|${r.cal_date}`));
  const { orderOf, used } = pair(pays, orders);

  const days = new Map(), odd = [];
  const day = (b, d) => { const k = `${b}|${d}`; if (!days.has(k)) days.set(k, { lw_branch: b, date: d, n: 0, moyasar_h: 0, lazywait_h: null, from: null, odd: 0 }); return days.get(k); };
  const name = (b, label) => names.get(b) || label || b;
  for (const p of pays) {
    if (!p.lw_branch || !inside(p.day)) continue;
    const r = day(p.lw_branch, p.day), o = orderOf.get(p);
    r.n++; r.moyasar_h += p.sale_h; r.label ||= p.branch_label;
    if (!read.has(`${p.lw_branch}|${p.day}`)) continue;
    const row = { at: p.paid_at, branch_name: name(p.lw_branch, p.branch_label), amount_h: p.sale_h, payment_id: p.payment_id, order_number: o?.order_number || null };
    if (!o && !back.has(p.payment_id)) { odd.push({ kind: 'NO_ORDER', ...row }); r.odd++; }
    if (o && o.status !== 'PAID' && !back.has(p.payment_id)) { odd.push({ kind: 'KEPT', ...row }); r.odd++; }
  }
  for (const o of orders) {
    if (!inside(o.cal_date) || o.local_ts.slice(0, 16) > span.last || o.cal_date < span.first.slice(0, 10)) continue;
    const r = day(o.lw_branch, o.cal_date);
    r.from = 'ORDERS'; r.lazywait_h = (r.lazywait_h || 0) + (o.status === 'PAID' || used.has(o) ? o.paid_h : 0);
    if (!used.has(o) && o.status === 'PAID') { odd.push({ kind: 'NO_PAYMENT', at: o.local_ts.slice(0, 16), branch_name: name(o.lw_branch), amount_h: o.paid_h, payment_id: null, order_number: o.order_number }); r.odd++; }
  }
  // where the orders are not here: the day's online payments in till sales
  for (const d of db.prepare('SELECT lw_branch, business_date, payments FROM lw_days WHERE payments IS NOT NULL AND business_date BETWEEN ? AND ?').all(from, to)) {
    if ((lw && d.lw_branch !== lw) || read.has(`${d.lw_branch}|${d.business_date}`) || d.business_date > end || d.business_date < span.first.slice(0, 10)) continue;
    const h = JSON.parse(d.payments).reduce((t, p) => t + (isAppPay(p.name) ? p.amount_h : 0), 0);
    if (!h && !days.has(`${d.lw_branch}|${d.business_date}`)) continue;
    const r = day(d.lw_branch, d.business_date); r.lazywait_h = h; r.from = 'DAYS';
  }
  const list = [...days.values()].map((r) => {
    if (r.lazywait_h === null && read.has(`${r.lw_branch}|${r.date}`)) { r.lazywait_h = 0; r.from = 'ORDERS'; }
    const diff_h = r.lazywait_h === null ? null : r.moyasar_h - r.lazywait_h;
    // the last day here is not over in Moyasar's lists: the rest of it comes with the next transfer
    const state = diff_h === null ? 'NO_ORDERS' : r.date === end ? 'OPEN' : (r.from === 'ORDERS' ? !r.odd : Math.abs(diff_h) <= SAME_H) ? 'SAME' : diff_h < 0 ? 'LESS' : diff_h > 0 ? 'MORE' : 'CHECK';
    return { branch_name: name(r.lw_branch, r.label), date: r.date, n: r.n, moyasar_h: r.moyasar_h, lazywait_h: r.lazywait_h, diff_h, from: r.from, state };
  }).sort((a, b) => b.date.localeCompare(a.date) || String(a.branch_name).localeCompare(String(b.branch_name)));
  const judged = list.filter((r) => !['OPEN', 'NO_ORDERS'].includes(r.state));
  const t = { days: judged.length, same: judged.filter((r) => r.state === 'SAME').length, moyasar_h: sum(judged, 'moyasar_h'), lazywait_h: sum(judged, 'lazywait_h') };
  return { from, to, branch: lw, all_branches, last_at: span.last, rows: list, odd: odd.sort((a, b) => b.at.localeCompare(a.at)), totals: { ...t, diff_h: t.moyasar_h - t.lazywait_h }, by_day: list.some((r) => r.from === 'DAYS') };
}

module.exports = { list, get, importFiles, cancel, getFile, compare, internal: { readList, schemes, totals, check, isAppPay, pair } };
