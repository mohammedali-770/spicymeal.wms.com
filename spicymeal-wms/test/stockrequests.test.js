'use strict';
// Stock between branches, the way Ahmed chose on 24 Dec 2026: management approves every transfer, a branch can ask for stock
// without saying from where, the receiving branch types what arrived, the sender says what happened to the rest, nobody can
// forget it (reminders), and a branch is warned when it sends more than it can have. All data is made up.
const test = require('node:test');
const assert = require('node:assert/strict');
const { openDb } = require('../src/db');
const S = require('../src/services');
const F = require('../src/finance');
const BS = require('../src/branchstock');
const SQ = require('../src/stockrequests');
const GL = require('../src/ledger');

const T = S.today();
function setup() {
  const { db } = openDb(':memory:');
  const user = (email) => db.prepare('SELECT * FROM users WHERE email=?').get(email);
  const item = (code) => db.prepare('SELECT id FROM items WHERE item_code=?').get(code).id;
  const branch = (name) => db.prepare('SELECT id FROM branches WHERE branch_name=?').get(name).id;
  let seen = 0;
  const fresh = () => { const rows = db.prepare('SELECT n.*, u.email FROM notifications n JOIN users u ON u.id=n.user_id WHERE n.id>? ORDER BY n.id').all(seen); seen = rows.length ? rows[rows.length - 1].id : seen; return rows; };
  const to = (rows) => rows.map((r) => r.email).sort();
  return { db, user, item, branch, fresh, to, jish: user('jish'), awjam: user('awjam'), safwa: user('safwa'), adm: user('admin'), cfo: user('cfo'), acc: user('accounts'), mgr: user('warehouse') };
}
// 20 fries delivered to a branch today, so it has something to send
function stock(db, mgr, who, FF, n = 20) {
  if (S.stockOf(db, FF) < n) S.confirmStockCount(db, mgr, { date: T, reason: 'Opening', lines: [{ item_id: FF, physical_quantity: 500 }] });
  const o = S.saveBranchOrder(db, who, { date: T, source: 1, submit: true, lines: [{ item_id: FF, quantity: n }] });
  S.acceptOrder(db, mgr, o.id, { lines: [] }); S.assignOrder(db, mgr, o.id, { driver_id: 1, sequence: 1 }); S.dispatch(db, mgr, { order_ids: [o.id] });
  S.confirmReceiving(db, who, o.id, { lines: [{ item_id: FF, received_quantity: n }] });
}

test('a branch asks to send stock: management approves (and can lower it), then the branch sends', () => {
  const { db, item, branch, fresh, to, jish, awjam, safwa, adm, cfo, acc, mgr } = setup();
  const FF = item('W0001'), PW = item('W0002');
  stock(db, mgr, jish, FF); fresh();
  const r = SQ.askToSend(db, jish, { to_branch_id: branch('Awjam'), note: 'Ali brings it', lines: [{ item_id: FF, quantity: 10 }, { item_id: PW, quantity: 4 }] });
  assert.deepEqual(to(fresh()), ['admin', 'cfo']);
  assert.equal(SQ.listRequests(db, jish)[0].status, 'WAITING');
  assert.equal(SQ.listRequests(db, awjam).length, 0, 'the other branch sees nothing until it is sent');
  assert.equal(SQ.listRequests(db, acc).length, 1, 'head office sees it');
  assert.throws(() => SQ.actOnRequest(db, jish, r.id, { action: 'approve' }), /access/);
  assert.throws(() => SQ.actOnRequest(db, jish, r.id, { action: 'send' }), /already answered/, 'not before approval');
  assert.throws(() => SQ.actOnRequest(db, safwa, r.id, { action: 'cancel' }), /not found/i);
  // management sees what the sending branch can have at most
  const opts = SQ.requestOptions(db, cfo, r.id);
  assert.deepEqual(opts.map((o) => o.branch_name), ['Jish']);
  assert.equal(opts[0].most[FF], 20);
  assert.equal(opts[0].most[PW], 0);
  SQ.actOnRequest(db, cfo, r.id, { action: 'approve', lines: [{ item_id: PW, quantity: 0 }] });
  let n = fresh();
  assert.deepEqual(to(n), ['jish']);
  assert.match(n[0].title, /Send stock to Awjam/);
  assert.throws(() => SQ.actOnRequest(db, cfo, r.id, { action: 'approve' }), /already answered/);
  assert.throws(() => SQ.actOnRequest(db, awjam, r.id, { action: 'send' }), /not found/i);
  assert.throws(() => SQ.actOnRequest(db, jish, r.id, { action: 'send', lines: [{ item_id: FF, quantity: 11 }] }), /more than/);
  const s = SQ.actOnRequest(db, jish, r.id, { action: 'send' });
  assert.equal(s.status, 'SENT');
  const t = BS.listTransfers(db, awjam).find((x) => x.id === s.transfer_id);
  assert.deepEqual(t.lines.map((l) => [l.item_code, l.quantity]), [['W0001', 10]], 'the line approved at 0 is left out');
  assert.equal(t.note, 'Ali brings it');
  assert.deepEqual(to(fresh()), ['awjam']);
  assert.equal(SQ.listRequests(db, jish)[0].transfer_id, s.transfer_id);
  // the usual branch shortcut still ends in an approval, never a transfer
  assert.equal(db.prepare('SELECT COUNT(*) n FROM branch_transfers').get().n, 1);
});

test('a branch asks for stock without saying from where: management chooses who sends; that branch can hand it back', () => {
  const { db, item, branch, fresh, to, jish, awjam, safwa, adm, mgr } = setup();
  const FF = item('W0001');
  stock(db, mgr, awjam, FF, 30); stock(db, mgr, safwa, FF, 5); fresh();
  const r = SQ.askForStock(db, jish, { note: 'Ran out of fries', lines: [{ item_id: FF, quantity: 10 }] });
  let n = fresh();
  assert.deepEqual(to(n), ['admin', 'cfo']);
  assert.match(n[0].title, /Jish asks for stock/);
  assert.throws(() => SQ.actOnRequest(db, adm, r.id, { action: 'approve' }), /branch/i, 'a sending branch must be chosen');
  assert.throws(() => SQ.actOnRequest(db, adm, r.id, { action: 'approve', from_branch_id: branch('Jish') }), /another branch/);
  const opts = SQ.requestOptions(db, adm, r.id);
  assert.ok(opts.length > 10, 'every other branch is offered');
  assert.equal(opts.find((o) => o.branch_name === 'Awjam').most[FF], 30);
  assert.equal(opts.find((o) => o.branch_name === 'Safwa').most[FF], 5);
  SQ.actOnRequest(db, adm, r.id, { action: 'approve', from_branch_id: branch('Safwa') });
  n = fresh();
  assert.deepEqual(to(n), ['jish', 'safwa']);
  // Safwa cannot: back to management, who choose Awjam
  assert.throws(() => SQ.actOnRequest(db, safwa, r.id, { action: 'cannot' }), /reason/);
  SQ.actOnRequest(db, safwa, r.id, { action: 'cannot', note: 'Only 5 left' });
  n = fresh();
  assert.deepEqual(to(n), ['admin', 'cfo']);
  assert.equal(SQ.listRequests(db, adm)[0].status, 'WAITING');
  assert.equal(SQ.listRequests(db, adm)[0].from_branch_id, null);
  assert.equal(SQ.listRequests(db, safwa).length, 0, 'no longer Safwa\'s');
  SQ.actOnRequest(db, adm, r.id, { action: 'approve', from_branch_id: branch('Awjam') });
  fresh();
  assert.throws(() => SQ.actOnRequest(db, jish, r.id, { action: 'cannot', note: 'x' }), /sending branch/, 'only the chosen sender can hand it back');
  const s = SQ.actOnRequest(db, awjam, r.id, { action: 'send' });
  assert.equal(BS.listTransfers(db, jish)[0].from_name, 'Awjam');
  // the asking branch can cancel while it waits, not after it is sent
  assert.throws(() => SQ.actOnRequest(db, jish, r.id, { action: 'cancel' }), /already answered/);
  const r2 = SQ.askForStock(db, jish, { lines: [{ item_id: FF, quantity: 1 }] });
  SQ.actOnRequest(db, adm, r2.id, { action: 'approve', from_branch_id: branch('Awjam') });
  fresh();
  assert.throws(() => SQ.actOnRequest(db, awjam, r2.id, { action: 'cancel' }), /branch that asked/);
  SQ.actOnRequest(db, jish, r2.id, { action: 'cancel' });
  assert.deepEqual(to(fresh()), ['awjam'], 'the chosen sender is told not to send');
  // refusing needs a reason and tells the asker
  const r3 = SQ.askForStock(db, jish, { lines: [{ item_id: FF, quantity: 1 }] });
  fresh();
  assert.throws(() => SQ.actOnRequest(db, adm, r3.id, { action: 'refuse' }), /reason/);
  SQ.actOnRequest(db, adm, r3.id, { action: 'refuse', note: 'Order it from the warehouse' });
  assert.deepEqual(to(fresh()), ['jish']);
  void s;
});

test('part of a transfer arrives: the receiver types what arrived, the sender says what came back and what was lost; the books follow', () => {
  const { db, item, branch, fresh, to, jish, awjam, adm, acc, mgr } = setup();
  const FF = item('W0001'), PW = item('W0002');
  F.setItemCosts(db, acc, { effective_from: S.addDays(T, -5), lines: [{ item_id: FF, unit_cost: '10.00' }, { item_id: PW, unit_cost: '5.00' }] });
  stock(db, mgr, jish, FF);
  // Opening count two days back: a count dated yesterday and saved between midnight and 04:00 Riyadh counts as taken at that
  // minute (branches count after closing), which would put the receipt above before the window and fail the test at that hour.
  BS.saveCount(db, jish, { date: S.addDays(T, -2), lines: [{ item_id: FF, quantity: 0 }, { item_id: PW, quantity: 8 }] });
  const r = SQ.askToSend(db, jish, { to_branch_id: branch('Awjam'), lines: [{ item_id: FF, quantity: 10 }, { item_id: PW, quantity: 4 }] });
  SQ.actOnRequest(db, adm, r.id, { action: 'approve' });
  const tid = SQ.actOnRequest(db, jish, r.id, { action: 'send' }).transfer_id;
  fresh();
  assert.throws(() => BS.decideTransfer(db, awjam, tid, { action: 'receive', lines: [{ item_id: FF, received_quantity: 11 }] }), /More arrived/);
  assert.throws(() => BS.decideTransfer(db, awjam, tid, { action: 'receive', lines: [{ item_id: FF, received_quantity: 0 }, { item_id: PW, received_quantity: 0 }] }), /Refuse/);
  assert.throws(() => BS.decideTransfer(db, awjam, tid, { action: 'receive', lines: [{ item_id: item('W0003'), received_quantity: 1 }] }), /not on the transfer/);
  // 7 of 10 fries arrive, all the wedges
  const got = BS.decideTransfer(db, awjam, tid, { action: 'receive', lines: [{ item_id: FF, received_quantity: 7 }] });
  assert.deepEqual([got.status, got.missing], ['RECEIVED', 3]);
  let n = fresh();
  assert.deepEqual(to(n), ['jish']);
  assert.match(n[0].title, /3 missing/);
  let t = BS.listTransfers(db, jish)[0];
  assert.deepEqual([t.missing, t.to_settle, t.lines[0].received_quantity, t.lines[1].received_quantity], [3, true, 7, 4]);
  // only the sender answers, for every short item, with a note when something is lost
  assert.throws(() => BS.decideTransfer(db, awjam, tid, { action: 'settle', lines: [{ item_id: FF, back_quantity: 3 }] }), /sending branch/);
  assert.throws(() => BS.decideTransfer(db, jish, tid, { action: 'settle', lines: [{ item_id: FF, back_quantity: 4 }] }), /More came back/);
  assert.throws(() => BS.decideTransfer(db, jish, tid, { action: 'settle', lines: [] }), /every item/);
  assert.throws(() => BS.decideTransfer(db, jish, tid, { action: 'settle', lines: [{ item_id: FF, back_quantity: 1 }] }), /what happened/);
  assert.equal(BS.decideTransfer(db, jish, tid, { action: 'settle', note: 'Fell off the car', lines: [{ item_id: FF, back_quantity: 1 }] }).lost, 2);
  n = fresh();
  assert.deepEqual(to(n), ['admin', 'cfo'], 'management hears of a loss');
  assert.throws(() => BS.decideTransfer(db, jish, tid, { action: 'settle', lines: [{ item_id: FF, back_quantity: 1 }] }), /already answered/);
  t = BS.listTransfers(db, acc)[0];
  assert.deepEqual([t.to_settle, t.lines[0].lost_quantity, t.settle_note], [false, 2, 'Fell off the car']);
  // usage: the sender lost 9 (7 arrived + 2 lost), the receiver got 7; the one that came back never left
  BS.saveCount(db, jish, { date: T, lines: [{ item_id: FF, quantity: 11 }, { item_id: PW, quantity: 4 }] });
  const u = BS.usage(db, acc, { branch_id: branch('Jish') });
  const ff = u.lines.find((l) => l.item_code === 'W0001');
  assert.deepEqual([ff.transfers_out, ff.used], [9, 0]);   // 20 received − 9 gone − 11 counted
  // the books: 7 × 10 + 4 × 5 = 90 SAR moved to Awjam, 2 × 10 = 20 SAR lost by Jish
  GL.sync(db);
  const line = (src, b) => db.prepare('SELECT COALESCE(SUM(l.amount_h),0) s FROM gl_lines l JOIN gl_entries e ON e.id=l.entry_id WHERE e.source=? AND l.branch_id=? AND l.account_id=?').get(src, b, GL.accountFor(db, 'COGS_FOOD')).s;
  assert.equal(line(`BT:${tid}`, branch('Awjam')), 9000);
  assert.equal(line(`BT:${tid}`, branch('Jish')), -9000);
  assert.equal(line(`BTL:${tid}`, branch('Jish')), -2000);
  assert.equal(db.prepare('SELECT COALESCE(SUM(l.amount_h),0) s FROM gl_lines l JOIN gl_entries e ON e.id=l.entry_id WHERE e.source=? AND l.account_id=?').get(`BTL:${tid}`, GL.accountFor(db, 'TRANSIT_LOSS')).s, 2000);
  // what the sender can have now: 20 − 9 = 11 (the count today says 11 too)
  assert.equal(SQ.mostHere(db, jish)[FF], 11);
});

test('a transfer received in full works as before, from the phone app too (no lines)', () => {
  const { db, item, branch, jish, awjam, adm, mgr } = setup();
  const FF = item('W0001');
  stock(db, mgr, jish, FF);
  const r = SQ.askToSend(db, jish, { to_branch_id: branch('Awjam'), lines: [{ item_id: FF, quantity: 5 }] });
  SQ.actOnRequest(db, adm, r.id, { action: 'approve' });
  const tid = SQ.actOnRequest(db, jish, r.id, { action: 'send' }).transfer_id;
  assert.deepEqual(BS.decideTransfer(db, awjam, tid, { action: 'receive' }).missing, 0);
  const t = BS.listTransfers(db, awjam)[0];
  assert.deepEqual([t.lines[0].received_quantity, t.missing, t.to_settle], [5, 0, false]);
  assert.throws(() => BS.decideTransfer(db, jish, tid, { action: 'settle', lines: [] }), /Nothing is missing/);
});

test('reminders: the one who must act hears every morning from the next day; management after two days, once', () => {
  const { db, item, branch, fresh, to, jish, awjam, adm, mgr } = setup();
  const FF = item('W0001');
  stock(db, mgr, jish, FF);
  const r = SQ.askToSend(db, jish, { to_branch_id: branch('Awjam'), lines: [{ item_id: FF, quantity: 5 }] });
  const at = (daysAgo, hm = '09:00') => new Date(`${S.addDays(T, -daysAgo)}T${hm}:00+03:00`);
  const back = (table, id, col, daysAgo) => db.prepare(`UPDATE ${table} SET ${col}=? WHERE id=?`).run(new Date(`${S.addDays(T, -daysAgo)}T10:00:00+03:00`).toISOString(), id);
  fresh();
  // a request waiting for management: nothing the same day or before 08:00
  assert.deepEqual(SQ.reminders(db, at(0)), { reminded: 0, told: 0 });
  back('stock_requests', r.id, 'created_at', 1);
  assert.deepEqual(SQ.reminders(db, at(0, '07:30')), { reminded: 0, told: 0 });
  assert.deepEqual(SQ.reminders(db, at(0)), { reminded: 1, told: 0 });
  assert.deepEqual(to(fresh()), ['admin', 'cfo']);
  assert.deepEqual(SQ.reminders(db, at(0)), { reminded: 0, told: 0 }, 'once a day');
  // approved, not sent: the sender is reminded; after 2 days management is told, once
  SQ.actOnRequest(db, adm, r.id, { action: 'approve' });
  back('stock_requests', r.id, 'decided_at', 1); fresh();
  assert.deepEqual(SQ.reminders(db, at(0)), { reminded: 1, told: 0 });
  assert.deepEqual(to(fresh()), ['jish']);
  back('stock_requests', r.id, 'decided_at', 2); db.prepare('UPDATE stock_requests SET reminded_on=NULL WHERE id=?').run(r.id);
  assert.deepEqual(SQ.reminders(db, at(0)), { reminded: 1, told: 1 });
  assert.deepEqual(to(fresh()), ['admin', 'cfo', 'jish']);
  db.prepare('UPDATE stock_requests SET reminded_on=NULL WHERE id=?').run(r.id);
  assert.deepEqual(SQ.reminders(db, at(0)), { reminded: 1, told: 0 }, 'management is told once');
  // sent, not confirmed: the receiver is reminded
  const tid = SQ.actOnRequest(db, jish, r.id, { action: 'send' }).transfer_id;
  back('branch_transfers', tid, 'created_at', 1); fresh();
  assert.deepEqual(SQ.reminders(db, at(0)), { reminded: 1, told: 0 });
  let n = fresh();
  assert.deepEqual(to(n), ['awjam']);
  assert.match(n[0].title, /still not confirmed/);
  // received short, not settled: the sender is reminded
  BS.decideTransfer(db, awjam, tid, { action: 'receive', lines: [{ item_id: FF, received_quantity: 4 }] });
  back('branch_transfers', tid, 'decided_at', 3); fresh();
  assert.deepEqual(SQ.reminders(db, at(0)), { reminded: 1, told: 1 });
  n = fresh();
  assert.deepEqual(to(n), ['admin', 'cfo', 'jish']);
  BS.decideTransfer(db, jish, tid, { action: 'settle', lines: [{ item_id: FF, back_quantity: 1 }] });
  db.prepare('UPDATE branch_transfers SET reminded_on=NULL WHERE id=?').run(tid);
  assert.deepEqual(SQ.reminders(db, at(0)), { reminded: 0, told: 0 }, 'nothing left to remind');
});

test('the most a branch can have: last count, plus what came in, less what went out', () => {
  const { db, item, branch, jish, awjam, adm, mgr } = setup();
  const FF = item('W0001');
  BS.saveCount(db, jish, { date: S.addDays(T, -2), lines: [{ item_id: FF, quantity: 10 }] });
  stock(db, mgr, jish, FF, 20);
  BS.addWaste(db, jish, { date: T, item_id: FF, quantity: 2, reason: 'SPILLED' });
  assert.equal(SQ.mostHere(db, jish)[FF], 28);
  const r = SQ.askToSend(db, jish, { to_branch_id: branch('Awjam'), lines: [{ item_id: FF, quantity: 3 }] });
  SQ.actOnRequest(db, adm, r.id, { action: 'approve' });
  SQ.actOnRequest(db, jish, r.id, { action: 'send' });
  assert.equal(SQ.mostHere(db, jish)[FF], 25, 'on its way counts as gone');
  assert.equal(SQ.mostHere(db, awjam)[FF] ?? 0, 0, 'not the receiver\'s until confirmed');
  assert.throws(() => SQ.mostHere(db, adm), /branch/);
});
