'use strict';
// Call Centre: calls from the phone system, missed calls, the caller's screen, phone orders and the branch's answers.
// All numbers, names and items are made up.
process.env.CUSTOMER_KEY_SECRET = process.env.CUSTOMER_KEY_SECRET || 'TEST-secret';
process.env.CRM_PHONE_ENC_KEY = process.env.CRM_PHONE_ENC_KEY || '22'.repeat(32);
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { openDb } = require('../src/db');
const S = require('../src/services');
const AD = require('../src/admin');
const PM = require('../src/posmenu');
const C = require('../src/crmcore');
const CC = require('../src/calls');

const PHONE = '0551234560', OTHER = '0557654320';
const ENV = { YEASTAR_WEBHOOK_SECRET: 'TEST-hook' };
const status = (fn) => { try { fn(); return 200; } catch (e) { return e.status || String(e.message); } };
const uuid = () => crypto.randomUUID();
const riyadh = (ms) => new Date(ms + 3 * 3600e3).toISOString().slice(0, 19).replace('T', ' ');

function setup() {
  const { db } = openDb(':memory:');
  const user = (email) => db.prepare('SELECT * FROM users WHERE email=?').get(email);
  const admin = user('admin');
  AD.addUser(db, admin, { name: 'TEST Agent', username: 'test.agent', role: 'CALL_CENTER' });
  const [b1, b2] = db.prepare("SELECT b.id, b.branch_name, u.email FROM branches b JOIN users u ON u.branch_id=b.id AND u.role='BRANCH' ORDER BY b.id").all();
  const menu = db.prepare('INSERT INTO lw_menu_items (menu_item_id, name_en, name_ar, category_en, prices, seen_at) VALUES (?,?,?,?,?,?)');
  menu.run('TEST-BURGER', 'TEST Burger', 'TEST برجر', 'TEST', JSON.stringify([{ price_id: 'S', size: 'Small', price: 20 }, { price_id: 'L', size: 'Large', price: 30 }]), '2026-12-19T01:00:00Z');
  menu.run('TEST-TEA', 'TEST Tea', null, 'TEST', JSON.stringify([{ price_id: 'T', size: null, price: 4 }]), '2026-12-19T01:00:00Z');
  PM.saveGroup(db, admin, { name_en: 'TEST Extras', min_pick: 0, max_pick: 1, addons: [{ name_en: 'Cheese', price_h: 200 }, { name_en: 'Patty', price_h: 500 }], items: ['TEST-BURGER'] });
  const send = (body, secret = ENV.YEASTAR_WEBHOOK_SECRET) => { const raw = Buffer.from(JSON.stringify(body)); return CC.receive(db, raw, crypto.createHmac('sha256', secret).update(raw).digest('base64'), ENV); };
  return { db, admin, cfo: user('cfo'), agent: user('test.agent'), br1: user(b1.email), br2: user(b2.email), b1, b2, send, adds: CC.menu(db, admin).addon_groups[0].addons };
}
const told = (db, u) => db.prepare('SELECT title FROM notifications WHERE user_id=? ORDER BY id').all(u.id).map((n) => n.title);
const call = (db, id) => db.prepare('SELECT * FROM cc_calls WHERE pbx_id=?').get(id);
const ring = (id, from = PHONE, status = 'RING', ext = '101') => ({ type: 30011, sn: 'TEST', msg: JSON.stringify({ call_id: id, members: [{ inbound: { from, to: '920000000', trunk_name: 'TEST', member_status: 'ANSWER' } }, { extension: { number: ext, member_status: status } }] }) });
const end = (id, o = {}) => ({ type: 30012, sn: 'TEST', msg: JSON.stringify({ call_id: id, time_start: riyadh(Date.now() - 90e3), call_from: PHONE, call_to: '101', call_duration: 80, talk_duration: 60, status: 'ANSWERED', type: 'Inbound', ...o }) });
const order = (c, o = {}) => ({ uuid: uuid(), phone: PHONE, name: 'TEST Customer', kind: 'PICKUP', branch_id: c.b1.id, lines: [{ menu_item_id: 'TEST-BURGER', price_id: 'L', qty: 2, addon_ids: [c.adds[0].id] }, { menu_item_id: 'TEST-TEA', qty: 1 }], ...o });

test('calls: only what the phone system signed is read, and a call goes from ringing to taken to ended', () => {
  const c = setup(), raw = Buffer.from('{"event":"test"}');
  assert.equal(status(() => CC.receive(c.db, raw, 'x', ENV)), 403);
  assert.equal(status(() => CC.receive(c.db, raw, 'x', {})), 403, 'no secret on the server: nothing is taken');
  assert.equal(status(() => c.send({ event: 'test' }, 'wrong')), 403);
  assert.deepEqual(c.send({ event: 'test' }), { ok: true, calls: 0 });
  CC.saveExtension(c.db, c.admin, null, { ext: '101', name: 'TEST desk', user_id: c.agent.id });
  c.send(ring('A'));
  let n = CC.live(c.db, c.agent);
  assert.deepEqual(n.calls.map((x) => [x.state, x.phone, x.mine]), [['RINGING', PHONE, true]], 'the menu answered the caller, but none of our phones did yet');
  c.send(ring('A', PHONE, 'ANSWER'));
  assert.equal(CC.live(c.db, c.agent).calls[0].state, 'TALKING');
  c.send(end('A'));
  c.send(ring('A', PHONE, 'RING'));   // late: the call has ended
  const a = call(c.db, 'A');
  assert.deepEqual([a.state, a.talk_s, a.user_id, a.back_state], ['ANSWERED', 60, c.agent.id, null]);
  assert.equal(CC.live(c.db, c.agent).calls.length, 0);
  assert.ok(!a.phone_enc.includes('551234560') && a.customer_key === C.phoneHash(C.keysFromEnv(), '+966551234560'), 'kept under the shared key, encrypted');
  // a call between two extensions, and one only half reported, are left out
  c.send({ type: 30011, msg: { call_id: 'X', members: [{ extension: { number: '101', member_status: 'RING' } }, { extension: { number: '102', member_status: 'RING' } }] } });
  c.send(end('Y', { type: 'Internal' }));
  assert.equal(call(c.db, 'X') || call(c.db, 'Y'), undefined);
});

test('calls: a call reported by several phones is answered if one of them took it', () => {
  const c = setup();
  c.send(end('A', { status: 'NO ANSWER', talk_duration: 0 }));
  assert.deepEqual([call(c.db, 'A').state, call(c.db, 'A').back_state], ['MISSED', 'OPEN']);
  c.send(end('A', { call_to: '102' }));
  c.send(end('A', { call_to: '103', status: 'NO ANSWER', talk_duration: 0 }));
  assert.deepEqual([call(c.db, 'A').state, call(c.db, 'A').back_state, call(c.db, 'A').talk_s], ['ANSWERED', null, 60]);
});

test('missed calls: one row per caller, settled by ringing back, by hand or by the next conversation', () => {
  const c = setup(), miss = (id, from) => c.send(end(id, { status: 'NO ANSWER', talk_duration: 0, call_from: from }));
  miss('A', PHONE); miss('B', PHONE); miss('C', OTHER); miss('D', 'Anonymous');
  let m = CC.missed(c.db, c.agent);
  assert.deepEqual(m.people.map((p) => [p.phone, p.times]), [[PHONE, 2], [OTHER, 1]], 'who has waited longest comes first');
  assert.equal(m.hidden_week, 1, 'a hidden number cannot be rung back, but it is counted');
  assert.equal(status(() => CC.ringBack(c.db, c.agent, m.people[0].id, { result: 'SKIPPED' })), 400, 'leaving a caller needs a reason');
  const other = m.people.find((p) => p.phone === OTHER);
  CC.ringBack(c.db, c.agent, other.id, { result: 'SKIPPED', note: 'TEST wrong number' });
  assert.equal(status(() => CC.ringBack(c.db, c.agent, other.id, {})), 409);
  c.send(end('E', { type: 'Outbound', call_from: '101', call_to: `9${PHONE}` }));   // rung back through the phone system
  m = CC.missed(c.db, c.agent);
  assert.equal(m.people.length, 0);
  assert.equal(m.done.length, 3);
  // written down by hand
  CC.addCall(c.db, c.agent, { phone: OTHER, answered: false });
  assert.equal(CC.missed(c.db, c.agent).people.length, 1);
  CC.addCall(c.db, c.agent, { phone: '+966 55 765 4320', note: 'TEST asked for the hours' });
  assert.equal(CC.missed(c.db, c.agent).people.length, 0);
  assert.equal(status(() => CC.addCall(c.db, c.agent, { phone: '12' })), 400);
});

test('numbers: written many ways, kept one way', () => {
  const { readNumber, show } = CC.internal;
  for (const raw of [PHONE, '551234560', '+966 55 123 4560', '00966551234560', '9660551234560', '٠٥٥١٢٣٤٥٦٠', `TEST<${PHONE}>`, `9${PHONE}`]) assert.equal(show(readNumber(raw)), PHONE, raw);
  assert.equal(show(readNumber('0112345678')), '0112345678');
  assert.equal(readNumber('+44 7700 900123'), '+447700900123');
  assert.equal(readNumber('920001234'), '920001234');
  for (const raw of ['', null, 'Anonymous', '101']) assert.equal(readNumber(raw), null);
});

test('phone orders: priced from the menu, sent to the branch once, typed into its till', () => {
  const c = setup();
  CC.saveSettings(c.db, c.admin, { delivery_fee: '10' });
  const body = order(c, { kind: 'DELIVERY', address: 'TEST street 1', lines: [{ menu_item_id: 'TEST-BURGER', price_id: 'L', qty: 2, unit_h: 1, addon_ids: [c.adds[0].id] }, { menu_item_id: 'TEST-TEA', qty: 1 }] });
  const o = CC.takeOrder(c.db, c.agent, body);
  const unit = 3450 + c.adds[0].price_h;
  assert.deepEqual([o.items_h, o.delivery_h, o.total_h, o.status], [2 * unit + 460, 1000, 2 * unit + 1460, 'NEW'], 'the screen’s own price is not taken');
  assert.equal(CC.takeOrder(c.db, c.agent, body).id, o.id, 'sent twice, saved once');
  assert.equal(told(c.db, c.br1).filter((t) => t.includes('phone order')).length, 1);
  assert.equal(CC.branchOrders(c.db, c.br2).orders.length, 0);
  { const k = process.env.CUSTOMER_KEY_SECRET; delete process.env.CUSTOMER_KEY_SECRET; try { assert.equal(CC.branchOrders(c.db, c.br2).reason, 'NOT_CONFIGURED', 'the branch is told why the list is empty'); } finally { process.env.CUSTOMER_KEY_SECRET = k; } }
  const seen = CC.branchOrders(c.db, c.br1).orders[0];
  assert.deepEqual([seen.phone, seen.address, seen.lines.length], [PHONE, 'TEST street 1', 2]);
  assert.equal(status(() => CC.inTill(c.db, c.br2, o.id, {})), 404);
  CC.inTill(c.db, c.br1, o.id, { till_no: '57' });
  assert.equal(status(() => CC.refuse(c.db, c.br1, o.id, { reason: 'x' })), 409);
  const who = CC.caller(c.db, c.agent, { phone: PHONE });
  assert.deepEqual([who.name, who.addresses, who.orders[0].till_no, who.orders[0].status], ['TEST Customer', ['TEST street 1'], '57', 'IN_TILL']);
  // the day after, the branch no longer reads the number or the address
  c.db.prepare('UPDATE cc_orders SET created_at=? WHERE id=?').run(new Date(Date.now() - 864e5 * 2).toISOString(), o.id);
  const later = CC.branchOrders(c.db, c.br1).orders[0];
  assert.deepEqual([later.phone, later.address], ['••••••• 560', null]);
  const log = c.db.prepare("SELECT details FROM audit_log WHERE entity='cc_orders'").all().map((a) => a.details).join(' ');
  assert.ok(log && !log.includes('551234560'), 'the number is never written in the change log');
});

test('phone orders: what cannot be ordered is refused', () => {
  const c = setup(), t = (o) => status(() => CC.takeOrder(c.db, c.agent, order(c, o)));
  assert.equal(t({ lines: [] }), 400);
  assert.equal(t({ lines: [{ menu_item_id: 'TEST-BURGER', qty: 1 }] }), 400, 'a size must be chosen');
  assert.equal(t({ lines: [{ menu_item_id: 'NO', qty: 1 }] }), 409);
  assert.equal(t({ lines: [{ menu_item_id: 'TEST-TEA', qty: 0 }] }), 400);
  assert.equal(t({ lines: [{ menu_item_id: 'TEST-BURGER', price_id: 'S', qty: 1, addon_ids: c.adds.map((a) => a.id) }] }), 400, 'at most one add-on');
  assert.equal(t({ lines: [{ menu_item_id: 'TEST-TEA', qty: 1, addon_ids: [c.adds[0].id] }] }), 409);
  assert.equal(t({ kind: 'DELIVERY' }), 400, 'a delivery needs an address');
  assert.equal(t({ wanted_for: '2020-01-01T10:00' }), 400);
  assert.equal(t({ branch_id: 99999 }), 400);
  assert.equal(c.db.prepare('SELECT COUNT(*) n FROM cc_orders').get().n, 0);
});

test('phone orders: a branch that cannot make it, another branch, a cancelled order, and one nobody answers', async () => {
  const c = setup(), o = CC.takeOrder(c.db, c.agent, order(c));
  assert.equal(status(() => CC.refuse(c.db, c.br1, o.id, {})), 400, 'a reason is needed');
  CC.refuse(c.db, c.br1, o.id, { reason: 'TEST no buns' });
  assert.ok(told(c.db, c.agent).some((x) => x.includes('cannot make')));
  assert.equal(CC.live(c.db, c.agent).orders[0].reason, 'TEST no buns');
  assert.equal(CC.moveOrder(c.db, c.agent, o.id, { branch_id: c.b1.id }).status, 'NEW', 'a branch that refused can be asked again');
  assert.equal(status(() => CC.moveOrder(c.db, c.agent, o.id, { branch_id: c.b1.id })), 400, 'it already has the order');
  assert.equal(CC.moveOrder(c.db, c.agent, o.id, { branch_id: c.b2.id }).status, 'NEW');
  assert.equal(CC.branchOrders(c.db, c.br1).orders.length, 0);
  c.db.prepare('UPDATE cc_orders SET sent_at=? WHERE id=?').run(new Date(Date.now() - 6 * 60e3).toISOString(), o.id);
  assert.equal(CC.minute(c.db), 1);
  assert.equal(CC.minute(c.db), 0, 'reminded once');
  assert.ok(told(c.db, c.br2).some((x) => x.includes('waiting for you')));
  CC.inTill(c.db, c.br2, o.id, { till_no: '9' });
  CC.cancelOrder(c.db, c.agent, o.id, { reason: 'TEST changed their mind' });
  assert.ok(told(c.db, c.br2).some((x) => x.includes('was cancelled')));
  assert.equal(status(() => CC.cancelOrder(c.db, c.agent, o.id, { reason: 'again' })), 409);
  // the refusal stays with the branch that refused, though the order went on and was cancelled
  const x = CC.results(c.db, c.cfo, {}), b = (n) => x.branches.find((y) => y.branch_name === n);
  assert.deepEqual([x.totals.refused, x.totals.cancelled, b(c.b1.branch_name).refused, b(c.b2.branch_name).refused], [1, 1, 1, 0]);
  assert.ok(b(c.b1.branch_name).answer_min != null && b(c.b2.branch_name).answer_min >= 5);
});

test('a call the phone system sent: it is mine on every phone it rings, and what it was about is written on it', () => {
  const c = setup();
  CC.saveExtension(c.db, c.admin, null, { ext: '102', name: 'TEST desk', user_id: c.agent.id });
  const m = JSON.parse(ring('A').msg); m.members.push({ extension: { number: '102', member_status: 'RING' } });
  c.send({ type: 30011, sn: 'TEST', msg: JSON.stringify(m) });
  assert.equal(CC.live(c.db, c.agent).calls[0].mine, true, 'it rings on the second phone too');
  assert.equal(CC.live(c.db, c.admin).calls[0].mine, false);
  const id = call(c.db, 'A').id;
  assert.equal(CC.caller(c.db, c.agent, { call_id: id }).note_on_call, true);
  CC.noteCall(c.db, c.agent, id, { note: 'TEST asked for the hours' });
  c.send(end('A'));
  assert.equal(CC.caller(c.db, c.agent, { call_id: id }).call_note, 'TEST asked for the hours');
  assert.equal(CC.results(c.db, c.cfo, {}).totals.incoming, 1, 'counted once');
  c.send(end('B', { status: 'NO ANSWER', talk_duration: 0, call_from: OTHER }));
  assert.equal(CC.caller(c.db, c.agent, { call_id: call(c.db, 'B').id }).note_on_call, false, 'after a missed call the conversation is another call');
  assert.equal(status(() => CC.noteCall(c.db, c.agent, 9999, { note: 'x' })), 404);
  assert.equal(status(() => CC.noteCall(c.db, c.cfo, id, { note: 'x' })), 403);
});

test('calls: one that never got an end is closed after a while', () => {
  const c = setup();
  c.send(ring('A')); c.send(ring('B', OTHER, 'ANSWER'));
  c.db.prepare("UPDATE cc_calls SET started_at=? WHERE pbx_id='A'").run(new Date(Date.now() - 20 * 60e3).toISOString());
  c.db.prepare("UPDATE cc_calls SET started_at=? WHERE pbx_id='B'").run(new Date(Date.now() - 200 * 60e3).toISOString());
  assert.equal(CC.minute(c.db), 2);
  assert.deepEqual([call(c.db, 'A').state, call(c.db, 'A').back_state, call(c.db, 'B').state], ['MISSED', 'OPEN', 'ANSWERED']);
});

test('the caller: their last till orders, except for a number many people order from', () => {
  const c = setup(), key = C.phoneHash(C.keysFromEnv(), '+966551234560');
  c.db.prepare(`INSERT INTO lw_orders (order_ref, lw_branch, created_utc, local_ts, cal_date, local_hour, weekday, biz_date, channel_group, channel, order_type_class, status, total_h, customer_key, origin, first_seen, updated_at)
    VALUES ('TEST-O1', 'TEST-BR', '2026-12-19T09:00:00.000Z', '2026-12-19 12:00:00', '2026-12-19', 12, 4, '2026-12-19', 'Till', 'Till', 'Pickup', 'PAID', 2500, ?, 'SYNC', '2026-12-19T09:00:00Z', '2026-12-19T09:00:00Z')`).run(key);
  c.db.prepare("INSERT INTO lw_order_items (order_ref, seq, menu_item_id, name, quantity_m) VALUES ('TEST-O1', 1, 'TEST-TEA', 'TEST Tea', 2000)").run();
  const x = CC.caller(c.db, c.agent, { phone: PHONE });
  assert.deepEqual([x.till[0].total_h, x.till[0].items], [2500, [{ name: 'TEST Tea', menu_item_id: 'TEST-TEA', qty: 2 }]]);
  c.db.prepare('INSERT INTO crm_shared (phone_hash, orders, active_days, decided_at) VALUES (?,?,?,?)').run(key, 900, 90, '2026-12-19T09:00:00Z');
  const y = CC.caller(c.db, c.agent, { phone: PHONE });
  assert.deepEqual([y.shared, y.till], [true, []]);
  CC.saveCaller(c.db, c.agent, { phone: PHONE, name: 'TEST Name', note: 'TEST no onions' });
  assert.equal(CC.caller(c.db, c.agent, { phone: PHONE }).note, 'TEST no onions');
  CC.takeOrder(c.db, c.agent, order(c, { kind: 'DELIVERY', address: 'TEST street 1' }));
  const z = CC.caller(c.db, c.agent, { phone: PHONE });
  assert.deepEqual([z.orders, z.addresses], [[], []], 'nor another customer’s phone orders and addresses');
});

test('who may do what, and the results without names or numbers', () => {
  const c = setup();
  CC.takeOrder(c.db, c.agent, order(c)); c.send(end('A')); c.send(end('B', { status: 'NO ANSWER', talk_duration: 0, call_from: OTHER }));
  for (const u of [c.cfo, c.br1]) for (const f of ['live', 'missed', 'callLog', 'orders', 'menu']) assert.equal(status(() => CC[f](c.db, u, {})), 403, `${u.role} ${f}`);
  assert.equal(status(() => CC.branchOrders(c.db, c.agent)), 403);
  assert.equal(status(() => CC.results(c.db, c.agent, {})), 403);
  assert.equal(status(() => CC.settings(c.db, c.agent)), 403);
  const r = CC.results(c.db, c.cfo, {});
  assert.deepEqual([r.totals.incoming, r.totals.answered, r.totals.missed, r.totals.still_open, r.totals.orders], [2, 1, 1, 1, 1]);
  assert.equal(r.people[0].orders, 1);
  assert.ok(!/TEST Customer|55123|55765/.test(JSON.stringify(r)));
  assert.equal(status(() => CC.results(c.db, c.cfo, { from: S.addDays(S.today(), -200), to: S.today() })), 400);
});

test('extensions: one person or one branch each, no number twice', () => {
  const c = setup();
  CC.saveExtension(c.db, c.admin, null, { ext: '101', name: 'TEST desk', user_id: c.agent.id });
  assert.equal(status(() => CC.saveExtension(c.db, c.admin, null, { ext: '101', name: 'again' })), 409);
  assert.equal(status(() => CC.saveExtension(c.db, c.admin, null, { ext: '102', name: 'x', user_id: c.agent.id, branch_id: c.b1.id })), 400);
  assert.equal(status(() => CC.saveExtension(c.db, c.admin, null, { ext: '102', name: 'x', user_id: c.br1.id })), 400);
  assert.equal(status(() => CC.saveExtension(c.db, c.agent, null, { ext: '102', name: 'x' })), 403);
  // a person who left stays on their extension until somebody changes it
  c.db.prepare('UPDATE users SET active=0 WHERE id=?').run(c.agent.id);
  const x = CC.settings(c.db, c.admin);
  assert.ok(x.users.some((u) => u.id === c.agent.id));
  assert.equal(CC.saveExtension(c.db, c.admin, x.extensions[0].id, { ext: '101', name: 'TEST new name', user_id: c.agent.id }).extensions[0].user_id, c.agent.id);
});

test('results: a ring-back is counted once per caller, and not when the customer rang again themselves', () => {
  const c = setup(), miss = (id, from) => c.send(end(id, { status: 'NO ANSWER', talk_duration: 0, call_from: from })), back = () => CC.results(c.db, c.cfo, {});
  CC.saveExtension(c.db, c.admin, null, { ext: '101', name: 'TEST desk', user_id: c.agent.id });
  miss('A', PHONE); miss('B', PHONE); miss('C', OTHER); miss('D', OTHER);
  assert.equal(back().totals.still_open, 2, 'two callers, four calls');
  c.send(end('E'));                                                                    // they rang a third time and were answered
  assert.deepEqual([call(c.db, 'A').back_state, call(c.db, 'B').back_state], ['SPOKE', 'SPOKE']);
  assert.deepEqual([back().totals.rung_back, back().people[0].rung_back, back().people[0].answered], [0, 0, 1]);
  c.send(end('F', { type: 'Outbound', call_from: '101', call_to: OTHER }));             // we rang them
  assert.deepEqual([call(c.db, 'C').back_state, back().totals.rung_back, back().people[0].rung_back, back().totals.still_open], ['DONE', 1, 1, 0]);
  CC.addCall(c.db, c.agent, { phone: PHONE });
  assert.equal(back().people[0].talk_min, 1, 'a call written by hand has no length, so it does not shorten the average');
});

test('calls: the menu alone does not answer a caller, and a typed number finds the call the phone system knows', () => {
  const c = setup();
  c.send({ type: 30011, sn: 'TEST', msg: { call_id: 'A', members: [{ inbound: { from: PHONE, to: '920000000', member_status: 'ANSWER' } }] } });
  c.send(end('A', { call_to: '6200', talk_duration: 20 }));
  assert.deepEqual([call(c.db, 'A').state, call(c.db, 'A').back_state], ['MISSED', 'OPEN']);
  c.send(ring('B', PHONE, 'ANSWER'));
  let w = CC.caller(c.db, c.agent, { phone: PHONE });
  assert.deepEqual([w.call_id, w.note_on_call], [call(c.db, 'B').id, true], 'the call going on now');
  c.send(end('B'));
  assert.equal(CC.caller(c.db, c.agent, { phone: PHONE }).call_id, call(c.db, 'B').id, 'or just ended');
  c.db.prepare('UPDATE cc_calls SET ended_at=?').run(new Date(Date.now() - 3600e3).toISOString());
  assert.equal(CC.caller(c.db, c.agent, { phone: PHONE }).call_id, null);
});

test('numbers: a foreign number is not taken for a Saudi one', () => {
  const read = CC.internal.readNumber;
  assert.deepEqual(['+60123456789', '+20502345678', '0020502345678', '+966551234560', '00966551234560', '90551234560', '0551234560'].map(read),
    ['+60123456789', '+20502345678', '+20502345678', '+966551234560', '+966551234560', '+966551234560', '+966551234560']);
});

test('a phone order: sent twice is one order, a changed one is not taken for it, and a stale screen moves nothing', () => {
  const c = setup(), body = order(c), a = CC.takeOrder(c.db, c.agent, body);
  assert.equal(CC.takeOrder(c.db, c.agent, body).id, a.id);
  const changed = { ...body, lines: [{ menu_item_id: 'TEST-TEA', qty: 5 }] };
  assert.equal(status(() => CC.takeOrder(c.db, c.agent, changed)), 409);
  assert.equal(status(() => CC.takeOrder(c.db, c.agent, { ...body, branch_id: c.b2.id })), 409);
  CC.cancelOrder(c.db, c.agent, a.id, { reason: 'TEST changed', sent_at: a.sent_at });
  const b = CC.takeOrder(c.db, c.agent, changed);
  assert.notEqual(b.id, a.id);
  // two people have the same refused order open; the second one is told
  CC.refuse(c.db, c.br1, b.id, { reason: 'TEST closed' });
  c.db.prepare('UPDATE cc_orders SET sent_at=? WHERE id=?').run('2026-12-19T09:00:00.000Z', b.id);
  const seen = '2026-12-19T09:00:00.000Z';
  assert.equal(CC.moveOrder(c.db, c.agent, b.id, { branch_id: c.b2.id, sent_at: seen }).status, 'NEW');
  assert.equal(status(() => CC.moveOrder(c.db, c.admin, b.id, { branch_id: c.b1.id, sent_at: seen })), 409);
  assert.equal(status(() => CC.cancelOrder(c.db, c.admin, b.id, { reason: 'x', sent_at: seen })), 409);
});

test('calls: an administrator viewing as the call centre or a branch sees masked numbers and no address', async () => {
  const { createServer } = require('../src/server');
  const { server, db } = createServer({ dbFile: ':memory:', timers: false });
  await new Promise((r) => server.listen(0, r));
  const base = `http://127.0.0.1:${server.address().port}`, json = { 'Content-Type': 'application/json' };
  const login = async (email) => (await (await fetch(`${base}/api/app/login`, { method: 'POST', headers: json, body: JSON.stringify({ email, password: '1234' }) })).json()).token;
  const go = async (token, method, p, body) => {
    const r = await fetch(base + p, { method, headers: { ...json, Authorization: `Bearer ${token}` }, body: method === 'GET' ? undefined : JSON.stringify(body || {}) });
    return { status: r.status, body: await r.json().catch(() => null) };
  };
  try {
    const one = (where) => db.prepare(`SELECT * FROM users WHERE ${where} LIMIT 1`).get();
    const admin = one("role='ADMIN'"), branch = one("role='BRANCH' AND active=1");
    AD.addUser(db, admin, { name: 'TEST Agent', username: 'test.agent', role: 'CALL_CENTER' });
    const agent = one("email='test.agent'");
    db.prepare("INSERT INTO lw_menu_items (menu_item_id, name_en, category_en, prices, seen_at) VALUES ('TEST-TEA','TEST Tea','TEST',?, '2026-12-19T01:00:00Z')").run(JSON.stringify([{ price_id: 'T', size: null, price: 4 }]));
    CC.addCall(db, agent, { phone: OTHER, direction: 'IN', answered: false });
    CC.takeOrder(db, agent, { uuid: uuid(), phone: PHONE, name: 'TEST Customer', kind: 'DELIVERY', address: 'TEST street 9', branch_id: branch.branch_id, delivery_fee: 0, lines: [{ menu_item_id: 'TEST-TEA', price_id: 'T', qty: 1, addon_ids: [] }] });
    const t = await login('admin'), CENTRE = ['/api/calls/now', '/api/calls/missed', '/api/calls/log', '/api/phone-orders'];
    const full = (await Promise.all(CENTRE.map((p) => go(t, 'GET', p)))).map((r) => JSON.stringify(r.body)).join(' ');
    assert.ok(full.includes(PHONE) && full.includes(OTHER) && full.includes('TEST street 9'), 'the administrator reads them in their own pages');
    for (const [who, paths] of [[agent, CENTRE], [branch, ['/api/phone-orders/branch']]]) {
      assert.equal((await go(t, 'POST', '/api/view-as', { user_id: who.id })).status, 200);
      let all = '';
      for (const p of paths) {
        const r = await go(t, 'GET', p), text = JSON.stringify(r.body);
        assert.equal(r.status, 200, `${p} ${text}`);
        assert.ok(!text.includes(PHONE.slice(1)) && !text.includes(OTHER.slice(1)) && !text.includes('TEST street 9'), `${p} shows a customer's number or address`);
        all += text;
      }
      assert.ok(all.includes(`••••••• ${PHONE.slice(-3)}`));
      assert.equal((await go(t, 'POST', '/api/callers/find', { phone: PHONE })).status, 403, 'finding a caller is refused');
      await go(t, 'POST', '/api/view-as/stop');
    }
  } finally { server.close(); }
});
