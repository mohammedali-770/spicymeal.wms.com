'use strict';
// Customer insights and WhatsApp campaign levels: tables. All crm_* tables.
// Personal data rules: a phone number is stored only encrypted (crm_phones.phone_enc) and as a keyed hash (phone_hash) used
// for every join. No customer names, no cashier or driver names are stored anywhere.

const SQL = `
CREATE TABLE IF NOT EXISTS crm_orders (
  order_ref TEXT PRIMARY KEY,                    -- LazyWait order_ref (never the reused order_number)
  lw_branch TEXT NOT NULL,
  day TEXT NOT NULL,                             -- Riyadh calendar day
  at_utc TEXT,
  status TEXT,
  kind TEXT NOT NULL,                            -- sale | zero | refund | void | unpaid | other
  order_type TEXT,                               -- pickup / delivery / dine_in; other labels (people's names) are stored as NULL
  source TEXT,
  total REAL, subtotal REAL, vat REAL, discount REAL,
  channel TEXT,                                  -- delivery_app | pickup | own_delivery | dine_in | unknown (set once detailed)
  phone_kind TEXT,                               -- mobile | suspect | landline | too_short | other | empty
  phone_hash TEXT,                               -- only for valid Saudi mobiles
  detailed INTEGER NOT NULL DEFAULT 0,           -- 1 once get_order was read
  fetched_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS ix_crmo_day ON crm_orders(day, lw_branch);
CREATE INDEX IF NOT EXISTS ix_crmo_phone ON crm_orders(phone_hash, day);
CREATE INDEX IF NOT EXISTS ix_crmo_todo ON crm_orders(detailed, day);
CREATE TABLE IF NOT EXISTS crm_order_lines (
  order_ref TEXT NOT NULL REFERENCES crm_orders(order_ref) ON DELETE CASCADE,
  line_no INTEGER NOT NULL,
  menu_item_id TEXT,
  quantity REAL, unit_price REAL, total REAL,
  is_refunded INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (order_ref, line_no)
);
CREATE INDEX IF NOT EXISTS ix_crmol_item ON crm_order_lines(menu_item_id);
CREATE TABLE IF NOT EXISTS crm_menu (
  menu_item_id TEXT PRIMARY KEY,
  name_en TEXT, name_ar TEXT, category TEXT,
  updated_at TEXT NOT NULL
);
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
CREATE TABLE IF NOT EXISTS crm_branch_days (     -- completeness of each branch-day against LazyWait's own summary
  lw_branch TEXT NOT NULL,
  day TEXT NOT NULL,
  rows INTEGER, settled INTEGER, gross REAL,      -- ours, from the stored orders
  lw_settled INTEGER, lw_gross REAL, lw_net REAL, lw_vat REAL, lw_discounts REAL,
  undetailed INTEGER,                             -- orders whose phone and lines are not read yet
  status TEXT NOT NULL,                           -- complete | mismatch | pending
  checked_at TEXT NOT NULL,
  PRIMARY KEY (lw_branch, day)
);
CREATE TABLE IF NOT EXISTS crm_runs (            -- each collection run: counts and errors only, never numbers or names
  id INTEGER PRIMARY KEY,
  started_at TEXT NOT NULL, finished_at TEXT,
  kind TEXT NOT NULL,                            -- nightly | backfill | manual
  days TEXT, calls INTEGER, orders INTEGER, detailed INTEGER, errors INTEGER, note TEXT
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
  status TEXT NOT NULL DEFAULT 'active',         -- active | stopped | replaced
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
  status TEXT NOT NULL DEFAULT 'waiting',        -- waiting | next | file_ready | sent | measured | done | stopped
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
CREATE TABLE IF NOT EXISTS crm_access (          -- every reveal, file download and opt-out entry (who, what, how many; never the number)
  id INTEGER PRIMARY KEY,
  at TEXT NOT NULL,
  user_id INTEGER REFERENCES users(id),
  action TEXT NOT NULL,                          -- reveal | download | optout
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

module.exports = { SQL };
