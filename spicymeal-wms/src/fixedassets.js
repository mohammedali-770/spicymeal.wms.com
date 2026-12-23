'use strict';
// Equipment, vehicles and fit-out the company owns (the asset register for the books).
//   • Each asset has its cost, the month it went into use, its useful life in months and what it should be worth at the end.
//     Accounts enter the life: nothing is assumed.
//   • Depreciation is booked automatically at the end of every month, straight line, starting with the month it went into
//     use, until it is fully depreciated or sold.
//   • An asset already owned when the books started is entered with the depreciation charged before that, and the months
//     of life it has left.
//   • Selling or writing off books the gain or loss automatically. Nothing is deleted; a wrong asset is cancelled by the CFO.
const S = require('./services');
const OW = require('./supplierowed');

const { AppError, bad, notFound, conflict, id, money, reqDate, audit, now, today } = S;
const ACC = 'ACCOUNTANT', CFO = 'CFO', ADM = 'ADMIN';
const CATS = ['VEHICLES', 'KITCHEN', 'FURNITURE', 'IT', 'LEASEHOLD', 'OTHER'];
const LOCATIONS = ['HEAD_OFFICE', 'WAREHOUSE', 'FACTORY'];
const str = (v, max) => (v === undefined || v === null ? null : String(v).trim().slice(0, max) || null);
const sar = (h) => (h / 100).toFixed(2);
const readOnly = (u) => { if (![ACC, CFO, ADM].includes(u.role)) throw new AppError(403, 'Accounts access only'); };
const accOnly = (u) => { if (u.role !== ACC) throw new AppError(403, 'Only accounts can do this'); };
const monthEnd = (m) => { const [y, mo] = m.split('-').map(Number); return new Date(Date.UTC(y, mo, 0)).toISOString().slice(0, 10); };
const nextMonth = (m) => { const [y, mo] = m.split('-').map(Number); return new Date(Date.UTC(y, mo, 1)).toISOString().slice(0, 7); };

/** Depreciation month by month: [{ month, amount_h }] up to (and including) `untilMonth`. */
function schedule(a, untilMonth) {
  const base = a.cost_h - a.salvage_h - a.opening_accum_h;
  const out = [];
  if (base <= 0) return out;
  const n = a.life_months, each = Math.floor(base / n);
  // a sold asset is depreciated up to the month before the sale
  const stop = a.status === 'DISPOSED' && a.disposed_date ? a.disposed_date.slice(0, 7) : null;
  let m = a.acquired_date.slice(0, 7), done = 0;
  for (let k = 0; k < n; k++, m = nextMonth(m)) {
    if (m > untilMonth || (stop && m >= stop)) break;
    const amt = k === n - 1 ? base - done : each;
    out.push({ month: m, amount_h: amt });
    done += amt;
  }
  return out;
}
// The last month whose depreciation is booked: months that have ended (the current month on its last day).
const lastDueMonth = (t = today()) => (monthEnd(t.slice(0, 7)) <= t ? t.slice(0, 7) : (() => { const [y, mo] = t.slice(0, 7).split('-').map(Number); return new Date(Date.UTC(y, mo - 2, 1)).toISOString().slice(0, 7); })());

function dress(a, t = today()) {
  const dep = schedule(a, lastDueMonth(t)).reduce((s, x) => s + x.amount_h, 0);
  const accum = a.opening_accum_h + dep;
  const base = a.cost_h - a.salvage_h - a.opening_accum_h;
  return { ...a, accumulated_h: accum, book_value_h: a.status === 'DISPOSED' || a.status === 'CANCELLED' ? 0 : a.cost_h - accum, monthly_h: base > 0 ? Math.floor(base / a.life_months) : 0,
    fully_depreciated: accum >= a.cost_h - a.salvage_h, months_used: schedule(a, lastDueMonth(t)).length };
}
const SELECT = `SELECT f.*, b.branch_name, s.supplier_name, m.name AS maint_asset_name, pa.code AS paid_code, pa.name_en AS paid_en, pa.name_ar AS paid_ar
  FROM fa_assets f LEFT JOIN branches b ON b.id=f.branch_id LEFT JOIN suppliers s ON s.id=f.supplier_id LEFT JOIN maint_assets m ON m.id=f.maint_asset_id LEFT JOIN gl_accounts pa ON pa.id=f.paid_account_id`;

function listAssets(db, user, { status } = {}) {
  readOnly(user);
  const rows = db.prepare(`${SELECT} ${status ? 'WHERE f.status=?' : ''} ORDER BY f.code`).all(...(status ? [String(status)] : [])).map((a) => dress(a));
  const live = rows.filter((a) => a.status === 'IN_USE');
  const byCat = CATS.map((c) => { const l = live.filter((a) => a.category === c); return { category: c, count: l.length, cost_h: l.reduce((s, a) => s + a.cost_h, 0), accumulated_h: l.reduce((s, a) => s + a.accumulated_h, 0), book_value_h: l.reduce((s, a) => s + a.book_value_h, 0) }; });
  return { assets: rows, by_category: byCat, maint_assets: db.prepare('SELECT id, name, kind, tag FROM maint_assets WHERE active=1 OR id IN (SELECT maint_asset_id FROM fa_assets) ORDER BY name').all() };
}
function getAsset(db, user, assetId) {
  readOnly(user);
  const a = db.prepare(`${SELECT} WHERE f.id=?`).get(id(assetId, 'asset'));
  if (!a) throw notFound('Asset not found');
  const d = dress(a);
  let acc = a.opening_accum_h;
  d.request = OW.assetRequest(db, a.id); // the payment request that pays the supplier for it
  d.owed = OW.openAssets(db, a.supplier_id || -1).some((x) => x.id === a.id);
  d.same_number = a.supplier_id ? OW.usesOf(db, a.supplier_id)(a.invoice_no, 'ASSET', a.id) : [];
  d.schedule = schedule(a, '9999-12').map((x) => { acc += x.amount_h; return { ...x, accumulated_h: acc, book_value_h: a.cost_h - acc, booked: x.month <= lastDueMonth() }; });
  d.can = { edit: user.role === ACC && a.status === 'IN_USE', dispose: user.role === ACC && a.status === 'IN_USE', cancel: user.role === CFO && a.status === 'IN_USE' };
  return d;
}
function read(db, body) {
  const name = str(body.name, 120);
  if (!name) throw bad('Enter the asset name');
  const category = CATS.includes(body.category) ? body.category : null;
  if (!category) throw bad('Choose the kind of asset');
  const branch = body.branch_id ? id(body.branch_id, 'branch') : null;
  if (branch && !db.prepare('SELECT 1 FROM branches WHERE id=?').get(branch)) throw bad('Branch not found');
  const location = branch ? null : (LOCATIONS.includes(body.location) ? body.location : 'HEAD_OFFICE');
  const date = reqDate(body.acquired_date, 'date it went into use');
  const cost = money(body.cost, 'cost');
  if (!cost) throw bad('Enter the cost before VAT');
  const vat = money(body.vat, 'VAT') ?? 0, salvage = money(body.salvage, 'value at the end') ?? 0;
  if (salvage >= cost) throw bad('The value at the end must be less than the cost');
  const life = Number(body.life_months);
  if (!Number.isInteger(life) || life < 1 || life > 600) throw bad('Enter the useful life in months (1 to 600)');
  const funding = ['SUPPLIER', 'PAID', 'OPENING'].includes(body.funding) ? body.funding : null;
  if (!funding) throw bad('Say how the asset was paid for');
  let supplier = null, paid = null, opening = 0;
  if (funding === 'SUPPLIER') { supplier = id(body.supplier_id, 'supplier'); if (!db.prepare('SELECT 1 FROM suppliers WHERE id=?').get(supplier)) throw bad('Supplier not found'); }
  else if (body.supplier_id) supplier = id(body.supplier_id, 'supplier');
  if (funding === 'PAID') {
    paid = id(body.paid_account_id, 'bank or cash account');
    const a = db.prepare('SELECT grp, active FROM gl_accounts WHERE id=?').get(paid);
    if (!a || !a.active || a.grp !== 'CASH') throw bad('Choose the bank or cash account it was paid from');
  }
  if (funding === 'OPENING') {
    opening = money(body.opening_accum, 'depreciation already charged') ?? 0;
    if (opening > cost - salvage) throw bad('The depreciation already charged cannot be more than the cost less the value at the end');
    if (vat) throw bad('An asset already owned when the books started has no VAT to book');
  }
  const maint = body.maint_asset_id ? id(body.maint_asset_id, 'maintenance asset') : null;
  if (maint && !db.prepare('SELECT 1 FROM maint_assets WHERE id=?').get(maint)) throw bad('Maintenance asset not found');
  return { name, category, branch_id: branch, location, acquired_date: date, cost_h: cost, vat_h: vat, salvage_h: salvage, life_months: life, funding, supplier_id: supplier,
    paid_account_id: paid, opening_accum_h: opening, maint_asset_id: maint, invoice_no: str(body.invoice_no, 60), notes: str(body.notes, 500) };
}
const COLS = ['name', 'category', 'branch_id', 'location', 'acquired_date', 'cost_h', 'vat_h', 'salvage_h', 'life_months', 'funding', 'supplier_id', 'paid_account_id', 'opening_accum_h', 'maint_asset_id', 'invoice_no', 'notes'];
function createAsset(db, user, body) {
  accOnly(user);
  const v = read(db, body);
  S.assertOpen(db, v.acquired_date);
  return db.tx(() => {
    const last = db.prepare("SELECT code FROM fa_assets ORDER BY id DESC LIMIT 1").get();
    const code = `FA-${String(last ? Number(last.code.split('-')[1]) + 1 : 1).padStart(4, '0')}`;
    const nid = Number(db.prepare(`INSERT INTO fa_assets (code, ${COLS.join(', ')}, status, created_by, created_at, updated_at) VALUES (?, ${COLS.map(() => '?').join(',')}, 'IN_USE', ?,?,?)`)
      .run(code, ...COLS.map((k) => v[k]), user.id, now(), now()).lastInsertRowid);
    audit(db, user, 'ASSET_ADDED', 'fa_asset', nid, `${code} ${v.name}: SAR ${sar(v.cost_h)}, ${v.life_months} months`);
    return getAsset(db, user, nid);
  });
}
// Changes reach the books from the month they are made; months already closed are corrected on the next open day.
function updateAsset(db, user, assetId, body) {
  accOnly(user);
  return db.tx(() => {
    const a = db.prepare('SELECT * FROM fa_assets WHERE id=?').get(id(assetId, 'asset'));
    if (!a) throw notFound('Asset not found');
    if (a.status !== 'IN_USE') throw conflict('Only an asset in use can be changed');
    const v = read(db, { ...a, cost: sar(a.cost_h), vat: sar(a.vat_h), salvage: sar(a.salvage_h), opening_accum: sar(a.opening_accum_h), ...body });
    if (v.acquired_date !== a.acquired_date) { S.assertOpen(db, a.acquired_date); S.assertOpen(db, v.acquired_date); }
    if ((v.cost_h !== a.cost_h || v.vat_h !== a.vat_h || v.funding !== a.funding) && S.isLocked(db, a.acquired_date)) throw conflict('The purchase is in a closed month: its cost and how it was paid cannot change');
    const owed = v.cost_h !== a.cost_h || v.vat_h !== a.vat_h || v.funding !== a.funding || v.supplier_id !== a.supplier_id;
    const pr = owed ? OW.assetRequest(db, a.id) : null;
    if (pr) throw conflict(`This asset is in payment request ${pr.number}: what it cost and who is paid cannot change`);
    db.prepare(`UPDATE fa_assets SET ${COLS.map((k) => `${k}=?`).join(', ')}, updated_at=? WHERE id=?`).run(...COLS.map((k) => v[k]), now(), a.id);
    const what = COLS.filter((k) => String(v[k] ?? '') !== String(a[k] ?? ''));
    audit(db, user, 'ASSET_UPDATED', 'fa_asset', a.id, `${a.code} changed: ${what.join(', ') || 'nothing'}`, { before: Object.fromEntries(what.map((k) => [k, a[k]])), after: Object.fromEntries(what.map((k) => [k, v[k]])) });
    return getAsset(db, user, a.id);
  });
}
function disposeAsset(db, user, assetId, body) {
  accOnly(user);
  return db.tx(() => {
    const a = db.prepare('SELECT * FROM fa_assets WHERE id=?').get(id(assetId, 'asset'));
    if (!a) throw notFound('Asset not found');
    if (a.status !== 'IN_USE') throw conflict('This asset is not in use');
    const d = reqDate(body.date, 'date');
    if (d < a.acquired_date) throw bad('The date cannot be before it went into use');
    if (d > today()) throw bad('The date cannot be in the future');
    S.assertOpen(db, d);
    const proceeds = money(body.proceeds, 'amount received') ?? 0;
    let acc = null;
    if (proceeds) { acc = id(body.account_id, 'bank or cash account'); const x = db.prepare('SELECT grp, active FROM gl_accounts WHERE id=?').get(acc); if (!x || !x.active || x.grp !== 'CASH') throw bad('Choose the bank or cash account the money went into'); }
    const note = str(body.note, 300);
    if (!note) throw bad('Say why it left (sold, scrapped, stolen…)');
    db.prepare("UPDATE fa_assets SET status='DISPOSED', disposed_date=?, disposal_proceeds_h=?, disposal_account_id=?, disposal_note=?, updated_at=? WHERE id=?").run(d, proceeds, acc, note, now(), a.id);
    audit(db, user, 'ASSET_DISPOSED', 'fa_asset', a.id, `${a.code} left the books on ${d}${proceeds ? ` for SAR ${sar(proceeds)}` : ''}: ${note}`);
    return getAsset(db, user, a.id);
  });
}
function cancelAsset(db, user, assetId, { reason }) {
  if (user.role !== CFO) throw new AppError(403, 'Only the CFO can cancel an asset');
  return db.tx(() => {
    const a = db.prepare('SELECT * FROM fa_assets WHERE id=?').get(id(assetId, 'asset'));
    if (!a) throw notFound('Asset not found');
    if (a.status !== 'IN_USE') throw conflict('Only an asset in use can be cancelled');
    const why = str(reason, 300);
    if (!why) throw bad('Say why it is cancelled');
    const pr = OW.assetRequest(db, a.id);
    if (pr) throw conflict(`This asset is in payment request ${pr.number}, so it cannot be cancelled`);
    db.prepare("UPDATE fa_assets SET status='CANCELLED', disposal_note=?, updated_at=? WHERE id=?").run(why, now(), a.id);
    audit(db, user, 'ASSET_CANCELLED', 'fa_asset', a.id, `${a.code} cancelled (entered by mistake): ${why}`);
    return getAsset(db, user, a.id);
  });
}

function glEntries(ctx) {
  const { db } = ctx;
  const until = lastDueMonth(ctx.today);
  const dep = new Map(); // month → lines
  for (const a of db.prepare("SELECT * FROM fa_assets WHERE status IN ('IN_USE','DISPOSED')").all()) {
    const fa = ctx.acc(`FA:${a.category}`), fad = ctx.acc(`FAD:${a.category}`), b = a.branch_id;
    const lines = [{ a: fa, v: a.cost_h, b }];
    if (a.funding === 'OPENING') {
      if (a.opening_accum_h) lines.push({ a: fad, v: -a.opening_accum_h, b });
      lines.push({ a: ctx.acc('OPENING'), v: -(a.cost_h - a.opening_accum_h) });
    } else {
      if (a.vat_h) lines.push({ a: ctx.acc('VAT_INPUT'), v: a.vat_h, vb: 'PURCHASES', base: a.cost_h });
      lines.push(a.funding === 'SUPPLIER' ? { a: ctx.acc('AP'), v: -(a.cost_h + a.vat_h), p: `S:${a.supplier_id}` } : { a: a.paid_account_id, v: -(a.cost_h + a.vat_h) });
    }
    ctx.add({ source: `FAA:${a.id}`, date: a.acquired_date, ref: a.code, memo: `${a.funding === 'OPENING' ? 'Asset owned when the books started' : 'Asset bought'}: ${a.name}`, lines });
    let total = a.opening_accum_h;
    for (const x of schedule(a, until)) {
      total += x.amount_h;
      if (!dep.has(x.month)) dep.set(x.month, []);
      dep.get(x.month).push({ a: ctx.acc('DEPRECIATION'), v: x.amount_h, b }, { a: fad, v: -x.amount_h, b });
    }
    if (a.status === 'DISPOSED') {
      const proceeds = a.disposal_proceeds_h || 0, gain = proceeds - (a.cost_h - total);
      const out = [{ a: fad, v: total, b }, { a: fa, v: -a.cost_h, b }];
      if (proceeds) out.push({ a: a.disposal_account_id, v: proceeds });
      if (gain > 0) out.push({ a: ctx.acc('ASSET_GAIN'), v: -gain, b }); else if (gain < 0) out.push({ a: ctx.acc('ASSET_LOSS'), v: -gain, b });
      ctx.add({ source: `FAX:${a.id}`, date: a.disposed_date, ref: a.code, memo: `Asset left the books: ${a.name} (${a.disposal_note || ''})`, lines: out });
    }
  }
  for (const [m, lines] of dep) ctx.add({ source: `FAD:${m}`, date: monthEnd(m), ref: `Depreciation ${m}`, memo: `Depreciation for ${m}`, lines });
}

module.exports = { listAssets, getAsset, createAsset, updateAsset, disposeAsset, cancelAsset, schedule, lastDueMonth, dress, glEntries, CATS };
