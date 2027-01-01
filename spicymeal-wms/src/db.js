'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { hashPassword, hashToken } = require('./crypto');
const seed = require('./seed-data');

const SCHEMA = `
CREATE TABLE IF NOT EXISTS warehouses (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  active INTEGER NOT NULL DEFAULT 1,
  code TEXT
);
CREATE TABLE IF NOT EXISTS drivers (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  phone TEXT,
  active INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS branches (
  id INTEGER PRIMARY KEY,
  branch_code TEXT NOT NULL UNIQUE,
  branch_name TEXT NOT NULL UNIQUE,
  default_driver_id INTEGER REFERENCES drivers(id),
  default_sequence INTEGER,
  active INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('BRANCH','WAREHOUSE_MANAGER','ACCOUNTANT','DRIVER','CFO','MAINT_SUPERVISOR','TECHNICIAN','ADMIN','HR_MANAGER','EMPLOYEE','CASH_COLLECTOR','MARKETING','GR_OFFICER','SCREEN','CALL_CENTER','GENERAL_MANAGER')),
  branch_id INTEGER REFERENCES branches(id),
  active INTEGER NOT NULL DEFAULT 1,
  warehouse_id INTEGER REFERENCES warehouses(id),
  driver_id INTEGER REFERENCES drivers(id),
  must_change_password INTEGER NOT NULL DEFAULT 0,
  CHECK (role <> 'BRANCH' OR branch_id IS NOT NULL),
  CHECK (role <> 'DRIVER' OR driver_id IS NOT NULL)
);
CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id),
  expires_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS items (
  id INTEGER PRIMARY KEY,
  item_code TEXT NOT NULL UNIQUE,
  item_name TEXT NOT NULL,
  item_name_ar TEXT,
  category TEXT NOT NULL,
  unit TEXT NOT NULL DEFAULT 'unit',
  sort_order INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1,
  warehouse_id INTEGER NOT NULL DEFAULT 1 REFERENCES warehouses(id),
  orderable INTEGER NOT NULL DEFAULT 1,
  reorder_level INTEGER CHECK (reorder_level IS NULL OR reorder_level >= 0)
);
CREATE TABLE IF NOT EXISTS suppliers (
  id INTEGER PRIMARY KEY,
  supplier_name TEXT NOT NULL UNIQUE COLLATE NOCASE,
  active INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS orders (
  id INTEGER PRIMARY KEY,
  branch_id INTEGER NOT NULL REFERENCES branches(id),
  warehouse_id INTEGER NOT NULL DEFAULT 1 REFERENCES warehouses(id),
  order_date TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('DRAFT','SUBMITTED','ACCEPTED','ASSIGNED','DISPATCHED','RECEIVED','REJECTED')),
  created_by INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL,
  submitted_at TEXT,
  accepted_by INTEGER REFERENCES users(id),
  accepted_at TEXT,
  dispatched_at TEXT,
  reject_reason TEXT,
  dispatched_by INTEGER REFERENCES users(id),
  delivered_at TEXT,
  delivered_by INTEGER REFERENCES users(id),
  urgent INTEGER NOT NULL DEFAULT 0,          -- a second order of the day, sent with a reason after the normal one (src/orderalerts.js)
  urgent_reason TEXT,
  reminded_at TEXT,                            -- the manager was reminded that this order still waits for a decision
  evening_reminded_at TEXT                     -- the branch was reminded in the evening that this delivery is not confirmed
);
-- one normal order per branch, day and source; urgent orders are outside this rule (one urgent order a day per branch, checked in code)
CREATE UNIQUE INDEX IF NOT EXISTS ux_orders_day ON orders(branch_id, order_date, warehouse_id) WHERE urgent=0;
CREATE INDEX IF NOT EXISTS ix_orders_date ON orders(order_date);
CREATE INDEX IF NOT EXISTS ix_orders_wh ON orders(warehouse_id);
CREATE INDEX IF NOT EXISTS ix_orders_status ON orders(status);
CREATE TABLE IF NOT EXISTS order_items (
  id INTEGER PRIMARY KEY,
  order_id INTEGER NOT NULL REFERENCES orders(id),
  item_id INTEGER NOT NULL REFERENCES items(id),
  requested_quantity INTEGER NOT NULL CHECK (requested_quantity >= 0),
  accepted_quantity INTEGER CHECK (accepted_quantity >= 0),
  UNIQUE (order_id, item_id)
);
CREATE INDEX IF NOT EXISTS ix_order_items_order ON order_items(order_id);
CREATE TABLE IF NOT EXISTS driver_assignments (
  id INTEGER PRIMARY KEY,
  order_id INTEGER NOT NULL UNIQUE REFERENCES orders(id),
  driver_id INTEGER NOT NULL REFERENCES drivers(id),
  sequence INTEGER NOT NULL DEFAULT 1,
  assigned_by INTEGER REFERENCES users(id),
  assigned_at TEXT
);
-- Delivery by section: a branch's order is loaded by section (item category), so frozen and chicken can go in one car
-- and dry goods and drinks in another. One row per order and section, with its car (driver), stop number, and when it
-- was loaded and delivered. The warehouse manager chooses the cars for warehouse and factory orders alike.
-- (driver_assignments, one driver per whole order, is kept only for databases from before sections.)
CREATE TABLE IF NOT EXISTS order_sections (
  id INTEGER PRIMARY KEY,
  order_id INTEGER NOT NULL REFERENCES orders(id),
  section TEXT NOT NULL,
  driver_id INTEGER REFERENCES drivers(id),
  sequence INTEGER NOT NULL DEFAULT 1,
  assigned_by INTEGER REFERENCES users(id),
  assigned_at TEXT,
  loaded_at TEXT,
  loaded_by INTEGER REFERENCES users(id),
  delivered_at TEXT,
  delivered_by INTEGER REFERENCES users(id),
  UNIQUE (order_id, section)
);
CREATE INDEX IF NOT EXISTS ix_order_sections_driver ON order_sections(driver_id);
-- The usual car for a section, applied with "Apply usual cars".
CREATE TABLE IF NOT EXISTS section_drivers (
  section TEXT PRIMARY KEY,
  driver_id INTEGER NOT NULL REFERENCES drivers(id)
);
CREATE TABLE IF NOT EXISTS receivings (
  id INTEGER PRIMARY KEY,
  order_id INTEGER NOT NULL UNIQUE REFERENCES orders(id),
  branch_id INTEGER NOT NULL REFERENCES branches(id),
  received_by INTEGER NOT NULL REFERENCES users(id),
  received_at TEXT NOT NULL,
  notes TEXT
);
CREATE TABLE IF NOT EXISTS receiving_items (
  id INTEGER PRIMARY KEY,
  receiving_id INTEGER NOT NULL REFERENCES receivings(id),
  item_id INTEGER NOT NULL REFERENCES items(id),
  accepted_quantity INTEGER NOT NULL,
  received_quantity INTEGER NOT NULL CHECK (received_quantity >= 0)
);
-- A branch received less than was sent: one row per short item. The warehouse or factory manager chooses the reason
-- (src/shortages.js); empty until then. Deliveries received before this table existed have no rows and are not asked about.
CREATE TABLE IF NOT EXISTS delivery_shortages (
  id INTEGER PRIMARY KEY,
  order_id INTEGER NOT NULL REFERENCES orders(id),
  item_id INTEGER NOT NULL REFERENCES items(id),
  branch_id INTEGER NOT NULL REFERENCES branches(id),
  warehouse_id INTEGER NOT NULL REFERENCES warehouses(id),
  sent INTEGER NOT NULL,
  received INTEGER NOT NULL,
  reported_at TEXT NOT NULL,
  reason TEXT CHECK (reason IS NULL OR reason IN ('LOADING','DRIVER','DAMAGED','COUNTING')),
  note TEXT,
  decided_by INTEGER REFERENCES users(id),
  decided_at TEXT,
  UNIQUE (order_id, item_id)
);
CREATE INDEX IF NOT EXISTS ix_delivery_shortages_wh ON delivery_shortages(warehouse_id, reported_at);
CREATE TABLE IF NOT EXISTS supplier_receipts (
  id INTEGER PRIMARY KEY,
  supplier_id INTEGER NOT NULL REFERENCES suppliers(id),
  received_date TEXT NOT NULL,
  received_by INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL,
  notes TEXT,
  warehouse_id INTEGER NOT NULL DEFAULT 1 REFERENCES warehouses(id)
);
CREATE TABLE IF NOT EXISTS supplier_receipt_items (
  id INTEGER PRIMARY KEY,
  receipt_id INTEGER NOT NULL REFERENCES supplier_receipts(id),
  item_id INTEGER NOT NULL REFERENCES items(id),
  quantity INTEGER NOT NULL CHECK (quantity > 0)
);
CREATE TABLE IF NOT EXISTS stock_counts (
  id INTEGER PRIMARY KEY,
  count_date TEXT NOT NULL,
  item_id INTEGER NOT NULL REFERENCES items(id),
  system_quantity INTEGER NOT NULL,
  physical_quantity INTEGER NOT NULL CHECK (physical_quantity >= 0),
  variance INTEGER NOT NULL,
  reason TEXT NOT NULL,
  created_by INTEGER NOT NULL REFERENCES users(id),
  status TEXT NOT NULL DEFAULT 'CONFIRMED',
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS production_batches (
  id INTEGER PRIMARY KEY,
  warehouse_id INTEGER NOT NULL REFERENCES warehouses(id),
  production_date TEXT NOT NULL,
  notes TEXT,
  created_by INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS production_lines (
  id INTEGER PRIMARY KEY,
  batch_id INTEGER NOT NULL REFERENCES production_batches(id),
  item_id INTEGER NOT NULL REFERENCES items(id),
  direction INTEGER NOT NULL CHECK (direction IN (1,-1)),
  quantity INTEGER NOT NULL CHECK (quantity > 0)
);
CREATE TABLE IF NOT EXISTS driver_tasks (
  id INTEGER PRIMARY KEY,
  driver_id INTEGER NOT NULL REFERENCES drivers(id),
  title TEXT NOT NULL,
  details TEXT,
  due_date TEXT,
  status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN','DONE','CANCELLED')),
  created_by INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL,
  done_at TEXT,
  done_note TEXT,
  cancelled_at TEXT
);
CREATE INDEX IF NOT EXISTS ix_tasks_driver ON driver_tasks(driver_id, status);
-- ───── finance (v4) ─────
CREATE TABLE IF NOT EXISTS app_meta (key TEXT PRIMARY KEY, value TEXT);
CREATE TABLE IF NOT EXISTS item_costs (
  id INTEGER PRIMARY KEY,
  item_id INTEGER NOT NULL REFERENCES items(id),
  unit_cost_h INTEGER NOT NULL CHECK (unit_cost_h >= 0),   -- halalas (1 SAR = 100)
  effective_from TEXT NOT NULL,
  note TEXT,
  created_by INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS ix_costs_item ON item_costs(item_id, effective_from);
CREATE TABLE IF NOT EXISTS periods (
  month TEXT PRIMARY KEY,               -- YYYY-MM
  locked INTEGER NOT NULL DEFAULT 1,
  locked_by INTEGER REFERENCES users(id),
  locked_at TEXT,
  unlocked_by INTEGER REFERENCES users(id),
  unlocked_at TEXT,
  unlock_reason TEXT
);
-- Reopening a closed month: the accountant asks with a reason, the CFO approves (which reopens it) or refuses.
CREATE TABLE IF NOT EXISTS period_reopen_requests (
  id INTEGER PRIMARY KEY,
  month TEXT NOT NULL,                  -- YYYY-MM
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','APPROVED','REFUSED','WITHDRAWN')),
  asked_by INTEGER NOT NULL REFERENCES users(id),
  asked_at TEXT NOT NULL,
  decided_by INTEGER REFERENCES users(id),
  decided_at TEXT,
  decision_note TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS ux_period_reopen ON period_reopen_requests(month) WHERE status='PENDING';
CREATE TABLE IF NOT EXISTS audit_log (
  id INTEGER PRIMARY KEY,
  at TEXT NOT NULL,
  user_id INTEGER REFERENCES users(id),
  action TEXT NOT NULL,
  entity TEXT NOT NULL,
  entity_id INTEGER,
  summary TEXT NOT NULL,
  details TEXT
);
CREATE INDEX IF NOT EXISTS ix_audit_at ON audit_log(at);
CREATE TRIGGER IF NOT EXISTS audit_no_update BEFORE UPDATE ON audit_log BEGIN SELECT RAISE(ABORT, 'audit_log is append-only'); END;
CREATE TRIGGER IF NOT EXISTS audit_no_delete BEFORE DELETE ON audit_log BEGIN SELECT RAISE(ABORT, 'audit_log is append-only'); END;
CREATE TABLE IF NOT EXISTS payment_requests (
  id INTEGER PRIMARY KEY,
  number TEXT NOT NULL UNIQUE,
  supplier_id INTEGER NOT NULL REFERENCES suppliers(id),
  status TEXT NOT NULL CHECK (status IN ('SUBMITTED','APPROVED','PAID','REJECTED','CANCELLED')),
  add_vat INTEGER NOT NULL DEFAULT 1,
  vat_rate_bp INTEGER NOT NULL DEFAULT 0,          -- basis points, 1500 = 15%
  subtotal_h INTEGER NOT NULL,
  vat_h INTEGER NOT NULL,
  total_h INTEGER NOT NULL,
  due_date TEXT,
  notes TEXT,
  created_by INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL,
  approved_by INTEGER REFERENCES users(id),
  approved_at TEXT,
  rejected_by INTEGER REFERENCES users(id),
  rejected_at TEXT,
  reject_reason TEXT,
  paid_by INTEGER REFERENCES users(id),
  paid_at TEXT,
  paid_date TEXT,
  payment_ref TEXT,
  cancelled_at TEXT
);
CREATE TABLE IF NOT EXISTS payment_request_receipts (
  id INTEGER PRIMARY KEY,
  request_id INTEGER NOT NULL REFERENCES payment_requests(id),
  receipt_id INTEGER NOT NULL REFERENCES supplier_receipts(id),
  amount_h INTEGER NOT NULL,
  UNIQUE (request_id, receipt_id)
);

-- Maintenance (v5)
CREATE TABLE IF NOT EXISTS maint_assets (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('VEHICLE','EQUIPMENT')),
  tag TEXT,                                   -- plate number / serial number
  location_type TEXT NOT NULL CHECK (location_type IN ('BRANCH','WAREHOUSE','FACTORY','COMPANY')),
  branch_id INTEGER REFERENCES branches(id),
  driver_id INTEGER REFERENCES drivers(id),
  notes TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  CHECK (location_type <> 'BRANCH' OR branch_id IS NOT NULL)
);
CREATE TABLE IF NOT EXISTS maint_schedules (
  id INTEGER PRIMARY KEY,
  title TEXT NOT NULL,
  category TEXT NOT NULL,
  location_type TEXT NOT NULL CHECK (location_type IN ('BRANCH','WAREHOUSE','FACTORY','COMPANY')),
  branch_id INTEGER REFERENCES branches(id),
  asset_id INTEGER REFERENCES maint_assets(id),
  every_n INTEGER NOT NULL CHECK (every_n > 0),
  every_unit TEXT NOT NULL CHECK (every_unit IN ('DAY','WEEK','MONTH')),
  next_due TEXT NOT NULL,
  lead_days INTEGER NOT NULL DEFAULT 7,
  priority TEXT NOT NULL DEFAULT 'NORMAL',
  tech_id INTEGER REFERENCES users(id),
  contractor_id INTEGER REFERENCES suppliers(id),
  details TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  created_by INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS maint_documents (
  id INTEGER PRIMARY KEY,
  doc_type TEXT NOT NULL,
  title TEXT NOT NULL,
  reference_no TEXT,
  location_type TEXT NOT NULL CHECK (location_type IN ('BRANCH','WAREHOUSE','FACTORY','COMPANY')),
  branch_id INTEGER REFERENCES branches(id),
  asset_id INTEGER REFERENCES maint_assets(id),
  issued_on TEXT,
  expires_on TEXT NOT NULL,
  remind_days INTEGER NOT NULL DEFAULT 30,
  notes TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  updated_by INTEGER REFERENCES users(id),
  updated_at TEXT
);
CREATE TABLE IF NOT EXISTS maint_jobs (
  id INTEGER PRIMARY KEY,
  number TEXT NOT NULL UNIQUE,
  kind TEXT NOT NULL CHECK (kind IN ('REQUEST','MANDATORY')),
  category TEXT NOT NULL,
  priority TEXT NOT NULL CHECK (priority IN ('URGENT','HIGH','NORMAL','LOW')),
  title TEXT NOT NULL,
  description TEXT,
  location_type TEXT NOT NULL CHECK (location_type IN ('BRANCH','WAREHOUSE','FACTORY','COMPANY')),
  branch_id INTEGER REFERENCES branches(id),
  asset_id INTEGER REFERENCES maint_assets(id),
  schedule_id INTEGER REFERENCES maint_schedules(id),
  document_id INTEGER REFERENCES maint_documents(id),
  status TEXT NOT NULL CHECK (status IN ('OPEN','ASSIGNED','IN_PROGRESS','DONE','CLOSED','REJECTED','CANCELLED')),
  requested_by INTEGER NOT NULL REFERENCES users(id),
  requested_at TEXT NOT NULL,
  due_date TEXT,
  tech_id INTEGER REFERENCES users(id),
  contractor_id INTEGER REFERENCES suppliers(id),
  assigned_at TEXT,
  started_at TEXT,
  done_at TEXT,
  done_by INTEGER REFERENCES users(id),
  work_note TEXT,
  closed_at TEXT,
  closed_by INTEGER REFERENCES users(id),
  reject_reason TEXT,
  cost_h INTEGER,                              -- total cost excl. VAT (halalas)
  invoice_no TEXT,                             -- contractor invoice
  matched_at TEXT,
  matched_by INTEGER REFERENCES users(id),
  CHECK (location_type <> 'BRANCH' OR branch_id IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS ix_mj_status ON maint_jobs(status);
CREATE INDEX IF NOT EXISTS ix_mj_branch ON maint_jobs(branch_id);
CREATE TABLE IF NOT EXISTS maint_job_notes (
  id INTEGER PRIMARY KEY,
  job_id INTEGER NOT NULL REFERENCES maint_jobs(id),
  user_id INTEGER REFERENCES users(id),
  at TEXT NOT NULL,
  note TEXT NOT NULL
);
-- Photos and videos of the problem or the repair (src/maintmedia.js), kept in parts of at most 3 MB in the file store.
CREATE TABLE IF NOT EXISTS maint_media (
  id INTEGER PRIMARY KEY,
  job_id INTEGER NOT NULL REFERENCES maint_jobs(id),
  kind TEXT NOT NULL CHECK (kind IN ('IMAGE','VIDEO')),
  mime TEXT NOT NULL,
  size INTEGER NOT NULL CHECK (size > 0),
  parts INTEGER NOT NULL CHECK (parts > 0),
  parts_done INTEGER NOT NULL DEFAULT 0,
  file_key TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'UPLOADING' CHECK (status IN ('UPLOADING','READY','REMOVED')),
  created_by INTEGER REFERENCES users(id),
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS ix_maint_media_job ON maint_media(job_id);
-- Where a vehicle or piece of equipment has been and what state it was in: added, moved, status changed. Never changed or deleted.
CREATE TABLE IF NOT EXISTS maint_asset_log (
  id INTEGER PRIMARY KEY,
  asset_id INTEGER NOT NULL REFERENCES maint_assets(id),
  at TEXT NOT NULL,
  user_id INTEGER REFERENCES users(id),
  kind TEXT NOT NULL CHECK (kind IN ('ADDED','MOVED','STATUS')),
  from_location_type TEXT,
  from_branch_id INTEGER REFERENCES branches(id),
  to_location_type TEXT,
  to_branch_id INTEGER REFERENCES branches(id),
  from_status TEXT,
  to_status TEXT,
  job_id INTEGER REFERENCES maint_jobs(id),          -- the job that changed the status, if any
  note TEXT
);
CREATE INDEX IF NOT EXISTS ix_mal_asset ON maint_asset_log(asset_id);
CREATE TRIGGER IF NOT EXISTS mal_no_update BEFORE UPDATE ON maint_asset_log BEGIN SELECT RAISE(ABORT, 'asset history is never changed'); END;
CREATE TRIGGER IF NOT EXISTS mal_no_delete BEFORE DELETE ON maint_asset_log BEGIN SELECT RAISE(ABORT, 'asset history is never deleted'); END;
CREATE TABLE IF NOT EXISTS payment_request_jobs (
  id INTEGER PRIMARY KEY,
  request_id INTEGER NOT NULL REFERENCES payment_requests(id),
  job_id INTEGER NOT NULL REFERENCES maint_jobs(id),
  amount_h INTEGER NOT NULL,
  UNIQUE (request_id, job_id)
);
-- What was still owed to suppliers on the day the books started, invoice by invoice (amounts with VAT). app_meta 'ap.opening_date' is that day.
CREATE TABLE IF NOT EXISTS supplier_opening_invoices (
  id INTEGER PRIMARY KEY,
  supplier_id INTEGER NOT NULL REFERENCES suppliers(id),
  invoice_no TEXT NOT NULL,
  invoice_date TEXT NOT NULL,
  due_date TEXT,
  amount_h INTEGER NOT NULL CHECK (amount_h > 0),
  created_by INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL,
  updated_by INTEGER REFERENCES users(id),
  updated_at TEXT,
  removed_by INTEGER REFERENCES users(id),
  removed_at TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS ux_soi_invoice ON supplier_opening_invoices(supplier_id, invoice_no) WHERE removed_at IS NULL;
CREATE TABLE IF NOT EXISTS payment_request_opening (
  id INTEGER PRIMARY KEY,
  request_id INTEGER NOT NULL REFERENCES payment_requests(id),
  opening_id INTEGER NOT NULL REFERENCES supplier_opening_invoices(id),
  amount_h INTEGER NOT NULL,
  UNIQUE (request_id, opening_id)
);
CREATE INDEX IF NOT EXISTS ix_pro_opening ON payment_request_opening(opening_id);
-- Purchasing (v7): orders to suppliers, and stock that leaves or returns outside normal orders
CREATE TABLE IF NOT EXISTS purchase_orders (
  id INTEGER PRIMARY KEY,
  number TEXT NOT NULL UNIQUE,                 -- PO-YYYY-NNNN
  supplier_id INTEGER NOT NULL REFERENCES suppliers(id),
  warehouse_id INTEGER NOT NULL REFERENCES warehouses(id),
  status TEXT NOT NULL CHECK (status IN ('DRAFT','PENDING_APPROVAL','APPROVED','PARTIALLY_RECEIVED','RECEIVED','CLOSED','REJECTED','CANCELLED')),
  order_date TEXT NOT NULL,
  expected_date TEXT,
  notes TEXT,
  total_h INTEGER NOT NULL DEFAULT 0,
  created_by INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL,
  placed_at TEXT,
  approved_by INTEGER REFERENCES users(id),
  approved_at TEXT,
  rejected_by INTEGER REFERENCES users(id),
  rejected_at TEXT,
  reject_reason TEXT,
  sent_at TEXT,
  closed_at TEXT,
  closed_by INTEGER REFERENCES users(id),
  close_reason TEXT
);
CREATE INDEX IF NOT EXISTS ix_po_status ON purchase_orders(status);
CREATE TABLE IF NOT EXISTS purchase_order_items (
  id INTEGER PRIMARY KEY,
  po_id INTEGER NOT NULL REFERENCES purchase_orders(id),
  item_id INTEGER NOT NULL REFERENCES items(id),
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  unit_price_h INTEGER NOT NULL CHECK (unit_price_h >= 0),
  UNIQUE (po_id, item_id)
);
-- Which suppliers sell each item (position 0 = the usual one), and the quotation requests sent to them on WhatsApp
CREATE TABLE IF NOT EXISTS item_suppliers (
  item_id INTEGER NOT NULL REFERENCES items(id),
  supplier_id INTEGER NOT NULL REFERENCES suppliers(id),
  position INTEGER NOT NULL DEFAULT 0,
  created_by INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL,
  PRIMARY KEY (item_id, supplier_id)
);
CREATE INDEX IF NOT EXISTS ix_item_suppliers_supplier ON item_suppliers(supplier_id);
CREATE TABLE IF NOT EXISTS quote_requests (
  id INTEGER PRIMARY KEY,
  number TEXT NOT NULL UNIQUE,                 -- RFQ-YYYY-NNNN
  warehouse_id INTEGER NOT NULL REFERENCES warehouses(id),
  supplier_id INTEGER NOT NULL REFERENCES suppliers(id),
  status TEXT NOT NULL CHECK (status IN ('OPEN','QUOTED','ORDERED','CLOSED')),
  note TEXT,
  created_by INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL,
  quoted_at TEXT,
  quoted_by INTEGER REFERENCES users(id),
  lead_days INTEGER,
  valid_until TEXT,
  quote_note TEXT,
  po_id INTEGER REFERENCES purchase_orders(id),
  closed_at TEXT,
  closed_by INTEGER REFERENCES users(id),
  close_reason TEXT
);
CREATE INDEX IF NOT EXISTS ix_quote_requests_supplier ON quote_requests(supplier_id, created_at);
CREATE TABLE IF NOT EXISTS quote_request_items (
  id INTEGER PRIMARY KEY,
  quote_id INTEGER NOT NULL REFERENCES quote_requests(id),
  item_id INTEGER NOT NULL REFERENCES items(id),
  quantity INTEGER,                            -- empty: a price only
  unit_price_h INTEGER,                        -- what the supplier quoted
  UNIQUE (quote_id, item_id)
);
CREATE INDEX IF NOT EXISTS ix_quote_items_item ON quote_request_items(item_id);
-- BY_HAND: waiting for the manager to send it from their own phone (WhatsApp not connected yet)
CREATE TABLE IF NOT EXISTS quote_messages (
  id INTEGER PRIMARY KEY,
  quote_id INTEGER NOT NULL REFERENCES quote_requests(id),
  direction TEXT NOT NULL CHECK (direction IN ('OUT','IN')),
  status TEXT NOT NULL CHECK (status IN ('QUEUED','SENT','FAILED','SKIPPED','BY_HAND','SENT_BY_HAND','RECEIVED')),
  phone TEXT NOT NULL,
  body TEXT NOT NULL,
  params TEXT,                                 -- the slots of the message template; empty for a free answer
  tries INTEGER NOT NULL DEFAULT 0,
  next_try_at TEXT,
  last_error TEXT,
  wamid TEXT,
  delivery TEXT,
  media_id TEXT,                               -- a photo or PDF the supplier sent, until it is copied here
  media_mime TEXT,
  media_name TEXT,
  media_error TEXT,
  file_name TEXT,
  user_id INTEGER REFERENCES users(id),
  created_at TEXT NOT NULL,
  sent_at TEXT
);
CREATE INDEX IF NOT EXISTS ix_quote_messages_quote ON quote_messages(quote_id);
CREATE INDEX IF NOT EXISTS ix_quote_messages_phone ON quote_messages(phone);
CREATE INDEX IF NOT EXISTS ix_quote_messages_wamid ON quote_messages(wamid);
CREATE INDEX IF NOT EXISTS ix_quote_messages_status ON quote_messages(status);
CREATE TABLE IF NOT EXISTS stock_adjustments (
  id INTEGER PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('WRITE_OFF','SUPPLIER_RETURN','BRANCH_RETURN')),
  warehouse_id INTEGER NOT NULL REFERENCES warehouses(id),
  adj_date TEXT NOT NULL,
  item_id INTEGER NOT NULL REFERENCES items(id),
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  reason TEXT NOT NULL,
  note TEXT,
  supplier_id INTEGER REFERENCES suppliers(id),
  branch_id INTEGER REFERENCES branches(id),
  unit_cost_h INTEGER,                         -- cost of the item on that date, kept for the losses report
  created_by INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS ix_adj_date ON stock_adjustments(adj_date);
-- Branch stock, waste, transfers, photos and expiry dates (v8)
CREATE TABLE IF NOT EXISTS branch_counts (
  id INTEGER PRIMARY KEY,
  branch_id INTEGER NOT NULL REFERENCES branches(id),
  count_date TEXT NOT NULL,
  note TEXT,
  created_by INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL,
  UNIQUE (branch_id, count_date)
);
CREATE TABLE IF NOT EXISTS branch_count_items (
  id INTEGER PRIMARY KEY,
  count_id INTEGER NOT NULL REFERENCES branch_counts(id),
  item_id INTEGER NOT NULL REFERENCES items(id),
  quantity INTEGER NOT NULL CHECK (quantity >= 0),
  UNIQUE (count_id, item_id)
);
CREATE TABLE IF NOT EXISTS branch_waste (
  id INTEGER PRIMARY KEY,
  branch_id INTEGER NOT NULL REFERENCES branches(id),
  waste_date TEXT NOT NULL,
  item_id INTEGER NOT NULL REFERENCES items(id),
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  reason TEXT NOT NULL,
  note TEXT,
  unit_cost_h INTEGER,
  created_by INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS ix_bwaste ON branch_waste(branch_id, waste_date);
-- waste entered by mistake: the record is never changed, this takes it out of every report and the books
CREATE TABLE IF NOT EXISTS branch_waste_cancelled (
  waste_id INTEGER PRIMARY KEY REFERENCES branch_waste(id),
  reason TEXT NOT NULL,
  cancelled_by INTEGER NOT NULL REFERENCES users(id),
  cancelled_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS branch_transfers (
  id INTEGER PRIMARY KEY,
  from_branch_id INTEGER NOT NULL REFERENCES branches(id),
  to_branch_id INTEGER NOT NULL REFERENCES branches(id),
  status TEXT NOT NULL CHECK (status IN ('SENT','RECEIVED','REJECTED','CANCELLED')),
  note TEXT,
  created_by INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL,
  decided_by INTEGER REFERENCES users(id),
  decided_at TEXT,
  decide_note TEXT,
  CHECK (from_branch_id <> to_branch_id)
);
CREATE TABLE IF NOT EXISTS branch_transfer_items (
  id INTEGER PRIMARY KEY,
  transfer_id INTEGER NOT NULL REFERENCES branch_transfers(id),
  item_id INTEGER NOT NULL REFERENCES items(id),
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  UNIQUE (transfer_id, item_id)
);
-- Goods a branch sends back to the warehouse or factory (src/branchreturns.js). The branch starts it with the reason and
-- photos (attachments, kind RETURN); the manager confirms what arrived, which puts it back into stock (stock_adjustments BRANCH_RETURN).
CREATE TABLE IF NOT EXISTS branch_returns (
  id INTEGER PRIMARY KEY,
  branch_id INTEGER NOT NULL REFERENCES branches(id),
  warehouse_id INTEGER NOT NULL REFERENCES warehouses(id),
  status TEXT NOT NULL CHECK (status IN ('SENT','RECEIVED','REFUSED','CANCELLED')),
  reason TEXT NOT NULL,
  note TEXT,
  created_by INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL,
  decided_by INTEGER REFERENCES users(id),
  decided_at TEXT,
  decide_note TEXT
);
CREATE INDEX IF NOT EXISTS ix_branch_returns ON branch_returns(warehouse_id, status);
CREATE TABLE IF NOT EXISTS branch_return_items (
  id INTEGER PRIMARY KEY,
  return_id INTEGER NOT NULL REFERENCES branch_returns(id),
  item_id INTEGER NOT NULL REFERENCES items(id),
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  received_quantity INTEGER CHECK (received_quantity IS NULL OR received_quantity >= 0),
  UNIQUE (return_id, item_id)
);
-- what comes before a transfer: a branch asks to send stock, or asks for stock without saying from where. The administrator
-- or the CFO approves it (and chooses the sending branch); the sending branch then sends it, which makes the transfer
CREATE TABLE IF NOT EXISTS stock_requests (
  id INTEGER PRIMARY KEY,
  asked_by_branch INTEGER NOT NULL REFERENCES branches(id),
  from_branch_id INTEGER REFERENCES branches(id),       -- empty until one is chosen
  to_branch_id INTEGER NOT NULL REFERENCES branches(id),
  status TEXT NOT NULL CHECK (status IN ('WAITING','APPROVED','SENT','REFUSED','CANCELLED')),
  note TEXT,
  created_by INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL,
  decided_by INTEGER REFERENCES users(id),
  decided_at TEXT,
  decide_note TEXT,
  transfer_id INTEGER REFERENCES branch_transfers(id),
  reminded_on TEXT, told_on TEXT,                       -- the day of the last reminder, and the day management was told
  CHECK (from_branch_id IS NULL OR from_branch_id <> to_branch_id)
);
CREATE INDEX IF NOT EXISTS ix_stock_requests ON stock_requests(status);
CREATE TABLE IF NOT EXISTS stock_request_items (
  id INTEGER PRIMARY KEY,
  request_id INTEGER NOT NULL REFERENCES stock_requests(id),
  item_id INTEGER NOT NULL REFERENCES items(id),
  quantity INTEGER NOT NULL CHECK (quantity > 0),       -- asked for
  approved_quantity INTEGER CHECK (approved_quantity >= 0),
  UNIQUE (request_id, item_id)
);
CREATE TABLE IF NOT EXISTS attachments (
  id INTEGER PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('RECEIVING','WASTE','RETURN')),
  ref_id INTEGER NOT NULL,                     -- order id (RECEIVING), branch_waste id (WASTE) or branch_returns id (RETURN)
  file_name TEXT NOT NULL,                     -- inside the uploads folder next to the database
  mime TEXT NOT NULL,
  size INTEGER NOT NULL,
  created_by INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS ix_att_ref ON attachments(kind, ref_id);
CREATE TABLE IF NOT EXISTS stock_lots (
  id INTEGER PRIMARY KEY,
  item_id INTEGER NOT NULL REFERENCES items(id),
  warehouse_id INTEGER NOT NULL REFERENCES warehouses(id),
  source_type TEXT NOT NULL CHECK (source_type IN ('SUPPLIER_RECEIPT','PRODUCTION')),
  source_id INTEGER NOT NULL,
  lot_date TEXT NOT NULL,
  expiry_date TEXT NOT NULL,
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS ix_lots_item ON stock_lots(item_id, expiry_date);
-- Factory recipes (v9): how much of each input one unit of a product should take
CREATE TABLE IF NOT EXISTS budgets (
  id INTEGER PRIMARY KEY,
  month TEXT NOT NULL,                          -- YYYY-MM; a month without its own row uses the latest earlier one
  area TEXT NOT NULL CHECK (area IN ('WAREHOUSE','FACTORY','MAINTENANCE')),
  amount_h INTEGER NOT NULL CHECK (amount_h >= 0),
  set_by INTEGER NOT NULL REFERENCES users(id),
  set_at TEXT NOT NULL,
  UNIQUE (month, area)
);
-- Recurring payments (v12): cost centers come only from an imported file; a recurring payment is the
-- definition, each due period is its own row, and every payment made against a period is kept.
CREATE TABLE IF NOT EXISTS expense_categories (
  id INTEGER PRIMARY KEY,
  parent_id INTEGER REFERENCES expense_categories(id),
  name_en TEXT NOT NULL COLLATE NOCASE,
  name_ar TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1
);
CREATE UNIQUE INDEX IF NOT EXISTS ux_expcat ON expense_categories(COALESCE(parent_id, 0), name_en);
CREATE TABLE IF NOT EXISTS cost_center_imports (
  id INTEGER PRIMARY KEY,
  file_name TEXT NOT NULL,
  sheet_name TEXT,
  total_rows INTEGER NOT NULL,
  created_count INTEGER NOT NULL,
  updated_count INTEGER NOT NULL,
  unchanged_count INTEGER NOT NULL,
  skipped_count INTEGER NOT NULL,
  rejected_count INTEGER NOT NULL,
  imported_by INTEGER NOT NULL REFERENCES users(id),
  imported_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS cost_centers (
  id INTEGER PRIMARY KEY,
  code TEXT NOT NULL UNIQUE COLLATE NOCASE CHECK (length(code) BETWEEN 1 AND 50),   -- exactly as in the file, leading zeros kept
  name TEXT NOT NULL,
  department TEXT,
  branch TEXT,
  description TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  created_import_id INTEGER REFERENCES cost_center_imports(id),
  updated_import_id INTEGER REFERENCES cost_center_imports(id),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS cost_center_import_rows (
  id INTEGER PRIMARY KEY,
  import_id INTEGER NOT NULL REFERENCES cost_center_imports(id),
  row_number INTEGER NOT NULL,
  code TEXT,
  name TEXT,
  outcome TEXT NOT NULL CHECK (outcome IN ('CREATED','UPDATED','UNCHANGED','SKIPPED','REJECTED')),
  message TEXT,
  cost_center_id INTEGER REFERENCES cost_centers(id)
);
CREATE INDEX IF NOT EXISTS ix_ccrows ON cost_center_import_rows(import_id);
CREATE TABLE IF NOT EXISTS recurring_payments (
  id INTEGER PRIMARY KEY,
  code TEXT UNIQUE,
  name TEXT NOT NULL,
  category_id INTEGER NOT NULL REFERENCES expense_categories(id),
  subcategory_id INTEGER REFERENCES expense_categories(id),
  supplier_id INTEGER REFERENCES suppliers(id),
  beneficiary TEXT,                                -- who is paid, when it is not a supplier on file
  supplier_reference TEXT,                         -- account / contract / subscriber number
  description TEXT,
  payment_type TEXT NOT NULL CHECK (payment_type IN ('FIXED','VARIABLE')),
  frequency TEXT NOT NULL CHECK (frequency IN ('WEEKLY','BIWEEKLY','MONTHLY','QUARTERLY','SEMIANNUAL','ANNUAL','CUSTOM')),
  interval_count INTEGER CHECK (interval_count IS NULL OR interval_count BETWEEN 1 AND 3650),
  interval_unit TEXT CHECK (interval_unit IS NULL OR interval_unit IN ('day','week','month')),
  expected_amount_h INTEGER NOT NULL CHECK (expected_amount_h >= 0),
  start_date TEXT NOT NULL,
  end_date TEXT,
  generate_from TEXT NOT NULL,
  cost_center_id INTEGER REFERENCES cost_centers(id),
  payment_method TEXT NOT NULL CHECK (payment_method IN ('BANK_TRANSFER','SADAD','DIRECT_DEBIT','CHEQUE','CARD','CASH','OTHER')),
  notes TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  deactivated_at TEXT,
  deactivated_by INTEGER REFERENCES users(id),
  deactivate_reason TEXT,
  created_by INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CHECK (supplier_id IS NOT NULL OR beneficiary IS NOT NULL),
  CHECK (end_date IS NULL OR end_date >= start_date)
);
CREATE TABLE IF NOT EXISTS payment_occurrences (
  id INTEGER PRIMARY KEY,
  code TEXT UNIQUE,
  recurring_payment_id INTEGER NOT NULL REFERENCES recurring_payments(id),
  origin TEXT NOT NULL CHECK (origin IN ('SCHEDULE','MANUAL')),
  scheduled_date TEXT NOT NULL,
  period_key TEXT NOT NULL,
  due_date TEXT NOT NULL,
  expected_amount_h INTEGER NOT NULL CHECK (expected_amount_h >= 0),
  actual_amount_h INTEGER CHECK (actual_amount_h IS NULL OR actual_amount_h >= 0),   -- this period's real bill, once known
  notes TEXT,
  cancelled INTEGER NOT NULL DEFAULT 0,
  cancel_reason TEXT,
  cancelled_by INTEGER REFERENCES users(id),
  cancelled_at TEXT,
  user_modified INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  UNIQUE (recurring_payment_id, scheduled_date)
);
CREATE INDEX IF NOT EXISTS ix_occ_due ON payment_occurrences(due_date);
CREATE TABLE IF NOT EXISTS occurrence_payments (
  id INTEGER PRIMARY KEY,
  occurrence_id INTEGER NOT NULL REFERENCES payment_occurrences(id),
  paid_date TEXT NOT NULL,
  amount_h INTEGER NOT NULL CHECK (amount_h > 0),
  method TEXT NOT NULL,
  reference TEXT,
  note TEXT,
  recorded_by INTEGER NOT NULL REFERENCES users(id),
  recorded_at TEXT NOT NULL,
  reversed_at TEXT,
  reversed_by INTEGER REFERENCES users(id),
  reverse_reason TEXT
);
CREATE INDEX IF NOT EXISTS ix_occpay ON occurrence_payments(occurrence_id);
-- A payment is never deleted: a mistake is reversed, with the reason kept.
CREATE TRIGGER IF NOT EXISTS occpay_no_delete BEFORE DELETE ON occurrence_payments
BEGIN SELECT RAISE(ABORT, 'payments are never deleted'); END;
-- Recurring payments, stage 2: approved changes to what is payable, requests waiting for the CFO, and documents.
CREATE TABLE IF NOT EXISTS occurrence_adjustments (
  id INTEGER PRIMARY KEY,
  occurrence_id INTEGER NOT NULL REFERENCES payment_occurrences(id),
  amount_h INTEGER NOT NULL CHECK (amount_h <> 0),          -- minus = credit note / discount, plus = penalty / extra charge
  reason TEXT NOT NULL,
  requested_by INTEGER NOT NULL REFERENCES users(id),
  approved_by INTEGER NOT NULL REFERENCES users(id),
  approved_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS ix_occadj ON occurrence_adjustments(occurrence_id);
CREATE TRIGGER IF NOT EXISTS occadj_no_delete BEFORE DELETE ON occurrence_adjustments
BEGIN SELECT RAISE(ABORT, 'adjustments are never deleted'); END;
-- Accounts ask, the CFO decides: a change to one due period (adjust, reverse a payment, cancel), or to a whole
-- recurring payment (its details, switching it off or on, its cost-center split — the new values are kept in details).
CREATE TABLE IF NOT EXISTS change_requests (
  id INTEGER PRIMARY KEY,
  type TEXT NOT NULL CHECK (type IN ('ADJUSTMENT','PAYMENT_REVERSAL','CANCEL','RECURRING_EDIT','RECURRING_OFF','RECURRING_ON','RECURRING_SPLIT','RECURRING_NEW')),
  occurrence_id INTEGER REFERENCES payment_occurrences(id),
  payment_id INTEGER REFERENCES occurrence_payments(id),
  amount_h INTEGER,
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','APPROVED','REJECTED','WITHDRAWN')),
  requested_by INTEGER NOT NULL REFERENCES users(id),
  requested_at TEXT NOT NULL,
  decided_by INTEGER REFERENCES users(id),
  decided_at TEXT,
  decision_note TEXT,
  recurring_payment_id INTEGER REFERENCES recurring_payments(id),
  details TEXT,
  CHECK (type LIKE 'RECURRING_%' OR occurrence_id IS NOT NULL),
  CHECK (type NOT LIKE 'RECURRING_%' OR (recurring_payment_id IS NOT NULL AND occurrence_id IS NULL))
);
CREATE INDEX IF NOT EXISTS ix_chreq ON change_requests(status);
CREATE TABLE IF NOT EXISTS finance_files (
  id INTEGER PRIMARY KEY,
  recurring_payment_id INTEGER REFERENCES recurring_payments(id),
  occurrence_id INTEGER REFERENCES payment_occurrences(id),
  kind TEXT NOT NULL CHECK (kind IN ('CONTRACT','INVOICE','PAYMENT_PROOF','OTHER')),
  original_name TEXT NOT NULL,
  stored_name TEXT NOT NULL UNIQUE,
  mime TEXT NOT NULL,
  size INTEGER NOT NULL,
  sha256 TEXT NOT NULL,
  removed INTEGER NOT NULL DEFAULT 0,
  removed_by INTEGER REFERENCES users(id),
  removed_at TEXT,
  remove_reason TEXT,
  uploaded_by INTEGER NOT NULL REFERENCES users(id),
  uploaded_at TEXT NOT NULL,
  CHECK ((recurring_payment_id IS NOT NULL) + (occurrence_id IS NOT NULL) = 1)
);
CREATE INDEX IF NOT EXISTS ix_ffile_occ ON finance_files(occurrence_id);
CREATE TABLE IF NOT EXISTS recipes (
  id INTEGER PRIMARY KEY,
  output_item_id INTEGER NOT NULL REFERENCES items(id),
  input_item_id INTEGER NOT NULL REFERENCES items(id),
  quantity REAL NOT NULL CHECK (quantity > 0),
  updated_by INTEGER NOT NULL REFERENCES users(id),
  updated_at TEXT NOT NULL,
  UNIQUE (output_item_id, input_item_id),
  CHECK (output_item_id <> input_item_id)
);
CREATE TABLE IF NOT EXISTS inventory_transactions (
  id INTEGER PRIMARY KEY,
  item_id INTEGER NOT NULL REFERENCES items(id),
  transaction_type TEXT NOT NULL CHECK (transaction_type IN
    ('SUPPLIER_RECEIPT','BRANCH_ORDER_ACCEPTED','BRANCH_ORDER_REVISION','STOCK_ADJUSTMENT','PRODUCTION_INPUT','PRODUCTION_OUTPUT')),
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  direction INTEGER NOT NULL CHECK (direction IN (1,-1)),
  reference_type TEXT NOT NULL,
  reference_id INTEGER NOT NULL,
  warehouse_id INTEGER NOT NULL REFERENCES warehouses(id),
  branch_id INTEGER REFERENCES branches(id),
  note TEXT,
  created_by INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS ix_tx_item ON inventory_transactions(item_id);
CREATE INDEX IF NOT EXISTS ix_tx_ref ON inventory_transactions(reference_type, reference_id);

-- The ledger is append-only.
CREATE TRIGGER IF NOT EXISTS tx_no_update BEFORE UPDATE ON inventory_transactions
BEGIN SELECT RAISE(ABORT, 'inventory_transactions is append-only'); END;
-- Recurring payments, stage 4: which cost centers bear an expense, and reminders a user has already seen.
CREATE TABLE IF NOT EXISTS recurring_allocations (
  id INTEGER PRIMARY KEY,
  recurring_payment_id INTEGER NOT NULL REFERENCES recurring_payments(id),
  cost_center_id INTEGER NOT NULL REFERENCES cost_centers(id),
  percent_bp INTEGER NOT NULL CHECK (percent_bp BETWEEN 1 AND 10000),
  UNIQUE (recurring_payment_id, cost_center_id)
);
CREATE TABLE IF NOT EXISTS occurrence_allocations (
  id INTEGER PRIMARY KEY,
  occurrence_id INTEGER NOT NULL REFERENCES payment_occurrences(id),
  cost_center_id INTEGER NOT NULL REFERENCES cost_centers(id),
  percent_bp INTEGER CHECK (percent_bp IS NULL OR percent_bp BETWEEN 1 AND 10000),
  amount_h INTEGER CHECK (amount_h IS NULL OR amount_h > 0),
  UNIQUE (occurrence_id, cost_center_id)
);
CREATE TABLE IF NOT EXISTS reminder_reads (
  user_id INTEGER NOT NULL REFERENCES users(id),
  occurrence_id INTEGER NOT NULL REFERENCES payment_occurrences(id),
  stage TEXT NOT NULL,
  seen_at TEXT NOT NULL,
  PRIMARY KEY (user_id, occurrence_id, stage)
);
-- Recurring payments, stage 3: the bank statement. Nothing here talks to a bank: a statement only records what the bank already did.
CREATE TABLE IF NOT EXISTS bank_accounts (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  bank_name TEXT,
  last4 TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  created_by INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS ux_bankacc_name ON bank_accounts(lower(name));
CREATE TABLE IF NOT EXISTS bank_imports (
  id INTEGER PRIMARY KEY,
  account_id INTEGER NOT NULL REFERENCES bank_accounts(id),
  file_name TEXT NOT NULL,
  sheet_name TEXT,
  total_rows INTEGER NOT NULL,
  imported_count INTEGER NOT NULL,
  duplicate_count INTEGER NOT NULL,
  rejected_count INTEGER NOT NULL,
  skipped_count INTEGER NOT NULL,
  date_from TEXT,
  date_to TEXT,
  debit_h INTEGER NOT NULL DEFAULT 0,
  credit_h INTEGER NOT NULL DEFAULT 0,
  imported_by INTEGER NOT NULL REFERENCES users(id),
  imported_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS bank_lines (
  id INTEGER PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  account_id INTEGER NOT NULL REFERENCES bank_accounts(id),
  txn_date TEXT NOT NULL,
  description TEXT NOT NULL,
  amount_h INTEGER NOT NULL CHECK (amount_h > 0),
  direction TEXT NOT NULL CHECK (direction IN ('DEBIT','CREDIT')),
  reference TEXT,
  reference_norm TEXT,
  beneficiary TEXT,
  balance_h INTEGER,
  source TEXT NOT NULL CHECK (source IN ('IMPORT','MANUAL')),
  import_id INTEGER REFERENCES bank_imports(id),
  import_row INTEGER,
  fingerprint TEXT NOT NULL,
  kept_duplicate INTEGER NOT NULL DEFAULT 0,
  dup_reason TEXT,
  aside_reason TEXT,
  aside_by INTEGER REFERENCES users(id),
  aside_at TEXT,
  void_reason TEXT,
  void_by INTEGER REFERENCES users(id),
  void_at TEXT,
  created_by INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS ix_bankline_date ON bank_lines(account_id, txn_date);
CREATE INDEX IF NOT EXISTS ix_bankline_fp ON bank_lines(fingerprint);
CREATE TRIGGER IF NOT EXISTS bankline_no_delete BEFORE DELETE ON bank_lines
BEGIN SELECT RAISE(ABORT, 'bank lines are never deleted'); END;
CREATE TABLE IF NOT EXISTS bank_import_rows (
  id INTEGER PRIMARY KEY,
  import_id INTEGER NOT NULL REFERENCES bank_imports(id),
  row_number INTEGER NOT NULL,
  outcome TEXT NOT NULL,
  txn_date TEXT,
  description TEXT,
  amount_h INTEGER,
  direction TEXT,
  message TEXT,
  line_id INTEGER REFERENCES bank_lines(id)
);
CREATE INDEX IF NOT EXISTS ix_bankimprow ON bank_import_rows(import_id);
-- A match says "this bank line is this recorded payment". Undone, never deleted.
CREATE TABLE IF NOT EXISTS bank_matches (
  id INTEGER PRIMARY KEY,
  line_id INTEGER NOT NULL REFERENCES bank_lines(id),
  payment_id INTEGER NOT NULL REFERENCES occurrence_payments(id),
  amount_h INTEGER NOT NULL CHECK (amount_h > 0),
  created_payment INTEGER NOT NULL DEFAULT 0,
  matched_by INTEGER NOT NULL REFERENCES users(id),
  matched_at TEXT NOT NULL,
  undone_at TEXT,
  undone_by INTEGER REFERENCES users(id),
  undo_reason TEXT
);
CREATE INDEX IF NOT EXISTS ix_bankmatch_line ON bank_matches(line_id);
CREATE UNIQUE INDEX IF NOT EXISTS ux_bankmatch_pay ON bank_matches(payment_id) WHERE undone_at IS NULL;
CREATE TRIGGER IF NOT EXISTS bankmatch_no_delete BEFORE DELETE ON bank_matches
BEGIN SELECT RAISE(ABORT, 'bank matches are never deleted'); END;
-- A transfer between two of our own bank accounts: the money out on one statement is the money in on another (banklinks.js).
-- Paired by the bank's reference or by amount and day, or by hand; one entry in the books. Undone, never deleted.
CREATE TABLE IF NOT EXISTS bank_transfers (
  id INTEGER PRIMARY KEY,
  out_line_id INTEGER NOT NULL REFERENCES bank_lines(id),
  in_line_id INTEGER NOT NULL REFERENCES bank_lines(id),
  amount_h INTEGER NOT NULL CHECK (amount_h > 0),
  how TEXT NOT NULL CHECK (how IN ('REFERENCE','AMOUNT','HAND')),
  made_by INTEGER REFERENCES users(id),
  made_at TEXT NOT NULL,
  undone_by INTEGER REFERENCES users(id),
  undone_at TEXT,
  undo_reason TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS ux_banktr_out ON bank_transfers(out_line_id) WHERE undone_at IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS ux_banktr_in ON bank_transfers(in_line_id) WHERE undone_at IS NULL;
CREATE TRIGGER IF NOT EXISTS banktr_no_delete BEFORE DELETE ON bank_transfers
BEGIN SELECT RAISE(ABORT, 'bank transfers are never deleted'); END;
-- A month the CFO has signed off as reconciled. Its lines are locked until it is reopened.
CREATE TABLE IF NOT EXISTS bank_closings (
  id INTEGER PRIMARY KEY,
  account_id INTEGER NOT NULL REFERENCES bank_accounts(id),
  month TEXT NOT NULL,
  debit_h INTEGER NOT NULL,
  matched_h INTEGER NOT NULL,
  aside_h INTEGER NOT NULL,
  line_count INTEGER NOT NULL,
  note TEXT,
  closed_by INTEGER NOT NULL REFERENCES users(id),
  closed_at TEXT NOT NULL,
  reopened_at TEXT,
  reopened_by INTEGER REFERENCES users(id),
  reopen_reason TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS ux_bankclose ON bank_closings(account_id, month) WHERE reopened_at IS NULL;
CREATE TRIGGER IF NOT EXISTS tx_no_delete BEFORE DELETE ON inventory_transactions
BEGIN SELECT RAISE(ABORT, 'inventory_transactions is append-only'); END;
-- Staff (administrator only). People are never deleted; a leaver keeps the record with status LEFT.
CREATE TABLE IF NOT EXISTS staff_imports (
  id INTEGER PRIMARY KEY,
  file_name TEXT NOT NULL,
  total_rows INTEGER NOT NULL,
  created_count INTEGER NOT NULL,
  updated_count INTEGER NOT NULL,
  unchanged_count INTEGER NOT NULL,
  rejected_count INTEGER NOT NULL,
  imported_by INTEGER NOT NULL REFERENCES users(id),
  imported_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS staff (
  id INTEGER PRIMARY KEY,
  staff_no TEXT NOT NULL UNIQUE COLLATE NOCASE,
  name TEXT NOT NULL,
  name_en TEXT,
  job_title TEXT,
  department TEXT,
  branch_id INTEGER REFERENCES branches(id),
  workplace TEXT,
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','LEFT')),
  left_on TEXT,
  left_reason TEXT,
  note TEXT,
  created_by INTEGER REFERENCES users(id),
  created_import_id INTEGER REFERENCES staff_imports(id),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CHECK (branch_id IS NULL OR workplace IS NULL)
);
CREATE INDEX IF NOT EXISTS staff_status ON staff(status);
-- Staffing facts (stage 2): what the schedule needs to know about each person and each workplace.
CREATE TABLE IF NOT EXISTS staff_facts (
  staff_id INTEGER PRIMARY KEY REFERENCES staff(id),
  scheduling TEXT CHECK (scheduling IN ('SCHEDULED','OFFICE','LEAVE')),
  status_note TEXT,
  roles TEXT NOT NULL DEFAULT '[]',
  shifts TEXT NOT NULL DEFAULT '[]',
  daily_hours REAL,
  day_off TEXT,
  cannot_days TEXT NOT NULL DEFAULT '[]',
  relief TEXT CHECK (relief IN ('NO','YES','ONLY')),
  cover_rank INTEGER,
  never_shifts TEXT NOT NULL DEFAULT '[]',
  note TEXT,
  checked INTEGER NOT NULL DEFAULT 0,
  checked_at TEXT,
  checked_by INTEGER REFERENCES users(id),
  updated_at TEXT NOT NULL,
  updated_by INTEGER REFERENCES users(id)
);
CREATE TABLE IF NOT EXISTS staff_places (
  staff_id INTEGER NOT NULL REFERENCES staff(id),
  kind TEXT NOT NULL CHECK (kind IN ('PREF','COVER')),
  position INTEGER NOT NULL,
  branch_id INTEGER REFERENCES branches(id),
  workplace TEXT,
  PRIMARY KEY (staff_id, kind, position),
  CHECK ((branch_id IS NULL) <> (workplace IS NULL))
);
CREATE TABLE IF NOT EXISTS place_facts (
  id INTEGER PRIMARY KEY,
  branch_id INTEGER UNIQUE REFERENCES branches(id),
  workplace TEXT UNIQUE COLLATE NOCASE,
  shift_pattern TEXT CHECK (shift_pattern IN ('TWO','EVENING')),
  day_start TEXT, day_end TEXT, eve_start TEXT, eve_end TEXT,
  hours TEXT NOT NULL DEFAULT '{}',
  needs TEXT NOT NULL DEFAULT '{}',
  busy TEXT NOT NULL DEFAULT '{}',
  ss_rank INTEGER,
  note TEXT,
  updated_at TEXT NOT NULL,
  updated_by INTEGER REFERENCES users(id),
  CHECK ((branch_id IS NULL) <> (workplace IS NULL))
);
CREATE TABLE IF NOT EXISTS staff_open_items (
  id INTEGER PRIMARY KEY,
  text TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN','DONE')),
  answer TEXT,
  created_by INTEGER REFERENCES users(id),
  created_at TEXT NOT NULL,
  closed_by INTEGER REFERENCES users(id),
  closed_at TEXT
);
-- Schedules (stage 3 of the staff module, administrator only). A schedule is never deleted: it can only be
-- put away (ARCHIVED). Every change raises the version and is written to schedule_changes.
CREATE TABLE IF NOT EXISTS schedules (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('BRANCH','CALLCENTER')),
  start_date TEXT NOT NULL,
  end_date TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','ARCHIVED')),
  draft INTEGER NOT NULL DEFAULT 0,
  source_file TEXT,
  source_updated TEXT,
  extra TEXT,
  created_by INTEGER REFERENCES users(id),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CHECK (start_date <= end_date)
);
CREATE TABLE IF NOT EXISTS schedule_places (
  schedule_id INTEGER NOT NULL REFERENCES schedules(id),
  position INTEGER NOT NULL,
  branch_id INTEGER REFERENCES branches(id),
  workplace TEXT,
  two_shifts INTEGER,
  support_rank INTEGER,
  PRIMARY KEY (schedule_id, position),
  CHECK ((branch_id IS NULL) <> (workplace IS NULL))
);
CREATE TABLE IF NOT EXISTS schedule_people (
  schedule_id INTEGER NOT NULL REFERENCES schedules(id),
  job TEXT NOT NULL CHECK (job IN ('CASHIER','SUPPORT','AGENT')),
  staff_id INTEGER NOT NULL REFERENCES staff(id),
  position INTEGER NOT NULL,
  hours REAL,
  label TEXT,
  hide_off INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (schedule_id, job, staff_id)
);
CREATE TABLE IF NOT EXISTS schedule_shifts (
  id INTEGER PRIMARY KEY,
  schedule_id INTEGER NOT NULL REFERENCES schedules(id),
  job TEXT NOT NULL,
  staff_id INTEGER NOT NULL REFERENCES staff(id),
  day TEXT NOT NULL,
  seq INTEGER NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('D','N','DN','SB','SP')),
  branch_id INTEGER REFERENCES branches(id),
  workplace TEXT,
  time_from TEXT,
  time_to TEXT,
  note TEXT,
  UNIQUE (schedule_id, job, staff_id, day, seq)
);
CREATE INDEX IF NOT EXISTS schedule_shifts_staff ON schedule_shifts(staff_id, day);
CREATE TABLE IF NOT EXISTS schedule_changes (
  id INTEGER PRIMARY KEY,
  schedule_id INTEGER NOT NULL REFERENCES schedules(id),
  version INTEGER NOT NULL,
  changed_at TEXT,
  changed_by INTEGER REFERENCES users(id),
  from_file INTEGER NOT NULL DEFAULT 0,
  when_text TEXT,
  text TEXT NOT NULL,
  cells INTEGER,
  details TEXT
);
CREATE INDEX IF NOT EXISTS schedule_changes_s ON schedule_changes(schedule_id, version);
-- Shift swaps: one person asks another of the same schedule and job to exchange what they have on a day (and, if they
-- like, on a second day in return). The other person says yes or no; then a manager approves, and only then the
-- schedule changes. "snapshot" keeps what each had when it was asked, so a swap is refused if the schedule moved since.
CREATE TABLE IF NOT EXISTS shift_swaps (
  id INTEGER PRIMARY KEY,
  schedule_id INTEGER NOT NULL REFERENCES schedules(id),
  job TEXT NOT NULL,
  staff_id INTEGER NOT NULL REFERENCES staff(id),
  with_staff_id INTEGER NOT NULL REFERENCES staff(id),
  day TEXT NOT NULL,
  day2 TEXT,
  snapshot TEXT NOT NULL,
  reason TEXT,
  status TEXT NOT NULL DEFAULT 'ASKED' CHECK (status IN ('ASKED','ACCEPTED','APPROVED','REFUSED','REJECTED','CANCELLED')),
  answer_note TEXT,
  answered_at TEXT,
  decided_by INTEGER REFERENCES users(id),
  decided_at TEXT,
  decide_note TEXT,
  created_by INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CHECK (staff_id <> with_staff_id)
);
CREATE INDEX IF NOT EXISTS ix_shift_swaps_staff ON shift_swaps(staff_id, status);
CREATE INDEX IF NOT EXISTS ix_shift_swaps_with ON shift_swaps(with_staff_id, status);
-- The staff handbook: a page keeps its topic, its words are in versions. At most one version is published and at most
-- one is being written (DRAFT, WAITING for the administrator, or RETURNED to the writer). n is given when published.
CREATE TABLE IF NOT EXISTS handbook_pages (
  id INTEGER PRIMARY KEY,
  topic TEXT NOT NULL,
  archived INTEGER NOT NULL DEFAULT 0 CHECK (archived IN (0,1)),
  archived_by INTEGER REFERENCES users(id),
  archived_at TEXT,
  created_by INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS handbook_versions (
  id INTEGER PRIMARY KEY,
  page_id INTEGER NOT NULL REFERENCES handbook_pages(id),
  n INTEGER,
  topic TEXT NOT NULL,
  title_en TEXT NOT NULL DEFAULT '',
  title_ar TEXT NOT NULL DEFAULT '',
  body_en TEXT NOT NULL DEFAULT '',
  body_ar TEXT NOT NULL DEFAULT '',
  note TEXT,
  status TEXT NOT NULL CHECK (status IN ('DRAFT','WAITING','RETURNED','PUBLISHED','REPLACED')),
  stamp INTEGER NOT NULL DEFAULT 1,
  return_reason TEXT,
  written_by INTEGER NOT NULL REFERENCES users(id),
  decided_by INTEGER REFERENCES users(id),
  decided_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS ux_handbook_live ON handbook_versions(page_id) WHERE status = 'PUBLISHED';
CREATE UNIQUE INDEX IF NOT EXISTS ux_handbook_working ON handbook_versions(page_id) WHERE status IN ('DRAFT','WAITING','RETURNED');
-- Messages and requests between people. Only the members of a conversation can read it.
CREATE TABLE IF NOT EXISTS teams (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL UNIQUE COLLATE NOCASE,
  note TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  created_by INTEGER REFERENCES users(id),
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS team_members (
  team_id INTEGER NOT NULL REFERENCES teams(id),
  user_id INTEGER NOT NULL REFERENCES users(id),
  PRIMARY KEY (team_id, user_id)
);
CREATE TABLE IF NOT EXISTS msg_threads (
  id INTEGER PRIMARY KEY,
  subject TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('MESSAGE','REQUEST')),
  status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN','DONE','CANCELLED')),
  priority TEXT NOT NULL DEFAULT 'NORMAL' CHECK (priority IN ('NORMAL','URGENT')),
  due_date TEXT,
  assignee_id INTEGER REFERENCES users(id),
  link TEXT,
  to_label TEXT,
  created_by INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  closed_by INTEGER REFERENCES users(id),
  closed_at TEXT,
  reminded_on TEXT
);
CREATE TABLE IF NOT EXISTS msg_members (
  thread_id INTEGER NOT NULL REFERENCES msg_threads(id),
  user_id INTEGER NOT NULL REFERENCES users(id),
  added_by INTEGER REFERENCES users(id),
  added_at TEXT NOT NULL,
  last_read INTEGER NOT NULL DEFAULT 0,
  archived INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (thread_id, user_id)
);
CREATE INDEX IF NOT EXISTS msg_members_user ON msg_members(user_id, archived);
CREATE TABLE IF NOT EXISTS msg_posts (
  id INTEGER PRIMARY KEY,
  thread_id INTEGER NOT NULL REFERENCES msg_threads(id),
  user_id INTEGER REFERENCES users(id),
  kind TEXT NOT NULL CHECK (kind IN ('TEXT','FORWARD','STATUS','WHATSAPP')),
  body TEXT NOT NULL,
  created_at TEXT NOT NULL,
  details TEXT
);
CREATE INDEX IF NOT EXISTS msg_posts_thread ON msg_posts(thread_id, id);
-- The bell, each person's own WhatsApp choice, and what is waiting to go out on WhatsApp.
CREATE TABLE IF NOT EXISTS notifications (
  id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id),
  kind TEXT NOT NULL,
  title TEXT NOT NULL,
  body TEXT,
  link TEXT,
  thread_id INTEGER REFERENCES msg_threads(id),
  event_id INTEGER,
  created_at TEXT NOT NULL,
  read_at TEXT
);
CREATE INDEX IF NOT EXISTS notifications_user ON notifications(user_id, read_at);
CREATE TABLE IF NOT EXISTS user_contact (
  user_id INTEGER PRIMARY KEY REFERENCES users(id),
  phone TEXT,
  wa_on INTEGER NOT NULL DEFAULT 0,
  wa_kinds TEXT,
  updated_at TEXT
);
-- Payment reminders that went out (src/payremind.js): one row per item and step (in the system, e-mail, escalation).
CREATE TABLE IF NOT EXISTS pay_reminder_log (
  id INTEGER PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('DUE','REQUEST')),
  ref_id INTEGER NOT NULL,
  stage TEXT NOT NULL CHECK (stage IN ('APP','EMAIL','ESCALATE')),
  sent_at TEXT NOT NULL,
  to_users TEXT,
  emails TEXT,
  note TEXT,
  UNIQUE (kind, ref_id, stage)
);
CREATE TABLE IF NOT EXISTS wa_outbox (
  id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id),
  notification_id INTEGER REFERENCES notifications(id),
  thread_id INTEGER REFERENCES msg_threads(id),
  event_id INTEGER,
  phone TEXT NOT NULL,
  text TEXT NOT NULL,
  free INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL CHECK (status IN ('QUEUED','SENT','FAILED','SKIPPED')),
  tries INTEGER NOT NULL DEFAULT 0,
  next_try_at TEXT,
  last_error TEXT,
  wamid TEXT,
  delivery TEXT,
  created_at TEXT NOT NULL,
  sent_at TEXT
);
CREATE INDEX IF NOT EXISTS wa_outbox_status ON wa_outbox(status, id);
CREATE INDEX IF NOT EXISTS wa_outbox_wamid ON wa_outbox(wamid);
CREATE TABLE IF NOT EXISTS digest_sent (
  user_id INTEGER NOT NULL REFERENCES users(id),
  day TEXT NOT NULL,
  sent_at TEXT NOT NULL,
  PRIMARY KEY (user_id, day)
);
-- The shared calendar (Riyadh time, "YYYY-MM-DDTHH:MM").
CREATE TABLE IF NOT EXISTS cal_events (
  id INTEGER PRIMARY KEY,
  title TEXT NOT NULL,
  all_day INTEGER NOT NULL DEFAULT 0,
  starts_at TEXT NOT NULL,
  ends_at TEXT NOT NULL,
  location TEXT,
  notes TEXT,
  visibility TEXT NOT NULL CHECK (visibility IN ('PRIVATE','PEOPLE','EVERYONE')),
  share_label TEXT,
  repeat TEXT NOT NULL DEFAULT 'NONE' CHECK (repeat IN ('NONE','DAILY','WEEKLY','MONTHLY','YEARLY')),
  repeat_until TEXT,
  remind_minutes INTEGER,
  color TEXT,
  owner_id INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CHECK (starts_at <= ends_at)
);
CREATE INDEX IF NOT EXISTS cal_events_start ON cal_events(starts_at);
CREATE TABLE IF NOT EXISTS cal_invites (
  event_id INTEGER NOT NULL REFERENCES cal_events(id),
  user_id INTEGER NOT NULL REFERENCES users(id),
  response TEXT NOT NULL DEFAULT 'INVITED' CHECK (response IN ('INVITED','YES','NO','MAYBE')),
  responded_at TEXT,
  PRIMARY KEY (event_id, user_id)
);
CREATE INDEX IF NOT EXISTS cal_invites_user ON cal_invites(user_id);
CREATE TABLE IF NOT EXISTS cal_reminders_sent (
  event_id INTEGER NOT NULL REFERENCES cal_events(id),
  occ_start TEXT NOT NULL,
  sent_at TEXT NOT NULL,
  PRIMARY KEY (event_id, occ_start)
);
-- ───── General ledger (v13): chart of accounts, entries (automatic and manual), journals, and the pieces that feed them ─────
CREATE TABLE IF NOT EXISTS gl_accounts (
  id INTEGER PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  sys_key TEXT UNIQUE,                         -- used by automatic entries: renamed freely, never switched off
  type TEXT NOT NULL CHECK (type IN ('ASSET','LIABILITY','EQUITY','INCOME','COST','EXPENSE')),
  grp TEXT NOT NULL,                           -- the statement line it adds up into
  name_en TEXT NOT NULL,
  name_ar TEXT,
  note TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS gl_journals (
  id INTEGER PRIMARY KEY,
  number TEXT NOT NULL UNIQUE,                 -- JV-YYYY-NNNN, OB-YYYY-NNNN for opening balances
  kind TEXT NOT NULL CHECK (kind IN ('JOURNAL','OPENING')),
  entry_date TEXT NOT NULL,
  memo TEXT NOT NULL,
  lines TEXT NOT NULL,                         -- JSON [{account_id, amount_h (debit +), branch_id, cost_center_id, party, memo}]
  status TEXT NOT NULL CHECK (status IN ('PENDING','POSTED','RETURNED','WITHDRAWN')),
  total_h INTEGER NOT NULL,
  created_by INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL,
  decided_by INTEGER REFERENCES users(id),
  decided_at TEXT,
  decision_note TEXT,
  reversal_of INTEGER REFERENCES gl_journals(id),
  reversed_by INTEGER REFERENCES gl_journals(id)
);
CREATE TRIGGER IF NOT EXISTS gl_journal_no_delete BEFORE DELETE ON gl_journals BEGIN SELECT RAISE(ABORT, 'journals are never deleted'); END;
CREATE TABLE IF NOT EXISTS gl_entries (
  id INTEGER PRIMARY KEY,
  entry_date TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('AUTO','MANUAL','OPENING')),
  source TEXT,                                 -- AUTO: the record it is built from, e.g. SR:12
  seq INTEGER NOT NULL DEFAULT 0,              -- 1, 2… for corrections booked after the record's month was closed
  ref TEXT,
  memo TEXT NOT NULL,
  hash TEXT,
  lhash TEXT,
  journal_id INTEGER REFERENCES gl_journals(id),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS ux_gle_src ON gl_entries(source, seq) WHERE source IS NOT NULL;
CREATE INDEX IF NOT EXISTS ix_gle_date ON gl_entries(entry_date);
CREATE TABLE IF NOT EXISTS gl_lines (
  id INTEGER PRIMARY KEY,
  entry_id INTEGER NOT NULL REFERENCES gl_entries(id),
  d TEXT NOT NULL,                             -- the entry's date, kept on the line for quick totals
  account_id INTEGER NOT NULL REFERENCES gl_accounts(id),
  amount_h INTEGER NOT NULL,                   -- debit +, credit −
  branch_id INTEGER REFERENCES branches(id),
  warehouse_id INTEGER REFERENCES warehouses(id),
  cost_center_id INTEGER REFERENCES cost_centers(id),
  party TEXT,                                  -- S:supplier, C:customer, R:recurring payee
  vat_box TEXT,                                -- on a VAT line: SALES / SALES_ZERO (0% lines of a mixed sales invoice) / PURCHASES, with base_h the amount the VAT is on
  base_h INTEGER,
  memo TEXT
);
CREATE INDEX IF NOT EXISTS ix_gll_acc ON gl_lines(account_id, d);
CREATE INDEX IF NOT EXISTS ix_gll_entry ON gl_lines(entry_id);
CREATE INDEX IF NOT EXISTS ix_gll_d ON gl_lines(d);
CREATE INDEX IF NOT EXISTS ix_gll_party ON gl_lines(party);
-- posted journals are never changed or deleted; nothing dated in a closed month is either
CREATE TRIGGER IF NOT EXISTS gle_keep BEFORE DELETE ON gl_entries WHEN OLD.kind<>'AUTO' OR EXISTS (SELECT 1 FROM periods WHERE month=substr(OLD.entry_date,1,7) AND locked=1)
BEGIN SELECT RAISE(ABORT, 'entries in a closed month and posted journals are never deleted'); END;
CREATE TRIGGER IF NOT EXISTS gle_fixed BEFORE UPDATE ON gl_entries WHEN OLD.kind<>'AUTO' OR EXISTS (SELECT 1 FROM periods WHERE month=substr(OLD.entry_date,1,7) AND locked=1)
BEGIN SELECT RAISE(ABORT, 'entries in a closed month and posted journals are never changed'); END;
CREATE TRIGGER IF NOT EXISTS gll_keep BEFORE DELETE ON gl_lines WHEN EXISTS (SELECT 1 FROM gl_entries e WHERE e.id=OLD.entry_id AND e.kind<>'AUTO') OR EXISTS (SELECT 1 FROM periods WHERE month=substr(OLD.d,1,7) AND locked=1)
BEGIN SELECT RAISE(ABORT, 'entries in a closed month and posted journals are never deleted'); END;
CREATE TRIGGER IF NOT EXISTS gll_fixed BEFORE UPDATE ON gl_lines BEGIN SELECT RAISE(ABORT, 'entry lines are never changed'); END;
CREATE TABLE IF NOT EXISTS gl_maps (
  kind TEXT NOT NULL,                          -- EXPCAT (category → account), CC_BRANCH (cost center → branch), PAIDFROM (text → bank account)
  ref TEXT NOT NULL,
  value INTEGER,
  PRIMARY KEY (kind, ref)
);
CREATE TABLE IF NOT EXISTS gl_bank_posts (
  line_id INTEGER PRIMARY KEY REFERENCES bank_lines(id),
  kind TEXT NOT NULL CHECK (kind IN ('ACCOUNT','REQUEST','IGNORE')),
  account_id INTEGER REFERENCES gl_accounts(id),
  pr_id INTEGER REFERENCES payment_requests(id),
  note TEXT,
  rule_id INTEGER,
  by_user INTEGER REFERENCES users(id),
  at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS gl_bank_rules (
  id INTEGER PRIMARY KEY,
  contains TEXT NOT NULL,
  direction TEXT NOT NULL CHECK (direction IN ('DEBIT','CREDIT','ANY')),
  account_id INTEGER NOT NULL REFERENCES gl_accounts(id),
  active INTEGER NOT NULL DEFAULT 1,
  created_by INTEGER REFERENCES users(id),
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS gl_budgets (
  id INTEGER PRIMARY KEY,
  month TEXT NOT NULL,
  account_id INTEGER NOT NULL REFERENCES gl_accounts(id),
  branch_id INTEGER REFERENCES branches(id),   -- empty: the whole company
  amount_h INTEGER NOT NULL CHECK (amount_h >= 0),
  set_by INTEGER NOT NULL REFERENCES users(id),
  set_at TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS ux_glbud ON gl_budgets(month, account_id, COALESCE(branch_id, 0));
-- Petty cash: a box of cash at a branch or head office, topped up from the bank, spent with receipts, counted.
CREATE TABLE IF NOT EXISTS pc_boxes (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL UNIQUE COLLATE NOCASE,
  branch_id INTEGER REFERENCES branches(id),   -- empty: head office
  float_h INTEGER NOT NULL DEFAULT 0 CHECK (float_h >= 0),
  low_h INTEGER NOT NULL DEFAULT 0 CHECK (low_h >= 0),
  active INTEGER NOT NULL DEFAULT 1,
  created_by INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS pc_moves (
  id INTEGER PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,                   -- PC-YYYY-NNNN
  box_id INTEGER NOT NULL REFERENCES pc_boxes(id),
  kind TEXT NOT NULL CHECK (kind IN ('TOPUP','EXPENSE','COUNT','RETURN')),
  move_date TEXT NOT NULL,
  amount_h INTEGER NOT NULL CHECK (amount_h >= 0),   -- COUNT: the cash counted
  vat_h INTEGER NOT NULL DEFAULT 0 CHECK (vat_h >= 0),
  category_id INTEGER REFERENCES expense_categories(id),
  account_id INTEGER REFERENCES gl_accounts(id),
  description TEXT,
  receipt_no TEXT,
  supplier_vat_no TEXT,
  book_h INTEGER,                              -- COUNT: what the books said the box held
  status TEXT NOT NULL CHECK (status IN ('PENDING','POSTED','RETURNED','CANCELLED')),
  created_by INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL,
  decided_by INTEGER REFERENCES users(id),
  decided_at TEXT,
  decision_note TEXT
);
CREATE INDEX IF NOT EXISTS ix_pcm_box ON pc_moves(box_id, move_date);
CREATE TRIGGER IF NOT EXISTS pcm_no_delete BEFORE DELETE ON pc_moves BEGIN SELECT RAISE(ABORT, 'petty cash records are never deleted'); END;
-- Customers (catering, companies): invoices recorded here, money received, credit notes.
CREATE TABLE IF NOT EXISTS customers (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL UNIQUE COLLATE NOCASE,
  vat_number TEXT,
  cr_number TEXT,
  contact_name TEXT,
  phone TEXT,
  email TEXT,
  address TEXT,
  credit_days INTEGER CHECK (credit_days IS NULL OR credit_days BETWEEN 0 AND 365),
  credit_limit_h INTEGER CHECK (credit_limit_h IS NULL OR credit_limit_h >= 0),
  active INTEGER NOT NULL DEFAULT 1,
  created_by INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS cust_invoices (
  id INTEGER PRIMARY KEY,
  number TEXT NOT NULL UNIQUE,                 -- CI-YYYY-NNNN invoices, CN-YYYY-NNNN credit notes
  kind TEXT NOT NULL CHECK (kind IN ('INVOICE','CREDIT')),
  credit_of INTEGER REFERENCES cust_invoices(id),
  einvoice_no TEXT,                            -- the number of the official e-invoice from the e-invoicing system
  customer_id INTEGER NOT NULL REFERENCES customers(id),
  invoice_date TEXT NOT NULL,
  due_date TEXT,
  branch_id INTEGER REFERENCES branches(id),
  account_id INTEGER NOT NULL REFERENCES gl_accounts(id),
  lines TEXT NOT NULL,                         -- JSON [{description, quantity, unit_price_h, vat_rate_bp, amount_h, vat_h}]
  subtotal_h INTEGER NOT NULL,
  vat_h INTEGER NOT NULL,
  total_h INTEGER NOT NULL,
  notes TEXT,
  status TEXT NOT NULL CHECK (status IN ('ISSUED','CANCELLED')),
  created_by INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL,
  cancelled_by INTEGER REFERENCES users(id),
  cancelled_at TEXT,
  cancel_reason TEXT
);
CREATE INDEX IF NOT EXISTS ix_ci_cust ON cust_invoices(customer_id);
CREATE TRIGGER IF NOT EXISTS ci_no_delete BEFORE DELETE ON cust_invoices BEGIN SELECT RAISE(ABORT, 'customer invoices are never deleted'); END;
CREATE TABLE IF NOT EXISTS cust_receipts (
  id INTEGER PRIMARY KEY,
  number TEXT NOT NULL UNIQUE,                 -- RV-YYYY-NNNN
  customer_id INTEGER NOT NULL REFERENCES customers(id),
  receipt_date TEXT NOT NULL,
  amount_h INTEGER NOT NULL CHECK (amount_h > 0),
  account_id INTEGER NOT NULL REFERENCES gl_accounts(id),
  reference TEXT,
  notes TEXT,
  status TEXT NOT NULL CHECK (status IN ('POSTED','CANCELLED')),
  created_by INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL,
  cancelled_by INTEGER REFERENCES users(id),
  cancelled_at TEXT,
  cancel_reason TEXT
);
CREATE TRIGGER IF NOT EXISTS cr_no_delete BEFORE DELETE ON cust_receipts BEGIN SELECT RAISE(ABORT, 'money received is never deleted'); END;
CREATE TABLE IF NOT EXISTS cust_allocations (
  id INTEGER PRIMARY KEY,
  receipt_id INTEGER NOT NULL REFERENCES cust_receipts(id),
  invoice_id INTEGER NOT NULL REFERENCES cust_invoices(id),
  amount_h INTEGER NOT NULL CHECK (amount_h > 0),
  UNIQUE (receipt_id, invoice_id)
);
-- Money paid back to a customer who has paid more than is owed (for example after a credit note on a paid invoice).
CREATE TABLE IF NOT EXISTS cust_refunds (
  id INTEGER PRIMARY KEY,
  number TEXT NOT NULL UNIQUE,                 -- RF-YYYY-NNNN
  customer_id INTEGER NOT NULL REFERENCES customers(id),
  refund_date TEXT NOT NULL,
  amount_h INTEGER NOT NULL CHECK (amount_h > 0),
  account_id INTEGER NOT NULL REFERENCES gl_accounts(id),
  reference TEXT,
  reason TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('POSTED','CANCELLED')),
  created_by INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL,
  cancelled_by INTEGER REFERENCES users(id),
  cancelled_at TEXT,
  cancel_reason TEXT
);
CREATE INDEX IF NOT EXISTS ix_crf_cust ON cust_refunds(customer_id);
CREATE TRIGGER IF NOT EXISTS crf_no_delete BEFORE DELETE ON cust_refunds BEGIN SELECT RAISE(ABORT, 'refunds are never deleted'); END;
-- Which money received a refund gives back.
CREATE TABLE IF NOT EXISTS cust_refund_lines (
  id INTEGER PRIMARY KEY,
  refund_id INTEGER NOT NULL REFERENCES cust_refunds(id),
  receipt_id INTEGER NOT NULL REFERENCES cust_receipts(id),
  amount_h INTEGER NOT NULL CHECK (amount_h > 0),
  UNIQUE (refund_id, receipt_id)
);
CREATE INDEX IF NOT EXISTS ix_crfl_receipt ON cust_refund_lines(receipt_id);
-- Equipment and vehicles the company owns: cost, life, depreciation every month, sale or write-off.
CREATE TABLE IF NOT EXISTS fa_assets (
  id INTEGER PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,                   -- FA-0001
  name TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('VEHICLES','KITCHEN','FURNITURE','IT','LEASEHOLD','OTHER')),
  branch_id INTEGER REFERENCES branches(id),
  location TEXT,                               -- when not at a branch: HEAD_OFFICE, WAREHOUSE or FACTORY
  maint_asset_id INTEGER REFERENCES maint_assets(id),
  supplier_id INTEGER REFERENCES suppliers(id),
  invoice_no TEXT,
  acquired_date TEXT NOT NULL,
  cost_h INTEGER NOT NULL CHECK (cost_h > 0),
  vat_h INTEGER NOT NULL DEFAULT 0 CHECK (vat_h >= 0),
  salvage_h INTEGER NOT NULL DEFAULT 0 CHECK (salvage_h >= 0),
  life_months INTEGER NOT NULL CHECK (life_months BETWEEN 1 AND 600),
  funding TEXT NOT NULL CHECK (funding IN ('SUPPLIER','PAID','OPENING')),
  paid_account_id INTEGER REFERENCES gl_accounts(id),
  opening_accum_h INTEGER NOT NULL DEFAULT 0 CHECK (opening_accum_h >= 0),
  status TEXT NOT NULL CHECK (status IN ('IN_USE','DISPOSED','CANCELLED')),
  disposed_date TEXT,
  disposal_proceeds_h INTEGER,
  disposal_account_id INTEGER REFERENCES gl_accounts(id),
  disposal_note TEXT,
  notes TEXT,
  created_by INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TRIGGER IF NOT EXISTS fa_no_delete BEFORE DELETE ON fa_assets BEGIN SELECT RAISE(ABORT, 'assets are never deleted'); END;
-- goods returned to the supplier that a request takes off (amount before VAT), and equipment bought on credit that it pays (amount with VAT)
CREATE TABLE IF NOT EXISTS payment_request_returns (
  id INTEGER PRIMARY KEY,
  request_id INTEGER NOT NULL REFERENCES payment_requests(id),
  adjustment_id INTEGER NOT NULL REFERENCES stock_adjustments(id),
  amount_h INTEGER NOT NULL CHECK (amount_h > 0),
  UNIQUE (request_id, adjustment_id)
);
CREATE INDEX IF NOT EXISTS ix_prr_adjustment ON payment_request_returns(adjustment_id);
CREATE TABLE IF NOT EXISTS payment_request_assets (
  id INTEGER PRIMARY KEY,
  request_id INTEGER NOT NULL REFERENCES payment_requests(id),
  asset_id INTEGER NOT NULL REFERENCES fa_assets(id),
  amount_h INTEGER NOT NULL CHECK (amount_h > 0),
  UNIQUE (request_id, asset_id)
);
CREATE INDEX IF NOT EXISTS ix_pra_asset ON payment_request_assets(asset_id);
-- VAT returns filed with ZATCA: the figures as filed, and the payment.
CREATE TABLE IF NOT EXISTS vat_returns (
  id INTEGER PRIMARY KEY,
  period_from TEXT NOT NULL,
  period_to TEXT NOT NULL,
  output_h INTEGER NOT NULL,
  input_h INTEGER NOT NULL,
  net_h INTEGER NOT NULL,
  boxes TEXT NOT NULL,
  filed_date TEXT NOT NULL,
  reference TEXT,
  status TEXT NOT NULL CHECK (status IN ('FILED','CANCELLED')),
  paid_date TEXT,
  paid_account_id INTEGER REFERENCES gl_accounts(id),
  paid_ref TEXT,
  paid_by INTEGER REFERENCES users(id),
  paid_at TEXT,
  created_by INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL,
  cancelled_by INTEGER REFERENCES users(id),
  cancelled_at TEXT,
  cancel_reason TEXT
);
CREATE TRIGGER IF NOT EXISTS vat_no_delete BEFORE DELETE ON vat_returns BEGIN SELECT RAISE(ABORT, 'VAT returns are never deleted'); END;
-- ───── v9: ideas taken over from the ERP project ─────
-- Records the books are built from are never changed or deleted, by the app or by hand: mistakes are reversed with a new record.
CREATE TRIGGER IF NOT EXISTS adj_no_update BEFORE UPDATE ON stock_adjustments BEGIN SELECT RAISE(ABORT, 'write-offs and returns are never changed'); END;
CREATE TRIGGER IF NOT EXISTS adj_no_delete BEFORE DELETE ON stock_adjustments BEGIN SELECT RAISE(ABORT, 'write-offs and returns are never deleted'); END;
CREATE TRIGGER IF NOT EXISTS count_no_update BEFORE UPDATE ON stock_counts BEGIN SELECT RAISE(ABORT, 'stock counts are never changed'); END;
CREATE TRIGGER IF NOT EXISTS count_no_delete BEFORE DELETE ON stock_counts BEGIN SELECT RAISE(ABORT, 'stock counts are never deleted'); END;
CREATE TRIGGER IF NOT EXISTS batch_no_delete BEFORE DELETE ON production_batches BEGIN SELECT RAISE(ABORT, 'production batches are never deleted'); END;
CREATE TRIGGER IF NOT EXISTS pline_no_update BEFORE UPDATE ON production_lines BEGIN SELECT RAISE(ABORT, 'production lines are never changed'); END;
CREATE TRIGGER IF NOT EXISTS pline_no_delete BEFORE DELETE ON production_lines BEGIN SELECT RAISE(ABORT, 'production lines are never deleted'); END;
CREATE TRIGGER IF NOT EXISTS cost_no_update BEFORE UPDATE ON item_costs BEGIN SELECT RAISE(ABORT, 'cost prices are never changed: add a new one'); END;
CREATE TRIGGER IF NOT EXISTS cost_no_delete BEFORE DELETE ON item_costs BEGIN SELECT RAISE(ABORT, 'cost prices are never deleted'); END;
CREATE TRIGGER IF NOT EXISTS recv_no_delete BEFORE DELETE ON receivings BEGIN SELECT RAISE(ABORT, 'receivings are never deleted'); END;
CREATE TRIGGER IF NOT EXISTS recvi_no_update BEFORE UPDATE ON receiving_items BEGIN SELECT RAISE(ABORT, 'received quantities are never changed'); END;
CREATE TRIGGER IF NOT EXISTS recvi_no_delete BEFORE DELETE ON receiving_items BEGIN SELECT RAISE(ABORT, 'received quantities are never deleted'); END;
CREATE TRIGGER IF NOT EXISTS bwaste_no_update BEFORE UPDATE ON branch_waste BEGIN SELECT RAISE(ABORT, 'waste records are never changed'); END;
CREATE TRIGGER IF NOT EXISTS bwaste_no_delete BEFORE DELETE ON branch_waste BEGIN SELECT RAISE(ABORT, 'waste records are never deleted'); END;
CREATE TRIGGER IF NOT EXISTS sri_no_delete BEFORE DELETE ON supplier_receipt_items BEGIN SELECT RAISE(ABORT, 'delivery lines are never deleted'); END;
CREATE TRIGGER IF NOT EXISTS lot_no_delete BEFORE DELETE ON stock_lots BEGIN SELECT RAISE(ABORT, 'lots are never deleted'); END;
-- Failed sign-ins per address, from any username. Only a keyed hash of the address is kept.
CREATE TABLE IF NOT EXISTS login_ip_failures (
  id INTEGER PRIMARY KEY,
  ip_hash TEXT NOT NULL,
  at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS ix_loginip ON login_ip_failures(ip_hash, at);
-- The price a branch is charged for an item (transfer price), from a date. A new price never changes earlier figures.
CREATE TABLE IF NOT EXISTS transfer_prices (
  id INTEGER PRIMARY KEY,
  item_id INTEGER NOT NULL REFERENCES items(id),
  price_h INTEGER NOT NULL CHECK (price_h >= 0),
  effective_from TEXT NOT NULL,
  note TEXT,
  created_by INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS ix_tprice_item ON transfer_prices(item_id, effective_from);
CREATE TRIGGER IF NOT EXISTS tprice_no_update BEFORE UPDATE ON transfer_prices BEGIN SELECT RAISE(ABORT, 'transfer prices are never changed: add a new one'); END;
CREATE TRIGGER IF NOT EXISTS tprice_no_delete BEFORE DELETE ON transfer_prices BEGIN SELECT RAISE(ABORT, 'transfer prices are never deleted'); END;
-- The price a customer pays for an item bought straight from the warehouse or factory, before VAT, from a date (set by the CFO).
CREATE TABLE IF NOT EXISTS selling_prices (
  id INTEGER PRIMARY KEY,
  item_id INTEGER NOT NULL REFERENCES items(id),
  price_h INTEGER NOT NULL CHECK (price_h > 0),
  effective_from TEXT NOT NULL,
  note TEXT,
  created_by INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS ix_sprice_item ON selling_prices(item_id, effective_from);
CREATE TRIGGER IF NOT EXISTS sprice_no_update BEFORE UPDATE ON selling_prices BEGIN SELECT RAISE(ABORT, 'selling prices are never changed: add a new one'); END;
CREATE TRIGGER IF NOT EXISTS sprice_no_delete BEFORE DELETE ON selling_prices BEGIN SELECT RAISE(ABORT, 'selling prices are never deleted'); END;
-- Goods sold straight from the warehouse or factory to a customer. Stock leaves when accounts issue the invoice.
CREATE TABLE IF NOT EXISTS direct_sales (
  id INTEGER PRIMARY KEY,
  number TEXT NOT NULL UNIQUE,                 -- DS-YYYY-NNNN
  warehouse_id INTEGER NOT NULL REFERENCES warehouses(id),
  customer_id INTEGER NOT NULL REFERENCES customers(id),
  status TEXT NOT NULL CHECK (status IN ('PRICE_APPROVAL','READY','INVOICED','REJECTED','CANCELLED')),
  sale_date TEXT NOT NULL,
  note TEXT,
  price_reason TEXT,                           -- why a price differs from the list price
  created_by INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL,
  decided_by INTEGER REFERENCES users(id),     -- the CFO on the price, or who stopped the sale
  decided_at TEXT,
  decision_note TEXT,
  invoice_id INTEGER UNIQUE REFERENCES cust_invoices(id)
);
CREATE INDEX IF NOT EXISTS ix_dsale_status ON direct_sales(status);
CREATE TRIGGER IF NOT EXISTS dsale_no_delete BEFORE DELETE ON direct_sales BEGIN SELECT RAISE(ABORT, 'sales are never deleted'); END;
CREATE TABLE IF NOT EXISTS direct_sale_lines (
  id INTEGER PRIMARY KEY,
  sale_id INTEGER NOT NULL REFERENCES direct_sales(id),
  item_id INTEGER NOT NULL REFERENCES items(id),
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  list_price_h INTEGER,                        -- the list price that day; empty when the item had none
  unit_price_h INTEGER NOT NULL CHECK (unit_price_h > 0),
  unit_cost_h INTEGER,                         -- cost price on the invoice date, filled in with the invoice
  UNIQUE (sale_id, item_id)
);
CREATE INDEX IF NOT EXISTS ix_dsline_item ON direct_sale_lines(item_id);
CREATE TRIGGER IF NOT EXISTS dsline_no_delete BEFORE DELETE ON direct_sale_lines BEGIN SELECT RAISE(ABORT, 'sale lines are never deleted'); END;
-- Goods a customer gave back, each with the credit note it came in on.
CREATE TABLE IF NOT EXISTS direct_sale_returns (
  id INTEGER PRIMARY KEY,
  sale_id INTEGER NOT NULL REFERENCES direct_sales(id),
  credit_id INTEGER NOT NULL REFERENCES cust_invoices(id),
  item_id INTEGER NOT NULL REFERENCES items(id),
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  created_by INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS ix_dsret_sale ON direct_sale_returns(sale_id, item_id);
CREATE INDEX IF NOT EXISTS ix_dsret_credit ON direct_sale_returns(credit_id);
CREATE TRIGGER IF NOT EXISTS dsret_no_update BEFORE UPDATE ON direct_sale_returns BEGIN SELECT RAISE(ABORT, 'returned goods are never changed'); END;
CREATE TRIGGER IF NOT EXISTS dsret_no_delete BEFORE DELETE ON direct_sale_returns BEGIN SELECT RAISE(ABORT, 'returned goods are never deleted'); END;
-- Company Sales (companysales.js): the companies we are trying to sell to, what was said, and the quotes given to them.
CREATE TABLE IF NOT EXISTS b2b_leads (
  id INTEGER PRIMARY KEY,
  number TEXT NOT NULL UNIQUE,                 -- LD-YYYY-NNNN
  company TEXT NOT NULL, contact_name TEXT, phone TEXT, email TEXT,
  wants TEXT NOT NULL,                         -- what the company needs, in words
  source TEXT,                                 -- how they reached us
  value_h INTEGER,                             -- what they may spend, before VAT; a quote's own total counts instead once there is one
  owner_id INTEGER NOT NULL REFERENCES users(id),
  stage TEXT NOT NULL CHECK (stage IN ('NEW','TALKING','QUOTED','WON','LOST')),
  next_date TEXT, next_step TEXT,              -- the day to follow up; empty once won or lost
  reminded_for TEXT,                           -- the next_date the owner has already been told about
  lost_reason TEXT, closed_at TEXT,
  customer_id INTEGER REFERENCES customers(id),   -- chosen by accounts once a quote is accepted
  created_by INTEGER NOT NULL REFERENCES users(id), created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS ix_b2b_stage ON b2b_leads(stage, next_date);
CREATE TRIGGER IF NOT EXISTS b2b_lead_no_delete BEFORE DELETE ON b2b_leads BEGIN SELECT RAISE(ABORT, 'leads are never deleted'); END;
CREATE TABLE IF NOT EXISTS b2b_notes (
  id INTEGER PRIMARY KEY,
  lead_id INTEGER NOT NULL REFERENCES b2b_leads(id),
  kind TEXT NOT NULL,                          -- CALL, VISIT, MESSAGE, NOTE, or a step the ERP writes itself (QUOTE, SENT, WON, LOST...)
  text TEXT NOT NULL,
  by_user INTEGER NOT NULL REFERENCES users(id), at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS ix_b2b_notes ON b2b_notes(lead_id);
CREATE TABLE IF NOT EXISTS b2b_quotes (
  id INTEGER PRIMARY KEY,
  number TEXT NOT NULL UNIQUE,                 -- QT-YYYY-NNNN
  lead_id INTEGER NOT NULL REFERENCES b2b_leads(id),
  kind TEXT NOT NULL CHECK (kind IN ('MEALS','GOODS')),
  warehouse_id INTEGER REFERENCES warehouses(id),   -- goods: where they come from
  branch_id INTEGER REFERENCES branches(id),        -- meals: the branch that cooks, when it is known
  status TEXT NOT NULL CHECK (status IN ('PRICE_APPROVAL','READY','REJECTED','SENT','ACCEPTED','REFUSED','REPLACED','CANCELLED')),
  for_date TEXT, valid_until TEXT NOT NULL, note TEXT, price_reason TEXT,
  vat_rate_bp INTEGER NOT NULL, subtotal_h INTEGER NOT NULL, vat_h INTEGER NOT NULL,
  created_by INTEGER NOT NULL REFERENCES users(id), created_at TEXT NOT NULL,
  decided_by INTEGER REFERENCES users(id), decided_at TEXT, decision_note TEXT,
  sent_at TEXT, accepted_at TEXT,
  invoice_id INTEGER REFERENCES cust_invoices(id),  -- meals
  sale_id INTEGER REFERENCES direct_sales(id)       -- goods
);
CREATE INDEX IF NOT EXISTS ix_b2b_quotes ON b2b_quotes(lead_id);
CREATE TABLE IF NOT EXISTS b2b_quote_lines (
  id INTEGER PRIMARY KEY,
  quote_id INTEGER NOT NULL REFERENCES b2b_quotes(id),
  menu_item_id TEXT, size_key TEXT,            -- a meal of the menu
  item_id INTEGER REFERENCES items(id),        -- a stock item; neither: typed by hand
  name TEXT NOT NULL, name_ar TEXT,
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  list_price_h INTEGER,                        -- the menu's or the price list's price that day, before VAT
  unit_price_h INTEGER NOT NULL CHECK (unit_price_h > 0)
);
CREATE INDEX IF NOT EXISTS ix_b2b_qlines ON b2b_quote_lines(quote_id);
-- Every saved recipe is kept as a version; a batch is checked against the version in force when it was recorded.
CREATE TABLE IF NOT EXISTS recipe_versions (
  id INTEGER PRIMARY KEY,
  output_item_id INTEGER NOT NULL REFERENCES items(id),
  version INTEGER NOT NULL,
  lines TEXT NOT NULL,                         -- JSON: [{"input_item_id": 1, "quantity": 0.25}]
  created_by INTEGER REFERENCES users(id),
  created_at TEXT NOT NULL,                    -- '0000-…' for the version every recipe had before versions were kept
  UNIQUE (output_item_id, version)
);
CREATE TRIGGER IF NOT EXISTS rver_no_update BEFORE UPDATE ON recipe_versions BEGIN SELECT RAISE(ABORT, 'recipe versions are never changed'); END;
CREATE TRIGGER IF NOT EXISTS rver_no_delete BEFORE DELETE ON recipe_versions BEGIN SELECT RAISE(ABORT, 'recipe versions are never deleted'); END;
-- Menu recipes: what ONE portion of a menu item (and size) takes from the stock items. The menu items are the till's
-- (lw_menu_items, kept by the sync); the recipes are the ERP's own. size_key is the size's price id in the till, or '' when the menu gives none.
CREATE TABLE IF NOT EXISTS menu_recipes (
  id INTEGER PRIMARY KEY,
  menu_item_id TEXT NOT NULL,
  size_key TEXT NOT NULL DEFAULT '',
  item_id INTEGER NOT NULL REFERENCES items(id),
  quantity REAL NOT NULL CHECK (quantity > 0),
  updated_by INTEGER NOT NULL REFERENCES users(id),
  updated_at TEXT NOT NULL,
  UNIQUE (menu_item_id, size_key, item_id)
);
-- Every saved menu recipe is kept as a version, so what was sold is always worked out with the recipe in force that day.
CREATE TABLE IF NOT EXISTS menu_recipe_versions (
  id INTEGER PRIMARY KEY,
  menu_item_id TEXT NOT NULL,
  size_key TEXT NOT NULL DEFAULT '',
  version INTEGER NOT NULL,
  lines TEXT NOT NULL,                         -- JSON: [{"item_id": 1, "quantity": 0.25}]
  created_by INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL,
  UNIQUE (menu_item_id, size_key, version)
);
CREATE TRIGGER IF NOT EXISTS mrver_no_update BEFORE UPDATE ON menu_recipe_versions BEGIN SELECT RAISE(ABORT, 'menu recipe versions are never changed'); END;
CREATE TRIGGER IF NOT EXISTS mrver_no_delete BEFORE DELETE ON menu_recipe_versions BEGIN SELECT RAISE(ABORT, 'menu recipe versions are never deleted'); END;
-- Price check: the delivery apps, each one's own price list, which till item a line is, and the differences that are on purpose (pricecheck.js).
-- The till is the shared menu (lw_menu_items). place = 'APP' (the Spicy Meal app, read from the app itself) or a price_places id.
CREATE TABLE IF NOT EXISTS price_places (
  id INTEGER PRIMARY KEY,
  name_en TEXT NOT NULL,
  name_ar TEXT NOT NULL,
  markup_bp INTEGER NOT NULL DEFAULT 0 CHECK (markup_bp BETWEEN 0 AND 20000), -- added to the till's price, in hundredths of a percent
  allow_h INTEGER NOT NULL DEFAULT 0 CHECK (allow_h BETWEEN 0 AND 10000),     -- a difference this small is fine, halalas
  active INTEGER NOT NULL DEFAULT 1,
  file_name TEXT,                              -- the last price file
  list_by INTEGER REFERENCES users(id),
  list_at TEXT,
  updated_by INTEGER NOT NULL REFERENCES users(id),
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS price_lines (
  id INTEGER PRIMARY KEY,
  place_id INTEGER NOT NULL REFERENCES price_places(id),
  name_key TEXT NOT NULL,                      -- the name and size made comparable, or t:<till size> for a price typed by hand
  name_en TEXT, name_ar TEXT, size TEXT,
  price_h INTEGER NOT NULL CHECK (price_h > 0), -- halalas, with VAT
  updated_by INTEGER NOT NULL REFERENCES users(id),
  updated_at TEXT NOT NULL,
  UNIQUE (place_id, name_key)
);
CREATE TABLE IF NOT EXISTS price_matches (
  id INTEGER PRIMARY KEY,
  place TEXT NOT NULL,
  other_key TEXT NOT NULL,
  menu_item_id TEXT,                           -- NULL: it is not the till item its name suggests
  size_key TEXT NOT NULL DEFAULT '',
  created_by INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL,
  UNIQUE (place, other_key)
);
CREATE TABLE IF NOT EXISTS price_notes (
  id INTEGER PRIMARY KEY,
  place TEXT NOT NULL,
  row_key TEXT NOT NULL,                       -- t:<till size> or o:<line only there>
  kind TEXT NOT NULL CHECK (kind IN ('DIFF','MISSING','EXTRA')),
  till_h INTEGER, other_h INTEGER,             -- the prices it was marked at: a DIFF counts only for these two
  reason TEXT NOT NULL,
  created_by INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL,
  UNIQUE (place, row_key)
);
-- The bell has told the manager about a lot that is about to expire (SOON) or has expired (EXPIRED): once per lot and stage.
CREATE TABLE IF NOT EXISTS lot_alerts (
  id INTEGER PRIMARY KEY,
  lot_id INTEGER NOT NULL REFERENCES stock_lots(id),
  stage TEXT NOT NULL CHECK (stage IN ('SOON','EXPIRED')),
  sent_at TEXT NOT NULL,
  UNIQUE (lot_id, stage)
);
-- Spare parts taken from warehouse or factory stock for a maintenance job.
CREATE TABLE IF NOT EXISTS maint_job_parts (
  id INTEGER PRIMARY KEY,
  job_id INTEGER NOT NULL REFERENCES maint_jobs(id),
  item_id INTEGER NOT NULL REFERENCES items(id),
  warehouse_id INTEGER NOT NULL REFERENCES warehouses(id),
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  issue_date TEXT NOT NULL,
  unit_cost_h INTEGER,                         -- cost price on that date, kept for the maintenance costs report
  issued_by INTEGER NOT NULL REFERENCES users(id),
  issued_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS ix_mjp_job ON maint_job_parts(job_id);
CREATE TRIGGER IF NOT EXISTS mjp_no_update BEFORE UPDATE ON maint_job_parts BEGIN SELECT RAISE(ABORT, 'parts issued are never changed'); END;
CREATE TRIGGER IF NOT EXISTS mjp_no_delete BEFORE DELETE ON maint_job_parts BEGIN SELECT RAISE(ABORT, 'parts issued are never deleted'); END;
-- Photos of petty cash receipts (1 to 3 per spending record).
CREATE TABLE IF NOT EXISTS pc_photos (
  id INTEGER PRIMARY KEY,
  move_id INTEGER NOT NULL REFERENCES pc_moves(id),
  file_name TEXT NOT NULL,
  mime TEXT NOT NULL,
  size INTEGER NOT NULL,
  created_by INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS ix_pcph_move ON pc_photos(move_id);
CREATE TRIGGER IF NOT EXISTS pcph_no_delete BEFORE DELETE ON pc_photos BEGIN SELECT RAISE(ABORT, 'receipt photos are never deleted'); END;
-- Till sales and till closings brought in from LazyWait (the restaurant tills). Seen by the CFO and the administrator only.
-- Money is whole halalas. A day or a closing brought in again replaces what was there (the import that last changed it is kept).
CREATE TABLE IF NOT EXISTS lw_imports (
  id INTEGER PRIMARY KEY,
  source TEXT NOT NULL CHECK (source IN ('UPLOAD','PUSH')),
  file_name TEXT,
  date_from TEXT, date_to TEXT,
  day_count INTEGER NOT NULL DEFAULT 0, closing_count INTEGER NOT NULL DEFAULT 0,
  added_count INTEGER NOT NULL DEFAULT 0, changed_count INTEGER NOT NULL DEFAULT 0, same_count INTEGER NOT NULL DEFAULT 0,
  imported_by INTEGER REFERENCES users(id),
  imported_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS lw_branches (
  lw_id TEXT PRIMARY KEY,                      -- the branch id in LazyWait
  name_en TEXT, name_ar TEXT,
  branch_id INTEGER REFERENCES branches(id),   -- our branch; empty until matched
  ignored INTEGER NOT NULL DEFAULT 0,          -- a LazyWait branch that is not a restaurant of ours (a spare licence…)
  seen_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS lw_days (
  id INTEGER PRIMARY KEY,
  lw_branch TEXT NOT NULL REFERENCES lw_branches(lw_id),
  business_date TEXT NOT NULL,                 -- LazyWait business day (04:00 to 04:00 Riyadh time)
  net_h INTEGER NOT NULL, vat_h INTEGER NOT NULL, gross_h INTEGER NOT NULL,
  discounts_h INTEGER NOT NULL DEFAULT 0, tips_h INTEGER NOT NULL DEFAULT 0,
  refunds_h INTEGER NOT NULL DEFAULT 0, refund_count INTEGER NOT NULL DEFAULT 0,
  voids_h INTEGER NOT NULL DEFAULT 0, void_count INTEGER NOT NULL DEFAULT 0,
  order_count INTEGER NOT NULL DEFAULT 0,
  payments TEXT,                               -- JSON [{method, kind, amount_h, orders}] from the payments on the orders
  sources TEXT,                                -- JSON [{name, orders, gross_h, net_h}] where the orders came from (till, call centre, apps…)
  order_types TEXT,                            -- JSON [{name, orders, gross_h, net_h}] pickup, delivery…
  items TEXT,                                  -- JSON [{name, units, net_h, refunded}] the day's best-selling menu items (LazyWait's top list)
  import_id INTEGER REFERENCES lw_imports(id),
  updated_at TEXT NOT NULL,
  UNIQUE (lw_branch, business_date)
);
CREATE TABLE IF NOT EXISTS lw_closings (
  id INTEGER PRIMARY KEY,
  closing_id TEXT NOT NULL UNIQUE,             -- the till closing id in LazyWait
  lw_branch TEXT NOT NULL REFERENCES lw_branches(lw_id),
  business_date TEXT NOT NULL,                 -- the business day the shift was closed on
  terminal TEXT, opened_at TEXT, closed_at TEXT, opened_by TEXT, closed_by TEXT,
  opening_cash_h INTEGER, sales_h INTEGER,     -- money is empty on closings LazyWait moved over from its old system
  cash_system_h INTEGER, cash_counted_h INTEGER, cards_system_h INTEGER, cards_counted_h INTEGER,
  other_system_h INTEGER, other_counted_h INTEGER, cash_added_h INTEGER, cash_removed_h INTEGER, cash_end_h INTEGER,
  difference_h INTEGER, reason TEXT,
  tenders TEXT,                                -- JSON [{kind: CARD|OTHER, name, amount_h}] as the cashier entered them
  import_id INTEGER REFERENCES lw_imports(id),
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS ix_lwc_day ON lw_closings(business_date, lw_branch);
-- Driver pay (driverpay.js, the Pay tab of Delivery Drivers): who the driver names on the tills are, what each driver earns for a
-- delivery, and the monthly sheets the CFO approved.
CREATE TABLE IF NOT EXISTS driver_payees (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  staff_id INTEGER UNIQUE REFERENCES staff(id),   -- an employee is paid with the salary; empty = paid by a due payment
  rate_h INTEGER NOT NULL CHECK (rate_h >= 0),    -- for one delivery
  created_by INTEGER NOT NULL REFERENCES users(id), created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS driver_payee_names (
  lw_branch TEXT NOT NULL, driver_name TEXT NOT NULL,   -- exactly as typed on the till (lw_orders.driver_name)
  payee_id INTEGER REFERENCES driver_payees(id),        -- empty = left out: not a driver to pay
  set_by INTEGER NOT NULL REFERENCES users(id), set_at TEXT NOT NULL,
  PRIMARY KEY (lw_branch, driver_name)
);
CREATE TABLE IF NOT EXISTS driver_pay_adjust (          -- an amount added to or taken from one driver's month
  month TEXT NOT NULL, payee_id INTEGER NOT NULL REFERENCES driver_payees(id),
  amount_h INTEGER NOT NULL, reason TEXT NOT NULL,
  set_by INTEGER NOT NULL REFERENCES users(id), set_at TEXT NOT NULL,
  PRIMARY KEY (month, payee_id)
);
CREATE TABLE IF NOT EXISTS driver_pay_sheets (
  id INTEGER PRIMARY KEY,
  month TEXT NOT NULL,                                  -- YYYY-MM, by business day
  status TEXT NOT NULL CHECK (status IN ('APPROVED','REOPENED')),
  deliveries INTEGER NOT NULL, amount_h INTEGER NOT NULL,
  occurrence_id INTEGER REFERENCES payment_occurrences(id),   -- the due payment of the drivers who are not employees
  open_names TEXT NOT NULL DEFAULT '[]',                -- JSON [{lw_branch, driver_name, n}]: names not set up that day, so not in the figures
  approved_by INTEGER NOT NULL REFERENCES users(id), approved_at TEXT NOT NULL,
  reopened_by INTEGER REFERENCES users(id), reopened_at TEXT, reopen_reason TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS ux_driver_pay_month ON driver_pay_sheets(month) WHERE status='APPROVED';
CREATE TABLE IF NOT EXISTS driver_pay_lines (           -- as approved; never changed afterwards, except where the payroll took it
  id INTEGER PRIMARY KEY,
  sheet_id INTEGER NOT NULL REFERENCES driver_pay_sheets(id),
  payee_id INTEGER NOT NULL REFERENCES driver_payees(id),
  name TEXT NOT NULL, staff_id INTEGER REFERENCES staff(id),
  deliveries INTEGER NOT NULL, rate_h INTEGER NOT NULL,
  adjust_h INTEGER NOT NULL DEFAULT 0, adjust_reason TEXT, amount_h INTEGER NOT NULL,
  names TEXT NOT NULL,                                  -- JSON [{lw_branch, driver_name, n}]
  payrun_item_id INTEGER REFERENCES hr_payrun_items(id)
);
CREATE INDEX IF NOT EXISTS ix_driver_pay_lines ON driver_pay_lines(sheet_id);
-- Tills & Licences (tillwatch.js): the licences and subscriptions the administrator lists with the day each one ends, and
-- the things to look at that come out of them, of the ERP's own tills (pos_terminals) and of their e-invoices (pos_invoices).
CREATE TABLE IF NOT EXISTS sys_licences (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  ends_on TEXT NOT NULL,                       -- the last day it works
  notes TEXT,
  removed_at TEXT,                             -- taken off the list; the row stays
  created_by INTEGER REFERENCES users(id), created_at TEXT NOT NULL, updated_at TEXT
);
CREATE TABLE IF NOT EXISTS sys_watch_issues (      -- one row per thing to look at, from the day it was first seen until it is over
  id INTEGER PRIMARY KEY,
  issue_key TEXT NOT NULL,                     -- rule:subject, for example TILL_QUIET:<till id>
  rule TEXT NOT NULL,
  severity TEXT NOT NULL CHECK (severity IN ('HIGH','WARN')),
  branch_id INTEGER REFERENCES branches(id),
  title_en TEXT NOT NULL, title_ar TEXT NOT NULL,
  facts TEXT,                                  -- JSON: the figures behind the line
  first_seen TEXT NOT NULL, seen_at TEXT NOT NULL,
  notified_at TEXT, resolved_at TEXT
);
CREATE INDEX IF NOT EXISTS ix_syswatch_open ON sys_watch_issues(resolved_at, issue_key);
-- The branches' card machines: the bank's report of what each machine settled (cardmachines.js), and which branch each machine is at.
CREATE TABLE IF NOT EXISTS card_imports (
  id INTEGER PRIMARY KEY,
  provider TEXT NOT NULL DEFAULT 'ANB',        -- whose machines the file is about: 'ANB' (settlements) or 'HALA' (payments)
  file_name TEXT, first_at TEXT, last_at TEXT,
  settlement_count INTEGER NOT NULL, added_count INTEGER NOT NULL, changed_count INTEGER NOT NULL,
  imported_by INTEGER REFERENCES users(id),
  imported_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS card_settlements (
  id INTEGER PRIMARY KEY,
  terminal_no TEXT NOT NULL,                   -- the machine's number at the bank
  provider TEXT NOT NULL DEFAULT 'ANB',        -- 'HALA': the row is one night or day of payments, summed
  settled_at TEXT NOT NULL,                    -- Riyadh time, as the bank gives it
  stan TEXT NOT NULL DEFAULT '',               -- the bank's trace number of the settlement
  business_date TEXT NOT NULL,                 -- 04:00 to 04:00, as LazyWait counts days
  m_sales_n INTEGER NOT NULL, m_sales_h INTEGER NOT NULL, m_refund_n INTEGER NOT NULL, m_refund_h INTEGER NOT NULL, m_net_h INTEGER NOT NULL,   -- the machine's totals
  b_sales_n INTEGER NOT NULL, b_sales_h INTEGER NOT NULL, b_refund_n INTEGER NOT NULL, b_refund_h INTEGER NOT NULL, b_net_h INTEGER NOT NULL,   -- the bank's totals
  agreed INTEGER NOT NULL,                     -- 0: the machine and the bank did not have the same total
  import_id INTEGER REFERENCES card_imports(id),
  UNIQUE (terminal_no, settled_at, stan)
);
CREATE INDEX IF NOT EXISTS ix_cset_day ON card_settlements(business_date);
CREATE TABLE IF NOT EXISTS card_machine_places (
  terminal_no TEXT NOT NULL,
  since TEXT NOT NULL DEFAULT '',              -- the first business day at this place; empty = from the beginning
  lw_branch TEXT REFERENCES lw_branches(lw_id),   -- empty = the machine is not in use
  set_by INTEGER REFERENCES users(id), set_at TEXT NOT NULL,
  PRIMARY KEY (terminal_no, since)
);
-- The LazyWait app's online payments: Moyasar (the payment gateway) sends the money in transfers, each with a list of its payments and
-- a fee invoice (moyasar.js). Customer names, phones and emails in Moyasar's list are never stored.
CREATE TABLE IF NOT EXISTS moy_transfers (
  id INTEGER PRIMARY KEY,
  settlement_ref TEXT NOT NULL,                -- Moyasar's settlement reference (2026122107102258)
  transfer_id TEXT,                            -- Moyasar's id of the transfer: in the file name and on the invoice
  settled_on TEXT NOT NULL,                    -- the day in the settlement reference
  first_at TEXT NOT NULL, last_at TEXT NOT NULL,   -- first and last payment, Riyadh time
  file_name TEXT,
  invoice_no TEXT, invoice_date TEXT, invoice_net_h INTEGER, invoice_vat_h INTEGER, invoice_total_h INTEGER,
  invoice_buyer_vat INTEGER,                   -- 1: the invoice carries our VAT number
  invoice_file TEXT, invoice_stored TEXT,      -- the PDF, in the file store
  status TEXT NOT NULL DEFAULT 'SAVED' CHECK (status IN ('SAVED','CANCELLED')),
  created_by INTEGER NOT NULL REFERENCES users(id), created_at TEXT NOT NULL,
  cancelled_by INTEGER REFERENCES users(id), cancelled_at TEXT, cancel_reason TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS ux_moy_ref ON moy_transfers(settlement_ref) WHERE status='SAVED';
CREATE TABLE IF NOT EXISTS moy_payments (
  transfer_id INTEGER NOT NULL REFERENCES moy_transfers(id),
  seq INTEGER NOT NULL,
  payment_id TEXT NOT NULL,                    -- Moyasar's id; a refund carries the id of its payment
  type TEXT NOT NULL,                          -- pay, refund, vat_correction
  paid_at TEXT NOT NULL,                       -- Riyadh time, to the minute
  scheme TEXT, wallet TEXT,                    -- mada, visa, mastercard; Card, Apple Pay
  amount_h INTEGER NOT NULL,                   -- what the customer paid (a refund is below zero)
  basket_h INTEGER,                            -- the order's own total, as LazyWait gave it to Moyasar
  service_h INTEGER NOT NULL,                  -- taken out before the transfer and not Moyasar's fee: the service amount added to the order
  fee_h INTEGER NOT NULL, fee_vat_h INTEGER NOT NULL,   -- Moyasar's fee and the VAT on it
  net_h INTEGER NOT NULL,                      -- what is transferred to us
  lw_branch TEXT, branch_label TEXT,           -- the branch's id in LazyWait and its name in the file
  PRIMARY KEY (transfer_id, seq)
);
CREATE INDEX IF NOT EXISTS ix_moyp_at ON moy_payments(paid_at);
CREATE INDEX IF NOT EXISTS ix_moyp_id ON moy_payments(payment_id);
-- The WMS's own sign-in to LazyWait (OAuth, read-only scope), made once by the administrator in Settings. One row ('main').
-- Access and refresh tokens are kept encrypted (AES-256-GCM, key from LW_TOKEN_KEY or derived from CRON_SECRET), never in clear.
-- pending_* holds one sign-in in progress (a hash of its state, the encrypted PKCE verifier) for ten minutes.
CREATE TABLE IF NOT EXISTS lw_oauth (
  id TEXT PRIMARY KEY,
  auth_server TEXT, client_id TEXT, redirect_uri TEXT,
  access_enc TEXT, refresh_enc TEXT, expires_at TEXT, scope TEXT,
  connected_by INTEGER REFERENCES users(id), connected_at TEXT,
  last_ok_at TEXT, last_error TEXT, refresh_lock_until TEXT,
  pending_state TEXT, pending_verifier_enc TEXT, pending_user INTEGER REFERENCES users(id), pending_expires TEXT
);
-- Cash collection: the cash collector takes the cash of a branch's till closings, counts it against what the cashiers reported,
-- and later puts several handovers into one bank deposit.
CREATE TABLE IF NOT EXISTS cash_handovers (
  id INTEGER PRIMARY KEY,
  lw_branch TEXT NOT NULL REFERENCES lw_branches(lw_id),
  received_on TEXT NOT NULL,
  expected_h INTEGER NOT NULL,                 -- the cash the cashiers counted at closing
  counted_h INTEGER NOT NULL,                  -- the cash the collector counted
  note TEXT,
  deposit_id INTEGER REFERENCES cash_deposits(id),
  received_by INTEGER NOT NULL REFERENCES users(id),
  received_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS cash_handover_closings (
  closing_id TEXT PRIMARY KEY REFERENCES lw_closings(closing_id),   -- a closing's cash is handed over once
  handover_id INTEGER NOT NULL REFERENCES cash_handovers(id),
  expected_h INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS ix_cho_handover ON cash_handover_closings(handover_id);
CREATE TABLE IF NOT EXISTS cash_deposits (
  id INTEGER PRIMARY KEY,
  bank_account_id INTEGER NOT NULL REFERENCES bank_accounts(id),
  deposit_date TEXT NOT NULL,
  slip_no TEXT,
  amount_h INTEGER NOT NULL,
  note TEXT,
  made_by INTEGER NOT NULL REFERENCES users(id),
  made_at TEXT NOT NULL
);
-- Money Received (moneyin.js): what each provider transferred to our bank, and which bank lines are which provider's money.
CREATE TABLE IF NOT EXISTS card_payouts (
  id INTEGER PRIMARY KEY,
  provider TEXT NOT NULL,                      -- 'HALA': its statement lists the transfers someone made from the balance it holds for us
  paid_at TEXT NOT NULL,                       -- Riyadh time
  ref TEXT NOT NULL DEFAULT '',
  amount_h INTEGER NOT NULL,
  import_id INTEGER REFERENCES card_imports(id),
  UNIQUE (provider, paid_at, ref, amount_h)
);
CREATE TABLE IF NOT EXISTS mr_rules (
  id INTEGER PRIMARY KEY,
  words TEXT NOT NULL,                         -- a bank line whose text has these words is this channel's
  direction TEXT NOT NULL CHECK (direction IN ('CREDIT','DEBIT')),   -- DEBIT: a fee the bank takes out in a line of its own
  channel TEXT NOT NULL CHECK (channel IN ('ANB','HALA','MOYASAR','LOCATE','CASH','NONE')),   -- NONE: not sales money
  created_by INTEGER NOT NULL REFERENCES users(id), created_at TEXT NOT NULL,
  removed_by INTEGER REFERENCES users(id), removed_at TEXT
);
CREATE TABLE IF NOT EXISTS mr_lines (
  line_id INTEGER PRIMARY KEY REFERENCES bank_lines(id),   -- a line placed by hand; it goes before the rules
  channel TEXT NOT NULL CHECK (channel IN ('ANB','HALA','MOYASAR','LOCATE','CASH','NONE')),
  set_by INTEGER NOT NULL REFERENCES users(id), set_at TEXT NOT NULL
);
-- An accountant's look at a till closing: fine, or sent to HR (a cashier who is careless with the till). HR records what it did.
CREATE TABLE IF NOT EXISTS lw_closing_reviews (
  closing_id TEXT PRIMARY KEY REFERENCES lw_closings(closing_id),
  status TEXT NOT NULL CHECK (status IN ('OK','HR')),
  note TEXT,
  reviewed_by INTEGER REFERENCES users(id),
  reviewed_at TEXT NOT NULL,
  hr_action TEXT,                              -- what HR did (a warning…); filled by the HR module, empty until then
  hr_by INTEGER REFERENCES users(id),
  hr_at TEXT
);
-- Delivery drivers (LazyWait): restaurant delivery drivers named in LazyWait orders (NOT the warehouse truck drivers above).
-- No customer or staff columns anywhere: customer names, phones, addresses, notes and cashier names are dropped before storage.
-- Snapshots, their rows, runs, order events, reconciliations and the audit are append-only (triggers refuse UPDATE and DELETE).
CREATE TABLE IF NOT EXISTS dt_branch_names (
  lw_branch TEXT NOT NULL,                     -- LazyWait branch id (names change; the id does not)
  name_en TEXT NOT NULL DEFAULT '', name_ar TEXT NOT NULL DEFAULT '',
  first_seen TEXT NOT NULL, last_seen TEXT NOT NULL,
  PRIMARY KEY (lw_branch, name_en, name_ar)
);
CREATE TABLE IF NOT EXISTS dt_orders (                -- the current state of each order; its history is in dt_order_events
  lw_branch TEXT NOT NULL,
  order_ref TEXT NOT NULL,                     -- opaque LazyWait ref; order_number is not unique
  order_number TEXT,
  created_at TEXT NOT NULL,                    -- UTC ISO, LazyWait's order date (creation time)
  op_date TEXT NOT NULL,                       -- calendar day 00:00-24:00 Asia/Riyadh of created_at
  order_type TEXT,                             -- as typed; digit runs masked (#) when phone-like
  source TEXT, status TEXT NOT NULL CHECK (status IN ('P','O','V','R','U')), fulfillment_status TEXT,
  total_h INTEGER, subtotal_h INTEGER, vat_h INTEGER, discount_h INTEGER, tip_h INTEGER,
  class TEXT NOT NULL CHECK (class IN ('DRV','LWA','LOC','UNK','PCK','OTH')),
  flag TEXT,
  driver TEXT,                                 -- exact name (order type with outer spaces removed), DRV only
  staff_present INTEGER CHECK (staff_present IN (0,1)),   -- was staff on the order (yes/no/empty = not looked up); never the name
  gone INTEGER NOT NULL DEFAULT 0,             -- no longer returned by LazyWait
  first_seen TEXT NOT NULL, last_seen TEXT NOT NULL,
  rules_version TEXT NOT NULL,
  PRIMARY KEY (lw_branch, order_ref),
  CHECK (class = 'DRV' OR driver IS NULL)
);
CREATE INDEX IF NOT EXISTS ix_dto_day ON dt_orders(op_date, lw_branch);
CREATE TABLE IF NOT EXISTS dt_runs (
  id INTEGER PRIMARY KEY,
  op_date TEXT NOT NULL, slot TEXT,
  trigger TEXT NOT NULL CHECK (trigger IN ('schedule','manual','recovery','history','legacy')),
  started_at TEXT NOT NULL, finished_at TEXT NOT NULL, retrieved_at TEXT,
  outcome TEXT NOT NULL CHECK (outcome IN ('success','partial','failed','skipped')),
  error_code TEXT,
  branches_ok TEXT NOT NULL DEFAULT '[]', branches_failed TEXT NOT NULL DEFAULT '[]',
  requests INTEGER, orders INTEGER,
  remarks TEXT,                                -- what the collector noted (never order data)
  created_by INTEGER REFERENCES users(id)
);
CREATE INDEX IF NOT EXISTS ix_dtr_day ON dt_runs(op_date);
CREATE TABLE IF NOT EXISTS dt_order_events (
  id INTEGER PRIMARY KEY,
  lw_branch TEXT NOT NULL, order_ref TEXT NOT NULL, op_date TEXT NOT NULL,
  run_id INTEGER NOT NULL REFERENCES dt_runs(id),
  kind TEXT NOT NULL CHECK (kind IN ('new','late','status','reassigned','class','gone')),
  old_value TEXT, new_value TEXT,
  at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS ix_dte_day ON dt_order_events(op_date, lw_branch);
CREATE TABLE IF NOT EXISTS dt_snapshots (
  id INTEGER PRIMARY KEY,
  snap_key TEXT NOT NULL UNIQUE,               -- <op_date>/<HHMM>, then _r2, _r3 … for later attempts
  op_date TEXT NOT NULL, slot TEXT NOT NULL,
  run_id INTEGER NOT NULL REFERENCES dt_runs(id),
  kind TEXT NOT NULL CHECK (kind IN ('live','late','manual','recovered')),
  status TEXT NOT NULL CHECK (status IN ('success','partial')),
  origin TEXT NOT NULL DEFAULT 'connector' CHECK (origin IN ('connector','legacy')),
  retrieved_at TEXT NOT NULL, cutoff TEXT NOT NULL,
  final INTEGER NOT NULL DEFAULT 0,            -- the 01:00 slot, success, cutoff = end of day
  branches_ok TEXT NOT NULL, branches_failed TEXT NOT NULL DEFAULT '[]',
  rules_version TEXT NOT NULL,
  after_cutoff INTEGER NOT NULL DEFAULT 0,     -- orders made after the cutoff but before retrieval (counted, never mixed in)
  dispatch_branches TEXT                       -- JSON branch ids whose LazyWait dispatch figures were read; empty = not read
);
CREATE INDEX IF NOT EXISTS ix_dts_day ON dt_snapshots(op_date, slot);
CREATE TABLE IF NOT EXISTS dt_snap_branch (   -- orders by class × status, per branch, as of the snapshot
  snapshot_id INTEGER NOT NULL REFERENCES dt_snapshots(id),
  lw_branch TEXT NOT NULL, class TEXT NOT NULL, status TEXT NOT NULL, n INTEGER NOT NULL,
  PRIMARY KEY (snapshot_id, lw_branch, class, status)
);
CREATE TABLE IF NOT EXISTS dt_snap_driver (   -- per (branch, exact driver name)
  snapshot_id INTEGER NOT NULL REFERENCES dt_snapshots(id),
  lw_branch TEXT NOT NULL, driver TEXT NOT NULL,
  p INTEGER NOT NULL, o INTEGER NOT NULL, v INTEGER NOT NULL, r INTEGER NOT NULL,
  origin TEXT,                                 -- JSON {source: assigned orders}
  PRIMARY KEY (snapshot_id, lw_branch, driver)
);
CREATE TABLE IF NOT EXISTS dt_snap_dispatch ( -- LazyWait driver-module deliveries per (branch, driver id), as of the retrieval (decision D1)
  snapshot_id INTEGER NOT NULL REFERENCES dt_snapshots(id),
  lw_branch TEXT NOT NULL, driver_id TEXT NOT NULL,
  driver_name TEXT,                            -- as LazyWait shows it at that moment; the id is the key
  deliveries INTEGER NOT NULL, delivered INTEGER NOT NULL, canceled INTEGER NOT NULL,
  PRIMARY KEY (snapshot_id, lw_branch, driver_id)
);
CREATE TABLE IF NOT EXISTS dt_recon (          -- a day's figures checked against LazyWait's channel sales or the legacy tracker
  id INTEGER PRIMARY KEY,
  op_date TEXT NOT NULL, lw_branch TEXT,
  against TEXT NOT NULL CHECK (against IN ('channel_sales','legacy')),
  ok INTEGER NOT NULL, detail TEXT NOT NULL,   -- JSON list of differences
  checked_at TEXT NOT NULL, run_id INTEGER REFERENCES dt_runs(id)
);
CREATE TABLE IF NOT EXISTS dt_audit (
  id INTEGER PRIMARY KEY, at TEXT NOT NULL, user_id INTEGER REFERENCES users(id), what TEXT NOT NULL, detail TEXT
);
CREATE TRIGGER IF NOT EXISTS dt_runs_no_update BEFORE UPDATE ON dt_runs BEGIN SELECT RAISE(ABORT, 'Driver tracker history is append-only'); END;
CREATE TRIGGER IF NOT EXISTS dt_runs_no_delete BEFORE DELETE ON dt_runs BEGIN SELECT RAISE(ABORT, 'Driver tracker history is append-only'); END;
CREATE TRIGGER IF NOT EXISTS dt_events_no_update BEFORE UPDATE ON dt_order_events BEGIN SELECT RAISE(ABORT, 'Driver tracker history is append-only'); END;
CREATE TRIGGER IF NOT EXISTS dt_events_no_delete BEFORE DELETE ON dt_order_events BEGIN SELECT RAISE(ABORT, 'Driver tracker history is append-only'); END;
CREATE TRIGGER IF NOT EXISTS dt_snaps_no_update BEFORE UPDATE ON dt_snapshots BEGIN SELECT RAISE(ABORT, 'Driver tracker history is append-only'); END;
CREATE TRIGGER IF NOT EXISTS dt_snaps_no_delete BEFORE DELETE ON dt_snapshots BEGIN SELECT RAISE(ABORT, 'Driver tracker history is append-only'); END;
CREATE TRIGGER IF NOT EXISTS dt_sb_no_update BEFORE UPDATE ON dt_snap_branch BEGIN SELECT RAISE(ABORT, 'Driver tracker history is append-only'); END;
CREATE TRIGGER IF NOT EXISTS dt_sb_no_delete BEFORE DELETE ON dt_snap_branch BEGIN SELECT RAISE(ABORT, 'Driver tracker history is append-only'); END;
CREATE TRIGGER IF NOT EXISTS dt_sd_no_update BEFORE UPDATE ON dt_snap_driver BEGIN SELECT RAISE(ABORT, 'Driver tracker history is append-only'); END;
CREATE TRIGGER IF NOT EXISTS dt_sd_no_delete BEFORE DELETE ON dt_snap_driver BEGIN SELECT RAISE(ABORT, 'Driver tracker history is append-only'); END;
CREATE TRIGGER IF NOT EXISTS dt_sx_no_update BEFORE UPDATE ON dt_snap_dispatch BEGIN SELECT RAISE(ABORT, 'Driver tracker history is append-only'); END;
CREATE TRIGGER IF NOT EXISTS dt_sx_no_delete BEFORE DELETE ON dt_snap_dispatch BEGIN SELECT RAISE(ABORT, 'Driver tracker history is append-only'); END;
CREATE TRIGGER IF NOT EXISTS dt_sx_only_new BEFORE INSERT ON dt_snap_dispatch WHEN NEW.snapshot_id <> (SELECT MAX(id) FROM dt_snapshots)
  BEGIN SELECT RAISE(ABORT, 'Driver tracker history is append-only'); END;
CREATE TRIGGER IF NOT EXISTS dt_recon_no_update BEFORE UPDATE ON dt_recon BEGIN SELECT RAISE(ABORT, 'Driver tracker history is append-only'); END;
CREATE TRIGGER IF NOT EXISTS dt_recon_no_delete BEFORE DELETE ON dt_recon BEGIN SELECT RAISE(ABORT, 'Driver tracker history is append-only'); END;
CREATE TRIGGER IF NOT EXISTS dt_audit_no_update BEFORE UPDATE ON dt_audit BEGIN SELECT RAISE(ABORT, 'Driver tracker history is append-only'); END;
CREATE TRIGGER IF NOT EXISTS dt_audit_no_delete BEFORE DELETE ON dt_audit BEGIN SELECT RAISE(ABORT, 'Driver tracker history is append-only'); END;
-- A snapshot's rows can only be added while its own run is being written (same transaction); later additions are refused.
CREATE TRIGGER IF NOT EXISTS dt_sb_only_new BEFORE INSERT ON dt_snap_branch WHEN NEW.snapshot_id <> (SELECT MAX(id) FROM dt_snapshots)
  BEGIN SELECT RAISE(ABORT, 'Driver tracker history is append-only'); END;
CREATE TRIGGER IF NOT EXISTS dt_sd_only_new BEFORE INSERT ON dt_snap_driver WHEN NEW.snapshot_id <> (SELECT MAX(id) FROM dt_snapshots)
  BEGIN SELECT RAISE(ABORT, 'Driver tracker history is append-only'); END;
-- Instagram marketing (src/instagram.js): the post plan, comments waiting for a reply, weekly checks and branch details
-- for the branches post. A post goes out by itself only when a person gave it a time (ig_publish, src/igpublish.js).
CREATE TABLE IF NOT EXISTS ig_posts (
  id INTEGER PRIMARY KEY,
  plan_day TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('PHOTO','CAROUSEL','REEL','STORY')),
  theme TEXT NOT NULL CHECK (theme IN ('OFFER','QUIZ','PRODUCT','BRAND','BRANCHES','OCCASION','OTHER')),
  title TEXT NOT NULL,
  caption_ar TEXT,
  caption_en TEXT,
  hashtags TEXT,
  visual_brief TEXT,
  status TEXT NOT NULL DEFAULT 'PLANNED' CHECK (status IN ('PLANNED','READY','POSTED','SKIPPED')),
  post_url TEXT,
  posted_at TEXT,
  likes INTEGER,
  comments INTEGER,
  views INTEGER,
  notes TEXT,
  source TEXT,
  created_by INTEGER REFERENCES users(id),
  created_at TEXT NOT NULL,
  updated_at TEXT
);
CREATE INDEX IF NOT EXISTS ix_ig_posts_day ON ig_posts(plan_day);
CREATE TABLE IF NOT EXISTS ig_post_files (       -- the pictures and videos of a post, kept in the file storage (src/igpublish.js)
  id INTEGER PRIMARY KEY,
  post_id INTEGER NOT NULL REFERENCES ig_posts(id),
  sort INTEGER NOT NULL DEFAULT 1,
  kind TEXT NOT NULL CHECK (kind IN ('IMAGE','VIDEO')),
  mime TEXT NOT NULL,
  size INTEGER NOT NULL,
  width INTEGER,
  height INTEGER,
  seconds INTEGER,
  file_key TEXT NOT NULL UNIQUE,
  parts INTEGER NOT NULL,
  parts_done INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'UPLOADING' CHECK (status IN ('UPLOADING','READY','REMOVED')),
  created_by INTEGER REFERENCES users(id),
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS ix_ig_post_files_post ON ig_post_files(post_id, status);
CREATE TABLE IF NOT EXISTS ig_publish (          -- a post that a person gave a time: how far its publishing is
  post_id INTEGER PRIMARY KEY REFERENCES ig_posts(id),
  account_id INTEGER NOT NULL REFERENCES social_accounts(id),
  publish_at TEXT NOT NULL,
  english INTEGER NOT NULL DEFAULT 0,            -- 1: the English caption goes under the Arabic one
  state TEXT NOT NULL DEFAULT 'SCHEDULED' CHECK (state IN ('SCHEDULED','PREPARING','READY','PUBLISHING','DONE','FAILED')),
  next_at TEXT NOT NULL,                         -- when it is looked at next
  claim TEXT,                                    -- the server that is working on it
  tries INTEGER NOT NULL DEFAULT 0,
  children TEXT,
  container_id TEXT,
  made_at TEXT,
  sent_at TEXT,
  media_id TEXT,
  error TEXT,
  scheduled_by INTEGER REFERENCES users(id),
  scheduled_at TEXT NOT NULL,
  done_at TEXT
);
CREATE INDEX IF NOT EXISTS ix_ig_publish_next ON ig_publish(state, next_at);
CREATE TABLE IF NOT EXISTS ig_comments (
  id INTEGER PRIMARY KEY,
  post_url TEXT,
  author TEXT,
  comment_text TEXT NOT NULL,
  comment_day TEXT,
  channel TEXT NOT NULL DEFAULT 'INSTAGRAM' CHECK (channel IN ('INSTAGRAM','GOOGLE','DELIVERY_APP','CALL','WHATSAPP','OTHER')),
  topic TEXT NOT NULL CHECK (topic IN ('OFFER','DELIVERY','QUALITY','SLOW','PHONE','STAFF','NEW_BRANCH','MENU','QUESTION','PRAISE','SPAM','OTHER')),
  branch_id INTEGER REFERENCES branches(id),
  reply_draft TEXT,
  status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN','REPLIED','DM','HIDDEN','NO_REPLY')),
  handled_by INTEGER REFERENCES users(id),
  handled_at TEXT,
  source TEXT,
  created_by INTEGER REFERENCES users(id),
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS ix_ig_comments_status ON ig_comments(status);
CREATE TABLE IF NOT EXISTS ig_checks (
  id INTEGER PRIMARY KEY,
  week_start TEXT NOT NULL UNIQUE,
  followers INTEGER,
  posts_in_week INTEGER,
  summary TEXT,
  urgent TEXT,
  created_by INTEGER REFERENCES users(id),
  created_at TEXT NOT NULL,
  updated_at TEXT
);
CREATE TABLE IF NOT EXISTS ig_branch_info (
  branch_id INTEGER PRIMARY KEY REFERENCES branches(id),
  name_ar TEXT,
  area TEXT,
  hours TEXT,
  delivery_apps TEXT,
  map_url TEXT,
  show_in_post INTEGER NOT NULL DEFAULT 1,
  updated_by INTEGER REFERENCES users(id),
  updated_at TEXT
);
CREATE INDEX IF NOT EXISTS ix_ig_comments_channel ON ig_comments(channel, comment_day);
CREATE TABLE IF NOT EXISTS complaint_cases (     -- the follow-up of one complaint (a row of ig_comments with a complaint subject): owner, deadline, what the customer was given
  id INTEGER PRIMARY KEY,
  comment_id INTEGER NOT NULL UNIQUE REFERENCES ig_comments(id),
  owner_id INTEGER REFERENCES users(id),
  due_day TEXT,
  order_ref TEXT,
  customer_phone TEXT,
  fault TEXT NOT NULL DEFAULT 'UNKNOWN' CHECK (fault IN ('UNKNOWN','BRANCH','NOT_BRANCH')),
  comp_kind TEXT NOT NULL DEFAULT 'NONE' CHECK (comp_kind IN ('NONE','REFUND','REPLACEMENT','FREE_ITEM','VOUCHER','OTHER')),
  comp_cost_h INTEGER NOT NULL DEFAULT 0,
  comp_note TEXT,
  branch_note TEXT,
  branch_note_by INTEGER REFERENCES users(id),
  branch_note_at TEXT,
  state TEXT NOT NULL DEFAULT 'OPEN' CHECK (state IN ('OPEN','SETTLED')),
  outcome TEXT,
  settled_by INTEGER REFERENCES users(id),
  settled_at TEXT,
  created_by INTEGER REFERENCES users(id),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS ix_complaint_cases_state ON complaint_cases(state, due_day);
CREATE TABLE IF NOT EXISTS mkt_offers (            -- an offer marketing ran, to compare sales before and during it (LazyWait branch ids)
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  start_day TEXT NOT NULL,
  end_day TEXT NOT NULL,
  lw_branches TEXT,                                -- JSON list of LazyWait branch ids; empty = every branch
  code TEXT,
  notes TEXT,
  created_by INTEGER REFERENCES users(id),
  created_at TEXT NOT NULL,
  updated_at TEXT
);
CREATE TABLE IF NOT EXISTS mkt_links (             -- short links (src/links.js): /go/<code> opens the target; never deleted, because the code may be printed
  id INTEGER PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,                       -- small letters, digits and dashes; never changes
  name TEXT NOT NULL,                              -- what the link is for (staff only)
  target TEXT NOT NULL,                            -- https address, or /info/<subject>
  last_day TEXT,                                   -- after this day it opens the link page
  offer_id INTEGER REFERENCES mkt_offers(id),      -- the offer it was made for: its visits show in the Offer check
  active INTEGER NOT NULL DEFAULT 1,
  on_page INTEGER NOT NULL DEFAULT 0,              -- 1 = shown on the public link page, /links
  title_ar TEXT,
  title_en TEXT,
  place INTEGER,                                   -- order on the link page, 1 = first
  created_by INTEGER REFERENCES users(id),
  created_at TEXT NOT NULL,
  updated_by INTEGER REFERENCES users(id),
  updated_at TEXT
);
CREATE TABLE IF NOT EXISTS mkt_link_days (         -- visits per link and day; nothing about the visitor
  link_id INTEGER NOT NULL,                        -- mkt_links.id, or 0 for the link page
  day TEXT NOT NULL,                               -- Riyadh date
  visits INTEGER NOT NULL DEFAULT 0,
  scans INTEGER NOT NULL DEFAULT 0,                -- of the visits, those from the QR code
  PRIMARY KEY (link_id, day)
);
CREATE INDEX IF NOT EXISTS ix_mkt_link_days_day ON mkt_link_days(day);
-- Branch POS (iPad tills inside the WMS app). Money in halalas (_h). Each iPad is a terminal of one branch with its own till
-- letter; it sells offline and sends its shifts and orders later, each identified by the uuid the iPad gave it, so a batch
-- sent twice is stored once. Orders and shifts are never deleted; an order only moves from PAID to VOIDED or REFUNDED.
CREATE TABLE IF NOT EXISTS pos_terminals (
  id INTEGER PRIMARY KEY,
  branch_id INTEGER NOT NULL REFERENCES branches(id),
  name TEXT NOT NULL,
  letter TEXT NOT NULL,                        -- the till letter at the start of each invoice number (A, B…)
  training INTEGER NOT NULL DEFAULT 0,         -- a training till: its sales are kept apart and never counted as sales
  active INTEGER NOT NULL DEFAULT 1,
  pair_code_hash TEXT,                         -- one-time code typed on the iPad to link it; cleared once used
  pair_expires_at TEXT,
  key_hash TEXT UNIQUE,                        -- the iPad's own secret, sent with every sync (only its hash is kept)
  paired_at TEXT, paired_by INTEGER REFERENCES users(id),
  last_seen_at TEXT,
  created_by INTEGER REFERENCES users(id), created_at TEXT NOT NULL,
  UNIQUE (branch_id, letter)
);
-- The cashiers who sell on a branch's tills. A cashier signs in on the iPad by tapping their name and typing a 4-digit PIN.
-- The PIN is checked on the iPad itself (it must work offline), so the iPad gets the salt and hash; the hash is
-- sha256(salt + ':' + PIN). Only a linked till signed in with its branch login receives them.
CREATE TABLE IF NOT EXISTS pos_cashiers (
  id INTEGER PRIMARY KEY,
  branch_id INTEGER NOT NULL REFERENCES branches(id),
  name TEXT NOT NULL,
  pin_salt TEXT NOT NULL,
  pin_hash TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1,
  pin_set_at TEXT NOT NULL, pin_set_by INTEGER REFERENCES users(id),
  created_by INTEGER REFERENCES users(id), created_at TEXT NOT NULL,
  UNIQUE (branch_id, name)
);
-- A shift belongs to the cashier who opened it, not to one iPad: the cashier may sell on several tills of the branch, and
-- the cash stays theirs (terminal_id is where it was opened). It is closed with a blind count.
CREATE TABLE IF NOT EXISTS pos_shifts (
  id INTEGER PRIMARY KEY,
  uuid TEXT NOT NULL UNIQUE,
  terminal_id INTEGER NOT NULL REFERENCES pos_terminals(id),
  branch_id INTEGER NOT NULL REFERENCES branches(id),
  cashier_id INTEGER NOT NULL REFERENCES pos_cashiers(id),          -- the cashier whose shift it is
  training INTEGER NOT NULL DEFAULT 0,         -- opened on a training till: practice only, kept apart from real shifts
  closed_cashier_id INTEGER REFERENCES pos_cashiers(id),
  opened_by INTEGER REFERENCES users(id), opened_at TEXT NOT NULL,
  opening_cash_h INTEGER NOT NULL DEFAULT 0,
  closed_by INTEGER REFERENCES users(id), closed_at TEXT,
  cash_counted_h INTEGER,                      -- what the cashier counted at closing; the expected cash is worked out from the orders
  note TEXT,
  received_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS pos_orders (
  id INTEGER PRIMARY KEY,
  uuid TEXT NOT NULL UNIQUE,
  terminal_id INTEGER NOT NULL REFERENCES pos_terminals(id),
  branch_id INTEGER NOT NULL REFERENCES branches(id),
  shift_uuid TEXT,
  seq INTEGER NOT NULL,                        -- counts up on each iPad; the receipt number is letter + seq
  order_no TEXT NOT NULL,
  order_type TEXT NOT NULL CHECK (order_type IN ('PICKUP','DINE_IN','DELIVERY','CALL_CENTER','APP','AGGREGATOR')),
  status TEXT NOT NULL CHECK (status IN ('PAID','VOIDED','REFUNDED')),
  training INTEGER NOT NULL DEFAULT 0,         -- sold on a training till
  created_at TEXT NOT NULL, created_by INTEGER REFERENCES users(id),
  cashier_id INTEGER NOT NULL REFERENCES pos_cashiers(id),          -- the cashier signed in on the iPad
  status_cashier_id INTEGER REFERENCES pos_cashiers(id),            -- the cashier who voided or refunded it
  customer_name TEXT, customer_phone TEXT, note TEXT,
  subtotal_h INTEGER NOT NULL,                 -- lines, VAT included (menu prices include VAT)
  discount_h INTEGER NOT NULL DEFAULT 0,
  total_h INTEGER NOT NULL,                    -- subtotal less discount, VAT included
  vat_h INTEGER NOT NULL,                      -- the VAT inside total_h (15/115)
  status_at TEXT, status_by INTEGER REFERENCES users(id), status_reason TEXT,
  received_at TEXT NOT NULL,
  UNIQUE (terminal_id, seq)
);
CREATE INDEX IF NOT EXISTS ix_pos_orders_branch ON pos_orders(branch_id, created_at);
-- ZATCA e-invoicing for the tills (stage 4, see poszatca.js). The company's tax details printed on every invoice.
CREATE TABLE IF NOT EXISTS pos_zatca_settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  env TEXT NOT NULL DEFAULT 'sandbox',           -- ZATCA environment: sandbox or simulation while the POS is a test system, then production
  vat_number TEXT NOT NULL, crn TEXT NOT NULL, name TEXT NOT NULL,
  street TEXT NOT NULL, building TEXT NOT NULL, district TEXT NOT NULL, city TEXT NOT NULL, postal_code TEXT NOT NULL,
  industry TEXT NOT NULL DEFAULT 'Restaurant',
  updated_by INTEGER REFERENCES users(id), updated_at TEXT NOT NULL
);
-- Each till is its own ZATCA invoicing unit. ZATCA's login for it (token and secret) stays here, the secret sealed;
-- the signing key stays on the iPad.
CREATE TABLE IF NOT EXISTS pos_zatca_units (
  terminal_id INTEGER PRIMARY KEY REFERENCES pos_terminals(id),
  env TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('NONE','COMPLIANCE','READY')),
  compliance_token TEXT, compliance_secret TEXT, request_id TEXT,
  token TEXT, secret TEXT, cert TEXT,          -- the unit's certificate (production CSID)
  onboarded_at TEXT, updated_at TEXT NOT NULL
);
-- The signed invoices and credit notes the tills send, and ZATCA's answer when reported.
CREATE TABLE IF NOT EXISTS pos_invoices (
  id INTEGER PRIMARY KEY,
  uuid TEXT NOT NULL UNIQUE,
  terminal_id INTEGER NOT NULL REFERENCES pos_terminals(id),
  branch_id INTEGER NOT NULL REFERENCES branches(id),
  order_uuid TEXT,
  kind TEXT NOT NULL CHECK (kind IN ('INVOICE','CREDIT')),
  number TEXT, icv INTEGER NOT NULL, hash TEXT NOT NULL, xml TEXT NOT NULL, env TEXT,
  status TEXT NOT NULL CHECK (status IN ('PENDING','REPORTED','WARNING','REJECTED','FAILED','TRAINING')),
  tries INTEGER NOT NULL DEFAULT 0, next_try_at TEXT, result TEXT,
  received_at TEXT NOT NULL, reported_at TEXT,
  UNIQUE (terminal_id, icv)
);
CREATE INDEX IF NOT EXISTS ix_pos_invoices_status ON pos_invoices(status, terminal_id, icv);
-- ZATCA: an issued invoice is never changed; a mistake is put right with a credit note (never deleted either: keepschema.js).
CREATE TRIGGER IF NOT EXISTS posinv_no_change BEFORE UPDATE ON pos_invoices
WHEN NEW.uuid <> OLD.uuid OR NEW.terminal_id <> OLD.terminal_id OR NEW.kind <> OLD.kind OR NEW.icv <> OLD.icv OR NEW.hash <> OLD.hash OR NEW.xml <> OLD.xml
BEGIN SELECT RAISE(ABORT, 'e-invoices are never changed'); END;
-- Full tax invoices (to companies), cleared by ZATCA: the ERP's own invoicing unit and every document it signed (src/einvoice.js).
CREATE TABLE IF NOT EXISTS zatca_company_unit (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  env TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('NONE','READY')),
  private_key TEXT, token TEXT, secret TEXT, cert TEXT,   -- the key and ZATCA's secret are sealed
  linked_by INTEGER REFERENCES users(id), linked_at TEXT, updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS zatca_docs (
  id INTEGER PRIMARY KEY,
  uuid TEXT NOT NULL UNIQUE,
  source TEXT NOT NULL CHECK (source IN ('CUST','TILL')), source_id INTEGER NOT NULL,   -- CUST: cust_invoices, TILL: a sale of the branch tills
  kind TEXT NOT NULL CHECK (kind IN ('INVOICE','CREDIT')),
  number TEXT NOT NULL, env TEXT NOT NULL, icv INTEGER NOT NULL, hash TEXT NOT NULL, xml TEXT NOT NULL,
  data TEXT NOT NULL,                          -- what the invoice says (JSON), to print it
  cleared_xml TEXT, qr TEXT,                   -- as ZATCA stamped it
  status TEXT NOT NULL CHECK (status IN ('PENDING','CLEARED','WARNING','REJECTED')),
  tries INTEGER NOT NULL DEFAULT 0, next_try_at TEXT, result TEXT,
  issued_at TEXT NOT NULL, cleared_at TEXT,
  replaced_by TEXT,                            -- the document sent in its place after ZATCA refused it
  created_by INTEGER NOT NULL REFERENCES users(id),
  UNIQUE (env, icv)
);
CREATE INDEX IF NOT EXISTS ix_zatca_docs_source ON zatca_docs(source, source_id);
CREATE INDEX IF NOT EXISTS ix_zatca_docs_status ON zatca_docs(status, env);
CREATE TRIGGER IF NOT EXISTS zatcadoc_no_change BEFORE UPDATE ON zatca_docs
WHEN NEW.uuid <> OLD.uuid OR NEW.source <> OLD.source OR NEW.source_id <> OLD.source_id OR NEW.number <> OLD.number OR NEW.env <> OLD.env OR NEW.icv <> OLD.icv OR NEW.hash <> OLD.hash OR NEW.xml <> OLD.xml OR NEW.data <> OLD.data
BEGIN SELECT RAISE(ABORT, 'e-invoices are never changed'); END;
-- The full tax invoices of till sales to companies (src/tilltax.js): what is due, one row for the invoice of the sale and one for each
-- credit note (its void, a refund). The signed documents are in zatca_docs, source TILL.
CREATE TABLE IF NOT EXISTS pos_tax_docs (
  id INTEGER PRIMARY KEY,
  order_id INTEGER NOT NULL REFERENCES pos_orders(id),
  refund_id INTEGER REFERENCES pos_refunds(id),  -- a credit note of a refund; none: of the whole sale
  kind TEXT NOT NULL CHECK (kind IN ('INVOICE','CREDIT')),
  number TEXT NOT NULL UNIQUE,
  env TEXT NOT NULL,                             -- the ZATCA environment chosen when the sale was made: it is never sent to another one
  problem TEXT,                                  -- the buyer's details that are missing
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS ix_pos_tax_docs_order ON pos_tax_docs(order_id);
CREATE TABLE IF NOT EXISTS pos_order_lines (
  id INTEGER PRIMARY KEY,
  order_id INTEGER NOT NULL REFERENCES pos_orders(id),
  seq INTEGER NOT NULL,
  menu_item_id TEXT, price_id TEXT,            -- LazyWait menu ids while the menu comes from LazyWait
  name_en TEXT, name_ar TEXT, size TEXT,
  qty INTEGER NOT NULL CHECK (qty > 0),
  unit_price_h INTEGER NOT NULL,
  addons TEXT,                                 -- JSON [{name, price_h}]
  total_h INTEGER NOT NULL,
  UNIQUE (order_id, seq)
);
-- Stage 5: the extras a cashier can add to an item (add-on groups) and the discounts a cashier can give, both kept in the
-- office (Branch POS) and first filled from LazyWait. Prices and fixed amounts in halalas, VAT included.
CREATE TABLE IF NOT EXISTS pos_addon_groups (
  id INTEGER PRIMARY KEY,
  name_en TEXT NOT NULL, name_ar TEXT,
  min_pick INTEGER NOT NULL DEFAULT 0,         -- the cashier must pick at least this many (0 = optional)
  max_pick INTEGER NOT NULL DEFAULT 0,         -- and at most this many (0 = no limit)
  active INTEGER NOT NULL DEFAULT 1,
  lw_key TEXT UNIQUE,                          -- filled from LazyWait: the add-on names it was made from, so a second fill adds nothing twice
  created_by INTEGER REFERENCES users(id), created_at TEXT NOT NULL, updated_by INTEGER REFERENCES users(id), updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS pos_addons (
  id INTEGER PRIMARY KEY,
  group_id INTEGER NOT NULL REFERENCES pos_addon_groups(id),
  name_en TEXT NOT NULL, name_ar TEXT,
  price_h INTEGER NOT NULL DEFAULT 0 CHECK (price_h >= 0),
  sort INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1,
  UNIQUE (group_id, name_en)
);
-- which menu items (LazyWait menu ids) offer which add-on groups
CREATE TABLE IF NOT EXISTS pos_item_addon_groups (
  menu_item_id TEXT NOT NULL,
  group_id INTEGER NOT NULL REFERENCES pos_addon_groups(id),
  sort INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (menu_item_id, group_id)
);
CREATE TABLE IF NOT EXISTS pos_discounts (
  id INTEGER PRIMARY KEY,
  name_en TEXT NOT NULL, name_ar TEXT,
  kind TEXT NOT NULL CHECK (kind IN ('PERCENT','AMOUNT')),
  percent_bp INTEGER CHECK (percent_bp IS NULL OR (percent_bp > 0 AND percent_bp <= 10000)),   -- 1500 = 15%
  amount_h INTEGER CHECK (amount_h IS NULL OR amount_h > 0),                                    -- VAT included
  min_spend_h INTEGER NOT NULL DEFAULT 0,      -- the order (VAT included) must reach this before the discount can be given
  valid_from TEXT, valid_to TEXT,              -- Riyadh days, either may be empty
  branch_ids TEXT,                             -- JSON array of our branch ids; empty = every branch
  active INTEGER NOT NULL DEFAULT 1,
  lw_id TEXT UNIQUE,                           -- filled from this LazyWait discount
  created_by INTEGER REFERENCES users(id), created_at TEXT NOT NULL, updated_by INTEGER REFERENCES users(id), updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS pos_payments (
  id INTEGER PRIMARY KEY,
  order_id INTEGER NOT NULL REFERENCES pos_orders(id),
  seq INTEGER NOT NULL,
  method TEXT NOT NULL CHECK (method IN ('CASH','CARD','OTHER')),
  brand TEXT,                                  -- Mada, Visa… for a card; the name for other
  amount_h INTEGER NOT NULL,
  reference TEXT,
  UNIQUE (order_id, seq)
);
CREATE TRIGGER IF NOT EXISTS pos_orders_no_delete BEFORE DELETE ON pos_orders BEGIN SELECT RAISE(ABORT, 'POS sales are never deleted'); END;
CREATE TRIGGER IF NOT EXISTS pos_lines_no_delete BEFORE DELETE ON pos_order_lines BEGIN SELECT RAISE(ABORT, 'POS sales are never deleted'); END;
CREATE TRIGGER IF NOT EXISTS pos_payments_no_delete BEFORE DELETE ON pos_payments BEGIN SELECT RAISE(ABORT, 'POS sales are never deleted'); END;
CREATE TRIGGER IF NOT EXISTS pos_shifts_no_delete BEFORE DELETE ON pos_shifts BEGIN SELECT RAISE(ABORT, 'POS sales are never deleted'); END;
-- Stage 6: refunds. A cashier gives back the whole sale or chosen items (and quantities) on the same business day; the
-- money goes back the way it was paid. Each refund is its own ZATCA credit note on the till; the sale itself stays PAID.
CREATE TABLE IF NOT EXISTS pos_refunds (
  id INTEGER PRIMARY KEY,
  uuid TEXT NOT NULL UNIQUE,
  order_id INTEGER NOT NULL REFERENCES pos_orders(id),
  terminal_id INTEGER NOT NULL REFERENCES pos_terminals(id),   -- the till that gave the refund
  branch_id INTEGER NOT NULL REFERENCES branches(id),
  shift_uuid TEXT,                             -- the refunding cashier's shift: cash refunds come out of its drawer
  number TEXT NOT NULL,                        -- as on the refund slip and the credit note, e.g. A12-R1
  cashier_id INTEGER NOT NULL REFERENCES pos_cashiers(id),
  training INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  reason TEXT NOT NULL,
  gross_h INTEGER NOT NULL,                    -- the items given back at their prices (VAT included)
  amount_h INTEGER NOT NULL,                   -- what the customer got back: gross less its share of the sale's discount
  vat_h INTEGER NOT NULL,                      -- the VAT inside amount_h
  created_by INTEGER REFERENCES users(id),
  received_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS ix_pos_refunds_order ON pos_refunds(order_id);
CREATE INDEX IF NOT EXISTS ix_pos_refunds_time ON pos_refunds(created_at);
CREATE TABLE IF NOT EXISTS pos_refund_lines (
  id INTEGER PRIMARY KEY,
  refund_id INTEGER NOT NULL REFERENCES pos_refunds(id),
  order_line_id INTEGER NOT NULL REFERENCES pos_order_lines(id),
  qty INTEGER NOT NULL CHECK (qty > 0),
  UNIQUE (refund_id, order_line_id)
);
CREATE TABLE IF NOT EXISTS pos_refund_payments (
  id INTEGER PRIMARY KEY,
  refund_id INTEGER NOT NULL REFERENCES pos_refunds(id),
  method TEXT NOT NULL CHECK (method IN ('CASH','CARD','OTHER')),
  amount_h INTEGER NOT NULL CHECK (amount_h > 0),
  UNIQUE (refund_id, method)
);
CREATE TRIGGER IF NOT EXISTS pos_refunds_no_delete BEFORE DELETE ON pos_refunds BEGIN SELECT RAISE(ABORT, 'POS sales are never deleted'); END;
CREATE TRIGGER IF NOT EXISTS pos_refund_lines_no_delete BEFORE DELETE ON pos_refund_lines BEGIN SELECT RAISE(ABORT, 'POS sales are never deleted'); END;
CREATE TRIGGER IF NOT EXISTS pos_refund_payments_no_delete BEFORE DELETE ON pos_refund_payments BEGIN SELECT RAISE(ABORT, 'POS sales are never deleted'); END;
-- Claude (AI): every call to the Claude API, with its tokens and cost in millionths of a dollar (src/ai.js)
CREATE TABLE IF NOT EXISTS ai_usage (
  id INTEGER PRIMARY KEY,
  at TEXT NOT NULL,
  feature TEXT NOT NULL,
  user_id INTEGER REFERENCES users(id),
  model TEXT NOT NULL,
  input_tokens INTEGER NOT NULL DEFAULT 0,
  output_tokens INTEGER NOT NULL DEFAULT 0,
  cost_micro INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL CHECK (status IN ('OK','ERROR')),
  error TEXT
);
CREATE INDEX IF NOT EXISTS ix_ai_usage_at ON ai_usage(at);
-- The daily business brief written by Claude, one per business day (src/aibrief.js)
CREATE TABLE IF NOT EXISTS ai_briefs (
  biz_date TEXT PRIMARY KEY,
  status TEXT NOT NULL CHECK (status IN ('RUNNING','DONE','FAILED')),
  tries INTEGER NOT NULL DEFAULT 0,
  content TEXT,
  facts TEXT,
  model TEXT,
  cost_micro INTEGER,
  error TEXT,
  by_user INTEGER REFERENCES users(id),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
-- Menu screens (src/menuscreens.js): the TV screens in each branch that show the menu. Marketing uploads pictures and
-- videos, puts them in playlists and chooses what each screen plays and when. Each screen signs in with its own SCREEN login.
-- A file is kept in parts of at most 3 MB (file_store rows on Postgres), so every part fits in one request on Vercel.
CREATE TABLE IF NOT EXISTS ms_media (
  id INTEGER PRIMARY KEY,
  title TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('IMAGE','VIDEO')),
  mime TEXT NOT NULL,
  size INTEGER NOT NULL CHECK (size > 0),
  parts INTEGER NOT NULL CHECK (parts > 0),
  parts_done INTEGER NOT NULL DEFAULT 0,
  file_key TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'UPLOADING' CHECK (status IN ('UPLOADING','READY','REMOVED')),
  created_by INTEGER REFERENCES users(id),
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS ms_playlists (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1,
  created_by INTEGER REFERENCES users(id),
  created_at TEXT NOT NULL,
  updated_at TEXT
);
CREATE TABLE IF NOT EXISTS ms_playlist_items (
  id INTEGER PRIMARY KEY,
  playlist_id INTEGER NOT NULL REFERENCES ms_playlists(id),
  media_id INTEGER NOT NULL REFERENCES ms_media(id),
  position INTEGER NOT NULL,
  seconds INTEGER NOT NULL DEFAULT 10 CHECK (seconds BETWEEN 3 AND 3600)
);
CREATE INDEX IF NOT EXISTS ix_ms_playlist_items ON ms_playlist_items(playlist_id, position);
CREATE TABLE IF NOT EXISTS ms_screens (
  id INTEGER PRIMARY KEY,
  branch_id INTEGER NOT NULL REFERENCES branches(id),
  slot INTEGER NOT NULL CHECK (slot BETWEEN 1 AND 9),
  name TEXT,
  user_id INTEGER NOT NULL UNIQUE REFERENCES users(id),
  playlist_id INTEGER REFERENCES ms_playlists(id),
  rotate INTEGER NOT NULL DEFAULT 0 CHECK (rotate IN (0,90,180,270)),
  active INTEGER NOT NULL DEFAULT 1,
  last_seen_at TEXT,
  last_playing TEXT,
  created_by INTEGER REFERENCES users(id),
  created_at TEXT NOT NULL,
  UNIQUE (branch_id, slot)
);
-- Time slots: between start and end (Riyadh time) on the chosen days, and between the optional dates, the screen plays
-- this playlist instead of its usual one. When two slots overlap, the one added last wins.
CREATE TABLE IF NOT EXISTS ms_slots (
  id INTEGER PRIMARY KEY,
  screen_id INTEGER NOT NULL REFERENCES ms_screens(id),
  playlist_id INTEGER NOT NULL REFERENCES ms_playlists(id),
  days TEXT NOT NULL DEFAULT '0123456',
  start_time TEXT NOT NULL,
  end_time TEXT NOT NULL,
  from_day TEXT,
  to_day TEXT,
  created_by INTEGER REFERENCES users(id),
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS ix_ms_slots_screen ON ms_slots(screen_id);
-- A TV that runs the ERP app (src/mstv.js). The TV shows a code; marketing types it on the screen's row, and the TV then
-- gets a key of its own. Only hashes of the code and the keys are kept. One TV per screen: linking another unlinks the first.
CREATE TABLE IF NOT EXISTS ms_devices (
  id INTEGER PRIMARY KEY,
  status TEXT NOT NULL DEFAULT 'WAITING' CHECK (status IN ('WAITING','LINKED','UNLINKED')),
  code_hash TEXT,
  code_expires_at TEXT,
  poll_hash TEXT,
  token_hash TEXT,
  screen_id INTEGER REFERENCES ms_screens(id),
  model TEXT,
  os TEXT,
  app_version TEXT,
  ip_hash TEXT,
  linked_by INTEGER REFERENCES users(id),
  linked_at TEXT,
  last_seen_at TEXT,
  last_playing TEXT,
  feed_version TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS ix_ms_devices_code ON ms_devices(code_hash);
CREATE INDEX IF NOT EXISTS ix_ms_devices_poll ON ms_devices(poll_hash);
CREATE UNIQUE INDEX IF NOT EXISTS ux_ms_devices_token ON ms_devices(token_hash);
CREATE INDEX IF NOT EXISTS ix_ms_devices_screen ON ms_devices(screen_id, status);
-- What marketing asked a linked TV to do from "TV details" (src/msremote.js): read its content again, start the player
-- again, clear its kept files, or send a picture of the screen. The TV picks it up, does it, and says how it went.
CREATE TABLE IF NOT EXISTS ms_commands (
  id INTEGER PRIMARY KEY,
  screen_id INTEGER NOT NULL REFERENCES ms_screens(id),
  device_id INTEGER NOT NULL REFERENCES ms_devices(id),
  kind TEXT NOT NULL CHECK (kind IN ('SYNC','RESTART','CLEAR','SHOT')),
  status TEXT NOT NULL DEFAULT 'WAITING' CHECK (status IN ('WAITING','SENT','DONE','FAILED')),
  note TEXT,
  created_by INTEGER REFERENCES users(id),
  created_at TEXT NOT NULL,
  sent_at TEXT,
  done_at TEXT
);
CREATE INDEX IF NOT EXISTS ix_ms_commands_screen ON ms_commands(screen_id, id);
-- The versions of the app the branch TVs run, uploaded by the administrator (src/msapp.js). Only the newest READY one is
-- given to the TVs; OLD ones wait for their file to be deleted. sums: the fingerprint of each 3 MB part.
CREATE TABLE IF NOT EXISTS ms_apps (
  id INTEGER PRIMARY KEY,
  version TEXT NOT NULL,
  code INTEGER NOT NULL CHECK (code > 0),
  size INTEGER NOT NULL CHECK (size > 0),
  parts INTEGER NOT NULL CHECK (parts > 0),
  parts_done INTEGER NOT NULL DEFAULT 0,
  sums TEXT,
  file_key TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'UPLOADING' CHECK (status IN ('UPLOADING','READY','OLD','REMOVED')),
  created_by INTEGER REFERENCES users(id),
  created_at TEXT NOT NULL,
  ready_at TEXT
);
-- Planning what the screens play (src/msplan.js). A group is a named set of screens. A campaign plays a playlist on the
-- screens it reaches (everywhere, groups, single screens) in its dates and hours, ahead of a screen's own time slots;
-- of two campaigns at the same moment the higher priority plays (1 low, 2 normal, 3 high). ended_at is set by the
-- minute job once the last day is over, so the TVs can drop its files.
CREATE TABLE IF NOT EXISTS ms_groups (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  created_by INTEGER REFERENCES users(id),
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS ms_group_screens (
  id INTEGER PRIMARY KEY,
  group_id INTEGER NOT NULL REFERENCES ms_groups(id),
  screen_id INTEGER NOT NULL REFERENCES ms_screens(id),
  UNIQUE (group_id, screen_id)
);
CREATE TABLE IF NOT EXISTS ms_campaigns (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  playlist_id INTEGER NOT NULL REFERENCES ms_playlists(id),
  priority INTEGER NOT NULL DEFAULT 2 CHECK (priority BETWEEN 1 AND 3),
  everywhere INTEGER NOT NULL DEFAULT 0,
  days TEXT NOT NULL DEFAULT '0123456',
  start_time TEXT,
  end_time TEXT,
  from_day TEXT,
  to_day TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  ended_at TEXT,
  created_by INTEGER REFERENCES users(id),
  created_at TEXT NOT NULL,
  updated_at TEXT
);
CREATE TABLE IF NOT EXISTS ms_campaign_targets (
  id INTEGER PRIMARY KEY,
  campaign_id INTEGER NOT NULL REFERENCES ms_campaigns(id),
  group_id INTEGER REFERENCES ms_groups(id),
  screen_id INTEGER REFERENCES ms_screens(id)
);
CREATE INDEX IF NOT EXISTS ix_ms_campaign_targets ON ms_campaign_targets(campaign_id);
CREATE TABLE IF NOT EXISTS ms_urgent (
  id INTEGER PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('TEXT','MEDIA','PLAYLIST')),
  title TEXT,
  body TEXT,
  media_id INTEGER REFERENCES ms_media(id),
  playlist_id INTEGER REFERENCES ms_playlists(id),
  everywhere INTEGER NOT NULL DEFAULT 0,
  ends_at TEXT NOT NULL,
  ended_at TEXT,
  stopped_by INTEGER REFERENCES users(id),
  created_by INTEGER REFERENCES users(id),
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS ms_urgent_screens (
  id INTEGER PRIMARY KEY,
  urgent_id INTEGER NOT NULL REFERENCES ms_urgent(id),
  screen_id INTEGER NOT NULL REFERENCES ms_screens(id),
  UNIQUE (urgent_id, screen_id)
);
-- Play log (src/msplays.js): for a day, a screen and a player, how often a picture or video came on and for how many
-- seconds, and why (a campaign, an urgent message, or neither: 0). The totals only grow. 0 stands for "none", so that a
-- line is the same line each time it is sent. The names are looked up; a campaign that is deleted keeps the name it had.
CREATE TABLE IF NOT EXISTS ms_plays (
  id INTEGER PRIMARY KEY,
  screen_id INTEGER NOT NULL REFERENCES ms_screens(id),
  source TEXT NOT NULL,
  day TEXT NOT NULL,
  playlist_id INTEGER NOT NULL DEFAULT 0,
  media_id INTEGER NOT NULL DEFAULT 0,
  campaign_id INTEGER NOT NULL DEFAULT 0,
  urgent_id INTEGER NOT NULL DEFAULT 0,
  campaign_name TEXT,
  plays INTEGER NOT NULL DEFAULT 0,
  seconds INTEGER NOT NULL DEFAULT 0,
  first_at TEXT,
  last_at TEXT,
  UNIQUE (screen_id, source, day, playlist_id, media_id, campaign_id, urgent_id)
);
CREATE INDEX IF NOT EXISTS ix_ms_plays_day ON ms_plays(day);
-- Branch checklists (opening, closing, cleaning, food safety): the office writes the lists, each branch fills its
-- lists once per business day (a day ends at 04:00 Riyadh). A line is a tick, or a number that must stay in a range
-- (a fridge temperature); a line can ask for a photo. A line answered "Problem" can open a maintenance request.
CREATE TABLE IF NOT EXISTS chk_templates (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  name_ar TEXT,
  kind TEXT NOT NULL CHECK (kind IN ('OPENING','CLOSING','CLEANING','FOOD_SAFETY','OTHER')),
  days TEXT NOT NULL DEFAULT '0123456',
  all_branches INTEGER NOT NULL DEFAULT 1,
  active INTEGER NOT NULL DEFAULT 1,
  starts_on TEXT NOT NULL,
  created_by INTEGER REFERENCES users(id),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS chk_template_branches (
  template_id INTEGER NOT NULL REFERENCES chk_templates(id),
  branch_id INTEGER NOT NULL REFERENCES branches(id),
  PRIMARY KEY (template_id, branch_id)
);
-- From which business day a checklist's days, branches and on/off state apply. A change counts from the day it is made:
-- earlier days keep the rule they had, so a branch added today did not miss yesterday.
CREATE TABLE IF NOT EXISTS chk_template_periods (
  id INTEGER PRIMARY KEY,
  template_id INTEGER NOT NULL REFERENCES chk_templates(id),
  from_day TEXT NOT NULL,
  days TEXT NOT NULL,
  all_branches INTEGER NOT NULL DEFAULT 1,
  branch_ids TEXT NOT NULL DEFAULT '[]',
  active INTEGER NOT NULL DEFAULT 1,
  created_by INTEGER REFERENCES users(id),
  created_at TEXT NOT NULL,
  UNIQUE (template_id, from_day)
);
CREATE TABLE IF NOT EXISTS chk_items (
  id INTEGER PRIMARY KEY,
  template_id INTEGER NOT NULL REFERENCES chk_templates(id),
  position INTEGER NOT NULL DEFAULT 0,
  text_en TEXT NOT NULL,
  text_ar TEXT,
  answer TEXT NOT NULL DEFAULT 'CHECK' CHECK (answer IN ('CHECK','NUMBER')),
  min_value REAL,
  max_value REAL,
  needs_photo INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1
);
CREATE INDEX IF NOT EXISTS ix_chk_items_tpl ON chk_items(template_id);
CREATE TABLE IF NOT EXISTS chk_runs (
  id INTEGER PRIMARY KEY,
  template_id INTEGER NOT NULL REFERENCES chk_templates(id),
  branch_id INTEGER NOT NULL REFERENCES branches(id),
  run_date TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN','DONE')),
  started_by INTEGER REFERENCES users(id),
  started_at TEXT NOT NULL,
  done_by INTEGER REFERENCES users(id),
  done_at TEXT,
  UNIQUE (template_id, branch_id, run_date)
);
CREATE INDEX IF NOT EXISTS ix_chk_runs_day ON chk_runs(run_date, branch_id);
CREATE TABLE IF NOT EXISTS chk_answers (
  id INTEGER PRIMARY KEY,
  run_id INTEGER NOT NULL REFERENCES chk_runs(id),
  item_id INTEGER NOT NULL REFERENCES chk_items(id),
  result TEXT NOT NULL CHECK (result IN ('OK','FAIL','NA')),
  value REAL,
  note TEXT,
  maint_job_id INTEGER REFERENCES maint_jobs(id),
  answered_by INTEGER REFERENCES users(id),
  answered_at TEXT NOT NULL,
  UNIQUE (run_id, item_id)
);
CREATE TABLE IF NOT EXISTS chk_photos (
  id INTEGER PRIMARY KEY,
  answer_id INTEGER NOT NULL REFERENCES chk_answers(id),
  file_name TEXT NOT NULL,
  mime TEXT NOT NULL,
  size INTEGER NOT NULL,
  created_by INTEGER REFERENCES users(id),
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS ix_chk_photos_answer ON chk_photos(answer_id);
` + require('./hrschema').SQL + require('./mailschema').SQL + require('./socialschema').SQL + require('./govschema').SQL + require('./locateschema').SQL + require('./reportmailschema').SQL + require('./callschema').SQL + require('./stampschema').SQL + require('./repeats').SQL + require('./problems').SQL + require('./keepschema').SQL + require('./signschema').SQL + require('./helpvideos').SQL + require('./branchinvoices').SQL + require('./expenseclaims').SQL;

const DEFAULT_PASSWORD = '1234';

function slug(s) { return s.toLowerCase().replace(/[^a-z0-9]/g, ''); }

function seedMasterData(db) {
  const has = db.prepare('SELECT COUNT(*) n FROM branches').get().n;
  if (has) return false;
  const tx = transaction(db);
  tx(() => {
    db.prepare("INSERT INTO warehouses (id, name, code) VALUES (1, ?, 'WH')").run('Central Warehouse');

    const insDriver = db.prepare('INSERT INTO drivers (name) VALUES (?)');
    const driverOf = {};
    seed.DRIVERS.forEach((d) => {
      const id = Number(insDriver.run(d.name).lastInsertRowid);
      d.branches.forEach((b, i) => { driverOf[b] = { id, seq: i + 1 }; });
    });

    const insBranch = db.prepare('INSERT INTO branches (branch_code, branch_name, default_driver_id, default_sequence) VALUES (?,?,?,?)');
    const insUser = db.prepare('INSERT INTO users (name, email, password_hash, role, branch_id) VALUES (?,?,?,?,?)');
    const pw = hashPassword(DEFAULT_PASSWORD);
    seed.BRANCHES.forEach((name, i) => {
      const code = 'B' + String(i + 1).padStart(2, '0');
      const r = driverOf[name] || {};
      const id = Number(insBranch.run(code, name, r.id ?? null, r.seq ?? null).lastInsertRowid);
      insUser.run(`${name} Branch`, slug(name), pw, 'BRANCH', id);
    });
    insUser.run('Warehouse Manager', 'warehouse', pw, 'WAREHOUSE_MANAGER', null);
    db.prepare("UPDATE users SET warehouse_id=1 WHERE email='warehouse'").run();
    insUser.run('Accountant', 'accounts', pw, 'ACCOUNTANT', null);
    db.prepare('INSERT INTO suppliers (supplier_name) VALUES (?)').run('ABC Food');
  });
  return true;
}

const FACTORY_ID = 2;

// Adds the factory (source #2), its items and its manager if they are missing. Safe to run repeatedly.
function seedFactory(db) {
  transaction(db)(() => {
    if (!db.prepare('SELECT 1 FROM warehouses WHERE id=?').get(FACTORY_ID)) {
      db.prepare("INSERT INTO warehouses (id, name, code) VALUES (?, 'Factory', 'FAC')").run(FACTORY_ID);
    }
    if (!db.prepare("SELECT 1 FROM users WHERE email='factory'").get()) {
      db.prepare(`INSERT INTO users (name, email, password_hash, role, branch_id, warehouse_id)
        VALUES ('Factory Manager', 'factory', ?, 'WAREHOUSE_MANAGER', NULL, ?)`).run(hashPassword(DEFAULT_PASSWORD), FACTORY_ID);
    }
  });
}

// Brings the item master in line with seed-data.js ITEMS (matched by code). Runs when ITEMS_VERSION changes.
// Names, category, source and order are updated; units set by the manager are kept.
// Codes no longer on the list are deactivated (history stays intact), never deleted.
function syncItems(db) {
  db.exec('CREATE TABLE IF NOT EXISTS app_meta (key TEXT PRIMARY KEY, value TEXT)');
  const cur = db.prepare("SELECT value FROM app_meta WHERE key='items_version'").get()?.value;
  if (cur === seed.ITEMS_VERSION) return false;
  // Once the administrator edits items in the app, the app is the item master: the built-in list no longer overrides it.
  if (cur && db.prepare("SELECT 1 FROM app_meta WHERE key='items.managed_in_app'").get()) return false;
  const whId = { WAREHOUSE: 1, FACTORY: FACTORY_ID };
  transaction(db)(() => {
    const up = db.prepare(`INSERT INTO items (item_code, item_name, item_name_ar, category, sort_order, warehouse_id, orderable, active)
      VALUES (?,?,?,?,?,?,?,1)
      ON CONFLICT(item_code) DO UPDATE SET item_name=excluded.item_name, item_name_ar=excluded.item_name_ar, category=excluded.category,
        sort_order=excluded.sort_order, warehouse_id=excluded.warehouse_id, orderable=excluded.orderable, active=1`);
    const keep = new Set();
    // warehouse rows first so a new database numbers W items before F items
    const ordered = seed.ITEMS.map((it, i) => [it, i]).sort((x, y) => (x[0][3] === y[0][3] ? x[1] - y[1] : x[0][3] === 'WAREHOUSE' ? -1 : 1));
    ordered.forEach(([[code, en, ar, src, cat], i]) => { up.run(code, en, ar, cat, i + 1, whId[src], 1); keep.add(code); });
    seed.FACTORY_RAW_ITEMS.forEach(([code, en, ar, src, cat], i) => { up.run(code, en, ar, cat, 9000 + i, whId[src], 0); keep.add(code); });
    const all = db.prepare('SELECT item_code FROM items WHERE active=1').all().map((r) => r.item_code);
    const off = db.prepare('UPDATE items SET active=0 WHERE item_code=?');
    for (const c of all) if (!keep.has(c)) off.run(c);
    db.prepare("INSERT INTO app_meta (key, value) VALUES ('items_version', ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").run(seed.ITEMS_VERSION);
  });
  return true;
}

const hasColumn = (db, table, col) => db.prepare(`PRAGMA table_info(${table})`).all().some((c) => c.name === col);
const hasTable = (db, table) => !!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(table);

// Upgrades a v1 database (warehouse only) to v2 (warehouse + factory). Keeps all existing data.
function migrateToV2(db) {
  db.exec('PRAGMA foreign_keys = OFF');
  try {
    transaction(db)(() => {
      if (!hasColumn(db, 'warehouses', 'code')) db.exec("ALTER TABLE warehouses ADD COLUMN code TEXT; UPDATE warehouses SET code='WH' WHERE id=1;");
      if (!hasColumn(db, 'items', 'warehouse_id')) db.exec('ALTER TABLE items ADD COLUMN warehouse_id INTEGER NOT NULL DEFAULT 1 REFERENCES warehouses(id)');
      if (!hasColumn(db, 'items', 'orderable')) db.exec('ALTER TABLE items ADD COLUMN orderable INTEGER NOT NULL DEFAULT 1');
      if (!hasColumn(db, 'users', 'warehouse_id')) {
        db.exec("ALTER TABLE users ADD COLUMN warehouse_id INTEGER REFERENCES warehouses(id); UPDATE users SET warehouse_id=1 WHERE role='WAREHOUSE_MANAGER';");
      }
      if (!hasColumn(db, 'supplier_receipts', 'warehouse_id')) db.exec('ALTER TABLE supplier_receipts ADD COLUMN warehouse_id INTEGER NOT NULL DEFAULT 1 REFERENCES warehouses(id)');
      if (!hasColumn(db, 'orders', 'warehouse_id')) {
        // New unique key (branch, date, source) needs a table rebuild.
        db.exec(`CREATE TABLE orders_v2 (
          id INTEGER PRIMARY KEY,
          branch_id INTEGER NOT NULL REFERENCES branches(id),
          warehouse_id INTEGER NOT NULL DEFAULT 1 REFERENCES warehouses(id),
          order_date TEXT NOT NULL,
          status TEXT NOT NULL CHECK (status IN ('DRAFT','SUBMITTED','ACCEPTED','ASSIGNED','DISPATCHED','RECEIVED','REJECTED')),
          created_by INTEGER NOT NULL REFERENCES users(id),
          created_at TEXT NOT NULL,
          submitted_at TEXT, accepted_by INTEGER REFERENCES users(id), accepted_at TEXT, dispatched_at TEXT, reject_reason TEXT,
          UNIQUE (branch_id, order_date, warehouse_id));
        INSERT INTO orders_v2 (id, branch_id, warehouse_id, order_date, status, created_by, created_at, submitted_at, accepted_by, accepted_at, dispatched_at, reject_reason)
          SELECT id, branch_id, 1, order_date, status, created_by, created_at, submitted_at, accepted_by, accepted_at, dispatched_at, reject_reason FROM orders;
        DROP TABLE orders;
        ALTER TABLE orders_v2 RENAME TO orders;`);
      }
      const ledgerSql = db.prepare("SELECT sql FROM sqlite_master WHERE name='inventory_transactions'").get()?.sql || '';
      if (!ledgerSql.includes('PRODUCTION_INPUT')) {
        // Widen the allowed transaction types (CHECK constraint) — rebuild, copying every row unchanged.
        db.exec(`DROP TRIGGER IF EXISTS tx_no_update; DROP TRIGGER IF EXISTS tx_no_delete;
        ALTER TABLE inventory_transactions RENAME TO inventory_transactions_v1;
        CREATE TABLE inventory_transactions (
          id INTEGER PRIMARY KEY,
          item_id INTEGER NOT NULL REFERENCES items(id),
          transaction_type TEXT NOT NULL CHECK (transaction_type IN
            ('SUPPLIER_RECEIPT','BRANCH_ORDER_ACCEPTED','BRANCH_ORDER_REVISION','STOCK_ADJUSTMENT','PRODUCTION_INPUT','PRODUCTION_OUTPUT')),
          quantity INTEGER NOT NULL CHECK (quantity > 0),
          direction INTEGER NOT NULL CHECK (direction IN (1,-1)),
          reference_type TEXT NOT NULL, reference_id INTEGER NOT NULL,
          warehouse_id INTEGER NOT NULL REFERENCES warehouses(id),
          branch_id INTEGER REFERENCES branches(id), note TEXT,
          created_by INTEGER NOT NULL REFERENCES users(id), created_at TEXT NOT NULL);
        INSERT INTO inventory_transactions SELECT * FROM inventory_transactions_v1;
        DROP TABLE inventory_transactions_v1;
        DROP INDEX IF EXISTS ix_tx_item; DROP INDEX IF EXISTS ix_tx_ref;`);
      }
      db.exec('PRAGMA user_version = 2');
    });
  } finally {
    db.exec('PRAGMA foreign_keys = ON');
  }
  const bad = db.prepare('PRAGMA foreign_key_check').all();
  if (bad.length) throw new Error('Database upgrade failed foreign key check');
}

// v2 → v3: driver logins, pickup/delivery tracking on orders, driver tasks.
function migrateToV3(db) {
  db.exec('PRAGMA foreign_keys = OFF');
  try {
    transaction(db)(() => {
      const usersSql = db.prepare("SELECT sql FROM sqlite_master WHERE name='users'").get().sql;
      if (!usersSql.includes("'DRIVER'")) {
        db.exec(`CREATE TABLE users_v3 (
          id INTEGER PRIMARY KEY,
          name TEXT NOT NULL,
          email TEXT NOT NULL UNIQUE COLLATE NOCASE,
          password_hash TEXT NOT NULL,
          role TEXT NOT NULL CHECK (role IN ('BRANCH','WAREHOUSE_MANAGER','ACCOUNTANT','DRIVER')),
          branch_id INTEGER REFERENCES branches(id),
          active INTEGER NOT NULL DEFAULT 1,
          warehouse_id INTEGER REFERENCES warehouses(id),
          driver_id INTEGER REFERENCES drivers(id),
          CHECK (role <> 'BRANCH' OR branch_id IS NOT NULL),
          CHECK (role <> 'DRIVER' OR driver_id IS NOT NULL));
        INSERT INTO users_v3 (id, name, email, password_hash, role, branch_id, active, warehouse_id)
          SELECT id, name, email, password_hash, role, branch_id, active, warehouse_id FROM users;
        DROP TABLE users;
        ALTER TABLE users_v3 RENAME TO users;`);
      }
      for (const col of ['dispatched_by INTEGER REFERENCES users(id)', 'delivered_at TEXT', 'delivered_by INTEGER REFERENCES users(id)']) {
        if (!hasColumn(db, 'orders', col.split(' ')[0])) db.exec(`ALTER TABLE orders ADD COLUMN ${col}`);
      }
    });
  } finally {
    db.exec('PRAGMA foreign_keys = ON');
  }
  if (db.prepare('PRAGMA foreign_key_check').all().length) throw new Error('Database upgrade (v3) failed foreign key check');
}

// One login per existing driver (driver1@spicymeal.sa …). Runs once, when the database reaches v3.
function seedDriverLogins(db) {
  transaction(db)(() => {
    const pw = hashPassword(DEFAULT_PASSWORD);
    const ins = db.prepare("INSERT OR IGNORE INTO users (name, email, password_hash, role, driver_id) VALUES (?,?,?,'DRIVER',?)");
    for (const d of db.prepare('SELECT id, name FROM drivers').all()) {
      if (!db.prepare("SELECT 1 FROM users WHERE role='DRIVER' AND driver_id=?").get(d.id)) ins.run(d.name, slug(d.name), pw, d.id);
    }
  });
}

// Wraps fn in BEGIN IMMEDIATE / COMMIT; rolls back on any throw. Nested calls join the outer tx.
function transaction(db) {
  return (fn) => {
    if (db.__inTx) return fn();
    db.exec('BEGIN IMMEDIATE');
    db.__inTx = true;
    try {
      const out = fn();
      db.exec('COMMIT');
      return out;
    } catch (e) {
      db.exec('ROLLBACK');
      throw e;
    } finally {
      db.__inTx = false;
    }
  };
}

// Columns added after the first release; added to older databases on start.
const LATE_COLUMNS = {
  // a company stamp placed on a document: which stamp it was (the picture is the mark's own copy)
  sign_marks: ['stamp_id INTEGER REFERENCES sign_stamps(id)'],
  // what ZATCA needs of a customer on a full tax invoice: the Arabic name, another ID when there is no VAT number, the national address
  customers: ['name_ar TEXT', 'id_type TEXT', 'id_no TEXT', 'street TEXT', 'building TEXT', 'district TEXT', 'city TEXT', 'postal_code TEXT'],
  // a transfer received short: what arrived (empty = all of it), and of the rest how much was lost (empty = not said yet); what is left came back
  branch_transfer_items: ['received_quantity INTEGER', 'lost_quantity INTEGER'],
  branch_transfers: ['settled_by INTEGER REFERENCES users(id)', 'settled_at TEXT', 'settle_note TEXT', 'reminded_on TEXT', 'told_on TEXT'],
  // menu screens: where a file's parts are kept (FILES = src/filestore.js, STORAGE = the Supabase bucket of src/msstore.js)
  // and the SHA-256 of each part (a JSON list), so a TV can tell a part that arrived damaged
  ms_media: ["store TEXT NOT NULL DEFAULT 'FILES'", 'sums TEXT', 'slide TEXT'],
  // menu screens with a linked TV: the name of the screen's content file in the file storage (new at every link, so an
  // unlinked TV's address stops working), the version last written there, and a counter that moves with every change
  // offline_alert_at: when the offline alert of this outage went out (empty again once the screen is back), so it goes out once
  ms_screens: ['feed_key TEXT', 'feed_hash TEXT', 'feed_dirty INTEGER NOT NULL DEFAULT 1', 'offline_alert_at TEXT',
    'cmd_seq INTEGER NOT NULL DEFAULT 0', 'shot_name TEXT', 'shot_store TEXT', 'shot_at TEXT',
    'closed_from TEXT', 'closed_to TEXT'],   // closed hours: the screen is black between these two times, every day
  ms_playlists: ['is_default INTEGER NOT NULL DEFAULT 0'],   // 1 on the one playlist a screen without a usual playlist plays
  // what a linked TV says about itself with each report (src/mstv.js): free room in MB, how many files of its content are on
  // the TV, the last thing that went wrong with a file (a word the screens translate) and since when, since when the app is
  // running, and when it last reported the version it should have; app_update: whether its app can update itself (src/msapp.js)
  ms_devices: ['app_update TEXT', 'free_mb INTEGER', 'files_ready INTEGER', 'files_total INTEGER', 'problem TEXT', 'problem_at TEXT', 'up_since TEXT', 'synced_at TEXT'],
  // before_count: 1 = paid before the count of the same day · maint_job_id: the receipt pays for this maintenance job of our own staff
  pc_moves: ['before_count INTEGER NOT NULL DEFAULT 0', 'maint_job_id INTEGER REFERENCES maint_jobs(id)', 'hr_ref TEXT'],   // hr_ref: the HR record this cash movement belongs to (HRA:id advance, HRS:id settlement, HC:id custody)
  // where HR money was paid from (audit rules MO-11 and PA-5): the bank account of a transfer, the petty cash box of cash
  hr_payruns: ['paid_account_id INTEGER REFERENCES bank_accounts(id)'],
  hr_advances: ['bank_account_id INTEGER REFERENCES bank_accounts(id)', 'box_id INTEGER REFERENCES pc_boxes(id)'],
  hr_settlements: ['paid_method TEXT', 'bank_account_id INTEGER REFERENCES bank_accounts(id)', 'box_id INTEGER REFERENCES pc_boxes(id)'],
  hr_custody: ['box_id INTEGER REFERENCES pc_boxes(id)'],
  maint_jobs: ['paid_how TEXT', 'voice_file TEXT', 'voice_mime TEXT', 'voice_seconds INTEGER'],   // voice_*: the problem told in a voice note instead of typed   // a job with no contractor: PETTY (petty cash receipts), NONE (no money was paid), empty = still owed
  card_imports: ['balance_h INTEGER'],       // Hala: what it still held for us at the end of the statement
  card_settlements: ['received_h INTEGER'],   // Hala: what the payments came to after its fee
  // a complaint in a private chat: how often the AI asked for its details, and what the customer told (JSON: when, what)
  social_threads: ['intake_asks INTEGER NOT NULL DEFAULT 0', 'intake_note TEXT',
    'contact_email TEXT', 'contact_type TEXT', 'from_hash TEXT'],   // the website's contact form (src/webcontact.js): how to answer, what it is about, and the sender's network for a day
  social_messages: ['handover INTEGER NOT NULL DEFAULT 0'],   // 1 = only tells the customer that a person will answer; not an answer
  lw_days: ['payments TEXT', 'sources TEXT', 'order_types TEXT', 'items TEXT'],   // the payment, order-source and order-type split of a branch day
  schedules: ['draft INTEGER NOT NULL DEFAULT 0'],   // a draft from the schedule builder, not in use yet
  items: ['reorder_level INTEGER', 'barcode TEXT', 'photo TEXT'],   // barcode printed on the supplier's carton, optional · photo: the name of its picture in the file store
  suppliers: ['vat_number TEXT', 'cr_number TEXT', 'contact_name TEXT', 'phone TEXT', 'email TEXT', 'address TEXT', 'bank_name TEXT', 'iban TEXT', 'payment_terms_days INTEGER', 'payment_terms_day INTEGER', // payment_terms_day: paid on this day of the month after the delivery (instead of a number of days)
   
    'whatsapp TEXT'],   // the number quotation requests go to, as 9665XXXXXXXX
  supplier_receipts: ['invoice_no TEXT', 'matched_at TEXT', 'matched_by INTEGER REFERENCES users(id)', 'match_note TEXT', 'po_id INTEGER REFERENCES purchase_orders(id)',
    'cancelled_at TEXT', 'cancelled_by INTEGER REFERENCES users(id)', 'cancel_reason TEXT',   // entered by mistake: kept, but counted nowhere
    'no_po_reason TEXT'],   // why the goods were received without a purchase order
  supplier_receipt_items: ['unit_cost_h INTEGER', 'weight_g INTEGER'],   // weight in grams, optional (stock stays in units)
  production_lines: ['weight_g INTEGER'],
  production_batches: ['cancelled_at TEXT', 'cancelled_by INTEGER REFERENCES users(id)', 'cancel_reason TEXT'],
  payment_requests: ['paid_from TEXT', 'needs_owner INTEGER NOT NULL DEFAULT 0', 'owner_approved_by INTEGER REFERENCES users(id)', 'owner_approved_at TEXT',
    'pay_supplier_name TEXT', 'pay_bank_name TEXT', 'pay_iban TEXT'],   // supplier name and bank details as they were when the request was made
  sessions: ['view_user_id INTEGER REFERENCES users(id)'],   // the login an administrator is viewing the ERP as (src/viewas.js); empty = themselves
  // wrong passwords for this username from any address: 20 in 15 minutes lock it until locked_until
  users: ['must_change_password INTEGER NOT NULL DEFAULT 0', 'login_failures INTEGER NOT NULL DEFAULT 0', 'login_failed_since TEXT', 'locked_until TEXT',
    'totp_secret TEXT', 'totp_pending TEXT', 'totp_enabled_at TEXT', 'totp_last_step INTEGER',   // administrators' authenticator (src/mfa.js)
    'demo INTEGER NOT NULL DEFAULT 0'],   // a demo login (an app store's reviewer): it and the real staff never see or reach each other
  payment_occurrences: ['alloc_mode TEXT', 'alloc_by INTEGER REFERENCES users(id)', 'alloc_at TEXT', 'invoice_no TEXT', 'invoice_no_norm TEXT', 'invoice_date TEXT', 'invoice_notes TEXT', 'invoice_by INTEGER REFERENCES users(id)', 'invoice_at TEXT',
    'invoice_dup_reason TEXT', 'invoice_dup_by INTEGER REFERENCES users(id)',
    'invoice_vat_h INTEGER', 'invoice_vat_no TEXT',   // the VAT inside the bill, claimed once its tax invoice is recorded, and the seller's VAT number on it
    'alloc_snapshot TEXT', 'alloc_snapshot_at TEXT'],   // the cost-center split kept when the period was first paid (JSON: [{cost_center_id, percent_bp}])
  bank_matches: ['proved INTEGER NOT NULL DEFAULT 0'],   // 1 = this match (not the CFO) put the payment in the books; undoing it takes the payment back to waiting
  occurrence_payments: ['reference_norm TEXT', 'dup_reason TEXT', 'dup_by INTEGER REFERENCES users(id)', 'confirm_state TEXT', 'confirmed_by INTEGER REFERENCES users(id)', 'confirmed_at TEXT'],
  stock_counts: ['awaiting_dispatch INTEGER'],   // accepted, not yet dispatched: still on the shelf, so part of the expected figure
  maint_schedules: ['anchor_day INTEGER'],
  // the equipment register: asset code (EQ-0001 / VH-0001), type, make, when and from whom it was bought, warranty and status
  maint_assets: ['code TEXT', 'category TEXT', 'brand TEXT', 'model TEXT', 'purchase_date TEXT', 'supplier_id INTEGER REFERENCES suppliers(id)', 'warranty_until TEXT',
    "status TEXT NOT NULL DEFAULT 'IN_SERVICE'"],      // day of the month a monthly schedule keeps to (31 → 28 Feb → 31 Mar)
  // a new recurring payment added by accounts: PENDING while the CFO decides, NOT_APPROVED after a rejection or withdrawal
  // (kept on record, switched off, no due periods); empty once approved — and for every payment added before this rule
  // who fills a gap first among the people who cover (1 first), and a branch's day or evening shift a person never works
  staff_facts: ['cover_rank INTEGER', "never_shifts TEXT NOT NULL DEFAULT '[]'"],
  // spread: 1 = the cost is shared over the months the bill covers · prepaid_*: what was already paid when the books started
  // (prepaid_h not used up yet at the end of prepaid_from, covering up to prepaid_until)
  recurring_payments: ["approval TEXT CHECK (approval IS NULL OR approval IN ('PENDING','NOT_APPROVED'))", 'spread INTEGER NOT NULL DEFAULT 0',
    'prepaid_h INTEGER', 'prepaid_from TEXT', 'prepaid_until TEXT', 'vat_included INTEGER NOT NULL DEFAULT 0'],   // vat_included: 1 = the amount has VAT inside it
  stock_lots: ['supplier_lot TEXT'],             // the supplier's own batch number from the label, optional (for a recall)
  // money received that a bank statement line proves: the line, whether the receipt was made from it, and the account it had before
  cust_receipts: ['bank_line_id INTEGER REFERENCES bank_lines(id)', 'bank_made INTEGER NOT NULL DEFAULT 0', 'pre_bank_account_id INTEGER REFERENCES gl_accounts(id)'],
  // equipment bought on credit that was paid outside payment requests: when, by whom it was recorded, and how
  fa_assets: ['paid_elsewhere_at TEXT', 'paid_elsewhere_by INTEGER REFERENCES users(id)', 'paid_elsewhere_note TEXT'],
  bank_accounts: ['import_layout TEXT'],
  orders: ['urgent INTEGER NOT NULL DEFAULT 0', 'urgent_reason TEXT', 'reminded_at TEXT', 'evening_reminded_at TEXT',   // see the orders table
    'branch_cancelled_at TEXT'],   // an undecided order the branch took back after its day: shown as cancelled, not as a department's rejection
  // issued_at: the time on the invoice · problem: what the ERP found wrong when it arrived (HASH, CHAIN) · an invoice ZATCA refused is
  // issued again by its till: when the office asked (reissue_at), and the new invoice (replaced_by there, replaces here)
  pos_invoices: ['issued_at TEXT', 'problem TEXT', 'reissue_at TEXT', 'replaces TEXT', 'replaced_by TEXT'],
  pos_orders: ['discount_id INTEGER REFERENCES pos_discounts(id)', 'discount_name TEXT', 'buyer TEXT'],   // the discount the cashier picked from the list; the company a full tax invoice is made for (JSON)
  // a LazyWait sync run split over several one-minute calls (Vercel): where it stops (JSON) and when it last made progress
  // a sales day tag on a calendar entry (src/daytags.js): the kind of day, and one LazyWait branch (empty = every branch)
  cal_events: ['day_tag TEXT', 'tag_branch TEXT'],
  user_contact: ['email TEXT'],   // where payment reminder e-mails go (src/payremind.js); each person enters their own
  lw_sync_runs: ['resume TEXT', 'heartbeat_at TEXT'],   // the column layout of the last statement imported into this account (JSON), offered again next time
  gl_bank_posts: ['settlement_id INTEGER REFERENCES ec_settlements(id)', 'fee_id INTEGER REFERENCES gr_fees(id)'],   // a bank line that paid a head-office employee back (src/expenseclaims.js); kind REQUEST with no payment request
};
function ensureLateColumns(db) {
  let changed = false;
  for (const [t, cols] of Object.entries(LATE_COLUMNS)) {
    if (!hasTable(db, t)) continue;
    for (const c of cols) if (!hasColumn(db, t, c.split(' ')[0])) { db.exec(`ALTER TABLE ${t} ADD COLUMN ${c}`); changed = true; }
  }
  return changed;
}

// v3 → v4 (CFO), v4 → v5 (maintenance roles), v5 → v6 (ADMIN), HR (HR_MANAGER, EMPLOYEE), then the cash collector, marketing, GR (government relations), the menu screens (SCREEN), the call centre (CALL_CENTER) and the look-only General Manager: the users CHECK constraint needs a rebuild; ids kept.
const ALL_ROLES = "('BRANCH','WAREHOUSE_MANAGER','ACCOUNTANT','DRIVER','CFO','MAINT_SUPERVISOR','TECHNICIAN','ADMIN','HR_MANAGER','EMPLOYEE','CASH_COLLECTOR','MARKETING','GR_OFFICER','SCREEN','CALL_CENTER','GENERAL_MANAGER')";
const USER_COLS = ['id', 'name', 'email', 'password_hash', 'role', 'branch_id', 'active', 'warehouse_id', 'driver_id', 'must_change_password', 'login_failures', 'login_failed_since', 'locked_until'];
const HAS_ALL_ROLES = (sql) => sql.includes("'EMPLOYEE'") && sql.includes("'MARKETING'") && sql.includes("'GR_OFFICER'") && sql.includes("'SCREEN'") && sql.includes("'CALL_CENTER'") && sql.includes("'GENERAL_MANAGER'");
function migrateUserRoles(db) {
  const usersSql = db.prepare("SELECT sql FROM sqlite_master WHERE name='users'").get().sql;
  if (HAS_ALL_ROLES(usersSql)) return;
  // the later columns (lockout counters…) are carried over too, so nobody's state is lost in the rebuild
  const late = LATE_COLUMNS.users.filter((c) => hasColumn(db, 'users', c.split(' ')[0]));
  const copy = [...USER_COLS.filter((c) => hasColumn(db, 'users', c)), ...late.map((c) => c.split(' ')[0]).filter((c) => !USER_COLS.includes(c))].join(', ');
  db.exec('PRAGMA foreign_keys = OFF');
  try {
    transaction(db)(() => {
      db.exec(`CREATE TABLE users_new (
        id INTEGER PRIMARY KEY,
        name TEXT NOT NULL,
        email TEXT NOT NULL UNIQUE COLLATE NOCASE,
        password_hash TEXT NOT NULL,
        role TEXT NOT NULL CHECK (role IN ${ALL_ROLES}),
        branch_id INTEGER REFERENCES branches(id),
        active INTEGER NOT NULL DEFAULT 1,
        warehouse_id INTEGER REFERENCES warehouses(id),
        driver_id INTEGER REFERENCES drivers(id),
        must_change_password INTEGER NOT NULL DEFAULT 0,
        login_failures INTEGER NOT NULL DEFAULT 0,
        login_failed_since TEXT,
        locked_until TEXT,
        CHECK (role <> 'BRANCH' OR branch_id IS NOT NULL),
        CHECK (role <> 'DRIVER' OR driver_id IS NOT NULL));
      ${late.filter((c) => !USER_COLS.includes(c.split(' ')[0])).map((c) => `ALTER TABLE users_new ADD COLUMN ${c};`).join('\n')}
      INSERT INTO users_new (${copy}) SELECT ${copy} FROM users;
      DROP TABLE users;
      ALTER TABLE users_new RENAME TO users;`);
    });
  } finally {
    db.exec('PRAGMA foreign_keys = ON');
  }
  if (db.prepare('PRAGMA foreign_key_check').all().length) throw new Error('Database upgrade (users roles) failed foreign key check');
}

// A table whose rule changed (the one-order-a-day key of orders, the kinds of attachments) is rebuilt from the current
// SCHEMA with every row copied; other tables keep pointing at it by name. Nothing is lost: only a constraint changes.
function rebuildTable(db, name) {
  const want = SCHEMA.match(new RegExp(`CREATE TABLE IF NOT EXISTS ${name} \\([\\s\\S]*?\\n\\);`))[0];
  const inWant = (c) => new RegExp(`\\n  ${c} `).test(want), have = db.prepare(`PRAGMA table_info(${name})`).all().map((c) => c.name);
  // columns added after the table was first made (LATE_COLUMNS) are carried over too, with what they hold
  const late = (LATE_COLUMNS[name] || []).filter((c) => have.includes(c.split(' ')[0]) && !inWant(c.split(' ')[0]));
  const lost = have.filter((c) => !inWant(c) && !late.some((l) => l.split(' ')[0] === c));
  if (lost.length) throw new Error(`Database upgrade (${name}) would lose column(s): ${lost.join(', ')}`);
  const cols = have.join(', ');
  db.exec('PRAGMA foreign_keys = OFF');
  try {
    transaction(db)(() => {
      db.exec(`${want.replace(`CREATE TABLE IF NOT EXISTS ${name} (`, `CREATE TABLE ${name}_new (`)}
        ${late.map((c) => `ALTER TABLE ${name}_new ADD COLUMN ${c};`).join('\n        ')}
        INSERT INTO ${name}_new (${cols}) SELECT ${cols} FROM ${name};
        DROP TABLE ${name};
        ALTER TABLE ${name}_new RENAME TO ${name};`);
    });
  } finally { db.exec('PRAGMA foreign_keys = ON'); }
  if (db.prepare('PRAGMA foreign_key_check').all().length) throw new Error(`Database upgrade (${name}) failed foreign key check`);
}
function relaxOldRules(db) {
  const sqlOf = (t) => db.prepare("SELECT sql FROM sqlite_master WHERE name=?").get(t)?.sql || '';
  if (/UNIQUE \(branch_id, order_date, warehouse_id\)/.test(sqlOf('orders'))) rebuildTable(db, 'orders');   // urgent orders: a second order on the same day
  if (!sqlOf('attachments').includes("'RETURN'")) rebuildTable(db, 'attachments');                            // photos on a return to the warehouse
}

// v6: the administrator account (users, branches, items and settings are managed in the app).
// Recipes saved before versions were kept become version 1 of each product, in force for every earlier batch.
function seedRecipeVersions(db) {
  const outs = db.prepare(`SELECT DISTINCT output_item_id FROM recipes r WHERE NOT EXISTS (SELECT 1 FROM recipe_versions v WHERE v.output_item_id=r.output_item_id)`).all();
  if (!outs.length) return;
  const lines = db.prepare('SELECT input_item_id, quantity FROM recipes WHERE output_item_id=? ORDER BY input_item_id');
  const ins = db.prepare('INSERT INTO recipe_versions (output_item_id, version, lines, created_by, created_at) VALUES (?,1,?,NULL,?)');
  transaction(db)(() => { for (const o of outs) ins.run(o.output_item_id, JSON.stringify(lines.all(o.output_item_id)), '0000-01-01T00:00:00.000Z'); });
}

function seedV6(db) {
  transaction(db)(() => {
    if (!db.prepare("SELECT 1 FROM users WHERE role='ADMIN'").get()) {
      db.prepare("INSERT OR IGNORE INTO users (name, email, password_hash, role) VALUES ('Administrator', 'admin', ?, 'ADMIN')").run(hashPassword(DEFAULT_PASSWORD));
    }
  });
}

function seedV5(db) {
  transaction(db)(() => {
    const ins = db.prepare('INSERT OR IGNORE INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)');
    const pw = hashPassword(DEFAULT_PASSWORD);
    if (!db.prepare("SELECT 1 FROM users WHERE role='MAINT_SUPERVISOR'").get()) ins.run('Maintenance Supervisor', 'maintenance', pw, 'MAINT_SUPERVISOR');
    if (!db.prepare("SELECT 1 FROM users WHERE role='TECHNICIAN'").get()) {
      ins.run('Technician 1', 'tech1', pw, 'TECHNICIAN');
      ins.run('Technician 2', 'tech2', pw, 'TECHNICIAN');
    }
  });
}

const COMPANY_DEFAULTS = {
  company_name: 'SpicyMeal', company_name_ar: 'سبايسي ميل', cr_number: '', vat_number: '',
  address: '', phone: '', email: '', vat_rate_bp: '1500',
};
function seedV4(db) {
  transaction(db)(() => {
    const ins = db.prepare('INSERT OR IGNORE INTO app_meta (key, value) VALUES (?, ?)');
    for (const [k, v] of Object.entries(COMPANY_DEFAULTS)) ins.run('company.' + k, v);
    if (!db.prepare("SELECT 1 FROM users WHERE role='CFO'").get()) {
      db.prepare("INSERT OR IGNORE INTO users (name, email, password_hash, role) VALUES ('CFO', 'cfo', ?, 'CFO')").run(hashPassword(DEFAULT_PASSWORD));
    }
  });
}

// Default expense categories — only when the table is empty.
function seedExpenseCategories(db) {
  if (db.prepare('SELECT COUNT(*) n FROM expense_categories').get().n) return;
  const ins = db.prepare('INSERT INTO expense_categories (parent_id, name_en, name_ar, sort_order) VALUES (?,?,?,?)');
  seed.EXPENSE_CATEGORIES.forEach(([en, ar, subs], i) => {
    const pid = Number(ins.run(null, en, ar, i + 1).lastInsertRowid);
    subs.forEach(([sen, sar], j) => ins.run(pid, sen, sar, j + 1));
  });
}

// The calendar's first version had no yearly repeat: rebuild the table with the wider check, copying every row.
function widenCalendarRepeat(db) {
  const sql = db.prepare("SELECT sql FROM sqlite_master WHERE name='cal_events'").get()?.sql || '';
  if (!sql || sql.includes("'YEARLY'")) return;
  const create = SCHEMA.slice(SCHEMA.indexOf('CREATE TABLE IF NOT EXISTS cal_events ('), SCHEMA.indexOf('CREATE INDEX IF NOT EXISTS cal_events_start')).replace('CREATE TABLE IF NOT EXISTS cal_events (', 'CREATE TABLE cal_events_v2 (');
  db.exec('PRAGMA foreign_keys = OFF');
  try {
    transaction(db)(() => {
      db.exec(create);
      db.exec('INSERT INTO cal_events_v2 SELECT * FROM cal_events; DROP TABLE cal_events; ALTER TABLE cal_events_v2 RENAME TO cal_events; CREATE INDEX IF NOT EXISTS cal_events_start ON cal_events(starts_at);');
    });
  } finally { db.exec('PRAGMA foreign_keys = ON'); }
  if (db.prepare('PRAGMA foreign_key_check').all().length) throw new Error('Database upgrade failed foreign key check');
}

// Change requests used to be for one due period only: rebuild the table so a request can be for a whole recurring
// payment too, copying every row and filling in the recurring payment of the older ones.
// Each new kind of request needs the table rebuilt (SQLite cannot change a CHECK in place). Every row and every column the
// old table has is copied; requests made before whole-payment requests existed get their payment from their due period.
function widenChangeRequests(db) {
  const sql = db.prepare("SELECT sql FROM sqlite_master WHERE name='change_requests'").get()?.sql || '';
  if (sql && !sql.includes("'RECURRING_NEW'")) {
    const create = SCHEMA.slice(SCHEMA.indexOf('CREATE TABLE IF NOT EXISTS change_requests ('), SCHEMA.indexOf('CREATE INDEX IF NOT EXISTS ix_chreq ON')).replace('CREATE TABLE IF NOT EXISTS change_requests (', 'CREATE TABLE change_requests_v2 (');
    const cols = ['id', 'type', 'occurrence_id', 'payment_id', 'amount_h', 'reason', 'status', 'requested_by', 'requested_at', 'decided_by', 'decided_at', 'decision_note'];
    const hasRp = hasColumn(db, 'change_requests', 'recurring_payment_id'), hasDet = hasColumn(db, 'change_requests', 'details');
    const before = db.prepare('SELECT COUNT(*) n FROM change_requests').get().n;
    db.exec('PRAGMA foreign_keys = OFF');
    try {
      transaction(db)(() => {
        db.exec(create);
        db.exec(`INSERT INTO change_requests_v2 (${cols.join(', ')}, recurring_payment_id, details) SELECT ${cols.map((c) => 'q.' + c).join(', ')},
            ${hasRp ? 'COALESCE(q.recurring_payment_id, o.recurring_payment_id)' : 'o.recurring_payment_id'}, ${hasDet ? 'q.details' : 'NULL'}
          FROM change_requests q LEFT JOIN payment_occurrences o ON o.id=q.occurrence_id`);
        if (db.prepare('SELECT COUNT(*) n FROM change_requests_v2').get().n !== before) throw new Error('Database upgrade lost change requests');
        db.exec('DROP TABLE change_requests; ALTER TABLE change_requests_v2 RENAME TO change_requests; CREATE INDEX IF NOT EXISTS ix_chreq ON change_requests(status);');
      });
    } finally { db.exec('PRAGMA foreign_keys = ON'); }
    if (db.prepare('PRAGMA foreign_key_check').all().length) throw new Error('Database upgrade failed foreign key check');
  }
  db.exec('CREATE INDEX IF NOT EXISTS ix_chreq_rp ON change_requests(recurring_payment_id)');
}

// Orders accepted before delivery by section get one section row per category, with the driver, loading and
// delivery times the whole order had. Runs once (SQLite and Postgres: DISTINCT, not GROUP BY, so it works on both).
function splitOrdersIntoSections(db) {
  if (db.prepare("SELECT 1 FROM app_meta WHERE key='orders.sections'").get()) return;
  transaction(db)(() => {
    db.exec(`INSERT OR IGNORE INTO order_sections (order_id, section, driver_id, sequence, assigned_by, assigned_at, loaded_at, loaded_by, delivered_at, delivered_by)
      SELECT DISTINCT o.id, i.category, da.driver_id, COALESCE(da.sequence, 1), da.assigned_by, da.assigned_at,
        CASE WHEN o.status IN ('DISPATCHED','RECEIVED') THEN COALESCE(o.dispatched_at, o.accepted_at) END,
        CASE WHEN o.status IN ('DISPATCHED','RECEIVED') THEN o.dispatched_by END,
        o.delivered_at, o.delivered_by
      FROM orders o JOIN order_items oi ON oi.order_id=o.id JOIN items i ON i.id=oi.item_id
      LEFT JOIN driver_assignments da ON da.order_id=o.id
      WHERE o.status IN ('ACCEPTED','ASSIGNED','DISPATCHED','RECEIVED') AND oi.accepted_quantity>0`);
    db.prepare("INSERT INTO app_meta (key, value) VALUES ('orders.sections', ?)").run(new Date().toISOString());
  });
}

// Sessions used to keep the sign-in token itself; now only its SHA-256. Existing rows are hashed once, in place,
// so nobody is signed out by the upgrade.
function hashSessionTokens(db) {
  if (db.prepare("SELECT 1 FROM app_meta WHERE key='sessions.hashed'").get()) return;
  transaction(db)(() => {
    const up = db.prepare('UPDATE sessions SET token=? WHERE token=?');
    for (const s of db.prepare('SELECT token FROM sessions').all()) up.run(hashToken(s.token), s.token);
    db.prepare("INSERT INTO app_meta (key, value) VALUES ('sessions.hashed', ?)").run(new Date().toISOString());
  });
}

// Payment requests waiting at the upgrade get the supplier name and bank details they show today (newer ones are copied when made).
function copyPayeeDetails(db) {
  db.exec(`UPDATE payment_requests SET pay_supplier_name=(SELECT supplier_name FROM suppliers s WHERE s.id=supplier_id),
    pay_bank_name=(SELECT bank_name FROM suppliers s WHERE s.id=supplier_id), pay_iban=(SELECT iban FROM suppliers s WHERE s.id=supplier_id)
    WHERE pay_supplier_name IS NULL AND status IN ('SUBMITTED','APPROVED')`);
}

// Postgres (Supabase): when the address is a postgres:// URL, or for ':memory:' while TEST_DATABASE_URL is set (tests:
// each opening gets its own empty schema). The tables come from pg/compat.sql and pg/schema.sql (built by npm run pg:schema).
const PG_DIR = path.join(__dirname, '..', 'pg');
function isPostgres(file) {
  return /^postgres(ql)?:\/\//.test(file) || (file === ':memory:' && !!process.env.TEST_DATABASE_URL);
}
function openPg(file) {
  const { PgDatabase } = require('./pgsync');
  const test = file === ':memory:';
  const db = new PgDatabase(test ? process.env.TEST_DATABASE_URL : file);
  const compat = fs.readFileSync(path.join(PG_DIR, 'compat.sql'), 'utf8');
  const schema = fs.readFileSync(path.join(PG_DIR, 'schema.sql'), 'utf8');
  const version = require('node:crypto').createHash('sha256').update(compat + schema).digest('hex').slice(0, 16);
  if (test) {
    const name = `t_${process.pid}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
    db.call({ op: 'query', sql: `CREATE SCHEMA ${name}` });
    db.useSchema(name);
  }
  // one server at a time sets up or upgrades the database
  db.call({ op: 'query', sql: 'SELECT pg_advisory_lock(727001)' });
  let seeded, itemsSynced;
  try {
    const hasMeta = db.prepare("SELECT 1 FROM information_schema.tables WHERE table_schema=current_schema() AND table_name='app_meta'").get();
    const cur = hasMeta && db.prepare("SELECT value FROM app_meta WHERE key='pg.schema'").get()?.value;
    if (cur !== version) {
      if (!test) db.call({ op: 'query', sql: compat });
      db.call({ op: 'query', sql: schema });
      db.prepare("INSERT INTO app_meta (key, value) VALUES ('pg.schema', ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").run(version);
    }
    const fresh = !db.prepare("SELECT 1 FROM app_meta WHERE key='db.version'").get();
    db.tx = transaction(db);
    hashSessionTokens(db);
    copyPayeeDetails(db);
    seeded = seedMasterData(db);
    seedFactory(db);
    seedExpenseCategories(db);
    itemsSynced = syncItems(db);
    if (fresh) {
      seedDriverLogins(db); seedV4(db); seedV5(db); seedV6(db);
      db.prepare("INSERT INTO app_meta (key, value) VALUES ('db.version', '6')").run();
    }
    db.prepare('SELECT wms_fix_ids()').get();
    splitOrdersIntoSections(db);
    require('./lwstore').ensure(db);   // the default LazyWait channel rules (tables come from pg/schema.sql)
    require('./ledger').ensureChart(db);
    seedRecipeVersions(db);
    require('./hr').ensureHr(db);
    require('./assets').ensure(db);   // asset codes for vehicles and equipment added before the register had them
    db.prepare('SELECT wms_fix_ids()').get();
  } finally {
    db.call({ op: 'query', sql: 'SELECT pg_advisory_unlock(727001)' });
  }
  return { db, seeded, migrated: false, itemsSynced };
}

function openDb(file) {
  if (isPostgres(file)) return openPg(file);
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
  const version = db.prepare('PRAGMA user_version').get().user_version;
  let migrated = false;
  const existing = hasTable(db, 'items');
  if (version < 2 && existing) { migrateToV2(db); migrated = true; }
  if (version < 3 && existing) { migrateToV3(db); migrated = true; }
  if (existing && hasTable(db, 'users') && !HAS_ALL_ROLES(db.prepare("SELECT sql FROM sqlite_master WHERE name='users'").get().sql)) { migrateUserRoles(db); migrated = true; }
  if (existing && ensureLateColumns(db)) migrated = true;
  db.exec(SCHEMA);
  ensureLateColumns(db);
  relaxOldRules(db);
  db.exec(SCHEMA); // the indexes of a rebuilt table
  db.exec('CREATE INDEX IF NOT EXISTS ix_custrec_bankline ON cust_receipts(bank_line_id)');
  db.exec('CREATE UNIQUE INDEX IF NOT EXISTS ux_maint_asset_code ON maint_assets(code)');
  require('./lwstore').ensure(db);   // shared LazyWait orders store (Sales Intelligence, Delivery drivers, Customer insights)
  require('./crmschema').ensure(db);  // Customer insights: its own tables and its views over the shared store
  require('./sialerts').ensure(db);  // Sales Intelligence alerts and their follow-up
  widenCalendarRepeat(db);
  widenChangeRequests(db);
  hashSessionTokens(db);
  copyPayeeDetails(db);
  splitOrdersIntoSections(db);
  const seeded = seedMasterData(db);
  seedFactory(db);
  seedExpenseCategories(db);
  const itemsSynced = syncItems(db);
  if (version < 3) seedDriverLogins(db);
  if (version < 4) seedV4(db);
  if (version < 5) seedV5(db);
  if (version < 6) { seedV6(db); db.exec('PRAGMA user_version = 6'); }
  db.tx = transaction(db);
  require('./ledger').ensureChart(db);
  seedRecipeVersions(db);
  require('./hr').ensureHr(db);
  require('./assets').ensure(db);   // asset codes for vehicles and equipment added before the register had them
  return { db, seeded, migrated, itemsSynced };
}

module.exports = { openDb, isPostgres, DEFAULT_PASSWORD, slug, FACTORY_ID, COMPANY_DEFAULTS, LATE_COLUMNS, seedRecipeVersions };
