'use strict';
// Make a backup copy of the database now (the server also does this once a day by itself).
// Copies go to data/backups/ unless BACKUP_DIR is set (e.g. a OneDrive or USB folder).
const path = require('node:path');
const { openDb } = require('../src/db');
const { backupNow } = require('../src/backup');

const dbFile = process.env.DATABASE_URL || process.env.DB_FILE || path.join(__dirname, '..', 'data', 'wms.db');
const { db } = openDb(dbFile);
console.log('Backup saved:', backupNow(db, process.env.BACKUP_DIR || path.join(path.dirname(dbFile), 'backups'), { force: true, uploadsDir: path.join(path.dirname(dbFile), 'uploads') }));
