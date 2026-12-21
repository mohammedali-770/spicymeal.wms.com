'use strict';
// The changes an ERP administrator can make in the Spicy Meal App. Each one is the app's OWN action, called as the ERP
// account (smaadmin.js), so the app's rules decide what is allowed (an order can only move forward; cancelling a paid card
// order enrols its automatic refund; ...). Here we only check the shape of the request, call the action, and write who
// asked into the ERP's change log.

const S = require('./services');
const A = require('./smaadmin');
const { SmaError } = require('./smaclient');

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NEXT = { received: ['preparing', 'cancelled'], preparing: ['ready', 'cancelled'], ready: ['out_for_delivery', 'delivered', 'cancelled'], out_for_delivery: ['delivered', 'cancelled'] };
const STATUSES = ['received', 'preparing', 'ready', 'out_for_delivery', 'delivered', 'cancelled'];
const ITEM_REASONS = ['out_of_stock', 'supplier_delay', 'equipment_down', 'quality_hold', 'other'];
const DELIVERY_REASONS = ['no_driver', 'weather', 'kitchen_overload', 'area_incident', 'other'];
const MINUTES = [30, 60, 180, 360, 720];

const id = (v, what) => { if (!UUID.test(String(v || ''))) throw new SmaError(400, `Choose a valid ${what}`); return String(v).toLowerCase(); }; // what: order, branch, size, item, customer (each message is translated whole)
const note = (v) => { const s = String(v ?? '').trim(); if (s.length > 300) throw new SmaError(400, 'The note is too long (300 characters at most)'); return s || null; };
const minutes = (v) => { const n = Number(v); if (!MINUTES.includes(n)) throw new SmaError(400, 'Choose how long'); return n; };
const oneOf = (v, list, what) => { if (!list.includes(v)) throw new SmaError(400, `Choose a ${what}`); return v; }; // what: status, reason

/** Writes the ERP's own record of an app change. The app's ids are text, so they go in the details. */
function log(db, user, action, summary, details) {
  S.audit(db, user, action, 'sma', null, summary, details);
}

async function setOrderStatus(db, user, orderId, body, s = A.fromEnv()) {
  const oid = id(orderId, 'order');
  const status = oneOf(String(body.status || ''), STATUSES, 'status');
  await s.rpc('admin_set_order_status', { p_order_id: oid, p_status: status });
  log(db, user, 'sma.order_status', `App order ${String(body.order_number || oid).slice(0, 40)} → ${status}`, { order_id: oid, status });
  return { ok: true };
}

async function retryPos(db, user, orderId, s = A.fromEnv()) {
  const oid = id(orderId, 'order');
  await s.rpc('requeue_lazywait_order', { p_order_id: oid });
  log(db, user, 'sma.pos_retry', 'App order sent to the POS again', { order_id: oid });
  return { ok: true };
}

async function posHandled(db, user, orderId, body, s = A.fromEnv()) {
  const oid = id(orderId, 'order');
  const n = note(body.note);
  if (!n) throw new SmaError(400, 'Write what was done by hand');
  const out = await s.rpc('admin_mark_pos_handled_manually', { p_order_id: oid, p_note: n });
  log(db, user, 'sma.pos_handled', 'App order marked as handled by hand at the POS', { order_id: oid, note: n });
  return out ?? { ok: true };
}

async function pauseDelivery(db, user, branchId, body, s = A.fromEnv()) {
  const bid = id(branchId, 'branch');
  const m = minutes(body.minutes), reason = oneOf(String(body.reason || ''), DELIVERY_REASONS, 'reason'), n = note(body.note);
  const out = await s.rpc('set_branch_delivery_pause', { p_branch_id: bid, p_minutes: m, p_reason_code: reason, p_note: n });
  log(db, user, 'sma.delivery_pause', `App delivery paused for ${m} minutes`, { branch_id: bid, minutes: m, reason, note: n });
  return out ?? { ok: true };
}
async function resumeDelivery(db, user, branchId, s = A.fromEnv()) {
  const bid = id(branchId, 'branch');
  const out = await s.rpc('clear_branch_delivery_pause', { p_branch_id: bid });
  log(db, user, 'sma.delivery_resume', 'App delivery resumed', { branch_id: bid });
  return out ?? { ok: true };
}

/** Closes an item (or one size of it) at one branch for a while; it reopens by itself. */
async function closeItem(db, user, body, s = A.fromEnv()) {
  const bid = id(body.branch_id, 'branch');
  const m = minutes(body.minutes), reason = oneOf(String(body.reason || ''), ITEM_REASONS, 'reason'), n = note(body.note);
  if (body.variant_id) {
    const vid = id(body.variant_id, 'size');
    const out = await s.rpc('set_variant_snooze', { p_branch_id: bid, p_variant_id: vid, p_minutes: m, p_reason_code: reason, p_note: n });
    log(db, user, 'sma.size_close', `App size closed for ${m} minutes`, { branch_id: bid, variant_id: vid, minutes: m, reason, note: n });
    return out ?? { ok: true };
  }
  const pid = id(body.product_id, 'item');
  const out = await s.rpc('set_product_snooze', { p_branch_id: bid, p_product_id: pid, p_minutes: m, p_reason_code: reason, p_note: n });
  log(db, user, 'sma.item_close', `App item closed for ${m} minutes`, { branch_id: bid, product_id: pid, minutes: m, reason, note: n });
  return out ?? { ok: true };
}
async function reopenItem(db, user, body, s = A.fromEnv()) {
  const bid = id(body.branch_id, 'branch');
  if (body.variant_id) {
    const vid = id(body.variant_id, 'size');
    const out = await s.rpc('clear_variant_snooze', { p_branch_id: bid, p_variant_id: vid });
    log(db, user, 'sma.size_reopen', 'App size reopened', { branch_id: bid, variant_id: vid });
    return out ?? { ok: true };
  }
  const pid = id(body.product_id, 'item');
  const out = await s.rpc('clear_product_snooze', { p_branch_id: bid, p_product_id: pid });
  log(db, user, 'sma.item_reopen', 'App item reopened', { branch_id: bid, product_id: pid });
  return out ?? { ok: true };
}

/** Adds a comped customer by phone, or switches one on or off. */
async function setComp(db, user, body, s = A.fromEnv()) {
  const active = body.active !== false && body.active !== 'false';
  const reason = note(body.note);
  const args = { p_active: active, p_reason: reason };
  if (body.profile_id) args.p_user_id = id(body.profile_id, 'customer');
  else {
    const phone = String(body.phone || '').replace(/[\s-]/g, '');
    if (!/^\+?\d{9,15}$/.test(phone)) throw new SmaError(400, 'Enter the customer\'s mobile number');
    args.p_phone = phone;
  }
  const out = await s.rpc('admin_set_comp_member', args);
  log(db, user, active ? 'sma.comp_on' : 'sma.comp_off', active ? 'App customer comped' : 'App customer no longer comped', { profile_id: args.p_user_id || null, phone: args.p_phone ? `…${args.p_phone.slice(-4)}` : null });
  return out ?? { ok: true };
}

module.exports = { setOrderStatus, retryPos, posHandled, pauseDelivery, resumeDelivery, closeItem, reopenItem, setComp, NEXT, ITEM_REASONS, DELIVERY_REASONS, MINUTES };
