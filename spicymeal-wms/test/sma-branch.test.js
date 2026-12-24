'use strict';
// A branch's details, hours, delivery areas and zone, changed from the ERP through the app's ERP account.
// A fake app; no network, data made up.
const test = require('node:test');
const assert = require('node:assert/strict');
const { openDb } = require('../src/db');
const B = require('../src/smabranch');
const { fakeApp, id } = require('./smafake');

const BR = id(5);
function setup() {
  const { db } = openDb(':memory:');
  const app = fakeApp({
    branches: [{ id: BR, name_en: 'Olaya', name_ar: 'العليا', address_en: 'Riyadh', address_ar: null, phone: '+966110000000', email: null, latitude: 24.7, longitude: 46.6,
      is_active: true, delivery_enabled: true, pickup_enabled: true, delivery_fee: 12, min_delivery_order: 30, estimated_delivery_minutes: 40 }],
    branch_delivery_areas: [{ id: id(21), branch_id: BR, name_ar: 'العليا', name_en: 'Olaya', sort_order: 1 }, { id: id(22), branch_id: BR, name_ar: 'الملقا', name_en: null, sort_order: 2 }, { id: id(23), branch_id: BR, name_ar: 'النخيل', name_en: null, sort_order: 3 }],
  });
  return { db, admin: db.prepare("SELECT * FROM users WHERE email='admin'").get(), ...app };
}
const form = (over = {}) => ({ name_en: 'Olaya', name_ar: 'العليا', address_en: 'Riyadh', address_ar: '', phone: '+966110000000', email: '', delivery_fee: '12', min_delivery_order: '30',
  estimated_delivery_minutes: '40', latitude: '24.7', longitude: '46.6', is_active: true, delivery_enabled: true, pickup_enabled: true, ...over });
const audit = (db) => db.prepare("SELECT action, summary, details FROM audit_log WHERE entity='sma' ORDER BY id").all();

test('branch: the form is checked and only what changed is written and logged', async () => {
  const { db, admin, s, t } = setup();
  await assert.rejects(B.editBranch(db, admin, BR, form({ name_ar: '' }), s), (e) => e.status === 400 && /Arabic name/.test(e.message));
  await assert.rejects(B.editBranch(db, admin, BR, form({ delivery_fee: '-1' }), s), (e) => e.status === 400 && /delivery fee/.test(e.message));
  await assert.rejects(B.editBranch(db, admin, BR, form({ longitude: '' }), s), (e) => e.status === 400 && /both/.test(e.message));
  await assert.rejects(B.editBranch(db, admin, BR, form({ phone: 'call me' }), s), (e) => e.status === 400 && /phone/.test(e.message));
  await B.editBranch(db, admin, BR, form(), s);
  assert.equal(audit(db).length, 0, 'nothing changed, nothing logged');
  await B.editBranch(db, admin, BR, form({ delivery_fee: '15', pickup_enabled: false }), s);
  assert.equal(t.branches[0].delivery_fee, 15);
  assert.equal(t.branches[0].pickup_enabled, false);
  assert.match(audit(db)[0].summary, /Olaya \(delivery_fee, pickup_enabled\)/);
  assert.match(audit(db)[0].details, /"delivery_fee":12/);
});

test('branch: hours need all seven days, and an open day needs both times', async () => {
  const { db, admin, s, t } = setup();
  const week = [0, 1, 2, 3, 4, 5, 6].map((d) => ({ day_of_week: d, is_closed: d === 5, opens_at: '11:00', closes_at: '02:00' }));
  await assert.rejects(B.saveHours(db, admin, BR, { days: week.slice(1) }, s), (e) => e.status === 400 && /seven/.test(e.message));
  await assert.rejects(B.saveHours(db, admin, BR, { days: week.map((d, i) => (i === 2 ? { ...d, closes_at: '' } : d)) }, s), (e) => e.status === 400 && /closing time/.test(e.message));
  await B.saveHours(db, admin, BR, { days: week }, s);
  const [name, args] = t.rpcs.at(-1);
  assert.equal(name, 'admin_upsert_branch_working_hours');
  assert.deepEqual(args.p_days[5], { day_of_week: 5, is_closed: true, opens_at: null, closes_at: null });
  assert.equal(args.p_days[0].closes_at, '02:00', 'past midnight is allowed');
});

test('branch: delivery areas are added, renamed, moved and deleted through the app', async () => {
  const { db, admin, s, t } = setup();
  await assert.rejects(B.addArea(db, admin, BR, { name_en: 'Malqa' }, s), (e) => e.status === 400 && /Arabic name/.test(e.message));
  await B.addArea(db, admin, BR, { name_ar: 'حطين', name_en: 'Hittin' }, s);
  assert.deepEqual(t.rpcs.at(-1), ['admin_add_delivery_area', { p_branch_id: BR, p_name_ar: 'حطين', p_name_en: 'Hittin' }]);
  await B.moveArea(db, admin, id(23), { dir: 'up' }, s);
  assert.deepEqual(t.branch_delivery_areas.map((a) => [a.id, a.sort_order]), [[id(21), 1], [id(22), 3], [id(23), 2]]);
  await B.editArea(db, admin, id(22), { name_ar: 'الملقا', name_en: 'Malqa' }, s);
  await B.deleteArea(db, admin, id(21), s);
  assert.deepEqual(t.rpcs.at(-1), ['admin_delete_delivery_area', { p_area_id: id(21) }]);
  assert.deepEqual(audit(db).map((r) => r.action), ['sma.area_add', 'sma.area_move', 'sma.area_edit', 'sma.area_delete']);
});

test('branch: a zone file must hold one area on the map; it is sent as a polygon', async () => {
  const { db, admin, s, t } = setup();
  const ring = [[46.6, 24.7], [46.7, 24.7], [46.7, 24.8], [46.6, 24.7]];
  assert.throws(() => B.zoneGeometry('{nope'), /not valid GeoJSON/);
  assert.throws(() => B.zoneGeometry({ type: 'Point', coordinates: [1, 2] }), /area/);
  assert.throws(() => B.zoneGeometry({ type: 'Polygon', coordinates: [[[46.6, 24.7], [46.7, 24.7], [46.6, 24.7]]] }), /three corners/);
  assert.throws(() => B.zoneGeometry({ type: 'Polygon', coordinates: [[[460, 24.7], [46.7, 24.7], [46.7, 24.8], [460, 24.7]]] }), /not on the map/);
  const two = { type: 'FeatureCollection', features: [1, 2].map(() => ({ type: 'Feature', geometry: { type: 'Polygon', coordinates: [ring] } })) };
  assert.throws(() => B.zoneGeometry(two), /exactly one/);
  const r = await B.setZone(db, admin, BR, { geojson: JSON.stringify({ type: 'FeatureCollection', features: [two.features[0]] }) }, s);
  assert.equal(r.points, 3);
  assert.deepEqual(t.rpcs.at(-1), ['set_branch_delivery_zone', { p_branch_id: BR, p_geojson: { type: 'Polygon', coordinates: [ring] }, p_name: null, p_is_active: true }]);
  await B.clearZone(db, admin, BR, s);
  assert.equal(t.rpcs.at(-1)[0], 'clear_branch_delivery_zone');
});

test('branch: one with orders cannot be deleted', async () => {
  const { db, admin, s, t } = setup();
  const c = (n) => ({ select: async () => ({ rows: [], total: n }) });
  await assert.rejects(B.deleteBranch(db, admin, BR, s, c(3)), (e) => e.status === 409 && /has orders/.test(e.message));
  t.branches[0].has_orders = true; // an order placed after the count: the app's own check refuses
  await assert.rejects(B.deleteBranch(db, admin, BR, s, c(0)), (e) => e.status === 409 && /has orders/.test(e.message));
  delete t.branches[0].has_orders;
  await B.deleteBranch(db, admin, BR, s, c(0));
  assert.equal(t.branches.length, 0);
  assert.equal(audit(db).at(-1).action, 'sma.branch_delete');
});
