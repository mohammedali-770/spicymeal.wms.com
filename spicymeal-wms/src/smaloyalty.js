'use strict';
// Spicy Meal App: the loyalty programme, run from the ERP. Settings, double-points campaigns, customers' balances,
// each customer's points history, and balance corrections. Reads use the app's service key (src/smaclient.js);
// every change goes through the app's ERP account (src/smaadmin.js), so the app's own rules and database checks apply
// exactly as in its console, and every change is written to the ERP change log with the person who made it.

const S = require('./services');
const A = require('./smaadmin');
const SC = require('./smaclient');
const { SmaError, safe } = SC;
const { riyadhTime } = require('./smamarketing');

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_ADJUST = 1000; // the app console's limit for one correction
const PERIODS = [1, 2, 3, 4, 6, 12]; // months; only divisors of 12, so the reset repeats on the same date (the app's rule)
const SETTINGS = 'loyalty_enabled,points_per_riyal,discount_per_point,min_points_to_redeem,loyalty_pickup_only,loyalty_expiry_enabled,loyalty_expiry_anchor_month,loyalty_expiry_anchor_day,loyalty_expiry_period_months,loyalty_expiry_next_run_on';
const CAMPAIGN = 'id,name_en,name_ar,multiplier,starts_at,ends_at,branch_id,product_id,category_id,is_active,created_at';

const id = (v, what) => { if (!UUID.test(String(v || ''))) throw new SmaError(400, `Choose a valid ${what}`); return String(v).toLowerCase(); }; // what: customer, campaign, branch, item, category
const one = (rows, what) => { if (!Array.isArray(rows) || !rows.length) throw new SmaError(404, `${what} not found in the app`); return rows[0]; }; // what: Customer, Campaign, Branch, Item, Category
const yes = (v) => v === true || v === 'true' || v === 'on' || v === '1' || v === 1;
function log(db, user, action, summary, details) {
  S.audit(db, user, action, 'sma', null, summary, details);
}
function num(v, { min = 0, max = 1e6, whole = false, places = 4 } = {}, what) { // what: points per riyal, value of a point, points needed, multiplier, points
  const s = String(v ?? '').trim();
  const n = Number(s);
  if (s === '' || !Number.isFinite(n)) throw new SmaError(400, `Enter the ${what}`);
  if (whole && !Number.isInteger(n)) throw new SmaError(400, `The ${what} must be a whole number`);
  if (n < min || n > max) throw new SmaError(400, `The ${what} must be between ${min} and ${max}`);
  return whole ? n : Math.round(n * 10 ** places) / 10 ** places;
}
const name = (v, what) => { // what: English name, Arabic name
  const s = String(v ?? '').trim();
  if (!s) throw new SmaError(400, `Enter the ${what}`);
  if (s.length > 80) throw new SmaError(400, 'Too long (80 characters at most)');
  return s;
};

// ───────────── reading ─────────────
/** Settings, totals and campaigns (with the names of what each one is for). */
async function overview(c = SC.fromEnv(), s = A.configured() ? A.fromEnv() : null) {
  const [settings, campaigns, branches, stats] = await Promise.all([
    c.select('app_settings', { select: SETTINGS, id: 'eq.true' }).then((r) => r[0] || null),
    c.select('loyalty_multipliers', { select: CAMPAIGN, order: 'created_at.desc' }),
    c.select('branches', { select: 'id,name_en,name_ar', order: 'name_en.asc' }),
    s ? s.rpc('admin_loyalty_stats', {}).catch(() => null) : Promise.resolve(null),
  ]);
  const want = (k) => [...new Set(campaigns.map((x) => x[k]).filter((v) => UUID.test(String(v))))];
  const [items, cats] = await Promise.all([
    want('product_id').length ? c.select('products', { select: 'id,name_en,name_ar', id: `in.(${want('product_id').join(',')})` }) : [],
    want('category_id').length ? c.select('categories', { select: 'id,name_en,name_ar', id: `in.(${want('category_id').join(',')})` }) : [],
  ]);
  const names = new Map([...branches, ...items, ...cats].map((r) => [r.id, r]));
  const nm = (v) => (v && names.get(v)) ? { name_en: names.get(v).name_en, name_ar: names.get(v).name_ar } : null;
  return {
    settings,
    stats: stats ? { members: Number(stats.member_count) || 0, points: Number(stats.points_total) || 0 } : null,
    campaigns: campaigns.map((x) => ({ ...x, branch: nm(x.branch_id), product: nm(x.product_id), category: nm(x.category_id) })),
    branches,
    max_adjust: MAX_ADJUST,
    periods: PERIODS,
  };
}

/** Customers with their balances: the highest first, or those whose name or phone matches. 50 a page. */
async function customers(q = {}, c = SC.fromEnv()) {
  const page = Math.max(0, Math.min(1000, Number.parseInt(q.page, 10) || 0));
  const params = { select: 'id,full_name,phone_number,loyalty_points', role: 'eq.customer', order: 'loyalty_points.desc,full_name.asc,id.asc', limit: '50', offset: String(page * 50) };
  if (q.q) {
    const w = safe(String(q.q).trim()).replace(/[%*.,:()]/g, '');
    if (w) params.or = `(full_name.ilike.*${w}*,phone_number.ilike.*${w}*)`;
  }
  const { rows, total } = await c.select('profiles', params, { count: true });
  return { customers: rows, total, page, page_size: 50 };
}

/** One customer's points history, newest first (the last 100 entries), with the order number where there is one. */
async function history(customerId, c = SC.fromEnv()) {
  const cid = id(customerId, 'customer');
  const person = one(await c.select('profiles', { select: 'id,full_name,phone_number,loyalty_points', id: `eq.${cid}` }), 'Customer');
  const rows = await c.select('loyalty_transactions', { select: 'id,order_id,type,points,balance_after,reason,created_at', profile_id: `eq.${cid}`, order: 'created_at.desc', limit: '100' });
  const oids = [...new Set(rows.map((r) => r.order_id).filter((v) => UUID.test(String(v))))];
  const orders = oids.length ? await c.select('orders', { select: 'id,order_number', id: `in.(${oids.join(',')})` }) : [];
  const numbers = new Map(orders.map((o) => [o.id, o.order_number]));
  return { customer: person, entries: rows.map((r) => ({ ...r, order_number: numbers.get(r.order_id) || null })) };
}

// ───────────── changing ─────────────
/** The settings form. Turning expiry on resets every balance to zero on the next reset date, so it must be confirmed. */
function settingsFields(body) {
  const out = {
    loyalty_enabled: yes(body.loyalty_enabled),
    points_per_riyal: num(body.points_per_riyal, { max: 100, places: 2 }, 'points per riyal'),
    discount_per_point: num(body.discount_per_point, { max: 100, places: 4 }, 'value of a point'),
    min_points_to_redeem: num(body.min_points_to_redeem, { max: 1e6, whole: true }, 'points needed'),
    loyalty_pickup_only: yes(body.loyalty_pickup_only),
    loyalty_expiry_enabled: yes(body.loyalty_expiry_enabled),
    loyalty_expiry_anchor_month: num(body.loyalty_expiry_anchor_month, { min: 1, max: 12, whole: true }, 'reset month'),
    loyalty_expiry_anchor_day: num(body.loyalty_expiry_anchor_day, { min: 1, max: 28, whole: true }, 'reset day'),
    loyalty_expiry_period_months: Number(body.loyalty_expiry_period_months),
  };
  if (!PERIODS.includes(out.loyalty_expiry_period_months)) throw new SmaError(400, 'Choose how often points reset');
  return out;
}
async function saveSettings(db, user, body, s = A.fromEnv()) {
  const patch = settingsFields(body);
  const before = one(await s.rest('GET', 'app_settings', { query: { select: SETTINGS, id: 'eq.true' } }), 'Settings');
  if (patch.loyalty_expiry_enabled && !before.loyalty_expiry_enabled && !yes(body.confirm_expiry)) {
    throw new SmaError(409, 'Turning on points expiry resets every customer\'s points to zero on the reset date. Confirm it first.');
  }
  const changed = Object.fromEntries(Object.entries(patch).filter(([k, v]) => String(v) !== String(before[k])));
  if (!Object.keys(changed).length) return before;
  const row = one(await s.rest('PATCH', 'app_settings', { query: { id: 'eq.true', select: SETTINGS }, body: changed }), 'Settings');
  log(db, user, 'sma.loyalty_settings', `App loyalty settings changed: ${Object.keys(changed).join(', ')}`, { before: Object.fromEntries(Object.keys(changed).map((k) => [k, before[k]])), after: changed });
  return row;
}

/** Add points to or take points from one customer, with the reason. The app never lets a balance go below zero. */
async function adjust(db, user, customerId, body, s = A.fromEnv()) {
  const cid = id(customerId, 'customer');
  const delta = num(body.points, { min: -MAX_ADJUST, max: MAX_ADJUST, whole: true }, 'points');
  if (!delta) throw new SmaError(400, 'Enter the points to add or take away');
  const reason = String(body.reason ?? '').trim();
  if (!reason) throw new SmaError(400, 'Enter the reason');
  if (reason.length > 200) throw new SmaError(400, 'Too long (200 characters at most)');
  const before = one(await s.rest('GET', 'profiles', { query: { select: 'id,full_name,loyalty_points,role', id: `eq.${cid}` } }), 'Customer');
  if (before.role !== 'customer') throw new SmaError(400, 'Only a customer has loyalty points');
  const row = await s.rpc('adjust_loyalty_points', { p_customer_id: cid, p_delta: delta, p_reason: reason });
  const after = Number(row?.loyalty_points ?? (Number(before.loyalty_points) + delta));
  log(db, user, 'sma.loyalty_adjust', `App loyalty points ${delta > 0 ? 'added' : 'taken'}: ${before.full_name || cid} ${delta > 0 ? '+' : ''}${delta} (${before.loyalty_points} → ${after})`,
    { customer_id: cid, delta, before: before.loyalty_points, after, reason });
  return { id: cid, loyalty_points: after };
}

/** A campaign form: names, how many times the points, when, and what it is for (everything, an item or a category; one branch or all). */
async function campaignFields(body, s) {
  const out = {
    name_en: name(body.name_en, 'English name'), name_ar: name(body.name_ar, 'Arabic name'),
    multiplier: num(body.multiplier, { min: 1, max: 10, places: 2 }, 'multiplier'),
    starts_at: riyadhTime(body.starts_at), ends_at: riyadhTime(body.ends_at),
    branch_id: null, product_id: null, category_id: null,
  };
  if (out.starts_at && out.ends_at && out.starts_at >= out.ends_at) throw new SmaError(400, 'The end must be after the start');
  if (body.branch_id) {
    out.branch_id = id(body.branch_id, 'branch');
    one(await s.rest('GET', 'branches', { query: { select: 'id', id: `eq.${out.branch_id}` } }), 'Branch');
  }
  if (body.target === 'product') {
    out.product_id = id(body.target_id, 'item');
    one(await s.rest('GET', 'products', { query: { select: 'id', id: `eq.${out.product_id}` } }), 'Item');
  } else if (body.target === 'category') {
    out.category_id = id(body.target_id, 'category');
    one(await s.rest('GET', 'categories', { query: { select: 'id', id: `eq.${out.category_id}` } }), 'Category');
  }
  return out;
}
const label = (f) => `${f.name_en} ×${f.multiplier}`;
async function addCampaign(db, user, body, s = A.fromEnv()) {
  const f = await campaignFields(body, s);
  const row = one(await s.rest('POST', 'loyalty_multipliers', { query: { select: CAMPAIGN }, body: { ...f, is_active: true } }), 'Campaign');
  log(db, user, 'sma.loyalty_campaign_add', `App points campaign added: ${label(f)}`, { campaign_id: row.id, ...f });
  return row;
}
async function editCampaign(db, user, campaignId, body, s = A.fromEnv()) {
  const cid = id(campaignId, 'campaign');
  const f = await campaignFields(body, s);
  const before = one(await s.rest('GET', 'loyalty_multipliers', { query: { select: CAMPAIGN, id: `eq.${cid}` } }), 'Campaign');
  const row = one(await s.rest('PATCH', 'loyalty_multipliers', { query: { id: `eq.${cid}`, select: CAMPAIGN }, body: f }), 'Campaign');
  log(db, user, 'sma.loyalty_campaign_edit', `App points campaign changed: ${label(f)}`, { campaign_id: cid, before, after: f });
  return row;
}
async function setCampaignOn(db, user, campaignId, body, s = A.fromEnv()) {
  const cid = id(campaignId, 'campaign');
  const on = yes(body.active);
  const row = one(await s.rest('PATCH', 'loyalty_multipliers', { query: { id: `eq.${cid}`, select: CAMPAIGN }, body: { is_active: on } }), 'Campaign');
  log(db, user, on ? 'sma.loyalty_campaign_on' : 'sma.loyalty_campaign_off', `App points campaign ${on ? 'switched on' : 'switched off'}: ${label(row)}`, { campaign_id: cid });
  return row;
}
async function deleteCampaign(db, user, campaignId, s = A.fromEnv()) {
  const cid = id(campaignId, 'campaign');
  const before = one(await s.rest('GET', 'loyalty_multipliers', { query: { select: CAMPAIGN, id: `eq.${cid}` } }), 'Campaign');
  await s.rest('DELETE', 'loyalty_multipliers', { query: { id: `eq.${cid}` } });
  log(db, user, 'sma.loyalty_campaign_delete', `App points campaign deleted: ${label(before)}`, { campaign_id: cid, before });
  return { ok: true };
}

module.exports = { overview, customers, history, saveSettings, adjust, addCampaign, editCampaign, setCampaignOn, deleteCampaign, settingsFields, MAX_ADJUST };
