'use strict';
// Loading the lists accounts kept in Excel: expense categories, and recurring payments (rents and the like).
//   • A file is always checked first (nothing saved), then loaded in one go. What is already here is recognised by its
//     name and never added twice, so the same file can be loaded again safely.
//   • Recurring payments follow the usual rule: added by accounts, each one waits for the CFO; the CFO's own are live at once.
const S = require('./services');
const RC = require('./recurring');
const AL = require('./allocation');
const GL = require('./ledger');
const { readDate, readAmount } = require('./supplierload').internal;

const { AppError, bad, audit } = S;
const { text, sar } = RC.internal;
const MAX_ROWS = 500;

const plain = (v) => String(v ?? '').replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, '').replace(/\u00a0/g, ' ').replace(/[٠-٩]/g, (c) => String(c.charCodeAt(0) - 0x660)).replace(/\s+/g, ' ').trim();
// names are compared without the letter forms people mix up when typing Arabic
const key = (v) => plain(v).toLowerCase().replace(/[\u064b-\u065f\u0640]/g, '').replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي');
function rowsOf(body) {
  const rows = S.arr(body.rows, 'rows');
  if (!rows.length) throw bad('The file has no rows');
  if (rows.length > MAX_ROWS) throw bad(`At most ${MAX_ROWS} rows at a time`);
  return rows.map((r, i) => ({ ...(r && typeof r === 'object' ? r : {}), row: Number(r?.row) || i + 1 }));
}
const counts = (list) => list.reduce((m, r) => { m[r.action]++; return m; }, { ADD: 0, UPDATE: 0, SAME: 0, PROBLEM: 0 });
// One row at a time; a row that cannot be read says why and never stops the others.
const eachRow = (rows, read) => rows.map((r) => {
  const out = { row: r.row, name: plain(r.name_en || r.name_ar || r.name).slice(0, 120) };
  try { return { ...out, ...read(r) }; } catch (e) { if (!(e instanceof AppError)) throw e; return { ...out, action: 'PROBLEM', error: e.message }; }
});

// ───────────────────────── expense categories ─────────────────────────
// Books account: empty = follows its main category · "new" = an account of its own · a code = that account.
function planCategories(db, rows) {
  const all = db.prepare('SELECT id, parent_id, name_en, name_ar FROM expense_categories').all();
  const accounts = new Map(db.prepare("SELECT id, code, type, name_en, name_ar FROM gl_accounts WHERE active=1").all().map((a) => [a.code, a]));
  const mapped = new Map(db.prepare("SELECT m.ref, a.id, a.sys_key, a.code, a.name_en, a.name_ar FROM gl_maps m JOIN gl_accounts a ON a.id=m.value WHERE m.kind='EXPCAT'").all().map((a) => [a.ref, a]));
  const same = (c, r) => key(c.name_en) === key(r.name_en) || (!!c.name_ar && !!r.name_ar && key(c.name_ar) === key(r.name_ar));
  return eachRow(rows, (r) => {
    const v = { name_en: text(plain(r.name_en), 'English name', 80, true), name_ar: text(plain(r.name_ar), 'Arabic name', 80, true), main: plain(r.main) || null, account: plain(r.account).toLowerCase() || null };
    let parent = null;
    if (v.main) {
      parent = all.find((c) => !c.parent_id && same(c, { name_en: v.main, name_ar: v.main }));
      if (!parent) throw bad(`The main category "${v.main.slice(0, 60)}" is not here and not on an earlier row`);
    }
    if (v.account && v.account !== 'new') {
      const a = accounts.get(v.account);
      if (!a) throw bad(`There is no active account ${v.account.slice(0, 20)} in the chart of accounts`);
      if (!['EXPENSE', 'COST'].includes(a.type)) throw bad(`Account ${a.code} is not an expense account`);
      v.account_id = a.id; v.account_name = { en: `${a.code} · ${a.name_en}`, ar: `${a.code} · ${a.name_ar || a.name_en}` };
    }
    const out = { values: v, parent: parent && (parent.id ?? parent.ref) };
    const cur = all.find((c) => (c.parent_id || null) === (parent ? out.parent : null) && same(c, v));
    if (cur?.ref) throw bad(`The same category is already on row ${cur.row}`);
    if (cur) { // already here: only its books account can change, and only when the file names one
      out.id = cur.id;
      const now = mapped.get(String(cur.id));
      const differs = v.account === 'new' ? !!parent && now?.sys_key !== `EXPCAT:${cur.id}` : !!v.account_id && now?.id !== v.account_id;
      if (differs && now) out.was = { en: `${now.code} · ${now.name_en}`, ar: `${now.code} · ${now.name_ar || now.name_en}` };
      return { ...out, action: differs ? 'UPDATE' : 'SAME' };
    }
    all.push({ id: null, ref: `row${r.row}`, row: r.row, parent_id: out.parent || null, name_en: v.name_en, name_ar: v.name_ar });
    return { ...out, ref: `row${r.row}`, action: 'ADD' };
  });
}
function importCategories(db, user, body) {
  if (user.role !== 'ADMIN') throw new AppError(403, 'Only the administrator can do this');
  const rows = rowsOf(body);
  return db.tx(() => {
    const plan = planCategories(db, rows), n = counts(plan);
    if (body.commit) {
      if (!n.ADD && !n.UPDATE) throw bad('There is nothing to load');
      const made = new Map(), map = db.prepare("INSERT INTO gl_maps (kind, ref, value) VALUES ('EXPCAT',?,?) ON CONFLICT(kind, ref) DO UPDATE SET value=excluded.value");
      for (const p of plan.filter((x) => x.action === 'ADD' || x.action === 'UPDATE')) {
        const v = p.values, cid = p.id ?? RC.saveCategory(db, user, null, { name_en: v.name_en, name_ar: v.name_ar, parent_id: made.get(p.parent) ?? p.parent }).id;
        if (p.ref) made.set(p.ref, cid);
        // a main category gets its own account by itself; a subcategory only when the file asks for one
        if (v.account_id) map.run(String(cid), v.account_id);
        else if (v.account === 'new' && p.parent) map.run(String(cid), GL.accountFor(db, `EXPCAT:${cid}`));
      }
      audit(db, user, 'CATEGORIES_IMPORTED', 'expense_category', null, `Expense categories from a file: ${n.ADD} added, books account set on ${n.UPDATE}${n.UPDATE ? `: ${plan.filter((p) => p.action === 'UPDATE').map((p) => `${p.values.name_en} → ${p.values.account_name?.en || 'its own account'}`).join(', ').slice(0, 1500)}` : ''}`);
    }
    return { rows: plan, counts: n, saved: !!body.commit };
  });
}

// ───────────────────────── recurring payments ─────────────────────────
const FREQ_WORDS = { MONTHLY: ['monthly', 'every month', 'شهري', 'شهريا', 'كل شهر'], QUARTERLY: ['quarterly', 'every 3 months', 'ربع سنوي', 'كل 3 اشهر'], SEMIANNUAL: ['half-yearly', 'every 6 months', 'semiannual', 'نصف سنوي', 'نصف عام', 'كل 6 اشهر'],
  ANNUAL: ['yearly', 'every year', 'annual', 'سنوي', 'سنويا', 'عام كامل', 'كل سنه'], WEEKLY: ['weekly', 'اسبوعي'], BIWEEKLY: ['every 2 weeks', 'كل اسبوعين'] };
function readFrequency(v) {
  const s = key(v);
  if (!s) throw bad('Say how often it is paid');
  for (const [k, words] of Object.entries(FREQ_WORDS)) if (s === k.toLowerCase() || words.includes(s)) return { frequency: k };
  const m = s.match(/^(?:every|كل) (\d{1,4}) (days?|weeks?|months?|يوم|ايام|يوما|اسبوع|اسابيع|شهر|شهرا|اشهر)$/);
  if (!m) throw bad(`How often is not understood: ${plain(v).slice(0, 30)} (for example: Every 6 months)`);
  return { frequency: 'CUSTOM', interval_count: Number(m[1]), interval_unit: /^(week|اسب|اساب)/.test(m[2]) ? 'week' : /^(month|شهر|اشهر)/.test(m[2]) ? 'month' : 'day' };
}
const METHOD_WORDS = { BANK_TRANSFER: ['bank transfer', 'transfer', 'تحويل', 'تحويل بنكي'], SADAD: ['sadad', 'سداد'], CHEQUE: ['cheque', 'check', 'شيك'], CASH: ['cash', 'نقد', 'نقدا', 'نقدي'], DIRECT_DEBIT: ['direct debit'], CARD: ['card', 'بطاقه'], OTHER: ['other', 'اخرى'] };
function readMethod(v) {
  const s = key(v);
  if (!s) return 'BANK_TRANSFER';
  const hit = Object.entries(METHOD_WORDS).find(([k, w]) => s === k.toLowerCase() || w.includes(s));
  if (!hit) throw bad(`Payment method is not understood: ${plain(v).slice(0, 30)}`);
  return hit[0];
}
function readYes(v) {
  const s = key(v);
  if (!s) return null;
  if (['yes', 'y', '1', 'true', 'نعم'].includes(s)) return true;
  if (['no', 'n', '0', 'false', 'لا'].includes(s)) return false;
  throw bad(`Write yes or no: ${plain(v).slice(0, 30)}`);
}
// "B04", or a split: "B11 15%; ADM 25%; FAC 60%"
function readCenters(byCode, v) {
  const list = plain(v).split(/[;؛\n]/).map((x) => x.trim()).filter(Boolean).map((x) => {
    const m = x.match(/^(.*?)\s+(\d{1,3}(?:\.\d{1,2})?)\s*%$/), code = m ? m[1].trim() : x, c = byCode.get(code.toLowerCase());
    if (!c) throw bad(`There is no active cost center with the code ${code.slice(0, 40)}`);
    return { cost_center_id: c.id, code: c.code, name: c.name, percent_bp: m ? Math.round(Number(m[2]) * 100) : null };
  });
  if (list.length === 1 && list[0].percent_bp === null) list[0].percent_bp = 10000;
  if (list.some((x) => !x.percent_bp)) throw bad('Give a share to each cost center, for example: B11 40%; ADM 60%');
  if (new Set(list.map((x) => x.cost_center_id)).size !== list.length) throw bad('A cost center is listed twice');
  const sum = list.reduce((a, x) => a + x.percent_bp, 0);
  if (list.length && sum !== 10000) throw bad(`The shares add up to ${sum / 100}% — they must add up to exactly 100%`);
  return list;
}
function planRecurring(db, rows) {
  const cats = db.prepare('SELECT * FROM expense_categories WHERE active=1 ORDER BY parent_id IS NULL, id').all(); // subcategories first
  const byCode = new Map(db.prepare('SELECT id, code, name FROM cost_centers WHERE active=1').all().map((c) => [c.code.toLowerCase(), c]));
  const sups = new Map(db.prepare('SELECT id, supplier_name FROM suppliers WHERE active=1').all().map((s) => [key(s.supplier_name), s]));
  const have = new Map(db.prepare('SELECT code, name FROM recurring_payments').all().map((r) => [key(r.name), r.code])), seen = new Map();
  return eachRow(rows, (r) => {
    const name = text(plain(r.name), 'Payment name', 120, true), k = key(name);
    if (seen.has(k)) throw bad(`The same name is already on row ${seen.get(k)}`);
    seen.set(k, r.row);
    if (have.has(k)) return { action: 'SAME', code: have.get(k) };
    const c = cats.find((x) => key(x.name_en) === key(r.category) || (x.name_ar && key(x.name_ar) === key(r.category)));
    if (!c) throw bad(`There is no expense category called "${plain(r.category).slice(0, 60)}"`);
    const payee = text(plain(r.payee), 'Paid to', 200, true), sup = sups.get(key(payee));
    const centers = readCenters(byCode, r.cost_centers), amount_h = readAmount(r.amount), f = readFrequency(r.frequency);
    const spread = readYes(r.spread), vat_included = readYes(r.vat_included) || false, left_h = plain(r.prepaid) && !/^0+(\.0+)?$/.test(plain(r.prepaid)) ? readAmount(r.prepaid) : 0;
    const start_date = readDate(r.start_date, 'next due date');
    if (!start_date) throw bad('The next due date is missing');
    // the file says what is still to pay: a date that passed while it waited to be loaded is created too, never dropped
    if (start_date < S.addDays(S.today(), -92)) throw bad('The next due date is more than 3 months ago. Write the next date that is not paid yet');
    const b = { name, backfill: true, category_id: c.parent_id || c.id, subcategory_id: c.parent_id ? c.id : null, supplier_id: sup?.id ?? null, beneficiary: sup ? null : payee, supplier_reference: plain(r.reference), payment_type: 'FIXED', ...f,
      expected_amount: (amount_h / 100).toFixed(2), start_date, end_date: readDate(r.end_date, 'last date'), cost_center_id: centers.length === 1 ? centers[0].cost_center_id : null, payment_method: readMethod(r.method), notes: plain(r.notes),
      vat_included, spread: spread ?? RC.internal.longPeriod(f), prepaid_amount: left_h ? (left_h / 100).toFixed(2) : '', prepaid_from: readDate(r.prepaid_from, 'date the books start from'), prepaid_until: readDate(r.prepaid_until, 'date it is paid up to') };
    const d = RC.internal.readDefinition(db, b, null); // every check the form has
    return { action: 'ADD', body: b, split: centers.length > 1 ? centers : null, centers: centers.map(({ code, name: n, percent_bp }) => ({ code, name: n, percent_bp })),
      show: { payee, supplier: !!sup, category_en: c.name_en, category_ar: c.name_ar, amount_h, frequency: d.frequency, interval_count: d.interval_count, interval_unit: d.interval_unit, start_date, vat_included: d.vat_included, spread: d.spread, prepaid_h: d.prepaid_h, prepaid_until: d.prepaid_until } };
  });
}
function importRecurring(db, user, body) {
  RC.internal.finOnly(user);
  const rows = rowsOf(body), asks = user.role === 'ACCOUNTANT';
  return db.tx(() => {
    const plan = planRecurring(db, rows), n = counts(plan), total = plan.reduce((a, p) => a + (p.show?.amount_h || 0), 0);
    if (body.commit) {
      if (!n.ADD) throw bad('There is nothing to load');
      const reason = asks ? text(body.reason, 'Reason', 300, true) : undefined;
      for (const p of plan.filter((x) => x.action === 'ADD')) {
        const r = RC.createRecurring(db, user, { ...p.body, reason }, { quiet: true });
        p.id = r.id; p.code = r.code;
        if (p.split) AL.writeTemplate(db, user, r.id, p.split, `${r.code} ${p.body.name}`);
      }
      audit(db, user, 'RECURRING_IMPORTED', 'recurring_payment', null, `Recurring payments from a file: ${n.ADD} added, SAR ${sar(total)} in all`);
      if (asks) require('./notify').notify(db, db.prepare("SELECT id FROM users WHERE role='CFO' AND active=1").all().map((u) => u.id), { kind: 'REQUEST', title: `${user.name} asks for your approval: ${n.ADD} new recurring payments`, body: 'Open it to approve or reject.', link: '#/change-requests' }, user);
    }
    return { rows: plan.map(({ body: _b, split: _s, ...p }) => p), counts: n, total_h: total, needs_approval: asks, saved: !!body.commit };
  });
}

module.exports = { importCategories, importRecurring, internal: { readFrequency, readCenters, key } };
