'use strict';
// Instagram marketing (@spicymeal): the post plan, comments waiting for a reply, the weekly check and the branches post.
// A post that Marketing gives its files and a time is published by the ERP (src/igpublish.js); any other post is put on Instagram
// by hand, and what happened is recorded here (link, likes). Administrator and Marketing only.
const S = require('./services');
const { AppError, bad, notFound, now } = S;
const STARTER = require('./igstarter');
const PUB = require('./igpublish');

const ADM = 'ADMIN', MKT = 'MARKETING';
const must = (u) => { if (!u || ![ADM, MKT].includes(u.role)) throw new AppError(403, 'Only the administrator or marketing can do this'); };

const KINDS = ['PHOTO', 'CAROUSEL', 'REEL', 'STORY'];
const THEMES = ['OFFER', 'QUIZ', 'PRODUCT', 'BRAND', 'BRANCHES', 'OCCASION', 'OTHER'];
const POST_STATUS = ['PLANNED', 'READY', 'POSTED', 'SKIPPED'];
const TOPICS = ['OFFER', 'DELIVERY', 'QUALITY', 'SLOW', 'PHONE', 'STAFF', 'NEW_BRANCH', 'MENU', 'QUESTION', 'PRAISE', 'SPAM', 'OTHER'];
const CHANNELS = ['INSTAGRAM', 'GOOGLE', 'DELIVERY_APP', 'CALL', 'WHATSAPP', 'OTHER'];
const COMMENT_STATUS = ['OPEN', 'REPLIED', 'DM', 'HIDDEN', 'NO_REPLY'];
const COMPLAINTS = ['DELIVERY', 'QUALITY', 'SLOW', 'PHONE', 'STAFF'];
const COMPLAINT_SQL = `(${COMPLAINTS.map((t) => `'${t}'`).join(',')})`;

const isDate = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && new Date(s + 'T00:00:00Z').toISOString().slice(0, 10) === s;
function text(v, field, max, required = false) {
  if (v != null && typeof v !== 'string' && typeof v !== 'number') throw bad(`Invalid ${field}`);
  const s = String(v ?? '').replace(/\r\n?/g, '\n').trim();
  if (!s) { if (required) throw bad(`${field} is required`); return null; }
  if (s.length > max) throw bad(`${field} is too long (at most ${max} characters)`);
  return s;
}
const oneOf = (v, list, field) => { if (!list.includes(v)) throw bad(`Choose a ${field}`); return v; };
const count = (v, field) => {
  if (v === undefined || v === null || v === '') return null;
  const n = Number(v);
  if (!Number.isInteger(n) || n < 0 || n > 1e9) throw bad(`${field} must be a whole number`);
  return n;
};
const igUrl = (v) => {
  const s = text(v, 'Instagram link', 300);
  if (s && !/^https:\/\/(www\.)?instagram\.com\/\S+$/.test(s)) throw bad('The link must be an instagram.com address');
  return s;
};
const anyUrl = (v) => {
  const s = text(v, 'Link', 300);
  if (s && !/^https:\/\/\S+$/.test(s)) throw bad('The link must start with https://');
  return s;
};
const day = (v, field) => { if (!isDate(v)) throw bad(`Choose the ${field}`); return v; };
// Sunday of the week a day falls in (the restaurant's week starts on Sunday)
const weekStart = (d) => S.addDays(d, -new Date(d + 'T00:00:00Z').getUTCDay());

/* ---------- Posts ---------- */

function listPosts(db, user, q = {}) {
  must(user);
  const from = isDate(q.from) ? q.from : S.addDays(S.today(), -30);
  const to = isDate(q.to) ? q.to : S.addDays(S.today(), 60);
  const plans = PUB.plans(db, from, to);
  return { from, to, posts: db.prepare('SELECT * FROM ig_posts WHERE plan_day BETWEEN ? AND ? ORDER BY plan_day, id').all(from, to).map((p) => ({ ...p, publish: plans[p.id] || null })) };
}

function postFields(b, old = {}) {
  const v = (k) => (b[k] === undefined ? old[k] : b[k]);
  const f = {
    plan_day: day(v('plan_day'), 'day to post'),
    kind: oneOf(v('kind'), KINDS, 'post type'),
    theme: oneOf(v('theme'), THEMES, 'theme'),
    title: text(v('title'), 'Title', 120, true),
    caption_ar: text(v('caption_ar'), 'Arabic caption', 2200),
    caption_en: text(v('caption_en'), 'English caption', 2200),
    hashtags: text(v('hashtags'), 'Hashtags', 500),
    visual_brief: text(v('visual_brief'), 'What to shoot', 1000),
    status: oneOf(v('status') || 'PLANNED', POST_STATUS, 'status'),
    post_url: igUrl(v('post_url')),
    posted_at: v('posted_at') ? day(v('posted_at'), 'day it was posted') : null,
    likes: count(v('likes'), 'Likes'), comments: count(v('comments'), 'Comments'), views: count(v('views'), 'Views'),
    notes: text(v('notes'), 'Notes', 1000),
  };
  if (f.status === 'POSTED' && !f.posted_at) f.posted_at = S.today();
  if (f.status !== 'POSTED') f.posted_at = null;   // moved back to planned: it was not posted after all
  if (f.posted_at && f.posted_at > S.today()) throw bad('The day it was posted cannot be in the future');
  return f;
}

function savePost(db, user, pid, body = {}) {
  must(user);
  return db.tx(() => {
    if (pid == null) {
      const f = postFields(body);
      const r = db.prepare(`INSERT INTO ig_posts (plan_day, kind, theme, title, caption_ar, caption_en, hashtags, visual_brief, status, post_url, posted_at, likes, comments, views, notes, source, created_by, created_at)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(f.plan_day, f.kind, f.theme, f.title, f.caption_ar, f.caption_en, f.hashtags, f.visual_brief, f.status, f.post_url, f.posted_at,
        f.likes, f.comments, f.views, f.notes, text(body.source, 'Source', 40), user.id, now());
      const id = Number(r.lastInsertRowid);
      S.audit(db, user, 'IG_POST_ADD', 'ig_posts', id, `Instagram post planned for ${f.plan_day}: ${f.title}`);
      return db.prepare('SELECT * FROM ig_posts WHERE id=?').get(id);
    }
    const old = db.prepare('SELECT * FROM ig_posts WHERE id=?').get(S.id(pid, 'post'));
    if (!old) throw notFound('Post not found');
    const f = postFields(body, old);
    // a post on the schedule goes out as it was when it got its time
    if (PUB.WAITING.concat('PUBLISHING').includes(PUB.planOf(db, old.id)?.state) && ['plan_day', 'kind', 'caption_ar', 'caption_en', 'hashtags', 'status'].some((k) => (f[k] ?? null) !== (old[k] ?? null))) {
      throw S.conflict('This post is scheduled. Take it off the schedule first, then change it.');
    }
    db.prepare(`UPDATE ig_posts SET plan_day=?, kind=?, theme=?, title=?, caption_ar=?, caption_en=?, hashtags=?, visual_brief=?, status=?, post_url=?, posted_at=?, likes=?, comments=?, views=?, notes=?, updated_at=? WHERE id=?`)
      .run(f.plan_day, f.kind, f.theme, f.title, f.caption_ar, f.caption_en, f.hashtags, f.visual_brief, f.status, f.post_url, f.posted_at, f.likes, f.comments, f.views, f.notes, now(), old.id);
    if (old.status !== f.status) S.audit(db, user, 'IG_POST_STATUS', 'ig_posts', old.id, `Instagram post ${old.title}: ${old.status} → ${f.status}`);
    return db.prepare('SELECT * FROM ig_posts WHERE id=?').get(old.id);
  });
}

/* ---------- Comments ---------- */

function listComments(db, user, q = {}) {
  must(user);
  const where = [], args = [];
  if (COMMENT_STATUS.includes(q.status)) { where.push('c.status=?'); args.push(q.status); }
  if (CHANNELS.includes(q.channel)) { where.push('c.channel=?'); args.push(q.channel); }
  if (q.complaints === '1') where.push(`c.topic IN ${COMPLAINT_SQL}`);
  // the complaints not settled yet (src/complaints.js): chosen here, before the row limit, so settled ones cannot crowd them out
  if (q.complaints === '1' && q.follow === 'OPEN') where.push("NOT EXISTS (SELECT 1 FROM complaint_cases k WHERE k.comment_id=c.id AND k.state='SETTLED')");
  const rows = db.prepare(`SELECT c.*, b.branch_name FROM ig_comments c LEFT JOIN branches b ON b.id=c.branch_id
    ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY CASE c.status WHEN 'OPEN' THEN 0 ELSE 1 END, c.comment_day DESC, c.id DESC LIMIT 500`).all(...args);
  return { comments: rows };
}

function commentFields(db, b, old = {}) {
  const v = (k) => (b[k] === undefined ? old[k] : b[k]);
  const branch = v('branch_id') === '' || v('branch_id') == null ? null : S.id(v('branch_id'), 'branch');
  if (branch && !db.prepare('SELECT 1 FROM branches WHERE id=?').get(branch)) throw bad('Unknown branch');
  const channel = oneOf(v('channel') || 'INSTAGRAM', CHANNELS, 'channel');
  return {
    channel,
    post_url: channel === 'INSTAGRAM' ? igUrl(v('post_url')) : anyUrl(v('post_url')),
    author: text(v('author'), 'Name', 60),
    comment_text: text(v('comment_text'), 'Comment', 2200, true),
    comment_day: v('comment_day') ? day(v('comment_day'), 'day of the comment') : null,
    topic: oneOf(v('topic'), TOPICS, 'topic'),
    branch_id: branch,
    reply_draft: text(v('reply_draft'), 'Reply', 2200),
    status: oneOf(v('status') || 'OPEN', COMMENT_STATUS, 'status'),
  };
}

function addComment(db, user, body = {}) {
  must(user);
  return db.tx(() => {
    const f = commentFields(db, body);
    const r = db.prepare(`INSERT INTO ig_comments (channel, post_url, author, comment_text, comment_day, topic, branch_id, reply_draft, status, source, created_by, created_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`).run(f.channel, f.post_url, f.author, f.comment_text, f.comment_day || S.today(), f.topic, f.branch_id, f.reply_draft, f.status,
      text(body.source, 'Source', 40), user.id, now());
    return db.prepare('SELECT * FROM ig_comments WHERE id=?').get(Number(r.lastInsertRowid));
  });
}

function updateComment(db, user, cid, body = {}) {
  must(user);
  return db.tx(() => {
    const old = db.prepare('SELECT * FROM ig_comments WHERE id=?').get(S.id(cid, 'comment'));
    if (!old) throw notFound('Comment not found');
    if (String(old.source || '').startsWith('SOCIAL:')) throw bad('This comes from the Customer Inbox. Change it there.');
    const f = commentFields(db, body, old);
    const handled = f.status !== 'OPEN';
    db.prepare(`UPDATE ig_comments SET channel=?, post_url=?, author=?, comment_text=?, comment_day=?, topic=?, branch_id=?, reply_draft=?, status=?, handled_by=?, handled_at=? WHERE id=?`)
      .run(f.channel, f.post_url, f.author, f.comment_text, f.comment_day, f.topic, f.branch_id, f.reply_draft, f.status,
        handled ? (old.status === f.status ? old.handled_by : user.id) : null, handled ? (old.status === f.status ? old.handled_at : now()) : null, old.id);
    if (old.status !== f.status) S.audit(db, user, 'IG_COMMENT_STATUS', 'ig_comments', old.id, `${f.channel} comment ${old.status} → ${f.status}`);
    return db.prepare('SELECT * FROM ig_comments WHERE id=?').get(old.id);
  });
}

/* ---------- Weekly check ---------- */

/** What the week looked like, from what marketing recorded: comments by topic and branch, complaints still open, posts made. */
function weekFigures(db, ws) {
  const we = S.addDays(ws, 6);
  const inWeek = "COALESCE(c.comment_day, substr(c.created_at,1,10)) BETWEEN ? AND ?";
  const topics = db.prepare(`SELECT c.topic, COUNT(*) n FROM ig_comments c WHERE ${inWeek} GROUP BY c.topic ORDER BY n DESC`).all(ws, we);
  const branches = db.prepare(`SELECT b.branch_name, COUNT(*) n, SUM(CASE WHEN c.topic IN ${COMPLAINT_SQL} THEN 1 ELSE 0 END) complaints
    FROM ig_comments c JOIN branches b ON b.id=c.branch_id WHERE ${inWeek} GROUP BY b.branch_name ORDER BY complaints DESC, n DESC`).all(ws, we);
  const open_complaints = db.prepare(`SELECT COUNT(*) n FROM ig_comments WHERE status='OPEN' AND topic IN ${COMPLAINT_SQL}`).get().n;
  const posts = db.prepare(`SELECT COUNT(*) n, COALESCE(SUM(likes),0) likes, COALESCE(SUM(comments),0) comments FROM ig_posts WHERE status='POSTED' AND posted_at BETWEEN ? AND ?`).get(ws, we);
  const planned = db.prepare(`SELECT COUNT(*) n FROM ig_posts WHERE status IN ('PLANNED','READY') AND plan_day BETWEEN ? AND ?`).get(ws, we).n;
  return { week_start: ws, week_end: we, topics, branches, open_complaints, posted: Number(posts.n), likes: Number(posts.likes), comments: Number(posts.comments), planned };
}

function listChecks(db, user, q = {}) {
  must(user);
  const ws = isDate(q.week) ? weekStart(q.week) : weekStart(S.today());
  return { week: weekFigures(db, ws), checks: db.prepare('SELECT * FROM ig_checks ORDER BY week_start DESC LIMIT 26').all() };
}

function saveCheck(db, user, body = {}) {
  must(user);
  const ws = weekStart(day(body.week_start, 'week'));
  const f = { followers: count(body.followers, 'Followers'), posts_in_week: count(body.posts_in_week, 'Posts this week'),
    summary: text(body.summary, 'Summary', 4000, true), urgent: text(body.urgent, 'Urgent', 2000) };
  return db.tx(() => {
    const old = db.prepare('SELECT id FROM ig_checks WHERE week_start=?').get(ws);
    if (old) db.prepare('UPDATE ig_checks SET followers=?, posts_in_week=?, summary=?, urgent=?, updated_at=? WHERE id=?').run(f.followers, f.posts_in_week, f.summary, f.urgent, now(), old.id);
    else db.prepare('INSERT INTO ig_checks (week_start, followers, posts_in_week, summary, urgent, created_by, created_at) VALUES (?,?,?,?,?,?,?)').run(ws, f.followers, f.posts_in_week, f.summary, f.urgent, user.id, now());
    S.audit(db, user, 'IG_CHECK', 'ig_checks', null, `Instagram weekly check for the week of ${ws}`);
    return db.prepare('SELECT * FROM ig_checks WHERE week_start=?').get(ws);
  });
}

/* ---------- Branches post ---------- */

function branchRows(db) {
  return db.prepare(`SELECT b.id branch_id, b.branch_name, i.name_ar, i.area, i.hours, i.delivery_apps, i.map_url, COALESCE(i.show_in_post,1) show_in_post
    FROM branches b LEFT JOIN ig_branch_info i ON i.branch_id=b.id WHERE b.active=1 ORDER BY b.branch_name`).all();
}

/** The text of the pinned "all our branches" post, in Arabic and English, from the branch details marketing filled in. */
function branchCaption(rows) {
  const shown = rows.filter((r) => Number(r.show_in_post));
  const line = (r, ar) => [ar ? (r.name_ar || r.branch_name) : r.branch_name, r.area, r.hours ? `${ar ? '🕓' : '🕓'} ${r.hours}` : null, r.delivery_apps ? `🛵 ${r.delivery_apps}` : null].filter(Boolean).join(' · ');
  const ar = [`📍 فروع سبايسي ميل (${shown.length} فرع) في الشرقية`, '', ...shown.map((r) => `• ${line(r, true)}`), '', 'اطلب توصيل أو استلام من الرابط في البايو، أو اتصل 920031495', 'احفظ المنشور عشان ترجع له 📌'].join('\n');
  const en = [`📍 All ${shown.length} SpicyMeal branches in the Eastern Province`, '', ...shown.map((r) => `• ${line(r, false)}`), '', 'Order delivery or pickup from the link in our bio, or call 920031495.', 'Save this post for later 📌'].join('\n');
  return { caption_ar: ar, caption_en: en, branches: shown.length };
}

function branchesPost(db, user) {
  must(user);
  const rows = branchRows(db);
  return { rows, ...branchCaption(rows) };
}

function saveBranchInfo(db, user, bid, body = {}) {
  must(user);
  const id = S.id(bid, 'branch');
  if (!db.prepare('SELECT 1 FROM branches WHERE id=?').get(id)) throw notFound('Branch not found');
  const map = text(body.map_url, 'Map link', 300);
  if (map && !/^https:\/\/\S+$/.test(map)) throw bad('The map link must start with https://');
  const f = [text(body.name_ar, 'Arabic name', 80), text(body.area, 'Area', 80), text(body.hours, 'Opening hours', 120), text(body.delivery_apps, 'Delivery apps', 200), map,
    body.show_in_post === false || body.show_in_post === 0 || body.show_in_post === '0' ? 0 : 1];
  db.tx(() => {
    if (db.prepare('SELECT 1 FROM ig_branch_info WHERE branch_id=?').get(id)) {
      db.prepare('UPDATE ig_branch_info SET name_ar=?, area=?, hours=?, delivery_apps=?, map_url=?, show_in_post=?, updated_by=?, updated_at=? WHERE branch_id=?').run(...f, user.id, now(), id);
    } else {
      db.prepare('INSERT INTO ig_branch_info (branch_id, name_ar, area, hours, delivery_apps, map_url, show_in_post, updated_by, updated_at) VALUES (?,?,?,?,?,?,?,?,?)').run(id, ...f, user.id, now());
    }
  });
  return branchesPost(db, user);
}

/** Puts the branches post into the plan (pinned post, carousel) with today's text. */
function planBranchesPost(db, user, body = {}) {
  must(user);
  const c = branchesPost(db, user);
  if (!c.branches) throw bad('Fill in at least one branch first');
  return savePost(db, user, null, { plan_day: body.plan_day || S.today(), kind: 'CAROUSEL', theme: 'BRANCHES', title: 'All our branches (pin to the top)',
    caption_ar: c.caption_ar, caption_en: c.caption_en, hashtags: '#سبايسي_ميل #الشرقية #مطاعم_الشرقية',
    visual_brief: 'One slide per area with the branch names, then a map slide. Pin the post to the top of the profile and add it to the "للطلب" highlight.' });
}

/* ---------- One complaints list (every channel) ---------- */

/** Complaints over the last `days` days (default 30): per branch × channel, per topic, and how many are still open. */
function complaintsSummary(db, user, q = {}) {
  must(user);
  const n = Math.min(Math.max(parseInt(q.days, 10) || 30, 1), 365);
  const from = S.addDays(S.today(), -(n - 1));
  const inRange = "COALESCE(c.comment_day, substr(c.created_at,1,10)) >= ?";
  const byBranch = db.prepare(`SELECT c.branch_id, b.branch_name, c.channel, COUNT(*) n, SUM(CASE WHEN c.status='OPEN' THEN 1 ELSE 0 END) open_n
    FROM ig_comments c LEFT JOIN branches b ON b.id=c.branch_id WHERE c.topic IN ${COMPLAINT_SQL} AND ${inRange}
    GROUP BY c.branch_id, b.branch_name, c.channel`).all(from);
  const branches = {};
  for (const r of byBranch) {
    const k = r.branch_id == null ? 'none' : String(r.branch_id);
    branches[k] ||= { branch_id: r.branch_id, branch_name: r.branch_name || null, total: 0, open: 0, channels: {} };
    branches[k].total += Number(r.n); branches[k].open += Number(r.open_n); branches[k].channels[r.channel] = Number(r.n);
  }
  const topics = db.prepare(`SELECT c.topic, COUNT(*) n FROM ig_comments c WHERE c.topic IN ${COMPLAINT_SQL} AND ${inRange} GROUP BY c.topic ORDER BY n DESC`).all(from)
    .map((r) => ({ topic: r.topic, n: Number(r.n) }));
  const channels = db.prepare(`SELECT c.channel, COUNT(*) n FROM ig_comments c WHERE c.topic IN ${COMPLAINT_SQL} AND ${inRange} GROUP BY c.channel ORDER BY n DESC`).all(from)
    .map((r) => ({ channel: r.channel, n: Number(r.n) }));
  const list = Object.values(branches).sort((a, b) => b.total - a.total);
  return { days: n, from, total: list.reduce((a, r) => a + r.total, 0), open: list.reduce((a, r) => a + r.open, 0), branches: list, topics, channels };
}

/* ---------- Overview and starter plan ---------- */

function overview(db, user) {
  must(user);
  const today = S.today();
  const last = db.prepare("SELECT MAX(posted_at) d FROM ig_posts WHERE status='POSTED'").get().d;
  const next = db.prepare("SELECT * FROM ig_posts WHERE status IN ('PLANNED','READY') AND plan_day>=? ORDER BY plan_day, id LIMIT 5").all(today);
  const overdue = db.prepare("SELECT COUNT(*) n FROM ig_posts WHERE status IN ('PLANNED','READY') AND plan_day<?").get(today).n;
  const open = db.prepare("SELECT topic, COUNT(*) n FROM ig_comments WHERE status='OPEN' GROUP BY topic ORDER BY n DESC").all();
  const lastCheck = db.prepare('SELECT * FROM ig_checks ORDER BY week_start DESC LIMIT 1').get() || null;
  const starter = !!db.prepare("SELECT 1 FROM ig_posts WHERE source=? UNION SELECT 1 FROM ig_comments WHERE source=?").get(STARTER.SOURCE, STARTER.SOURCE);
  return { today, last_posted: last || null, days_since_post: last ? Math.round((Date.parse(today) - Date.parse(last)) / 864e5) : null, next, overdue: Number(overdue),
    open_comments: open.reduce((a, r) => a + Number(r.n), 0), open_by_topic: open, open_complaints: open.filter((r) => COMPLAINTS.includes(r.topic)).reduce((a, r) => a + Number(r.n), 0),
    last_check: lastCheck, starter_loaded: starter, week: weekFigures(db, weekStart(today)) };
}

/** Loads the starter plan once: four weeks of posts from tomorrow, and the open comments from the 20 Dec 2026 review with drafted replies. */
function loadStarter(db, user) {
  must(user);
  return db.tx(() => {
    if (db.prepare("SELECT 1 FROM ig_posts WHERE source=? UNION SELECT 1 FROM ig_comments WHERE source=?").get(STARTER.SOURCE, STARTER.SOURCE)) throw S.conflict('The starter plan is already loaded');
    const start = S.addDays(S.today(), 1);
    let posts = 0, comments = 0;
    for (const p of STARTER.posts) { savePost(db, user, null, { ...p, plan_day: S.addDays(start, p.day), source: STARTER.SOURCE }); posts++; }
    for (const c of STARTER.comments) { addComment(db, user, { ...c, source: STARTER.SOURCE }); comments++; }
    let branches = 0;   // fill in branch details only where nothing was entered yet
    for (const [name, info] of Object.entries(STARTER.branches)) {
      const b = db.prepare('SELECT id FROM branches WHERE branch_name=? AND active=1').get(name);
      if (b && !db.prepare('SELECT 1 FROM ig_branch_info WHERE branch_id=?').get(b.id)) { saveBranchInfo(db, user, b.id, info); branches++; }
    }
    S.audit(db, user, 'IG_STARTER', 'ig_posts', null, `Instagram starter plan loaded: ${posts} posts, ${comments} comments, ${branches} branches`);
    return { posts, comments, branches, from: start };
  });
}

module.exports = { overview, listPosts, savePost, listComments, addComment, updateComment, complaintsSummary, listChecks, saveCheck, branchesPost, saveBranchInfo, planBranchesPost, loadStarter,
  branchCaption, weekStart, KINDS, THEMES, TOPICS, CHANNELS, COMPLAINTS, POST_STATUS, COMMENT_STATUS };
