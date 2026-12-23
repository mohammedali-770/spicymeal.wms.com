// Runs with Node's own test runner: npm test (no phone needed). Covers the parts that decide what the driver sees.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyPending, enqueue, isStopRoute, flush, type QueuedAction, type Store } from '../src/lib/queue.ts';
import { hasArabic, translate } from '../src/lib/i18n.ts';
import { fmtDate } from '../src/lib/format.ts';

const memStore = (list: QueuedAction[] = []): Store & { list: QueuedAction[] } => {
  const s = { list, async get() { return s.list; }, async set(l: QueuedAction[]) { s.list = l; } };
  return s;
};
const err = (status: number, message = 'x') => Object.assign(new Error(message), { status });

test('queue: actions wait in order and are sent oldest first', async () => {
  const store = memStore();
  await enqueue(store, { method: 'POST', path: '/api/driver/pickup', body: { source: 1, date: '2026-12-19' }, label: 'Loaded' });
  await enqueue(store, { method: 'POST', path: '/api/driver/orders/7/delivered', body: {}, label: 'Delivered' });
  const seen: string[] = [];
  const r = await flush(store, async (a) => { seen.push(a.path); });
  assert.deepEqual(seen, ['/api/driver/pickup', '/api/driver/orders/7/delivered']);
  assert.equal(r.sent.length, 2);
  assert.equal(store.list.length, 0);
});

test('queue: still offline keeps that action and everything after it', async () => {
  const store = memStore();
  await enqueue(store, { method: 'POST', path: '/a', body: {}, label: 'a' });
  await enqueue(store, { method: 'POST', path: '/b', body: {}, label: 'b' });
  const r = await flush(store, async () => { throw err(0); });
  assert.equal(r.left, 2);
  assert.deepEqual(store.list.map((a) => a.path), ['/a', '/b']);
  const r2 = await flush(store, async (a) => { if (a.path === '/b') throw err(503); });
  assert.equal(r2.sent.length, 1);
  assert.deepEqual(store.list.map((a) => a.path), ['/b'], 'a server error is tried again later');
});

test('queue: a resend the server already has (409) counts as sent; other refusals are reported and dropped', async () => {
  const store = memStore();
  await enqueue(store, { method: 'POST', path: '/api/driver/orders/7/delivered', body: {}, label: 'Delivered' });
  await enqueue(store, { method: 'POST', path: '/api/driver/tasks/3/done', body: {}, label: 'Task' });
  const r = await flush(store, async (a) => {
    if (a.path.includes('delivered')) throw err(409, 'Already marked delivered');
    throw err(404, 'Task not found');
  });
  assert.equal(r.sent.length, 1);
  assert.equal(r.refused.length, 1);
  assert.equal(r.refused[0].message, 'Task not found');
  assert.equal(store.list.length, 0);
});

test('queue: a conflict that is not "already done" is reported, not counted as sent', async () => {
  const store = memStore();
  await enqueue(store, { method: 'POST', path: '/api/driver/tasks/3/done', body: {}, label: 'Task' });
  await enqueue(store, { method: 'POST', path: '/api/driver/orders/8/delivered', body: {}, label: 'Delivered' });
  const r = await flush(store, async (a) => {
    throw err(409, a.path.includes('tasks') ? 'Task is already cancelled' : 'Load this order at the pickup first');
  });
  assert.equal(r.sent.length, 0);
  assert.deepEqual(r.refused.map((x) => x.message), ['Task is already cancelled', 'Load this order at the pickup first']);
});

test('queue: an action saved while sending is kept, not lost', async () => {
  const store = memStore();
  await enqueue(store, { method: 'POST', path: '/a', body: {}, label: 'a' });
  let release!: () => void;
  const gate = new Promise<void>((r) => { release = r; });
  const flushing = flush(store, async () => { await gate; });
  await enqueue(store, { method: 'POST', path: '/b', body: {}, label: 'b' });
  release();
  const r = await flushing;
  assert.equal(r.sent.length, 1);
  assert.deepEqual(store.list.map((x) => x.path), ['/b']);
  assert.equal(r.left, 1);
});

test('waiting actions are shown as already done on the saved route (stops by branch, with sections)', () => {
  const part = (order_id: number, warehouse_id: number, stage: 'TO_LOAD' | 'ON_THE_WAY' | 'DELIVERED') => ({ order_id, warehouse_id, order_date: '2026-12-19', stage });
  const route = {
    pickups: [{ warehouse_id: 1, order_date: '2026-12-19' }, { warehouse_id: 2, order_date: '2026-12-19' }],
    stops: [
      { branch_id: 16, order_date: '2026-12-19', order_ids: [7, 70], stage: 'TO_LOAD' as const, delivered_at: null, parts: [part(7, 1, 'TO_LOAD'), part(70, 2, 'ON_THE_WAY')] },
      { branch_id: 17, order_date: '2026-12-19', order_ids: [8], stage: 'TO_LOAD' as const, delivered_at: null, parts: [part(8, 1, 'TO_LOAD')] },
      { branch_id: 18, order_date: '2026-12-19', order_ids: [9], stage: 'TO_LOAD' as const, delivered_at: null, parts: [part(9, 2, 'TO_LOAD')] },
    ],
  };
  const at = '2026-12-19T09:30:00.000Z';
  const r = applyPending(route, [
    { id: '1', method: 'POST', path: '/api/driver/pickup', body: { source: 1, date: '2026-12-19' }, label: '', at },
    { id: '2', method: 'POST', path: '/api/driver/stops/delivered', body: { branch_id: 16, date: '2026-12-19' }, label: '', at },
  ]);
  assert.deepEqual(r.pickups.map((p) => p.warehouse_id), [2]);
  assert.deepEqual(r.stops.map((s) => s.stage), ['DELIVERED', 'ON_THE_WAY', 'TO_LOAD']);
  assert.equal(r.stops[0].delivered_at, at);
  assert.equal(r.stops[1].delivered_at, null);
  assert.equal(route.stops[0].parts[0].stage, 'TO_LOAD', 'the saved copy itself is not changed');
});

test('a route saved by an older app (stops without sections) is not shown offline', () => {
  assert.equal(isStopRoute({ pickups: [], stops: [{ id: 7, lines: [] }] }), false);
  assert.equal(isStopRoute({ pickups: [], stops: [{ branch_id: 1, parts: [] }] }), true);
  assert.equal(isStopRoute(null), false);
});

test('Arabic: phrases, filled-in values, and unknown server messages left in English', () => {
  assert.equal(translate('ar', 'Sign in'), 'تسجيل الدخول');
  assert.equal(translate('ar', 'Delivered to {name}?', { name: 'Olaya' }), 'تم التوصيل إلى Olaya؟');
  assert.equal(translate('en', 'Waiting to send: {n}', { n: 2 }), 'Waiting to send: 2');
  assert.equal(translate('ar', 'A brand new server message'), 'A brand new server message');
});

test('dates are written like the website: day/month/year in both languages', () => {
  assert.equal(fmtDate('2026-12-19', 'en'), '19/12/2026');
  assert.equal(fmtDate('2026-12-19', 'ar'), '19/12/2026');
  assert.equal(fmtDate('not a date', 'en'), 'not a date');
});

test('sign-in and Account: the support and privacy links, and every role name, are in Arabic too', () => {
  for (const w of ['Help and privacy', 'Support', 'Privacy policy', 'Employee', 'HR Manager', 'Cash Collector', 'Marketing', 'GR Officer']) assert.ok(hasArabic(w), w);
});

test('queue: when the session has ended (401) nothing is lost, and it is sent after signing in again', async () => {
  const store = memStore();
  await enqueue(store, { method: 'POST', path: '/a', body: {}, label: 'a', user: 7 });
  await enqueue(store, { method: 'POST', path: '/b', body: {}, label: 'b', user: 7 });
  const r = await flush(store, async () => { throw err(401, 'Please sign in'); }, 7);
  assert.deepEqual([r.sent.length, r.refused.length, r.left], [0, 0, 2]);
  const r2 = await flush(store, async () => undefined, 7);
  assert.deepEqual([r2.sent.length, r2.left, store.list.length], [2, 0, 0]);
});

test('queue: one person\'s actions are never sent as someone else', async () => {
  const store = memStore();
  await enqueue(store, { method: 'POST', path: '/a', body: {}, label: 'a', user: 7 });
  await enqueue(store, { method: 'POST', path: '/b', body: {}, label: 'b', user: 8 });
  const seen: string[] = [];
  const r = await flush(store, async (a) => { seen.push(a.path); }, 8);
  assert.deepEqual([seen, r.left], [['/b'], 0]);
  assert.deepEqual(store.list.map((a) => a.path), ['/a'], 'the first person\'s action waits for them');
  // saved by an older version of the app: no name on it, so it goes to whoever is signed in
  const old = memStore([{ id: '1', method: 'POST', path: '/old', body: {}, label: 'old', at: 'x' }]);
  assert.equal((await flush(old, async () => undefined, 8)).sent.length, 1);
});
