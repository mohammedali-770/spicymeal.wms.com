'use strict';
// Customer Inbox, what the AI knows and how well it does (administrator and Marketing).
//
//   Knowledge   questions and answers Marketing keeps. Together with the branches, the menu and the running offers they are
//               all the AI may answer from (socialai.js). Every change is written to the audit log.
//   Results     what became of each conversation the AI looked at: answered alone, handed to a person and why, and in the
//               trial whether its answer was sent as written, changed or not used. Kept in social_ai_log.
const S = require('./services');
const { AppError, bad, notFound, now, audit } = S;

const SUBJECTS = ['ORDERING', 'DELIVERY', 'PAYMENT', 'LOYALTY', 'BRANCHES', 'CATERING', 'JOBS', 'SUPPLIERS', 'OTHER'];
const SUBJECT_EN = { ORDERING: 'How to order', DELIVERY: 'Delivery', PAYMENT: 'Payment', LOYALTY: 'Loyalty points', BRANCHES: 'Branches', CATERING: 'Catering and large orders', JOBS: 'Jobs', SUPPLIERS: 'Suppliers and business offers', OTHER: 'Other' };
const MAX_ENTRIES = 300, MAX_Q = 300, MAX_A = 1500;
const OUTCOMES = ['AUTO_SENT', 'AUTO_NONE', 'PERSON', 'DRAFT_SAME', 'DRAFT_EDITED', 'DRAFT_DROPPED'];
const DAY = 864e5;
const must = (u) => { if (!u || !['ADMIN', 'MARKETING'].includes(u.role)) throw new AppError(403, 'Only the administrator or marketing can do this'); };
const clean = (v) => String(v ?? '').replace(/\r\n?/g, '\n').trim();

/* ---------- knowledge ---------- */
function knowledge(db, user) {
  must(user);
  return {
    subjects: SUBJECTS, notes: require('./social').settings(db).ai_facts,
    entries: db.prepare(`SELECT k.id, k.subject, k.question, k.answer, k.active, k.checked_at, k.updated_at, u.name updated_by
      FROM social_knowledge k LEFT JOIN users u ON u.id=k.updated_by ORDER BY k.subject, k.id`).all(),
  };
}
function saveEntry(db, user, id, b = {}) {
  must(user);
  const subject = String(b.subject || ''), question = clean(b.question), answer = clean(b.answer), active = b.active === false ? 0 : 1;
  if (!SUBJECTS.includes(subject)) throw bad('Choose a subject');
  if (!question) throw bad('Write the question');
  if (!answer) throw bad('Write the answer');
  if (question.length > MAX_Q) throw bad('The question is too long (at most 300 characters)');
  if (answer.length > MAX_A) throw bad('The answer is too long (at most 1500 characters)');
  db.tx(() => {
    const at = now();
    if (id == null) {
      if (db.prepare('SELECT COUNT(*) n FROM social_knowledge').get().n >= MAX_ENTRIES) throw bad('There are too many entries. Remove one that is no longer needed first.');
      const nid = Number(db.prepare('INSERT INTO social_knowledge (subject, question, answer, active, checked_at, updated_by, updated_at) VALUES (?,?,?,?,?,?,?)').run(subject, question, answer, active, at, user.id, at).lastInsertRowid);
      audit(db, user, 'SOCIAL_KNOWLEDGE', 'social_knowledge', nid, `AI knowledge added (${subject}): ${question}`);
    } else {
      const k = db.prepare('SELECT * FROM social_knowledge WHERE id=?').get(S.id(id, 'entry'));
      if (!k) throw notFound('Entry not found');
      db.prepare('UPDATE social_knowledge SET subject=?, question=?, answer=?, active=?, checked_at=?, updated_by=?, updated_at=? WHERE id=?').run(subject, question, answer, active, at, user.id, at, k.id);
      // the earlier answer stays readable in the audit log
      audit(db, user, 'SOCIAL_KNOWLEDGE', 'social_knowledge', k.id, `AI knowledge changed (${subject}): ${question}${k.answer !== answer ? ` | answer before: ${k.answer}` : ''}${k.active !== active ? ` | ${active ? 'switched on' : 'switched off'}` : ''}`,
        { before: { subject: k.subject, question: k.question, answer: k.answer, active: !!k.active } }); // the summary is cut at 500 characters, this is whole
    }
  });
  return knowledge(db, user);
}
/** "Still correct": the entry was read again today, nothing changed. */
function checkEntry(db, user, id) {
  must(user);
  if (!db.prepare('UPDATE social_knowledge SET checked_at=? WHERE id=?').run(now(), S.id(id, 'entry')).changes) throw notFound('Entry not found');
  return knowledge(db, user);
}
function removeEntry(db, user, id) {
  must(user);
  db.tx(() => {
    const k = db.prepare('SELECT * FROM social_knowledge WHERE id=?').get(S.id(id, 'entry'));
    if (!k) throw notFound('Entry not found');
    db.prepare('DELETE FROM social_knowledge WHERE id=?').run(k.id);
    audit(db, user, 'SOCIAL_KNOWLEDGE', 'social_knowledge', k.id, `AI knowledge removed (${k.subject}): ${k.question} | answer: ${k.answer}`, { removed: { subject: k.subject, question: k.question, answer: k.answer, active: !!k.active } });
  });
  return knowledge(db, user);
}
/** The entries as the AI reads them. */
function forAi(db) {
  const rows = db.prepare('SELECT subject, question, answer FROM social_knowledge WHERE active=1 ORDER BY subject, id').all();
  return SUBJECTS.map((s) => { const r = rows.filter((x) => x.subject === s); return r.length ? `${SUBJECT_EN[s]}\n${r.map((x) => `Q: ${x.question}\nA: ${x.answer}`).join('\n')}` : ''; }).filter(Boolean).join('\n\n');
}

/* ---------- results ---------- */
/** One line for a conversation the AI looked at. Never stops the work it describes. */
function log(db, threadId, outcome, { reason = null, draft = null, final = null } = {}) {
  try {
    const t = db.prepare('SELECT platform, topic FROM social_threads WHERE id=?').get(threadId);
    if (!(t && OUTCOMES.includes(outcome))) return;
    // what the customer had written is kept with the line: the conversation moves on, the gap in the knowledge stays readable
    const question = outcome === 'PERSON' ? String(db.prepare("SELECT body FROM social_messages WHERE thread_id=? AND direction='IN' AND body IS NOT NULL ORDER BY at DESC, id DESC LIMIT 1").get(threadId)?.body || '').slice(0, 500) || null : null;
    db.prepare('INSERT INTO social_ai_log (thread_id, at, platform, outcome, reason, topic, question, draft, final) VALUES (?,?,?,?,?,?,?,?,?)').run(threadId, now(), t.platform, outcome, reason, t.topic, question, draft, final);
  } catch { /* the conversation matters more than its line here */ }
}
const same = (a, b) => clean(a).replace(/\s+/g, ' ') === clean(b).replace(/\s+/g, ' ');
/** A person sent an answer while the AI's draft was waiting: was it used as written? */
const logSent = (db, t, body) => { if (t.ai_state === 'DRAFT' && t.ai_draft) log(db, t.id, same(t.ai_draft, body) ? 'DRAFT_SAME' : 'DRAFT_EDITED', { draft: t.ai_draft, final: body }); };
const logDropped = (db, t) => { if (t.ai_state === 'DRAFT' && t.ai_draft) log(db, t.id, 'DRAFT_DROPPED', { draft: t.ai_draft }); };

// the Saudi week starts on Sunday; days are counted in Riyadh time
const weekOf = (iso) => { const d = new Date(Date.parse(iso) + 3 * 3600e3); d.setUTCDate(d.getUTCDate() - d.getUTCDay()); return d.toISOString().slice(0, 10); };
const tally = () => ({ alone: 0, person: 0, same: 0, edited: 0, dropped: 0, total: 0 });
function add(o, outcome) {
  if (outcome === 'AUTO_SENT' || outcome === 'AUTO_NONE') o.alone++;
  else if (outcome === 'PERSON') o.person++;
  else if (outcome === 'DRAFT_SAME') o.same++;
  else if (outcome === 'DRAFT_EDITED') o.edited++;
  else o.dropped++;
  o.total++;
}
function results(db, user, q = {}) {
  must(user);
  const AI = require('./ai');
  const days = [7, 28, 90].includes(Number(q.days)) ? Number(q.days) : 28;
  const since = new Date(Date.now() - days * DAY).toISOString(), since8 = new Date(Date.now() - 56 * DAY).toISOString();
  const rows = db.prepare('SELECT at, platform, outcome, reason FROM social_ai_log WHERE at>=? ORDER BY at').all(since < since8 ? since : since8);
  const all = tally(), platforms = {}, reasons = {}, weeks = {};
  for (const r of rows) {
    if (r.at >= since8) add(weeks[weekOf(r.at)] ||= tally(), r.outcome);
    if (r.at < since) continue;
    add(all, r.outcome); add(platforms[r.platform] ||= tally(), r.outcome);
    if (r.outcome === 'PERSON') reasons[r.reason || 'UNSURE'] = (reasons[r.reason || 'UNSURE'] || 0) + 1;
  }
  // time to the first answer: from the customer's message to the next answer in the same conversation
  const wait = { ai: { n: 0, ms: 0 }, people: { n: 0, ms: 0 } }, asked = new Map();
  for (const m of db.prepare("SELECT thread_id, direction, by_ai, at FROM social_messages WHERE at>=? AND status='SENT' AND handover=0 ORDER BY at, id LIMIT 50000").all(since)) {
    if (m.direction === 'IN') { if (!asked.has(m.thread_id)) asked.set(m.thread_id, m.at); continue; }
    const from = asked.get(m.thread_id);
    if (!from) continue;
    asked.delete(m.thread_id);
    const w = m.by_ai ? wait.ai : wait.people; w.n++; w.ms += Math.max(0, Date.parse(m.at) - Date.parse(from));
  }
  const minutes = (w) => (w.n ? Math.round(w.ms / w.n / 60e3) : null);
  const s = AI.settings(db), I = AI.internal;
  return {
    days, total: all, wait: { ai: minutes(wait.ai), people: minutes(wait.people) },
    platforms: Object.entries(platforms).map(([platform, v]) => ({ platform, ...v })).sort((a, b) => b.total - a.total),
    reasons: Object.entries(reasons).map(([reason, n]) => ({ reason, n })).sort((a, b) => b.n - a.n),
    weeks: Object.entries(weeks).map(([week, v]) => ({ week, ...v })).sort((a, b) => (a.week < b.week ? 1 : -1)),
    cost: { period_micro: Number(db.prepare("SELECT COALESCE(SUM(cost_micro),0) n FROM ai_usage WHERE feature='social' AND at>=?").get(since).n), month_micro: Number(I.monthSpendMicro(db)), cap_usd: Number(s.monthly_cap_usd) || 0 },
    edits: db.prepare("SELECT l.id, l.thread_id, l.at, l.platform, l.topic, l.draft, l.final FROM social_ai_log l WHERE l.outcome='DRAFT_EDITED' AND l.reviewed=0 ORDER BY l.at DESC LIMIT 30").all(),
    missing: db.prepare(`SELECT l.id, l.thread_id, l.at, l.platform, l.topic, l.reason, l.question preview FROM social_ai_log l
      WHERE l.outcome='PERSON' AND l.reason IN ('UNSURE','NUMBER') AND l.reviewed=0 AND l.at>=? ORDER BY l.at DESC LIMIT 30`).all(since),
  };
}
/** Marketing read this line and, where needed, added the answer to the knowledge. */
function reviewed(db, user, id, q) {
  must(user);
  if (!db.prepare("UPDATE social_ai_log SET reviewed=1 WHERE id=? AND (outcome='DRAFT_EDITED' OR outcome='PERSON')").run(S.id(id, 'line')).changes) throw notFound('Line not found');
  return results(db, user, q);
}

module.exports = { knowledge, saveEntry, checkEntry, removeEntry, forAi, log, logSent, logDropped, results, reviewed, SUBJECTS };
