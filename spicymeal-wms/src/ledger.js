'use strict';
// General ledger. Every figure on the balance sheet, profit and loss and the other statements comes from here.
//
//   • Automatic entries are built from the records the system already keeps (deliveries and the VAT on their invoices, payment requests, maintenance
//     bills, recurring bills and their payments, stock sent to branches, counts, waste, production, cost price changes,
//     petty cash, customer invoices, equipment and depreciation, VAT returns, bank lines given an account). Nobody types them.
//     They are rebuilt from those records whenever something changes, so the books always agree with the screens.
//   • A month closed by accounts (month-end lock) is frozen: its entries are never rewritten. When a record dated in a
//     closed month changes later, the difference is booked automatically on the next open day, as a correction.
//   • Manual journals are written by accounts and posted by the CFO (the CFO's own are posted at once). Posted journals are
//     never deleted; a mistake is reversed by a new journal.
// Money is whole halalas. On a line, a debit is positive and a credit negative; every entry adds up to zero.
const crypto = require('node:crypto');
const S = require('./services');
const { DEPT_REASONS } = require('./shortreasons');

const { AppError, bad, notFound, conflict, id, reqDate, audit, now, today, addDays } = S;
const ACC = 'ACCOUNTANT', CFO = 'CFO', ADM = 'ADMIN';
const READERS = [ACC, CFO, ADM];
const canRead = (u) => READERS.includes(u.role);
const readOnly = (u) => { if (!canRead(u)) throw new AppError(403, 'Accounts access only'); };
const finOnly = (u) => { if (![ACC, CFO].includes(u.role)) throw new AppError(403, 'Only accounts or the CFO can do this'); };
const str = (v, max) => (v === undefined || v === null ? null : String(v).trim().slice(0, max) || null);
const isMonth = (m) => typeof m === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(m);
const monthEnd = (m) => { const [y, mo] = m.split('-').map(Number); return new Date(Date.UTC(y, mo, 0)).toISOString().slice(0, 10); };
const nextMonth = (m) => { const [y, mo] = m.split('-').map(Number); return new Date(Date.UTC(y, mo, 1)).toISOString().slice(0, 7); };
const prevMonth = (m) => { const [y, mo] = m.split('-').map(Number); return new Date(Date.UTC(y, mo - 2, 1)).toISOString().slice(0, 7); };
const riyadhDay = (iso) => (iso ? new Date(Date.parse(iso) + 3 * 3600e3).toISOString().slice(0, 10) : null);
const sar = (h) => (h / 100).toFixed(2);

// ───────────────────────── chart of accounts ─────────────────────────
// type: ASSET LIABILITY EQUITY INCOME COST EXPENSE.  grp: the line of a statement the account adds up into.
// sys: the key automatic entries use. Such accounts can be renamed (and given other codes) but never switched off.
const TYPES = ['ASSET', 'LIABILITY', 'EQUITY', 'INCOME', 'COST', 'EXPENSE'];
const GROUPS = {
  ASSET: ['CASH', 'RECEIVABLE', 'INVENTORY', 'OTHER_CURRENT_ASSET', 'FIXED_ASSET', 'ACC_DEPR', 'OTHER_ASSET'],
  LIABILITY: ['PAYABLE', 'TAX', 'OTHER_CURRENT_LIABILITY', 'LONG_TERM_LIABILITY'],
  EQUITY: ['CAPITAL', 'RESERVES', 'RETAINED', 'OWNER', 'OPENING'],
  INCOME: ['SALES', 'OTHER_INCOME'],
  COST: ['COGS'],
  EXPENSE: ['OPEX', 'DEPRECIATION', 'FINANCE', 'ZAKAT'],
};
const DEBIT_NORMAL = new Set(['ASSET', 'COST', 'EXPENSE']);
const TEMPLATE = [
  // code, sys key, type, group, English, Arabic
  ['1110', 'CASH_HQ', 'ASSET', 'CASH', 'Cash on hand — head office', 'النقدية بالصندوق — المركز الرئيسي'],
  ['1115', 'CLEARING', 'ASSET', 'CASH', 'Payments not yet tied to a bank account', 'مدفوعات لم تُربط بحساب بنكي بعد'],
  ['1116', 'LW_CARDS', 'ASSET', 'RECEIVABLE', 'Card payments at the tills, awaiting the bank', 'مدفوعات الشبكة في نقاط البيع بانتظار البنك'],
  ['1118', 'CASH_COLLECTOR', 'ASSET', 'CASH', 'Branch cash with the cash collector', 'نقدية الفروع لدى محصّل النقدية'],
  ['1112', 'CASH_STAFF', 'ASSET', 'CASH', 'Change money held by cashiers (custody)', 'نقدية الفكّة لدى الكاشيرين (عهدة)'],
  ['1119', 'CASH_TRANSIT', 'ASSET', 'CASH', 'Cash deposited, not yet on the bank statement', 'نقدية مودعة لم تظهر في كشف البنك بعد'],
  ['1117', 'LW_OTHER', 'ASSET', 'RECEIVABLE', 'Other till payments awaiting settlement (apps, devices)', 'مدفوعات أخرى في نقاط البيع بانتظار التسوية (تطبيقات، أجهزة)'],
  ['1210', 'AR', 'ASSET', 'RECEIVABLE', 'Customers (money owed to us)', 'العملاء (الذمم المدينة)'],
  ['1220', 'SUPPLIER_ADVANCES', 'ASSET', 'OTHER_CURRENT_ASSET', 'Advances paid to suppliers', 'دفعات مقدمة للموردين'],
  ['1225', 'SUPPLIER_CLAIMS', 'ASSET', 'RECEIVABLE', 'Goods returned to suppliers, credit awaited', 'مرتجعات للموردين بانتظار إشعار دائن'],
  ['1230', 'VAT_INPUT', 'ASSET', 'OTHER_CURRENT_ASSET', 'VAT paid on purchases (input VAT)', 'ضريبة القيمة المضافة على المشتريات (مدخلات)'],
  ['1260', 'LW_UNCLOSED', 'ASSET', 'OTHER_CURRENT_ASSET', 'Till sales not yet closed by a cashier', 'مبيعات نقاط البيع لم يُغلق صندوقها بعد'],
  ['1240', 'PREPAID', 'ASSET', 'OTHER_CURRENT_ASSET', 'Prepaid expenses', 'مصروفات مدفوعة مقدماً'],
  ['1250', 'EMP_ADVANCES', 'ASSET', 'OTHER_CURRENT_ASSET', 'Salary advances to employees', 'سلف الموظفين'],
  ['1350', 'INV_BRANCHES', 'ASSET', 'INVENTORY', 'Stock at branches (from month-end counts)', 'مخزون الفروع (من جرد نهاية الشهر)'],
  ['1510', 'FA:VEHICLES', 'ASSET', 'FIXED_ASSET', 'Vehicles', 'السيارات'],
  ['1520', 'FA:KITCHEN', 'ASSET', 'FIXED_ASSET', 'Kitchen equipment', 'معدات المطبخ'],
  ['1530', 'FA:FURNITURE', 'ASSET', 'FIXED_ASSET', 'Furniture and fittings', 'الأثاث والتجهيزات'],
  ['1540', 'FA:IT', 'ASSET', 'FIXED_ASSET', 'Computers and IT equipment', 'أجهزة الحاسب وتقنية المعلومات'],
  ['1550', 'FA:LEASEHOLD', 'ASSET', 'FIXED_ASSET', 'Improvements to rented premises', 'تحسينات على المباني المستأجرة'],
  ['1560', 'FA:OTHER', 'ASSET', 'FIXED_ASSET', 'Other equipment', 'معدات أخرى'],
  ['1591', 'FAD:VEHICLES', 'ASSET', 'ACC_DEPR', 'Accumulated depreciation — vehicles', 'مجمع الإهلاك — السيارات'],
  ['1592', 'FAD:KITCHEN', 'ASSET', 'ACC_DEPR', 'Accumulated depreciation — kitchen equipment', 'مجمع الإهلاك — معدات المطبخ'],
  ['1593', 'FAD:FURNITURE', 'ASSET', 'ACC_DEPR', 'Accumulated depreciation — furniture and fittings', 'مجمع الإهلاك — الأثاث والتجهيزات'],
  ['1594', 'FAD:IT', 'ASSET', 'ACC_DEPR', 'Accumulated depreciation — computers and IT', 'مجمع الإهلاك — أجهزة الحاسب وتقنية المعلومات'],
  ['1595', 'FAD:LEASEHOLD', 'ASSET', 'ACC_DEPR', 'Accumulated depreciation — improvements to rented premises', 'مجمع الإهلاك — تحسينات المباني المستأجرة'],
  ['1596', 'FAD:OTHER', 'ASSET', 'ACC_DEPR', 'Accumulated depreciation — other equipment', 'مجمع الإهلاك — معدات أخرى'],
  ['2110', 'AP', 'LIABILITY', 'PAYABLE', 'Suppliers (money we owe)', 'الموردون (الذمم الدائنة)'],
  ['2120', 'AP_BILLS', 'LIABILITY', 'PAYABLE', 'Recurring bills to pay (rent, utilities…)', 'فواتير دورية مستحقة (إيجار، مرافق…)'],
  ['2130', 'ACCRUED', 'LIABILITY', 'OTHER_CURRENT_LIABILITY', 'Accrued expenses', 'مصروفات مستحقة'],
  ['2140', 'CUSTOMER_ADVANCES', 'LIABILITY', 'OTHER_CURRENT_LIABILITY', 'Advances received from customers', 'دفعات مقدمة من العملاء'],
  ['2150', 'SALARIES_PAYABLE', 'LIABILITY', 'OTHER_CURRENT_LIABILITY', 'Salaries to pay', 'رواتب مستحقة الدفع'],
  ['2160', 'GOSI_PAYABLE', 'LIABILITY', 'OTHER_CURRENT_LIABILITY', 'GOSI to pay', 'التأمينات الاجتماعية المستحقة'],
  ['2170', 'STAFF_OWED', 'LIABILITY', 'OTHER_CURRENT_LIABILITY', 'Owed to staff for purchases they paid', 'مستحق للموظفين عن مشتريات دفعوها'],
  ['2210', 'VAT_OUTPUT', 'LIABILITY', 'TAX', 'VAT charged on sales (output VAT)', 'ضريبة القيمة المضافة على المبيعات (مخرجات)'],
  ['2220', 'VAT_DUE', 'LIABILITY', 'TAX', 'VAT due to ZATCA (filed returns)', 'ضريبة القيمة المضافة المستحقة للهيئة (إقرارات مقدمة)'],
  ['2230', 'ZAKAT_DUE', 'LIABILITY', 'TAX', 'Zakat payable', 'الزكاة المستحقة'],
  ['2510', 'LOANS', 'LIABILITY', 'LONG_TERM_LIABILITY', 'Loans', 'القروض'],
  ['2520', 'EOSB_PROVISION', 'LIABILITY', 'LONG_TERM_LIABILITY', 'End-of-service benefits owed', 'مخصص مكافأة نهاية الخدمة'],
  ['3110', 'CAPITAL', 'EQUITY', 'CAPITAL', 'Capital', 'رأس المال'],
  ['3120', 'RESERVES', 'EQUITY', 'RESERVES', 'Reserves', 'الاحتياطيات'],
  ['3130', 'RETAINED', 'EQUITY', 'RETAINED', 'Retained earnings', 'الأرباح المبقاة'],
  ['3140', 'OWNER', 'EQUITY', 'OWNER', 'Owners’ current account', 'جاري الشركاء'],
  ['3190', 'OPENING', 'EQUITY', 'OPENING', 'Opening balances (to be cleared)', 'أرصدة افتتاحية (للتسوية)'],
  ['4110', 'SALES_FOOD', 'INCOME', 'SALES', 'Restaurant sales', 'مبيعات المطاعم'],
  ['4120', 'SALES_CATERING', 'INCOME', 'SALES', 'Catering and company sales', 'مبيعات التموين والشركات'],
  ['4130', 'LW_SALES_GAP', 'INCOME', 'SALES', 'Till sales not split into price and VAT (to check)', 'مبيعات نقاط البيع غير مفصولة عن الضريبة (للمراجعة)'],
  ['4140', 'SALES_DIRECT', 'INCOME', 'SALES', 'Sales from the warehouse and factory', 'مبيعات المستودع والمصنع'],
  ['4910', 'OTHER_INCOME', 'INCOME', 'OTHER_INCOME', 'Other income', 'إيرادات أخرى'],
  ['4920', 'ASSET_GAIN', 'INCOME', 'OTHER_INCOME', 'Gain on equipment sold', 'أرباح بيع أصول'],
  ['5110', 'COGS_FOOD', 'COST', 'COGS', 'Food and supplies sent to branches', 'المواد المرسلة للفروع'],
  ['5120', 'BRANCH_STOCK_CHANGE', 'COST', 'COGS', 'Change in stock at branches', 'التغير في مخزون الفروع'],
  ['5130', 'COGS_DIRECT', 'COST', 'COGS', 'Cost of goods sold to customers', 'تكلفة البضاعة المباعة للعملاء'],
  ['5210', 'WASTE', 'COST', 'COGS', 'Waste and spoilage', 'الهدر والتالف'],
  ['5220', 'COUNT_DIFF', 'COST', 'COGS', 'Stock count differences', 'فروقات الجرد'],
  ['5230', 'TRANSIT_LOSS', 'COST', 'COGS', 'Short deliveries (sent but not received)', 'عجز التوصيل (أُرسل ولم يُستلم)'],
  ['5310', 'PPV', 'COST', 'COGS', 'Purchase price differences', 'فروقات أسعار الشراء'],
  ['5320', 'PROD_VAR', 'COST', 'COGS', 'Factory production differences', 'فروقات الإنتاج في المصنع'],
  ['5330', 'REVAL', 'COST', 'COGS', 'Stock revalued (cost price changes)', 'إعادة تقييم المخزون (تغير سعر التكلفة)'],
  ['6010', 'SALARIES', 'EXPENSE', 'OPEX', 'Salaries and allowances', 'الرواتب والبدلات'],
  ['6020', 'GOSI_EXP', 'EXPENSE', 'OPEX', 'GOSI (company share)', 'التأمينات الاجتماعية (حصة الشركة)'],
  ['6030', 'EOSB_EXP', 'EXPENSE', 'OPEX', 'End-of-service benefits', 'مكافأة نهاية الخدمة'],
  ['6810', 'MAINTENANCE', 'EXPENSE', 'OPEX', 'Repairs and maintenance', 'الصيانة والإصلاحات'],
  ['6820', 'DEPRECIATION', 'EXPENSE', 'DEPRECIATION', 'Depreciation', 'الإهلاك'],
  ['6830', 'BANK_CHARGES', 'EXPENSE', 'FINANCE', 'Bank charges', 'رسوم بنكية'],
  ['6840', 'CASH_DIFF', 'EXPENSE', 'OPEX', 'Cash shortages and overs', 'عجز وزيادة النقدية'],
  ['6850', 'ASSET_LOSS', 'EXPENSE', 'OPEX', 'Loss on equipment sold or written off', 'خسائر بيع أو شطب أصول'],
  ['6990', 'OTHER_EXPENSE', 'EXPENSE', 'OPEX', 'Other expenses', 'مصروفات أخرى'],
  ['7110', 'ZAKAT', 'EXPENSE', 'ZAKAT', 'Zakat', 'الزكاة'],
];
// accounts made when first needed, numbered inside a range
const DYNAMIC = {
  INV: { lo: 1311, hi: 1349, type: 'ASSET', grp: 'INVENTORY' },
  BANK: { lo: 1131, hi: 1199, type: 'ASSET', grp: 'CASH' },
  PETTY: { lo: 1121, hi: 1129, type: 'ASSET', grp: 'CASH', spill: { lo: 1600, hi: 1699 } },
  EXPCAT: { lo: 6110, hi: 6799, type: 'EXPENSE', grp: 'OPEX', step: 10 },
  TILL: { lo: 1701, hi: 1799, type: 'ASSET', grp: 'CASH' },   // cash taken at a branch's tills (from LazyWait closings)
};
const FA_CATS = ['VEHICLES', 'KITCHEN', 'FURNITURE', 'IT', 'LEASEHOLD', 'OTHER'];

function ensureChart(db) {
  if (db.prepare('SELECT COUNT(*) n FROM gl_accounts').get().n) return false;
  const ins = db.prepare('INSERT INTO gl_accounts (code, sys_key, type, grp, name_en, name_ar, created_at) VALUES (?,?,?,?,?,?,?)');
  db.tx(() => { for (const [c, k, t, g, en, ar] of TEMPLATE) ins.run(c, k, t, g, en, ar, now()); });
  return true;
}

// The account automatic entries use for a key, made when first needed (inside the sync transaction).
function accountFor(db, key, cache) {
  if (cache && cache.has(key)) return cache.get(key);
  let a = db.prepare('SELECT id FROM gl_accounts WHERE sys_key=?').get(key);
  if (!a) {
    const [kind, ref] = key.split(':');
    const d = DYNAMIC[kind];
    if (!d) {
      const t = TEMPLATE.find((x) => x[1] === key);
      if (!t) throw new Error(`No account for ${key}`);
      const code = freeCode(db, Number(t[0]), Number(t[0]) + 9) || freeCode(db, 9000, 9999);
      a = { id: Number(db.prepare('INSERT INTO gl_accounts (code, sys_key, type, grp, name_en, name_ar, created_at) VALUES (?,?,?,?,?,?,?)').run(code, key, t[2], t[3], t[4], t[5], now()).lastInsertRowid) };
    } else {
      const names = dynamicName(db, kind, ref);
      const code = freeCode(db, d.lo, d.hi, d.step) || (d.spill && freeCode(db, d.spill.lo, d.spill.hi)) || freeCode(db, 9000, 9999);
      a = { id: Number(db.prepare('INSERT INTO gl_accounts (code, sys_key, type, grp, name_en, name_ar, created_at) VALUES (?,?,?,?,?,?,?)').run(code, key, d.type, d.grp, names[0], names[1], now()).lastInsertRowid) };
    }
  }
  if (cache) cache.set(key, a.id);
  return a.id;
}
function freeCode(db, lo, hi, step = 1) {
  const used = new Set(db.prepare('SELECT code FROM gl_accounts').all().map((r) => r.code));
  for (let c = lo; c <= hi; c += step) if (!used.has(String(c))) return String(c);
  return null;
}
function dynamicName(db, kind, ref) {
  if (kind === 'INV') { const w = db.prepare('SELECT name FROM warehouses WHERE id=?').get(Number(ref)); return [`Stock — ${w?.name || `source ${ref}`}`, `المخزون — ${w?.name || ref}`]; }
  if (kind === 'BANK') { const b = db.prepare('SELECT name, bank_name, last4 FROM bank_accounts WHERE id=?').get(Number(ref)); const n = b ? [b.name, b.last4 && `••${b.last4}`].filter(Boolean).join(' ') : `account ${ref}`; return [`Bank — ${n}`, `البنك — ${n}`]; }
  if (kind === 'PETTY') { const p = db.prepare('SELECT name FROM pc_boxes WHERE id=?').get(Number(ref)); return [`Petty cash — ${p?.name || ref}`, `العهدة النقدية — ${p?.name || ref}`]; }
  if (kind === 'TILL') { const b = db.prepare('SELECT branch_name FROM branches WHERE id=?').get(Number(ref)); return [`Till cash — ${b?.branch_name || `branch ${ref}`}`, `نقدية الصندوق — ${b?.branch_name || ref}`]; }
  if (kind === 'EXPCAT') { const c = db.prepare('SELECT name_en, name_ar FROM expense_categories WHERE id=?').get(Number(ref)); return [c?.name_en || `Expense ${ref}`, c?.name_ar || c?.name_en || `مصروف ${ref}`]; }
  return [`${kind} ${ref}`, `${kind} ${ref}`];
}

// ───────────────────────── settings and maps ─────────────────────────
const meta = (db, k) => db.prepare('SELECT value FROM app_meta WHERE key=?').get(k)?.value ?? null;
const setMeta = (db, k, v) => db.prepare('INSERT INTO app_meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run(k, String(v));
const fyStartMonth = (db) => { const n = Number(meta(db, 'gl.fy_start_month') || 1); return n >= 1 && n <= 12 ? n : 1; };
function mapGet(db, kind) { const m = new Map(); for (const r of db.prepare('SELECT ref, value FROM gl_maps WHERE kind=?').all(kind)) m.set(r.ref, r.value); return m; }

// Which branch a cost center belongs to: set by accounts, else its "branch" column matched to a branch name or code.
function ccBranchMap(db) {
  const set = mapGet(db, 'CC_BRANCH');
  const br = db.prepare('SELECT id, branch_code, branch_name FROM branches').all();
  const norm = (s) => String(s || '').trim().toLowerCase();
  const out = new Map();
  for (const c of db.prepare('SELECT id, branch, name, code FROM cost_centers').all()) {
    if (set.has(String(c.id))) { const v = set.get(String(c.id)); out.set(c.id, v || null); continue; }
    const k = norm(c.branch);
    const b = k && br.find((x) => norm(x.branch_name) === k || norm(x.branch_code) === k);
    out.set(c.id, b ? b.id : null);
  }
  return out;
}

// The bank account a payment request was paid from: the bank statement account whose last 4 digits match the IBAN
// chosen when it was paid, or the one accounts picked for that text; otherwise it waits in "not yet tied to a bank".
function paidFromAccount(db, ctx, text) {
  if (!text) return ctx.acc('CLEARING');
  if (ctx.paidFrom.has(text)) return ctx.paidFrom.get(text);
  let accId = null;
  const set = ctx.maps.PAIDFROM.get(text);
  if (set && db.prepare('SELECT 1 FROM gl_accounts WHERE id=? AND active=1').get(set)) accId = set;
  else {
    const iban = String(text).replace(/\s+/g, '').toUpperCase().match(/[A-Z]{2}\d{2}[A-Z0-9]{10,30}/);
    const last4 = iban ? iban[0].slice(-4) : (String(text).match(/(\d{4})\D*$/) || [])[1];
    const b = last4 && ctx.banks.find((x) => x.last4 === last4);
    if (b) accId = ctx.acc(`BANK:${b.id}`);
  }
  const out = accId || ctx.acc('CLEARING');
  ctx.paidFrom.set(text, out);
  return out;
}

// ───────────────────────── item cost on a date ─────────────────────────
// Standard cost on the date; before an item's first cost, its first cost; an item that never had one is valued at its
// latest purchase price (and listed in the books check).
function costBook(db) {
  const byItem = new Map();
  for (const r of db.prepare('SELECT item_id, unit_cost_h, effective_from FROM item_costs ORDER BY item_id, effective_from, id').all()) {
    if (!byItem.has(r.item_id)) byItem.set(r.item_id, []);
    const l = byItem.get(r.item_id);
    if (l.length && l[l.length - 1].d === r.effective_from) l[l.length - 1].c = r.unit_cost_h; else l.push({ d: r.effective_from, c: r.unit_cost_h });
  }
  const lastPrice = new Map(db.prepare(`SELECT ri.item_id, ri.unit_cost_h FROM supplier_receipt_items ri JOIN supplier_receipts r ON r.id=ri.receipt_id AND r.cancelled_at IS NULL
    WHERE ri.unit_cost_h IS NOT NULL ORDER BY r.received_date, ri.id`).all().map((r) => [r.item_id, r.unit_cost_h]));
  const missing = new Set(), fallback = new Set();
  const at = (item, d) => {
    const l = byItem.get(item);
    if (l) {
      let lo = 0, hi = l.length - 1, k = -1;
      while (lo <= hi) { const m = (lo + hi) >> 1; if (l[m].d <= d) { k = m; lo = m + 1; } else hi = m - 1; }
      return k >= 0 ? l[k].c : l[0].c;
    }
    if (lastPrice.has(item)) { fallback.add(item); return lastPrice.get(item); }
    missing.add(item);
    return 0;
  };
  return { at, byItem, missing, fallback };
}

// The same cost for reports that value something the books value too (losses, branch waste): null when the item never had one.
function bookCost(db) {
  const c = costBook(db);
  return (item, d) => { const v = c.at(item, d); return c.missing.has(item) ? null : v; };
}

// ───────────────────────── building the automatic entries ─────────────────────────
// Each builder adds entries: { source, date, ref, memo, lines: [{ a, v, b, w, cc, p, vb, base, m }] }
//   a account id · v amount (debit +) · b branch · w warehouse/factory · cc cost center · p party (S:supplier, C:customer,
//   R:recurring payee) · vb VAT box with base (the amount the VAT is on) · m line note
function makeCtx(db, t) {
  const cache = new Map();
  const ctx = {
    db, today: t, cost: costBook(db), cache,
    acc: (key) => accountFor(db, key, cache),
    accById: new Map(db.prepare('SELECT id, type, grp, active FROM gl_accounts').all().map((a) => [a.id, a])),
    maps: { PAIDFROM: mapGet(db, 'PAIDFROM'), EXPCAT: mapGet(db, 'EXPCAT') },
    banks: db.prepare('SELECT id, name, last4 FROM bank_accounts').all(),
    paidFrom: new Map(), entries: [], moves: [], notes: { unpriced_receipts: 0, branch_months_uncounted: [] },
  };
  // the expense account for an expense category (or sub-category): the one accounts chose, else the category's own
  const cats = new Map(db.prepare('SELECT id, parent_id FROM expense_categories').all().map((c) => [c.id, c.parent_id]));
  ctx.expAccount = (catId) => {
    const top = cats.get(catId) ?? catId;
    for (const k of [catId, top]) { const v = ctx.maps.EXPCAT.get(String(k)); if (v && ctx.accById.get(v)?.active) return v; }
    return ctx.acc(`EXPCAT:${top}`);
  };
  ctx.refresh = () => { ctx.accById = new Map(db.prepare('SELECT id, type, grp, active FROM gl_accounts').all().map((a) => [a.id, a])); };
  ctx.add = (e) => { if (e.lines.some((l) => l.v)) ctx.entries.push(e); };
  return ctx;
}

function buildStock(ctx) {
  const { db, cost } = ctx;
  const inv = (w) => ctx.acc(`INV:${w}`);
  const items = new Map(db.prepare('SELECT id, warehouse_id FROM items').all().map((r) => [r.id, r.warehouse_id]));
  const whName = new Map(db.prepare('SELECT id, name FROM warehouses').all().map((r) => [r.id, r.name]));

  // supplier deliveries: stock at cost price, the supplier owed the invoice price, the difference is a price difference
  const rec = new Map();
  for (const r of db.prepare(`SELECT r.id, r.received_date d, r.supplier_id, r.warehouse_id, r.invoice_no, s.supplier_name, ri.item_id, ri.quantity, ri.unit_cost_h
      FROM supplier_receipts r JOIN supplier_receipt_items ri ON ri.receipt_id=r.id JOIN suppliers s ON s.id=r.supplier_id WHERE r.cancelled_at IS NULL ORDER BY r.id, ri.id`).all()) {
    if (!rec.has(r.id)) rec.set(r.id, { ...r, std: 0, price: 0, unpriced: 0 });
    const x = rec.get(r.id), c = cost.at(r.item_id, r.d);
    x.std += r.quantity * c;
    x.price += r.quantity * (r.unit_cost_h ?? c);
    if (r.unit_cost_h == null) x.unpriced++;
    ctx.moves.push([r.item_id, r.d, r.quantity]);
  }
  // the VAT on a supplier invoice, on the day the goods came, once the invoice is entered (its number and every price):
  // from then on it is owed to the supplier and claimable. A payment request that says "no VAT" takes the VAT off the
  // receipts IN that request only. A receipt not yet in any request keeps its VAT: one request never changes another
  // document's VAT (28 Dec 2026 audit, MO-1: the old "latest request of the supplier" rule moved VAT between periods).
  // The one exception is a supplier that charges none: no VAT number on file AND its latest request made without VAT.
  // Its new receipts claim nothing, so a month closed before the request is made never claims VAT that was never paid.
  const rate = require('./finance').getCompany(db).vat_rate_bp;
  const inReq = new Map(db.prepare(`SELECT x.receipt_id, pr.add_vat FROM payment_request_receipts x JOIN payment_requests pr ON pr.id=x.request_id WHERE pr.status IN ('SUBMITTED','APPROVED','PAID')`).all().map((r) => [r.receipt_id, r.add_vat]));
  const noVatSupplier = new Set(db.prepare(`SELECT p.supplier_id FROM payment_requests p JOIN suppliers s ON s.id=p.supplier_id
      WHERE p.status IN ('SUBMITTED','APPROVED','PAID') AND p.add_vat=0 AND COALESCE(s.vat_number,'')=''
      AND p.id=(SELECT MAX(q.id) FROM payment_requests q WHERE q.supplier_id=p.supplier_id AND q.status IN ('SUBMITTED','APPROVED','PAID'))`).all().map((r) => r.supplier_id));
  ctx.receiptVat = new Map(); // receipt id → { v: VAT booked, base: the amount it is on }
  for (const x of rec.values()) {
    if (x.unpriced) ctx.notes.unpriced_receipts++;
    const withVat = inReq.has(x.id) ? inReq.get(x.id) === 1 : !noVatSupplier.has(x.supplier_id);
    const v = x.invoice_no && !x.unpriced && withVat && rate ? Math.round((x.price * rate) / 10000) : 0;
    if (v) {
      ctx.receiptVat.set(x.id, { v, base: x.price });
      ctx.add({ source: `SRV:${x.id}`, date: x.d, ref: `Delivery #${x.id}`, memo: `VAT on invoice ${x.invoice_no} — ${x.supplier_name}`,
        lines: [{ a: ctx.acc('VAT_INPUT'), v, vb: 'PURCHASES', base: x.price }, { a: ctx.acc('AP'), v: -v, p: `S:${x.supplier_id}` }] });
    }
    ctx.add({ source: `SR:${x.id}`, date: x.d, ref: `Delivery #${x.id}`, memo: `Supplier delivery — ${x.supplier_name}${x.invoice_no ? ` (invoice ${x.invoice_no})` : ''}${x.unpriced ? ' — prices missing, valued at cost price' : ''}`,
      lines: [{ a: inv(x.warehouse_id), v: x.std, w: x.warehouse_id }, { a: ctx.acc('PPV'), v: x.price - x.std, w: x.warehouse_id },
        { a: ctx.acc('AP'), v: -x.price, p: `S:${x.supplier_id}` }] });
  }

  // accepted branch orders: stock leaves the warehouse or factory and becomes the branch's cost, per source per day
  const gi = new Map();
  for (const r of db.prepare(`SELECT o.warehouse_id w, o.order_date d, o.branch_id b, oi.item_id, oi.accepted_quantity q FROM orders o JOIN order_items oi ON oi.order_id=o.id
      WHERE o.status IN ('ACCEPTED','ASSIGNED','DISPATCHED','RECEIVED') AND oi.accepted_quantity > 0`).all()) {
    const k = `${r.w}:${r.d}`;
    if (!gi.has(k)) gi.set(k, { w: r.w, d: r.d, by: new Map() });
    const v = r.q * cost.at(r.item_id, r.d), e = gi.get(k);
    e.by.set(r.b, (e.by.get(r.b) || 0) + v);
    ctx.moves.push([r.item_id, r.d, -r.q]);
  }
  for (const e of gi.values()) {
    const lines = [...e.by].map(([b, v]) => ({ a: ctx.acc('COGS_FOOD'), v, b }));
    lines.push({ a: inv(e.w), v: -lines.reduce((s, l) => s + l.v, 0), w: e.w });
    ctx.add({ source: `GI:${e.w}:${e.d}`, date: e.d, ref: `Orders ${e.d}`, memo: `Branch orders accepted — ${whName.get(e.w) || ''}`, lines });
  }

  // received less (or more) than was sent: moved from food cost to short deliveries, per source per day. Who bears it
  // follows the reason the manager chose (audit 28 Dec 2026, SC-11): a loading mistake or the driver costs the warehouse or
  // factory that sent it; damaged, a counting mistake, or no reason yet stays with the branch.
  const rs = new Map();
  for (const r of db.prepare(`SELECT o.warehouse_id w, o.order_date d, o.branch_id b, ri.item_id, ri.accepted_quantity - ri.received_quantity q, ds.reason
      FROM receiving_items ri JOIN receivings rv ON rv.id=ri.receiving_id JOIN orders o ON o.id=rv.order_id
      LEFT JOIN delivery_shortages ds ON ds.order_id=o.id AND ds.item_id=ri.item_id WHERE ri.accepted_quantity <> ri.received_quantity`).all()) {
    const k = `${r.w}:${r.d}`;
    if (!rs.has(k)) rs.set(k, { w: r.w, d: r.d, by: new Map(), dept: new Map() });
    const e = rs.get(k), to = r.q > 0 && DEPT_REASONS.includes(r.reason) ? e.dept : e.by;
    to.set(r.b, (to.get(r.b) || 0) + r.q * cost.at(r.item_id, r.d));
  }
  for (const e of rs.values()) {
    const lines = [];
    for (const [b, v] of e.by) lines.push({ a: ctx.acc('TRANSIT_LOSS'), v, b }, { a: ctx.acc('COGS_FOOD'), v: -v, b });
    for (const [b, v] of e.dept) lines.push({ a: ctx.acc('TRANSIT_LOSS'), v, w: e.w }, { a: ctx.acc('COGS_FOOD'), v: -v, b });
    ctx.add({ source: `RS:${e.w}:${e.d}`, date: e.d, ref: `Receiving ${e.d}`, memo: `Branches received a different quantity than was sent — ${whName.get(e.w) || ''}`, lines });
  }

  // warehouse and factory stock counts; a count given the reason "Opening balance" is the stock the books start with
  const sc = new Map();
  for (const r of db.prepare("SELECT count_date d, item_id, variance, reason FROM stock_counts WHERE status='CONFIRMED' AND variance <> 0").all()) {
    const opening = isOpeningReason(r.reason), w = items.get(r.item_id), k = `${opening ? 'SCO' : 'SC'}:${w}:${r.d}`;
    if (!sc.has(k)) sc.set(k, { k, w, d: r.d, v: 0, opening });
    sc.get(k).v += r.variance * cost.at(r.item_id, r.d);
    ctx.moves.push([r.item_id, r.d, r.variance]);
  }
  for (const e of sc.values()) {
    ctx.add({ source: e.k, date: e.d, ref: `Count ${e.d}`, memo: `${e.opening ? 'Opening stock counted' : 'Stock count differences'} — ${whName.get(e.w) || ''}`,
      lines: [{ a: inv(e.w), v: e.v, w: e.w }, { a: ctx.acc(e.opening ? 'OPENING' : 'COUNT_DIFF'), v: -e.v, w: e.opening ? null : e.w }] });
  }

  // write-offs, returns to suppliers, returns from branches
  for (const r of db.prepare(`SELECT a.id, a.kind, a.adj_date d, a.item_id, a.quantity q, a.supplier_id, a.branch_id, a.reason, a.warehouse_id w, i.item_name, s.supplier_name, b.branch_name
      FROM stock_adjustments a JOIN items i ON i.id=a.item_id LEFT JOIN suppliers s ON s.id=a.supplier_id LEFT JOIN branches b ON b.id=a.branch_id`).all()) {
    const v = r.q * cost.at(r.item_id, r.d);
    let lines, memo;
    if (r.kind === 'WRITE_OFF') { memo = `Written off: ${r.item_name} (${r.reason})`; lines = [{ a: ctx.acc('WASTE'), v, w: r.w }, { a: inv(r.w), v: -v, w: r.w }]; ctx.moves.push([r.item_id, r.d, -r.q]); }
    else if (r.kind === 'SUPPLIER_RETURN') { memo = `Returned to ${r.supplier_name || 'supplier'}: ${r.item_name}`; lines = [{ a: ctx.acc('SUPPLIER_CLAIMS'), v, p: r.supplier_id ? `S:${r.supplier_id}` : null }, { a: inv(r.w), v: -v, w: r.w }]; ctx.moves.push([r.item_id, r.d, -r.q]); }
    else { memo = `Returned by ${r.branch_name || 'branch'}: ${r.item_name}`; lines = [{ a: inv(r.w), v, w: r.w }, { a: ctx.acc('COGS_FOOD'), v: -v, b: r.branch_id }]; ctx.moves.push([r.item_id, r.d, r.q]); }
    ctx.add({ source: `ADJ:${r.id}`, date: r.d, ref: `Stock adjustment #${r.id}`, memo, lines });
  }

  // spare parts taken from stock for maintenance jobs: a maintenance cost of the job's location
  for (const r of db.prepare(`SELECT p.id, p.issue_date d, p.item_id, p.quantity q, p.warehouse_id w, i.item_name, j.number, j.location_type, j.branch_id
      FROM maint_job_parts p JOIN items i ON i.id=p.item_id JOIN maint_jobs j ON j.id=p.job_id`).all()) {
    const v = r.q * cost.at(r.item_id, r.d);
    const loc = r.location_type === 'BRANCH' ? { b: r.branch_id } : r.location_type === 'WAREHOUSE' ? { w: 1 } : r.location_type === 'FACTORY' ? { w: 2 } : {};
    ctx.moves.push([r.item_id, r.d, -r.q]);
    ctx.add({ source: `MP:${r.id}`, date: r.d, ref: r.number, memo: `Parts for maintenance ${r.number}: ${r.item_name}`,
      lines: [{ a: ctx.acc('MAINTENANCE'), v, ...loc }, { a: inv(r.w), v: -v, w: r.w }] });
  }

  // goods sold to customers straight from the warehouse or factory, and what they gave back
  require('./directsales').stockEntries(ctx, inv);

  // factory production: what went in and what came out, at cost price; the gap is a production difference
  const pb = new Map();
  for (const r of db.prepare('SELECT b.id, b.warehouse_id w, b.production_date d, l.item_id, l.direction, l.quantity q FROM production_batches b JOIN production_lines l ON l.batch_id=b.id WHERE b.cancelled_at IS NULL').all()) {
    if (!pb.has(r.id)) pb.set(r.id, { id: r.id, w: r.w, d: r.d, v: 0 });
    pb.get(r.id).v += r.direction * r.q * cost.at(r.item_id, r.d);
    ctx.moves.push([r.item_id, r.d, r.direction * r.q]);
  }
  for (const e of pb.values()) {
    ctx.add({ source: `PB:${e.id}`, date: e.d, ref: `Production #${e.id}`, memo: 'Factory production',
      lines: [{ a: inv(e.w), v: e.v, w: e.w }, { a: ctx.acc('PROD_VAR'), v: -e.v, w: e.w }] });
  }

  // a new cost price revalues what was on the shelf the day before it started
  const mv = new Map();
  for (const [item, d, q] of ctx.moves) { if (!cost.byItem.has(item) || cost.byItem.get(item).length < 2) continue; if (!mv.has(item)) mv.set(item, []); mv.get(item).push([d, q]); }
  const rv = new Map();
  for (const [item, list] of cost.byItem) {
    if (list.length < 2) continue;
    const m = (mv.get(item) || []).sort((x, y) => (x[0] < y[0] ? -1 : x[0] > y[0] ? 1 : 0));
    for (let k = 1; k < list.length; k++) {
      const e = list[k].d, delta = list[k].c - list[k - 1].c;
      if (!delta || e > ctx.today) continue;
      let qty = 0; for (const [d, q] of m) { if (d >= e) break; qty += q; }
      if (!qty) continue;
      const w = items.get(item), key = `${w}:${e}`;
      rv.set(key, { w, d: e, v: (rv.get(key)?.v || 0) + qty * delta });
    }
  }
  for (const e of rv.values()) {
    ctx.add({ source: `RV:${e.w}:${e.d}`, date: e.d, ref: `Cost prices ${e.d}`, memo: `Stock revalued for new cost prices — ${whName.get(e.w) || ''}`,
      lines: [{ a: inv(e.w), v: e.v, w: e.w }, { a: ctx.acc('REVAL'), v: -e.v, w: e.w }] });
  }
}

const isOpeningReason = (s) => /^\s*(opening|رصيد افتتاحي)/i.test(String(s || ''));
// The month the books start: set by accounts, else the first month with any stock or money record.
function startMonth(db) {
  const set = meta(db, 'gl.start_month');
  if (set && isMonth(set)) return set;
  const r = db.prepare(`SELECT MIN(d) d FROM (SELECT MIN(received_date) d FROM supplier_receipts WHERE cancelled_at IS NULL UNION ALL SELECT MIN(order_date) FROM orders WHERE status<>'DRAFT'
    UNION ALL SELECT MIN(count_date) FROM stock_counts UNION ALL SELECT MIN(count_date) FROM branch_counts UNION ALL SELECT MIN(due_date) FROM payment_occurrences)`).get();
  return r?.d ? r.d.slice(0, 7) : today().slice(0, 7);
}

function buildBranches(ctx) {
  const { db, cost } = ctx;
  const bname = new Map(db.prepare('SELECT id, branch_name FROM branches').all().map((r) => [r.id, r.branch_name]));
  // waste at branches: taken out of food cost into waste, per branch per day
  const bw = new Map();
  for (const r of db.prepare('SELECT branch_id b, waste_date d, item_id, quantity q FROM branch_waste w WHERE NOT EXISTS (SELECT 1 FROM branch_waste_cancelled x WHERE x.waste_id=w.id)').all()) {
    const k = `${r.b}:${r.d}`;
    if (!bw.has(k)) bw.set(k, { b: r.b, d: r.d, v: 0 });
    bw.get(k).v += r.q * cost.at(r.item_id, r.d);
  }
  for (const e of bw.values()) {
    ctx.add({ source: `BW:${e.b}:${e.d}`, date: e.d, ref: `Waste ${e.d}`, memo: `Waste recorded by ${bname.get(e.b) || 'branch'}`,
      lines: [{ a: ctx.acc('WASTE'), v: e.v, b: e.b }, { a: ctx.acc('COGS_FOOD'), v: -e.v, b: e.b }] });
  }
  // stock passed between branches: the cost moves with it
  for (const t of db.prepare(`SELECT t.id, t.from_branch_id f, t.to_branch_id tb, t.decided_at, i.item_id, COALESCE(i.received_quantity, i.quantity) q FROM branch_transfers t JOIN branch_transfer_items i ON i.transfer_id=t.id
      WHERE t.status='RECEIVED'`).all().reduce((m, r) => { if (!m.has(r.id)) m.set(r.id, { ...r, v: 0, d: riyadhDay(r.decided_at) }); m.get(r.id).v += r.q * cost.at(r.item_id, riyadhDay(r.decided_at)); return m; }, new Map()).values()) {
    ctx.add({ source: `BT:${t.id}`, date: t.d, ref: `Transfer #${t.id}`, memo: `Stock passed from ${bname.get(t.f) || ''} to ${bname.get(t.tb) || ''}`,
      lines: [{ a: ctx.acc('COGS_FOOD'), v: t.v, b: t.tb }, { a: ctx.acc('COGS_FOOD'), v: -t.v, b: t.f }] });
  }
  // lost on the way between two branches: a loss of the branch that sent it, on the day it said so
  for (const t of db.prepare(`SELECT t.id, t.from_branch_id f, t.to_branch_id tb, t.settled_at, i.item_id, i.lost_quantity q FROM branch_transfers t JOIN branch_transfer_items i ON i.transfer_id=t.id
      WHERE t.status='RECEIVED' AND t.settled_at IS NOT NULL AND i.lost_quantity>0`).all().reduce((m, r) => { if (!m.has(r.id)) m.set(r.id, { ...r, v: 0, d: riyadhDay(r.settled_at) }); m.get(r.id).v += r.q * cost.at(r.item_id, riyadhDay(r.settled_at)); return m; }, new Map()).values()) {
    ctx.add({ source: `BTL:${t.id}`, date: t.d, ref: `Transfer #${t.id}`, memo: `Stock lost on the way from ${bname.get(t.f) || ''} to ${bname.get(t.tb) || ''}`,
      lines: [{ a: ctx.acc('TRANSIT_LOSS'), v: t.v, b: t.f }, { a: ctx.acc('COGS_FOOD'), v: -t.v, b: t.f }] });
  }
  // stock on branch shelves: each ended month takes the branch's last count in that month (a month without a count keeps
  // the earlier figure, and is listed in the books check)
  const counts = db.prepare(`SELECT c.id, c.branch_id b, c.count_date d, i.item_id, i.quantity q FROM branch_counts c JOIN branch_count_items i ON i.count_id=c.id ORDER BY c.count_date, c.id`).all();
  const last = new Map(); // branch → month → { d, id, v }
  const byCount = new Map();
  for (const r of counts) { if (!byCount.has(r.id)) byCount.set(r.id, { b: r.b, d: r.d, v: 0 }); byCount.get(r.id).v += r.q * cost.at(r.item_id, r.d); }
  for (const c of byCount.values()) {
    const m = c.d.slice(0, 7);
    if (!last.has(c.b)) last.set(c.b, new Map());
    const cur = last.get(c.b).get(m);
    if (!cur || c.d >= cur.d) last.get(c.b).set(m, c);
  }
  const thisMonth = ctx.today.slice(0, 7), start = startMonth(db);
  for (const [b, months] of last) {
    const first = [...months.keys()].sort()[0];
    let prev = 0;
    // a branch counted in the month the books start: that first count is stock it already had (an opening balance)
    const openingFirst = first <= start;
    for (let m = first; m < thisMonth; m = nextMonth(m)) {
      const c = months.get(m);
      if (!c) { ctx.notes.branch_months_uncounted.push({ branch_id: b, month: m }); continue; }
      const delta = c.v - prev; prev = c.v;
      const opening = openingFirst && m === first;
      if (delta) ctx.add({ source: `BSM:${b}:${m}`, date: monthEnd(m), ref: `Branch stock ${m}`, memo: `${opening ? 'Opening stock' : 'Stock'} on the shelves of ${bname.get(b) || 'branch'} at the end of ${m} (count of ${c.d})`,
        lines: [{ a: ctx.acc('INV_BRANCHES'), v: delta, b }, opening ? { a: ctx.acc('OPENING'), v: -delta } : { a: ctx.acc('BRANCH_STOCK_CHANGE'), v: -delta, b }] });
    }
  }
}

function buildPayables(ctx) {
  const { db } = ctx;
  // payment requests: the VAT still to book on them from the day they are made (deliveries whose invoice was entered had
  // their VAT booked on the day they came, see buildStock), the payment on the day it is paid
  // (invoices owed since before the books started carry no VAT here: their amounts are not part of what the VAT is on)
  // (equipment in a request had its VAT booked with the asset, so it is not part of what this VAT is on)
  const prReceipts = new Map();
  for (const r of db.prepare('SELECT request_id, receipt_id FROM payment_request_receipts').all()) { if (!prReceipts.has(r.request_id)) prReceipts.set(r.request_id, []); prReceipts.get(r.request_id).push(r.receipt_id); }
  for (const p of db.prepare(`SELECT id, number, supplier_id, status, subtotal_h, vat_h, total_h, created_at, paid_date, paid_from, pay_supplier_name,
      COALESCE((SELECT SUM(x.amount_h) FROM payment_request_opening x WHERE x.request_id=payment_requests.id), 0) AS opening_h,
      COALESCE((SELECT SUM(x.amount_h) FROM payment_request_assets x WHERE x.request_id=payment_requests.id), 0) AS asset_h FROM payment_requests`).all()) {
    const live = ['SUBMITTED', 'APPROVED', 'PAID'].includes(p.status);
    if (live) {
      let bv = 0, bb = 0;
      for (const rid of prReceipts.get(p.id) || []) { const x = ctx.receiptVat.get(rid); if (x) { bv += x.v; bb += x.base; } }
      const vat = p.vat_h - bv, base = p.vat_h ? p.subtotal_h - p.opening_h - p.asset_h - bb : 0;
      if (vat || base) ctx.add({ source: `PRV:${p.id}`, date: riyadhDay(p.created_at), ref: p.number, memo: `VAT on payment request ${p.number} — ${p.pay_supplier_name || ''}${bv ? ' (the VAT on its deliveries was booked when they came)' : ''}`,
        lines: [{ a: ctx.acc('VAT_INPUT'), v: vat, vb: 'PURCHASES', base }, { a: ctx.acc('AP'), v: -vat, p: `S:${p.supplier_id}` }] });
    }
    if (p.status === 'PAID') {
      const bank = ctx.prBank.get(p.id) || paidFromAccount(db, ctx, p.paid_from);
      ctx.add({ source: `PRP:${p.id}`, date: p.paid_date, ref: p.number, memo: `Paid ${p.number} — ${p.pay_supplier_name || ''}`,
        lines: [{ a: ctx.acc('AP'), v: p.total_h, p: `S:${p.supplier_id}` }, { a: bank, v: -p.total_h }] });
    }
  }
  require('./supplierowed').glReturns(ctx);
  // maintenance bills from contractors, once the job is done and costed
  for (const j of db.prepare(`SELECT id, number, title, location_type, branch_id, contractor_id, cost_h, paid_how, done_at, closed_at, status,
      (SELECT COALESCE(SUM(m.amount_h - m.vat_h),0) FROM pc_moves m WHERE m.maint_job_id=maint_jobs.id AND m.status='POSTED') petty_h FROM maint_jobs
      WHERE cost_h IS NOT NULL AND cost_h > 0 AND status IN ('DONE','CLOSED')`).all()) {
    const d = riyadhDay(j.done_at || j.closed_at);
    if (!d) continue;
    const loc = require('./maintenance').bookLoc(j);
    // our own staff's job: what petty cash receipts paid is booked with them (pettycash.js), and only money really owed is booked here
    const cost = j.contractor_id ? j.cost_h : j.paid_how === 'NONE' ? 0 : j.cost_h - j.petty_h;
    if (cost <= 0) continue;
    ctx.add({ source: `MJ:${j.id}`, date: d, ref: j.number, memo: `Maintenance ${j.number}: ${j.title}`,
      lines: [{ a: ctx.acc('MAINTENANCE'), v: cost, ...loc }, j.contractor_id ? { a: ctx.acc('AP'), v: -cost, p: `S:${j.contractor_id}` } : { a: ctx.acc('ACCRUED'), v: -cost }] });
  }
}

function buildRecurring(ctx) {
  const { db } = ctx;
  const RC = require('./recurring');
  const AL = require('./allocation');
  const m = AL.maps(db);
  const defs = new Map(db.prepare('SELECT * FROM recurring_payments').all().map((r) => [r.id, r]));
  // a cost shared over months: one entry at each month's end, out of prepaid expenses (as depreciation does), once that day has come
  const release = (key, memo, [from, to], notBefore, lines) => {
    const months = RC.internal.monthsCovered(from, to), parts = lines.map((l) => AL.distribute(l.v, months.map((x) => x.weight)));
    months.forEach((x, i) => {
      const date = x.end < notBefore ? notBefore : x.end, total = parts.reduce((s, p) => s + p[i], 0);
      if (date <= t && total) ctx.add({ source: `${key}:${x.month}`, date, ref: `Prepaid ${x.month}`, memo: `${memo} — cost of ${x.month}`, lines: [...lines.map((l, k) => ({ ...l, v: parts[k][i] })), { a: ctx.acc('PREPAID'), v: -total }] });
    });
  };
  const ccBranch = ccBranchMap(db);
  const t = ctx.today;
  for (const o of db.prepare(`${RC.internal.OCC_SELECT} WHERE o.cancelled=0 OR EXISTS (SELECT 1 FROM occurrence_payments p WHERE p.occurrence_id=o.id)`).all()) {
    RC.internal.decorate(o, t);
    const party = o.supplier_id ? `S:${o.supplier_id}` : `R:${o.recurring_payment_id}`;
    const when = o.invoice_date || o.due_date;
    if (!o.cancelled && when <= t && o.payable_h > 0) {
      const a = AL.resolve(o, m);
      const d = defs.get(o.recurring_payment_id), acc = ctx.expAccount(d.subcategory_id ?? o.category_id);
      const slices = a.slices.filter((x) => x.expense_h), vat = o.vat_claimed_h, net = o.payable_h - vat; // VAT on a recorded tax invoice is claimed, not a cost
      const share = vat ? AL.distribute(net, slices.map((x) => x.expense_h)) : slices.map((x) => x.expense_h);
      const lines = slices.map((x, i) => ({ a: acc, v: share[i], cc: x.cost_center_id, b: x.cost_center_id ? ccBranch.get(x.cost_center_id) : null }));
      const spread = d.spread && o.origin === 'SCHEDULE';
      ctx.add({ source: `RO:${o.id}`, date: when, ref: o.code || `Due payment #${o.id}`, memo: `${o.name} — ${o.period_key}${o.estimated ? ' (estimate until the bill is entered)' : ''}`,
        lines: [...(spread ? [{ a: ctx.acc('PREPAID'), v: net }] : lines), ...(vat ? [{ a: ctx.acc('VAT_INPUT'), v: vat, vb: 'PURCHASES', base: net }] : []), { a: ctx.acc('AP_BILLS'), v: -o.payable_h, p: party }] });
      if (spread) release(`ROS:${o.id}`, o.name, RC.internal.periodCovered(d, o.scheduled_date), when, lines);
    }
  }
  // already paid when the books started: what was not used up yet is an opening balance, then becomes a cost month by month
  for (const d of defs.values()) {
    if (!d.prepaid_h || d.approval || d.prepaid_from > t) continue;
    const acc = ctx.expAccount(d.subcategory_id ?? d.category_id), tpl = m.tpl.get(d.id), split = tpl?.length ? tpl : [{ cost_center_id: d.cost_center_id, percent_bp: 10000 }];
    ctx.add({ source: `RPO:${d.id}`, date: d.prepaid_from, ref: d.code, memo: `Already paid when the books started, up to ${d.prepaid_until} — ${d.name}`, lines: [{ a: ctx.acc('PREPAID'), v: d.prepaid_h }, { a: ctx.acc('OPENING'), v: -d.prepaid_h }] });
    const parts = AL.distribute(d.prepaid_h, split.map((r) => r.percent_bp));
    release(`RPS:${d.id}`, d.name, [addDays(d.prepaid_from, 1), d.prepaid_until], d.prepaid_from, split.map((r, i) => ({ a: acc, v: parts[i], cc: r.cost_center_id, b: r.cost_center_id ? ccBranch.get(r.cost_center_id) : null })));
  }
  const banked = new Map(db.prepare(`SELECT m.payment_id, l.account_id FROM bank_matches m JOIN bank_lines l ON l.id=m.line_id WHERE m.undone_at IS NULL`).all().map((r) => [r.payment_id, r.account_id]));
  for (const p of db.prepare(`SELECT p.*, o.code, o.recurring_payment_id, rp.name, rp.supplier_id FROM occurrence_payments p JOIN payment_occurrences o ON o.id=p.occurrence_id
      JOIN recurring_payments rp ON rp.id=o.recurring_payment_id`).all()) {
    if (p.confirm_state === 'WAITING') continue;   // typed in by an accountant: in the books once the CFO confirms it or a bank line proves it
    const party = p.supplier_id ? `S:${p.supplier_id}` : `R:${p.recurring_payment_id}`;
    const bank = banked.has(p.id) ? ctx.acc(`BANK:${banked.get(p.id)}`) : p.method === 'CASH' ? ctx.acc('CASH_HQ') : ctx.acc('CLEARING');
    const lines = [{ a: ctx.acc('AP_BILLS'), v: p.amount_h, p: party }, { a: bank, v: -p.amount_h }];
    ctx.add({ source: `ROP:${p.id}`, date: p.paid_date, ref: p.code || `Payment #${p.id}`, memo: `Paid ${p.name}${p.reference ? ` (ref ${p.reference})` : ''}`, lines });
    if (p.reversed_at) {
      ctx.add({ source: `ROPX:${p.id}`, date: riyadhDay(p.reversed_at), ref: p.code || `Payment #${p.id}`, memo: `Payment reversed: ${p.name}`,
        lines: lines.map((l) => ({ ...l, v: -l.v })) });
    }
  }
}

// bank lines that accounts booked to an account (bank charges, money in, transfers…)
function buildBankLines(ctx) {
  const { db } = ctx;
  for (const r of db.prepare(`SELECT g.line_id, g.kind, g.account_id, g.note, l.account_id bank_id, l.txn_date, l.direction, l.amount_h - ${TIED_SQL} AS amount_h, l.code, l.description
      FROM gl_bank_posts g JOIN bank_lines l ON l.id=g.line_id WHERE g.kind='ACCOUNT' AND l.void_at IS NULL`).all()) {
    const bank = ctx.acc(`BANK:${r.bank_id}`), out = r.direction === 'DEBIT';
    ctx.add({ source: `BL:${r.line_id}`, date: r.txn_date, ref: r.code, memo: `Bank: ${r.description}${r.note ? ` — ${r.note}` : ''}`,
      lines: [{ a: r.account_id, v: out ? r.amount_h : -r.amount_h }, { a: bank, v: out ? -r.amount_h : r.amount_h }] });
  }
}

// ───────────────────────── keeping the stored entries in step ─────────────────────────
const lineKey = (l) => `${l.a}|${l.b ?? ''}|${l.w ?? ''}|${l.cc ?? ''}|${l.p ?? ''}|${l.vb ?? ''}`;
function sumLines(lines) {
  const m = new Map();
  for (const l of lines) {
    if (!l.v && !l.base) continue;
    const k = lineKey(l);
    const cur = m.get(k);
    if (cur) { cur.v += l.v; if (l.base != null) cur.base = (cur.base || 0) + l.base; } else m.set(k, { ...l, base: l.base ?? null });
  }
  return [...m.values()].filter((l) => l.v || l.base).sort((x, y) => (lineKey(x) < lineKey(y) ? -1 : 1));
}
const hashOf = (s) => crypto.createHash('sha1').update(s).digest('hex').slice(0, 20);
const linesHash = (lines) => hashOf(lines.map((l) => `${lineKey(l)}=${l.v}/${l.base ?? ''}`).join(';'));

let SYNC = new WeakMap();
const lockedMonths = (db) => new Set(db.prepare('SELECT month FROM periods WHERE locked=1').all().map((r) => r.month));
function fixDate(t, locked) {
  let m = t.slice(0, 7);
  if (!locked.has(m)) return t;
  while (locked.has(m)) m = nextMonth(m);
  return `${m}-01`;
}

/** Brings the automatic entries in line with the records. Cheap when nothing changed since the last time. */
function sync(db, { force = false } = {}) {
  const t = today();
  const tc = db.prepare('SELECT total_changes() n').get().n;
  const st = SYNC.get(db);
  if (!force && st && st.tc === tc && st.day === t) return st.result;
  const result = db.tx(() => runSync(db, t));
  if (!db.__inTx) SYNC.set(db, { tc: db.prepare('SELECT total_changes() n').get().n, day: t, result });
  return result;
}

function runSync(db, t) {
  const ctx = makeCtx(db, t);
  // payment requests that a bank line was tied to are paid from that bank
  ctx.prBank = new Map(db.prepare(`SELECT g.pr_id, l.account_id FROM gl_bank_posts g JOIN bank_lines l ON l.id=g.line_id WHERE g.kind='REQUEST' AND l.void_at IS NULL`).all()
    .map((r) => [r.pr_id, ctx.acc(`BANK:${r.account_id}`)]));
  buildStock(ctx);
  buildBranches(ctx);
  buildPayables(ctx);
  buildRecurring(ctx);
  buildBankLines(ctx);
  for (const mod of ['./pettycash', './receivables', './fixedassets', './vat', './hrpay', './sales', './cashcollect', './gov', './supplierload', './hrcustody', './banklinks', './expenseclaims']) require(mod).glEntries(ctx);
  ctx.refresh();

  const locked = lockedMonths(db);
  const isLocked = (d) => locked.has(String(d).slice(0, 7));
  // An entry that does not balance, or a source built twice, is a fault in one record. It is set aside and shown in the books
  // check, so one bad record does not stop every books screen (audit 28 Dec 2026, MO-12). In the tests it still throws, so a
  // fault is found at once; GL_STRICT=1 does the same on a server, GL_STRICT=0 sets aside even in tests.
  const strict = process.env.GL_STRICT === '1' || (!!process.env.NODE_TEST_CONTEXT && process.env.GL_STRICT !== '0');
  const desired = new Map(), setAside = [];
  const fault = (source, why) => { if (strict) throw new Error(`Automatic entry ${source}: ${why}`); setAside.push({ source, why }); };
  for (const e of ctx.entries) {
    if (!e.date) continue;
    const lines = sumLines(e.lines);
    const total = lines.reduce((s, l) => s + l.v, 0);
    if (total !== 0) { fault(e.source, `does not balance (${total})`); continue; }
    if (desired.has(e.source)) { fault(e.source, 'two automatic entries for one record'); continue; }
    desired.set(e.source, { ...e, lines });
  }
  // what is set aside keeps whatever was booked for it before, untouched
  const skip = new Set(setAside.map((b) => b.source));
  for (const b of skip) desired.delete(b);
  const stored = new Map();
  for (const r of db.prepare("SELECT id, source, seq, entry_date, hash, lhash FROM gl_entries WHERE kind='AUTO'").all()) {
    if (!stored.has(r.source)) stored.set(r.source, []);
    stored.get(r.source).push(r);
  }
  const linesOf = db.prepare('SELECT account_id a, amount_h v, branch_id b, warehouse_id w, cost_center_id cc, party p, vat_box vb, base_h base FROM gl_lines WHERE entry_id=?');
  const delLines = db.prepare('DELETE FROM gl_lines WHERE entry_id=?');
  const delEntry = db.prepare('DELETE FROM gl_entries WHERE id=?');
  const insEntry = db.prepare("INSERT INTO gl_entries (entry_date, kind, source, seq, ref, memo, hash, lhash, created_at, updated_at) VALUES (?, 'AUTO', ?, ?, ?, ?, ?, ?, ?, ?)");
  const updEntry = db.prepare('UPDATE gl_entries SET entry_date=?, ref=?, memo=?, hash=?, lhash=?, updated_at=? WHERE id=?');
  const insLine = db.prepare('INSERT INTO gl_lines (entry_id, d, account_id, amount_h, branch_id, warehouse_id, cost_center_id, party, vat_box, base_h, memo) VALUES (?,?,?,?,?,?,?,?,?,?,?)');
  const write = (entryId, date, lines) => { for (const l of lines) insLine.run(entryId, date, l.a, l.v, l.b ?? null, l.w ?? null, l.cc ?? null, l.p ?? null, l.vb ?? null, l.base ?? null, l.m ?? null); };
  let added = 0, changed = 0, removed = 0, corrections = 0;
  const sources = new Set([...desired.keys(), ...stored.keys()]);
  for (const src of sources) {
    if (skip.has(src)) continue;
    const want = desired.get(src);
    const have = stored.get(src) || [];
    const frozen = have.filter((r) => isLocked(r.entry_date)), open = have.filter((r) => !isLocked(r.entry_date));
    let target = null;
    // What cannot go in a closed month goes on an open day: today, or the open day it was already booked on (so it does not
    // move to a new day each time the books are rebuilt, and out of a month that has been reported on).
    const openDay = () => open[0]?.entry_date ?? fixDate(t, locked);
    if (!frozen.length) {
      // a record dated in a closed month that is not in the books yet (e.g. a payment recorded late) goes on an open day
      if (want) target = isLocked(want.date)
        ? { date: openDay(), lines: want.lines, ref: want.ref, memo: `${want.memo} (dated ${want.date}, in a month already closed)`, seq: open[0]?.seq ?? 0 }
        : { date: want.date, lines: want.lines, ref: want.ref, memo: want.memo, seq: open[0]?.seq ?? 0 };
    } else {
      // something of this record is in a closed month: never touched. Only what changed since is booked, on an open day.
      const wl = want ? linesHash(want.lines) : linesHash([]);
      if (frozen.length === 1 && frozen[0].lhash === wl && want && isLocked(want.date)) target = null;
      else {
        const f = []; for (const r of frozen) f.push(...linesOf.all(r.id));
        const rest = sumLines([...(want ? want.lines : []), ...f.map((l) => ({ ...l, v: -l.v, base: l.base == null ? null : -l.base }))]);
        if (rest.length) {
          target = { date: want && !isLocked(want.date) ? want.date : openDay(), lines: rest, ref: want ? want.ref : (have[0] && db.prepare('SELECT ref FROM gl_entries WHERE id=?').get(have[0].id).ref), seq: open[0]?.seq ?? Math.max(...have.map((r) => r.seq)) + 1,
            memo: `Correction: ${want ? want.memo : 'record removed'} (changed after its month was closed)` };
        }
      }
    }
    if (!target) { for (const r of open) { delLines.run(r.id); delEntry.run(r.id); removed++; } continue; }
    const lh = linesHash(target.lines), h = hashOf(`${lh}|${target.date}|${target.ref}|${target.memo}`);
    const keep = open[0];
    for (const r of open.slice(1)) { delLines.run(r.id); delEntry.run(r.id); removed++; }
    if (keep && keep.hash === h) continue;
    if (frozen.length) corrections++;
    if (keep) { updEntry.run(target.date, target.ref, target.memo, h, lh, now(), keep.id); delLines.run(keep.id); write(keep.id, target.date, target.lines); changed++; }
    else { const eid = Number(insEntry.run(target.date, src, target.seq, target.ref, target.memo, h, lh, now(), now()).lastInsertRowid); write(eid, target.date, target.lines); added++; }
  }
  return { at: now(), added, changed, removed, corrections, entries: desired.size, notes: { ...ctx.notes, items_without_cost: ctx.cost.missing.size, items_on_purchase_price: ctx.cost.fallback.size, entries_set_aside: setAside } };
}

// ───────────────────────── manual journals ─────────────────────────
// Accounts write a journal and send it to the CFO; the CFO posts it (or returns it with a reason). The CFO's own journals
// are posted at once. A posted journal is reversed by a new one, never deleted or changed.
const JKINDS = ['JOURNAL', 'OPENING'];
function nextJournalNumber(db, prefix = 'JV') {
  const y = today().slice(0, 4);
  const last = db.prepare('SELECT number FROM gl_journals WHERE number LIKE ? ORDER BY id DESC LIMIT 1').get(`${prefix}-${y}-%`);
  return `${prefix}-${y}-${String(last ? Number(last.number.split('-')[2]) + 1 : 1).padStart(4, '0')}`;
}
function partyOk(db, p) {
  if (p == null || p === '') return null;
  const m = String(p).match(/^(S|C|R):(\d+)$/);
  if (!m) throw bad('Invalid supplier or customer');
  const t = { S: 'suppliers', C: 'customers', R: 'recurring_payments' }[m[1]];
  if (!db.prepare(`SELECT 1 FROM ${t} WHERE id=?`).get(Number(m[2]))) throw bad('Supplier or customer not found');
  return `${m[1]}:${m[2]}`;
}
function readJournalLines(db, list) {
  const lines = S.arr(list, 'lines');
  if (lines.length < 2) throw bad('A journal needs at least two lines');
  if (lines.length > 200) throw bad('At most 200 lines');
  const out = lines.map((l, i) => {
    if (!l || typeof l !== 'object') throw bad('Invalid lines');
    const a = db.prepare('SELECT id, code, active FROM gl_accounts WHERE id=?').get(id(l.account_id, 'account'));
    if (!a) throw bad(`Line ${i + 1}: account not found`);
    if (!a.active) throw bad(`Line ${i + 1}: account ${a.code} is switched off`);
    const dr = S.money(l.debit, 'debit') || 0, cr = S.money(l.credit, 'credit') || 0;
    if ((dr > 0) === (cr > 0)) throw bad(`Line ${i + 1}: enter either a debit or a credit`);
    const b = l.branch_id ? id(l.branch_id, 'branch') : null;
    if (b && !db.prepare('SELECT 1 FROM branches WHERE id=?').get(b)) throw bad(`Line ${i + 1}: branch not found`);
    const cc = l.cost_center_id ? id(l.cost_center_id, 'cost center') : null;
    if (cc && !db.prepare('SELECT 1 FROM cost_centers WHERE id=?').get(cc)) throw bad(`Line ${i + 1}: cost center not found`);
    return { account_id: a.id, amount_h: dr - cr, branch_id: b, cost_center_id: cc, party: partyOk(db, l.party), memo: str(l.memo, 200) };
  });
  const total = out.reduce((s, l) => s + l.amount_h, 0);
  if (total !== 0) throw bad(`Debits and credits must be equal (difference SAR ${sar(Math.abs(total))})`);
  return out;
}
function postJournal(db, j, lines) {
  const eid = Number(db.prepare("INSERT INTO gl_entries (entry_date, kind, source, seq, ref, memo, journal_id, created_at, updated_at) VALUES (?,?,NULL,0,?,?,?,?,?)")
    .run(j.entry_date, j.kind === 'OPENING' ? 'OPENING' : 'MANUAL', j.number, j.memo, j.id, now(), now()).lastInsertRowid);
  const ins = db.prepare('INSERT INTO gl_lines (entry_id, d, account_id, amount_h, branch_id, warehouse_id, cost_center_id, party, vat_box, base_h, memo) VALUES (?,?,?,?,?,NULL,?,?,NULL,NULL,?)');
  for (const l of lines) ins.run(eid, j.entry_date, l.account_id, l.amount_h, l.branch_id, l.cost_center_id, l.party, l.memo);
  return eid;
}
function tell(db, user, to, title, jId) {
  try { require('./notify').notify(db, to, { kind: 'REQUEST', title, body: 'Open it in Journals.', link: `#/journals/${jId}` }, user); } catch { /* notifications are best effort */ }
}
function createJournal(db, user, body) {
  finOnly(user);
  const kind = JKINDS.includes(body.kind) ? body.kind : 'JOURNAL';
  const date = reqDate(body.date, 'date');
  S.assertOpen(db, date);
  const memo = str(body.memo, 300);
  if (!memo) throw bad('Say what the journal is for');
  const lines = readJournalLines(db, body.lines);
  return db.tx(() => {
    if (kind === 'OPENING') require('./supplierload').checkOpeningJournal(db, lines);
    const number = nextJournalNumber(db, kind === 'OPENING' ? 'OB' : 'JV');
    const total = lines.reduce((s, l) => s + Math.max(0, l.amount_h), 0);
    const jId = Number(db.prepare(`INSERT INTO gl_journals (number, kind, entry_date, memo, lines, status, total_h, created_by, created_at) VALUES (?,?,?,?,?,'PENDING',?,?,?)`)
      .run(number, kind, date, memo, JSON.stringify(lines), total, user.id, now()).lastInsertRowid);
    audit(db, user, 'JOURNAL_CREATED', 'gl_journal', jId, `${number} written: ${memo} (SAR ${sar(total)})`);
    if (user.role === CFO) decideJournal(db, user, jId, { approve: true }, true);
    else tell(db, user, require('./notify').roleUsers(db, CFO), `${user.name} asks you to post journal ${number}`, jId);
    return getJournal(db, user, jId);
  });
}
function decideJournal(db, user, jId, { approve, note }, own = false) {
  if (user.role !== CFO) throw new AppError(403, 'Only the CFO can post journals');
  return db.tx(() => {
    const j = db.prepare('SELECT * FROM gl_journals WHERE id=?').get(id(jId, 'journal'));
    if (!j) throw notFound('Journal not found');
    if (j.status !== 'PENDING') throw conflict(`This journal is ${j.status.toLowerCase()}`);
    if (approve) {
      S.assertOpen(db, j.entry_date);
      const lines = readJournalLines(db, JSON.parse(j.lines).map((l) => ({ ...l, debit: l.amount_h > 0 ? sar(l.amount_h) : '', credit: l.amount_h < 0 ? sar(-l.amount_h) : '' })));
      if (j.kind === 'OPENING') require('./supplierload').checkOpeningJournal(db, lines);
      db.prepare("UPDATE gl_journals SET status='POSTED', decided_by=?, decided_at=?, decision_note=? WHERE id=?").run(user.id, now(), str(note, 300), j.id);
      postJournal(db, j, lines);
      audit(db, user, 'JOURNAL_POSTED', 'gl_journal', j.id, `${j.number} posted${own ? '' : ' by the CFO'}`);
      if (!own) tell(db, user, [j.created_by], `Journal ${j.number} was posted`, j.id);
    } else {
      const why = str(note, 300);
      if (!why) throw bad('Say why it is returned');
      db.prepare("UPDATE gl_journals SET status='RETURNED', decided_by=?, decided_at=?, decision_note=? WHERE id=?").run(user.id, now(), why, j.id);
      audit(db, user, 'JOURNAL_RETURNED', 'gl_journal', j.id, `${j.number} returned: ${why}`);
      tell(db, user, [j.created_by], `Journal ${j.number} was returned`, j.id);
    }
    return getJournal(db, user, j.id);
  });
}
function withdrawJournal(db, user, jId) {
  if (user.role !== ACC) throw new AppError(403, 'Only accounts can withdraw their journal');
  return db.tx(() => {
    const j = db.prepare('SELECT * FROM gl_journals WHERE id=?').get(id(jId, 'journal'));
    if (!j) throw notFound('Journal not found');
    if (j.status !== 'PENDING') throw conflict('Only a journal waiting for the CFO can be withdrawn');
    db.prepare("UPDATE gl_journals SET status='WITHDRAWN', decided_at=? WHERE id=?").run(now(), j.id);
    audit(db, user, 'JOURNAL_WITHDRAWN', 'gl_journal', j.id, `${j.number} withdrawn`);
    return getJournal(db, user, j.id);
  });
}
// The reverse of a posted journal, on a date the CFO picks (accounts can ask through a new journal).
function reverseJournal(db, user, jId, { date, reason }) {
  if (user.role !== CFO) throw new AppError(403, 'Only the CFO can reverse a posted journal');
  const d = reqDate(date, 'date');
  S.assertOpen(db, d);
  const why = str(reason, 300);
  if (!why) throw bad('Say why it is reversed');
  return db.tx(() => {
    const j = db.prepare('SELECT * FROM gl_journals WHERE id=?').get(id(jId, 'journal'));
    if (!j) throw notFound('Journal not found');
    if (j.status !== 'POSTED') throw conflict('Only a posted journal can be reversed');
    if (j.reversed_by) throw conflict('This journal was already reversed');
    const lines = JSON.parse(j.lines).map((l) => ({ ...l, amount_h: -l.amount_h }));
    const number = nextJournalNumber(db, 'JV');
    const rid = Number(db.prepare(`INSERT INTO gl_journals (number, kind, entry_date, memo, lines, status, total_h, created_by, created_at, decided_by, decided_at, decision_note, reversal_of)
      VALUES (?,'JOURNAL',?,?,?,'POSTED',?,?,?,?,?,?,?)`).run(number, d, `Reverses ${j.number}: ${why}`, JSON.stringify(lines), j.total_h, user.id, now(), user.id, now(), why, j.id).lastInsertRowid);
    db.prepare('UPDATE gl_journals SET reversed_by=? WHERE id=?').run(rid, j.id);
    postJournal(db, db.prepare('SELECT * FROM gl_journals WHERE id=?').get(rid), lines);
    audit(db, user, 'JOURNAL_REVERSED', 'gl_journal', j.id, `${j.number} reversed by ${number}: ${why}`);
    return getJournal(db, user, rid);
  });
}
function listJournals(db, user, { status, kind } = {}) {
  readOnly(user);
  const w = [], p = [];
  if (status) { w.push('j.status=?'); p.push(String(status)); }
  if (kind) { w.push('j.kind=?'); p.push(String(kind)); }
  return db.prepare(`SELECT j.id, j.number, j.kind, j.entry_date, j.memo, j.status, j.total_h, j.created_at, j.decided_at, j.decision_note, j.reversal_of, j.reversed_by,
      uc.name AS created_by_name, ud.name AS decided_by_name FROM gl_journals j LEFT JOIN users uc ON uc.id=j.created_by LEFT JOIN users ud ON ud.id=j.decided_by
    ${w.length ? `WHERE ${w.join(' AND ')}` : ''} ORDER BY j.id DESC LIMIT 500`).all(...p);
}
function getJournal(db, user, jId) {
  readOnly(user);
  const j = db.prepare(`SELECT j.*, uc.name AS created_by_name, ud.name AS decided_by_name FROM gl_journals j LEFT JOIN users uc ON uc.id=j.created_by LEFT JOIN users ud ON ud.id=j.decided_by WHERE j.id=?`).get(id(jId, 'journal'));
  if (!j) throw notFound('Journal not found');
  const acc = new Map(db.prepare('SELECT id, code, name_en, name_ar FROM gl_accounts').all().map((a) => [a.id, a]));
  const names = partyNames(db);
  j.lines = JSON.parse(j.lines).map((l) => ({ ...l, code: acc.get(l.account_id)?.code, name_en: acc.get(l.account_id)?.name_en, name_ar: acc.get(l.account_id)?.name_ar,
    branch_name: l.branch_id ? db.prepare('SELECT branch_name FROM branches WHERE id=?').get(l.branch_id)?.branch_name : null, party_name: l.party ? names(l.party) : null }));
  j.reversal_of_number = j.reversal_of ? db.prepare('SELECT number FROM gl_journals WHERE id=?').get(j.reversal_of)?.number : null;
  j.reversed_by_number = j.reversed_by ? db.prepare('SELECT number FROM gl_journals WHERE id=?').get(j.reversed_by)?.number : null;
  j.can = { decide: user.role === CFO && j.status === 'PENDING', withdraw: user.role === ACC && j.status === 'PENDING', reverse: user.role === CFO && j.status === 'POSTED' && !j.reversed_by && !j.reversal_of };
  return j;
}

// Names for party codes on lines (suppliers, customers, recurring payees).
function partyNames(db) {
  const cache = new Map();
  return (p) => {
    if (!p) return null;
    if (cache.has(p)) return cache.get(p);
    const [k, n] = p.split(':');
    const v = k === 'S' ? db.prepare('SELECT supplier_name v FROM suppliers WHERE id=?').get(Number(n))?.v
      : k === 'C' ? db.prepare('SELECT name v FROM customers WHERE id=?').get(Number(n))?.v
        : db.prepare("SELECT COALESCE(s.supplier_name, rp.beneficiary, rp.name) v FROM recurring_payments rp LEFT JOIN suppliers s ON s.id=rp.supplier_id WHERE rp.id=?").get(Number(n))?.v;
    cache.set(p, v || p);
    return v || p;
  };
}

// ───────────────────────── chart of accounts: reading and changing ─────────────────────────
function listAccounts(db, user, { all } = {}) {
  readOnly(user);
  sync(db);
  const used = new Map(db.prepare('SELECT account_id, COUNT(*) n, SUM(amount_h) bal FROM gl_lines GROUP BY account_id').all().map((r) => [r.account_id, r]));
  return {
    types: TYPES, groups: GROUPS,
    accounts: db.prepare(`SELECT * FROM gl_accounts ${all ? '' : ''} ORDER BY code`).all().map((a) => ({ ...a, lines: used.get(a.id)?.n || 0, balance_h: used.get(a.id)?.bal || 0, system: !!a.sys_key })),
  };
}
function saveAccount(db, user, accId, body) {
  finOnly(user);
  const code = str(body.code, 12);
  if (!code || !/^[0-9A-Za-z.-]{1,12}$/.test(code)) throw bad('Enter an account code (letters, digits, dots or dashes)');
  const name_en = str(body.name_en, 120), name_ar = str(body.name_ar, 120);
  if (!name_en) throw bad('Enter the account name');
  return db.tx(() => {
    if (accId) {
      const a = db.prepare('SELECT * FROM gl_accounts WHERE id=?').get(id(accId, 'account'));
      if (!a) throw notFound('Account not found');
      if (db.prepare('SELECT 1 FROM gl_accounts WHERE code=? AND id<>?').get(code, a.id)) throw conflict(`Code ${code} is already used`);
      const active = body.active === undefined ? a.active : body.active ? 1 : 0;
      if (!active && a.sys_key) throw conflict('Automatic entries use this account, so it cannot be switched off');
      let type = a.type, grp = a.grp;
      if (!a.sys_key && body.type && body.grp) {
        if (!TYPES.includes(body.type) || !GROUPS[body.type].includes(body.grp)) throw bad('Invalid account type');
        if ((body.type !== a.type) && db.prepare('SELECT 1 FROM gl_lines WHERE account_id=? LIMIT 1').get(a.id)) throw conflict('This account has entries, so its type cannot change');
        type = body.type; grp = body.grp;
      }
      db.prepare('UPDATE gl_accounts SET code=?, name_en=?, name_ar=?, type=?, grp=?, active=?, note=? WHERE id=?').run(code, name_en, name_ar, type, grp, active, str(body.note, 300), a.id);
      audit(db, user, 'GL_ACCOUNT_UPDATED', 'gl_account', a.id, `Account ${a.code} ${a.name_en} → ${code} ${name_en}${active ? '' : ' (switched off)'}`);
      return db.prepare('SELECT * FROM gl_accounts WHERE id=?').get(a.id);
    }
    if (!TYPES.includes(body.type) || !(GROUPS[body.type] || []).includes(body.grp)) throw bad('Choose the type of account');
    if (db.prepare('SELECT 1 FROM gl_accounts WHERE code=?').get(code)) throw conflict(`Code ${code} is already used`);
    const nid = Number(db.prepare('INSERT INTO gl_accounts (code, type, grp, name_en, name_ar, note, created_at) VALUES (?,?,?,?,?,?,?)').run(code, body.type, body.grp, name_en, name_ar, str(body.note, 300), now()).lastInsertRowid);
    audit(db, user, 'GL_ACCOUNT_CREATED', 'gl_account', nid, `Account ${code} ${name_en} added`);
    return db.prepare('SELECT * FROM gl_accounts WHERE id=?').get(nid);
  });
}

// What the automatic entries use, and the choices accounts can change: expense category → account, cost center → branch,
// "paid from" text on payment requests → bank account, fiscal year start.
function getMappings(db, user) {
  readOnly(user);
  sync(db);
  const exp = mapGet(db, 'EXPCAT'), ccSet = mapGet(db, 'CC_BRANCH'), pf = mapGet(db, 'PAIDFROM');
  const auto = ccBranchMap(db);
  const sysAcc = new Map(db.prepare("SELECT sys_key, id FROM gl_accounts WHERE sys_key LIKE 'EXPCAT:%'").all().map((r) => [r.sys_key, r.id]));
  const ctx = { maps: { PAIDFROM: pf }, banks: db.prepare('SELECT id, name, last4 FROM bank_accounts').all(), paidFrom: new Map(), accById: new Map(db.prepare('SELECT id FROM gl_accounts').all().map((a) => [a.id, a])),
    acc: (k) => db.prepare('SELECT id FROM gl_accounts WHERE sys_key=?').get(k)?.id ?? null };
  return {
    fy_start_month: fyStartMonth(db),
    categories: db.prepare('SELECT id, parent_id, name_en, name_ar, active FROM expense_categories ORDER BY COALESCE(parent_id, id), parent_id IS NOT NULL, sort_order').all()
      .map((c) => ({ ...c, account_id: exp.get(String(c.id)) || null, default_account_id: c.parent_id ? (exp.get(String(c.parent_id)) || sysAcc.get(`EXPCAT:${c.parent_id}`) || null) : (sysAcc.get(`EXPCAT:${c.id}`) || null) })),
    cost_centers: db.prepare('SELECT id, code, name, branch, active FROM cost_centers ORDER BY code').all().map((c) => ({ ...c, branch_id: auto.get(c.id) ?? null, set: ccSet.has(String(c.id)) })),
    paid_from: db.prepare("SELECT paid_from, COUNT(*) n, SUM(total_h) total_h FROM payment_requests WHERE status='PAID' AND paid_from IS NOT NULL GROUP BY paid_from").all()
      .map((r) => { let a = null; try { a = paidFromAccount(db, ctx, r.paid_from); } catch { a = null; } return { text: r.paid_from, payments: r.n, total_h: r.total_h, account_id: a, set: pf.has(r.paid_from) }; }),
  };
}
function setMapping(db, user, body) {
  finOnly(user);
  const kind = String(body.kind || '');
  if (!['EXPCAT', 'CC_BRANCH', 'PAIDFROM', 'FY'].includes(kind)) throw bad('Invalid setting');
  return db.tx(() => {
    if (kind === 'FY') {
      const n = Number(body.value);
      if (!Number.isInteger(n) || n < 1 || n > 12) throw bad('Choose the month the financial year starts');
      setMeta(db, 'gl.fy_start_month', n);
      audit(db, user, 'GL_SETTING', 'gl', null, `Financial year starts in month ${n}`);
      return { ok: true };
    }
    const ref = kind === 'PAIDFROM' ? str(body.ref, 200) : String(id(body.ref, 'item'));
    if (!ref) throw bad('Invalid item');
    const clear = body.value === null || body.value === '' || body.value === undefined;
    if (clear) { db.prepare('DELETE FROM gl_maps WHERE kind=? AND ref=?').run(kind, ref); audit(db, user, 'GL_MAPPING', 'gl', null, `${kind} ${ref}: back to automatic`); return { ok: true }; }
    let v;
    if (kind === 'CC_BRANCH') { v = body.value === 0 || body.value === '0' ? 0 : id(body.value, 'branch'); if (v && !db.prepare('SELECT 1 FROM branches WHERE id=?').get(v)) throw bad('Branch not found'); }
    else {
      v = id(body.value, 'account');
      const a = db.prepare('SELECT type, grp, active FROM gl_accounts WHERE id=?').get(v);
      if (!a || !a.active) throw bad('Account not found');
      if (kind === 'EXPCAT' && !['EXPENSE', 'COST'].includes(a.type) && a.grp !== 'FIXED_ASSET' && a.grp !== 'OTHER_CURRENT_ASSET') throw bad('Choose an expense account');
      if (kind === 'PAIDFROM' && a.grp !== 'CASH') throw bad('Choose a bank or cash account');
    }
    db.prepare('INSERT INTO gl_maps (kind, ref, value) VALUES (?,?,?) ON CONFLICT(kind, ref) DO UPDATE SET value=excluded.value').run(kind, ref, v);
    audit(db, user, 'GL_MAPPING', 'gl', null, `${kind} ${ref} → ${v}`);
    return { ok: true };
  });
}

// ───────────────────────── bank lines into the books ─────────────────────────
// A bank line not matched to a recurring payment is booked by accounts: to an account (charges, money in, a transfer),
// as the payment of a payment request (already in the books), or left out with a reason. Rules book lines automatically.
// A line can be tied in part (money received from a customer, or a due payment): only the part that is left is booked here.
const TIED_SQL = `(COALESCE((SELECT SUM(m.amount_h) FROM bank_matches m WHERE m.line_id=l.id AND m.undone_at IS NULL),0)
    + COALESCE((SELECT SUM(r.amount_h) FROM cust_receipts r WHERE r.bank_line_id=l.id AND r.status='POSTED'),0))`;
function unbookedLines(db, user, { account_id, from, to } = {}) {
  readOnly(user);
  const w = ['l.void_at IS NULL', 'NOT EXISTS (SELECT 1 FROM gl_bank_posts g WHERE g.line_id=l.id)', `NOT ${require('./banklinks').TRANSFER_SQL}`, `l.amount_h > ${TIED_SQL}`], p = [];
  if (account_id) { w.push('l.account_id=?'); p.push(id(account_id, 'bank account')); }
  if (from) { w.push('l.txn_date>=?'); p.push(reqDate(from, 'from')); }
  if (to) { w.push('l.txn_date<=?'); p.push(reqDate(to, 'to')); }
  const lines = db.prepare(`SELECT l.id, l.code, l.account_id, a.name AS account_name, l.txn_date, l.description, l.amount_h - ${TIED_SQL} AS amount_h, l.amount_h AS full_h, l.direction, l.reference, l.aside_reason
    FROM bank_lines l JOIN bank_accounts a ON a.id=l.account_id WHERE ${w.join(' AND ')} ORDER BY l.txn_date, l.id LIMIT 1000`).all(...p);
  const booked = db.prepare(`SELECT g.*, l.code, l.txn_date, l.description, CASE WHEN g.kind='REQUEST' THEN l.amount_h ELSE l.amount_h - ${TIED_SQL} END AS amount_h, l.direction, a.code AS acc_code, a.name_en, a.name_ar, pr.number AS pr_number, u.name AS by_name
    FROM gl_bank_posts g JOIN bank_lines l ON l.id=g.line_id LEFT JOIN gl_accounts a ON a.id=g.account_id LEFT JOIN payment_requests pr ON pr.id=g.pr_id LEFT JOIN users u ON u.id=g.by_user
    ORDER BY g.at DESC LIMIT 200`).all();
  const rules = db.prepare('SELECT r.*, a.code AS acc_code, a.name_en, a.name_ar FROM gl_bank_rules r JOIN gl_accounts a ON a.id=r.account_id ORDER BY r.id').all();
  const requests = db.prepare("SELECT id, number, total_h, paid_date, pay_supplier_name FROM payment_requests WHERE status='PAID' AND id NOT IN (SELECT pr_id FROM gl_bank_posts WHERE pr_id IS NOT NULL) ORDER BY paid_date DESC LIMIT 300").all();
  return { lines, booked, rules, requests };
}
function bookLine(db, user, lineId, body, rule = null) {
  if (!rule) finOnly(user);
  const kind = ['ACCOUNT', 'REQUEST', 'IGNORE'].includes(body.kind) ? body.kind : null;
  if (!kind) throw bad('Choose how to book the line');
  return db.tx(() => {
    const l = db.prepare('SELECT * FROM bank_lines WHERE id=?').get(id(lineId, 'bank line'));
    if (!l || l.void_at) throw notFound('Bank line not found');
    const tied = db.prepare(`SELECT ${TIED_SQL} AS h FROM bank_lines l WHERE l.id=?`).get(l.id).h;
    if (tied >= l.amount_h) throw conflict(l.direction === 'CREDIT' ? 'This line is matched to money received from a customer, which is already in the books' : 'This line is matched to a recurring payment, which is already in the books');
    if (tied && kind === 'REQUEST') throw conflict('Something is already matched on this bank line. A payment request needs the whole line.');
    if (db.prepare('SELECT 1 FROM gl_bank_posts WHERE line_id=?').get(l.id)) throw conflict('This line is already booked');
    if (db.prepare(`SELECT 1 FROM bank_lines l WHERE l.id=? AND ${require('./banklinks').TRANSFER_SQL}`).get(l.id)) throw conflict('This line is one side of a transfer between our own accounts, which is already in the books');
    S.assertOpen(db, l.txn_date);
    let accountId = null, prId = null;
    const note = str(body.note, 200);
    if (kind === 'ACCOUNT') {
      accountId = id(body.account_id, 'account');
      const a = db.prepare('SELECT active FROM gl_accounts WHERE id=?').get(accountId);
      if (!a || !a.active) throw bad('Account not found');
      if (accountId === db.prepare('SELECT id FROM gl_accounts WHERE sys_key=?').get(`BANK:${l.account_id}`)?.id) throw bad('Choose the other side of the line, not the bank account itself');
    } else if (kind === 'REQUEST') {
      prId = id(body.pr_id, 'payment request');
      const pr = db.prepare("SELECT * FROM payment_requests WHERE id=? AND status='PAID'").get(prId);
      if (!pr) throw bad('Choose a paid payment request');
      if (l.direction !== 'DEBIT') throw bad('A payment to a supplier is money going out');
      if (db.prepare('SELECT 1 FROM gl_bank_posts WHERE pr_id=?').get(prId)) throw conflict(`${pr.number} is already tied to a bank line`);
      if (l.amount_h !== pr.total_h) throw conflict(`The bank line is SAR ${sar(l.amount_h)} and ${pr.number} is SAR ${sar(pr.total_h)}. The amounts must be the same.`);
    } else if (!note) throw bad('Say why this line stays out of the books');
    db.prepare('INSERT INTO gl_bank_posts (line_id, kind, account_id, pr_id, note, rule_id, by_user, at) VALUES (?,?,?,?,?,?,?,?)').run(l.id, kind, accountId, prId, note, rule, user ? user.id : null, now());
    audit(db, user, 'BANK_LINE_BOOKED', 'bank_line', l.id, `${l.code} booked${kind === 'ACCOUNT' ? ` to account #${accountId}` : kind === 'REQUEST' ? ` as payment request #${prId}` : ' as left out'}${rule ? ` by rule #${rule}` : ''}`);
    return { ok: true };
  });
}
function unbookLine(db, user, lineId) {
  finOnly(user);
  return db.tx(() => {
    const g = db.prepare('SELECT g.*, l.txn_date, l.code, l.account_id, l.direction, l.aside_at FROM gl_bank_posts g JOIN bank_lines l ON l.id=g.line_id WHERE g.line_id=?').get(id(lineId, 'bank line'));
    if (!g) throw notFound('This line is not booked');
    // the settlement keeps its line: taken out here, the line could be booked again and the money would leave the books twice
    if (g.settlement_id) throw conflict('This bank line paid a staff settlement. Undo the match on the settlement instead.');
    S.assertOpen(db, g.txn_date);
    // the bank month was closed with this line finished: without its booking it would be open again
    if (g.direction === 'DEBIT' && !g.aside_at && db.prepare('SELECT 1 FROM bank_closings WHERE account_id=? AND month=? AND reopened_at IS NULL').get(g.account_id, g.txn_date.slice(0, 7)))
      throw conflict('This month of the bank statement is closed. The CFO must reopen it first.');
    db.prepare('DELETE FROM gl_bank_posts WHERE line_id=?').run(g.line_id);
    // the fee was in the books only because of this line: it waits to be posted again, so the money cannot be counted twice
    if (g.fee_id) {
      const f = db.prepare("SELECT id, code, amount_h FROM gr_fees WHERE id=? AND status='POSTED'").get(g.fee_id);
      if (f) {
        db.prepare("UPDATE gr_fees SET status='RECORDED', account_id=NULL, posted_by=NULL, posted_at=NULL WHERE id=?").run(f.id);
        audit(db, user, 'GR_FEE_UNPOSTED', 'gr_fee', f.id, `${f.code} SAR ${sar(f.amount_h)} waits to be posted again: bank line ${g.code} was taken back out of the books`);
      }
    }
    audit(db, user, 'BANK_LINE_UNBOOKED', 'bank_line', g.line_id, `${g.code} taken back out of the books`);
    return { ok: true };
  });
}
function saveRule(db, user, ruleId, body) {
  finOnly(user);
  const text = str(body.contains, 80);
  if (!text || text.length < 3) throw bad('Enter at least 3 letters the bank description contains');
  const dir = ['DEBIT', 'CREDIT', 'ANY'].includes(body.direction) ? body.direction : 'ANY';
  const acc = id(body.account_id, 'account');
  if (!db.prepare('SELECT 1 FROM gl_accounts WHERE id=? AND active=1').get(acc)) throw bad('Account not found');
  return db.tx(() => {
    if (ruleId) {
      db.prepare('UPDATE gl_bank_rules SET contains=?, direction=?, account_id=?, active=? WHERE id=?').run(text, dir, acc, body.active === false ? 0 : 1, id(ruleId, 'rule'));
      audit(db, user, 'BANK_RULE', 'gl_bank_rule', Number(ruleId), `Rule "${text}" changed`);
    } else {
      const rid = Number(db.prepare('INSERT INTO gl_bank_rules (contains, direction, account_id, active, created_by, created_at) VALUES (?,?,?,1,?,?)').run(text, dir, acc, user.id, now()).lastInsertRowid);
      audit(db, user, 'BANK_RULE', 'gl_bank_rule', rid, `Rule "${text}" added`);
    }
    return { booked: applyRules(db, user) };
  });
}
// Books every waiting line a rule fits (not what is left of a partly matched line: a person decides on that;
// lines in closed months are left for accounts).
// The three rules for how ANB writes its card machine lines (banklinks.js): the settlement to the card money the tills booked,
// the fee to bank charges, the VAT on the fee to input VAT. Added once, by a person who asks for them; they stay editable like any rule.
const ANB_RULES = [['POS MD_MR_FEE', 'DEBIT', 'BANK_CHARGES'], ['POS MD_VAT', 'DEBIT', 'VAT_INPUT'], ['POS MD_', 'CREDIT', 'LW_CARDS']];
function addAnbRules(db, user) {
  finOnly(user);
  return db.tx(() => {
    const have = db.prepare('SELECT contains, direction FROM gl_bank_rules').all();
    let added = 0;
    for (const [contains, direction, key] of ANB_RULES) {
      if (have.some((r) => r.contains.toLowerCase() === contains.toLowerCase() && (r.direction === direction || r.direction === 'ANY'))) continue;
      db.prepare('INSERT INTO gl_bank_rules (contains, direction, account_id, active, created_by, created_at) VALUES (?,?,?,1,?,?)').run(contains, direction, accountFor(db, key), user.id, now());
      added++;
    }
    if (added) audit(db, user, 'BANK_RULE', 'gl_bank_rule', null, `${added} rule(s) for ANB card machine lines added`);
    return { added, booked: added ? applyRules(db, user) : 0 };
  });
}
function applyRules(db, user = null) {
  const rules = db.prepare('SELECT * FROM gl_bank_rules WHERE active=1 ORDER BY id').all();
  if (!rules.length) return 0;
  const norm = (s) => String(s || '').toLowerCase();
  let n = 0;
  for (const l of db.prepare(`SELECT l.* FROM bank_lines l WHERE l.void_at IS NULL AND NOT EXISTS (SELECT 1 FROM bank_matches m WHERE m.line_id=l.id AND m.undone_at IS NULL)
      AND NOT EXISTS (SELECT 1 FROM gl_bank_posts g WHERE g.line_id=l.id) AND NOT EXISTS (SELECT 1 FROM cust_receipts r WHERE r.bank_line_id=l.id AND r.status='POSTED')
      AND NOT ${require('./banklinks').TRANSFER_SQL}`).all()) {
    if (S.isLocked(db, l.txn_date)) continue;
    const r = rules.find((x) => (x.direction === 'ANY' || x.direction === l.direction) && norm(l.description).includes(norm(x.contains)));
    if (!r) continue;
    try { bookLine(db, user, l.id, { kind: 'ACCOUNT', account_id: r.account_id, note: `Rule: ${r.contains}` }, r.id); n++; } catch { /* left for accounts */ }
  }
  return n;
}

module.exports = {
  ensureChart, sync, accountFor, TYPES, GROUPS, TEMPLATE, DEBIT_NORMAL, FA_CATS,
  listAccounts, saveAccount, getMappings, setMapping,
  createJournal, decideJournal, withdrawJournal, reverseJournal, listJournals, getJournal,
  TIED_SQL, unbookedLines, bookLine, unbookLine, saveRule, applyRules, addAnbRules,
  paidFromAccount, ccBranchMap,
  internal: { costBook, bookCost, startMonth, isOpeningReason, readOnly, finOnly, canRead, str, isMonth, monthEnd, nextMonth, prevMonth, riyadhDay, sar, meta, setMeta, fyStartMonth, partyNames, ccBranchMap, lockedMonths, sumLines, CFO, ACC, ADM, readJournalLines },
};
