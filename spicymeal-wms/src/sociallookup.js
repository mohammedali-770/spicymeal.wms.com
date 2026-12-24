'use strict';
// Customer Inbox: what the AI may look up for a customer (owner's decision, 24 Dec 2026): the state of their recent orders and
// their loyalty points in the Spicy Meal app, and only in a WhatsApp chat, because WhatsApp proves the number the customer
// writes from. Read-only, through the app connection of smaclient.js. Nothing here can change an order or points.
// Claude is given the result only: order number, state, kind, time, branch and the points. Never a name, a number, an
// address, the items or the amount.
const SMA = require('./smaclient');

const HOURS = 48, MAX_ORDERS = 3;
const STATE = { received: 'received, waiting for the restaurant to start', preparing: 'being prepared', ready: { pickup: 'ready to collect at the branch', delivery: 'ready, waiting for the driver' },
  out_for_delivery: 'on the way with the driver', delivered: { pickup: 'collected', delivery: 'delivered' }, cancelled: 'cancelled' };
const digitsOf = (v) => String(v ?? '').replace(/\D/g, '');
/** The ways one number is written in the app: with the country code, with +, and the local form. */
function variants(ref) {
  const d = digitsOf(ref);
  if (d.length < 8 || d.length > 15) return [];
  return d.startsWith('966') ? [d, `+${d}`, `0${d.slice(3)}`, d.slice(3), `00${d}`] : [d, `+${d}`];
}
const usable = (t, on, env = process.env) => !!on && t.platform === 'WHATSAPP' && t.kind === 'DM' && variants(t.customer_ref).length > 0 && SMA.configured(env);
const riyadh = (iso) => new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Riyadh', weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }).format(new Date(iso));

/**
 * The customer's record as text for Claude. Throws when the app cannot be read, so a person answers instead.
 * More than one app account on the same number is not guessed: nothing is told.
 */
async function find(ref, { env = process.env, client = null, nowMs = Date.now() } = {}) {
  const c = client || SMA.fromEnv(env), list = variants(ref).map(SMA.safe).join(',');
  if (!list) return 'No record: the number could not be read.';
  const people = await c.select('profiles', { select: 'id,loyalty_points', phone_number: `in.(${list})`, limit: '2' });
  if (people.length !== 1) return people.length ? 'More than one app account uses this number, so nothing can be told here. A colleague must answer.' : 'No Spicy Meal app account is registered with the number this customer writes from.';
  const me = people[0], since = new Date(nowMs - HOURS * 3600e3).toISOString();
  const orders = await c.select('orders', { select: 'order_number,status,order_type,created_at,branch_id', customer_id: `eq.${SMA.safe(me.id)}`, created_at: `gte.${since}`, order: 'created_at.desc', limit: String(MAX_ORDERS) });
  const ids = [...new Set(orders.map((o) => o.branch_id).filter(Boolean))];
  const branches = ids.length ? await c.select('branches', { select: 'id,name_en,name_ar', id: `in.(${ids.map(SMA.safe).join(',')})` }) : [];
  const where = (id) => { const b = branches.find((x) => x.id === id); return b ? [b.name_en, b.name_ar].filter(Boolean).join(' / ') : null; };
  const state = (o) => { const s = STATE[o.status]; return typeof s === 'object' ? s[o.order_type === 'delivery' ? 'delivery' : 'pickup'] : s || 'not known'; };
  return [`Loyalty points now: ${Number(me.loyalty_points) || 0}`,
    orders.length ? `Orders in the app in the last ${HOURS} hours, newest first:\n${orders.map((o) => `- Order ${o.order_number}: ${state(o)}. ${o.order_type === 'delivery' ? 'Delivery' : 'Pickup'}${where(o.branch_id) ? `, branch ${where(o.branch_id)}` : ''}, placed ${riyadh(o.created_at)}.`).join('\n')}`
      : `No order in the app in the last ${HOURS} hours under this number.`].join('\n');
}

module.exports = { usable, find, variants };
