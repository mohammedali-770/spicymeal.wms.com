'use strict';
// Tables of the Delivery Control Tower (src/tower.js): the customer delivery orders followed from LazyWait, and what was done about
// late ones. No customer or staff names, phones, addresses or notes from LazyWait are ever stored here.
const SQL = `
CREATE TABLE IF NOT EXISTS ct_orders (
  order_ref TEXT PRIMARY KEY,                       -- LazyWait's own reference
  lw_branch TEXT NOT NULL,
  order_number TEXT,
  biz_date TEXT NOT NULL,                           -- business day, 04:00 to 04:00 Riyadh
  created_at TEXT NOT NULL,                         -- UTC ISO
  fleet TEXT NOT NULL CHECK (fleet IN ('OWN','LOCATE')), -- who carries it
  channel TEXT NOT NULL CHECK (channel IN ('CALL','APP','TILL','LOCATE')),
  driver TEXT,                                      -- only when the branch typed the driver's name as the order type (dtrules.js)
  total_h INTEGER NOT NULL DEFAULT 0,
  paid INTEGER NOT NULL DEFAULT 0,
  prepaid INTEGER NOT NULL DEFAULT 0,               -- already paid when it was new: payment says nothing about the delivery
  stage TEXT NOT NULL CHECK (stage IN ('RECEIVED','READY','ON_WAY','DONE','CANCELLED')),
  ready_at TEXT,                                    -- when a reading first saw it ready / finished; empty when no reading was close enough
  done_at TEXT,
  checked_at TEXT,                                  -- last time it was read on its own
  first_seen TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS ix_ct_orders_day ON ct_orders(biz_date, lw_branch);
CREATE INDEX IF NOT EXISTS ix_ct_orders_created ON ct_orders(created_at);
CREATE TABLE IF NOT EXISTS ct_notes (               -- what was done about an order; never changed or deleted
  id INTEGER PRIMARY KEY,
  order_ref TEXT NOT NULL REFERENCES ct_orders(order_ref),
  action TEXT NOT NULL CHECK (action IN ('BRANCH','DRIVER','CUSTOMER','LOCATE','OTHER')),
  note TEXT,
  created_by INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS ix_ct_notes_order ON ct_notes(order_ref);
`;

module.exports = { SQL };
