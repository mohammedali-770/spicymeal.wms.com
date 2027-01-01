'use strict';
// Petty cash: a box of cash at head office. Branches keep no petty cash and have no access here.
//   • Accounts top a box up from a bank or cash account, and take money back.
//   • Accounts record spending with the receipt number. Up to the second-eye amount (Settings, default SAR 500) it is posted
//     at once; above it the record waits for another accountant or the CFO, never the one who entered it (audit MO-4).
//     (Records left waiting from when branches could send them are posted or returned the same way.)
//   • Counting the box books any shortage or extra cash automatically.
// Nothing is deleted: a mistake is cancelled with a reason and stays on record. Every posted movement is in the books.
const S = require('./services');

const { AppError, bad, notFound, conflict, id, money, reqDate, audit, now, today } = S;
const ACC = 'ACCOUNTANT', CFO = 'CFO', ADM = 'ADMIN';
const str = (v, max) => (v === undefined || v === null ? null : String(v).trim().slice(0, max) || null);
const sar = (h) => (h / 100).toFixed(2);
const KINDS = ['TOPUP', 'EXPENSE', 'COUNT', 'RETURN'];

// Spending or money taken back above this amount waits for a second eye (app_meta petty.second_eye_h, halalas; the CFO sets it).
const DEFAULT_SECOND_EYE_H = 50000;
function secondEye(db) { const v = Number(db.prepare("SELECT value FROM app_meta WHERE key='petty.second_eye_h'").get()?.value); return Number.isFinite(v) && v >= 0 ? v : DEFAULT_SECOND_EYE_H; }
function getSettings(db, user) { seeAll(user); return { second_eye_h: secondEye(db) }; }
function setSettings(db, user, body) {
  if (user.role !== CFO) throw new AppError(403, 'Only the CFO can change the petty cash settings');
  const h = money(body.second_eye, 'second-eye amount');
  if (h == null || h < 0) throw bad('Enter the amount above which a second person must post');
  db.prepare("INSERT INTO app_meta (key, value) VALUES ('petty.second_eye_h', ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").run(String(h));
  audit(db, user, 'PETTY_SETTINGS', 'app_meta', 0, `Petty cash second-eye amount set to SAR ${sar(h)}`);
  return { second_eye_h: h };
}

function seeAll(user) { if (![ACC, CFO, ADM].includes(user.role)) throw new AppError(403, 'No access to petty cash'); }

// What the books say a box holds: posted top-ups less posted spending and money taken back, plus count differences.
function balances(db, upTo = null) {
  const m = new Map();
  for (const r of db.prepare(`SELECT box_id, kind, amount_h, book_h FROM pc_moves WHERE status='POSTED' ${upTo ? 'AND move_date<=?' : ''}`).all(...(upTo ? [upTo] : []))) {
    const d = r.kind === 'TOPUP' ? r.amount_h : r.kind === 'COUNT' ? r.amount_h - (r.book_h ?? r.amount_h) : -r.amount_h;
    m.set(r.box_id, (m.get(r.box_id) || 0) + d);
  }
  return m;
}
function bookOf(db, boxId, date, exceptId = 0) {
  return db.prepare(`SELECT kind, amount_h, book_h FROM pc_moves WHERE box_id=? AND status='POSTED' AND move_date<=? AND id<>?`).all(boxId, date, exceptId)
    .reduce((s, r) => s + (r.kind === 'TOPUP' ? r.amount_h : r.kind === 'COUNT' ? r.amount_h - (r.book_h ?? r.amount_h) : -r.amount_h), 0);
}

// What a record does to the balance of its box.
const effect = (m) => (m.kind === 'TOPUP' ? m.amount_h : m.kind === 'COUNT' ? m.amount_h - (m.book_h ?? m.amount_h) : -m.amount_h);
// The first count that had this record in the box when it was counted: a count of a later day, or one of the same day if
// the record was there first (or accounts said it was paid before the count).
function nextCount(db, m) {
  return db.prepare(`SELECT * FROM pc_moves WHERE box_id=? AND kind='COUNT' AND status='POSTED' AND id<>? AND (move_date>? OR (move_date=? AND (id>? OR ?=1)))
    ORDER BY move_date, id LIMIT 1`).get(m.box_id, m.id || 0, m.move_date, m.move_date, m.id || Number.MAX_SAFE_INTEGER, m.before_count ? 1 : 0);
}
// A record added or cancelled before a count: the cash counted stays, what the books said changes, so the shortage follows.
function recount(db, user, m, delta) {
  const c = delta ? nextCount(db, m) : null;
  if (!c || c.book_h == null) return null;
  const book = c.book_h + delta;
  db.prepare('UPDATE pc_moves SET book_h=? WHERE id=?').run(book, c.id);
  const say = (b) => (c.amount_h === b ? 'no difference' : `${c.amount_h < b ? 'short' : 'extra'} ${sar(Math.abs(c.amount_h - b))}`);
  audit(db, user, 'PETTY_RECOUNTED', 'pc_move', c.id, `${c.code} count of ${c.move_date}: ${say(c.book_h)} → ${say(book)}, because ${m.code} is dated before it`);
  return { code: c.code, date: c.move_date, diff_h: c.amount_h - book };
}
// Cash that was not in the box cannot have been spent from it.
function enoughCash(db, m) {
  const c = nextCount(db, m);
  const later = c ? c.book_h ?? c.amount_h : balances(db).get(m.box_id) || 0;
  const had = m.before_count && c?.move_date === m.move_date ? later : Math.min(later, bookOf(db, m.box_id, m.move_date, m.id || 0));
  if (m.amount_h > had) throw conflict(`The books say the box held only SAR ${sar(Math.max(0, had))}. Check the amount and the date, or record the top-up first.`);
}

function listBoxes(db, user) {
  seeAll(user);
  const bal = balances(db);
  const pend = new Map(db.prepare("SELECT box_id, COUNT(*) n, SUM(CASE WHEN kind='EXPENSE' THEN amount_h ELSE 0 END) s FROM pc_moves WHERE status='PENDING' GROUP BY box_id").all().map((r) => [r.box_id, r]));
  const counted = new Map(db.prepare("SELECT box_id, MAX(move_date) d FROM pc_moves WHERE kind='COUNT' AND status='POSTED' GROUP BY box_id").all().map((r) => [r.box_id, r.d]));
  return db.prepare('SELECT b.*, br.branch_name FROM pc_boxes b LEFT JOIN branches br ON br.id=b.branch_id ORDER BY b.active DESC, b.name').all()
    .map((b) => ({ ...b, balance_h: bal.get(b.id) || 0, last_count: counted.get(b.id) || null, pending: pend.get(b.id)?.n || 0, pending_h: pend.get(b.id)?.s || 0,
      low: b.active && b.low_h > 0 && (bal.get(b.id) || 0) < b.low_h, topup_needed_h: Math.max(0, b.float_h - (bal.get(b.id) || 0)) }));
}
function saveBox(db, user, boxId, body) {
  if (user.role !== ACC) throw new AppError(403, 'Only accounts can set up petty cash boxes');
  const name = str(body.name, 80);
  if (!name) throw bad('Enter a name for the box');
  const branch = null; // boxes are kept at head office only: branches have no petty cash
  const float = money(body.float, 'usual amount') ?? 0, low = money(body.low, 'reminder level') ?? 0;
  return db.tx(() => {
    if (boxId) {
      const b = db.prepare('SELECT * FROM pc_boxes WHERE id=?').get(id(boxId, 'box'));
      if (!b) throw notFound('Box not found');
      if (db.prepare('SELECT 1 FROM pc_boxes WHERE name=? AND id<>?').get(name, b.id)) throw conflict('Another box has this name');
      const active = body.active === undefined ? b.active : body.active ? 1 : 0;
      if (!active && (balances(db).get(b.id) || 0) !== 0) throw conflict('Take the cash back (or count it) before switching the box off: the books say it still holds money');
      db.prepare('UPDATE pc_boxes SET name=?, branch_id=?, float_h=?, low_h=?, active=? WHERE id=?').run(name, branch, float, low, active, b.id);
      audit(db, user, 'PETTY_BOX_UPDATED', 'pc_box', b.id, `Petty cash box ${name} updated`);
      return { id: b.id };
    }
    if (db.prepare('SELECT 1 FROM pc_boxes WHERE name=?').get(name)) throw conflict('Another box has this name');
    const nid = Number(db.prepare('INSERT INTO pc_boxes (name, branch_id, float_h, low_h, created_by, created_at) VALUES (?,?,?,?,?,?)').run(name, branch, float, low, user.id, now()).lastInsertRowid);
    audit(db, user, 'PETTY_BOX_CREATED', 'pc_box', nid, `Petty cash box ${name} added`);
    return { id: nid };
  });
}

function nextCode(db) {
  const y = today().slice(0, 4);
  const last = db.prepare('SELECT code FROM pc_moves WHERE code LIKE ? ORDER BY id DESC LIMIT 1').get(`PC-${y}-%`);
  return `PC-${y}-${String(last ? Number(last.code.split('-')[2]) + 1 : 1).padStart(4, '0')}`;
}
const MOVE_SELECT = `SELECT m.*, (SELECT COUNT(*) FROM pc_photos ph WHERE ph.move_id=m.id) AS photos, b.name AS box_name, b.branch_id, br.branch_name, c.name_en AS category_en, c.name_ar AS category_ar, a.code AS account_code, a.name_en AS account_en, a.name_ar AS account_ar,
    uc.name AS created_by_name, ud.name AS decided_by_name
  FROM pc_moves m JOIN pc_boxes b ON b.id=m.box_id LEFT JOIN branches br ON br.id=b.branch_id LEFT JOIN expense_categories c ON c.id=m.category_id
  LEFT JOIN gl_accounts a ON a.id=m.account_id LEFT JOIN users uc ON uc.id=m.created_by LEFT JOIN users ud ON ud.id=m.decided_by`;

function listMoves(db, user, { box_id, status, from, to } = {}) {
  seeAll(user);
  const w = [], p = [];
  if (box_id) { w.push('m.box_id=?'); p.push(id(box_id, 'box')); }
  if (status) { w.push('m.status=?'); p.push(String(status)); }
  if (from) { w.push('m.move_date>=?'); p.push(reqDate(from, 'from')); }
  if (to) { w.push('m.move_date<=?'); p.push(reqDate(to, 'to')); }
  return db.prepare(`${MOVE_SELECT} ${w.length ? `WHERE ${w.join(' AND ')}` : ''} ORDER BY m.move_date DESC, m.id DESC LIMIT 500`).all(...p);
}

function addMove(db, user, body) {
  if (user.role !== ACC) throw new AppError(403, 'Only accounts can record petty cash');
  const kind = KINDS.includes(body.kind) ? body.kind : null;
  if (!kind) throw bad('Choose what happened');
  const box = db.prepare('SELECT * FROM pc_boxes WHERE id=?').get(id(body.box_id, 'box'));
  if (!box) throw notFound('Box not found');
  if (!box.active) throw conflict('This box is switched off');
  const date = reqDate(body.date || today(), 'date');
  if (date > today()) throw bad('The date cannot be in the future');
  S.assertOpen(db, date);
  const amount = money(body.amount, 'amount');
  if (amount == null || (kind !== 'COUNT' && amount <= 0)) throw bad('Enter the amount');
  let vat = 0, category = null, account = null, description = str(body.description, 200);
  if (kind === 'EXPENSE') {
    vat = money(body.vat, 'VAT') ?? 0;
    if (vat > amount) throw bad('The VAT cannot be more than the amount');
    if (!description) throw bad('Say what was bought');
    if (body.account_id) {
      account = id(body.account_id, 'account');
      const a = db.prepare('SELECT type, active FROM gl_accounts WHERE id=?').get(account);
      if (!a || !a.active || !['EXPENSE', 'COST', 'ASSET'].includes(a.type)) throw bad('Choose an expense account');
    } else {
      category = id(body.category_id, 'expense category');
      if (!db.prepare('SELECT 1 FROM expense_categories WHERE id=? AND active=1').get(category)) throw bad('Expense category not found');
    }
  }
  if (kind === 'TOPUP' || kind === 'RETURN') {
    account = id(body.account_id, 'bank or cash account');
    const a = db.prepare('SELECT grp, active, sys_key FROM gl_accounts WHERE id=?').get(account);
    if (!a || !a.active || a.grp !== 'CASH' || a.sys_key === `PETTY:${box.id}`) throw bad('Choose the bank or cash account the money came from or went back to');
  }
  // money leaving the box above the second-eye amount waits for another accountant or the CFO
  const posted = !((kind === 'EXPENSE' || kind === 'RETURN') && amount > secondEye(db));
  const before = kind !== 'COUNT' && (body.before_count === true || String(body.before_count ?? '') === '1') ? 1 : 0;
  return db.tx(() => {
    if (kind === 'EXPENSE' || kind === 'RETURN') enoughCash(db, { box_id: box.id, kind, move_date: date, amount_h: amount, before_count: before });
    const code = nextCode(db);
    const book = kind === 'COUNT' && posted ? bookOf(db, box.id, date) : null;
    const mid = Number(db.prepare(`INSERT INTO pc_moves (code, box_id, kind, move_date, amount_h, vat_h, category_id, account_id, description, receipt_no, supplier_vat_no, book_h, status, created_by, created_at, decided_by, decided_at, before_count)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(code, box.id, kind, date, amount, vat, category, account, description, str(body.receipt_no, 60), str(body.supplier_vat_no, 20), book,
      posted ? 'POSTED' : 'PENDING', user.id, now(), posted ? user.id : null, posted ? now() : null, before).lastInsertRowid);
    audit(db, user, posted ? 'PETTY_POSTED' : 'PETTY_SENT', 'pc_move', mid, `${code} ${kind.toLowerCase()} SAR ${sar(amount)} — ${box.name}`);
    const added = db.prepare('SELECT * FROM pc_moves WHERE id=?').get(mid);
    const recounted = posted ? recount(db, user, added, effect(added)) : null;
    if (!posted) {
      try { const N = require('./notify'); const who = [...N.roleUsers(db, ACC), ...N.roleUsers(db, CFO)].filter((u) => u !== user.id);
        N.notify(db, who, { kind: 'REQUEST', title: `Petty cash ${code} is waiting for you`, body: `SAR ${sar(amount)} is above the amount one person may post alone. Open it in Petty cash to post or return it.`, link: '#/petty' }, user); } catch { /* best effort */ }
    }
    return { ...db.prepare(`${MOVE_SELECT} WHERE m.id=?`).get(mid), recounted };
  });
}
function decideMove(db, user, moveId, { approve, note }) {
  if (user.role !== ACC && user.role !== CFO) throw new AppError(403, 'Only accounts or the CFO can post petty cash');
  return db.tx(() => {
    const m = db.prepare('SELECT * FROM pc_moves WHERE id=?').get(id(moveId, 'record'));
    if (!m) throw notFound('Record not found');
    if (m.status !== 'PENDING') throw conflict('Only a record waiting for accounts can be decided');
    if (m.created_by === user.id) throw new AppError(403, 'The person who recorded it cannot post it: another accountant or the CFO does');
    if (approve) {
      S.assertOpen(db, m.move_date);
      if (m.kind === 'EXPENSE' || m.kind === 'RETURN') enoughCash(db, m);
      const book = m.kind === 'COUNT' ? bookOf(db, m.box_id, m.move_date, m.id) : null;
      db.prepare("UPDATE pc_moves SET status='POSTED', book_h=?, decided_by=?, decided_at=?, decision_note=? WHERE id=?").run(book, user.id, now(), str(note, 200), m.id);
      audit(db, user, 'PETTY_POSTED', 'pc_move', m.id, `${m.code} posted`);
      recount(db, user, m, effect({ ...m, book_h: book }));
    } else {
      const why = str(note, 200);
      if (!why) throw bad('Say why it is returned');
      db.prepare("UPDATE pc_moves SET status='RETURNED', decided_by=?, decided_at=?, decision_note=? WHERE id=?").run(user.id, now(), why, m.id);
      audit(db, user, 'PETTY_RETURNED', 'pc_move', m.id, `${m.code} returned: ${why}`);
    }
    try { require('./notify').notify(db, [m.created_by], { kind: 'REQUEST_DONE', title: `Petty cash ${m.code} was ${approve ? 'posted' : 'returned'}`, link: '#/petty' }, user); } catch { /* best effort */ }
    return db.prepare(`${MOVE_SELECT} WHERE m.id=?`).get(m.id);
  });
}
// Waiting or returned: accounts. Posted: only the CFO, with a reason (it leaves the books).
function cancelMove(db, user, moveId, { reason }) {
  return db.tx(() => {
    const m = db.prepare('SELECT m.*, b.branch_id FROM pc_moves m JOIN pc_boxes b ON b.id=m.box_id WHERE m.id=?').get(id(moveId, 'record'));
    if (!m) throw notFound('Record not found');
    const why = str(reason, 200);
    if (!why) throw bad('Say why it is cancelled');
    if (m.status === 'CANCELLED') throw conflict('Already cancelled');
    // the cash of an HR record (advance, settlement, custody): cancelling it here would leave that record paid with nothing in the books
    if (m.hr_ref) throw conflict('This movement belongs to an HR record and cannot be cancelled here. Cashier custody is cancelled by HR in Cashier Custody.');
    if (m.status === 'POSTED') { if (user.role !== CFO) throw new AppError(403, 'Only the CFO can cancel a posted record'); S.assertOpen(db, m.move_date); }
    else if (user.role !== ACC) throw new AppError(403, 'You cannot cancel this');
    db.prepare("UPDATE pc_moves SET status='CANCELLED', decided_by=?, decided_at=?, decision_note=? WHERE id=?").run(user.id, now(), why, m.id);
    audit(db, user, 'PETTY_CANCELLED', 'pc_move', m.id, `${m.code} cancelled: ${why}`);
    const recounted = m.status === 'POSTED' ? recount(db, user, m, -effect(m)) : null;
    return { ok: true, recounted };
  });
}

// Photos of the receipt (JPEG or PNG, up to 3 per spending record). The branch adds them while the record waits for
// accounts or was returned to it; accounts can add them at any time before it is cancelled. Photos are never deleted.
const MAX_PHOTO_BYTES = 1_500_000, MAX_PHOTOS = 3;
function moveForPhotos(db, user, moveId) {
  seeAll(user);
  const m = db.prepare('SELECT m.*, b.branch_id FROM pc_moves m JOIN pc_boxes b ON b.id=m.box_id WHERE m.id=?').get(id(moveId, 'record'));
  if (!m) throw notFound('Record not found');
  return m;
}
function addPhoto(db, user, moveId, { data }) {
  if (user.role !== ACC) throw new AppError(403, 'Only accounts can add receipt photos');
  const m = moveForPhotos(db, user, moveId);
  if (m.kind !== 'EXPENSE') throw bad('Receipt photos go on spending records');
  if (m.status === 'CANCELLED') throw conflict('This record was cancelled');
  if (db.prepare('SELECT COUNT(*) n FROM pc_photos WHERE move_id=?').get(m.id).n >= MAX_PHOTOS) throw conflict(`At most ${MAX_PHOTOS} photos`);
  const buf = Buffer.from(String(data || '').replace(/^data:[^,]*,/, ''), 'base64');
  const isJpeg = buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  const isPng = buf.length > 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  if (!isJpeg && !isPng) throw bad('That file is not a photo (JPEG or PNG)');
  if (buf.length > MAX_PHOTO_BYTES) throw new AppError(413, 'The photo is too large');
  const { putFile } = require('./filestore');
  const name = `petty-${m.id}-${require('node:crypto').randomBytes(8).toString('hex')}.${isJpeg ? 'jpg' : 'png'}`;
  putFile(db, name, buf);
  const pid = Number(db.prepare('INSERT INTO pc_photos (move_id, file_name, mime, size, created_by, created_at) VALUES (?,?,?,?,?,?)')
    .run(m.id, name, isJpeg ? 'image/jpeg' : 'image/png', buf.length, user.id, now()).lastInsertRowid);
  audit(db, user, 'PETTY_PHOTO', 'pc_move', m.id, `${m.code} receipt photo added`);
  return { id: pid };
}
function listPhotos(db, user, moveId) {
  const m = moveForPhotos(db, user, moveId);
  return db.prepare('SELECT id, created_at FROM pc_photos WHERE move_id=? ORDER BY id').all(m.id);
}
function getPhoto(db, user, photoId) {
  const ph = db.prepare('SELECT * FROM pc_photos WHERE id=?').get(id(photoId, 'photo'));
  if (!ph) throw notFound('Not found');
  moveForPhotos(db, user, ph.move_id);
  const f = require('./filestore').readFile(db, ph.file_name);
  if (!f) throw notFound('Not found');
  return { ...f, mime: ph.mime };
}

function glEntries(ctx) {
  const { db } = ctx;
  const { bookLoc } = require('./maintenance');
  const job = db.prepare('SELECT location_type, branch_id FROM maint_jobs WHERE id=?');
  for (const m of db.prepare("SELECT m.*, b.name AS box_name, b.branch_id FROM pc_moves m JOIN pc_boxes b ON b.id=m.box_id WHERE m.status='POSTED'").all()) {
    const box = ctx.acc(`PETTY:${m.box_id}`), b = m.branch_id;
    let lines;
    if (m.kind === 'TOPUP') lines = [{ a: box, v: m.amount_h }, { a: m.account_id, v: -m.amount_h }];
    else if (m.kind === 'RETURN') lines = [{ a: m.account_id, v: m.amount_h }, { a: box, v: -m.amount_h }];
    else if (m.kind === 'EXPENSE') {
      // a receipt that paid for a maintenance job is that job's cost, at the job's place
      const exp = m.maint_job_id ? ctx.acc('MAINTENANCE') : m.account_id || ctx.expAccount(m.category_id);
      lines = [{ a: exp, v: m.amount_h - m.vat_h, ...(m.maint_job_id ? bookLoc(job.get(m.maint_job_id)) : { b }) }, { a: box, v: -m.amount_h }];
      if (m.vat_h) lines.push({ a: ctx.acc('VAT_INPUT'), v: m.vat_h, vb: 'PURCHASES', base: m.amount_h - m.vat_h });
    } else {
      const diff = m.amount_h - (m.book_h ?? m.amount_h);
      lines = [{ a: box, v: diff }, { a: ctx.acc('CASH_DIFF'), v: -diff, b }];
    }
    ctx.add({ source: `PC:${m.id}`, date: m.move_date, ref: m.code, memo: `Petty cash ${m.box_name}: ${m.kind === 'COUNT' ? 'count' : m.kind === 'TOPUP' ? 'topped up' : m.kind === 'RETURN' ? 'money taken back' : m.description || 'spent'}`, lines });
  }
}

// Cash paid out of (or back into) a box for an HR record: a salary advance or a final settlement paid in cash, cashier
// custody given or returned (audit PA-5). The HR step already carries its approvals, so the record posts at once, and
// the books carry it as this one entry (debit the account given, credit the box; a return the other way round).
function hrMove(db, user, { box_id, kind, date, amount_h, account_id, description, hr_ref }) {
  const box = db.prepare('SELECT * FROM pc_boxes WHERE id=?').get(box_id);
  if (!box) throw notFound('Petty cash box not found');
  if (!box.active) throw conflict('This petty cash box is switched off');
  if (!['EXPENSE', 'TOPUP'].includes(kind)) throw bad('Invalid petty cash movement');
  if (!(amount_h > 0)) throw bad('Enter the amount');
  return db.tx(() => {
    if (kind === 'EXPENSE') enoughCash(db, { box_id: box.id, kind, move_date: date, amount_h, before_count: 0 });
    const mid = Number(db.prepare(`INSERT INTO pc_moves (code, box_id, kind, move_date, amount_h, vat_h, account_id, description, status, created_by, created_at, decided_by, decided_at, hr_ref)
      VALUES (?,?,?,?,?,0,?,?,'POSTED',?,?,?,?,?)`).run(nextCode(db), box.id, kind, date, amount_h, account_id, description, user.id, now(), user.id, now(), hr_ref).lastInsertRowid);
    audit(db, user, 'PETTY_HR', 'pc_move', mid, `${box.name}: ${description} — SAR ${sar(amount_h)} ${kind === 'EXPENSE' ? 'out of' : 'into'} the box`);
    return mid;
  });
}
// The HR record was cancelled: its cash movement goes with it (and a later count's shortage follows, as with any cancellation).
function cancelHrMove(db, user, hrRef, reason) {
  return db.tx(() => {
    const m = db.prepare("SELECT * FROM pc_moves WHERE hr_ref=? AND status='POSTED'").get(hrRef);
    if (!m) return null;
    S.assertOpen(db, m.move_date);
    db.prepare("UPDATE pc_moves SET status='CANCELLED', decided_by=?, decided_at=?, decision_note=? WHERE id=?").run(user.id, now(), String(reason || '').slice(0, 200), m.id);
    audit(db, user, 'PETTY_CANCELLED', 'pc_move', m.id, `${m.code} cancelled with its HR record: ${reason}`);
    recount(db, user, m, -effect(m));
    return m.id;
  });
}

module.exports = { listBoxes, saveBox, listMoves, addMove, decideMove, cancelMove, balances, glEntries, addPhoto, listPhotos, getPhoto, getSettings, setSettings, secondEye, hrMove, cancelHrMove };
