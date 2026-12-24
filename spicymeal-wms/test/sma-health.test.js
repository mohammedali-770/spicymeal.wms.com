'use strict';
// The App health screen: the app's own health check, alerts and order problems, read as the app's ERP account.
const test = require('node:test');
const assert = require('node:assert/strict');
const { openDb } = require('../src/db');
const H = require('../src/smahealth');
const { id } = require('./smafake');

const c = { select: async () => [{ id: id(5), name_en: 'Olaya', name_ar: 'العليا' }] };

test('health: three parts are read; a missing part does not hide the others; only open problems are listed', async () => {
  const calls = [];
  const s = { rpc: async (name, args) => {
    calls.push([name, args]);
    if (name === 'operations_health_summary') throw Object.assign(new Error('Only staff may read health'), { status: 403 });
    if (name === 'operations_alerts_list') return [{ id: id(1), subsystem: 'push', condition_code: 'PUSH_FAILING', severity: 'warning' }];
    return [{ id: id(2), status: 'open' }, { id: id(3), status: 'acknowledged' }, { id: id(4), status: 'resolved' }];
  } };
  const d = await H.health(s, c);
  assert.equal(d.summary, null);
  assert.match(d.summary_error, /staff/);
  assert.equal(d.alerts.length, 1);
  assert.deepEqual(d.incidents.map((i) => i.id), [id(2), id(3)]);
  assert.deepEqual(calls[1][1], { p_status: 'open', p_severity: null, p_subsystem: null, p_limit: 100 });
  const none = { rpc: async () => { throw new Error('The Spicy Meal App did not answer in time'); } };
  await assert.rejects(H.health(none, c), (e) => e.status === 502 && /in time/.test(e.message));
});

test('health: acknowledging a problem goes through the app and is logged', async () => {
  const { db } = openDb(':memory:');
  const admin = db.prepare("SELECT * FROM users WHERE email='admin'").get();
  const calls = [];
  const s = { rpc: async (name, args) => { calls.push([name, args]); return { id: args.p_incident_id, status: 'acknowledged' }; } };
  await assert.rejects(H.acknowledge(db, admin, 'nope', {}, s), (e) => e.status === 400);
  await assert.rejects(H.acknowledge(db, admin, id(2), { note: 'x'.repeat(501) }, s), (e) => e.status === 400);
  const out = await H.acknowledge(db, admin, id(2), { note: ' Calling the branch ' }, s);
  assert.equal(out.status, 'acknowledged');
  assert.deepEqual(calls[0], ['order_integrity_acknowledge_incident', { p_incident_id: id(2), p_note: 'Calling the branch' }]);
  const log = db.prepare("SELECT action FROM audit_log WHERE entity='sma'").all();
  assert.deepEqual(log.map((l) => l.action), ['sma.incident_ack']);
});

test('health: account deletions waiting and alert email settings are read; nothing private is sent', async () => {
  const s = { rpc: async (name) => {
    if (name === 'operations_alert_settings_get') return { settings: { external_dispatch_enabled: true, dispatch_language: 'ar', dispatch_min_severity: 'warning',
      recovery_notifications_enabled: false, critical_reminder_minutes: 240, warning_reminder_minutes: 1440, timezone: 'Asia/Riyadh' } };
    return [];
  } };
  const c2 = { select: async (table, q) => {
    if (table !== 'account_deletion_requests') return [];
    assert.equal(q.status, 'eq.manual_review');
    return [{ id: id(6), requested_at: '2026-12-20T10:00:00Z', manual_review_reason: 'blocked_active_order_over_sla', user_id: id(7), identity_verified_at: '2026-12-20T10:01:00Z' },
      { id: id(8), requested_at: '2026-12-21T10:00:00Z', manual_review_reason: 'staff_account_requires_admin', user_id: null, identity_verified_at: null }];
  } };
  const d = await H.health(s, c2);
  assert.deepEqual(d.deletions, [
    { id: id(6), requested_at: '2026-12-20T10:00:00Z', reason: 'blocked_active_order_over_sla', can_retry: true },
    { id: id(8), requested_at: '2026-12-21T10:00:00Z', reason: 'staff_account_requires_admin', can_retry: false }]);
  assert.deepEqual(d.alert_email, { on: true, language: 'ar', min_severity: 'warning', recovery: false, critical_reminder_minutes: 240, warning_reminder_minutes: 1440 });
});

test('health: deciding a deletion and saving alert emails go through the app and are logged', async () => {
  const { db } = openDb(':memory:');
  const admin = db.prepare("SELECT * FROM users WHERE email='admin'").get();
  const calls = [];
  const s = { rpc: async (name, args) => { calls.push([name, args]); return name === 'operations_alert_settings_update' ? { external_dispatch_enabled: true, dispatch_language: 'en', dispatch_min_severity: 'critical', critical_reminder_minutes: 120, warning_reminder_minutes: 1440 } : { ok: true }; } };
  await assert.rejects(H.resolveDeletion(db, admin, id(6), { action: 'delete' }, s), (e) => e.status === 400);
  await assert.rejects(H.resolveDeletion(db, admin, id(6), { action: 'fail', note: '' }, s), (e) => e.status === 400 && /why/.test(e.message));
  await H.resolveDeletion(db, admin, id(6), { action: 'retry' }, s);
  await H.resolveDeletion(db, admin, id(6), { action: 'fail', note: 'Customer asked to keep it' }, s);
  assert.deepEqual(calls.map((c) => c[1].p_action), ['retry', 'fail']);
  assert.equal(calls[1][1].p_note, 'Customer asked to keep it');
  await assert.rejects(H.saveAlertEmail(db, admin, { on: true, language: 'fr', min_severity: 'critical', critical_reminder_hours: 2, warning_reminder_hours: 24 }, s), (e) => e.status === 400);
  await assert.rejects(H.saveAlertEmail(db, admin, { on: true, language: 'en', min_severity: 'critical', critical_reminder_hours: 3, warning_reminder_hours: 24 }, s), (e) => e.status === 400);
  const out = await H.saveAlertEmail(db, admin, { on: true, language: 'en', min_severity: 'critical', recovery: false, critical_reminder_hours: '2', warning_reminder_hours: '24' }, s);
  assert.equal(out.on, true);
  assert.deepEqual(calls[2], ['operations_alert_settings_update', { p_patch: { external_dispatch_enabled: true, dispatch_language: 'en', dispatch_min_severity: 'critical',
    recovery_notifications_enabled: false, critical_reminder_minutes: 120, warning_reminder_minutes: 1440 } }]);
  const log = db.prepare("SELECT action FROM audit_log WHERE entity='sma' ORDER BY id").all();
  assert.deepEqual(log.map((l) => l.action), ['sma.deletion_retry', 'sma.deletion_fail', 'sma.alert_email']);
});
