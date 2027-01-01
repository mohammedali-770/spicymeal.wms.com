// Inventory, native (the website's Inventory, ItemLedger, StockCount, ExpiryList, StockAdjustments, LossesReport,
// BranchStock, BranchStockReport, Report, Drivers and DriverProfile): shapes, words and small rules.
// Pure functions only, so they can be tested without a phone.

export type Tone = 'ok' | 'bad' | 'warn' | 'info' | 'plain' | 'gold';

// GET /api/inventory
export interface InvRow {
  id: number; item_code: string; item_name: string; item_name_ar: string | null; category: string; unit: string; orderable: number;
  reorder_level: number | null; stock: number; awaiting_dispatch: number; last_movement: string | null; needs_reorder: boolean;
}
// The stock alert: out of stock (only for items that ever moved or have a level), or at the reorder level.
export function invAlert(r: Pick<InvRow, 'stock' | 'last_movement' | 'reorder_level' | 'needs_reorder'>): 'OUT' | 'REORDER' | null {
  if (r.stock <= 0 && (r.last_movement || r.reorder_level !== null)) return 'OUT';
  return r.needs_reorder ? 'REORDER' : null;
}
export const ALERT: Record<'OUT' | 'REORDER', [string, Tone]> = { OUT: ['Out of stock', 'bad'], REORDER: ['Reorder', 'warn'] };
export const needsReorder = (stock: number, level: number | null) => level !== null && stock <= level;

const hay = (r: { item_code: string; item_name: string; item_name_ar: string | null }) => `${r.item_code} ${r.item_name} ${r.item_name_ar ?? ''}`.toLowerCase();
export function filterInv<R extends InvRow>(rows: R[], f: { q?: string; cat?: string; reorder?: boolean }): R[] {
  const q = (f.q ?? '').trim().toLowerCase();
  return rows.filter((r) => (!q || hay(r).includes(q)) && (!f.cat || r.category === f.cat) && (!f.reorder || r.needs_reorder || r.stock < 0));
}
// A reorder level as typed: empty removes it; otherwise a whole number of 0 or more.
export function parseLevel(s: string): number | null | undefined {
  const v = s.trim();
  if (v === '') return null;
  return /^\d+$/.test(v) ? Number(v) : undefined;
}

// GET /api/inventory/:id
export interface LedgerTx {
  id: number; created_at: string; transaction_type: string; quantity: number; direction: number; reference_type: string; reference_id: number;
  note: string | null; branch_name: string | null; created_by_name: string; supplier_name: string | null; balance: number;
}
export interface Ledger { item: InvRow & { warehouse_id: number }; stock: number; transactions: LedgerTx[] }
export const TX_LABEL: Record<string, string> = {
  PRODUCTION_INPUT: 'Production — used', PRODUCTION_OUTPUT: 'Production — produced', SUPPLIER_RECEIPT: 'Supplier receipt',
  BRANCH_ORDER_ACCEPTED: 'Branch order accepted', BRANCH_ORDER_REVISION: 'Accepted qty revised', STOCK_ADJUSTMENT: 'Stock count adjustment',
};
export const KIND_LABEL: Record<string, string> = { WRITE_OFF: 'Written off', SUPPLIER_RETURN: 'Returned to supplier', BRANCH_RETURN: 'Returned from branch',
  DIRECT_SALE: 'Sold to a customer', DIRECT_SALE_RETURN: 'Returned by a customer', DIRECT_SALE_CANCEL: 'Customer sale cancelled' };
export const txLabel = (t: LedgerTx) => KIND_LABEL[t.reference_type] ?? TX_LABEL[t.transaction_type] ?? t.transaction_type;
// Where a movement came from: an order (opens it), a supplier receipt, production, a write-off's note, or a count.
export function txRef(t: LedgerTx): { phrase: string; vars?: Record<string, string | number>; order?: number } {
  if (t.reference_type === 'ORDER') return { phrase: 'Order #{n} · {branch}', vars: { n: t.reference_id, branch: t.branch_name ?? '' }, order: t.reference_id };
  if (t.reference_type === 'SUPPLIER_RECEIPT') return { phrase: 'Receipt #{n} · {supplier}', vars: { n: t.reference_id, supplier: t.supplier_name ?? '' } };
  if (t.reference_type === 'PRODUCTION') return { phrase: 'Production #{n}', vars: { n: t.reference_id } };
  if (KIND_LABEL[t.reference_type]) return { phrase: t.note ?? '' };
  return { phrase: 'Count #{n}', vars: { n: t.reference_id } };
}
export const UNITS = ['unit', 'carton', 'box', 'pack', 'bag', 'bottle', 'can', 'roll', 'piece', 'kg', 'liter'];

// Warehouse stock count: the system figure includes what is accepted but not dispatched yet.
export const COUNT_REASONS = ['Monthly count', 'Weekly count', 'Daily count', 'Opening balance', 'Damaged goods', 'Expired goods', 'Correction'];
export function readCount(rows: InvRow[], phys: Record<number, string>) {
  let bad = 0;
  const lines: { item_id: number; physical_quantity: number; d: number; sys: number; row: InvRow }[] = [];
  for (const r of rows) {
    const s = (phys[r.id] ?? '').trim();
    if (s === '') continue;
    if (!/^\d+$/.test(s)) { bad++; continue; }
    const sys = r.stock + r.awaiting_dispatch;
    lines.push({ item_id: r.id, physical_quantity: Number(s), d: Number(s) - sys, sys, row: r });
  }
  return { lines, bad, adjusted: lines.filter((l) => l.d).length };
}
export interface CountRow { id: number; count_date: string; item_code: string; item_name: string; system_quantity: number; physical_quantity: number; variance: number; reason: string; created_by_name: string }

// GET /api/expiring
export interface ExpRow { item_code: string; item_name: string; item_name_ar: string | null; lot_code: string | null; supplier_lot: string | null; expiry_date: string; lot_date: string; days_left: number; expired: boolean | number; quantity: number }
export function expiryBadge(r: Pick<ExpRow, 'expired' | 'days_left'>): { phrase: string; vars?: Record<string, number>; tone: Tone } {
  if (r.expired) return { phrase: 'Expired', tone: 'bad' };
  if (r.days_left === 0) return { phrase: 'Today', tone: 'warn' };
  return { phrase: '{n} days', vars: { n: r.days_left }, tone: r.days_left <= 3 ? 'warn' : 'plain' };
}

// Write-offs and returns (POST /api/adjustments).
export type AdjKind = 'WRITE_OFF' | 'SUPPLIER_RETURN' | 'BRANCH_RETURN';
export const ADJ_KINDS: [AdjKind, string][] = [['WRITE_OFF', 'Write off'], ['SUPPLIER_RETURN', 'Return to supplier'], ['BRANCH_RETURN', 'Return from branch']];
export const ADJ_REASONS: Record<AdjKind, string[]> = {
  WRITE_OFF: ['EXPIRED', 'DAMAGED', 'LOST', 'QUALITY', 'OTHER'], SUPPLIER_RETURN: ['DAMAGED', 'WRONG_ITEM', 'QUALITY', 'OVER_DELIVERY', 'OTHER'], BRANCH_RETURN: ['NOT_NEEDED', 'WRONG_ITEM', 'DAMAGED', 'OTHER'],
};
export const REASON_LABEL: Record<string, string> = {
  EXPIRED: 'Expired', DAMAGED: 'Damaged', LOST: 'Lost or missing', QUALITY: 'Quality problem', OTHER: 'Other', WRONG_ITEM: 'Wrong item', OVER_DELIVERY: 'Delivered too much', NOT_NEEDED: 'Not needed',
};
export const ADJ_HINT: Record<AdjKind, string> = {
  WRITE_OFF: 'Stock that is gone: expired, damaged or missing. It leaves stock and shows in the losses report.',
  SUPPLIER_RETURN: 'Goods sent back to a supplier. They leave stock; accounts can claim the value.',
  BRANCH_RETURN: 'Goods a branch sent back to you. They go back into stock.',
};
export const ADJ_CONFIRM: Record<AdjKind, string> = { WRITE_OFF: 'Write off this stock?', SUPPLIER_RETURN: 'Return this to the supplier?', BRANCH_RETURN: 'Put this back into stock?' };
export interface AdjRow {
  id: number; kind: AdjKind; adj_date: string; quantity: number; reason: string; note: string | null; unit_cost_h: number | null; item_code: string; item_name: string;
  item_name_ar: string | null; supplier_name: string | null; branch_name: string | null; source_code: string; source_name: string; created_by_name: string;
}
// Lines of item + quantity (write-offs, transfers): empty lines are skipped, half-filled ones are wrong.
export interface PickLine { key: number; item: string; qty: string }
export function readPickLines(lines: PickLine[]) {
  let bad = 0;
  const out: { item_id: number; quantity: number }[] = [];
  for (const l of lines) {
    if (!l.item && !l.qty.trim()) continue;
    if (!l.item || !/^\d+$/.test(l.qty.trim()) || Number(l.qty) <= 0) { bad++; continue; }
    out.push({ item_id: Number(l.item), quantity: Number(l.qty) });
  }
  return { lines: out, bad, units: out.reduce((a, l) => a + l.quantity, 0) };
}
export const adjReady = (kind: AdjKind, who: { supplier?: string; branch?: string }) => (kind === 'SUPPLIER_RETURN' ? !!who.supplier : kind === 'BRANCH_RETURN' ? !!who.branch : true);

// Money in halalas → "1,234.50".
export function sar(h: number | null | undefined): string {
  if (h === null || h === undefined) return '—';
  return (h / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
export const monthStart = (d: string) => d.slice(0, 8) + '01';
export const addDays = (d: string, n: number) => { const x = new Date(d + 'T00:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };

// GET /api/reports/losses and /api/reports/branch-waste
export interface Group { key: string | number; label: string; quantity: number; value_h: number; unpriced?: number; entries?: number }
export interface Losses { from: string; to: string; written_off: { quantity: number; value_h: number; unpriced: number }; returned_to_suppliers_h: number; returned_from_branches_h: number; by_reason: Group[]; by_item: Group[]; rows: AdjRow[]; short?: ShortCosts }
// What short deliveries cost in the period, by reason (with who bears it) and by branch.
export interface ShortCosts { quantity: number; value_h: number; unpriced: number; department_h: number; branch_h: number; by_reason: (Group & { paid_by: 'DEPARTMENT' | 'BRANCH' })[]; by_branch: Group[] }

// Branch stock & waste.
export const WASTE_REASON: Record<string, string> = { EXPIRED: 'Expired', DAMAGED: 'Damaged', SPILLED: 'Spilled or dropped', OVERCOOKED: 'Overcooked or badly prepared', RETURNED: 'Returned by a customer', OTHER: 'Other' };
export const TRANSFER_STATE: Record<string, [string, Tone]> = { SENT: ['On its way', 'info'], RECEIVED: ['Received', 'ok'], REJECTED: ['Refused', 'bad'], CANCELLED: ['Cancelled', 'bad'] };
// A stock request: a branch asks to send stock to another branch, or asks for stock for itself; management approves
// every one and, for a general ask, picks the branch that sends. The sending branch then presses Sent, which makes the transfer.
export const REQUEST_STATE: Record<string, [string, Tone]> = { WAITING: ['Waiting for approval', 'info'], APPROVED: ['Approved — to send', 'warn'], SENT: ['Sent', 'ok'], REFUSED: ['Refused', 'bad'], CANCELLED: ['Cancelled', 'bad'] };
export interface RequestLine { item_id: number; item_code: string; item_name: string; item_name_ar?: string | null; quantity: number; approved_quantity: number | null }
export interface StockRequest {
  id: number; status: string; note: string | null; decide_note: string | null; created_at: string; decided_at: string | null; asked_by_branch: number; from_branch_id: number | null; to_branch_id: number;
  transfer_id: number | null; from_name: string | null; to_name: string; created_by_name: string; lines: RequestLine[];
}
// Who must act on a request or a transfer, seen from branch `me`.
export const toSend = (rows: StockRequest[], me: number | null | undefined) => rows.filter((r) => r.status === 'APPROVED' && r.from_branch_id === me);
export const myOpenRequests = (rows: StockRequest[], me: number | null | undefined) => rows.filter((r) => r.asked_by_branch === me && (r.status === 'WAITING' || r.status === 'APPROVED'));
export const toSettle = (rows: Transfer[], me: number | null | undefined) => rows.filter((t) => t.status === 'RECEIVED' && t.from_branch_id === me && !!t.to_settle);
// How much of a transfer line is still unaccounted for: sent, less what arrived, less what the sender said came back or was lost.
export const missingOf = (l: TransferLine) => (l.received_quantity == null ? 0 : Math.max(0, l.quantity - l.received_quantity - (l.lost_quantity ?? 0)));
// Lines whose quantity is more than the branch can have (by its counts and deliveries); the person may still send.
export const overMost = (lines: { item_id: number; quantity: number }[], most: Record<string, number>) =>
  lines.filter((l) => most[String(l.item_id)] != null && l.quantity > most[String(l.item_id)]).map((l) => ({ item_id: l.item_id, quantity: l.quantity, most: most[String(l.item_id)] }));
export interface WasteRow { id: number; waste_date: string; quantity: number; reason: string; note: string | null; unit_cost_h?: number | null; branch_id?: number; branch_name?: string; item_code: string; item_name: string; item_name_ar: string | null; created_by_name: string; photo_ids: number[] }
export interface TransferLine { item_id?: number; item_code: string; item_name: string; item_name_ar?: string | null; quantity: number; received_quantity?: number | null; lost_quantity?: number | null }
export interface Transfer {
  id: number; status: string; from_branch_id: number; to_branch_id: number; from_name: string; to_name: string; note: string | null; decide_note: string | null; created_at: string;
  settled_at?: string | null; settle_note?: string | null; missing?: number; to_settle?: boolean; lines: TransferLine[];
}
export interface BranchCount { id: number; count_date: string; items: number; created_by_name: string }
export interface UsageLine { item_code: string; item_name: string; opening: number; received: number; transfers_in: number; transfers_out: number; waste: number; returned: number; closing: number; used: number; used_value_h?: number | null; expected?: number | null; gap?: number | null; gap_value_h?: number | null }
export interface UsageSales { linked: boolean; orders?: number; orders_unread?: number; portions: number; without_recipe: number; missing: { name: string | null; name_ar: string | null; size: string | null; portions: number }[]; compared?: number; enough?: boolean }
export interface Usage { branch: { id: number; branch_name: string }; counts: { id: number; count_date: string }[]; ready: boolean; count_id?: number; from?: string; to?: string; lines?: UsageLine[]; negative?: number; not_comparable?: number; used_value_h?: number; waste_value_h?: number; sales?: UsageSales; over_value_h?: number; under_value_h?: number }
// The mark in front (U+200E) keeps the sign before the number in an Arabic sentence.
export const signed = (v: number, text = Number(v).toLocaleString('en-US', { maximumFractionDigits: 2 })) => `\u200E${v > 0 ? '+' : ''}${text}`;
export const qty = (v: number) => Number(v).toLocaleString('en-US', { maximumFractionDigits: 2 });
export const incomingOf = (rows: Transfer[], me: number | null | undefined) => rows.filter((t) => t.status === 'SENT' && t.to_branch_id === me);
// A branch count: only the items typed in; whole numbers.
export function readBranchCount(q: Record<number, string>) {
  let bad = 0;
  const lines: { item_id: number; quantity: number }[] = [];
  for (const [id, s] of Object.entries(q)) {
    const v = s.trim();
    if (v === '') continue;
    if (!/^\d+$/.test(v)) bad++; else lines.push({ item_id: Number(id), quantity: Number(v) });
  }
  return { lines, bad };
}

// Drivers (GET /api/drivers/stats, /api/drivers/:id/profile)
export interface DriverStat { id: number; name: string; phone: string | null; active: number; login: string | null; stops: number; delivered: number; received: number; diff_orders: number; units_short: number; tasks_assigned: number; tasks_done: number; tasks_open: number; tasks_overdue: number; avg_task_hours: number | null }
export interface DTask { id: number; title: string; details: string | null; due_date: string | null; status: 'OPEN' | 'DONE' | 'CANCELLED'; created_at: string; done_at: string | null; done_note: string | null; overdue: number | boolean }
export interface DDelivery { id: number; order_date: string; status: string; dispatched_at: string | null; delivered_at: string | null; branch_name: string; source_name: string; source_code: string; sequence: number; discrepancies: number; net_short: number }
export interface DProfile { from: string; to: string; driver: DriverStat; deliveries: DDelivery[]; tasks: DTask[] }
export const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) + '%' : '—');
export function taskBadge(x: Pick<DTask, 'status' | 'overdue'>): [string, Tone] {
  if (x.status === 'DONE') return ['Done', 'ok'];
  if (x.status === 'CANCELLED') return ['Cancelled', 'plain'];
  return x.overdue ? ['Overdue', 'bad'] : ['Open', 'info'];
}

// Accepted Quantities (GET /api/reports/accepted). Values and missing costs come only for accounts.
export interface AcceptedItem { item_code: string; item_name: string; item_name_ar: string | null; source_code: string; source_name: string; category: string; accepted_quantity: number; value_h?: number | null; avg_unit_cost_h?: number | null; missing_cost?: number | boolean }
export interface AcceptedOrder { id: number; order_date: string; status: string; source_code: string; source_name: string; discrepancies: number; requested_total: number; accepted_total: number; received_total: number; value_h?: number | null }
export interface Accepted { branch: { id: number; branch_name: string }; source: { id: number; name: string } | null; from: string; to: string; items: AcceptedItem[]; orders: AcceptedOrder[]; total_quantity: number; total_value_h?: number; missing_costs?: number }
export function acceptedQuery(f: { branch_id: string; source?: string; from: string; to: string }): string {
  const p = new URLSearchParams({ branch_id: f.branch_id, from: f.from, to: f.to });
  if (f.source) p.set('source', f.source);
  return p.toString();
}
// Subtotal per source (warehouse, factory), in the order they first appear.
export function subtotalsBySource(items: AcceptedItem[]): { source_code: string; source_name: string; quantity: number; value_h: number }[] {
  const out = new Map<string, { source_code: string; source_name: string; quantity: number; value_h: number }>();
  for (const i of items) {
    const g = out.get(i.source_name) ?? { source_code: i.source_code, source_name: i.source_name, quantity: 0, value_h: 0 };
    g.quantity += i.accepted_quantity; g.value_h += i.value_h || 0;
    out.set(i.source_name, g);
  }
  return [...out.values()];
}

// The website's inventory screens that open natively, with their parameters.
export type NativeRoute = { pathname: string; params?: Record<string, string> };
export function stockRoute(href: string, role: string | undefined): NativeRoute | null {
  const [path, q = ''] = href.split('?');
  const query = Object.fromEntries(new URLSearchParams(q));
  let m: RegExpExecArray | null;
  const fin = role === 'ACCOUNTANT' || role === 'CFO' || role === 'ADMIN';
  if (role === 'BRANCH' && path === '#/stock') return { pathname: '/stock/branch', params: query };
  if (role === 'WAREHOUSE_MANAGER') {
    if (path === '#/inventory') return { pathname: '/stock', params: query };
    if ((m = /^#\/inventory\/(\d+)$/.exec(path))) return { pathname: '/stock/item/[id]', params: { id: m[1] } };
    if (path === '#/count') return { pathname: '/stock/count' };
    if (path === '#/expiry') return { pathname: '/stock/expiry', params: query };
    if (path === '#/adjust') return { pathname: '/stock/adjust', params: query };
    if (path === '#/drivers') return { pathname: '/stock/drivers', params: query };
    if ((m = /^#\/drivers\/(\d+)$/.exec(path))) return { pathname: '/stock/driver/[id]', params: { id: m[1] } };
  }
  if (role === 'WAREHOUSE_MANAGER' || fin) {
    if (path === '#/losses') return { pathname: '/stock/losses', params: query };
    if (path === '#/branch-stock') return { pathname: '/stock/branch-report', params: query };
  }
  if ((role === 'WAREHOUSE_MANAGER' || role === 'ACCOUNTANT' || role === 'CFO') && path === '#/report') return { pathname: '/stock/accepted', params: query };
  return null;
}
