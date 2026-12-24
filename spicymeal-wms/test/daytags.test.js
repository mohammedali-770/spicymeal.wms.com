'use strict';
// Sales day tags: a calendar entry marked as a known kind of day (made-up data, marked TEST), and where the tag is read:
// the Sales Intelligence day series, the night alerts and the Offer check.
const test = require('node:test');
const assert = require('node:assert/strict');
const { openDb } = require('../src/db');
const S = require('../src/lwstore');
const LY = require('../src/lwsync');
const A = require('../src/sialerts');
const CA = require('../src/calendar');
const DT = require('../src/daytags');
const SIM = require('../src/simetrics');
const MR = require('../src/mktresults');

const B = 'TEST-BRANCH-1', B2 = 'TEST-BRANCH-2';
const D = '2026-11-29';
const status = (n) => (e) => e.status === n;

function setup({ sales = false } = {}) {
  const { db } = openDb(':memory:');
  db.prepare("INSERT INTO users (name, email, password_hash, role) VALUES ('TEST Marketing', 'test.mkt', 'x', 'MARKETING')").run();
  const user = (email) => db.prepare('SELECT * FROM users WHERE email=?').get(email);
  const admin = db.prepare("SELECT * FROM users WHERE role='ADMIN'").get(), cfo = db.prepare("SELECT * FROM users WHERE role='CFO'").get();
  const branchUser = db.prepare("SELECT * FROM users WHERE role='BRANCH'").get();
  S.touchBranch(db, B, 'TEST Branch', 'فرع تجريبي', '2026-09-01T00:00:00Z');
  S.touchBranch(db, B2, 'TEST Second', 'فرع ثان', '2026-09-01T00:00:00Z');
  if (sales) {   // 40 orders of SAR 50 a day for nine weeks, then a target day 68% below normal (as test/salesintel-alerts.test.js)
    const rules = S.loadRules(db), cutoffOf = S.cutoffs(db), w = S.writer(db);
    let n = 0;
    const order = (day, total) => {
      const o = { order_ref: `TEST-${++n}`, order_number: `#${n}`, branch_id: B, date: `${day}T09:00:00Z`, status: 'paid', order_type: 'pickup', source: 'LAZYWAITPOS', total, subtotal: total, vat: 0, discount: 0 };
      const m = LY.mapOrder(o, { rules, cutoffOf, secret: null, nowIso: '2026-11-30T00:00:00Z' });
      w.write(m.row, m.payments, m.items, '2026-11-30T00:00:00Z');
    };
    for (let d = S.addDays(D, -63); d < D; d = S.addDays(d, 1)) for (let i = 0; i < 40; i++) order(d, 50);
    for (let i = 0; i < 13; i++) order(D, 50);
    S.rebuildDaily(db);
  }
  return { db, admin, cfo, branchUser, mkt: user('test.mkt') };
}
const tag = (c, by, o) => CA.createEvent(c.db, by, { title: 'TEST tag', starts_at: D, ends_at: D, all_day: true, visibility: 'PRIVATE', ...o }).id;

test('a day tag is set on a calendar entry by the administrator or marketing only, and is always all day and for everyone', () => {
  const c = setup();
  const id = CA.createEvent(c.db, c.mkt, { title: 'TEST salaries', starts_at: `${D}T10:00`, visibility: 'PRIVATE', day_tag: 'SALARY', repeat: 'MONTHLY' }).id;
  const e = CA.getEvent(c.db, c.cfo, id).event;                                   // everyone sees it
  assert.deepEqual([e.all_day, e.visibility, e.day_tag, e.tag_branch, e.starts_at, e.ends_at], [true, 'EVERYONE', 'SALARY', null, `${D}T00:00`, `${D}T23:59`]);
  assert.equal(CA.listRange(c.db, c.cfo, { from: D, to: D }).items.find((x) => x.id === id).day_tag, 'SALARY');
  // who may tag, and what the form is given
  assert.equal(CA.listRange(c.db, c.mkt, { from: D, to: D }).tagging.can, true);
  assert.deepEqual(CA.listRange(c.db, c.admin, { from: D, to: D }).tagging.branches.map((b) => b.lw_id), [B, B2]);
  assert.deepEqual(CA.listRange(c.db, c.cfo, { from: D, to: D }).tagging, { can: false });
  assert.throws(() => tag(c, c.cfo, { day_tag: 'SALARY' }), status(403));
  assert.throws(() => tag(c, c.branchUser, { day_tag: 'HOLIDAY' }), status(403));
  assert.throws(() => tag(c, c.mkt, { day_tag: 'PARTY' }), status(400));
  assert.throws(() => tag(c, c.mkt, { day_tag: 'OFFER', tag_branch: 'NO-SUCH-BRANCH' }), status(400));
  // one branch only, with its name on the entry
  const one = tag(c, c.admin, { day_tag: 'WEATHER', tag_branch: B2 });
  const v = CA.getEvent(c.db, c.cfo, one).event;
  assert.deepEqual([v.tag_branch, v.tag_branch_en, v.tag_branch_ar], [B2, 'TEST Second', 'فرع ثان']);
  // a branch that later leaves the list stays on the tag that names it, but cannot be chosen for another tag
  c.db.prepare('UPDATE lw_branches SET ignored = 1 WHERE lw_id = ?').run(B2);
  CA.updateEvent(c.db, c.admin, one, { title: 'TEST rain', starts_at: D, day_tag: 'WEATHER', tag_branch: B2 });
  assert.equal(CA.getEvent(c.db, c.cfo, one).event.tag_branch, B2);
  assert.throws(() => tag(c, c.mkt, { day_tag: 'EVENT', tag_branch: B2 }), status(400));
  c.db.prepare('UPDATE lw_branches SET ignored = 0 WHERE lw_id = ?').run(B2);
  // a tagged entry may run longer than 31 days (a school holiday); an ordinary entry may not
  tag(c, c.admin, { day_tag: 'SCHOOL', starts_at: '2026-06-20', ends_at: '2026-08-25' });
  assert.throws(() => tag(c, c.admin, { starts_at: '2026-06-20', ends_at: '2026-08-25' }), status(400));
  assert.throws(() => tag(c, c.admin, { day_tag: 'SCHOOL', starts_at: '2026-01-01', ends_at: '2026-08-25' }), status(400));
  // a change that does not mention the tag keeps it; the administrator can take it off; nobody else can
  CA.updateEvent(c.db, c.admin, id, { title: 'TEST salaries (renamed)', starts_at: D, all_day: true, visibility: 'EVERYONE', repeat: 'MONTHLY' });
  assert.equal(CA.getEvent(c.db, c.cfo, id).event.day_tag, 'SALARY');
  CA.updateEvent(c.db, c.admin, id, { title: 'TEST salaries', starts_at: D, all_day: true, visibility: 'EVERYONE', repeat: 'MONTHLY', day_tag: '' });
  assert.equal(CA.getEvent(c.db, c.cfo, id).event.day_tag, null);
  // an entry without a tag still works as before for everyone
  const plain = CA.createEvent(c.db, c.branchUser, { title: 'TEST plain', starts_at: `${D}T10:00`, visibility: 'PRIVATE' }).id;
  assert.equal(CA.getEvent(c.db, c.branchUser, plain).event.day_tag, null);
  CA.updateEvent(c.db, c.branchUser, plain, { title: 'TEST plain 2', starts_at: `${D}T11:00`, visibility: 'PRIVATE', day_tag: '' });
});

test('the tagged days: repeats, several days, one branch, the HR public holidays, and never a demo login’s entries', () => {
  const c = setup();
  tag(c, c.mkt, { title: 'Salaries', day_tag: 'SALARY', starts_at: '2026-10-27', ends_at: '2026-10-27', repeat: 'MONTHLY' });
  tag(c, c.admin, { title: 'TEST rain', day_tag: 'WEATHER', tag_branch: B2, starts_at: '2026-11-28', ends_at: '2026-11-30' });
  c.db.prepare("INSERT INTO hr_holidays (day, name, set_by, set_at) VALUES ('2026-11-29', 'TEST National day', ?, '2026-01-01T00:00:00Z')").run(c.admin.id);
  c.db.prepare("INSERT INTO users (name, email, password_hash, role, demo) VALUES ('TEST demo', 'test.demo', 'x', 'ADMIN', 1)").run();
  tag(c, c.db.prepare("SELECT * FROM users WHERE email='test.demo'").get(), { title: 'TEST demo tag', day_tag: 'OFFER' });
  const all = DT.between(c.db, '2026-11-01', '2026-11-30').map((t) => `${t.day} ${t.kind} ${t.name} ${t.branch || 'all'}`);
  assert.deepEqual(all, ['2026-11-27 SALARY Salaries all', '2026-11-28 WEATHER TEST rain TEST-BRANCH-2', '2026-11-29 HOLIDAY TEST National day all',
    '2026-11-29 WEATHER TEST rain TEST-BRANCH-2', '2026-11-30 WEATHER TEST rain TEST-BRANCH-2']);
  // for one branch: the other branch's tag is left out
  assert.deepEqual(DT.byDay(c.db, '2026-11-29', '2026-11-29', [B]).get('2026-11-29').map((t) => t.kind), ['HOLIDAY']);
  assert.deepEqual(DT.byDay(c.db, '2026-11-29', '2026-11-29', [B2]).get('2026-11-29').map((t) => t.kind), ['HOLIDAY', 'WEATHER']);
  assert.equal(DT.say([{ kind: 'SALARY', name: 'Salary day' }, { kind: 'OFFER', name: 'TEST box' }]), 'Salary day; Offer or campaign (TEST box)');
});

test('a repeating tag of several days: its last occurrence is whole, whichever days are asked for', () => {
  const c = setup();
  // 1 to 3 of each month, repeating until 1 December: the last occurrence starts on 1 December and runs to the 3rd
  tag(c, c.admin, { title: 'TEST offer days', day_tag: 'OFFER', starts_at: '2026-11-01', ends_at: '2026-11-03', repeat: 'MONTHLY', repeat_until: '2026-12-01' });
  const days = (from, to) => DT.between(c.db, from, to).map((t) => t.day);
  assert.deepEqual(days('2026-12-01', '2026-12-03'), ['2026-12-01', '2026-12-02', '2026-12-03']);
  assert.deepEqual(days('2026-12-02', '2026-12-03'), ['2026-12-02', '2026-12-03'], 'asked from the second day, the same occurrence is still there');
  assert.deepEqual(days('2026-12-03', '2026-12-10'), ['2026-12-03']);
  assert.deepEqual(days('2026-12-04', '2027-01-31'), [], 'nothing after the last occurrence: January does not repeat');
});

test('sales by day carries the tags; the night alert of a tagged day says so and is one level less severe', () => {
  const c = setup({ sales: true });
  const before = A.evaluate(c.db, D).find((a) => a.rule === 'net_sales');
  assert.equal(before.severity, 'Medium');
  assert.ok(!before.facts.some((f) => /Tagged/.test(f)));
  // a tag for another branch changes nothing
  tag(c, c.admin, { title: 'TEST rain', day_tag: 'WEATHER', tag_branch: B2 });
  assert.equal(A.evaluate(c.db, D).find((a) => a.rule === 'net_sales').severity, 'Medium');
  // a tag for every branch on the day, and one on a comparison day
  tag(c, c.mkt, { title: 'TEST match night', day_tag: 'EVENT' });
  tag(c, c.mkt, { title: 'Salary day', day_tag: 'SALARY', starts_at: S.addDays(D, -7), ends_at: S.addDays(D, -7) });
  const a = A.evaluate(c.db, D).find((x) => x.rule === 'net_sales');
  assert.equal(a.severity, 'Low');
  assert.ok(a.facts.includes('Tagged day: Match or event (TEST match night).'));
  assert.ok(a.facts.includes('Severity lowered from Medium to Low because the day is tagged.'));
  assert.ok(a.facts.includes(`1 of the 8 comparison days were tagged (${S.addDays(D, -7)}), so the usual level may be off.`));
  assert.deepEqual(a.extra.day_tags, [{ kind: 'EVENT', name: 'TEST match night', branch: null }]);
  assert.equal(a.alert_key, A.keyOf('net_sales', B));                     // the same alert, so its follow-up is kept
  // Sales Intelligence, by day: the tagged days carry their tags, for the branches chosen
  const q = { from: S.addDays(D, -7), to: D, compare: 'c_none', gran: 'day' }, now = Date.parse('2026-11-30T09:00:00Z');
  const rows = SIM.sales(c.db, q, now).trend;
  assert.deepEqual(rows.find((r) => r.key === D).tags.map((t) => t.kind), ['EVENT', 'WEATHER']);
  assert.deepEqual(rows.find((r) => r.key === S.addDays(D, -7)).tags, [{ kind: 'SALARY', name: 'Salary day', branch: null }]);
  assert.equal(rows.find((r) => r.key === S.addDays(D, -3)).tags, undefined);
  assert.deepEqual(SIM.sales(c.db, { ...q, branches: B }, now).trend.find((r) => r.key === D).tags.map((t) => t.kind), ['EVENT']);
  assert.deepEqual(SIM.overview(c.db, q, now).trend.find((r) => r.key === D).tags.map((t) => t.kind), ['EVENT', 'WEATHER']);
  // every other trend by day carries them too: discounts, orders, and the branch in focus (its own tags only)
  for (const f of [SIM.discounts, SIM.orders]) assert.deepEqual(f(c.db, q, now).trend.find((r) => r.key === D).tags.map((t) => t.kind), ['EVENT', 'WEATHER']);
  assert.deepEqual(SIM.branchesSection(c.db, { ...q, focus: B }, now).focus.trend.find((r) => r.key === D).tags.map((t) => t.kind), ['EVENT']);
  assert.ok(SIM.sales(c.db, { ...q, gran: 'week' }, now).trend.every((r) => r.tags === undefined));   // by week or month: no tags
});

test('offer check: the tagged days of the three periods, as runs of days', () => {
  const c = setup();
  const offer = MR.saveOffer(c.db, c.mkt, null, { name: 'TEST offer', start_day: '2026-12-04', end_day: '2026-12-06', lw_branches: [B] });
  tag(c, c.mkt, { title: 'Salary day', day_tag: 'SALARY', starts_at: '2026-12-02', ends_at: '2026-12-02' });
  tag(c, c.admin, { title: 'TEST long weekend', day_tag: 'HOLIDAY', starts_at: '2026-12-03', ends_at: '2026-12-07' });
  tag(c, c.admin, { title: 'TEST rain', day_tag: 'WEATHER', tag_branch: B2, starts_at: '2026-12-05', ends_at: '2026-12-05' });   // not an offer branch
  tag(c, c.admin, { title: 'TEST far away', day_tag: 'OTHER', starts_at: '2026-12-20', ends_at: '2026-12-20' });
  const r = MR.offerCheck(c.db, c.mkt, offer.id || offer.offer?.id);
  assert.deepEqual(r.day_tags.map((t) => [t.kind, t.from, t.to, t.periods.join('+')]), [['SALARY', '2026-12-02', '2026-12-02', 'before'], ['HOLIDAY', '2026-12-03', '2026-12-07', 'before+during+after']]);
});
