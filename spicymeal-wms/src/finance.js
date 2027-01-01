'use strict';
// Accounts & CFO features: item costs, valued reports, statements, stock value, supplier invoices,
// factory yield, month-end lock, change log, payment requests.
// All money is integer halalas (1 SAR = 100).

const S = require('./services');
const { AppError, money, audit, assertOpen, id, qty, reqDate, bad, notFound, conflict, IN, COMMITTED, now, today, addDays } = S;

const OW = require('./supplierowed');
const ACC = 'ACCOUNTANT';
const CFO = 'CFO';
const canRead = (u) => [ACC, CFO].includes(u.role);
const readOnly = (u) => { if (!canRead(u)) throw new AppError(403, 'Accounts access only'); };
const accOnly = (u) => { if (u.role !== ACC) throw new AppError(403, 'Only the accountant can do this'); };
const canSeeRequests = (u) => canRead(u) || u.role === 'ADMIN';
const seeRequests = (u) => { if (!canSeeRequests(u)) throw new AppError(403, 'Accounts access only'); };
const cfoOnly = (u) => { if (u.role !== CFO) throw new AppError(403, 'Only the CFO can do this'); };
const str = (v, max) => (v === undefined || v === null ? null : String(v).trim().slice(0, max) || null);
const isMonth = (m) => typeof m === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(m);
const monthEnd = (m) => { const [y, mo] = m.split('-').map(Number); return new Date(Date.UTC(y, mo, 0)).toISOString().slice(0, 10); };
// End of a Riyadh business day (UTC+3) as a UTC timestamp — ledger rows before this belong to the day or earlier.
const endOfDayUtc = (d) => new Date(Date.parse(`${d}T00:00:00+03:00`) + 86400000).toISOString();

// Cost of an item on a date (latest cost effective on or before it).
const COST_AT = (itemCol, dateCol) => `(SELECT c.unit_cost_h FROM item_costs c WHERE c.item_id=${itemCol} AND c.effective_from<=${dateCol}
  ORDER BY c.effective_from DESC, c.id DESC LIMIT 1)`;

// ───────────────────────── company & suppliers ─────────────────────────
const COMPANY_KEYS = ['company_name', 'company_name_ar', 'cr_number', 'vat_number', 'address', 'phone', 'email', 'vat_rate_bp'];

function getCompany(db) {
  const out = {};
  for (const r of db.prepare("SELECT key, value FROM app_meta WHERE key LIKE 'company.%'").all()) out[r.key.slice(8)] = r.value;
  out.vat_rate_bp = Number(out.vat_rate_bp ?? 1500);
  try { out.bank_accounts = JSON.parse(out.bank_accounts || '[]'); } catch { out.bank_accounts = []; }
  return out;
}

// Change log text for bank details: the summary shows only the last 4 digits of an IBAN, the details keep the full values.
const ibanEnd = (iban) => (iban ? `ending ${String(iban).slice(-4)}` : 'none');
const acctText = (list) => (list.length ? list.map((a) => [a.bank, a.iban && `IBAN ${ibanEnd(a.iban)}`].filter(Boolean).join(' ')).join('; ') : 'none');
const BANK_FIELDS = ['bank_name', 'iban'];
// The last change of a supplier's bank details in the 30 days before a request was made, so the CFO sees it on the request.
const BANK_CHANGE_DAYS = 30;
function bankChangeBefore(db, supplierId, at) {
  const from = new Date(Date.parse(at) - BANK_CHANGE_DAYS * 864e5).toISOString();
  const r = db.prepare(`SELECT a.at, u.name AS by_name FROM audit_log a LEFT JOIN users u ON u.id=a.user_id WHERE a.action='SUPPLIER_UPDATED' AND a.entity='supplier' AND a.entity_id=?
    AND a.at BETWEEN ? AND ? AND (a.details LIKE '%"field":"iban"%' OR a.details LIKE '%"field":"bank_name"%') ORDER BY a.id DESC LIMIT 1`).get(supplierId, from, at);
  return r ? { at: r.at, by_name: r.by_name || null } : null;
}
const FIELD_LABEL = { company_name: 'name', company_name_ar: 'Arabic name', supplier_name: 'name', cr_number: 'CR number', vat_number: 'VAT number', vat_rate_bp: 'VAT rate',
  contact_name: 'contact', phone: 'phone', email: 'email', address: 'address', bank_name: 'bank', iban: 'IBAN', payment_terms_days: 'payment terms', payment_terms_day: 'payment day of the next month', active: 'active' };

function setCompany(db, user, body) {
  accOnly(user);
  const up = db.prepare("INSERT INTO app_meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value");
  const before = getCompany(db);
  db.tx(() => {
    if (body.bank_accounts !== undefined) {
      if (!Array.isArray(body.bank_accounts)) throw bad('Bank accounts must be a list');
      const list = body.bank_accounts.map((a) => ({ bank: str(a?.bank, 80), iban: (str(a?.iban, 40) || '').replace(/\s+/g, '').toUpperCase() || null }))
        .filter((a) => a.bank || a.iban);
      for (const a of list) {
        if (!a.bank) throw bad('Each company account needs a bank name');
        if (a.iban && !/^[A-Z]{2}\d{2}[A-Z0-9]{10,30}$/.test(a.iban)) throw bad(`IBAN looks wrong: ${a.iban}`);
      }
      if (list.length > 20) throw bad('Too many bank accounts');
      up.run('company.bank_accounts', JSON.stringify(list));
    }
    for (const k of COMPANY_KEYS) {
      if (body[k] === undefined) continue;
      let v = String(body[k] ?? '').trim().slice(0, 300);
      if (k === 'vat_rate_bp') {
        const pct = Number(v);
        if (!(pct >= 0 && pct <= 100)) throw bad('VAT rate must be between 0 and 100');
        v = String(Math.round(pct * 100));
      }
      if (k === 'company_name' && !v) throw bad('Company name is required');
      up.run('company.' + k, v);
    }
    const after = getCompany(db);
    const changes = [...COMPANY_KEYS, 'bank_accounts'].filter((k) => JSON.stringify(before[k] ?? null) !== JSON.stringify(after[k] ?? null))
      .map((k) => ({ field: k, label: FIELD_LABEL[k] || 'bank accounts', from: before[k] ?? null, to: after[k] ?? null }));
    const said = changes.map((c) => (c.field === 'bank_accounts' ? `bank accounts ${acctText(c.from || [])} → ${acctText(c.to || [])}` : c.label));
    audit(db, user, 'COMPANY_UPDATED', 'company', null, `Company details updated${said.length ? `: ${said.join(', ')}` : ''}`, { changes });
  });
  return getCompany(db);
}

const SUPPLIER_FIELDS = ['supplier_name', 'vat_number', 'cr_number', 'contact_name', 'phone', 'email', 'address', 'bank_name', 'iban', 'payment_terms_days', 'payment_terms_day'];

function listSuppliersFull(db, user) {
  readOnly(user);
  return db.prepare(`SELECT s.*, (SELECT COUNT(*) FROM supplier_receipts r WHERE r.supplier_id=s.id AND r.cancelled_at IS NULL) AS receipts
    FROM suppliers s ORDER BY s.active DESC, s.supplier_name`).all();
}

function saveSupplier(db, user, supplierId, body) {
  accOnly(user);
  const vals = {};
  for (const f of SUPPLIER_FIELDS) if (body[f] !== undefined) vals[f] = str(body[f], f === 'address' ? 300 : 120);
  if (vals.iban) {
    vals.iban = vals.iban.replace(/\s+/g, '').toUpperCase();
    if (!/^[A-Z]{2}\d{2}[A-Z0-9]{10,30}$/.test(vals.iban)) throw bad('IBAN looks wrong (e.g. SA0380000000608010167519)');
  }
  if (vals.payment_terms_days !== undefined && vals.payment_terms_days !== null) vals.payment_terms_days = qty(vals.payment_terms_days, 'payment terms');
  if (vals.payment_terms_day != null) {
    vals.payment_terms_day = qty(vals.payment_terms_day, 'payment day');
    if (vals.payment_terms_day < 1 || vals.payment_terms_day > 31) throw bad('The day of the next month is from 1 to 31');
    if (vals.payment_terms_days != null) throw bad('Choose one: a number of days, or a day of the next month');
    vals.payment_terms_days = null;
  } else if (vals.payment_terms_days != null) vals.payment_terms_day = null; // one replaces the other
  if (body.active !== undefined) vals.active = body.active ? 1 : 0;
  return db.tx(() => {
    let sid = supplierId ? id(supplierId) : null;
    const before = sid ? db.prepare('SELECT * FROM suppliers WHERE id=?').get(sid) : null;
    if (sid) {
      if (!before) throw notFound('Supplier not found');
      if ('supplier_name' in vals && !vals.supplier_name) throw bad('Supplier name is required');
      // The CFO approves a request for the bank details shown on it: they cannot change while one is waiting.
      if (['bank_name', 'iban'].some((k) => k in vals && vals[k] !== before[k])) {
        const waiting = db.prepare("SELECT GROUP_CONCAT(number, ', ') n FROM payment_requests WHERE supplier_id=? AND status IN ('SUBMITTED','APPROVED')").get(sid).n;
        if (waiting) throw conflict(`This supplier has a payment request waiting (${waiting}). Change the bank details after it is paid or cancelled.`);
      }
    } else {
      if (!vals.supplier_name) throw bad('Supplier name is required');
      try { sid = Number(db.prepare('INSERT INTO suppliers (supplier_name) VALUES (?)').run(vals.supplier_name).lastInsertRowid); } catch (e) {
        if (/UNIQUE/.test(e.message)) throw conflict('A supplier with that name already exists'); throw e;
      }
    }
    const keys = Object.keys(vals);
    if (keys.length) {
      try { db.prepare(`UPDATE suppliers SET ${keys.map((k) => `${k}=?`).join(', ')} WHERE id=?`).run(...keys.map((k) => vals[k]), sid); } catch (e) {
        if (/UNIQUE/.test(e.message)) throw conflict('A supplier with that name already exists'); throw e;
      }
    }
    const after = db.prepare('SELECT * FROM suppliers WHERE id=?').get(sid);
    const changes = Object.keys(FIELD_LABEL).filter((k) => k in after && (before ? before[k] : null) !== after[k]).map((k) => ({ field: k, label: FIELD_LABEL[k], from: before ? before[k] : null, to: after[k] }));
    const said = changes.map((c) => (c.field === 'iban' ? `IBAN ${ibanEnd(c.from)} → ${ibanEnd(c.to)}` : c.field === 'bank_name' ? `bank ${c.from || 'none'} → ${c.to || 'none'}` : c.label));
    audit(db, user, supplierId ? 'SUPPLIER_UPDATED' : 'SUPPLIER_ADDED', 'supplier', sid, `Supplier ${after.supplier_name} ${supplierId ? 'updated' : 'added'}${supplierId && said.length ? `: ${said.join(', ')}` : ''}`, { changes });
    // Bank details are where payment fraud starts: the CFO hears of every change at once, and the next payment requests say so (audit 28 Dec 2026, MO-5).
    if (supplierId && changes.some((c) => BANK_FIELDS.includes(c.field))) {
      require('./notify').notify(db, roleUsers(db, CFO), { kind: 'REQUEST_UPDATE', title: `Supplier bank details changed: ${after.supplier_name}`, body: `Changed by ${user.name}. Check the bank details on the supplier's next payment request.`, link: `#/supplier-accounts/${sid}` }, user);
    }
    return after;
  });
}

// ───────────────────────── item costs ─────────────────────────
function listItemCosts(db, user, { date } = {}) {
  readOnly(user);
  const d = date ? reqDate(date) : today();
  return db.prepare(`
    SELECT i.id, i.item_code, i.item_name, i.item_name_ar, i.category, i.unit, i.orderable, w.name AS source_name, w.code AS source_code,
      ${COST_AT('i.id', '?')} AS unit_cost_h,
      (SELECT c.effective_from FROM item_costs c WHERE c.item_id=i.id AND c.effective_from<=? ORDER BY c.effective_from DESC, c.id DESC LIMIT 1) AS cost_from,
      (SELECT c.unit_cost_h FROM item_costs c WHERE c.item_id=i.id AND c.effective_from>? ORDER BY c.effective_from, c.id LIMIT 1) AS next_cost_h,
      (SELECT c.effective_from FROM item_costs c WHERE c.item_id=i.id AND c.effective_from>? ORDER BY c.effective_from, c.id LIMIT 1) AS next_cost_from,
      (SELECT ri.unit_cost_h FROM supplier_receipt_items ri JOIN supplier_receipts r ON r.id=ri.receipt_id AND r.cancelled_at IS NULL
        WHERE ri.item_id=i.id AND ri.unit_cost_h IS NOT NULL ORDER BY r.received_date DESC, r.id DESC LIMIT 1) AS last_purchase_h
    FROM items i JOIN warehouses w ON w.id=i.warehouse_id
    WHERE i.active=1 ORDER BY i.warehouse_id, i.sort_order`).all(d, d, d, d);
}

function setItemCosts(db, user, { effective_from, lines, note }) {
  accOnly(user);
  const eff = effective_from ? reqDate(effective_from, 'effective date') : today();
  if (!Array.isArray(lines) || !lines.length) throw bad('Nothing to save');
  const clean = lines.map((l) => ({ item_id: id(l.item_id, 'item'), cost: money(l.unit_cost, 'unit cost') })).filter((l) => l.cost !== null);
  if (!clean.length) throw bad('Enter at least one cost');
  return db.tx(() => {
    const closed = db.prepare('SELECT month FROM periods WHERE locked=1 AND month>=? ORDER BY month LIMIT 1').get(eff.slice(0, 7));
    if (closed) throw conflict(`${closed.month} is closed — a cost starting ${eff} would change its figures. Use a date after the last closed month.`);
    const ins = db.prepare('INSERT INTO item_costs (item_id, unit_cost_h, effective_from, note, created_by, created_at) VALUES (?,?,?,?,?,?)');
    const prev = db.prepare(`SELECT ${COST_AT('?', '?')} AS c`);
    const changed = [];
    for (const l of clean) {
      const it = db.prepare('SELECT item_code FROM items WHERE id=?').get(l.item_id);
      if (!it) throw bad('Unknown item');
      const before = prev.get(l.item_id, eff).c;
      if (before === l.cost) continue;
      ins.run(l.item_id, l.cost, eff, str(note, 200), user.id, now());
      changed.push({ item: it.item_code, from: before, to: l.cost });
    }
    if (changed.length) {
      audit(db, user, 'COST_CHANGED', 'item_cost', null, `Cost change from ${eff}: ` + changed.slice(0, 12).map((c) => `${c.item} ${c.from == null ? '—' : (c.from / 100).toFixed(2)}→${(c.to / 100).toFixed(2)}`).join(', ') + (changed.length > 12 ? ` (+${changed.length - 12} more)` : ''), changed);
    }
    return { saved: changed.length, effective_from: eff };
  });
}

function costHistory(db, user, itemId) {
  readOnly(user);
  return db.prepare(`SELECT c.id, c.unit_cost_h, c.effective_from, c.note, c.created_at, u.name AS created_by_name
    FROM item_costs c JOIN users u ON u.id=c.created_by WHERE c.item_id=? ORDER BY c.effective_from DESC, c.id DESC`).all(id(itemId));
}

// ───────────────────────── valued reports ─────────────────────────
// Adds SAR values to the accepted-quantities report (accountant / CFO only).
function valueAcceptedReport(db, user, rep) {
  if (!canRead(user)) return rep;
  const wh = rep.source?.id || null;
  const rows = db.prepare(`
    SELECT i.item_code, SUM(oi.accepted_quantity * ${COST_AT('oi.item_id', 'o.order_date')}) AS value_h,
      SUM(CASE WHEN ${COST_AT('oi.item_id', 'o.order_date')} IS NULL THEN 1 ELSE 0 END) AS missing
    FROM orders o JOIN order_items oi ON oi.order_id=o.id JOIN items i ON i.id=oi.item_id
    WHERE o.branch_id=? AND o.order_date BETWEEN ? AND ? AND o.status IN (${IN(COMMITTED)}) AND oi.accepted_quantity>0 ${wh ? 'AND o.warehouse_id=?' : ''}
    GROUP BY i.id`).all(rep.branch.id, rep.from, rep.to, ...COMMITTED, ...(wh ? [wh] : []));
  const byCode = new Map(rows.map((r) => [r.item_code, r]));
  for (const it of rep.items) {
    const v = byCode.get(it.item_code);
    it.value_h = v?.value_h ?? null;
    it.missing_cost = !!v?.missing;
    it.avg_unit_cost_h = it.value_h != null && it.accepted_quantity ? Math.round(it.value_h / it.accepted_quantity) : null;
  }
  const ov = db.prepare(`SELECT SUM(oi.accepted_quantity * ${COST_AT('oi.item_id', 'o.order_date')}) v FROM orders o JOIN order_items oi ON oi.order_id=o.id WHERE o.id=?`);
  for (const o of rep.orders) o.value_h = ov.get(o.id).v;
  rep.total_value_h = rep.items.reduce((a, i) => a + (i.value_h || 0), 0);
  rep.missing_costs = rep.items.filter((i) => i.missing_cost).length;
  return rep;
}

function branchesSummary(db, user, { from, to }) {
  readOnly(user);
  reqDate(from, 'from date'); reqDate(to, 'to date');
  if (from > to) throw bad('"From" date must be on or before "To" date');
  const rows = db.prepare(`
    SELECT b.id AS branch_id, b.branch_code, b.branch_name,
      COUNT(DISTINCT CASE WHEN o.warehouse_id=1 THEN o.id END) AS wh_orders,
      COUNT(DISTINCT CASE WHEN o.warehouse_id=2 THEN o.id END) AS fac_orders,
      COALESCE(SUM(CASE WHEN o.warehouse_id=1 THEN oi.accepted_quantity END),0) AS wh_qty,
      COALESCE(SUM(CASE WHEN o.warehouse_id=2 THEN oi.accepted_quantity END),0) AS fac_qty,
      COALESCE(SUM(CASE WHEN o.warehouse_id=1 THEN oi.accepted_quantity * ${COST_AT('oi.item_id', 'o.order_date')} END),0) AS wh_value_h,
      COALESCE(SUM(CASE WHEN o.warehouse_id=2 THEN oi.accepted_quantity * ${COST_AT('oi.item_id', 'o.order_date')} END),0) AS fac_value_h,
      SUM(CASE WHEN oi.accepted_quantity>0 AND ${COST_AT('oi.item_id', 'o.order_date')} IS NULL THEN 1 ELSE 0 END) AS missing
    FROM branches b
    LEFT JOIN orders o ON o.branch_id=b.id AND o.order_date BETWEEN ? AND ? AND o.status IN (${IN(COMMITTED)})
    LEFT JOIN order_items oi ON oi.order_id=o.id AND oi.accepted_quantity>0
    WHERE b.active=1 GROUP BY b.id ORDER BY b.branch_name`).all(from, to, ...COMMITTED);
  // goods the branch gave back to the warehouse / factory are taken off what it is charged
  const ret = new Map(db.prepare(`SELECT a.branch_id, SUM(a.quantity) qty, COALESCE(SUM(a.quantity * ${COST_AT('a.item_id', 'a.adj_date')}),0) value_h,
      SUM(CASE WHEN ${COST_AT('a.item_id', 'a.adj_date')} IS NULL THEN 1 ELSE 0 END) missing
    FROM stock_adjustments a WHERE a.kind='BRANCH_RETURN' AND a.adj_date BETWEEN ? AND ? GROUP BY a.branch_id`).all(from, to).map((r) => [r.branch_id, r]));
  for (const r of rows) {
    const x = ret.get(r.branch_id);
    r.returned_qty = x?.qty || 0; r.returned_value_h = x?.value_h || 0; r.missing += x?.missing || 0;
    r.total_value_h = r.wh_value_h + r.fac_value_h - r.returned_value_h;
  }
  const t = (k) => rows.reduce((a, r) => a + r[k], 0);
  return { from, to, branches: rows, totals: { wh_orders: t('wh_orders'), fac_orders: t('fac_orders'), wh_value_h: t('wh_value_h'), fac_value_h: t('fac_value_h'), returned_value_h: t('returned_value_h'), total_value_h: t('total_value_h') }, missing_costs: t('missing') };
}

function branchStatement(db, user, { branch_id, month }) {
  readOnly(user);
  if (!isMonth(month)) throw bad('Choose a month');
  const b = db.prepare('SELECT id, branch_code, branch_name FROM branches WHERE id=?').get(id(branch_id, 'branch'));
  if (!b) throw notFound('Branch not found');
  const from = `${month}-01`, to = monthEnd(month);
  const orders = db.prepare(`
    SELECT o.id, o.order_date, o.status, w.name AS source_name, w.code AS source_code,
      (SELECT GROUP_CONCAT(name, ' · ') FROM (SELECT DISTINCT d.name FROM order_sections s JOIN drivers d ON d.id=s.driver_id WHERE s.order_id=o.id ORDER BY d.name)) AS driver_name,
      o.delivered_at, r.received_at
    FROM orders o JOIN warehouses w ON w.id=o.warehouse_id
    LEFT JOIN receivings r ON r.order_id=o.id
    WHERE o.branch_id=? AND o.order_date BETWEEN ? AND ? AND o.status IN (${IN(COMMITTED)})
    ORDER BY o.order_date, o.warehouse_id`).all(b.id, from, to, ...COMMITTED);
  const lines = db.prepare(`
    SELECT i.item_code, i.item_name, i.item_name_ar, i.unit, oi.accepted_quantity, ri.received_quantity,
      ${COST_AT('oi.item_id', 'o.order_date')} AS unit_cost_h
    FROM order_items oi JOIN items i ON i.id=oi.item_id JOIN orders o ON o.id=oi.order_id
    LEFT JOIN receivings r ON r.order_id=o.id LEFT JOIN receiving_items ri ON ri.receiving_id=r.id AND ri.item_id=oi.item_id
    WHERE oi.order_id=? AND oi.accepted_quantity>0 ORDER BY i.sort_order`);
  const totals = { wh_h: 0, fac_h: 0, returns_h: 0, total_h: 0, diff_lines: 0, diff_value_h: 0, missing: 0 };
  for (const o of orders) {
    o.lines = lines.all(o.id);
    o.value_h = 0;
    for (const l of o.lines) {
      l.value_h = l.unit_cost_h == null ? null : l.unit_cost_h * l.accepted_quantity;
      if (l.unit_cost_h == null) totals.missing++;
      o.value_h += l.value_h || 0;
      if (l.received_quantity != null && l.received_quantity !== l.accepted_quantity) {
        totals.diff_lines++;
        totals.diff_value_h += (l.accepted_quantity - l.received_quantity) * (l.unit_cost_h || 0);
      }
    }
    if (o.source_code === 'FAC') totals.fac_h += o.value_h; else totals.wh_h += o.value_h;
  }
  // goods the branch gave back to the warehouse / factory in the month, valued at cost on the day returned, are credited
  const returns = db.prepare(`
    SELECT a.id, a.adj_date, a.reason, a.note, i.item_code, i.item_name, i.item_name_ar, i.unit, a.quantity, w.name AS source_name, w.code AS source_code,
      ${COST_AT('a.item_id', 'a.adj_date')} AS unit_cost_h
    FROM stock_adjustments a JOIN items i ON i.id=a.item_id JOIN warehouses w ON w.id=a.warehouse_id
    WHERE a.kind='BRANCH_RETURN' AND a.branch_id=? AND a.adj_date BETWEEN ? AND ? ORDER BY a.adj_date, a.id`).all(b.id, from, to);
  for (const l of returns) {
    l.value_h = l.unit_cost_h == null ? null : l.unit_cost_h * l.quantity;
    if (l.unit_cost_h == null) totals.missing++;
    totals.returns_h += l.value_h || 0;
  }
  totals.total_h = totals.wh_h + totals.fac_h - totals.returns_h;
  return { company: getCompany(db), branch: b, month, from, to, orders, returns, totals, locked: S.isLocked(db, from), generated_at: now() };
}

function stockValue(db, user, { date, source }) {
  readOnly(user);
  const d = date ? reqDate(date) : today();
  const wh = source ? Number(source) : null;
  const cutoff = endOfDayUtc(d);
  const rows = db.prepare(`
    SELECT i.id, i.item_code, i.item_name, i.item_name_ar, i.category, i.unit, w.name AS source_name, w.code AS source_code,
      COALESCE((SELECT SUM(t.direction*t.quantity) FROM inventory_transactions t WHERE t.item_id=i.id AND t.created_at < ?), 0) AS quantity,
      ${COST_AT('i.id', '?')} AS unit_cost_h
    FROM items i JOIN warehouses w ON w.id=i.warehouse_id
    WHERE (i.active=1 OR EXISTS (SELECT 1 FROM inventory_transactions t WHERE t.item_id=i.id)) ${wh ? 'AND i.warehouse_id=?' : ''}
    ORDER BY i.warehouse_id, i.sort_order`).all(cutoff, d, ...(wh ? [wh] : []));
  const sums = {};
  let total = 0, missing = 0;
  for (const r of rows) {
    r.value_h = r.unit_cost_h == null ? null : r.unit_cost_h * r.quantity;
    if (r.unit_cost_h == null && r.quantity !== 0) missing++;
    total += r.value_h || 0;
    const k = r.source_name;
    sums[k] = sums[k] || { source_name: k, source_code: r.source_code, value_h: 0, categories: {} };
    sums[k].value_h += r.value_h || 0;
    sums[k].categories[r.category] = (sums[k].categories[r.category] || 0) + (r.value_h || 0);
  }
  return { date: d, items: rows, by_source: Object.values(sums), total_value_h: total, missing_costs: missing };
}

// ───────────────────────── supplier invoices (receipts) ─────────────────────────
const ACTIVE_PR = "('SUBMITTED','APPROVED','PAID')";

function receiptTotalsSql() {
  return `(SELECT SUM(ri.quantity * ri.unit_cost_h) FROM supplier_receipt_items ri WHERE ri.receipt_id=r.id) AS total_h,
    (SELECT COUNT(*) FROM supplier_receipt_items ri WHERE ri.receipt_id=r.id AND ri.unit_cost_h IS NULL) AS unpriced,
    (SELECT pr.number FROM payment_request_receipts x JOIN payment_requests pr ON pr.id=x.request_id WHERE x.receipt_id=r.id AND pr.status IN ${ACTIVE_PR} ORDER BY pr.id DESC LIMIT 1) AS request_number,
    (SELECT pr.status FROM payment_request_receipts x JOIN payment_requests pr ON pr.id=x.request_id WHERE x.receipt_id=r.id AND pr.status IN ${ACTIVE_PR} ORDER BY pr.id DESC LIMIT 1) AS request_status,
    (SELECT pr.id FROM payment_request_receipts x JOIN payment_requests pr ON pr.id=x.request_id WHERE x.receipt_id=r.id AND pr.status IN ${ACTIVE_PR} ORDER BY pr.id DESC LIMIT 1) AS request_id`;
}

function listSupplierInvoices(db, user, { from, to, supplier_id, source, status } = {}) {
  readOnly(user);
  const f = from ? reqDate(from, 'from') : addDays(today(), -30);
  const t = to ? reqDate(to, 'to') : today();
  // deliveries cancelled as a mistake are listed only when asked for, never with the others: the totals must not count them
  const where = ['r.received_date BETWEEN ? AND ?', status === 'CANCELLED' ? 'r.cancelled_at IS NOT NULL' : 'r.cancelled_at IS NULL']; const p = [f, t];
  if (supplier_id) { where.push('r.supplier_id=?'); p.push(id(supplier_id, 'supplier')); }
  if (source) { where.push('r.warehouse_id=?'); p.push(id(source, 'source')); }
  let rows = db.prepare(`
    SELECT r.id, r.received_date, r.invoice_no, r.notes, r.no_po_reason, r.matched_at, r.match_note, r.supplier_id, s.supplier_name,
      w.name AS source_name, w.code AS source_code, u.name AS received_by_name, um.name AS matched_by_name, ${receiptTotalsSql()}
    FROM supplier_receipts r JOIN suppliers s ON s.id=r.supplier_id JOIN warehouses w ON w.id=r.warehouse_id
    JOIN users u ON u.id=r.received_by LEFT JOIN users um ON um.id=r.matched_by
    WHERE ${where.join(' AND ')} ORDER BY r.received_date DESC, r.id DESC`).all(...p); // no limit: the totals and the status filter below need every receipt of the period
  for (const r of rows) {
    r.state = status === 'CANCELLED' ? 'CANCELLED' : r.request_status === 'PAID' ? 'PAID' : r.request_status ? 'IN_REQUEST' : r.matched_at ? 'MATCHED' : r.unpriced || !r.invoice_no ? 'INCOMPLETE' : 'TO_CHECK';
  }
  if (status) rows = rows.filter((r) => String(status).split(',').includes(r.state));
  const bySupplierMonth = {};
  for (const r of rows) {
    const k = `${r.supplier_name}|${r.received_date.slice(0, 7)}`;
    bySupplierMonth[k] = bySupplierMonth[k] || { supplier_name: r.supplier_name, month: r.received_date.slice(0, 7), receipts: 0, total_h: 0, unpriced: 0 };
    bySupplierMonth[k].receipts++;
    bySupplierMonth[k].total_h += r.total_h || 0;
    bySupplierMonth[k].unpriced += r.unpriced ? 1 : 0;
  }
  return { from: f, to: t, receipts: rows, by_supplier_month: Object.values(bySupplierMonth).sort((a, b) => b.month.localeCompare(a.month) || a.supplier_name.localeCompare(b.supplier_name)) };
}

function getSupplierInvoice(db, user, receiptId) {
  if (!canRead(user)) throw new AppError(403, 'Accounts access only');
  const r = db.prepare(`SELECT r.*, s.supplier_name, w.name AS source_name, w.code AS source_code, u.name AS received_by_name, um.name AS matched_by_name, ux.name AS cancelled_by_name, ${receiptTotalsSql()}
    FROM supplier_receipts r JOIN suppliers s ON s.id=r.supplier_id JOIN warehouses w ON w.id=r.warehouse_id
    JOIN users u ON u.id=r.received_by LEFT JOIN users um ON um.id=r.matched_by LEFT JOIN users ux ON ux.id=r.cancelled_by WHERE r.id=?`).get(id(receiptId));
  if (!r) throw notFound('Receipt not found');
  r.lines = db.prepare(`SELECT ri.item_id, i.item_code, i.item_name, i.item_name_ar, i.unit, ri.quantity, ri.unit_cost_h,
      ${COST_AT('ri.item_id', '?')} AS standard_cost_h
    FROM supplier_receipt_items ri JOIN items i ON i.id=ri.item_id WHERE ri.receipt_id=? ORDER BY i.sort_order`).all(r.received_date, r.id);
  r.po_match = require('./purchasing').poMatch(db, r.id); // order vs delivery vs invoice, when there is a purchase order
  r.same_number = OW.usesOf(db, r.supplier_id)(r.invoice_no, 'INVOICE', r.id); // the same invoice number recorded somewhere else
  return r;
}

function updateSupplierInvoice(db, user, receiptId, { invoice_no, lines }) {
  accOnly(user);
  return db.tx(() => {
    const r = getSupplierInvoice(db, user, receiptId);
    if (r.cancelled_at) throw conflict('This delivery is already cancelled');
    if (r.request_status) throw conflict(`This receipt is in payment request ${r.request_number} — cancel or reject that request first`);
    if (r.matched_at) throw conflict('Un-check this invoice before changing it');
    assertOpen(db, r.received_date);
    const changes = [], prices = [];
    if (invoice_no !== undefined) {
      const inv = str(invoice_no, 60);
      // the same supplier's invoice number on two receipts would let it be paid twice
      const dup = inv && inv !== r.invoice_no ? db.prepare('SELECT id FROM supplier_receipts WHERE cancelled_at IS NULL AND supplier_id=? AND id<>? AND TRIM(invoice_no)=? COLLATE NOCASE ORDER BY id LIMIT 1').get(r.supplier_id, r.id, inv.trim()) : null;
      if (dup) throw conflict(`Invoice ${inv} is already on receipt #${dup.id} from this supplier`);
      if (inv && inv !== r.invoice_no && require('./supplierload').openingWith(db, r.supplier_id, inv)) throw conflict(`Invoice ${inv} is already in Supplier Opening Balances for this supplier`);
      if (inv !== r.invoice_no) { db.prepare('UPDATE supplier_receipts SET invoice_no=? WHERE id=?').run(inv, r.id); changes.push(`invoice ${r.invoice_no || '—'}→${inv || '—'}`); }
    }
    if (Array.isArray(lines)) {
      const up = db.prepare('UPDATE supplier_receipt_items SET unit_cost_h=? WHERE receipt_id=? AND item_id=?');
      for (const l of lines) {
        const cur = r.lines.find((x) => x.item_id === Number(l.item_id));
        if (!cur) throw bad('Item is not on this receipt');
        const v = money(l.unit_price, 'unit price');
        if (v !== cur.unit_cost_h) { up.run(v, r.id, cur.item_id); prices.push({ itemId: cur.item_id, qty: cur.quantity, oldH: cur.unit_cost_h, unitH: v }); changes.push(`${cur.item_code} ${cur.unit_cost_h == null ? '—' : (cur.unit_cost_h / 100).toFixed(2)}→${v == null ? '—' : (v / 100).toFixed(2)}`); }
      }
    }
    if (prices.length) require('./costing').averageAfterPrice(db, user, { date: r.received_date, what: `delivery #${r.id} priced`, lines: prices });
    if (changes.length) audit(db, user, 'RECEIPT_PRICED', 'supplier_receipt', r.id, `Receipt #${r.id} (${r.supplier_name}) updated: ${changes.join(', ')}`);
    return getSupplierInvoice(db, user, r.id);
  });
}

function setInvoiceMatched(db, user, receiptId, { matched, note }) {
  accOnly(user);
  return db.tx(() => {
    const r = getSupplierInvoice(db, user, receiptId);
    if (r.cancelled_at) throw conflict('This delivery is already cancelled');
    if (r.request_status) throw conflict(`This receipt is in payment request ${r.request_number}`);
    if (matched) {
      if (!r.invoice_no) throw bad('Enter the supplier invoice number first');
      if (r.unpriced) throw bad('Enter a unit price for every line first');
      if (r.po_match?.issues && !str(note, 300)) throw bad('This invoice differs from the purchase order — write a note saying why it is accepted');
      db.prepare('UPDATE supplier_receipts SET matched_at=?, matched_by=?, match_note=? WHERE id=?').run(now(), user.id, str(note, 300), r.id);
      audit(db, user, 'INVOICE_MATCHED', 'supplier_receipt', r.id, `Invoice ${r.invoice_no} (${r.supplier_name}) checked against receipt #${r.id}: SAR ${(r.total_h / 100).toFixed(2)}`);
    } else {
      db.prepare('UPDATE supplier_receipts SET matched_at=NULL, matched_by=NULL, match_note=NULL WHERE id=?').run(r.id);
      audit(db, user, 'INVOICE_UNMATCHED', 'supplier_receipt', r.id, `Invoice ${r.invoice_no || ''} check removed on receipt #${r.id}`);
    }
    return getSupplierInvoice(db, user, r.id);
  });
}

// ───────────────────────── factory yield ─────────────────────────
function factoryYield(db, user, { from, to }) {
  readOnly(user);
  const f = from ? reqDate(from, 'from') : addDays(today(), -30);
  const t = to ? reqDate(to, 'to') : today();
  const batches = db.prepare(`SELECT p.id, p.production_date, p.notes, u.name AS created_by_name FROM production_batches p JOIN users u ON u.id=p.created_by
    WHERE p.cancelled_at IS NULL AND p.production_date BETWEEN ? AND ? ORDER BY p.production_date DESC, p.id DESC`).all(f, t);
  const lines = db.prepare(`SELECT l.item_id, i.item_code, i.item_name, i.item_name_ar, i.orderable, l.direction, l.quantity,
      ${COST_AT('l.item_id', 'p.production_date')} AS unit_cost_h
    FROM production_lines l JOIN items i ON i.id=l.item_id JOIN production_batches p ON p.id=l.batch_id WHERE l.batch_id=? ORDER BY l.direction, i.sort_order`);
  const inputs = new Map(), outputs = new Map();
  let inValue = 0, outValue = 0;
  for (const b of batches) {
    b.lines = lines.all(b.id);
    b.used = b.lines.filter((l) => l.direction < 0).reduce((a, l) => a + l.quantity, 0);
    b.produced = b.lines.filter((l) => l.direction > 0).reduce((a, l) => a + l.quantity, 0);
    b.per_unit = b.used ? Math.round((b.produced / b.used) * 100) / 100 : null;
    for (const l of b.lines) {
      const m = l.direction < 0 ? inputs : outputs;
      const x = m.get(l.item_id) || { item_code: l.item_code, item_name: l.item_name, item_name_ar: l.item_name_ar, quantity: 0, value_h: 0 };
      x.quantity += l.quantity; x.value_h += (l.unit_cost_h || 0) * l.quantity;
      m.set(l.item_id, x);
      if (l.direction < 0) inValue += (l.unit_cost_h || 0) * l.quantity; else outValue += (l.unit_cost_h || 0) * l.quantity;
    }
  }
  const used = [...inputs.values()].reduce((a, x) => a + x.quantity, 0);
  const out = [...outputs.values()].sort((a, b) => a.item_code.localeCompare(b.item_code));
  for (const o of out) o.per_raw_unit = used ? Math.round((o.quantity / used) * 1000) / 1000 : null;
  return { from: f, to: t, batches, inputs: [...inputs.values()], outputs: out,
    totals: { used, produced: out.reduce((a, x) => a + x.quantity, 0), per_raw_unit: used ? Math.round((out.reduce((a, x) => a + x.quantity, 0) / used) * 100) / 100 : null, input_value_h: inValue, output_value_h: outValue } };
}

// ───────────────────────── month-end lock ─────────────────────────
function listPeriods(db, user) {
  readOnly(user);
  const t = today();
  const months = new Set();
  for (let i = 0; i < 12; i++) { const d = new Date(Date.UTC(Number(t.slice(0, 4)), Number(t.slice(5, 7)) - 1 - i, 1)); months.add(d.toISOString().slice(0, 7)); }
  for (const r of db.prepare('SELECT month FROM periods').all()) months.add(r.month);
  const get = db.prepare(`SELECT p.*, ul.name AS locked_by_name, uu.name AS unlocked_by_name FROM periods p
    LEFT JOIN users ul ON ul.id=p.locked_by LEFT JOIN users uu ON uu.id=p.unlocked_by WHERE p.month=?`);
  const ask = db.prepare(`SELECT q.id, q.status, q.reason, q.asked_at, q.decided_at, q.decision_note, a.name AS asked_by_name, d.name AS decided_by_name FROM period_reopen_requests q
    JOIN users a ON a.id=q.asked_by LEFT JOIN users d ON d.id=q.decided_by WHERE q.month=? AND q.status IN ('PENDING','REFUSED') ORDER BY q.id DESC LIMIT 1`);
  const open = db.prepare(`SELECT
      (SELECT COUNT(*) FROM orders WHERE order_date BETWEEN ? AND ? AND status IN ('DRAFT','SUBMITTED')) AS open_orders,
      (SELECT COUNT(*) FROM orders WHERE order_date BETWEEN ? AND ? AND status IN ('ACCEPTED','ASSIGNED','DISPATCHED')) AS not_received,
      (SELECT COUNT(*) FROM supplier_receipts r WHERE r.cancelled_at IS NULL AND r.received_date BETWEEN ? AND ? AND (r.invoice_no IS NULL OR r.matched_at IS NULL)) AS unchecked_invoices`);
  return [...months].sort().reverse().map((m) => {
    const p = get.get(m) || { month: m, locked: 0 };
    const f = `${m}-01`, e = monthEnd(m);
    return { ...p, month: m, locked: !!p.locked, reopen: p.locked ? ask.get(m) || null : null, current: m === t.slice(0, 7), future: m > t.slice(0, 7), ...open.get(f, e, f, e, f, e) };
  });
}

function lockPeriod(db, user, { month }) {
  accOnly(user);
  if (!isMonth(month)) throw bad('Invalid month');
  if (month > today().slice(0, 7)) throw bad('You cannot close a future month');
  return db.tx(() => {
    if (S.isLocked(db, `${month}-01`)) throw conflict(`${month} is already closed`);
    require('./ledger').sync(db, { force: true }); // the books first, so what is closed is exactly what the month holds
    db.prepare(`INSERT INTO periods (month, locked, locked_by, locked_at) VALUES (?,1,?,?)
      ON CONFLICT(month) DO UPDATE SET locked=1, locked_by=excluded.locked_by, locked_at=excluded.locked_at`).run(month, user.id, now());
    audit(db, user, 'PERIOD_LOCKED', 'period', null, `Closed ${month}`);
    return { ok: true };
  });
}

// Reopening takes two people: the accountant asks with a reason, the CFO approves. Approving reopens the month at once.
function checkReopen(db, month) {
  if (!S.isLocked(db, `${month}-01`)) throw conflict(`${month} is not closed`);
  // VAT already filed must stay as filed: what changes later belongs in an open month, and so in the next return
  const vat = db.prepare("SELECT period_from, period_to FROM vat_returns WHERE status='FILED' AND period_from<=? AND period_to>=? LIMIT 1").get(monthEnd(month), `${month}-01`);
  if (vat) throw conflict(`The VAT return for ${vat.period_from} to ${vat.period_to} is recorded as filed. Enter the change in an open month, or ask the CFO to cancel that return first.`);
}
function tellReopen(db, user, to, kind, title, body) {
  require('./notify').notify(db, to, { kind, title, body, link: '#/periods' }, user);
}
function askReopen(db, user, { month, reason }) {
  accOnly(user);
  if (!isMonth(month)) throw bad('Invalid month');
  const why = str(reason, 300);
  if (!why) throw bad('A reason is required to reopen a month');
  return db.tx(() => {
    checkReopen(db, month);
    if (db.prepare("SELECT 1 FROM period_reopen_requests WHERE month=? AND status='PENDING'").get(month)) throw conflict(`The CFO was already asked to reopen ${month}`);
    const rid = Number(db.prepare('INSERT INTO period_reopen_requests (month, reason, asked_by, asked_at) VALUES (?,?,?,?)').run(month, why, user.id, now()).lastInsertRowid);
    audit(db, user, 'PERIOD_REOPEN_ASKED', 'period', rid, `Asked the CFO to reopen ${month}: ${why}`);
    tellReopen(db, user, roleUsers(db, CFO), 'REQUEST', `${user.name} asks you to reopen ${month}`, `Reason: ${why}`);
    return { ok: true, id: rid };
  });
}
function pendingReopen(db, reqId) {
  const r = db.prepare('SELECT * FROM period_reopen_requests WHERE id=?').get(id(reqId, 'request'));
  if (!r) throw notFound('Request not found');
  if (r.status !== 'PENDING') throw conflict('This request was already decided');
  return r;
}
function decideReopen(db, user, reqId, { approve, note }) {
  cfoOnly(user);
  if (typeof approve !== 'boolean') throw bad('Choose approve or refuse');
  const why = str(note, 300);
  return db.tx(() => {
    const r = pendingReopen(db, reqId);
    if (approve) {
      checkReopen(db, r.month);
      db.prepare('UPDATE periods SET locked=0, unlocked_by=?, unlocked_at=?, unlock_reason=? WHERE month=?').run(user.id, now(), r.reason, r.month);
      audit(db, user, 'PERIOD_UNLOCKED', 'period', r.id, `Reopened ${r.month}: ${r.reason}`);
    } else {
      if (!why) throw bad('Say why it is refused');
      audit(db, user, 'PERIOD_REOPEN_REFUSED', 'period', r.id, `Refused to reopen ${r.month}: ${why}`);
    }
    db.prepare('UPDATE period_reopen_requests SET status=?, decided_by=?, decided_at=?, decision_note=? WHERE id=?').run(approve ? 'APPROVED' : 'REFUSED', user.id, now(), why, r.id);
    tellReopen(db, user, [r.asked_by], approve ? 'REQUEST_DONE' : 'REQUEST_UPDATE', approve ? `${user.name} reopened ${r.month}` : `${user.name} refused to reopen ${r.month}`, approve ? 'Close it again when the change is made.' : `Reason: ${why}`);
    return { ok: true };
  });
}
function withdrawReopen(db, user, reqId) {
  accOnly(user);
  return db.tx(() => {
    const r = pendingReopen(db, reqId);
    db.prepare("UPDATE period_reopen_requests SET status='WITHDRAWN', decided_by=?, decided_at=? WHERE id=?").run(user.id, now(), r.id);
    audit(db, user, 'PERIOD_REOPEN_WITHDRAWN', 'period', r.id, `Withdrew the request to reopen ${r.month}`);
    return { ok: true };
  });
}

// ───────────────────────── change log ─────────────────────────
// Not in this list: staff records (administrator only), and performance reviews and written warnings (HR and the direct manager
// only, checked by src/hrreview.js). Their entries stay in the audit table.
const NOT_SHOWN = "entity NOT LIKE 'staff%' AND entity NOT IN ('hr_reviews', 'hr_warnings')";
function listAudit(db, user, { from, to, action, user_id, q } = {}) {
  readOnly(user);
  const f = from ? reqDate(from, 'from') : addDays(today(), -7);
  const t = to ? reqDate(to, 'to') : today();
  const where = ['a.at >= ?', 'a.at < ?', NOT_SHOWN]; const p = [new Date(Date.parse(`${f}T00:00:00+03:00`)).toISOString(), endOfDayUtc(t)];
  if (action) { const acts = String(action).split(','); where.push(`a.action IN (${IN(acts)})`); p.push(...acts); }
  if (user_id) { where.push('a.user_id=?'); p.push(id(user_id, 'user')); }
  if (q) { where.push('a.summary LIKE ?'); p.push(`%${String(q).slice(0, 60)}%`); }
  const rows = db.prepare(`SELECT a.id, a.at, a.action, a.entity, a.entity_id, a.summary, a.details, u.name AS user_name, u.role AS user_role
    FROM audit_log a LEFT JOIN users u ON u.id=a.user_id WHERE ${where.join(' AND ')} ORDER BY a.id DESC LIMIT 1000`).all(...p);
  const actions = db.prepare(`SELECT DISTINCT action FROM audit_log WHERE ${NOT_SHOWN} ORDER BY action`).all().map((r) => r.action);
  const users = db.prepare('SELECT DISTINCT u.id, u.name FROM audit_log a JOIN users u ON u.id=a.user_id ORDER BY u.name').all();
  return { from: f, to: t, entries: rows, actions, users };
}

// ───────────────────────── payment requests (accountant → CFO) ─────────────────────────
function nextRequestNumber(db) {
  const y = today().slice(0, 4);
  const last = db.prepare("SELECT number FROM payment_requests WHERE number LIKE ? ORDER BY id DESC LIMIT 1").get(`PR-${y}-%`);
  const n = last ? Number(last.number.split('-')[2]) + 1 : 1;
  return `PR-${y}-${String(n).padStart(4, '0')}`;
}

const jobDay = (j) => (j.done_at ? new Date(Date.parse(j.done_at) + 3 * 3600e3).toISOString().slice(0, 10) : null); // the day in Riyadh
function payableJobs(db, user, { supplier_id }) {
  readOnly(user);
  const sid = id(supplier_id, 'supplier'), uses = OW.usesOf(db, sid), sup = db.prepare('SELECT payment_terms_days, payment_terms_day FROM suppliers WHERE id=?').get(sid);
  return require('./maintenance').payableJobs(db, sid).map((j) => ({ ...j, due_date: S.dueFrom(jobDay(j), sup), same_number: uses(j.invoice_no, 'MAINTENANCE', j.id) }));
}

function payableReceipts(db, user, { supplier_id }) {
  readOnly(user);
  const sid = id(supplier_id, 'supplier'), uses = OW.usesOf(db, sid);
  return db.prepare(`SELECT r.id, r.received_date, r.invoice_no, r.matched_at, w.name AS source_name, w.code AS source_code, s.payment_terms_days, s.payment_terms_day, ${receiptTotalsSql()}
    FROM supplier_receipts r JOIN warehouses w ON w.id=r.warehouse_id JOIN suppliers s ON s.id=r.supplier_id
    WHERE r.supplier_id=? AND r.cancelled_at IS NULL AND NOT EXISTS (SELECT 1 FROM payment_request_receipts x JOIN payment_requests pr ON pr.id=x.request_id
      WHERE x.receipt_id=r.id AND pr.status IN ${ACTIVE_PR})
    ORDER BY r.received_date, r.id`).all(sid).map((r) => ({ ...r, due_date: S.dueFrom(r.received_date, r), ready: !!(r.matched_at && r.invoice_no && !r.unpriced), same_number: uses(r.invoice_no, 'INVOICE', r.id) }));
}

// invoices still owed from before the books started (amounts with VAT, ready to request)
function payableOpening(db, user, { supplier_id }) {
  readOnly(user);
  return require('./supplierload').payableOpening(db, id(supplier_id, 'supplier'));
}

// opening_ids: old invoices (Supplier Opening Balances) requested in full (what is left of them); opening: [{ id, amount }] to pay part of one.
function createPaymentRequest(db, user, { supplier_id, receipt_ids, job_ids, opening_ids, opening, asset_ids, returns, add_vat = true, due_date, notes }) {
  accOnly(user);
  const M = require('./maintenance');
  const sid = id(supplier_id, 'supplier');
  const ids = [...new Set((Array.isArray(receipt_ids) ? receipt_ids : []).map((x) => id(x, 'receipt')))];
  const jids = [...new Set((Array.isArray(job_ids) ? job_ids : []).map((x) => id(x, 'job')))];
  const oldPart = new Map((Array.isArray(opening) ? opening : []).map((o) => [id(o && o.id, 'invoice'), o.amount]));
  const oids = [...new Set([...(Array.isArray(opening_ids) ? opening_ids : []).map((x) => id(x, 'invoice')), ...oldPart.keys()])];
  const aids = Array.isArray(asset_ids) ? asset_ids : [];
  if (!ids.length && !jids.length && !oids.length && !aids.length) throw bad('Select at least one invoice');
  const dueWanted = due_date ? reqDate(due_date, 'due date') : null;
  return db.tx(() => {
    const sup = db.prepare('SELECT * FROM suppliers WHERE id=?').get(sid);
    if (!sup) throw notFound('Supplier not found');
    if (!sup.active) throw conflict('This supplier is switched off. Switch it on again before requesting a payment.');
    const avail = new Map(payableReceipts(db, user, { supplier_id: sid }).map((r) => [r.id, r]));
    let subtotal = 0;
    for (const rid of ids) {
      const r = avail.get(rid);
      if (!r) throw conflict(`Receipt #${rid} is not available for this supplier (already requested or belongs to another supplier)`);
      if (!r.ready) throw bad(`Receipt #${rid} must have an invoice number, prices on every line, and be checked before it can be requested`);
      subtotal += r.total_h;
    }
    const availJobs = new Map(M.payableJobs(db, sid).map((j) => [j.id, j]));
    for (const jid of jids) {
      const j = availJobs.get(jid);
      if (!j) throw conflict(`Maintenance job #${jid} is not available for this contractor (already requested, not finished, or another contractor)`);
      if (!j.ready) throw bad(`${j.number} must have an invoice number, a cost, and be checked before it can be requested`);
      subtotal += j.cost_h;
    }
    // goods returned come off what the invoices charge, before VAT
    const back = OW.chooseReturns(db, sid, returns, subtotal);
    for (const x of back) subtotal -= x.amount_h;
    const rate = add_vat ? getCompany(db).vat_rate_bp : 0;
    const vat = Math.round((subtotal * rate) / 10000); // before the opening invoices are added: their amounts already include VAT
    const availOpen = new Map(oids.length ? payableOpening(db, user, { supplier_id: sid }).map((o) => [o.id, o]) : []);
    const oldAmount = new Map(); // what this request takes off each old invoice: all that is left, or the part accounts typed
    for (const oid of oids) {
      const o = availOpen.get(oid);
      if (!o) throw conflict('An invoice from Supplier Opening Balances is no longer available for this supplier (already requested or removed)');
      const part = oldPart.get(oid);
      const amount = part === undefined || part === null || part === '' ? o.left_h : money(part, 'amount');
      if (!amount) throw bad(`Enter the amount to pay on invoice ${o.invoice_no}`);
      if (amount > o.left_h) throw bad(`Invoice ${o.invoice_no} has only SAR ${(o.left_h / 100).toFixed(2)} left to pay`);
      oldAmount.set(oid, amount);
      subtotal += amount;
    }
    // equipment comes after the VAT: its amounts already include it
    const assets = OW.chooseAssets(db, sid, aids);
    for (const a of assets) subtotal += a.amount_h;
    if (subtotal + vat <= 0) throw bad('The goods returned cover these invoices in full, so there is nothing to pay. Add another invoice.');
    const number = nextRequestNumber(db);
    // paid on a day of the next month: the first of these invoices to fall due says when (counted from today it could be a month late)
    const dates = sup.payment_terms_day ? [...ids.map((x) => avail.get(x).due_date), ...jids.map((x) => S.dueFrom(jobDay(availJobs.get(x)), sup)), ...oids.map((x) => availOpen.get(x).due_date), ...assets.map((a) => S.dueFrom(a.acquired_date, sup))].filter(Boolean).sort() : [];
    const due = dueWanted || dates[0] || S.dueFrom(today(), sup);
    // The name and bank details are copied onto the request: the CFO approves and pays exactly these.
    const prId = Number(db.prepare(`INSERT INTO payment_requests (number, supplier_id, status, add_vat, vat_rate_bp, subtotal_h, vat_h, total_h, due_date, notes, created_by, created_at, pay_supplier_name, pay_bank_name, pay_iban)
      VALUES (?,?,'SUBMITTED',?,?,?,?,?,?,?,?,?,?,?,?)`).run(number, sid, add_vat ? 1 : 0, rate, subtotal, vat, subtotal + vat, due, str(notes, 500), user.id, now(), sup.supplier_name, sup.bank_name ?? null, sup.iban ?? null).lastInsertRowid);
    const ins = db.prepare('INSERT INTO payment_request_receipts (request_id, receipt_id, amount_h) VALUES (?,?,?)');
    for (const rid of ids) ins.run(prId, rid, avail.get(rid).total_h);
    const insJ = db.prepare('INSERT INTO payment_request_jobs (request_id, job_id, amount_h) VALUES (?,?,?)');
    for (const jid of jids) insJ.run(prId, jid, availJobs.get(jid).cost_h);
    const insO = db.prepare('INSERT INTO payment_request_opening (request_id, opening_id, amount_h) VALUES (?,?,?)');
    for (const oid of oids) insO.run(prId, oid, oldAmount.get(oid));
    const insR = db.prepare('INSERT INTO payment_request_returns (request_id, adjustment_id, amount_h) VALUES (?,?,?)');
    for (const x of back) insR.run(prId, x.id, x.amount_h);
    const insA = db.prepare('INSERT INTO payment_request_assets (request_id, asset_id, amount_h) VALUES (?,?,?)');
    for (const a of assets) insA.run(prId, a.id, a.amount_h);
    audit(db, user, 'PAYMENT_REQUESTED', 'payment_request', prId, `${number} sent to CFO: ${sup.supplier_name}, ${ids.length + jids.length + oids.length + assets.length} invoice(s)${back.length ? `, less goods returned SAR ${(back.reduce((s, x) => s + x.amount_h, 0) / 100).toFixed(2)}` : ''}, SAR ${((subtotal + vat) / 100).toFixed(2)}`);
    tellPr(db, user, roleUsers(db, CFO), 'REQUEST', `${user.name} asks for your approval: payment request ${number}`, 'Open it to approve or return it.', prId);
    return getPaymentRequest(db, user, prId);
  });
}

function listPaymentRequests(db, user, { status } = {}) {
  seeRequests(user);
  const st = status ? String(status).split(',') : null;
  return db.prepare(`SELECT pr.id, pr.number, pr.status, pr.subtotal_h, pr.vat_h, pr.total_h, pr.due_date, pr.created_at, pr.approved_at, pr.paid_date, pr.payment_ref, pr.paid_from, pr.needs_owner, pr.owner_approved_at,
      s.supplier_name, u.name AS created_by_name, (SELECT COUNT(*) FROM payment_request_receipts x WHERE x.request_id=pr.id) + (SELECT COUNT(*) FROM payment_request_jobs x WHERE x.request_id=pr.id)
        + (SELECT COUNT(*) FROM payment_request_opening x WHERE x.request_id=pr.id)
        + (SELECT COUNT(*) FROM payment_request_assets x WHERE x.request_id=pr.id) AS invoices
    FROM payment_requests pr JOIN suppliers s ON s.id=pr.supplier_id JOIN users u ON u.id=pr.created_by
    ${st ? `WHERE pr.status IN (${IN(st)})` : ''} ORDER BY pr.id DESC LIMIT 300`).all(...(st || []));
}

function getPaymentRequest(db, user, prId) {
  seeRequests(user);
  const pr = db.prepare(`SELECT pr.*, uc.name AS created_by_name, ua.name AS approved_by_name, ur.name AS rejected_by_name, up.name AS paid_by_name, uo.name AS owner_approved_by_name
    FROM payment_requests pr JOIN users uc ON uc.id=pr.created_by LEFT JOIN users ua ON ua.id=pr.approved_by LEFT JOIN users uo ON uo.id=pr.owner_approved_by
    LEFT JOIN users ur ON ur.id=pr.rejected_by LEFT JOIN users up ON up.id=pr.paid_by WHERE pr.id=?`).get(id(prId));
  if (!pr) throw notFound('Payment request not found');
  pr.supplier = db.prepare('SELECT * FROM suppliers WHERE id=?').get(pr.supplier_id);
  // Show (and pay to) the name and bank details saved on the request, not what the supplier card says today.
  // Requests made before copies were kept have none: they show the supplier card as before.
  if (pr.pay_supplier_name !== null) pr.supplier = { ...pr.supplier, supplier_name: pr.pay_supplier_name, bank_name: pr.pay_bank_name, iban: pr.pay_iban };
  pr.company = getCompany(db);
  pr.bank_changed = bankChangeBefore(db, pr.supplier_id, pr.created_at);
  pr.receipts = db.prepare(`SELECT r.id, r.received_date, r.invoice_no, x.amount_h, w.name AS source_name, w.code AS source_code, u.name AS received_by_name
    FROM payment_request_receipts x JOIN supplier_receipts r ON r.id=x.receipt_id JOIN warehouses w ON w.id=r.warehouse_id JOIN users u ON u.id=r.received_by
    WHERE x.request_id=? ORDER BY r.received_date, r.id`).all(pr.id);
  const lines = db.prepare(`SELECT i.item_code, i.item_name, i.item_name_ar, i.unit, ri.quantity, ri.unit_cost_h, ri.quantity * ri.unit_cost_h AS amount_h
    FROM supplier_receipt_items ri JOIN items i ON i.id=ri.item_id WHERE ri.receipt_id=? ORDER BY i.sort_order`);
  for (const r of pr.receipts) r.lines = lines.all(r.id);
  pr.jobs = db.prepare(`SELECT j.id, j.number, j.title, j.category, j.invoice_no, j.done_at, j.work_note, x.amount_h,
      CASE j.location_type WHEN 'BRANCH' THEN b.branch_name WHEN 'WAREHOUSE' THEN 'Warehouse' WHEN 'FACTORY' THEN 'Factory' ELSE 'Company' END AS location_name,
      a.name AS asset_name, a.tag AS asset_tag
    FROM payment_request_jobs x JOIN maint_jobs j ON j.id=x.job_id LEFT JOIN branches b ON b.id=j.branch_id LEFT JOIN maint_assets a ON a.id=j.asset_id
    WHERE x.request_id=? ORDER BY j.done_at, j.id`).all(pr.id);
  const cats = new Map(require('./maintenance').CATEGORIES);
  for (const j of pr.jobs) j.category_label = cats.get(j.category) || j.category;
  pr.opening = db.prepare(`SELECT o.id, o.invoice_no, o.invoice_date, x.amount_h, o.amount_h AS invoice_h FROM payment_request_opening x JOIN supplier_opening_invoices o ON o.id=x.opening_id
    WHERE x.request_id=? ORDER BY o.invoice_date, o.id`).all(pr.id);
  pr.returns = OW.requestReturns(db, pr.id);
  pr.assets = OW.requestAssets(db, pr.id);
  // an invoice number that is also recorded somewhere else for this supplier, so it is not paid twice
  const uses = OW.usesOf(db, pr.supplier_id);
  for (const r of pr.receipts) r.same_number = uses(r.invoice_no, 'INVOICE', r.id);
  for (const j of pr.jobs) j.same_number = uses(j.invoice_no, 'MAINTENANCE', j.id);
  for (const a of pr.assets) a.same_number = uses(a.invoice_no, 'ASSET', a.id);
  pr.history = db.prepare(`SELECT a.at, a.action, a.summary, u.name AS user_name FROM audit_log a LEFT JOIN users u ON u.id=a.user_id
    WHERE a.entity='payment_request' AND a.entity_id=? ORDER BY a.id`).all(pr.id);
  return pr;
}

// Notifications about a payment request name only its number — never the supplier, an amount or a reason.
function tellPr(db, user, to, kind, title, body, prId) {
  require('./notify').notify(db, to, { kind, title, body, link: `#/requests/${prId}` }, user);
}
const roleUsers = (db, role) => require('./notify').roleUsers(db, role);

// tell(pr): who to notify, given the request as it was before the change (inside the same transaction).
function transition(db, user, prId, from, to, fields, action, summary, tell) {
  return db.tx(() => {
    const pr = db.prepare('SELECT * FROM payment_requests WHERE id=?').get(id(prId));
    if (!pr) throw notFound('Payment request not found');
    if (!from.includes(pr.status)) throw conflict(`This request is ${pr.status.toLowerCase()}`);
    const keys = Object.keys(fields);
    db.prepare(`UPDATE payment_requests SET status=?${keys.map((k) => `, ${k}=?`).join('')} WHERE id=?`).run(to, ...keys.map((k) => fields[k]), pr.id);
    audit(db, user, action, 'payment_request', pr.id, `${pr.number} ${summary}`);
    if (tell) tell(pr);
    return getPaymentRequest(db, user, pr.id);
  });
}

// Large payments need a second approval from the administrator (owner) before they can be paid.
// The limit is a setting; empty = no second approval. Decided when the CFO approves.
const ownerLimit = (db) => { const v = db.prepare("SELECT value FROM app_meta WHERE key='pay.owner_approval_above_h'").get()?.value; return v === undefined || v === null || v === '' ? null : Number(v); };
const waitingOwner = (pr) => pr.status === 'APPROVED' && !!pr.needs_owner && !pr.owner_approved_at;

function approveRequest(db, user, prId) {
  cfoOnly(user);
  const pr = db.prepare('SELECT id, supplier_id, total_h, created_by FROM payment_requests WHERE id=?').get(id(prId));
  if (pr) S.notOwn(user, pr.created_by);
  const limit = ownerLimit(db);
  let needs = 0, why = 'above the limit';
  if (pr && limit !== null) {
    // Splitting a payment into smaller requests does not avoid the second approval: the limit is checked against
    // everything requested for this supplier in the last 7 days (waiting, approved or paid), this request included.
    // Suppliers that share one VAT number are one supplier for this check too (audit 28 Dec 2026, MO-20).
    const sids = [pr.supplier_id, ...OW.siblings(db, pr.supplier_id).map((x) => x.id)];
    const others = db.prepare(`SELECT number, total_h FROM payment_requests WHERE supplier_id IN (${sids.map(() => '?').join(',')}) AND id<>? AND status IN ('SUBMITTED','APPROVED','PAID') AND created_at >= ? ORDER BY id`)
      .all(...sids, pr.id, new Date(Date.now() - 7 * 864e5).toISOString());
    const total = others.reduce((a, o) => a + o.total_h, pr.total_h);
    needs = total > limit ? 1 : 0;
    if (needs && pr.total_h <= limit) why = `together with ${others.map((o) => o.number).join(', ')} this week the supplier gets SAR ${(total / 100).toFixed(2)}, above the limit of SAR ${(limit / 100).toFixed(2)}`;
  }
  return transition(db, user, prId, ['SUBMITTED'], 'APPROVED', { approved_by: user.id, approved_at: now(), needs_owner: needs, owner_approved_by: null, owner_approved_at: null },
    'PAYMENT_APPROVED', needs ? `approved by the CFO — ${why}, waiting for the administrator` : 'approved', (p) => {
      tellPr(db, user, [p.created_by], 'REQUEST_UPDATE', `${user.name} approved your payment request: ${p.number}`,
        needs ? 'It now waits for the administrator\'s approval because it is above the limit.' : null, p.id);
      if (needs) tellPr(db, user, roleUsers(db, 'ADMIN'), 'REQUEST', `${user.name} asks for your second approval: payment request ${p.number}`, 'Open it to approve or return it.', p.id);
    });
}

function ownerApprove(db, user, prId) {
  if (user.role !== 'ADMIN') throw new AppError(403, 'Only the administrator can do this');
  const pr = db.prepare('SELECT * FROM payment_requests WHERE id=?').get(id(prId));
  if (pr && !waitingOwner(pr)) throw conflict('This request is not waiting for your approval');
  if (pr) S.notOwn(user, pr.created_by, pr.approved_by); // the second approval comes from a second person
  return transition(db, user, prId, ['APPROVED'], 'APPROVED', { owner_approved_by: user.id, owner_approved_at: now() }, 'PAYMENT_OWNER_APPROVED', 'approved by the administrator',
    (p) => tellPr(db, user, [p.created_by, p.approved_by, ...roleUsers(db, CFO)], 'REQUEST_UPDATE', `${user.name} gave the second approval: payment request ${p.number}`, 'It can be paid now.', p.id));
}

function rejectRequest(db, user, prId, { reason }) {
  if (user.role === 'ADMIN') {
    const pr = db.prepare('SELECT * FROM payment_requests WHERE id=?').get(id(prId));
    if (pr && !waitingOwner(pr)) throw conflict('This request is not waiting for your approval');
  } else cfoOnly(user);
  const why = str(reason, 300);
  if (!why) throw bad('A reason is required');
  return transition(db, user, prId, ['SUBMITTED', 'APPROVED'], 'REJECTED', { rejected_by: user.id, rejected_at: now(), reject_reason: why }, 'PAYMENT_REJECTED', `returned to accounts: ${why}`,
    (p) => tellPr(db, user, [p.created_by, p.approved_by], 'REQUEST_UPDATE', `${user.name} returned payment request ${p.number}`, 'Open it to see why.', p.id));
}

function markPaid(db, user, prId, { paid_date, payment_ref, paid_from }) {
  cfoOnly(user);
  const d = paid_date ? reqDate(paid_date, 'payment date') : today();
  if (d > today()) throw bad('The payment date cannot be in the future');
  const ref = str(payment_ref, 80);
  if (!ref) throw bad('Enter the payment / transfer reference');
  const from = str(paid_from, 120);
  if (!from) throw bad('Choose the bank account the payment was made from');
  const cur = db.prepare('SELECT * FROM payment_requests WHERE id=?').get(id(prId));
  if (cur && waitingOwner(cur)) throw conflict('This payment is above the limit and is waiting for the administrator to approve it');
  if (cur) S.notOwn(user, cur.created_by);
  if (cur) require('./supplierload').checkPaidDate(db, cur.id, d);
  // Paid to the bank details saved on the request (see createPaymentRequest), named in the history.
  const to = cur && cur.pay_supplier_name !== null ? ` to ${[cur.pay_bank_name, cur.pay_iban && `IBAN ${ibanEnd(cur.pay_iban)}`].filter(Boolean).join(' ') || 'no bank details on the request'}` : '';
  return transition(db, user, prId, ['APPROVED'], 'PAID', { paid_by: user.id, paid_at: now(), paid_date: d, payment_ref: ref, paid_from: from }, 'PAYMENT_PAID', `paid on ${d} from ${from}${to} (ref ${ref})`,
    (p) => tellPr(db, user, [p.created_by], 'REQUEST_DONE', `Payment request ${p.number} was paid`, null, p.id));
}

// Paid as the bank statement shows it: the CFO matches a bank line to an approved request. The CFO's approval —
// and the administrator's, when the request needs it — must already be there; the bank line is the proof of payment.
function markPaidFromBank(db, user, prId, { paid_date, payment_ref, paid_from, line_code }) {
  cfoOnly(user); // paying is the CFO's step, from the bank statement too
  const cur = db.prepare('SELECT * FROM payment_requests WHERE id=?').get(id(prId));
  if (cur && waitingOwner(cur)) throw conflict('This payment is above the limit and is waiting for the administrator to approve it');
  if (cur) require('./supplierload').checkPaidDate(db, cur.id, paid_date);
  return transition(db, user, prId, ['APPROVED'], 'PAID', { paid_by: user.id, paid_at: now(), paid_date, payment_ref, paid_from }, 'PAYMENT_PAID',
    `paid on ${paid_date} from ${paid_from} (ref ${payment_ref}) — matched to bank line ${line_code}`,
    (p) => tellPr(db, user, [p.created_by, p.approved_by].filter((u) => u && u !== user.id), 'REQUEST_DONE', `Payment request ${p.number} was paid`, 'Matched to the bank statement.', p.id));
}

const cancelRequest = (db, user, prId) => { accOnly(user); return transition(db, user, prId, ['SUBMITTED'], 'CANCELLED', { cancelled_at: now() }, 'PAYMENT_CANCELLED', 'cancelled by accounts',
  (p) => tellPr(db, user, roleUsers(db, CFO), 'REQUEST_UPDATE', `${user.name} withdrew payment request ${p.number}`, null, p.id)); };

// ───────────────────────── accounts home ─────────────────────────
function financeHome(db, user) {
  readOnly(user);
  const t = today();
  const m = t.slice(0, 7);
  const c = (sql, ...p) => db.prepare(sql).get(...p).n;
  const monthSummary = branchesSummary(db, user, { from: `${m}-01`, to: t });
  const inv = listSupplierInvoices(db, user, { from: addDays(t, -90), to: t });
  return {
    today: t, month: m, role: user.role,
    month_value_h: monthSummary.totals.total_value_h,
    month_wh_h: monthSummary.totals.wh_value_h,
    month_fac_h: monthSummary.totals.fac_value_h,
    items_without_cost: c(`SELECT COUNT(*) n FROM items i WHERE i.active=1 AND NOT EXISTS (SELECT 1 FROM item_costs c WHERE c.item_id=i.id AND c.effective_from<=?)`, t),
    invoices_to_check: inv.receipts.filter((r) => r.state === 'TO_CHECK' || r.state === 'INCOMPLETE').length,
    invoices_ready: inv.receipts.filter((r) => r.state === 'MATCHED').length,
    maint_bills_to_check: require('./maintenance').contractorBills(db, user, { status: 'TO_CHECK,INCOMPLETE' }).length,
    maint_bills_ready: require('./maintenance').contractorBills(db, user, { status: 'MATCHED' }).length,
    requests_waiting: c("SELECT COUNT(*) n FROM payment_requests WHERE status='SUBMITTED'"),
    requests_to_pay: c("SELECT COUNT(*) n FROM payment_requests WHERE status='APPROVED'"),
    sales_price_waiting: require('./directsales').waitingCount(db, 'PRICE_APPROVAL'),
    sales_to_invoice: require('./directsales').waitingCount(db, 'READY'),
    transfers_waiting: c("SELECT COUNT(*) n FROM stock_requests WHERE status='WAITING'"),
    reopen_waiting: c("SELECT COUNT(*) n FROM period_reopen_requests WHERE status='PENDING'"),
    ...(({ price, accounts }) => ({ quotes_price_waiting: price, quotes_accepted: accounts }))(require('./companysales').waiting(db)),
    to_pay_h: db.prepare("SELECT COALESCE(SUM(total_h),0) n FROM payment_requests WHERE status IN ('SUBMITTED','APPROVED')").get().n,
    paid_this_month_h: db.prepare("SELECT COALESCE(SUM(total_h),0) n FROM payment_requests WHERE status='PAID' AND substr(paid_date,1,7)=?").get(m).n,
    ...(() => { const PY = require('./payables'); const pb = PY.payables(db, user).buckets;
      return { overdue_h: pb.OVERDUE.amount_h, overdue_count: pb.OVERDUE.count, due_week_h: pb.THIS_WEEK.amount_h, over_budget: PY.overBudget(db, user), waiting_owner: PY.waitingOwnerCount(db), change_requests: require('./recurring').pendingChanges(db), bank_to_match: require('./bank').toMatchCount(db), reminders: require('./payreports').unreadReminders(db, user) }; })(),
    last_closed: db.prepare('SELECT month FROM periods WHERE locked=1 ORDER BY month DESC LIMIT 1').get()?.month || null,
    top_branches: monthSummary.branches.filter((b) => b.total_value_h).sort((a, b) => b.total_value_h - a.total_value_h).slice(0, 5),
  };
}

module.exports = {
  getCompany, setCompany, listSuppliersFull, saveSupplier,
  listItemCosts, setItemCosts, costHistory,
  valueAcceptedReport, branchesSummary, branchStatement, stockValue,
  listSupplierInvoices, getSupplierInvoice, updateSupplierInvoice, setInvoiceMatched,
  factoryYield, listPeriods, lockPeriod, askReopen, decideReopen, withdrawReopen, listAudit,
  payableReceipts, payableJobs, payableOpening, createPaymentRequest, listPaymentRequests, getPaymentRequest,
  approveRequest, ownerApprove, ownerLimit, rejectRequest, markPaid, markPaidFromBank, waitingOwner, cancelRequest, financeHome, receiptTotalsSql, ACTIVE_PR, canRead,
};
