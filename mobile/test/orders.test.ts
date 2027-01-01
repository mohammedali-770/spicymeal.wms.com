import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  badgeOf, dayAction, dayWord, fillFrom, lifecycle, nextMonth, openByDay, ordersQuery, ordersRoute, parseQty, prevMonth, readArrived, readDay, readReceive, readReview,
  returnShort, reviewEditable, reviewStart, sectionCar, sentAllOf, shortAnswers, shortByOrder, shortLabel, SHORT_PAID, showCars, startQty, stepQty, type DayPart, type Item, type Order, type OrderLine, type OrderRow,
} from '../src/lib/orders-core.ts';

const row = (id: number, date: string, status: OrderRow['status'], wh = 1, tooLate = 0): OrderRow => ({
  id, order_date: date, status, branch_id: 17, branch_name: 'Alsaif', branch_code: 'B17', warehouse_id: wh, source_name: wh === 1 ? 'Central Warehouse' : 'Factory',
  source_code: wh === 1 ? 'WH' : 'FAC', driver_name: null, line_count: 3, requested_total: 10, accepted_total: null, received_total: 0, discrepancies: 0, too_late: tooLate,
});
const item = (id: number, cat = 'Frozen'): Item => ({ id, item_code: 'W' + id, item_name: 'Item ' + id, item_name_ar: null, category: cat, unit: 'unit' });
const line = (id: number, req: number, acc: number | null, stock = 0, rec: number | null = null): OrderLine => ({
  item_id: id, item_code: 'W' + id, item_name: 'Item ' + id, item_name_ar: null, category: 'Frozen', unit: 'unit', reorder_level: 5,
  requested_quantity: req, accepted_quantity: acc, received_quantity: rec, stock,
});
const order = (status: Order['status'], lines: OrderLine[], extra: Partial<Order> = {}): Order => ({
  ...row(1, '2026-12-21', status), submitted_at: '2026-12-21T05:00:00Z', accepted_at: null, dispatched_at: null, delivered_at: null, received_at: null,
  reject_reason: null, dispatched_by_name: null, received_by_name: null, receiving_notes: null, sequence: null, version: 'v1', sections: [], lines,
  totals: { requested: 0, accepted: 0, received: 0 }, ...extra,
});

test('badge words follow the website, with receiving differences in red', () => {
  assert.deepEqual(badgeOf('SUBMITTED'), { phrase: 'Submitted', tone: 'info' });
  assert.deepEqual(badgeOf('RECEIVED', 2), { phrase: 'Received · {n} differences', vars: { n: 2 }, tone: 'bad' });
  assert.equal(badgeOf('RECEIVED', 1).phrase, 'Received · {n} difference');
  assert.equal(badgeOf(undefined).phrase, 'Not started');
});

test('open orders are grouped by day, warehouse first, and each day offers the right action', () => {
  const days = openByDay([row(3, '2026-12-23', 'DRAFT', 2), row(1, '2026-12-22', 'SUBMITTED'), row(2, '2026-12-23', 'SUBMITTED', 1)]);
  assert.deepEqual(days.map(([d, os]) => [d, os.map((o) => o.id)]), [['2026-12-22', [1]], ['2026-12-23', [2, 3]]]);
  assert.equal(dayAction(days[0][1]), 'edit');
  assert.equal(dayAction(days[1][1]), 'continue');
  assert.equal(dayAction([row(4, '2026-12-20', 'DRAFT', 1, 1)]), 'view');
  assert.deepEqual(dayWord('2026-12-21', '2026-12-21'), { phrase: 'Today', word: 'Today' });
  assert.equal(dayWord('2026-12-22', '2026-12-21', 'ar').word, 'غداً');
  assert.equal(dayWord('2026-12-24', '2026-12-21', 'ar').word, 'الخميس');
});

test('quantities are whole numbers; the stepper never goes below zero', () => {
  assert.equal(parseQty(''), 0);
  assert.equal(parseQty(' 12 '), 12);
  assert.ok(Number.isNaN(parseQty('1.5')));
  assert.ok(Number.isNaN(parseQty('-1')));
  assert.equal(stepQty('', 1), '1');
  assert.equal(stepQty('1', -1), '');
  assert.equal(stepQty('abc', 1), '1');
});

test('the day editor reads only editable parts, keeps sent quantities, and quick fill replaces them', () => {
  const wh: DayPart = { source: { id: 1, name: 'Central Warehouse', code: 'WH' }, editable: false, reason: 'waiting', order: null };
  const fac: DayPart = { source: { id: 2, name: 'Factory', code: 'FAC' }, editable: true, reason: null,
    order: { ...order('SUBMITTED', [line(20, 4, null)]), status: 'SUBMITTED' } };
  const lists = [[item(10)], [item(20), item(21, 'Chicken')]];
  const q = startQty([wh, fac]);
  assert.deepEqual(q, { 20: '4' });
  const r = readDay([wh, fac], lists, { ...q, 10: '9', 21: 'x' });
  assert.equal(r.bad, 1);
  assert.deepEqual(r.lines, [{ item_id: 20, quantity: 4, src: 2 }]);
  assert.deepEqual(r.per.map((x) => [x.source.code, x.n]), [['FAC', 1]]);
  assert.equal(sentAllOf([wh, fac]), true);
  const f = fillFrom([wh, fac], lists, [{ last: null, usual: null }, { last: { lines: [{ item_id: 21, quantity: 3 }] }, usual: null }], 'last', q);
  assert.deepEqual(f, { qty: { 20: '', 21: '3' }, n: 1 });
  assert.equal(fillFrom([wh, fac], lists, [{ last: null, usual: null }, { last: null, usual: null }], 'usual', q), null);
});

test('receiving starts at what was sent and lists the differences', () => {
  const ls = [line(1, 5, 5), line(2, 3, 3)];
  assert.deepEqual(readReceive(ls, {}).diffs, []);
  const r = readReceive(ls, { 1: '4', 2: '' });
  assert.equal(r.bad, 1);
  assert.deepEqual(r.diffs.map((d) => [d.sent, d.got]), [[5, 4]]);
  assert.deepEqual(r.out[0], { item_id: 1, received_quantity: 4 });
});

test('manager review: first review starts at requested; revising counts only changes and gives back held stock', () => {
  const o = order('SUBMITTED', [line(1, 10, null, 8), line(2, 2, null, 20)]);
  assert.equal(reviewEditable(o, 'WAREHOUSE_MANAGER', o.order_date), true);
  assert.equal(reviewEditable(o, 'BRANCH', o.order_date), false);
  // a rejected order: the department can still accept it, starting from what was asked, until its day has passed
  const rej = order('REJECTED', [line(1, 10, null, 8)]);
  assert.equal(reviewEditable(rej, 'WAREHOUSE_MANAGER', rej.order_date), true);
  assert.equal(reviewEditable(rej, 'WAREHOUSE_MANAGER', '2999-01-01'), false);
  assert.deepEqual([reviewStart(rej), readReview(rej, { 1: '6' }).canSave], [{ 1: '10' }, true]);
  const v = reviewStart(o);
  assert.deepEqual(v, { 1: '10', 2: '2' });
  const r = readReview(o, v);
  assert.deepEqual([r.total, r.short, r.invalid, r.canSave], [12, 1, 0, true]);
  assert.equal(r.rows[0].after, -2);
  assert.equal(r.rows[1].reorder, false);
  const rev = order('ACCEPTED', [line(1, 10, 8, 0)]);
  const rv = readReview(rev, reviewStart(rev));
  assert.deepEqual([rv.rows[0].avail, rv.changed, rv.canSave], [8, 0, false]);
  const rv2 = readReview(rev, { 1: '6' });
  assert.deepEqual([rv2.changed, rv2.canSave, rv2.rows[0].after, rv2.rows[0].reorder], [1, true, 2, true]);
});

test('order steps and cars', () => {
  const o = order('DISPATCHED', [], { dispatched_by_name: 'Ali', dispatched_at: '2026-12-21T07:00:00Z', sections: [{ section: 'Frozen', driver_id: 1, driver_name: 'D1', loaded_at: 'x', delivered_at: null }] });
  assert.deepEqual(lifecycle(o).map((s) => s.phrase), ['Requested', 'Accepted', 'Loaded · {name}', 'Received']);
  assert.equal(showCars(o, 'BRANCH'), true);
  assert.equal(showCars(order('ACCEPTED', [], { sections: [{ section: 'Frozen', driver_id: null, driver_name: null, loaded_at: null, delivered_at: null }] }), 'BRANCH'), false);
  assert.deepEqual(sectionCar({ section: 'F', source_code: 'WH', source_name: 'W', branches: 3, unassigned: 1, driver_ids: [2], loaded: 0 }), { one: null, mixed: true, done: false });
  assert.deepEqual(sectionCar({ section: 'F', source_code: 'WH', source_name: 'W', branches: 2, unassigned: 0, driver_ids: [2], loaded: 2 }), { one: 2, mixed: false, done: true });
});

test('website links open the native screens with their parameters', () => {
  assert.deepEqual(ordersRoute('#/order', 'BRANCH'), { pathname: '/orders' });
  assert.deepEqual(ordersRoute('#/order/day/2026-12-22', 'BRANCH'), { pathname: '/orders/day', params: { date: '2026-12-22' } });
  assert.deepEqual(ordersRoute('#/order/new', 'BRANCH'), { pathname: '/orders/day', params: { isNew: '1' } });
  assert.deepEqual(ordersRoute('#/receive/12', 'BRANCH'), { pathname: '/orders/receive/[id]', params: { id: '12' } });
  assert.deepEqual(ordersRoute('#/orders/7', 'WAREHOUSE_MANAGER'), { pathname: '/orders/[id]', params: { id: '7' } });
  assert.deepEqual(ordersRoute('#/orders?status=RECEIVED&diff=1', 'WAREHOUSE_MANAGER'), { pathname: '/orders/list', params: { status: 'RECEIVED', diff: '1' } });
  assert.deepEqual(ordersRoute('#/picking', 'WAREHOUSE_MANAGER'), { pathname: '/orders/picking', params: {} });
  assert.equal(ordersRoute('#/picking', 'BRANCH'), null);
  assert.equal(ordersRoute('#/orders', 'ACCOUNTANT'), null);
  assert.equal(ordersRoute('#/inventory', 'WAREHOUSE_MANAGER'), null);
  assert.equal(ordersQuery({ date: 'all', status: 'SUBMITTED' }), '?status=SUBMITTED');
});

test('short deliveries: grouped per order, only the answered items are sent', () => {
  const r = (order_id: number, item_id: number, extra: object = {}) => ({ id: item_id, order_id, order_date: '2026-12-24', item_id, item_code: 'W' + item_id, item_name: 'Item ' + item_id, item_name_ar: null, unit: 'unit', sent: 10, received: 8, reason: null, note: null, reported_at: '2026-12-24T10:00:00Z', decided_at: null, decided_by_name: null, branch_name: 'Alsaif', receiving_notes: null, driver_name: 'Driver 1', ...extra });
  const g = shortByOrder([r(5, 1), r(7, 2, { branch_name: 'Jish' }), r(5, 3)]);
  assert.deepEqual(g.map((x) => [x.order_id, x.branch_name, x.items.map((i) => i.item_id)]), [[5, 'Alsaif', [1, 3]], [7, 'Jish', [2]]]);
  assert.deepEqual(shortAnswers(g[0].items, { 1: 'DRIVER' }, { 1: ' fell off ', 3: 'ignored' }), [{ item_id: 1, reason: 'DRIVER', note: 'fell off' }]);
});

test('short deliveries: a missing reason is named, and who pays has words', () => {
  assert.deepEqual([shortLabel('DRIVER'), shortLabel('NONE'), shortLabel(null)], ['Driver', 'No reason yet', 'No reason yet']);
  assert.deepEqual(SHORT_PAID, { DEPARTMENT: 'Warehouse or factory pays', BRANCH: 'Branch pays' });
});

test('a return: what arrived is read from the sheet, empty means nothing, wrong entries are counted; months step back and forward', () => {
  const lines = [{ item_id: 1, item_code: 'W1', item_name: 'A', item_name_ar: null, unit: 'unit', quantity: 4, received_quantity: null }, { item_id: 2, item_code: 'W2', item_name: 'B', item_name_ar: null, unit: 'unit', quantity: 2, received_quantity: null }];
  assert.deepEqual(readArrived(lines, { q1: '3' }), { received: [{ item_id: 1, quantity: 3 }, { item_id: 2, quantity: 2 }], bad: 0, units: 5 });
  assert.deepEqual(readArrived(lines, { q1: '', q2: 'x' }), { received: [{ item_id: 1, quantity: 0 }, { item_id: 2, quantity: 0 }], bad: 1, units: 0 });
  assert.equal(returnShort({ ...lines[0], received_quantity: 3 }), true);
  assert.equal(returnShort({ ...lines[0], received_quantity: 4 }), false);
  assert.deepEqual([prevMonth('2027-01'), nextMonth('2026-12'), prevMonth('2026-06'), nextMonth('2026-06')], ['2026-12', '2027-01', '2026-05', '2026-07']);
});

test('short deliveries, returns and the urgent order open natively for the right roles', () => {
  assert.deepEqual(ordersRoute('#/short-deliveries', 'WAREHOUSE_MANAGER'), { pathname: '/orders/short' });
  assert.deepEqual(ordersRoute('#/returns', 'WAREHOUSE_MANAGER'), { pathname: '/orders/returns' });
  assert.deepEqual(ordersRoute('#/order/urgent', 'BRANCH'), { pathname: '/orders/urgent' });
  assert.equal(ordersRoute('#/short-deliveries', 'BRANCH'), null);
  assert.equal(ordersRoute('#/order/urgent', 'WAREHOUSE_MANAGER'), null);
});
