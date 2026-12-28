'use strict';
// A save whose answer never came back (the line dropped, the server was cut off) is pressed again by the person. The website
// and the phone app send a key with every save and send the same key when the same thing is pressed again after no answer.
// The key is written down before the work starts and marked done after it, so the second press never does the work twice.

const SQL = `
CREATE TABLE IF NOT EXISTS request_keys (
  user_id INTEGER NOT NULL,
  key TEXT NOT NULL,
  route TEXT NOT NULL,
  done INTEGER NOT NULL DEFAULT 0,             -- 0 = started and no end seen (still working, or the server was cut off)
  created_at TEXT NOT NULL,
  PRIMARY KEY (user_id, key)
);
CREATE INDEX IF NOT EXISTS ix_request_keys_at ON request_keys(created_at);
`;
const KEY = /^[A-Za-z0-9-]{16,64}$/;
// These know a repeat by themselves and answer it like the first time, and their screens send again on their own.
const OWN = /^\/api\/(driver|tv|screen)\/|^\/api\/(pos\/sync|phone-orders|hr\/me\/punch)$|\/parts\//;
const KEEP_DAYS = 2;

/** Writes the key down. Returns null when there is nothing to watch; throws when this key was used before. */
function claim(db, user, route, header) {
  const key = String(header || '');
  if (!user || route.method === 'GET' || route.raw || route.quiet || OWN.test(route.pattern) || !KEY.test(key)) return null;
  const at = new Date().toISOString();
  const r = db.prepare('INSERT INTO request_keys (user_id, key, route, done, created_at) VALUES (?,?,?,0,?) ON CONFLICT (user_id, key) DO NOTHING').run(user.id, key, `${route.method} ${route.pattern}`, at);
  if (Number(r.changes)) return { user_id: user.id, key };
  const was = db.prepare('SELECT done FROM request_keys WHERE user_id=? AND key=?').get(user.id, key);
  const { AppError } = require('./services');   // here, because the database file reads this one's table first
  throw new AppError(409, was?.done ? 'This was already saved the first time. Refresh to see it.'
    : 'The first try got no answer and may have been saved. Wait a minute, refresh and check before you try again.', { repeat: was?.done ? 'SAVED' : 'UNKNOWN' });
}
const done = (db, c) => { if (c) db.prepare('UPDATE request_keys SET done=1 WHERE user_id=? AND key=?').run(c.user_id, c.key); };
/** The work was refused or failed: the same press may be tried again. */
const release = (db, c) => { if (c) db.prepare('DELETE FROM request_keys WHERE user_id=? AND key=? AND done=0').run(c.user_id, c.key); };
const prune = (db, nowMs = Date.now()) => Number(db.prepare('DELETE FROM request_keys WHERE created_at < ?').run(new Date(nowMs - KEEP_DAYS * 864e5).toISOString()).changes);

module.exports = { SQL, claim, done, release, prune };
