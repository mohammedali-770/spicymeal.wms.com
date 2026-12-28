'use strict';
// Loyalty cards: opening one, stamps and rewards at the branch, the check against the till's orders, stamps from till orders, the
// customer's own pages, and the Apple and Google Wallet cards. All names, numbers and orders are made up.
process.env.CUSTOMER_KEY_SECRET = process.env.CUSTOMER_KEY_SECRET || 'TEST-secret';
process.env.CRM_PHONE_ENC_KEY = process.env.CRM_PHONE_ENC_KEY || '22'.repeat(32);
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { openDb } = require('../src/db');
const { createServer } = require('../src/server');
const C = require('../src/crmcore');
const T = require('../src/stamps');
const W = require('../src/stampwallet');
const P = require('../src/stamppage');

const PHONE = '0551234560', OTHER = '0557654320';
const NOW = '2026-12-20T15:00:00.000Z', DAY = '2026-12-20';
const plus = (min, iso = NOW) => new Date(Date.parse(iso) + min * 60e3).toISOString();
const code = (fn) => { try { fn(); return 200; } catch (e) { return e.status || String(e.message); } };
const RULES = { name_en: 'TEST card', name_ar: 'بطاقة تجربة', need: 3, reward_en: 'TEST free meal', reward_ar: 'وجبة تجربة', cost: '12.50', min: '20', day_max: 1, valid_days: 30, auto_on: true };

function setup(rules = {}) {
  const { db } = openDb(':memory:');
  const user = (email) => db.prepare('SELECT * FROM users WHERE email=?').get(email);
  const [b1, b2] = db.prepare("SELECT b.id, b.branch_code, b.branch_name, u.email FROM branches b JOIN users u ON u.branch_id=b.id AND u.role='BRANCH' ORDER BY b.id").all();
  for (const [lw, b] of [['LW1', b1], ['LW2', b2]]) db.prepare('INSERT INTO lw_branches (lw_id, name_en, branch_id, seen_at) VALUES (?,?,?,?)').run(lw, b.branch_name, b.id, NOW);
  const admin = user('admin');
  T.saveProgram(db, admin, { ...RULES, ...rules }, 'https://erp.example');
  T.switchProgram(db, admin, { on: true });
  let ref = 0;
  const order = (o = {}) => {
    const r = { ref: `TEST-${++ref}`, lw: 'LW1', number: `A-${1000 + ref}`, total: 3000, status: 'PAID', phone: null, day: DAY, at: plus(1), ...o };
    db.prepare(`INSERT INTO lw_orders (order_ref, lw_branch, order_number, created_utc, local_ts, cal_date, local_hour, weekday, biz_date, channel_group, channel, order_type_class, status, total_h, customer_key, origin, first_seen, updated_at)
      VALUES (?,?,?,?,?,?,18,0,?,'POS','POS','Pickup',?,?,?,'SYNC',?,?)`).run(r.ref, r.lw, r.number, r.at, `${r.day} 18:00:00`, r.day, r.day, r.status, r.total, r.phone && C.phoneHash(C.keysFromEnv(), C.normalizePhone(r.phone).e164), NOW, NOW);
    return r;
  };
  const br1 = user(b1.email), br2 = user(b2.email);
  const card = (phone = PHONE, at = NOW) => T.openForCustomer(db, br1, { phone, name: 'TEST Customer' }, at).card;
  return { db, admin, br1, br2, b1, b2, user, order, card };
}
const mark = (db, id) => db.prepare('SELECT * FROM stamp_marks WHERE card_id=? ORDER BY id DESC LIMIT 1').get(id);

test('loyalty cards: marketing and the administrator set the rules, and nothing works while the card is off', () => {
  const c = setup();
  assert.equal(code(() => T.saveProgram(c.db, c.br1, RULES)), 403);
  for (const bad of [{ need: 1 }, { need: 2.5 }, { name_ar: '' }, { cost: '' }, { min: 'x' }, { day_max: 0 }, { valid_days: 0 }]) assert.equal(code(() => T.saveProgram(c.db, c.admin, { ...RULES, ...bad })), 400, JSON.stringify(bad));
  T.switchProgram(c.db, c.admin, { on: false });
  assert.equal(code(() => c.card()), 409);
  assert.deepEqual(T.join(c.db, { phone: PHONE }, 'ip', NOW), { error: 'OFF' });
  const home = T.branchHome(c.db, c.br1);
  assert.equal(home.active, false); assert.deepEqual([home.marks, home.rewards], [[], []]);
  assert.equal(P.joinPage(c.db, {}).html.includes('<form'), false);
});

test('loyalty cards: a customer opens one card for a number, and a number that has one never opens it from the public page', () => {
  const c = setup(), a = T.join(c.db, { phone: '٠٥٥١٢٣٤٥٦٠', name: ' TEST  Customer ', lang: 'en', branch: c.b2.branch_code }, 'ip', NOW);
  const row = c.db.prepare('SELECT * FROM stamp_cards').get();
  assert.equal(a.token, row.token);
  assert.equal(row.joined_branch_id, c.b2.id); assert.equal(row.name, 'TEST Customer'); assert.equal(row.lang, 'en');
  assert.equal(JSON.stringify(row).includes('551234560'), false, 'the number is not kept in the clear');
  assert.deepEqual(T.join(c.db, { phone: '+966 55 123 4560' }, 'ip', NOW), { error: 'HAS_CARD' });
  assert.deepEqual(T.join(c.db, { phone: '12' }, 'ip', NOW), { error: 'PHONE' });
  for (let i = 0; i < T.JOINS_AN_HOUR; i++) T.join(c.db, { phone: `05590${String(10203 + i * 7)}` }, 'ip', NOW);
  assert.deepEqual(T.join(c.db, { phone: OTHER }, 'ip', plus(5)), { error: 'BUSY' });
  assert.ok(T.join(c.db, { phone: OTHER }, 'another', plus(5)).token, 'another address is not held back');
});

test('loyalty cards: a stamp needs a receipt, a receipt gives one stamp, and a card gets its stamps of the day only', () => {
  const c = setup(), k = c.card();
  assert.equal(code(() => T.give(c.db, c.br1, k.id, {}, NOW)), 400);
  assert.equal(code(() => T.give(c.db, c.br1, k.id, { receipt: 'abc' }, NOW)), 400, 'no figures: not a receipt number');
  assert.equal(code(() => T.give(c.db, c.admin, k.id, { receipt: '1' }, NOW)), 403);
  assert.equal(T.give(c.db, c.br1, k.id, { receipt: 'a-1001' }, NOW).card.stamps, 1);
  assert.equal(code(() => T.give(c.db, c.br1, k.id, { receipt: 'A 1002' }, plus(1))), 409, 'one a day');
  const other = c.card(OTHER);
  assert.equal(code(() => T.give(c.db, c.br1, other.id, { receipt: 'A1001' }, plus(1))), 409, 'the same receipt on another card');
  assert.equal(T.give(c.db, c.br2, other.id, { receipt: 'A1001' }, plus(1)).card.stamps, 1, 'another branch has its own receipts');
  // until 4 in the morning the night belongs to the day before
  assert.equal(code(() => T.give(c.db, c.br1, k.id, { receipt: '5' }, '2026-12-21T00:30:00.000Z')), 409);
  assert.equal(T.give(c.db, c.br1, k.id, { receipt: '5' }, '2026-12-21T01:30:00.000Z').card.stamps, 2);
});

test('loyalty cards: an order the ERP already knows is checked at once', () => {
  const c = setup(), k = c.card();
  c.order({ number: 'A-1', total: 1999 }); c.order({ number: 'A-2', status: 'REFUND' }); c.order({ number: 'A-3' });
  assert.equal(code(() => T.give(c.db, c.br1, k.id, { receipt: 'A-1' }, NOW)), 409);
  assert.equal(code(() => T.give(c.db, c.br1, k.id, { receipt: 'A-2' }, NOW)), 409);
  T.give(c.db, c.br1, k.id, { receipt: '3' }, NOW);
  assert.equal(mark(c.db, k.id).check_state, 'OK', 'only the figures were typed');
  assert.equal(mark(c.db, k.id).order_ref, 'TEST-3');
});

test('loyalty cards: a full card becomes a reward, which is used once and before its day', () => {
  const c = setup({ day_max: 10 }), k = c.card();
  T.give(c.db, c.br1, k.id, { receipt: '1' }, NOW); T.give(c.db, c.br1, k.id, { receipt: '2' }, NOW);
  const r = T.give(c.db, c.br1, k.id, { receipt: '3' }, NOW);
  assert.equal(r.full, true); assert.equal(r.card.stamps, 0); assert.equal(r.card.rewards.length, 1);
  assert.equal(r.card.rewards[0].ends_on, '2027-01-19');
  const id = r.card.rewards[0].id;
  assert.equal(code(() => T.useReward(c.db, c.br1, id, '2027-01-20T10:00:00.000Z')), 409);
  assert.equal(T.useReward(c.db, c.br2, id, NOW).card.rewards.length, 0);
  assert.equal(code(() => T.useReward(c.db, c.br1, id, NOW)), 409);
  // the person who used it by mistake takes it back, and nobody else
  assert.equal(code(() => T.undo(c.db, c.br1, { kind: 'reward', id }, plus(1))), 404);
  assert.equal(T.undo(c.db, c.br2, { kind: 'reward', id }, plus(1)).card.rewards.length, 1);
  T.useReward(c.db, c.br2, id, plus(2));
  assert.equal(code(() => T.undo(c.db, c.br2, { kind: 'reward', id }, plus(20))), 409);
  // a stamp of a used reward cannot be undone at the branch
  assert.equal(code(() => T.undo(c.db, c.br1, { kind: 'stamp', id: mark(c.db, k.id).id }, plus(3))), 409);
  const o = T.overview(c.db, c.admin, {}, plus(30));
  assert.equal(o.totals.rewards, 1); assert.equal(o.totals.cost_h, 1250); assert.equal(o.totals.stamps, 3);
  assert.equal(o.branches.find((b) => b.id === c.b2.id).rewards, 1);
});

test('loyalty cards: a stamp taken back takes back the reward it completed, and frees the receipt', () => {
  const c = setup({ day_max: 10, need: 2 }), k = c.card();
  T.give(c.db, c.br1, k.id, { receipt: '1' }, NOW); T.give(c.db, c.br1, k.id, { receipt: '2' }, NOW);
  const v = T.undo(c.db, c.br1, { kind: 'stamp', id: mark(c.db, k.id).id }, plus(2)).card;
  assert.equal(v.stamps, 1); assert.equal(v.rewards.length, 0);
  assert.equal(T.give(c.db, c.br1, k.id, { receipt: '2' }, plus(3)).card.rewards.length, 1);
  assert.equal(code(() => T.undo(c.db, c.br1, { kind: 'stamp', id: mark(c.db, k.id).id }, plus(30))), 409);
});

test('loyalty cards: every hour the typed receipts are compared with the till, and refunded orders take their stamp back', () => {
  const c = setup({ day_max: 10, need: 10 }), k = c.card();
  for (const r of ['A-1', 'A-2', 'A-3', 'A-4', 'A-5']) T.give(c.db, c.br1, k.id, { receipt: r }, NOW);
  c.order({ number: 'A-1' }); c.order({ number: 'A-2', total: 500 }); c.order({ number: 'A-3', status: 'UNPAID' }); c.order({ number: 'A-5', status: 'VOID_REVERSAL' });
  const states = () => Object.fromEntries(c.db.prepare('SELECT receipt, check_state, void_why FROM stamp_marks ORDER BY id').all().map((m) => [m.receipt, m.void_why || m.check_state]));
  T.hourly(c.db, plus(60));
  assert.deepEqual(states(), { A1: 'OK', A2: 'SMALL', A3: 'WAITING', A4: 'WAITING', A5: 'REFUND' });
  // the next day's orders are in: a receipt that is still not there does not exist
  c.order({ day: '2026-12-21' });
  T.hourly(c.db, plus(60 * 24));
  assert.equal(states().A4, 'MISSING');
  assert.equal(states().A3, 'WAITING', 'the order is there, not paid yet');
  c.db.prepare("UPDATE lw_orders SET status='REFUND' WHERE order_number='A-1'").run();
  T.hourly(c.db, plus(60 * 25));
  assert.equal(states().A1, 'REFUND');
  assert.equal(T.held(c.db, k.id), 3);
  const o = T.overview(c.db, c.admin, {}, plus(60 * 25));
  assert.equal(o.totals.to_check, 2);
  assert.deepEqual(o.doubt.map((d) => d.receipt), ['A4', 'A2']);
  assert.equal(o.people[0].missing, 1); assert.equal(o.doubt[0].phone, '••••••• 560');
});

test('loyalty cards: till orders give a stamp by themselves only after a receipt showed that the number is the customer’s', () => {
  const c = setup(), k = c.card();
  c.order({ phone: PHONE, number: 'A-50', at: plus(5) });
  T.hourly(c.db, plus(60));
  assert.equal(T.held(c.db, k.id), 0, 'anybody could have typed this number on the public page');
  T.give(c.db, c.br1, k.id, { receipt: 'A-50' }, plus(61));
  c.order({ phone: PHONE, number: 'A-51', at: plus(70) });                                              // the same day: at most one
  c.order({ phone: PHONE, number: 'A-52', day: '2026-12-21', at: plus(24 * 60), lw: 'LW2' });
  c.order({ phone: PHONE, number: 'A-53', day: '2026-12-22', at: plus(48 * 60), total: 100 });          // too small
  c.order({ phone: OTHER, number: 'A-54', day: '2026-12-22', at: plus(48 * 60) });
  c.order({ phone: PHONE, number: 'A-40', day: '2026-12-19', at: plus(-24 * 60) });                      // before the card
  T.hourly(c.db, plus(50 * 60)); T.hourly(c.db, plus(51 * 60));
  assert.equal(T.held(c.db, k.id), 2);
  const m = mark(c.db, k.id);
  assert.equal(m.kind, 'TILL'); assert.equal(m.branch_id, c.b2.id); assert.equal(m.biz_date, '2026-12-21');
  // the branch types the receipt of an order that already gave its stamp
  assert.equal(code(() => T.give(c.db, c.br2, c.card(OTHER).id, { receipt: 'A-52' }, '2026-12-21T16:00:00.000Z')), 409);
  // switched off: no more stamps from the till
  T.saveProgram(c.db, c.admin, { ...RULES, auto_on: false });
  c.order({ phone: PHONE, day: '2026-12-23', at: plus(72 * 60) }); T.hourly(c.db, plus(73 * 60));
  assert.equal(T.held(c.db, k.id), 2);
});

test('loyalty cards: a stamp typed before its order arrived does not count twice', () => {
  const c = setup({ day_max: 5, need: 10 }), k = c.card(), z = c.card(OTHER);
  c.order({ phone: PHONE, number: 'A-1' }); T.give(c.db, c.br1, k.id, { receipt: 'A-1' }, NOW);          // the number is confirmed
  T.give(c.db, c.br1, z.id, { receipt: 'A-9' }, NOW);                                                      // typed on the wrong card
  c.order({ phone: PHONE, number: 'A-9', at: plus(3) });
  c.db.prepare("UPDATE stamp_marks SET check_state='OK' WHERE receipt='A9'").run();                        // as if the check had not run yet
  T.hourly(c.db, plus(60));
  c.db.prepare("UPDATE stamp_marks SET check_state='WAITING' WHERE receipt='A9'").run();
  T.hourly(c.db, plus(120));
  assert.equal(T.held(c.db, k.id), 2); assert.equal(T.held(c.db, z.id), 0);
  assert.equal(mark(c.db, z.id).void_why, 'USED');
});

test('loyalty cards: the office corrects a card with a reason, and never below what it holds', () => {
  const c = setup(), k = c.card();
  assert.equal(code(() => T.correct(c.db, c.admin, k.id, { n: 2 })), 400);
  assert.equal(code(() => T.correct(c.db, c.br1, k.id, { n: 2, note: 'TEST' })), 403);
  const v = T.correct(c.db, c.admin, k.id, { n: 4, note: 'TEST lost paper card' });
  assert.equal(v.stamps, 1); assert.equal(v.rewards[0].state, 'READY');
  assert.equal(code(() => T.correct(c.db, c.admin, k.id, { n: -5, note: 'TEST' })), 409);
  const w = T.correct(c.db, c.admin, k.id, { n: -2, note: 'TEST' });
  assert.equal(w.stamps, 2); assert.equal(w.rewards[0].state, 'BACK');
  assert.equal(T.voidMark(c.db, c.admin, w.marks.find((m) => m.n === 4).id, { note: 'TEST' }).stamps, 0);
  assert.equal(T.search(c.db, c.admin, { phone: PHONE }).card.owes, 2);
  assert.equal(T.search(c.db, c.admin, { phone: OTHER }).card, null);
});

test('loyalty cards: fewer stamps for a reward fill the cards at once; a card deleted leaves the list to look at', () => {
  const c = setup(), k = c.card(), o = c.card(OTHER);
  T.correct(c.db, c.admin, k.id, { n: RULES.need - 1, note: 'TEST' }, NOW);
  T.correct(c.db, c.admin, o.id, { n: 1, note: 'TEST' }, NOW);
  T.saveProgram(c.db, c.admin, { ...RULES, need: 2 });
  const v = T.cardView(c.db, c.admin, k.id), made = Math.floor((RULES.need - 1) / 2);
  assert.equal(v.rewards.length, made); assert.equal(v.stamps, (RULES.need - 1) % 2); assert.equal(v.rewards[0].stamps, 2);
  assert.equal(T.cardView(c.db, c.admin, o.id).rewards.length, 0);
  T.give(c.db, c.br1, o.id, { receipt: '88' }, NOW);
  c.db.prepare("UPDATE stamp_marks SET check_state='MISSING' WHERE receipt='88'").run();
  assert.equal(T.overview(c.db, c.admin, {}, plus(60)).totals.to_check, 1);
  T.removeCard(c.db, c.admin, o.id);
  const after = T.overview(c.db, c.admin, {}, plus(60));
  assert.equal(after.totals.to_check, 0); assert.equal(after.doubt.length, 0); assert.equal(after.people[0].missing, 0, 'the same in both lists'); assert.equal(after.people[0].branch, 1, 'the person’s figures stay');
});

test('loyalty cards: a receipt number that fits several orders never gives two stamps, and a late order clears the person', () => {
  const c = setup({ day_max: 5, need: 10 }), k = c.card(), z = c.card(OTHER);
  c.order({ number: 'A-7' }); c.order({ number: 'B-7' });
  assert.equal(code(() => T.give(c.db, c.br1, k.id, { receipt: '7' }, NOW)), 409, 'A-7 or B-7?');
  assert.equal(T.give(c.db, c.br1, k.id, { receipt: 'B-7' }, NOW).card.stamps, 1);
  // typed before the orders arrived: once with the letter and once without is one receipt
  T.give(c.db, c.br1, k.id, { receipt: '24' }, NOW);
  assert.equal(code(() => T.give(c.db, c.br1, k.id, { receipt: 'A-24' }, plus(1))), 409);
  T.give(c.db, c.br1, z.id, { receipt: '30' }, NOW);
  c.order({ number: 'A-24' }); c.order({ number: 'B-24', phone: PHONE }); c.order({ number: 'A-30' }); c.order({ number: 'B-30' });
  T.hourly(c.db, plus(60));
  const of = (r) => c.db.prepare('SELECT m.check_state, o.order_number FROM stamp_marks m LEFT JOIN lw_orders o ON o.order_ref=m.order_ref WHERE m.receipt=?').get(r);
  assert.deepEqual({ ...of('24') }, { check_state: 'OK', order_number: 'B-24' }, 'the order with the card’s own number');
  assert.deepEqual({ ...of('30') }, { check_state: 'WAITING', order_number: null }, 'nobody can tell which');
  T.hourly(c.db, plus(120));
  assert.equal(T.held(c.db, k.id), 2, 'and the till gives no second stamp for B-24');
  // a till that sends its orders a day late
  T.give(c.db, c.br1, k.id, { receipt: 'A-90' }, NOW); c.order({ day: '2026-12-21' });
  T.hourly(c.db, plus(24 * 60)); assert.equal(of('A90').check_state, 'MISSING');
  c.order({ number: 'A-90', phone: PHONE });
  T.hourly(c.db, plus(25 * 60)); assert.equal(of('A90').check_state, 'OK'); assert.equal(T.held(c.db, k.id), 3);
});

test('loyalty cards: an expired reward never comes back when a stamp is taken back', () => {
  const c = setup(), k = c.card(), late = '2027-03-01T10:00:00.000Z';
  T.correct(c.db, c.admin, k.id, { n: 3, note: 'TEST' }, NOW);                                            // one reward, valid 30 days
  assert.equal(code(() => T.correct(c.db, c.admin, k.id, { n: -1, note: 'TEST' }, late)), 409);
  const first = c.db.prepare('SELECT id FROM stamp_marks').get().id;
  T.correct(c.db, c.admin, k.id, { n: 1, note: 'TEST' }, late);
  T.voidMark(c.db, c.admin, first, { note: 'TEST' }, late);
  assert.equal(T.held(c.db, k.id), 0); assert.equal(T.ready(c.db, k.id, '2027-03-01').length, 0);
  assert.equal(T.correct(c.db, c.admin, k.id, { n: 1, note: 'TEST' }, late).rewards.length, 1, 'no new reward');
});

test('loyalty cards: a branch acts on a card with its code, not with a number from the address', () => {
  const c = setup(), k = c.card();
  T.correct(c.db, c.admin, k.id, { n: 3, note: 'TEST' }, NOW);
  const reward = c.db.prepare('SELECT id FROM stamp_rewards').get().id;
  for (const x of [{ card: k.id }, { card: k.id, code: '22222-22222' }, { reward }, { card: 999, code: k.code }]) assert.equal(code(() => T.mustHold(c.db, c.br2, x)), 404, JSON.stringify(x));
  for (const x of [{ card: k.id, code: k.code }, { reward, code: k.code.toLowerCase() }]) assert.equal(code(() => T.mustHold(c.db, c.br2, x)), 200);
});

test('loyalty cards: a lost card is replaced, and a deleted card forgets the customer', () => {
  const c = setup(), k = c.card(); T.give(c.db, c.br1, k.id, { receipt: '7' }, NOW);
  const first = T.link(c.db, c.br1, k.id), again = T.link(c.db, c.br1, k.id, { fresh: true });
  assert.notEqual(first.path, again.path); assert.notEqual(again.card.code, k.code);
  assert.equal(T.byToken(c.db, first.path.slice(6)), null);
  assert.equal(code(() => T.find(c.db, c.br1, { code: k.code })), 404);
  assert.equal(T.find(c.db, c.br1, { code: again.card.code.toLowerCase() }).card.stamps, 1);
  T.removeCard(c.db, c.admin, k.id);
  const row = c.db.prepare('SELECT * FROM stamp_cards').get(), m = c.db.prepare('SELECT * FROM stamp_marks').get();
  for (const f of ['token', 'pass_key', 'customer_key', 'phone_enc', 'name']) assert.equal(row[f], null, f);
  assert.equal(m.receipt, null); assert.equal(m.order_ref, null);
  T.hourly(c.db, plus(60));
  assert.equal(T.overview(c.db, c.admin, {}, plus(60)).totals.stamps, 1, 'the figures stay');
  assert.notEqual(c.card().id, k.id, 'the number can open a new card');
});

/* ---------- pages ---------- */
async function site(c) {
  const s = createServer({ dbFile: ':memory:', timers: false });
  await new Promise((r) => { s.server.listen(0, '127.0.0.1', r); });
  const base = `http://127.0.0.1:${s.server.address().port}`;
  T.saveProgram(s.db, s.db.prepare("SELECT * FROM users WHERE email='admin'").get(), { ...RULES, ...c }, base);
  T.switchProgram(s.db, s.db.prepare("SELECT * FROM users WHERE email='admin'").get(), { on: true });
  const get = (p, o = {}) => fetch(base + p, { redirect: 'manual', ...o });
  const post = (p, form) => get(p, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(form).toString() });
  return { ...s, base, get, post, close: () => new Promise((r) => { s.server.close(r); s.server.closeAllConnections(); }) };
}

test('loyalty cards: the customer opens a card, sees it and deletes it, without signing in', async () => {
  const s = await site();
  try {
    assert.match(await (await s.get('/card')).text(), /dir="rtl"[\s\S]*وجبة تجربة[\s\S]*name="phone"/);
    const wrong = await s.post('/card?l=en', { phone: '05', name: '"><b>TEST' });
    assert.equal(wrong.status, 400);
    const text = await wrong.text();
    assert.match(text, /Type a Saudi mobile number/); assert.equal(text.includes('"><b>'), false);
    const r = await s.post('/card?l=en', { phone: PHONE, name: '<b>TEST</b>' });
    assert.equal(r.status, 303);
    const at = r.headers.get('location'), page = await s.get(at), html = await page.text();
    assert.equal(page.headers.get('cache-control'), 'no-store');
    assert.match(html, /0 of 3 stamps/); assert.match(html, /&lt;b&gt;TEST/); assert.equal(html.includes('551234560'), false);
    assert.equal(/Wallet/.test(html), false, 'no wallet buttons without their keys');
    // the same number again: a quiet "done" page, never "this number already has a card" (an outsider cannot test numbers here)
    const again = await s.post('/card?l=en', { phone: PHONE, name: 'TEST' });
    assert.equal(again.status, 200);
    const twice = await again.text();
    assert.match(twice, /Done\. Your card is kept under this number/); assert.equal(/already has a card/.test(twice), false); assert.equal(twice.includes('/card/'), false);
    assert.equal((await s.get(`${at.split('?')[0]}/apple`)).headers.get('content-type'), 'text/html; charset=utf-8');
    assert.match(await (await s.get(`${at}&ask=1`)).text(), /Delete your card\?/);
    const gone = await s.post(at, { do: 'delete' });
    assert.match(await (await s.get(gone.headers.get('location'))).text(), /Your card was deleted/);
    assert.equal((await s.get(at)).status, 404);
    assert.equal((await s.get('/card/x')).status, 404);
    assert.equal((await s.get('/wallet/v1/log', { method: 'POST' })).status, 404, 'Apple Wallet is not set up');
    assert.equal((await s.get('/api/stamps')).status, 401);
  } finally { await s.close(); }
});

/* ---------- wallets ---------- */
const openssl = (() => { try { execFileSync('openssl', ['version']); return true; } catch { return false; } })();
function appleKeys() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'stamps-')), f = (n) => path.join(dir, n);
  const run = (...a) => execFileSync('openssl', a, { stdio: 'pipe' });
  run('req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', f('ca.key'), '-out', f('ca.pem'), '-days', '30', '-subj', '/CN=TEST WWDR');
  run('req', '-newkey', 'rsa:2048', '-nodes', '-keyout', f('p.key'), '-out', f('p.csr'), '-subj', '/CN=Pass Type ID: pass.test/O=TEST');
  run('x509', '-req', '-in', f('p.csr'), '-CA', f('ca.pem'), '-CAkey', f('ca.key'), '-CAcreateserial', '-out', f('p.pem'), '-days', '30');
  const read = (n) => fs.readFileSync(f(n), 'utf8');
  return { dir, f, env: { APPLE_PASS_TYPE_ID: 'pass.test', APPLE_TEAM_ID: 'TEAM', APPLE_PASS_CERT: Buffer.from(read('p.pem')).toString('base64'), APPLE_PASS_KEY: read('p.key').replace(/\n/g, '\\n'), APPLE_WWDR_CERT: read('ca.pem') } };
}
/** The files of a zip without compression. */
function unzip(b) {
  const out = {};
  for (let at = 0; b.readUInt32LE(at) === 0x04034b50;) { const size = b.readUInt32LE(at + 18), n = b.readUInt16LE(at + 26), from = at + 30 + n; out[b.toString('utf8', at + 30, from)] = b.subarray(from, from + size); at = from + size; }
  return out;
}

test('loyalty cards: the Apple Wallet card is signed as Apple asks, and the iPhone hears when it changes', { skip: !openssl }, async () => {
  const c = setup(), k = appleKeys(), v = c.card(), row = () => c.db.prepare('SELECT * FROM stamp_cards WHERE id=?').get(v.id), base = 'https://erp.example';
  try {
    assert.deepEqual(W.status(k.env), { apple: true, google: false });
    const file = W.passFile(c.db, row(), base, k.env), z = unzip(file);
    fs.writeFileSync(k.f('m.json'), z['manifest.json']); fs.writeFileSync(k.f('sig'), z.signature); fs.writeFileSync(k.f('all.zip'), file);
    execFileSync('openssl', ['cms', '-verify', '-inform', 'DER', '-in', k.f('sig'), '-content', k.f('m.json'), '-CAfile', k.f('ca.pem'), '-purpose', 'any', '-binary', '-out', k.f('out')], { stdio: 'pipe' });
    const manifest = JSON.parse(z['manifest.json']);
    assert.deepEqual(Object.keys(manifest).sort(), Object.keys(z).filter((n) => !['manifest.json', 'signature'].includes(n)).sort());
    for (const [n, h] of Object.entries(manifest)) assert.equal(crypto.createHash('sha1').update(z[n]).digest('hex'), h, n);
    const pass = JSON.parse(z['pass.json']);
    assert.equal(pass.storeCard.primaryFields[0].value, '0 / 3'); assert.equal(pass.webServiceURL, `${base}/wallet`); assert.equal(pass.barcodes[0].message, row().code);
    // the phone registers with the card's own secret only
    const call = (method, p, o = {}) => W.service(c.db, { method, path: p, query: new URLSearchParams(o.q), auth: o.auth ?? `ApplePass ${pass.authenticationToken}`, body: Buffer.from(o.body || '') }, base, k.env);
    const reg = `/v1/devices/dev1/registrations/pass.test/${pass.serialNumber}`, body = JSON.stringify({ pushToken: 'ab'.repeat(32) });
    assert.equal(call('POST', reg, { auth: 'ApplePass wrong', body }).status, 401);
    assert.equal(call('POST', reg, { body: '{}' }).status, 400);
    assert.equal(call('POST', reg, { body }).status, 201); assert.equal(call('POST', reg, { body }).status, 200);
    const list = call('GET', '/v1/devices/dev1/registrations/pass.test');
    assert.deepEqual(list.json.serialNumbers, [pass.serialNumber]);
    assert.equal(call('GET', '/v1/devices/dev1/registrations/pass.test', { q: { passesUpdatedSince: list.json.lastUpdated } }).status, 204);
    const sent = [], toApple = async (t) => { sent.push(...t); return {}; };
    await W.push(c.db, { env: k.env, toApple });
    T.give(c.db, c.br1, v.id, { receipt: '1' }, plus(1));
    assert.equal((await W.push(c.db, { env: k.env, toApple })).apple, 1); assert.equal((await W.push(c.db, { env: k.env, toApple })).apple, 0, 'told once');
    assert.equal(sent.length, 2);
    const next = call('GET', `/v1/passes/pass.test/${pass.serialNumber}`);
    assert.equal(JSON.parse(unzip(next.file)['pass.json']).storeCard.primaryFields[0].value, '1 / 3');
    // a phone Apple no longer knows is forgotten; a replaced card stops answering
    T.correct(c.db, c.admin, v.id, { n: 1, note: 'TEST' }, plus(2));
    await W.push(c.db, { env: k.env, toApple: async (t) => ({ gone: t }) });
    assert.equal(c.db.prepare('SELECT COUNT(*) n FROM stamp_devices').get().n, 0);
    T.link(c.db, c.br1, v.id, { fresh: true });
    assert.equal(call('GET', `/v1/passes/pass.test/${pass.serialNumber}`).status, 401);
  } finally { fs.rmSync(k.dir, { recursive: true, force: true }); }
});

test('loyalty cards: the Google Wallet button is a signed link, and later changes are sent to Google', async () => {
  const c = setup(), v = c.card(), pair = crypto.generateKeyPairSync('rsa', { modulusLength: 2048, publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
  const env = { GOOGLE_WALLET_ISSUER_ID: '3388', GOOGLE_WALLET_KEY: JSON.stringify({ client_email: 'test@example.com', private_key: pair.privateKey }) }, row = () => c.db.prepare('SELECT * FROM stamp_cards WHERE id=?').get(v.id);
  assert.deepEqual(W.status(env), { apple: false, google: true }); assert.deepEqual(W.status({ GOOGLE_WALLET_ISSUER_ID: '1', GOOGLE_WALLET_KEY: '{' }), { apple: false, google: false });
  const link = W.googleLink(c.db, row(), 'https://erp.example', env), [h, p, s] = link.replace('https://pay.google.com/gp/v/save/', '').split('.');
  assert.equal(crypto.verify('sha256', Buffer.from(`${h}.${p}`), pair.publicKey, Buffer.from(s, 'base64url')), true);
  const claims = JSON.parse(Buffer.from(p, 'base64url'));
  assert.equal(claims.typ, 'savetowallet'); assert.equal(claims.payload.loyaltyObjects[0].loyaltyPoints.balance.string, '0 / 3'); assert.equal(claims.payload.loyaltyObjects[0].classId, claims.payload.loyaltyClasses[0].id);
  assert.equal(link.includes('551234560') || JSON.stringify(claims).includes('TEST Customer'), false, 'Google gets no name and no number');
  const sent = [], toGoogle = async (l) => { sent.push(...l); };
  T.give(c.db, c.br1, v.id, { receipt: '1' }, plus(1));
  await W.push(c.db, { env, toGoogle });
  assert.equal(sent.find(([k]) => k === 'loyaltyObject')[1].loyaltyPoints.balance.string, '1 / 3');
  sent.length = 0; T.removeCard(c.db, c.admin, v.id, new Date(Date.now() + 1000).toISOString());
  await W.push(c.db, { env, toGoogle });
  assert.equal(sent.find(([k]) => k === 'loyaltyObject')[1].state, 'INACTIVE');
  // Google not answering: tried again the next minute
  const z = c.card(OTHER); W.googleLink(c.db, c.db.prepare('SELECT * FROM stamp_cards WHERE id=?').get(z.id), 'https://erp.example', env);
  assert.equal((await W.push(c.db, { env, toGoogle: async () => { throw new Error('down'); } })).google, null);
  assert.equal((await W.push(c.db, { env, toGoogle })).google, 1);
});

test('loyalty cards: a wallet that fails keeps its own changes and never holds back the other, nor one card the next', async () => {
  const c = setup(), pair = crypto.generateKeyPairSync('rsa', { modulusLength: 2048, publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
  const env = { APPLE_PASS_TYPE_ID: 'pass.test', APPLE_TEAM_ID: 'TEAM', APPLE_PASS_CERT: pair.privateKey, APPLE_PASS_KEY: pair.privateKey, APPLE_WWDR_CERT: pair.privateKey,
    GOOGLE_WALLET_ISSUER_ID: '3388', GOOGLE_WALLET_KEY: JSON.stringify({ client_email: 'test@example.com', private_key: pair.privateKey }) };
  const both = [c.card(), c.card(OTHER)], codes = both.map((v) => c.db.prepare('SELECT code FROM stamp_cards WHERE id=?').get(v.id).code), phone = (i) => String(i).repeat(64);
  both.forEach((v, i) => { c.db.prepare('UPDATE stamp_cards SET google_at=changed_at WHERE id=?').run(v.id); c.db.prepare("INSERT INTO stamp_devices (device, card_id, push_token, created_at) VALUES (?,?,?,'2026-01-01')").run(`d${i}`, v.id, phone(i)); });
  const down = async () => { throw new Error('certificate expired'); }, apple = [], google = [];
  const toApple = async (t) => { apple.push(...t); return {}; }, toGoogle = async (l) => { google.push(...l.filter(([k]) => k === 'loyaltyObject').map(([, o]) => o.id.split('.')[1])); return []; };
  // Apple's certificate ended: Google still hears, once, and Apple's changes wait
  assert.deepEqual(await W.push(c.db, { env, toApple: down, toGoogle }), { apple: null, google: 2 });
  assert.deepEqual(await W.push(c.db, { env, toApple: down, toGoogle }), { apple: null, google: 0 });
  assert.deepEqual(google.sort(), [...codes].sort());
  assert.deepEqual(await W.push(c.db, { env, toApple, toGoogle }), { apple: 2, google: 0 });
  assert.deepEqual(apple.sort(), [phone(0), phone(1)]);
  // and the other way round
  both.forEach((v) => T.correct(c.db, c.admin, v.id, { n: 1, note: 'TEST' }, plus(5)));
  assert.deepEqual(await W.push(c.db, { env, toApple, toGoogle: down }), { apple: 2, google: null });
  // one card a wallet did not take waits alone
  assert.deepEqual(await W.push(c.db, { env, toApple, toGoogle: async (l) => l.map(([, o]) => o.id).filter((x) => x.endsWith(codes[0])) }), { apple: 0, google: 1 });
  google.length = 0; assert.equal((await W.push(c.db, { env, toApple, toGoogle })).google, 1); assert.deepEqual(google, [codes[0]]);
  both.forEach((v) => T.correct(c.db, c.admin, v.id, { n: 1, note: 'TEST' }, plus(9)));
  assert.equal((await W.push(c.db, { env, toApple: async () => ({ later: [phone(1)] }), toGoogle })).apple, 1);
  apple.length = 0; assert.equal((await W.push(c.db, { env, toApple, toGoogle })).apple, 1); assert.deepEqual(apple, [phone(1)]);
  // the sender itself goes on after an answer of 500, and after no answer
  const g = { issuer: '3388', email: 'test@example.com', key: pair.privateKey }, asked = [];
  const later = await W.googleSend([['loyaltyObject', { id: 'a' }], ['loyaltyObject', { id: 'b' }], ['loyaltyObject', { id: 'c' }], ['loyaltyObject', { id: 'd' }]], g, async (url) => {
    if (url.includes('oauth2')) return { ok: true, status: 200, json: async () => ({ access_token: 'x' }) };
    const id = url.split('/').pop(); asked.push(id);
    if (id === 'b') throw new Error('no answer');
    return { ok: id === 'c', status: { a: 500, c: 200, d: 404 }[id] };
  });
  assert.deepEqual(asked, ['a', 'b', 'c', 'd']); assert.deepEqual(later, ['a', 'b']);
});

test('loyalty cards: a card nobody at a branch has seen carries a warning when it is found by its number', () => {
  const c = setup(), made = T.join(c.db, { phone: OTHER }, 'ip'), code = c.db.prepare('SELECT code FROM stamp_cards WHERE token=?').get(made.token).code;
  const find = (b) => T.find(c.db, c.br1, b).card;
  assert.equal(find({ phone: OTHER }).unproven, true);
  assert.equal(find({ code }).unproven, false, 'the customer holds the card');
  T.link(c.db, c.br1, find({ phone: OTHER }).id, { fresh: true });
  assert.equal(find({ phone: OTHER }).unproven, false, 'the branch gave it to the customer in front of it');
  assert.equal(find({ phone: (c.card(), PHONE) }).unproven, false, 'opened by the branch');
});

test('loyalty cards: an administrator viewing as marketing or a branch sees no full number and gets no link to a customer’s card', async () => {
  const s = await site();
  try {
    const one = (w) => s.db.prepare(`SELECT * FROM users WHERE ${w} LIMIT 1`).get(), admin = one("role='ADMIN'"), branch = one("role='BRANCH' AND active=1");
    s.db.prepare("INSERT INTO users (name, email, password_hash, role, must_change_password) SELECT 'TEST Marketing', 'testmkt', password_hash, 'MARKETING', 0 FROM users WHERE id=?").run(admin.id);
    const id = T.openForCustomer(s.db, branch, { phone: PHONE, name: 'TEST Customer' }).card.id;
    T.give(s.db, branch, id, { receipt: 'A-1' });
    const { token, code: cardCode } = s.db.prepare('SELECT token, code FROM stamp_cards WHERE id=?').get(id), json = { 'Content-Type': 'application/json' };
    const t = (await (await s.get('/api/app/login', { method: 'POST', headers: json, body: JSON.stringify({ email: 'admin', password: '1234' }) })).json()).token;
    const go = (method, p, body) => s.get(p, { method, headers: { ...json, Authorization: `Bearer ${t}` }, body: method === 'GET' ? undefined : JSON.stringify(body || {}) });
    for (const [who, reads, writes] of [
      [one("email='testmkt'"), ['/api/stamps', `/api/stamps/cards/${id}`, '/api/stamps/poster'], [['POST', '/api/stamps/search', { phone: PHONE }], ['POST', `/api/stamps/cards/${id}/correct`], ['DELETE', `/api/stamps/cards/${id}`]]],
      [branch, ['/api/stamps/branch', '/api/stamps/branch/poster'], [['POST', '/api/stamps/branch/find', { phone: PHONE }], ['POST', '/api/stamps/branch/open', { phone: OTHER }], ['POST', `/api/stamps/branch/cards/${id}/link`, { code: cardCode }]]]]) {
      assert.equal((await go('POST', '/api/view-as', { user_id: who.id })).status, 200);
      let all = '';
      for (const p of reads) { const r = await go('GET', p), text = await r.text(); assert.equal(r.status, 200, `${p} ${text}`); all += text; }
      assert.ok(all.includes('TEST Customer') && all.includes(PHONE.slice(-3)), 'the card is in what they read');
      assert.equal(all.includes(PHONE.slice(1)), false, `a full number shown to ${who.role}`);
      assert.equal(all.includes(token), false, `a card's own link shown to ${who.role}`);
      for (const [m, p, body] of writes) { const r = await go(m, p, body); assert.equal(r.status, 403, `${m} ${p}`); assert.equal((await r.text()).includes(token), false); }
      assert.equal((await go('POST', '/api/view-as/stop')).status, 200);
    }
  } finally { await s.close(); }
});
