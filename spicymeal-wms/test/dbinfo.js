'use strict';
// Tables and columns of the test database, on SQLite and on Postgres (TEST_DATABASE_URL), for tests that look at the schema itself.
function tables(db, like = '%') {
  return db.isPostgres
    ? db.prepare("SELECT table_name AS name FROM information_schema.tables WHERE table_schema=current_schema() AND table_type='BASE TABLE' AND table_name LIKE ?").all(like)
    : db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name LIKE ?").all(like);
}
const hasTable = (db, name) => tables(db, name).some((t) => t.name === name);
function columns(db, table) {
  if (!db.isPostgres) return db.prepare(`PRAGMA table_info(${table})`).all();
  const pk = new Set(db.prepare(`SELECT k.column_name AS name FROM information_schema.table_constraints c
    JOIN information_schema.key_column_usage k ON k.constraint_name=c.constraint_name AND k.table_schema=c.table_schema
    WHERE c.table_schema=current_schema() AND c.table_name=? AND c.constraint_type='PRIMARY KEY'`).all(table).map((r) => r.name));
  return db.prepare('SELECT column_name AS name FROM information_schema.columns WHERE table_schema=current_schema() AND table_name=? ORDER BY ordinal_position')
    .all(table).map((c) => ({ name: c.name, pk: pk.has(c.name) ? 1 : 0 }));
}
module.exports = { tables, hasTable, columns };
