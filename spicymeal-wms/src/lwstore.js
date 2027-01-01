'use strict';
// The shared LazyWait orders store: one row per LazyWait order (order_ref), with its payment lines and menu lines.
// Sales Intelligence, Delivery drivers and Customer insights all read it, so LazyWait is pulled once (lwsync.js), not once per module.
//
// Rules (owner's brief, 19 Dec 2026):
//   - order_ref is the key (text up to 64: 20 characters in LazyWait's old system, a UUID in its new one). Re-loading an order updates it.
//   - Money is never a float. Totals, payments and item amounts are whole halalas (*_h). VAT and discount arrive from LazyWait with
//     float noise (3.6782999999999997, 0.21739130434782608), so VAT is kept in billionths of a riyal (*_n) and the discount (a /1.15
//     figure with long decimals) in trillionths (*_p); both are rounded only for display. Billionths were not enough for the discount:
//     two archive months then missed the control number by 0.01.
//   - No customer names or phone numbers. A phone becomes customer_key (HMAC-SHA256 with CUSTOMER_KEY_SECRET, first 12 hex) at the door;
//     the phone itself is handed to registered phone hooks (Customer insights) and then dropped.
//   - Order types and driver names are stored exactly as recorded: never trimmed, merged or translated.
//   - cashier is a staff name: only CFO and Admin screens show it (decision 2); Delivery drivers never reads it.

const crypto = require('node:crypto');

const SCHEMA = `
CREATE TABLE IF NOT EXISTS lw_orders (
  order_ref TEXT PRIMARY KEY CHECK (length(order_ref) BETWEEN 1 AND 64),
  lw_branch TEXT NOT NULL,                      -- LazyWait branch id
  order_id TEXT, order_number TEXT,             -- receipt numbers (A/B/C/D/CS till, CC call centre, # apps); not unique
  created_utc TEXT NOT NULL,                    -- YYYY-MM-DDTHH:MM:SS.sssZ
  local_ts TEXT NOT NULL,                       -- Riyadh clock (UTC+3, no DST), 'YYYY-MM-DD HH:MM:SS'
  cal_date TEXT NOT NULL,                       -- Riyadh calendar day (00-24): the day LazyWait's day filters use
  local_hour INTEGER NOT NULL,
  weekday INTEGER NOT NULL,                     -- of the calendar day, Monday = 0 … Sunday = 6
  biz_date TEXT NOT NULL,                       -- business day: local time minus the branch's cut-off hour (lw_branches.cutoff_hour)
  source TEXT,                                  -- LAZYWAITPOS, LWAPI, DELIVERECT, LW_CC, Locate, Spicy Meal App …
  channel_group TEXT NOT NULL, channel TEXT NOT NULL,
  order_type_raw TEXT,                          -- exact text
  order_type_class TEXT NOT NULL CHECK (order_type_class IN ('Pickup','Delivery','Driver-named','Unspecified')),
  driver_name TEXT,                             -- = order_type_raw when Driver-named, exact
  status TEXT NOT NULL CHECK (status IN ('PAID','REFUND','VOID_REVERSAL','CANCELLED','UNPAID')),
  lw_status TEXT, fulfillment_status TEXT,      -- LazyWait's own words (sync only)
  total_h INTEGER NOT NULL,                     -- incl. VAT, after discount
  tax_n INTEGER NOT NULL DEFAULT 0,             -- VAT part, billionths of a riyal
  discount_p INTEGER NOT NULL DEFAULT 0,        -- discount before VAT, trillionths of a riyal
  subtotal_h INTEGER, tip_h INTEGER, delivery_fee_h INTEGER, other_taxes_h INTEGER,
  cashier TEXT,                                 -- staff user name as recorded (CFO and Admin only)
  terminal_id TEXT,
  customer_key TEXT CHECK (customer_key IS NULL OR length(customer_key) = 12),
  has_customer_name INTEGER CHECK (has_customer_name IN (0,1)),
  staff_present INTEGER CHECK (staff_present IN (0,1)),
  o2p_min REAL,                                 -- minutes from order to last payment (archive only; a processing proxy)
  origin TEXT NOT NULL CHECK (origin IN ('ARCHIVE','SYNC')),
  detail_at TEXT,                               -- when get_order (payments, items, phone) was read; empty = list data only
  last_listed_at TEXT,                          -- the last list pass that returned this order (an order LazyWait stops returning keeps an old value)
  first_seen TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS ix_lwo_biz ON lw_orders(biz_date, lw_branch);
CREATE INDEX IF NOT EXISTS ix_lwo_cal ON lw_orders(cal_date, lw_branch);
CREATE INDEX IF NOT EXISTS ix_lwo_cust ON lw_orders(customer_key, biz_date) WHERE customer_key IS NOT NULL;
CREATE INDEX IF NOT EXISTS ix_lwo_driver ON lw_orders(driver_name, biz_date) WHERE driver_name IS NOT NULL;
CREATE INDEX IF NOT EXISTS ix_lwo_nodetail ON lw_orders(cal_date) WHERE detail_at IS NULL AND origin = 'SYNC';
CREATE TABLE IF NOT EXISTS lw_order_payments (
  order_ref TEXT NOT NULL REFERENCES lw_orders(order_ref) ON DELETE CASCADE,
  seq INTEGER NOT NULL,
  method TEXT,                                  -- as recorded (جهاز جيديا, CASH, Online - Locate …)
  amount_h INTEGER NOT NULL,
  pay_class TEXT NOT NULL CHECK (pay_class IN ('Cash','Card / terminal','Online','Coupon')),
  PRIMARY KEY (order_ref, seq)
);
CREATE TABLE IF NOT EXISTS lw_order_items (
  order_ref TEXT NOT NULL REFERENCES lw_orders(order_ref) ON DELETE CASCADE,
  seq INTEGER NOT NULL,
  menu_item_id TEXT, name TEXT,                 -- the name is sometimes empty in LazyWait
  quantity_m INTEGER NOT NULL,                  -- quantity in thousandths
  unit_price_n INTEGER, total_n INTEGER,        -- billionths of a riyal, as LazyWait gives them
  addons TEXT,                                  -- JSON [{name, quantity, price}]
  is_refunded INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (order_ref, seq)
);
CREATE INDEX IF NOT EXISTS ix_lwi_item ON lw_order_items(menu_item_id);
CREATE TABLE IF NOT EXISTS lw_branch_names (    -- a branch's names over time (the id never changes)
  lw_id TEXT NOT NULL, name_en TEXT NOT NULL DEFAULT '', name_ar TEXT NOT NULL DEFAULT '',
  first_seen TEXT NOT NULL, last_seen TEXT NOT NULL,
  PRIMARY KEY (lw_id, name_en, name_ar)
);
CREATE TABLE IF NOT EXISTS lw_menu_items (
  menu_item_id TEXT PRIMARY KEY, name_en TEXT, name_ar TEXT, category_en TEXT, category_ar TEXT,
  prices TEXT,                                  -- JSON [{price_id, size, price}]
  seen_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS lw_discounts (        -- LazyWait's discounts, read nightly; the branch POS fills its discount list from them
  lw_id TEXT PRIMARY KEY, name TEXT,
  is_percentage INTEGER NOT NULL DEFAULT 0,
  amount_p INTEGER,                             -- percent, or riyals BEFORE VAT (LazyWait keeps fixed amounts without VAT), trillionths
  minimum_spend_p INTEGER,                      -- riyals before VAT, trillionths
  active INTEGER NOT NULL DEFAULT 1, auto_apply INTEGER NOT NULL DEFAULT 0,
  is_promo_code INTEGER NOT NULL DEFAULT 0, promo_code TEXT,
  valid_from TEXT, valid_to TEXT,
  branch_ids TEXT,                              -- JSON array of LazyWait branch ids, or null for every branch
  seen_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS lw_channel_rules (   -- one table, so a new delivery app is a row, not a code change
  id INTEGER PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('SOURCE','APP_LABEL')),
  pattern TEXT NOT NULL,                        -- SOURCE: exact source; APP_LABEL: text found in a payment label (case ignored)
  channel_group TEXT NOT NULL, channel TEXT NOT NULL,
  priority INTEGER NOT NULL,
  UNIQUE (kind, pattern)
);
CREATE TABLE IF NOT EXISTS lw_sync_runs (
  id INTEGER PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('ARCHIVE','HOURLY','NIGHT','BACKFILL','MANUAL')),
  started_at TEXT NOT NULL, finished_at TEXT,
  date_from TEXT, date_to TEXT,
  status TEXT NOT NULL CHECK (status IN ('RUNNING','OK','PARTIAL','FAILED')),
  orders INTEGER NOT NULL DEFAULT 0, details INTEGER NOT NULL DEFAULT 0, requests INTEGER NOT NULL DEFAULT 0,
  note TEXT
);
CREATE TABLE IF NOT EXISTS lw_reconcile (       -- a Riyadh calendar day of one branch checked against LazyWait's get_sales_summary
  lw_branch TEXT NOT NULL, cal_date TEXT NOT NULL,
  lw_orders INTEGER, lw_gross_h INTEGER, lw_vat_h INTEGER,
  our_orders INTEGER NOT NULL, our_gross_h INTEGER NOT NULL, our_vat_h INTEGER NOT NULL,
  ok INTEGER NOT NULL CHECK (ok IN (0,1)),
  checked_at TEXT NOT NULL,
  PRIMARY KEY (lw_branch, cal_date)
);
CREATE TABLE IF NOT EXISTS si_daily (           -- branch × business day, rebuilt from lw_orders (Sales Intelligence screens read this)
  lw_branch TEXT NOT NULL, biz_date TEXT NOT NULL,
  rows_n INTEGER NOT NULL,
  paid_n INTEGER NOT NULL, gross_h INTEGER NOT NULL, paid_tax_n INTEGER NOT NULL,
  refund_n INTEGER NOT NULL, refund_h INTEGER NOT NULL,
  voidrev_n INTEGER NOT NULL, voidrev_h INTEGER NOT NULL,
  cancel_n INTEGER NOT NULL, cancel_h INTEGER NOT NULL,
  vat_n INTEGER NOT NULL,                       -- VAT of every row except CANCELLED
  disc_p INTEGER NOT NULL, discounted_n INTEGER NOT NULL, zero_n INTEGER NOT NULL,
  pickup_n INTEGER NOT NULL, delivery_n INTEGER NOT NULL, driver_n INTEGER NOT NULL,
  pos_h INTEGER NOT NULL, cc_h INTEGER NOT NULL, apps_h INTEGER NOT NULL, api_h INTEGER NOT NULL,
  pay_cash_h INTEGER NOT NULL, pay_card_h INTEGER NOT NULL, pay_online_h INTEGER NOT NULL, pay_coupon_h INTEGER NOT NULL,
  customers_n INTEGER NOT NULL,                 -- distinct customer keys with a PAID order that day
  PRIMARY KEY (lw_branch, biz_date)
);
CREATE INDEX IF NOT EXISTS ix_sid_day ON si_daily(biz_date);
CREATE TABLE IF NOT EXISTS si_customers (       -- each customer key's first business day with a PAID order (any branch)
  customer_key TEXT PRIMARY KEY, first_biz_date TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS ix_sic_first ON si_customers(first_biz_date);
CREATE TABLE IF NOT EXISTS si_cust_month (      -- who bought where in which business month (PAID, with a customer key)
  month TEXT NOT NULL, lw_branch TEXT NOT NULL, customer_key TEXT NOT NULL, orders INTEGER NOT NULL,
  PRIMARY KEY (month, lw_branch, customer_key)
);
`;

// The archive's channel rule (spicymeal-intelligence scripts/process.py), plus LazyWait's new-system sources.
const DEFAULT_RULES = [
  ['SOURCE', 'LAZYWAITPOS', 'In-store POS', 'In-store POS', 10],
  ['SOURCE', 'LW_CC', 'Call center', 'Call center', 20],
  ['SOURCE', 'Locate', 'Delivery apps', 'Locate', 30],
  ['SOURCE', 'Spicy Meal App', 'LazyWait API (other)', 'Spicy Meal App', 40],   // our own app; the group it was in as LWAPI, so totals stay comparable
  ['APP_LABEL', 'Locate', 'Delivery apps', 'Locate', 100],
  ['APP_LABEL', 'Hunger', 'Delivery apps', 'HungerStation', 101],
  ['APP_LABEL', 'Jahez', 'Delivery apps', 'Jahez', 102],
  ['APP_LABEL', 'Keeta', 'Delivery apps', 'Keeta', 103],
  ['APP_LABEL', 'ToYou', 'Delivery apps', 'ToYou', 104],
  ['APP_LABEL', 'Mrsool', 'Delivery apps', 'Mrsool', 105],
  ['APP_LABEL', 'Noon', 'Delivery apps', 'Noon Food', 106],
  ['APP_LABEL', 'Koinz', 'Delivery apps', 'Koinz', 107],
  ['APP_LABEL', 'Shgardi', 'Delivery apps', 'Shgardi', 108],
  ['APP_LABEL', 'Test', 'Delivery apps', 'Test channel', 109],
];
// The archive called the delivery-app group "Delivery apps (Deliverect)"; it is kept for archive rows so the control numbers hold.
const ARCHIVE_APPS_GROUP = 'Delivery apps (Deliverect)';

// Archive branch cut-offs (LazyWait branch setting in Nov 2026). The ERP uses 04:00 for every branch (owner's decision 1, 19 Dec 2026);
// these are kept so the archive's control numbers can be checked.
const ARCHIVE_CUTOFF = (lwBranch) => (lwBranch === 'oNPSzkYdbs9Vc51Rl5x6' ? 1 : 2);
const DEFAULT_CUTOFF = 4;

const LATE = { lw_branches: ['cutoff_hour INTEGER NOT NULL DEFAULT 4', 'city TEXT'], lw_orders: ['last_listed_at TEXT'], lw_sync_runs: ['failed_branches TEXT', 'resume TEXT', 'heartbeat_at TEXT'] };

function ensure(db) {
  // On Postgres the tables come from pg/schema.sql (scripts/pg-schema.js); only the default channel rules are added here.
  if (!db.isPostgres) db.exec(SCHEMA);
  for (const [t, cols] of Object.entries(db.isPostgres ? {} : LATE)) {
    const have = db.prepare(`PRAGMA table_info(${t})`).all().map((c) => c.name);
    for (const c of cols) if (!have.includes(c.split(' ')[0])) db.exec(`ALTER TABLE ${t} ADD COLUMN ${c}`);
  }
  const ins = db.prepare('INSERT OR IGNORE INTO lw_channel_rules (kind, pattern, channel_group, channel, priority) VALUES (?,?,?,?,?)');
  for (const r of DEFAULT_RULES) ins.run(...r);
}

// ───────────────────────── exact money ─────────────────────────
/** A decimal (number or string, possibly with float noise or an exponent) → integer units of 10^-scale, rounded half away from zero. */
function toUnits(v, scale, { bigint = false } = {}) {
  if (v === null || v === undefined || v === '') return bigint ? 0n : 0;
  let s = typeof v === 'number' ? String(v) : String(v).trim();
  if (/e/i.test(s)) s = Number(s).toFixed(Math.min(20, scale + 6));
  if (!/^[-+]?\d*(\.\d*)?$/.test(s) || s === '' || s === '.' || s === '-') throw new Error(`Not a number: ${String(v).slice(0, 30)}`);
  const neg = s.startsWith('-');
  s = s.replace(/^[-+]/, '');
  const [ip, fp = ''] = s.split('.');
  const digits = (fp + '0'.repeat(scale + 1)).slice(0, scale + 1);
  let n = BigInt(ip || '0') * 10n ** BigInt(scale) + BigInt(digits.slice(0, scale) || '0');
  if (Number(digits[scale]) >= 5) n += 1n;
  if (bigint) return neg ? -n : n;
  const out = Number(neg ? -n : n);
  if (!Number.isSafeInteger(out)) throw new Error('Amount too large');
  return out;
}
const toH = (v) => toUnits(v, 2);
const toN = (v) => toUnits(v, 9);
const toP = (v) => toUnits(v, 12, { bigint: true });   // a BigInt: 9,007 SAR and up do not fit a safe JS number
const N_PER_H = 10_000_000;
/** Display helpers: halalas or billionths → "123.45" (half away from zero for billionths). */
const fmtH = (h) => { const neg = h < 0; const a = Math.abs(h); return `${neg ? '-' : ''}${Math.floor(a / 100)}.${String(a % 100).padStart(2, '0')}`; };
const nToH = (n) => (n < 0 ? -Math.round(-n / N_PER_H) : Math.round(n / N_PER_H));
const fmtN = (n) => fmtH(Number((BigInt(n) * 2n + (n < 0 ? -1n : 1n) * BigInt(N_PER_H)) / (2n * BigInt(N_PER_H))));

// ───────────────────────── customer key ─────────────────────────
function normPhone(s) {
  let d = String(s ?? '').replace(/\D/g, '');
  if (d.startsWith('00')) d = d.slice(2);
  if (d.startsWith('966')) d = d.slice(3);
  d = d.replace(/^0+/, '');
  return d.length === 9 && d.startsWith('5') ? d : null;
}
/** The 12-hex customer key of a phone, or null when there is no valid mobile or no secret. */
function customerKey(phone, secret) {
  const p = normPhone(phone);
  if (!p || !secret) return null;
  return crypto.createHmac('sha256', secret).update(p).digest('hex').slice(0, 12);
}
const secretFromEnv = (env = process.env) => env.CUSTOMER_KEY_SECRET || null;
// A dummy number a delivery app sent in Aug-Sep 2026 (9,391 orders): not a person, left out of customer figures.
const DUMMY_CUSTOMER_KEYS = Object.freeze(['0be70b200813']);

// ───────────────────────── classification ─────────────────────────
const STD_TYPES = { pickup: 'Pickup', delivery: 'Delivery', Delivery: 'Delivery', 'توصيل': 'Delivery' };
function orderTypeClass(raw) {
  if (raw === null || raw === undefined || raw === '') return 'Unspecified';
  return STD_TYPES[raw] || 'Driver-named';
}

function loadRules(db) {
  return db.prepare('SELECT kind, pattern, channel_group, channel FROM lw_channel_rules ORDER BY priority, id').all();
}
/** (channel_group, channel) of an order. payLabels: payment method names (and payment type ids) recorded on the order. */
function channelOf({ source, orderId, orderNumber, payLabels = [] }, rules, { archive = false } = {}) {
  const src = source || '';
  const appsGroup = archive ? ARCHIVE_APPS_GROUP : 'Delivery apps';
  const bySource = rules.find((r) => r.kind === 'SOURCE' && r.pattern === src);
  if (bySource) return [bySource.channel_group === 'Delivery apps' ? appsGroup : bySource.channel_group, bySource.channel];
  if (src === 'DELIVERECT') {
    const labels = payLabels.map((l) => String(l || '').toLowerCase());
    for (const r of rules) if (r.kind === 'APP_LABEL' && labels.some((l) => l.includes(r.pattern.toLowerCase()))) return [appsGroup, r.channel];
    return [appsGroup, 'Deliverect (unidentified)'];
  }
  if (src === 'LWAPI') {
    const cc = String(orderId || '').startsWith('CC') || String(orderNumber || '').startsWith('CC');
    return cc ? ['Call center', 'Call center'] : ['LazyWait API (other)', 'LazyWait API (other)'];
  }
  // a source no rule knows: an app name in source counts as that app (REFERENCE §3), anything else is shown as itself
  const app = rules.find((r) => r.kind === 'APP_LABEL' && src.toLowerCase().includes(r.pattern.toLowerCase()));
  if (app) return [appsGroup, app.channel];
  return [`Other: ${src || 'unknown'}`, `Other: ${src || 'unknown'}`];
}
function payClass({ method, is_cash, online, payment_type_id }) {
  if (is_cash) return 'Cash';
  if (online || String(payment_type_id || '').startsWith('ONLINE') || /^online/i.test(String(method || ''))) return 'Online';
  if (/coupon|كوبون/i.test(String(method || ''))) return 'Coupon';
  return 'Card / terminal';
}
/** LazyWait connector status → archive status. unpaid orders are kept for audit but are not sales. */
function statusOf(lwStatus, totalH) {
  switch (String(lwStatus || '').toLowerCase()) {
    case 'paid': return 'PAID';
    case 'refunded': return 'REFUND';
    case 'void': return totalH < 0 ? 'VOID_REVERSAL' : 'CANCELLED';
    case 'unpaid': return 'UNPAID';
    default: return 'UNPAID';
  }
}

// ───────────────────────── time (Asia/Riyadh, UTC+3, no DST) ─────────────────────────
const TZ_MS = 3 * 3600e3;
const pad = (n) => String(n).padStart(2, '0');
function localParts(createdUtc) {
  const ms = Date.parse(createdUtc);
  if (Number.isNaN(ms)) throw new Error(`Bad order date: ${String(createdUtc).slice(0, 40)}`);
  const d = new Date(ms + TZ_MS);
  const cal = `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
  return { local_ts: `${cal} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}`, cal_date: cal,
    local_hour: d.getUTCHours(), weekday: (d.getUTCDay() + 6) % 7 };
}
const addDays = (day, n) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
/** Business day of a local timestamp ('YYYY-MM-DD HH:MM:SS') under a cut-off hour. */
const bizDate = (localTs, cutoff) => (Number(localTs.slice(11, 13)) < cutoff ? addDays(localTs.slice(0, 10), -1) : localTs.slice(0, 10));
const isoUtc = (ms) => new Date(ms).toISOString();

function cutoffs(db) {
  const m = new Map();
  for (const r of db.prepare('SELECT lw_id, cutoff_hour FROM lw_branches').all()) m.set(r.lw_id, r.cutoff_hour);
  return (lwBranch) => (m.has(lwBranch) ? m.get(lwBranch) : DEFAULT_CUTOFF);
}

/** Make sure a LazyWait branch exists (names and their history are kept). */
function touchBranch(db, lwId, nameEn = '', nameAr = '', now = isoUtc(Date.now())) {
  db.prepare(`INSERT INTO lw_branches (lw_id, name_en, name_ar, seen_at, cutoff_hour) VALUES (?,?,?,?,?)
              ON CONFLICT(lw_id) DO UPDATE SET name_en = CASE WHEN excluded.name_en <> '' THEN excluded.name_en ELSE lw_branches.name_en END,
                name_ar = CASE WHEN excluded.name_ar <> '' THEN excluded.name_ar ELSE lw_branches.name_ar END, seen_at = excluded.seen_at`)
    .run(lwId, nameEn || '', nameAr || '', now, DEFAULT_CUTOFF);
  if (nameEn || nameAr) {
    db.prepare(`INSERT INTO lw_branch_names (lw_id, name_en, name_ar, first_seen, last_seen) VALUES (?,?,?,?,?)
                ON CONFLICT(lw_id, name_en, name_ar) DO UPDATE SET last_seen = max(lw_branch_names.last_seen, excluded.last_seen),
                first_seen = min(lw_branch_names.first_seen, excluded.first_seen)`).run(lwId, nameEn || '', nameAr || '', now.slice(0, 10), now.slice(0, 10));
  }
}

/** Change a branch's cut-off hour (0-6) and recompute the business day of its orders; the summaries of every touched day are rebuilt. */
function setCutoff(db, lwId, hour) {
  const h = Number(hour);
  if (!Number.isInteger(h) || h < 0 || h > 6) throw Object.assign(new Error('The cut-off hour must be 0 to 6'), { status: 400 });
  db.prepare('UPDATE lw_branches SET cutoff_hour = ? WHERE lw_id = ?').run(h, lwId);
  db.prepare(`UPDATE lw_orders SET biz_date = CASE WHEN local_hour < ? THEN date(cal_date, '-1 day') ELSE cal_date END WHERE lw_branch = ?`).run(h, lwId);
  db.prepare('DELETE FROM si_daily WHERE lw_branch = ?').run(lwId);
  rebuildDaily(db, { lwBranch: lwId });
  refreshCustomers(db);
}

// ───────────────────────── writing orders ─────────────────────────
function writer(db) {
  const upsert = db.prepare(`INSERT INTO lw_orders (order_ref, lw_branch, order_id, order_number, created_utc, local_ts, cal_date, local_hour, weekday,
      biz_date, source, channel_group, channel, order_type_raw, order_type_class, driver_name, status, lw_status, fulfillment_status,
      total_h, tax_n, discount_p, subtotal_h, tip_h, delivery_fee_h, other_taxes_h, cashier, terminal_id, customer_key, has_customer_name,
      staff_present, o2p_min, origin, detail_at, last_listed_at, first_seen, updated_at)
    VALUES (:order_ref, :lw_branch, :order_id, :order_number, :created_utc, :local_ts, :cal_date, :local_hour, :weekday,
      :biz_date, :source, :channel_group, :channel, :order_type_raw, :order_type_class, :driver_name, :status, :lw_status, :fulfillment_status,
      :total_h, :tax_n, :discount_p, :subtotal_h, :tip_h, :delivery_fee_h, :other_taxes_h, :cashier, :terminal_id, :customer_key, :has_customer_name,
      :staff_present, :o2p_min, :origin, :detail_at, :last_listed_at, :now, :now)
    ON CONFLICT(order_ref) DO UPDATE SET lw_branch = excluded.lw_branch, order_id = coalesce(excluded.order_id, lw_orders.order_id),
      order_number = coalesce(excluded.order_number, lw_orders.order_number), created_utc = excluded.created_utc, local_ts = excluded.local_ts,
      cal_date = excluded.cal_date, local_hour = excluded.local_hour, weekday = excluded.weekday, biz_date = excluded.biz_date, source = excluded.source,
      channel_group = CASE WHEN excluded.channel = 'Deliverect (unidentified)' AND lw_orders.channel_group = excluded.channel_group THEN lw_orders.channel_group ELSE excluded.channel_group END,
      channel = CASE WHEN excluded.channel = 'Deliverect (unidentified)' AND lw_orders.channel_group = excluded.channel_group THEN lw_orders.channel ELSE excluded.channel END,
      order_type_raw = excluded.order_type_raw, order_type_class = excluded.order_type_class, driver_name = excluded.driver_name,
      status = excluded.status, lw_status = excluded.lw_status, fulfillment_status = excluded.fulfillment_status,
      total_h = excluded.total_h, tax_n = excluded.tax_n, discount_p = excluded.discount_p,
      subtotal_h = coalesce(excluded.subtotal_h, lw_orders.subtotal_h), tip_h = coalesce(excluded.tip_h, lw_orders.tip_h),
      delivery_fee_h = coalesce(excluded.delivery_fee_h, lw_orders.delivery_fee_h), other_taxes_h = coalesce(excluded.other_taxes_h, lw_orders.other_taxes_h),
      cashier = coalesce(excluded.cashier, lw_orders.cashier), terminal_id = coalesce(excluded.terminal_id, lw_orders.terminal_id),
      customer_key = coalesce(excluded.customer_key, lw_orders.customer_key),
      has_customer_name = coalesce(excluded.has_customer_name, lw_orders.has_customer_name),
      staff_present = coalesce(excluded.staff_present, lw_orders.staff_present), o2p_min = coalesce(excluded.o2p_min, lw_orders.o2p_min),
      origin = CASE WHEN lw_orders.origin = 'ARCHIVE' AND excluded.origin = 'SYNC' THEN 'SYNC' ELSE excluded.origin END,
      detail_at = CASE WHEN excluded.detail_at IS NOT NULL THEN excluded.detail_at
        WHEN excluded.origin = 'SYNC' AND (lw_orders.status <> excluded.status OR lw_orders.total_h <> excluded.total_h) THEN NULL
        ELSE lw_orders.detail_at END,
      last_listed_at = coalesce(excluded.last_listed_at, lw_orders.last_listed_at),
      updated_at = excluded.updated_at`);
  const delPay = db.prepare('DELETE FROM lw_order_payments WHERE order_ref = ?');
  const insPay = db.prepare('INSERT INTO lw_order_payments (order_ref, seq, method, amount_h, pay_class) VALUES (?,?,?,?,?)');
  const delItems = db.prepare('DELETE FROM lw_order_items WHERE order_ref = ?');
  const insItem = db.prepare(`INSERT INTO lw_order_items (order_ref, seq, menu_item_id, name, quantity_m, unit_price_n, total_n, addons, is_refunded)
                              VALUES (?,?,?,?,?,?,?,?,?)`);
  const ORDER_KEYS = ['order_ref', 'lw_branch', 'order_id', 'order_number', 'created_utc', 'local_ts', 'cal_date', 'local_hour', 'weekday', 'biz_date',
    'source', 'channel_group', 'channel', 'order_type_raw', 'order_type_class', 'driver_name', 'status', 'lw_status', 'fulfillment_status', 'total_h',
    'tax_n', 'discount_p', 'subtotal_h', 'tip_h', 'delivery_fee_h', 'other_taxes_h', 'cashier', 'terminal_id', 'customer_key', 'has_customer_name',
    'staff_present', 'o2p_min', 'origin', 'detail_at', 'last_listed_at'];
  return {
    /** row: lw_orders columns; payments: [{method, amount_h, pay_class}] or undefined (= leave as is); items likewise. */
    write(row, payments, items, now) {
      const p = { now };
      for (const k of ORDER_KEYS) p[k] = row[k] === undefined ? null : row[k];
      upsert.run(p);
      if (payments) { delPay.run(row.order_ref); payments.forEach((x, i) => insPay.run(row.order_ref, i, x.method ?? null, x.amount_h, x.pay_class)); }
      if (items) this.writeItems(row.order_ref, items);
    },
    writeItems(orderRef, items) {
      delItems.run(orderRef);
      (items || []).forEach((x, i) => insItem.run(orderRef, i, x.menu_item_id ?? null, x.name ?? null, x.quantity_m, x.unit_price_n ?? null,
        x.total_n ?? null, x.addons ?? null, x.is_refunded ? 1 : 0));
    },
  };
}

// ───────────────────────── summaries ─────────────────────────
/** Rebuild si_daily for business days in [from, to] (both optional) and optionally one branch. */
function rebuildDaily(db, { from = null, to = null, lwBranch = null } = {}) {
  const where = [], args = [];
  if (from) { where.push('o.biz_date >= ?'); args.push(from); }
  if (to) { where.push('o.biz_date <= ?'); args.push(to); }
  if (lwBranch) { where.push('o.lw_branch = ?'); args.push(lwBranch); }
  const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const dw = w.replaceAll('o.', '');
  db.prepare(`DELETE FROM si_daily ${dw}`).run(...args);
  const dummy = DUMMY_CUSTOMER_KEYS.map((k) => `'${k}'`).join(',');
  db.prepare(`INSERT INTO si_daily
    SELECT o.lw_branch, o.biz_date, count(*),
      sum(o.status='PAID'), coalesce(sum(CASE WHEN o.status='PAID' THEN o.total_h END),0), coalesce(sum(CASE WHEN o.status='PAID' THEN o.tax_n END),0),
      sum(o.status='REFUND'), coalesce(sum(CASE WHEN o.status='REFUND' THEN o.total_h END),0),
      sum(o.status='VOID_REVERSAL'), coalesce(sum(CASE WHEN o.status='VOID_REVERSAL' THEN o.total_h END),0),
      sum(o.status='CANCELLED'), coalesce(sum(CASE WHEN o.status='CANCELLED' THEN o.total_h END),0),
      coalesce(sum(CASE WHEN o.status IN ('PAID','REFUND','VOID_REVERSAL') THEN o.tax_n END),0),
      coalesce(sum(CASE WHEN o.status='PAID' THEN o.discount_p END),0), sum(o.status='PAID' AND o.discount_p > 0), sum(o.status='PAID' AND o.total_h = 0),
      sum(o.status='PAID' AND o.order_type_class='Pickup'), sum(o.status='PAID' AND o.order_type_class='Delivery'), sum(o.status='PAID' AND o.order_type_class='Driver-named'),
      coalesce(sum(CASE WHEN o.status='PAID' AND o.channel_group='In-store POS' THEN o.total_h END),0),
      coalesce(sum(CASE WHEN o.status='PAID' AND o.channel_group='Call center' THEN o.total_h END),0),
      coalesce(sum(CASE WHEN o.status='PAID' AND o.channel_group LIKE 'Delivery apps%' THEN o.total_h END),0),
      coalesce(sum(CASE WHEN o.status='PAID' AND o.channel_group='LazyWait API (other)' THEN o.total_h END),0),
      coalesce(sum(p.cash),0), coalesce(sum(p.card),0), coalesce(sum(p.online),0), coalesce(sum(p.coupon),0),
      count(DISTINCT CASE WHEN o.status='PAID' AND o.customer_key NOT IN (${dummy}) THEN o.customer_key END)
    FROM lw_orders o
    LEFT JOIN (SELECT pm.order_ref, sum(CASE WHEN pay_class='Cash' THEN amount_h END) cash, sum(CASE WHEN pay_class='Card / terminal' THEN amount_h END) card,
                      sum(CASE WHEN pay_class='Online' THEN amount_h END) online, sum(CASE WHEN pay_class='Coupon' THEN amount_h END) coupon
               FROM lw_order_payments pm JOIN lw_orders oo ON oo.order_ref = pm.order_ref ${w.replaceAll('o.', 'oo.')} GROUP BY pm.order_ref) p
      ON p.order_ref = o.order_ref AND o.status IN ('PAID','REFUND','VOID_REVERSAL')
    ${w ? `${w} AND` : 'WHERE'} o.status <> 'UNPAID'
    GROUP BY o.lw_branch, o.biz_date`).run(...args, ...args);
  if (!lwBranch) refreshCustomers(db, { from, to });
}

/** Keep si_customers up to date for orders of business days [from, to] (whole table when both are empty). */
function refreshCustomers(db, { from = null, to = null } = {}) {
  if (!from && !to) db.exec('DELETE FROM si_customers');
  const w = from || to ? ` AND biz_date BETWEEN '${from || '0000-00-00'}' AND '${to || '9999-12-31'}'` : '';
  if ((from && !/^\d{4}-\d{2}-\d{2}$/.test(from)) || (to && !/^\d{4}-\d{2}-\d{2}$/.test(to))) throw new Error('Bad date');
  db.exec(`INSERT INTO si_customers (customer_key, first_biz_date)
    SELECT customer_key, min(biz_date) FROM lw_orders WHERE status = 'PAID' AND customer_key IS NOT NULL${w} GROUP BY customer_key
    ON CONFLICT(customer_key) DO UPDATE SET first_biz_date = min(si_customers.first_biz_date, excluded.first_biz_date)`);
  // whole months touched by [from, to] are rebuilt in si_cust_month
  const m0 = from ? from.slice(0, 7) : '0000-00', m1 = to ? to.slice(0, 7) : '9999-12';
  db.prepare('DELETE FROM si_cust_month WHERE month BETWEEN ? AND ?').run(m0, m1);
  db.prepare(`INSERT INTO si_cust_month (month, lw_branch, customer_key, orders)
    SELECT substr(biz_date,1,7), lw_branch, customer_key, count(*) FROM lw_orders
    WHERE status = 'PAID' AND customer_key IS NOT NULL AND biz_date >= ? AND biz_date < ? GROUP BY 1, 2, 3`).run(`${m0}-01`, m1 === '9999-12' ? '9999-12-32' : `${m1}-32`);
}

module.exports = {
  SCHEMA, DEFAULT_RULES, ARCHIVE_APPS_GROUP, ARCHIVE_CUTOFF, DEFAULT_CUTOFF, DUMMY_CUSTOMER_KEYS, N_PER_H,
  ensure, toUnits, toH, toN, toP, fmtH, fmtN, nToH, normPhone, customerKey, secretFromEnv,
  orderTypeClass, loadRules, channelOf, payClass, statusOf, localParts, addDays, bizDate, cutoffs, touchBranch, setCutoff,
  writer, rebuildDaily, refreshCustomers,
};
