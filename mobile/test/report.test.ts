import { test } from 'node:test';
import assert from 'node:assert/strict';
import { adjustAmount, barHeights, deliveriesOf, driverStaff, dashTiles, daysBefore, riyadhClock, delta, dtBranch, dtBranchChoices, dtNum, dtPct, dtSigned, dtTab, lostPoints, readDriversFile, reportRoute, scoreTone, waitingRows, type Dashboard, type ScoreRow } from '../src/lib/report-core.ts';
import { booksRoute } from '../src/lib/books-core.ts';
import { finStockRoute } from '../src/lib/finstock-core.ts';
import { stockRoute } from '../src/lib/stock-core.ts';
import { prodRoute } from '../src/lib/prod-core.ts';

test('report links open natively for the right roles', () => {
  assert.deepEqual(reportRoute('#/dashboard', 'ADMIN'), { pathname: '/reports', params: {} });
  assert.equal(reportRoute('#/dashboard', 'CFO')?.pathname, '/reports');
  assert.equal(reportRoute('#/dashboard', 'ACCOUNTANT'), null);
  assert.deepEqual(reportRoute('#/scorecard?from=2026-12-01&to=2026-12-20', 'ACCOUNTANT'), { pathname: '/reports/scorecard', params: { from: '2026-12-01', to: '2026-12-20' } });
  assert.equal(reportRoute('#/scorecard', 'BRANCH'), null);
  assert.deepEqual(reportRoute('#/delivery-drivers?tab=range&branch=LW-1', 'CFO'), { pathname: '/reports/drivers', params: { tab: 'range', branch: 'LW-1' } });
  assert.equal(reportRoute('#/delivery-drivers', 'ACCOUNTANT'), null);
  for (const h of ['#/dashboard', '#/scorecard', '#/delivery-drivers'])
    for (const r of ['ADMIN', 'CFO', 'ACCOUNTANT']) for (const f of [stockRoute, booksRoute, finStockRoute, prodRoute]) assert.equal(f(h, r), null, `${h} ${r}`);
});

test('dashboard: change against last month, tiles and what is waiting', () => {
  assert.equal(delta(120, 0, 'up'), null);
  assert.deepEqual(delta(120, 100, 'up'), { pct: 20, good: true });
  assert.deepEqual(delta(120, 100, 'down'), { pct: 20, good: false });
  assert.deepEqual(delta(80, 100, 'down'), { pct: -20, good: true });
  const z = { issued_h: 0, purchases_h: 0, written_off_h: 0, branch_waste_h: 0, maintenance_h: 0, orders: 0 };
  const d = { now: { ...z, issued_h: 150000 }, before: { ...z, issued_h: 100000 }, stock_value_h: 5000, owed_h: 900, overdue_h: 100,
    waiting: { purchase_orders: 2, payments_owner: 0, payments_cfo: 1, branch_orders: 4, maintenance_open: 0 } } as unknown as Dashboard;
  const cfo = dashTiles(d, 'CFO'), adm = dashTiles(d, 'ADMIN');
  assert.equal(cfo[0].value, '1,500.00');
  assert.deepEqual(cfo[0].delta, { pct: 50, good: true });
  assert.equal(cfo[1].delta, 'none');
  assert.equal(cfo[0].href, '#/summary');
  assert.equal(adm[0].href, '#/scorecard');
  assert.equal(cfo.find((x) => x.key === 'owed')?.hot, true);
  assert.equal(adm.find((x) => x.key === 'owed')?.href, '');
  assert.deepEqual(waitingRows(d).map((x) => x[0]), [2, 0, 1, 4, 0]);
  assert.deepEqual(barHeights([0, 50, 100]), [0, 0.5, 1]);
  assert.deepEqual(barHeights([0, 0]), [0, 0]);
});

test('scorecard: tone and points lost', () => {
  assert.equal(scoreTone(90), 'ok');
  assert.equal(scoreTone(70), 'warn');
  assert.equal(scoreTone(40), 'bad');
  assert.equal(scoreTone(null), 'plain');
  assert.deepEqual(lostPoints({ lost: { waste: 4, differences: 0, no_count: 20 } } as ScoreRow), [['Waste', 4], ['No stock count', 20]]);
  assert.deepEqual(lostPoints({ lost: { waste: 0, differences: 0, no_count: 0, stock_use: 5 } } as ScoreRow), [['Stock use above expected', 5]]);
  assert.equal(daysBefore('2026-12-22', 29), '2026-11-23');
});

test('delivery drivers: tabs, numbers, branch names and files', () => {
  assert.equal(dtTab('hourly'), 'hourly');
  assert.equal(dtTab('nope'), 'day');
  assert.equal(dtTab(undefined), 'day');
  assert.equal(dtNum(null), '—');
  assert.equal(dtNum(1234), '1,234');
  assert.equal(dtPct(0.4567), '45.7%');
  assert.equal(dtSigned(-3), '-3');
  assert.equal(dtSigned(4), '+4');
  const names = { 'LW-B': { name_en: 'Jish', name_ar: 'الجش' }, 'LW-A': { name_en: 'Alsaif', name_ar: null }, 'LW-X': { name_en: 'Spare', name_ar: null, ignored: true } };
  assert.equal(dtBranch(names, 'LW-B', 'ar'), 'الجش');
  assert.equal(dtBranch(names, 'LW-A', 'ar'), 'Alsaif');
  assert.equal(dtBranch(names, 'LW-Z', 'en'), 'LW-Z');
  assert.deepEqual(dtBranchChoices(names, 'en').map((x) => x.value), ['LW-A', 'LW-B']);
  assert.deepEqual(readDriversFile('{"format":"spicymeal.lwdrivers.v1","retrievals":[]}'), { format: 'spicymeal.lwdrivers.v1', retrievals: [] });
  assert.throws(() => readDriversFile('not json'), /not a delivery-driver file/);
  assert.throws(() => readDriversFile('3'), /not a delivery-driver file/);
});

test('driver report: collection times in Riyadh time', () => {
  assert.equal(riyadhClock('2026-12-22T21:05:00Z'), '00:05');
  assert.equal(riyadhClock('2026-12-22T09:30:00.000Z'), '12:30');
  assert.equal(riyadhClock(null), '—');
});

test('driver pay: the tab, the amount sent and who a driver can be linked to', () => {
  assert.equal(dtTab('pay'), 'pay');
  assert.equal(adjustAmount('-', ' 50 '), '-50');
  assert.equal(adjustAmount('+', '50.5'), '50.5');
  assert.equal(deliveriesOf([{ lw_branch: 'A', driver_name: 'x', n: 3 }, { lw_branch: 'B', driver_name: 'x', n: 4 }]), 7);
  const staff = [{ id: 1, staff_no: 'T-1', name: 'TEST One' }], left = { id: 9, name: 'TEST Driver', staff_id: 5, staff_no: 'T-5', staff_name: 'TEST Left', rate_h: 500 };
  assert.deepEqual(driverStaff({ staff }).map((x) => x.id), [1]);
  assert.deepEqual(driverStaff({ staff }, left).map((x) => x.id), [5, 1]);
  assert.deepEqual(driverStaff({ staff }, { ...left, staff_id: 1 }).map((x) => x.id), [1]);
});
