'use strict';
// Table of the Delivery Control Tower (src/tower.js): what was done about late deliveries. The orders themselves are in the shared
// store (lw_orders, src/lwstore.js), which this page only reads.
const SQL = `
CREATE TABLE IF NOT EXISTS ct_notes (               -- what was done about an order; never changed or deleted
  id INTEGER PRIMARY KEY,
  order_ref TEXT NOT NULL,                          -- lw_orders.order_ref
  action TEXT NOT NULL CHECK (action IN ('BRANCH','DRIVER','CUSTOMER','LOCATE','OTHER')),
  note TEXT,
  created_by INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS ix_ct_notes_order ON ct_notes(order_ref);
CREATE INDEX IF NOT EXISTS ix_ct_notes_created ON ct_notes(created_at);
`;

module.exports = { SQL };
