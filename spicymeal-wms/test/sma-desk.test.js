'use strict';
// Branches' delivery-close requests and branch reference sheets, handled from the ERP through the app's ERP account.
// A fake app; no network, data made up.
const test = require('node:test');
const assert = require('node:assert/strict');
const { openDb } = require('../src/db');
const D = require('../src/smadesk');
const { fakeApp, id } = require('./smafake');

const BR = id(5);
const soon = () => new Date(Date.now() + 10 * 60e3).toISOString();
function setup() {
  const { db } = openDb(':memory:');
  const app = fakeApp({
    branch_delivery_requests: [
      { id: id(31), branch_id: BR, requested_by: id(1), requested_minutes: 60, reason_code: 'no_driver', note: 'Driver sick', expires_at: soon(), status: 'pending' },
      { id: id(32), branch_id: BR, requested_by: id(1), requested_minutes: 30, reason_code: 'weather', note: null, expires_at: '2026-01-01T00:00:00Z', status: 'pending' },
    ],
    branch_reference_entries: [
      { id: id(41), branch_id: BR, kind: 'link', label_en: 'Menu', label_ar: 'القائمة', value_plain: 'https://example.com/menu', sort_order: 1 },
      { id: id(42), branch_id: BR, kind: 'secret', label_en: 'Till', label_ar: 'الكاشير', value_plain: null, secret_id: id(90), sort_order: 2 },
      { id: id(43), branch_id: BR, kind: 'phone', label_en: 'Manager', label_ar: 'المدير', value_plain: '+966500000000', sort_order: 3 },
    ],
  });
  return { db, admin: db.prepare("SELECT * FROM users WHERE email='admin'").get(), ...app };
}
const audit = (db) => db.prepare("SELECT action, summary, details FROM audit_log WHERE entity='sma' ORDER BY id").all();

test('delivery requests: listed with names, waiting ones first, expired ones marked', async () => {
  const rows = {
    branch_delivery_requests: [{ id: id(31), status: 'pending', requested_by: id(1), expires_at: soon() }, { id: id(32), status: 'pending', requested_by: id(1), expires_at: '2026-01-01T00:00:00Z' }, { id: id(33), status: 'accepted', requested_by: id(1), resolved_by: id(2) }],
    profiles: [{ id: id(1), full_name: 'Branch Olaya' }, { id: id(2), full_name: 'Call centre' }],
  };
  const c = { select: async (table, p) => rows[table].filter((r) => (p.status === 'eq.pending' ? r.status === 'pending' : p.status === 'neq.pending' ? r.status !== 'pending' : true)) };
  const out = await D.requests(c);
  assert.deepEqual(out.pending.map((r) => [r.id, r.overdue, r.requested_by_name]), [[id(31), false, 'Branch Olaya'], [id(32), true, 'Branch Olaya']]);
  assert.equal(out.answered[0].resolved_by_name, 'Call centre');
  assert.ok(out.minutes.includes(1440));
});

test('delivery requests: accept for the asked or another time, decline with a reason, expired ones refused', async () => {
  const { db, admin, s, t } = setup();
  await assert.rejects(D.answerRequest(db, admin, id(31), { accept: false }, s), (e) => e.status === 400 && /why/.test(e.message));
  await assert.rejects(D.answerRequest(db, admin, id(31), { accept: true, minutes: '45' }, s), (e) => e.status === 400 && /how long/.test(e.message));
  const out = await D.answerRequest(db, admin, id(31), { accept: true, minutes: '180', note: 'OK' }, s);
  assert.equal(out.applied_minutes, 180);
  assert.deepEqual(t.rpcs.at(-1), ['resolve_branch_delivery_request', { p_request_id: id(31), p_accept: true, p_minutes: 180, p_note: 'OK' }]);
  await assert.rejects(D.answerRequest(db, admin, id(32), { accept: 'true' }, s), (e) => e.status === 409 && /expired/.test(e.message));
  assert.deepEqual(audit(db).map((a) => a.action), ['sma.delivery_request_accept', 'sma.delivery_request_expired']);
  // a declined request carries its reason
  t.branch_delivery_requests[0].status = 'pending';
  await D.answerRequest(db, admin, id(31), { accept: false, note: 'Drivers are free now' }, s);
  assert.equal(t.branch_delivery_requests[0].status, 'declined');
  assert.equal(t.rpcs.at(-1)[1].p_minutes, null);
});

test('reference sheet: passwords are never listed; entries are checked, added, changed and deleted', async () => {
  const { db, admin, s, t } = setup();
  const c = { select: async (table) => t[table] };
  const refs = await D.references(BR, c);
  assert.equal(refs.find((r) => r.kind === 'secret').value, null, 'a password is never read in a list');
  assert.ok(!JSON.stringify(refs).includes(id(90)), 'not even its vault id');
  await assert.rejects(D.addReference(db, admin, BR, { kind: 'link', label_en: 'Site', label_ar: 'الموقع', value: 'javascript:alert(1)' }, s), (e) => e.status === 400 && /https/.test(e.message));
  await assert.rejects(D.addReference(db, admin, BR, { kind: 'phone', label_en: 'X', label_ar: 'س', value: 'call me' }, s), (e) => e.status === 400);
  await assert.rejects(D.addReference(db, admin, BR, { kind: 'text', label_en: 'X', label_ar: '', value: 'v' }, s), (e) => e.status === 400 && /Arabic/.test(e.message));
  await assert.rejects(D.addReference(db, admin, BR, { kind: 'secret', label_en: 'Wi-Fi', label_ar: 'الواي فاي', value: '' }, s), (e) => e.status === 400 && /password/.test(e.message));
  await D.addReference(db, admin, BR, { kind: 'secret', label_en: 'Wi-Fi', label_ar: 'الواي فاي', value: 'pa55word' }, s);
  assert.equal(t.rpcs.at(-1)[1].p_value, 'pa55word');
  await assert.rejects(D.addReference(db, admin, BR, { kind: 'secret', label_en: 'Wi-Fi', label_ar: 'الواي فاي', value: '   ' }, s), (e) => e.status === 400 && /password/.test(e.message));
  await D.addReference(db, admin, BR, { kind: 'secret', label_en: 'Wi-Fi', label_ar: 'الواي فاي', value: ' pa55 ' }, s);
  assert.equal(t.rpcs.at(-1)[1].p_value, ' pa55 ', 'a password keeps the spaces typed at either end');
  await D.addReference(db, admin, BR, { kind: 'text', label_en: 'Note', label_ar: 'ملاحظة', value: '  open at 6  ' }, s);
  assert.equal(t.rpcs.at(-1)[1].p_value, 'open at 6', 'other values are trimmed');
  await D.editReference(db, admin, id(43), { kind: 'secret', label_en: 'Area manager', label_ar: 'مدير المنطقة', value: '+966511111111' }, s);
  assert.equal(t.rpcs.at(-1)[1].p_kind, 'phone', 'the kind of an entry never changes');
  await D.deleteReference(db, admin, id(41), s);
  assert.deepEqual(t.rpcs.at(-1), ['admin_delete_branch_reference', { p_entry_id: id(41) }]);
  assert.ok(!audit(db).some((a) => /pa55word/.test(a.details)), 'a password is never written to the ERP log');
});

test('reference sheet: show a password (logged without it) and move entries, never next to a password', async () => {
  const { db, admin, s, t } = setup();
  const r = await D.revealReference(db, admin, id(42), s);
  assert.equal(r.value, 'till-pass-1');
  const log = audit(db).at(-1);
  assert.equal(log.action, 'sma.reference_reveal');
  assert.ok(!/till-pass-1/.test(log.details));
  await assert.rejects(D.moveReference(db, admin, id(43), { dir: 'up' }, s), (e) => e.status === 409 && /Passwords/.test(e.message));
  t.branch_reference_entries[1].kind = 'text'; t.branch_reference_entries[1].value_plain = 'Ask the manager';
  await D.moveReference(db, admin, id(43), { dir: 'up' }, s);
  assert.deepEqual(t.branch_reference_entries.map((e) => [e.id, e.sort_order]), [[id(41), 1], [id(42), 3], [id(43), 2]]);
});
