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
// A list written today is made to have existed since an earlier day (its rule starts then).
const backdate = (db, tid, from) => {
  db.prepare('UPDATE chk_templates SET starts_on=? WHERE id=?').run(from, tid);
  db.prepare('UPDATE chk_template_periods SET from_day=? WHERE template_id=?').run(from, tid);
};
const doneRun = (db, tid, u, date) => db.prepare("INSERT INTO chk_runs (template_id, branch_id, run_date, status, started_by, started_at, done_by, done_at) VALUES (?,?,?,'DONE',?,?,?,?)")
  .run(tid, u.branch_id, date, u.id, '2026-01-01T00:00:00Z', u.id, '2026-01-01T00:00:00Z');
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
  backdate(db, t.id, addDays(day, -4));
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

test('checklists: a change to a line that was answered does not rewrite the finished checklists', () => {
  const { db, admin, cfo, b1, day } = setup();
  const t = CK.saveTemplate(db, admin, null, { ...LIST, items: [
    { text_en: 'TEST fridge temperature', answer: 'NUMBER', min_value: 0, max_value: 5 }, { text_en: 'TEST floor is clean' }] });
  const [fridge, floor] = t.items;
  CK.saveAnswer(db, b1, t.id, { item_id: fridge.id, value: 4 });
  CK.saveAnswer(db, b1, t.id, { item_id: floor.id, result: 'OK' });
  const run = CK.finish(db, b1, t.id);
  // the administrator turns the fridge line into a freezer line and only moves the other line
  const t2 = CK.saveTemplate(db, admin, t.id, { ...LIST, items: [
    { id: floor.id, text_en: 'TEST floor is clean' }, { id: fridge.id, text_en: 'TEST freezer temperature', answer: 'NUMBER', max_value: -18 }] });
  assert.equal(t2.items[0].id, floor.id, 'a line that only moved stays the same line');
  assert.notEqual(t2.items[1].id, fridge.id, 'a changed line that was answered becomes a new line');
  assert.deepEqual([t2.items[1].text_en, t2.items[1].min_value, t2.items[1].max_value], ['TEST freezer temperature', null, -18]);
  // the finished checklist still reads as it was filled: the fridge question, its range and an OK answer
  const was = CK.runDetail(db, cfo, run.run_id);
  assert.deepEqual(was.items.map((i) => [i.text_en, i.min_value, i.max_value, i.value, i.result]).sort(),
    [['TEST floor is clean', null, null, null, 'OK'], ['TEST fridge temperature', 0, 5, 4, 'OK']]);
  // a line nobody answered is changed in place
  const t3 = CK.saveTemplate(db, admin, t.id, { ...LIST, items: [{ id: floor.id, text_en: 'TEST floor is clean' }, { id: t2.items[1].id, text_en: 'TEST freezer temperature', answer: 'NUMBER', max_value: -20 }] });
  assert.deepEqual([t3.items[1].id, t3.items[1].max_value], [t2.items[1].id, -20]);
  // a problem reported on the old line keeps the old question in the office's problems list
  const p = CK.saveTemplate(db, admin, null, { ...LIST, name: 'TEST second', items: [{ text_en: 'TEST oven is off' }] });
  CK.saveAnswer(db, b1, p.id, { item_id: p.items[0].id, result: 'FAIL', note: 'TEST left on' });
  CK.finish(db, b1, p.id);
  CK.saveTemplate(db, admin, p.id, { ...LIST, name: 'TEST second', items: [{ id: p.items[0].id, text_en: 'TEST grill is off' }] });
  assert.deepEqual(CK.results(db, cfo, { from: day, to: day }).problems.map((x) => [x.text_en, x.note]), [['TEST oven is off', 'TEST left on']]);
  assert.deepEqual(CK.listTemplates(db, cfo).templates.find((x) => x.id === p.id).items.map((i) => i.text_en), ['TEST grill is off']);
});

test('checklists: a change of branches, days or on/off counts from the day it is made, not for earlier days', () => {
  const { db, admin, cfo, b1, b2, day } = setup();
  const one = [{ text_en: 'TEST floor is clean' }];
  // for four days the list was for b1 only, and b1 finished every earlier day
  const t = CK.saveTemplate(db, admin, null, { ...LIST, items: one, all_branches: false, branch_ids: [b1.branch_id] });
  backdate(db, t.id, addDays(day, -4));
  for (const back of [1, 2, 3, 4]) doneRun(db, t.id, b1, addDays(day, -back));
  const range = { from: addDays(day, -6), to: day };
  const row = (r, u) => r.branches.find((x) => x.branch_id === u.branch_id);
  // today b2 is added: b2 did not miss the earlier days and loses no point for them
  CK.saveTemplate(db, admin, t.id, { ...LIST, items: [{ id: t.items[0].id, ...one[0] }], all_branches: false, branch_ids: [b1.branch_id, b2.branch_id] });
  let r = CK.results(db, cfo, range);
  assert.deepEqual([row(r, b2).expected, row(r, b2).missed], [0, 0]);
  assert.deepEqual([row(r, b1).expected, row(r, b1).done], [4, 4]);
  assert.equal(r.runs.find((x) => x.branch_id === b2.branch_id && x.date === day).status, 'DUE', 'due for b2 from today');
  assert.deepEqual(CK.today(db, b2).lists.map((l) => l.name), ['TEST Opening']);
  assert.deepEqual(CK.today(db, b2).earlier, [], 'nothing was due for b2 before today');
  const sc = DB.branchScorecard(db, admin, range);
  assert.equal(sc.branches.find((x) => x.branch_id === b2.branch_id).lost.checklists, 0);
  // today b1 is taken off: its earlier finished days still show and still count
  CK.saveTemplate(db, admin, t.id, { ...LIST, items: [{ id: t.items[0].id, ...one[0] }], all_branches: false, branch_ids: [b2.branch_id] });
  r = CK.results(db, cfo, range);
  assert.deepEqual([row(r, b1).expected, row(r, b1).done], [4, 4]);
  assert.deepEqual(CK.today(db, b1).lists, []);
  assert.equal(CK.today(db, b1).earlier.length, 4);
  // a weekday taken off today does not hide the earlier days; a weekday added today does not make earlier days missed
  const weekday = String(new Date(`${day}T00:00:00Z`).getUTCDay());
  const w = CK.saveTemplate(db, admin, null, { ...LIST, name: 'TEST days', items: one, days: weekday });
  backdate(db, w.id, addDays(day, -13));
  CK.saveTemplate(db, admin, w.id, { ...LIST, name: 'TEST days', items: [{ id: w.items[0].id, ...one[0] }], days: '0123456' });
  const rw = CK.results(db, cfo, { from: addDays(day, -13), to: day, branch_id: b1.branch_id });
  assert.deepEqual(rw.runs.filter((x) => x.name === 'TEST days').map((x) => [x.date, x.status]), [[day, 'DUE'], [addDays(day, -7), 'MISSED']], 'only the weekday it had then');
  // switched off today: earlier days stay as they were, and nothing is due from today
  CK.saveTemplate(db, admin, w.id, { ...LIST, name: 'TEST days', items: [{ id: w.items[0].id, ...one[0] }], days: '0123456', active: false });
  const ro = CK.results(db, cfo, { from: addDays(day, -13), to: day, branch_id: b1.branch_id });
  assert.deepEqual(ro.runs.filter((x) => x.name === 'TEST days').map((x) => [x.date, x.status]), [[addDays(day, -7), 'MISSED']]);
  assert.ok(DB.branchScorecard(db, admin, { from: addDays(day, -13), to: day }).branches.find((x) => x.branch_id === b1.branch_id).checklists_due >= 1);
});

test('checklists: the ready-made municipality lists save as they are, and a freezer reading is judged', () => {
  const vm = require('node:vm'), fs = require('node:fs'), path = require('node:path');
  const ctx = vm.createContext({ say: (en) => en, LANG: 'en', esc: String, state: { me: {} } });
  vm.runInContext(`${fs.readFileSync(path.join(__dirname, '..', 'public', 'checklists.js'), 'utf8')}\n;globalThis.__R = CHK_READY.map((r) => chkReady(r.key));`, ctx);
  const lists = JSON.parse(JSON.stringify(ctx.__R));
  const { db, admin, b1 } = setup();
  assert.equal(lists.length, 4);
  for (const l of lists) {
    const t = CK.saveTemplate(db, admin, null, l);
    assert.deepEqual([t.name, t.name_ar, t.kind, t.days, t.items.length], [l.name, l.name_ar, l.kind, l.days, l.items.length]);
    l.items.forEach((i, k) => {
      assert.equal(t.items[k].text_en, i.text_en, 'no line is cut short');
      assert.equal(t.items[k].text_ar, i.text_ar);
      assert.match(i.text_ar, /[\u0600-\u06FF]/);
      // every line explains itself: a picture, and as many steps in Arabic as in English
      assert.deepEqual([t.items[k].how_en, t.items[k].how_ar, t.items[k].ready_key], [i.how_en, i.how_ar, i.ready_key], 'no step is cut short');
      assert.ok(fs.existsSync(path.join(__dirname, '..', 'public', 'chk', `${i.ready_key}.png`)), i.ready_key);
      assert.ok(i.how_en.split('\n').length >= 2);
      assert.equal(i.how_ar.split('\n').length, i.how_en.split('\n').length, i.ready_key);
    });
  }
  const open = CK.listTemplates(db, admin).templates.find((x) => x.kind === 'OPENING');
  const cold = open.items.find((i) => i.max_value === -18);
  const said = (value) => CK.saveAnswer(db, b1, open.id, { item_id: cold.id, value }).items.find((i) => i.id === cold.id);
  assert.equal(said('-20').result, 'OK');
  assert.equal(said('−٢٠').result, 'OK', 'Arabic digits and a long minus are read');
  assert.equal(said('-19,5').value, -19.5);
  assert.equal(said('-12').result, 'FAIL');
  assert.throws(() => said('cold'), /number/);
});

const JPG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(40)]);
const MP4 = (n) => { const b = Buffer.alloc(n, 7); b.write('\0\0\0\x20ftypisom', 0, 'latin1'); return b; };
function send(db, user, mime, buf) {
  const up = CK.startGuide(db, user, { mime, size: buf.length });
  for (let n = 0; n < up.parts; n += 1) CK.addGuidePart(db, user, up.id, n, { data: buf.subarray(n * up.part_size, (n + 1) * up.part_size).toString('base64') });
  return up.id;
}
const bytes = (f) => f.data || require('node:fs').readFileSync(f.file);

test('checklists: a line carries its explanation to the branch, and it can change after the line was answered', () => {
  const { db, admin, b1 } = setup();
  const t = CK.saveTemplate(db, admin, null, { ...LIST, items: [{ ...LIST.items[0], how_en: 'Sweep\nWash', how_ar: 'اكنس\nاغسل', ready_key: 'kitchen' }, LIST.items[1]] });
  let line = CK.getRun(db, b1, t.id).items[0];
  assert.deepEqual([line.how_en, line.how_ar, line.ready_key, line.guide_photo_id, line.guide_video], ['Sweep\nWash', 'اكنس\nاغسل', 'kitchen', null, null]);
  CK.saveAnswer(db, b1, t.id, { item_id: line.id, result: 'OK' });
  // the office's own photo and a video of more than one part
  const film = MP4(3 * 1024 * 1024 + 500), photo = send(db, admin, 'image/jpeg', JPG), video = send(db, admin, 'video/mp4', film);
  const items = (extra) => [{ id: line.id, ...LIST.items[0], ...extra }, { id: t.items[1].id, ...LIST.items[1] }];
  CK.saveTemplate(db, admin, t.id, { ...LIST, items: items({ guide_photo_id: photo, guide_video_id: video }) });
  let now = CK.getRun(db, b1, t.id).items[0];
  assert.equal(now.id, line.id, 'the answered line stays the same line');
  assert.equal(now.result, 'OK');
  assert.deepEqual([now.how_en, now.ready_key, now.guide_photo_id, now.guide_video.parts], ['Sweep\nWash', 'kitchen', photo, 2], 'what was not sent is kept');
  assert.equal(CK.getGuidePart(db, photo, 0).mime, 'image/jpeg');
  assert.ok(Buffer.concat([0, 1].map((n) => bytes(CK.getGuidePart(db, video, n)))).equals(film));
  // the answered line asks something else: a new line, with the same explanation
  CK.saveTemplate(db, admin, t.id, { ...LIST, items: [{ id: line.id, text_en: 'TEST floor and walls are clean' }] });
  now = CK.listTemplates(db, admin).templates[0].items[0];
  assert.notEqual(now.id, line.id);
  assert.deepEqual([now.how_en, now.guide_photo_id, now.guide_video_id], ['Sweep\nWash', photo, video]);
  // taken off: the files go once they are a day old, and not before
  CK.saveTemplate(db, admin, t.id, { ...LIST, items: [{ id: now.id, text_en: now.text_en, how_en: '', guide_photo_id: null, guide_video_id: null }] });
  assert.equal(CK.listTemplates(db, admin).templates[0].items[0].how_en, null);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM chk_guides').get().n, 2);
  db.prepare("UPDATE chk_guides SET created_at='2026-01-01T00:00:00.000Z'").run();
  CK.saveTemplate(db, admin, t.id, { ...LIST, items: [{ id: now.id, text_en: now.text_en }] });
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM chk_guides').get().n, 0);
  assert.throws(() => CK.getGuidePart(db, video, 0), status(404));
});

test('checklists: an explanation’s file is checked, and only the administrator sends one', () => {
  const { db, admin, cfo, b1 } = setup();
  for (const u of [cfo, b1]) assert.throws(() => CK.startGuide(db, u, { mime: 'video/mp4', size: 10 }), status(403));
  assert.throws(() => CK.startGuide(db, admin, { mime: 'application/pdf', size: 10 }), /Choose a photo/);
  assert.throws(() => CK.startGuide(db, admin, { mime: 'video/mp4', size: 21 * 1024 * 1024 }), status(413));
  assert.throws(() => CK.startGuide(db, admin, { mime: 'image/png', size: 0 }), /empty/);
  assert.throws(() => send(db, admin, 'video/mp4', Buffer.alloc(200, 65)), /not a video/);
  const up = CK.startGuide(db, admin, { mime: 'video/mp4', size: 3 * 1024 * 1024 + 9 });
  assert.throws(() => CK.addGuidePart(db, cfo, up.id, 0, { data: '' }), status(403));
  assert.throws(() => CK.addGuidePart(db, admin, up.id, 1, { data: '' }), /in order/);
  assert.throws(() => CK.addGuidePart(db, admin, up.id, 0, { data: 'AAAA' }), /whole/);
  assert.throws(() => CK.getGuidePart(db, up.id, 0), status(404), 'half a video is not shown');
  assert.throws(() => CK.saveTemplate(db, admin, null, { ...LIST, items: [{ text_en: 'TEST x', guide_video_id: up.id }] }), /did not arrive/);
  const photo = send(db, admin, 'image/jpeg', JPG);
  assert.throws(() => CK.saveTemplate(db, admin, null, { ...LIST, items: [{ text_en: 'TEST x', guide_video_id: photo }] }), /did not arrive/, 'a photo is not a video');
  assert.equal(CK.saveTemplate(db, admin, null, { ...LIST, items: [{ text_en: 'TEST x', ready_key: '../logo' }] }).items[0].ready_key, null);
});
