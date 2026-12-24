'use strict';
// Branch checklists (made-up data, marked TEST): the office writes a list, a branch fills it for the business day, a
// problem opens a maintenance request, the office reads what was done and missed, and the scorecard takes points for
// missed lists.
const test = require('node:test');
const assert = require('node:assert/strict');
const { openDb } = require('../src/db');
const CK = require('../src/checklists');
const DB = require('../src/dashboard');
const { addDays } = require('../src/services');

const status = (n) => (e) => e.status === n;
const PNG = `data:image/png;base64,${Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(24)]).toString('base64')}`;

function setup() {
  const { db } = openDb(':memory:');
  if (!db.isPostgres) db.uploadsDir = require('node:fs').mkdtempSync(require('node:path').join(require('node:os').tmpdir(), 'chk-test-'));
  const one = (role) => db.prepare('SELECT * FROM users WHERE role=? ORDER BY id').get(role);
  const admin = one('ADMIN'), cfo = one('CFO');
  const [b1, b2] = db.prepare("SELECT * FROM users WHERE role='BRANCH' AND branch_id IS NOT NULL ORDER BY id").all();
  return { db, admin, cfo, b1, b2, day: CK.internal.businessDay() };
}
const LIST = { name: 'TEST Opening', name_ar: 'قائمة تجريبية', kind: 'OPENING', items: [
  { text_en: 'TEST floor is clean', text_ar: 'الأرضية نظيفة' },
  { text_en: 'TEST fridge temperature', answer: 'NUMBER', min_value: 0, max_value: 5, needs_photo: true }] };

test('checklists: only the administrator writes lists, and a list must be complete', () => {
  const { db, admin, cfo, b1 } = setup();
  assert.throws(() => CK.saveTemplate(db, cfo, null, LIST), status(403));
  assert.throws(() => CK.saveTemplate(db, b1, null, LIST), status(403));
  assert.throws(() => CK.saveTemplate(db, admin, null, { ...LIST, name: ' ' }), /name/);
  assert.throws(() => CK.saveTemplate(db, admin, null, { ...LIST, kind: 'X' }), /kind/);
  assert.throws(() => CK.saveTemplate(db, admin, null, { ...LIST, items: [] }), /at least one line/);
  assert.throws(() => CK.saveTemplate(db, admin, null, { ...LIST, days: 'x' }), /day of the week/);
  assert.throws(() => CK.saveTemplate(db, admin, null, { ...LIST, all_branches: false, branch_ids: [] }), /at least one branch/);
  assert.throws(() => CK.saveTemplate(db, admin, null, { ...LIST, items: [{ text_en: 'TEST t', answer: 'NUMBER' }] }), /lowest or the highest/);
  assert.throws(() => CK.saveTemplate(db, admin, null, { ...LIST, items: [{ text_en: 'TEST t', answer: 'NUMBER', min_value: 9, max_value: 1 }] }), /above the highest/);
  const t = CK.saveTemplate(db, admin, null, LIST);
  assert.equal(t.items.length, 2);
  assert.equal(t.items[1].needs_photo, true);
  assert.equal(CK.listTemplates(db, cfo).can_edit, false, 'the CFO reads the lists but cannot change them');
  assert.throws(() => CK.listTemplates(db, b1), status(403));
  // a line taken off the list is switched off, not deleted; a kept line keeps its id
  const t2 = CK.saveTemplate(db, admin, t.id, { ...LIST, items: [{ id: t.items[1].id, text_en: 'TEST fridge temperature', answer: 'NUMBER', max_value: 5 }, { text_en: 'TEST new line' }] });
  assert.deepEqual(t2.items.map((i) => i.text_en), ['TEST fridge temperature', 'TEST new line']);
  assert.equal(t2.items[0].id, t.items[1].id);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM chk_items WHERE template_id=?').get(t.id).n, 3);
});

test('checklists: a branch fills today’s list; a value outside the range is a problem and can open a maintenance request', () => {
  const { db, admin, b1, b2, day } = setup();
  const t = CK.saveTemplate(db, admin, null, LIST);
  const [tick, temp] = t.items;
  let td = CK.today(db, b1);
  assert.equal(td.day, day);
  assert.deepEqual(td.lists.map((l) => [l.name, l.lines, l.answered, l.status]), [['TEST Opening', 2, 0, 'TODO']]);
  assert.throws(() => CK.today(db, admin), status(403), 'the office does not fill');
  assert.throws(() => CK.saveAnswer(db, b1, t.id, { item_id: tick.id, result: 'MAYBE' }), /Choose OK/);
  assert.throws(() => CK.saveAnswer(db, b1, t.id, { item_id: tick.id, result: 'FAIL' }), /what the problem is/);
  assert.throws(() => CK.saveAnswer(db, b1, t.id, { item_id: temp.id }), /value you measured/);
  assert.throws(() => CK.saveAnswer(db, b1, t.id, { item_id: 999999, result: 'OK' }), status(404));
  let r = CK.saveAnswer(db, b1, t.id, { item_id: tick.id, result: 'OK' });
  assert.equal(r.status, 'OPEN');
  assert.throws(() => CK.finish(db, b1, t.id), /One line is not answered/);
  r = CK.saveAnswer(db, b1, t.id, { item_id: temp.id, value: '3.5' });
  assert.equal(r.items[1].result, 'OK', 'inside the range');
  r = CK.saveAnswer(db, b1, t.id, { item_id: temp.id, value: 9, note: 'TEST fridge is warm', raise_request: true, category: 'HARDWARE' });
  assert.equal(r.items[1].result, 'FAIL', 'the server decides from the range');
  assert.equal(r.problems, 1);
  assert.match(r.items[1].maint_number, /^MJ-/);
  const job = db.prepare('SELECT * FROM maint_jobs WHERE id=?').get(r.items[1].maint_job_id);
  assert.equal(job.branch_id, b1.branch_id);
  assert.equal(job.category, 'HARDWARE');
  assert.match(job.title, /TEST Opening: TEST fridge temperature/);
  // saving the same line again does not open a second request
  CK.saveAnswer(db, b1, t.id, { item_id: temp.id, value: 10, raise_request: true });
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM maint_jobs').get().n, 1);
  // the photo the line asks for
  assert.throws(() => CK.finish(db, b1, t.id), /needs its photo/);
  const answerId = r.items[1].answer_id;
  assert.throws(() => CK.addPhoto(db, b1, answerId, { data: Buffer.from('hello').toString('base64') }), /not a photo/);
  assert.throws(() => CK.addPhoto(db, b2, answerId, { data: PNG }), status(404), 'another branch cannot reach it');
  const ph = CK.addPhoto(db, b1, answerId, { data: PNG });
  assert.equal(CK.getPhoto(db, b1, ph.id).mime, 'image/png');
  assert.equal(CK.getPhoto(db, admin, ph.id).mime, 'image/png');
  assert.throws(() => CK.getPhoto(db, b2, ph.id), status(404));
  CK.addPhoto(db, b1, answerId, { data: PNG }); CK.addPhoto(db, b1, answerId, { data: PNG });
  assert.throws(() => CK.addPhoto(db, b1, answerId, { data: PNG }), /At most 3/);
  // a wrong photo comes off again while the list is open: only its own branch can, and its place is free again
  const extra = db.prepare('SELECT id FROM chk_photos WHERE answer_id=? ORDER BY id DESC').get(answerId).id;
  assert.throws(() => CK.removePhoto(db, b2, extra), status(404));
  assert.throws(() => CK.removePhoto(db, admin, extra), status(403));
  CK.removePhoto(db, b1, extra);
  assert.throws(() => CK.getPhoto(db, b1, extra), status(404));
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM chk_photos WHERE answer_id=?').get(answerId).n, 2);
  const done = CK.finish(db, b1, t.id);
  assert.equal(done.status, 'DONE');
  assert.throws(() => CK.saveAnswer(db, b1, t.id, { item_id: tick.id, result: 'NA' }), status(409));
  assert.throws(() => CK.finish(db, b1, t.id), status(409));
  assert.throws(() => CK.addPhoto(db, b1, answerId, { data: PNG }), status(409));
  assert.throws(() => CK.removePhoto(db, b1, ph.id), status(409), 'a finished list keeps its photos');
  td = CK.today(db, b1);
  assert.deepEqual([td.lists[0].status, td.lists[0].answered, td.lists[0].problems], ['DONE', 2, 1]);
  // the other branch has its own copy of the day
  assert.equal(CK.today(db, b2).lists[0].status, 'TODO');
  // the filled list as the office reads it, and as the branch itself does; not as another branch
  const view = CK.runDetail(db, admin, done.run_id);
  assert.equal(view.items.length, 2);
  assert.equal(view.items[1].photo_ids.length, 2);
  assert.equal(CK.runDetail(db, b1, done.run_id).status, 'DONE');
  assert.throws(() => CK.runDetail(db, b2, done.run_id), status(404));
});

test('checklists: a list for chosen branches and chosen days is due only there and then', () => {
  const { db, admin, b1, b2, day } = setup();
  const weekday = String(new Date(`${day}T00:00:00Z`).getUTCDay()), other = String((Number(weekday) + 1) % 7);
  const mine = CK.saveTemplate(db, admin, null, { ...LIST, name: 'TEST one branch', all_branches: false, branch_ids: [b1.branch_id] });
  CK.saveTemplate(db, admin, null, { ...LIST, name: 'TEST other day', days: other });
  CK.saveTemplate(db, admin, null, { ...LIST, name: 'TEST switched off', active: false });
  assert.deepEqual(CK.today(db, b1).lists.map((l) => l.name), ['TEST one branch']);
  assert.deepEqual(CK.today(db, b2).lists, []);
  assert.throws(() => CK.getRun(db, b2, mine.id), status(404));
  assert.equal(CK.getRun(db, b1, mine.id).items.length, 2);
});

test('checklists: the office sees done and missed lists, and missed lists cost points on the scorecard', () => {
  const { db, admin, cfo, b1, b2, day } = setup();
  const t = CK.saveTemplate(db, admin, null, { ...LIST, items: [{ text_en: 'TEST floor is clean' }] });
  // the list has existed for four days: b1 finished three of the earlier days, b2 none; today is not over
  db.prepare('UPDATE chk_templates SET starts_on=? WHERE id=?').run(addDays(day, -4), t.id);
  for (const back of [1, 2, 3]) {
    db.prepare("INSERT INTO chk_runs (template_id, branch_id, run_date, status, started_by, started_at, done_by, done_at) VALUES (?,?,?,'DONE',?,?,?,?)")
      .run(t.id, b1.branch_id, addDays(day, -back), b1.id, '2026-01-01T00:00:00Z', b1.id, '2026-01-01T00:00:00Z');
  }
  assert.throws(() => CK.results(db, b1, {}), status(403));
  assert.throws(() => CK.results(db, admin, { from: addDays(day, -200), to: day }), /at most/);
  const r = CK.results(db, cfo, { from: addDays(day, -6), to: day });
  const row = (u) => r.branches.find((x) => x.branch_id === u.branch_id);
  assert.deepEqual([row(b1).expected, row(b1).done, row(b1).missed, row(b1).done_pct], [4, 3, 1, 75]);
  assert.deepEqual([row(b2).expected, row(b2).done, row(b2).missed, row(b2).done_pct], [4, 0, 4, 0]);
  assert.equal(r.runs.find((x) => x.branch_id === b1.branch_id && x.date === day).status, 'DUE', 'today is not missed yet');
  assert.equal(r.totals.expected, r.branches.reduce((a, x) => a + x.expected, 0));
  // finishing today's list counts at once
  CK.saveAnswer(db, b1, t.id, { item_id: t.items[0].id, result: 'FAIL', note: 'TEST dirty' });
  CK.finish(db, b1, t.id);
  const r2 = CK.results(db, admin, { from: addDays(day, -6), to: day, branch_id: b1.branch_id });
  assert.deepEqual([r2.branches.length, r2.branches[0].expected, r2.branches[0].done], [1, 5, 4]);
  assert.deepEqual(r2.problems.map((p) => [p.text_en, p.note, p.branch_id]), [['TEST floor is clean', 'TEST dirty', b1.branch_id]]);
  // the scorecard: b1 missed 1 of 5 (3 points), b2 missed all four (15)
  const sc = DB.branchScorecard(db, admin, { from: addDays(day, -6), to: day });
  const s = (u) => sc.branches.find((x) => x.branch_id === u.branch_id);
  assert.equal(sc.checklist_points, 15);
  assert.deepEqual([s(b1).checklists_due, s(b1).checklists_done, s(b1).lost.checklists], [5, 4, 3]);
  assert.deepEqual([s(b2).checklists_due, s(b2).checklists_done, s(b2).lost.checklists], [4, 0, 15]);
});

test('checklists: with no list written, nobody loses a point', () => {
  const { db, admin } = setup();
  const sc = DB.branchScorecard(db, admin, {});
  assert.equal(sc.checklist_points, 0);
  assert.ok(sc.branches.every((b) => b.lost.checklists === 0 && b.checklists_due === 0));
  assert.equal(CK.results(db, admin, {}).has_templates, false);
});
