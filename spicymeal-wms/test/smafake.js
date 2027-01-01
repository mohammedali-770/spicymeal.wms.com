'use strict';
// A fake Spicy Meal App for tests: PostgREST-like tables in memory (eq., in., like. filters; order; limit), picture
// storage, the two menu ordering actions, and the app's ERP account sign-in. No network.
const assert = require('node:assert/strict');
const A = require('../src/smaadmin');

const BASE = 'https://abcdefghijklmnopqrst.supabase.co';
const SECRET = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const PNG = 'data:image/png;base64,' + Buffer.from('not really a png, but bytes').toString('base64');

/** A fake app with PostgREST-like tables (eq., in., like. filters; order; limit), storage, and the two ordering actions. */
function fakeApp(seed = {}) {
  const t = { categories: [], products: [], product_variants: [], modifier_groups: [], modifiers: [], product_modifier_groups: [], homepage_banners: [], coupons: [], app_settings: [], loyalty_multipliers: [], branches: [], profiles: [], loyalty_transactions: [], branch_delivery_requests: [], branch_delivery_zones: [], branch_reference_entries: [], rpcs: [], ...structuredClone(seed) };
  const files = new Set(), calls = [];
  let next = 100;
  const match = (row, params) => [...params].every(([k, v]) => {
    if (['select', 'order', 'limit', 'offset'].includes(k)) return true;
    if (v.startsWith('eq.')) return String(row[k]) === v.slice(3);
    if (v.startsWith('neq.')) return String(row[k]) !== v.slice(4);
    if (v.startsWith('in.(')) return v.slice(4, -1).split(',').includes(String(row[k]));
    if (v.startsWith('like.')) { const p = v.slice(5).replace(/\*/g, ''); return String(row[k] || '').includes(p); }
    return true;
  });
  // the app's rule: one first-order gift switched on at a time
  const giftTaken = (c) => c.first_order_only && c.is_active && t.coupons.some((r) => r.id !== c.id && r.first_order_only && r.is_active);
  const GIFT_TAKEN = { code: '23505', message: 'duplicate key value violates unique constraint "coupons_one_active_first_order_idx"' };
  const fetchImpl = async (url, init) => {
    const u = new URL(url), m = init.method;
    const reply = (status, b) => ({ ok: status < 300, status, text: async () => (b == null ? '' : JSON.stringify(b)) });
    if (u.pathname === '/auth/v1/token') return reply(200, { access_token: 'aal1', user: { factors: [{ id: 'f1', factor_type: 'totp', status: 'verified' }] } });
    if (u.pathname.endsWith('/challenge')) return reply(200, { id: 'ch1' });
    if (u.pathname.endsWith('/verify')) return reply(200, { access_token: 'aal2', expires_in: 3600 });
    if (init.headers.Authorization !== 'Bearer aal2') return reply(401, { message: 'not signed in' });
    calls.push(`${m} ${u.pathname}`);
    if (u.pathname.startsWith('/storage/v1/object/')) {
      const rest = u.pathname.slice('/storage/v1/object/'.length);
      if (m === 'POST') { assert.equal(init.headers['x-upsert'], 'false'); assert.ok(Buffer.isBuffer(init.body)); files.add(rest); return reply(200, { Key: rest }); }
      if (m === 'DELETE') { for (const p of JSON.parse(init.body).prefixes) files.delete(`${rest}/${p}`); return reply(200, []); }
    }
    if (u.pathname.startsWith('/rest/v1/rpc/')) {
      const name = u.pathname.split('/').pop(), args = JSON.parse(init.body);
      t.rpcs.push([name, args]);
      if (name === 'reorder_categories') args.p_ids.forEach((x, i) => { t.categories.find((c) => c.id === x).sort_order = i + 1; });
      if (name === 'reorder_products') args.p_ids.forEach((x, i) => { t.products.find((p) => p.id === x).sort_order = i + 1; });
      if (name === 'adjust_loyalty_points') { // the app's rule: a balance never goes below zero, and a ledger row is written
        const p = t.profiles.find((r) => r.id === args.p_customer_id);
        if (!p) return reply(400, { message: 'Customer not found' });
        const old = p.loyalty_points; p.loyalty_points = Math.max(0, old + args.p_delta);
        t.loyalty_transactions.push({ profile_id: p.id, type: 'adjustment', points: p.loyalty_points - old, balance_after: p.loyalty_points, reason: args.p_reason });
        return reply(200, p);
      }
      if (name === 'resolve_branch_delivery_request') { // the app's rule: only a pending, unexpired request is answered
        const r = t.branch_delivery_requests.find((x) => x.id === args.p_request_id);
        if (!r) return reply(400, { code: 'P0002', message: 'Request not found' });
        if (r.status !== 'pending') return reply(400, { code: '22023', message: 'This request has already been answered' });
        if (Date.parse(r.expires_at) <= Date.now()) { r.status = 'expired'; return reply(200, { id: r.id, status: 'expired', applied: false }); }
        Object.assign(r, { status: args.p_accept ? 'accepted' : 'declined', resolution_note: args.p_note, applied_minutes: args.p_accept ? (args.p_minutes ?? r.requested_minutes) : null });
        return reply(200, args.p_accept ? { id: r.id, status: 'accepted', applied_minutes: r.applied_minutes } : { id: r.id, status: 'declined' });
      }
      if (name === 'admin_upsert_branch_reference' && args.p_entry_id && args.p_sort_order != null) t.branch_reference_entries.find((x) => x.id === args.p_entry_id).sort_order = args.p_sort_order;
      if (name === 'branch_reference_reveal') return reply(200, { id: args.p_entry_id, kind: 'secret', value: 'till-pass-1', audited: true });
      if (name === 'admin_loyalty_stats') return reply(200, { member_count: t.profiles.filter((r) => r.role === 'customer').length, points_total: t.profiles.reduce((n, r) => n + (r.loyalty_points || 0), 0) });
      return reply(200, null);
    }
    const table = u.pathname.split('/').pop(), rows = t[table];
    if (!rows) return reply(404, { message: 'no table' });
    if (m === 'GET') {
      let out = rows.filter((r) => match(r, u.searchParams));
      const o = u.searchParams.get('order');
      if (o) { const [col, dir] = o.split(',')[0].split('.'); out = out.slice().sort((a, b) => (a[col] > b[col] ? 1 : a[col] < b[col] ? -1 : 0) * (dir === 'desc' ? -1 : 1)); }
      if (u.searchParams.get('limit')) out = out.slice(0, Number(u.searchParams.get('limit')));
      return reply(200, out);
    }
    if (m === 'POST') {
      const body = JSON.parse(init.body);
      if (body.price != null && body.price < 0) return reply(400, { code: '23514', message: 'violates check constraint' });
      if (table === 'coupons' && rows.some((r) => r.code === body.code)) return reply(409, { code: '23505', message: 'duplicate key value violates unique constraint' });
      if (table === 'coupons' && giftTaken(body)) return reply(409, GIFT_TAKEN);
      const row = { id: id(next++), ...body };
      rows.push(row); return reply(201, [row]);
    }
    if (m === 'PATCH' && table === 'coupons') {
      const body = JSON.parse(init.body), hit = rows.filter((r) => match(r, u.searchParams));
      if (hit.some((r) => giftTaken({ ...r, ...body }))) return reply(409, GIFT_TAKEN);
      if (body.code && hit.some((r) => r.used && r.code !== body.code)) return reply(409, { code: '23503', message: 'A coupon code referenced by an order cannot be changed' });
      hit.forEach((r) => Object.assign(r, body)); return reply(200, hit);
    }
    if (m === 'PATCH') { const hit = rows.filter((r) => match(r, u.searchParams)); hit.forEach((r) => Object.assign(r, JSON.parse(init.body))); return reply(200, hit); }
    if (m === 'DELETE') {
      const hit = rows.filter((r) => match(r, u.searchParams));
      if (table === 'branches' && hit.some((b) => b.has_orders)) return reply(409, { code: '23503', message: 'violates foreign key constraint "orders_branch_id_fkey"' });
      if (table === 'categories' && hit.some((c) => t.products.some((p) => p.category_id === c.id))) return reply(409, { code: '23503', message: 'update or delete on table "categories" violates foreign key constraint' });
      t[table] = rows.filter((r) => !hit.includes(r));
      return reply(200, hit);
    }
    return reply(400, null);
  };
  const s = A.session({ url: BASE, apikey: 'svc', email: 'erp@app', password: 'pw', secret: SECRET, fetchImpl });
  return { s, t, files, calls };
}
module.exports = { fakeApp, id, PNG, BASE };
