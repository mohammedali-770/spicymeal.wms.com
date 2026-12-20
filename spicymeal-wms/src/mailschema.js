'use strict';
// Tables of the built-in email: the mailboxes people connect (IMAP to read, SMTP to send) and who may open
// the shared ones. The mail itself stays on the mail host; nothing of it is copied into this database.
// The mailbox password is kept encrypted (AES-256-GCM, key from MAIL_KEY), never in plain text.
const SQL = `
-- A mailbox. PERSONAL belongs to one login; SHARED (for example purchasing@) is set up by the administrator.
CREATE TABLE IF NOT EXISTS mail_accounts (
  id INTEGER PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('PERSONAL','SHARED')),
  owner_user_id INTEGER REFERENCES users(id),
  label TEXT NOT NULL,
  email TEXT NOT NULL,
  from_name TEXT,
  imap_host TEXT NOT NULL,
  imap_port INTEGER NOT NULL,
  imap_tls INTEGER NOT NULL DEFAULT 1,
  smtp_host TEXT NOT NULL,
  smtp_port INTEGER NOT NULL,
  smtp_tls INTEGER NOT NULL DEFAULT 1,
  username TEXT NOT NULL,
  secret TEXT NOT NULL,
  signature TEXT,
  save_sent INTEGER NOT NULL DEFAULT 1,
  active INTEGER NOT NULL DEFAULT 1,
  last_ok_at TEXT,
  last_error TEXT,
  created_by INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CHECK ((kind = 'PERSONAL' AND owner_user_id IS NOT NULL) OR (kind = 'SHARED' AND owner_user_id IS NULL))
);
CREATE INDEX IF NOT EXISTS mail_accounts_owner ON mail_accounts(owner_user_id);
-- Who may open a shared mailbox: one person, or everyone with a role.
CREATE TABLE IF NOT EXISTS mail_access (
  id INTEGER PRIMARY KEY,
  account_id INTEGER NOT NULL REFERENCES mail_accounts(id),
  user_id INTEGER REFERENCES users(id),
  role TEXT,
  CHECK ((user_id IS NULL) <> (role IS NULL))
);
CREATE INDEX IF NOT EXISTS mail_access_account ON mail_access(account_id);
`;
module.exports = { SQL };
