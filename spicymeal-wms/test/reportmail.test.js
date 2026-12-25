'use strict';
// Scheduled Reports (reportmail.js) on a made-up mail host (fakemail.js) and made-up people (example.com): when a report is
// due, who may get it, what the email holds, and what happens when it cannot be sent. No real email leaves the computer.
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { openDb } = require('../src/db');
const S = require('../src/services');
const { hashPassword } = S;
const ML = require('../src/mail');
const RC = require('../src/recurring');
const RM = require('../src/reportmail');
const RS = require('../src/reportsheets');
const { createServer } = require('../src/server');   // tells reportmail who may open which report
const { fakeHost } = require('./fakemail');

const HOUR = 3600e3, NOW = Date.parse('2026-12-24T05:30:00Z');   // Thursday 08:30 in Riyadh
const BOX = { kind: 'SHARED', label: 'TEST Reports', email: 'test.reports@example.com', imap_host: 'imap.example.com', imap_port: 993, smtp_host: 'smtp.example.com', smtp_port: 465, password: 'secret' };
const user = (db, email) => db.prepare('SELECT * FROM users WHERE email=?').get(email);
const sends = (db) => db.prepare('SELECT u.email AS who, x.status, x.tries, x.reason, x.email FROM report_sends x JOIN users u ON u.id=x.user_id ORDER BY x.due_at, u.email').all();
const WASTE = { report: 'branch-waste', period: 'yesterday', lang: 'en', every: 'DAY', hour: 9 };

const DAILY = ('lw_branch biz_date rows_n paid_n gross_h paid_tax_n refund_n refund_h voidrev_n voidrev_h cancel_n cancel_h vat_n disc_p discounted_n zero_n pickup_n delivery_n driver_n '
  + 'pos_h cc_h apps_h api_h pay_cash_h pay_card_h pay_online_h pay_coupon_h customers_n').split(' ');
/** One whole day of sales of the made-up branch. */
const salesDay = (db, day, n, gross) => db.prepare(`INSERT INTO si_daily (${DAILY.join(',')}) VALUES (${DAILY.map(() => '?').join(',')})`)
  .run(...DAILY.map((c) => ({ lw_branch: 'TEST-B1', biz_date: day, rows_n: n, paid_n: n, gross_h: gross })[c] ?? 0));

async function setup() {
  const { db } = openDb(':memory:'), host = fakeHost();
  Object.assign(ML.internal.drivers, host.drivers);
  const admin = user(db, 'admin'), cfo = user(db, 'cfo'), acc = user(db, 'accounts');
  const box = await ML.saveAccount(db, admin, BOX);
  RM.setMailbox(db, admin, { account_id: box.id });
  for (const [u, e] of [[admin, 'test.admin@example.com'], [cfo, 'test.cfo@example.com'], [acc, 'test.accounts@example.com']]) RM.setAddress(db, admin, u.id, { email: e });
  return { db, host, admin, cfo, acc, box };
}

test('scheduled reports: the next time is counted in Riyadh, for days, weeks and months', () => {
  const at = (s, iso) => RM.internal.nextAt(s, Date.parse(iso));
  assert.equal(at({ every: 'DAY', hour: 9 }, '2026-12-24T05:30:00Z'), '2026-12-24T06:00:00.000Z');
  assert.equal(at({ every: 'DAY', hour: 8 }, '2026-12-24T05:30:00Z'), '2026-12-25T05:00:00.000Z');
  assert.equal(at({ every: 'DAY', hour: 1 }, '2026-12-24T21:30:00Z'), '2026-12-24T22:00:00.000Z', 'already the next day in Riyadh');
  assert.equal(at({ every: 'WEEK', weekday: 0, hour: 7 }, '2026-12-24T05:30:00Z'), '2026-12-27T04:00:00.000Z');
  assert.equal(at({ every: 'MONTH', month_day: 1, hour: 7 }, '2026-12-24T05:30:00Z'), '2027-01-01T04:00:00.000Z');
  assert.deepEqual(RS.range('last_week', '2026-12-24'), { from: '2026-12-13', to: '2026-12-19' });
  assert.deepEqual(RS.range('last_month', '2027-01-01'), { from: '2026-12-01', to: '2026-12-31' });
  assert.deepEqual(RS.range('month_so_far', '2027-01-01'), { from: '2026-12-01', to: '2026-12-31' });
});

test('scheduled reports: every report writes its Excel sheets for every choice of days, in both languages', async () => {
  const { db, admin } = await setup();
  for (const r of RS.REPORTS) {
    for (const p of r.periods) {
      for (const lang of ['en', 'ar']) {
        if (r.sales) { assert.throws(() => RS.build(db, admin, r.id, p, lang, '2026-12-24'), /have not reached the ERP/, r.id); continue; }
        const x = RS.build(db, admin, r.id, p, lang, '2026-12-24');
        assert.equal(x.title, r.name[lang === 'ar' ? 1 : 0]);
        for (const s of x.sheets) for (const row of [...s.rows, ...(s.footer || [])]) assert.equal(row.length, s.header.length, `${r.id}: ${s.name}`);
        assert.match(RM.internal.letter(x, lang).html, lang === 'ar' ? /dir="rtl"/ : /dir="ltr"/);
      }
    }
  }
});

test('scheduled reports: payments of the week follow the first day of the week chosen in Settings', async () => {
  const { db, admin, cfo } = await setup();
  const days = (p) => { const x = RS.build(db, cfo, 'payments-week', p, 'en', '2026-12-24'); return [x.from, x.to]; };   // a Thursday
  assert.deepEqual(days('pay_week'), ['2026-12-19', '2026-12-25'], 'Saturday to Friday is the usual week');
  assert.deepEqual(days('pay_week_before'), ['2026-12-12', '2026-12-18']);
  for (const [n, week, before] of [[0, ['2026-12-20', '2026-12-26'], ['2026-12-13', '2026-12-19']], [4, ['2026-12-24', '2026-12-30'], ['2026-12-17', '2026-12-23']], [5, ['2026-12-18', '2026-12-24'], ['2026-12-11', '2026-12-17']]]) {
    RC.setHorizon(db, admin, { week_start: n });
    assert.deepEqual([days('pay_week'), days('pay_week_before')], [week, before], `week starting on day ${n}`);
  }
});

test('scheduled reports: attendance of the month so far stops at yesterday, also when it is sent late', async () => {
  const { db, admin } = await setup();
  const today = S.today(), back = (n) => S.addDays(today, -n);
  const sid = Number(db.prepare("INSERT INTO staff (staff_no, name, status, created_at, updated_at) VALUES ('T-1', 'TEST Person', 'ACTIVE', ?, ?)").run(S.now(), S.now()).lastInsertRowid);
  const put = (kind, d, t) => db.prepare("INSERT INTO hr_punches (staff_id, kind, at, day, source, created_by, created_at) VALUES (?,?,?,?,'APP',?,?)").run(sid, kind, new Date(Date.parse(`${d}T${t}:00+03:00`)).toISOString(), d, admin.id, S.now());
  for (const d of [back(2), back(1), today]) { put('IN', d, '00:10'); put('OUT', d, '03:10'); }
  const hours = (day) => RS.build(db, admin, 'attendance', 'month_so_far', 'en', day).sheets[0].rows.find((r) => r[0] === 'T-1')[3];
  const n = (last) => [back(2), back(1), today].filter((d) => d.slice(0, 7) === last.slice(0, 7) && d <= last).length;
  assert.equal(hours(today), 3 * n(back(1)), 'today is not counted');
  assert.equal(hours(back(1)), 3 * n(back(2)), 'yesterday’s report sent a day late covers the same days');
});

test('scheduled reports: sent once to each person at its time, as an Excel file, from the chosen mailbox', async () => {
  const { db, host, cfo, acc } = await setup();
  const s = RM.save(db, cfo, null, { ...WASTE, people: [cfo.id, acc.id] }, NOW);
  assert.equal(s.next_at, '2026-12-24T06:00:00.000Z');
  assert.equal(await RM.tick(db, NOW), 0, 'not yet');
  assert.equal(await RM.tick(db, NOW + HOUR), 4, 'two lines put in the queue, and both sent');
  assert.deepEqual(sends(db).map((x) => [x.who, x.status, x.email]), [['accounts', 'SENT', 'test.accounts@example.com'], ['cfo', 'SENT', 'test.cfo@example.com']]);
  assert.equal(await RM.tick(db, NOW + HOUR + 60e3), 0, 'never twice');
  assert.equal(host.sent.length, 2);
  const m = host.sent[0];
  assert.equal(m.from.address, BOX.email);
  assert.equal(m.to.length, 1, 'nobody sees the other addresses');
  assert.equal(m.subject, 'Branch waste · 23/12/2026');
  assert.equal(m.attachments[0].filename, 'branch-waste-2026-12-23-to-2026-12-23.xlsx');
  assert.equal(m.attachments[0].content.subarray(0, 2).toString(), 'PK', 'a real Excel file');
  assert.equal(db.prepare('SELECT next_at FROM report_schedules WHERE id=?').get(s.id).next_at, '2026-12-25T06:00:00.000Z');
});

test('scheduled reports: two servers at the same minute send one email each', async () => {
  const { db, host, cfo, acc } = await setup();
  RM.save(db, cfo, null, { ...WASTE, people: [cfo.id, acc.id] }, NOW);
  await Promise.all([RM.tick(db, NOW + HOUR), RM.tick(db, NOW + HOUR)]);
  assert.equal(host.sent.length, 2);
});

test('scheduled reports: only people who may open the report get it, checked again before every email', async () => {
  const { db, host, admin, cfo, acc } = await setup();
  const manager = user(db, 'branch1') || db.prepare("SELECT * FROM users WHERE role='BRANCH' ORDER BY id LIMIT 1").get();
  RM.setAddress(db, admin, manager.id, { email: 'test.branch@example.com' });
  assert.throws(() => RM.save(db, cfo, null, { ...WASTE, report: 'profit-loss', period: 'last_month', people: [manager.id] }, NOW), /may not get this report/);
  assert.throws(() => RM.save(db, acc, null, { ...WASTE, people: [acc.id] }, NOW), (e) => e.status === 403);
  RM.save(db, cfo, null, { ...WASTE, report: 'profit-loss', period: 'last_month', people: [cfo.id, acc.id, admin.id] }, NOW);
  db.prepare("UPDATE users SET role='BRANCH', branch_id=? WHERE id=?").run(manager.branch_id, acc.id);   // moved to a branch since
  RM.setAddress(db, admin, admin.id, { email: '' });
  await RM.tick(db, NOW + HOUR);
  assert.deepEqual(sends(db).map((x) => [x.who, x.status, x.reason]), [['accounts', 'SKIPPED', 'NOT_ALLOWED'], ['admin', 'SKIPPED', 'NO_ADDRESS'], ['cfo', 'SENT', null]]);
  assert.deepEqual(host.sent.map((m) => m.to[0].address), ['test.cfo@example.com']);
  const o = RM.overview(db, cfo);
  assert.deepEqual(o.schedules[0].people.map((p) => p.blocked).sort(), ['NOT_ALLOWED', 'NO_ADDRESS', null].sort());
  // editing keeps the two who cannot get it now; nobody new without an address can be added; another report starts afresh
  const pl = { ...WASTE, report: 'profit-loss', period: 'last_month' }, sid = o.schedules[0].id;
  RM.save(db, cfo, sid, { ...pl, hour: 10, people: [cfo.id, acc.id, admin.id] }, NOW + 2 * HOUR);
  assert.equal(RM.overview(db, cfo).schedules[0].people.length, 3);
  assert.throws(() => RM.save(db, cfo, sid, { ...WASTE, people: [cfo.id, admin.id] }, NOW + 2 * HOUR), /has no email address/);
  RM.save(db, cfo, sid, { ...pl, people: [cfo.id] }, NOW + 2 * HOUR);
  assert.throws(() => RM.save(db, cfo, sid, { ...pl, people: [cfo.id, admin.id] }, NOW + 2 * HOUR), /has no email address/);
  assert.equal(o.can.admin, false);
  assert.deepEqual(o.mailboxes, [], 'only the administrator sees the list of mailboxes');
  db.prepare('UPDATE users SET active=0 WHERE id=?').run(cfo.id);
  await RM.tick(db, NOW + 25 * HOUR);
  assert.equal(host.sent.length, 1, 'nothing to someone who has left');
});

test('scheduled reports: a refused email is tried three times, then the administrator is told once', async () => {
  const { db, host, admin, cfo, acc } = await setup();
  RM.save(db, cfo, null, { ...WASTE, people: [cfo.id, acc.id] }, NOW);
  Object.assign(ML.internal.drivers, fakeHost({ password: 'changed' }).drivers);
  for (let i = 0; i < 5; i++) await RM.tick(db, NOW + HOUR + i * 16 * 60e3);
  assert.deepEqual(sends(db).map((x) => [x.status, x.tries]), [['FAILED', 3], ['FAILED', 3]]);
  assert.ok(sends(db)[0].reason);
  const told = db.prepare("SELECT user_id, title, link FROM notifications WHERE title LIKE 'A scheduled report was not sent%' ORDER BY user_id").all();
  assert.deepEqual(told.map((n) => n.user_id), [admin.id, cfo.id].sort((a, b) => a - b), 'once, for both people it failed for');
  assert.equal(host.sent.length, 0);
});

test('scheduled reports: a send that keeps stopping the server is given up after three tries, and told once', async () => {
  const { db, host, admin, cfo } = await setup();
  RM.save(db, cfo, null, { ...WASTE, people: [cfo.id] }, NOW);
  const stop = (tries, at) => db.prepare("UPDATE report_sends SET status='SENDING', tries=?, next_try_at=?").run(tries, new Date(at).toISOString());
  Object.assign(ML.internal.drivers, fakeHost({ password: 'changed' }).drivers);
  await RM.tick(db, NOW + HOUR);
  stop(2, NOW + HOUR);
  await RM.tick(db, NOW + HOUR + 5 * 60e3);
  assert.equal(sends(db)[0].status, 'SENDING', 'another server may still be sending it');
  stop(3, NOW + HOUR);
  Object.assign(ML.internal.drivers, host.drivers);
  await RM.tick(db, NOW + HOUR + 11 * 60e3);
  await RM.tick(db, NOW + HOUR + 30 * 60e3);
  assert.deepEqual(sends(db).map((x) => [x.status, x.tries, x.reason, x.email]), [['FAILED', 3, 'STOPPED', 'test.cfo@example.com']]);
  assert.equal(host.sent.length, 0);
  assert.deepEqual(db.prepare("SELECT user_id FROM notifications WHERE title LIKE 'A scheduled report was not sent%' ORDER BY user_id").all().map((n) => n.user_id), [admin.id, cfo.id].sort((a, b) => a - b));
  // stopped earlier than that: it is tried again
  stop(1, NOW + HOUR);
  await RM.tick(db, NOW + HOUR + 45 * 60e3);
  assert.deepEqual([sends(db)[0].status, host.sent.length], ['SENT', 1]);
});

test('scheduled reports: a sales report waits for the night’s sales, up to six hours', async () => {
  const { db, cfo } = await setup();
  RM.save(db, cfo, null, { ...WASTE, report: 'sales-branches', people: [cfo.id] }, NOW);
  await RM.tick(db, NOW + HOUR);
  assert.deepEqual(sends(db).map((x) => [x.status, x.tries, x.reason]), [['QUEUED', 0, 'WAITING_SALES']]);
  for (let i = 1; i < 4; i++) await RM.tick(db, NOW + 7 * HOUR + i * 16 * 60e3);
  assert.deepEqual(sends(db).map((x) => x.status), ['FAILED'], 'nothing half-finished is sent');
  assert.match(sends(db)[0].reason, /have not reached the ERP/);
});

test('scheduled reports: a sales report goes out as soon as the day it covers is whole, and says which days it holds', async () => {
  const { db, host, cfo } = await setup();
  salesDay(db, '2026-12-22', 3, 11500);
  RM.save(db, cfo, null, { ...WASTE, report: 'sales-branches', people: [cfo.id] }, NOW);
  await RM.tick(db, NOW + HOUR);
  assert.equal(host.sent.length, 0, 'yesterday has not arrived');
  salesDay(db, '2026-12-23', 2, 4600);
  await RM.tick(db, NOW + 2 * HOUR);
  assert.equal(host.sent.length, 1);
  assert.equal(host.sent[0].subject, 'Sales by branch · 23/12/2026');
  assert.match(host.sent[0].html, />46</);
  assert.doesNotMatch(host.sent[0].html, />-0</);
  // a week whose last day never came: after six hours it is sent with the days there are, and the email names them
  const x = RS.build(db, cfo, 'sales-branches', 'last_7', 'en', '2026-12-26', NOW + 48 * HOUR);
  assert.deepEqual([x.from, x.to], ['2026-12-22', '2026-12-23']);
});

test('scheduled reports: pausing and removing stop the emails; starting again does not send what was missed', async () => {
  const { db, host, cfo } = await setup();
  const s = RM.save(db, cfo, null, { ...WASTE, people: [cfo.id] }, NOW);
  RM.setActive(db, cfo, s.id, false, NOW);
  await RM.tick(db, NOW + 50 * HOUR);
  assert.equal(host.sent.length, 0);
  RM.setActive(db, cfo, s.id, true, NOW + 50 * HOUR);
  assert.equal(await RM.tick(db, NOW + 50 * HOUR), 0);
  await RM.tick(db, NOW + 73 * HOUR);
  assert.equal(host.sent.length, 1);
  RM.remove(db, cfo, s.id);
  await RM.tick(db, NOW + 200 * HOUR);
  assert.equal(host.sent.length, 1);
  assert.deepEqual(RM.overview(db, cfo).schedules, []);
  assert.equal(RM.overview(db, cfo).sends.length, 1, 'what was sent stays on record');
});

test('scheduled reports: the pages answer the administrator and the CFO; only the administrator sets the mailbox and addresses', async () => {
  const { server, db } = createServer({ dbFile: ':memory:', timers: false });
  Object.assign(ML.internal.drivers, fakeHost().drivers);
  await new Promise((r) => server.listen(0, r));
  try {
    const base = `http://localhost:${server.address().port}/api/report-mail`;
    const as = (role) => {
      const token = crypto.randomBytes(32).toString('hex'), u = db.prepare('SELECT id FROM users WHERE role=? ORDER BY id LIMIT 1').get(role);
      db.prepare('UPDATE users SET must_change_password=0 WHERE id=?').run(u.id);
      db.prepare('INSERT INTO sessions (token, user_id, expires_at) VALUES (?,?,?)').run(crypto.createHash('sha256').update(token).digest('hex'), u.id, new Date(Date.now() + HOUR).toISOString());
      return Object.assign((method, path = '', body) => fetch(base + path, { method, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) }), { id: u.id });
    };
    const admin = as('ADMIN'), cfo = as('CFO'), acc = as('ACCOUNTANT');
    assert.equal((await fetch(base)).status, 401);
    assert.equal((await acc('GET')).status, 403);
    assert.equal((await cfo('POST', '/schedules', { ...WASTE, people: [cfo.id] })).status, 400, 'no mailbox yet');
    const box = await ML.saveAccount(db, db.prepare('SELECT * FROM users WHERE id=?').get(admin.id), BOX);
    assert.equal((await cfo('PUT', '/mailbox', { account_id: box.id })).status, 403);
    assert.equal((await admin('PUT', '/mailbox', { account_id: box.id })).status, 200);
    assert.equal((await cfo('PUT', `/addresses/${cfo.id}`, { email: 'test.cfo@example.com' })).status, 403);
    assert.equal((await admin('PUT', `/addresses/${cfo.id}`, { email: 'not an address' })).status, 400);
    assert.equal((await admin('PUT', `/addresses/${cfo.id}`, { email: 'test.cfo@example.com' })).status, 200);
    const made = await cfo('POST', '/schedules', { ...WASTE, people: [cfo.id] });
    assert.equal(made.status, 200);
    const { id } = await made.json();
    assert.deepEqual(await (await cfo('POST', `/schedules/${id}/send-me`)).json(), { email: 'test.cfo@example.com' });
    const o = await (await cfo('GET')).json();
    assert.equal(o.schedules.length, 1);
    assert.equal(o.reports.length, RS.REPORTS.length, 'the CFO opens every one of these reports');
    assert.equal((await cfo('POST', `/schedules/${id}/active`, { active: false })).status, 200);
    assert.equal((await cfo('DELETE', `/schedules/${id}`)).status, 200);
  } finally { server.close(); }
});

test('scheduled reports: the scorecard holds complaints and ratings as its page does, and no report holds a customer’s number', async () => {
  const { db, admin } = await setup(), b = db.prepare('SELECT id, branch_name FROM branches WHERE active=1 ORDER BY id LIMIT 1').get(), day = '2026-12-22', at = `${day}T10:00:00.000Z`, KEY = 'feedbeef0001';
  const c = Number(db.prepare("INSERT INTO ig_comments (comment_text, comment_day, channel, topic, branch_id, status, created_at) VALUES ('TEST cold meal',?,'GOOGLE','QUALITY',?,'OPEN',?)").run(day, b.id, at).lastInsertRowid);
  db.prepare("INSERT INTO complaint_cases (comment_id, customer_phone, fault, created_at, updated_at) VALUES (?,'0551239876','BRANCH',?,?)").run(c, at, at);
  db.prepare("INSERT INTO lw_branches (lw_id, name_en, branch_id, ignored, seen_at) VALUES ('TEST-B1','TEST one',?,0,?)").run(b.id, at);
  db.prepare("INSERT INTO crm_campaigns (id, code, version, name, rule_key, params, split, freeze_day, status, created_by, created_at) VALUES (900,'AUTO-rating',1,'x','rating','{}','{}',?,'auto',?,?)").run(day, admin.id, at);
  db.prepare("INSERT INTO crm_ratings (token, campaign_id, level, phone_hash, order_ref, lw_branch, order_day, lang, asked_day, stars, rated_at) VALUES ('t1',900,1,?,'R1','TEST-B1',?,'en',?,4,?)").run(KEY, day, day, at);
  for (const d of ['2026-11-01', '2026-12-22', '2026-12-23']) salesDay(db, d, 1, 4600);
  const card = RS.build(db, admin, 'scorecard', 'last_7', 'en', '2026-12-24').sheets[0], row = card.rows.find((r) => r[1] === b.branch_name), v = (h) => row[card.header.indexOf(h)];
  assert.deepEqual([v('Complaints'), v('Complaints at fault'), v('Customer rating'), v('Ratings received')], [1, 1, 4, 1]);
  for (const r of RS.REPORTS) for (const p of r.periods) assert.doesNotMatch(JSON.stringify(RS.build(db, admin, r.id, p, 'en', '2026-12-24', NOW)), /551239876|feedbeef0001/, `${r.id} ${p}`);
});

test('scheduled reports: nothing can be scheduled, changed or sent while the administrator views the ERP as the CFO', async () => {
  const { server, db } = createServer({ dbFile: ':memory:', timers: false }), host = fakeHost();
  Object.assign(ML.internal.drivers, host.drivers);
  await new Promise((r) => server.listen(0, r));
  try {
    const admin = user(db, 'admin'), cfo = user(db, 'cfo'), token = crypto.randomBytes(32).toString('hex');
    db.prepare('UPDATE users SET must_change_password=0').run();
    db.prepare('INSERT INTO sessions (token, user_id, expires_at) VALUES (?,?,?)').run(crypto.createHash('sha256').update(token).digest('hex'), admin.id, new Date(Date.now() + HOUR).toISOString());
    const call = (method, path, body) => fetch(`http://localhost:${server.address().port}/api${path}`, { method, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, ...(method === 'GET' ? {} : { body: JSON.stringify(body || {}) }) });
    const box = await ML.saveAccount(db, admin, BOX);
    RM.setMailbox(db, admin, { account_id: box.id });
    for (const u of [admin, cfo]) RM.setAddress(db, admin, u.id, { email: `test.${u.email}@example.com` });
    const { id } = RM.save(db, admin, null, { ...WASTE, people: [cfo.id] });
    const kept = () => JSON.stringify(['report_schedules', 'report_people', 'report_sends', 'report_addresses', 'app_meta'].map((t) => db.prepare(`SELECT * FROM ${t}`).all()));
    assert.equal((await call('POST', '/view-as', { user_id: cfo.id })).status, 200);
    const before = kept(), o = await (await call('GET', '/report-mail')).json();
    assert.deepEqual([o.schedules.length, o.can.admin], [1, false], 'the list as the CFO reads it');
    for (const [m, p, b] of [['POST', '/schedules', { ...WASTE, people: [cfo.id] }], ['PUT', `/schedules/${id}`, { ...WASTE, hour: 10, people: [cfo.id] }], ['POST', `/schedules/${id}/active`, { active: false }], ['POST', `/schedules/${id}/send-me`],
      ['DELETE', `/schedules/${id}`], ['PUT', '/mailbox', { account_id: box.id }], ['PUT', `/addresses/${cfo.id}`, { email: 'test.other@example.com' }]]) {
      const r = await call(m, `/report-mail${p}`, b);
      assert.equal(r.status, 403, `${m} ${p}`); assert.match((await r.json()).error, /nothing can be changed/);
    }
    assert.equal(kept(), before); assert.equal(host.sent.length, 0);
  } finally { server.close(); }
});
