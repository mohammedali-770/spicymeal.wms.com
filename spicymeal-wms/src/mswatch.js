'use strict';
// Menu screens: is each screen alive, and does it show what it should.
//   - stateOf: one screen's state for the list (online, warning, offline…), from when it was last heard of and from what
//     its linked TV says about itself with each report (src/mstv.js);
//   - watch: run every minute by the server. A screen that was silent for twenty minutes is reported once, in the bell,
//     to marketing, the administrators and the screen's own branch; the next alert comes only after it was back.
// A TV that staff switch off looks the same as a TV that lost its internet: both are "offline".
// In a screen's closed hours (a stretch every day in which it is black) silence is expected: the screen shows as
// "closed", no alert goes out, and after opening it gets the full twenty minutes again before one does.
const N = require('./notify');
const { riyadhNow, closedAt, openSince } = require('./mstime');

const ONLINE_MS = 3 * 60e3;       // a screen in a browser asks every minute; three minutes without a word means it is off or offline
const TV_ONLINE_MS = 12 * 60e3;   // a linked TV reports every five minutes; two missed reports mean it is off or offline
const ALERT_MS = 20 * 60e3;       // silent this long: the alert goes out
const PENDING_MS = 15 * 60e3;     // a TV that has not taken a change after this long gets a warning
const LOW_MB = 300;               // less free room than this on the TV is a warning
const PROBLEMS = ['NO_ROOM', 'DAMAGED', 'MISSING', 'DOWNLOAD', 'CANNOT_SHOW'];

/**
 * One screen's state. `s` is its row, `d` its linked TV (if any), `version` what it should be playing now.
 * state: off (switched off) · never (nobody signed in) · waiting (a TV is linked and has not reported yet) ·
 *        online · warning (online, with something to look at) · offline · closed (silent, in its closed hours).
 * in_sync: the TV plays the current version (null = not known: no TV, or it has not said yet).
 * warnings: PENDING (a change has not reached the TV) · PROBLEM (a file could not be fetched or shown) · STORAGE (little room).
 */
function stateOf(s, d, version, t = Date.now()) {
  const silent = s.last_seen_at ? t - Date.parse(s.last_seen_at) : null;
  const online = silent != null && silent < (d ? TV_ONLINE_MS : ONLINE_MS);
  const in_sync = d && d.feed_version && version ? d.feed_version === version : null;
  const warnings = [];
  if (online && d) {
    const since = Date.parse(d.synced_at || d.linked_at || '');
    if (in_sync === false && Number.isFinite(since) && t - since >= PENDING_MS) warnings.push('PENDING');
    if (d.problem) warnings.push('PROBLEM');
    if (d.free_mb != null && d.free_mb < LOW_MB) warnings.push('STORAGE');
  }
  const state = !s.active ? 'off' : silent == null ? (d ? 'waiting' : 'never') : !online ? (closedAt(s, riyadhNow(t)) ? 'closed' : 'offline') : warnings.length ? 'warning' : 'online';
  return { state, online, in_sync, warnings: s.active ? warnings : [] };
}

const label = (s) => `${s.branch_name} · Screen ${s.slot}${s.name ? ` (${s.name})` : ''}`;
// The title is fixed wording (the screens translate it); the body names the screens.
function tell(db, to, list) {
  if (!list.length) return;
  N.notify(db, to, { kind: 'DIGEST', title: list.length === 1 ? 'Menu Screens: a screen is offline' : 'Menu Screens: several screens are offline',
    body: list.map(label).join(' · '), link: '#/menu-screens' });
}

/**
 * Finds the screens that went silent and the ones that are back. Each outage is told once: to marketing and the
 * administrators (all of them in one notification), and to the branch accounts of each screen's own branch.
 */
function watch(db, { nowMs = Date.now() } = {}) {
  const at = new Date(nowMs).toISOString();
  const rows = db.prepare(`SELECT s.id, s.branch_id, s.slot, s.name, s.active, s.last_seen_at, s.offline_alert_at, s.closed_from, s.closed_to, b.branch_name
    FROM ms_screens s JOIN branches b ON b.id=s.branch_id WHERE s.last_seen_at IS NOT NULL OR s.offline_alert_at IS NOT NULL ORDER BY b.branch_name, s.slot`).all();
  // silence counts from the last word of the screen or from the end of its closed hours, whichever is later
  const silent = (s) => {
    if (!s.active || !s.last_seen_at) return false;
    const open = openSince(s, nowMs);
    return open != null && nowMs - Math.max(Date.parse(s.last_seen_at), open) >= ALERT_MS;
  };
  const gone = rows.filter((s) => silent(s) && !s.offline_alert_at), back = rows.filter((s) => !silent(s) && s.offline_alert_at);
  if (!gone.length && !back.length) return { offline: 0, back: 0 };
  return db.tx(() => {
    for (const s of back) db.prepare('UPDATE ms_screens SET offline_alert_at=NULL WHERE id=?').run(s.id);
    // only what this pass marked is told, so two passes at the same moment do not tell twice
    const told = gone.filter((s) => db.prepare('UPDATE ms_screens SET offline_alert_at=? WHERE id=? AND offline_alert_at IS NULL').run(at, s.id).changes > 0);
    tell(db, [...N.roleUsers(db, 'MARKETING'), ...N.roleUsers(db, 'ADMIN')], told);
    for (const branch_id of new Set(told.map((s) => s.branch_id))) tell(db, N.roleUsers(db, 'BRANCH', { branch_id }), told.filter((s) => s.branch_id === branch_id));
    return { offline: told.length, back: back.length };
  });
}

module.exports = { stateOf, watch, ONLINE_MS, TV_ONLINE_MS, ALERT_MS, PENDING_MS, LOW_MB, PROBLEMS };
