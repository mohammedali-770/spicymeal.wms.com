'use strict';
// Vercel entry: every request (screens and /api) is answered by the same server code as `npm start`,
// with the database on Supabase Postgres (DATABASE_URL). The hourly and per-minute jobs are run by a schedule
// calling /api/cron/hourly and /api/cron/minute with the CRON_SECRET (see deploy/VERCEL-SUPABASE.md).
const { createServer } = require('../src/server');
const A = require('../src/accounts');

let app = null;
function start() {
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is not set');
  const a = createServer({ dbFile: process.env.DATABASE_URL, timers: false });
  // Never serve accounts that still have the built-in default password: give them random ones
  // (an administrator then issues passwords with `npm run reset-password`).
  if (!a.db.prepare("SELECT 1 FROM app_meta WHERE key='accounts.defaults_cleared'").get()) {
    const issued = A.issueTempPasswords(a.db);
    a.db.prepare("INSERT INTO app_meta (key, value) VALUES ('accounts.defaults_cleared', ?) ON CONFLICT(key) DO NOTHING").run(new Date().toISOString());
    if (issued.length) console.log(`${issued.length} account(s) still had the default password and were locked with a random one. Run npm run reset-password to issue new ones.`);
  }
  return a;
}

module.exports = async (req, res) => {
  try {
    if (!app) app = start();
  } catch (e) {
    console.error('Start failed:', e);
    res.statusCode = 503; res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    return res.end('SpicyMeal ERP could not reach its database. Please try again in a minute.');
  }
  return app.handler(req, res);
};
