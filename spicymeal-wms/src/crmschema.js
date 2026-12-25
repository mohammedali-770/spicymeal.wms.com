// Customer insights and WhatsApp campaign levels: tables. All crm_* tables and views.
// Orders come from the shared LazyWait store (lwstore.js: lw_orders, lw_order_items, lw_order_payments, lw_menu_items, lw_reconcile),
// filled by the one LazyWait sync (lwsync.js). This module never pulls LazyWait orders itself; the views below give the rest of
// Customer insights the shape it uses (amounts in riyals, a kind per order, a channel per order).
// Personal data rules: a phone number is stored only encrypted (crm_phones.phone_enc). Every join uses the shared 12-hex customer key
// (HMAC-SHA256 with CUSTOMER_KEY_SECRET over the 9-digit 5XXXXXXXX form). No customer, cashier or driver names are read.

const APP_WORDS = ['locate', 'hunger', 'keeta', 'jahez', 'to you', 'toyou', 'mrsool', 'noon', 'koinz', 'shgardi'];

const VIEWS = `
DROP VIEW IF EXISTS crm_orders;
CREATE VIEW crm_orders AS SELECT
  o.order_ref, o.lw_branch, o.cal_date AS day, o.created_utc AS at_utc, o.status,
  CASE o.status WHEN 'PAID' THEN (CASE WHEN o.total_h > 0 THEN 'sale' WHEN o.total_h = 0 THEN 'zero' ELSE 'refund' END)
    WHEN 'REFUND' THEN 'refund' WHEN 'UNPAID' THEN 'unpaid' ELSE 'void' END AS kind,
  o.total_h / 100.0 AS total, o.tax_n / 1e9 AS vat,
  CASE WHEN o.channel_group LIKE 'Delivery apps%' THEN 'delivery_app'
    WHEN EXISTS (SELECT 1 FROM lw_order_payments p WHERE p.order_ref = o.order_ref AND (${APP_WORDS.map((w) => `lower(p.method) LIKE '%${w}%'`).join(' OR ')})) THEN 'delivery_app'
    WHEN o.order_type_class = 'Pickup' THEN 'pickup'
    WHEN o.order_type_class IN ('Delivery', 'Driver-named') THEN 'own_delivery'   -- types named after a person are SpicyMeal's own drivers (owner)
    WHEN lower(o.order_type_raw) IN ('dine_in', 'dine in') THEN 'dine_in'
    ELSE 'unknown' END AS channel,
  o.customer_key AS phone_hash, (o.detail_at IS NOT NULL) AS detailed
FROM lw_orders o;
DROP VIEW IF EXISTS crm_order_lines;
CREATE VIEW crm_order_lines AS SELECT order_ref, seq AS line_no, menu_item_id, quantity_m / 1000.0 AS quantity, total_n / 1e9 AS total, is_refunded
FROM lw_order_items;
DROP VIEW IF EXISTS crm_menu;
CREATE VIEW crm_menu AS SELECT menu_item_id, name_en, name_ar, category_en AS category FROM lw_menu_items;
`;

const SQL = `
CREATE TABLE IF NOT EXISTS crm_phones (
  phone_hash TEXT PRIMARY KEY,
  phone_enc TEXT NOT NULL,                       -- AES-256-GCM, key outside the database
  shared_manual INTEGER,                         -- owner's decision: 1 shared, 0 not shared, NULL = by the rule
  opted_out_at TEXT,                             -- permanent; always wins
  opted_out_by INTEGER REFERENCES users(id),
  opt_out_note TEXT,
  first_seen TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS crm_customers (       -- rebuilt from crm_orders; one row per valid, non-shared mobile
  phone_hash TEXT PRIMARY KEY REFERENCES crm_phones(phone_hash),
  as_of TEXT NOT NULL,
  first_day TEXT, last_day TEXT,
  visit_days INTEGER, orders INTEGER,
  revenue REAL, revenue_365 REAL,                -- net, excluding VAT, after discount
  gross REAL,                                    -- including VAT
  usual_gap REAL, cutoff REAL, recency INTEGER,
  stage TEXT, top_channel TEXT, home_branch TEXT, favourite_item TEXT,
  high_spender INTEGER, frequent INTEGER, loyal INTEGER,
  r INTEGER, f INTEGER, m INTEGER
);
CREATE INDEX IF NOT EXISTS ix_crmc_stage ON crm_customers(stage);
CREATE TABLE IF NOT EXISTS crm_shared (          -- numbers found to be staff, branch or relay phones (by rule or by hand)
  phone_hash TEXT PRIMARY KEY,
  orders INTEGER, active_days INTEGER,
  decided_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS crm_campaigns (
  id INTEGER PRIMARY KEY,
  code TEXT NOT NULL,                            -- e.g. C3; with version it makes the campaign key C3-v2
  version INTEGER NOT NULL,
  name TEXT NOT NULL,
  rule_key TEXT NOT NULL,                        -- which audience rule (see crmcampaigns.RULES)
  params TEXT NOT NULL,                          -- JSON: the rule's settings at build time
  split TEXT NOT NULL,                           -- JSON: {levels:10} or {sizes:[500,null]}
  freeze_day TEXT NOT NULL,                      -- data cut-off: last complete day used
  template_ar TEXT, template_en TEXT,
  offer TEXT,                                    -- plain words; e.g. "10 SAR off pickup >= 40 SAR, code BACK10"
  discount_code TEXT,                            -- the LazyWait discount record name, when there is one
  file_vars TEXT NOT NULL DEFAULT '[]',          -- JSON: what goes in var1, var2 … ("code", "valid_until", "favourite")
  status TEXT NOT NULL DEFAULT 'active',         -- active | stopped | replaced | auto (a come-back message, crmauto.js)
  created_by INTEGER REFERENCES users(id),
  created_at TEXT NOT NULL,
  UNIQUE (code, version)
);
CREATE TABLE IF NOT EXISTS crm_members (
  campaign_id INTEGER NOT NULL REFERENCES crm_campaigns(id),
  phone_hash TEXT NOT NULL,
  level INTEGER NOT NULL,
  favourite_item TEXT,
  PRIMARY KEY (campaign_id, phone_hash)
);
CREATE INDEX IF NOT EXISTS ix_crmm_level ON crm_members(campaign_id, level);
CREATE TABLE IF NOT EXISTS crm_levels (
  campaign_id INTEGER NOT NULL REFERENCES crm_campaigns(id),
  level INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'waiting',        -- waiting | next | file_ready | sending | sent | measured | done | stopped
  drawn INTEGER NOT NULL,                        -- members drawn into the level when the campaign was built
  file_rows INTEGER,                             -- rows in the released file
  dropped TEXT,                                  -- JSON counts: ordered since, opted out, shared, already released
  released_at TEXT, released_by INTEGER REFERENCES users(id),
  send_day TEXT,                                 -- Riyadh day of the send, from LazyWait's campaign record when possible
  lw_campaign_name TEXT, lw_campaign_id TEXT, lw_counters TEXT,
  sent_by INTEGER REFERENCES users(id), sent_noted_at TEXT,
  result TEXT, measured_at TEXT,                 -- JSON from crmcampaigns.measure
  decision TEXT, decided_by INTEGER REFERENCES users(id), decided_at TEXT,
  PRIMARY KEY (campaign_id, level)
);
CREATE TABLE IF NOT EXISTS crm_released (        -- every number put in a released file: the "already shared" register
  phone_hash TEXT NOT NULL,
  campaign_id INTEGER NOT NULL REFERENCES crm_campaigns(id),
  level INTEGER NOT NULL,
  released_at TEXT NOT NULL,
  PRIMARY KEY (phone_hash, campaign_id)
);
CREATE INDEX IF NOT EXISTS ix_crmr_phone ON crm_released(phone_hash);
CREATE TABLE IF NOT EXISTS crm_messages (        -- the Meta template a campaign is sent with from the ERP (crmsend.js)
  campaign_id INTEGER PRIMARY KEY REFERENCES crm_campaigns(id),
  template TEXT NOT NULL,
  lang TEXT NOT NULL,                            -- ar | en | en_US
  tested_at TEXT,                                -- a test with exactly this template reached WhatsApp
  updated_by INTEGER REFERENCES users(id), updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS crm_level_sends (     -- a level sent by the ERP itself
  campaign_id INTEGER NOT NULL REFERENCES crm_campaigns(id),
  level INTEGER NOT NULL,
  state TEXT NOT NULL,                           -- sending | paused | done
  pause_reason TEXT,                             -- NULL when a person paused it
  template TEXT NOT NULL, lang TEXT NOT NULL,
  words_day TEXT,                                -- the last send day the offer's date in the messages was worked out for
  started_by INTEGER REFERENCES users(id), started_at TEXT NOT NULL, finished_at TEXT,
  PRIMARY KEY (campaign_id, level)
);
CREATE TABLE IF NOT EXISTS crm_sends (           -- one message to one customer (by customer key, never the number)
  id INTEGER PRIMARY KEY,
  campaign_id INTEGER NOT NULL REFERENCES crm_campaigns(id),
  level INTEGER NOT NULL,
  phone_hash TEXT NOT NULL,
  vars TEXT NOT NULL DEFAULT '[]',               -- JSON: the words filled into the template
  status TEXT NOT NULL DEFAULT 'QUEUED',         -- QUEUED | SENDING | SENT | FAILED | SKIPPED
  reason TEXT,                                   -- why it failed or was left out (crmsend.REASONS)
  tries INTEGER NOT NULL DEFAULT 0, next_try_at TEXT, tried_at TEXT,
  claim TEXT,                                    -- the run that took it; 'out' from the moment it is handed to WhatsApp
  wamid TEXT, delivery TEXT,                     -- Meta's message id, and sent | delivered | read | failed
  created_at TEXT NOT NULL, sent_at TEXT, replied_at TEXT,
  UNIQUE (campaign_id, level, phone_hash)
);
CREATE INDEX IF NOT EXISTS ix_crmsend_line ON crm_sends(status, id);
CREATE INDEX IF NOT EXISTS ix_crmsend_wamid ON crm_sends(wamid);
CREATE INDEX IF NOT EXISTS ix_crmsend_tried ON crm_sends(tried_at);
CREATE TABLE IF NOT EXISTS crm_auto (            -- come-back messages: one row per message (crmauto.MESSAGES), and 'rating' (ratings.js)
  key TEXT PRIMARY KEY,
  campaign_id INTEGER NOT NULL REFERENCES crm_campaigns(id),
  state TEXT NOT NULL DEFAULT 'off',             -- off | on | paused
  pause_reason TEXT,
  days INTEGER,                                  -- second visit: days since the visit; rating: days before the same customer is asked again
  max_away INTEGER NOT NULL,                     -- nobody away longer than this
  daily INTEGER NOT NULL,                        -- people a day
  last_day TEXT,                                 -- Riyadh day its people were last picked
  on_by INTEGER REFERENCES users(id), on_at TEXT,
  updated_by INTEGER REFERENCES users(id), updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS crm_auto_picks (      -- who was due on a day: messaged, or left out on purpose to compare
  id INTEGER PRIMARY KEY,
  key TEXT NOT NULL,
  campaign_id INTEGER NOT NULL REFERENCES crm_campaigns(id),
  level INTEGER NOT NULL,                        -- the day as a number, 20261224
  phone_hash TEXT NOT NULL,
  day TEXT NOT NULL, until TEXT NOT NULL,        -- the 14 days in which an order counts as coming back
  held INTEGER NOT NULL DEFAULT 0,
  UNIQUE (campaign_id, level, phone_hash)
);
CREATE INDEX IF NOT EXISTS ix_crmap_phone ON crm_auto_picks(phone_hash, day);
CREATE INDEX IF NOT EXISTS ix_crmap_key ON crm_auto_picks(key, until);
CREATE TABLE IF NOT EXISTS crm_ratings (         -- one customer asked to rate one order, and the answer (ratings.js)
  id INTEGER PRIMARY KEY,
  token TEXT NOT NULL UNIQUE,                    -- the secret part of the link in the message
  campaign_id INTEGER NOT NULL REFERENCES crm_campaigns(id),
  level INTEGER NOT NULL,                        -- the day asked as a number, 20261224
  phone_hash TEXT NOT NULL,
  order_ref TEXT NOT NULL UNIQUE, order_number TEXT,
  lw_branch TEXT NOT NULL, order_day TEXT NOT NULL,
  lang TEXT NOT NULL,                            -- ar | en
  asked_day TEXT NOT NULL,
  stars INTEGER CHECK (stars BETWEEN 1 AND 5),
  reason TEXT,                                   -- FOOD | WRONG | SLOW | STAFF | DELIVERY
  comment TEXT,
  rated_at TEXT,
  closed INTEGER NOT NULL DEFAULT 0,             -- 1: the stars can no longer change; 2: the comment was sent too
  comment_id INTEGER REFERENCES ig_comments(id)  -- the complaint a low rating opened
);
CREATE INDEX IF NOT EXISTS ix_crmrate_phone ON crm_ratings(phone_hash, asked_day);
CREATE INDEX IF NOT EXISTS ix_crmrate_rated ON crm_ratings(rated_at);
CREATE INDEX IF NOT EXISTS ix_crmrate_day ON crm_ratings(campaign_id, level);
CREATE TABLE IF NOT EXISTS crm_access (          -- every reveal, file download and opt-out entry (who, what, how many; never the number)
  id INTEGER PRIMARY KEY,
  at TEXT NOT NULL,
  user_id INTEGER REFERENCES users(id),
  action TEXT NOT NULL,                          -- reveal | download | send | optout
  campaign_id INTEGER, level INTEGER,
  phone_hash TEXT, rows INTEGER
);
CREATE INDEX IF NOT EXISTS ix_crma_user ON crm_access(user_id, action, at);
CREATE TRIGGER IF NOT EXISTS crm_access_no_update BEFORE UPDATE ON crm_access BEGIN SELECT RAISE(ABORT, 'crm_access is append-only'); END;
CREATE TRIGGER IF NOT EXISTS crm_access_no_delete BEFORE DELETE ON crm_access BEGIN SELECT RAISE(ABORT, 'crm_access is append-only'); END;
CREATE TABLE IF NOT EXISTS crm_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
`;

function ensure(db) {
  if (db.isPostgres) return;   // on Postgres the tables and views come from pg/schema.sql (scripts/pg-schema.js)
  db.exec(SQL);
  db.exec(VIEWS);
}

module.exports = { SQL, VIEWS, ensure };
