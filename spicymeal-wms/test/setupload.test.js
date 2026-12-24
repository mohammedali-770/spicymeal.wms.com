'use strict';
// Expense categories and recurring payments from Excel, and rent spread over the months it covers. All data is made up, marked TEST.
const test = require('node:test');
const assert = require('node:assert/strict');
const { openDb } = require('../src/db');
const S = require('../src/services');
const RC = require('../src/recurring');
const GL = require('../src/ledger');
const SUL = require('../src/setupload');

const T = S.today(), MONTH = T.slice(0, 7);
const first = (n) => RC.addMonths(`${MONTH}-01`, n); // the 1st, n months from this one
function setup() {
  const { db } = openDb(':memory:');
  const user = (role) => db.prepare('SELECT * FROM users WHERE role=? ORDER BY id').get(role);
  const x = { db, acc: user('ACCOUNTANT'), cfo: user('CFO'), adm: user('ADMIN') };
  RC.importCostCenters(db, x.adm, { file_name: 'TEST.xlsx', confirm: true, rows: [{ code: 'B04', name: 'TEST One', branch: 'Nasserah' }, { code: 'ADM', name: 'TEST Office' }] });
  x.cc = (code) => db.prepare('SELECT id FROM cost_centers WHERE code=?').get(code).id;
  x.lines = (source) => { GL.sync(db); return db.prepare('SELECT e.entry_date d, a.sys_key k, l.amount_h v, l.cost_center_id cc, l.branch_id b FROM gl_lines l JOIN gl_entries e ON e.id=l.entry_id JOIN gl_accounts a ON a.id=l.account_id WHERE e.source LIKE ? ORDER BY e.entry_date, l.amount_h DESC').all(source); };
  x.bal = (key) => { GL.sync(db); return db.prepare('SELECT COALESCE(SUM(amount_h),0) s FROM gl_lines WHERE account_id=?').get(GL.accountFor(db, key)).s; };
  return x;
}
const rent = (more = {}) => ({ name: 'TEST rent', payee: 'TEST Landlord', category: 'Rent', amount: '6000', frequency: 'Every 6 months', start_date: first(1), cost_centers: 'B04', ...more });

test('categories file: checked first, then added with their books accounts; loading it again adds nothing', () => {
  const { db, adm, acc } = setup();
  const rows = [
    { row: 2, name_en: 'TEST Cars', name_ar: 'سيارات تجربة' }, { row: 3, name_en: 'TEST Fuel', name_ar: 'بنزين تجربة', main: 'سيارات تجربه', account: 'new' },
    { row: 4, name_en: 'TEST Repairs', name_ar: 'صيانة تجربة', main: 'TEST Cars', account: '6810' }, { row: 5, name_en: 'Rent', name_ar: 'ايجارات', main: 'Administrative', account: 'new' },
    { row: 6, name_en: 'TEST Lost', name_ar: 'ضائع', main: 'Nowhere' }, { row: 7, name_en: 'TEST Wrong', name_ar: 'خطأ', account: '1240' }, { row: 8, name_en: 'test cars', name_ar: 'أخرى' }];
  const n = () => db.prepare('SELECT COUNT(*) n FROM expense_categories').get().n, before = n();
  const look = SUL.importCategories(db, adm, { rows });
  assert.deepEqual(look.rows.map((r) => r.action), ['ADD', 'ADD', 'ADD', 'UPDATE', 'PROBLEM', 'PROBLEM', 'PROBLEM']);
  assert.equal(n(), before, 'a check saves nothing');
  SUL.importCategories(db, adm, { rows, commit: true });
  assert.equal(n(), before + 3);
  const cat = (name) => db.prepare('SELECT * FROM expense_categories WHERE name_en=?').get(name), set = (c) => db.prepare("SELECT a.code, a.sys_key FROM gl_maps m JOIN gl_accounts a ON a.id=m.value WHERE m.kind='EXPCAT' AND m.ref=?").get(String(c.id));
  assert.equal(cat('TEST Fuel').parent_id, cat('TEST Cars').id);
  assert.equal(set(cat('TEST Fuel')).sys_key, `EXPCAT:${cat('TEST Fuel').id}`);
  assert.equal(set(cat('TEST Repairs')).code, '6810');
  assert.equal(set(cat('Rent')).sys_key, `EXPCAT:${cat('Rent').id}`, 'one that was here gets the account the file asks for');
  assert.equal(cat('Rent').name_ar, 'الإيجار', 'and keeps its name');
  assert.deepEqual(SUL.importCategories(db, adm, { rows }).counts, { ADD: 0, UPDATE: 0, SAME: 5, PROBLEM: 2 });
  assert.throws(() => SUL.importCategories(db, acc, { rows }), /Only the administrator/);
});

test('recurring file: accounts send each one to the CFO, who is told once; the CFO’s own are live at once', () => {
  const { db, acc, cfo, adm, cc } = setup();
  const rows = [rent({ row: 2 }), rent({ row: 3, name: 'TEST split', cost_centers: 'B04 40%; ADM 60%', frequency: 'كل 354 يوم' }),
    rent({ row: 4, name: 'TEST bad split', cost_centers: 'B04 40%; ADM 50%' }), rent({ row: 5, name: 'TEST bad center', cost_centers: 'X9' }), rent({ row: 6, name: 'TEST bad words', frequency: 'sometimes' }), rent({ row: 7 })];
  const look = SUL.importRecurring(db, acc, { rows });
  assert.deepEqual(look.rows.map((r) => r.action), ['ADD', 'ADD', 'PROBLEM', 'PROBLEM', 'PROBLEM', 'PROBLEM']);
  assert.match(look.rows[2].error, /add up to 90%/);
  assert.equal(look.total_h, 1200000);
  assert.throws(() => SUL.importRecurring(db, acc, { rows, commit: true }), /Reason is required/);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM recurring_payments').get().n, 0);
  const told = () => db.prepare('SELECT COUNT(*) n FROM notifications WHERE user_id=?').get(cfo.id).n, t0 = told();
  SUL.importRecurring(db, acc, { rows, commit: true, reason: 'TEST set-up' });
  assert.equal(told(), t0 + 1);
  const rp = db.prepare('SELECT * FROM recurring_payments ORDER BY id').all();
  assert.deepEqual(rp.map((r) => [r.approval, r.active, r.spread, r.cost_center_id]), [['PENDING', 0, 1, cc('B04')], ['PENDING', 0, 1, null]]);
  assert.deepEqual([rp[1].frequency, rp[1].interval_count, rp[1].interval_unit], ['CUSTOM', 354, 'day']);
  assert.deepEqual(db.prepare('SELECT percent_bp p FROM recurring_allocations WHERE recurring_payment_id=? ORDER BY id').all(rp[1].id).map((r) => r.p), [4000, 6000]);
  for (const q of db.prepare("SELECT id FROM change_requests WHERE status='PENDING'").all()) RC.decideChange(db, cfo, q.id, { decision: 'APPROVE' });
  assert.equal(db.prepare('SELECT COUNT(*) n FROM payment_occurrences').get().n, 2, 'due periods come with the approval');
  assert.deepEqual(SUL.importRecurring(db, cfo, { rows: rows.slice(0, 2) }).counts, { ADD: 0, UPDATE: 0, SAME: 2, PROBLEM: 0 });
  SUL.importRecurring(db, cfo, { rows: [rent({ name: 'TEST by the CFO' })], commit: true });
  assert.equal(db.prepare("SELECT active FROM recurring_payments WHERE name='TEST by the CFO'").get().active, 1);
  assert.throws(() => SUL.importRecurring(db, adm, { rows }), /Accounts access only/);
});

test('spread rent: prepaid when due, one month’s cost at each month’s end, with its cost center and branch', () => {
  const { db, cfo, cc, lines, bal } = setup();
  const cat = db.prepare("SELECT id, parent_id FROM expense_categories WHERE name_en='Rent'").get();
  const def = { name: 'TEST rent', category_id: cat.parent_id, subcategory_id: cat.id, beneficiary: 'TEST Landlord', payment_type: 'FIXED', frequency: 'SEMIANNUAL', expected_amount: '6000', start_date: first(-2), payment_method: 'BANK_TRANSFER', cost_center_id: cc('B04'), backfill: true };
  const r = RC.createRecurring(db, cfo, { ...def, spread: true });
  const done = GL.internal.monthEnd(MONTH) <= T ? 3 : 2; // on the last day of a month its share is booked too
  assert.deepEqual(lines('RO:%').map((l) => [l.k, l.v]), [['PREPAID', 600000], ['AP_BILLS', -600000]]);
  const cost = lines('ROS:%').filter((l) => l.v > 0), branch = db.prepare("SELECT id FROM branches WHERE branch_name='Nasserah'").get().id;
  assert.deepEqual(cost.map((l) => [l.d, l.v, l.cc, l.b]), [-2, -1, 0].slice(0, done).map((n) => [GL.internal.monthEnd(first(n).slice(0, 7)), 100000, cc('B04'), branch]));
  assert.equal(bal('PREPAID'), 600000 - done * 100000);
  // a phone app that does not know about spreading leaves it as it is; saying no puts the whole cost back on the due date
  RC.updateRecurring(db, cfo, r.id, { ...def, notes: 'TEST' });
  assert.equal(db.prepare('SELECT spread FROM recurring_payments WHERE id=?').get(r.id).spread, 1);
  RC.updateRecurring(db, cfo, r.id, { ...def, notes: 'TEST', spread: false });
  assert.equal(lines('ROS:%').length, 0);
  assert.equal(bal('PREPAID'), 0);
  // spreading a monthly payment means nothing
  assert.equal(db.prepare('SELECT spread FROM recurring_payments WHERE id=?').get(RC.createRecurring(db, cfo, { ...def, name: 'TEST monthly', frequency: 'MONTHLY', start_date: first(1), spread: true }).id).spread, 0);
});

test('rent paid before the books started: an opening balance that becomes a cost month by month', () => {
  const { db, acc, cfo, lines, bal } = setup();
  const from = S.addDays(first(-1), -1), until = S.addDays(first(2), -1); // three months still covered: last month, this one and the next
  const row = rent({ start_date: first(2), cost_centers: 'B04 50%; ADM 50%', prepaid: '3000', prepaid_from: from, prepaid_until: until });
  assert.match(SUL.importRecurring(db, acc, { rows: [{ ...row, prepaid_until: '' }] }).rows[0].error, /paid up to/);
  SUL.importRecurring(db, acc, { rows: [row], commit: true, reason: 'TEST' });
  assert.equal(lines('RP%').length, 0, 'nothing in the books before the CFO approves');
  RC.decideChange(db, cfo, db.prepare("SELECT id FROM change_requests WHERE status='PENDING'").get().id, { decision: 'APPROVE' });
  assert.deepEqual(lines('RPO:%').map((l) => [l.d, l.k, l.v]), [[from, 'PREPAID', 300000], [from, 'OPENING', -300000]]);
  const done = GL.internal.monthEnd(MONTH) <= T ? 2 : 1;
  assert.deepEqual(lines('RPS:%').filter((l) => l.v > 0).map((l) => l.v), Array(done * 2).fill(50000));
  assert.equal(bal('PREPAID'), 300000 - done * 100000);
});

test('months covered: a part month counts as its share of days, and the shares add up to the bill', () => {
  const { monthsCovered, periodCovered } = RC.internal;
  const d = { frequency: 'SEMIANNUAL', start_date: '2027-01-16', end_date: '2027-08-01' };
  assert.deepEqual(periodCovered(d, '2027-01-16'), ['2027-01-16', '2027-07-15']);
  const m = monthsCovered('2027-01-16', '2027-07-15');
  assert.deepEqual([m.length, m[0].weight, m[1].weight, m[6].weight], [7, 16 / 31, 1, 15 / 31]);
  assert.deepEqual(periodCovered({ frequency: 'CUSTOM', interval_count: 354, interval_unit: 'day', start_date: '2027-01-24' }, '2027-01-24'), ['2027-01-24', '2028-01-12']);
});

test('VAT inside a rent: a cost until its tax invoice is recorded, then claimed, also when the rent is spread and split', () => {
  const { db, acc, cfo, lines, bal } = setup();
  const start = first(-1), seller = '300000000000003';
  SUL.importRecurring(db, cfo, { rows: [rent({ name: 'TEST with VAT', amount: '6900', start_date: start, cost_centers: 'B04 50%; ADM 50%', vat_included: 'نعم' })], commit: true });
  const rp = db.prepare('SELECT * FROM recurring_payments').get();
  assert.equal(rp.vat_included, 1);
  const def = { ...rp, expected_amount: '6900', prepaid_amount: '', vat_included: undefined, notes: 'TEST' };
  RC.updateRecurring(db, cfo, rp.id, def);
  assert.equal(db.prepare('SELECT vat_included v FROM recurring_payments').get().v, 1, 'a phone app that does not know the field leaves it');
  const o = db.prepare('SELECT id, due_date FROM payment_occurrences ORDER BY due_date').get();
  assert.equal(o.due_date, start, 'a date that passed before the file was loaded is still to pay');
  assert.match(SUL.importRecurring(db, cfo, { rows: [rent({ name: 'TEST old', start_date: first(-5) })] }).rows[0].error, /3 months ago/);
  assert.equal(RC.getOccurrence(db, acc, o.id).vat_inside_h, 90000);
  assert.equal(bal('VAT_INPUT'), 0, 'nothing is claimed without a tax invoice');
  const inv = { amount: '6900', invoice_no: 'TEST-1', invoice_date: start, vat_amount: '900', seller_vat_no: seller };
  assert.throws(() => RC.saveInvoice(db, acc, o.id, { ...inv, invoice_no: '' }), /number and date/);
  assert.throws(() => RC.saveInvoice(db, acc, o.id, { ...inv, invoice_date: '' }), /number and date/);
  assert.throws(() => RC.saveInvoice(db, acc, o.id, { ...inv, seller_vat_no: '123' }), /15 digits/);
  assert.throws(() => RC.saveInvoice(db, acc, o.id, { ...inv, vat_amount: '1035' }), /more than the VAT rate/);
  RC.saveInvoice(db, acc, o.id, inv);
  assert.deepEqual(lines('RO:%').map((l) => [l.k, l.v]), [['PREPAID', 600000], ['VAT_INPUT', 90000], ['AP_BILLS', -690000]]);
  assert.deepEqual(lines('ROS:%').filter((l) => l.v > 0).slice(0, 2).map((l) => l.v), [50000, 50000], 'each month carries its share without VAT');
  const f = require('../src/vat').vatReturn(db, cfo, { from: start, to: T }).figures;
  assert.deepEqual([f.purch_std_base_h, f.purch_std_vat_h], [600000, 90000]);
  // an older phone app changes only the note; a credit note takes its part of the VAT back; without the invoice the VAT goes again
  RC.saveInvoice(db, acc, o.id, { amount: '6900', invoice_no: 'TEST-1', invoice_date: start, invoice_notes: 'TEST' });
  assert.equal(bal('VAT_INPUT'), 90000);
  assert.equal(RC.getOccurrence(db, acc, o.id).seller_vat_no, seller);
  RC.saveInvoice(db, acc, o.id, { ...inv, vat_amount: '' });
  assert.equal(bal('VAT_INPUT'), 0);
  RC.saveInvoice(db, acc, o.id, inv);
  db.prepare('INSERT INTO occurrence_adjustments (occurrence_id, amount_h, reason, requested_by, approved_by, approved_at) VALUES (?,?,?,?,?,?)').run(o.id, -69000, 'TEST credit note', acc.id, cfo.id, S.now());
  assert.equal(bal('VAT_INPUT'), 81000);
});
