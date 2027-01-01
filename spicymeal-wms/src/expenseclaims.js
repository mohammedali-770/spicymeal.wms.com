'use strict';
// Staff purchases paid from their own pocket (head office). The way it works today, put into the system:
//   • a head-office employee buys something with their own money and records the purchase here, with the receipt
//     (photo or PDF), what was bought, why, and for which branch (or head office);
//   • accounts check each purchase (expense type, cost centre, VAT, the same receipt claimed before) and accept it,
//     or return it to the employee with a note;
//   • accounts put a person's accepted purchases into one settlement, with the person's bank details from HR;
//   • the CFO approves the settlement and pays the person back, by hand or by matching the bank line;
//   • nobody checks their own (Mohammed, 30 Dec 2026): a purchase an accountant paid or recorded is accepted by another
//     accountant or the CFO, and a settlement with the CFO's own purchases is approved by the administrator.
// The books: each accepted purchase is a cost of its branch / cost centre on the day it was bought (VAT as input VAT
// only on a tax invoice in the company's name); the money is owed to the person until the settlement is paid.
// Nothing is deleted: a mistake is cancelled with a reason and stays on record.
const S = require('./services');

const { AppError, bad, notFound, conflict, id, money, reqDate, audit, now, today, addDays } = S;
const ACC = 'ACCOUNTANT', CFO = 'CFO', ADM = 'ADMIN', GM = 'GENERAL_MANAGER';
// Who may record a purchase: the head-office logins. Branches, the warehouse and factory, drivers and technicians buy
// through purchase orders and petty cash, not from their own pocket (Ahmed, 29 Dec 2026: "employees in HQ").
const HQ_ROLES = ['ACCOUNTANT', 'CFO', 'ADMIN', 'HR_MANAGER', 'MARKETING', 'GR_OFFICER', 'CALL_CENTER', 'MAINT_SUPERVISOR', 'EMPLOYEE'];
const BOOKS = [ACC, CFO, ADM, GM];
const str = (v, max) => (v === undefined || v === null ? null : String(v).trim().slice(0, max) || null);
const sar = (h) => (h / 100).toFixed(2);
const norm = (s) => String(s || '').toUpperCase().replace(/[^A-Z0-9\u0660-\u0669]/g, '').replace(/^0+(?=\d)/, '');
const MAX_PHOTO_BYTES = 1_500_000, MAX_PHOTOS = 4;

const SQL = `
-- A purchase a head-office employee paid for with their own money.
CREATE TABLE IF NOT EXISTS ec_claims (
  id INTEGER PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,                    -- EC-YYYY-NNNN
  staff_id INTEGER NOT NULL REFERENCES staff(id),   -- who paid
  created_by INTEGER NOT NULL REFERENCES users(id),  -- the login that recorded it
  purchase_date TEXT NOT NULL,
  shop_name TEXT,
  receipt_no TEXT,
  shop_vat_no TEXT,
  tax_invoice INTEGER NOT NULL DEFAULT 0,       -- 1 = a tax invoice in the company's name: its VAT is input VAT
  amount_h INTEGER NOT NULL CHECK (amount_h > 0),   -- paid, VAT included
  vat_h INTEGER NOT NULL DEFAULT 0 CHECK (vat_h >= 0),
  category_id INTEGER NOT NULL REFERENCES expense_categories(id),
  cost_center_id INTEGER REFERENCES cost_centers(id),
  branch_id INTEGER REFERENCES branches(id),    -- empty = head office
  what TEXT NOT NULL,                           -- what was bought
  why TEXT NOT NULL,                            -- why it was needed
  status TEXT NOT NULL CHECK (status IN ('SUBMITTED','RETURNED','ACCEPTED','CANCELLED')),
  settlement_id INTEGER REFERENCES ec_settlements(id),
  check_note TEXT,                              -- accounts' note when returning, or their reason for accepting a doubtful one
  checked_by INTEGER REFERENCES users(id),
  checked_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  cancelled_by INTEGER REFERENCES users(id),
  cancelled_at TEXT,
  cancel_reason TEXT
);
CREATE INDEX IF NOT EXISTS ec_claims_staff ON ec_claims(staff_id, status);
CREATE INDEX IF NOT EXISTS ec_claims_settlement ON ec_claims(settlement_id);
CREATE TABLE IF NOT EXISTS ec_photos (
  id INTEGER PRIMARY KEY,
  claim_id INTEGER NOT NULL REFERENCES ec_claims(id),
  file_name TEXT NOT NULL,
  mime TEXT NOT NULL,
  size INTEGER NOT NULL,
  created_by INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS ec_photos_claim ON ec_photos(claim_id);
-- One person's accepted purchases, paid back together.
CREATE TABLE IF NOT EXISTS ec_settlements (
  id INTEGER PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,                    -- ES-YYYY-NNNN
  staff_id INTEGER NOT NULL REFERENCES staff(id),
  status TEXT NOT NULL CHECK (status IN ('SUBMITTED','APPROVED','PAID','REJECTED','CANCELLED')),
  total_h INTEGER NOT NULL,
  vat_h INTEGER NOT NULL DEFAULT 0,
  pay_name TEXT,                                -- the person's name and bank details as HR had them when it was made
  pay_bank_name TEXT,
  pay_iban TEXT,
  notes TEXT,
  created_by INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL,
  approved_by INTEGER REFERENCES users(id),
  approved_at TEXT,
  rejected_by INTEGER REFERENCES users(id),
  rejected_at TEXT,
  reject_reason TEXT,
  paid_by INTEGER REFERENCES users(id),
  paid_at TEXT,
  paid_date TEXT,
  payment_ref TEXT,
  paid_from TEXT,
  bank_line_id INTEGER REFERENCES bank_lines(id),
  cancelled_at TEXT
);
CREATE INDEX IF NOT EXISTS ec_settlements_staff ON ec_settlements(staff_id, status);
`;

// ───────────────────────── who ─────────────────────────
const staffOf = (db, user) => db.prepare('SELECT staff_id FROM hr_logins WHERE user_id=?').get(user.id)?.staff_id ?? null;
const canSubmit = (user) => { if (!HQ_ROLES.includes(user.role)) throw new AppError(403, 'Only head-office staff record purchases paid from their own pocket'); };
const seeAll = (user) => { if (!BOOKS.includes(user.role)) throw new AppError(403, 'Accounts access only'); };
const accOnly = (user) => { if (user.role !== ACC) throw new AppError(403, 'Only accounts can do this'); };
const cfoOnly = (user) => { if (user.role !== CFO) throw new AppError(403, 'Only the CFO can do this'); };

// People who may be the buyer: active staff who are not at a branch (head office, warehouse, factory and the like).
const hqStaff = (db) => db.prepare("SELECT id, staff_no, name, name_en, job_title, department, workplace FROM staff WHERE status='ACTIVE' AND branch_id IS NULL ORDER BY name").all();
// Who paid. An employee login is its own person (HR links the login to the file). A role login (accounts, marketing, HR...)
// is often shared, so it names the person from the head-office staff list; its own linked person is the default.
function buyerFor(db, user, staffId) {
  const mine = staffOf(db, user);
  if (user.role === 'EMPLOYEE') {
    if (!mine) throw new AppError(403, 'Your login is not linked to your employee file yet. Ask HR to link it.');
    if (staffId && id(staffId, 'person') !== mine) throw new AppError(403, 'You can only record your own purchases');
    return mine;
  }
  const sid = staffId ? id(staffId, 'person') : mine;
  if (!sid) throw bad('Choose who paid');
  const s = db.prepare('SELECT id, status, branch_id FROM staff WHERE id=?').get(sid);
  if (!s) throw notFound('Person not found in the staff list');
  if (s.status !== 'ACTIVE') throw bad('This person has left the company');
  if (s.branch_id && sid !== mine) throw bad('Only head-office staff are paid back this way; branches do not buy from their own pocket');
  return sid;
}
const ownsClaim = (db, user, c) => c.created_by === user.id || (staffOf(db, user) != null && staffOf(db, user) === c.staff_id);
const roleOf = (db, userId) => db.prepare('SELECT role FROM users WHERE id=?').get(userId)?.role;
// A purchase that belongs to someone with this role: recorded from such a login, or paid by a person who has one.
const roleOwns = (db, role, c) => roleOf(db, c.created_by) === role || !!db.prepare('SELECT 1 FROM hr_logins l JOIN users u ON u.id=l.user_id WHERE l.staff_id=? AND u.active=1 AND u.role=?').get(c.staff_id, role);
// Who may accept or return a purchase: accounts, and the CFO for an accountant's; never the person whose purchase it is.
const canCheck = (db, user, c) => !ownsClaim(db, user, c) && (user.role === ACC || (user.role === CFO && roleOwns(db, ACC, c)));
function checkerOnly(db, user, c) {
  if (canCheck(db, user, c)) return;
  if ([ACC, CFO].includes(user.role) && ownsClaim(db, user, c)) throw new AppError(403, 'You recorded or paid for this purchase, so another person must check it');
  throw new AppError(403, 'Only accounts can do this');
}
// Who may approve a settlement: the CFO, and the administrator when a purchase in it is the CFO's; never on their own purchases.
const setClaims = (db, st) => db.prepare('SELECT created_by, staff_id FROM ec_claims WHERE settlement_id=?').all(st.id);
const cfoOwned = (db, st) => setClaims(db, st).some((c) => roleOwns(db, CFO, c));
const ownsSettlement = (db, user, st) => setClaims(db, st).some((c) => ownsClaim(db, user, c));
const canDecide = (db, user, st) => (user.role === CFO || (user.role === ADM && cfoOwned(db, st))) && !ownsSettlement(db, user, st);
function deciderOnly(db, user, st) {
  if (canDecide(db, user, st)) return;
  if (user.role === CFO) throw new AppError(403, 'Your own purchases are in this settlement, so the administrator approves it');
  if (user.role === ADM && cfoOwned(db, st)) throw new AppError(403, 'Your own purchases are in this settlement, so another person must approve it');
  throw new AppError(403, 'Only the CFO can do this');
}
const canOpen = (db, user, c) => BOOKS.includes(user.role) || ownsClaim(db, user, c);

// ───────────────────────── options for the form ─────────────────────────
function options(db, user) {
  canSubmit(user);
  const mine = staffOf(db, user);
  const me = mine ? db.prepare('SELECT id, staff_no, name, name_en, job_title FROM staff WHERE id=?').get(mine) : null;
  return {
    today: today(), my_staff_id: mine, me,
    staff: user.role === 'EMPLOYEE' ? (me ? [me] : []) : hqStaff(db),
    pick_person: user.role !== 'EMPLOYEE',
    branches: db.prepare('SELECT id, branch_code, branch_name FROM branches WHERE active=1 ORDER BY branch_name').all(),
    categories: db.prepare('SELECT id, parent_id, name_en, name_ar FROM expense_categories WHERE active=1 ORDER BY COALESCE(parent_id, id), parent_id IS NOT NULL, sort_order, id').all(),
    cost_centers: db.prepare('SELECT id, code, name, branch FROM cost_centers WHERE active=1 ORDER BY code').all(),
    ai: require('./ai').available(db, user).claims === true,
    max_photos: MAX_PHOTOS,
  };
}

// ───────────────────────── reading and writing a purchase ─────────────────────────
function nextCode(db, table, prefix) {
  const y = today().slice(0, 4);
  const last = db.prepare(`SELECT code FROM ${table} WHERE code LIKE ? ORDER BY id DESC LIMIT 1`).get(`${prefix}-${y}-%`);
  return `${prefix}-${y}-${String(last ? Number(last.code.split('-')[2]) + 1 : 1).padStart(4, '0')}`;
}
const CLAIM_SELECT = `SELECT c.*, s.name AS staff_name, s.name_en AS staff_name_en, s.staff_no, s.job_title, br.branch_name, br.branch_code,
    cat.name_en AS category_en, cat.name_ar AS category_ar, cc.code AS cc_code, cc.name AS cc_name,
    uc.name AS created_by_name, uk.name AS checked_by_name, st.code AS settlement_code, st.status AS settlement_status, st.paid_date,
    (SELECT COUNT(*) FROM ec_photos p WHERE p.claim_id=c.id) AS photos
  FROM ec_claims c JOIN staff s ON s.id=c.staff_id LEFT JOIN branches br ON br.id=c.branch_id LEFT JOIN expense_categories cat ON cat.id=c.category_id
  LEFT JOIN cost_centers cc ON cc.id=c.cost_center_id JOIN users uc ON uc.id=c.created_by LEFT JOIN users uk ON uk.id=c.checked_by LEFT JOIN ec_settlements st ON st.id=c.settlement_id`;
// Where a purchase stands, worked out from the purchase and its settlement.
function stage(c) {
  if (c.status === 'CANCELLED') return 'CANCELLED';
  if (c.status === 'RETURNED') return 'RETURNED';
  if (c.status === 'SUBMITTED') return 'WITH_ACCOUNTS';
  if (!c.settlement_id) return 'ACCEPTED';
  return { SUBMITTED: 'WITH_CFO', APPROVED: 'TO_PAY', PAID: 'PAID' }[c.settlement_status] || 'ACCEPTED';
}
const dress = (c) => ({ ...c, stage: stage(c) });

// The fields of a purchase, checked. Accounts may set the expense type, cost centre, branch and VAT; the buyer sets the rest.
function readFields(db, body, cur = null) {
  const o = {};
  const date = reqDate(body.purchase_date || cur?.purchase_date, 'purchase date');
  if (date > today()) throw bad('The purchase date cannot be in the future');
  if (date < addDays(today(), -366)) throw bad('A purchase more than a year old cannot be claimed');
  o.purchase_date = date;
  o.amount_h = money(body.amount, 'amount paid');
  if (o.amount_h == null && cur) o.amount_h = cur.amount_h;
  if (!o.amount_h || o.amount_h <= 0) throw bad('Enter the amount paid, with VAT');
  o.what = str(body.what, 200) ?? cur?.what;
  if (!o.what) throw bad('Say what was bought');
  o.why = str(body.why, 300) ?? cur?.why;
  if (!o.why) throw bad('Say why it was needed');
  // a field the form did not send keeps what the purchase had (a correction of one field, or accounts accepting it)
  const keep = (k, v) => (body[k] === undefined && cur ? cur[k] : v);
  o.shop_name = keep('shop_name', str(body.shop_name, 120));
  o.receipt_no = keep('receipt_no', str(body.receipt_no, 60));
  o.shop_vat_no = keep('shop_vat_no', str(body.shop_vat_no, 20));
  if (o.shop_vat_no && !/^\d{15}$/.test(o.shop_vat_no)) throw bad("The seller's VAT number has 15 digits");
  o.tax_invoice = body.tax_invoice === undefined && cur ? cur.tax_invoice : body.tax_invoice === true || body.tax_invoice === 1 || String(body.tax_invoice ?? '') === '1' ? 1 : 0;
  o.vat_h = body.vat === undefined && cur ? cur.vat_h : money(body.vat, 'VAT') ?? 0;
  if (o.vat_h > o.amount_h) throw bad('The VAT cannot be more than the amount');
  // VAT is claimed back only on a tax invoice made out to the company, with the seller's VAT number on it (ZATCA rule)
  if (o.vat_h && (!o.tax_invoice || !o.shop_vat_no)) throw bad("VAT can only be claimed on a tax invoice in the company's name that shows the seller's VAT number. Otherwise leave the VAT empty: the whole amount is the cost.");
  if (o.tax_invoice && !o.shop_vat_no) throw bad("A tax invoice shows the seller's VAT number: enter it");
  const catId = body.category_id ?? cur?.category_id;
  o.category_id = id(catId, 'expense category');
  if (!db.prepare('SELECT 1 FROM expense_categories WHERE id=? AND active=1').get(o.category_id)) throw bad('Expense category not found');
  const cc = body.cost_center_id === undefined ? cur?.cost_center_id : body.cost_center_id;
  o.cost_center_id = cc ? id(cc, 'cost centre') : null;
  if (o.cost_center_id && !db.prepare('SELECT 1 FROM cost_centers WHERE id=? AND active=1').get(o.cost_center_id)) throw bad('Cost centre not found');
  const br = body.branch_id === undefined ? cur?.branch_id : body.branch_id;
  o.branch_id = br && br !== 'HQ' ? id(br, 'branch') : null;
  if (o.branch_id && !db.prepare('SELECT 1 FROM branches WHERE id=?').get(o.branch_id)) throw bad('Branch not found');
  return o;
}

// A photo or a PDF of the receipt, kept in the file store. Never deleted.
function savePhoto(db, user, claim, data) {
  const buf = Buffer.from(String(data || '').replace(/^data:[^,]*,/, ''), 'base64');
  const isJpeg = buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  const isPng = buf.length > 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  const isPdf = buf.length > 4 && buf.subarray(0, 4).toString('latin1') === '%PDF';
  if (!isJpeg && !isPng && !isPdf) throw bad('That file is not a photo (JPEG or PNG) or a PDF');
  if (buf.length > (isPdf ? 3_000_000 : MAX_PHOTO_BYTES)) throw new AppError(413, 'The file is too large');
  if (db.prepare('SELECT COUNT(*) n FROM ec_photos WHERE claim_id=?').get(claim.id).n >= MAX_PHOTOS) throw conflict(`At most ${MAX_PHOTOS} files on one purchase`);
  const mime = isJpeg ? 'image/jpeg' : isPng ? 'image/png' : 'application/pdf';
  const name = `claim-${claim.id}-${require('node:crypto').randomBytes(8).toString('hex')}.${isJpeg ? 'jpg' : isPng ? 'png' : 'pdf'}`;
  require('./filestore').putFile(db, name, buf);
  return Number(db.prepare('INSERT INTO ec_photos (claim_id, file_name, mime, size, created_by, created_at) VALUES (?,?,?,?,?,?)').run(claim.id, name, mime, buf.length, user.id, now()).lastInsertRowid);
}
const tell = (db, to, n, author) => { try { require('./notify').notify(db, to, n, author); } catch { /* best effort */ } };
const others = (db, ids, owns) => [...new Set(ids)].filter((uid) => !owns({ id: uid }));
// The people who can check this purchase, and those who can approve this settlement: never the one whose money it is.
const checkers = (db, c) => { const N = require('./notify'); return others(db, [...N.roleUsers(db, ACC), ...(roleOwns(db, ACC, c) ? N.roleUsers(db, CFO) : [])], (u) => ownsClaim(db, u, c)); };
const deciders = (db, st) => { const N = require('./notify'); return others(db, [...N.roleUsers(db, CFO), ...(cfoOwned(db, st) ? N.roleUsers(db, ADM) : [])], (u) => ownsSettlement(db, u, st)); };
// Recording for someone else also makes it the recorder's own. When that leaves nobody to check it or approve its payment, it would wait
// for ever, so it is refused at the start; without the recorder's part somebody could have done it.
function secondPersonLeft(db, user, c) {
  const N = require('./notify'), paid = loginsOf(db, c.staff_id);
  if (paid.includes(user.id)) return;
  const left = (roles) => roles.flatMap((r) => N.roleUsers(db, r)).filter((uid) => !paid.includes(uid));
  const stuck = (roles) => { const l = left(roles); return l.length > 0 && l.every((uid) => uid === user.id); };
  if (stuck(roleOwns(db, ACC, c) ? [ACC, CFO] : [ACC]) || stuck(roleOwns(db, CFO, c) ? [CFO, ADM] : [CFO])) throw conflict('If you record this for them, nobody is left to approve it. Ask them to record it from their own login.');
}
const loginsOf = (db, sid) => db.prepare('SELECT u.id FROM hr_logins l JOIN users u ON u.id=l.user_id WHERE l.staff_id=? AND u.active=1').all(sid).map((r) => r.id);
const claimPeople = (db, c) => [...new Set([c.created_by, ...loginsOf(db, c.staff_id)])];

function createClaim(db, user, body) {
  canSubmit(user);
  const sid = buyerFor(db, user, body.staff_id);
  const f = readFields(db, body);
  const photos = Array.isArray(body.photos) ? body.photos.filter(Boolean) : body.photo ? [body.photo] : [];
  if (!photos.length) throw bad('Add a photo or a PDF of the receipt');
  if (photos.length > MAX_PHOTOS) throw bad(`At most ${MAX_PHOTOS} files on one purchase`);
  return db.tx(() => {
    const code = nextCode(db, 'ec_claims', 'EC');
    const t = now();
    const cid = Number(db.prepare(`INSERT INTO ec_claims (code, staff_id, created_by, purchase_date, shop_name, receipt_no, shop_vat_no, tax_invoice, amount_h, vat_h, category_id, cost_center_id, branch_id, what, why, status, created_at, updated_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,'SUBMITTED',?,?)`).run(code, sid, user.id, f.purchase_date, f.shop_name, f.receipt_no, f.shop_vat_no, f.tax_invoice, f.amount_h, f.vat_h, f.category_id, f.cost_center_id, f.branch_id, f.what, f.why, t, t).lastInsertRowid);
    secondPersonLeft(db, user, { created_by: user.id, staff_id: sid });
    for (const p of photos) savePhoto(db, user, { id: cid }, p);
    const c = db.prepare(`${CLAIM_SELECT} WHERE c.id=?`).get(cid);
    audit(db, user, 'CLAIM_SENT', 'ec_claim', cid, `${code}: ${c.staff_name} paid SAR ${sar(f.amount_h)} for ${f.what} (${c.branch_name || 'head office'})`);
    const dups = duplicatesOf(db, c);
    tell(db, checkers(db, c), { kind: 'REQUEST', title: `Purchase ${code} is waiting for your check`, body: `${c.staff_name} paid SAR ${sar(f.amount_h)} for ${f.what}.${dups.length ? ' The receipt number is already on record: check it.' : ''}`, link: '#/staff-claims' }, user);
    return { ...dress(c), duplicates: dups };
  });
}
// The buyer corrects a purchase while accounts have not accepted it; a returned one goes back to accounts on saving.
function updateClaim(db, user, claimId, body) {
  return db.tx(() => {
    const c = db.prepare('SELECT * FROM ec_claims WHERE id=?').get(id(claimId, 'purchase'));
    if (!c) throw notFound('Purchase not found');
    const own = ownsClaim(db, user, c);
    if (!own && user.role !== ACC) throw new AppError(403, 'You cannot change this purchase');
    // once accepted, only accounts correct it, and never the one whose purchase it is: that would undo the second look
    if (!['SUBMITTED', 'RETURNED'].includes(c.status) && !(user.role === ACC && !own && c.status === 'ACCEPTED' && !c.settlement_id)) throw conflict('This purchase can no longer be changed');
    const f = readFields(db, body, c);
    const back = c.status === 'RETURNED' && own;
    db.prepare(`UPDATE ec_claims SET purchase_date=?, amount_h=?, what=?, why=?, shop_name=?, receipt_no=?, shop_vat_no=?, tax_invoice=?, vat_h=?, category_id=?, cost_center_id=?, branch_id=?, status=?, updated_at=? WHERE id=?`)
      .run(f.purchase_date, f.amount_h, f.what, f.why, f.shop_name, f.receipt_no, f.shop_vat_no, f.tax_invoice, f.vat_h, f.category_id, f.cost_center_id, f.branch_id, back ? 'SUBMITTED' : c.status, now(), c.id);
    audit(db, user, back ? 'CLAIM_RESENT' : 'CLAIM_CHANGED', 'ec_claim', c.id, `${c.code} ${back ? 'sent to accounts again' : 'changed'}: SAR ${sar(f.amount_h)}, ${f.what}`);
    if (back) tell(db, checkers(db, c), { kind: 'REQUEST', title: `Purchase ${c.code} was sent again`, body: 'The employee corrected it. Open Staff Purchases to check it.', link: '#/staff-claims' }, user);
    return getClaim(db, user, c.id);
  });
}
function addPhoto(db, user, claimId, { data }) {
  return db.tx(() => {
    const c = db.prepare('SELECT * FROM ec_claims WHERE id=?').get(id(claimId, 'purchase'));
    if (!c) throw notFound('Purchase not found');
    if (c.status === 'CANCELLED') throw conflict('This purchase was cancelled');
    if (!(ownsClaim(db, user, c) && ['SUBMITTED', 'RETURNED'].includes(c.status)) && user.role !== ACC) throw new AppError(403, 'You cannot add files to this purchase');
    const pid = savePhoto(db, user, c, data);
    audit(db, user, 'CLAIM_PHOTO', 'ec_claim', c.id, `${c.code}: receipt file added`);
    return { id: pid };
  });
}
function listPhotos(db, user, claimId) {
  const c = db.prepare('SELECT * FROM ec_claims WHERE id=?').get(id(claimId, 'purchase'));
  if (!c || !canOpen(db, user, c)) throw notFound('Purchase not found');
  return db.prepare('SELECT id, mime, size, created_at FROM ec_photos WHERE claim_id=? ORDER BY id').all(c.id);
}
function getPhoto(db, user, photoId) {
  const ph = db.prepare('SELECT * FROM ec_photos WHERE id=?').get(id(photoId, 'file'));
  const c = ph && db.prepare('SELECT * FROM ec_claims WHERE id=?').get(ph.claim_id);
  if (!c || !canOpen(db, user, c)) throw notFound('Not found');
  const f = require('./filestore').readFile(db, ph.file_name);
  if (!f) throw notFound('Not found');
  return { ...f, mime: ph.mime };
}

// The same receipt claimed before, or paid another way: another purchase here, a petty cash receipt, a supplier invoice
// or a maintenance bill with the same number; and the same person, day and amount even without a number.
function duplicatesOf(db, c) {
  const out = [];
  const key = norm(c.receipt_no);
  const same = (no) => key.length >= 3 && norm(no) === key;
  for (const o of db.prepare("SELECT c.id, c.code, c.receipt_no, c.shop_name, c.purchase_date, c.amount_h, c.staff_id, s.name AS staff_name FROM ec_claims c JOIN staff s ON s.id=c.staff_id WHERE c.id<>? AND c.status<>'CANCELLED'").all(c.id)) {
    if (same(o.receipt_no)) out.push({ kind: 'CLAIM', ref: o.code, who: o.staff_name, date: o.purchase_date, amount_h: o.amount_h, reason: 'Same receipt number' });
    else if (o.staff_id === c.staff_id && o.purchase_date === c.purchase_date && o.amount_h === c.amount_h) out.push({ kind: 'CLAIM', ref: o.code, who: o.staff_name, date: o.purchase_date, amount_h: o.amount_h, reason: 'Same person, day and amount' });
  }
  if (key.length >= 3) {
    for (const o of db.prepare("SELECT m.code, m.receipt_no, m.move_date, m.amount_h, b.name AS box FROM pc_moves m JOIN pc_boxes b ON b.id=m.box_id WHERE m.kind='EXPENSE' AND m.status<>'CANCELLED' AND m.receipt_no IS NOT NULL").all()) {
      if (same(o.receipt_no)) out.push({ kind: 'PETTY', ref: o.code, who: `Petty cash ${o.box}`, date: o.move_date, amount_h: o.amount_h, reason: 'Same receipt number, paid from petty cash' });
    }
    for (const o of db.prepare('SELECT r.id, r.invoice_no, r.received_date, s.supplier_name FROM supplier_receipts r JOIN suppliers s ON s.id=r.supplier_id WHERE r.cancelled_at IS NULL AND r.invoice_no IS NOT NULL').all()) {
      if (same(o.invoice_no)) out.push({ kind: 'SUPPLIER_INVOICE', ref: o.invoice_no, href: `#/invoices/${o.id}`, who: o.supplier_name, date: o.received_date, amount_h: null, reason: 'Same number as a supplier invoice' });
    }
    for (const o of db.prepare('SELECT j.id, j.number, j.invoice_no, j.cost_h, s.supplier_name FROM maint_jobs j LEFT JOIN suppliers s ON s.id=j.contractor_id WHERE j.invoice_no IS NOT NULL').all()) {
      if (same(o.invoice_no)) out.push({ kind: 'MAINTENANCE', ref: o.number, href: `#/maintenance/${o.id}`, who: o.supplier_name || 'Maintenance', date: null, amount_h: o.cost_h, reason: 'Same number as a maintenance bill' });
    }
  }
  return out;
}

function myClaims(db, user) {
  canSubmit(user);
  const mine = staffOf(db, user);
  const rows = db.prepare(`${CLAIM_SELECT} WHERE c.created_by=? OR c.staff_id=? ORDER BY c.purchase_date DESC, c.id DESC LIMIT 300`).all(user.id, mine ?? -1).map(dress);
  for (const r of rows) if (r.stage === 'WITH_CFO') r.waits_admin = cfoOwned(db, { id: r.settlement_id });
  const sum = (st) => rows.filter((r) => r.stage === st).reduce((a, r) => a + r.amount_h, 0);
  return { claims: rows, owed_h: ['ACCEPTED', 'WITH_CFO', 'TO_PAY'].reduce((a, st) => a + sum(st), 0), waiting_h: sum('WITH_ACCOUNTS') + sum('RETURNED'), paid_h: sum('PAID'), my_staff_id: mine };
}
function listClaims(db, user, { stage: st, staff_id } = {}) {
  seeAll(user);
  const w = [], p = [];
  if (staff_id) { w.push('c.staff_id=?'); p.push(id(staff_id, 'person')); }
  let rows = db.prepare(`${CLAIM_SELECT} ${w.length ? `WHERE ${w.join(' AND ')}` : ''} ORDER BY c.purchase_date DESC, c.id DESC LIMIT 1000`).all(...p).map(dress);
  if (st) rows = rows.filter((r) => r.stage === st);
  for (const r of rows) {
    if (r.stage === 'WITH_ACCOUNTS') r.duplicates = duplicatesOf(db, r).length;
    if (['WITH_ACCOUNTS', 'RETURNED'].includes(r.stage)) r.can_check = canCheck(db, user, r);
    if (r.stage === 'WITH_CFO') r.waits_admin = cfoOwned(db, { id: r.settlement_id });
  }
  return rows;
}
function getClaim(db, user, claimId) {
  const c = db.prepare(`${CLAIM_SELECT} WHERE c.id=?`).get(id(claimId, 'purchase'));
  if (!c || !canOpen(db, user, c)) throw notFound('Purchase not found');
  const out = dress(c);
  out.files = db.prepare('SELECT id, mime, size, created_at FROM ec_photos WHERE claim_id=? ORDER BY id').all(c.id);
  if (BOOKS.includes(user.role)) out.duplicates = duplicatesOf(db, c);
  out.history = db.prepare(`SELECT a.at, a.action, a.summary, u.name AS user_name FROM audit_log a LEFT JOIN users u ON u.id=a.user_id WHERE a.entity='ec_claim' AND a.entity_id=? ORDER BY a.id`).all(c.id);
  out.can_edit = (ownsClaim(db, user, c) && ['SUBMITTED', 'RETURNED'].includes(c.status)) || (user.role === ACC && !ownsClaim(db, user, c) && ['SUBMITTED', 'RETURNED', 'ACCEPTED'].includes(c.status) && !c.settlement_id);
  return out;
}

// ───────────────────────── accounts check each purchase ─────────────────────────
// Accept: the purchase is right and goes into the person's next settlement. Accounts may correct the expense type, cost centre,
// branch and VAT first. A purchase whose receipt is already on record needs a reason to be accepted.
function acceptClaim(db, user, claimId, body = {}) {
  return db.tx(() => {
    const c = db.prepare('SELECT * FROM ec_claims WHERE id=?').get(id(claimId, 'purchase'));
    if (!c) throw notFound('Purchase not found');
    checkerOnly(db, user, c);
    if (!['SUBMITTED', 'RETURNED'].includes(c.status)) throw conflict('Only a purchase waiting for accounts can be accepted');
    const f = readFields(db, { ...c, amount: sar(c.amount_h), vat: body.vat ?? sar(c.vat_h), tax_invoice: body.tax_invoice ?? c.tax_invoice, shop_vat_no: body.shop_vat_no ?? c.shop_vat_no, category_id: body.category_id ?? c.category_id, cost_center_id: body.cost_center_id ?? c.cost_center_id, branch_id: body.branch_id ?? c.branch_id ?? 'HQ' }, c);
    const dups = duplicatesOf(db, c);
    const note = str(body.note, 300);
    if (dups.length && !note) throw conflict(`This receipt is already on record (${dups.map((d) => d.ref).join(', ')}). Say why it is accepted anyway, or return it.`);
    S.assertOpen(db, c.purchase_date);
    db.prepare("UPDATE ec_claims SET status='ACCEPTED', vat_h=?, tax_invoice=?, shop_vat_no=?, category_id=?, cost_center_id=?, branch_id=?, check_note=?, checked_by=?, checked_at=?, updated_at=? WHERE id=?")
      .run(f.vat_h, f.tax_invoice, f.shop_vat_no, f.category_id, f.cost_center_id, f.branch_id, note, user.id, now(), now(), c.id);
    audit(db, user, 'CLAIM_ACCEPTED', 'ec_claim', c.id, `${c.code} accepted${note ? `: ${note}` : ''}`);
    tell(db, claimPeople(db, c), { kind: 'REQUEST_UPDATE', title: `Purchase ${c.code} was accepted`, body: 'It goes into your next settlement.', link: '#/my-purchases' }, user);
    return getClaim(db, user, c.id);
  });
}
function returnClaim(db, user, claimId, { note }) {
  return db.tx(() => {
    const c = db.prepare('SELECT * FROM ec_claims WHERE id=?').get(id(claimId, 'purchase'));
    if (!c) throw notFound('Purchase not found');
    checkerOnly(db, user, c);
    if (!['SUBMITTED', 'ACCEPTED'].includes(c.status) || c.settlement_id) throw conflict('This purchase cannot be returned now');
    const why = str(note, 300);
    if (!why) throw bad('Say what the employee should correct');
    db.prepare("UPDATE ec_claims SET status='RETURNED', check_note=?, checked_by=?, checked_at=?, updated_at=? WHERE id=?").run(why, user.id, now(), now(), c.id);
    audit(db, user, 'CLAIM_RETURNED', 'ec_claim', c.id, `${c.code} returned to the employee: ${why}`);
    tell(db, claimPeople(db, c), { kind: 'REQUEST_UPDATE', title: `Purchase ${c.code} needs a correction`, body: why, link: '#/my-purchases' }, user);
    return getClaim(db, user, c.id);
  });
}
// The buyer withdraws a purchase accounts have not accepted; accounts cancel one that is not in a settlement.
function cancelClaim(db, user, claimId, { reason }) {
  return db.tx(() => {
    const c = db.prepare('SELECT * FROM ec_claims WHERE id=?').get(id(claimId, 'purchase'));
    if (!c) throw notFound('Purchase not found');
    if (c.status === 'CANCELLED') throw conflict('Already cancelled');
    if (c.settlement_id) throw conflict('This purchase is in a settlement. Cancel or return the settlement first.');
    const own = ownsClaim(db, user, c);
    if (!(own && ['SUBMITTED', 'RETURNED'].includes(c.status)) && user.role !== ACC) throw new AppError(403, 'You cannot cancel this purchase');
    const why = str(reason, 300);
    if (!why) throw bad('Say why it is cancelled');
    db.prepare("UPDATE ec_claims SET status='CANCELLED', cancelled_by=?, cancelled_at=?, cancel_reason=?, updated_at=? WHERE id=?").run(user.id, now(), why, now(), c.id);
    audit(db, user, 'CLAIM_CANCELLED', 'ec_claim', c.id, `${c.code} cancelled: ${why}`);
    if (!own) tell(db, claimPeople(db, c), { kind: 'REQUEST_UPDATE', title: `Purchase ${c.code} was cancelled by accounts`, body: why, link: '#/my-purchases' }, user);
    return { ok: true };
  });
}

// ───────────────────────── settlements ─────────────────────────
const SET_SELECT = `SELECT st.*, s.name AS staff_name, s.name_en AS staff_name_en, s.staff_no, s.job_title, uc.name AS created_by_name, ua.name AS approved_by_name, ur.name AS rejected_by_name, up.name AS paid_by_name,
    (SELECT COUNT(*) FROM ec_claims c WHERE c.settlement_id=st.id) AS claims, l.code AS bank_line_code, l.txn_date AS bank_line_date
  FROM ec_settlements st JOIN staff s ON s.id=st.staff_id JOIN users uc ON uc.id=st.created_by LEFT JOIN users ua ON ua.id=st.approved_by LEFT JOIN users ur ON ur.id=st.rejected_by LEFT JOIN users up ON up.id=st.paid_by
  LEFT JOIN bank_lines l ON l.id=st.bank_line_id`;
// Accepted purchases not yet in a settlement, grouped by person: what accounts can settle now.
function toSettle(db) {
  const m = new Map();
  for (const c of db.prepare(`${CLAIM_SELECT} WHERE c.status='ACCEPTED' AND c.settlement_id IS NULL ORDER BY c.purchase_date, c.id`).all()) {
    const g = m.get(c.staff_id) || { staff_id: c.staff_id, staff_name: c.staff_name, staff_no: c.staff_no, count: 0, total_h: 0, oldest: c.purchase_date, claim_ids: [] };
    g.count++; g.total_h += c.amount_h; g.claim_ids.push(c.id);
    m.set(c.staff_id, g);
  }
  return [...m.values()].sort((a, b) => a.oldest.localeCompare(b.oldest));
}
function createSettlement(db, user, { staff_id, claim_ids, notes }) {
  accOnly(user);
  const sid = id(staff_id, 'person');
  return db.tx(() => {
    const all = db.prepare("SELECT * FROM ec_claims WHERE staff_id=? AND status='ACCEPTED' AND settlement_id IS NULL ORDER BY purchase_date, id").all(sid);
    const wanted = Array.isArray(claim_ids) && claim_ids.length ? new Set(claim_ids.map((x) => id(x, 'purchase'))) : null;
    const claims = wanted ? all.filter((c) => wanted.has(c.id)) : all;
    if (!claims.length) throw bad('This person has no accepted purchases waiting to be settled');
    if (wanted && claims.length !== wanted.size) throw conflict('Some of these purchases are not accepted, or are already in a settlement');
    const staff = db.prepare('SELECT s.name, s.name_en, p.bank_name, p.iban FROM staff s LEFT JOIN hr_profiles p ON p.staff_id=s.id WHERE s.id=?').get(sid);
    const total = claims.reduce((a, c) => a + c.amount_h, 0), vat = claims.reduce((a, c) => a + c.vat_h, 0);
    const code = nextCode(db, 'ec_settlements', 'ES'), t = now();
    const stId = Number(db.prepare(`INSERT INTO ec_settlements (code, staff_id, status, total_h, vat_h, pay_name, pay_bank_name, pay_iban, notes, created_by, created_at) VALUES (?,?,'SUBMITTED',?,?,?,?,?,?,?,?)`)
      .run(code, sid, total, vat, staff.name, staff.bank_name || null, staff.iban || null, str(notes, 300), user.id, t).lastInsertRowid);
    db.prepare(`UPDATE ec_claims SET settlement_id=?, updated_at=? WHERE id IN (${claims.map(() => '?').join(',')})`).run(stId, t, ...claims.map((c) => c.id));
    if (cfoOwned(db, { id: stId }) && !deciders(db, { id: stId }).length) throw conflict('Nobody can approve these purchases together: the CFO recorded one and the administrator another. Put them in separate settlements.');
    audit(db, user, 'SETTLEMENT_SENT', 'ec_settlement', stId, `${code}: pay back ${staff.name} SAR ${sar(total)} for ${claims.length} purchase${claims.length === 1 ? '' : 's'}${staff.iban ? '' : ' — no IBAN in the HR file'}`);
    for (const c of claims) audit(db, user, 'CLAIM_SETTLEMENT', 'ec_claim', c.id, `${c.code} put in settlement ${code}`);
    tell(db, deciders(db, { id: stId }), { kind: 'REQUEST', title: `Settlement ${code} is waiting for your approval`, body: `Pay back ${staff.name} SAR ${sar(total)}.`, link: `#/staff-claims/${stId}` }, user);
    return getSettlement(db, user, stId);
  });
}
function listSettlements(db, user, { status } = {}) {
  seeAll(user);
  const w = status ? 'WHERE st.status=?' : '', p = status ? [String(status)] : [];
  return db.prepare(`${SET_SELECT} ${w} ORDER BY st.id DESC LIMIT 500`).all(...p).map((st) => (st.status === 'SUBMITTED' ? { ...st, waits_admin: cfoOwned(db, st), can_decide: canDecide(db, user, st) } : st));
}
// Bank lines that could be this payment: money out of exactly its amount, not matched to anything, near the payment day.
function bankCandidates(db, st) {
  const around = st.paid_date || (st.approved_at || st.created_at).slice(0, 10);
  return db.prepare(`SELECT l.id, l.code, l.txn_date, l.description, l.reference, l.amount_h, a.name AS account_name, a.bank_name AS account_bank
    FROM bank_lines l JOIN bank_accounts a ON a.id=l.account_id
    WHERE l.direction='DEBIT' AND l.amount_h=? AND l.void_at IS NULL AND l.aside_at IS NULL AND l.txn_date BETWEEN ? AND ?
      AND NOT ${require('./banklinks').TRANSFER_SQL}
      AND NOT EXISTS (SELECT 1 FROM gl_bank_posts g WHERE g.line_id=l.id)
      AND NOT EXISTS (SELECT 1 FROM bank_matches m WHERE m.line_id=l.id AND m.undone_at IS NULL)
      AND NOT EXISTS (SELECT 1 FROM cust_receipts r WHERE r.bank_line_id=l.id AND r.status='POSTED')
    ORDER BY abs(julianday(l.txn_date) - julianday(?)), l.id LIMIT 10`).all(st.total_h, addDays(around, -21), addDays(around, 21), around);
}
function getSettlement(db, user, stId) {
  const sid = id(stId, 'settlement');
  const st = db.prepare(`${SET_SELECT} WHERE st.id=?`).get(sid);
  if (!st) throw notFound('Settlement not found');
  const own = staffOf(db, user) != null && staffOf(db, user) === st.staff_id;
  if (!BOOKS.includes(user.role) && !own) throw notFound('Settlement not found');
  st.items = db.prepare(`${CLAIM_SELECT} WHERE c.settlement_id=? ORDER BY c.purchase_date, c.id`).all(sid).map(dress);
  // the person's bank details as HR has them today, so a change since the settlement was made shows
  const hr = db.prepare('SELECT bank_name, iban FROM hr_profiles WHERE staff_id=?').get(st.staff_id);
  st.hr_iban_now = hr?.iban || null;
  st.company = require('./finance').getCompany(db);
  if (!own || BOOKS.includes(user.role)) {
    st.history = db.prepare(`SELECT a.at, a.action, a.summary, u.name AS user_name FROM audit_log a LEFT JOIN users u ON u.id=a.user_id WHERE a.entity='ec_settlement' AND a.entity_id=? ORDER BY a.id`).all(sid);
    st.bank_candidates = [ACC, CFO].includes(user.role) && ['APPROVED', 'PAID'].includes(st.status) && !st.bank_line_id ? bankCandidates(db, st) : [];
  }
  if (user.role === GM || own) { st.pay_iban = st.pay_iban ? `…${String(st.pay_iban).slice(-4)}` : null; st.hr_iban_now = st.hr_iban_now ? `…${String(st.hr_iban_now).slice(-4)}` : null; }
  const decide = st.status === 'SUBMITTED' && canDecide(db, user, st);
  st.waits_admin = st.status === 'SUBMITTED' && cfoOwned(db, st);
  st.can = {
    approve: decide, reject: decide || (user.role === CFO && st.status === 'APPROVED'),
    pay: user.role === CFO && st.status === 'APPROVED', cancel: user.role === ACC && st.status === 'SUBMITTED',
    match: [ACC, CFO].includes(user.role) && !st.bank_line_id && (st.status === 'PAID' || (user.role === CFO && st.status === 'APPROVED')),
    unmatch: [ACC, CFO].includes(user.role) && !!st.bank_line_id,
  };
  return st;
}
function settlementPeople(db, st) { return [...new Set([st.created_by, ...loginsOf(db, st.staff_id)])]; }
function approveSettlement(db, user, stId) {
  return db.tx(() => {
    const st = db.prepare('SELECT * FROM ec_settlements WHERE id=?').get(id(stId, 'settlement'));
    if (!st) throw notFound('Settlement not found');
    deciderOnly(db, user, st);
    if (st.status !== 'SUBMITTED') throw conflict('Only a settlement waiting for approval can be approved');
    db.prepare("UPDATE ec_settlements SET status='APPROVED', approved_by=?, approved_at=? WHERE id=?").run(user.id, now(), st.id);
    audit(db, user, 'SETTLEMENT_APPROVED', 'ec_settlement', st.id, `${st.code} approved: SAR ${sar(st.total_h)} to pay back`);
    tell(db, settlementPeople(db, st), { kind: 'REQUEST_UPDATE', title: `Settlement ${st.code} was approved`, body: `SAR ${sar(st.total_h)} will be paid back.`, link: '#/my-purchases' }, user);
    if (user.role !== CFO) tell(db, require('./notify').roleUsers(db, CFO), { kind: 'REQUEST', title: `Settlement ${st.code} is ready to be paid`, body: `Approved by the administrator. Transfer SAR ${sar(st.total_h)}, then record the payment.`, link: `#/staff-claims/${st.id}` }, user);
    return getSettlement(db, user, st.id);
  });
}
// Returned to accounts: the purchases are free to be settled again (after a correction), the settlement stays on record.
function rejectSettlement(db, user, stId, { reason }) {
  return db.tx(() => {
    const st = db.prepare('SELECT * FROM ec_settlements WHERE id=?').get(id(stId, 'settlement'));
    if (!st) throw notFound('Settlement not found');
    if (st.status === 'APPROVED') cfoOnly(user); else deciderOnly(db, user, st);
    if (!['SUBMITTED', 'APPROVED'].includes(st.status)) throw conflict('This settlement cannot be returned now');
    const why = str(reason, 300);
    if (!why) throw bad('Say why it is returned');
    db.prepare("UPDATE ec_settlements SET status='REJECTED', rejected_by=?, rejected_at=?, reject_reason=? WHERE id=?").run(user.id, now(), why, st.id);
    db.prepare('UPDATE ec_claims SET settlement_id=NULL, updated_at=? WHERE settlement_id=?').run(now(), st.id);
    audit(db, user, 'SETTLEMENT_REJECTED', 'ec_settlement', st.id, `${st.code} returned to accounts: ${why}`);
    tell(db, [st.created_by], { kind: 'REQUEST_UPDATE', title: `Settlement ${st.code} was returned by ${user.role === CFO ? 'the CFO' : 'the administrator'}`, body: why, link: `#/staff-claims/${st.id}` }, user);
    return getSettlement(db, user, st.id);
  });
}
function cancelSettlement(db, user, stId, { reason }) {
  accOnly(user);
  return db.tx(() => {
    const st = db.prepare('SELECT * FROM ec_settlements WHERE id=?').get(id(stId, 'settlement'));
    if (!st) throw notFound('Settlement not found');
    if (st.status !== 'SUBMITTED') throw conflict('Only a settlement waiting for the CFO can be cancelled');
    const why = str(reason, 300);
    if (!why) throw bad('Say why it is cancelled');
    db.prepare("UPDATE ec_settlements SET status='CANCELLED', cancelled_at=?, reject_reason=? WHERE id=?").run(now(), why, st.id);
    db.prepare('UPDATE ec_claims SET settlement_id=NULL, updated_at=? WHERE settlement_id=?').run(now(), st.id);
    audit(db, user, 'SETTLEMENT_CANCELLED', 'ec_settlement', st.id, `${st.code} cancelled: ${why}`);
    return { ok: true };
  });
}
function paidFields(db, { paid_date, payment_ref, paid_from }) {
  const d = paid_date ? reqDate(paid_date, 'payment date') : today();
  if (d > today()) throw bad('The payment date cannot be in the future');
  S.assertOpen(db, d);
  const ref = str(payment_ref, 80);
  if (!ref) throw bad('Enter the transfer reference');
  const from = str(paid_from, 120);
  if (!from) throw bad('Say which bank account it was paid from');
  return { d, ref, from };
}
function markPaid(db, user, stId, body) {
  cfoOnly(user);
  return db.tx(() => {
    const st = db.prepare('SELECT * FROM ec_settlements WHERE id=?').get(id(stId, 'settlement'));
    if (!st) throw notFound('Settlement not found');
    if (st.status !== 'APPROVED') throw conflict('Approve the settlement first');
    const { d, ref, from } = paidFields(db, body);
    db.prepare("UPDATE ec_settlements SET status='PAID', paid_by=?, paid_at=?, paid_date=?, payment_ref=?, paid_from=? WHERE id=?").run(user.id, now(), d, ref, from, st.id);
    audit(db, user, 'SETTLEMENT_PAID', 'ec_settlement', st.id, `${st.code} paid on ${d} from ${from} (ref ${ref})`);
    tell(db, settlementPeople(db, st), { kind: 'REQUEST_DONE', title: `Settlement ${st.code} was paid`, body: `SAR ${sar(st.total_h)} was transferred to you on ${d}.`, link: '#/my-purchases' }, user);
    return getSettlement(db, user, st.id);
  });
}
// The bank line that paid the person back. For an approved settlement the CFO's match is the payment itself (the bank's
// date and reference); a settlement already marked paid is only tied to its line, by accounts or the CFO.
function matchBankLine(db, user, stId, { line_id }) {
  return db.tx(() => {
    const st = db.prepare('SELECT * FROM ec_settlements WHERE id=?').get(id(stId, 'settlement'));
    if (!st) throw notFound('Settlement not found');
    if (st.bank_line_id) throw conflict('This settlement is already tied to a bank line');
    if (st.status === 'APPROVED') cfoOnly(user); else if (st.status !== 'PAID') throw conflict('Approve the settlement first'); else if (![ACC, CFO].includes(user.role)) throw new AppError(403, 'Accounts access only');
    const l = db.prepare('SELECT l.*, a.name AS account_name, a.bank_name AS account_bank FROM bank_lines l JOIN bank_accounts a ON a.id=l.account_id WHERE l.id=?').get(id(line_id, 'bank line'));
    if (!l) throw notFound('Bank line not found');
    if (l.direction !== 'DEBIT') throw conflict('Paying someone back is money going out');
    if (l.void_at || l.aside_at) throw conflict('This bank line is set aside or voided');
    if (require('./banklinks').transferOf(db, l.id)) throw conflict('This bank line is one side of a transfer between our own accounts. Undo that pairing first.');
    if (db.prepare('SELECT 1 FROM gl_bank_posts WHERE line_id=?').get(l.id)) throw conflict('This bank line is already matched or booked');
    if (db.prepare('SELECT 1 FROM bank_matches WHERE line_id=? AND undone_at IS NULL').get(l.id) || db.prepare("SELECT 1 FROM cust_receipts WHERE bank_line_id=? AND status='POSTED'").get(l.id)) throw conflict('Something is already matched on this bank line');
    if (l.amount_h !== st.total_h) throw conflict(`${st.code} is SAR ${sar(st.total_h)} but the bank line is SAR ${sar(l.amount_h)}. A settlement is matched only to a line of exactly its amount.`);
    S.assertOpen(db, l.txn_date);
    const from = `${l.account_name}${l.account_bank ? ` · ${l.account_bank}` : ''}`.slice(0, 120);
    if (st.status === 'APPROVED') {
      db.prepare("UPDATE ec_settlements SET status='PAID', paid_by=?, paid_at=?, paid_date=?, payment_ref=?, paid_from=?, bank_line_id=? WHERE id=?").run(user.id, now(), l.txn_date, (l.reference || l.code).slice(0, 80), from, l.id, st.id);
      audit(db, user, 'SETTLEMENT_PAID', 'ec_settlement', st.id, `${st.code} paid on ${l.txn_date} from ${from} — matched to bank line ${l.code}`);
      tell(db, settlementPeople(db, st), { kind: 'REQUEST_DONE', title: `Settlement ${st.code} was paid`, body: `SAR ${sar(st.total_h)} was transferred to you on ${l.txn_date}.`, link: '#/my-purchases' }, user);
    } else {
      db.prepare('UPDATE ec_settlements SET bank_line_id=? WHERE id=?').run(l.id, st.id);
      audit(db, user, 'SETTLEMENT_BANK_MATCHED', 'ec_settlement', st.id, `${st.code} tied to bank line ${l.code} (${l.txn_date})`);
    }
    // the line is taken, as a paid payment request takes its line (bank.js); kind REQUEST with no request = a staff settlement
    db.prepare("INSERT INTO gl_bank_posts (line_id, kind, settlement_id, note, by_user, at) VALUES (?, 'REQUEST', ?, ?, ?, ?)").run(l.id, st.id, `Staff settlement ${st.code}`, user.id, now());
    audit(db, user, 'BANK_LINE_MATCHED', 'bank_line', l.id, `${l.code} (SAR ${sar(l.amount_h)}, ${l.txn_date}) matched to staff settlement ${st.code}`);
    return getSettlement(db, user, st.id);
  });
}
// Only the tie goes: a settlement marked paid stays paid, the money did leave the bank.
function undoBankMatch(db, user, stId, { reason }) {
  if (![ACC, CFO].includes(user.role)) throw new AppError(403, 'Accounts access only');
  return db.tx(() => {
    const st = db.prepare('SELECT st.*, l.code AS line_code, l.txn_date FROM ec_settlements st JOIN bank_lines l ON l.id=st.bank_line_id WHERE st.id=?').get(id(stId, 'settlement'));
    if (!st) throw conflict('This settlement is not tied to a bank line');
    const why = str(reason, 300);
    if (!why) throw bad('Say why the match is undone');
    S.assertOpen(db, st.txn_date);
    db.prepare('DELETE FROM gl_bank_posts WHERE line_id=? AND settlement_id=?').run(st.bank_line_id, st.id);
    db.prepare('UPDATE ec_settlements SET bank_line_id=NULL WHERE id=?').run(st.id);
    audit(db, user, 'BANK_MATCH_UNDONE', 'bank_line', st.bank_line_id, `${st.line_code}: match to staff settlement ${st.code} undone: ${why}`);
    audit(db, user, 'SETTLEMENT_BANK_UNMATCHED', 'ec_settlement', st.id, `${st.code}: bank line ${st.line_code} untied: ${why}`);
    return getSettlement(db, user, st.id);
  });
}
// For the bank statement page: the settlement a bank line pays, if any.
const lineSettlement = (db, lineId) => db.prepare(`SELECT st.id, st.code, st.status, st.total_h, st.paid_date, st.pay_name, g.at, u.name AS by_name FROM gl_bank_posts g JOIN ec_settlements st ON st.id=g.settlement_id LEFT JOIN users u ON u.id=g.by_user WHERE g.line_id=?`).get(lineId) || null;

// The office page in one call: what waits where.
function overview(db, user) {
  seeAll(user);
  const claims = listClaims(db, user);
  const settlements = listSettlements(db, user);
  const count = (st) => claims.filter((c) => c.stage === st);
  return {
    claims, settlements, to_settle: toSettle(db), staff: hqStaff(db),
    counts: { to_check: count('WITH_ACCOUNTS').length, doubtful: count('WITH_ACCOUNTS').filter((c) => c.duplicates).length, accepted_h: count('ACCEPTED').reduce((a, c) => a + c.amount_h, 0),
      with_cfo: settlements.filter((s) => s.status === 'SUBMITTED').length, to_decide: settlements.filter((s) => s.can_decide).length, to_pay_h: settlements.filter((s) => s.status === 'APPROVED').reduce((a, s) => a + s.total_h, 0),
      paid_month_h: settlements.filter((s) => s.status === 'PAID' && (s.paid_date || '').slice(0, 7) === today().slice(0, 7)).reduce((a, s) => a + s.total_h, 0) },
  };
}

// ───────────────────────── the books ─────────────────────────
// A purchase in an approved or paid settlement: its cost (less VAT on a tax invoice) at its branch and cost centre on the day it
// was bought, owed to staff. The payment: owed to staff cleared against the bank account it was paid from.
function glEntries(ctx) {
  const { db } = ctx;
  const ccBranch = require('./ledger').ccBranchMap(db);
  for (const c of db.prepare(`SELECT c.*, s.name AS staff_name, st.code AS st_code FROM ec_claims c JOIN staff s ON s.id=c.staff_id JOIN ec_settlements st ON st.id=c.settlement_id WHERE st.status IN ('APPROVED','PAID') AND c.status='ACCEPTED'`).all()) {
    const b = c.branch_id ?? (c.cost_center_id ? ccBranch.get(c.cost_center_id) ?? null : null);
    const lines = [{ a: ctx.expAccount(c.category_id), v: c.amount_h - c.vat_h, b, cc: c.cost_center_id }, { a: ctx.acc('STAFF_OWED'), v: -c.amount_h }];
    if (c.vat_h) lines.push({ a: ctx.acc('VAT_INPUT'), v: c.vat_h, vb: 'PURCHASES', base: c.amount_h - c.vat_h });
    ctx.add({ source: `ECC:${c.id}`, date: c.purchase_date, ref: c.code, memo: `${c.staff_name} paid for ${c.what} (${c.st_code})`, lines });
  }
  for (const st of db.prepare("SELECT st.*, s.name AS staff_name, l.account_id AS line_account FROM ec_settlements st JOIN staff s ON s.id=st.staff_id LEFT JOIN bank_lines l ON l.id=st.bank_line_id AND l.void_at IS NULL WHERE st.status='PAID'").all()) {
    const bank = st.line_account ? ctx.acc(`BANK:${st.line_account}`) : require('./ledger').paidFromAccount(db, ctx, st.paid_from);
    ctx.add({ source: `ECP:${st.id}`, date: st.paid_date, ref: st.code, memo: `Paid back ${st.staff_name} — ${st.code}`, lines: [{ a: ctx.acc('STAFF_OWED'), v: st.total_h }, { a: bank, v: -st.total_h }] });
  }
}

module.exports = { SQL, HQ_ROLES, options, createClaim, updateClaim, addPhoto, listPhotos, getPhoto, myClaims, listClaims, getClaim, acceptClaim, returnClaim, cancelClaim, duplicatesOf,
  toSettle, createSettlement, listSettlements, getSettlement, approveSettlement, rejectSettlement, cancelSettlement, markPaid, matchBankLine, undoBankMatch, lineSettlement, overview, glEntries, staffOf };
