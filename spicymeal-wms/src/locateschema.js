'use strict';
// Tables of the Locate invoices screen (src/locate.js): the deal agreed with the Locate delivery app, and the invoices it sends,
// one per branch and month. Nothing is deleted: an invoice is cancelled with a reason and a wrong deal is withdrawn.
const SQL = `
-- The deal agreed with Locate, from a month on. The newest one that has started applies to an invoice's month.
CREATE TABLE IF NOT EXISTS loc_deals (
  id INTEGER PRIMARY KEY,
  from_month TEXT NOT NULL,                         -- YYYY-MM
  sales_bp INTEGER NOT NULL CHECK (sales_bp BETWEEN 0 AND 10000),   -- commission on sales before VAT, hundredths of a percent
  paid_bp INTEGER NOT NULL CHECK (paid_bp BETWEEN 0 AND 10000),     -- commission on orders paid in the app
  delivery_max_bp INTEGER CHECK (delivery_max_bp BETWEEN 0 AND 10000), -- the most delivery offers may cost, share of sales before VAT; empty = no limit agreed
  note TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  created_by INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL,
  withdrawn_by INTEGER REFERENCES users(id),
  withdrawn_at TEXT
);
CREATE TABLE IF NOT EXISTS loc_invoices (
  id INTEGER PRIMARY KEY,
  locate_no TEXT NOT NULL,                          -- Locate's own number (R123456)
  branch_id INTEGER NOT NULL REFERENCES branches(id),
  locate_branch TEXT,                               -- the branch name as Locate writes it, to recognise it next time
  period TEXT NOT NULL,                             -- YYYY-MM
  issue_date TEXT,
  orders_h INTEGER NOT NULL,                        -- value of the orders, VAT included
  online_h INTEGER,                                 -- of which paid in the app
  subtotal_h INTEGER NOT NULL, vat_h INTEGER NOT NULL, total_h INTEGER NOT NULL,
  statement TEXT,                                   -- JSON: Locate's balance statement {previous_h, codes_h, offers_h, paid_orders_h, transferred_h, payable_h}
  charges TEXT,                                     -- JSON [{label, count, amount_h}]: what is inside "Other charges"
  transactions TEXT,                                -- JSON [{type, amount_h, ref}]: transfers and charges
  read_from TEXT NOT NULL CHECK (read_from IN ('PDF','TYPED')),
  file_name TEXT, stored_name TEXT,
  followup TEXT CHECK (followup IN ('ASKED','SETTLED')), -- empty = nothing done yet
  followup_note TEXT,
  status TEXT NOT NULL DEFAULT 'SAVED' CHECK (status IN ('SAVED','CANCELLED')),
  created_by INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL,
  cancelled_by INTEGER REFERENCES users(id),
  cancelled_at TEXT,
  cancel_reason TEXT
);
CREATE INDEX IF NOT EXISTS ix_loc_inv_period ON loc_invoices(period, branch_id);
CREATE UNIQUE INDEX IF NOT EXISTS ux_loc_inv_no ON loc_invoices(locate_no) WHERE status='SAVED';
CREATE TABLE IF NOT EXISTS loc_lines (
  id INTEGER PRIMARY KEY,
  invoice_id INTEGER NOT NULL REFERENCES loc_invoices(id),
  seq INTEGER NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('SALES','PAID','DELIVERY','OTHER','UNKNOWN')), -- UNKNOWN: a kind of charge the system has not seen before
  label TEXT NOT NULL,
  base_h INTEGER,
  rate_bp INTEGER,
  amount_h INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS ix_loc_lines_inv ON loc_lines(invoice_id);
`;

module.exports = { SQL };
