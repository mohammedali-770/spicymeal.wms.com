import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  adminTiles, amountIn, bankLabel, cashTiles, chosenSum, countCheck, cutoff, financeTiles, hrTiles, officeOf, sarText, type FinanceHome, type HrHome,
} from '../src/lib/office-core.ts';

const fin = (x: Partial<FinanceHome> = {}): FinanceHome => ({
  month: '2026-12', today: '2026-12-22', requests_waiting: 2, requests_to_pay: 0, overdue_h: 1234500, overdue_count: 3, due_week_h: 0, over_budget: 0, waiting_owner: 0,
  change_requests: 0, bank_to_match: 0, reminders: 0, month_value_h: 100, month_wh_h: 60, month_fac_h: 40, invoices_to_check: 4, invoices_ready: 1, maint_bills_ready: 1,
  maint_bills_to_check: 0, to_pay_h: 0, paid_this_month_h: 0, items_without_cost: 5, last_closed: '2026-11', top_branches: [], ...x,
});
const month = (ym: string) => `M${ym}`;

test('which overview each role gets', () => {
  assert.equal(officeOf('ADMIN'), 'admin');
  assert.equal(officeOf('ACCOUNTANT'), 'finance');
  assert.equal(officeOf('CFO'), 'finance');
  assert.equal(officeOf('HR_MANAGER'), 'hr');
  assert.equal(officeOf('BRANCH'), null);
});

test('administrator: tiles go red when something waits, and the order cut-off', () => {
  const t = adminTiles({ po_pending: 2, payments_waiting: 0, transfers_waiting: 3, users: 30, waiting_password: 1, branches: 16, items: 400, settings: { cutoff_time: '16:00', cutoff_days: 1 } });
  assert.deepEqual(t.map((x) => [x.key, x.value, x.hot]), [['po', '2', true], ['pay', '0', false], ['tr', '3', true], ['users', '30', false], ['pw', '1', true], ['branches', '16', false], ['items', '400', false]]);
  assert.equal(t[1].href, '#/requests?status=APPROVED');
  assert.equal(t[2].href, '#/branch-stock?tab=transfers', 'stock requests open the office Branch Stock transfers tab');
  assert.deepEqual(cutoff({ cutoff_time: '16:00', cutoff_days: 1 }), { time: '16:00', phrase: 'The day before delivery' });
  assert.deepEqual(cutoff({ cutoff_time: null, cutoff_days: 1 }), { time: null, phrase: 'No cut-off' });
});

test('accounts and CFO: the website tiles, in its order, with its conditions', () => {
  const acc = financeTiles(fin(), false, month).map((x) => x.key);
  assert.deepEqual(acc, ['overdue', 'week', 'month', 'wh', 'fac', 'inv', 'ready', 'mbills', 'forcfo', 'open', 'paid', 'nocost', 'closed']);
  const cfo = financeTiles(fin({ bank_to_match: 3, change_requests: 1 }), true, month);
  assert.deepEqual(cfo.map((x) => x.key).slice(0, 5), ['waiting', 'topay', 'overdue', 'week', 'change']);
  assert.equal(cfo.find((x) => x.key === 'change')!.hot, true);
  assert.equal(cfo.find((x) => x.key === 'bank')!.value, '3');
  assert.equal(cfo.find((x) => x.key === 'overdue')!.value, '12,345.00');
  assert.equal(cfo.find((x) => x.key === 'overdue')!.hot, true);
  assert.equal(cfo.find((x) => x.key === 'nocost')!.hot, false); // only accounts fix cost prices
  assert.equal(financeTiles(fin(), false, month).find((x) => x.key === 'nocost')!.hot, true);
  assert.equal(cfo.find((x) => x.key === 'closed')!.value, 'M2026-11');
  assert.equal(cfo.find((x) => x.key === 'month')!.href, '#/summary?from=2026-12-01&to=2026-12-22');
  assert.equal(financeTiles(fin(), false, month).find((x) => x.key === 'ready')!.value, '2');
  assert.equal(sarText(null), '—');
  assert.equal(sarText(-0.4), '0.00', 'a rounding crumb is not shown as minus zero');
});

test('HR: the board, what waits and the last payroll', () => {
  const h: HrHome = { today: '2026-12-22', board: { in: 40, late: 3, absent: 1, not_in_yet: 5, leave: 2 }, waiting: [{ kind: 'LEAVE', n: 2 }, { kind: 'FIX', n: 1 }],
    team_waiting: 0, expiring: 0, phones: 2, docs_to_check: 0, headcount: { active: 120, saudization_pct: 18 }, last_run: { id: 9, month: '2026-11', status: 'CHECKED', net_h: 1 } };
  const t = hrTiles(h, true, month);
  assert.deepEqual(t.map((x) => x.key), ['in', 'late', 'notin', 'leave', 'hrwait', 'exp', 'phones', 'active', 'saudi', 'run']);
  assert.equal(t.find((x) => x.key === 'notin')!.value, '6');
  assert.equal(t.find((x) => x.key === 'hrwait')!.value, '3');
  assert.equal(t.find((x) => x.key === 'saudi')!.value, '18%');
  assert.deepEqual(t.find((x) => x.key === 'run'), { key: 'run', value: 'M2026-11', phrase: 'With the CFO', href: '#/hr/payroll/9', hot: false });
  // a manager who is not HR sees only what waits for them
  assert.deepEqual(hrTiles({ today: '2026-12-22', team_waiting: 2 }, false, month).map((x) => [x.key, x.hot]), [['team', true]]);
  // people who left still holding cashier custody
  assert.deepEqual(hrTiles({ today: '2026-12-22', custody_left: 2 }, true, month).find((x) => x.key === 'custody'), { key: 'custody', value: '2', phrase: 'Left and still hold custody', href: '#/hr/custody', hot: true });
});

test('cash: totals, what is ticked, and counted against reported', () => {
  const t = cashTiles({ waiting_h: 50000, held_h: 0, short_h: -1500, over_h: 0, deposited_h: 120000 });
  assert.deepEqual(t.map((x) => [x.value, x.hot]), [['500.00', true], ['0.00', false], ['15.00', true], ['1,200.00', false]]);
  const list = [{ id: 'a', h: 100 }, { id: 'b', h: 250 }, { id: 'c', h: 5 }];
  assert.equal(chosenSum(list, new Set(['a', 'c']), (x) => x.id, (x) => x.h), 105);
  assert.equal(amountIn('1,234.5'), 123450);
  assert.equal(amountIn('12.345'), null);
  assert.equal(amountIn('abc'), null);
  assert.deepEqual(countCheck('500', 50000), { h: 50000, diff: 0, needsNote: false });
  assert.deepEqual(countCheck('485', 50000), { h: 48500, diff: -1500, needsNote: true });
  assert.deepEqual(countCheck('', 50000), { h: null, diff: null, needsNote: false });
  assert.equal(bankLabel({ name: 'Main', bank_name: 'Al Rajhi', last4: '1234' }), 'Main · Al Rajhi · ••1234');
  assert.equal(bankLabel({ name: 'Main', bank_name: null, last4: null }), 'Main');
});
