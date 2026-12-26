'use strict';
// Loyalty cards: the stamp card of customers who do not use the Spicy Meal app (src/stamps.js, src/stampwallet.js).
// A phone number is kept encrypted (crmcore.encryptPhone); customer_key is the same 12-character key lw_orders carries, so a
// paid till order finds its card without a number being stored in the clear. A deleted card keeps its row and its stamps, for the
// figures, but loses everything that says whose it was.

module.exports.SQL = `
-- the programme, one row: what a full card is worth and the rules for giving a stamp
CREATE TABLE IF NOT EXISTS stamp_program (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  name_en TEXT NOT NULL, name_ar TEXT NOT NULL,
  need INTEGER NOT NULL CHECK (need BETWEEN 2 AND 30),        -- stamps for one reward
  reward_en TEXT NOT NULL, reward_ar TEXT NOT NULL,
  cost_h INTEGER NOT NULL CHECK (cost_h >= 0),                -- what one reward costs the company
  min_h INTEGER NOT NULL CHECK (min_h >= 0),                  -- the smallest order that earns a stamp, VAT included
  day_max INTEGER NOT NULL CHECK (day_max BETWEEN 1 AND 10),  -- stamps one card can get in one business day
  valid_days INTEGER NOT NULL CHECK (valid_days BETWEEN 1 AND 730),   -- days to take a reward
  active INTEGER NOT NULL DEFAULT 0 CHECK (active IN (0,1)),
  auto_on INTEGER NOT NULL DEFAULT 0 CHECK (auto_on IN (0,1)),        -- stamps from till orders that carry the customer's number
  base TEXT,                                                  -- the web address the customers open, for the wallet cards
  updated_by INTEGER REFERENCES users(id),
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS stamp_cards (
  id INTEGER PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,                    -- what the branch scans or types: 10 letters and digits
  token TEXT UNIQUE,                            -- the address of the customer's own page, /card/<token>; empty once deleted
  pass_key TEXT,                                -- the secret Apple Wallet shows when it asks for a new copy of the card
  customer_key TEXT UNIQUE,                     -- empty once deleted
  phone_enc TEXT, name TEXT,
  lang TEXT NOT NULL DEFAULT 'ar' CHECK (lang IN ('ar','en')),
  joined_branch_id INTEGER REFERENCES branches(id),
  joined_by INTEGER REFERENCES users(id),       -- the branch user who opened or replaced it in front of the customer; empty when the customer did it alone
  confirmed_at TEXT,                            -- a till receipt carried the same number: the card really is this customer's
  created_at TEXT NOT NULL,
  deleted_at TEXT, deleted_by INTEGER REFERENCES users(id),   -- deleted_by empty = the customer did it
  changed_at TEXT NOT NULL,                     -- last change a wallet card must show
  apple_told_at TEXT,                           -- the change Apple Wallet was last told about
  google_told_at TEXT,                          -- the change Google Wallet was last told about
  google_at TEXT                                -- the customer asked for the Google Wallet card
);
CREATE INDEX IF NOT EXISTS ix_stamp_cards_created ON stamp_cards(created_at);
CREATE TABLE IF NOT EXISTS stamp_marks (
  id INTEGER PRIMARY KEY,
  card_id INTEGER NOT NULL REFERENCES stamp_cards(id),
  kind TEXT NOT NULL CHECK (kind IN ('BRANCH','TILL','CORRECTION')),   -- given by the branch, from a till order, or added or taken back by the office
  n INTEGER NOT NULL CHECK (n <> 0),
  biz_date TEXT NOT NULL,
  branch_id INTEGER REFERENCES branches(id),
  user_id INTEGER REFERENCES users(id),
  receipt TEXT,                                 -- the receipt number the branch typed, as compared (capital letters and digits)
  order_ref TEXT,                               -- the till order it belongs to, once found
  check_state TEXT CHECK (check_state IN ('WAITING','OK','SMALL','MISSING','USED')),   -- the receipt against the till's orders; USED: that order already gave a stamp
  note TEXT,
  created_at TEXT NOT NULL,
  void_at TEXT, void_by INTEGER REFERENCES users(id), void_why TEXT
);
CREATE INDEX IF NOT EXISTS ix_stamp_marks_card ON stamp_marks(card_id);
CREATE INDEX IF NOT EXISTS ix_stamp_marks_day ON stamp_marks(biz_date);
CREATE UNIQUE INDEX IF NOT EXISTS ux_stamp_marks_receipt ON stamp_marks(branch_id, biz_date, receipt) WHERE receipt IS NOT NULL AND void_at IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS ux_stamp_marks_order ON stamp_marks(order_ref) WHERE order_ref IS NOT NULL;
-- a full card becomes a reward: its stamps are spent, the reward is waiting until it is used, ends, or is taken back
CREATE TABLE IF NOT EXISTS stamp_rewards (
  id INTEGER PRIMARY KEY,
  card_id INTEGER NOT NULL REFERENCES stamp_cards(id),
  stamps INTEGER NOT NULL CHECK (stamps > 0),
  reward_en TEXT NOT NULL, reward_ar TEXT NOT NULL,
  cost_h INTEGER NOT NULL,
  ready_at TEXT NOT NULL,
  ends_on TEXT NOT NULL,                        -- last day it can be used
  used_at TEXT, used_branch_id INTEGER REFERENCES branches(id), used_by INTEGER REFERENCES users(id),
  void_at TEXT                                  -- the stamps behind it were taken back
);
CREATE INDEX IF NOT EXISTS ix_stamp_rewards_card ON stamp_rewards(card_id);
CREATE INDEX IF NOT EXISTS ix_stamp_rewards_used ON stamp_rewards(used_at);
-- the iPhones that hold a card and want to hear when it changes
CREATE TABLE IF NOT EXISTS stamp_devices (
  device TEXT NOT NULL,                         -- Apple's id of the phone, for this purpose only
  card_id INTEGER NOT NULL REFERENCES stamp_cards(id),
  push_token TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (device, card_id)
);
CREATE INDEX IF NOT EXISTS ix_stamp_devices_card ON stamp_devices(card_id);
-- people opening a card from the public page: only a keyed hash of the address, for one day
CREATE TABLE IF NOT EXISTS stamp_joins (
  id INTEGER PRIMARY KEY, ip_hash TEXT NOT NULL, at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS ix_stamp_joins_at ON stamp_joins(at);
`;
