import assert from 'node:assert/strict';
import test from 'node:test';
import { diffTone, itemName, posFilter, posOfficeRoute, posQuery, posTabs, reportCsv, type PosReport } from '../src/lib/posoffice-core.ts';

test('office POS: website links open the native screens for the office roles only', () => {
  assert.deepEqual(posOfficeRoute('#/pos', 'ACCOUNTANT'), { pathname: '/posoffice', params: {} });
  assert.deepEqual(posOfficeRoute('#/pos?tab=report&from=2026-12-01&to=2026-12-07&branch_id=3&x=1', 'CFO'),
    { pathname: '/posoffice/report', params: { from: '2026-12-01', to: '2026-12-07', branch_id: '3' } });
  assert.deepEqual(posOfficeRoute('#/pos?tab=shifts&training=1', 'ADMIN'), { pathname: '/posoffice/shifts', params: { training: '1' } });
  assert.deepEqual(posOfficeRoute('#/pos?tab=nonsense', 'ADMIN'), { pathname: '/posoffice', params: {} });
  for (const tab of ['tills', 'cashiers', 'addons', 'discounts']) assert.deepEqual(posOfficeRoute(`#/pos?tab=${tab}&from=x`, 'ACCOUNTANT'), { pathname: `/posoffice/${tab}`, params: {} });
  assert.deepEqual(posOfficeRoute('#/pos?tab=zatca&status=REJECTED', 'CFO'), { pathname: '/posoffice/zatca', params: { status: 'REJECTED' } });
  assert.deepEqual(posOfficeRoute('#/pos?tab=zatca', 'ACCOUNTANT'), { pathname: '/posoffice', params: {} }); // ZATCA is the administrator's and the CFO's
  assert.equal(posOfficeRoute('#/pos', 'BRANCH'), null);
  assert.equal(posOfficeRoute('#app/pos', 'ADMIN'), null); // the till is its own screen
  assert.equal(posOfficeRoute('#/posx', 'ADMIN'), null);
  assert.deepEqual(posTabs('ACCOUNTANT').map(([k]) => k), ['sales', 'report', 'shifts', 'tills', 'cashiers', 'addons', 'discounts']);
  assert.equal(posTabs('CFO').at(-1)?.[0], 'zatca');
});

test('office POS: the period filter and the words', () => {
  const f = posFilter({ from: '2026-12-01', to: '2026-12-02', branch_id: '', training: '1', id: '9', x: ['a'] });
  assert.deepEqual(f, { from: '2026-12-01', to: '2026-12-02', branch_id: '', training: '1' });
  assert.equal(posQuery(f), 'from=2026-12-01&to=2026-12-02&training=1');
  assert.equal(posQuery({ ...f, branch_id: '4' }, ['from', 'training']), 'from=2026-12-01&training=1');
  assert.equal(posQuery(posFilter({})), '');
  assert.deepEqual([diffTone(null), diffTone(-50), diffTone(0), diffTone(20)], ['plain', 'bad', 'ok', 'warn']);
  assert.equal(itemName({ name_en: 'Hummus', name_ar: 'حمص', size: 'Large' }, 'ar'), 'حمص · Large');
  assert.equal(itemName({ name_en: 'Hummus', name_ar: null }, 'ar'), 'Hummus');
});

test('office POS: the report as one CSV for Excel', () => {
  const o: PosReport = {
    from: '2026-12-01', to: '2026-12-01',
    totals: { net_h: 1000, sales_h: 1150, refunds_h: 150, refunds: 1, discount_h: 0, net_vat_h: 130, orders: 2, average_h: 575, voids: 0 },
    days: [{ day: '2026-12-01', orders: 2, sales_h: 1150, discount_h: 0, refunds_h: 150, net_h: 1000, vat_h: 130, voids: 0 }],
    by_method: [{ method: 'CASH', sales_h: 1150, refunds_h: 150, net_h: 1000 }],
    by_type: [{ order_type: 'PICKUP', orders: 2, sales_h: 1150 }],
    by_cashier: [{ cashier: 'Sara, A', branch_name: 'Awjam', orders: 2, sales_h: 1150, refunds: 1, refunds_h: 150, voids: 0 }],
    top_items: [{ name_en: 'Hummus', name_ar: null, size: null, qty: 2, sales_h: 1150, qty_back: null }],
    shifts: [{ branch_name: 'Awjam', till_name: 'iPad 1', opened_by: 'Sara', opened_at: '2026-12-01T06:00:00Z', opening_cash_h: 10000, cash_sales_h: 1150, cash_refunds_h: 150, cash_expected_h: 11000, cash_counted_h: null, diff_h: null }],
  };
  const csv = reportCsv(o, (s) => `[${s}]`, 'en');
  assert.ok(csv.startsWith('\uFEFF[By day]\r\n[Business day],[Orders]'));
  assert.ok(csv.includes('2026-12-01,2,11.50,0.00,1.50,10.00,1.30,0'));
  assert.ok(csv.includes('[Cash],11.50,1.50,10.00'));
  assert.ok(csv.includes('[Pickup],2,11.50'));
  assert.ok(csv.includes('"Sara, A",Awjam,2,11.50,1,1.50,0'));
  assert.ok(csv.includes('Awjam,iPad 1,Sara,2026-12-01T06:00:00Z,100.00,11.50,1.50,110.00,,'));
  assert.equal(csv.split('\r\n').filter((l) => l === '').length, 5); // a blank row between the six parts
});
