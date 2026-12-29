import assert from 'node:assert/strict';
import test from 'node:test';
import { addressLine, couponOff, menuItems, okPhone, posProgress, posStuck, smaBranch, smaN, smaName, smaRoute, smaSar, smaTime, smaWhen, type SmaProduct } from '../src/lib/sma-core.ts';

const ID = '3f2b1c9e-8d7a-4b6c-9e5f-1a2b3c4d5e6f';

test('spicy meal app: website links open the native screens for the administrator only, with their filters', () => {
  assert.deepEqual(smaRoute('#/sma', 'ADMIN'), { pathname: '/sma', params: { tab: 'overview' } });
  assert.deepEqual(smaRoute('#/sma-orders?status=active', 'ADMIN'), { pathname: '/sma', params: { status: 'active', tab: 'orders' } });
  assert.deepEqual(smaRoute(`#/sma-orders/${ID}`, 'ADMIN'), { pathname: '/sma/order/[id]', params: { id: ID } });
  assert.deepEqual(smaRoute('#/sma-reports?from=2026-12-01&to=2026-12-22', 'ADMIN')?.params, { from: '2026-12-01', to: '2026-12-22', tab: 'report' });
  for (const [h, tab] of [['#/sma-menu', 'menu'], ['#/sma-pos', 'pos'], ['#/sma-branches', 'branches'], ['#/sma-map', 'branches'], ['#/sma-coupons', 'coupons'], ['#/sma-comps', 'comps'], ['#/sma-banners', 'banners']]) {
    assert.equal(smaRoute(h, 'ADMIN')?.params.tab, tab);
  }
  assert.equal(smaRoute('#/sma', 'CFO'), null);
  assert.equal(smaRoute('#/sma', 'MARKETING'), null);
  assert.equal(smaRoute('#/sma-orders/12', 'ADMIN'), null);
  assert.equal(smaRoute('#/orders', 'ADMIN'), null);
});

test('spicy meal app: money, counts, names and Riyadh times', () => {
  assert.equal(smaSar(1234.5), '1,234.50');
  assert.equal(smaSar(-12), '-12.00');
  assert.equal(smaSar(null), '—');
  assert.equal(smaN(12345), '12,345');
  assert.equal(smaN(undefined), '0');
  assert.equal(smaName({ name_en: 'Olaya', name_ar: 'العليا' }, 'ar'), 'العليا');
  assert.equal(smaName({ name_en: 'Olaya', name_ar: null }, 'ar'), 'Olaya');
  assert.equal(smaBranch({ branch_name_en: 'Olaya' }, 'ar'), 'Olaya');
  assert.equal(smaTime('2026-12-22T21:05:00Z'), '23/12/2026 00:05');
  assert.equal(smaTime(null), '—');
  assert.equal(smaWhen(null, '2026-12-31T20:59:00Z'), '… → 31/12/2026 23:59');
  assert.equal(couponOff({ type: 'percentage', value: 20 }), '20%');
  assert.equal(couponOff({ type: 'fixed', value: 15 }), '15.00 SAR');
  assert.equal(addressLine({ label: 'Home', street: 'King Fahd Rd', city: 'Riyadh' }), 'Home · King Fahd Rd · Riyadh');
  assert.equal(addressLine(null), '');
});

test('spicy meal app: a stuck POS send, the menu search and a comped number', () => {
  assert.equal(posStuck({ status: 'received', lazywait_sync_state: 'failed' }), true);
  assert.equal(posStuck({ status: 'preparing', sync_status: 'failed' }), true);
  assert.equal(posStuck({ status: 'cancelled', lazywait_sync_state: 'failed' }), false);
  assert.equal(posStuck({ status: 'received', lazywait_sync_state: 'synced' }), false);
  const p = (id: string, category_id: string, name_en: string, name_ar: string) => ({ id, category_id, name_en, name_ar, price: 10, calories: null, is_active: true, earns_loyalty_points: true, variants: [], group_ids: [] }) as SmaProduct;
  const list = [p('1', 'a', 'Chicken wrap', 'راب دجاج'), p('2', 'a', 'Fries', 'بطاطس'), p('3', 'b', 'Chicken box', 'بوكس دجاج')];
  assert.deepEqual(menuItems(list, 'a', '').map((x) => x.id), ['1', '2']);
  assert.deepEqual(menuItems(list, 'a', 'chicken').map((x) => x.id), ['1']);
  assert.deepEqual(menuItems(list, 'b', 'دجاج').map((x) => x.id), ['3']);
  assert.equal(okPhone('+966 55-123-4567'), true);
  assert.equal(okPhone('0551234567'), true);
  assert.equal(okPhone('12ab'), false);
});

test('POS link: matched count, and what is left to match with shown records first', () => {
  const r = (id: string, current: string | null, is_active = true) => ({ id, name_en: id, current, current_name: null, current_missing: false, is_active });
  const p = posProgress([r('a', 'X'), r('b', null, false), r('c', null)]);
  assert.equal(p.done, 1);
  assert.equal(p.total, 3);
  assert.deepEqual(p.todo.map((x) => x.id), ['c', 'b']);
});
