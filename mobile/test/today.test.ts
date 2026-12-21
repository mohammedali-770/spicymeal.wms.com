// My Day: the branch's to-do, the manager's tiles, today's calendar and where a notification opens.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { branchTodos, greeting, managerTiles, noticeTarget, ORDER_STATUS, riyadhHour, roleHome, todayItems, type BranchHome, type ManagerHome } from '../src/lib/today-core.ts';
import { hasArabic } from '../src/lib/i18n.ts';
import type { CalItem } from '../src/lib/calendar-core.ts';

const order = (o: object) => ({ id: 7, status: 'SUBMITTED', lines: [1, 2, 3], totals: { requested: 30, accepted: 0 }, ...o });
const bh = (orders: BranchHome['today_orders'], to_receive: BranchHome['to_receive'] = []): BranchHome =>
  ({ today: '2026-12-21', branch: { branch_code: 'B1', branch_name: 'Olaya' }, today_orders: orders, last_accepted: null, to_receive });
const WH = { id: 1, name: 'Main warehouse', code: 'WH' }, FAC = { id: 2, name: 'Factory', code: 'FAC' };

test('which roles get their overview inside My Day', () => {
  assert.equal(roleHome('BRANCH'), 'branch');
  assert.equal(roleHome('WAREHOUSE_MANAGER'), 'manager');
  assert.equal(roleHome('ADMIN'), null);
  assert.equal(roleHome(undefined), null);
});

test('the greeting follows the hour in Riyadh', () => {
  assert.equal(greeting(7), 'Good morning');
  assert.equal(greeting(13), 'Good afternoon');
  assert.equal(greeting(20), 'Good evening');
  assert.equal(riyadhHour(new Date('2026-12-21T22:30:00Z')), 1);
});

test('a branch: deliveries to receive come first, then each source of today\'s order', () => {
  const todos = branchTodos(bh([{ source: WH, order: null }, { source: FAC, order: order({ status: 'DRAFT' }) }], [{ id: 9, order_date: '2026-12-20', source_name: 'Factory', source_code: 'FAC' }]));
  assert.deepEqual(todos.map((x) => [x.phrase, x.href]), [
    ['{src} delivery on the way', '#/receive/9'],
    ["{src}: today's order not started", '#/order/day/2026-12-21'],
    ['{src}: draft with {n} items, not sent yet', '#/order/day/2026-12-21'],
  ]);
  assert.equal(todos[0].vars?.src, 'Factory');
  assert.equal(todos[1].vars?.src, 'Warehouse');
  const none = branchTodos(bh([{ source: WH, order: null }]));
  assert.equal(none[0].href, '#/order/new', 'no order yet today: start a new one');
  const late = branchTodos(bh([{ source: WH, order: order({ status: 'DRAFT', too_late: true }) }]));
  assert.equal(late[0].tone, 'bad');
  const sent = branchTodos(bh([{ source: WH, order: order({ status: 'ACCEPTED' }) }]));
  assert.deepEqual([sent[0].href, sent[0].tone, sent[0].vars?.n], ['#/orders/7', 'ok', 3]);
});

test('a manager: tiles needing action come first and are hot only when not zero', () => {
  const counts = { submitted_today: 4, waiting_approval: 2, accepted_today: 1, waiting_assignment: 0, waiting_dispatch: 0, waiting_receiving: 3, receiving_differences: 0, branches_not_submitted: 5, to_reorder: 1, expiring: 0 };
  const tiles = managerTiles({ today: '2026-12-21', source: WH, counts, alerts: [] } as ManagerHome);
  assert.equal(tiles.length, 10);
  assert.deepEqual(tiles[0], { key: 'waiting_approval', value: 2, phrase: 'Waiting for approval', href: '#/orders?status=SUBMITTED', hot: true });
  assert.equal(tiles.find((x) => x.key === 'waiting_assignment')?.hot, false);
  assert.equal(tiles.find((x) => x.key === 'branches_not_submitted')?.hot, false, 'counts that are only information are never hot');
});

test('today\'s calendar: all-day first, then by time, finished deadlines last', () => {
  const it = (title: string, start: string, o: Partial<CalItem> = {}): CalItem => ({ title, start, end: start, all_day: false, color: null, mine: true, ...o });
  const out = todayItems([
    it('late meeting', '2026-12-21T15:00'), it('done request', '2026-12-21', { all_day: true, done: true }),
    it('holiday', '2026-12-21', { all_day: true }), it('early', '2026-12-21T08:00'), it('tomorrow', '2026-12-22T08:00'),
    it('three days', '2026-12-20', { all_day: true, end: '2026-12-22' }),
  ], '2026-12-21');
  assert.deepEqual(out.map((i) => i.title), ['three days', 'holiday', 'early', 'late meeting', 'done request']);
});

test('a notification opens the conversation, the calendar entry or the website screen', () => {
  assert.deepEqual(noticeTarget({ link: '#/inbox/4', thread_id: 4, event_id: null }), { native: 'inbox', id: 4 });
  assert.deepEqual(noticeTarget({ link: '#/calendar?day=2026-12-21&open=8', thread_id: null, event_id: 8 }), { native: 'calendar', id: 8 });
  assert.deepEqual(noticeTarget({ link: '#/inbox/12', thread_id: null, event_id: null }), { native: 'inbox', id: 12 });
  assert.deepEqual(noticeTarget({ link: '#/orders/3', thread_id: null, event_id: null }), { web: '#/orders/3' });
  assert.equal(noticeTarget({ link: '#/home', thread_id: null, event_id: null }), null);
  assert.equal(noticeTarget({ link: null, thread_id: null, event_id: null }), null);
});

test('every My Day word has Arabic', () => {
  const words = [
    ...Object.values(ORDER_STATUS).map(([w]) => w),
    ...branchTodos(bh([{ source: WH, order: null }, { source: FAC, order: order({ status: 'DRAFT' }) }, { source: WH, order: order({ status: 'DRAFT', too_late: true }) }, { source: WH, order: order({ status: 'REJECTED' }) }, { source: WH, order: order({}) }], [{ id: 1, order_date: '2026-12-21', source_name: 'x', source_code: 'WH' }])).flatMap((x) => [x.phrase, x.action ?? 'Open']),
    ...managerTiles({ today: '2026-12-21', source: WH, counts: {} as ManagerHome['counts'], alerts: [] }).map((x) => x.phrase),
    'Unread conversations', 'Requests waiting for you', 'To do today', 'Open my overview', 'Nothing on your calendar today.', 'Notifications', 'Mark all read', 'You are all caught up.', 'My Day', 'Factory', 'Warehouse',
  ];
  for (const w of words) assert.ok(hasArabic(w), w);
});
