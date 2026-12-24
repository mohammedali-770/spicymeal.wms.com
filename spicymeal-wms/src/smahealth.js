'use strict';
// Spicy Meal App: one "App health" screen in the ERP. It reads the app's own health check (operations_health_summary:
// each part of the app, its scheduled jobs, and what needs attention), its open alerts (operations_alerts_list) and its
// open order problems (order_integrity_list_incidents). A problem can be acknowledged (someone is on it) through the
// app's order_integrity_acknowledge_incident. All of these need an app administrator, so they run as the app's ERP
// account (src/smaadmin.js).

const S = require('./services');
const A = require('./smaadmin');
const SC = require('./smaclient');
const { SmaError } = SC;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Reads the three parts in parallel; a part the app cannot give is reported as missing instead of failing the screen. */
async function health(s = A.fromEnv(), c = SC.fromEnv()) {
  const part = (p) => p.then((v) => ({ ok: true, v }), (e) => ({ ok: false, error: e?.message || 'Could not read it' }));
  const [summary, alerts, incidents, branches] = await Promise.all([
    part(s.rpc('operations_health_summary', {})),
    part(s.rpc('operations_alerts_list', { p_status: 'open', p_severity: null, p_subsystem: null, p_limit: 100 })),
    part(s.rpc('order_integrity_list_incidents', { p_status: null, p_severity: null, p_rule_code: null, p_branch_id: null, p_limit: 100 })),
    part(c.select('branches', { select: 'id,name_en,name_ar', order: 'name_en.asc' })),
  ]);
  if (!summary.ok && !alerts.ok && !incidents.ok) throw new SmaError(502, summary.error);
  const open = (incidents.ok ? incidents.v || [] : []).filter((i) => i.status === 'open' || i.status === 'acknowledged');
  return {
    summary: summary.ok ? summary.v : null, summary_error: summary.ok ? null : summary.error,
    alerts: alerts.ok ? alerts.v || [] : [], alerts_error: alerts.ok ? null : alerts.error,
    incidents: open, incidents_error: incidents.ok ? null : incidents.error,
    branches: branches.ok ? branches.v : [],
  };
}

/** Marks an open order problem as acknowledged (someone is dealing with it). It stays listed until the app clears it. */
async function acknowledge(db, user, incidentId, body, s = A.fromEnv()) {
  if (!UUID.test(String(incidentId || ''))) throw new SmaError(400, 'Choose a valid problem');
  const iid = String(incidentId).toLowerCase();
  const note = String(body?.note ?? '').trim();
  if (note.length > 500) throw new SmaError(400, 'The note is too long (500 characters at most)');
  const out = await s.rpc('order_integrity_acknowledge_incident', { p_incident_id: iid, p_note: note || null });
  S.audit(db, user, 'sma.incident_ack', 'sma', null, 'App order problem acknowledged', { incident_id: iid, note: note || null });
  return out ?? { ok: true };
}

module.exports = { health, acknowledge };
