'use strict';
/* Sales day tags: days that are known to be different (a public holiday, Ramadan, salary day, a match, bad weather, an offer).
   A tag is a calendar entry for everyone, all day, with a kind and (optionally) one branch; the administrator and marketing set it
   in the calendar, where it can repeat (salary day every month) and run over several days. The HR public holidays count as tags too.
   The tags are read beside sales figures: Sales Intelligence (the day table and the trend), the nightly sales alerts, and the Offer check. */
const { addDays } = require('./lwstore');

const KINDS = ['HOLIDAY', 'RAMADAN', 'SCHOOL', 'SALARY', 'EVENT', 'WEATHER', 'OFFER', 'OTHER'];
const LABEL = { HOLIDAY: 'Public holiday', RAMADAN: 'Ramadan', SCHOOL: 'School holiday', SALARY: 'Salary day', EVENT: 'Match or event', WEATHER: 'Weather', OFFER: 'Offer or campaign', OTHER: 'Other' };
const MAY_SET = ['ADMIN', 'MARKETING'];
const MAX_DAYS = 124;   // a tagged entry may run this long (a school holiday); other entries keep the calendar's 31 days

const maySet = (user) => !!user && MAY_SET.includes(user.role);
function branches(db) {
  return db.prepare('SELECT lw_id, name_en, name_ar FROM lw_branches WHERE ignored = 0 OR ignored IS NULL ORDER BY name_en').all();
}

/** Every tagged day between two days (inclusive): [{ day, kind, name, branch (LazyWait branch id, or null for every branch), source }]. */
function between(db, from, to) {
  const { occurrences } = require('./calendar').internal;
  const out = [], seen = new Set();
  const push = (day, kind, name, branch, source) => {
    if (day < from || day > to) return;
    const k = `${day}|${kind}|${name}|${branch || ''}`;
    if (seen.has(k)) return;
    seen.add(k); out.push({ day, kind, name, branch: branch || null, source });
  };
  // real staff's entries only: a demo login's calendar never reaches the sales figures.
  // "Repeats until" is the last day an occurrence may START: one that starts on it can still run into the days asked for,
  // so the entries are taken as far back as a tagged entry can run, and occurrences() keeps only the ones that overlap.
  const rows = db.prepare(`SELECT e.* FROM cal_events e JOIN users u ON u.id=e.owner_id
    WHERE e.day_tag IS NOT NULL AND u.demo=0 AND e.starts_at<=? AND (e.repeat<>'NONE' OR e.ends_at>=?) AND (e.repeat='NONE' OR e.repeat_until IS NULL OR e.repeat_until>=?)`).all(`${to}T23:59`, `${from}T00:00`, addDays(from, -MAX_DAYS));
  for (const e of rows) {
    if (!KINDS.includes(e.day_tag)) continue;
    const span = Math.round((Date.parse(`${e.ends_at.slice(0, 10)}T00:00:00Z`) - Date.parse(`${e.starts_at.slice(0, 10)}T00:00:00Z`)) / 864e5);
    for (const s of occurrences(e, `${from}T00:00`, `${to}T23:59`)) for (let i = 0, d = s.slice(0, 10); i <= span; i++, d = addDays(d, 1)) push(d, e.day_tag, e.title, e.tag_branch, 'calendar');
  }
  for (const h of db.prepare('SELECT day, name FROM hr_holidays WHERE day>=? AND day<=?').all(from, to)) push(h.day, 'HOLIDAY', h.name, null, 'hr');
  return out.sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : KINDS.indexOf(a.kind) - KINDS.indexOf(b.kind)));
}

/** The tags of each day that concern the branches asked for (null = every branch): Map(day → [{ kind, name, branch }]). */
function byDay(db, from, to, lwBranches = null) {
  const want = lwBranches ? new Set(lwBranches) : null, m = new Map();
  for (const t of between(db, from, to)) {
    if (want && t.branch && !want.has(t.branch)) continue;
    (m.get(t.day) || m.set(t.day, []).get(t.day)).push({ kind: t.kind, name: t.name, branch: t.branch });
  }
  return m;
}

/** In words, for an alert's facts: "Salary day; Offer or campaign (Ramadan box)". A name that only repeats the kind is left out. */
const say = (tags) => tags.map((t) => (t.name && t.name.trim().toLowerCase() !== LABEL[t.kind].toLowerCase() ? `${LABEL[t.kind]} (${t.name})` : LABEL[t.kind])).join('; ');

module.exports = { KINDS, LABEL, MAX_DAYS, maySet, branches, between, byDay, say };
