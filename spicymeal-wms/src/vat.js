'use strict';
// The VAT return: what VAT was charged on sales and paid on purchases in a period, worked out from the books.
//   • Purchases: VAT on payment requests (deliveries and maintenance bills), petty cash receipts, equipment bought and the tax invoices of recurring payments.
//   • Sales: VAT on customer invoices less credit notes. Till sales join when the sales link is switched on.
//   • VAT booked by hand (journals) on the VAT accounts is shown as adjustments.
// When the CFO records the return as filed, the VAT accounts are cleared into "VAT due to ZATCA" automatically; recording
// the payment clears that. Nothing is sent to ZATCA from here: the return is filed on the ZATCA portal as usual.
const S = require('./services');
const GL = require('./ledger');

const { AppError, bad, notFound, conflict, id, reqDate, audit, now, today } = S;
const { readOnly, str, sar } = GL.internal;
const cfoOnly = (u) => { if (u.role !== 'CFO') throw new AppError(403, 'Only the CFO can do this'); };

// Quarterly (the usual for a company under SAR 40 million a year) or monthly — set by the CFO.
const periodKind = (db) => (GL.internal.meta(db, 'vat.period') === 'MONTH' ? 'MONTH' : 'QUARTER');
function periodOf(d, kind) {
  const y = Number(d.slice(0, 4)), m = Number(d.slice(5, 7));
  const m0 = kind === 'MONTH' ? m : Math.floor((m - 1) / 3) * 3 + 1, len = kind === 'MONTH' ? 1 : 3;
  const from = `${y}-${String(m0).padStart(2, '0')}-01`;
  const to = new Date(Date.UTC(y, m0 - 1 + len, 0)).toISOString().slice(0, 10);
  return { from, to };
}
// Filing is due by the last day of the month after the period ends.
const dueDate = (to) => { const [y, m] = to.split('-').map(Number); return new Date(Date.UTC(y, m + 1, 0)).toISOString().slice(0, 10); };

// Every month of the period has to be closed before it is filed: a change afterwards then goes into a later month, so it is
// in the next return instead of in none, or in two.
function openMonths(db, from, to) {
  const out = [];
  for (let m = from.slice(0, 7); m <= to.slice(0, 7); m = GL.internal.nextMonth(m)) if (!S.isLocked(db, `${m}-01`)) out.push(m);
  return out;
}

function figures(db, from, to) {
  const out = GL.accountFor(db, 'VAT_OUTPUT'), inp = GL.accountFor(db, 'VAT_INPUT');
  const rows = db.prepare(`SELECT l.account_id, l.amount_h, l.vat_box, l.base_h, l.memo, e.id AS entry_id, e.entry_date, e.ref, e.memo AS entry_memo, e.source, e.kind
    FROM gl_lines l JOIN gl_entries e ON e.id=l.entry_id WHERE l.account_id IN (?,?) AND l.d BETWEEN ? AND ? AND (e.source IS NULL OR (e.source NOT LIKE 'VATS:%' AND e.source NOT LIKE 'VATP:%'))
    ORDER BY l.d, e.id`).all(out, inp, from, to);
  const f = { sales_std_base_h: 0, sales_std_vat_h: 0, sales_zero_base_h: 0, sales_adj_vat_h: 0, purch_std_base_h: 0, purch_std_vat_h: 0, purch_adj_vat_h: 0 };
  const docs = [];
  for (const r of rows) {
    const vat = r.account_id === out ? -r.amount_h : r.amount_h;
    if (r.account_id === out) {
      if (r.vat_box === 'SALES_ZERO') f.sales_zero_base_h += r.base_h || 0;
      else if (r.vat_box === 'SALES') { if (vat) { f.sales_std_base_h += r.base_h || 0; f.sales_std_vat_h += vat; } else f.sales_zero_base_h += r.base_h || 0; } else f.sales_adj_vat_h += vat;
    } else if (r.vat_box === 'PURCHASES') { f.purch_std_base_h += r.base_h || 0; f.purch_std_vat_h += vat; } else f.purch_adj_vat_h += vat;
    docs.push({ side: r.account_id === out ? 'SALES' : 'PURCHASES', date: r.entry_date, ref: r.ref, memo: r.entry_memo, base_h: r.base_h, vat_h: vat, entry_id: r.entry_id, adjustment: !r.vat_box });
  }
  f.output_h = f.sales_std_vat_h + f.sales_adj_vat_h;
  f.input_h = f.purch_std_vat_h + f.purch_adj_vat_h;
  f.net_h = f.output_h - f.input_h;
  return { figures: f, docs };
}

function vatReturn(db, user, { from, to } = {}) {
  readOnly(user);
  GL.sync(db);
  const kind = periodKind(db);
  let p;
  if (from && to) p = { from: reqDate(from, 'from'), to: reqDate(to, 'to') };
  else {
    // the first period after the last one filed, else the period before the current one
    const last = db.prepare("SELECT period_to FROM vat_returns WHERE status='FILED' ORDER BY period_to DESC LIMIT 1").get();
    p = last ? periodOf(S.addDays(last.period_to, 1), kind) : periodOf(S.addDays(periodOf(today(), kind).from, -1), kind);
  }
  if (p.to < p.from) throw bad('The period ends before it starts');
  const { figures: f, docs } = figures(db, p.from, p.to);
  const filed = db.prepare("SELECT * FROM vat_returns WHERE status='FILED' AND period_from<=? AND period_to>=?").get(p.to, p.from);
  return { period: { ...p, kind, due_date: dueDate(p.to), open_months: p.to < today() ? openMonths(db, p.from, p.to) : [] }, figures: f, docs, filed: filed ? { ...filed, boxes: JSON.parse(filed.boxes) } : null,
    returns: listReturns(db), sales_link: require('./sales').linked(db), can: { file: user.role === 'CFO' && !filed && p.to < today() } };
}
function listReturns(db) {
  return db.prepare(`SELECT v.*, u.name AS created_by_name, a.code AS paid_code, a.name_en AS paid_en, a.name_ar AS paid_ar FROM vat_returns v LEFT JOIN users u ON u.id=v.created_by LEFT JOIN gl_accounts a ON a.id=v.paid_account_id ORDER BY v.period_from DESC`).all()
    .map((v) => ({ ...v, boxes: JSON.parse(v.boxes), due_date: dueDate(v.period_to) }));
}
function fileReturn(db, user, body) {
  cfoOnly(user);
  const from = reqDate(body.from, 'from'), to = reqDate(body.to, 'to');
  if (to < from) throw bad('The period ends before it starts');
  if (to >= today()) throw bad('A period can be filed once it has ended');
  const filed = reqDate(body.filed_date || today(), 'filing date');
  if (filed < to) throw bad('The filing date cannot be before the period ends');
  if (filed > today()) throw bad('The filing date cannot be in the future');
  return db.tx(() => {
    const open = openMonths(db, from, to);
    if (open.length) throw conflict(`Close these months first: ${open.join(', ')}. A change made after filing would otherwise be in no VAT return, or in two.`);
    GL.sync(db);
    if (db.prepare("SELECT 1 FROM vat_returns WHERE status='FILED' AND period_from<=? AND period_to>=?").get(to, from)) throw conflict('A return covering part of this period is already recorded');
    const { figures: f } = figures(db, from, to);
    const vid = Number(db.prepare(`INSERT INTO vat_returns (period_from, period_to, output_h, input_h, net_h, boxes, filed_date, reference, status, created_by, created_at) VALUES (?,?,?,?,?,?,?,?, 'FILED', ?,?)`)
      .run(from, to, f.output_h, f.input_h, f.net_h, JSON.stringify(f), filed, str(body.reference, 80), user.id, now()).lastInsertRowid);
    audit(db, user, 'VAT_FILED', 'vat_return', vid, `VAT return ${from} to ${to} recorded as filed: ${f.net_h >= 0 ? 'to pay' : 'to reclaim'} SAR ${sar(Math.abs(f.net_h))}`);
    return { id: vid };
  });
}
// VAT to pay: the day and the bank account it was paid from. VAT to reclaim: the day and the account ZATCA paid it into.
function payReturn(db, user, retId, body) {
  cfoOnly(user);
  return db.tx(() => {
    const v = db.prepare('SELECT * FROM vat_returns WHERE id=?').get(id(retId, 'return'));
    if (!v || v.status !== 'FILED') throw notFound('Return not found');
    if (v.paid_date) throw conflict('Already recorded as paid');
    if (!v.net_h) throw conflict('Nothing is to be paid on this return');
    const back = v.net_h < 0;
    const d = reqDate(body.date || today(), 'payment date');
    if (d > today()) throw bad('The date cannot be in the future');
    S.assertOpen(db, d);
    const a = db.prepare('SELECT id, grp, active FROM gl_accounts WHERE id=?').get(id(body.account_id, 'bank account'));
    if (!a || !a.active || a.grp !== 'CASH') throw bad(back ? 'Choose the bank account it was paid into' : 'Choose the bank account it was paid from');
    db.prepare('UPDATE vat_returns SET paid_date=?, paid_account_id=?, paid_ref=?, paid_by=?, paid_at=? WHERE id=?').run(d, a.id, str(body.reference, 80), user.id, now(), v.id);
    audit(db, user, back ? 'VAT_REFUNDED' : 'VAT_PAID', 'vat_return', v.id, `VAT return ${v.period_from} to ${v.period_to} ${back ? 'refund received' : 'paid'} on ${d}: SAR ${sar(Math.abs(v.net_h))}`);
    return { ok: true };
  });
}
function cancelReturn(db, user, retId, { reason }) {
  cfoOnly(user);
  return db.tx(() => {
    const v = db.prepare('SELECT * FROM vat_returns WHERE id=?').get(id(retId, 'return'));
    if (!v || v.status !== 'FILED') throw notFound('Return not found');
    if (v.paid_date) throw conflict('A paid return cannot be cancelled');
    const why = str(reason, 300);
    if (!why) throw bad('Say why it is cancelled');
    S.assertOpen(db, v.filed_date);
    db.prepare("UPDATE vat_returns SET status='CANCELLED', cancelled_by=?, cancelled_at=?, cancel_reason=? WHERE id=?").run(user.id, now(), why, v.id);
    audit(db, user, 'VAT_CANCELLED', 'vat_return', v.id, `VAT return ${v.period_from} to ${v.period_to} cancelled: ${why}`);
    return { ok: true };
  });
}
function setPeriodKind(db, user, { kind }) {
  cfoOnly(user);
  if (!['MONTH', 'QUARTER'].includes(kind)) throw bad('Choose monthly or quarterly');
  GL.internal.setMeta(db, 'vat.period', kind);
  audit(db, user, 'VAT_SETTING', 'vat_return', null, `VAT returns are ${kind === 'MONTH' ? 'monthly' : 'quarterly'}`);
  return { ok: true };
}

function glEntries(ctx) {
  const { db } = ctx;
  for (const v of db.prepare("SELECT * FROM vat_returns WHERE status='FILED'").all()) {
    ctx.add({ source: `VATS:${v.id}`, date: v.filed_date, ref: `VAT ${v.period_from}…${v.period_to}`, memo: `VAT return filed for ${v.period_from} to ${v.period_to}`,
      lines: [{ a: ctx.acc('VAT_OUTPUT'), v: v.output_h }, { a: ctx.acc('VAT_INPUT'), v: -v.input_h }, { a: ctx.acc('VAT_DUE'), v: -v.net_h }] });
    if (v.paid_date && v.net_h) {
      ctx.add({ source: `VATP:${v.id}`, date: v.paid_date, ref: `VAT ${v.period_from}…${v.period_to}`, memo: `${v.net_h > 0 ? 'VAT paid to ZATCA' : 'VAT refund received from ZATCA'}${v.paid_ref ? ` (ref ${v.paid_ref})` : ''}`,
        lines: [{ a: ctx.acc('VAT_DUE'), v: v.net_h }, { a: v.paid_account_id, v: -v.net_h }] });
    }
  }
}

module.exports = { vatReturn, fileReturn, payReturn, cancelReturn, setPeriodKind, periodOf, dueDate, periodKind, glEntries };
