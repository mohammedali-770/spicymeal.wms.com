'use strict';
// The bank statement: imported or typed lines, matching them to recorded payments, supplier payment requests and customer
// invoices, and the monthly reconciliation.
// Nothing in this file talks to a bank. A statement line only records what the bank already did.
//   • a line is never deleted: it is matched, set aside (with a reason) or voided (with a reason);
//   • a match is only ever made by a person — suggestions are suggestions;
//   • a month the CFO has closed is locked until the CFO reopens it.
// All money is integer halalas. Dates are Riyadh business dates (YYYY-MM-DD).
const crypto = require('node:crypto');
const S = require('./services');
const RC = require('./recurring');
const BL = require('./banklinks');

const { AppError, money, audit, id, reqDate, bad, notFound, conflict, now, today, addDays } = S;
const { getOcc, payInto, norm, resolveDuplicate, sar, text, oneOf, canSee, finOnly, decorate, OCC_SELECT } = RC.internal;
const ACC = 'ACCOUNTANT', CFO = 'CFO';
const cfoOnly = (u, what) => { if (u.role !== CFO) throw new AppError(403, `Only the CFO can ${what}`); };
const lastId = (r) => Number(r.lastInsertRowid);
const MAX_ROWS = 8000;   // ANB's card machine account has about 135 lines a day
const DATE_WINDOW = 7;      // days either side that still count as "near" when suggesting a match
const isMonth = (m) => typeof m === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(m);
const monthEnd = (m) => { const [y, mo] = m.split('-').map(Number); return `${m}-${String(new Date(Date.UTC(y, mo, 0)).getUTCDate()).padStart(2, '0')}`; };
const daysBetween = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000);

// ───────────────────────── reading what a bank writes ─────────────────────────
const DIGITS = { '٠': '0', '١': '1', '٢': '2', '٣': '3', '٤': '4', '٥': '5', '٦': '6', '٧': '7', '٨': '8', '٩': '9', '۰': '0', '۱': '1', '۲': '2', '۳': '3', '۴': '4', '۵': '5', '۶': '6', '۷': '7', '۸': '8', '۹': '9', '٫': '.', '٬': ',' };
const western = (v) => String(v ?? '').replace(/[٠-٩۰-۹٫٬]/g, (c) => DIGITS[c]).trim();
// The currency goes first: the dots in "ر.س." and "S.R." are not decimal marks ("100.50 ر.س" is 100.50). In "SAR .50" the dot is one.
const CURRENCY = /(?:ر\s*\.\s*س|S\s*\.\s*R)\.?|(?:SAR|SR|ريال)(?:\.(?!\d{1,2}(?![\d.])))?/gi;
const bare = (v) => western(v).replace(/[\u200e\u200f]/g, '').replace(CURRENCY, ' ').trim();
/**
 * "1,234.50", "(1,234.50)", "-1234.5", "1.234,50", "SAR 1 234.50 DR" → { h, negative } or { error }.
 * "1.250" or "1,250" — one mark with exactly three digits after it — is 1.25 in one bank's file and 1,250 in another's.
 * It is read only when `mark` (the file's decimal mark, see decimalMark) says which; otherwise it is { error: 'ambiguous' }.
 */
function parseAmount(v, mark = null) {
  let s = bare(v);
  if (!s) return { error: 'empty' };
  let negative = false;
  if (/^\(.*\)$/.test(s)) { negative = true; s = s.slice(1, -1); }
  if (/\bDR\b/i.test(s)) negative = true;
  s = s.replace(/[A-Za-z؀-ۿ﷼\s '’]/g, '');
  if (/^[-−–]/.test(s) || /[-−–]$/.test(s)) { negative = true; s = s.replace(/^[-−–]|[-−–]$/g, ''); }
  s = s.replace(/^\+/, '');
  if (!/^[\d.,]+$/.test(s) || !/\d/.test(s)) return { error: 'invalid' };
  const lastDot = s.lastIndexOf('.'), lastComma = s.lastIndexOf(',');
  const one = /^\d+([.,])\d{3}$/.exec(s);
  if (one && mark !== '.' && mark !== ',') return { error: 'ambiguous', text: s };
  let dec = -1;
  if (one) dec = one[1] === mark ? s.indexOf(mark) : -1;                                         // the file says which it is
  else if (lastDot >= 0 && lastComma >= 0) dec = Math.max(lastDot, lastComma);                       // the later one is the decimal mark
  else if (lastDot >= 0) dec = s.indexOf('.') !== lastDot ? -1 : lastDot;                        // 1.234.567 → thousands
  else if (lastComma >= 0) dec = s.indexOf(',') !== lastComma || s.length - lastComma - 1 === 3 ? -1 : lastComma; // 1,234 → thousands; 12,5 → decimal
  const whole = (dec < 0 ? s : s.slice(0, dec)).replace(/[.,]/g, '') || '0';
  let frac = dec < 0 ? '' : s.slice(dec + 1);
  if (/[.,]/.test(frac)) return { error: 'invalid' };
  frac = frac.replace(/0+$/, '');
  if (frac.length > 2) return { error: 'decimals' };
  if (whole.length > 11) return { error: 'invalid' };
  return { h: Number(whole) * 100 + Number((frac + '00').slice(0, 2)), negative };
}
/** The decimal mark of a file: the mark seen before the last 1 or 2 digits of its amounts ("2,875.50", "12,5"). null when none or both are seen. */
function decimalMark(values) {
  const seen = new Set();
  for (const v of values) { const m = /([.,])\d{1,2}$/.exec(bare(v).replace(/[^\d.,]/g, '')); if (m) seen.add(m[1]); }
  return seen.size === 1 ? [...seen][0] : null;
}
// "1.250" → it could be 1.25 or 1,250
const twoReadings = (s) => { const [a, b] = s.split(/[.,]/); return [String(Number(`${a}.${b}`)), Number(a + b).toLocaleString('en-US')]; };
const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12,
  january: 1, february: 2, march: 3, april: 4, june: 6, july: 7, august: 8, september: 9, october: 10, november: 11, december: 12,
  'يناير': 1, 'فبراير': 2, 'مارس': 3, 'ابريل': 4, 'أبريل': 4, 'مايو': 5, 'يونيو': 6, 'يوليو': 7, 'اغسطس': 8, 'أغسطس': 8, 'سبتمبر': 9, 'اكتوبر': 10, 'أكتوبر': 10, 'نوفمبر': 11, 'ديسمبر': 12 };
const ymd = (y, m, d) => {
  if (y < 100) y += 2000;
  if (!(y >= 1900 && y <= 2200 && m >= 1 && m <= 12 && d >= 1 && d <= 31)) return null;
  const t = new Date(Date.UTC(y, m - 1, d));
  if (t.getUTCMonth() !== m - 1) return null;
  return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
};
/** Reads a date the way a statement writes it. order: 'DMY' or 'MDY' for 03/04/2026. Returns YYYY-MM-DD or null. */
function parseDate(v, order = 'DMY') {
  const s = western(v).replace(/[‎‏]/g, '');
  if (!s) return null;
  let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[T\s].*)?$/.exec(s);
  if (m) return ymd(+m[1], +m[2], +m[3]);
  m = /^(\d{4})(\d{2})(\d{2})$/.exec(s);
  if (m) return ymd(+m[1], +m[2], +m[3]);
  m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2}|\d{4})(?:[,\s].*)?$/.exec(s);
  if (m) return order === 'MDY' ? ymd(+m[3], +m[1], +m[2]) : ymd(+m[3], +m[2], +m[1]);
  m = /^(\d{1,2})[-/.\s]+([^\d\s\-/.,]+)[-/.,\s]+(\d{2}|\d{4})(?:[,\s].*)?$/.exec(s);          // 01-Feb-2026, 1 February 2026
  if (m && MONTHS[m[2].toLowerCase()]) return ymd(+m[3], MONTHS[m[2].toLowerCase()], +m[1]);
  m = /^([^\d\s\-/.,]+)[-/.\s]+(\d{1,2})[,\s]+(\d{4})(?:[,\s].*)?$/.exec(s);                    // Feb 1, 2026
  if (m && MONTHS[m[1].toLowerCase()]) return ymd(+m[3], MONTHS[m[1].toLowerCase()], +m[2]);
  return null;
}
/** Looks at every date in the file: 25/03 can only be day first, 03/25 only month first. Day first when nothing tells. */
function guessOrder(values) {
  let dmy = 0, mdy = 0;
  for (const v of values) { const m = /^(\d{1,2})[-/.](\d{1,2})[-/.]\d{2,4}/.exec(western(v)); if (!m) continue; if (+m[1] > 12) dmy++; else if (+m[2] > 12) mdy++; }
  return mdy > dmy ? 'MDY' : 'DMY';
}
const TYPE_WORDS = { dr: 'DEBIT', debit: 'DEBIT', d: 'DEBIT', withdrawal: 'DEBIT', out: 'DEBIT', 'مدين': 'DEBIT', 'سحب': 'DEBIT', 'خصم': 'DEBIT',
  cr: 'CREDIT', credit: 'CREDIT', c: 'CREDIT', deposit: 'CREDIT', in: 'CREDIT', 'دائن': 'CREDIT', 'ايداع': 'CREDIT', 'إيداع': 'CREDIT' };
const normText = (v) => String(v || '').toLowerCase().normalize('NFKD').replace(/[̀-ًͯ-ْـ]/g, '').replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه')
  .replace(/[^a-z0-9؀-ۿ]+/g, ' ').trim();
const fingerprint = (accountId, date, direction, amount, reference, description) =>
  crypto.createHash('sha256').update([accountId, date, direction, amount, norm(reference) || normText(description)].join('|')).digest('hex');

// ───────────────────────── bank accounts ─────────────────────────
function listAccounts(db, user) {
  canSee(user);
  return { can_edit: user.role === CFO, accounts: db.prepare(`SELECT a.*, (SELECT COUNT(*) FROM bank_lines l WHERE l.account_id=a.id AND l.void_at IS NULL) AS line_count,
    (SELECT MAX(l.txn_date) FROM bank_lines l WHERE l.account_id=a.id AND l.void_at IS NULL) AS last_date FROM bank_accounts a ORDER BY a.active DESC, a.name`).all()
    .map(({ import_layout, ...a }) => ({ ...a, layout: readLayout(import_layout) })) };
}
// ───────────────────────── the column layout of a bank's file ─────────────────────────
// Each bank writes its file the same way every time. The layout of the last import into an account is kept — by the
// headings' words, not their position — and offered for the next file. It is only a starting point: the screen shows it.
const LAYOUT_FIELDS = ['date', 'description', 'debit', 'credit', 'amount', 'type', 'reference', 'beneficiary', 'balance'];
function cleanLayout(v) {
  if (!v || typeof v !== 'object') return null;
  const headings = {};
  for (const k of LAYOUT_FIELDS) {
    const h = v.headings?.[k];
    if (typeof h === 'string' && h.trim()) headings[k] = h.trim().slice(0, 80);
  }
  if (!headings.date) return null;
  const hr = Number(v.header_row);
  return { headings, header_row: Number.isInteger(hr) && hr >= 0 && hr < 20 ? hr : 0, sheet_name: typeof v.sheet_name === 'string' ? v.sheet_name.slice(0, 200) : null,
    amount_mode: ['SEPARATE', 'SIGNED', 'TYPE'].includes(v.amount_mode) ? v.amount_mode : 'SEPARATE', negative_is: v.negative_is === 'CREDIT' ? 'CREDIT' : 'DEBIT',
    date_order: ['DMY', 'MDY'].includes(v.date_order) ? v.date_order : 'AUTO' };
}
function readLayout(json) { try { return json ? cleanLayout(JSON.parse(json)) : null; } catch { return null; } }
function saveLayout(db, accountId, layout) {
  const v = cleanLayout(layout);
  if (v) db.prepare('UPDATE bank_accounts SET import_layout=? WHERE id=?').run(JSON.stringify(v), accountId);
  return v;
}
function saveAccount(db, user, accId, body) {
  cfoOnly(user, 'add or change a bank account');
  return db.tx(() => {
    const cur = accId ? db.prepare('SELECT * FROM bank_accounts WHERE id=?').get(id(accId, 'bank account')) : null;
    if (accId && !cur) throw notFound('Bank account not found');
    const name = text(body.name, 'Name', 80, true), bank = text(body.bank_name, 'Bank', 80);
    const last4 = text(body.last4, 'Last 4 digits', 4);
    if (last4 && !/^\d{4}$/.test(last4)) throw bad('Enter only the last 4 digits of the account number');
    if (db.prepare('SELECT 1 FROM bank_accounts WHERE lower(name)=lower(?) AND id<>?').get(name, cur?.id || 0)) throw conflict(`"${name}" already exists`);
    const active = body.active === undefined ? (cur ? cur.active : 1) : body.active ? 1 : 0;
    if (cur) {
      db.prepare('UPDATE bank_accounts SET name=?, bank_name=?, last4=?, active=? WHERE id=?').run(name, bank, last4, active, cur.id);
      audit(db, user, 'BANK_ACCOUNT_UPDATED', 'bank_account', cur.id, `Bank account ${name} updated`);
      return { id: cur.id };
    }
    const aid = lastId(db.prepare('INSERT INTO bank_accounts (name, bank_name, last4, active, created_by, created_at) VALUES (?,?,?,1,?,?)').run(name, bank, last4, user.id, now()));
    audit(db, user, 'BANK_ACCOUNT_ADDED', 'bank_account', aid, `Bank account ${name} added`);
    return { id: aid };
  });
}
const getAccount = (db, accId) => { const a = db.prepare('SELECT * FROM bank_accounts WHERE id=?').get(id(accId, 'bank account')); if (!a) throw notFound('Bank account not found'); return a; };
const isClosed = (db, accountId, date) => !!db.prepare('SELECT 1 FROM bank_closings WHERE account_id=? AND month=? AND reopened_at IS NULL').get(accountId, date.slice(0, 7));
const mustBeOpen = (db, accountId, date) => { if (isClosed(db, accountId, date)) throw conflict('This month of the bank statement is closed. The CFO must reopen it first.'); };

// ───────────────────────── statement import ─────────────────────────
// The browser reads the file and sends the mapped cells as text; every row is judged here.
// Outcomes: IMPORT · DUPLICATE (left out) · DUPLICATE_KEPT (imported because the user said so) · SKIPPED · REJECTED.
function evaluate(db, account, body, user) {
  const list = S.arr(body.rows, 'rows');
  if (!list.length) throw bad('The file has no rows to import');
  if (list.length > MAX_ROWS) throw bad(`The file has too many rows (at most ${MAX_ROWS})`);
  const opt = body.options && typeof body.options === 'object' ? body.options : {};
  const mode = oneOf(opt.amount_mode || 'SEPARATE', ['SEPARATE', 'SIGNED', 'TYPE'], 'amount layout');
  const negativeIs = opt.negative_is === 'CREDIT' ? 'CREDIT' : 'DEBIT';
  const cell = (r, k) => { const v = r?.[k]; return v === undefined || v === null || typeof v === 'object' ? '' : String(v).trim().slice(0, 600); };
  const order = ['DMY', 'MDY'].includes(opt.date_order) ? opt.date_order : guessOrder(list.map((r) => cell(r, 'date')));
  // worked out once for the whole file: which mark is the decimal point, so "1.250" is never guessed
  const mark = decimalMark(list.flatMap((r) => ['debit', 'credit', 'amount', 'balance'].map((k) => cell(r, k))));
  const amount = (v) => parseAmount(v, mark);
  const t = today(), oldest = addDays(t, -366 * 3);
  const seen = new Map(), rows = [];
  const existing = db.prepare('SELECT code, txn_date FROM bank_lines WHERE fingerprint=? AND void_at IS NULL ORDER BY id LIMIT 1');
  list.forEach((raw, i) => {
    if (!raw || typeof raw !== 'object') throw bad('Invalid rows');
    const row = { row_number: Number.isInteger(raw.row_number) && raw.row_number > 0 ? raw.row_number : i + 1, errors: [], outcome: null, duplicate: null,
      txn_date: null, amount_h: null, direction: null, balance_h: null, raw_date: cell(raw, 'date'), decision: ['skip', 'keep'].includes(raw.decision) ? raw.decision : null };
    row.reference = cell(raw, 'reference') || null; row.beneficiary = cell(raw, 'beneficiary') || null;
    row.description = (cell(raw, 'description') || row.beneficiary || row.reference || '').replace(/\s+/g, ' ');
    row.txn_date = parseDate(row.raw_date, order);
    if (!row.raw_date) row.errors.push('The date is missing');
    else if (!row.txn_date) row.errors.push('The date is not understood');
    else if (row.txn_date > t) row.errors.push('The date is in the future');
    else if (row.txn_date < oldest) row.errors.push('The date is too far back');
    else if (isClosed(db, account.id, row.txn_date)) row.errors.push('This month of the bank statement is closed');
    let amt = null;
    if (mode === 'SEPARATE') {
      const d = cell(raw, 'debit') ? amount(cell(raw, 'debit')) : { h: 0 }, c = cell(raw, 'credit') ? amount(cell(raw, 'credit')) : { h: 0 };
      if (d.error || c.error) amt = d.error ? d : c;
      else if (d.h > 0 && c.h > 0) amt = { error: 'both' };
      else if (d.h > 0) amt = { h: d.h, direction: 'DEBIT' };
      else if (c.h > 0) amt = { h: c.h, direction: 'CREDIT' };
      else amt = { error: 'empty' };
    } else {
      const a = amount(cell(raw, 'amount'));
      if (a.error) amt = a;
      else if (!a.h) amt = { error: 'zero' };
      else if (mode === 'TYPE') { const dir = TYPE_WORDS[cell(raw, 'type').toLowerCase().replace(/[^a-z؀-ۿ]/g, '')]; amt = dir ? { h: a.h, direction: dir } : { error: 'type' }; }
      else amt = { h: a.h, direction: a.negative ? negativeIs : negativeIs === 'DEBIT' ? 'CREDIT' : 'DEBIT' };
    }
    if (amt.error === 'ambiguous') { const [x, y] = twoReadings(amt.text); row.errors.push(`Row ${row.row_number}: the amount "${amt.text}" could mean ${x} or ${y}, and nothing else in the file shows which. Save the file with two decimals on every amount (like 1,250.00) and upload it again.`); }
    else if (amt.error) row.errors.push({ empty: 'The amount is missing', zero: 'The amount is zero', invalid: 'The amount is not a number', decimals: 'The amount has more than 2 decimals',
      both: 'The row has both a debit and a credit', type: 'Debit or credit is not understood' }[amt.error]);
    else { row.amount_h = amt.h; row.direction = amt.direction; }
    if (!row.description) row.errors.push('The description is missing');
    else if (row.description.length > 500) row.errors.push('The description is too long');
    if ((row.reference || '').length > 120) row.errors.push('The reference is too long');
    if ((row.beneficiary || '').length > 200) row.errors.push('The beneficiary is too long');
    const bal = cell(raw, 'balance') ? amount(cell(raw, 'balance')) : null;
    row.balance_h = bal && !bal.error ? (bal.negative ? -bal.h : bal.h) : null;
    if (row.decision === 'skip') row.outcome = 'SKIPPED';
    else if (row.errors.length) row.outcome = 'REJECTED';
    else {
      row.fingerprint = fingerprint(account.id, row.txn_date, row.direction, row.amount_h, row.reference, row.description);
      const ex = existing.get(row.fingerprint);
      if (ex) row.duplicate = { kind: 'EXISTING', code: ex.code };
      else if (seen.has(row.fingerprint)) row.duplicate = { kind: 'IN_FILE', row_number: seen.get(row.fingerprint) };
      else seen.set(row.fingerprint, row.row_number);
      // a possible duplicate is left out unless the user explicitly keeps it. Keeping one that is already in this account
      // is the same as typing a duplicate line by hand: only the CFO may, and only with a reason (asked for when importing).
      if (row.duplicate?.kind === 'EXISTING' && row.decision === 'keep' && user.role !== CFO) row.cfo_only = true;
      row.outcome = !row.duplicate ? 'IMPORT' : row.decision === 'keep' && !row.cfo_only ? 'DUPLICATE_KEPT' : 'DUPLICATE';
    }
    rows.push(row);
  });
  const summary = { total: rows.length, imported: 0, duplicate: 0, duplicate_kept: 0, rejected: 0, skipped: 0, debit_count: 0, debit_h: 0, credit_count: 0, credit_h: 0, date_from: null, date_to: null, date_order: order,
    kept_existing: rows.filter((r) => r.outcome === 'DUPLICATE_KEPT' && r.duplicate.kind === 'EXISTING').length, cfo_only: rows.filter((r) => r.cfo_only).length };
  for (const r of rows) {
    summary[{ IMPORT: 'imported', DUPLICATE: 'duplicate', DUPLICATE_KEPT: 'duplicate_kept', SKIPPED: 'skipped', REJECTED: 'rejected' }[r.outcome]]++;
    if (r.outcome === 'IMPORT' || r.outcome === 'DUPLICATE_KEPT') {
      if (r.direction === 'DEBIT') { summary.debit_count++; summary.debit_h += r.amount_h; } else { summary.credit_count++; summary.credit_h += r.amount_h; }
      if (!summary.date_from || r.txn_date < summary.date_from) summary.date_from = r.txn_date;
      if (!summary.date_to || r.txn_date > summary.date_to) summary.date_to = r.txn_date;
    }
  }
  summary.balance_check = balanceCheck(rows);
  return { rows, summary };
}
// With a running balance in the file, each balance must equal the one before plus the movement.
// When it does not, debit and credit are almost always mapped the wrong way round.
function balanceCheck(rows) {
  // a row the bank's export repeated (left out as a duplicate) carries the balance of its twin, so it is not counted
  const usable = rows.filter((r) => r.balance_h !== null && r.amount_h && !r.errors.length && r.outcome !== 'DUPLICATE');
  if (usable.length < 2) return null;
  const signed = (r) => (r.direction === 'CREDIT' ? r.amount_h : -r.amount_h);
  let asc = 0, desc = 0;
  for (let i = 1; i < usable.length; i++) {
    if (usable[i].balance_h - usable[i - 1].balance_h === signed(usable[i])) asc++;
    if (usable[i - 1].balance_h - usable[i].balance_h === signed(usable[i - 1])) desc++;
  }
  const checked = usable.length - 1, consistent = Math.max(asc, desc);
  return { checked, breaks: checked - consistent, ok: consistent === checked };
}
function insertLine(db, user, f) {
  const lid = lastId(db.prepare(`INSERT INTO bank_lines (code, account_id, txn_date, description, amount_h, direction, reference, reference_norm, beneficiary, balance_h, source, import_id, import_row,
    fingerprint, kept_duplicate, dup_reason, created_by, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
    .run(`tmp-${crypto.randomBytes(8).toString('hex')}`, f.account_id, f.txn_date, f.description, f.amount_h, f.direction, f.reference, norm(f.reference), f.beneficiary, f.balance_h ?? null,
      f.source, f.import_id ?? null, f.import_row ?? null, f.fingerprint, f.kept_duplicate ? 1 : 0, f.dup_reason ?? null, user.id, now()));
  const code = `BL-${String(lid).padStart(6, '0')}`;
  db.prepare('UPDATE bank_lines SET code=? WHERE id=?').run(code, lid);
  return { id: lid, code };
}
function importStatement(db, user, body) {
  finOnly(user);
  return db.tx(() => {
    const account = getAccount(db, body.account_id);
    if (!account.active) throw conflict('This bank account is switched off');
    const { rows, summary } = evaluate(db, account, body, user);
    const view = rows.map(({ fingerprint: _f, ...r }) => r);
    if (body.confirm !== true) return { saved: false, account: { id: account.id, name: account.name }, rows: view, summary };
    const rowList = (list) => `row${list.length > 1 ? 's' : ''} ${list.map((r) => r.row_number).join(', ')}`;
    const refused = rows.filter((r) => r.cfo_only);
    if (refused.length) throw new AppError(403, `Only the CFO can import a line that is already in this account (${rowList(refused)}). Untick “Import anyway” there, or ask the CFO to import this file.`);
    const again = rows.filter((r) => r.outcome === 'DUPLICATE_KEPT' && r.duplicate.kind === 'EXISTING');
    const dupReason = again.length ? text(body.override_reason, 'Reason', 300) : null;
    if (again.length && (!dupReason || dupReason.length < 5)) throw bad(`${rowList(again).replace(/^r/, 'R')} ${again.length > 1 ? 'are' : 'is'} already in this account. Give the reason ${again.length > 1 ? 'they are' : 'it is'} imported again — for example, the bank really made the same payment twice.`);
    if (!summary.imported && !summary.duplicate_kept) throw bad('There is nothing to import in this file');
    const fileName = text(body.file_name, 'File name', 200) || 'statement';
    const impId = lastId(db.prepare(`INSERT INTO bank_imports (account_id, file_name, sheet_name, total_rows, imported_count, duplicate_count, rejected_count, skipped_count, date_from, date_to, debit_h, credit_h, imported_by, imported_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(account.id, fileName, text(body.sheet_name, 'Sheet', 200), summary.total, summary.imported + summary.duplicate_kept, summary.duplicate, summary.rejected, summary.skipped,
      summary.date_from, summary.date_to, summary.debit_h, summary.credit_h, user.id, now()));
    const ROW_COLS = ['import_id', 'row_number', 'outcome', 'txn_date', 'description', 'amount_h', 'direction', 'message', 'line_id'], recorded = [];
    for (const r of rows) {
      let lineId = null;
      const keptAgain = r.outcome === 'DUPLICATE_KEPT' && r.duplicate.kind === 'EXISTING';
      if (r.outcome === 'IMPORT' || r.outcome === 'DUPLICATE_KEPT')
        lineId = insertLine(db, user, { ...r, account_id: account.id, source: 'IMPORT', import_id: impId, import_row: r.row_number, kept_duplicate: r.outcome === 'DUPLICATE_KEPT', dup_reason: keptAgain ? dupReason : null }).id;
      const msg = r.errors.length ? r.errors.join('; ') : r.duplicate ? (r.duplicate.kind === 'EXISTING' ? `Same as ${r.duplicate.code}${keptAgain ? ` — imported again: ${dupReason}` : ''}` : `Same as row ${r.duplicate.row_number}`) : null;
      recorded.push([impId, r.row_number, r.outcome, r.txn_date, r.description ? r.description.slice(0, 500) : null, r.amount_h, r.direction, msg ? msg.slice(0, 500) : null, lineId]);
    }
    // a month of the card machine account is thousands of rows: written a few hundred at a time
    for (let i = 0; i < recorded.length; i += 500) {
      const part = recorded.slice(i, i + 500);
      db.prepare(`INSERT INTO bank_import_rows (${ROW_COLS.join(', ')}) VALUES ${part.map(() => `(${ROW_COLS.map(() => '?').join(',')})`).join(',')}`).run(...part.flat());
    }
    saveLayout(db, account.id, body.layout);
    audit(db, user, 'BANK_STATEMENT_IMPORTED', 'bank_import', impId, `Bank statement ${fileName} imported into ${account.name}: ${summary.imported + summary.duplicate_kept} line(s), ${summary.duplicate} duplicate(s) left out, ${summary.rejected} rejected, ${summary.skipped} skipped`);
    if (again.length) audit(db, user, 'DUPLICATE_OVERRIDDEN', 'bank_import', impId, `Bank statement ${fileName}: ${again.length} line(s) already in ${account.name} imported again (${rowList(again)}): ${dupReason}`);
    // transfers between our accounts that this file completes are paired at once (banklinks.js)
    const transfers = BL.linkTransfers(db, user);
    return { saved: true, import_id: impId, summary, transfers };
  });
}
function listImports(db, user) {
  canSee(user);
  return db.prepare(`SELECT i.*, u.name AS by_name, a.name AS account_name FROM bank_imports i JOIN users u ON u.id=i.imported_by JOIN bank_accounts a ON a.id=i.account_id ORDER BY i.id DESC LIMIT 200`).all();
}
function getImport(db, user, impId) {
  canSee(user);
  const i = db.prepare(`SELECT i.*, u.name AS by_name, a.name AS account_name FROM bank_imports i JOIN users u ON u.id=i.imported_by JOIN bank_accounts a ON a.id=i.account_id WHERE i.id=?`).get(id(impId, 'import'));
  if (!i) throw notFound('Import not found');
  i.rows = db.prepare('SELECT r.*, l.code AS line_code FROM bank_import_rows r LEFT JOIN bank_lines l ON l.id=r.line_id WHERE r.import_id=? ORDER BY r.row_number, r.id').all(i.id);
  return i;
}

// ───────────────────────── lines ─────────────────────────
// matched = due payments matched + a supplier payment request the line pays (always the whole line) + money received from customers
const MATCHED_SQL = `(${require('./ledger').TIED_SQL}
    + CASE WHEN EXISTS (SELECT 1 FROM gl_bank_posts g WHERE g.line_id=l.id AND g.kind='REQUEST') THEN l.amount_h ELSE 0 END)`;
const LINE_SELECT = `SELECT l.*, a.name AS account_name, a.bank_name AS account_bank, ${MATCHED_SQL} AS matched_h,
    (SELECT g.kind FROM gl_bank_posts g WHERE g.line_id=l.id) AS booked_kind,
    (SELECT t.id FROM bank_transfers t WHERE (t.out_line_id=l.id OR t.in_line_id=l.id) AND t.undone_at IS NULL) AS transfer_id
  FROM bank_lines l JOIN bank_accounts a ON a.id=l.account_id`;
// Status is derived, never stored. A debit is finished when every halala of it is matched or set aside.
// A debit booked to an account in Bank Lines to Book is finished too: it counts as set aside, because it is not a regular payment.
function dress(l) {
  l.rest_h = l.amount_h - l.matched_h;
  const aside = l.aside_at || l.booked_kind;
  // one side of a transfer between our own accounts is finished: the pair is one entry in the books (banklinks.js)
  l.status = l.void_at ? 'VOID' : l.transfer_id ? 'TRANSFER' : l.direction === 'CREDIT' ? 'MONEY_IN' : l.rest_h <= 0 ? 'MATCHED' : aside ? (l.matched_h ? 'MATCHED' : 'ASIDE') : l.matched_h ? 'PARTLY' : 'UNMATCHED';
  // money in waits for nothing, but can be matched to customers while it is not booked another way in the books
  l.available_h = l.status === 'UNMATCHED' || l.status === 'PARTLY' ? l.rest_h : l.status === 'MONEY_IN' && !l.booked_kind ? Math.max(0, l.rest_h) : 0;
  l.aside_h = aside && !l.void_at && l.direction === 'DEBIT' ? l.rest_h : 0;
  return l;
}
const getLineRow = (db, lineId) => { const l = db.prepare(`${LINE_SELECT} WHERE l.id=?`).get(id(lineId, 'bank line')); if (!l) throw notFound('Bank line not found'); return dress(l); };
const toMatchCount = (db) => db.prepare(`SELECT COUNT(*) n FROM bank_lines l WHERE l.direction='DEBIT' AND l.void_at IS NULL AND l.aside_at IS NULL
  AND NOT EXISTS (SELECT 1 FROM gl_bank_posts g WHERE g.line_id=l.id) AND NOT ${BL.TRANSFER_SQL} AND l.amount_h > ${MATCHED_SQL}`).get().n;

function listLines(db, user, { account_id, view = 'TO_MATCH', from, to, search } = {}) {
  canSee(user);
  const accounts = db.prepare('SELECT id, name, bank_name, last4, active FROM bank_accounts ORDER BY active DESC, name').all();
  const perms = { can_edit: [ACC, CFO].includes(user.role), can_manage: user.role === CFO };
  const v = ['TO_MATCH', 'MATCHED', 'ASIDE', 'MONEY_IN', 'TRANSFER', 'VOID', 'ALL'].includes(view) ? view : 'TO_MATCH';
  if (!accounts.length) return { ...perms, accounts, account: null, view: v, rows: [], totals: null, today: today() };
  const account = account_id ? getAccount(db, account_id) : accounts.find((a) => a.active) || accounts[0];
  const where = ['l.account_id=?'], p = [account.id];
  if (from) { where.push('l.txn_date>=?'); p.push(reqDate(from, 'from')); }
  if (to) { where.push('l.txn_date<=?'); p.push(reqDate(to, 'to')); }
  if (from && to && from > to) throw bad('"From" date must be on or before "To" date');
  const q = text(search, 'Search', 80);
  if (q) { where.push("(l.description LIKE ? ESCAPE '\\' OR l.reference LIKE ? ESCAPE '\\' OR l.beneficiary LIKE ? ESCAPE '\\' OR l.code LIKE ? ESCAPE '\\')"); const like = `%${q.replace(/[\\%_]/g, '\\$&')}%`; p.push(like, like, like, like); }
  const all = db.prepare(`${LINE_SELECT} WHERE ${where.join(' AND ')} ORDER BY l.txn_date DESC, l.id DESC`).all(...p).map(dress);
  const rows = all.filter((l) => (v === 'ALL' ? l.status !== 'VOID' : v === 'TO_MATCH' ? l.status === 'UNMATCHED' || l.status === 'PARTLY' : l.status === v));
  const live = all.filter((l) => l.status !== 'VOID' && l.direction === 'DEBIT');
  const sum = (list, k) => list.reduce((a, l) => a + l[k], 0);
  return { ...perms, accounts, account: { id: account.id, name: account.name, bank_name: account.bank_name, last4: account.last4, active: account.active }, view: v, today: today(),
    rows: rows.slice(0, 1000), more: Math.max(0, rows.length - 1000),
    totals: { to_match: live.filter((l) => l.available_h > 0).length, to_match_h: sum(live, 'available_h'), matched_h: sum(live, 'matched_h'), aside_h: sum(live, 'aside_h'), debit_h: sum(live, 'amount_h'),
      credit_h: sum(all.filter((l) => l.status === 'MONEY_IN'), 'amount_h'), transfer: all.filter((l) => l.status === 'TRANSFER').length, transfer_h: sum(all.filter((l) => l.status === 'TRANSFER'), 'amount_h') } };
}

// ───────────────────────── suggestions ─────────────────────────
// Words that say nothing about who was paid: without this list "Company" in a narration would match every supplier.
const GENERIC = new Set(['the', 'and', 'for', 'company', 'corp', 'corporation', 'inc', 'ltd', 'llc', 'est', 'establishment', 'trading', 'group', 'holding', 'services', 'service', 'supplier', 'suppliers',
  'supply', 'supplies', 'branch', 'saudi', 'arabia', 'ksa', 'riyadh', 'general', 'international', 'payment', 'payments', 'transfer', 'sadad', 'bill', 'invoice', 'ref', 'from', 'pos', 'purchase', 'monthly', 'weekly',
  'شركه', 'مؤسسه', 'مجموعه', 'التجاريه', 'للتجاره', 'المحدوده', 'السعوديه', 'فرع', 'خدمات', 'تحويل', 'سداد', 'دفعه', 'فاتوره', 'الرياض']);
const tokens = (s) => new Set(normText(s).split(' ').filter((w) => w.length >= 3 && !GENERIC.has(w)));
const overlap = (name, txt) => { if (!name.size) return false; let hits = 0; for (const w of name) if (txt.has(w)) hits++; return hits >= Math.ceil(name.size / 2); };
const PAY_SELECT = `SELECT p.id AS payment_id, p.amount_h, p.paid_date, p.reference, p.reference_norm, p.method, o.id AS occurrence_id, o.code, o.period_key, o.due_date, o.invoice_no, rp.name,
    COALESCE(s.supplier_name, rp.beneficiary) AS payee
  FROM occurrence_payments p JOIN payment_occurrences o ON o.id=p.occurrence_id JOIN recurring_payments rp ON rp.id=o.recurring_payment_id LEFT JOIN suppliers s ON s.id=rp.supplier_id
  WHERE p.reversed_at IS NULL AND NOT EXISTS (SELECT 1 FROM bank_matches m WHERE m.payment_id=p.id AND m.undone_at IS NULL)`;
/**
 * Candidates for one bank debit, scored on amount, date, reference and who was paid.
 *   PAYMENT       a payment already recorded by hand that is not yet linked to a bank line
 *   DUE           a due period with money still to pay — matching records the payment
 *   NEEDS_INVOICE a variable period whose invoice is not recorded yet (shown, cannot be matched)
 */
function suggest(db, line, search) {
  if (line.available_h <= 0) return [];
  const avail = line.available_h, out = [];
  const lineText = `${line.description} ${line.beneficiary || ''} ${line.reference || ''}`;
  const lineTokens = tokens(lineText), refText = norm(lineText) || '';
  const q = search ? normText(search) : '';
  const hit = (...parts) => normText(parts.join(' ')).includes(q);
  for (const s of db.prepare(`${PAY_SELECT} AND p.paid_date BETWEEN ? AND ? ORDER BY p.paid_date DESC LIMIT 400`).all(addDays(line.txn_date, q ? -400 : -60), addDays(line.txn_date, q ? 400 : 60))) {
    if (q && !hit(s.name, s.payee, s.code, s.reference, s.invoice_no)) continue;
    const reasons = []; let score = 0;
    const fits = s.amount_h <= avail;
    if (s.amount_h === avail) { score += 50; reasons.push('Same amount'); } else if (fits) { score += 8; reasons.push('Fits in this line'); }
    const dd = Math.abs(daysBetween(s.paid_date, line.txn_date));
    if (dd <= 1) { score += 25; reasons.push('Same date'); } else if (dd <= 3) { score += 18; reasons.push('Date close'); } else if (dd <= DATE_WINDOW) { score += 8; reasons.push('Date near'); }
    if (s.reference_norm && s.reference_norm.length >= 4 && (s.reference_norm === line.reference_norm || refText.includes(s.reference_norm))) { score += 30; reasons.push('Same reference'); }
    if (overlap(tokens(s.payee), lineTokens)) { score += 20; reasons.push('Name of who was paid'); } else if (overlap(tokens(s.name), lineTokens)) { score += 10; reasons.push('Name of the payment'); }
    if (q || score >= 30) out.push({ kind: 'PAYMENT', score, reasons, matchable: fits, amount_h: s.amount_h, days_apart: dd, date: s.paid_date, ...s });
  }
  const occs = db.prepare(`${OCC_SELECT} WHERE o.cancelled=0 AND o.due_date BETWEEN ? AND ? ORDER BY ABS(julianday(o.due_date) - julianday(?)) LIMIT 600`)
    .all(addDays(line.txn_date, q ? -500 : -120), addDays(line.txn_date, q ? 400 : 60), line.txn_date).map((o) => decorate(o));
  for (const o of occs) {
    if (o.status === 'PAID' || (!o.estimated && o.outstanding_h <= 0)) continue;
    if (q && !hit(o.name, o.payee, o.code, o.invoice_no, o.rp_code)) continue;
    const reasons = []; let score = 0;
    const target = o.estimated ? o.expected_amount_h : o.outstanding_h;
    if (!o.estimated) {
      if (target === avail) { score += 50; reasons.push('Same amount'); } else if (target < avail) { score += 8; reasons.push('Fits in this line'); } else { score += 8; reasons.push('Part payment'); }
    } else if (target > 0 && Math.abs(target - avail) * 5 <= target) { score += 10; reasons.push('Close to the estimate'); }
    const dd = Math.abs(daysBetween(o.due_date, line.txn_date));
    if (dd <= 3) { score += 20; reasons.push('Date close'); } else if (dd <= DATE_WINDOW) { score += 12; reasons.push('Date near'); } else if (dd <= 30) { score += 5; reasons.push('Same month'); }
    const inv = norm(o.invoice_no);
    if (inv && inv.length >= 4 && refText.includes(inv)) { score += 30; reasons.push('Invoice number'); }
    if (overlap(tokens(o.payee), lineTokens)) { score += 20; reasons.push('Name of who was paid'); } else if (overlap(tokens(o.name), lineTokens)) { score += 10; reasons.push('Name of the payment'); }
    if (q || score >= 30) out.push({ kind: o.estimated ? 'NEEDS_INVOICE' : 'DUE', score, reasons, matchable: !o.estimated && target > 0, amount_h: o.estimated ? target : Math.min(target, avail), outstanding_h: o.outstanding_h,
      days_apart: dd, date: o.due_date, occurrence_id: o.id, code: o.code, name: o.name, payee: o.payee, period_key: o.period_key, due_date: o.due_date, invoice_no: o.invoice_no });
  }
  return out.sort((a, b) => b.score - a.score || a.days_apart - b.days_apart).slice(0, 25);
}

// ───────────────────────── supplier payment requests ─────────────────────────
// A request is paid in one transfer, so the bank line must be exactly its total and nothing else may be matched on the line.
const PR_SELECT = `SELECT pr.id AS pr_id, pr.number, pr.status, pr.total_h, pr.approved_at, pr.due_date, pr.paid_date, pr.payment_ref, pr.needs_owner, pr.owner_approved_at, pr.pay_iban,
    COALESCE(pr.pay_supplier_name, s.supplier_name) AS payee, s.supplier_name, pr.supplier_id
  FROM payment_requests pr JOIN suppliers s ON s.id=pr.supplier_id
  WHERE (pr.status='APPROVED' OR (pr.status='PAID' AND NOT EXISTS (SELECT 1 FROM gl_bank_posts g WHERE g.pr_id=pr.id)))`;
const requestReady = (l) => l.direction === 'DEBIT' && !l.aside_at && !l.void_at && !l.booked_kind && l.matched_h === 0;
/**
 *   REQUEST       an approved payment request — matching marks it paid with the bank's date and reference
 *   REQUEST_PAID  a request the CFO already marked paid — matching only ties it to this bank line
 */
function suggestRequests(db, line, search, user) {
  if (line.direction !== 'DEBIT' || line.available_h <= 0) return [];
  const lineText = `${line.description} ${line.beneficiary || ''} ${line.reference || ''}`;
  const lineTokens = tokens(lineText), refText = norm(lineText) || '', digits = lineText.replace(/\s+/g, '').toUpperCase();
  const q = search ? normText(search) : '';
  const ready = requestReady(line), out = [];
  for (const r of db.prepare(`${PR_SELECT} ORDER BY pr.id DESC LIMIT 400`).all()) {
    if (q && !normText(`${r.number} ${r.payee} ${r.supplier_name} ${r.payment_ref || ''}`).includes(q)) continue;
    const reasons = []; let score = 0;
    if (r.total_h === line.amount_h) { score += 50; reasons.push('Same amount'); }
    const num = norm(r.number);
    if (num && refText.includes(num)) { score += 30; reasons.push('Request number'); }
    if (r.status === 'PAID' && r.payment_ref && norm(r.payment_ref)?.length >= 4 && refText.includes(norm(r.payment_ref))) { score += 30; reasons.push('Same reference'); }
    if (r.pay_iban && digits.includes(String(r.pay_iban).toUpperCase())) { score += 25; reasons.push('Supplier IBAN'); }
    else if (overlap(tokens(r.payee), lineTokens) || overlap(tokens(r.supplier_name), lineTokens)) { score += 20; reasons.push('Name of who was paid'); }
    const when = r.status === 'PAID' ? r.paid_date : (r.approved_at || '').slice(0, 10);
    const dd = when ? Math.abs(daysBetween(when, line.txn_date)) : 999;
    if (r.status === 'PAID') { if (dd <= 3) { score += 15; reasons.push('Date close'); } else if (dd <= DATE_WINDOW) { score += 8; reasons.push('Date near'); } }
    else if (when && line.txn_date >= addDays(when, -1) && dd <= 30) { score += 10; reasons.push('Paid after approval'); }
    if (!(q || score >= 50)) continue;
    const waiting = r.status === 'APPROVED' && r.needs_owner && !r.owner_approved_at;
    const why = waiting ? 'Waiting for the administrator to approve' : r.status === 'APPROVED' && user?.role !== 'CFO' ? 'Only the CFO marks a request paid' : r.total_h !== line.amount_h ? 'The amount is different' : !ready ? 'Only a line with nothing else matched' : null;
    out.push({ kind: r.status === 'PAID' ? 'REQUEST_PAID' : 'REQUEST', score, reasons, matchable: !why, why, amount_h: r.total_h, days_apart: dd, date: when, ...r });
  }
  return out;
}
function matchRequest(db, user, lineId, body) {
  return db.tx(() => {
    const l = openLine(db, user, lineId);
    if (l.direction !== 'DEBIT') throw conflict('A payment to a supplier is money going out');
    if (l.aside_at) throw conflict('This bank line is set aside. Bring it back first.');
    if (l.booked_kind === 'REQUEST') throw conflict('This bank line is already matched to a payment request or a staff settlement');
    if (l.booked_kind) throw conflict('This bank line is already booked in the books (Bank Lines to Book). Take it back out there first.');
    if (l.matched_h) throw conflict('Something is already matched on this bank line. A payment request needs the whole line.');
    const pr = db.prepare(`${PR_SELECT} AND pr.id=?`).get(id(body.pr_id, 'payment request'));
    if (!pr) throw conflict('Choose an approved payment request, or a paid one that is not tied to a bank line yet');
    if (pr.total_h !== l.amount_h) throw conflict(`${pr.number} is SAR ${sar(pr.total_h)} but the bank line is SAR ${sar(l.amount_h)}. A payment request is matched only to a line of exactly its amount.`);
    let markedPaid = false;
    if (pr.status === 'APPROVED') {
      // paying is the CFO's step: accounts match only requests the CFO has already marked paid (Ahmed, 2026-12-20)
      if (user.role !== 'CFO') throw new AppError(403, 'Only the CFO marks a payment request paid. Accounts can match it once it is marked paid.');
      const from = `${l.account_name}${l.account_bank ? ` · ${l.account_bank}` : ''}`.slice(0, 120);
      require('./finance').markPaidFromBank(db, user, pr.pr_id, { paid_date: l.txn_date, payment_ref: (l.reference || l.code).slice(0, 80), paid_from: from, line_code: l.code });
      markedPaid = true;
    }
    db.prepare("INSERT INTO gl_bank_posts (line_id, kind, pr_id, note, by_user, at) VALUES (?, 'REQUEST', ?, ?, ?, ?)").run(l.id, pr.pr_id, 'Matched on the bank statement', user.id, now());
    audit(db, user, 'BANK_LINE_MATCHED', 'bank_line', l.id, `${l.code} (SAR ${sar(l.amount_h)}, ${l.txn_date}) matched to payment request ${pr.number} (${pr.payee})${markedPaid ? ' — marked paid' : ''}`);
    return { pr_id: pr.pr_id, number: pr.number, marked_paid: markedPaid };
  });
}
// Only the link goes. A request marked paid stays paid: the money did leave the bank.
function undoRequestMatch(db, user, lineId, body) {
  return db.tx(() => {
    const l = openLine(db, user, lineId);
    const g = db.prepare("SELECT g.*, pr.number FROM gl_bank_posts g JOIN payment_requests pr ON pr.id=g.pr_id WHERE g.line_id=? AND g.kind='REQUEST'").get(l.id);
    if (!g) throw conflict('This bank line is not matched to a payment request');
    const reason = text(body.reason, 'Reason', 300, true);
    S.assertOpen(db, l.txn_date);
    db.prepare('DELETE FROM gl_bank_posts WHERE line_id=?').run(l.id);
    audit(db, user, 'BANK_MATCH_UNDONE', 'bank_line', l.id, `${l.code}: match to payment request ${g.number} undone: ${reason}`);
    return { ok: true };
  });
}

// ───────────────────────── money in: customers ─────────────────────────
/**
 *   INVOICE   one open customer invoice — matching records the money received against it (and the oldest after it)
 *   CUSTOMER  everything a customer owes adds up to the line
 *   RECEIPT   money received that was typed in by hand and is not tied to a bank line yet
 */
function suggestCustomers(db, line, search) {
  if (line.direction !== 'CREDIT' || line.available_h <= 0) return [];
  const AR = require('./receivables');
  const avail = line.available_h, out = [];
  const lineText = `${line.description} ${line.beneficiary || ''} ${line.reference || ''}`;
  const lineTokens = tokens(lineText), refText = norm(lineText) || '';
  const q = search ? normText(search) : '';
  for (const r of db.prepare(`SELECT r.id AS receipt_id, r.number, r.receipt_date, r.amount_h, r.reference, r.customer_id, c.name AS customer_name FROM cust_receipts r JOIN customers c ON c.id=r.customer_id
      WHERE r.status='POSTED' AND r.bank_line_id IS NULL AND r.receipt_date BETWEEN ? AND ? ORDER BY r.receipt_date DESC LIMIT 300`).all(addDays(line.txn_date, q ? -400 : -30), addDays(line.txn_date, q ? 400 : 30))) {
    if (q && !normText(`${r.number} ${r.customer_name} ${r.reference || ''}`).includes(q)) continue;
    const reasons = []; let score = 0;
    if (r.amount_h === avail) { score += 50; reasons.push('Same amount'); } else if (r.amount_h < avail) { score += 8; reasons.push('Fits in this line'); }
    const dd = Math.abs(daysBetween(r.receipt_date, line.txn_date));
    if (dd <= 1) { score += 25; reasons.push('Same date'); } else if (dd <= 3) { score += 18; reasons.push('Date close'); } else if (dd <= DATE_WINDOW) { score += 8; reasons.push('Date near'); }
    const ref = norm(r.reference);
    if (ref && ref.length >= 4 && refText.includes(ref)) { score += 30; reasons.push('Same reference'); }
    if (overlap(tokens(r.customer_name), lineTokens)) { score += 20; reasons.push('Customer name'); }
    if (q || score >= 50) out.push({ kind: 'RECEIPT', score, reasons, matchable: r.amount_h <= avail, why: r.amount_h > avail ? 'More than is left on this line' : null, amount_h: r.amount_h, days_apart: dd, date: r.receipt_date, ...r });
  }
  const openOf = AR.invoiceOpen(db);
  const byCustomer = new Map();
  for (const i of db.prepare(`SELECT i.*, c.name AS customer_name FROM cust_invoices i JOIN customers c ON c.id=i.customer_id WHERE i.kind='INVOICE' AND i.status='ISSUED' ORDER BY COALESCE(i.due_date, i.invoice_date), i.id`).all()) {
    const open = openOf(i).open_h;
    if (open <= 0) continue;
    if (!byCustomer.has(i.customer_id)) byCustomer.set(i.customer_id, { name: i.customer_name, list: [] });
    byCustomer.get(i.customer_id).list.push({ ...i, open_h: open });
  }
  for (const [cid, c] of byCustomer) {
    const named = overlap(tokens(c.name), lineTokens);
    const owed = c.list.reduce((a, i) => a + i.open_h, 0);
    for (const i of c.list) {
      if (q && !normText(`${i.number} ${i.einvoice_no || ''} ${c.name}`).includes(q)) continue;
      const reasons = []; let score = 0;
      if (i.open_h === avail) { score += 50; reasons.push('Same amount'); }
      const nums = [norm(i.number), norm(i.einvoice_no)].filter((x) => x && x.length >= 4);
      if (nums.some((x) => refText.includes(x))) { score += 30; reasons.push('Invoice number'); }
      if (named) { score += 20; reasons.push('Customer name'); }
      const dd = Math.abs(daysBetween(i.due_date || i.invoice_date, line.txn_date));
      if (dd <= DATE_WINDOW) { score += 5; reasons.push('Near the due date'); }
      if (q || score >= 50) out.push({ kind: 'INVOICE', score, reasons, matchable: true, amount_h: Math.min(avail, i.open_h), open_h: i.open_h, days_apart: dd, date: i.due_date || i.invoice_date,
        customer_id: cid, customer_name: c.name, invoice_ids: [i.id], number: i.number, einvoice_no: i.einvoice_no });
    }
    if (c.list.length > 1 && (q ? normText(c.name).includes(q) : true)) {
      const reasons = []; let score = 0;
      if (owed === avail) { score += 50; reasons.push('Same as all they owe'); }
      if (named) { score += 20; reasons.push('Customer name'); }
      if (q || score >= 50) out.push({ kind: 'CUSTOMER', score, reasons, matchable: true, amount_h: Math.min(avail, owed), open_h: owed, days_apart: 0, date: null,
        customer_id: cid, customer_name: c.name, invoice_ids: c.list.map((i) => i.id), number: `${c.list.length} open invoices` });
    }
  }
  return out.sort((a, b) => b.score - a.score || a.days_apart - b.days_apart).slice(0, 25);
}
const bankGl = (db, accountId) => require('./ledger').accountFor(db, `BANK:${accountId}`);
/** body: { receipt_id } to tie money received that is already recorded, or { customer_id, invoice_ids?, amount? } to record it from this line. */
function matchCustomer(db, user, lineId, body) {
  return db.tx(() => {
    const l = openLine(db, user, lineId);
    if (l.direction !== 'CREDIT') throw conflict('Only money coming in can be matched to a customer');
    if (l.booked_kind) throw conflict('This bank line is already booked in the books (Bank Lines to Book). Take it back out there first.');
    if (l.available_h <= 0) throw conflict('This bank line is already fully matched');
    const gl = bankGl(db, l.account_id);
    const AR = require('./receivables');
    if (body.receipt_id) {
      const r = db.prepare("SELECT * FROM cust_receipts WHERE id=? AND status='POSTED'").get(id(body.receipt_id, 'receipt'));
      if (!r) throw notFound('Receipt not found');
      if (r.amount_h > l.available_h) throw conflict(`${r.number} (SAR ${sar(r.amount_h)}) is more than what is left on this bank line (SAR ${sar(l.available_h)})`);
      AR.linkReceiptToBank(db, user, r.id, { bank_gl_id: gl, line_id: l.id, line_code: l.code });
      audit(db, user, 'BANK_LINE_MATCHED', 'bank_line', l.id, `${l.code} (SAR ${sar(l.amount_h)} in, ${l.txn_date}): SAR ${sar(r.amount_h)} matched to ${r.number}`);
      return { receipt_id: r.id, number: r.number, left_h: l.available_h - r.amount_h };
    }
    const amount = body.amount === undefined || body.amount === '' || body.amount === null ? l.available_h : money(body.amount, 'amount');
    if (!amount) throw bad('Enter the amount');
    if (amount > l.available_h) throw conflict(`Only SAR ${sar(l.available_h)} is left on this bank line`);
    const rec = AR.receiptFromBank(db, user, { customer_id: body.customer_id, amount_h: amount, date: l.txn_date, bank_gl_id: gl, reference: l.reference || l.code, line_id: l.id, line_code: l.code,
      invoice_ids: Array.isArray(body.invoice_ids) ? body.invoice_ids.slice(0, 200) : [] });
    audit(db, user, 'BANK_LINE_MATCHED', 'bank_line', l.id, `${l.code} (SAR ${sar(l.amount_h)} in, ${l.txn_date}): SAR ${sar(amount)} received from ${rec.customer_name} — ${rec.number} recorded`);
    return { receipt_id: rec.id, number: rec.number, left_h: l.available_h - amount };
  });
}
function undoCustomerMatch(db, user, receiptId, body) {
  return db.tx(() => {
    const r = db.prepare("SELECT * FROM cust_receipts WHERE id=? AND status='POSTED' AND bank_line_id IS NOT NULL").get(id(receiptId, 'receipt'));
    if (!r) throw notFound('This receipt is not matched to a bank line');
    const l = openLine(db, user, r.bank_line_id);
    restNotBooked(l);
    const reason = text(body.reason, 'Reason', 300, true);
    const out = require('./receivables').unlinkBankReceipt(db, user, r.id, reason);
    audit(db, user, 'BANK_MATCH_UNDONE', 'bank_line', l.id, `${l.code}: match to ${r.number} undone${out.cancelled ? ' — the receipt made from it is cancelled' : ''}: ${reason}`);
    return out;
  });
}

function getLine(db, user, lineId, { search } = {}) {
  canSee(user);
  const l = getLineRow(db, lineId);
  l.matches = db.prepare(`SELECT m.*, u.name AS by_name, x.name AS undone_by_name, p.paid_date, p.reversed_at, o.id AS occurrence_id, o.code AS occ_code, o.period_key, rp.name, COALESCE(s.supplier_name, rp.beneficiary) AS payee
    FROM bank_matches m JOIN users u ON u.id=m.matched_by LEFT JOIN users x ON x.id=m.undone_by JOIN occurrence_payments p ON p.id=m.payment_id JOIN payment_occurrences o ON o.id=p.occurrence_id
    JOIN recurring_payments rp ON rp.id=o.recurring_payment_id LEFT JOIN suppliers s ON s.id=rp.supplier_id WHERE m.line_id=? ORDER BY m.id`).all(l.id);
  const names = db.prepare('SELECT name FROM users WHERE id=?');
  l.created_by_name = names.get(l.created_by)?.name; l.aside_by_name = l.aside_by ? names.get(l.aside_by)?.name : null; l.void_by_name = l.void_by ? names.get(l.void_by)?.name : null;
  l.import_file = l.import_id ? db.prepare('SELECT file_name FROM bank_imports WHERE id=?').get(l.import_id)?.file_name : null;
  l.closed = isClosed(db, l.account_id, l.txn_date);
  l.can_edit = [ACC, CFO].includes(user.role) && !l.closed && !l.void_at; l.can_void = user.role === CFO && !l.closed && !l.void_at;
  const q = text(search, 'Search', 80);
  l.search = q || '';
  l.request = db.prepare(`SELECT g.at, g.by_user, u.name AS by_name, pr.id, pr.number, pr.status, pr.total_h, pr.paid_date, pr.payment_ref, COALESCE(pr.pay_supplier_name, s.supplier_name) AS payee, pr.supplier_id
    FROM gl_bank_posts g JOIN payment_requests pr ON pr.id=g.pr_id JOIN suppliers s ON s.id=pr.supplier_id LEFT JOIN users u ON u.id=g.by_user WHERE g.line_id=? AND g.kind='REQUEST'`).get(l.id) || null;
  l.settlement = require('./expenseclaims').lineSettlement(db, l.id); // a head-office employee paid back (Staff Purchases)
  l.receipts = db.prepare(`SELECT r.id, r.number, r.receipt_date, r.amount_h, r.bank_made, r.customer_id, c.name AS customer_name, u.name AS by_name, r.created_at
    FROM cust_receipts r JOIN customers c ON c.id=r.customer_id JOIN users u ON u.id=r.created_by WHERE r.bank_line_id=? AND r.status='POSTED' ORDER BY r.id`).all(l.id);
  l.transfer = BL.transferOf(db, l.id);
  // the other side of a transfer between our accounts, and a government fee GR recorded, are suggested like the rest; a search looks only at payments and customers
  const links = q || l.transfer ? [] : [...BL.suggestTransfers(db, l), ...(l.direction === 'DEBIT' ? BL.suggestFees(db, l).map((s) => ({ ...s, matchable: user.role === ACC, why: user.role === ACC ? null : 'Only accounts post a fee to the books' })) : [])];
  l.suggestions = !l.can_edit ? [] : l.direction === 'DEBIT' ? [...suggestRequests(db, l, q, user), ...suggest(db, l, q), ...links].sort((a, b) => b.score - a.score || a.days_apart - b.days_apart).slice(0, 25) : [...links, ...suggestCustomers(db, l, q)];
  delete l.fingerprint;
  return l;
}
function addLine(db, user, body) {
  finOnly(user);
  return db.tx(() => {
    const account = getAccount(db, body.account_id);
    if (!account.active) throw conflict('This bank account is switched off');
    const date = reqDate(body.txn_date, 'date');
    if (date > today()) throw bad('The date cannot be in the future');
    if (date < addDays(today(), -366 * 3)) throw bad('The date is too far back');
    mustBeOpen(db, account.id, date);
    const amount = money(body.amount, 'amount');
    if (!amount) throw bad('Enter the amount');
    const direction = oneOf(body.direction || 'DEBIT', ['DEBIT', 'CREDIT'], 'direction');
    const description = text(body.description, 'Description', 500, true), reference = text(body.reference, 'Reference', 120), beneficiary = text(body.beneficiary, 'Beneficiary', 200);
    const fp = fingerprint(account.id, date, direction, amount, reference, description);
    const dups = db.prepare('SELECT code, txn_date, amount_h, description FROM bank_lines WHERE fingerprint=? AND void_at IS NULL LIMIT 5').all(fp)
      .map((d) => ({ what: d.code, detail: `SAR ${sar(d.amount_h)} · ${d.txn_date} · ${d.description.slice(0, 80)}` }));
    const override = resolveDuplicate(user, 'This bank line is already here', dups, body.override_reason);
    const line = insertLine(db, user, { account_id: account.id, txn_date: date, description, amount_h: amount, direction, reference, beneficiary, source: 'MANUAL', fingerprint: fp, kept_duplicate: !!override, dup_reason: override });
    audit(db, user, 'BANK_LINE_ADDED', 'bank_line', line.id, `${line.code} typed in for ${account.name}: SAR ${sar(amount)} ${direction === 'DEBIT' ? 'out' : 'in'} on ${date}`);
    return line;
  });
}

// ───────────────────────── matching ─────────────────────────
function openLine(db, user, lineId) {
  finOnly(user);
  const l = getLineRow(db, lineId);
  if (l.void_at) throw conflict('This bank line is voided');
  if (l.transfer_id) throw conflict('This bank line is one side of a transfer between our own accounts. Undo that pairing first.');
  mustBeOpen(db, l.account_id, l.txn_date);
  return l;
}
// what is left of this line was booked by hand: undoing the match would change that booking without anyone deciding it
const restNotBooked = (l) => { if (l.booked_kind && l.booked_kind !== 'REQUEST') throw conflict('The rest of this bank line is booked in the books (Bank Lines to Book). Take it back out there first.'); };
/** body: { payment_id } to link a payment already recorded, or { occurrence_id, amount? } to record the payment from this line. */
function matchLine(db, user, lineId, body) {
  return db.tx(() => {
    const l = openLine(db, user, lineId);
    if (l.direction !== 'DEBIT') throw conflict('Only money going out can be matched to a payment');
    if (l.aside_at) throw conflict('This bank line is set aside. Bring it back first.');
    if (l.booked_kind && l.booked_kind !== 'REQUEST') throw conflict('This bank line is already booked in the books (Bank Lines to Book). Take it back out there first.');
    if (l.available_h <= 0) throw conflict('This bank line is already fully matched');
    // only a line of an imported statement proves a payment; one typed in by hand does not, unless the CFO matches it
    const cfo = user.role === CFO, proof = cfo || l.source === 'IMPORT';
    let payId, amount, created = 0, proved = 0, o;
    if (body.payment_id) {
      const p = db.prepare('SELECT * FROM occurrence_payments WHERE id=?').get(id(body.payment_id, 'payment'));
      if (!p) throw notFound('Payment not found');
      if (p.reversed_at) throw conflict('This payment is already reversed');
      if (db.prepare('SELECT 1 FROM bank_matches WHERE payment_id=? AND undone_at IS NULL').get(p.id)) throw conflict('This payment is already matched to a bank line');
      if (p.amount_h > l.available_h) throw conflict(`The payment (SAR ${sar(p.amount_h)}) is more than what is left on this bank line (SAR ${sar(l.available_h)})`);
      payId = p.id; amount = p.amount_h; o = getOcc(db, p.occurrence_id);
      if (proof && RC.internal.doConfirm(db, user, p, `by bank line ${l.code}`) && !cfo) proved = 1;
    } else {
      o = getOcc(db, body.occurrence_id);
      amount = body.amount === undefined || body.amount === '' || body.amount === null ? Math.min(o.outstanding_h, l.available_h) : money(body.amount, 'amount');
      if (!amount) throw bad('Enter the amount');
      if (amount > l.available_h) throw conflict(`Only SAR ${sar(l.available_h)} is left on this bank line`);
      payId = payInto(db, user, o, { paid_date: l.txn_date, reference: l.reference ? l.reference.slice(0, 100) : null, note: `From bank line ${l.code}`, override_reason: body.override_reason }, amount, proof).id;
      created = 1; proved = proof && !cfo ? 1 : 0;
    }
    const mid = lastId(db.prepare('INSERT INTO bank_matches (line_id, payment_id, amount_h, created_payment, proved, matched_by, matched_at) VALUES (?,?,?,?,?,?,?)').run(l.id, payId, amount, created, proved, user.id, now()));
    audit(db, user, 'BANK_LINE_MATCHED', 'bank_line', l.id, `${l.code} (SAR ${sar(l.amount_h)}, ${l.txn_date}): SAR ${sar(amount)} matched to ${o.code} (${o.name})${created ? ' — payment recorded' : ''}`);
    const waiting = db.prepare('SELECT confirm_state FROM occurrence_payments WHERE id=?').get(payId).confirm_state === 'WAITING';
    return { id: mid, payment_id: payId, left_h: l.available_h - amount, waiting };
  });
}
// Undoing a match only removes the link. The payment itself stays recorded; reversing it is a separate step. When this
// match was the only proof of the payment and accounts undo it, the payment waits for the CFO again.
function undoMatch(db, user, matchId, body) {
  return db.tx(() => {
    const m = db.prepare('SELECT * FROM bank_matches WHERE id=?').get(id(matchId, 'match'));
    if (!m) throw notFound('Match not found');
    if (m.undone_at) throw conflict('This match is already undone');
    const l = openLine(db, user, m.line_id);
    restNotBooked(l);
    const reason = text(body.reason, 'Reason', 300, true);
    db.prepare('UPDATE bank_matches SET undone_at=?, undone_by=?, undo_reason=? WHERE id=?').run(now(), user.id, reason, m.id);
    audit(db, user, 'BANK_MATCH_UNDONE', 'bank_line', l.id, `${l.code}: match of SAR ${sar(m.amount_h)} undone: ${reason}`);
    const waiting = !!m.proved && user.role !== CFO && RC.internal.waitAgain(db, user, m.payment_id, `match to ${l.code} undone`);
    return { id: m.id, payment_stays: true, waiting };
  });
}
// "Set aside" = this money (or what is left of the line) is not one of the recurring payments: bank fees, supplier purchases, transfers between accounts…
function setAside(db, user, lineId, body) {
  return db.tx(() => {
    const l = openLine(db, user, lineId);
    if (l.direction !== 'DEBIT') throw conflict('Only money going out needs to be set aside');
    if (body.restore === true) {
      if (!l.aside_at) throw conflict('This bank line is not set aside');
      db.prepare('UPDATE bank_lines SET aside_reason=NULL, aside_by=NULL, aside_at=NULL WHERE id=?').run(l.id);
      audit(db, user, 'BANK_LINE_BROUGHT_BACK', 'bank_line', l.id, `${l.code} brought back for matching (was set aside: ${l.aside_reason})`);
      return { id: l.id };
    }
    if (l.aside_at) throw conflict('This bank line is already set aside');
    if (l.rest_h <= 0) throw conflict('This bank line is already fully matched');
    const reason = text(body.reason, 'Reason', 300, true);
    db.prepare('UPDATE bank_lines SET aside_reason=?, aside_by=?, aside_at=? WHERE id=?').run(reason, user.id, now(), l.id);
    audit(db, user, 'BANK_LINE_SET_ASIDE', 'bank_line', l.id, `${l.code}: SAR ${sar(l.rest_h)} set aside: ${reason}`);
    return { id: l.id };
  });
}
function voidLine(db, user, lineId, body) {
  cfoOnly(user, 'void a bank line');
  return db.tx(() => {
    const l = getLineRow(db, lineId);
    if (l.void_at) throw conflict('This bank line is voided');
    mustBeOpen(db, l.account_id, l.txn_date);
    if (l.matched_h > 0) throw conflict('Undo the matches of this bank line before voiding it');
    if (l.transfer_id) throw conflict('Undo the pairing of this bank line with our other account before voiding it');
    const reason = text(body.reason, 'Reason', 300, true);
    db.prepare('UPDATE bank_lines SET void_reason=?, void_by=?, void_at=? WHERE id=?').run(reason, user.id, now(), l.id);
    audit(db, user, 'BANK_LINE_VOIDED', 'bank_line', l.id, `${l.code} (SAR ${sar(l.amount_h)}, ${l.txn_date}) voided: ${reason}`);
    return { id: l.id };
  });
}

// ───────────────────────── reconciliation ─────────────────────────
function monthFigures(db, accountId, month) {
  const lines = db.prepare(`${LINE_SELECT} WHERE l.account_id=? AND l.txn_date BETWEEN ? AND ? AND l.void_at IS NULL ORDER BY l.txn_date, l.id`).all(accountId, `${month}-01`, monthEnd(month)).map(dress);
  const debits = lines.filter((l) => l.direction === 'DEBIT'), credits = lines.filter((l) => l.direction === 'CREDIT'), sum = (list, k) => list.reduce((a, l) => a + l[k], 0);
  const open = debits.filter((l) => l.available_h > 0);
  // money in that is in nobody's books yet: not booked to an account (Bank Lines to Book, including deposits shown by the bank),
  // not tied to a customer receipt. A month cannot close while such a line exists (audit 28 Dec 2026, MO-2).
  const openIn = credits.filter((l) => l.available_h > 0);
  return { lines, open, openIn, figures: { line_count: lines.length, debit_count: debits.length, debit_h: sum(debits, 'amount_h'), matched_h: sum(debits, 'matched_h'), aside_h: sum(debits, 'aside_h'),
    open_count: open.length, open_h: sum(open, 'available_h'), credit_count: credits.length, credit_h: sum(credits, 'amount_h'),
    open_in_count: openIn.length, open_in_h: sum(openIn, 'available_h') } };
}
function reconciliation(db, user, { account_id, month } = {}) {
  canSee(user);
  const accounts = db.prepare('SELECT id, name, active FROM bank_accounts ORDER BY active DESC, name').all();
  const t = today();
  if (!accounts.length) return { accounts, account: null, today: t };
  const account = account_id ? getAccount(db, account_id) : accounts.find((a) => a.active) || accounts[0];
  const m = month === undefined || month === '' ? addDays(`${t.slice(0, 7)}-01`, -1).slice(0, 7) : month;   // last month by default
  if (!isMonth(m)) throw bad('Invalid month');
  const { open, openIn, figures } = monthFigures(db, account.id, m);
  const closing = db.prepare('SELECT c.*, u.name AS by_name FROM bank_closings c JOIN users u ON u.id=c.closed_by WHERE c.account_id=? AND c.month=? AND c.reopened_at IS NULL').get(account.id, m) || null;
  // recorded as paid in this month, by a method that passes through the bank, and not seen on any statement line
  const notAtBank = db.prepare(`${PAY_SELECT} AND p.paid_date BETWEEN ? AND ? AND p.method <> 'CASH' ORDER BY p.paid_date, p.id LIMIT 500`).all(`${m}-01`, monthEnd(m));
  const history = db.prepare(`SELECT c.month, c.closed_at, c.reopened_at, c.reopen_reason, c.note, c.debit_h, u.name AS by_name, r.name AS reopened_by_name FROM bank_closings c JOIN users u ON u.id=c.closed_by LEFT JOIN users r ON r.id=c.reopened_by
    WHERE c.account_id=? ORDER BY c.id DESC LIMIT 24`).all(account.id);
  return { accounts, account: { id: account.id, name: account.name }, month: m, today: t, figures, open: open.slice(0, 500), open_in: openIn.slice(0, 500), not_at_bank: notAtBank, not_at_bank_h: notAtBank.reduce((a, p) => a + p.amount_h, 0),
    closing, history, month_over: monthEnd(m) < t,
    can_close: user.role === CFO && !closing && figures.line_count > 0 && figures.open_count === 0 && figures.open_in_count === 0 && monthEnd(m) < t, can_reopen: user.role === CFO && !!closing };
}
function closeMonth(db, user, body) {
  cfoOnly(user, 'close a month');
  return db.tx(() => {
    const account = getAccount(db, body.account_id);
    if (!isMonth(body.month)) throw bad('Invalid month');
    if (monthEnd(body.month) >= today()) throw conflict('A month can be closed only after it has ended');
    if (isClosed(db, account.id, `${body.month}-01`)) throw conflict('This month is already closed');
    const { figures } = monthFigures(db, account.id, body.month);
    if (!figures.line_count) throw conflict('There are no bank lines in this month. Import the statement first.');
    if (figures.open_count) throw conflict(`${figures.open_count} bank line(s) of this month are still to match or set aside`);
    if (figures.open_in_count) throw conflict(`${figures.open_in_count} money-in line(s) of this month are not in the books yet. Book each one to an account or match it to a customer first.`);
    const cid = lastId(db.prepare('INSERT INTO bank_closings (account_id, month, debit_h, matched_h, aside_h, line_count, note, closed_by, closed_at) VALUES (?,?,?,?,?,?,?,?,?)')
      .run(account.id, body.month, figures.debit_h, figures.matched_h, figures.aside_h, figures.line_count, text(body.note, 'Note', 300), user.id, now()));
    audit(db, user, 'BANK_MONTH_CLOSED', 'bank_account', account.id, `${account.name}: ${body.month} closed — SAR ${sar(figures.matched_h)} matched, SAR ${sar(figures.aside_h)} set aside`);
    return { id: cid };
  });
}
function reopenMonth(db, user, body) {
  cfoOnly(user, 'reopen a month');
  return db.tx(() => {
    const account = getAccount(db, body.account_id);
    if (!isMonth(body.month)) throw bad('Invalid month');
    const c = db.prepare('SELECT id FROM bank_closings WHERE account_id=? AND month=? AND reopened_at IS NULL').get(account.id, body.month);
    if (!c) throw conflict('This month is not closed');
    const reason = text(body.reason, 'Reason', 300, true);
    db.prepare('UPDATE bank_closings SET reopened_at=?, reopened_by=?, reopen_reason=? WHERE id=?').run(now(), user.id, reason, c.id);
    audit(db, user, 'BANK_MONTH_REOPENED', 'bank_account', account.id, `${account.name}: ${body.month} reopened: ${reason}`);
    return { id: c.id };
  });
}

module.exports = { listAccounts, saveAccount, importStatement, listImports, getImport, listLines, getLine, addLine, matchLine, undoMatch, setAside, voidLine,
  matchRequest, undoRequestMatch, matchCustomer, undoCustomerMatch, saveLayout,
  reconciliation, closeMonth, reopenMonth, toMatchCount, parseAmount, parseDate, guessOrder, internal: { normText } };
