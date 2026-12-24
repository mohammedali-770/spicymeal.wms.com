'use strict';
// Which cost centers bear an expense.
//   • a due period is charged to one cost center, or split across several — by percentage or by amount;
//   • a recurring payment can carry a standing split (a template) that every period follows until one is given its own;
//   • the split never adds up to more or less than the amount without saying so: what is not allocated is shown.
// Three different things, never mixed up:
//   expense allocation  — which cost center bears the cost (this file);
//   payment settlement  — how much has actually been paid (occurrence_payments);
//   settlement by center — the money paid, shared out in the same proportions as the expense (derived here, never stored).
const S = require('./services');
const RC = require('./recurring');

const { money, audit, id, bad, notFound, conflict, now } = S;
const { getOcc, sar, finOnly } = RC.internal;
const MAX_ROWS = 30;

/** Shares `total` out by `weights` in whole halalas; the parts always add up to exactly `total` (largest remainder). */
function distribute(total, weights) {
  const sum = weights.reduce((a, b) => a + b, 0);
  if (!(sum > 0) || !(total > 0)) return weights.map(() => 0);
  const raw = weights.map((w) => (total * w) / sum), out = raw.map(Math.floor);
  const order = raw.map((r, i) => [r - Math.floor(r), i]).sort((a, b) => b[0] - a[0] || a[1] - b[1]);
  let left = total - out.reduce((a, b) => a + b, 0);
  for (let k = 0; left > 0; k++, left--) out[order[k % order.length][1]]++;
  return out;
}

/** Everything needed to resolve allocations for many periods at once. */
function maps(db) {
  const group = (rows, key) => { const m = new Map(); for (const r of rows) { if (!m.has(r[key])) m.set(r[key], []); m.get(r[key]).push(r); } return m; };
  return { own: group(db.prepare('SELECT * FROM occurrence_allocations ORDER BY id').all(), 'occurrence_id'),
    tpl: group(db.prepare('SELECT * FROM recurring_allocations ORDER BY id').all(), 'recurring_payment_id'),
    cc: new Map(db.prepare('SELECT id, code, name, active FROM cost_centers').all().map((c) => [c.id, c])) };
}
/** The split kept on a period when it was first paid (see keepPaidSplits in recurring.js), or null. */
function kept(o) {
  if (o.alloc_snapshot == null) return null;
  try { const v = JSON.parse(o.alloc_snapshot); return Array.isArray(v) ? v : null; } catch { return null; }
}
/**
 * The allocation of one (decorated) due period.
 *   source  OWN (set on this period) · KEPT (as it was when the period was first paid) · TEMPLATE (the recurring payment's standing split)
 *           · SINGLE (its one cost center) · NONE
 *   rows    what was entered, with the amount each center bears
 *   slices  the same, made to add up to exactly the amount — with a "not allocated" slice (cost_center_id null) when needed.
 *           Reports use slices, so a split expense is never counted twice and totals always reconcile.
 * A paid period keeps its split: changing the recurring payment's cost center or standing split later moves only periods not paid yet.
 */
function resolve(o, m) {
  const own = m.own.get(o.id), snap = own?.length ? null : kept(o), tpl = snap || m.tpl.get(o.recurring_payment_id), payable = o.cancelled ? 0 : o.payable_h;
  let source = 'NONE', mode = null, rows = [];
  if (own?.length && o.alloc_mode === 'AMOUNT') { source = 'OWN'; mode = 'AMOUNT'; rows = own.map((r) => ({ cost_center_id: r.cost_center_id, percent_bp: null, amount_h: r.amount_h })); }
  else if (own?.length || tpl?.length) {
    const list = own?.length ? own : tpl; source = own?.length ? 'OWN' : snap ? 'KEPT' : 'TEMPLATE'; mode = 'PERCENT';
    const parts = distribute(payable, list.map((r) => r.percent_bp));
    rows = list.map((r, i) => ({ cost_center_id: r.cost_center_id, percent_bp: r.percent_bp, amount_h: parts[i] }));
  } else if (!snap && o.cost_center_id) { source = 'SINGLE'; mode = 'PERCENT'; rows = [{ cost_center_id: o.cost_center_id, percent_bp: 10000, amount_h: payable }]; }
  for (const r of rows) { const c = m.cc.get(r.cost_center_id); r.code = c?.code || '?'; r.name = c?.name || ''; r.cc_active = c ? c.active : 0; }
  const allocated = rows.reduce((a, r) => a + r.amount_h, 0), unallocated = payable - allocated;
  // slices always add up to the amount: an over-allocation (the amount went down after a split by amount) is scaled back, and flagged
  const bear = unallocated < 0 ? distribute(payable, rows.map((r) => r.amount_h)) : rows.map((r) => r.amount_h);
  const slices = rows.map((r, i) => ({ cost_center_id: r.cost_center_id, code: r.code, name: r.name, expense_h: bear[i] }));
  if (unallocated > 0 || !rows.length) slices.push({ cost_center_id: null, code: null, name: null, expense_h: Math.max(0, unallocated) });
  const weights = slices.map((x) => x.expense_h), even = weights.some((w) => w > 0) ? weights : slices.map(() => 1);
  const paid = distribute(o.paid_h, even), expected = distribute(o.cancelled ? 0 : o.expected_amount_h, even);
  slices.forEach((x, i) => { x.paid_h = paid[i]; x.expected_h = expected[i]; x.outstanding_h = o.cancelled ? 0 : Math.max(0, x.expense_h - x.paid_h); x.share = even[i] / even.reduce((a, b) => a + b, 0); });
  rows.forEach((r, i) => { r.paid_h = slices[i].paid_h; r.share_bp = payable > 0 ? Math.round((r.amount_h * 10000) / payable) : r.percent_bp; });
  return { source, mode, rows, slices, allocated_h: allocated, unallocated_h: unallocated, problem: unallocated !== 0 && source !== 'NONE', split: rows.length > 1 };
}
const describe = (rows) => rows.map((r) => `${r.code} ${r.percent_bp != null ? `${r.percent_bp / 100}%` : `SAR ${sar(r.amount_h)}`}`).join(', ') || 'none';

// ───────────────────────── reading what was typed ─────────────────────────
function percentBp(v) {
  const s = String(v ?? '').trim().replace(/%$/, '').trim();
  if (!/^\d{1,3}(\.\d{1,2})?$/.test(s)) throw bad(`Invalid share: ${String(v ?? '').slice(0, 20)} (a percentage with up to 2 decimals)`);
  const [w, f = ''] = s.split('.');
  return Number(w) * 100 + Number((f + '00').slice(0, 2));
}
function readRows(db, body, mode, keep = new Set()) {
  const list = S.arr(body.rows, 'rows');
  if (!list.length) throw bad('Add at least one cost center');
  if (list.length > MAX_ROWS) throw bad(`At most ${MAX_ROWS} cost centers`);
  const seen = new Set(), find = db.prepare('SELECT id, code, name, active FROM cost_centers WHERE id=?');
  return list.map((r) => {
    if (!r || typeof r !== 'object') throw bad('Invalid rows');
    const cc = find.get(id(r.cost_center_id, 'cost center'));
    if (!cc) throw bad('Cost center not found');
    if (seen.has(cc.id)) throw bad(`Cost center ${cc.code} is listed twice`);
    seen.add(cc.id);
    if (!cc.active && !keep.has(cc.id)) throw bad(`Cost center ${cc.code} is switched off`);
    if (mode === 'PERCENT') { const bp = percentBp(r.percent); if (bp <= 0) throw bad(`Enter a share for ${cc.code}`); return { cost_center_id: cc.id, code: cc.code, percent_bp: bp, amount_h: null }; }
    const a = money(r.amount, 'amount');
    if (!a) throw bad(`Enter an amount for ${cc.code}`);
    return { cost_center_id: cc.id, code: cc.code, percent_bp: null, amount_h: a };
  });
}
const mustBe100 = (rows) => { const t = rows.reduce((a, r) => a + r.percent_bp, 0); if (t !== 10000) throw bad(`The shares add up to ${t / 100}% — they must add up to exactly 100%`); };

// ───────────────────────── one due period ─────────────────────────
function ofOccurrence(db, o) {
  const m = maps(db), a = resolve(o, m);
  // the last earlier period of the same payment that was given its own split — offered as "same as last time"
  const prev = db.prepare(`SELECT o.id, o.code, o.period_key, o.alloc_mode FROM payment_occurrences o WHERE o.recurring_payment_id=? AND o.id<>? AND o.due_date<=? AND o.alloc_mode IS NOT NULL ORDER BY o.due_date DESC, o.id DESC LIMIT 1`)
    .get(o.recurring_payment_id, o.id, o.due_date);
  a.previous = prev ? { code: prev.code, period_key: prev.period_key, mode: prev.alloc_mode, rows: (m.own.get(prev.id) || []).map((r) => ({ cost_center_id: r.cost_center_id, percent_bp: r.percent_bp, amount_h: r.amount_h, code: m.cc.get(r.cost_center_id)?.code, cc_active: m.cc.get(r.cost_center_id)?.active })) } : null;
  a.has_template = !!m.tpl.get(o.recurring_payment_id)?.length;
  delete a.slices;
  return a;
}
/** body: { mode: 'PERCENT' | 'AMOUNT', rows: [{ cost_center_id, percent | amount }], save_as_template? } */
function setOccurrence(db, user, occId, body) {
  finOnly(user);
  return db.tx(() => {
    const o = getOcc(db, occId);
    if (o.cancelled) throw conflict('This due payment is cancelled');
    const mode = body.mode === 'AMOUNT' ? 'AMOUNT' : 'PERCENT';
    const m = maps(db), before = resolve(o, m);
    const rows = readRows(db, body, mode, new Set(before.rows.map((r) => r.cost_center_id)));
    if (mode === 'PERCENT') mustBe100(rows);
    else {
      if (o.estimated) throw conflict('Record the invoice first — an estimate can be split only by percentage');
      const total = rows.reduce((a, r) => a + r.amount_h, 0);
      if (total > o.payable_h) throw bad(`SAR ${sar(total)} is allocated but the amount is only SAR ${sar(o.payable_h)} — SAR ${sar(total - o.payable_h)} too much`);
      if (total < o.payable_h) throw bad(`SAR ${sar(total)} of SAR ${sar(o.payable_h)} is allocated — SAR ${sar(o.payable_h - total)} is not allocated yet`);
    }
    db.prepare('DELETE FROM occurrence_allocations WHERE occurrence_id=?').run(o.id);
    const ins = db.prepare('INSERT INTO occurrence_allocations (occurrence_id, cost_center_id, percent_bp, amount_h) VALUES (?,?,?,?)');
    for (const r of rows) ins.run(o.id, r.cost_center_id, r.percent_bp, r.amount_h);
    db.prepare('UPDATE payment_occurrences SET alloc_mode=?, alloc_by=?, alloc_at=? WHERE id=?').run(mode, user.id, now(), o.id);
    audit(db, user, 'ALLOCATION_SET', 'payment_occurrence', o.id, `${o.code} (${o.name}): cost centers ${describe(before.rows)} → ${describe(rows)}`,
      { before: before.rows.map(({ cost_center_id, percent_bp, amount_h }) => ({ cost_center_id, percent_bp, amount_h })), after: rows.map(({ cost_center_id, percent_bp, amount_h }) => ({ cost_center_id, percent_bp, amount_h })) });
    let template_request_id = null;
    if (body.save_as_template === true) {
      if (mode !== 'PERCENT') throw bad('Only a split by percentage can be kept for the coming periods');
      // the standing split belongs to the recurring payment: accounts send it to the CFO, the CFO's own is kept straight away
      if (user.role !== 'ACCOUNTANT') writeTemplate(db, user, o.recurring_payment_id, rows, `${o.rp_code} ${o.name}`);
      else {
        const tpl = templateOf(db, o.recurring_payment_id);
        if (!sameSplit(tpl, rows)) template_request_id = RC.internal.askCfo(db, user, { id: o.recurring_payment_id, code: o.rp_code, name: o.name }, 'RECURRING_SPLIT',
          `Use the split given to ${o.code} for the coming periods`, { before: slim(tpl), after: slim(rows) });
      }
    }
    return { id: o.id, rows: rows.length, template_request_id };
  });
}
// Back to what the recurring payment says (its standing split, or its one cost center).
function resetOccurrence(db, user, occId) {
  finOnly(user);
  return db.tx(() => {
    const o = getOcc(db, occId);
    if (!o.alloc_mode) throw conflict('This due payment already follows the recurring payment');
    const before = resolve(o, maps(db));
    db.prepare('DELETE FROM occurrence_allocations WHERE occurrence_id=?').run(o.id);
    db.prepare('UPDATE payment_occurrences SET alloc_mode=NULL, alloc_by=?, alloc_at=? WHERE id=?').run(user.id, now(), o.id);
    audit(db, user, 'ALLOCATION_RESET', 'payment_occurrence', o.id, `${o.code} (${o.name}): its own split (${describe(before.rows)}) removed — it follows the recurring payment again`,
      { before: before.rows.map(({ cost_center_id, percent_bp, amount_h }) => ({ cost_center_id, percent_bp, amount_h })) });
    return { id: o.id };
  });
}

// ───────────────────────── standing split of a recurring payment ─────────────────────────
function templateOf(db, rid) {
  return db.prepare('SELECT a.cost_center_id, a.percent_bp, c.code, c.name, c.active AS cc_active FROM recurring_allocations a JOIN cost_centers c ON c.id=a.cost_center_id WHERE a.recurring_payment_id=? ORDER BY a.id').all(rid);
}
function writeTemplate(db, user, rid, rows, label) {
  const before = templateOf(db, rid);
  db.prepare('DELETE FROM recurring_allocations WHERE recurring_payment_id=?').run(rid);
  const ins = db.prepare('INSERT INTO recurring_allocations (recurring_payment_id, cost_center_id, percent_bp) VALUES (?,?,?)');
  for (const r of rows) ins.run(rid, r.cost_center_id, r.percent_bp);
  audit(db, user, 'ALLOCATION_TEMPLATE_SET', 'recurring_payment', rid, `${label}: standing split ${describe(before)} → ${describe(rows)}`,
    { before: before.map(({ cost_center_id, percent_bp }) => ({ cost_center_id, percent_bp })), after: rows.map(({ cost_center_id, percent_bp }) => ({ cost_center_id, percent_bp })) });
}
const slim = (rows) => rows.map(({ cost_center_id, percent_bp }) => ({ cost_center_id, percent_bp }));
const sameSplit = (a, b) => JSON.stringify(slim(a)) === JSON.stringify(slim(b));
/** body: { rows: [{ cost_center_id, percent }], reason? } — an empty list removes the split (the payment goes back to its one cost center).
 *  Accounts send the change to the CFO (with a reason); the CFO's change is made straight away. */
function setTemplate(db, user, rid, body) {
  finOnly(user);
  return db.tx(() => {
    const d = db.prepare('SELECT id, code, name, approval FROM recurring_payments WHERE id=?').get(id(rid, 'recurring payment'));
    if (!d) throw notFound('Recurring payment not found');
    if (user.role === 'ACCOUNTANT' && d.approval === 'PENDING') throw conflict('This new recurring payment is waiting for the CFO\'s approval. Withdraw the request first to change it.');
    const before = templateOf(db, d.id);
    let rows = [];
    if (Array.isArray(body.rows) && !body.rows.length) { if (!before.length) throw conflict('This recurring payment has no standing split'); }
    else { rows = readRows(db, body, 'PERCENT', new Set(before.map((r) => r.cost_center_id))); mustBe100(rows); }
    // a payment the CFO has not approved is not live yet: accounts still change it directly before sending it again
    if (user.role === 'ACCOUNTANT' && !d.approval) {
      if (sameSplit(before, rows)) throw conflict('This is already the split of this payment');
      return { id: d.id, rows: rows.length, request_id: RC.internal.askCfo(db, user, d, 'RECURRING_SPLIT', body.reason, { before: slim(before), after: slim(rows) }) };
    }
    writeTemplate(db, user, d.id, rows, `${d.code} ${d.name}`);
    return { id: d.id, rows: rows.length };
  });
}
// The CFO approves a split accounts asked for — only if the split is still what it was when they asked,
// and only if every cost center in it can still be used.
function approveSplit(db, user, rp, det, asker) {
  if (!det || !Array.isArray(det.before) || !Array.isArray(det.after)) throw conflict('This request cannot be read. Reject it; accounts can send it again.');
  const cur = templateOf(db, rp.id);
  if (!sameSplit(cur, det.before)) throw conflict('The split of this payment was changed after the request was sent. Reject this request; accounts can send a new one.');
  let rows = [];
  if (det.after.length) {
    rows = readRows(db, { rows: det.after.map((r) => ({ cost_center_id: r.cost_center_id, percent: String(r.percent_bp / 100) })) }, 'PERCENT', new Set(cur.map((r) => r.cost_center_id)));
    mustBe100(rows);
  }
  writeTemplate(db, user, rp.id, rows, `${rp.code} ${rp.name}${asker ? ` (asked by ${asker})` : ''}`);
}

module.exports = { distribute, maps, resolve, ofOccurrence, setOccurrence, resetOccurrence, templateOf, setTemplate, approveSplit, writeTemplate };
