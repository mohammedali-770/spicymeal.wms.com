'use strict';
// What went wrong, in one place: a job that failed, a request the server could not finish, a screen that stopped.
// The same problem is one row with a count. Nothing a person typed is kept: numbers, e-mails and quoted text are taken out.
// Administrators hear about a problem in the bell, once a day for each; the list is under Settings.
const SQL = `
CREATE TABLE IF NOT EXISTS problems (
  id INTEGER PRIMARY KEY,
  place TEXT NOT NULL,                         -- the job's name, "POST /api/orders/:id/accept", "Website /app.js:120", "Phone app"
  error TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('JOB','SERVER','SCREEN')),
  count INTEGER NOT NULL DEFAULT 1,
  run INTEGER NOT NULL DEFAULT 1,              -- how many times without a pause (see report)
  first_at TEXT NOT NULL,
  last_at TEXT NOT NULL,
  told_at TEXT,
  UNIQUE (place, error)
);
CREATE TABLE IF NOT EXISTS job_beats (
  job TEXT PRIMARY KEY,                        -- hourly, minute
  at TEXT NOT NULL                             -- when it last came to its end
);
`;
const MINUTE = 60e3, HOUR = 3600e3, KEEP_DAYS = 90, MAX_ROWS = 500, MAX_TOLD = 5;
const iso = (ms) => new Date(ms).toISOString();

/** An error without anything personal: "duplicate key value (id)=(5)" stays readable, names and numbers do not. */
function clean(e, max = 200) {
  const text = String((e && (e.code ? `${e.code}: ${e.message}` : e.message)) || e || 'unknown');
  return text.replace(/[\r\n]+/g, ' ').replace(/https?:\/\/\S+/g, '(address)').replace(/\S+@\S+/g, '(e-mail)')
    .replace(/(["'`«“]).*?(["'`»”])/g, '(text)').replace(/=\([^)]*\)/g, '=(value)').replace(/[\u0600-\u06ff][\u0600-\u06ff\s]*/g, '(text) ')
    .replace(/\b[0-9a-f]{16,}\b/gi, '#').replace(/\d+/g, '#').slice(0, max).trim() || 'unknown';
}
/** The line of our own code it came from, so two different faults with the same words stay apart. */
const lineOf = (e) => / \(?(?:[^\s()]*\/)?(src\/[\w./-]+:\d+)/.exec(String(e?.stack || '').split('\n').slice(1).join('\n'))?.[1] || '';

/** Writes a problem down and tells the administrators. `after`: how many times before they hear, for the jobs of every minute: only
 * failures less than five minutes apart add up, so one that works again in between starts from the beginning. Never throws. */
function report(db, kind, place, e, { after = 1, nowMs = Date.now() } = {}) {
  console.error(kind === 'JOB' ? `${place} failed:` : place, kind === 'SERVER' ? e : clean(e));
  try {
    const line = kind === 'SERVER' ? lineOf(e) : '', error = `${clean(e)}${line ? ` [${line}]` : ''}`, where = String(place).slice(0, 160), at = iso(nowMs);
    if (!db.prepare('SELECT 1 FROM problems WHERE place=? AND error=?').get(where, error) && db.prepare('SELECT COUNT(*) n FROM problems').get().n >= MAX_ROWS) return;
    db.prepare(`INSERT INTO problems (kind, place, error, first_at, last_at) VALUES (?,?,?,?,?) ON CONFLICT (place, error)
      DO UPDATE SET count=problems.count+1, run=CASE WHEN problems.last_at < ? THEN 1 ELSE problems.run+1 END, last_at=excluded.last_at`).run(kind, where, error, at, at, iso(nowMs - (after > 1 && kind === 'JOB' ? 5 * MINUTE : 2 * HOUR)));
    const p = db.prepare('SELECT * FROM problems WHERE place=? AND error=?').get(where, error), day = iso(nowMs - 24 * HOUR);
    if (p.run < after || (p.told_at && p.told_at > day) || db.prepare('SELECT COUNT(*) n FROM problems WHERE told_at > ?').get(day).n >= MAX_TOLD) return;
    if (!db.prepare('UPDATE problems SET told_at=? WHERE id=? AND (told_at IS NULL OR told_at <= ?)').run(at, p.id, day).changes) return; // another server told it
    const N = require('./notify');
    N.notify(db, N.roleUsers(db, 'ADMIN'), { kind: 'REQUEST', link: '#/settings',
      title: kind === 'JOB' ? 'A background job is failing' : kind === 'SCREEN' ? 'A screen stopped with an error' : 'The server could not finish a request',
      body: 'Open Settings, System health, to see what it was. Show it to the person who looks after the ERP.' });
  } catch (x) { console.error('Problem not written down:', x.message); }
}

/** The jobs say when they reached their end. */
function beat(db, job, nowMs = Date.now()) {
  try { db.prepare('INSERT INTO job_beats (job, at) VALUES (?,?) ON CONFLICT (job) DO UPDATE SET at=excluded.at').run(job, iso(nowMs)); } catch (e) { console.error('Job time not written down:', e.message); }
}
const LATE = { hourly: 130 * MINUTE, minute: 10 * MINUTE };
/** For a monitor outside the system (GET /api/health): yes or no for each part, nothing else. */
function health(db, nowMs = Date.now()) {
  const out = { ok: false, database: false, hourly_jobs: false, minute_jobs: false, lazywait: null };
  try {
    const at = Object.fromEntries(db.prepare('SELECT job, at FROM job_beats').all().map((r) => [r.job, Date.parse(r.at)]));
    out.database = true;
    for (const j of ['hourly', 'minute']) out[`${j}_jobs`] = nowMs - (at[j] || 0) < LATE[j];
    const lw = db.prepare('SELECT refresh_enc FROM lw_oauth WHERE id=?').get('main');
    out.lazywait = lw ? !!lw.refresh_enc : null;   // null: never connected. It does not make the ERP itself unwell.
  } catch (e) { console.error('Health check failed:', e.message); }
  out.ok = out.database && out.hourly_jobs && out.minute_jobs;
  return out;
}
/** Settings, System health. */
function view(db, nowMs = Date.now()) {
  return { ...health(db, nowMs), beats: Object.fromEntries(db.prepare('SELECT job, at FROM job_beats').all().map((r) => [r.job, r.at])),
    problems: db.prepare('SELECT id, kind, place, error, count, first_at, last_at FROM problems WHERE last_at > ? ORDER BY last_at DESC, id DESC LIMIT 20').all(iso(nowMs - 7 * 24 * HOUR)) };
}
/** A screen of the website or the phone app that stopped. Only the kind of error and where in our own code. */
function fromScreen(db, body) {
  const app = body?.app === 'phone' ? 'Phone app' : 'Website', at = /^[\w./()[\]-]{1,80}(:\d+)?$/.exec(String(body?.at || ''))?.[0] || '';
  report(db, 'SCREEN', `${app}${at ? ` ${at}` : ''}`, String(body?.message || 'unknown').slice(0, 500), { after: 3 });
  return { ok: true };
}
const prune = (db, nowMs = Date.now()) => db.prepare('DELETE FROM problems WHERE last_at < ?').run(iso(nowMs - KEEP_DAYS * 24 * HOUR));

module.exports = { SQL, report, clean, beat, health, view, fromScreen, prune };
