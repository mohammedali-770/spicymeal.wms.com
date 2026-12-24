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
