import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canRing, fold, callTab, callTabs, callsRoute, draftProblem, lineText, linesOut, minutesSince, nameOf, sameAgain, unitOf, waited, type Draft, type PhoneMenu } from '../src/lib/calls-core.ts';
import { nativeRoute } from '../src/lib/route-core.ts';
import { translate } from '../src/lib/i18n.ts';

test('call centre links open natively, and only the tabs a role has', () => {
  assert.deepEqual(callTabs('CALL_CENTER').map(([k]) => k), ['now', 'missed', 'orders', 'log']);
  assert.deepEqual(callTabs('CFO').map(([k]) => k), ['results']);
  assert.equal(callTabs('ADMIN').length, 6);
  assert.equal(callTab('settings', 'CALL_CENTER'), 'now');
  assert.deepEqual(callsRoute('#/calls?tab=missed', 'CALL_CENTER'), { pathname: '/calls', params: { tab: 'missed' } });
  assert.deepEqual(callsRoute('#/calls?tab=missed', 'CFO'), { pathname: '/calls', params: {} });
  assert.equal(callsRoute('#/calls/order', 'CFO'), null);
  assert.equal(callsRoute('#/calls', 'BRANCH'), null);
  assert.deepEqual(callsRoute('#/phone-orders', 'BRANCH'), { pathname: '/calls/branch' });
  assert.equal(callsRoute('#/phone-orders', 'ADMIN'), null);
  assert.equal(nativeRoute('#/home', 'CALL_CENTER')?.pathname, '/calls');
});

const a = (id: number, price_h: number) => ({ id, name_en: `A${id}`, name_ar: null, price_h });
const menu: PhoneMenu = { items: [
  { menu_item_id: '10', name_en: 'Meal', name_ar: 'وجبة', category_en: null, category_ar: null, sizes: [{ price_id: 's', size: 'Small', price_h: 1000 }, { price_id: 'l', size: 'Large', price_h: 1500 }] },
  { menu_item_id: '11', name_en: 'Tea', name_ar: null, category_en: null, category_ar: null, sizes: [{ price_id: null, size: null, price_h: 300 }] }],
addon_groups: [{ id: 5, name_en: 'Sauce', name_ar: null, min_pick: 1, max_pick: 2, addons: [a(1, 0), a(2, 200), a(3, 100)] }], item_addons: { 10: [5] }, branches: [], delivery_fee_h: 0 };
const draft = (o: Partial<Draft>): Draft => ({ key: 1, item: menu.items[0], size: menu.items[0].sizes[1], qty: '2', addons: [menu.addon_groups[0].addons[1]], note: '', ...o });

test('a line of an order: its price, and what is missing', () => {
  assert.equal(unitOf(draft({})), 1700);
  assert.equal(draftProblem(menu, draft({})), null);
  assert.equal(draftProblem(menu, draft({ size: null }))?.[0], 'Choose the size');
  for (const qty of ['', '0', '100', '1.5']) assert.equal(draftProblem(menu, draft({ qty }))?.[0], 'Enter a quantity from 1 to 99');
  assert.deepEqual(draftProblem(menu, draft({ addons: [] })), ['Choose at least {n} add-ons', { n: 1 }]);
  assert.deepEqual(draftProblem(menu, draft({ addons: menu.addon_groups[0].addons })), ['Choose at most {n} add-ons', { n: 2 }]);
  assert.deepEqual(linesOut([draft({ note: ' hot ' })]), [{ menu_item_id: '10', price_id: 'l', qty: 2, addon_ids: [2], note: 'hot' }]);
});

test('same again keeps what is still sold and names what is not', () => {
  const old = (menu_item_id: string, price_id: string | null, name_en: string) => ({ menu_item_id, price_id, name_en, name_ar: null, qty: 3, addons: [a(2, 150)], note: null });
  const r = sameAgain(menu, [old('10', 'l', 'Meal'), old('10', 'gone', 'Meal'), old('99', null, 'Old soup')], 'en');
  assert.deepEqual(r.gone, ['Old soup']);
  assert.equal(r.lines[0].size?.price_h, 1500);
  assert.equal(r.lines[0].addons[0].price_h, 200); // today's price, not the old one
  assert.equal(r.lines[1].size, null); // the size is chosen again
});

test('waits and names', () => {
  const at = '2026-12-25T10:00:00Z', later = (m: number) => Date.parse(at) + m * 60e3;
  assert.equal(minutesSince(at, later(-3)), 0);
  assert.deepEqual([waited(at, later(90)), waited(at, later(150)), waited(at, later(4320))], [['{n} min', { n: 90 }], ['{n} hours', { n: 3 }], ['{n} days', { n: 3 }]]);
  assert.equal(translate('ar', '{n} hours', { n: 3 }), '3 ساعات');
  assert.equal(nameOf(menu.items[0], 'ar'), 'وجبة');
  assert.deepEqual([canRing('0551234560'), canRing('••••••• 560'), canRing(null)], [true, false, false]);
  assert.ok(fold('أرز بالدجاجة').includes(fold('ارز')) && fold('وجبة') === fold('وجبه'));
  assert.equal(lineText({ menu_item_id: '10', price_id: 'l', name_en: 'Meal', name_ar: null, size: 'Large', qty: 2, unit_h: 0, addons: [a(1, 0)], note: null }, 'en'), '2 × Meal (Large) + A1');
});
