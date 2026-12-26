'use strict';
// Menu screens: the clock rules, shared by what plays when (src/menuscreens.js) and the watch (src/mswatch.js).
// The players run the same rules (public/screen.js and the app's mobile/src/lib/tv-core.ts), so a screen without
// internet still switches on time. Riyadh is UTC+3 all year. Days are 0 = Sunday … 6 = Saturday.
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

function riyadhNow(t = Date.now()) {
  const d = new Date(t + 3 * 3600e3);
  return { day: d.toISOString().slice(0, 10), dow: d.getUTCDay(), time: d.toISOString().slice(11, 16) };
}

function slotMatches(s, at) {
  const inDates = (d) => !(s.from_day && d < s.from_day) && !(s.to_day && d > s.to_day);
  const days = String(s.days || '');
  if (s.start_time < s.end_time) return inDates(at.day) && days.includes(String(at.dow)) && at.time >= s.start_time && at.time < s.end_time;
  // past midnight (22:00 to 02:00): the evening of a chosen day, and the early hours of the day after it. Those early hours
  // belong to the evening before, for the first and last day too: an offer whose last day is the 10th plays until 02:00 on the 11th.
  const before = new Date(Date.parse(`${at.day}T00:00:00Z`) - 864e5).toISOString().slice(0, 10);
  return (inDates(at.day) && days.includes(String(at.dow)) && at.time >= s.start_time) || (inDates(before) && days.includes(String((at.dow + 6) % 7)) && at.time < s.end_time);
}

// Closed hours: one stretch every day in which the screen is black (01:00 to 06:00, or past midnight).
const closedOf = (s) => (s && s.closed_from && s.closed_to && s.closed_from !== s.closed_to ? { start_time: s.closed_from, end_time: s.closed_to } : null);
function closedAt(s, at) {
  const c = closedOf(s);
  return !!c && slotMatches({ ...c, days: '0123456', from_day: null, to_day: null }, at);
}
/** The moment the screen's last closed hours ended, in milliseconds: silence before it does not count against the screen.
 *  null while it is closed now; 0 for a screen without closed hours. */
function openSince(s, nowMs = Date.now()) {
  const c = closedOf(s);
  if (!c) return 0;
  const at = riyadhNow(nowMs);
  if (closedAt(s, at)) return null;
  const [h, m] = c.end_time.split(':').map(Number);
  const today = Date.parse(`${at.day}T00:00:00Z`) - 3 * 3600e3 + (h * 60 + m) * 60e3; // today's opening, as a moment
  return today <= nowMs ? today : today - 864e5;
}

module.exports = { TIME, riyadhNow, slotMatches, closedOf, closedAt, openSince };
