'use strict';
// The Spicy Meal App screens of the ERP: what each one reads from the app and how its figures are made.
// Reads only (see smaclient.js). Days are Riyadh days (UTC+3, no summer time), like the app's own console.

const { SmaError, fromEnv, safe } = require('./smaclient');

const ACTIVE = ['received', 'preparing', 'ready', 'out_for_delivery'];
const STATUSES = [...ACTIVE, 'delivered', 'cancelled'];
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Today in Riyadh as YYYY-MM-DD. */
const riyadhToday = (now = new Date()) => new Date(now.getTime() + 3 * 3600e3).toISOString().slice(0, 10);
/** The UTC instant at which a Riyadh day starts. */
const dayStart = (d) => new Date(Date.parse(`${d}T00:00:00Z`) - 3 * 3600e3).toISOString();
const addDays = (d, n) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
const riyadhDay = (iso) => new Date(Date.parse(iso) + 3 * 3600e3).toISOString().slice(0, 10);
function day(v, fallback) {
  if (v == null || v === '') return fallback;
  if (!DAY.test(String(v)) || Number.isNaN(Date.parse(`${v}T00:00:00Z`))) throw new SmaError(400, 'Invalid date');
  return String(v);
}
const money = (n) => Math.round((Number(n) || 0) * 100) / 100;

/** Every row of a select, a page at a time (PostgREST answers at most 1000 rows per request). */
async function all(c, table, params, max = 20000, tooMany = 'Too many orders in this period; choose a shorter one') {
  const out = [];
  for (let offset = 0; offset < max; offset += 1000) {
    const rows = await c.select(table, { ...params, limit: '1000', offset: String(offset) });
    out.push(...rows);
    if (rows.length < 1000) return out;
  }
  throw new SmaError(413, tooMany);
}

const ORDER_LIST = 'id,order_number,customer_name,customer_phone,branch_id,branch_name_en,branch_name_ar,status,order_type,total,payment_status,payment_method,payment_provider,sync_status,lazywait_sync_state,created_at,is_comped,refund_state';
const ORDER_MONEY = 'id,status,order_type,subtotal,delivery_fee,discount_amount,loyalty_discount_amount,comp_discount_amount,vat_amount,total,payment_status,payment_method,branch_id,branch_name_en,branch_name_ar,created_at,is_comped';

function sumUp(rows) {
  const live = rows.filter((o) => o.status !== 'cancelled');
  const t = { orders: live.length, cancelled: rows.length - live.length, subtotal: 0, delivery_fee: 0, discount: 0, loyalty_discount: 0, comp_discount: 0, vat: 0, total: 0 };
  for (const o of live) {
    t.subtotal += +o.subtotal || 0; t.delivery_fee += +o.delivery_fee || 0; t.discount += +o.discount_amount || 0;
    t.loyalty_discount += +o.loyalty_discount_amount || 0; t.comp_discount += +o.comp_discount_amount || 0; t.vat += +o.vat_amount || 0; t.total += +o.total || 0;
  }
  for (const k of Object.keys(t)) if (k !== 'orders' && k !== 'cancelled') t[k] = money(t[k]);
  t.average = t.orders ? money(t.total / t.orders) : 0;
  return t;
}
function groupBy(rows, keyOf, nameOf) {
  const m = new Map();
  for (const o of rows) {
    const k = keyOf(o) ?? '';
    if (!m.has(k)) m.set(k, { key: k, ...(nameOf ? nameOf(o) : {}), rows: [] });
    m.get(k).rows.push(o);
  }
  return [...m.values()].map(({ rows: r, ...g }) => ({ ...g, ...sumUp(r) })).sort((a, b) => b.total - a.total);
}
const branchName = (o) => ({ name_en: o.branch_name_en || '', name_ar: o.branch_name_ar || '' });
const payKind = (o) => (o.payment_method === 'cash' ? 'cash' : o.payment_method ? 'card' : 'other');

/** The overview: one Riyadh day, and the orders open right now. */
async function overview(q = {}, c = fromEnv()) {
  const d = day(q.date, riyadhToday());
  const [rows, open] = await Promise.all([
    all(c, 'orders', { select: ORDER_MONEY, and: `(created_at.gte.${dayStart(d)},created_at.lt.${dayStart(addDays(d, 1))})`, order: 'created_at.asc' }),
    // every open order, however old, so these counts match the "open" list
    all(c, 'orders', { select: 'id,status', status: `in.(${ACTIVE.join(',')})`, order: 'created_at.asc' }),
  ]);
  const hours = Array.from({ length: 24 }, (_, h) => ({ hour: h, orders: 0, total: 0 }));
  for (const o of rows) if (o.status !== 'cancelled') {
    const h = new Date(Date.parse(o.created_at) + 3 * 3600e3).getUTCHours();
    hours[h].orders += 1; hours[h].total = money(hours[h].total + (+o.total || 0));
  }
  const byStatus = Object.fromEntries(STATUSES.map((s) => [s, rows.filter((o) => o.status === s).length]));
  const openNow = Object.fromEntries(ACTIVE.map((s) => [s, open.filter((o) => o.status === s).length]));
  return {
    date: d, today: riyadhToday(), totals: sumUp(rows), by_status: byStatus, open_now: openNow,
    by_branch: groupBy(rows, (o) => o.branch_id, branchName),
    by_type: groupBy(rows, (o) => o.order_type),
    by_payment: groupBy(rows, payKind),
    hours,
  };
}

/** The order list: newest first, 50 a page. */
async function orders(q = {}, c = fromEnv()) {
  const params = { select: ORDER_LIST, order: 'created_at.desc', limit: '50', offset: String(Math.max(0, Math.min(100000, parseInt(q.page, 10) || 0)) * 50) };
  const filters = [];
  if (q.status === 'active') params.status = `in.(${ACTIVE.join(',')})`;
  else if (q.status) { if (!STATUSES.includes(q.status)) throw new SmaError(400, 'Invalid status'); params.status = `eq.${q.status}`; }
  if (q.branch) { if (!UUID.test(q.branch)) throw new SmaError(400, 'Invalid branch'); params.branch_id = `eq.${q.branch}`; }
  if (q.type) { if (!['delivery', 'pickup'].includes(q.type)) throw new SmaError(400, 'Invalid order type'); params.order_type = `eq.${q.type}`; }
  if (q.date) { const d = day(q.date); filters.push(`created_at.gte.${dayStart(d)}`, `created_at.lt.${dayStart(addDays(d, 1))}`); }
  if (q.q) {
    const w = safe(String(q.q).trim()).replace(/[%*]/g, '');
    if (w) params.or = `(order_number.ilike.*${w}*,customer_name.ilike.*${w}*,customer_phone.ilike.*${w}*)`;
  }
  if (filters.length) params.and = `(${filters.join(',')})`;
  const [{ rows, total }, branches] = await Promise.all([c.select('orders', params, { count: true }), c.select('branches', { select: 'id,name_en,name_ar', order: 'name_en.asc' })]);
  return { orders: rows, total, page: Number(params.offset) / 50, page_size: 50, branches };
}

const PAYMENT = 'id,provider,provider_ref,status,amount,currency,mode,card_scheme,card_last_four,failure_message_safe,last_verified_at,created_at';
/** One order with its items, each item's add-ons, and the latest card payment attempt when it is paid by card. */
async function order(id, c = fromEnv()) {
  if (!UUID.test(String(id))) throw new SmaError(404, 'Order not found');
  const [rows, items] = await Promise.all([
    c.select('orders', { select: '*', id: `eq.${id}` }),
    c.select('order_items', { select: 'id,name_en,name_ar,variant_name_en,variant_name_ar,unit_price,quantity,line_total,note,order_item_modifiers(name_en,name_ar,price)', order_id: `eq.${id}`, order: 'created_at.asc' }),
  ]);
  if (!rows.length) throw new SmaError(404, 'Order not found');
  const o = rows[0];
  // the fields the console never shows staff: idempotency and POS attempt tokens
  delete o.idempotency_key; delete o.pos_create_attempt_token;
  // safe columns only; a payment recorded as a second payment of the same order is listed under "need attention", not here
  const [payment = null] = o.payment_method === 'cash' ? [] : await c.select('payment_records', { select: PAYMENT, order_id: `eq.${o.id}`, or: '(failure_code.is.null,failure_code.neq.duplicate_payment)', order: 'created_at.desc', limit: '1' });
  return { order: o, items: items.map(({ order_item_modifiers: m, ...i }) => ({ ...i, addons: m || [] })), payment };
}

/** The menu: categories, their items, each item's sizes and add-on groups, and every add-on group with its add-ons. */
async function menu(_q = {}, c = fromEnv()) {
  const [categories, products, variants, groups, addons, links] = await Promise.all([
    c.select('categories', { select: 'id,name_en,name_ar,sort_order,is_active,lazywait_category_id', order: 'sort_order.asc,name_en.asc' }),
    all(c, 'products', { select: 'id,category_id,name_en,name_ar,description_en,description_ar,price,calories,image_url,is_active,sort_order,earns_loyalty_points,lazywait_item_id,lazywait_price_id', order: 'sort_order.asc,name_en.asc' }),
    all(c, 'product_variants', { select: 'id,product_id,name_en,name_ar,price,calories,sort_order,is_active,lazywait_price_id', order: 'sort_order.asc' }),
    all(c, 'modifier_groups', { select: 'id,name_en,name_ar,min_select,max_select,is_required,lazywait_group_id', order: 'name_en.asc' }),
    all(c, 'modifiers', { select: 'id,group_id,name_en,name_ar,price,sort_order,is_active,lazywait_addon_id', order: 'sort_order.asc,name_en.asc' }),
    all(c, 'product_modifier_groups', { select: 'product_id,group_id,sort_order', order: 'sort_order.asc' }),
  ]);
  const byKey = (rows, k) => { const m = new Map(); for (const r of rows) { if (!m.has(r[k])) m.set(r[k], []); m.get(r[k]).push(r); } return m; };
  const sizes = byKey(variants, 'product_id'), inGroup = byKey(addons, 'group_id'), groupsOf = byKey(links, 'product_id');
  return {
    categories,
    products: products.map((p) => ({ ...p, variants: sizes.get(p.id) || [], group_ids: (groupsOf.get(p.id) || []).map((l) => l.group_id) })),
    groups: groups.map((g) => ({ ...g, addons: inGroup.get(g.id) || [], items: links.filter((l) => l.group_id === g.id).length })),
  };
}

async function branches(c = fromEnv()) {
  return c.select('branches', { select: 'id,name_en,name_ar,address_en,address_ar,phone,email,is_active,delivery_enabled,pickup_enabled,delivery_temporarily_closed,delivery_closed_until,delivery_fee,min_delivery_order,estimated_delivery_minutes,lazywait_branch_id', order: 'name_en.asc' });
}

/** Every branch with its place and its active delivery zone, for the one delivery map. */
async function deliveryMap(c = fromEnv()) {
  const [list, zones] = await Promise.all([
    c.select('branches', { select: 'id,name_en,name_ar,latitude,longitude,is_active,delivery_enabled,delivery_temporarily_closed', order: 'name_en.asc' }),
    c.select('branch_delivery_zones', { select: 'id,branch_id,name,zone_geojson', is_active: 'eq.true' }),
  ]);
  return { branches: list, zones, google_key: process.env.GOOGLE_MAPS_KEY || null }; // a browser key: every map page shows it, Google limits it to our sites
}

/** Sales between two Riyadh days (both included), at most 92 days. */
async function report(q = {}, c = fromEnv()) {
  const to = day(q.to, riyadhToday());
  const from = day(q.from, `${to.slice(0, 8)}01`);
  if (from > to) throw new SmaError(400, 'The start date is after the end date');
  if ((Date.parse(to) - Date.parse(from)) / 864e5 > 91) throw new SmaError(400, 'Choose at most 92 days');
  const rows = await all(c, 'orders', { select: ORDER_MONEY, and: `(created_at.gte.${dayStart(from)},created_at.lt.${dayStart(addDays(to, 1))})`, order: 'created_at.asc' });
  const days = groupBy(rows, (o) => riyadhDay(o.created_at)).sort((a, b) => (a.key < b.key ? -1 : 1));
  const top = await bestSellers(c, rows.filter((o) => o.status !== 'cancelled').map((o) => o.id));
  return {
    from, to, totals: sumUp(rows),
    by_branch: groupBy(rows, (o) => o.branch_id, branchName),
    by_type: groupBy(rows, (o) => o.order_type),
    by_payment: groupBy(rows, payKind),
    by_day: days,
    best_sellers: top,
  };
}

/** The items sold most in these orders (cancelled ones already left out): quantity and sales with VAT, by item. */
async function bestSellers(c, orderIds, max = 20) {
  const by = new Map();
  for (let i = 0; i < orderIds.length; i += 150) { // a list of ids per request, short enough for the address
    const items = await all(c, 'order_items', { select: 'order_id,product_id,name_en,name_ar,quantity,line_total', order_id: `in.(${orderIds.slice(i, i + 150).join(',')})`, order: 'id.asc' });
    for (const it of items) {
      const key = it.product_id || `name:${it.name_en}`;
      const g = by.get(key) || { key, name_en: it.name_en, name_ar: it.name_ar, quantity: 0, total: 0, in: new Set() };
      g.quantity += Number(it.quantity) || 0; g.total = money(g.total + (+it.line_total || 0)); g.in.add(it.order_id);
      by.set(key, g);
    }
  }
  return [...by.values()].sort((a, b) => b.quantity - a.quantity || b.total - a.total).slice(0, max)
    .map(({ in: orders, ...g }) => ({ ...g, orders: orders.size }));
}

/** A mark that changes whenever an app order is placed or changes, so an open orders screen can refresh itself, and the
 *  newest orders, so the browser can tell which ones it has not seen yet and ring for them. */
async function liveMark(c = fromEnv()) {
  const [[last], newest] = await Promise.all([
    c.select('orders', { select: 'id,updated_at', order: 'updated_at.desc', limit: '1' }),
    c.select('orders', { select: 'id,order_number,branch_name_en,branch_name_ar', order: 'created_at.desc', limit: '20' }),
  ]);
  return { v: last ? `${last.updated_at}|${last.id}` : 'none', newest };
}

async function coupons(c = fromEnv()) {
  return c.select('coupons', { select: 'id,code,type,value,is_active,min_order_amount,max_discount_amount,starts_at,ends_at,usage_limit,usage_count,first_order_only,created_at', order: 'created_at.desc' });
}

async function comps(c = fromEnv()) {
  const rows = await c.select('comp_members', { select: 'id,profile_id,phone_e164,is_active,note,added_at,updated_at', order: 'added_at.desc' });
  const ids = [...new Set(rows.map((r) => r.profile_id).filter((x) => UUID.test(String(x))))];
  const people = ids.length ? await c.select('profiles', { select: 'id,full_name,phone_number', id: `in.(${ids.join(',')})` }) : [];
  const byId = new Map(people.map((p) => [p.id, p]));
  return rows.map((r) => ({ ...r, full_name: byId.get(r.profile_id)?.full_name || '', phone: r.phone_e164 || byId.get(r.profile_id)?.phone_number || '' }));
}

async function banners(c = fromEnv()) {
  return c.select('homepage_banners', { select: 'id,title_en,title_ar,image_url,is_active,sort_order,starts_at,ends_at,action_type,action_value,updated_at', order: 'sort_order.asc' });
}

module.exports = { overview, orders, order, liveMark, menu, branches, deliveryMap, report, coupons, comps, banners, riyadhToday, dayStart, ACTIVE, STATUSES, all };
