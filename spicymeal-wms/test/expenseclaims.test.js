'use strict';
// Staff purchases paid from their own pocket (head office): the employee records the purchase with the receipt, accounts check it,
// a settlement goes to the CFO, the CFO pays it back and the bank line is matched. All data is made up and marked TEST.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { openDb } = require('../src/db');
const S = require('../src/services');
const EC = require('../src/expenseclaims');
const GL = require('../src/ledger');
const ST = require('../src/staff');
const H = require('../src/hr');
const BK = require('../src/bank');
const PC = require('../src/pettycash');
const { hashPassword } = require('../src/crypto');

const T = S.today(), D = S.addDays(T, -2);
// a 1×1 JPEG, enough for the file check
const JPEG = 'data:image/jpeg;base64,' + Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0, 0xff, 0xd9]).toString('base64');
const PDF = 'data:application/pdf;base64,' + Buffer.from('%PDF-1.4\n%TEST\n%%EOF').toString('base64');

function setup() {
  const { db } = openDb(':memory:');
  db.uploadsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'claims-test-'));
  const user = (e) => db.prepare('SELECT * FROM users WHERE email=?').get(e);
  const mk = (role, email) => { db.prepare('INSERT INTO users (name, email, password_hash, role) VALUES (?,?,?,?)').run(`TEST ${email}`, email, hashPassword('x'), role); return user(email); };
  const admin = user('admin'), acc = user('accounts'), cfo = user('cfo');
  const hr = mk('HR_MANAGER', 'test.hr'), mkt = mk('MARKETING', 'test.mkt'), wh = user('warehouse');
  const branch = db.prepare('SELECT id, branch_name FROM branches ORDER BY id LIMIT 1').get();
  // two head-office people (no branch) and one cashier at a branch
  const sara = ST.createStaff(db, admin, { staff_no: 'TH1', name: 'TEST Sara', job_title: 'Marketing officer', department: 'Head office', workplace: 'Head office' }).id;
  const omar = ST.createStaff(db, admin, { staff_no: 'TH2', name: 'TEST Omar', job_title: 'HR officer', department: 'Head office', workplace: 'Head office' }).id;
  const cashier = ST.createStaff(db, admin, { staff_no: 'TB1', name: 'TEST Cashier', job_title: 'Cashier', department: 'Restaurants', branch_id: branch.id }).id;
  H.saveProfile(db, hr, sara, { iban: 'SA0380000000608010167519', bank_name: 'TEST Bank' });
  const saraLogin = db.prepare('SELECT * FROM users WHERE id=?').get(H.linkLogin(db, hr, sara, {}).user_id); // an EMPLOYEE login linked to Sara
  const cat = db.prepare("SELECT id FROM expense_categories WHERE active=1 AND parent_id IS NULL ORDER BY sort_order, id LIMIT 1").get().id;
  db.prepare("INSERT INTO cost_centers (code, name, branch, active, created_at, updated_at) VALUES ('TCC1', 'TEST Marketing', NULL, 1, ?, ?)").run(S.now(), S.now());
  const cc = db.prepare("SELECT id FROM cost_centers WHERE code='TCC1'").get().id;
  const notes = (u) => db.prepare('SELECT title, body, link FROM notifications WHERE user_id=? ORDER BY id').all(u.id);
  const bal = (key) => { GL.sync(db); const a = db.prepare('SELECT id FROM gl_accounts WHERE sys_key=?').get(key); return a ? db.prepare('SELECT COALESCE(SUM(amount_h),0) s FROM gl_lines WHERE account_id=?').get(a.id).s : 0; };
  const entry = (source) => { GL.sync(db); return db.prepare('SELECT e.id, e.entry_date, e.memo FROM gl_entries e WHERE e.source=?').get(source); };
  const body = (x = {}) => ({ purchase_date: D, amount: '115.00', what: 'TEST printer paper', why: 'TEST ran out at head office', category_id: cat, photos: [JPEG], ...x });
  return { db, user, admin, acc, cfo, hr, mkt, wh, branch, sara, omar, cashier, saraLogin, cat, cc, notes, bal, entry, body };
}

test('who may record a purchase, and who the buyer is', () => {
  const x = setup();
  // branches, the warehouse and drivers do not buy from their own pocket
  assert.throws(() => EC.createClaim(x.db, x.wh, x.body({ staff_id: x.sara })), (e) => e.status === 403 && /head-office/.test(e.message));
  assert.throws(() => EC.options(x.db, x.wh), (e) => e.status === 403);
  // an employee login is its own person, and cannot claim for someone else
  const o = EC.options(x.db, x.saraLogin);
  assert.deepEqual([o.my_staff_id, o.pick_person, o.staff.map((s) => s.id)], [x.sara, false, [x.sara]]);
  const c1 = EC.createClaim(x.db, x.saraLogin, x.body());
  assert.deepEqual([c1.staff_id, c1.code, c1.stage, c1.photos], [x.sara, `EC-${T.slice(0, 4)}-0001`, 'WITH_ACCOUNTS', 1]);
  assert.throws(() => EC.createClaim(x.db, x.saraLogin, x.body({ staff_id: x.omar })), (e) => e.status === 403 && /own purchases/.test(e.message));
  // a role login names the person from the head-office list; a branch cashier is not on it
  const om = EC.options(x.db, x.mkt);
  assert.equal(om.pick_person, true);
  assert.deepEqual(om.staff.map((s) => s.id).sort(), [x.sara, x.omar].sort());
  assert.throws(() => EC.createClaim(x.db, x.mkt, x.body()), /Choose who paid/);
  assert.throws(() => EC.createClaim(x.db, x.mkt, x.body({ staff_id: x.cashier })), /head-office staff/);
  const c2 = EC.createClaim(x.db, x.mkt, x.body({ staff_id: x.omar, branch_id: x.branch.id, cost_center_id: x.cc, receipt_no: 'R-77' }));
  assert.deepEqual([c2.staff_name, c2.branch_name, c2.cc_code], ['TEST Omar', x.branch.branch_name, 'TCC1']);
  // the receipt is required, and so are what, why and the expense type
  assert.throws(() => EC.createClaim(x.db, x.mkt, x.body({ staff_id: x.omar, photos: [] })), /photo or a PDF/);
  assert.throws(() => EC.createClaim(x.db, x.mkt, x.body({ staff_id: x.omar, what: '' })), /what was bought/);
  assert.throws(() => EC.createClaim(x.db, x.mkt, x.body({ staff_id: x.omar, why: '' })), /why it was needed/);
  assert.throws(() => EC.createClaim(x.db, x.mkt, x.body({ staff_id: x.omar, category_id: '' })), /expense category/);
  assert.throws(() => EC.createClaim(x.db, x.mkt, x.body({ staff_id: x.omar, purchase_date: S.addDays(T, 1) })), /future/);
  assert.throws(() => EC.createClaim(x.db, x.mkt, x.body({ staff_id: x.omar, photos: ['data:image/jpeg;base64,AAAA'] })), /not a photo/);
  // each person sees their own; accounts see all and were told
  assert.deepEqual(EC.myClaims(x.db, x.saraLogin).claims.map((c) => c.id), [c1.id]);
  assert.deepEqual(EC.myClaims(x.db, x.mkt).claims.map((c) => c.id), [c2.id]);
  assert.equal(EC.listClaims(x.db, x.acc).length, 2);
  assert.throws(() => EC.getClaim(x.db, x.saraLogin, c2.id), (e) => e.status === 404);
  assert.equal(x.notes(x.acc).length, 2);
  assert.match(x.notes(x.acc)[0].title, /waiting for your check/);
  // the PDF of a receipt is a file too; the file is read back by those who may open the purchase
  const f = EC.addPhoto(x.db, x.saraLogin, c1.id, { data: PDF });
  assert.equal(EC.getPhoto(x.db, x.acc, f.id).mime, 'application/pdf');
  assert.throws(() => EC.getPhoto(x.db, x.mkt, f.id), (e) => e.status === 404);
});

test('VAT only on a tax invoice in the company name, with the seller VAT number', () => {
  const x = setup();
  const b = (extra) => x.body({ staff_id: x.omar, ...extra });
  assert.throws(() => EC.createClaim(x.db, x.mkt, b({ vat: '15' })), /tax invoice in the company's name/);
  assert.throws(() => EC.createClaim(x.db, x.mkt, b({ vat: '15', tax_invoice: 1 })), /seller's VAT number/);
  assert.throws(() => EC.createClaim(x.db, x.mkt, b({ vat: '15', tax_invoice: 1, shop_vat_no: '123' })), /15 digits/);
  assert.throws(() => EC.createClaim(x.db, x.mkt, b({ vat: '200', tax_invoice: 1, shop_vat_no: '300000000000003' })), /more than the amount/);
  const c = EC.createClaim(x.db, x.mkt, b({ vat: '15', tax_invoice: 1, shop_vat_no: '300000000000003' }));
  assert.deepEqual([c.vat_h, c.tax_invoice], [1500, 1]);
  // a plain receipt: the whole amount is the cost
  const p = EC.createClaim(x.db, x.mkt, b({}));
  assert.deepEqual([p.vat_h, p.tax_invoice], [0, 0]);
});

test('accounts check: return with a note, the employee corrects and resends, accept; a doubtful receipt needs a reason', () => {
  const x = setup();
  const c = EC.createClaim(x.db, x.saraLogin, x.body({ receipt_no: 'INV-5001', shop_name: 'TEST Stationery' }));
  assert.throws(() => EC.acceptClaim(x.db, x.cfo, c.id), (e) => e.status === 403);
  assert.throws(() => EC.returnClaim(x.db, x.acc, c.id, {}), /correct/);
  EC.returnClaim(x.db, x.acc, c.id, { note: 'TEST the amount on the receipt is 105, not 115' });
  let v = EC.getClaim(x.db, x.saraLogin, c.id);
  assert.deepEqual([v.stage, v.check_note, v.can_edit], ['RETURNED', 'TEST the amount on the receipt is 105, not 115', true]);
  assert.match(x.notes(x.saraLogin).at(-1).title, /needs a correction/);
  // the employee corrects it: it goes back to accounts
  EC.updateClaim(x.db, x.saraLogin, c.id, { amount: '105' });
  v = EC.getClaim(x.db, x.acc, c.id);
  assert.deepEqual([v.stage, v.amount_h], ['WITH_ACCOUNTS', 10500]);
  // the same receipt number a second time, by someone else: flagged, and accepted only with a reason
  const dup = EC.createClaim(x.db, x.mkt, x.body({ staff_id: x.omar, receipt_no: 'inv 5001', amount: '105' }));
  assert.equal(dup.duplicates.length, 1);
  assert.deepEqual(dup.duplicates[0], { kind: 'CLAIM', ref: c.code, who: 'TEST Sara', date: D, amount_h: 10500, reason: 'Same receipt number' });
  assert.match(x.notes(x.acc).at(-1).body, /already on record/);
  assert.equal(EC.listClaims(x.db, x.acc, { stage: 'WITH_ACCOUNTS' }).find((r) => r.id === dup.id).duplicates, 1);
  assert.throws(() => EC.acceptClaim(x.db, x.acc, dup.id), (e) => e.status === 409 && /already on record/.test(e.message));
  EC.acceptClaim(x.db, x.acc, dup.id, { note: 'TEST two different receipts with the same number, checked the photos' });
  // accounts may correct the expense type, cost centre, branch and VAT while accepting; the first one is accepted plainly
  assert.throws(() => EC.acceptClaim(x.db, x.acc, c.id), /already on record \(EC-\d+-0002\)/, 'the first one now has a twin too');
  const a = EC.acceptClaim(x.db, x.acc, c.id, { note: 'TEST checked', cost_center_id: x.cc, branch_id: 'HQ', vat: '13.70', tax_invoice: 1, shop_vat_no: '300000000000003' });
  assert.deepEqual([a.stage, a.cc_code, a.branch_id, a.vat_h], ['ACCEPTED', 'TCC1', null, 1370]);
  assert.match(x.notes(x.saraLogin).at(-1).title, /was accepted/);
  // the same receipt also paid from petty cash shows too
  const box = PC.saveBox(x.db, x.acc, null, { name: 'TEST box', float: '1000' });
  const cash = x.db.prepare("SELECT id FROM gl_accounts WHERE sys_key='CASH_HQ'").get()?.id || x.db.prepare("SELECT id FROM gl_accounts WHERE grp='CASH' AND active=1 AND sys_key NOT LIKE 'PETTY:%' ORDER BY id LIMIT 1").get().id;
  PC.addMove(x.db, x.acc, { kind: 'TOPUP', box_id: box.id, date: D, amount: '1000', account_id: cash });
  PC.addMove(x.db, x.acc, { kind: 'EXPENSE', box_id: box.id, date: D, amount: '50', description: 'TEST same receipt', category_id: x.cat, receipt_no: 'INV-5001' });
  assert.ok(EC.getClaim(x.db, x.acc, c.id).duplicates.some((d) => d.kind === 'PETTY'));
  // an employee cannot touch an accepted purchase; accounts can still cancel one that is not settled, with a reason
  assert.throws(() => EC.updateClaim(x.db, x.saraLogin, c.id, { amount: '1' }), (e) => e.status === 409);
  assert.throws(() => EC.cancelClaim(x.db, x.saraLogin, c.id, { reason: 'x' }), (e) => e.status === 403);
  assert.throws(() => EC.cancelClaim(x.db, x.acc, dup.id, {}), /why/);
  EC.cancelClaim(x.db, x.acc, dup.id, { reason: 'TEST paid from petty cash after all' });
  assert.equal(EC.getClaim(x.db, x.acc, dup.id).stage, 'CANCELLED');
  assert.ok(x.db.prepare("SELECT 1 FROM audit_log WHERE entity='ec_claim' AND entity_id=? AND action='CLAIM_CANCELLED'").get(dup.id));
});

test('settlement: accounts make it with the bank details from HR, the CFO approves and pays, the employee is told, the books follow', () => {
  const x = setup();
  const c1 = EC.createClaim(x.db, x.saraLogin, x.body({ amount: '115', vat: '15', tax_invoice: 1, shop_vat_no: '300000000000003', cost_center_id: x.cc }));
  const c2 = EC.createClaim(x.db, x.saraLogin, x.body({ amount: '40', what: 'TEST taxi to the branch', branch_id: x.branch.id, purchase_date: S.addDays(T, -1) }));
  const other = EC.createClaim(x.db, x.mkt, x.body({ staff_id: x.omar, amount: '20' }));
  assert.throws(() => EC.createSettlement(x.db, x.acc, { staff_id: x.sara }), /no accepted purchases/);
  for (const c of [c1, c2, other]) EC.acceptClaim(x.db, x.acc, c.id);
  assert.deepEqual(EC.overview(x.db, x.acc).to_settle.map((g) => [g.staff_id, g.count, g.total_h]), [[x.sara, 2, 15500], [x.omar, 1, 2000]]);
  assert.throws(() => EC.createSettlement(x.db, x.cfo, { staff_id: x.sara }), (e) => e.status === 403);
  assert.throws(() => EC.createSettlement(x.db, x.acc, { staff_id: x.sara, claim_ids: [c1.id, other.id] }), (e) => e.status === 409);
  const st = EC.createSettlement(x.db, x.acc, { staff_id: x.sara });
  assert.deepEqual([st.code, st.status, st.total_h, st.vat_h, st.pay_name, st.pay_bank_name, st.pay_iban, st.items.length], [`ES-${T.slice(0, 4)}-0001`, 'SUBMITTED', 15500, 1500, 'TEST Sara', 'TEST Bank', 'SA0380000000608010167519', 2]);
  assert.equal(EC.getClaim(x.db, x.saraLogin, c1.id).stage, 'WITH_CFO');
  assert.equal(EC.myClaims(x.db, x.saraLogin).owed_h, 15500);
  assert.match(x.notes(x.cfo).at(-1).title, /waiting for your approval/);
  assert.equal(x.notes(x.cfo).at(-1).link, `#/staff-claims/${st.id}`);
  // nothing is in the books until the CFO approves
  assert.equal(x.entry(`ECC:${c1.id}`), undefined);
  // the employee sees the settlement with the IBAN masked; the General Manager too
  assert.equal(EC.getSettlement(x.db, x.saraLogin, st.id).pay_iban, '…7519');
  assert.throws(() => EC.getSettlement(x.db, x.mkt, st.id), (e) => e.status === 404);
  // the CFO approves: each purchase is a cost at its place on its day, owed to the person; VAT only on the tax invoice
  assert.throws(() => EC.approveSettlement(x.db, x.acc, st.id), (e) => e.status === 403);
  assert.throws(() => EC.markPaid(x.db, x.cfo, st.id, { payment_ref: 'x', paid_from: 'y' }), /Approve the settlement first/);
  EC.approveSettlement(x.db, x.cfo, st.id);
  assert.equal(EC.getClaim(x.db, x.saraLogin, c1.id).stage, 'TO_PAY');
  assert.match(x.notes(x.saraLogin).at(-1).title, /was approved/);
  const e1 = x.entry(`ECC:${c1.id}`), e2 = x.entry(`ECC:${c2.id}`);
  assert.deepEqual([e1.entry_date, e2.entry_date], [D, S.addDays(T, -1)]);
  const lines = (eid) => x.db.prepare('SELECT l.amount_h, a.sys_key, l.branch_id, l.cost_center_id FROM gl_lines l JOIN gl_accounts a ON a.id=l.account_id WHERE l.entry_id=? ORDER BY l.amount_h DESC').all(eid);
  assert.deepEqual(lines(e1.id).map((l) => [l.amount_h, l.sys_key, l.cost_center_id]), [[10000, `EXPCAT:${x.cat}`, x.cc], [1500, 'VAT_INPUT', null], [-11500, 'STAFF_OWED', null]]);
  assert.deepEqual(lines(e2.id).map((l) => [l.amount_h, l.sys_key, l.branch_id]), [[4000, `EXPCAT:${x.cat}`, x.branch.id], [-4000, 'STAFF_OWED', null]]);
  assert.equal(x.bal('STAFF_OWED'), -15500);
  assert.equal(x.entry(`ECC:${other.id}`), undefined, 'a purchase not yet in an approved settlement is not in the books');
  // the CFO pays by hand: the person is told, the amount owed is cleared against the bank account
  assert.throws(() => EC.markPaid(x.db, x.cfo, st.id, { paid_date: T }), /transfer reference/);
  const paid = EC.markPaid(x.db, x.cfo, st.id, { paid_date: T, payment_ref: 'TEST-TRF-1', paid_from: 'TEST Main · TEST Bank' });
  assert.deepEqual([paid.status, paid.paid_date, paid.payment_ref], ['PAID', T, 'TEST-TRF-1']);
  assert.equal(EC.getClaim(x.db, x.saraLogin, c1.id).stage, 'PAID');
  assert.equal(EC.myClaims(x.db, x.saraLogin).paid_h, 15500);
  assert.match(x.notes(x.saraLogin).at(-1).title, /was paid/);
  assert.equal(x.entry(`ECP:${st.id}`).entry_date, T);
  assert.equal(x.bal('STAFF_OWED'), 0);
  // the history box of the settlement and of a purchase
  const HY = require('../src/history');
  assert.ok(HY.recordHistory(x.db, x.cfo, 'ec_settlement', st.id).lines.length >= 3);
  assert.ok(HY.recordHistory(x.db, x.saraLogin, 'ec_claim', c1.id).lines.length >= 2);
  assert.throws(() => HY.recordHistory(x.db, x.mkt, 'ec_claim', c1.id), (e) => e.status === 404 || e.status === 403);
});

test('settlement returned by the CFO frees the purchases; a cancelled one too; the bank line is matched and the match undone', () => {
  const x = setup();
  const c = EC.createClaim(x.db, x.saraLogin, x.body({ amount: '250' }));
  EC.acceptClaim(x.db, x.acc, c.id);
  const s1 = EC.createSettlement(x.db, x.acc, { staff_id: x.sara });
  assert.throws(() => EC.rejectSettlement(x.db, x.cfo, s1.id, {}), /why/);
  EC.rejectSettlement(x.db, x.cfo, s1.id, { reason: 'TEST wrong person' });
  assert.deepEqual([EC.getSettlement(x.db, x.acc, s1.id).status, EC.getClaim(x.db, x.acc, c.id).stage], ['REJECTED', 'ACCEPTED']);
  assert.match(x.notes(x.acc).at(-1).title, /returned by the CFO/);
  const s2 = EC.createSettlement(x.db, x.acc, { staff_id: x.sara });
  EC.cancelSettlement(x.db, x.acc, s2.id, { reason: 'TEST made twice' });
  assert.equal(EC.getClaim(x.db, x.acc, c.id).stage, 'ACCEPTED');
  // the bank statement shows the transfer: the CFO matches it, which marks the settlement paid with the bank's date and reference
  const s3 = EC.createSettlement(x.db, x.acc, { staff_id: x.sara });
  EC.approveSettlement(x.db, x.cfo, s3.id);
  const bank = BK.saveAccount(x.db, x.cfo, null, { name: 'TEST Main', bank_name: 'TEST Bank', last4: '1234' }).id;
  const line = BK.addLine(x.db, x.acc, { account_id: bank, txn_date: T, amount: '250', description: 'TEST TRANSFER TO SARA', reference: 'TRF-9', direction: 'DEBIT' }).id;
  const wrong = BK.addLine(x.db, x.acc, { account_id: bank, txn_date: T, amount: '251', description: 'TEST OTHER', direction: 'DEBIT' }).id;
  const v = EC.getSettlement(x.db, x.cfo, s3.id);
  assert.deepEqual(v.bank_candidates.map((l) => l.id), [line], 'only a line of exactly the amount is offered');
  assert.throws(() => EC.matchBankLine(x.db, x.acc, s3.id, { line_id: line }), (e) => e.status === 403, 'paying is the CFO step');
  assert.throws(() => EC.matchBankLine(x.db, x.cfo, s3.id, { line_id: wrong }), /exactly its amount/);
  const m = EC.matchBankLine(x.db, x.cfo, s3.id, { line_id: line });
  assert.deepEqual([m.status, m.paid_date, m.payment_ref, m.bank_line_code], ['PAID', T, 'TRF-9', BK.getLine(x.db, x.acc, line).code]);
  // the bank line is taken: the statement page shows the settlement, and nothing else can be matched to it
  const l = BK.getLine(x.db, x.acc, line);
  assert.deepEqual([l.booked_kind, l.settlement.code, l.rest_h], ['REQUEST', s3.code, 0]);
  assert.throws(() => BK.matchRequest(x.db, x.cfo, line, { pr_id: 1 }), /already matched/);
  // the books: owed to staff cleared against that bank account, and the sync of the books is happy
  const e = x.entry(`ECP:${s3.id}`);
  const accts = x.db.prepare('SELECT a.sys_key, l.amount_h FROM gl_lines l JOIN gl_accounts a ON a.id=l.account_id WHERE l.entry_id=? ORDER BY l.amount_h DESC').all(e.id);
  assert.deepEqual(accts.map((l) => [l.sys_key, l.amount_h]), [['STAFF_OWED', 25000], [`BANK:${bank}`, -25000]]);
  // undoing the tie keeps the settlement paid
  assert.throws(() => EC.undoBankMatch(x.db, x.acc, s3.id, {}), /why/);
  EC.undoBankMatch(x.db, x.acc, s3.id, { reason: 'TEST wrong line' });
  const after = EC.getSettlement(x.db, x.acc, s3.id);
  assert.deepEqual([after.status, after.bank_line_id, after.bank_candidates.length], ['PAID', null, 1]);
  assert.equal(BK.getLine(x.db, x.acc, line).booked_kind, null);
  // accounts can tie a paid settlement to its line
  EC.matchBankLine(x.db, x.acc, s3.id, { line_id: line });
  assert.equal(EC.getSettlement(x.db, x.acc, s3.id).bank_line_code, l.code);
});

test('the AI reading of a receipt is open to head-office logins and uses the receipts switch', () => {
  const x = setup();
  const AI = require('../src/ai');
  assert.equal(AI.available(x.db, x.saraLogin).claims, false, 'AI off: no button');
  AI.setClient({ messages: { create: async () => ({ content: [{ type: 'text', text: '{}' }], usage: {} }) } }, 'test');
  AI.setSettings(x.db, x.admin, { enabled: true });
  assert.equal(AI.available(x.db, x.saraLogin).claims, true);
  assert.equal(AI.available(x.db, x.wh).claims, false);
  AI.setSettings(x.db, x.admin, { receipts_enabled: false });
  assert.equal(AI.available(x.db, x.saraLogin).claims, false, 'the same switch as receipts for accounts');
});

test('a bank line pays a person back once: not booked again, and never a transfer between our own accounts', () => {
  const x = setup(), BL = require('../src/banklinks');
  const c = EC.createClaim(x.db, x.saraLogin, x.body({ amount: '250' }));
  EC.acceptClaim(x.db, x.acc, c.id);
  const s = EC.createSettlement(x.db, x.acc, { staff_id: x.sara });
  EC.approveSettlement(x.db, x.cfo, s.id);
  const acct = (name, last4) => BK.saveAccount(x.db, x.cfo, null, { name, bank_name: 'TEST Bank', last4 }).id, a = acct('TEST Main', '1234'), b = acct('TEST Other', '5678');
  let n = 0; const add = (account_id, direction) => BK.addLine(x.db, x.acc, { account_id, txn_date: T, amount: '250', description: `TEST ${direction}`, reference: `TESTREF${++n}`, direction }).id;
  const moved = add(a, 'DEBIT'), arrived = add(b, 'CREDIT'), paid = add(a, 'DEBIT');
  BL.pairByHand(x.db, x.acc, { out_line_id: moved, in_line_id: arrived });
  assert.deepEqual(EC.getSettlement(x.db, x.cfo, s.id).bank_candidates.map((l) => l.id), [paid], 'the transfer is not offered');
  assert.throws(() => EC.matchBankLine(x.db, x.cfo, s.id, { line_id: moved }), /transfer between our own accounts/);
  EC.matchBankLine(x.db, x.cfo, s.id, { line_id: paid });
  assert.equal(x.bal(`BANK:${a}`), -50000, 'the transfer and the settlement, once each');
  assert.throws(() => GL.unbookLine(x.db, x.acc, paid), (e) => e.status === 409 && /Undo the match on the settlement/.test(e.message));
  assert.equal(x.bal(`BANK:${a}`), -50000);
});

test('nobody checks their own purchase: an accountant’s goes to another accountant or the CFO, the CFO’s to the administrator', () => {
  const x = setup(), db = x.db;
  const acc2 = (() => { db.prepare("INSERT INTO users (name, email, password_hash, role) VALUES ('TEST acc2','test.acc2',?,'ACCOUNTANT')").run(hashPassword('x')); return x.user('test.acc2'); })();
  const own = /another person must check it/, last = (u) => x.notes(u).at(-1)?.title;
  // recorded from the accountant's own login
  const a = EC.createClaim(db, x.acc, x.body({ staff_id: x.omar }));
  assert.throws(() => EC.acceptClaim(db, x.acc, a.id), (e) => e.status === 403 && own.test(e.message));
  assert.throws(() => EC.returnClaim(db, x.acc, a.id, { note: 'TEST' }), own);
  assert.match(last(acc2), new RegExp(a.code)); assert.match(last(x.cfo), new RegExp(a.code), 'the CFO is asked too');
  const row = (u) => EC.listClaims(db, u).find((c) => c.id === a.id).can_check;
  assert.deepEqual([row(x.acc), row(acc2), row(x.cfo), row(x.admin)], [false, true, true, false]);
  EC.acceptClaim(db, x.cfo, a.id);
  // accepted: its owner cannot raise the amount afterwards, another accountant can still correct it
  assert.throws(() => EC.updateClaim(db, x.acc, a.id, { amount: '900' }), /no longer be changed/);
  assert.equal(EC.getClaim(db, x.acc, a.id).can_edit, false);
  assert.equal(EC.updateClaim(db, acc2, a.id, { amount: '116' }).amount_h, 11600);
  // paid by the accountant, recorded by someone else: still the accountant's own, once HR linked the login
  H.linkLogin(db, x.hr, x.omar, { user_id: x.acc.id });
  const b = EC.createClaim(db, x.mkt, x.body({ staff_id: x.omar, amount: '40', receipt_no: 'TEST-B1' }));
  assert.throws(() => EC.acceptClaim(db, x.acc, b.id), own);
  EC.acceptClaim(db, acc2, b.id);
  // an ordinary purchase: accounts only, not the CFO; its settlement is the CFO's, not the administrator's
  const c = EC.createClaim(db, x.saraLogin, x.body({ amount: '55' }));
  assert.throws(() => EC.acceptClaim(db, x.cfo, c.id), /Only accounts/);
  EC.acceptClaim(db, x.acc, c.id);
  const sc = EC.createSettlement(db, x.acc, { staff_id: x.sara });
  assert.throws(() => EC.approveSettlement(db, x.admin, sc.id), /Only the CFO/);
  assert.throws(() => EC.rejectSettlement(db, x.admin, sc.id, { reason: 'TEST' }), /Only the CFO/);
  assert.equal(EC.getSettlement(db, x.cfo, sc.id).waits_admin, false);
  EC.approveSettlement(db, x.cfo, sc.id);
  // the CFO's own, recorded from the CFO's login for a person whose login is not linked
  const mona = ST.createStaff(db, x.admin, { staff_no: 'TH3', name: 'TEST Mona', job_title: 'CFO', department: 'Head office', workplace: 'Head office' }).id;
  const d = EC.createClaim(db, x.cfo, x.body({ staff_id: mona, amount: '700' }));
  EC.acceptClaim(db, x.acc, d.id);
  const s = EC.createSettlement(db, x.acc, { staff_id: mona });
  assert.match(last(x.admin), new RegExp(`${s.code} is waiting for your approval`));
  assert.doesNotMatch(last(x.cfo) || '', new RegExp(s.code));
  assert.throws(() => EC.approveSettlement(db, x.cfo, s.id), (e) => e.status === 403 && /administrator approves it/.test(e.message));
  assert.throws(() => EC.rejectSettlement(db, x.cfo, s.id, { reason: 'TEST' }), /administrator approves it/);
  const view = (u) => { const v = EC.getSettlement(db, u, s.id); return [v.waits_admin, v.can.approve, v.can.reject, v.can.pay]; };
  assert.deepEqual([view(x.cfo), view(x.admin)], [[true, false, false, false], [true, true, true, false]]);
  assert.deepEqual([EC.overview(db, x.admin).counts.to_decide, EC.overview(db, x.cfo).counts.to_decide], [1, 0]);
  assert.equal(EC.myClaims(db, x.cfo).claims.find((k) => k.id === d.id).waits_admin, true);
  EC.approveSettlement(db, x.admin, s.id);
  assert.match(last(x.cfo), /ready to be paid/);
  assert.throws(() => EC.markPaid(db, x.admin, s.id, { payment_ref: 'T1', paid_from: 'TEST Bank' }), /Only the CFO/);
  assert.equal(EC.markPaid(db, x.cfo, s.id, { payment_ref: 'T1', paid_from: 'TEST Bank' }).status, 'PAID');
  // the administrator's own purchase stays with the CFO
  const omer = ST.createStaff(db, x.admin, { staff_no: 'TH4', name: 'TEST Omer', job_title: 'IT', department: 'Head office', workplace: 'Head office' }).id;
  const e = EC.createClaim(db, x.admin, x.body({ staff_id: omer, amount: '80' }));
  EC.acceptClaim(db, x.acc, e.id);
  const se = EC.createSettlement(db, x.acc, { staff_id: omer });
  assert.throws(() => EC.approveSettlement(db, x.admin, se.id), /Only the CFO/);
  assert.equal(EC.approveSettlement(db, x.cfo, se.id).status, 'APPROVED');
});

test('a purchase nobody could approve is refused at the start, not left waiting', () => {
  const x = setup(), db = x.db, nobody = /nobody is left to approve it/;
  const add = (role, email) => { db.prepare('INSERT INTO users (name, email, password_hash, role) VALUES (?,?,?,?)').run(`TEST ${email}`, email, hashPassword('x'), role); return x.user(email); };
  const count = () => db.prepare('SELECT COUNT(*) n FROM ec_claims').get().n;
  const mona = ST.createStaff(db, x.admin, { staff_no: 'TH3', name: 'TEST Mona', job_title: 'CFO', department: 'Head office', workplace: 'Head office' }).id;
  H.linkLogin(db, x.hr, mona, { user_id: x.cfo.id });
  // one CFO, one administrator: the administrator records it for the CFO, so neither could approve it
  assert.throws(() => EC.createClaim(db, x.admin, x.body({ staff_id: mona })), (e) => e.status === 409 && nobody.test(e.message));
  // the only accountant records it for the CFO: nobody could check it
  assert.throws(() => EC.createClaim(db, x.acc, x.body({ staff_id: mona })), nobody);
  assert.equal(count(), 0, 'nothing is kept');
  EC.createClaim(db, x.cfo, x.body());                       // the CFO's own login, and anyone else, still can
  EC.createClaim(db, x.mkt, x.body({ staff_id: mona, amount: '20' }));
  // with a second accountant and a second administrator both are fine
  add('ACCOUNTANT', 'test.acc2'); const adm2 = add('ADMIN', 'test.adm2');
  EC.createClaim(db, x.acc, x.body({ staff_id: mona, amount: '30' }));
  EC.createClaim(db, x.admin, x.body({ staff_id: mona, amount: '40' }));
  db.prepare('UPDATE users SET active=0 WHERE id=?').run(adm2.id);
  // one person's purchases, one recorded by the CFO and one by the administrator: each alone, not together
  const a = EC.createClaim(db, x.cfo, x.body({ staff_id: x.omar, amount: '50' })), b = EC.createClaim(db, x.admin, x.body({ staff_id: x.omar, amount: '60' }));
  EC.acceptClaim(db, x.acc, a.id); EC.acceptClaim(db, x.acc, b.id);
  assert.throws(() => EC.createSettlement(db, x.acc, { staff_id: x.omar }), /separate settlements/);
  const sa = EC.createSettlement(db, x.acc, { staff_id: x.omar, claim_ids: [a.id] }), sb = EC.createSettlement(db, x.acc, { staff_id: x.omar, claim_ids: [b.id] });
  EC.approveSettlement(db, x.admin, sa.id); EC.approveSettlement(db, x.cfo, sb.id);
});
