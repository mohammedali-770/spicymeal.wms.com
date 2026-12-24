import assert from 'node:assert/strict';
import { test } from 'node:test';
import { acctLabel, addDays, defaultTab, firstDue, ibanSpaced, overdue, payRoute, prActions, prState, requestTotal, termsText, waitOwner } from '../src/lib/pay-core.ts';

const pr = (status: string, needs_owner = 0, owner_approved_at: string | null = null) => ({ status, needs_owner, owner_approved_at });

test('each person lands on the requests that wait for them', () => {
  assert.equal(defaultTab('CFO'), 'SUBMITTED');
  assert.equal(defaultTab('ADMIN'), 'APPROVED');
  assert.equal(defaultTab('ACCOUNTANT'), '');
});

test('a payment above the limit waits for the administrator after the CFO', () => {
  assert.equal(waitOwner(pr('APPROVED', 1)), true);
  assert.equal(waitOwner(pr('APPROVED', 1, '2026-12-20T10:00:00Z')), false);
  assert.equal(waitOwner(pr('APPROVED', 0)), false);
  assert.equal(waitOwner(pr('SUBMITTED', 1)), false);
});

test('who may do what on a request, as on the website', () => {
  assert.deepEqual(prActions(pr('SUBMITTED'), 'CFO'), { approve: true, ownerApprove: false, paid: false, reject: true, cancel: false });
  assert.deepEqual(prActions(pr('APPROVED'), 'CFO'), { approve: false, ownerApprove: false, paid: true, reject: true, cancel: false });
  // above the limit: the CFO can neither pay nor return it; only the administrator acts
  assert.deepEqual(prActions(pr('APPROVED', 1), 'CFO'), { approve: false, ownerApprove: false, paid: false, reject: false, cancel: false });
  assert.deepEqual(prActions(pr('APPROVED', 1), 'ADMIN'), { approve: false, ownerApprove: true, paid: false, reject: true, cancel: false });
  assert.deepEqual(prActions(pr('APPROVED', 1, '2026-12-20T10:00:00Z'), 'CFO').paid, true);
  assert.deepEqual(prActions(pr('SUBMITTED'), 'ACCOUNTANT'), { approve: false, ownerApprove: false, paid: false, reject: false, cancel: true });
  assert.equal(Object.values(prActions(pr('PAID'), 'CFO')).some(Boolean), false);
  assert.equal(Object.values(prActions(pr('SUBMITTED'), 'ADMIN')).some(Boolean), false);
});

test('VAT on a new request is rounded the way the server rounds it', () => {
  assert.deepEqual(requestTotal([10000, 2333], 1500, true), { sub: 12333, vat: 1850, total: 14183 });
  assert.deepEqual(requestTotal([10000], 1500, false), { sub: 10000, vat: 0, total: 10000 });
  assert.deepEqual(requestTotal([], 1500, true), { sub: 0, vat: 0, total: 0 });
  // invoices owed from before the books started already include VAT
  assert.deepEqual(requestTotal([10000], 1500, true, 0, 115000), { sub: 125000, vat: 1500, total: 126500 });
  assert.deepEqual(requestTotal([], 1500, true, 0, 115000), { sub: 115000, vat: 0, total: 115000 });
  // goods returned come off before VAT; equipment has its VAT already
  assert.deepEqual(requestTotal([100000], 1500, true, 40000, 11500), { sub: 71500, vat: 9000, total: 80500 });
});

test('overdue only while it is still to be paid', () => {
  assert.equal(overdue({ due_date: '2026-12-01', status: 'SUBMITTED' }, '2026-12-22'), true);
  assert.equal(overdue({ due_date: '2026-12-01', status: 'PAID' }, '2026-12-22'), false);
  assert.equal(overdue({ due_date: '2026-12-22', status: 'APPROVED' }, '2026-12-22'), false);
  assert.equal(overdue({ due_date: null, status: 'APPROVED' }, '2026-12-22'), false);
});

test('small helpers', () => {
  assert.equal(addDays('2026-12-22', 30), '2027-01-21');
  assert.equal(ibanSpaced('SA0380000000608010167519'), 'SA03 8000 0000 6080 1016 7519');
  assert.equal(acctLabel({ bank: 'Al Rajhi Bank', iban: 'SA03' }), 'Al Rajhi Bank · SA03');
  assert.equal(acctLabel({ bank: null, iban: 'SA03' }), 'SA03');
  assert.deepEqual(prState('PAID')[0], 'Paid');
  assert.deepEqual(prState('ODD'), ['ODD', 'plain']);
});

test('website links open the native payment screens for the right people', () => {
  assert.deepEqual(payRoute('#/requests?status=SUBMITTED', 'CFO'), { pathname: '/pay', params: { status: 'SUBMITTED' } });
  assert.deepEqual(payRoute('#/requests/12', 'ADMIN'), { pathname: '/pay/request/[id]', params: { id: '12' } });
  assert.deepEqual(payRoute('#/requests/new?supplier_id=4', 'ACCOUNTANT'), { pathname: '/pay/new', params: { supplier_id: '4' } });
  assert.equal(payRoute('#/requests/new', 'CFO'), null);
  assert.deepEqual(payRoute('#/opening-balances', 'CFO'), { pathname: '/pay/opening' });
  assert.equal(payRoute('#/opening-balances', 'ADMIN'), null);
  assert.deepEqual(payRoute('#/supplier-accounts/7', 'CFO'), { pathname: '/pay/supplier/[id]', params: { id: '7' } });
  assert.deepEqual(payRoute('#/supplier-accounts', 'ADMIN'), { pathname: '/pay/suppliers', params: {} });
  assert.deepEqual(payRoute('#/payables', 'ACCOUNTANT'), { pathname: '/pay/payables' });
  assert.equal(payRoute('#/payables', 'ADMIN'), null);
  assert.equal(payRoute('#/requests', 'BRANCH'), null);
  assert.equal(payRoute('#/recurring', 'CFO'), null); // still the website until the next part of this step
});

test('payment terms in days or on a day of the next month', () => {
  assert.deepEqual(termsText({ payment_terms_days: 0 }), ['{n} days', { n: 0 }]);
  assert.deepEqual(termsText({ payment_terms_day: 20 }), ['Day {n} of the next month', { n: 20 }]);
  assert.equal(termsText({ payment_terms_day: 1 })?.[0], 'Start of the next month');
  assert.equal(termsText({}), null);
  assert.equal(firstDue(['2027-02-20', null, '2027-01-20']), '2027-01-20');
  assert.equal(firstDue([]), '');
});
