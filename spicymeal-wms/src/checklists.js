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
const GUIDE_PART = 3 * 1024 * 1024, MAX_VIDEO_BYTES = 20 * 1024 * 1024, MAX_HOW = 800;   // a request to the hosted server is at most 4.5 MB, so a video goes in parts
const SCORE_POINTS = 15;   // the most a branch loses on the scorecard for missed checklists

// The business day ends at 04:00 Riyadh (01:00 UTC), as on the till: a closing checklist filled at 01:30 belongs to the day before.
const businessDay = (iso = now()) => new Date(Date.parse(iso) - 3600e3).toISOString().slice(0, 10);
const dow = (day) => new Date(`${day}T00:00:00Z`).getUTCDay();
const str = (v, max) => (v === undefined || v === null ? null : String(v).trim().slice(0, max) || null);
const num = (v, field) => {
  if (v === undefined || v === null || String(v).trim() === '') return null;
  const n = Number(String(v).trim().replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[٫,]/g, '.').replace(/[−–\u200e\u200f]/g, (c) => (c < '\u2010' ? '' : '-')));   // Arabic digits and a typed long minus
  if (!Number.isFinite(n) || Math.abs(n) > 1e6) throw bad(`${field} must be a number`);
  return Math.round(n * 100) / 100;
};
const office = (user) => { if (!OFFICE.includes(user.role)) throw new AppError(403, 'You do not have access to this'); };
const admin = (user) => { if (user.role !== ADM) throw new AppError(403, 'Only the administrator can change checklists'); };
function branchOf(user) {
  if (user.role !== BR || !user.branch_id) throw new AppError(403, 'Checklists are filled by the branch');
  return user.branch_id;
}

// ───────────────────────── how a line is done right ─────────────────────────
// A line can carry an explanation the branch opens while it fills the list: short steps, a picture and a video. The picture
// is a ready one (public/chk, drawn for the municipality lists) or the office's own photo, which is shown in its place.
const guideName = (key, n) => `chk-guide-${key}-${n}`;
const isJpeg = (b) => b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
const isPng = (b) => b.length > 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
const GUIDE_TYPES = {
  'image/jpeg': ['PHOTO', isJpeg], 'image/png': ['PHOTO', isPng],
  'video/mp4': ['VIDEO', (b) => b.length > 12 && b.toString('latin1', 4, 8) === 'ftyp'],
  'video/webm': ['VIDEO', (b) => b.length > 4 && b.readUInt32BE(0) === 0x1a45dfa3],
};
GUIDE_TYPES['video/quicktime'] = GUIDE_TYPES['video/mp4'];   // a video straight from an iPhone
const fromDataUrl = (data) => Buffer.from(String(data || '').replace(/^data:[^,]*,/, ''), 'base64');

function startGuide(db, user, body) {
  admin(user);
  const [kind] = GUIDE_TYPES[body?.mime] || [];
  if (!kind) throw bad('Choose a photo (JPEG or PNG) or a video (MP4, MOV or WebM)');
  const size = Number(body.size);
  if (!Number.isInteger(size) || size < 1) throw bad('The file is empty');
  if (kind === 'PHOTO' && size > MAX_PHOTO_BYTES) throw new AppError(413, 'The photo is too large');
  if (kind === 'VIDEO' && size > MAX_VIDEO_BYTES) throw new AppError(413, 'The video is too large (at most 20 MB)');
  const parts = Math.ceil(size / GUIDE_PART);
  const gid = Number(db.prepare('INSERT INTO chk_guides (kind, mime, size, parts, file_key, created_by, created_at) VALUES (?,?,?,?,?,?,?)')
    .run(kind, body.mime, size, parts, require('node:crypto').randomBytes(12).toString('hex'), user.id, now()).lastInsertRowid);
  return { id: gid, parts, part_size: GUIDE_PART };
}
function addGuidePart(db, user, guideId, partNo, body) {
  admin(user);
  return db.tx(() => {
    const g = db.prepare('SELECT * FROM chk_guides WHERE id=?').get(id(guideId, 'file'));
    if (!g) throw notFound('Upload not found. Start it again.');
    const n = Number(partNo);
    if (!Number.isInteger(n) || n < 0 || n >= g.parts) throw bad('Invalid part');
    if (n < g.parts_done) return { parts_done: g.parts_done };   // sent twice (a retry): already kept
    if (n > g.parts_done) throw conflict('Parts must be sent in order');
    const buf = fromDataUrl(body?.data);
    if (buf.length !== (n < g.parts - 1 ? GUIDE_PART : g.size - GUIDE_PART * (g.parts - 1))) throw bad('This part of the file did not arrive whole. Try again.');
    if (n === 0 && !GUIDE_TYPES[g.mime][1](buf)) throw bad(g.kind === 'VIDEO' ? 'That file is not a video (MP4, MOV or WebM)' : 'That file is not a photo (JPEG or PNG)');
    require('./filestore').putFile(db, guideName(g.file_key, n), buf);
    db.prepare('UPDATE chk_guides SET parts_done=? WHERE id=?').run(n + 1, g.id);
    return { parts_done: n + 1 };
  });
}
function getGuidePart(db, guideId, partNo) {
  const g = db.prepare('SELECT * FROM chk_guides WHERE id=? AND parts_done=parts').get(id(guideId, 'file'));
  const n = Number(partNo);
  const f = g && Number.isInteger(n) && n >= 0 && n < g.parts ? require('./filestore').readFile(db, guideName(g.file_key, n)) : null;
  if (!f) throw notFound('Not found');
  return { ...f, mime: g.parts === 1 ? g.mime : 'application/octet-stream', keep: true };
}
// Files no line uses any more, and uploads left half-way, go after a day (one just sent may still be waiting for "Save checklist").
function dropUnusedGuides(db) {
  const old = db.prepare(`SELECT g.id, g.file_key, g.parts_done FROM chk_guides g WHERE g.created_at < ?
    AND NOT EXISTS (SELECT 1 FROM chk_items i WHERE i.guide_photo_id=g.id OR i.guide_video_id=g.id)`).all(new Date(Date.now() - 86400e3).toISOString());
  for (const g of old) {
    db.prepare('DELETE FROM chk_guides WHERE id=?').run(g.id);
    for (let n = 0; n < g.parts_done; n += 1) require('./filestore').removeFile(db, guideName(g.file_key, n));
  }
}
const HOW_FIELDS = ['how_en', 'how_ar', 'ready_key', 'guide_photo_id', 'guide_video_id'];
// What the screens need to show it: the steps, the picture's name or number, and the video with its number of parts.
function howOf(db, i) {
  const v = i.guide_video_id ? db.prepare('SELECT id, mime, size, parts FROM chk_guides WHERE id=?').get(i.guide_video_id) : null;
  return { how_en: i.how_en, how_ar: i.how_ar, ready_key: i.ready_key, guide_photo_id: i.guide_photo_id, guide_video_id: i.guide_video_id, guide_video: v ? { ...v } : null };
}
// Only what was sent is read: a line saved without these fields keeps the explanation it has.
function readHow(db, it, k) {
  const out = {};
  const guide = (v, kind) => {
    if (v == null || v === '') return null;
    const g = db.prepare('SELECT id FROM chk_guides WHERE id=? AND kind=? AND parts_done=parts').get(id(v, 'file'), kind);
    if (!g) throw bad(`Line ${k + 1}: the ${kind === 'VIDEO' ? 'video' : 'photo'} did not arrive. Add it again.`);
    return g.id;
  };
  if (it.how_en !== undefined) out.how_en = str(it.how_en, MAX_HOW);
  if (it.how_ar !== undefined) out.how_ar = str(it.how_ar, MAX_HOW);
  if (it.ready_key !== undefined) out.ready_key = /^[a-z-]{2,40}$/.test(it.ready_key || '') ? it.ready_key : null;
  if (it.guide_photo_id !== undefined) out.guide_photo_id = guide(it.guide_photo_id, 'PHOTO');
  if (it.guide_video_id !== undefined) out.guide_video_id = guide(it.guide_video_id, 'VIDEO');
  return out;
}

// ───────────────────────── the lists (office) ─────────────────────────
function loadTemplates(db, { onlyActive = false } = {}) {
  const tpls = db.prepare(`SELECT t.*, u.name AS created_by_name FROM chk_templates t LEFT JOIN users u ON u.id=t.created_by ${onlyActive ? 'WHERE t.active=1' : ''} ORDER BY t.active DESC, t.name, t.id`).all();
  const items = db.prepare('SELECT * FROM chk_items WHERE active=1 ORDER BY template_id, position, id').all();
  const links = db.prepare('SELECT template_id, branch_id FROM chk_template_branches').all();
  const periods = db.prepare('SELECT template_id, from_day, days, all_branches, branch_ids, active FROM chk_template_periods ORDER BY template_id, from_day').all();
  return tpls.map((t) => ({ ...t, all_branches: !!t.all_branches, active: !!t.active,
    items: items.filter((i) => i.template_id === t.id).map((i) => ({ ...i, needs_photo: !!i.needs_photo, ...howOf(db, i), active: undefined })),
    branch_ids: links.filter((l) => l.template_id === t.id).map((l) => l.branch_id),
    periods: periods.filter((p) => p.template_id === t.id).map((p) => ({ from_day: p.from_day, days: p.days, all_branches: !!p.all_branches, branch_ids: JSON.parse(p.branch_ids), active: !!p.active })) }));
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
    return { id: it.id ? id(it.id, 'line') : null, text_en: text, text_ar: str(it.text_ar, 200), answer, min_value: min, max_value: max, needs_photo: it.needs_photo ? 1 : 0, how: readHow(db, it, k) };
  });
  return { name, name_ar: str(body.name_ar, 80), kind: body.kind, days, all_branches: all ? 1 : 0, active: body.active === undefined ? 1 : body.active ? 1 : 0, branchIds, items };
}
function saveTemplate(db, user, templateId, body) {
  admin(user);
  return db.tx(() => {
    const f = readTemplate(db, body || {});
    let tid = templateId == null ? null : id(templateId, 'checklist');
    const at = now();
    let before = null;   // the rule as it stood before this save
    if (tid) {
      const was = db.prepare('SELECT * FROM chk_templates WHERE id=?').get(tid);
      if (!was) throw notFound('Checklist not found');
      before = { days: was.days, all_branches: was.all_branches, active: was.active,
        branch_ids: db.prepare('SELECT branch_id FROM chk_template_branches WHERE template_id=? ORDER BY branch_id').all(tid).map((r) => r.branch_id) };
      db.prepare('UPDATE chk_templates SET name=?, name_ar=?, kind=?, days=?, all_branches=?, active=?, updated_at=? WHERE id=?')
        .run(f.name, f.name_ar, f.kind, f.days, f.all_branches, f.active, at, tid);
    } else {
      tid = Number(db.prepare('INSERT INTO chk_templates (name, name_ar, kind, days, all_branches, active, starts_on, created_by, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?)')
        .run(f.name, f.name_ar, f.kind, f.days, f.all_branches, f.active, businessDay(at), user.id, at, at).lastInsertRowid);
    }
    db.prepare('DELETE FROM chk_template_branches WHERE template_id=?').run(tid);
    for (const b of f.branchIds) db.prepare('INSERT INTO chk_template_branches (template_id, branch_id) VALUES (?,?)').run(tid, b);
    // The rule (days, branches, on or off) counts from today: earlier days keep the rule they had.
    const rule = { days: f.days, all_branches: f.all_branches, branch_ids: JSON.stringify([...f.branchIds].sort((a, b) => a - b)), active: f.active };
    const day = businessDay(at);
    const cur = db.prepare('SELECT * FROM chk_template_periods WHERE template_id=? AND from_day<=? ORDER BY from_day DESC LIMIT 1').get(tid, day);
    if (!cur && templateId != null) {
      // a checklist from before rules were dated: what it was until now applies from its first day
      const was = db.prepare('SELECT * FROM chk_templates WHERE id=?').get(tid);
      if (was.starts_on < day) db.prepare('INSERT INTO chk_template_periods (template_id, from_day, days, all_branches, branch_ids, active, created_by, created_at) VALUES (?,?,?,?,?,?,?,?)')
        .run(tid, was.starts_on, before.days, before.all_branches, JSON.stringify(before.branch_ids), before.active, user.id, at);
    }
    const same = cur && cur.days === rule.days && !!cur.all_branches === !!rule.all_branches && cur.branch_ids === rule.branch_ids && !!cur.active === !!rule.active;
    if (cur && cur.from_day === day) db.prepare('UPDATE chk_template_periods SET days=?, all_branches=?, branch_ids=?, active=?, created_by=?, created_at=? WHERE id=?').run(rule.days, rule.all_branches, rule.branch_ids, rule.active, user.id, at, cur.id);
    else if (!same) db.prepare('INSERT INTO chk_template_periods (template_id, from_day, days, all_branches, branch_ids, active, created_by, created_at) VALUES (?,?,?,?,?,?,?,?)')
      .run(tid, day, rule.days, rule.all_branches, rule.branch_ids, rule.active, user.id, at);
    // A line that was answered keeps what it asked: a change to it becomes a new line and the old one is switched off, so
    // finished checklists still read as they were filled. A line nobody answered yet is changed in place.
    const mine = new Map(db.prepare('SELECT i.*, EXISTS (SELECT 1 FROM chk_answers a WHERE a.item_id=i.id) AS answered FROM chk_items i WHERE i.template_id=?').all(tid).map((r) => [r.id, r]));
    const kept = new Set();
    const sameLine = (o, it) => o.text_en === it.text_en && (o.text_ar || null) === (it.text_ar || null) && o.answer === it.answer
      && (o.min_value ?? null) === (it.min_value ?? null) && (o.max_value ?? null) === (it.max_value ?? null) && !!o.needs_photo === !!it.needs_photo;
    f.items.forEach((it, k) => {
      const old = it.id ? mine.get(it.id) : null;
      if (old && (!Number(old.answered) || sameLine(old, it))) {
        db.prepare('UPDATE chk_items SET position=?, text_en=?, text_ar=?, answer=?, min_value=?, max_value=?, needs_photo=?, active=1 WHERE id=?')
          .run(k, it.text_en, it.text_ar, it.answer, it.min_value, it.max_value, it.needs_photo, it.id);
        kept.add(it.id);
      } else {
        it.id = Number(db.prepare('INSERT INTO chk_items (template_id, position, text_en, text_ar, answer, min_value, max_value, needs_photo) VALUES (?,?,?,?,?,?,?,?)')
          .run(tid, k, it.text_en, it.text_ar, it.answer, it.min_value, it.max_value, it.needs_photo).lastInsertRowid);
      }
      // the explanation is not part of what was answered: a new one also shows on a line that was already filled
      const how = { ...old, ...it.how };
      db.prepare(`UPDATE chk_items SET ${HOW_FIELDS.map((c) => `${c}=?`).join(', ')} WHERE id=?`).run(...HOW_FIELDS.map((c) => how[c] ?? null), it.id);
    });
    for (const old of mine.keys()) if (!kept.has(old)) db.prepare('UPDATE chk_items SET active=0, guide_photo_id=NULL, guide_video_id=NULL WHERE id=?').run(old);
    dropUnusedGuides(db);
    audit(db, user, templateId == null ? 'CHK_TEMPLATE_ADD' : 'CHK_TEMPLATE_SAVE', 'chk_template', tid, `Checklist "${f.name}" ${templateId == null ? 'added' : 'changed'} (${f.items.length} lines)`);
    return loadTemplates(db).find((t) => t.id === tid);
  });
}

// ───────────────────────── which list is due where ─────────────────────────
// The rule in force on a day: the latest dated rule that starts on or before it. Days before the first rule have none.
function ruleOn(t, day) {
  let rule = null;
  for (const p of t.periods) if (p.from_day <= day) rule = p;
  if (rule || t.periods.length) return rule;
  return t.starts_on <= day ? { days: t.days, all_branches: t.all_branches, branch_ids: t.branch_ids, active: t.active } : null;   // a checklist from before rules were dated
}
const appliesTo = (t, branchId, day) => { const r = ruleOn(t, day); return !!r && (r.all_branches || r.branch_ids.includes(branchId)); };
const dueOn = (t, day) => { const r = ruleOn(t, day); return !!r && r.active && r.days.includes(String(dow(day))); };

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
      return { id: i.id, text_en: i.text_en, text_ar: i.text_ar, answer: i.answer, min_value: i.min_value, max_value: i.max_value, needs_photo: !!i.needs_photo, ...howOf(db, i),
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
  if (!tpl || !appliesTo(tpl, branchId, day) || !dueOn(tpl, day)) throw notFound('This checklist is not due in your branch today');
  return { branchId, day, tpl };
}
function today(db, user) {
  const branchId = branchOf(user), day = businessDay();
  const tpls = loadTemplates(db);
  const lists = tpls.filter((t) => dueOn(t, day) && appliesTo(t, branchId, day)).map((t) => {
    const v = runView(db, getRunRow(db, t.id, branchId, day), t);
    return { template_id: t.id, name: t.name, name_ar: t.name_ar, kind: t.kind, lines: v.items.length, answered: v.answered, problems: v.problems, status: v.status, done_at: v.done_at };
  });
  // the last 14 days: what was due and what was finished
  const from = addDays(day, -14), to = addDays(day, -1);
  const done = new Set(db.prepare("SELECT template_id, run_date FROM chk_runs WHERE branch_id=? AND status='DONE' AND run_date BETWEEN ? AND ?").all(branchId, from, to).map((r) => `${r.template_id}|${r.run_date}`));
  const earlier = [];
  for (let d = to; d >= from; d = addDays(d, -1)) {
    const due = tpls.filter((t) => dueOn(t, d) && appliesTo(t, branchId, d));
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
  const buf = fromDataUrl(data), jpeg = isJpeg(buf);
  if (!jpeg && !isPng(buf)) throw bad('That file is not a photo (JPEG or PNG)');
  if (buf.length > MAX_PHOTO_BYTES) throw new AppError(413, 'The photo is too large');
  const name = `checklist-${a.id}-${require('node:crypto').randomBytes(8).toString('hex')}.${jpeg ? 'jpg' : 'png'}`;
  require('./filestore').putFile(db, name, buf);
  const pid = Number(db.prepare('INSERT INTO chk_photos (answer_id, file_name, mime, size, created_by, created_at) VALUES (?,?,?,?,?,?)')
    .run(a.id, name, jpeg ? 'image/jpeg' : 'image/png', buf.length, user.id, now()).lastInsertRowid);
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
  const tpls = loadTemplates(db);   // also the lists switched off since: their earlier days still count as they were
  const branches = db.prepare(`SELECT id, branch_code, branch_name FROM branches WHERE active=1 ${branchId ? 'AND id=?' : ''} ORDER BY branch_name`).all(...(branchId ? [branchId] : []));
  const runs = new Map(db.prepare(`SELECT r.*, u.name AS done_by_name, (SELECT COUNT(*) FROM chk_answers a WHERE a.run_id=r.id AND a.result='FAIL') AS problems
    FROM chk_runs r LEFT JOIN users u ON u.id=r.done_by WHERE r.run_date BETWEEN ? AND ?`).all(f, t).map((r) => [`${r.template_id}|${r.branch_id}|${r.run_date}`, r]));
  const rows = [];
  for (let d = t > day ? day : t; d >= f; d = addDays(d, -1)) {
    for (const tp of tpls) {
      const due = dueOn(tp, d);
      for (const b of branches) {
        const r = runs.get(`${tp.id}|${b.id}|${d}`);
        // a finished checklist always shows, also when a change made later the same day took it off that branch or day
        if (!(due && appliesTo(tp, b.id, d)) && !(r && r.status === 'DONE')) continue;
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
  if (!db.prepare('SELECT 1 FROM chk_templates').get()) return out;
  for (const r of dueRows(db, f, t, null).rows) {
    if (r.status !== 'DONE' && r.status !== 'MISSED') continue;
    const e = out.get(r.branch_id) || { expected: 0, done: 0 };
    e.expected += 1; if (r.status === 'DONE') e.done += 1;
    out.set(r.branch_id, e);
  }
  for (const e of out.values()) e.lost = Math.round((1 - e.done / e.expected) * SCORE_POINTS);
  return out;
}

module.exports = { businessDay, startGuide, addGuidePart, getGuidePart, listTemplates, saveTemplate, today, getRun, saveAnswer, addPhoto, getPhoto, removePhoto, finish, results, runDetail, scorePart,
  KINDS, SCORE_POINTS, internal: { businessDay, dueOn, appliesTo, ruleOn } };
