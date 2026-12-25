'use strict';
// Loading what accounts already had before the system: suppliers from an Excel file, and the supplier invoices still
// owed on the day the books start ("opening invoices").
//
//   • A file is always checked first (nothing saved), then loaded in one go. A supplier that looks like one already here
//     is never added silently: accounts say which one it is. Empty cells never erase what is saved.
//   • An opening invoice is an amount still owed, VAT included. The books take it as money owed to the supplier against
//     "Opening balances" (never as a cost, and without VAT: that was claimed when the invoice came). It is then paid
//     through a payment request like any other invoice.
// All money is integer halalas.
const S = require('./services');
const F = require('./finance');
const GL = require('./ledger');

const { AppError, bad, notFound, conflict, id, reqDate, isDate, audit, now, today, addDays } = S;
const readOnly = (u) => { if (!['ACCOUNTANT', 'CFO'].includes(u.role)) throw new AppError(403, 'Accounts access only'); };
const accOnly = (u) => { if (u.role !== 'ACCOUNTANT') throw new AppError(403, 'Only the accountant can do this'); };
const MAX_ROWS = 2000;
const sar = (h) => (h / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const LIVE = "('SUBMITTED','APPROVED','PAID')";

// ───────────────────────── reading what people type in Excel ─────────────────────────
// Arabic digits and separators → 0-9 . ,  and invisible direction marks removed
const plain = (v) => String(v ?? '').replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, '').replace(/\u00a0/g, ' ')
  .replace(/[٠-٩]/g, (c) => String(c.charCodeAt(0) - 0x660)).replace(/[۰-۹]/g, (c) => String(c.charCodeAt(0) - 0x6f0)).replace(/٫/g, '.').replace(/٬/g, ',').trim();
const shortened = (s) => /^\d(\.\d+)?e\+?\d+$/i.test(s); // 3.00012E+14: Excel cut the number, the digits are gone

function readDate(v, field) {
  const s = plain(v);
  if (!s) return null;
  let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[ T].*)?$/), y, mo, d;
  if (m) [, y, mo, d] = m;
  else if ((m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})(?:[ T].*)?$/))) [, d, mo, y] = m; // day first, as written here
  const iso = m && `${y}-${mo.padStart(2, '0')}-${d.padStart(2, '0')}`;
  if (!iso || !isDate(iso) || Number(y) < 2000 || Number(y) > 2100) throw bad(`Invalid ${field}: ${s.slice(0, 30)} (write it as day/month/year)`);
  return iso;
}
function readAmount(v) {
  const s = plain(v).replace(/SAR|SR|ر\.?\s?س\.?|ريال|﷼/gi, '').replace(/[,\s]/g, '');
  if (!s) throw bad('Enter the amount still owed');
  if (/^(-.+|\(.+\)|.+-)$/.test(s)) throw bad('A negative amount cannot be loaded here: money a supplier owes you goes in a journal');
  if (!/^(\d+(\.\d*)?|\.\d+)$/.test(s)) throw bad(`Invalid amount: ${s.slice(0, 30)}`);
  const h = Math.round(Number(s) * 100);
  if (!h) throw bad('The amount must be more than zero');
  if (h > 100_000_000_00) throw bad('The amount is too large');
  return h;
}
const invKey = (v) => { const s = plain(v).toUpperCase(), k = s.replace(/[\s\-_/.]/g, '').replace(/^0+(?=\d)/, ''); return k || s; };

// ───────────────────────── is it a supplier we already have? ─────────────────────────
const FILLER = new Set(['al', 'el', 'the', 'and', 'for', 'of', 'co', 'company', 'corp', 'corporation', 'inc', 'ltd', 'limited', 'llc', 'est', 'establishment', 'trading', 'group', 'factory',
  'شركة', 'شركه', 'مؤسسة', 'موسسه', 'التجارية', 'تجاريه', 'التجاريه', 'للتجارة', 'للتجاره', 'تجاره', 'المحدودة', 'المحدوده', 'محدوده', 'ذات', 'مسؤولية', 'مسوليه', 'المسوليه', 'مجموعه', 'مصنع', 'ذمم']);
const arabic = (s) => s.replace(/[\u064b-\u065f\u0670\u0640]/g, '').replace(/[أإآٱ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/ؤ/g, 'و').replace(/ئ/g, 'ي');
function words(name) {
  const all = arabic(plain(name).toLowerCase().normalize('NFKC')).replace(/[^\p{L}\p{N}]+/gu, ' ').trim().split(' ').filter(Boolean)
    .map((w) => (/^ال../.test(w) ? w.slice(2) : /^al[a-z]{4,}$/.test(w) ? w.slice(2) : w));
  const real = all.filter((w) => !FILLER.has(w) && w.length > 1);
  return real.length ? real : all;
}
function near(a, b) { // the same word typed with one letter different (two in a long one)
  if (a === b) return true;
  const n = a.length, m = b.length, most = Math.max(n, m) >= 9 ? 2 : 1;
  if (Math.min(n, m) < 5 || Math.abs(n - m) > most) return false;
  let prev = Array.from({ length: m + 1 }, (_, j) => j);
  for (let i = 1; i <= n; i++) { const cur = [i]; for (let j = 1; j <= m; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); prev = cur; }
  return prev[m] <= most;
}
function alike(a, b) {
  if (!a.length || !b.length) return false;
  if (near(a.join(''), b.join(''))) return true;
  const [few, many] = a.length <= b.length ? [a, b] : [b, a];
  return few.some((w) => w.length >= 4) && few.every((w) => many.some((x) => near(w, x)));
}
const digits = (v) => plain(v).replace(/\D/g, '');
function finder(db) {
  const all = db.prepare('SELECT * FROM suppliers ORDER BY supplier_name').all().map((s) => ({ s, name: plain(s.supplier_name).replace(/\s+/g, ' ').toLowerCase(), words: words(s.supplier_name) }));
  return {
    byId: new Map(all.map((x) => [x.s.id, x.s])),
    exact: (name) => { const n = plain(name).replace(/\s+/g, ' ').toLowerCase(); return all.find((x) => x.name === n)?.s || null; },
    // suppliers it could be, the surest first, each with the reason
    like: ({ name, vat_number, cr_number, iban }) => {
      const w = words(name), v = digits(vat_number), c = digits(cr_number), ib = plain(iban).replace(/\s+/g, '').toUpperCase();
      const out = [];
      for (const x of all) {
        const why = v && v === digits(x.s.vat_number) ? 'Same VAT number' : c && c === digits(x.s.cr_number) ? 'Same CR number' : ib && ib === x.s.iban ? 'Same IBAN' : alike(w, x.words) ? 'Similar name' : null;
        if (why) out.push({ id: x.s.id, supplier_name: x.s.supplier_name, why, active: !!x.s.active });
      }
      return out.sort((p, q) => (p.why === 'Similar name') - (q.why === 'Similar name')).slice(0, 6);
    },
  };
}

function rowsOf(body) {
  const rows = S.arr(body.rows, 'rows');
  if (!rows.length) throw bad('The file has no rows');
  if (rows.length > MAX_ROWS) throw bad('At most 2,000 rows at a time');
  return rows.map((r, i) => ({ ...(r && typeof r === 'object' ? r : {}), row: Number(r?.row) || i + 1 }));
}
const counts = (list) => list.reduce((m, r) => { m[r.action] = (m[r.action] || 0) + 1; return m; }, { ADD: 0, UPDATE: 0, SAME: 0, CHOOSE: 0, PROBLEM: 0 });

// ───────────────────────── suppliers from a file ─────────────────────────
const LABEL = { supplier_name: 'Name', vat_number: 'VAT number', cr_number: 'CR number', contact_name: 'Contact person', phone: 'Phone', email: 'Email', address: 'Address', bank_name: 'Bank', iban: 'IBAN', payment_terms_days: 'Payment terms (days)', payment_terms_day: 'Paid on this day of the next month' };
// "20th of next month", "تاريخ 20 من الشهر الجديد", "بداية الشهر القادم": the day of the month after the delivery
const NEXT_MONTH = '(?:next month|the next month|(?:ال)?شهر (?:الجديد|القادم|التالي|المقبل))';
const DAY_OF_NEXT = new RegExp(`^(?:on |the |day |يوم |بتاريخ |تاريخ |في )*(\\d{1,2}) ?(?:st|nd|rd|th)? ?(?:day )?(?:of |from |من |في )?${NEXT_MONTH}$`, 'i');
const START_OF_NEXT = new RegExp(`^(?:at |on |the |في )*(?:start|beginning|first|بداية|بدايه|أول|اول) (?:day )?(?:of |من |يوم من )?${NEXT_MONTH}$`, 'i');
const termsDay = (s) => (START_OF_NEXT.test(s) ? 1 : Number((s.match(DAY_OF_NEXT) || [])[1]) || null);
function ibanOk(s) {
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{10,30}$/.test(s) || (s.startsWith('SA') && s.length !== 24)) return false;
  let r = 0;
  for (const ch of s.slice(4) + s.slice(0, 4)) for (const d of String(parseInt(ch, 36))) r = (r * 10 + Number(d)) % 97;
  return r === 1;
}
function readSupplier(r, saved) { // saved: the IBANs already here; one of those that is wrong must not stop the rest of its row
  const v = {};
  for (const k of Object.keys(LABEL)) { if (k === 'payment_terms_day') continue; const s = plain(r[k]).replace(/\s+/g, ' '); if (s) v[k] = s; } // an empty cell says nothing
  if (!v.supplier_name) throw bad('The supplier name is missing');
  if (v.supplier_name.length > 120) throw bad('The supplier name is too long');
  for (const k of ['vat_number', 'cr_number', 'phone', 'iban']) if (v[k] && shortened(v[k])) throw bad(`Excel shortened the ${LABEL[k]} (${v[k]}): format that column as text and type it again`);
  for (const k of ['vat_number', 'cr_number']) if (v[k]) v[k] = v[k].replace(/\s/g, '');
  if (v.phone && /^5\d{8}$/.test(v.phone.replace(/[\s-]/g, ''))) v.phone = `0${v.phone.replace(/[\s-]/g, '')}`; // Excel drops the first 0 of a mobile
  if (v.iban) {
    v.iban = v.iban.replace(/[\s-]/g, '').toUpperCase();
    if (/^\d{22}$/.test(v.iban)) v.iban = `SA${v.iban}`;
    if (!ibanOk(v.iban) && !saved.has(v.iban)) throw bad(`The IBAN is not correct: ${v.iban.slice(0, 40)}`);
  }
  if (v.payment_terms_days) {
    const m = v.payment_terms_days.match(/^(\d{1,3})(\.0+)?\s*(d|days?|يوم|يوما|يومًا|أيام|ايام)?$/i);
    const day = termsDay(v.payment_terms_days);
    v.payment_terms_day = null; // one or the other
    if (day && day <= 31) { v.payment_terms_day = day; v.payment_terms_days = null; }
    else if (m) v.payment_terms_days = Number(m[1]);
    else if (/^(cash|نقد|نقدا|نقدًا|نقدي)$/i.test(v.payment_terms_days)) v.payment_terms_days = 0;
    else throw bad(`Payment terms must be a number of days, or for example “20 of next month”: ${v.payment_terms_days.slice(0, 30)}`);
  }
  return v;
}

function planSuppliers(db, rows) {
  const find = finder(db);
  const waiting = db.prepare("SELECT number FROM payment_requests WHERE supplier_id=? AND status IN ('SUBMITTED','APPROVED') ORDER BY id LIMIT 1");
  const names = new Map(), taken = new Map(), savedIbans = new Set([...find.byId.values()].map((s) => s.iban).filter(Boolean));
  return rows.map((r) => {
    const out = { row: r.row, supplier_name: plain(r.supplier_name).slice(0, 120) };
    try {
      const v = readSupplier(r, savedIbans);
      out.values = v;
      const key = v.supplier_name.toLowerCase();
      if (names.has(key)) throw bad(`The same supplier is already on row ${names.get(key)}`);
      names.set(key, r.row);
      let cur = find.exact(v.supplier_name);
      if (!cur) {
        const like = find.like({ name: v.supplier_name, ...v });
        if (like.length) {
          out.candidates = like;
          if (r.use === undefined || r.use === null || r.use === '') return { ...out, action: 'CHOOSE' };
          if (r.use !== 'new') { cur = find.byId.get(id(r.use, 'supplier')); if (!cur) throw bad('Supplier not found'); out.use = cur.id; } else out.use = 'new';
        }
      }
      if (v.vat_number && !/^3\d{13}3$/.test(v.vat_number)) out.warning = 'A Saudi VAT number has 15 digits and starts and ends with 3';
      if (v.iban && !ibanOk(v.iban)) out.warning = 'The saved IBAN looks wrong: check it with the supplier';
      if (!cur) return { ...out, action: 'ADD' };
      if (taken.has(cur.id)) throw bad(`Row ${taken.get(cur.id)} is already this supplier`);
      taken.set(cur.id, r.row);
      out.supplier_id = cur.id;
      out.before = { payment_terms_days: cur.payment_terms_days, payment_terms_day: cur.payment_terms_day };
      out.changes = Object.keys(LABEL).filter((k) => v[k] !== undefined && v[k] !== cur[k]).map((k) => ({ field: k, label: LABEL[k], from: cur[k], to: v[k] }));
      if (out.changes.some((c) => ['bank_name', 'iban'].includes(c.field))) {
        const w = waiting.get(cur.id);
        if (w) throw bad(`This supplier has a payment request waiting (${w.number}). Change the bank details after it is paid or cancelled.`);
      }
      return { ...out, action: out.changes.length ? 'UPDATE' : 'SAME' };
    } catch (e) {
      if (!(e instanceof AppError)) throw e;
      return { ...out, action: 'PROBLEM', error: e.message };
    }
  });
}
// commit=false only says what would happen; commit=true saves every row that has no problem, all together.
function importSuppliers(db, user, body) {
  accOnly(user);
  const rows = rowsOf(body);
  return db.tx(() => {
    const plan = planSuppliers(db, rows), n = counts(plan);
    if (body.commit) {
      if (n.CHOOSE) throw bad('Choose which supplier it is on every row marked “Choose”');
      if (!n.ADD && !n.UPDATE) throw bad('There is nothing to load');
      for (const p of plan) {
        if (p.action === 'ADD') p.supplier_id = F.saveSupplier(db, user, null, p.values).id;
        else if (p.action === 'UPDATE') F.saveSupplier(db, user, p.supplier_id, Object.fromEntries(p.changes.map((c) => [c.field, c.to])));
      }
      audit(db, user, 'SUPPLIERS_IMPORTED', 'supplier', null, `Suppliers from a file: ${n.ADD} added, ${n.UPDATE} updated`);
    }
    return { rows: plan, counts: n, saved: !!body.commit };
  });
}

// ───────────────────────── opening invoices ─────────────────────────
// The day the balances are as at: one date for every supplier, the day before the books start.
const DATE_KEY = 'ap.opening_date';
const openingDate = (db) => GL.internal.meta(db, DATE_KEY);
function suggestedDate(db) {
  const start = GL.internal.meta(db, 'gl.start_month');
  if (start) return addDays(`${start}-01`, -1);
  const t = today(); // the month end closest to today
  return Number(t.slice(8)) <= 15 ? addDays(`${t.slice(0, 7)}-01`, -1) : GL.internal.monthEnd(t.slice(0, 7));
}
// An old invoice can be paid in parts: each live request takes an amount off it. requested_h = in live requests (waiting or paid),
// paid_h = in paid requests, left_h = still to request. The request shown is the latest live one.
const REQ = (col) => `(SELECT pr.${col} FROM payment_request_opening x JOIN payment_requests pr ON pr.id=x.request_id WHERE x.opening_id=o.id AND pr.status IN ${LIVE} ORDER BY pr.id DESC LIMIT 1)`;
const SUM = (st) => `COALESCE((SELECT SUM(x.amount_h) FROM payment_request_opening x JOIN payment_requests pr ON pr.id=x.request_id WHERE x.opening_id=o.id AND pr.status IN ${st}), 0)`;
const SELECT = `SELECT o.id, o.supplier_id, s.supplier_name, s.payment_terms_days, s.payment_terms_day, o.invoice_no, o.invoice_date, o.due_date, o.amount_h, o.created_at, ${REQ('id')} AS request_id, ${REQ('number')} AS request_number, ${REQ('status')} AS request_status,
    ${SUM(LIVE)} AS requested_h, ${SUM("('PAID')")} AS paid_h
  FROM supplier_opening_invoices o JOIN suppliers s ON s.id=o.supplier_id WHERE o.removed_at IS NULL`;
// state: PAID (all of it paid) · IN_REQUEST (all of it requested, some still to pay) · PARTLY (part requested, the rest still to request) · MATCHED (nothing requested yet)
const decorate = (o) => ({ ...o, requested_h: Number(o.requested_h), paid_h: Number(o.paid_h), left_h: o.amount_h - Number(o.requested_h), due_date: o.due_date || S.dueFrom(o.invoice_date, o),
  due_from_terms: !o.due_date && !!S.dueFrom(o.invoice_date, o),
  state: Number(o.paid_h) >= o.amount_h ? 'PAID' : Number(o.requested_h) >= o.amount_h ? 'IN_REQUEST' : Number(o.requested_h) > 0 ? 'PARTLY' : 'MATCHED' });
const openInvoices = (db, supplierId) => (supplierId ? db.prepare(`${SELECT} AND o.supplier_id=? ORDER BY o.invoice_date, o.id`).all(id(supplierId, 'supplier'))
  : db.prepare(`${SELECT} ORDER BY s.supplier_name, o.invoice_date, o.id`).all()).map(decorate);
const STILL_OPEN = ['MATCHED', 'PARTLY'];
const payableOpening = (db, supplierId) => openInvoices(db, supplierId).filter((o) => STILL_OPEN.includes(o.state));

// The same money must not also be in an opening journal: a journal line on "Suppliers" naming one of these suppliers, or
// naming nobody (one total for all of them), is the same debt a second time.
function journalClash(db, supplierIds) {
  const ap = GL.accountFor(db, 'AP'), set = new Set(supplierIds.map((x) => `S:${x}`));
  return db.prepare("SELECT number, status, lines FROM gl_journals WHERE kind='OPENING' AND status IN ('PENDING','POSTED') AND reversed_by IS NULL ORDER BY id").all()
    .find((j) => JSON.parse(j.lines).some((l) => l.account_id === ap && (!l.party || set.has(l.party)))) || null;
}
const clashText = (j) => `The opening journal ${j.number} already says what you owe these suppliers, so it would be counted twice. ${j.status === 'PENDING' ? 'Withdraw it' : 'Ask the CFO to reverse it'}, and write it again without the “Suppliers” line (that amount goes to “Opening balances”).`;
function checkOpeningJournal(db, lines) { // called by the ledger before an opening journal is written or posted
  const ap = GL.accountFor(db, 'AP'), mine = lines.filter((l) => l.account_id === ap);
  if (!mine.length) return;
  const have = new Set(db.prepare('SELECT DISTINCT supplier_id FROM supplier_opening_invoices WHERE removed_at IS NULL').all().map((r) => `S:${r.supplier_id}`));
  if (have.size && mine.some((l) => !l.party || have.has(l.party))) throw conflict('What you owe suppliers is already loaded, invoice by invoice, in Supplier Opening Balances. Take the “Suppliers” line out of this journal and put its amount on “Opening balances”.');
}

// an invoice number of this supplier that is already here as a delivery: it is in the books from there
const receiptWith = (db, supplierId, no) => db.prepare('SELECT id, invoice_no FROM supplier_receipts WHERE cancelled_at IS NULL AND supplier_id=? AND invoice_no IS NOT NULL ORDER BY id').all(supplierId).find((r) => invKey(r.invoice_no) === invKey(no)) || null;
const openingWith = (db, supplierId, no) => db.prepare('SELECT * FROM supplier_opening_invoices WHERE supplier_id=? AND removed_at IS NULL ORDER BY id').all(supplierId).find((r) => invKey(r.invoice_no) === invKey(no)) || null;

function readInvoice(r, asAt) {
  const no = plain(r.invoice_no).replace(/\s+/g, ' ');
  if (!no) throw bad('The invoice number is missing');
  if (shortened(no)) throw bad(`Excel shortened the invoice number (${no}): format that column as text and type it again`);
  if (no.length > 60) throw bad('The invoice number is too long');
  const date = readDate(r.invoice_date, 'invoice date');
  if (!date) throw bad('The invoice date is missing');
  if (date > asAt) throw bad(`The invoice is dated after ${asAt}: record it as a delivery instead`);
  const due = readDate(r.due_date, 'due date');
  if (due && due < date) throw bad('The due date is before the invoice date');
  return { invoice_no: no, invoice_date: date, due_date: due, amount_h: readAmount(r.amount) };
}
const FIELDS = [['invoice_no', 'Invoice no.'], ['invoice_date', 'Invoice date'], ['due_date', 'Due date'], ['amount_h', 'Amount']];
const changesOf = (cur, v) => FIELDS.filter(([k]) => (k !== 'due_date' || v.due_date) && k !== 'invoice_no' && cur[k] !== v[k]).map(([k, label]) => ({ field: k, label, from: cur[k], to: v[k] }));

function planOpening(db, rows, asAt) {
  const find = finder(db), seen = new Map(), byId = new Map(openInvoices(db).map((o) => [o.id, o]));
  return rows.map((r) => {
    const out = { row: r.row, supplier_name: plain(r.supplier_name).slice(0, 120), invoice_no: plain(r.invoice_no).slice(0, 60) };
    try {
      if (!out.supplier_name) throw bad('The supplier name is missing');
      const v = readInvoice(r, asAt);
      Object.assign(out, v);
      let sup = find.exact(out.supplier_name);
      if (!sup) {
        const like = find.like({ name: out.supplier_name, vat_number: r.vat_number });
        if (!like.length) throw bad('This supplier is not in the list yet: upload the suppliers first');
        out.candidates = like;
        if (!r.use) return { ...out, action: 'CHOOSE' };
        if (r.use === 'none') throw bad('Left out: this supplier is not in the list');
        sup = find.byId.get(id(r.use, 'supplier'));
        if (!sup) throw bad('Supplier not found');
        out.use = sup.id;
      }
      out.supplier_id = sup.id;
      out.known_as = sup.supplier_name;
      const key = `${sup.id}|${invKey(v.invoice_no)}`;
      if (seen.has(key)) throw bad(`The same invoice is already on row ${seen.get(key)}`);
      seen.set(key, r.row);
      const rec = receiptWith(db, sup.id, v.invoice_no);
      if (rec) throw bad(`Already in the system as delivery #${rec.id}, so it is in the books`);
      const cur = openingWith(db, sup.id, v.invoice_no);
      if (!cur) return { ...out, action: 'ADD' };
      out.opening_id = cur.id;
      out.changes = changesOf(cur, v);
      if (!out.changes.length) return { ...out, action: 'SAME' };
      const live = byId.get(cur.id);
      if (live.requested_h) throw bad(`It is already in payment request ${live.request_number}, so it cannot change`);
      return { ...out, action: 'UPDATE' };
    } catch (e) {
      if (!(e instanceof AppError)) throw e;
      return { ...out, action: 'PROBLEM', error: e.message };
    }
  });
}
const insertOpening = (db, user, supplierId, v) => Number(db.prepare('INSERT INTO supplier_opening_invoices (supplier_id, invoice_no, invoice_date, due_date, amount_h, created_by, created_at) VALUES (?,?,?,?,?,?,?)')
  .run(supplierId, v.invoice_no, v.invoice_date, v.due_date, v.amount_h, user.id, now()).lastInsertRowid);
const updateOpening = (db, user, oid, v) => db.prepare('UPDATE supplier_opening_invoices SET invoice_no=?, invoice_date=?, due_date=?, amount_h=?, updated_by=?, updated_at=? WHERE id=?')
  .run(v.invoice_no, v.invoice_date, v.due_date, v.amount_h, user.id, now(), oid);

// Moves the day the balances are as at (or sets it the first time). Not once one of them was paid, and never in or out of a closed month.
function useDate(db, user, value) {
  const d = reqDate(value, 'date'), cur = openingDate(db);
  S.assertOpen(db, d);
  if (cur === d) return d;
  if (d > addDays(today(), 62)) throw bad('The date is too far ahead');
  const list = openInvoices(db);
  if (cur && list.length) {
    S.assertOpen(db, cur);
    if (list.some((o) => o.state === 'PAID')) throw conflict('Some of these invoices are already paid, so the date cannot change');
    const late = list.find((o) => o.invoice_date > d);
    if (late) throw bad(`Invoice ${late.invoice_no} (${late.supplier_name}) is dated after ${d}`);
  }
  GL.internal.setMeta(db, DATE_KEY, d);
  audit(db, user, 'OPENING_DATE', 'supplier_opening', null, `Supplier opening balances are as at ${d}${cur ? ` (was ${cur})` : ''}`);
  return d;
}
const setOpeningDate = (db, user, body) => { accOnly(user); return db.tx(() => { useDate(db, user, body.as_at); return listOpening(db, user); }); };

function importOpening(db, user, body) {
  accOnly(user);
  const asAt = reqDate(body.as_at, 'date'), rows = rowsOf(body);
  return db.tx(() => {
    if (body.commit) useDate(db, user, asAt); else S.assertOpen(db, asAt);
    const plan = planOpening(db, rows, asAt), n = counts(plan);
    const good = plan.filter((p) => ['ADD', 'UPDATE', 'SAME'].includes(p.action));
    const clash = journalClash(db, [...new Set(good.map((p) => p.supplier_id))]);
    if (body.commit) {
      if (n.CHOOSE) throw bad('Choose which supplier it is on every row marked “Choose”');
      if (!n.ADD && !n.UPDATE) throw bad('There is nothing to load');
      if (clash) throw conflict(clashText(clash));
      for (const p of good) {
        if (p.action === 'ADD') p.opening_id = insertOpening(db, user, p.supplier_id, p);
        else if (p.action === 'UPDATE') { const cur = db.prepare('SELECT due_date FROM supplier_opening_invoices WHERE id=?').get(p.opening_id); updateOpening(db, user, p.opening_id, { ...p, due_date: p.due_date || cur.due_date }); }
      }
      const total = plan.filter((p) => p.action === 'ADD').reduce((a, p) => a + p.amount_h, 0);
      audit(db, user, 'OPENING_IMPORTED', 'supplier_opening', null, `Supplier opening balances from a file: ${n.ADD} added (SAR ${sar(total)}), ${n.UPDATE} updated${n.UPDATE ? `: ${plan.filter((p) => p.action === 'UPDATE').slice(0, 20).map((p) => `${p.known_as} ${p.invoice_no}`).join(', ')}` : ''}`);
    }
    return { as_at: asAt, rows: plan, counts: n, total_h: good.reduce((a, p) => a + p.amount_h, 0), blocked: clash ? clashText(clash) : null, saved: !!body.commit };
  });
}

// One invoice typed by hand, or corrected.
function saveOpening(db, user, openingId, body) {
  accOnly(user);
  return db.tx(() => {
    const cur = openingId ? openInvoices(db).find((o) => o.id === id(openingId)) : null;
    if (openingId && !cur) throw notFound('Invoice not found');
    if (cur?.requested_h) throw conflict(`It is already in payment request ${cur.request_number}, so it cannot change`);
    const asAt = openingDate(db) || useDate(db, user, body.as_at || suggestedDate(db));
    S.assertOpen(db, asAt);
    const v = readInvoice(body, asAt), sid = cur ? cur.supplier_id : id(body.supplier_id, 'supplier');
    const sup = db.prepare('SELECT id, supplier_name FROM suppliers WHERE id=?').get(sid);
    if (!sup) throw notFound('Supplier not found');
    const rec = receiptWith(db, sid, v.invoice_no), twin = openingWith(db, sid, v.invoice_no);
    if (rec) throw conflict(`Already in the system as delivery #${rec.id}, so it is in the books`);
    if (twin && twin.id !== cur?.id) throw conflict(`Invoice ${twin.invoice_no} is already in the list for this supplier`);
    const clash = journalClash(db, [sid]);
    if (clash) throw conflict(clashText(clash));
    if (cur) updateOpening(db, user, cur.id, v); else insertOpening(db, user, sid, v);
    audit(db, user, cur ? 'OPENING_CHANGED' : 'OPENING_ADDED', 'supplier_opening', cur?.id ?? null, `Opening invoice ${v.invoice_no} of ${sup.supplier_name} ${cur ? 'changed' : 'added'}: ${cur && cur.amount_h !== v.amount_h ? `SAR ${sar(cur.amount_h)} → ` : ''}SAR ${sar(v.amount_h)}`);
    return listOpening(db, user);
  });
}
function removeOpening(db, user, openingId) {
  accOnly(user);
  return db.tx(() => {
    const cur = openInvoices(db).find((o) => o.id === id(openingId));
    if (!cur) throw notFound('Invoice not found');
    if (cur.requested_h) throw conflict(`It is already in payment request ${cur.request_number}, so it cannot be removed`);
    S.assertOpen(db, openingDate(db));
    db.prepare('UPDATE supplier_opening_invoices SET removed_at=?, removed_by=? WHERE id=?').run(now(), user.id, cur.id);
    audit(db, user, 'OPENING_REMOVED', 'supplier_opening', cur.id, `Opening invoice ${cur.invoice_no} of ${cur.supplier_name} removed: SAR ${sar(cur.amount_h)}`);
    return listOpening(db, user);
  });
}

function listOpening(db, user) {
  readOnly(user);
  const saved = openingDate(db), asAt = saved || suggestedDate(db), rows = openInvoices(db);
  const sup = new Map();
  for (const o of rows) {
    if (!sup.has(o.supplier_id)) sup.set(o.supplier_id, { supplier_id: o.supplier_id, supplier_name: o.supplier_name, invoices: 0, total_h: 0, paid_h: 0 });
    const x = sup.get(o.supplier_id);
    x.invoices++; x.total_h += o.amount_h; x.paid_h += o.paid_h;
  }
  // deliveries recorded up to that day without an invoice number: one of them may be on the list too, and only a person can tell
  const maybe = sup.size ? db.prepare(`SELECT r.supplier_id, COUNT(*) n FROM supplier_receipts r WHERE r.cancelled_at IS NULL AND r.received_date<=? AND r.invoice_no IS NULL GROUP BY r.supplier_id`).all(asAt).filter((r) => sup.has(r.supplier_id))
    .map((r) => ({ supplier_id: r.supplier_id, supplier_name: sup.get(r.supplier_id).supplier_name, deliveries: r.n })) : [];
  const total = rows.reduce((a, o) => a + o.amount_h, 0), paid = rows.reduce((a, o) => a + o.paid_h, 0);
  return { as_at: asAt, date_saved: !!saved, today: today(), closed: S.isLocked(db, asAt), can_edit: user.role === 'ACCOUNTANT', rows, by_supplier: [...sup.values()], maybe_twice: maybe,
    totals: { invoices: rows.length, total_h: total, paid_h: paid, left_h: total - paid } };
}

// ───────────────────────── in the books ─────────────────────────
function glEntries(ctx) {
  const { db } = ctx, date = openingDate(db);
  if (!date) return;
  for (const o of db.prepare('SELECT o.id, o.supplier_id, o.invoice_no, o.invoice_date, o.amount_h, s.supplier_name FROM supplier_opening_invoices o JOIN suppliers s ON s.id=o.supplier_id WHERE o.removed_at IS NULL').all()) {
    ctx.add({ source: `SOI:${o.id}`, date, ref: o.invoice_no, memo: `Owed when the books started — ${o.supplier_name} (invoice ${o.invoice_no} of ${o.invoice_date})`,
      lines: [{ a: ctx.acc('OPENING'), v: o.amount_h }, { a: ctx.acc('AP'), v: -o.amount_h, p: `S:${o.supplier_id}` }] });
  }
}
// A payment dated on or before that day is already inside the balances: the list says these were still owed then.
function checkPaidDate(db, prId, paidDate) {
  const d = openingDate(db);
  if (d && paidDate <= d && db.prepare('SELECT 1 FROM payment_request_opening WHERE request_id=? LIMIT 1').get(prId)) throw bad(`These invoices were still owed on ${d}, so the payment must be dated after that day`);
}

module.exports = { importSuppliers, importOpening, listOpening, saveOpening, removeOpening, setOpeningDate, openInvoices, payableOpening, STILL_OPEN, openingWith, checkOpeningJournal, checkPaidDate, glEntries,
  internal: { alike, words, readDate, readAmount, ibanOk, invKey, plain } };
