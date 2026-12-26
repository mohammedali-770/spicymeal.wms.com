'use strict';
// One change at a time, on every running copy of the server. db.tx() takes the app's single write lock (BEGIN IMMEDIATE; on
// Postgres a shared advisory lock, see pgsync.js), so what a function checks inside it is still true when it saves. A function
// that first checks ("no settlement yet", "still a draft") and then writes must do both inside, or two people pressing at the
// same moment both pass the check. locked(fn) runs the whole of fn(db, …) that way; inside another transaction it just joins it.
const locked = (fn) => (db, ...args) => db.tx(() => fn(db, ...args));
module.exports = { locked };
