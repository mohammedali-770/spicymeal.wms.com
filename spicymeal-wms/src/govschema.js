'use strict';
// Tables of the GR (Government Relations) section: the GR to-do list and the government fees paid.
// The papers themselves stay where they already were: employee documents in HR (hr_documents) and
// licences, certificates and vehicle papers in Maintenance (maint_documents). Nothing here is deleted:
// a task or a fee is cancelled with a reason and stays on record.
const SQL = `
-- One piece of government work: renewing an Iqama, an exit re-entry visa, a licence renewal...
CREATE TABLE IF NOT EXISTS gr_tasks (
  id INTEGER PRIMARY KEY,
  number TEXT NOT NULL UNIQUE,
  kind TEXT NOT NULL CHECK (kind IN ('IQAMA_RENEWAL','WORK_PERMIT','EXIT_REENTRY','FINAL_EXIT','PASSPORT','HEALTH_CERT','DRIVING_LICENCE','LICENCE_RENEWAL','VEHICLE','OTHER')),
  title TEXT NOT NULL,
  staff_id INTEGER REFERENCES staff(id),            -- the employee it is for, if any
  hr_document_id INTEGER REFERENCES hr_documents(id),
  maint_document_id INTEGER REFERENCES maint_documents(id),
  branch_id INTEGER REFERENCES branches(id),        -- the branch it is for, if any
  due_date TEXT NOT NULL,
  return_by TEXT,                                   -- exit re-entry: the day the person must be back
  gov_ref TEXT,                                     -- the government transaction / application number
  status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN','WAITING','DONE','CANCELLED')),
  notes TEXT,
  created_by INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL,
  updated_by INTEGER REFERENCES users(id),
  updated_at TEXT,
  closed_by INTEGER REFERENCES users(id),
  closed_at TEXT,
  close_note TEXT
);
CREATE INDEX IF NOT EXISTS gr_tasks_status ON gr_tasks(status, due_date);
-- A government fee paid (Qiwa, Muqeem, Balady...). GR records it; accounts post it to the books
-- by choosing the bank or cash account it was paid from.
CREATE TABLE IF NOT EXISTS gr_fees (
  id INTEGER PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  task_id INTEGER REFERENCES gr_tasks(id),
  category_id INTEGER NOT NULL REFERENCES expense_categories(id),
  amount_h INTEGER NOT NULL CHECK (amount_h > 0),
  fee_date TEXT NOT NULL,
  branch_id INTEGER REFERENCES branches(id),
  receipt_no TEXT,                                  -- SADAD or receipt number
  description TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'RECORDED' CHECK (status IN ('RECORDED','POSTED','CANCELLED')),
  account_id INTEGER REFERENCES gl_accounts(id),    -- set by accounts when posting
  created_by INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL,
  posted_by INTEGER REFERENCES users(id),
  posted_at TEXT,
  cancelled_by INTEGER REFERENCES users(id),
  cancelled_at TEXT,
  cancel_reason TEXT
);
CREATE INDEX IF NOT EXISTS gr_fees_status ON gr_fees(status, fee_date);
`;

module.exports = { SQL };
