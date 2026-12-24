'use strict';
// The equipment register (src/assets.js): asset codes, moves and status kept as history, jobs that change the status,
// who sees what, QR labels, and the Asset Register for accounts with cost, depreciation and maintenance spend.
const test = require('node:test');
const assert = require('node:assert/strict');
const { openDb } = require('../src/db');
const S = require('../src/services');
const M = require('../src/maintenance');
const A = require('../src/assets');
const FX = require('../src/fixedassets');
const GL = require('../src/ledger');

function setup() {
  const { db } = openDb(':memory:');
  const user = (email) => db.prepare('SELECT * FROM users WHERE email=?').get(email);
  const branch = (name) => db.prepare('SELECT id FROM branches WHERE branch_name=?').get(name).id;
  return { db, user, branch, sup: user('maintenance'), acc: user('accounts'), cfo: user('cfo'), admin: user('admin'), tech: user('tech1'), jish: user('jish'), awjam: user('awjam') };
}
const D = S.today();

test('assets: codes are given by themselves, moves and status changes are kept, and the history cannot be changed', () => {
  const { db, sup, jish, branch } = setup();
  const fryer = A.saveAsset(db, sup, null, { name: 'Fryer 2', kind: 'EQUIPMENT', category: 'FRYER', brand: 'Henny Penny', model: 'OFE-322', tag: 'SN-7781',
    location_type: 'BRANCH', branch_id: branch('Jish'), purchase_date: '2025-03-01', warranty_until: S.addDays(D, 10) });
  assert.equal(fryer.code, 'EQ-0001');
  const van = A.saveAsset(db, sup, null, { name: 'Van 1', kind: 'VEHICLE', category: 'VAN', location_type: 'COMPANY' });
  assert.equal(van.code, 'VH-0001');
  assert.equal(A.saveAsset(db, sup, null, { name: 'Oven', kind: 'EQUIPMENT', location_type: 'WAREHOUSE' }).code, 'EQ-0002');
  assert.throws(() => A.saveAsset(db, sup, null, { name: 'Copy', kind: 'EQUIPMENT', code: 'eq-0001', location_type: 'WAREHOUSE' }), /already used/);
  assert.throws(() => A.saveAsset(db, sup, null, { name: 'X', kind: 'EQUIPMENT', category: 'ROCKET', location_type: 'WAREHOUSE' }), /type/);
  assert.throws(() => A.saveAsset(db, sup, null, { name: 'X', kind: 'EQUIPMENT', location_type: 'WAREHOUSE', purchase_date: '2025-05-01', warranty_until: '2025-01-01' }), /warranty/i);
  assert.throws(() => A.saveAsset(db, jish, null, { name: 'X', kind: 'EQUIPMENT', location_type: 'WAREHOUSE' }), /supervisor/);

  // moved from Jish to Awjam: the branch and the history follow
  let a = A.moveAsset(db, sup, fryer.id, { location_type: 'BRANCH', branch_id: branch('Awjam'), note: 'Jish got a new one' });
  assert.equal(a.branch_id, branch('Awjam'));
  assert.throws(() => A.moveAsset(db, sup, fryer.id, { location_type: 'BRANCH', branch_id: branch('Awjam') }), /already there/);
  assert.deepEqual(a.history.map((h) => h.kind), ['MOVED', 'ADDED']);
  assert.equal(a.history[0].from_place, 'Jish');
  assert.equal(a.history[0].to_place, 'Awjam');
  // moving it through the edit form is recorded the same way
  A.saveAsset(db, sup, fryer.id, { location_type: 'FACTORY' });
  assert.equal(A.getAsset(db, sup, fryer.id).history[0].to_place, 'Factory');

  // retiring needs a reason, and keeps the old Active switch in step
  assert.throws(() => A.changeStatus(db, sup, van.id, { status: 'RETIRED' }), /why/);
  a = A.changeStatus(db, sup, van.id, { status: 'RETIRED', note: 'Sold' });
  assert.equal(a.status, 'RETIRED');
  assert.equal(db.prepare('SELECT active FROM maint_assets WHERE id=?').get(van.id).active, 0);
  assert.throws(() => A.moveAsset(db, sup, van.id, { location_type: 'WAREHOUSE' }), /retired/);
  A.saveAsset(db, sup, van.id, { active: true });
  assert.equal(A.getAsset(db, sup, van.id).status, 'IN_SERVICE');

  assert.throws(() => db.prepare('UPDATE maint_asset_log SET note=?').run('x'), /never changed/);
  assert.throws(() => db.prepare('DELETE FROM maint_asset_log').run(), /never deleted/);
  // warranty ending in 10 days shows for the supervisor
  assert.deepEqual(A.warranties(db).map((w) => [w.id, w.warranty_state]), [[fryer.id, 'ENDING']]);
  assert.equal(M.supervisorHome(db, sup).warranties.length, 1);
});

test('assets: a reported breakdown puts it out of order; starting the job puts it under repair; closing it puts it back to working', () => {
  const { db, sup, tech, jish, awjam, branch } = setup();
  const fryer = A.saveAsset(db, sup, null, { name: 'Fryer 1', kind: 'EQUIPMENT', category: 'FRYER', location_type: 'BRANCH', branch_id: branch('Jish') });
  const j = M.createJob(db, jish, { category: 'HARDWARE', title: 'Fryer will not heat', asset_id: fryer.id, asset_down: '1' });
  assert.equal(A.getAsset(db, sup, fryer.id).status, 'OUT_OF_ORDER');
  assert.equal(M.supervisorHome(db, sup).assets_down.length, 1);
  M.updateJob(db, sup, j.id, { tech_id: tech.id });
  M.startJob(db, tech, j.id);
  assert.equal(A.getAsset(db, sup, fryer.id).status, 'UNDER_REPAIR');
  // a second open job on it keeps it under repair until that one is closed too
  const j2 = M.createJob(db, jish, { category: 'HARDWARE', title: 'Fryer basket handle loose', asset_id: fryer.id });
  M.finishJob(db, tech, j.id, { work_note: 'New thermostat' });
  M.closeJob(db, sup, j.id, {});
  assert.equal(A.getAsset(db, sup, fryer.id).status, 'UNDER_REPAIR');
  M.cancelJob(db, sup, j2.id, { reason: 'Same visit' });
  const j3 = M.createJob(db, sup, { category: 'HARDWARE', title: 'Check after repair', asset_id: fryer.id, location_type: 'BRANCH', branch_id: branch('Jish'), tech_id: tech.id });
  M.finishJob(db, tech, j3.id, { work_note: 'Checked' });
  M.closeJob(db, sup, j3.id, {});
  const a = A.getAsset(db, sup, fryer.id);
  assert.equal(a.status, 'IN_SERVICE');
  assert.deepEqual(a.history.filter((h) => h.kind === 'STATUS').map((h) => h.to_status), ['IN_SERVICE', 'UNDER_REPAIR', 'OUT_OF_ORDER']);
  assert.equal(a.history.find((h) => h.to_status === 'OUT_OF_ORDER').job_number, db.prepare('SELECT number FROM maint_jobs WHERE id=?').get(j.id).number);

  // who sees it: the branch it is at (without costs), not another branch; the asset page lists the branch's own jobs
  const seen = A.getAsset(db, jish, fryer.id);
  assert.equal(seen.cost_h, undefined);
  assert.equal(seen.books, undefined);
  assert.equal(seen.can.report, true);
  assert.equal(seen.can.edit, false);
  assert.ok(seen.jobs_list.length >= 1);
  assert.throws(() => A.getAsset(db, awjam, fryer.id), /not at your place/);
  assert.deepEqual(A.listAssets(db, jish).map((x) => x.id), [fryer.id]);
  assert.equal(A.listAssets(db, awjam).length, 0);
  assert.equal(A.findByCode(db, jish, 'eq-0001').id, fryer.id);
  assert.equal(A.findByCode(db, jish, `https://erp.example.com/#/assets/${fryer.id}`).id, fryer.id);
  // on the website a label scanned at another branch still opens its simple page (the register may be behind on a
  // move); the phone app, which opens the full page, is still told it is not at their place
  assert.equal(A.findByCode(db, awjam, 'EQ-0001', true).id, fryer.id);
  assert.throws(() => A.findByCode(db, awjam, 'EQ-0001'), /not at your place/);
});

test('assets: accounts see cost, depreciation and book value next to maintenance spend, and where the two disagree', () => {
  const { db, sup, acc, cfo, admin, jish, branch } = setup();
  const oven = A.saveAsset(db, sup, null, { name: 'Oven', kind: 'EQUIPMENT', category: 'OVEN', location_type: 'BRANCH', branch_id: branch('Jish') });
  const grill = A.saveAsset(db, sup, null, { name: 'Grill', kind: 'EQUIPMENT', category: 'GRILL', location_type: 'WAREHOUSE' });
  const cash = GL.accountFor(db, 'CASH_HQ');
  const start = `${S.addDays(D, -400).slice(0, 7)}-01`;
  const fa = FX.createAsset(db, acc, { name: 'Oven', category: 'KITCHEN', branch_id: branch('Jish'), acquired_date: start, cost: '12000', life_months: 60, funding: 'PAID', paid_account_id: cash, maint_asset_id: oven.id });
  FX.createAsset(db, acc, { name: 'Office desks', category: 'FURNITURE', location: 'HEAD_OFFICE', acquired_date: start, cost: '3000', life_months: 60, funding: 'PAID', paid_account_id: cash });
  // a contractor job on the oven: 500.00
  const j = M.createJob(db, jish, { category: 'HARDWARE', title: 'Oven door seal', asset_id: oven.id });
  M.updateJob(db, sup, j.id, { contractor_name: 'Cool Fix' });
  M.setJobCost(db, sup, j.id, { cost: '500', invoice_no: 'INV-9' });

  const r = A.register(db, acc);
  const o = r.assets.find((x) => x.id === oven.id);
  assert.equal(o.books.cost_h, 1200000);
  assert.ok(o.books.accumulated_h > 0, 'depreciation so far');
  assert.equal(o.books.book_value_h, 1200000 - o.books.accumulated_h);
  assert.equal(o.books.monthly_h, 20000);
  assert.equal(o.cost_h, 50000);
  assert.equal(o.books_flag, null);
  assert.equal(r.assets.find((x) => x.id === grill.id).books_flag, 'NOT_IN_BOOKS');
  assert.deepEqual(r.books_only.map((f) => f.name), ['Office desks']);
  assert.equal(r.totals.not_in_books, 1);
  assert.equal(r.totals.maintenance_h, 50000);

  // retired in maintenance but still depreciating: flagged until accounts record it as sold
  A.changeStatus(db, sup, oven.id, { status: 'RETIRED', note: 'Scrapped' });
  assert.equal(A.register(db, cfo).assets.find((x) => x.id === oven.id).books_flag, 'RETIRED_STILL_IN_BOOKS');
  FX.disposeAsset(db, acc, fa.id, { date: D, note: 'Scrapped' });
  assert.equal(A.register(db, cfo).assets.find((x) => x.id === oven.id).books_flag, null);

  // the asset page: accounts, the CFO and the administrator see the books; the supervisor sees costs but not the books
  const page = A.getAsset(db, admin, oven.id);
  assert.equal(page.books_list.length, 1);
  assert.equal(page.jobs_list.length, 1);
  assert.equal(page.by_year.reduce((s, y) => s + y.total_h, 0), 50000);
  const supPage = A.getAsset(db, sup, oven.id);
  assert.equal(supPage.cost_h, 50000);
  assert.equal(supPage.books, undefined);
  assert.equal(A.register(db, sup).can_see_books, false);
  assert.throws(() => A.register(db, jish), /only/);
});

test('assets: QR labels point at the asset page; codes are filled in for assets made before the register', () => {
  const { db, sup, jish } = setup();
  const a = A.saveAsset(db, sup, null, { name: 'Freezer', kind: 'EQUIPMENT', location_type: 'WAREHOUSE' });
  const [l] = A.labels(db, sup, { ids: [a.id], base: 'https://portal.example.com/' });
  assert.equal(l.url, `https://portal.example.com/#/assets/${a.id}`);
  assert.match(l.qr, /^data:image\/svg\+xml;base64,/);
  assert.throws(() => A.labels(db, sup, { ids: [a.id], base: 'javascript:alert(1)' }), /address/);
  assert.throws(() => A.labels(db, jish, { ids: [a.id], base: 'https://x.example.com' }), /supervisor/);
  // an asset added before codes existed gets the next one when the database opens
  db.prepare("INSERT INTO maint_assets (name, kind, location_type, active) VALUES ('Old van', 'VEHICLE', 'COMPANY', 0)").run();
  A.ensure(db);
  const old = db.prepare("SELECT code, status FROM maint_assets WHERE name='Old van'").get();
  assert.equal(old.code, 'VH-0001');
  assert.equal(old.status, 'RETIRED');
});

test('assets: a breakdown report rejected or cancelled before any work puts the asset back to working', () => {
  const { db, sup, tech, jish, branch } = setup();
  const fryer = A.saveAsset(db, sup, null, { name: 'Fryer', kind: 'EQUIPMENT', location_type: 'BRANCH', branch_id: branch('Jish') });
  const status = () => A.getAsset(db, sup, fryer.id).status;
  const down = () => M.createJob(db, jish, { category: 'HARDWARE', title: 'Fryer stopped', asset_id: fryer.id, asset_down: '1' });
  M.rejectJob(db, sup, down().id, { reason: 'It was unplugged' });
  assert.equal(status(), 'IN_SERVICE');
  const j = down();
  M.cancelJob(db, jish, j.id, { reason: 'Works again' });
  assert.equal(status(), 'IN_SERVICE');
  // work had begun and was given up: it may still be broken, so the supervisor decides
  const j2 = down();
  M.updateJob(db, sup, j2.id, { tech_id: tech.id });
  M.startJob(db, tech, j2.id);
  M.cancelJob(db, sup, j2.id, { reason: 'Waiting for a part' });
  assert.equal(status(), 'UNDER_REPAIR');
  // repaired by one job while a second report was still open: dropping the second one completes it
  A.changeStatus(db, sup, fryer.id, { status: 'IN_SERVICE' });
  const j3 = down();
  const j4 = M.createJob(db, jish, { category: 'HARDWARE', title: 'Same problem again', asset_id: fryer.id });
  M.updateJob(db, sup, j3.id, { tech_id: tech.id });
  M.finishJob(db, tech, j3.id, { work_note: 'New switch' });
  M.closeJob(db, sup, j3.id, {});
  assert.notEqual(status(), 'IN_SERVICE', 'one job on it is still open');
  M.rejectJob(db, sup, j4.id, { reason: 'Same report' });
  assert.equal(status(), 'IN_SERVICE');
});

test('assets: a retired asset gets no planned jobs, and its schedule and documents can still be changed', () => {
  const { db, sup } = setup();
  const van = A.saveAsset(db, sup, null, { name: 'Van', kind: 'VEHICLE', location_type: 'COMPANY' });
  const oven = A.saveAsset(db, sup, null, { name: 'Oven', kind: 'EQUIPMENT', location_type: 'WAREHOUSE' });
  const plan = (id, title) => ({ title, category: 'HARDWARE', location_type: 'COMPANY', asset_id: id, every_n: 1, every_unit: 'MONTH', next_due: D });
  M.saveSchedule(db, sup, null, plan(van.id, 'Van service'));
  M.saveDocument(db, sup, null, { doc_type: 'Registration', location_type: 'COMPANY', asset_id: van.id, expires_on: S.addDays(D, 20) });
  const s = M.listSchedules(db, sup).find((x) => x.title === 'Van service');
  const doc = db.prepare('SELECT id FROM maint_documents WHERE asset_id=?').get(van.id);
  if (s.open_job_id) M.cancelJob(db, sup, s.open_job_id, { reason: 'Sold' });
  db.prepare('UPDATE maint_schedules SET next_due=? WHERE id=?').run(D, s.id);
  A.changeStatus(db, sup, van.id, { status: 'RETIRED', note: 'Sold' });
  const jobs = () => db.prepare('SELECT COUNT(*) n FROM maint_jobs WHERE schedule_id=?').get(s.id).n;
  const before = jobs();
  M.generateDue(db);
  assert.equal(jobs(), before, 'no job for a retired van');
  assert.equal(M.listSchedules(db, sup).find((x) => x.id === s.id).asset_retired, 1);
  assert.ok(!M.supervisorHome(db, sup).upcoming.some((x) => x.id === s.id));
  M.saveSchedule(db, sup, s.id, { ...plan(van.id, 'Van service'), active: false });
  assert.equal(db.prepare('SELECT active FROM maint_schedules WHERE id=?').get(s.id).active, 0);
  M.saveDocument(db, sup, doc.id, { doc_type: 'Registration', location_type: 'COMPANY', asset_id: van.id, expires_on: S.addDays(D, 20), reference_no: 'OLD-1' });
  // but nothing new can be put on it
  assert.throws(() => M.saveSchedule(db, sup, null, plan(van.id, 'New plan')), /Unknown vehicle/);
  A.changeStatus(db, sup, oven.id, { status: 'RETIRED', note: 'Old' });
  assert.throws(() => M.saveSchedule(db, sup, s.id, plan(oven.id, 'Van service')), /Unknown vehicle/);
});

test('assets: the register totals add up after one is sold, and a retired asset stays in its Fixed Assets record', () => {
  const { db, sup, acc } = setup();
  const cash = GL.accountFor(db, 'CASH_HQ');
  const start = `${S.addDays(D, -400).slice(0, 7)}-01`;
  const make = (name) => {
    const m = A.saveAsset(db, sup, null, { name, kind: 'EQUIPMENT', location_type: 'WAREHOUSE' });
    return { m, f: FX.createAsset(db, acc, { name, category: 'KITCHEN', location: 'WAREHOUSE', acquired_date: start, cost: '12000', life_months: 60, funding: 'PAID', paid_account_id: cash, maint_asset_id: m.id }) };
  };
  const sold = make('Old oven'); make('New oven');
  A.changeStatus(db, sup, sold.m.id, { status: 'RETIRED', note: 'Sold' });
  assert.ok(FX.listAssets(db, acc).maint_assets.some((x) => x.id === sold.m.id));
  FX.disposeAsset(db, acc, sold.f.id, { date: D, note: 'Sold' });
  const t = A.register(db, acc).totals;
  assert.equal(t.cost_h, 1200000);
  assert.equal(t.cost_h - t.accumulated_h, t.book_value_h);
});

test('assets: a scanned label lets any login, an employee login too, report a problem without seeing costs', () => {
  const { db, sup, tech, jish, awjam, branch } = setup();
  db.prepare("INSERT INTO users (name, email, password_hash, role, must_change_password) VALUES ('TEST employee', 'test.emp.scan', 'x', 'EMPLOYEE', 0)").run();
  const emp = db.prepare("SELECT * FROM users WHERE email='test.emp.scan'").get();
  const fridge = A.saveAsset(db, sup, null, { name: 'Fridge 3', kind: 'EQUIPMENT', category: 'FRIDGE', brand: 'True', model: 'T-49', location_type: 'BRANCH',
    branch_id: branch('Jish'), purchase_date: '2025-01-10', warranty_until: S.addDays(D, 100), notes: 'TEST bought with the shop fit-out' });

  // the simple page: what it is and where, nothing about money, supplier, purchase, warranty or history
  const v = A.scanView(db, emp, fridge.id);
  assert.equal(v.code, fridge.code);
  assert.equal(v.branch_name, 'Jish');
  assert.equal(v.can_report, true);
  for (const k of ['cost_h', 'work_h', 'parts_h', 'supplier_name', 'purchase_date', 'warranty_until', 'notes', 'history', 'jobs_list', 'books']) assert.equal(v[k], undefined, k);
  assert.throws(() => A.getAsset(db, emp, fridge.id));   // the full page stays closed to an employee

  // the report is made where the register keeps it, reaches the supervisor and, when it has stopped, puts it out of order
  assert.throws(() => A.reportProblem(db, emp, fridge.id, { title: ' ' }), /Describe the problem/);
  const r = A.reportProblem(db, emp, fridge.id, { title: 'Not cooling', description: 'Since this morning', asset_down: '1' });
  const job = db.prepare('SELECT * FROM maint_jobs WHERE id=?').get(r.id);
  assert.equal(job.location_type, 'BRANCH');
  assert.equal(job.branch_id, branch('Jish'));
  assert.equal(job.asset_id, fridge.id);
  assert.equal(job.requested_by, emp.id);
  assert.equal(job.category, 'HARDWARE');
  assert.equal(job.kind, 'REQUEST');
  assert.equal(A.getAsset(db, sup, fridge.id).status, 'OUT_OF_ORDER');
  const toSup = db.prepare('SELECT * FROM notifications WHERE user_id=? ORDER BY id DESC').get(sup.id);
  assert.match(toSup.title, /New maintenance request/);
  assert.equal(toSup.link, `#/maintenance/${r.id}`);

  // scanning again shows it is already reported, to anyone, the branch it is at and another branch too
  assert.deepEqual(A.scanView(db, emp, fridge.id).requests.map((x) => [x.number, x.mine]), [[r.number, true]]);
  assert.equal(A.scanView(db, jish, fridge.id).requests[0].mine, false);
  assert.equal(A.scanView(db, awjam, fridge.id).requests.length, 1);
  assert.equal(M.listJobs(db, jish, {}).some((j) => j.id === r.id), true, 'the branch follows it with its other requests');

  // done: the employee is told, and the notification opens the equipment page they can see (not the job page)
  M.updateJob(db, sup, r.id, { tech_id: tech.id });
  M.startJob(db, tech, r.id);
  M.finishJob(db, tech, r.id, { work_note: 'New fan motor' });
  M.closeJob(db, sup, r.id, {});
  const toEmp = db.prepare('SELECT * FROM notifications WHERE user_id=? ORDER BY id DESC').get(emp.id);
  assert.match(toEmp.title, /done/);
  assert.equal(toEmp.link, `#/assets/${fridge.id}`);
  const after = A.scanView(db, emp, fridge.id);
  assert.equal(after.status, 'IN_SERVICE');
  assert.deepEqual(after.requests.map((x) => x.status), ['CLOSED'], 'their own report stays in view for a month');
  assert.equal(A.scanView(db, jish, fridge.id).requests.length, 0, 'closed reports of others are not listed');

  // a retired one takes no reports
  A.changeStatus(db, sup, fridge.id, { status: 'RETIRED', note: 'TEST scrapped' });
  assert.equal(A.scanView(db, emp, fridge.id).can_report, false);
  assert.throws(() => A.reportProblem(db, emp, fridge.id, { title: 'Still broken' }), /retired/);
});

test('assets: a problem can be told in a voice note instead of typed, and maintenance plays it back', () => {
  const { db, sup, tech, jish, branch } = setup();
  db.prepare("INSERT INTO users (name, email, password_hash, role, must_change_password) VALUES ('TEST employee', 'test.emp.voice', 'x', 'EMPLOYEE', 0)").run();
  const emp = db.prepare("SELECT * FROM users WHERE email='test.emp.voice'").get();
  if (!db.isPostgres) db.uploadsDir = require('node:fs').mkdtempSync(require('node:path').join(require('node:os').tmpdir(), 'voice-'));
  const grill = A.saveAsset(db, sup, null, { name: 'Grill 1', kind: 'EQUIPMENT', category: 'GRILL', location_type: 'BRANCH', branch_id: branch('Jish') });
  const webm = Buffer.concat([Buffer.from('1a45dfa3', 'hex'), Buffer.alloc(500, 7)]);
  const voice = 'data:audio/webm;base64,' + webm.toString('base64');

  // nothing typed: the voice note is enough, and the job is called "Voice note"
  assert.throws(() => A.reportProblem(db, emp, grill.id, {}), /or record a voice note/);
  assert.throws(() => A.reportProblem(db, emp, grill.id, { voice: Buffer.from('not sound at all').toString('base64') }), /not a voice note/);
  assert.throws(() => A.reportProblem(db, emp, grill.id, { voice: Buffer.concat([Buffer.from('1a45dfa3', 'hex'), Buffer.alloc(2_100_000)]).toString('base64') }), /under 2 minutes/);
  const r = A.reportProblem(db, emp, grill.id, { voice, voice_seconds: '14' });
  const j = M.getJob(db, sup, r.id);
  assert.equal(j.title, 'Voice note');
  assert.equal(j.voice_mime, 'audio/webm');
  assert.equal(j.voice_seconds, 14);

  // the supervisor, the technician on it and the branch can play it; the bytes are the ones recorded
  const played = M.getVoice(db, sup, r.id);
  assert.equal(played.mime, 'audio/webm');
  const bytes = played.data || require('node:fs').readFileSync(played.file);
  assert.ok(Buffer.from(bytes).equals(webm));
  M.updateJob(db, sup, r.id, { tech_id: tech.id });
  assert.ok(M.getVoice(db, tech, r.id));
  assert.ok(M.getVoice(db, jish, r.id));
  assert.throws(() => M.getVoice(db, emp, r.id), (e) => e.status === 403 || e.status === 404);

  // the ordinary request form takes a voice note too (an iPhone records MP4), next to typed words
  const mp4 = Buffer.concat([Buffer.from('00000018', 'hex'), Buffer.from('ftypM4A '), Buffer.alloc(200)]);
  const j2 = M.createJob(db, jish, { category: 'HARDWARE', title: 'Grill flame low', asset_id: grill.id, voice: mp4.toString('base64'), voice_seconds: 30 });
  assert.equal(j2.title, 'Grill flame low');
  assert.equal(M.getVoice(db, sup, j2.id).mime, 'audio/mp4');
  const j3 = M.createJob(db, jish, { category: 'HARDWARE', title: 'No voice here' });
  assert.throws(() => M.getVoice(db, sup, j3.id), /No voice note/);
});
