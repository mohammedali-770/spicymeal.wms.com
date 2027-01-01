'use strict';
// Transfers between our own bank accounts, card machine settlements on the statement, SADAD lines and the GR fees. All data is made up and marked TEST.
const test = require('node:test');
const assert = require('node:assert/strict');
const { openDb } = require('../src/db');
const { hashPassword } = require('../src/crypto');
const B = require('../src/bank');
const BL = require('../src/banklinks');
const GL = require('../src/ledger');
const M = require('../src/moneyin');
const CM = require('../src/cardmachines');
const GOV = require('../src/gov');

function setup() {
  const { db } = openDb(':memory:');
  const user = (email) => db.prepare('SELECT * FROM users WHERE email=?').get(email);
  const cfo = user('cfo'), acc = user('accounts'), admin = user('admin');
  const a21 = B.saveAccount(db, cfo, null, { name: 'TEST 21 cards', bank_name: 'TEST bank', last4: '0021' }).id;
  const a14 = B.saveAccount(db, cfo, null, { name: 'TEST 14 main', bank_name: 'TEST bank', last4: '0014' }).id;
  const a45 = B.saveAccount(db, cfo, null, { name: 'TEST 45 government', bank_name: 'TEST bank', last4: '0045' }).id;
  let n = 0;
  const line = (account_id, txn_date, amount, description, direction = 'CREDIT', reference = `TESTREF${++n}`) => B.addLine(db, acc, { account_id, txn_date, amount: String(amount), description, direction, reference }).id;
  const row = (db2, lineId) => B.getLine(db2, acc, lineId);
  const bal = (key) => { GL.sync(db); return db.prepare('SELECT COALESCE(SUM(amount_h),0) s FROM gl_lines WHERE account_id=?').get(GL.accountFor(db, key)).s; };
  return { db, cfo, acc, admin, user, a21, a14, a45, line, row, bal };
}
const dmy = (d) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;
const OWN = (ref) => `Own Account Transfer -ANB ${ref} `;

test('transfers between our accounts: paired by the bank reference after an import, one entry in the books, both lines finished', () => {
  const { db, cfo, acc, a21, a14, line, row, bal } = setup();
  const out = line(a21, '2026-10-03', 700000, OWN('TBC2612030035431'), 'DEBIT');
  const other = line(a14, '2026-10-03', 700000, 'Incoming Transfer-SARIE at Arab National Bank . Remitter: TEST someone else');   // same amount, same day, not a transfer
  assert.equal(BL.linkTransfers(db, acc), 0, 'a credit that does not carry the reference and does not say transfer is left alone');
  // the statement of the other account arrives, with the same reference
  const res = B.importStatement(db, acc, { account_id: a14, file_name: 'TEST 14.xlsx', options: { amount_mode: 'SEPARATE' }, confirm: true,
    rows: [{ row_number: 2, date: dmy('2026-10-03'), description: OWN('TBC2612030035431'), credit: '700000.00', reference: 'SD9438116' }, { row_number: 3, date: dmy('2026-10-03'), description: 'TEST cash deposit', credit: '500.00', reference: 'DC1' }] });
  assert.equal(res.transfers, 1, 'the import pairs the transfer it completes');
  const inn = db.prepare('SELECT id FROM bank_lines WHERE reference=?').get('SD9438116').id;
  const t = BL.transferOf(db, out);
  assert.deepEqual([t.how, t.side, t.other.id, t.amount_h], ['REFERENCE', 'OUT', inn, 70000000]);
  assert.deepEqual([row(db, out).status, row(db, inn).status, row(db, other).status], ['TRANSFER', 'TRANSFER', 'MONEY_IN']);
  assert.equal(row(db, out).available_h, 0);
  assert.equal(B.listLines(db, acc, { account_id: a21, view: 'TRANSFER' }).rows.length, 1);
  assert.deepEqual([B.listLines(db, acc, { account_id: a21 }).totals.to_match, B.toMatchCount(db)], [0, 0], 'nothing waits to be matched');
  // the books: money moved from 21 to 14, once
  assert.deepEqual([bal(`BANK:${a21}`), bal(`BANK:${a14}`)], [-70000000, 70000000]);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM gl_entries WHERE source=?").get(`BT:${t.id}`).n, 1);
  // nothing else can be done with either side
  assert.throws(() => B.setAside(db, acc, out, { reason: 'TEST' }), /transfer between our own accounts/);
  assert.throws(() => GL.bookLine(db, acc, inn, { kind: 'ACCOUNT', account_id: GL.accountFor(db, 'OTHER_EXPENSE') }), /transfer between our own accounts/);
  assert.throws(() => B.voidLine(db, cfo, out, { reason: 'TEST' }), /pairing/);
  assert.ok(!GL.unbookedLines(db, acc, {}).lines.some((l) => l.id === out || l.id === inn), 'Bank Lines to Book does not list them');
  assert.ok(!M.view(db, acc, { month: '2026-10' }).open.rows.some((l) => l.id === inn), 'Money Received does not offer the credit as sales money');
  // the month of account 21 can close: its only line is finished
  B.closeMonth(db, cfo, { account_id: a21, month: '2026-10' });
  assert.throws(() => BL.undoTransfer(db, acc, t.id, { reason: 'TEST wrong' }), /closed/);
  B.reopenMonth(db, cfo, { account_id: a21, month: '2026-10', reason: 'TEST' });
  assert.throws(() => BL.undoTransfer(db, acc, t.id, {}), /why/);
  BL.undoTransfer(db, acc, t.id, { reason: 'TEST not the same money' });
  assert.deepEqual([row(db, out).status, row(db, inn).status, bal(`BANK:${a14}`)], ['UNMATCHED', 'MONEY_IN', 0]);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM bank_transfers').get().n, 1, 'undone, not deleted');
  assert.throws(() => db.prepare('DELETE FROM bank_transfers').run(), /never deleted/);
});

test('transfers between our accounts: by amount and day only when both lines say transfer and one fits; otherwise suggested and paired by hand', () => {
  const { db, cfo, acc, admin, a21, a14, a45, line, row } = setup();
  // the reference is only on one side: the words and the amount decide
  const out = line(a14, '2026-12-08', 15000, 'Internal Accounts Transfer - ANB TBC2612080229059', 'DEBIT');
  const inn = line(a45, '2026-12-08', 15000, 'Own Account Transfer -ANB');
  assert.equal(BL.linkTransfers(db), 1);
  assert.equal(BL.transferOf(db, out).how, 'AMOUNT');
  // two credits fit: nobody chooses by itself
  const out2 = line(a21, '2026-12-14', 300000, OWN('TBC2612140484409'), 'DEBIT', 'SDX1');
  const c1 = line(a14, '2026-12-14', 300000, 'Own Account Transfer -ANB', 'CREDIT', 'SDX2');
  const c2 = line(a45, '2026-12-15', 300000, 'Own Account Transfer -ANB', 'CREDIT', 'SDX3');
  assert.equal(BL.linkTransfers(db), 0);
  const sug = row(db, out2).suggestions.filter((s) => s.kind === 'TRANSFER');
  assert.deepEqual(sug.map((s) => s.line_id), [c1, c2], 'both are suggested, the nearer day first');
  assert.ok(sug[0].reasons.includes('Same amount') && sug[0].reasons.includes('The bank calls both a transfer'));
  // a credit side sees the debit too
  assert.equal(row(db, c1).suggestions.find((s) => s.kind === 'TRANSFER').line_id, out2);
  assert.throws(() => BL.pairByHand(db, admin, { out_line_id: out2, in_line_id: c1 }), /Accounts access/);
  assert.throws(() => BL.pairByHand(db, acc, { out_line_id: c1, in_line_id: out2 }), /money out of one account/);
  assert.throws(() => BL.pairByHand(db, acc, { out_line_id: out2, in_line_id: inn }), /already matched, booked, set aside or paired/);
  const h = BL.pairByHand(db, acc, { out_line_id: out2, in_line_id: c1 });
  assert.deepEqual([BL.transferOf(db, c1).how, BL.transferOf(db, c1).other.id, row(db, c2).status], ['HAND', out2, 'MONEY_IN']);
  const list = BL.listTransfers(db, acc, {});
  assert.deepEqual([list.rows.length, list.total_h, list.rows[0].id], [2, 31500000, h.id]);
  // a set-aside line, or a line in a different amount, is never paired
  const o3 = line(a14, '2026-12-20', 50, 'Own Account Transfer -ANB TBC9', 'DEBIT');
  B.setAside(db, acc, o3, { reason: 'TEST' });
  line(a45, '2026-12-20', 50, 'Own Account Transfer -ANB TBC9');
  line(a45, '2026-12-20', 51, 'Own Account Transfer -ANB TBC8');
  assert.equal(BL.linkTransfers(db), 0);
  assert.throws(() => BL.listTransfers(db, db.prepare("SELECT * FROM users WHERE email='jish'").get(), {}), /Accounts access/);
  void cfo;
});

const POS = (terminal, ddmmyy, gross, fee, vat, tx) => ({
  credit: `POS MD_117864418_SPICY MEAL 301128594742_${terminal}_${ddmmyy} Mada_${vat}_${fee}_TX_${tx}`,
  fee: `POS MD_MR_FEE_117864418 301128594742_${terminal}_${ddmmyy} Mada_${gross}_TX_${tx}`,
  vat: `POS MD_VAT_117864418 301128594742_${terminal}_${ddmmyy} Mada_${gross}_TX_${tx}`,
});
const anb = (t, date, time, amount, n = 1) => [t, date, time, '000123', 'SPAN/mada', String(n), amount, '0', '0', amount, String(n), amount, '0', '0', amount, 'TOTAL AGREED'].map(String);
const ANB_HEAD = ['Terminal', 'Reconciliation Date', 'Reconciliation Time', 'STAN', 'Card Name', 'Ter. Debit', 'Ter. Total Debit', 'Ter. Credit', 'Ter. Total Credit', 'Ter. Total Debit Credit', 'Host Debit', 'Host Total Debit', 'Host Credit', 'Host Total Credit', 'Host Total Debit Credit', 'Status'];

test('card machines on the statement: the three lines of a machine day go together and against the report of the business day before', () => {
  const { db, cfo, acc, a21, line } = setup();
  const p = BL.internal.readPos({ description: 'POS MD_117864418_SPICY MEAL 301128594742_64336089_011226 Mada_1.93_12.97_TX_43', direction: 'CREDIT', amount_h: 162100 });
  assert.deepEqual([p.kind, p.terminal, p.day, p.gross_h, p.tx, p.says_fee_h, p.says_vat_h, p.scheme], ['CREDIT', '64336089', '2026-12-01', 162100, 43, 1297, 193, 'Mada']);
  const f = BL.internal.readPos({ description: 'POS MD_MR_FEE_117864418 301128594742_64336089_011226 Mada_1621_TX_43', direction: 'DEBIT', amount_h: 1297 });
  assert.deepEqual([f.kind, f.gross_h, f.tx, f.day], ['FEE', 162100, 43, '2026-12-01']);
  assert.equal(BL.internal.readPos({ description: 'Own Account Transfer -ANB TBC2612030035431', direction: 'DEBIT', amount_h: 1 }), null);
  // the report: machine 64336089 settled twice in the business day of 30 Nov (one at 18:03, one after midnight), 64333452 once; 64335100 settled but its money is not on the statement
  CM.importReport(db, acc, { confirm: true, rows: [ANB_HEAD, anb('64336089', '30/11/2026', '18:03:04', 814, 18), anb('64336089', '01/12/2026', '02:37:12', 807, 25), anb('64333452', '01/12/2026', '01:00:00', 645, 5),
    anb('64335100', '01/12/2026', '01:30:00', 500, 3), anb('64338205', '01/12/2026', '01:40:00', 100, 1)] });
  const ok = POS('64336089', '011226', 1621, 12.97, 1.93, 43);
  line(a21, '2026-12-01', 1621, ok.credit); line(a21, '2026-12-01', 12.97, ok.fee, 'DEBIT'); line(a21, '2026-12-01', 1.93, ok.vat, 'DEBIT');
  const noFee = POS('64333452', '011226', 645, 5.16, 0.77, 5);
  line(a21, '2026-12-01', 645, noFee.credit);
  const orphan = POS('64334887', '011226', 300, 2.4, 0.36, 2);    // the bank took a fee, the settlement is not on the statement
  line(a21, '2026-12-01', 2.4, orphan.fee, 'DEBIT'); line(a21, '2026-12-01', 0.36, orphan.vat, 'DEBIT');
  const differs = POS('64338205', '011226', 120, 0.96, 0.14, 1);   // the report says 100
  line(a21, '2026-12-01', 120, differs.credit); line(a21, '2026-12-01', 0.96, differs.fee, 'DEBIT'); line(a21, '2026-12-01', 0.14, differs.vat, 'DEBIT');
  line(a21, '2026-12-01', 700000, OWN('TBC1'), 'DEBIT');          // not a card line
  const o = BL.cardCheck(db, acc, { from: '2026-12-01', to: '2026-12-01' });
  const by = Object.fromEntries(o.rows.map((r) => [r.terminal_no, r]));
  assert.deepEqual([by['64336089'].ok, by['64336089'].credit_h, by['64336089'].fee_h, by['64336089'].vat_h, by['64336089'].net_h, by['64336089'].report_h, by['64336089'].report_settlements, by['64336089'].fee_bp, by['64336089'].business_date],
    [true, 162100, 1297, 193, 160610, 162100, 2, 80, '2026-11-30']);
  assert.deepEqual(by['64333452'].problems, ['NO_FEE', 'NO_VAT']);
  assert.deepEqual([by['64334887'].problems, by['64334887'].credit_h, by['64334887'].fee_h], [['NO_CREDIT'], 0, 240]);
  assert.deepEqual([by['64338205'].problems, by['64338205'].report_h], [['REPORT_DIFFERS'], 10000]);
  assert.deepEqual(o.missing.map((m) => [m.terminal_no, m.day, m.report_h]), [['64335100', '2026-12-01', 50000]], 'a settlement in the report with no money on the statement');
  assert.deepEqual([o.totals.settlements, o.totals.gross_h, o.totals.fee_h, o.totals.vat_h, o.totals.problems, o.totals.missing], [3, 238600, 1633, 243, 3, 1]);
  assert.deepEqual(o.machines.map((m) => [m.terminal_no, m.gross_h, m.fee_h]).sort(), [['64333452', 64500, 0], ['64334887', 0, 240], ['64336089', 162100, 1297], ['64338205', 12000, 96]].sort());
  // a repeated line the CFO let in is pointed out
  B.importStatement(db, cfo, { account_id: a21, file_name: 'TEST again.xlsx', options: { amount_mode: 'SEPARATE' }, confirm: true, override_reason: 'TEST the bank really paid twice',
    rows: [{ row_number: 2, date: dmy('2026-12-01'), description: ok.credit, credit: '1621.00', reference: 'TESTREF1', decision: 'keep' }] });
  assert.ok(BL.cardCheck(db, acc, { from: '2026-12-01', to: '2026-12-01' }).rows.find((r) => r.terminal_no === '64336089').problems.includes('DOUBLE'));
  // a month with no statement yet: nothing in the report is "missing" from a statement that has not come
  const m = BL.cardCheck(db, acc, { month: '2026-12' });
  assert.deepEqual([m.from, m.to, m.invoice], ['2026-12-01', '2026-12-31', null]);
  // the provider's fee invoice for the month, typed in and compared
  assert.throws(() => BL.saveFeeInvoice(db, acc, { month: '2026-12', fee: 'abc' }), /number/);
  BL.saveFeeInvoice(db, acc, { month: '2026-12', fee: '16.33', vat: '2.45', number: 'TEST-INV-1' });
  const inv = BL.cardCheck(db, acc, { month: '2026-12' }).invoice;
  assert.deepEqual([inv.fee_h, inv.vat_h, inv.number], [1633, 245, 'TEST-INV-1']);
  BL.saveFeeInvoice(db, acc, { month: '2026-12', fee: '', vat: '' });
  assert.equal(BL.cardCheck(db, acc, { month: '2026-12' }).invoice, null);
  assert.equal(BL.cardCheck(db, acc, { from: '2027-01-01', to: '2027-01-02' }).rows.length, 0);
  assert.throws(() => BL.cardCheck(db, db.prepare("SELECT * FROM users WHERE email='jish'").get(), {}), /Accounts access/);
  const { db: empty } = openDb(':memory:');
  assert.equal(BL.cardCheck(empty, empty.prepare("SELECT * FROM users WHERE email='accounts'").get(), {}).empty, true);
});

test('ANB card machine rules: one click adds the three rules once and books the lines; a SADAD line is tied to the GR fee it paid', () => {
  const { db, cfo, acc, admin, a21, a45, line, row, bal } = setup();
  const p = POS('64336089', '011226', 1621, 12.97, 1.93, 43);
  line(a21, '2026-12-01', 1621, p.credit); line(a21, '2026-12-01', 12.97, p.fee, 'DEBIT'); line(a21, '2026-12-01', 1.93, p.vat, 'DEBIT');
  assert.throws(() => GL.addAnbRules(db, admin), /accounts or the CFO/);
  assert.deepEqual(GL.addAnbRules(db, acc), { added: 3, booked: 3 });
  assert.deepEqual(GL.addAnbRules(db, acc), { added: 0, booked: 0 });
  assert.deepEqual([bal('BANK_CHARGES'), bal('VAT_INPUT'), bal('LW_CARDS'), bal(`BANK:${a21}`)], [1297, 193, -162100, 160610]);
  // SADAD: GR recorded the fee, the bank line of the same amount suggests it; accounts tie them and the fee is posted as paid from that account
  db.prepare('INSERT INTO users (name, email, password_hash, role) VALUES (?,?,?,?)').run('TEST gr', 'test.gr', hashPassword('x'), 'GR_OFFICER');
  const gr = db.prepare("SELECT * FROM users WHERE email='test.gr'").get();
  const cat = GOV.feeCategories(db)[0].id;
  const fee = GOV.addFee(db, gr, { amount: '60', category_id: cat, fee_date: '2026-12-01', description: 'TEST Balady licence', receipt_no: '143218799539' });
  const l = line(a45, '2026-12-01', 60, 'SADAD Payment at ARAB NATIONAL BANK, E-BUSINESS PLUS, Biller:7CO. Subscriber:143218799539. Currency :SAR Reference:SD1898077 / 1574340527', 'DEBIT');
  line(a45, '2026-12-03', 60, 'SADAD Balady Corporate 140680373937 1574907649', 'DEBIT');
  const s = row(db, l).suggestions.find((x) => x.kind === 'GOV_FEE');
  assert.deepEqual([s.fee_id, s.matchable, s.reasons], [fee.id, true, ['Same amount', 'Same date', 'SADAD number', 'A SADAD payment']]);
  assert.deepEqual(B.getLine(db, cfo, l).suggestions.find((x) => x.kind === 'GOV_FEE').why, 'Only accounts post a fee to the books');
  assert.throws(() => BL.matchFee(db, cfo, l, { fee_id: fee.id }), /Only accounts/);
  BL.matchFee(db, acc, l, { fee_id: fee.id });
  const f = db.prepare('SELECT status, account_id FROM gr_fees WHERE id=?').get(fee.id);
  assert.deepEqual([f.status, f.account_id, row(db, l).status, row(db, l).booked_kind], ['POSTED', GL.accountFor(db, `BANK:${a45}`), 'ASIDE', 'IGNORE']);
  assert.equal(bal(`BANK:${a45}`), -6000);
  assert.throws(() => BL.matchFee(db, acc, l, { fee_id: fee.id }), /already matched, booked/);
  assert.ok(!row(db, db.prepare("SELECT id FROM bank_lines WHERE description LIKE 'SADAD Balady%'").get().id).suggestions.some((x) => x.kind === 'GOV_FEE'), 'a posted fee is not offered again');
});

test('the bank’s fee invoice: rows of text become day lines, card fees apart from other charges, and the month is compared day by day', () => {
  const rows = ['TAX INVOICE', 'Invoice Issue Date', 'Seller Name Arab National Bank 2026-12-09', 'Invoice Number', '28022195 0100010', 'VAT Number 300000313900003', 'BUYER DESCRIPTION', 'VAT Number',
    'PVT/RASD/Wage Protection', 'Structure File Uploads', 'Standard', '1 2026-10-04 2026-10-04 10.00 SAR 0 SAR 10.00 SAR 1 10.00 SAR 15% 1.50 SAR 11.50 SAR', 'Rated',
    'RECONSS_CON', 'Standard', '3 2026-11-01 2026-11-01 527.87 SAR 0 SAR 527.87 SAR 1 527.87 SAR 15% 79.18 SAR 607.05 SAR', 'Rated', 'RECONSS_CON',
    'RECONSS_CON 4 2026-11-02 2026-11-02 405.07 SAR 0 SAR 405.07 SAR 1 405.07 SAR 15% 60.76 SAR 465.83 SAR',     // pdf.js can put the description on the same row
    'Transaction Fees', '5 2026-11-02 2026-11-02 4.00 SAR 0 SAR 4.00 SAR 3 12.00 SAR 15% 1.80 SAR 13.80 SAR', 'TOTAL VAT 2,253.56 SAR'];
  const r = BL.readFeeInvoice(rows);
  assert.deepEqual([r.number, r.issue_date, r.buyer_vat, r.problems], ['28022195', '2026-12-09', null, []]);
  assert.deepEqual(r.lines.map((l) => [l.day, l.description, l.kind, l.net_h, l.vat_h]), [['2026-10-04', 'Structure File Uploads', 'OTHER', 1000, 150], ['2026-11-01', 'RECONSS_CON', 'CARD', 52787, 7918], ['2026-11-02', 'RECONSS_CON', 'CARD', 40507, 6076], ['2026-11-02', 'Transaction Fees', 'OTHER', 1200, 180]]);
  assert.equal(BL.readFeeInvoice(['nothing here']).problems.length, 1);
  const { db, acc, cfo, a21, line } = setup();
  const p1 = POS('64336089', '011126', 1000, 5.27, 0.79, 10), p2 = POS('64336089', '021126', 1000, 4.00, 0.60, 9), p3 = POS('64336089', '031126', 1000, 3.00, 0.45, 8);
  for (const p of [p1, p2, p3]) { const d = `2026-11-0${p === p1 ? 1 : p === p2 ? 2 : 3}`; line(a21, d, 1000, p.credit); line(a21, d, p === p1 ? 5.27 : p === p2 ? 4 : 3, p.fee, 'DEBIT'); line(a21, d, p === p1 ? 0.79 : p === p2 ? 0.6 : 0.45, p.vat, 'DEBIT'); }
  const first = BL.saveFeeInvoice(db, acc, { month: '2026-11', rows });
  assert.deepEqual([first.saved, first.invoice.fee_h, first.invoice.vat_h, first.invoice.other_h, first.invoice.lines.length, first.invoice.elsewhere], [false, 93294, 13994, 1200, 3, 1], 'nothing saved before confirm; the October line is left out');
  assert.throws(() => BL.saveFeeInvoice(db, acc, { month: '2026-12', rows, confirm: true }), /dated 2026-10|dated 2026-11/);
  BL.saveFeeInvoice(db, acc, { month: '2026-11', rows, confirm: true });
  const o = BL.cardCheck(db, cfo, { month: '2026-11' }), c = o.invoice.compare;
  assert.deepEqual([c.bank_fee_h, c.bank_vat_h, c.diff_h, c.diff_vat_h, c.different], [1227, 184, 93294 - 1227, 13994 - 184, 3]);
  assert.deepEqual(c.days.map((d) => [d.day, d.state, d.diff_h]), [['2026-11-01', 'DIFFERS', 52787 - 527], ['2026-11-02', 'DIFFERS', 40507 - 400], ['2026-11-03', 'NOT_INVOICED', -300]]);
  assert.throws(() => BL.saveFeeInvoice(db, cfo, { month: '2026-11', rows: ['x'], confirm: true }), /No invoice lines/);
});

test('a government fee line taken back out of the books frees the fee too: the money is counted once', () => {
  const { db, acc, a45, line, row, bal } = setup();
  db.prepare("INSERT INTO users (name, email, password_hash, role) VALUES ('TEST GR two','test.gr2',?,'GR_OFFICER')").run(hashPassword('x'));
  const fee = GOV.addFee(db, db.prepare("SELECT * FROM users WHERE email='test.gr2'").get(), { amount: '60', category_id: GOV.feeCategories(db)[0].id, fee_date: '2026-12-01', description: 'TEST licence' });
  const l = line(a45, '2026-12-01', 60, 'SADAD Payment TEST', 'DEBIT');
  BL.matchFee(db, acc, l, { fee_id: fee.id });
  assert.equal(bal(`BANK:${a45}`), -6000);
  GL.unbookLine(db, acc, l);
  assert.equal(db.prepare('SELECT status FROM gr_fees WHERE id=?').get(fee.id).status, 'RECORDED');
  assert.equal(bal(`BANK:${a45}`), 0);
  assert.ok(row(db, l).suggestions.some((s) => s.kind === 'GOV_FEE' && s.fee_id === fee.id), 'it can be matched again');
  BL.matchFee(db, acc, l, { fee_id: fee.id });
  assert.equal(bal(`BANK:${a45}`), -6000);
});
