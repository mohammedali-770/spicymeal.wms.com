'use strict';
// The app's loyalty programme run from the ERP: rules, campaigns, balances and corrections, through the app's ERP
// account. A fake app; no network, data made up.
const test = require('node:test');
const assert = require('node:assert/strict');
const { openDb } = require('../src/db');
const L = require('../src/smaloyalty');
const { fakeApp, id } = require('./smafake');

function setup(seed = {}) {
  const { db } = openDb(':memory:');
  const app = fakeApp({
    app_settings: [{ id: true, loyalty_enabled: true, points_per_riyal: 1, discount_per_point: 0.1, min_points_to_redeem: 100, loyalty_pickup_only: true,
      loyalty_expiry_enabled: false, loyalty_expiry_anchor_month: 1, loyalty_expiry_anchor_day: 1, loyalty_expiry_period_months: 12, loyalty_expiry_next_run_on: null }],
    profiles: [{ id: id(1), full_name: 'Sara', role: 'customer', loyalty_points: 30 }, { id: id(2), full_name: 'Staff', role: 'admin', loyalty_points: 0 }],
    branches: [{ id: id(5), name_en: 'Olaya', name_ar: 'العليا' }],
    products: [{ id: id(6), name_en: 'Burger', name_ar: 'برجر' }],
    ...seed,
  });
  return { db, admin: db.prepare("SELECT * FROM users WHERE email='admin'").get(), ...app };
}
const rules = (over = {}) => ({ loyalty_enabled: true, points_per_riyal: '2', discount_per_point: '0.05', min_points_to_redeem: '50', loyalty_pickup_only: false,
  loyalty_expiry_enabled: false, loyalty_expiry_anchor_month: '1', loyalty_expiry_anchor_day: '1', loyalty_expiry_period_months: '12', ...over });
const audit = (db) => db.prepare("SELECT action, summary, details FROM audit_log WHERE entity='sma' ORDER BY id").all();

test('loyalty: rules are checked, only what changed is saved and logged, and expiry needs a confirmation', async () => {
  const { db, admin, s, t } = setup();
  await assert.rejects(L.saveSettings(db, admin, rules({ points_per_riyal: '-1' }), s), (e) => e.status === 400 && /points per riyal/.test(e.message));
  await assert.rejects(L.saveSettings(db, admin, rules({ loyalty_expiry_anchor_day: '30' }), s), (e) => e.status === 400 && /reset day/.test(e.message));
  await assert.rejects(L.saveSettings(db, admin, rules({ loyalty_expiry_period_months: '5' }), s), (e) => e.status === 400 && /how often/.test(e.message));
  await L.saveSettings(db, admin, rules(), s);
  assert.equal(t.app_settings[0].points_per_riyal, 2);
  assert.equal(t.app_settings[0].loyalty_pickup_only, false);
  const [row] = audit(db);
  assert.equal(row.action, 'sma.loyalty_settings');
  assert.match(row.summary, /points_per_riyal, discount_per_point, min_points_to_redeem, loyalty_pickup_only/);
  assert.doesNotMatch(row.summary, /loyalty_enabled/);
  await assert.rejects(L.saveSettings(db, admin, rules({ loyalty_expiry_enabled: true }), s), (e) => e.status === 409 && /Confirm/.test(e.message));
  assert.equal(t.app_settings[0].loyalty_expiry_enabled, false, 'nothing changed');
  await L.saveSettings(db, admin, rules({ loyalty_expiry_enabled: true, confirm_expiry: true }), s);
  assert.equal(t.app_settings[0].loyalty_expiry_enabled, true);
});

test('loyalty: a correction goes through the app with its reason, is limited, and only for customers', async () => {
  const { db, admin, s, t } = setup();
  await assert.rejects(L.adjust(db, admin, id(1), { points: '1001', reason: 'x' }, s), (e) => e.status === 400 && /1000/.test(e.message));
  await assert.rejects(L.adjust(db, admin, id(1), { points: '5' }, s), (e) => e.status === 400 && /reason/.test(e.message));
  await assert.rejects(L.adjust(db, admin, id(1), { points: '0', reason: 'x' }, s), (e) => e.status === 400);
  await assert.rejects(L.adjust(db, admin, id(2), { points: '5', reason: 'x' }, s), (e) => e.status === 400 && /customer/.test(e.message));
  const r = await L.adjust(db, admin, id(1), { points: '-50', reason: 'Wrong order' }, s);
  assert.deepEqual(r, { id: id(1), loyalty_points: 0 });
  assert.equal(t.loyalty_transactions[0].reason, 'Wrong order');
  assert.match(audit(db)[0].summary, /Sara -50 \(30 → 0\)/);
});

test('loyalty: campaigns are checked, added, switched and deleted, each logged', async () => {
  const { db, admin, s, t } = setup();
  const base = { name_en: 'Double Friday', name_ar: 'جمعة مضاعفة', multiplier: '2' };
  await assert.rejects(L.addCampaign(db, admin, { ...base, multiplier: '11' }, s), (e) => e.status === 400 && /multiplier/.test(e.message));
  await assert.rejects(L.addCampaign(db, admin, { ...base, name_ar: '' }, s), (e) => e.status === 400 && /Arabic name/.test(e.message));
  await assert.rejects(L.addCampaign(db, admin, { ...base, target: 'product', target_id: id(99) }, s), (e) => e.status === 404);
  await assert.rejects(L.addCampaign(db, admin, { ...base, starts_at: '2026-12-25T10:00', ends_at: '2026-12-25T09:00' }, s), (e) => e.status === 400 && /after/.test(e.message));
  const c = await L.addCampaign(db, admin, { ...base, branch_id: id(5), target: 'product', target_id: id(6), starts_at: '2026-12-25T00:00' }, s);
  assert.equal(t.loyalty_multipliers[0].product_id, id(6));
  assert.equal(t.loyalty_multipliers[0].category_id, null);
  assert.equal(t.loyalty_multipliers[0].starts_at, '2026-12-24T21:00:00.000Z');
  await L.setCampaignOn(db, admin, c.id, { active: false }, s);
  assert.equal(t.loyalty_multipliers[0].is_active, false);
  await L.editCampaign(db, admin, c.id, { ...base, multiplier: '1.5' }, s);
  assert.equal(t.loyalty_multipliers[0].multiplier, 1.5);
  assert.equal(t.loyalty_multipliers[0].product_id, null, 'now for the whole menu');
  await L.deleteCampaign(db, admin, c.id, s);
  assert.equal(t.loyalty_multipliers.length, 0);
  assert.deepEqual(audit(db).map((r) => r.action), ['sma.loyalty_campaign_add', 'sma.loyalty_campaign_off', 'sma.loyalty_campaign_edit', 'sma.loyalty_campaign_delete']);
});

test('loyalty: the page shows totals and campaign names, and a history carries order numbers', async () => {
  const rows = {
    app_settings: [{ loyalty_enabled: true, discount_per_point: 0.1 }],
    loyalty_multipliers: [{ id: id(7), name_en: 'Burger x2', multiplier: 2, product_id: id(6), branch_id: null, category_id: null, is_active: true }],
    branches: [], products: [{ id: id(6), name_en: 'Burger', name_ar: 'برجر' }], categories: [],
    profiles: [{ id: id(1), full_name: 'Sara', loyalty_points: 40 }],
    loyalty_transactions: [{ id: id(8), order_id: id(9), type: 'earn', points: 40, balance_after: 40 }],
    orders: [{ id: id(9), order_number: 'SM-2026-000120' }],
  };
  const c = { select: async (table, _p, o) => (o?.count ? { rows: rows[table], total: rows[table].length } : rows[table]) };
  const s = { rpc: async () => ({ member_count: 3, points_total: 90 }) };
  const o = await L.overview(c, s);
  assert.deepEqual(o.stats, { members: 3, points: 90 });
  assert.deepEqual(o.campaigns[0].product, { name_en: 'Burger', name_ar: 'برجر' });
  const h = await L.history(id(1), c);
  assert.equal(h.entries[0].order_number, 'SM-2026-000120');
  await assert.rejects(L.customers({ q: 'a(b' }, c), (e) => e.status === 400);
  assert.equal((await L.customers({ q: 'Sara' }, c)).total, 1);
});
