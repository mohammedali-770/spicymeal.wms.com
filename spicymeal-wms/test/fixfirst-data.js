'use strict';
// Made-up work (all marked TEST) for the Fix First list: something for every line of it.
const S = require('../src/services');
const CK = require('../src/checklists');
const TW = require('../src/tillwatch');

module.exports = function seedFixFirst(db) {
  const t = S.today(), day = (n) => S.addDays(t, n), at = (n) => new Date(Date.now() + n * 864e5).toISOString();
  const user = (role) => db.prepare('SELECT * FROM users WHERE role=? ORDER BY id LIMIT 1').get(role);
  const adm = user('ADMIN'), cfo = user('CFO'), acc = user('ACCOUNTANT');
  const [b1, b2, b3, b4] = db.prepare('SELECT id, branch_name FROM branches WHERE active=1 ORDER BY id LIMIT 4').all();
  const run = (sql, ...p) => Number(db.prepare(sql).run(...p).lastInsertRowid);
  const supplier = (name) => run('INSERT INTO suppliers (supplier_name, active) VALUES (?,1)', name);
  const s1 = supplier('TEST Al Noor Poultry'), s2 = supplier('TEST Riyadh Packaging'), s3 = supplier('TEST Fresh Greens'), s4 = supplier('TEST Spice House');

  // supplier payments: late, due this week, waiting for the CFO, waiting for the administrator
  let no = 0;
  const pay = (sup, total, due, status, owner = 0) => run(`INSERT INTO payment_requests (number, supplier_id, status, subtotal_h, vat_h, total_h, due_date, needs_owner, created_by, created_at)
    VALUES (?,?,?,?,0,?,?,?,?,?)`, `TEST-PR-${++no}`, sup, status, total, total, due, owner, acc.id, at(-9));
  pay(s1, 1845000, day(-6), 'APPROVED'); pay(s2, 320050, day(-2), 'APPROVED'); pay(s3, 90000, day(3), 'APPROVED');
  pay(s4, 412500, day(5), 'SUBMITTED'); pay(s1, 6400000, day(6), 'APPROVED', 1);
  run("INSERT INTO purchase_orders (number, supplier_id, warehouse_id, status, order_date, total_h, created_by, created_at) VALUES ('TEST-PO-1',?,1,'PENDING_APPROVAL',?,250000,?,?)", s4, day(-1), adm.id, at(-1));

  // a branch order for yesterday that nobody accepted; one for today (no cut-off time is set) and one for tomorrow are not late
  const order = (b, d) => run("INSERT INTO orders (branch_id, warehouse_id, order_date, status, created_by, created_at) VALUES (?,1,?,'SUBMITTED',?,?)", b.id, d, adm.id, at(-1));
  order(b2, day(-1)); order(b3, day(0)); order(b4, day(1));

  // till closings: one far short, one with a small difference, old cash that nobody collected
  for (const [id, b] of [['TEST-L1', b1], ['TEST-L2', b2]]) run('INSERT INTO lw_branches (lw_id, name_en, branch_id, ignored, seen_at) VALUES (?,?,?,0,?)', id, b.branch_name, b.id, at(-30));
  const closing = (id, lw, d, cash, diff) => run('INSERT INTO lw_closings (closing_id, lw_branch, business_date, terminal, closed_at, closed_by, sales_h, cash_system_h, cash_counted_h, difference_h, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)',
    id, lw, d, 'TEST till', at(-1), 'TEST cashier', cash, cash, cash + diff, diff, at(-1));
  closing('TEST-C1', 'TEST-L1', day(-1), 150000, -23500); closing('TEST-C2', 'TEST-L2', day(-1), 90000, -1500);
  closing('TEST-C3', 'TEST-L2', day(-5), 210000, 0); closing('TEST-C4', 'TEST-L1', day(-20), 100000, 0);
  const h = run('INSERT INTO cash_handovers (lw_branch, received_on, expected_h, counted_h, received_by, received_at) VALUES (?,?,?,?,?,?)', 'TEST-L1', day(-10), 100000, 100000, adm.id, at(-10));
  db.prepare('INSERT INTO cash_handover_closings (handover_id, closing_id, expected_h) VALUES (?,?,?)').run(h, 'TEST-C4', 100000);

  // papers: one ended, one about to end, one far away
  const paper = (title, d) => run("INSERT INTO maint_documents (doc_type, title, location_type, branch_id, expires_on, remind_days, active, updated_at) VALUES ('MUNICIPAL_LICENSE',?,'BRANCH',?,?,30,1,?)", title, b1.id, d, at(-30));
  paper('TEST Municipal licence', day(-4)); paper('TEST Civil defence certificate', day(5)); paper('TEST Health card', day(200));

  // a request to the administrator that is late
  const req = run("INSERT INTO msg_threads (subject, kind, status, assignee_id, due_date, created_by, created_at, updated_at) VALUES ('TEST Approve the new uniform','REQUEST','OPEN',?,?,?,?,?)", adm.id, day(-3), acc.id, at(-8), at(-8));
  run('INSERT INTO msg_members (thread_id, user_id, added_at) VALUES (?,?,?)', req, adm.id, at(-8));

  // yesterday's opening checklist: one branch did it and found a problem, the others missed it
  const y = S.addDays(CK.businessDay(), -1);
  const tpl = run("INSERT INTO chk_templates (name, name_ar, kind, days, all_branches, active, starts_on, created_at, updated_at) VALUES ('TEST Opening','تجربة الافتتاح','OPENING','0123456',1,1,?,?,?)", y, `${y}T01:00:00.000Z`, `${y}T01:00:00.000Z`);
  const item = run("INSERT INTO chk_items (template_id, position, text_en, text_ar) VALUES (?,1,'TEST Is the fridge cold?','هل الثلاجة باردة؟')", tpl);
  const r = run("INSERT INTO chk_runs (template_id, branch_id, run_date, status, started_at, done_at, done_by) VALUES (?,?,?,'DONE',?,?,?)", tpl, b1.id, y, `${y}T07:00:00.000Z`, `${y}T07:20:00.000Z`, adm.id);
  run("INSERT INTO chk_answers (run_id, item_id, value, result, note, answered_by, answered_at) VALUES (?,?,0,'FAIL','TEST fridge at 9 degrees',?,?)", r, item, adm.id, `${y}T07:10:00.000Z`);

  // a licence of our own systems that ended, one ending soon
  for (const [n, d] of [['TEST SMS service', day(2)], ['TEST Card machines contract', day(14)]]) run('INSERT INTO sys_licences (name, ends_on, created_at) VALUES (?,?,?)', n, d, at(-30));
  TW.evaluate(db);

  // one serious sales alert
  run('INSERT INTO si_alert_runs (target_biz_date, generated_at, total) VALUES (?,?,1)', day(-1), at(0));
  db.prepare("INSERT INTO si_alerts (alert_key, rule, lw_branch, subject, category, severity, title_en, title_ar, first_detected_at, detected_at, first_target, last_target) VALUES ('test1','branch_drop','TEST-L2','','Sales','High',?,?,?,?,?,?)")
    .run(`${b2.branch_name}: sales 41% below the usual`, `${b2.branch_name}: المبيعات أقل من المعتاد بنسبة 41%`, at(-2), at(0), day(-2), day(-1));
  return { adm, cfo, acc, b1, b2, b3, b4, day, y };
};
