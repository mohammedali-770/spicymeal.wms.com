import assert from 'node:assert/strict';
import test from 'node:test';
import { nativeRoute } from '../src/lib/route-core.ts';
import { translate } from '../src/lib/i18n.ts';
import { CT_DID, CT_FROM, CT_LEVEL, CT_STAGE, CT_TABS, CT_TRUCK, CT_WHO, ctActions, ctDefaultRange, ctLimitsBody, ctNoteBody, ctSplit, ctTab, towerRoute, type CtOrder } from '../src/lib/tower-core.ts';

test('delivery control tower: the website link opens the app screen for the CFO and the administrator only', () => {
  assert.deepEqual(nativeRoute('#/tower', 'CFO'), { pathname: '/reports/tower', params: {} });
  assert.deepEqual(nativeRoute('#/tower?tab=trucks', 'ADMIN'), { pathname: '/reports/tower', params: { tab: 'trucks' } });
  assert.deepEqual(towerRoute('#/tower?tab=nothing&branch=b1', 'ADMIN'), { pathname: '/reports/tower', params: { branch: 'b1' } });
  for (const role of ['ACCOUNTANT', 'BRANCH', 'WAREHOUSE_MANAGER', undefined]) assert.equal(towerRoute('#/tower', role), null);
  assert.equal(towerRoute('#/towers', 'ADMIN'), null);
  assert.deepEqual([ctTab('results'), ctTab('x'), ctTab(undefined)], ['results', 'live', 'live']);
});

test('delivery control tower: late and watch orders are set apart, actions fit the carrier, forms send what the server checks', () => {
  const o = (order_ref: string, level: CtOrder['level'], lw_branch = 'A') => ({ order_ref, level, lw_branch } as CtOrder);
  const orders = [o('1', 'late'), o('2', 'watch', 'B'), o('3', 'ok'), o('4', null)];
  assert.deepEqual(ctSplit(orders, '').attention.map((x) => x.order_ref), ['1', '2']);
  assert.deepEqual(ctSplit(orders, 'A').rest.map((x) => x.order_ref), ['3', '4']);
  assert.deepEqual(ctActions('LOCATE').map((x) => x.value), ['BRANCH', 'CUSTOMER', 'LOCATE', 'OTHER']);
  assert.deepEqual(ctActions('OWN').map((x) => x.value), ['BRANCH', 'DRIVER', 'CUSTOMER', 'OTHER']);
  assert.deepEqual(ctNoteBody({ action: 'BRANCH', note: ' TEST ' }), { action: 'BRANCH', note: 'TEST' });
  const ok = { own_watch: '45', own_late: '75', locate_watch: '30', locate_late: '45', truck_watch: '90', truck_late: '150' };
  assert.deepEqual(ctLimitsBody(ok), { own_watch: 45, own_late: 75, locate_watch: 30, locate_late: 45, truck_watch: 90, truck_late: 150 });
  assert.throws(() => ctLimitsBody({ ...ok, truck_watch: '150' }), /shorter/);
  assert.throws(() => ctLimitsBody({ ...ok, own_late: '4' }), /between 5 and 480/);
  assert.throws(() => ctLimitsBody({ ...ok, own_late: '7.5' }), /whole number/);
  assert.deepEqual(ctDefaultRange('2026-12-24'), ['2026-12-18', '2026-12-24']);
});

test('delivery control tower: every word on the screen has Arabic', () => {
  const words = [...CT_TABS.map(([, l]) => l), ...Object.values(CT_WHO), ...Object.values(CT_FROM), ...Object.values(CT_DID), ...Object.values(CT_STAGE).map(([l]) => l), ...Object.values(CT_TRUCK).map(([l]) => l),
    ...Object.values(CT_LEVEL).map(([l]) => l), 'Delivery Control Tower', 'Needs attention', 'Stops still to deliver', 'Time limits', 'Record what was done', 'Not timed', 'min', 'Our drivers', 'From our app', 'From the call centre', 'Never closed', 'Never entered as paid (SAR)', 'Last read', 'Open for at least',
    'Minutes must be a whole number between 5 and 480', '“Watch” must be shorter than “late”'];
  for (const w of words) assert.notEqual(translate('ar', w), w, w);
});
