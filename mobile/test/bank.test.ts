import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bankRoute, findLayout, layoutOf, modeFor, statementRows, sugText, type Suggestion } from '../src/lib/bank-core.ts';

const sheet = [['Al Rajhi statement'], ['Date', 'Narrative', 'Debit', 'Credit', 'Ref', 'Balance'], ['03/12/2026', 'BANK CHARGES', '25.00', '', '', '1000'], ['', '', '', '', '', ''], ['04/12/2026', 'SADAD', '2875.50', '', 'SD-2002', '']];

test('the amount layout follows the columns found', () => {
  assert.equal(modeFor({ debit: 2, credit: '' }), 'SEPARATE');
  assert.equal(modeFor({ amount: 2, type: 3 }), 'TYPE');
  assert.equal(modeFor({ amount: 2, type: '' }), 'SIGNED');
  assert.equal(modeFor({}), 'SEPARATE');
});

test('statement rows are taken from under the headings, only the columns the layout uses', () => {
  const r = statementRows(sheet, 1, { date: 0, description: 1, debit: 2, credit: 3, reference: 4, balance: 5, amount: '' }, 'SEPARATE');
  assert.equal(r.problem, undefined);
  assert.deepEqual(r.rows, [
    { row_number: 3, date: '03/12/2026', description: 'BANK CHARGES', debit: '25.00', credit: '', reference: '', balance: '1000' },
    { row_number: 5, date: '04/12/2026', description: 'SADAD', debit: '2875.50', credit: '', reference: 'SD-2002', balance: '' },
  ]);
});

test('the import says what is missing before anything is sent', () => {
  assert.equal(statementRows(sheet, 1, { date: '', description: 1, debit: 2 }, 'SEPARATE').problem, 'Choose the column for the date');
  assert.equal(statementRows(sheet, 1, { date: 0, description: 1 }, 'SEPARATE').problem, 'Choose the column for the amount');
  assert.equal(statementRows(sheet, 1, { date: 0, description: 1, amount: 2 }, 'TYPE').problem, 'Choose the column that says debit or credit');
  assert.equal(statementRows(sheet, 1, { date: 0, debit: 2 }, 'SEPARATE').problem, 'Choose the column for the description');
  assert.equal(statementRows(sheet, 1, { date: 0, description: 0, debit: 2 }, 'SEPARATE').problem, 'Each column can be used only once');
  assert.equal(statementRows(sheet, 4, { date: 0, description: 1, debit: 2 }, 'SEPARATE').problem, 'The file has no rows to import');
});

test('the layout kept from the last import is found again by its headings', () => {
  const lay = layoutOf({ name: 'Sheet1', rows: sheet }, 1, { date: 0, description: 1, debit: 2, credit: 3 }, 'SEPARATE', 'DEBIT', 'DMY');
  assert.deepEqual(lay.headings, { date: 'Date', description: 'Narrative', debit: 'Debit', credit: 'Credit' });
  const moved = [['x'], ['y'], ['Credit', 'Debit', 'narrative', 'DATE'], ['1', '', 'a', '01/01/2026']];
  const f = findLayout(lay as never, [{ name: 'Other', rows: moved }], 0);
  assert.equal(f?.header, 2);
  assert.deepEqual([f?.map.date, f?.map.description, f?.map.debit, f?.map.credit, f?.map.amount], [3, 2, 1, 0, '']);
  assert.equal(f?.order, 'DMY');
  assert.equal(findLayout(lay as never, [{ name: 'S', rows: [['Date', 'Amount']] }], 0), null);
  assert.equal(findLayout(null, [{ name: 'S', rows: sheet }], 0), null);
});

test('a suggestion reads as the website shows it', () => {
  assert.deepEqual(sugText({ kind: 'REQUEST', number: 'PR-1', supplier_name: 'Almarai', payee: 'Almarai' } as Suggestion), { code: 'PR-1', what: 'Supplier payment', who: 'Almarai', when: 'approved' });
  assert.deepEqual(sugText({ kind: 'TRANSFER', code: 'BL-2', description: 'Own Account Transfer', account_name: 'TEST 14', direction: 'CREDIT' } as Suggestion), { code: 'BL-2', what: 'Own Account Transfer', who: 'TEST 14', when: 'arrived' });
  assert.deepEqual(sugText({ kind: 'GOV_FEE', code: 'GRF-1', category: 'Licences', description: 'Balady', branch_name: null } as Suggestion), { code: 'GRF-1', what: 'Licences: Balady', who: '', when: 'paid' });
  assert.equal(sugText({ kind: 'DUE', code: 'DP-9', name: 'Rent', payee: 'Owner' } as Suggestion).when, 'due');
  assert.equal(sugText({ kind: 'INVOICE', number: 'INV-2', einvoice_no: 'E7', customer_name: 'X' } as Suggestion).what, 'e-invoice E7');
});

test('website bank addresses open the native screens for the right people', () => {
  assert.deepEqual(bankRoute('#/bank?account_id=1&view=ALL', 'ACCOUNTANT'), { pathname: '/bank', params: { account_id: '1', view: 'ALL' } });
  assert.deepEqual(bankRoute('#/bank/lines/4', 'CFO'), { pathname: '/bank/line/[id]', params: { id: '4' } });
  assert.deepEqual(bankRoute('#/bank/import?account_id=1', 'CFO'), { pathname: '/bank/import', params: { account_id: '1' } });
  assert.deepEqual(bankRoute('#/bank/import', 'ADMIN'), { pathname: '/bank', params: {} });
  assert.deepEqual(bankRoute('#/bank/imports/2', 'ADMIN'), { pathname: '/bank/imports', params: { id: '2' } });
  assert.deepEqual(bankRoute('#/bank/reconciliation?month=2026-11', 'CFO'), { pathname: '/bank/reconcile', params: { month: '2026-11' } });
  assert.deepEqual(bankRoute('#/bank/accounts', 'CFO'), { pathname: '/bank/accounts' });
  assert.equal(bankRoute('#/bank', 'BRANCH'), null);
  assert.equal(bankRoute('#/bank-book', 'CFO'), null);
});
