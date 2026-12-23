'use strict';
// Instagram marketing: post plan, comments, weekly check, branches post, starter plan, and who may use it.
const test = require('node:test');
const assert = require('node:assert/strict');
const { openDb } = require('../src/db');
const S = require('../src/services');
const IG = require('../src/instagram');
const STARTER = require('../src/igstarter');

function setup() {
  const { db } = openDb(':memory:');
  const email = `mkt-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  db.prepare("INSERT INTO users (name, email, password_hash, role) VALUES ('TEST Marketing', ?, 'x', 'MARKETING')").run(email);
  const mkt = db.prepare('SELECT * FROM users WHERE email=?').get(email);
  const cfo = db.prepare("SELECT * FROM users WHERE role='CFO'").get();
  const branch = db.prepare('SELECT id, branch_name FROM branches WHERE active=1 ORDER BY id').get();
  return { db, mkt, cfo, branch };
}

test('instagram: only the administrator and marketing can use it', () => {
  const { db, cfo } = setup();
  assert.throws(() => IG.overview(db, cfo), /administrator or marketing/);
  assert.throws(() => IG.savePost(db, cfo, null, { plan_day: S.today(), kind: 'PHOTO', theme: 'QUIZ', title: 'x' }), /administrator or marketing/);
});

test('instagram: plan a post, mark it posted with its link and numbers', () => {
  const { db, mkt } = setup();
  const p = IG.savePost(db, mkt, null, { plan_day: S.today(), kind: 'REEL', theme: 'PRODUCT', title: 'TEST reel', caption_ar: 'تجربة' });
  assert.equal(p.status, 'PLANNED');
  assert.throws(() => IG.savePost(db, mkt, p.id, { post_url: 'https://example.com/x' }), /instagram\.com/);
  assert.throws(() => IG.savePost(db, mkt, null, { plan_day: '2026-02-30', kind: 'REEL', theme: 'PRODUCT', title: 'x' }), /day to post/);
  const done = IG.savePost(db, mkt, p.id, { status: 'POSTED', post_url: 'https://www.instagram.com/spicymeal/reel/TEST1/', likes: 120, comments: '7' });
  assert.equal(done.status, 'POSTED');
  assert.equal(done.posted_at, S.today());
  assert.equal(Number(done.likes), 120);
  const o = IG.overview(db, mkt);
  assert.equal(o.last_posted, S.today());
  assert.equal(o.days_since_post, 0);
  assert.equal(o.week.posted >= 1, true);
  assert.throws(() => IG.savePost(db, mkt, p.id, { posted_at: S.addDays(S.today(), 2) }), /in the future/);
  const back = IG.savePost(db, mkt, p.id, { status: 'PLANNED' });   // marked by mistake
  assert.equal(back.posted_at, null);
  assert.equal(IG.savePost(db, mkt, p.id, { status: 'POSTED' }).posted_at, S.today());
});

test('instagram: comments are worked through and complaints counted per branch in the weekly check', () => {
  const { db, mkt, branch } = setup();
  const c = IG.addComment(db, mkt, { author: 'test.user', comment_text: 'TEST cold food', topic: 'DELIVERY', branch_id: branch.id, reply_draft: 'نعتذر' });
  IG.addComment(db, mkt, { comment_text: 'TEST any offer?', topic: 'OFFER' });
  let o = IG.overview(db, mkt);
  assert.equal(o.open_complaints >= 1, true);
  const wk = IG.listChecks(db, mkt).week;
  const b = wk.branches.find((r) => r.branch_name === branch.branch_name);
  assert.equal(Number(b.complaints), 1);
  const done = IG.updateComment(db, mkt, c.id, { status: 'DM' });
  assert.equal(done.status, 'DM');
  assert.equal(Number(done.handled_by), Number(mkt.id));
  assert.ok(done.handled_at);
  assert.throws(() => IG.updateComment(db, mkt, c.id, { topic: 'NOPE' }), /topic/);
  const back = IG.updateComment(db, mkt, c.id, { status: 'OPEN' });
  assert.equal(back.handled_at, null);
  const chk = IG.saveCheck(db, mkt, { week_start: S.today(), followers: 31200, summary: 'TEST week' });
  assert.equal(chk.week_start, IG.weekStart(S.today()));
  const again = IG.saveCheck(db, mkt, { week_start: S.today(), followers: 31300, summary: 'TEST week, updated' });
  assert.equal(Number(again.followers), 31300);
  assert.equal(IG.listChecks(db, mkt).checks.filter((x) => x.week_start === chk.week_start).length, 1);
});

test('instagram: weeks start on Sunday', () => {
  assert.equal(IG.weekStart('2026-12-20'), '2026-12-20');   // a Sunday
  assert.equal(IG.weekStart('2026-12-26'), '2026-12-20');   // Saturday
  assert.equal(IG.weekStart('2026-12-27'), '2026-12-27');
});

test('instagram: the branches post lists the branches marketing filled in, in Arabic and English', () => {
  const { db, mkt, branch } = setup();
  IG.saveBranchInfo(db, mkt, branch.id, { name_ar: 'فرع التجربة', area: 'TEST area', hours: '4 PM – 3 AM', delivery_apps: 'TEST app' });
  const other = db.prepare('SELECT id FROM branches WHERE active=1 AND id<>? ORDER BY id').get(branch.id);
  if (other) IG.saveBranchInfo(db, mkt, other.id, { show_in_post: false });
  const p = IG.branchesPost(db, mkt);
  assert.match(p.caption_ar, /فرع التجربة · TEST area · 🕓 4 PM – 3 AM · 🛵 TEST app/);
  assert.match(p.caption_en, new RegExp(`${branch.branch_name} · TEST area`));
  assert.equal(p.branches, p.rows.length - (other ? 1 : 0));
  assert.throws(() => IG.saveBranchInfo(db, mkt, branch.id, { map_url: 'http://maps.test' }), /https/);
  const planned = IG.planBranchesPost(db, mkt, {});
  assert.equal(planned.theme, 'BRANCHES');
  assert.equal(planned.caption_ar, p.caption_ar);
});

test('instagram: the starter plan loads once, from tomorrow, with a reply drafted for every comment', () => {
  const { db, mkt } = setup();
  const r = IG.loadStarter(db, mkt);
  assert.equal(r.posts, STARTER.posts.length);
  assert.equal(r.comments, STARTER.comments.length);
  assert.equal(r.from, S.addDays(S.today(), 1));
  assert.throws(() => IG.loadStarter(db, mkt), /already loaded/);
  const posts = IG.listPosts(db, mkt, { from: r.from, to: S.addDays(r.from, 40) }).posts.filter((p) => p.source === STARTER.SOURCE);
  assert.equal(posts.length, STARTER.posts.length);
  assert.ok(posts.filter((p) => p.kind === 'REEL').length >= 4, 'at least one Reel a week');
  assert.ok(IG.listComments(db, mkt).comments.filter((c) => c.source === STARTER.SOURCE).every((c) => c.reply_draft));
  assert.equal(IG.overview(db, mkt).starter_loaded, true);
  // branch hours come with it, matched by branch name, for every seeded branch
  assert.equal(r.branches, Object.keys(STARTER.branches).length);
  const bp = IG.branchesPost(db, mkt);
  assert.match(bp.caption_ar, /العوامية · 🕓 12 PM – 1 AM/);
  assert.match(bp.caption_ar, /صفوى – السيف بلازا · Safwa · 🕓 4 PM – 3 AM/);
});
