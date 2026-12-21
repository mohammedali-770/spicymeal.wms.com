// The branch POS till's money and sync logic (src/lib/pos-core.ts), checked against what the server checks.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import {
  addToBasket, basketTotals, buildOrder, cashPayment, categories, emptyOutbox, openShiftFor, parseSar, pinMatches, putOrder, putShift,
  setQty, sha256, syncOutbox, uuid, vatOf, type Outbox, type OutboxStore, type PosItem, type SyncAnswer,
} from '../src/lib/pos-core.ts';

const item: PosItem = { menu_item_id: 'TEST-M1', name_en: 'TEST Shawarma', name_ar: 'TEST شاورما', category_en: 'TEST Sandwiches', category_ar: 'TEST سندويتشات',
  sizes: [{ price_id: 'P1', size: 'Regular', price_h: 1150 }, { price_id: 'P2', size: 'Large', price_h: 1500 }] };
const drink: PosItem = { menu_item_id: 'TEST-D1', name_en: 'TEST Cola', name_ar: null, category_en: 'TEST Drinks', category_ar: null, sizes: [{ price_id: null, size: null, price_h: 300 }] };
const mem = (o: Outbox = emptyOutbox()): OutboxStore & { o: Outbox } => { const s = { o, async get() { return s.o; }, async set(x: Outbox) { s.o = x; } }; return s; };

test('pos: sha256 matches Node, Arabic text included', () => {
  for (const x of ['', 'abc', 'salt:1234', 'شاورما', 'a'.repeat(200), '😀']) assert.equal(sha256(x), createHash('sha256').update(x).digest('hex'), x);
});

test('pos: a PIN is checked against the salt and hash the server sent', () => {
  const salt = 'ab12cd34';
  const c = { id: 1, name: 'TEST', pin_salt: salt, pin_hash: createHash('sha256').update(`${salt}:4821`).digest('hex') };
  assert.equal(pinMatches(c, '4821'), true);
  assert.equal(pinMatches(c, '4822'), false);
  assert.equal(pinMatches(c, '482'), false);
});

test('pos: basket sums, VAT inside the price, and the order the server checks', () => {
  let b = addToBasket([], item, item.sizes[0]);
  b = addToBasket(b, item, item.sizes[0]);
  b = addToBasket(b, item, item.sizes[1]);
  b = addToBasket(b, drink, drink.sizes[0]);
  assert.equal(b.length, 3, 'same item and size adds to the quantity');
  const t = basketTotals(b);
  assert.deepEqual(t, { subtotal_h: 2 * 1150 + 1500 + 300, discount_h: 0, total_h: 4100, vat_h: vatOf(4100), items: 4 });
  assert.equal(vatOf(11500), 1500);
  b = setQty(b, b[2].key, 0);
  assert.equal(b.length, 2);
  const cash = cashPayment(3800, 5000)!;
  assert.equal(cash.change_h, 1200);
  assert.equal(cashPayment(3800, 3000), null, 'not enough cash');
  const o = buildOrder({ basket: b, seq: 7, cashierId: 3, shiftUuid: 's-1', orderType: 'PICKUP', payments: [cash.payment], customerName: '  ', now: new Date('2026-12-20T09:00:00Z'), id: 'u-1' });
  assert.equal(o.total_h, 3800);
  assert.equal(o.vat_h, vatOf(3800));
  assert.equal(o.customer_name, null);
  assert.deepEqual(o.lines.map((l) => [l.size, l.qty, l.total_h]), [['Regular', 2, 2300], ['Large', 1, 1500]]);
  assert.equal(o.lines.reduce((s, l) => s + l.total_h, 0), o.subtotal_h);
  assert.throws(() => buildOrder({ basket: b, seq: 8, cashierId: 3, shiftUuid: null, orderType: 'PICKUP', payments: [{ method: 'CARD', brand: 'Mada', amount_h: 100, reference: null }] }), /do not add up/);
  assert.throws(() => buildOrder({ basket: [], seq: 8, cashierId: 3, shiftUuid: null, orderType: 'PICKUP', payments: [] }), /empty/);
});

test('pos: amounts typed on the till, Arabic digits too', () => {
  assert.equal(parseSar('12.5'), 1250);
  assert.equal(parseSar('١٠٠'), 10000);
  assert.equal(parseSar('7,25'), 725);
  assert.equal(parseSar('abc'), null);
  assert.equal(parseSar('1.234'), null);
});

test('pos: ids look like the uuids the server accepts', () => {
  const re = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  assert.match(uuid(), re);
  const g = globalThis as { crypto?: unknown };
  const saved = Object.getOwnPropertyDescriptor(g, 'crypto');
  Object.defineProperty(g, 'crypto', { value: undefined, configurable: true });
  try { assert.match(uuid(), re); } finally { if (saved) Object.defineProperty(g, 'crypto', saved); }
});

test('pos: the outbox sends shifts then orders, keeps what was changed meanwhile, and keeps refusals to show', async () => {
  const store = mem();
  await putShift(store, { uuid: 's1', cashier_id: 1, opened_at: '2026-12-20T08:00:00Z', opening_cash_h: 0 });
  const o1 = buildOrder({ basket: addToBasket([], drink, drink.sizes[0]), seq: 1, cashierId: 1, shiftUuid: 's1', orderType: 'PICKUP', payments: [{ method: 'CASH', brand: null, amount_h: 300, reference: null }], id: 'o1' });
  const o2 = { ...o1, uuid: 'o2', seq: 2 };
  await putOrder(store, o1); await putOrder(store, o2);
  let seen: unknown = null;
  const r = await syncOutbox(store, async (body) => {
    seen = body;
    // while the batch is on its way the shift is closed on the iPad: the closed version must wait for the next sync
    await putShift(store, { uuid: 's1', cashier_id: 1, opened_at: '2026-12-20T08:00:00Z', opening_cash_h: 0, closed_at: '2026-12-20T12:00:00Z', closed_cashier_id: 1, cash_counted_h: 300 });
    return { accepted: [{ kind: 'shift', uuid: 's1', result: 'added' }, { kind: 'order', uuid: 'o1', result: 'added' }], rejected: [{ kind: 'order', uuid: 'o2', error: 'Receipt number A2 is already used on this till' }], last_seq: 2 } satisfies SyncAnswer;
  });
  assert.deepEqual((seen as { shifts: unknown[]; orders: unknown[] }).orders.length, 2);
  assert.deepEqual([r.sent, r.refused, r.left, r.last_seq], [2, 1, 1, 2]);
  assert.equal(store.o.orders.length, 0);
  assert.equal(store.o.shifts[0].closed_at, '2026-12-20T12:00:00Z', 'the newer closed shift is still waiting');
  assert.equal(store.o.refused[0].label, '#2');
  // no signal: nothing moves
  await assert.rejects(syncOutbox(store, async () => { throw Object.assign(new Error('offline'), { status: 0 }); }));
  assert.equal(store.o.shifts.length, 1);
  assert.deepEqual(await syncOutbox(mem(), async () => { throw new Error('not called'); }), { sent: 0, refused: 0, left: 0, last_seq: null });
});

test('pos: a sale saved while a sync is finishing is not lost', async () => {
  const base = mem();
  // a store whose writes take a moment, so the sync's clean-up and a new sale overlap
  const slow: OutboxStore & { o: Outbox } = {
    get o() { return base.o; },
    async get() { await new Promise((r) => setTimeout(r, 5)); return base.get(); },
    async set(v) { await new Promise((r) => setTimeout(r, 5)); return base.set(v); },
  };
  const o1 = buildOrder({ basket: addToBasket([], drink, drink.sizes[0]), seq: 1, cashierId: 1, shiftUuid: 's1', orderType: 'PICKUP', payments: [{ method: 'CASH', brand: null, amount_h: 300, reference: null }], id: 'o1' });
  const o2 = { ...o1, uuid: 'o2', seq: 2 };
  await putOrder(slow, o1);
  let later: Promise<unknown> = Promise.resolve();
  await syncOutbox(slow, async () => {
    // the new sale is saved just as the answer comes back
    setTimeout(() => { later = putOrder(slow, o2); }, 1);
    return { accepted: [{ kind: 'order', uuid: 'o1', result: 'added' }], rejected: [], last_seq: 1 };
  });
  await later;
  assert.deepEqual(slow.o.orders.map((x) => x.uuid), ['o2']);
});

test('pos: the open shift of a cashier, from this iPad or from the server', () => {
  const server = [{ uuid: 'srv', cashier_id: 2, terminal_id: 9, opened_at: '2026-12-20T07:00:00Z', opening_cash_h: 500 }];
  assert.equal(openShiftFor(2, [], server)?.uuid, 'srv', 'opened on another till of the branch');
  assert.equal(openShiftFor(2, [{ uuid: 'srv', cashier_id: 2, opened_at: 'x', opening_cash_h: 0, closed_at: 'y' }], server), null, 'closed here, not yet sent');
  const loc = [{ uuid: 'loc', cashier_id: 3, opened_at: 'x', opening_cash_h: 0 }];
  assert.equal(openShiftFor(3, loc, server, new Set(['loc']))?.uuid, 'loc', 'opened here, not yet sent');
  assert.equal(openShiftFor(3, loc, [...server, { uuid: 'loc', cashier_id: 3, terminal_id: 1, opened_at: 'x', opening_cash_h: 0 }])?.uuid, 'loc', 'opened here, still open on the server');
  assert.equal(openShiftFor(3, loc, server), null, 'opened here, sent, then closed on another till');
  assert.equal(openShiftFor(4, [], server), null);
});

test('pos: menu grouped by category in each language', () => {
  assert.deepEqual(categories([item, drink], 'en').map((c) => c.name), ['TEST Sandwiches', 'TEST Drinks']);
  assert.deepEqual(categories([item, drink], 'ar').map((c) => c.name), ['TEST سندويتشات', 'TEST Drinks']);
});

test('signed invoices wait in the outbox and leave it once the server has them', async () => {
  const { putInvoice, waitingCount } = await import('../src/lib/pos-core.ts');
  const store = mem({ shifts: [], orders: [], refused: [] }); // an outbox saved before invoices existed
  const inv = { uuid: 'i-1', kind: 'invoice', number: 'A1', icv: 1, hash: 'h', xml: '<?xml?>', order_uuid: 'o-1' };
  await putInvoice(store, inv);
  await putInvoice(store, { ...inv, uuid: 'i-2', icv: 2, number: 'A2' });
  assert.equal(waitingCount(store.o), 2);
  let body: unknown;
  const r = await syncOutbox(store, async (b) => { body = b; return { accepted: [{ kind: 'invoice', uuid: 'i-1', result: 'added' }], rejected: [{ kind: 'invoice', uuid: 'i-2', error: 'TEST refused' }], last_seq: 0 }; });
  assert.equal((body as { invoices: unknown[] }).invoices.length, 2);
  assert.equal(r.left, 0);
  assert.equal(store.o.refused[0].label, 'ZATCA A2');
  // with nothing to sign, the body is what the server always took
  await putOrder(store, buildOrder({ basket: addToBasket([], drink, drink.sizes[0]), seq: 1, cashierId: 1, shiftUuid: null, orderType: 'PICKUP',
    payments: [{ method: 'CASH', brand: null, amount_h: 300, reference: null }] }));
  await syncOutbox(store, async (b) => { body = b; return { accepted: [], rejected: [], last_seq: 1 }; });
  assert.equal('invoices' in (body as object), false);
});
