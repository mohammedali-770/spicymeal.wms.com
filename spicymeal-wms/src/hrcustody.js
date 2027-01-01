'use strict';
// Cashier custody: the change money each cashier carries. HR records it when it is given at signing and when it comes
// back on leaving. It is not sales cash, so it is not part of closings or cash collection, and it is not taken from pay.
// In the books it is cash held by staff: given from head office cash on the day it is given, back into it when returned.
const S = require('./services');
const H = require('./hr');
const { AppError, bad, notFound, conflict, id, audit, now, today } = S;
const { hrOnly, canReadFiles, txt, reqDay, sarToH, lastId, staffRow } = H.internal;

const sar = (h) => (h / 100).toFixed(2);
const isCashier = (job) => /cashier|كاشير/i.test(job || '');

function heldOf(db, sid) {
  return Number(db.prepare("SELECT COALESCE(SUM(CASE WHEN kind='GIVEN' THEN amount_h ELSE -amount_h END), 0) h FROM hr_custody WHERE staff_id=? AND cancelled_at IS NULL").get(sid).h);
}
// The person's custody for their file: what they hold now and every record behind it.
function custodyOf(db, sid) {
  return { held_h: heldOf(db, sid), entries: db.prepare(`SELECT c.*, u.name AS by_name, x.name AS cancelled_by_name FROM hr_custody c JOIN users u ON u.id=c.created_by
    LEFT JOIN users x ON x.id=c.cancelled_by WHERE c.staff_id=? ORDER BY c.day DESC, c.id DESC`).all(sid) };
}
// On no day may more have come back than was given by then.
function assertCovered(db, sid) {
  let h = 0;
  for (const r of db.prepare("SELECT kind, amount_h FROM hr_custody WHERE staff_id=? AND cancelled_at IS NULL ORDER BY day, CASE WHEN kind='GIVEN' THEN 0 ELSE 1 END, id").all(sid)) {
    h += r.kind === 'GIVEN' ? r.amount_h : -r.amount_h;
    if (h < 0) throw conflict('That would return more custody than the person held on that day');
  }
}

function addCustody(db, user, sidRaw, body) {
  hrOnly(user);
  const sid = id(sidRaw, 'person');
  const kind = body.kind;
  if (!['GIVEN', 'RETURNED'].includes(kind)) throw bad('Choose given or returned');
  const amount = sarToH(body.amount, 'Amount', { required: true });
  if (!amount) throw bad('The amount must be more than zero');
  const day = reqDay(body.day, 'date');
  if (day > today()) throw bad('The date cannot be in the future');
  const note = txt(body.note, 'Note', 300);
  return db.tx(() => {
    const s = staffRow(db, sid);
    if (!s) throw notFound('Not found');
    if (kind === 'GIVEN' && s.status !== 'ACTIVE') throw conflict('This person has left, so custody can only be returned');
    // the cash comes out of a petty cash box and goes back into one (audit PA-5); the box records it
    const from = require('./paysource').paidFrom(db, body, 'CASH');
    const cid = lastId(db.prepare('INSERT INTO hr_custody (staff_id, kind, amount_h, day, note, created_by, created_at, box_id) VALUES (?,?,?,?,?,?,?,?)').run(sid, kind, amount, day, note, user.id, now(), from.box_id));
    assertCovered(db, sid);
    if (from.box_id) require('./pettycash').hrMove(db, user, { box_id: from.box_id, kind: kind === 'GIVEN' ? 'EXPENSE' : 'TOPUP', date: day, amount_h: amount, account_id: require('./ledger').accountFor(db, 'CASH_STAFF'),
      description: `Cashier custody ${kind === 'GIVEN' ? 'given to' : 'returned by'} ${s.staff_no}`, hr_ref: `HC:${cid}` });
    audit(db, user, 'HR_CUSTODY', 'hr_person', sid, `Cashier custody ${kind === 'GIVEN' ? 'given' : 'returned'} on ${day}: SAR ${sar(amount)}`);
    return { id: cid, held_h: heldOf(db, sid) };
  });
}
function cancelCustody(db, user, cidRaw, body) {
  hrOnly(user);
  const cid = id(cidRaw, 'record');
  const reason = txt(body.reason, 'Reason', 300, true);
  return db.tx(() => {
    const c = db.prepare('SELECT * FROM hr_custody WHERE id=?').get(cid);
    if (!c) throw notFound('Not found');
    if (c.cancelled_at) throw conflict('Already cancelled');
    db.prepare('UPDATE hr_custody SET cancelled_at=?, cancelled_by=?, cancel_reason=? WHERE id=?').run(now(), user.id, reason, cid);
    assertCovered(db, c.staff_id);
    if (c.box_id) require('./pettycash').cancelHrMove(db, user, `HC:${c.id}`, reason);
    audit(db, user, 'HR_CUSTODY', 'hr_person', c.staff_id, `Cashier custody record of ${c.day} cancelled (SAR ${sar(c.amount_h)}): ${reason}`);
    return { ok: true, held_h: heldOf(db, c.staff_id) };
  });
}

// Everyone who holds custody (people who left first), and the current cashiers with nothing recorded yet.
function listCustody(db, user) {
  if (!canReadFiles(user)) throw new AppError(403, 'HR access only');
  const rows = db.prepare(`SELECT s.id, s.staff_no, s.name, s.job_title, s.status, s.left_on, COALESCE(b.branch_name, s.workplace) AS place, p.start_date,
      SUM(CASE WHEN c.id IS NULL THEN 0 WHEN c.kind='GIVEN' THEN c.amount_h ELSE -c.amount_h END) AS held_h, COUNT(c.id) AS records,
      MAX(CASE WHEN c.kind='GIVEN' THEN c.day END) AS given_on, MAX(CASE WHEN c.kind='RETURNED' THEN c.day END) AS returned_on
    FROM staff s LEFT JOIN branches b ON b.id=s.branch_id LEFT JOIN hr_profiles p ON p.staff_id=s.id LEFT JOIN hr_custody c ON c.staff_id=s.id AND c.cancelled_at IS NULL
    GROUP BY s.id, s.staff_no, s.name, s.job_title, s.status, s.left_on, b.branch_name, s.workplace, p.start_date ORDER BY s.staff_no`).all()
    .map((r) => ({ ...r, held_h: Number(r.held_h), records: Number(r.records) }));
  const holding = rows.filter((r) => r.held_h > 0).sort((a, b) => (b.status === 'LEFT') - (a.status === 'LEFT'));
  const left = holding.filter((r) => r.status === 'LEFT');
  const sum = (list) => list.reduce((a, r) => a + r.held_h, 0);
  return { holding, returned: rows.filter((r) => r.records && !r.held_h), not_recorded: rows.filter((r) => !r.records && r.status === 'ACTIVE' && isCashier(r.job_title)),
    totals: { held_h: sum(holding), people: holding.length, left: left.length, left_h: sum(left) } };
}
const leftHolding = (db) => db.prepare(`SELECT COUNT(*) n FROM (SELECT c.staff_id FROM hr_custody c JOIN staff s ON s.id=c.staff_id WHERE s.status='LEFT' AND c.cancelled_at IS NULL
  GROUP BY c.staff_id HAVING SUM(CASE WHEN c.kind='GIVEN' THEN c.amount_h ELSE -c.amount_h END) > 0) x`).get().n;

// Each custody record is one entry: money moves between head office cash and "cash held by cashiers". A cancelled record books nothing.
function glEntries(ctx) {
  // custody that went through a petty cash box is booked by the box's record (src/pettycash.js)
  for (const c of ctx.db.prepare('SELECT c.id, c.kind, c.amount_h, c.day, s.name FROM hr_custody c JOIN staff s ON s.id=c.staff_id WHERE c.cancelled_at IS NULL AND c.box_id IS NULL').all()) {
    const given = c.kind === 'GIVEN';
    ctx.add({ source: `HC:${c.id}`, date: c.day, ref: `Custody #${c.id}`, memo: `Change money ${given ? 'given to' : 'returned by'} ${c.name}`,
      lines: [{ a: ctx.acc('CASH_STAFF'), v: given ? c.amount_h : -c.amount_h }, { a: ctx.acc('CASH_HQ'), v: given ? -c.amount_h : c.amount_h }] });
  }
}

module.exports = { addCustody, cancelCustody, listCustody, custodyOf, heldOf, leftHolding, glEntries };
