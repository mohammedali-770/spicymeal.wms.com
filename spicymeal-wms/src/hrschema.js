'use strict';
// Tables of the HR section: employee files, documents, attendance, leave, overtime, payroll, advances and letters.
// Everything hangs from the existing staff list (staff.id). Nothing here is ever deleted: a mistake is cancelled
// or reversed with a reason and the original stays on record. Money is whole halalas, like the rest of the system.
const SQL = `
-- The HR part of a person's file. One row per person in the staff list.
CREATE TABLE IF NOT EXISTS hr_profiles (
  staff_id INTEGER PRIMARY KEY REFERENCES staff(id),
  name_ar TEXT,
  nationality TEXT,
  saudi INTEGER NOT NULL DEFAULT 0,
  birth_date TEXT,
  gender TEXT CHECK (gender IS NULL OR gender IN ('M','F')),
  mobile TEXT,
  emergency_name TEXT,
  emergency_phone TEXT,
  id_number TEXT,
  passport_no TEXT,
  border_no TEXT,
  manager_staff_id INTEGER REFERENCES staff(id),
  start_date TEXT,
  probation_end TEXT,
  contract_type TEXT CHECK (contract_type IS NULL OR contract_type IN ('FIXED','OPEN')),
  contract_start TEXT,
  contract_end TEXT,
  weekly_hours REAL,
  work_start TEXT,
  work_end TEXT,
  work_days TEXT,
  bank_name TEXT,
  iban TEXT,
  gosi_no TEXT,
  gosi_date TEXT,
  geo_free INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL,
  updated_by INTEGER REFERENCES users(id),
  CHECK (manager_staff_id IS NULL OR manager_staff_id <> staff_id)
);
CREATE INDEX IF NOT EXISTS hr_profiles_mgr ON hr_profiles(manager_staff_id);
-- Pay. Never changed in place: a change is a new row with the date it starts from and a reason.
CREATE TABLE IF NOT EXISTS hr_salaries (
  id INTEGER PRIMARY KEY,
  staff_id INTEGER NOT NULL REFERENCES staff(id),
  effective_from TEXT NOT NULL,
  basic_h INTEGER NOT NULL CHECK (basic_h >= 0),
  housing_h INTEGER NOT NULL DEFAULT 0 CHECK (housing_h >= 0),
  transport_h INTEGER NOT NULL DEFAULT 0 CHECK (transport_h >= 0),
  food_h INTEGER NOT NULL DEFAULT 0 CHECK (food_h >= 0),
  other_h INTEGER NOT NULL DEFAULT 0 CHECK (other_h >= 0),
  reason TEXT NOT NULL,
  created_by INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS hr_salaries_staff ON hr_salaries(staff_id, effective_from);
CREATE TRIGGER IF NOT EXISTS hr_salaries_no_update BEFORE UPDATE ON hr_salaries
BEGIN SELECT RAISE(ABORT, 'salary rows are never changed: add a new one'); END;
CREATE TRIGGER IF NOT EXISTS hr_salaries_no_delete BEFORE DELETE ON hr_salaries
BEGIN SELECT RAISE(ABORT, 'salary rows are never deleted'); END;
-- Which login belongs to which person (an employee's own login, or a manager's).
CREATE TABLE IF NOT EXISTS hr_logins (
  user_id INTEGER PRIMARY KEY REFERENCES users(id),
  staff_id INTEGER NOT NULL UNIQUE REFERENCES staff(id),
  linked_by INTEGER REFERENCES users(id),
  linked_at TEXT NOT NULL
);
-- Documents in a person's file. A renewed document replaces the old one, which stays on record.
CREATE TABLE IF NOT EXISTS hr_documents (
  id INTEGER PRIMARY KEY,
  staff_id INTEGER NOT NULL REFERENCES staff(id),
  kind TEXT NOT NULL CHECK (kind IN ('ID','IQAMA','PASSPORT','CONTRACT','HEALTH','LICENCE','QUALIFICATION','OTHER')),
  number TEXT,
  issue_date TEXT,
  expiry_date TEXT,
  file_name TEXT,
  original_name TEXT,
  mime TEXT,
  size INTEGER,
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('PENDING','ACTIVE','REPLACED','REFUSED','REMOVED')),
  note TEXT,
  uploaded_by INTEGER NOT NULL REFERENCES users(id),
  uploaded_at TEXT NOT NULL,
  decided_by INTEGER REFERENCES users(id),
  decided_at TEXT
);
CREATE INDEX IF NOT EXISTS hr_documents_staff ON hr_documents(staff_id, kind);
CREATE TRIGGER IF NOT EXISTS hr_documents_no_delete BEFORE DELETE ON hr_documents
BEGIN SELECT RAISE(ABORT, 'documents are never deleted'); END;
-- Where each workplace is on the map, and how close a person must be to clock in there.
CREATE TABLE IF NOT EXISTS hr_sites (
  id INTEGER PRIMARY KEY,
  branch_id INTEGER UNIQUE REFERENCES branches(id),
  workplace TEXT UNIQUE COLLATE NOCASE,
  lat REAL NOT NULL,
  lng REAL NOT NULL,
  radius_m INTEGER NOT NULL DEFAULT 100 CHECK (radius_m BETWEEN 20 AND 2000),
  updated_by INTEGER REFERENCES users(id),
  updated_at TEXT NOT NULL,
  CHECK ((branch_id IS NULL) <> (workplace IS NULL))
);
-- The phone each person clocks in from. A new phone waits for HR.
CREATE TABLE IF NOT EXISTS hr_devices (
  id INTEGER PRIMARY KEY,
  staff_id INTEGER NOT NULL REFERENCES staff(id),
  device_key TEXT NOT NULL,
  label TEXT,
  status TEXT NOT NULL CHECK (status IN ('PENDING','APPROVED','REFUSED','REPLACED')),
  created_at TEXT NOT NULL,
  decided_by INTEGER REFERENCES users(id),
  decided_at TEXT,
  UNIQUE (staff_id, device_key)
);
-- Every clock in and clock out. A wrong punch is voided with a reason, never deleted.
CREATE TABLE IF NOT EXISTS hr_punches (
  id INTEGER PRIMARY KEY,
  staff_id INTEGER NOT NULL REFERENCES staff(id),
  kind TEXT NOT NULL CHECK (kind IN ('IN','OUT')),
  at TEXT NOT NULL,
  day TEXT NOT NULL,
  source TEXT NOT NULL CHECK (source IN ('APP','FIX')),
  device_time TEXT,
  sent_late INTEGER NOT NULL DEFAULT 0,
  lat REAL,
  lng REAL,
  accuracy_m REAL,
  distance_m REAL,
  site_id INTEGER REFERENCES hr_sites(id),
  selfie TEXT,
  flags TEXT,
  fix_id INTEGER,
  created_by INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL,
  void_at TEXT,
  void_by INTEGER REFERENCES users(id),
  void_reason TEXT
);
CREATE INDEX IF NOT EXISTS hr_punches_staff ON hr_punches(staff_id, day);
CREATE TRIGGER IF NOT EXISTS hr_punches_no_delete BEFORE DELETE ON hr_punches
BEGIN SELECT RAISE(ABORT, 'punches are never deleted'); END;
-- Requests that go to the direct manager and then HR: leave, attendance fixes, overtime, advances, letters, devices.
-- status: MANAGER (waiting for the manager) → HR (waiting for HR) → [CFO] → APPROVED; or REFUSED / CANCELLED.
CREATE TABLE IF NOT EXISTS hr_requests (
  id INTEGER PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('LEAVE','FIX','OVERTIME','ADVANCE','LETTER')),
  staff_id INTEGER NOT NULL REFERENCES staff(id),
  status TEXT NOT NULL CHECK (status IN ('MANAGER','HR','CFO','APPROVED','REFUSED','CANCELLED')),
  data TEXT NOT NULL DEFAULT '{}',
  reason TEXT,
  created_by INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS hr_requests_staff ON hr_requests(staff_id, kind);
CREATE INDEX IF NOT EXISTS hr_requests_status ON hr_requests(status);
CREATE TABLE IF NOT EXISTS hr_request_steps (
  id INTEGER PRIMARY KEY,
  request_id INTEGER NOT NULL REFERENCES hr_requests(id),
  step TEXT NOT NULL,
  decision TEXT NOT NULL,
  note TEXT,
  data TEXT,
  by_user INTEGER NOT NULL REFERENCES users(id),
  at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS hr_request_steps_r ON hr_request_steps(request_id);
CREATE TRIGGER IF NOT EXISTS hr_request_steps_no_delete BEFORE DELETE ON hr_request_steps
BEGIN SELECT RAISE(ABORT, 'request history is never deleted'); END;
-- Leave types (start from the Saudi Labor Law defaults; HR can change or switch them off).
CREATE TABLE IF NOT EXISTS hr_leave_types (
  id INTEGER PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  name_ar TEXT,
  days INTEGER NOT NULL DEFAULT 0,
  days_after5 INTEGER,
  per TEXT NOT NULL DEFAULT 'YEAR' CHECK (per IN ('YEAR','EVENT','ONCE')),
  pay TEXT NOT NULL DEFAULT 'FULL' CHECK (pay IN ('FULL','UNPAID','SICK')),
  counts TEXT NOT NULL DEFAULT 'WORK' CHECK (counts IN ('WORK','CAL')),
  needs_doc INTEGER NOT NULL DEFAULT 0,
  min_service_months INTEGER NOT NULL DEFAULT 0,
  gender TEXT CHECK (gender IS NULL OR gender IN ('M','F')),
  carry_max INTEGER,
  active INTEGER NOT NULL DEFAULT 1,
  sort INTEGER NOT NULL DEFAULT 0,
  updated_by INTEGER REFERENCES users(id),
  updated_at TEXT
);
-- Opening leave balances entered by HR at go-live (days left on that date).
CREATE TABLE IF NOT EXISTS hr_leave_opening (
  staff_id INTEGER NOT NULL REFERENCES staff(id),
  type_id INTEGER NOT NULL REFERENCES hr_leave_types(id),
  as_of TEXT NOT NULL,
  days REAL NOT NULL,
  set_by INTEGER NOT NULL REFERENCES users(id),
  set_at TEXT NOT NULL,
  PRIMARY KEY (staff_id, type_id)
);
CREATE TABLE IF NOT EXISTS hr_holidays (
  day TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  set_by INTEGER REFERENCES users(id),
  set_at TEXT NOT NULL
);
-- A month of attendance closed by HR before payroll. Reopening is recorded.
CREATE TABLE IF NOT EXISTS hr_months (
  month TEXT PRIMARY KEY,
  closed INTEGER NOT NULL DEFAULT 1,
  closed_by INTEGER REFERENCES users(id),
  closed_at TEXT,
  reopened_by INTEGER REFERENCES users(id),
  reopened_at TEXT,
  reopen_reason TEXT
);
-- Payroll: one run a month. DRAFT → CHECKED (accounts) → APPROVED (CFO, locked) → PAID. CANCELLED keeps the record.
CREATE TABLE IF NOT EXISTS hr_payruns (
  id INTEGER PRIMARY KEY,
  month TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('DRAFT','CHECKED','APPROVED','PAID','CANCELLED')),
  pay_date TEXT,
  gross_h INTEGER NOT NULL DEFAULT 0,
  deductions_h INTEGER NOT NULL DEFAULT 0,
  net_h INTEGER NOT NULL DEFAULT 0,
  gosi_er_h INTEGER NOT NULL DEFAULT 0,
  people INTEGER NOT NULL DEFAULT 0,
  created_by INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL,
  checked_by INTEGER REFERENCES users(id),
  checked_at TEXT,
  approved_by INTEGER REFERENCES users(id),
  approved_at TEXT,
  paid_by INTEGER REFERENCES users(id),
  paid_at TEXT,
  paid_date TEXT,
  cancelled_by INTEGER REFERENCES users(id),
  cancelled_at TEXT,
  cancel_reason TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS ux_hr_payrun_month ON hr_payruns(month) WHERE status <> 'CANCELLED';
CREATE TABLE IF NOT EXISTS hr_payrun_lines (
  run_id INTEGER NOT NULL REFERENCES hr_payruns(id),
  staff_id INTEGER NOT NULL REFERENCES staff(id),
  branch_id INTEGER REFERENCES branches(id),
  department TEXT,
  basic_h INTEGER NOT NULL DEFAULT 0,
  allowances_h INTEGER NOT NULL DEFAULT 0,
  overtime_h INTEGER NOT NULL DEFAULT 0,
  additions_h INTEGER NOT NULL DEFAULT 0,
  absence_h INTEGER NOT NULL DEFAULT 0,
  late_h INTEGER NOT NULL DEFAULT 0,
  sick_h INTEGER NOT NULL DEFAULT 0,
  other_ded_h INTEGER NOT NULL DEFAULT 0,
  gosi_emp_h INTEGER NOT NULL DEFAULT 0,
  gosi_er_h INTEGER NOT NULL DEFAULT 0,
  advance_h INTEGER NOT NULL DEFAULT 0,
  gross_h INTEGER NOT NULL DEFAULT 0,
  net_h INTEGER NOT NULL DEFAULT 0,
  detail TEXT NOT NULL DEFAULT '{}',
  PRIMARY KEY (run_id, staff_id)
);
-- One-off additions and deductions HR adds to a run (bonus, penalty…), each with a reason.
CREATE TABLE IF NOT EXISTS hr_payrun_items (
  id INTEGER PRIMARY KEY,
  run_id INTEGER NOT NULL REFERENCES hr_payruns(id),
  staff_id INTEGER NOT NULL REFERENCES staff(id),
  kind TEXT NOT NULL CHECK (kind IN ('ADD','DEDUCT')),
  amount_h INTEGER NOT NULL CHECK (amount_h > 0),
  reason TEXT NOT NULL,
  created_by INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL,
  removed_at TEXT,
  removed_by INTEGER REFERENCES users(id)
);
-- Lateness in a run: whether HR takes it from this person's pay. No row: the HR setting decides.
CREATE TABLE IF NOT EXISTS hr_payrun_late (
  run_id INTEGER NOT NULL REFERENCES hr_payruns(id),
  staff_id INTEGER NOT NULL REFERENCES staff(id),
  deduct INTEGER NOT NULL CHECK (deduct IN (0,1)),
  set_by INTEGER NOT NULL REFERENCES users(id),
  set_at TEXT NOT NULL,
  PRIMARY KEY (run_id, staff_id)
);
-- Salary advances: paid out once, repaid by monthly deduction. A paused month is recorded.
CREATE TABLE IF NOT EXISTS hr_advances (
  id INTEGER PRIMARY KEY,
  request_id INTEGER UNIQUE REFERENCES hr_requests(id),
  staff_id INTEGER NOT NULL REFERENCES staff(id),
  amount_h INTEGER NOT NULL CHECK (amount_h > 0),
  months INTEGER NOT NULL CHECK (months BETWEEN 1 AND 24),
  first_month TEXT NOT NULL,
  paid_date TEXT,
  paid_by INTEGER REFERENCES users(id),
  method TEXT,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS hr_advance_pauses (
  advance_id INTEGER NOT NULL REFERENCES hr_advances(id),
  month TEXT NOT NULL,
  reason TEXT NOT NULL,
  set_by INTEGER NOT NULL REFERENCES users(id),
  set_at TEXT NOT NULL,
  PRIMARY KEY (advance_id, month)
);
-- Cashier custody: the change money a cashier carries, given when the contract is signed and handed back on leaving.
-- What someone holds is what was given less what was returned. A mistake is cancelled with a reason, never deleted.
CREATE TABLE IF NOT EXISTS hr_custody (
  id INTEGER PRIMARY KEY,
  staff_id INTEGER NOT NULL REFERENCES staff(id),
  kind TEXT NOT NULL CHECK (kind IN ('GIVEN','RETURNED')),
  amount_h INTEGER NOT NULL CHECK (amount_h > 0),
  day TEXT NOT NULL,
  note TEXT,
  created_by INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL,
  cancelled_at TEXT,
  cancelled_by INTEGER REFERENCES users(id),
  cancel_reason TEXT
);
CREATE INDEX IF NOT EXISTS hr_custody_staff ON hr_custody(staff_id, day);
CREATE TRIGGER IF NOT EXISTS hr_custody_no_delete BEFORE DELETE ON hr_custody
BEGIN SELECT RAISE(ABORT, 'custody records are never deleted'); END;
-- Final settlements made when someone leaves.
CREATE TABLE IF NOT EXISTS hr_settlements (
  id INTEGER PRIMARY KEY,
  staff_id INTEGER NOT NULL REFERENCES staff(id),
  last_day TEXT NOT NULL,
  reason TEXT NOT NULL CHECK (reason IN ('RESIGNED','ENDED','DISMISSED_ART80','CONTRACT_END','OTHER')),
  detail TEXT NOT NULL,
  gratuity_h INTEGER NOT NULL,
  leave_pay_h INTEGER NOT NULL,
  advances_h INTEGER NOT NULL,
  total_h INTEGER NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('DRAFT','APPROVED','PAID','CANCELLED')),
  created_by INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL,
  approved_by INTEGER REFERENCES users(id),
  approved_at TEXT,
  paid_date TEXT
);
-- Letters issued to employees (salary certificate, employment, experience).
CREATE TABLE IF NOT EXISTS hr_letters (
  id INTEGER PRIMARY KEY,
  request_id INTEGER UNIQUE REFERENCES hr_requests(id),
  staff_id INTEGER NOT NULL REFERENCES staff(id),
  kind TEXT NOT NULL CHECK (kind IN ('SALARY','EMPLOYMENT','EXPERIENCE')),
  addressee TEXT,
  lang TEXT NOT NULL DEFAULT 'en' CHECK (lang IN ('en','ar')),
  ref_no TEXT NOT NULL UNIQUE,
  body TEXT NOT NULL,
  issued_by INTEGER NOT NULL REFERENCES users(id),
  issued_at TEXT NOT NULL
);
-- Who looked at whose pay (anyone other than the employee themself).
CREATE TABLE IF NOT EXISTS hr_pay_views (
  id INTEGER PRIMARY KEY,
  staff_id INTEGER NOT NULL REFERENCES staff(id),
  what TEXT NOT NULL,
  by_user INTEGER NOT NULL REFERENCES users(id),
  at TEXT NOT NULL
);
CREATE TRIGGER IF NOT EXISTS hr_pay_views_no_delete BEFORE DELETE ON hr_pay_views
BEGIN SELECT RAISE(ABORT, 'the pay view log is never deleted'); END;
-- Performance reviews: one for a person and a period, written by HR or the direct manager. The person does not see them.
CREATE TABLE IF NOT EXISTS hr_reviews (
  id INTEGER PRIMARY KEY,
  staff_id INTEGER NOT NULL REFERENCES staff(id),
  period_from TEXT NOT NULL,
  period_to TEXT NOT NULL,
  scores TEXT NOT NULL DEFAULT '{}',
  overall_x10 INTEGER NOT NULL,
  facts TEXT NOT NULL DEFAULT '{}',
  strengths TEXT,
  improve TEXT,
  goals TEXT,
  by_user INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS hr_reviews_staff ON hr_reviews(staff_id, period_to);
-- Written warnings. The letter is kept as it was issued; a warning is withdrawn, never removed.
CREATE TABLE IF NOT EXISTS hr_warnings (
  id INTEGER PRIMARY KEY,
  staff_id INTEGER NOT NULL REFERENCES staff(id),
  level TEXT NOT NULL CHECK (level IN ('FIRST','SECOND','FINAL')),
  reason_kind TEXT NOT NULL CHECK (reason_kind IN ('LATE','ABSENCE','CONDUCT','PERFORMANCE','HYGIENE','CASH','RULES','OTHER')),
  incident_date TEXT NOT NULL,
  details TEXT NOT NULL,
  expected TEXT,
  lang TEXT NOT NULL DEFAULT 'en' CHECK (lang IN ('en','ar')),
  ref_no TEXT NOT NULL UNIQUE,
  body TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'ISSUED' CHECK (status IN ('ISSUED','WITHDRAWN')),
  issued_by INTEGER NOT NULL REFERENCES users(id),
  issued_at TEXT NOT NULL,
  seen_at TEXT,
  read_at TEXT,
  withdrawn_by INTEGER REFERENCES users(id),
  withdrawn_at TEXT,
  withdraw_reason TEXT
);
CREATE INDEX IF NOT EXISTS hr_warnings_staff ON hr_warnings(staff_id, issued_at);
-- Who opened whose reviews and warnings (anyone other than the employee themself).
CREATE TABLE IF NOT EXISTS hr_record_views (
  id INTEGER PRIMARY KEY,
  staff_id INTEGER NOT NULL REFERENCES staff(id),
  what TEXT NOT NULL CHECK (what IN ('FILE','REVIEW','WARNING')),
  record_id INTEGER,
  by_user INTEGER NOT NULL REFERENCES users(id),
  at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS hr_record_views_staff ON hr_record_views(staff_id, at);
CREATE TRIGGER IF NOT EXISTS hr_record_views_no_delete BEFORE DELETE ON hr_record_views
BEGIN SELECT RAISE(ABORT, 'the log of who opened reviews and warnings is never deleted'); END;
-- The reference photo HR keeps in each employee file, shown beside the clock-in selfies so a manager can tell
-- whether the right person clocked in. Seen only by those who may see the selfies: HR, the direct manager, the person.
CREATE TABLE IF NOT EXISTS hr_photos (
  staff_id INTEGER PRIMARY KEY REFERENCES staff(id),
  file_name TEXT NOT NULL,
  set_by INTEGER NOT NULL REFERENCES users(id),
  set_at TEXT NOT NULL
);
-- Best branch and best employee of a month, chosen by HR from the ERP's own numbers. An award is withdrawn, never removed.
CREATE TABLE IF NOT EXISTS hr_awards (
  id INTEGER PRIMARY KEY,
  month TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('BRANCH','EMPLOYEE')),
  branch_id INTEGER REFERENCES branches(id),
  staff_id INTEGER REFERENCES staff(id),
  score INTEGER,
  place INTEGER,
  facts TEXT NOT NULL DEFAULT '{}',
  message TEXT,
  why TEXT,
  status TEXT NOT NULL DEFAULT 'GIVEN' CHECK (status IN ('GIVEN','WITHDRAWN')),
  given_by INTEGER NOT NULL REFERENCES users(id),
  given_at TEXT NOT NULL,
  withdrawn_by INTEGER REFERENCES users(id),
  withdrawn_at TEXT,
  withdrawn_reason TEXT,
  CHECK ((kind='BRANCH' AND branch_id IS NOT NULL AND staff_id IS NULL) OR (kind='EMPLOYEE' AND staff_id IS NOT NULL AND branch_id IS NULL))
);
CREATE UNIQUE INDEX IF NOT EXISTS ux_hr_awards_given ON hr_awards(month, kind) WHERE status='GIVEN';
`;

module.exports = { SQL };
