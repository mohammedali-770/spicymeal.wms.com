'use strict';
// Branch checklists: the office writes the lists (opening, closing, cleaning, food safety), each branch fills its lists
// once per business day, and the office sees which were done, which were missed and what was reported as a problem.
// A line is a tick or a number that must stay in a range; a line can ask for a photo; a problem can open a maintenance
// request. Missed checklists cost points on the Branch Scorecard (src/dashboard.js).
const { AppError, bad, notFound, conflict, id, reqDate, audit, now, addDays } = require('./services');

const ADM = 'ADMIN', CFO = 'CFO', ACC = 'ACCOUNTANT', BR = 'BRANCH';
const OFFICE = [ADM, CFO, ACC];
const KINDS = ['OPENING', 'CLOSING', 'CLEANING', 'FOOD_SAFETY', 'OTHER'];
const MAX_ITEMS = 60, MAX_PHOTOS = 3, MAX_PHOTO_BYTES = 2e6, MAX_RANGE_DAYS = 92;
const SCORE_POINTS = 15;   // the most a branch loses on the scorecard for missed checklists

// The business day ends at 04:00 Riyadh (01:00 UTC), as on the till: a closing checklist filled at 01:30 belongs to the day before.
const businessDay = (iso = now()) => new Date(Date.parse(iso) - 3600e3).toISOString().slice(0, 10);
const dow = (day) => new Date(`${day}T00:00:00Z`).getUTCDay();
const str = (v, max) => (v === undefined || v === null ? null : String(v).trim().slice(0, max) || null);
const num = (v, field) => {
  if (v === undefined || v === null || String(v).trim() === '') return null;
  const n = Number(v);
  if (!Number.isFinite(n) || Math.abs(n) > 1e6) throw bad(`${field} must be a number`);
  return Math.round(n * 100) / 100;
};
const office = (user) => { if (!OFFICE.includes(user.role)) throw new AppError(403, 'You do not have access to this'); };
const admin = (user) => { if (user.role !== ADM) throw new AppError(403, 'Only the administrator can change checklists'); };
function branchOf(user) {
  if (user.role !== BR || !user.branch_id) throw new AppError(403, 'Checklists are filled by the branch');
  return user.branch_id;
}

// ───────────────────────── the lists (office) ─────────────────────────
function loadTemplates(db, { onlyActive = false } = {}) {
  const tpls = db.prepare(`SELECT t.*, u.name AS created_by_name FROM chk_templates t LEFT JOIN users u ON u.id=t.created_by ${onlyActive ? 'WHERE t.active=1' : ''} ORDER BY t.active DESC, t.name, t.id`).all();
  const items = db.prepare('SELECT * FROM chk_items WHERE active=1 ORDER BY template_id, position, id').all();
  const links = db.prepare('SELECT template_id, branch_id FROM chk_template_branches').all();
  return tpls.map((t) => ({ ...t, all_branches: !!t.all_branches, active: !!t.active,
    items: items.filter((i) => i.template_id === t.id).map((i) => ({ ...i, needs_photo: !!i.needs_photo, active: undefined })),
    branch_ids: links.filter((l) => l.template_id === t.id).map((l) => l.branch_id) }));
}
function listTemplates(db, user) {
  office(user);
  return { kinds: KINDS, can_edit: user.role === ADM, templates: loadTemplates(db),
    branches: db.prepare('SELECT id, branch_code, branch_name FROM branches WHERE active=1 ORDER BY branch_name').all() };
}
function readTemplate(db, body) {
  const name = str(body.name, 80);
  if (!name) throw bad('Give the checklist a name');
  if (!KINDS.includes(body.kind)) throw bad('Choose what kind of checklist this is');
  const days = [...new Set(String(body.days ?? '0123456').split('').filter((c) => /[0-6]/.test(c)))].sort().join('');
  if (!days) throw bad('Choose at least one day of the week');
  const all = body.all_branches === undefined ? true : !!body.all_branches;
  const branchIds = all ? [] : [...new Set((Array.isArray(body.branch_ids) ? body.branch_ids : []).map((b) => id(b, 'branch')))];
  if (!all && !branchIds.length) throw bad('Choose at least one branch');
  for (const b of branchIds) if (!db.prepare('SELECT 1 FROM branches WHERE id=? AND active=1').get(b)) throw bad('Unknown branch');
  const raw = Array.isArray(body.items) ? body.items : [];
  if (!raw.length) throw bad('Add at least one line');
  if (raw.length > MAX_ITEMS) throw bad(`At most ${MAX_ITEMS} lines in one checklist`);
  const items = raw.map((it, k) => {
    const text = str(it?.text_en, 200);
    if (!text) throw bad(`Line ${k + 1}: write what to check`);
    const answer = it.answer === 'NUMBER' ? 'NUMBER' : 'CHECK';
    const min = answer === 'NUMBER' ? num(it.min_value, `Line ${k + 1}: the lowest value`) : null;
    const max = answer === 'NUMBER' ? num(it.max_value, `Line ${k + 1}: the highest value`) : null;
    if (answer === 'NUMBER' && min == null && max == null) throw bad(`Line ${k + 1}: give the lowest or the highest value allowed`);
    if (min != null && max != null && min > max) throw bad(`Line ${k + 1}: the lowest value is above the highest`);
    return { id: it.id ? id(it.id, 'line') : null, text_en: text, text_ar: str(it.text_ar, 200), answer, min_value: min, max_value: max, needs_photo: it.needs_photo ? 1 : 0 };
  });
  return { name, name_ar: str(body.name_ar, 80), kind: body.kind, days, all_branches: all ? 1 : 0, active: body.active === undefined ? 1 : body.active ? 1 : 0, branchIds, items };
}
function saveTemplate(db, user, templateId, body) {
  admin(user);
  return db.tx(() => {
    const f = readTemplate(db, body || {});
    let tid = templateId == null ? null : id(templateId, 'checklist');
    const at = now();
    if (tid) {
      if (!db.prepare('SELECT 1 FROM chk_templates WHERE id=?').get(tid)) throw notFound('Checklist not found');
      db.prepare('UPDATE chk_templates SET name=?, name_ar=?, kind=?, days=?, all_branches=?, active=?, updated_at=? WHERE id=?')
        .run(f.name, f.name_ar, f.kind, f.days, f.all_branches, f.active, at, tid);
    } else {
      tid = Number(db.prepare('INSERT INTO chk_templates (name, name_ar, kind, days, all_branches, active, starts_on, created_by, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?)')
        .run(f.name, f.name_ar, f.kind, f.days, f.all_branches, f.active, businessDay(at), user.id, at, at).lastInsertRowid);
    }
    db.prepare('DELETE FROM chk_template_branches WHERE template_id=?').run(tid);
    for (const b of f.branchIds) db.prepare('INSERT INTO chk_template_branches (template_id, branch_id) VALUES (?,?)').run(tid, b);
    // a line that was answered before is kept (switched off), so earlier days still read as they were filled
    const mine = new Set(db.prepare('SELECT id FROM chk_items WHERE template_id=?').all(tid).map((r) => r.id));
    const kept = new Set();
    f.items.forEach((it, k) => {
      if (it.id && mine.has(it.id)) {
        db.prepare('UPDATE chk_items SET position=?, text_en=?, text_ar=?, answer=?, min_value=?, max_value=?, needs_photo=?, active=1 WHERE id=?')
          .run(k, it.text_en, it.text_ar, it.answer, it.min_value, it.max_value, it.needs_photo, it.id);
        kept.add(it.id);
      } else {
        db.prepare('INSERT INTO chk_items (template_id, position, text_en, text_ar, answer, min_value, max_value, needs_photo) VALUES (?,?,?,?,?,?,?,?)')
          .run(tid, k, it.text_en, it.text_ar, it.answer, it.min_value, it.max_value, it.needs_photo);
      }
    });
    for (const old of mine) if (!kept.has(old)) db.prepare('UPDATE chk_items SET active=0 WHERE id=?').run(old);
    audit(db, user, templateId == null ? 'CHK_TEMPLATE_ADD' : 'CHK_TEMPLATE_SAVE', 'chk_template', tid, `Checklist "${f.name}" ${templateId == null ? 'added' : 'changed'} (${f.items.length} lines)`);
    return loadTemplates(db).find((t) => t.id === tid);
  });
}

// ───────────────────────── which list is due where ─────────────────────────
const appliesTo = (t, branchId) => t.all_branches || t.branch_ids.includes(branchId);
const dueOn = (t, day) => t.active && t.starts_on <= day && t.days.includes(String(dow(day)));

// ───────────────────────── the branch fills ─────────────────────────
function runView(db, run, tpl) {
  const answers = run ? db.prepare(`SELECT a.*, u.name AS answered_by_name, j.number AS maint_number FROM chk_answers a LEFT JOIN users u ON u.id=a.answered_by
    LEFT JOIN maint_jobs j ON j.id=a.maint_job_id WHERE a.run_id=?`).all(run.id) : [];
  const photos = run ? db.prepare('SELECT p.id, p.answer_id FROM chk_photos p JOIN chk_answers a ON a.id=p.answer_id WHERE a.run_id=? ORDER BY p.id').all(run.id) : [];
  const byItem = new Map(answers.map((a) => [a.item_id, a]));
  // the lines as they are now; for a finished day also the lines that were answered then and have since been taken off the list
  const items = db.prepare('SELECT * FROM chk_items WHERE template_id=? ORDER BY position, id').all(tpl.id)
    .filter((i) => (run && run.status === 'DONE' ? byItem.has(i.id) : i.active))
    .map((i) => {
      const a = byItem.get(i.id);
      return { id: i.id, text_en: i.text_en, text_ar: i.text_ar, answer: i.answer, min_value: i.min_value, max_value: i.max_value, needs_photo: !!i.needs_photo,
        result: a ? a.result : null, value: a ? a.value : null, note: a ? a.note : null, answer_id: a ? a.id : null,
        maint_job_id: a ? a.maint_job_id : null, maint_number: a ? a.maint_number : null,
        answered_by_name: a ? a.answered_by_name : null, answered_at: a ? a.answered_at : null,
        photo_ids: a ? photos.filter((p) => p.answer_id === a.id).map((p) => p.id) : [] };
    });
  return { template_id: tpl.id, name: tpl.name, name_ar: tpl.name_ar, kind: tpl.kind, run_id: run ? run.id : null, run_date: run ? run.run_date : null,
    status: run ? run.status : 'TODO', done_at: run ? run.done_at : null, items,
    answered: items.filter((i) => i.result).length, problems: items.filter((i) => i.result === 'FAIL').length };
}
const getRunRow = (db, tid, branchId, day) => db.prepare('SELECT * FROM chk_runs WHERE template_id=? AND branch_id=? AND run_date=?').get(tid, branchId, day);
function dueTemplate(db, user, templateId) {
  const branchId = branchOf(user), day = businessDay();
  const tpl = loadTemplates(db).find((t) => t.id === id(templateId, 'checklist'));
  if (!tpl || !appliesTo(tpl, branchId) || !dueOn(tpl, day)) throw notFound('This checklist is not due in your branch today');
  return { branchId, day, tpl };
}
function today(db, user) {
  const branchId = branchOf(user), day = businessDay();
  const tpls = loadTemplates(db, { onlyActive: true }).filter((t) => appliesTo(t, branchId));
  const lists = tpls.filter((t) => dueOn(t, day)).map((t) => {
    const v = runView(db, getRunRow(db, t.id, branchId, day), t);
    return { template_id: t.id, name: t.name, name_ar: t.name_ar, kind: t.kind, lines: v.items.length, answered: v.answered, problems: v.problems, status: v.status, done_at: v.done_at };
  });
  // the last 14 days: what was due and what was finished
  const from = addDays(day, -14), to = addDays(day, -1);
  const done = new Set(db.prepare("SELECT template_id, run_date FROM chk_runs WHERE branch_id=? AND status='DONE' AND run_date BETWEEN ? AND ?").all(branchId, from, to).map((r) => `${r.template_id}|${r.run_date}`));
  const earlier = [];
  for (let d = to; d >= from; d = addDays(d, -1)) {
    const due = tpls.filter((t) => dueOn(t, d));
    if (due.length) earlier.push({ date: d, due: due.length, done: due.filter((t) => done.has(`${t.id}|${d}`)).length });
  }
  return { day, lists, earlier };
}
function getRun(db, user, templateId) {
  const { branchId, day, tpl } = dueTemplate(db, user, templateId);
  return { day, ...runView(db, getRunRow(db, tpl.id, branchId, day), tpl) };
}
function saveAnswer(db, user, templateId, body) {
  const { branchId, day, tpl } = dueTemplate(db, user, templateId);
  const item = tpl.items.find((i) => i.id === id(body?.item_id, 'line'));
  if (!item) throw notFound('That line is not on this checklist');
  let result = String(body.result || ''), value = null;
  const note = str(body.note, 500);
  if (item.answer === 'NUMBER' && result !== 'NA') {
    value = num(body.value, 'The value');
    if (value == null) throw bad('Type the value you measured');
    result = (item.min_value != null && value < item.min_value) || (item.max_value != null && value > item.max_value) ? 'FAIL' : 'OK';
  } else if (!['OK', 'FAIL', 'NA'].includes(result)) throw bad('Choose OK, Problem or Not applicable');
  if (result === 'FAIL' && item.answer === 'CHECK' && !note) throw bad('Write what the problem is');
  return db.tx(() => {
    let run = getRunRow(db, tpl.id, branchId, day);
    if (run && run.status === 'DONE') throw conflict('This checklist is already finished for today');
    if (!run) {
      db.prepare('INSERT INTO chk_runs (template_id, branch_id, run_date, started_by, started_at) VALUES (?,?,?,?,?)').run(tpl.id, branchId, day, user.id, now());
      run = getRunRow(db, tpl.id, branchId, day);
    }
    const had = db.prepare('SELECT * FROM chk_answers WHERE run_id=? AND item_id=?').get(run.id, item.id);
    if (had) db.prepare('UPDATE chk_answers SET result=?, value=?, note=?, answered_by=?, answered_at=? WHERE id=?').run(result, value, note, user.id, now(), had.id);
    else db.prepare('INSERT INTO chk_answers (run_id, item_id, result, value, note, answered_by, answered_at) VALUES (?,?,?,?,?,?,?)').run(run.id, item.id, result, value, note, user.id, now());
    const ans = db.prepare('SELECT * FROM chk_answers WHERE run_id=? AND item_id=?').get(run.id, item.id);
    // a problem that needs a repair goes to maintenance as a normal request, once
    if (result === 'FAIL' && body.raise_request && !ans.maint_job_id) {
      const M = require('./maintenance');
      const said = value != null ? `Measured ${value}${note ? `. ${note}` : ''}` : note;
      const job = M.createJob(db, user, { category: M.CATEGORIES.some(([c]) => c === body.category) ? body.category : 'OTHER',
        title: `${tpl.name}: ${item.text_en}`.slice(0, 150), description: said });
      db.prepare('UPDATE chk_answers SET maint_job_id=? WHERE id=?').run(job.id, ans.id);
    }
    return { day, ...runView(db, run, tpl) };
  });
}
function answerForPhoto(db, user, answerId) {
  const a = db.prepare(`SELECT a.*, r.branch_id, r.status, r.run_date FROM chk_answers a JOIN chk_runs r ON r.id=a.run_id WHERE a.id=?`).get(id(answerId, 'answer'));
  if (!a) throw notFound('Not found');
  if (user.role === BR ? a.branch_id !== user.branch_id : !OFFICE.includes(user.role)) throw notFound('Not found');
  return a;
}
function addPhoto(db, user, answerId, { data } = {}) {
  branchOf(user);
  const a = answerForPhoto(db, user, answerId);
  if (a.status === 'DONE') throw conflict('This checklist is already finished for today');
  if (db.prepare('SELECT COUNT(*) AS n FROM chk_photos WHERE answer_id=?').get(a.id).n >= MAX_PHOTOS) throw conflict(`At most ${MAX_PHOTOS} photos on one line`);
  const buf = Buffer.from(String(data || '').replace(/^data:[^,]*,/, ''), 'base64');
  const isJpeg = buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  const isPng = buf.length > 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  if (!isJpeg && !isPng) throw bad('That file is not a photo (JPEG or PNG)');
  if (buf.length > MAX_PHOTO_BYTES) throw new AppError(413, 'The photo is too large');
  const name = `checklist-${a.id}-${require('node:crypto').randomBytes(8).toString('hex')}.${isJpeg ? 'jpg' : 'png'}`;
  require('./filestore').putFile(db, name, buf);
  const pid = Number(db.prepare('INSERT INTO chk_photos (answer_id, file_name, mime, size, created_by, created_at) VALUES (?,?,?,?,?,?)')
    .run(a.id, name, isJpeg ? 'image/jpeg' : 'image/png', buf.length, user.id, now()).lastInsertRowid);
  return { id: pid };
}
function getPhoto(db, user, photoId) {
  const ph = db.prepare('SELECT * FROM chk_photos WHERE id=?').get(id(photoId, 'photo'));
  if (!ph) throw notFound('Not found');
  answerForPhoto(db, user, ph.answer_id);
  const f = require('./filestore').readFile(db, ph.file_name);
  if (!f) throw notFound('Not found');
  return { ...f, mime: ph.mime };
}
// A wrong photo is taken off again while the checklist is still open.
function removePhoto(db, user, photoId) {
  branchOf(user);
  const ph = db.prepare('SELECT * FROM chk_photos WHERE id=?').get(id(photoId, 'photo'));
  if (!ph) throw notFound('Not found');
  const a = answerForPhoto(db, user, ph.answer_id);
  if (a.status === 'DONE') throw conflict('This checklist is already finished for today');
  db.prepare('DELETE FROM chk_photos WHERE id=?').run(ph.id);
  require('./filestore').removeFile(db, ph.file_name);
  return { ok: true };
}
function finish(db, user, templateId) {
  const { branchId, day, tpl } = dueTemplate(db, user, templateId);
  return db.tx(() => {
    const run = getRunRow(db, tpl.id, branchId, day);
    if (run && run.status === 'DONE') throw conflict('This checklist is already finished for today');
    const v = runView(db, run, tpl);
    const open = v.items.filter((i) => !i.result).length;
    if (!run || open) throw bad(open === 1 ? 'One line is not answered yet' : `${open || v.items.length} lines are not answered yet`);
    const noPhoto = v.items.filter((i) => i.needs_photo && i.result !== 'NA' && !i.photo_ids.length).length;
    if (noPhoto) throw bad(noPhoto === 1 ? 'One line still needs its photo' : `${noPhoto} lines still need their photo`);
    db.prepare("UPDATE chk_runs SET status='DONE', done_by=?, done_at=? WHERE id=?").run(user.id, now(), run.id);
    audit(db, user, 'CHK_DONE', 'chk_run', run.id, `Checklist "${tpl.name}" finished for ${day}${v.problems ? ` with ${v.problems} problem${v.problems === 1 ? '' : 's'}` : ''}`);
    return { day, ...runView(db, getRunRow(db, tpl.id, branchId, day), tpl) };
  });
}

// ───────────────────────── what the office sees ─────────────────────────
// Every checklist that was due in the period, one row per branch and day: finished, started but not finished, or
// missed. Today's lists count only once they are finished: the day is not over yet.
function dueRows(db, f, t, branchId) {
  const day = businessDay();
  const tpls = loadTemplates(db, { onlyActive: true });
  const branches = db.prepare(`SELECT id, branch_code, branch_name FROM branches WHERE active=1 ${branchId ? 'AND id=?' : ''} ORDER BY branch_name`).all(...(branchId ? [branchId] : []));
  const runs = new Map(db.prepare(`SELECT r.*, u.name AS done_by_name, (SELECT COUNT(*) FROM chk_answers a WHERE a.run_id=r.id AND a.result='FAIL') AS problems
    FROM chk_runs r LEFT JOIN users u ON u.id=r.done_by WHERE r.run_date BETWEEN ? AND ?`).all(f, t).map((r) => [`${r.template_id}|${r.branch_id}|${r.run_date}`, r]));
  const rows = [];
  for (let d = t > day ? day : t; d >= f; d = addDays(d, -1)) {
    for (const tp of tpls) {
      if (!dueOn(tp, d)) continue;
      for (const b of branches) {
        if (!appliesTo(tp, b.id)) continue;
        const r = runs.get(`${tp.id}|${b.id}|${d}`);
        const status = r && r.status === 'DONE' ? 'DONE' : d === day ? (r ? 'OPEN' : 'DUE') : 'MISSED';
        rows.push({ date: d, branch_id: b.id, branch_name: b.branch_name, template_id: tp.id, name: tp.name, name_ar: tp.name_ar, kind: tp.kind,
          status, started: !!r, run_id: r ? r.id : null, problems: r ? r.problems : 0, done_at: r ? r.done_at : null, done_by_name: r ? r.done_by_name : null });
      }
    }
  }
  return { rows, branches };
}
function period(q) {
  const t = q.to ? reqDate(q.to, 'to') : businessDay();
  const f = q.from ? reqDate(q.from, 'from') : addDays(t, -6);
  if (f > t) throw bad('"From" date must be on or before "To" date');
  if ((Date.parse(t) - Date.parse(f)) / 86400000 > MAX_RANGE_DAYS) throw bad(`Choose at most ${MAX_RANGE_DAYS} days`);
  return { f, t };
}
function results(db, user, q = {}) {
  office(user);
  const { f, t } = period(q);
  const only = q.branch_id ? id(q.branch_id, 'branch') : null;
  const { rows, branches } = dueRows(db, f, t, only);
  const counted = rows.filter((r) => r.status === 'DONE' || r.status === 'MISSED');
  const per = branches.map((b) => {
    const mine = counted.filter((r) => r.branch_id === b.id);
    const done = mine.filter((r) => r.status === 'DONE').length;
    return { branch_id: b.id, branch_code: b.branch_code, branch_name: b.branch_name, expected: mine.length, done, missed: mine.length - done,
      problems: rows.filter((r) => r.branch_id === b.id).reduce((a, r) => a + r.problems, 0), done_pct: mine.length ? Math.round((done / mine.length) * 100) : null };
  }).sort((a, b) => (a.done_pct ?? 101) - (b.done_pct ?? 101) || a.branch_name.localeCompare(b.branch_name));
  const problems = db.prepare(`SELECT a.id AS answer_id, a.value, a.note, a.maint_job_id, j.number AS maint_number, j.status AS maint_status, r.id AS run_id, r.run_date, r.branch_id, b.branch_name,
      t.name, t.name_ar, i.text_en, i.text_ar, i.answer, i.min_value, i.max_value, u.name AS answered_by_name
    FROM chk_answers a JOIN chk_runs r ON r.id=a.run_id JOIN chk_templates t ON t.id=r.template_id JOIN chk_items i ON i.id=a.item_id JOIN branches b ON b.id=r.branch_id
      LEFT JOIN users u ON u.id=a.answered_by LEFT JOIN maint_jobs j ON j.id=a.maint_job_id
    WHERE a.result='FAIL' AND r.run_date BETWEEN ? AND ? ${only ? 'AND r.branch_id=?' : ''} ORDER BY r.run_date DESC, b.branch_name, a.id LIMIT 300`).all(f, t, ...(only ? [only] : []));
  const ph = db.prepare('SELECT id FROM chk_photos WHERE answer_id=? ORDER BY id');
  for (const p of problems) p.photo_ids = ph.all(p.answer_id).map((x) => x.id);
  const expected = counted.length, done = counted.filter((r) => r.status === 'DONE').length;
  return { from: f, to: t, today: businessDay(), can_edit: user.role === ADM, has_templates: loadTemplates(db, { onlyActive: true }).length > 0,
    totals: { expected, done, missed: expected - done, problems: problems.length, done_pct: expected ? Math.round((done / expected) * 100) : null },
    branches: per, runs: rows.slice(0, 500), problems,
    all_branches: db.prepare('SELECT id, branch_name FROM branches WHERE active=1 ORDER BY branch_name').all() };
}
// One filled checklist as the branch left it (the office, or the branch itself).
function runDetail(db, user, runId) {
  const run = db.prepare('SELECT r.*, b.branch_name, u.name AS done_by_name FROM chk_runs r JOIN branches b ON b.id=r.branch_id LEFT JOIN users u ON u.id=r.done_by WHERE r.id=?').get(id(runId, 'checklist'));
  if (!run || (user.role === BR ? run.branch_id !== user.branch_id : !OFFICE.includes(user.role))) throw notFound('Checklist not found');
  const tpl = loadTemplates(db).find((t) => t.id === run.template_id);
  const v = runView(db, { ...run, status: 'DONE' }, tpl);   // read as a finished day: the lines that were answered
  return { ...v, status: run.status, branch_id: run.branch_id, branch_name: run.branch_name, done_by_name: run.done_by_name };
}
// For the Branch Scorecard: checklists that were due and finished per branch, and the points lost for the missed ones.
function scorePart(db, f, t) {
  const out = new Map();
  if (!db.prepare('SELECT 1 FROM chk_templates WHERE active=1').get()) return out;
  for (const r of dueRows(db, f, t, null).rows) {
    if (r.status !== 'DONE' && r.status !== 'MISSED') continue;
    const e = out.get(r.branch_id) || { expected: 0, done: 0 };
    e.expected += 1; if (r.status === 'DONE') e.done += 1;
    out.set(r.branch_id, e);
  }
  for (const e of out.values()) e.lost = Math.round((1 - e.done / e.expected) * SCORE_POINTS);
  return out;
}

module.exports = { listTemplates, saveTemplate, today, getRun, saveAnswer, addPhoto, getPhoto, removePhoto, finish, results, runDetail, scorePart,
  KINDS, SCORE_POINTS, internal: { businessDay, dueOn, appliesTo } };
