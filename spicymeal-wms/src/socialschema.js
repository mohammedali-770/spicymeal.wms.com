'use strict';
// Tables of the Customer Inbox (src/social.js): the connected accounts, the Google Maps places, and the customers'
// chats, comments and reviews. Access tokens are kept encrypted (AES-256-GCM, src/socialnet.js), never in plain text.
const SQL = `
-- An account the administrator connected (Instagram, Google Business Profile).
CREATE TABLE IF NOT EXISTS social_accounts (
  id INTEGER PRIMARY KEY,
  platform TEXT NOT NULL,
  external_id TEXT NOT NULL,
  name TEXT,
  token_enc TEXT,
  refresh_enc TEXT,
  expires_at TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  last_sync_at TEXT,
  last_ok_at TEXT,
  last_error TEXT,
  connected_by INTEGER REFERENCES users(id),
  connected_at TEXT NOT NULL,
  UNIQUE (platform, external_id)
);
-- A place on Google Maps (one per branch), linked to our branch by the administrator.
CREATE TABLE IF NOT EXISTS social_places (
  id INTEGER PRIMARY KEY,
  account_id INTEGER NOT NULL REFERENCES social_accounts(id),
  external_id TEXT NOT NULL UNIQUE,
  title TEXT,
  address TEXT,
  branch_id INTEGER REFERENCES branches(id),
  active INTEGER NOT NULL DEFAULT 1,
  rating TEXT,
  review_count INTEGER,
  last_sync_at TEXT,
  last_error TEXT
);
-- One conversation: a private chat, a comment with its replies, or a review.
CREATE TABLE IF NOT EXISTS social_threads (
  id INTEGER PRIMARY KEY,
  platform TEXT NOT NULL,                          -- INSTAGRAM, GOOGLE, WHATSAPP, WEBSITE (its contact form)
  kind TEXT NOT NULL CHECK (kind IN ('DM','COMMENT','REVIEW')),
  external_id TEXT NOT NULL,
  account_id INTEGER REFERENCES social_accounts(id),
  place_id INTEGER REFERENCES social_places(id),
  branch_id INTEGER REFERENCES branches(id),
  customer_name TEXT,
  customer_ref TEXT,                               -- where a private reply goes: the Instagram user id or the WhatsApp number; WEBSITE: the phone number to call
  channel_ref TEXT,                                -- WhatsApp: which of our numbers the customer wrote to
  post_url TEXT,
  post_text TEXT,
  rating INTEGER,
  topic TEXT,
  status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN','ANSWERED','CLOSED')),
  hidden INTEGER NOT NULL DEFAULT 0,
  private_replied_at TEXT,
  last_in_at TEXT,
  last_out_at TEXT,
  last_at TEXT NOT NULL,
  preview TEXT,
  unread INTEGER NOT NULL DEFAULT 1,
  notified_at TEXT,
  comment_row_id INTEGER REFERENCES ig_comments(id),
  ai_state TEXT,                                   -- PENDING, WORKING, DRAFT (waiting for Send), SENT, PERSON (a person must answer), NONE
  ai_at TEXT,
  ai_tries INTEGER NOT NULL DEFAULT 0,
  ai_draft TEXT,
  ai_reason TEXT,
  ai_hold INTEGER NOT NULL DEFAULT 0,              -- 1 = a person took this chat over; the AI does not send by itself
  handled_by INTEGER REFERENCES users(id),
  handled_at TEXT,
  created_at TEXT NOT NULL,
  UNIQUE (platform, kind, external_id)
);
CREATE INDEX IF NOT EXISTS ix_social_threads_list ON social_threads(status, last_at);
CREATE INDEX IF NOT EXISTS ix_social_threads_ai ON social_threads(ai_state, ai_at);
CREATE TABLE IF NOT EXISTS social_messages (
  id INTEGER PRIMARY KEY,
  thread_id INTEGER NOT NULL REFERENCES social_threads(id),
  direction TEXT NOT NULL CHECK (direction IN ('IN','OUT')),
  external_id TEXT,
  body TEXT,
  file_kind TEXT,                                  -- image, audio, video, document, sticker, share, location, deleted
  file_ref TEXT,
  file_mime TEXT,
  status TEXT NOT NULL DEFAULT 'SENT' CHECK (status IN ('SENDING','SENT','FAILED')),
  delivery TEXT,
  error TEXT,
  private_reply INTEGER NOT NULL DEFAULT 0,
  by_ai INTEGER NOT NULL DEFAULT 0,
  sent_by INTEGER REFERENCES users(id),
  at TEXT NOT NULL,
  UNIQUE (thread_id, external_id)
);
CREATE INDEX IF NOT EXISTS ix_social_messages_ext ON social_messages(external_id);
-- Questions and answers Marketing keeps for the AI (src/socialknow.js). With the branches, the menu and the offers they are all it may answer from.
CREATE TABLE IF NOT EXISTS social_knowledge (
  id INTEGER PRIMARY KEY,
  subject TEXT NOT NULL,
  question TEXT NOT NULL,
  answer TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1,
  checked_at TEXT NOT NULL,                        -- when a person last confirmed that the answer is still correct
  updated_by INTEGER REFERENCES users(id),
  updated_at TEXT NOT NULL
);
-- The public information pages, /info/<slug> (src/socialpages.js): one per subject customers ask about most. The AI reads the same text.
CREATE TABLE IF NOT EXISTS social_pages (
  id INTEGER PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,                       -- offers, branches, hours, order, menu, sources, or a page Marketing added
  title_ar TEXT NOT NULL,
  title_en TEXT NOT NULL,
  body_ar TEXT NOT NULL DEFAULT '',
  body_en TEXT NOT NULL DEFAULT '',
  published INTEGER NOT NULL DEFAULT 0,            -- 1 = anyone can open it
  auto_list INTEGER NOT NULL DEFAULT 0,            -- 1 = also shows the list the ERP keeps (offers, branch hours, menu)
  updated_by INTEGER REFERENCES users(id),
  updated_at TEXT NOT NULL
);
-- The branches and their opening hours as the ordering app holds them, copied every ten minutes (src/socialbranches.js).
CREATE TABLE IF NOT EXISTS social_app_branches (
  app_id TEXT PRIMARY KEY,                         -- the branch id in the ordering app
  lw_id TEXT,                                      -- its LazyWait id, which leads to our own branch (lw_branches)
  name_ar TEXT NOT NULL,
  name_en TEXT NOT NULL,
  area_ar TEXT NOT NULL DEFAULT '',
  area_en TEXT NOT NULL DEFAULT '',
  lat REAL,
  lng REAL,
  days TEXT NOT NULL DEFAULT '[]',                 -- JSON [{d: 0 Sunday to 6, from: "12:00", to: "00:30"}], no times = closed
  seen_at TEXT NOT NULL
);
-- What became of each conversation the AI looked at (the AI results screen).
CREATE TABLE IF NOT EXISTS social_ai_log (
  id INTEGER PRIMARY KEY,
  thread_id INTEGER NOT NULL REFERENCES social_threads(id),
  at TEXT NOT NULL,
  platform TEXT NOT NULL,
  outcome TEXT NOT NULL,                           -- AUTO_SENT, AUTO_NONE, PERSON, DRAFT_SAME, DRAFT_EDITED, DRAFT_DROPPED
  reason TEXT,
  topic TEXT,
  question TEXT,                                   -- PERSON: what the customer had written, as it was then
  draft TEXT,                                      -- what the AI wrote
  final TEXT,                                      -- what was sent
  reviewed INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS ix_social_ai_log_at ON social_ai_log(at);
`;
module.exports = { SQL };
