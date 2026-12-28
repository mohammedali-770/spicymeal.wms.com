'use strict';
// Money, pay and approval records nothing in the app deletes: the database refuses it too, so a mistake in the code or a
// statement run by hand cannot erase one. They are cancelled, refused or reversed instead, with the reason kept.
const KEEP = {
  payment_requests: 'payment requests', change_requests: 'requests to the CFO', supplier_receipts: 'supplier deliveries',
  supplier_opening_invoices: 'opening invoices', purchase_orders: 'purchase orders', bank_closings: 'bank closings', periods: 'month closings',
  branch_transfers: 'branch transfers', branch_counts: 'branch counts', card_settlements: 'card settlements', loc_invoices: 'delivery company invoices',
  moy_transfers: 'online payment transfers', driver_pay_sheets: 'driver pay sheets', pos_invoices: 'till invoices', zatca_docs: 'tax invoices', pos_tax_docs: 'tax invoices',
  hr_payruns: 'payrolls', hr_payrun_items: 'additions and deductions', hr_settlements: 'final settlements', hr_advances: 'salary advances',
  hr_requests: 'staff requests', hr_letters: 'letters',
};
const keep = Object.entries(KEEP).map(([table, what]) => `CREATE TRIGGER IF NOT EXISTS keep_${table} BEFORE DELETE ON ${table} BEGIN SELECT RAISE(ABORT, '${what} are never deleted'); END;`);
const closed = (day) => `EXISTS (SELECT 1 FROM periods WHERE month=substr(${day},1,7) AND locked=1)`;
const SQL = `
${keep.join('\n')}
-- the lines of a payroll are worked out again only while it is a draft
CREATE TRIGGER IF NOT EXISTS keep_hr_payrun_lines BEFORE DELETE ON hr_payrun_lines WHEN EXISTS (SELECT 1 FROM hr_payruns r WHERE r.id=OLD.run_id AND r.status<>'DRAFT')
BEGIN SELECT RAISE(ABORT, 'the lines of a payroll that was sent on are never deleted'); END;
-- branch cash and bank deposits are taken back only while their month is open
CREATE TRIGGER IF NOT EXISTS keep_cash_handovers BEFORE DELETE ON cash_handovers WHEN ${closed('OLD.received_on')}
BEGIN SELECT RAISE(ABORT, 'branch cash in a closed month is never deleted'); END;
CREATE TRIGGER IF NOT EXISTS keep_cash_deposits BEFORE DELETE ON cash_deposits WHEN ${closed('OLD.deposit_date')}
BEGIN SELECT RAISE(ABORT, 'bank deposits in a closed month are never deleted'); END;
`;
module.exports = { SQL, KEEP };
