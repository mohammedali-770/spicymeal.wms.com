'use strict';
// Money Received: for one month and each way customers pay, what was sold, what was kept as fees, what should arrive and what reached the bank.
//
//   • It reads what the other screens brought in and adds no figures of its own: the till closings (sales.js), the card machine files of ANB
//     and Hala (cardmachines.js), Moyasar's transfers (moyasar.js), Locate's invoices (locate.js), cash collection and the bank statements.
//   • Hala, Moyasar, Locate and the cash collector each say exactly what they sent. Such a transfer has reached the bank when a statement
//     line of the same amount is found in the days after it; a line is used once.
//   • ANB does not list its transfers. Its money is the bank lines placed at "card machines": by hand, or by words that are always in them.
//     A line guessed from its text is only a suggestion until someone places it.
//   • A month's money is followed wherever it lands: a Moyasar payment of 30 November counts in November, also when it arrives in December.
//   • Nothing is booked from here, and no bank line is changed.
const S = require('./services');
const GL = require('./ledger');
const CM = require('./cardmachines');
const MOY = require('./moyasar');
const CC = require('./cashcollect');
const { normText } = require('./bank').internal;
const SL = require('./sales');
const { closedDay, defaultGroup } = SL.internal;

const { AppError, bad, notFound, id, audit, now, today, addDays } = S;
const { meta, setMeta, str, sar } = GL.internal;
const READERS = ['ACCOUNTANT', 'CFO', 'ADMIN'], KEEPERS = ['CFO', 'ADMIN'];
const CHANNELS = ['ANB', 'HALA', 'MOYASAR', 'LOCATE', 'CASH'], NONE = 'NONE';
const NAMES = { ANB: 'ANB card machines', HALA: 'Hala', MOYASAR: 'Moyasar', LOCATE: 'Locate', CASH: 'Cash', NONE: 'Not sales money' };
const can = (u, roles) => { if (!u || !roles.includes(u.role)) throw new AppError(403, roles === KEEPERS ? 'Only the CFO or the administrator can do this' : 'Accounts access only'); };
const sum = (list, k) => list.reduce((t, x) => t + (x[k] || 0), 0);
const monthEnd = (m) => new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5)), 0)).toISOString().slice(0, 10);
const ARRIVES = 10;        // days a transfer may take to show on the statement
const LATE = 4;            // a statement that runs this many days past the transfer should have had it
const LOCATE_DAYS = 45;    // Locate's invoice gives its transfers without a day: they are looked for until this long after its month
const SHOWN = 300;

// ───────────────────────── whose money a bank line is ─────────────────────────
// Words that usually say whose money it is. They only make a suggestion: what our bank really writes has to be confirmed by a person.
const HINTS = { MOYASAR: ['moyasar', 'ميسر'], LOCATE: ['locate', 'لوكيت', 'تحديد لنقل الطرود'], HALA: ['hala', 'هلا'], ANB: ['pos', 'mada', 'نقاط البيع', 'مدى'], CASH: ['cash deposit', 'cdm', 'ايداع نقدي'] };
// How ANB itself writes its card machine lines, seen on real statements (December 2026): the money of each settlement as
// "POS MD_<n>_SPICY MEAL <merchant>_<machine>_<ddmmyy> Mada_…", its fee as "POS MD_MR_FEE_<n> …" and the VAT on the fee as
// "POS MD_VAT_<n> …". Such lines are placed by themselves; a person's own words or a line placed by hand still go first.
const BANK_WORDS = [{ words: 'POS MD_MR_FEE', direction: 'DEBIT', channel: 'ANB' }, { words: 'POS MD_VAT', direction: 'DEBIT', channel: 'ANB' }, { words: 'POS MD', direction: 'CREDIT', channel: 'ANB' }]
  .map((w) => ({ ...w, text: normText(w.words) }));
const has = (text, words) => ` ${text} `.includes(` ${words} `);
function hint(text) {
  for (const [channel, list] of Object.entries(HINTS)) for (const w of list) if (has(text, normText(w))) return { channel, words: w };
  return null;
}
const textOf = (l) => normText(`${l.description} ${l.beneficiary || ''} ${l.reference || ''}`);
const rulesOf = (db) => db.prepare('SELECT r.*, u.name AS by_name FROM mr_rules r JOIN users u ON u.id=r.created_by WHERE r.removed_at IS NULL ORDER BY r.id').all();

/** The statement's lines from a day on, each with its channel: placed by hand, else by the longest rule that fits. Money matched to a customer is left out. */
function bankLines(db, from, rules) {
  const ready = rules.map((r) => ({ ...r, text: normText(r.words) })).sort((a, b) => b.text.length - a.text.length);
  return db.prepare(`SELECT l.id, l.code, l.account_id, a.name AS account_name, l.txn_date, l.description, l.beneficiary, l.reference, l.amount_h, l.direction, m.channel AS placed
    FROM bank_lines l JOIN bank_accounts a ON a.id=l.account_id LEFT JOIN mr_lines m ON m.line_id=l.id
    WHERE l.void_at IS NULL AND l.txn_date>=?
      AND NOT EXISTS (SELECT 1 FROM cust_receipts r WHERE r.bank_line_id=l.id AND r.status='POSTED')
      AND NOT ${require('./banklinks').TRANSFER_SQL} ORDER BY l.txn_date, l.id`).all(from).map((l) => {
    const text = textOf(l), rule = l.placed ? null : ready.find((r) => r.direction === l.direction && has(text, r.text)) || null;
    const bank = l.placed || rule ? null : BANK_WORDS.find((r) => r.direction === l.direction && has(text, r.text)) || null;
    const channel = l.placed || rule?.channel || bank?.channel || null;
    return { ...l, channel, rule_id: rule?.id ?? null, bank: !!bank, hint: channel || l.direction === 'DEBIT' ? null : hint(text), payout: null };
  });
}

// ───────────────────────── what each provider sent ─────────────────────────
/** Every transfer from a day on: { channel, key, from, to: the days it can show on the statement, day, amount_h, … }. */
function payouts(db, from) {
  const out = [];
  for (const t of db.prepare(`SELECT t.id, t.settlement_ref, t.settled_on, SUM(p.net_h) AS net_h FROM moy_transfers t JOIN moy_payments p ON p.transfer_id=t.id
    WHERE t.status='SAVED' AND t.settled_on>=? GROUP BY t.id, t.settlement_ref, t.settled_on`).all(from)) {
    out.push({ channel: 'MOYASAR', key: `M${t.id}`, day: t.settled_on, from: t.settled_on, to: addDays(t.settled_on, ARRIVES), amount_h: t.net_h, ref: t.settlement_ref });
  }
  for (const p of db.prepare('SELECT * FROM card_payouts WHERE paid_at>=?').all(from)) {
    const day = p.paid_at.slice(0, 10);
    out.push({ channel: p.provider, key: `H${p.id}`, day, from: day, to: addDays(day, ARRIVES), amount_h: p.amount_h, ref: p.ref });
  }
  for (const i of db.prepare("SELECT i.id, i.period, i.transactions, b.branch_name FROM loc_invoices i JOIN branches b ON b.id=i.branch_id WHERE i.status='SAVED' AND i.period>=?").all(from.slice(0, 7))) {
    JSON.parse(i.transactions || '[]').forEach((t, n) => {
      if (t.type === 'transfer' && t.amount_h > 0) out.push({ channel: 'LOCATE', key: `L${i.id}-${n}`, day: null, from: `${i.period}-01`, to: addDays(monthEnd(i.period), LOCATE_DAYS), amount_h: t.amount_h, ref: t.ref, invoice_id: i.id, period: i.period, branch_name: i.branch_name });
    });
  }
  for (const d of db.prepare('SELECT * FROM cash_deposits WHERE deposit_date>=?').all(from)) {
    out.push({ channel: 'CASH', key: `C${d.id}`, day: d.deposit_date, from: d.deposit_date, to: addDays(d.deposit_date, ARRIVES), amount_h: d.amount_h, ref: d.slip_no, account_id: d.bank_account_id });
  }
  return out.sort((a, b) => (a.from < b.from ? -1 : a.from > b.from ? 1 : a.key < b.key ? -1 : 1));
}
/** Finds each transfer on the statement: lines already known to be the channel's first, then lines nobody placed that do not look like another's.
    A transfer with a day chooses before Locate's, which have none and could take almost any line of the same amount. */
function settle(sent, lines, ends) {
  const by = new Map();
  for (const l of lines) if (l.direction === 'CREDIT') { if (!by.has(l.amount_h)) by.set(l.amount_h, []); by.get(l.amount_h).push(l); }
  const order = [...sent.filter((p) => p.day), ...sent.filter((p) => !p.day)];
  for (const known of [true, false]) for (const p of order) {
    if (p.line) continue;
    const l = (by.get(p.amount_h) || []).find((x) => !x.payout && x.txn_date >= p.from && x.txn_date <= p.to && (!p.account_id || x.account_id === p.account_id)
      && (known ? x.channel === p.channel || x.hint?.channel === p.channel : !x.channel && !x.hint));
    if (l) { p.line = l; l.payout = p; }
  }
  // Only a deposit says which account it went to. Any other transfer may be in the account whose statement is furthest behind (or not here at all).
  const behind = [...ends.values()].map((d) => d || '').sort()[0] || '';
  for (const p of sent) {
    const end = p.account_id ? ends.get(p.account_id) || '' : behind;
    // Locate's transfers have no day, so one is missing only when the statement has run past the last day it could come
    p.state = p.line ? 'AT_BANK' : end >= (p.day ? addDays(p.day, LATE) : p.to) ? 'NOT_SEEN' : 'NO_STATEMENT';
  }
}

// ───────────────────────── the month ─────────────────────────
function tills(db, from, to) {
  const t = { MACHINES: 0, MOYASAR: 0, LOCATE: 0, CASH: 0, closings: 0, first: null, last: null, days: new Map() };
  const cash = [], app = SL.appPaid(db, from, to);
  for (const c of db.prepare(`SELECT c.closing_id, c.business_date, c.tenders, c.cash_system_h, c.cash_counted_h, h.handover_id, h.expected_h FROM lw_closings c JOIN lw_branches l ON l.lw_id=c.lw_branch
    LEFT JOIN cash_handover_closings h ON h.closing_id=c.closing_id WHERE l.ignored=0 AND c.sales_h IS NOT NULL AND c.business_date BETWEEN ? AND ?`).all(from, to)) {
    t.closings++;
    if (!t.first || c.business_date < t.first) t.first = c.business_date;
    if (!t.last || c.business_date > t.last) t.last = c.business_date;
    if (!t.days.has(c.business_date)) t.days.set(c.business_date, { MACHINES: 0, MOYASAR: 0 });
    const day = t.days.get(c.business_date);
    t.CASH += c.cash_system_h ?? c.cash_counted_h ?? 0;
    cash.push({ ...c, cash_h: c.expected_h ?? CC.internal.closingCash(c) });
    for (const x of app.get(c.closing_id) || []) { t.MOYASAR += x.amount_h; day.MOYASAR += x.amount_h; }   // the cashier has no line for it
    for (const x of JSON.parse(c.tenders || '[]')) {
      if (CM.internal.isMachine(x.kind, x.name)) { t.MACHINES += x.amount_h; day.MACHINES += x.amount_h; }
      else if (MOY.internal.isAppPay(x.name)) { t.MOYASAR += x.amount_h; day.MOYASAR += x.amount_h; }
      else if (defaultGroup('pay', x.name, x.kind) === 'Locate') t.LOCATE += x.amount_h;
    }
  }
  return { t, cash };
}

/** The provider against the tills, only over the days both have in full: { from, to, diff_h }, or null. days: Map of business day → halalas. */
function against(t, key, days, first, last) {
  if (!t.first || !first || !last) return null;
  const from = first > t.first ? first : t.first, to = last < t.last ? last : t.last;
  if (from > to) return null;
  const within = ([d]) => d >= from && d <= to;
  return { from, to, diff_h: [...days].filter(within).reduce((a, [, h]) => a + h, 0) - [...t.days].filter(within).reduce((a, [, x]) => a + x[key], 0) };
}

function view(db, user, q = {}) {
  can(user, READERS);
  if (q.month && !/^20\d{2}-(0[1-9]|1[0-2])$/.test(q.month)) throw bad('Invalid month');
  const month = q.month || today().slice(0, 7), from = `${month}-01`, to = monthEnd(month), start = addDays(from, -120);
  const rules = rulesOf(db), lines = bankLines(db, start, rules), sent = payouts(db, start);
  const statements = db.prepare(`SELECT a.id, a.name, a.last4, MAX(l.txn_date) AS last FROM bank_accounts a LEFT JOIN bank_lines l ON l.account_id=a.id AND l.void_at IS NULL WHERE a.active=1 GROUP BY a.id, a.name, a.last4 ORDER BY a.name`).all();
  settle(sent, lines, new Map(statements.map((a) => [a.id, a.last])));
  const paid = new Map(sent.map((p) => [p.key, p])), arrived = (key) => paid.get(key)?.state === 'AT_BANK';
  const { t, cash } = tills(db, from, to);
  // money of a channel that is not one of the transfers it told us about
  const loose = (c) => sum(lines.filter((l) => l.channel === c && l.direction === 'CREDIT' && !l.payout && l.txn_date >= from && l.txn_date <= to), 'amount_h');
  const unseen = (list) => sum(list.filter((p) => p.state !== 'AT_BANK'), 'amount_h');
  const row = (channel, r) => ({ channel, tills_h: null, sold_h: null, fees_h: null, expected_h: null, banked_h: null, up_to: null, ...r, loose_h: channel === 'ANB' ? 0 : loose(channel), left_h: r.expected_h == null ? null : r.expected_h - (r.banked_h || 0) });

  // card machines: a business day settles after midnight, so the month's money is on the statement from the 2nd to the 1st
  const cards = new Map(db.prepare('SELECT provider, SUM(b_net_h) AS net_h, SUM(COALESCE(received_h, b_net_h)) AS received_h FROM card_settlements WHERE business_date BETWEEN ? AND ? GROUP BY provider').all(from, to).map((r) => [r.provider, r]));
  const span = new Map(db.prepare('SELECT provider, MIN(first_at) AS first, MAX(last_at) AS last FROM card_imports GROUP BY provider').all().map((r) => [r.provider, r]));
  const files = new Map([...span].map(([p, r]) => [p, r.last]));
  // the first day of a file is not whole, nor is Hala's last: its payments run through the day, while a bank settlement closes it
  const starts = [...span.values()].map((r) => addDays(closedDay(r.first), 1)).sort(), stops = [...span].map(([p, r]) => addDays(closedDay(r.last), p === 'HALA' ? -1 : 0)).sort();
  const settled = new Map(db.prepare('SELECT business_date AS d, SUM(b_net_h) AS h FROM card_settlements WHERE business_date BETWEEN ? AND ? GROUP BY business_date').all(from, to).map((r) => [r.d, r.h]));
  const own = lines.filter((l) => l.channel === 'ANB' && l.txn_date > from && l.txn_date <= addDays(to, 1));
  const rate = meta(db, 'mr.anb_fee_bp'), fee_bp = rate ? Number(rate) : null, anb = cards.get('ANB');
  // the fee: from the rate when it is known, else the fee lines the bank took (then "should arrive" and "reached" are both after the fee)
  const taken_h = sum(own.filter((l) => l.direction === 'DEBIT'), 'amount_h'), credits_h = sum(own.filter((l) => l.direction === 'CREDIT'), 'amount_h');
  const anbFee = anb && fee_bp !== null ? Math.round((anb.net_h * fee_bp) / 10000) : anb && taken_h ? taken_h : null;
  const rows = [row('ANB', { tills_h: t.MACHINES, sold_h: anb?.net_h ?? null, fees_h: anbFee, expected_h: anb ? anb.net_h - (anbFee || 0) : null,
    banked_h: own.length ? credits_h - (fee_bp !== null ? taken_h : 0) : null, up_to: files.get('ANB') || null, taken_h, fee_bp,
    against: files.has('ANB') ? against(t, 'MACHINES', settled, starts[starts.length - 1], stops[0]) : null })];

  const hala = cards.get('HALA'), hSent = sent.filter((p) => p.channel === 'HALA' && p.day >= from && p.day <= to);
  const held = db.prepare("SELECT balance_h, last_at FROM card_imports WHERE provider='HALA' AND balance_h IS NOT NULL AND last_at<=? ORDER BY last_at DESC, id DESC LIMIT 1").get(`${addDays(to, 1)} 23:59:59`);
  if (hala || hSent.length || files.has('HALA')) rows.push(row('HALA', { sold_h: hala?.net_h ?? null, fees_h: hala ? hala.net_h - hala.received_h : null, expected_h: hala?.received_h ?? null,
    banked_h: hala || hSent.length ? sum(hSent, 'amount_h') - unseen(hSent) : null, up_to: files.get('HALA') || null, unseen_h: unseen(hSent), held_h: held?.balance_h ?? null, held_at: held?.last_at ?? null }));

  const pays = db.prepare(`SELECT p.transfer_id, SUM(p.amount_h - p.service_h) AS sold_h, SUM(p.fee_h + p.fee_vat_h) AS fees_h, SUM(p.net_h) AS net_h FROM moy_payments p JOIN moy_transfers t ON t.id=p.transfer_id
    WHERE t.status='SAVED' AND p.paid_at BETWEEN ? AND ? GROUP BY p.transfer_id`).all(`${from} 00:00`, `${to} 23:59`);
  const lists = db.prepare("SELECT MIN(first_at) AS first, MAX(last_at) AS last FROM moy_transfers WHERE status='SAVED'").get(), app = new Map();
  for (const p of db.prepare(`SELECT p.paid_at, p.amount_h - p.service_h AS h FROM moy_payments p JOIN moy_transfers t ON t.id=p.transfer_id WHERE t.status='SAVED' AND p.type IN ('pay','refund') AND p.paid_at BETWEEN ? AND ?`).all(`${from} 04:00`, `${addDays(to, 1)} 03:59`)) {
    const d = closedDay(p.paid_at); app.set(d, (app.get(d) || 0) + p.h);
  }
  rows.push(row('MOYASAR', { tills_h: t.MOYASAR, up_to: lists.last, against: lists.last ? against(t, 'MOYASAR', app, addDays(closedDay(lists.first), 1), addDays(closedDay(lists.last), -1)) : null,
    ...(pays.length ? { sold_h: sum(pays, 'sold_h'), fees_h: sum(pays, 'fees_h'), expected_h: sum(pays, 'net_h'), banked_h: sum(pays.filter((p) => arrived(`M${p.transfer_id}`)), 'net_h'), unseen_h: sum(pays.filter((p) => !arrived(`M${p.transfer_id}`)), 'net_h') } : {}) }));

  // Locate: only what customers paid in its app goes through it
  const invs = db.prepare("SELECT branch_id, orders_h, online_h, total_h FROM loc_invoices WHERE status='SAVED' AND period=?").all(month), lSent = sent.filter((p) => p.channel === 'LOCATE' && p.period === month);
  const online = invs.reduce((a, i) => a + (i.online_h ?? i.orders_h), 0);
  rows.push(row('LOCATE', { tills_h: t.LOCATE, invoices: invs.length, branches: new Set(invs.map((i) => i.branch_id)).size,
    ...(invs.length ? { sold_h: online, fees_h: sum(invs, 'total_h'), expected_h: online - sum(invs, 'total_h'), banked_h: sum(lSent, 'amount_h') - unseen(lSent), unseen_h: unseen(lSent), not_sent_h: online - sum(invs, 'total_h') - sum(lSent, 'amount_h') } : {}) }));

  // cash: each closing goes to the collector, then into a deposit. What was counted short or over belongs to the handover's last day.
  const hand = new Map(db.prepare(`SELECT h.id, h.deposit_id, h.counted_h - h.expected_h AS diff_h, MAX(c.business_date) AS last FROM cash_handovers h JOIN cash_handover_closings x ON x.handover_id=h.id JOIN lw_closings c ON c.closing_id=x.closing_id
    GROUP BY h.id, h.deposit_id, h.counted_h, h.expected_h HAVING MAX(c.business_date)>=?`).all(from).map((h) => [h.id, h]));
  const at = { branch: 0, collector: 0, deposited: 0, bank: 0 };
  const place = (h) => (!h ? 'branch' : !h.deposit_id ? 'collector' : arrived(`C${h.deposit_id}`) ? 'bank' : 'deposited');
  for (const c of cash) at[place(hand.get(c.handover_id))] += c.cash_h;
  let diff_h = 0;
  for (const h of hand.values()) if (h.last >= from && h.last <= to) { diff_h += h.diff_h; at[place(h)] += h.diff_h; }
  const counted = sum(cash, 'cash_h');
  rows.push(row('CASH', { tills_h: t.CASH, ...(cash.length ? { sold_h: counted, expected_h: counted + diff_h, banked_h: at.bank } : {}), up_to: t.last, diff_h, at_branch_h: at.branch, collector_h: at.collector, unseen_h: at.deposited }));

  const inMonth = (p) => (p.channel === 'LOCATE' ? p.period === month : p.day >= from && p.day <= to) || (p.channel === 'MOYASAR' && pays.some((x) => p.key === `M${x.transfer_id}`));
  // late: the statement has run past the day it should have come
  for (const r of rows) r.late = sent.some((p) => p.channel === r.channel && p.state === 'NOT_SEEN' && inMonth(p));

  const known = rows.filter((r) => r.expected_h !== null), totals = Object.fromEntries(['sold_h', 'fees_h', 'expected_h', 'banked_h', 'left_h'].map((k) => [k, sum(known, k)]));
  const show = (l) => ({ id: l.id, code: l.code, txn_date: l.txn_date, account_name: l.account_name, description: l.description, reference: l.reference, amount_h: l.amount_h, direction: l.direction, channel: l.payout?.channel || l.channel,
    by: l.payout ? 'TRANSFER' : l.placed ? 'HAND' : l.rule_id ? 'WORDS' : l.bank ? 'BANK' : null, hint: l.hint });
  const here = lines.filter((l) => l.txn_date >= from && l.txn_date <= addDays(to, 1)), open = here.filter((l) => l.direction === 'CREDIT' && !l.payout && !l.channel), placed = here.filter((l) => l.payout || l.channel);
  return { month, from, to, rows, totals, tills: { n: t.closings, first: t.first, last: t.last }, statements,
    transfers: sent.filter(inMonth).map(({ line, ...p }) => ({ channel: p.channel, day: p.day, period: p.period || null, branch_name: p.branch_name || null, invoice_id: p.invoice_id || null, amount_h: p.amount_h, ref: p.ref, state: p.state, bank: line ? { date: line.txn_date, account: line.account_name, code: line.code } : null }))
      .sort((a, b) => String(b.day || b.period).localeCompare(String(a.day || a.period))),
    open: { n: open.length, amount_h: sum(open, 'amount_h'), rows: open.slice(0, SHOWN).map(show) }, placed: { n: placed.length, rows: placed.slice(0, SHOWN).map(show) },
    rules: rules.map((r) => ({ id: r.id, words: r.words, direction: r.direction, channel: r.channel, by_name: r.by_name })), fee_bp, can: { fee: KEEPERS.includes(user.role) } };
}

// ───────────────────────── placing bank lines ─────────────────────────
const channelIn = (v) => { if (![...CHANNELS, NONE].includes(v)) throw bad('Choose whose money it is'); return v; };
function wordsIn(v) {
  const words = str(v, 80), text = normText(words);
  if (text.replace(/ /g, '').length < 3) throw bad('The words must have at least 3 letters or digits');
  return { words, text };
}
function addRule(db, user, { words, text }, channel, direction) {
  if (direction === 'DEBIT' && channel !== 'ANB') throw bad('Fees taken out of the account are only followed for the ANB card machines');
  const same = rulesOf(db).find((r) => r.direction === direction && normText(r.words) === text);
  if (same?.channel === channel) return same.id;
  if (same) db.prepare('UPDATE mr_rules SET removed_by=?, removed_at=? WHERE id=?').run(user.id, now(), same.id);   // the same words again replace it
  const rid = Number(db.prepare('INSERT INTO mr_rules (words, direction, channel, created_by, created_at) VALUES (?,?,?,?,?)').run(words, direction, channel, user.id, now()).lastInsertRowid);
  audit(db, user, 'MONEY_WORDS', 'mr_rule', rid, `Bank lines with “${words}” are ${direction === 'DEBIT' ? 'fees of ' : ''}${NAMES[channel]}`);
  return rid;
}
/** body: { channel, words? }. With words, every line that has them is placed (this one must have them); without, only this line. An empty channel takes a line back. */
function placeLine(db, user, lineId, body = {}) {
  can(user, READERS);
  return db.tx(() => {
    const l = db.prepare("SELECT * FROM bank_lines WHERE id=? AND void_at IS NULL AND direction='CREDIT'").get(id(lineId, 'bank line'));
    if (!l) throw notFound('Bank line not found');
    db.prepare('DELETE FROM mr_lines WHERE line_id=?').run(l.id);
    if (!body.channel) { audit(db, user, 'MONEY_LINE', 'bank_line', l.id, `${l.code}: no longer placed by hand`); return { ok: true }; }
    const channel = channelIn(body.channel);
    if (str(body.words, 80)) {
      const w = wordsIn(body.words);
      if (!has(textOf(l), w.text)) throw bad('These words are not in this bank line');
      addRule(db, user, w, channel, 'CREDIT');
    }
    // a longer rule, or the bank's own wording, can still say something else about this line
    if (bankLines(db, l.txn_date, rulesOf(db)).find((x) => x.id === l.id)?.channel === channel) return { ok: true };
    db.prepare('INSERT INTO mr_lines (line_id, channel, set_by, set_at) VALUES (?,?,?,?)').run(l.id, channel, user.id, now());
    audit(db, user, 'MONEY_LINE', 'bank_line', l.id, `${l.code} (SAR ${sar(l.amount_h)}, ${l.txn_date}) placed at ${NAMES[channel]}`);
    return { ok: true };
  });
}
function saveRule(db, user, body = {}) {
  can(user, READERS);
  return db.tx(() => ({ id: addRule(db, user, wordsIn(body.words), channelIn(body.channel), body.direction === 'DEBIT' ? 'DEBIT' : 'CREDIT') }));
}
function removeRule(db, user, ruleId) {
  can(user, READERS);
  return db.tx(() => {
    const r = db.prepare('SELECT * FROM mr_rules WHERE id=? AND removed_at IS NULL').get(id(ruleId, 'rule'));
    if (!r) throw notFound('Not found');
    db.prepare('UPDATE mr_rules SET removed_by=?, removed_at=? WHERE id=?').run(user.id, now(), r.id);
    audit(db, user, 'MONEY_WORDS_REMOVED', 'mr_rule', r.id, `Words “${r.words}” (${NAMES[r.channel]}) removed`);
    return { ok: true };
  });
}
/** The share ANB keeps of card machine sales, VAT included. Its report does not show it; empty = not known. */
function saveFee(db, user, body = {}) {
  can(user, KEEPERS);
  const s = String(body.percent ?? '').trim().replace('%', '');
  if (s && (!/^\d(\.\d{1,2})?$/.test(s) || Number(s) > 5)) throw bad('Enter the fee as a percentage between 0 and 5, such as 0.92');
  setMeta(db, 'mr.anb_fee_bp', s ? String(Math.round(Number(s) * 100)) : '');
  audit(db, user, 'MONEY_ANB_FEE', 'mr', null, s ? `ANB card machine fee set to ${s}%` : 'ANB card machine fee is not known');
  return { ok: true };
}

module.exports = { view, placeLine, saveRule, removeRule, saveFee };
