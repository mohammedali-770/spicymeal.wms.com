'use strict';
// Fix First (fixfirst.js) on made-up work (all marked TEST): what is on the list, in which order, for whom, that a line goes
// away when the work is done, and that one source that cannot be read never hides the others.
const test = require('node:test');
const assert = require('node:assert/strict');
const { openDb } = require('../src/db');
const FF = require('../src/fixfirst');
const S = require('../src/services');
const seed = require('./fixfirst-data');
const SL = require('../src/sales');
const { createServer } = require('../src/server');
const crypto = require('node:crypto');

const keys = (r) => r.lines.map((l) => `${l.level} ${l.key} ${l.n}`);
const line = (r, key) => r.lines.find((l) => l.key === key);

test('fix first: an empty ERP has nothing to fix', () => {
  const { db } = openDb(':memory:');
  for (const role of ['ADMIN', 'CFO']) {
    const r = FF.list(db, db.prepare('SELECT * FROM users WHERE role=? ORDER BY id LIMIT 1').get(role));
    assert.deepEqual([r.lines, r.failed], [[], []]);
  }
});

test('fix first: what is late comes first, then what waits for the reader, then what is coming; each role sees its own', () => {
  const { db } = openDb(':memory:');
  const c = seed(db);
  const branches = db.prepare('SELECT COUNT(*) n FROM branches WHERE active=1').get().n;
  const a = FF.list(db, c.adm), f = FF.list(db, c.cfo);
  assert.deepEqual([a.failed, f.failed], [[], []]);
  assert.deepEqual(keys(a), ['NOW TILLS 1', 'NOW ORDERS_LATE 1', 'NOW BILLS_LATE 2', 'NOW CASH_LATE 1', 'NOW TILL_DIFF 1', 'NOW PAPERS_ENDED 1', 'NOW MY_REQUESTS_LATE 1',
    'TODAY PAY_APPROVE 1', 'TODAY PO_APPROVE 1', 'TODAY SALES_ALERTS 1', `TODAY LISTS_MISSED ${branches - 1}`, 'TODAY LISTS_PROBLEMS 1', 'SOON PAPERS_SOON 1', 'SOON TILLS_WATCH 1', 'SOON BILLS_WEEK 2']);
  assert.deepEqual(keys(f), ['NOW TILLS 1', 'NOW ORDERS_LATE 1', 'NOW BILLS_LATE 2', 'NOW CASH_LATE 1', 'NOW TILL_DIFF 1',
    'TODAY PAY_APPROVE 1', 'TODAY PO_APPROVE 1', 'TODAY SALES_ALERTS 1', `TODAY LISTS_MISSED ${branches - 1}`, 'TODAY LISTS_PROBLEMS 1', 'SOON TILLS_WATCH 1', 'SOON BILLS_WEEK 2']);

  // the figures behind the lines
  const late = line(a, 'BILLS_LATE');
  assert.deepEqual([late.amount_h, late.names, late.date], [2165050, ['TEST Al Noor Poultry', 'TEST Riyadh Packaging'], c.day(-6)]);
  assert.deepEqual([late.href, line(f, 'BILLS_LATE').href], ['#/supplier-accounts', '#/payables']);
  // what waits for the reader's own approval is on that line only, not a second time as a bill
  assert.deepEqual([line(a, 'BILLS_WEEK').amount_h, line(f, 'BILLS_WEEK').amount_h], [90000 + 412500, 90000 + 6400000]);
  const cash = line(a, 'CASH_LATE');
  assert.deepEqual([cash.amount_h, cash.names, cash.date], [210000, [c.b2.branch_name], c.day(-5)]);
  assert.deepEqual([line(a, 'TILL_DIFF').amount_h, line(a, 'TILL_DIFF').names], [23500, [c.b1.branch_name]]);
  assert.deepEqual(line(a, 'PAPERS_ENDED').names, [`TEST Municipal licence: ${c.b1.branch_name}`]);
  assert.equal(line(a, 'MY_REQUESTS_LATE').href.startsWith('#/inbox/'), true);
  // the administrator approves what the CFO has approved and is above the limit; the CFO what accounts sent
  assert.deepEqual([line(a, 'PAY_APPROVE').amount_h, line(f, 'PAY_APPROVE').amount_h], [6400000, 412500]);
  const missed = line(a, 'LISTS_MISSED');
  assert.deepEqual([missed.names.length, missed.more, missed.href], [3, branches - 4, `#/checklists?from=${c.y}&to=${c.y}`]);
  assert.match(line(a, 'SALES_ALERTS').title_ar, /41%/);
});

test('fix first: a line goes away when the work is done, and small or handled things are never on it', () => {
  const { db } = openDb(':memory:');
  const c = seed(db);
  db.exec("UPDATE payment_requests SET status='PAID'"); db.exec("UPDATE orders SET status='ACCEPTED'");
  db.exec("UPDATE purchase_orders SET status='APPROVED'"); db.exec("UPDATE msg_threads SET status='DONE'");
  SL.reviewClosing(db, c.cfo, { closing_id: 'TEST-C1', status: 'OK', note: 'TEST counted again' });
  db.prepare("INSERT INTO si_alert_triage (alert_key, status, at) VALUES ('test1','resolved',?)").run(S.now());
  const soon = db.prepare("SELECT id FROM maint_documents WHERE title LIKE '%Civil%'").get().id;
  db.prepare("INSERT INTO users (name, email, password_hash, role) VALUES ('TEST GR','test.gr','x','GR_OFFICER')").run();
  require('../src/gov').createTask(db, db.prepare("SELECT * FROM users WHERE role='GR_OFFICER'").get(), { kind: 'OTHER', title: 'TEST renew it', maint_document_id: soon, due_date: c.day(3) });
  const left = FF.list(db, c.adm).lines.map((l) => l.key);
  assert.deepEqual(left, ['TILLS', 'CASH_LATE', 'PAPERS_ENDED', 'LISTS_MISSED', 'LISTS_PROBLEMS', 'TILLS_WATCH']);
});

test('fix first: a till closing counts by its cash, as on the Till closings tab, and the link shows those closings', () => {
  const { db } = openDb(':memory:');
  const c = seed(db), set = db.prepare('UPDATE lw_closings SET cash_counted_h=?, difference_h=? WHERE closing_id=?');
  const diff = () => line(FF.list(db, c.cfo), 'TILL_DIFF');
  const q = Object.fromEntries(new URLSearchParams(diff().href.split('?')[1]));
  assert.ok(SL.listClosings(db, c.cfo, q).rows.some((x) => x.closing_id === 'TEST-C1' && x.cash_diff_h === -diff().amount_h));
  set.run(150000, -50000, 'TEST-C1');   // the cash is right, only the cards differ: not a cash difference
  assert.equal(diff(), undefined);
  set.run(120000, 0, 'TEST-C1');        // cash short, cards over by the same: the total hides it, the cash does not
  assert.deepEqual([diff().n, diff().amount_h], [1, 30000]);
  set.run(140001, -9999, 'TEST-C1');
  assert.equal(diff(), undefined);
});

test('fix first: branch orders of today are late only once the ordering time is over', () => {
  const { db } = openDb(':memory:');
  const c = seed(db), n = () => line(FF.list(db, c.adm), 'ORDERS_LATE').n;
  assert.equal(n(), 1);
  db.prepare("INSERT INTO app_meta (key, value) VALUES ('orders.cutoff_time','00:01') ON CONFLICT(key) DO UPDATE SET value=excluded.value").run();   // the day before, at 00:01
  assert.equal(n(), 2);
});

test('fix first: a payment past its due date moves the approval line up; a group request and a reported problem count as on their screens', () => {
  const { db } = openDb(':memory:');
  const c = seed(db);
  db.prepare('UPDATE payment_requests SET due_date=? WHERE needs_owner=1').run(c.day(-1));
  assert.deepEqual([line(FF.list(db, c.adm), 'PAY_APPROVE').level, line(FF.list(db, c.adm), 'BILLS_LATE').n, line(FF.list(db, c.cfo), 'BILLS_LATE').n], ['NOW', 2, 3]);
  assert.equal(line(FF.list(db, c.adm), 'PAY_APPROVE').date, c.day(-1));
  db.exec('UPDATE msg_threads SET assignee_id=NULL');
  assert.equal(line(FF.list(db, c.adm), 'MY_REQUESTS_LATE').n, 1);
  db.exec('UPDATE msg_members SET archived=1');
  assert.equal(line(FF.list(db, c.adm), 'MY_REQUESTS_LATE'), undefined);
  // a checklist problem that got a maintenance job is being worked on
  const job = Number(db.prepare("INSERT INTO maint_jobs (number, kind, category, priority, title, location_type, branch_id, status, requested_by, requested_at) VALUES ('TEST-MJ-1','REQUEST','OTHER','NORMAL','TEST fridge','BRANCH',?,'OPEN',?,?)")
    .run(c.b1.id, c.adm.id, S.now()).lastInsertRowid);
  db.prepare('UPDATE chk_answers SET maint_job_id=?').run(job);
  assert.equal(line(FF.list(db, c.adm), 'LISTS_PROBLEMS'), undefined);
  // two alerts: the line names the first and says how many more there are
  db.exec(`INSERT INTO si_alerts (alert_key, rule, lw_branch, subject, category, severity, title_en, title_ar, first_detected_at, detected_at, first_target, last_target)
    SELECT 'test2', rule, lw_branch, 'x', category, severity, 'TEST second', 'تجربة', first_detected_at, detected_at, first_target, last_target FROM si_alerts WHERE alert_key='test1'`);
  assert.deepEqual([line(FF.list(db, c.adm), 'SALES_ALERTS').n, line(FF.list(db, c.adm), 'SALES_ALERTS').more], [2, 1]);
});

test('fix first: before the first cash handover, cash collection is not in use and nothing of it is late', () => {
  const { db } = openDb(':memory:');
  const c = seed(db);
  db.exec('DELETE FROM cash_handover_closings'); db.exec('DELETE FROM cash_handovers');
  assert.equal(line(FF.list(db, c.adm), 'CASH_LATE'), undefined);
});

test('fix first: complaints past their deadline, quote prices for the CFO and handbook pages to publish, each gone once it is handled', () => {
  const { db } = openDb(':memory:');
  const u = (role) => db.prepare('SELECT * FROM users WHERE role=? ORDER BY id LIMIT 1').get(role), adm = u('ADMIN'), cfo = u('CFO');
  const IG = require('../src/instagram'), CP = require('../src/complaints'), CS = require('../src/companysales'), HB = require('../src/handbook');
  const b = db.prepare('SELECT id, branch_name FROM branches WHERE active=1 ORDER BY id LIMIT 2').all(), day = (n) => S.addDays(S.today(), n);
  const says = (branch, d) => IG.addComment(db, adm, { comment_day: day(d), channel: 'INSTAGRAM', topic: 'QUALITY', branch_id: branch.id, comment_text: 'TEST cold meal' }).id;
  const old = says(b[0], -9); says(b[1], -4); says(b[1], -1);          // three days to settle one: the first two are late
  const a = () => FF.list(db, adm), f = () => FF.list(db, cfo);
  assert.deepEqual([keys(a()), keys(f()), a().failed], [['NOW COMPLAINTS_LATE 2'], [], []]);
  assert.deepEqual([line(a(), 'COMPLAINTS_LATE').names, line(a(), 'COMPLAINTS_LATE').date], [[b[0].branch_name, b[1].branch_name], day(-6)]);
  // the line opens the complaints list, which marks the same ones late
  const q = Object.fromEntries(new URLSearchParams(line(a(), 'COMPLAINTS_LATE').href.split('?')[1]));
  assert.equal(CP.list(db, adm, { complaints: '1', status: q.status }).comments.filter((c) => c.follow.late).length, 2);
  CP.save(db, adm, old, { settle: true, fault: 'BRANCH', outcome: 'TEST new meal sent' });
  assert.deepEqual(keys(a()), ['NOW COMPLAINTS_LATE 1']);

  const lead = CS.create(db, adm, { company: 'TEST Dammam Port', wants: 'TEST lunch', next_date: day(1) });
  const l = CS.saveQuote(db, adm, lead.id, { kind: 'MEALS', valid_until: day(2), price_reason: 'TEST volume', lines: [{ name: 'TEST meal', quantity: 10, unit_price: '12.00' }] });
  assert.deepEqual([keys(f()), line(f(), 'QUOTE_PRICES').names, line(f(), 'QUOTE_PRICES').amount_h], [['TODAY QUOTE_PRICES 1'], ['TEST Dammam Port'], 12000]);
  assert.equal(line(a(), 'QUOTE_PRICES'), undefined);                    // the administrator does not approve prices
  CS.decide(db, cfo, lead.id, l.quotes[0].id, { approve: true });
  assert.deepEqual(keys(f()), []);

  const page = { topic: 'FOOD', title_en: 'TEST Uniform', title_ar: 'تجربة الزي', body_en: 'TEST text', body_ar: 'نص تجربة' };
  const h = HB.save(db, cfo, null, page);
  assert.equal(line(a(), 'HANDBOOK'), undefined);                        // a draft waits for its writer
  const w = HB.save(db, cfo, h.id, { ...page, action: 'send', stamp: h.working.stamp });
  assert.deepEqual([keys(a()), line(a(), 'HANDBOOK').title_en, line(f(), 'HANDBOOK')], [['NOW COMPLAINTS_LATE 1', 'TODAY HANDBOOK 1'], 'TEST Uniform', undefined]);
  HB.save(db, adm, h.id, { ...page, action: 'publish', stamp: w.working.stamp });
  assert.deepEqual(keys(a()), ['NOW COMPLAINTS_LATE 1']);
});

test('fix first: a source that cannot be read is named and the others still show', () => {
  const { db } = openDb(':memory:');
  const c = seed(db), TW = require('../src/tillwatch'), was = TW.openIssues, err = console.error;
  TW.openIssues = () => { throw new Error('TEST broken'); }; console.error = () => {};
  try {
    const r = FF.list(db, c.adm);
    assert.deepEqual(r.failed, [{ key: 'TILLS', href: '#/till-watch' }, { key: 'TILLS_WATCH', href: '#/till-watch' }]);
    assert.equal(r.lines.length, 13);
  } finally { TW.openIssues = was; console.error = err; }
});

test('fix first: only the administrator and the CFO may ask for it', async () => {
  const { server, db } = createServer({ dbFile: ':memory:', timers: false });
  await new Promise((ok) => server.listen(0, ok));
  try {
    const ask = async (role) => {
      const u = db.prepare('SELECT id FROM users WHERE role=? AND active=1 ORDER BY id LIMIT 1').get(role), t = crypto.randomBytes(16).toString('hex');
      db.prepare('INSERT INTO sessions (token, user_id, expires_at) VALUES (?,?,?)').run(crypto.createHash('sha256').update(t).digest('hex'), u.id, new Date(Date.now() + 36e5).toISOString());
      return (await fetch(`http://localhost:${server.address().port}/api/fix-first`, { headers: { cookie: `wms_session=${t}` } })).status;
    };
    assert.deepEqual([await ask('ADMIN'), await ask('CFO'), await ask('ACCOUNTANT'), await ask('BRANCH')], [200, 200, 403, 403]);
  } finally { server.close(); }
});
