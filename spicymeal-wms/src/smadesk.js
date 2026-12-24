'use strict';
// Spicy Meal App: branches' delivery-close requests and branch reference sheets, handled from the ERP.
// A branch asks (in the app's console) to close delivery for a while; the ERP accepts or declines it through the app's
// own resolve_branch_delivery_request, so the pause is applied exactly as the call centre would apply it.
// A reference sheet is the links, phone numbers, notes and passwords a branch's cashiers look up. Passwords live in the
// app's Vault: the ERP never reads them in a list, only on an explicit "Show", which the app records and the ERP logs
// (without the value). Reads use the service key (src/smaclient.js); changes use the app's ERP account (src/smaadmin.js).

const S = require('./services');
const A = require('./smaadmin');
const SC = require('./smaclient');
const { SmaError } = SC;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MINUTES = [30, 60, 180, 360, 720, 1440];
const KINDS = ['text', 'link', 'phone', 'secret'];
const REQ = 'id,branch_id,requested_by,requested_at,requested_minutes,reason_code,note,expires_at,status,resolved_by,resolved_at,resolution_note,applied_minutes';

const id = (v, what) => { if (!UUID.test(String(v || ''))) throw new SmaError(400, `Choose a valid ${what}`); return String(v).toLowerCase(); }; // what: request, branch, entry
const one = (rows, what) => { if (!Array.isArray(rows) || !rows.length) throw new SmaError(404, `${what} not found in the app`); return rows[0]; }; // what: Request, Branch, Entry
const yes = (v) => v === true || v === 'true' || v === 'on' || v === '1' || v === 1;
const note = (v) => { const s = String(v ?? '').trim(); if (s.length > 500) throw new SmaError(400, 'The note is too long (500 characters at most)'); return s || null; };
function log(db, user, action, summary, details) {
  S.audit(db, user, action, 'sma', null, summary, details);
}
/** Names of the app accounts in a list of ids, for "asked by" and "answered by". */
async function names(c, ids) {
  const list = [...new Set(ids.filter((x) => UUID.test(String(x || ''))))];
  if (!list.length) return {};
  const rows = await c.select('profiles', { select: 'id,full_name', id: `in.(${list.join(',')})` });
  return Object.fromEntries(rows.map((p) => [p.id, p.full_name || '']));
}

// ───────────── delivery-close requests ─────────────
/** Requests still waiting for an answer, and the last 20 answered ones. */
async function requests(c = SC.fromEnv()) {
  const [pending, answered] = await Promise.all([
    c.select('branch_delivery_requests', { select: REQ, status: 'eq.pending', order: 'requested_at.asc' }),
    c.select('branch_delivery_requests', { select: REQ, status: 'neq.pending', order: 'resolved_at.desc', limit: '20' }),
  ]);
  const who = await names(c, [...pending, ...answered].flatMap((r) => [r.requested_by, r.resolved_by]));
  const now = Date.now();
  const add = (r) => ({ ...r, requested_by_name: who[r.requested_by] || '', resolved_by_name: who[r.resolved_by] || '', overdue: r.status === 'pending' && Date.parse(r.expires_at) <= now });
  return { pending: pending.map(add), answered: answered.map(add), minutes: MINUTES };
}

/** Accepts (closes delivery for the asked time, or another time) or declines a branch's request. */
async function answerRequest(db, user, requestId, body, s = A.fromEnv()) {
  const rid = id(requestId, 'request');
  const accept = yes(body.accept);
  const n = note(body.note);
  let m = null;
  if (accept && body.minutes != null && String(body.minutes) !== '') {
    m = Number(body.minutes);
    if (!MINUTES.includes(m)) throw new SmaError(400, 'Choose how long');
  }
  if (!accept && !n) throw new SmaError(400, 'Write why the request is declined');
  const out = await s.rpc('resolve_branch_delivery_request', { p_request_id: rid, p_accept: accept, p_minutes: m, p_note: n });
  const status = out?.status || (accept ? 'accepted' : 'declined');
  if (status === 'expired') {
    log(db, user, 'sma.delivery_request_expired', 'App delivery-close request had expired before it was answered', { request_id: rid });
    throw new SmaError(409, 'This request expired before it was answered. Ask the branch to send a new one.');
  }
  log(db, user, accept ? 'sma.delivery_request_accept' : 'sma.delivery_request_decline',
    accept ? `App delivery-close request accepted (${out?.applied_minutes ?? m ?? ''} minutes)` : 'App delivery-close request declined',
    { request_id: rid, minutes: out?.applied_minutes ?? m, note: n });
  return out ?? { ok: true, status };
}

// ───────────── reference sheets ─────────────
/** A branch's reference sheet. Passwords come without their value. */
async function references(branchId, c = SC.fromEnv()) {
  const bid = id(branchId, 'branch');
  const rows = await c.select('branch_reference_entries', { select: 'id,kind,label_en,label_ar,value_plain,sort_order,updated_at', branch_id: `eq.${bid}`, order: 'sort_order.asc' });
  return rows.map((r) => ({ id: r.id, kind: r.kind, label_en: r.label_en, label_ar: r.label_ar, value: r.kind === 'secret' ? null : r.value_plain, sort_order: r.sort_order, updated_at: r.updated_at }));
}

/** Checks a reference entry from the form. */
function entryFields(body, { kind: fixedKind } = {}) {
  const kind = fixedKind || String(body.kind || '');
  if (!KINDS.includes(kind)) throw new SmaError(400, 'Choose what kind of entry it is');
  const label = (v, what) => { // what: English label, Arabic label
    const s = String(v ?? '').trim();
    if (!s) throw new SmaError(400, `Enter the ${what}`);
    if (s.length > 120) throw new SmaError(400, 'Too long (120 characters at most)');
    return s;
  };
  // a password is kept exactly as typed: a space at either end is part of it
  const raw = String(body.value ?? ''), value = kind === 'secret' ? raw : raw.trim();
  if (!raw.trim()) throw new SmaError(400, kind === 'secret' ? 'Enter the password' : 'Enter the value');
  if (value.length > 2000) throw new SmaError(400, 'Too long (2000 characters at most)');
  if (kind === 'link' && !/^https?:\/\/[^\s]+$/i.test(value)) throw new SmaError(400, 'A link must start with https:// or http://');
  if (kind === 'phone' && !/^\+?[0-9 ()-]{3,30}$/.test(value)) throw new SmaError(400, 'Enter a phone number with digits only');
  return { kind, label_en: label(body.label_en, 'English label'), label_ar: label(body.label_ar, 'Arabic label'), value };
}

async function addReference(db, user, branchId, body, s = A.fromEnv()) {
  const bid = id(branchId, 'branch');
  const e = entryFields(body);
  const out = await s.rpc('admin_upsert_branch_reference', { p_branch_id: bid, p_kind: e.kind, p_label_en: e.label_en, p_label_ar: e.label_ar, p_value: e.value });
  log(db, user, 'sma.reference_add', `App reference entry added: ${e.label_en}`, { branch_id: bid, entry_id: out?.id, kind: e.kind, label_en: e.label_en });
  return out ?? { ok: true };
}

/** Changes an entry. Its kind stays; a password has to be typed again (the ERP never reads it back into a form). */
async function editReference(db, user, entryId, body, s = A.fromEnv()) {
  const eid = id(entryId, 'entry');
  const before = one(await s.rest('GET', 'branch_reference_entries', { query: { select: 'id,branch_id,kind,label_en,sort_order', id: `eq.${eid}` } }), 'Entry');
  const e = entryFields(body, { kind: before.kind });
  const out = await s.rpc('admin_upsert_branch_reference', { p_branch_id: before.branch_id, p_kind: e.kind, p_label_en: e.label_en, p_label_ar: e.label_ar, p_value: e.value, p_entry_id: eid });
  log(db, user, 'sma.reference_edit', `App reference entry changed: ${e.label_en}`, { branch_id: before.branch_id, entry_id: eid, kind: e.kind, label_en: e.label_en, value_changed: e.kind === 'secret' ? true : undefined });
  return out ?? { ok: true };
}

/** Moves an entry up or down the sheet by swapping places with its neighbour. The app's function needs an entry's
 *  value to save its place, so an entry next to a password, or a password itself, is not moved here. */
async function moveReference(db, user, entryId, body, s = A.fromEnv()) {
  const eid = id(entryId, 'entry');
  const dir = String(body.direction || body.dir || '');
  if (dir !== 'up' && dir !== 'down') throw new SmaError(400, 'Choose up or down');
  const me = one(await s.rest('GET', 'branch_reference_entries', { query: { select: 'id,branch_id', id: `eq.${eid}` } }), 'Entry');
  const list = await s.rest('GET', 'branch_reference_entries', { query: { select: 'id,kind,label_en,label_ar,value_plain,sort_order', branch_id: `eq.${me.branch_id}`, order: 'sort_order.asc,created_at.asc' } });
  const i = list.findIndex((r) => r.id === eid), j = dir === 'up' ? i - 1 : i + 1;
  if (i < 0 || j < 0 || j >= list.length) return { ok: true };
  const a = list[i], b = list[j];
  if (a.kind === 'secret' || b.kind === 'secret') throw new SmaError(409, 'Passwords keep their place: moving one needs the password typed again.');
  let oa = Number(b.sort_order) || 0, ob = Number(a.sort_order) || 0;
  if (oa === ob) { oa = dir === 'up' ? ob - 1 : ob + 1; }
  const save = (r, n) => s.rpc('admin_upsert_branch_reference', { p_branch_id: me.branch_id, p_kind: r.kind, p_label_en: r.label_en, p_label_ar: r.label_ar, p_value: r.value_plain, p_entry_id: r.id, p_sort_order: n });
  await save(a, oa);
  await save(b, ob);
  log(db, user, 'sma.reference_move', `App reference entry moved ${dir}`, { branch_id: me.branch_id, entry_id: eid });
  return { ok: true };
}

async function deleteReference(db, user, entryId, s = A.fromEnv()) {
  const eid = id(entryId, 'entry');
  const before = one(await s.rest('GET', 'branch_reference_entries', { query: { select: 'id,branch_id,kind,label_en', id: `eq.${eid}` } }), 'Entry');
  await s.rpc('admin_delete_branch_reference', { p_entry_id: eid });
  log(db, user, 'sma.reference_delete', `App reference entry deleted: ${before.label_en}`, { branch_id: before.branch_id, entry_id: eid, kind: before.kind, label_en: before.label_en });
  return { ok: true };
}

/** Shows one password. The app records the reveal; the ERP logs who asked (never the value). */
async function revealReference(db, user, entryId, s = A.fromEnv()) {
  const eid = id(entryId, 'entry');
  const out = await s.rpc('branch_reference_reveal', { p_entry_id: eid });
  log(db, user, 'sma.reference_reveal', 'App branch password shown', { entry_id: eid });
  return { id: eid, value: out?.value ?? null };
}

module.exports = { requests, answerRequest, references, entryFields, addReference, editReference, moveReference, deleteReference, revealReference, MINUTES, KINDS };
