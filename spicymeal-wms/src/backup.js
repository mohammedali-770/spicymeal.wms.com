'use strict';
// Daily backup: a complete copy of the database (SQLite VACUUM INTO, safe while the app runs) without sign-in sessions,
// one file per Riyadh calendar day, keeping the newest KEEP files. Photos (the uploads folder next to the
// database) are copied alongside into backups/uploads; a photo never changes, so only new ones are copied.
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const KEEP = 30;
const riyadhDay = () => new Date(Date.now() + 3 * 3600e3).toISOString().slice(0, 10);

function copyPhotos(from, to) {
  if (!from || !fs.existsSync(from)) return 0;
  fs.mkdirSync(to, { recursive: true });
  let n = 0;
  for (const f of fs.readdirSync(from)) {
    const src = path.join(from, f), dst = path.join(to, f);
    if (fs.statSync(src).isFile() && !fs.existsSync(dst)) { fs.copyFileSync(src, dst); n++; }
  }
  return n;
}

function backupNow(db, dir, { force = false, uploadsDir = db.uploadsDir } = {}) {
  if (db.isPostgres) return null; // Postgres (Supabase) keeps its own backups
  fs.mkdirSync(dir, { recursive: true });
  try { copyPhotos(uploadsDir, path.join(dir, 'uploads')); } catch (e) { console.error('Photo backup failed:', e.message); }
  const file = path.join(dir, `wms-${riyadhDay()}.db`);
  if (fs.existsSync(file)) {
    if (!force) return null;
    fs.unlinkSync(file);
  }
  db.exec(`VACUUM INTO '${file.replace(/'/g, "''")}'`);
  // A backup never holds anyone's sign-in: the copy's sessions are removed (and their space overwritten).
  const copy = new DatabaseSync(file);
  try { copy.exec('PRAGMA secure_delete = ON; DELETE FROM sessions;'); } finally { copy.close(); }
  const old = fs.readdirSync(dir).filter((f) => /^wms-\d{4}-\d{2}-\d{2}\.db$/.test(f)).sort().reverse().slice(KEEP);
  for (const f of old) fs.unlinkSync(path.join(dir, f));
  return file;
}

module.exports = { backupNow, KEEP };
