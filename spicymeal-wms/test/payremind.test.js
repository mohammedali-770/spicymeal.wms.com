'use strict';
// Payment reminders in three steps: in the system at once, by e-mail after 24 hours, escalated after 48 hours.
const test = require('node:test');
const assert = require('node:assert/strict');
const { openDb } = require('../src/db');
const { hashPassword } = require('../src/crypto');
const RC = require('../src/recurring');
const ML = require('../src/mail');
const N = require('../src/notify');
const PRM = require('../src/payremind');
const { fakeHost } = require('./fakemail');

const SETTINGS = { email: 'test.erp@example.com', imap_host: 'imap.example.com', imap_port: 993, smtp_host: 'smtp.example.com', smtp_port: 465, password: 'secret' };

async function setup() {
  const { db } = openDb(':memory:');
  const host = fakeHost();
  Object.assign(ML.internal.drivers, host.drivers);
  const user = (email) => db.prepare('SELECT * FROM users WHERE email=?').get(email);
  db.prepare("INSERT INTO users (name, email, password_hash, role) VALUES ('TEST GM', 'gm', ?, 'GENERAL_MANAGER')").run(hashPassword('x'));
  const c = { db, host, admin: user('admin'), acc: user('accounts'), cfo: user('cfo'), gm: user('gm') };
  const box = await ML.saveAccount(db, c.admin, { ...SETTINGS, kind: 'SHARED', label: 'TEST ERP' });
  RC.setHorizon(db, c.admin, { escalation: { mail_account_id: box.id, site_url: 'https://erp.example.com' } });
  N.saveMyContact(db, c.cfo, { email: 'CFO@example.com' });
  N.saveMyContact(db, c.gm, { email: 'gm@example.com' });
  // one supplier payment request waiting for the CFO, sent now; one rent period due today
  const sup = db.prepare('SELECT id FROM suppliers ORDER BY id LIMIT 1').get().id;
  const today = require('../src/services').today();
  const t0 = new Date(`${today}T00:00:00+03:00`); // the due payment's clock starts at the beginning of its due day (Riyadh); the request is sent at the same moment
  db.prepare(`INSERT INTO payment_requests (number, supplier_id, status, add_vat, vat_rate_bp, subtotal_h, vat_h, total_h, due_date, created_by, created_at)
    VALUES ('PR-TEST1', ?, 'SUBMITTED', 1, 1500, 100000, 15000, 115000, ?, ?, ?)`).run(sup, today, c.acc.id, t0.toISOString());
  const cat = RC.listCategories(db, c.acc).categories.find((x) => x.name_en === 'Utilities').id;
  RC.createRecurring(db, c.cfo, { name: 'TEST rent', category_id: cat, payment_type: 'FIXED', frequency: 'MONTHLY', start_date: today, backfill: true, beneficiary: 'TEST Landlord', expected_amount: '2500', payment_method: 'BANK_TRANSFER' });
  const notes = (u) => db.prepare("SELECT title, body, link FROM notifications WHERE user_id=? AND kind='PAYMENT' ORDER BY id").all(u.id);
  return { ...c, t0, notes, at: (h) => new Date(t0.getTime() + h * 3600e3) };
}

test('payment reminders: in the system first, e-mail after 24 hours, escalated after 48 hours, each step once', async () => {
  const c = await setup();
  const w = PRM.waiting(c.db, c.t0);
  assert.deepEqual(w.map((i) => [i.kind, i.what]), [['DUE', 'TEST rent (TEST Landlord)'], ['REQUEST', 'Payment request PR-TEST1']]);
  // hour 1: inside the system only — the CFO hears of both, accounts of the due payment, the administrator of nothing
  let r = await PRM.run(c.db, c.at(1));
  assert.deepEqual(r, { app: 2, email: 0, escalate: 0, mails: 0 });
  assert.deepEqual(c.notes(c.cfo).map((n) => n.title), ['Payment waiting: TEST rent (TEST Landlord)', 'Payment waiting: Payment request PR-TEST1']);
  assert.deepEqual(c.notes(c.cfo).map((n) => n.link), [`#/due-payments/${w[0].id}`, '#/requests/' + w[1].id]);
  assert.equal(c.notes(c.acc).length, 1);
  assert.equal(c.notes(c.admin).length, 0);
  assert.equal(c.host.sent.length, 0);
  // the same hour again, and hour 23: nothing more
  assert.deepEqual(await PRM.run(c.db, c.at(1)), { app: 0, email: 0, escalate: 0, mails: 0 });
  assert.deepEqual(await PRM.run(c.db, c.at(23)), { app: 0, email: 0, escalate: 0, mails: 0 });
  // hour 25: the e-mail step. The request goes to the CFO's address; accounts have no address, so the rent e-mail reaches the CFO only
  r = await PRM.run(c.db, c.at(25));
  assert.deepEqual(r, { app: 0, email: 2, escalate: 0, mails: 2 });
  assert.equal(c.host.sent.length, 2);
  const m = c.host.sent.find((x) => /PR-TEST1/.test(x.subject));
  assert.deepEqual(m.to.map((a) => a.address), ['cfo@example.com']);
  assert.equal(m.from.address, 'test.erp@example.com');
  assert.match(m.subject, /^Still unpaid after 24 hours: Payment request PR-TEST1 · لم تُسدَّد بعد 24 ساعة/);
  assert.match(m.text, /1,150\.00 SAR · waiting for the CFO\nhttps:\/\/erp\.example\.com\/#\/requests\/\d+\n/);
  assert.match(m.text, /بانتظار المدير المالي/);
  assert.equal(c.notes(c.cfo).length, 2, 'the e-mail step adds nothing to the bell');
  // hour 49: escalated to the administrator, the General Manager and the CFO, in the system and by e-mail
  r = await PRM.run(c.db, c.at(49));
  assert.deepEqual(r, { app: 0, email: 0, escalate: 2, mails: 4 });
  assert.deepEqual(c.notes(c.admin).map((n) => n.title), ['Escalated — unpaid after 48 hours: TEST rent (TEST Landlord)', 'Escalated — unpaid after 48 hours: Payment request PR-TEST1']);
  assert.equal(c.notes(c.gm).length, 2);
  assert.equal(c.notes(c.cfo).length, 4);
  const esc = c.host.sent.slice(2).find((x) => /PR-TEST1/.test(x.subject));
  assert.deepEqual(esc.to.map((a) => a.address).sort(), ['cfo@example.com', 'gm@example.com']);
  assert.deepEqual(PRM.logFor(c.db, 'REQUEST', w[1].id).map((l) => [l.stage, l.emails, l.note]), [['APP', 0, null], ['EMAIL', 1, null], ['ESCALATE', 2, null]]);
  // once the request is approved nothing more goes out for it; a week later, still nothing new
  c.db.prepare("UPDATE payment_requests SET status='APPROVED' WHERE number='PR-TEST1'").run();
  assert.deepEqual(await PRM.run(c.db, c.at(24 * 7)), { app: 0, email: 0, escalate: 0, mails: 0 });
});

test('payment reminders: without a mailbox the system step still happens and the e-mail step is recorded as not sent; settings are checked', async () => {
  const c = await setup();
  RC.setHorizon(c.db, c.admin, { escalation: { mail_account_id: null, email_hours: 2, escalate_hours: 4 } });
  // five hours in, all three steps are due at once: only the escalation goes out, the two earlier steps are recorded as caught up
  assert.deepEqual(await PRM.run(c.db, c.at(5)), { app: 0, email: 0, escalate: 2, mails: 0 });
  assert.equal(c.host.sent.length, 0);
  const w = PRM.waiting(c.db, c.t0);
  assert.deepEqual(PRM.logFor(c.db, 'DUE', w[0].id).map((l) => [l.stage, l.note]), [['APP', 'caught up: a later step went out in the same run'], ['EMAIL', 'caught up: a later step went out in the same run'], ['ESCALATE', 'no mailbox chosen']]);
  assert.equal(c.notes(c.admin).length, 2, 'escalated inside the system all the same');
  assert.equal(c.notes(c.acc).length, 0, 'the skipped first step disturbs nobody');
  assert.throws(() => RC.setHorizon(c.db, c.admin, { escalation: { email_hours: 48, escalate_hours: 24 } }), /after the e-mail/);
  assert.throws(() => RC.setHorizon(c.db, c.admin, { escalation: { email_hours: 0 } }), /between 1 and 720/);
  assert.throws(() => RC.setHorizon(c.db, c.admin, { escalation: { mail_account_id: 999 } }), /shared mailbox/);
  assert.throws(() => RC.setHorizon(c.db, c.admin, { escalation: { site_url: 'erp.example.com' } }), /https:\/\//);
  assert.throws(() => N.saveMyContact(c.db, c.cfo, { email: 'not an address' }), /does not look right/);
  const opts = RC.recurringOptions(c.db, c.admin);
  assert.deepEqual([opts.escalation.email_hours, opts.escalation.escalate_hours, opts.escalation.mail_account_id], [2, 4, null]);
  assert.equal(opts.mailboxes.length, 1);
  assert.equal(RC.recurringOptions(c.db, c.acc).mailboxes, undefined, 'the mailbox list is for the administrator');
  // an item that was already two weeks old when the feature started is left to the Due Payments screen
  c.db.prepare("UPDATE payment_requests SET created_at=? WHERE number='PR-TEST1'").run(new Date(c.t0.getTime() - 15 * 86400e3).toISOString());
  assert.deepEqual(PRM.waiting(c.db, c.t0).map((i) => i.kind), ['DUE']);
});
