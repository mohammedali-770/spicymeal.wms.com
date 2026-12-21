'use strict';
// Where uploaded photos and documents are kept: in a folder next to the SQLite database, or, on Postgres
// (Supabase, where the server has no lasting disk), in the file_store table.
const fs = require('node:fs');
const path = require('node:path');

function putFile(db, name, buf) {
  if (db.isPostgres) {
    db.prepare('INSERT INTO file_store (name, data, size, created_at) VALUES (?,?,?,?)').run(name, buf, buf.length, new Date().toISOString());
    return;
  }
  fs.mkdirSync(db.uploadsDir, { recursive: true });
  fs.writeFileSync(path.join(db.uploadsDir, name), buf, { mode: 0o600 });
}

// { file } (a path on disk) or { data } (the bytes), or null when the file is missing
function readFile(db, name) {
  name = path.basename(name);
  if (db.isPostgres) {
    const r = db.prepare('SELECT data FROM file_store WHERE name=?').get(name);
    return r ? { data: Buffer.from(r.data) } : null;
  }
  const file = path.join(db.uploadsDir, name);
  return fs.existsSync(file) ? { file } : null;
}

// Deletes a stored file (used when marketing removes a menu-screen picture or video to free the space).
function removeFile(db, name) {
  name = path.basename(name);
  if (db.isPostgres) { db.prepare('DELETE FROM file_store WHERE name=?').run(name); return; }
  try { fs.unlinkSync(path.join(db.uploadsDir, name)); } catch (e) { if (e.code !== 'ENOENT') throw e; }
}

module.exports = { putFile, readFile, removeFile };
