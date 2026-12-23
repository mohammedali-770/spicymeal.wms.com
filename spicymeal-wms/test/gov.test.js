'use strict';
// GR (Government Relations): the expiry board over HR and Maintenance papers, GR tasks, government fees and the books,
// reminders and who may do what. All people, papers and amounts are made up and marked TEST.
const test = require('node:test');
const assert = require('node:assert/strict');
const { openDb } = require('../src/db');
const S = require('../src/services');
const ST = require('../src/staff');
const H = require('../src/hr');
const M = require('../src/maintenance');
const G = require('../src/gov');
const GL = require('../src/ledger');
const { hashPassword } = require('../src/crypto');

const D = S.today();
function setup() {
  const { db } = openDb(':memory:');
  db.uploadsDir = require('node:fs').mkdtempSync(require('node:path').join(require('node:os').tmpdir(), 'gr-test-'));
  const user = (email) => db.prepare('SELECT * FROM users WHERE email=?').get(email);
  const mk = (role, email) => { db.prepare('INSERT INTO users (name, email, password_hash, role) VALUES (?,?,?,?)').run(`TEST ${email}`, email, hashPassword('x'), role); return user(email); };
  const admin = user('admin');
  const branch = db.prepare('SELECT id FROM branches ORDER BY id LIMIT 1').get().id;
  const person = (no) => ST.createStaff(db, admin, { staff_no: no, name: `TEST ${no}`, job_title: 'Cashier', department: 'Restaurants', branch_id: branch }).id;
  const c = { db, admin, branch, person, user, hr: mk('HR_MANAGER', 'test.hr'), gr: mk('GR_OFFICER', 'test.gr'), acc: user('accounts'), cfo: user('cfo') };
  c.hrDoc = (sid, kind, expiry) => { H.addDocument(db, c.hr, sid, { kind, number: `TEST-${kind}-${sid}`, expiry_date: expiry }); return db.prepare('SELECT id FROM hr_documents WHERE staff_id=? AND kind=? AND status=?').get(sid, kind, 'ACTIVE').id; };
  c.licence = (title, expiry, remind = 30) => M.saveDocument(db, c.gr, null, { doc_type: 'Municipality license (Baladiya)', title, location_type: 'BRANCH', branch_id: branch, expires_on: expiry, remind_days: remind }).id;
  return c;
}
const notes = (c, uid) => c.db.prepare('SELECT title, link FROM notifications WHERE user_id=? ORDER BY id').all(uid);

test('board: employee and branch papers in one list, soonest first; contracts stay in HR; read only for admin and HR', () => {
  const c = setup();
  const sid = c.person('G100');
  c.hrDoc(sid, 'IQAMA', S.addDays(D, 20));
  c.hrDoc(sid, 'CONTRACT', S.addDays(D, 5));
  c.licence('TEST Baladiya', S.addDays(D, -3));
  const b = G.board(c.db, c.gr);
  assert.deepEqual(b.map((r) => [r.source, r.label, r.status]), [['MAINT', 'Municipality license (Baladiya)', 'EXPIRED'], ['HR', 'Iqama', 'EXPIRING']]);
  assert.equal(b[1].who, 'TEST G100');
  assert.equal(G.board(c.db, c.gr, { days: 10 }).length, 1, 'only what expires within 10 days');
  assert.equal(G.board(c.db, c.admin).length, 2);
  assert.equal(G.board(c.db, c.hr).length, 2);
  for (const u of [c.acc, c.cfo, c.user('branch.jish') || c.acc]) assert.throws(() => G.board(c.db, u), (e) => e.status === 403);
  const h = G.home(c.db, c.gr);
  assert.equal(h.expired, 1);
  assert.equal(h.expiring_30, 1);
  // the GR officer keeps the licences; the maintenance supervisor still does too
  assert.ok(M.listDocuments(c.db, c.gr).length === 1);
  assert.throws(() => M.saveDocument(c.db, c.admin, null, { doc_type: 'Other', expires_on: D, location_type: 'COMPANY' }), (e) => e.status === 403);
});

test('tasks: started from an Iqama on the board, one open task per paper, HR is told when it is done', () => {
  const c = setup();
  const sid = c.person('G200');
  const did = c.hrDoc(sid, 'IQAMA', S.addDays(D, 40));
  assert.throws(() => G.createTask(c.db, c.admin, { hr_document_id: did }), (e) => e.status === 403);
  const t = G.createTask(c.db, c.gr, { hr_document_id: did, gov_ref: 'TEST-MQ-1' });
  assert.equal(t.kind, 'IQAMA_RENEWAL');
  assert.equal(t.staff_id, sid);
  assert.equal(t.due_date, S.addDays(D, 40));
  assert.match(t.number, /^GR-\d{4}-0001$/);
  assert.equal(t.title, 'Iqama renewal: TEST G200');
  assert.throws(() => G.createTask(c.db, c.gr, { hr_document_id: did }), (e) => e.status === 409);
  assert.equal(G.board(c.db, c.gr).find((r) => r.id === did).task_number, t.number);
  assert.throws(() => G.createTask(c.db, c.gr, { kind: 'EXIT_REENTRY' }), /Choose the employee/);
  const w = G.updateTask(c.db, c.gr, t.id, { status: 'WAITING', notes: 'TEST waiting for Muqeem' });
  assert.equal(w.status, 'WAITING');
  assert.throws(() => G.updateTask(c.db, c.gr, t.id, { status: 'DONE' }), /Done or Cancel/);
  const done = G.finishTask(c.db, c.gr, t.id, { note: 'TEST renewed' });
  assert.equal(done.status, 'DONE');
  assert.ok(notes(c, c.hr.id).some((n) => /GR finished Iqama renewal/.test(n.title) && n.link === `#/hr/people/${sid}`));
  assert.ok(done.history.length >= 3);
  assert.throws(() => G.cancelTask(c.db, c.gr, t.id, { reason: 'x' }), (e) => e.status === 409);
  const x = G.createTask(c.db, c.gr, { kind: 'EXIT_REENTRY', staff_id: sid, due_date: D, return_by: S.addDays(D, -1) });
  assert.equal(x.late_return, true);
  assert.throws(() => G.cancelTask(c.db, c.gr, x.id, {}), /Say why/);
  assert.equal(G.cancelTask(c.db, c.gr, x.id, { reason: 'TEST trip called off' }).status, 'CANCELLED');
  assert.deepEqual(G.listTasks(c.db, c.admin, {}).map((r) => r.id), [], 'closed tasks leave the open list');
  assert.equal(G.listTasks(c.db, c.hr, { status: 'ALL' }).length, 2);
});

test('tasks: finishing a licence renewal gives the licence its new expiry date', () => {
  const c = setup();
  const lid = c.licence('TEST Civil Defence', S.addDays(D, 10));
  const t = G.createTask(c.db, c.gr, { maint_document_id: lid });
  assert.equal(t.kind, 'LICENCE_RENEWAL');
  assert.equal(t.branch_id, c.branch);
  assert.equal(t.title, 'Renew TEST Civil Defence');
  assert.throws(() => G.finishTask(c.db, c.gr, t.id, { new_expiry: S.addDays(D, 5) }), /after the current one/);
  G.finishTask(c.db, c.gr, t.id, { new_expiry: S.addDays(D, 375), new_reference: 'TEST-CD-2' });
  const d = c.db.prepare('SELECT expires_on, reference_no FROM maint_documents WHERE id=?').get(lid);
  assert.deepEqual({ ...d }, { expires_on: S.addDays(D, 375), reference_no: 'TEST-CD-2' });
});

test('fees: GR records, accounts post to the government expense, nothing is deleted', () => {
  const c = setup();
  const cats = G.feeCategories(c.db);
  assert.ok(cats.length >= 5);
  assert.ok(!cats.some((x) => /gosi/i.test(x.name_en)), 'GOSI is left out');
  const qiwa = cats.find((x) => x.name_en === 'Qiwa').id;
  const gosi = c.db.prepare("SELECT id FROM expense_categories WHERE name_en='GOSI'").get().id;
  assert.throws(() => G.addFee(c.db, c.gr, { category_id: gosi, amount: '100', description: 'TEST' }), /government fee type/);
  assert.throws(() => G.addFee(c.db, c.acc, { category_id: qiwa, amount: '100', description: 'TEST' }), (e) => e.status === 403);
  assert.throws(() => G.addFee(c.db, c.gr, { category_id: qiwa, amount: '100', description: 'TEST', fee_date: S.addDays(D, 1) }), /future/);
  const f = G.addFee(c.db, c.gr, { category_id: qiwa, amount: '1,250.50', description: 'TEST work permit', receipt_no: 'TEST-SADAD-1', branch_id: c.branch });
  assert.equal(f.amount_h, 125050);
  assert.equal(f.status, 'RECORDED');
  assert.ok(notes(c, c.acc.id).some((n) => /Government fee GRF-\d{4}-0001 to post/.test(n.title)));
  assert.throws(() => G.postFee(c.db, c.gr, f.id, {}), (e) => e.status === 403);
  const cash = c.db.prepare("SELECT id FROM gl_accounts WHERE grp='CASH' AND active=1 ORDER BY id LIMIT 1").get().id;
  const notCash = c.db.prepare("SELECT id FROM gl_accounts WHERE grp<>'CASH' AND active=1 ORDER BY id LIMIT 1").get().id;
  assert.throws(() => G.postFee(c.db, c.acc, f.id, { account_id: notCash }), /bank or cash account/);
  assert.equal(G.postFee(c.db, c.acc, f.id, { account_id: cash }).status, 'POSTED');
  assert.throws(() => G.cancelFee(c.db, c.gr, f.id, { reason: 'TEST' }), /journal/);
  GL.sync(c.db, { force: true });
  const e = c.db.prepare('SELECT id FROM gl_entries WHERE source=?').get(`GRF:${f.id}`);
  assert.ok(e, 'the posted fee is in the books');
  const lines = c.db.prepare('SELECT account_id, amount_h FROM gl_lines WHERE entry_id=? ORDER BY amount_h').all(e.id);
  assert.deepEqual(lines.map((l) => l.amount_h), [-125050, 125050]);
  assert.equal(lines[0].account_id, cash);
  assert.equal(c.db.prepare('SELECT type FROM gl_accounts WHERE id=?').get(lines[1].account_id).type, 'EXPENSE');
  const g = G.addFee(c.db, c.gr, { category_id: qiwa, amount: '10', description: 'TEST typo' });
  assert.equal(G.cancelFee(c.db, c.gr, g.id, { reason: 'TEST typed twice' }).status, 'CANCELLED');
  const list = G.listFees(c.db, c.cfo, {});
  assert.equal(list.rows.length, 2, 'the cancelled fee stays on record');
  assert.deepEqual(list.totals, [{ category: 'Qiwa', category_ar: 'قوى', amount_h: 125050 }]);
});

test('reminders: the GR officer hears once per step about papers and tasks; a paper with a task is left alone', () => {
  const c = setup();
  const sid = c.person('G300');
  c.hrDoc(sid, 'PASSPORT', S.addDays(D, 30));
  const lid = c.licence('TEST Chamber', S.addDays(D, 30), 30);
  const first = G.reminders(c.db);
  assert.equal(first.length, 2);
  assert.deepEqual(G.reminders(c.db), [], 'not twice');
  assert.ok(notes(c, c.gr.id).some((n) => n.title === `Expires in 30 days: Passport: TEST G300 (${c.db.prepare('SELECT branch_name FROM branches WHERE id=?').get(c.branch).branch_name})`));
  const t = G.createTask(c.db, c.gr, { maint_document_id: lid, due_date: S.addDays(D, -1) });
  const again = G.reminders(c.db);
  assert.deepEqual(again, [t.number], 'the overdue task, not the paper it covers');
});

test('role: an administrator can give someone a GR officer login', () => {
  const c = setup();
  const AD = require('../src/admin');
  assert.ok(AD.ROLES.includes('GR_OFFICER'));
  const r = AD.addUser(c.db, c.admin, { name: 'TEST GR 2', username: 'test.gr2', role: 'GR_OFFICER' });
  assert.ok(r);
  assert.equal(c.user('test.gr2').role, 'GR_OFFICER');
});

test('reminders: a step missed by the daily job, or a paper added between steps, is still told once', () => {
  const c = setup();
  const sid = c.person('G310');
  c.hrDoc(sid, 'PASSPORT', S.addDays(D, 45));   // between 60 and 30
  c.licence('TEST gone', S.addDays(D, -2), 30); // expired while nothing ran
  c.licence('TEST old', S.addDays(D, -40), 30); // long expired: on the board, no late notice
  assert.equal(G.reminders(c.db).length, 2);
  assert.deepEqual(G.reminders(c.db), []);
  const titles = notes(c, c.gr.id).map((n) => n.title);
  assert.ok(titles.some((t) => t.startsWith('Expires in 45 days: Passport')) && titles.some((t) => t.startsWith('Expired: ')));
  assert.deepEqual([61, 60, 45, 30, 8, 7, 1, 0, -7, -8].map((l) => H.reachedStep([60, 30, 7], l)), [null, 60, 60, 30, 30, 7, 7, 0, 0, null]);
  // HR's own alerts follow the same rule
  assert.equal(H.documentAlerts(c.db).length, 1);
  assert.equal(H.documentAlerts(c.db).length, 0);
});

test('exit re-entry: told on the day the person must be back; a finished task is no longer late', () => {
  const c = setup();
  const sid = c.person('G320');
  const t = G.createTask(c.db, c.gr, { kind: 'EXIT_REENTRY', staff_id: sid, due_date: S.addDays(D, 10), return_by: S.addDays(D, -1) });
  assert.deepEqual(G.reminders(c.db), [t.number]);
  assert.deepEqual(G.reminders(c.db), []);
  assert.equal(G.getTask(c.db, c.gr, t.id).late_return, true);
  assert.equal(G.finishTask(c.db, c.gr, t.id, {}).late_return, false);
});
