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
  const [summary, alerts, incidents, branches, deletions, settings] = await Promise.all([
    part(s.rpc('operations_health_summary', {})),
    part(s.rpc('operations_alerts_list', { p_status: 'open', p_severity: null, p_subsystem: null, p_limit: 100 })),
    part(s.rpc('order_integrity_list_incidents', { p_status: null, p_severity: null, p_rule_code: null, p_branch_id: null, p_limit: 100 })),
    part(c.select('branches', { select: 'id,name_en,name_ar', order: 'name_en.asc' })),
    part(c.select('account_deletion_requests', { select: 'id,requested_at,manual_review_reason,user_id,identity_verified_at',
      status: 'eq.manual_review', order: 'requested_at.asc', limit: '200' })),
    part(s.rpc('operations_alert_settings_get', {})),
  ]);
  if (!summary.ok && !alerts.ok && !incidents.ok) throw new SmaError(502, summary.error);
  const open = (incidents.ok ? incidents.v || [] : []).filter((i) => i.status === 'open' || i.status === 'acknowledged');
  return {
    summary: summary.ok ? summary.v : null, summary_error: summary.ok ? null : summary.error,
    alerts: alerts.ok ? alerts.v || [] : [], alerts_error: alerts.ok ? null : alerts.error,
    incidents: open, incidents_error: incidents.ok ? null : incidents.error,
    branches: branches.ok ? branches.v : [],
    // Only what the screen needs: the customer's id and identity check are used for "can it be tried again" and not sent.
    deletions: deletions.ok ? (deletions.v || []).map((r) => ({ id: r.id, requested_at: r.requested_at, reason: r.manual_review_reason || null,
      can_retry: r.user_id != null && r.identity_verified_at != null })) : [],
    deletions_error: deletions.ok ? null : deletions.error,
    alert_email: settings.ok ? alertEmail(settings.v?.settings) : null, alert_email_error: settings.ok ? null : settings.error,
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

/** The alert email settings the ERP shows and changes (the app sends them to every app administrator). */
function alertEmail(r) {
  r = r || {};
  return {
    on: r.external_dispatch_enabled === true,
    language: r.dispatch_language === 'ar' ? 'ar' : 'en',
    min_severity: r.dispatch_min_severity === 'warning' ? 'warning' : 'critical',
    recovery: r.recovery_notifications_enabled === true,
    critical_reminder_minutes: Number(r.critical_reminder_minutes) || 240,
    warning_reminder_minutes: Number(r.warning_reminder_minutes) || 1440,
  };
}

const REMINDER_HOURS = [1, 2, 4, 8, 12, 24, 48, 168];

/** Saves the alert email settings through the app's own operations_alert_settings_update. Only the fields shown are sent. */
async function saveAlertEmail(db, user, body, s = A.fromEnv()) {
  const b = body || {};
  const yes = (v) => v === true || v === 'on' || v === 'true' || v === 1 || v === '1';
  const hours = (v, what) => {
    const n = Number(v);
    if (!REMINDER_HOURS.includes(n)) throw new SmaError(400, `Choose how often to remind about ${what}`);
    return n * 60;
  };
  if (!['en', 'ar'].includes(b.language)) throw new SmaError(400, 'Choose the email language');
  if (!['warning', 'critical'].includes(b.min_severity)) throw new SmaError(400, 'Choose which alerts are emailed');
  const patch = {
    external_dispatch_enabled: yes(b.on), dispatch_language: b.language, dispatch_min_severity: b.min_severity,
    recovery_notifications_enabled: yes(b.recovery),
    critical_reminder_minutes: hours(b.critical_reminder_hours, 'urgent alerts'), warning_reminder_minutes: hours(b.warning_reminder_hours, 'warnings'),
  };
  const out = await s.rpc('operations_alert_settings_update', { p_patch: patch });
  S.audit(db, user, 'sma.alert_email', 'sma', null, patch.external_dispatch_enabled ? 'App alert emails on' : 'App alert emails off', patch);
  return alertEmail(out);
}

/** Decides an account deletion the app could not finish on its own: try it again, or close it without deleting. */
async function resolveDeletion(db, user, requestId, body, s = A.fromEnv()) {
  if (!UUID.test(String(requestId || ''))) throw new SmaError(400, 'Choose a valid request');
  const rid = String(requestId).toLowerCase();
  const action = body?.action;
  if (action !== 'retry' && action !== 'fail') throw new SmaError(400, 'Choose try again or close');
  const note = String(body?.note ?? '').trim();
  if (note.length > 500) throw new SmaError(400, 'The note is too long (500 characters at most)');
  if (action === 'fail' && note.length < 3) throw new SmaError(400, 'Write why the request is closed');
  const out = await s.rpc('resolve_account_deletion_request', { p_request_id: rid, p_action: action, p_note: note || null });
  S.audit(db, user, 'sma.deletion_' + action, 'sma', null,
    action === 'retry' ? 'App account deletion tried again' : 'App account deletion closed without deleting', { request_id: rid, note: note || null });
  return out ?? { ok: true };
}

module.exports = { health, acknowledge, saveAlertEmail, resolveDeletion, REMINDER_HOURS };
