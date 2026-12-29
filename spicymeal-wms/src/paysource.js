'use strict';
// Where HR money was paid from (audit rules MO-11 and PA-5 of 28 Dec 2026): a bank account for a transfer, a petty cash
// box for cash. The choice is required once the company has one; a database without any bank account (or box) keeps the
// old posting to the clearing account (or head office cash), so nothing already recorded changes.
const S = require('./services');
const { bad, id } = S;

const activeBanks = (db) => db.prepare('SELECT id, name, bank_name, last4 FROM bank_accounts WHERE active=1 ORDER BY name').all();
const activeBoxes = (db) => db.prepare('SELECT id, name FROM pc_boxes WHERE active=1 ORDER BY name').all();

function paidFrom(db, body, method) {
  if (method === 'CASH') {
    const boxes = activeBoxes(db).map((b) => b.id);
    if (!boxes.length) return { bank_account_id: null, box_id: null };
    const box = body.box_id ? id(body.box_id, 'petty cash box') : null;
    if (!box || !boxes.includes(box)) throw bad('Choose the petty cash box the cash came from');
    return { bank_account_id: null, box_id: box };
  }
  const banks = activeBanks(db).map((b) => b.id);
  if (!banks.length) return { bank_account_id: null, box_id: null };
  const bank = body.bank_account_id ? id(body.bank_account_id, 'bank account') : null;
  if (!bank || !banks.includes(bank)) throw bad('Choose the bank account the money was paid from');
  return { bank_account_id: bank, box_id: null };
}
// For the forms: what can be chosen.
const paySources = (db) => ({ banks: activeBanks(db), boxes: activeBoxes(db) });

module.exports = { paidFrom, paySources };
