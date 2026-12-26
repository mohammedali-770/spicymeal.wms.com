'use strict';
// Call Centre: the calls of the company's phone system, the people who call, and the orders taken on the phone (src/calls.js).
// Phone numbers are kept encrypted (crmcore.encryptPhone); customer_key is the same 12-character key lw_orders carries, so a
// caller joins their earlier orders without a number being stored in the clear.

module.exports.SQL = `
-- the phones of the phone system: whose phone (a person) or which branch an extension is
CREATE TABLE IF NOT EXISTS cc_extensions (
  id INTEGER PRIMARY KEY,
  ext TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  user_id INTEGER REFERENCES users(id),
  branch_id INTEGER REFERENCES branches(id),
  active INTEGER NOT NULL DEFAULT 1,
  updated_by INTEGER REFERENCES users(id),
  updated_at TEXT NOT NULL,
  CHECK (user_id IS NULL OR branch_id IS NULL)
);
-- a caller the call centre has written down: name, a note for the next call, the last delivery addresses
CREATE TABLE IF NOT EXISTS cc_people (
  id INTEGER PRIMARY KEY,
  customer_key TEXT NOT NULL UNIQUE,
  phone_enc TEXT NOT NULL,
  name TEXT,
  note TEXT,
  updated_by INTEGER REFERENCES users(id),
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS cc_addresses (
  id INTEGER PRIMARY KEY,
  person_id INTEGER NOT NULL REFERENCES cc_people(id),
  address TEXT NOT NULL,
  used_at TEXT NOT NULL,
  UNIQUE (person_id, address)
);
CREATE TABLE IF NOT EXISTS cc_calls (
  id INTEGER PRIMARY KEY,
  pbx_id TEXT UNIQUE,                          -- the phone system's own call id; empty for a call written down by hand
  direction TEXT NOT NULL CHECK (direction IN ('IN','OUT')),
  customer_key TEXT,                           -- empty when the number is hidden
  phone_enc TEXT,
  line TEXT,                                   -- the number that was called, or the name of the line
  ext TEXT,
  ringing TEXT,                                -- every extension it rings on, ",101,102,"
  user_id INTEGER REFERENCES users(id),
  branch_id INTEGER REFERENCES branches(id),
  state TEXT NOT NULL CHECK (state IN ('RINGING','TALKING','ANSWERED','MISSED','NO_ANSWER')),   -- MISSED: nobody took an incoming call; NO_ANSWER: the customer did not pick up ours
  started_at TEXT NOT NULL,
  answered_at TEXT,
  ended_at TEXT,
  talk_s INTEGER NOT NULL DEFAULT 0,
  by_hand INTEGER NOT NULL DEFAULT 0,
  note TEXT,
  back_state TEXT CHECK (back_state IN ('OPEN','DONE','SPOKE','SKIPPED')),   -- a missed call: still to ring back, rung back, spoken to another way (they rang again), or left
  back_by INTEGER REFERENCES users(id),
  back_at TEXT,
  back_note TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS ix_cc_calls_started ON cc_calls(started_at);
CREATE INDEX IF NOT EXISTS ix_cc_calls_back ON cc_calls(back_state, started_at);
CREATE INDEX IF NOT EXISTS ix_cc_calls_key ON cc_calls(customer_key, started_at);
-- an order taken on the phone. The branch types it into its till, so it is never counted as a sale here.
CREATE TABLE IF NOT EXISTS cc_orders (
  id INTEGER PRIMARY KEY,
  uuid TEXT NOT NULL UNIQUE,                   -- made by the screen: the same order pressed twice is saved once
  content TEXT NOT NULL,                       -- a fingerprint of what was sent, so a changed order is not taken for the same one
  call_id INTEGER REFERENCES cc_calls(id),
  branch_id INTEGER NOT NULL REFERENCES branches(id),
  kind TEXT NOT NULL CHECK (kind IN ('PICKUP','DELIVERY')),
  customer_key TEXT NOT NULL,
  phone_enc TEXT NOT NULL,
  customer_name TEXT,
  address TEXT,
  wanted_for TEXT,                             -- "YYYY-MM-DDTHH:MM", Riyadh; empty = as soon as possible
  note TEXT,
  items_h INTEGER NOT NULL,
  delivery_h INTEGER NOT NULL DEFAULT 0,
  total_h INTEGER NOT NULL,                    -- VAT included
  status TEXT NOT NULL DEFAULT 'NEW' CHECK (status IN ('NEW','IN_TILL','REFUSED','CANCELLED')),
  till_no TEXT,                                -- the order's number on the branch's till
  reason TEXT,                                 -- why the branch cannot make it, or why it was cancelled
  created_by INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL,
  sent_at TEXT NOT NULL,                       -- when the branch it has now got it
  reminded_at TEXT,
  answered_by INTEGER REFERENCES users(id),
  answered_at TEXT,
  closed_by INTEGER REFERENCES users(id),
  closed_at TEXT
);
CREATE INDEX IF NOT EXISTS ix_cc_orders_branch ON cc_orders(branch_id, status, created_at);
CREATE INDEX IF NOT EXISTS ix_cc_orders_at ON cc_orders(created_at);
CREATE INDEX IF NOT EXISTS ix_cc_orders_key ON cc_orders(customer_key, created_at);
CREATE TABLE IF NOT EXISTS cc_order_lines (
  id INTEGER PRIMARY KEY,
  order_id INTEGER NOT NULL REFERENCES cc_orders(id),
  menu_item_id TEXT NOT NULL,
  price_id TEXT,
  name_en TEXT, name_ar TEXT, size TEXT,       -- as they were when the order was taken
  qty INTEGER NOT NULL CHECK (qty > 0),
  unit_h INTEGER NOT NULL,                     -- one piece with its add-ons, VAT included
  addons TEXT NOT NULL DEFAULT '[]',           -- JSON [{id, name_en, name_ar, price_h}]
  note TEXT
);
CREATE INDEX IF NOT EXISTS ix_cc_lines_order ON cc_order_lines(order_id);
-- each time a branch said it cannot make an order: kept when the order goes on to another branch or is cancelled
CREATE TABLE IF NOT EXISTS cc_refusals (
  id INTEGER PRIMARY KEY,
  order_id INTEGER NOT NULL REFERENCES cc_orders(id),
  branch_id INTEGER NOT NULL REFERENCES branches(id),
  reason TEXT NOT NULL,
  user_id INTEGER NOT NULL REFERENCES users(id),
  sent_at TEXT NOT NULL,                       -- when this branch got the order
  at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS ix_cc_refusals_order ON cc_refusals(order_id);
`;
