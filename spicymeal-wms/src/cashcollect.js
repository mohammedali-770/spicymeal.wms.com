'use strict';
// Cash collection: the branches' till cash, from the cashier's closing to the bank.
//
//   • Each till closing from LazyWait says how much cash the cashier counted. The cash collector (a login of its own) takes a
//     branch's cash, chooses the closings it covers, counts it, and records what she counted. Any difference from what the
//     cashiers reported is shown and needs a note.
//   • Every few days she puts the cash she holds into the bank and records one deposit: the bank account, the slip number and
//     the handovers it covers. The deposit must add up to what she counted.
//   • Who: the cash collector records; the CFO and the administrator can also record and take back; the accountants see it all.
//   • The books (only while till sales are booked, see sales.js, and from the CFO's first day):
//       cash received:  Dr Branch cash with the cash collector (counted) · Cr Till cash of the branch (what the cashiers counted)
//                       · Dr/Cr Cash shortages and overs (the difference). Cash of closings from before the first booked day
//                       comes from Opening balances, as those closings are not in the books.
//       deposit:        Dr Cash deposited, not yet on the bank statement · Cr Branch cash with the cash collector.
//     When the deposit shows on the bank statement, it is booked from "Bank Lines to Book" against
//     "Cash deposited, not yet on the bank statement", so what is left on that account is deposits the bank has not shown yet.
const S = require('./services');
const GL = require('./ledger');
const SL = require('./sales');

const { AppError, bad, conflict, audit, now, today, reqDate, addDays } = S;
const { str, sar } = GL.internal;
const COLLECTOR = 'CASH_COLLECTOR', CFO = 'CFO', ADM = 'ADMIN', ACC = 'ACCOUNTANT';
const canSee = (u) => [COLLECTOR, CFO, ADM, ACC].includes(u?.role);
const canDo = (u) => [COLLECTOR, CFO, ADM].includes(u?.role);
const seeOnly = (u) => { if (!canSee(u)) throw new AppError(403, 'Only the cash collector, the accountants, the CFO and the administrator can see cash collection'); };
const doOnly = (u) => { if (!canDo(u)) throw new AppError(403, 'Only the cash collector, the CFO and the administrator can record cash'); };

// digits typed on an Arabic or Persian keyboard are read too
const DIGIT = (c) => (c === '٫' ? '.' : c === '٬' ? ',' : String('٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹'.indexOf(c) % 10));
function amountH(v, what) {
  const n = typeof v === 'number' ? v : Number(String(v ?? '').replace(/[٠-٩۰-۹٫٬]/g, DIGIT).replace(/,/g, ''));
  if (v === '' || v == null || !Number.isFinite(n) || n < 0 || n > 1e8) throw bad(`Enter ${what}`);
  return Math.round(n * 100);
}
// the cash a closing hands over: what the cashier counted (or, if not counted, what the system expected). LazyWait's figures are the cash sales only.
// Each cashier has a float (custody) that stays with them: it was never part of the sales cash, so LazyWait's "cash left" (cash_end) is not taken off.
const closingCash = (c) => Math.max(0, c.cash_counted_h ?? c.cash_system_h ?? 0);
const branchName = (r) => r.branch_name || r.lw_name || r.lw_branch;

// ───────────────────────── what the screen shows ─────────────────────────
/** Closings whose cash has not been received yet (by branch), cash held (received, not deposited), and the period's handovers and deposits. */
function view(db, user, q = {}) {
  seeOnly(user);
  const to = q.to ? reqDate(q.to, 'to') : today();
  const from = q.from ? reqDate(q.from, 'from') : addDays(to, -30);
  if (from > to) throw bad('The period ends before it starts');
  const open = db.prepare(`SELECT c.*, l.name_en AS lw_name, b.branch_name FROM lw_closings c JOIN lw_branches l ON l.lw_id=c.lw_branch LEFT JOIN branches b ON b.id=l.branch_id
    WHERE l.ignored=0 AND c.sales_h IS NOT NULL AND NOT EXISTS (SELECT 1 FROM cash_handover_closings h WHERE h.closing_id=c.closing_id)
    ORDER BY COALESCE(b.branch_name, l.name_en), c.business_date, c.closed_at`).all()
    .map((c) => ({ closing_id: c.closing_id, lw_branch: c.lw_branch, branch_name: branchName(c), business_date: c.business_date, terminal: c.terminal, closed_at: c.closed_at,
      cashier: c.closed_by || c.opened_by || '', cash_h: closingCash(c) })).filter((c) => c.cash_h > 0);
  const waiting = new Map();
  for (const c of open) {
    const w = waiting.get(c.lw_branch) || { lw_branch: c.lw_branch, branch_name: c.branch_name, closings: [], cash_h: 0, oldest: c.business_date };
    w.closings.push(c); w.cash_h += c.cash_h; if (c.business_date < w.oldest) w.oldest = c.business_date;
    waiting.set(c.lw_branch, w);
  }
  const handovers = (where, args) => db.prepare(`SELECT h.*, l.name_en AS lw_name, b.branch_name, u.name AS by_name, d.deposit_date, d.slip_no,
      (SELECT COUNT(*) FROM cash_handover_closings x WHERE x.handover_id=h.id) closings,
      (SELECT MIN(c.business_date) FROM cash_handover_closings x JOIN lw_closings c ON c.closing_id=x.closing_id WHERE x.handover_id=h.id) day_from,
      (SELECT MAX(c.business_date) FROM cash_handover_closings x JOIN lw_closings c ON c.closing_id=x.closing_id WHERE x.handover_id=h.id) day_to
    FROM cash_handovers h JOIN lw_branches l ON l.lw_id=h.lw_branch LEFT JOIN branches b ON b.id=l.branch_id LEFT JOIN users u ON u.id=h.received_by
    LEFT JOIN cash_deposits d ON d.id=h.deposit_id WHERE ${where} ORDER BY h.received_on DESC, h.id DESC`).all(...args)
    .map((h) => ({ ...h, branch_name: branchName(h), diff_h: h.counted_h - h.expected_h }));
  const held = handovers('h.deposit_id IS NULL', []);
  const recent = handovers('h.received_on BETWEEN ? AND ?', [from, to]);
  const deposits = db.prepare(`SELECT d.*, a.name AS bank_name, a.bank_name AS bank, a.last4, u.name AS by_name, (SELECT COUNT(*) FROM cash_handovers h WHERE h.deposit_id=d.id) handovers
    FROM cash_deposits d JOIN bank_accounts a ON a.id=d.bank_account_id LEFT JOIN users u ON u.id=d.made_by WHERE d.deposit_date BETWEEN ? AND ? ORDER BY d.deposit_date DESC, d.id DESC`).all(from, to);
  const sum = (list, k) => list.reduce((s, x) => s + (x[k] || 0), 0);
  const changed = changedClosings(db);
  return { from, to, changed, waiting: [...waiting.values()].sort((a, b) => (a.oldest < b.oldest ? -1 : 1)), held, handovers: recent, deposits,
    banks: db.prepare('SELECT id, name, bank_name, last4 FROM bank_accounts WHERE active=1 ORDER BY name').all(),
    totals: { waiting_h: sum([...waiting.values()], 'cash_h'), held_h: sum(held, 'counted_h'), short_h: sum(recent.filter((h) => h.diff_h < 0), 'diff_h'),
      over_h: sum(recent.filter((h) => h.diff_h > 0), 'diff_h'), deposited_h: sum(deposits, 'amount_h') },
    can: { record: canDo(user), accept: canAccept(user) } };
}

// Till closings whose cash LazyWait changed after it was collected. The handover keeps the figure it was counted against, so
// the difference stays in the branch's till cash in the books until someone looks at it.
const canAccept = (u) => [ACC, CFO, ADM].includes(u?.role);
function changedClosings(db, closingId = null) {
  return db.prepare(`SELECT c.*, x.handover_id, x.expected_h, h.received_on, l.name_en AS lw_name, b.branch_name FROM cash_handover_closings x JOIN lw_closings c ON c.closing_id=x.closing_id
    JOIN cash_handovers h ON h.id=x.handover_id JOIN lw_branches l ON l.lw_id=c.lw_branch LEFT JOIN branches b ON b.id=l.branch_id
    WHERE x.expected_h<>COALESCE(c.cash_counted_h, c.cash_system_h, 0)${closingId ? ' AND c.closing_id=?' : ''} ORDER BY c.business_date, c.id`).all(...(closingId ? [closingId] : []))
    .map((c) => ({ closing_id: c.closing_id, handover_id: c.handover_id, branch_name: branchName(c), business_date: c.business_date, terminal: c.terminal, cashier: c.closed_by || c.opened_by || '',
      received_on: c.received_on, was_h: c.expected_h, now_h: closingCash(c), diff_h: closingCash(c) - c.expected_h })).filter((c) => c.diff_h);
}
/** The new figure is right: the handover is compared with it, and what is missing or extra shows as short or over. */
function acceptChange(db, user, closingId) {
  if (!canAccept(user)) throw new AppError(403, 'Only the accountants, the CFO and the administrator can do this');
  return db.tx(() => {
    const c = changedClosings(db, str(closingId, 64))[0];
    if (!c) throw conflict('This closing has not changed since its cash was collected');
    db.prepare('UPDATE cash_handover_closings SET expected_h=? WHERE closing_id=?').run(c.now_h, c.closing_id);
    db.prepare('UPDATE cash_handovers SET expected_h=expected_h+? WHERE id=?').run(c.diff_h, c.handover_id);
    audit(db, user, 'CASH_CLOSING_CHANGED', 'cash_handover', c.handover_id, `Till closing of ${c.business_date} (${c.branch_name}) changed in LazyWait after its cash was collected: ${sar(c.was_h)} → ${sar(c.now_h)}, now compared with the new figure`);
    return { ok: true };
  });
}

/** The closings of one handover or deposit (for its detail). */
function handoverClosings(db, user, id) {
  seeOnly(user);
  return db.prepare(`SELECT c.closing_id, c.business_date, c.terminal, c.closed_at, c.closed_by, c.opened_by, x.expected_h FROM cash_handover_closings x JOIN lw_closings c ON c.closing_id=x.closing_id
    WHERE x.handover_id=? ORDER BY c.business_date, c.closed_at`).all(S.id(id, 'handover')).map((c) => ({ ...c, cashier: c.closed_by || c.opened_by || '' }));
}

// ───────────────────────── recording ─────────────────────────
/** The collector received a branch's cash: body {closing_ids, counted, received_on, note}. */
function receive(db, user, body = {}) {
  doOnly(user);
  const ids = Array.isArray(body.closing_ids) ? [...new Set(body.closing_ids.map((x) => str(x, 64)).filter(Boolean))] : [];
  if (!ids.length) throw bad('Choose the till closings this cash covers');
  const counted = amountH(body.counted, 'the cash you counted');
  const on = body.received_on ? reqDate(body.received_on, 'day received') : today();
  if (on > today()) throw bad('The day received cannot be in the future');
  if (S.isLocked(db, on)) throw conflict('That month is closed. Choose a day in an open month.');
  const note = str(body.note, 500);
  return db.tx(() => {
    const rows = ids.map((id) => db.prepare('SELECT c.*, l.ignored FROM lw_closings c JOIN lw_branches l ON l.lw_id=c.lw_branch WHERE c.closing_id=?').get(id));
    if (rows.some((r) => !r || r.ignored || r.sales_h == null)) throw bad('Unknown till closing');
    if (new Set(rows.map((r) => r.lw_branch)).size > 1) throw bad('One handover is for one branch: choose closings of the same branch');
    for (const r of rows) if (db.prepare('SELECT 1 FROM cash_handover_closings WHERE closing_id=?').get(r.closing_id)) throw conflict('The cash of one of these closings was already received');
    if (rows.some((r) => r.business_date > on)) throw bad('The cash cannot be received before the till was closed');
    const expected = rows.reduce((s, r) => s + closingCash(r), 0);
    if (counted !== expected && !note) throw bad(`You counted ${sar(counted)} but the cashiers reported ${sar(expected)}. Write a note saying what happened.`);
    const id = Number(db.prepare('INSERT INTO cash_handovers (lw_branch, received_on, expected_h, counted_h, note, received_by, received_at) VALUES (?,?,?,?,?,?,?)')
      .run(rows[0].lw_branch, on, expected, counted, note || null, user.id, now()).lastInsertRowid);
    const ins = db.prepare('INSERT INTO cash_handover_closings (closing_id, handover_id, expected_h) VALUES (?,?,?)');
    for (const r of rows) ins.run(r.closing_id, id, closingCash(r));
    audit(db, user, 'CASH_RECEIVED', 'cash_handover', id, `Branch cash received: ${rows.length} closing(s), counted ${sar(counted)}, reported ${sar(expected)}${counted !== expected ? ` (${counted < expected ? 'short' : 'over'} ${sar(Math.abs(counted - expected))})` : ''}`);
    return db.prepare('SELECT * FROM cash_handovers WHERE id=?').get(id);
  });
}

/** Takes back a handover recorded by mistake (only while it is not in a deposit). */
function undoReceive(db, user, id) {
  doOnly(user);
  return db.tx(() => {
    const h = db.prepare('SELECT * FROM cash_handovers WHERE id=?').get(S.id(id, 'handover'));
    if (!h) throw new AppError(404, 'Not found');
    if (h.deposit_id) throw conflict('This cash is already in a bank deposit. Take back the deposit first.');
    if (S.isLocked(db, h.received_on)) throw conflict('That month is closed');
    if (user.role === COLLECTOR && h.received_by !== user.id) throw new AppError(403, 'Only the person who recorded it, the CFO or the administrator can take it back');
    db.prepare('DELETE FROM cash_handover_closings WHERE handover_id=?').run(h.id);
    db.prepare('DELETE FROM cash_handovers WHERE id=?').run(h.id);
    audit(db, user, 'CASH_RECEIVED_UNDONE', 'cash_handover', h.id, `Branch cash received on ${h.received_on} taken back (${sar(h.counted_h)})`);
    return { ok: true };
  });
}

/** A bank deposit of cash held: body {handover_ids, bank_account_id, deposit_date, slip_no, amount, note}. The amount must be the handovers' total. */
function deposit(db, user, body = {}) {
  doOnly(user);
  const ids = Array.isArray(body.handover_ids) ? [...new Set(body.handover_ids.map((x) => S.id(x, 'handover')))] : [];
  if (!ids.length) throw bad('Choose the cash going into this deposit');
  const bank = S.id(body.bank_account_id, 'bank account');
  const on = reqDate(body.deposit_date, 'deposit day');
  if (on > today()) throw bad('The deposit day cannot be in the future');
  if (S.isLocked(db, on)) throw conflict('That month is closed. Choose a day in an open month.');
  const amount = amountH(body.amount, 'the amount on the deposit slip');
  const slip = str(body.slip_no, 60);
  if (!slip) throw bad('Enter the deposit slip number');
  return db.tx(() => {
    if (!db.prepare('SELECT 1 FROM bank_accounts WHERE id=? AND active=1').get(bank)) throw bad('Unknown bank account');
    const hs = ids.map((id) => db.prepare('SELECT * FROM cash_handovers WHERE id=?').get(id));
    if (hs.some((h) => !h)) throw bad('Unknown cash handover');
    if (hs.some((h) => h.deposit_id)) throw conflict('Some of this cash is already in another deposit');
    if (hs.some((h) => h.received_on > on)) throw bad('Cash cannot be deposited before it was received');
    const total = hs.reduce((s, h) => s + h.counted_h, 0);
    if (total !== amount) throw bad(`The slip says ${sar(amount)} but the cash chosen adds up to ${sar(total)}. Check the slip and the cash chosen.`);
    const id = Number(db.prepare('INSERT INTO cash_deposits (bank_account_id, deposit_date, slip_no, amount_h, note, made_by, made_at) VALUES (?,?,?,?,?,?,?)')
      .run(bank, on, slip, amount, str(body.note, 500) || null, user.id, now()).lastInsertRowid);
    const upd = db.prepare('UPDATE cash_handovers SET deposit_id=? WHERE id=?');
    for (const h of hs) upd.run(id, h.id);
    audit(db, user, 'CASH_DEPOSITED', 'cash_deposit', id, `Cash deposited in the bank: ${sar(amount)}, slip ${slip}, ${hs.length} handover(s)`);
    return db.prepare('SELECT * FROM cash_deposits WHERE id=?').get(id);
  });
}
// Is this deposit on the bank statement already? Bank lines booked to "Cash deposited, not yet on the bank statement" are deposits
// the bank has shown. The one with the same amount in the same account is this deposit's, unless another deposit is just like it;
// and what is left after taking it back can never be less than what the bank has shown.
function onStatement(db, d) {
  const booked = db.prepare(`SELECT l.amount_h, l.code FROM gl_bank_posts g JOIN bank_lines l ON l.id=g.line_id
    WHERE g.kind='ACCOUNT' AND l.void_at IS NULL AND l.direction='CREDIT' AND g.account_id=? AND l.account_id=? ORDER BY l.id`).all(GL.accountFor(db, 'CASH_TRANSIT'), d.bank_account_id);
  if (!booked.length) return null;
  const others = db.prepare('SELECT amount_h FROM cash_deposits WHERE bank_account_id=? AND id<>?').all(d.bank_account_id, d.id);
  const same = booked.filter((l) => l.amount_h === d.amount_h);
  if (same.length > others.filter((o) => o.amount_h === d.amount_h).length) return same.at(-1);
  const sum = (list) => list.reduce((s, x) => s + x.amount_h, 0);
  return sum(booked) > sum(others) ? booked.at(-1) : null;
}
function undoDeposit(db, user, id) {
  doOnly(user);
  return db.tx(() => {
    const d = db.prepare('SELECT * FROM cash_deposits WHERE id=?').get(S.id(id, 'deposit'));
    if (!d) throw new AppError(404, 'Not found');
    if (S.isLocked(db, d.deposit_date)) throw conflict('That month is closed');
    if (user.role === COLLECTOR && d.made_by !== user.id) throw new AppError(403, 'Only the person who recorded it, the CFO or the administrator can take it back');
    const line = onStatement(db, d);
    if (line) throw conflict(`This deposit is already on the bank statement (bank line ${line.code}). Release that line in Bank Lines to Book first.`);
    db.prepare('UPDATE cash_handovers SET deposit_id=NULL WHERE deposit_id=?').run(d.id);
    db.prepare('DELETE FROM cash_deposits WHERE id=?').run(d.id);
    audit(db, user, 'CASH_DEPOSIT_UNDONE', 'cash_deposit', d.id, `Bank deposit of ${sar(d.amount_h)} (slip ${d.slip_no || ''}) taken back`);
    return { ok: true };
  });
}

// ───────────────────────── the books ─────────────────────────
function glEntries(ctx) {
  const { db } = ctx;
  if (!SL.linked(db)) return;
  const from = db.prepare("SELECT value FROM app_meta WHERE key='lw.book_from'").get()?.value || '0000-00-00';
  const ours = new Map(db.prepare('SELECT l.lw_id, l.branch_id, b.branch_name FROM lw_branches l JOIN branches b ON b.id=l.branch_id WHERE l.ignored=0').all().map((r) => [r.lw_id, r]));
  const booked = new Set();
  for (const h of db.prepare('SELECT * FROM cash_handovers WHERE received_on>=? ORDER BY id').all(from)) {
    const br = ours.get(h.lw_branch);
    if (!br) continue;
    booked.add(h.id);
    const b = br.branch_id;
    // closings from before the first booked day are not in the books: their cash comes from opening balances
    const pre = db.prepare('SELECT COALESCE(SUM(x.expected_h),0) s FROM cash_handover_closings x JOIN lw_closings c ON c.closing_id=x.closing_id WHERE x.handover_id=? AND c.business_date<?').get(h.id, from).s;
    const diff = h.counted_h - h.expected_h;
    ctx.add({ source: `CHO:${h.id}`, date: h.received_on, ref: 'Cash received', memo: `Branch cash received from ${br.branch_name}${diff ? ` — ${diff < 0 ? 'short' : 'over'} ${sar(Math.abs(diff))}` : ''}`, lines: [
      { a: ctx.acc('CASH_COLLECTOR'), v: h.counted_h, b }, { a: ctx.acc(`TILL:${b}`), v: -(h.expected_h - pre), b }, { a: ctx.acc('OPENING'), v: -pre, b }, { a: ctx.acc('CASH_DIFF'), v: -diff, b }] });
  }
  for (const d of db.prepare('SELECT * FROM cash_deposits WHERE deposit_date>=? ORDER BY id').all(from)) {
    const hs = db.prepare('SELECT id, counted_h FROM cash_handovers WHERE deposit_id=?').all(d.id);
    const fromCollector = hs.filter((h) => booked.has(h.id)).reduce((s, h) => s + h.counted_h, 0);
    ctx.add({ source: `CDP:${d.id}`, date: d.deposit_date, ref: d.slip_no || 'Deposit', memo: `Branch cash deposited in the bank, slip ${d.slip_no || ''}`, lines: [
      { a: ctx.acc('CASH_TRANSIT'), v: d.amount_h }, { a: ctx.acc('CASH_COLLECTOR'), v: -fromCollector }, { a: ctx.acc('OPENING'), v: -(d.amount_h - fromCollector) }] });
  }
}

module.exports = { view, acceptChange, handoverClosings, receive, undoReceive, deposit, undoDeposit, glEntries, canSee, internal: { closingCash, changedClosings } };
