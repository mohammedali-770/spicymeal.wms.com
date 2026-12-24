'use strict';
// Which applications the administrator keeps out of sight, for example one that is still being built.
// A hidden application leaves the menus of everyone but administrators (public/launcher.js, mobile/src/lib/apps-core.ts).
// It decides what is shown, not what is allowed: every route still checks the person's role as before.
const S = require('./services');

const KEY = 'apps.hidden';
// My Day carries everyone's messages and notifications, and Administration is where this is changed.
const ALWAYS_SHOWN = ['day', 'admin'];

/** The ids of the hidden applications (APPS in public/launcher.js; a screen in no application goes by its own address). */
function hidden(db) {
  try {
    const v = JSON.parse(db.prepare('SELECT value FROM app_meta WHERE key=?').get(KEY)?.value || '[]');
    return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : [];
  } catch { return []; }
}

function setShown(db, user, id, shown) {
  if (!/^[a-z][a-z0-9-]{0,39}$/.test(id)) throw S.bad('Choose an application');
  if (typeof shown !== 'boolean') throw S.bad('Choose shown or hidden');
  if (ALWAYS_SHOWN.includes(id)) throw S.bad('This application is always shown');
  return db.tx(() => {
    const before = hidden(db);
    if (before.includes(id) !== shown) return { hidden: before }; // already so
    const next = shown ? before.filter((x) => x !== id) : [...before, id];
    if (next.length > 100) throw S.bad('Too many hidden applications');
    db.prepare('INSERT INTO app_meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run(KEY, JSON.stringify(next));
    S.audit(db, user, shown ? 'APP_SHOWN' : 'APP_HIDDEN', 'application', null, shown ? `Application shown to everyone: ${id}` : `Application hidden from everyone but administrators: ${id}`);
    return { hidden: next };
  });
}

module.exports = { hidden, setShown };
