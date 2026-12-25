import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  acceptedQuery, addDays, adjReady, expiryBadge, filterInv, incomingOf, invAlert, missingOf, monthStart, myOpenRequests, overMost, parseLevel, pct, readBranchCount, readCount, readPickLines, REQUEST_STATE, toSend, toSettle,
  sar, stockRoute, subtotalsBySource, taskBadge, txLabel, txRef, type AcceptedItem, type InvRow, type LedgerTx, type StockRequest, type Transfer,
} from '../src/lib/stock-core.ts';

const inv = (id: number, stock: number, extra: Partial<InvRow> = {}): InvRow => ({
  id, item_code: 'W' + id, item_name: 'Item ' + id, item_name_ar: null, category: 'Frozen', unit: 'unit', orderable: 1,
  reorder_level: null, stock, awaiting_dispatch: 0, last_movement: null, needs_reorder: false, ...extra,
});

test('stock alert: out of stock only for items that moved or have a level; reorder at the level', () => {
  assert.equal(invAlert(inv(1, 0)), null);
  assert.equal(invAlert(inv(1, 0, { last_movement: '2026-12-01' })), 'OUT');
  assert.equal(invAlert(inv(1, 0, { reorder_level: 3 })), 'OUT');
  assert.equal(invAlert(inv(1, 2, { reorder_level: 3, needs_reorder: true })), 'REORDER');
  assert.equal(invAlert(inv(1, 9, { reorder_level: 3 })), null);
});

test('inventory filter searches code, English and Arabic names, category and reorder', () => {
  const rows = [inv(1, 5, { item_name_ar: 'دجاج' }), inv(2, 1, { category: 'Dry', needs_reorder: true }), inv(3, -2)];
  assert.deepEqual(filterInv(rows, { q: 'دجاج' }).map((r) => r.id), [1]);
  assert.deepEqual(filterInv(rows, { q: 'w2' }).map((r) => r.id), [2]);
  assert.deepEqual(filterInv(rows, { cat: 'Dry' }).map((r) => r.id), [2]);
  assert.deepEqual(filterInv(rows, { reorder: true }).map((r) => r.id), [2, 3]);
});

test('reorder level: empty removes it, whole numbers only', () => {
  assert.equal(parseLevel(''), null);
  assert.equal(parseLevel(' 12 '), 12);
  assert.equal(parseLevel('1.5'), undefined);
  assert.equal(parseLevel('-1'), undefined);
});

test('ledger words and references', () => {
  const tx = (reference_type: string, transaction_type: string, extra: Partial<LedgerTx> = {}): LedgerTx => ({
    id: 1, created_at: '', transaction_type, quantity: 1, direction: 1, reference_type, reference_id: 7, note: null, branch_name: 'Alsaif',
    created_by_name: 'x', supplier_name: 'ABC', balance: 1, ...extra,
  });
  assert.equal(txLabel(tx('ORDER', 'BRANCH_ORDER_ACCEPTED')), 'Branch order accepted');
  assert.equal(txLabel(tx('WRITE_OFF', 'STOCK_ADJUSTMENT')), 'Written off');
  assert.deepEqual(txRef(tx('ORDER', 'BRANCH_ORDER_ACCEPTED')), { phrase: 'Order #{n} · {branch}', vars: { n: 7, branch: 'Alsaif' }, order: 7 });
  assert.equal(txRef(tx('SUPPLIER_RECEIPT', 'SUPPLIER_RECEIPT')).vars?.supplier, 'ABC');
  assert.equal(txRef(tx('WRITE_OFF', 'X', { note: 'broken' })).phrase, 'broken');
  assert.equal(txRef(tx('COUNT', 'STOCK_ADJUSTMENT')).phrase, 'Count #{n}');
});

test('warehouse count compares with stock plus what is accepted but not dispatched', () => {
  const r = readCount([inv(1, 10, { awaiting_dispatch: 2 }), inv(2, 5), inv(3, 1)], { 1: '12', 2: '4', 3: 'x' });
  assert.equal(r.bad, 1);
  assert.deepEqual(r.lines.map((l) => [l.item_id, l.d]), [[1, 0], [2, -1]]);
  assert.equal(r.adjusted, 1);
});

test('expiry badge', () => {
  assert.equal(expiryBadge({ expired: 1, days_left: 0 }).tone, 'bad');
  assert.equal(expiryBadge({ expired: false, days_left: 0 }).phrase, 'Today');
  assert.deepEqual(expiryBadge({ expired: false, days_left: 3 }), { phrase: '{n} days', vars: { n: 3 }, tone: 'warn' });
  assert.equal(expiryBadge({ expired: false, days_left: 9 }).tone, 'plain');
});

test('item lines skip empty rows and count half-filled ones as wrong', () => {
  const r = readPickLines([{ key: 1, item: '4', qty: '3' }, { key: 2, item: '', qty: '' }, { key: 3, item: '5', qty: '' }, { key: 4, item: '6', qty: '0' }]);
  assert.deepEqual(r.lines, [{ item_id: 4, quantity: 3 }]);
  assert.equal(r.bad, 2);
  assert.equal(r.units, 3);
  assert.equal(adjReady('SUPPLIER_RETURN', {}), false);
  assert.equal(adjReady('BRANCH_RETURN', { branch: '3' }), true);
  assert.equal(adjReady('WRITE_OFF', {}), true);
});

test('money, dates and percentages', () => {
  assert.equal(sar(123450), '1,234.50');
  assert.equal(sar(null), '—');
  assert.equal(monthStart('2026-12-21'), '2026-12-01');
  assert.equal(addDays('2026-12-21', -30), '2026-11-21');
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(pct(1, 4), '25%');
  assert.equal(pct(1, 0), '—');
});

test('branch count keeps only typed whole numbers; incoming transfers are the ones sent to me', () => {
  const r = readBranchCount({ 1: '3', 2: '', 3: '2.5', 4: '0' });
  assert.deepEqual(r.lines, [{ item_id: 1, quantity: 3 }, { item_id: 4, quantity: 0 }]);
  assert.equal(r.bad, 1);
  const tr = (id: number, status: string, to: number) => ({ id, status, to_branch_id: to }) as Transfer;
  assert.deepEqual(incomingOf([tr(1, 'SENT', 17), tr(2, 'RECEIVED', 17), tr(3, 'SENT', 5)], 17).map((x) => x.id), [1]);
});

test('driver task badge', () => {
  assert.deepEqual(taskBadge({ status: 'DONE', overdue: 0 }), ['Done', 'ok']);
  assert.deepEqual(taskBadge({ status: 'OPEN', overdue: 1 }), ['Overdue', 'bad']);
  assert.deepEqual(taskBadge({ status: 'OPEN', overdue: false }), ['Open', 'info']);
});

test('accepted report: query and subtotal per source', () => {
  assert.equal(acceptedQuery({ branch_id: '17', from: '2026-12-01', to: '2026-12-21' }), 'branch_id=17&from=2026-12-01&to=2026-12-21');
  assert.equal(acceptedQuery({ branch_id: '17', source: '2', from: 'a', to: 'b' }), 'branch_id=17&from=a&to=b&source=2');
  const it = (src: string, q: number, v?: number): AcceptedItem => ({ item_code: 'x', item_name: 'x', item_name_ar: null, source_code: src, source_name: src === 'WH' ? 'Central Warehouse' : 'Factory', category: 'c', accepted_quantity: q, value_h: v });
  assert.deepEqual(subtotalsBySource([it('WH', 2, 100), it('FAC', 3), it('WH', 1, 50)]).map((g) => [g.source_code, g.quantity, g.value_h]), [['WH', 3, 150], ['FAC', 3, 0]]);
});

test('inventory links open natively for the right roles only', () => {
  assert.deepEqual(stockRoute('#/stock', 'BRANCH'), { pathname: '/stock/branch', params: {} });
  assert.equal(stockRoute('#/inventory', 'BRANCH'), null);
  assert.deepEqual(stockRoute('#/inventory?q=x', 'WAREHOUSE_MANAGER'), { pathname: '/stock', params: { q: 'x' } });
  assert.deepEqual(stockRoute('#/inventory/12', 'WAREHOUSE_MANAGER'), { pathname: '/stock/item/[id]', params: { id: '12' } });
  assert.deepEqual(stockRoute('#/drivers/3', 'WAREHOUSE_MANAGER'), { pathname: '/stock/driver/[id]', params: { id: '3' } });
  assert.equal(stockRoute('#/drivers', 'CFO'), null);
  assert.equal(stockRoute('#/losses', 'CFO')?.pathname, '/stock/losses');
  assert.equal(stockRoute('#/branch-stock', 'ADMIN')?.pathname, '/stock/branch-report');
  assert.equal(stockRoute('#/report', 'ACCOUNTANT')?.pathname, '/stock/accepted');
  assert.equal(stockRoute('#/report', 'ADMIN'), null);
  assert.equal(stockRoute('#/costs', 'ACCOUNTANT'), null);
});

test('stock requests between branches: who must act, what is missing, what is more than the branch has', () => {
  const rq = (id: number, status: string, asked: number, from: number | null, to: number) => ({ id, status, asked_by_branch: asked, from_branch_id: from, to_branch_id: to } as unknown as StockRequest);
  const rows = [rq(1, 'APPROVED', 5, 17, 5), rq(2, 'APPROVED', 17, 17, 5), rq(3, 'WAITING', 17, null, 17), rq(4, 'SENT', 17, 17, 5), rq(5, 'APPROVED', 5, 9, 17)];
  assert.deepEqual(toSend(rows, 17).map((x) => x.id), [1, 2], 'the sending branch sends what management approved');
  assert.deepEqual(myOpenRequests(rows, 17).map((x) => x.id), [2, 3], 'open requests of the branch that asked');
  const line = (quantity: number, received_quantity: number | null, lost_quantity: number | null) => ({ item_code: 'W1', item_name: 'x', quantity, received_quantity, lost_quantity });
  assert.equal(missingOf(line(10, null, null)), 0, 'nothing is missing before it arrives');
  assert.equal(missingOf(line(10, 7, null)), 3);
  assert.equal(missingOf(line(10, 7, 1)), 2, 'one lost, two came back');
  const tr = (id: number, status: string, from: number, to_settle: boolean) => ({ id, status, from_branch_id: from, to_branch_id: 5, to_settle, lines: [] } as unknown as Transfer);
  assert.deepEqual(toSettle([tr(1, 'RECEIVED', 17, true), tr(2, 'RECEIVED', 17, false), tr(3, 'RECEIVED', 9, true), tr(4, 'SENT', 17, true)], 17).map((x) => x.id), [1]);
  assert.deepEqual(overMost([{ item_id: 1, quantity: 5 }, { item_id: 2, quantity: 5 }, { item_id: 3, quantity: 5 }], { 1: 3, 2: 5 }), [{ item_id: 1, quantity: 5, most: 3 }], 'only lines above what the branch can have; unknown items pass');
  assert.equal(REQUEST_STATE.APPROVED[0], 'Approved — to send');
});
