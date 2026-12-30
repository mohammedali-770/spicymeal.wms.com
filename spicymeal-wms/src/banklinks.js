'use strict';
// What the bank statements explain by themselves, read across our accounts (ANB, December 2026):
//   • Transfers between our own accounts. ANB writes the same reference on both sides: "Own Account Transfer -ANB TBC2612030035431"
//     leaves one account and arrives in another the same day. The two lines are paired by themselves after every import — by that
//     reference, else by amount and day when the words say it is a transfer and only one line fits — or by hand. A pair is one entry
//     in the books (from one bank account to the other) and both lines are finished: nothing else can be matched or booked on them.
//   • Card machine settlements. The bank pays each machine once a day: the settlements of one business day (04:00 to 04:00) as one
//     credit "POS MD_<id>_SPICY MEAL <merchant>_<machine>_<ddmmyy> <scheme>_<vat>_<fee>_TX_<n>", and takes its fee and the VAT on
//     the fee as two debits of their own ("POS MD_MR_FEE_…", "POS MD_VAT_…", ending "<scheme>_<gross>_TX_<n>"). The check puts the
//     three lines together and against the bank's own machine report (card_settlements), and sums the fees of a month for the
//     provider's fee invoice.
//   • SADAD payments against the government fees GR recorded: suggested on the bank line (bank.js) and tied from there.
// Nothing here talks to a bank. A line is never deleted; a pair is undone with a reason, never removed.
const S = require('./services');

const { AppError, audit, id, bad, notFound, conflict, now, today, addDays, reqDate } = S;
const FIN = ['ACCOUNTANT', 'CFO'], SEE = ['ACCOUNTANT', 'CFO', 'ADMIN'];
const canSee = (u) => { if (!u || !SEE.includes(u.role)) throw new AppError(403, 'Accounts access only'); };
const finOnly = (u) => { if (!u || !FIN.includes(u.role)) throw new AppError(403, 'Accounts access only'); };
const sar = (h) => (h / 100).toFixed(2);
const str = (v, n) => String(v ?? '').trim().slice(0, n);
const daysBetween = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000);
const monthEnd = (m) => { const [y, mo] = m.split('-').map(Number); return `${m}-${String(new Date(Date.UTC(y, mo, 0)).getUTCDate()).padStart(2, '0')}`; };

// ───────────────────────── transfers between our accounts ─────────────────────────
/** A line that is one side of a live transfer (for WHERE clauses on bank_lines l). */
const TRANSFER_SQL = `EXISTS (SELECT 1 FROM bank_transfers t WHERE (t.out_line_id=l.id OR t.in_line_id=l.id) AND t.undone_at IS NULL)`;
/** A line nothing has been done with: not voided, set aside, booked, matched to a payment or a customer, or paired. */
const FREE_SQL = `l.void_at IS NULL AND l.aside_at IS NULL AND NOT ${TRANSFER_SQL}
  AND NOT EXISTS (SELECT 1 FROM gl_bank_posts g WHERE g.line_id=l.id)
  AND NOT EXISTS (SELECT 1 FROM bank_matches m WHERE m.line_id=l.id AND m.undone_at IS NULL)
  AND NOT EXISTS (SELECT 1 FROM cust_receipts r WHERE r.bank_line_id=l.id AND r.status='POSTED')`;
const FREE_SELECT = `SELECT l.id, l.code, l.account_id, a.name AS account_name, l.txn_date, l.description, l.reference, l.beneficiary, l.amount_h, l.direction
  FROM bank_lines l JOIN bank_accounts a ON a.id=l.account_id WHERE ${FREE_SQL}`;
const NEAR = 3;        // days apart the two sides of one transfer can be dated (a transfer late on Thursday shows on Saturday)
const BY_HAND = 7;     // days apart still suggested on the line
// Words a bank writes when the money went to another account of the same customer. Only the amount and the day pair two lines; the words say the line may be one side.
const TRANSFER_WORDS = ['own account transfer', 'own acct transfer', 'internal accounts transfer', 'internal transfer', 'transfer between accounts', 'account to account', 'a/c to a/c',
  'تحويل بين حسابات', 'تحويل حسابات', 'تحويل داخلي', 'تحويل لحساب'];
const textOf = (l) => `${l.description} ${l.reference || ''} ${l.beneficiary || ''}`.toLowerCase().replace(/\s+/g, ' ');
const saysTransfer = (l) => { const t = textOf(l); return TRANSFER_WORDS.some((w) => t.includes(w)); };
/** The bank's own references in a line: words of 10 or more letters and digits with at least one digit (TBC2612030035431, SD8744101…). Amounts and dates are not references. */
const refsOf = (l) => new Set((textOf(l).toUpperCase().match(/[A-Z0-9]{10,30}/g) || []).filter((t) => /\d/.test(t) && /[A-Z]/.test(t)));
const closedMonth = (db, accountId, date) => !!db.prepare('SELECT 1 FROM bank_closings WHERE account_id=? AND month=? AND reopened_at IS NULL').get(accountId, date.slice(0, 7));

/** The other side a free line could have: free lines of the other direction in another account, same amount, within `days`. */
function candidates(db, l, days = NEAR) {
  return db.prepare(`${FREE_SELECT} AND l.direction=? AND l.account_id<>? AND l.amount_h=? AND l.txn_date BETWEEN ? AND ? ORDER BY l.txn_date, l.id`)
    .all(l.direction === 'DEBIT' ? 'CREDIT' : 'DEBIT', l.account_id, l.amount_h, addDays(l.txn_date, -days), addDays(l.txn_date, days));
}
/** Pairs that can be made without anyone: [{ out, in, how }]. A line that could be either of two is left for a person. */
function findTransfers(db) {
  const out = [], taken = new Set();
  // only what came in the last year: older lines were dealt with by hand when there was no pairing
  for (const d of db.prepare(`${FREE_SELECT} AND l.direction='DEBIT' AND l.txn_date>=? ORDER BY l.txn_date, l.id`).all(addDays(today(), -366))) {
    if (closedMonth(db, d.account_id, d.txn_date)) continue;
    const list = candidates(db, d).filter((c) => !taken.has(c.id) && !closedMonth(db, c.account_id, c.txn_date));
    if (!list.length) continue;
    const refs = refsOf(d);
    const byRef = list.filter((c) => { const cr = refsOf(c); for (const r of refs) if (cr.has(r)) return true; return false; });
    let pick = null, how = null;
    if (byRef.length) { pick = byRef.sort((a, b) => Math.abs(daysBetween(a.txn_date, d.txn_date)) - Math.abs(daysBetween(b.txn_date, d.txn_date)))[0]; how = 'REFERENCE'; }
    else if (saysTransfer(d)) { const words = list.filter(saysTransfer); if (words.length === 1) { pick = words[0]; how = 'AMOUNT'; } }
    if (!pick) continue;
    taken.add(pick.id);
    out.push({ out: d, in: pick, how });
  }
  return out;
}
function insertPair(db, user, o, i, how) {
  const tid = Number(db.prepare('INSERT INTO bank_transfers (out_line_id, in_line_id, amount_h, how, made_by, made_at) VALUES (?,?,?,?,?,?)').run(o.id, i.id, o.amount_h, how, user ? user.id : null, now()).lastInsertRowid);
  const why = how === 'REFERENCE' ? 'same bank reference' : how === 'AMOUNT' ? 'same amount and day, the bank calls both a transfer' : 'paired by hand';
  const msg = `Transfer between our accounts: SAR ${sar(o.amount_h)} from ${o.account_name} (${o.code}, ${o.txn_date}) to ${i.account_name} (${i.code}, ${i.txn_date}) — ${why}`;
  audit(db, user, 'BANK_TRANSFER_PAIRED', 'bank_line', o.id, msg);
  audit(db, user, 'BANK_TRANSFER_PAIRED', 'bank_line', i.id, msg);
  return tid;
}
/** Pairs every transfer the statements explain. Run after each import and from the Bank Statement screen. Returns how many pairs were made. */
function linkTransfers(db, user = null) {
  return db.tx(() => { let n = 0; for (const p of findTransfers(db)) { insertPair(db, user, p.out, p.in, p.how); n++; } return n; });
}
/** body: { out_line_id, in_line_id }: a person pairs two lines. Both must be free, in different accounts, of the same amount. */
function pairByHand(db, user, body = {}) {
  finOnly(user);
  return db.tx(() => {
    const free = (lineId, what) => {
      const l = db.prepare('SELECT * FROM bank_lines WHERE id=?').get(id(lineId, what));
      if (!l || l.void_at) throw notFound('Bank line not found');
      const f = db.prepare(`${FREE_SELECT} AND l.id=?`).get(l.id);
      if (!f) throw conflict(`${l.code} is already matched, booked, set aside or paired. Undo that first.`);
      if (closedMonth(db, f.account_id, f.txn_date)) throw conflict(`The month of ${l.code} is closed. The CFO must reopen it first.`);
      return f;
    };
    const o = free(body.out_line_id, 'money out'), i = free(body.in_line_id, 'money in');
    if (o.direction !== 'DEBIT' || i.direction !== 'CREDIT') throw bad('A transfer is money out of one account and the same money into another');
    if (o.account_id === i.account_id) throw bad('Both lines are in the same bank account');
    if (o.amount_h !== i.amount_h) throw conflict(`The amounts differ: SAR ${sar(o.amount_h)} out and SAR ${sar(i.amount_h)} in`);
    if (Math.abs(daysBetween(o.txn_date, i.txn_date)) > 31) throw conflict('The two lines are more than a month apart');
    return { id: insertPair(db, user, o, i, 'HAND') };
  });
}
function undoTransfer(db, user, transferId, body = {}) {
  finOnly(user);
  return db.tx(() => {
    const t = db.prepare(`SELECT t.*, o.code AS out_code, o.account_id AS out_acc, o.txn_date AS out_date, i.code AS in_code, i.account_id AS in_acc, i.txn_date AS in_date
      FROM bank_transfers t JOIN bank_lines o ON o.id=t.out_line_id JOIN bank_lines i ON i.id=t.in_line_id WHERE t.id=?`).get(id(transferId, 'transfer'));
    if (!t) throw notFound('Transfer not found');
    if (t.undone_at) throw conflict('This pairing is already undone');
    if (closedMonth(db, t.out_acc, t.out_date) || closedMonth(db, t.in_acc, t.in_date)) throw conflict('A month of this transfer is closed. The CFO must reopen it first.');
    const reason = str(body.reason, 300);
    if (!reason) throw bad('Say why the two lines are not one transfer');
    db.prepare('UPDATE bank_transfers SET undone_by=?, undone_at=?, undo_reason=? WHERE id=?').run(user.id, now(), reason, t.id);
    for (const lid of [t.out_line_id, t.in_line_id]) audit(db, user, 'BANK_TRANSFER_UNDONE', 'bank_line', lid, `Pairing of ${t.out_code} and ${t.in_code} (SAR ${sar(t.amount_h)}) undone: ${reason}`);
    return { id: t.id };
  });
}
const TR_SELECT = `SELECT t.id, t.amount_h, t.how, t.made_at, t.undone_at, t.undo_reason, u.name AS made_by_name, x.name AS undone_by_name,
    o.id AS out_id, o.code AS out_code, o.txn_date AS out_date, o.account_id AS out_account_id, oa.name AS out_account, o.description AS out_description,
    i.id AS in_id, i.code AS in_code, i.txn_date AS in_date, i.account_id AS in_account_id, ia.name AS in_account, i.description AS in_description
  FROM bank_transfers t JOIN bank_lines o ON o.id=t.out_line_id JOIN bank_accounts oa ON oa.id=o.account_id JOIN bank_lines i ON i.id=t.in_line_id JOIN bank_accounts ia ON ia.id=i.account_id
  LEFT JOIN users u ON u.id=t.made_by LEFT JOIN users x ON x.id=t.undone_by`;
/** The live pairing a line is part of, with the other side, or null. */
function transferOf(db, lineId) {
  const t = db.prepare(`${TR_SELECT} WHERE (t.out_line_id=? OR t.in_line_id=?) AND t.undone_at IS NULL`).get(lineId, lineId);
  if (!t) return null;
  const outSide = t.out_id === lineId;
  return { id: t.id, amount_h: t.amount_h, how: t.how, made_at: t.made_at, made_by_name: t.made_by_name, side: outSide ? 'OUT' : 'IN',
    other: outSide ? { id: t.in_id, code: t.in_code, txn_date: t.in_date, account_id: t.in_account_id, account_name: t.in_account, description: t.in_description }
      : { id: t.out_id, code: t.out_code, txn_date: t.out_date, account_id: t.out_account_id, account_name: t.out_account, description: t.out_description } };
}
/** The pairs of a period (both sides shown), newest first. */
function listTransfers(db, user, { account_id, from, to } = {}) {
  canSee(user);
  const w = ['t.undone_at IS NULL'], p = [];
  if (account_id) { w.push('(o.account_id=? OR i.account_id=?)'); p.push(id(account_id, 'bank account'), id(account_id, 'bank account')); }
  if (from) { w.push('o.txn_date>=?'); p.push(reqDate(from, 'from')); }
  if (to) { w.push('o.txn_date<=?'); p.push(reqDate(to, 'to')); }
  const rows = db.prepare(`${TR_SELECT} WHERE ${w.join(' AND ')} ORDER BY o.txn_date DESC, t.id DESC LIMIT 500`).all(...p);
  return { rows, total_h: rows.reduce((a, t) => a + t.amount_h, 0) };
}
/** Suggestions for a free line: the lines in our other accounts that could be the other side of the same transfer. */
function suggestTransfers(db, l) {
  if (!db.prepare(`SELECT 1 FROM bank_lines l WHERE l.id=? AND ${FREE_SQL}`).get(l.id)) return [];
  const refs = refsOf(l), says = saysTransfer(l);
  return candidates(db, l, BY_HAND).map((c) => {
    const reasons = ['Same amount'];
    let score = 50;
    const cr = refsOf(c); let sameRef = false; for (const r of refs) if (cr.has(r)) sameRef = true;
    if (sameRef) { score += 40; reasons.push('Same bank reference'); }
    const dd = Math.abs(daysBetween(c.txn_date, l.txn_date));
    if (dd <= 1) { score += 25; reasons.push('Same day'); } else if (dd <= NEAR) { score += 15; reasons.push('Date close'); } else { score += 5; reasons.push('Date near'); }
    if (says && saysTransfer(c)) { score += 15; reasons.push('The bank calls both a transfer'); }
    return { kind: 'TRANSFER', score, reasons, matchable: true, amount_h: c.amount_h, days_apart: dd, date: c.txn_date, line_id: c.id, code: c.code, account_id: c.account_id, account_name: c.account_name, description: c.description, direction: c.direction };
  });
}
/** The books: one entry per pair, money from the one bank account into the other, on the day it left. */
function glEntries(ctx) {
  for (const t of ctx.db.prepare(`SELECT t.id, t.amount_h, o.txn_date, o.code, o.account_id AS out_acc, oa.name AS out_name, i.code AS in_code, i.account_id AS in_acc, ia.name AS in_name
      FROM bank_transfers t JOIN bank_lines o ON o.id=t.out_line_id JOIN bank_accounts oa ON oa.id=o.account_id JOIN bank_lines i ON i.id=t.in_line_id JOIN bank_accounts ia ON ia.id=i.account_id
      WHERE t.undone_at IS NULL AND o.void_at IS NULL AND i.void_at IS NULL`).all()) {
    ctx.add({ source: `BT:${t.id}`, date: t.txn_date, ref: t.code, memo: `Transfer between our bank accounts: ${t.out_name} → ${t.in_name} (${t.code}, ${t.in_code})`,
      lines: [{ a: ctx.acc(`BANK:${t.in_acc}`), v: t.amount_h }, { a: ctx.acc(`BANK:${t.out_acc}`), v: -t.amount_h }] });
  }
}

// ───────────────────────── card machine settlements on the statement ─────────────────────────
const POS_KEY = /(\d{6,})_(\d{6,})_(\d{6})(?!\d)/;                 // <merchant>_<machine>_<ddmmyy>
const POS_CREDIT = /^POS MD_(\d+)_/i;                             // the money of one machine's day
const POS_FEE = /^POS MD_MR_FEE_(\d+)/i, POS_VAT = /^POS MD_VAT_(\d+)/i;
const TAIL_CREDIT = /([A-Za-z]+)_([\d.]+)_([\d.]+)_TX_(\d+)/;        // <scheme>_<vat>_<fee>_TX_<count>
const TAIL_FEE = /([A-Za-z]+)_([\d.]+)_TX_(\d+)/;                   // <scheme>_<gross>_TX_<count>
const dayOf = (ddmmyy) => `20${ddmmyy.slice(4)}-${ddmmyy.slice(2, 4)}-${ddmmyy.slice(0, 2)}`;
const halalas = (s) => Math.round(Number(s) * 100);
const HIGH_FEE_BP = 120;   // a fee above 1.2% of the settlement is pointed out (ANB takes 0.80% + VAT on Mada)
/** Reads one statement line. { kind: 'CREDIT'|'FEE'|'VAT', terminal, day, gross_h, tx, says_fee_h?, says_vat_h? } or null when it is not a card machine line. */
function readPos(l) {
  const d = l.description || '', k = POS_KEY.exec(d);
  if (!k) return null;
  const base = { terminal: k[2], day: dayOf(k[3]), merchant: k[1] };
  if (POS_FEE.test(d) || POS_VAT.test(d)) {
    if (l.direction !== 'DEBIT') return null;
    const t = TAIL_FEE.exec(d.slice(d.indexOf(k[0]) + k[0].length));
    return { ...base, kind: POS_FEE.test(d) ? 'FEE' : 'VAT', gross_h: t ? halalas(t[2]) : null, tx: t ? Number(t[3]) : null, scheme: t?.[1] || null };
  }
  if (POS_CREDIT.test(d) && l.direction === 'CREDIT') {
    const t = TAIL_CREDIT.exec(d.slice(d.indexOf(k[0]) + k[0].length));
    return { ...base, kind: 'CREDIT', gross_h: l.amount_h, tx: t ? Number(t[4]) : null, says_vat_h: t ? halalas(t[2]) : null, says_fee_h: t ? halalas(t[3]) : null, scheme: t?.[1] || null };
  }
  return null;
}
/**
 * Till Sales > Card machines > Bank statement: for each machine and day on the statement, the settlement credit with its fee and
 * VAT lines, against the bank's report (the settlements of the business day before, 04:00 to 04:00). q: { from, to, branch, month }.
 */
function cardCheck(db, user, q = {}) {
  canSee(user);
  const CM = require('./cardmachines');
  const last = db.prepare("SELECT MAX(l.txn_date) AS d FROM bank_lines l WHERE l.void_at IS NULL AND l.description LIKE 'POS MD%'").get().d;
  const accounts = db.prepare(`SELECT a.id, a.name, MAX(l.txn_date) AS last FROM bank_accounts a JOIN bank_lines l ON l.account_id=a.id AND l.void_at IS NULL WHERE l.description LIKE 'POS MD%' GROUP BY a.id, a.name`).all();
  if (!last) return { empty: true, from: null, to: null, rows: [], missing: [], totals: null, month: null, branches: CM.internal.branchList(db) };
  let from, to;
  if (q.month) { if (!/^20\d{2}-(0[1-9]|1[0-2])$/.test(q.month)) throw bad('Invalid month'); from = `${q.month}-01`; to = monthEnd(q.month); }
  else { to = q.to ? reqDate(q.to, 'to') : last; from = q.from ? reqDate(q.from, 'from') : addDays(to, -6); }
  if (from > to) throw bad('The period ends before it starts');
  const lw = str(q.branch, 64) || null;
  const all_branches = CM.internal.branchList(db), byId = new Map(all_branches.map((b) => [b.lw_id, b])), pl = CM.internal.places(db);
  const place = (terminal, day) => { const p = CM.internal.placeOn(pl.get(terminal), day); return p?.lw_branch && byId.has(p.lw_branch) ? { lw_branch: p.lw_branch, branch_name: byId.get(p.lw_branch).branch_name || byId.get(p.lw_branch).name_en } : { lw_branch: null, branch_name: null, unused: !!p }; };
  // the statement: the three kinds of line, put together by machine, day, gross amount and number of payments
  const bundles = new Map(), stray = [];
  const key = (p) => `${p.terminal}|${p.day}|${p.gross_h}|${p.tx ?? ''}`;
  for (const l of db.prepare(`SELECT l.id, l.code, l.account_id, l.txn_date, l.description, l.amount_h, l.direction, l.kept_duplicate FROM bank_lines l
      WHERE l.void_at IS NULL AND l.description LIKE 'POS MD%' AND l.txn_date BETWEEN ? AND ? ORDER BY l.txn_date, l.id`).all(from, addDays(to, 2))) {
    const p = readPos(l);
    if (!p) { stray.push({ id: l.id, code: l.code, txn_date: l.txn_date, description: l.description, amount_h: l.amount_h, direction: l.direction }); continue; }
    if (p.day < from || p.day > to) continue;
    const k = key(p);
    if (!bundles.has(k)) bundles.set(k, { terminal: p.terminal, day: p.day, gross_h: p.gross_h, tx: p.tx, scheme: p.scheme, credits: [], fees: [], vats: [], says_fee_h: null, says_vat_h: null });
    const b = bundles.get(k);
    if (p.kind === 'CREDIT') { b.credits.push(l); b.says_fee_h = p.says_fee_h; b.says_vat_h = p.says_vat_h; } else if (p.kind === 'FEE') b.fees.push(l); else b.vats.push(l);
  }
  // the bank's report: what each machine settled on the business day before the statement's day
  const report = new Map();
  for (const r of db.prepare(`SELECT terminal_no, business_date, SUM(b_net_h) AS net_h, SUM(b_sales_n) AS n, COUNT(*) AS settlements FROM card_settlements
      WHERE provider='ANB' AND business_date BETWEEN ? AND ? GROUP BY terminal_no, business_date`).all(addDays(from, -1), addDays(to, -1))) report.set(`${r.terminal_no}|${addDays(r.business_date, 1)}`, r);
  const reportDays = db.prepare("SELECT MIN(business_date) AS first, MAX(business_date) AS last FROM card_settlements WHERE provider='ANB'").get();
  const inReport = (day) => reportDays.first && addDays(day, -1) >= reportDays.first && addDays(day, -1) <= reportDays.last;
  const sum = (list) => list.reduce((a, l) => a + l.amount_h, 0);
  const rows = [], seen = new Set();
  for (const b of bundles.values()) {
    const k = `${b.terminal}|${b.day}`; seen.add(k);
    const rep = report.get(k) || null, where = place(b.terminal, addDays(b.day, -1));
    if (lw && where.lw_branch !== lw) continue;
    const credit_h = sum(b.credits), fee_h = sum(b.fees), vat_h = sum(b.vats);
    const problems = [];
    if (!b.credits.length) problems.push('NO_CREDIT');                                   // the bank took a fee but no settlement is on the statement
    if (b.credits.length > 1 || b.fees.length > 1 || b.vats.length > 1) problems.push('DOUBLE');   // a repeated line the CFO let in
    if (b.credits.length && !b.fees.length) problems.push('NO_FEE');
    if (b.credits.length && !b.vats.length) problems.push('NO_VAT');
    if (b.credits.length && b.says_fee_h != null && b.fees.length && fee_h !== b.says_fee_h) problems.push('FEE_DIFFERS');   // the settlement line says another fee than the bank took
    if (b.credits.length && fee_h && b.gross_h && Math.round((fee_h * 10000) / b.gross_h) > HIGH_FEE_BP) problems.push('HIGH_FEE');
    if (b.credits.length) { if (!rep) problems.push(inReport(b.day) ? 'NOT_IN_REPORT' : 'NO_REPORT'); else if (rep.net_h !== credit_h) problems.push('REPORT_DIFFERS'); }
    rows.push({ terminal_no: b.terminal, day: b.day, business_date: addDays(b.day, -1), ...where, scheme: b.scheme, tx: b.tx, gross_h: b.gross_h, credit_h, fee_h, vat_h, net_h: credit_h - fee_h - vat_h,
      fee_bp: b.gross_h && fee_h ? Math.round((fee_h * 10000) / b.gross_h) : null, report_h: rep ? rep.net_h : null, report_n: rep ? rep.n : null, report_settlements: rep ? rep.settlements : 0,
      lines: [...b.credits, ...b.fees, ...b.vats].map((l) => ({ id: l.id, code: l.code, txn_date: l.txn_date, amount_h: l.amount_h, direction: l.direction, kept_duplicate: !!l.kept_duplicate })),
      problems, ok: !problems.length });
  }
  // settlements in the report whose money is not on the statement, where the statement runs past the day it should have come
  const statementEnd = accounts.map((a) => a.last).sort().pop() || '';
  const missing = [];
  for (const [k, r] of report) {
    if (seen.has(k) || !r.net_h) continue;
    const day = k.split('|')[1];
    if (day > statementEnd) continue;
    const where = place(r.terminal_no, r.business_date);
    if (lw && where.lw_branch !== lw) continue;
    missing.push({ terminal_no: r.terminal_no, day, business_date: r.business_date, ...where, report_h: r.net_h, report_n: r.n, report_settlements: r.settlements });
  }
  rows.sort((a, b) => (a.day < b.day ? 1 : a.day > b.day ? -1 : a.terminal_no.localeCompare(b.terminal_no)));
  missing.sort((a, b) => (a.day < b.day ? 1 : a.day > b.day ? -1 : a.terminal_no.localeCompare(b.terminal_no)));
  const withCredit = rows.filter((r) => r.credit_h);
  const totals = { settlements: withCredit.length, gross_h: sum(withCredit.map((r) => ({ amount_h: r.credit_h }))), fee_h: sum(rows.map((r) => ({ amount_h: r.fee_h }))), vat_h: sum(rows.map((r) => ({ amount_h: r.vat_h }))),
    report_h: sum(withCredit.filter((r) => r.report_h != null).map((r) => ({ amount_h: r.report_h }))), problems: rows.filter((r) => !r.ok).length, missing: missing.length, missing_h: sum(missing.map((r) => ({ amount_h: r.report_h }))) };
  totals.net_h = totals.gross_h - totals.fee_h - totals.vat_h;
  // the fees of the period by machine, for the provider's fee invoice
  const byMachine = new Map();
  for (const r of rows) { const m = byMachine.get(r.terminal_no) || { terminal_no: r.terminal_no, branch_name: r.branch_name, days: 0, gross_h: 0, fee_h: 0, vat_h: 0 }; m.days += r.credit_h ? 1 : 0; m.gross_h += r.credit_h; m.fee_h += r.fee_h; m.vat_h += r.vat_h; byMachine.set(r.terminal_no, m); }
  const machines = [...byMachine.values()].sort((a, b) => (a.branch_name || 'zz').localeCompare(b.branch_name || 'zz') || a.terminal_no.localeCompare(b.terminal_no));
  const invoice = q.month ? feeInvoice(db, q.month) : null;
  if (invoice) invoice.compare = compareInvoice(invoice, rows);
  return { from, to, month: q.month || null, branch: lw, accounts, rows: rows.slice(0, 2500), more: Math.max(0, rows.length - 2500), missing: missing.slice(0, 500), stray: stray.slice(0, 50), totals, machines, invoice,
    report: reportDays.first ? { first: reportDays.first, last: reportDays.last } : null, branches: all_branches, can: { invoice: FIN.includes(user.role) } };
}
// ───────────────────────── the bank's monthly fee invoice ─────────────────────────
// ANB issues one tax invoice a month (seen 29 Dec 2026: invoice 28022195 of 9 Dec for November). It has one line "RECONSS_CON" per day with
// the card machine fees the bank took that day, and its other charges (wage file uploads, SARIE transfers…), each with its VAT. The PDF is
// read in the browser (pdf.js) into rows of text; here the rows become lines, kept per month, and each day's card fee is compared with the
// fee and VAT lines on the statement. Totals can also be typed in when there is no file.
const invKey = (m) => `bank.fee_invoice.${m}`;
const AMOUNT = /([\d,]+(?:\.\d{1,2})?)\s*SAR/g;
const DATE = /20\d{2}-\d{2}-\d{2}/g;
const CARD_WORDS = /RECONSS|POS\b|CARD|MADA|MERCHANT|نقاط البيع|مدى/i;
const SKIP_DESC = /^(Standard|Rated|Zero|Exempt|SAR)$|TAX INVOICE|DESCRIPTION|UNIT PRICE|SUPPLY|QUANTITY|CATEGORY|TOTAL|Page \d+ of/i;
const toH = (s) => Math.round(Number(String(s).replace(/,/g, '')) * 100);
/** rows: the text rows of the invoice, top to bottom. → { number, issue_date, buyer_vat, lines: [{ day, description, kind, net_h, vat_h, total_h }], problems }. */
function readFeeInvoice(rows) {
  const list = (Array.isArray(rows) ? rows : []).map((r) => String(r ?? '').replace(/\s+/g, ' ').trim()).filter(Boolean).slice(0, 4000);
  const lines = [], problems = [];
  let number = null, issue_date = null, buyer_vat = null, vatRows = 0, firstItem = -1;
  list.forEach((row, i) => {
    const m = /(?:^|\s)(\d{1,3}) (20\d{2}-\d{2}-\d{2}) (20\d{2}-\d{2}-\d{2}) /.exec(row);
    if (!m) {
      if (firstItem < 0) {
        if (/invoice number/i.test(row) || /رقم الفاتورة/.test(row)) { const d = (row + ' ' + (list[i + 1] || '')).match(/\b\d{6,12}\b/); if (d && !number) number = d[0]; }
        else if (!number && /^\d{6,12}$/.test(row)) number = row;
        if (/invoice issue date/i.test(row) || /تاريخ إصدار/.test(row)) { const d = (row + ' ' + (list[i + 1] || '') + ' ' + (list[i - 1] || '')).match(/20\d{2}-\d{2}-\d{2}/); if (d && !issue_date) issue_date = d[0]; }
        if (/VAT Number/i.test(row)) { vatRows++; if (vatRows === 2) buyer_vat = (row.match(/\b3\d{14}\b/) || [null])[0]; }
      }
      return;
    }
    if (firstItem < 0) firstItem = i;
    const amounts = [...row.slice(m.index).matchAll(AMOUNT)].map((x) => x[1]);
    if (amounts.length < 5) { problems.push(`Row ${m[1]}: could not read the amounts`); return; }
    const [net, taxable, vat, total] = amounts.length >= 6 ? [amounts[2], amounts[3], amounts[4], amounts[5]] : [amounts[1], amounts[2], amounts[3], amounts[4]];
    // the description is in the same row before the number (pdf.js) or in the row(s) above (a text export)
    let description = row.slice(0, m.index).replace(/[\u0600-\u06FF\u200e\u200f]+/g, '').trim();
    if (!/[A-Za-z]{3,}/.test(description) || SKIP_DESC.test(description)) description = '';
    for (let j = i - 1; description === '' && j >= Math.max(0, i - 6); j--) {
      const t = list[j].replace(/[\u0600-\u06FF\u200e\u200f]+/g, '').replace(/[|/]+$/, '').trim();
      if (!/[A-Za-z]{3,}/.test(t) || SKIP_DESC.test(t) || /SAR/.test(t) || /^\d/.test(t)) continue;
      description = t.slice(0, 80); break;
    }
    lines.push({ no: Number(m[1]), day: m[2], description: description || 'Bank charge', kind: CARD_WORDS.test(description) ? 'CARD' : 'OTHER', net_h: toH(taxable || net), vat_h: toH(vat), total_h: toH(total) });
    void net;
  });
  if (!lines.length) problems.push('No invoice lines were found in this file. Is it the bank’s tax invoice?');
  return { number, issue_date, buyer_vat, lines, problems };
}
function feeInvoice(db, month) {
  const GL = require('./ledger');
  const raw = GL.internal.meta(db, invKey(month));
  if (!raw) return null;
  try { return JSON.parse(raw); } catch { return null; }
}
/**
 * body: { month, rows? (the PDF's text rows), fee?, vat?, number?, note?, confirm? }. With rows the invoice is read; without, its totals are typed in
 * (SAR). Nothing is saved until confirm is true. Empty fee and vat, and no rows, clears the month.
 */
function saveFeeInvoice(db, user, body = {}) {
  finOnly(user);
  const GL = require('./ledger');
  const month = str(body.month, 7);
  if (!/^20\d{2}-(0[1-9]|1[0-2])$/.test(month)) throw bad('Invalid month');
  let invoice;
  if (Array.isArray(body.rows)) {
    const r = readFeeInvoice(body.rows);
    const inMonth = r.lines.filter((l) => l.day.slice(0, 7) === month), card = inMonth.filter((l) => l.kind === 'CARD'), other = inMonth.filter((l) => l.kind !== 'CARD');
    if (r.lines.length && !inMonth.length) r.problems.push(`The invoice's lines are dated ${r.lines[0].day.slice(0, 7)}, not ${month}. Choose that month.`);
    invoice = { number: r.number, issue_date: r.issue_date, buyer_vat: r.buyer_vat, fee_h: card.reduce((a, l) => a + l.net_h, 0), vat_h: card.reduce((a, l) => a + l.vat_h, 0),
      other_h: other.reduce((a, l) => a + l.net_h, 0), other_vat_h: other.reduce((a, l) => a + l.vat_h, 0), lines: inMonth, elsewhere: r.lines.length - inMonth.length, problems: r.problems, from_file: true };
    if (body.confirm !== true) return { saved: false, invoice };
    if (r.problems.length) throw bad(r.problems[0]);
  } else {
    const num = (v, what) => { const s = String(v ?? '').trim().replace(/,/g, ''); if (!s) return 0; if (!/^\d{1,9}(\.\d{1,2})?$/.test(s)) throw bad(`Enter the ${what} as a number, such as 1250.50`); return Math.round(Number(s) * 100); };
    const fee_h = num(body.fee, 'fee'), vat_h = num(body.vat, 'VAT');
    if (!fee_h && !vat_h) { GL.internal.setMeta(db, invKey(month), ''); audit(db, user, 'CARD_FEE_INVOICE', 'bank', null, `Card machine fee invoice for ${month} removed`); return { saved: true, invoice: null }; }
    invoice = { number: str(body.number, 60) || null, issue_date: null, buyer_vat: null, fee_h, vat_h, other_h: 0, other_vat_h: 0, lines: [], elsewhere: 0, problems: [], from_file: false, note: str(body.note, 200) };
  }
  invoice.by_name = user.name; invoice.at = now();
  GL.internal.setMeta(db, invKey(month), JSON.stringify(invoice));
  audit(db, user, 'CARD_FEE_INVOICE', 'bank', null, `Bank fee invoice for ${month}${invoice.number ? ` (${invoice.number})` : ''}: card machine fees SAR ${sar(invoice.fee_h)} + VAT ${sar(invoice.vat_h)}${invoice.from_file ? `, ${invoice.lines.length} line(s) read from the file` : ', typed in'}`);
  return { saved: true, invoice };
}
/** The invoice of a month against the statement's fee and VAT lines, day by day (rows: cardCheck's rows of that month). */
function compareInvoice(invoice, rows) {
  const bank = new Map();
  for (const r of rows) { const d = bank.get(r.day) || { fee_h: 0, vat_h: 0 }; d.fee_h += r.fee_h; d.vat_h += r.vat_h; bank.set(r.day, d); }
  const inv = new Map();
  for (const l of invoice.lines.filter((l) => l.kind === 'CARD')) { const d = inv.get(l.day) || { fee_h: 0, vat_h: 0 }; d.fee_h += l.net_h; d.vat_h += l.vat_h; inv.set(l.day, d); }
  const days = [...new Set([...bank.keys(), ...inv.keys()])].sort().map((day) => {
    const b = bank.get(day) || { fee_h: 0, vat_h: 0 }, i = inv.get(day) || null;
    return { day, bank_fee_h: b.fee_h, bank_vat_h: b.vat_h, invoice_fee_h: i ? i.fee_h : null, invoice_vat_h: i ? i.vat_h : null, diff_h: (i ? i.fee_h : 0) - b.fee_h, diff_vat_h: (i ? i.vat_h : 0) - b.vat_h,
      state: !i && b.fee_h ? 'NOT_INVOICED' : i && !b.fee_h ? 'NOT_ON_STATEMENT' : i && (i.fee_h !== b.fee_h || i.vat_h !== b.vat_h) ? 'DIFFERS' : 'SAME' };
  });
  const bankFee = [...bank.values()].reduce((a, d) => a + d.fee_h, 0), bankVat = [...bank.values()].reduce((a, d) => a + d.vat_h, 0);
  return { days: invoice.lines.length ? days : [], bank_fee_h: bankFee, bank_vat_h: bankVat, diff_h: invoice.fee_h - bankFee, diff_vat_h: invoice.vat_h - bankVat, different: days.filter((d) => d.state !== 'SAME').length };
}

// ───────────────────────── SADAD payments and the government fees GR recorded ─────────────────────────
const FEE_DAYS = 20;
/** Fees GR recorded, not yet in the books, that a money-out line could be: the same amount, dated near, the SADAD number in the line if it has one. */
function suggestFees(db, l) {
  if (l.direction !== 'DEBIT') return [];
  const text = `${l.description} ${l.reference || ''}`.replace(/\s+/g, ''), out = [];
  for (const f of db.prepare(`SELECT f.id, f.code, f.amount_h, f.fee_date, f.receipt_no, f.description, c.name_en AS category, c.name_ar AS category_ar, b.branch_name
      FROM gr_fees f JOIN expense_categories c ON c.id=f.category_id LEFT JOIN branches b ON b.id=f.branch_id WHERE f.status='RECORDED' AND f.amount_h=? AND f.fee_date BETWEEN ? AND ? ORDER BY f.fee_date DESC LIMIT 50`)
    .all(l.amount_h, addDays(l.txn_date, -FEE_DAYS), addDays(l.txn_date, FEE_DAYS))) {
    const reasons = ['Same amount']; let score = 50;
    const dd = Math.abs(daysBetween(f.fee_date, l.txn_date));
    if (dd <= 1) { score += 25; reasons.push('Same date'); } else if (dd <= 3) { score += 18; reasons.push('Date close'); } else { score += 8; reasons.push('Date near'); }
    const no = String(f.receipt_no || '').replace(/\s+/g, '');
    if (no.length >= 6 && text.includes(no)) { score += 30; reasons.push('SADAD number'); }
    if (/sadad|سداد/i.test(l.description)) { score += 5; reasons.push('A SADAD payment'); }
    out.push({ kind: 'GOV_FEE', score, reasons, matchable: true, amount_h: f.amount_h, days_apart: dd, date: f.fee_date, fee_id: f.id, code: f.code, category: f.category, category_ar: f.category_ar, description: f.description, branch_name: f.branch_name, receipt_no: f.receipt_no });
  }
  return out;
}
/** body: { fee_id }. The fee is posted to the books as paid from this bank account, and the line is finished (it is in the books through the fee). */
function matchFee(db, user, lineId, body = {}) {
  if (!user || user.role !== 'ACCOUNTANT') throw new AppError(403, 'Only accounts can post a fee to the books');
  return db.tx(() => {
    const GOV = require('./gov');
    const l = db.prepare(`${FREE_SELECT} AND l.id=?`).get(id(lineId, 'bank line'));
    if (!l) throw conflict('This bank line is already matched, booked, set aside or paired');
    if (l.direction !== 'DEBIT') throw bad('A government fee is money going out');
    if (closedMonth(db, l.account_id, l.txn_date)) throw conflict('This month of the bank statement is closed. The CFO must reopen it first.');
    const f = db.prepare("SELECT * FROM gr_fees WHERE id=? AND status='RECORDED'").get(id(body.fee_id, 'fee'));
    if (!f) throw notFound('This fee is not waiting to be posted');
    if (f.amount_h !== l.amount_h) throw conflict(`The bank line is SAR ${sar(l.amount_h)} and ${f.code} is SAR ${sar(f.amount_h)}. The amounts must be the same.`);
    const bankGl = db.prepare('SELECT id FROM gl_accounts WHERE sys_key=?').get(`BANK:${l.account_id}`) || { id: require('./ledger').accountFor(db, `BANK:${l.account_id}`) };
    GOV.postFee(db, user, f.id, { account_id: bankGl.id });
    db.prepare("INSERT INTO gl_bank_posts (line_id, kind, account_id, pr_id, fee_id, note, rule_id, by_user, at) VALUES (?,?,?,?,?,?,?,?,?)").run(l.id, 'IGNORE', null, null, f.id, `Government fee ${f.code}: in the books through the fee record`, null, user.id, now());
    audit(db, user, 'BANK_LINE_MATCHED', 'bank_line', l.id, `${l.code} (SAR ${sar(l.amount_h)}, ${l.txn_date}) is government fee ${f.code} — posted as paid from ${l.account_name}`);
    return { fee_id: f.id, code: f.code };
  });
}

module.exports = { TRANSFER_SQL, linkTransfers, findTransfers, pairByHand, undoTransfer, transferOf, listTransfers, suggestTransfers, glEntries,
  cardCheck, saveFeeInvoice, readFeeInvoice, suggestFees, matchFee, internal: { readPos, refsOf, saysTransfer, FREE_SQL, compareInvoice } };
