'use strict';
// Scheduled Reports (reportmail.js): which report goes to whom and when, and what was sent.
const SQL = `
CREATE TABLE IF NOT EXISTS report_schedules (
  id INTEGER PRIMARY KEY,
  report TEXT NOT NULL,
  period TEXT NOT NULL,
  lang TEXT NOT NULL DEFAULT 'en' CHECK (lang IN ('en','ar')),
  every TEXT NOT NULL CHECK (every IN ('DAY','WEEK','MONTH')),
  weekday INTEGER CHECK (weekday IS NULL OR weekday BETWEEN 0 AND 6),
  month_day INTEGER CHECK (month_day IS NULL OR month_day BETWEEN 1 AND 28),
  hour INTEGER NOT NULL CHECK (hour BETWEEN 0 AND 23),
  active INTEGER NOT NULL DEFAULT 1,
  next_at TEXT,
  created_by INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  removed_at TEXT
);
CREATE TABLE IF NOT EXISTS report_people (
  schedule_id INTEGER NOT NULL REFERENCES report_schedules(id),
  user_id INTEGER NOT NULL REFERENCES users(id),
  PRIMARY KEY (schedule_id, user_id)
);
-- The address reports go to, typed by the administrator; without one, the person's own mailbox in the ERP is used.
CREATE TABLE IF NOT EXISTS report_addresses (
  user_id INTEGER PRIMARY KEY REFERENCES users(id),
  email TEXT NOT NULL,
  set_by INTEGER NOT NULL REFERENCES users(id),
  set_at TEXT NOT NULL
);
-- One line per person and per time a report was due. QUEUED, SENDING, SENT, SKIPPED (not allowed any more, no address), FAILED.
CREATE TABLE IF NOT EXISTS report_sends (
  id INTEGER PRIMARY KEY,
  schedule_id INTEGER NOT NULL REFERENCES report_schedules(id),
  user_id INTEGER NOT NULL REFERENCES users(id),
  due_at TEXT NOT NULL,
  email TEXT,
  status TEXT NOT NULL CHECK (status IN ('QUEUED','SENDING','SENT','SKIPPED','FAILED')),
  tries INTEGER NOT NULL DEFAULT 0,
  next_try_at TEXT NOT NULL,
  reason TEXT,
  done_at TEXT,
  UNIQUE (schedule_id, user_id, due_at)
);
CREATE INDEX IF NOT EXISTS report_sends_status ON report_sends(status, next_try_at);
`;
module.exports = { SQL };
